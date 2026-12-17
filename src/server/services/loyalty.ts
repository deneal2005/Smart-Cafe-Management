import { and, desc, eq, gt, lte, sql } from "drizzle-orm";
import { schema, type Tx } from "@/server/db";
import { DomainError, pgCode, pgConstraint } from "@/server/errors";
import { publicCode } from "@/server/lib/crypto";
import { audit, recordEvent } from "./activity";
import { emitAutomationEvent } from "./automation";
import { countVisit } from "./customers";

type Program = typeof schema.loyaltyPrograms.$inferSelect;
type Kind = (typeof schema.loyaltyKind.enumValues)[number];

/* ───────────── Pure rules ───────────── */

/** Points for a verified bill. Bills below the minimum earn nothing; partial steps round down. */
export function computeEarnPoints(amountMinor: number, p: Pick<Program, "earnPoints" | "earnPerMinor" | "minBillMinor">) {
  if (amountMinor <= 0 || amountMinor < p.minBillMinor) return 0;
  return Math.floor(amountMinor / p.earnPerMinor) * p.earnPoints;
}

/**
 * First-in-first-out expiry: debits consume the oldest points first, so whatever part of the
 * already-expired lots the debits have not consumed is what expires now.
 */
export function computeExpiringPoints(expiredLotsTotal: number, debitsTotal: number, balance: number) {
  return Math.max(0, Math.min(balance, expiredLotsTotal - debitsTotal));
}

/* ───────────── Ledger ───────────── */

export async function getProgram(tx: Tx, restaurantId: string): Promise<Program> {
  const [p] = await tx.select().from(schema.loyaltyPrograms).where(eq(schema.loyaltyPrograms.restaurantId, restaurantId));
  if (!p) throw new DomainError("Loyalty is not set up for this restaurant yet.");
  return p;
}

export async function getAccount(tx: Tx, customerId: string) {
  const [a] = await tx.select().from(schema.loyaltyAccounts).where(eq(schema.loyaltyAccounts.customerId, customerId));
  return a ?? null;
}

export async function enrol(tx: Tx, restaurantId: string, customerId: string) {
  await tx.insert(schema.loyaltyAccounts).values({ restaurantId, customerId }).onConflictDoNothing();
  const account = await getAccount(tx, customerId);
  if (!account) throw new Error("loyalty account missing after enrol");
  return account;
}

type PostInput = {
  restaurantId: string;
  customerId: string;
  kind: Kind;
  points: number;
  sourceType: string;
  sourceRef?: string;
  idempotencyKey: string;
  reason: string;
  actorUserId?: string | null;
  branchId?: string | null;
  reversalOf?: string;
  ruleSnapshot?: Record<string, unknown>;
  expiresAt?: Date | null;
};

/**
 * The only way points move. Locks the account row, refuses negative balances, and returns the
 * existing row when the idempotency key was already used (duplicate webhook, double click).
 */
