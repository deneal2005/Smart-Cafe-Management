import type { Metadata } from "next";
import { asc } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { requirePlatform } from "@/server/platform";
import { Card, CardHeader, PageHeader } from "@/components/ui/surface";
import { PlanForm } from "../forms";

export const metadata: Metadata = { title: "Platform · Plans" };

export default async function PlansPage() {
  await requirePlatform("plans");
  const plans = await db.select().from(schema.subscriptionPlans).orderBy(asc(schema.subscriptionPlans.sort));
  return (
    <>
      <PageHeader title="Plans" description="Features and limits here are what the server enforces for every restaurant on the plan." />
      <div className="grid gap-5 xl:grid-cols-2">
        {plans.map((p) => (
          <Card key={p.id}>
            <CardHeader title={p.name} description={<span className="font-mono">{p.code} · per {p.interval}</span>} />
            <div className="px-5 py-4"><PlanForm plan={p} /></div>
          </Card>
        ))}
      </div>
    </>
  );
}
