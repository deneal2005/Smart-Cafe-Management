import type { Metadata } from "next";
import { ResetForm } from "../../forms";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false } };

export default async function ResetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <>
      <h1 className="text-[28px] font-medium leading-[1.15] tracking-[-0.01em]">Choose a new password</h1>
      <p className="mb-8 mt-2 text-[14px] text-fg-2">The link works once and expires 30 minutes after it was requested.</p>
      <ResetForm token={token} />
    </>
  );
}
