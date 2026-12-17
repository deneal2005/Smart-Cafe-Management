"use server";

import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { tenantAction } from "@/server/action";
import { schema } from "@/server/db";
import { DomainError } from "@/server/errors";
import { ALLERGENS, TAGS } from "@/lib/menu-labels";
import { bool, money, optionalText, optionalUuid, stringArray, text, uuid } from "@/lib/fields";
import { audit } from "@/server/services/activity";

export const saveCategory = tenantAction(
  { permission: "menu.manage", schema: z.object({ id: optionalUuid, name: text(60), description: optionalText(200), isActive: bool }) },
  async ({ id, ...v }, ctx) => {
    if (id) {
      const r = await ctx.tx.update(schema.menuCategories).set(v).where(eq(schema.menuCategories.id, id)).returning();
      if (!r.length) throw new DomainError("Category not found.");
      return { id };
    }
    const [{ max }] = await ctx.tx.select({ max: sql<number>`coalesce(max(${schema.menuCategories.sort}), 0)::int` }).from(schema.menuCategories);
    const [c] = await ctx.tx.insert(schema.menuCategories).values({ restaurantId: ctx.restaurant.id, ...v, sort: max + 10 }).returning();
    return { id: c.id };
  },
);

/** Swap order with the neighbour above or below. */
export const moveCategory = tenantAction(
  { permission: "menu.manage", schema: z.object({ id: uuid, direction: z.enum(["up", "down"]) }) },
  async ({ id, direction }, ctx) => {
    const all = await ctx.tx.select().from(schema.menuCategories).orderBy(asc(schema.menuCategories.sort), asc(schema.menuCategories.name));
    const i = all.findIndex((c) => c.id === id);
    const j = direction === "up" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= all.length) return;
    const order = all.map((c) => c.id);
    [order[i], order[j]] = [order[j], order[i]];
    for (const [n, cid] of order.entries()) {
      await ctx.tx.update(schema.menuCategories).set({ sort: (n + 1) * 10 }).where(eq(schema.menuCategories.id, cid));
    }
  },
);

export const deleteCategory = tenantAction({ permission: "menu.manage", schema: z.object({ id: uuid }) }, async ({ id }, ctx) => {
  const [{ n }] = await ctx.tx.select({ n: sql<number>`count(*)::int` }).from(schema.menuItems).where(eq(schema.menuItems.categoryId, id));
  if (n > 0) throw new DomainError("Move or delete the dishes in this category first.");
  await ctx.tx.delete(schema.menuCategories).where(eq(schema.menuCategories.id, id));
});

const allergen = z.enum(Object.keys(ALLERGENS) as [string, ...string[]]);
const tag = z.enum(Object.keys(TAGS) as [string, ...string[]]);

export const saveItem = tenantAction(
  {
    permission: "menu.manage",
    schema: z.object({
      id: optionalUuid,
      categoryId: uuid,
      name: text(80),
      description: optionalText(400),
      price: money,
      imageFileId: optionalUuid,
      diet: z.enum(["", "veg", "non_veg", "egg", "vegan"]).transform((v) => (v === "" ? null : v)),
      allergens: stringArray.pipe(z.array(allergen)),
      tags: stringArray.pipe(z.array(tag)),
      isPopular: bool,
      isRecommended: bool,
      isAvailable: bool,
      variants: z.array(z.object({ name: text(40), price: money })).max(8).default([]),
      overrides: z
        .array(z.object({ branchId: uuid, price: z.string().optional(), isAvailable: z.boolean() }))
        .default([]),
    }),
  },
  async (input, ctx) => {
    const { tx } = ctx;
    const [cat] = await tx.select({ id: schema.menuCategories.id }).from(schema.menuCategories).where(eq(schema.menuCategories.id, input.categoryId));
    if (!cat) throw new DomainError("Choose a category.");
    if (input.imageFileId) {
      const [f] = await tx.select({ id: schema.files.id }).from(schema.files).where(eq(schema.files.id, input.imageFileId));
      if (!f) throw new DomainError("Upload the photo again.");
    }
    const values = {
      categoryId: input.categoryId,
      name: input.name,
      description: input.description,
      priceMinor: input.price,
      imageFileId: input.imageFileId ?? null,
      diet: input.diet,
      allergens: input.allergens,
      tags: input.tags,
      isPopular: input.isPopular,
      isRecommended: input.isRecommended,
      isAvailable: input.isAvailable,
      updatedAt: new Date(),
    };
    let itemId = input.id;
    if (itemId) {
      const r = await tx.update(schema.menuItems).set(values).where(eq(schema.menuItems.id, itemId)).returning();
      if (!r.length) throw new DomainError("Dish not found.");
    } else {
      const [{ max }] = await tx
        .select({ max: sql<number>`coalesce(max(${schema.menuItems.sort}), 0)::int` })
        .from(schema.menuItems)
        .where(eq(schema.menuItems.categoryId, input.categoryId));
      const [row] = await tx.insert(schema.menuItems).values({ ...values, restaurantId: ctx.restaurant.id, sort: max + 10 }).returning();
      itemId = row.id;
    }
    await tx.delete(schema.menuItemVariants).where(eq(schema.menuItemVariants.itemId, itemId));
    if (input.variants.length) {
      await tx.insert(schema.menuItemVariants).values(
        input.variants.map((v, i) => ({ restaurantId: ctx.restaurant.id, itemId: itemId!, name: v.name, priceMinor: v.price, sort: i })),
      );
    }
    const branchIds = input.overrides.map((o) => o.branchId);
    const valid = branchIds.length
      ? (await tx.select({ id: schema.branches.id }).from(schema.branches).where(inArray(schema.branches.id, branchIds))).map((b) => b.id)
      : [];
    await tx.delete(schema.menuItemBranchOverrides).where(eq(schema.menuItemBranchOverrides.itemId, itemId));
    const rows = input.overrides
      .filter((o) => valid.includes(o.branchId))
      .map((o) => {
        const price = o.price?.trim() ? money.parse(o.price.trim()) : null;
        return { restaurantId: ctx.restaurant.id, itemId: itemId!, branchId: o.branchId, priceMinor: price, isAvailable: o.isAvailable ? null : false };
      })
      .filter((o) => o.priceMinor !== null || o.isAvailable === false);
    if (rows.length) await tx.insert(schema.menuItemBranchOverrides).values(rows);
    await audit(tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: input.id ? "menu.item_updated" : "menu.item_created", targetType: "menu_item", targetId: itemId, metadata: { priceMinor: input.price } });
    return { id: itemId };
  },
);

/** Sold-out toggle, allowed for floor staff with menu.availability. */
export const setAvailability = tenantAction(
  { permission: ["menu.availability"], schema: z.object({ id: uuid, isAvailable: z.boolean() }) },
  async ({ id, isAvailable }, ctx) => {
    const r = await ctx.tx.update(schema.menuItems).set({ isAvailable, updatedAt: new Date() }).where(eq(schema.menuItems.id, id)).returning();
    if (!r.length) throw new DomainError("Dish not found.");
    await audit(ctx.tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: isAvailable ? "menu.item_available" : "menu.item_sold_out", targetType: "menu_item", targetId: id });
  },
);

export const deleteItem = tenantAction({ permission: "menu.manage", schema: z.object({ id: uuid }) }, async ({ id }, ctx) => {
  await ctx.tx.delete(schema.menuItems).where(and(eq(schema.menuItems.id, id)));
  await audit(ctx.tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: "menu.item_deleted", targetType: "menu_item", targetId: id });
});
