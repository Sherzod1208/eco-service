"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Play, Square, CheckCircle2, PackageX, Camera, TriangleAlert, Wifi, WifiOff, LogOut, RefreshCw,
  ChevronDown, Trophy, Loader2, MapPin, X, Moon, Sun, Clock,
} from "lucide-react";
import { useTheme } from "next-themes";
import { createClient } from "@/lib/supabase/client";
import { errorMessage } from "@/lib/errors";
import { formatMoney, formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Logo } from "@/components/logo";
import { signOut } from "@/app/login/actions";
import { enqueue, listQueue, loadCache, preparePhoto, removeOp, saveCache, uuid, type QueuedOp } from "./offline";

export type WorkerTask = {
  id: string;
  status: "pending" | "done" | "not_placed" | "problem" | "blocked";
  problem: string | null;
  note: string | null;
  sort_key: string;
  completed_at: string | null;
  apartment: {
    id: string; code: string; number: string; floor: number; qr_token: string;
    building: { number: string; complex: { name: string; waste_point: string | null } };
    entrance: { number: number };
  };
};
export type BlockedApartment = {
  id: string; code: string; number: string; floor: number; building_number: string; entrance_number: number;
  complex_name: string; subscription_status: string; end_date: string | null; sort_key: string;
};

type Attendance = { check_in_at: string | null; check_out_at: string | null; status: string } | null;

const TXT = {
  uz: {
    plan: "Bugungi reja", done: "Bajarildi", left: "Qoldi", notPlaced: "Qo‘yilmagan", problems: "Muammoli", kpi: "Hisoblangan KPI",
    start: "Ishni boshlash", end: "Ishni yakunlash", started: "Smena boshlangan", ended: "Smena yakunlangan",
    collected: "Chiqindi olindi", notPlacedBtn: "Chiqindi qo‘yilmagan", photo: "Rasmga olish", report: "Muammo haqida xabar",
    qr: "QR-kodni tekshirish", serve: "Xizmat ko‘rsatish kerak", red: "Xizmat ko‘rsatib bo‘lmaydi", expired: "Abonement tugagan",
    pending_payment: "To‘lov tekshirilmoqda", paused: "To‘xtatilgan", floor: "qavat", entrance: "pod’yezd", apt: "xonadon",
    offline: "Oflayn rejim — amallar navbatga yoziladi", queued: "Navbatda", synced: "Sinxronlandi", qrOk: "QR-kod mos keldi ✓",
    qrBad: "QR-kod bu xonadonga tegishli emas!", needPhoto: "Avval rasm oling", needCheckin: "Avval “Ishni boshlash”ni bosing",
    reportTitle: "Smena hisoboti", reportPh: "Izoh (ixtiyoriy): qanday muammolar bo‘ldi?", send: "Yuborish", cancel: "Bekor qilish",
    problemTitle: "Muammo turi", estimate: "taxminiy, oy oxirida tasdiqlanadi", all: "Hammasi", todo: "Bajarilmagan",
    noTasks: "Bugun uchun vazifa yo‘q. Vazifalar har kuni ertalab 06:00 da chiqadi, ish soat 22:00 dan.", photoTaken: "Rasm olindi", back: "Qolib ketgan xonadonlarga qayting",
    wastePoint: "Chiqindixona", tonight: "Bugungi vazifa", from22: "soat 22:00 dan", apts: "ta xonadon", locating: "Joylashuv aniqlanmoqda…",
    needLocation: "Telefonda joylashuvni (GPS) yoqing va ruxsat bering", far: "Bino yonida emassiz",
    managerCheck: "menejer tekshiradi",
  },
  ru: {
    plan: "План на сегодня", done: "Выполнено", left: "Осталось", notPlaced: "Не выставлен", problems: "Проблемные", kpi: "Начисленный KPI",
    start: "Начать смену", end: "Завершить смену", started: "Смена начата", ended: "Смена завершена",
    collected: "Мусор забран", notPlacedBtn: "Мусор не выставлен", photo: "Сделать фото", report: "Сообщить о проблеме",
    qr: "Проверить QR-код", serve: "Нужно обслужить", red: "Обслуживание запрещено", expired: "Абонемент истёк",
    pending_payment: "Оплата проверяется", paused: "Приостановлен", floor: "этаж", entrance: "подъезд", apt: "кв.",
    offline: "Офлайн — действия сохраняются в очередь", queued: "В очереди", synced: "Синхронизировано", qrOk: "QR-код совпал ✓",
    qrBad: "QR-код не от этой квартиры!", needPhoto: "Сначала сделайте фото", needCheckin: "Сначала нажмите «Начать смену»",
    reportTitle: "Отчёт за смену", reportPh: "Комментарий (необязательно)", send: "Отправить", cancel: "Отмена",
    problemTitle: "Тип проблемы", estimate: "предварительно, утверждается в конце месяца", all: "Все", todo: "Невыполненные",
    noTasks: "На сегодня задач нет. Задачи появляются каждый день в 06:00, работа с 22:00.", photoTaken: "Фото сделано", back: "Вернитесь к пропущенным квартирам",
    wastePoint: "Мусорная площадка", tonight: "Задание на сегодня", from22: "с 22:00", apts: "квартир", locating: "Определяем местоположение…",
    needLocation: "Включите геолокацию (GPS) и разрешите доступ", far: "Вы не у дома",
    managerCheck: "проверит менеджер",
  },
};

