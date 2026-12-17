"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { motion } from "motion/react";
import { Copy, Gift, LogOut } from "lucide-react";
import { toast } from "sonner";
import { CountUp } from "@/components/count-up";
import { Dialog } from "@/components/ui/dialog";
import { ActionForm, Field, Input, SubmitButton, Switch } from "@/components/ui/form";
import { cn, formatDate } from "@/lib/utils";
import { joinRewards, leaveDevice, redeem, requestCode, setOffersConsent, verifyCode } from "../actions";

type Reward = { id: string; name: string; description: string | null; pointsCost: number; outOfStock: boolean };

const portalButton = "h-12 w-full rounded-[14px] bg-brand text-[15px] font-medium text-brand-ink hover:bg-brand hover:brightness-95";

function CodeStep({ slug, phone, channel, onDone }: { slug: string; phone: string; channel: string; onDone: () => void }) {
  const [code, setCode] = useState("");
  const [pending, start] = useTransition();
  const [resent, setResent] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="text-[18px] font-medium">Enter your code</p>
        <p className="mt-1 text-[14px] text-fg-2">
          {channel === "whatsapp"
            ? `We sent a 6-digit code to ${phone} on WhatsApp.`
            : channel === "dev_log"
              ? "Development server: no WhatsApp account is connected, so the code was printed to the server log."
              : `If ${phone} has a rewards account, a code is on its way.`}
        </p>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const res = await verifyCode(slug, phone, code);
            if (res.ok) {
              toast.success("You are signed in");
              onDone();
            } else toast.error(res.error);
          });
        }}
        className="flex flex-col gap-3"
      >
        <label className="sr-only" htmlFor="otp">6-digit code</label>
        <input
          id="otp"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          className="tnum h-14 w-full rounded-[14px] border border-line-strong bg-surface text-center font-mono text-[24px] tracking-[0.4em] focus:border-brand focus:outline-none"
          placeholder="••••••"
        />
        <SubmitPortal loading={pending} disabled={code.length !== 6}>Verify</SubmitPortal>
      </form>
      <button
        type="button"
        disabled={resent}
        className="cursor-pointer text-[13px] text-fg-2 underline underline-offset-4 disabled:no-underline disabled:opacity-60"
        onClick={async () => {
          const r = await requestCode(slug, phone);
          setResent(true);
          if (!r.ok) toast.error(r.error);
          else toast.success("A new code was requested");
        }}
      >
        {resent ? "New code requested" : "Send a new code"}
      </button>
    </div>
  );
}

function SubmitPortal({ children, loading, disabled }: { children: React.ReactNode; loading?: boolean; disabled?: boolean }) {
  return (
    <button type="submit" disabled={loading || disabled} className={cn(portalButton, "cursor-pointer transition-[filter,transform] active:scale-[0.98] disabled:opacity-50")}>
      {loading ? "One moment…" : children}
    </button>
  );
}

