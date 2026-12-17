"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import { ImageUpload } from "@/components/image-upload";
import { Button, IconButton } from "@/components/ui/button";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { ActionForm, Field, Input, Select, SubmitButton, Switch, Textarea, useAction } from "@/components/ui/form";
import { ALLERGENS, DIET, TAGS } from "@/lib/menu-labels";
import { deleteCategory, deleteItem, moveCategory, saveCategory, saveItem, setAvailability } from "./actions";

type Category = { id: string; name: string; description: string | null; isActive: boolean };
export type Item = {
  id: string;
  categoryId: string;
  name: string;
  description: string | null;
  priceMinor: number;
  imageFileId: string | null;
  diet: string | null;
  allergens: string[];
  tags: string[];
  isPopular: boolean;
  isRecommended: boolean;
  isAvailable: boolean;
  variants: { name: string; priceMinor: number }[];
  overrides: { branchId: string; priceMinor: number | null; isAvailable: boolean | null }[];
};

const rupees = (m: number) => (m / 100).toFixed(m % 100 ? 2 : 0);

export function CategoryDialog({ category, trigger }: { category?: Category; trigger: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog title={category ? `Edit ${category.name}` : "Add a category"} open={open} onOpenChange={setOpen} trigger={trigger}>
      <ActionForm action={saveCategory} extra={{ id: category?.id ?? "" }} success="Category saved" onSuccess={() => setOpen(false)} className="flex flex-col gap-4">
        <Field name="name" label="Name">{(p) => <Input {...p} name="name" defaultValue={category?.name} placeholder="South Indian breakfast" required />}</Field>
        <Field name="description" label="Description" optional>{(p) => <Input {...p} name="description" defaultValue={category?.description ?? ""} placeholder="Served till 11:30 am" />}</Field>
        <label className="flex items-center justify-between rounded-[10px] bg-raised px-3 py-2.5 text-[14px]">Show on the menu<Switch name="isActive" defaultChecked={category?.isActive ?? true} label="Show on the menu" /></label>
        <SubmitButton className="self-end">Save category</SubmitButton>
      </ActionForm>
    </Dialog>
  );
}

export function CategoryControls({ category, first, last, empty }: { category: Category; first: boolean; last: boolean; empty: boolean }) {
  const { pending, run } = useAction();
  return (
    <div className="flex items-center gap-0.5">
      <IconButton label="Move up" disabled={first || pending} onClick={() => run(() => moveCategory({ id: category.id, direction: "up" }))}><ArrowUp className="size-4" strokeWidth={1.5} /></IconButton>
      <IconButton label="Move down" disabled={last || pending} onClick={() => run(() => moveCategory({ id: category.id, direction: "down" }))}><ArrowDown className="size-4" strokeWidth={1.5} /></IconButton>
      <CategoryDialog category={category} trigger={<Button size="sm" variant="ghost">Edit</Button>} />
      {empty && (
        <ConfirmDialog
          trigger={<IconButton label="Delete category"><Trash2 className="size-4" strokeWidth={1.5} /></IconButton>}
          title={`Delete ${category.name}?`}
          body="The category is empty, so no dishes are affected."
          confirmLabel="Delete category"
          danger
          onConfirm={() => run(() => deleteCategory({ id: category.id }), { success: "Category deleted" })}
        />
      )}
    </div>
  );
}

export function AvailabilityToggle({ id, available, name }: { id: string; available: boolean; name: string }) {
  const [on, setOn] = useState(available);
  const { run } = useAction();
  return (
    <Switch
      label={`${name} available`}
      checked={on}
      onCheckedChange={(v) => {
        setOn(v);
        run(() => setAvailability({ id, isAvailable: v }), { success: v ? `${name} is back on` : `${name} marked sold out` });
      }}
    />
  );
}

