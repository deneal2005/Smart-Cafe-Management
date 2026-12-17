import type { Metadata } from "next";
import { asc, desc, eq, sql } from "drizzle-orm";
import { Gift } from "lucide-react";
import { requireRestaurant } from "@/server/auth/context";
import { schema, withTenant } from "@/server/db";
import { Badge, Card, CardHeader, Chit, EmptyState, PageHeader, Table } from "@/components/ui/surface";
import { Button } from "@/components/ui/button";
import { formatDate, formatDateTime, formatNumber, requestNow, titleCase } from "@/lib/utils";
import { gate } from "../guard";
import { CancelVoucherButton, NewRewardButton, ProgramForm, RewardDialog } from "./client";

export const metadata: Metadata = { title: "Loyalty & rewards" };

export default async function LoyaltyPage() {
  const ctx = await requireRestaurant();
  const blocked = gate(ctx, ["loyalty.configure", "loyalty.adjust"], "loyalty");
  if (blocked) return blocked;
  const tz = ctx.restaurant.timezone;
  const data = await withTenant(ctx.restaurant.id, async (tx) => ({
    program: (await tx.select().from(schema.loyaltyPrograms))[0],
    rewards: await tx
      .select({ r: schema.loyaltyRewards, redeemed: sql<number>`(select count(*) from reward_redemptions x where x.reward_id = ${schema.loyaltyRewards.id} and x.status <> 'cancelled')::int` })
      .from(schema.loyaltyRewards)
      .orderBy(asc(schema.loyaltyRewards.pointsCost)),
    vouchers: await tx
      .select({ v: schema.rewardRedemptions, reward: schema.loyaltyRewards.name, guest: schema.customers.name })
      .from(schema.rewardRedemptions)
      .innerJoin(schema.loyaltyRewards, eq(schema.loyaltyRewards.id, schema.rewardRedemptions.rewardId))
      .innerJoin(schema.customers, eq(schema.customers.id, schema.rewardRedemptions.customerId))
      .orderBy(desc(schema.rewardRedemptions.createdAt))
      .limit(15),
    ledger: await tx
      .select({ t: schema.loyaltyTransactions, guest: schema.customers.name })
      .from(schema.loyaltyTransactions)
      .innerJoin(schema.customers, eq(schema.customers.id, schema.loyaltyTransactions.customerId))
      .orderBy(desc(schema.loyaltyTransactions.createdAt))
      .limit(25),
    totals: (
      await tx.execute<{ members: number; outstanding: number; issued: number; redeemed: number }>(sql`
        select (select count(*) from loyalty_accounts)::int as members,
               (select coalesce(sum(balance), 0) from loyalty_accounts)::int as outstanding,
               (select coalesce(sum(points) filter (where kind in ('earn','bonus')), 0) from loyalty_transactions)::int as issued,
               (select coalesce(-sum(points) filter (where kind = 'redeem'), 0) from loyalty_transactions)::int as redeemed`)
    ).rows[0],
  }));
  const p = data.program;
  const liability = (data.totals.outstanding * p.pointValueMinor) / 100;

  return (
    <>
      <PageHeader title="Loyalty & rewards" description="Points come only from verified bills and the bonuses you set. Every change is a ledger entry that cannot be edited or deleted." />
      <div className="mb-5 grid gap-4 sm:grid-cols-4">
        {[
          ["Members", formatNumber(data.totals.members)],
          ["Points issued", formatNumber(data.totals.issued)],
          ["Points redeemed", formatNumber(data.totals.redeemed)],
          ["Points outstanding", formatNumber(data.totals.outstanding), `≈ ₹${formatNumber(Math.round(liability))} at ₹${(p.pointValueMinor / 100).toFixed(2)} a point (estimate)`],
        ].map(([l, v, s]) => (
          <Card key={l}>
            <div className="px-5 py-4">
              <p className="text-[13px] text-fg-2">{l}</p>
              <p className="tnum mt-1.5 text-[26px] font-medium leading-8">{v}</p>
              {s && <p className="mt-1 text-[12px] text-fg-3">{s}</p>}
            </div>
          </Card>
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-[1.25fr_1fr]">
        {ctx.can("loyalty.configure") && (
          <Card>
            <CardHeader title="Rules" />
            <div className="px-5 py-5"><ProgramForm p={p} /></div>
          </Card>
        )}
        <div className="flex flex-col gap-5">
          <Card>
            <CardHeader title="Reward catalogue" action={ctx.can("loyalty.configure") && <NewRewardButton />} />
            {data.rewards.length === 0 ? (
              <EmptyState icon={<Gift />} title="No rewards yet">Add something guests can spend their points on.</EmptyState>
            ) : (
              <ul className="divide-y divide-line">
                {data.rewards.map(({ r, redeemed }) => (
                  <li key={r.id} className="flex items-center gap-3 px-5 py-3">
                    <span className="tnum w-[64px] font-mono text-[13px] text-accent-ink">{r.pointsCost} pts</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-medium">{r.name}</span>
                      <span className="block text-[12px] text-fg-3">{redeemed} redeemed · {r.stock === null ? "unlimited" : `${r.stock} left`} · valid {r.validDays} days</span>
                    </span>
                    {!r.isActive && <Badge>Off</Badge>}
                    {ctx.can("loyalty.configure") && <RewardDialog reward={r} trigger={<Button size="sm" variant="ghost">Edit</Button>} />}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <CardHeader title="Recent vouchers" />
            {data.vouchers.length === 0 ? (
              <p className="px-5 py-4 text-[13px] text-fg-3">Vouchers appear when guests redeem rewards.</p>
            ) : (
              <ul className="divide-y divide-line">
                {data.vouchers.map(({ v, reward, guest }) => (
                  <li key={v.id} className="flex items-center gap-3 px-5 py-2.5 text-[13px]">
                    <Chit>{v.code}</Chit>
                    <span className="min-w-0 flex-1 truncate">{reward} · <span className="text-fg-2">{guest ?? "Guest"}</span></span>
                    <Badge tone={v.status === "issued" ? "accent" : v.status === "used" ? "positive" : "neutral"}>{titleCase(v.status)}</Badge>
                    {v.status === "issued" && ctx.can("loyalty.adjust") && <CancelVoucherButton id={v.id} code={v.code} />}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
      <Card className="mt-5">
        <CardHeader title="Ledger" description="Latest 25 entries across all members" />
        <Table>
          <thead><tr><th>When</th><th>Guest</th><th>Type</th><th>Reason</th><th className="text-right">Points</th><th className="text-right">Balance after</th></tr></thead>
          <tbody>
            {data.ledger.map(({ t, guest }) => (
              <tr key={t.id}>
                <td className="whitespace-nowrap">{formatDateTime(t.createdAt, tz)}</td>
                <td>{guest ?? "Erased guest"}</td>
                <td><Badge tone={t.points > 0 ? "positive" : "neutral"}>{titleCase(t.kind)}</Badge></td>
                <td className="max-w-[360px] truncate text-fg-2">{t.reason}</td>
                <td className="tnum text-right font-mono">{t.points > 0 ? `+${t.points}` : t.points}</td>
                <td className="tnum text-right font-mono text-fg-2">{t.balanceAfter}</td>
              </tr>
            ))}
          </tbody>
        </Table>
        {p.pointsExpiryDays && <p className="border-t border-line px-5 py-3 text-[12px] text-fg-3">Expired points are removed by the nightly job, oldest first. Next review {formatDate(new Date(requestNow() + 86_400_000), tz)}.</p>}
      </Card>
    </>
  );
}
