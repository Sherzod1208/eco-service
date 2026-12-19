"use server";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { run, check, str, opt } from "@/lib/server-action";
import type { ActionState } from "@/lib/action";

const R = ["super_admin", "commercial_manager", "operations_manager"] as const;

export async function addDistrict(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff([...R]);
  return run(async () => { const sb = await createClient(); check(await sb.from("districts").insert({ name: str(fd, "name"), city: str(fd, "city") || "Toshkent" })); });
}
export async function addMahalla(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff([...R]);
  return run(async () => {
    const sb = await createClient();
    check(await sb.from("mahallas").insert({ district_id: str(fd, "district_id"), name: str(fd, "name"), chairman_name: opt(fd, "chairman_name"), chairman_phone: opt(fd, "chairman_phone") }));
  });
}
export async function addComplex(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff([...R]);
  return run(async () => {
    const sb = await createClient();
    check(await sb.from("residential_complexes").insert({
      mahalla_id: str(fd, "mahalla_id"), name: str(fd, "name"), address: opt(fd, "address"),
      management_company: opt(fd, "management_company"), management_phone: opt(fd, "management_phone"), waste_point: opt(fd, "waste_point"),
    }));
  });
}
export async function updateComplex(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff([...R]);
  return run(async () => {
    const sb = await createClient();
    check(await sb.from("residential_complexes").update({
      name: str(fd, "name"), address: opt(fd, "address"), management_company: opt(fd, "management_company"),
      management_phone: opt(fd, "management_phone"), waste_point: opt(fd, "waste_point"),
    }).eq("id", str(fd, "id")));
  });
}
