import { Plus, Ban } from "lucide-react";
import { formatDate, formatMoney } from "@/lib/format";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, THead, TH, TR, TD, EmptyRow } from "@/components/ui/table";
import { Dialog } from "@/components/ui/dialog";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { addExpense, addIncome, voidRecord } from "@/app/(panel)/expenses/actions";

type Row = { id: string; date: string; category: string; amount: number; description: string | null; is_void: boolean; void_reason: string | null; locked?: boolean; extra?: string };

export function Ledger({ kind, rows, t, lang, categories, today }: { kind: "income" | "expenses"; rows: Row[]; t: (k: string) => string; lang: "uz" | "ru"; categories: string[]; today: string }) {
  const prefix = kind === "income" ? "inc" : "exp";
  const total = rows.filter((r) => !r.is_void).reduce((a, r) => a + r.amount, 0);
  const byCat = categories.map((c) => ({ c, v: rows.filter((r) => !r.is_void && r.category === c).reduce((a, r) => a + r.amount, 0) })).filter((x) => x.v > 0);
  return (
    <>
      <div className="mb-3 grid gap-3 sm:grid-cols-[260px_1fr]">
        <Card className="p-5"><p className="text-xs text-muted">{t("common.total")}</p><p className="text-3xl font-extrabold tracking-tight">{formatMoney(total, lang)}</p>
          <Dialog title={t("common.add")} trigger={<Button className="mt-3 w-full"><Plus /> {t("common.add")}</Button>}>
            <ActionForm action={kind === "income" ? addIncome : addExpense} className="space-y-3">
              <Field label={t("common.date")}><Input type="date" name={kind === "income" ? "received_on" : "spent_on"} defaultValue={today} required /></Field>
              <Field label="Turi"><Select name="category">{categories.filter((c) => kind === "expenses" || c !== "subscription").map((c) => <option key={c} value={c}>{t(`${prefix}.${c}`)}</option>)}</Select></Field>
              <Field label={`${t("common.amount")} (so‘m)`}><Input type="number" name="amount" min={1} required /></Field>
              <Field label={t("common.notes")}><Textarea name="description" /></Field>
              <SubmitButton className="w-full">{t("common.save")}</SubmitButton>
            </ActionForm>
          </Dialog>
        </Card>
        <Card className="flex flex-wrap content-start gap-2 p-5">
          {byCat.map((x) => (
            <div key={x.c} className="min-w-36 flex-1 rounded-xl bg-surface-2 p-3">
              <p className="text-xs text-muted">{t(`${prefix}.${x.c}`)}</p><p className="font-extrabold tabular-nums">{formatMoney(x.v, lang)}</p>
              <div className="mt-1.5 h-1.5 rounded-full bg-bg"><div className="h-full rounded-full" style={{ width: `${(x.v / total) * 100}%`, background: kind === "income" ? "var(--series-1)" : "var(--series-2)" }} /></div>
            </div>
          ))}
          {byCat.length === 0 && <p className="text-sm text-muted">{t("common.empty")}</p>}
        </Card>
      </div>
      <Card className="overflow-hidden">
        <Table>
          <THead><tr><TH>{t("common.date")}</TH><TH>Turi</TH><TH>{t("common.amount")}</TH><TH>{t("common.notes")}</TH><TH /></tr></THead>
          <tbody>
            {rows.length === 0 && <EmptyRow cols={5} text={t("common.empty")} />}
            {rows.map((r) => (
              <TR key={r.id} className={r.is_void ? "opacity-50" : ""}>
                <TD>{formatDate(r.date)}</TD>
                <TD><Badge tone={kind === "income" ? "green" : "blue"}>{t(`${prefix}.${r.category}`)}</Badge></TD>
                <TD className={`font-bold tabular-nums ${r.is_void ? "line-through" : ""}`}>{formatMoney(r.amount, lang)}</TD>
                <TD className="text-xs">{r.description}{r.extra && <p className="text-muted">{r.extra}</p>}{r.is_void && <p className="text-danger">Bekor: {r.void_reason}</p>}</TD>
                <TD>{!r.is_void && !r.locked && (
                  <Dialog title="Bekor qilish" description="Moliyaviy yozuv o‘chirilmaydi — bekor qilingan deb belgilanadi va auditda saqlanadi" trigger={<Button size="sm" variant="ghost" aria-label="Void"><Ban className="text-danger" /></Button>}>
                    <ActionForm action={voidRecord} className="space-y-3"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="table" value={kind} />
                      <Field label="Sabab"><Textarea name="reason" required minLength={3} /></Field><SubmitButton variant="danger" className="w-full">Bekor qilish</SubmitButton></ActionForm>
                  </Dialog>
                )}</TD>
              </TR>
            ))}
          </tbody>
        </Table>
      </Card>
    </>
  );
}
