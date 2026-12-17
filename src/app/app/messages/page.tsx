import type { Metadata } from "next";
import Link from "next/link";
import { asc, desc, eq, sql } from "drizzle-orm";
import { Inbox, Plus } from "lucide-react";
import { requireRestaurant } from "@/server/auth/context";
import { schema, withTenant } from "@/server/db";
import { getConnection } from "@/server/integrations";
import { TEMPLATE_VARIABLES } from "@/server/services/messaging";
import { Badge, Card, CardHeader, EmptyState, PageHeader, StatusDot, Table, type Tone } from "@/components/ui/surface";
import { Button } from "@/components/ui/button";
import { cn, formatDateTime, relativeTime, requestNow, titleCase } from "@/lib/utils";
import { gate } from "../guard";
import { isUuid } from "../range";
import { ConversationControls, ReplyBox, SyncButton, TemplateDialog } from "./client";

export const metadata: Metadata = { title: "WhatsApp" };
const TABS = [["inbox", "Inbox"], ["templates", "Templates"], ["log", "Message log"]] as const;
const MSG_TONE: Record<string, Tone> = { queued: "neutral", sending: "neutral", sent: "accent", delivered: "positive", read: "positive", failed: "negative", skipped: "warning" };

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ tab?: string; c?: string; status?: string }> }) {
  const ctx = await requireRestaurant();
  const blocked = gate(ctx, ["messaging.configure", "conversations.handle"], "whatsapp");
  if (blocked) return blocked;
  const sp = await searchParams;
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : "inbox";
  const tz = ctx.restaurant.timezone;

  const data = await withTenant(ctx.restaurant.id, async (tx) => {
    const wa = await getConnection(tx, "whatsapp_cloud");
    if (tab === "inbox") {
      const convos = await tx
        .select({
          c: schema.conversations,
          name: schema.customers.name,
          last: sql<string | null>`(select body from conversation_messages m where m.conversation_id = ${schema.conversations.id} order by m.created_at desc limit 1)`,
          lastAt: sql<string | null>`(select max(created_at) from conversation_messages m where m.conversation_id = ${schema.conversations.id})`,
        })
        .from(schema.conversations)
        .leftJoin(schema.customers, eq(schema.customers.id, schema.conversations.customerId))
        .orderBy(sql`(select max(created_at) from conversation_messages m where m.conversation_id = ${schema.conversations.id}) desc nulls last`)
        .limit(100);
      const selected = isUuid(sp.c) ? convos.find((x) => x.c.id === sp.c) ?? null : convos[0] ?? null;
      const thread = selected
        ? await tx.select().from(schema.conversationMessages).where(eq(schema.conversationMessages.conversationId, selected.c.id)).orderBy(asc(schema.conversationMessages.createdAt)).limit(200)
        : [];
      return { wa, convos, selected, thread, templates: [], log: [] };
    }
    if (tab === "templates") {
      return { wa, convos: [], selected: null, thread: [], templates: await tx.select().from(schema.messageTemplates).orderBy(asc(schema.messageTemplates.name)), log: [] };
    }
    const log = await tx
      .select({ m: schema.messageLogs, name: schema.customers.name })
      .from(schema.messageLogs)
      .leftJoin(schema.customers, eq(schema.customers.id, schema.messageLogs.customerId))
      .where(sp.status && Object.keys(MSG_TONE).includes(sp.status) ? eq(schema.messageLogs.status, sp.status as "sent") : undefined)
      .orderBy(desc(schema.messageLogs.createdAt))
      .limit(200);
    return { wa, convos: [], selected: null, thread: [], templates: [], log };
  });
  const connected = data.wa?.status === "connected";

  return (
    <>
      <PageHeader
        title="WhatsApp"
        description="Guest conversations, approved templates and a log of every message with the reason it was sent or skipped."
        actions={<StatusDot tone={connected ? "positive" : "neutral"} label={connected ? `Connected · ${(data.wa?.config as Record<string, string>).displayNumber ?? ""}` : "Not connected"} />}
      />
      {!connected && (
        <p className="mb-4 rounded-[10px] bg-raised px-4 py-3 text-[13px] text-fg-2">
          WhatsApp is not connected, so nothing is being sent. Automations and campaigns still record each message they would send as skipped.{" "}
          {ctx.can("messaging.configure") && <Link href="/app/integrations" className="text-accent-ink underline">Connect WhatsApp</Link>}
        </p>
      )}
      <div role="tablist" className="mb-4 flex gap-1">
        {TABS.map(([k, l]) => (
          <Link key={k} role="tab" aria-selected={tab === k} href={`/app/messages?tab=${k}`} className={cn("h-8 rounded-[8px] px-3 text-[14px] leading-8", tab === k ? "bg-surface shadow-[inset_0_0_0_1px_var(--line)]" : "text-fg-2 hover:bg-raised")}>{l}</Link>
        ))}
      </div>

      {tab === "inbox" && (
        <Card>
          {data.convos.length === 0 ? (
            <EmptyState icon={<Inbox />} title="No conversations yet">When guests message your WhatsApp number, their messages arrive here and a staff member can reply.</EmptyState>
          ) : (
            <div className="grid min-h-[480px] lg:grid-cols-[320px_1fr]">
              <ul className="divide-y divide-line border-b border-line lg:border-b-0 lg:border-r">
                {data.convos.map(({ c, name, last, lastAt }) => (
                  <li key={c.id}>
                    <Link href={`/app/messages?tab=inbox&c=${c.id}`} className={cn("block px-4 py-3 transition-colors hover:bg-bg", data.selected?.c.id === c.id && "bg-accent-soft/50")}>
                      <p className="flex items-center justify-between gap-2 text-[14px]"><span className="truncate font-medium">{name ?? c.address}</span>{lastAt && <span className="shrink-0 font-mono text-[11px] text-fg-3">{relativeTime(lastAt)}</span>}</p>
                      <p className="truncate text-[13px] text-fg-2">{last}</p>
                      <p className="mt-1"><Badge tone={c.status === "open" ? "accent" : c.status === "handed_over" ? "warning" : "neutral"}>{c.status === "handed_over" ? "With staff" : titleCase(c.status)}</Badge></p>
                    </Link>
                  </li>
                ))}
              </ul>
              {data.selected && (
                <div className="flex flex-col">
                  <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
                    <div>
                      <p className="text-[15px] font-medium">{data.selected.name ?? data.selected.c.address}</p>
                      <p className="font-mono text-[12px] text-fg-3">{data.selected.c.address}</p>
                    </div>
                    {ctx.can("conversations.handle") && <ConversationControls id={data.selected.c.id} status={data.selected.c.status} />}
                  </div>
                  <ol className="flex flex-1 flex-col gap-2 overflow-y-auto px-5 py-4">
                    {data.thread.map((m) => (
                      <li key={m.id} className={cn("max-w-[75%] rounded-[12px] px-3 py-2 text-[14px]", m.direction === "in" ? "self-start bg-raised" : "self-end bg-accent text-white")}>
                        <p className="whitespace-pre-line">{m.body}</p>
                        <p className={cn("mt-1 text-[11px]", m.direction === "in" ? "text-fg-3" : "text-white/75")}>{formatDateTime(m.createdAt, tz)}{m.author !== "customer" ? ` · ${m.author}` : ""}</p>
                      </li>
                    ))}
                  </ol>
                  {ctx.can("conversations.handle") && (
                    <div className="border-t border-line px-5 py-4">
                      <ReplyBox id={data.selected.c.id} windowOpen={!!data.selected.c.lastInboundAt && requestNow() - data.selected.c.lastInboundAt.getTime() < 24 * 3600_000} />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </Card>
      )}

      {tab === "templates" && (
        <Card>
          <CardHeader
            title="Message templates"
            description="Business-started messages must use a template Meta has approved. Only approved templates are sent."
            action={ctx.can("messaging.configure") && (
              <>
                <SyncButton disabled={!connected} />
                <TemplateDialog variableLabels={TEMPLATE_VARIABLES} trigger={<Button size="sm" variant="primary"><Plus className="size-3.5" strokeWidth={1.5} />New template</Button>} />
              </>
            )}
          />
          <Table>
            <thead><tr><th>Name</th><th>Category</th><th>Body</th><th>WhatsApp status</th><th /></tr></thead>
            <tbody>
              {data.templates.map((t) => (
                <tr key={t.id}>
                  <td className="font-mono text-[12px]">{t.name} <span className="text-fg-3">{t.language}</span></td>
                  <td>{titleCase(t.category)}</td>
                  <td className="max-w-[420px] truncate text-fg-2">{t.body}</td>
                  <td><Badge tone={t.providerStatus === "approved" ? "positive" : t.providerStatus === "rejected" ? "negative" : "neutral"}>{t.providerStatus === "unknown" ? "Not checked" : t.providerStatus === "not_found" ? "Not in WhatsApp Manager" : titleCase(t.providerStatus)}</Badge></td>
                  <td className="text-right">{ctx.can("messaging.configure") && <TemplateDialog template={t} variableLabels={TEMPLATE_VARIABLES} trigger={<Button size="sm" variant="ghost">Edit</Button>} />}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}

      {tab === "log" && (
        <Card>
          <div className="flex flex-wrap gap-1 border-b border-line px-5 py-3">
            {["", "sent", "delivered", "read", "failed", "skipped", "queued"].map((s) => (
              <Link key={s} href={`/app/messages?tab=log${s ? `&status=${s}` : ""}`} className={cn("h-7 rounded-[6px] px-2.5 text-[13px] leading-7", (sp.status ?? "") === s ? "bg-raised" : "text-fg-2 hover:bg-raised")}>{s ? titleCase(s) : "All"}</Link>
            ))}
          </div>
          {data.log.length === 0 ? (
            <EmptyState title="No messages logged">Messages from automations, campaigns and replies appear here.</EmptyState>
          ) : (
            <Table>
              <thead><tr><th>When</th><th>Guest</th><th>Message</th><th>Why</th><th>Status</th></tr></thead>
              <tbody>
                {data.log.map(({ m, name }) => (
                  <tr key={m.id}>
                    <td className="whitespace-nowrap">{formatDateTime(m.createdAt, tz)}</td>
                    <td>{name ?? m.toAddress}</td>
                    <td className="max-w-[320px] truncate text-fg-2">{m.bodyPreview}</td>
                    <td className="max-w-[280px] truncate text-[12px] text-fg-3" title={m.reason}>{m.reason}</td>
                    <td title={m.error ?? undefined}>
                      <Badge tone={MSG_TONE[m.status]}>{titleCase(m.status)}</Badge>
                      {m.error && <span className="ml-2 text-[12px] text-fg-3">{m.error}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      )}
    </>
  );
}
