import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { requireRestaurant } from "@/server/auth/context";
import { db, schema, withTenant } from "@/server/db";
import { env } from "@/server/env";
import { getConnection, openSecrets } from "@/server/integrations";
import type { WhatsAppConfig, WhatsAppSecrets } from "@/server/integrations/whatsapp";
import { Card, CardHeader, PageHeader, StatusDot, Table } from "@/components/ui/surface";
import { formatDateTime, relativeTime } from "@/lib/utils";
import { gate } from "../guard";
import { ConnectionButtons, CopyValue, WhatsAppForm } from "./client";

export const metadata: Metadata = { title: "Integrations" };

/** Connections that need a provider we have no adapter for are listed with their manual workflow. */
const MANUAL = [
  { name: "Point of sale", how: "Record bills at the Till. Each bill number counts once, so points cannot be awarded twice.", href: "/app/till", link: "Open Till" },
  { name: "Google Business Profile", how: "Paste your review link in Customer portal. Review monitoring and posting need Google's API approval, which is not set up.", href: "/app/portal", link: "Add review link" },
  { name: "Payments", how: "No payment gateway is connected. Guests pay as usual; staff record the bill.", href: null, link: null },
  { name: "Email", how: "No email provider is connected, so the platform does not send email to guests.", href: null, link: null },
];

export default async function IntegrationsPage() {
  const ctx = await requireRestaurant();
  const blocked = gate(ctx, ["messaging.configure"]);
  if (blocked) return blocked;
  const data = await withTenant(ctx.restaurant.id, async (tx) => ({ wa: await getConnection(tx, "whatsapp_cloud") }));
  const wa = data.wa;
  const config = (wa?.config ?? {}) as Partial<WhatsAppConfig>;
  const secrets = openSecrets<WhatsAppSecrets>(wa?.secretsEnc ?? null);
  const events = config.webhookKey
    ? await db.select().from(schema.webhookEvents).where(eq(schema.webhookEvents.restaurantId, ctx.restaurant.id)).orderBy(desc(schema.webhookEvents.receivedAt)).limit(8)
    : [];
  const status = wa?.status ?? "not_configured";
  const tone = status === "connected" ? "positive" : status === "error" ? "negative" : "neutral";
  const label = { connected: "Connected", error: "Connection failed", disconnected: "Not connected", not_configured: "Not set up" }[status];

  return (
    <>
      <PageHeader title="Integrations" description="Each connection shows its real status. Nothing is marked connected until a live check against the provider succeeds." />
      {!ctx.has("whatsapp") && (
        <p className="mb-4 rounded-[10px] bg-warning-soft px-4 py-3 text-[13px] text-warning">WhatsApp is not included in your current plan. <Link href="/app/billing" className="underline">See plans</Link></p>
      )}
      <Card>
        <CardHeader
          title="WhatsApp Business Platform"
          description="Official Cloud API from Meta. Booking confirmations, rewards updates, approved campaigns and replies to guests."
          action={<StatusDot tone={tone} label={label} />}
        />
        <div className="grid gap-8 px-5 py-5 xl:grid-cols-[1.2fr_1fr]">
          <div className="flex flex-col gap-5">
            {wa?.lastError && <p className={`rounded-[10px] px-3 py-2.5 text-[13px] ${status === "error" ? "bg-negative-soft text-negative" : "bg-raised text-fg-2"}`}>{wa.lastError}</p>}
            {status === "connected" && (
              <p className="rounded-[10px] bg-positive-soft px-3 py-2.5 text-[13px] text-positive">
                Sending from {config.displayNumber}. Last checked {wa?.lastCheckedAt ? relativeTime(wa.lastCheckedAt) : "never"}.
              </p>
            )}
            <WhatsAppForm initial={{ phoneNumberId: config.phoneNumberId ?? "", wabaId: config.wabaId ?? "" }} hasToken={!!secrets?.accessToken} hasAppSecret={!!secrets?.appSecret} />
            <div className="border-t border-line pt-5"><ConnectionButtons canTest={!!secrets?.accessToken} connected={status === "connected"} /></div>
          </div>
          <div className="flex flex-col gap-4 rounded-[12px] bg-bg p-4">
            <p className="text-[14px] font-medium">Set up in Meta</p>
            <ol className="list-decimal space-y-1.5 pl-5 text-[13px] text-fg-2">
              <li>In Meta Business Suite create a WhatsApp Business Account and add your restaurant&apos;s number.</li>
              <li>Create a System User with the <span className="font-mono text-[12px]">whatsapp_business_messaging</span> permission and generate a permanent token.</li>
              <li>Paste the phone number ID, account ID, token and app secret here, save, then test.</li>
              <li>In the app&apos;s WhatsApp → Configuration, set the callback URL and verify token below and subscribe to <span className="font-mono text-[12px]">messages</span>.</li>
              <li>Create message templates with the same names as under WhatsApp → Templates and wait for Meta&apos;s approval.</li>
            </ol>
            {config.webhookKey && secrets ? (
              <>
                <CopyValue label="Callback URL" value={`${env().APP_URL}/api/webhooks/whatsapp/${config.webhookKey}`} />
                <CopyValue label="Verify token" value={secrets.verifyToken} />
              </>
            ) : (
              <p className="text-[12px] text-fg-3">The callback URL and verify token appear after you save the details.</p>
            )}
            <a href="https://developers.facebook.com/docs/whatsapp/cloud-api/get-started" target="_blank" rel="noreferrer" className="text-[13px] text-accent-ink underline underline-offset-4">Meta&apos;s Cloud API guide</a>
          </div>
        </div>
        {events.length > 0 && (
          <div className="border-t border-line">
            <p className="px-5 pt-4 text-[13px] font-medium">Recent webhooks</p>
            <Table>
              <thead><tr><th>Received</th><th>Signature</th><th>Result</th><th>Note</th></tr></thead>
              <tbody>
                {events.map((e) => (
                  <tr key={e.id}>
                    <td>{formatDateTime(e.receivedAt, ctx.restaurant.timezone)}</td>
                    <td>{e.signatureValid ? "Valid" : <span className="text-negative">Invalid</span>}</td>
                    <td>{e.status}</td>
                    <td className="text-fg-2">{e.error ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        )}
      </Card>

      <h2 className="mb-3 mt-8 text-[15px] font-medium">Without a connection</h2>
      <Card>
        <ul className="divide-y divide-line">
          {MANUAL.map((m) => (
            <li key={m.name} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
              <div className="max-w-[70ch]">
                <p className="flex items-center gap-2 text-[14px] font-medium">{m.name}<StatusDot label="Not connected" /></p>
                <p className="mt-0.5 text-[13px] text-fg-2">{m.how}</p>
              </div>
              {m.href && <Link href={m.href} className="text-[13px] text-accent-ink hover:underline">{m.link}</Link>}
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
