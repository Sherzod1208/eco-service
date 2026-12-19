import { NextResponse } from "next/server";
import { getMiniSession } from "@/lib/miniapp-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { addDays, shiftDate, tashkentToday } from "@/lib/format";
import { env } from "@/lib/env";

/** Customer dashboard data for the Mini App. Only the signed-in Telegram user's own records are returned. */
export async function GET() {
  const tgId = await getMiniSession();
  if (!tgId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const sb = createAdminClient();
  const { data: customer } = await sb.from("customers").select("id, full_name, phone, language").eq("telegram_id", tgId).maybeSingle();
  const bot = env().TELEGRAM_BOT_USERNAME;
  if (!customer) return NextResponse.json({ registered: false, bot });
  const { data: members } = await sb.from("apartment_members").select("apartment_id").eq("customer_id", customer.id);
  const ids = (members ?? []).map((m) => m.apartment_id);
  const [{ data: apartments }, { data: tasks }, { data: payments }] = await Promise.all([
    sb.from("apartment_overview").select("id, code, number, floor, entrance_number, building_number, complex_name, subscription_status, start_date, end_date").in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]),
    sb.from("daily_tasks").select("apartment_id, task_date, status, completed_at").in("apartment_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]).gte("task_date", addDays(tashkentToday(), -14)).order("task_date", { ascending: false }),
    sb.from("payment_requests").select("id, created_at, amount, status, reject_reason").eq("customer_id", customer.id).order("created_at", { ascending: false }).limit(10),
  ]);
  return NextResponse.json({ registered: true, bot, today: tashkentToday(), shift: shiftDate(), customer, apartments, tasks, payments });
}
