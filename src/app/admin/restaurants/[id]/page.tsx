import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, desc, eq, sql } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { schema, withPlatform } from "@/server/db";
import { canArea, requirePlatform } from "@/server/platform";
import { Badge, Card, CardHeader, PageHeader, Table } from "@/components/ui/surface";
import { formatDate, formatMoney, titleCase } from "@/lib/utils";
import { InvoiceForm, StatusForm, SubscriptionForm } from "../../forms";

export const metadata: Metadata = { title: "Platform · Restaurant" };

export default async function AdminRestaurant({ params }: { params: Promise<{ id: string }> }) {
  const { user, role } = await requirePlatform("restaurants");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const data = await withPlatform(user.id, async (tx) => {
    const [r] = await tx.select().from(schema.restaurants).where(eq(schema.restaurants.id, id));
    if (!r) return null;
    return {
      r,
      sub: (await tx.select().from(schema.subscriptions).where(eq(schema.subscriptions.restaurantId, id)))[0],
      plans: await tx.select({ id: schema.subscriptionPlans.id, name: schema.subscriptionPlans.name }).from(schema.subscriptionPlans).orderBy(asc(schema.subscriptionPlans.sort)),
      invoices: await tx.select().from(schema.invoices).where(eq(schema.invoices.restaurantId, id)).orderBy(desc(schema.invoices.issuedAt)),
      owners: await tx.select({ name: schema.users.name, email: schema.users.email, role: schema.memberships.role }).from(schema.memberships).innerJoin(schema.users, eq(schema.users.id, schema.memberships.userId)).where(eq(schema.memberships.restaurantId, id)),
      metrics: (await tx.execute<Record<string, number>>(sql`select * from platform_restaurant_metrics() where restaurant_id = ${id}::uuid`)).rows[0],
    };
  });
  if (!data) notFound();
  const { r, sub } = data;
  const d = (x: Date | null | undefined) => (x ? x.toISOString().slice(0, 10) : undefined);
  return (
    <>
      <Link href="/admin" className="mb-3 inline-flex items-center gap-1 text-[13px] text-fg-2 hover:text-fg"><ArrowLeft className="size-3.5" strokeWidth={1.5} />Restaurants</Link>
      <PageHeader title={r.name} description={`/r/${r.slug} · ${r.timezone} · created ${formatDate(r.createdAt, "UTC")}`} actions={<Badge tone={r.status === "active" ? "positive" : "negative"}>{titleCase(r.status)}</Badge>} />
      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title="Team" description="Guest data is not visible here. Support can only see it if the owner adds them as a team member." />
          <ul className="divide-y divide-line">{data.owners.map((o) => <li key={o.email} className="flex justify-between px-5 py-2.5 text-[13px]"><span>{o.name} <span className="text-fg-3">{o.email}</span></span><span className="text-fg-2">{titleCase(o.role)}</span></li>)}</ul>
          <p className="border-t border-line px-5 py-3 font-mono text-[12px] text-fg-3">{data.metrics?.branches ?? 0} branches · {data.metrics?.customers ?? 0} guests · {data.metrics?.portal_visits_30d ?? 0} visits in 30 days</p>
        </Card>
        <Card>
          <CardHeader title="Account status" description={r.suspensionReason ? `Suspended: ${r.suspensionReason}` : undefined} />
          <div className="px-5 py-4"><StatusForm id={r.id} status={r.status} /></div>
        </Card>
        {canArea(role, "billing") && (
          <>
            <Card>
              <CardHeader title="Subscription" />
              <div className="px-5 py-4"><SubscriptionForm restaurantId={r.id} plans={data.plans} current={{ planId: sub?.planId, status: sub?.status, trialEndsAt: d(sub?.trialEndsAt), periodEnd: d(sub?.currentPeriodEnd) }} /></div>
            </Card>
            <Card>
              <CardHeader title="Invoices" description="Record payments received outside the platform (no gateway is connected)." />
              <div className="border-b border-line px-5 py-4"><InvoiceForm restaurantId={r.id} /></div>
              {data.invoices.length > 0 && (
                <Table>
                  <thead><tr><th>Number</th><th>Issued</th><th className="text-right">Amount</th><th>Status</th></tr></thead>
                  <tbody>{data.invoices.map((i) => <tr key={i.id}><td className="font-mono text-[12px]">{i.number}</td><td>{formatDate(i.issuedAt, "UTC")}</td><td className="tnum text-right">{formatMoney(i.amountMinor, i.currency)}</td><td>{titleCase(i.status)}</td></tr>)}</tbody>
                </Table>
              )}
            </Card>
          </>
        )}
      </div>
    </>
  );
}
