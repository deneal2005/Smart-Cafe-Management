import type { Metadata } from "next";
import { asc } from "drizzle-orm";
import { BookOpen, ExternalLink, Plus } from "lucide-react";
import { requireRestaurant } from "@/server/auth/context";
import { schema, withTenant } from "@/server/db";
import { publicFileUrl } from "@/server/lib/storage";
import { Button } from "@/components/ui/button";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/surface";
import { DIET } from "@/lib/menu-labels";
import { cn, formatMoney } from "@/lib/utils";
import { DietMark } from "@/app/r/[slug]/menu/menu-view";
import { gate } from "../guard";
import { AvailabilityToggle, CategoryControls, CategoryDialog, ItemDialog, type Item } from "./client";

export const metadata: Metadata = { title: "Menu" };

export default async function MenuPage() {
  const ctx = await requireRestaurant();
  const blocked = gate(ctx, ["menu.manage", "menu.availability"]);
  if (blocked) return blocked;
  const canEdit = ctx.can("menu.manage");
  const data = await withTenant(ctx.restaurant.id, async (tx) => ({
    categories: await tx.select().from(schema.menuCategories).orderBy(asc(schema.menuCategories.sort), asc(schema.menuCategories.name)),
    items: await tx.select().from(schema.menuItems).orderBy(asc(schema.menuItems.sort), asc(schema.menuItems.name)),
    variants: await tx.select().from(schema.menuItemVariants).orderBy(asc(schema.menuItemVariants.sort)),
    overrides: await tx.select().from(schema.menuItemBranchOverrides),
    branches: await tx.select({ id: schema.branches.id, name: schema.branches.name }).from(schema.branches).orderBy(asc(schema.branches.createdAt)),
  }));
  const items: Item[] = data.items.map((i) => ({
    ...i,
    variants: data.variants.filter((v) => v.itemId === i.id),
    overrides: data.overrides.filter((o) => o.itemId === i.id),
  }));
  const money = (m: number) => formatMoney(m, ctx.restaurant.currency);

  return (
    <>
      <PageHeader
        title="Menu"
        description={`${data.items.length} dishes in ${data.categories.length} categories. Changes show on the portal immediately.`}
        actions={
          <>
            <Button asChild><a href={`/r/${ctx.restaurant.slug}/menu`} target="_blank" rel="noreferrer"><ExternalLink className="size-4" strokeWidth={1.5} />Preview</a></Button>
            {canEdit && <CategoryDialog trigger={<Button>Add category</Button>} />}
            {canEdit && data.categories.length > 0 && (
              <ItemDialog categories={data.categories} branches={data.branches} trigger={<Button variant="primary"><Plus className="size-4" strokeWidth={1.5} />Add dish</Button>} />
            )}
          </>
        }
      />
      {data.categories.length === 0 ? (
        <Card>
          <EmptyState icon={<BookOpen />} title="Start with a category" action={canEdit && <CategoryDialog trigger={<Button variant="primary">Add category</Button>} />}>
            For example Breakfast, Coffee or Desserts. Then add dishes with photos, prices and dietary details.
          </EmptyState>
        </Card>
      ) : (
        <div className="flex flex-col gap-5">
          {data.categories.map((c, ci) => {
            const list = items.filter((i) => i.categoryId === c.id);
            return (
              <Card key={c.id}>
                <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <h2 className="truncate text-[15px] font-medium">{c.name}</h2>
                    <span className="tnum font-mono text-[12px] text-fg-3">{list.length}</span>
                    {!c.isActive && <Badge>Hidden</Badge>}
                  </div>
                  {canEdit && <CategoryControls category={c} first={ci === 0} last={ci === data.categories.length - 1} empty={list.length === 0} />}
                </div>
                {list.length === 0 ? (
                  <p className="px-5 py-4 text-[13px] text-fg-3">No dishes yet.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {list.map((i) => (
                      <li key={i.id} className={cn("flex items-center gap-4 px-5 py-2.5", !i.isAvailable && "bg-bg/60")}>
                        <div className="size-11 shrink-0 overflow-hidden rounded-[8px] bg-raised">
                          {i.imageFileId && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={publicFileUrl(i.imageFileId)!} alt="" className="size-full object-cover" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-2 text-[14px]">
                            <DietMark diet={i.diet as never} />
                            <span className={cn("truncate font-medium", !i.isAvailable && "text-fg-3")}>{i.name}</span>
                            {i.isPopular && <Badge>Popular</Badge>}
                            {i.isRecommended && <Badge tone="accent">Recommended</Badge>}
                          </p>
                          <p className="mt-0.5 truncate text-[12px] text-fg-3">
                            {i.diet ? DIET[i.diet as keyof typeof DIET] : "Diet not stated"}
                            {" · "}
                            {i.allergens.length ? `${i.allergens.length} allergens declared` : "No allergen info"}
                            {i.variants.length > 0 && ` · ${i.variants.length} options`}
                          </p>
                        </div>
                        <span className="tnum w-[84px] text-right text-[14px]">{money(i.priceMinor)}</span>
                        <span className="flex w-[110px] items-center justify-end gap-2 text-[12px] text-fg-3">
                          {i.isAvailable ? "Available" : "Sold out"}
                          <AvailabilityToggle id={i.id} available={i.isAvailable} name={i.name} />
                        </span>
                        {canEdit && <ItemDialog item={i} categories={data.categories} branches={data.branches} trigger={<Button size="sm" variant="ghost">Edit</Button>} />}
                      </li>
                    ))}
                  </ul>
                )}
                {canEdit && (
                  <div className="border-t border-line px-3 py-2">
                    <ItemDialog categories={data.categories} branches={data.branches} defaultCategoryId={c.id} trigger={<Button size="sm" variant="ghost"><Plus className="size-3.5" strokeWidth={1.5} />Add dish to {c.name}</Button>} />
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
