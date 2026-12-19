import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { monthStart, tashkentToday } from "@/lib/format";
import { PageHeader } from "@/components/panel/page";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { ExportButtons } from "@/components/panel/export-buttons";
import { Ledger } from "@/components/panel/ledger";

export const metadata = { title: "Xarajatlar" };
const CATS = ["salary", "kpi", "bags", "gloves", "uniform", "transport", "marketing", "tax", "software", "other"];

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireStaff(["finance_manager"]);
  const { t, lang } = await getT();
  const sp = await searchParams;
  const today = tashkentToday();
  const from = sp.from ?? monthStart(today), to = sp.to ?? today;
  const sb = await createClient();
  let q = sb.from("expenses").select("id, spent_on, category, amount, description, is_void, void_reason, payroll_id").gte("spent_on", from).lte("spent_on", to).order("spent_on", { ascending: false });
  if (sp.category) q = q.eq("category", sp.category);
  const { data } = await q;
  return (
    <>
      <PageHeader title={t("nav.expenses")} actions={<>
        <form className="flex flex-wrap gap-2"><Input type="date" name="from" defaultValue={from} className="w-40" /><Input type="date" name="to" defaultValue={to} className="w-40" />
          <Select name="category" defaultValue={sp.category ?? ""} className="w-44"><option value="">{t("common.all")}</option>{CATS.map((c) => <option key={c} value={c}>{t(`exp.${c}`)}</option>)}</Select>
          <Button variant="outline" type="submit">{t("common.filter")}</Button></form>
        <ExportButtons report="expenses" params={{ from, to, category: sp.category }} /></>} />
      <Ledger kind="expenses" t={t} lang={lang} categories={CATS} today={today}
        rows={(data ?? []).map((r) => ({ id: r.id, date: r.spent_on, category: r.category, amount: r.amount, description: r.description, is_void: r.is_void, void_reason: r.void_reason, locked: !!r.payroll_id, extra: r.payroll_id ? "oylik vedomostidan" : undefined }))} />
    </>
  );
}
