import { and, eq, lte, sql } from "drizzle-orm";
import { schema, type Tx } from "@/server/db";
import { enqueueTemplateMessage } from "./messaging";

/** Event triggers fire from domain code; scheduled triggers are evaluated daily by the job runner. */
export const TRIGGERS = {
  "customer.registered": { label: "Customer joins rewards", kind: "event" },
  "visit.verified": { label: "Verified visit recorded", kind: "event" },
  "loyalty.points_earned": { label: "Points earned", kind: "event" },
  "loyalty.reward_redeemed": { label: "Reward redeemed", kind: "event" },
  "reservation.confirmed": { label: "Reservation confirmed", kind: "event" },
  "birthday.upcoming": { label: "Birthday is coming up", kind: "scheduled", configKey: "daysBefore" },
  "customer.inactive": { label: "No visit for a number of days", kind: "scheduled", configKey: "days" },
  "loyalty.points_expiring": { label: "Points expire soon", kind: "scheduled", configKey: "days" },
} as const;
export type Trigger = keyof typeof TRIGGERS;

/**
 * Schedules every active workflow for this trigger. `eventKey` identifies the business event;
 * the unique (workflow, event_key) index makes repeated events and webhook retries no-ops.
 */
export async function emitAutomationEvent(
  tx: Tx,
  e: { restaurantId: string; trigger: Trigger; customerId: string; eventKey: string },
) {
  const flows = await tx
    .select()
    .from(schema.automationWorkflows)
    .where(and(eq(schema.automationWorkflows.trigger, e.trigger), eq(schema.automationWorkflows.isActive, true)));
  for (const f of flows) {
    await tx
      .insert(schema.automationExecutions)
      .values({
        restaurantId: e.restaurantId,
        workflowId: f.id,
        eventKey: e.eventKey,
        customerId: e.customerId,
        runAt: new Date(Date.now() + f.delayMinutes * 60_000),
      })
      .onConflictDoNothing();
  }
  return flows.length;
}

/** Runs due executions for one restaurant. Each execution produces at most one queued message. */
export async function runDueExecutions(tx: Tx, restaurantId: string, now = new Date()) {
  const due = await tx
    .select({ execution: schema.automationExecutions, workflow: schema.automationWorkflows })
    .from(schema.automationExecutions)
    .innerJoin(schema.automationWorkflows, eq(schema.automationWorkflows.id, schema.automationExecutions.workflowId))
    .where(and(eq(schema.automationExecutions.status, "scheduled"), lte(schema.automationExecutions.runAt, now)))
    .limit(100)
    .for("update", { of: schema.automationExecutions, skipLocked: true });

  let done = 0;
  for (const { execution, workflow } of due) {
    const finish = (status: "done" | "skipped" | "failed", result: string, messageLogId?: string) =>
      tx
        .update(schema.automationExecutions)
        .set({ status, result, messageLogId, attempts: sql`${schema.automationExecutions.attempts} + 1` })
        .where(eq(schema.automationExecutions.id, execution.id));

    if (!workflow.isActive) {
      await finish("skipped", "Workflow was switched off before this ran");
      continue;
    }
    if (!execution.customerId) {
      await finish("skipped", "Customer no longer exists");
      continue;
    }
    const outcome = await enqueueTemplateMessage(tx, {
      restaurantId,
      customerId: execution.customerId,
      templateId: workflow.templateId,
      reason: `Automation "${workflow.name}" (${workflow.trigger}, event ${execution.eventKey})`,
      dedupeKey: `automation:${execution.id}`,
    });
    if (outcome.queued) await finish("done", "Message queued", outcome.messageLogId);
    else await finish("skipped", outcome.skipReason, outcome.messageLogId);
    done++;
  }
  return done;
}

/** Daily scan for scheduled triggers. Event keys encode the period so each fires once per cycle. */
export async function scheduleTimedTriggers(tx: Tx, restaurantId: string, tz: string, now = new Date()) {
  const flows = await tx
    .select()
    .from(schema.automationWorkflows)
    .where(eq(schema.automationWorkflows.isActive, true));
  let scheduled = 0;
  for (const f of flows) {
    const def = TRIGGERS[f.trigger as Trigger] as { configKey?: string } | undefined;
    const n = Number((def?.configKey && f.triggerConfig[def.configKey]) ?? 0);
    let rows: { id: string; key: string }[] = [];
    if (f.trigger === "birthday.upcoming") {
      // Customers whose birthday (month/day in the restaurant's timezone) is exactly n days away.
      const r = await tx.execute<{ id: string; key: string }>(sql`
        select c.id, 'birthday:' || extract(year from (now() at time zone ${tz}) + make_interval(days => ${n}))::text as key
        from customers c
        where c.anonymized_at is null and c.birth_month is not null
          and c.birth_month = extract(month from (now() at time zone ${tz}) + make_interval(days => ${n}))
          and c.birth_day = extract(day from (now() at time zone ${tz}) + make_interval(days => ${n}))`);
      rows = r.rows;
    } else if (f.trigger === "customer.inactive" && n > 0) {
      // Keyed on the last visit, so a guest re-enters the flow only after visiting again.
      const r = await tx.execute<{ id: string; key: string }>(sql`
        select c.id, 'inactive:' || to_char(c.last_visit_at at time zone 'UTC', 'YYYYMMDDHH24MISS') as key
        from customers c
        where c.anonymized_at is null and c.last_visit_at is not null
          and c.last_visit_at < now() - make_interval(days => ${n})`);
      rows = r.rows;
    } else if (f.trigger === "loyalty.points_expiring" && n > 0) {
      const r = await tx.execute<{ id: string; key: string }>(sql`
        select t.customer_id as id, 'expiring:' || to_char(min(t.expires_at) at time zone 'UTC', 'YYYYMMDD') as key
        from loyalty_transactions t join loyalty_accounts a on a.id = t.account_id
        where t.points > 0 and a.balance > 0
          and t.expires_at > now() and t.expires_at <= now() + make_interval(days => ${n})
        group by t.customer_id`);
      rows = r.rows;
    }
    for (const row of rows) {
      const res = await tx
        .insert(schema.automationExecutions)
        .values({ restaurantId, workflowId: f.id, eventKey: row.key, customerId: row.id, runAt: now })
        .onConflictDoNothing()
        .returning({ id: schema.automationExecutions.id });
      scheduled += res.length;
    }
  }
  return scheduled;
}
