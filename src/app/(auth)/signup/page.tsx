import type { Metadata } from "next";
import { SignUpForm } from "../forms";

export const metadata: Metadata = { title: "Create your restaurant" };

export default function SignupPage() {
  return (
    <>
      <h1 className="text-[28px] font-medium leading-[1.15] tracking-[-0.01em]">Set up your restaurant</h1>
      <p className="mb-8 mt-2 text-[14px] text-fg-2">
        Fourteen days with every feature. No card needed. Your guest data is yours, and stays if you stop.
      </p>
      <SignUpForm />
    </>
  );
}
