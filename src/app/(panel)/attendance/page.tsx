import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { formatTime, shiftDate } from "@/lib/format";
import { PageHeader } from "@/components/panel/page";
import { Card } from "@/components/ui/card";
import { Badge, STATUS_TONE } from "@/components/ui/badge";
import { Table, THead, TH, TR, TD, EmptyRow } from "@/components/ui/table";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { ExportButtons } from "@/components/panel/export-buttons";
import { LiveRefresh } from "@/components/panel/live-refresh";
import { markAttendance } from "../tasks/actions";

export const metadata = { title: "Davomat" };

export default async function AttendancePage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const me = await requireStaff(["super_admin", "operations_manager"]);
  const { t, lang } = await getT();
  const sp = await searchParams;
  const date = sp.date ?? shiftDate();
  const sb = await createClient();
  const [{ data: workers }, { data: att }, { data: tasks }] = await Promise.all([
    sb.from("employees").select("id, full_name, is_reserve, phone").eq("position", "worker").eq("is_active", true).order("full_name"),
    sb.from("attendance").select("employee_id, status, check_in_at, check_out_at, report, check_in_lat, check_in_lng").eq("work_date", date),
    sb.from("daily_tasks").select("employee_id, status").eq("task_date", date),
  ]);
  const a = new Map((att ?? []).map((x) => [x.employee_id, x]));
  const stat = (id: string) => { const xs = (tasks ?? []).filter((x) => x.employee_id === id); return { total: xs.length, done: xs.filter((x) => x.status === "done" || x.status === "not_placed").length }; };
  const canMark = ["super_admin", "operations_manager"].includes(me.role);

  return (
    <>
      <LiveRefresh table="attendance" />
      <PageHeader title={t("nav.attendance")} description={lang === "ru" ? "Смена начинается в 22:00. Опоздание — после 22:15." : "Smena 22:00 da boshlanadi. 22:15 dan keyin — kechikish."}
        actions={<><form className="flex gap-2"><Input type="date" name="date" defaultValue={date} className="w-44" /><Button variant="outline" type="submit">{t("common.filter")}</Button></form>
          <ExportButtons report="attendance" params={{ from: date, to: date }} /></>} />
      <Card className="overflow-hidden">
        <Table>
          <THead><tr><TH>{t("common.employee")}</TH><TH>{t("common.status")}</TH><TH>Keldi</TH><TH>Ketdi</TH><TH>Vazifalar</TH><TH>Hisobot</TH>{canMark && <TH>Belgilash</TH>}</tr></THead>
          <tbody>
            {(workers ?? []).length === 0 && <EmptyRow cols={7} text={t("common.empty")} />}
            {(workers ?? []).map((w) => {
              const r = a.get(w.id);
              const s = stat(w.id);
              const st = r?.status ?? (s.total ? "absent" : null);
              return (
                <TR key={w.id}>
                  <TD className="font-semibold">{w.full_name} {w.is_reserve && <Badge tone="lime">zaxira</Badge>}<p className="text-xs font-normal text-muted">{w.phone}</p></TD>
                  <TD>{st ? <Badge tone={STATUS_TONE[st]} dot>{t(`att.${st}`)}{!r && " ?"}</Badge> : "—"}</TD>
                  <TD className="tabular-nums">{formatTime(r?.check_in_at)}{r?.check_in_lat && <a className="ml-1 text-[11px] text-info" target="_blank" rel="noreferrer" href={`https://maps.google.com/?q=${r.check_in_lat},${r.check_in_lng}`}>📍</a>}</TD>
                  <TD className="tabular-nums">{formatTime(r?.check_out_at)}</TD>
                  <TD className="tabular-nums">{s.done}/{s.total}</TD>
                  <TD className="max-w-60 text-xs text-muted">{r?.report ?? ""}</TD>
                  {canMark && <TD>
                    <ActionForm action={markAttendance} className="flex gap-1" resetOnSuccess={false}>
                      <input type="hidden" name="employee_id" value={w.id} /><input type="hidden" name="date" value={date} />
                      <Select name="status" defaultValue={r?.status ?? "absent"} className="h-8 w-32 text-xs">{["present", "late", "absent", "excused"].map((x) => <option key={x} value={x}>{t(`att.${x}`)}</option>)}</Select>
                      <SubmitButton size="sm" variant="outline">OK</SubmitButton>
                    </ActionForm>
                  </TD>}
                </TR>
              );
            })}
          </tbody>
        </Table>
      </Card>
    </>
  );
}
