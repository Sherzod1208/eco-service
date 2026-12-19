import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { formatDate } from "@/lib/format";
import { PageHeader, Pagination, withParams } from "@/components/panel/page";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, THead, TH, TR, TD, EmptyRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ExportButtons } from "@/components/panel/export-buttons";

export const metadata = { title: "Mijozlar" };
const PAGE = 50;

export default async function CustomersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireStaff(["super_admin", "commercial_manager", "operations_manager"]);
  const { t } = await getT();
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page ?? 1));
  const sb = await createClient();
  let q = sb.from("customers").select("id, full_name, phone, telegram_id, telegram_username, language, created_at, is_demo, accepted_terms_at, apartment_members(apartment:apartments(id, code, number, building:buildings(number, complex:residential_complexes(name))))", { count: "exact" })
    .order("created_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  if (sp.q) { const s = sp.q.replace(/[%,()]/g, ""); q = q.or(`full_name.ilike.%${s}%,phone.ilike.%${s}%`); }
  if (sp.from) q = q.gte("created_at", sp.from);
  if (sp.to) q = q.lte("created_at", sp.to + "T23:59:59+05:00");
  const { data, count } = await q;
  type C = { id: string; full_name: string; phone: string; telegram_id: number | null; telegram_username: string | null; language: string; created_at: string; is_demo: boolean; accepted_terms_at: string | null;
    apartment_members: { apartment: { id: string; code: string; number: string; building: { number: string; complex: { name: string } } } }[] };
  return (
    <>
      <PageHeader title={t("nav.customers")} description={`${count ?? 0}`} actions={<ExportButtons report="customers" />} />
      <form className="mb-4 flex flex-wrap gap-2">
        <Input name="q" defaultValue={sp.q} placeholder={`${t("common.name")} / ${t("common.phone")}`} className="w-64" />
        <Input type="date" name="from" defaultValue={sp.from} className="w-40" /><Input type="date" name="to" defaultValue={sp.to} className="w-40" />
        <Button variant="outline" type="submit">{t("common.filter")}</Button>
      </form>
      <Card className="overflow-hidden">
        <Table>
          <THead><tr><TH>{t("common.name")}</TH><TH>{t("common.phone")}</TH><TH>Telegram</TH><TH>{t("nav.apartments")}</TH><TH>Ro‘yxat</TH></tr></THead>
          <tbody>
            {((data ?? []) as unknown as C[]).length === 0 && <EmptyRow cols={5} text={t("common.empty")} />}
            {((data ?? []) as unknown as C[]).map((c) => (
              <TR key={c.id}>
                <TD className="font-semibold">{c.full_name} {c.is_demo && <Badge tone="yellow">{t("common.demo")}</Badge>}</TD>
                <TD className="tabular-nums">{c.phone}</TD>
                <TD className="text-xs">{c.telegram_id ? <Badge tone="blue">{c.telegram_username ? "@" + c.telegram_username : "✓"}</Badge> : "—"} <span className="uppercase text-muted">{c.language}</span></TD>
                <TD className="text-xs">{c.apartment_members.map((m) => <Link key={m.apartment.id} href={`/apartments/${m.apartment.id}`} className="block text-info hover:underline">{m.apartment.building.complex.name}, {m.apartment.building.number}-uy, {m.apartment.number}</Link>)}</TD>
                <TD className="text-xs">{formatDate(c.created_at)}{c.accepted_terms_at && <p className="text-muted">shartlar ✓</p>}</TD>
              </TR>
            ))}
          </tbody>
        </Table>
        <Pagination page={page} total={count ?? 0} pageSize={PAGE} baseHref={(p) => withParams("/customers", sp, { page: p })} />
      </Card>
    </>
  );
}
