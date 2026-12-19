-- ECO SERVICE — reference data, default settings, realtime publication.
-- This is production-safe configuration (no demo data). Demo data lives in supabase/seed.sql.

insert into public.roles(code, name_uz, name_ru, description) values
  ('super_admin', 'Super Admin', 'Супер админ', 'Barcha jarayonlarni boshqaradi'),
  ('commercial_manager', 'Tijorat menejeri', 'Коммерческий менеджер', 'Mijoz jalb qilish, CRM, shartnomalar'),
  ('operations_manager', 'Operatsion menejer', 'Операционный менеджер', 'Xodimlar, davomat, sifat nazorati'),
  ('finance_manager', 'Moliya va administratsiya', 'Финансы и администрация', 'To''lovlar, oylik, hisobotlar'),
  ('worker', 'Xizmat xodimi', 'Сотрудник службы', 'Chiqindilarni yig''ish');

insert into public.permissions(code, description) values
  ('users.manage', 'Foydalanuvchi va xodim loginlarini boshqarish'),
  ('tariffs.manage', 'Tariflarni boshqarish'),
  ('kpi.manage', 'KPI qoidalarini o''zgartirish'),
  ('payments.review', 'To''lovlarni tasdiqlash/rad etish'),
  ('payments.view', 'To''lovlarni ko''rish'),
  ('crm.manage', 'CRM va potensial mijozlar'),
  ('geo.manage', 'Hududlar, binolar, xonadonlar'),
  ('ops.manage', 'Xodimlarni biriktirish, davomat, vazifalar'),
  ('complaints.manage', 'Shikoyatlarni hal qilish'),
  ('finance.manage', 'Daromad, xarajat, oylik, P&L'),
  ('documents.manage', 'Shartnoma va hujjatlar'),
  ('reports.view', 'Hisobotlar'),
  ('audit.view', 'Audit log'),
  ('settings.manage', 'Tizim sozlamalari'),
  ('worker.app', 'Xodim mobil paneli');

insert into public.role_permissions(role, permission) values
  ('commercial_manager', 'crm.manage'), ('commercial_manager', 'geo.manage'),
  ('commercial_manager', 'documents.manage'), ('commercial_manager', 'reports.view'),
  ('commercial_manager', 'complaints.manage'),
  ('operations_manager', 'ops.manage'), ('operations_manager', 'geo.manage'),
  ('operations_manager', 'complaints.manage'), ('operations_manager', 'reports.view'),
  ('finance_manager', 'payments.review'), ('finance_manager', 'payments.view'),
  ('finance_manager', 'finance.manage'), ('finance_manager', 'documents.manage'),
  ('finance_manager', 'reports.view'),
  ('worker', 'worker.app');

-- Starter tariff (temporary price, editable by admin)
insert into public.tariffs(name_uz, name_ru, type, price, duration_days, max_bags, max_weight_kg, rules_uz, rules_ru, sort_order)
values
  ('Har kuni — 30 kun', 'Ежедневно — 30 дней', 'daily', 50000, 30, 2, 10,
   'Har kuni 22:00 dan keyin 2 tagacha bog''langan paket (jami 10 kg gacha). Qurilish chiqindisi, shisha siniqlari, kimyoviy va tibbiy chiqindilar qabul qilinmaydi.',
   'Ежедневно после 22:00 до 2 завязанных пакетов (до 10 кг). Не принимаются строительный мусор, битое стекло, химические и медицинские отходы.', 1);

insert into public.kpi_rules(role, rate_per_apartment, min_completion_rate, quality_coefficient_enabled, bonus_amount,
                             bonus_threshold_rate, rule_text) values
  ('worker', 5000, 80, true, 0, 98,
   'Har bir hisob-kitobga kiruvchi xonadon uchun oyiga 5 000 so''m. Xonadon oy davomida rejalashtirilgan xizmatlarning kamida 80% i tasdiqlangan bo''lsa hisobga kiradi.'),
  ('operations_manager', 5000, 0, true, 0, 98,
   'Har bir biriktirilgan faol xonadondan oyiga 5 000 so''m.');

insert into public.system_settings(key, value, description) values
  ('company', jsonb_build_object('name', 'ECO SERVICE', 'slogan_uz', 'Chiqindini eshigingizdan olib ketamiz',
                                 'slogan_ru', 'Заберём мусор от вашей двери', 'support_phone', '', 'support_telegram', ''),
   'Kompaniya ma''lumotlari'),
  ('payment_requisites', jsonb_build_object(
      'recipient', '', 'inn', '', 'bank', '', 'account', '', 'mfo', '',
      'payme_card', '', 'click_card', '', 'payme_link', '', 'click_link', '',
      'note_uz', 'To''lov faqat kompaniyaning rasmiy rekvizitlariga qabul qilinadi. Xodimga naqd yoki kartaga pul bermang.',
      'note_ru', 'Оплата принимается только на официальные реквизиты компании. Не передавайте деньги сотрудникам.'),
   'Rasmiy to''lov rekvizitlari (admin to''ldiradi)'),
  ('shift_start', '"22:00"', 'Xodimlar ish boshlash vaqti'),
  ('evening_reminder_time', '"21:30"', 'Mijozlarga eslatma vaqti'),
  ('default_workload_limit', '400', 'Bitta xodimga xonadonlar limiti'),
  ('expiry_reminder_days', '[3, 1]', 'Abonement tugashidan necha kun oldin eslatish'),
  ('offline_cache_hours', '12', 'Xodim ilovasi oflayn keshi amal qilish muddati (soat)');

-- Realtime: panels subscribe to these tables (RLS still applies to realtime).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.daily_tasks, public.payment_requests, public.notifications, public.attendance,
      public.complaints, public.subscriptions;
  end if;
end $$;
