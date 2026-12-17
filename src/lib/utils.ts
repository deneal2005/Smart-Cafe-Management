/** Wall-clock time for the current request (server components render once per request). */
export const requestNow = () => Date.now();

export function cn(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

export function formatMoney(minor: number, currency = "INR", locale = "en-IN") {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: minor % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(minor / 100);
}

export function formatNumber(n: number, locale = "en-IN") {
  return new Intl.NumberFormat(locale).format(n);
}

export function formatDate(d: Date | string, tz: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) {
  return new Intl.DateTimeFormat("en-IN", { timeZone: tz, ...opts }).format(new Date(d));
}

export function formatDateTime(d: Date | string, tz: string) {
  return new Intl.DateTimeFormat("en-IN", { timeZone: tz, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(d));
}

export function formatTime(d: Date | string, tz: string) {
  return new Intl.DateTimeFormat("en-IN", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date(d));
}

export function relativeTime(d: Date | string, now = Date.now()) {
  const diff = (new Date(d).getTime() - now) / 1000;
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (abs < 60) return rtf.format(Math.round(diff), "second");
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), "day");
  return rtf.format(Math.round(diff / (86400 * 30)), "month");
}

/** Readable text colour for a background hex (WCAG relative luminance). */
export function inkFor(hex: string) {
  const v = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(v.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // Contrast vs white = 1.05 / (lum + 0.05); vs near-black (#141414, lum≈0.007) = (lum + 0.05) / 0.057.
  return 1.05 / (lum + 0.05) >= (lum + 0.05) / 0.057 ? "#ffffff" : "#141414";
}

export const titleCase = (s: string) => (s === "whatsapp" ? "WhatsApp" : s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()));
