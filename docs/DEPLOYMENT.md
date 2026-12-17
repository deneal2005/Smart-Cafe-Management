# Deployment

## Requirements

- Node.js 22+
- PostgreSQL 14+ with `btree_gist` (managed Postgres such as RDS, Cloud SQL, Neon, Supabase or Render works)
- A persistent disk for `STORAGE_DIR` (single instance), or replace `src/server/lib/storage.ts` with S3/R2 before running several instances
- One always-on worker process, or a scheduler that calls `/api/cron`

## Database roles

Create two roles with strong passwords (see `scripts/db-bootstrap.sql` for the shape):

- `regulars_owner`: owns the schema, runs migrations, needs `CREATEROLE` the first time (the migration creates `regulars_app` if missing) and `CREATE` on the database for `btree_gist`.
- `regulars_app`: `LOGIN`, `NOBYPASSRLS`, not the owner of anything. This is `DATABASE_URL`.

Never point `DATABASE_URL` at the owner or a superuser: RLS would no longer protect tenants.

## Environment

Copy `.env.example`. Required in production: `APP_URL` (https), `DATABASE_URL`, `MIGRATION_DATABASE_URL`, `APP_ENCRYPTION_KEY` (32 random bytes, base64), `SESSION_SECRET` (≥32 chars), `CRON_SECRET`. Keep `DEV_ECHO_CODES` unset; the app refuses to start in production if it is `true`. Store secrets in your platform's secret manager.

## Release steps

```bash
npm ci
npm run db:migrate
npm run build
npm start
```

Run migrations before switching traffic. Then run the worker:

```bash
npm run worker
```

or schedule `POST {APP_URL}/api/cron` every minute and `POST {APP_URL}/api/cron?daily=1` once a day, both with `Authorization: Bearer $CRON_SECRET`.

## Before launch checklist

- Replace the draft text at `/legal/privacy` and `/legal/terms` with documents reviewed by counsel (Indian DPDP Act 2023 obligations: notice, consent, purpose limitation, grievance contact).
- Set each restaurant's privacy contact under Customer portal → links.
- Connect an email provider for password resets (not built; see INTEGRATIONS.md).
- Configure HTTPS and HSTS (sent automatically in production).
- Put the app behind a reverse proxy that sets `X-Forwarded-For`; rate limits use the first address.
- The in-memory rate limiter is per instance. Use Redis or Postgres-backed limits when scaling out.

## Operations

- **Logs**: JSON lines on stdout/stderr (`src/server/lib/logger.ts`). Ship them to your log service; alert on `"level":"error"`.
- **Health**: `GET /api/health` for load balancer checks.
- **Error tracking**: hook a provider (Sentry, etc.) into `src/instrumentation.ts` if you use one; not configured by default.
- **Backups**: enable point-in-time recovery on the database and back up `STORAGE_DIR` daily. Restore drill: restore to a new database, run `npm run db:migrate` (no-op if current), point a staging app at it, open a portal and a dashboard.
- **Key rotation**: rotating `APP_ENCRYPTION_KEY` makes stored integration credentials unreadable; reconnect WhatsApp afterwards. Rotating `SESSION_SECRET` invalidates outstanding OTP codes and private file links (sessions survive).
- **Integration health**: Platform console → Integration health shows each connection's last check and recent webhook failures.
