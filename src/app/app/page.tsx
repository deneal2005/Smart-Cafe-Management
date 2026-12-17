import type { Metadata } from "next";
import Link from "next/link";
import { asc } from "drizzle-orm";
import { requireRestaurant } from "@/server/auth/context";
import { schema, withTenant } from "@/server/db";
import { getConnection } from "@/server/integrations";
import { dailySeries, overview, recentActivity } from "@/server/services/analytics";
import { LineChart } from "@/components/line-chart";
import { Card, CardHeader, PageHeader, Provenance } from "@/components/ui/surface";
import { cn, formatNumber, relativeTime } from "@/lib/utils";
import { isUuid, resolveRange } from "./range";
import { Filters } from "./filters";

export const metadata: Metadata = { title: "Overview" };

function delta(now: number, before: number) {
  if (!before) return now ? "new this period" : "no change";
  const pct = Math.round(((now - before) / before) * 100);
  return `${pct >= 0 ? "+" : ""}${pct}% vs previous period`;
}

function Stat({ label, value, sub, kind = "measured", note, href }: { label: string; value: string; sub?: string; kind?: "measured" | "estimated" | "unavailable"; note?: string; href?: string }) {
  const body = (
    <div className="flex h-full flex-col gap-2 px-5 py-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] text-fg-2">{label}</span>
        <Provenance kind={kind} note={note} />
      </div>
      <span className={cn("tnum font-medium tracking-[-0.01em]", kind === "unavailable" ? "text-[18px] leading-8 text-fg-3" : "text-[28px] leading-8")}>{value}</span>
      {sub && <span className="text-[12px] text-fg-3">{sub}</span>}
    </div>
  );
  return <Card className="transition-colors hover:border-line-strong">{href ? <Link href={href} className="block h-full">{body}</Link> : body}</Card>;
}

const EVENT_LABEL: Record<string, string> = {
  "customer.registered": "joined rewards",
  "visit.verified": "visit recorded",
  "loyalty.reward_redeemed": "redeemed a reward",
  "feedback.submitted": "left feedback",
  "reservation.created": "booked a table",
};

