import { desc, eq, sql } from "drizzle-orm";
import { schema, type Tx } from "@/server/db";
import { DomainError, pgCode } from "@/server/errors";
import { publicCode } from "@/server/lib/crypto";
import { localDate } from "@/server/lib/time";
import { audit } from "./activity";

const CALLING_CODES: Record<string, string> = { IN: "91", AE: "971", GB: "44", US: "1", SG: "65" };

/**
 * Normalizes a phone number to E.164.
 * shortcut: national formats handled for IN/AE/GB/US/SG only; adopt libphonenumber-js when expanding markets.
 */
export function normalizePhone(input: string, country = "IN"): string | null {
  const raw = input.replace(/[\s\-().]/g, "");
  const cc = CALLING_CODES[country] ?? "91";
  let e164: string;
  if (raw.startsWith("+")) e164 = raw;
  else if (raw.startsWith("00")) e164 = `+${raw.slice(2)}`;
  else if (raw.startsWith("0")) e164 = `+${cc}${raw.slice(1)}`;
  else if (raw.startsWith(cc) && raw.length > 10) e164 = `+${raw}`;
  else e164 = `+${cc}${raw}`;
  if (!/^\+[1-9]\d{7,14}$/.test(e164)) return null;
  if (e164.startsWith("+91") && !/^\+91[6-9]\d{9}$/.test(e164)) return null;
  return e164;
}

export function requirePhone(input: string, country = "IN") {
  const p = normalizePhone(input, country);
  if (!p) throw new DomainError("Enter a valid mobile number.", "invalid_phone", { phone: ["Enter a valid mobile number"] });
  return p;
}

export async function findOrCreateCustomer(
  tx: Tx,
  c: { restaurantId: string; phone: string; name?: string | null; email?: string | null; source: string; country?: string },
) {
  const phone = requirePhone(c.phone, c.country);
  const [found] = await tx.select().from(schema.customers).where(eq(schema.customers.phone, phone));
  if (found) {
    if (!found.name && c.name) {
      await tx.update(schema.customers).set({ name: c.name, updatedAt: new Date() }).where(eq(schema.customers.id, found.id));
      return { ...found, name: c.name };
    }
    return found;
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const [created] = await tx.transaction((sp) =>
        sp
          .insert(schema.customers)
          .values({
            restaurantId: c.restaurantId,
            phone,
            name: c.name ?? null,
            email: c.email ?? null,
            source: c.source,
            referralCode: publicCode(6),
          })
          .returning(),
      );
      await tx.insert(schema.activityEvents).values({
        restaurantId: c.restaurantId,
        type: "customer.created",
        customerId: created.id,
        source: c.source === "staff" ? "staff" : "customer",
        reliability: "self_reported",
        metadata: { source: c.source },
      });
      return created;
    } catch (err) {
      if (pgCode(err) !== "23505") throw err;
      // Either a concurrent insert of the same phone or a referral-code collision: re-check phone first.
      const [raced] = await tx.select().from(schema.customers).where(eq(schema.customers.phone, phone));
      if (raced) return raced;
    }
  }
  throw new Error("could not allocate a referral code");
}

/** Counts at most one verified visit per customer per local day, whatever recorded it. */
export async function countVisit(tx: Tx, customerId: string, at: Date, tz: string) {
  const [c] = await tx.select().from(schema.customers).where(eq(schema.customers.id, customerId)).for("update");
  if (!c) return false;
  const sameDay = c.lastVisitAt && localDate(c.lastVisitAt, tz) === localDate(at, tz);
  await tx
    .update(schema.customers)
    .set({
      visitCount: sameDay ? c.visitCount : c.visitCount + 1,
      lastVisitAt: !c.lastVisitAt || at > c.lastVisitAt ? at : c.lastVisitAt,
      updatedAt: new Date(),
    })
    .where(eq(schema.customers.id, customerId));
  return !sameDay;
}

