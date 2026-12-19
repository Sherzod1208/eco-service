/**
 * End-to-end acceptance flow against the LOCAL Supabase stack (npx supabase start + npm run seed:demo).
 * Skipped automatically when the local stack is not reachable. Never point this at production.
 */
import { readFileSync, existsSync } from "node:fs";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { handleUpdate, type BotDeps, type TgUpdate } from "@/lib/telegram/bot";
import { shiftDate, tashkentToday } from "@/lib/format";

for (const f of [".env.local", ".env"]) {
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const PASSWORD = process.env.DEMO_PASSWORD ?? "EcoDemo2026!";
const isLocal = /^http:\/\/(127\.0\.0\.1|localhost)/.test(URL_) && process.env.APP_ENV !== "production";
const reachable = isLocal && (await fetch(URL_ + "/auth/v1/health", { headers: { apikey: ANON } }).then((r) => r.ok).catch(() => false));

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = () => createClient(URL_, SERVICE, opts);
async function login(email: string) {
  const c = createClient(URL_, ANON, opts);
  const { error } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`${email}: ${error.message}`);
  return c;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped test rows
const ok = (r: { data: unknown; error: unknown }): any => { if (r.error) throw r.error; if (r.data == null) throw new Error("no data"); return r.data; };
const noErr = (r: { error: unknown }) => { if (r.error) throw r.error; };

describe.skipIf(!reachable)("ECO SERVICE acceptance flow (local Supabase)", () => {
  let sb: SupabaseClient;
  let finance: SupabaseClient;
  let superAdmin: SupabaseClient;
  const sent: { chatId: number; text: string; markup?: unknown }[] = [];
  const tgId = 7_000_000_000 + randomInt(1_000_000);
  const phone = "+99877" + randomInt(1_000_000, 9_999_999);
  const aptNumber = String(randomInt(1000, 9999));
  let complexId = "", buildingId = "", tariffId = "", apartmentId = "", customerId = "", requestId = "";
  let workerEmail = "", qrToken = "", taskId = "";
  let updateId = 1;

  const deps = (): BotDeps => ({
    sb,
    send: async (chatId, text, markup) => { sent.push({ chatId, text, markup }); },
    answer: async () => undefined,
    download: async () => ({ bytes: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), randomBytes(2048)]), path: "x.jpg" }),
    appUrl: "http://localhost:3000",
  });
  const from = { id: tgId, first_name: "Test", last_name: "Mijoz", language_code: "uz" };
  const chat = { id: tgId, type: "private" };
  const msg = (extra: object): TgUpdate => ({ update_id: updateId++, message: { message_id: updateId, chat, from, ...extra } });
  const cb = (data: string): TgUpdate => ({ update_id: updateId++, callback_query: { id: String(updateId), from, data, message: { message_id: 1, chat } } });

  beforeAll(async () => {
    sb = admin();
    finance = await login("finance@demo.ecoservice.uz");
    superAdmin = await login("admin@demo.ecoservice.uz");
    // a demo building whose entrance 1 already has a worker
    const apt = ok(await sb.from("apartments").select("building_id, assigned_worker_id, building:buildings(complex_id)")
      .eq("is_demo", true).not("assigned_worker_id", "is", null).limit(1).single()) as unknown as
      { building_id: string; assigned_worker_id: string; building: { complex_id: string } };
    buildingId = apt.building_id; complexId = apt.building.complex_id;
    tariffId = ok(await sb.from("tariffs").select("id").eq("type", "daily").eq("is_active", true).order("price").limit(1).single()).id;
  });

  afterAll(async () => {
    // test customers are marked so they can be found; financial rows are immutable by design and stay.
    if (customerId) await sb.from("customers").update({ notes: "integration-test" }).eq("id", customerId);
  });

  it("registers a customer through the Telegram bot", async () => {
    await handleUpdate(msg({ text: "/start" }), deps());
    expect(JSON.stringify(sent.at(-1)?.markup)).toContain("lang:uz");
    await handleUpdate(cb("lang:uz"), deps());
    await handleUpdate(msg({ contact: { phone_number: phone.slice(1), user_id: tgId } }), deps());
    const c = ok(await sb.from("customers").select("id").eq("telegram_id", tgId).single());
    customerId = c.id;
    expect(JSON.stringify(sent.at(-1)?.markup)).toContain(`cx:${complexId}`);
    await handleUpdate(cb(`cx:${complexId}`), deps());
    await handleUpdate(cb(`bd:${buildingId}`), deps());
    await handleUpdate(cb("en:1"), deps());
    await handleUpdate(cb("fl:1"), deps());
    await handleUpdate(msg({ text: aptNumber }), deps());
    const m = ok(await sb.from("apartment_members").select("apartment_id, is_owner").eq("customer_id", customerId).single());
    apartmentId = m.apartment_id;
    expect(m.is_owner).toBe(true);
    expect(JSON.stringify(sent.at(-1)?.markup)).toContain(`tf:${tariffId}:${apartmentId}`);
  });

  it("does not create duplicate members when the same person registers again", async () => {
    const { error } = await sb.rpc("bot_register_apartment", { p_customer_id: customerId, p_building_id: buildingId, p_entrance_number: 1, p_floor: 1, p_number: aptNumber });
    expect(error).toBeNull();
    const rows = ok(await sb.from("apartment_members").select("customer_id").eq("apartment_id", apartmentId));
    expect(rows).toHaveLength(1);
  });

  it("creates a payment request with requisites and accepts a receipt", async () => {
    await handleUpdate(cb(`tf:${tariffId}:${apartmentId}`), deps());
    await handleUpdate(cb("agree"), deps());
    await handleUpdate(cb("pm:click_transfer"), deps());
    const req = ok(await sb.from("payment_requests").select("id, status, amount").eq("apartment_id", apartmentId).single());
    requestId = req.id;
    expect(req.status).toBe("pending");
    expect(sent.some((s) => JSON.stringify(s.markup ?? "").includes("copy_text"))).toBe(true);
    await handleUpdate(msg({ photo: [{ file_id: "f1", file_unique_id: "u-" + tgId, width: 800, height: 1200, file_size: 2051 }] }), deps());
    const receipts = ok(await sb.from("payment_receipts").select("id, file_sha256").eq("payment_request_id", requestId));
    expect(receipts).toHaveLength(1);
    expect(receipts[0].file_sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("rejects a PDF receipt that is not really a PDF", async () => {
    const before = sent.length;
    await handleUpdate(msg({ document: { file_id: "f2", file_unique_id: "u2-" + tgId, mime_type: "application/pdf", file_size: 2051 } }), deps());
    expect(sent.length).toBeGreaterThan(before);
    const receipts = ok(await sb.from("payment_receipts").select("id").eq("payment_request_id", requestId));
    expect(receipts).toHaveLength(1);
  });

  it("finance approval activates the subscription exactly once", async () => {
    const worker = await login("worker1@demo.ecoservice.uz");
    const denied = await worker.rpc("approve_payment_request", { p_request_id: requestId, p_transaction_ref: "TX-NOPE" });
    expect(denied.error).not.toBeNull();

    const ref = "TEST-" + randomInt(1e9);
    const r = await finance.rpc("approve_payment_request", { p_request_id: requestId, p_transaction_ref: ref });
    expect(r.error).toBeNull();
    const sub = ok(await sb.from("subscriptions").select("status, start_date, end_date").eq("apartment_id", apartmentId).single());
    expect(sub.status).toBe("active");
    const pay = ok(await sb.from("payments").select("id, approved_by").eq("payment_request_id", requestId).single());
    expect(pay.approved_by).toBeTruthy();
    const inc = ok(await sb.from("income_records").select("id").eq("payment_id", pay.id));
    expect(inc).toHaveLength(1);

    const again = await finance.rpc("approve_payment_request", { p_request_id: requestId, p_transaction_ref: ref + "X" });
    expect(again.error?.message).toContain("already_processed");
    const payments = ok(await sb.from("payments").select("id").eq("payment_request_id", requestId));
    expect(payments).toHaveLength(1);

    // a second request with the same bank transaction must be refused
    const apt2 = ok(await sb.rpc("bot_register_apartment", { p_customer_id: customerId, p_building_id: buildingId, p_entrance_number: 1, p_floor: 1, p_number: String(Number(aptNumber) + 1) })) as string;
    const req2 = ok(await sb.rpc("create_payment_request", { p_customer_id: customerId, p_apartment_id: apt2, p_tariff_id: tariffId, p_method: "click_transfer", p_comment: null })) as string;
    const sha = createHash("sha256").update(randomBytes(64)).digest("hex");
    ok(await sb.rpc("attach_receipt", { p_request_id: req2, p_storage_path: `${customerId}/${req2}/r.jpg`, p_sha256: sha, p_mime: "image/jpeg", p_size: 64, p_tg_unique_id: null }));
    const dup = await finance.rpc("approve_payment_request", { p_request_id: req2, p_transaction_ref: ref.toLowerCase() });
    expect(dup.error?.message).toContain("duplicate_transaction");
    // payments, receipts and audit log cannot be deleted
    const del = await sb.from("payments").delete().eq("id", pay.id);
    expect(del.error).not.toBeNull();
  });

  it("generates tonight's task once, assigned to the entrance worker", async () => {
    const day = shiftDate();
    const sub = ok(await sb.from("subscriptions").select("id, start_date").eq("apartment_id", apartmentId).single());
    if (sub.start_date > day) await sb.from("subscriptions").update({ start_date: day }).eq("id", sub.id); // before-noon runs
    const first = await sb.rpc("generate_daily_tasks", { p_date: day });
    expect(first.error).toBeNull();
    const second = await sb.rpc("generate_daily_tasks", { p_date: day });
    expect(second.error).toBeNull();
    const tasks = ok(await sb.from("daily_tasks").select("id, employee_id").eq("apartment_id", apartmentId).eq("task_date", day));
    expect(tasks).toHaveLength(1);
    taskId = tasks[0].id;
    const emp = ok(await sb.from("employees").select("user:users(email)").eq("id", tasks[0].employee_id).single()) as unknown as { user: { email: string } };
    workerEmail = emp.user.email;
    qrToken = ok(await sb.from("apartments").select("qr_token").eq("id", apartmentId).single()).qr_token;
  });

  it("isolates workers: another worker cannot see this apartment or task", async () => {
    const others = ["worker1", "worker2", "worker3", "worker4"].map((w) => `${w}@demo.ecoservice.uz`).filter((e) => e !== workerEmail);
    const other = await login(others[0]);
    const a = ok(await other.from("apartments").select("id").eq("id", apartmentId));
    const t = ok(await other.from("daily_tasks").select("id").eq("id", taskId));
    const c = ok(await other.from("customers").select("id").eq("id", customerId));
    expect(a).toHaveLength(0);
    expect(t).toHaveLength(0);
    expect(c).toHaveLength(0);
    const hijack = await other.rpc("complete_task", { p_task_id: taskId, p_action: "not_placed" });
    expect(hijack.error).not.toBeNull();
  });

  it("worker completes the task with QR and photo; customer is notified once", async () => {
    const w = await login(workerEmail);
    ok(await w.rpc("worker_check_in", {}));
    const empId = ok(await w.rpc("current_employee_id")) as string;

    const wrongQr = await w.rpc("complete_task", { p_task_id: taskId, p_action: "done", p_qr_token: "wrong" });
    expect(wrongQr.error?.message).toContain("qr_mismatch");
    const noPhoto = await w.rpc("complete_task", { p_task_id: taskId, p_action: "done", p_qr_token: qrToken });
    expect(noPhoto.error?.message).toContain("photo_required");

    const photo = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), randomBytes(4096)]);
    const path = `${empId}/${taskId}.jpg`;
    const up = await w.storage.from("task-photos").upload(path, photo, { contentType: "image/jpeg", upsert: true });
    expect(up.error).toBeNull();
    const sha = createHash("sha256").update(photo).digest("hex");
    const op = "op-" + randomInt(1e9);
    const args = { p_task_id: taskId, p_action: "done", p_qr_token: qrToken, p_photo_path: path, p_photo_sha256: sha, p_photo_size: photo.length, p_client_op_id: op, p_client_time: new Date().toISOString() };
    const done = ok(await w.rpc("complete_task", args)) as { ok: boolean; status: string; suspicious: boolean };
    expect(done).toMatchObject({ ok: true, status: "done", suspicious: false });
    // the offline queue replays the same operation: no error, no second history row
    const replay = ok(await w.rpc("complete_task", args)) as { duplicate?: boolean };
    expect(replay.duplicate).toBe(true);
    const hist = ok(await sb.from("task_status_history").select("id").eq("client_op_id", op));
    expect(hist).toHaveLength(1);
    const notes = ok(await sb.from("notifications").select("id, type").eq("customer_id", customerId).eq("type", "service_done"));
    expect(notes).toHaveLength(1);
  });

  it("an expired subscription blocks the service on the server", async () => {
    const w = await login(workerEmail);
    const apt2 = ok(await sb.from("apartments").select("id, qr_token").eq("building_id", buildingId).eq("number", String(Number(aptNumber) + 1)).single());
    const req2 = ok(await sb.from("payment_requests").select("id").eq("apartment_id", apt2.id).eq("status", "pending").single());
    ok(await finance.rpc("approve_payment_request", { p_request_id: req2.id, p_transaction_ref: "TEST-" + randomInt(1e9) }));
    const day = shiftDate();
    const sub = ok(await sb.from("subscriptions").select("id, start_date").eq("apartment_id", apt2.id).single());
    if (sub.start_date > day) await sb.from("subscriptions").update({ start_date: day }).eq("id", sub.id);
    ok(await sb.rpc("generate_daily_tasks", { p_date: day }));
    const task = ok(await sb.from("daily_tasks").select("id").eq("apartment_id", apt2.id).eq("task_date", day).single());
    // the subscription runs out after the task list was downloaded to the phone
    await sb.from("subscriptions").update({ status: "expired" }).eq("id", sub.id);
    const r = ok(await w.rpc("complete_task", { p_task_id: task.id, p_action: "not_placed" })) as { ok: boolean; error?: string };
    expect(r).toMatchObject({ ok: false, error: "subscription_inactive" });
    const t = ok(await sb.from("daily_tasks").select("status").eq("id", task.id).single());
    expect(t.status).toBe("blocked");
  });

  it("early renewal keeps the remaining days", async () => {
    const before = ok(await sb.from("subscriptions").select("end_date").eq("apartment_id", apartmentId).single());
    const req = ok(await sb.rpc("create_payment_request", { p_customer_id: customerId, p_apartment_id: apartmentId, p_tariff_id: tariffId, p_method: "payme_transfer", p_comment: null })) as string;
    const sha = createHash("sha256").update(randomBytes(64)).digest("hex");
    ok(await sb.rpc("attach_receipt", { p_request_id: req, p_storage_path: `${customerId}/${req}/r.jpg`, p_sha256: sha, p_mime: "image/jpeg", p_size: 64, p_tg_unique_id: null }));
    ok(await finance.rpc("approve_payment_request", { p_request_id: req, p_transaction_ref: "TEST-" + randomInt(1e9) }));
    const after = ok(await sb.from("subscriptions").select("status, end_date").eq("apartment_id", apartmentId).single());
    expect(after.status).toBe("active");
    const tariff = ok(await sb.from("tariffs").select("duration_days").eq("id", tariffId).single());
    const diff = (Date.parse(after.end_date) - Date.parse(before.end_date)) / 86400000;
    expect(diff).toBe(tariff.duration_days);
  });

  it("calculates KPI and a P&L that separates cash from service-period revenue", async () => {
    const month = tashkentToday().slice(0, 7) + "-01";
    const n = await superAdmin.rpc("calculate_kpi", { p_month: month });
    expect(n.error).toBeNull();
    expect(Number(n.data)).toBeGreaterThan(0);
    const pnl = await finance.rpc("pnl_report", { p_from: month, p_to: tashkentToday() });
    expect(pnl.error).toBeNull();
    const s = JSON.stringify(pnl.data);
    expect(s).toMatch(/cash/);
    expect(s).toMatch(/accrued|revenue/);
  });

  it("a blocked user loses access even with a valid session", async () => {
    const email = `blocked-${randomInt(1e9)}@test.ecoservice.uz`;
    const created = ok(await sb.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true })) as { user: { id: string } };
    noErr(await sb.from("users").insert({ id: created.user.id, email, full_name: "Blok Test", role: "finance_manager", is_demo: true }));
    const u = await login(email);
    expect(ok(await u.from("payments").select("id").limit(1))).toHaveLength(1);
    noErr(await superAdmin.rpc("set_user_blocked", { p_user_id: created.user.id, p_blocked: true, p_reason: "test" }));
    expect(ok(await u.from("payments").select("id").limit(1))).toHaveLength(0);
  });

  it("reminder jobs are idempotent", async () => {
    const a = await sb.rpc("queue_expiry_reminders");
    expect(a.error).toBeNull();
    const count1 = (await sb.from("notifications").select("id", { count: "exact", head: true })).count;
    await sb.rpc("queue_expiry_reminders");
    const count2 = (await sb.from("notifications").select("id", { count: "exact", head: true })).count;
    expect(count2).toBe(count1);
  });
});
