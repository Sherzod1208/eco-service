"use server";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { run, check, str, num, opt } from "@/lib/server-action";
import type { ActionState } from "@/lib/action";

export async function addExpense(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["finance_manager"]);
  return run(async () => {
    const amount = num(fd, "amount");
    if (amount <= 0) throw new Error("Summa noto‘g‘ri");
    const sb = await createClient();
    check(await sb.from("expenses").insert({ spent_on: str(fd, "spent_on"), category: str(fd, "category"), amount, description: opt(fd, "description"), created_by: (await sb.auth.getUser()).data.user?.id }));
  });
}
export async function addIncome(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["finance_manager"]);
  return run(async () => {
    const amount = num(fd, "amount");
    if (amount <= 0) throw new Error("Summa noto‘g‘ri");
    const sb = await createClient();
    check(await sb.from("income_records").insert({ received_on: str(fd, "received_on"), category: str(fd, "category"), amount, description: opt(fd, "description"), created_by: (await sb.auth.getUser()).data.user?.id }));
  });
}
/** Financial rows are never deleted: they are voided with a reason (audit-logged). */
export async function voidRecord(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["finance_manager"]);
  return run(async () => {
    const table = str(fd, "table") === "income" ? "income_records" : "expenses";
    const reason = str(fd, "reason");
    if (reason.length < 3) throw new Error("reason_required");
    const sb = await createClient();
    const patch: Record<string, unknown> = { is_void: true, void_reason: reason };
    if (table === "expenses") patch.voided_by = (await sb.auth.getUser()).data.user?.id;
    check(await sb.from(table).update(patch).eq("id", str(fd, "id")).eq("is_void", false));
  });
}
