"use client";

import { useState } from "react";
import { Check, ChevronRight, Copy, ExternalLink } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { track } from "./actions";

function Row({ children, title, sub }: { children: React.ReactNode; title: string; sub: string }) {
  return (
    <span className="flex w-full items-center gap-3.5 rounded-[16px] border border-line bg-surface px-4 py-3.5 text-left transition-transform duration-150 active:scale-[0.98]">
      {children}
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium leading-5">{title}</span>
        <span className="block truncate text-[13px] leading-[18px] text-fg-2">{sub}</span>
      </span>
      <ChevronRight className="size-5 text-fg-3" strokeWidth={1.5} aria-hidden />
    </span>
  );
}

export function WifiSheet({
  slug,
  ssid,
  password,
  security,
  notes,
  children,
}: {
  slug: string;
  ssid: string;
  password: string | null;
  security: string;
  notes: string | null;
  children: React.ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <Dialog
      title="Wi-Fi"
      description="Free for guests"
      onOpenChange={(o) => o && track(slug, "wifi.view").catch(() => {})}
      trigger={
        <button type="button" className="w-full cursor-pointer">
          <Row title="Wi-Fi" sub={ssid}>{children}</Row>
        </button>
      }
    >
      <div className="flex flex-col gap-4">
        <dl className="divide-y divide-line rounded-[14px] border border-line">
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <dt className="text-[13px] text-fg-2">Network</dt>
            <dd className="font-mono text-[15px]">{ssid}</dd>
          </div>
          {security !== "nopass" && password && (
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[13px] text-fg-2">Password</dt>
              <dd className="flex items-center gap-2">
                <span className="font-mono text-[15px]">{password}</span>
                <button
                  type="button"
                  className="grid h-9 cursor-pointer place-items-center rounded-[10px] bg-brand px-3 text-[13px] font-medium text-brand-ink"
                  onClick={async () => {
                    await navigator.clipboard.writeText(password);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  }}
                >
                  {copied ? (
                    <span className="flex items-center gap-1"><Check className="size-4" strokeWidth={1.5} />Copied</span>
                  ) : (
                    <span className="flex items-center gap-1"><Copy className="size-4" strokeWidth={1.5} />Copy</span>
                  )}
                </button>
              </dd>
            </div>
          )}
        </dl>
        <p className="text-[14px] leading-5 text-fg-2">
          Open your phone&apos;s Wi-Fi settings, choose <span className="font-medium text-fg">{ssid}</span>
          {security !== "nopass" ? " and paste the password." : "."} Phones do not let a web page join a network for you.
        </p>
        {notes && <p className="rounded-[12px] bg-raised px-4 py-3 text-[13px] text-fg-2">{notes}</p>}
      </div>
    </Dialog>
  );
}

export function ReviewLink({ slug, href, children }: { slug: string; href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" onClick={() => track(slug, "review.click").catch(() => {})} className="block">
      <Row title="Review us on Google" sub="Honest reviews help other guests find us">
        {children}
      </Row>
      <span className="sr-only">
        Opens Google in a new tab <ExternalLink />
      </span>
    </a>
  );
}
