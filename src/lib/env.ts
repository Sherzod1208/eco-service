import "server-only";
import { z } from "zod";

const schema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
  APP_URL: z.string().url().default("http://localhost:3000"),
  TELEGRAM_BOT_TOKEN: z.string().optional().default(""),
  TELEGRAM_WEBHOOK_SECRET: z.string().optional().default(""),
  TELEGRAM_BOT_USERNAME: z.string().optional().default(""),
  CRON_SECRET: z.string().min(16),
  SESSION_SECRET: z.string().min(32),
  APP_ENV: z.enum(["development", "staging", "production"]).default("development"),
});

let cached: z.infer<typeof schema> | null = null;

/** Server-side environment. Secrets never reach the browser bundle (server-only import). */
export function env() {
  if (!cached) cached = schema.parse(process.env);
  return cached;
}
