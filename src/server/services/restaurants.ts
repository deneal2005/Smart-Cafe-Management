import { eq, sql } from "drizzle-orm";
import { db, schema, withTenant, type Tx } from "@/server/db";
import { DomainError } from "@/server/errors";
import { hashPassword } from "@/server/lib/crypto";
import { audit } from "./activity";
import { createLink } from "./links";

export function slugify(name: string) {
  return (
    name
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "restaurant"
  );
}

/** Slug availability across tenants goes through the SECURITY DEFINER resolver (RLS hides other rows). */
export async function slugTaken(slug: string) {
  const r = await db.execute<{ restaurant_id: string }>(sql`select restaurant_id from portal_resolve_slug(${slug})`);
  return r.rows.length > 0;
}

export async function uniqueSlug(name: string) {
  const base = slugify(name);
  if (!(await slugTaken(base))) return base;
  for (let i = 2; i < 50; i++) {
    const candidate = `${base}-${i}`;
    if (!(await slugTaken(candidate))) return candidate;
  }
  return `${base}-${crypto.randomUUID().slice(0, 6)}`;
}

export const DEFAULT_TEMPLATES = [
  {
    name: "welcome_rewards",
    category: "utility" as const,
    body: "Hi {{1}}, welcome to {{2}} rewards. You will earn points on every bill. See your points any time: {{3}}",
    variables: ["customer.first_name", "restaurant.name", "restaurant.portal_url"],
  },
  {
    name: "thank_you_visit",
    category: "utility" as const,
    body: "Thanks for visiting {{1}}, {{2}}. Tell us how it went: {{3}}",
    variables: ["restaurant.name", "customer.first_name", "restaurant.portal_url"],
  },
  {
    name: "points_earned",
    category: "utility" as const,
    body: "Hi {{1}}, your points balance at {{2}} is now {{3}}.",
    variables: ["customer.first_name", "restaurant.name", "customer.points"],
  },
  {
    name: "booking_confirmed",
    category: "utility" as const,
    body: "Hi {{1}}, your table at {{2}} is confirmed. Manage your booking: {{3}}",
    variables: ["customer.first_name", "restaurant.name", "restaurant.portal_url"],
  },
  {
    name: "birthday_wish",
    category: "marketing" as const,
    body: "Happy birthday, {{1}}. Celebrate with us at {{2}} this month: {{3}}",
    variables: ["customer.first_name", "restaurant.name", "restaurant.portal_url"],
  },
  {
    name: "we_miss_you",
    category: "marketing" as const,
    body: "Hi {{1}}, it has been a while. Your {{2}} points are waiting at {{3}}.",
    variables: ["customer.first_name", "customer.points", "restaurant.name"],
  },
  {
    name: "otp_code",
    category: "authentication" as const,
    body: "{{1}} is your verification code.",
    variables: [],
  },
];

const DEFAULT_FLOWS: { name: string; trigger: string; template: string; delayMinutes: number; config?: Record<string, number> }[] = [
  { name: "Welcome new members", trigger: "customer.registered", template: "welcome_rewards", delayMinutes: 0 },
  { name: "Thank you after a visit", trigger: "visit.verified", template: "thank_you_visit", delayMinutes: 120 },
  { name: "Booking confirmation", trigger: "reservation.confirmed", template: "booking_confirmed", delayMinutes: 0 },
  { name: "Birthday greeting", trigger: "birthday.upcoming", template: "birthday_wish", delayMinutes: 0, config: { daysBefore: 3 } },
  { name: "Win back after 30 days", trigger: "customer.inactive", template: "we_miss_you", delayMinutes: 0, config: { days: 30 } },
];

/** Creates the default operational setup for a new restaurant (one branch, hours, programme, templates). */
export async function provisionRestaurant(tx: Tx, restaurantId: string, ownerUserId: string) {
  await tx.insert(schema.portalSettings).values({ restaurantId, welcomeTitle: "Welcome", welcomeMessage: "" });
  await tx.insert(schema.loyaltyPrograms).values({ restaurantId });
  const [branch] = await tx.insert(schema.branches).values({ restaurantId, name: "Main branch" }).returning();
  await tx.insert(schema.reservationSettings).values({ restaurantId, branchId: branch.id });
  await tx.insert(schema.operatingHours).values(
    [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ restaurantId, branchId: branch.id, weekday, opens: "11:00", closes: "23:00" })),
  );
  await createLink(tx, { restaurantId, scope: "restaurant", label: "Restaurant link" });
  await createLink(tx, { restaurantId, scope: "branch", branchId: branch.id, label: branch.name });
  const templates = await tx
    .insert(schema.messageTemplates)
    .values(DEFAULT_TEMPLATES.map((t) => ({ ...t, restaurantId, channel: "whatsapp", language: "en" })))
    .returning();
  const byName = new Map(templates.map((t) => [t.name, t.id]));
  await tx.insert(schema.automationWorkflows).values(
    DEFAULT_FLOWS.map((f) => ({
      restaurantId,
      name: f.name,
      trigger: f.trigger,
      templateId: byName.get(f.template)!,
      delayMinutes: f.delayMinutes,
      triggerConfig: f.config ?? {},
      isActive: false,
    })),
  );
  const [plan] = await tx.select().from(schema.subscriptionPlans).where(eq(schema.subscriptionPlans.code, "growth_month"));
  if (plan) {
    await tx.insert(schema.subscriptions).values({
      restaurantId,
      planId: plan.id,
      status: "trialing",
      trialEndsAt: new Date(Date.now() + plan.trialDays * 86_400_000),
    });
  }
  await audit(tx, { restaurantId, actorUserId: ownerUserId, action: "restaurant.created", targetType: "restaurant", targetId: restaurantId });
  return branch;
}

export async function registerRestaurant(input: {
  ownerName: string;
  email: string;
  password: string;
  restaurantName: string;
  phone?: string | null;
  timezone?: string;
}) {
  const email = input.email.trim().toLowerCase();
  const [exists] = await db.select({ id: schema.users.id }).from(schema.users).where(sql`lower(${schema.users.email}) = ${email}`);
  if (exists) {
    throw new DomainError("An account with this email already exists. Sign in instead.", "email_taken", {
      email: ["An account with this email already exists"],
    });
  }
  const passwordHash = await hashPassword(input.password);
  const [user] = await db.insert(schema.users).values({ email, name: input.ownerName.trim(), passwordHash }).returning();
  const restaurantId = crypto.randomUUID();
  const slug = await uniqueSlug(input.restaurantName);
  try {
    await withTenant(
      restaurantId,
      async (tx) => {
        await tx.insert(schema.restaurants).values({
          id: restaurantId,
          slug,
          name: input.restaurantName.trim(),
          phone: input.phone ?? null,
          email,
          timezone: input.timezone ?? "Asia/Kolkata",
        });
        await tx.insert(schema.memberships).values({ restaurantId, userId: user.id, role: "owner" });
        await provisionRestaurant(tx, restaurantId, user.id);
      },
      user.id,
    );
  } catch (err) {
    // Keep the system consistent: no orphan user when tenant provisioning fails.
    await db.delete(schema.users).where(eq(schema.users.id, user.id));
    throw err;
  }
  return { user, restaurantId, slug };
}
