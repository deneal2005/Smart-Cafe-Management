import type { Metadata } from "next";
import { loadCustomer, loadPortal, loadTableContext } from "@/server/portal";
import { FeedbackForm } from "./feedback-form";

export const metadata: Metadata = { title: "Feedback" };

export default async function FeedbackPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const portal = (await loadPortal(slug))!;
  const [table, me] = await Promise.all([loadTableContext(slug, portal.restaurant.id), loadCustomer(slug, portal.restaurant.id)]);
  return (
    <FeedbackForm
      slug={slug}
      restaurantName={portal.restaurant.name}
      tableLabel={table?.tableLabel ?? null}
      reviewUrl={portal.settings?.features?.review !== false ? (portal.settings?.googleReviewUrl ?? null) : null}
      knownName={me?.customer.name ?? ""}
      knownPhone={me?.customer.phone ?? ""}
    />
  );
}
