import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { ArrowLeft, Download } from "lucide-react";
import { requireRestaurant } from "@/server/auth/context";
import { schema, withTenant } from "@/server/db";
import { consentSummary, timeline } from "@/server/services/customers";
import { customerLedger } from "@/server/services/loyalty";
import { Badge, Card, CardHeader, Chit, PageHeader } from "@/components/ui/surface";
import { Button } from "@/components/ui/button";
import { cn, formatDate, formatDateTime, formatMoney, titleCase } from "@/lib/utils";
import { gate } from "../../guard";
import { isUuid } from "../../range";
import { AdjustPoints, ConsentChange, EditCustomer, EraseCustomer } from "./client";

export const metadata: Metadata = { title: "Guest" };

const EVENTS: Record<string, string> = {
  "customer.created": "First recorded",
  "customer.registered": "Joined rewards",
  "visit.verified": "Verified visit",
  "loyalty.points_earned": "Points earned",
  "loyalty.reward_redeemed": "Reward redeemed",
  "feedback.submitted": "Feedback",
  "reservation.created": "Reservation",
  "portal.visit": "Opened the portal",
  "menu.view": "Viewed the menu",
  "message.inbound": "Messaged on WhatsApp",
};

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireRestaurant();
  const blocked = gate(ctx, ["customers.view"]);
  if (blocked) return blocked;
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const tz = ctx.restaurant.timezone;
  const data = await withTenant(ctx.restaurant.id, async (tx) => {
    const [c] = await tx.select().from(schema.customers).where(eq(schema.customers.id, id));
    if (!c) return null;
    return {
      c,
      account: (await tx.select().from(schema.loyaltyAccounts).where(eq(schema.loyaltyAccounts.customerId, id)))[0] ?? null,
      events: await timeline(tx, id, 60),
      consents: await consentSummary(tx, id),
      history: await tx.select().from(schema.customerConsents).where(eq(schema.customerConsents.customerId, id)).orderBy(desc(schema.customerConsents.createdAt)).limit(20),
      ledger: await customerLedger(tx, id, 20),
      reservations: await tx.select().from(schema.reservations).where(eq(schema.reservations.customerId, id)).orderBy(desc(schema.reservations.startsAt)).limit(10),
      messages: await tx.select().from(schema.messageLogs).where(eq(schema.messageLogs.customerId, id)).orderBy(desc(schema.messageLogs.createdAt)).limit(10),
    };
  });
  if (!data) notFound();
  const { c } = data;
  const consent = (purpose: string) => data.consents.find((x) => x.channel === "whatsapp" && x.purpose === purpose);

  if (c.anonymizedAt) {
    return (
      <>
        <PageHeader title="Erased guest" description={`Personal data was erased on ${formatDate(c.anonymizedAt, tz)}. Aggregate records remain without personal details.`} />
        <Button asChild><Link href="/app/customers"><ArrowLeft className="size-4" strokeWidth={1.5} />Customers</Link></Button>
      </>
    );
  }

  return (
    <>
      <Link href="/app/customers" className="mb-3 inline-flex items-center gap-1 text-[13px] text-fg-2 hover:text-fg"><ArrowLeft className="size-3.5" strokeWidth={1.5} />Customers</Link>
      <PageHeader
        title={c.name ?? "Unnamed guest"}
        description={`${c.phone}${c.phoneVerifiedAt ? " · verified" : ""} · first recorded ${formatDate(c.createdAt, tz)} via ${titleCase(c.source)}`}
        actions={
          <>
            {ctx.can("customers.manage") && <EditCustomer c={c} />}
            {ctx.can("loyalty.adjust") && data.account && <AdjustPoints customerId={c.id} />}
          </>
        }
      />
      <div className="mb-5 grid gap-4 sm:grid-cols-4">
        {[
          ["Verified visits", String(c.visitCount)],
          ["Last visit", c.lastVisitAt ? formatDate(c.lastVisitAt, tz) : "—"],
          ["Verified spend", c.verifiedSpendMinor ? formatMoney(c.verifiedSpendMinor, ctx.restaurant.currency) : "—"],
          ["Points", data.account ? String(data.account.balance) : "Not a member"],
        ].map(([l, v]) => (
          <Card key={l}><div className="px-5 py-4"><p className="text-[13px] text-fg-2">{l}</p><p className="tnum mt-1 text-[22px] font-medium">{v}</p></div></Card>
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-[1.3fr_1fr]">
        <Card>
          <CardHeader title="Timeline" description="Each entry shows where it came from: verified (bill, staff, system) or self-reported by the guest" />
          {data.events.length === 0 ? (
            <p className="px-5 py-5 text-[13px] text-fg-3">No activity yet.</p>
          ) : (
            <ol className="relative px-5 py-4">
              <span className="absolute bottom-6 left-[27px] top-6 w-px bg-line" aria-hidden />
              {data.events.map((e) => (
                <li key={e.id} className="relative flex gap-4 py-2">
                  <span className={cn("relative z-10 mt-1.5 size-[9px] shrink-0 rounded-full ring-4 ring-surface", e.reliability === "verified" ? "bg-accent" : "bg-fg-3")} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px]">
                      {EVENTS[e.type] ?? e.type}
                      {typeof e.metadata.amountMinor === "number" && <span className="text-fg-2"> · {formatMoney(e.metadata.amountMinor, ctx.restaurant.currency)}</span>}
                      {typeof e.metadata.points === "number" && <span className="text-fg-2"> · {e.metadata.points} points</span>}
                      {typeof e.metadata.rating === "number" && <span className="text-fg-2"> · {e.metadata.rating}★</span>}
                    </p>
                    <p className="text-[12px] text-fg-3">{formatDateTime(e.occurredAt, tz)} · {titleCase(e.reliability)} · {e.source}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Card>
        <div className="flex flex-col gap-5">
          <Card>
            <CardHeader title="WhatsApp consent" description="Latest choice for each purpose. History is kept below." />
            <ul className="divide-y divide-line">
              {(["transactional", "marketing"] as const).map((p) => {
                const cs = consent(p);
                const on = cs?.status === "granted";
                return (
                  <li key={p} className="flex items-center justify-between gap-3 px-5 py-3">
                    <div>
                      <p className="text-[14px]">{p === "marketing" ? "Offers" : "Booking and rewards updates"}</p>
                      <p className="text-[12px] text-fg-3">{cs ? `${on ? "Opted in" : "Opted out"} ${formatDate(cs.created_at, tz)} via ${cs.source.replace(/_/g, " ")}` : "Never asked"}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={on ? "positive" : "neutral"}>{on ? "Yes" : "No"}</Badge>
                      {ctx.can("customers.manage") && <ConsentChange id={c.id} purpose={p} granted={on} />}
                    </div>
                  </li>
                );
              })}
            </ul>
            {data.history.length > 0 && (
              <details className="border-t border-line px-5 py-3 text-[12px]">
                <summary className="cursor-pointer text-fg-2">Consent history ({data.history.length})</summary>
                <ul className="mt-2 space-y-1.5">
                  {data.history.map((h) => (
                    <li key={h.id} className="text-fg-2">
                      <span className="font-mono">{formatDateTime(h.createdAt, tz)}</span> · {h.purpose} {h.status} · <span className="text-fg-3">&ldquo;{h.evidence}&rdquo;</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </Card>
          {c.notes && <Card><div className="px-5 py-4"><p className="text-[13px] font-medium">Staff notes</p><p className="mt-1 whitespace-pre-line text-[14px] text-fg-2">{c.notes}</p></div></Card>}
          <Card>
            <CardHeader title="Points history" />
            {data.ledger.length === 0 ? <p className="px-5 py-4 text-[13px] text-fg-3">No points activity.</p> : (
              <ul className="divide-y divide-line">
                {data.ledger.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 px-5 py-2 text-[13px]">
                    <span className="min-w-0 truncate">{t.reason}<span className="block text-[11px] text-fg-3">{formatDateTime(t.createdAt, tz)}</span></span>
                    <span className={cn("tnum font-mono", t.points > 0 ? "text-positive" : "text-fg-2")}>{t.points > 0 ? `+${t.points}` : t.points}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {data.reservations.length > 0 && (
            <Card>
              <CardHeader title="Reservations" />
              <ul className="divide-y divide-line">
                {data.reservations.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 px-5 py-2 text-[13px]">
                    <span><Chit>{r.reference}</Chit> <span className="ml-1">{formatDateTime(r.startsAt, tz)} · {r.partySize} guests</span></span>
                    <Badge>{titleCase(r.status)}</Badge>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {data.messages.length > 0 && (
            <Card>
              <CardHeader title="Messages" description="Every message records why it was sent" />
              <ul className="divide-y divide-line">
                {data.messages.map((m) => (
                  <li key={m.id} className="px-5 py-2 text-[13px]">
                    <p className="flex justify-between gap-2"><span className="truncate">{m.bodyPreview}</span><Badge tone={m.status === "failed" ? "negative" : m.status === "skipped" ? "neutral" : "positive"}>{titleCase(m.status)}</Badge></p>
                    <p className="text-[11px] text-fg-3">{m.reason}{m.error ? ` · ${m.error}` : ""}</p>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {ctx.can("customers.privacy") && (
            <Card>
              <CardHeader title="Privacy requests" description="For the guest's right to access, correct or erase their data" />
              <div className="flex flex-wrap gap-2 px-5 py-4">
                <Button asChild size="sm"><a href={`/api/customers/${c.id}/export`}><Download className="size-3.5" strokeWidth={1.5} />Export data (JSON)</a></Button>
                <EraseCustomer id={c.id} />
              </div>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
