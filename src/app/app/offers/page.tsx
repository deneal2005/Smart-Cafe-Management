import type { Metadata } from "next";
import { asc, desc } from "drizzle-orm";
import { Plus, Tag } from "lucide-react";
import { requireRestaurant } from "@/server/auth/context";
import { schema, withTenant } from "@/server/db";
import { localDate, localTime } from "@/server/lib/time";
import { publicFileUrl } from "@/server/lib/storage";
import { isOfferLive, OFFER_KINDS } from "@/server/services/offers";
import { Button } from "@/components/ui/button";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/surface";
import { formatDate } from "@/lib/utils";
import { gate } from "../guard";
import { OfferDialog } from "./client";

export const metadata: Metadata = { title: "Offers" };
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default async function OffersPage() {
  const ctx = await requireRestaurant();
  const blocked = gate(ctx, ["offers.manage"], "offers");
  if (blocked) return blocked;
  const tz = ctx.restaurant.timezone;
  const data = await withTenant(ctx.restaurant.id, async (tx) => ({
    offers: await tx.select().from(schema.offers).orderBy(desc(schema.offers.isActive), asc(schema.offers.sort), desc(schema.offers.startsAt)),
    branches: await tx.select({ id: schema.branches.id, name: schema.branches.name }).from(schema.branches),
  }));
  const now = new Date();
  const today = localDate(now, tz);
  const trigger = <Button variant="primary"><Plus className="size-4" strokeWidth={1.5} />New offer</Button>;
  return (
    <>
      <PageHeader title="Offers" description="Shown on the portal home page while their schedule, branch and audience match. Members-only offers appear after a guest joins rewards." actions={<OfferDialog kinds={OFFER_KINDS} branches={data.branches} trigger={trigger} today={today} />} />
      {data.offers.length === 0 ? (
        <Card><EmptyState icon={<Tag />} title="No offers yet" action={<OfferDialog kinds={OFFER_KINDS} branches={data.branches} trigger={trigger} today={today} />}>Today&apos;s special, happy hour, weekend deals or a new dish launch.</EmptyState></Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.offers.map((o) => {
            const live = isOfferLive(o, { now, tz, isMember: true });
            const ended = o.endsAt && o.endsAt <= now;
            const schedule = [
              o.daysOfWeek?.length ? o.daysOfWeek.map((d) => DAYS[d]).join(", ") : "Every day",
              o.dailyStart && o.dailyEnd ? `${o.dailyStart.slice(0, 5)}–${o.dailyEnd.slice(0, 5)}` : null,
            ].filter(Boolean).join(" · ");
            return (
              <Card key={o.id} className="flex flex-col overflow-hidden">
                {o.imageFileId ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={publicFileUrl(o.imageFileId)!} alt="" className="aspect-[16/7] w-full object-cover" />
                ) : null}
                <div className="flex flex-1 flex-col gap-2 px-5 py-4">
                  <div className="flex items-center gap-2">
                    <span className="text-[12px] text-fg-3">{OFFER_KINDS[o.kind as keyof typeof OFFER_KINDS] ?? o.kind}</span>
                    {live ? <Badge tone="positive">Live now</Badge> : !o.isActive ? <Badge>Off</Badge> : ended ? <Badge>Ended</Badge> : o.startsAt > now ? <Badge tone="accent">Scheduled</Badge> : <Badge>Outside hours</Badge>}
                    {o.audience === "members" && <Badge tone="accent">Members</Badge>}
                  </div>
                  <p className="text-[15px] font-medium leading-5">{o.title}</p>
                  {o.description && <p className="text-[13px] text-fg-2">{o.description}</p>}
                  <p className="mt-auto pt-2 font-mono text-[11px] text-fg-3">
                    {formatDate(o.startsAt, tz)} → {o.endsAt ? formatDate(o.endsAt, tz) : "no end"} · {schedule}
                    {o.branchIds?.length ? ` · ${o.branchIds.length} branch` : ""}
                  </p>
                </div>
                <div className="border-t border-line px-3 py-2">
                  <OfferDialog
                    kinds={OFFER_KINDS}
                    branches={data.branches}
                    today={today}
                    trigger={<Button size="sm" variant="ghost">Edit</Button>}
                    offer={{
                      id: o.id, title: o.title, description: o.description, kind: o.kind, imageFileId: o.imageFileId,
                      startDate: localDate(o.startsAt, tz), endDate: o.endsAt ? localDate(o.endsAt, tz) : "",
                      days: o.daysOfWeek ?? [], dailyStart: o.dailyStart?.slice(0, 5) ?? "", dailyEnd: o.dailyEnd?.slice(0, 5) ?? "",
                      audience: o.audience, branchIds: o.branchIds ?? [], terms: o.terms, perCustomerLimit: o.perCustomerLimit, totalLimit: o.totalLimit, isActive: o.isActive,
                    }}
                  />
                </div>
              </Card>
            );
          })}
        </div>
      )}
      <p className="mt-4 text-[12px] text-fg-3">Local time now: {localTime(now, tz)}. Usage limits are applied when staff record an offer redemption at the till.</p>
    </>
  );
}
