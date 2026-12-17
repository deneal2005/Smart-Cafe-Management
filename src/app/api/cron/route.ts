import { timingSafeEqual } from "node:crypto";
import { env } from "@/server/env";
import { runJobs } from "@/server/jobs";

/** Message delivery and automations can run for a while on a busy account. */
export const maxDuration = 60;

/**
 * For hosts without a long-running worker. Call every minute with
 *   Authorization: Bearer $CRON_SECRET   (add ?daily=1 once a day)
 * POST is for external schedulers; GET is what Vercel Cron sends (it adds the same
 * bearer header automatically when CRON_SECRET is set on the project).
 */
async function handle(req: Request) {
  const given = Buffer.from(req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "");
  const expected = Buffer.from(env().CRON_SECRET);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return new Response("Unauthorized", { status: 401 });
  const daily = new URL(req.url).searchParams.get("daily") === "1";
  return Response.json(await runJobs({ daily }));
}

export const GET = handle;
export const POST = handle;
