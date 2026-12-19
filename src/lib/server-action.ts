import "server-only";
import { after } from "next/server";
import type { ActionState } from "@/lib/action";
import { errorMessage } from "@/lib/errors";
import { getLang } from "@/lib/i18n/server";
import { dispatchNotifications } from "@/lib/notifications";

/** Wraps a server action body: maps errors to localized text, stamps a ts for the client. */
export async function run(fn: () => Promise<string | void>, opts: { notify?: boolean } = {}): Promise<ActionState> {
  const lang = await getLang();
  try {
    const message = await fn();
    if (opts.notify) after(() => dispatchNotifications().catch(() => undefined));
    return { ok: true, message: message || (lang === "ru" ? "Сохранено" : "Saqlandi"), ts: Date.now() };
  } catch (e) {
    console.error("[action]", (e as Error)?.message ?? e);
    return { ok: false, error: errorMessage(e, lang), ts: Date.now() };
  }
}

/** Throws the Supabase error so run() can translate it. */
export function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

export function str(fd: FormData, k: string) {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim() : "";
}
export function num(fd: FormData, k: string) {
  const v = Number(str(fd, k).replace(/\s/g, ""));
  return Number.isFinite(v) ? v : 0;
}
export function opt(fd: FormData, k: string) {
  const v = str(fd, k);
  return v === "" ? null : v;
}
