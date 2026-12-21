import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";

/** Botning asosiy xabari uchun rasm-karta (PNG). Matnlar tayyor holda keladi. */
export type StatusCard = {
  pill: string;
  tone: "ok" | "warn" | "bad" | "none";
  big: string; // "12 kun" yoki "—"
  bigLabel: string; // "abonement tugashiga qoldi"
  progress: number | null; // 0..1, o'tgan qism
  address: string;
  apartment: string; // "48-xon."
  todayLabel: string; // "Bugun"
  today: string; // "22:00 dan keyin"
  todayDone: boolean;
};

const TONE = {
  ok: { bg: "#A9E86C", fg: "#102C25" },
  warn: { bg: "#D99A16", fg: "#FFFFFF" },
  bad: { bg: "#DC4545", fg: "#FFFFFF" },
  none: { bg: "#3a5a50", fg: "#FFFFFF" },
};

let fonts: Promise<{ regular: Buffer; bold: Buffer }> | null = null;
function loadFonts() {
  const dir = path.join(process.cwd(), "src/assets/fonts");
  fonts ??= Promise.all([readFile(path.join(dir, "DejaVuSans.ttf")), readFile(path.join(dir, "DejaVuSans-Bold.ttf"))]).then(([regular, bold]) => ({ regular, bold }));
  return fonts;
}

export async function renderStatusCard(c: StatusCard): Promise<Buffer> {
  const f = await loadFonts();
  const tone = TONE[c.tone];
  const W = 1040, H = 560;
  const res = new ImageResponse(
    (
      <div style={{ width: W, height: H, display: "flex", flexDirection: "column", padding: 56, position: "relative", fontFamily: "DejaVu", color: "#fff", background: "linear-gradient(135deg, #0b201b 0%, #102C25 45%, #1f4a3d 100%)" }}>
        {/* yorug'lik doirasi */}
        <div style={{ position: "absolute", right: -160, bottom: -200, width: 560, height: 560, borderRadius: 9999, background: "radial-gradient(circle, rgba(169,232,108,0.28) 0%, rgba(169,232,108,0) 70%)", display: "flex" }} />
        <div style={{ position: "absolute", left: -120, top: -160, width: 380, height: 380, borderRadius: 9999, background: "radial-gradient(circle, rgba(57,132,213,0.18) 0%, rgba(57,132,213,0) 70%)", display: "flex" }} />

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <div style={{ width: 64, height: 64, borderRadius: 18, background: "#A9E86C", display: "flex", alignItems: "center", justifyContent: "center" }}>
              {/* barg belgisi */}
              <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#102C25" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
                <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
              </svg>
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: 0.5 }}>ECO SERVICE</div>
              <div style={{ fontSize: 17, color: "#A9E86C", letterSpacing: 4 }}>WASTE PICKUP</div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, background: tone.bg, color: tone.fg, borderRadius: 999, padding: "12px 24px", fontSize: 24, fontWeight: 700 }}>
            <div style={{ width: 14, height: 14, borderRadius: 99, background: tone.fg, display: "flex" }} />
            {c.pill}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", marginTop: 46 }}>
          <div style={{ fontSize: c.big.length > 8 ? 84 : 104, fontWeight: 700, color: c.tone === "ok" ? "#A9E86C" : "#fff", lineHeight: 1 }}>{c.big}</div>
          <div style={{ fontSize: 28, color: "#b9d0c6", marginTop: 12 }}>{c.bigLabel}</div>
        </div>

        {c.progress !== null && (
          <div style={{ display: "flex", height: 16, borderRadius: 99, background: "rgba(255,255,255,0.12)", marginTop: 34, overflow: "hidden" }}>
            <div style={{ display: "flex", width: `${Math.round(Math.min(1, Math.max(0.03, c.progress)) * 100)}%`, height: "100%", borderRadius: 99, background: tone.bg }} />
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", marginTop: "auto", gap: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 27 }}>
            <div style={{ display: "flex", fontWeight: 700 }}>{c.address}</div>
            <div style={{ display: "flex", color: "#b9d0c6" }}>{c.apartment}</div>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 27 }}>
            <div style={{ display: "flex", color: "#b9d0c6" }}>{c.todayLabel}</div>
            <div style={{ display: "flex", fontWeight: 700, color: c.todayDone ? "#A9E86C" : "#fff" }}>{c.today}</div>
          </div>
        </div>
      </div>
    ),
    {
      width: W,
      height: H,
      fonts: [
        { name: "DejaVu", data: f.regular, weight: 400, style: "normal" },
        { name: "DejaVu", data: f.bold, weight: 700, style: "normal" },
      ],
    },
  );
  return Buffer.from(await res.arrayBuffer());
}
