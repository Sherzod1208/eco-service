import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { verifyInitData } from "@/lib/telegram/verify";
import { setMiniSession } from "@/lib/miniapp-session";
import { createAdminClient } from "@/lib/supabase/admin";

/** Exchanges Telegram WebApp initData (verified server-side with the bot token) for a short session cookie. */
export async function POST(req: NextRequest) {
  const { initData } = (await req.json().catch(() => ({}))) as { initData?: string };
  const user = verifyInitData(initData ?? "", env().TELEGRAM_BOT_TOKEN);
  if (!user) return NextResponse.json({ error: "invalid_init_data" }, { status: 401 });
  const { data: ok } = await createAdminClient().rpc("hit_rate_limit", { p_bucket: `mini:${user.id}`, p_max: 30, p_window_seconds: 60 });
  if (ok === false) return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  await setMiniSession(user.id);
  return NextResponse.json({ ok: true });
}
