import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { formatDateTime } from "@/lib/format";
import { PageHeader, Pagination, withParams } from "@/components/panel/page";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, THead, TH, TR, TD, EmptyRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";

export const metadata = { title: "Audit log" };
const PAGE = 50;

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireStaff(["super_admin"]);
  const { t } = await getT();
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page ?? 1));
  const sb = await createClient();
  let q = sb.from("audit_logs").select("*", { count: "exact" }).order("created_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  if (sp.entity) q = q.eq("entity", sp.entity);
  if (sp.actor) q = q.eq("actor_id", sp.actor);
  if (sp.action) q = q.ilike("action", `%${sp.action.replace(/[%,]/g, "")}%`);
  if (sp.from) q = q.gte("created_at", sp.from);
  if (sp.to) q = q.lte("created_at", sp.to + "T23:59:59+05:00");
  const [{ data, count }, { data: users }] = await Promise.all([q, sb.from("users").select("id, full_name")]);
  const name = new Map((users ?? []).map((u) => [u.id, u.full_name]));
  const ENTITIES = ["payment_requests", "subscriptions", "users", "employees", "tariffs", "kpi_rules", "kpi_records", "payroll", "expenses", "income_records", "system_settings", "apartments", "daily_tasks", "contracts", "customers"];
  return (
    <>
      <PageHeader title={t("nav.audit")} description="Barcha muhim o‘zgarishlar: kim, qachon, nimani o‘zgartirdi (o‘zgartirib/o‘chirib bo‘lmaydi)" />
      <form className="mb-4 flex flex-wrap gap-2">
        <Select name="entity" defaultValue={sp.entity ?? ""} className="w-52"><option value="">Obyekt: {t("common.all")}</option>{ENTITIES.map((e) => <option key={e} value={e}>{e}</option>)}</Select>
        <Select name="actor" defaultValue={sp.actor ?? ""} className="w-52"><option value="">Foydalanuvchi: {t("common.all")}</option>{(users ?? []).map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}</Select>
        <Input name="action" defaultValue={sp.action} placeholder="amal (approved, update…)" className="w-48" />
        <Input type="date" name="from" defaultValue={sp.from} className="w-40" /><Input type="date" name="to" defaultValue={sp.to} className="w-40" />
        <Button variant="outline" type="submit">{t("common.filter")}</Button>
      </form>
      <Card className="overflow-hidden">
        <Table>
          <THead><tr><TH>Vaqt</TH><TH>Kim</TH><TH>Amal</TH><TH>Obyekt</TH><TH>O‘zgarish</TH></tr></THead>
          <tbody>
            {(data ?? []).length === 0 && <EmptyRow cols={5} text={t("common.empty")} />}
            {(data ?? []).map((a) => {
              const before = (a.before ?? {}) as Record<string, unknown>, after = (a.after ?? {}) as Record<string, unknown>;
              const changed = a.before && a.after ? Object.keys(after).filter((k) => !["updated_at"].includes(k) && JSON.stringify(after[k]) !== JSON.stringify(before[k])) : Object.keys(after).slice(0, 6);
              return (
                <TR key={a.id}>
                  <TD className="whitespace-nowrap text-xs">{formatDateTime(a.created_at)}</TD>
                  <TD className="text-sm">{a.actor_id ? name.get(a.actor_id) ?? a.actor_id.slice(0, 8) : <Badge>{a.actor_type}</Badge>}</TD>
                  <TD><code className="rounded bg-surface-2 px-1.5 py-0.5 text-xs">{a.action}</code></TD>
                  <TD className="text-xs">{a.entity}<p className="font-mono text-[10px] text-muted">{a.entity_id?.slice(0, 13)}</p></TD>
                  <TD className="max-w-md text-[11px]">{changed.slice(0, 5).map((k) => (
                    <p key={k} className="truncate"><b>{k}</b>: {a.before && <span className="text-danger line-through">{JSON.stringify(before[k])?.slice(0, 40)}</span>} <span className="text-ok">{JSON.stringify(after[k])?.slice(0, 60)}</span></p>
                  ))}</TD>
                </TR>
              );
            })}
          </tbody>
        </Table>
        <Pagination page={page} total={count ?? 0} pageSize={PAGE} baseHref={(p) => withParams("/audit", sp, { page: p })} />
      </Card>
    </>
  );
}
