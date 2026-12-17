import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { closeDb, db, schema, withTenant } from "@/server/db";
import { sealSecrets } from "@/server/integrations";
import { hmac } from "@/server/lib/crypto";
import { previewAudience, sendCampaign } from "@/server/services/campaigns";
import { findOrCreateCustomer } from "@/server/services/customers";
import { claimDueMessages, deliverClaimed, recordConsent } from "@/server/services/messaging";
import { handleWhatsAppWebhook, verifyWebhookSubscription } from "@/server/services/webhooks";
import { makeRestaurant } from "./helpers";

let R: Awaited<ReturnType<typeof makeRestaurant>>;
const KEY = `wk-${crypto.randomUUID().slice(0, 18)}`;
const SECRET = "meta-app-secret";

beforeAll(async () => {
  R = await makeRestaurant("Webhook Cafe");
  await withTenant(R.restaurantId, async (tx) => {
    await tx.insert(schema.integrationConnections).values({
      restaurantId: R.restaurantId,
      provider: "whatsapp_cloud",
      status: "connected",
      config: { phoneNumberId: "1111", webhookKey: KEY },
      secretsEnc: sealSecrets({ accessToken: "tok", verifyToken: "verify-me", appSecret: SECRET }),
    });
    await tx.update(schema.messageTemplates).set({ providerStatus: "approved" });
  });
});
afterAll(closeDb);

const inbound = (id: string, from: string, text: string) =>
  JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: "1111" }, messages: [{ id, from, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: text } }] } }] }] });

describe("WhatsApp webhook", () => {
  it("answers the subscription handshake only with the right token", async () => {
    expect(await verifyWebhookSubscription(KEY, "subscribe", "verify-me", "42")).toBe("42");
    expect(await verifyWebhookSubscription(KEY, "subscribe", "wrong", "42")).toBeNull();
    expect(await verifyWebhookSubscription("unknown-key-123456", "subscribe", "verify-me", "42")).toBeNull();
  });

  it("rejects an unsigned or forged delivery and acts on nothing", async () => {
    const body = inbound("wamid.forged", "919876511111", "hello");
    expect((await handleWhatsAppWebhook(KEY, body, null)).status).toBe(401);
    expect((await handleWhatsAppWebhook(KEY, body, `sha256=${hmac("not-the-secret", body)}`)).status).toBe(401);
    const n = await withTenant(R.restaurantId, (tx) => tx.select().from(schema.conversationMessages));
    expect(n).toHaveLength(0);
  });

  it("stores an inbound message once even when Meta retries, and honours STOP", async () => {
    const phone = "919876522222";
    const customer = await withTenant(R.restaurantId, async (tx) => {
      const c = await findOrCreateCustomer(tx, { restaurantId: R.restaurantId, phone, name: "Opt Out", source: "portal" });
      await recordConsent(tx, { restaurantId: R.restaurantId, customerId: c.id, channel: "whatsapp", purpose: "marketing", granted: true, source: "test", evidence: "ticked" });
      return c;
    });
    const body = inbound("wamid.stop-1", phone, "STOP");
    const sig = `sha256=${hmac(SECRET, body)}`;
    expect((await handleWhatsAppWebhook(KEY, body, sig)).body).toBe("ok");
    expect((await handleWhatsAppWebhook(KEY, body, sig)).body).toBe("duplicate");
    const out = await withTenant(R.restaurantId, async (tx) => ({
      msgs: await tx.select().from(schema.conversationMessages),
      consent: (await tx.execute<{ status: string }>(sql`select status from customer_consents where customer_id = ${customer.id} and purpose = 'marketing' order by created_at desc limit 1`)).rows[0],
    }));
    expect(out.msgs).toHaveLength(1);
    expect(out.consent.status).toBe("withdrawn");
  });
});

describe("campaigns and delivery", () => {
  it("excludes guests without consent, queues the rest once, and handles provider failures", async () => {
    const ids = await withTenant(R.restaurantId, async (tx) => {
      const yes = await findOrCreateCustomer(tx, { restaurantId: R.restaurantId, phone: "919876533333", name: "Yes", source: "portal" });
      await findOrCreateCustomer(tx, { restaurantId: R.restaurantId, phone: "919876544444", name: "No", source: "portal" });
      await recordConsent(tx, { restaurantId: R.restaurantId, customerId: yes.id, channel: "whatsapp", purpose: "marketing", granted: true, source: "test", evidence: "ticked" });
      const [tpl] = await tx.select().from(schema.messageTemplates).where(eq(schema.messageTemplates.name, "we_miss_you"));
      const preview = await previewAudience(tx, { segmentId: null, templateId: tpl.id, tz: "Asia/Kolkata" });
      const [camp] = await tx
        .insert(schema.campaigns)
        .values({ restaurantId: R.restaurantId, name: "Test", templateId: tpl.id, status: "scheduled", approvedAt: new Date(), scheduledAt: new Date() })
        .returning();
      const queued = await sendCampaign(tx, R.restaurantId, camp.id, "Asia/Kolkata");
      const again = await sendCampaign(tx, R.restaurantId, camp.id, "Asia/Kolkata");
      const recipients = await tx.select().from(schema.campaignRecipients).where(eq(schema.campaignRecipients.campaignId, camp.id));
      return { preview, queued, again, recipients };
    });
    expect(ids.preview.eligible).toBe(1);
    expect(ids.queued).toBe(1);
    expect(ids.again).toBe(0); // already sent: not re-sent
    expect(ids.recipients.filter((r) => r.excludedReason)).toHaveLength(ids.recipients.length - 1);

    // Delivery: a permanent provider error marks the message failed with the reason.
    const claimed = await withTenant(R.restaurantId, (tx) => claimDueMessages(tx));
    expect(claimed.length).toBe(1);
    const fake = (async () => new Response(JSON.stringify({ error: { code: 131026, message: "Message undeliverable" } }), { status: 400 })) as typeof fetch;
    await withTenant(R.restaurantId, (tx) => deliverClaimed(tx, claimed, fake));
    const [log] = await withTenant(R.restaurantId, (tx) => tx.select().from(schema.messageLogs).where(eq(schema.messageLogs.id, claimed[0].id)));
    expect(log.status).toBe("failed");
    expect(log.error).toMatch(/undeliverable/);
  });

  it("records a delivery receipt by provider message id", async () => {
    const id = await withTenant(R.restaurantId, async (tx) => {
      const [m] = await tx.select().from(schema.messageLogs).limit(1);
      await tx.update(schema.messageLogs).set({ status: "sent", providerMessageId: "wamid.receipt" }).where(eq(schema.messageLogs.id, m.id));
      return m.id;
    });
    const body = JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: "1111" }, statuses: [{ id: "wamid.receipt", status: "delivered" }] } }] }] });
    await handleWhatsAppWebhook(KEY, body, `sha256=${hmac(SECRET, body)}`);
    const [log] = await withTenant(R.restaurantId, (tx) => tx.select().from(schema.messageLogs).where(eq(schema.messageLogs.id, id)));
    expect(log.status).toBe("delivered");
    const [ev] = await db.select().from(schema.webhookEvents).where(eq(schema.webhookEvents.restaurantId, R.restaurantId)).orderBy(sql`received_at desc`).limit(1);
    expect(ev.status).toBe("processed");
  });
});
