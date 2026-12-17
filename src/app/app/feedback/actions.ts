"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { tenantAction } from "@/server/action";
import { schema } from "@/server/db";
import { DomainError } from "@/server/errors";
import { text, uuid } from "@/lib/fields";
import { audit } from "@/server/services/activity";
import { sendServiceText } from "@/server/services/messaging";

export const setFeedbackStatus = tenantAction(
  { permission: "feedback.manage", schema: z.object({ id: uuid, status: z.enum(["new", "under_review", "in_progress", "resolved"]) }) },
  async ({ id, status }, ctx) => {
    const r = await ctx.tx
      .update(schema.feedback)
      .set({ status, resolvedAt: status === "resolved" ? new Date() : null, assignedTo: ctx.user.id })
      .where(eq(schema.feedback.id, id))
      .returning();
    if (!r.length) throw new DomainError("Feedback not found.");
    await audit(ctx.tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: "feedback.status", targetType: "feedback", targetId: id, metadata: { status } });
  },
);

/**
 * Internal note, or a reply to the guest. Replies go out on WhatsApp only when the guest left a
 * number and messaged within the last 24 hours (WhatsApp's service window); otherwise the reply
 * is recorded and the result says it was not delivered.
 */
export const addFeedbackNote = tenantAction(
  { permission: "feedback.manage", schema: z.object({ id: uuid, kind: z.enum(["note", "response"]), body: text(1500) }) },
  async ({ id, kind, body }, ctx) => {
    const [f] = await ctx.tx.select().from(schema.feedback).where(eq(schema.feedback.id, id));
    if (!f) throw new DomainError("Feedback not found.");
    let messageLogId: string | undefined;
    let delivery: "not_applicable" | "queued" | "not_sent" = "not_applicable";
    let reason = "";
    if (kind === "response") {
      if (!f.contactPhone) {
        delivery = "not_sent";
        reason = "The guest did not leave a number.";
      } else {
        try {
          messageLogId = await sendServiceText(ctx.tx, {
            restaurantId: ctx.restaurant.id,
            customerId: f.customerId,
            to: f.contactPhone,
            body,
            reason: `Reply to feedback ${id} by ${ctx.user.name}`,
            dedupeKey: `feedback-reply:${id}:${Date.now()}`,
          });
          delivery = "queued";
        } catch (err) {
          delivery = "not_sent";
          reason = err instanceof DomainError ? err.message : "Could not queue the message.";
        }
      }
    }
    await ctx.tx.insert(schema.feedbackNotes).values({ restaurantId: ctx.restaurant.id, feedbackId: id, authorUserId: ctx.user.id, kind, body, messageLogId });
    if (f.status === "new") await ctx.tx.update(schema.feedback).set({ status: "under_review" }).where(eq(schema.feedback.id, id));
    return { delivery, reason };
  },
);
