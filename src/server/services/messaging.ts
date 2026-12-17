import { and, desc, eq, inArray, lte, or, sql } from "drizzle-orm";
import { schema, type Tx } from "@/server/db";
import { DomainError } from "@/server/errors";
import { getWhatsApp } from "@/server/integrations";
import { sendTemplate, sendText } from "@/server/integrations/whatsapp";
import { logger } from "@/server/lib/logger";

type Customer = typeof schema.customers.$inferSelect;
type Template = typeof schema.messageTemplates.$inferSelect;

/* ───────────── Consent ───────────── */

export async function currentConsent(
  tx: Tx,
  customerId: string,
  channel: "whatsapp" | "sms" | "email",
  purpose: "marketing" | "transactional",
) {
  const [row] = await tx
    .select({ status: schema.customerConsents.status, at: schema.customerConsents.createdAt })
    .from(schema.customerConsents)
    .where(
      and(
        eq(schema.customerConsents.customerId, customerId),
        eq(schema.customerConsents.channel, channel),
        eq(schema.customerConsents.purpose, purpose),
      ),
    )
    .orderBy(desc(schema.customerConsents.createdAt))
    .limit(1);
  return row?.status === "granted";
}

export async function recordConsent(
  tx: Tx,
  c: {
    restaurantId: string;
    customerId: string;
    channel: "whatsapp" | "sms" | "email";
    purpose: "marketing" | "transactional";
    granted: boolean;
    source: string;
    evidence: string;
    ip?: string | null;
    userAgent?: string | null;
    recordedBy?: string | null;
  },
) {
  const already = await currentConsent(tx, c.customerId, c.channel, c.purpose);
  if (already === c.granted) return false;
  await tx.insert(schema.customerConsents).values({
    restaurantId: c.restaurantId,
    customerId: c.customerId,
    channel: c.channel,
    purpose: c.purpose,
    status: c.granted ? "granted" : "withdrawn",
    source: c.source,
    evidence: c.evidence,
    ip: c.ip ?? null,
    userAgent: c.userAgent ?? null,
    recordedBy: c.recordedBy ?? null,
  });
  return true;
}

/* ───────────── Templates ───────────── */

export const TEMPLATE_VARIABLES = {
  "customer.first_name": "Customer first name",
  "customer.points": "Points balance",
  "restaurant.name": "Restaurant name",
  "restaurant.portal_url": "Portal link",
  "restaurant.review_url": "Google review link",
} as const;

export function renderTemplate(body: string, values: string[]) {
  return body.replace(/\{\{(\d+)\}\}/g, (_m, n) => values[Number(n) - 1] ?? "");
}

async function resolveVariables(tx: Tx, restaurantId: string, template: Template, customer: Customer) {
  const needs = new Set(template.variables);
  const [restaurant] = await tx.select().from(schema.restaurants).where(eq(schema.restaurants.id, restaurantId));
  const portal = needs.has("restaurant.review_url")
    ? (await tx.select().from(schema.portalSettings).where(eq(schema.portalSettings.restaurantId, restaurantId)))[0]
    : undefined;
  const account = needs.has("customer.points")
    ? (await tx.select().from(schema.loyaltyAccounts).where(eq(schema.loyaltyAccounts.customerId, customer.id)))[0]
    : undefined;
  const appUrl = process.env.APP_URL ?? "";
  return template.variables.map((v) => {
    switch (v) {
      case "customer.first_name":
        return customer.name?.split(" ")[0] || "there";
      case "customer.points":
        return String(account?.balance ?? 0);
      case "restaurant.name":
        return restaurant?.name ?? "";
      case "restaurant.portal_url":
        return `${appUrl}/r/${restaurant?.slug}`;
      case "restaurant.review_url":
        return portal?.googleReviewUrl ?? `${appUrl}/r/${restaurant?.slug}`;
      default:
        return "";
    }
  });
}

/* ───────────── Outbox ───────────── */

export type EnqueueOutcome =
  | { queued: true; messageLogId: string }
  | { queued: false; skipReason: string; messageLogId?: string };

const period = (d = new Date()) => d.toISOString().slice(0, 7);

/**
 * Queues one template message after every gate: customer reachable, channel consent for the
 * purpose, provider connected, monthly marketing allowance. Skips are logged with the reason.
 * `dedupeKey` makes the call idempotent.
 */
