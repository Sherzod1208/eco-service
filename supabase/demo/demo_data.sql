-- DEMO DATA ONLY (is_demo = true). Never run against production.
-- Requires the demo staff users/employees created by scripts/seed-demo.ts.
do $$
declare
  d1 uuid; d2 uuid; m1 uuid; m2 uuid; c1 uuid; c2 uuid; c3 uuid;
  b record; e uuid; bi integer := 0; ent integer; fl integer; k integer; apt_no integer;
  workers uuid[]; ops uuid; t_daily uuid; t_eod uuid; cust uuid; apt record; i integer := 0;
  v_start date; v_today date := public.tz_today(); sub uuid; req uuid; pay uuid; fin uuid; dt date;
  v_status public.task_status; r numeric;
begin
  if exists (select 1 from public.districts where is_demo) then
    raise notice 'demo data already present'; return;
  end if;
  select array_agg(id order by full_name) into workers from public.employees where is_demo and position = 'worker' and not is_reserve;
  select id into ops from public.employees where is_demo and position = 'operations_manager' limit 1;
  select id into fin from public.users where is_demo and role = 'finance_manager' limit 1;
  select id into t_daily from public.tariffs where type = 'daily' order by sort_order limit 1;
  insert into public.tariffs(name_uz, name_ru, type, price, duration_days, max_bags, max_weight_kg, sort_order)
  values ('Kunora — 30 kun', 'Через день — 30 дней', 'every_other_day', 30000, 30, 2, 10, 2) returning id into t_eod;

  insert into public.districts(name, is_demo) values ('Yunusobod tumani', true) returning id into d1;
  insert into public.districts(name, is_demo) values ('Chilonzor tumani', true) returning id into d2;
  insert into public.mahallas(district_id, name, is_demo) values (d1, 'Bog‘ishamol MFY', true) returning id into m1;
  insert into public.mahallas(district_id, name, is_demo) values (d2, 'Qatortol MFY', true) returning id into m2;
  insert into public.residential_complexes(mahalla_id, name, address, management_company, is_demo)
    values (m1, 'Yashil Vodiy', 'Yunusobod 4-kvartal', 'Vodiy Servis MChJ', true) returning id into c1;
  insert into public.residential_complexes(mahalla_id, name, address, management_company, is_demo)
    values (m1, 'Bahor Residence', 'Amir Temur shoh ko‘chasi 108', 'Bahor JEK', true) returning id into c2;
  insert into public.residential_complexes(mahalla_id, name, address, management_company, is_demo)
    values (m2, 'Navro‘z City', 'Chilonzor 9-kvartal', 'Navro‘z Boshqaruv', true) returning id into c3;

  -- 5 buildings × 4 entrances × 10 floors × 2 apartments = 400 apartments
  insert into public.buildings(complex_id, number, floors, is_demo) values
    (c1, '12', 10, true), (c1, '14', 10, true), (c2, '3A', 10, true), (c2, '5', 10, true), (c3, '27', 10, true);
  for b in select id, number from public.buildings where is_demo order by created_at, number loop
    bi := bi + 1; apt_no := 0;
    for ent in 1..4 loop
      insert into public.entrances(building_id, number, is_demo) values (b.id, ent, true) returning id into e;
      for fl in 1..10 loop
        for k in 1..2 loop
          apt_no := apt_no + 1;
          insert into public.apartments(building_id, entrance_id, floor, number, assigned_worker_id, assigned_manager_id, is_demo)
          values (b.id, e, fl, apt_no::text, workers[((bi - 1) % 4) + 1], ops, true);
        end loop;
      end loop;
    end loop;
    insert into public.employee_assignments(employee_id, building_id, kind, apartments_count)
    values (workers[((bi - 1) % 4) + 1], b.id, 'worker', 80), (ops, b.id, 'manager', 80);
  end loop;

  -- customers, subscriptions, payments
  for apt in select a.id, a.code from public.apartments a where a.is_demo order by a.code loop
    i := i + 1;
    if i % 12 = 0 then continue; end if;  -- ~8% apartments without customers yet
    insert into public.customers(full_name, phone, language, accepted_terms_at, is_demo, created_at)
    values ((array['Aziz','Dilnoza','Javlon','Madina','Sardor','Nodira','Bekzod','Gulnora','Otabek','Shahnoza','Rustam','Malika'])[1 + i % 12]
            || ' ' || (array['Karimov','Rahimova','Tursunov','Aliyeva','Yusupov','Saidova','Ergashev','Qodirova'])[1 + i % 8],
            '+99890' || lpad((1000000 + i * 7919 % 8999999)::text, 7, '0'),
            case when i % 5 = 0 then 'ru'::public.lang else 'uz'::public.lang end, now(), true,
            now() - ((i % 120) || ' days')::interval)
    returning id into cust;
    insert into public.apartment_members(apartment_id, customer_id, is_owner) values (apt.id, cust, true);

    if i % 10 in (1,2,3,4,5,6,7) then
      -- active subscription with an approved payment
      v_start := v_today - (i % 27);
      insert into public.subscriptions(apartment_id, tariff_id, customer_id, status, start_date, end_date)
      values (apt.id, case when i % 9 = 0 then t_eod else t_daily end, cust, 'active', v_start, v_start + 29) returning id into sub;
      insert into public.payment_requests(apartment_id, customer_id, tariff_id, amount, method, status, reviewed_by, reviewed_at, created_at)
      values (apt.id, cust, case when i % 9 = 0 then t_eod else t_daily end, case when i % 9 = 0 then 30000 else 50000 end,
              case when i % 2 = 0 then 'payme_transfer'::public.payment_method else 'click_transfer' end,
              'approved', fin, v_start::timestamptz + interval '10 hours', v_start::timestamptz + interval '9 hours')
      returning id into req;
      insert into public.payment_receipts(payment_request_id, storage_path, file_sha256, mime_type, size_bytes)
      values (req, 'demo/' || req || '.pdf', encode(extensions.digest(req::text, 'sha256'), 'hex'), 'application/pdf', 1000);
      insert into public.payments(payment_request_id, apartment_id, subscription_id, customer_id, amount, method, transaction_ref,
                                  paid_on, service_start, service_end, approved_by, approved_at)
      values (req, apt.id, sub, cust, case when i % 9 = 0 then 30000 else 50000 end,
              case when i % 2 = 0 then 'payme_transfer'::public.payment_method else 'click_transfer' end,
              'DEMO-' || lpad(i::text, 8, '0'), v_start, v_start, v_start + 29, fin, v_start::timestamptz + interval '10 hours')
      returning id into pay;
      insert into public.income_records(received_on, category, amount, payment_id, service_start, service_end, description, created_by)
      values (v_start, 'subscription', case when i % 9 = 0 then 30000 else 50000 end, pay, v_start, v_start + 29, 'Abonement to‘lovi (demo)', fin);
    elsif i % 10 = 8 then
      -- expired
      v_start := v_today - 45 - (i % 10);
      insert into public.subscriptions(apartment_id, tariff_id, customer_id, status, start_date, end_date)
      values (apt.id, t_daily, cust, 'expired', v_start, v_start + 29);
    elsif i % 10 = 9 then
      -- payment under review (receipt uploaded by seed script)
      insert into public.subscriptions(apartment_id, tariff_id, customer_id, status)
      values (apt.id, t_daily, cust, 'pending_payment');
      insert into public.payment_requests(apartment_id, customer_id, tariff_id, amount, method, status, created_at)
      values (apt.id, cust, t_daily, 50000, case when i % 2 = 0 then 'payme_transfer'::public.payment_method else 'click_transfer' end,
              'pending', now() - ((i % 20) || ' hours')::interval);
    end if;
  end loop;

  -- tasks for the last 10 shifts (history) — today's shift is generated live
  for dt in select generate_series(v_today - 10, v_today - 1, interval '1 day')::date loop
    insert into public.daily_tasks(task_date, apartment_id, subscription_id, employee_id, original_employee_id, sort_key)
    select dt, d.apartment_id, d.subscription_id, d.employee_id, d.employee_id, d.sort_key from public.apartments_due(dt) d
    on conflict do nothing;
    insert into public.attendance(employee_id, work_date, status, check_in_at, check_out_at)
    select w, dt, case when random() < 0.1 then 'late'::public.attendance_status else 'present' end,
           (dt::timestamp + time '22:00' + (random() * interval '20 minutes')) at time zone 'Asia/Tashkent',
           (dt::timestamp + time '23:50' + (random() * interval '60 minutes')) at time zone 'Asia/Tashkent'
    from unnest(workers) w on conflict do nothing;
  end loop;
  for apt in select id, task_date from public.daily_tasks where task_date < v_today loop
    r := random();
    v_status := case when r < 0.88 then 'done' when r < 0.95 then 'not_placed' when r < 0.98 then 'problem' else 'pending' end;
    update public.daily_tasks set status = v_status, qr_verified = v_status = 'done',
      problem = case when v_status = 'problem' then (array['lift_broken','entrance_closed','bag_torn'])[1 + floor(random()*3)::int]::public.problem_type end,
      completed_at = case when v_status <> 'pending' then (task_date::timestamp + time '22:30' + random() * interval '2 hours') at time zone 'Asia/Tashkent' end
    where id = apt.id;
  end loop;

  -- expenses
  insert into public.expenses(spent_on, category, amount, description, created_by) values
    (v_today - 25, 'bags', 1200000, 'Chiqindi paketlari 120 l (demo)', fin),
    (v_today - 20, 'gloves', 350000, 'Qo‘lqoplar (demo)', fin),
    (v_today - 18, 'uniform', 1600000, 'Maxsus kiyim 4 dona (demo)', fin),
    (v_today - 12, 'transport', 900000, 'Yoqilg‘i (demo)', fin),
    (v_today - 8, 'marketing', 2500000, 'Telegram reklama (demo)', fin),
    (v_today - 5, 'software', 450000, 'Hosting va domen (demo)', fin),
    (v_today - 40, 'bags', 1100000, 'Chiqindi paketlari (demo)', fin),
    (v_today - 45, 'marketing', 1800000, 'Flayerlar (demo)', fin);

  -- CRM pipeline
  insert into public.crm_leads(org_type, name, contact_person, phone, district_id, status, potential_apartments, notes, is_demo) values
    ('mahalla', 'Bog‘ishamol MFY', 'Rahim aka', '+998901112233', d1, 'active', 400, 'Ulangan', true),
    ('jek', 'Chilonzor-9 JEK', 'Nodir Xasanov', '+998935556677', d2, 'negotiating', 640, 'Narx bo‘yicha muzokara', true),
    ('management_company', 'Tashkent City Service', 'Olga Ivanova', '+998977778899', d1, 'contract_preparing', 1200, 'Shartnoma loyihasi yuborildi', true),
    ('residential_complex', 'Mirobod Gardens', 'Shuhrat Aliyev', '+998909990011', null, 'new', 320, null, true),
    ('district_inspector', 'Uchastka nozirlari — Yunusobod', 'Kapitan Sobirov', '+998946543210', d1, 'contract_signed', 0, 'Hamkorlik memorandumi', true),
    ('jek', 'Sergeli-5 JEK', 'Botir Qosimov', '+998931234567', null, 'rejected', 280, 'O‘z xizmati bor', true);

  insert into public.complaints(apartment_id, customer_id, category, body, status, created_at)
  select am.apartment_id, am.customer_id, 'missed_pickup', 'Kecha chiqindim olib ketilmadi', 'open', now() - interval '3 hours'
  from public.apartment_members am join public.apartments a on a.id = am.apartment_id where a.is_demo limit 2;
end $$;
