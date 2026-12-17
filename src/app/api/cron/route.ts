import { timingSafeEqual } from "node:crypto";
import { env } from "@/server/env";
import { runJobs } from "@/server/jobs";

/**
 * For hosts without a long-running worker: call every minute with
 *   Authorization: Bearer $CRON_SECRET   (add ?daily=1 once a day)
 */
export async function POST(req: Request) {
  const given = Buffer.from(req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "");
  const expected = Buffer.from(env().CRON_SECRET);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return new Response("Unauthorized", { status: 401 });
  const daily = new URL(req.url).searchParams.get("daily") === "1";
  return Response.json(await runJobs({ daily }));
}
