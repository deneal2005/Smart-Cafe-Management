import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import "@fontsource-variable/fraunces";
import { loadPortal } from "@/server/portal";
import { publicFileUrl } from "@/server/lib/storage";
import { inkFor } from "@/lib/utils";
import { PortalNav } from "./portal-nav";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const portal = await loadPortal((await params).slug);
  if (!portal) return { title: "Not found" };
  return {
    title: { absolute: portal.restaurant.name },
    description: portal.settings?.welcomeMessage || `Menu, rewards and feedback for ${portal.restaurant.name}`,
    icons: portal.settings?.logoFileId ? { icon: publicFileUrl(portal.settings.logoFileId)! } : undefined,
  };
}

export async function generateViewport({ params }: { params: Promise<{ slug: string }> }): Promise<Viewport> {
  const portal = await loadPortal((await params).slug);
  return { themeColor: portal?.settings?.brandColor ?? "#1e6b52", width: "device-width", initialScale: 1 };
}

export default async function PortalLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const portal = await loadPortal(slug);
  if (!portal) notFound();
  const s = portal.settings;
  const brand = s?.brandColor ?? "#1e6b52";
  const accent = s?.accentColor ?? "#e0a43a";
  const style = {
    "--brand": brand,
    "--brand-ink": inkFor(brand),
    "--brand-accent": accent,
    "--brand-accent-ink": inkFor(accent),
    "--display": s?.fontStyle === "serif" ? "var(--font-serif)" : "var(--font-sans)",
  } as React.CSSProperties;

  if (portal.restaurant.status !== "active") {
    return (
      <div style={style} className="grid min-h-dvh place-items-center bg-bg px-6 text-center">
        <div>
          <p className="text-[20px] font-medium">{portal.restaurant.name}</p>
          <p className="mt-2 text-[14px] text-fg-2">This page is offline at the moment. Please ask the staff for a menu.</p>
        </div>
      </div>
    );
  }

  const f = s?.features;
  return (
    <div style={style} className="min-h-dvh bg-[#f4f3f0]">
      <div className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col bg-bg sm:shadow-[0_0_0_1px_var(--line)]">
        <div className="flex-1 pb-[calc(76px+env(safe-area-inset-bottom))]">{children}</div>
        <PortalNav
          slug={slug}
          items={{
            menu: f?.menu ?? true,
            rewards: (f?.loyalty ?? true) && !!portal.program?.isEnabled,
            reserve: f?.reservations ?? true,
            feedback: f?.feedback ?? true,
          }}
        />
      </div>
    </div>
  );
}
