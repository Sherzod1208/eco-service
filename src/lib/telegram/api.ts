import "server-only";
import { env } from "@/lib/env";

/** Bot API 9.4+: tugma rangi. Eski Telegram ilovalari buni e'tiborsiz qoldiradi. */
export type ButtonStyle = "primary" | "success" | "danger";
export type InlineButton = { text: string; callback_data?: string; url?: string; web_app?: { url: string }; copy_text?: { text: string }; style?: ButtonStyle };
export type ReplyMarkup =
  | { inline_keyboard: InlineButton[][] }
  | { keyboard: { text: string; request_contact?: boolean; web_app?: { url: string }; style?: ButtonStyle }[][]; resize_keyboard?: boolean; one_time_keyboard?: boolean; is_persistent?: boolean; input_field_placeholder?: string }
  | { remove_keyboard: true };

export class TelegramNotConfigured extends Error {
  constructor() { super("TELEGRAM_BOT_TOKEN is not set"); }
}

export function telegramConfigured() {
  return !!env().TELEGRAM_BOT_TOKEN;
}

export async function tg<T = unknown>(method: string, body: Record<string, unknown>): Promise<T> {
  const token = env().TELEGRAM_BOT_TOKEN;
  if (!token) throw new TelegramNotConfigured();
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as { ok: boolean; result: T; description?: string };
  if (!json.ok) throw new Error(`telegram ${method}: ${json.description}`);
  return json.result;
}

export function sendMessage(chatId: number | string, text: string, markup?: ReplyMarkup) {
  return tg("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", reply_markup: markup, link_preview_options: { is_disabled: true } });
}

export async function downloadFile(fileId: string): Promise<{ bytes: Buffer; path: string }> {
  const f = await tg<{ file_path: string; file_size?: number }>("getFile", { file_id: fileId });
  const res = await fetch(`https://api.telegram.org/file/bot${env().TELEGRAM_BOT_TOKEN}/${f.file_path}`);
  if (!res.ok) throw new Error("telegram file download failed");
  return { bytes: Buffer.from(await res.arrayBuffer()), path: f.file_path };
}

export function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
