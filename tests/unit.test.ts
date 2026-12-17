import { describe, expect, it } from "vitest";
import { effectivePermissions } from "@/server/auth/permissions";
import { resolveEntitlements } from "@/server/entitlements";
import { parseWebhook, sendTemplate, verifySignature } from "@/server/integrations/whatsapp";
import { decrypt, encrypt, hashPassword, hmac, verifyPassword } from "@/server/lib/crypto";
import { localDate, zonedToUtc } from "@/server/lib/time";
import { normalizePhone } from "@/server/services/customers";
import { wifiPayload } from "@/server/services/links";
import { computeEarnPoints, computeExpiringPoints } from "@/server/services/loyalty";
import { renderTemplate } from "@/server/services/messaging";
import { isOfferLive } from "@/server/services/offers";
import { computeSlots, pickTable, TRANSITIONS } from "@/server/services/reservations";

describe("loyalty rules", () => {
  const p = { earnPoints: 1, earnPerMinor: 10000, minBillMinor: 20000 };
  it("earns per whole step and rounds down", () => {
    expect(computeEarnPoints(54999, p)).toBe(5);
    expect(computeEarnPoints(100000, { ...p, earnPoints: 2 })).toBe(20);
  });
  it("earns nothing below the minimum bill or for non-positive amounts", () => {
    expect(computeEarnPoints(19999, p)).toBe(0);
    expect(computeEarnPoints(0, p)).toBe(0);
    expect(computeEarnPoints(-500, p)).toBe(0);
  });
  it("expires only the part of old lots that debits have not consumed (FIFO)", () => {
    expect(computeExpiringPoints(100, 30, 200)).toBe(70);
    expect(computeExpiringPoints(100, 150, 50)).toBe(0);
    expect(computeExpiringPoints(100, 0, 40)).toBe(40); // never more than the balance
  });
});

describe("timezones", () => {
  it("converts Indian wall-clock time to UTC", () => {
    expect(zonedToUtc("2026-12-24", "19:30", "Asia/Kolkata").toISOString()).toBe("2026-12-24T14:00:00.000Z");
  });
  it("handles DST in London", () => {
    expect(zonedToUtc("2026-07-01", "12:00", "Europe/London").toISOString()).toBe("2026-07-01T11:00:00.000Z");
    expect(zonedToUtc("2026-01-15", "12:00", "Europe/London").toISOString()).toBe("2026-01-15T12:00:00.000Z");
  });
  it("derives the local date", () => {
    expect(localDate(new Date("2026-12-24T20:00:00Z"), "Asia/Kolkata")).toBe("2026-12-25");
  });
});

describe("reservation availability", () => {
  const settings = { slotIntervalMin: 30, durationMin: 90, bufferMin: 15, noticeMin: 60, advanceDays: 30, minParty: 1, maxParty: 8 };
  const tables = [
    { id: "small", capacity: 2 },
    { id: "big", capacity: 6 },
  ];
  const base = { date: "2026-12-24", tz: "Asia/Kolkata", settings, hours: [{ opens: "18:00", closes: "22:00" }], closed: false, tables, holds: [], now: new Date("2026-12-20T00:00:00Z") };

  it("lists slots that finish by closing time", () => {
    const slots = computeSlots({ ...base, party: 2 });
    expect(slots.map((s) => s.time)).toEqual(["18:00", "18:30", "19:00", "19:30", "20:00", "20:30"]);
    expect(slots.every((s) => s.tableId === "small")).toBe(true);
  });
  it("uses the smallest table that fits and falls back when held", () => {
    const start = zonedToUtc("2026-12-24", "19:00", "Asia/Kolkata");
    const holds = [{ tableId: "small", start, end: new Date(start.getTime() + 105 * 60_000) }];
    expect(pickTable(tables, holds, 2, start, new Date(start.getTime() + 60_000))).toBe("big");
    expect(pickTable(tables, holds, 7, start, new Date(start.getTime() + 60_000))).toBeNull();
  });
  it("returns nothing when closed, out of party range, in the past or too far ahead", () => {
    expect(computeSlots({ ...base, party: 2, closed: true })).toEqual([]);
    expect(computeSlots({ ...base, party: 9 })).toEqual([]);
    expect(computeSlots({ ...base, party: 2, date: "2026-12-19" })).toEqual([]);
    expect(computeSlots({ ...base, party: 2, date: "2027-02-01" })).toEqual([]);
  });
  it("respects minimum notice", () => {
    const now = zonedToUtc("2026-12-24", "18:45", "Asia/Kolkata");
    expect(computeSlots({ ...base, party: 2, now }).map((s) => s.time)).toEqual(["20:00", "20:30"]);
  });
  it("only allows forward status changes", () => {
    expect(TRANSITIONS.completed).toEqual([]);
    expect(TRANSITIONS.pending).toContain("confirmed");
    expect(TRANSITIONS.seated).not.toContain("cancelled");
  });
});

