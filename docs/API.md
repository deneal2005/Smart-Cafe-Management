# Routes and server actions

Mutations from the UI are React Server Actions (POST with Next.js origin checks). Each returns `{ ok: true, data } | { ok: false, error, fieldErrors? }`. HTTP route handlers exist where something outside the browser UI calls in.

## HTTP routes

| Method & path | Auth | Purpose |
| --- | --- | --- |
| `GET /t/{code}` | public | QR/NFC entry. Counts the open (`portal.scan`, once per device per code per 10 min), sets a table cookie scoped to `/r/{slug}`, redirects to the portal. Unknown → `/link-not-found`; replaced/deactivated → portal with a notice |
| `GET /api/qr/{linkId}?format=png\|svg&size=` | session + `tables.manage` | Download QR artwork |
| `GET /media/{fileId}` | public | Public images only (resolved by `public_file()`); immutable caching |
| `GET /api/files/{id}?exp&sig` | session + `feedback.view`, signed 10-min URL | Private feedback photos |
| `GET /api/customers/{id}/export` | session + `customers.privacy` | Data-access export (JSON), audited |
| `GET /api/webhooks/whatsapp/{key}` | Meta verify token | Subscription handshake |
| `POST /api/webhooks/whatsapp/{key}` | `X-Hub-Signature-256` | Delivery receipts and inbound messages; body hash dedupe; unsigned/forged → 401 and nothing processed |
| `GET` or `POST /api/cron[?daily=1]` | `Bearer CRON_SECRET` | Runs the job pass (GET is what Vercel Cron sends) |
| `GET /api/health` | public | Liveness + database check |

## Public portal actions (`src/app/r/[slug]/actions.ts`)

Rate-limited per IP/device, scoped to the restaurant resolved from the slug, refused when the restaurant is suspended.

`track` (anonymous analytics event, whitelisted types) · `joinRewards` (new numbers get a device session; existing numbers must verify by code) · `requestCode` / `verifyCode` (6-digit OTP, 10-minute expiry, 5 attempts, 4 codes/hour/number; response does not reveal whether a number is registered) · `leaveDevice` · `redeem` (idempotent per request key) · `setOffersConsent` · `submitFeedback` (optional private photo) · `getSlots` (never exposes table ids) · `book` · `lookupBooking` / `cancelBooking` (reference + phone, cancellation cut-off).

## Dashboard actions (`src/app/app/**/actions.ts`)

All go through `tenantAction` with the listed permission (and plan feature where shown).

| Area | Actions | Permission |
| --- | --- | --- |
| Branches | `createBranch` (plan branch limit), `updateBranch`, `saveHours`, `addClosure`, `removeClosure`, `saveReservationSettings` | `branches.manage` |
| Tables | `createTable` (creates QR/NFC link), `updateTable`, `regenerateCode`, `setLinkActive` | `tables.manage` |
| Portal | `saveBranding`, `saveFeatures`, `saveWifi`, `saveLinks` (Google review URL host check) | `portal.manage` |
| Uploads | `uploadPublicImage` (purpose decides permission) | per purpose |
| Menu | `saveCategory`, `moveCategory`, `deleteCategory`, `saveItem`, `deleteItem` / `setAvailability` | `menu.manage` / `menu.availability` |
| Offers | `saveOffer` | `offers.manage` + offers |
| Till | `findGuest`, `addGuest`, `enrolGuest`, `recordBillAction`, `useVoucherAction` / `refundBillAction`, `adjustPoints` | `loyalty.transact` / `loyalty.adjust` |
| Loyalty | `saveProgram` (versioned), `saveReward` / `cancelVoucher` | `loyalty.configure` / `loyalty.adjust` |
| Customers | `updateCustomer`, `changeConsent` / `eraseCustomer` | `customers.manage` / `customers.privacy` |
| Reservations | `staffSlots`, `staffBook` (optional rule override, still no double booking), `moveReservation`, `saveInternalNote` | `reservations.manage` |
| Feedback | `setFeedbackStatus`, `addFeedbackNote` (note or reply; reply delivered only inside WhatsApp's 24h window) | `feedback.manage` |
| WhatsApp | `saveWhatsApp`, `testWhatsApp`, `disconnectWhatsApp`, `syncTemplates`, `saveTemplate` / `replyToConversation`, `setConversation` | `messaging.configure` / `conversations.handle` |
| Campaigns | `countSegment`, `saveSegment`, `previewCampaign`, `createCampaign`, `cancelCampaign` / `approveCampaign`, `scheduleCampaign` | `campaigns.manage` / `campaigns.approve` |
| Automations | `saveWorkflow`, `toggleWorkflow` | `automations.manage` |
| Staff | `inviteStaff` (plan staff limit; one-time link for new people), `updateMember` (last-owner protection) | `staff.manage` |
| Billing | `requestPlanChange`, `setCancelAtPeriodEnd` | `billing.manage` |
| Settings | `saveProfile`, `sendSupportRequest` | `restaurant.manage` |

## Platform actions (`src/app/admin/actions.ts`)

`setRestaurantStatus` (restaurants), `updateSubscription`, `recordInvoice` (billing), `savePlan` (plans), `answerTicket` (support). All logged in `platform_audit_logs`.
