import Link from "next/link";
import { LogOut } from "lucide-react";
import { canArea, requirePlatform } from "@/server/platform";
import { signOut } from "../(auth)/actions";

const LINKS = [
  ["/admin", "Restaurants", "restaurants"],
  ["/admin/plans", "Plans", "plans"],
  ["/admin/support", "Support", "support"],
  ["/admin/health", "Integration health", "health"],
  ["/admin/audit", "Audit log", "audit"],
] as const;

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, role } = await requirePlatform();
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-line bg-[#1b1b19] text-[#ededea]">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-6 px-6">
          <span className="text-[15px] font-medium">{process.env.PLATFORM_NAME ?? "Regulars"} <span className="font-mono text-[12px] text-[#a1a19b]">platform</span></span>
          <nav className="flex gap-1 overflow-x-auto">
            {LINKS.filter(([, , a]) => canArea(role, a)).map(([href, label]) => (
              <Link key={href} href={href} className="h-8 rounded-[8px] px-3 text-[13px] leading-8 text-[#c9c9c4] transition-colors hover:bg-white/10 hover:text-white">{label}</Link>
            ))}
          </nav>
          <span className="ml-auto text-[12px] text-[#a1a19b]">{user.name} · {role.replace("_", " ")}</span>
          <form action={signOut}><button type="submit" aria-label="Sign out" className="grid size-8 cursor-pointer place-items-center rounded-[8px] text-[#a1a19b] hover:bg-white/10"><LogOut className="size-4" strokeWidth={1.5} /></button></form>
        </div>
      </header>
      <main className="mx-auto max-w-[1440px] px-6 py-8">{children}</main>
    </div>
  );
}
