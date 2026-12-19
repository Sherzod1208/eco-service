"use server";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { run, check, str, num, opt } from "@/lib/server-action";
import type { ActionState } from "@/lib/action";

const ROLES = ["super_admin", "commercial_manager", "operations_manager", "finance_manager", "worker"] as const;

const createSchema = z.object({
  full_name: z.string().min(3).max(120),
  email: z.string().email(),
  password: z.string().min(8).max(72),
  phone: z.string().max(20).optional(),
  role: z.enum(ROLES),
  base_salary: z.number().int().min(0),
  workload_limit: z.number().int().min(1).max(2000),
  is_reserve: z.boolean(),
});

/** Super admin creates a staff login (Supabase Auth user + profile + employee) in one go. */
export async function createEmployee(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["super_admin"]);
  return run(async () => {
    const input = createSchema.parse({
      full_name: str(fd, "full_name"), email: str(fd, "email").toLowerCase(), password: str(fd, "password"),
      phone: str(fd, "phone") || undefined, role: str(fd, "role"), base_salary: num(fd, "base_salary"),
      workload_limit: num(fd, "workload_limit") || 400, is_reserve: fd.get("is_reserve") === "on",
    });
    const admin = createAdminClient();
    const { data, error } = await admin.auth.admin.createUser({ email: input.email, password: input.password, email_confirm: true });
    if (error) throw new Error(error.message.includes("already") ? "duplicate key" : error.message);
    const sb = await createClient();
    const ins = await sb.from("users").insert({ id: data.user.id, email: input.email, full_name: input.full_name, phone: input.phone, role: input.role });
    if (ins.error) { await admin.auth.admin.deleteUser(data.user.id); throw new Error(ins.error.message); }
    check(await sb.from("employees").insert({
      user_id: data.user.id, full_name: input.full_name, phone: input.phone, position: input.role,
      base_salary: input.base_salary, workload_limit: input.workload_limit, is_reserve: input.is_reserve,
    }));
    return "Xodim va login yaratildi";
  });
}

export async function updateEmployee(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["super_admin", "operations_manager", "finance_manager"]);
  return run(async () => {
    const sb = await createClient();
    check(await sb.from("employees").update({
      full_name: str(fd, "full_name"), phone: opt(fd, "phone"), base_salary: num(fd, "base_salary"),
      workload_limit: num(fd, "workload_limit") || 400, is_reserve: fd.get("is_reserve") === "on",
      telegram_id: opt(fd, "telegram_id") ? Number(str(fd, "telegram_id")) : null, notes: opt(fd, "notes"),
    }).eq("id", str(fd, "id")));
  });
}

/** Blocking is immediate: RLS denies all data on the next request and the auth session is banned. */
export async function setBlocked(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["super_admin"]);
  return run(async () => {
    const userId = str(fd, "user_id");
    const blocked = str(fd, "blocked") === "1";
    const sb = await createClient();
    check(await sb.rpc("set_user_blocked", { p_user_id: userId, p_blocked: blocked, p_reason: opt(fd, "reason") }));
    const admin = createAdminClient();
    const { error } = await admin.auth.admin.updateUserById(userId, { ban_duration: blocked ? "876000h" : "none" });
    if (error) throw new Error(error.message);
    if (blocked) await admin.auth.admin.signOut(userId, "global").catch(() => undefined);
    return blocked ? "Xodim bloklandi, kirish huquqi bekor qilindi" : "Xodim blokdan chiqarildi";
  });
}

export async function changeRole(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["super_admin"]);
  return run(async () => {
    const role = z.enum(ROLES).parse(str(fd, "role"));
    const sb = await createClient();
    check(await sb.from("users").update({ role }).eq("id", str(fd, "user_id")));
    check(await sb.from("employees").update({ position: role }).eq("user_id", str(fd, "user_id")));
  });
}

export async function resetPassword(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["super_admin"]);
  return run(async () => {
    const pwd = z.string().min(8).parse(str(fd, "password"));
    const admin = createAdminClient();
    const { error } = await admin.auth.admin.updateUserById(str(fd, "user_id"), { password: pwd });
    if (error) throw new Error(error.message);
    return "Parol yangilandi";
  });
}

export async function setPermission(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["super_admin"]);
  return run(async () => {
    const sb = await createClient();
    const userId = str(fd, "user_id");
    const perms = fd.getAll("perm").map(String);
    const { data: all } = await sb.from("permissions").select("code");
    const { data: user } = await sb.from("users").select("role").eq("id", userId).single();
    const { data: rp } = await sb.from("role_permissions").select("permission").eq("role", user!.role);
    const defaults = new Set((rp ?? []).map((r) => r.permission));
    check(await sb.from("user_permissions").delete().eq("user_id", userId));
    const overrides = (all ?? []).map((p) => p.code).filter((c) => perms.includes(c) !== defaults.has(c))
      .map((c) => ({ user_id: userId, permission: c, granted: perms.includes(c) }));
    if (overrides.length) check(await sb.from("user_permissions").insert(overrides));
  });
}
