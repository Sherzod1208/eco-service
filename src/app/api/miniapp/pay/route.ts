import type { NextRequest } from "next/server";
import { withMini, json, fail, isMember } from "@/lib/miniapp/server";

const METHODS = ["payme_transfer", "click_transfer", "bank_transfer"] as const;

/** Creates (or reuses) the pending payment request for an apartment + tariff. */
export async function POST(req: NextRequest) {
  return withMini(async ({ sb, customer }) => {
    const b = (await req.json().catch(() => ({}))) as { apartment?: string; tariff?: string; method?: string; acceptTerms?: boolean };
    if (!b.apartment || !b.tariff) return fail("tariff_not_found");
    if (!(await isMember(sb, customer!.id, b.apartment))) return fail("not_a_member", 403);
    const method = METHODS.includes(b.method as (typeof METHODS)[number]) ? b.method : "payme_transfer";
    if (!customer!.accepted_terms_at) {
      if (!b.acceptTerms) return fail("terms_required");
      await sb.from("customers").update({ accepted_terms_at: new Date().toISOString() }).eq("id", customer!.id);
    }
    const { data: id, error } = await sb.rpc("create_payment_request", {
      p_customer_id: customer!.id, p_apartment_id: b.apartment, p_tariff_id: b.tariff, p_method: method, p_comment: "Mini App",
    });
    if (error && !error.message.includes("pending_request_exists")) throw error;
    let requestId = id as string | null;
    if (!requestId) {
      const { data: pr } = await sb.from("payment_requests").select("id").eq("apartment_id", b.apartment).eq("customer_id", customer!.id).eq("status", "pending").limit(1).maybeSingle();
      if (!pr) return fail("pending_request_exists");
      requestId = pr.id;
    }
    const { data: request } = await sb.from("payment_requests").select("id, amount, method, tariff_id, created_at").eq("id", requestId).single();
    return json({ request, existing: !id });
  }, { needCustomer: true, rate: 20 });
}
