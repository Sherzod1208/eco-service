# ECO SERVICE — Arxitektura

## 1. Umumiy ko‘rinish

```
 Mijoz (Telegram) ──► Bot webhook ─┐
 Mijoz (Mini App) ──► /api/miniapp ┤
 Ishchi (PWA)     ──► server actions ├─► Supabase Postgres (RLS + SQL funksiyalar) ◄─ Realtime ─► panellar
 Menejerlar (web) ──► server actions ┤        │
 Vercel Cron      ──► /api/cron/*  ──┘        └─► Storage (receipts, task-photos, documents — private)
                                    notifications navbati ──► Telegram sendMessage
```

* **Bitta manba**: barcha panellar, bot va Mini App bitta Postgres bazasidan foydalanadi. Biznes qoidalar SQL funksiyalarda (`security definer`) bitta tranzaksiya ichida bajariladi, shuning uchun qaysi kanal chaqirmasin natija bir xil.
* **Next.js 16 App Router**, barcha sahifalar dinamik (server-rendered). Mutatsiyalar server actions orqali. `src/proxy.ts` Supabase sessiyasini yangilaydi va kirmaganlarni `/login` ga yo‘naltiradi.
* **Realtime**: `daily_tasks`, `payment_requests`, `notifications`, `attendance`, `complaints`, `subscriptions` jadvallari Supabase Realtime'ga ulangan. Panellar o‘zgarishda avtomatik yangilanadi.

## 2. Papkalar

| Yo‘l | Tarkib |
|---|---|
| `supabase/migrations/` | sxema, RLS, biznes funksiyalar, standart sozlamalar |
| `supabase/demo/demo_data.sql` | demo ma'lumotlar (`is_demo = true`) |
| `src/app/(panel)/` | admin/menejer sahifalari |
| `src/app/worker/` | ishchi mobil ilovasi (offline navbat, QR skaner) |
| `src/app/miniapp/` | Telegram Mini App |
| `src/app/api/` | webhook, cron, export, Mini App sessiyasi |
| `src/lib/telegram/` | bot holat mashinasi, matnlar, initData tekshiruvi |
| `src/lib/` | auth, i18n, formatlash, xatolar, eksport, hisobotlar |
| `tests/` | unit va integratsion testlar |
| `scripts/` | demo seed, smoke test, skrinshot |

## 3. Ma'lumotlar modeli

Geografiya: `districts → mahallas → residential_complexes → buildings → entrances → apartments`. Shahar darajasi `system_settings.company.city` da.

* **apartments**: noyob `code` (ES-000123), noyob `qr_token`, `assigned_worker_id`, `assigned_manager_id`. `(building_id, number)` noyob, shuning uchun bitta xonadon ikki marta yaratilmaydi.
* **apartment_members**: bitta xonadonga bir nechta oila a'zosi (bitta `is_owner`). Abonement va vazifa xonadonga bog‘langan, shuning uchun oila a'zolari ko‘p bo‘lsa ham takrorlanmaydi.
* **subscriptions**: xonadon uchun bitta faol yozuv (`status <> 'cancelled'` bo‘yicha partial unique index). Statuslar: `pending_payment, active, paused, expired, cancelled`.
* **payment_requests → payment_receipts → payments → income_records**: so‘rov, chek (sha256 + Telegram `file_unique_id` bilan takror aniqlash), tasdiqlangan to‘lov (`(method, lower(transaction_ref))` noyob), daromad (xizmat davri bilan).
* **daily_tasks**: `(apartment_id, task_date)` noyob. `task_status_history.client_op_id` noyob (offline takror yuborishdan himoya). `task_photos` (sha256, shubhali belgisi).
* **attendance** `(employee_id, work_date)` noyob, **kpi_records** `(employee_id, period_month)` noyob, **payroll**, **expenses**, **notifications** (`dedupe_key` noyob), **audit_logs**, **job_runs**.
* Moliyaviy va audit jadvallarini o‘chirish trigger bilan taqiqlangan (`forbid_delete`), `payments` va `audit_logs` ni o‘zgartirish ham taqiqlangan. Xarajat o‘chirilmaydi, `is_void` bilan bekor qilinadi.

