/** Restaurant permissions. Checked on the server for every sensitive action. */
export const PERMISSIONS = {
  "restaurant.manage": "Edit restaurant profile and business settings",
  "portal.manage": "Edit the customer portal: branding, Wi-Fi, review and social links",
  "branches.manage": "Add and edit branches, opening hours and closures",
  "tables.manage": "Manage tables, QR codes and NFC links",
  "menu.manage": "Edit menu categories, items and prices",
  "menu.availability": "Mark menu items as available or sold out",
  "offers.manage": "Create and schedule offers",
  "customers.view": "View customer profiles and history",
  "customers.manage": "Edit customers, notes and consent on their behalf",
  "customers.privacy": "Export, correct or anonymize customer data on request",
  "loyalty.configure": "Configure loyalty rules and the reward catalogue",
  "loyalty.transact": "Record verified bills and mark vouchers as used",
  "loyalty.adjust": "Refund bills and make manual point adjustments",
  "reservations.view": "View reservations",
  "reservations.manage": "Create, confirm, change and cancel reservations",
  "feedback.view": "Read customer feedback",
  "feedback.manage": "Change feedback status, add notes and reply",
  "messaging.configure": "Connect WhatsApp and manage message templates",
  "conversations.handle": "Reply to customer conversations",
  "campaigns.manage": "Create campaigns and segments",
  "campaigns.approve": "Approve and send campaigns",
  "automations.manage": "Create and switch automations on or off",
  "analytics.view": "View analytics and reports",
  "staff.manage": "Invite staff and change their access",
  "billing.manage": "Manage subscription and billing",
  "audit.view": "View the audit log",
} as const;

export type Permission = keyof typeof PERMISSIONS;
export type Role = "owner" | "manager" | "marketing" | "reception" | "staff" | "analyst";

const ALL = Object.keys(PERMISSIONS) as Permission[];

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  owner: ALL,
  manager: ALL.filter((p) => p !== "billing.manage"),
  marketing: [
    "portal.manage",
    "offers.manage",
    "customers.view",
    "campaigns.manage",
    "automations.manage",
    "conversations.handle",
    "feedback.view",
    "analytics.view",
  ],
  reception: [
    "reservations.view",
    "reservations.manage",
    "customers.view",
    "loyalty.transact",
    "conversations.handle",
    "feedback.view",
    "menu.availability",
  ],
  staff: ["loyalty.transact", "reservations.view", "menu.availability"],
  analyst: ["analytics.view", "reservations.view", "feedback.view", "audit.view"],
};

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Owner",
  manager: "Manager",
  marketing: "Marketing manager",
  reception: "Reception",
  staff: "Staff",
  analyst: "Read-only analyst",
};

export function effectivePermissions(m: { role: Role; grants: string[]; revokes: string[] }): Set<Permission> {
  const set = new Set<Permission>(ROLE_PERMISSIONS[m.role]);
  // Owners keep everything: an owner must never be able to lock themselves out.
  if (m.role === "owner") return set;
  for (const g of m.grants) if (g in PERMISSIONS) set.add(g as Permission);
  for (const r of m.revokes) set.delete(r as Permission);
  return set;
}

/** Platform operator roles. None of them grant access to restaurant customer records. */
export const PLATFORM_PERMISSIONS = {
  super_admin: ["restaurants", "plans", "billing", "support", "audit", "health"],
  support_admin: ["restaurants", "support", "health"],
  billing_admin: ["billing", "plans"],
} as const;
export type PlatformArea = (typeof PLATFORM_PERMISSIONS)[keyof typeof PLATFORM_PERMISSIONS][number];
