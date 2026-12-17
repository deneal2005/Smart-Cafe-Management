"use server";

import { cookies } from "next/headers";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { fieldErrorsOf, toFailure, type ActionResult } from "@/server/action";
import { requestMeta } from "@/server/auth/session";
import { schema, withTenant, type Tx } from "@/server/db";
import { DomainError } from "@/server/errors";
import { randomToken, sha256 } from "@/server/lib/crypto";
import { rateLimit } from "@/server/lib/rate-limit";
import { putImage } from "@/server/lib/storage";
import { customerCookie, loadCustomer, loadPortal, loadTableContext, visitorId, type Portal } from "@/server/portal";
import { recordEvent } from "@/server/services/activity";
import { emitAutomationEvent } from "@/server/services/automation";
import { findOrCreateCustomer, requirePhone } from "@/server/services/customers";
import { awardBonus, enrol, redeemReward } from "@/server/services/loyalty";
import { recordConsent } from "@/server/services/messaging";
import { startOtp, verifyOtp } from "@/server/services/otp";
import { CONSENT_TEXT } from "@/lib/consent-text";
import { availability, createReservation, guestCancel } from "@/server/services/reservations";


async function withPortal<T>(slug: string, scope: string, max: number, fn: (p: Portal, tx: Tx) => Promise<T>): Promise<ActionResult<T>> {
  try {
    const { ip } = await requestMeta();
    if (!rateLimit(`portal:${scope}:${ip ?? (await visitorId()) ?? "anon"}`, max, 10 * 60_000)) {
      throw new DomainError("Too many tries in a short time. Wait a few minutes.");
    }
    const portal = await loadPortal(slug);
    if (!portal || portal.restaurant.status !== "active") throw new DomainError("This restaurant page is not available.");
    const data = await withTenant(portal.restaurant.id, (tx) => fn(portal, tx));
    return { ok: true, data };
  } catch (err) {
    return toFailure(err);
  }
}

async function startCustomerSession(tx: Tx, portal: Portal, customerId: string, verified: boolean) {
  const token = randomToken();
  await tx.insert(schema.customerSessions).values({
    restaurantId: portal.restaurant.id,
    customerId,
    tokenHash: sha256(token),
    verified,
    expiresAt: new Date(Date.now() + 180 * 86_400_000),
  });
  (await cookies()).set(customerCookie(portal.restaurant.slug), token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: `/r/${portal.restaurant.slug}`,
    maxAge: 180 * 86_400,
  });
}

const TRACKED = ["portal.visit", "menu.view", "offer.view", "review.click", "wifi.view", "social.click", "rewards.view"] as const;

/** Anonymous interaction counter for analytics. */
export async function track(slug: string, type: (typeof TRACKED)[number], meta: Record<string, string> = {}) {
  if (!TRACKED.includes(type)) return;
  const vid = await visitorId();
  if (!rateLimit(`track:${vid}:${slug}:${type}:${meta.id ?? ""}`, 1, 30 * 60_000)) return;
  const portal = await loadPortal(slug);
  if (!portal || portal.restaurant.status !== "active") return;
  const table = await loadTableContext(slug, portal.restaurant.id);
  const me = await loadCustomer(slug, portal.restaurant.id);
  await withTenant(portal.restaurant.id, (tx) =>
    recordEvent(tx, {
      restaurantId: portal.restaurant.id,
      type,
      visitorId: vid,
      customerId: me?.customer.id ?? null,
      branchId: table?.branchId,
      tableId: table?.tableId,
      source: "customer",
      reliability: "verified",
      metadata: Object.fromEntries(Object.entries(meta).slice(0, 4).map(([k, v]) => [k, String(v).slice(0, 80)])),
    }),
  );
}

const joinSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(80),
  phone: z.string().trim().min(6, "Enter your mobile number").max(20),
  birthday: z
    .string()
    .regex(/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "Choose a valid month and day")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  updates: z.preprocess((v) => v === "on" || v === true, z.boolean()),
  offers: z.preprocess((v) => v === "on" || v === true, z.boolean()),
  referral: z.string().trim().max(12).optional(),
});

