"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { Search, Sparkles, ThumbsUp, X } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { ALLERGENS, DIET, TAGS } from "@/lib/menu-labels";
import { cn, formatMoney } from "@/lib/utils";

type Item = {
  id: string;
  name: string;
  description: string | null;
  priceMinor: number;
  image: string | null;
  diet: "veg" | "non_veg" | "egg" | "vegan" | null;
  allergens: string[];
  tags: string[];
  popular: boolean;
  recommended: boolean;
  available: boolean;
  variants: { id: string; name: string; priceMinor: number }[];
};
export type MenuCategory = { id: string; name: string; description: string | null; items: Item[] };

/** Indian food-labelling style marks: green square for veg, brown for non-veg. */
export function DietMark({ diet }: { diet: Item["diet"] }) {
  if (!diet) return null;
  const veg = diet === "veg" || diet === "vegan";
  const color = veg ? "#1f8a4c" : diet === "egg" ? "#c58a00" : "#8a3b12";
  return (
    <span role="img" aria-label={DIET[diet]} title={DIET[diet]} className="inline-grid size-[14px] shrink-0 place-items-center rounded-[3px] border-[1.5px]" style={{ borderColor: color }}>
      {diet === "non_veg" ? (
        <span className="size-0 border-x-[4px] border-b-[7px] border-x-transparent" style={{ borderBottomColor: color }} />
      ) : (
        <span className="size-[6px] rounded-full" style={{ background: color }} />
      )}
    </span>
  );
}

