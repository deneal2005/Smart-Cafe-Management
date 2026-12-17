import { handleWhatsAppWebhook, verifyWebhookSubscription } from "@/server/services/webhooks";

export async function GET(req: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const q = new URL(req.url).searchParams;
  const challenge = await verifyWebhookSubscription(key, q.get("hub.mode"), q.get("hub.verify_token"), q.get("hub.challenge"));
  return challenge ? new Response(challenge, { status: 200 }) : new Response("Forbidden", { status: 403 });
}

export async function POST(req: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const raw = await req.text();
  if (raw.length > 1_000_000) return new Response("Too large", { status: 413 });
  const res = await handleWhatsAppWebhook(key, raw, req.headers.get("x-hub-signature-256"));
  return new Response(res.body, { status: res.status });
}
