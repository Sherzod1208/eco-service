"use client";
import { useEffect, useState } from "react";
import { CalendarDays, CheckCircle2, CreditCard, History, Home, Loader2, MessageSquareWarning } from "lucide-react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { daysBetween, formatDate, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

type Apt = { id: string; code: string; number: string; floor: number; entrance_number: number; building_number: string; complex_name: string; subscription_status: string | null; start_date: string | null; end_date: string | null };
type Data = {
  registered: boolean; bot: string; today?: string; shift?: string;
  customer?: { full_name: string; language: "uz" | "ru" };
  apartments?: Apt[]; tasks?: { apartment_id: string; task_date: string; status: string; completed_at: string | null }[];
  payments?: { id: string; created_at: string; amount: number; status: string; reject_reason: string | null }[];
};
type TgWebApp = { initData: string; ready: () => void; expand: () => void; openTelegramLink: (u: string) => void; colorScheme?: "light" | "dark"; close: () => void };

const T = {
  uz: { days: "kun qoldi", status: { active: "Faol", pending_payment: "To‘lov kutilmoqda", expired: "Muddati tugagan", paused: "To‘xtatilgan" } as Record<string, string>,
    task: { pending: "Kutilmoqda", done: "Bajarildi", not_placed: "Qo‘yilmagan", problem: "Muammo", blocked: "Bloklangan" } as Record<string, string>,
    pay: { pending: "Tekshiruvda", approved: "Tasdiqlangan", rejected: "Rad etilgan" } as Record<string, string>,
    today: "Bugungi xizmat", history: "Xizmatlar tarixi", payments: "To‘lovlar", payBtn: "To‘lov qilish", complaint: "Shikoyat", notReg: "Avval botda ro‘yxatdan o‘ting", openBot: "Botni ochish",
    noTask: "Bugun 22:00 dan keyin", outside: "Bu sahifa Telegram ichida ochiladi.", noSub: "Abonement yo‘q" },
  ru: { days: "дн. осталось", status: { active: "Активен", pending_payment: "Ожидает оплаты", expired: "Истёк", paused: "Приостановлен" } as Record<string, string>,
    task: { pending: "Ожидается", done: "Выполнено", not_placed: "Не выставлен", problem: "Проблема", blocked: "Заблокировано" } as Record<string, string>,
    pay: { pending: "На проверке", approved: "Подтверждён", rejected: "Отклонён" } as Record<string, string>,
    today: "Сегодня", history: "История услуг", payments: "Платежи", payBtn: "Оплатить", complaint: "Жалоба", notReg: "Сначала зарегистрируйтесь в боте", openBot: "Открыть бот",
    noTask: "Сегодня после 22:00", outside: "Эта страница открывается внутри Telegram.", noSub: "Нет абонемента" },
};

