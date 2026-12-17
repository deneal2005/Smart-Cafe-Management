# Database

Source of truth: `src/server/db/schema.ts` (tables, columns, indexes, checks) and `drizzle/*.sql` (migrations, including `0001_security.sql` for roles, policies, triggers, the exclusion constraint and resolver functions). Money is stored in minor units (paise) as `bigint`. Times are `timestamptz`; restaurant-local wall-clock values (opening hours, offer hours) are `time`.

Every table marked **T** has `restaurant_id` and the tenant RLS policy. **A** marks append-only tables (UPDATE/DELETE rejected by trigger).

## Platform (global)

| Table | Purpose |
| --- | --- |
| `users` | Staff and operator accounts. Unique lower(email). `platform_role` is null for restaurant staff |
| `sessions` | Hashed session tokens, active restaurant, expiry, revocation |
| `password_reset_tokens` | Hashed one-time tokens (also used for staff invites) |
| `subscription_plans` | Plan price, trial days and `entitlements` (features + limits) |
| `platform_audit_logs` **A** | Operator actions |
| `webhook_events` | Inbound webhook inbox, unique `(provider, external_id)` for dedupe; tenant set after resolution |

## Restaurants

| Table | Notes |
| --- | --- |
| `restaurants` | Slug (unique), status (active/suspended), timezone, currency. Policies: own row, rows the user is a member of, or platform scope |
| `portal_settings` **T** | Branding, welcome text, Wi-Fi, social links, Google review link, section toggles |
| `memberships` **T** | User ↔ restaurant with role, per-member `grants`/`revokes`, optional branch restriction |
| `branches` **T** | Locations |
| `restaurant_tables` **T** | Label unique per branch, capacity 1–50, zone, status, reservable |
| `portal_links` **T** | QR/NFC codes (unique), scope restaurant/branch/table enforced by a check constraint, replacement chain |
| `files` **T** | Uploaded images, public or private; type checked by magic bytes |

## Menu and offers

`menu_categories` **T**, `menu_items` **T** (price ≥ 0, `diet` nullable meaning "not stated", allergen and tag arrays), `menu_item_variants` **T**, `menu_item_branch_overrides` **T** (PK item+branch; null = inherit), `offers` **T** (schedule, days, daily window, audience, branches, limits), `offer_redemptions` **T**.

## Guests

| Table | Notes |
| --- | --- |
| `customers` **T** | Unique phone per restaurant (E.164), referral code, visit count / last visit / verified spend from verified events only, `anonymized_at` for erasure |
| `customer_consents` **T A** | History of consent per channel and purpose with evidence text, source, IP, user agent. Current state = latest row |
| `customer_sessions` **T** | Portal device sessions (hashed), verified flag |
| `otp_challenges` **T** | HMAC of code, attempts, expiry; rate-limited per phone |
| `customer_segments` **T** | Saved rule sets (JSON) |
| `activity_events` **T** | Timeline and analytics stream with `source` and `reliability` (verified / self_reported / inferred) |

## Loyalty

| Table | Notes |
| --- | --- |
| `loyalty_programs` **T** | One per restaurant; earn rate, minimum bill, expiry, bonuses, `version` |
| `loyalty_accounts` **T** | Balance with `CHECK (balance >= 0)`, lifetime totals |
| `bills` **T** | Verified purchases. Unique `(restaurant, source, external_ref)`; amount > 0; refund state |
| `loyalty_transactions` **T A** | Signed points, `balance_after ≥ 0`, unique `idempotency_key` per restaurant, unique `reversal_of`, rule snapshot, expiry |
| `loyalty_rewards` **T** | Catalogue with optional stock |
| `reward_redemptions` **T** | Voucher code (unique per restaurant), status, expiry, linked ledger row |
| `referral_records` **T** | Unique referee, referrer ≠ referee |

## Reservations

`reservation_settings` **T** (per branch), `restaurant_operating_hours` **T** (multiple windows per day, opens < closes), `restaurant_closures` **T** (unique branch+date), `reservations` **T** (reference unique per restaurant, ends > starts), `reservation_tables` **T** (holds; **exclusion constraint** against overlapping active holds per table), `reservation_status_history` **T A**.

## Feedback

`customer_feedback` **T** (rating 1–5, aspect ratings JSON, category, status), `feedback_attachments` **T** (private files), `feedback_responses` **T** (internal notes and replies).

## Messaging, automation, campaigns

`integration_connections` **T** (status, non-secret config, AES-256-GCM `secrets_enc`), `message_templates` **T**, `message_logs` **T** (outbox; unique dedupe key per restaurant, unique provider message id; queue index), `conversations` **T** (unique per address), `conversation_messages` **T**, `automation_workflows` **T**, `automation_executions` **T** (unique workflow+event_key), `marketing_campaigns` **T**, `campaign_recipients` **T** (unique campaign+customer, exclusion reason).

## Billing and audit

`subscriptions` **T**/platform (one per restaurant), `invoices` **T**/platform, `usage_counters` **T**/platform, `support_tickets` **T**/platform, `audit_logs` **T A**.

## Transactions used for

Loyalty postings (row lock on the account), redemptions (reward row lock + stock), reservation allocation (savepoint per candidate table, exclusion constraint as the final check), webhook processing (insert-or-skip on the body hash), message claiming (`SKIP LOCKED`).

## Changing the schema

Edit `schema.ts`, run `npm run db:generate` to create a migration, review the SQL, then `npm run db:migrate`. New tenant tables must be added to the RLS list in a new custom migration (copy the pattern in `0001_security.sql`).
