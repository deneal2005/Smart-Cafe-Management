# Status

Phases 0–3 of the brief are built, plus the commercial parts of Phase 6 (plans, entitlements, platform console) and parts of Phase 2/5 (campaigns, win-back automation, segments, analytics, referrals). Phase 4 (POS, ordering, payments) and the AI assistant and games are **not built**. Details below.

## Test results (latest run)

| Suite | Result | Covers |
| --- | --- | --- |
| `npm test`: unit | 25 passed | Earn and FIFO expiry rules, slot generation and table choice, time zones and DST, phone normalisation, offer schedules, role permissions and plan lapses, password hashing, credential encryption, WhatsApp signature, payload parsing and error classification, template rendering, Wi-Fi QR escaping |
| `npm test`: database and integrations | 19 passed | RLS enabled on every tenant table; cross-tenant read, write and update blocked; platform scope cannot read guests; QR resolution and unknown codes; points only from bills, duplicate bills refused, refund reversal; idempotent redemption and overdraft refusal; append-only ledger; three concurrent bookings for one table → exactly one succeeds; cancellation frees the table; invalid status transitions; consent, connection and dedupe gates; automation event dedupe; erasure; webhook handshake, forged/unsigned rejection, retry dedupe, STOP opt-out; campaign exclusion and no re-send; permanent delivery failure; receipts |
| `npm run test:e2e` | 3 passed | Sign-up → table → QR PNG → phone scan lands on the right restaurant and table → menu → join rewards (0 points) → staff bill → 25 points → duplicate bill refused → redeem voucher → feedback visible to staff → follow-up scheduled; unknown code page; dashboard requires sign-in |
| `npm run typecheck`, `npm run lint`, `next build` | clean | |

## Built

| Module | State |
| --- | --- |
| Multi-tenant foundation | Two DB roles, RLS on all tenant tables, request-scoped context, SECURITY DEFINER resolvers, audit logs |
| Auth and roles | Email/password (scrypt), hashed revocable sessions, password reset (dev link only, see limitations), 6 restaurant roles + per-member grants/revokes + branch restriction, 3 platform roles |
| QR & NFC table portal | Restaurant/branch/table links, PNG/SVG download, print sheet, NFC links and instructions, replace and deactivate codes, scan counts (QR vs NFC) |
| Customer portal | Branded home (logo, cover, colours, serif/sans), table chit, offers, Wi-Fi (copy password), Google review invite shown to everyone regardless of rating, social links, privacy notice |
| Menu | Categories (reorder, hide), items with photos, variants, diet marks, declared allergens only, tags, popular/recommended, sold-out toggle for staff, branch prices/availability, search and veg filter on the portal |
| Offers | Schedules, weekdays, daily windows, members-only, branch targeting, terms |
| Loyalty | Join with separate consent choices, device session, OTP sign-in, verified-bill earning, versioned rules, rewards and vouchers, refunds with reversal, adjustments, referrals, welcome and birthday bonuses, FIFO expiry, ledger views |
| Feedback | Star and aspect ratings, categories, anonymous or with contact, private photo, inbox with filters, status, notes, replies (delivered only within WhatsApp's 24h window) |
| CRM | Profiles, timeline with source and reliability, consent history and staff-recorded changes, preset and custom segments, data export and erasure |
| Reservations | Hours with split sessions, closures, booking rules, live availability, transactional allocation with exclusion constraint, pending/confirmed, staff bookings with rule override, guest lookup and cancel with cut-off, internal notes, no-shows, completion counts a verified visit |
| WhatsApp | Cloud API connection with live test, encrypted credentials, signed webhooks, receipts, inbox and handover, STOP/START, template approval sync, outbox with retries, message log with reasons |
| Automations | Event and daily triggers, delays, per-event dedupe, run log with outcomes |
| Campaigns | Segment builder with live count, consent-aware preview, approval, send now or schedule, recipient exclusions, delivery/read counts |
| Analytics | Overview with measured/estimated/unavailable labels, date and branch filters, portal engagement, guests and returning share, time between visits, loyalty liability (marked estimate), reservations by status/source/party, feedback, branches, monthly retention cohorts |
| Subscriptions | Plans with features and limits enforced on the server, trial, lapse keeps the portal/menu/feedback working and keeps data, usage meters, plan-change requests, invoices recorded by operators |
| Platform console | Restaurants with aggregate counts only, suspend/reactivate, subscriptions, invoices, plan editor, support inbox, integration health, operator audit log |

## Not built

| Brief item | Why / what exists instead |
| --- | --- |
| AI assistant (module 11) | Not started. Needs a model provider key and a grounding design. The data it needs (menu, hours, offers, availability via `availability()`) is exposed through services it could call as tools |
| Games & engagement (module 6) | Not started |
| QR ordering, payments, digital bills, table assistance, POS (Phase 4) | Not started. Bills have a `source` column and idempotent earning so POS/payment adapters can be added without schema changes |
| Google Business Profile API, social publishing | Link-based only; no API connections |
| Email delivery | Not connected (see limitations) |
| Marketing workspace: campaign calendar, content planning, creative asset storage, agency services | Not built. Campaigns and offers have schedules but there is no calendar view or asset library |
| Physical card production and shipping | Out of scope; print-ready cards are generated in the app |
| WhatsApp reservation flow via chat | Inbound messages reach the inbox; there is no conversational booking bot (staff book from the inbox context) |
| Offer redemption tracking at the till | Table exists (`offer_redemptions`) but there is no till screen for it yet, so per-guest/total offer limits are stored but not enforced |

## Known limitations

- **Email**: password reset works only with `DEV_ECHO_CODES=true` (development). In production the screen says so and asks the user to contact support. Staff invites use a one-time link the inviter copies.
- **OTP in production** requires a connected WhatsApp account with an approved `otp_code` authentication template. Without it, existing guests cannot sign in on a new device (new guests can still join; staff find them by phone).
- **Storage** is Supabase Storage when `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set, otherwise local disk (`STORAGE_DIR`, single instance only).
- **Rate limiting** is in-memory per instance.
- **Phone numbers** are normalised for IN, AE, GB, US and SG only.
- **Opening hours** cannot cross midnight; split late sessions across two days.
- **Table combining** is not supported: a party needs one table that seats it.
- **Customer list** pages through 50 at a time; segment sends load up to 50,000 members per campaign in one pass.
- **Demo data** has ledger timestamps equal to the seeding time, so the ledger shows them all at once.
- **Legal pages** are drafts and must be replaced before launch.
