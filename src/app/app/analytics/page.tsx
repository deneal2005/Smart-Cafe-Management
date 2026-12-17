import type { Metadata } from "next";
import { asc, sql } from "drizzle-orm";
import { requireRestaurant } from "@/server/auth/context";
import { schema, withTenant } from "@/server/db";
import { dailySeries, overview, retentionCohorts } from "@/server/services/analytics";
import { LineChart } from "@/components/line-chart";
import { Card, CardHeader, PageHeader } from "@/components/ui/surface";
import { formatNumber, titleCase } from "@/lib/utils";
import { Filters } from "../filters";
import { gate } from "../guard";
import { isUuid, resolveRange } from "../range";

export const metadata: Metadata = { title: "Analytics" };

function Bars({ rows, total, accentFirst }: { rows: { label: string; n: number }[]; total?: number; accentFirst?: boolean }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <ul className="flex flex-col gap-2.5">
      {rows.map((r, i) => (
        <li key={r.label} className="grid grid-cols-[120px_1fr_56px] items-center gap-3 text-[13px]">
          <span className="truncate text-fg-2">{r.label}</span>
          <span className="h-2 overflow-hidden rounded-full bg-raised">
            <span className={`block h-full rounded-full ${accentFirst && i === 0 ? "bg-accent" : "bg-fg-3"}`} style={{ width: `${(r.n / max) * 100}%` }} />
          </span>
          <span className="tnum text-right font-mono text-[12px]">{total ? `${Math.round((r.n / Math.max(1, total)) * 100)}%` : formatNumber(r.n)}</span>
        </li>
      ))}
    </ul>
  );
}

