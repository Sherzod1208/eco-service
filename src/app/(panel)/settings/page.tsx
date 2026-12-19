import Link from "next/link";
import { Bot, Building2, CreditCard, Clock4, Database } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { env } from "@/lib/env";
import { formatDateTime } from "@/lib/format";
import { PageHeader } from "@/components/panel/page";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Field, Input, Textarea } from "@/components/ui/input";
import { saveObjectSetting, saveScalarSettings, setupWebhook } from "./actions";

export const metadata = { title: "Sozlamalar" };

export default async function SettingsPage() {
  await requireStaff(["super_admin"]);
  const { t } = await getT();
  const sb = await createClient();
  const [{ data: settings }, { data: jobs }, { data: demo }] = await Promise.all([
    sb.from("system_settings").select("key, value, updated_at"),
    sb.from("job_runs").select("job, run_for, result, created_at").order("created_at", { ascending: false }).limit(8),
    sb.rpc("demo_data_counts"),
  ]);
  const s = Object.fromEntries((settings ?? []).map((x) => [x.key, x.value])) as Record<string, Record<string, string> & string>;
  const req = (s.payment_requisites ?? {}) as Record<string, string>;
  const co = (s.company ?? {}) as Record<string, string>;
  const e = env();
  const d = (demo ?? {}) as Record<string, number>;
  return (
    <>
      <PageHeader title={t("nav.settings")} />
      <div className="grid gap-3 xl:grid-cols-2">
        <Card>
          <CardHeader><div className="flex items-center gap-3"><CreditCard className="size-5 text-ok" /><div><CardTitle>Rasmiy to‘lov rekvizitlari</CardTitle><CardDescription>Botda mijozga ko‘rsatiladi. Faqat kompaniya hisoblari!</CardDescription></div></div></CardHeader>
          <CardContent>
            <ActionForm action={saveObjectSetting} className="grid gap-3 sm:grid-cols-2" resetOnSuccess={false}>
              <input type="hidden" name="key" value="payment_requisites" />
              <Field label="Qabul qiluvchi (yuridik nom)" className="sm:col-span-2"><Input name="recipient" defaultValue={req.recipient} placeholder="“ECO SERVICE” MChJ" /></Field>
              <Field label="STIR (INN)"><Input name="inn" defaultValue={req.inn} /></Field>
              <Field label="MFO"><Input name="mfo" defaultValue={req.mfo} /></Field>
              <Field label="Bank"><Input name="bank" defaultValue={req.bank} /></Field>
              <Field label="Hisob raqami"><Input name="account" defaultValue={req.account} /></Field>
              <Field label="Payme karta / hisob"><Input name="payme_card" defaultValue={req.payme_card} /></Field>
              <Field label="Click karta / hisob"><Input name="click_card" defaultValue={req.click_card} /></Field>
              <Field label="Payme to‘lov havolasi"><Input name="payme_link" type="url" defaultValue={req.payme_link} /></Field>
              <Field label="Click to‘lov havolasi"><Input name="click_link" type="url" defaultValue={req.click_link} /></Field>
              <Field label="Izoh (uz)" className="sm:col-span-2"><Textarea name="note_uz" defaultValue={req.note_uz} /></Field>
              <Field label="Izoh (ru)" className="sm:col-span-2"><Textarea name="note_ru" defaultValue={req.note_ru} /></Field>
              <p className="rounded-xl bg-warn/10 p-3 text-xs text-warn sm:col-span-2">Haqiqiy to‘lovlar uchun yuridik rekvizitlar va fiskal chek talablari alohida tasdiqlanishi kerak.</p>
              <SubmitButton className="sm:col-span-2">{t("common.save")}</SubmitButton>
            </ActionForm>
          </CardContent>
        </Card>
        <div className="space-y-3">
          <Card>
            <CardHeader><div className="flex items-center gap-3"><Building2 className="size-5 text-info" /><CardTitle>Kompaniya</CardTitle></div></CardHeader>
            <CardContent>
              <ActionForm action={saveObjectSetting} className="grid gap-3 sm:grid-cols-2" resetOnSuccess={false}>
                <input type="hidden" name="key" value="company" />
                <Field label="Nomi"><Input name="name" defaultValue={co.name} /></Field>
                <Field label="Yordam telefoni"><Input name="support_phone" defaultValue={co.support_phone} /></Field>
                <Field label="Yordam Telegram (@username)"><Input name="support_telegram" defaultValue={co.support_telegram} /></Field>
                <Field label="Slogan (uz)"><Input name="slogan_uz" defaultValue={co.slogan_uz} /></Field>
                <Field label="Slogan (ru)" className="sm:col-span-2"><Input name="slogan_ru" defaultValue={co.slogan_ru} /></Field>
                <SubmitButton className="sm:col-span-2">{t("common.save")}</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><div className="flex items-center gap-3"><Clock4 className="size-5 text-warn" /><CardTitle>Kunlik jarayon</CardTitle></div></CardHeader>
            <CardContent>
              <ActionForm action={saveScalarSettings} className="grid gap-3 sm:grid-cols-2" resetOnSuccess={false}>
                <Field label="Smena boshlanishi"><Input name="shift_start" defaultValue={String(s.shift_start ?? "22:00")} /></Field>
                <Field label="Mijozlarga eslatma"><Input name="evening_reminder_time" defaultValue={String(s.evening_reminder_time ?? "21:30")} /></Field>
                <Field label="Standart yuklama limiti"><Input name="default_workload_limit" type="number" defaultValue={String(s.default_workload_limit ?? 400)} /></Field>
                <Field label="Oflayn kesh (soat)"><Input name="offline_cache_hours" type="number" defaultValue={String(s.offline_cache_hours ?? 12)} /></Field>
                <p className="text-xs text-muted sm:col-span-2">Avtomatik ishga tushirish vaqtlari vercel.json dagi cron jadvalida (UTC) belgilangan: 21:30 eslatma, 22:00 vazifalar, 22:30 davomat nazorati, 10:00 abonement eslatmalari.</p>
                <SubmitButton className="sm:col-span-2">{t("common.save")}</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><div className="flex items-center gap-3"><Bot className="size-5 text-info" /><CardTitle>Telegram bot</CardTitle></div>
              {e.TELEGRAM_BOT_TOKEN ? <Badge tone="green">ulangan</Badge> : <Badge tone="red">token yo‘q</Badge>}</CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p>Webhook: <code className="text-xs">{e.APP_URL}/api/telegram/webhook</code></p>
              <p>Mini App: <code className="text-xs">{e.APP_URL}/miniapp</code></p>
              <ActionForm action={setupWebhook}><SubmitButton variant="outline">Webhook va menyu tugmasini o‘rnatish</SubmitButton></ActionForm>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><div className="flex items-center gap-3"><Database className="size-5 text-muted" /><CardTitle>Muhit va demo ma’lumotlar</CardTitle></div><Badge tone={e.APP_ENV === "production" ? "green" : "yellow"}>{e.APP_ENV}</Badge></CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p>Demo yozuvlar (is_demo): {d.districts ?? 0} tuman, {d.apartments ?? 0} xonadon, {d.customers ?? 0} mijoz, {d.employees ?? 0} xodim. Demo ma’lumotlar haqiqiy ma’lumotlardan <b>is_demo</b> belgisi bilan ajratilgan va production’da yuklanmaydi.</p>
              <p className="font-semibold">Oxirgi avtomatik jarayonlar:</p>
              {(jobs ?? []).map((j, i) => <p key={i} className="text-xs text-muted">{formatDateTime(j.created_at)} · {j.job} · {JSON.stringify(j.result)}</p>)}
              <Link href="/audit" className="text-xs text-info hover:underline">Audit log →</Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