export function JoinOrSignIn({
  slug,
  programName,
  earnRule,
  welcomeBonus,
  rewards,
  consent,
  terms,
  pendingCustomerName,
}: {
  slug: string;
  programName: string;
  earnRule: string;
  welcomeBonus: number;
  rewards: Reward[];
  consent: { updates: string; offers: string };
  terms: string | null;
  pendingCustomerName: string | null;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"join" | "signin">("join");
  const [verify, setVerify] = useState<{ phone: string; channel: string } | null>(null);
  const [signinPhone, setSigninPhone] = useState("");
  const [pending, start] = useTransition();

  return (
    <div className="px-5 pt-8">
      <p className="text-[13px] text-fg-2">{programName}</p>
      <h1 className="mt-1 text-[28px] leading-[1.1] tracking-[-0.015em]" style={{ fontFamily: "var(--display)", fontWeight: 500 }}>
        Earn on every bill, spend on what you love
      </h1>
      <p className="mt-2 text-[14px] text-fg-2">
        {earnRule}. Points are added when staff record your bill{welcomeBonus > 0 ? `, plus ${welcomeBonus} points for joining` : ""}.
      </p>

      {rewards.length > 0 && (
        <ul className="mt-5 grid grid-cols-2 gap-2">
          {rewards.map((r) => (
            <li key={r.id} className="rounded-[14px] border border-line bg-surface px-3.5 py-3">
              <p className="tnum font-mono text-[12px] text-brand">{r.pointsCost} pts</p>
              <p className="mt-0.5 text-[14px] font-medium leading-5">{r.name}</p>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-8 rounded-[20px] border border-line bg-surface p-5">
        {verify ? (
          <CodeStep slug={slug} {...verify} onDone={() => router.refresh()} />
        ) : (
          <>
            <div role="tablist" className="relative mb-5 grid grid-cols-2 rounded-[12px] bg-raised p-1">
              {(["join", "signin"] as const).map((m) => (
                <button key={m} role="tab" aria-selected={mode === m} type="button" onClick={() => setMode(m)} className="relative h-9 cursor-pointer rounded-[9px] text-[14px]">
                  {mode === m && <motion.span layoutId="join-tab" className="absolute inset-0 rounded-[9px] bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.08)]" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                  <span className={cn("relative", mode === m ? "font-medium" : "text-fg-2")}>{m === "join" ? "Join" : "I am a member"}</span>
                </button>
              ))}
            </div>
            {mode === "join" ? (
              <ActionForm
                action={((i: unknown) => joinRewards(slug, i)) as never}
                onSuccess={(d) => {
                  const r = d as { status: "joined" | "verify"; phone: string; channel: string | null };
                  if (r.status === "joined") {
                    toast.success("Welcome. You are now a member");
                    router.refresh();
                  } else setVerify({ phone: r.phone, channel: r.channel ?? "none" });
                }}
                className="flex flex-col gap-4"
              >
                <Field name="name" label="Your name">{(p) => <Input {...p} name="name" autoComplete="given-name" defaultValue={pendingCustomerName ?? ""} className="h-11 text-[16px]" required />}</Field>
                <Field name="phone" label="Mobile number" hint="Staff use it to add points to your bill">
                  {(p) => <Input {...p} name="phone" type="tel" inputMode="tel" autoComplete="tel" className="h-11 text-[16px]" required />}
                </Field>
                <Field name="birthday" label="Birthday" optional hint="Month and day only, for a birthday treat">
                  {(p) => <BirthdayInput {...p} />}
                </Field>
                <Field name="referral" label="Friend's referral code" optional>{(p) => <Input {...p} name="referral" className="h-11 font-mono uppercase" maxLength={12} />}</Field>
                <fieldset className="flex flex-col gap-3 rounded-[14px] bg-raised p-3.5">
                  <legend className="sr-only">Messages</legend>
                  <label className="flex items-start gap-3 text-[14px] leading-5">
                    <input type="checkbox" name="updates" className="mt-0.5 size-[18px] shrink-0 accent-[var(--brand)]" />
                    {consent.updates}
                  </label>
                  <label className="flex items-start gap-3 text-[14px] leading-5">
                    <input type="checkbox" name="offers" className="mt-0.5 size-[18px] shrink-0 accent-[var(--brand)]" />
                    {consent.offers}
                  </label>
                  <p className="text-[12px] leading-4 text-fg-3">Both are optional. You earn points either way.</p>
                </fieldset>
                <SubmitPortal>Join {programName}</SubmitPortal>
                <p className="text-center text-[12px] leading-4 text-fg-3">
                  By joining you agree to the programme terms{terms ? " below" : ""} and our{" "}
                  <a href={`/r/${slug}/privacy`} className="underline underline-offset-2">privacy notice</a>.
                </p>
              </ActionForm>
            ) : (
              <form
                className="flex flex-col gap-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  start(async () => {
                    const r = await requestCode(slug, signinPhone);
                    if (r.ok) setVerify({ phone: r.data.phone, channel: r.data.channel });
                    else toast.error(r.error);
                  });
                }}
              >
                <label className="flex flex-col gap-1.5 text-[13px] font-medium">
                  Mobile number
                  <Input value={signinPhone} onChange={(e) => setSigninPhone(e.target.value)} type="tel" inputMode="tel" autoComplete="tel" className="h-11 text-[16px]" required />
                </label>
                <SubmitPortal loading={pending}>Send me a code</SubmitPortal>
              </form>
            )}
          </>
        )}
      </div>
      {terms && <p className="mt-6 whitespace-pre-line text-[12px] leading-[18px] text-fg-3">{terms}</p>}
    </div>
  );
}

function BirthdayInput(p: { id: string; "aria-invalid"?: boolean; "aria-describedby"?: string }) {
  const [m, setM] = useState("");
  const [d, setD] = useState("");
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const sel = "h-11 flex-1 rounded-[8px] border border-line-strong bg-surface px-3 text-[16px]";
  return (
    <div className="flex gap-2">
      <select id={p.id} aria-label="Birth month" aria-invalid={p["aria-invalid"]} aria-describedby={p["aria-describedby"]} value={m} onChange={(e) => setM(e.target.value)} className={sel}>
        <option value="">Month</option>
        {months.map((x, i) => <option key={x} value={String(i + 1).padStart(2, "0")}>{x}</option>)}
      </select>
      <select aria-label="Birth day" value={d} onChange={(e) => setD(e.target.value)} className={sel}>
        <option value="">Day</option>
        {Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, "0")).map((x) => <option key={x} value={x}>{Number(x)}</option>)}
      </select>
      <input type="hidden" name="birthday" value={m && d ? `${m}-${d}` : ""} />
    </div>
  );
}

type Member = {
  slug: string;
  programName: string;
  tz: string;
  earnRule: string;
  name: string | null;
  phone: string;
  verified: boolean;
  balance: number;
  lifetime: number;
  visits: number;
  referralCode: string;
  referralBonus: number;
  rewards: Reward[];
  vouchers: { id: string; code: string; name: string; expiresAt: string }[];
  ledger: { id: string; points: number; reason: string; at: string; kind: string }[];
  expiring: { points: number; next: string | null };
  expiryDays: number | null;
  offersOn: boolean;
  terms: string | null;
};

export function MemberView(m: Member) {
  const router = useRouter();
  const [confirm, setConfirm] = useState<Reward | null>(null);
  const [issued, setIssued] = useState<{ code: string; name: string } | null>(null);
  const [pending, start] = useTransition();
  const [offers, setOffers] = useState(m.offersOn);
  const next = m.rewards.find((r) => r.pointsCost > m.balance);
  const progress = next ? Math.min(1, m.balance / next.pointsCost) : 1;
  const steps = 10;

  return (
    <div className="px-5 pt-6">
      <motion.section
        aria-label="Your points"
        initial={{ rotateX: 8, y: 12, opacity: 0 }}
        animate={{ rotateX: 0, y: 0, opacity: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 26 }}
        className="relative overflow-hidden rounded-[22px] bg-brand p-5 text-brand-ink shadow-[0_20px_40px_-18px_rgb(0_0_0/0.45)] [transform-perspective:800px]"
      >
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[13px] opacity-80">{m.programName}</p>
            <p className="mt-0.5 text-[15px] font-medium">{m.name ?? "Member"}</p>
          </div>
          <span className="rounded-full bg-black/15 px-2.5 py-1 font-mono text-[11px]">{m.visits} {m.visits === 1 ? "visit" : "visits"}</span>
        </div>
        <p className="mt-6 flex items-baseline gap-2">
          <CountUp value={m.balance} className="tnum text-[52px] font-medium leading-none tracking-[-0.02em]" />
          <span className="text-[15px] opacity-80">points</span>
        </p>
        <div className="mt-5 flex gap-1.5" aria-hidden>
          {Array.from({ length: steps }, (_, i) => (
            <motion.span
              key={i}
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ delay: 0.25 + i * 0.04, type: "spring", stiffness: 500, damping: 24 }}
              className={cn("h-2 flex-1 rounded-full", i < Math.round(progress * steps) ? "bg-[var(--brand-accent)]" : "bg-white/20")}
            />
          ))}
        </div>
        <p className="mt-2 text-[13px] opacity-85">
          {next ? `${next.pointsCost - m.balance} more for ${next.name}` : m.rewards.length ? "You can redeem any reward" : "Rewards are coming soon"}
        </p>
      </motion.section>

      {m.expiring.points > 0 && m.expiring.next && (
        <p className="mt-3 rounded-[12px] bg-warning-soft px-4 py-2.5 text-[13px] text-warning">
          {m.expiring.points} points expire from {formatDate(m.expiring.next, m.tz)} unless you use them.
        </p>
      )}
      {!m.verified && (
        <p className="mt-3 rounded-[12px] bg-raised px-4 py-2.5 text-[13px] text-fg-2">
          Signed in on this device only. To see your points on another phone, choose &ldquo;I am a member&rdquo; there and verify {m.phone}.
        </p>
      )}

      {m.vouchers.length > 0 && (
        <section className="mt-6">
          <h2 className="text-[16px] font-medium">Ready to use</h2>
          <ul className="mt-2 flex flex-col gap-2">
            {m.vouchers.map((v) => (
              <li key={v.id} className="flex items-center justify-between gap-3 rounded-[16px] border border-dashed border-line-strong bg-surface px-4 py-3">
                <div>
                  <p className="text-[14px] font-medium">{v.name}</p>
                  <p className="text-[12px] text-fg-3">Show this code to staff · valid until {formatDate(v.expiresAt, m.tz)}</p>
                </div>
                <span className="chit">{v.code}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-6">
        <h2 className="text-[16px] font-medium">Rewards</h2>
        <p className="mt-0.5 text-[13px] text-fg-2">{m.earnRule}.</p>
        {m.rewards.length === 0 ? (
          <p className="mt-3 text-[14px] text-fg-3">No rewards are listed yet.</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2">
            {m.rewards.map((r) => {
              const can = r.pointsCost <= m.balance && !r.outOfStock;
              return (
                <li key={r.id} className="flex items-center gap-3 rounded-[16px] border border-line bg-surface px-4 py-3">
                  <Gift className="size-5 shrink-0 text-brand" strokeWidth={1.5} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-medium leading-5">{r.name}</p>
                    <p className="tnum text-[13px] text-fg-2">{r.pointsCost} points{r.outOfStock ? " · out of stock" : ""}</p>
                  </div>
                  <button
                    type="button"
                    disabled={!can}
                    onClick={() => setConfirm(r)}
                    className="h-9 shrink-0 cursor-pointer rounded-[10px] bg-brand px-3.5 text-[13px] font-medium text-brand-ink transition-opacity disabled:cursor-default disabled:bg-raised disabled:text-fg-3"
                  >
                    Redeem
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Dialog title={issued ? "Your voucher" : `Redeem ${confirm?.name ?? ""}`} open={!!confirm} onOpenChange={(o) => { if (!o) { setConfirm(null); setIssued(null); } }}>
        {issued ? (
          <div className="flex flex-col items-center gap-4 py-2 text-center">
            <motion.span initial={{ scale: 0.6, rotate: -8, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 360, damping: 18 }} className="chit chit-lg">
              {issued.code}
            </motion.span>
            <p className="text-[14px] text-fg-2">Show this code to the staff when you order {issued.name}. It also stays on your rewards page.</p>
            <button type="button" className={cn(portalButton, "cursor-pointer")} onClick={() => { setConfirm(null); setIssued(null); router.refresh(); }}>Done</button>
          </div>
        ) : (
          confirm && (
            <div className="flex flex-col gap-4">
              <p className="text-[14px] text-fg-2">
                {confirm.pointsCost} points will be used now and you get a code for the staff. Your balance will be {m.balance - confirm.pointsCost}.
              </p>
              {confirm.description && <p className="text-[14px]">{confirm.description}</p>}
              <button
                type="button"
                disabled={pending}
                className={cn(portalButton, "cursor-pointer disabled:opacity-60")}
                onClick={() => {
                  const key = crypto.randomUUID();
                  start(async () => {
                    const res = await redeem(m.slug, confirm.id, key);
                    if (res.ok) setIssued({ code: res.data.code, name: confirm.name });
                    else toast.error(res.error);
                  });
                }}
              >
                {pending ? "Redeeming…" : `Use ${confirm.pointsCost} points`}
              </button>
            </div>
          )
        )}
      </Dialog>

      {m.referralBonus > 0 && (
        <section className="mt-6 rounded-[16px] border border-line bg-surface px-4 py-4">
          <p className="text-[15px] font-medium">Bring a friend</p>
          <p className="mt-0.5 text-[13px] text-fg-2">When they join with your code and their first bill is recorded, you get {m.referralBonus} points.</p>
          <button
            type="button"
            className="mt-3 inline-flex cursor-pointer items-center gap-2"
            onClick={async () => { await navigator.clipboard.writeText(m.referralCode); toast.success("Code copied"); }}
          >
            <span className="chit">{m.referralCode}</span>
            <Copy className="size-4 text-fg-3" strokeWidth={1.5} aria-label="Copy code" />
          </button>
        </section>
      )}

      <section className="mt-6">
        <h2 className="text-[16px] font-medium">History</h2>
        {m.ledger.length === 0 ? (
          <p className="mt-2 text-[14px] text-fg-3">Your points will show here after your first recorded bill.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {m.ledger.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-[14px]">{t.reason}</p>
                  <p className="text-[12px] text-fg-3">{formatDate(t.at, m.tz)}</p>
                </div>
                <span className={cn("tnum font-mono text-[14px]", t.points > 0 ? "text-positive" : "text-fg-2")}>
                  {t.points > 0 ? `+${t.points}` : t.points}
                </span>
              </li>
            ))}
          </ul>
        )}
        {m.expiryDays && <p className="mt-2 text-[12px] text-fg-3">Points expire {m.expiryDays} days after they are earned, oldest first.</p>}
      </section>

      <section className="mt-6 flex flex-col gap-3 border-t border-line py-5">
        <label className="flex items-center justify-between gap-4 text-[14px]">
          <span>
            Offers on WhatsApp
            <span className="block text-[12px] text-fg-3">You can also reply STOP to any offer</span>
          </span>
          <Switch
            label="Offers on WhatsApp"
            checked={offers}
            onCheckedChange={async (v) => {
              setOffers(v);
              const r = await setOffersConsent(m.slug, v);
              if (!r.ok) { setOffers(!v); toast.error(r.error); }
              else toast.success(v ? "Offers turned on" : "Offers turned off");
            }}
          />
        </label>
        <button
          type="button"
          className="inline-flex cursor-pointer items-center gap-2 self-start text-[13px] text-fg-2"
          onClick={async () => { await leaveDevice(m.slug); router.refresh(); }}
        >
          <LogOut className="size-4" strokeWidth={1.5} /> Sign out on this device
        </button>
      </section>
      {m.terms && <p className="pb-4 text-[12px] leading-[18px] text-fg-3 whitespace-pre-line">{m.terms}</p>}
    </div>
  );
}
