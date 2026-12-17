"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { tenantAction } from "@/server/action";
import { schema } from "@/server/db";
import { env } from "@/server/env";
import { DomainError } from "@/server/errors";
import { getConnection, openSecrets, sealSecrets } from "@/server/integrations";
import { checkConnection, listTemplates, type WhatsAppConfig, type WhatsAppSecrets } from "@/server/integrations/whatsapp";
import { randomToken } from "@/server/lib/crypto";
import { audit } from "@/server/services/activity";

const digits = (label: string) => z.string().trim().regex(/^\d{6,30}$/, `${label} is a number from WhatsApp Manager`);

/**
 * Saves credentials but never marks the account connected: only a successful test call does.
 * Leaving a secret field empty keeps the stored value.
 */
export const saveWhatsApp = tenantAction(
  {
    permission: "messaging.configure",
    feature: "whatsapp",
    schema: z.object({
      phoneNumberId: digits("Phone number ID"),
      wabaId: z.preprocess((v) => (v === "" ? undefined : v), digits("Business account ID").optional()),
      accessToken: z.string().trim().max(1000).optional(),
      appSecret: z.string().trim().max(200).optional(),
    }),
  },
  async (input, ctx) => {
    const existing = await getConnection(ctx.tx, "whatsapp_cloud");
    const prev = openSecrets<WhatsAppSecrets>(existing?.secretsEnc ?? null);
    const accessToken = input.accessToken || prev?.accessToken;
    if (!accessToken) throw new DomainError("Paste the access token.", "invalid", { accessToken: ["Required the first time"] });
    const config: WhatsAppConfig = {
      phoneNumberId: input.phoneNumberId,
      wabaId: input.wabaId,
      displayNumber: (existing?.config as WhatsAppConfig | undefined)?.displayNumber,
      webhookKey: (existing?.config as WhatsAppConfig | undefined)?.webhookKey ?? randomToken(18),
    };
    const secrets: WhatsAppSecrets = {
      accessToken,
      appSecret: input.appSecret || prev?.appSecret,
      verifyToken: prev?.verifyToken ?? randomToken(18),
    };
    const values = {
      config: config as unknown as Record<string, string>,
      secretsEnc: sealSecrets(secrets as unknown as Record<string, string>),
      status: "disconnected" as const,
      lastError: "Saved. Run the connection test to start sending.",
    };
    if (existing) await ctx.tx.update(schema.integrationConnections).set(values).where(eq(schema.integrationConnections.id, existing.id));
    else await ctx.tx.insert(schema.integrationConnections).values({ restaurantId: ctx.restaurant.id, provider: "whatsapp_cloud", ...values });
    await audit(ctx.tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: "integration.whatsapp_saved", metadata: { phoneNumberId: config.phoneNumberId } });
  },
);

export const testWhatsApp = tenantAction({ permission: "messaging.configure", feature: "whatsapp", schema: z.object({}) }, async (_i, ctx) => {
  const c = await getConnection(ctx.tx, "whatsapp_cloud");
  const secrets = openSecrets<WhatsAppSecrets>(c?.secretsEnc ?? null);
  if (!c || !secrets) throw new DomainError("Save the connection details first.");
  const result = await checkConnection({ config: c.config as unknown as WhatsAppConfig, secrets, version: env().WHATSAPP_GRAPH_VERSION });
  const ok = result.ok;
  await ctx.tx
    .update(schema.integrationConnections)
    .set({
      status: ok ? "connected" : "error",
      lastError: ok ? null : result.error,
      lastCheckedAt: new Date(),
      connectedAt: ok ? (c.connectedAt ?? new Date()) : c.connectedAt,
      config: ok ? { ...(c.config as Record<string, string>), displayNumber: result.displayNumber } : c.config,
    })
    .where(eq(schema.integrationConnections.id, c.id));
  await audit(ctx.tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: ok ? "integration.whatsapp_connected" : "integration.whatsapp_test_failed", metadata: ok ? {} : { error: result.error } });
  return ok ? { ok: true as const, displayNumber: result.displayNumber, verifiedName: result.verifiedName } : { ok: false as const, error: result.error };
});

export const disconnectWhatsApp = tenantAction({ permission: "messaging.configure", schema: z.object({}) }, async (_i, ctx) => {
  const c = await getConnection(ctx.tx, "whatsapp_cloud");
  if (!c) return;
  await ctx.tx
    .update(schema.integrationConnections)
    .set({ status: "disconnected", secretsEnc: null, lastError: "Disconnected by a staff member", lastCheckedAt: new Date() })
    .where(eq(schema.integrationConnections.id, c.id));
  await audit(ctx.tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: "integration.whatsapp_disconnected" });
});

/** Pulls approval status for every template from WhatsApp Manager. */
export const syncTemplates = tenantAction({ permission: "messaging.configure", feature: "whatsapp", schema: z.object({}) }, async (_i, ctx) => {
  const c = await getConnection(ctx.tx, "whatsapp_cloud");
  const secrets = openSecrets<WhatsAppSecrets>(c?.secretsEnc ?? null);
  if (!c || c.status !== "connected" || !secrets) throw new DomainError("Connect WhatsApp first.");
  const res = await listTemplates({ config: c.config as unknown as WhatsAppConfig, secrets, version: env().WHATSAPP_GRAPH_VERSION });
  if (!res.ok) throw new DomainError(res.error);
  const local = await ctx.tx.select().from(schema.messageTemplates);
  let matched = 0;
  for (const t of local) {
    const remote = res.templates.find((r) => r.name === t.name && r.language.split("_")[0] === t.language.split("_")[0]);
    const status = remote ? remote.status.toLowerCase() : "not_found";
    if (remote) matched++;
    await ctx.tx.update(schema.messageTemplates).set({ providerStatus: status }).where(eq(schema.messageTemplates.id, t.id));
  }
  return { matched, total: local.length };
});
