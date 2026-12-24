import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Manzil yozuvidan xaritadagi joyni topish (OpenStreetMap Nominatim, kalitsiz).
 * Nominatim qoidasi: soniyasiga ko'pi bilan 1 so'rov, ilova nomi User-Agent'da.
 */
const UA = "EcoService/1.0 (waste pickup management)";
// Toshkent atrofi: natija shu chegaradan tashqarida bo'lsa qabul qilinmaydi
const BOX = { minLng: 69.05, maxLng: 69.55, minLat: 41.15, maxLat: 41.48 };

const RU: Record<string, string> = {
  bektemir: "Бектемир", chilonzor: "Чиланзар", mirobod: "Мирабад", "mirzo ulug'bek": "Мирзо-Улугбек",
  olmazor: "Алмазар", sergeli: "Сергели", shayxontohur: "Шайхантахур", uchtepa: "Учтепа",
  yakkasaroy: "Яккасарай", yangihayot: "Янгихаят", yashnobod: "Яшнабад", yunusobod: "Юнусабад",
};
const norm = (s: string) => s.toLowerCase().replace(/[‘’ʻʼ`]/g, "'").trim();

type Hit = { lat: number; lng: number; house: boolean };
export type GeoResult = { level: "house" | "complex" | "district"; lat: number; lng: number };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let last = 0;

async function search(q: string): Promise<Hit | null> {
  const wait = last + 1100 - Date.now();
  if (wait > 0) await sleep(wait);
  last = Date.now();
  const u = new URL("https://nominatim.openstreetmap.org/search");
  u.search = new URLSearchParams({
    q, format: "jsonv2", addressdetails: "1", limit: "3", countrycodes: "uz", "accept-language": "uz,ru",
    viewbox: `${BOX.minLng},${BOX.maxLat},${BOX.maxLng},${BOX.minLat}`, bounded: "1",
  }).toString();
  try {
    const r = await fetch(u, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(6000), cache: "no-store" });
    if (!r.ok) return null;
    const rows = (await r.json()) as { lat: string; lon: string; address?: { house_number?: string } }[];
    for (const row of rows) {
      const lat = Number(row.lat), lng = Number(row.lon);
      if (lat < BOX.minLat || lat > BOX.maxLat || lng < BOX.minLng || lng > BOX.maxLng) continue;
      return { lat, lng, house: !!row.address?.house_number };
    }
  } catch {
    /* tarmoq xatosi — keyingi variantga o'tamiz */
  }
  return null;
}

/** Yandex Geocoder (kalit bo'lsa). Majmua nomlarini ham yaxshi topadi: "Yunusobod Manzara". */
type YaHit = { lat: number; lng: number; house: boolean; kind: string; name: string; address: string };
let yaIssue: string | null = null;
const yaKey = (name: string) => process.env[name]?.trim() || null;

async function yandexList(params: Record<string, string>): Promise<YaHit[] | null> {
  const key = yaKey("YANDEX_GEOCODER_KEY");
  if (!key) {
    yaIssue = "no_key";
    return null;
  }
  const qs = new URLSearchParams({ apikey: key, format: "json", lang: "ru_RU", results: "6", ...params }).toString();
  try {
    let r = await fetch(`https://geocode-maps.yandex.ru/v1/?${qs}`, { signal: AbortSignal.timeout(6000), cache: "no-store" });
    // ba'zi kalitlar eski manzilda ishlaydi — shuni ham sinab ko'ramiz
    if (r.status === 403 || r.status === 401) {
      const r2 = await fetch(`https://geocode-maps.yandex.ru/1.x/?${qs}`, { signal: AbortSignal.timeout(6000), cache: "no-store" });
      if (r2.ok) r = r2;
    }
    if (!r.ok) {
      const body = (await r.text().catch(() => "")).slice(0, 300);
      console.error("[geocode] yandex", r.status, body);
      // Yandex xabarini ko'rsatamiz (kalit unda bo'lmaydi), sababini bilish uchun
      const why = body.match(/"message"\s*:\s*"([^"]{1,120})"/)?.[1] ?? body.replace(/<[^>]+>/g, " ").trim().slice(0, 80);
      // kalitning o'zini emas, faqat uzunligi va boshini ko'rsatamiz — Yandex kabinetidagi bilan solishtirish uchun
      const hint = `kalit ${key.length} belgi, “${key.slice(0, 4)}…”`;
      yaIssue = `http_${r.status}:${why ? `${why}; ` : ""}${hint}`;
      return null;
    }
    type Member = { GeoObject: { name: string; description?: string; Point: { pos: string }; metaDataProperty: { GeocoderMetaData: { kind: string; precision: string; text?: string } } } };
    const j = (await r.json()) as { response?: { GeoObjectCollection?: { featureMember?: Member[] } } };
    const out: YaHit[] = [];
    for (const m of j.response?.GeoObjectCollection?.featureMember ?? []) {
      const g = m.GeoObject, meta = g.metaDataProperty.GeocoderMetaData;
      const [lng, lat] = g.Point.pos.split(" ").map(Number);
      if (lat < BOX.minLat || lat > BOX.maxLat || lng < BOX.minLng || lng > BOX.maxLng) continue;
      // butun shahar yoki viloyat — foydasiz natija
      if (["country", "province", "area", "locality"].includes(meta.kind)) continue;
      out.push({ lat, lng, house: meta.kind === "house" && ["exact", "number"].includes(meta.precision), kind: meta.kind, name: g.name, address: g.description ?? meta.text ?? "" });
    }
    if (!out.length) yaIssue = "not_found";
    return out;
  } catch (e) {
    yaIssue = "network";
    console.error("[geocode] yandex network", e);
    return null;
  }
}
async function yandex(q: string, lang = "ru_RU"): Promise<YaHit | null> {
  const list = await yandexList({ geocode: q, lang, ll: "69.28,41.31", spn: "0.5,0.35", rspn: "1" });
  return list?.[0] ?? null;
}

