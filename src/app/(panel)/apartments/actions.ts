"use server";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { run, check, str, opt } from "@/lib/server-action";
import { normalizePhone } from "@/lib/format";
import type { ActionState } from "@/lib/action";

const R = ["super_admin", "commercial_manager", "operations_manager"] as const;

export async function updateApartment(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff([...R]);
  return run(async () => {
    const sb = await createClient();
    check(await sb.from("apartments").update({ notes: opt(fd, "notes"), assigned_worker_id: opt(fd, "assigned_worker_id") }).eq("id", str(fd, "id")));
  });
}

/** Adds a family member (or the owner) to an apartment. Same apartment ⇒ one subscription and one daily task. */
export async function addMember(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff([...R]);
  return run(async () => {
    const phone = normalizePhone(str(fd, "phone"));
    if (!phone) throw new Error("Telefon raqami noto‘g‘ri");
    const sb = await createClient();
    let { data: c } = await sb.from("customers").select("id").eq("phone", phone).maybeSingle();
    if (!c) c = check(await sb.from("customers").insert({ full_name: str(fd, "full_name"), phone }).select("id").single());
    const { count } = await sb.from("apartment_members").select("customer_id", { count: "exact", head: true }).eq("apartment_id", str(fd, "apartment_id"));
    check(await sb.from("apartment_members").upsert({ apartment_id: str(fd, "apartment_id"), customer_id: c!.id, is_owner: !count }, { onConflict: "apartment_id,customer_id", ignoreDuplicates: true }));
  });
}

export async function removeMember(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff([...R]);
  return run(async () => {
    const sb = await createClient();
    check(await sb.from("apartment_members").delete().eq("apartment_id", str(fd, "apartment_id")).eq("customer_id", str(fd, "customer_id")));
  });
}

export async function regenerateQr(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["super_admin", "operations_manager"]);
  return run(async () => {
    const sb = await createClient();
    const token = Array.from(crypto.getRandomValues(new Uint8Array(12))).map((b) => b.toString(16).padStart(2, "0")).join("");
    check(await sb.from("apartments").update({ qr_token: token }).eq("id", str(fd, "id")));
    return "Yangi QR-kod yaratildi. Eshikdagi stikerni almashtiring.";
  });
}
