import type { Metadata } from "next";
import Link from "next/link";
import { asc, desc, eq, ne, sql } from "drizzle-orm";
import { Megaphone } from "lucide-react";
import { requireRestaurant } from "@/server/auth/context";
import { schema, withTenant } from "@/server/db";
import { localDate } from "@/server/lib/time";
import { segmentCount } from "@/server/services/segments";
import { Badge, Card, CardHeader, EmptyState, PageHeader, Table, type Tone } from "@/components/ui/surface";
import { formatDateTime, titleCase } from "@/lib/utils";
import { gate } from "../guard";
import { CampaignActions, NewCampaign, SegmentBuilder } from "./client";

export const metadata: Metadata = { title: "Campaigns" };
const TONE: Record<string, Tone> = { draft: "neutral", scheduled: "accent", sending: "warning", sent: "positive", cancelled: "neutral" };

export default async function CampaignsPage() {
  const ctx = await requireRestaurant();
  const blocked = gate(ctx, ["campaigns.manage", "campaigns.approve"], "campaigns");
  if (blocked) return blocked;
  const tz = ctx.restaurant.timezone;
  const data = await withTenant(ctx.restaurant.id, async (tx) => {
    const segments = await tx.select().from(schema.customerSegments).orderBy(asc(schema.customerSegments.name));
    const counts: number[] = [];
    for (const s of segments) counts.push(await segmentCount(tx, s.rules, tz));
    return {
      segments: segments.map((s, i) => ({ ...s, count: counts[i] })),
      templates: await tx.select().from(schema.messageTemplates).where(ne(schema.messageTemplates.category, "authentication")).orderBy(asc(schema.messageTemplates.name)),
      branches: await tx.select({ id: schema.branches.id, name: schema.branches.name }).from(schema.branches),
      campaigns: await tx
        .select({
          c: schema.campaigns,
          template: schema.messageTemplates.name,
          segment: schema.customerSegments.name,
          stats: sql<Record<string, number>>`(select json_build_object(
              'recipients', count(*),
              'excluded', count(*) filter (where r.excluded_reason is not null),
              'sent', count(*) filter (where m.status in ('sent','delivered','read')),
              'delivered', count(*) filter (where m.status in ('delivered','read')),
              'read', count(*) filter (where m.status = 'read'),
              'failed', count(*) filter (where m.status = 'failed'))
            from campaign_recipients r left join message_logs m on m.id = r.message_log_id
            where r.campaign_id = ${schema.campaigns.id})`,
        })
        .from(schema.campaigns)
        .innerJoin(schema.messageTemplates, eq(schema.messageTemplates.id, schema.campaigns.templateId))
        .leftJoin(schema.customerSegments, eq(schema.customerSegments.id, schema.campaigns.segmentId))
        .orderBy(desc(schema.campaigns.createdAt)),
    };
  });
  const canManage = ctx.can("campaigns.manage");
  return (
    <>
      <PageHeader
        title="Campaigns"
        description="Birthday, festival, win-back and loyalty messages to a segment on WhatsApp. Opted-out guests and guests without consent are always excluded."
        actions={canManage && ctx.has("crm") && data.templates.length > 0 && <NewCampaign templates={data.templates} segments={data.segments} />}
      />
      <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader title="Campaigns" />
          {data.campaigns.length === 0 ? (
            <EmptyState icon={<Megaphone />} title="No campaigns yet">Create a segment, pick an approved template, then send a draft for approval.</EmptyState>
          ) : (
            <Table>
              <thead><tr><th>Campaign</th><th>Status</th><th className="text-right">Recipients</th><th className="text-right">Delivered</th><th className="text-right">Read</th><th className="text-right">Failed</th><th /></tr></thead>
              <tbody>
                {data.campaigns.map(({ c, template, segment, stats }) => (
                  <tr key={c.id}>
                    <td>
                      <p className="font-medium">{c.name}</p>
                      <p className="text-[12px] text-fg-3">{template} · {segment ?? "All guests"}{c.scheduledAt ? ` · ${formatDateTime(c.scheduledAt, tz)}` : ""}</p>
                    </td>
                    <td><Badge tone={TONE[c.status]}>{c.status === "draft" && c.approvedAt ? "Approved" : titleCase(c.status)}</Badge></td>
                    <td className="tnum text-right">{stats.recipients ? `${stats.recipients - stats.excluded}` : "—"}{stats.excluded ? <span className="block text-[11px] text-fg-3">{stats.excluded} excluded</span> : null}</td>
                    <td className="tnum text-right">{stats.recipients ? stats.delivered : "—"}</td>
                    <td className="tnum text-right">{stats.recipients ? stats.read : "—"}</td>
                    <td className="tnum text-right">{stats.recipients ? stats.failed : "—"}</td>
                    <td><CampaignActions id={c.id} status={c.status} approved={!!c.approvedAt} canApprove={ctx.can("campaigns.approve")} today={localDate(new Date(), tz)} /></td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          <p className="border-t border-line px-5 py-3 text-[12px] text-fg-3">Delivered and read come from WhatsApp receipts. Clicks and revenue are not attributed to campaigns.</p>
        </Card>
        <Card className="self-start">
          <CardHeader title="Segments" action={canManage && ctx.has("crm") && <SegmentBuilder branches={data.branches} />} />
          {!ctx.has("crm") ? (
            <p className="px-5 py-4 text-[13px] text-fg-2">Saved segments need a plan with CRM. <Link href="/app/billing" className="text-accent-ink underline">See plans</Link></p>
          ) : data.segments.length === 0 ? (
            <p className="px-5 py-4 text-[13px] text-fg-3">No saved segments. Ready-made ones are on the Customers page.</p>
          ) : (
            <ul className="divide-y divide-line">
              {data.segments.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <span className="min-w-0"><span className="block truncate text-[14px] font-medium">{s.name}</span><span className="block text-[12px] text-fg-3">{s.rules.conditions.length} rules</span></span>
                  <Link href={`/app/customers?segment=${s.id}`} className="tnum shrink-0 text-[13px] text-accent-ink hover:underline">{s.count} guests</Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