/**
 * Joins the loyalty programme. New phone numbers get a device session right away. A number that
 * already belongs to a guest must be verified by code first, so nobody can open someone else's points.
 */
export async function joinRewards(slug: string, input: unknown) {
  const parsed = joinSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "Check the highlighted fields.", fieldErrors: fieldErrorsOf(parsed.error) };
  const meta = await requestMeta();
  return withPortal(slug, "join", 8, async (portal, tx) => {
    if (!portal.program?.isEnabled) throw new DomainError("The rewards programme is not open right now.");
    const phone = requirePhone(parsed.data.phone, portal.restaurant.country);
    const [existing] = await tx.select().from(schema.customers).where(eq(schema.customers.phone, phone));
    if (existing) {
      const otp = await startOtp(tx, portal.restaurant.id, phone, meta.ip);
      return { status: "verify" as const, phone, channel: otp.channel };
    }
    const customer = await findOrCreateCustomer(tx, { restaurantId: portal.restaurant.id, phone, name: parsed.data.name, source: "portal" });
    const [m, d] = parsed.data.birthday?.split("-").map(Number) ?? [];
    if (m && d) await tx.update(schema.customers).set({ birthMonth: m, birthDay: d }).where(eq(schema.customers.id, customer.id));
    await enrol(tx, portal.restaurant.id, customer.id);
    const evidence = { ip: meta.ip, userAgent: meta.userAgent, source: "portal_join" } as const;
    await recordConsent(tx, { restaurantId: portal.restaurant.id, customerId: customer.id, channel: "whatsapp", purpose: "transactional", granted: parsed.data.updates, evidence: CONSENT_TEXT.transactional(portal.restaurant.name), ...evidence });
    await recordConsent(tx, { restaurantId: portal.restaurant.id, customerId: customer.id, channel: "whatsapp", purpose: "marketing", granted: parsed.data.offers, evidence: CONSENT_TEXT.marketing(portal.restaurant.name), ...evidence });

    if (parsed.data.referral) {
      const [referrer] = await tx.select().from(schema.customers).where(eq(schema.customers.referralCode, parsed.data.referral.toUpperCase()));
      if (referrer && referrer.id !== customer.id) {
        await tx.insert(schema.referrals).values({ restaurantId: portal.restaurant.id, referrerId: referrer.id, refereeId: customer.id }).onConflictDoNothing();
        await tx.update(schema.customers).set({ referredById: referrer.id }).where(eq(schema.customers.id, customer.id));
      }
    }
    if (portal.program.welcomeBonus > 0) {
      await awardBonus(tx, {
        restaurantId: portal.restaurant.id,
        customerId: customer.id,
        points: portal.program.welcomeBonus,
        key: `welcome:${customer.id}`,
        reason: "Welcome bonus for joining",
      });
    }
    await recordEvent(tx, {
      restaurantId: portal.restaurant.id,
      type: "customer.registered",
      customerId: customer.id,
      visitorId: await visitorId(),
      source: "customer",
      reliability: "self_reported",
      metadata: { offersOptIn: parsed.data.offers },
    });
    await emitAutomationEvent(tx, { restaurantId: portal.restaurant.id, trigger: "customer.registered", customerId: customer.id, eventKey: `registered:${customer.id}` });
    await startCustomerSession(tx, portal, customer.id, false);
    return { status: "joined" as const, phone, channel: null };
  });
}

export async function requestCode(slug: string, phoneInput: string) {
  const meta = await requestMeta();
  return withPortal(slug, "otp", 5, async (portal, tx) => {
    const phone = requirePhone(phoneInput, portal.restaurant.country);
    const [c] = await tx.select().from(schema.customers).where(eq(schema.customers.phone, phone));
    // Do not reveal whether a number is registered: send only if it is, answer the same either way.
    if (!c) return { phone, channel: "none" as const };
    const otp = await startOtp(tx, portal.restaurant.id, phone, meta.ip);
    return { phone, channel: otp.channel };
  });
}

