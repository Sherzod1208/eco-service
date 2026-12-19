"use client";
import { useEffect, useState, useCallback } from "react";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { Bell, CheckCheck } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

type N = { id: string; title: string | null; body: string; type: string; created_at: string; read_at: string | null };

/** Live in-app notifications for the signed-in staff member (Supabase Realtime + RLS). */
export function Notifications({ userId }: { userId: string }) {
  const [items, setItems] = useState<N[]>([]);
  const load = useCallback(async () => {
    const sb = createClient();
    const { data } = await sb.from("notifications").select("id,title,body,type,created_at,read_at")
      .eq("user_id", userId).order("created_at", { ascending: false }).limit(30);
    setItems((data as N[]) ?? []);
  }, [userId]);

  useEffect(() => {
    // initial fetch from Supabase (external system); realtime keeps it fresh afterwards
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const sb = createClient();
    const ch = sb.channel("notif-" + userId)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, (p) => {
        const n = p.new as N;
        setItems((prev) => [n, ...prev].slice(0, 30));
        toast(n.title ?? "ECO SERVICE", { description: n.body });
      })
      .subscribe();
    return () => { sb.removeChannel(ch); };
  }, [userId, load]);

  const unread = items.filter((i) => !i.read_at).length;
  const markAll = async () => {
    const sb = createClient();
    await sb.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", userId).is("read_at", null);
    load();
  };

  return (
    <Dropdown.Root>
      <Dropdown.Trigger asChild>
        <Button variant="outline" size="icon" className="relative" aria-label="Notifications">
          <Bell />
          {unread > 0 && <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-danger px-1 text-[10px] font-extrabold text-white">{unread > 99 ? "99+" : unread}</span>}
        </Button>
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content align="end" sideOffset={8} className="z-50 w-[min(92vw,380px)] overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="text-sm font-bold">Bildirishnomalar</p>
            <button onClick={markAll} className="flex items-center gap-1 text-xs font-semibold text-info hover:underline"><CheckCheck className="size-3.5" /> O‘qildi</button>
          </div>
          <div className="max-h-[60vh] overflow-y-auto">
            {items.length === 0 && <p className="p-6 text-center text-sm text-muted">Bildirishnoma yo‘q</p>}
            {items.map((n) => (
              <div key={n.id} className={cn("border-b border-line/60 px-4 py-3 last:border-0", !n.read_at && "bg-lime/10")}>
                <p className="text-sm font-semibold">{n.title ?? n.type}</p>
                <p className="text-xs text-muted">{n.body}</p>
                <p className="mt-1 text-[10px] text-muted/80">{formatDateTime(n.created_at)}</p>
              </div>
            ))}
          </div>
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
