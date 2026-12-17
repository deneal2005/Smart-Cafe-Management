"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { schema } from "@/server/db";
import { DomainError } from "@/server/errors";
import { platformAction, platformAudit } from "@/server/platform";
import { bool, date, int, money, optionalText, stringArray, text, uuid } from "@/lib/fields";

export const setRestaurantStatus = platformAction(
  { area: "restaurants", schema: z.object({ id: uuid, status: z.enum(["active", "suspended"]), reason: optionalText(300) }) },
  async ({ id, status, reason }, ctx) => {
    if (status === "suspended" && !reason) throw new DomainError("Give a reason; the restaurant sees it.", "invalid", { reason: ["Required"] });
    const r = await ctx.tx
      .update(schema.restaurants)
      .set({ status, suspendedAt: status === "suspended" ? new Date() : null, suspensionReason: status === "suspended" ? reason : null })
      .where(eq(schema.restaurants.id, id))
      .returning();
    if (!r.length) throw new DomainError("Restaurant not found.");
    // Data is never deleted on suspension: the portal goes offline and changes are blocked.
    await platformAudit(ctx.tx, { actorUserId: ctx.userId, action: `restaurant.${status === "suspended" ? "suspended" : "reactivated"}`, restaurantId: id, metadata: { reason } });
  },
);

export const updateSubscription = platformAction(
  {
    area: "billing",
    schema: z.object({
      restaurantId: uuid,
      planId: uuid,
      status: z.enum(["trialing", "active", "past_due", "cancelled", "expired"]),
      trialEndsAt: z.preprocess((v) => (v === "" ? undefined : v), date.optional()),
      periodEnd: z.preprocess((v) => (v === "" ? undefined : v), date.optional()),
    }),
  },
  async (v, ctx) => {
    const values = {
      planId: v.planId,
      status: v.status,
      trialEndsAt: v.trialEndsAt ? new Date(`${v.trialEndsAt}T23:59:59Z`) : null,
      currentPeriodStart: v.status === "active" ? new Date() : null,
      currentPeriodEnd: v.periodEnd ? new Date(`${v.periodEnd}T23:59:59Z`) : null,
      updatedAt: new Date(),
    };
    const r = await ctx.tx.update(schema.subscriptions).set(values).where(eq(schema.subscriptions.restaurantId, v.restaurantId)).returning();
    if (!r.length) await ctx.tx.insert(schema.subscriptions).values({ restaurantId: v.restaurantId, ...values });
    await platformAudit(ctx.tx, { actorUserId: ctx.userId, action: "subscription.updated", restaurantId: v.restaurantId, metadata: { planId: v.planId, status: v.status } });
  },
);

export const recordInvoice = platformAction(
  { area: "billing", schema: z.object({ restaurantId: uuid, amount: money, status: z.enum(["open", "paid"]), reference: optionalText(100) }) },
  async (v, ctx) => {
    const number = `INV-${new Date().toISOString().slice(0, 7).replace("-", "")}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    await ctx.tx.insert(schema.invoices).values({ restaurantId: v.restaurantId, number, amountMinor: v.amount, currency: "INR", status: v.status, paidAt: v.status === "paid" ? new Date() : null, providerRef: v.reference });
    await platformAudit(ctx.tx, { actorUserId: ctx.userId, action: "invoice.recorded", restaurantId: v.restaurantId, metadata: { number, amount: v.amount, status: v.status } });
  },
);

const FEATURES = ["portal", "menu", "loyalty", "feedback", "offers", "reservations", "crm", "whatsapp", "campaigns", "automations", "analytics"] as const;

export const savePlan = platformAction(
  {
    area: "plans",
    schema: z.object({
      id: uuid,
      name: text(60),
      description: text(200),
      price: money,
      trialDays: int(0, 90),
      features: stringArray.pipe(z.array(z.enum(FEATURES))),
      branches: int(1, 1000),
      staff: int(1, 10_000),
      monthlyMessages: int(0, 10_000_000),
      isActive: bool,
    }),
  },
  async (v, ctx) => {
    await ctx.tx
      .update(schema.subscriptionPlans)
      .set({
        name: v.name,
        description: v.description,
        priceMinor: v.price,
        trialDays: v.trialDays,
        isActive: v.isActive,
        entitlements: { features: v.features, limits: { branches: v.branches, staff: v.staff, monthlyMessages: v.monthlyMessages } },
      })
      .where(eq(schema.subscriptionPlans.id, v.id));
    await platformAudit(ctx.tx, { actorUserId: ctx.userId, action: "plan.updated", targetType: "plan", targetId: v.id, metadata: { price: v.price, features: v.features } });
  },
);

export const answerTicket = platformAction(
  { area: "support", schema: z.object({ id: uuid, reply: text(3000), status: z.enum(["answered", "closed"]) }) },
  async ({ id, reply, status }, ctx) => {
    const [t] = await ctx.tx.update(schema.supportTickets).set({ platformReply: reply, status, updatedAt: new Date() }).where(eq(schema.supportTickets.id, id)).returning();
    if (!t) throw new DomainError("Ticket not found.");
    await platformAudit(ctx.tx, { actorUserId: ctx.userId, action: "support.answered", restaurantId: t.restaurantId, targetType: "ticket", targetId: id });
  },
);
