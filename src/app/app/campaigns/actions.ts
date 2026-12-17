"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { tenantAction } from "@/server/action";
import { schema } from "@/server/db";
import { DomainError } from "@/server/errors";
import { zonedToUtc } from "@/server/lib/time";
import { optionalText, optionalUuid, text, uuid } from "@/lib/fields";
import { audit } from "@/server/services/activity";
import { previewAudience } from "@/server/services/campaigns";
import { segmentCount } from "@/server/services/segments";

const condition = z.discriminatedUnion("field", [
  z.object({ field: z.literal("visit_count"), op: z.enum(["gte", "lte", "eq"]), value: z.coerce.number().int().min(0) }),
  z.object({ field: z.literal("last_visit_days"), op: z.enum(["gte", "lte"]), value: z.coerce.number().int().min(1) }),
  z.object({ field: z.literal("registered_days"), op: z.enum(["gte", "lte"]), value: z.coerce.number().int().min(0) }),
  z.object({ field: z.literal("verified_spend"), op: z.enum(["gte", "lte"]), value: z.coerce.number().int().min(0) }),
  z.object({ field: z.literal("birthday_month"), op: z.enum(["current", "next"]) }),
  z.object({ field: z.literal("loyalty_member"), op: z.literal("is"), value: z.boolean() }),
  z.object({ field: z.literal("marketing_consent"), op: z.literal("is"), value: z.boolean() }),
  z.object({ field: z.literal("branch"), op: z.literal("visited"), value: z.uuid() }),
  z.object({ field: z.literal("upcoming_reservation"), op: z.literal("is"), value: z.boolean() }),
]);
const rules = z.object({ match: z.literal("all"), conditions: z.array(condition).min(1, "Add at least one rule").max(8) });

export const countSegment = tenantAction({ permission: "campaigns.manage", feature: "crm", schema: z.object({ rules }) }, async ({ rules }, ctx) => ({
  count: await segmentCount(ctx.tx, rules, ctx.restaurant.timezone),
}));

export const saveSegment = tenantAction(
  { permission: "campaigns.manage", feature: "crm", schema: z.object({ id: optionalUuid, name: text(60), description: optionalText(200), rules }) },
  async ({ id, ...v }, ctx) => {
    if (id) await ctx.tx.update(schema.customerSegments).set(v).where(eq(schema.customerSegments.id, id));
    else await ctx.tx.insert(schema.customerSegments).values({ ...v, restaurantId: ctx.restaurant.id, createdBy: ctx.user.id });
  },
);

export const previewCampaign = tenantAction(
  { permission: "campaigns.manage", feature: "campaigns", schema: z.object({ templateId: uuid, segmentId: optionalUuid }) },
  async (q, ctx) => previewAudience(ctx.tx, { templateId: q.templateId, segmentId: q.segmentId ?? null, tz: ctx.restaurant.timezone }),
);

export const createCampaign = tenantAction(
  { permission: "campaigns.manage", feature: "campaigns", schema: z.object({ name: text(80), templateId: uuid, segmentId: optionalUuid }) },
  async (v, ctx) => {
    const [t] = await ctx.tx.select().from(schema.messageTemplates).where(eq(schema.messageTemplates.id, v.templateId));
    if (!t) throw new DomainError("Choose a template.");
    if (t.category === "authentication") throw new DomainError("Authentication templates cannot be used for campaigns.");
    const [c] = await ctx.tx.insert(schema.campaigns).values({ ...v, segmentId: v.segmentId ?? null, restaurantId: ctx.restaurant.id, createdBy: ctx.user.id }).returning();
    await audit(ctx.tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: "campaign.created", targetType: "campaign", targetId: c.id });
    return { id: c.id };
  },
);

export const approveCampaign = tenantAction({ permission: "campaigns.approve", feature: "campaigns", schema: z.object({ id: uuid }) }, async ({ id }, ctx) => {
  const [c] = await ctx.tx.select().from(schema.campaigns).where(eq(schema.campaigns.id, id));
  if (!c || c.status !== "draft") throw new DomainError("Only draft campaigns can be approved.");
  await ctx.tx.update(schema.campaigns).set({ approvedBy: ctx.user.id, approvedAt: new Date() }).where(eq(schema.campaigns.id, id));
  await audit(ctx.tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: "campaign.approved", targetType: "campaign", targetId: id });
});

export const scheduleCampaign = tenantAction(
  {
    permission: "campaigns.approve",
    feature: "campaigns",
    schema: z.object({ id: uuid, when: z.enum(["now", "later"]), date: z.string().optional(), time: z.string().optional() }),
  },
  async ({ id, when, date, time }, ctx) => {
    const [c] = await ctx.tx.select().from(schema.campaigns).where(eq(schema.campaigns.id, id));
    if (!c || c.status !== "draft") throw new DomainError("Only draft campaigns can be scheduled.");
    if (!c.approvedAt) throw new DomainError("Approve the campaign first.");
    const at = when === "now" ? new Date() : date && time ? zonedToUtc(date, time, ctx.restaurant.timezone) : null;
    if (!at || (when === "later" && at < new Date())) throw new DomainError("Choose a time in the future.");
    await ctx.tx.update(schema.campaigns).set({ status: "scheduled", scheduledAt: at }).where(eq(schema.campaigns.id, id));
    await audit(ctx.tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: "campaign.scheduled", targetType: "campaign", targetId: id, metadata: { at } });
  },
);

export const cancelCampaign = tenantAction({ permission: "campaigns.manage", feature: "campaigns", schema: z.object({ id: uuid }) }, async ({ id }, ctx) => {
  const [c] = await ctx.tx.select().from(schema.campaigns).where(eq(schema.campaigns.id, id));
  if (!c || !["draft", "scheduled"].includes(c.status)) throw new DomainError("This campaign can no longer be cancelled.");
  await ctx.tx.update(schema.campaigns).set({ status: "cancelled" }).where(eq(schema.campaigns.id, id));
});
