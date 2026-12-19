import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getLang } from "@/lib/i18n/server";
import { monthStart, shiftDate } from "@/lib/format";
import { WorkerApp, type WorkerTask, type BlockedApartment } from "./worker-app";

export default async function WorkerPage() {
  const profile = await requireStaff(["worker"]);
  const lang = await getLang();
  const supabase = await createClient();
  const date = shiftDate();
  const empId = profile.employee_id!;

  const [{ data: tasks }, { data: att }, { data: blocked }, { data: rule }, { data: monthDone }] = await Promise.all([
    supabase.from("daily_tasks")
      .select("id, status, problem, note, sort_key, completed_at, apartment:apartments(id, code, number, floor, qr_token, building:buildings(number, complex:residential_complexes(name, waste_point)), entrance:entrances(number))")
      .eq("employee_id", empId).eq("task_date", date).order("sort_key"),
    supabase.from("attendance").select("check_in_at, check_out_at, status").eq("employee_id", empId).eq("work_date", date).maybeSingle(),
    supabase.from("apartment_overview").select("id, code, number, floor, building_number, entrance_number, complex_name, subscription_status, end_date, sort_key")
      .eq("assigned_worker_id", empId).in("subscription_status", ["expired", "pending_payment", "paused"]).order("sort_key"),
    supabase.from("kpi_rules").select("rate_per_apartment").eq("role", "worker").eq("is_active", true).maybeSingle(),
    supabase.from("daily_tasks").select("apartment_id").eq("employee_id", empId).gte("task_date", monthStart(date)).in("status", ["done", "not_placed"]),
  ]);

  const kpiApartments = new Set((monthDone ?? []).map((r) => r.apartment_id)).size;
  return (
    <WorkerApp
      lang={lang}
      employeeId={empId}
      name={profile.full_name}
      date={date}
      initialTasks={(tasks ?? []) as unknown as WorkerTask[]}
      blocked={(blocked ?? []) as BlockedApartment[]}
      attendance={att ?? null}
      kpi={{ apartments: kpiApartments, rate: Number(rule?.rate_per_apartment ?? 5000) }}
    />
  );
}
