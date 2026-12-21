"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Building2, Check, ChevronRight, ClipboardCopy, CreditCard, FileText, History, Home, Leaf, LifeBuoy, Loader2,
  MapPin, MessageSquareWarning, Moon, Phone, Plus, QrCode, Receipt, Search, Upload, User, X,
} from "lucide-react";
import { formatMoney, daysBetween } from "@/lib/format";
import { cn } from "@/lib/utils";
import { T, dayLabel, monthName, shortDate, type Lang, type Texts } from "./texts";

// ---------------------------------------------------------------------------
// Types
type Tariff = { id: string; name_uz: string; name_ru: string; type: string; price: number; duration_days: number; max_bags: number; max_weight_kg: number; rules_uz: string | null; rules_ru: string | null };
type Apt = { id: string; code: string; number: string; floor: number; entrance_number: number; building_number: string; complex_name: string; subscription_status: string | null; start_date: string | null; end_date: string | null; tariff_id: string | null };
type Task = { apartment_id: string; task_date: string; status: string; problem: string | null; completed_at: string | null; qr_verified: boolean; worker: string | null };
type Payment = { id: string; apartment_id: string; tariff_id: string; created_at: string; amount: number; method: string; status: string; reject_reason: string | null; has_receipt: boolean };
type Data = {
  registered: boolean; bot: string; today: string; shift: string; tariffs: Tariff[];
  requisites: Record<string, string>; company: Record<string, string>;
  customer?: { full_name: string; phone: string; language: Lang; accepted_terms: boolean };
  apartments?: Apt[]; tasks?: Task[]; payments?: Payment[];
};
type PayRequest = { id: string; amount: number; method: string; tariff_id: string };
type Screen =
  | { name: "welcome" }
  | { name: "address" }
  | { name: "tariff"; apartment: string }
  | { name: "pay"; request: PayRequest }
  | { name: "app" };
type Tab = "home" | "history" | "payments" | "profile";

type TgWebApp = {
  initData: string; colorScheme?: "light" | "dark"; version?: string;
  ready: () => void; expand: () => void; close: () => void;
  openTelegramLink: (u: string) => void; openLink: (u: string) => void;
  requestContact?: (cb: (ok: boolean, res?: { response?: string }) => void) => void;
  BackButton?: { show: () => void; hide: () => void; onClick: (f: () => void) => void; offClick: (f: () => void) => void };
  HapticFeedback?: { notificationOccurred: (t: "success" | "error" | "warning") => void; selectionChanged: () => void };
  setHeaderColor?: (c: string) => void; setBackgroundColor?: (c: string) => void;
  LocationManager?: {
    isInited: boolean; isLocationAvailable: boolean;
    init: (cb?: () => void) => void;
    getLocation: (cb: (d: { latitude: number; longitude: number } | null) => void) => void;
  };
};

/** Telegram LocationManager (Bot API 8.0+) yoki brauzer geolokatsiyasi. */
function getLocation(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    const lm = tg()?.LocationManager;
    const viaBrowser = () => {
      if (!navigator.geolocation) return reject(new Error("no_geo"));
      navigator.geolocation.getCurrentPosition(
        (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
        () => reject(new Error("denied")),
        { enableHighAccuracy: true, timeout: 15000 },
      );
    };
    if (!lm) return viaBrowser();
    const ask = () => {
      if (!lm.isLocationAvailable) return viaBrowser();
      lm.getLocation((d) => (d ? resolve({ lat: d.latitude, lng: d.longitude }) : reject(new Error("denied"))));
    };
    if (lm.isInited) ask(); else lm.init(ask);
  });
}
const tg = (): TgWebApp | undefined => (typeof window === "undefined" ? undefined : (window as unknown as { Telegram?: { WebApp?: TgWebApp } }).Telegram?.WebApp);

async function api<R = unknown>(path: string, init?: RequestInit & { json?: unknown }): Promise<R> {
  const res = await fetch(`/api/miniapp/${path}`, {
    ...init,
    headers: init?.json !== undefined ? { "content-type": "application/json" } : undefined,
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.message ?? "error"), { code: body.error, status: res.status });
  return body as R;
}

// ---------------------------------------------------------------------------
export function MiniApp() {
  const [data, setData] = useState<Data | null>(null);
  const [fatal, setFatal] = useState<"outside" | "error" | null>(null);
  const [screen, setScreen] = useState<Screen | null>(null);
  const [tab, setTab] = useState<Tab>("home");
  const [lang, setLang] = useState<Lang>("uz");
  const [toast, setToast] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const [sheet, setSheet] = useState<"complaint" | "lead" | null>(null);
  const t = T[lang];

  const notify = useCallback((text: string, tone: "ok" | "err" = "ok") => {
    setToast({ text, tone });
    tg()?.HapticFeedback?.notificationOccurred(tone === "ok" ? "success" : "error");
    window.setTimeout(() => setToast(null), 3500);
  }, []);

  const load = useCallback(async (opts: { route?: boolean } = {}) => {
    const d = await api<Data>("me");
    setData(d);
    if (d.customer?.language) setLang(d.customer.language);
    if (opts.route) setScreen(initialScreen(d));
    return d;
  }, []);

  // Telegram bootstrap + session
  useEffect(() => {
    const wa = tg();
    wa?.ready(); wa?.expand();
    wa?.setHeaderColor?.("#102C25"); wa?.setBackgroundColor?.(wa.colorScheme === "dark" ? "#07140f" : "#F3F6F4");
    if (wa?.colorScheme === "dark") document.documentElement.classList.add("dark");
    (async () => {
      try {
        await load({ route: true });
      } catch (e) {
        if ((e as { status?: number }).status !== 401) throw e;
        if (!wa?.initData) { setFatal("outside"); return; }
        await api("session", { method: "POST", json: { initData: wa.initData } });
        await load({ route: true });
      }
    })().catch(() => setFatal("error"));
  }, [load]);

  // Telegram back button follows the screen stack
  const goBack = useCallback(() => {
    setScreen((s) => {
      if (!s || !data) return s;
      if (s.name === "pay") return { name: "app" };
      if (s.name === "tariff") return data.apartments?.length && hasHistory(data) ? { name: "app" } : { name: "address" };
      if (s.name === "address" && data.apartments?.length) return { name: "app" };
      return s;
    });
  }, [data]);
  useEffect(() => {
    const bb = tg()?.BackButton;
    if (!bb) return;
    const canBack = screen && screen.name !== "app" && screen.name !== "welcome" && !(screen.name === "address" && !data?.apartments?.length);
    if (canBack) { bb.show(); bb.onClick(goBack); } else bb.hide();
    return () => bb.offClick(goBack);
  }, [screen, goBack, data]);

  if (fatal) return <Center><Logo /><p className="mt-4 text-sm text-muted">{fatal === "outside" ? t.outside : t.error}</p>
    {fatal === "error" && <Btn className="mt-6" onClick={() => location.reload()}>{t.retry}</Btn>}</Center>;
  if (!data || !screen) return <Center><Loader2 className="size-8 animate-spin text-ok" /></Center>;

  const apartments = data.apartments ?? [];
  return (
    <div className="mx-auto min-h-dvh max-w-md bg-bg text-ink">
      {screen.name === "welcome" && <Welcome t={t} lang={lang} setLang={setLang} bot={data.bot} onDone={() => load({ route: true })} notify={notify} />}
      {screen.name === "address" && <AddressPicker t={t} onLead={() => setSheet("lead")} notify={notify}
        onDone={async (apartment) => { await load(); setScreen({ name: "tariff", apartment }); }} />}
      {screen.name === "tariff" && <TariffPicker t={t} lang={lang} data={data} apartmentId={screen.apartment} notify={notify}
        onDone={(request) => setScreen({ name: "pay", request })} />}
      {screen.name === "pay" && <PayScreen t={t} lang={lang} data={data} request={screen.request} notify={notify}
        onDone={async () => { await load(); setTab("home"); setScreen({ name: "app" }); }} />}
      {screen.name === "app" && (
        <div className="pb-24">
          {tab === "home" && <HomeTab t={t} lang={lang} data={data} setScreen={setScreen} openComplaint={() => setSheet("complaint")} />}
          {tab === "history" && <HistoryTab t={t} lang={lang} data={data} />}
          {tab === "payments" && <PaymentsTab t={t} lang={lang} data={data} setScreen={setScreen} />}
          {tab === "profile" && <ProfileTab t={t} lang={lang} data={data} setScreen={setScreen}
            changeLang={async (l) => { setLang(l); await api("profile", { method: "POST", json: { language: l } }).catch(() => undefined); }} />}
          <TabBar t={t} tab={tab} setTab={(x) => { tg()?.HapticFeedback?.selectionChanged(); setTab(x); }} />
        </div>
      )}
      {sheet === "complaint" && apartments.length > 0 && <ComplaintSheet t={t} apartments={apartments} onClose={() => setSheet(null)} notify={notify} />}
      {sheet === "lead" && <LeadSheet t={t} onClose={() => setSheet(null)} notify={notify} />}
      {toast && <div className={cn("fixed inset-x-4 top-4 z-50 mx-auto max-w-sm rounded-2xl px-4 py-3 text-sm font-semibold text-white shadow-lg animate-fade-up", toast.tone === "ok" ? "bg-ok" : "bg-danger")}>{toast.text}</div>}
    </div>
  );
}

