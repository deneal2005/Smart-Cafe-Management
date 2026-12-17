import { schema } from "@/server/db";
import { localTime, zonedParts } from "@/server/lib/time";

type Offer = typeof schema.offers.$inferSelect;

/** Whether a guest should see an offer right now, by schedule, branch and audience. */
export function isOfferLive(o: Offer, ctx: { now: Date; tz: string; branchId?: string | null; isMember: boolean }) {
  if (!o.isActive) return false;
  if (o.startsAt > ctx.now) return false;
  if (o.endsAt && o.endsAt <= ctx.now) return false;
  if (o.audience === "members" && !ctx.isMember) return false;
  if (o.branchIds?.length && ctx.branchId && !o.branchIds.includes(ctx.branchId)) return false;
  if (o.daysOfWeek?.length && !o.daysOfWeek.includes(zonedParts(ctx.now, ctx.tz).weekday)) return false;
  if (o.dailyStart && o.dailyEnd) {
    const t = localTime(ctx.now, ctx.tz);
    if (t < o.dailyStart.slice(0, 5) || t >= o.dailyEnd.slice(0, 5)) return false;
  }
  return true;
}

export const OFFER_KINDS = {
  special: "Today's special",
  weekend: "Weekend offer",
  seasonal: "Seasonal",
  happy_hour: "Happy hour",
  birthday: "Birthday",
  limited: "Limited time",
  launch: "New on the menu",
  member: "Members only",
} as const;
