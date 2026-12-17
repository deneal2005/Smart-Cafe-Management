import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { schema, withPlatform } from "@/server/db";
import { requirePlatform } from "@/server/platform";
import { Badge, Card, PageHeader, Table } from "@/components/ui/surface";
import { formatDate, formatNumber, titleCase } from "@/lib/utils";

export const metadata: Metadata = { title: "Platform · Restaurants" };

export default async function AdminHome() {
  const { user } = await requirePlatform("restaurants");
  const data = await withPlatform(user.id, async (tx) => ({
    restaurants: await tx
      .select({ r: schema.restaurants, plan: schema.subscriptionPlans.name, sub: schema.subscriptions.status, trialEndsAt: schema.subscriptions.trialEndsAt })
      .from(schema.restaurants)
      .leftJoin(schema.subscriptions, eq(schema.subscriptions.restaurantId, schema.restaurants.id))
      .leftJoin(schema.subscriptionPlans, eq(schema.subscriptionPlans.id, schema.subscriptions.planId))
      .orderBy(desc(schema.restaurants.createdAt)),
    metrics: (await tx.execute<{ restaurant_id: string; branches: number; staff: number; customers: number; portal_visits_30d: number; messages_30d: number }>(sql`select * from platform_restaurant_metrics()`)).rows,
    openTickets: (await tx.select({ n: sql<number>`count(*)::int` }).from(schema.supportTickets).where(eq(schema.supportTickets.status, "open")))[0].n,
  }));
  const m = new Map(data.metrics.map((x) => [x.restaurant_id, x]));
  const total = (k: "customers" | "portal_visits_30d" | "messages_30d") => data.metrics.reduce((n, x) => n + Number(x[k]), 0);
  const active = data.restaurants.filter((x) => x.r.status === "active").length;
  return (
    <>
      <PageHeader title="Restaurants" description="Operators see accounts, plans and counts. Guest records stay private to each restaurant: the database policies do not let platform scope read them." />
      <div className="mb-5 grid gap-4 sm:grid-cols-5">
        {[
          ["Restaurants", data.restaurants.length],
          ["Active", active],
          ["Guests on platform", total("customers")],
          ["Portal visits, 30 days", total("portal_visits_30d")],
          ["Open support requests", data.openTickets],
        ].map(([l, n]) => (
          <Card key={String(l)}><div className="px-5 py-4"><p className="text-[13px] text-fg-2">{l}</p><p className="tnum mt-1 text-[24px] font-medium">{formatNumber(Number(n))}</p></div></Card>
        ))}
      </div>
      <Card>
        <Table>
          <thead><tr><th>Restaurant</th><th>Plan</th><th>Status</th><th className="text-right">Branches</th><th className="text-right">Staff</th><th className="text-right">Guests</th><th className="text-right">Visits 30d</th><th className="text-right">Messages 30d</th><th>Created</th></tr></thead>
          <tbody>
            {data.restaurants.map(({ r, plan, sub, trialEndsAt }) => {
              const x = m.get(r.id);
              return (
                <tr key={r.id}>
                  <td><Link href={`/admin/restaurants/${r.id}`} className="font-medium hover:underline">{r.name}</Link><p className="font-mono text-[11px] text-fg-3">/r/{r.slug}</p></td>
                  <td>{plan ?? "—"}{sub && <span className="block text-[12px] text-fg-3">{titleCase(sub)}{sub === "trialing" && trialEndsAt ? ` until ${formatDate(trialEndsAt, "UTC")}` : ""}</span>}</td>
                  <td><Badge tone={r.status === "active" ? "positive" : "negative"}>{titleCase(r.status)}</Badge></td>
                  <td className="tnum text-right">{x?.branches ?? 0}</td>
                  <td className="tnum text-right">{x?.staff ?? 0}</td>
                  <td className="tnum text-right">{formatNumber(Number(x?.customers ?? 0))}</td>
                  <td className="tnum text-right">{formatNumber(Number(x?.portal_visits_30d ?? 0))}</td>
                  <td className="tnum text-right">{formatNumber(Number(x?.messages_30d ?? 0))}</td>
                  <td>{formatDate(r.createdAt, "UTC")}</td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </Card>
    </>
  );
}
