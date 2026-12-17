import { and, eq, sql } from "drizzle-orm";
import { db, schema, withTenant } from "@/server/db";
import { env } from "@/server/env";
import { getConnection, openSecrets } from "@/server/integrations";
import { OPT_IN, OPT_OUT, parseWebhook, verifySignature, type WhatsAppSecrets } from "@/server/integrations/whatsapp";
import { sha256 } from "@/server/lib/crypto";
import { logger } from "@/server/lib/logger";
import { recordEvent } from "./activity";
import { applyStatus, recordConsent } from "./messaging";

export async function resolveWebhookTenant(key: string) {
  if (!/^[\w-]{16,64}$/.test(key)) return null;
  const r = await db.execute<{ integration_resolve: string | null }>(sql`select integration_resolve('whatsapp_cloud', 'webhookKey', ${key})`);
  return r.rows[0]?.integration_resolve ?? null;
}

/** GET handshake from Meta: echo the challenge only when the verify token matches. */
export async function verifyWebhookSubscription(key: string, mode: string | null, token: string | null, challenge: string | null) {
  const restaurantId = await resolveWebhookTenant(key);
  if (!restaurantId || mode !== "subscribe" || !token || !challenge) return null;
  const secrets = await withTenant(restaurantId, async (tx) => openSecrets<WhatsAppSecrets>((await getConnection(tx, "whatsapp_cloud"))?.secretsEnc ?? null));
  return secrets?.verifyToken && secrets.verifyToken === token ? challenge : null;
}

/**
 * POST delivery. Nothing is acted on until the signature over the raw body checks out.
 * Meta retries deliveries; the body hash makes a retry a no-op.
 */
export async function handleWhatsAppWebhook(key: string, rawBody: string, signature: string | null): Promise<{ status: number; body: string }> {
  const restaurantId = await resolveWebhookTenant(key);
  if (!restaurantId) return { status: 404, body: "unknown webhook" };

  return withTenant(restaurantId, async (tx) => {
    const conn = await getConnection(tx, "whatsapp_cloud");
    const secrets = openSecrets<WhatsAppSecrets>(conn?.secretsEnc ?? null);
    const appSecret = secrets?.appSecret || env().WHATSAPP_APP_SECRET;
    const externalId = sha256(rawBody);
    let payload: unknown = null;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      payload = { unparsable: true };
    }
    const valid = !!appSecret && verifySignature(rawBody, signature, appSecret);
    const [event] = await tx
      .insert(schema.webhookEvents)
      .values({
        provider: "whatsapp_cloud",
        externalId: valid ? externalId : `invalid:${externalId}:${Date.now()}`,
        restaurantId,
        signatureValid: valid,
        payload: valid ? (payload as object) : { redacted: true },
        status: valid ? "received" : "ignored",
        error: valid ? null : appSecret ? "Signature did not match" : "No app secret configured, so the webhook cannot be verified",
      })
      .onConflictDoNothing()
      .returning();
    if (!valid) return { status: 401, body: "invalid signature" };
    if (!event) return { status: 200, body: "duplicate" };

    try {
      const parsed = parseWebhook(payload);
      for (const s of parsed.statuses) await applyStatus(tx, s.id, s.status, s.error);
      for (const m of parsed.messages) {
        const [dup] = await tx.select({ id: schema.conversationMessages.id }).from(schema.conversationMessages).where(eq(schema.conversationMessages.providerMessageId, m.id));
        if (dup) continue;
        const [customer] = await tx.select().from(schema.customers).where(eq(schema.customers.phone, m.from));
        const [existing] = await tx.select().from(schema.conversations).where(and(eq(schema.conversations.channel, "whatsapp"), eq(schema.conversations.address, m.from)));
        const convo =
          existing ??
          (
            await tx
              .insert(schema.conversations)
              .values({ restaurantId, channel: "whatsapp", address: m.from, customerId: customer?.id ?? null })
              .returning()
          )[0];
        await tx
          .update(schema.conversations)
          .set({ lastInboundAt: m.timestamp, status: convo.status === "closed" ? "open" : convo.status, customerId: convo.customerId ?? customer?.id ?? null })
          .where(eq(schema.conversations.id, convo.id));
        await tx.insert(schema.conversationMessages).values({ restaurantId, conversationId: convo.id, direction: "in", author: "customer", body: m.text.slice(0, 4000), providerMessageId: m.id, createdAt: m.timestamp });
        if (customer) {
          if (OPT_OUT.test(m.text)) {
            await recordConsent(tx, { restaurantId, customerId: customer.id, channel: "whatsapp", purpose: "marketing", granted: false, source: "whatsapp_keyword", evidence: `Guest replied "${m.text.trim()}" on WhatsApp` });
          } else if (OPT_IN.test(m.text)) {
            await recordConsent(tx, { restaurantId, customerId: customer.id, channel: "whatsapp", purpose: "marketing", granted: true, source: "whatsapp_keyword", evidence: `Guest replied "${m.text.trim()}" on WhatsApp` });
          }
          await recordEvent(tx, { restaurantId, type: "message.inbound", customerId: customer.id, source: "customer", reliability: "verified", refType: "conversation", refId: convo.id });
        }
      }
      await tx.update(schema.webhookEvents).set({ status: "processed", processedAt: new Date() }).where(eq(schema.webhookEvents.id, event.id));
    } catch (err) {
      logger.error("webhook_processing_failed", { err, restaurantId });
      await tx.update(schema.webhookEvents).set({ status: "failed", error: (err as Error).message.slice(0, 500) }).where(eq(schema.webhookEvents.id, event.id));
    }
    return { status: 200, body: "ok" };
  });
}
