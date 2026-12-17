"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { tenantAction } from "@/server/action";
import { schema } from "@/server/db";
import { DomainError } from "@/server/errors";
import { zonedToUtc } from "@/server/lib/time";
import { bool, date, optionalInt, optionalText, optionalUuid, stringArray, text } from "@/lib/fields";
import { OFFER_KINDS } from "@/server/services/offers";
import { audit } from "@/server/services/activity";

const optTime = z.preprocess((v) => (v === "" ? undefined : v), z.string().regex(/^\d{2}:\d{2}$/).optional());

export const saveOffer = tenantAction(
  {
    permission: "offers.manage",
    feature: "offers",
    schema: z
      .object({
        id: optionalUuid,
        title: text(80),
        description: optionalText(300),
        kind: z.enum(Object.keys(OFFER_KINDS) as [string, ...string[]]),
        imageFileId: optionalUuid,
        startDate: date,
        endDate: z.preprocess((v) => (v === "" ? undefined : v), date.optional()),
        days: stringArray,
        dailyStart: optTime,
        dailyEnd: optTime,
        audience: z.enum(["everyone", "members"]),
        branchIds: stringArray,
        terms: optionalText(400),
        perCustomerLimit: optionalInt(1, 1000),
        totalLimit: optionalInt(1, 1_000_000),
        isActive: bool,
      })
      .refine((v) => !v.endDate || v.endDate >= v.startDate, { message: "End date must be after the start", path: ["endDate"] })
      .refine((v) => !!v.dailyStart === !!v.dailyEnd && (!v.dailyStart || v.dailyStart < v.dailyEnd!), { message: "Set both times, with the end after the start", path: ["dailyEnd"] }),
  },
  async ({ id, startDate, endDate, days, ...v }, ctx) => {
    const tz = ctx.restaurant.timezone;
    if (v.imageFileId) {
      const [f] = await ctx.tx.select({ id: schema.files.id }).from(schema.files).where(eq(schema.files.id, v.imageFileId));
      if (!f) throw new DomainError("Upload the image again.");
    }
    const branches = (await ctx.tx.select({ id: schema.branches.id }).from(schema.branches)).map((b) => b.id);
    const values = {
      ...v,
      imageFileId: v.imageFileId ?? null,
      startsAt: zonedToUtc(startDate, "00:00", tz),
      endsAt: endDate ? zonedToUtc(endDate, "23:59", tz) : null,
      daysOfWeek: days.length && days.length < 7 ? days.map(Number).filter((d) => d >= 0 && d <= 6) : null,
      dailyStart: v.dailyStart ?? null,
      dailyEnd: v.dailyEnd ?? null,
      branchIds: v.branchIds.filter((b) => branches.includes(b)).length ? v.branchIds.filter((b) => branches.includes(b)) : null,
    };
    if (id) {
      const r = await ctx.tx.update(schema.offers).set(values).where(eq(schema.offers.id, id)).returning();
      if (!r.length) throw new DomainError("Offer not found.");
    } else {
      await ctx.tx.insert(schema.offers).values({ ...values, restaurantId: ctx.restaurant.id });
    }
    await audit(ctx.tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: id ? "offer.updated" : "offer.created", metadata: { title: v.title } });
  },
);
