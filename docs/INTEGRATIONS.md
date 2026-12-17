# Integrations

An integration is shown as **Connected** only after a live call to the provider succeeds. Credentials are encrypted at rest with AES-256-GCM (`APP_ENCRYPTION_KEY`) and never sent to the browser.

## WhatsApp Business Platform (built)

Adapter: `src/server/integrations/whatsapp.ts` (Graph API `v21.0` by default, `WHATSAPP_GRAPH_VERSION`).

### What you need from Meta

1. A Meta Business account, a WhatsApp Business Account (WABA) and a phone number registered on the Cloud API.
2. A Meta app with the WhatsApp product.
3. A System User with `whatsapp_business_messaging` (and `whatsapp_business_management` to sync templates), and a permanent access token.
4. The app secret (App settings → Basic).

### Connect

1. Dashboard → Integrations → WhatsApp: enter Phone number ID, WABA ID, access token and app secret. Save.
2. Click **Test connection**. The app reads the phone number from the Graph API; only success sets the status to connected.
3. Copy the **Callback URL** (`{APP_URL}/api/webhooks/whatsapp/{key}`) and **Verify token** into the app's WhatsApp → Configuration, then subscribe to the `messages` field.

### Templates

Business-initiated messages must use templates Meta has approved. The app ships with these names (create them in WhatsApp Manager with the same name, language `en` and the same number of `{{n}}` placeholders):

| Name | Category | Used by |
| --- | --- | --- |
| `welcome_rewards` | Utility | "Welcome new members" automation |
| `thank_you_visit` | Utility | "Thank you after a visit" |
| `points_earned` | Utility | optional automation |
| `booking_confirmed` | Utility | "Booking confirmation" |
| `birthday_wish` | Marketing | "Birthday greeting" |
| `we_miss_you` | Marketing | "Win back after 30 days" |
| `otp_code` | Authentication | Portal phone verification (one parameter: the code) |

Then WhatsApp → Templates → **Sync approval status**. Unapproved templates are never sent; messages that would use them are logged as skipped.

### Consent and policy behaviour

- Marketing templates need marketing consent; utility templates need consent for updates. Consents are recorded with the exact wording shown.
- Replies `STOP`, `UNSUBSCRIBE`, `OPT OUT`, `CANCEL` withdraw marketing consent; `START`/`SUBSCRIBE` grant it. Both are recorded with the message text as evidence.
- Free-text replies (inbox, feedback replies) are only allowed within 24 hours of the guest's last message.
- Delivery receipts update `sent → delivered → read`; failures store Meta's error.

### Without WhatsApp

Everything still works; automations and campaigns record each message as skipped with "WhatsApp is not connected". Portal phone verification is unavailable in production without the `otp_code` template: new guests can still join (device session) and staff can find them at the till by phone.

## Not built (manual workflow instead)

| Integration | Today |
| --- | --- |
| POS | Staff record bills at the Till. The `bills.source` column already distinguishes `staff_entry`, `pos` and `payment`, and earning is idempotent per bill, so a POS adapter only needs to call `recordBill` with `source: "pos"` |
| Payment gateway (e.g. Razorpay) | Not connected. Subscriptions are activated by the platform team; invoices are recorded manually |
| Google Business Profile API | Review link only. Review monitoring, posts and insights need Google API approval |
| Email | Not connected. Password resets work only in development (link printed in the log); staff invites use a copyable one-time link |
| Social publishing (Instagram/Facebook/YouTube) | Links only. Nothing is posted automatically |
| SMS OTP | Not connected; WhatsApp authentication template is the OTP channel |
