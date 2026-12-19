import Link from "next/link";
import { Plus, MapPinned, Landmark, Building, Pencil } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/panel/page";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { addDistrict, addMahalla, addComplex, updateComplex } from "./actions";

export const metadata = { title: "Hududlar" };

export default async function RegionsPage() {
  await requireStaff(["super_admin", "commercial_manager", "operations_manager"]);
  const { t } = await getT();
  const sb = await createClient();
  const [{ data: districts }, { data: mahallas }, { data: complexes }, { data: apts }] = await Promise.all([
    sb.from("districts").select("id, city, name, is_demo").order("name"),
    sb.from("mahallas").select("id, district_id, name, chairman_name, chairman_phone").order("name"),
    sb.from("residential_complexes").select("id, mahalla_id, name, address, management_company, management_phone, waste_point, is_demo").order("name"),
    sb.from("apartment_overview").select("complex_id, subscription_status"),
  ]);
  const stat = new Map<string, { total: number; active: number }>();
  for (const a of apts ?? []) {
    const s = stat.get(a.complex_id) ?? { total: 0, active: 0 };
    s.total++; if (a.subscription_status === "active") s.active++;
    stat.set(a.complex_id, s);
  }

  return (
    <>
      <PageHeader title={t("nav.regions")} description="Shahar → Tuman → Mahalla → Turar joy majmuasi → Bino → Pod’yezd → Qavat → Xonadon"
        actions={<>
          <Dialog title="Yangi tuman" trigger={<Button variant="outline"><Plus /> Tuman</Button>}>
            <ActionForm action={addDistrict} className="space-y-3">
              <Field label="Shahar"><Input name="city" defaultValue="Toshkent" /></Field>
              <Field label="Tuman nomi"><Input name="name" required /></Field>
              <SubmitButton className="w-full">{t("common.save")}</SubmitButton>
            </ActionForm>
          </Dialog>
          <Dialog title="Yangi mahalla" trigger={<Button variant="outline"><Plus /> Mahalla</Button>}>
            <ActionForm action={addMahalla} className="space-y-3">
              <Field label="Tuman"><Select name="district_id" required>{(districts ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
              <Field label="Mahalla nomi"><Input name="name" required /></Field>
              <Field label="Rais"><Input name="chairman_name" /></Field>
              <Field label="Rais telefoni"><Input name="chairman_phone" /></Field>
              <SubmitButton className="w-full">{t("common.save")}</SubmitButton>
            </ActionForm>
          </Dialog>
          <Dialog title="Yangi turar joy majmuasi" trigger={<Button><Plus /> Majmua</Button>}>
            <ActionForm action={addComplex} className="space-y-3">
              <Field label="Mahalla"><Select name="mahalla_id" required>{(mahallas ?? []).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
              <Field label="Majmua nomi"><Input name="name" required /></Field>
              <Field label="Manzil"><Input name="address" /></Field>
              <Field label="Boshqaruv kompaniyasi / JEK"><Input name="management_company" /></Field>
              <Field label="JEK telefoni"><Input name="management_phone" /></Field>
              <Field label="Belgilangan chiqindixona"><Input name="waste_point" placeholder="Hovlidagi konteyner maydoni" /></Field>
              <SubmitButton className="w-full">{t("common.save")}</SubmitButton>
            </ActionForm>
          </Dialog>
        </>} />
      <div className="space-y-4">
        {(districts ?? []).map((d) => (
          <Card key={d.id}>
            <CardHeader>
              <div className="flex items-center gap-3">
                <span className="grid size-10 place-items-center rounded-xl bg-brand-800 text-lime"><MapPinned className="size-5" /></span>
                <div><CardTitle>{d.name} {d.is_demo && <Badge tone="yellow">{t("common.demo")}</Badge>}</CardTitle><CardDescription>{d.city}</CardDescription></div>
              </div>
            </CardHeader>
            <CardContent className="grid gap-3 lg:grid-cols-2">
              {(mahallas ?? []).filter((m) => m.district_id === d.id).map((m) => (
                <div key={m.id} className="rounded-2xl border border-line p-4">
                  <p className="flex items-center gap-2 font-bold"><Landmark className="size-4 text-ok" /> {m.name}</p>
                  {m.chairman_name && <p className="text-xs text-muted">Rais: {m.chairman_name} {m.chairman_phone}</p>}
                  <div className="mt-3 space-y-2">
                    {(complexes ?? []).filter((c) => c.mahalla_id === m.id).map((c) => {
                      const s = stat.get(c.id) ?? { total: 0, active: 0 };
                      return (
                        <div key={c.id} className="flex items-center gap-3 rounded-xl bg-surface-2 p-3">
                          <Building className="size-4 text-info" />
                          <Link href={`/buildings?complex=${c.id}`} className="min-w-0 flex-1 hover:underline">
                            <p className="truncate text-sm font-semibold">{c.name}</p>
                            <p className="truncate text-xs text-muted">{c.address} · {c.management_company}</p>
                          </Link>
                          <div className="text-right text-xs"><b className="tabular-nums">{s.active}</b>/<span className="text-muted">{s.total}</span></div>
                          <Dialog title={c.name} trigger={<Button size="sm" variant="ghost" aria-label="Edit"><Pencil /></Button>}>
                            <ActionForm action={updateComplex} className="space-y-3" resetOnSuccess={false}>
                              <input type="hidden" name="id" value={c.id} />
                              <Field label="Nomi"><Input name="name" defaultValue={c.name} required /></Field>
                              <Field label="Manzil"><Input name="address" defaultValue={c.address ?? ""} /></Field>
                              <Field label="Boshqaruv kompaniyasi / JEK"><Input name="management_company" defaultValue={c.management_company ?? ""} /></Field>
                              <Field label="JEK telefoni"><Input name="management_phone" defaultValue={c.management_phone ?? ""} /></Field>
                              <Field label="Belgilangan chiqindixona"><Input name="waste_point" defaultValue={c.waste_point ?? ""} /></Field>
                              <SubmitButton className="w-full">{t("common.save")}</SubmitButton>
                            </ActionForm>
                          </Dialog>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        ))}
        {(districts ?? []).length === 0 && <Card className="p-10 text-center text-muted">{t("common.empty")}</Card>}
      </div>
    </>
  );
}
