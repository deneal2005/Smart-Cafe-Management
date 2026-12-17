import { eq } from "drizzle-orm";
import { schema, type Tx } from "@/server/db";
import { env } from "@/server/env";
import { decrypt, encrypt } from "@/server/lib/crypto";
import type { WhatsAppConfig, WhatsAppSecrets } from "./whatsapp";

/** Providers that have a working adapter. Others are documented, not offered. */
export const PROVIDERS = {
  whatsapp_cloud: {
    name: "WhatsApp Business Platform",
    summary: "Send booking confirmations, loyalty updates and approved campaigns, and reply to guests.",
    docs: "https://developers.facebook.com/docs/whatsapp/cloud-api/get-started",
  },
} as const;
export type ProviderId = keyof typeof PROVIDERS;

export function sealSecrets(secrets: Record<string, string>) {
  return encrypt(JSON.stringify(secrets), env().APP_ENCRYPTION_KEY);
}
export function openSecrets<T>(sealed: string | null): T | null {
  if (!sealed) return null;
  return JSON.parse(decrypt(sealed, env().APP_ENCRYPTION_KEY)) as T;
}

export async function getConnection(tx: Tx, provider: ProviderId) {
  const [c] = await tx
    .select()
    .from(schema.integrationConnections)
    .where(eq(schema.integrationConnections.provider, provider));
  return c ?? null;
}

/** A connected WhatsApp account with decrypted credentials, or null when not usable. */
export async function getWhatsApp(tx: Tx) {
  const c = await getConnection(tx, "whatsapp_cloud");
  if (!c || c.status !== "connected") return null;
  const secrets = openSecrets<WhatsAppSecrets>(c.secretsEnc);
  if (!secrets?.accessToken) return null;
  return { connection: c, config: c.config as unknown as WhatsAppConfig, secrets, version: env().WHATSAPP_GRAPH_VERSION };
}
