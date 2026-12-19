import { FileBarChart } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { monthStart, tashkentToday } from "@/lib/format";
import { REPORTS } from "@/lib/reports";
import { PageHeader } from "@/components/panel/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";

export const metadata = { title: "Hisobotlar" };
const LABEL: Record<string, string> = { payments: "nav.payments", subscriptions: "nav.subscriptions", tasks: "nav.tasks", attendance: "nav.attendance", kpi: "nav.kpi", income: "nav.income", expenses: "nav.expenses", pnl: "nav.pnl", customers: "nav.customers" };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireStaff(["super_admin", "finance_manager", "operations_manager", "commercial_manager"]);
  const { t } = await getT();
  const sp = await searchParams;
  const today = tashkentToday();
  const sb = await createClient();
  const [{ data: districts }, { data: workers }] = await Promise.all([
    sb.from("districts").select("id, name").order("name"),
    sb.from("employees").select("id, full_name").eq("position", "worker").order("full_name"),
  ]);
  const available = Object.entries(REPORTS).filter(([, d]) => me.role === "super_admin" || d.roles.includes(me.role));
  return (
    <>
      <PageHeader title={t("nav.reports")} description="Sana, hudud, xodim va status bo‘yicha filtr; Excel va PDF eksport" />
      <Card className="mb-4 p-4">
        <form className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <Input type="date" name="from" defaultValue={sp.from ?? monthStart(today)} />
          <Input type="date" name="to" defaultValue={sp.to ?? today} />
          <Select name="district" defaultValue={sp.district ?? ""}><option value="">{t("common.district")}</option>{(districts ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>
          <Select name="employee" defaultValue={sp.employee ?? ""}><option value="">{t("common.employee")}</option>{(workers ?? []).map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}</Select>
          <Input name="status" defaultValue={sp.status} placeholder="status (ixtiyoriy)" />
          <Button type="submit" variant="outline">{t("common.filter")}</Button>
        </form>
      </Card>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {available.map(([key]) => {
          const q = new URLSearchParams(Object.entries({ from: sp.from ?? monthStart(today), to: sp.to ?? today, district: sp.district, employee: sp.employee, status: sp.status, date: sp.to ?? today }).filter(([, v]) => v) as [string, string][]).toString();
          return (
            <Card key={key} className="flex items-center gap-4 p-5">
              <span className="grid size-11 place-items-center rounded-xl bg-brand-800 text-lime"><FileBarChart className="size-5" /></span>
              <div className="flex-1"><p className="font-bold">{t(LABEL[key])}</p></div>
              <div className="flex gap-1.5">
                <Button asChild size="sm" variant="outline"><a href={`/api/export/${key}?format=xlsx&${q}`}>Excel</a></Button>
                <Button asChild size="sm" variant="outline"><a href={`/api/export/${key}?format=pdf&${q}`}>PDF</a></Button>
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}
