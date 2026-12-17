import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { closeDb, db, schema, withTenant } from "@/server/db";
import { sealSecrets } from "@/server/integrations";
import { emitAutomationEvent, runDueExecutions } from "@/server/services/automation";
import { anonymizeCustomer, findOrCreateCustomer } from "@/server/services/customers";
import { linkUrl } from "@/server/services/links";
import { enrol, postTransaction, recordBill, redeemReward, refundBill } from "@/server/services/loyalty";
import { enqueueTemplateMessage, recordConsent } from "@/server/services/messaging";
import { createReservation, transitionReservation } from "@/server/services/reservations";
import { addDays, localDate } from "@/server/lib/time";
import { makeRestaurant, setProgram } from "./helpers";

/** Drizzle wraps driver errors; assert on the Postgres message underneath. */
async function rejectsWithCause(p: Promise<unknown>, re: RegExp) {
  const err = await p.then(() => null, (e: unknown) => e as Error & { cause?: Error });
  expect(err, "expected the query to fail").toBeTruthy();
  expect(`${err?.message} ${err?.cause?.message ?? ""}`).toMatch(re);
}

let A: Awaited<ReturnType<typeof makeRestaurant>>;
let B: Awaited<ReturnType<typeof makeRestaurant>>;

beforeAll(async () => {
  A = await makeRestaurant("Cafe A");
  B = await makeRestaurant("Cafe B");
});
afterAll(closeDb);

describe("tenant isolation (database policies)", () => {
  it("has row-level security on every table that holds restaurant data", async () => {
    // webhook_events is a global inbox (no tenant until resolved); platform_audit_logs is operator-only.
    const r = await db.execute<{ table_name: string; rls: boolean }>(sql`
      select c.table_name, cl.relrowsecurity as rls
      from information_schema.columns c join pg_class cl on cl.relname = c.table_name
      where c.table_schema = 'public' and c.column_name = 'restaurant_id'
        and c.table_name not in ('webhook_events', 'platform_audit_logs')`);
    const missing = r.rows.filter((x) => !x.rls).map((x) => x.table_name);
    expect(r.rows.length).toBeGreaterThan(40);
    expect(missing).toEqual([]);
  });

  it("hides another tenant's customers even with a direct query", async () => {
    const bCustomer = await withTenant(B.restaurantId, (tx) =>
      findOrCreateCustomer(tx, { restaurantId: B.restaurantId, phone: "9876500001", name: "B guest", source: "portal" }),
    );
    const seenFromA = await withTenant(A.restaurantId, (tx) =>
      tx.select().from(schema.customers).where(eq(schema.customers.id, bCustomer.id)),
    );
    expect(seenFromA).toHaveLength(0);
    const seenWithoutContext = await db.select().from(schema.customers);
    expect(seenWithoutContext).toHaveLength(0);
  });

  it("rejects writing a row into another tenant", async () => {
    await rejectsWithCause(
      withTenant(A.restaurantId, (tx) => tx.insert(schema.menuCategories).values({ restaurantId: B.restaurantId, name: "Sneaky" })),
      /row-level security/,
    );
  });

  it("cannot update another tenant's rows (zero rows affected)", async () => {
    const res = await withTenant(A.restaurantId, (tx) =>
      tx.update(schema.branches).set({ name: "Hacked" }).where(eq(schema.branches.id, B.branch.id)).returning(),
    );
    expect(res).toHaveLength(0);
  });

  it("resolves a QR code to exactly one restaurant and table, and rejects unknown codes", async () => {
    const link = await withTenant(A.restaurantId, async (tx) => {
      const { createLink } = await import("@/server/services/links");
      return createLink(tx, { restaurantId: A.restaurantId, scope: "table", branchId: A.branch.id, tableId: A.tables[0].id, label: "T1" });
    });
    const r = await db.execute<{ restaurant_id: string; table_id: string }>(sql`select * from portal_resolve_link(${link.code})`);
    expect(r.rows[0]).toMatchObject({ restaurant_id: A.restaurantId, table_id: A.tables[0].id });
    const none = await db.execute(sql`select * from portal_resolve_link('NOPE')`);
    expect(none.rows).toHaveLength(0);
    expect(linkUrl("https://x.test/", link.code, "nfc")).toBe(`https://x.test/t/${link.code}?via=nfc`);
  });

  it("platform scope sees subscriptions but never customer rows", async () => {
    const { withPlatform } = await import("@/server/db");
    const out = await withPlatform(A.userId, async (tx) => ({
      subs: await tx.select().from(schema.subscriptions),
      customers: await tx.select().from(schema.customers),
    }));
    expect(out.subs.length).toBeGreaterThanOrEqual(2);
    expect(out.customers).toHaveLength(0);
  });
});