export async function timeline(tx: Tx, customerId: string, limit = 100) {
  return tx
    .select()
    .from(schema.activityEvents)
    .where(eq(schema.activityEvents.customerId, customerId))
    .orderBy(desc(schema.activityEvents.occurredAt))
    .limit(limit);
}

/** Everything we hold about one customer, for a data-access request. */
export async function exportCustomerData(tx: Tx, customerId: string) {
  const [customer] = await tx.select().from(schema.customers).where(eq(schema.customers.id, customerId));
  if (!customer) throw new DomainError("Customer not found.");
  const consents = await tx.select().from(schema.customerConsents).where(eq(schema.customerConsents.customerId, customerId));
  const account = await tx.select().from(schema.loyaltyAccounts).where(eq(schema.loyaltyAccounts.customerId, customerId));
  const ledger = await tx.select().from(schema.loyaltyTransactions).where(eq(schema.loyaltyTransactions.customerId, customerId));
  const reservations = await tx.select().from(schema.reservations).where(eq(schema.reservations.customerId, customerId));
  const feedback = await tx.select().from(schema.feedback).where(eq(schema.feedback.customerId, customerId));
  const messages = await tx.select().from(schema.messageLogs).where(eq(schema.messageLogs.customerId, customerId));
  const events = await tx.select().from(schema.activityEvents).where(eq(schema.activityEvents.customerId, customerId));
  return { customer, consents, loyaltyAccount: account[0] ?? null, loyaltyLedger: ledger, reservations, feedback, messages, activity: events };
}

/**
 * Erasure request: personal fields are removed, aggregates and the loyalty ledger keep their
 * numbers (financial records are not rewritten), and every consent is withdrawn.
 */
export async function anonymizeCustomer(tx: Tx, restaurantId: string, customerId: string, actorUserId: string, reason: string) {
  const [c] = await tx.select().from(schema.customers).where(eq(schema.customers.id, customerId)).for("update");
  if (!c) throw new DomainError("Customer not found.");
  if (c.anonymizedAt) throw new DomainError("This customer was already anonymized.");
  for (const channel of ["whatsapp", "sms", "email"] as const) {
    for (const purpose of ["marketing", "transactional"] as const) {
      await tx.insert(schema.customerConsents).values({
        restaurantId,
        customerId,
        channel,
        purpose,
        status: "withdrawn",
        source: "erasure_request",
        evidence: "Customer data erased on request",
        recordedBy: actorUserId,
      });
    }
  }
  await tx
    .update(schema.customers)
    .set({
      phone: null,
      name: null,
      email: null,
      birthMonth: null,
      birthDay: null,
      anniversary: null,
      notes: null,
      anonymizedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(schema.customers.id, customerId));
  await tx
    .update(schema.reservations)
    .set({ guestName: "Erased guest", guestPhone: "erased", requests: null, internalNotes: null })
    .where(eq(schema.reservations.customerId, customerId));
  await tx
    .update(schema.feedback)
    .set({ contactName: null, contactPhone: null, contactEmail: null, customerId: null, isAnonymous: true })
    .where(eq(schema.feedback.customerId, customerId));
  await tx.update(schema.messageLogs).set({ toAddress: "erased" }).where(eq(schema.messageLogs.customerId, customerId));
  await tx.delete(schema.customerSessions).where(eq(schema.customerSessions.customerId, customerId));
  await audit(tx, { restaurantId, actorUserId, action: "customer.anonymized", targetType: "customer", targetId: customerId, metadata: { reason } });
}

export async function consentSummary(tx: Tx, customerId: string) {
  const rows = await tx.execute<{ channel: string; purpose: string; status: string; created_at: string; source: string }>(sql`
    select distinct on (channel, purpose) channel, purpose, status, created_at, source
    from customer_consents where customer_id = ${customerId}
    order by channel, purpose, created_at desc`);
  return rows.rows;
}

