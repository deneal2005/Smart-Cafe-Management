import type { Metadata } from "next";
import { SignInForm } from "../forms";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ reset?: string }> }) {
  const { reset } = await searchParams;
  return (
    <>
      <h1 className="text-[28px] font-medium leading-[1.15] tracking-[-0.01em]">Sign in</h1>
      <p className="mb-8 mt-2 text-[14px] text-fg-2">Your restaurant dashboard: tables, guests, rewards and bookings.</p>
      <SignInForm notice={reset ? "Password updated. Sign in with your new password." : undefined} />
    </>
  );
}
