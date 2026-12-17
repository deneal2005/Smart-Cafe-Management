"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { tenantAction } from "@/server/action";
import { schema } from "@/server/db";
import { DomainError } from "@/server/errors";
import { optionalText, text, uuid } from "@/lib/fields";
import { audit } from "@/server/services/activity";
import { anonymizeCustomer } from "@/server/services/customers";
import { recordConsent } from "@/server/services/messaging";

export const updateCustomer = tenantAction(
  {
    permission: "customers.manage",
    schema: z.object({
      id: uuid,
      name: optionalText(80),
      email: z.preprocess((v) => (v === "" ? null : v), z.email("Enter a valid email").nullable()),
      birthMonth: z.preprocess((v) => (v === "" ? null : v), z.coerce.number().int().min(1).max(12).nullable()),
      birthDay: z.preprocess((v) => (v === "" ? null : v), z.coerce.number().int().min(1).max(31).nullable()),
      notes: optionalText(1000),
    }),
  },
  async ({ id, ...v }, ctx) => {
    if ((v.birthMonth === null) !== (v.birthDay === null)) throw new DomainError("Enter both birth month and day, or neither.");
    const r = await ctx.tx.update(schema.customers).set({ ...v, updatedAt: new Date() }).where(eq(schema.customers.id, id)).returning();
    if (!r.length || r[0].anonymizedAt) throw new DomainError("Customer not found.");
    await audit(ctx.tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: "customer.updated", targetType: "customer", targetId: id, metadata: { fields: Object.keys(v) } });
  },
);

/** Staff can record a consent change the guest asked for, with a stated reason as evidence. */
export const changeConsent = tenantAction(
  {
    permission: "customers.manage",
    schema: z.object({ id: uuid, purpose: z.enum(["marketing", "transactional"]), granted: z.boolean(), evidence: text(300) }),
  },
  async ({ id, purpose, granted, evidence }, ctx) => {
    const [c] = await ctx.tx.select().from(schema.customers).where(eq(schema.customers.id, id));
    if (!c || c.anonymizedAt) throw new DomainError("Customer not found.");
    await recordConsent(ctx.tx, {
      restaurantId: ctx.restaurant.id,
      customerId: id,
      channel: "whatsapp",
      purpose,
      granted,
      source: "staff",
      evidence: `${ctx.user.name}: ${evidence}`,
      recordedBy: ctx.user.id,
    });
  },
);

export const eraseCustomer = tenantAction(
  { permission: "customers.privacy", schema: z.object({ id: uuid, reason: text(200), confirm: z.literal("ERASE", { error: "Type ERASE to confirm" }) }) },
  async ({ id, reason }, ctx) => {
    await anonymizeCustomer(ctx.tx, ctx.restaurant.id, id, ctx.user.id, reason);
  },
);
