import type { Metadata } from "next";
import { asc, eq } from "drizzle-orm";
import { schema, withTenant } from "@/server/db";
import { publicFileUrl } from "@/server/lib/storage";
import { loadPortal, loadTableContext } from "@/server/portal";
import { Track } from "../track";
import { MenuView, type MenuCategory } from "./menu-view";

export const metadata: Metadata = { title: "Menu" };

export default async function PortalMenu({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const portal = (await loadPortal(slug))!;
  const table = await loadTableContext(slug, portal.restaurant.id);
  const branchId = table?.branchId ?? (portal.branches.length === 1 ? portal.branches[0].id : null);

  const data = await withTenant(portal.restaurant.id, async (tx) => ({
    categories: await tx.select().from(schema.menuCategories).where(eq(schema.menuCategories.isActive, true)).orderBy(asc(schema.menuCategories.sort), asc(schema.menuCategories.name)),
    items: await tx.select().from(schema.menuItems).orderBy(asc(schema.menuItems.sort), asc(schema.menuItems.name)),
    variants: await tx.select().from(schema.menuItemVariants).orderBy(asc(schema.menuItemVariants.sort)),
    overrides: branchId ? await tx.select().from(schema.menuItemBranchOverrides).where(eq(schema.menuItemBranchOverrides.branchId, branchId)) : [],
  }));

  const override = new Map(data.overrides.map((o) => [o.itemId, o]));
  const categories: MenuCategory[] = data.categories
    .filter((c) => !c.branchIds?.length || !branchId || c.branchIds.includes(branchId))
    .map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description,
      items: data.items
        .filter((i) => i.categoryId === c.id)
        .map((i) => {
          const o = override.get(i.id);
          return {
            id: i.id,
            name: i.name,
            description: i.description,
            priceMinor: o?.priceMinor ?? i.priceMinor,
            image: publicFileUrl(i.imageFileId),
            diet: i.diet,
            allergens: i.allergens,
            tags: i.tags,
            popular: i.isPopular,
            recommended: i.isRecommended,
            available: (o?.isAvailable ?? true) && i.isAvailable,
            variants: data.variants.filter((v) => v.itemId === i.id).map((v) => ({ id: v.id, name: v.name, priceMinor: v.priceMinor })),
          };
        }),
    }))
    .filter((c) => c.items.length > 0);

  return (
    <>
      <Track slug={slug} type="menu.view" />
      <MenuView restaurantName={portal.restaurant.name} currency={portal.restaurant.currency} categories={categories} />
    </>
  );
}
