import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db, withTenant } from "@/server/db";
import { env } from "@/server/env";
import { logger } from "@/server/lib/logger";
import { rateLimit } from "@/server/lib/rate-limit";
import { tableCookie } from "@/server/portal";
import { recordEvent } from "@/server/services/activity";

/**
 * QR codes and NFC tags both point here: /t/{code} (NFC adds ?via=nfc).
 * Resolves the code to its restaurant and table, counts the open, and redirects to the portal.
 */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const url = new URL(req.url);
  const base = env().APP_URL;
  if (!/^[23456789A-HJKMNP-Z]{6,16}$/.test(code)) return NextResponse.redirect(new URL("/link-not-found", base), 303);

  const r = await db.execute<{ restaurant_id: string; slug: string; link_id: string; branch_id: string | null; table_id: string | null; is_active: boolean }>(
    sql`select * from portal_resolve_link(${code})`,
  );
  const link = r.rows[0];
  if (!link) return NextResponse.redirect(new URL("/link-not-found", base), 303);
  if (!link.is_active) return NextResponse.redirect(new URL(`/r/${link.slug}?notice=old-code`, base), 303);

  const via = url.searchParams.get("via") === "nfc" ? "nfc" : "qr";
  const vid = req.headers.get("cookie")?.match(/(?:^|;\s*)vid=([^;]+)/)?.[1] ?? req.headers.get("x-visitor-id");
  // Count at most one open per device per code per 10 minutes.
  if (rateLimit(`scan:${code}:${vid ?? "anon"}`, 1, 10 * 60_000)) {
    try {
      await withTenant(link.restaurant_id, (tx) =>
        recordEvent(tx, {
          restaurantId: link.restaurant_id,
          type: "portal.scan",
          visitorId: vid,
          branchId: link.branch_id,
          tableId: link.table_id,
          source: "customer",
          reliability: "verified",
          refType: "portal_link",
          refId: link.link_id,
          metadata: { via },
        }),
      );
    } catch (err) {
      logger.error("scan_record_failed", { err }); // never block the guest on analytics
    }
  }

  const res = NextResponse.redirect(new URL(`/r/${link.slug}`, base), 303);
  if (link.table_id || link.branch_id) {
    res.cookies.set(tableCookie(link.slug), code, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: `/r/${link.slug}`,
      maxAge: 6 * 3600,
    });
  } else {
    res.cookies.set(tableCookie(link.slug), "", { path: `/r/${link.slug}`, maxAge: 0 });
  }
  return res;
}
