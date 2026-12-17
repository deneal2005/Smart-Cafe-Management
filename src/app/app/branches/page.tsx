import type { Metadata } from "next";
import { asc, gte } from "drizzle-orm";
import { MapPin, Phone } from "lucide-react";
import { requireRestaurant } from "@/server/auth/context";
import { schema, withTenant } from "@/server/db";
import { localDate } from "@/server/lib/time";
import { Card, CardHeader, PageHeader, StatusDot } from "@/components/ui/surface";
import { gate } from "../guard";
import { Closures, EditBranchButton, HoursEditor, NewBranchButton, ReservationSettingsForm } from "./client";

export const metadata: Metadata = { title: "Branches & hours" };

export default async function BranchesPage() {
  const ctx = await requireRestaurant();
  const blocked = gate(ctx, ["branches.manage"]);
  if (blocked) return blocked;
  const today = localDate(new Date(), ctx.restaurant.timezone);
  const data = await withTenant(ctx.restaurant.id, async (tx) => ({
    branches: await tx.select().from(schema.branches).orderBy(asc(schema.branches.createdAt)),
    hours: await tx.select().from(schema.operatingHours).orderBy(asc(schema.operatingHours.opens)),
    closures: await tx.select().from(schema.closures).where(gte(schema.closures.date, today)).orderBy(asc(schema.closures.date)),
    settings: await tx.select().from(schema.reservationSettings),
  }));

  return (
    <>
      <PageHeader
        title="Branches & hours"
        description={`Opening hours drive online booking. ${data.branches.length} of ${ctx.entitlements.limits.branches} branches used on your plan.`}
        actions={<NewBranchButton />}
      />
      <div className="flex flex-col gap-8">
        {data.branches.map((b) => {
          const days = [0, 1, 2, 3, 4, 5, 6].map((d) =>
            data.hours.filter((h) => h.branchId === b.id && h.weekday === d).map((h) => ({ opens: h.opens.slice(0, 5), closes: h.closes.slice(0, 5) })),
          );
          const s = data.settings.find((x) => x.branchId === b.id);
          return (
            <section key={b.id} aria-labelledby={`b-${b.id}`} className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 id={`b-${b.id}`} className="text-[18px] font-medium">{b.name}</h2>
                  <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-fg-2">
                    <StatusDot tone={b.isActive ? "positive" : "neutral"} label={b.isActive ? "Open" : "Inactive"} />
                    {b.address && <span className="inline-flex items-center gap-1"><MapPin className="size-3.5 text-fg-3" strokeWidth={1.5} />{b.address}</span>}
                    {b.phone && <span className="inline-flex items-center gap-1"><Phone className="size-3.5 text-fg-3" strokeWidth={1.5} />{b.phone}</span>}
                  </div>
                </div>
                <EditBranchButton branch={b} />
              </div>
              <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
                <Card>
                  <CardHeader title="Opening hours" description={`Local time (${ctx.restaurant.timezone}). Add a second session for split lunch and dinner service.`} />
                  <div className="px-5 py-3"><HoursEditor branchId={b.id} initial={days} /></div>
                </Card>
                <div className="flex flex-col gap-4">
                  <Card>
                    <CardHeader title="Closures" description="Full days with no bookings, such as holidays." />
                    <div className="px-5 py-4"><Closures branchId={b.id} closures={data.closures.filter((c) => c.branchId === b.id)} /></div>
                  </Card>
                </div>
              </div>
              {s && (
                <Card>
                  <CardHeader title="Booking rules" description="Availability is calculated from these rules, the hours above and real table holds." />
                  <div className="px-5 py-5"><ReservationSettingsForm s={s} /></div>
                </Card>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
