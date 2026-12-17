import type { Metadata } from "next";
import { inArray } from "drizzle-orm";
import { schema, withTenant } from "@/server/db";
import { addDays, localDate } from "@/server/lib/time";
import { loadCustomer, loadPortal, loadTableContext } from "@/server/portal";
import { ReserveFlow } from "./reserve-flow";

export const metadata: Metadata = { title: "Book a table" };

export default async function ReservePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const portal = (await loadPortal(slug))!;
  const [table, me] = await Promise.all([loadTableContext(slug, portal.restaurant.id), loadCustomer(slug, portal.restaurant.id)]);
  const settings = await withTenant(portal.restaurant.id, (tx) =>
    tx.select().from(schema.reservationSettings).where(inArray(schema.reservationSettings.branchId, portal.branches.map((b) => b.id).concat("00000000-0000-0000-0000-000000000000"))),
  );
  const branches = portal.branches
    .map((b) => ({ id: b.id, name: b.name, settings: settings.find((s) => s.branchId === b.id) }))
    .filter((b) => b.settings?.isEnabled);
  if (!branches.length) {
    return (
      <div className="px-6 py-16 text-center">
        <p className="text-[16px] font-medium">Online booking is not open</p>
        <p className="mt-1 text-[14px] text-fg-2">{portal.restaurant.phone ? `Call ${portal.restaurant.phone} to reserve.` : "Please ask the staff."}</p>
      </div>
    );
  }
  const today = localDate(new Date(), portal.restaurant.timezone);
  const maxAdvance = Math.max(...branches.map((b) => b.settings!.advanceDays));
  return (
    <ReserveFlow
      slug={slug}
      restaurantName={portal.restaurant.name}
      phone={portal.restaurant.phone}
      tz={portal.restaurant.timezone}
      today={today}
      days={Array.from({ length: Math.min(maxAdvance, 60) + 1 }, (_, i) => addDays(today, i))}
      branches={branches.map((b) => ({ id: b.id, name: b.name, maxParty: b.settings!.maxParty, minParty: b.settings!.minParty, policy: b.settings!.policy, autoConfirm: b.settings!.autoConfirm }))}
      defaultBranchId={table?.branchId ?? branches[0].id}
      known={{ name: me?.customer.name ?? "", phone: me?.customer.phone ?? "" }}
    />
  );
}
