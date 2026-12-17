"use client";

import { ActionForm, Field, Input, Select, SubmitButton, Switch, Textarea } from "@/components/ui/form";
import { answerTicket, recordInvoice, savePlan, setRestaurantStatus, updateSubscription } from "./actions";

export function StatusForm({ id, status }: { id: string; status: string }) {
  const suspend = status === "active";
  return (
    <ActionForm action={setRestaurantStatus} extra={{ id, status: suspend ? "suspended" : "active" }} success={suspend ? "Restaurant suspended" : "Restaurant reactivated"} className="flex flex-col gap-3">
      {suspend && <Field name="reason" label="Reason shown to the restaurant">{(p) => <Input {...p} name="reason" placeholder="Payment overdue since 1 Dec" />}</Field>}
      <p className="text-[12px] text-fg-3">{suspend ? "The portal goes offline and dashboard changes are blocked. No data is deleted." : "Restores the portal and dashboard."}</p>
      <SubmitButton variant={suspend ? "danger" : "primary"} className="self-start">{suspend ? "Suspend" : "Reactivate"}</SubmitButton>
    </ActionForm>
  );
}

export function SubscriptionForm({ restaurantId, plans, current }: { restaurantId: string; plans: { id: string; name: string }[]; current: { planId?: string; status?: string; trialEndsAt?: string; periodEnd?: string } }) {
  return (
    <ActionForm action={updateSubscription} extra={{ restaurantId }} success="Subscription updated" className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field name="planId" label="Plan">{(p) => <Select {...p} name="planId" defaultValue={current.planId}>{plans.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>}</Field>
        <Field name="status" label="Status">{(p) => <Select {...p} name="status" defaultValue={current.status ?? "trialing"}>{["trialing", "active", "past_due", "cancelled", "expired"].map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}</Select>}</Field>
        <Field name="trialEndsAt" label="Trial ends" optional>{(p) => <Input {...p} name="trialEndsAt" type="date" defaultValue={current.trialEndsAt} />}</Field>
        <Field name="periodEnd" label="Paid until" optional>{(p) => <Input {...p} name="periodEnd" type="date" defaultValue={current.periodEnd} />}</Field>
      </div>
      <SubmitButton className="self-start">Save subscription</SubmitButton>
    </ActionForm>
  );
}

export function InvoiceForm({ restaurantId }: { restaurantId: string }) {
  return (
    <ActionForm action={recordInvoice} extra={{ restaurantId }} success="Invoice recorded" resetOnSuccess className="flex flex-wrap items-end gap-3">
      <Field name="amount" label="Amount (₹)" className="w-[140px]">{(p) => <Input {...p} name="amount" inputMode="decimal" required />}</Field>
      <Field name="status" label="Status" className="w-[120px]">{(p) => <Select {...p} name="status"><option value="paid">Paid</option><option value="open">Open</option></Select>}</Field>
      <Field name="reference" label="Payment reference" optional className="min-w-[180px] flex-1">{(p) => <Input {...p} name="reference" placeholder="Bank transfer UTR" />}</Field>
      <SubmitButton>Record invoice</SubmitButton>
    </ActionForm>
  );
}

type Plan = { id: string; name: string; description: string; priceMinor: number; trialDays: number; isActive: boolean; entitlements: { features: string[]; limits: { branches: number; staff: number; monthlyMessages: number } } };
const FEATURES = ["portal", "menu", "loyalty", "feedback", "offers", "reservations", "crm", "whatsapp", "campaigns", "automations", "analytics"];

export function PlanForm({ plan }: { plan: Plan }) {
  return (
    <ActionForm action={savePlan} extra={{ id: plan.id }} success="Plan saved. Entitlements apply immediately." className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field name="name" label="Name">{(p) => <Input {...p} name="name" defaultValue={plan.name} />}</Field>
        <Field name="price" label="Price (₹)">{(p) => <Input {...p} name="price" inputMode="decimal" defaultValue={(plan.priceMinor / 100).toString()} />}</Field>
        <Field name="trialDays" label="Trial days">{(p) => <Input {...p} name="trialDays" inputMode="numeric" defaultValue={plan.trialDays} />}</Field>
      </div>
      <Field name="description" label="Description">{(p) => <Textarea {...p} name="description" defaultValue={plan.description} rows={2} />}</Field>
      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
        {FEATURES.map((f) => <label key={f} className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="features[]" value={f} defaultChecked={plan.entitlements.features.includes(f)} className="size-4 accent-[var(--accent)]" />{f}</label>)}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field name="branches" label="Branches">{(p) => <Input {...p} name="branches" inputMode="numeric" defaultValue={plan.entitlements.limits.branches} />}</Field>
        <Field name="staff" label="Staff">{(p) => <Input {...p} name="staff" inputMode="numeric" defaultValue={plan.entitlements.limits.staff} />}</Field>
        <Field name="monthlyMessages" label="Marketing messages / month">{(p) => <Input {...p} name="monthlyMessages" inputMode="numeric" defaultValue={plan.entitlements.limits.monthlyMessages} />}</Field>
      </div>
      <label className="flex items-center gap-3 text-[14px]"><Switch name="isActive" defaultChecked={plan.isActive} label="Offered to restaurants" />Offered to restaurants</label>
      <SubmitButton className="self-start">Save plan</SubmitButton>
    </ActionForm>
  );
}

export function TicketReply({ id }: { id: string }) {
  return (
    <ActionForm action={answerTicket} extra={{ id }} success="Reply saved" className="flex flex-col gap-2">
      <Field name="reply" label="Reply">{(p) => <Textarea {...p} name="reply" rows={2} required />}</Field>
      <div className="flex gap-2">
        <Select name="status" aria-label="Status" className="w-[140px]"><option value="answered">Answered</option><option value="closed">Closed</option></Select>
        <SubmitButton size="sm">Save reply</SubmitButton>
      </div>
    </ActionForm>
  );
}
