"use server";

import { and, count, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { tenantAction } from "@/server/action";
import { db, schema } from "@/server/db";
import { env } from "@/server/env";
import { DomainError, ForbiddenError } from "@/server/errors";
import { hashPassword, randomToken, sha256 } from "@/server/lib/crypto";
import { PERMISSIONS, type Role } from "@/server/auth/permissions";
import { stringArray, text, uuid } from "@/lib/fields";
import { audit } from "@/server/services/activity";

const role = z.enum(["owner", "manager", "marketing", "reception", "staff", "analyst"]);
const perms = stringArray.pipe(z.array(z.enum(Object.keys(PERMISSIONS) as [string, ...string[]])));

function guardRole(actorRole: Role, target: Role) {
  if (target === "owner" && actorRole !== "owner") throw new ForbiddenError("Only an owner can make someone an owner.");
}

/**
 * Adds a team member. Existing accounts are added directly; new people get a one-time link to set
 * a password (valid 7 days). No email is sent: the link is shown to share it yourself.
 */
export const inviteStaff = tenantAction(
  { permission: "staff.manage", schema: z.object({ email: z.email("Enter a valid email"), name: text(80), role, branchIds: stringArray }) },
  async (v, ctx) => {
    guardRole(ctx.membership.role, v.role);
    const [{ n }] = await ctx.tx.select({ n: count() }).from(schema.memberships).where(ne(schema.memberships.status, "disabled"));
    if (n >= ctx.entitlements.limits.staff) throw new DomainError(`Your plan allows ${ctx.entitlements.limits.staff} team members.`);
    const email = v.email.toLowerCase();
    let [user] = await db.select().from(schema.users).where(sql`lower(${schema.users.email}) = ${email}`);
    let inviteUrl: string | null = null;
    if (!user) {
      [user] = await db.insert(schema.users).values({ email, name: v.name, passwordHash: await hashPassword(randomToken(32)) }).returning();
      const token = randomToken();
      await db.insert(schema.passwordResetTokens).values({ tokenHash: sha256(token), userId: user.id, expiresAt: new Date(Date.now() + 7 * 86_400_000) });
      inviteUrl = `${env().APP_URL}/reset-password/${token}`;
    }
    const branches = (await ctx.tx.select({ id: schema.branches.id }).from(schema.branches)).map((b) => b.id);
    const branchIds = v.branchIds.filter((b) => branches.includes(b));
    const [existing] = await ctx.tx.select().from(schema.memberships).where(eq(schema.memberships.userId, user.id));
    if (existing && existing.status !== "disabled") throw new DomainError("This person is already on your team.");
    if (existing) {
      await ctx.tx.update(schema.memberships).set({ role: v.role, status: "active", branchIds: branchIds.length ? branchIds : null }).where(eq(schema.memberships.id, existing.id));
    } else {
      await ctx.tx.insert(schema.memberships).values({ restaurantId: ctx.restaurant.id, userId: user.id, role: v.role, branchIds: branchIds.length ? branchIds : null, invitedBy: ctx.user.id });
    }
    await audit(ctx.tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: "staff.invited", targetType: "user", targetId: user.id, metadata: { role: v.role } });
    return { inviteUrl };
  },
);

export const updateMember = tenantAction(
  {
    permission: "staff.manage",
    schema: z.object({ id: uuid, role, branchIds: stringArray, grants: perms, revokes: perms, status: z.enum(["active", "disabled"]) }),
  },
  async ({ id, ...v }, ctx) => {
    const [m] = await ctx.tx.select().from(schema.memberships).where(eq(schema.memberships.id, id)).for("update");
    if (!m) throw new DomainError("Team member not found.");
    if (m.role === "owner" || v.role === "owner") guardRole(ctx.membership.role, "owner");
    if (m.userId === ctx.user.id && (v.status === "disabled" || v.role !== m.role)) throw new DomainError("You cannot change your own role or access.");
    if (m.role === "owner" && (v.role !== "owner" || v.status === "disabled")) {
      const [{ owners }] = await ctx.tx.select({ owners: count() }).from(schema.memberships).where(and(eq(schema.memberships.role, "owner"), eq(schema.memberships.status, "active")));
      if (owners <= 1) throw new DomainError("A restaurant needs at least one owner.");
    }
    const branches = (await ctx.tx.select({ id: schema.branches.id }).from(schema.branches)).map((b) => b.id);
    const branchIds = v.branchIds.filter((b) => branches.includes(b));
    await ctx.tx
      .update(schema.memberships)
      .set({ role: v.role, status: v.status, branchIds: branchIds.length ? branchIds : null, grants: v.grants, revokes: v.revokes })
      .where(eq(schema.memberships.id, id));
    if (v.status === "disabled") {
      await db.update(schema.sessions).set({ activeRestaurantId: null }).where(and(eq(schema.sessions.userId, m.userId), eq(schema.sessions.activeRestaurantId, ctx.restaurant.id)));
    }
    await audit(ctx.tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: "staff.updated", targetType: "membership", targetId: id, metadata: v });
  },
);
