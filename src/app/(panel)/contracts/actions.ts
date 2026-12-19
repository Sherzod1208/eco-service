"use server";
import { createHash, randomUUID } from "node:crypto";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { run, check, str, num, opt } from "@/lib/server-action";
import type { ActionState } from "@/lib/action";

const MAX = 20 * 1024 * 1024;

async function upload(fd: FormData, folder: string): Promise<string | null> {
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return null;
  if (file.size > MAX) throw new Error("Fayl 20 MB dan katta");
  const ext = (file.name.split(".").pop() ?? "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5);
  const bytes = Buffer.from(await file.arrayBuffer());
  const path = `${folder}/${createHash("sha256").update(bytes).digest("hex").slice(0, 16)}-${randomUUID().slice(0, 8)}.${ext}`;
  const sb = await createClient();
  const { error } = await sb.storage.from("documents").upload(path, bytes, { contentType: file.type || "application/octet-stream" });
  if (error) throw new Error(error.message);
  return path;
}

export async function saveContract(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["commercial_manager", "finance_manager"]);
  return run(async () => {
    const sb = await createClient();
    const path = await upload(fd, "contracts");
    const row: Record<string, unknown> = {
      kind: str(fd, "kind"), number: opt(fd, "number"), title: str(fd, "title"), status: str(fd, "status") || "draft",
      lead_id: opt(fd, "lead_id"), employee_id: opt(fd, "employee_id"), signed_on: opt(fd, "signed_on"), valid_until: opt(fd, "valid_until"),
      amount: num(fd, "amount") || null, notes: opt(fd, "notes"),
    };
    if (path) row.storage_path = path;
    const id = str(fd, "id");
    if (id) check(await sb.from("contracts").update(row).eq("id", id));
    else check(await sb.from("contracts").insert({ ...row, created_by: (await sb.auth.getUser()).data.user?.id }));
  });
}

export async function addEmployeeDocument(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["finance_manager"]);
  return run(async () => {
    const path = await upload(fd, "employees/" + str(fd, "employee_id"));
    if (!path) throw new Error("Faylni tanlang");
    const sb = await createClient();
    check(await sb.from("employee_documents").insert({
      employee_id: str(fd, "employee_id"), doc_type: str(fd, "doc_type"), title: str(fd, "title"), storage_path: path,
      expires_on: opt(fd, "expires_on"), uploaded_by: (await sb.auth.getUser()).data.user?.id,
    }));
  });
}
