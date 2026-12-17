"use server";

import { revalidatePath } from "next/cache";
import { toFailure, type ActionResult } from "@/server/action";
import { getRestaurantContext } from "@/server/auth/context";
import type { Permission } from "@/server/auth/permissions";
import { schema, withTenant } from "@/server/db";
import { ForbiddenError } from "@/server/errors";
import { putImage } from "@/server/lib/storage";

const PURPOSE: Record<string, Permission> = {
  logo: "portal.manage",
  cover: "portal.manage",
  menu: "menu.manage",
  offer: "offers.manage",
  reward: "loyalty.configure",
};

/** Stores a public image for the restaurant and returns its file id. Validates type by content. */
export async function uploadPublicImage(fd: FormData): Promise<ActionResult<{ fileId: string; url: string }>> {
  try {
    const ctx = await getRestaurantContext();
    if (!ctx) return { ok: false, error: "Your session has ended. Sign in again." };
    const purpose = String(fd.get("purpose") ?? "");
    const perm = PURPOSE[purpose];
    if (!perm || !ctx.can(perm)) throw new ForbiddenError();
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose an image to upload." };
    const stored = await putImage(ctx.restaurant.id, "public", file);
    const [row] = await withTenant(
      ctx.restaurant.id,
      (tx) =>
        tx
          .insert(schema.files)
          .values({
            restaurantId: ctx.restaurant.id,
            visibility: "public",
            storageKey: stored.key,
            mime: stored.mime,
            sizeBytes: stored.size,
            sha256: stored.sha256,
            uploadedBy: ctx.user.id,
          })
          .returning(),
      ctx.user.id,
    );
    revalidatePath("/", "layout");
    return { ok: true, data: { fileId: row.id, url: `/media/${row.id}` } };
  } catch (err) {
    return toFailure(err);
  }
}
