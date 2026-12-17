import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      // `server-only` throws outside the React server bundle; tests run plain Node.
      "server-only": path.resolve(import.meta.dirname, "tests/stubs/empty.ts"),
    },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    globalSetup: ["tests/global-setup.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: {
      NODE_ENV: "test",
      APP_URL: "http://localhost:3000",
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://regulars_app:regulars_app_dev@localhost:5432/regulars_test",
      MIGRATION_DATABASE_URL:
        process.env.TEST_MIGRATION_DATABASE_URL ?? "postgres://regulars_owner:regulars_owner_dev@localhost:5432/regulars_test",
      APP_ENCRYPTION_KEY: "dGVzdC1vbmx5LTMyLWJ5dGUta2V5LWZvci12aXRlc3Q=",
      SESSION_SECRET: "test-session-secret-that-is-long-enough",
      CRON_SECRET: "test-cron-secret",
      DEV_ECHO_CODES: "true",
      STORAGE_DIR: "./.storage-test",
    },
  },
});