export async function postTransaction(tx: Tx, input: PostInput) {
  const [existing] = await tx
    .select()
    .from(schema.loyaltyTransactions)
    .where(eq(schema.loyaltyTransactions.idempotencyKey, input.idempotencyKey));
  if (existing) return { transaction: existing, duplicate: true as const };

  const [account] = await tx
    .select()
    .from(schema.loyaltyAccounts)
    .where(eq(schema.loyaltyAccounts.customerId, input.customerId))
    .for("update");
  if (!account) throw new DomainError("This customer is not a loyalty member.");

  const balanceAfter = account.balance + input.points;
  if (balanceAfter < 0) {
    throw new DomainError(`Not enough points: balance is ${account.balance}, this needs ${-input.points}.`, "insufficient_points");
  }
  try {
    const [row] = await tx
      .insert(schema.loyaltyTransactions)
      .values({
        restaurantId: input.restaurantId,
        accountId: account.id,
        customerId: input.customerId,
        branchId: input.branchId ?? null,
        kind: input.kind,
        points: input.points,
        balanceAfter,
        sourceType: input.sourceType,
        sourceRef: input.sourceRef,
        idempotencyKey: input.idempotencyKey,
        reason: input.reason,
        reversalOf: input.reversalOf,
        actorUserId: input.actorUserId ?? null,
        ruleSnapshot: input.ruleSnapshot,
        expiresAt: input.expiresAt ?? null,
      })
      .returning();
    const credit = input.kind === "earn" || input.kind === "bonus";
    const redeemed = input.kind === "redeem";
    await tx
      .update(schema.loyaltyAccounts)
      .set({
        balance: balanceAfter,
        lifetimeEarned: sql`${schema.loyaltyAccounts.lifetimeEarned} + ${credit ? input.points : 0}`,
        lifetimeRedeemed: sql`${schema.loyaltyAccounts.lifetimeRedeemed} + ${redeemed ? -input.points : 0}`,
      })
      .where(eq(schema.loyaltyAccounts.id, account.id));
    return { transaction: row, duplicate: false as const };
  } catch (err) {
    if (pgCode(err) === "23505" && pgConstraint(err) === "loyalty_transactions_reversal_key") {
      throw new DomainError("This transaction has already been reversed.", "already_reversed");
    }
    throw err;
  }
}

/* ───────────── Verified bills ───────────── */

export type RecordBillInput = {
  restaurantId: string;
  branchId: string;
  customerId: string;
  externalRef: string;
  amountMinor: number;
  occurredAt: Date;
  source: "staff_entry" | "pos" | "payment";
  actorUserId?: string | null;
};

export async function recordBill(tx: Tx, input: RecordBillInput) {
  const [branch] = await tx.select({ id: schema.branches.id }).from(schema.branches).where(eq(schema.branches.id, input.branchId));
  if (!branch) throw new DomainError("Choose a valid branch.");
  const [customer] = await tx.select().from(schema.customers).where(eq(schema.customers.id, input.customerId));
  if (!customer || customer.anonymizedAt) throw new DomainError("Customer not found.");

  let bill: typeof schema.bills.$inferSelect;
  try {
    [bill] = await tx
      .insert(schema.bills)
      .values({
        restaurantId: input.restaurantId,
        branchId: input.branchId,
        customerId: input.customerId,
        source: input.source,
        externalRef: input.externalRef,
        amountMinor: input.amountMinor,
        occurredAt: input.occurredAt,
        enteredBy: input.actorUserId ?? null,
      })
      .returning();
  } catch (err) {
    if (pgCode(err) === "23505") {
      throw new DomainError(`Bill ${input.externalRef} has already been recorded. Points are only awarded once per bill.`, "duplicate_bill");
    }
    throw err;
  }

  // Referral bonuses pay on the referred guest's first verified bill.
  const [{ priorBills }] = await tx
    .select({ priorBills: sql<number>`count(*)::int` })
    .from(schema.bills)
    .where(and(eq(schema.bills.customerId, input.customerId), sql`${schema.bills.id} <> ${bill.id}`));
  const firstBill = priorBills === 0;
  const [restaurant] = await tx.select({ tz: schema.restaurants.timezone }).from(schema.restaurants).where(eq(schema.restaurants.id, input.restaurantId));
  await tx
    .update(schema.customers)
    .set({ verifiedSpendMinor: sql`${schema.customers.verifiedSpendMinor} + ${input.amountMinor}` })
    .where(eq(schema.customers.id, input.customerId));
  await countVisit(tx, input.customerId, input.occurredAt, restaurant?.tz ?? "UTC");

  await recordEvent(tx, {
    restaurantId: input.restaurantId,
    type: "visit.verified",
    customerId: input.customerId,
    branchId: input.branchId,
    source: input.source === "staff_entry" ? "staff" : "integration",
    reliability: "verified",
    refType: "bill",
    refId: bill.id,
    metadata: { amountMinor: input.amountMinor, billRef: input.externalRef },
    occurredAt: input.occurredAt,
  });

  let pointsEarned = 0;
  const program = await getProgram(tx, input.restaurantId);
  const account = await getAccount(tx, input.customerId);
  if (program.isEnabled && account) {
    pointsEarned = computeEarnPoints(input.amountMinor, program);
    if (pointsEarned > 0) {
      await postTransaction(tx, {
        restaurantId: input.restaurantId,
        customerId: input.customerId,
        branchId: input.branchId,
        kind: "earn",
        points: pointsEarned,
        sourceType: "bill",
        sourceRef: bill.id,
        idempotencyKey: `bill:${bill.id}:earn`,
        reason: `Bill ${input.externalRef}`,
        actorUserId: input.actorUserId,
        ruleSnapshot: {
          version: program.version,
          earnPoints: program.earnPoints,
          earnPerMinor: program.earnPerMinor,
          minBillMinor: program.minBillMinor,
        },
        expiresAt: program.pointsExpiryDays ? new Date(input.occurredAt.getTime() + program.pointsExpiryDays * 86_400_000) : null,
      });
      await recordEvent(tx, {
        restaurantId: input.restaurantId,
        type: "loyalty.points_earned",
        customerId: input.customerId,
        branchId: input.branchId,
        source: "system",
        reliability: "verified",
        refType: "bill",
        refId: bill.id,
        metadata: { points: pointsEarned },
      });
      await emitAutomationEvent(tx, {
        restaurantId: input.restaurantId,
        trigger: "loyalty.points_earned",
        customerId: input.customerId,
        eventKey: `bill:${bill.id}`,
      });
    }
    if (firstBill) await rewardReferral(tx, input.restaurantId, input.customerId, program, input.actorUserId);
  }

  await emitAutomationEvent(tx, {
    restaurantId: input.restaurantId,
    trigger: "visit.verified",
    customerId: input.customerId,
    eventKey: `bill:${bill.id}`,
  });
  await audit(tx, {
    restaurantId: input.restaurantId,
    actorUserId: input.actorUserId,
    action: "bill.recorded",
    targetType: "bill",
    targetId: bill.id,
    metadata: { amountMinor: input.amountMinor, externalRef: input.externalRef, pointsEarned },
  });
  return { bill, pointsEarned };
}

