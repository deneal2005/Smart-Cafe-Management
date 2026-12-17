import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { and, asc, eq } from "drizzle-orm";
import { schema, withTenant, withUser } from "@/server/db";
import { loadEntitlements, type Entitlements, type Feature } from "@/server/entitlements";
import { FeatureLockedError, ForbiddenError } from "@/server/errors";
import { effectivePermissions, type Permission, type Role } from "./permissions";
import { getSession, setActiveRestaurant } from "./session";

export type RestaurantContext = {
  user: { id: string; name: string; email: string; platformRole: string | null };
  sessionId: string;
  restaurant: typeof schema.restaurants.$inferSelect;
  membership: { id: string; role: Role; branchIds: string[] | null };
  permissions: Set<Permission>;
  entitlements: Entitlements;
  can: (p: Permission) => boolean;
  has: (f: Feature) => boolean;
};

export async function requireUser() {
  const s = await getSession();
  if (!s) redirect("/login");
  return s;
}

/** Memberships of the signed-in user across restaurants (for the switcher). */
export const listMyRestaurants = cache(async (userId: string) =>
  withUser(userId, (tx) =>
    tx
      .select({ id: schema.restaurants.id, name: schema.restaurants.name, role: schema.memberships.role })
      .from(schema.memberships)
      .innerJoin(schema.restaurants, eq(schema.restaurants.id, schema.memberships.restaurantId))
      .where(and(eq(schema.memberships.userId, userId), eq(schema.memberships.status, "active")))
      .orderBy(asc(schema.restaurants.name)),
  ),
);

async function loadContext(): Promise<RestaurantContext | null> {
  const s = await getSession();
  if (!s) return null;
  let restaurantId = s.session.activeRestaurantId;
  if (!restaurantId) {
    const mine = await listMyRestaurants(s.user.id);
    if (!mine[0]) return null;
    restaurantId = mine[0].id;
    await setActiveRestaurant(s.session.id, restaurantId);
  }
  const loaded = await withTenant(
    restaurantId,
    async (tx) => {
      const [row] = await tx
        .select({ restaurant: schema.restaurants, membership: schema.memberships })
        .from(schema.memberships)
        .innerJoin(schema.restaurants, eq(schema.restaurants.id, schema.memberships.restaurantId))
        .where(and(eq(schema.memberships.userId, s.user.id), eq(schema.memberships.status, "active")))
        .limit(1);
      if (!row) return null;
      return { ...row, entitlements: await loadEntitlements(tx, restaurantId) };
    },
    s.user.id,
  );
  if (!loaded) return null;
  const permissions = effectivePermissions(loaded.membership);
  return {
    user: { id: s.user.id, name: s.user.name, email: s.user.email, platformRole: s.user.platformRole },
    sessionId: s.session.id,
    restaurant: loaded.restaurant,
    membership: { id: loaded.membership.id, role: loaded.membership.role, branchIds: loaded.membership.branchIds },
    permissions,
    entitlements: loaded.entitlements,
    can: (p) => permissions.has(p),
    has: (f) => loaded.entitlements.features.has(f),
  };
}

export const getRestaurantContext = cache(loadContext);

/** For pages: redirects when signed out or without a restaurant. */
export async function requireRestaurant(): Promise<RestaurantContext> {
  await requireUser();
  const ctx = await getRestaurantContext();
  if (!ctx) redirect("/onboarding");
  return ctx;
}

export function assertCan(ctx: RestaurantContext, p: Permission | Permission[]) {
  const list = Array.isArray(p) ? p : [p];
  if (!list.every((x) => ctx.can(x))) throw new ForbiddenError();
}

export function assertFeature(ctx: RestaurantContext, f: Feature) {
  if (!ctx.has(f)) throw new FeatureLockedError(f);
}

/** Branch-restricted staff can only act on their branches. */
export function assertBranch(ctx: RestaurantContext, branchId: string | null | undefined) {
  if (branchId && ctx.membership.branchIds && !ctx.membership.branchIds.includes(branchId)) {
    throw new ForbiddenError("You do not have access to this branch.");
  }
}
