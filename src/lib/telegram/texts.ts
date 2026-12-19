import { formatDate, formatMoney } from "@/lib/format";

type L = "uz" | "ru";
type P = Record<string, unknown>;

/** Customer-facing notification texts (uz / ru). */
export function notificationText(type: string, lang: L, p: P, body?: string): string | null {
  const d = (k: string) => formatDate(String(p[k] ?? ""));
  const m = (k: string) => formatMoney(Number(p[k] ?? 0), lang);
  const uz: Record<string, string> = {
    evening_reminder: "🌙 Hurmatli mijoz! Bugun soat 22:00 dan keyin chiqindingizni bog‘langan paketda eshigingiz oldiga qo‘ying. ECO SERVICE xodimi olib ketadi.",
    service_done: "✅ Bugungi xizmat bajarildi. Chiqindingiz olib ketildi. Rahmat!",
    not_placed: "⚠️ Xodimimiz keldi, lekin eshik oldida chiqindi topilmadi. Keyingi safar 22:00 dan keyin qo‘yishni unutmang.",
    payment_approved: `💚 To‘lovingiz tasdiqlandi (${m("amount")}). Abonement ${d("end_date")} gacha faol.`,
    payment_rejected: `❌ To‘lovingiz tasdiqlanmadi.\nSabab: ${String(p.reason ?? body ?? "")}\n\nIltimos, chekni qayta yuboring yoki yordam bo‘limiga yozing.`,
    expiry_reminder: `⏰ Abonementingiz tugashiga ${String(p.days_left)} kun qoldi (${d("end_date")}). Uzluksiz xizmat uchun oldindan to‘lang — qolgan kunlar saqlanadi.`,
    subscription_expired: "🔴 Abonement muddati tugadi. Xizmat to‘xtatildi. “To‘lov qilish” orqali qayta faollashtiring.",
  };
  const ru: Record<string, string> = {
    evening_reminder: "🌙 Уважаемый клиент! Сегодня после 22:00 выставьте завязанный пакет с мусором у двери. Сотрудник ECO SERVICE заберёт его.",
    service_done: "✅ Сегодняшняя услуга выполнена. Мусор вывезен. Спасибо!",
    not_placed: "⚠️ Сотрудник приходил, но мусора у двери не было. Выставляйте пакет после 22:00.",
    payment_approved: `💚 Оплата подтверждена (${m("amount")}). Абонемент активен до ${d("end_date")}.`,
    payment_rejected: `❌ Оплата не подтверждена.\nПричина: ${String(p.reason ?? body ?? "")}\n\nОтправьте чек повторно или напишите в поддержку.`,
    expiry_reminder: `⏰ До окончания абонемента ${String(p.days_left)} дн. (${d("end_date")}). Продлите заранее — оставшиеся дни сохранятся.`,
    subscription_expired: "🔴 Срок абонемента истёк. Обслуживание приостановлено. Продлите через «Оплатить».",
  };
  return (lang === "ru" ? ru : uz)[type] ?? null;
}
