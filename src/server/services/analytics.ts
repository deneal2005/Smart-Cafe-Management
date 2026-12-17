import { sql } from "drizzle-orm";
import type { Tx } from "@/server/db";

export type Range = { from: Date; to: Date; branchId?: string | null; tz: string };

const branchFilter = (r: Range, col = "branch_id") => (r.branchId ? sql.raw(`and ${col} = '${r.branchId.replace(/[^0-9a-f-]/g, "")}'`) : sql``);

/** Headline counts for the overview. Every figure is a count of recorded rows; nothing is modelled. */
export async function overview(tx: Tx, r: Range) {
  const from = r.from.toISOString();
  const to = r.to.toISOString();
  const [row] = (
    await tx.execute<Record<string, number | null>>(sql`
    select
      (select count(distinct visitor_id) from activity_events where type = 'portal.visit' and occurred_at >= ${from}::timestamptz and occurred_at < ${to}::timestamptz ${branchFilter(r)})::int as visitors,
      (select count(*) from activity_events where type = 'portal.scan' and occurred_at >= ${from}::timestamptz and occurred_at < ${to}::timestamptz ${branchFilter(r)})::int as scans,
      (select count(*) from activity_events where type = 'portal.scan' and metadata->>'via' = 'nfc' and occurred_at >= ${from}::timestamptz and occurred_at < ${to}::timestamptz ${branchFilter(r)})::int as nfc_scans,
      (select count(*) from customers where anonymized_at is null and created_at >= ${from}::timestamptz and created_at < ${to}::timestamptz)::int as new_customers,
      (select count(*) from loyalty_accounts)::int as members,
      (select count(*) from activity_events where type = 'visit.verified' and occurred_at >= ${from}::timestamptz and occurred_at < ${to}::timestamptz ${branchFilter(r)})::int as verified_visits,
      (select count(distinct customer_id) from activity_events e where type = 'visit.verified' and occurred_at >= ${from}::timestamptz and occurred_at < ${to}::timestamptz ${branchFilter(r)}
         and exists (select 1 from activity_events p where p.customer_id = e.customer_id and p.type = 'visit.verified' and p.occurred_at < e.occurred_at - interval '1 hour'))::int as returning_customers,
      (select count(distinct customer_id) from activity_events where type = 'visit.verified' and occurred_at >= ${from}::timestamptz and occurred_at < ${to}::timestamptz ${branchFilter(r)})::int as visiting_customers,
      (select count(*) from reservations where starts_at >= ${from}::timestamptz and starts_at < ${to}::timestamptz ${branchFilter(r)})::int as reservations,
      (select count(*) from reservations where status = 'no_show' and starts_at >= ${from}::timestamptz and starts_at < ${to}::timestamptz ${branchFilter(r)})::int as no_shows,
      (select count(*) from customer_feedback where created_at >= ${from}::timestamptz and created_at < ${to}::timestamptz ${branchFilter(r)})::int as feedback,
      (select round(avg(overall_rating)::numeric, 1) from customer_feedback where created_at >= ${from}::timestamptz and created_at < ${to}::timestamptz ${branchFilter(r)})::float as avg_rating,
      (select count(*) from customer_feedback where status <> 'resolved' and category = 'complaint')::int as open_complaints,
      (select count(*) from marketing_campaigns where status in ('scheduled','sending'))::int as active_campaigns,
      (select count(*) from message_logs where status in ('sent','delivered','read') and created_at >= ${from}::timestamptz and created_at < ${to}::timestamptz)::int as messages_sent,
      (select coalesce(sum(points) filter (where kind in ('earn','bonus')), 0) from loyalty_transactions where created_at >= ${from}::timestamptz and created_at < ${to}::timestamptz)::int as points_issued,
      (select coalesce(-sum(points) filter (where kind = 'redeem'), 0) from loyalty_transactions where created_at >= ${from}::timestamptz and created_at < ${to}::timestamptz)::int as points_redeemed,
      (select coalesce(sum(balance), 0) from loyalty_accounts)::int as points_outstanding
  `)
  ).rows;
  return row as Record<string, number | null>;
}

/** Daily series of portal visitors and verified visits, in the restaurant's local days. */
export async function dailySeries(tx: Tx, r: Range) {
  const res = await tx.execute<{ day: string; visitors: number; visits: number }>(sql`
    with days as (
      select generate_series(date_trunc('day', ${r.from.toISOString()}::timestamptz at time zone ${r.tz}),
                             date_trunc('day', (${r.to.toISOString()}::timestamptz - interval '1 second') at time zone ${r.tz}), interval '1 day')::date as day
    )
    select to_char(d.day, 'YYYY-MM-DD') as day,
      (select count(distinct visitor_id) from activity_events e where e.type = 'portal.visit'
         and (e.occurred_at at time zone ${r.tz})::date = d.day ${branchFilter(r, "e.branch_id")})::int as visitors,
      (select count(*) from activity_events e where e.type = 'visit.verified'
         and (e.occurred_at at time zone ${r.tz})::date = d.day ${branchFilter(r, "e.branch_id")})::int as visits
    from days d order by d.day`);
  return res.rows;
}

export async function recentActivity(tx: Tx, limit = 12) {
  const res = await tx.execute<{ id: string; type: string; occurred_at: string; name: string | null; metadata: Record<string, unknown>; reliability: string }>(sql`
    select e.id, e.type, e.occurred_at, c.name, e.metadata, e.reliability
    from activity_events e left join customers c on c.id = e.customer_id
    where e.type in ('customer.registered','visit.verified','loyalty.reward_redeemed','feedback.submitted','reservation.created')
    order by e.occurred_at desc limit ${limit}`);
  return res.rows;
}

/** Customers grouped by first verified visit month, with share that returned in later months. */
export async function retentionCohorts(tx: Tx, tz: string, months = 6) {
  const res = await tx.execute<{ cohort: string; size: number; m1: number; m2: number; m3: number }>(sql`
    with v as (
      select customer_id, date_trunc('month', occurred_at at time zone ${tz}) as m
      from activity_events where type = 'visit.verified' and customer_id is not null group by 1, 2
    ), f as (select customer_id, min(m) as first from v group by 1)
    select to_char(f.first, 'YYYY-MM') as cohort, count(*)::int as size,
      count(*) filter (where exists (select 1 from v where v.customer_id = f.customer_id and v.m = f.first + interval '1 month'))::int as m1,
      count(*) filter (where exists (select 1 from v where v.customer_id = f.customer_id and v.m = f.first + interval '2 month'))::int as m2,
      count(*) filter (where exists (select 1 from v where v.customer_id = f.customer_id and v.m = f.first + interval '3 month'))::int as m3
    from f where f.first >= date_trunc('month', now() at time zone ${tz}) - make_interval(months => ${months})
    group by f.first order by f.first`);
  return res.rows;
}
