"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { ActionForm, Field, SubmitButton, Textarea, useAction } from "@/components/ui/form";
import { requestPlanChange, setCancelAtPeriodEnd } from "./actions";

export function RequestPlan({ planId, name }: { planId: string; name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog title={`Switch to ${name}`} description="Online card payment is not connected yet. Your request goes to the platform team, who confirm the change and invoice you." open={open} onOpenChange={setOpen} trigger={<Button size="sm">Request this plan</Button>}>
      <ActionForm action={requestPlanChange} extra={{ planId }} success="Request sent to the platform team" onSuccess={() => setOpen(false)} className="flex flex-col gap-4">
        <Field name="note" label="Note" optional>{(p) => <Textarea {...p} name="note" rows={3} placeholder="Billing contact, GST number, preferred start date" />}</Field>
        <SubmitButton className="self-end">Send request</SubmitButton>
      </ActionForm>
    </Dialog>
  );
}

export function CancelToggle({ scheduled }: { scheduled: boolean }) {
  const { run, pending } = useAction();
  return scheduled ? (
    <Button size="sm" loading={pending} onClick={() => run(() => setCancelAtPeriodEnd({ cancel: false }), { success: "Cancellation withdrawn" })}>Keep subscription</Button>
  ) : (
    <ConfirmDialog
      trigger={<Button size="sm" variant="quiet-danger" loading={pending}>Cancel at period end</Button>}
      title="Cancel at the end of this period?"
      body="Paid features stop when the period ends. Your menu, portal and all guest data are kept; nothing is deleted."
      confirmLabel="Cancel subscription"
      danger
      onConfirm={() => run(() => setCancelAtPeriodEnd({ cancel: true }), { success: "Cancellation scheduled" })}
    />
  );
}
