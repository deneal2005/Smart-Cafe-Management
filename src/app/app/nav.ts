import type { Permission } from "@/server/auth/permissions";
import type { Feature } from "@/server/entitlements";

export type NavItem = { href: string; label: string; icon: string; any?: Permission[]; feature?: Feature };
export type NavGroup = { label: string | null; items: NavItem[] };

/** An item shows when the member has any listed permission. Feature-locked items show a lock. */
export const NAV: NavGroup[] = [
  {
    label: null,
    items: [
      { href: "/app", label: "Overview", icon: "layout" },
      { href: "/app/till", label: "Till", icon: "receipt", any: ["loyalty.transact"], feature: "loyalty" },
      { href: "/app/reservations", label: "Reservations", icon: "calendar", any: ["reservations.view"], feature: "reservations" },
    ],
  },
  {
    label: "Guests",
    items: [
      { href: "/app/customers", label: "Customers", icon: "users", any: ["customers.view"] },
      { href: "/app/loyalty", label: "Loyalty & rewards", icon: "gift", any: ["loyalty.configure", "loyalty.adjust"], feature: "loyalty" },
      { href: "/app/feedback", label: "Feedback", icon: "message", any: ["feedback.view"] },
    ],
  },
  {
    label: "Portal",
    items: [
      { href: "/app/portal", label: "Customer portal", icon: "phone", any: ["portal.manage"] },
      { href: "/app/menu", label: "Menu", icon: "book", any: ["menu.manage", "menu.availability"] },
      { href: "/app/offers", label: "Offers", icon: "tag", any: ["offers.manage"], feature: "offers" },
      { href: "/app/tables", label: "Tables & QR", icon: "qr", any: ["tables.manage"] },
      { href: "/app/branches", label: "Branches & hours", icon: "store", any: ["branches.manage"] },
    ],
  },
  {
    label: "Growth",
    items: [
      { href: "/app/messages", label: "WhatsApp", icon: "send", any: ["messaging.configure", "conversations.handle"], feature: "whatsapp" },
      { href: "/app/campaigns", label: "Campaigns", icon: "megaphone", any: ["campaigns.manage", "campaigns.approve"], feature: "campaigns" },
      { href: "/app/automations", label: "Automations", icon: "workflow", any: ["automations.manage"], feature: "automations" },
      { href: "/app/analytics", label: "Analytics", icon: "chart", any: ["analytics.view"] },
    ],
  },
  {
    label: "Account",
    items: [
      { href: "/app/integrations", label: "Integrations", icon: "plug", any: ["messaging.configure"] },
      { href: "/app/staff", label: "Staff & access", icon: "shield", any: ["staff.manage"] },
      { href: "/app/billing", label: "Subscription", icon: "card", any: ["billing.manage"] },
      { href: "/app/settings", label: "Settings", icon: "settings", any: ["restaurant.manage", "customers.privacy", "audit.view"] },
    ],
  },
];
