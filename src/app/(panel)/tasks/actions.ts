"use server";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { run, check, str, opt } from "@/lib/server-action";
import type { ActionState } from "@/lib/action";

export async function generateTasks(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["operations_manager"]);
  return run(async () => {
    const sb = await createClient();
    const r = check(await sb.rpc("generate_daily_tasks", { p_date: opt(fd, "date") })) as { created: number; unassigned: number };
    return `${r.created} ta yangi vazifa ochildi${r.unassigned ? `, ${r.unassigned} ta xonadonga xodim biriktirilmagan` : ""}`;
  });
}

export async function reassignTasks(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["operations_manager"]);
  return run(async () => {
    const sb = await createClient();
    const n = check(await sb.rpc("reassign_tasks", { p_from: str(fd, "from"), p_to: str(fd, "to"), p_date: opt(fd, "date") })) as number;
    return `${n} ta vazifa zaxira xodimga o‘tkazildi`;
  });
}

export async function reviewTask(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["operations_manager"]);
  return run(async () => {
    const sb = await createClient();
    check(await sb.rpc("manager_review_task", { p_task_id: str(fd, "id"), p_accept: str(fd, "accept") === "1", p_note: opt(fd, "note") }));
  });
}

export async function markAttendance(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["operations_manager"]);
  return run(async () => {
    const sb = await createClient();
    const me = (await sb.auth.getUser()).data.user?.id;
    check(await sb.from("attendance").upsert({ employee_id: str(fd, "employee_id"), work_date: str(fd, "date"), status: str(fd, "status"), marked_by: me }, { onConflict: "employee_id,work_date" }));
  });
}

export async function updateComplaint(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["operations_manager", "commercial_manager"]);
  return run(async () => {
    const sb = await createClient();
    const status = str(fd, "status");
    const me = (await sb.auth.getUser()).data.user?.id;
    check(await sb.from("complaints").update({
      status, resolution: opt(fd, "resolution"), assigned_to: me,
      resolved_at: ["resolved", "rejected"].includes(status) ? new Date().toISOString() : null,
    }).eq("id", str(fd, "id")));
  });
}
