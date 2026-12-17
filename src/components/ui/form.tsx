"use client";

import { createContext, useContext, useId, useRef, useState, useTransition } from "react";
import { Switch as RSwitch } from "radix-ui";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button, type ButtonProps } from "./button";

export type Result = { ok: true; data?: unknown } | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

type FormCtx = { errors: Record<string, string[]>; pending: boolean };
const Ctx = createContext<FormCtx>({ errors: {}, pending: false });

/** FormData → plain object. Repeated keys and keys ending in [] become arrays. */
export function formToObject(fd: FormData) {
  const out: Record<string, unknown> = {};
  for (const [rawKey, value] of fd.entries()) {
    if (value instanceof File) continue;
    const isArray = rawKey.endsWith("[]");
    const key = isArray ? rawKey.slice(0, -2) : rawKey;
    if (isArray || key in out) {
      const prev = out[key];
      out[key] = Array.isArray(prev) ? [...prev, value] : prev === undefined ? [value] : [prev, value];
    } else out[key] = value;
  }
  return out;
}

export function ActionForm({
  action,
  raw,
  success,
  onSuccess,
  resetOnSuccess,
  className,
  children,
  extra,
}: {
  action: (input: never) => Promise<Result>;
  /** Pass FormData as-is (for file uploads). */
  raw?: boolean;
  success?: string;
  onSuccess?: (data: unknown) => void;
  resetOnSuccess?: boolean;
  className?: string;
  children: React.ReactNode;
  /** Values merged into the submitted object. */
  extra?: Record<string, unknown>;
}) {
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const ref = useRef<HTMLFormElement>(null);
  return (
    <Ctx.Provider value={{ errors, pending }}>
      <form
        ref={ref}
        className={className}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const payload = raw ? fd : { ...formToObject(fd), ...extra };
          start(async () => {
            const res = await (action as (i: unknown) => Promise<Result>)(payload);
            if (res.ok) {
              setErrors({});
              if (success) toast.success(success);
              if (resetOnSuccess) ref.current?.reset();
              onSuccess?.(res.data);
            } else {
              setErrors(res.fieldErrors ?? {});
              toast.error(res.error);
              const first = res.fieldErrors && Object.keys(res.fieldErrors)[0];
              if (first) ref.current?.querySelector<HTMLElement>(`[name="${first}"],[name="${first}[]"]`)?.focus();
            }
          });
        }}
      >
        {children}
      </form>
    </Ctx.Provider>
  );
}

export function useFormState() {
  return useContext(Ctx);
}

export function SubmitButton({ children, ...rest }: ButtonProps) {
  const { pending } = useFormState();
  return (
    <Button type="submit" variant="primary" loading={pending} {...rest}>
      {children}
    </Button>
  );
}

/** Run an action from a button (no form). */
export function useAction() {
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<Result>, opts: { success?: string; onSuccess?: (d: unknown) => void } = {}) =>
    start(async () => {
      const res = await fn();
      if (res.ok) {
        if (opts.success) toast.success(opts.success);
        opts.onSuccess?.(res.data);
      } else toast.error(res.error);
    });
  return { pending, run };
}

export function Field({
  name,
  label,
  hint,
  className,
  children,
  optional,
}: {
  name: string;
  label: string;
  hint?: React.ReactNode;
  className?: string;
  children: (props: { id: string; "aria-invalid"?: boolean; "aria-describedby"?: string }) => React.ReactNode;
  optional?: boolean;
}) {
  const id = useId();
  const { errors } = useFormState();
  const error = errors[name]?.[0];
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-err` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-[13px] font-medium text-fg">
        {label}
        {optional && <span className="ml-1.5 font-normal text-fg-3">Optional</span>}
      </label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": describedBy })}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-[12px] leading-4 text-fg-3">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-err`} className="text-[12px] leading-4 text-negative" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** Full width unless the caller sets its own width class. */
const width = (className?: string) => (className && /(^|\s)(w|flex|min-w|max-w)-/.test(className) ? "" : "w-full");
const control =
  "rounded-[8px] border border-line-strong bg-surface px-3 text-[14px] text-fg placeholder:text-fg-3 " +
  "transition-[border-color,box-shadow] duration-150 focus:outline-none focus:border-accent focus:shadow-[0_0_0_3px_var(--accent-soft)] " +
  "aria-[invalid=true]:border-negative disabled:bg-raised disabled:text-fg-3";

export function Input({ className, ...p }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(control, width(className), "h-9", className)} {...p} />;
}

export function Textarea({ className, ...p }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(control, width(className), "min-h-20 py-2 leading-5", className)} {...p} />;
}

export function Select({ className, children, ...p }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        control,
        width(className),
        "h-9 appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2216%22 height=%2216%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%236d6d67%22 stroke-width=%221.5%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[right_10px_center] bg-no-repeat pr-9",
        className,
      )}
      {...p}
    >
      {children}
    </select>
  );
}

export function Checkbox({ label, hint, className, ...p }: React.InputHTMLAttributes<HTMLInputElement> & { label: React.ReactNode; hint?: string }) {
  const id = useId();
  return (
    <div className={cn("flex items-start gap-2.5", className)}>
      <input
        id={id}
        type="checkbox"
        className="mt-0.5 size-4 shrink-0 cursor-pointer rounded-[4px] border-line-strong accent-[var(--accent)]"
        {...p}
      />
      <label htmlFor={id} className="cursor-pointer text-[14px] leading-5">
        {label}
        {hint && <span className="block text-[12px] leading-4 text-fg-3">{hint}</span>}
      </label>
    </div>
  );
}

/** Switch that also posts its value in forms (hidden input). */
export function Switch({
  name,
  defaultChecked,
  checked,
  onCheckedChange,
  label,
  disabled,
}: {
  name?: string;
  defaultChecked?: boolean;
  checked?: boolean;
  onCheckedChange?: (v: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  const [inner, setInner] = useState(defaultChecked ?? false);
  const value = checked ?? inner;
  return (
    <>
      <RSwitch.Root
        aria-label={label}
        checked={value}
        disabled={disabled}
        onCheckedChange={(v) => {
          setInner(v);
          onCheckedChange?.(v);
        }}
        className="relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full bg-line-strong transition-colors duration-150 data-[state=checked]:bg-accent disabled:opacity-50"
      >
        <RSwitch.Thumb className="block size-4 translate-x-0.5 rounded-full bg-white shadow-sm transition-transform duration-200 ease-out-soft data-[state=checked]:translate-x-[18px]" />
      </RSwitch.Root>
      {name && <input type="hidden" name={name} value={value ? "true" : "false"} />}
    </>
  );
}
