"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, hasServiceKey } from "@/lib/supabase/admin";
import { ROLE_HOME, type AppRole } from "@/lib/auth";
import { errorMessage } from "@/lib/errors";
import { getLang } from "@/lib/i18n/server";
import type { ActionState } from "@/lib/action";

export async function signIn(_: ActionState, fd: FormData): Promise<ActionState> {
  const lang = await getLang();
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  if (!email || !password) return { error: lang === "ru" ? "Введите email и пароль" : "Email va parolni kiriting", ts: Date.now() };

  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  // Supabase Auth has its own rate limits; this extra per-IP+email limit needs the service key.
  if (hasServiceKey()) {
    const { data: allowed } = await createAdminClient().rpc("hit_rate_limit", { p_bucket: `login:${ip}:${email}`, p_max: 8, p_window_seconds: 600 });
    if (allowed === false) return { error: errorMessage("rate_limited", lang), ts: Date.now() };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    const invalid = !error || error.code === "invalid_credentials" || /invalid login credentials/i.test(error.message);
    if (!invalid) console.error("[login] auth error", error.status, error.code, error.message);
    return {
      error: invalid
        ? (lang === "ru" ? "Неверный email или пароль" : "Email yoki parol noto‘g‘ri")
        : (lang === "ru" ? "Ошибка сервиса входа" : "Kirish xizmatida xato") + ` (${error.code ?? error.status ?? "unknown"}: ${error.message.slice(0, 120)})`,
      ts: Date.now(),
    };
  }
  const { data: profile } = await supabase.from("users").select("role, is_active").eq("id", data.user.id).maybeSingle();
  if (!profile || !profile.is_active) {
    await supabase.auth.signOut();
    return { error: lang === "ru" ? "Доступ заблокирован" : "Kirish bloklangan. Administratorga murojaat qiling", ts: Date.now() };
  }
  const next = String(fd.get("next") ?? "");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : ROLE_HOME[profile.role as AppRole]);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function setLang(lang: "uz" | "ru") {
  const { cookies } = await import("next/headers");
  (await cookies()).set("lang", lang, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
}