export function ItemDialog({
  item,
  categories,
  branches,
  defaultCategoryId,
  trigger,
}: {
  item?: Item;
  categories: Category[];
  branches: { id: string; name: string }[];
  defaultCategoryId?: string;
  trigger: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [variants, setVariants] = useState(item?.variants.map((v) => ({ name: v.name, price: rupees(v.priceMinor) })) ?? []);
  const [overrides, setOverrides] = useState(
    branches.map((b) => {
      const o = item?.overrides.find((x) => x.branchId === b.id);
      return { branchId: b.id, price: o?.priceMinor != null ? rupees(o.priceMinor) : "", isAvailable: o?.isAvailable !== false };
    }),
  );
  const { run, pending } = useAction();
  return (
    <Dialog title={item ? `Edit ${item.name}` : "Add a dish"} side open={open} onOpenChange={setOpen} trigger={trigger}>
      <ActionForm
        action={saveItem}
        extra={{ id: item?.id ?? "", variants, overrides: branches.length > 1 ? overrides : [] }}
        success="Dish saved"
        onSuccess={() => setOpen(false)}
        className="flex flex-col gap-5"
      >
        <div className="grid gap-4 sm:grid-cols-[132px_1fr]">
          <ImageUpload name="imageFileId" purpose="menu" label="Photo" initialId={item?.imageFileId} />
          <div className="flex flex-col gap-4">
            <Field name="name" label="Name">{(p) => <Input {...p} name="name" defaultValue={item?.name} required />}</Field>
            <div className="grid grid-cols-2 gap-3">
              <Field name="price" label="Price (₹)">{(p) => <Input {...p} name="price" inputMode="decimal" defaultValue={item ? rupees(item.priceMinor) : ""} className="tnum" required />}</Field>
              <Field name="categoryId" label="Category">
                {(p) => (
                  <Select {...p} name="categoryId" defaultValue={item?.categoryId ?? defaultCategoryId}>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </Select>
                )}
              </Field>
            </div>
          </div>
        </div>
        <Field name="description" label="Description" optional>{(p) => <Textarea {...p} name="description" defaultValue={item?.description ?? ""} rows={3} />}</Field>
        <Field name="diet" label="Dietary type" hint="Leave as not stated unless you are sure. It is shown to guests as a mark next to the dish.">
          {(p) => (
            <Select {...p} name="diet" defaultValue={item?.diet ?? ""}>
              <option value="">Not stated</option>
              {Object.entries(DIET).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          )}
        </Field>
        <fieldset>
          <legend className="text-[13px] font-medium">Allergens this dish contains</legend>
          <p className="mt-0.5 text-[12px] text-fg-3">If none are ticked, guests are told allergen information was not provided.</p>
          <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3">
            {Object.entries(ALLERGENS).map(([k, v]) => (
              <label key={k} className="flex items-center gap-2 text-[14px]">
                <input type="checkbox" name="allergens[]" value={k} defaultChecked={item?.allergens.includes(k)} className="size-4 accent-[var(--accent)]" />{v}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="text-[13px] font-medium">Tags</legend>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5">
            {Object.entries(TAGS).map(([k, v]) => (
              <label key={k} className="flex items-center gap-2 text-[14px]">
                <input type="checkbox" name="tags[]" value={k} defaultChecked={item?.tags.includes(k)} className="size-4 accent-[var(--accent)]" />{v}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-col gap-2.5 rounded-[10px] bg-raised px-3 py-3 text-[14px]">
          <label className="flex items-center justify-between">Available today<Switch name="isAvailable" defaultChecked={item?.isAvailable ?? true} label="Available today" /></label>
          <label className="flex items-center justify-between">Mark as popular<Switch name="isPopular" defaultChecked={item?.isPopular} label="Popular" /></label>
          <label className="flex items-center justify-between">Recommend<Switch name="isRecommended" defaultChecked={item?.isRecommended} label="Recommended" /></label>
        </div>
        <section>
          <div className="flex items-center justify-between">
            <h3 className="text-[13px] font-medium">Sizes or options</h3>
            <Button type="button" size="sm" variant="ghost" onClick={() => setVariants((v) => [...v, { name: "", price: "" }])}><Plus className="size-3.5" strokeWidth={1.5} />Add</Button>
          </div>
          {variants.length === 0 ? (
            <p className="text-[12px] text-fg-3">For dishes like half and full plate. The guest sees each price.</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-2">
              {variants.map((v, i) => (
                <li key={i} className="flex items-center gap-2">
                  <Input aria-label="Option name" value={v.name} onChange={(e) => setVariants((all) => all.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="Half" />
                  <Input aria-label="Option price" value={v.price} inputMode="decimal" onChange={(e) => setVariants((all) => all.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} placeholder="₹" className="tnum w-[110px]" />
                  <IconButton label="Remove option" type="button" onClick={() => setVariants((all) => all.filter((_, j) => j !== i))}><X className="size-4" strokeWidth={1.5} /></IconButton>
                </li>
              ))}
            </ul>
          )}
        </section>
        {branches.length > 1 && (
          <section>
            <h3 className="text-[13px] font-medium">By branch</h3>
            <p className="text-[12px] text-fg-3">Leave price empty to use the main price.</p>
            <ul className="mt-2 divide-y divide-line rounded-[10px] border border-line">
              {overrides.map((o, i) => (
                <li key={o.branchId} className="flex items-center gap-3 px-3 py-2">
                  <span className="flex-1 text-[14px]">{branches.find((b) => b.id === o.branchId)?.name}</span>
                  <Input aria-label="Branch price" value={o.price} inputMode="decimal" placeholder="Same" onChange={(e) => setOverrides((all) => all.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} className="tnum h-8 w-[96px]" />
                  <Switch label="Sold at this branch" checked={o.isAvailable} onCheckedChange={(v) => setOverrides((all) => all.map((x, j) => (j === i ? { ...x, isAvailable: v } : x)))} />
                </li>
              ))}
            </ul>
          </section>
        )}
        <div className="flex items-center justify-between border-t border-line pt-4">
          {item ? (
            <ConfirmDialog
              trigger={<Button type="button" size="sm" variant="quiet-danger" loading={pending}>Delete dish</Button>}
              title={`Delete ${item.name}?`}
              body="It disappears from the menu right away. Use Available today instead if it is only sold out."
              confirmLabel="Delete dish"
              danger
              onConfirm={() => run(() => deleteItem({ id: item.id }), { success: "Dish deleted", onSuccess: () => setOpen(false) })}
            />
          ) : <span />}
          <SubmitButton>Save dish</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}
