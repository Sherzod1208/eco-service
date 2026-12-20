import type { NextRequest } from "next/server";
import { withMini, json, fail, must } from "@/lib/miniapp/server";

/** Links the customer to an apartment (created on the fly inside a served building). */
export async function POST(req: NextRequest) {
  return withMini(async ({ sb, customer }) => {
    const b = (await req.json().catch(() => ({}))) as { building?: string; entrance?: number; floor?: number; number?: string };
    if (!b.building || !b.entrance || !b.floor || !b.number) return fail("invalid_apartment_number");
    const id = must(await sb.rpc("bot_register_apartment", {
      p_customer_id: customer!.id, p_building_id: b.building, p_entrance_number: Number(b.entrance), p_floor: Number(b.floor), p_number: String(b.number).slice(0, 8),
    }));
    return json({ apartment_id: id });
  }, { needCustomer: true, rate: 20 });
}