/** OpenStreetMap Photon: kalitsiz, yozayotganda taklif beradi ("bex" → "Behzod ko'chasi"). */
type PhotonFeature = { geometry: { coordinates: [number, number] }; properties: Record<string, string | undefined> };
async function photon(q: string, limit = 7): Promise<Suggestion[]> {
  const variants = [q];
  // o'zbekcha "x" ko'pincha xaritada "h" bilan yozilgan: bexzod → behzod
  if (/x/i.test(q)) variants.push(q.replace(/x/g, "h").replace(/X/g, "H"));
  if (/o'|o‘|oʻ/i.test(q) === false && /ko/i.test(q)) variants.push(q.replace(/ko/gi, "ku"));
  const out: Suggestion[] = [];
  const seen = new Set<string>();
  for (const v of variants) {
    const u = new URL("https://photon.komoot.io/api/");
    u.search = new URLSearchParams({ q: v, limit: String(limit), lat: "41.31", lon: "69.28", bbox: `${BOX.minLng},${BOX.minLat},${BOX.maxLng},${BOX.maxLat}` }).toString();
    try {
      const r = await fetch(u, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(5000), cache: "no-store" });
      if (!r.ok) continue;
      const j = (await r.json()) as { features?: PhotonFeature[] };
      for (const f of j.features ?? []) {
        const p = f.properties, [lng, lat] = f.geometry.coordinates;
        const street = [p.street, p.housenumber].filter(Boolean).join(" ");
        const title = p.name ?? (street || null);
        if (!title) continue;
        const subtitle = [p.name ? street : "", p.district ?? p.locality ?? "", p.city ?? ""].filter(Boolean).join(", ");
        const key = `${title}|${Math.round(lat * 1e4)}|${Math.round(lng * 1e4)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ title, subtitle, lat, lng, house: !!p.housenumber });
      }
    } catch {
      /* keyingi variant */
    }
    if (out.length >= limit) break;
  }
  return out.slice(0, limit);
}

/** Yozayotganda takliflar (Yandex Geosuggest, kalit bo'lsa; bo'lmasa Geocoder ro'yxati). */
export type Suggestion = { title: string; subtitle: string; uri?: string; lat?: number; lng?: number; house?: boolean };
export async function suggestPlaces(text: string): Promise<{ items: Suggestion[]; error?: string }> {
  const q = text.trim().slice(0, 120);
  if (q.length < 2) return { items: [] };
  yaIssue = null;
  const sKey = yaKey("YANDEX_SUGGEST_KEY");
  if (sKey) {
    const u = new URL("https://suggest-maps.yandex.ru/v1/suggest");
    u.search = new URLSearchParams({
      apikey: sKey, text: q, lang: "ru", ll: "69.28,41.31", spn: "0.5,0.35", strict_bounds: "1",
      results: "7", print_address: "1", attrs: "uri", types: "geo,street,house,biz",
    }).toString();
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(4000), cache: "no-store" });
      if (r.ok) {
        const j = (await r.json()) as { results?: { title?: { text: string }; subtitle?: { text: string }; uri?: string; address?: { formatted_address?: string } }[] };
        const items = (j.results ?? []).filter((x) => x.uri && x.title).map((x) => ({
          title: x.title!.text, subtitle: x.subtitle?.text ?? x.address?.formatted_address ?? "", uri: x.uri,
        }));
        if (items.length) return { items };
      } else {
        console.error("[geocode] suggest", r.status, (await r.text().catch(() => "")).slice(0, 200));
      }
    } catch (e) {
      console.error("[geocode] suggest network", e);
    }
  }
  const list = await yandexList({ geocode: `Ташкент, ${q}`, ll: "69.28,41.31", spn: "0.5,0.35", rspn: "1" });
  if (list?.length) return { items: list.map((h) => ({ title: h.name, subtitle: h.address, lat: h.lat, lng: h.lng, house: h.house })) };
  const p = await photon(q);
  if (p.length) return { items: p };
  return { items: [], error: yaIssue && yaIssue !== "not_found" ? `yandex_${yaIssue}` : undefined };
}

/** Taklifdagi uri bo'yicha aniq koordinatani olish. */
export async function resolveUri(uri: string): Promise<{ lat: number; lng: number; name: string; house: boolean } | null> {
  if (!/^ymapsbm1:\/\//.test(uri)) return null;
  const list = await yandexList({ uri, results: "1" });
  const h = list?.[0];
  return h ? { lat: h.lat, lng: h.lng, name: h.name, house: h.house } : null;
}

/** Xaritadagi qidiruv qutisi uchun: "Yunusobod Manzara", "Chilonzor 9 kvartal 12" va h.k. */
export type PlaceResult = { lat: number; lng: number; name: string; house: boolean } | { error: string };
export async function searchPlace(q: string): Promise<PlaceResult> {
  const text = q.trim().slice(0, 150);
  if (text.length < 2) return { error: "not_found" };
  yaIssue = null;
  const y = (await yandex(`Ташкент, ${text}`)) ?? (await yandex(`Toshkent, ${text}`, "uz_UZ")) ?? (await yandex(text, "uz_UZ"));
  if (y) return { lat: y.lat, lng: y.lng, name: y.name, house: y.house };
  const issue = yaIssue;
  const ph = (await photon(text, 1))[0];
  if (ph?.lat !== undefined && ph.lng !== undefined) return { lat: ph.lat, lng: ph.lng, name: [ph.title, ph.subtitle].filter(Boolean).join(", "), house: !!ph.house };
  const o = await search(`${text}, Toshkent`);
  if (o) return { lat: o.lat, lng: o.lng, name: text, house: o.house };
  return { error: issue && issue !== "not_found" ? `yandex_${issue}` : "not_found" };
}

/** Bir nechta yozilish variantini sinaydi: avval aniq uy, keyin majmua, oxirida tuman markazi. */
export async function geocodeAddress(a: { district: string; complex: string; house: string }): Promise<GeoResult | null> {
  const district = a.district.trim(), complex = a.complex.trim(), house = a.house.trim();
  const ru = RU[norm(district)] ?? district;
  const quarter = complex.match(/(\d{1,3})\s*[-–]?\s*(kvartal|mavze|квартал|массив|mavzesi)?/i)?.[1];
  const named = complex.replace(/\d+/g, "").replace(/kvartal|mavze|квартал/gi, "").trim();

  // 1) Yandex: aniq uy, keyin majmua
  const yh = await yandex(`Ташкент, ${district}, ${complex}, ${house}`);
  if (yh?.house) return { level: "house", lat: yh.lat, lng: yh.lng };
  const yc = await yandex(`Ташкент, ${district}, ${complex}`);

  // 2) OpenStreetMap variantlari
  const houseQ = [
    `${complex} ${house}, ${district}, Toshkent`,
    ...(quarter ? [`${ru}-${quarter}, ${house}, Ташкент`, `${ru} ${quarter} квартал ${house}, Ташкент`] : []),
    ...(named && !quarter ? [`${named} ${house}, Ташкент`] : []),
  ];
  for (const q of houseQ) {
    const h = await search(q);
    if (h?.house) return { level: "house", lat: h.lat, lng: h.lng };
  }
  if (yc && yc.kind !== "district") return { level: "complex", lat: yc.lat, lng: yc.lng };
  if (yh && yh.kind !== "district") return { level: "complex", lat: yh.lat, lng: yh.lng };
  const complexQ = [`${complex}, ${district}, Toshkent`, ...(quarter ? [`${ru}-${quarter}, Ташкент`] : [])];
  for (const q of complexQ) {
    const h = await search(q);
    if (h) return { level: "complex", lat: h.lat, lng: h.lng };
  }
  const d = await search(`${ru} район, Ташкент`);
  return d ? { level: "district", lat: d.lat, lng: d.lng } : null;
}

type BuildingRow = {
  id: string; number: string; lat: number | null; complex_id: string;
  complex: { lat: number | null; name: string; mahalla: { district: { name: string } | null } | null } | null;
};

/**
 * Uyning joyi yo'q bo'lsa topib saqlaydi. Aniq uy topilsa — uyga, faqat majmua topilsa — majmuaga yoziladi.
 * Tuman markazi saqlanmaydi (noto'g'ri joy ko'rsatmaslik uchun), faqat qaytariladi.
 */
export async function locateBuilding(sb: SupabaseClient, buildingId: string): Promise<GeoResult | null> {
  const { data } = await sb
    .from("buildings")
    .select("id, number, lat, complex_id, complex:residential_complexes(lat, name, mahalla:mahallas(district:districts(name)))")
    .eq("id", buildingId)
    .maybeSingle();
  const b = data as unknown as BuildingRow | null;
  if (!b || b.lat !== null || !b.complex) return null;
  const res = await geocodeAddress({ district: b.complex.mahalla?.district?.name ?? "", complex: b.complex.name, house: b.number });
  if (!res) return null;
  const pos = { lat: Math.round(res.lat * 1e7) / 1e7, lng: Math.round(res.lng * 1e7) / 1e7 };
  if (res.level === "house") await sb.from("buildings").update(pos).eq("id", b.id).is("lat", null);
  if (res.level !== "district" && b.complex.lat === null) await sb.from("residential_complexes").update(pos).eq("id", b.complex_id).is("lat", null);
  return { ...res, ...pos };
}
