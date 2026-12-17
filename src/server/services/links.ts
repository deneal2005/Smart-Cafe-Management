import { eq } from "drizzle-orm";
import QRCode from "qrcode";
import { schema, type Tx } from "@/server/db";
import { publicCode } from "@/server/lib/crypto";
import { pgCode } from "@/server/errors";

/** 10 characters from a 31-symbol alphabet ≈ 2^49 codes: unguessable enough to not enumerate tables. */
const CODE_LENGTH = 10;

export const linkUrl = (appUrl: string, code: string, via: "qr" | "nfc" = "qr") =>
  `${appUrl.replace(/\/$/, "")}/t/${code}${via === "nfc" ? "?via=nfc" : ""}`;

export async function createLink(
  tx: Tx,
  l: { restaurantId: string; scope: "restaurant" | "branch" | "table"; branchId?: string | null; tableId?: string | null; label: string },
) {
  for (let i = 0; i < 5; i++) {
    try {
      const [row] = await tx.transaction((sp) =>
        sp
          .insert(schema.portalLinks)
          .values({ restaurantId: l.restaurantId, code: publicCode(CODE_LENGTH), scope: l.scope, branchId: l.branchId ?? null, tableId: l.tableId ?? null, label: l.label })
          .returning(),
      );
      return row;
    } catch (err) {
      if (pgCode(err) !== "23505") throw err;
    }
  }
  throw new Error("could not allocate a unique link code");
}

/** Replaces a code (e.g. a card was stolen): the old code stops resolving, a new one is issued. */
export async function regenerateLink(tx: Tx, linkId: string) {
  const [old] = await tx.select().from(schema.portalLinks).where(eq(schema.portalLinks.id, linkId)).for("update");
  if (!old) return null;
  const fresh = await createLink(tx, { restaurantId: old.restaurantId, scope: old.scope, branchId: old.branchId, tableId: old.tableId, label: old.label });
  await tx.update(schema.portalLinks).set({ isActive: false, deactivatedAt: new Date(), replacedById: fresh.id }).where(eq(schema.portalLinks.id, old.id));
  return fresh;
}

export function qrSvg(url: string, color = "#111111") {
  return QRCode.toString(url, { type: "svg", errorCorrectionLevel: "M", margin: 2, color: { dark: color, light: "#ffffff" } });
}

export function qrPng(url: string, size = 1024, color = "#111111") {
  return QRCode.toBuffer(url, { type: "png", errorCorrectionLevel: "M", margin: 2, width: size, color: { dark: color, light: "#ffffff" } });
}

/** Wi-Fi join QR (scanned by a phone camera, e.g. from a printed card). */
export function wifiPayload(ssid: string, password: string | null, security: "WPA" | "WEP" | "nopass") {
  const esc = (v: string) => v.replace(/([\\;,:"])/g, "\\$1");
  return `WIFI:T:${security};S:${esc(ssid)};${security === "nopass" ? "" : `P:${esc(password ?? "")};`};`;
}
