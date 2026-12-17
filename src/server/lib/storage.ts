import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { env } from "@/server/env";
import { DomainError } from "@/server/errors";
import { hmac, safeEqualHex } from "./crypto";

/**
 * Object storage with separate public and private areas. Two backends behind one put/get pair:
 * - Supabase Storage when SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set (required on
 *   serverless hosts such as Vercel, where the local disk does not persist). The bucket is
 *   private; files are always served through the app's own routes, which apply the access rules.
 * - Local disk under STORAGE_DIR otherwise (single-node development).
 */
const MAX_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Checks magic bytes rather than trusting the browser-provided type. */
export function sniffImage(buf: Buffer): string | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length > 12 && buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP") return "image/webp";
  return null;
}

function resolveKey(key: string) {
  if (!/^(public|private)\/[a-f0-9-]{36}\/[a-zA-Z0-9._-]+$/.test(key)) throw new Error("invalid storage key");
  return path.join(path.resolve(env().STORAGE_DIR), key);
}

export async function putImage(restaurantId: string, visibility: "public" | "private", file: File) {
  if (file.size > MAX_BYTES) throw new DomainError("Images must be 5 MB or smaller.");
  const buf = Buffer.from(await file.arrayBuffer());
  const mime = sniffImage(buf);
  if (!mime) throw new DomainError("Upload a JPEG, PNG or WebP image.");
  const sha = createHash("sha256").update(buf).digest("hex");
  const key = `${visibility}/${restaurantId}/${crypto.randomUUID()}.${IMAGE_TYPES[mime]}`;
  const full = resolveKey(key);
  const remote = supabaseStorage();
  if (remote) {
    const res = await fetch(remote.objectUrl(key), {
      method: "POST",
      headers: { ...remote.headers, "Content-Type": mime, "x-upsert": "false" },
      body: new Uint8Array(buf),
    });
    if (!res.ok) throw new Error(`storage upload failed: ${res.status} ${await res.text().catch(() => "")}`);
  } else {
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, buf);
  }
  return { key, mime, size: buf.length, sha256: sha };
}

export async function readObject(key: string) {
  const full = resolveKey(key);
  const remote = supabaseStorage();
  if (!remote) return readFile(full);
  const res = await fetch(remote.objectUrl(key), { headers: remote.headers, cache: "no-store" });
  if (!res.ok) throw new Error(`storage read failed: ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

function supabaseStorage() {
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: serviceKey, SUPABASE_STORAGE_BUCKET: bucket } = env();
  if (!url || !serviceKey) return null;
  return {
    headers: { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey },
    // Keys are validated by resolveKey (no slashes beyond the two fixed segments, no dots-only parts).
    objectUrl: (key: string) => `${url.replace(/\/$/, "")}/storage/v1/object/${bucket}/${key}`,
  };
}

/** Time-limited URL for a private file. */
export function signPrivateUrl(fileId: string, ttlSeconds = 600) {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  return `/api/files/${fileId}?exp=${exp}&sig=${hmac(env().SESSION_SECRET, `${fileId}:${exp}`)}`;
}

export function verifyPrivateUrl(fileId: string, exp: string | null, sig: string | null) {
  if (!exp || !sig || Number(exp) < Date.now() / 1000) return false;
  return safeEqualHex(sig, hmac(env().SESSION_SECRET, `${fileId}:${exp}`));
}

export const publicFileUrl = (fileId: string | null | undefined) => (fileId ? `/media/${fileId}` : null);
