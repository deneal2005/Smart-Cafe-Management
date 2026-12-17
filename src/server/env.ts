import { z } from "zod";

/** Treats an empty variable (`KEY=` in .env files and host dashboards) as unset. */
const optional = <T extends z.ZodType>(t: T) => z.preprocess((v) => (v === "" ? undefined : v), t.optional());

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.url(),
  DATABASE_URL: z.string().min(1),
  /** base64-encoded 32-byte key used to encrypt integration credentials at rest. */
  APP_ENCRYPTION_KEY: z.string().refine((v) => Buffer.from(v, "base64").length === 32, "must be 32 bytes, base64"),
  SESSION_SECRET: z.string().min(32),
  CRON_SECRET: z.string().min(12),
  /** Development only: print OTPs and reset links to the server log when no provider is connected. */
  DEV_ECHO_CODES: z
    .string()
    .optional()
    .transform((v) => v === "true"),
  STORAGE_DIR: z.string().default("./.storage"),
  /** Supabase Storage for uploads. Both must be set to use it; otherwise files go to STORAGE_DIR. */
  SUPABASE_URL: optional(z.url()),
  SUPABASE_SERVICE_ROLE_KEY: optional(z.string().min(20)),
  SUPABASE_STORAGE_BUCKET: z.string().default("regulars-files"),
  WHATSAPP_APP_SECRET: z.string().optional(),
  WHATSAPP_VERIFY_TOKEN: z.string().optional(),
  WHATSAPP_GRAPH_VERSION: z.string().default("v21.0"),
  PLATFORM_NAME: z.string().default("Regulars"),
});

let cached: z.infer<typeof schema> | undefined;

export function env() {
  if (!cached) {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
      throw new Error(`Invalid environment: ${z.prettifyError(parsed.error)}`);
    }
    if (parsed.data.NODE_ENV === "production" && parsed.data.DEV_ECHO_CODES) {
      throw new Error("DEV_ECHO_CODES must not be enabled in production");
    }
    cached = parsed.data;
  }
  return cached;
}
