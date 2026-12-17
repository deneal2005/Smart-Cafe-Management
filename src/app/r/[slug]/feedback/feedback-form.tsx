"use client";

import { useRef, useState, useTransition } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Camera, Check, Star, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { submitFeedback, track } from "../actions";

const ASPECTS = [
  ["food", "Food quality"],
  ["taste", "Taste"],
  ["service", "Service"],
  ["staff", "Staff"],
  ["cleanliness", "Cleanliness"],
  ["ambience", "Ambience"],
  ["waiting", "Waiting time"],
] as const;
const CATEGORIES = [
  ["compliment", "Compliment"],
  ["suggestion", "Suggestion"],
  ["complaint", "Complaint"],
  ["general", "Something else"],
] as const;
const LABELS = ["", "Poor", "Not great", "Okay", "Good", "Excellent"];

function Stars({ name, value, onChange, size = "lg", label }: { name: string; value: number; onChange: (v: number) => void; size?: "lg" | "sm"; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex items-center gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <motion.button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} of 5`}
          whileTap={{ scale: 0.85 }}
          animate={value >= n ? { scale: [1, 1.18, 1] } : { scale: 1 }}
          transition={{ duration: 0.28, delay: value >= n ? (n - 1) * 0.03 : 0 }}
          onClick={() => onChange(n === value ? 0 : n)}
          className={cn("grid cursor-pointer place-items-center rounded-full", size === "lg" ? "size-12" : "size-9")}
        >
          <Star
            className={cn(size === "lg" ? "size-9" : "size-6", "transition-colors duration-150", value >= n ? "fill-[var(--brand-accent)] text-[var(--brand-accent)]" : "text-line-strong")}
            strokeWidth={1.5}
          />
        </motion.button>
      ))}
      <input type="hidden" name={name} value={value || ""} />
    </div>
  );
}

export function FeedbackForm({ slug, restaurantName, tableLabel, reviewUrl, knownName, knownPhone }: { slug: string; restaurantName: string; tableLabel: string | null; reviewUrl: string | null; knownName: string; knownPhone: string }) {
  const [overall, setOverall] = useState(0);
  const [aspects, setAspects] = useState<Record<string, number>>({});
  const [category, setCategory] = useState<string>("general");
  const [anonymous, setAnonymous] = useState(!knownName);
  const [photo, setPhoto] = useState<File | null>(null);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  if (done) {
    return (
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col items-center px-6 pt-20 text-center">
        <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 380, damping: 18, delay: 0.1 }} className="grid size-16 place-items-center rounded-full bg-brand text-brand-ink">
          <Check className="size-8" strokeWidth={1.75} />
        </motion.span>
        <h1 className="mt-5 text-[24px] font-medium" style={{ fontFamily: "var(--display)" }}>Thank you</h1>
        <p className="mt-2 max-w-[32ch] text-[15px] text-fg-2">Your feedback went straight to the team at {restaurantName}. It is private and not posted anywhere.</p>
        {reviewUrl && (
          <div className="mt-8 w-full rounded-[18px] border border-line bg-surface p-5 text-left">
            <p className="text-[15px] font-medium">Would you also share a public review?</p>
            <p className="mt-1 text-[13px] text-fg-2">Whatever your experience was, an honest review on Google helps other guests decide.</p>
            <a href={reviewUrl} target="_blank" rel="noreferrer" onClick={() => track(slug, "review.click").catch(() => {})} className="mt-4 grid h-11 place-items-center rounded-[12px] border border-line-strong text-[14px] font-medium">
              Write a Google review
            </a>
          </div>
        )}
      </motion.div>
    );
  }

  return (
    <form
      className="flex flex-col gap-7 px-5 pb-6 pt-8"
      onSubmit={(e) => {
        e.preventDefault();
        if (!overall) {
          toast.error("Choose an overall rating first.");
          return;
        }
        const fd = new FormData(e.currentTarget);
        if (photo) fd.set("photo", photo);
        start(async () => {
          const res = await submitFeedback(slug, fd);
          if (res.ok) setDone(true);
          else toast.error(res.error);
        });
      }}
    >
      <div>
        <h1 className="text-[28px] leading-[1.1] tracking-[-0.015em]" style={{ fontFamily: "var(--display)", fontWeight: 500 }}>How was your visit?</h1>
        <p className="mt-2 text-[14px] text-fg-2">Private feedback for the manager{tableLabel ? `, from table ${tableLabel}` : ""}. Takes under a minute.</p>
      </div>

      <section aria-label="Overall rating" className="flex flex-col items-center gap-1 rounded-[20px] border border-line bg-surface px-4 py-6">
        <Stars name="overall" value={overall} onChange={setOverall} label="Overall" />
        <AnimatePresence mode="wait">
          <motion.p key={overall} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.16 }} className="h-5 text-[14px] text-fg-2">
            {overall ? LABELS[overall] : "Tap a star"}
          </motion.p>
        </AnimatePresence>
      </section>

      <AnimatePresence initial={false}>
        {overall > 0 && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }} className="flex flex-col gap-7 overflow-hidden">
            <section>
              <h2 className="text-[15px] font-medium">Anything specific? <span className="font-normal text-fg-3">Optional</span></h2>
              <ul className="mt-2 divide-y divide-line rounded-[16px] border border-line bg-surface">
                {ASPECTS.map(([k, label]) => (
                  <li key={k} className="flex items-center justify-between gap-2 py-1 pl-4 pr-2">
                    <span className="text-[14px]">{label}</span>
                    <Stars name={k} size="sm" label={label} value={aspects[k] ?? 0} onChange={(v) => setAspects((a) => ({ ...a, [k]: v }))} />
                  </li>
                ))}
              </ul>
            </section>

            <section>
              <h2 className="text-[15px] font-medium">What kind of note is this?</h2>
              <div className="mt-2 flex flex-wrap gap-2">
                {CATEGORIES.map(([k, label]) => (
                  <label key={k} className={cn("flex h-10 cursor-pointer items-center rounded-full border px-4 text-[14px] transition-colors", category === k ? "border-brand bg-brand text-brand-ink" : "border-line-strong bg-surface")}>
                    <input type="radio" name="category" value={k} checked={category === k} onChange={() => setCategory(k)} className="sr-only" />
                    {label}
                  </label>
                ))}
              </div>
            </section>

            <label className="flex flex-col gap-2">
              <span className="text-[15px] font-medium">Tell us more <span className="font-normal text-fg-3">Optional</span></span>
              <textarea name="comment" rows={4} maxLength={2000} className="rounded-[14px] border border-line-strong bg-surface px-4 py-3 text-[16px] leading-6 focus:border-brand focus:outline-none" placeholder="What went well, what could be better" />
            </label>

            <div>
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" id="photo" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
              {photo ? (
                <div className="flex items-center gap-3 rounded-[14px] border border-line bg-surface px-4 py-3">
                  <Camera className="size-5 text-brand" strokeWidth={1.5} />
                  <span className="min-w-0 flex-1 truncate text-[14px]">{photo.name}</span>
                  <button type="button" aria-label="Remove photo" onClick={() => { setPhoto(null); if (fileRef.current) fileRef.current.value = ""; }} className="grid size-8 cursor-pointer place-items-center rounded-full text-fg-3">
                    <X className="size-4" strokeWidth={1.5} />
                  </button>
                </div>
              ) : (
                <label htmlFor="photo" className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-[14px] border border-dashed border-line-strong text-[14px] text-fg-2">
                  <Camera className="size-5" strokeWidth={1.5} /> Add a photo <span className="text-fg-3">(up to 5 MB)</span>
                </label>
              )}
            </div>

            <section className="flex flex-col gap-3 rounded-[16px] bg-raised p-4">
              <label className="flex items-center gap-3 text-[14px]">
                <input type="checkbox" name="anonymous" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} className="size-[18px] accent-[var(--brand)]" />
                Send anonymously
              </label>
              {!anonymous && (
                <>
                  <input name="name" defaultValue={knownName} placeholder="Your name" autoComplete="name" className="h-11 rounded-[10px] border border-line-strong bg-surface px-3 text-[16px]" />
                  <input name="phone" defaultValue={knownPhone} placeholder="Mobile, if you would like a reply" type="tel" inputMode="tel" autoComplete="tel" className="h-11 rounded-[10px] border border-line-strong bg-surface px-3 text-[16px]" />
                </>
              )}
            </section>
          </motion.div>
        )}
      </AnimatePresence>

      <button type="submit" disabled={pending || !overall} className="h-12 w-full cursor-pointer rounded-[14px] bg-brand text-[15px] font-medium text-brand-ink transition-[filter,transform] active:scale-[0.98] disabled:opacity-50">
        {pending ? "Sending…" : "Send feedback"}
      </button>
    </form>
  );
}