export async function enqueueTemplateMessage(
  tx: Tx,
  m: { restaurantId: string; customerId: string; templateId: string; reason: string; dedupeKey: string; monthlyLimit?: number },
): Promise<EnqueueOutcome> {
  const [existing] = await tx
    .select({ id: schema.messageLogs.id, status: schema.messageLogs.status, error: schema.messageLogs.error })
    .from(schema.messageLogs)
    .where(eq(schema.messageLogs.dedupeKey, m.dedupeKey));
  if (existing) {
    return existing.status === "skipped"
      ? { queued: false, skipReason: existing.error ?? "Skipped", messageLogId: existing.id }
      : { queued: true, messageLogId: existing.id };
  }

  const [template] = await tx.select().from(schema.messageTemplates).where(eq(schema.messageTemplates.id, m.templateId));
  const [customer] = await tx.select().from(schema.customers).where(eq(schema.customers.id, m.customerId));
  if (!template) return { queued: false, skipReason: "Template was deleted" };
  if (!customer || customer.anonymizedAt || !customer.phone) return { queued: false, skipReason: "Customer has no reachable phone number" };

  const purpose = template.category === "marketing" ? "marketing" : "transactional";
  const values = await resolveVariables(tx, m.restaurantId, template, customer);
  const base = {
    restaurantId: m.restaurantId,
    customerId: customer.id,
    channel: template.channel,
    toAddress: customer.phone,
    templateId: template.id,
    variables: values,
    bodyPreview: renderTemplate(template.body, values).slice(0, 1000),
    purpose,
    reason: m.reason,
    dedupeKey: m.dedupeKey,
  } as const;

  const skip = async (skipReason: string): Promise<EnqueueOutcome> => {
    const [row] = await tx
      .insert(schema.messageLogs)
      .values({ ...base, status: "skipped", error: skipReason })
      .onConflictDoNothing()
      .returning({ id: schema.messageLogs.id });
    return { queued: false, skipReason, messageLogId: row?.id };
  };

  if (!(await currentConsent(tx, customer.id, "whatsapp", purpose))) {
    return skip(purpose === "marketing" ? "No marketing consent for WhatsApp" : "No consent for WhatsApp updates");
  }
  if (!(await getWhatsApp(tx))) return skip("WhatsApp is not connected");
  if (template.providerStatus !== "approved") return skip(`Template "${template.name}" is not approved by WhatsApp`);

  if (purpose === "marketing" && m.monthlyLimit !== undefined) {
    const [used] = await tx
      .insert(schema.usageCounters)
      .values({ restaurantId: m.restaurantId, metric: "marketing_messages", period: period(), value: 1 })
      .onConflictDoUpdate({
        target: [schema.usageCounters.restaurantId, schema.usageCounters.metric, schema.usageCounters.period],
        set: { value: sql`${schema.usageCounters.value} + 1` },
      })
      .returning({ value: schema.usageCounters.value });
    if (used.value > m.monthlyLimit) return skip("Monthly marketing message allowance reached for this plan");
  }

  const [row] = await tx.insert(schema.messageLogs).values(base).onConflictDoNothing().returning({ id: schema.messageLogs.id });
  if (!row) return { queued: false, skipReason: "Duplicate" };
  return { queued: true, messageLogId: row.id };
}

/** Free-text reply inside an open 24h service window (conversation inbox, feedback replies). */
export async function sendServiceText(
  tx: Tx,
  m: { restaurantId: string; customerId?: string | null; to: string; body: string; reason: string; dedupeKey: string },
) {
  const wa = await getWhatsApp(tx);
  if (!wa) throw new DomainError("WhatsApp is not connected, so this reply cannot be delivered. Connect it under Integrations.");
  const [convo] = await tx
    .select()
    .from(schema.conversations)
    .where(and(eq(schema.conversations.channel, "whatsapp"), eq(schema.conversations.address, m.to)));
  if (!convo?.lastInboundAt || Date.now() - convo.lastInboundAt.getTime() > 24 * 3600_000) {
    throw new DomainError("WhatsApp only allows free replies within 24 hours of the guest's last message. Use an approved template instead.");
  }
  const [row] = await tx
    .insert(schema.messageLogs)
    .values({
      restaurantId: m.restaurantId,
      customerId: m.customerId ?? null,
      channel: "whatsapp",
      toAddress: m.to,
      bodyPreview: m.body.slice(0, 1000),
      variables: [m.body],
      purpose: "service",
      reason: m.reason,
      dedupeKey: m.dedupeKey,
    })
    .onConflictDoNothing()
    .returning({ id: schema.messageLogs.id });
  return row?.id;
}

