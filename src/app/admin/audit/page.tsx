import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { requirePlatform } from "@/server/platform";
import { Card, PageHeader, Table } from "@/components/ui/surface";
import { formatDateTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Platform · Audit" };

export default async function AuditPage() {
  await requirePlatform("audit");
  const rows = await db
    .select({ a: schema.platformAuditLogs, who: schema.users.name })
    .from(schema.platformAuditLogs)
    .leftJoin(schema.users, eq(schema.users.id, schema.platformAuditLogs.actorUserId))
    .orderBy(desc(schema.platformAuditLogs.createdAt))
    .limit(200);
  return (
    <>
      <PageHeader title="Platform audit log" description="Every operator action, append-only." />
      <Card>
        <Table>
          <thead><tr><th>When</th><th>Operator</th><th>Action</th><th>Restaurant</th><th>Details</th></tr></thead>
          <tbody>{rows.map(({ a, who }) => <tr key={a.id}><td className="whitespace-nowrap">{formatDateTime(a.createdAt, "UTC")}</td><td>{who}</td><td className="font-mono text-[12px]">{a.action}</td><td className="font-mono text-[11px] text-fg-3">{a.restaurantId?.slice(0, 8)}</td><td className="max-w-[420px] truncate font-mono text-[11px] text-fg-3">{JSON.stringify(a.metadata)}</td></tr>)}</tbody>
        </Table>
      </Card>
    </>
  );
}
