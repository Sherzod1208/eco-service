import { Upload, Paperclip, AlertTriangle } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { daysBetween, formatDate, tashkentToday } from "@/lib/format";
import { PageHeader } from "@/components/panel/page";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, THead, TH, TR, TD, EmptyRow } from "@/components/ui/table";
import { Dialog } from "@/components/ui/dialog";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { addEmployeeDocument } from "../contracts/actions";

export const metadata = { title: "Hujjatlar" };
const TYPES: Record<string, string> = { passport: "Pasport", id_card: "ID karta", contract: "Mehnat shartnomasi", medical: "Tibbiy ma’lumotnoma", other: "Boshqa" };

export default async function DocumentsPage() {
  const me = await requireStaff(["super_admin", "finance_manager", "operations_manager"]);
  const { t } = await getT();
  const sb = await createClient();
  const [{ data }, { data: emps }] = await Promise.all([
    sb.from("employee_documents").select("id, doc_type, title, storage_path, expires_on, created_at, employee:employees(full_name)").order("created_at", { ascending: false }),
    sb.from("employees").select("id, full_name").order("full_name"),
  ]);
  type D = { id: string; doc_type: string; title: string; storage_path: string; expires_on: string | null; created_at: string; employee: { full_name: string } };
  const rows = (data ?? []) as unknown as D[];
  const signed = rows.length ? (await sb.storage.from("documents").createSignedUrls(rows.map((r) => r.storage_path), 600)).data ?? [] : [];
  const urlOf = new Map(signed.map((s) => [s.path, s.signedUrl]));
  const today = tashkentToday();
  return (
    <>
      <PageHeader title={t("nav.documents")} description="Xodimlar hujjatlari maxfiy (private) omborda saqlanadi; havolalar 10 daqiqa amal qiladi"
        actions={["super_admin", "finance_manager"].includes(me.role) && (
          <Dialog title="Hujjat yuklash" trigger={<Button><Upload /> Yuklash</Button>}>
            <ActionForm action={addEmployeeDocument} className="space-y-3">
              <Field label={t("common.employee")}><Select name="employee_id" required>{(emps ?? []).map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}</Select></Field>
              <Field label="Turi"><Select name="doc_type">{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label={t("common.name")}><Input name="title" required /></Field>
              <Field label="Amal qilish muddati"><Input name="expires_on" type="date" /></Field>
              <Field label="Fayl"><Input name="file" type="file" required className="py-2" /></Field>
              <SubmitButton className="w-full">{t("common.save")}</SubmitButton>
            </ActionForm>
          </Dialog>
        )} />
      <Card className="overflow-hidden">
        <Table>
          <THead><tr><TH>{t("common.employee")}</TH><TH>Hujjat</TH><TH>Muddat</TH><TH>Yuklangan</TH><TH /></tr></THead>
          <tbody>
            {rows.length === 0 && <EmptyRow cols={5} text={t("common.empty")} />}
            {rows.map((d) => {
              const left = d.expires_on ? daysBetween(today, d.expires_on) : null;
              return (
                <TR key={d.id}>
                  <TD className="font-semibold">{d.employee.full_name}</TD>
                  <TD>{d.title}<p className="text-xs text-muted">{TYPES[d.doc_type]}</p></TD>
                  <TD>{d.expires_on ? <Badge tone={left! < 0 ? "red" : left! < 30 ? "yellow" : "green"}>{left! < 30 && <AlertTriangle className="size-3" />}{formatDate(d.expires_on)}</Badge> : "—"}</TD>
                  <TD className="text-xs">{formatDate(d.created_at)}</TD>
                  <TD><Button asChild size="sm" variant="outline"><a href={urlOf.get(d.storage_path) ?? "#"} target="_blank" rel="noreferrer"><Paperclip /> Ochish</a></Button></TD>
                </TR>
              );
            })}
          </tbody>
        </Table>
      </Card>
    </>
  );
}
