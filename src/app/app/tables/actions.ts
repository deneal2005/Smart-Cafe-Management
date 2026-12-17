"use server";

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { tenantAction } from "@/server/action";
import { schema } from "@/server/db";
import { DomainError } from "@/server/errors";
import { bool, int, optionalText, text, uuid } from "@/lib/fields";
import { audit } from "@/server/services/activity";
import { createLink, regenerateLink } from "@/server/services/links";

const tableFields = {
  label: text(20),
  capacity: int(1, 50),
  zone: optionalText(40),
  reservable: bool,
};

export const createTable = tenantAction(
  { permission: "tables.manage", schema: z.object({ branchId: uuid, ...tableFields }) },
  async (input, ctx) => {
    const [branch] = await ctx.tx.select().from(schema.branches).where(eq(schema.branches.id, input.branchId));
    if (!branch) throw new DomainError("Choose a branch.");
    const [dup] = await ctx.tx
      .select({ id: schema.diningTables.id })
      .from(schema.diningTables)
      .where(and(eq(schema.diningTables.branchId, branch.id), eq(schema.diningTables.label, input.label)));
    if (dup) throw new DomainError(`Table ${input.label} already exists at ${branch.name}.`, "duplicate", { label: ["Already used at this branch"] });
    const [table] = await ctx.tx.insert(schema.diningTables).values({ restaurantId: ctx.restaurant.id, ...input }).returning();
    await createLink(ctx.tx, { restaurantId: ctx.restaurant.id, scope: "table", branchId: branch.id, tableId: table.id, label: `Table ${table.label}` });
    await audit(ctx.tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: "table.created", targetType: "table", targetId: table.id });
    return { id: table.id };
  },
);

export const updateTable = tenantAction(
  {
    permission: "tables.manage",
    schema: z.object({ id: uuid, ...tableFields, isActive: bool, status: z.enum(["available", "out_of_service"]) }),
  },
  async ({ id, ...input }, ctx) => {
    const [t] = await ctx.tx.update(schema.diningTables).set(input).where(eq(schema.diningTables.id, id)).returning();
    if (!t) throw new DomainError("Table not found.");
    await ctx.tx.update(schema.portalLinks).set({ label: `Table ${t.label}` }).where(and(eq(schema.portalLinks.tableId, id), eq(schema.portalLinks.isActive, true)));
    await audit(ctx.tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: "table.updated", targetType: "table", targetId: id });
  },
);

export const regenerateCode = tenantAction({ permission: "tables.manage", schema: z.object({ linkId: uuid }) }, async ({ linkId }, ctx) => {
  const fresh = await regenerateLink(ctx.tx, linkId);
  if (!fresh) throw new DomainError("Link not found.");
  await audit(ctx.tx, {
    restaurantId: ctx.restaurant.id,
    actorUserId: ctx.user.id,
    action: "link.regenerated",
    targetType: "portal_link",
    targetId: linkId,
    metadata: { replacedBy: fresh.id },
  });
  return { code: fresh.code };
});

export const setLinkActive = tenantAction(
  { permission: "tables.manage", schema: z.object({ linkId: uuid, active: z.boolean() }) },
  async ({ linkId, active }, ctx) => {
    const [l] = await ctx.tx
      .update(schema.portalLinks)
      .set({ isActive: active, deactivatedAt: active ? null : new Date() })
      .where(eq(schema.portalLinks.id, linkId))
      .returning();
    if (!l) throw new DomainError("Link not found.");
    if (active && l.replacedById) throw new DomainError("This code was replaced. Use the new code instead.");
    await audit(ctx.tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: active ? "link.activated" : "link.deactivated", targetType: "portal_link", targetId: linkId });
  },
);
