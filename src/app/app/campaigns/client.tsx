"use client";

import { useEffect, useState, useTransition } from "react";
import { Plus, X } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { ActionForm, Field, Input, Select, SubmitButton, useAction } from "@/components/ui/form";
import { approveCampaign, cancelCampaign, countSegment, createCampaign, previewCampaign, saveSegment, scheduleCampaign } from "./actions";

type Cond = { field: string; op: string; value?: string | number | boolean };

const FIELDS: Record<string, { label: string; ops: [string, string][]; value: "number" | "bool" | "branch" | null; unit?: string }> = {
  visit_count: { label: "Verified visits", ops: [["gte", "at least"], ["lte", "at most"], ["eq", "exactly"]], value: "number" },
  last_visit_days: { label: "Last visit", ops: [["gte", "more than … days ago"], ["lte", "within the last … days"]], value: "number", unit: "days" },
  registered_days: { label: "First recorded", ops: [["lte", "within the last … days"], ["gte", "more than … days ago"]], value: "number", unit: "days" },
  verified_spend: { label: "Verified spend (₹)", ops: [["gte", "at least"], ["lte", "at most"]], value: "number" },
  birthday_month: { label: "Birthday", ops: [["current", "this month"], ["next", "next month"]], value: null },
  loyalty_member: { label: "Rewards member", ops: [["is", "is"]], value: "bool" },
  marketing_consent: { label: "Agreed to offers", ops: [["is", "is"]], value: "bool" },
  branch: { label: "Has visited branch", ops: [["visited", "is"]], value: "branch" },
  upcoming_reservation: { label: "Upcoming reservation", ops: [["is", "is"]], value: "bool" },
};

const toRule = (c: Cond) => {
  const f = FIELDS[c.field];
  if (f.value === null) return { field: c.field, op: c.op };
  if (f.value === "bool") return { field: c.field, op: c.op, value: c.value === true || c.value === "true" };
  if (c.field === "verified_spend") return { field: c.field, op: c.op, value: Math.round(Number(c.value) * 100) };
  if (f.value === "number") return { field: c.field, op: c.op, value: Number(c.value) };
  return { field: c.field, op: c.op, value: c.value };
};

