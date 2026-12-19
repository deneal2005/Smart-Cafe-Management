import Link from "next/link";
import { and, asc, count, eq } from "drizzle-orm";
import { BookOpen, CalendarDays, ChevronRight, Gift, MessageSquareHeart, Star, Tag, Wifi } from "lucide-react";
import { schema, withTenant } from "@/server/db";
import { publicFileUrl } from "@/server/lib/storage";
import { loadCustomer, loadPortal, loadTableContext } from "@/server/portal";
import { isOfferLive } from "@/server/services/offers";
import { formatNumber } from "@/lib/utils";
import { SocialIcon } from "./social-icons";
import { Track } from "./track";
import { ReviewLink, WifiSheet } from "./home-client";

export default async function PortalHome({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ notice?: string }> }) {
  const { slug } = await params;
  const { notice } = await searchParams;
  const portal = (await loadPortal(slug))!;
  const { restaurant, settings: s, program } = portal;
  const [table, me] = await Promise.all([loadTableContext(slug, restaurant.id), loadCustomer(slug, restaurant.id)]);
  const now = new Date();
  const data = await withTenant(restaurant.id, async (tx) => ({
    offers: await tx.select().from(schema.offers).where(eq(schema.offers.isActive, true)).orderBy(asc(schema.offers.sort)),
    items: (await tx.select({ n: count() }).from(schema.menuItems).where(and(eq(schema.menuItems.isAvailable, true))))[0].n,
  }));
  const offers = data.offers.filter((o) => isOfferLive(o, { now, tz: restaurant.timezone, branchId: table?.branchId, isMember: !!me?.account }));
  const f = s?.features;
  const cover = publicFileUrl(s?.coverFileId);
  const logo = publicFileUrl(s?.logoFileId);
  const social = Object.entries(s?.social ?? {}).filter(([k, v]) => k !== "other" && typeof v === "string" && v) as [string, string][];
  const extra = s?.social?.other ?? [];

  const tiles = [
    f?.menu !== false && { href: `/r/${slug}/menu`, icon: BookOpen, title: "Menu", sub: data.items ? `${data.items} dishes and drinks` : "Coming soon" },
    f?.loyalty !== false && program?.isEnabled && {
      href: `/r/${slug}/rewards`,
      icon: Gift,
      title: program.name,
      sub: me?.account ? `${formatNumber(me.account.balance)} points` : "Join and earn on every bill",
    },
    f?.reservations !== false && { href: `/r/${slug}/reserve`, icon: CalendarDays, title: "Book a table", sub: "See open times" },
    f?.feedback !== false && { href: `/r/${slug}/feedback`, icon: MessageSquareHeart, title: "Tell us how it went", sub: "Goes straight to the manager" },
  ].filter(Boolean) as { href: string; icon: typeof BookOpen; title: string; sub: string }[];

  return (
    <>
      <Track slug={slug} type="portal.visit" />
      <header className="relative">
        <div className={`relative overflow-hidden bg-brand ${cover ? "h-[220px]" : "brand-hero h-[150px] sm:h-[185px]"}`}>
          {cover && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={cover} alt="" className="absolute inset-0 size-full object-cover" />
          )}
          {cover && <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(0_0_0/0)_35%,rgb(0_0_0/0.55))]" />}
        </div>
        <div className="relative -mt-12 px-5">
          <div className="flex items-end gap-3">
            <div className="grid size-[84px] shrink-0 place-items-center overflow-hidden rounded-[20px] border-4 border-bg bg-surface shadow-[0_6px_20px_-8px_rgb(0_0_0/0.35)]">
              {logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logo} alt={`${restaurant.name} logo`} className="size-full object-cover" />
              ) : (
                <span className="text-[30px] font-medium text-brand" style={{ fontFamily: "var(--display)" }}>{restaurant.name.slice(0, 1)}</span>
              )}
            </div>
            {s?.welcomeTitle && s.welcomeTitle !== "Welcome" && (
              <p className="mb-1 min-w-0 flex-1 text-[16px] font-semibold">{restaurant.name}</p>
            )}
            {table?.tableLabel && (
              <div className="mb-1 ml-auto flex flex-col items-end gap-1">
                <span className="chit chit-lg !text-[17px] !leading-6">Table {table.tableLabel}</span>
                {table.branchName && portal.branches.length > 1 && <span className="text-[12px] text-fg-3">{table.branchName}</span>}
              </div>
            )}
          </div>
          <h1 className="mt-4 text-[34px] leading-[1.1] tracking-[-0.015em]" style={{ fontFamily: "var(--display)", fontWeight: 500 }}>
            {s?.welcomeTitle && s.welcomeTitle !== "Welcome" ? s.welcomeTitle : `Welcome to ${restaurant.name}`}
          </h1>
          {s?.welcomeMessage && <p className="mt-2 text-[15px] leading-6 text-fg-2">{s.welcomeMessage}</p>}
        </div>
      </header>

      {notice === "old-code" && (
        <p className="mx-5 mt-5 rounded-[12px] bg-warning-soft px-4 py-3 text-[14px] text-warning">
          That table code was replaced. You are on the restaurant page; ask the staff for the new card if you need your table.
        </p>
      )}

      <section aria-label="What you can do" className="mt-6 grid grid-cols-2 gap-3 px-5">
        {tiles.map((t, i) => {
          const lead = i === 0;
          // An odd tile out at the end takes the full row instead of leaving a gap.
          const wide = !lead && i === tiles.length - 1 && tiles.length % 2 === 0;
          return (
            <Link
              key={t.href}
              href={t.href}
              className={`group flex min-w-0 gap-2 rounded-[20px] p-5 shadow-sm hover:-translate-y-0.5 transition-[transform,border-color] duration-150 active:scale-[0.98] ${
                lead
                  ? "col-span-2 min-h-[88px] flex-row items-center bg-brand text-brand-ink"
                  : wide
                    ? "col-span-2 flex-row items-center border border-line bg-surface hover:border-line-strong"
                    : "min-h-[136px] flex-col justify-between border border-line bg-surface hover:border-line-strong"
              }`}
            >
              <t.icon className={`size-11 shrink-0 rounded-[14px] p-2.5 ${lead ? "bg-brand-ink/15" : "bg-brand/10 text-brand"}`} strokeWidth={1.5} aria-hidden />
              <span className={lead || wide ? "ml-1 min-w-0 flex-1" : ""}>
                <span className="block text-[17px] font-semibold leading-5">{t.title}</span>
                <span className={`mt-0.5 block text-[13px] leading-[18px] ${lead ? "opacity-80" : "text-fg-2"}`}>{t.sub}</span>
              </span>
              {(lead || wide) && <ChevronRight className={`size-5 ${lead ? "opacity-80" : "text-fg-3"}`} strokeWidth={1.5} aria-hidden />}
            </Link>
          );
        })}
      </section>

      {(f?.wifi !== false && s?.wifiSsid) || (f?.review !== false && s?.googleReviewUrl) ? (
        <section className="mt-3 flex flex-col gap-3 px-5">
          {f?.wifi !== false && s?.wifiSsid && (
            <WifiSheet slug={slug} ssid={s.wifiSsid} password={s.wifiPassword} security={s.wifiSecurity} notes={s.wifiNotes}>
              <Wifi className="size-5 text-brand" strokeWidth={1.5} aria-hidden />
            </WifiSheet>
          )}
          {f?.review !== false && s?.googleReviewUrl && (
            <ReviewLink slug={slug} href={s.googleReviewUrl}>
              <Star className="size-5 text-brand" strokeWidth={1.5} aria-hidden />
            </ReviewLink>
          )}
        </section>
      ) : null}

      {f?.offers !== false && offers.length > 0 && (
        <section aria-labelledby="offers-h" className="mt-8">
          <h2 id="offers-h" className="flex items-center gap-2 px-5 text-[18px] font-medium" style={{ fontFamily: "var(--display)" }}>
            <Tag className="size-4 text-brand" strokeWidth={1.5} aria-hidden />
            Offers today
          </h2>
          <ul className="mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-2 [scrollbar-width:none]">
            {offers.map((o) => (
              <li key={o.id} className="w-[78%] shrink-0 snap-start overflow-hidden rounded-[16px] border border-line bg-surface">
                <Track slug={slug} type="offer.view" meta={{ id: o.id }} />
                {o.imageFileId && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={publicFileUrl(o.imageFileId)!} alt="" className="h-[120px] w-full object-cover" loading="lazy" />
                )}
                <div className="p-4">
                  {o.audience === "members" && <span className="mb-1.5 inline-block rounded-[5px] bg-[var(--brand-accent)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--brand-accent-ink)]">Members</span>}
                  <p className="text-[15px] font-medium leading-5">{o.title}</p>
                  {o.description && <p className="mt-1 text-[13px] leading-[18px] text-fg-2">{o.description}</p>}
                  {o.terms && <p className="mt-2 text-[12px] leading-4 text-fg-3">{o.terms}</p>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="mt-10 border-t border-line px-5 pb-6 pt-6">
        {(social.length > 0 || extra.length > 0) && (
          <ul className="flex flex-wrap gap-2" aria-label="Find us online">
            {social.map(([k, v]) => (
              <li key={k}>
                <a href={v} target="_blank" rel="noreferrer" className="flex h-10 items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-[13px] capitalize text-fg-2">
                  <SocialIcon name={k as "instagram"} />
                  {k}
                </a>
              </li>
            ))}
            {extra.map((o) => (
              <li key={o.url}>
                <a href={o.url} target="_blank" rel="noreferrer" className="flex h-10 items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-[13px] text-fg-2">
                  <SocialIcon name="other" />
                  {o.label}
                </a>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-5 flex flex-col gap-1 text-[12px] text-fg-3">
          {restaurant.address && <p>{restaurant.address}</p>}
          <Link href={`/r/${slug}/privacy`} className="underline underline-offset-4">How {restaurant.name} uses your information</Link>
        </div>
      </footer>
    </>
  );
}