## 4. Xavfsizlik

* **RLS hamma jadvalda yoqilgan va FORCE qilingan.** `anon` roli hech narsaga kira olmaydi.
* Rollar: `super_admin, commercial_manager, operations_manager, finance_manager, worker`. Yordamchi funksiyalar: `current_app_role()` (faqat `is_active` foydalanuvchi uchun), `has_role()`, `is_staff()`, `current_employee_id()`, `require_role()`.
* Ishchi faqat o‘ziga biriktirilgan xonadonlar, o‘z vazifalari, rasmlari, davomati, KPI va oyligini ko‘radi. Mijozlarning shaxsiy ma'lumotlari ishchilarga ochilmaydi.
* Moliya jadvallari faqat `super_admin` va `finance_manager` uchun.
* Bloklangan foydalanuvchi: `users.is_active = false`. Login rad etiladi, mavjud sessiyada ham RLS hech narsa qaytarmaydi (test bilan tasdiqlangan).
* Service-role kaliti va bot tokeni faqat `server-only` modullarda. Telegram webhook `X-Telegram-Bot-Api-Secret-Token` bilan, Mini App `initData` HMAC bilan tekshiriladi, keyin 12 soatlik imzolangan cookie (jose) beriladi. Cron `Bearer CRON_SECRET` (timing-safe taqqoslash).
* Rate limit: login va bot xabarlari (`hit_rate_limit`).
* Storage bucket'lar private. Fayllar qisqa muddatli signed URL orqali ochiladi. Ishchi rasmlarni faqat o‘z papkasiga (`<employee_id>/...`) yuklay oladi.
* Audit: muhim jadvallardagi har bir o‘zgarish `audit_logs` ga trigger orqali yoziladi (kim, qachon, oldin/keyin).

## 5. Asosiy jarayonlar

### Ro‘yxatdan o‘tish (bot)
til → telefon (faqat o‘z kontakti) → majmua → bino → pod’yezd → qavat → xonadon raqami → tarif → shartlar → to‘lov usuli. `bot_register_apartment` xonadonni topadi yoki yaratadi va pod’yezdga biriktirilgan ishchini meros qilib oladi. Holat `bot_sessions` da saqlanadi.

### Qo‘lda to‘lov
1. `create_payment_request`: xonadon uchun faqat bitta `pending` so‘rov bo‘ladi va `pending_payment` abonement ochiladi.
2. Mijozga rekvizitlar nusxa olish tugmalari bilan yuboriladi. Chek (rasm yoki PDF, 10 MB gacha, PDF sarlavhasi tekshiriladi) `attach_receipt` orqali biriktiriladi va takror cheklar belgilanadi. Moliyaga xabar ketadi.
3. Moliya bank tushumini tekshiradi va `approve_payment_request` ni chaqiradi. U qatorlarni qulflaydi, chek borligini, tranzaksiya raqamini (≥ 4 belgi, takrorlanmasligini) tekshiradi. Keyin abonementni faollashtiradi yoki uzaytiradi (muddatidan oldin to‘lansa yangi davr `end_date + 1` dan boshlanadi), `payments` va `income_records` yozadi, audit qiladi va mijozga xabar navbatga qo‘yadi. Hammasi bitta tranzaksiyada. Ikkinchi tasdiqlash `already_processed` bilan rad etiladi.
4. Rad etish (`reject_payment_request`) sabab bilan bo‘ladi va mijozga yuboriladi.
5. Click/Payme API keyin qo‘shilishi uchun `payment_method` enum va `payments.transaction_ref` tayyor: webhook xuddi shu `approve` mantiqini service-role bilan chaqiradi.

