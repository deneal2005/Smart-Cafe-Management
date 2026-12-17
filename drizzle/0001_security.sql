-- Security layer: runtime role, tenant row-level security, append-only tables,
-- reservation double-booking guard and narrowly scoped SECURITY DEFINER resolvers.
--
-- Migrations run as the schema owner. The application connects as `regulars_app`, which
-- does not own any table, so RLS applies to every query it makes. Functions below are
-- SECURITY DEFINER (owner rights) and expose only the minimum a public request needs.

CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'regulars_app') THEN
    CREATE ROLE regulars_app NOLOGIN NOBYPASSRLS;
  END IF;
END $$;
--> statement-breakpoint

GRANT USAGE ON SCHEMA public TO regulars_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO regulars_app;
--> statement-breakpoint
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO regulars_app;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO regulars_app;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO regulars_app;
--> statement-breakpoint
-- The migration journal is not the app's business.
REVOKE ALL ON ALL TABLES IN SCHEMA drizzle FROM regulars_app;
--> statement-breakpoint

-- ───────────── Request context helpers ─────────────
-- Set per transaction with set_config(..., true) by the app (src/server/db/index.ts).

CREATE OR REPLACE FUNCTION app_restaurant_id() RETURNS uuid
LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.restaurant_id', true), '')::uuid $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_user_id() RETURNS uuid
LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_is_platform() RETURNS boolean
LANGUAGE sql STABLE AS $$ SELECT coalesce(current_setting('app.platform', true), '') = 'on' $$;
--> statement-breakpoint

-- ───────────── Tenant isolation ─────────────

DO $$
DECLARE
  t text;
  tenant_tables text[] := ARRAY[
    'activity_events','audit_logs','automation_executions','automation_workflows','bills','branches',
    'campaign_recipients','marketing_campaigns','restaurant_closures','conversation_messages','conversations',
    'customer_consents','customer_segments','customer_sessions','customers','restaurant_tables',
    'customer_feedback','feedback_attachments','feedback_responses','files','integration_connections',
    'loyalty_accounts','loyalty_programs','loyalty_rewards','loyalty_transactions','menu_categories',
    'menu_item_branch_overrides','menu_item_variants','menu_items','message_logs','message_templates',
    'offer_redemptions','offers','restaurant_operating_hours','otp_challenges','portal_links',
    'portal_settings','referral_records','reservation_settings','reservation_status_history',
    'reservation_tables','reservations','reward_redemptions'
  ];
BEGIN
  FOREACH t IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I FOR ALL TO regulars_app
         USING (restaurant_id = app_restaurant_id())
         WITH CHECK (restaurant_id = app_restaurant_id())', t);
  END LOOP;
END $$;
--> statement-breakpoint