export function MiniApp() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const wa = (window as unknown as { Telegram?: { WebApp?: TgWebApp } }).Telegram?.WebApp;
    wa?.ready(); wa?.expand();
    if (wa?.colorScheme === "dark") document.documentElement.classList.add("dark");
    (async () => {
      let res = await fetch("/api/miniapp/me");
      if (res.status === 401) {
        if (!wa?.initData) { setError("outside"); return; }
        const s = await fetch("/api/miniapp/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ initData: wa.initData }) });
        if (!s.ok) { setError("auth"); return; }
        res = await fetch("/api/miniapp/me");
      }
      setData(await res.json());
    })().catch(() => setError("network"));
  }, []);

  const lang = data?.customer?.language ?? "uz";
  const t = T[lang];
  const openBot = (start?: string) => {
    const wa = (window as unknown as { Telegram?: { WebApp?: TgWebApp } }).Telegram?.WebApp;
    if (data?.bot) wa?.openTelegramLink(`https://t.me/${data.bot}${start ? `?start=${start}` : ""}`);
    wa?.close();
  };

  if (error) return <Center><Logo /><p className="mt-4 text-sm text-muted">{error === "outside" ? T.uz.outside : "Xatolik / Ошибка"}</p></Center>;
  if (!data) return <Center><Loader2 className="size-8 animate-spin text-ok" /></Center>;
  if (!data.registered) return <Center><Logo /><p className="mt-4 font-semibold">{t.notReg}</p><Button className="mt-4" onClick={() => openBot()}>{t.openBot}</Button></Center>;

  return (
    <div className="mx-auto min-h-dvh max-w-md pb-10">
      <header className="relative overflow-hidden rounded-b-[2rem] bg-brand-800 px-5 pb-6 pt-5 text-white">
        <div className="absolute -right-16 -top-16 size-48 rounded-full bg-lime/20 blur-3xl" />
        <Logo light />
        <h1 className="relative mt-4 text-2xl font-extrabold">{data.customer!.full_name}</h1>
      </header>
      <div className="space-y-3 px-4 pt-4">
        {(data.apartments ?? []).map((a) => {
          const left = a.end_date && data.today ? daysBetween(data.today, a.end_date) + 1 : null;
          const active = a.subscription_status === "active";
          const todayTask = data.tasks?.find((x) => x.apartment_id === a.id && x.task_date === data.shift);
          const pct = left !== null ? Math.max(0, Math.min(100, (left / 30) * 100)) : 0;
          return (
            <div key={a.id} className="rounded-3xl border border-line bg-surface p-5 shadow-sm">
              <p className="flex items-center gap-2 text-sm font-semibold text-muted"><Home className="size-4" /> {a.complex_name}, {a.building_number}-uy, {a.number}</p>
              <div className="mt-4 flex items-center gap-5">
                <div className="relative size-24 shrink-0">
                  <svg viewBox="0 0 36 36" className="size-24 -rotate-90"><circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--grid)" strokeWidth="3.5" />
                    <circle cx="18" cy="18" r="15.5" fill="none" stroke={active ? "#219653" : "#DC4545"} strokeWidth="3.5" strokeLinecap="round" strokeDasharray={`${(pct / 100) * 97.4} 97.4`} /></svg>
                  <div className="absolute inset-0 grid place-items-center text-center"><div><p className="text-2xl font-extrabold leading-none">{active && left !== null ? Math.max(0, left) : "—"}</p><p className="text-[9px] text-muted">{t.days}</p></div></div>
                </div>
                <div>
                  <span className={cn("rounded-full px-2.5 py-1 text-xs font-bold", active ? "bg-ok/15 text-ok" : a.subscription_status === "pending_payment" ? "bg-warn/15 text-warn" : "bg-danger/15 text-danger")}>
                    {a.subscription_status ? t.status[a.subscription_status] ?? a.subscription_status : t.noSub}</span>
                  {a.end_date && <p className="mt-2 flex items-center gap-1 text-sm"><CalendarDays className="size-4 text-muted" /> {formatDate(a.start_date)} — {formatDate(a.end_date)}</p>}
                  <p className="mt-1 flex items-center gap-1 text-sm"><CheckCircle2 className="size-4 text-info" /> {t.today}: <b>{todayTask ? t.task[todayTask.status] : active ? t.noTask : "—"}</b></p>
                </div>
              </div>
            </div>
          );
        })}
        <div className="grid grid-cols-2 gap-2">
          <Button size="xl" variant="lime" onClick={() => openBot("pay")}><CreditCard /> {t.payBtn}</Button>
          <Button size="xl" variant="outline" onClick={() => openBot()}><MessageSquareWarning /> {t.complaint}</Button>
        </div>
        <Section icon={History} title={t.history}>
          {(data.tasks ?? []).slice(0, 10).map((x, i) => (
            <Row key={i} left={formatDate(x.task_date)} right={t.task[x.status] ?? x.status} tone={x.status === "done" ? "text-info" : x.status === "pending" ? "text-muted" : "text-warn"} />
          ))}
        </Section>
        <Section icon={CreditCard} title={t.payments}>
          {(data.payments ?? []).map((p) => (
            <Row key={p.id} left={`${formatDate(p.created_at)} · ${formatMoney(p.amount, lang)}`} right={t.pay[p.status]} tone={p.status === "approved" ? "text-ok" : p.status === "rejected" ? "text-danger" : "text-warn"} sub={p.reject_reason ?? undefined} />
          ))}
        </Section>
      </div>
    </div>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-dvh flex-col items-center justify-center p-8 text-center">{children}</div>;
}
function Section({ icon: I, title, children }: { icon: typeof History; title: string; children: React.ReactNode }) {
  return <div className="rounded-3xl border border-line bg-surface p-4"><p className="mb-2 flex items-center gap-2 font-bold"><I className="size-4 text-ok" /> {title}</p><div className="divide-y divide-line">{children}</div></div>;
}
function Row({ left, right, tone, sub }: { left: string; right: string; tone: string; sub?: string }) {
  return <div className="flex items-center justify-between py-2 text-sm"><div><p>{left}</p>{sub && <p className="text-xs text-danger">{sub}</p>}</div><span className={cn("font-semibold", tone)}>{right}</span></div>;
}
