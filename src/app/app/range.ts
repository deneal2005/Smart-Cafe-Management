import { addDays, localDate, zonedToUtc } from "@/server/lib/time";

export const RANGES = { "7d": 7, "30d": 30, "90d": 90 } as const;
export type RangeKey = keyof typeof RANGES;

/** Whole local days ending today, in the restaurant's timezone. */
export function resolveRange(key: string | undefined, tz: string) {
  const k: RangeKey = key && key in RANGES ? (key as RangeKey) : "30d";
  const today = localDate(new Date(), tz);
  const from = zonedToUtc(addDays(today, -(RANGES[k] - 1)), "00:00", tz);
  const to = zonedToUtc(addDays(today, 1), "00:00", tz);
  const prevFrom = zonedToUtc(addDays(today, -(2 * RANGES[k] - 1)), "00:00", tz);
  return { key: k, days: RANGES[k], from, to, prevFrom, prevTo: from };
}

export const isUuid = (v: string | undefined): v is string => !!v && /^[0-9a-f-]{36}$/.test(v);