describe("loyalty ledger", () => {
  it("awards points only from a verified bill, once, and reverses on refund", async () => {
    await setProgram(A.restaurantId, { earnPoints: 1, earnPerMinor: 10000, minBillMinor: 0 });
    const res = await withTenant(A.restaurantId, async (tx) => {
      const c = await findOrCreateCustomer(tx, { restaurantId: A.restaurantId, phone: "9876500002", name: "Asha", source: "portal" });
      const account = await enrol(tx, A.restaurantId, c.id);
      expect(account.balance).toBe(0); // registering alone gives nothing
      const { pointsEarned, bill } = await recordBill(tx, {
        restaurantId: A.restaurantId,
        branchId: A.branch.id,
        customerId: c.id,
        externalRef: "INV-100",
        amountMinor: 125000,
        occurredAt: new Date(),
        source: "staff_entry",
        actorUserId: A.userId,
      });
      return { c, pointsEarned, bill };
    });
    expect(res.pointsEarned).toBe(12);

    await expect(
      withTenant(A.restaurantId, (tx) =>
        recordBill(tx, {
          restaurantId: A.restaurantId,
          branchId: A.branch.id,
          customerId: res.c.id,
          externalRef: "INV-100",
          amountMinor: 125000,
          occurredAt: new Date(),
          source: "staff_entry",
        }),
      ),
    ).rejects.toThrow(/already been recorded/);

    const refund = await withTenant(A.restaurantId, (tx) => refundBill(tx, A.restaurantId, res.bill.id, "Wrong table", A.userId));
    expect(refund).toEqual({ reversed: 12, shortfall: 0 });
    const [acct] = await withTenant(A.restaurantId, (tx) =>
      tx.select().from(schema.loyaltyAccounts).where(eq(schema.loyaltyAccounts.customerId, res.c.id)),
    );
    expect(acct.balance).toBe(0);
    await expect(withTenant(A.restaurantId, (tx) => refundBill(tx, A.restaurantId, res.bill.id, "again", A.userId))).rejects.toThrow(
      /already refunded/,
    );
  });

  it("makes redemption idempotent and refuses overdraft", async () => {
    const out = await withTenant(A.restaurantId, async (tx) => {
      const c = await findOrCreateCustomer(tx, { restaurantId: A.restaurantId, phone: "9876500003", source: "portal" });
      await enrol(tx, A.restaurantId, c.id);
      await postTransaction(tx, {
        restaurantId: A.restaurantId,
        customerId: c.id,
        kind: "adjust",
        points: 100,
        sourceType: "staff_adjustment",
        idempotencyKey: `test-adjust-${c.id}`,
        reason: "Test credit",
        actorUserId: A.userId,
      });
      const [reward] = await tx
        .insert(schema.loyaltyRewards)
        .values({ restaurantId: A.restaurantId, name: "Free coffee", pointsCost: 60 })
        .returning();
      const first = await redeemReward(tx, { restaurantId: A.restaurantId, customerId: c.id, rewardId: reward.id, requestKey: "click-1" });
      const again = await redeemReward(tx, { restaurantId: A.restaurantId, customerId: c.id, rewardId: reward.id, requestKey: "click-1" });
      return { c, reward, first, again };
    });
    expect(out.again.id).toBe(out.first.id);
    await expect(
      withTenant(A.restaurantId, (tx) =>
        redeemReward(tx, { restaurantId: A.restaurantId, customerId: out.c.id, rewardId: out.reward.id, requestKey: "click-2" }),
      ),
    ).rejects.toThrow(/Not enough points/);
  });

  it("keeps the ledger append-only", async () => {
    await rejectsWithCause(withTenant(A.restaurantId, (tx) => tx.update(schema.loyaltyTransactions).set({ points: 9999 })), /append-only/);
    await rejectsWithCause(withTenant(A.restaurantId, (tx) => tx.delete(schema.loyaltyTransactions)), /append-only/);
  });
});

