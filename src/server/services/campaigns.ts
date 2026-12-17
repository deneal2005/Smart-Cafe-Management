import { and, eq, lte, sql } from "drizzle-orm";
import { schema, type Tx } from "@/server/db";
import { DomainError } from "@/server/errors";
import { loadEntitlements } from "@/server/entitlements";
import type { SegmentRules } from "@/server/db/schema";
import { segmentMembers, segmentWhere } from "./segments";
import { enqueueTemplateMessage } from "./messaging";

const EVERYONE: SegmentRules = { match: "all", conditions: [] };

async function rulesFor(tx: Tx, segmentId: string | null) {
  if (!segmentId) return EVERYONE;
  const [s] = await tx.select().from(schema.customerSegments).where(eq(schema.customerSegments.id, segmentId));
  if (!s) throw new DomainError("Segment not found.");
  return s.rules;
}

/** How many guests the campaign reaches, and how many are excluded and why. */
export async function previewAudience(tx: Tx, a: { segmentId: string | null; templateId: string; tz: string }) {
  const [t] = await tx.select().from(schema.messageTemplates).where(eq(schema.messageTemplates.id, a.templateId));
  if (!t) throw new DomainError("Choose a template.");
  const purpose = t.category === "marketing" ? "marketing" : "transactional";
  const rules = await rulesFor(tx, a.segmentId);
  const c = schema.customers;
  const consent = sql`(select status::text from customer_consents cc where cc.customer_id = ${c.id} and cc.channel = 'whatsapp' and cc.purpose = ${purpose} order by cc.created_at desc limit 1)`;
  const [row] = await tx
    .select({
      inSegment: sql<number>`count(*)::int`,
      noPhone: sql<number>`count(*) filter (where ${c.phone} is null)::int`,
      noConsent: sql<number>`count(*) filter (where ${c.phone} is not null and coalesce(${consent}, 'none') <> 'granted')::int`,
      withdrawn: sql<number>`count(*) filter (where ${consent} = 'withdrawn')::int`,
    })
    .from(c)
    .where(segmentWhere(rules, a.tz));
  return { ...row, eligible: row.inSegment - row.noPhone - row.noConsent, purpose, templateStatus: t.providerStatus };
}

/** Builds the recipient list (with exclusion reasons) and queues one message per eligible guest. */
export async function sendCampaign(tx: Tx, restaurantId: string, campaignId: string, tz: string) {
  const [camp] = await tx.select().from(schema.campaigns).where(eq(schema.campaigns.id, campaignId)).for("update");
  if (!camp || camp.status !== "scheduled") return 0;
  if (!camp.approvedAt) throw new DomainError("Campaign has not been approved.");
  await tx.update(schema.campaigns).set({ status: "sending" }).where(eq(schema.campaigns.id, camp.id));
  const ent = await loadEntitlements(tx, restaurantId);
  const members = await segmentMembers(tx, await rulesFor(tx, camp.segmentId), tz);
  let queued = 0;
  for (const m of members) {
    const outcome = await enqueueTemplateMessage(tx, {
      restaurantId,
      customerId: m.id,
      templateId: camp.templateId,
      reason: `Campaign "${camp.name}"`,
      dedupeKey: `campaign:${camp.id}:${m.id}`,
      monthlyLimit: ent.limits.monthlyMessages,
    });
    await tx
      .insert(schema.campaignRecipients)
      .values({ restaurantId, campaignId: camp.id, customerId: m.id, messageLogId: outcome.messageLogId ?? null, excludedReason: outcome.queued ? null : outcome.skipReason })
      .onConflictDoNothing();
    if (outcome.queued) queued++;
  }
  await tx.update(schema.campaigns).set({ status: "sent" }).where(eq(schema.campaigns.id, camp.id));
  return queued;
}

export async function runDueCampaigns(tx: Tx, restaurantId: string, tz: string) {
  const due = await tx
    .select({ id: schema.campaigns.id })
    .from(schema.campaigns)
    .where(and(eq(schema.campaigns.status, "scheduled"), lte(schema.campaigns.scheduledAt, new Date())));
  let n = 0;
  for (const d of due) n += await sendCampaign(tx, restaurantId, d.id, tz);
  return n;
}

