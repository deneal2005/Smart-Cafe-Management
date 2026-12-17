"use client";

import { useState } from "react";
import { Plus, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { Button, IconButton } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ActionForm, Field, Input, Select, SubmitButton, Textarea, useAction } from "@/components/ui/form";
import { syncTemplates } from "../integrations/actions";
import { replyToConversation, saveTemplate, setConversation } from "./actions";

export function ReplyBox({ id, windowOpen }: { id: string; windowOpen: boolean }) {
  if (!windowOpen) {
    return <p className="rounded-[10px] bg-raised px-3 py-2.5 text-[13px] text-fg-2">More than 24 hours since the guest&apos;s last message. WhatsApp only allows an approved template now, for example from Campaigns.</p>;
  }
  return (
    <ActionForm action={replyToConversation} extra={{ id }} resetOnSuccess success="Reply queued" className="flex items-end gap-2">
      <Field name="body" label="Reply" className="flex-1">{(p) => <Textarea {...p} name="body" rows={2} required />}</Field>
      <SubmitButton>Send</SubmitButton>
    </ActionForm>
  );
}

export function ConversationControls({ id, status }: { id: string; status: string }) {
  const { run, pending } = useAction();
  return (
    <div className="flex gap-1">
      {status !== "handed_over" && <Button size="sm" loading={pending} onClick={() => run(() => setConversation({ id, status: "handed_over", assignToMe: true }), { success: "Assigned to you" })}>Take over</Button>}
      {status !== "closed" ? (
        <Button size="sm" variant="ghost" loading={pending} onClick={() => run(() => setConversation({ id, status: "closed", assignToMe: false }), { success: "Conversation closed" })}>Close</Button>
      ) : (
        <Button size="sm" variant="ghost" loading={pending} onClick={() => run(() => setConversation({ id, status: "open", assignToMe: false }), { success: "Reopened" })}>Reopen</Button>
      )}
    </div>
  );
}

export function SyncButton({ disabled }: { disabled: boolean }) {
  const { run, pending } = useAction();
  return (
    <Button size="sm" disabled={disabled} loading={pending} onClick={() => run(() => syncTemplates({}), { onSuccess: (d) => { const r = d as { matched: number; total: number }; toast.success(`${r.matched} of ${r.total} templates found in WhatsApp Manager`); } })}>
      <RefreshCw className="size-3.5" strokeWidth={1.5} />Sync approval status
    </Button>
  );
}

type T = { id?: string; name: string; language: string; category: string; body: string; variables: string[] };

export function TemplateDialog({ template, variableLabels, trigger }: { template?: T; variableLabels: Record<string, string>; trigger: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [vars, setVars] = useState<string[]>(template?.variables ?? []);
  const [body, setBody] = useState(template?.body ?? "");
  const placeholders = (body.match(/\{\{\d+\}\}/g) ?? []).length;
  return (
    <Dialog title={template ? `Edit ${template.name}` : "New template"} description="Must match a template approved in WhatsApp Manager: same name, language and placeholders." open={open} onOpenChange={setOpen} wide trigger={trigger}>
      <ActionForm action={saveTemplate} extra={{ id: template?.id ?? "", variables: vars }} success="Template saved. Sync to confirm approval." onSuccess={() => setOpen(false)} className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field name="name" label="Template name">{(p) => <Input {...p} name="name" defaultValue={template?.name} className="font-mono" required />}</Field>
          <Field name="language" label="Language">{(p) => <Input {...p} name="language" defaultValue={template?.language ?? "en"} className="font-mono" />}</Field>
          <Field name="category" label="Category">{(p) => <Select {...p} name="category" defaultValue={template?.category ?? "utility"}><option value="utility">Utility (updates)</option><option value="marketing">Marketing (offers)</option><option value="authentication">Authentication (codes)</option></Select>}</Field>
        </div>
        <Field name="body" label="Body" hint="Use {{1}}, {{2}} for values filled per guest. Marketing templates need marketing consent; utility templates need consent for updates.">
          {(p) => <Textarea {...p} name="body" value={body} onChange={(e) => setBody(e.target.value)} rows={4} />}
        </Field>
        <div>
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium">Placeholder values ({vars.length} of {placeholders})</span>
            <Button type="button" size="sm" variant="ghost" onClick={() => setVars((v) => [...v, Object.keys(variableLabels)[0]])}><Plus className="size-3.5" strokeWidth={1.5} />Add</Button>
          </div>
          <ul className="mt-2 flex flex-col gap-2">
            {vars.map((v, i) => (
              <li key={i} className="flex items-center gap-2">
                <span className="w-10 font-mono text-[12px] text-fg-3">{`{{${i + 1}}}`}</span>
                <Select aria-label={`Value for {{${i + 1}}}`} value={v} onChange={(e) => setVars((all) => all.map((x, j) => (j === i ? e.target.value : x)))} className="flex-1">
                  {Object.entries(variableLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </Select>
                <IconButton label="Remove" type="button" onClick={() => setVars((all) => all.filter((_, j) => j !== i))}><X className="size-4" strokeWidth={1.5} /></IconButton>
              </li>
            ))}
          </ul>
        </div>
        <SubmitButton className="self-end">Save template</SubmitButton>
      </ActionForm>
    </Dialog>
  );
}
