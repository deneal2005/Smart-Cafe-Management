import type { Metadata } from "next";
import Link from "next/link";
import { loadPortal } from "@/server/portal";

export const metadata: Metadata = { title: "Privacy" };

export default async function PortalPrivacy({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { restaurant, settings } = (await loadPortal(slug))!;
  const contact = settings?.privacyContact || restaurant.email || restaurant.phone;
  return (
    <article className="px-5 pb-8 pt-8 text-[15px] leading-6 text-fg-2 [&_h2]:mt-6 [&_h2]:text-[16px] [&_h2]:font-medium [&_h2]:text-fg">
      <h1 className="text-[26px] leading-[1.15] text-fg" style={{ fontFamily: "var(--display)", fontWeight: 500 }}>How {restaurant.name} uses your information</h1>
      <h2>Without joining</h2>
      <p>Browsing the menu stores a random device id in a cookie so we can count visits. It is not linked to your name or number.</p>
      <h2>If you join the rewards programme</h2>
      <p>We keep your name, mobile number and, if you share it, your birthday month and day. Staff use the number to add points to your bills. We record each points change so you can see your history.</p>
      <h2>Messages</h2>
      <p>We only message you on WhatsApp if you ticked the box for it. Booking and rewards updates and offers are separate choices. You can turn offers off on the rewards page or reply STOP at any time.</p>
      <h2>Feedback</h2>
      <p>Feedback is private and goes to the restaurant team. If you send it anonymously, no name or number is attached.</p>
      <h2>Your choices</h2>
      <p>You can ask to see, correct or delete your information{contact ? ` by contacting ${contact}` : " by asking the staff"}. When deleted, your name and number are removed; anonymous totals such as points issued stay in the accounts.</p>
      <p className="mt-6 text-[13px] text-fg-3">{restaurant.name} is responsible for this information. The platform that runs this page processes it on their behalf.</p>
      <Link href={`/r/${slug}`} className="mt-6 inline-block text-[14px] text-fg underline underline-offset-4">Back</Link>
    </article>
  );
}
