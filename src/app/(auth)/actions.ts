"use server";

import { redirect } from "next/navigation";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { fieldErrorsOf, toFailure, type ActionResult } from "@/server/action";
import { listMyRestaurants, requireUser } from "@/server/auth/context";
import { createSession, destroySession, requestMeta, revokeAllSessions, setActiveRestaurant } from "@/server/auth/session";
import { db, schema, withTenant } from "@/server/db";
import { env } from "@/server/env";
import { DomainError } from "@/server/errors";
import { hashPassword, randomToken, sha256, verifyPassword } from "@/server/lib/crypto";
import { logger } from "@/server/lib/logger";
import { rateLimit } from "@/server/lib/rate-limit";
import { provisionRestaurant, registerRestaurant, uniqueSlug } from "@/server/services/restaurants";

const password = z.string().min(10, "Use at least 10 characters").max(200);
const email = z.email("Enter a valid email").max(200);

const signupSchema = z.object({
  ownerName: z.string().trim().min(2, "Enter your name").max(100),
  email,
  password,
  restaurantName: z.string().trim().min(2, "Enter the restaurant name").max(100),
  phone: z.string().trim().max(30).optional(),
  terms: z.literal("on", { error: "Accept the terms to continue" }),
});

async function throttle(scope: string, max: number, windowMs: number) {
  const { ip } = await requestMeta();
  if (!rateLimit(`${scope}:${ip ?? "unknown"}`, max, windowMs)) {
    throw new DomainError("Too many attempts. Wait a few minutes and try again.");
  }
}

export async function signUp(input: unknown): Promise<ActionResult<{ next: string }>> {
  try {
    await throttle("signup", 5, 15 * 60_000);
    const parsed = signupSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Check the highlighted fields.", fieldErrors: fieldErrorsOf(parsed.error) };
    const { user, restaurantId } = await registerRestaurant(parsed.data);
    await createSession(user.id, restaurantId);
    return { ok: true, data: { next: "/app?welcome=1" } };
  } catch (err) {
    return toFailure(err);
  }
}

export async function signIn(input: unknown): Promise<ActionResult<{ next: string }>> {
  try {
    await throttle("signin", 10, 15 * 60_000);
    const parsed = z.object({ email, password: z.string().min(1, "Enter your password") }).safeParse(input);
    if (!parsed.success) return { ok: false, error: "Check the highlighted fields.", fieldErrors: fieldErrorsOf(parsed.error) };
    const [user] = await db
      .select()
      .from(schema.users)
      .where(sql`lower(${schema.users.email}) = ${parsed.data.email.toLowerCase()}`);
    // Same message and similar work for unknown email and wrong password.
    const ok = user ? await verifyPassword(parsed.data.password, user.passwordHash) : await verifyPassword("x", "scrypt$32768$AAAA$AAAA");
    if (!user || !ok || user.status !== "active") {
      return { ok: false, error: "That email and password do not match an active account." };
    }
    await db.update(schema.users).set({ lastLoginAt: new Date() }).where(eq(schema.users.id, user.id));
    const mine = await listMyRestaurants(user.id);
    await createSession(user.id, mine[0]?.id ?? null);
    const next = mine.length ? "/app" : user.platformRole ? "/admin" : "/onboarding";
    return { ok: true, data: { next } };
  } catch (err) {
    return toFailure(err);
  }
}

export async function signOut() {
  await destroySession();
  redirect("/login");
}

export async function switchRestaurant(restaurantId: string) {
  const s = await requireUser();
  const mine = await listMyRestaurants(s.user.id);
  if (!mine.some((r) => r.id === restaurantId)) return { ok: false as const, error: "You are not a member of that restaurant." };
  await setActiveRestaurant(s.session.id, restaurantId);
  redirect("/app");
}

/** Signed-in user without a restaurant (e.g. invited staff who left, or a platform user) creates one. */
export async function createRestaurant(input: unknown): Promise<ActionResult<{ next: string }>> {
  try {
    const s = await requireUser();
    const parsed = z.object({ restaurantName: z.string().trim().min(2, "Enter the restaurant name").max(100) }).safeParse(input);
    if (!parsed.success) return { ok: false, error: "Check the highlighted fields.", fieldErrors: fieldErrorsOf(parsed.error) };
    const restaurantId = crypto.randomUUID();
    const slug = await uniqueSlug(parsed.data.restaurantName);
    await withTenant(
      restaurantId,
      async (tx) => {
        await tx.insert(schema.restaurants).values({ id: restaurantId, slug, name: parsed.data.restaurantName, email: s.user.email });
        await tx.insert(schema.memberships).values({ restaurantId, userId: s.user.id, role: "owner" });
        await provisionRestaurant(tx, restaurantId, s.user.id);
      },
      s.user.id,
    );
    await setActiveRestaurant(s.session.id, restaurantId);
    return { ok: true, data: { next: "/app?welcome=1" } };
  } catch (err) {
    return toFailure(err);
  }
}

export async function requestPasswordReset(input: unknown): Promise<ActionResult<{ message: string }>> {
  try {
    await throttle("reset", 5, 15 * 60_000);
    const parsed = z.object({ email }).safeParse(input);
    if (!parsed.success) return { ok: false, error: "Check the highlighted fields.", fieldErrors: fieldErrorsOf(parsed.error) };
    const [user] = await db.select().from(schema.users).where(sql`lower(${schema.users.email}) = ${parsed.data.email.toLowerCase()}`);
    if (!env().DEV_ECHO_CODES) {
      // No email provider is wired yet; say so plainly rather than pretend an email went out.
      return { ok: false, error: "Password reset by email is not set up on this server yet. Contact platform support to reset your password." };
    }
    if (user) {
      const token = randomToken();
      await db.insert(schema.passwordResetTokens).values({ tokenHash: sha256(token), userId: user.id, expiresAt: new Date(Date.now() + 30 * 60_000) });
      logger.info("dev_password_reset_link", { email: user.email, url: `${env().APP_URL}/reset-password/${token}` });
    }
    return { ok: true, data: { message: "If that email has an account, a reset link was created. In development it is printed in the server log." } };
  } catch (err) {
    return toFailure(err);
  }
}

export async function resetPassword(input: unknown): Promise<ActionResult<{ next: string }>> {
  try {
    await throttle("reset-confirm", 10, 15 * 60_000);
    const parsed = z.object({ token: z.string().min(20), password }).safeParse(input);
    if (!parsed.success) return { ok: false, error: "Check the highlighted fields.", fieldErrors: fieldErrorsOf(parsed.error) };
    const [row] = await db
      .select()
      .from(schema.passwordResetTokens)
      .where(
        and(
          eq(schema.passwordResetTokens.tokenHash, sha256(parsed.data.token)),
          isNull(schema.passwordResetTokens.usedAt),
          gt(schema.passwordResetTokens.expiresAt, new Date()),
        ),
      );
    if (!row) return { ok: false, error: "This reset link has expired or was already used. Request a new one." };
    await db.update(schema.passwordResetTokens).set({ usedAt: new Date() }).where(eq(schema.passwordResetTokens.id, row.id));
    await db.update(schema.users).set({ passwordHash: await hashPassword(parsed.data.password) }).where(eq(schema.users.id, row.userId));
    await revokeAllSessions(row.userId);
    return { ok: true, data: { next: "/login?reset=1" } };
  } catch (err) {
    return toFailure(err);
  }
}
