"use server";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { run, check, str, num, opt } from "@/lib/server-action";
import type { ActionState } from "@/lib/action";

export async function createBuilding(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["super_admin", "commercial_manager", "operations_manager"]);
  return run(async () => {
    const sb = await createClient();
    const res = check(await sb.rpc("create_building_with_apartments", {
      p_complex_id: str(fd, "complex_id"), p_number: str(fd, "number"), p_floors: num(fd, "floors"),
      p_entrances: num(fd, "entrances"), p_per_floor: num(fd, "per_floor"), p_start_number: num(fd, "start_number") || 1,
      p_has_lift: fd.get("has_lift") === "on",
    })) as { apartments: number };
    return `Bino qo‘shildi: ${res.apartments} ta xonadon yaratildi`;
  });
}

export async function assignEmployee(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["operations_manager"]);
  return run(async () => {
    const sb = await createClient();
    const n = check(await sb.rpc("assign_employee", {
      p_employee_id: str(fd, "employee_id"), p_building_id: str(fd, "building_id"),
      p_entrance_id: opt(fd, "entrance_id"), p_kind: str(fd, "kind") || "worker",
    })) as number;
    return `${n} ta xonadon biriktirildi`;
  });
}

/** Mijoz o'zi kiritgan yangi uy (va uning majmuasi)ni tekshirildi deb belgilaydi. */
export async function confirmBuilding(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["super_admin", "commercial_manager", "operations_manager"]);
  return run(async () => {
    const sb = await createClient();
    const id = str(fd, "building_id");
    const b = check(await sb.from("buildings").update({ needs_review: false }).eq("id", id).select("complex_id").single()) as { complex_id: string };
    check(await sb.from("residential_complexes").update({ needs_review: false }).eq("id", b.complex_id).select("id"));
    return "Tasdiqlandi ✅";
  });
}
