"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ActionForm, Checkbox, Field, Input, SubmitButton } from "@/components/ui/form";
import { createRestaurant, requestPasswordReset, resetPassword, signIn, signUp } from "./actions";

function useNext() {
  const router = useRouter();
  return (data: unknown) => router.push((data as { next: string }).next);
}

export function SignInForm({ notice }: { notice?: string }) {
  const go = useNext();
  return (
    <ActionForm action={signIn} onSuccess={go} className="flex flex-col gap-4">
      {notice && <p className="rounded-[8px] bg-positive-soft px-3 py-2 text-[13px] text-positive">{notice}</p>}
      <Field name="email" label="Email">
        {(p) => <Input {...p} name="email" type="email" autoComplete="email" required />}
      </Field>
      <Field name="password" label="Password">
        {(p) => <Input {...p} name="password" type="password" autoComplete="current-password" required />}
      </Field>
      <SubmitButton size="lg" className="mt-2 w-full">
        Sign in
      </SubmitButton>
      <div className="flex justify-between text-[13px]">
        <Link href="/forgot-password" className="text-fg-2 underline-offset-4 hover:underline">
          Forgot password
        </Link>
        <Link href="/signup" className="text-accent-ink underline-offset-4 hover:underline">
          Create an account
        </Link>
      </div>
    </ActionForm>
  );
}

export function SignUpForm() {
  const go = useNext();
  return (
    <ActionForm action={signUp} onSuccess={go} className="flex flex-col gap-4">
      <Field name="restaurantName" label="Restaurant name">
        {(p) => <Input {...p} name="restaurantName" autoComplete="organization" required />}
      </Field>
      <Field name="ownerName" label="Your name">
        {(p) => <Input {...p} name="ownerName" autoComplete="name" required />}
      </Field>
      <Field name="email" label="Work email">
        {(p) => <Input {...p} name="email" type="email" autoComplete="email" required />}
      </Field>
      <Field name="password" label="Password" hint="At least 10 characters">
        {(p) => <Input {...p} name="password" type="password" autoComplete="new-password" required />}
      </Field>
      <Field name="phone" label="Restaurant phone" optional>
        {(p) => <Input {...p} name="phone" type="tel" inputMode="tel" autoComplete="tel" />}
      </Field>
      <Checkbox
        name="terms"
        label={
          <>
            I agree to the{" "}
            <Link href="/legal/terms" className="underline underline-offset-4">
              terms
            </Link>{" "}
            and{" "}
            <Link href="/legal/privacy" className="underline underline-offset-4">
              privacy policy
            </Link>
          </>
        }
      />
      <SubmitButton size="lg" className="mt-2 w-full">
        Start 14-day trial
      </SubmitButton>
      <p className="text-center text-[13px] text-fg-2">
        Already have an account?{" "}
        <Link href="/login" className="text-accent-ink underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </ActionForm>
  );
}

export function ForgotForm() {
  const [message, setMessage] = useState<string | null>(null);
  if (message) return <p className="rounded-[8px] bg-raised px-3 py-3 text-[14px] text-fg-2">{message}</p>;
  return (
    <ActionForm action={requestPasswordReset} onSuccess={(d) => setMessage((d as { message: string }).message)} className="flex flex-col gap-4">
      <Field name="email" label="Email">
        {(p) => <Input {...p} name="email" type="email" autoComplete="email" required />}
      </Field>
      <SubmitButton size="lg" className="w-full">
        Send reset link
      </SubmitButton>
    </ActionForm>
  );
}

export function ResetForm({ token }: { token: string }) {
  const go = useNext();
  return (
    <ActionForm action={resetPassword} extra={{ token }} onSuccess={go} className="flex flex-col gap-4">
      <Field name="password" label="New password" hint="At least 10 characters. Signs you out on other devices.">
        {(p) => <Input {...p} name="password" type="password" autoComplete="new-password" required />}
      </Field>
      <SubmitButton size="lg" className="w-full">
        Set new password
      </SubmitButton>
    </ActionForm>
  );
}

export function OnboardingForm() {
  const go = useNext();
  return (
    <ActionForm action={createRestaurant} onSuccess={go} className="flex flex-col gap-4">
      <Field name="restaurantName" label="Restaurant name">
        {(p) => <Input {...p} name="restaurantName" required />}
      </Field>
      <SubmitButton size="lg" className="w-full">
        Create restaurant
      </SubmitButton>
    </ActionForm>
  );
}
