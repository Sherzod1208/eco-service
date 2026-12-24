"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { Map as MlMap, GeoJSONSource, MapGeoJSONFeature, MapMouseEvent } from "maplibre-gl";
import { MapPin, Navigation, Crosshair, X, Search, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { setLocation, autoLocate, findPlace, suggest, resolvePlace } from "./actions";

export type MapComplex = { id: string; name: string; district: string; lat: number | null; lng: number | null };
export type MapBuilding = {
  id: string;
  complexId: string;
  number: string;
  floors: number;
  entrances: number;
  lat: number | null;
  lng: number | null;
  flats: number;
  active: number;
  pending: number;
  expired: number;
  workers: string[];
  todayTotal: number;
  todayDone: number;
};

// Xarita: OpenStreetMap ma'lumotlari, OpenFreeMap orqali (kalit kerak emas)
const STYLES = { tun: "https://tiles.openfreemap.org/styles/dark", kun: "https://tiles.openfreemap.org/styles/liberty" } as const;
type Mode = "tun" | "sputnik" | "kun";
const styleFor = (m: Mode) => STYLES[m === "kun" ? "kun" : "tun"];
// Sputnik surati: Esri World Imagery (kalitsiz, manba ko'rsatiladi)
const SAT_TILES = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const SAT_ATTR = "Sputnik: Esri, Maxar, Earthstar Geographics";
const TASHKENT: [number, number] = [69.2797, 41.3111];
// Kutubxonani sahifa ochilishi bilan yuklay boshlaymiz (komponent kutmasdan)
const maplibre = typeof window !== "undefined" ? import("maplibre-gl") : null;
if (typeof window !== "undefined") fetch(STYLES.tun).catch(() => undefined); // uslubni oldindan olib qo'yamiz

const BAND = [
  { min: 80, color: "#A9E86C", label: "80%+" },
  { min: 50, color: "#3fbf7f", label: "50–80%" },
  { min: 20, color: "#D99A16", label: "20–50%" },
  { min: 0, color: "#DC4545", label: "<20%" },
];
const pctOf = (b: MapBuilding) => (b.flats ? Math.round((b.active / b.flats) * 100) : 0);
const colorFor = (p: number) => BAND.find((x) => p >= x.min)!.color;

// Derazali devor teksturasi: yoniq derazalar soni obuna foiziga qarab (0..4 → 0%..100%)
const WALL = [24, 34, 31];
const WIN_OFF = [12, 18, 17];
function hex(c: string) { return [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); }
function windowsImage(level: number, tint: string | null) {
  const W = 64, H = 64, data = new Uint8Array(W * H * 4);
  const lit = tint ? hex(tint).map((v, i) => Math.round(v * 0.45 + [255, 214, 130][i] * 0.55)) : null;
  for (let i = 0; i < W * H; i++) data.set([...WALL, 255], i * 4);
  let n = 0;
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    // har xil derazalar yonadi (tasodifiy emas, doim bir xil tartib)
    const on = !!lit && ((n * 37 + r * 11) % 16) < level * 4;
    n++;
    const col = on ? lit! : WIN_OFF;
    for (let y = r * 8 + 2; y < r * 8 + 7; y++) for (let x = c * 8 + 2; x < c * 8 + 6; x++) data.set([...col, 255], (y * W + x) * 4);
  }
  return { width: W, height: H, data };
}
const patternFor = (b: MapBuilding) => (b.active > 0 ? `win-${BAND.findIndex((x) => pctOf(b) >= x.min)}-${Math.max(1, Math.round(pctOf(b) / 25))}` : "win-off");

type Placing = { kind: "building" | "complex"; id: string; label: string } | null;
type Label = { id: string; x: number; y: number };

