"use client";

import { useState } from "react";
import { Star } from "lucide-react";
import { toast } from "sonner";
import { ActionForm, Field, Select, SubmitButton, Textarea, useAction } from "@/components/ui/form";
import { setFeedbackStatus, addFeedbackNote } from "./actions";

export function StatusSelect({ id, status }: { id: string; status: string }) {
  const [v, setV] = useState(status);
  const { run, pending } = useAction();
  return (
    <Select
      aria-label="Status"
      value={v}
      disabled={pending}
      onChange={(e) => {
        setV(e.target.value);
        run(() => setFeedbackStatus({ id, status: e.target.value as "new" }), { success: "Status updated" });
      }}
      className="h-8 w-[150px] text-[13px]"
    >
      <option value="new">New</option>
      <option value="under_review">Under review</option>
      <option value="in_progress">In progress</option>
      <option value="resolved">Resolved</option>
    </Select>
  );
}

export function NoteForm({ id, canReply }: { id: string; canReply: boolean }) {
  const [kind, setKind] = useState<"note" | "response">("note");
  return (
    <ActionForm
      action={addFeedbackNote}
      extra={{ id, kind }}
      resetOnSuccess
      onSuccess={(d) => {
        const r = d as { delivery: string; reason: string };
        if (r.delivery === "queued") toast.success("Reply queued on WhatsApp");
        else if (r.delivery === "not_sent") toast.warning(`Reply saved but not delivered. ${r.reason}`);
        else toast.success("Note added");
      }}
      className="flex flex-col gap-3"
    >
      <div role="radiogroup" className="flex gap-1 text-[13px]">
        {(["note", "response"] as const).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} disabled={k === "response" && !canReply} onClick={() => setKind(k)} className={`h-7 cursor-pointer rounded-[6px] px-2.5 disabled:cursor-not-allowed disabled:opacity-40 ${kind === k ? "bg-raised text-fg" : "text-fg-2"}`}>
            {k === "note" ? "Internal note" : "Reply to guest"}
          </button>
        ))}
      </div>
      <Field name="body" label={kind === "note" ? "Note for the team" : "Message to the guest"}>{(p) => <Textarea {...p} name="body" rows={3} required />}</Field>
      <SubmitButton size="sm" className="self-end">{kind === "note" ? "Add note" : "Send reply"}</SubmitButton>
    </ActionForm>
  );
}

export function StarRow({ value }: { value: number }) {
  return (
    <span className="inline-flex" aria-label={`${value} of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={`size-3.5 ${n <= value ? "fill-[#c58a00] text-[#c58a00]" : "text-line-strong"}`} strokeWidth={1.5} aria-hidden />
      ))}
    </span>
  );
}
