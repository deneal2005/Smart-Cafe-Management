"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { tenantAction } from "@/server/action";
import { schema } from "@/server/db";
import { DomainError } from "@/server/errors";
import { optionalUuid, text, uuid } from "@/lib/fields";
import { TEMPLATE_VARIABLES, sendServiceText } from "@/server/services/messaging";

export const replyToConversation = tenantAction(
  { permission: "conversations.handle", feature: "whatsapp", schema: z.object({ id: uuid, body: text(4000) }) },
  async ({ id, body }, ctx) => {
    const [c] = await ctx.tx.select().from(schema.conversations).where(eq(schema.conversations.id, id));
    if (!c) throw new DomainError("Conversation not found.");
    const logId = await sendServiceText(ctx.tx, {
      restaurantId: ctx.restaurant.id,
      customerId: c.customerId,
      to: c.address,
      body,
      reason: `Staff reply by ${ctx.user.name} in conversation`,
      dedupeKey: `reply:${id}:${crypto.randomUUID()}`,
    });
    await ctx.tx.insert(schema.conversationMessages).values({ restaurantId: ctx.restaurant.id, conversationId: id, direction: "out", author: "staff", authorUserId: ctx.user.id, body, providerMessageId: null });
    await ctx.tx.update(schema.conversations).set({ status: "handed_over", assignedTo: c.assignedTo ?? ctx.user.id }).where(eq(schema.conversations.id, id));
    return { messageLogId: logId };
  },
);

export const setConversation = tenantAction(
  { permission: "conversations.handle", schema: z.object({ id: uuid, status: z.enum(["open", "handed_over", "closed"]), assignToMe: z.boolean().default(false) }) },
  async ({ id, status, assignToMe }, ctx) => {
    const r = await ctx.tx
      .update(schema.conversations)
      .set({ status, ...(assignToMe ? { assignedTo: ctx.user.id } : {}) })
      .where(eq(schema.conversations.id, id))
      .returning();
    if (!r.length) throw new DomainError("Conversation not found.");
  },
);

const variable = z.enum(Object.keys(TEMPLATE_VARIABLES) as [string, ...string[]]);

export const saveTemplate = tenantAction(
  {
    permission: "messaging.configure",
    schema: z
      .object({
        id: optionalUuid,
        name: z.string().trim().regex(/^[a-z0-9_]{1,512}$/, "Lowercase letters, numbers and underscores, as in WhatsApp Manager"),
        language: z.string().trim().regex(/^[a-z]{2}(_[A-Z]{2})?$/, "Use a code like en or en_US"),
        category: z.enum(["marketing", "utility", "authentication"]),
        body: text(1024),
        variables: z.array(variable).max(10).default([]),
      })
      .refine((v) => (v.body.match(/\{\{\d+\}\}/g) ?? []).length === v.variables.length || v.category === "authentication", {
        message: "Each {{n}} placeholder needs a value",
        path: ["variables"],
      }),
  },
  async ({ id, ...v }, ctx) => {
    if (id) {
      // Editing locally does not change the template approved by Meta, so approval must be re-checked.
      const r = await ctx.tx.update(schema.messageTemplates).set({ ...v, providerStatus: "unknown" }).where(eq(schema.messageTemplates.id, id)).returning();
      if (!r.length) throw new DomainError("Template not found.");
    } else {
      await ctx.tx.insert(schema.messageTemplates).values({ ...v, restaurantId: ctx.restaurant.id, channel: "whatsapp" });
    }
  },
);