function inRing(pt: [number, number], ring: number[][]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function square(lng: number, lat: number, m = 14): number[][] {
  const dy = m / 110540, dx = m / (111320 * Math.cos((lat * Math.PI) / 180));
  return [[lng - dx, lat - dy], [lng + dx, lat - dy], [lng + dx, lat + dy], [lng - dx, lat + dy], [lng - dx, lat - dy]];
}

type Cb = { onLabels: (l: Label[]) => void; onSelect: (id: string) => void; onPick: (lng: number, lat: number) => void };

// React'dan tashqaridagi xarita boshqaruvchisi
function createEngine(map: MlMap, initial: { buildings: MapBuilding[]; mode: Mode }, cb: Cb) {
  const st = { buildings: initial.buildings, mode: initial.mode, selected: null as string | null, picking: false };

  function located() {
    return st.buildings.filter((b) => b.lat !== null && b.lng !== null);
  }

  // Bino konturi: OSM binolaridan topiladi va eslab qolinadi (har safar qayta qidirilmaydi)
  const cache = new Map<string, { key: string; ring: number[][]; real: boolean }>();
  function footprint(b: MapBuilding): number[][] {
    const key = `${b.lng},${b.lat}`;
    const hit = cache.get(b.id);
    if (hit && hit.key === key && hit.real) return hit.ring;
    const pt: [number, number] = [b.lng!, b.lat!];
    let ring: number[][] | null = null;
    if (map.getSource("openmaptiles") && map.getZoom() >= 14) {
      // faqat shu nuqta atrofidagi kichik oynadan qidiramiz
      const p = map.project(pt);
      const feats = map.queryRenderedFeatures(
        [[p.x - 4, p.y - 4], [p.x + 4, p.y + 4]],
        { layers: ["eco-city-3d"] },
      );
      for (const f of feats) {
        const g = f.geometry;
        const polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
        for (const poly of polys) if (inRing(pt, poly[0] as number[][])) { ring = poly[0] as number[][]; break; }
        if (ring) break;
      }
    }
    const res = ring ?? square(b.lng!, b.lat!);
    cache.set(b.id, { key, ring: res, real: !!ring });
    return res;
  }

  let timer: ReturnType<typeof setTimeout> | null = null;
  function schedule() {
    if (timer) return;
    timer = setTimeout(() => { timer = null; refresh(); }, 400);
  }

  function refresh() {
    const src = map.getSource("eco") as GeoJSONSource | undefined;
    if (!src) return;
    const features: GeoJSON.Feature[] = [];
    for (const b of located()) {
      const ring = footprint(b);
      const color = colorFor(pctOf(b));
      const props = { bid: b.id, color: b.active > 0 ? color : "#5b6662", pat: patternFor(b), height: Math.max(9, b.floors * 3), sel: b.id === st.selected ? 1 : 0, lit: b.active > 0 ? 1 : 0 };
      features.push({ type: "Feature", properties: props, geometry: { type: "Polygon", coordinates: [ring] } });
      features.push({ type: "Feature", properties: props, geometry: { type: "LineString", coordinates: ring } });
    }
    src.setData({ type: "FeatureCollection", features });
    placeLabels();
  }

  function placeLabels() {
    const lift = Math.sin((map.getPitch() * Math.PI) / 180) * 2 ** (map.getZoom() - 16) * 0.9;
    cb.onLabels(
      located().map((b) => {
        const p = map.project([b.lng!, b.lat!]);
        return { id: b.id, x: p.x, y: p.y - b.floors * 3 * lift };
      }),
    );
  }

  function decorate() {
    const night = st.mode !== "kun";
    const sat = st.mode === "sputnik";
    const layers = map.getStyle().layers;
    for (const l of layers) {
      const isBuilding = l.type === "fill-extrusion" || (l.type === "fill" && "source-layer" in l && l["source-layer"] === "building");
      // sputnikda yer surati ko'rinishi uchun rangli fon/maydon/yo'l qatlamlarini yashiramiz, yozuvlar qoladi
      const hideForSat = sat && (l.type === "background" || l.type === "fill" || l.type === "line");
      if (isBuilding || hideForSat) map.setLayoutProperty(l.id, "visibility", "none");
    }
    if (night) {
      if (!map.hasImage("win-off")) map.addImage("win-off", windowsImage(0, null));
      BAND.forEach((band, i) => {
        for (let lv = 1; lv <= 4; lv++) if (!map.hasImage(`win-${i}-${lv}`)) map.addImage(`win-${i}-${lv}`, windowsImage(lv, band.color));
      });
    }
    if (sat && !map.getSource("sat")) {
      map.addSource("sat", { type: "raster", tiles: [SAT_TILES], tileSize: 256, maxzoom: 19, attribution: SAT_ATTR });
      map.addLayer({ id: "sat", type: "raster", source: "sat", paint: { "raster-brightness-max": 0.55, "raster-saturation": -0.25, "raster-contrast": 0.1 } }, layers[0]?.id);
    }
    const firstSymbol = layers.find((l) => l.type === "symbol")?.id;
    if (!map.getLayer("eco-city-3d")) {
      map.addLayer(
        {
          id: "eco-city-3d",
          type: "fill-extrusion",
          source: "openmaptiles",
          "source-layer": "building",
          minzoom: 13,
          paint: {
            "fill-extrusion-color": night ? "#26302d" : "#d9dedb",
            ...(night ? { "fill-extrusion-pattern": "win-off" } : {}),
            "fill-extrusion-height": ["coalesce", ["get", "render_height"], 12],
            "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
            "fill-extrusion-opacity": sat ? 0.88 : 0.92,
          },
        },
        firstSymbol,
      );
    }
    map.setLight({ anchor: "map", color: night ? "#cfe8ff" : "#ffffff", intensity: night ? 0.35 : 0.5, position: [1.3, 210, 35] });
    if (!map.getSource("eco")) {
      map.addSource("eco", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "eco-glow",
        type: "line",
        source: "eco",
        // faqat obunasi bor uylar yonadi
        filter: ["all", ["==", ["geometry-type"], "LineString"], ["==", ["get", "lit"], 1]],
        paint: { "line-color": ["get", "color"], "line-width": ["case", ["==", ["get", "sel"], 1], 22, 14], "line-blur": 12, "line-opacity": night ? 0.85 : 0.5 },
      });
      map.addLayer({
        id: "eco-houses",
        type: "fill-extrusion",
        source: "eco",
        filter: ["==", ["geometry-type"], "Polygon"],
        paint: {
          "fill-extrusion-color": ["get", "color"],
          ...(night ? { "fill-extrusion-pattern": ["get", "pat"] } : {}),
          "fill-extrusion-height": ["get", "height"],
          "fill-extrusion-base": 0,
          "fill-extrusion-opacity": 0.97,
        },
      });
    }
    refresh();
  }

  map.on("style.load", decorate);
  // Kontur topilmagan bo'lsa, xarita tinchiganda ko'pi bilan 2 marta qayta urinamiz
  let retries = 0;
  map.on("idle", () => {
    if (retries < 2 && located().some((b) => !cache.get(b.id)?.real)) {
      retries++;
      refresh();
    }
  });
  map.on("moveend", () => {
    retries = 0;
    schedule();
  });
  map.on("move", placeLabels);
  map.on("click", (e: MapMouseEvent) => {
    if (st.picking) {
      cb.onPick(e.lngLat.lng, e.lngLat.lat);
      return;
    }
    const f = map.queryRenderedFeatures(e.point, { layers: ["eco-houses"] })[0] as MapGeoJSONFeature | undefined;
    if (f) cb.onSelect(String(f.properties.bid));
  });
  map.on("mousemove", (e) => {
    const hit = !st.picking && map.queryRenderedFeatures(e.point, { layers: ["eco-houses"] }).length > 0;
    map.getCanvas().style.cursor = st.picking ? "crosshair" : hit ? "pointer" : "";
  });

  return {
    setBuildings(b: MapBuilding[]) {
      st.buildings = b;
      refresh();
    },
    select(id: string | null) {
      st.selected = id;
      refresh();
    },
    setPicking(v: boolean) {
      st.picking = v;
      map.getCanvas().style.cursor = v ? "crosshair" : "";
    },
    setMode(m: Mode) {
      st.mode = m;
      map.setStyle(styleFor(m), { diff: false });
    },
    fly(center: [number, number], zoom = 16.6) {
      map.flyTo({ center, zoom, pitch: 50, bearing: -25, duration: 1800, essential: true });
    },
  };
}

