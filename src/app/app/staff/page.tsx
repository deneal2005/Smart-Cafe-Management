import type { Metadata } from "next";
import { asc, eq } from "drizzle-orm";
import { requireRestaurant } from "@/server/auth/context";
import { schema, withTenant } from "@/server/db";
import { PERMISSIONS, ROLE_LABELS, ROLE_PERMISSIONS } from "@/server/auth/permissions";
import { Badge, Card, PageHeader, Table } from "@/components/ui/surface";
import { relativeTime } from "@/lib/utils";
import { gate } from "../guard";
import { EditMember, InviteStaff } from "./client";

export const metadata: Metadata = { title: "Staff & access" };

export default async function StaffPage() {
  const ctx = await requireRestaurant();
  const blocked = gate(ctx, ["staff.manage"]);
  if (blocked) return blocked;
  const data = await withTenant(ctx.restaurant.id, async (tx) => ({
    members: await tx
      .select({ m: schema.memberships, name: schema.users.name, email: schema.users.email, lastLogin: schema.users.lastLoginAt })
      .from(schema.memberships)
      .innerJoin(schema.users, eq(schema.users.id, schema.memberships.userId))
      .orderBy(asc(schema.memberships.createdAt)),
    branches: await tx.select({ id: schema.branches.id, name: schema.branches.name }).from(schema.branches),
  }));
  const active = data.members.filter((x) => x.m.status !== "disabled").length;
  const isOwner = ctx.membership.role === "owner";
  return (
    <>
      <PageHeader
        title="Staff & access"
        description={`${active} of ${ctx.entitlements.limits.staff} team members on your plan. Every permission is checked on the server, so hiding a menu item is never the only protection.`}
        actions={<InviteStaff roles={ROLE_LABELS} branches={data.branches} canMakeOwner={isOwner} />}
      />
      <Card>
        <Table>
          <thead><tr><th>Name</th><th>Role</th><th>Branches</th><th>Custom</th><th>Last sign-in</th><th>Status</th><th /></tr></thead>
          <tbody>
            {data.members.map(({ m, name, email, lastLogin }) => (
              <tr key={m.id}>
                <td><p className="font-medium">{name}{m.userId === ctx.user.id && <span className="ml-1.5 text-[12px] font-normal text-fg-3">you</span>}</p><p className="text-[12px] text-fg-3">{email}</p></td>
                <td>{ROLE_LABELS[m.role]}</td>
                <td className="text-fg-2">{m.branchIds?.length ? data.branches.filter((b) => m.branchIds!.includes(b.id)).map((b) => b.name).join(", ") : "All"}</td>
                <td className="text-[12px] text-fg-2">{m.grants.length || m.revokes.length ? `+${m.grants.length} / −${m.revokes.length}` : "—"}</td>
                <td className="text-fg-2">{lastLogin ? relativeTime(lastLogin) : "Never"}</td>
                <td><Badge tone={m.status === "active" ? "positive" : "neutral"}>{m.status === "disabled" ? "Removed" : m.status === "invited" ? "Invited" : "Active"}</Badge></td>
                <td className="text-right">
                  {m.userId !== ctx.user.id && (isOwner || m.role !== "owner") && (
                    <EditMember
                      m={{ id: m.id, name, role: m.role, status: m.status, branchIds: m.branchIds ?? [], grants: m.grants, revokes: m.revokes }}
                      roles={ROLE_LABELS}
                      branches={data.branches}
                      permissions={PERMISSIONS}
                      rolePermissions={ROLE_PERMISSIONS}
                      canMakeOwner={isOwner}
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      <h2 className="mb-3 mt-8 text-[15px] font-medium">What each role can do</h2>
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead>
              <tr className="text-left text-fg-3">
                <th className="px-5 py-2 font-medium">Permission</th>
                {Object.values(ROLE_LABELS).map((l) => <th key={l} className="px-2 py-2 text-center font-medium">{l}</th>)}
              </tr>
            </thead>
            <tbody>
              {Object.entries(PERMISSIONS).map(([k, label]) => (
                <tr key={k} className="border-t border-line">
                  <td className="px-5 py-1.5 text-fg-2">{label}</td>
                  {Object.keys(ROLE_LABELS).map((r) => (
                    <td key={r} className="px-2 py-1.5 text-center">{(ROLE_PERMISSIONS[r as keyof typeof ROLE_PERMISSIONS] as string[]).includes(k) ? <span className="text-accent" aria-label="yes">●</span> : <span className="text-line-strong" aria-label="no">·</span>}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
