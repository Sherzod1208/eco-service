import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { formatMoney, monthStart, tashkentToday } from "@/lib/format";
import { PageHeader } from "@/components/panel/page";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ExportButtons } from "@/components/panel/export-buttons";
import { cn } from "@/lib/utils";

export const metadata = { title: "P&L" };

export default async function PnlPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireStaff(["finance_manager"]);
  const { t, lang } = await getT();
  const sp = await searchParams;
  const today = tashkentToday();
  const from = sp.from ?? monthStart(today), to = sp.to ?? today;
  const sb = await createClient();
  const { data } = await sb.rpc("pnl_report", { p_from: from, p_to: to });
  const d = (data ?? {}) as Record<string, number> & { expenses_by_category: Record<string, number>; income_by_category: Record<string, number> };
  const lines: { label: string; v: number; strong?: boolean; minus?: boolean; tone?: string }[] = [
    { label: "Jami daromad (xizmat davri bo‘yicha)", v: d.revenue, strong: true },
    { label: "Xizmat tannarxi (oylik, KPI, paketlar, qo‘lqop, kiyim, transport)", v: d.cost_of_service, minus: true },
    { label: "Yalpi foyda", v: d.gross_profit, strong: true },
    { label: "Operatsion xarajatlar (marketing, dastur, boshqa)", v: d.operating_expenses, minus: true },
    { label: "Soliqlar", v: d.taxes, minus: true },
    { label: "Sof foyda", v: d.net_profit, strong: true, tone: (d.net_profit ?? 0) >= 0 ? "text-ok" : "text-danger" },
  ];
  return (
    <>
      <PageHeader title="P&L" description="Foyda va zarar hisoboti" actions={<>
        <form className="flex gap-2"><Input type="date" name="from" defaultValue={from} className="w-40" /><Input type="date" name="to" defaultValue={to} className="w-40" /><Button variant="outline" type="submit">{t("common.filter")}</Button></form>
        <ExportButtons report="pnl" params={{ from, to }} /></>} />
      <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
        <Card><CardHeader><CardTitle>Hisobot</CardTitle></CardHeader><CardContent className="space-y-1">
          {lines.map((l) => (
            <div key={l.label} className={cn("flex items-center justify-between rounded-xl px-4 py-3", l.strong ? "bg-surface-2" : "")}>
              <span className={cn("text-sm", l.strong ? "font-bold" : "text-muted")}>{l.minus ? "− " : ""}{l.label}</span>
              <span className={cn("tabular-nums", l.strong ? "text-lg font-extrabold" : "font-semibold", l.tone)}>{formatMoney(l.v ?? 0, lang)}</span>
            </div>
          ))}
        </CardContent></Card>
        <div className="space-y-3">
          <Card className="p-5"><p className="text-xs text-muted">Pul tushumi (kassa usuli)</p><p className="text-2xl font-extrabold">{formatMoney(d.cash_revenue ?? 0, lang)}</p>
            <p className="mt-1 text-xs text-muted">Oldindan to‘langan abonementlarning keyingi davrga tegishli qismi daromadga kiritilmaydi.</p></Card>
          <Card><CardHeader><div><CardTitle>Xarajatlar tarkibi</CardTitle><CardDescription>{t("nav.expenses")}</CardDescription></div></CardHeader><CardContent className="space-y-1.5">
            {Object.entries(d.expenses_by_category ?? {}).map(([k, v]) => <div key={k} className="flex justify-between text-sm"><span>{t(`exp.${k}`)}</span><b className="tabular-nums">{formatMoney(v, lang)}</b></div>)}
          </CardContent></Card>
          <Card><CardHeader><CardTitle>Daromad turlari</CardTitle></CardHeader><CardContent className="space-y-1.5">
            {Object.entries(d.income_by_category ?? {}).map(([k, v]) => <div key={k} className="flex justify-between text-sm"><span>{t(`inc.${k}`)}</span><b className="tabular-nums">{formatMoney(v, lang)}</b></div>)}
          </CardContent></Card>
        </div>
      </div>
    </>
  );
}
