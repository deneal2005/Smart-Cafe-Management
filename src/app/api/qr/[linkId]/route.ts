import { eq } from "drizzle-orm";
import { getRestaurantContext } from "@/server/auth/context";
import { schema, withTenant } from "@/server/db";
import { env } from "@/server/env";
import { linkUrl, qrPng, qrSvg } from "@/server/services/links";

/** Download a QR code for one of the restaurant's links: ?format=png|svg&via=qr|nfc&size=1024 */
export async function GET(req: Request, { params }: { params: Promise<{ linkId: string }> }) {
  const ctx = await getRestaurantContext();
  if (!ctx) return new Response("Sign in required", { status: 401 });
  if (!ctx.can("tables.manage")) return new Response("Forbidden", { status: 403 });
  const { linkId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(linkId)) return new Response("Not found", { status: 404 });
  const [link] = await withTenant(ctx.restaurant.id, (tx) => tx.select().from(schema.portalLinks).where(eq(schema.portalLinks.id, linkId)));
  if (!link) return new Response("Not found", { status: 404 });

  const url = new URL(req.url);
  const format = url.searchParams.get("format") === "svg" ? "svg" : "png";
  const size = Math.min(4096, Math.max(256, Number(url.searchParams.get("size")) || 1024));
  const target = linkUrl(env().APP_URL, link.code, "qr");
  const name = `${ctx.restaurant.slug}-${link.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${link.code}`;
  if (format === "svg") {
    return new Response(await qrSvg(target), {
      headers: { "Content-Type": "image/svg+xml", "Content-Disposition": `attachment; filename="${name}.svg"`, "Cache-Control": "private, no-store" },
    });
  }
  const png = await qrPng(target, size);
  return new Response(new Uint8Array(png), {
    headers: { "Content-Type": "image/png", "Content-Disposition": `attachment; filename="${name}.png"`, "Cache-Control": "private, no-store" },
  });
}