/** Referral bonuses are paid once, when the referred guest's first verified bill is recorded. */
async function rewardReferral(tx: Tx, restaurantId: string, refereeId: string, program: Program, actorUserId?: string | null) {
  const [ref] = await tx
    .select()
    .from(schema.referrals)
    .where(and(eq(schema.referrals.refereeId, refereeId), eq(schema.referrals.status, "pending")))
    .for("update");
  if (!ref) return;
  const pairs: [string, number, string][] = [
    [ref.referrerId, program.referrerBonus, "referrer"],
    [ref.refereeId, program.refereeBonus, "referee"],
  ];
  for (const [customerId, points, role] of pairs) {
    if (points > 0 && (await getAccount(tx, customerId))) {
      await postTransaction(tx, {
        restaurantId,
        customerId,
        kind: "bonus",
        points,
        sourceType: "referral",
        sourceRef: ref.id,
        idempotencyKey: `referral:${ref.id}:${role}`,
        reason: role === "referrer" ? "Referral: a friend's first visit" : "Referral welcome bonus",
        actorUserId,
        ruleSnapshot: { version: program.version, referrerBonus: program.referrerBonus, refereeBonus: program.refereeBonus },
      });
    }
  }
  await tx.update(schema.referrals).set({ status: "rewarded", rewardedAt: new Date() }).where(eq(schema.referrals.id, ref.id));
}

