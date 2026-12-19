import { Plus, Phone, Users2, CalendarClock, MessageSquarePlus, ArrowRightLeft } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { formatDateTime, formatNumber } from "@/lib/format";
import { PageHeader } from "@/components/panel/page";
import { Badge, STATUS_TONE } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { saveLead, moveLead, addActivity } from "./actions";

export const metadata = { title: "CRM" };
const STAGES = ["new", "negotiating", "contract_preparing", "contract_signed", "active", "rejected"] as const;
const ORG: Record<string, string> = { mahalla: "Mahalla", jek: "JEK", management_company: "Boshqaruv kompaniyasi", residential_complex: "Turar joy majmuasi", district_inspector: "Uchastka noziri", individual: "Jismoniy shaxs", other: "Boshqa" };

type Lead = { id: string; org_type: string; name: string; contact_person: string | null; phone: string | null; email: string | null; district_id: string | null; status: string; potential_apartments: number | null; next_contact_at: string | null; notes: string | null; rejection_reason: string | null; is_demo: boolean;
  activities: { id: string; kind: string; body: string; created_at: string; to_status: string | null }[] };

function LeadForm({ lead, t, districts }: { lead?: Lead; t: (k: string) => string; districts: { id: string; name: string }[] }) {
  return (
    <ActionForm action={saveLead} className="grid gap-3 sm:grid-cols-2" resetOnSuccess={!lead}>
      <input type="hidden" name="id" value={lead?.id ?? ""} />
      <Field label="Tashkilot turi"><Select name="org_type" defaultValue={lead?.org_type ?? "mahalla"}>{Object.entries(ORG).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
      <Field label={t("common.name")}><Input name="name" defaultValue={lead?.name} required /></Field>
      <Field label="Mas’ul shaxs"><Input name="contact_person" defaultValue={lead?.contact_person ?? ""} /></Field>
      <Field label={t("common.phone")}><Input name="phone" defaultValue={lead?.phone ?? ""} /></Field>
      <Field label="Email"><Input name="email" type="email" defaultValue={lead?.email ?? ""} /></Field>
      <Field label={t("common.district")}><Select name="district_id" defaultValue={lead?.district_id ?? ""}><option value="">—</option>{districts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
      <Field label="Potensial xonadonlar"><Input name="potential_apartments" type="number" min={0} defaultValue={lead?.potential_apartments ?? ""} /></Field>
      <Field label="Keyingi aloqa"><Input name="next_contact_at" type="datetime-local" defaultValue={lead?.next_contact_at?.slice(0, 16) ?? ""} /></Field>
      <Field label={t("common.notes")} className="sm:col-span-2"><Textarea name="notes" defaultValue={lead?.notes ?? ""} /></Field>
      <SubmitButton className="sm:col-span-2">{t("common.save")}</SubmitButton>
    </ActionForm>
  );
}

export default async function CrmPage() {
  const me = await requireStaff(["super_admin", "commercial_manager"]);
  const { t } = await getT();
  const sb = await createClient();
  const [{ data }, { data: districts }] = await Promise.all([
    sb.from("crm_leads").select("*, activities:crm_activities(id, kind, body, created_at, to_status)").order("updated_at", { ascending: false }),
    sb.from("districts").select("id, name").order("name"),
  ]);
  const leads = (data ?? []) as Lead[];
  const canEdit = ["super_admin", "commercial_manager"].includes(me.role);


  return (
    <>
      <PageHeader title="CRM" description="Mahallalar, JEK, boshqaruv kompaniyalari va uchastka nozirlari bilan ishlash"
        actions={canEdit && <Dialog wide title="Yangi potensial mijoz" trigger={<Button><Plus /> {t("common.add")}</Button>}><LeadForm t={t} districts={districts ?? []} /></Dialog>} />
      <div className="flex gap-3 overflow-x-auto pb-4">
        {STAGES.map((s) => {
          const items = leads.filter((l) => l.status === s);
          const pot = items.reduce((a, l) => a + (l.potential_apartments ?? 0), 0);
          return (
            <div key={s} className="w-72 shrink-0">
              <div className="mb-2 flex items-center justify-between px-1">
                <Badge tone={STATUS_TONE[s] ?? "gray"} dot>{t(`crm.${s}`)}</Badge>
                <span className="text-xs text-muted">{items.length} · {formatNumber(pot)} xon.</span>
              </div>
              <div className="space-y-2 rounded-2xl bg-surface-2/60 p-2 min-h-32">
                {items.map((l) => (
                  <Dialog key={l.id} wide title={l.name} description={`${ORG[l.org_type]} · ${t(`crm.${l.status}`)}`} trigger={
                    <button className="w-full rounded-xl border border-line bg-surface p-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted">{ORG[l.org_type]}</p>
                      <p className="font-bold">{l.name}</p>
                      {l.contact_person && <p className="mt-1 flex items-center gap-1 text-xs text-muted"><Phone className="size-3" /> {l.contact_person} {l.phone}</p>}
                      <div className="mt-2 flex items-center justify-between text-xs">
                        {l.potential_apartments ? <span className="flex items-center gap-1 font-semibold"><Users2 className="size-3" />{formatNumber(l.potential_apartments)}</span> : <span />}
                        {l.next_contact_at && <span className="flex items-center gap-1 text-warn"><CalendarClock className="size-3" />{formatDateTime(l.next_contact_at)}</span>}
                      </div>
                    </button>}>
                    <div className="grid gap-5 md:grid-cols-2">
                      <div>
                        {canEdit && <LeadForm lead={l} t={t} districts={districts ?? []} />}
                      </div>
                      <div className="space-y-4">
                        {canEdit && (<>
                          <ActionForm action={moveLead} className="space-y-2 rounded-xl border border-line p-3">
                            <input type="hidden" name="id" value={l.id} />
                            <p className="flex items-center gap-1 text-sm font-bold"><ArrowRightLeft className="size-4" /> Statusni o‘zgartirish</p>
                            <Select name="status" defaultValue={l.status}>{STAGES.map((x) => <option key={x} value={x}>{t(`crm.${x}`)}</option>)}</Select>
                            <Input name="body" placeholder="Izoh / rad etish sababi" />
                            <SubmitButton size="sm" className="w-full">{t("common.save")}</SubmitButton>
                          </ActionForm>
                          <ActionForm action={addActivity} className="space-y-2 rounded-xl border border-line p-3">
                            <input type="hidden" name="lead_id" value={l.id} />
                            <p className="flex items-center gap-1 text-sm font-bold"><MessageSquarePlus className="size-4" /> Muzokara yozuvi</p>
                            <Select name="kind" defaultValue="call"><option value="call">Qo‘ng‘iroq</option><option value="meeting">Uchrashuv</option><option value="note">Izoh</option><option value="document">Hujjat</option></Select>
                            <Textarea name="body" required placeholder="Nima kelishildi?" />
                            <SubmitButton size="sm" variant="outline" className="w-full">{t("common.add")}</SubmitButton>
                          </ActionForm>
                        </>)}
                        <div>
                          <p className="mb-2 text-sm font-bold">Tarix</p>
                          <ol className="space-y-2 border-l-2 border-line pl-3">
                            {[...l.activities].sort((a, b) => b.created_at.localeCompare(a.created_at)).map((a) => (
                              <li key={a.id} className="text-sm"><p className="text-[11px] text-muted">{formatDateTime(a.created_at)} · {a.kind}{a.to_status && ` → ${t(`crm.${a.to_status}`)}`}</p><p>{a.body}</p></li>
                            ))}
                            {l.activities.length === 0 && <li className="text-xs text-muted">{t("common.empty")}</li>}
                          </ol>
                        </div>
                      </div>
                    </div>
                  </Dialog>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
