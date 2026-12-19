import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type AppRole = "super_admin" | "commercial_manager" | "operations_manager" | "finance_manager" | "worker";

export type Profile = {
  id: string;
  email: string;
  full_name: string;
  role: AppRole;
  is_active: boolean;
  language: "uz" | "ru";
  employee_id: string | null;
};

/** The signed-in staff profile, or null. Blocked users get null (and RLS denies them too). */
export const getProfile = cache(async (): Promise<Profile | null> => {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (!userId) return null;
  const { data } = await supabase
    .from("users")
    .select("id, email, full_name, role, is_active, language, employees(id)")
    .eq("id", userId)
    .maybeSingle();
  if (!data || !data.is_active) return null;
  const emp = (data as unknown as { employees: { id: string }[] | { id: string } | null }).employees;
  const employee_id = Array.isArray(emp) ? emp[0]?.id ?? null : emp?.id ?? null;
  return {
    id: data.id, email: data.email, full_name: data.full_name, role: data.role as AppRole,
    is_active: data.is_active, language: data.language as "uz" | "ru", employee_id,
  };
});

export async function requireStaff(roles?: AppRole[]): Promise<Profile> {
  const profile = await getProfile();
  if (!profile) redirect("/login");
  if (roles && profile.role !== "super_admin" && !roles.includes(profile.role)) {
    redirect(profile.role === "worker" ? "/worker" : "/dashboard?denied=1");
  }
  return profile;
}

export const ROLE_HOME: Record<AppRole, string> = {
  super_admin: "/dashboard",
  commercial_manager: "/dashboard",
  operations_manager: "/dashboard",
  finance_manager: "/dashboard",
  worker: "/worker",
};