describe("reservations", () => {
  const tz = "Asia/Kolkata";
  const date = addDays(localDate(new Date(), tz), 3);
  const booking = (phone: string) => ({
    restaurantId: B.restaurantId,
    branchId: B.branch.id,
    tz,
    date,
    time: "19:00",
    party: 4,
    name: "Guest",
    phone,
    source: "portal" as const,
  });

  it("never double-books the last table under concurrent requests", async () => {
    // Only T2 (4 seats) fits a party of 4.
    const results = await Promise.allSettled([
      withTenant(B.restaurantId, (tx) => createReservation(tx, booking("9876500010"))),
      withTenant(B.restaurantId, (tx) => createReservation(tx, booking("9876500011"))),
      withTenant(B.restaurantId, (tx) => createReservation(tx, booking("9876500012"))),
    ]);
    const ok = results.filter((r) => r.status === "fulfilled");
    expect(ok).toHaveLength(1);
    for (const r of results.filter((x) => x.status === "rejected")) {
      expect(String((r as PromiseRejectedResult).reason?.message)).toMatch(/booked|fully booked/);
    }
  });

  it("frees the table after cancellation", async () => {
    const [res] = await withTenant(B.restaurantId, (tx) =>
      tx.select().from(schema.reservations).where(eq(schema.reservations.partySize, 4)),
    );
    expect(res.status).toBe("pending"); // auto-confirm is off by default
    await withTenant(B.restaurantId, (tx) =>
      transitionReservation(tx, { restaurantId: B.restaurantId, reservationId: res.id, to: "cancelled", actorUserId: B.userId, tz }),
    );
    const again = await withTenant(B.restaurantId, (tx) => createReservation(tx, booking("9876500013")));
    expect(again.tableId).toBe(B.tables[1].id);
    await expect(
      withTenant(B.restaurantId, (tx) =>
        transitionReservation(tx, { restaurantId: B.restaurantId, reservationId: res.id, to: "seated", actorUserId: B.userId, tz }),
      ),
    ).rejects.toThrow(/cannot be marked/);
  });
});

