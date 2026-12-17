import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

const name = process.env.PLATFORM_NAME ?? "Regulars";

/**
 * Placeholder legal text describing how the software works. It is not legal advice: the operator
 * must replace it with terms reviewed by counsel (see docs/DEPLOYMENT.md).
 */
const DOCS: Record<string, { title: string; body: [string, string][] }> = {
  privacy: {
    title: "Privacy policy",
    body: [
      ["Who controls guest data", `Each restaurant controls the data of its own guests. ${name} processes it on the restaurant's behalf and does not use it for anything else.`],
      ["What is collected", "Restaurant staff accounts (name, email). For guests: what they enter in a restaurant's portal, bills staff record, bookings, feedback and messages."],
      ["Isolation", "Every restaurant's records are separated at the database level. Platform operators can see account and billing details but not guest records."],
      ["Consent", "Messages are sent only to guests who opted in, and consent for updates is kept separate from consent for offers. Every change is recorded."],
      ["Your rights", "Guests can ask the restaurant to export, correct or erase their information. Restaurants can do this from the guest's profile."],
      ["Retention", "Data is kept while the restaurant's account exists, including after a plan ends, until the restaurant asks for deletion."],
    ],
  },
  terms: {
    title: "Terms of service",
    body: [
      ["The service", `${name} provides software for restaurants: a table portal, loyalty, reservations, guest records and messaging.`],
      ["Your responsibilities", "Keep menu, price and allergen information accurate. Only message guests who agreed to it and follow WhatsApp's policies."],
      ["Reviews", "Invite honest reviews only. Do not offer rewards for positive reviews or filter who is asked."],
      ["Plans", "Trials and paid plans unlock features. If a plan ends, paid features pause and your data is kept."],
      ["Third parties", "Integrations such as WhatsApp run under the provider's own terms and approval."],
    ],
  },
};

export async function generateMetadata({ params }: { params: Promise<{ doc: string }> }): Promise<Metadata> {
  return { title: DOCS[(await params).doc]?.title ?? "Not found" };
}

export default async function LegalPage({ params }: { params: Promise<{ doc: string }> }) {
  const doc = DOCS[(await params).doc];
  if (!doc) notFound();
  return (
    <main className="mx-auto max-w-[680px] px-6 py-16">
      <Link href="/" className="text-[15px] font-medium">{name}</Link>
      <h1 className="mt-10 text-[32px] font-medium tracking-[-0.015em]">{doc.title}</h1>
      <p className="mt-2 rounded-[10px] bg-warning-soft px-3 py-2 text-[13px] text-warning">Draft text describing how the product works. The operator must replace it with terms reviewed by a lawyer before launch.</p>
      {doc.body.map(([h, p]) => (
        <section key={h} className="mt-8">
          <h2 className="text-[17px] font-medium">{h}</h2>
          <p className="mt-2 text-[15px] leading-6 text-fg-2">{p}</p>
        </section>
      ))}
    </main>
  );
}
