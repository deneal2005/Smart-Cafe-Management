import "server-only";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant, type Tx } from "@/server/db";
import type { Feature } from "@/server/entitlements";
import { DomainError, pgCode } from "@/server/errors";
import { logger } from "@/server/lib/logger";
import { assertCan, assertFeature, getRestaurantContext, type RestaurantContext } from "./auth/context";
import type { Permission } from "./auth/permissions";

export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

export function fieldErrorsOf(error: z.ZodError): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

export function toFailure(err: unknown): { ok: false; error: string; fieldErrors?: Record<string, string[]> } {
  if (err instanceof DomainError) return { ok: false, error: err.message, fieldErrors: err.fieldErrors };
  if (pgCode(err) === "23505") return { ok: false, error: "That already exists. Use a different value." };
  logger.error("action_failed", { err });
  return { ok: false, error: "Something went wrong and nothing was saved. Try again in a moment." };
}

type TenantCtx = RestaurantContext & { tx: Tx };

/**
 * Wraps a restaurant-dashboard server action: session → permission → plan feature → input
 * validation → one RLS-scoped transaction → client refresh.
 */
export function tenantAction<S extends z.ZodType, T>(
  opts: { permission: Permission | Permission[]; feature?: Feature; schema: S },
  handler: (input: z.output<S>, ctx: TenantCtx) => Promise<T>,
) {
  return async (raw: z.input<S>): Promise<ActionResult<T>> => {
    const ctx = await getRestaurantContext();
    if (!ctx) return { ok: false, error: "Your session has ended. Sign in again." };
    try {
      assertCan(ctx, opts.permission);
      if (opts.feature) assertFeature(ctx, opts.feature);
      if (ctx.restaurant.status === "suspended") {
        throw new DomainError("This restaurant account is suspended. Contact platform support.");
      }
      const parsed = opts.schema.safeParse(raw);
      if (!parsed.success) {
        return { ok: false, error: "Check the highlighted fields.", fieldErrors: fieldErrorsOf(parsed.error) };
      }
      const data = await withTenant(ctx.restaurant.id, (tx) => handler(parsed.data, { ...ctx, tx }), ctx.user.id);
      // Data is per-request (no server cache); this drops stale client router entries.
      revalidatePath("/", "layout");
      return { ok: true, data };
    } catch (err) {
      return toFailure(err);
    }
  };
}
