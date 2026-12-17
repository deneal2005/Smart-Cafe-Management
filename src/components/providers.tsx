"use client";

import { MotionConfig } from "motion/react";
import { Toaster } from "sonner";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}>
      {children}
      <Toaster
        position="bottom-right"
        toastOptions={{
          className: "!font-sans !text-[13px] !rounded-[10px] !border-line !shadow-float",
        }}
      />
    </MotionConfig>
  );
}
