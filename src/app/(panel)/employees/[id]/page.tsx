import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { formatDate, formatDateTime, formatMoney, addDays, tashkentToday } from "@/lib/format";
import { PageHeader } from "@/components/panel/page";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, STATUS_TONE } from "@/components/ui/badge";
import { Table, THead, TH, TR, TD, EmptyRow } from "@/components/ui/table";

export default async function EmployeeDetail({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireStaff(["super_admin", "operations_manager", "finance_manager"]);
  const { id } = await params;
  const { t, lang } = await getT();
  const sb = await createClient();
  const { data: e } = await sb.from("employees").select("*, user:users(id, email, role, is_active)").eq("id", id).maybeSingle();
  if (!e) notFound();
  const since = addDays(tashkentToday(), -30);
  const userId = (e.user as { id: string } | null)?.id;
  const [{ data: assignments }, { data: att }, { data: tasks }, { data: kpi }, { data: audit }] = await Promise.all([
    sb.from("employee_assignments").select("id, kind, apartments_count, started_at, ended_at, building:buildings(number, complex:residential_complexes(name)), entrance:entrances(number)").eq("employee_id", id).order("started_at", { ascending: false }).limit(20),
    sb.from("attendance").select("work_date, status, check_in_at, check_out_at").eq("employee_id", id).gte("work_date", since).order("work_date", { ascending: false }),
    sb.from("daily_tasks").select("status").eq("employee_id", id).gte("task_date", since),
    sb.from("kpi_records").select("period_month, total, status, eligible_apartments").eq("employee_id", id).order("period_month", { ascending: false }).limit(6),
    me.role === "super_admin" && userId
      ? sb.from("audit_logs").select("id, action, entity, entity_id, created_at").eq("actor_id", userId).order("created_at", { ascending: false }).limit(30)
      : Promise.resolve({ data: [] as { id: number; action: string; entity: string; entity_id: string | null; created_at: string }[] }),
  ]);
  const stat = (s: string) => (tasks ?? []).filter((x) => x.status === s).length;
  const total = (tasks ?? []).filter((x) => x.status !== "blocked").length;

  return (
    <>
      <PageHeader title={e.full_name} description={`${t(`role.${e.position}`)} · ${(e.user as { email: string } | null)?.email ?? ""}`} />
      <div className="grid gap-3 md:grid-cols-4">
        {[["30 kun vazifa", total], [t("task.done"), stat("done")], [t("task.not_placed"), stat("not_placed")], [t("task.problem"), stat("problem")]].map(([l, v]) => (
          <Card key={String(l)} className="p-4"><p className="text-xs text-muted">{l}</p><p className="text-2xl font-extrabold">{v}</p></Card>
        ))}
      </div>
      <div className="mt-3 grid gap-3 xl:grid-cols-2">
        <Card><CardHeader><CardTitle>{lang === "ru" ? "Закрепления" : "Biriktirishlar"}</CardTitle></CardHeader><CardContent className="p-0">
          <Table><THead><tr><TH>Bino</TH><TH>Turi</TH><TH>Xonadon</TH><TH>Davr</TH></tr></THead><tbody>
            {(assignments ?? []).length === 0 && <EmptyRow cols={4} text={t("common.empty")} />}
            {(assignments ?? []).map((a) => {
              const b = a.building as unknown as { number: string; complex: { name: string } };
              return <TR key={a.id}><TD>{b.complex.name}, {b.number}-uy{a.entrance && `, ${(a.entrance as unknown as { number: number }).number}-pod’yezd`}</TD><TD>{a.kind}</TD><TD>{a.apartments_count}</TD>
                <TD className="text-xs">{formatDate(a.started_at)} → {a.ended_at ? formatDate(a.ended_at) : <Badge tone="green">hozir</Badge>}</TD></TR>;
            })}
          </tbody></Table></CardContent></Card>
        <Card><CardHeader><CardTitle>{t("nav.attendance")} (30)</CardTitle></CardHeader><CardContent className="p-0">
          <Table><THead><tr><TH>{t("common.date")}</TH><TH>{t("common.status")}</TH><TH>Keldi</TH><TH>Ketdi</TH></tr></THead><tbody>
            {(att ?? []).length === 0 && <EmptyRow cols={4} text={t("common.empty")} />}
            {(att ?? []).map((a) => <TR key={a.work_date}><TD>{formatDate(a.work_date)}</TD><TD><Badge tone={STATUS_TONE[a.status]}>{t(`att.${a.status}`)}</Badge></TD><TD>{formatDateTime(a.check_in_at)}</TD><TD>{formatDateTime(a.check_out_at)}</TD></TR>)}
          </tbody></Table></CardContent></Card>
        <Card><CardHeader><CardTitle>KPI</CardTitle></CardHeader><CardContent className="p-0">
          <Table><THead><tr><TH>Oy</TH><TH>Xonadon</TH><TH>{t("common.total")}</TH><TH>{t("common.status")}</TH></tr></THead><tbody>
            {(kpi ?? []).length === 0 && <EmptyRow cols={4} text={t("common.empty")} />}
            {(kpi ?? []).map((k) => <TR key={k.period_month}><TD>{k.period_month.slice(0, 7)}</TD><TD>{k.eligible_apartments}</TD><TD className="font-bold">{formatMoney(k.total, lang)}</TD><TD><Badge tone={STATUS_TONE[k.status]}>{t(`rec.${k.status}`)}</Badge></TD></TR>)}
          </tbody></Table></CardContent></Card>
        {me.role === "super_admin" && (
          <Card><CardHeader><CardTitle>{lang === "ru" ? "История действий" : "Faoliyat tarixi"}</CardTitle></CardHeader><CardContent className="p-0">
            <Table><THead><tr><TH>Vaqt</TH><TH>Amal</TH><TH>Obyekt</TH></tr></THead><tbody>
              {(audit ?? []).length === 0 && <EmptyRow cols={3} text={t("common.empty")} />}
              {(audit ?? []).map((a) => <TR key={a.id}><TD className="text-xs">{formatDateTime(a.created_at)}</TD><TD><code className="text-xs">{a.action}</code></TD><TD className="text-xs">{a.entity} {a.entity_id?.slice(0, 8)}</TD></TR>)}
            </tbody></Table></CardContent></Card>
        )}
      </div>
    </>
  );
}
