"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ActionForm, Field, Input, Select, SubmitButton } from "@/components/ui/form";
import { CopyValue } from "../integrations/client";
import { inviteStaff, updateMember } from "./actions";

type Roles = Record<string, string>;
type Branch = { id: string; name: string };

function BranchPicker({ branches, selected }: { branches: Branch[]; selected: string[] }) {
  if (branches.length < 2) return null;
  return (
    <fieldset>
      <legend className="text-[13px] font-medium">Branches <span className="font-normal text-fg-3">None ticked means all</span></legend>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5">
        {branches.map((b) => (
          <label key={b.id} className="flex items-center gap-2 text-[14px]"><input type="checkbox" name="branchIds[]" value={b.id} defaultChecked={selected.includes(b.id)} className="size-4 accent-[var(--accent)]" />{b.name}</label>
        ))}
      </div>
    </fieldset>
  );
}

export function InviteStaff({ roles, branches, canMakeOwner }: { roles: Roles; branches: Branch[]; canMakeOwner: boolean }) {
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState<string | null | undefined>(undefined);
  return (
    <Dialog title="Add a team member" open={open} onOpenChange={(o) => { setOpen(o); if (!o) setLink(undefined); }} trigger={<Button variant="primary"><Plus className="size-4" strokeWidth={1.5} />Add member</Button>}>
      {link !== undefined ? (
        <div className="flex flex-col gap-4">
          {link ? (
            <>
              <p className="text-[14px] text-fg-2">Send this link to them yourself (for example on WhatsApp). It lets them set a password and works once, for 7 days.</p>
              <CopyValue label="Invite link" value={link} />
            </>
          ) : (
            <p className="text-[14px] text-fg-2">They already have an account and can sign in now. This restaurant appears in their restaurant switcher.</p>
          )}
          <Button className="self-end" onClick={() => setOpen(false)}>Done</Button>
        </div>
      ) : (
        <ActionForm action={inviteStaff} onSuccess={(d) => setLink((d as { inviteUrl: string | null }).inviteUrl)} success="Team member added" className="flex flex-col gap-4">
          <Field name="name" label="Name">{(p) => <Input {...p} name="name" required />}</Field>
          <Field name="email" label="Email">{(p) => <Input {...p} name="email" type="email" required />}</Field>
          <Field name="role" label="Role">{(p) => <Select {...p} name="role" defaultValue="staff">{Object.entries(roles).filter(([k]) => canMakeOwner || k !== "owner").map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>}</Field>
          <BranchPicker branches={branches} selected={[]} />
          <SubmitButton className="self-end">Add member</SubmitButton>
        </ActionForm>
      )}
    </Dialog>
  );
}

export function EditMember({
  m,
  roles,
  branches,
  permissions,
  rolePermissions,
  canMakeOwner,
}: {
  m: { id: string; name: string; role: string; status: string; branchIds: string[]; grants: string[]; revokes: string[] };
  roles: Roles;
  branches: Branch[];
  permissions: Record<string, string>;
  rolePermissions: Record<string, string[]>;
  canMakeOwner: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState(m.role);
  const [grants, setGrants] = useState(new Set(m.grants));
  const [revokes, setRevokes] = useState(new Set(m.revokes));
  const base = new Set(rolePermissions[role]);
  const toggle = (k: string, on: boolean) => {
    if (base.has(k)) setRevokes((r) => { const n = new Set(r); if (on) n.delete(k); else n.add(k); return n; });
    else setGrants((g) => { const n = new Set(g); if (on) n.add(k); else n.delete(k); return n; });
  };
  // Only send grants/revokes that mean something for the chosen role.
  const extra = { id: m.id, grants: [...grants].filter((k) => !base.has(k)), revokes: [...revokes].filter((k) => base.has(k)) };
  return (
    <Dialog title={`Access for ${m.name}`} side open={open} onOpenChange={setOpen} trigger={<Button size="sm" variant="ghost">Edit</Button>}>
      <ActionForm action={updateMember} extra={extra} success="Access updated" onSuccess={() => setOpen(false)} className="flex flex-col gap-5">
        <label className="flex flex-col gap-1.5 text-[13px] font-medium">Role
          <Select name="role" value={role} onChange={(e) => setRole(e.target.value)}>{Object.entries(roles).filter(([k]) => canMakeOwner || k !== "owner" || m.role === "owner").map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
        </label>
        <BranchPicker branches={branches} selected={m.branchIds} />
        {role !== "owner" && (
          <fieldset>
            <legend className="text-[13px] font-medium">Fine-tune permissions</legend>
            <p className="text-[12px] text-fg-3">Role permissions start ticked. Untick to remove one, tick extras to add.</p>
            <ul className="mt-2 flex flex-col gap-1.5">
              {Object.entries(permissions).map(([k, label]) => {
                const inRole = base.has(k);
                const checked = inRole ? !revokes.has(k) : grants.has(k);
                return (
                  <li key={k}>
                    <label className="flex items-start gap-2.5 text-[13px]">
                      <input type="checkbox" checked={checked} onChange={(e) => toggle(k, e.target.checked)} className="mt-0.5 size-4 accent-[var(--accent)]" />
                      <span>{label}{inRole && <span className="ml-1 text-fg-3">(role)</span>}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
        )}
        <label className="flex flex-col gap-1.5 text-[13px] font-medium">Status
          <Select name="status" defaultValue={m.status === "disabled" ? "disabled" : "active"}><option value="active">Active</option><option value="disabled">Removed (no access)</option></Select>
        </label>
        <SubmitButton className="self-end">Save access</SubmitButton>
      </ActionForm>
    </Dialog>
  );
}
