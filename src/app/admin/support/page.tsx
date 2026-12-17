import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { schema, withPlatform } from "@/server/db";
import { requirePlatform } from "@/server/platform";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/surface";
import { formatDateTime, titleCase } from "@/lib/utils";
import { TicketReply } from "../forms";

export const metadata: Metadata = { title: "Platform · Support" };

export default async function SupportPage() {
  const { user } = await requirePlatform("support");
  const tickets = await withPlatform(user.id, (tx) =>
    tx
      .select({ t: schema.supportTickets, restaurant: schema.restaurants.name, from: schema.users.name })
      .from(schema.supportTickets)
      .innerJoin(schema.restaurants, eq(schema.restaurants.id, schema.supportTickets.restaurantId))
      .leftJoin(schema.users, eq(schema.users.id, schema.supportTickets.openedBy))
      .orderBy(desc(schema.supportTickets.createdAt))
      .limit(100),
  );
  return (
    <>
      <PageHeader title="Support requests" />
      {tickets.length === 0 ? <Card><EmptyState title="No requests">Requests from restaurants appear here.</EmptyState></Card> : (
        <div className="flex flex-col gap-4">
          {tickets.map(({ t, restaurant, from }) => (
            <Card key={t.id}>
              <div className="grid gap-4 px-5 py-4 lg:grid-cols-[1fr_380px]">
                <div>
                  <p className="flex items-center gap-2 text-[14px] font-medium">{t.subject}<Badge tone={t.status === "open" ? "accent" : "neutral"}>{titleCase(t.status)}</Badge></p>
                  <p className="text-[12px] text-fg-3">{restaurant} · {from ?? "Unknown"} · {formatDateTime(t.createdAt, "Asia/Kolkata")}</p>
                  <p className="mt-2 whitespace-pre-line text-[14px] text-fg-2">{t.body}</p>
                  {t.platformReply && <p className="mt-3 rounded-[10px] bg-accent-soft px-3 py-2 text-[13px]">{t.platformReply}</p>}
                </div>
                {t.status !== "closed" && <TicketReply id={t.id} />}
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
