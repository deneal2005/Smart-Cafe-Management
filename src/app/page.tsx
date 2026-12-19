import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, CalendarDays, Check, Gift, MessageSquareHeart, QrCode, ShieldCheck, Users, Sparkle } from "lucide-react";
import { Wordmark } from "@/components/wordmark";
import { getSession } from "@/server/auth/session";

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
  const action = session ? "/app" : "/signup";
  const demo = "/r/demo-kaapi-kitchen";
  return (
    <div className="house">
      <header className="house-wrap flex h-20 items-center justify-between gap-2 lg:h-24">
        <Wordmark />
        <nav aria-label="Main" className="hidden items-center gap-9 font-medium lg:flex">
          <a href="#features">Features</a>
          <a href="#how">How it works</a>
          <Link href={demo} className="flex items-center gap-1">Live demo <ArrowUpRight size={16}/></Link>
        </nav>
        <div className="flex items-center gap-4 font-semibold sm:gap-7">
          {!session && <Link href="/login">Sign in</Link>}
          <Link href={action} className="house-btn dark">{session ? "Dashboard" : <span>Start<span className="max-[380px]:hidden"> free</span> trial</span>} <ArrowRight size={17}/></Link>
        </div>
      </header>
      <main>
        <section className="house-wrap hero">
          <div>
            <p className="house-label"><span aria-hidden /> For cafés, restaurants &amp; bakeries</p>
            <h1>Turn first-timers<br/>into <em>regulars.</em></h1>
            <p className="hero-copy">Give guests a menu they can scan, rewards they’ll use, and a reason to come back. Manage bookings and WhatsApp follow-ups in the same place.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href={action} className="house-btn hot">{session ? "Open dashboard" : "Start 14-day free trial"} <ArrowRight size={19}/></Link>
              <Link href={demo} className="house-btn"><QrCode size={19}/> Explore demo</Link>
            </div>
            {!session && <p className="mt-5 flex items-center gap-2 text-[13px] text-[#65594d]"><Check size={16}/> No credit card required</p>}
          </div>
          <Image src="/regular.svg" alt="" width={580} height={510} priority />
        </section>
        <div className="ribbon" aria-hidden>
          {["QR menus", "Loyalty rewards", "Reservations", "Guest profiles", "WhatsApp"].map(t => (
            <span key={t}><Sparkle fill="currentColor" size={19}/>{t}</span>
          ))}
        </div>
        <section className="house-wrap py-20 lg:py-28" id="features">
          <h2>One home for your guest experience.</h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {MODULES.map(([Icon, t, d]) => (
              <article key={t} className="rounded-3xl border border-[#281b1426] bg-[#fffcf6] p-7">
                <Icon size={30} strokeWidth={1.7} className="text-[#c13b14]" aria-hidden/>
                <h3 className="mb-2 mt-6">{t}</h3>
                <p>{d}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="bg-[#292019] py-20 text-[#fff8eb]" id="how">
          <div className="house-wrap">
            <h2>From the table to the next visit</h2>
            <ol className="my-12 grid gap-8 md:grid-cols-2 lg:grid-cols-4">
              {JOURNEY.map(([t,d],i) => (
                <li key={t} className="border-t border-white/25 pt-5">
                  <span className="font-mono text-[#ff966a]">0{i+1}</span>
                  <h3 className="mb-3 mt-4">{t}</h3>
                  <p className="opacity-80">{d}</p>
                </li>
              ))}
            </ol>
            <Link href={action} className="house-btn hot">{session ? "Open dashboard" : "Start your free trial"} <ArrowRight size={18}/></Link>
          </div>
        </section>
      </main>
      <footer className="house-wrap flex justify-between py-8">
        <span>{name}</span>
        <span className="flex gap-5"><Link href="/legal/privacy">Privacy</Link><Link href="/legal/terms">Terms</Link></span>
      </footer>
    </div>
  );
}
