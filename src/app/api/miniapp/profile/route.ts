import type { NextRequest } from "next/server";
import { withMini, json, fail } from "@/lib/miniapp/server";

/** Language change, or an address request when the customer's complex is not served yet. */
export async function POST(req: NextRequest) {
  return withMini(async ({ sb, customer }) => {
    const b = (await req.json().catch(() => ({}))) as { language?: string; leadAddress?: string };
    if (b.language) {
      const { error } = await sb.from("customers").update({ language: b.language === "ru" ? "ru" : "uz" }).eq("id", customer!.id);
      if (error) throw error;
      return json({ ok: true });
    }
    const address = (b.leadAddress ?? "").trim().slice(0, 500);
    if (address.length < 3) return fail("text_required");
    const { error } = await sb.from("crm_leads").insert({ org_type: "individual", name: customer!.full_name, phone: customer!.phone, notes: `Mini App so‘rovi: ${address}` });
    if (error) throw error;
    return json({ ok: true });
  }, { needCustomer: true, rate: 10 });
}
