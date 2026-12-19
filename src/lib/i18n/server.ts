import "server-only";
import { cookies } from "next/headers";
import { translate, type DictKey, type Lang } from "./dict";

export async function getLang(): Promise<Lang> {
  const c = await cookies();
  return c.get("lang")?.value === "ru" ? "ru" : "uz";
}

export async function getT() {
  const lang = await getLang();
  return { lang, t: (key: DictKey | string) => translate(lang, key) };
}
