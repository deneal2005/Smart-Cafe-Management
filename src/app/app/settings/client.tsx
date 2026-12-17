"use client";

import { ActionForm, Field, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { saveProfile, sendSupportRequest } from "./actions";

const ZONES = ["Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Asia/Colombo", "Asia/Kathmandu", "Europe/London", "America/New_York", "Australia/Sydney"];

export function ProfileForm({ r }: { r: { name: string; legalName: string | null; phone: string | null; email: string | null; address: string | null; timezone: string; currency: string; slug: string } }) {
  return (
    <ActionForm action={saveProfile} success="Restaurant details saved" className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="name" label="Restaurant name">{(p) => <Input {...p} name="name" defaultValue={r.name} required />}</Field>
        <Field name="legalName" label="Legal entity" optional>{(p) => <Input {...p} name="legalName" defaultValue={r.legalName ?? ""} />}</Field>
        <Field name="phone" label="Phone" optional>{(p) => <Input {...p} name="phone" type="tel" defaultValue={r.phone ?? ""} />}</Field>
        <Field name="email" label="Contact email" optional>{(p) => <Input {...p} name="email" type="email" defaultValue={r.email ?? ""} />}</Field>
      </div>
      <Field name="address" label="Address" optional>{(p) => <Textarea {...p} name="address" defaultValue={r.address ?? ""} rows={2} />}</Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field name="timezone" label="Time zone" hint="Opening hours, bookings and reports use it">
          {(p) => <Select {...p} name="timezone" defaultValue={r.timezone}>{[...new Set([r.timezone, ...ZONES])].map((z) => <option key={z} value={z}>{z}</option>)}</Select>}
        </Field>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium">Currency<Input value={r.currency} disabled aria-label="Currency" /></label>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium">Portal address<Input value={`/r/${r.slug}`} disabled aria-label="Portal address" className="font-mono text-[12px]" /></label>
      </div>
      <p className="text-[12px] text-fg-3">Currency and the portal address are fixed to keep printed codes and past figures consistent. Printed QR codes use their own short links and do not depend on the address.</p>
      <SubmitButton className="self-start">Save details</SubmitButton>
    </ActionForm>
  );
}

export function SupportForm() {
  return (
    <ActionForm action={sendSupportRequest} success="Request sent to the platform team" resetOnSuccess className="flex flex-col gap-3">
      <Field name="subject" label="Subject">{(p) => <Input {...p} name="subject" required />}</Field>
      <Field name="body" label="What do you need?">{(p) => <Textarea {...p} name="body" rows={4} required />}</Field>
      <SubmitButton className="self-start">Send request</SubmitButton>
    </ActionForm>
  );
}
