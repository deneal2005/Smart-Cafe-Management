"use client";

import { useState } from "react";
import { Check, Copy, Download, Nfc, Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { ActionForm, Field, Input, Select, SubmitButton, Switch, useAction } from "@/components/ui/form";
import { Chit } from "@/components/ui/surface";
import { TableCard } from "@/components/table-card";
import { createTable, regenerateCode, setLinkActive, updateTable } from "./actions";

type Table = { id: string; label: string; capacity: number; zone: string | null; reservable: boolean; isActive: boolean; status: "available" | "out_of_service" };
export type LinkInfo = { id: string; code: string; label: string; isActive: boolean; qrUrl: string; nfcUrl: string; scans30d: number };

function TableFields({ t }: { t?: Table }) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Field name="label" label="Table name or number">{(p) => <Input {...p} name="label" defaultValue={t?.label} placeholder="12" required />}</Field>
      <Field name="capacity" label="Seats">{(p) => <Input {...p} name="capacity" type="number" inputMode="numeric" min={1} max={50} defaultValue={t?.capacity ?? 4} className="tnum" />}</Field>
      <Field name="zone" label="Area" optional>{(p) => <Input {...p} name="zone" defaultValue={t?.zone ?? ""} placeholder="Terrace" />}</Field>
    </div>
  );
}

export function NewTableButton({ branchId }: { branchId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog title="Add a table" description="A QR code and NFC link are created with it." open={open} onOpenChange={setOpen} trigger={<Button variant="primary"><Plus className="size-4" strokeWidth={1.5} />Add table</Button>}>
      <ActionForm action={createTable} extra={{ branchId }} success="Table added" onSuccess={() => setOpen(false)} className="flex flex-col gap-4">
        <TableFields />
        <label className="flex items-center justify-between rounded-[10px] bg-raised px-3 py-2.5 text-[14px]">Can be booked online<Switch name="reservable" defaultChecked label="Can be booked online" /></label>
        <SubmitButton className="self-end">Add table</SubmitButton>
      </ActionForm>
    </Dialog>
  );
}

export function EditTableButton({ table }: { table: Table }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog title={`Table ${table.label}`} open={open} onOpenChange={setOpen} trigger={<Button size="sm" variant="ghost">Edit</Button>}>
      <ActionForm action={updateTable} extra={{ id: table.id }} success="Table saved" onSuccess={() => setOpen(false)} className="flex flex-col gap-4">
        <TableFields t={table} />
        <Field name="status" label="Status">
          {(p) => (
            <Select {...p} name="status" defaultValue={table.status}>
              <option value="available">In service</option>
              <option value="out_of_service">Out of service (not bookable)</option>
            </Select>
          )}
        </Field>
        <div className="flex flex-col gap-3 rounded-[10px] bg-raised px-3 py-3 text-[14px]">
          <label className="flex items-center justify-between">Can be booked online<Switch name="reservable" defaultChecked={table.reservable} label="Can be booked online" /></label>
          <label className="flex items-center justify-between">Table is in use<Switch name="isActive" defaultChecked={table.isActive} label="Table active" /></label>
        </div>
        <SubmitButton className="self-end">Save table</SubmitButton>
      </ActionForm>
    </Dialog>
  );
}

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium">{label}</span>
      <div className="flex gap-2">
        <Input readOnly value={value} className="font-mono text-[12px]" onFocus={(e) => e.currentTarget.select()} aria-label={label} />
        <Button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
          }}
          aria-label={`Copy ${label}`}
        >
          {copied ? <Check className="size-4 text-positive" strokeWidth={1.5} /> : <Copy className="size-4" strokeWidth={1.5} />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );
}

export function LinkDialog({ link, restaurantName, brandColor, logoUrl, tableLabel }: { link: LinkInfo; restaurantName: string; brandColor: string; logoUrl: string | null; tableLabel: string | null }) {
  const { pending, run } = useAction();
  return (
    <Dialog title={`${link.label} · QR and NFC`} wide trigger={<Button size="sm">QR & NFC</Button>}>
      <div className="grid gap-6 sm:grid-cols-[auto_1fr]">
        <div className="flex justify-center rounded-[14px] bg-sunken p-6">
          <TableCard restaurantName={restaurantName} brandColor={brandColor} logoUrl={logoUrl} tableLabel={tableLabel} qrSrc={`/api/qr/${link.id}?format=svg`} />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex items-center gap-2">
            <Chit>{link.code}</Chit>
            <span className="text-[13px] text-fg-2">{link.isActive ? `${link.scans30d} opens in the last 30 days` : "Deactivated: scans show a notice"}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="primary"><a href={`/api/qr/${link.id}?format=png&size=2048`}><Download className="size-4" strokeWidth={1.5} />PNG</a></Button>
            <Button asChild><a href={`/api/qr/${link.id}?format=svg`}><Download className="size-4" strokeWidth={1.5} />SVG</a></Button>
            <Button asChild><a href={link.qrUrl} target="_blank" rel="noreferrer">Preview destination</a></Button>
          </div>
          <CopyField label="QR link" value={link.qrUrl} />
          <CopyField label="NFC link" value={link.nfcUrl} />
          <details className="rounded-[10px] border border-line px-3 py-2.5 text-[13px] text-fg-2">
            <summary className="flex cursor-pointer items-center gap-2 font-medium text-fg"><Nfc className="size-4 text-fg-3" strokeWidth={1.5} />Program an NFC tag</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              <li>Use NTAG213/215/216 stickers or cards (most phones read them).</li>
              <li>Install an NFC writer app such as NXP TagWriter or NFC Tools on a phone with NFC.</li>
              <li>Write a single <em className="not-italic font-medium">URL / URI</em> record with the NFC link above.</li>
              <li>Lock the tag after testing so it cannot be overwritten at the table.</li>
              <li>Test with both an iPhone (XS or later) and an Android phone. Phones without NFC can scan the QR code instead.</li>
            </ol>
            <p className="mt-2">Browsers cannot write tags from this page; a phone app is needed for that step.</p>
          </details>
          <div className="mt-auto flex flex-wrap gap-2 border-t border-line pt-4">
            <ConfirmDialog
              trigger={<Button size="sm" variant="ghost" loading={pending}><RefreshCw className="size-3.5" strokeWidth={1.5} />Replace code</Button>}
              title="Replace this code?"
              body="The printed QR code and programmed NFC tags stop working right away. You will need to print and program new ones."
              confirmLabel="Replace code"
              danger
              onConfirm={() => run(() => regenerateCode({ linkId: link.id }), { success: "New code issued. Print the new card." })}
            />
            <Button
              size="sm"
              variant={link.isActive ? "quiet-danger" : "secondary"}
              loading={pending}
              onClick={() => run(() => setLinkActive({ linkId: link.id, active: !link.isActive }), { success: link.isActive ? "Link deactivated" : "Link activated" })}
            >
              {link.isActive ? "Deactivate" : "Activate"}
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

export function CopyButton({ value, label }: { value: string; label: string }) {
  return (
    <Button size="sm" variant="ghost" onClick={async () => { await navigator.clipboard.writeText(value); toast.success("Link copied"); }} aria-label={label}>
      <Copy className="size-3.5" strokeWidth={1.5} />Copy link
    </Button>
  );
}
