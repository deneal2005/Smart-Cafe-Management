"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { tenantAction } from "@/server/action";
import { schema } from "@/server/db";
import { DomainError } from "@/server/errors";
import { optionalText, uuid } from "@/lib/fields";
import { audit } from "@/server/services/activity";

/** No payment gateway is connected, so a plan change is a request the platform team completes. */
export const requestPlanChange = tenantAction(
  { permission: "billing.manage", schema: z.object({ planId: uuid, note: optionalText(500) }) },
  async ({ planId, note }, ctx) => {
    const [plan] = await ctx.tx.select().from(schema.subscriptionPlans).where(eq(schema.subscriptionPlans.id, planId));
    if (!plan || !plan.isActive) throw new DomainError("That plan is not available.");
    await ctx.tx.insert(schema.supportTickets).values({
      restaurantId: ctx.restaurant.id,
      openedBy: ctx.user.id,
      subject: `Plan change to ${plan.name}`,
      body: `Requested by ${ctx.user.name} (${ctx.user.email}). Plan code: ${plan.code}.${note ? `\n\n${note}` : ""}`,
    });
    await audit(ctx.tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: "billing.plan_change_requested", metadata: { plan: plan.code } });
  },
);

export const setCancelAtPeriodEnd = tenantAction(
  { permission: "billing.manage", schema: z.object({ cancel: z.boolean() }) },
  async ({ cancel }, ctx) => {
    const r = await ctx.tx.update(schema.subscriptions).set({ cancelAtPeriodEnd: cancel, updatedAt: new Date() }).where(eq(schema.subscriptions.restaurantId, ctx.restaurant.id)).returning();
    if (!r.length) throw new DomainError("No subscription found.");
    await audit(ctx.tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: cancel ? "billing.cancel_scheduled" : "billing.cancel_undone" });
  },
);