export async function verifyCode(slug: string, phoneInput: string, code: string) {
  return withPortal(slug, "verify", 10, async (portal, tx) => {
    const phone = requirePhone(phoneInput, portal.restaurant.country);
    await verifyOtp(tx, portal.restaurant.id, phone, code.trim());
    const [c] = await tx.select().from(schema.customers).where(eq(schema.customers.phone, phone));
    if (!c) throw new DomainError("No rewards account for this number. Join first.");
    await tx.update(schema.customers).set({ phoneVerifiedAt: new Date() }).where(eq(schema.customers.id, c.id));
    if (portal.program?.isEnabled) await enrol(tx, portal.restaurant.id, c.id);
    await startCustomerSession(tx, portal, c.id, true);
    return { verified: true };
  });
}

export async function leaveDevice(slug: string) {
  (await cookies()).set(customerCookie(slug), "", { path: `/r/${slug}`, maxAge: 0 });
  return { ok: true as const, data: undefined };
}

export async function redeem(slug: string, rewardId: string, requestKey: string) {
  return withPortal(slug, "redeem", 10, async (portal, tx) => {
    const me = await loadCustomer(slug, portal.restaurant.id);
    if (!me) throw new DomainError("Sign in to your rewards first.");
    if (!z.uuid().safeParse(rewardId).success || !/^[\w-]{8,64}$/.test(requestKey)) throw new DomainError("Invalid request.");
    const r = await redeemReward(tx, { restaurantId: portal.restaurant.id, customerId: me.customer.id, rewardId, requestKey });
    return { code: r.code, expiresAt: r.expiresAt.toISOString() };
  });
}

