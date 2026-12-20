"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import type { Map as MlMap, GeoJSONSource, MapGeoJSONFeature } from "maplibre-gl";

// Sinov sahifasi: haqiqiy Toshkent xaritasi (OpenStreetMap, OpenFreeMap orqali),
// "bizning" uylar esa namuna ma'lumotlar bilan bo'yalgan. Bazaga ulanmaydi.

type Complex = { id: string; name: string; district: string; center: [number, number]; zoom: number };

const COMPLEXES: Complex[] = [
  { id: "yunusobod", name: "Yunusobod 19-mavze", district: "Yunusobod", center: [69.2868, 41.3655], zoom: 16.4 },
  { id: "olmazor", name: "Olmazor", district: "Olmazor", center: [69.2155, 41.3505], zoom: 16.4 },
  { id: "chilonzor", name: "Chilonzor 9-kvartal", district: "Chilonzor", center: [69.2045, 41.2905], zoom: 16.4 },
  { id: "tcity", name: "Tashkent City", district: "Shayxontohur", center: [69.2475, 41.3155], zoom: 16.2 },
];

const STYLES = {
  tun: "https://tiles.openfreemap.org/styles/dark",
  kun: "https://tiles.openfreemap.org/styles/liberty",
} as const;
type Mode = keyof typeof STYLES;

const BAND = [
  { min: 80, color: "#A9E86C", label: "80%+" },
  { min: 50, color: "#3fbf7f", label: "50–80%" },
  { min: 20, color: "#D99A16", label: "20–50%" },
  { min: 0, color: "#DC4545", label: "<20%" },
];
const colorFor = (p: number) => BAND.find((b) => p >= b.min)!.color;

type House = {
  id: number;
  name: string;
  pct: number;
  entrances: number;
  floors: number;
  flats: number;
  active: number;
  doneToday: number;
  lng: number;
  lat: number;
  height: number;
};

