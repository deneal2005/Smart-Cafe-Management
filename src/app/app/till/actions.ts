"use server";

import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { tenantAction } from "@/server/action";
import { assertBranch } from "@/server/auth/context";
import { schema, type Tx } from "@/server/db";
import { DomainError } from "@/server/errors";
import { bool, money, optionalText, text, uuid } from "@/lib/fields";
import { recordEvent } from "@/server/services/activity";
import { emitAutomationEvent } from "@/server/services/automation";
import { findOrCreateCustomer, requirePhone } from "@/server/services/customers";
import { enrol, postTransaction, recordBill, refundBill, useVoucher } from "@/server/services/loyalty";
import { recordConsent } from "@/server/services/messaging";

async function summary(tx: Tx, customerId: string) {
  const [c] = await tx.select().from(schema.customers).where(eq(schema.customers.id, customerId));
  const [a] = await tx.select().from(schema.loyaltyAccounts).where(eq(schema.loyaltyAccounts.customerId, customerId));
  const vouchers = await tx
    .select({ code: schema.rewardRedemptions.code, name: schema.loyaltyRewards.name, expiresAt: schema.rewardRedemptions.expiresAt })
    .from(schema.rewardRedemptions)
    .innerJoin(schema.loyaltyRewards, eq(schema.loyaltyRewards.id, schema.rewardRedemptions.rewardId))
    .where(and(eq(schema.rewardRedemptions.customerId, customerId), eq(schema.rewardRedemptions.status, "issued")))
    .orderBy(desc(schema.rewardRedemptions.createdAt));
  return {
    id: c.id,
    name: c.name,
    phone: c.phone,
    visits: c.visitCount,
    member: !!a,
    balance: a?.balance ?? 0,
    vouchers: vouchers.map((v) => ({ ...v, expiresAt: v.expiresAt.toISOString() })),
  };
}
export type GuestSummary = Awaited<ReturnType<typeof summary>>;

export const findGuest = tenantAction({ permission: "loyalty.transact", schema: z.object({ phone: z.string().trim().min(6, "Enter the guest's mobile number").max(20) }) }, async ({ phone }, ctx) => {
  const p = requirePhone(phone, ctx.restaurant.country);
  const [c] = await ctx.tx.select({ id: schema.customers.id }).from(schema.customers).where(eq(schema.customers.phone, p));
  return c ? { found: true as const, guest: await summary(ctx.tx, c.id) } : { found: false as const, phone: p };
});

export const addGuest = tenantAction(
  {
    permission: "loyalty.transact",
    feature: "loyalty",
    schema: z.object({ phone: text(20), name: text(80), updates: bool, offers: bool }),
  },
  async (input, ctx) => {
    const c = await findOrCreateCustomer(ctx.tx, { restaurantId: ctx.restaurant.id, phone: input.phone, name: input.name, source: "staff", country: ctx.restaurant.country });
    await enrol(ctx.tx, ctx.restaurant.id, c.id);
    const evidence = `Recorded by ${ctx.user.name} at the till: guest agreed verbally`;
    if (input.updates) await recordConsent(ctx.tx, { restaurantId: ctx.restaurant.id, customerId: c.id, channel: "whatsapp", purpose: "transactional", granted: true, source: "staff_till", evidence, recordedBy: ctx.user.id });
    if (input.offers) await recordConsent(ctx.tx, { restaurantId: ctx.restaurant.id, customerId: c.id, channel: "whatsapp", purpose: "marketing", granted: true, source: "staff_till", evidence, recordedBy: ctx.user.id });
    await recordEvent(ctx.tx, { restaurantId: ctx.restaurant.id, type: "customer.registered", customerId: c.id, source: "staff", reliability: "verified", metadata: { by: "till" } });
    await emitAutomationEvent(ctx.tx, { restaurantId: ctx.restaurant.id, trigger: "customer.registered", customerId: c.id, eventKey: `registered:${c.id}` });
    return summary(ctx.tx, c.id);
  },
);

export const enrolGuest = tenantAction({ permission: "loyalty.transact", feature: "loyalty", schema: z.object({ customerId: uuid }) }, async ({ customerId }, ctx) => {
  await enrol(ctx.tx, ctx.restaurant.id, customerId);
  await emitAutomationEvent(ctx.tx, { restaurantId: ctx.restaurant.id, trigger: "customer.registered", customerId, eventKey: `registered:${customerId}` });
  return summary(ctx.tx, customerId);
});

export const recordBillAction = tenantAction(
  {
    permission: "loyalty.transact",
    feature: "loyalty",
    schema: z.object({ customerId: uuid, branchId: uuid, billNumber: text(40), amount: money }),
  },
  async (input, ctx) => {
    assertBranch(ctx, input.branchId);
    const { pointsEarned } = await recordBill(ctx.tx, {
      restaurantId: ctx.restaurant.id,
      branchId: input.branchId,
      customerId: input.customerId,
      externalRef: input.billNumber.toUpperCase(),
      amountMinor: input.amount,
      occurredAt: new Date(),
      source: "staff_entry",
      actorUserId: ctx.user.id,
    });
    return { pointsEarned, guest: await summary(ctx.tx, input.customerId) };
  },
);

export const useVoucherAction = tenantAction(
  { permission: "loyalty.transact", schema: z.object({ code: text(12), branchId: uuid }) },
  async ({ code, branchId }, ctx) => {
    assertBranch(ctx, branchId);
    return useVoucher(ctx.tx, ctx.restaurant.id, code, branchId, ctx.user.id);
  },
);

export const refundBillAction = tenantAction(
  { permission: "loyalty.adjust", schema: z.object({ billId: uuid, reason: text(200) }) },
  async ({ billId, reason }, ctx) => refundBill(ctx.tx, ctx.restaurant.id, billId, reason, ctx.user.id),
);

export const adjustPoints = tenantAction(
  {
    permission: "loyalty.adjust",
    schema: z.object({
      customerId: uuid,
      points: z.coerce.number().int().refine((n) => n !== 0 && Math.abs(n) <= 100_000, "Enter a non-zero number of points"),
      reason: text(200),
      requestKey: z.string().min(8).max(64),
      note: optionalText(200),
    }),
  },
  async (input, ctx) => {
    const [a] = await ctx.tx.select().from(schema.loyaltyAccounts).where(eq(schema.loyaltyAccounts.customerId, input.customerId));
    if (!a) throw new DomainError("This guest is not a rewards member.");
    await postTransaction(ctx.tx, {
      restaurantId: ctx.restaurant.id,
      customerId: input.customerId,
      kind: "adjust",
      points: input.points,
      sourceType: "staff_adjustment",
      idempotencyKey: `adjust:${input.requestKey}`,
      reason: `Adjustment by ${ctx.user.name}: ${input.reason}`,
      actorUserId: ctx.user.id,
    });
  },
);
