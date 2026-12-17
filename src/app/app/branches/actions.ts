"use server";

import { and, count, eq } from "drizzle-orm";
import { z } from "zod";
import { tenantAction } from "@/server/action";
import { schema } from "@/server/db";
import { DomainError } from "@/server/errors";
import { bool, date, int, optionalText, text, time, url, uuid } from "@/lib/fields";
import { audit } from "@/server/services/activity";
import { createLink } from "@/server/services/links";

const branchFields = {
  name: text(80),
  address: optionalText(300),
  phone: optionalText(30),
  mapsUrl: url,
};

export const createBranch = tenantAction({ permission: "branches.manage", schema: z.object(branchFields) }, async (input, ctx) => {
  const [{ n }] = await ctx.tx.select({ n: count() }).from(schema.branches);
  if (n >= ctx.entitlements.limits.branches) {
    throw new DomainError(`Your plan allows ${ctx.entitlements.limits.branches} ${ctx.entitlements.limits.branches === 1 ? "branch" : "branches"}. Upgrade to add more.`);
  }
  const restaurantId = ctx.restaurant.id;
  const [branch] = await ctx.tx.insert(schema.branches).values({ restaurantId, ...input, mapsUrl: input.mapsUrl ?? null }).returning();
  await ctx.tx.insert(schema.reservationSettings).values({ restaurantId, branchId: branch.id });
  await ctx.tx.insert(schema.operatingHours).values(
    [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ restaurantId, branchId: branch.id, weekday, opens: "11:00", closes: "23:00" })),
  );
  await createLink(ctx.tx, { restaurantId, scope: "branch", branchId: branch.id, label: branch.name });
  await audit(ctx.tx, { restaurantId, actorUserId: ctx.user.id, action: "branch.created", targetType: "branch", targetId: branch.id });
  return { id: branch.id };
});

export const updateBranch = tenantAction(
  { permission: "branches.manage", schema: z.object({ id: uuid, ...branchFields, isActive: bool }) },
  async ({ id, ...input }, ctx) => {
    const res = await ctx.tx
      .update(schema.branches)
      .set({ ...input, mapsUrl: input.mapsUrl ?? null })
      .where(eq(schema.branches.id, id))
      .returning({ id: schema.branches.id });
    if (!res.length) throw new DomainError("Branch not found.");
    await audit(ctx.tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: "branch.updated", targetType: "branch", targetId: id });
  },
);

const windowSchema = z.object({ opens: time, closes: time }).refine((w) => w.opens < w.closes, { message: "Closing must be after opening" });

export const saveHours = tenantAction(
  {
    permission: "branches.manage",
    schema: z.object({ branchId: uuid, days: z.array(z.object({ weekday: z.number().int().min(0).max(6), windows: z.array(windowSchema).max(3) })).length(7) }),
  },
  async ({ branchId, days }, ctx) => {
    const [b] = await ctx.tx.select({ id: schema.branches.id }).from(schema.branches).where(eq(schema.branches.id, branchId));
    if (!b) throw new DomainError("Branch not found.");
    for (const d of days) {
      const sorted = [...d.windows].sort((a, b) => a.opens.localeCompare(b.opens));
      for (let i = 1; i < sorted.length; i++) {
        if (sorted[i].opens < sorted[i - 1].closes) throw new DomainError("Opening hours on the same day must not overlap.");
      }
    }
    await ctx.tx.delete(schema.operatingHours).where(eq(schema.operatingHours.branchId, branchId));
    const rows = days.flatMap((d) => d.windows.map((w) => ({ restaurantId: ctx.restaurant.id, branchId, weekday: d.weekday, opens: w.opens, closes: w.closes })));
    if (rows.length) await ctx.tx.insert(schema.operatingHours).values(rows);
    await audit(ctx.tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: "branch.hours_updated", targetType: "branch", targetId: branchId });
  },
);

export const addClosure = tenantAction(
  { permission: "branches.manage", schema: z.object({ branchId: uuid, date, reason: optionalText(120) }) },
  async (input, ctx) => {
    await ctx.tx.insert(schema.closures).values({ restaurantId: ctx.restaurant.id, ...input }).onConflictDoNothing();
  },
);

export const removeClosure = tenantAction({ permission: "branches.manage", schema: z.object({ id: uuid }) }, async ({ id }, ctx) => {
  await ctx.tx.delete(schema.closures).where(eq(schema.closures.id, id));
});

export const saveReservationSettings = tenantAction(
  {
    permission: "branches.manage",
    schema: z
      .object({
        branchId: uuid,
        isEnabled: bool,
        autoConfirm: bool,
        slotIntervalMin: z.coerce.number().refine((v) => [15, 30, 60].includes(v), "Choose 15, 30 or 60"),
        durationMin: int(30, 360),
        bufferMin: int(0, 120),
        minParty: int(1, 50),
        maxParty: int(1, 50),
        advanceDays: int(1, 365),
        noticeMin: int(0, 2880),
        cancelCutoffMin: int(0, 2880),
        policy: optionalText(600),
      })
      .refine((v) => v.minParty <= v.maxParty, { message: "Minimum party must not exceed maximum", path: ["maxParty"] }),
  },
  async ({ branchId, ...values }, ctx) => {
    const res = await ctx.tx
      .update(schema.reservationSettings)
      .set(values)
      .where(and(eq(schema.reservationSettings.branchId, branchId)))
      .returning();
    if (!res.length) throw new DomainError("Branch not found.");
    await audit(ctx.tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: "reservations.settings_updated", targetType: "branch", targetId: branchId });
  },
);
