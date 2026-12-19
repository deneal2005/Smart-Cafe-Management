import { cn } from "@/lib/utils";

export function Card({ className, children, as: As = "section" }: { className?: string; children: React.ReactNode; as?: "section" | "div" | "article" }) {
  return <As className={cn("rounded-[18px] border border-line bg-surface shadow-[0_3px_12px_-6px_rgb(40_27_20/0.09)]", className)}>{children}</As>;
}

export function CardHeader({ title, description, action, className }: { title: React.ReactNode; description?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-start justify-between gap-4 border-b border-line px-5 py-4", className)}>
      <div className="min-w-0">
        <h2 className="text-[16px] font-semibold leading-5 tracking-tight">{title}</h2>
        {description && <p className="mt-1 text-[13px] text-fg-2">{description}</p>}
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="font-serif text-[32px] font-semibold leading-[1.15] tracking-[-0.04em] sm:text-[38px]">{title}</h1>
        {description && <p className="mt-1.5 max-w-[60ch] text-[14px] text-fg-2">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function EmptyState({ icon, title, children, action }: { icon?: React.ReactNode; title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      {icon && <div className="mb-3 text-fg-3 [&_svg]:size-6 [&_svg]:stroke-[1.5]">{icon}</div>}
      <p className="text-[15px] font-medium">{title}</p>
      {children && <div className="mt-1 max-w-[46ch] text-[13px] text-fg-2">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

const tones = {
  neutral: "bg-raised text-fg-2",
  accent: "bg-accent-soft text-accent-ink",
  positive: "bg-positive-soft text-positive",
  negative: "bg-negative-soft text-negative",
  warning: "bg-warning-soft text-warning",
} as const;
export type Tone = keyof typeof tones;

export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  return <span className={cn("inline-flex h-5 items-center rounded-[5px] px-1.5 text-[12px] font-medium leading-none", tones[tone], className)}>{children}</span>;
}

export function StatusDot({ tone = "neutral", label }: { tone?: Tone; label: string }) {
  const dot = { neutral: "bg-fg-3", accent: "bg-accent", positive: "bg-positive", negative: "bg-negative", warning: "bg-warning" }[tone];
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] text-fg-2">
      <span className={cn("size-1.5 rounded-full", dot)} aria-hidden />
      {label}
    </span>
  );
}

export function Chit({ children, large, className }: { children: React.ReactNode; large?: boolean; className?: string }) {
  return <span className={cn("chit", large && "chit-lg", className)}>{children}</span>;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-[8px] bg-raised", className)} aria-hidden />;
}

/** Where a number comes from, shown next to the figure. */
export type Provenance = "measured" | "estimated" | "unavailable";
export function Provenance({ kind, note }: { kind: Provenance; note?: string }) {
  const label = { measured: "Measured", estimated: "Estimated", unavailable: "Not available" }[kind];
  return (
    <span className="inline-flex items-center gap-1 font-mono text-[11px] leading-4 text-fg-3" title={note}>
      <span className={cn("size-1 rounded-full", kind === "measured" ? "bg-positive" : kind === "estimated" ? "bg-warning" : "bg-fg-3")} aria-hidden />
      {label}
    </span>
  );
}

export function Table({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-x-auto", className)}>
      <table className="w-full border-collapse text-left text-[13px] [&_td]:border-t [&_td]:border-line [&_td]:px-5 [&_td]:py-2.5 [&_th]:px-5 [&_th]:py-2 [&_th]:text-[12px] [&_th]:font-medium [&_th]:text-fg-3 [&_tr:hover_td]:bg-bg/60">
        {children}
      </table>
    </div>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded-[4px] border border-line-strong bg-surface px-1 font-mono text-[11px] text-fg-2">{children}</kbd>;
}
