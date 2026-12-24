import { after, type NextRequest } from "next/server";
import { locateBuilding } from "@/lib/geocode";
import { withMini, json, fail, must } from "@/lib/miniapp/server";

type Manual = { district?: string; complex?: string; house?: string; entrance?: number; floor?: number; number?: string; lat?: number; lng?: number };
const coord = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= max ? v : null);

/**
 * Links the customer to an apartment.
 * - Known building: { building, entrance, floor, number }
 * - Self-registered address: { manual: { district, complex, house, entrance, floor, number, lat?, lng? } } —
 *   missing district/complex/building are created automatically and flagged for staff review.
 */
export async function POST(req: NextRequest) {
  return withMini(async ({ sb, customer }) => {
    const b = (await req.json().catch(() => ({}))) as { building?: string; entrance?: number; floor?: number; number?: string; manual?: Manual };
    if (b.manual) {
      const m = b.manual;
      if (!m.district?.trim()) return fail("district_required");
      if (!m.complex?.trim()) return fail("complex_required");
      if (!m.house?.trim()) return fail("invalid_house_number");
      if (!m.entrance || !m.floor || !m.number) return fail("invalid_apartment_number");
      const id = must(await sb.rpc("self_register_address", {
        p_customer_id: customer!.id,
        p_district: String(m.district).trim().slice(0, 60),
        p_complex: String(m.complex).trim().slice(0, 120),
        p_house: String(m.house).trim().toUpperCase().slice(0, 10),
        p_entrance: Number(m.entrance), p_floor: Number(m.floor), p_number: String(m.number).trim().slice(0, 8),
        p_lat: coord(m.lat, 90), p_lng: coord(m.lng, 180),
      }));
      // Joylashuv yuborilmagan bo'lsa, uyni manzil yozuvidan xaritaga topib qo'yamiz (javobni kutdirmasdan)
      if (coord(m.lat, 90) === null) {
        after(async () => {
          const { data } = await sb.from("apartments").select("building_id").eq("id", id).maybeSingle();
          if (data?.building_id) await locateBuilding(sb, data.building_id).catch(() => null);
        });
      }
      return json({ apartment_id: id });
    }
    if (!b.building || !b.entrance || !b.floor || !b.number) return fail("invalid_apartment_number");
    const id = must(await sb.rpc("bot_register_apartment", {
      p_customer_id: customer!.id, p_building_id: b.building, p_entrance_number: Number(b.entrance), p_floor: Number(b.floor), p_number: String(b.number).slice(0, 8),
    }));
    return json({ apartment_id: id });
  }, { needCustomer: true, rate: 20 });
}
