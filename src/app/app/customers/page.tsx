import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { Users } from "lucide-react";
import { requireRestaurant } from "@/server/auth/context";
import { schema, withTenant } from "@/server/db";
import { PRESET_SEGMENTS, segmentWhere } from "@/server/services/segments";
import { Card, EmptyState, PageHeader, Table } from "@/components/ui/surface";
import { Input } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { cn, formatDate, formatMoney, formatNumber } from "@/lib/utils";
import { gate } from "../guard";

export const metadata: Metadata = { title: "Customers" };
const PAGE = 50;

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; segment?: string; page?: string }> }) {
  const ctx = await requireRestaurant();
  const blocked = gate(ctx, ["customers.view"]);
  if (blocked) return blocked;
  const sp = await searchParams;
  const tz = ctx.restaurant.timezone;
  const page = Math.max(1, Number(sp.page) || 1);
  const c = schema.customers;

  const data = await withTenant(ctx.restaurant.id, async (tx) => {
    const saved = ctx.has("crm") ? await tx.select().from(schema.customerSegments).orderBy(desc(schema.customerSegments.createdAt)) : [];
    const segments = [...PRESET_SEGMENTS.map((s, i) => ({ key: `p${i}`, ...s })), ...saved.map((s) => ({ key: s.id, name: s.name, description: s.description ?? "", rules: s.rules }))];
    const active = segments.find((s) => s.key === sp.segment);
    const where: SQL[] = [active ? segmentWhere(active.rules, tz) : sql`${c.anonymizedAt} is null`];
    const term = sp.q?.trim().replace(/[%_]/g, "");
    if (term) where.push(or(ilike(c.name, `%${term}%`), ilike(c.phone, `%${term.replace(/\D/g, "") || term}%`), ilike(c.email, `%${term}%`))!);
    const rows = await tx
      .select({
        c,
        balance: schema.loyaltyAccounts.balance,
        marketing: sql<boolean>`coalesce((select status = 'granted' from customer_consents cc where cc.customer_id = ${c.id} and cc.channel = 'whatsapp' and cc.purpose = 'marketing' order by cc.created_at desc limit 1), false)`,
      })
      .from(c)
      .leftJoin(schema.loyaltyAccounts, eq(schema.loyaltyAccounts.customerId, c.id))
      .where(and(...where))
      .orderBy(sql`${c.lastVisitAt} desc nulls last`, desc(c.createdAt))
      .limit(PAGE + 1)
      .offset((page - 1) * PAGE);
    const [{ total }] = await tx.select({ total: sql<number>`count(*)::int` }).from(c).where(and(...where));
    return { segments, active, rows: rows.slice(0, PAGE), more: rows.length > PAGE, total };
  });

  const link = (patch: Record<string, string | undefined>) => {
    const q = new URLSearchParams(Object.entries({ q: sp.q, segment: sp.segment, ...patch }).filter(([, v]) => v) as [string, string][]);
    return `/app/customers?${q}`;
  };

  return (
    <>
      <PageHeader title="Customers" description="Guests who joined rewards, booked, or were added at the till. Spend and visits count verified bills and completed bookings only." />
      <div className="mb-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Segments">
        <Link role="tab" aria-selected={!data.active} href={link({ segment: undefined, page: undefined })} className={cn("h-8 rounded-full px-3 text-[13px] leading-8 transition-colors", !data.active ? "bg-fg text-bg" : "bg-surface text-fg-2 shadow-[inset_0_0_0_1px_var(--line-strong)] hover:text-fg")}>
          All guests
        </Link>
        {data.segments.map((s) => (
          <Link key={s.key} role="tab" aria-selected={data.active?.key === s.key} title={s.description} href={link({ segment: s.key, page: undefined })} className={cn("h-8 rounded-full px-3 text-[13px] leading-8 transition-colors", data.active?.key === s.key ? "bg-fg text-bg" : "bg-surface text-fg-2 shadow-[inset_0_0_0_1px_var(--line-strong)] hover:text-fg")}>
            {s.name}
          </Link>
        ))}
      </div>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
          <form action="/app/customers" className="flex items-center gap-2">
            {sp.segment && <input type="hidden" name="segment" value={sp.segment} />}
            <Input name="q" defaultValue={sp.q} placeholder="Name, phone or email" aria-label="Search customers" className="h-8 w-[260px] text-[13px]" />
            <Button size="sm" type="submit">Search</Button>
          </form>
          <span className="tnum text-[13px] text-fg-2">{formatNumber(data.total)} {data.total === 1 ? "guest" : "guests"}{data.active ? ` in ${data.active.name}` : ""}</span>
        </div>
        {data.rows.length === 0 ? (
          <EmptyState icon={<Users />} title={sp.q ? "No guest matches that search" : "No guests here yet"}>
            Guests appear when they join rewards on the portal, book a table, or are added at the till.
          </EmptyState>
        ) : (
          <Table>
            <thead>
              <tr><th>Guest</th><th>Phone</th><th className="text-right">Visits</th><th>Last visit</th><th className="text-right">Verified spend</th><th className="text-right">Points</th><th>Offers</th></tr>
            </thead>
            <tbody>
              {data.rows.map(({ c: g, balance, marketing }) => (
                <tr key={g.id}>
                  <td><Link href={`/app/customers/${g.id}`} className="font-medium hover:underline">{g.name ?? "Unnamed guest"}</Link></td>
                  <td className="font-mono text-[12px] text-fg-2">{g.phone}</td>
                  <td className="tnum text-right">{g.visitCount}</td>
                  <td className="text-fg-2">{g.lastVisitAt ? formatDate(g.lastVisitAt, tz) : "—"}</td>
                  <td className="tnum text-right">{g.verifiedSpendMinor ? formatMoney(g.verifiedSpendMinor, ctx.restaurant.currency) : "—"}</td>
                  <td className="tnum text-right">{balance ?? <span className="text-fg-3">Not a member</span>}</td>
                  <td>{marketing ? <span className="text-[12px] text-positive">Opted in</span> : <span className="text-[12px] text-fg-3">No</span>}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        {(page > 1 || data.more) && (
          <div className="flex justify-between border-t border-line px-5 py-3">
            {page > 1 ? <Button asChild size="sm"><Link href={link({ page: String(page - 1) })}>Previous</Link></Button> : <span />}
            {data.more && <Button asChild size="sm"><Link href={link({ page: String(page + 1) })}>Next</Link></Button>}
          </div>
        )}
      </Card>
    </>
  );
}
