"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { cn } from "@/lib/utils";

/**
 * Date picker that opens the chosen day as soon as it changes. Without JavaScript it is a
 * plain GET form with a Go button, so it still works.
 */
export function DateJump({ date, branchId }: { date: string; branchId: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <form action="/app/reservations" className="flex items-center gap-2">
      {branchId && <input type="hidden" name="branch" value={branchId} />}
      <input
        type="date"
        name="date"
        defaultValue={date}
        key={date}
        aria-label="Date"
        aria-busy={pending}
        onChange={(e) => {
          const v = e.target.value;
          if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
          start(() => router.push(`/app/reservations?date=${v}${branchId ? `&branch=${branchId}` : ""}`));
        }}
        className={cn(
          "h-8 rounded-[8px] border border-line-strong bg-surface px-2 text-[13px] transition-opacity",
          pending && "opacity-60",
        )}
      />
      <noscript>
        <button type="submit" className="h-8 rounded-[8px] border border-line-strong bg-surface px-3 text-[13px]">
          Go
        </button>
      </noscript>
    </form>
  );
}
