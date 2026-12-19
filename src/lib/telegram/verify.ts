import { createHmac, timingSafeEqual } from "node:crypto";

export type TelegramWebAppUser = { id: number; first_name?: string; last_name?: string; username?: string; language_code?: string };

/**
 * Validates Telegram Mini App initData on the server
 * (https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app).
 * Returns the user when the HMAC matches and auth_date is fresh, otherwise null.
 */
export function verifyInitData(initData: string, botToken: string, maxAgeSeconds = 24 * 3600, now = Date.now()): TelegramWebAppUser | null {
  if (!initData || !botToken) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) return null;
  params.delete("hash");
  const dataCheckString = [...params.entries()].map(([k, v]) => `${k}=${v}`).sort().join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = createHmac("sha256", secret).update(dataCheckString).digest();
  const given = Buffer.from(hash, "hex");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const authDate = Number(params.get("auth_date"));
  if (!authDate || now / 1000 - authDate > maxAgeSeconds) return null;
  try {
    const user = JSON.parse(params.get("user") ?? "null") as TelegramWebAppUser | null;
    return user && typeof user.id === "number" ? user : null;
  } catch {
    return null;
  }
}

/** Test helper / reference implementation: builds a signed initData string. */
export function signInitData(fields: Record<string, string>, botToken: string) {
  const dataCheckString = Object.entries(fields).map(([k, v]) => `${k}=${v}`).sort().join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  const hash = createHmac("sha256", secret).update(dataCheckString).digest("hex");
  return new URLSearchParams({ ...fields, hash }).toString();
}
