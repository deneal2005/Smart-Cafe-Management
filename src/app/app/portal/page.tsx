import type { Metadata } from "next";
import { ExternalLink } from "lucide-react";
import { requireRestaurant } from "@/server/auth/context";
import { schema, withTenant } from "@/server/db";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, PageHeader } from "@/components/ui/surface";
import { gate } from "../guard";
import { BrandingForm, FeaturesForm, LinksForm, WifiForm } from "./client";

export const metadata: Metadata = { title: "Customer portal" };

export default async function PortalSettingsPage() {
  const ctx = await requireRestaurant();
  const blocked = gate(ctx, ["portal.manage"]);
  if (blocked) return blocked;
  const [s] = await withTenant(ctx.restaurant.id, (tx) => tx.select().from(schema.portalSettings));
  return (
    <>
      <PageHeader
        title="Customer portal"
        description="What guests see after scanning a table code. Changes are live immediately; printed codes stay the same."
        actions={
          <Button asChild>
            <a href={`/r/${ctx.restaurant.slug}`} target="_blank" rel="noreferrer"><ExternalLink className="size-4" strokeWidth={1.5} />Open portal</a>
          </Button>
        }
      />
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader title="Branding" description="Logo, colours and the welcome guests see first" />
          <div className="px-5 py-5">
            <BrandingForm
              name={ctx.restaurant.name}
              initial={{
                brandColor: s.brandColor,
                accentColor: s.accentColor,
                fontStyle: s.fontStyle,
                welcomeTitle: s.welcomeTitle,
                welcomeMessage: s.welcomeMessage,
                logoFileId: s.logoFileId,
                coverFileId: s.coverFileId,
              }}
            />
          </div>
        </Card>
        <div className="grid gap-6 xl:grid-cols-[1fr_1.4fr]">
          <Card>
            <CardHeader title="Sections" description="Turn parts of the portal on or off" />
            <div className="px-5 py-3"><FeaturesForm initial={s.features} /></div>
          </Card>
          <Card>
            <CardHeader title="Wi-Fi" />
            <div className="px-5 py-5"><WifiForm initial={s} /></div>
          </Card>
        </div>
        <Card>
          <CardHeader title="Reviews and social links" />
          <div className="px-5 py-5"><LinksForm initial={{ googleReviewUrl: s.googleReviewUrl, social: s.social as Record<string, unknown>, privacyContact: s.privacyContact }} /></div>
        </Card>
      </div>
    </>
  );
}
