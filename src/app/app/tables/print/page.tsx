import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { requireRestaurant } from "@/server/auth/context";
import { schema, withTenant } from "@/server/db";
import { env } from "@/server/env";
import { publicFileUrl } from "@/server/lib/storage";
import { linkUrl, qrSvg } from "@/server/services/links";
import { Button } from "@/components/ui/button";
import { TableCard } from "@/components/table-card";
import { gate } from "../../guard";
import { PrintButton } from "./print-button";

export const metadata: Metadata = { title: "Print table cards" };

/** Print-ready sheet of table cards (A4, two columns). */
export default async function PrintPage({ searchParams }: { searchParams: Promise<{ branch?: string }> }) {
  const ctx = await requireRestaurant();
  const blocked = gate(ctx, ["tables.manage"]);
  if (blocked) return blocked;
  const { branch } = await searchParams;
  const data = await withTenant(ctx.restaurant.id, async (tx) => {
    const rows = await tx
      .select({ table: schema.diningTables, link: schema.portalLinks })
      .from(schema.diningTables)
      .innerJoin(schema.portalLinks, and(eq(schema.portalLinks.tableId, schema.diningTables.id), eq(schema.portalLinks.isActive, true)))
      .where(and(eq(schema.diningTables.isActive, true), branch ? eq(schema.diningTables.branchId, branch) : undefined))
      .orderBy(asc(schema.diningTables.sort), asc(schema.diningTables.label));
    const [portal] = await tx.select().from(schema.portalSettings);
    return { rows, portal };
  });
  const cards = await Promise.all(
    data.rows.map(async (r) => ({ id: r.table.id, label: r.table.label, svg: await qrSvg(linkUrl(env().APP_URL, r.link.code, "qr")) })),
  );
  return (
    <div>
      <div className="no-print mb-6 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-medium">Table cards</h1>
          <p className="text-[13px] text-fg-2">{cards.length} cards. Print at 100% scale on A4; cut along the card edges.</p>
        </div>
        <div className="flex gap-2">
          <Button asChild><Link href="/app/tables">Back</Link></Button>
          <PrintButton />
        </div>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,248px)] justify-center gap-8 print:grid-cols-2 print:gap-6">
        {cards.map((c) => (
          <div key={c.id} className="break-inside-avoid">
            <TableCard
              restaurantName={ctx.restaurant.name}
              brandColor={data.portal?.brandColor ?? "#1e6b52"}
              logoUrl={publicFileUrl(data.portal?.logoFileId)}
              tableLabel={c.label}
              qrSvg={c.svg}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