function centerOf(c: MapComplex | undefined, buildings: MapBuilding[]): [number, number] | null {
  if (!c) return null;
  if (c.lat !== null && c.lng !== null) return [c.lng, c.lat];
  const pts = buildings.filter((b) => b.complexId === c.id && b.lat !== null && b.lng !== null);
  if (!pts.length) return null;
  return [pts.reduce((a, b) => a + b.lng!, 0) / pts.length, pts.reduce((a, b) => a + b.lat!, 0) / pts.length];
}

export function MapView({ complexes, buildings: initialBuildings, initialBuilding, canEdit }: { complexes: MapComplex[]; buildings: MapBuilding[]; initialBuilding: string | null; canEdit: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const engine = useRef<ReturnType<typeof createEngine> | null>(null);
  const [buildings, setBuildings] = useState(initialBuildings);
  const [mode, setMode] = useState<Mode>("sputnik");
  const [labels, setLabels] = useState<Label[]>([]);
  const firstB = initialBuildings.find((b) => b.id === initialBuilding);
  const [complexId, setComplexId] = useState<string | null>(firstB?.complexId ?? complexes.find((c) => centerOf(c, initialBuildings))?.id ?? complexes[0]?.id ?? null);
  const [selectedId, setSelectedId] = useState<string | null>(firstB?.id ?? null);
  const [placing, setPlacing] = useState<Placing>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const [ready, setReady] = useState(false);
  const [locating, setLocating] = useState(false);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [hints, setHints] = useState<{ title: string; subtitle: string; uri?: string; lat?: number; lng?: number; house?: boolean }[]>([]);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hintSeq = useRef(0);

  const complex = complexes.find((c) => c.id === complexId);
  const inComplex = useMemo(() => buildings.filter((b) => b.complexId === complexId), [buildings, complexId]);
  const selected = buildings.find((b) => b.id === selectedId) ?? null;
  const unplaced = inComplex.filter((b) => b.lat === null);

  // refs for the map callbacks (assigned in effects, read in event handlers)
  const placingRef = useRef<Placing>(null);
  useEffect(() => {
    placingRef.current = placing;
    engine.current?.setPicking(!!placing);
  }, [placing]);

  function pick(lng: number, lat: number) {
    const p = placingRef.current;
    if (!p) return;
    startTransition(async () => {
      const res = await setLocation(p.kind, p.id, lat, lng);
      if (res.ok) {
        if (p.kind === "building") {
          setBuildings((bs) => bs.map((b) => (b.id === p.id ? { ...b, lat, lng } : b)));
          setSelectedId(p.id);
        }
        setPlacing(null);
        setMsg({ ok: true, text: res.message ?? "Saqlandi" });
      } else {
        setMsg({ ok: false, text: res.error ?? "Xato" });
      }
    });
  }
  // Joyi yo'q uylarni manzil yozuvidan avtomatik topamiz (xarita tayyor bo'lgach, bir marta)
  const autoDone = useRef(false);
  useEffect(() => {
    if (!ready || !canEdit || autoDone.current) return;
    autoDone.current = true;
    const todo = initialBuildings.filter((b) => b.lat === null).slice(0, 6);
    if (!todo.length) return;
    let cancelled = false;
    (async () => {
      setLocating(true);
      let flown = false;
      for (const b of todo) {
        const r = await autoLocate(b.id).catch(() => null);
        if (cancelled) return;
        if (!r) continue;
        if (r.level === "house") {
          setBuildings((bs) => bs.map((x) => (x.id === b.id ? { ...x, lat: r.lat, lng: r.lng } : x)));
          if (!flown) {
            flown = true;
            setComplexId(b.complexId);
            setSelectedId(b.id);
            engine.current?.fly([r.lng, r.lat], 17);
            setMsg({ ok: true, text: `${b.number}-uy manzil bo‘yicha xaritaga joylandi` });
          }
        } else if (!flown) {
          flown = true;
          setComplexId(b.complexId);
          engine.current?.fly([r.lng, r.lat], r.level === "complex" ? 16.4 : 14.5);
          setPlacing({ kind: "building", id: b.id, label: `${b.number}-uy` });
          setMsg({ ok: true, text: r.level === "complex" ? "Mavze topildi. Endi uyning ustiga bir marta bosing" : "Tuman topildi. Uyni topib, ustiga bosing" });
        }
      }
      setLocating(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, canEdit, initialBuildings]);

  function onType(v: string) {
    setQuery(v);
    if (hintTimer.current) clearTimeout(hintTimer.current);
    if (v.trim().length < 3) {
      setHints([]);
      return;
    }
    hintTimer.current = setTimeout(async () => {
      const seq = ++hintSeq.current;
      const r = await suggest(v).catch(() => ({ items: [] }));
      if (seq === hintSeq.current) setHints(r.items);
    }, 350);
  }
  async function chooseHint(h: { title: string; subtitle: string; uri?: string; lat?: number; lng?: number; house?: boolean }) {
    setHints([]);
    setQuery(h.title);
    let pos = h.lat !== undefined && h.lng !== undefined ? { lat: h.lat, lng: h.lng, house: !!h.house } : null;
    if (!pos && h.uri) {
      setSearching(true);
      const r = await resolvePlace(h.uri).catch(() => null);
      setSearching(false);
      if (r) pos = r;
    }
    if (!pos) {
      setMsg({ ok: false, text: "Bu joyning koordinatasi topilmadi" });
      return;
    }
    engine.current?.fly([pos.lng, pos.lat], pos.house ? 17.4 : 16.4);
    setMsg({ ok: true, text: `📍 ${h.title}${placing ? " — endi uyning ustiga bosing" : ""}` });
  }

  async function onSearch(e: React.FormEvent) {
    e.preventDefault();
    if (query.trim().length < 2) return;
    if (hints.length) {
      await chooseHint(hints[0]);
      return;
    }
    setSearching(true);
    const r = await findPlace(query).catch(() => ({ error: "network" }));
    setSearching(false);
    if ("error" in r) {
      const why: Record<string, string> = {
        yandex_no_key: " (Yandex kaliti ulanmagan)",
        yandex_http_403: " (Yandex kaliti hali faol emas yoki noto‘g‘ri)",
        yandex_http_401: " (Yandex kaliti noto‘g‘ri)",
        yandex_http_429: " (Yandex kunlik limiti tugadi)",
        yandex_network: " (Yandex bilan aloqa yo‘q)",
      };
      const base = r.error.split(":")[0];
      const detail = r.error.includes(":") ? ` — Yandex: ${r.error.slice(r.error.indexOf(":") + 1)}` : "";
      setMsg({ ok: false, text: `Topilmadi${why[base] ?? ""}${detail}. Masalan: “Yunusobod Manzara” yoki “Ko‘kcha, Behzod 27”` });
      return;
    }
    engine.current?.fly([r.lng, r.lat], r.house ? 17.4 : 16.2);
    setMsg({ ok: true, text: `📍 ${r.name}${placing ? " — endi uyning ustiga bosing" : ""}` });
  }

  const pickRef = useRef(pick);
  useEffect(() => {
    pickRef.current = pick;
  });

  useEffect(() => {
    let disposed = false;
    let map: MlMap | null = null;
    const start = centerOf(complexes.find((c) => c.id === complexId), initialBuildings);
    const startB = initialBuildings.find((b) => b.id === initialBuilding && b.lat !== null);
    (async () => {
      const ml = await maplibre!;
      // Worker faylini o'zimizdan beramiz (bundler import.meta.url yo'lini buzadi)
      ml.setWorkerUrl(`${location.origin}/maplibre/maplibre-gl-worker.mjs?v=${ml.getVersion()}`);
      if (disposed || !box.current) return;
      map = new ml.Map({
        container: box.current,
        style: STYLES.tun,
        center: startB ? [startB.lng!, startB.lat!] : start ?? TASHKENT,
        zoom: startB || start ? 16.2 : 11.5,
        pitch: 50,
        fadeDuration: 0,
        maxTileCacheSize: 200,
        bearing: -25,
        maxPitch: 80,
        attributionControl: { compact: true },
      });
      map.once("load", () => setReady(true));
      map.addControl(new ml.NavigationControl({ visualizePitch: true }), "bottom-right");
      map.addControl(new ml.GeolocateControl({ trackUserLocation: false }), "bottom-right");
      engine.current = createEngine(map, { buildings: initialBuildings, mode: "sputnik" }, {
        onLabels: setLabels,
        onSelect: (id) => setSelectedId(id),
        onPick: (lng, lat) => pickRef.current(lng, lat),
      });
      if (startB) engine.current.select(startB.id);
    })();
    return () => {
      disposed = true;
      map?.remove();
      engine.current = null;
    };
    // map is created once; later changes go through the engine
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => engine.current?.setBuildings(buildings), [buildings]);
  useEffect(() => engine.current?.select(selectedId), [selectedId]);

  function chooseComplex(id: string) {
    setComplexId(id);
    setSelectedId(null);
    setPlacing(null);
    const c = centerOf(complexes.find((x) => x.id === id), buildings);
    if (c) engine.current?.fly(c);
  }
  function chooseBuilding(b: MapBuilding) {
    setSelectedId(b.id);
    if (b.lat !== null) engine.current?.fly([b.lng!, b.lat], 17);
  }
  function chooseMode(m: Mode) {
    setMode(m);
    engine.current?.setMode(m);
  }

  const totals = inComplex.reduce((a, b) => ({ flats: a.flats + b.flats, active: a.active + b.active, done: a.done + b.todayDone, tasks: a.tasks + b.todayTotal }), { flats: 0, active: 0, done: 0, tasks: 0 });
  const light = mode === "kun";
  const panel = light
    ? "bg-white/90 text-[#102C25] border border-black/5 shadow-[0_10px_40px_rgba(0,0,0,.15)] backdrop-blur-xl"
    : "bg-[rgba(12,28,24,.66)] text-white border border-white/10 shadow-[0_10px_40px_rgba(0,0,0,.45)] backdrop-blur-xl";
  const mut = light ? "text-[#5b6b66]" : "text-[#8fa29b]";

  return (
    <div className="relative -mx-4 -my-6 h-[calc(100dvh-4rem)] overflow-hidden bg-[#050b09] sm:-mx-8 sm:-my-8">
      {/* inline: maplibre CSS (layer'siz) Tailwind klassini bosib ketadi */}
      <div ref={box} style={{ position: "absolute", inset: 0 }} />

      {!ready && (
        <div className="absolute inset-0 z-10 grid place-items-center">
          <div className="flex items-center gap-3 rounded-2xl bg-[rgba(12,28,24,.8)] px-5 py-3 text-sm font-semibold text-white">
            <span className="size-4 animate-spin rounded-full border-2 border-lime border-t-transparent" />
            Xarita yuklanmoqda…
          </div>
        </div>
      )}

      {/* uy yorliqlari */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {labels.map((l) => {
          const b = buildings.find((x) => x.id === l.id);
          if (!b || b.complexId !== complexId) return null;
          const p = pctOf(b), c = colorFor(p), sel = b.id === selectedId;
          return (
            <button
              key={l.id}
              type="button"
              onClick={() => setSelectedId(b.id)}
              className={cn("pointer-events-auto absolute -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-[10px] px-2.5 py-1 text-xs font-semibold", panel, sel && "z-10 scale-110 ring-2")}
              style={{ left: l.x, top: l.y, borderColor: c + "99", ["--tw-ring-color" as string]: c }}
            >
              {b.number}-uy <b style={{ color: c }}>{p}%</b>
            </button>
          );
        })}
      </div>

      {/* yuqori qator */}
      <div className="absolute left-3 right-3 top-3 z-40 flex flex-wrap items-center gap-2 sm:left-4 sm:right-4 sm:top-4">
        <div className={cn("flex max-w-full gap-1 overflow-x-auto rounded-2xl p-1", panel)}>
          {complexes.length === 0 && <span className={cn("px-3 py-2 text-sm", mut)}>Majmualar hali qo‘shilmagan</span>}
          {complexes.map((c) => (
            <button key={c.id} type="button" onClick={() => chooseComplex(c.id)} className={cn("whitespace-nowrap rounded-xl px-3 py-2 text-sm font-semibold", c.id === complexId ? "bg-lime text-brand-900" : mut)}>
              {c.name}
            </button>
          ))}
        </div>
        <form onSubmit={onSearch} className={cn("relative flex h-11 min-w-0 flex-1 items-center gap-2 rounded-2xl px-3 sm:max-w-md", panel)}>
          {searching ? <Loader2 className="size-4 shrink-0 animate-spin" /> : <Search className={cn("size-4 shrink-0", mut)} />}
          <input value={query} onChange={(e) => onType(e.target.value)} onBlur={() => setTimeout(() => setHints([]), 200)}
            onKeyDown={(e) => e.key === "Escape" && setHints([])} placeholder="Manzil yoki majmua: Yunusobod Manzara"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:opacity-60" />
          {hints.length > 0 && (
            <div className={cn("absolute left-0 right-0 top-[calc(100%+6px)] z-50 max-h-80 overflow-y-auto rounded-2xl border py-1 shadow-2xl", light ? "border-black/10 bg-white text-[#102C25]" : "border-white/10 bg-[#0c1c18] text-white")}>
              {hints.map((h, i) => (
                <button key={`${h.uri ?? ""}${i}`} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => chooseHint(h)}
                  className={cn("flex w-full items-start gap-2 px-3 py-2 text-left", light ? "hover:bg-black/5" : "hover:bg-white/10")}>
                  <MapPin className="mt-0.5 size-4 shrink-0 text-lime" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{h.title}</span>
                    {h.subtitle && <span className={cn("block truncate text-xs", mut)}>{h.subtitle}</span>}
                  </span>
                </button>
              ))}
            </div>
          )}
        </form>
        <div className="hidden flex-1 lg:block" />
        <div className={cn("flex gap-1 rounded-2xl p-1", panel)}>
          {(["sputnik", "tun", "kun"] as Mode[]).map((m) => (
            <button key={m} type="button" onClick={() => chooseMode(m)} className={cn("rounded-xl px-3 py-2 text-sm font-semibold", mode === m ? "bg-lime text-brand-900" : mut)}>
              {m === "sputnik" ? "🛰 Sputnik" : m === "tun" ? "🌙 Tun" : "☀️ Kun"}
            </button>
          ))}
        </div>
      </div>

      {/* KPI + uylar ro'yxati */}
      <div className="absolute left-4 top-[76px] hidden w-[280px] flex-col gap-2 lg:flex">
        <div className={cn("grid grid-cols-2 gap-2 rounded-2xl p-3", panel)}>
          <div>
            <p className={cn("text-[11px]", mut)}>Faol xonadonlar</p>
            <p className="text-lg font-bold tabular-nums">{totals.active} <span className={cn("text-xs font-medium", mut)}>/ {totals.flats}</span></p>
          </div>
          <div>
            <p className={cn("text-[11px]", mut)}>Bugun bajarildi</p>
            <p className="text-lg font-bold tabular-nums">{totals.done} <span className={cn("text-xs font-medium", mut)}>/ {totals.tasks}</span></p>
          </div>
        </div>
        <div className={cn("max-h-[calc(100dvh-16rem)] overflow-y-auto rounded-2xl p-2", panel)}>
          <p className={cn("px-2 pb-1 pt-1 text-[11px] font-bold uppercase tracking-wider", mut)}>{complex?.name ?? "Uylar"} · {inComplex.length} ta uy</p>
          {inComplex.length === 0 && <p className={cn("px-2 py-2 text-sm", mut)}>Bu majmuada uy yo‘q</p>}
          {inComplex.map((b) => {
            const p = pctOf(b);
            return (
              <button key={b.id} type="button" onClick={() => chooseBuilding(b)} className={cn("flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left text-sm", b.id === selectedId ? (light ? "bg-black/5" : "bg-white/10") : "hover:bg-white/5")}>
                <i className="size-2.5 shrink-0 rounded-full" style={{ background: colorFor(p), boxShadow: `0 0 8px ${colorFor(p)}` }} />
                <span className="flex-1 font-semibold">{b.number}-uy</span>
                {b.lat === null ? <span className="text-[11px] text-warn">joylanmagan</span> : <span className={cn("text-xs tabular-nums", mut)}>{p}%</span>}
              </button>
            );
          })}
          {canEdit && complex && (
            <button type="button" onClick={() => setPlacing({ kind: "complex", id: complex.id, label: complex.name })} className={cn("mt-1 w-full rounded-xl px-2 py-2 text-left text-xs font-semibold", mut, "hover:bg-white/5")}>
              <MapPin className="mr-1 inline size-3.5" /> Majmua markazini belgilash
            </button>
          )}
        </div>
      </div>

      {/* tanlangan uy kartasi */}
      {selected && (
        <div className={cn("absolute bottom-3 left-3 right-3 rounded-2xl p-5 sm:bottom-auto sm:left-auto sm:right-4 sm:top-[76px] sm:w-[340px]", panel)}>
          <div className="flex items-start justify-between">
            <div>
              <p className={cn("text-sm", mut)}>{complex?.name}</p>
              <h2 className="text-2xl font-bold">{selected.number}-uy</h2>
            </div>
            <button type="button" onClick={() => setSelectedId(null)} className={cn("rounded-lg p-1", mut)} aria-label="Yopish"><X className="size-5" /></button>
          </div>
          <p className="mt-1 text-sm font-semibold" style={{ color: colorFor(pctOf(selected)) }}>● {pctOf(selected)}% faol</p>
          <div className="mt-3 grid grid-cols-4 gap-2 text-center">
            {[[selected.entrances, "podyezd"], [selected.floors, "qavat"], [selected.flats, "xonadon"], [`${selected.todayDone}/${selected.todayTotal}`, "bugun ✓"]].map(([v, l]) => (
              <div key={String(l)} className={cn("rounded-xl py-2", light ? "bg-black/5" : "bg-white/5")}>
                <div className="text-base font-bold tabular-nums">{v}</div>
                <div className={cn("text-[11px]", mut)}>{l}</div>
              </div>
            ))}
          </div>
          <div className={cn("mt-3 flex h-2 overflow-hidden rounded-full", light ? "bg-black/10" : "bg-white/10")}>
            {selected.flats > 0 && <>
              <i className="h-full bg-ok" style={{ width: `${(selected.active / selected.flats) * 100}%` }} />
              <i className="h-full bg-warn" style={{ width: `${(selected.pending / selected.flats) * 100}%` }} />
              <i className="h-full bg-danger" style={{ width: `${(selected.expired / selected.flats) * 100}%` }} />
            </>}
          </div>
          <p className={cn("mt-2 text-xs", mut)}>Ishchi: {selected.workers.join(", ") || "biriktirilmagan"}</p>
          <div className="mt-4 grid gap-2">
            <Link href={`/buildings/${selected.id}`} className="rounded-xl bg-lime py-3 text-center text-sm font-bold text-brand-900">Podyezd va xonadonlarni ochish →</Link>
            {selected.lat !== null ? (
              <a
                href={`https://yandex.uz/maps/?rtext=~${selected.lat},${selected.lng}&rtt=auto`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 rounded-xl border border-[#FFDB4D]/50 bg-[#FFDB4D]/15 py-3 text-sm font-bold text-[#d4ad00]"
              >
                <Navigation className="size-4" /> Yandex Navigator’da yo‘l
              </a>
            ) : null}
            {selected.lat !== null ? (
              <a
                href={`https://yandex.uz/maps/?ll=${selected.lng},${selected.lat}&z=18&panorama%5Bpoint%5D=${selected.lng},${selected.lat}&panorama%5Bdirection%5D=0,0`}
                target="_blank"
                rel="noopener noreferrer"
                className={cn("flex items-center justify-center gap-2 rounded-xl border py-3 text-sm font-bold", light ? "border-black/10" : "border-white/15")}
              >
                👁 Ko‘chadan ko‘rish (Yandex panorama)
              </a>
            ) : null}
            {canEdit && (
              <button type="button" onClick={() => setPlacing({ kind: "building", id: selected.id, label: `${selected.number}-uy` })} className={cn("flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold", light ? "bg-black/5" : "bg-white/5")}>
                <Crosshair className="size-4" /> {selected.lat === null ? "Xaritaga joylash" : "Joyini o‘zgartirish"}
              </button>
            )}
          </div>
        </div>
      )}

      {/* joylash rejimi */}
      {(placing || (canEdit && unplaced.length > 0 && !selected)) && (
        <div className="absolute bottom-16 left-1/2 w-[min(92%,460px)] -translate-x-1/2">
          {placing ? (
            <div className="flex items-center gap-3 rounded-2xl bg-info px-4 py-3 text-sm font-semibold text-white shadow-xl">
              <Crosshair className="size-5 shrink-0" />
              <span className="flex-1">{pending ? "Saqlanmoqda…" : `${placing.label}: xaritada binoning ustiga bosing`}</span>
              <button type="button" onClick={() => setPlacing(null)} className="rounded-lg bg-white/20 px-2 py-1 text-xs">Bekor</button>
            </div>
          ) : (
            <div className={cn("flex items-center gap-3 rounded-2xl px-4 py-3 text-sm", panel)}>
              <MapPin className="size-5 shrink-0 text-warn" />
              <span className="flex-1">{locating ? "Manzil bo‘yicha joy qidirilmoqda…" : `${unplaced.length} ta uy hali xaritada joylanmagan`}</span>
              <button type="button" onClick={() => setPlacing({ kind: "building", id: unplaced[0].id, label: `${unplaced[0].number}-uy` })} className="rounded-lg bg-lime px-3 py-1.5 text-xs font-bold text-brand-900">
                {unplaced[0].number}-uyni joylash
              </button>
            </div>
          )}
        </div>
      )}

      {msg && (
        <button type="button" onClick={() => setMsg(null)} className={cn("absolute left-1/2 top-20 -translate-x-1/2 rounded-xl px-4 py-2 text-sm font-semibold text-white shadow-lg", msg.ok ? "bg-ok" : "bg-danger")}>
          {msg.text}
        </button>
      )}

      {/* legenda */}
      <div className={cn("absolute bottom-4 left-4 hidden items-center gap-3 rounded-2xl px-4 py-2.5 text-xs md:flex", panel)}>
        {BAND.map((b) => (
          <span key={b.label} className="flex items-center gap-1.5">
            <i className="inline-block size-2.5 rounded-full" style={{ background: b.color, boxShadow: `0 0 8px ${b.color}` }} />
            {b.label}
          </span>
        ))}
        <span className={mut}>· yoniq — obunasi bor, qorong‘i — obuna yo‘q</span>
      </div>
    </div>
  );
}
