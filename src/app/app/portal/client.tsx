"use client";

import { useState } from "react";
import { BookOpen, CalendarDays, Gift, MessageSquareHeart } from "lucide-react";
import { ImageUpload } from "@/components/image-upload";
import { ActionForm, Field, Input, Select, SubmitButton, Switch, Textarea } from "@/components/ui/form";
import { cn, inkFor } from "@/lib/utils";
import { saveBranding, saveFeatures, saveLinks, saveWifi } from "./actions";

type Settings = {
  brandColor: string;
  accentColor: string;
  fontStyle: "sans" | "serif";
  welcomeTitle: string;
  welcomeMessage: string;
  logoFileId: string | null;
  coverFileId: string | null;
};

const SWATCHES = ["#1e6b52", "#2c4a3e", "#7b2d26", "#26384f", "#5a3e8a", "#8a5a1f", "#1f1f1d", "#b4412f"];

function Preview({ s, name, logo, cover }: { s: Settings; name: string; logo: string | null; cover: string | null }) {
  const ink = inkFor(s.brandColor);
  const font = s.fontStyle === "serif" ? "var(--font-serif)" : "var(--font-sans)";
  return (
    <div className="mx-auto w-[280px] overflow-hidden rounded-[34px] border-[6px] border-[#1b1b19] bg-bg shadow-float" aria-label="Portal preview">
      <div className="relative h-[120px]" style={{ background: s.brandColor }}>
        {cover && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cover} alt="" className="absolute inset-0 size-full object-cover" />
        )}
      </div>
      <div className="-mt-8 px-4">
        <div className="flex items-end justify-between">
          <div className="grid size-14 place-items-center overflow-hidden rounded-[14px] border-[3px] border-bg bg-surface">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt="" className="size-full object-cover" />
            ) : (
              <span className="text-[20px] font-medium" style={{ color: s.brandColor, fontFamily: font }}>{name.slice(0, 1)}</span>
            )}
          </div>
          <span className="chit mb-1">Table 4</span>
        </div>
        <p className="mt-3 text-[19px] leading-6" style={{ fontFamily: font, fontWeight: 500 }}>
          {s.welcomeTitle && s.welcomeTitle !== "Welcome" ? s.welcomeTitle : `Welcome to ${name}`}
        </p>
        {s.welcomeMessage && <p className="mt-1 line-clamp-2 text-[12px] leading-4 text-fg-2">{s.welcomeMessage}</p>}
        <div className="mt-3 grid grid-cols-2 gap-2 pb-5">
          <div className="col-span-2 flex items-center gap-2 rounded-[12px] px-3 py-3 text-[12px] font-medium" style={{ background: s.brandColor, color: ink }}>
            <BookOpen className="size-4" strokeWidth={1.5} />Menu
          </div>
          {[Gift, CalendarDays, MessageSquareHeart].map((I, i) => (
            <div key={i} className={cn("rounded-[12px] border border-line bg-surface px-3 py-3", i === 2 && "col-span-2")}>
              <I className="size-4" style={{ color: s.brandColor }} strokeWidth={1.5} />
              <span className="mt-2 block h-1.5 w-16 rounded-full bg-raised" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function BrandingForm({ initial, name }: { initial: Settings; name: string }) {
  const [s, setS] = useState(initial);
  const [logo, setLogo] = useState(initial.logoFileId ? `/media/${initial.logoFileId}` : null);
  const [cover, setCover] = useState(initial.coverFileId ? `/media/${initial.coverFileId}` : null);
  const set = (k: keyof Settings) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setS({ ...s, [k]: e.target.value });
  // Called as a function (not a component) so inputs keep focus across re-renders.
  const colorField = (k: "brandColor" | "accentColor", label: string) => (
    <Field name={k} label={label}>
      {(p) => (
        <div className="flex flex-wrap items-center gap-2">
          <input type="color" aria-label={`${label} picker`} value={s[k]} onChange={set(k)} className="size-9 cursor-pointer rounded-[8px] border border-line-strong bg-surface p-1" />
          <Input {...p} name={k} value={s[k]} onChange={set(k)} className="w-[110px] font-mono text-[13px]" />
          {k === "brandColor" && (
            <div className="flex gap-1">
              {SWATCHES.map((c) => (
                <button key={c} type="button" aria-label={`Use ${c}`} onClick={() => setS({ ...s, brandColor: c })} className={cn("size-6 cursor-pointer rounded-full ring-offset-2 transition-shadow", s.brandColor === c && "ring-2 ring-fg")} style={{ background: c }} />
              ))}
            </div>
          )}
        </div>
      )}
    </Field>
  );
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
      <ActionForm action={saveBranding} success="Portal branding saved" className="flex flex-col gap-5">
        <div className="grid gap-4 sm:grid-cols-[140px_1fr]">
          <ImageUpload name="logoFileId" purpose="logo" label="Logo" initialId={initial.logoFileId} onChange={setLogo} />
          <ImageUpload name="coverFileId" purpose="cover" label="Cover photo" aspect="aspect-[16/9]" initialId={initial.coverFileId} onChange={setCover} />
        </div>
        {colorField("brandColor", "Brand colour")}
        {colorField("accentColor", "Highlight colour")}
        <Field name="fontStyle" label="Headline style">
          {(p) => (
            <Select {...p} name="fontStyle" value={s.fontStyle} onChange={set("fontStyle")} className="max-w-[260px]">
              <option value="sans">Clean sans-serif</option>
              <option value="serif">Classic serif</option>
            </Select>
          )}
        </Field>
        <Field name="welcomeTitle" label="Welcome headline" hint={`Leave as “Welcome” to show “Welcome to ${name}”`}>
          {(p) => <Input {...p} name="welcomeTitle" value={s.welcomeTitle} onChange={set("welcomeTitle")} maxLength={80} />}
        </Field>
        <Field name="welcomeMessage" label="Welcome message" optional>
          {(p) => <Textarea {...p} name="welcomeMessage" value={s.welcomeMessage} onChange={set("welcomeMessage")} rows={3} maxLength={300} placeholder="Filter coffee roasted in-house since 1998." />}
        </Field>
        <SubmitButton className="self-start">Save branding</SubmitButton>
      </ActionForm>
      <div className="lg:sticky lg:top-8 lg:self-start">
        <Preview s={s} name={name} logo={logo} cover={cover} />
        <p className="mt-3 text-center text-[12px] text-fg-3">Text colour on your brand colour is chosen for contrast automatically.</p>
      </div>
    </div>
  );
}

const FEATURES = [
  ["menu", "Menu"],
  ["loyalty", "Rewards"],
  ["offers", "Offers"],
  ["reservations", "Table booking"],
  ["feedback", "Private feedback"],
  ["review", "Google review button"],
  ["wifi", "Wi-Fi details"],
] as const;

export function FeaturesForm({ initial }: { initial: Record<string, boolean> }) {
  return (
    <ActionForm action={saveFeatures} success="Portal sections saved" className="flex flex-col">
      <ul className="divide-y divide-line">
        {FEATURES.map(([k, label]) => (
          <li key={k} className="flex items-center justify-between py-2.5">
            <span className="text-[14px]">{label}</span>
            <Switch name={k} defaultChecked={initial[k] ?? true} label={label} />
          </li>
        ))}
      </ul>
      <SubmitButton className="mt-4 self-start">Save sections</SubmitButton>
    </ActionForm>
  );
}

export function WifiForm({ initial }: { initial: { wifiSsid: string | null; wifiPassword: string | null; wifiSecurity: string; wifiNotes: string | null } }) {
  return (
    <ActionForm action={saveWifi} success="Wi-Fi details saved" className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="wifiSsid" label="Network name">{(p) => <Input {...p} name="wifiSsid" defaultValue={initial.wifiSsid ?? ""} />}</Field>
        <Field name="wifiPassword" label="Password">{(p) => <Input {...p} name="wifiPassword" defaultValue={initial.wifiPassword ?? ""} autoComplete="off" />}</Field>
      </div>
      <Field name="wifiSecurity" label="Security">
        {(p) => (
          <Select {...p} name="wifiSecurity" defaultValue={initial.wifiSecurity} className="max-w-[260px]">
            <option value="WPA">WPA / WPA2 / WPA3</option>
            <option value="WEP">WEP</option>
            <option value="nopass">Open network, no password</option>
          </Select>
        )}
      </Field>
      <Field name="wifiNotes" label="Note for guests" optional>{(p) => <Input {...p} name="wifiNotes" defaultValue={initial.wifiNotes ?? ""} placeholder="Ask staff for the 5 GHz network" />}</Field>
      <p className="text-[12px] text-fg-3">Guests see the password with a copy button. Phones do not allow a web page to join Wi-Fi automatically.</p>
      <SubmitButton className="self-start">Save Wi-Fi</SubmitButton>
    </ActionForm>
  );
}

export function LinksForm({ initial }: { initial: { googleReviewUrl: string | null; social: Record<string, unknown>; privacyContact: string | null } }) {
  const v = (k: string) => (typeof initial.social[k] === "string" ? (initial.social[k] as string) : "");
  return (
    <ActionForm action={saveLinks} success="Links saved" className="flex flex-col gap-4">
      <Field
        name="googleReviewUrl"
        label="Google review link"
        hint="In Google Business Profile choose “Ask for reviews” and paste the link. Guests are invited to leave an honest review, never rewarded for a rating."
      >
        {(p) => <Input {...p} name="googleReviewUrl" type="url" defaultValue={initial.googleReviewUrl ?? ""} placeholder="https://g.page/r/…/review" />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        {(["instagram", "facebook", "youtube", "whatsapp", "website"] as const).map((k) => (
          <Field key={k} name={k} label={k === "whatsapp" ? "WhatsApp chat link" : k[0].toUpperCase() + k.slice(1)} optional>
            {(p) => <Input {...p} name={k} type="url" defaultValue={v(k)} placeholder={k === "whatsapp" ? "https://wa.me/91…" : "https://"} />}
          </Field>
        ))}
      </div>
      <Field name="privacyContact" label="Privacy contact" optional hint="Shown on the portal privacy page for data requests">
        {(p) => <Input {...p} name="privacyContact" defaultValue={initial.privacyContact ?? ""} placeholder="privacy@yourcafe.in" />}
      </Field>
      <SubmitButton className="self-start">Save links</SubmitButton>
    </ActionForm>
  );
}
