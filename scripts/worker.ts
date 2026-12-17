/**
 * Background worker: delivers queued messages, runs automations every minute and the daily
 * scans (birthdays, inactivity, points expiry) once per day. Run one or more instances.
 *   npm run worker
 */
import "dotenv/config";
import { runJobs } from "../src/server/jobs";
import { logger } from "../src/server/lib/logger";

let lastDaily = "";
let stopping = false;
process.on("SIGTERM", () => (stopping = true));
process.on("SIGINT", () => (stopping = true));

while (!stopping) {
  const today = new Date().toISOString().slice(0, 10);
  const daily = today !== lastDaily;
  const summary = await runJobs({ daily });
  if (daily) lastDaily = today;
  if (summary.executions || summary.delivered || summary.scheduled || summary.expired || summary.errors) {
    logger.info("worker_tick", summary);
  }
  await new Promise((r) => setTimeout(r, 60_000));
}
process.exit(0);
