import "dotenv/config";
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/server/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  // Migrations run as the schema owner, never as the runtime app role.
  dbCredentials: { url: process.env.MIGRATION_DATABASE_URL ?? "" },
});
