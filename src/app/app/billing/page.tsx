import type { Metadata } from "next";
import { asc, count, desc, eq, ne } from "drizzle-orm";
import { requireRestaurant } from "@/server/auth/context";
import { schema, withTenant } from "@/server/db";
import { Badge, Card, CardHeader, PageHeader, Table } from "@/components/ui/surface";
import { cn, formatDate, formatMoney, titleCase } from "@/lib/utils";
import { gate } from "../guard";
import { CancelToggle, RequestPlan } from "./client";

export const metadata: Metadata = { title: "Subscription" };

const FEATURE_LABELS: Record<string, string> = {
  portal: "Table portal", menu: "Digital menu", loyalty: "Loyalty", feedback: "Feedback", offers: "Offers", reservations: "Reservations",
  crm: "CRM segments", whatsapp: "WhatsApp", campaigns: "Campaigns", automations: "Automations", analytics: "Analytics",
};

export default async function BillingPage() {
  const ctx = await requireRestaurant();
  const blocked = gate(ctx, ["billing.manage"]);
  if (blocked) return blocked;
  const tz = ctx.restaurant.timezone;
  const period = new Date().toISOString().slice(0, 7);
  const data = await withTenant(ctx.restaurant.id, async (tx) => ({
    sub: (await tx.select({ s: schema.subscriptions, plan: schema.subscriptionPlans }).from(schema.subscriptions).innerJoin(schema.subscriptionPlans, eq(schema.subscriptionPlans.id, schema.subscriptions.planId)))[0],
    plans: await tx.select().from(schema.subscriptionPlans).where(eq(schema.subscriptionPlans.isActive, true)).orderBy(asc(schema.subscriptionPlans.sort)),
    invoices: await tx.select().from(schema.invoices).orderBy(desc(schema.invoices.issuedAt)).limit(24),
    branches: (await tx.select({ n: count() }).from(schema.branches))[0].n,
    staff: (await tx.select({ n: count() }).from(schema.memberships).where(ne(schema.memberships.status, "disabled")))[0].n,
    messages: (await tx.select({ value: schema.usageCounters.value }).from(schema.usageCounters).where(eq(schema.usageCounters.period, period)))[0]?.value ?? 0,
    requests: await tx.select().from(schema.supportTickets).orderBy(desc(schema.supportTickets.createdAt)).limit(5),
  }));
  const e = ctx.entitlements;
  const usage = [
    ["Branches", data.branches, e.limits.branches],
    ["Team members", data.staff, e.limits.staff],
    ["Marketing messages this month", data.messages, e.limits.monthlyMessages],
  ] as const;

  return (
    <>
      <PageHeader title="Subscription" description="Plans are enforced on the server. If a plan ends, paid features pause but your portal, menu and all guest data stay." />
      <div className="grid gap-5 xl:grid-cols-[1fr_1.4fr]">
        <Card>
          <CardHeader title={data.sub ? data.sub.plan.name : "No plan"} description={data.sub?.plan.description} action={<Badge tone={e.lapsed ? "negative" : e.status === "trialing" ? "accent" : "positive"}>{titleCase(e.status)}</Badge>} />
          <div className="flex flex-col gap-4 px-5 py-4">
            {data.sub?.s.status === "trialing" && e.trialEndsAt && <p className="text-[14px]">Trial {e.lapsed ? "ended" : "ends"} on {formatDate(e.trialEndsAt, tz)}.</p>}
            {data.sub?.s.currentPeriodEnd && <p className="text-[14px]">Current period ends {formatDate(data.sub.s.currentPeriodEnd, tz)}{data.sub.s.cancelAtPeriodEnd ? ", then the subscription stops" : ""}.</p>}
            <ul className="flex flex-col gap-3">
              {usage.map(([label, used, limit]) => (
                <li key={label}>
                  <p className="flex justify-between text-[13px]"><span className="text-fg-2">{label}</span><span className="tnum font-mono">{used} / {limit}</span></p>
                  <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-raised"><span className={cn("block h-full rounded-full", used >= limit ? "bg-negative" : "bg-fg-3")} style={{ width: `${limit ? Math.min(100, (used / limit) * 100) : 100}%` }} /></span>
                </li>
              ))}
            </ul>
            {data.sub?.s.status === "active" && <CancelToggle scheduled={data.sub.s.cancelAtPeriodEnd} />}
          </div>
        </Card>
        <Card>
          <CardHeader title="Plans" description="Prices exclude GST" />
          <ul className="divide-y divide-line">
            {data.plans.map((p) => {
              const current = data.sub?.plan.id === p.id;
              return (
                <li key={p.id} className="flex flex-wrap items-start justify-between gap-4 px-5 py-4">
                  <div className="min-w-0 max-w-[48ch]">
                    <p className="text-[14px] font-medium">{p.name} {current && <Badge tone="accent" className="ml-1">Current</Badge>}</p>
                    <p className="tnum mt-0.5 text-[13px]">{formatMoney(p.priceMinor, p.currency)} / {p.interval}</p>
                    <p className="mt-1 text-[12px] text-fg-3">{p.entitlements.features.map((f) => FEATURE_LABELS[f] ?? f).join(" · ")}</p>
                    <p className="text-[12px] text-fg-3">{p.entitlements.limits.branches} branches · {p.entitlements.limits.staff} staff · {p.entitlements.limits.monthlyMessages} marketing messages a month</p>
                  </div>
                  {!current && <RequestPlan planId={p.id} name={p.name} />}
                </li>
              );
            })}
          </ul>
        </Card>
      </div>
      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title="Invoices" />
          {data.invoices.length === 0 ? (
            <p className="px-5 py-4 text-[13px] text-fg-3">No invoices yet. Trials are not invoiced.</p>
          ) : (
            <Table>
              <thead><tr><th>Number</th><th>Issued</th><th className="text-right">Amount</th><th>Status</th></tr></thead>
              <tbody>{data.invoices.map((i) => <tr key={i.id}><td className="font-mono text-[12px]">{i.number}</td><td>{formatDate(i.issuedAt, tz)}</td><td className="tnum text-right">{formatMoney(i.amountMinor, i.currency)}</td><td><Badge tone={i.status === "paid" ? "positive" : "neutral"}>{titleCase(i.status)}</Badge></td></tr>)}</tbody>
            </Table>
          )}
        </Card>
        <Card>
          <CardHeader title="Requests to the platform team" />
          {data.requests.length === 0 ? <p className="px-5 py-4 text-[13px] text-fg-3">None yet.</p> : (
            <ul className="divide-y divide-line">
              {data.requests.map((r) => (
                <li key={r.id} className="px-5 py-2.5 text-[13px]">
                  <p className="flex justify-between gap-2"><span>{r.subject}</span><Badge tone={r.status === "open" ? "accent" : "neutral"}>{titleCase(r.status)}</Badge></p>
                  {r.platformReply && <p className="mt-1 text-fg-2">{r.platformReply}</p>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
