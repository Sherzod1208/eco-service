import { withMini, json } from "@/lib/miniapp/server";
import { addDays, shiftDate, tashkentToday } from "@/lib/format";
import { env } from "@/lib/env";

const NONE = ["00000000-0000-0000-0000-000000000000"];

/** Everything the Mini App needs in one call. Only the signed-in Telegram user's own records are returned. */
export async function GET() {
  return withMini(async ({ sb, customer }) => {
    const bot = env().TELEGRAM_BOT_USERNAME;
    const [{ data: tariffs }, { data: settings }] = await Promise.all([
      sb.from("tariffs").select("id, name_uz, name_ru, type, price, duration_days, max_bags, max_weight_kg, rules_uz, rules_ru").eq("is_active", true).order("sort_order").order("price"),
      sb.from("system_settings").select("key, value").in("key", ["payment_requisites", "company"]),
    ]);
    const setting = (k: string) => ((settings ?? []).find((s) => s.key === k)?.value ?? {}) as Record<string, string>;
    const base = { bot, today: tashkentToday(), shift: shiftDate(), tariffs: tariffs ?? [], requisites: setting("payment_requisites"), company: setting("company") };
    if (!customer) return json({ ...base, registered: false });

    const { data: members } = await sb.from("apartment_members").select("apartment_id").eq("customer_id", customer.id);
    const ids = (members ?? []).map((m) => m.apartment_id);
    const aptIds = ids.length ? ids : NONE;
    const [{ data: apartments }, { data: tasks }, { data: payments }] = await Promise.all([
      sb.from("apartment_overview")
        .select("id, code, number, floor, entrance_number, building_number, complex_name, subscription_status, start_date, end_date, tariff_id")
        .in("id", aptIds),
      sb.from("daily_tasks")
        .select("apartment_id, task_date, status, problem, completed_at, qr_verified, geo_verified, employee:employees!daily_tasks_employee_id_fkey(full_name)")
        .in("apartment_id", aptIds).gte("task_date", addDays(tashkentToday(), -30)).order("task_date", { ascending: false }),
      sb.from("payment_requests")
        .select("id, apartment_id, tariff_id, created_at, amount, method, status, reject_reason, receipts:payment_receipts(id)")
        .eq("customer_id", customer.id).order("created_at", { ascending: false }).limit(20),
    ]);
    return json({
      ...base,
      registered: true,
      customer: { full_name: customer.full_name, phone: customer.phone, language: customer.language, accepted_terms: !!customer.accepted_terms_at },
      apartments: apartments ?? [],
      tasks: (tasks ?? []).map((t) => {
        const emp = t.employee as unknown as { full_name: string } | null;
        return { apartment_id: t.apartment_id, task_date: t.task_date, status: t.status, problem: t.problem, completed_at: t.completed_at, qr_verified: t.qr_verified || t.geo_verified, worker: emp?.full_name ?? null };
      }),
      payments: (payments ?? []).map((p) => ({ ...p, receipts: undefined, has_receipt: ((p.receipts as unknown[]) ?? []).length > 0 })),
    });
  });
}
