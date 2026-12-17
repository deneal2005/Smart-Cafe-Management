"use client";

import { Slot } from "radix-ui";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "quiet-danger";
type Size = "sm" | "md" | "lg";

const variants: Record<Variant, string> = {
  primary: "bg-accent text-white hover:bg-accent-hover shadow-[inset_0_1px_0_rgb(255_255_255/0.12)]",
  secondary: "bg-surface text-fg border border-line-strong hover:bg-raised",
  ghost: "text-fg-2 hover:bg-raised hover:text-fg",
  danger: "bg-negative text-white hover:brightness-95",
  "quiet-danger": "text-negative hover:bg-negative-soft",
};
const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-[13px] gap-1.5",
  md: "h-9 px-4 text-[14px] gap-2",
  lg: "h-11 px-5 text-[15px] gap-2",
};

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  asChild?: boolean;
};

export function Button({ variant = "secondary", size = "md", loading, asChild, className, children, disabled, ...rest }: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      className={cn(
        "inline-flex select-none items-center justify-center whitespace-nowrap rounded-[8px] font-medium",
        "transition-[background-color,color,border-color,transform,filter] duration-150 ease-out-soft active:scale-[0.98]",
        "disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
        variants[variant],
        sizes[size],
        className,
      )}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {asChild ? (
        children
      ) : (
        <>
          {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {children}
        </>
      )}
    </Comp>
  );
}

export function IconButton({ label, className, children, ...rest }: Omit<ButtonProps, "size"> & { label: string }) {
  return (
    <Button size="sm" variant="ghost" aria-label={label} title={label} className={cn("w-8 px-0", className)} {...rest}>
      {children}
    </Button>
  );
}
