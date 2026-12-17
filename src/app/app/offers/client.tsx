"use client";

import { useState } from "react";
import { ImageUpload } from "@/components/image-upload";
import { Dialog } from "@/components/ui/dialog";
import { ActionForm, Field, Input, Select, SubmitButton, Switch, Textarea } from "@/components/ui/form";
import { saveOffer } from "./actions";

export type OfferForm = {
  id?: string; title: string; description: string | null; kind: string; imageFileId: string | null; startDate: string; endDate: string;
  days: number[]; dailyStart: string; dailyEnd: string; audience: string; branchIds: string[]; terms: string | null;
  perCustomerLimit: number | null; totalLimit: number | null; isActive: boolean;
};
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function OfferDialog({ offer, kinds, branches, trigger, today }: { offer?: OfferForm; kinds: Record<string, string>; branches: { id: string; name: string }[]; trigger: React.ReactNode; today: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog title={offer ? "Edit offer" : "New offer"} side open={open} onOpenChange={setOpen} trigger={trigger}>
      <ActionForm action={saveOffer} extra={{ id: offer?.id ?? "" }} success="Offer saved" onSuccess={() => setOpen(false)} className="flex flex-col gap-4">
        <ImageUpload name="imageFileId" purpose="offer" label="Image" aspect="aspect-[16/9]" initialId={offer?.imageFileId} />
        <Field name="title" label="Title">{(p) => <Input {...p} name="title" defaultValue={offer?.title} required />}</Field>
        <Field name="description" label="Description" optional>{(p) => <Textarea {...p} name="description" defaultValue={offer?.description ?? ""} rows={2} />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field name="kind" label="Type">{(p) => <Select {...p} name="kind" defaultValue={offer?.kind ?? "special"}>{Object.entries(kinds).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</Field>
          <Field name="audience" label="Who sees it">{(p) => <Select {...p} name="audience" defaultValue={offer?.audience ?? "everyone"}><option value="everyone">Everyone</option><option value="members">Rewards members only</option></Select>}</Field>
          <Field name="startDate" label="Starts">{(p) => <Input {...p} name="startDate" type="date" defaultValue={offer?.startDate ?? today} />}</Field>
          <Field name="endDate" label="Ends" optional>{(p) => <Input {...p} name="endDate" type="date" defaultValue={offer?.endDate ?? ""} />}</Field>
        </div>
        <fieldset>
          <legend className="text-[13px] font-medium">Days <span className="font-normal text-fg-3">None ticked means every day</span></legend>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {DAYS.map((d, i) => (
              <label key={d} className="flex h-8 cursor-pointer items-center gap-1.5 rounded-[8px] border border-line-strong px-2.5 text-[13px] has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
                <input type="checkbox" name="days[]" value={i} defaultChecked={offer?.days.includes(i)} className="sr-only" />{d}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid grid-cols-2 gap-3">
          <Field name="dailyStart" label="From" optional>{(p) => <Input {...p} name="dailyStart" type="time" defaultValue={offer?.dailyStart ?? ""} />}</Field>
          <Field name="dailyEnd" label="Until" optional>{(p) => <Input {...p} name="dailyEnd" type="time" defaultValue={offer?.dailyEnd ?? ""} />}</Field>
        </div>
        {branches.length > 1 && (
          <fieldset>
            <legend className="text-[13px] font-medium">Branches <span className="font-normal text-fg-3">None ticked means all</span></legend>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5">
              {branches.map((b) => (
                <label key={b.id} className="flex items-center gap-2 text-[14px]"><input type="checkbox" name="branchIds[]" value={b.id} defaultChecked={offer?.branchIds.includes(b.id)} className="size-4 accent-[var(--accent)]" />{b.name}</label>
              ))}
            </div>
          </fieldset>
        )}
        <Field name="terms" label="Conditions shown to guests" optional>{(p) => <Textarea {...p} name="terms" defaultValue={offer?.terms ?? ""} rows={2} placeholder="Dine-in only. Not valid with other offers." />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field name="perCustomerLimit" label="Uses per guest" optional>{(p) => <Input {...p} name="perCustomerLimit" inputMode="numeric" defaultValue={offer?.perCustomerLimit ?? ""} />}</Field>
          <Field name="totalLimit" label="Total uses" optional>{(p) => <Input {...p} name="totalLimit" inputMode="numeric" defaultValue={offer?.totalLimit ?? ""} />}</Field>
        </div>
        <label className="flex items-center justify-between rounded-[10px] bg-raised px-3 py-2.5 text-[14px]">Active<Switch name="isActive" defaultChecked={offer?.isActive ?? true} label="Active" /></label>
        <SubmitButton className="self-end">Save offer</SubmitButton>
      </ActionForm>
    </Dialog>
  );
}
