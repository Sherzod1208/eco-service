import "server-only";
import { z } from "zod";
import { supabasePublicConfig } from "@/lib/supabase/public-config";

const schema = z.object({
  // Optional so a demo deployment can run without it (bot, cron and admin actions then refuse).
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional().default(""),
  APP_URL: z.string().url().default("http://localhost:3000"),
  TELEGRAM_BOT_TOKEN: z.string().optional().default(""),
  TELEGRAM_WEBHOOK_SECRET: z.string().optional().default(""),
  TELEGRAM_BOT_USERNAME: z.string().optional().default(""),
  CRON_SECRET: z.string().min(16),
  SESSION_SECRET: z.string().min(32),
  APP_ENV: z.enum(["development", "staging", "production"]).default("development"),
});

let cached: (z.infer<typeof schema> & { NEXT_PUBLIC_SUPABASE_URL: string; NEXT_PUBLIC_SUPABASE_ANON_KEY: string }) | null = null;

/** Server-side environment. Secrets never reach the browser bundle (server-only import). */
export function env() {
  if (!cached) {
    const parsed = {
      ...schema.parse(process.env),
      NEXT_PUBLIC_SUPABASE_URL: supabasePublicConfig().url,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: supabasePublicConfig().anonKey,
    };
    // On Vercel production, use the real production domain (follows custom domains too).
    const vercelUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL;
    if (vercelUrl && process.env.VERCEL_ENV === "production") {
      parsed.APP_URL = `https://${vercelUrl}`;
    }
    cached = parsed;
  }
  return cached;
}
