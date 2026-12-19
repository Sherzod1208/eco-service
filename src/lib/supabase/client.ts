"use client";
import { supabasePublicConfig } from "@/lib/supabase/public-config";
import { createBrowserClient } from "@supabase/ssr";

export function createClient() {
  return createBrowserClient(
    supabasePublicConfig().url,
    supabasePublicConfig().anonKey,
  );
}
