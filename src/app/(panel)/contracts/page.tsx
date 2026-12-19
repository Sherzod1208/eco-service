import { Plus, Paperclip, Pencil } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { formatDate, formatMoney } from "@/lib/format";
import { PageHeader, Tabs } from "@/components/panel/page";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, THead, TH, TR, TD, EmptyRow } from "@/components/ui/table";
import { Dialog } from "@/components/ui/dialog";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { saveContract } from "./actions";

export const metadata = { title: "Shartnomalar" };
const KINDS: Record<string, string> = { organization: "Tashkilot (JEK, mahalla)", customer: "Mijoz", employment: "Mehnat shartnomasi", legal: "Yuridik hujjat", supplier: "Yetkazib beruvchi" };
const ST: Record<string, "gray" | "yellow" | "green" | "red" | "blue"> = { draft: "gray", sent: "yellow", signed: "green", expired: "red", terminated: "red" };
type C = { id: string; kind: string; number: string | null; title: string; status: string; signed_on: string | null; valid_until: string | null; amount: number | null; storage_path: string | null; notes: string | null; lead_id: string | null; employee_id: string | null;
  lead: { name: string } | null; employee: { full_name: string } | null };

function Form({ c, t, leads, emps }: { c?: C; t: (k: string) => string; leads: { id: string; name: string }[]; emps: { id: string; full_name: string }[] }) {
  return (
    <ActionForm action={saveContract} className="grid gap-3 sm:grid-cols-2" resetOnSuccess={!c}>
      <input type="hidden" name="id" value={c?.id ?? ""} />
      <Field label="Turi"><Select name="kind" defaultValue={c?.kind ?? "organization"}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
      <Field label="Raqami"><Input name="number" defaultValue={c?.number ?? ""} /></Field>
      <Field label="Nomi" className="sm:col-span-2"><Input name="title" defaultValue={c?.title} required /></Field>
      <Field label="CRM tashkilot"><Select name="lead_id" defaultValue={c?.lead_id ?? ""}><option value="">—</option>{leads.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></Field>
      <Field label={t("common.employee")}><Select name="employee_id" defaultValue={c?.employee_id ?? ""}><option value="">—</option>{emps.map((l) => <option key={l.id} value={l.id}>{l.full_name}</option>)}</Select></Field>
      <Field label={t("common.status")}><Select name="status" defaultValue={c?.status ?? "draft"}>{Object.keys(ST).map((s) => <option key={s} value={s}>{s}</option>)}</Select></Field>
      <Field label={`${t("common.amount")} (so‘m)`}><Input name="amount" type="number" min={0} defaultValue={c?.amount ?? ""} /></Field>
      <Field label="Imzolangan sana"><Input name="signed_on" type="date" defaultValue={c?.signed_on ?? ""} /></Field>
      <Field label="Amal qilish muddati"><Input name="valid_until" type="date" defaultValue={c?.valid_until ?? ""} /></Field>
      <Field label="Fayl (PDF, DOCX, rasm)" className="sm:col-span-2"><Input name="file" type="file" accept=".pdf,.doc,.docx,image/*" className="py-2" /></Field>
      <Field label={t("common.notes")} className="sm:col-span-2"><Textarea name="notes" defaultValue={c?.notes ?? ""} /></Field>
      <SubmitButton className="sm:col-span-2">{t("common.save")}</SubmitButton>
    </ActionForm>
  );
}

export default async function ContractsPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  await requireStaff(["super_admin", "commercial_manager", "finance_manager"]);
  const { t, lang } = await getT();
  const sp = await searchParams;
  const sb = await createClient();
  let q = sb.from("contracts").select("*, lead:crm_leads(name), employee:employees(full_name)").order("created_at", { ascending: false });
  if (sp.kind) q = q.eq("kind", sp.kind);
  const [{ data }, { data: leads }, { data: emps }] = await Promise.all([q, sb.from("crm_leads").select("id, name").order("name"), sb.from("employees").select("id, full_name").order("full_name")]);
  const rows = (data ?? []) as C[];
  const paths = rows.map((r) => r.storage_path).filter(Boolean) as string[];
  const signed = paths.length ? (await sb.storage.from("documents").createSignedUrls(paths, 600)).data ?? [] : [];
  const urlOf = new Map(signed.map((s) => [s.path, s.signedUrl]));


  return (
    <>
      <PageHeader title={t("nav.contracts")} actions={<Dialog wide title="Yangi shartnoma" trigger={<Button><Plus /> {t("common.add")}</Button>}><Form t={t} leads={leads ?? []} emps={emps ?? []} /></Dialog>} />
      <Tabs active={sp.kind ?? "all"} items={[{ key: "all", label: t("common.all"), href: "/contracts" }, ...Object.entries(KINDS).map(([k, v]) => ({ key: k, label: v, href: `/contracts?kind=${k}` }))]} />
      <Card className="overflow-hidden">
        <Table>
          <THead><tr><TH>Shartnoma</TH><TH>Tomon</TH><TH>{t("common.status")}</TH><TH>Muddat</TH><TH>{t("common.amount")}</TH><TH /></tr></THead>
          <tbody>
            {rows.length === 0 && <EmptyRow cols={6} text={t("common.empty")} />}
            {rows.map((c) => (
              <TR key={c.id}>
                <TD><p className="font-semibold">{c.title}</p><p className="text-xs text-muted">{KINDS[c.kind]} {c.number && `· №${c.number}`}</p></TD>
                <TD className="text-sm">{c.lead?.name ?? c.employee?.full_name ?? "—"}</TD>
                <TD><Badge tone={ST[c.status]}>{c.status}</Badge></TD>
                <TD className="text-xs">{formatDate(c.signed_on)} → {formatDate(c.valid_until)}</TD>
                <TD className="tabular-nums">{c.amount ? formatMoney(c.amount, lang) : "—"}</TD>
                <TD><div className="flex justify-end gap-1">
                  {c.storage_path && <Button asChild size="sm" variant="outline"><a href={urlOf.get(c.storage_path) ?? "#"} target="_blank" rel="noreferrer"><Paperclip /> Fayl</a></Button>}
                  <Dialog wide title={c.title} trigger={<Button size="sm" variant="ghost" aria-label="Edit"><Pencil /></Button>}><Form c={c} t={t} leads={leads ?? []} emps={emps ?? []} /></Dialog>
                </div></TD>
              </TR>
            ))}
          </tbody>
        </Table>
      </Card>
    </>
  );
}
