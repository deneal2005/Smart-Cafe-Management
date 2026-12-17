import type { Metadata } from "next";
import { desc, eq, gte, sql } from "drizzle-orm";
import { db, schema, withPlatform } from "@/server/db";
import { requirePlatform } from "@/server/platform";
import { Badge, Card, CardHeader, PageHeader, Table } from "@/components/ui/surface";
import { formatDateTime, requestNow, titleCase } from "@/lib/utils";

export const metadata: Metadata = { title: "Platform · Health" };

export default async function HealthPage() {
  const { user } = await requirePlatform("health");
  const data = await withPlatform(user.id, async (tx) => ({
    conns: (await tx.execute<{ restaurant_id: string; provider: string; status: string; last_error: string | null; last_checked_at: string | null }>(sql`select * from platform_integration_health()`)).rows,
    names: await tx.select({ id: schema.restaurants.id, name: schema.restaurants.name }).from(schema.restaurants),
  }));
  const since = new Date(requestNow() - 7 * 86_400_000);
  const hooks = await db.select({ status: schema.webhookEvents.status, valid: schema.webhookEvents.signatureValid, n: sql<number>`count(*)::int` }).from(schema.webhookEvents).where(gte(schema.webhookEvents.receivedAt, since)).groupBy(schema.webhookEvents.status, schema.webhookEvents.signatureValid);
  const failures = await db.select().from(schema.webhookEvents).where(eq(schema.webhookEvents.status, "failed")).orderBy(desc(schema.webhookEvents.receivedAt)).limit(20);
  const name = new Map(data.names.map((n) => [n.id, n.name]));
  return (
    <>
      <PageHeader title="Integration health" description="Connection state is the result of the last live check against each provider." />
      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader title="Connections" />
          {data.conns.length === 0 ? <p className="px-5 py-4 text-[13px] text-fg-3">No restaurant has set up an integration yet.</p> : (
            <Table>
              <thead><tr><th>Restaurant</th><th>Provider</th><th>Status</th><th>Last check</th><th>Last error</th></tr></thead>
              <tbody>{data.conns.map((c) => <tr key={`${c.restaurant_id}${c.provider}`}><td>{name.get(c.restaurant_id)}</td><td>{c.provider}</td><td><Badge tone={c.status === "connected" ? "positive" : c.status === "error" ? "negative" : "neutral"}>{titleCase(c.status)}</Badge></td><td>{c.last_checked_at ? formatDateTime(c.last_checked_at, "UTC") : "—"}</td><td className="max-w-[260px] truncate text-fg-2">{c.last_error}</td></tr>)}</tbody>
            </Table>
          )}
        </Card>
        <Card>
          <CardHeader title="Webhooks, last 7 days" />
          <ul className="divide-y divide-line">
            {hooks.length === 0 ? <li className="px-5 py-4 text-[13px] text-fg-3">None received.</li> : hooks.map((h) => <li key={`${h.status}${h.valid}`} className="flex justify-between px-5 py-2.5 text-[13px]"><span>{titleCase(h.status)}{h.valid ? "" : " (bad signature)"}</span><span className="tnum font-mono">{h.n}</span></li>)}
          </ul>
          {failures.length > 0 && <div className="border-t border-line px-5 py-3 text-[12px] text-negative">{failures.map((f) => <p key={f.id}>{formatDateTime(f.receivedAt, "UTC")}: {f.error}</p>)}</div>}
        </Card>
      </div>
    </>
  );
}
