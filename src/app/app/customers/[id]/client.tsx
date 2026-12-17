"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ActionForm, Field, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { adjustPoints } from "../../till/actions";
import { changeConsent, eraseCustomer, updateCustomer } from "../actions";

export function EditCustomer({ c }: { c: { id: string; name: string | null; email: string | null; birthMonth: number | null; birthDay: number | null; notes: string | null } }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog title="Edit guest details" description="Correct details at the guest's request. Changes are logged." open={open} onOpenChange={setOpen} trigger={<Button size="sm">Edit details</Button>}>
      <ActionForm action={updateCustomer} extra={{ id: c.id }} success="Guest updated" onSuccess={() => setOpen(false)} className="flex flex-col gap-4">
        <Field name="name" label="Name">{(p) => <Input {...p} name="name" defaultValue={c.name ?? ""} />}</Field>
        <Field name="email" label="Email" optional>{(p) => <Input {...p} name="email" type="email" defaultValue={c.email ?? ""} />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field name="birthMonth" label="Birth month" optional>{(p) => <Input {...p} name="birthMonth" inputMode="numeric" defaultValue={c.birthMonth ?? ""} placeholder="1–12" />}</Field>
          <Field name="birthDay" label="Birth day" optional>{(p) => <Input {...p} name="birthDay" inputMode="numeric" defaultValue={c.birthDay ?? ""} placeholder="1–31" />}</Field>
        </div>
        <Field name="notes" label="Staff notes" optional hint="Preferences like 'window seat' or 'no onion'. Visible to staff only.">{(p) => <Textarea {...p} name="notes" defaultValue={c.notes ?? ""} rows={3} />}</Field>
        <SubmitButton className="self-end">Save</SubmitButton>
      </ActionForm>
    </Dialog>
  );
}

export function ConsentChange({ id, purpose, granted }: { id: string; purpose: "marketing" | "transactional"; granted: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog title={granted ? "Record opt-out" : "Record opt-in"} open={open} onOpenChange={setOpen} trigger={<Button size="sm" variant="ghost">{granted ? "Opt out" : "Opt in"}</Button>}>
      <ActionForm action={changeConsent} extra={{ id, purpose, granted: !granted }} success="Consent recorded" onSuccess={() => setOpen(false)} className="flex flex-col gap-4">
        <p className="text-[14px] text-fg-2">
          {granted ? "The guest will stop receiving " : "The guest will receive "}
          {purpose === "marketing" ? "offers" : "booking and rewards updates"} on WhatsApp. This adds a new entry to the consent history.
        </p>
        <Field name="evidence" label="How did the guest ask?">{(p) => <Input {...p} name="evidence" placeholder={granted ? "Asked at the counter to stop offers" : "Said yes when booking by phone"} required />}</Field>
        <SubmitButton className="self-end">{granted ? "Record opt-out" : "Record opt-in"}</SubmitButton>
      </ActionForm>
    </Dialog>
  );
}

export function AdjustPoints({ customerId }: { customerId: string }) {
  const [open, setOpen] = useState(false);
  const [key] = useState(() => crypto.randomUUID());
  return (
    <Dialog title="Adjust points" description="For corrections only. The adjustment is a new ledger entry with your name and reason." open={open} onOpenChange={setOpen} trigger={<Button size="sm">Adjust points</Button>}>
      <ActionForm action={adjustPoints} extra={{ customerId, requestKey: key }} success="Points adjusted" onSuccess={() => setOpen(false)} className="flex flex-col gap-4">
        <Field name="points" label="Points" hint="Use a minus sign to remove points, e.g. -20">{(p) => <Input {...p} name="points" inputMode="numeric" className="tnum w-[140px]" required />}</Field>
        <Field name="reason" label="Reason">{(p) => <Input {...p} name="reason" placeholder="Bill entered twice on 12 Dec" required />}</Field>
        <SubmitButton className="self-end">Save adjustment</SubmitButton>
      </ActionForm>
    </Dialog>
  );
}

export function EraseCustomer({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <Dialog title="Erase this guest's personal data" open={open} onOpenChange={setOpen} trigger={<Button size="sm" variant="quiet-danger">Erase personal data</Button>}>
      <ActionForm action={eraseCustomer} extra={{ id }} success="Personal data erased" onSuccess={() => { setOpen(false); router.push("/app/customers"); }} className="flex flex-col gap-4">
        <p className="text-[14px] text-fg-2">
          Name, phone, email, birthday and notes are removed, all messaging consent is withdrawn, and the guest is signed out of the portal. Totals such as points issued and bills stay in your records without the person attached. This cannot be undone.
        </p>
        <Field name="reason" label="Reason">{(p) => <Select {...p} name="reason"><option>Guest requested deletion</option><option>Retention period ended</option><option>Data entered in error</option></Select>}</Field>
        <Field name="confirm" label="Type ERASE to confirm">{(p) => <Input {...p} name="confirm" autoComplete="off" required />}</Field>
        <SubmitButton variant="danger" className="self-end">Erase</SubmitButton>
      </ActionForm>
    </Dialog>
  );
}
