import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { and, asc, eq, gt, sql } from "drizzle-orm";
import { db, schema, withTenant } from "@/server/db";
import { sha256 } from "@/server/lib/crypto";

export const tableCookie = (slug: string) => `pt_${slug}`.slice(0, 60);
export const customerCookie = (slug: string) => `pc_${slug}`.slice(0, 60);

/** Public restaurant data for the portal, resolved by slug. Null when unknown. */
export const loadPortal = cache(async (slug: string) => {
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) return null;
  const r = await db.execute<{ restaurant_id: string; status: string }>(sql`select * from portal_resolve_slug(${slug})`);
  const row = r.rows[0];
  if (!row) return null;
  return withTenant(row.restaurant_id, async (tx) => {
    const [restaurant] = await tx.select().from(schema.restaurants).where(eq(schema.restaurants.id, row.restaurant_id));
    const [settings] = await tx.select().from(schema.portalSettings);
    const [program] = await tx.select().from(schema.loyaltyPrograms);
    const branches = await tx.select().from(schema.branches).where(eq(schema.branches.isActive, true)).orderBy(asc(schema.branches.createdAt));
    return { restaurant, settings, program, branches };
  });
});
export type Portal = NonNullable<Awaited<ReturnType<typeof loadPortal>>>;

/** The table the guest scanned, if any (cookie set by /t/{code}). */
export const loadTableContext = cache(async (slug: string, restaurantId: string) => {
  const code = (await cookies()).get(tableCookie(slug))?.value;
  if (!code) return null;
  const r = await db.execute<{ restaurant_id: string; table_id: string | null; branch_id: string | null; is_active: boolean }>(
    sql`select * from portal_resolve_link(${code})`,
  );
  const link = r.rows[0];
  if (!link || link.restaurant_id !== restaurantId || !link.is_active) return null;
  return withTenant(restaurantId, async (tx) => {
    const [table] = link.table_id ? await tx.select().from(schema.diningTables).where(eq(schema.diningTables.id, link.table_id)) : [];
    const [branch] = link.branch_id ? await tx.select().from(schema.branches).where(eq(schema.branches.id, link.branch_id)) : [];
    return { code, tableId: table?.id ?? null, tableLabel: table?.label ?? null, branchId: branch?.id ?? null, branchName: branch?.name ?? null };
  });
});

/** The signed-in loyalty member on this device, if any. */
export const loadCustomer = cache(async (slug: string, restaurantId: string) => {
  const token = (await cookies()).get(customerCookie(slug))?.value;
  if (!token) return null;
  return withTenant(restaurantId, async (tx) => {
    const [row] = await tx
      .select({ customer: schema.customers, session: schema.customerSessions })
      .from(schema.customerSessions)
      .innerJoin(schema.customers, eq(schema.customers.id, schema.customerSessions.customerId))
      .where(and(eq(schema.customerSessions.tokenHash, sha256(token)), gt(schema.customerSessions.expiresAt, new Date())));
    if (!row || row.customer.anonymizedAt) return null;
    const [account] = await tx.select().from(schema.loyaltyAccounts).where(eq(schema.loyaltyAccounts.customerId, row.customer.id));
    return { customer: row.customer, verified: row.session.verified, account: account ?? null };
  });
});

export async function visitorId() {
  return (await cookies()).get("vid")?.value ?? (await headers()).get("x-visitor-id") ?? null;
}
