-- One-time local setup. Run as a PostgreSQL superuser:
--   psql -U postgres -f scripts/db-bootstrap.sql
-- Production: create the same two roles with strong passwords through your provider.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'regulars_owner') THEN
    CREATE ROLE regulars_owner LOGIN CREATEROLE PASSWORD 'regulars_owner_dev';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'regulars_app') THEN
    CREATE ROLE regulars_app LOGIN NOBYPASSRLS PASSWORD 'regulars_app_dev';
  END IF;
END $$;
SELECT 'CREATE DATABASE regulars OWNER regulars_owner'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'regulars') \gexec
SELECT 'CREATE DATABASE regulars_test OWNER regulars_owner'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'regulars_test') \gexec
