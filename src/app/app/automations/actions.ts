"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { tenantAction } from "@/server/action";
import { schema } from "@/server/db";
import { DomainError } from "@/server/errors";
import { int, optionalUuid, text, uuid } from "@/lib/fields";
import { audit } from "@/server/services/activity";
import { TRIGGERS } from "@/server/services/automation";

const trigger = z.enum(Object.keys(TRIGGERS) as [string, ...string[]]);

export const saveWorkflow = tenantAction(
  {
    permission: "automations.manage",
    feature: "automations",
    schema: z.object({ id: optionalUuid, name: text(80), trigger, templateId: uuid, delayMinutes: int(0, 60 * 24 * 30), configValue: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().int().min(0).max(365).optional()) }),
  },
  async ({ id, configValue, ...v }, ctx) => {
    const [t] = await ctx.tx.select().from(schema.messageTemplates).where(eq(schema.messageTemplates.id, v.templateId));
    if (!t || t.category === "authentication") throw new DomainError("Choose a utility or marketing template.");
    const def = TRIGGERS[v.trigger as keyof typeof TRIGGERS] as { configKey?: string };
    if (def.configKey && configValue === undefined) throw new DomainError("Set the number of days for this trigger.", "invalid", { configValue: ["Required"] });
    const triggerConfig = def.configKey ? { [def.configKey]: configValue! } : {};
    if (id) {
      const r = await ctx.tx.update(schema.automationWorkflows).set({ ...v, triggerConfig }).where(eq(schema.automationWorkflows.id, id)).returning();
      if (!r.length) throw new DomainError("Automation not found.");
    } else {
      await ctx.tx.insert(schema.automationWorkflows).values({ ...v, triggerConfig, restaurantId: ctx.restaurant.id });
    }
    await audit(ctx.tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: id ? "automation.updated" : "automation.created", metadata: { trigger: v.trigger } });
  },
);

export const toggleWorkflow = tenantAction(
  { permission: "automations.manage", feature: "automations", schema: z.object({ id: uuid, isActive: z.boolean() }) },
  async ({ id, isActive }, ctx) => {
    const r = await ctx.tx.update(schema.automationWorkflows).set({ isActive }).where(eq(schema.automationWorkflows.id, id)).returning();
    if (!r.length) throw new DomainError("Automation not found.");
    await audit(ctx.tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: isActive ? "automation.on" : "automation.off", targetType: "automation", targetId: id });
  },
);
