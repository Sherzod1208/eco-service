import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { downloadFile, sendMessage, sendPhoto, tg } from "@/lib/telegram/api";
import { renderStatusCard } from "@/lib/telegram/card";
import { handleUpdate, type TgUpdate } from "@/lib/telegram/bot";

/** Telegram webhook. Requests are authenticated with the secret token header set in setWebhook. */
export async function POST(req: NextRequest) {
  const e = env();
  const given = Buffer.from(req.headers.get("x-telegram-bot-api-secret-token") ?? "");
  const expected = Buffer.from(e.TELEGRAM_WEBHOOK_SECRET);
  if (!e.TELEGRAM_WEBHOOK_SECRET || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const update = (await req.json()) as TgUpdate;
  await handleUpdate(update, {
    sb: createAdminClient(),
    send: (chatId, text, markup) => sendMessage(chatId, text, markup),
    sendCard: async (chatId, card, caption, markup) => sendPhoto(chatId, await renderStatusCard(card), caption, markup),
    answer: (id, text) => tg("answerCallbackQuery", { callback_query_id: id, text }),
    download: downloadFile,
    appUrl: e.APP_URL,
  });
  return NextResponse.json({ ok: true });
}
