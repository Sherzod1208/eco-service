import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { formatDate } from "@/lib/format";
import { PageHeader, Pagination, withParams } from "@/components/panel/page";
import { Card } from "@/components/ui/card";
import { Badge, STATUS_TONE } from "@/components/ui/badge";
import { Table, THead, TH, TR, TD, EmptyRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { ExportButtons } from "@/components/panel/export-buttons";

export const metadata = { title: "Xonadonlar" };
const PAGE = 50;

export default async function ApartmentsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireStaff(["super_admin", "commercial_manager", "operations_manager"]);
  const { t } = await getT();
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page ?? 1));
  const sb = await createClient();
  let q = sb.from("apartment_overview").select("*", { count: "exact" }).order("sort_key").range((page - 1) * PAGE, page * PAGE - 1);
  if (sp.district) q = q.eq("district_id", sp.district);
  if (sp.complex) q = q.eq("complex_id", sp.complex);
  if (sp.building) q = q.eq("building_id", sp.building);
  if (sp.worker) q = q.eq("assigned_worker_id", sp.worker);
  if (sp.status === "none") q = q.is("subscription_status", null);
  else if (sp.status) q = q.eq("subscription_status", sp.status);
  if (sp.q) q = q.or(`code.ilike.%${sp.q.replace(/[%,()]/g, "")}%,number.eq.${sp.q.replace(/[%,()]/g, "")}`);
  const [{ data, count }, { data: districts }, { data: complexes }, { data: workers }] = await Promise.all([
    q,
    sb.from("districts").select("id, name").order("name"),
    sb.from("residential_complexes").select("id, name").order("name"),
    sb.from("employees").select("id, full_name").eq("position", "worker").eq("is_active", true).order("full_name"),
  ]);

  return (
    <>
      <PageHeader title={t("nav.apartments")} description={`${count ?? 0} ta xonadon`} actions={<ExportButtons report="subscriptions" params={{ status: sp.status, district: sp.district }} />} />
      <form className="mb-4 grid gap-2 sm:grid-cols-3 lg:grid-cols-7">
        <Input name="q" defaultValue={sp.q} placeholder="ID yoki xonadon raqami" className="lg:col-span-2" />
        <Select name="district" defaultValue={sp.district ?? ""}><option value="">{t("common.district")}</option>{(districts ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>
        <Select name="complex" defaultValue={sp.complex ?? ""}><option value="">Majmua</option>{(complexes ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>
        <Select name="worker" defaultValue={sp.worker ?? ""}><option value="">{t("common.employee")}</option>{(workers ?? []).map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}</Select>
        <Select name="status" defaultValue={sp.status ?? ""}><option value="">{t("common.status")}</option>
          {["active", "pending_payment", "expired", "paused"].map((s) => <option key={s} value={s}>{t(`sub.${s}`)}</option>)}<option value="none">{t("sub.none")}</option></Select>
        <div className="flex gap-2"><Button type="submit" variant="outline" className="flex-1">{t("common.filter")}</Button><Button asChild variant="ghost"><Link href="/apartments">×</Link></Button></div>
      </form>
      <Card className="overflow-hidden">
        <Table>
          <THead><tr><TH>ID</TH><TH>Manzil</TH><TH>Pod’yezd / qavat</TH><TH>{t("common.status")}</TH><TH>Muddat</TH><TH>{t("common.employee")}</TH></tr></THead>
          <tbody>
            {(data ?? []).length === 0 && <EmptyRow cols={6} text={t("common.empty")} />}
            {(data ?? []).map((a) => (
              <TR key={a.id}>
                <TD><Link href={`/apartments/${a.id}`} className="font-mono text-xs font-bold text-info hover:underline">{a.code}</Link></TD>
                <TD><Link href={`/apartments/${a.id}`} className="font-semibold hover:underline">{a.complex_name}, {a.building_number}-uy, {a.number}-xonadon</Link><p className="text-xs text-muted">{a.district_name}</p></TD>
                <TD className="text-xs">{a.entrance_number}-pod’yezd · {a.floor}-qavat</TD>
                <TD>{a.subscription_status ? <Badge tone={STATUS_TONE[a.subscription_status]} dot>{t(`sub.${a.subscription_status}`)}</Badge> : <Badge>{t("sub.none")}</Badge>}</TD>
                <TD className="text-xs">{a.end_date ? `${formatDate(a.start_date)} – ${formatDate(a.end_date)}` : "—"}</TD>
                <TD className="text-xs">{a.worker_name ?? <span className="text-danger">—</span>}</TD>
              </TR>
            ))}
          </tbody>
        </Table>
        <Pagination page={page} total={count ?? 0} pageSize={PAGE} baseHref={(p) => withParams("/apartments", sp, { page: p })} />
      </Card>
    </>
  );
}
