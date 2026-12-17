import { z } from "zod";

/** Zod helpers for values that arrive from HTML forms as strings. */

export const text = (max = 200) => z.string().trim().min(1, "Required").max(max, `Keep it under ${max} characters`);

export const optionalText = (max = 500) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters`)
    .optional()
    .transform((v) => (v ? v : null));

export const bool = z.preprocess((v) => v === true || v === "true" || v === "on", z.boolean());

export const int = (min = 0, max = 1_000_000) => z.coerce.number().int("Use a whole number").min(min, `At least ${min}`).max(max, `At most ${max}`);

export const optionalInt = (min = 0, max = 1_000_000) =>
  z.preprocess((v) => (v === "" || v === undefined || v === null ? null : v), z.coerce.number().int().min(min).max(max).nullable());

/** "249.50" (rupees) → 24950 (paise). */
export const money = z
  .string()
  .trim()
  .regex(/^\d{1,7}(\.\d{1,2})?$/, "Enter an amount like 249 or 249.50")
  .transform((v) => Math.round(Number(v) * 100));

export const optionalMoney = z.preprocess((v) => (v === "" ? undefined : v), money.optional());

export const uuid = z.uuid("Choose an option");
export const optionalUuid = z.preprocess((v) => (v === "" ? undefined : v), z.uuid().optional());

export const url = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z
    .url({ protocol: /^https?$/, message: "Enter a full link starting with https://" })
    .max(500)
    .optional(),
);

export const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #1e6b52");

export const stringArray = z.preprocess((v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]), z.array(z.string()));

export const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour time like 18:30");
export const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date");
