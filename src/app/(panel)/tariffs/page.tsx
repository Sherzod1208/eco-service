import { Plus, Pencil, Package, Weight, CalendarDays } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/panel/page";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { saveTariff } from "./actions";

export const metadata = { title: "Tariflar" };
const TYPES = ["daily", "every_other_day", "one_time", "premium", "individual"];
type Tariff = { id: string; name_uz: string; name_ru: string; type: string; price: number; duration_days: number; max_bags: number; max_weight_kg: number; rules_uz: string | null; rules_ru: string | null; is_active: boolean; sort_order: number };

function TariffForm({ t, tariff }: { t: (k: string) => string; tariff?: Tariff }) {
  return (
    <ActionForm action={saveTariff} className="grid gap-3 sm:grid-cols-2" resetOnSuccess={!tariff}>
      <input type="hidden" name="id" value={tariff?.id ?? ""} />
      <Field label="Nomi (o‘zbekcha)"><Input name="name_uz" defaultValue={tariff?.name_uz} required /></Field>
      <Field label="Название (русский)"><Input name="name_ru" defaultValue={tariff?.name_ru} required /></Field>
      <Field label="Turi"><Select name="type" defaultValue={tariff?.type ?? "daily"}>{TYPES.map((x) => <option key={x} value={x}>{t(`tariff.${x}`)}</option>)}</Select></Field>
      <Field label="Narxi (so‘m)"><Input name="price" type="number" min={0} defaultValue={tariff?.price ?? 50000} required /></Field>
      <Field label="Muddati (kun)"><Input name="duration_days" type="number" min={1} max={366} defaultValue={tariff?.duration_days ?? 30} required /></Field>
      <Field label="Paketlar soni (har safar)"><Input name="max_bags" type="number" min={1} defaultValue={tariff?.max_bags ?? 2} /></Field>
      <Field label="Og‘irlik chegarasi (kg)"><Input name="max_weight_kg" type="number" step="0.5" min={0} defaultValue={tariff?.max_weight_kg ?? 10} /></Field>
      <Field label="Tartib"><Input name="sort_order" type="number" defaultValue={tariff?.sort_order ?? 0} /></Field>
      <Field label="Qoidalar (uz)" className="sm:col-span-2" hint="Qabul qilinmaydigan chiqindilar ro‘yxati"><Textarea name="rules_uz" defaultValue={tariff?.rules_uz ?? ""} /></Field>
      <Field label="Правила (ru)" className="sm:col-span-2"><Textarea name="rules_ru" defaultValue={tariff?.rules_ru ?? ""} /></Field>
      <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="is_active" defaultChecked={tariff?.is_active ?? true} className="size-4" /> Faol (botda ko‘rinadi)</label>
      <SubmitButton className="sm:col-span-2">Saqlash</SubmitButton>
    </ActionForm>
  );
}

export default async function TariffsPage() {
  const me = await requireStaff(["super_admin", "commercial_manager", "finance_manager"]);
  const { t, lang } = await getT();
  const sb = await createClient();
  const { data } = await sb.from("tariffs").select("*").order("sort_order").order("price");
  const tariffs = (data ?? []) as Tariff[];
  const canEdit = me.role === "super_admin";
  return (
    <>
      <PageHeader title={t("nav.tariffs")} description={lang === "ru" ? "Цены можно менять в любое время; действующие абонементы не меняются" : "Narxni istalgan vaqtda o‘zgartirish mumkin; amaldagi abonementlarga ta’sir qilmaydi"}
        actions={canEdit && <Dialog wide title="Yangi tarif" trigger={<Button><Plus /> {t("common.add")}</Button>}><TariffForm t={t} /></Dialog>} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {tariffs.map((x, i) => (
          <Card key={x.id} className={`relative overflow-hidden p-5 animate-fade-up ${!x.is_active ? "opacity-60" : ""}`} style={{ animationDelay: `${i * 40}ms` }}>
            {i === 0 && x.is_active && <div className="absolute right-0 top-0 rounded-bl-2xl bg-lime px-3 py-1 text-[10px] font-extrabold uppercase text-brand-900">Asosiy</div>}
            <Badge tone={x.is_active ? "green" : "gray"}>{t(`tariff.${x.type}`)}</Badge>
            <h3 className="mt-3 text-lg font-extrabold">{lang === "ru" ? x.name_ru : x.name_uz}</h3>
            <p className="mt-2 text-3xl font-extrabold tracking-tight">{formatMoney(x.price, lang)}</p>
            <div className="mt-4 grid grid-cols-3 gap-2 text-xs">
              <div className="rounded-xl bg-surface-2 p-2"><CalendarDays className="mb-1 size-4 text-ok" /><b>{x.duration_days}</b> kun</div>
              <div className="rounded-xl bg-surface-2 p-2"><Package className="mb-1 size-4 text-info" /><b>{x.max_bags}</b> paket</div>
              <div className="rounded-xl bg-surface-2 p-2"><Weight className="mb-1 size-4 text-warn" /><b>{x.max_weight_kg}</b> kg</div>
            </div>
            {(lang === "ru" ? x.rules_ru : x.rules_uz) && <p className="mt-3 line-clamp-3 text-xs text-muted">{lang === "ru" ? x.rules_ru : x.rules_uz}</p>}
            {canEdit && (
              <div className="mt-4">
                <Dialog wide title={t("common.edit")} trigger={<Button variant="outline" size="sm" className="w-full"><Pencil /> {t("common.edit")}</Button>}><TariffForm t={t} tariff={x} /></Dialog>
              </div>
            )}
          </Card>
        ))}
      </div>
    </>
  );
}
