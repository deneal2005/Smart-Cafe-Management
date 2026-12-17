import { eq, sql } from "drizzle-orm";
import { db, schema, withTenant } from "@/server/db";
import { logger } from "@/server/lib/logger";
import { runDueExecutions, scheduleTimedTriggers } from "./services/automation";
import { runDueCampaigns } from "./services/campaigns";
import { awardBirthdayBonuses, expirePoints } from "./services/loyalty";
import { claimDueMessages, deliverClaimed } from "./services/messaging";

/**
 * One pass of background work, tenant by tenant, each inside that tenant's RLS scope.
 * Safe to run concurrently: rows are claimed with FOR UPDATE SKIP LOCKED and every write is idempotent.
 */
export async function runJobs(opts: { daily?: boolean } = {}) {
  const ids = await db.execute<{ job_restaurant_ids: string }>(sql`select job_restaurant_ids()`);
  const summary = { restaurants: ids.rows.length, executions: 0, campaignMessages: 0, delivered: 0, scheduled: 0, expired: 0, errors: 0 };
  for (const { job_restaurant_ids: restaurantId } of ids.rows) {
    try {
      const [r] = await withTenant(restaurantId, (tx) =>
        tx.select({ tz: schema.restaurants.timezone }).from(schema.restaurants).where(eq(schema.restaurants.id, restaurantId)),
      );
      if (opts.daily) {
        summary.scheduled += await withTenant(restaurantId, (tx) => scheduleTimedTriggers(tx, restaurantId, r.tz));
        summary.expired += await withTenant(restaurantId, (tx) => expirePoints(tx, restaurantId));
        await withTenant(restaurantId, (tx) => awardBirthdayBonuses(tx, restaurantId, r.tz));
      }
      summary.executions += await withTenant(restaurantId, (tx) => runDueExecutions(tx, restaurantId));
      summary.campaignMessages += await withTenant(restaurantId, (tx) => runDueCampaigns(tx, restaurantId, r.tz));
      const claimed = await withTenant(restaurantId, (tx) => claimDueMessages(tx));
      if (claimed.length) {
        await withTenant(restaurantId, (tx) => deliverClaimed(tx, claimed));
        summary.delivered += claimed.length;
      }
    } catch (err) {
      summary.errors++;
      logger.error("job_failed", { restaurantId, err });
    }
  }
  return summary;
}
