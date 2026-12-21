import type { NextRequest } from "next/server";
import { withMini, json, fail } from "@/lib/miniapp/server";

/** Language change, or an address request when the customer's complex is not served yet. */
export async function POST(req: NextRequest) {
  return withMini(async ({ sb, customer }) => {
    const b = (await req.json().catch(() => ({}))) as { language?: string; leadAddress?: string; lat?: unknown; lng?: unknown };
    if (b.language) {
      const { error } = await sb.from("customers").update({ language: b.language === "ru" ? "ru" : "uz" }).eq("id", customer!.id);
      if (error) throw error;
      return json({ ok: true });
    }
    const address = (b.leadAddress ?? "").trim().slice(0, 500);
    const lat = typeof b.lat === "number" && Math.abs(b.lat) <= 90 ? b.lat : null;
    const lng = typeof b.lng === "number" && Math.abs(b.lng) <= 180 ? b.lng : null;
    const hasLoc = lat !== null && lng !== null;
    if (address.length < 3 && !hasLoc) return fail("text_required");
    const map = hasLoc ? `\nXarita: https://yandex.uz/maps/?pt=${lng!.toFixed(6)},${lat!.toFixed(6)}&z=17&l=map` : "";
    const { error } = await sb.from("crm_leads").insert({ org_type: "individual", name: customer!.full_name, phone: customer!.phone, notes: `Mini App so‘rovi: ${address || "(faqat joylashuv)"}${map}` });
    if (error) throw error;
    return json({ ok: true });
  }, { needCustomer: true, rate: 10 });
}