export async function setOffersConsent(slug: string, granted: boolean) {
  const meta = await requestMeta();
  return withPortal(slug, "consent", 20, async (portal, tx) => {
    const me = await loadCustomer(slug, portal.restaurant.id);
    if (!me) throw new DomainError("Sign in to your rewards first.");
    await recordConsent(tx, {
      restaurantId: portal.restaurant.id,
      customerId: me.customer.id,
      channel: "whatsapp",
      purpose: "marketing",
      granted,
      source: "portal_settings",
      evidence: granted ? CONSENT_TEXT.marketing(portal.restaurant.name) : "Turned off offers in the rewards page",
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return { granted };
  });
}

const RATING_KEYS = ["food", "taste", "service", "staff", "cleanliness", "ambience", "waiting"] as const;

export async function submitFeedback(slug: string, fd: FormData) {
  const rating = (k: string) => {
    const v = Number(fd.get(k));
    return Number.isInteger(v) && v >= 1 && v <= 5 ? v : undefined;
  };
  const overall = rating("overall");
  const comment = String(fd.get("comment") ?? "").trim().slice(0, 2000);
  const anonymous = fd.get("anonymous") === "on";
  const name = anonymous ? null : String(fd.get("name") ?? "").trim().slice(0, 80) || null;
  const phoneRaw = anonymous ? "" : String(fd.get("phone") ?? "").trim();
  const category = z.enum(["compliment", "complaint", "suggestion", "general"]).catch("general").parse(fd.get("category"));
  const photo = fd.get("photo");
  if (!overall) return { ok: false as const, error: "Choose an overall rating.", fieldErrors: { overall: ["Choose a rating"] } };

  return withPortal(slug, "feedback", 5, async (portal, tx) => {
    const table = await loadTableContext(slug, portal.restaurant.id);
    const me = await loadCustomer(slug, portal.restaurant.id);
    const phone = phoneRaw ? requirePhone(phoneRaw, portal.restaurant.country) : null;
    const ratings = Object.fromEntries(RATING_KEYS.map((k) => [k, rating(k)]).filter(([, v]) => v));
    const [row] = await tx
      .insert(schema.feedback)
      .values({
        restaurantId: portal.restaurant.id,
        branchId: table?.branchId ?? portal.branches[0]?.id ?? null,
        tableId: table?.tableId ?? null,
        customerId: anonymous ? null : (me?.customer.id ?? null),
        isAnonymous: anonymous,
        contactName: name,
        contactPhone: phone,
        overallRating: overall,
        ratings,
        category,
        comment: comment || null,
      })
      .returning();
    if (photo instanceof File && photo.size > 0) {
      const stored = await putImage(portal.restaurant.id, "private", photo);
      const [file] = await tx
        .insert(schema.files)
        .values({ restaurantId: portal.restaurant.id, visibility: "private", storageKey: stored.key, mime: stored.mime, sizeBytes: stored.size, sha256: stored.sha256 })
        .returning();
      await tx.insert(schema.feedbackAttachments).values({ restaurantId: portal.restaurant.id, feedbackId: row.id, fileId: file.id });
    }
    await recordEvent(tx, {
      restaurantId: portal.restaurant.id,
      type: "feedback.submitted",
      customerId: row.customerId,
      branchId: row.branchId,
      tableId: row.tableId,
      visitorId: await visitorId(),
      source: "customer",
      reliability: "self_reported",
      refType: "feedback",
      refId: row.id,
      metadata: { rating: overall, category },
    });
    return { id: row.id };
  });
}

export async function getSlots(slug: string, input: { branchId: string; date: string; party: number }) {
  return withPortal(slug, "slots", 60, async (portal, tx) => {
    const q = z.object({ branchId: z.uuid(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), party: z.number().int().min(1).max(50) }).parse(input);
    if (!portal.branches.some((b) => b.id === q.branchId)) throw new DomainError("Choose a branch.");
    const res = await availability(tx, { ...q, tz: portal.restaurant.timezone });
    return {
      closed: res.closed,
      enabled: res.settings.isEnabled,
      maxParty: res.settings.maxParty,
      // Never reveal table ids to guests; only whether a slot is free.
      slots: res.slots.map((s) => ({ time: s.time, available: s.tableId !== null })),
    };
  });
}

const bookSchema = z.object({
  branchId: z.uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  party: z.coerce.number().int().min(1).max(50),
  name: z.string().trim().min(1, "Enter your name").max(80),
  phone: z.string().trim().min(6, "Enter your mobile number").max(20),
  seatingPreference: z.string().trim().max(40).optional(),
  occasion: z.string().trim().max(60).optional(),
  requests: z.string().trim().max(500).optional(),
  updates: z.preprocess((v) => v === "on" || v === true, z.boolean()),
});

export async function book(slug: string, input: unknown) {
  const parsed = bookSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "Check the highlighted fields.", fieldErrors: fieldErrorsOf(parsed.error) };
  const meta = await requestMeta();
  return withPortal(slug, "book", 6, async (portal, tx) => {
    const { reservation } = await createReservation(tx, {
      ...parsed.data,
      restaurantId: portal.restaurant.id,
      tz: portal.restaurant.timezone,
      source: "portal",
    });
    if (parsed.data.updates && reservation.customerId) {
      await recordConsent(tx, {
        restaurantId: portal.restaurant.id,
        customerId: reservation.customerId,
        channel: "whatsapp",
        purpose: "transactional",
        granted: true,
        source: "portal_booking",
        evidence: CONSENT_TEXT.transactional(portal.restaurant.name),
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    }
    return { reference: reservation.reference, status: reservation.status, startsAt: reservation.startsAt.toISOString() };
  });
}

export async function cancelBooking(slug: string, reference: string, phone: string) {
  return withPortal(slug, "cancel", 6, async (portal, tx) => {
    const p = requirePhone(phone, portal.restaurant.country);
    await guestCancel(tx, { restaurantId: portal.restaurant.id, reference: reference.trim(), phone: p, tz: portal.restaurant.timezone });
    return { cancelled: true };
  });
}

export async function lookupBooking(slug: string, reference: string, phone: string) {
  return withPortal(slug, "lookup", 10, async (portal, tx) => {
    const p = requirePhone(phone, portal.restaurant.country);
    const [r] = await tx
      .select()
      .from(schema.reservations)
      .where(and(eq(schema.reservations.reference, reference.trim().toUpperCase()), eq(schema.reservations.guestPhone, p)));
    if (!r) throw new DomainError("No booking matches that reference and phone number.");
    return { reference: r.reference, status: r.status, startsAt: r.startsAt.toISOString(), party: r.partySize };
  });
}