// Deterministik "tasodif" — har safar bir xil namuna chiqsin
function rand(seed: number) {
  const x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

function ringArea(ring: number[][]) {
  let a = 0;
  for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return Math.abs(a / 2);
}
function centroid(ring: number[][]): [number, number] {
  let x = 0, y = 0;
  const n = ring.length - 1 || 1;
  for (let i = 0; i < n; i++) { x += ring[i][0]; y += ring[i][1]; }
  return [x / n, y / n];
}

type EngineState = {
  complex: Complex;
  mode: Mode;
  houses: Record<string, House[]>;
  geoms: Record<string, GeoJSON.Feature[]>;
};
type EngineCb = {
  onHouses: (list: House[]) => void;
  onLabels: (l: { id: number; x: number; y: number }[]) => void;
  onSelect: (h: House) => void;
  onError: (m: string) => void;
};

function createEngine(map: MlMap, st: EngineState, cb: EngineCb) {
  function placeLabels() {
    const list = st.houses[st.complex.id] ?? [];
    cb.onLabels(
      list.map((h) => {
        const p = map.project([h.lng, h.lat]);
        const lift = h.height * 2 ** (map.getZoom() - 16) * 0.9 * Math.sin((map.getPitch() * Math.PI) / 180);
        return { id: h.id, x: p.x, y: p.y - lift };
      }),
    );
  }

  function refresh() {
    const src = map.getSource("eco") as GeoJSONSource | undefined;
    const g = st.geoms[st.complex.id] ?? [];
    if (src) {
      src.setData({
        type: "FeatureCollection",
        features: g.flatMap((f) => [
          f,
          {
            type: "Feature",
            properties: f.properties,
            geometry: { type: "LineString", coordinates: (f.geometry as GeoJSON.Polygon).coordinates[0] },
          } as GeoJSON.Feature,
        ]),
      });
    }
    cb.onHouses(st.houses[st.complex.id] ?? []);
    placeLabels();
  }

  function decorate() {
    const dark = st.mode === "tun";
    for (const l of map.getStyle().layers) {
      if (l.type === "fill-extrusion" || (l.type === "fill" && "source-layer" in l && l["source-layer"] === "building")) {
        map.setLayoutProperty(l.id, "visibility", "none");
      }
    }
    if (!map.getLayer("eco-city-3d")) {
      const firstSymbol = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
      map.addLayer(
        {
          id: "eco-city-3d",
          type: "fill-extrusion",
          source: "openmaptiles",
          "source-layer": "building",
          minzoom: 13,
          paint: {
            "fill-extrusion-color": dark ? "#2a3532" : "#d9dedb",
            "fill-extrusion-height": ["coalesce", ["get", "render_height"], 12],
            "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
            "fill-extrusion-opacity": 0.92,
            "fill-extrusion-vertical-gradient": true,
          },
        },
        firstSymbol,
      );
    }
    map.setLight({ anchor: "map", color: dark ? "#cfe8ff" : "#ffffff", intensity: dark ? 0.35 : 0.5, position: [1.3, 210, 35] });
    if (!map.getSource("eco")) {
      map.addSource("eco", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "eco-glow",
        type: "line",
        source: "eco",
        paint: { "line-color": ["get", "color"], "line-width": 14, "line-blur": 12, "line-opacity": dark ? 0.75 : 0.45 },
      });
      map.addLayer({
        id: "eco-houses",
        type: "fill-extrusion",
        source: "eco",
        paint: {
          "fill-extrusion-color": ["get", "color"],
          "fill-extrusion-height": ["get", "height"],
          "fill-extrusion-base": 0,
          "fill-extrusion-opacity": 0.95,
          "fill-extrusion-vertical-gradient": true,
        },
      });
    }
    refresh();
  }

  // Majmua markaziga yaqin eng katta binolarni "bizning uylar" deb belgilash (namuna)
  function pickHouses() {
    const c = st.complex;
    if (st.houses[c.id] || !map.getSource("openmaptiles")) return;
    const feats = map.querySourceFeatures("openmaptiles", { sourceLayer: "building" });
    const seen = new Set<string>();
    const cands: { area: number; ctr: [number, number]; h: number; f: GeoJSON.Feature }[] = [];
    const cosLat = Math.cos((c.center[1] * Math.PI) / 180);
    for (const f of feats) {
      if (f.geometry.type !== "Polygon") continue;
      const ring = f.geometry.coordinates[0] as number[][];
      const ctr = centroid(ring);
      const key = ctr.map((v) => v.toFixed(5)).join();
      if (seen.has(key)) continue;
      seen.add(key);
      const dx = (ctr[0] - c.center[0]) * 111320 * cosLat;
      const dy = (ctr[1] - c.center[1]) * 110540;
      if (Math.hypot(dx, dy) > 320) continue;
      const area = ringArea(ring) * 111320 * 110540 * cosLat;
      if (area < 250) continue;
      cands.push({ area, ctr, h: Number(f.properties?.render_height ?? 0), f: { type: "Feature", geometry: f.geometry, properties: {} } });
    }
    if (cands.length < 3) return; // hali yuklanmagan
    cands.sort((a, b) => b.area - a.area);
    const list: House[] = [];
    const geoms: GeoJSON.Feature[] = [];
    cands.slice(0, 12).forEach((b, i) => {
      const seed = c.id.length * 31 + i;
      const pct = Math.round(8 + rand(seed) * 90);
      const height = b.h > 6 ? b.h : 27 + Math.round(rand(seed + 7) * 3) * 6;
      const floors = Math.max(4, Math.round(height / 3));
      const entrances = Math.max(1, Math.min(8, Math.round(b.area / 260)));
      const flats = entrances * floors * 4;
      const active = Math.round((flats * pct) / 100);
      const h: House = {
        id: i + 1, name: `${i + 1}-uy`, pct, entrances, floors, flats, active,
        doneToday: Math.round(active * (0.8 + rand(seed + 3) * 0.2)),
        lng: b.ctr[0], lat: b.ctr[1], height,
      };
      list.push(h);
      geoms.push({ ...b.f, properties: { hid: h.id, color: colorFor(pct), height } });
    });
    st.houses[c.id] = list;
    st.geoms[c.id] = geoms;
    refresh();
  }

  map.on("error", (e) => {
    const m = String((e as unknown as { error?: { message?: string } }).error?.message ?? "");
    if (m.includes("Failed to fetch")) cb.onError("Xarita serveriga ulanib bo'lmadi. Internetni tekshiring.");
  });
  map.on("style.load", decorate);
  map.on("idle", pickHouses);
  map.on("move", placeLabels);
  map.on("click", "eco-houses", (e) => {
    const f = e.features?.[0] as MapGeoJSONFeature | undefined;
    const h = (st.houses[st.complex.id] ?? []).find((x) => x.id === f?.properties.hid);
    if (h) cb.onSelect(h);
  });
  map.on("mouseenter", "eco-houses", () => (map.getCanvas().style.cursor = "pointer"));
  map.on("mouseleave", "eco-houses", () => (map.getCanvas().style.cursor = ""));

  return {
    setComplex(c: Complex) {
      st.complex = c;
      refresh();
      map.flyTo({ center: c.center, zoom: c.zoom, pitch: 62, bearing: -28 + Math.round(rand(c.id.length) * 40), duration: 3500, essential: true });
    },
    setMode(m: Mode) {
      st.mode = m;
      map.setStyle(STYLES[m]);
    },
  };
}

