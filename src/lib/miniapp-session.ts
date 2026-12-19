import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { env } from "@/lib/env";

const COOKIE = "eco_mini";
const key = () => new TextEncoder().encode(env().SESSION_SECRET);

export async function setMiniSession(telegramId: number) {
  const token = await new SignJWT({ tg: telegramId }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("12h").sign(key());
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "none", path: "/", maxAge: 12 * 3600 });
}

export async function getMiniSession(): Promise<number | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key());
    return typeof payload.tg === "number" ? payload.tg : null;
  } catch {
    return null;
  }
}