describe("phones", () => {
  it("normalizes Indian numbers", () => {
    expect(normalizePhone("98765 43210")).toBe("+919876543210");
    expect(normalizePhone("09876543210")).toBe("+919876543210");
    expect(normalizePhone("+91 98765-43210")).toBe("+919876543210");
    expect(normalizePhone("919876543210")).toBe("+919876543210");
  });
  it("rejects invalid numbers", () => {
    expect(normalizePhone("12345")).toBeNull();
    expect(normalizePhone("+91 12345 67890")).toBeNull();
  });
});

describe("offers", () => {
  const offer = {
    isActive: true,
    startsAt: new Date("2026-12-01T00:00:00Z"),
    endsAt: new Date("2026-12-31T00:00:00Z"),
    audience: "everyone",
    branchIds: null,
    daysOfWeek: [5, 6],
    dailyStart: "17:00:00",
    dailyEnd: "19:00:00",
  } as never;
  const tz = "Asia/Kolkata";
  it("shows during the happy hour window on the right days", () => {
    expect(isOfferLive(offer, { now: zonedToUtc("2026-12-18", "17:30", tz), tz, isMember: false })).toBe(true); // Friday
    expect(isOfferLive(offer, { now: zonedToUtc("2026-12-18", "19:00", tz), tz, isMember: false })).toBe(false);
    expect(isOfferLive(offer, { now: zonedToUtc("2026-12-17", "17:30", tz), tz, isMember: false })).toBe(false); // Thursday
  });
  it("hides members-only offers from guests", () => {
    const members = { ...(offer as object), audience: "members", daysOfWeek: null, dailyStart: null, dailyEnd: null } as never;
    const now = new Date("2026-12-10T10:00:00Z");
    expect(isOfferLive(members, { now, tz, isMember: false })).toBe(false);
    expect(isOfferLive(members, { now, tz, isMember: true })).toBe(true);
  });
});

describe("permissions and plans", () => {
  it("applies grants and revokes but never strips an owner", () => {
    const p = effectivePermissions({ role: "reception", grants: ["analytics.view"], revokes: ["loyalty.transact"] });
    expect(p.has("analytics.view")).toBe(true);
    expect(p.has("loyalty.transact")).toBe(false);
    expect(p.has("billing.manage")).toBe(false);
    expect(effectivePermissions({ role: "owner", grants: [], revokes: ["billing.manage"] }).has("billing.manage")).toBe(true);
  });
  it("marketing cannot touch billing; reception cannot see subscriptions", () => {
    expect(effectivePermissions({ role: "marketing", grants: [], revokes: [] }).has("billing.manage")).toBe(false);
    expect(effectivePermissions({ role: "reception", grants: [], revokes: [] }).has("billing.manage")).toBe(false);
  });
  it("drops paid features after a trial ends but keeps the portal alive", () => {
    const plan = { name: "Growth", entitlements: { features: ["crm", "campaigns"], limits: { branches: 3, staff: 20, monthlyMessages: 5000 } } };
    const live = resolveEntitlements({ status: "trialing", trialEndsAt: new Date(Date.now() + 1e6), currentPeriodEnd: null }, plan);
    const over = resolveEntitlements({ status: "trialing", trialEndsAt: new Date(Date.now() - 1e6), currentPeriodEnd: null }, plan);
    expect(live.features.has("campaigns")).toBe(true);
    expect(over.features.has("campaigns")).toBe(false);
    expect(over.features.has("portal")).toBe(true);
    expect(over.lapsed).toBe(true);
  });
});

