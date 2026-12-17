import Link from "next/link";
import { TableCard } from "@/components/table-card";
import { qrSvg } from "@/server/services/links";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const qr = await qrSvg(`${process.env.APP_URL ?? "http://localhost:3000"}/`, "#141414");
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(440px,1fr)_minmax(0,1.1fr)]">
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <Link href="/" className="text-[17px] font-medium tracking-[-0.01em]">
          {process.env.PLATFORM_NAME ?? "Regulars"}
        </Link>
        <div className="flex flex-1 items-center">
          <div className="w-full max-w-[400px] py-10">{children}</div>
        </div>
        <p className="text-[12px] text-fg-3">Guest data stays with the restaurant that collected it.</p>
      </div>
      <aside className="relative hidden overflow-hidden border-l border-line bg-sunken lg:block" aria-hidden>
        <div className="absolute inset-0 bg-[linear-gradient(#0000_95%,rgb(27_27_25/0.05)_95%)] bg-[length:100%_40px]" />
        <div className="relative flex h-full flex-col items-center justify-center gap-10 px-10">
          <div className="flex items-end gap-6">
            <TableCard restaurantName="Kaapi Kitchen" brandColor="#2c4a3e" tableLabel="7" qrSvg={qr} className="-rotate-[3deg]" />
            <div className="mb-6 w-[220px] rotate-[2deg] rounded-[6px] bg-white px-4 pb-4 pt-3 font-mono text-[12px] leading-5 text-[#2a2a27] shadow-[0_18px_40px_-14px_rgb(0_0_0/0.3)]">
              <p className="text-center">KAAPI KITCHEN · TABLE 7</p>
              <div className="my-2 border-t border-dashed border-black/20" />
              <p className="flex justify-between"><span>Filter coffee ×2</span><span>₹180</span></p>
              <p className="flex justify-between"><span>Ghee podi dosa</span><span>₹220</span></p>
              <div className="my-2 border-t border-dashed border-black/20" />
              <p className="flex justify-between"><span>Total</span><span>₹400</span></p>
              <p className="flex justify-between text-[#1e6b52]"><span>Points earned</span><span>+40</span></p>
              <p className="mt-2 text-center text-[11px] text-[#6d6d67]">Balance 260 · next reward at 300</p>
            </div>
          </div>
          <p className="max-w-[34ch] text-center text-[15px] leading-6 text-fg-2">
            A table card that opens your menu, a receipt that earns points, and a record of every guest who comes back.
          </p>
        </div>
      </aside>
    </div>
  );
}
