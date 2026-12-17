# Architecture

## Stack

| Layer | Choice | Why |
| --- | --- | --- |
| App | Next.js 16 (App Router, Turbopack), React 19, TypeScript | One deployable for portal, dashboard, platform console and API routes |
| Data | PostgreSQL 16, Drizzle ORM, SQL migrations | Relational integrity, row-level security, exclusion constraints, transactions |
| Validation | Zod 4 | Every server action and route validates input at the trust boundary |
| UI | Tailwind CSS 4, Radix primitives, Motion, lucide icons | Accessible primitives, one token system, reduced-motion aware |
| Messaging | WhatsApp Business Platform (Cloud API) | Official API only |
| QR | `qrcode` | PNG and SVG generated server-side |

**Cache Components is off** (`next.config.ts`). Every screen renders per-request data that depends on a session cookie or a portal code, so the dynamic-by-default model is the honest fit. Server-side `use cache` is not used anywhere; after a mutation, actions call `revalidatePath("/", "layout")` so client router caches refresh.

## Three applications, one backend

```
/                  marketing page
/signup /login     restaurant accounts
/t/{code}          QR and NFC entry → resolves restaurant + table → /r/{slug}
/r/{slug}/…        customer portal (mobile-first, restaurant branding)
/app/…             restaurant dashboard (permission-aware navigation)
/admin/…           platform console (platform roles only)
/api/…             QR downloads, private files, webhooks, cron, health, data export
```

QR codes and NFC tags hold the same short link `/t/{code}`; NFC adds `?via=nfc` so the two can be counted separately. Codes are 10 characters from a 31-symbol alphabet (≈2^49), carry no database id, survive slug and menu changes, and can be replaced (the old code stops working) or deactivated.

## Multi-tenancy and isolation

Isolation is enforced by PostgreSQL, not only by application code.

1. **Two roles.** Migrations run as `regulars_owner`. The app connects as `regulars_app`, which owns nothing and does not have `BYPASSRLS`, so every query it makes is filtered by policy.
2. **Request context.** Each request opens a transaction and sets `app.restaurant_id` (and `app.user_id`) with `set_config(..., true)`, which lasts only for that transaction (`src/server/db/index.ts`: `withTenant`, `withUser`, `withPlatform`). Pooled connections cannot leak context.
3. **Policies.** Every tenant table has `USING / WITH CHECK (restaurant_id = app_restaurant_id())`. A query without context sees nothing; writing a row for another restaurant fails. Commercial tables (subscriptions, invoices, support tickets, usage) also allow platform scope. **Guest-data tables have no platform policy**, so platform operators cannot read customer records even by bug.
4. **Narrow resolvers.** Public entry points need to find a tenant before they have one. `SECURITY DEFINER` functions return the minimum: `portal_resolve_slug`, `portal_resolve_link`, `integration_resolve` (webhook key → tenant), `public_file` (public images only), `job_restaurant_ids`, and aggregate-only `platform_restaurant_metrics` / `platform_integration_health`. Execute rights are revoked from `PUBLIC`.
5. **Foreign references.** Where a client sends an id that should belong to the tenant (category, file, branch, table), the action first selects it under RLS; ids from other tenants are invisible and are rejected.

Tested in `tests/db.test.ts` ("tenant isolation").

## Request pipeline for dashboard mutations

`tenantAction` (`src/server/action.ts`): session → active restaurant membership → role permission (with per-member grants/revokes) → plan feature → account not suspended → Zod validation → one RLS-scoped transaction → audit where relevant → revalidate. Errors become user-facing messages (`DomainError`) or a generic "nothing was saved" with the detail logged as JSON.

Server Actions get Next.js origin checking (CSRF); session cookies are `HttpOnly`, `SameSite=Lax`, `Secure` and `__Host-` prefixed in production. Sessions are random 32-byte tokens stored as SHA-256 hashes and can be revoked. Passwords use scrypt (N=2^15).

Platform actions use `platformAction` (`src/server/platform.ts`) with role areas (`super_admin`, `support_admin`, `billing_admin`) and write to the append-only `platform_audit_logs`.

## Domain rules that matter

**Loyalty** (`services/loyalty.ts`). Points only move through `postTransaction`, which locks the account row, refuses negative balances and is idempotent on `idempotency_key` (bill earn: `bill:{id}:earn`; redemption: client request key). The ledger is append-only by trigger. Every earn row stores the rule snapshot, and rule edits bump a version, so history is never recalculated. Points are earned only from a `bills` row (staff entry today; POS or payment adapters later), unique per `(restaurant, source, bill number)`. Refunds post a linked reversal (unique per original) and reverse at most the current balance, recording any shortfall. Expiry is FIFO and computed from the ledger.

**Reservations** (`services/reservations.ts`). Slots come from branch hours, closures, notice and advance windows, seating length and buffer, and table capacities. A booking allocates the smallest fitting table by inserting a hold into `reservation_tables`; an exclusion constraint (`EXCLUDE USING gist (table_id WITH =, tstzrange(hold) WITH &&) WHERE active`) makes overlapping holds impossible, so concurrent requests cannot double-book (tested with three parallel bookings for one table). Pending bookings hold their table; cancellations and no-shows release it. Status moves only forward.

**Messaging** (`services/messaging.ts`). Every outbound message is a row in `message_logs` with a `reason` and a `dedupe_key`. Before queuing: guest reachable, consent for the purpose (offers vs updates are separate), WhatsApp connected, template approved by Meta, monthly marketing allowance. Failures to pass a gate are logged as `skipped` with the reason. The worker claims rows with `FOR UPDATE SKIP LOCKED`, retries transient errors with backoff (1, 5, 30, 120 min) and fails permanent ones.

**Automations** (`services/automation.ts`). Domain events schedule executions with a unique `(workflow, event_key)`, so repeated events and webhook retries cannot send twice. Daily scans handle birthdays, inactivity (keyed on the last visit) and expiring points.

**Visits.** A verified visit is a recorded bill or a completed reservation, counted at most once per guest per local day.

## Background work

`src/server/jobs.ts` runs tenant by tenant inside each tenant's RLS scope: due automations, due campaigns, message delivery, and daily (birthday bonuses, timed triggers, points expiry). Run `npm run worker` (loops every minute) or call `POST /api/cron` with `Authorization: Bearer $CRON_SECRET` from a scheduler (`?daily=1` once a day).

## Design system

Graphite neutrals with a faint warm cast and one basil-green accent; Schibsted Grotesk for interface text and IBM Plex Mono for figures and codes. The signature element is the *chit*, a notched ticket stub (like an order ticket on the kitchen pass) used for table numbers, booking references and voucher codes. The customer portal takes each restaurant's brand colour and picks readable text colour by contrast automatically; restaurants can choose a sans or serif headline style. Motion is short and purposeful (page entrance, sliding active indicators, sheets, number tweens) and respects `prefers-reduced-motion`.
