import "server-only";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema, withPlatform, type Tx } from "@/server/db";
import { PLATFORM_PERMISSIONS, type PlatformArea } from "@/server/auth/permissions";
import { requestMeta } from "@/server/auth/session";
import { requireUser } from "@/server/auth/context";
import { getSession } from "@/server/auth/session";
import { ForbiddenError } from "@/server/errors";
import { fieldErrorsOf, toFailure, type ActionResult } from "./action";

export type PlatformRole = keyof typeof PLATFORM_PERMISSIONS;
export const canArea = (role: PlatformRole, area: PlatformArea) => (PLATFORM_PERMISSIONS[role] as readonly string[]).includes(area);

/** Pages: signed in with a platform role, otherwise sent away. */
export async function requirePlatform(area?: PlatformArea) {
  const s = await requireUser();
  const role = s.user.platformRole as PlatformRole | null;
  if (!role) redirect("/app");
  if (area && !canArea(role, area)) redirect("/admin");
  return { user: s.user, role };
}

export async function platformAudit(tx: Tx, a: { actorUserId: string; action: string; restaurantId?: string | null; targetType?: string; targetId?: string; metadata?: Record<string, unknown> }) {
  const { ip } = await requestMeta();
  await tx.insert(schema.platformAuditLogs).values({ ...a, restaurantId: a.restaurantId ?? null, metadata: a.metadata ?? {}, ip });
}

/** Operator action: platform role area check → validation → platform-scoped transaction → audit. */
export function platformAction<S extends z.ZodType, T>(
  opts: { area: PlatformArea; schema: S },
  handler: (input: z.output<S>, ctx: { tx: Tx; userId: string; role: PlatformRole }) => Promise<T>,
) {
  return async (raw: z.input<S>): Promise<ActionResult<T>> => {
    const s = await getSession();
    if (!s) return { ok: false, error: "Your session has ended. Sign in again." };
    const role = s.user.platformRole as PlatformRole | null;
    try {
      if (!role || !canArea(role, opts.area)) throw new ForbiddenError("Your platform role does not include this.");
      const parsed = opts.schema.safeParse(raw);
      if (!parsed.success) return { ok: false, error: "Check the highlighted fields.", fieldErrors: fieldErrorsOf(parsed.error) };
      const data = await withPlatform(s.user.id, (tx) => handler(parsed.data, { tx, userId: s.user.id, role }));
      revalidatePath("/admin", "layout");
      return { ok: true, data };
    } catch (err) {
      return toFailure(err);
    }
  };
}

export { db };
