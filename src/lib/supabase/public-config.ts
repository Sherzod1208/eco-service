/**
 * Public Supabase settings (URL + anon key: public by design, data is protected by RLS).
 *
 * Vercel "Sensitive" variables reach the build masked ("•••"), so the inlined
 * NEXT_PUBLIC_* values can be unusable. We therefore read:
 *   - on the server: the real value at runtime (dynamic lookup, not inlined);
 *   - in the browser: the values the root layout injects into window.__ECO_SUPABASE__.
 * Only the original production deployment may fall back to its hosted project.
 */
export type SupabasePublicConfig = { url: string; anonKey: string };

const HOSTED_URL = "https://gaxublaypqzdvakjmyjt.supabase.co";
const HOSTED_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdheHVibGF5cHF6ZHZha2pteWp0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc2ODcyMjgsImV4cCI6MjExMzI2MzIyOH0.TSl6UNQh-G8t_CkrCp83bPAhVqtJjA68ez-OWYf7iS0";
const HOSTED_APP_HOST = "eco-service-livid.vercel.app";

const clean = (v: string | undefined) => (v && /^[\x21-\x7e]+$/.test(v.trim()) ? v.trim() : undefined);

declare global {
  interface Window {
    __ECO_SUPABASE__?: SupabasePublicConfig;
  }
}

function runtimeEnv(name: string): string | undefined {
  if (typeof window !== "undefined") return undefined;
  return clean(process.env[name]);
}

let cached: SupabasePublicConfig | null = null;

export function supabasePublicConfig(): SupabasePublicConfig {
  if (typeof window !== "undefined" && window.__ECO_SUPABASE__) return window.__ECO_SUPABASE__;
  if (cached) return cached;
  const isHostedApp = typeof window === "undefined" && process.env.VERCEL_PROJECT_PRODUCTION_URL === HOSTED_APP_HOST;
  const url =
    runtimeEnv("NEXT_PUBLIC_SUPABASE_URL") ?? clean(process.env.NEXT_PUBLIC_SUPABASE_URL) ?? (isHostedApp ? HOSTED_URL : "");
  const anonKey =
    runtimeEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY") ??
    clean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) ??
    (url === HOSTED_URL ? HOSTED_ANON_KEY : "");
  cached = { url, anonKey };
  return cached;
}
