"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { BookOpen, CalendarDays, Gift, House, MessageSquareHeart } from "lucide-react";
import { cn } from "@/lib/utils";

export function PortalNav({ slug, items }: { slug: string; items: { menu: boolean; rewards: boolean; reserve: boolean; feedback: boolean } }) {
  const path = usePathname();
  const base = `/r/${slug}`;
  const links = [
    { href: base, label: "Home", icon: House, show: true },
    { href: `${base}/menu`, label: "Menu", icon: BookOpen, show: items.menu },
    { href: `${base}/rewards`, label: "Rewards", icon: Gift, show: items.rewards },
    { href: `${base}/reserve`, label: "Book", icon: CalendarDays, show: items.reserve },
    { href: `${base}/feedback`, label: "Feedback", icon: MessageSquareHeart, show: items.feedback },
  ].filter((l) => l.show);
  return (
    <nav
      aria-label="Portal"
      className="fixed inset-x-0 bottom-0 z-30 mx-auto w-full max-w-[720px] border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      <ul className="grid" style={{ gridTemplateColumns: `repeat(${links.length}, minmax(0, 1fr))` }}>
        {links.map((l) => {
          const on = l.href === base ? path === base : path.startsWith(l.href);
          return (
            <li key={l.href}>
              <Link href={l.href} aria-current={on ? "page" : undefined} className="relative flex h-[66px] flex-col items-center justify-center gap-1 text-[12px] hover:bg-raised">
                {on && <motion.span layoutId="portal-tab" className="absolute top-2 h-7 w-12 rounded-full bg-brand/15" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
                <l.icon className={cn("relative size-5 transition-colors", on ? "text-brand" : "text-fg-3")} strokeWidth={1.5} aria-hidden />
                <span className={cn("transition-colors", on ? "font-medium text-fg" : "text-fg-2")}>{l.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
