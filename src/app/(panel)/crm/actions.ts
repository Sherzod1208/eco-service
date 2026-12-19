"use server";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { run, check, str, num, opt } from "@/lib/server-action";
import type { ActionState } from "@/lib/action";

export async function saveLead(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["commercial_manager"]);
  return run(async () => {
    const sb = await createClient();
    const me = (await sb.auth.getUser()).data.user?.id;
    const row = {
      org_type: str(fd, "org_type"), name: str(fd, "name"), contact_person: opt(fd, "contact_person"), phone: opt(fd, "phone"),
      email: opt(fd, "email"), district_id: opt(fd, "district_id"), potential_apartments: num(fd, "potential_apartments") || null,
      next_contact_at: opt(fd, "next_contact_at"), notes: opt(fd, "notes"),
    };
    const id = str(fd, "id");
    if (id) check(await sb.from("crm_leads").update(row).eq("id", id));
    else {
      const lead = check(await sb.from("crm_leads").insert({ ...row, owner_id: me }).select("id").single()) as { id: string };
      check(await sb.from("crm_activities").insert({ lead_id: lead.id, kind: "note", body: "Lead yaratildi", created_by: me }));
    }
  });
}

export async function moveLead(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["commercial_manager"]);
  return run(async () => {
    const sb = await createClient();
    const id = str(fd, "id"), to = str(fd, "status");
    const { data: lead } = await sb.from("crm_leads").select("status").eq("id", id).single();
    check(await sb.from("crm_leads").update({ status: to, rejection_reason: to === "rejected" ? opt(fd, "body") : null }).eq("id", id));
    check(await sb.from("crm_activities").insert({ lead_id: id, kind: "status_change", body: str(fd, "body") || "Status o‘zgardi", from_status: lead?.status, to_status: to, created_by: (await sb.auth.getUser()).data.user?.id }));
  });
}

export async function addActivity(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["commercial_manager"]);
  return run(async () => {
    const sb = await createClient();
    check(await sb.from("crm_activities").insert({ lead_id: str(fd, "lead_id"), kind: str(fd, "kind"), body: str(fd, "body"), created_by: (await sb.auth.getUser()).data.user?.id }));
  });
}
