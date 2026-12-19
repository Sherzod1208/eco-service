import { CheckCircle2, XCircle, FileText, Copy, AlertTriangle } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { formatDate, formatDateTime, formatMoney, tashkentToday } from "@/lib/format";
import { PageHeader, Tabs, Pagination, withParams } from "@/components/panel/page";
import { Card } from "@/components/ui/card";
import { Badge, STATUS_TONE } from "@/components/ui/badge";
import { Table, THead, TH, TR, TD, EmptyRow } from "@/components/ui/table";
import { Dialog } from "@/components/ui/dialog";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea, Select } from "@/components/ui/input";
import { approvePayment, rejectPayment } from "./actions";
import { ExportButtons } from "@/components/panel/export-buttons";

export const metadata = { title: "To‘lovlar" };
const PAGE = 25;

type Row = {
  id: string; amount: number; method: string; status: string; created_at: string; reviewed_at: string | null;
  reject_reason: string | null; customer_comment: string | null;
  customer: { full_name: string; phone: string } | null;
  apartment: { code: string; number: string; building: { number: string; complex: { name: string } } } | null;
  tariff: { name_uz: string; name_ru: string } | null;
  reviewer: { full_name: string } | null;
  receipts: { id: string; storage_path: string; mime_type: string; duplicate_of: string | null; created_at: string }[];
  payment: { transaction_ref: string; service_start: string; service_end: string } | null;
};

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireStaff(["finance_manager"]);
  const { t, lang } = await getT();
  const sp = await searchParams;
  const status = (sp.status ?? "pending") as "pending" | "approved" | "rejected";
  const page = Math.max(1, Number(sp.page ?? 1));
  const sb = await createClient();

  let q = sb.from("payment_requests")
    .select(`id, amount, method, status, created_at, reviewed_at, reject_reason, customer_comment,
      customer:customers(full_name, phone),
      apartment:apartments(code, number, building:buildings(number, complex:residential_complexes(name))),
      tariff:tariffs(name_uz, name_ru), reviewer:users!payment_requests_reviewed_by_fkey(full_name),
      receipts:payment_receipts(id, storage_path, mime_type, duplicate_of, created_at),
      payment:payments(transaction_ref, service_start, service_end)`, { count: "exact" })
    .eq("status", status)
    .order("created_at", { ascending: status === "pending" })
    .range((page - 1) * PAGE, page * PAGE - 1);
  if (sp.method) q = q.eq("method", sp.method);
  if (sp.from) q = q.gte("created_at", sp.from);
  if (sp.to) q = q.lte("created_at", sp.to + "T23:59:59+05:00");
  const { data, count } = await q;
  const rows = (data ?? []) as unknown as Row[];

  const counts = await Promise.all((["pending", "approved", "rejected"] as const).map(async (s) =>
    (await sb.from("payment_requests").select("id", { count: "exact", head: true }).eq("status", s)).count ?? 0));

  // short-lived signed URLs for the private receipts bucket
  const paths = rows.flatMap((r) => r.receipts.map((x) => x.storage_path));
  const signed = paths.length ? (await sb.storage.from("receipts").createSignedUrls(paths, 600)).data ?? [] : [];
  const urlOf = new Map(signed.map((s) => [s.path, s.signedUrl]));

  return (
    <>
      <PageHeader
        title={t("nav.payments")}
        description={lang === "ru" ? "Чек — не доказательство оплаты. Подтверждайте только после проверки поступления в банке." : "Chek — to‘lov isboti emas. Faqat bankdagi haqiqiy tushumni tekshirgandan keyin tasdiqlang."}
        actions={<ExportButtons report="payments" params={{ status, from: sp.from, to: sp.to }} />}
      />
      <Tabs active={status} items={(["pending", "approved", "rejected"] as const).map((s, i) => ({ key: s, label: t(`pay.${s}`), count: counts[i], href: `/payments?status=${s}` }))} />
      <form className="mb-4 flex flex-wrap gap-2">
        <input type="hidden" name="status" value={status} />
        <Select name="method" defaultValue={sp.method ?? ""} className="w-44">
          <option value="">{t("common.all")}</option>
          <option value="payme_transfer">{t("method.payme_transfer")}</option>
          <option value="click_transfer">{t("method.click_transfer")}</option>
          <option value="bank_transfer">{t("method.bank_transfer")}</option>
        </Select>
        <Input type="date" name="from" defaultValue={sp.from} className="w-40" />
        <Input type="date" name="to" defaultValue={sp.to} className="w-40" />
        <Button variant="outline" type="submit">{t("common.filter")}</Button>
      </form>
      <Card className="overflow-hidden">
        <Table>
          <THead><tr>
            <TH>{t("nav.customers")}</TH><TH>{t("nav.apartments")}</TH><TH>{t("common.amount")}</TH><TH>{t("common.date")}</TH>
            <TH>Chek</TH><TH>{status === "pending" ? t("common.actions") : lang === "ru" ? "Проверил" : "Tekshirgan"}</TH>
          </tr></THead>
          <tbody>
            {rows.length === 0 && <EmptyRow cols={6} text={t("common.empty")} />}
            {rows.map((r) => {
              const dup = r.receipts.some((x) => x.duplicate_of);
              return (
                <TR key={r.id}>
                  <TD><p className="font-semibold">{r.customer?.full_name}</p><p className="text-xs text-muted">{r.customer?.phone}</p></TD>
                  <TD>
                    <p className="font-semibold">{r.apartment?.building.complex.name}, {r.apartment?.building.number}-uy, {r.apartment?.number}-xonadon</p>
                    <p className="text-xs text-muted">{r.apartment?.code} · {lang === "ru" ? r.tariff?.name_ru : r.tariff?.name_uz}</p>
                  </TD>
                  <TD><p className="font-bold tabular-nums">{formatMoney(r.amount, lang)}</p><p className="text-xs text-muted">{t(`method.${r.method}`)}</p></TD>
                  <TD className="text-xs">{formatDateTime(r.created_at)}</TD>
                  <TD>
                    <div className="flex flex-col gap-1">
                      {r.receipts.map((x) => (
                        <a key={x.id} href={urlOf.get(x.storage_path) ?? "#"} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-info hover:underline">
                          <FileText className="size-3.5" /> {x.mime_type === "application/pdf" ? "PDF" : "Rasm"} · {formatDateTime(x.created_at)}
                        </a>
                      ))}
                      {r.receipts.length === 0 && <span className="text-xs text-muted">—</span>}
                      {dup && <Badge tone="red"><AlertTriangle className="size-3" /> {lang === "ru" ? "Повторный чек" : "Takroriy chek"}</Badge>}
                    </div>
                  </TD>
                  <TD>
                    {status === "pending" ? (
                      <div className="flex gap-1.5">
                        <Dialog title={lang === "ru" ? "Подтвердить оплату" : "To‘lovni tasdiqlash"} description={`${r.customer?.full_name} · ${formatMoney(r.amount, lang)}`}
                          trigger={<Button size="sm" variant="success"><CheckCircle2 /> {lang === "ru" ? "Подтвердить" : "Tasdiqlash"}</Button>}>
                          <ActionForm action={approvePayment} className="space-y-4">
                            <input type="hidden" name="id" value={r.id} />
                            {dup && <p className="rounded-xl bg-danger/10 p-3 text-sm font-semibold text-danger">Bu chek fayli avval boshqa so‘rovda yuborilgan. Bank tushumini alohida tekshiring!</p>}
                            <Field label={lang === "ru" ? "Номер транзакции в банке" : "Bankdagi tranzaksiya raqami"} hint={lang === "ru" ? "Один номер нельзя подтвердить дважды" : "Bitta raqam ikki marta tasdiqlanmaydi"}>
                              <Input name="transaction_ref" required minLength={4} placeholder="TXN-123456" autoFocus />
                            </Field>
                            <Field label={lang === "ru" ? "Дата поступления" : "Pul tushgan sana"}><Input type="date" name="paid_on" defaultValue={tashkentToday()} /></Field>
                            <SubmitButton variant="success" className="w-full">{lang === "ru" ? "Деньги поступили — подтвердить" : "Pul tushdi — tasdiqlash"}</SubmitButton>
                          </ActionForm>
                        </Dialog>
                        <Dialog title={lang === "ru" ? "Отклонить оплату" : "To‘lovni rad etish"} trigger={<Button size="sm" variant="outline"><XCircle /> {lang === "ru" ? "Отклонить" : "Rad etish"}</Button>}>
                          <ActionForm action={rejectPayment} className="space-y-4">
                            <input type="hidden" name="id" value={r.id} />
                            <Field label={lang === "ru" ? "Причина (отправится клиенту)" : "Sabab (mijozga yuboriladi)"}>
                              <Textarea name="reason" required minLength={3} placeholder="Bank hisobida bu summa topilmadi" />
                            </Field>
                            <SubmitButton variant="danger" className="w-full">{lang === "ru" ? "Отклонить" : "Rad etish"}</SubmitButton>
                          </ActionForm>
                        </Dialog>
                      </div>
                    ) : (
                      <div className="text-xs">
                        <Badge tone={STATUS_TONE[r.status]}>{t(`pay.${r.status}`)}</Badge>
                        <p className="mt-1 font-semibold">{r.reviewer?.full_name}</p>
                        <p className="text-muted">{formatDateTime(r.reviewed_at)}</p>
                        {r.payment && <p className="mt-0.5 flex items-center gap-1 text-muted"><Copy className="size-3" />{r.payment.transaction_ref} · {formatDate(r.payment.service_start)}–{formatDate(r.payment.service_end)}</p>}
                        {r.reject_reason && <p className="mt-0.5 text-danger">{r.reject_reason}</p>}
                      </div>
                    )}
                  </TD>
                </TR>
              );
            })}
          </tbody>
        </Table>
        <Pagination page={page} total={count ?? 0} pageSize={PAGE} baseHref={(p) => withParams("/payments", sp, { page: p })} />
      </Card>
    </>
  );
}
