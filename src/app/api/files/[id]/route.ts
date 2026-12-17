import { eq } from "drizzle-orm";
import { getRestaurantContext } from "@/server/auth/context";
import { schema, withTenant } from "@/server/db";
import { readObject, verifyPrivateUrl } from "@/server/lib/storage";

/** Private files (feedback photos): signed, short-lived URL and a signed-in member of the same restaurant. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const url = new URL(req.url);
  if (!/^[0-9a-f-]{36}$/.test(id) || !verifyPrivateUrl(id, url.searchParams.get("exp"), url.searchParams.get("sig"))) {
    return new Response("Link expired", { status: 403 });
  }
  const ctx = await getRestaurantContext();
  if (!ctx || !ctx.can("feedback.view")) return new Response("Forbidden", { status: 403 });
  const [file] = await withTenant(ctx.restaurant.id, (tx) => tx.select().from(schema.files).where(eq(schema.files.id, id)));
  if (!file) return new Response("Not found", { status: 404 });
  const body = await readObject(file.storageKey);
  return new Response(new Uint8Array(body), { headers: { "Content-Type": file.mime, "Cache-Control": "private, no-store" } });
}
