import { preconnect } from "react-dom";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { tashkentToday } from "@/lib/format";
import { MapView, type MapBuilding, type MapComplex } from "./map-view";

export const metadata = { title: "Xarita 3D · ECO SERVICE" };

export default async function MapPage({ searchParams }: { searchParams: Promise<{ building?: string }> }) {
  preconnect("https://tiles.openfreemap.org", { crossOrigin: "anonymous" });
  const me = await requireStaff(["super_admin", "commercial_manager", "operations_manager"]);
  const { building } = await searchParams;
  const sb = await createClient();
  const today = tashkentToday();

  const [{ data: complexes }, { data: buildings }, { data: apts }, { data: tasks }] = await Promise.all([
    sb.from("residential_complexes").select("id, name, lat, lng, mahalla:mahallas(name, district:districts(name))").order("name"),
    sb.from("buildings").select("id, complex_id, number, floors, lat, lng, entrances(id)").order("number"),
    sb.from("apartment_overview").select("building_id, subscription_status, worker_name"),
    sb.from("daily_tasks").select("status, apartment:apartments!inner(building_id)").eq("task_date", today),
  ]);

  const agg = new Map<string, { flats: number; active: number; pending: number; expired: number; workers: Set<string> }>();
  for (const a of apts ?? []) {
    const g = agg.get(a.building_id!) ?? { flats: 0, active: 0, pending: 0, expired: 0, workers: new Set<string>() };
    g.flats++;
    if (a.subscription_status === "active") g.active++;
    if (a.subscription_status === "pending_payment") g.pending++;
    if (a.subscription_status === "expired") g.expired++;
    if (a.worker_name) g.workers.add(a.worker_name);
    agg.set(a.building_id!, g);
  }
  const todayAgg = new Map<string, { total: number; done: number }>();
  for (const t of tasks ?? []) {
    const bid = (t.apartment as unknown as { building_id: string }).building_id;
    const g = todayAgg.get(bid) ?? { total: 0, done: 0 };
    g.total++;
    if (t.status === "done") g.done++;
    todayAgg.set(bid, g);
  }

  const list: MapBuilding[] = (buildings ?? []).map((b) => {
    const g = agg.get(b.id);
    const t = todayAgg.get(b.id);
    return {
      id: b.id,
      complexId: b.complex_id,
      number: b.number,
      floors: b.floors,
      entrances: (b.entrances as unknown as { id: string }[]).length,
      lat: b.lat,
      lng: b.lng,
      flats: g?.flats ?? 0,
      active: g?.active ?? 0,
      pending: g?.pending ?? 0,
      expired: g?.expired ?? 0,
      workers: [...(g?.workers ?? [])],
      todayTotal: t?.total ?? 0,
      todayDone: t?.done ?? 0,
    };
  });

  const cx: MapComplex[] = (complexes ?? []).map((c) => {
    const m = c.mahalla as unknown as { name: string; district: { name: string } | null } | null;
    return { id: c.id, name: c.name, district: m?.district?.name ?? m?.name ?? "", lat: c.lat, lng: c.lng };
  });

  return <MapView complexes={cx} buildings={list} initialBuilding={building ?? null} canEdit={me.role !== "finance_manager"} />;
}
