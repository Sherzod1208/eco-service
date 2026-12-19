import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { formatDate, monthStart, tashkentToday } from "@/lib/format";
import { PageHeader } from "@/components/panel/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ExportButtons } from "@/components/panel/export-buttons";
import { Ledger } from "@/components/panel/ledger";

export const metadata = { title: "Daromadlar" };

export default async function IncomePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireStaff(["finance_manager"]);
  const { t, lang } = await getT();
  const sp = await searchParams;
  const today = tashkentToday();
  const from = sp.from ?? monthStart(today), to = sp.to ?? today;
  const sb = await createClient();
  const { data } = await sb.from("income_records").select("id, received_on, category, amount, description, is_void, void_reason, payment_id, service_start, service_end").gte("received_on", from).lte("received_on", to).order("received_on", { ascending: false }).limit(1000);
  return (
    <>
      <PageHeader title={t("nav.income")} description="Pul tushumi sanasi va xizmat davri alohida saqlanadi (P&L xizmat davri bo‘yicha hisoblanadi)"
        actions={<><form className="flex gap-2"><Input type="date" name="from" defaultValue={from} className="w-40" /><Input type="date" name="to" defaultValue={to} className="w-40" /><Button variant="outline" type="submit">{t("common.filter")}</Button></form>
          <ExportButtons report="income" params={{ from, to }} /></>} />
      <Ledger kind="income" t={t} lang={lang} categories={["subscription", "one_time", "extra"]} today={today}
        rows={(data ?? []).map((r) => ({ id: r.id, date: r.received_on, category: r.category, amount: r.amount, description: r.description, is_void: r.is_void, void_reason: r.void_reason,
          locked: !!r.payment_id, extra: r.service_start ? `Xizmat davri: ${formatDate(r.service_start)} – ${formatDate(r.service_end)}` : undefined }))} />
    </>
  );
}