export default async function Overview({ searchParams }: { searchParams: Promise<{ range?: string; branch?: string; welcome?: string }> }) {
  const ctx = await requireRestaurant();
  const sp = await searchParams;
  const tz = ctx.restaurant.timezone;
  const range = resolveRange(sp.range, tz);
  const branchId = isUuid(sp.branch) ? sp.branch : null;
  const canAnalytics = ctx.can("analytics.view");

  const data = await withTenant(ctx.restaurant.id, async (tx) => {
    const branches = await tx.select({ id: schema.branches.id, name: schema.branches.name }).from(schema.branches).orderBy(asc(schema.branches.createdAt));
    if (!canAnalytics) return { branches, now: null, prev: null, series: [], activity: [], whatsapp: null };
    return {
      branches,
      now: await overview(tx, { from: range.from, to: range.to, branchId, tz }),
      prev: await overview(tx, { from: range.prevFrom, to: range.prevTo, branchId, tz }),
      series: await dailySeries(tx, { from: range.from, to: range.to, branchId, tz }),
      activity: ctx.can("customers.view") ? await recentActivity(tx, 8) : [],
      whatsapp: await getConnection(tx, "whatsapp_cloud"),
    };
  });

  const greeting = sp.welcome ? "Your restaurant is set up" : ctx.restaurant.name;
  if (!canAnalytics || !data.now || !data.prev) {
    return (
      <>
        <PageHeader title={greeting} description="Use the menu on the left to get to your work for today." />
        <Card><p className="px-5 py-5 text-[14px] text-fg-2">Your role does not include business figures. Ask the owner if you need them.</p></Card>
      </>
    );
  }
  const n = data.now;
  const p = data.prev;
  const v = (k: string) => Number(n[k] ?? 0);
  const pv = (k: string) => Number(p[k] ?? 0);
  const waConnected = data.whatsapp?.status === "connected";
  const fmtDay = (d: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
  const returningShare = v("visiting_customers") ? Math.round((v("returning_customers") / v("visiting_customers")) * 100) : null;

  return (
    <>
      <PageHeader
        title={greeting}
        description={sp.welcome ? "Next: add your tables, publish the menu, then print the table cards." : `Last ${range.days} days${branchId ? ` at ${data.branches.find((b) => b.id === branchId)?.name}` : " across all branches"}.`}
        actions={<Filters range={range.key} branch={branchId} branches={data.branches} />}
      />

      {sp.welcome && (
        <Card className="mb-6">
          <ol className="grid gap-px overflow-hidden rounded-[14px] bg-line sm:grid-cols-4">
            {[
              ["Brand your portal", "/app/portal", "Logo, colours, welcome"],
              ["Add tables", "/app/tables", "Each gets a QR and NFC link"],
              ["Publish the menu", "/app/menu", "Categories, dishes, prices"],
              ["Set up rewards", "/app/loyalty", "Earn rate and rewards"],
            ].map(([t, href, d], i) => (
              <li key={href} className="bg-surface">
                <Link href={href} className="flex h-full flex-col gap-1 px-5 py-4 transition-colors hover:bg-bg">
                  <span className="font-mono text-[12px] text-fg-3">Step {i + 1}</span>
                  <span className="text-[14px] font-medium">{t}</span>
                  <span className="text-[13px] text-fg-2">{d}</span>
                </Link>
              </li>
            ))}
          </ol>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Portal visitors" value={formatNumber(v("visitors"))} sub={delta(v("visitors"), pv("visitors"))} note="Unique devices that opened the portal" />
        <Stat label="Table code opens" value={formatNumber(v("scans"))} sub={`${formatNumber(v("nfc_scans"))} by NFC tap · ${delta(v("scans"), pv("scans"))}`} href="/app/tables" />
        <Stat label="Verified visits" value={formatNumber(v("verified_visits"))} sub={delta(v("verified_visits"), pv("verified_visits"))} note="Bills recorded and completed reservations" />
        <Stat
          label="Returning guests"
          value={returningShare === null ? "–" : `${returningShare}%`}
          kind={v("visiting_customers") ? "measured" : "unavailable"}
          sub={v("visiting_customers") ? `${v("returning_customers")} of ${v("visiting_customers")} guests with a verified visit had been before` : "Appears once bills are recorded"}
          note="Share of guests with a verified visit in the period who had an earlier verified visit"
        />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader
            title="Portal visitors and verified visits"
            description="Visitors are devices that opened the portal. Verified visits are bills or completed bookings, so the gap shows guests you have not yet linked to a visit."
            action={
              <div className="hidden gap-4 text-[12px] text-fg-2 sm:flex">
                <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded-full bg-fg-3" />Visitors</span>
                <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded-full bg-accent" />Verified visits</span>
              </div>
            }
          />
          <div className="px-3 pb-3 pt-4">
            <LineChart
              data={data.series.map((s) => ({ label: fmtDay(s.day), values: [s.visitors, s.visits] }))}
              series={[{ name: "Visitors", tone: "neutral" }, { name: "Verified visits", tone: "accent" }]}
            />
          </div>
        </Card>
        <Card>
          <CardHeader title="Recent activity" action={ctx.can("customers.view") && <Link href="/app/customers" className="text-[13px] text-accent-ink hover:underline">Customers</Link>} />
          {data.activity.length === 0 ? (
            <p className="px-5 py-5 text-[13px] text-fg-3">Guest activity will appear here as it happens.</p>
          ) : (
            <ul className="divide-y divide-line">
              {data.activity.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-[13px]">
                  <span className="min-w-0 truncate"><span className="font-medium">{a.name ?? "A guest"}</span> <span className="text-fg-2">{EVENT_LABEL[a.type] ?? a.type}</span></span>
                  <span className="shrink-0 font-mono text-[11px] text-fg-3">{relativeTime(a.occurred_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="New guests" value={formatNumber(v("new_customers"))} sub={`${formatNumber(v("members"))} rewards members in total`} href="/app/customers" />
        <Stat label="Reservations" value={formatNumber(v("reservations"))} sub={`${v("no_shows")} no-shows`} href="/app/reservations" />
        <Stat
          label="Feedback"
          value={v("avg_rating") ? `${v("avg_rating")} ★` : "–"}
          kind={v("feedback") ? "measured" : "unavailable"}
          sub={`${v("feedback")} responses · ${v("open_complaints")} open complaints`}
          href="/app/feedback"
        />
        <Stat
          label="WhatsApp messages sent"
          value={waConnected ? formatNumber(v("messages_sent")) : "Not connected"}
          kind={waConnected ? "measured" : "unavailable"}
          sub={waConnected ? `${v("active_campaigns")} campaigns scheduled or sending` : "Connect WhatsApp to send updates and campaigns"}
          href={waConnected ? "/app/messages" : "/app/integrations"}
        />
      </div>
      <p className="mt-6 text-[12px] text-fg-3">
        Every figure is counted from recorded events in your account. Revenue influence of campaigns is not estimated. Points outstanding: {formatNumber(v("points_outstanding"))}.
      </p>
    </>
  );
}