export default function MapDemo() {
  const box = useRef<HTMLDivElement>(null);
  const engine = useRef<ReturnType<typeof createEngine> | null>(null);
  const [mode, setMode] = useState<Mode>("tun");
  const [complex, setComplex] = useState<Complex>(COMPLEXES[0]);
  const [houses, setHouses] = useState<House[]>([]);
  const [selected, setSelected] = useState<House | null>(null);
  const [labels, setLabels] = useState<{ id: number; x: number; y: number }[]>([]);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let disposed = false;
    let map: MlMap | null = null;
    (async () => {
      const ml = await import("maplibre-gl");
      if (disposed || !box.current) return;
      map = new ml.Map({
        container: box.current,
        style: STYLES.tun,
        center: COMPLEXES[0].center,
        zoom: COMPLEXES[0].zoom,
        pitch: 62,
        bearing: -28,
        maxPitch: 80,
        attributionControl: { compact: true },
      });
      map.addControl(new ml.NavigationControl({ visualizePitch: true }), "bottom-right");
      engine.current = createEngine(
        map,
        { complex: COMPLEXES[0], mode: "tun", houses: {}, geoms: {} },
        {
          onHouses: (list) => {
            setHouses(list);
            setSelected((s) => (s && list.find((h) => h.id === s.id)) || list.find((h) => h.pct >= 60) || list[0] || null);
          },
          onLabels: setLabels,
          onSelect: setSelected,
          onError: setErr,
        },
      );
    })();
    return () => {
      disposed = true;
      map?.remove();
      engine.current = null;
    };
  }, []);

  function chooseComplex(c: Complex) {
    setComplex(c);
    setSelected(null);
    engine.current?.setComplex(c);
  }

  function chooseMode(m: Mode) {
    setMode(m);
    engine.current?.setMode(m);
  }

  const totals = houses.reduce((a, h) => ({ flats: a.flats + h.flats, active: a.active + h.active, done: a.done + h.doneToday }), { flats: 0, active: 0, done: 0 });
  const glass = "bg-[rgba(12,28,24,.62)] backdrop-blur-xl border border-white/10 shadow-[0_10px_40px_rgba(0,0,0,.45)]";
  const light = mode === "kun";
  const panel = light ? "bg-white/85 backdrop-blur-xl border border-black/5 shadow-[0_10px_40px_rgba(0,0,0,.15)] text-[#102C25]" : `${glass} text-white`;
  const mut = light ? "text-[#5b6b66]" : "text-[#8fa29b]";

  return (
    <div className="fixed inset-0 bg-[#050b09] font-sans">
      <div ref={box} className="absolute inset-0" />
      {/* bino yorliqlari */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {labels.map((l) => {
          const h = houses.find((x) => x.id === l.id);
          if (!h) return null;
          const sel = selected?.id === h.id;
          return (
            <button
              key={l.id}
              onClick={() => setSelected(h)}
              className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-[10px] px-2.5 py-1 text-xs font-semibold ${panel} ${sel ? "scale-110 ring-2" : ""}`}
              style={{ left: l.x, top: l.y, borderColor: colorFor(h.pct) + "88", ["--tw-ring-color" as string]: colorFor(h.pct) }}
            >
              {h.name} <b style={{ color: colorFor(h.pct) }}>{h.pct}%</b>
            </button>
          );
        })}
      </div>

      {/* yuqori panel */}
      <div className="absolute left-4 right-4 top-4 flex flex-wrap items-center gap-2">
        <div className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-[#A9E86C] text-xs font-black text-[#102C25]">ECO</div>
        <div className={`rounded-2xl p-1 ${panel} flex gap-1 overflow-x-auto`}>
          {COMPLEXES.map((c) => (
            <button
              key={c.id}
              onClick={() => chooseComplex(c)}
              className={`whitespace-nowrap rounded-xl px-3 py-2 text-sm font-semibold ${complex.id === c.id ? "bg-[#A9E86C] text-[#102C25]" : mut}`}
            >
              {c.name}
            </button>
          ))}
        </div>
        <div className="flex-1" />
        <div className={`flex gap-1 rounded-2xl p-1 ${panel}`}>
          {(["tun", "kun"] as Mode[]).map((m) => (
            <button key={m} onClick={() => chooseMode(m)} className={`rounded-xl px-3 py-2 text-sm font-semibold ${mode === m ? "bg-[#A9E86C] text-[#102C25]" : mut}`}>
              {m === "tun" ? "🌙 Tun" : "☀️ Kun"}
            </button>
          ))}
        </div>
      </div>

      {/* KPI */}
      <div className="absolute left-4 top-[76px] hidden gap-2 md:flex">
        {[
          ["Uylar", String(houses.length), complex.district + " tumani"],
          ["Faol xonadonlar", `${totals.active} / ${totals.flats}`, totals.flats ? `${Math.round((totals.active / totals.flats) * 100)}% qamrov` : ""],
          ["Bugun bajarildi", String(totals.done), "22:00 dan beri"],
        ].map(([a, b, c]) => (
          <div key={a} className={`min-w-[150px] rounded-2xl px-4 py-3 ${panel}`}>
            <div className={`text-xs ${mut}`}>{a}</div>
            <div className="text-xl font-bold">{b}</div>
            <div className="text-xs text-[#219653]">{c}</div>
          </div>
        ))}
      </div>

      {/* uy kartasi */}
      {selected && (
        <div className={`absolute bottom-4 left-4 right-4 rounded-2xl p-5 md:bottom-auto md:left-auto md:top-[76px] md:w-[360px] ${panel}`}>
          <div className={`text-sm ${mut}`}>{complex.name}</div>
          <div className="mt-1 flex items-center justify-between">
            <h2 className="text-2xl font-bold">{selected.name}</h2>
            <button onClick={() => setSelected(null)} className={`text-xl ${mut}`} aria-label="Yopish">×</button>
          </div>
          <div className="mt-1 text-sm font-semibold" style={{ color: colorFor(selected.pct) }}>● {selected.pct}% faol</div>
          <div className="mt-3 grid grid-cols-4 gap-2 text-center">
            {[[selected.entrances, "podyezd"], [selected.floors, "qavat"], [selected.flats, "xonadon"], [selected.doneToday, "bugun ✓"]].map(([v, l]) => (
              <div key={String(l)} className={`rounded-xl py-2 ${light ? "bg-black/5" : "bg-white/5"}`}>
                <div className="text-lg font-bold">{v}</div>
                <div className={`text-[11px] ${mut}`}>{l}</div>
              </div>
            ))}
          </div>
          <div className={`mt-3 h-2 overflow-hidden rounded-full ${light ? "bg-black/10" : "bg-white/10"}`}>
            <div className="h-full rounded-full" style={{ width: `${selected.pct}%`, background: colorFor(selected.pct) }} />
          </div>
          <div className="mt-4 grid gap-2">
            <button className="rounded-xl bg-[#A9E86C] py-3 text-sm font-bold text-[#102C25]">Podyezd va xonadonlarni ochish →</button>
            <a
              href={`https://yandex.uz/maps/?rtext=~${selected.lat},${selected.lng}&rtt=auto`}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-xl border border-[#FFDB4D]/50 bg-[#FFDB4D]/15 py-3 text-center text-sm font-bold text-[#c9a400]"
            >
              ▲ Yandex Navigator&apos;da yo&apos;l
            </a>
          </div>
        </div>
      )}

      {/* legenda */}
      <div className={`absolute bottom-4 left-4 hidden items-center gap-3 rounded-2xl px-4 py-3 text-xs md:flex ${panel}`}>
        {BAND.map((b) => (
          <span key={b.label} className="flex items-center gap-1.5">
            <i className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: b.color, boxShadow: `0 0 8px ${b.color}` }} />
            {b.label}
          </span>
        ))}
        <span className={mut}>· Sinov: uylar va foizlar namuna</span>
      </div>

      {err && <div className="absolute left-1/2 top-24 -translate-x-1/2 rounded-xl bg-[#DC4545] px-4 py-2 text-sm text-white">{err}</div>}
    </div>
  );
}
