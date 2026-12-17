"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { DropdownMenu } from "radix-ui";
import { AnimatePresence, motion } from "motion/react";
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  Check,
  ChevronsUpDown,
  CreditCard,
  ExternalLink,
  Gift,
  LayoutGrid,
  Lock,
  LogOut,
  Megaphone,
  Menu,
  MessageSquareText,
  Plug,
  QrCode,
  ReceiptText,
  Send,
  Settings,
  ShieldCheck,
  Smartphone,
  Store,
  Tag,
  Users,
  Workflow,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { signOut, switchRestaurant } from "../(auth)/actions";
import type { NavGroup } from "./nav";

const ICONS = {
  layout: LayoutGrid,
  receipt: ReceiptText,
  calendar: CalendarDays,
  users: Users,
  gift: Gift,
  message: MessageSquareText,
  phone: Smartphone,
  book: BookOpen,
  tag: Tag,
  qr: QrCode,
  store: Store,
  send: Send,
  megaphone: Megaphone,
  workflow: Workflow,
  chart: BarChart3,
  plug: Plug,
  shield: ShieldCheck,
  card: CreditCard,
  settings: Settings,
} as const;

export type SidebarProps = {
  groups: (Omit<NavGroup, "items"> & { items: (NavGroup["items"][number] & { locked: boolean })[] })[];
  restaurant: { id: string; name: string; slug: string };
  restaurants: { id: string; name: string; role: string }[];
  user: { name: string; email: string; role: string };
  trialNote: string | null;
};