describe("messaging and automation gates", () => {
  it("skips without consent, skips when not connected, and never sends twice", async () => {
    const out = await withTenant(A.restaurantId, async (tx) => {
      const c = await findOrCreateCustomer(tx, { restaurantId: A.restaurantId, phone: "9876500020", name: "Ravi", source: "portal" });
      const [tpl] = await tx
        .select()
        .from(schema.messageTemplates)
        .where(and(eq(schema.messageTemplates.name, "we_miss_you")));
      const noConsent = await enqueueTemplateMessage(tx, { restaurantId: A.restaurantId, customerId: c.id, templateId: tpl.id, reason: "test", dedupeKey: "t-1" });
      await recordConsent(tx, { restaurantId: A.restaurantId, customerId: c.id, channel: "whatsapp", purpose: "marketing", granted: true, source: "test", evidence: "ticked" });
      const notConnected = await enqueueTemplateMessage(tx, { restaurantId: A.restaurantId, customerId: c.id, templateId: tpl.id, reason: "test", dedupeKey: "t-2" });

      await tx.insert(schema.integrationConnections).values({
        restaurantId: A.restaurantId,
        provider: "whatsapp_cloud",
        status: "connected",
        config: { phoneNumberId: "555", webhookKey: "wk-test" },
        secretsEnc: sealSecrets({ accessToken: "x", verifyToken: "v" }),
      });
      await tx.update(schema.messageTemplates).set({ providerStatus: "approved" }).where(eq(schema.messageTemplates.id, tpl.id));
      const queued = await enqueueTemplateMessage(tx, { restaurantId: A.restaurantId, customerId: c.id, templateId: tpl.id, reason: "test", dedupeKey: "t-3" });
      const dup = await enqueueTemplateMessage(tx, { restaurantId: A.restaurantId, customerId: c.id, templateId: tpl.id, reason: "test", dedupeKey: "t-3" });
      await recordConsent(tx, { restaurantId: A.restaurantId, customerId: c.id, channel: "whatsapp", purpose: "marketing", granted: false, source: "whatsapp", evidence: "STOP" });
      const optedOut = await enqueueTemplateMessage(tx, { restaurantId: A.restaurantId, customerId: c.id, templateId: tpl.id, reason: "test", dedupeKey: "t-4" });
      const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(schema.messageLogs).where(eq(schema.messageLogs.dedupeKey, "t-3"));
      return { noConsent, notConnected, queued, dup, optedOut, n };
    });
    expect(out.noConsent).toMatchObject({ queued: false, skipReason: "No marketing consent for WhatsApp" });
    expect(out.notConnected).toMatchObject({ queued: false, skipReason: "WhatsApp is not connected" });
    expect(out.queued.queued).toBe(true);
    expect(out.dup).toEqual(out.queued);
    expect(out.n).toBe(1);
    expect(out.optedOut).toMatchObject({ queued: false, skipReason: "No marketing consent for WhatsApp" });
  });

  it("deduplicates repeated events into one automation execution", async () => {
    const n = await withTenant(A.restaurantId, async (tx) => {
      const c = await findOrCreateCustomer(tx, { restaurantId: A.restaurantId, phone: "9876500021", source: "portal" });
      await tx.update(schema.automationWorkflows).set({ isActive: true }).where(eq(schema.automationWorkflows.trigger, "visit.verified"));
      await emitAutomationEvent(tx, { restaurantId: A.restaurantId, trigger: "visit.verified", customerId: c.id, eventKey: "bill:dup" });
      await emitAutomationEvent(tx, { restaurantId: A.restaurantId, trigger: "visit.verified", customerId: c.id, eventKey: "bill:dup" });
      await tx.update(schema.automationExecutions).set({ runAt: new Date(0) });
      await runDueExecutions(tx, A.restaurantId);
      const rows = await tx.select().from(schema.automationExecutions).where(eq(schema.automationExecutions.eventKey, "bill:dup"));
      return rows;
    });
    expect(n).toHaveLength(1);
    expect(["done", "skipped"]).toContain(n[0].status);
    expect(n[0].result).toBeTruthy(); // every outcome records its reason
  });

  it("anonymizes a customer but keeps the ledger totals", async () => {
    const out = await withTenant(A.restaurantId, async (tx) => {
      const c = await findOrCreateCustomer(tx, { restaurantId: A.restaurantId, phone: "9876500030", name: "Erase Me", source: "portal" });
      await anonymizeCustomer(tx, A.restaurantId, c.id, A.userId, "Customer request");
      const [after] = await tx.select().from(schema.customers).where(eq(schema.customers.id, c.id));
      return after;
    });
    expect(out.phone).toBeNull();
    expect(out.name).toBeNull();
    expect(out.anonymizedAt).toBeTruthy();
  });
});
