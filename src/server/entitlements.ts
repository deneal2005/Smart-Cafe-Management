import { eq } from "drizzle-orm";
import type { Tx } from "@/server/db";
import { schema } from "@/server/db";
import type { PlanEntitlements } from "@/server/db/schema";

export type Feature =
  | "portal"
  | "menu"
  | "loyalty"
  | "feedback"
  | "offers"
  | "reservations"
  | "crm"
  | "whatsapp"
  | "campaigns"
  | "automations"
  | "analytics";

/** Kept working after a subscription lapses so printed QR codes never lead to a dead page. */
const ALWAYS_ON: Feature[] = ["portal", "menu", "feedback"];

export type Entitlements = {
  planName: string;
  status: string;
  features: Set<Feature>;
  limits: PlanEntitlements["limits"];
  trialEndsAt: Date | null;
  lapsed: boolean;
};

export function resolveEntitlements(
  sub: { status: string; trialEndsAt: Date | null; currentPeriodEnd: Date | null } | undefined,
  plan: { name: string; entitlements: PlanEntitlements } | undefined,
  now = new Date(),
): Entitlements {
  const base = { features: new Set<Feature>(ALWAYS_ON), limits: { branches: 1, staff: 1, monthlyMessages: 0 } };
  if (!sub || !plan) return { ...base, planName: "None", status: "none", trialEndsAt: null, lapsed: true };
  const trialOk = sub.status === "trialing" && sub.trialEndsAt !== null && sub.trialEndsAt > now;
  // past_due keeps access during the provider's retry window; the period end bounds it.
  const paidOk =
    (sub.status === "active" || sub.status === "past_due") &&
    (sub.currentPeriodEnd === null || sub.currentPeriodEnd > now);
  const ok = trialOk || paidOk;
  return {
    planName: plan.name,
    status: sub.status === "trialing" && !trialOk ? "expired" : sub.status,
    features: ok ? new Set([...ALWAYS_ON, ...(plan.entitlements.features as Feature[])]) : base.features,
    limits: ok ? plan.entitlements.limits : base.limits,
    trialEndsAt: sub.trialEndsAt,
    lapsed: !ok,
  };
}

export async function loadEntitlements(tx: Tx, restaurantId: string): Promise<Entitlements> {
  const [row] = await tx
    .select({ sub: schema.subscriptions, plan: schema.subscriptionPlans })
    .from(schema.subscriptions)
    .innerJoin(schema.subscriptionPlans, eq(schema.subscriptionPlans.id, schema.subscriptions.planId))
    .where(eq(schema.subscriptions.restaurantId, restaurantId))
    .limit(1);
  return resolveEntitlements(row?.sub, row?.plan);
}
