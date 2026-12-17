import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { env } from "@/server/env";
import { DomainError } from "@/server/errors";
import { hmac, safeEqualHex } from "./crypto";

/**
 * Local-disk object storage with separate public and private areas.
 * shortcut: single-node disk; swap for S3/R2 (same put/get signature) before running more than one instance.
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
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, buf);
  return { key, mime, size: buf.length, sha256: sha };
}

export async function readObject(key: string) {
  return readFile(resolveKey(key));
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
