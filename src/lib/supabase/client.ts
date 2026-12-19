"use client";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "@/lib/supabase/public-config";
import { createBrowserClient } from "@supabase/ssr";

export function createClient() {
  return createBrowserClient(
    SUPABASE_URL,
    SUPABASE_ANON_KEY,
  );
}
