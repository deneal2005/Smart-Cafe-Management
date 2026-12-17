"use client";

import { useEffect, useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ActionForm, Checkbox, Field, Input, Select, SubmitButton, Textarea, useAction } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import { moveReservation, saveInternalNote, staffBook, staffSlots } from "./actions";

const NEXT: Record<string, { to: "confirmed" | "seated" | "completed" | "cancelled" | "no_show"; label: string; tone?: "danger" }[]> = {
  pending: [{ to: "confirmed", label: "Confirm" }, { to: "cancelled", label: "Decline", tone: "danger" }],
  confirmed: [{ to: "seated", label: "Seat" }, { to: "no_show", label: "No-show", tone: "danger" }, { to: "cancelled", label: "Cancel", tone: "danger" }],
  seated: [{ to: "completed", label: "Complete" }],
};

export function StatusActions({ id, status }: { id: string; status: string }) {
  const { run, pending } = useAction();
  const acts = NEXT[status] ?? [];
  return (
    <div className="flex flex-wrap justify-start gap-1 sm:justify-end">
      {acts.map((a, i) => (
        <Button
          key={a.to}
          size="sm"
          variant={i === 0 ? "primary" : a.tone === "danger" ? "quiet-danger" : "ghost"}
          loading={pending && i === 0}
          disabled={pending}
          onClick={() => run(() => moveReservation({ id, to: a.to }), { success: `Marked ${a.label.toLowerCase()}` })}
        >
          {a.label}
        </Button>
      ))}
    </div>
  );
}

export function NoteEditor({ id, value }: { id: string; value: string | null }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog title="Internal note" description="Visible to staff only" open={open} onOpenChange={setOpen} trigger={<button type="button" className="cursor-pointer text-[12px] text-fg-3 underline-offset-2 hover:underline">{value ? "Edit note" : "Add note"}</button>}>
      <ActionForm action={saveInternalNote} extra={{ id }} success="Note saved" onSuccess={() => setOpen(false)} className="flex flex-col gap-3">
        <Field name="internalNotes" label="Note">{(p) => <Textarea {...p} name="internalNotes" defaultValue={value ?? ""} rows={3} />}</Field>
        <SubmitButton className="self-end">Save note</SubmitButton>
      </ActionForm>
    </Dialog>
  );
}

export function NewReservation({ branches, tables, defaultDate, defaultBranchId }: { branches: { id: string; name: string }[]; tables: { id: string; label: string; branchId: string; capacity: number }[]; defaultDate: string; defaultBranchId: string }) {
  const [open, setOpen] = useState(false);
  const [branchId, setBranchId] = useState(defaultBranchId);
  const [date, setDate] = useState(defaultDate);
  const [party, setParty] = useState(2);
  const [time, setTime] = useState("");
  const [override, setOverride] = useState(false);
  const [slots, setSlots] = useState<{ time: string; available: boolean }[]>([]);
  const [loading, start] = useTransition();

  useEffect(() => {
    if (!open) return;
    start(async () => {
      const r = await staffSlots({ branchId, date, party });
      if (r.ok) setSlots(r.data.slots);
      else toast.error(r.error);
    });
  }, [open, branchId, date, party]);

  return (
    <Dialog title="New reservation" side open={open} onOpenChange={setOpen} trigger={<Button variant="primary"><Plus className="size-4" strokeWidth={1.5} />New reservation</Button>}>
      <ActionForm
        action={staffBook}
        extra={{ branchId, date, party, time, override }}
        onSuccess={(d) => {
          const r = d as { reference: string; table?: string };
          toast.success(`Booked ${r.reference}${r.table ? ` at table ${r.table}` : ""}`);
          setOpen(false);
        }}
        className="flex flex-col gap-4"
      >
        <div className="grid grid-cols-3 gap-3">
          {branches.length > 1 && (
            <label className="col-span-3 flex flex-col gap-1.5 text-[13px] font-medium">Branch
              <Select value={branchId} onChange={(e) => setBranchId(e.target.value)}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select>
            </label>
          )}
          <label className="col-span-2 flex flex-col gap-1.5 text-[13px] font-medium">Date<Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className="flex flex-col gap-1.5 text-[13px] font-medium">Guests<Input type="number" min={1} max={50} value={party} onChange={(e) => setParty(Number(e.target.value) || 1)} className="tnum" /></label>
        </div>
        <div>
          <p className="mb-1.5 text-[13px] font-medium">Time</p>
          {override ? (
            <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Time" className="w-[140px]" />
          ) : loading ? (
            <p className="text-[13px] text-fg-3">Checking tables…</p>
          ) : slots.length === 0 ? (
            <p className="text-[13px] text-fg-3">No bookable times on this date under the online rules.</p>
          ) : (
            <div className="grid grid-cols-5 gap-1.5">
              {slots.map((s) => (
                <button key={s.time} type="button" disabled={!s.available} onClick={() => setTime(s.time)} aria-pressed={time === s.time} className={cn("tnum h-8 cursor-pointer rounded-[8px] border font-mono text-[12px] transition-colors", time === s.time ? "border-accent bg-accent text-white" : "border-line-strong", !s.available && "cursor-default border-transparent bg-raised text-fg-3 line-through")}>
                  {s.time}
                </button>
              ))}
            </div>
          )}
          <Checkbox className="mt-3" checked={override} onChange={(e) => { setOverride(e.target.checked); setTime(""); }} label="Book outside the online rules" hint="For phone bookings that exceed party size, notice or slot limits. Tables are still never double-booked." />
          {override && (
            <Select name="tableId" aria-label="Table" className="mt-2 w-[220px]" defaultValue="">
              <option value="">Best available table</option>
              {tables.filter((t) => t.branchId === branchId && t.capacity >= party).map((t) => <option key={t.id} value={t.id}>Table {t.label} · {t.capacity} seats</option>)}
            </Select>
          )}
        </div>
        <Field name="name" label="Guest name">{(p) => <Input {...p} name="name" required />}</Field>
        <Field name="phone" label="Mobile number">{(p) => <Input {...p} name="phone" type="tel" required />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field name="seatingPreference" label="Seating" optional>{(p) => <Input {...p} name="seatingPreference" />}</Field>
          <Field name="occasion" label="Occasion" optional>{(p) => <Input {...p} name="occasion" />}</Field>
        </div>
        <Field name="requests" label="Requests" optional>{(p) => <Textarea {...p} name="requests" rows={2} />}</Field>
        <SubmitButton disabled={!time} className="self-end">Book and confirm</SubmitButton>
      </ActionForm>
    </Dialog>
  );
}
