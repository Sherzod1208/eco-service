"use client";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

const axis = { stroke: "var(--muted)", fontSize: 11, tickLine: false, axisLine: false } as const;
const fmt = (v: number) => {
  const a = Math.abs(v);
  if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(".0", "") + " mln";
  if (a >= 1e3) return Math.round(v / 1e3) + " ming";
  return String(v);
};
const full = (v: number) => new Intl.NumberFormat("ru-RU").format(v).replace(/\u00a0/g, " ");

function TooltipBox({ active, payload, label, unit }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string; unit?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-line bg-surface px-3 py-2 text-xs shadow-xl">
      <p className="mb-1 font-bold text-ink">{label}</p>
      {payload.map((p) => (
        <p key={p.name} className="flex items-center gap-2 text-ink">
          <span className="size-2 rounded-full" style={{ background: p.color }} />
          <span className="text-muted">{p.name}:</span> <b className="tabular-nums">{full(p.value)}{unit ? " " + unit : ""}</b>
        </p>
      ))}
    </div>
  );
}

export function RevenueArea({ data, name }: { data: { date: string; amount: number }[]; name: string }) {
  const rows = data.map((d) => ({ ...d, label: d.date.slice(8, 10) + "." + d.date.slice(5, 7) }));
  return (
    <ResponsiveContainer width="100%" height={240}>
      <AreaChart data={rows} margin={{ left: -12, right: 8, top: 8 }}>
        <defs>
          <linearGradient id="rev" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--series-1)" stopOpacity={0.28} />
            <stop offset="100%" stopColor="var(--series-1)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="var(--grid)" vertical={false} />
        <XAxis dataKey="label" {...axis} minTickGap={18} />
        <YAxis {...axis} tickFormatter={fmt} width={64} />
        <Tooltip content={<TooltipBox unit="so‘m" />} cursor={{ stroke: "var(--muted)", strokeDasharray: 4 }} />
        <Area type="monotone" dataKey="amount" name={name} stroke="var(--series-1)" strokeWidth={2} fill="url(#rev)" activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--surface)" }} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function IncomeExpenseBars({ data, labels }: { data: { month: string; revenue: number; expenses: number }[]; labels: [string, string] }) {
  return (
    <div>
      <div className="mb-2 flex gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: "var(--series-1)" }} />{labels[0]}</span>
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: "var(--series-2)" }} />{labels[1]}</span>
      </div>
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={data} margin={{ left: -12, right: 8 }} barGap={2}>
          <CartesianGrid stroke="var(--grid)" vertical={false} />
          <XAxis dataKey="month" {...axis} />
          <YAxis {...axis} tickFormatter={fmt} width={64} />
          <Tooltip content={<TooltipBox unit="so‘m" />} cursor={{ fill: "var(--grid)", opacity: 0.5 }} />
          <Bar dataKey="revenue" name={labels[0]} fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={22} />
          <Bar dataKey="expenses" name={labels[1]} fill="var(--series-2)" radius={[4, 4, 0, 0]} maxBarSize={22} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function GrowthLine({ data, name }: { data: { month: string; customers: number }[]; name: string }) {
  return (
    <ResponsiveContainer width="100%" height={200}>
      <LineChart data={data} margin={{ left: -12, right: 12, top: 8 }}>
        <CartesianGrid stroke="var(--grid)" vertical={false} />
        <XAxis dataKey="month" {...axis} />
        <YAxis {...axis} width={40} allowDecimals={false} />
        <Tooltip content={<TooltipBox />} cursor={{ stroke: "var(--muted)", strokeDasharray: 4 }} />
        <Line type="monotone" dataKey="customers" name={name} stroke="var(--series-1)" strokeWidth={2} dot={{ r: 4, fill: "var(--series-1)", stroke: "var(--surface)", strokeWidth: 2 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function HBars({ data, name, unit }: { data: { label: string; value: number }[]; name: string; unit?: string }) {
  return (
    <ResponsiveContainer width="100%" height={Math.max(120, data.length * 38)}>
      <BarChart data={data} layout="vertical" margin={{ left: 0, right: 16 }}>
        <XAxis type="number" hide />
        <YAxis type="category" dataKey="label" {...axis} width={130} />
        <Tooltip content={<TooltipBox unit={unit} />} cursor={{ fill: "var(--grid)", opacity: 0.5 }} />
        <Bar dataKey="value" name={name} fill="var(--series-1)" radius={[0, 4, 4, 0]} maxBarSize={18} label={{ position: "right", fontSize: 11, fill: "var(--text)", formatter: (v: unknown) => full(Number(v)) }} />
      </BarChart>
    </ResponsiveContainer>
  );
}