export async function refundBill(tx: Tx, restaurantId: string, billId: string, reason: string, actorUserId: string) {
  const [bill] = await tx.select().from(schema.bills).where(eq(schema.bills.id, billId)).for("update");
  if (!bill) throw new DomainError("Bill not found.");
  if (bill.status === "refunded") throw new DomainError("This bill was already refunded.");
  await tx
    .update(schema.bills)
    .set({ status: "refunded", refundedAt: new Date(), refundReason: reason })
    .where(eq(schema.bills.id, billId));
  if (bill.customerId) {
    await tx
      .update(schema.customers)
      .set({ verifiedSpendMinor: sql`greatest(0, ${schema.customers.verifiedSpendMinor} - ${bill.amountMinor})` })
      .where(eq(schema.customers.id, bill.customerId));
  }
  const [earn] = await tx
    .select()
    .from(schema.loyaltyTransactions)
    .where(eq(schema.loyaltyTransactions.idempotencyKey, `bill:${bill.id}:earn`));
  let reversed = 0;
  let shortfall = 0;
  if (earn && bill.customerId) {
    const account = await getAccount(tx, bill.customerId);
    reversed = Math.min(earn.points, account?.balance ?? 0);
    shortfall = earn.points - reversed;
    if (reversed > 0) {
      await postTransaction(tx, {
        restaurantId,
        customerId: bill.customerId,
        branchId: bill.branchId,
        kind: "reverse_earn",
        points: -reversed,
        sourceType: "reversal",
        sourceRef: bill.id,
        idempotencyKey: `bill:${bill.id}:reverse`,
        reversalOf: earn.id,
        reason:
          shortfall > 0
            ? `Refund of bill ${bill.externalRef}: ${shortfall} points were already redeemed and could not be reversed`
            : `Refund of bill ${bill.externalRef}`,
        actorUserId,
      });
    }
  }
  await audit(tx, {
    restaurantId,
    actorUserId,
    action: "bill.refunded",
    targetType: "bill",
    targetId: bill.id,
    metadata: { reason, pointsReversed: reversed, shortfall },
  });
  return { reversed, shortfall };
}

/* ───────────── Rewards ───────────── */

export async function redeemReward(
  tx: Tx,
  input: { restaurantId: string; customerId: string; rewardId: string; requestKey: string; actorUserId?: string | null },
) {
  const idempotencyKey = `redeem:${input.customerId}:${input.requestKey}`;
  const [prior] = await tx
    .select({ redemption: schema.rewardRedemptions })
    .from(schema.rewardRedemptions)
    .innerJoin(schema.loyaltyTransactions, eq(schema.loyaltyTransactions.id, schema.rewardRedemptions.transactionId))
    .where(eq(schema.loyaltyTransactions.idempotencyKey, idempotencyKey));
  if (prior) return prior.redemption;

  const program = await getProgram(tx, input.restaurantId);
  if (!program.isEnabled) throw new DomainError("The rewards programme is paused.");
  const [reward] = await tx
    .select()
    .from(schema.loyaltyRewards)
    .where(and(eq(schema.loyaltyRewards.id, input.rewardId), eq(schema.loyaltyRewards.isActive, true)))
    .for("update");
  if (!reward) throw new DomainError("This reward is no longer available.");
  if (reward.pointsCost < program.minRedeemPoints) {
    throw new DomainError(`Rewards can be redeemed from ${program.minRedeemPoints} points.`);
  }
  if (reward.stock !== null) {
    if (reward.stock <= 0) throw new DomainError("This reward is out of stock.");
    await tx.update(schema.loyaltyRewards).set({ stock: reward.stock - 1 }).where(eq(schema.loyaltyRewards.id, reward.id));
  }
  const { transaction } = await postTransaction(tx, {
    restaurantId: input.restaurantId,
    customerId: input.customerId,
    kind: "redeem",
    points: -reward.pointsCost,
    sourceType: "reward_redemption",
    sourceRef: reward.id,
    idempotencyKey,
    reason: `Redeemed: ${reward.name}`,
    actorUserId: input.actorUserId,
  });
  const [redemption] = await tx
    .insert(schema.rewardRedemptions)
    .values({
      restaurantId: input.restaurantId,
      customerId: input.customerId,
      rewardId: reward.id,
      transactionId: transaction.id,
      code: publicCode(8),
      pointsCost: reward.pointsCost,
      expiresAt: new Date(Date.now() + reward.validDays * 86_400_000),
    })
    .returning();
  await recordEvent(tx, {
    restaurantId: input.restaurantId,
    type: "loyalty.reward_redeemed",
    customerId: input.customerId,
    source: input.actorUserId ? "staff" : "customer",
    reliability: "verified",
    refType: "redemption",
    refId: redemption.id,
    metadata: { reward: reward.name, points: reward.pointsCost },
  });
  await emitAutomationEvent(tx, {
    restaurantId: input.restaurantId,
    trigger: "loyalty.reward_redeemed",
    customerId: input.customerId,
    eventKey: `redemption:${redemption.id}`,
  });
  return redemption;
}

