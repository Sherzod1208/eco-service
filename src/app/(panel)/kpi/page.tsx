import { Calculator, CheckCircle2, Banknote, SlidersHorizontal } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { formatDateTime, formatMoney, tashkentToday } from "@/lib/format";
import { PageHeader } from "@/components/panel/page";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge, STATUS_TONE } from "@/components/ui/badge";
import { Table, THead, TH, TR, TD, EmptyRow } from "@/components/ui/table";
import { Dialog } from "@/components/ui/dialog";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { ExportButtons } from "@/components/panel/export-buttons";
import { calculateKpi, adjustKpi, approveKpi, approvePayroll, payPayroll, saveKpiRule } from "./actions";

export const metadata = { title: "KPI va oylik" };

export default async function KpiPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const me = await requireStaff(["super_admin", "finance_manager", "operations_manager"]);
  const { t, lang } = await getT();
  const sp = await searchParams;
  const month = sp.month ?? tashkentToday().slice(0, 7);
  const sb = await createClient();
  const canFin = ["super_admin", "finance_manager"].includes(me.role);
  const [{ data: rules }, { data: records }, { data: payroll }] = await Promise.all([
    sb.from("kpi_rules").select("*").eq("is_active", true).order("role"),
    sb.from("kpi_records").select("*, employee:employees(full_name), approver:users!kpi_records_approved_by_fkey(full_name)").eq("period_month", month + "-01").order("total", { ascending: false }),
    canFin ? sb.from("payroll").select("*, employee:employees(full_name)").eq("period_month", month + "-01") : Promise.resolve({ data: [] }),
  ]);
  type K = { id: string; role: string; apartments_count: number; eligible_apartments: number; rate: number; base_amount: number; quality_coefficient: number; bonus: number; adjustment: number; adjustment_reason: string | null; total: number; status: string; approved_at: string | null; details: { scheduled?: number; valid?: number }; employee: { full_name: string }; approver: { full_name: string } | null };

  return (
    <>
      <PageHeader title={t("nav.kpi")} description="KPI oylik hisob-kitob asosida: tasdiqlangan xonadonlar × stavka × sifat koeffitsiyenti + bonus ± tuzatish"
        actions={<>
          <form className="flex gap-2"><Input type="month" name="month" defaultValue={month} className="w-40" /><Button variant="outline" type="submit">{t("common.filter")}</Button></form>
          <ExportButtons report="kpi" params={{ month }} />
          {canFin && <ActionForm action={calculateKpi}><input type="hidden" name="month" value={month} /><SubmitButton><Calculator /> Hisoblash</SubmitButton></ActionForm>}
        </>} />
      <div className="mb-3 grid gap-3 md:grid-cols-2">
        {(rules ?? []).map((r) => (
          <Card key={r.id}>
            <CardHeader>
              <div><CardTitle>{t(`role.${r.role}`)}: {formatMoney(r.rate_per_apartment, lang)} / xonadon / oy</CardTitle>
                <CardDescription>Min. bajarilish {r.min_completion_rate}% · sifat koef. {r.quality_coefficient_enabled ? "yoqilgan" : "o‘chiq"} · bonus {formatMoney(r.bonus_amount, lang)} (≥{r.bonus_threshold_rate}%)</CardDescription></div>
              {me.role === "super_admin" && (
                <Dialog title="KPI qoidasi" trigger={<Button size="sm" variant="outline"><SlidersHorizontal /></Button>}>
                  <ActionForm action={saveKpiRule} className="grid gap-3 sm:grid-cols-2" resetOnSuccess={false}>
                    <input type="hidden" name="id" value={r.id} />
                    <Field label="Stavka (so‘m / xonadon)"><Input name="rate_per_apartment" type="number" min={0} defaultValue={r.rate_per_apartment} /></Field>
                    <Field label="Min. bajarilish (%)"><Input name="min_completion_rate" type="number" min={0} max={100} defaultValue={r.min_completion_rate} /></Field>
                    <Field label="Bonus (so‘m)"><Input name="bonus_amount" type="number" min={0} defaultValue={r.bonus_amount} /></Field>
                    <Field label="Bonus chegarasi (%)"><Input name="bonus_threshold_rate" type="number" min={0} max={100} defaultValue={r.bonus_threshold_rate} /></Field>
                    <label className="flex items-center gap-2 text-sm font-semibold sm:col-span-2"><input type="checkbox" name="quality_coefficient_enabled" defaultChecked={r.quality_coefficient_enabled} className="size-4" /> Sifat koeffitsiyentini qo‘llash</label>
                    <Field label="Hisoblash qoidasi" className="sm:col-span-2"><Textarea name="rule_text" defaultValue={r.rule_text ?? ""} /></Field>
                    <SubmitButton className="sm:col-span-2">{t("common.save")}</SubmitButton>
                  </ActionForm>
                </Dialog>
              )}
            </CardHeader>
            <CardContent className="pt-2 text-xs text-muted">{r.rule_text}</CardContent>
          </Card>
        ))}
      </div>
      <Card className="overflow-hidden">
        <Table>
          <THead><tr><TH>{t("common.employee")}</TH><TH>Xonadon</TH><TH>Asosiy</TH><TH>Koef.</TH><TH>Bonus / tuzatish</TH><TH>{t("common.total")}</TH><TH>{t("common.status")}</TH>{canFin && <TH />}</tr></THead>
          <tbody>
            {((records ?? []) as K[]).length === 0 && <EmptyRow cols={8} text="Bu oy uchun KPI hali hisoblanmagan" />}
            {((records ?? []) as K[]).map((k) => (
              <TR key={k.id}>
                <TD className="font-semibold">{k.employee.full_name}<p className="text-xs font-normal text-muted">{t(`role.${k.role}`)}</p></TD>
                <TD className="tabular-nums">{k.eligible_apartments}<span className="text-muted"> / {k.apartments_count}</span><p className="text-[11px] text-muted">{k.details.valid ?? 0}/{k.details.scheduled ?? 0} xizmat</p></TD>
                <TD className="tabular-nums">{formatMoney(k.base_amount, lang)}</TD>
                <TD className="tabular-nums">{Number(k.quality_coefficient).toFixed(2)}</TD>
                <TD className="text-xs tabular-nums">{formatMoney(k.bonus, lang)}<p className={k.adjustment < 0 ? "text-danger" : "text-ok"}>{k.adjustment !== 0 && formatMoney(k.adjustment, lang)}</p>{k.adjustment_reason && <p className="text-muted">{k.adjustment_reason}</p>}</TD>
                <TD className="font-extrabold tabular-nums">{formatMoney(k.total, lang)}</TD>
                <TD><Badge tone={STATUS_TONE[k.status]}>{t(`rec.${k.status}`)}</Badge>{k.approver && <p className="text-[11px] text-muted">{k.approver.full_name}, {formatDateTime(k.approved_at)}</p>}</TD>
                {canFin && <TD>{k.status === "draft" && <div className="flex gap-1">
                  <Dialog title="Tuzatish" trigger={<Button size="sm" variant="ghost">±</Button>}>
                    <ActionForm action={adjustKpi} className="space-y-3"><input type="hidden" name="id" value={k.id} />
                      <Field label="Summa (manfiy bo‘lishi mumkin)"><Input name="adjustment" type="number" defaultValue={k.adjustment} /></Field>
                      <Field label="Sabab"><Textarea name="reason" required minLength={3} /></Field>
                      <SubmitButton className="w-full">{t("common.save")}</SubmitButton></ActionForm>
                  </Dialog>
                  <ActionForm action={approveKpi}><input type="hidden" name="id" value={k.id} /><SubmitButton size="sm" variant="success"><CheckCircle2 /> Tasdiqlash</SubmitButton></ActionForm>
                </div>}</TD>}
              </TR>
            ))}
          </tbody>
        </Table>
      </Card>
      {canFin && (
        <Card className="mt-3 overflow-hidden">
          <CardHeader><CardTitle>Oylik vedomosti — {month}</CardTitle></CardHeader>
          <CardContent className="p-0">
            <Table>
              <THead><tr><TH>{t("common.employee")}</TH><TH>Maosh</TH><TH>KPI</TH><TH>{t("common.total")}</TH><TH>{t("common.status")}</TH><TH /></tr></THead>
              <tbody>
                {(payroll ?? []).length === 0 && <EmptyRow cols={6} text="KPI tasdiqlangach oylik qoralamasi paydo bo‘ladi" />}
                {(payroll ?? []).map((p) => (
                  <TR key={p.id}>
                    <TD className="font-semibold">{(p.employee as { full_name: string }).full_name}</TD>
                    <TD className="tabular-nums">{formatMoney(p.base_salary, lang)}</TD><TD className="tabular-nums">{formatMoney(p.kpi_amount, lang)}</TD>
                    <TD className="font-extrabold tabular-nums">{formatMoney(p.total, lang)}</TD>
                    <TD><Badge tone={STATUS_TONE[p.status]}>{t(`rec.${p.status}`)}</Badge></TD>
                    <TD>
                      {p.status === "draft" && <ActionForm action={approvePayroll}><input type="hidden" name="id" value={p.id} /><SubmitButton size="sm" variant="outline"><CheckCircle2 /> Tasdiqlash</SubmitButton></ActionForm>}
                      {p.status === "approved" && <ActionForm action={payPayroll}><input type="hidden" name="id" value={p.id} /><SubmitButton size="sm" variant="success"><Banknote /> To‘landi</SubmitButton></ActionForm>}
                    </TD>
                  </TR>
                ))}
              </tbody>
            </Table>
          </CardContent>
        </Card>
      )}
    </>
  );
}
