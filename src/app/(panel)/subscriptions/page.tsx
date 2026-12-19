import Link from "next/link";
import { Pause, Play, Ban } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { daysBetween, formatDate, tashkentToday } from "@/lib/format";
import { PageHeader, Pagination, Tabs, withParams } from "@/components/panel/page";
import { Card } from "@/components/ui/card";
import { Badge, STATUS_TONE } from "@/components/ui/badge";
import { Table, THead, TH, TR, TD, EmptyRow } from "@/components/ui/table";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { ExportButtons } from "@/components/panel/export-buttons";
import { setSubscriptionState } from "./actions";

export const metadata = { title: "Abonementlar" };
const PAGE = 50;
const STATUSES = ["active", "pending_payment", "expired", "paused", "cancelled"];

export default async function SubscriptionsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireStaff(["super_admin", "commercial_manager", "operations_manager", "finance_manager"]);
  const { t, lang } = await getT();
  const sp = await searchParams;
  const status = sp.status ?? "active";
  const page = Math.max(1, Number(sp.page ?? 1));
  const sb = await createClient();
  let q = sb.from("subscriptions").select("id, status, start_date, end_date, apartment:apartments(id, code, number, building:buildings(number, complex:residential_complexes(name))), tariff:tariffs(name_uz, name_ru), customer:customers(full_name, phone)", { count: "exact" })
    .eq("status", status).order("end_date", { ascending: true, nullsFirst: false }).range((page - 1) * PAGE, page * PAGE - 1);
  if (sp.ending) q = q.lte("end_date", sp.ending);
  const { data, count } = await q;
  const counts = await Promise.all(STATUSES.map(async (s) => (await sb.from("subscriptions").select("id", { count: "exact", head: true }).eq("status", s)).count ?? 0));
  const today = tashkentToday();
  const canEdit = ["super_admin", "finance_manager"].includes(me.role);
  type S = { id: string; status: string; start_date: string | null; end_date: string | null; apartment: { id: string; code: string; number: string; building: { number: string; complex: { name: string } } }; tariff: { name_uz: string; name_ru: string }; customer: { full_name: string; phone: string } | null };

  return (
    <>
      <PageHeader title={t("nav.subscriptions")} actions={<ExportButtons report="subscriptions" params={{ status }} />} />
      <Tabs active={status} items={STATUSES.map((s, i) => ({ key: s, label: t(`sub.${s}`), count: counts[i], href: `/subscriptions?status=${s}` }))} />
      <Card className="overflow-hidden">
        <Table>
          <THead><tr><TH>{t("nav.apartments")}</TH><TH>{t("nav.customers")}</TH><TH>Tarif</TH><TH>Davr</TH><TH>Qoldi</TH>{canEdit && <TH className="text-right">{t("common.actions")}</TH>}</tr></THead>
          <tbody>
            {((data ?? []) as unknown as S[]).length === 0 && <EmptyRow cols={6} text={t("common.empty")} />}
            {((data ?? []) as unknown as S[]).map((s) => {
              const left = s.end_date ? daysBetween(today, s.end_date) : null;
              return (
                <TR key={s.id}>
                  <TD><Link href={`/apartments/${s.apartment.id}`} className="font-semibold hover:underline">{s.apartment.building.complex.name}, {s.apartment.building.number}-uy, {s.apartment.number}</Link><p className="font-mono text-[11px] text-muted">{s.apartment.code}</p></TD>
                  <TD className="text-sm">{s.customer?.full_name}<p className="text-xs text-muted">{s.customer?.phone}</p></TD>
                  <TD className="text-xs">{lang === "ru" ? s.tariff.name_ru : s.tariff.name_uz}</TD>
                  <TD className="text-xs">{formatDate(s.start_date)} – {formatDate(s.end_date)}</TD>
                  <TD>{left !== null && s.status === "active" ? <Badge tone={left <= 1 ? "red" : left <= 3 ? "yellow" : "green"}>{left} kun</Badge> : <Badge tone={STATUS_TONE[s.status]}>{t(`sub.${s.status}`)}</Badge>}</TD>
                  {canEdit && <TD><div className="flex justify-end gap-1">
                    {s.status === "active" && <ActionForm action={setSubscriptionState}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="action" value="pause" /><SubmitButton size="sm" variant="outline"><Pause /> To‘xtatish</SubmitButton></ActionForm>}
                    {s.status === "paused" && <ActionForm action={setSubscriptionState}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="action" value="resume" /><SubmitButton size="sm" variant="success"><Play /> Davom</SubmitButton></ActionForm>}
                    {["active", "paused", "pending_payment", "expired"].includes(s.status) && <ActionForm action={setSubscriptionState}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="action" value="cancel" /><SubmitButton size="sm" variant="ghost" aria-label="Cancel"><Ban className="text-danger" /></SubmitButton></ActionForm>}
                  </div></TD>}
                </TR>
              );
            })}
          </tbody>
        </Table>
        <Pagination page={page} total={count ?? 0} pageSize={PAGE} baseHref={(p) => withParams("/subscriptions", sp, { page: p })} />
      </Card>
    </>
  );
}