export function MenuView({ restaurantName, currency, categories }: { restaurantName: string; currency: string; categories: MenuCategory[] }) {
  const [q, setQ] = useState("");
  const [vegOnly, setVegOnly] = useState(false);
  const [active, setActive] = useState(categories[0]?.id);
  const [open, setOpen] = useState<Item | null>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  // Keep the last item rendered while the sheet animates closed.
  const [shown, setShown] = useState<Item | null>(null);
  if (open && open !== shown) setShown(open);
  const money = (m: number) => formatMoney(m, currency);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return categories
      .map((c) => ({
        ...c,
        items: c.items.filter(
          (i) =>
            (!vegOnly || i.diet === "veg" || i.diet === "vegan") &&
            (!term || i.name.toLowerCase().includes(term) || i.description?.toLowerCase().includes(term)),
        ),
      }))
      .filter((c) => c.items.length);
  }, [categories, q, vegOnly]);

  // Scroll-spy: highlight the category currently under the sticky header.
  useEffect(() => {
    const els = filtered.map((c) => document.getElementById(`cat-${c.id}`)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (top) setActive(top.target.id.slice(4));
      },
      { rootMargin: "-120px 0px -65% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [filtered]);

  useEffect(() => {
    tabsRef.current?.querySelector<HTMLElement>(`[data-cat="${active}"]`)?.scrollIntoView({ inline: "center", block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [active]);

  const popular = categories.flatMap((c) => c.items).filter((i) => i.popular && i.available && i.image).slice(0, 8);

  return (
    <div>
      <header className="px-5 pt-7">
        <p className="text-sm font-medium text-fg-2">{restaurantName}</p>
        <h1 className="mt-1 text-4xl font-semibold tracking-tight [font-family:var(--display)]">Menu</h1>
      </header>
      <div className="sticky top-0 z-20 border-b border-line bg-bg/95 backdrop-blur">
        <div className="flex items-center gap-2 px-4 pb-2 pt-4">
          <label className="relative flex-1">
            <span className="sr-only">Search the menu</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-3" strokeWidth={1.5} aria-hidden />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search menu"
              type="search"
              className="h-11 w-full rounded-[12px] border border-line-strong bg-surface pl-9 pr-9 text-[16px] placeholder:text-fg-3 focus:border-brand focus:outline-none"
            />
            {q && (
              <button type="button" onClick={() => setQ("")} aria-label="Clear search" className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-fg-3">
                <X className="size-4" strokeWidth={1.5} />
              </button>
            )}
          </label>
          <button
            type="button"
            aria-pressed={vegOnly}
            onClick={() => setVegOnly((v) => !v)}
            className={cn(
              "flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-[12px] border px-3 text-[14px] transition-colors duration-150",
              vegOnly ? "border-[#1f8a4c] bg-[#e6f3ea] text-[#155f35]" : "border-line-strong bg-surface text-fg-2",
            )}
          >
            <DietMark diet="veg" />
            Veg only
          </button>
        </div>
        <div ref={tabsRef} role="group" aria-label="Categories" className="flex gap-1 overflow-x-auto px-3 pb-2 [scrollbar-width:none]">
          {filtered.map((c) => (
            <button
              key={c.id}
              data-cat={c.id}
              aria-pressed={active === c.id}
              type="button"
              onClick={() => {
                const el = document.getElementById(`cat-${c.id}`);
                if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 112, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
              }}
              className={cn("relative h-9 shrink-0 cursor-pointer rounded-full px-3.5 text-[14px] transition-colors", active === c.id ? "text-brand-ink" : "text-fg-2")}
            >
              {active === c.id && <motion.span layoutId="menu-cat" className="absolute inset-0 rounded-full bg-brand" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
              <span className="relative">{c.name}</span>
            </button>
          ))}
        </div>
      </div>

      {(q || vegOnly) && (
        <div className="flex items-center justify-between gap-2 px-5 pt-4">
          <span role="status" className="text-fg-2">Matches ({filtered.reduce((n, c) => n + c.items.length, 0)})</span>
          <button type="button" className="min-h-10 cursor-pointer font-medium underline underline-offset-4"
            onClick={() => { setQ(""); setVegOnly(false); }}>
            Clear filters
          </button>
        </div>
      )}

      {!q && !vegOnly && popular.length > 0 && (
        <section aria-labelledby="pop-h" className="pt-5">
          <h2 id="pop-h" className="px-5 text-[13px] font-medium text-fg-2">Most ordered</h2>
          <ul className="mt-2 flex snap-x gap-3 overflow-x-auto px-5 pb-1 [scrollbar-width:none]">
            {popular.map((i) => (
              <li key={i.id} className="w-[140px] shrink-0 snap-start">
                <button type="button" onClick={() => setOpen(i)} className="w-full cursor-pointer text-left">
                  <div className="aspect-square overflow-hidden rounded-[14px] bg-raised">
                    {i.image && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={i.image} alt="" className="size-full object-cover" loading="lazy" />
                    )}
                  </div>
                  <p className="mt-2 line-clamp-2 text-[13px] font-medium leading-[18px]">{i.name}</p>
                  <p className="tnum text-[13px] text-fg-2">{money(i.variants[0]?.priceMinor ?? i.priceMinor)}</p>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {filtered.length === 0 ? (
        <div className="px-6 py-16 text-center">
          <p className="text-[15px] font-medium">{categories.length ? "Nothing matches that" : `${restaurantName} has not published a menu yet`}</p>
          <p className="mt-1 text-[13px] text-fg-2">{categories.length ? "Try a different word or turn off Veg only." : "Ask the staff for today's menu."}</p>
        </div>
      ) : (
        filtered.map((c) => (
          <section key={c.id} id={`cat-${c.id}`} aria-labelledby={`h-${c.id}`} className="scroll-mt-28 pt-6">
            <h2 id={`h-${c.id}`} className="px-5 text-[24px] leading-7" style={{ fontFamily: "var(--display)", fontWeight: 500 }}>
              {c.name}
            </h2>
            {c.description && <p className="mt-1 px-5 text-[13px] text-fg-2">{c.description}</p>}
            <ul className="mx-4 mt-3 grid gap-3 sm:grid-cols-2">
              {c.items.map((i) => (
                <li key={i.id}>
                  <button type="button" onClick={() => setOpen(i)} className={cn("flex h-full w-full cursor-pointer gap-3 rounded-[18px] border border-line bg-surface p-4 text-left shadow-sm transition-colors hover:border-brand active:bg-raised", !i.available && "opacity-55")}>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <DietMark diet={i.diet} />
                        {i.recommended && <span className="inline-flex items-center gap-1 text-[12px] text-brand"><ThumbsUp className="size-3" strokeWidth={1.5} />Recommended</span>}
                        {i.popular && !i.recommended && <span className="inline-flex items-center gap-1 text-[12px] text-fg-2"><Sparkles className="size-3" strokeWidth={1.5} />Popular</span>}
                      </span>
                      <span className="mt-1 block text-[16px] font-medium leading-[21px]">{i.name}</span>
                      <span className="tnum mt-1 block text-[14px] font-semibold">
                        {i.variants.length ? `from ${money(Math.min(...i.variants.map((v) => v.priceMinor)))}` : money(i.priceMinor)}
                      </span>
                      {i.description && <span className="mt-1 line-clamp-2 block text-[13px] leading-[18px] text-fg-2">{i.description}</span>}
                      {!i.available && <span className="mt-1.5 inline-block rounded-[5px] bg-raised px-1.5 py-0.5 text-[12px] text-fg-2">Sold out today</span>}
                    </span>
                    {i.image && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={i.image} alt="" className="size-[92px] shrink-0 rounded-[14px] bg-raised object-cover" loading="lazy" />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
      <p className="px-5 pb-4 pt-8 text-[12px] leading-4 text-fg-3">
        Prices include applicable taxes unless stated. Dietary and allergen details are provided by the restaurant; ask staff if you have an allergy.
      </p>

      <Dialog title={shown?.name ?? ""} open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        {shown && (
          <>
            <div className="-mx-5 -mt-5">
              {shown.image && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={shown.image} alt="" className="aspect-[4/3] w-full object-cover" />
              )}
            </div>
            <div className="flex flex-col gap-4 pt-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  <DietMark diet={shown.diet} />
                  {shown.diet && <span className="text-[13px] text-fg-2">{DIET[shown.diet]}</span>}
                </div>
                <span className="tnum text-[18px] font-medium">{money(shown.priceMinor)}</span>
              </div>
              {shown.description && <p className="text-[15px] leading-6 text-fg-2">{shown.description}</p>}
              {shown.variants.length > 0 && (
                <ul className="divide-y divide-line rounded-[12px] border border-line">
                  {shown.variants.map((v) => (
                    <li key={v.id} className="flex justify-between px-4 py-2.5 text-[14px]">
                      <span>{v.name}</span>
                      <span className="tnum">{money(v.priceMinor)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {shown.tags.length > 0 && (
                <ul className="flex flex-wrap gap-1.5">
                  {shown.tags.map((t) => (
                    <li key={t} className="rounded-full bg-raised px-2.5 py-1 text-[12px] text-fg-2">{TAGS[t as keyof typeof TAGS] ?? t}</li>
                  ))}
                </ul>
              )}
              <div className="rounded-[12px] bg-raised px-4 py-3 text-[13px] leading-5">
                {shown.allergens.length ? (
                  <>
                    <span className="font-medium">Contains: </span>
                    {shown.allergens.map((a) => ALLERGENS[a as keyof typeof ALLERGENS] ?? a).join(", ")}
                    <span className="block text-fg-3">As declared by the restaurant.</span>
                  </>
                ) : (
                  <span className="text-fg-2">Allergen information has not been provided for this dish. Ask the staff before ordering if you have an allergy.</span>
                )}
              </div>
              {!shown.available && <p className="text-[14px] text-fg-2">This is sold out today.</p>}
            </div>
          </>
        )}
      </Dialog>
    </div>
  );
}
