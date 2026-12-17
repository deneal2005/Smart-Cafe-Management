"use client";

import { useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ActionForm, Field, Input, Select, SubmitButton, Switch, Textarea, useAction } from "@/components/ui/form";
import { addClosure, createBranch, removeClosure, saveHours, saveReservationSettings, updateBranch } from "./actions";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

type Branch = { id: string; name: string; address: string | null; phone: string | null; mapsUrl: string | null; isActive: boolean };

function BranchFields({ b }: { b?: Branch }) {
  return (
    <>
      <Field name="name" label="Branch name">{(p) => <Input {...p} name="name" defaultValue={b?.name} required />}</Field>
      <Field name="address" label="Address" optional>{(p) => <Textarea {...p} name="address" defaultValue={b?.address ?? ""} rows={2} />}</Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="phone" label="Phone" optional>{(p) => <Input {...p} name="phone" type="tel" defaultValue={b?.phone ?? ""} />}</Field>
        <Field name="mapsUrl" label="Google Maps link" optional>{(p) => <Input {...p} name="mapsUrl" type="url" defaultValue={b?.mapsUrl ?? ""} placeholder="https://maps.app.goo.gl/…" />}</Field>
      </div>
    </>
  );
}

export function NewBranchButton() {
  const [open, setOpen] = useState(false);
  return (
    <Dialog title="Add a branch" open={open} onOpenChange={setOpen} trigger={<Button variant="primary"><Plus className="size-4" strokeWidth={1.5} />Add branch</Button>}>
      <ActionForm action={createBranch} success="Branch added" onSuccess={() => setOpen(false)} className="flex flex-col gap-4">
        <BranchFields />
        <SubmitButton className="self-end">Add branch</SubmitButton>
      </ActionForm>
    </Dialog>
  );
}

export function EditBranchButton({ branch }: { branch: Branch }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog title={`Edit ${branch.name}`} open={open} onOpenChange={setOpen} trigger={<Button size="sm">Edit details</Button>}>
      <ActionForm action={updateBranch} extra={{ id: branch.id }} success="Branch saved" onSuccess={() => setOpen(false)} className="flex flex-col gap-4">
        <BranchFields b={branch} />
        <div className="flex items-center justify-between rounded-[10px] bg-raised px-3 py-2.5">
          <span className="text-[14px]">Branch is open for business</span>
          <Switch name="isActive" defaultChecked={branch.isActive} label="Branch active" />
        </div>
        <SubmitButton className="self-end">Save changes</SubmitButton>
      </ActionForm>
    </Dialog>
  );
}

type Window = { opens: string; closes: string };

