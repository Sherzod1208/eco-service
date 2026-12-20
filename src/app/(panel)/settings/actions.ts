"use server";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { run, check, str } from "@/lib/server-action";
import { env } from "@/lib/env";
import { tg } from "@/lib/telegram/api";
import type { ActionState } from "@/lib/action";

const ALLOWED: Record<string, string[]> = {
  company: ["name", "slogan_uz", "slogan_ru", "support_phone", "support_telegram"],
  payment_requisites: ["recipient", "inn", "bank", "account", "mfo", "payme_card", "click_card", "payme_link", "click_link", "note_uz", "note_ru"],
};

export async function saveObjectSetting(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["super_admin"]);
  return run(async () => {
    const key = str(fd, "key");
    const fields = ALLOWED[key];
    if (!fields) throw new Error("forbidden");
    const value = Object.fromEntries(fields.map((f) => [f, str(fd, f)]));
    const sb = await createClient();
    check(await sb.from("system_settings").update({ value, updated_by: (await sb.auth.getUser()).data.user?.id, updated_at: new Date().toISOString() }).eq("key", key));
  });
}

export async function saveScalarSettings(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff(["super_admin"]);
  return run(async () => {
    const sb = await createClient();
    const me = (await sb.auth.getUser()).data.user?.id;
    const time = (v: string) => { if (!/^\d{2}:\d{2}$/.test(v)) throw new Error("Vaqt formati HH:MM"); return v; };
    const updates: [string, unknown][] = [
      ["shift_start", time(str(fd, "shift_start"))],
      ["evening_reminder_time", time(str(fd, "evening_reminder_time"))],
      ["default_workload_limit", Math.max(1, Number(str(fd, "default_workload_limit")) || 400)],
      ["offline_cache_hours", Math.min(48, Math.max(1, Number(str(fd, "offline_cache_hours")) || 12))],
    ];
    for (const [key, value] of updates) check(await sb.from("system_settings").update({ value, updated_by: me, updated_at: new Date().toISOString() }).eq("key", key));
  });
}

/** Registers the Telegram webhook (needs TELEGRAM_BOT_TOKEN and a public APP_URL). */
export async function setupWebhook(): Promise<ActionState> {
  await requireStaff(["super_admin"]);
  return run(async () => {
    const e = env();
    if (!e.TELEGRAM_BOT_TOKEN) throw new Error("TELEGRAM_BOT_TOKEN .env da yo‘q");
    if (!/^[A-Za-z0-9_-]{16,256}$/.test(e.TELEGRAM_WEBHOOK_SECRET)) throw new Error("TELEGRAM_WEBHOOK_SECRET .env da yo‘q yoki noto‘g‘ri (16+ belgi: harf, raqam, _ -)");
    if (!e.APP_URL.startsWith("https://")) throw new Error("APP_URL https bo‘lishi kerak (masalan, Vercel domeni)");
    await tg("setWebhook", { url: `${e.APP_URL}/api/telegram/webhook`, secret_token: e.TELEGRAM_WEBHOOK_SECRET, allowed_updates: ["message", "callback_query"], drop_pending_updates: false });
    await tg("setMyCommands", { commands: [{ command: "start", description: "Boshlash / Начать" }, { command: "menu", description: "Asosiy menyu / Меню" }] });
    await tg("setChatMenuButton", { menu_button: { type: "web_app", text: "ECO SERVICE", web_app: { url: `${e.APP_URL}/miniapp` } } });
    return "Webhook va Mini App tugmasi o‘rnatildi";
  });
}
