/**
 * Public Supabase settings (URL + anon key: public by design, data is protected by RLS).
 *
 * Vercel "Sensitive" variables reach the build masked ("•••"), so the inlined
 * NEXT_PUBLIC_* values can be unusable. We therefore read:
 *   - on the server: the real value at runtime (dynamic lookup, not inlined);
 *   - in the browser: the values the root layout injects into window.__ECO_SUPABASE__.
 * Known deployments (by Vercel production host) fall back to their pinned project.
 */
export type SupabasePublicConfig = { url: string; anonKey: string };

const HOSTED_URL = "https://gaxublaypqzdvakjmyjt.supabase.co";
const HOSTED_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdheHVibGF5cHF6ZHZha2pteWp0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc2ODcyMjgsImV4cCI6MjExMzI2MzIyOH0.TSl6UNQh-G8t_CkrCp83bPAhVqtJjA68ez-OWYf7iS0";
const HOSTED_APP_HOST = "eco-service-livid.vercel.app";

/**
 * Known Vercel deployments → their Supabase project. Vercel does not reliably expose
 * NEXT_PUBLIC_* values at runtime, so each deployment's public config is pinned here.
 */
const KNOWN_DEPLOYMENTS: Record<string, SupabasePublicConfig> = {
  [HOSTED_APP_HOST]: { url: "", anonKey: "" }, // filled below from HOSTED_* constants
  "eco-service-demo.vercel.app": {
    url: "https://bhbgzargwwbehtwtkauw.supabase.co",
    anonKey:
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJoYmd6YXJnd3diZWh0d3RrYXV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc2OTgwNTcsImV4cCI6MjExMzI3NDA1N30.Glxf66JyKR7VnTNI3VvyCpbJYcm13BiTkYcZMEqfMRQ",
  },
};
KNOWN_DEPLOYMENTS[HOSTED_APP_HOST] = { url: HOSTED_URL, anonKey: HOSTED_ANON_KEY };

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

/** Which pinned project this Vercel deployment belongs to (production host first, then deployment URL). */
function knownDeployment(): SupabasePublicConfig | undefined {
  const prodHost = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? "";
  if (KNOWN_DEPLOYMENTS[prodHost]) return KNOWN_DEPLOYMENTS[prodHost];
  const deployHost = process.env.VERCEL_URL ?? "";
  if (deployHost.startsWith("eco-service-demo-")) return KNOWN_DEPLOYMENTS["eco-service-demo.vercel.app"];
  if (deployHost.startsWith("eco-service-")) return KNOWN_DEPLOYMENTS[HOSTED_APP_HOST];
  return undefined;
}

let cached: SupabasePublicConfig | null = null;

export function supabasePublicConfig(): SupabasePublicConfig {
  if (typeof window !== "undefined" && window.__ECO_SUPABASE__) return window.__ECO_SUPABASE__;
  if (cached) return cached;
  const known = typeof window === "undefined" ? knownDeployment() : undefined;
  const url =
    runtimeEnv("SUPABASE_URL") ??
    runtimeEnv("NEXT_PUBLIC_SUPABASE_URL") ??
    clean(process.env.NEXT_PUBLIC_SUPABASE_URL) ??
    known?.url ??
    "";
  const anonKey =
    runtimeEnv("SUPABASE_ANON_KEY") ??
    runtimeEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY") ??
    clean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) ??
    (known && known.url === url ? known.anonKey : "");
  cached = { url, anonKey };
  return cached;
}
