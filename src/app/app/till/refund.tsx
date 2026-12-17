"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ActionForm, Field, Input, SubmitButton } from "@/components/ui/form";
import { refundBillAction } from "./actions";

export function RefundButton({ billId, billRef }: { billId: string; billRef: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog title={`Refund bill ${billRef}`} description="Points earned on this bill are reversed in the ledger. Nothing is deleted." open={open} onOpenChange={setOpen} trigger={<Button size="sm" variant="ghost">Refund</Button>}>
      <ActionForm
        action={refundBillAction}
        extra={{ billId }}
        onSuccess={() => setOpen(false)}
        success="Refund recorded and points reversed"
        className="flex flex-col gap-4"
      >
        <Field name="reason" label="Reason">{(p) => <Input {...p} name="reason" placeholder="Order cancelled" required />}</Field>
        <SubmitButton variant="danger" className="self-end">Record refund</SubmitButton>
      </ActionForm>
    </Dialog>
  );
}
