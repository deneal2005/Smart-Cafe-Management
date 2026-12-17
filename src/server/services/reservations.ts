import { and, asc, eq, gt, inArray, lt } from "drizzle-orm";
import { schema, type Tx } from "@/server/db";
import { DomainError, pgCode } from "@/server/errors";
import { publicCode } from "@/server/lib/crypto";
import { addDays, localDate, minutesOf, timeOf, weekdayOf, zonedToUtc } from "@/server/lib/time";
import { audit, recordEvent } from "./activity";
import { emitAutomationEvent } from "./automation";
import { countVisit, findOrCreateCustomer } from "./customers";

type Settings = typeof schema.reservationSettings.$inferSelect;
type Status = (typeof schema.reservationStatus.enumValues)[number];

export type TableInfo = { id: string; capacity: number };
export type Hold = { tableId: string; start: Date; end: Date };
export type Slot = { time: string; startsAt: Date; tableId: string | null };

/* ───────────── Pure availability ───────────── */

/** Smallest free table that fits the party for [start, end). */
export function pickTable(tables: TableInfo[], holds: Hold[], party: number, start: Date, end: Date): string | null {
  const fits = tables.filter((t) => t.capacity >= party).sort((a, b) => a.capacity - b.capacity);
  for (const t of fits) {
    const clash = holds.some((h) => h.tableId === t.id && h.start < end && start < h.end);
    if (!clash) return t.id;
  }
  return null;
}

/**
 * Every slot on `date` (restaurant-local) with the table it would get, or null when full.
 * Seatings must finish by closing time. Notice and advance-booking windows are enforced.
 */
export function computeSlots(args: {
  date: string;
  party: number;
  tz: string;
  settings: Pick<Settings, "slotIntervalMin" | "durationMin" | "bufferMin" | "noticeMin" | "advanceDays" | "minParty" | "maxParty">;
  hours: { opens: string; closes: string }[];
  closed: boolean;
  tables: TableInfo[];
  holds: Hold[];
  now: Date;
}): Slot[] {
  const { settings: s } = args;
  if (args.closed || args.party < s.minParty || args.party > s.maxParty) return [];
  const today = localDate(args.now, args.tz);
  if (args.date < today || args.date > addDays(today, s.advanceDays)) return [];
  const earliest = args.now.getTime() + s.noticeMin * 60_000;
  const slots: Slot[] = [];
  for (const window of args.hours) {
    const open = minutesOf(window.opens);
    const lastStart = minutesOf(window.closes) - s.durationMin;
    for (let m = open; m <= lastStart; m += s.slotIntervalMin) {
      const time = timeOf(m);
      const startsAt = zonedToUtc(args.date, time, args.tz);
      if (startsAt.getTime() < earliest) continue;
      const holdEnd = new Date(startsAt.getTime() + (s.durationMin + s.bufferMin) * 60_000);
      slots.push({ time, startsAt, tableId: pickTable(args.tables, args.holds, args.party, startsAt, holdEnd) });
    }
  }
  return slots;
}

export const TRANSITIONS: Record<Status, Status[]> = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["seated", "cancelled", "no_show"],
  seated: ["completed"],
  completed: [],
  cancelled: [],
  no_show: [],
};

/* ───────────── Data access ───────────── */

export async function getSettings(tx: Tx, branchId: string) {
  const [s] = await tx.select().from(schema.reservationSettings).where(eq(schema.reservationSettings.branchId, branchId));
  if (!s) throw new DomainError("Reservations are not set up for this branch.");
  return s;
}

async function loadDay(tx: Tx, branchId: string, date: string, tz: string) {
  const dayStart = zonedToUtc(date, "00:00", tz);
  const dayEnd = zonedToUtc(addDays(date, 1), "06:00", tz);
  // Sequential on purpose: one transaction = one connection, which cannot run queries in parallel.
  const hours = await tx
      .select({ opens: schema.operatingHours.opens, closes: schema.operatingHours.closes })
      .from(schema.operatingHours)
      .where(and(eq(schema.operatingHours.branchId, branchId), eq(schema.operatingHours.weekday, weekdayOf(date))))
      .orderBy(asc(schema.operatingHours.opens));
  const closure = await tx
      .select({ id: schema.closures.id })
      .from(schema.closures)
      .where(and(eq(schema.closures.branchId, branchId), eq(schema.closures.date, date)));
  const tables = await tx
      .select({ id: schema.diningTables.id, capacity: schema.diningTables.capacity })
      .from(schema.diningTables)
      .where(
        and(
          eq(schema.diningTables.branchId, branchId),
          eq(schema.diningTables.isActive, true),
          eq(schema.diningTables.reservable, true),
          eq(schema.diningTables.status, "available"),
        ),
      );
  const holds = await tx
      .select({ tableId: schema.reservationTables.tableId, start: schema.reservationTables.holdStart, end: schema.reservationTables.holdEnd })
      .from(schema.reservationTables)
      .innerJoin(schema.diningTables, eq(schema.diningTables.id, schema.reservationTables.tableId))
      .where(
        and(
          eq(schema.diningTables.branchId, branchId),
          eq(schema.reservationTables.active, true),
          lt(schema.reservationTables.holdStart, dayEnd),
          gt(schema.reservationTables.holdEnd, dayStart),
        ),
      );
  return {
    hours: hours.map((h) => ({ opens: h.opens.slice(0, 5), closes: h.closes.slice(0, 5) })),
    closed: closure.length > 0,
    tables,
    holds,
  };
}

