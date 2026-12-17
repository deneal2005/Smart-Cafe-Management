"use client";

import { useEffect, useState, useTransition } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CalendarCheck, Clock, Minus, Plus, Users } from "lucide-react";
import { toast } from "sonner";
import { ActionForm, Field, Input, Textarea } from "@/components/ui/form";
import { cn, formatDate, formatTime } from "@/lib/utils";
import { book, cancelBooking, getSlots, lookupBooking } from "../actions";

type Branch = { id: string; name: string; maxParty: number; minParty: number; policy: string | null; autoConfirm: boolean };
type Slot = { time: string; available: boolean };

const dayLabel = (d: string, today: string, tz: string) => {
  if (d === today) return "Today";
  const t = new Date(`${today}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 1);
  if (d === t.toISOString().slice(0, 10)) return "Tomorrow";
  return new Intl.DateTimeFormat("en-IN", { weekday: "short", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`)) + (tz ? "" : "");
};

export function ReserveFlow(p: {
  slug: string;
  restaurantName: string;
  phone: string | null;
  tz: string;
  today: string;
  days: string[];
  branches: Branch[];
  defaultBranchId: string;
  known: { name: string; phone: string };
}) {
  const [branchId, setBranchId] = useState(p.defaultBranchId);
  const branch = p.branches.find((b) => b.id === branchId) ?? p.branches[0];
  const [party, setParty] = useState(Math.max(2, branch.minParty));
  const [date, setDate] = useState(p.today);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [closed, setClosed] = useState(false);
  // The picked time belongs to one branch/date/party query; changing any of them clears it.
  const queryKey = `${branchId}|${date}|${party}`;
  const [picked, setPicked] = useState<{ key: string; time: string } | null>(null);
  const time = picked?.key === queryKey ? picked.time : null;
  const setTime = (t: string) => setPicked({ key: queryKey, time: t });
  const [loading, start] = useTransition();
  const [done, setDone] = useState<{ reference: string; status: string; startsAt: string } | null>(null);
  const [manage, setManage] = useState(false);

  useEffect(() => {
    start(async () => {
      const r = await getSlots(p.slug, { branchId, date, party });
      if (r.ok) {
        setSlots(r.data.slots);
        setClosed(r.data.closed);
      } else {
        setSlots([]);
        toast.error(r.error);
      }
    });
  }, [p.slug, branchId, date, party]);

  if (done) {
    return (
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col items-center px-6 pt-16 text-center">
        <CalendarCheck className="size-10 text-brand" strokeWidth={1.5} />
        <h1 className="mt-4 text-[24px] font-medium" style={{ fontFamily: "var(--display)" }}>
          {done.status === "confirmed" ? "Your table is booked" : "Request received"}
        </h1>
        <p className="mt-2 max-w-[34ch] text-[15px] text-fg-2">
          {formatDate(done.startsAt, p.tz, { weekday: "long", day: "numeric", month: "long" })} at {formatTime(done.startsAt, p.tz)} for {party}.{" "}
          {done.status === "confirmed"
            ? "We look forward to seeing you."
            : `The table is held for you; ${p.restaurantName} will confirm shortly.`}
        </p>
        <p className="mt-6 text-[12px] text-fg-3">Booking reference</p>
        <motion.span initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 380, damping: 20, delay: 0.1 }} className="chit chit-lg mt-1">
          {done.reference}
        </motion.span>
        <p className="mt-4 max-w-[34ch] text-[13px] text-fg-3">Keep the reference to change or cancel. You can cancel online below until the cut-off.</p>
      </motion.div>
    );
  }

  return (
    <div className="px-5 pb-6 pt-8">
      <h1 className="text-[28px] leading-[1.1] tracking-[-0.015em]" style={{ fontFamily: "var(--display)", fontWeight: 500 }}>
        Book a table
      </h1>
      <p className="mt-2 text-[14px] text-fg-2">Times shown are free right now. Your table is held as soon as you book.</p>

      {p.branches.length > 1 && (
        <div className="mt-5 flex flex-wrap gap-2" role="radiogroup" aria-label="Branch">
          {p.branches.map((b) => (
            <button key={b.id} type="button" role="radio" aria-checked={b.id === branchId} onClick={() => setBranchId(b.id)} className={cn("h-10 cursor-pointer rounded-full border px-4 text-[14px]", b.id === branchId ? "border-brand bg-brand text-brand-ink" : "border-line-strong bg-surface")}>
              {b.name}
            </button>
          ))}
        </div>
      )}

      <section className="mt-6 flex items-center justify-between rounded-[16px] border border-line bg-surface px-4 py-3" aria-label="Guests">
        <span className="flex items-center gap-2 text-[15px]"><Users className="size-5 text-brand" strokeWidth={1.5} aria-hidden />Guests</span>
        <span className="flex items-center gap-3">
          <button type="button" aria-label="Fewer guests" disabled={party <= branch.minParty} onClick={() => setParty((n) => n - 1)} className="grid size-10 cursor-pointer place-items-center rounded-full border border-line-strong disabled:opacity-40"><Minus className="size-4" strokeWidth={1.5} /></button>
          <span className="tnum w-6 text-center text-[18px] font-medium" aria-live="polite">{party}</span>
          <button type="button" aria-label="More guests" disabled={party >= branch.maxParty} onClick={() => setParty((n) => n + 1)} className="grid size-10 cursor-pointer place-items-center rounded-full border border-line-strong disabled:opacity-40"><Plus className="size-4" strokeWidth={1.5} /></button>
        </span>
      </section>
      {party >= branch.maxParty && <p className="mt-2 text-[12px] text-fg-3">For more than {branch.maxParty} guests {p.phone ? `call ${p.phone}` : "please call us"}.</p>}

      <section className="mt-5" aria-label="Date">
        <ul className="-mx-5 flex snap-x gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none]">
          {p.days.map((d) => (
            <li key={d} className="snap-start">
              <button type="button" onClick={() => setDate(d)} aria-pressed={d === date} className={cn("flex h-[64px] w-[58px] cursor-pointer flex-col items-center justify-center rounded-[14px] border transition-colors", d === date ? "border-brand bg-brand text-brand-ink" : "border-line bg-surface")}>
                <span className="text-[11px] opacity-80">{dayLabel(d, p.today, p.tz)}</span>
                <span className="tnum text-[18px] font-medium leading-6">{Number(d.slice(8))}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-5" aria-label="Time" aria-busy={loading}>
        <h2 className="flex items-center gap-2 text-[15px] font-medium"><Clock className="size-4 text-brand" strokeWidth={1.5} aria-hidden />Time</h2>
        <div className="mt-2 min-h-[96px]">
          {slots === null || loading ? (
            <div className="grid grid-cols-4 gap-2">{Array.from({ length: 8 }, (_, i) => <span key={i} className="h-11 animate-pulse rounded-[12px] bg-raised" />)}</div>
          ) : closed || slots.length === 0 ? (
            <p className="rounded-[14px] bg-raised px-4 py-4 text-[14px] text-fg-2">{closed ? "Closed on this day." : "No online times left on this day. Try another date."}</p>
          ) : (
            <motion.div layout className="grid grid-cols-4 gap-2">
              {slots.map((s) => (
                <button
                  key={s.time}
                  type="button"
                  disabled={!s.available}
                  aria-pressed={time === s.time}
                  onClick={() => setTime(s.time)}
                  className={cn("tnum h-11 cursor-pointer rounded-[12px] border text-[14px] transition-colors", time === s.time ? "border-brand bg-brand text-brand-ink" : "border-line bg-surface", !s.available && "cursor-default border-transparent bg-raised text-fg-3 line-through")}
                >
                  {s.time}
                </button>
              ))}
            </motion.div>
          )}
        </div>
      </section>

      <AnimatePresence>
        {time && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.3 }}>
            <ActionForm
              action={((i: unknown) => book(p.slug, i)) as never}
              extra={{ branchId, date, time, party }}
              onSuccess={(d) => setDone(d as { reference: string; status: string; startsAt: string })}
              className="mt-6 flex flex-col gap-4 rounded-[20px] border border-line bg-surface p-5"
            >
              <p className="text-[15px] font-medium">{dayLabel(date, p.today, p.tz)}, {formatDate(`${date}T12:00:00Z`, "UTC", { day: "numeric", month: "short" })} at {time} · {party} guests</p>
              <Field name="name" label="Name">{(f) => <Input {...f} name="name" defaultValue={p.known.name} autoComplete="name" className="h-11 text-[16px]" required />}</Field>
              <Field name="phone" label="Mobile number">{(f) => <Input {...f} name="phone" defaultValue={p.known.phone} type="tel" inputMode="tel" autoComplete="tel" className="h-11 text-[16px]" required />}</Field>
              <div className="grid grid-cols-2 gap-3">
                <Field name="seatingPreference" label="Seating" optional>{(f) => <Input {...f} name="seatingPreference" placeholder="Window, outdoor" className="h-11" />}</Field>
                <Field name="occasion" label="Occasion" optional>{(f) => <Input {...f} name="occasion" placeholder="Birthday" className="h-11" />}</Field>
              </div>
              <Field name="requests" label="Anything we should know" optional>{(f) => <Textarea {...f} name="requests" rows={2} />}</Field>
              <label className="flex items-start gap-3 text-[14px] leading-5">
                <input type="checkbox" name="updates" className="mt-0.5 size-[18px] shrink-0 accent-[var(--brand)]" />
                Send booking updates to me on WhatsApp
              </label>
              {branch.policy && <p className="text-[12px] leading-4 text-fg-3">{branch.policy}</p>}
              <BookButton autoConfirm={branch.autoConfirm} />
            </ActionForm>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="mt-8 border-t border-line pt-5">
        <button type="button" onClick={() => setManage((v) => !v)} className="cursor-pointer text-[14px] text-fg-2 underline underline-offset-4">
          {manage ? "Hide" : "Change or cancel a booking"}
        </button>
        {manage && <ManageBooking slug={p.slug} tz={p.tz} phone={p.phone} />}
      </div>
    </div>
  );
}

function BookButton({ autoConfirm }: { autoConfirm: boolean }) {
  return (
    <button type="submit" className="h-12 w-full cursor-pointer rounded-[14px] bg-brand text-[15px] font-medium text-brand-ink transition-[transform] active:scale-[0.98]">
      {autoConfirm ? "Book table" : "Request table"}
    </button>
  );
}

function ManageBooking({ slug, tz, phone: restaurantPhone }: { slug: string; tz: string; phone: string | null }) {
  const [ref, setRef] = useState("");
  const [phone, setPhone] = useState("");
  const [found, setFound] = useState<{ reference: string; status: string; startsAt: string; party: number } | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="mt-4 flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        <Input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Reference" aria-label="Booking reference" className="h-11 font-mono uppercase" />
        <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Mobile" type="tel" aria-label="Mobile used to book" className="h-11" />
      </div>
      <button
        type="button"
        disabled={pending || !ref || !phone}
        onClick={() => start(async () => { const r = await lookupBooking(slug, ref, phone); if (r.ok) setFound(r.data); else toast.error(r.error); })}
        className="h-11 cursor-pointer rounded-[12px] border border-line-strong text-[14px] disabled:opacity-50"
      >
        Find booking
      </button>
      {found && (
        <div className="rounded-[14px] border border-line bg-surface p-4 text-[14px]">
          <p><span className="chit mr-2">{found.reference}</span>{formatDate(found.startsAt, tz, { weekday: "short", day: "numeric", month: "short" })} {formatTime(found.startsAt, tz)} · {found.party} guests</p>
          <p className="mt-1 text-fg-2">Status: {found.status.replace("_", " ")}</p>
          {["pending", "confirmed"].includes(found.status) && (
            <button
              type="button"
              disabled={pending}
              onClick={() => start(async () => { const r = await cancelBooking(slug, ref, phone); if (r.ok) { toast.success("Booking cancelled"); setFound({ ...found, status: "cancelled" }); } else toast.error(r.error); })}
              className="mt-3 h-10 cursor-pointer rounded-[10px] px-3 text-[14px] text-negative hover:bg-negative-soft"
            >
              Cancel booking
            </button>
          )}
          {restaurantPhone && <p className="mt-2 text-[12px] text-fg-3">To change the time, cancel and book again, or call {restaurantPhone}.</p>}
        </div>
      )}
    </div>
  );
}
