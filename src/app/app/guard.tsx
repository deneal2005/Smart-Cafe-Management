import Link from "next/link";
import { Lock, ShieldOff } from "lucide-react";
import type { RestaurantContext } from "@/server/auth/context";
import type { Permission } from "@/server/auth/permissions";
import type { Feature } from "@/server/entitlements";
import { Card, EmptyState } from "@/components/ui/surface";
import { Button } from "@/components/ui/button";

/** Returns a blocking screen when the member lacks every listed permission, or the plan lacks the feature. */
export function gate(ctx: RestaurantContext, any: Permission[], feature?: Feature) {
  if (!any.some((p) => ctx.can(p))) {
    return (
      <Card>
        <EmptyState icon={<ShieldOff />} title="You do not have access to this page">
          Your role ({ctx.membership.role}) does not include it. Ask the restaurant owner to change your access under Staff & access.
        </EmptyState>
      </Card>
    );
  }
  if (feature && !ctx.has(feature)) {
    return (
      <Card>
        <EmptyState
          icon={<Lock />}
          title="Not included in your current plan"
          action={
            ctx.can("billing.manage") ? (
              <Button asChild variant="primary">
                <Link href="/app/billing">See plans</Link>
              </Button>
            ) : undefined
          }
        >
          Your existing data is kept. Upgrade to use this again.
        </EmptyState>
      </Card>
    );
  }
  return null;
}
