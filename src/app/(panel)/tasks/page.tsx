import Link from "next/link";
import { Zap, Shuffle } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { formatTime, shiftDate } from "@/lib/format";
import { PageHeader, Pagination, Tabs, withParams } from "@/components/panel/page";
import { Card } from "@/components/ui/card";
import { Badge, STATUS_TONE } from "@/components/ui/badge";
import { Table, THead, TH, TR, TD, EmptyRow } from "@/components/ui/table";
import { Dialog } from "@/components/ui/dialog";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { ExportButtons } from "@/components/panel/export-buttons";
import { LiveRefresh } from "@/components/panel/live-refresh";
import { generateTasks, reassignTasks } from "./actions";

export const metadata = { title: "Kunlik vazifalar" };
const PAGE = 60;

export default async function TasksPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireStaff(["super_admin", "operations_manager"]);
  const { t, lang } = await getT();
  const sp = await searchParams;
  const date = sp.date ?? shiftDate();
  const status = sp.status ?? "all";
  const page = Math.max(1, Number(sp.page ?? 1));
  const sb = await createClient();
  let q = sb.from("daily_tasks").select("id, status, problem, completed_at, qr_verified, geo_verified, geo_distance_m, needs_cleanup, apartment:apartments(id, code, number, floor, building:buildings(number, complex:residential_complexes(name)), entrance:entrances(number)), employee:employees!daily_tasks_employee_id_fkey(id, full_name), original:employees!daily_tasks_original_employee_id_fkey(full_name)", { count: "exact" })
    .eq("task_date", date).order("sort_key").range((page - 1) * PAGE, page * PAGE - 1);
  if (status !== "all") q = q.eq("status", status);
  if (sp.employee) q = q.eq("employee_id", sp.employee);
  const [{ data, count }, { data: all }, { data: workers }, { data: att }] = await Promise.all([
    q,
    sb.from("daily_tasks").select("status, employee_id").eq("task_date", date),
    sb.from("employees").select("id, full_name, is_reserve").eq("position", "worker").eq("is_active", true).order("full_name"),
    sb.from("attendance").select("employee_id, check_in_at").eq("work_date", date),
  ]);
  const by = (s: string) => (all ?? []).filter((x) => x.status === s).length;
  const present = new Set((att ?? []).filter((a) => a.check_in_at).map((a) => a.employee_id));
  type Row = { id: string; status: string; problem: string | null; completed_at: string | null; qr_verified: boolean; geo_verified: boolean; geo_distance_m: number | null; needs_cleanup: boolean;
    apartment: { id: string; code: string; number: string; floor: number; building: { number: string; complex: { name: string } }; entrance: { number: number } };
    employee: { id: string; full_name: string } | null; original: { full_name: string } | null };

  return (
    <>
      <LiveRefresh table="daily_tasks" />
      <PageHeader title={t("nav.tasks")} description={lang === "ru" ? "Задачи открываются автоматически в 22:00. Повторный запуск не создаёт дубликатов." : "Vazifalar har kuni 22:00 da avtomatik ochiladi. Qayta ishga tushirish dublikat yaratmaydi."}
        actions={<>
          <ExportButtons report="tasks" params={{ date, status: status === "all" ? undefined : status, employee: sp.employee }} />
          <Dialog title={lang === "ru" ? "Передать задачи резерву" : "Vazifalarni zaxira xodimga o‘tkazish"} trigger={<Button variant="outline"><Shuffle /> Zaxira</Button>}>
            <ActionForm action={reassignTasks} className="space-y-3">
              <input type="hidden" name="date" value={date} />
              <Field label="Kelmagan xodim"><Select name="from" required>{(workers ?? []).map((w) => <option key={w.id} value={w.id}>{w.full_name} {present.has(w.id) ? "✓" : "— kelmagan"}</option>)}</Select></Field>
              <Field label="Zaxira xodim"><Select name="to" required>{(workers ?? []).sort((a, b) => Number(b.is_reserve) - Number(a.is_reserve)).map((w) => <option key={w.id} value={w.id}>{w.full_name}{w.is_reserve ? " (zaxira)" : ""}</option>)}</Select></Field>
              <p className="text-xs text-muted">Faqat bajarilmagan vazifalar o‘tkaziladi; kelmagan xodim davomatda “Kelmadi” deb belgilanadi.</p>
              <SubmitButton className="w-full">O‘tkazish</SubmitButton>
            </ActionForm>
          </Dialog>
          <ActionForm action={generateTasks}><input type="hidden" name="date" value={date} /><SubmitButton><Zap /> {lang === "ru" ? "Открыть задачи" : "Vazifalarni ochish"}</SubmitButton></ActionForm>
        </>} />
      <form className="mb-3 flex flex-wrap gap-2">
        <Input type="date" name="date" defaultValue={date} className="w-44" />
        <Select name="employee" defaultValue={sp.employee ?? ""} className="w-52"><option value="">{t("common.employee")}: {t("common.all")}</option>{(workers ?? []).map((w) => <option key={w.id} value={w.id}>{w.full_name}</option>)}</Select>
        <input type="hidden" name="status" value={status} />
        <Button type="submit" variant="outline">{t("common.filter")}</Button>
      </form>
      <Tabs active={status} items={[
        { key: "all", label: t("common.all"), count: (all ?? []).length, href: withParams("/tasks", sp, { status: "all", page: undefined }) },
        ...["pending", "done", "not_placed", "problem", "blocked"].map((s) => ({ key: s, label: t(`task.${s}`), count: by(s), href: withParams("/tasks", sp, { status: s, page: undefined }) })),
      ]} />
      <Card className="overflow-hidden">
        <Table>
          <THead><tr><TH>{t("nav.apartments")}</TH><TH>{t("common.employee")}</TH><TH>{t("common.status")}</TH><TH>Vaqt</TH><TH>Joylashuv</TH></tr></THead>
          <tbody>
            {((data ?? []) as unknown as Row[]).length === 0 && <EmptyRow cols={5} text={t("common.empty")} />}
            {((data ?? []) as unknown as Row[]).map((x) => (
              <TR key={x.id}>
                <TD><Link href={`/apartments/${x.apartment.id}`} className="font-semibold hover:underline">{x.apartment.building.complex.name}, {x.apartment.building.number}-uy, {x.apartment.number}</Link>
                  <p className="text-xs text-muted">{x.apartment.entrance.number}-pod’yezd · {x.apartment.floor}-qavat · {x.apartment.code}</p></TD>
                <TD className="text-sm">{x.employee?.full_name ?? "—"}{x.original && x.original.full_name !== x.employee?.full_name && <p className="text-[11px] text-warn">← {x.original.full_name}</p>}</TD>
                <TD><Badge tone={STATUS_TONE[x.status]} dot>{t(`task.${x.status}`)}</Badge>{x.problem && <p className="mt-0.5 text-[11px] text-warn">{t(`problem.${x.problem}`)}</p>}{x.needs_cleanup && <p className="text-[11px] text-danger">tozalash kerak</p>}</TD>
                <TD className="text-xs tabular-nums">{formatTime(x.completed_at)}</TD>
                <TD>{x.geo_verified || x.qr_verified ? <Badge tone="green">✓{x.geo_distance_m != null && ` ${x.geo_distance_m} m`}</Badge> : x.geo_distance_m != null ? <Badge tone="red">{x.geo_distance_m} m</Badge> : "—"}</TD>
              </TR>
            ))}
          </tbody>
        </Table>
        <Pagination page={page} total={count ?? 0} pageSize={PAGE} baseHref={(p) => withParams("/tasks", sp, { page: p })} />
      </Card>
    </>
  );
}
