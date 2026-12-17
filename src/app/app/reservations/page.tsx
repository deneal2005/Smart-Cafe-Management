import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, eq, gte, lt, sql } from "drizzle-orm";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { requireRestaurant } from "@/server/auth/context";
import { schema, withTenant } from "@/server/db";
import { addDays, localDate, zonedToUtc } from "@/server/lib/time";
import { reservationTablesFor } from "@/server/services/reservations";
import { Badge, Card, Chit, EmptyState, PageHeader, type Tone } from "@/components/ui/surface";
import { Button } from "@/components/ui/button";
import { cn, formatTime, titleCase } from "@/lib/utils";
import { gate } from "../guard";
import { isUuid } from "../range";
import { NewReservation, NoteEditor, StatusActions } from "./client";
import { DateJump } from "./date-jump";

export const metadata: Metadata = { title: "Reservations" };
const TONE: Record<string, Tone> = { pending: "warning", confirmed: "accent", seated: "positive", completed: "neutral", cancelled: "neutral", no_show: "negative" };

export default async function ReservationsPage({ searchParams }: { searchParams: Promise<{ date?: string; branch?: string }> }) {
  const ctx = await requireRestaurant();
  const blocked = gate(ctx, ["reservations.view"], "reservations");
  if (blocked) return blocked;
  const sp = await searchParams;
  const tz = ctx.restaurant.timezone;
  const today = localDate(new Date(), tz);
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : today;
  const from = zonedToUtc(date, "00:00", tz);
  const to = zonedToUtc(addDays(date, 1), "00:00", tz);

  const data = await withTenant(ctx.restaurant.id, async (tx) => {
    const branches = await tx.select({ id: schema.branches.id, name: schema.branches.name }).from(schema.branches).where(eq(schema.branches.isActive, true)).orderBy(asc(schema.branches.createdAt));
    const branchId = isUuid(sp.branch) && branches.some((b) => b.id === sp.branch) ? sp.branch : null;
    const rows = await tx
      .select({ r: schema.reservations, visits: schema.customers.visitCount })
      .from(schema.reservations)
      .leftJoin(schema.customers, eq(schema.customers.id, schema.reservations.customerId))
      .where(and(gte(schema.reservations.startsAt, from), lt(schema.reservations.startsAt, to), branchId ? eq(schema.reservations.branchId, branchId) : undefined))
      .orderBy(asc(schema.reservations.startsAt));
    const tables = await tx.select({ id: schema.diningTables.id, label: schema.diningTables.label, branchId: schema.diningTables.branchId, capacity: schema.diningTables.capacity }).from(schema.diningTables).where(eq(schema.diningTables.isActive, true));
    const holds = await reservationTablesFor(tx, rows.map((x) => x.r.id));
    const [{ pending }] = await tx.select({ pending: sql<number>`count(*)::int` }).from(schema.reservations).where(and(eq(schema.reservations.status, "pending"), gte(schema.reservations.startsAt, new Date())));
    // When the chosen day is empty, point staff at the next day that has bookings.
    const [next] = rows.length
      ? []
      : await tx
          .select({ startsAt: schema.reservations.startsAt })
          .from(schema.reservations)
          .where(and(gte(schema.reservations.startsAt, to), sql`${schema.reservations.status} not in ('cancelled','no_show')`, branchId ? eq(schema.reservations.branchId, branchId) : undefined))
          .orderBy(asc(schema.reservations.startsAt))
          .limit(1);
    return { branches, branchId, rows, tables, holds, pending, nextDate: next ? localDate(next.startsAt, tz) : null };
  });

  const covers = data.rows.filter((x) => !["cancelled", "no_show"].includes(x.r.status)).reduce((n, x) => n + x.r.partySize, 0);
  const label = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
  const nav = (d: string) => `/app/reservations?date=${d}${data.branchId ? `&branch=${data.branchId}` : ""}`;

  return (
    <>
      <PageHeader
        title="Reservations"
        description={data.pending ? `${data.pending} upcoming ${data.pending === 1 ? "booking is" : "bookings are"} waiting for confirmation. Their tables are already held.` : "Bookings from the portal, WhatsApp and staff. Tables are allocated when a booking is made."}
        actions={ctx.can("reservations.manage") && data.branches[0] && <NewReservation branches={data.branches} tables={data.tables} defaultDate={date} defaultBranchId={data.branchId ?? data.branches[0].id} />}
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button asChild size="sm" variant="ghost"><Link href={nav(addDays(date, -1))} aria-label="Previous day"><ChevronLeft className="size-4" strokeWidth={1.5} /></Link></Button>
          <DateJump date={date} branchId={data.branchId} />
          <Button asChild size="sm" variant="ghost"><Link href={nav(addDays(date, 1))} aria-label="Next day"><ChevronRight className="size-4" strokeWidth={1.5} /></Link></Button>
          {date !== today && <Button asChild size="sm"><Link href={nav(today)}>Today</Link></Button>}
        </div>
        {data.branches.length > 1 && (
          <div className="flex gap-1">
            {[{ id: "", name: "All branches" }, ...data.branches].map((b) => (
              <Link key={b.id} href={`/app/reservations?date=${date}${b.id ? `&branch=${b.id}` : ""}`} className={cn("h-8 rounded-[8px] px-3 text-[13px] leading-8", (data.branchId ?? "") === b.id ? "bg-surface shadow-[inset_0_0_0_1px_var(--line)]" : "text-fg-2 hover:bg-raised")}>
                {b.name}
              </Link>
            ))}
          </div>
        )}
      </div>
      <Card>
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 className="text-[15px] font-medium">{label}</h2>
          <span className="tnum font-mono text-[12px] text-fg-3">{data.rows.length} bookings · {covers} covers</span>
        </div>
        {data.rows.length === 0 ? (
          <EmptyState
            icon={<CalendarDays />}
            title="No bookings on this day"
            action={
              data.nextDate && (
                <Button asChild size="sm">
                  <Link href={nav(data.nextDate)}>
                    Next booking: {new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${data.nextDate}T00:00:00Z`))}
                    <ChevronRight className="size-4" strokeWidth={1.5} aria-hidden />
                  </Link>
                </Button>
              )
            }
          >
            New bookings from the portal appear here as soon as they are made.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {data.rows.map(({ r, visits }) => {
              const tables = data.holds.filter((h) => h.reservationId === r.id);
              const inactive = ["cancelled", "no_show", "completed"].includes(r.status);
              return (
                <li key={r.id} className={cn("grid grid-cols-[52px_1fr] items-start gap-x-3 gap-y-2 px-4 py-3 sm:grid-cols-[64px_1fr_auto] sm:gap-4 sm:px-5", inactive && "opacity-60")}>
                  <span className="tnum pt-0.5 font-mono text-[15px]">{formatTime(r.startsAt, tz)}</span>
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-[14px]">
                      {r.customerId ? <Link href={`/app/customers/${r.customerId}`} className="font-medium hover:underline">{r.guestName}</Link> : <span className="font-medium">{r.guestName}</span>}
                      <span className="text-fg-2">{r.partySize} guests</span>
                      <Badge tone={TONE[r.status]}>{titleCase(r.status)}</Badge>
                      {visits && visits > 1 ? <span className="text-[12px] text-accent-ink">{visits} visits</span> : null}
                    </p>
                    <p className="mt-0.5 text-[12px] text-fg-3">
                      <Chit className="mr-1.5">{r.reference}</Chit>
                      {tables.map((t) => `Table ${t.label}${t.active ? "" : " (released)"}`).join(", ") || "No table"} · {titleCase(r.source)} · {r.guestPhone}
                    </p>
                    {(r.occasion || r.seatingPreference || r.requests) && (
                      <p className="mt-1 text-[13px] text-fg-2">{[r.occasion, r.seatingPreference, r.requests].filter(Boolean).join(" · ")}</p>
                    )}
                    {r.internalNotes && <p className="mt-1 rounded-[6px] bg-warning-soft px-2 py-1 text-[12px] text-warning">{r.internalNotes}</p>}
                    {ctx.can("reservations.manage") && <NoteEditor id={r.id} value={r.internalNotes} />}
                  </div>
                  {ctx.can("reservations.manage") && (
                    // Below the details on phones so the guest line keeps its width; to the right from sm up.
                    <div className="col-start-2 sm:col-start-3 sm:row-start-1">
                      <StatusActions id={r.id} status={r.status} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
