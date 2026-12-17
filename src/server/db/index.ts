import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import { Pool } from "pg";
import * as schema from "./schema";

type DB = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

const globalForDb = globalThis as unknown as { __pool?: Pool; __db?: DB };

function connect(): DB {
  if (!globalForDb.__db) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    globalForDb.__pool = new Pool({ connectionString: url, max: Number(process.env.DB_POOL_MAX ?? 10) });
    globalForDb.__db = drizzle(globalForDb.__pool, { schema });
  }
  return globalForDb.__db;
}

/**
 * Connection for global tables only (users, sessions, plans, webhook inbox, platform audit).
 * Tenant tables are invisible here: RLS sees no restaurant context and returns nothing.
 */
export const db = new Proxy({} as DB, { get: (_t, prop) => Reflect.get(connect(), prop) });

async function scoped<T>(settings: Record<string, string>, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return connect().transaction(async (tx) => {
    for (const [key, value] of Object.entries(settings)) {
      await tx.execute(sql`select set_config(${key}, ${value}, true)`);
    }
    return fn(tx);
  });
}

/** Runs `fn` in a transaction where RLS exposes only `restaurantId`'s rows. */
export function withTenant<T>(restaurantId: string, fn: (tx: Tx) => Promise<T>, userId?: string): Promise<T> {
  return scoped({ "app.restaurant_id": restaurantId, "app.user_id": userId ?? "" }, fn);
}

/** Lets a signed-in user read their own memberships across restaurants. */
export function withUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return scoped({ "app.user_id": userId }, fn);
}

/** Platform operator scope: commercial tables only; customer data stays hidden by policy. */
export function withPlatform<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return scoped({ "app.platform": "on", "app.user_id": userId }, fn);
}

export async function closeDb() {
  await globalForDb.__pool?.end();
  globalForDb.__pool = undefined;
  globalForDb.__db = undefined;
}

export { schema };
