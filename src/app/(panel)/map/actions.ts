"use server";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { run, check } from "@/lib/server-action";
import type { ActionState } from "@/lib/action";
import { locateBuilding, searchPlace, suggestPlaces, resolveUri } from "@/lib/geocode";

function coords(lat: number, lng: number) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new Error("invalid_location");
  return { lat: Math.round(lat * 1e7) / 1e7, lng: Math.round(lng * 1e7) / 1e7 };
}

export async function setLocation(kind: "building" | "complex", id: string, lat: number, lng: number): Promise<ActionState> {
  await requireStaff(["super_admin", "commercial_manager", "operations_manager"]);
  return run(async () => {
    const sb = await createClient();
    const table = kind === "building" ? "buildings" : "residential_complexes";
    const rows = check(await sb.from(table).update(coords(lat, lng)).eq("id", id).select("id"));
    if (!rows?.length) throw new Error("not_found");
    return kind === "building" ? "Uy xaritaga joylandi" : "Majmua joyi saqlandi";
  });
}

/** Joyi yo'q uyni manzil yozuvidan avtomatik topadi (OpenStreetMap). */
export async function autoLocate(buildingId: string): Promise<{ level: "house" | "complex" | "district"; lat: number; lng: number } | null> {
  await requireStaff(["super_admin", "commercial_manager", "operations_manager"]);
  const sb = await createClient();
  return locateBuilding(sb, buildingId);
}

/** Xaritadagi qidiruv: manzil yoki majmua nomi bo'yicha joy topadi. */
export async function findPlace(q: string) {
  await requireStaff();
  return searchPlace(q);
}

/** Qidiruv qutisiga yozilayotganda takliflar. */
export async function suggest(q: string) {
  await requireStaff();
  return suggestPlaces(q);
}

/** Tanlangan taklifning joyi. */
export async function resolvePlace(uri: string) {
  await requireStaff();
  return resolveUri(uri);
}
