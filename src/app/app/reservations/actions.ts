"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { tenantAction } from "@/server/action";
import { assertBranch } from "@/server/auth/context";
import { schema } from "@/server/db";
import { DomainError } from "@/server/errors";
import { bool, date, int, optionalText, optionalUuid, text, time, uuid } from "@/lib/fields";
import { availability, createReservation, transitionReservation } from "@/server/services/reservations";

export const staffSlots = tenantAction(
  { permission: "reservations.manage", feature: "reservations", schema: z.object({ branchId: uuid, date, party: int(1, 50) }) },
  async (q, ctx) => {
    const r = await availability(ctx.tx, { ...q, tz: ctx.restaurant.timezone });
    return { closed: r.closed, slots: r.slots.map((s) => ({ time: s.time, available: !!s.tableId })) };
  },
);

export const staffBook = tenantAction(
  {
    permission: "reservations.manage",
    feature: "reservations",
    schema: z.object({
      branchId: uuid,
      date,
      time,
      party: int(1, 50),
      name: text(80),
      phone: text(20),
      seatingPreference: optionalText(40),
      occasion: optionalText(60),
      requests: optionalText(500),
      override: bool,
      tableId: optionalUuid,
    }),
  },
  async (b, ctx) => {
    assertBranch(ctx, b.branchId);
    const { reservation, tableId } = await createReservation(ctx.tx, {
      ...b,
      restaurantId: ctx.restaurant.id,
      tz: ctx.restaurant.timezone,
      source: "staff",
      actorUserId: ctx.user.id,
      staffOverride: b.override,
      tableId: b.tableId ?? null,
    });
    const [t] = await ctx.tx.select({ label: schema.diningTables.label }).from(schema.diningTables).where(eq(schema.diningTables.id, tableId));
    return { reference: reservation.reference, table: t?.label };
  },
);

export const moveReservation = tenantAction(
  {
    permission: "reservations.manage",
    schema: z.object({
      id: uuid,
      to: z.enum(["confirmed", "seated", "completed", "cancelled", "no_show"]),
      note: optionalText(200),
    }),
  },
  async ({ id, to, note }, ctx) => {
    await transitionReservation(ctx.tx, { restaurantId: ctx.restaurant.id, reservationId: id, to, actorUserId: ctx.user.id, note: note ?? undefined, tz: ctx.restaurant.timezone });
  },
);

export const saveInternalNote = tenantAction(
  { permission: "reservations.manage", schema: z.object({ id: uuid, internalNotes: optionalText(500) }) },
  async ({ id, internalNotes }, ctx) => {
    const r = await ctx.tx.update(schema.reservations).set({ internalNotes, updatedAt: new Date() }).where(eq(schema.reservations.id, id)).returning();
    if (!r.length) throw new DomainError("Reservation not found.");
  },
);
