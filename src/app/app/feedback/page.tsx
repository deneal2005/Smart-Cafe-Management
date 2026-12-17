import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, desc, eq, gte, ilike, inArray, lte, sql, type SQL } from "drizzle-orm";
import { MessageSquareText, Paperclip } from "lucide-react";
import { requireRestaurant } from "@/server/auth/context";
import { schema, withTenant } from "@/server/db";
import { signPrivateUrl } from "@/server/lib/storage";
import { Badge, Card, CardHeader, EmptyState, PageHeader, type Tone } from "@/components/ui/surface";
import { Input, Select } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { cn, formatDateTime, relativeTime, titleCase } from "@/lib/utils";
import { gate } from "../guard";
import { isUuid, resolveRange } from "../range";
import { NoteForm, StarRow, StatusSelect } from "./client";

export const metadata: Metadata = { title: "Feedback" };

const STATUS_TONE: Record<string, Tone> = { new: "accent", under_review: "warning", in_progress: "warning", resolved: "positive" };
const ASPECTS = ["food", "taste", "service", "staff", "cleanliness", "ambience", "waiting"] as const;

type SP = { status?: string; category?: string; rating?: string; q?: string; range?: string; id?: string };

export default async function FeedbackPage({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await requireRestaurant();
  const blocked = gate(ctx, ["feedback.view"]);
  if (blocked) return blocked;
  const sp = await searchParams;
  const tz = ctx.restaurant.timezone;
  const range = resolveRange(sp.range ?? "90d", tz);
  const where: SQL[] = [gte(schema.feedback.createdAt, range.from)];
  if (sp.status && ["new", "under_review", "in_progress", "resolved"].includes(sp.status)) where.push(eq(schema.feedback.status, sp.status as "new"));
  if (sp.status === "open") where.push(inArray(schema.feedback.status, ["new", "under_review", "in_progress"]));
  if (sp.category && ["compliment", "complaint", "suggestion", "general"].includes(sp.category)) where.push(eq(schema.feedback.category, sp.category as "complaint"));
  if (sp.rating === "low") where.push(lte(schema.feedback.overallRating, 2));
  if (sp.rating === "high") where.push(gte(schema.feedback.overallRating, 4));
  if (sp.q?.trim()) where.push(ilike(schema.feedback.comment, `%${sp.q.trim().replace(/[%_]/g, "")}%`));

  const data = await withTenant(ctx.restaurant.id, async (tx) => {
    const rows = await tx
      .select({ f: schema.feedback, table: schema.diningTables.label, branch: schema.branches.name })
      .from(schema.feedback)
      .leftJoin(schema.diningTables, eq(schema.diningTables.id, schema.feedback.tableId))
      .leftJoin(schema.branches, eq(schema.branches.id, schema.feedback.branchId))
      .where(and(...where))
      .orderBy(desc(schema.feedback.createdAt))
      .limit(200);
    const [stats] = (
      await tx.execute<Record<string, number>>(sql`
        select count(*)::int as n, round(avg(overall_rating)::numeric, 2)::float as avg,
          ${sql.join(ASPECTS.map((a) => sql`round(avg((ratings->>${a})::numeric), 1)::float as ${sql.raw(a)}`), sql`, `)},
          ${sql.join([1, 2, 3, 4, 5].map((n) => sql`count(*) filter (where overall_rating = ${n})::int as ${sql.raw(`r${n}`)}`), sql`, `)},
          count(*) filter (where category = 'complaint')::int as complaints,
          count(*) filter (where category = 'complaint' and status <> 'resolved')::int as open_complaints
        from customer_feedback where created_at >= ${range.from.toISOString()}::timestamptz`)
    ).rows;
    const selected = isUuid(sp.id) ? rows.find((r) => r.f.id === sp.id) ?? null : null;
    const detail = selected
      ? {
          notes: await tx
            .select({ n: schema.feedbackNotes, author: schema.users.name })
            .from(schema.feedbackNotes)
            .leftJoin(schema.users, eq(schema.users.id, schema.feedbackNotes.authorUserId))
            .where(eq(schema.feedbackNotes.feedbackId, selected.f.id))
            .orderBy(asc(schema.feedbackNotes.createdAt)),
          files: await tx.select().from(schema.feedbackAttachments).where(eq(schema.feedbackAttachments.feedbackId, selected.f.id)),
        }
      : null;
    return { rows, stats, selected, detail };
  });

  const s = data.stats;
  const q = (patch: Partial<SP>) => {
    const next = new URLSearchParams(Object.entries({ ...sp, ...patch }).filter(([, v]) => v) as [string, string][]);
    return `/app/feedback?${next.toString()}`;
  };
  const maxBar = Math.max(1, ...[1, 2, 3, 4, 5].map((n) => s[`r${n}`] ?? 0));

  return (
    <>
      <PageHeader title="Feedback" description="Private feedback from the portal. It is kept separate from public Google reviews, and nothing here is published." />
      <div className="mb-5 grid gap-4 lg:grid-cols-[1fr_1.4fr]">
        <Card>
          <div className="flex items-center gap-6 px-5 py-4">
            <div>
              <p className="text-[13px] text-fg-2">Average rating</p>
              <p className="tnum mt-1 text-[32px] font-medium leading-9">{s.n ? s.avg : "–"}</p>
              <p className="text-[12px] text-fg-3">{s.n} responses · last {range.days} days</p>
            </div>
            <ul className="flex-1 space-y-1" aria-label="Rating distribution">
              {[5, 4, 3, 2, 1].map((n) => (
                <li key={n} className="flex items-center gap-2 text-[12px]">
                  <span className="w-3 font-mono text-fg-3">{n}</span>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-raised">
                    <span className={cn("block h-full rounded-full", n <= 2 ? "bg-negative" : "bg-fg-3")} style={{ width: `${((s[`r${n}`] ?? 0) / maxBar) * 100}%` }} />
                  </span>
                  <span className="tnum w-6 text-right font-mono text-fg-3">{s[`r${n}`] ?? 0}</span>
                </li>
              ))}
            </ul>
          </div>
        </Card>
        <Card>
          <div className="px-5 py-4">
            <p className="text-[13px] text-fg-2">By aspect <span className="text-fg-3">(only where guests rated it)</span></p>
            <ul className="mt-2 grid grid-cols-4 gap-x-4 gap-y-2 sm:grid-cols-7">
              {ASPECTS.map((a) => (
                <li key={a}>
                  <p className="text-[12px] text-fg-3">{titleCase(a)}</p>
                  <p className={cn("tnum text-[18px] font-medium", s[a] !== null && s[a] < 3 && "text-negative")}>{s[a] ?? "–"}</p>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[12px] text-fg-3">{s.complaints} complaints, {s.open_complaints} still open</p>
          </div>
        </Card>
      </div>

      <form className="mb-4 flex flex-wrap items-center gap-2" action="/app/feedback">
        <Input name="q" defaultValue={sp.q} placeholder="Search comments" aria-label="Search comments" className="h-8 w-[220px] text-[13px]" />
        <Select name="status" defaultValue={sp.status ?? ""} aria-label="Status" className="h-8 w-[150px] text-[13px]">
          <option value="">Any status</option><option value="open">Open</option><option value="new">New</option><option value="under_review">Under review</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option>
        </Select>
        <Select name="category" defaultValue={sp.category ?? ""} aria-label="Category" className="h-8 w-[150px] text-[13px]">
          <option value="">Any type</option><option value="complaint">Complaints</option><option value="compliment">Compliments</option><option value="suggestion">Suggestions</option><option value="general">Other</option>
        </Select>
        <Select name="rating" defaultValue={sp.rating ?? ""} aria-label="Rating" className="h-8 w-[130px] text-[13px]">
          <option value="">Any rating</option><option value="low">1–2 stars</option><option value="high">4–5 stars</option>
        </Select>
        <Select name="range" defaultValue={range.key} aria-label="Period" className="h-8 w-[120px] text-[13px]">
          <option value="7d">7 days</option><option value="30d">30 days</option><option value="90d">90 days</option>
        </Select>
        <Button size="sm" type="submit">Apply</Button>
        {(sp.q || sp.status || sp.category || sp.rating) && <Link href="/app/feedback" className="text-[13px] text-fg-2 hover:underline">Clear</Link>}
      </form>

      <div className={cn("grid gap-4", data.selected && "xl:grid-cols-[1fr_440px]")}>
        <Card>
          {data.rows.length === 0 ? (
            <EmptyState icon={<MessageSquareText />} title="No feedback matches">Feedback arrives from the portal&apos;s feedback page and table QR codes.</EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {data.rows.map(({ f, table, branch }) => (
                <li key={f.id}>
                  <Link href={q({ id: f.id })} scroll={false} className={cn("flex gap-4 px-5 py-3 transition-colors hover:bg-bg", data.selected?.f.id === f.id && "bg-accent-soft/50")}>
                    <div className="w-[92px] shrink-0 pt-0.5"><StarRow value={f.overallRating} /></div>
                    <div className="min-w-0 flex-1">
                      <p className={cn("line-clamp-2 text-[14px]", !f.comment && "text-fg-3")}>{f.comment ?? "No comment"}</p>
                      <p className="mt-1 text-[12px] text-fg-3">
                        {f.isAnonymous ? "Anonymous" : f.contactName ?? "Guest"} · {table ? `Table ${table}` : "No table"}{branch ? ` · ${branch}` : ""} · {relativeTime(f.createdAt)}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <Badge tone={STATUS_TONE[f.status]}>{titleCase(f.status)}</Badge>
                      {f.category !== "general" && <span className={cn("text-[12px]", f.category === "complaint" ? "text-negative" : "text-fg-3")}>{titleCase(f.category)}</span>}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {data.selected && data.detail && (
          <Card className="self-start xl:sticky xl:top-6">
            <CardHeader
              title={<span className="flex items-center gap-2"><StarRow value={data.selected.f.overallRating} />{titleCase(data.selected.f.category)}</span>}
              description={formatDateTime(data.selected.f.createdAt, tz)}
              action={ctx.can("feedback.manage") ? <StatusSelect id={data.selected.f.id} status={data.selected.f.status} /> : <Badge tone={STATUS_TONE[data.selected.f.status]}>{titleCase(data.selected.f.status)}</Badge>}
            />
            <div className="flex flex-col gap-4 px-5 py-4">
              <p className="whitespace-pre-line text-[14px] leading-6">{data.selected.f.comment ?? <span className="text-fg-3">No comment</span>}</p>
              {Object.keys(data.selected.f.ratings).length > 0 && (
                <dl className="grid grid-cols-3 gap-2 text-[12px]">
                  {Object.entries(data.selected.f.ratings).map(([k, v]) => (
                    <div key={k} className="rounded-[8px] bg-raised px-2.5 py-1.5"><dt className="text-fg-3">{titleCase(k)}</dt><dd className="tnum font-medium">{v} / 5</dd></div>
                  ))}
                </dl>
              )}
              {data.detail.files.length > 0 && (
                <div className="flex gap-2">
                  {data.detail.files.map((a) => (
                    <a key={a.id} href={signPrivateUrl(a.fileId)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-[8px] border border-line px-2.5 py-1.5 text-[13px]">
                      <Paperclip className="size-3.5" strokeWidth={1.5} />Photo
                    </a>
                  ))}
                </div>
              )}
              <p className="text-[13px] text-fg-2">
                {data.selected.f.isAnonymous ? "Sent anonymously." : `From ${data.selected.f.contactName ?? "a guest"}${data.selected.f.contactPhone ? ` · ${data.selected.f.contactPhone}` : ""}`}
              </p>
              {data.detail.notes.length > 0 && (
                <ol className="flex flex-col gap-2 border-t border-line pt-4">
                  {data.detail.notes.map(({ n, author }) => (
                    <li key={n.id} className={cn("rounded-[10px] px-3 py-2 text-[13px]", n.kind === "response" ? "bg-accent-soft" : "bg-raised")}>
                      <p className="whitespace-pre-line">{n.body}</p>
                      <p className="mt-1 text-[11px] text-fg-3">{n.kind === "response" ? (n.messageLogId ? "Reply sent on WhatsApp" : "Reply recorded, not delivered") : "Internal note"} · {author ?? "Staff"} · {relativeTime(n.createdAt)}</p>
                    </li>
                  ))}
                </ol>
              )}
              {ctx.can("feedback.manage") && <NoteForm id={data.selected.f.id} canReply={!!data.selected.f.contactPhone} />}
            </div>
          </Card>
        )}
      </div>
    </>
  );
}
