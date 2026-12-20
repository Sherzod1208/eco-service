import Link from "next/link";
import { notFound } from "next/navigation";
import { QrCode, MapPin } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { daysBetween, tashkentToday } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { BuildingGrid, type GridApartment } from "./building-grid";

export default async function BuildingDetail({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff(["super_admin", "commercial_manager", "operations_manager"]);
  const { id } = await params;
  const sb = await createClient();
  const today = tashkentToday();

  const { data: b } = await sb
    .from("buildings")
    .select("id, number, floors, has_lift, address, complex:residential_complexes(id, name, waste_point)")
    .eq("id", id)
    .maybeSingle();
  if (!b) notFound();

  const [{ data: apts }, { data: tasks }, { data: members }] = await Promise.all([
    sb.from("apartment_overview")
      .select("id, code, number, floor, entrance_number, subscription_status, end_date, worker_name")
      .eq("building_id", id),
    sb.from("daily_tasks")
      .select("apartment_id, status, completed_at, employee:employees!daily_tasks_employee_id_fkey(full_name), apartment:apartments!inner(building_id)")
      .eq("apartment.building_id", id)
      .eq("task_date", today),
    sb.from("apartment_members")
      .select("apartment_id, is_owner, customer:customers(id, full_name, phone), apartment:apartments!inner(building_id)")
      .eq("apartment.building_id", id),
  ]);

  const taskOf = new Map((tasks ?? []).map((t) => [t.apartment_id, t]));
  const ownerOf = new Map<string, { id: string; full_name: string; phone: string | null }>();
  for (const m of members ?? []) {
    const c = m.customer as unknown as { id: string; full_name: string; phone: string | null } | null;
    if (c && (m.is_owner || !ownerOf.has(m.apartment_id))) ownerOf.set(m.apartment_id, c);
  }

  const list: GridApartment[] = (apts ?? []).map((a) => {
    const t = taskOf.get(a.id!);
    const emp = t?.employee as unknown as { full_name: string } | null;
    return {
      id: a.id!,
      code: a.code!,
      number: a.number!,
      floor: a.floor!,
      entrance: a.entrance_number!,
      status: (a.subscription_status as GridApartment["status"]) ?? null,
      endDate: a.end_date,
      daysLeft: a.end_date ? daysBetween(today, a.end_date) : null,
      worker: a.worker_name,
      today: t ? { status: t.status, at: t.completed_at, by: emp?.full_name ?? null } : null,
      customer: ownerOf.get(a.id!) ?? null,
    };
  });

  const complex = b.complex as unknown as { id: string; name: string; waste_point: string | null };
  const entrances = [...new Set(list.map((a) => a.entrance))].sort((x, y) => x - y);
  const workers = [...new Set(list.map((a) => a.worker).filter(Boolean))] as string[];

  return (
    <div className="animate-fade-up">
      <p className="text-sm text-muted">
        <Link href="/buildings" className="hover:underline">Binolar</Link> › {complex.name} › <span className="font-semibold text-info">{b.number}-uy</span>
      </p>
      <div className="mb-6 mt-1 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-[28px]">
            {b.number}-uy · {b.floors} qavat · {entrances.length} pod’yezd · {list.length} xonadon
          </h1>
          <p className="mt-1 text-sm text-muted">
            {b.has_lift ? "Lift bor" : "Liftsiz"}
            {complex.waste_point ? ` · Chiqindi nuqtasi: ${complex.waste_point}` : ""}
            {workers.length ? ` · Ishchi: ${workers.join(", ")}` : " · Ishchi biriktirilmagan"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline"><Link href={`/map?building=${b.id}`}><MapPin /> Xaritada</Link></Button>
          <Button asChild variant="outline"><Link href={`/buildings/${b.id}/qr`}><QrCode /> QR ({list.length})</Link></Button>
        </div>
      </div>
      <BuildingGrid apartments={list} floors={b.floors} entrances={entrances} />
    </div>
  );
}
