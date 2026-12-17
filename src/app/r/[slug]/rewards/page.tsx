import type { Metadata } from "next";
import { and, asc, desc, eq } from "drizzle-orm";
import { schema, withTenant } from "@/server/db";
import { loadCustomer, loadPortal } from "@/server/portal";
import { customerLedger, expiringSoon } from "@/server/services/loyalty";
import { currentConsent } from "@/server/services/messaging";
import { CONSENT_TEXT } from "@/lib/consent-text";
import { formatMoney } from "@/lib/utils";
import { Track } from "../track";
import { JoinOrSignIn, MemberView } from "./rewards-client";

export const metadata: Metadata = { title: "Rewards" };

export default async function RewardsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const portal = (await loadPortal(slug))!;
  const { restaurant, program } = portal;
  if (!program?.isEnabled) {
    return <p className="px-6 py-16 text-center text-[15px] text-fg-2">The rewards programme is not open right now.</p>;
  }
  const me = await loadCustomer(slug, restaurant.id);
  const rewards = await withTenant(restaurant.id, (tx) =>
    tx.select().from(schema.loyaltyRewards).where(eq(schema.loyaltyRewards.isActive, true)).orderBy(asc(schema.loyaltyRewards.pointsCost)),
  );
  const earnRule = `${program.earnPoints} ${program.earnPoints === 1 ? "point" : "points"} for every ${formatMoney(program.earnPerMinor, restaurant.currency)} spent${program.minBillMinor > 0 ? ` on bills over ${formatMoney(program.minBillMinor, restaurant.currency)}` : ""}`;
  const rewardList = rewards.map((r) => ({ id: r.id, name: r.name, description: r.description, pointsCost: r.pointsCost, outOfStock: r.stock !== null && r.stock <= 0 }));

  if (!me?.account) {
    return (
      <>
        <Track slug={slug} type="rewards.view" />
        <JoinOrSignIn
          slug={slug}
          programName={program.name}
          earnRule={earnRule}
          welcomeBonus={program.welcomeBonus}
          rewards={rewardList.slice(0, 4)}
          consent={{ updates: CONSENT_TEXT.transactional(restaurant.name), offers: CONSENT_TEXT.marketing(restaurant.name) }}
          terms={program.terms}
          pendingCustomerName={me?.customer.name ?? null}
        />
      </>
    );
  }

  const data = await withTenant(restaurant.id, async (tx) => ({
    ledger: await customerLedger(tx, me.customer.id, 30),
    vouchers: await tx
      .select({ r: schema.rewardRedemptions, name: schema.loyaltyRewards.name })
      .from(schema.rewardRedemptions)
      .innerJoin(schema.loyaltyRewards, eq(schema.loyaltyRewards.id, schema.rewardRedemptions.rewardId))
      .where(and(eq(schema.rewardRedemptions.customerId, me.customer.id), eq(schema.rewardRedemptions.status, "issued")))
      .orderBy(desc(schema.rewardRedemptions.createdAt)),
    expiring: await expiringSoon(tx, me.customer.id, me.account!.balance, 30),
    offers: await currentConsent(tx, me.customer.id, "whatsapp", "marketing"),
  }));

  return (
    <>
      <Track slug={slug} type="rewards.view" />
      <MemberView
        slug={slug}
        programName={program.name}
        tz={restaurant.timezone}
        earnRule={earnRule}
        name={me.customer.name}
        phone={me.customer.phone ?? ""}
        verified={me.verified}
        balance={me.account.balance}
        lifetime={me.account.lifetimeEarned}
        visits={me.customer.visitCount}
        referralCode={me.customer.referralCode}
        referralBonus={program.referrerBonus}
        rewards={rewardList}
        vouchers={data.vouchers.map((v) => ({ id: v.r.id, code: v.r.code, name: v.name, expiresAt: v.r.expiresAt.toISOString() }))}
        ledger={data.ledger.map((t) => ({ id: t.id, points: t.points, reason: t.reason, at: t.createdAt.toISOString(), kind: t.kind }))}
        expiring={{ points: data.expiring.points, next: data.expiring.nextExpiry?.toISOString() ?? null }}
        expiryDays={program.pointsExpiryDays}
        offersOn={data.offers}
        terms={program.terms}
      />
    </>
  );
}