function hasHistory(d: Data) {
  return (d.payments ?? []).length > 0 || (d.apartments ?? []).some((a) => a.subscription_status && a.subscription_status !== "pending_payment");
}
function initialScreen(d: Data): Screen {
  if (!d.registered) return { name: "welcome" };
  const apts = d.apartments ?? [];
  if (!apts.length) return { name: "address" };
  if (!hasHistory(d)) return { name: "tariff", apartment: apts[0].id };
  return { name: "app" };
}

// ---------------------------------------------------------------------------
// 1. Welcome
function Welcome({ t, lang, setLang, bot, onDone, notify }: { t: Texts; lang: Lang; setLang: (l: Lang) => void; bot: string; onDone: () => Promise<unknown>; notify: (s: string, tone?: "ok" | "err") => void }) {
  const [busy, setBusy] = useState(false);
  const wa = tg();
  const canRequest = typeof wa?.requestContact === "function";

  const share = () => {
    if (!wa?.requestContact) return;
    setBusy(true);
    wa.requestContact(async (ok, res) => {
      if (!ok) { setBusy(false); return; }
      try {
        if (res?.response) await api("register", { method: "POST", json: { contact: res.response, lang } });
        // older clients: the bot registers the contact message; wait for it
        for (let i = 0; i < 8; i++) {
          const d = await api<Data>("me");
          if (d.registered) { await onDone(); return; }
          await new Promise((r) => setTimeout(r, 1200));
        }
        notify(t.error, "err");
      } catch (e) {
        notify((e as Error).message, "err");
      } finally {
        setBusy(false);
      }
    });
  };

  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-brand-800 px-6 pb-8 pt-7 text-white">
      <div className="pointer-events-none absolute -left-24 bottom-40 size-80 rounded-full bg-lime/20 blur-3xl" />
      <div className="pointer-events-none absolute -right-20 -top-20 size-64 rounded-full bg-ok/30 blur-3xl" />
      <div className="relative flex items-center justify-between">
        <Logo light />
        <LangSwitch lang={lang} setLang={setLang} dark />
      </div>
      <div className="relative mt-14 animate-fade-up">
        <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-lime ring-1 ring-white/15"><Moon className="size-3.5" /> {t.heroBadge}</span>
        <h1 className="mt-4 text-[34px] font-extrabold leading-[1.06] tracking-tight">{t.heroTitle}</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-white/70">{t.heroText}</p>
      </div>
      <div className="relative mt-8 grid gap-2.5">
        {t.feat.map((f) => <div key={f} className="rounded-2xl bg-white/[0.07] px-4 py-3 text-sm font-semibold ring-1 ring-white/10">{f}</div>)}
      </div>
      <div className="relative mt-auto pt-8">
        {canRequest ? (
          <Btn variant="lime" className="w-full" onClick={share} disabled={busy}>{busy ? <><Loader2 className="animate-spin" /> {t.shareWait}</> : t.sharePhone}</Btn>
        ) : (
          <Btn variant="lime" className="w-full" onClick={() => { if (bot) wa?.openTelegramLink(`https://t.me/${bot}?start=app`); wa?.close(); }}>{t.openBot}</Btn>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Address
type Complex = { id: string; name: string; address: string | null; district: string | null };
type Building = { id: string; number: string; floors: number };
function AddressPicker({ t, onDone, notify }: { t: Texts; onDone: (aptId: string) => Promise<void>; onLead?: () => void; notify: (s: string, tone?: "ok" | "err") => void }) {
  const [complexes, setComplexes] = useState<Complex[] | null>(null);
  const [q, setQ] = useState("");
  const [complex, setComplex] = useState<string | null>(null);
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [building, setBuilding] = useState<Building | null>(null);
  const [entrances, setEntrances] = useState<number[]>([]);
  const [entrance, setEntrance] = useState<number | null>(null);
  const [floor, setFloor] = useState("");
  const [number, setNumber] = useState("");
  const [busy, setBusy] = useState(false);
  // Ro'yxatda yo'q manzil (ariza)
  const [manual, setManual] = useState(false);
  const [mHouse, setMHouse] = useState("");
  const [mEntrance, setMEntrance] = useState("");
  const [loc, setLoc] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [leadSent, setLeadSent] = useState(false);
  const detailsRef = useRef<HTMLDivElement>(null);
  const manualRef = useRef<HTMLDivElement>(null);

  useEffect(() => { api<{ complexes: Complex[] }>("geo").then((r) => setComplexes(r.complexes)).catch(() => setComplexes([])); }, []);
  const pickComplex = (id: string) => {
    setManual(false);
    setComplex(id); setBuilding(null); setEntrance(null); setBuildings([]);
    api<{ buildings: Building[] }>(`geo?complex=${id}`).then((r) => {
      setBuildings(r.buildings);
      setTimeout(() => detailsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    }).catch(() => undefined);
  };
  const pickBuilding = (b: Building | null) => {
    setBuilding(b); setEntrance(null); setEntrances([]);
    if (b) api<{ entrances: number[] }>(`geo?building=${b.id}`).then((r) => setEntrances(r.entrances)).catch(() => undefined);
  };
  const openManual = () => {
    setManual(true); setComplex(null); setBuilding(null);
    setTimeout(() => manualRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  const list = useMemo(() => (complexes ?? []).filter((c) => !q || `${c.name} ${c.address ?? ""} ${c.district ?? ""}`.toLowerCase().includes(q.toLowerCase())), [complexes, q]);
  const noMatch = !!complexes && list.length === 0;
  const showManual = manual || noMatch;
  const floorNum = Number(floor);
  const aptOk = /^\d{1,5}[a-zA-Z]?$/.test(number.trim());
  const validComplex = !showManual && building && entrance && floorNum >= 1 && floorNum <= building.floors && aptOk;
  const validManual = showManual && (q.trim().length >= 3 || !!loc) && aptOk;

  const findMe = async () => {
    setLocating(true);
    try { const p = await getLocation(); setLoc(p); notify(t.locationOk); tg()?.HapticFeedback?.notificationOccurred("success"); }
    catch { notify(t.locationFail, "err"); } finally { setLocating(false); }
  };

  const submit = async () => {
    if (validComplex) {
      setBusy(true);
      try {
        const r = await api<{ apartment_id: string }>("apartment", { method: "POST", json: { building: building!.id, entrance, floor: floorNum, number: number.trim() } });
        await onDone(r.apartment_id);
      } catch (e) { notify((e as Error).message, "err"); } finally { setBusy(false); }
      return;
    }
    if (validManual) {
      setBusy(true);
      const parts = [
        q.trim(),
        mHouse.trim() && `${t.house}: ${mHouse.trim()}`,
        mEntrance.trim() && `${t.entrance}: ${mEntrance.trim()}`,
        floor.trim() && `${t.floor}: ${floor.trim()}`,
        `${t.apartment}: ${number.trim()}`,
      ].filter(Boolean).join(", ");
      try {
        await api("profile", { method: "POST", json: { leadAddress: parts, lat: loc?.lat, lng: loc?.lng } });
        setLeadSent(true);
        tg()?.HapticFeedback?.notificationOccurred("success");
      } catch (e) { notify((e as Error).message, "err"); } finally { setBusy(false); }
      return;
    }
    if (!showManual && !complex) openManual();
  };

  if (leadSent) {
    return (
      <Page>
        <div className="mt-10 rounded-3xl border border-line bg-surface p-6 text-center">
          <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-ok/15 text-ok"><Check className="size-7" /></div>
          <h1 className="mt-4 text-xl font-extrabold">{t.leadDoneTitle}</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">{t.leadDoneText}</p>
        </div>
        <Btn variant="outline" className="mt-4 w-full" onClick={() => { setLeadSent(false); setQ(""); setNumber(""); setFloor(""); setMHouse(""); setMEntrance(""); setLoc(null); }}>{t.otherAddress}</Btn>
      </Page>
    );
  }

  return (
    <Page>
      <Steps n={2} />
      <h1 className="text-[22px] font-extrabold">{t.whereLive}</h1>
      <p className="mb-4 mt-1 text-sm text-muted">{t.chooseComplex}</p>
      <label className="mb-3 flex h-12 items-center gap-2 rounded-2xl border border-line bg-surface px-4 text-sm focus-within:border-ok">
        <Search className="size-4 text-muted" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.search2} className="flex-1 bg-transparent outline-none placeholder:text-muted" />
      </label>
      <button onClick={findMe} disabled={locating} className={cn("mb-3 flex h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 text-sm font-extrabold transition", loc ? "border-ok bg-ok/10 text-ok" : "border-dashed border-line text-ink")}>
        {locating ? <><Loader2 className="size-4 animate-spin" /> {t.locating}</> : loc ? <><Check className="size-4" /> {t.locationOk}</> : t.myLocation}
      </button>
      {!complexes ? <Skeleton rows={3} /> : (
        <div className="space-y-2.5">
          {list.map((c) => (
            <Option key={c.id} selected={complex === c.id} onClick={() => pickComplex(c.id)} icon={<Building2 className="size-5 text-ok" />}
              title={c.name} sub={[c.district, c.address].filter(Boolean).join(" · ")} />
          ))}
          {!showManual && (
            <Option selected={false} onClick={openManual} icon={<MapPin className="size-5 text-info" />} title={t.notListed} sub="" />
          )}
        </div>
      )}
      {complex && !showManual && (
        <div ref={detailsRef} className="mt-4 scroll-mt-4 rounded-3xl border border-line bg-surface p-4">
          <FieldLabel>{t.building}</FieldLabel>
          <Chips items={buildings.map((b) => ({ key: b.id, label: b.number }))} value={building?.id ?? null} onChange={(id) => pickBuilding(buildings.find((b) => b.id === id) ?? null)} />
          {building && <>
            <FieldLabel className="mt-4">{t.entrance}</FieldLabel>
            <Chips items={entrances.map((e) => ({ key: String(e), label: String(e) }))} value={entrance ? String(entrance) : null} onChange={(v) => setEntrance(Number(v))} />
          </>}
          {entrance && (
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div><FieldLabel>{t.floor} <span className="font-semibold text-muted">1–{building!.floors}</span></FieldLabel>
                <NumInput value={floor} onChange={setFloor} /></div>
              <div><FieldLabel>{t.apartment}</FieldLabel><NumInput value={number} onChange={setNumber} alnum /></div>
            </div>
          )}
        </div>
      )}
      {showManual && complexes && (
        <div ref={manualRef} className="mt-4 scroll-mt-4 rounded-3xl border border-line bg-surface p-4">
          <p className="text-sm font-extrabold">{t.notListed}</p>
          <p className="mt-1 text-xs leading-relaxed text-muted">{t.notListedSub}</p>
          <FieldLabel className="mt-4">{t.addrLabel}</FieldLabel>
          <textarea value={q} onChange={(e) => setQ(e.target.value)} rows={2} maxLength={300} placeholder={t.leadAsk}
            className="w-full resize-none rounded-xl border-2 border-line bg-surface p-3 text-sm font-semibold outline-none focus:border-ok" />
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div><FieldLabel>{t.house}</FieldLabel><NumInput value={mHouse} onChange={setMHouse} alnum /></div>
            <div><FieldLabel>{t.entrance}</FieldLabel><NumInput value={mEntrance} onChange={setMEntrance} /></div>
            <div><FieldLabel>{t.floor}</FieldLabel><NumInput value={floor} onChange={setFloor} /></div>
            <div><FieldLabel>{t.apartment}</FieldLabel><NumInput value={number} onChange={setNumber} alnum /></div>
          </div>
        </div>
      )}
      <div className="sticky bottom-0 -mx-4 mt-4 border-t border-line bg-bg/95 px-4 pb-5 pt-3 backdrop-blur">
        <Btn className="w-full" disabled={busy || (showManual ? !validManual : !!complex && !validComplex)} onClick={submit}>
          {busy ? <Loader2 className="animate-spin" /> : showManual ? <>{t.sendRequest} <ChevronRight /></> : <>{t.next} <ChevronRight /></>}
        </Btn>
      </div>
    </Page>
  );
}

// ---------------------------------------------------------------------------
// 3. Tariff
function TariffPicker({ t, lang, data, apartmentId, onDone, notify }: { t: Texts; lang: Lang; data: Data; apartmentId: string; onDone: (r: PayRequest) => void; notify: (s: string, tone?: "ok" | "err") => void }) {
  const apt = data.apartments?.find((a) => a.id === apartmentId);
  const tariffs = data.tariffs;
  const popularId = tariffs.find((x) => x.type === "daily")?.id ?? tariffs[0]?.id;
  const [sel, setSel] = useState<string | undefined>(apt?.tariff_id ?? popularId);
  const [agree, setAgree] = useState(!!data.customer?.accepted_terms);
  const [showTerms, setShowTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const chosen = tariffs.find((x) => x.id === sel);

  const submit = async () => {
    if (!chosen || !agree) return;
    setBusy(true);
    try {
      const r = await api<{ request: PayRequest }>("pay", { method: "POST", json: { apartment: apartmentId, tariff: chosen.id, acceptTerms: agree } });
      onDone(r.request);
    } catch (e) { notify((e as Error).message, "err"); } finally { setBusy(false); }
  };

  return (
    <Page>
      <Steps n={3} />
      <h1 className="text-[22px] font-extrabold">{t.chooseTariff}</h1>
      {apt && <p className="mb-4 mt-1 text-sm text-muted">{t.aptShort(apt.complex_name, apt.building_number, apt.number)}</p>}
      <div className="space-y-3">
        {tariffs.map((x) => {
          const on = x.id === sel;
          return (
            <button key={x.id} onClick={() => setSel(x.id)} className={cn("relative block w-full rounded-3xl border-2 bg-surface p-4 text-left transition", on ? "border-ok bg-ok/[0.04] shadow-[0_0_0_4px_rgba(33,150,83,.12)]" : "border-line")}>
              {x.id === popularId && tariffs.length > 1 && <span className="absolute -top-3 right-4 rounded-full bg-lime px-2.5 py-1 text-[11px] font-extrabold text-brand-900">⭐ {t.popular}</span>}
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-extrabold">{lang === "ru" ? x.name_ru : x.name_uz}</span>
                <span className={cn("whitespace-nowrap font-extrabold", on ? "text-xl text-brand-800 dark:text-lime" : "text-lg")}>{formatMoney(x.price, lang)}</span>
              </div>
              <p className="mt-1 text-xs font-semibold text-muted">{t.tariffType[x.type] ?? x.type} · {t.perPeriod(x.duration_days)} · {t.bags(x.max_bags, Number(x.max_weight_kg))}</p>
              {on && <div className="mt-3 grid gap-1.5 text-[13px] font-semibold">{t.perks.map((p) => <span key={p} className="flex items-center gap-2"><Check className="size-4 text-ok" /> {p}</span>)}</div>}
            </button>
          );
        })}
      </div>
      {!data.customer?.accepted_terms && (
        <div className="mt-4 flex items-start gap-3 px-1 text-[13px] leading-snug">
          <button onClick={() => setAgree(!agree)} aria-pressed={agree} className={cn("grid size-6 shrink-0 place-items-center rounded-lg border-2 transition", agree ? "border-ok bg-ok text-white" : "border-line bg-surface")}>{agree && <Check className="size-4" />}</button>
          <span>{t.terms} · <button className="font-bold text-info" onClick={() => setShowTerms(true)}>{t.termsTitle}</button></span>
        </div>
      )}
      <div className="sticky bottom-0 -mx-4 mt-4 border-t border-line bg-bg/95 px-4 pb-5 pt-3 backdrop-blur">
        <Btn variant="lime" className="w-full" disabled={!chosen || !agree || busy} onClick={submit}>
          {busy ? <Loader2 className="animate-spin" /> : <>{t.toPay}{chosen ? ` · ${formatMoney(chosen.price, lang)}` : ""}</>}
        </Btn>
      </div>
      {showTerms && chosen && (
        <Sheet title={t.termsTitle} onClose={() => setShowTerms(false)}>
          <p className="whitespace-pre-line text-sm leading-relaxed">{(lang === "ru" ? chosen.rules_ru : chosen.rules_uz) || `${t.tariffType[chosen.type] ?? ""}\n${t.bags(chosen.max_bags, Number(chosen.max_weight_kg))}`}</p>
          <Btn className="mt-5 w-full" onClick={() => { setAgree(true); setShowTerms(false); }}>{t.terms.split(" ").slice(-1)[0]} ✓</Btn>
        </Sheet>
      )}
    </Page>
  );
}

// ---------------------------------------------------------------------------
// 4. Payment + receipt
function PayScreen({ t, lang, data, request, onDone, notify }: { t: Texts; lang: Lang; data: Data; request: PayRequest; onDone: () => Promise<void>; notify: (s: string, tone?: "ok" | "err") => void }) {
  const r = data.requisites;
  const tariff = data.tariffs.find((x) => x.id === request.tariff_id);
  const options = [
    r.payme_card || r.payme_link ? { key: "payme", label: "Payme", number: r.payme_card, link: r.payme_link } : null,
    r.click_card || r.click_link ? { key: "click", label: "Click", number: r.click_card, link: r.click_link } : null,
    r.account ? { key: "bank", label: t.method.bank_transfer, number: r.account, link: "" } : null,
  ].filter(Boolean) as { key: string; label: string; number: string; link: string }[];
  const [opt, setOpt] = useState(options[0]?.key);
  const cur = options.find((o) => o.key === opt);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const copy = async (text: string) => {
    await navigator.clipboard?.writeText(text).catch(() => undefined);
    notify(t.copied);
  };
  const submit = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("request", request.id);
      fd.set("file", file);
      const res = await api<{ duplicate: boolean }>("receipt", { method: "POST", body: fd });
      notify(res.duplicate ? t.receiptDup : t.receiptOk, res.duplicate ? "err" : "ok");
      await onDone();
    } catch (e) { notify((e as Error).message, "err"); } finally { setBusy(false); }
  };

  return (
    <Page>
      <Steps n={4} />
      <div className="relative overflow-hidden rounded-3xl bg-brand-800 p-5 text-white">
        <div className="pointer-events-none absolute -right-8 -top-8 size-32 rounded-full bg-lime/25 blur-2xl" />
        <p className="text-[13px] text-white/65">{t.amount}</p>
        <p className="mt-0.5 text-[32px] font-extrabold leading-tight">{formatMoney(request.amount, lang).replace(/ (so‘m|сум)$/, "")} <span className="text-base text-lime">{lang === "ru" ? "сум" : "so‘m"}</span></p>
        {tariff && <p className="mt-1 text-[13px] text-white/65">{lang === "ru" ? tariff.name_ru : tariff.name_uz} · {t.perPeriod(tariff.duration_days)}</p>}
        <button onClick={() => copy(String(request.amount))} className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-lime"><ClipboardCopy className="size-3.5" /> {t.copy}</button>
      </div>

      <p className="mb-2 ml-1 mt-5 font-extrabold">{t.step1}</p>
      {options.length === 0 ? (
        <div className="rounded-3xl border border-warn/40 bg-warn/10 p-4 text-sm font-semibold text-warn">{t.noRequisites}</div>
      ) : (
        <div className="rounded-3xl border border-line bg-surface p-4">
          {options.length > 1 && (
            <div className="mb-3 grid gap-1 rounded-2xl bg-surface-2 p-1" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
              {options.map((o) => <button key={o.key} onClick={() => setOpt(o.key)} className={cn("rounded-xl py-2 text-sm font-extrabold transition", opt === o.key ? "bg-surface shadow-sm" : "text-muted")}>{o.label}</button>)}
            </div>
          )}
          {cur?.number && (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-muted">{cur.key === "bank" ? t.account : t.card}</p>
                <p className="mt-0.5 break-all text-lg font-extrabold tracking-wide">{cur.number}</p>
                {r.recipient && <p className="text-xs text-muted">{r.recipient}{cur.key === "bank" && r.bank ? ` · ${r.bank}${r.mfo ? `, MFO ${r.mfo}` : ""}` : ""}</p>}
              </div>
              <button onClick={() => copy(cur.number)} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-info/10 px-3 py-1.5 text-xs font-extrabold text-info"><ClipboardCopy className="size-3.5" /> {t.copy}</button>
            </div>
          )}
          {cur?.link?.startsWith("https://") && <Btn variant="outline" className="mt-3 h-11 w-full text-sm" onClick={() => tg()?.openLink(cur.link)}>{t.openPayApp}</Btn>}
          {(lang === "ru" ? r.note_ru : r.note_uz) && <p className="mt-3 text-xs text-muted">{lang === "ru" ? r.note_ru : r.note_uz}</p>}
        </div>
      )}

      <p className="mb-2 ml-1 mt-5 font-extrabold">{t.step2}</p>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      <button onClick={() => inputRef.current?.click()} className={cn("w-full rounded-3xl border-2 border-dashed p-5 text-center transition", file ? "border-ok bg-ok/[0.06]" : "border-ok/30 bg-ok/[0.03]")}>
        <div className="mx-auto grid size-13 place-items-center rounded-2xl bg-ok/15 text-ok">{file ? <FileText className="size-6" /> : <Receipt className="size-6" />}</div>
        <p className="mt-2.5 truncate font-extrabold">{file ? file.name : t.upload}</p>
        <p className="mt-0.5 text-xs text-muted">{file ? `${(file.size / 1024 / 1024).toFixed(1)} MB · ${t.change}` : t.uploadHint}</p>
      </button>
      <div className="sticky bottom-0 -mx-4 mt-4 border-t border-line bg-bg/95 px-4 pb-5 pt-3 backdrop-blur">
        <Btn className="w-full" disabled={!file || busy} onClick={submit}>{busy ? <><Loader2 className="animate-spin" /> {t.sending}</> : <><Upload /> {t.sendReceipt}</>}</Btn>
        <p className="mt-3 text-center text-xs text-muted">{t.reviewHint}</p>
      </div>
    </Page>
  );
}

// ---------------------------------------------------------------------------
// 5. Home
function HomeTab({ t, lang, data, setScreen, openComplaint }: { t: Texts; lang: Lang; data: Data; setScreen: (s: Screen) => void; openComplaint: () => void }) {
  const apts = data.apartments ?? [];
  const firstName = (data.customer?.full_name ?? "").split(" ")[0];
  const pending = (data.payments ?? []).find((p) => p.status === "pending");
  const last = (data.tasks ?? []).find((x) => x.status !== "pending" && x.task_date < data.shift || (x.task_date === data.shift && x.status === "done"));
  const support = data.company.support_telegram || data.company.support_phone;

  return (
    <>
      <header className="relative overflow-hidden rounded-b-[2rem] bg-brand-800 px-5 pb-7 pt-5 text-white">
        <div className="pointer-events-none absolute -right-16 -top-16 size-52 rounded-full bg-lime/20 blur-3xl" />
        <Logo light />
        <p className="relative mt-5 text-[13px] text-white/65">{t.hello}</p>
        <p className="relative text-2xl font-extrabold">{firstName} 👋</p>
      </header>
      <div className="-mt-3 space-y-3 px-4">
        {pending && (
          <Card className={cn("flex items-center gap-3", !pending.has_receipt && "border-warn/50")}>
            <div className={cn("grid size-10 shrink-0 place-items-center rounded-xl", pending.has_receipt ? "bg-info/12 text-info" : "bg-warn/15 text-warn")}><Receipt className="size-5" /></div>
            <div className="min-w-0 flex-1">
              <p className="font-extrabold">{pending.has_receipt ? t.pendingPay : t.needReceipt}</p>
              <p className="text-xs font-semibold text-muted">{formatMoney(pending.amount, lang)} · {pending.has_receipt ? t.pendingPayHint : t.needReceiptHint}</p>
            </div>
            {!pending.has_receipt && <Btn className="h-9 px-3 text-xs" onClick={() => setScreen({ name: "pay", request: { id: pending.id, amount: pending.amount, method: pending.method, tariff_id: pending.tariff_id } })}>{t.uploadNow}</Btn>}
          </Card>
        )}
        {apts.map((a) => <AptCard key={a.id} t={t} lang={lang} data={data} a={a} />)}
        <div className="grid grid-cols-3 gap-2.5">
          <Action icon={<CreditCard className="size-5" />} tone="bg-lime/30 text-brand-800 dark:text-lime" label={t.extend} onClick={() => apts[0] && setScreen({ name: "tariff", apartment: apts[0].id })} />
          <Action icon={<LifeBuoy className="size-5" />} tone="bg-info/12 text-info" label={t.help} onClick={() => openSupport(data)} disabled={!support && !data.bot} />
          <Action icon={<MessageSquareWarning className="size-5" />} tone="bg-danger/12 text-danger" label={t.complaint} onClick={openComplaint} />
        </div>
        {last && (
          <Card>
            <div className="flex items-center justify-between gap-2">
              <p className="font-extrabold">{t.lastService}</p>
              <span className={cn("rounded-full px-2.5 py-1 text-xs font-extrabold", last.status === "done" ? "bg-ok/12 text-ok" : "bg-warn/15 text-warn")}>
                {last.status === "done" ? "✓ " : ""}{t.task[last.status] ?? last.status}{last.completed_at ? ` · ${new Date(last.completed_at).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tashkent" })}` : ""}
              </span>
            </div>
            <p className="mt-2 text-sm text-muted">{dayLabel(last.task_date, lang)}</p>
            {last.worker && <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"><span className="flex items-center gap-1.5"><User className="size-4 text-muted" /> {t.worker}: <b>{shortName(last.worker)}</b></span>
              {last.qr_verified && <span className="flex items-center gap-1 text-ok"><QrCode className="size-4" /> {t.qrOk}</span>}</p>}
          </Card>
        )}
      </div>
    </>
  );
}

function AptCard({ t, lang, data, a }: { t: Texts; lang: Lang; data: Data; a: Apt }) {
  const active = a.subscription_status === "active";
  const tariff = data.tariffs.find((x) => x.id === a.tariff_id);
  const total = tariff?.duration_days ?? 30;
  const left = active && a.end_date ? Math.max(0, daysBetween(data.today, a.end_date) + 1) : null;
  const pct = left !== null ? Math.min(100, (left / total) * 100) : 0;
  const today = data.tasks?.find((x) => x.apartment_id === a.id && x.task_date === data.shift);
  const color = !active ? "#DC4545" : left !== null && left <= 3 ? "#D99A16" : "#219653";
  return (
    <>
      <Card className="flex items-center gap-4">
        <div className="relative size-24 shrink-0">
          <svg viewBox="0 0 36 36" className="size-24 -rotate-90">
            <circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--grid, #E8EEEA)" strokeWidth="3.5" />
            <circle cx="18" cy="18" r="15.5" fill="none" stroke={color} strokeWidth="3.5" strokeLinecap="round" strokeDasharray={`${(pct / 100) * 97.4} 97.4`} className="transition-all duration-700" />
          </svg>
          <div className="absolute inset-0 grid place-items-center text-center">
            <div><p className="text-[26px] font-extrabold leading-none">{left ?? "—"}</p><p className="text-[10px] font-bold text-muted">{t.daysLeft}</p></div>
          </div>
        </div>
        <div className="min-w-0">
          <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-extrabold",
            active ? "bg-ok/12 text-ok" : a.subscription_status === "pending_payment" ? "bg-warn/15 text-warn" : "bg-danger/12 text-danger")}>
            ● {a.subscription_status ? t.status[a.subscription_status] ?? a.subscription_status : t.noSub}
          </span>
          {tariff && <p className="mt-2 font-extrabold">{lang === "ru" ? tariff.name_ru : tariff.name_uz}</p>}
          {a.start_date && a.end_date && <p className="text-xs font-semibold text-muted">{shortDate(a.start_date, lang)} — {shortDate(a.end_date, lang)}</p>}
          <p className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-muted"><MapPin className="size-3.5 shrink-0" /> <span className="truncate">{t.aptShort(a.complex_name, a.building_number, a.number)}</span></p>
        </div>
      </Card>
      {active && (
        <Card className="flex items-center gap-3 bg-gradient-to-br from-ok/[0.07] to-transparent">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-800 text-lime"><Moon className="size-5" /></div>
          <div className="min-w-0 flex-1">
            <p className="font-extrabold">{t.tonight}</p>
            <p className="text-xs font-semibold text-muted">{today?.status === "done" ? dayLabel(today.task_date, lang) : t.tonightHint}</p>
          </div>
          <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-xs font-extrabold",
            !today ? "bg-surface-2 text-muted" : today.status === "done" ? "bg-ok/12 text-ok" : today.status === "pending" ? "bg-warn/15 text-warn" : "bg-danger/12 text-danger")}>
            {today ? t.task[today.status] ?? today.status : t.noTaskToday}
          </span>
        </Card>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// 6. History / payments / profile
function HistoryTab({ t, lang, data }: { t: Texts; lang: Lang; data: Data }) {
  const tasks = (data.tasks ?? []).filter((x) => x.task_date <= data.shift);
  const done = tasks.filter((x) => x.status === "done").length;
  const missed = tasks.filter((x) => x.status === "not_placed").length;
  const counted = tasks.filter((x) => x.status !== "pending" && x.status !== "not_placed").length;
  const quality = counted ? Math.round((done / counted) * 100) : 100;
  const byMonth = tasks.reduce<Record<string, Task[]>>((acc, x) => { (acc[x.task_date.slice(0, 7)] ??= []).push(x); return acc; }, {});
  return (
    <Page title={t.tabs.history}>
      <div className="mb-3 grid grid-cols-3 gap-2">
        <Stat value={done} label={t.done} tone="text-ok" />
        <Stat value={missed} label={t.missed} tone="text-warn" />
        <Stat value={`${quality}%`} label={t.quality} tone="text-info" />
      </div>
      {tasks.length === 0 ? <Empty icon={<History className="size-6" />} text={t.noHistory} /> : Object.entries(byMonth).map(([m, list]) => (
        <Card key={m} className="mb-3">
          <p className="mb-1 font-extrabold">{monthName(m + "-01", lang)}</p>
          <div className="relative pl-6 before:absolute before:bottom-2 before:left-[7px] before:top-2 before:w-0.5 before:bg-line">
            {list.map((x, i) => (
              <div key={i} className="relative flex items-center justify-between gap-2 py-2">
                <span className={cn("absolute -left-[22px] top-1/2 size-3 -translate-y-1/2 rounded-full ring-[3px] ring-surface", x.status === "done" ? "bg-ok" : x.status === "pending" ? "bg-muted" : "bg-warn")} />
                <div className="min-w-0">
                  <p className="text-sm font-bold">{dayLabel(x.task_date, lang)}</p>
                  <p className="truncate text-xs text-muted">{[x.completed_at && new Date(x.completed_at).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tashkent" }), x.worker && shortName(x.worker), x.qr_verified && "QR ✓"].filter(Boolean).join(" · ") || "—"}</p>
                </div>
                <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-[11px] font-extrabold", x.status === "done" ? "bg-ok/12 text-ok" : x.status === "pending" ? "bg-surface-2 text-muted" : "bg-warn/15 text-warn")}>{t.task[x.status] ?? x.status}</span>
              </div>
            ))}
          </div>
        </Card>
      ))}
    </Page>
  );
}

function PaymentsTab({ t, lang, data, setScreen }: { t: Texts; lang: Lang; data: Data; setScreen: (s: Screen) => void }) {
  const list = data.payments ?? [];
  const apt = data.apartments?.[0];
  return (
    <Page title={t.tabs.payments} action={apt && <Btn variant="lime" className="h-9 px-3 text-xs" onClick={() => setScreen({ name: "tariff", apartment: apt.id })}><Plus /> {t.newPayment}</Btn>}>
      {list.length === 0 ? <Empty icon={<CreditCard className="size-6" />} text={t.noPayments} /> : (
        <div className="space-y-2.5">
          {list.map((p) => (
            <Card key={p.id} className="py-3.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-extrabold">{formatMoney(p.amount, lang)}</p>
                  <p className="text-xs font-semibold text-muted">{shortDate(p.created_at, lang)} · {t.method[p.method] ?? p.method}</p>
                </div>
                <span className={cn("rounded-full px-2.5 py-1 text-xs font-extrabold", p.status === "approved" ? "bg-ok/12 text-ok" : p.status === "rejected" ? "bg-danger/12 text-danger" : "bg-warn/15 text-warn")}>{t.pay[p.status] ?? p.status}</span>
              </div>
              {p.reject_reason && <p className="mt-2 rounded-xl bg-danger/10 px-3 py-2 text-xs font-semibold text-danger">{p.reject_reason}</p>}
              {p.status === "pending" && !p.has_receipt && (
                <Btn variant="outline" className="mt-3 h-10 w-full text-sm" onClick={() => setScreen({ name: "pay", request: { id: p.id, amount: p.amount, method: p.method, tariff_id: p.tariff_id } })}><Upload /> {t.uploadNow}</Btn>
              )}
            </Card>
          ))}
        </div>
      )}
    </Page>
  );
}

function ProfileTab({ t, lang, data, setScreen, changeLang }: { t: Texts; lang: Lang; data: Data; setScreen: (s: Screen) => void; changeLang: (l: Lang) => void }) {
  const c = data.customer!;
  return (
    <Page title={t.tabs.profile}>
      <Card className="flex items-center gap-4">
        <div className="grid size-14 place-items-center rounded-2xl bg-brand-800 text-xl font-extrabold text-lime">{c.full_name.slice(0, 1).toUpperCase()}</div>
        <div><p className="text-lg font-extrabold">{c.full_name}</p><p className="flex items-center gap-1.5 text-sm text-muted"><Phone className="size-3.5" /> {c.phone}</p></div>
      </Card>
      <p className="mb-2 ml-1 mt-5 font-extrabold">{t.addresses}</p>
      <div className="space-y-2.5">
        {(data.apartments ?? []).map((a) => (
          <Card key={a.id} className="flex items-center gap-3 py-3.5">
            <div className="grid size-10 place-items-center rounded-xl bg-ok/12 text-ok"><Home className="size-5" /></div>
            <div className="min-w-0"><p className="truncate font-bold">{t.aptShort(a.complex_name, a.building_number, a.number)}</p>
              <p className="text-xs text-muted">{t.entrance} {a.entrance_number} · {t.floor} {a.floor} · ID {a.code}</p></div>
          </Card>
        ))}
        <button onClick={() => setScreen({ name: "address" })} className="flex w-full items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-line py-3.5 text-sm font-extrabold text-muted"><Plus className="size-4" /> {t.addAddress}</button>
      </div>
      <p className="mb-2 ml-1 mt-5 font-extrabold">{t.language}</p>
      <LangSwitch lang={lang} setLang={changeLang} wide />
      {(data.company.support_phone || data.company.support_telegram) && <>
        <p className="mb-2 ml-1 mt-5 font-extrabold">{t.support}</p>
        <Card className="space-y-2 text-sm font-semibold">
          {data.company.support_phone && <a href={`tel:${data.company.support_phone}`} className="flex items-center gap-2"><Phone className="size-4 text-ok" /> {data.company.support_phone}</a>}
          {data.company.support_telegram && <button onClick={() => openSupport(data)} className="flex items-center gap-2"><LifeBuoy className="size-4 text-info" /> {data.company.support_telegram}</button>}
        </Card>
      </>}
    </Page>
  );
}

// ---------------------------------------------------------------------------
// Sheets
function ComplaintSheet({ t, apartments, onClose, notify }: { t: Texts; apartments: Apt[]; onClose: () => void; notify: (s: string, tone?: "ok" | "err") => void }) {
  const [cat, setCat] = useState("missed_pickup");
  const [body, setBody] = useState("");
  const [apt, setApt] = useState(apartments[0].id);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try { await api("complaint", { method: "POST", json: { apartment: apt, category: cat, body } }); notify(t.complaintOk); onClose(); }
    catch (e) { notify((e as Error).message, "err"); } finally { setBusy(false); }
  };
  return (
    <Sheet title={t.complaintTitle} onClose={onClose}>
      {apartments.length > 1 && <Chips items={apartments.map((a) => ({ key: a.id, label: `${a.building_number}/${a.number}` }))} value={apt} onChange={setApt} />}
      <div className="mt-1 flex flex-wrap gap-2">
        {Object.entries(t.cat).map(([k, v]) => <button key={k} onClick={() => setCat(k)} className={cn("rounded-full border px-3 py-1.5 text-xs font-extrabold", cat === k ? "border-brand-800 bg-brand-800 text-lime" : "border-line bg-surface")}>{v}</button>)}
      </div>
      <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} maxLength={2000} placeholder={t.complaintAsk} className="mt-3 w-full resize-none rounded-2xl border border-line bg-surface p-3 text-sm outline-none focus:border-ok" />
      <Btn className="mt-3 w-full" disabled={body.trim().length < 3 || busy} onClick={submit}>{busy ? <Loader2 className="animate-spin" /> : t.send}</Btn>
    </Sheet>
  );
}

function LeadSheet({ t, onClose, notify }: { t: Texts; onClose: () => void; notify: (s: string, tone?: "ok" | "err") => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try { await api("profile", { method: "POST", json: { leadAddress: text } }); notify(t.leadOk); onClose(); }
    catch (e) { notify((e as Error).message, "err"); } finally { setBusy(false); }
  };
  return (
    <Sheet title={t.leaveRequest} onClose={onClose}>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={500} placeholder={t.leadAsk} className="w-full resize-none rounded-2xl border border-line bg-surface p-3 text-sm outline-none focus:border-ok" />
      <Btn className="mt-3 w-full" disabled={text.trim().length < 3 || busy} onClick={submit}>{busy ? <Loader2 className="animate-spin" /> : t.send}</Btn>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Small UI pieces
function openSupport(data: Data) {
  const wa = tg();
  const tgHandle = (data.company.support_telegram ?? "").replace(/^@/, "").replace(/^https:\/\/t\.me\//, "");
  if (tgHandle && /^[A-Za-z0-9_]{4,}$/.test(tgHandle)) wa?.openTelegramLink(`https://t.me/${tgHandle}`);
  else if (data.company.support_phone) location.href = `tel:${data.company.support_phone}`;
  else if (data.bot) wa?.openTelegramLink(`https://t.me/${data.bot}`);
}
const shortName = (n: string) => { const [a, b] = n.split(" "); return b ? `${a} ${b[0]}.` : a; };

function Logo({ light }: { light?: boolean }) {
  return (
    <div className="relative flex items-center gap-2.5">
      <div className={cn("grid size-9 place-items-center rounded-xl", light ? "bg-lime text-brand-800" : "bg-brand-800 text-lime")}><Leaf className="size-5" /></div>
      <div className="leading-none">
        <div className={cn("text-[15px] font-extrabold tracking-tight", light ? "text-white" : "text-ink")}>ECO SERVICE</div>
        <div className={cn("mt-0.5 text-[9px] font-bold uppercase tracking-[0.14em]", light ? "text-lime/80" : "text-muted")}>Waste pickup</div>
      </div>
    </div>
  );
}
function LangSwitch({ lang, setLang, dark, wide }: { lang: Lang; setLang: (l: Lang) => void; dark?: boolean; wide?: boolean }) {
  return (
    <div className={cn("grid grid-cols-2 gap-1 rounded-2xl p-1 text-xs font-extrabold", dark ? "bg-white/10" : "border border-line bg-surface", wide && "text-sm")}>
      {(["uz", "ru"] as const).map((l) => (
        <button key={l} onClick={() => setLang(l)} className={cn("rounded-xl px-3 py-1.5 transition", wide && "py-2.5",
          lang === l ? (dark ? "bg-lime text-brand-900" : "bg-brand-800 text-lime") : dark ? "text-white/70" : "text-muted")}>{l === "uz" ? "O‘zbekcha" : "Русский"}</button>
      ))}
    </div>
  );
}
function Btn({ variant = "dark", className, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "dark" | "lime" | "outline" }) {
  return <button {...p} className={cn("inline-flex h-14 items-center justify-center gap-2 rounded-2xl px-5 text-[15px] font-extrabold transition active:scale-[0.98] disabled:opacity-45 [&_svg]:size-4",
    variant === "dark" && "bg-brand-800 text-white dark:bg-lime dark:text-brand-900", variant === "lime" && "bg-lime text-brand-900", variant === "outline" && "border border-line bg-surface text-ink", className)} />;
}
function Page({ title, action, children }: { title?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return <div className="px-4 pb-6 pt-5">{title && <div className="mb-4 flex items-center justify-between"><h1 className="text-2xl font-extrabold">{title}</h1>{action}</div>}{children}</div>;
}
function Card({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("rounded-3xl border border-line bg-surface p-4", className)}>{children}</div>;
}
function Center({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-dvh flex-col items-center justify-center p-8 text-center">{children}</div>;
}
function Steps({ n }: { n: number }) {
  return <div className="mb-4 flex gap-1.5">{[1, 2, 3, 4].map((i) => <b key={i} className={cn("h-1.5 flex-1 rounded-full", i <= n ? "bg-ok" : "bg-line")} />)}</div>;
}
function Option({ selected, onClick, icon, title, sub }: { selected: boolean; onClick: () => void; icon: React.ReactNode; title: string; sub?: string }) {
  return (
    <button onClick={onClick} className={cn("flex w-full items-center gap-3 rounded-2xl border-2 bg-surface p-3.5 text-left transition", selected ? "border-ok bg-ok/[0.05] shadow-[0_0_0_4px_rgba(33,150,83,.10)]" : "border-line")}>
      <div className={cn("grid size-10 shrink-0 place-items-center rounded-xl", selected ? "bg-ok/15" : "bg-surface-2")}>{icon}</div>
      <div className="min-w-0 flex-1"><p className="truncate font-bold">{title}</p>{sub && <p className="truncate text-xs font-semibold text-muted">{sub}</p>}</div>
      {selected && <Check className="size-5 text-ok" />}
    </button>
  );
}
function FieldLabel({ className, children }: { className?: string; children: React.ReactNode }) {
  return <p className={cn("mb-2 text-sm font-extrabold", className)}>{children}</p>;
}
function Chips({ items, value, onChange }: { items: { key: string; label: string }[]; value: string | null; onChange: (k: string) => void }) {
  return (
    <div className="grid grid-cols-5 gap-2">
      {items.map((i) => <button key={i.key} onClick={() => onChange(i.key)} className={cn("h-11 rounded-xl border-2 text-sm font-extrabold transition", value === i.key ? "border-brand-800 bg-brand-800 text-lime" : "border-line bg-surface")}>{i.label}</button>)}
    </div>
  );
}
function NumInput({ value, onChange, alnum }: { value: string; onChange: (v: string) => void; alnum?: boolean }) {
  return <input value={value} inputMode={alnum ? "text" : "numeric"} maxLength={6} onChange={(e) => onChange(alnum ? e.target.value.replace(/[^0-9a-zA-Z]/g, "") : e.target.value.replace(/\D/g, ""))}
    className="h-12 w-full rounded-xl border-2 border-line bg-surface px-3 text-base font-extrabold outline-none focus:border-ok" />;
}
function Action({ icon, tone, label, onClick, disabled }: { icon: React.ReactNode; tone: string; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} className="rounded-3xl border border-line bg-surface px-2 py-3.5 text-center transition active:scale-[0.97] disabled:opacity-50">
      <div className={cn("mx-auto grid size-10 place-items-center rounded-xl", tone)}>{icon}</div>
      <p className="mt-1.5 text-xs font-extrabold">{label}</p>
    </button>
  );
}
function Stat({ value, label, tone }: { value: number | string; label: string; tone: string }) {
  return <Card className="p-3"><p className={cn("text-xl font-extrabold", tone)}>{value}</p><p className="text-[11px] font-bold text-muted">{label}</p></Card>;
}
function Empty({ icon, text }: { icon: React.ReactNode; text: string }) {
  return <div className="flex flex-col items-center rounded-3xl border border-dashed border-line py-12 text-muted"><div className="grid size-12 place-items-center rounded-2xl bg-surface-2">{icon}</div><p className="mt-3 text-sm font-semibold">{text}</p></div>;
}
function Skeleton({ rows }: { rows: number }) {
  return <div className="space-y-2.5">{Array.from({ length: rows }).map((_, i) => <div key={i} className="h-[68px] animate-pulse rounded-2xl bg-line/60" />)}</div>;
}
function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-40 flex items-end bg-black/40" onClick={onClose}>
      <div className="mx-auto w-full max-w-md animate-fade-up rounded-t-[2rem] bg-bg p-5 pb-8" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between"><p className="text-lg font-extrabold">{title}</p><button onClick={onClose} className="grid size-9 place-items-center rounded-full bg-surface-2"><X className="size-4" /></button></div>
        {children}
      </div>
    </div>
  );
}
function TabBar({ t, tab, setTab }: { t: Texts; tab: Tab; setTab: (t: Tab) => void }) {
  const items: { key: Tab; icon: React.ReactNode }[] = [
    { key: "home", icon: <Home className="size-5" /> }, { key: "history", icon: <History className="size-5" /> },
    { key: "payments", icon: <CreditCard className="size-5" /> }, { key: "profile", icon: <User className="size-5" /> },
  ];
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md border-t border-line bg-surface/95 pb-[max(env(safe-area-inset-bottom),8px)] backdrop-blur">
      <div className="grid grid-cols-4">
        {items.map((i) => <button key={i.key} onClick={() => setTab(i.key)} className={cn("flex flex-col items-center gap-1 pt-2.5 text-[11px] font-bold", tab === i.key ? "text-ok" : "text-muted")}>{i.icon}{t.tabs[i.key]}</button>)}
      </div>
    </nav>
  );
}
