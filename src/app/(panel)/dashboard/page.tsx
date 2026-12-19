import Link from "next/link";
import {
  Building, BadgeCheck, CalendarX2, UserPlus, ListTodo, CheckCircle2, Hourglass, Gauge, UserCheck, UserX,
  ReceiptText, Banknote, CalendarRange, ArrowDownRight, PiggyBank,
} from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { addDays, formatMoney, formatNumber, tashkentToday } from "@/lib/format";
import { PageHeader, StatCard } from "@/components/panel/page";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { GrowthLine, HBars, IncomeExpenseBars, RevenueArea } from "@/components/panel/charts";
import { Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Dashboard" };

type Stats = Record<string, number | null | string>;
type Series = {
  daily_revenue: { date: string; amount: number }[] | null;
  monthly: { month: string; revenue: number; expenses: number }[] | null;
  customer_growth: { month: string; customers: number }[];
  by_district: { district: string; active: number; revenue: number | null }[];
  renewal: { ended: number; renewed: number };
  workers: { name: string; total: number; done: number; rate: number }[];
};

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ range?: string; district?: string }> }) {
  const profile = await requireStaff(["super_admin", "commercial_manager", "operations_manager", "finance_manager"]);
  const { t, lang } = await getT();
  const sp = await searchParams;
  const range = Number(sp.range ?? 30) || 30;
  const today = tashkentToday();
  const supabase = await createClient();

  const [{ data: stats }, { data: series }, { data: districts }] = await Promise.all([
    supabase.rpc("dashboard_stats"),
    supabase.rpc("dashboard_series", { p_from: addDays(today, -(range - 1)), p_to: today, p_district: sp.district || null }),
    supabase.from("districts").select("id,name").order("name"),
  ]);
  const s = (stats ?? {}) as Stats;
  const se = (series ?? { customer_growth: [], by_district: [], renewal: { ended: 0, renewed: 0 }, workers: [] }) as Series;
  const n = (k: string) => Number(s[k] ?? 0);
  const fin = s.revenue_month !== null && s.revenue_month !== undefined;
  const plan = n("tasks_total");
  const completed = n("tasks_done") + n("tasks_not_placed");
  const completion = plan ? Math.round((completed / plan) * 100) : 0;
  const renewalRate = se.renewal.ended ? Math.round((se.renewal.renewed / se.renewal.ended) * 100) : 0;
  const absent = Math.max(0, n("workers_total") - n("workers_present"));

  return (
    <>
      <PageHeader
        title={`${t("dash.greeting")}, ${profile.full_name.split(" ")[0]} 👋`}
        description={new Intl.DateTimeFormat(lang === "ru" ? "ru-RU" : "uz-UZ", { dateStyle: "full", timeZone: "Asia/Tashkent" }).format(new Date())}
        actions={
          <form className="flex gap-2">
            <Select name="district" defaultValue={sp.district ?? ""} className="w-40">
              <option value="">{t("common.district")}: {t("common.all")}</option>
              {(districts ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
            <Select name="range" defaultValue={String(range)} className="w-32">
              <option value="7">7 kun</option><option value="30">30 kun</option><option value="90">90 kun</option><option value="365">1 yil</option>
            </Select>
            <Button variant="outline" type="submit">{t("common.filter")}</Button>
          </form>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-4">
        <StatCard label={t("dash.apartments_total")} value={formatNumber(n("apartments_total"))} icon={Building} tone="dark" href="/apartments" />
        <StatCard label={t("dash.subs_active")} value={formatNumber(n("subs_active"))} icon={BadgeCheck} tone="green" href="/subscriptions?status=active" delay={40} />
        <StatCard label={t("dash.subs_expired")} value={formatNumber(n("subs_expired"))} icon={CalendarX2} tone="red" href="/subscriptions?status=expired" delay={80} />
        <StatCard label={t("dash.customers_new")} value={formatNumber(n("customers_new_30d"))} icon={UserPlus} tone="blue" href="/customers" delay={120} />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[1.35fr_1fr]">
        <Card className="overflow-hidden animate-fade-up">
          <div className="relative bg-brand-800 p-5 text-white">
            <div className="absolute inset-0 bg-grid opacity-[0.07]" />
            <div className="relative flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-lime/80">{t("dash.plan")} · {String(s.date ?? "")}</p>
                <p className="mt-1 text-4xl font-extrabold tabular-nums">{completion}%</p>
                <p className="text-sm text-white/60">{t("dash.completion")}</p>
              </div>
              <div className="relative size-24">
                <svg viewBox="0 0 36 36" className="size-24 -rotate-90">
                  <circle cx="18" cy="18" r="15.5" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="3.5" />
                  <circle cx="18" cy="18" r="15.5" fill="none" stroke="#A9E86C" strokeWidth="3.5" strokeLinecap="round" strokeDasharray={`${(completion / 100) * 97.4} 97.4`} />
                </svg>
                <Gauge className="absolute inset-0 m-auto size-7 text-lime" />
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 divide-line sm:grid-cols-4 sm:divide-x">
            {[
              { l: t("dash.plan"), v: plan, i: ListTodo, c: "text-ink" },
              { l: t("dash.done"), v: n("tasks_done"), i: CheckCircle2, c: "text-info" },
              { l: t("dash.remaining"), v: n("tasks_pending"), i: Hourglass, c: "text-ok" },
              { l: t("task.not_placed") + " / " + t("task.problem"), v: n("tasks_not_placed") + n("tasks_problem"), i: CalendarX2, c: "text-warn" },
            ].map((x) => (
              <Link href="/tasks" key={x.l} className="p-4 transition hover:bg-surface-2">
                <x.i className={`mb-1 size-4 ${x.c}`} />
                <p className="text-xl font-extrabold tabular-nums">{formatNumber(x.v)}</p>
                <p className="text-[11px] font-semibold text-muted">{x.l}</p>
              </Link>
            ))}
          </div>
        </Card>
        <div className="grid grid-cols-2 gap-3">
          <StatCard label={t("dash.workers_present")} value={`${n("workers_present")} / ${n("workers_total")}`} icon={UserCheck} tone="green" href="/attendance" />
          <StatCard label={t("dash.workers_absent")} value={absent} icon={UserX} tone={absent ? "red" : "green"} href="/attendance" />
          <StatCard label={t("dash.payments_pending")} value={n("payments_pending")} icon={ReceiptText} tone="yellow" href={fin ? "/payments" : undefined} />
          <StatCard label={t("nav.complaints")} value={n("complaints_open")} icon={CalendarRange} tone="red" href="/complaints" />
        </div>
      </div>

      {fin && (
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label={t("dash.revenue_today")} value={formatMoney(n("revenue_today"), lang)} icon={Banknote} tone="lime" href="/income" />
          <StatCard label={t("dash.revenue_month")} value={formatMoney(n("revenue_month"), lang)} icon={Banknote} tone="green" href="/income" />
          <StatCard label={t("dash.expenses_month")} value={formatMoney(n("expenses_month"), lang)} icon={ArrowDownRight} tone="blue" href="/expenses" />
          <StatCard label={t("dash.profit")} value={formatMoney(n("profit_month"), lang)} icon={PiggyBank} tone={n("profit_month") >= 0 ? "dark" : "red"} href="/pnl" />
        </div>
      )}

      <div className="mt-3 grid gap-3 xl:grid-cols-2">
        {se.daily_revenue && (
          <Card><CardHeader><div><CardTitle>{t("dash.chart.daily")}</CardTitle><CardDescription>{range} kun · so‘m</CardDescription></div></CardHeader>
            <CardContent><RevenueArea data={se.daily_revenue} name={t("dash.revenue_today")} /></CardContent></Card>
        )}
        {se.monthly && (
          <Card><CardHeader><div><CardTitle>{t("dash.chart.monthly")}</CardTitle><CardDescription>so‘m</CardDescription></div></CardHeader>
            <CardContent><IncomeExpenseBars data={se.monthly} labels={[t("nav.income"), t("nav.expenses")]} /></CardContent></Card>
        )}
        <Card><CardHeader><div><CardTitle>{t("dash.chart.growth")}</CardTitle><CardDescription>{t("nav.customers")}</CardDescription></div></CardHeader>
          <CardContent><GrowthLine data={se.customer_growth} name={t("nav.customers")} /></CardContent></Card>
        <Card><CardHeader><div><CardTitle>{t("dash.chart.district")}</CardTitle><CardDescription>{t("dash.subs_active")}</CardDescription></div></CardHeader>
          <CardContent><HBars data={se.by_district.map((d) => ({ label: d.district, value: d.active }))} name={t("dash.subs_active")} /></CardContent></Card>
        <Card><CardHeader><div><CardTitle>{t("dash.chart.workers")}</CardTitle><CardDescription>{range} kun · %</CardDescription></div></CardHeader>
          <CardContent><HBars data={se.workers.map((w) => ({ label: w.name, value: Number(w.rate) }))} name={t("dash.completion")} unit="%" /></CardContent></Card>
        <Card>
          <CardHeader><div><CardTitle>{t("dash.chart.renewal")}</CardTitle><CardDescription>{range} kun</CardDescription></div></CardHeader>
          <CardContent>
            <p className="text-5xl font-extrabold tracking-tight tabular-nums">{renewalRate}%</p>
            <p className="mt-1 text-sm text-muted">{se.renewal.renewed} / {se.renewal.ended} abonement yangilandi</p>
            <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-ok" style={{ width: `${renewalRate}%` }} /></div>
            <h4 className="mb-2 mt-6 text-sm font-bold">{t("dash.ranking")}</h4>
            <ol className="space-y-1.5">
              {se.workers.slice(0, 5).map((w, i) => (
                <li key={w.name} className="flex items-center gap-3 rounded-xl bg-surface-2 px-3 py-2 text-sm">
                  <span className="grid size-6 place-items-center rounded-lg bg-brand-800 text-[11px] font-extrabold text-lime">{i + 1}</span>
                  <span className="flex-1 font-semibold">{w.name}</span>
                  <span className="tabular-nums text-muted">{w.done}/{w.total}</span>
                  <span className="w-12 text-right font-bold tabular-nums">{w.rate}%</span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
