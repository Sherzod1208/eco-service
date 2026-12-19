/**
 * Public Supabase settings (safe for the browser: the anon key is public by design,
 * all data is protected by RLS). Env values win when they are clean ASCII; a masked
 * or broken value (e.g. "•••" pasted from a dashboard) falls back to the hosted project.
 */
const HOSTED_URL = "https://gaxublaypqzdvakjmyjt.supabase.co";
const HOSTED_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdheHVibGF5cHF6ZHZha2pteWp0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc2ODcyMjgsImV4cCI6MjExMzI2MzIyOH0.TSl6UNQh-G8t_CkrCp83bPAhVqtJjA68ez-OWYf7iS0";

const clean = (v: string | undefined) => (v && /^[\x21-\x7e]+$/.test(v.trim()) ? v.trim() : undefined);

export const SUPABASE_URL = clean(process.env.NEXT_PUBLIC_SUPABASE_URL) ?? HOSTED_URL;
// The hosted key is only a valid fallback for the hosted project; any other project
// (e.g. the demo) must provide its own clean key, never silently reach production.
export const SUPABASE_ANON_KEY =
  clean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) ?? (SUPABASE_URL === HOSTED_URL ? HOSTED_ANON_KEY : "");
