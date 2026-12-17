import Link from "next/link";
import { CalendarDays, Gift, MessageSquareHeart, QrCode, ShieldCheck, Users } from "lucide-react";
import { TableCard } from "@/components/table-card";
import { Button } from "@/components/ui/button";
import { getSession } from "@/server/auth/session";
import { qrSvg } from "@/server/services/links";

const name = process.env.PLATFORM_NAME ?? "Regulars";

const JOURNEY = [
  ["Scan or tap", "A QR code or NFC card on the table opens your branded page in the browser. No app to install, and you know which table it came from."],
  ["Browse and join", "Guests read the menu, see today's offers and join rewards with their mobile number, choosing separately whether they want updates and offers."],
  ["Record the bill", "Staff enter the bill at the till. That verified visit is the only thing that earns points, so nobody gets points for scanning."],
  ["Come back", "Thank-you notes, birthday treats and win-back messages go out on WhatsApp to the guests who agreed to them, and you can see who returned."],
];

const MODULES = [
  [QrCode, "Table portal", "Per-table QR and NFC links, menu with dietary marks, Wi-Fi, offers and an honest Google review invite."],
  [Gift, "Loyalty", "An append-only points ledger, rewards and vouchers, referrals and expiry. Refunds reverse points; history is never rewritten."],
  [CalendarDays, "Reservations", "Live availability from your hours and tables. The database itself refuses to put two bookings on one table."],
  [Users, "Guest CRM", "Profiles built from verified visits, segments, consent history and data export or erasure on request."],
  [MessageSquareHeart, "WhatsApp", "Official Cloud API, approved templates, automations and campaigns that skip anyone without consent."],
  [ShieldCheck, "Tenant isolation", "Each restaurant's data is separated by database row-level security, not just by the screens."],
] as const;

export default async function Landing() {
  const session = await getSession();
  const qr = await qrSvg(`${process.env.APP_URL ?? ""}/signup`, "#141414");
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex h-16 max-w-[1200px] items-center justify-between px-6">
        <span className="text-[17px] font-medium tracking-[-0.01em]">{name}</span>
        <nav className="flex items-center gap-2">
          {session ? (
            <Button asChild variant="primary" size="sm"><Link href="/app">Open dashboard</Link></Button>
          ) : (
            <>
              <Link href="/login" className="px-3 text-[14px] text-fg-2 hover:text-fg">Sign in</Link>
              <Button asChild variant="primary" size="sm"><Link href="/signup">Start free trial</Link></Button>
            </>
          )}
        </nav>
      </header>

      <section className="mx-auto grid max-w-[1200px] items-center gap-12 px-6 pb-20 pt-12 lg:grid-cols-[1.05fr_1fr] lg:pt-20">
        <div>
          <span className="chit">For restaurants, cafés and bakeries</span>
          <h1 className="mt-5 text-[40px] font-medium leading-[1.05] tracking-[-0.025em] sm:text-[60px]">Turn first-time diners into regulars</h1>
          <p className="mt-5 max-w-[34rem] text-[18px] leading-7 text-fg-2">
            A table card that opens your menu, a loyalty programme that pays out on real bills, bookings that never clash and WhatsApp follow-ups your guests agreed to. One place to see who comes back.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild variant="primary" size="lg"><Link href="/signup">Start 14-day trial</Link></Button>
            <Button asChild size="lg"><Link href="/r/demo-kaapi-kitchen">See a sample portal</Link></Button>
          </div>
          <p className="mt-4 text-[13px] text-fg-3">No card needed. Guest data stays yours if you stop.</p>
        </div>
        <div className="relative flex min-h-[420px] items-center justify-center rounded-[24px] bg-sunken">
          <div className="absolute inset-0 rounded-[24px] bg-[linear-gradient(#0000_95%,rgb(27_27_25/0.05)_95%)] bg-[length:100%_40px]" aria-hidden />
          <div className="relative flex items-end gap-5">
            <TableCard restaurantName="Kaapi Kitchen" brandColor="#2c4a3e" tableLabel="7" qrSvg={qr} className="-rotate-[3deg]" />
            <div className="mb-8 hidden w-[200px] rotate-[2.5deg] rounded-[6px] bg-white px-4 pb-4 pt-3 font-mono text-[12px] leading-5 text-[#2a2a27] shadow-[0_18px_40px_-14px_rgb(0_0_0/0.3)] sm:block">
              <p className="text-center">BILL JY-1207 · TABLE 7</p>
              <div className="my-2 border-t border-dashed border-black/20" />
              <p className="flex justify-between"><span>Filter coffee ×2</span><span>₹120</span></p>
              <p className="flex justify-between"><span>Ghee podi dosa</span><span>₹160</span></p>
              <div className="my-2 border-t border-dashed border-black/20" />
              <p className="flex justify-between"><span>Total</span><span>₹280</span></p>
              <p className="flex justify-between text-[#1e6b52]"><span>Points earned</span><span>+28</span></p>
            </div>
          </div>
        </div>
      </section>

      <section className="border-y border-line bg-surface">
        <div className="mx-auto max-w-[1200px] px-6 py-16">
          <h2 className="text-[28px] font-medium tracking-[-0.01em]">From the table to the next visit</h2>
          <ol className="mt-8 grid gap-8 md:grid-cols-4">
            {JOURNEY.map(([t, d], i) => (
              <li key={t}>
                <span className="font-mono text-[12px] text-fg-3">{String(i + 1).padStart(2, "0")}</span>
                <p className="mt-2 text-[16px] font-medium">{t}</p>
                <p className="mt-1.5 text-[14px] leading-[22px] text-fg-2">{d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto max-w-[1200px] px-6 py-16">
        <div className="grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {MODULES.map(([Icon, t, d]) => (
            <div key={t}>
              <Icon className="size-5 text-accent" strokeWidth={1.5} aria-hidden />
              <p className="mt-3 text-[15px] font-medium">{t}</p>
              <p className="mt-1 text-[14px] leading-[22px] text-fg-2">{d}</p>
            </div>
          ))}
        </div>
        <div className="mt-16 flex flex-wrap items-center justify-between gap-6 rounded-[20px] bg-[#1b1b19] px-8 py-10 text-[#ededea]">
          <div>
            <p className="text-[24px] font-medium tracking-[-0.01em]">Set up your tables this afternoon</p>
            <p className="mt-1 text-[15px] text-[#a1a19b]">Brand the portal, add tables, print the cards.</p>
          </div>
          <Button asChild size="lg" className="bg-[#ededea] text-[#1b1b19] hover:bg-white"><Link href="/signup">Start free trial</Link></Button>
        </div>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-[1200px] flex-wrap justify-between gap-4 px-6 py-6 text-[13px] text-fg-3">
          <span>{name}</span>
          <span className="flex gap-4"><Link href="/legal/privacy" className="hover:text-fg">Privacy</Link><Link href="/legal/terms" className="hover:text-fg">Terms</Link></span>
        </div>
      </footer>
    </div>
  );
}
