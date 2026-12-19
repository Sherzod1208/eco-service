import { supabasePublicConfig } from "@/lib/supabase/public-config";
import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

/** Supabase client bound to the signed-in staff member: Row Level Security applies. */
export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(
    supabasePublicConfig().url,
    supabasePublicConfig().anonKey,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (list) => {
          try {
            list.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // called from a Server Component; the proxy refreshes the session instead
          }
        },
      },
    },
  );
}
