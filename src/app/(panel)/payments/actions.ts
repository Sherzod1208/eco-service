"use server";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { run, check, str, opt } from "@/lib/server-action";
import type { ActionState } from "@/lib/action";

export async function approvePayment(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["finance_manager"]);
  return run(async () => {
    const sb = await createClient();
    check(await sb.rpc("approve_payment_request", {
      p_request_id: str(fd, "id"), p_transaction_ref: str(fd, "transaction_ref"), p_paid_on: opt(fd, "paid_on"),
    }));
    return "To‘lov tasdiqlandi, abonement faollashdi";
  }, { notify: true });
}

export async function rejectPayment(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["finance_manager"]);
  return run(async () => {
    const sb = await createClient();
    check(await sb.rpc("reject_payment_request", { p_request_id: str(fd, "id"), p_reason: str(fd, "reason") }));
    return "To‘lov rad etildi, mijozga sabab yuborildi";
  }, { notify: true });
}
