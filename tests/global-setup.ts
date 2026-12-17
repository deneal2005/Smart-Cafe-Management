import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

/** Rebuilds the test database schema from migrations once per run. */
export default async function setup() {
  const url = process.env.TEST_MIGRATION_DATABASE_URL ?? "postgres://regulars_owner:regulars_owner_dev@localhost:5432/regulars_test";
  const pool = new Pool({ connectionString: url, max: 1 });
  await pool.query("drop schema if exists drizzle cascade; drop schema if exists public cascade; create schema public;");
  await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
  await pool.end();
}
