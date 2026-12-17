import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-6 text-center">
      <div>
        <span className="chit">404</span>
        <h1 className="mt-4 text-[22px] font-medium">This page does not exist</h1>
        <p className="mt-2 text-[15px] text-fg-2">Check the address, or go back to the start.</p>
        <Link href="/" className="mt-6 inline-block text-[14px] text-accent-ink underline underline-offset-4">Home</Link>
      </div>
    </main>
  );
}
