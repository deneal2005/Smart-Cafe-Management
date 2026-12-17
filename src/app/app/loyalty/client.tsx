"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { ActionForm, Field, Input, SubmitButton, Switch, Textarea, useAction } from "@/components/ui/form";
import { cancelVoucher, saveProgram, saveReward } from "./actions";

type Program = {
  isEnabled: boolean; name: string; earnPoints: number; earnPerMinor: number; minBillMinor: number; minRedeemPoints: number;
  pointsExpiryDays: number | null; welcomeBonus: number; birthdayBonus: number; referrerBonus: number; refereeBonus: number; terms: string | null; version: number;
};
const r = (m: number) => (m / 100).toFixed(m % 100 ? 2 : 0);

export function ProgramForm({ p }: { p: Program }) {
  const [earn, setEarn] = useState({ points: p.earnPoints, per: r(p.earnPerMinor) });
  const example = Number(earn.per) > 0 ? Math.floor(1000 / Number(earn.per)) * earn.points : 0;
  const num = (name: string, label: string, value: number | null | string, hint?: string) => (
    <Field name={name} label={label} hint={hint}>
      {(f) => <Input {...f} name={name} inputMode="numeric" defaultValue={value ?? ""} className="tnum" />}
    </Field>
  );
  return (
    <ActionForm action={saveProgram} success="Rules saved. Past transactions keep the rules they were earned under." className="flex flex-col gap-6">
      <label className="flex items-center justify-between gap-4 rounded-[10px] bg-raised px-3 py-3 text-[14px]">
        <span>Programme is open<span className="block text-[12px] text-fg-3">When paused, bills still count as visits but earn no points.</span></span>
        <Switch name="isEnabled" defaultChecked={p.isEnabled} label="Programme open" />
      </label>
      <Field name="name" label="Programme name">{(f) => <Input {...f} name="name" defaultValue={p.name} className="max-w-[320px]" />}</Field>
      <fieldset className="flex flex-col gap-3">
        <legend className="text-[13px] font-medium">Earning</legend>
        <div className="flex flex-wrap items-end gap-3">
          <Field name="earnPoints" label="Points" className="w-[110px]">{(f) => <Input {...f} name="earnPoints" inputMode="numeric" value={earn.points} onChange={(e) => setEarn({ ...earn, points: Number(e.target.value) || 0 })} className="tnum" />}</Field>
          <span className="pb-2.5 text-[14px] text-fg-2">for every</span>
          <Field name="earnPer" label="Spend (₹)" className="w-[130px]">{(f) => <Input {...f} name="earnPer" inputMode="decimal" value={earn.per} onChange={(e) => setEarn({ ...earn, per: e.target.value })} className="tnum" />}</Field>
          <Field name="minBill" label="Minimum bill (₹)" className="w-[150px]">{(f) => <Input {...f} name="minBill" inputMode="decimal" defaultValue={r(p.minBillMinor)} className="tnum" />}</Field>
        </div>
        <p className="text-[13px] text-fg-2">A ₹1,000 bill earns <span className="tnum font-medium text-fg">{example}</span> points. Points are only added when staff record a bill or a connected system sends a verified payment.</p>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-3">
        {num("minRedeemPoints", "Minimum points to redeem", p.minRedeemPoints)}
        {num("pointsExpiryDays", "Points expire after (days)", p.pointsExpiryDays, "Empty: points never expire")}
      </div>
      <fieldset className="flex flex-col gap-3">
        <legend className="text-[13px] font-medium">Bonuses</legend>
        <div className="grid gap-4 sm:grid-cols-4">
          {num("welcomeBonus", "For joining", p.welcomeBonus)}
          {num("birthdayBonus", "Birthday", p.birthdayBonus, "Sent by the birthday automation")}
          {num("referrerBonus", "Referrer", p.referrerBonus, "After the friend's first bill")}
          {num("refereeBonus", "Referred friend", p.refereeBonus)}
        </div>
      </fieldset>
      <Field name="terms" label="Programme terms shown to guests" optional>{(f) => <Textarea {...f} name="terms" defaultValue={p.terms ?? ""} rows={4} />}</Field>
      <div className="flex items-center justify-between">
        <span className="font-mono text-[12px] text-fg-3">Rules version {p.version}</span>
        <SubmitButton>Save rules</SubmitButton>
      </div>
    </ActionForm>
  );
}

type Reward = { id: string; name: string; description: string | null; pointsCost: number; validDays: number; stock: number | null; isActive: boolean };

export function RewardDialog({ reward, trigger }: { reward?: Reward; trigger: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog title={reward ? `Edit ${reward.name}` : "Add a reward"} open={open} onOpenChange={setOpen} trigger={trigger}>
      <ActionForm action={saveReward} extra={{ id: reward?.id ?? "" }} success="Reward saved" onSuccess={() => setOpen(false)} className="flex flex-col gap-4">
        <Field name="name" label="Reward">{(f) => <Input {...f} name="name" defaultValue={reward?.name} placeholder="Free filter coffee" required />}</Field>
        <Field name="description" label="Details" optional>{(f) => <Input {...f} name="description" defaultValue={reward?.description ?? ""} placeholder="Any size, dine-in only" />}</Field>
        <div className="grid grid-cols-3 gap-3">
          <Field name="pointsCost" label="Points">{(f) => <Input {...f} name="pointsCost" inputMode="numeric" defaultValue={reward?.pointsCost ?? 100} className="tnum" />}</Field>
          <Field name="validDays" label="Voucher valid (days)">{(f) => <Input {...f} name="validDays" inputMode="numeric" defaultValue={reward?.validDays ?? 30} className="tnum" />}</Field>
          <Field name="stock" label="Stock" optional>{(f) => <Input {...f} name="stock" inputMode="numeric" defaultValue={reward?.stock ?? ""} placeholder="Unlimited" className="tnum" />}</Field>
        </div>
        <label className="flex items-center justify-between rounded-[10px] bg-raised px-3 py-2.5 text-[14px]">Offer this reward<Switch name="isActive" defaultChecked={reward?.isActive ?? true} label="Active" /></label>
        <SubmitButton className="self-end">Save reward</SubmitButton>
      </ActionForm>
    </Dialog>
  );
}

export function NewRewardButton() {
  return <RewardDialog trigger={<Button variant="primary" size="sm"><Plus className="size-3.5" strokeWidth={1.5} />Add reward</Button>} />;
}

export function CancelVoucherButton({ id, code }: { id: string; code: string }) {
  const { run, pending } = useAction();
  return (
    <ConfirmDialog
      trigger={<Button size="sm" variant="ghost" loading={pending}>Cancel</Button>}
      title={`Cancel voucher ${code}?`}
      body="The points go back to the guest as a separate ledger entry."
      confirmLabel="Cancel voucher"
      danger
      onConfirm={() => run(() => cancelVoucher({ id }), { success: "Voucher cancelled and points returned" })}
    />
  );
}
