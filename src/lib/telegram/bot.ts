import { createHash, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { BTN, TX, type L } from "./bot-texts";
import { escapeHtml, type InlineButton, type ReplyMarkup } from "./api";
import type { StatusCard } from "./card";
import { addDays, daysBetween, formatDate, formatMoney, normalizePhone, shiftDate, tashkentToday } from "@/lib/format";
import { errorMessage } from "@/lib/errors";

/** Minimal Telegram update types used by the bot. */
export type TgUser = { id: number; first_name?: string; last_name?: string; username?: string; language_code?: string };
export type TgMessage = {
  message_id: number; chat: { id: number; type: string }; from?: TgUser; text?: string;
  contact?: { phone_number: string; user_id?: number; first_name?: string };
  photo?: { file_id: string; file_unique_id: string; file_size?: number; width: number; height: number }[];
  document?: { file_id: string; file_unique_id: string; file_name?: string; mime_type?: string; file_size?: number };
};
export type TgUpdate = { update_id: number; message?: TgMessage; callback_query?: { id: string; from: TgUser; data?: string; message?: TgMessage } };

export type BotDeps = {
  sb: SupabaseClient; // service-role client (server only)
  send: (chatId: number, text: string, markup?: ReplyMarkup) => Promise<unknown>;
  /** Rasm-karta yuborish (ixtiyoriy; bo'lmasa oddiy matn ketadi). */
  sendCard?: (chatId: number, card: StatusCard, caption: string, markup?: ReplyMarkup) => Promise<unknown>;
  answer: (callbackId: string, text?: string) => Promise<unknown>;
  download: (fileId: string) => Promise<{ bytes: Buffer; path: string }>;
  appUrl: string;
};

type Session = { state: string; data: Record<string, unknown> };
type Customer = { id: string; full_name: string; phone: string; language: L; accepted_terms_at: string | null; is_blocked: boolean };

const MAX_RECEIPT = 10 * 1024 * 1024;

export async function handleUpdate(update: TgUpdate, deps: BotDeps) {
  const from = update.message?.from ?? update.callback_query?.from;
  const chatId = update.message?.chat.id ?? update.callback_query?.message?.chat.id;
  if (!from || !chatId) return;
  if (update.message && update.message.chat.type !== "private") return;

  const { data: allowed } = await deps.sb.rpc("hit_rate_limit", { p_bucket: `tg:${from.id}`, p_max: 40, p_window_seconds: 60 });
  const ctx = new Ctx(update, deps, from, chatId);
  await ctx.load();
  if (allowed === false) return ctx.reply(ctx.t.tooMany);
  try {
    if (update.callback_query) await onCallback(ctx, update.callback_query.data ?? "");
    else if (update.message) await onMessage(ctx, update.message);
  } catch (e) {
    console.error("[bot]", e);
    await ctx.reply(errorMessageSafe(e, ctx.lang));
  } finally {
    if (update.callback_query) await deps.answer(update.callback_query.id).catch(() => undefined);
  }
}

function errorMessageSafe(e: unknown, lang: L) {
  const msg = errorMessage(e, lang);
  return msg;
}

class Ctx {
  session: Session = { state: "start", data: {} };
  customer: Customer | null = null;
  lang: L = "uz";
  constructor(public update: TgUpdate, public deps: BotDeps, public from: TgUser, public chatId: number) {}
  get t() { return TX[this.lang]; }
  get b() { return BTN[this.lang]; }

  async load() {
    const [{ data: s }, { data: c }] = await Promise.all([
      this.deps.sb.from("bot_sessions").select("state, data").eq("telegram_id", this.from.id).maybeSingle(),
      this.deps.sb.from("customers").select("id, full_name, phone, language, accepted_terms_at, is_blocked").eq("telegram_id", this.from.id).maybeSingle(),
    ]);
    if (s) this.session = s as Session;
    this.customer = (c as Customer) ?? null;
    this.lang = this.customer?.language ?? ((this.session.data.lang as L) || (this.from.language_code === "ru" ? "ru" : "uz"));
  }
  async save(state: string, patch: Record<string, unknown> = {}, reset = false) {
    this.session = { state, data: reset ? { lang: this.lang, ...patch } : { ...this.session.data, ...patch } };
    await this.deps.sb.from("bot_sessions").upsert({ telegram_id: this.from.id, state, data: this.session.data, updated_at: new Date().toISOString() });
  }
  reply(text: string, markup?: ReplyMarkup) { return this.deps.send(this.chatId, text, markup); }

  menuKeyboard(): ReplyMarkup {
    const b = this.b;
    // Ixcham menyu: asosiy 4 ta amal + "Yana". Qolganlari "Yana" ichida va Mini App'da.
    const rows: { text: string; web_app?: { url: string }; style?: "primary" | "success" | "danger" }[][] = [
      [{ text: b.payShort, style: "success" }, { text: b.subShort }],
      [{ text: b.todayShort }, { text: b.more }],
    ];
    if (this.deps.appUrl.startsWith("https://")) rows.unshift([{ text: b.app, web_app: { url: `${this.deps.appUrl}/miniapp` }, style: "primary" }]);
    return { keyboard: rows, resize_keyboard: true, is_persistent: true, input_field_placeholder: this.lang === "ru" ? "Выберите действие" : "Amalni tanlang" };
  }
  async menu(text?: string) {
    await this.save("menu", {}, true);
    if (this.customer && this.deps.sendCard) {
      try {
        const card = await this.statusCard();
        if (card) {
          const caption = [text, card.caption].filter(Boolean).join("\n\n");
          return await this.deps.sendCard(this.chatId, card.card, caption, this.menuKeyboard());
        }
      } catch (e) {
        console.error("[bot] status card", (e as Error).message);
      }
    }
    return this.reply(text ?? this.t.menu, this.menuKeyboard());
  }
  /** Birinchi manzil bo'yicha holat kartasi uchun ma'lumot. */
  async statusCard(): Promise<{ card: StatusCard; caption: string } | null> {
    const apts = await this.apartments();
    const a = apts[0];
    if (!a) return null;
    const sb = this.deps.sb;
    const [{ data: sub }, { data: task }] = await Promise.all([
      sb.from("subscriptions").select("status, start_date, end_date").eq("apartment_id", a.id).neq("status", "cancelled").order("created_at", { ascending: false }).limit(1).maybeSingle(),
      sb.from("daily_tasks").select("status").eq("apartment_id", a.id).eq("task_date", shiftDate()).maybeSingle(),
    ]);
    const c = this.t.card;
    const today = tashkentToday();
    const status = (sub?.status as string | undefined) ?? "none";
    const left = sub?.end_date ? Math.max(0, daysBetween(today, sub.end_date) + 1) : null;
    const total = sub?.start_date && sub?.end_date ? daysBetween(sub.start_date, sub.end_date) + 1 : null;
    const active = status === "active" && left !== null;
    const card: StatusCard = {
      pill: c.pill[status] ?? c.pill.none,
      tone: status === "active" ? "ok" : status === "pending_payment" ? "warn" : status === "expired" ? "bad" : "none",
      big: active ? c.days(left!) : c.bigWord[status] ?? c.bigWord.none,
      bigLabel: active ? c.daysLabel : status === "pending_payment" ? c.pendingLabel : status === "expired" ? c.expiredLabel : c.noneLabel,
      progress: active && total ? 1 - left! / total : null,
      address: c.house(a.building.complex.name, a.building.number),
      apartment: c.aptShort(a.number),
      todayLabel: c.today,
      today: c.task[(task?.status as string | undefined) ?? "none"] ?? c.task.none,
      todayDone: task?.status === "done",
    };
    const first = escapeHtml((this.customer?.full_name ?? "").split(" ")[0] || "");
    return { card, caption: [c.hello(first), c.note[status] ?? c.note.none].join("\n") };
  }
  async apartments() {
    if (!this.customer) return [];
    const { data } = await this.deps.sb.from("apartment_members")
      .select("apartment:apartments(id, code, number, floor, building:buildings(number, complex:residential_complexes(name)), entrance:entrances(number))")
      .eq("customer_id", this.customer.id);
    return ((data ?? []) as unknown as { apartment: Apt }[]).map((r) => r.apartment);
  }
}
type Apt = { id: string; code: string; number: string; floor: number; building: { number: string; complex: { name: string } }; entrance: { number: number } };
const aptLabel = (a: Apt) => `${a.building.complex.name}, ${a.building.number}-uy, ${a.entrance.number}-pod’yezd, ${a.floor}-qavat, ${a.number}-xonadon`;

function grid(buttons: InlineButton[], cols: number): InlineButton[][] {
  const rows: InlineButton[][] = [];
  for (let i = 0; i < buttons.length; i += cols) rows.push(buttons.slice(i, i + cols));
  return rows;
}

// ---------------------------------------------------------------------------
async function onMessage(ctx: Ctx, m: TgMessage) {
  const text = m.text?.trim() ?? "";
  const b = ctx.b;

  if (text.startsWith("/start") || (!ctx.customer && ctx.session.state === "start" && !m.contact)) {
    if (ctx.customer) {
      if (text.includes("pay")) return startPayment(ctx);
      return ctx.menu();
    }
    await ctx.save("lang", {}, true);
    return ctx.reply(TX.uz.welcome + "\n\n" + TX.ru.welcome.split("\n\n")[1], {
      inline_keyboard: [[{ text: "🇺🇿 O‘zbekcha", callback_data: "lang:uz" }, { text: "🇷🇺 Русский", callback_data: "lang:ru" }]],
    });
  }
  if (text === b.cancel || text === "/menu") return ctx.customer ? ctx.menu(ctx.t.cancelled) : ctx.reply(ctx.t.askPhone, contactKeyboard(ctx));

  if (ctx.session.state === "phone" || (!ctx.customer && m.contact)) {
    if (!m.contact) return ctx.reply(ctx.t.askPhone, contactKeyboard(ctx));
    if (m.contact.user_id !== ctx.from.id) return ctx.reply(ctx.t.ownContact, contactKeyboard(ctx));
    const phone = normalizePhone(m.contact.phone_number);
    if (!phone) return ctx.reply(ctx.t.ownContact, contactKeyboard(ctx));
    const name = [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(" ") || "Mijoz";
    const { data: existing } = await ctx.deps.sb.from("customers").select("id, telegram_id").eq("phone", phone).maybeSingle();
    if (existing && existing.telegram_id && existing.telegram_id !== ctx.from.id) return ctx.reply(ctx.t.ownContact);
    if (existing) {
      await ctx.deps.sb.from("customers").update({ telegram_id: ctx.from.id, telegram_username: ctx.from.username ?? null, language: ctx.lang }).eq("id", existing.id);
    } else {
      const { error } = await ctx.deps.sb.from("customers").insert({ full_name: name, phone, telegram_id: ctx.from.id, telegram_username: ctx.from.username ?? null, language: ctx.lang });
      if (error) throw error;
    }
    await ctx.load();
    const apts = await ctx.apartments();
    if (apts.length && ctx.customer?.accepted_terms_at) return ctx.menu();
    if (apts.length) return askTariff(ctx, apts[0].id);
    if (ctx.deps.appUrl.startsWith("https://")) {
      // continue the registration in the Mini App (address → tariff → payment)
      await ctx.save("menu", {}, true);
      await ctx.reply(ctx.lang === "ru" ? "✅ Номер принят." : "✅ Raqam qabul qilindi.", ctx.menuKeyboard());
      return ctx.reply(ctx.lang === "ru" ? "Выберите адрес и тариф в приложении 👇" : "Manzil va tarifni ilovada tanlang 👇", {
        inline_keyboard: [[{ text: ctx.b.app, web_app: { url: `${ctx.deps.appUrl}/miniapp` } }], [{ text: ctx.lang === "ru" ? "Продолжить в чате" : "Chatda davom etish", callback_data: "addaddr" }]],
      });
    }
    return askComplex(ctx);
  }

  if (!ctx.customer) { await ctx.save("phone"); return ctx.reply(ctx.t.askPhone, contactKeyboard(ctx)); }
  if (ctx.customer.is_blocked) return;

  if (ctx.session.state === "apartment_number") {
    if (!/^\d{1,5}[a-zA-Z]?$/.test(text)) return ctx.reply(ctx.t.badApartment);
    const d = ctx.session.data;
    const { data: aptId, error } = await ctx.deps.sb.rpc("bot_register_apartment", {
      p_customer_id: ctx.customer.id, p_building_id: d.building, p_entrance_number: d.entrance, p_floor: d.floor, p_number: text,
    });
    if (error) return ctx.reply(errorMessage(error, ctx.lang));
    return askTariff(ctx, aptId as string);
  }
  if (ctx.session.state === "await_receipt" && (m.photo || m.document)) return onReceipt(ctx, m);
  if (ctx.session.state === "await_receipt" && text && !Object.values(b).includes(text as never)) return ctx.reply(ctx.t.receiptBad);
  if (ctx.session.state === "complaint" && text && !Object.values(b).includes(text as never)) {
    const apts = await ctx.apartments();
    if (!apts.length) return ctx.reply(ctx.t.noApartment);
    const { error } = await ctx.deps.sb.rpc("create_complaint", { p_customer_id: ctx.customer.id, p_apartment_id: apts[0].id, p_category: "missed_pickup", p_body: text.slice(0, 2000) });
    if (error) throw error;
    return ctx.menu(ctx.t.complaintOk);
  }
  if (ctx.session.state === "lead_address" && text) {
    await ctx.deps.sb.from("crm_leads").insert({ org_type: "individual", name: ctx.customer.full_name, phone: ctx.customer.phone, notes: `Botdan so‘rov: ${text.slice(0, 500)}` });
    return ctx.menu(ctx.lang === "ru" ? "Спасибо! Менеджер свяжется с вами." : "Rahmat! Menejerimiz siz bilan bog‘lanadi.");
  }
  if (m.photo || m.document) {
    // a receipt sent outside of the payment flow: attach to the latest pending request
    const { data: pr } = await ctx.deps.sb.from("payment_requests").select("id").eq("customer_id", ctx.customer.id).eq("status", "pending").order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (pr) { await ctx.save("await_receipt", { request: pr.id }); return onReceipt(ctx, m); }
    return startPayment(ctx);
  }

  switch (text) {
    case b.sub: case b.subShort: return showSubscription(ctx);
    case b.pay: case b.payShort: return startPayment(ctx);
    case b.todayShort: return showToday(ctx);
    case b.more: return ctx.reply(b.moreTitle, { inline_keyboard: [
      [{ text: b.address, callback_data: "m:address" }],
      [{ text: b.services, callback_data: "m:services" }, { text: b.payments, callback_data: "m:payments" }],
      [{ text: b.complaint, callback_data: "m:complaint" }, { text: b.help, callback_data: "m:help" }],
      [{ text: b.lang, callback_data: "m:lang" }],
    ] });
    case b.address: return showAddress(ctx);
    case b.today: return showToday(ctx);
    case b.services: return showServices(ctx);
    case b.payments: return showPayments(ctx);
    case b.complaint: await ctx.save("complaint"); return ctx.reply(ctx.t.complaintAsk, { keyboard: [[{ text: b.cancel }]], resize_keyboard: true });
    case b.help: return showHelp(ctx);
    case b.settings: return ctx.reply("🌐", { inline_keyboard: [[{ text: "🇺🇿 O‘zbekcha", callback_data: "setlang:uz" }, { text: "🇷🇺 Русский", callback_data: "setlang:ru" }]] });
    default: return ctx.menu();
  }
}

function contactKeyboard(ctx: Ctx): ReplyMarkup {
  return { keyboard: [[{ text: ctx.b.contact, request_contact: true }]], resize_keyboard: true, one_time_keyboard: true };
}

// ---------------------------------------------------------------------------
async function onCallback(ctx: Ctx, data: string) {
  const [kind, a, b2] = data.split(":");
  if (kind === "lang") {
    ctx.lang = a === "ru" ? "ru" : "uz";
    if (ctx.customer) { await ctx.deps.sb.from("customers").update({ language: ctx.lang }).eq("id", ctx.customer.id); return ctx.menu(); }
    await ctx.save("phone", { lang: ctx.lang });
    return ctx.reply(ctx.t.askPhone, contactKeyboard(ctx));
  }
  if (!ctx.customer) { await ctx.save("phone"); return ctx.reply(ctx.t.askPhone, contactKeyboard(ctx)); }
  const sb = ctx.deps.sb;
  switch (kind) {
    case "m": // "Yana" menyusidagi bo'limlar
      if (a === "address") return showAddress(ctx);
      if (a === "services") return showServices(ctx);
      if (a === "payments") return showPayments(ctx);
      if (a === "help") return showHelp(ctx);
      if (a === "complaint") { await ctx.save("complaint"); return ctx.reply(ctx.t.complaintAsk, { keyboard: [[{ text: ctx.b.cancel, style: "danger" }]], resize_keyboard: true }); }
      return ctx.reply("🌐", { inline_keyboard: [[{ text: "🇺🇿 O‘zbekcha", callback_data: "setlang:uz" }, { text: "🇷🇺 Русский", callback_data: "setlang:ru" }]] });
    case "setlang":
      ctx.lang = a === "ru" ? "ru" : "uz";
      await sb.from("customers").update({ language: ctx.lang }).eq("id", ctx.customer.id);
      return ctx.menu(ctx.t.langChanged);
    case "cx": { // complex chosen
      const { data } = await sb.from("buildings").select("id, number").eq("complex_id", a).order("number");
      await ctx.save("building", { complex: a });
      return ctx.reply(ctx.t.chooseBuilding, { inline_keyboard: grid((data ?? []).map((x) => ({ text: x.number, callback_data: `bd:${x.id}` })), 4) });
    }
    case "cxnone": await ctx.save("lead_address"); return ctx.reply(ctx.t.noComplex);
    case "bd": {
      const { data } = await sb.from("entrances").select("number").eq("building_id", a).order("number");
      await ctx.save("entrance", { building: a });
      return ctx.reply(ctx.t.chooseEntrance, { inline_keyboard: grid((data ?? []).map((x) => ({ text: String(x.number), callback_data: `en:${x.number}` })), 5) });
    }
    case "en": {
      const { data } = await sb.from("buildings").select("floors").eq("id", ctx.session.data.building).single();
      await ctx.save("floor", { entrance: Number(a) });
      return ctx.reply(ctx.t.chooseFloor, { inline_keyboard: grid(Array.from({ length: data?.floors ?? 9 }, (_, i) => ({ text: String(i + 1), callback_data: `fl:${i + 1}` })), 6) });
    }
    case "fl": await ctx.save("apartment_number", { floor: Number(a) }); return ctx.reply(ctx.t.askApartment, { remove_keyboard: true });
    case "tf": await ctx.save("terms", { tariff: a, apartment: b2 }); return askTerms(ctx, a);
    case "agree": {
      await sb.from("customers").update({ accepted_terms_at: new Date().toISOString() }).eq("id", ctx.customer.id);
      await ctx.reply(ctx.t.registered, ctx.menuKeyboard());
      return askMethod(ctx);
    }
    case "apt": return askTariff(ctx, a);
    case "pm": return createRequest(ctx, a);
    case "addaddr": return askComplex(ctx);
  }
}

async function askComplex(ctx: Ctx) {
  const { data } = await ctx.deps.sb.from("residential_complexes").select("id, name, mahalla:mahallas(district:districts(name))").order("name").limit(60);
  await ctx.save("complex");
  const buttons = ((data ?? []) as unknown as { id: string; name: string; mahalla: { district: { name: string } } }[])
    .map((c) => [{ text: `${c.name} · ${c.mahalla.district.name}`, callback_data: `cx:${c.id}` }]);
  buttons.push([{ text: ctx.lang === "ru" ? "Моего адреса нет в списке" : "Manzilim ro‘yxatda yo‘q", callback_data: "cxnone" }]);
  return ctx.reply(ctx.t.chooseComplex, { inline_keyboard: buttons });
}

async function askTariff(ctx: Ctx, apartmentId: string) {
  const { data } = await ctx.deps.sb.from("tariffs").select("id, name_uz, name_ru, price, duration_days").eq("is_active", true).order("sort_order").order("price");
  await ctx.save("tariff", { apartment: apartmentId });
  return ctx.reply(ctx.t.chooseTariff, {
    inline_keyboard: (data ?? []).map((x) => [{ text: `${ctx.lang === "ru" ? x.name_ru : x.name_uz} — ${formatMoney(x.price, ctx.lang)}`, callback_data: `tf:${x.id}:${apartmentId}` }]),
  });
}

async function askTerms(ctx: Ctx, tariffId: string) {
  const { data } = await ctx.deps.sb.from("tariffs").select("rules_uz, rules_ru, max_bags, max_weight_kg").eq("id", tariffId).single();
  const rules = (ctx.lang === "ru" ? data?.rules_ru : data?.rules_uz) ?? `${data?.max_bags} paket, ${data?.max_weight_kg} kg`;
  if (ctx.customer?.accepted_terms_at) return askMethod(ctx);
  return ctx.reply(ctx.t.terms(escapeHtml(rules)), { inline_keyboard: [[{ text: ctx.t.agree, callback_data: "agree" }]] });
}

async function askMethod(ctx: Ctx) {
  return ctx.reply(ctx.t.chooseMethod, { inline_keyboard: [[{ text: "Payme", callback_data: "pm:payme_transfer" }, { text: "Click", callback_data: "pm:click_transfer" }], [{ text: ctx.lang === "ru" ? "Банковский перевод" : "Bank o‘tkazmasi", callback_data: "pm:bank_transfer" }]] });
}

async function startPayment(ctx: Ctx) {
  const apts = await ctx.apartments();
  if (!apts.length) return askComplex(ctx);
  if (apts.length > 1) {
    await ctx.save("choose_apartment");
    return ctx.reply(ctx.t.chooseComplex, { inline_keyboard: apts.map((a) => [{ text: aptLabel(a), callback_data: `apt:${a.id}` }]) });
  }
  return askTariff(ctx, apts[0].id);
}

async function createRequest(ctx: Ctx, method: string) {
  const d = ctx.session.data;
  if (!d.apartment || !d.tariff) return startPayment(ctx);
  const { data: id, error } = await ctx.deps.sb.rpc("create_payment_request", {
    p_customer_id: ctx.customer!.id, p_apartment_id: d.apartment, p_tariff_id: d.tariff, p_method: method, p_comment: null,
  });
  let requestId = id as string | null;
  if (error) {
    if (!error.message.includes("pending_request_exists")) throw error;
    const { data: pr } = await ctx.deps.sb.from("payment_requests").select("id").eq("apartment_id", d.apartment).eq("status", "pending").limit(1).single();
    requestId = pr?.id ?? null;
    await ctx.reply(ctx.t.pendingExists);
  }
  const [{ data: req }, { data: setting }] = await Promise.all([
    ctx.deps.sb.from("payment_requests").select("amount, method").eq("id", requestId).single(),
    ctx.deps.sb.from("system_settings").select("value").eq("key", "payment_requisites").single(),
  ]);
  const r = (setting?.value ?? {}) as Record<string, string>;
  const card = req?.method === "click_transfer" ? r.click_card : req?.method === "payme_transfer" ? r.payme_card : r.account;
  const link = req?.method === "click_transfer" ? r.click_link : req?.method === "payme_transfer" ? r.payme_link : "";
  const lines = [
    `<b>${ctx.t.requisites}</b>`,
    r.recipient && `🏢 ${escapeHtml(r.recipient)}`,
    r.inn && `STIR/ИНН: <code>${escapeHtml(r.inn)}</code>`,
    r.bank && `🏦 ${escapeHtml(r.bank)}${r.mfo ? ` · MFO ${escapeHtml(r.mfo)}` : ""}`,
    card && `💳 <code>${escapeHtml(card)}</code>`,
    `💰 <b>${formatMoney(req?.amount ?? 0, ctx.lang)}</b>`,
    "",
    escapeHtml((ctx.lang === "ru" ? r.note_ru : r.note_uz) ?? ""),
  ].filter((x) => x !== undefined && x !== "" || x === "").join("\n");
  const buttons: InlineButton[][] = [];
  if (card) buttons.push([{ text: ctx.lang === "ru" ? "📋 Копировать номер" : "📋 Raqamni nusxalash", copy_text: { text: card } }]);
  buttons.push([{ text: ctx.lang === "ru" ? "📋 Копировать сумму" : "📋 Summani nusxalash", copy_text: { text: String(req?.amount ?? "") } }]);
  if (link?.startsWith("https://")) buttons.push([{ text: ctx.lang === "ru" ? "Открыть приложение оплаты" : "To‘lov ilovasini ochish", url: link }]);
  await ctx.reply(lines, { inline_keyboard: buttons });
  await ctx.save("await_receipt", { request: requestId });
  return ctx.reply(ctx.t.sendReceipt, { keyboard: [[{ text: ctx.b.cancel }]], resize_keyboard: true });
}

async function onReceipt(ctx: Ctx, m: TgMessage) {
  const requestId = ctx.session.data.request as string | undefined;
  if (!requestId) return startPayment(ctx);
  let fileId: string, uniqueId: string, mime: string, size: number | undefined, ext: string;
  if (m.photo?.length) {
    const p = m.photo[m.photo.length - 1];
    fileId = p.file_id; uniqueId = p.file_unique_id; mime = "image/jpeg"; size = p.file_size; ext = "jpg";
  } else if (m.document) {
    mime = m.document.mime_type ?? "";
    if (!["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(mime)) return ctx.reply(ctx.t.receiptBad);
    fileId = m.document.file_id; uniqueId = m.document.file_unique_id; size = m.document.file_size; ext = mime === "application/pdf" ? "pdf" : mime.split("/")[1];
  } else return ctx.reply(ctx.t.receiptBad);
  if (size && size > MAX_RECEIPT) return ctx.reply(ctx.t.receiptBad);

  const { bytes } = await ctx.deps.download(fileId);
  if (bytes.length > MAX_RECEIPT || bytes.length === 0) return ctx.reply(ctx.t.receiptBad);
  if (ext === "pdf" && bytes.subarray(0, 4).toString() !== "%PDF") return ctx.reply(ctx.t.receiptBad);
  const sha = createHash("sha256").update(bytes).digest("hex");
  const path = `${ctx.customer!.id}/${requestId}/${randomUUID()}.${ext}`;
  const up = await ctx.deps.sb.storage.from("receipts").upload(path, bytes, { contentType: mime });
  if (up.error) throw up.error;
  const { data, error } = await ctx.deps.sb.rpc("attach_receipt", { p_request_id: requestId, p_storage_path: path, p_sha256: sha, p_mime: mime, p_size: bytes.length, p_tg_unique_id: uniqueId });
  if (error) throw error;
  await ctx.save("menu", {}, true);
  return ctx.reply((data as { duplicate: boolean }).duplicate ? ctx.t.receiptDup + "\n\n" + ctx.t.receiptOk : ctx.t.receiptOk, ctx.menuKeyboard());
}

// ---------------------------------------------------------------------------
async function showSubscription(ctx: Ctx) {
  const apts = await ctx.apartments();
  if (!apts.length) return ctx.reply(ctx.t.noApartment, { inline_keyboard: [[{ text: ctx.t.addAddress, callback_data: "addaddr" }]] });
  const { data: subs } = await ctx.deps.sb.from("subscriptions").select("apartment_id, status, start_date, end_date, tariff:tariffs(name_uz, name_ru)").in("apartment_id", apts.map((a) => a.id)).neq("status", "cancelled");
  const today = tashkentToday();
  const parts = apts.map((a) => {
    const s = (subs ?? []).find((x) => x.apartment_id === a.id) as unknown as { status: string; start_date: string | null; end_date: string | null; tariff: { name_uz: string; name_ru: string } } | undefined;
    if (!s) return `🏠 ${escapeHtml(aptLabel(a))}\n${ctx.t.subNone}`;
    const left = s.end_date ? daysBetween(today, s.end_date) : null;
    return [`🏠 ${escapeHtml(aptLabel(a))}`, `${ctx.t.status[s.status] ?? s.status} · ${ctx.lang === "ru" ? s.tariff.name_ru : s.tariff.name_uz}`,
      s.end_date ? `📅 ${formatDate(s.start_date)} — ${formatDate(s.end_date)}` : "", s.status === "active" && left !== null ? ctx.t.daysLeft(Math.max(0, left + 1)) : ""].filter(Boolean).join("\n");
  });
  return ctx.reply(parts.join("\n\n"), { inline_keyboard: [[{ text: ctx.b.pay, callback_data: `apt:${apts[0].id}` }]] });
}

async function showAddress(ctx: Ctx) {
  const apts = await ctx.apartments();
  const text = apts.length ? apts.map((a) => `🏠 ${escapeHtml(aptLabel(a))}\nID: <code>${a.code}</code>`).join("\n\n") : ctx.t.noApartment;
  return ctx.reply(text, { inline_keyboard: [[{ text: ctx.t.addAddress, callback_data: "addaddr" }]] });
}

async function showToday(ctx: Ctx) {
  const apts = await ctx.apartments();
  if (!apts.length) return ctx.reply(ctx.t.noApartment);
  const { data } = await ctx.deps.sb.from("daily_tasks").select("status, completed_at").in("apartment_id", apts.map((a) => a.id)).eq("task_date", shiftDate());
  if (!data?.length) return ctx.reply(ctx.t.todayNone);
  return ctx.reply(data.map((x) => ctx.t.task[x.status] ?? x.status).join("\n"));
}

async function showServices(ctx: Ctx) {
  const apts = await ctx.apartments();
  if (!apts.length) return ctx.reply(ctx.t.noApartment);
  const { data } = await ctx.deps.sb.from("daily_tasks").select("task_date, status").in("apartment_id", apts.map((a) => a.id)).gte("task_date", addDays(tashkentToday(), -14)).order("task_date", { ascending: false }).limit(15);
  return ctx.reply((data ?? []).map((x) => `${formatDate(x.task_date)} — ${ctx.t.task[x.status] ?? x.status}`).join("\n") || ctx.t.todayNone);
}

async function showPayments(ctx: Ctx) {
  const { data } = await ctx.deps.sb.from("payment_requests").select("created_at, amount, status, reject_reason").eq("customer_id", ctx.customer!.id).order("created_at", { ascending: false }).limit(10);
  return ctx.reply((data ?? []).map((x) => `${formatDate(x.created_at)} — ${formatMoney(x.amount, ctx.lang)} — ${ctx.t.pay[x.status]}${x.reject_reason ? `\n   ${escapeHtml(x.reject_reason)}` : ""}`).join("\n") || "—");
}

async function showHelp(ctx: Ctx) {
  const { data } = await ctx.deps.sb.from("system_settings").select("value").eq("key", "company").single();
  const c = (data?.value ?? {}) as Record<string, string>;
  return ctx.reply([ctx.t.help, c.support_phone && `☎️ ${escapeHtml(c.support_phone)}`, c.support_telegram && `💬 ${escapeHtml(c.support_telegram)}`].filter(Boolean).join("\n"));
}