-- Commercial tables: the tenant sees its own rows; platform operators (app.platform = on) see all.
-- Customer data tables above deliberately have no platform policy.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['subscriptions','invoices','support_tickets','usage_counters'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_or_platform ON %I FOR ALL TO regulars_app
         USING (restaurant_id = app_restaurant_id() OR app_is_platform())
         WITH CHECK (restaurant_id = app_restaurant_id() OR app_is_platform())', t);
  END LOOP;
END $$;
--> statement-breakpoint

ALTER TABLE restaurants ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY restaurants_read ON restaurants FOR SELECT TO regulars_app
  USING (
    id = app_restaurant_id()
    OR app_is_platform()
    OR EXISTS (SELECT 1 FROM memberships m WHERE m.restaurant_id = restaurants.id AND m.user_id = app_user_id())
  );
--> statement-breakpoint
CREATE POLICY restaurants_insert ON restaurants FOR INSERT TO regulars_app WITH CHECK (id = app_restaurant_id());
--> statement-breakpoint
CREATE POLICY restaurants_update ON restaurants FOR UPDATE TO regulars_app
  USING (id = app_restaurant_id() OR app_is_platform())
  WITH CHECK (id = app_restaurant_id() OR app_is_platform());
--> statement-breakpoint

ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY memberships_tenant ON memberships FOR ALL TO regulars_app
  USING (restaurant_id = app_restaurant_id())
  WITH CHECK (restaurant_id = app_restaurant_id());
--> statement-breakpoint
-- A signed-in user can list their own memberships (restaurant switcher); operators can see who owns what.
CREATE POLICY memberships_self_read ON memberships FOR SELECT TO regulars_app
  USING (user_id = app_user_id() OR app_is_platform());
--> statement-breakpoint

-- ───────────── Append-only records ─────────────

CREATE OR REPLACE FUNCTION reject_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege';
END $$;
--> statement-breakpoint
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['loyalty_transactions','audit_logs','platform_audit_logs','customer_consents','reservation_status_history'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION reject_mutation()', t || '_append_only', t);
  END LOOP;
END $$;
--> statement-breakpoint

-- ───────────── Reservations: no overlapping active holds on a table ─────────────

ALTER TABLE reservation_tables
  ADD CONSTRAINT reservation_tables_no_overlap
  EXCLUDE USING gist (table_id WITH =, tstzrange(hold_start, hold_end, '[)') WITH &&) WHERE (active);
--> statement-breakpoint
ALTER TABLE reservation_tables ADD CONSTRAINT reservation_tables_window_check CHECK (hold_end > hold_start);
--> statement-breakpoint

-- ───────────── Public resolvers (SECURITY DEFINER, minimal output) ─────────────

CREATE OR REPLACE FUNCTION portal_resolve_slug(p_slug text)
RETURNS TABLE (restaurant_id uuid, status restaurant_status)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.id, r.status FROM restaurants r WHERE r.slug = p_slug
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION portal_resolve_link(p_code text)
RETURNS TABLE (restaurant_id uuid, slug text, restaurant_status restaurant_status, link_id uuid,
               branch_id uuid, table_id uuid, is_active boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.id, r.slug, r.status, l.id, l.branch_id, l.table_id, l.is_active
  FROM portal_links l JOIN restaurants r ON r.id = l.restaurant_id
  WHERE l.code = p_code
$$;
--> statement-breakpoint
-- Maps an inbound webhook identifier (e.g. WhatsApp phone_number_id) to its tenant.
CREATE OR REPLACE FUNCTION integration_resolve(p_provider text, p_key text, p_value text)
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.restaurant_id FROM integration_connections c
  WHERE c.provider = p_provider AND c.config ->> p_key = p_value AND c.status <> 'disconnected'
  LIMIT 1
$$;
--> statement-breakpoint
-- Background jobs iterate tenants and then run inside each tenant's RLS context.
CREATE OR REPLACE FUNCTION job_restaurant_ids()
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM restaurants WHERE status = 'active' ORDER BY created_at
$$;
--> statement-breakpoint
-- Platform overview: counts only, never customer rows. The app checks the caller's platform role.
CREATE OR REPLACE FUNCTION platform_restaurant_metrics()
RETURNS TABLE (restaurant_id uuid, branches bigint, staff bigint, customers bigint,
               portal_visits_30d bigint, messages_30d bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.id,
    (SELECT count(*) FROM branches b WHERE b.restaurant_id = r.id),
    (SELECT count(*) FROM memberships m WHERE m.restaurant_id = r.id AND m.status = 'active'),
    (SELECT count(*) FROM customers c WHERE c.restaurant_id = r.id AND c.anonymized_at IS NULL),
    (SELECT count(*) FROM activity_events e WHERE e.restaurant_id = r.id AND e.type = 'portal.visit'
       AND e.occurred_at > now() - interval '30 days'),
    (SELECT count(*) FROM message_logs ml WHERE ml.restaurant_id = r.id
       AND ml.created_at > now() - interval '30 days' AND ml.status IN ('sent','delivered','read'))
  FROM restaurants r
  WHERE app_is_platform()
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION platform_integration_health()
RETURNS TABLE (restaurant_id uuid, provider text, status integration_status, last_error text, last_checked_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.restaurant_id, c.provider, c.status, c.last_error, c.last_checked_at
  FROM integration_connections c WHERE app_is_platform()
$$;
--> statement-breakpoint
DO $$
DECLARE
  f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['portal_resolve_slug(text)','portal_resolve_link(text)','integration_resolve(text,text,text)',
                           'job_restaurant_ids()','platform_restaurant_metrics()','platform_integration_health()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO regulars_app', f);
  END LOOP;
END $$;
--> statement-breakpoint

-- ───────────── Default plans (configurable later by the platform operator) ─────────────

INSERT INTO subscription_plans (code, name, description, interval, price_minor, currency, trial_days, entitlements, sort)
VALUES
  ('starter_month', 'Starter', 'One location, table portal, menu, loyalty and feedback', 'month', 149900, 'INR', 14,
   '{"features":["portal","menu","loyalty","feedback","offers","reservations"],"limits":{"branches":1,"staff":5,"monthlyMessages":0}}', 1),
  ('growth_month', 'Growth', 'Adds CRM segments, WhatsApp, campaigns and automations', 'month', 399900, 'INR', 14,
   '{"features":["portal","menu","loyalty","feedback","offers","reservations","crm","whatsapp","campaigns","automations","analytics"],"limits":{"branches":3,"staff":20,"monthlyMessages":5000}}', 2),
  ('growth_year', 'Growth (annual)', 'Growth billed yearly', 'year', 3999000, 'INR', 14,
   '{"features":["portal","menu","loyalty","feedback","offers","reservations","crm","whatsapp","campaigns","automations","analytics"],"limits":{"branches":3,"staff":20,"monthlyMessages":5000}}', 3)
ON CONFLICT (code) DO NOTHING;