function NavList({ groups, onNavigate }: { groups: SidebarProps["groups"]; onNavigate?: () => void }) {
  const pathname = usePathname();
  const active = (href: string) => (href === "/app" ? pathname === "/app" : pathname === href || pathname.startsWith(`${href}/`));
  return (
    <nav aria-label="Main" className="flex flex-col">
      {groups.map((g, gi) => (
        <div key={g.label ?? gi} className={cn(gi > 0 && "mt-5")}>
          {g.label && <p className="mb-2 px-2.5 text-[12px] text-fg-3">{g.label}</p>}
          <ul className="flex flex-col gap-0.5">
            {g.items.map((item) => {
              const Icon = ICONS[item.icon as keyof typeof ICONS] ?? LayoutGrid;
              const on = active(item.href);
              return (
                <li key={item.href} className="relative">
                  {on && (
                    <motion.span
                      layoutId="nav-active"
                      className="absolute inset-0 rounded-[8px] bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.06),inset_0_0_0_1px_var(--line)]"
                      transition={{ type: "spring", stiffness: 500, damping: 40 }}
                    />
                  )}
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={on ? "page" : undefined}
                    className={cn(
                      "relative flex h-8 items-center gap-2.5 rounded-[8px] px-2.5 text-[14px] transition-colors duration-150",
                      on ? "text-fg" : "text-fg-2 hover:bg-raised hover:text-fg",
                    )}
                  >
                    <Icon className={cn("size-4 shrink-0", on ? "text-accent" : "text-fg-3")} strokeWidth={1.5} aria-hidden />
                    <span className="truncate">{item.label}</span>
                    {item.locked && <Lock className="ml-auto size-3.5 text-fg-3" strokeWidth={1.5} aria-label="Not in your plan" />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function RestaurantSwitcher({ restaurant, restaurants }: Pick<SidebarProps, "restaurant" | "restaurants">) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2 py-1.5 text-left transition-colors hover:bg-raised">
        <span className="grid size-8 shrink-0 place-items-center rounded-[8px] bg-accent text-[13px] font-medium text-white">
          {restaurant.name.slice(0, 1).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-medium leading-5">{restaurant.name}</span>
          <span className="block truncate font-mono text-[11px] leading-4 text-fg-3">/r/{restaurant.slug}</span>
        </span>
        <ChevronsUpDown className="size-4 text-fg-3" strokeWidth={1.5} aria-hidden />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={6}
          className="z-50 min-w-[240px] rounded-[12px] border border-line bg-surface p-1 shadow-float data-[state=open]:animate-[menu-in_160ms_var(--ease)]"
        >
          <DropdownMenu.Label className="px-2.5 py-1.5 text-[12px] text-fg-3">Restaurants</DropdownMenu.Label>
          {restaurants.map((r) => (
            <DropdownMenu.Item
              key={r.id}
              onSelect={() => r.id !== restaurant.id && switchRestaurant(r.id)}
              className="flex h-8 cursor-pointer items-center gap-2 rounded-[8px] px-2.5 text-[14px] outline-none data-[highlighted]:bg-raised"
            >
              <span className="flex-1 truncate">{r.name}</span>
              {r.id === restaurant.id && <Check className="size-4 text-accent" strokeWidth={1.5} />}
            </DropdownMenu.Item>
          ))}
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <DropdownMenu.Item asChild className="flex h-8 cursor-pointer items-center gap-2 rounded-[8px] px-2.5 text-[14px] outline-none data-[highlighted]:bg-raised">
            <a href={`/r/${restaurant.slug}`} target="_blank" rel="noreferrer">
              <ExternalLink className="size-4 text-fg-3" strokeWidth={1.5} /> Open customer portal
            </a>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function Footer({ user, trialNote }: Pick<SidebarProps, "user" | "trialNote">) {
  return (
    <div className="mt-auto flex flex-col gap-3 pt-6">
      {trialNote && (
        <Link href="/app/billing" className="rounded-[10px] border border-line bg-surface px-3 py-2.5 text-[13px] text-fg-2 transition-colors hover:border-line-strong">
          {trialNote}
        </Link>
      )}
      <div className="flex items-center gap-2.5 px-2">
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-raised text-[12px] font-medium text-fg-2">
          {user.name.slice(0, 1).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] leading-4">{user.name}</span>
          <span className="block truncate text-[12px] leading-4 text-fg-3">{user.role}</span>
        </span>
        <form action={signOut}>
          <button type="submit" className="grid size-8 cursor-pointer place-items-center rounded-[8px] text-fg-3 transition-colors hover:bg-raised hover:text-fg" aria-label="Sign out" title="Sign out">
            <LogOut className="size-4" strokeWidth={1.5} />
          </button>
        </form>
      </div>
    </div>
  );
}

export function Sidebar(props: SidebarProps) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);
  return (
    <>
      <aside className="no-print sticky top-0 hidden h-dvh w-[256px] shrink-0 flex-col overflow-y-auto border-r border-line px-3 py-4 lg:flex">
        <RestaurantSwitcher restaurant={props.restaurant} restaurants={props.restaurants} />
        <div className="mt-5">
          <NavList groups={props.groups} />
        </div>
        <Footer user={props.user} trialNote={props.trialNote} />
      </aside>

      <div className="no-print sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-bg/90 px-4 backdrop-blur lg:hidden">
        <button type="button" onClick={() => setOpen(true)} className="grid size-9 cursor-pointer place-items-center rounded-[8px] hover:bg-raised" aria-label="Open menu">
          <Menu className="size-5" strokeWidth={1.5} />
        </button>
        <span className="truncate text-[15px] font-medium">{props.restaurant.name}</span>
      </div>
      <AnimatePresence>
        {open && (
          <>
            <motion.div className="fixed inset-0 z-40 bg-black/30 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)} />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label="Menu"
              className="fixed inset-y-0 left-0 z-50 flex w-[280px] flex-col overflow-y-auto bg-bg px-3 py-4 shadow-float lg:hidden"
              initial={{ x: -300 }}
              animate={{ x: 0 }}
              exit={{ x: -300, transition: { duration: 0.2 } }}
              transition={{ type: "spring", stiffness: 420, damping: 40 }}
            >
              <div className="mb-4 flex items-center justify-between">
                <RestaurantSwitcher restaurant={props.restaurant} restaurants={props.restaurants} />
                <button type="button" onClick={() => setOpen(false)} className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-[8px] hover:bg-raised" aria-label="Close menu">
                  <X className="size-5" strokeWidth={1.5} />
                </button>
              </div>
              <NavList groups={props.groups} onNavigate={() => setOpen(false)} />
              <Footer user={props.user} trialNote={props.trialNote} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
