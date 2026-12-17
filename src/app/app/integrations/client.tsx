"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { ActionForm, Field, Input, SubmitButton, useAction } from "@/components/ui/form";
import { disconnectWhatsApp, saveWhatsApp, testWhatsApp } from "./actions";

export function CopyValue({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium">{label}</span>
      <div className="flex gap-2">
        <Input readOnly value={value} aria-label={label} className="font-mono text-[12px]" onFocus={(e) => e.currentTarget.select()} />
        <Button type="button" onClick={async () => { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500); }} aria-label={`Copy ${label}`}>
          {done ? <Check className="size-4 text-positive" strokeWidth={1.5} /> : <Copy className="size-4" strokeWidth={1.5} />}
        </Button>
      </div>
    </div>
  );
}

export function WhatsAppForm({ initial, hasToken, hasAppSecret }: { initial: { phoneNumberId: string; wabaId: string }; hasToken: boolean; hasAppSecret: boolean }) {
  return (
    <ActionForm action={saveWhatsApp} success="Saved. Now test the connection." className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="phoneNumberId" label="Phone number ID" hint="WhatsApp Manager → API setup">{(p) => <Input {...p} name="phoneNumberId" defaultValue={initial.phoneNumberId} inputMode="numeric" className="font-mono" required />}</Field>
        <Field name="wabaId" label="WhatsApp Business Account ID" optional hint="Needed to sync template approvals">{(p) => <Input {...p} name="wabaId" defaultValue={initial.wabaId} inputMode="numeric" className="font-mono" />}</Field>
      </div>
      <Field name="accessToken" label="Access token" hint={hasToken ? "A token is stored, encrypted. Leave empty to keep it." : "Use a permanent System User token with whatsapp_business_messaging."}>
        {(p) => <Input {...p} name="accessToken" type="password" autoComplete="off" placeholder={hasToken ? "••••••••  stored" : ""} />}
      </Field>
      <Field name="appSecret" label="Meta app secret" hint={hasAppSecret ? "Stored. Leave empty to keep it." : "Used to verify that webhooks really come from Meta."}>
        {(p) => <Input {...p} name="appSecret" type="password" autoComplete="off" placeholder={hasAppSecret ? "••••••••  stored" : ""} />}
      </Field>
      <SubmitButton className="self-start">Save details</SubmitButton>
    </ActionForm>
  );
}

export function ConnectionButtons({ canTest, connected }: { canTest: boolean; connected: boolean }) {
  const { run, pending } = useAction();
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="primary"
        disabled={!canTest}
        loading={pending}
        onClick={() =>
          run(() => testWhatsApp({}), {
            onSuccess: (d) => {
              const r = d as { ok: boolean; error?: string; displayNumber?: string; verifiedName?: string };
              if (r.ok) toast.success(`Connected to ${r.verifiedName || "WhatsApp"} (${r.displayNumber})`);
              else toast.error(`Connection failed: ${r.error}`);
            },
          })
        }
      >
        Test connection
      </Button>
      {connected && (
        <ConfirmDialog
          trigger={<Button variant="quiet-danger">Disconnect</Button>}
          title="Disconnect WhatsApp?"
          body="Stored credentials are deleted. Queued and future messages will be skipped and logged as not sent until you connect again."
          confirmLabel="Disconnect"
          danger
          onConfirm={() => run(() => disconnectWhatsApp({}), { success: "WhatsApp disconnected" })}
        />
      )}
    </div>
  );
}
