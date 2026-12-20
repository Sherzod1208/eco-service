import type { NextRequest } from "next/server";
import { withMini, json } from "@/lib/miniapp/server";

/** Address picker data: complexes, then buildings of a complex, then entrances/floors of a building. */
export async function GET(req: NextRequest) {
  return withMini(async ({ sb }) => {
    const sp = req.nextUrl.searchParams;
    const complex = sp.get("complex");
    const building = sp.get("building");
    if (building) {
      const [{ data: b }, { data: entrances }] = await Promise.all([
        sb.from("buildings").select("id, number, floors").eq("id", building).maybeSingle(),
        sb.from("entrances").select("number").eq("building_id", building).order("number"),
      ]);
      return json({ building: b, entrances: (entrances ?? []).map((e) => e.number) });
    }
    if (complex) {
      const { data } = await sb.from("buildings").select("id, number, floors").eq("complex_id", complex).order("number");
      return json({ buildings: data ?? [] });
    }
    const { data } = await sb.from("residential_complexes").select("id, name, address, mahalla:mahallas(district:districts(name))").order("name").limit(200);
    return json({
      complexes: (data ?? []).map((c) => ({ id: c.id, name: c.name, address: c.address, district: (c.mahalla as unknown as { district: { name: string } } | null)?.district?.name ?? null })),
    });
  });
}