### Kunlik sikl
* 21:30 `queue_evening_reminders`, 22:00 `generate_daily_tasks` (tarif chastotasi: har kuni, kunora va h.k. `apartments_due()` da), 22:30 `flag_absent_workers`.
* Smena sanasi: 12:00 dan oldingi vaqt oldingi kunning kechki smenasiga tegishli (`shift_date()`, TS'da `shiftDate()`).
* Ishchi: `worker_check_in`, keyin vazifalar bino, pod’yezd va qavat bo‘yicha tartiblanadi. `complete_task`:
  egalik, davomat, **serverda abonementni qayta tekshirish** (faol emas bo‘lsa vazifa `blocked`), “bajarildi” uchun QR mos kelishi va rasm majburiy. Rasm xeshi takrorlansa yoki olingan vaqti eski bo‘lsa “shubhali” deb belgilanadi va menejerga boradi. `client_op_id` bilan idempotent.
* Offline: vazifalar IndexedDB'da keshlanadi, amallar navbatga yoziladi va internet qaytganda yuboriladi. Server takrorni tanib oladi.
* Ishchi kelmasa operatsion menejer `reassign_tasks` bilan vazifalarni zaxira ishchiga o‘tkazadi.

### KPI va oylik
`calculate_kpi(month)`: ishchi uchun xizmatlari kamida `min_completion_rate`% to‘g‘ri bajarilgan (shubhali bo‘lmagan `done` yoki `not_placed`) xonadonlar soni × stavka. Operatsion menejer uchun oy davomida to‘langan xizmat davri bo‘lgan biriktirilgan xonadonlar × stavka. Qoidalar `kpi_rules` da tahrirlanadi. Keyingi bosqichlar: tuzatish (izoh bilan), tasdiqlash (oylik yaratiladi), to‘langanini belgilash (xarajat sifatida yoziladi). Tasdiqlangan yozuv qayta hisoblanmaydi.

### Moliya hisobotlari
`pnl_report` ikki ko‘rinish beradi: **kassa** (pul tushgan sana bo‘yicha) va **hisoblangan daromad** (xizmat davriga kunlar bo‘yicha taqsimlangan). Xarajatlar toifa bo‘yicha. Excel (exceljs) va PDF (pdfkit, kirill shrifti bilan) eksport RLS ostida.

## 6. Bildirishnomalar
Har bir hodisa avval `notifications` jadvaliga `dedupe_key` bilan yoziladi, keyin `dispatchNotifications()` (server action'dan keyin `after()` yoki cron) Telegram'ga yuboradi: 3 martagacha urinadi, 24 soatdan eski xabarni o‘tkazib yuboradi. Shu sababli takroriy cron yoki qayta urinish mijozga ikki marta xabar yubormaydi.

## 7. Tipik muammolar va yechimlar

| Muammo | Yechim |
|---|---|
| Ikki marta tasdiqlangan to‘lov | qator qulfi + status tekshiruvi + `payment_request_id` noyob |
| Bitta bank tranzaksiyasi ikki chekka | `(method, lower(transaction_ref))` noyob indeks |
| Bir chek qayta yuborilishi | sha256 va `file_unique_id` bo‘yicha takror belgisi |
| Cron ikki marta ishga tushdi | `(apartment_id, task_date)` noyob, `dedupe_key` |
| Telefonda internet yo‘q | IndexedDB navbati + `client_op_id` |
| Ishchi xizmat ko‘rsatmasdan “bajarildi” bosdi | QR mosligi + rasm + xesh/vaqt tekshiruvi + menejer ko‘rigi |
| Abonement smena paytida tugadi | `complete_task` serverda qayta tekshiradi va `blocked` qiladi |
| Ishchi kelmadi | 22:30 ogohlantirish + zaxira ishchiga ko‘chirish |
| Bir xonadonda bir necha oila a'zosi | `apartment_members`, abonement va vazifa xonadonda |
| Ishchi boshqa xonadonlarni ko‘rishi | RLS, faqat o‘ziga biriktirilganlar |
| Ishdan ketgan xodim | `set_user_blocked`: login va RLS darhol yopiladi |
| Muddatidan oldin to‘lov | yangi davr qolgan kunlardan keyin boshlanadi |
| Ishchi yuklamasi | `workload_limit` (400) `assign_employee` da tekshiriladi |
| Moliyaviy yozuvni o‘chirish | triggerlar taqiqlaydi, faqat `is_void` va audit |