/* ───────────── Delivery worker ───────────── */

const BACKOFF_MIN = [1, 5, 30, 120];
const MAX_ATTEMPTS = BACKOFF_MIN.length + 1;

/** Claims due messages (and ones stuck in `sending` for 10 minutes after a crash). */
export async function claimDueMessages(tx: Tx, limit = 25) {
  const now = new Date();
  const rows = await tx
    .select()
    .from(schema.messageLogs)
    .where(
      or(
        and(eq(schema.messageLogs.status, "queued"), lte(schema.messageLogs.nextAttemptAt, now)),
        and(eq(schema.messageLogs.status, "sending"), lte(schema.messageLogs.updatedAt, new Date(now.getTime() - 10 * 60_000))),
      ),
    )
    .limit(limit)
    .for("update", { skipLocked: true });
  if (rows.length) {
    await tx
      .update(schema.messageLogs)
      .set({ status: "sending", attempts: sql`${schema.messageLogs.attempts} + 1`, updatedAt: now })
      .where(inArray(schema.messageLogs.id, rows.map((r) => r.id)));
  }
  return rows;
}

export async function deliverClaimed(tx: Tx, rows: (typeof schema.messageLogs.$inferSelect)[], fetchImpl: typeof fetch = fetch) {
  const wa = await getWhatsApp(tx);
  const templates = new Map<string, Template>();
  for (const msg of rows) {
    const attempts = msg.attempts + 1;
    let result: Awaited<ReturnType<typeof sendTemplate>>;
    if (!wa) {
      result = { ok: false, retryable: false, error: "WhatsApp is not connected" };
    } else if (msg.purpose === "service") {
      result = await sendText({ ...wa, to: msg.toAddress, body: msg.variables[0] ?? msg.bodyPreview }, fetchImpl);
    } else {
      let t = templates.get(msg.templateId ?? "");
      if (!t && msg.templateId) {
        [t] = await tx.select().from(schema.messageTemplates).where(eq(schema.messageTemplates.id, msg.templateId));
        if (t) templates.set(t.id, t);
      }
      result = t
        ? await sendTemplate({ ...wa, to: msg.toAddress, template: t.name, language: t.language, params: msg.variables }, fetchImpl)
        : { ok: false, retryable: false, error: "Template was deleted" };
    }
    if (result.ok) {
      await tx
        .update(schema.messageLogs)
        .set({ status: "sent", providerMessageId: result.providerMessageId, error: null, updatedAt: new Date() })
        .where(eq(schema.messageLogs.id, msg.id));
    } else {
      const giveUp = !result.retryable || attempts >= MAX_ATTEMPTS;
      await tx
        .update(schema.messageLogs)
        .set({
          status: giveUp ? "failed" : "queued",
          error: result.error,
          nextAttemptAt: new Date(Date.now() + (BACKOFF_MIN[attempts - 1] ?? 120) * 60_000),
          updatedAt: new Date(),
        })
        .where(eq(schema.messageLogs.id, msg.id));
      logger.warn("message_delivery_failed", { messageId: msg.id, attempts, giveUp, error: result.error });
    }
  }
}

/** Applies a delivery receipt. Status only moves forward (sent → delivered → read). */
export async function applyStatus(tx: Tx, providerMessageId: string, status: "sent" | "delivered" | "read" | "failed", error?: string) {
  const rank = { queued: 0, sending: 1, sent: 2, delivered: 3, read: 4, failed: 5, skipped: 5 } as const;
  const [msg] = await tx.select().from(schema.messageLogs).where(eq(schema.messageLogs.providerMessageId, providerMessageId));
  if (!msg) return false;
  if (status !== "failed" && rank[status] <= rank[msg.status]) return true;
  await tx
    .update(schema.messageLogs)
    .set({ status, error: status === "failed" ? (error ?? "Delivery failed") : msg.error, updatedAt: new Date() })
    .where(eq(schema.messageLogs.id, msg.id));
  return true;
}
