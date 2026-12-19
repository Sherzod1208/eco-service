"use server";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { run, check, str, num } from "@/lib/server-action";
import type { ActionState } from "@/lib/action";

export async function calculateKpi(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["finance_manager"]);
  return run(async () => {
    const sb = await createClient();
    const n = check(await sb.rpc("calculate_kpi", { p_month: str(fd, "month") + "-01" })) as number;
    return `${n} ta xodim uchun KPI hisoblandi (tasdiqlanganlar o‘zgarmaydi)`;
  });
}
export async function adjustKpi(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["finance_manager"]);
  return run(async () => { const sb = await createClient(); check(await sb.rpc("adjust_kpi", { p_record_id: str(fd, "id"), p_adjustment: num(fd, "adjustment"), p_reason: str(fd, "reason") })); });
}
export async function approveKpi(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["finance_manager"]);
  return run(async () => { const sb = await createClient(); check(await sb.rpc("approve_kpi", { p_record_id: str(fd, "id") })); return "KPI tasdiqlandi, oylik qoralamasi yaratildi"; });
}
export async function approvePayroll(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["finance_manager"]);
  return run(async () => { const sb = await createClient(); check(await sb.rpc("approve_payroll", { p_payroll_id: str(fd, "id") })); });
}
export async function payPayroll(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["finance_manager"]);
  return run(async () => { const sb = await createClient(); check(await sb.rpc("mark_payroll_paid", { p_payroll_id: str(fd, "id") })); return "To‘landi, xarajatlarga yozildi"; });
}
export async function saveKpiRule(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["super_admin"]);
  return run(async () => {
    const sb = await createClient();
    check(await sb.from("kpi_rules").update({
      rate_per_apartment: num(fd, "rate_per_apartment"), min_completion_rate: num(fd, "min_completion_rate"),
      quality_coefficient_enabled: fd.get("quality_coefficient_enabled") === "on", bonus_amount: num(fd, "bonus_amount"),
      bonus_threshold_rate: num(fd, "bonus_threshold_rate"), rule_text: str(fd, "rule_text") || null,
      updated_by: (await sb.auth.getUser()).data.user?.id,
    }).eq("id", str(fd, "id")));
  });
}
