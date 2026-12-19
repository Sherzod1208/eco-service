import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendMessage, telegramConfigured } from "@/lib/telegram/api";
import { notificationText } from "@/lib/telegram/texts";

/**
 * Sends queued Telegram notifications. Idempotent: each row is claimed by
 * flipping status queued → sent/failed; reminders older than 24h are skipped.
 */
export async function dispatchNotifications(limit = 200) {
  if (!telegramConfigured()) return { sent: 0, failed: 0, skipped: 0, configured: false };
  const sb = createAdminClient();
  const { data: rows } = await sb
    .from("notifications")
    .select("id, type, body, payload, attempts, created_at, customer:customers(telegram_id, language, is_blocked)")
    .eq("status", "queued").eq("channel", "telegram").order("created_at").limit(limit);
  let sent = 0, failed = 0, skipped = 0;
  for (const n of rows ?? []) {
    const c = n.customer as unknown as { telegram_id: number | null; language: "uz" | "ru"; is_blocked: boolean } | null;
    const stale = Date.now() - Date.parse(n.created_at) > 24 * 3600_000;
    const text = c ? notificationText(n.type, c.language, (n.payload ?? {}) as Record<string, unknown>, n.body) : null;
    if (!c?.telegram_id || c.is_blocked || !text || stale) {
      await sb.from("notifications").update({ status: "skipped" }).eq("id", n.id).eq("status", "queued");
      skipped++;
      continue;
    }
    try {
      await sendMessage(c.telegram_id, text);
      await sb.from("notifications").update({ status: "sent", sent_at: new Date().toISOString(), attempts: n.attempts + 1 }).eq("id", n.id);
      sent++;
    } catch (e) {
      const attempts = n.attempts + 1;
      await sb.from("notifications").update({
        status: attempts >= 3 ? "failed" : "queued", attempts, last_error: String((e as Error).message).slice(0, 500),
      }).eq("id", n.id);
      failed++;
    }
  }
  return { sent, failed, skipped, configured: true };
}