export async function availability(tx: Tx, a: { branchId: string; date: string; party: number; tz: string; now?: Date }) {
  const settings = await getSettings(tx, a.branchId);
  if (!settings.isEnabled) return { settings, slots: [] as Slot[], closed: false };
  const day = await loadDay(tx, a.branchId, a.date, a.tz);
  return {
    settings,
    closed: day.closed || day.hours.length === 0,
    slots: computeSlots({ ...a, now: a.now ?? new Date(), settings, ...day }),
  };
}

/* ───────────── Booking ───────────── */

export type BookingInput = {
  restaurantId: string;
  branchId: string;
  tz: string;
  date: string;
  time: string;
  party: number;
  name: string;
  phone: string;
  seatingPreference?: string | null;
  occasion?: string | null;
  requests?: string | null;
  source: "portal" | "website" | "whatsapp" | "staff" | "assistant";
  actorUserId?: string | null;
  /** Staff may book outside the online rules (e.g. a regular asking for a full slot). */
  staffOverride?: boolean;
  tableId?: string | null;
};

/**
 * Allocates a table inside the transaction. The exclusion constraint on reservation_tables is the
 * final word: if a concurrent booking took the table, the insert fails and the next table is tried.
 */
async function allocate(tx: Tx, restaurantId: string, reservationId: string, candidates: string[], start: Date, end: Date) {
  for (const tableId of candidates) {
    try {
      await tx.transaction(async (sp) => {
        await sp.insert(schema.reservationTables).values({ restaurantId, reservationId, tableId, holdStart: start, holdEnd: end });
      });
      return tableId;
    } catch (err) {
      if (pgCode(err) !== "23P01") throw err; // exclusion_violation → table just got taken
    }
  }
  return null;
}

export async function createReservation(tx: Tx, b: BookingInput) {
  const settings = await getSettings(tx, b.branchId);
  if (!settings.isEnabled && !b.staffOverride) throw new DomainError("This branch is not taking reservations online.");
  if (b.party < settings.minParty || b.party > settings.maxParty) {
    if (!b.staffOverride) throw new DomainError(`Online bookings are for ${settings.minParty}–${settings.maxParty} guests. Call us for larger groups.`);
  }
  const day = await loadDay(tx, b.branchId, b.date, b.tz);
  const startsAt = zonedToUtc(b.date, b.time, b.tz);
  const endsAt = new Date(startsAt.getTime() + settings.durationMin * 60_000);
  const holdEnd = new Date(endsAt.getTime() + settings.bufferMin * 60_000);

  if (!b.staffOverride) {
    const slots = computeSlots({ date: b.date, party: b.party, tz: b.tz, settings, now: new Date(), ...day });
    const slot = slots.find((s) => s.time === b.time);
    if (!slot) throw new DomainError("That time is not bookable. Choose one of the listed times.");
    if (!slot.tableId) throw new DomainError("That time is fully booked. Choose another time.");
  } else if (day.closed) {
    throw new DomainError("The branch is closed on that date.");
  }

  const fitting = day.tables.filter((t) => t.capacity >= b.party).sort((x, y) => x.capacity - y.capacity);
  const candidates = b.tableId ? fitting.filter((t) => t.id === b.tableId).map((t) => t.id) : fitting.map((t) => t.id);
  if (!candidates.length) throw new DomainError("No table at this branch seats that many guests.");

  const customer = await findOrCreateCustomer(tx, {
    restaurantId: b.restaurantId,
    phone: b.phone,
    name: b.name,
    source: "reservation",
  });
  const status: Status = settings.autoConfirm || b.source === "staff" ? "confirmed" : "pending";
  const [reservation] = await tx
    .insert(schema.reservations)
    .values({
      restaurantId: b.restaurantId,
      branchId: b.branchId,
      customerId: customer.id,
      reference: publicCode(6),
      guestName: b.name,
      guestPhone: customer.phone ?? b.phone,
      partySize: b.party,
      startsAt,
      endsAt,
      status,
      source: b.source,
      seatingPreference: b.seatingPreference ?? null,
      occasion: b.occasion ?? null,
      requests: b.requests ?? null,
      createdBy: b.actorUserId ?? null,
    })
    .returning();

  const tableId = await allocate(tx, b.restaurantId, reservation.id, candidates, startsAt, holdEnd);
  if (!tableId) throw new DomainError("That time was just booked by someone else. Choose another time.", "slot_taken");

  await tx.insert(schema.reservationStatusHistory).values({
    restaurantId: b.restaurantId,
    reservationId: reservation.id,
    fromStatus: null,
    toStatus: status,
    actorUserId: b.actorUserId ?? null,
    note: `Created via ${b.source}`,
  });
  await recordEvent(tx, {
    restaurantId: b.restaurantId,
    type: "reservation.created",
    customerId: customer.id,
    branchId: b.branchId,
    source: b.actorUserId ? "staff" : "customer",
    reliability: "self_reported",
    refType: "reservation",
    refId: reservation.id,
    metadata: { party: b.party, startsAt: startsAt.toISOString(), status },
  });
  if (status === "confirmed") {
    await emitAutomationEvent(tx, {
      restaurantId: b.restaurantId,
      trigger: "reservation.confirmed",
      customerId: customer.id,
      eventKey: `reservation:${reservation.id}`,
    });
  }
  return { reservation, tableId };
}

