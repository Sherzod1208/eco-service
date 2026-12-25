export const TZ = "Asia/Tashkent";

export function formatMoney(value: number | string | null | undefined, lang: "uz" | "ru" = "uz") {
  const n = Number(value ?? 0);
  const s = new Intl.NumberFormat("ru-RU").format(Math.round(n)).replace(/\u00a0/g, " ");
  return `${s} ${lang === "ru" ? "сум" : "so‘m"}`;
}

export function formatNumber(value: number | string | null | undefined) {
  return new Intl.NumberFormat("ru-RU").format(Number(value ?? 0)).replace(/\u00a0/g, " ");
}

export function formatDate(value: string | Date | null | undefined) {
  if (!value) return "—";
  const d = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(value + "T12:00:00+05:00") : new Date(value);
  return new Intl.DateTimeFormat("ru-RU", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
}

export function formatDateTime(value: string | Date | null | undefined) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  }).format(new Date(value));
}

export function formatTime(value: string | Date | null | undefined) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("ru-RU", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

/** Today's date (YYYY-MM-DD) in Tashkent. */
export function tashkentToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(now);
}

/** Shift date: flips at 06:00 Tashkent, so tonight's tasks show from the morning; the 22:00 shift running past midnight belongs to the previous day (mirrors SQL shift_date()). */
export function shiftDate(now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" }).format(now));
  const today = tashkentToday(now);
  if (hour >= 6) return today;
  return addDays(today, -1);
}

export function addDays(isoDate: string, days: number) {
  const d = new Date(isoDate + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(fromIso: string, toIso: string) {
  return Math.round((Date.parse(toIso + "T00:00:00Z") - Date.parse(fromIso + "T00:00:00Z")) / 86400000);
}

export function monthStart(isoDate: string) {
  return isoDate.slice(0, 7) + "-01";
}

export function normalizePhone(raw: string) {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 9) return "+998" + digits;
  if (digits.length === 12 && digits.startsWith("998")) return "+" + digits;
  return null;
}