function Section({ title, source, children }: { title: string; source: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader title={title} description={source} />
      <div className="px-5 py-4">{children}</div>
    </Card>
  );
}

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ range?: string; branch?: string }> }) {
  const ctx = await requireRestaurant();
  const blocked = gate(ctx, ["analytics.view"]);
  if (blocked) return blocked;
  const sp = await searchParams;
  const tz = ctx.restaurant.timezone;
  const range = resolveRange(sp.range, tz);
  const branchId = isUuid(sp.branch) ? sp.branch : null;
  const from = range.from.toISOString();
  const to = range.to.toISOString();
  const bf = branchId ? sql`and branch_id = ${branchId}::uuid` : sql``;

  const data = await withTenant(ctx.restaurant.id, async (tx) => {
    const q = async <T extends Record<string, unknown>>(s: ReturnType<typeof sql>) => (await tx.execute<T>(s)).rows;
    return {
      branches: await tx.select({ id: schema.branches.id, name: schema.branches.name }).from(schema.branches).orderBy(asc(schema.branches.createdAt)),
      ov: await overview(tx, { from: range.from, to: range.to, branchId, tz }),
      series: await dailySeries(tx, { from: range.from, to: range.to, branchId, tz }),
      funnel: (await q<{ type: string; n: number }>(sql`
        select type, count(distinct visitor_id)::int as n from activity_events
        where type in ('portal.visit','menu.view','rewards.view','offer.view','review.click','wifi.view')
          and occurred_at >= ${from}::timestamptz and occurred_at < ${to}::timestamptz ${bf}
        group by type`)),
      resStatus: await q<{ label: string; n: number }>(sql`select status::text as label, count(*)::int as n from reservations where starts_at >= ${from}::timestamptz and starts_at < ${to}::timestamptz ${bf} group by 1 order by 2 desc`),
      resSource: await q<{ label: string; n: number }>(sql`select source::text as label, count(*)::int as n from reservations where created_at >= ${from}::timestamptz and created_at < ${to}::timestamptz ${bf} group by 1 order by 2 desc`),
      party: await q<{ label: string; n: number }>(sql`select case when party_size >= 6 then '6+' else party_size::text end as label, count(*)::int as n from reservations where starts_at >= ${from}::timestamptz and starts_at < ${to}::timestamptz ${bf} group by 1 order by 1`),
      rewards: await q<{ label: string; n: number }>(sql`select lr.name as label, count(*)::int as n from reward_redemptions r join loyalty_rewards lr on lr.id = r.reward_id where r.created_at >= ${from}::timestamptz and r.status <> 'cancelled' group by 1 order by 2 desc limit 6`),
      referrals: (await q<{ pending: number; rewarded: number }>(sql`select count(*) filter (where status = 'pending')::int as pending, count(*) filter (where status = 'rewarded')::int as rewarded from referral_records`))[0],
      feedbackCats: await q<{ label: string; n: number }>(sql`select category::text as label, count(*)::int as n from customer_feedback where created_at >= ${from}::timestamptz ${bf} group by 1 order by 2 desc`),
      byBranch: await q<{ label: string; visits: number; visitors: number }>(sql`
        select b.name as label,
          (select count(*) from activity_events e where e.branch_id = b.id and e.type = 'visit.verified' and e.occurred_at >= ${from}::timestamptz and e.occurred_at < ${to}::timestamptz)::int as visits,
          (select count(distinct visitor_id) from activity_events e where e.branch_id = b.id and e.type = 'portal.visit' and e.occurred_at >= ${from}::timestamptz and e.occurred_at < ${to}::timestamptz)::int as visitors
        from branches b order by b.created_at`),
      gaps: (await q<{ median_days: number | null; avg_visits: number | null }>(sql`
        with v as (select customer_id, occurred_at, lag(occurred_at) over (partition by customer_id order by occurred_at) as prev
                   from activity_events where type = 'visit.verified' and customer_id is not null)
        select round((percentile_cont(0.5) within group (order by extract(epoch from occurred_at - prev) / 86400))::numeric, 1)::float as median_days,
               (select round(avg(visit_count)::numeric, 1)::float from customers where visit_count > 0) as avg_visits
        from v where prev is not null`))[0],
      cohorts: await retentionCohorts(tx, tz),
    };
  });

  const f = Object.fromEntries(data.funnel.map((r) => [r.type, r.n]));
  const visitors = f["portal.visit"] ?? 0;
  const fmtDay = (d: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
  const v = (k: string) => Number(data.ov[k] ?? 0);

  return (
    <>
      <PageHeader title="Analytics" description="Counts of what was recorded. Purchase figures exist only where bills were entered or a system sent them; nothing is inferred." actions={<Filters range={range.key} branch={branchId} branches={data.branches} />} />
      <div className="flex flex-col gap-5">
        <Card>
          <CardHeader title="Portal visitors and verified visits" description="Source: portal opens (one per device per page) and recorded bills or completed bookings" />
          <div className="px-3 pb-3 pt-4">
            <LineChart data={data.series.map((s) => ({ label: fmtDay(s.day), values: [s.visitors, s.visits] }))} series={[{ name: "Visitors", tone: "neutral" }, { name: "Verified visits", tone: "accent" }]} />
          </div>
        </Card>
        <div className="grid gap-5 lg:grid-cols-2 xl:grid-cols-3">
          <Section title="What portal visitors did" source={`Share of ${formatNumber(visitors)} visitors · source: portal events`}>
            <Bars total={visitors} accentFirst rows={[
              { label: "Opened menu", n: f["menu.view"] ?? 0 },
              { label: "Viewed rewards", n: f["rewards.view"] ?? 0 },
              { label: "Saw an offer", n: f["offer.view"] ?? 0 },
              { label: "Opened Wi-Fi", n: f["wifi.view"] ?? 0 },
              { label: "Review link", n: f["review.click"] ?? 0 },
            ]} />
            <p className="mt-3 text-[12px] text-fg-3">{formatNumber(v("scans"))} table code opens, {formatNumber(v("nfc_scans"))} of them by NFC tap.</p>
          </Section>
          <Section title="Guests" source="Source: customer records and verified visits">
            <dl className="grid grid-cols-2 gap-4">
              {[
                ["New guests", v("new_customers")],
                ["Rewards members", v("members")],
                ["Guests with a visit", v("visiting_customers")],
                ["Of those, returning", v("returning_customers")],
              ].map(([l, n]) => (
                <div key={String(l)}><dt className="text-[12px] text-fg-3">{l}</dt><dd className="tnum text-[22px] font-medium">{formatNumber(Number(n))}</dd></div>
              ))}
            </dl>
            <p className="mt-3 text-[12px] text-fg-3">
              Median time between visits: {data.gaps?.median_days ? `${data.gaps.median_days} days` : "not enough repeat visits yet"} · average {data.gaps?.avg_visits ?? 0} visits per guest.
            </p>
          </Section>
          <Section title="Loyalty" source="Source: points ledger">
            <dl className="grid grid-cols-3 gap-4">
              {[["Issued", v("points_issued")], ["Redeemed", v("points_redeemed")], ["Outstanding", v("points_outstanding")]].map(([l, n]) => (
                <div key={String(l)}><dt className="text-[12px] text-fg-3">{l}</dt><dd className="tnum text-[20px] font-medium">{formatNumber(Number(n))}</dd></div>
              ))}
            </dl>
            <p className="mt-4 mb-2 text-[12px] text-fg-3">Most redeemed rewards</p>
            {data.rewards.length ? <Bars accentFirst rows={data.rewards} /> : <p className="text-[13px] text-fg-3">No redemptions in this period.</p>}
            <p className="mt-3 text-[12px] text-fg-3">Referrals: {data.referrals.rewarded} rewarded, {data.referrals.pending} waiting for a first bill.</p>
          </Section>
          <Section title="Reservations" source={`${v("reservations")} bookings in the period · source: reservations`}>
            {data.resStatus.length ? <Bars rows={data.resStatus.map((r) => ({ ...r, label: titleCase(r.label) }))} /> : <p className="text-[13px] text-fg-3">No bookings in this period.</p>}
            <p className="mt-4 mb-2 text-[12px] text-fg-3">Booked through</p>
            <Bars rows={data.resSource.map((r) => ({ ...r, label: titleCase(r.label) }))} />
            <p className="mt-4 mb-2 text-[12px] text-fg-3">Party size</p>
            <Bars rows={data.party.map((r) => ({ ...r, label: `${r.label} guests` }))} />
          </Section>
          <Section title="Feedback" source={`Average ${v("avg_rating") || "–"} from ${v("feedback")} responses · source: portal feedback`}>
            {data.feedbackCats.length ? <Bars rows={data.feedbackCats.map((r) => ({ ...r, label: titleCase(r.label) }))} /> : <p className="text-[13px] text-fg-3">No feedback in this period.</p>}
            <p className="mt-3 text-[12px] text-fg-3">{v("open_complaints")} complaints not yet resolved.</p>
          </Section>
          {data.byBranch.length > 1 && (
            <Section title="Branches" source="Verified visits and portal visitors per branch">
              <ul className="divide-y divide-line">
                {data.byBranch.map((b) => (
                  <li key={b.label} className="flex justify-between py-2 text-[13px]"><span>{b.label}</span><span className="tnum font-mono text-fg-2">{b.visits} visits · {b.visitors} visitors</span></li>
                ))}
              </ul>
            </Section>
          )}
        </div>
        <Card>
          <CardHeader title="Retention by first-visit month" description="Share of guests whose first verified visit was in that month who came back one, two and three months later" />
          {data.cohorts.length === 0 ? (
            <p className="px-5 py-4 text-[13px] text-fg-3">Cohorts appear once verified visits are recorded.</p>
          ) : (
            <div className="overflow-x-auto px-5 py-4">
              <table className="text-[13px]">
                <thead><tr className="text-left text-[12px] text-fg-3"><th className="pr-6 font-medium">Cohort</th><th className="pr-6 font-medium">Guests</th><th className="px-3 font-medium">Month 1</th><th className="px-3 font-medium">Month 2</th><th className="px-3 font-medium">Month 3</th></tr></thead>
                <tbody>
                  {data.cohorts.map((c) => (
                    <tr key={c.cohort}>
                      <td className="py-1 pr-6 font-mono">{c.cohort}</td>
                      <td className="tnum pr-6">{c.size}</td>
                      {[c.m1, c.m2, c.m3].map((m, i) => {
                        const pct = c.size ? Math.round((m / c.size) * 100) : 0;
                        return (
                          <td key={i} className="px-1 py-1">
                            <span className="tnum block w-[72px] rounded-[6px] px-2 py-1 text-center font-mono text-[12px]" style={{ background: `color-mix(in srgb, var(--accent) ${Math.min(80, pct)}%, var(--raised))`, color: pct > 45 ? "#fff" : "var(--text)" }}>
                              {pct}%
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-3 text-[12px] text-fg-3">Recent cohorts have not had time to return yet, so their later months read low.</p>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
