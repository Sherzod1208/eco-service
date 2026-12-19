"use server";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { run, check, str } from "@/lib/server-action";
import { addDays, daysBetween, tashkentToday } from "@/lib/format";
import type { ActionState } from "@/lib/action";

/** Pause keeps remaining days: on resume the end date moves forward by the paused days. */
export async function setSubscriptionState(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["finance_manager"]);
  return run(async () => {
    const sb = await createClient();
    const id = str(fd, "id");
    const action = str(fd, "action");
    const { data: s } = await sb.from("subscriptions").select("status, end_date, paused_at").eq("id", id).single();
    if (!s) throw new Error("not_found");
    if (action === "pause" && s.status === "active") {
      check(await sb.from("subscriptions").update({ status: "paused", paused_at: new Date().toISOString() }).eq("id", id));
    } else if (action === "resume" && s.status === "paused") {
      const pausedDays = s.paused_at ? Math.max(0, daysBetween(s.paused_at.slice(0, 10), tashkentToday())) : 0;
      check(await sb.from("subscriptions").update({ status: "active", paused_at: null, end_date: addDays(s.end_date!, pausedDays) }).eq("id", id));
    } else if (action === "cancel" && s.status !== "cancelled") {
      check(await sb.from("subscriptions").update({ status: "cancelled", cancelled_at: new Date().toISOString() }).eq("id", id));
    } else throw new Error("already_processed");
  });
}
