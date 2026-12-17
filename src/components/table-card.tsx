import { Nfc } from "lucide-react";
import { cn, inkFor } from "@/lib/utils";

/**
 * The physical table card, drawn in code: the same layout is used for the on-screen preview and
 * the print sheet. `qrSvg` is a server-generated SVG string for the table's link.
 */
export function TableCard({
  restaurantName,
  logoUrl,
  brandColor,
  tableLabel,
  qrSvg,
  qrSrc,
  message = "Scan for the menu, rewards and feedback",
  className,
  style = "tent",
}: {
  restaurantName: string;
  logoUrl?: string | null;
  brandColor: string;
  tableLabel?: string | null;
  /** Inline SVG markup, or an image URL via qrSrc. */
  qrSvg?: string;
  qrSrc?: string;
  message?: string;
  className?: string;
  style?: "tent" | "plaque";
}) {
  const ink = inkFor(brandColor);
  return (
    <div
      className={cn(
        "relative flex w-[248px] flex-col overflow-hidden rounded-[14px] bg-white text-[#141414]",
        "shadow-[0_1px_0_rgb(0_0_0/0.04),0_18px_40px_-12px_rgb(0_0_0/0.25)] print:shadow-none print:ring-1 print:ring-black/10",
        className,
      )}
    >
      <div className="flex items-center gap-2.5 px-4 py-3" style={{ background: brandColor, color: ink }}>
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoUrl} alt="" className="size-7 rounded-full bg-white/90 object-cover" />
        ) : (
          <span className="grid size-7 place-items-center rounded-full bg-white/20 text-[13px] font-medium">{restaurantName.slice(0, 1)}</span>
        )}
        <span className="truncate text-[14px] font-medium">{restaurantName}</span>
      </div>
      <div className="flex flex-col items-center px-5 pb-4 pt-4">
        {qrSvg ? (
          <div className="size-[168px] [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: qrSvg }} />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={qrSrc} alt="QR code" className="size-[168px]" />
        )}
        <p className="mt-2 text-center text-[13px] leading-[18px] text-[#3a3a37]">{message}</p>
      </div>
      <div className="flex items-center justify-between border-t border-dashed border-black/15 px-4 py-2.5">
        {tableLabel ? <span className="chit">Table {tableLabel}</span> : <span className="text-[12px] text-[#6d6d67]">Every table</span>}
        {style === "tent" && (
          <span className="inline-flex items-center gap-1 text-[11px] text-[#6d6d67]">
            <Nfc className="size-3.5" strokeWidth={1.5} aria-hidden />
            or tap here
          </span>
        )}
      </div>
    </div>
  );
}
