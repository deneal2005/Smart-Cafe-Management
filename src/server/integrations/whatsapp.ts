/**
 * WhatsApp Business Platform (Cloud API) adapter. Official Graph API only.
 * Docs: https://developers.facebook.com/docs/whatsapp/cloud-api
 */
import { hmac, safeEqualHex } from "@/server/lib/crypto";

export type WhatsAppConfig = { phoneNumberId: string; wabaId?: string; displayNumber?: string; webhookKey: string };
export type WhatsAppSecrets = { accessToken: string; appSecret?: string; verifyToken: string };

export type SendResult =
  | { ok: true; providerMessageId: string }
  | { ok: false; retryable: boolean; error: string };

const graph = (version: string) => `https://graph.facebook.com/${version}`;

/** E.164 "+919876543210" → "919876543210" as the Cloud API expects. */
export const waRecipient = (e164: string) => e164.replace(/^\+/, "");

async function post(url: string, token: string, body: unknown, fetchImpl: typeof fetch): Promise<SendResult> {
  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    return { ok: false, retryable: true, error: `Network error: ${(err as Error).message}` };
  }
  const json = (await res.json().catch(() => ({}))) as {
    messages?: { id: string }[];
    error?: { message?: string; code?: number };
  };
  if (res.ok && json.messages?.[0]?.id) return { ok: true, providerMessageId: json.messages[0].id };
  // 429 / 5xx and Meta throttling codes (4, 80007, 130429, 131056) are worth retrying.
  const code = json.error?.code;
  const retryable = res.status === 429 || res.status >= 500 || [4, 80007, 130429, 131056].includes(code ?? -1);
  return { ok: false, retryable, error: `WhatsApp ${res.status}${code ? ` (${code})` : ""}: ${json.error?.message ?? "unknown error"}` };
}

export function sendTemplate(
  args: { config: WhatsAppConfig; secrets: WhatsAppSecrets; version: string; to: string; template: string; language: string; params: string[] },
  fetchImpl: typeof fetch = fetch,
) {
  return post(
    `${graph(args.version)}/${args.config.phoneNumberId}/messages`,
    args.secrets.accessToken,
    {
      messaging_product: "whatsapp",
      to: waRecipient(args.to),
      type: "template",
      template: {
        name: args.template,
        language: { code: args.language },
        components: args.params.length
          ? [{ type: "body", parameters: args.params.map((text) => ({ type: "text", text })) }]
          : [],
      },
    },
    fetchImpl,
  );
}

/** Free-form text. Only allowed inside the 24-hour customer service window. */
export function sendText(
  args: { config: WhatsAppConfig; secrets: WhatsAppSecrets; version: string; to: string; body: string },
  fetchImpl: typeof fetch = fetch,
) {
  return post(
    `${graph(args.version)}/${args.config.phoneNumberId}/messages`,
    args.secrets.accessToken,
    { messaging_product: "whatsapp", to: waRecipient(args.to), type: "text", text: { body: args.body } },
    fetchImpl,
  );
}

/** Confirms the token can read the phone number. Used by "Test connection". */
export async function checkConnection(
  args: { config: WhatsAppConfig; secrets: WhatsAppSecrets; version: string },
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: true; displayNumber: string; verifiedName: string } | { ok: false; error: string }> {
  try {
    const res = await fetchImpl(
      `${graph(args.version)}/${args.config.phoneNumberId}?fields=display_phone_number,verified_name`,
      { headers: { Authorization: `Bearer ${args.secrets.accessToken}` }, signal: AbortSignal.timeout(15_000) },
    );
    const json = (await res.json().catch(() => ({}))) as {
      display_phone_number?: string;
      verified_name?: string;
      error?: { message?: string };
    };
    if (!res.ok || !json.display_phone_number) {
      return { ok: false, error: json.error?.message ?? `WhatsApp returned HTTP ${res.status}` };
    }
    return { ok: true, displayNumber: json.display_phone_number, verifiedName: json.verified_name ?? "" };
  } catch (err) {
    return { ok: false, error: `Could not reach WhatsApp: ${(err as Error).message}` };
  }
}

