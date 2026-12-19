import Image from "next/image";
import { Wordmark } from "@/components/wordmark";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="account grid min-h-dvh bg-[#fffcf6] lg:grid-cols-2">
      <main className="mx-auto flex w-full max-w-[540px] flex-col items-start px-6 py-8 sm:px-12">
        <Wordmark />
        <div className="flex w-full flex-1 items-center py-12">
          <div className="w-full">{children}</div>
        </div>
        <p className="text-[13px] text-fg-2">Guest data stays with the restaurant that collected it.</p>
      </main>
      <aside className="hidden flex-col items-center justify-center bg-[#ffe0ae] p-14 lg:flex" aria-hidden>
        <Image src="/regular.svg" alt="" width={520} height={458} className="max-h-[58vh] object-contain" />
        <p className="mt-6 text-center font-serif text-4xl font-semibold tracking-tight">Turn first-timers into <em>regulars.</em></p>
      </aside>
    </div>
  );
}
