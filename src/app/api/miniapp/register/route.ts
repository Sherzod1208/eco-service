import type { NextRequest } from "next/server";
import { withMini, json, fail } from "@/lib/miniapp/server";
import { verifyContactResponse } from "@/lib/telegram/verify";
import { normalizePhone } from "@/lib/format";
import { env } from "@/lib/env";

/** Registers the customer from the signed contact returned by WebApp.requestContact(). */
export async function POST(req: NextRequest) {
  return withMini(async ({ sb, tgId, customer }) => {
    if (customer) return json({ ok: true });
    const { contact: raw, lang } = (await req.json().catch(() => ({}))) as { contact?: string; lang?: string };
    const contact = verifyContactResponse(raw ?? "", env().TELEGRAM_BOT_TOKEN, tgId);
    if (!contact) return fail("invalid_contact");
    const phone = normalizePhone(contact.phone_number);
    if (!phone) return fail("invalid_contact");
    const language = lang === "ru" ? "ru" : "uz";
    const name = [contact.first_name, contact.last_name].filter(Boolean).join(" ") || "Mijoz";
    const { data: existing } = await sb.from("customers").select("id, telegram_id").eq("phone", phone).maybeSingle();
    if (existing?.telegram_id && existing.telegram_id !== tgId) return fail("phone_taken");
    if (existing) {
      const { error } = await sb.from("customers").update({ telegram_id: tgId, language }).eq("id", existing.id);
      if (error) throw error;
    } else {
      const { error } = await sb.from("customers").insert({ full_name: name, phone, telegram_id: tgId, language });
      // the bot may have registered the same contact a moment earlier
      if (error && !error.message.includes("duplicate key")) throw error;
    }
    return json({ ok: true });
  }, { rate: 10 });
}
