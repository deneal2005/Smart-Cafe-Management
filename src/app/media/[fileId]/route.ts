import { sql } from "drizzle-orm";
import { db } from "@/server/db";
import { readObject } from "@/server/lib/storage";

/**
 * Public images (logos, covers, menu photos). Private files never resolve here: the lookup
 * goes through a SECURITY DEFINER function that only returns public rows.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ fileId: string }> }) {
  const { fileId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(fileId)) return new Response("Not found", { status: 404 });
  const r = await db.execute<{ storage_key: string; mime: string }>(sql`select * from public_file(${fileId}::uuid)`);
  const file = r.rows[0];
  if (!file) return new Response("Not found", { status: 404 });
  try {
    const body = await readObject(file.storage_key);
    return new Response(new Uint8Array(body), {
      headers: { "Content-Type": file.mime, "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
