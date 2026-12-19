# ECO SERVICE

**Chiqindini eshigingizdan olib ketamiz.**

Toshkentdagi xonadonlardan har kecha 22:00 dan keyin chiqindi olib ketish xizmatini boshqarish tizimi: admin paneli, CRM, operatsiya, moliya, ishchi mobil paneli, mijozlar uchun Telegram bot va Mini App. Hammasi bitta Supabase bazasida, real vaqtda ishlaydi.

| Qism | Manzil | Kim uchun |
|---|---|---|
| Boshqaruv paneli | `/dashboard` va boshqalar | Super admin, tijorat, operatsion, moliya menejerlari |
| Ishchi paneli (PWA) | `/worker` | Xizmat xodimlari (telefon) |
| Telegram bot | `/api/telegram/webhook` | Mijozlar |
| Mini App | `/miniapp` | Mijozlar (Telegram ichida) |
| Cron | `/api/cron/<job>` | Vercel Cron |

Stack: Next.js 16 (App Router, TypeScript), Tailwind CSS v4, Radix/shadcn uslubidagi komponentlar, Supabase (Postgres, Auth, Storage, Realtime), Telegram Bot API, Vercel. Vaqt zonasi `Asia/Tashkent`, valyuta UZS, tillar o‘zbek (asosiy) va rus.

Arxitektura tafsilotlari: [Architecture.md](./Architecture.md). Bosqichlar va qolgan ishlar: [TASKS.md](./TASKS.md).

---

## 1. Lokal ishga tushirish (test muhiti)

Kerak: Node.js 22+, Docker, Git.

```bash
npm install
npx supabase start            # lokal Postgres + Auth + Storage (Docker)
cp .env.example .env.local    # `npx supabase status` bergan kalitlarni yozing
npx supabase db reset         # barcha migratsiyalarni noldan qo‘llaydi
npm run seed:demo             # demo ma'lumotlar (faqat APP_ENV != production)
npm run dev                   # http://localhost:3000
```

Demo loginlar (parol `EcoDemo2026!`):

| Rol | Email |
|---|---|
| Super admin | admin@demo.ecoservice.uz |
| Tijorat menejeri | sales@demo.ecoservice.uz |
| Operatsion menejer | ops@demo.ecoservice.uz |
| Moliya | finance@demo.ecoservice.uz |
| Ishchilar | worker1…worker4@demo.ecoservice.uz |
| Zaxira ishchi | reserve@demo.ecoservice.uz |

Demo ma'lumotlar `is_demo = true` bilan belgilangan va haqiqiy ma'lumotlardan ajralib turadi: 2 tuman, 3 turar-joy majmuasi, 5 bino, 400 xonadon, 4 ishchi + 1 zaxira, abonementlar, to‘lovlar, cheklar, vazifalar, davomat, xarajatlar, CRM lidlar, shikoyatlar.

## 2. Tekshiruvlar

```bash
npm run lint          # ESLint
npm run typecheck     # tsc --noEmit
npm test              # vitest: unit + lokal Supabase'ga qarshi to‘liq oqim testi
npm run build         # production build
BASE_URL=http://localhost:3000 node scripts/smoke.mjs   # barcha rollar × barcha sahifalar, desktop + mobil
```

`tests/integration/flow.test.ts` faqat lokal Supabase ishlayotganda ishlaydi (production URL'da o‘zini o‘tkazib yuboradi). U quyidagilarni tekshiradi: bot orqali ro‘yxatdan o‘tish, chek yuklash, moliya tasdiqlashi abonementni faollashtirishi, ikki marta tasdiqlash va takroriy tranzaksiya rad etilishi, vazifalarning bir marta yaratilishi, ishchilar izolyatsiyasi (RLS), QR + rasm bilan bajarish, offline navbatning takroriy yuborilishi, muddati o‘tgan abonementning serverda bloklanishi, muddatidan oldin uzaytirish, KPI va P&L, bloklangan foydalanuvchi, eslatmalarning idempotentligi.

## 3. Production'ga chiqarish (ruxsat bilan)

> Production deploy va har qanday destruktiv migratsiyadan oldin egasining ruxsati olinadi.

1. **Supabase**: alohida `eco-service` loyihasi yarating. Migratsiyalarni qo‘llang: `npx supabase link --project-ref <ref>` va `npx supabase db push` (yoki `supabase/migrations/` dagi fayllarni tartib bilan SQL Editor'da ishga tushiring). Auth → Email signup **o‘chiq** bo‘lsin (xodimlarni admin yaratadi).
2. **Birinchi super admin**: Supabase Auth'da foydalanuvchi yarating, keyin SQL Editor'da:
   ```sql
   insert into public.users(id, email, full_name, role)
   select id, email, 'Ism Familiya', 'super_admin' from auth.users where email = 'siz@misol.uz';
   ```
3. **Vercel**: GitHub repo'ni import qiling, `.env.example` dagi o‘zgaruvchilarni Production muhitiga kiriting (`APP_ENV=production`, `APP_URL=https://...`). `vercel.json` dagi cron'lar avtomatik ulanadi.
4. **Telegram bot**: @BotFather'da bot oching, tokenni Vercel'ga `TELEGRAM_BOT_TOKEN` sifatida qo‘ying. Keyin panelda **Sozlamalar → Telegram webhook'ni ulash** tugmasini bosing. Mini App uchun BotFather'da `/newapp` yoki Menu Button'ga `https://<domen>/miniapp` ni bering.
5. **To‘lov rekvizitlari**: **Sozlamalar** sahifasida karta/hisob raqamlari, Click/Payme havolalari kiritiladi.

Maxfiy kalitlar (`SUPABASE_SERVICE_ROLE_KEY`, `TELEGRAM_BOT_TOKEN`, `CRON_SECRET`, `SESSION_SECRET`) faqat serverda ishlatiladi (`server-only`) va brauzerga hech qachon chiqmaydi.

## 4. Cron jadvali (Toshkent vaqti)

| Vaqt | Ish | Nima qiladi |
|---|---|---|
| 10:00 | `expiry-reminders` | muddati o‘tganlarni `expired` qiladi, 3 va 1 kun qolganlarga eslatma |
| 21:30 | `evening-reminders` | bugun xizmat bor mijozlarga “chiqindini qo‘ying” eslatmasi |
| 22:00 | `daily-tasks` | kechki smena vazifalarini yaratadi |
| 22:30 | `absent-check` | ishga kelmagan ishchilarni operatsion menejerga bildiradi |

Hammasi idempotent: qayta ishga tushirilsa takror yozuv yaratmaydi.

## 5. GitHub → Telegram xabarlari

`.github/workflows/telegram-notify.yml` har bir `main` push va PR haqida guruhga xabar yuboradi. Repo **Settings → Secrets and variables → Actions** ga `TELEGRAM_NOTIFY_BOT_TOKEN` va `TELEGRAM_NOTIFY_CHAT_ID` qo‘shing.
