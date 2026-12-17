import type { Metadata } from "next";
import { asc, desc, eq, ne } from "drizzle-orm";
import { requireRestaurant } from "@/server/auth/context";
import { schema, withTenant } from "@/server/db";
import { TRIGGERS } from "@/server/services/automation";
import { Badge, Card, CardHeader, PageHeader, Table, type Tone } from "@/components/ui/surface";
import { Button } from "@/components/ui/button";
import { formatDateTime, titleCase } from "@/lib/utils";
import { gate } from "../guard";
import { WorkflowDialog, WorkflowToggle } from "./client";

export const metadata: Metadata = { title: "Automations" };
const TONE: Record<string, Tone> = { scheduled: "accent", running: "warning", done: "positive", skipped: "neutral", failed: "negative" };

export default async function AutomationsPage() {
  const ctx = await requireRestaurant();
  const blocked = gate(ctx, ["automations.manage"], "automations");
  if (blocked) return blocked;
  const tz = ctx.restaurant.timezone;
  const data = await withTenant(ctx.restaurant.id, async (tx) => ({
    flows: await tx.select({ w: schema.automationWorkflows, template: schema.messageTemplates.name }).from(schema.automationWorkflows).innerJoin(schema.messageTemplates, eq(schema.messageTemplates.id, schema.automationWorkflows.templateId)).orderBy(asc(schema.automationWorkflows.createdAt)),
    templates: await tx.select({ id: schema.messageTemplates.id, name: schema.messageTemplates.name, category: schema.messageTemplates.category }).from(schema.messageTemplates).where(ne(schema.messageTemplates.category, "authentication")).orderBy(asc(schema.messageTemplates.name)),
    runs: await tx
      .select({ e: schema.automationExecutions, flow: schema.automationWorkflows.name, guest: schema.customers.name })
      .from(schema.automationExecutions)
      .innerJoin(schema.automationWorkflows, eq(schema.automationWorkflows.id, schema.automationExecutions.workflowId))
      .leftJoin(schema.customers, eq(schema.customers.id, schema.automationExecutions.customerId))
      .orderBy(desc(schema.automationExecutions.createdAt))
      .limit(50),
  }));
  const triggers = TRIGGERS as unknown as Record<string, { label: string; kind: string; configKey?: string }>;
  const describe = (w: typeof data.flows[number]["w"]) => {
    const def = triggers[w.trigger];
    const n = def?.configKey ? w.triggerConfig[def.configKey] : null;
    return `${def?.label ?? w.trigger}${n !== null && n !== undefined ? ` (${n} days)` : ""}${w.delayMinutes ? `, then wait ${w.delayMinutes >= 60 ? `${Math.round(w.delayMinutes / 60)} h` : `${w.delayMinutes} min`}` : ""}`;
  };
  return (
    <>
      <PageHeader title="Automations" description="Messages sent when something happens. Each event runs a workflow once, so retries and repeated events never send twice." actions={<WorkflowDialog triggers={triggers} templates={data.templates} />} />
      <Card>
        <ul className="divide-y divide-line">
          {data.flows.map(({ w, template }) => (
            <li key={w.id} className="flex flex-wrap items-center gap-4 px-5 py-3.5">
              <WorkflowToggle id={w.id} active={w.isActive} name={w.name} />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-medium">{w.name}</p>
                <p className="text-[12px] text-fg-3">{describe(w)} → <span className="font-mono">{template}</span></p>
              </div>
              <Badge tone={triggers[w.trigger]?.kind === "scheduled" ? "neutral" : "accent"}>{triggers[w.trigger]?.kind === "scheduled" ? "Daily check" : "On event"}</Badge>
              <WorkflowDialog
                w={{ id: w.id, name: w.name, trigger: w.trigger, templateId: w.templateId, delayMinutes: w.delayMinutes, configValue: Object.values(w.triggerConfig)[0] }}
                triggers={triggers}
                templates={data.templates}
                trigger={<Button size="sm" variant="ghost">Edit</Button>}
              />
            </li>
          ))}
        </ul>
      </Card>
      <Card className="mt-5">
        <CardHeader title="Recent runs" description="What each workflow did and why" />
        {data.runs.length === 0 ? (
          <p className="px-5 py-4 text-[13px] text-fg-3">No runs yet. Switch an automation on to start.</p>
        ) : (
          <Table>
            <thead><tr><th>When</th><th>Automation</th><th>Guest</th><th>Event</th><th>Result</th></tr></thead>
            <tbody>
              {data.runs.map(({ e, flow, guest }) => (
                <tr key={e.id}>
                  <td className="whitespace-nowrap">{formatDateTime(e.runAt, tz)}</td>
                  <td>{flow}</td>
                  <td>{guest ?? "—"}</td>
                  <td className="font-mono text-[12px] text-fg-3">{e.eventKey}</td>
                  <td><Badge tone={TONE[e.status]}>{titleCase(e.status)}</Badge>{e.result && <span className="ml-2 text-[12px] text-fg-2">{e.result}</span>}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
