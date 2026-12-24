import { notFound } from "next/navigation";
import { UserPlus, Trash2, Camera } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { daysBetween, formatDate, formatDateTime, formatMoney, tashkentToday } from "@/lib/format";
import { PageHeader } from "@/components/panel/page";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, STATUS_TONE } from "@/components/ui/badge";
import { Table, THead, TH, TR, TD, EmptyRow } from "@/components/ui/table";
import { Dialog } from "@/components/ui/dialog";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { addMember, removeMember, updateApartment } from "../actions";

export default async function ApartmentDetail({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireStaff(["super_admin", "commercial_manager", "operations_manager"]);
  const { id } = await params;
  const { t, lang } = await getT();
  const sb = await createClient();
  const { data: a } = await sb.from("apartment_overview").select("*").eq("id", id).maybeSingle();
  if (!a) notFound();
  const [{ data: members }, { data: tasks }, { data: payments }, { data: workers }, { data: complaints }] = await Promise.all([
    sb.from("apartment_members").select("is_owner, customer:customers(id, full_name, phone, telegram_id, language)").eq("apartment_id", id),
    sb.from("daily_tasks").select("id, task_date, status, problem, completed_at, qr_verified, geo_verified, geo_distance_m, employee:employees!daily_tasks_employee_id_fkey(full_name), photos:task_photos(storage_path, is_suspicious)").eq("apartment_id", id).order("task_date", { ascending: false }).limit(30),
    ["super_admin", "finance_manager"].includes(me.role)
      ? sb.from("payments").select("id, amount, paid_on, service_start, service_end, transaction_ref, method").eq("apartment_id", id).order("paid_on", { ascending: false })
      : Promise.resolve({ data: null }),
    sb.from("employees").select("id, full_name").eq("position", "worker").eq("is_active", true).order("full_name"),
    sb.from("complaints").select("id, body, status, created_at").eq("apartment_id", id).order("created_at", { ascending: false }).limit(10),
  ]);
  const paths = (tasks ?? []).flatMap((x) => (x.photos as { storage_path: string }[]).map((p) => p.storage_path));
  const signed = paths.length ? (await sb.storage.from("task-photos").createSignedUrls(paths, 600)).data ?? [] : [];
  const urlOf = new Map(signed.map((s) => [s.path, s.signedUrl]));
  const daysLeft = a.end_date ? daysBetween(tashkentToday(), a.end_date) : null;

  return (
    <>
      <PageHeader title={`${a.complex_name}, ${a.building_number}-uy, ${a.number}-xonadon`} description={`${a.code} · ${a.district_name} · ${a.entrance_number}-pod’yezd · ${a.floor}-qavat`} />
      <div className="grid gap-3 lg:grid-cols-[1fr_1fr_280px]">
        <Card><CardHeader><CardTitle>Abonement</CardTitle></CardHeader><CardContent className="space-y-2 text-sm">
          {a.subscription_status ? <Badge tone={STATUS_TONE[a.subscription_status]} dot>{t(`sub.${a.subscription_status}`)}</Badge> : <Badge>{t("sub.none")}</Badge>}
          <p>Boshlanish: <b>{formatDate(a.start_date)}</b></p>
          <p>Tugash: <b>{formatDate(a.end_date)}</b> {daysLeft !== null && daysLeft >= 0 && <span className="text-muted">({daysLeft} kun qoldi)</span>}</p>
          <p>Xodim: <b>{a.worker_name ?? "—"}</b> · Menejer: <b>{a.manager_name ?? "—"}</b></p>
          <ActionForm action={updateApartment} className="space-y-2 pt-2" resetOnSuccess={false}>
            <input type="hidden" name="id" value={a.id} />
            <Field label={t("common.employee")}><Select name="assigned_worker_id" defaultValue={a.assigned_worker_id ?? ""}><option value="">—</option>{(workers ?? []).map((w) => <option key={w.id} value={w.id}>{w.full_name}</option>)}</Select></Field>
            <Field label={t("common.notes")}><Textarea name="notes" defaultValue={a.notes ?? ""} placeholder="Masalan: domofon kodi, it bor" /></Field>
            <SubmitButton size="sm" variant="outline">{t("common.save")}</SubmitButton>
          </ActionForm>
        </CardContent></Card>
        <Card><CardHeader><CardTitle>Oila a’zolari</CardTitle>
          <Dialog title="A’zo qo‘shish" trigger={<Button size="sm" variant="outline"><UserPlus /> {t("common.add")}</Button>}>
            <ActionForm action={addMember} className="space-y-3">
              <input type="hidden" name="apartment_id" value={a.id} />
              <Field label="Ism"><Input name="full_name" required /></Field>
              <Field label={t("common.phone")}><Input name="phone" required placeholder="+998 90 123 45 67" /></Field>
              <SubmitButton className="w-full">{t("common.save")}</SubmitButton>
            </ActionForm>
          </Dialog></CardHeader>
          <CardContent className="space-y-2">
            {(members ?? []).length === 0 && <p className="text-sm text-muted">{t("common.empty")}</p>}
            {(members ?? []).map((m) => {
              const c = m.customer as unknown as { id: string; full_name: string; phone: string; telegram_id: number | null; language: string };
              return (
                <div key={c.id} className="flex items-center gap-3 rounded-xl bg-surface-2 p-3 text-sm">
                  <div className="flex-1"><p className="font-semibold">{c.full_name} {m.is_owner && <Badge tone="lime">ega</Badge>}</p><p className="text-xs text-muted">{c.phone} · {c.telegram_id ? "Telegram ✓" : "Telegram —"} · {c.language}</p></div>
                  <ActionForm action={removeMember}><input type="hidden" name="apartment_id" value={a.id} /><input type="hidden" name="customer_id" value={c.id} /><SubmitButton size="sm" variant="ghost" aria-label="Remove"><Trash2 /></SubmitButton></ActionForm>
                </div>
              );
            })}
          </CardContent></Card>
        <Card className="p-4">
          <p className="text-sm font-bold">Xizmat qanday tasdiqlanadi</p>
          <p className="mt-2 text-xs text-muted">Eshikka stiker yopishtirilmaydi. Hodim paket rasmini oladi, telefon esa u shu bino yonida ekanini GPS orqali tekshiradi.</p>
          {(() => { const last = (tasks ?? []).find((x) => x.status === "done");
            return last ? <p className="mt-3 text-xs">Oxirgi xizmat: {formatDateTime(last.completed_at)} · {last.geo_verified ? <span className="font-semibold text-ok">joylashuv ✓{last.geo_distance_m != null && ` (${last.geo_distance_m} m)`}</span> : last.geo_distance_m != null ? <span className="font-semibold text-danger">binodan {last.geo_distance_m} m uzoqda</span> : "—"}</p> : null; })()}
        </Card>
      </div>
      <div className="mt-3 grid gap-3 xl:grid-cols-2">
        <Card><CardHeader><CardTitle>Xizmatlar tarixi</CardTitle></CardHeader><CardContent className="p-0">
          <Table><THead><tr><TH>{t("common.date")}</TH><TH>{t("common.status")}</TH><TH>Xodim / vaqt</TH><TH>Rasm</TH></tr></THead><tbody>
            {(tasks ?? []).length === 0 && <EmptyRow cols={4} text={t("common.empty")} />}
            {(tasks ?? []).map((x) => {
              const photos = x.photos as { storage_path: string; is_suspicious: boolean }[];
              return <TR key={x.id}><TD>{formatDate(x.task_date)}</TD>
                <TD><Badge tone={STATUS_TONE[x.status]}>{t(`task.${x.status}`)}</Badge>{x.problem && <p className="text-[11px] text-warn">{t(`problem.${x.problem}`)}</p>}</TD>
                <TD className="text-xs">{(x.employee as unknown as { full_name: string } | null)?.full_name}<p className="text-muted">{formatDateTime(x.completed_at)} {x.geo_verified ? "· joy ✓" : x.qr_verified ? "· QR ✓" : x.geo_distance_m != null ? `· ${x.geo_distance_m} m uzoqda` : ""}</p></TD>
                <TD>{photos.map((p) => <a key={p.storage_path} href={urlOf.get(p.storage_path) ?? undefined} target="_blank" rel="noreferrer" className={`inline-flex items-center gap-1 text-xs font-semibold ${p.is_suspicious ? "text-danger" : "text-info"}`}><Camera className="size-3.5" />{p.is_suspicious ? "shubhali" : "rasm"}</a>)}</TD></TR>;
            })}
          </tbody></Table></CardContent></Card>
        <div className="space-y-3">
          {payments && <Card><CardHeader><CardTitle>To‘lovlar tarixi</CardTitle></CardHeader><CardContent className="p-0">
            <Table><THead><tr><TH>{t("common.date")}</TH><TH>{t("common.amount")}</TH><TH>Davr</TH><TH>Tranzaksiya</TH></tr></THead><tbody>
              {payments.length === 0 && <EmptyRow cols={4} text={t("common.empty")} />}
              {payments.map((p) => <TR key={p.id}><TD>{formatDate(p.paid_on)}</TD><TD className="font-bold">{formatMoney(p.amount, lang)}</TD><TD className="text-xs">{formatDate(p.service_start)}–{formatDate(p.service_end)}</TD><TD className="font-mono text-xs">{p.transaction_ref}</TD></TR>)}
            </tbody></Table></CardContent></Card>}
          <Card><CardHeader><CardTitle>{t("nav.complaints")}</CardTitle></CardHeader><CardContent className="space-y-2">
            {(complaints ?? []).length === 0 && <p className="text-sm text-muted">{t("common.empty")}</p>}
            {(complaints ?? []).map((c) => <div key={c.id} className="rounded-xl bg-surface-2 p-3 text-sm"><Badge tone={STATUS_TONE[c.status]}>{t(`complaint.${c.status}`)}</Badge><p className="mt-1">{c.body}</p><p className="text-[11px] text-muted">{formatDateTime(c.created_at)}</p></div>)}
          </CardContent></Card>
        </div>
      </div>
    </>
  );
}
