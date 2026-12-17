import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { listMyRestaurants, requireUser } from "@/server/auth/context";
import { OnboardingForm } from "../forms";

export const metadata: Metadata = { title: "Create a restaurant" };

export default async function OnboardingPage() {
  const s = await requireUser();
  if ((await listMyRestaurants(s.user.id)).length) redirect("/app");
  return (
    <>
      <h1 className="text-[28px] font-medium leading-[1.15] tracking-[-0.01em]">Create a restaurant</h1>
      <p className="mb-8 mt-2 text-[14px] text-fg-2">
        You are signed in as {s.user.email} but not part of a restaurant yet. Create one, or ask an owner to invite you.
      </p>
      <OnboardingForm />
    </>
  );
}
