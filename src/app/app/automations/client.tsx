"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ActionForm, Field, Input, Select, SubmitButton, Switch, useAction } from "@/components/ui/form";
import { saveWorkflow, toggleWorkflow } from "./actions";

type Triggers = Record<string, { label: string; kind: string; configKey?: string }>;
type W = { id?: string; name: string; trigger: string; templateId: string; delayMinutes: number; configValue?: number };

export function WorkflowToggle({ id, active, name }: { id: string; active: boolean; name: string }) {
  const [on, setOn] = useState(active);
  const { run } = useAction();
  return <Switch label={`${name} on`} checked={on} onCheckedChange={(v) => { setOn(v); run(() => toggleWorkflow({ id, isActive: v }), { success: v ? `${name} is on` : `${name} is off` }); }} />;
}

export function WorkflowDialog({ w, triggers, templates, trigger }: { w?: W; triggers: Triggers; templates: { id: string; name: string; category: string }[]; trigger?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [t, setT] = useState(w?.trigger ?? "visit.verified");
  const def = triggers[t];
  return (
    <Dialog title={w ? `Edit ${w.name}` : "New automation"} open={open} onOpenChange={setOpen} trigger={trigger ?? <Button variant="primary"><Plus className="size-4" strokeWidth={1.5} />New automation</Button>}>
      <ActionForm action={saveWorkflow} extra={{ id: w?.id ?? "", trigger: t }} success="Automation saved" onSuccess={() => setOpen(false)} className="flex flex-col gap-4">
        <Field name="name" label="Name">{(p) => <Input {...p} name="name" defaultValue={w?.name} required />}</Field>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium">When
          <Select value={t} onChange={(e) => setT(e.target.value)}>{Object.entries(triggers).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>
        </label>
        {def?.configKey && (
          <Field name="configValue" label={def.configKey === "daysBefore" ? "Days before the birthday" : "Number of days"}>
            {(p) => <Input {...p} name="configValue" inputMode="numeric" defaultValue={w?.configValue ?? (def.configKey === "daysBefore" ? 3 : 30)} className="tnum w-[120px]" />}
          </Field>
        )}
        <Field name="delayMinutes" label="Wait before sending (minutes)" hint="0 sends right away. 120 sends two hours after the event.">
          {(p) => <Input {...p} name="delayMinutes" inputMode="numeric" defaultValue={w?.delayMinutes ?? 0} className="tnum w-[120px]" />}
        </Field>
        <Field name="templateId" label="Send this template">
          {(p) => <Select {...p} name="templateId" defaultValue={w?.templateId}>{templates.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.category})</option>)}</Select>}
        </Field>
        <p className="text-[12px] text-fg-3">Consent is checked when each message is about to be sent, so a guest who opts out in the meantime is skipped.</p>
        <SubmitButton className="self-end">Save automation</SubmitButton>
      </ActionForm>
    </Dialog>
  );
}
