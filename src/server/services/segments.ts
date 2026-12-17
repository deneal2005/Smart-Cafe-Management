import { and, sql, type SQL } from "drizzle-orm";
import { schema, type Tx } from "@/server/db";
import type { SegmentCondition, SegmentRules } from "@/server/db/schema";

const c = schema.customers;

const cmp = (col: SQL | typeof c.visitCount, op: "gte" | "lte" | "eq", v: number) =>
  op === "gte" ? sql`${col} >= ${v}` : op === "lte" ? sql`${col} <= ${v}` : sql`${col} = ${v}`;

/** Translates one condition to SQL. Only verified data is used (no inferred spend). */
export function conditionSql(cond: SegmentCondition, tz: string): SQL {
  switch (cond.field) {
    case "visit_count":
      return cmp(c.visitCount, cond.op, cond.value);
    case "last_visit_days":
      return cond.op === "gte"
        ? sql`(${c.lastVisitAt} is not null and ${c.lastVisitAt} <= now() - make_interval(days => ${cond.value}))`
        : sql`${c.lastVisitAt} >= now() - make_interval(days => ${cond.value})`;
    case "registered_days":
      return cond.op === "gte"
        ? sql`${c.createdAt} <= now() - make_interval(days => ${cond.value})`
        : sql`${c.createdAt} >= now() - make_interval(days => ${cond.value})`;
    case "verified_spend":
      return cmp(sql`${c.verifiedSpendMinor}`, cond.op, cond.value);
    case "birthday_month":
      return cond.op === "current"
        ? sql`${c.birthMonth} = extract(month from now() at time zone ${tz})`
        : sql`${c.birthMonth} = extract(month from (now() at time zone ${tz}) + interval '1 month')`;
    case "loyalty_member":
      return cond.value
        ? sql`exists (select 1 from loyalty_accounts a where a.customer_id = ${c.id})`
        : sql`not exists (select 1 from loyalty_accounts a where a.customer_id = ${c.id})`;
    case "marketing_consent": {
      const granted = sql`(select status from customer_consents cc where cc.customer_id = ${c.id}
        and cc.channel = 'whatsapp' and cc.purpose = 'marketing' order by cc.created_at desc limit 1) = 'granted'`;
      return cond.value ? granted : sql`not coalesce(${granted}, false)`;
    }
    case "branch":
      return sql`exists (select 1 from activity_events e where e.customer_id = ${c.id}
        and e.type = 'visit.verified' and e.branch_id = ${cond.value}::uuid)`;
    case "upcoming_reservation":
      return cond.value
        ? sql`exists (select 1 from reservations r where r.customer_id = ${c.id} and r.starts_at > now() and r.status in ('pending','confirmed'))`
        : sql`not exists (select 1 from reservations r where r.customer_id = ${c.id} and r.starts_at > now() and r.status in ('pending','confirmed'))`;
  }
}

export function segmentWhere(rules: SegmentRules, tz: string): SQL {
  const parts = [sql`${c.anonymizedAt} is null`, ...rules.conditions.map((x) => conditionSql(x, tz))];
  return and(...parts)!;
}

export async function segmentCount(tx: Tx, rules: SegmentRules, tz: string) {
  const [r] = await tx.select({ n: sql<number>`count(*)::int` }).from(c).where(segmentWhere(rules, tz));
  return r.n;
}

export async function segmentMembers(tx: Tx, rules: SegmentRules, tz: string, limit = 50_000) {
  return tx.select().from(c).where(segmentWhere(rules, tz)).limit(limit);
}

/** Ready-made segments offered in the UI. */
export const PRESET_SEGMENTS: { name: string; description: string; rules: SegmentRules }[] = [
  { name: "First-time visitors", description: "Exactly one verified visit", rules: { match: "all", conditions: [{ field: "visit_count", op: "eq", value: 1 }] } },
  { name: "Returning customers", description: "Two or more verified visits", rules: { match: "all", conditions: [{ field: "visit_count", op: "gte", value: 2 }] } },
  { name: "Frequent visitors", description: "Six or more verified visits", rules: { match: "all", conditions: [{ field: "visit_count", op: "gte", value: 6 }] } },
  { name: "Inactive for 30 days", description: "Visited before, not in the last 30 days", rules: { match: "all", conditions: [{ field: "last_visit_days", op: "gte", value: 30 }] } },
  { name: "Birthday this month", description: "Birthday shared by the guest", rules: { match: "all", conditions: [{ field: "birthday_month", op: "current" }] } },
  { name: "Rewards members", description: "Joined the loyalty programme", rules: { match: "all", conditions: [{ field: "loyalty_member", op: "is", value: true }] } },
  { name: "Upcoming reservations", description: "Has a pending or confirmed booking", rules: { match: "all", conditions: [{ field: "upcoming_reservation", op: "is", value: true }] } },
];