describe("crypto", () => {
  it("hashes and verifies passwords", async () => {
    const h = await hashPassword("correct horse");
    expect(await verifyPassword("correct horse", h)).toBe(true);
    expect(await verifyPassword("wrong horse", h)).toBe(false);
  });
  it("round-trips encrypted secrets and detects tampering", () => {
    const key = Buffer.alloc(32, 7).toString("base64");
    const sealed = encrypt('{"token":"abc"}', key);
    expect(decrypt(sealed, key)).toBe('{"token":"abc"}');
    const bad = Buffer.from(sealed, "base64");
    bad[bad.length - 1] ^= 1;
    expect(() => decrypt(bad.toString("base64"), key)).toThrow();
  });
});

describe("whatsapp adapter", () => {
  it("verifies webhook signatures", () => {
    const body = '{"entry":[]}';
    expect(verifySignature(body, `sha256=${hmac("s3cret", body)}`, "s3cret")).toBe(true);
    expect(verifySignature(body, `sha256=${hmac("other", body)}`, "s3cret")).toBe(false);
    expect(verifySignature(body, null, "s3cret")).toBe(false);
  });
  it("parses inbound messages and receipts", () => {
    const parsed = parseWebhook({
      entry: [
        {
          changes: [
            {
              value: {
                metadata: { phone_number_id: "123" },
                messages: [{ id: "wamid.1", from: "919876543210", timestamp: "1766000000", type: "text", text: { body: "STOP" } }],
                statuses: [{ id: "wamid.out", status: "delivered" }, { id: "x", status: "weird" }],
              },
            },
          ],
        },
      ],
    });
    expect(parsed.phoneNumberId).toBe("123");
    expect(parsed.messages[0]).toMatchObject({ from: "+919876543210", text: "STOP" });
    expect(parsed.statuses).toEqual([{ id: "wamid.out", status: "delivered", error: undefined }]);
  });
  it("classifies failures as retryable or permanent", async () => {
    const args = {
      config: { phoneNumberId: "1", webhookKey: "k" },
      secrets: { accessToken: "t", verifyToken: "v" },
      version: "v21.0",
      to: "+919876543210",
      template: "hello",
      language: "en",
      params: ["Asha"],
    };
    const fake = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;
    expect(await sendTemplate(args, fake(200, { messages: [{ id: "wamid.ok" }] }))).toEqual({ ok: true, providerMessageId: "wamid.ok" });
    expect(await sendTemplate(args, fake(429, { error: { code: 130429, message: "rate" } }))).toMatchObject({ ok: false, retryable: true });
    expect(await sendTemplate(args, fake(400, { error: { code: 131026, message: "undeliverable" } }))).toMatchObject({ ok: false, retryable: false });
  });
});

describe("text helpers", () => {
  it("renders numbered template variables", () => {
    expect(renderTemplate("Hi {{1}}, you have {{2}} points", ["Asha", "120"])).toBe("Hi Asha, you have 120 points");
  });
  it("escapes Wi-Fi QR payloads", () => {
    expect(wifiPayload('Cafe;Net', 'p:ss"1', "WPA")).toBe('WIFI:T:WPA;S:Cafe\\;Net;P:p\\:ss\\"1;;');
    expect(wifiPayload("Open", null, "nopass")).toBe("WIFI:T:nopass;S:Open;;");
  });
});
