import type { Metadata } from "next";
import Link from "next/link";
import { ForgotForm } from "../forms";

export const metadata: Metadata = { title: "Reset password" };

export default function ForgotPage() {
  return (
    <>
      <h1 className="text-[28px] font-medium leading-[1.15] tracking-[-0.01em]">Reset your password</h1>
      <p className="mb-8 mt-2 text-[14px] text-fg-2">Enter the email you sign in with.</p>
      <ForgotForm />
      <Link href="/login" className="mt-6 inline-block text-[13px] text-fg-2 underline-offset-4 hover:underline">
        Back to sign in
      </Link>
    </>
  );
}