/** Validates X-Hub-Signature-256 against the raw request body. */
export function verifySignature(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header?.startsWith("sha256=")) return false;
  return safeEqualHex(header.slice(7), hmac(appSecret, rawBody));
}

export type InboundMessage = { id: string; from: string; text: string; timestamp: Date };
export type StatusUpdate = { id: string; status: "sent" | "delivered" | "read" | "failed"; error?: string };

/** Extracts what we act on from a webhook payload; everything else is ignored. */
export function parseWebhook(payload: unknown): { phoneNumberId?: string; messages: InboundMessage[]; statuses: StatusUpdate[] } {
  const out = { phoneNumberId: undefined as string | undefined, messages: [] as InboundMessage[], statuses: [] as StatusUpdate[] };
  const entries = (payload as { entry?: unknown[] })?.entry ?? [];
  for (const entry of entries) {
    for (const change of (entry as { changes?: unknown[] }).changes ?? []) {
      const value = (change as { value?: Record<string, unknown> }).value ?? {};
      const meta = value.metadata as { phone_number_id?: string } | undefined;
      out.phoneNumberId ??= meta?.phone_number_id;
      for (const m of (value.messages as Record<string, unknown>[] | undefined) ?? []) {
        const text =
          (m.text as { body?: string } | undefined)?.body ??
          (m.button as { text?: string } | undefined)?.text ??
          (m.interactive as { button_reply?: { title?: string } } | undefined)?.button_reply?.title ??
          `[${String(m.type)} message]`;
        out.messages.push({
          id: String(m.id),
          from: `+${String(m.from)}`,
          text,
          timestamp: new Date(Number(m.timestamp) * 1000 || Date.now()),
        });
      }
      for (const s of (value.statuses as Record<string, unknown>[] | undefined) ?? []) {
        const status = String(s.status);
        if (!["sent", "delivered", "read", "failed"].includes(status)) continue;
        const errors = s.errors as { title?: string; message?: string }[] | undefined;
        out.statuses.push({
          id: String(s.id),
          status: status as StatusUpdate["status"],
          error: errors?.[0]?.message ?? errors?.[0]?.title,
        });
      }
    }
  }
  return out;
}

/** Opt-out keywords honoured for marketing messages. */
export const OPT_OUT = /^\s*(stop|unsubscribe|opt[\s-]?out|cancel)\s*$/i;
export const OPT_IN = /^\s*(start|subscribe)\s*$/i;

export type RemoteTemplate = { name: string; language: string; status: string; category: string };

/** Reads template approval status from WhatsApp Manager (needs the WhatsApp Business Account id). */
export async function listTemplates(
  args: { config: WhatsAppConfig; secrets: WhatsAppSecrets; version: string },
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: true; templates: RemoteTemplate[] } | { ok: false; error: string }> {
  if (!args.config.wabaId) return { ok: false, error: "Add the WhatsApp Business Account ID to sync templates." };
  const out: RemoteTemplate[] = [];
  let url: string | undefined = `${graph(args.version)}/${args.config.wabaId}/message_templates?fields=name,language,status,category&limit=100`;
  try {
    for (let page = 0; url && page < 10; page++) {
      const res: Response = await fetchImpl(url, { headers: { Authorization: `Bearer ${args.secrets.accessToken}` }, signal: AbortSignal.timeout(15_000) });
      const json = (await res.json().catch(() => ({}))) as { data?: RemoteTemplate[]; paging?: { next?: string }; error?: { message?: string } };
      if (!res.ok) return { ok: false, error: json.error?.message ?? `WhatsApp returned HTTP ${res.status}` };
      out.push(...(json.data ?? []));
      url = json.paging?.next;
    }
    return { ok: true, templates: out };
  } catch (err) {
    return { ok: false, error: `Could not reach WhatsApp: ${(err as Error).message}` };
  }
}
