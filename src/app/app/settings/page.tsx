import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { requireRestaurant } from "@/server/auth/context";
import { schema, withTenant } from "@/server/db";
import { Card, CardHeader, PageHeader, Table } from "@/components/ui/surface";
import { formatDateTime } from "@/lib/utils";
import { gate } from "../guard";
import { ProfileForm, SupportForm } from "./client";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const ctx = await requireRestaurant();
  const blocked = gate(ctx, ["restaurant.manage", "customers.privacy", "audit.view"]);
  if (blocked) return blocked;
  const logs = ctx.can("audit.view")
    ? await withTenant(ctx.restaurant.id, (tx) =>
        tx
          .select({ a: schema.auditLogs, who: schema.users.name })
          .from(schema.auditLogs)
          .leftJoin(schema.users, eq(schema.users.id, schema.auditLogs.actorUserId))
          .orderBy(desc(schema.auditLogs.createdAt))
          .limit(100),
      )
    : [];
  return (
    <>
      <PageHeader title="Settings" />
      <div className="flex flex-col gap-5">
        {ctx.can("restaurant.manage") && (
          <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
            <Card><CardHeader title="Restaurant details" /><div className="px-5 py-5"><ProfileForm r={ctx.restaurant} /></div></Card>
            <Card className="self-start"><CardHeader title="Contact platform support" description="Requests go to the platform team. They cannot see your guest data unless you add them as a team member." /><div className="px-5 py-5"><SupportForm /></div></Card>
          </div>
        )}
        <Card>
          <CardHeader title="Data and privacy" />
          <div className="grid gap-4 px-5 py-4 text-[13px] text-fg-2 md:grid-cols-3">
            <p><span className="font-medium text-fg">Access and correction.</span> Open a guest under Customers to export everything held about them as JSON or correct their details.</p>
            <p><span className="font-medium text-fg">Erasure.</span> Erasing a guest removes name, phone, email and birthday, withdraws consent and keeps only anonymous totals.</p>
            <p><span className="font-medium text-fg">Retention.</span> Data is kept while your account exists, including after a plan ends. Ask platform support to close the account and delete it.</p>
          </div>
        </Card>
        {ctx.can("audit.view") && (
          <Card>
            <CardHeader title="Audit log" description="Sensitive actions in this restaurant. Entries cannot be changed or deleted." />
            <Table>
              <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Details</th></tr></thead>
              <tbody>
                {logs.map(({ a, who }) => (
                  <tr key={a.id}>
                    <td className="whitespace-nowrap">{formatDateTime(a.createdAt, ctx.restaurant.timezone)}</td>
                    <td>{who ?? a.actorLabel ?? "System"}</td>
                    <td className="font-mono text-[12px]">{a.action}</td>
                    <td className="max-w-[420px] truncate font-mono text-[11px] text-fg-3">{Object.keys(a.metadata).length ? JSON.stringify(a.metadata) : ""}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        )}
      </div>
    </>
  );
}
