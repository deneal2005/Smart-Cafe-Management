"use client";

import { Dialog as R } from "radix-ui";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Centered dialog (desktop) that becomes a bottom sheet on small screens.
 * Controlled or uncontrolled; `trigger` renders a Radix trigger.
 */
export function Dialog({
  title,
  description,
  trigger,
  open: openProp,
  onOpenChange,
  children,
  side,
  wide,
}: {
  title: string;
  description?: React.ReactNode;
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (o: boolean) => void;
  children: React.ReactNode | ((close: () => void) => React.ReactNode);
  /** Slide in from the right as a panel. */
  side?: boolean;
  wide?: boolean;
}) {
  const [inner, setInner] = useState(false);
  const open = openProp ?? inner;
  const setOpen = (v: boolean) => {
    setInner(v);
    onOpenChange?.(v);
  };
  const close = () => setOpen(false);
  return (
    <R.Root open={open} onOpenChange={setOpen}>
      {trigger && <R.Trigger asChild>{trigger}</R.Trigger>}
      <AnimatePresence>
        {open && (
          <R.Portal forceMount>
            <R.Overlay asChild forceMount>
              <motion.div
                className="fixed inset-0 z-40 bg-[rgb(20_20_18/0.32)]"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
              />
            </R.Overlay>
            {/* Positioning lives on a plain wrapper so motion can own `transform` on the panel. */}
            <div
              className={cn(
                "pointer-events-none fixed inset-0 z-50 flex",
                side ? "justify-end" : "items-end justify-center sm:items-start sm:pt-[12vh]",
              )}
            >
            <R.Content asChild forceMount>
              <motion.div
                className={cn(
                  "pointer-events-auto flex flex-col bg-surface shadow-float focus:outline-none",
                  side
                    ? "h-full w-full max-w-[520px] border-l border-line"
                    : cn(
                        "max-h-[92dvh] w-full rounded-t-[18px] sm:max-h-[76vh] sm:rounded-[16px] sm:border sm:border-line",
                        wide ? "sm:max-w-[720px]" : "sm:max-w-[480px]",
                      ),
                )}
                initial={side ? { x: 40, opacity: 0 } : { y: 24, opacity: 0 }}
                animate={side ? { x: 0, opacity: 1 } : { y: 0, opacity: 1 }}
                exit={side ? { x: 40, opacity: 0, transition: { duration: 0.18 } } : { y: 16, opacity: 0, transition: { duration: 0.16 } }}
                transition={{ type: "spring", stiffness: 420, damping: 38, mass: 0.9 }}
              >
                <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
                  <div>
                    <R.Title className="text-[16px] font-medium">{title}</R.Title>
                    {description ? (
                      <R.Description className="mt-1 text-[13px] text-fg-2">{description}</R.Description>
                    ) : (
                      <R.Description className="sr-only">{title}</R.Description>
                    )}
                  </div>
                  <R.Close className="-mr-1 grid size-8 cursor-pointer place-items-center rounded-[8px] text-fg-3 transition-colors hover:bg-raised hover:text-fg" aria-label="Close">
                    <X className="size-4" strokeWidth={1.5} />
                  </R.Close>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">
                  {typeof children === "function" ? children(close) : children}
                </div>
              </motion.div>
            </R.Content>
            </div>
          </R.Portal>
        )}
      </AnimatePresence>
    </R.Root>
  );
}

export function ConfirmDialog({
  trigger,
  title,
  body,
  confirmLabel,
  onConfirm,
  danger,
}: {
  trigger: React.ReactNode;
  title: string;
  body: React.ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  danger?: boolean;
}) {
  return (
    <Dialog title={title} trigger={trigger}>
      {(close) => (
        <div className="flex flex-col gap-5">
          <div className="text-[14px] text-fg-2">{body}</div>
          <div className="flex justify-end gap-2">
            <button type="button" className="h-9 cursor-pointer rounded-[8px] px-4 text-[14px] text-fg-2 hover:bg-raised" onClick={close}>
              Keep it
            </button>
            <button
              type="button"
              className={cn(
                "h-9 cursor-pointer rounded-[8px] px-4 text-[14px] font-medium text-white",
                danger ? "bg-negative hover:brightness-95" : "bg-accent hover:bg-accent-hover",
              )}
              onClick={() => {
                onConfirm();
                close();
              }}
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