const PROBLEMS = ["lift_broken", "entrance_closed", "bag_torn", "excess_waste", "hazardous_waste", "wrong_apartment", "other"] as const;
const PROBLEM_TXT: Record<string, { uz: string; ru: string }> = {
  lift_broken: { uz: "Lift ishlamayapti", ru: "Лифт не работает" },
  entrance_closed: { uz: "Pod’yezd yopiq", ru: "Подъезд закрыт" },
  bag_torn: { uz: "Paket yirtilgan / to‘kilgan", ru: "Пакет порван" },
  excess_waste: { uz: "Juda ko‘p chiqindi", ru: "Слишком много мусора" },
  hazardous_waste: { uz: "Xavfli chiqindi", ru: "Опасные отходы" },
  wrong_apartment: { uz: "Xonadon mos emas", ru: "Квартира не совпадает" },
  other: { uz: "Boshqa", ru: "Другое" },
};

type Draft = { qrToken?: string; photo?: { blob: Blob; sha: string; url: string } };

export function WorkerApp(props: {
  lang: "uz" | "ru"; employeeId: string; name: string; date: string;
  initialTasks: WorkerTask[]; blocked: BlockedApartment[]; attendance: Attendance;
  kpi: { apartments: number; rate: number };
}) {
  const { lang, employeeId } = props;
  const T = TXT[lang];
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { resolvedTheme, setTheme } = useTheme();

  const [tasks, setTasks] = useState<WorkerTask[]>(props.initialTasks);
  const [attendance, setAttendance] = useState<Attendance>(props.attendance);
  const [online, setOnline] = useState(true);
  const [queue, setQueue] = useState<QueuedOp[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [problemFor, setProblemFor] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [showReport, setShowReport] = useState(false);
  const [filter, setFilter] = useState<"todo" | "all">("todo");
  const fileRef = useRef<HTMLInputElement>(null);
  const photoTarget = useRef<string | null>(null);

  // server data is the source of truth (re-sync after router.refresh) and is cached for offline use
  const [serverData, setServerData] = useState(props.initialTasks);
  if (serverData !== props.initialTasks) {
    setServerData(props.initialTasks);
    setTasks(props.initialTasks);
    setAttendance(props.attendance);
  }
  useEffect(() => {
    saveCache({ date: props.date, tasks: props.initialTasks, attendance: props.attendance });
  }, [props.initialTasks, props.attendance, props.date]);

  const refreshQueue = useCallback(async () => setQueue(await listQueue()), []);

  const sync = useCallback(async () => {
    const ops = await listQueue();
    for (const op of ops) {
      try {
        await submitOp(supabase, employeeId, op);
        await removeOp(op.opId);
      } catch (e) {
        const code = (e as { message?: string }).message ?? "";
        // business rejections (e.g. subscription expired meanwhile) are dropped and reported
        if (!code.includes("Failed to fetch") && !code.includes("NetworkError")) {
          await removeOp(op.opId);
          toast.error(errorMessage(e, lang));
        } else break;
      }
    }
    await refreshQueue();
    if (ops.length) { toast.success(T.synced); router.refresh(); }
  }, [supabase, employeeId, lang, refreshQueue, router, T.synced]);

  useEffect(() => {
    const on = () => { setOnline(true); sync(); };
    const off = () => setOnline(false);
    // sync with the browser's network state (external system)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOnline(navigator.onLine);
    if (!navigator.onLine) {
      const c = loadCache<{ date: string; tasks: WorkerTask[]; attendance: Attendance }>();
      if (c && c.data.date === props.date) { setTasks(c.data.tasks); setAttendance(c.data.attendance); }
    }
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    refreshQueue();
    if (navigator.onLine) sync();
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, [sync, refreshQueue, props.date]);

  // realtime: tasks reassigned to / from me
  useEffect(() => {
    const ch = supabase.channel("worker-tasks-" + employeeId)
      .on("postgres_changes", { event: "*", schema: "public", table: "daily_tasks", filter: `employee_id=eq.${employeeId}` }, () => router.refresh())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [supabase, employeeId, router]);

  const stats = useMemo(() => {
    const s = { total: 0, done: 0, left: 0, notPlaced: 0, problem: 0 };
    for (const t of tasks) {
      if (t.status === "blocked") continue;
      s.total++;
      if (t.status === "done") s.done++;
      else if (t.status === "pending") s.left++;
      else if (t.status === "not_placed") s.notPlaced++;
      else if (t.status === "problem") s.problem++;
    }
    return s;
  }, [tasks]);

  const queuedIds = new Set(queue.map((q) => q.taskId));
  const checkedIn = !!attendance?.check_in_at;
  const checkedOut = !!attendance?.check_out_at;

  async function checkIn() {
    setBusy("checkin");
    const pos = await new Promise<GeolocationPosition | null>((r) =>
      navigator.geolocation ? navigator.geolocation.getCurrentPosition(r, () => r(null), { timeout: 5000 }) : r(null));
    const { data, error } = await supabase.rpc("worker_check_in", { p_lat: pos?.coords.latitude ?? null, p_lng: pos?.coords.longitude ?? null });
    setBusy(null);
    if (error) return toast.error(errorMessage(error, lang));
    setAttendance(data as Attendance);
    toast.success(T.started);
  }

  async function checkOut(report: string) {
    setBusy("checkout");
    const { error } = await supabase.rpc("worker_check_out", { p_report: report || null });
    setBusy(null);
    if (error) return toast.error(errorMessage(error, lang));
    setShowReport(false);
    toast.success(T.ended);
    router.refresh();
  }

  function onPhotoPicked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    const id = photoTarget.current;
    e.target.value = "";
    if (!file || !id) return;
    preparePhoto(file).then(({ blob, sha }) => {
      setDrafts((d) => ({ ...d, [id]: { ...d[id], photo: { blob, sha, url: URL.createObjectURL(blob) } } }));
      toast.success(T.photoTaken);
    });
  }

  async function act(task: WorkerTask, action: QueuedOp["action"], problem?: string, note?: string) {
    if (!checkedIn) return toast.error(T.needCheckin);
    const d = drafts[task.id] ?? {};
    if (action === "done" && !d.photo) { photoTarget.current = task.id; fileRef.current?.click(); return; }
    setBusy(task.id);
    // Proof of service = photo + where the phone is (no stickers on customers' doors).
    let pos: GeolocationPosition | null = null;
    if (action === "done") {
      const tid = toast.loading(T.locating);
      pos = await getPosition();
      toast.dismiss(tid);
      if (!pos) { setBusy(null); return toast.error(T.needLocation); }
    }
    const op: QueuedOp = {
      opId: uuid(), taskId: task.id, action, qrToken: d.qrToken, problem, note,
      clientTime: new Date().toISOString(), photo: d.photo?.blob, photoSha: d.photo?.sha,
      lat: pos?.coords.latitude, lng: pos?.coords.longitude, accuracy: pos?.coords.accuracy,
    };
    try {
      if (!navigator.onLine) {
        await enqueue(op);
        await refreshQueue();
        toast(T.queued);
      } else {
        const res = await submitOp(supabase, employeeId, op);
        if (res && res.ok === false) { toast.error(errorMessage(res.error, lang)); router.refresh(); return; }
        if (res?.ok && action === "done" && res.geo_verified === false && res.distance_m != null)
          toast.warning(`${T.far} (${res.distance_m} m) — ${T.managerCheck}`);
        else if (res?.suspicious) toast.warning(lang === "ru" ? "Фото отправлено на проверку менеджеру" : "Rasm menejer tekshiruviga yuborildi");
      }
      setTasks((ts) => ts.map((t) => (t.id === task.id ? { ...t, status: action, problem: problem ?? null, completed_at: new Date().toISOString() } : t)));
      setDrafts((x) => { const n = { ...x }; delete n[task.id]; return n; });
      setOpen(null);
      navigator.vibrate?.(40);
      toast.success(action === "done" ? T.collected + " ✓" : action === "not_placed" ? T.notPlacedBtn : T.report);
    } catch (e) {
      const msg = (e as { message?: string }).message ?? "";
      if (msg.includes("Failed to fetch") || msg.includes("NetworkError")) {
        await enqueue(op); await refreshQueue(); toast(T.queued);
      } else toast.error(errorMessage(e, lang));
    } finally {
      setBusy(null);
    }
  }

  const visible = tasks.filter((t) => t.status !== "blocked" && (filter === "all" || t.status !== "done"));
  // group: building → entrance → floor
  const groups = useMemo(() => {
    const m = new Map<string, { title: string; items: WorkerTask[] }>();
    for (const t of visible) {
      const a = t.apartment;
      const key = `${a.building.number}|${a.entrance.number}`;
      if (!m.has(key)) m.set(key, { title: `${a.building.complex.name} · ${a.building.number}-uy · ${a.entrance.number}-${T.entrance}`, items: [] });
      m.get(key)!.items.push(t);
    }
    return [...m.values()];
  }, [visible, T.entrance]);

  const kpiAmount = props.kpi.apartments * props.kpi.rate;
  const pct = stats.total ? Math.round(((stats.done + stats.notPlaced) / stats.total) * 100) : 0;
  const wastePoint = tasks[0]?.apartment.building.complex.waste_point;

  return (
    <div className="pb-28">
      <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onPhotoPicked} />

      {/* header */}
      <header className="relative overflow-hidden rounded-b-[2rem] bg-brand-800 px-5 pb-6 pt-[max(1rem,env(safe-area-inset-top))] text-white">
        <div className="absolute inset-0 bg-grid opacity-[0.07]" />
        <div className="absolute -right-16 -top-16 size-48 rounded-full bg-lime/20 blur-3xl" />
        <div className="relative flex items-center justify-between">
          <Logo light />
          <div className="flex items-center gap-1.5">
            <span className={cn("flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold", online ? "bg-ok/25 text-lime" : "bg-warn/30 text-warn")}>
              {online ? <Wifi className="size-3" /> : <WifiOff className="size-3" />}{online ? "Online" : "Offline"}
            </span>
            <button onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")} className="rounded-full bg-white/10 p-2" aria-label="Theme">
              {resolvedTheme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </button>
            <form action={signOut}><button className="rounded-full bg-white/10 p-2" aria-label="Logout"><LogOut className="size-4" /></button></form>
          </div>
        </div>
        <div className="relative mt-5 flex items-end justify-between">
          <div>
            <p className="text-sm text-white/60">{props.date}</p>
            <h1 className="text-2xl font-extrabold tracking-tight">{props.name}</h1>
          </div>
          <div className="text-right">
            <p className="text-4xl font-extrabold tabular-nums text-lime">{pct}%</p>
            <p className="text-[11px] text-white/60">{stats.done + stats.notPlaced}/{stats.total}</p>
          </div>
        </div>
        <div className="relative mt-3 h-2 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-lime transition-all" style={{ width: `${pct}%` }} />
        </div>

        <div className="relative mt-5 grid grid-cols-4 gap-2 text-center">
          {[
            { l: T.plan, v: stats.total, c: "text-white" },
            { l: T.done, v: stats.done, c: "text-[#7fb6f0]" },
            { l: T.left, v: stats.left, c: "text-lime" },
            { l: T.notPlaced, v: stats.notPlaced + stats.problem, c: "text-[#f0c35a]" },
          ].map((x) => (
            <div key={x.l} className="rounded-2xl bg-white/[0.07] px-1 py-2.5 ring-1 ring-white/10">
              <p className={cn("text-xl font-extrabold tabular-nums", x.c)}>{x.v}</p>
              <p className="text-[10px] font-semibold leading-tight text-white/60">{x.l}</p>
            </div>
          ))}
        </div>
      </header>

      <div className="space-y-3 px-4 pt-4">
        {!online && <div className="flex items-center gap-2 rounded-2xl bg-warn/15 p-3 text-sm font-semibold text-warn ring-1 ring-warn/30"><WifiOff className="size-4" /> {T.offline}</div>}
        {queue.length > 0 && (
          <button onClick={sync} className="flex w-full items-center justify-between rounded-2xl bg-info/10 p-3 text-sm font-semibold text-info ring-1 ring-info/30">
            <span>{T.queued}: {queue.length}</span><RefreshCw className="size-4" />
          </button>
        )}

        {/* shift */}
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-2xl border border-line bg-surface p-3">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold text-muted"><Trophy className="size-3.5 text-warn" /> {T.kpi}</p>
            <p className="mt-1 text-lg font-extrabold tabular-nums">{formatMoney(kpiAmount, lang)}</p>
            <p className="text-[10px] text-muted">{props.kpi.apartments} × {formatMoney(props.kpi.rate, lang)} · {T.estimate}</p>
          </div>
          {!checkedIn ? (
            <Button size="xl" variant="lime" className="h-full text-base" onClick={checkIn} disabled={busy === "checkin"}>
              {busy === "checkin" ? <Loader2 className="animate-spin" /> : <Play />} {T.start}
            </Button>
          ) : !checkedOut ? (
            <Button size="xl" variant="primary" className="h-full flex-col gap-0.5 text-base" onClick={() => setShowReport(true)}>
              <span className="flex items-center gap-2"><Square /> {T.end}</span>
              <span className="text-[10px] font-medium opacity-70">{T.started}: {formatTime(attendance!.check_in_at)}</span>
            </Button>
          ) : (
            <div className="grid place-items-center rounded-2xl bg-info/10 p-3 text-center text-sm font-bold text-info">{T.ended}<br />{formatTime(attendance!.check_out_at)}</div>
          )}
        </div>
        {stats.total > 0 && (
          <div className="flex items-center gap-3 rounded-2xl bg-brand-800 p-3 text-white">
            <Clock className="size-8 shrink-0 text-lime" />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold opacity-70">{T.tonight} · {props.date.split("-").reverse().join(".")}</p>
              <p className="text-base font-extrabold">{T.from22} · {stats.total} {T.apts}</p>
            </div>
          </div>
        )}
        {wastePoint && <p className="flex items-center gap-1.5 text-xs text-muted"><MapPin className="size-3.5" /> {T.wastePoint}: {wastePoint}</p>}
        {stats.left === 0 && stats.notPlaced > 0 && checkedIn && <p className="rounded-xl bg-warn/10 p-3 text-sm font-semibold text-warn">{T.back}</p>}

        <div className="flex gap-1 rounded-xl border border-line bg-surface p-1">
          {(["todo", "all"] as const).map((f) => (
            <button key={f} onClick={() => setFilter(f)} className={cn("flex-1 rounded-lg py-1.5 text-sm font-bold", filter === f ? "bg-brand-800 text-white dark:bg-lime dark:text-brand-900" : "text-muted")}>
              {f === "todo" ? T.todo : T.all}
            </button>
          ))}
        </div>

        {tasks.length === 0 && <p className="rounded-2xl border border-dashed border-line p-8 text-center text-sm text-muted">{T.noTasks}</p>}

        {groups.map((g) => (
          <section key={g.title}>
            <h2 className="mb-2 mt-4 px-1 text-xs font-bold uppercase tracking-wider text-muted">{g.title}</h2>
            <ul className="space-y-2">
              {g.items.map((t) => {
                const d = drafts[t.id] ?? {};
                const tone = queuedIds.has(t.id) ? "queued" : t.status === "done" ? "blue" : t.status === "pending" ? "green" : "yellow";
                const isOpen = open === t.id;
                return (
                  <li key={t.id} className={cn("overflow-hidden rounded-2xl border bg-surface transition",
                    tone === "green" && "border-ok/40", tone === "blue" && "border-info/40 opacity-80", tone === "yellow" && "border-warn/50", tone === "queued" && "border-info border-dashed")}>
                    <button className="flex w-full items-center gap-3 p-3 text-left" onClick={() => setOpen(isOpen ? null : t.id)}>
                      <span className={cn("grid size-12 shrink-0 place-items-center rounded-xl text-lg font-extrabold text-white",
                        tone === "green" && "bg-ok", tone === "blue" && "bg-info", tone === "yellow" && "bg-warn", tone === "queued" && "bg-info/60")}>
                        {t.apartment.number}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold">{t.apartment.number}-{T.apt} · {t.apartment.floor}-{T.floor}</span>
                        <span className={cn("block text-xs font-semibold",
                          tone === "green" && "text-ok", tone === "blue" && "text-info", tone === "yellow" && "text-warn", tone === "queued" && "text-info")}>
                          {tone === "queued" ? T.queued : t.status === "pending" ? T.serve : t.status === "done" ? `${T.done} · ${formatTime(t.completed_at)}`
                            : t.status === "not_placed" ? T.notPlacedBtn : PROBLEM_TXT[t.problem ?? "other"]?.[lang]}
                        </span>
                      </span>
                      <span className="text-[10px] text-muted">{t.apartment.code}</span>
                      {t.status !== "done" && <ChevronDown className={cn("size-4 text-muted transition", isOpen && "rotate-180")} />}
                    </button>
                    {isOpen && t.status !== "done" && (
                      <div className="space-y-2 border-t border-line bg-surface-2 p-3">
                        <div className="flex gap-2 text-[11px] font-semibold">
                          <span className={cn("flex items-center gap-1 rounded-full px-2 py-1", d.photo ? "bg-ok/15 text-ok" : "bg-muted/10 text-muted")}><Camera className="size-3" /> {d.photo ? "✓" : "—"}</span>
                          <span className="flex items-center gap-1 rounded-full bg-muted/10 px-2 py-1 text-muted"><MapPin className="size-3" /> GPS</span>
                          {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
                          {d.photo && <img src={d.photo.url} alt="" className="ml-auto size-10 rounded-lg object-cover" />}
                        </div>
                        <Button size="xl" variant="success" className="w-full" disabled={busy === t.id} onClick={() => act(t, "done")}>
                          {busy === t.id ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} {T.collected}
                        </Button>
                        <div className="grid grid-cols-2 gap-2">
                          <Button size="lg" variant="outline" className="col-span-2" onClick={() => { photoTarget.current = t.id; fileRef.current?.click(); }}><Camera /> {T.photo}</Button>
                          <Button size="lg" variant="warn" disabled={busy === t.id} onClick={() => act(t, "not_placed")}><PackageX /> {T.notPlacedBtn}</Button>
                          <Button size="lg" variant="danger" onClick={() => setProblemFor(t.id)}><TriangleAlert /> {T.report}</Button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}

        {props.blocked.length > 0 && (
          <section>
            <h2 className="mb-2 mt-6 px-1 text-xs font-bold uppercase tracking-wider text-danger">{T.red} · {props.blocked.length}</h2>
            <ul className="space-y-2">
              {props.blocked.map((a) => (
                <li key={a.id} className="flex items-center gap-3 rounded-2xl border border-danger/40 bg-surface p-3 opacity-90">
                  <span className="grid size-12 place-items-center rounded-xl bg-danger text-lg font-extrabold text-white">{a.number}</span>
                  <span className="flex-1">
                    <span className="block font-bold">{a.number}-{T.apt} · {a.building_number}-uy, {a.entrance_number}-{T.entrance}</span>
                    <span className="block text-xs font-semibold text-danger">{T[a.subscription_status as "expired" | "pending_payment" | "paused"] ?? a.subscription_status}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {problemFor && (
        <Sheet title={T.problemTitle} onClose={() => setProblemFor(null)}>
          <ProblemForm lang={lang} T={T} onSubmit={(p, note) => {
            const t = tasks.find((x) => x.id === problemFor)!;
            setProblemFor(null);
            act(t, "problem", p, note);
          }} onPhoto={() => { photoTarget.current = problemFor; fileRef.current?.click(); }} hasPhoto={!!drafts[problemFor]?.photo} />
        </Sheet>
      )}

      {showReport && (
        <Sheet title={T.reportTitle} onClose={() => setShowReport(false)}>
          <ReportForm T={T} stats={stats} busy={busy === "checkout"} onSubmit={checkOut} />
        </Sheet>
      )}
    </div>
  );
}

function getPosition(): Promise<GeolocationPosition | null> {
  return new Promise((r) => {
    if (!navigator.geolocation) return r(null);
    navigator.geolocation.getCurrentPosition(r, () => r(null), { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 });
  });
}

async function submitOp(supabase: ReturnType<typeof createClient>, employeeId: string, op: QueuedOp) {
  let path: string | null = null;
  if (op.photo) {
    path = `${employeeId}/${op.taskId}/${op.opId}.jpg`;
    const up = await supabase.storage.from("task-photos").upload(path, op.photo, { contentType: "image/jpeg", upsert: true });
    if (up.error && !up.error.message.includes("exists")) throw up.error;
  }
  const { data, error } = await supabase.rpc("complete_task_v2", {
    p_task_id: op.taskId, p_action: op.action, p_qr_token: op.qrToken ?? null,
    p_photo_path: path, p_photo_sha256: op.photoSha ?? null, p_photo_size: op.photo?.size ?? null,
    p_problem: op.problem ?? null, p_note: op.note ?? null, p_client_op_id: op.opId, p_client_time: op.clientTime,
    p_lat: op.lat ?? null, p_lng: op.lng ?? null, p_accuracy: op.accuracy ?? null,
  });
  if (error) throw error;
  return data as { ok: boolean; error?: string; suspicious?: boolean; geo_verified?: boolean; distance_m?: number | null };
}

function Sheet({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/50" onClick={onClose}>
      <div className="mx-auto w-full max-w-md animate-fade-up rounded-t-3xl bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-extrabold">{title}</h3>
          <button onClick={onClose} className="rounded-full p-1.5 hover:bg-surface-2" aria-label="Close"><X className="size-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function ProblemForm({ lang, T, onSubmit, onPhoto, hasPhoto }: { lang: "uz" | "ru"; T: typeof TXT.uz; onSubmit: (p: string, note: string) => void; onPhoto: () => void; hasPhoto: boolean }) {
  const [p, setP] = useState<string>("lift_broken");
  const [note, setNote] = useState("");
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        {PROBLEMS.map((k) => (
          <button key={k} onClick={() => setP(k)} className={cn("rounded-xl border p-3 text-left text-sm font-semibold", p === k ? "border-warn bg-warn/10 text-warn" : "border-line")}>{PROBLEM_TXT[k][lang]}</button>
        ))}
      </div>
      <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder={T.reportPh} />
      <Button variant="outline" className="w-full" onClick={onPhoto}><Camera /> {T.photo} {hasPhoto && "✓"}</Button>
      <Button size="lg" variant="danger" className="w-full" onClick={() => onSubmit(p, note)}>{T.send}</Button>
    </div>
  );
}

function ReportForm({ T, stats, busy, onSubmit }: { T: typeof TXT.uz; stats: { total: number; done: number; left: number; notPlaced: number; problem: number }; busy: boolean; onSubmit: (r: string) => void }) {
  const [r, setR] = useState("");
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-4 gap-2 text-center text-xs">
        {[[T.plan, stats.total], [T.done, stats.done], [T.left, stats.left], [T.notPlaced, stats.notPlaced + stats.problem]].map(([l, v]) => (
          <div key={String(l)} className="rounded-xl bg-surface-2 p-2"><p className="text-lg font-extrabold">{v}</p><p className="text-[10px] text-muted">{l}</p></div>
        ))}
      </div>
      <Textarea value={r} onChange={(e) => setR(e.target.value)} placeholder={T.reportPh} />
      <Button size="lg" className="w-full" disabled={busy} onClick={() => onSubmit(r)}>{busy && <Loader2 className="animate-spin" />} {T.end}</Button>
    </div>
  );
}
