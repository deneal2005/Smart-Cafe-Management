"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { motion } from "motion/react";
import { Select } from "@/components/ui/form";
import { cn } from "@/lib/utils";

/** Date range and branch filters, kept in the URL so views are shareable. */
export function Filters({ range, branch, branches }: { range: string; branch: string | null; branches: { id: string; name: string }[] }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const set = (k: string, v: string | null) => {
    const q = new URLSearchParams(sp.toString());
    if (v) q.set(k, v);
    else q.delete(k);
    q.delete("welcome");
    router.push(`${path}?${q.toString()}`, { scroll: false });
  };
  return (
    <div className="flex items-center gap-2">
      {branches.length > 1 && (
        <Select aria-label="Branch" value={branch ?? ""} onChange={(e) => set("branch", e.target.value || null)} className="h-8 w-[170px] text-[13px]">
          <option value="">All branches</option>
          {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </Select>
      )}
      <div role="radiogroup" aria-label="Date range" className="flex rounded-[8px] border border-line-strong bg-surface p-0.5">
        {["7d", "30d", "90d"].map((r) => (
          <button key={r} type="button" role="radio" aria-checked={range === r} onClick={() => set("range", r)} className={cn("relative h-7 cursor-pointer rounded-[6px] px-2.5 font-mono text-[12px]", range === r ? "text-fg" : "text-fg-3 hover:text-fg-2")}>
            {range === r && <motion.span layoutId="range-pill" className="absolute inset-0 rounded-[6px] bg-raised" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
            <span className="relative">{r}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
