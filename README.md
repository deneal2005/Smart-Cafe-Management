# Regulars: restaurant experience and growth platform

Multi-tenant SaaS for restaurants, cafés and bakeries. Guests scan a QR code or tap an NFC card at the table and get the restaurant's own branded page in the browser: menu, offers, rewards, booking, Wi-Fi and private feedback. Staff record verified bills at the till, which is the only thing that earns loyalty points. Restaurants see their guests, bookings and feedback, and send WhatsApp updates and campaigns to guests who agreed to them. A separate platform console manages accounts and plans without access to guest records.

What is built, what is tested and what is not built yet: [docs/STATUS.md](docs/STATUS.md).

## Run it locally

You need Node.js 22+ and PostgreSQL 16 (14+ works; it needs the `btree_gist` extension, which ships with Postgres).

1. Install dependencies.

   ```bash
   npm install
   ```

2. Create the two database roles and the databases (as a Postgres superuser). This creates `regulars_owner` (owns the schema, runs migrations) and `regulars_app` (what the app connects as, so row-level security applies).

   ```bash
   psql -U postgres -f scripts/db-bootstrap.sql
   ```

3. Create your `.env` from the example and fill in the secrets. For local development the bootstrap script's passwords are `regulars_owner_dev` and `regulars_app_dev`.

   ```bash
   cp .env.example .env
   ```

4. Apply migrations.

   ```bash
   npm run db:migrate
   ```

5. Optional: load the demo restaurant (refuses to run in production).

   ```bash
   npm run db:seed
   ```

6. Start the app, and in a second terminal the background worker (message delivery, automations, daily birthday/inactivity/expiry jobs).

   ```bash
   npm run dev
   ```

   ```bash
   npm run worker
   ```

Open http://localhost:3000. With the demo seed:

| Who | Email | Password |
| --- | --- | --- |
| Restaurant owner | `owner@demo.regulars.test` | `demo-password-123` |
| Manager / Reception | `manager@demo.regulars.test` / `host@demo.regulars.test` | same |
| Platform super admin | `admin@demo.regulars.test` | same |

The demo portal is at `/r/demo-kaapi-kitchen`. Table QR links (`/t/{code}`) are listed under Tables & QR.

## Tests

```bash
npm test                      # unit + database integration tests (needs the regulars_test database)
npm run test:e2e              # full browser journey against a running dev server
npm run typecheck && npm run lint
```

The database tests rebuild the `regulars_test` schema from migrations on every run and cover tenant isolation, the loyalty ledger, concurrent double-booking, consent gates, webhook signatures and dedupe, and campaign exclusion.

## Project layout

```
drizzle/                 SQL migrations (0001_security.sql holds roles, RLS, triggers, resolvers)
scripts/                 migrate, demo seed, background worker, DB bootstrap
src/server/              server-only code
  db/                    schema and tenant-scoped transaction helpers
  auth/                  sessions, permissions, request context
  services/              domain logic: loyalty, reservations, messaging, automation, campaigns…
  integrations/          WhatsApp Cloud API adapter, encrypted credentials
  action.ts              server action wrapper (permission → plan → validation → RLS transaction)
src/app/
  r/[slug]/              customer portal (mobile)
  t/[code]/              QR/NFC resolver
  app/                   restaurant dashboard
  admin/                 platform console
  api/                   QR downloads, files, webhooks, cron, health, data export
tests/, e2e/             Vitest and Playwright
docs/                    architecture, database, API, integrations, deployment, status
```

## Documentation

- [Architecture and tenant isolation](docs/ARCHITECTURE.md)
- [Database schema](docs/DATABASE.md)
- [Routes and server actions](docs/API.md)
- [Integrations setup (WhatsApp)](docs/INTEGRATIONS.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Status, test results and known limitations](docs/STATUS.md)
