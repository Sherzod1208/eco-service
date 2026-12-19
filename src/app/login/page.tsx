import { redirect } from "next/navigation";
import { getProfile, ROLE_HOME } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { Logo } from "@/components/logo";
import { LoginForm } from "./login-form";
import { Recycle, ShieldCheck, Smartphone, Clock3 } from "lucide-react";

export const metadata = { title: "Kirish" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const profile = await getProfile();
  if (profile) redirect(ROLE_HOME[profile.role]);
  const { t, lang } = await getT();
  const { next } = await searchParams;
  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden overflow-hidden bg-brand-800 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute inset-0 opacity-[0.08] bg-grid" />
        <div className="absolute -bottom-40 -left-40 size-[34rem] rounded-full bg-lime/20 blur-3xl" />
        <div className="absolute -right-24 top-10 size-72 rounded-full bg-ok/30 blur-3xl" />
        <Logo light className="relative" />
        <div className="relative max-w-lg animate-fade-up">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-lime ring-1 ring-white/15">
            <Recycle className="size-3.5" /> Toshkent · har kuni 22:00 dan
          </span>
          <h1 className="mt-5 text-5xl font-extrabold leading-[1.05] tracking-tight">{t("brand.slogan")}</h1>
          <p className="mt-4 text-white/70">
            {lang === "ru"
              ? "Единая платформа: CRM, абонементы, платежи, задачи сотрудников, KPI и финансы в реальном времени."
              : "Yagona platforma: CRM, abonementlar, to‘lovlar, xodimlar vazifalari, KPI va moliya — real vaqtda."}
          </p>
          <div className="mt-8 grid grid-cols-3 gap-3 text-sm">
            {[{ i: ShieldCheck, l: "RLS · Audit" }, { i: Smartphone, l: "Mobile-first" }, { i: Clock3, l: "Realtime" }].map(({ i: I, l }) => (
              <div key={l} className="rounded-2xl bg-white/[0.06] p-4 ring-1 ring-white/10">
                <I className="mb-2 size-5 text-lime" />
                <span className="font-semibold">{l}</span>
              </div>
            ))}
          </div>
        </div>
        <p className="relative text-xs text-white/40">© {new Date().getFullYear()} ECO SERVICE</p>
      </section>
      <section className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-sm animate-fade-up">
          <Logo className="mb-10 lg:hidden" />
          <h2 className="text-2xl font-extrabold tracking-tight">{lang === "ru" ? "Вход в систему" : "Tizimga kirish"}</h2>
          <p className="mt-1 text-sm text-muted">{lang === "ru" ? "Для сотрудников компании" : "Kompaniya xodimlari uchun"}</p>
          <LoginForm next={next} lang={lang} />
        </div>
      </section>
    </main>
  );
}
