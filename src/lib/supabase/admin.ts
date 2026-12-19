import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

/**
 * Service-role client. Bypasses RLS — use ONLY in trusted server code
 * (Telegram webhook, Mini App API after initData verification, cron jobs,
 * and admin actions after an explicit role check).
 */
export function createAdminClient() {
  const e = env();
  if (e.SUPABASE_SERVICE_ROLE_KEY.length < 20) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured");
  return createClient(e.NEXT_PUBLIC_SUPABASE_URL, e.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** False on deployments without the service key (e.g. the demo): service-only features are skipped. */
export function hasServiceKey() {
  return env().SUPABASE_SERVICE_ROLE_KEY.length >= 20;
}
