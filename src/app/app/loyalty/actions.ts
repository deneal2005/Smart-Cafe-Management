"use server";

import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { tenantAction } from "@/server/action";
import { schema } from "@/server/db";
import { DomainError } from "@/server/errors";
import { bool, int, money, optionalInt, optionalText, optionalUuid, text, uuid } from "@/lib/fields";
import { audit } from "@/server/services/activity";
import { cancelRedemption } from "@/server/services/loyalty";

/**
 * Rule changes bump `version`. Past ledger rows keep the rule snapshot they were computed with,
 * so editing the earn rate never rewrites history.
 */
export const saveProgram = tenantAction(
  {
    permission: "loyalty.configure",
    feature: "loyalty",
    schema: z.object({
      isEnabled: bool,
      name: text(40),
      earnPoints: int(0, 1000),
      earnPer: money.refine((v) => v > 0, "Must be more than zero"),
      minBill: money,
      minRedeemPoints: int(0, 1_000_000),
      pointsExpiryDays: optionalInt(30, 3650),
      welcomeBonus: int(0, 100_000),
      birthdayBonus: int(0, 100_000),
      referrerBonus: int(0, 100_000),
      refereeBonus: int(0, 100_000),
      terms: optionalText(1500),
    }),
  },
  async (v, ctx) => {
    const [before] = await ctx.tx.select().from(schema.loyaltyPrograms).where(eq(schema.loyaltyPrograms.restaurantId, ctx.restaurant.id));
    const next = {
      isEnabled: v.isEnabled,
      name: v.name,
      earnPoints: v.earnPoints,
      earnPerMinor: v.earnPer,
      minBillMinor: v.minBill,
      minRedeemPoints: v.minRedeemPoints,
      pointsExpiryDays: v.pointsExpiryDays,
      welcomeBonus: v.welcomeBonus,
      birthdayBonus: v.birthdayBonus,
      referrerBonus: v.referrerBonus,
      refereeBonus: v.refereeBonus,
      terms: v.terms,
    };
    await ctx.tx
      .update(schema.loyaltyPrograms)
      .set({ ...next, version: sql`${schema.loyaltyPrograms.version} + 1`, updatedAt: new Date() })
      .where(eq(schema.loyaltyPrograms.restaurantId, ctx.restaurant.id));
    await audit(ctx.tx, {
      restaurantId: ctx.restaurant.id,
      actorUserId: ctx.user.id,
      action: "loyalty.rules_updated",
      metadata: { before: before ? { earnPoints: before.earnPoints, earnPerMinor: before.earnPerMinor, minBillMinor: before.minBillMinor, version: before.version } : null, after: next },
    });
  },
);

export const saveReward = tenantAction(
  {
    permission: "loyalty.configure",
    feature: "loyalty",
    schema: z.object({
      id: optionalUuid,
      name: text(60),
      description: optionalText(200),
      pointsCost: int(1, 1_000_000),
      validDays: int(1, 365),
      stock: optionalInt(0, 1_000_000),
      isActive: bool,
    }),
  },
  async ({ id, ...v }, ctx) => {
    if (id) {
      const r = await ctx.tx.update(schema.loyaltyRewards).set(v).where(eq(schema.loyaltyRewards.id, id)).returning();
      if (!r.length) throw new DomainError("Reward not found.");
    } else {
      await ctx.tx.insert(schema.loyaltyRewards).values({ restaurantId: ctx.restaurant.id, ...v });
    }
    await audit(ctx.tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: id ? "loyalty.reward_updated" : "loyalty.reward_created", metadata: v });
  },
);

export const cancelVoucher = tenantAction({ permission: "loyalty.adjust", schema: z.object({ id: uuid }) }, async ({ id }, ctx) => {
  await cancelRedemption(ctx.tx, ctx.restaurant.id, id, ctx.user.id);
});
