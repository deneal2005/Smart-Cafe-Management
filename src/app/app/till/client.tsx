"use client";

import { useState, useTransition } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Gift, Search, Ticket, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { CountUp } from "@/components/count-up";
import { Button } from "@/components/ui/button";
import { ActionForm, Checkbox, Field, Input, Select, SubmitButton } from "@/components/ui/form";
import { Card, CardHeader, Chit } from "@/components/ui/surface";
import { formatDate } from "@/lib/utils";
import { addGuest, enrolGuest, findGuest, recordBillAction, useVoucherAction, type GuestSummary } from "./actions";

export function Till({ branches, defaultBranchId, tz, earnHint }: { branches: { id: string; name: string }[]; defaultBranchId: string; tz: string; earnHint: string }) {
  const [phone, setPhone] = useState("");
  const [guest, setGuest] = useState<GuestSummary | null>(null);
  const [notFound, setNotFound] = useState<string | null>(null);
  const [branchId, setBranchId] = useState(defaultBranchId);
  const [earned, setEarned] = useState<number | null>(null);
  const [pending, start] = useTransition();

  const lookup = () =>
    start(async () => {
      setEarned(null);
      const r = await findGuest({ phone });
      if (!r.ok) return void toast.error(r.error);
      if (r.data.found) {
        setGuest(r.data.guest);
        setNotFound(null);
      } else {
        setGuest(null);
        setNotFound(r.data.phone);
      }
    });

  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
      <div className="flex flex-col gap-5">
        <Card>
          <div className="flex flex-col gap-4 px-5 py-5">
            <form onSubmit={(e) => { e.preventDefault(); lookup(); }} className="flex flex-wrap items-end gap-3">
              <label className="flex min-w-[220px] flex-1 flex-col gap-1.5 text-[13px] font-medium">
                Guest mobile number
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" autoFocus className="h-11 text-[16px]" placeholder="98765 43210" />
              </label>
              {branches.length > 1 && (
                <label className="flex flex-col gap-1.5 text-[13px] font-medium">
                  Branch
                  <Select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="h-11 w-[180px]">
                    {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </Select>
                </label>
              )}
              <Button type="submit" variant="primary" size="lg" loading={pending}><Search className="size-4" strokeWidth={1.5} />Find guest</Button>
            </form>
          </div>
        </Card>

        <AnimatePresence mode="wait">
          {guest && (
            <motion.div key={guest.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}>
              <Card>
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line px-5 py-4">
                  <div>
                    <p className="text-[18px] font-medium">{guest.name ?? "Guest"}</p>
                    <p className="font-mono text-[13px] text-fg-2">{guest.phone} · {guest.visits} verified {guest.visits === 1 ? "visit" : "visits"}</p>
                  </div>
                  {guest.member ? (
                    <div className="text-right">
                      <p className="text-[12px] text-fg-3">Points</p>
                      <CountUp value={guest.balance} className="tnum text-[28px] font-medium leading-8" />
                    </div>
                  ) : (
                    <Button
                      onClick={() => start(async () => { const r = await enrolGuest({ customerId: guest.id }); if (r.ok) { setGuest(r.data); toast.success("Joined rewards"); } else toast.error(r.error); })}
                      loading={pending}
                    >
                      <Gift className="size-4" strokeWidth={1.5} />Join rewards
                    </Button>
                  )}
                </div>
                <div className="px-5 py-5">
                  <ActionForm
                    action={recordBillAction}
                    extra={{ customerId: guest.id, branchId }}
                    resetOnSuccess
                    onSuccess={(d) => {
                      const r = d as { pointsEarned: number; guest: GuestSummary };
                      setGuest(r.guest);
                      setEarned(r.pointsEarned);
                      toast.success(r.pointsEarned > 0 ? `Bill recorded: +${r.pointsEarned} points` : "Bill recorded as a visit");
                    }}
                    className="flex flex-wrap items-end gap-3"
                  >
                    <Field name="billNumber" label="Bill number" className="w-[180px]">{(p) => <Input {...p} name="billNumber" className="font-mono uppercase" required />}</Field>
                    <Field name="amount" label="Bill total (₹)" className="w-[160px]">{(p) => <Input {...p} name="amount" inputMode="decimal" className="tnum" required />}</Field>
                    <SubmitButton size="md">Record bill</SubmitButton>
                  </ActionForm>
                  <p className="mt-2 text-[12px] text-fg-3">{earnHint} Each bill number counts once; duplicates are refused.</p>
                  <AnimatePresence>
                    {earned !== null && earned > 0 && (
                      <motion.p initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="mt-3 inline-flex items-center gap-2 rounded-[8px] bg-positive-soft px-3 py-1.5 text-[14px] text-positive">
                        +{earned} points added
                      </motion.p>
                    )}
                  </AnimatePresence>
                </div>
                {guest.vouchers.length > 0 && (
                  <div className="border-t border-line px-5 py-4">
                    <p className="text-[13px] font-medium">Vouchers ready to use</p>
                    <ul className="mt-2 flex flex-col gap-1.5">
                      {guest.vouchers.map((v) => (
                        <li key={v.code} className="flex items-center gap-3 text-[14px]">
                          <Chit>{v.code}</Chit>{v.name}<span className="text-[12px] text-fg-3">until {formatDate(v.expiresAt, tz)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </Card>
            </motion.div>
          )}
          {notFound && (
            <motion.div key="new" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <Card>
                <CardHeader title="New guest" description={`${notFound} is not on file yet. Add them to record this bill.`} />
                <ActionForm action={addGuest} extra={{ phone: notFound }} onSuccess={(d) => { setGuest(d as GuestSummary); setNotFound(null); toast.success("Guest added to rewards"); }} className="flex flex-col gap-4 px-5 py-5">
                  <Field name="name" label="Guest name">{(p) => <Input {...p} name="name" required className="max-w-[320px]" />}</Field>
                  <div className="flex flex-col gap-2 rounded-[10px] bg-raised p-3">
                    <p className="text-[12px] text-fg-3">Only tick these if the guest said yes just now.</p>
                    <Checkbox name="updates" label="Guest agreed to booking and rewards updates on WhatsApp" />
                    <Checkbox name="offers" label="Guest agreed to offers on WhatsApp" />
                  </div>
                  <SubmitButton className="self-start"><UserPlus className="size-4" strokeWidth={1.5} />Add and join rewards</SubmitButton>
                </ActionForm>
              </Card>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <Card className="self-start">
        <CardHeader title="Redeem a voucher" description="Guests show an 8-character code from their rewards page." />
        <ActionForm action={useVoucherAction} extra={{ branchId }} resetOnSuccess onSuccess={(d) => { const r = d as { reward: string; customer: string }; toast.success(`${r.reward} redeemed for ${r.customer}`); }} className="flex items-end gap-3 px-5 py-5">
          <Field name="code" label="Voucher code" className="flex-1">{(p) => <Input {...p} name="code" className="font-mono uppercase tracking-[0.1em]" maxLength={12} required />}</Field>
          <SubmitButton><Ticket className="size-4" strokeWidth={1.5} />Use</SubmitButton>
        </ActionForm>
      </Card>
    </div>
  );
}