export function SegmentBuilder({ branches }: { branches: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [conds, setConds] = useState<Cond[]>([{ field: "last_visit_days", op: "gte", value: 30 }]);
  const [count, setCount] = useState<number | null>(null);
  const [counting, start] = useTransition();

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      start(async () => {
        const r = await countSegment({ rules: { match: "all", conditions: conds.map(toRule) } as never });
        setCount(r.ok ? r.data.count : null);
      });
    }, 350);
    return () => clearTimeout(t);
  }, [conds, open]);

  const set = (i: number, patch: Partial<Cond>) => setConds((all) => all.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  return (
    <Dialog title="New segment" description="Guests matching every rule. Only recorded data is used: verified visits and spend, and what guests shared." wide open={open} onOpenChange={setOpen} trigger={<Button size="sm"><Plus className="size-3.5" strokeWidth={1.5} />New segment</Button>}>
      <ActionForm action={saveSegment} extra={{ rules: { match: "all", conditions: conds.map(toRule) } }} success="Segment saved" onSuccess={() => setOpen(false)} className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field name="name" label="Name">{(p) => <Input {...p} name="name" placeholder="Regulars gone quiet" required />}</Field>
          <Field name="description" label="Description" optional>{(p) => <Input {...p} name="description" />}</Field>
        </div>
        <ul className="flex flex-col gap-2">
          {conds.map((c, i) => {
            const f = FIELDS[c.field];
            return (
              <li key={i} className="flex flex-wrap items-center gap-2 rounded-[10px] bg-raised p-2">
                <Select aria-label="Field" value={c.field} onChange={(e) => { const nf = FIELDS[e.target.value]; set(i, { field: e.target.value, op: nf.ops[0][0], value: nf.value === "bool" ? true : nf.value === "branch" ? branches[0]?.id : nf.value === "number" ? 1 : undefined }); }} className="w-[200px]">
                  {Object.entries(FIELDS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </Select>
                <Select aria-label="Condition" value={c.op} onChange={(e) => set(i, { op: e.target.value })} className="w-[210px]">
                  {f.ops.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </Select>
                {f.value === "number" && <Input aria-label="Value" type="number" min={0} value={String(c.value ?? "")} onChange={(e) => set(i, { value: e.target.value })} className="tnum w-[100px]" />}
                {f.value === "bool" && <Select aria-label="Value" value={String(c.value)} onChange={(e) => set(i, { value: e.target.value === "true" })} className="w-[100px]"><option value="true">Yes</option><option value="false">No</option></Select>}
                {f.value === "branch" && <Select aria-label="Branch" value={String(c.value)} onChange={(e) => set(i, { value: e.target.value })} className="w-[180px]">{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select>}
                {f.unit && <span className="text-[13px] text-fg-3">{f.unit}</span>}
                {conds.length > 1 && <IconButton label="Remove rule" type="button" onClick={() => setConds((all) => all.filter((_, j) => j !== i))} className="ml-auto"><X className="size-4" strokeWidth={1.5} /></IconButton>}
              </li>
            );
          })}
        </ul>
        <div className="flex items-center justify-between">
          <Button type="button" size="sm" variant="ghost" disabled={conds.length >= 8} onClick={() => setConds((all) => [...all, { field: "visit_count", op: "gte", value: 2 }])}><Plus className="size-3.5" strokeWidth={1.5} />Add rule</Button>
          <span className="tnum text-[13px] text-fg-2" aria-live="polite">{counting ? "Counting…" : count === null ? "" : `${count} guests match now`}</span>
        </div>
        <SubmitButton className="self-end">Save segment</SubmitButton>
      </ActionForm>
    </Dialog>
  );
}

type Preview = { inSegment: number; noPhone: number; noConsent: number; withdrawn: number; eligible: number; purpose: string; templateStatus: string };

export function NewCampaign({ templates, segments }: { templates: { id: string; name: string; category: string; providerStatus: string }[]; segments: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? "");
  const [segmentId, setSegmentId] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loading, start] = useTransition();
  useEffect(() => {
    if (!open || !templateId) return;
    start(async () => {
      const r = await previewCampaign({ templateId, segmentId });
      setPreview(r.ok ? r.data : null);
    });
  }, [open, templateId, segmentId]);
  return (
    <Dialog title="New campaign" description="Drafts need approval before they send. Guests without consent for this kind of message are excluded automatically." open={open} onOpenChange={setOpen} wide trigger={<Button variant="primary"><Plus className="size-4" strokeWidth={1.5} />New campaign</Button>}>
      <ActionForm action={createCampaign} extra={{ templateId, segmentId }} success="Draft created" onSuccess={() => setOpen(false)} className="flex flex-col gap-4">
        <Field name="name" label="Campaign name">{(p) => <Input {...p} name="name" placeholder="Diwali sweets week" required />}</Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-[13px] font-medium">Template
            <Select value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.category}{t.providerStatus === "approved" ? "" : ", not approved"})</option>)}
            </Select>
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] font-medium">Audience
            <Select value={segmentId} onChange={(e) => setSegmentId(e.target.value)}>
              <option value="">All guests</option>
              {segments.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </label>
        </div>
        <div className="rounded-[12px] border border-line p-4" aria-live="polite">
          {loading || !preview ? (
            <p className="text-[13px] text-fg-3">Counting recipients…</p>
          ) : (
            <div className="flex flex-wrap items-end gap-6">
              <div><p className="text-[12px] text-fg-3">Will receive</p><p className="tnum text-[28px] font-medium leading-8">{preview.eligible}</p></div>
              <dl className="grid grid-cols-3 gap-4 text-[13px]">
                <div><dt className="text-fg-3">In audience</dt><dd className="tnum">{preview.inSegment}</dd></div>
                <div><dt className="text-fg-3">No {preview.purpose === "marketing" ? "offers" : "updates"} consent</dt><dd className="tnum">{preview.noConsent}</dd></div>
                <div><dt className="text-fg-3">Opted out</dt><dd className="tnum">{preview.withdrawn}</dd></div>
              </dl>
              {preview.templateStatus !== "approved" && <p className="w-full text-[12px] text-warning">This template is not approved in WhatsApp Manager yet, so messages would be skipped. Sync approval on the WhatsApp page.</p>}
            </div>
          )}
        </div>
        <SubmitButton className="self-end">Create draft</SubmitButton>
      </ActionForm>
    </Dialog>
  );
}

export function CampaignActions({ id, status, approved, canApprove, today }: { id: string; status: string; approved: boolean; canApprove: boolean; today: string }) {
  const { run, pending } = useAction();
  const [later, setLater] = useState(false);
  if (status !== "draft" && status !== "scheduled") return null;
  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      {status === "draft" && canApprove && !approved && <Button size="sm" loading={pending} onClick={() => run(() => approveCampaign({ id }), { success: "Approved" })}>Approve</Button>}
      {status === "draft" && canApprove && approved && (
        later ? (
          <ActionForm action={scheduleCampaign} extra={{ id, when: "later" }} success="Scheduled" className="flex items-center gap-1">
            <Input name="date" type="date" defaultValue={today} aria-label="Date" className="h-8 w-[140px]" />
            <Input name="time" type="time" defaultValue="11:00" aria-label="Time" className="h-8 w-[100px]" />
            <SubmitButton size="sm">Schedule</SubmitButton>
          </ActionForm>
        ) : (
          <>
            <ConfirmDialog trigger={<Button size="sm" variant="primary" loading={pending}>Send now</Button>} title="Send this campaign now?" body="Messages are queued for every eligible guest and delivered within a few minutes. This cannot be undone." confirmLabel="Send now" onConfirm={() => run(() => scheduleCampaign({ id, when: "now" }), { success: "Queued for sending" })} />
            <Button size="sm" variant="ghost" onClick={() => setLater(true)}>Schedule</Button>
          </>
        )
      )}
      <Button size="sm" variant="quiet-danger" loading={pending} onClick={() => run(() => cancelCampaign({ id }), { success: "Campaign cancelled" })}>Cancel</Button>
      {!canApprove && !approved && <span className="text-[12px] text-fg-3">Waiting for approval</span>}
    </div>
  );
}
