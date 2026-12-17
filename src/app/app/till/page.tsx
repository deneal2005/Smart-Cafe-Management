import type { Metadata } from "next";
import { asc, desc, eq, gte, sql } from "drizzle-orm";
import { requireRestaurant } from "@/server/auth/context";
import { schema, withTenant } from "@/server/db";
import { zonedToUtc, localDate } from "@/server/lib/time";
import { Badge, Card, CardHeader, Chit, EmptyState, PageHeader, Table } from "@/components/ui/surface";
import { formatMoney, formatTime } from "@/lib/utils";
import { gate } from "../guard";
import { RefundButton } from "./refund";
import { Till } from "./client";

export const metadata: Metadata = { title: "Till" };

export default async function TillPage() {
  const ctx = await requireRestaurant();
  const blocked = gate(ctx, ["loyalty.transact"], "loyalty");
  if (blocked) return blocked;
  const tz = ctx.restaurant.timezone;
  const since = zonedToUtc(localDate(new Date(), tz), "00:00", tz);
  const data = await withTenant(ctx.restaurant.id, async (tx) => ({
    branches: await tx.select({ id: schema.branches.id, name: schema.branches.name }).from(schema.branches).where(eq(schema.branches.isActive, true)).orderBy(asc(schema.branches.createdAt)),
    program: (await tx.select().from(schema.loyaltyPrograms))[0],
    today: await tx
      .select({
        bill: schema.bills,
        name: schema.customers.name,
        points: sql<number | null>`(select points from loyalty_transactions t where t.idempotency_key = 'bill:' || ${schema.bills.id} || ':earn')`,
      })
      .from(schema.bills)
      .leftJoin(schema.customers, eq(schema.customers.id, schema.bills.customerId))
      .where(gte(schema.bills.createdAt, since))
      .orderBy(desc(schema.bills.createdAt))
      .limit(50),
  }));
  const allowed = ctx.membership.branchIds ? data.branches.filter((b) => ctx.membership.branchIds!.includes(b.id)) : data.branches;
  const p = data.program;
  const earnHint = p.isEnabled
    ? `${p.earnPoints} ${p.earnPoints === 1 ? "point" : "points"} per ${formatMoney(p.earnPerMinor, ctx.restaurant.currency)}${p.minBillMinor ? ` on bills from ${formatMoney(p.minBillMinor, ctx.restaurant.currency)}` : ""}.`
    : "Rewards are paused, so bills count as visits without points.";
  return (
    <>
      <PageHeader title="Till" description="Record a guest's bill to count a verified visit and add points. Points are never added for a scan or sign-up alone." />
      {allowed.length === 0 ? (
        <Card><EmptyState title="No branch assigned">Ask the owner to give you access to a branch.</EmptyState></Card>
      ) : (
        <Till branches={allowed} defaultBranchId={allowed[0].id} tz={tz} earnHint={earnHint} />
      )}
      <Card className="mt-5">
        <CardHeader title="Bills recorded today" />
        {data.today.length === 0 ? (
          <p className="px-5 py-5 text-[13px] text-fg-3">None yet today.</p>
        ) : (
          <Table>
            <thead><tr><th>Time</th><th>Bill</th><th>Guest</th><th className="text-right">Amount</th><th className="text-right">Points</th><th>Status</th><th /></tr></thead>
            <tbody>
              {data.today.map(({ bill, name, points }) => (
                <tr key={bill.id}>
                  <td className="tnum">{formatTime(bill.createdAt, tz)}</td>
                  <td><Chit>{bill.externalRef}</Chit></td>
                  <td>{name ?? "—"}</td>
                  <td className="tnum text-right">{formatMoney(bill.amountMinor, ctx.restaurant.currency)}</td>
                  <td className="tnum text-right">{points ? `+${points}` : "—"}</td>
                  <td>{bill.status === "refunded" ? <Badge tone="warning">Refunded</Badge> : <Badge tone="positive">Posted</Badge>}</td>
                  <td className="text-right">{bill.status === "posted" && ctx.can("loyalty.adjust") && <RefundButton billId={bill.id} billRef={bill.externalRef} />}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
