"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";

export type GridApartment = {
  id: string;
  code: string;
  number: string;
  floor: number;
  entrance: number;
  status: "active" | "pending_payment" | "expired" | "paused" | null;
  endDate: string | null;
  daysLeft: number | null;
  worker: string | null;
  today: { status: string; at: string | null; by: string | null } | null;
  customer: { id: string; full_name: string; phone: string | null } | null;
};

const TONE: Record<string, string> = {
  active: "bg-ok text-white",
  pending_payment: "bg-warn text-white",
  expired: "bg-danger text-white",
  paused: "bg-info/80 text-white",
};
const LABEL: Record<string, string> = {
  active: "Faol",
  pending_payment: "To‘lov kutilmoqda",
  expired: "Muddati tugagan",
  paused: "To‘xtatilgan",
};
const TODAY: Record<string, string> = {
  done: "olib ketildi",
  pending: "kutilmoqda",
  not_placed: "chiqarilmagan",
  problem: "muammo",
  blocked: "kirib bo‘lmadi",
};

export function BuildingGrid({ apartments, floors, entrances }: { apartments: GridApartment[]; floors: number; entrances: number[] }) {
  const [sel, setSel] = useState<GridApartment | null>(() => apartments.find((a) => a.status === "active") ?? apartments[0] ?? null);

  const cells = useMemo(() => {
    const m = new Map<string, GridApartment[]>();
    for (const a of apartments) {
      const k = `${a.entrance}:${a.floor}`;
      m.set(k, [...(m.get(k) ?? []), a]);
    }
    for (const v of m.values()) v.sort((x, y) => Number(x.number) - Number(y.number) || x.number.localeCompare(y.number));
    return m;
  }, [apartments]);

  const floorList = useMemo(() => {
    const fs = new Set(apartments.map((a) => a.floor));
    for (let f = 1; f <= floors; f++) fs.add(f);
    return [...fs].sort((a, b) => b - a);
  }, [apartments, floors]);

  const stat = (e: number) => {
    const list = apartments.filter((a) => a.entrance === e);
    const active = list.filter((a) => a.status === "active").length;
    const workers = [...new Set(list.map((a) => a.worker).filter(Boolean))];
    return { pct: list.length ? Math.round((active / list.length) * 100) : 0, workers };
  };

  const total = apartments.length;
  const count = (s: string) => apartments.filter((a) => a.status === s).length;
  const doneToday = apartments.filter((a) => a.today?.status === "done").length;

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
      <div className="min-w-0 rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-semibold">
          <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-full bg-ok" />Faol ({count("active")})</span>
          <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-full bg-warn" />To‘lov kutilmoqda ({count("pending_payment")})</span>
          <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-full bg-danger" />Muddati tugagan ({count("expired")})</span>
          <span className="flex items-center gap-1.5"><i className="size-2.5 rounded border border-dashed border-muted" />Abonent emas ({total - count("active") - count("pending_payment") - count("expired") - count("paused")})</span>
          <span className="flex items-center gap-1.5"><Check className="size-3.5 text-ok" />bugun olib ketildi ({doneToday})</span>
        </div>
        <div className="overflow-x-auto pb-2">
          <table className="border-separate border-spacing-x-2 border-spacing-y-1.5">
            <thead>
              <tr>
                <th />
                {entrances.map((e) => {
                  const s = stat(e);
                  return (
                    <th key={e} className="px-1 pb-2">
                      <div className="rounded-xl border border-line px-3 py-2 text-center">
                        <p className="text-sm font-extrabold">{e}-pod’yezd</p>
                        <p className="text-[11px] font-medium text-muted">{s.workers.join(", ") || "ishchi yo‘q"} · {s.pct}% faol</p>
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {floorList.map((f) => (
                <tr key={f}>
                  <td className="whitespace-nowrap pr-2 text-xs font-semibold text-muted">{f}-qavat</td>
                  {entrances.map((e) => (
                    <td key={e} className="px-1">
                      <div className="flex gap-1.5">
                        {(cells.get(`${e}:${f}`) ?? []).map((a) => (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => setSel(a)}
                            title={`${a.number}-xonadon${a.status ? " · " + LABEL[a.status] : ""}`}
                            className={cn(
                              "relative grid h-9 min-w-10 place-items-center rounded-lg px-1.5 text-xs font-bold tabular-nums transition hover:scale-105",
                              a.status ? TONE[a.status] : "border border-dashed border-muted/50 text-muted",
                              sel?.id === a.id && "ring-2 ring-info ring-offset-2 ring-offset-surface",
                            )}
                          >
                            {a.number}
                            {a.today?.status === "done" && (
                              <span className="absolute -right-1 -top-1 grid size-3.5 place-items-center rounded-full bg-surface text-ok shadow"><Check className="size-2.5" strokeWidth={4} /></span>
                            )}
                          </button>
                        ))}
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="h-fit rounded-2xl border border-line bg-surface p-5 xl:sticky xl:top-20">
        {sel ? (
          <>
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Tanlangan xonadon</p>
            <h2 className="mt-1 text-2xl font-extrabold">{sel.number}-xonadon</h2>
            <p className="text-sm text-muted">{sel.entrance}-pod’yezd · {sel.floor}-qavat · ID {sel.code}</p>
            <div className="mt-3">
              {sel.status ? (
                <span className={cn("rounded-full px-2.5 py-1 text-xs font-bold", sel.status === "active" ? "bg-ok/15 text-ok" : sel.status === "pending_payment" ? "bg-warn/15 text-warn" : "bg-danger/15 text-danger")}>
                  ● {LABEL[sel.status]}{sel.status === "active" && sel.daysLeft !== null ? ` · ${sel.daysLeft} kun qoldi` : ""}
                </span>
              ) : (
                <span className="rounded-full bg-surface-2 px-2.5 py-1 text-xs font-bold text-muted">Abonent emas</span>
              )}
            </div>
            <dl className="mt-4 divide-y divide-line text-sm">
              {[
                ["Mijoz", sel.customer?.full_name ?? "—"],
                ["Telefon", sel.customer?.phone ?? "—"],
                ["Muddat", sel.endDate ? `${formatDate(sel.endDate)} gacha` : "—"],
                ["Ishchi", sel.worker ?? "—"],
                [
                  "Bugun",
                  sel.today
                    ? `${sel.today.status === "done" ? "✓ " : ""}${TODAY[sel.today.status] ?? sel.today.status}${sel.today.at ? ", " + new Date(sel.today.at).toLocaleTimeString("uz-UZ", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tashkent" }) : ""}${sel.today.by ? " · " + sel.today.by : ""}`
                    : "vazifa yo‘q",
                ],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 py-2.5">
                  <dt className="text-muted">{k}</dt>
                  <dd className={cn("text-right font-semibold", k === "Bugun" && sel.today?.status === "done" && "text-ok")}>{v}</dd>
                </div>
              ))}
            </dl>
            <Button asChild className="mt-4 w-full"><Link href={`/apartments/${sel.id}`}>Xonadon kartasi →</Link></Button>
          </>
        ) : (
          <p className="text-sm text-muted">Bu uyda xonadonlar yo‘q.</p>
        )}
      </div>
    </div>
  );
}