export async function cancelRedemption(tx: Tx, restaurantId: string, redemptionId: string, actorUserId: string) {
  const [r] = await tx.select().from(schema.rewardRedemptions).where(eq(schema.rewardRedemptions.id, redemptionId)).for("update");
  if (!r) throw new DomainError("Voucher not found.");
  if (r.status !== "issued") throw new DomainError(`This voucher is already ${r.status}.`);
  await tx.update(schema.rewardRedemptions).set({ status: "cancelled" }).where(eq(schema.rewardRedemptions.id, r.id));
  await postTransaction(tx, {
    restaurantId,
    customerId: r.customerId,
    kind: "reverse_redeem",
    points: r.pointsCost,
    sourceType: "reversal",
    sourceRef: r.id,
    idempotencyKey: `redemption:${r.id}:cancel`,
    reversalOf: r.transactionId,
    reason: `Voucher ${r.code} cancelled, points returned`,
    actorUserId,
  });
  await tx
    .update(schema.loyaltyRewards)
    .set({ stock: sql`case when ${schema.loyaltyRewards.stock} is null then null else ${schema.loyaltyRewards.stock} + 1 end` })
    .where(eq(schema.loyaltyRewards.id, r.rewardId));
  await audit(tx, { restaurantId, actorUserId, action: "voucher.cancelled", targetType: "redemption", targetId: r.id });
}

export async function useVoucher(tx: Tx, restaurantId: string, code: string, branchId: string, actorUserId: string) {
  const [r] = await tx
    .select({ redemption: schema.rewardRedemptions, reward: schema.loyaltyRewards, customer: schema.customers })
    .from(schema.rewardRedemptions)
    .innerJoin(schema.loyaltyRewards, eq(schema.loyaltyRewards.id, schema.rewardRedemptions.rewardId))
    .innerJoin(schema.customers, eq(schema.customers.id, schema.rewardRedemptions.customerId))
    .where(eq(schema.rewardRedemptions.code, code.trim().toUpperCase()))
    .for("update", { of: schema.rewardRedemptions });
  if (!r) throw new DomainError("No voucher with that code.");
  if (r.redemption.status !== "issued") throw new DomainError(`This voucher is already ${r.redemption.status}.`);
  if (r.redemption.expiresAt < new Date()) {
    throw new DomainError("This voucher has expired. Cancel it to return the points if your policy allows.");
  }
  await tx
    .update(schema.rewardRedemptions)
    .set({ status: "used", usedAt: new Date(), usedBy: actorUserId, usedBranchId: branchId })
    .where(eq(schema.rewardRedemptions.id, r.redemption.id));
  await audit(tx, { restaurantId, actorUserId, action: "voucher.used", targetType: "redemption", targetId: r.redemption.id });
  return { reward: r.reward.name, customer: r.customer.name ?? r.customer.phone };
}

/* ───────────── Bonuses & expiry ───────────── */

export async function awardBonus(
  tx: Tx,
  input: { restaurantId: string; customerId: string; points: number; key: string; reason: string; actorUserId?: string | null },
) {
  if (input.points <= 0) return null;
  const program = await getProgram(tx, input.restaurantId);
  return postTransaction(tx, {
    restaurantId: input.restaurantId,
    customerId: input.customerId,
    kind: "bonus",
    points: input.points,
    sourceType: "promotion",
    idempotencyKey: input.key,
    reason: input.reason,
    actorUserId: input.actorUserId,
    ruleSnapshot: { version: program.version },
    expiresAt: program.pointsExpiryDays ? new Date(Date.now() + program.pointsExpiryDays * 86_400_000) : null,
  });
}

