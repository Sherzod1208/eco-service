"use client";
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/** Re-renders the server page when rows of a table change (Supabase Realtime, RLS-filtered). */
export function LiveRefresh({ table }: { table: string }) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const sb = createClient();
    const ch = sb.channel("live-" + table)
      .on("postgres_changes", { event: "*", schema: "public", table }, () => {
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => router.refresh(), 800);
      })
      .subscribe();
    return () => { sb.removeChannel(ch); };
  }, [table, router]);
  return null;
}