export function HoursEditor({ branchId, initial }: { branchId: string; initial: Window[][] }) {
  const [days, setDays] = useState(initial);
  const { pending, run } = useAction();
  const update = (d: number, fn: (w: Window[]) => Window[]) => setDays((all) => all.map((w, i) => (i === d ? fn(w) : w)));
  return (
    <div className="flex flex-col">
      <ul className="divide-y divide-line">
        {days.map((windows, d) => (
          <li key={d} className="flex flex-wrap items-center gap-3 py-2.5">
            <span className="w-24 text-[14px]">{DAYS[d]}</span>
            {windows.length === 0 && <span className="text-[13px] text-fg-3">Closed</span>}
            {windows.map((w, i) => (
              <span key={i} className="inline-flex items-center gap-1.5">
                <Input type="time" aria-label={`${DAYS[d]} opens`} value={w.opens} onChange={(e) => update(d, (ws) => ws.map((x, j) => (j === i ? { ...x, opens: e.target.value } : x)))} className="h-8 w-[108px] tnum" />
                <span className="text-fg-3">–</span>
                <Input type="time" aria-label={`${DAYS[d]} closes`} value={w.closes} onChange={(e) => update(d, (ws) => ws.map((x, j) => (j === i ? { ...x, closes: e.target.value } : x)))} className="h-8 w-[108px] tnum" />
                <IconButton label="Remove hours" type="button" onClick={() => update(d, (ws) => ws.filter((_, j) => j !== i))}>
                  <X className="size-4" strokeWidth={1.5} />
                </IconButton>
              </span>
            ))}
            {windows.length < 3 && (
              <Button type="button" size="sm" variant="ghost" onClick={() => update(d, (ws) => [...ws, ws.length ? { opens: "18:00", closes: "23:00" } : { opens: "11:00", closes: "15:00" }])}>
                <Plus className="size-3.5" strokeWidth={1.5} />
                {windows.length ? "Add session" : "Open"}
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Button
        variant="primary"
        className="mt-4 self-end"
        loading={pending}
        onClick={() => run(() => saveHours({ branchId, days: days.map((windows, weekday) => ({ weekday, windows })) }), { success: "Opening hours saved" })}
      >
        Save hours
      </Button>
    </div>
  );
}

export function Closures({ branchId, closures }: { branchId: string; closures: { id: string; date: string; reason: string | null }[] }) {
  const { run } = useAction();
  return (
    <div className="flex flex-col gap-4">
      <ActionForm action={addClosure} extra={{ branchId }} success="Closure added" resetOnSuccess className="flex flex-wrap items-end gap-3">
        <Field name="date" label="Date">{(p) => <Input {...p} name="date" type="date" required className="w-[160px]" />}</Field>
        <Field name="reason" label="Reason" optional className="min-w-[180px] flex-1">{(p) => <Input {...p} name="reason" placeholder="Diwali" />}</Field>
        <SubmitButton variant="secondary">Add closure</SubmitButton>
      </ActionForm>
      {closures.length > 0 ? (
        <ul className="divide-y divide-line rounded-[10px] border border-line">
          {closures.map((c) => (
            <li key={c.id} className="flex items-center justify-between px-3 py-2">
              <span className="tnum text-[14px]">{c.date}<span className="ml-2 text-fg-3">{c.reason}</span></span>
              <IconButton label="Remove closure" onClick={() => run(() => removeClosure({ id: c.id }), { success: "Closure removed" })}>
                <Trash2 className="size-4" strokeWidth={1.5} />
              </IconButton>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-fg-3">No upcoming closures. Online booking stays open on every day with hours.</p>
      )}
    </div>
  );
}

type RS = {
  branchId: string; isEnabled: boolean; autoConfirm: boolean; slotIntervalMin: number; durationMin: number; bufferMin: number;
  minParty: number; maxParty: number; advanceDays: number; noticeMin: number; cancelCutoffMin: number; policy: string | null;
};

export function ReservationSettingsForm({ s }: { s: RS }) {
  const num = (name: keyof RS, label: string, hint?: string) => (
    <Field name={name} label={label} hint={hint}>
      {(p) => <Input {...p} name={name} type="number" inputMode="numeric" defaultValue={String(s[name])} className="tnum" />}
    </Field>
  );
  return (
    <ActionForm action={saveReservationSettings} extra={{ branchId: s.branchId }} success="Booking rules saved" className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 rounded-[10px] bg-raised px-3 py-3">
        <label className="flex items-center justify-between gap-4 text-[14px]">Take online reservations<Switch name="isEnabled" defaultChecked={s.isEnabled} label="Take online reservations" /></label>
        <label className="flex items-center justify-between gap-4 text-[14px]">
          <span>Confirm automatically<span className="block text-[12px] text-fg-3">Off: bookings wait as pending until staff confirm. The table is held either way.</span></span>
          <Switch name="autoConfirm" defaultChecked={s.autoConfirm} label="Confirm automatically" />
        </label>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field name="slotIntervalMin" label="Time slots every">
          {(p) => (
            <Select {...p} name="slotIntervalMin" defaultValue={String(s.slotIntervalMin)}>
              <option value="15">15 minutes</option><option value="30">30 minutes</option><option value="60">60 minutes</option>
            </Select>
          )}
        </Field>
        {num("durationMin", "Seating length (min)")}
        {num("bufferMin", "Reset time between seatings (min)")}
        {num("minParty", "Smallest party")}
        {num("maxParty", "Largest party online", "Bigger groups are asked to call")}
        {num("advanceDays", "Book up to (days ahead)")}
        {num("noticeMin", "Minimum notice (min)")}
        {num("cancelCutoffMin", "Online cancel until (min before)")}
      </div>
      <Field name="policy" label="Booking policy shown to guests" optional>
        {(p) => <Textarea {...p} name="policy" defaultValue={s.policy ?? ""} rows={3} placeholder="Tables are held for 15 minutes after the booking time." />}
      </Field>
      <SubmitButton className="self-end">Save booking rules</SubmitButton>
    </ActionForm>
  );
}
