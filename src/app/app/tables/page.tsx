import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, eq, gte, sql } from "drizzle-orm";
import { Printer, QrCode } from "lucide-react";
import { requireRestaurant } from "@/server/auth/context";
import { schema, withTenant } from "@/server/db";
import { env } from "@/server/env";
import { publicFileUrl } from "@/server/lib/storage";
import { linkUrl } from "@/server/services/links";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, Chit, EmptyState, PageHeader, Table } from "@/components/ui/surface";
import { cn } from "@/lib/utils";
import { gate } from "../guard";
import { CopyButton, EditTableButton, LinkDialog, NewTableButton, type LinkInfo } from "./client";

export const metadata: Metadata = { title: "Tables & QR" };

export default async function TablesPage({ searchParams }: { searchParams: Promise<{ branch?: string }> }) {
  const ctx = await requireRestaurant();
  const blocked = gate(ctx, ["tables.manage"]);
  if (blocked) return blocked;
  const { branch: branchParam } = await searchParams;
  const appUrl = env().APP_URL;

  const data = await withTenant(ctx.restaurant.id, async (tx) => {
    const branches = await tx.select().from(schema.branches).orderBy(asc(schema.branches.createdAt));
    const current = branches.find((b) => b.id === branchParam) ?? branches[0];
    const tables = current
      ? await tx.select().from(schema.diningTables).where(eq(schema.diningTables.branchId, current.id)).orderBy(asc(schema.diningTables.sort), asc(schema.diningTables.label))
      : [];
    const links = await tx.select().from(schema.portalLinks).where(eq(schema.portalLinks.isActive, true));
    const scans = await tx
      .select({ refId: schema.activityEvents.refId, n: sql<number>`count(*)::int` })
      .from(schema.activityEvents)
      .where(and(eq(schema.activityEvents.type, "portal.scan"), gte(schema.activityEvents.occurredAt, sql`now() - interval '30 days'`)))
      .groupBy(schema.activityEvents.refId);
    const [portal] = await tx.select().from(schema.portalSettings);
    return { branches, current, tables, links, scans, portal };
  });

  const scanCount = new Map(data.scans.map((s) => [s.refId, s.n]));
  const info = (l: (typeof data.links)[number]): LinkInfo => ({
    id: l.id,
    code: l.code,
    label: l.label,
    isActive: l.isActive,
    qrUrl: linkUrl(appUrl, l.code, "qr"),
    nfcUrl: linkUrl(appUrl, l.code, "nfc"),
    scans30d: scanCount.get(l.id) ?? 0,
  });
  const brand = { restaurantName: ctx.restaurant.name, brandColor: data.portal?.brandColor ?? "#1e6b52", logoUrl: publicFileUrl(data.portal?.logoFileId) };
  const restaurantLink = data.links.find((l) => l.scope === "restaurant");
  const branchLink = data.links.find((l) => l.scope === "branch" && l.branchId === data.current?.id);

  return (
    <>
      <PageHeader
        title="Tables & QR"
        description="Each table has its own QR code and NFC link. Both open the same portal and tell you which table the guest is at. Menu changes never require new codes."
        actions={
          data.current && (
            <>
              <Button asChild><Link href={`/app/tables/print?branch=${data.current.id}`}><Printer className="size-4" strokeWidth={1.5} />Print cards</Link></Button>
              <NewTableButton branchId={data.current.id} />
            </>
          )
        }
      />

      {data.branches.length > 1 && (
        <div role="tablist" aria-label="Branch" className="mb-5 flex gap-1 overflow-x-auto">
          {data.branches.map((b) => (
            <Link
              key={b.id}
              role="tab"
              aria-selected={b.id === data.current?.id}
              href={`/app/tables?branch=${b.id}`}
              className={cn("h-8 rounded-[8px] px-3 text-[14px] leading-8 transition-colors", b.id === data.current?.id ? "bg-surface text-fg shadow-[inset_0_0_0_1px_var(--line)]" : "text-fg-2 hover:bg-raised")}
            >
              {b.name}
            </Link>
          ))}
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <Card>
          <CardHeader title={`Tables at ${data.current?.name ?? "this branch"}`} description={`${data.tables.length} tables · ${data.tables.reduce((n, t) => n + (t.isActive ? t.capacity : 0), 0)} seats in use`} />
          {data.tables.length === 0 ? (
            <EmptyState icon={<QrCode />} title="No tables yet" action={data.current && <NewTableButton branchId={data.current.id} />}>
              Add your tables to get a QR code and NFC link for each one.
            </EmptyState>
          ) : (
            <Table>
              <thead>
                <tr><th>Table</th><th>Seats</th><th>Area</th><th>Status</th><th>Opens (30 days)</th><th className="text-right">Actions</th></tr>
              </thead>
              <tbody>
                {data.tables.map((t) => {
                  const l = data.links.find((x) => x.tableId === t.id);
                  return (
                    <tr key={t.id} className={cn(!t.isActive && "text-fg-3")}>
                      <td><Chit>{t.label}</Chit></td>
                      <td className="tnum">{t.capacity}</td>
                      <td>{t.zone ?? <span className="text-fg-3">—</span>}</td>
                      <td className="whitespace-nowrap">
                        {!t.isActive ? <Badge>Not in use</Badge> : t.status === "out_of_service" ? <Badge tone="warning">Out of service</Badge> : <Badge tone="positive">In service</Badge>}
                        {!t.reservable && t.isActive && <span className="ml-2 text-[12px] text-fg-3">Walk-in only</span>}
                      </td>
                      <td className="tnum">{l ? (scanCount.get(l.id) ?? 0) : <span className="text-fg-3">No active code</span>}</td>
                      <td>
                        <div className="flex justify-end gap-1">
                          {l && <LinkDialog link={info(l)} {...brand} tableLabel={t.label} />}
                          <EditTableButton table={t} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </Card>

        <div className="flex flex-col gap-4">
          {[
            { l: restaurantLink, title: "Restaurant link", desc: "For your website, Instagram bio, WhatsApp and the front door. No table attached." },
            { l: branchLink, title: `${data.current?.name ?? "Branch"} link`, desc: "For counters, takeaway bags and posters at this branch." },
          ].map(({ l, title, desc }) =>
            l ? (
              <Card key={l.id}>
                <div className="flex flex-col gap-3 px-5 py-4">
                  <div>
                    <p className="text-[15px] font-medium">{title}</p>
                    <p className="mt-1 text-[13px] text-fg-2">{desc}</p>
                  </div>
                  <p className="truncate font-mono text-[12px] text-fg-2">{info(l).qrUrl}</p>
                  <div className="flex flex-wrap gap-1">
                    <LinkDialog link={info(l)} {...brand} tableLabel={null} />
                    <CopyButton value={info(l).qrUrl} label={`Copy ${title}`} />
                  </div>
                </div>
              </Card>
            ) : null,
          )}
        </div>
      </div>
    </>
  );
}