export async function expirePoints(tx: Tx, restaurantId: string, now = new Date()) {
  const accounts = await tx
    .selectDistinct({ customerId: schema.loyaltyTransactions.customerId })
    .from(schema.loyaltyTransactions)
    .where(and(lte(schema.loyaltyTransactions.expiresAt, now), gt(schema.loyaltyTransactions.points, 0)));
  let expired = 0;
  for (const { customerId } of accounts) {
    const [t] = await tx
      .select({
        lots: sql<number>`coalesce(sum(points) filter (where points > 0 and expires_at <= ${now.toISOString()}::timestamptz), 0)::int`,
        debits: sql<number>`coalesce(-sum(points) filter (where points < 0), 0)::int`,
      })
      .from(schema.loyaltyTransactions)
      .where(eq(schema.loyaltyTransactions.customerId, customerId));
    const account = await getAccount(tx, customerId);
    const amount = computeExpiringPoints(t.lots, t.debits, account?.balance ?? 0);
    if (amount > 0) {
      await postTransaction(tx, {
        restaurantId,
        customerId,
        kind: "expire",
        points: -amount,
        sourceType: "expiry",
        idempotencyKey: `expire:${customerId}:${now.toISOString().slice(0, 10)}`,
        reason: `${amount} points expired`,
      });
      expired += amount;
    }
  }
  return expired;
}

export async function customerLedger(tx: Tx, customerId: string, limit = 50) {
  return tx
    .select()
    .from(schema.loyaltyTransactions)
    .where(eq(schema.loyaltyTransactions.customerId, customerId))
    .orderBy(desc(schema.loyaltyTransactions.createdAt))
    .limit(limit);
}

/** Points that will expire within `withinDays` if nothing else is redeemed (same FIFO rule as the job). */
export async function expiringSoon(tx: Tx, customerId: string, balance: number, withinDays = 30) {
  const horizon = new Date(Date.now() + withinDays * 86_400_000).toISOString();
  const [t] = await tx
    .select({
      lots: sql<number>`coalesce(sum(points) filter (where points > 0 and expires_at <= ${horizon}::timestamptz), 0)::int`,
      debits: sql<number>`coalesce(-sum(points) filter (where points < 0), 0)::int`,
      nextExpiry: sql<string | null>`min(expires_at) filter (where points > 0 and expires_at > now())`,
    })
    .from(schema.loyaltyTransactions)
    .where(eq(schema.loyaltyTransactions.customerId, customerId));
  return { points: computeExpiringPoints(t.lots, t.debits, balance), nextExpiry: t.nextExpiry ? new Date(t.nextExpiry) : null };
}

/** Daily: members whose shared birthday is today (restaurant time) get the configured bonus once a year. */
export async function awardBirthdayBonuses(tx: Tx, restaurantId: string, tz: string) {
  const program = await getProgram(tx, restaurantId);
  if (!program.isEnabled || program.birthdayBonus <= 0) return 0;
  const r = await tx.execute<{ id: string; year: string }>(sql`
    select c.id, extract(year from now() at time zone ${tz})::text as year
    from customers c join loyalty_accounts a on a.customer_id = c.id
    where c.anonymized_at is null
      and c.birth_month = extract(month from now() at time zone ${tz})
      and c.birth_day = extract(day from now() at time zone ${tz})`);
  let n = 0;
  for (const row of r.rows) {
    const res = await awardBonus(tx, { restaurantId, customerId: row.id, points: program.birthdayBonus, key: `birthday:${row.id}:${row.year}`, reason: "Birthday bonus" });
    if (res && !res.duplicate) n++;
  }
  return n;
}
