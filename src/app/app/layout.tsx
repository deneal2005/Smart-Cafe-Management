import { listMyRestaurants, requireRestaurant } from "@/server/auth/context";
import { ROLE_LABELS } from "@/server/auth/permissions";
import { requestNow } from "@/lib/utils";
import { NAV } from "./nav";
import { Sidebar } from "./sidebar";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireRestaurant();
  const restaurants = await listMyRestaurants(ctx.user.id);
  const groups = NAV.map((g) => ({
    ...g,
    items: g.items
      .filter((i) => !i.any || i.any.some((p) => ctx.can(p)))
      .map((i) => ({ ...i, locked: i.feature ? !ctx.has(i.feature) : false })),
  })).filter((g) => g.items.length);

  const e = ctx.entitlements;
  const days = e.trialEndsAt ? Math.ceil((e.trialEndsAt.getTime() - requestNow()) / 86_400_000) : null;
  const trialNote =
    e.status === "trialing" && days !== null && days > 0
      ? `Trial: ${days} ${days === 1 ? "day" : "days"} left on ${e.planName}`
      : e.lapsed
        ? "Your plan has ended. Paid features are paused, your data is kept."
        : null;

  return (
    <div className="lg:flex">
      <Sidebar
        groups={groups}
        restaurant={{ id: ctx.restaurant.id, name: ctx.restaurant.name, slug: ctx.restaurant.slug }}
        restaurants={restaurants}
        user={{ name: ctx.user.name, email: ctx.user.email, role: ROLE_LABELS[ctx.membership.role] }}
        trialNote={ctx.can("billing.manage") ? trialNote : null}
      />
      <main className="min-w-0 flex-1">
        {ctx.restaurant.status === "suspended" && (
          <div className="border-b border-line bg-negative-soft px-6 py-2.5 text-[13px] text-negative">
            This account is suspended{ctx.restaurant.suspensionReason ? `: ${ctx.restaurant.suspensionReason}` : ""}. The
            customer portal is offline and changes are blocked. Contact platform support.
          </div>
        )}
        <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-8 sm:py-8">{children}</div>
      </main>
    </div>
  );
}