export async function transitionReservation(
  tx: Tx,
  r: { restaurantId: string; reservationId: string; to: Status; actorUserId: string | null; note?: string; tz: string },
) {
  const [res] = await tx.select().from(schema.reservations).where(eq(schema.reservations.id, r.reservationId)).for("update");
  if (!res) throw new DomainError("Reservation not found.");
  if (!TRANSITIONS[res.status].includes(r.to)) {
    throw new DomainError(`A ${res.status.replace("_", " ")} reservation cannot be marked ${r.to.replace("_", " ")}.`);
  }
  await tx
    .update(schema.reservations)
    .set({ status: r.to, updatedAt: new Date(), cancelReason: r.to === "cancelled" ? (r.note ?? null) : res.cancelReason })
    .where(eq(schema.reservations.id, res.id));
  if (r.to === "cancelled" || r.to === "no_show") {
    await tx.update(schema.reservationTables).set({ active: false }).where(eq(schema.reservationTables.reservationId, res.id));
  }
  await tx.insert(schema.reservationStatusHistory).values({
    restaurantId: r.restaurantId,
    reservationId: res.id,
    fromStatus: res.status,
    toStatus: r.to,
    actorUserId: r.actorUserId,
    note: r.note,
  });
  if (r.to === "confirmed" && res.customerId) {
    await emitAutomationEvent(tx, {
      restaurantId: r.restaurantId,
      trigger: "reservation.confirmed",
      customerId: res.customerId,
      eventKey: `reservation:${res.id}`,
    });
  }
  if (r.to === "completed" && res.customerId) {
    const counted = await countVisit(tx, res.customerId, new Date(), r.tz);
    await recordEvent(tx, {
      restaurantId: r.restaurantId,
      type: "visit.verified",
      customerId: res.customerId,
      branchId: res.branchId,
      source: "staff",
      reliability: "verified",
      refType: "reservation",
      refId: res.id,
      metadata: { countedAsNewVisit: counted },
    });
    await emitAutomationEvent(tx, {
      restaurantId: r.restaurantId,
      trigger: "visit.verified",
      customerId: res.customerId,
      eventKey: `reservation:${res.id}`,
    });
  }
  await audit(tx, {
    restaurantId: r.restaurantId,
    actorUserId: r.actorUserId,
    actorLabel: r.actorUserId ? undefined : "guest",
    action: `reservation.${r.to}`,
    targetType: "reservation",
    targetId: res.id,
    metadata: { from: res.status, note: r.note },
  });
  return res;
}

/** Guest self-service cancel. Needs both the reference and the phone used to book. */
export async function guestCancel(tx: Tx, a: { restaurantId: string; reference: string; phone: string; tz: string }) {
  const [res] = await tx
    .select()
    .from(schema.reservations)
    .where(and(eq(schema.reservations.reference, a.reference.toUpperCase()), eq(schema.reservations.guestPhone, a.phone)));
  if (!res) throw new DomainError("No booking matches that reference and phone number.");
  const settings = await getSettings(tx, res.branchId);
  if (res.startsAt.getTime() - Date.now() < settings.cancelCutoffMin * 60_000) {
    throw new DomainError("It is too close to the booking time to cancel online. Please call the restaurant.");
  }
  return transitionReservation(tx, {
    restaurantId: a.restaurantId,
    reservationId: res.id,
    to: "cancelled",
    actorUserId: null,
    note: "Cancelled by guest",
    tz: a.tz,
  });
}

export async function reservationTablesFor(tx: Tx, reservationIds: string[]) {
  if (!reservationIds.length) return [];
  return tx
    .select({ reservationId: schema.reservationTables.reservationId, label: schema.diningTables.label, active: schema.reservationTables.active })
    .from(schema.reservationTables)
    .innerJoin(schema.diningTables, eq(schema.diningTables.id, schema.reservationTables.tableId))
    .where(inArray(schema.reservationTables.reservationId, reservationIds));
}
