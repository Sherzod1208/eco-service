import Link from "next/link";
import { Plus, QrCode, UserCog, ArrowUpDown, CheckCircle2, AlertTriangle } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/panel/page";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, THead, TH, TR, TD, EmptyRow } from "@/components/ui/table";
import { Dialog } from "@/components/ui/dialog";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { createBuilding, assignEmployee, confirmBuilding } from "./actions";

export const metadata = { title: "Binolar" };

export default async function BuildingsPage({ searchParams }: { searchParams: Promise<{ complex?: string; review?: string }> }) {
  const me = await requireStaff(["super_admin", "commercial_manager", "operations_manager"]);
  const { t, lang } = await getT();
  const sp = await searchParams;
  const sb = await createClient();
  let bq = sb.from("buildings").select("id, number, floors, has_lift, is_demo, needs_review, lat, lng, complex:residential_complexes(id, name, needs_review, mahalla:mahallas(district:districts(name))), entrances(id, number)").order("number");
  if (sp.complex) bq = bq.eq("complex_id", sp.complex);
  if (sp.review) bq = bq.eq("needs_review", true);
  const [{ data: buildings }, { data: complexes }, { data: apts }, { data: emps }] = await Promise.all([
    bq,
    sb.from("residential_complexes").select("id, name").order("name"),
    sb.from("apartment_overview").select("building_id, entrance_id, subscription_status, worker_name, manager_name"),
    sb.from("employees").select("id, full_name, position, is_reserve").eq("is_active", true).in("position", ["worker", "operations_manager"]).order("full_name"),
  ]);
  type B = { id: string; number: string; floors: number; has_lift: boolean; is_demo: boolean; needs_review: boolean; lat: number | null; lng: number | null;
    complex: { id: string; name: string; needs_review: boolean; mahalla: { district: { name: string } | null } | null }; entrances: { id: string; number: number }[] };
  const list = ((buildings ?? []) as unknown as B[]).sort((x, y) => Number(y.needs_review) - Number(x.needs_review));
  const reviewCount = list.filter((b) => b.needs_review).length;
  const agg = (bid: string) => {
    const xs = (apts ?? []).filter((a) => a.building_id === bid);
    const workers = [...new Set(xs.map((x) => x.worker_name).filter(Boolean))];
    const managers = [...new Set(xs.map((x) => x.manager_name).filter(Boolean))];
    return { total: xs.length, active: xs.filter((x) => x.subscription_status === "active").length, workers, managers };
  };
  const canAssign = me.role === "super_admin" || me.role === "operations_manager";

  return (
    <>
      <PageHeader title={t("nav.buildings")} description={lang === "ru" ? "Дома, подъезды и закрепление сотрудников" : "Binolar, pod’yezdlar va xodimlarni biriktirish"}
        actions={<>
          <form className="flex gap-2"><Select name="complex" defaultValue={sp.complex ?? ""} className="w-52">
            <option value="">{t("common.all")}</option>{(complexes ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select><Button type="submit" variant="outline">{t("common.filter")}</Button></form>
          <Dialog title={lang === "ru" ? "Подключить дом" : "Yangi bino ulash"} description="Pod’yezd va xonadonlar avtomatik yaratiladi" trigger={<Button><Plus /> {t("common.add")}</Button>}>
            <ActionForm action={createBuilding} className="grid gap-3 sm:grid-cols-2">
              <Field label="Majmua" className="sm:col-span-2"><Select name="complex_id" required defaultValue={sp.complex}>{(complexes ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
              <Field label="Bino raqami"><Input name="number" required placeholder="12A" /></Field>
              <Field label="Qavatlar soni"><Input name="floors" type="number" min={1} max={60} defaultValue={9} required /></Field>
              <Field label="Pod’yezdlar soni"><Input name="entrances" type="number" min={1} max={30} defaultValue={4} required /></Field>
              <Field label="Har qavatda xonadon"><Input name="per_floor" type="number" min={1} max={30} defaultValue={4} required /></Field>
              <Field label="Birinchi xonadon raqami"><Input name="start_number" type="number" min={1} defaultValue={1} /></Field>
              <label className="flex items-center gap-2 self-end pb-2 text-sm font-semibold"><input type="checkbox" name="has_lift" defaultChecked className="size-4" /> Lift bor</label>
              <SubmitButton className="sm:col-span-2">{t("common.save")}</SubmitButton>
            </ActionForm>
          </Dialog>
        </>} />
      {(reviewCount > 0 || sp.review) && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-warn/30 bg-warn/10 p-4 text-sm">
          <AlertTriangle className="size-5 text-warn" />
          <div className="flex-1">
            <b>{lang === "ru" ? `Новые адреса от клиентов: ${reviewCount}` : `Mijozlar o‘zi qo‘shgan yangi manzillar: ${reviewCount} ta`}</b>
            <p className="text-muted">{lang === "ru" ? "Клиент уже подключён. Проверьте адрес и нажмите «Подтвердить»." : "Mijoz allaqachon ulangan. Manzilni tekshirib, “Tasdiqlash” ni bosing — boshqa hech narsa kiritish shart emas."}</p>
          </div>
          <Button asChild size="sm" variant="outline"><Link href={sp.review ? "/buildings" : "/buildings?review=1"}>{sp.review ? t("common.all") : (lang === "ru" ? "Показать только их" : "Faqat shularni ko‘rsatish")}</Link></Button>
        </div>
      )}
      <Card className="overflow-hidden">
        <Table>
          <THead><tr><TH>Bino</TH><TH>Tuzilishi</TH><TH>Abonement</TH><TH>Xodim / menejer</TH><TH className="text-right">{t("common.actions")}</TH></tr></THead>
          <tbody>
            {list.length === 0 && <EmptyRow cols={5} text={t("common.empty")} />}
            {list.map((b) => {
              const a = agg(b.id);
              return (
                <TR key={b.id}>
                  <TD><Link href={`/buildings/${b.id}`} className="font-bold hover:underline">{b.complex.name}, {b.number}-uy</Link> {b.is_demo && <Badge tone="yellow">{t("common.demo")}</Badge>}
                    {b.needs_review && <Badge tone="yellow" dot>{lang === "ru" ? "Проверить" : "Tekshirish kerak"}</Badge>}
                    {b.complex.mahalla?.district?.name && <p className="text-xs text-muted">{b.complex.mahalla.district.name}{b.lat && b.lng ? <> · <a href={`https://yandex.uz/maps/?pt=${b.lng},${b.lat}&z=17&l=map`} target="_blank" rel="noreferrer" className="text-info hover:underline">📍 {lang === "ru" ? "на карте" : "xaritada"}</a></> : null}</p>}</TD>
                  <TD className="text-xs"><span className="flex items-center gap-1"><ArrowUpDown className="size-3" />{b.floors} qavat · {b.entrances.length} pod’yezd · {b.has_lift ? "lift bor" : "liftsiz"}</span></TD>
                  <TD><b className="tabular-nums">{a.active}</b><span className="text-muted"> / {a.total}</span>
                    <div className="mt-1 h-1.5 w-28 rounded-full bg-surface-2"><div className="h-full rounded-full bg-ok" style={{ width: `${a.total ? (a.active / a.total) * 100 : 0}%` }} /></div></TD>
                  <TD className="text-xs">{a.workers.join(", ") || <Badge tone="red">biriktirilmagan</Badge>}<p className="text-muted">{a.managers.join(", ")}</p></TD>
                  <TD>
                    <div className="flex justify-end gap-1">
                      {b.needs_review && (
                        <ActionForm action={confirmBuilding}><input type="hidden" name="building_id" value={b.id} />
                          <SubmitButton size="sm"><CheckCircle2 /> {lang === "ru" ? "Подтвердить" : "Tasdiqlash"}</SubmitButton></ActionForm>
                      )}
                      <Button asChild size="sm" variant="outline"><Link href={`/buildings/${b.id}/qr`}><QrCode /> QR</Link></Button>
                      {canAssign && (
                        <Dialog title={`${b.complex.name}, ${b.number}-uy`} description="Xodim yoki operatsion menejerni biriktirish" trigger={<Button size="sm" variant="outline"><UserCog /> Biriktirish</Button>}>
                          <ActionForm action={assignEmployee} className="space-y-3">
                            <input type="hidden" name="building_id" value={b.id} />
                            <Field label="Kim"><Select name="kind" defaultValue="worker"><option value="worker">Xizmat xodimi</option><option value="manager">Operatsion menejer</option></Select></Field>
                            <Field label={t("common.employee")}><Select name="employee_id" required>
                              {(emps ?? []).map((e) => <option key={e.id} value={e.id}>{e.full_name} — {t(`role.${e.position}`)}{e.is_reserve ? " (zaxira)" : ""}</option>)}
                            </Select></Field>
                            <Field label="Pod’yezd"><Select name="entrance_id" defaultValue="">
                              <option value="">Butun bino</option>{b.entrances.sort((x, y) => x.number - y.number).map((e) => <option key={e.id} value={e.id}>{e.number}-pod’yezd</option>)}
                            </Select></Field>
                            <p className="text-xs text-muted">Yuklama limiti (standart 400) oshib ketsa, tizim rad etadi.</p>
                            <SubmitButton className="w-full">{t("common.save")}</SubmitButton>
                          </ActionForm>
                        </Dialog>
                      )}
                    </div>
                  </TD>
                </TR>
              );
            })}
          </tbody>
        </Table>
      </Card>
    </>
  );
}
