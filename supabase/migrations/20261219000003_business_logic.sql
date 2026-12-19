-- ECO SERVICE — business logic. Every multi-step operation is one function,
-- so it runs inside a single database transaction.
--
-- Business errors are raised with SQLSTATE 'P0001' and a stable message code
-- (e.g. 'already_processed'); the app translates codes into uz/ru text.

-- ---------------------------------------------------------------------------
-- Generic helpers
-- ---------------------------------------------------------------------------
create or replace function public.is_service() returns boolean
language sql stable as $$
  select coalesce(auth.role(), '') = 'service_role' or session_user in ('postgres', 'supabase_admin')
$$;

-- require_role is redefined here because current_user is always the owner
-- inside security definer functions; trust only the JWT role / session user.
create or replace function public.require_role(variadic roles public.app_role[]) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if public.is_service() then return; end if;
  if not public.has_role(variadic roles) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end $$;

create or replace function public.require_service() returns void
language plpgsql stable as $$
begin
  if not public.is_service() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end $$;

-- Worker shift date: the 22:00 shift that runs past midnight belongs to the previous day.
create or replace function public.shift_date(p_at timestamptz default now()) returns date
language sql stable as $$
  select case when (p_at at time zone 'Asia/Tashkent')::time < time '12:00'
              then (p_at at time zone 'Asia/Tashkent')::date - 1
              else (p_at at time zone 'Asia/Tashkent')::date end
$$;

create or replace function public.get_setting(p_key text, p_default jsonb default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select value from public.system_settings where key = p_key), p_default)
$$;

create or replace function public.write_audit(p_action text, p_entity text, p_entity_id text,
                                              p_before jsonb default null, p_after jsonb default null,
                                              p_actor_type text default null)
returns void language sql security definer set search_path = public as $$
  insert into public.audit_logs(actor_id, actor_type, action, entity, entity_id, before, after)
  values (auth.uid(), coalesce(p_actor_type, case when auth.uid() is null then 'system' else 'user' end),
          p_action, p_entity, p_entity_id, p_before, p_after);
$$;

-- Generic row audit trigger for sensitive tables
create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_logs(actor_id, actor_type, action, entity, entity_id, before, after)
  values (auth.uid(), case when auth.uid() is null then 'system' else 'user' end,
          lower(tg_op), tg_table_name,
          coalesce((case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'id',
                   (case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'key'),
          case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
          case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['users','user_permissions','employees','tariffs','kpi_rules','system_settings',
                           'subscriptions','apartments','payment_requests','expenses','income_records',
                           'payroll','kpi_records','contracts','role_permissions','customers']
  loop
    execute format('create trigger %I_audit after insert or update or delete on public.%I
                    for each row execute function public.audit_row()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Notifications (dedupe_key makes every producer idempotent)
-- ---------------------------------------------------------------------------
create or replace function public.queue_customer_notification(
  p_customer_id uuid, p_type text, p_body text, p_payload jsonb default '{}'::jsonb, p_dedupe text default null)
returns void language sql security definer set search_path = public as $$
  insert into public.notifications(customer_id, channel, type, body, payload, dedupe_key)
  values (p_customer_id, 'telegram', p_type, p_body, p_payload, p_dedupe)
  on conflict (dedupe_key) do nothing;
$$;

create or replace function public.notify_apartment(
  p_apartment_id uuid, p_type text, p_payload jsonb, p_dedupe_prefix text)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer := 0; m record;
begin
  for m in
    select c.id from public.apartment_members am
    join public.customers c on c.id = am.customer_id
    where am.apartment_id = p_apartment_id and c.telegram_id is not null and not c.is_blocked
  loop
    insert into public.notifications(customer_id, channel, type, body, payload, dedupe_key)
    values (m.id, 'telegram', p_type, p_type, p_payload,
            case when p_dedupe_prefix is null then null else p_dedupe_prefix || ':' || m.id end)
    on conflict (dedupe_key) do nothing;
    if found then n := n + 1; end if;
  end loop;
  return n;
end $$;

create or replace function public.notify_roles(
  p_roles public.app_role[], p_type text, p_title text, p_body text,
  p_payload jsonb default '{}'::jsonb, p_dedupe text default null)
returns void language plpgsql security definer set search_path = public as $$
declare u record;
begin
  for u in select id from public.users where is_active and role = any(p_roles) loop
    insert into public.notifications(user_id, channel, type, title, body, payload, dedupe_key)
    values (u.id, 'in_app', p_type, p_title, p_body, p_payload,
            case when p_dedupe is null then null else p_dedupe || ':' || u.id end)
    on conflict (dedupe_key) do nothing;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Apartments
-- ---------------------------------------------------------------------------
create or replace function public.next_apartment_code() returns text
language sql security definer set search_path = public as $$
  select 'ES-' || lpad(nextval('public.apartment_code_seq')::text, 6, '0')
$$;

alter table public.apartments alter column code set default public.next_apartment_code();

-- The bot registers (or finds) the apartment and links the customer as a member.
-- Several family members share one apartment row => one subscription, one task per day.
create or replace function public.bot_register_apartment(
  p_customer_id uuid, p_building_id uuid, p_entrance_number integer, p_floor integer, p_number text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_entrance uuid; v_apartment uuid; v_floors integer; v_has_owner boolean;
begin
  perform public.require_service();
  p_number := upper(trim(p_number));
  if p_number !~ '^[0-9]{1,5}[A-Z]?$' then raise exception 'invalid_apartment_number'; end if;
  select floors into v_floors from public.buildings where id = p_building_id;
  if not found then raise exception 'building_not_found'; end if;
  if p_floor < 1 or p_floor > v_floors then raise exception 'invalid_floor'; end if;

  select id into v_entrance from public.entrances where building_id = p_building_id and number = p_entrance_number;
  if not found then raise exception 'entrance_not_found'; end if;

  select id into v_apartment from public.apartments where building_id = p_building_id and number = p_number;
  if not found then
    insert into public.apartments(building_id, entrance_id, floor, number,
                                  assigned_worker_id, assigned_manager_id, is_demo)
    select p_building_id, v_entrance, p_floor, p_number,
           -- inherit the entrance's current worker/manager if the entrance is already served
           (select assigned_worker_id from public.apartments where entrance_id = v_entrance
              and assigned_worker_id is not null limit 1),
           (select assigned_manager_id from public.apartments where building_id = p_building_id
              and assigned_manager_id is not null limit 1),
           (select is_demo from public.buildings where id = p_building_id)
    on conflict (building_id, number) do nothing
    returning id into v_apartment;
    if v_apartment is null then
      select id into v_apartment from public.apartments where building_id = p_building_id and number = p_number;
    end if;
  end if;

  select exists(select 1 from public.apartment_members where apartment_id = v_apartment and is_owner) into v_has_owner;
  insert into public.apartment_members(apartment_id, customer_id, is_owner)
  values (v_apartment, p_customer_id, not v_has_owner)
  on conflict do nothing;
  return v_apartment;
end $$;

-- Assign a worker (or operations manager) to a whole building or a single entrance.
create or replace function public.assign_employee(
  p_employee_id uuid, p_building_id uuid, p_entrance_id uuid default null, p_kind text default 'worker')
returns integer language plpgsql security definer set search_path = public as $$
declare v_emp public.employees; v_count integer; v_after integer;
begin
  perform public.require_role('super_admin', 'operations_manager');
  select * into v_emp from public.employees where id = p_employee_id and is_active;
  if not found then raise exception 'employee_not_found'; end if;
  if p_kind = 'worker' and v_emp.position <> 'worker' then raise exception 'not_a_worker'; end if;
  if p_kind = 'manager' and v_emp.position <> 'operations_manager' then raise exception 'not_a_manager'; end if;

  if p_kind = 'worker' then
    select count(*) into v_after from public.apartments a
    where a.assigned_worker_id = p_employee_id
       or (a.building_id = p_building_id and (p_entrance_id is null or a.entrance_id = p_entrance_id));
    if v_after > v_emp.workload_limit then
      raise exception 'workload_limit_exceeded' using detail = v_after || '/' || v_emp.workload_limit;
    end if;
    update public.apartments set assigned_worker_id = p_employee_id
    where building_id = p_building_id and (p_entrance_id is null or entrance_id = p_entrance_id);
  else
    update public.apartments set assigned_manager_id = p_employee_id
    where building_id = p_building_id and (p_entrance_id is null or entrance_id = p_entrance_id);
  end if;
  get diagnostics v_count = row_count;

  update public.employee_assignments set ended_at = now()
  where building_id = p_building_id and kind = p_kind and ended_at is null
    and (p_entrance_id is null or entrance_id is not distinct from p_entrance_id);
  insert into public.employee_assignments(employee_id, building_id, entrance_id, kind, apartments_count, assigned_by)
  values (p_employee_id, p_building_id, p_entrance_id, p_kind, v_count, auth.uid());

  -- move today's still-open tasks with the apartments
  if p_kind = 'worker' then
    update public.daily_tasks t set employee_id = p_employee_id
    from public.apartments a
    where a.id = t.apartment_id and t.task_date >= public.shift_date() and t.status = 'pending'
      and a.building_id = p_building_id and (p_entrance_id is null or a.entrance_id = p_entrance_id);
  end if;
  return v_count;
end $$;

-- ---------------------------------------------------------------------------
-- Subscriptions & payments
-- ---------------------------------------------------------------------------
create or replace function public.expire_subscriptions() returns integer
language plpgsql security definer set search_path = public as $$
declare v_count integer := 0; s record;
begin
  perform public.require_role('super_admin', 'finance_manager', 'operations_manager');
  for s in
    update public.subscriptions set status = 'expired'
    where status = 'active' and end_date < public.tz_today()
    returning id, apartment_id, end_date
  loop
    v_count := v_count + 1;
    perform public.notify_apartment(s.apartment_id, 'subscription_expired',
      jsonb_build_object('end_date', s.end_date), 'expired:' || s.id || ':' || s.end_date);
    -- open tasks of expired apartments can no longer be confirmed
    update public.daily_tasks set status = 'blocked'
    where subscription_id = s.id and status = 'pending' and task_date > s.end_date;
  end loop;
  return v_count;
end $$;

-- Customer (via bot, service role) opens a payment request.
create or replace function public.create_payment_request(
  p_customer_id uuid, p_apartment_id uuid, p_tariff_id uuid, p_method public.payment_method,
  p_comment text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_tariff public.tariffs; v_id uuid;
begin
  perform public.require_service();
  if not exists (select 1 from public.apartment_members
                 where apartment_id = p_apartment_id and customer_id = p_customer_id) then
    raise exception 'not_a_member';
  end if;
  select * into v_tariff from public.tariffs where id = p_tariff_id and is_active;
  if not found then raise exception 'tariff_not_found'; end if;
  if p_method not in ('payme_transfer', 'click_transfer', 'bank_transfer') then
    raise exception 'method_not_supported';
  end if;
  -- one open request per apartment at a time
  if exists (select 1 from public.payment_requests where apartment_id = p_apartment_id and status = 'pending') then
    raise exception 'pending_request_exists';
  end if;

  insert into public.payment_requests(apartment_id, customer_id, tariff_id, amount, method, customer_comment)
  values (p_apartment_id, p_customer_id, p_tariff_id, v_tariff.price, p_method, p_comment)
  returning id into v_id;

  -- make the apartment's status visible as "payment pending" if it has no active subscription
  insert into public.subscriptions(apartment_id, tariff_id, customer_id, status)
  values (p_apartment_id, p_tariff_id, p_customer_id, 'pending_payment')
  on conflict (apartment_id) where status <> 'cancelled' do nothing;
  update public.subscriptions set status = 'pending_payment', tariff_id = p_tariff_id
  where apartment_id = p_apartment_id and status = 'expired';

  perform public.write_audit('payment_request.created', 'payment_requests', v_id::text, null,
    jsonb_build_object('amount', v_tariff.price, 'method', p_method), 'customer');
  return v_id;
end $$;

-- Receipt file (photo/PDF) for a request. Duplicate files are detected by
-- SHA-256 and Telegram file_unique_id. A receipt is NEVER proof of payment.
create or replace function public.attach_receipt(
  p_request_id uuid, p_storage_path text, p_sha256 text, p_mime text, p_size integer,
  p_tg_unique_id text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_req public.payment_requests; v_dup uuid; v_id uuid; v_apt text;
begin
  perform public.require_service();
  select * into v_req from public.payment_requests where id = p_request_id for update;
  if not found then raise exception 'not_found'; end if;
  if v_req.status <> 'pending' then raise exception 'already_processed'; end if;

  select id into v_dup from public.payment_receipts
  where file_sha256 = p_sha256 or (p_tg_unique_id is not null and telegram_file_unique_id = p_tg_unique_id)
  order by created_at limit 1;

  insert into public.payment_receipts(payment_request_id, storage_path, file_sha256, mime_type, size_bytes,
                                      telegram_file_unique_id, duplicate_of)
  values (p_request_id, p_storage_path, p_sha256, p_mime, p_size, p_tg_unique_id, v_dup)
  returning id into v_id;

  select a.code || ' / ' || b.number || '-uy, ' || a.number || '-xonadon' into v_apt
  from public.apartments a join public.buildings b on b.id = a.building_id where a.id = v_req.apartment_id;

  perform public.notify_roles(array['finance_manager','super_admin']::public.app_role[],
    case when v_dup is null then 'payment_receipt' else 'payment_receipt_duplicate' end,
    case when v_dup is null then 'Yangi to''lov cheki' else 'DIQQAT: takroriy chek' end,
    v_apt || ' — ' || v_req.amount || ' so''m',
    jsonb_build_object('payment_request_id', p_request_id, 'duplicate_of', v_dup),
    'receipt:' || v_id);
  return jsonb_build_object('receipt_id', v_id, 'duplicate', v_dup is not null);
end $$;

-- Finance manager confirms the real bank credit. Approval, subscription
-- activation/extension, income record, audit and customer notification all
-- happen in this single transaction.
create or replace function public.approve_payment_request(
  p_request_id uuid, p_transaction_ref text, p_paid_on date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_req public.payment_requests; v_tariff public.tariffs; v_sub public.subscriptions;
  v_today date := public.tz_today(); v_start date; v_end date; v_sub_start date;
  v_payment uuid; v_ref text := trim(coalesce(p_transaction_ref, ''));
begin
  perform public.require_role('super_admin', 'finance_manager');
  if auth.uid() is null then raise exception 'actor_required'; end if;
  if length(v_ref) < 4 then raise exception 'transaction_ref_required'; end if;

  select * into v_req from public.payment_requests where id = p_request_id for update;
  if not found then raise exception 'not_found'; end if;
  if v_req.status <> 'pending' then raise exception 'already_processed'; end if;
  if not exists (select 1 from public.payment_receipts where payment_request_id = p_request_id) then
    raise exception 'receipt_missing';
  end if;
  if exists (select 1 from public.payments where method = v_req.method and lower(transaction_ref) = lower(v_ref)) then
    raise exception 'duplicate_transaction';
  end if;

  select * into v_tariff from public.tariffs where id = v_req.tariff_id;

  select * into v_sub from public.subscriptions
  where apartment_id = v_req.apartment_id and status <> 'cancelled' for update;

  if found and v_sub.status in ('active', 'paused') and v_sub.end_date >= v_today then
    -- early renewal: remaining days are kept, new period starts after the current one
    v_start := v_sub.end_date + 1;
    v_sub_start := v_sub.start_date;
  else
    v_start := v_today;
    v_sub_start := v_today;
  end if;
  v_end := v_start + v_tariff.duration_days - 1;

  if v_sub.id is null then
    insert into public.subscriptions(apartment_id, tariff_id, customer_id, status, start_date, end_date)
    values (v_req.apartment_id, v_req.tariff_id, v_req.customer_id, 'active', v_sub_start, v_end)
    returning * into v_sub;
  else
    update public.subscriptions
    set status = 'active', tariff_id = v_req.tariff_id, customer_id = v_req.customer_id,
        start_date = v_sub_start, end_date = v_end, paused_at = null
    where id = v_sub.id returning * into v_sub;
  end if;

  insert into public.payments(payment_request_id, apartment_id, subscription_id, customer_id, amount, method,
                              transaction_ref, paid_on, service_start, service_end, approved_by)
  values (v_req.id, v_req.apartment_id, v_sub.id, v_req.customer_id, v_req.amount, v_req.method,
          v_ref, coalesce(p_paid_on, v_today), v_start, v_end, auth.uid())
  returning id into v_payment;

  update public.payment_requests set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now()
  where id = v_req.id;

  insert into public.income_records(received_on, category, amount, payment_id, service_start, service_end,
                                    description, created_by)
  values (coalesce(p_paid_on, v_today),
          case when v_tariff.type = 'one_time' then 'one_time'::public.income_category else 'subscription' end,
          v_req.amount, v_payment, v_start, v_end, 'Abonement to''lovi', auth.uid());

  perform public.write_audit('payment.approved', 'payment_requests', v_req.id::text, null,
    jsonb_build_object('payment_id', v_payment, 'amount', v_req.amount, 'transaction_ref', v_ref,
                       'service_start', v_start, 'service_end', v_end));

  perform public.notify_apartment(v_req.apartment_id, 'payment_approved',
    jsonb_build_object('amount', v_req.amount, 'end_date', v_end), 'payment_approved:' || v_req.id);

  return jsonb_build_object('payment_id', v_payment, 'subscription_id', v_sub.id,
                            'service_start', v_start, 'service_end', v_end);
end $$;

create or replace function public.reject_payment_request(p_request_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v_req public.payment_requests;
begin
  perform public.require_role('super_admin', 'finance_manager');
  if auth.uid() is null then raise exception 'actor_required'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'reason_required'; end if;
  select * into v_req from public.payment_requests where id = p_request_id for update;
  if not found then raise exception 'not_found'; end if;
  if v_req.status <> 'pending' then raise exception 'already_processed'; end if;

  update public.payment_requests
  set status = 'rejected', reject_reason = trim(p_reason), reviewed_by = auth.uid(), reviewed_at = now()
  where id = p_request_id;

  perform public.write_audit('payment.rejected', 'payment_requests', p_request_id::text, null,
                             jsonb_build_object('reason', p_reason));
  perform public.queue_customer_notification(v_req.customer_id, 'payment_rejected', trim(p_reason),
    jsonb_build_object('amount', v_req.amount, 'reason', trim(p_reason)), 'payment_rejected:' || p_request_id);
end $$;

-- ---------------------------------------------------------------------------
-- Daily process
-- ---------------------------------------------------------------------------
-- Apartments that must be served on a date (respects tariff frequency).
create or replace function public.apartments_due(p_date date)
returns table (apartment_id uuid, subscription_id uuid, employee_id uuid, sort_key text)
language sql stable security definer set search_path = public as $$
  select a.id, s.id, a.assigned_worker_id,
         lpad(b.number, 6, '0') || '-' || lpad(e.number::text, 3, '0') || '-' ||
         lpad(a.floor::text, 3, '0') || '-' || lpad(a.number, 6, '0')
  from public.subscriptions s
  join public.tariffs t on t.id = s.tariff_id
  join public.apartments a on a.id = s.apartment_id
  join public.buildings b on b.id = a.building_id
  join public.entrances e on e.id = a.entrance_id
  where s.status = 'active'
    and p_date between s.start_date and s.end_date
    and (t.type <> 'every_other_day' or (p_date - s.start_date) % 2 = 0)
    and (t.type <> 'one_time' or not exists (
          select 1 from public.daily_tasks d where d.subscription_id = s.id and d.status = 'done'))
$$;

-- 22:00 job. Safe to run any number of times: unique(apartment_id, task_date).
create or replace function public.generate_daily_tasks(p_date date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_date date := coalesce(p_date, public.shift_date()); v_created integer; v_unassigned integer;
begin
  perform public.require_role('super_admin', 'operations_manager');
  perform public.expire_subscriptions();

  insert into public.daily_tasks(task_date, apartment_id, subscription_id, employee_id, original_employee_id, sort_key)
  select v_date, d.apartment_id, d.subscription_id, d.employee_id, d.employee_id, d.sort_key
  from public.apartments_due(v_date) d
  join public.employees e on e.id = d.employee_id and e.is_active
  on conflict (apartment_id, task_date) do nothing;
  get diagnostics v_created = row_count;

  select count(*) into v_unassigned from public.apartments_due(v_date) d
  left join public.employees e on e.id = d.employee_id and e.is_active
  where e.id is null;

  if v_unassigned > 0 then
    perform public.notify_roles(array['operations_manager','super_admin']::public.app_role[], 'unassigned_apartments',
      'Biriktirilmagan xonadonlar', v_unassigned || ' ta faol xonadonga xodim biriktirilmagan',
      jsonb_build_object('date', v_date), 'unassigned:' || v_date);
  end if;

  insert into public.job_runs(job, run_for, result)
  values ('generate_daily_tasks', v_date, jsonb_build_object('created', v_created, 'unassigned', v_unassigned));
  return jsonb_build_object('date', v_date, 'created', v_created, 'unassigned', v_unassigned);
end $$;

-- 21:30 job: remind active customers to put the bag outside.
create or replace function public.queue_evening_reminders(p_date date default null)
returns integer language plpgsql security definer set search_path = public as $$
declare v_date date := coalesce(p_date, public.tz_today()); v_n integer := 0; d record;
begin
  perform public.require_role('super_admin', 'operations_manager');
  for d in select apartment_id from public.apartments_due(v_date) loop
    v_n := v_n + public.notify_apartment(d.apartment_id, 'evening_reminder',
                                         jsonb_build_object('date', v_date), 'evening:' || v_date || ':' || d.apartment_id);
  end loop;
  insert into public.job_runs(job, run_for, result) values ('evening_reminders', v_date, jsonb_build_object('queued', v_n));
  return v_n;
end $$;

-- 3 days and 1 day before expiry.
create or replace function public.queue_expiry_reminders(p_date date default null)
returns integer language plpgsql security definer set search_path = public as $$
declare v_date date := coalesce(p_date, public.tz_today()); v_n integer := 0; s record;
begin
  perform public.require_role('super_admin', 'finance_manager', 'operations_manager');
  for s in
    select id, apartment_id, end_date, (end_date - v_date) as days_left
    from public.subscriptions
    where status = 'active' and (end_date - v_date) in (3, 1)
  loop
    v_n := v_n + public.notify_apartment(s.apartment_id, 'expiry_reminder',
      jsonb_build_object('end_date', s.end_date, 'days_left', s.days_left),
      'expiry:' || s.id || ':' || s.end_date || ':' || s.days_left);
  end loop;
  insert into public.job_runs(job, run_for, result) values ('expiry_reminders', v_date, jsonb_build_object('queued', v_n));
  return v_n;
end $$;

-- ---------------------------------------------------------------------------
-- Worker actions
-- ---------------------------------------------------------------------------
create or replace function public.worker_check_in(p_lat numeric default null, p_lng numeric default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_emp uuid := public.current_employee_id(); v_date date := public.shift_date();
        v_start time := coalesce((public.get_setting('shift_start') #>> '{}')::time, time '22:00');
        v_late boolean; v_row public.attendance;
begin
  if v_emp is null then raise exception 'forbidden' using errcode = '42501'; end if;
  v_late := (now() at time zone 'Asia/Tashkent')::time > v_start + interval '15 minutes'
            and (now() at time zone 'Asia/Tashkent')::time >= time '12:00';
  insert into public.attendance(employee_id, work_date, status, check_in_at, check_in_lat, check_in_lng)
  values (v_emp, v_date, case when v_late then 'late' else 'present' end, now(), p_lat, p_lng)
  on conflict (employee_id, work_date) do update
    set check_in_at = coalesce(public.attendance.check_in_at, excluded.check_in_at),
        status = case when public.attendance.check_in_at is null then excluded.status else public.attendance.status end,
        check_in_lat = coalesce(public.attendance.check_in_lat, excluded.check_in_lat),
        check_in_lng = coalesce(public.attendance.check_in_lng, excluded.check_in_lng)
  returning * into v_row;
  return to_jsonb(v_row);
end $$;

create or replace function public.worker_check_out(p_report text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_emp uuid := public.current_employee_id(); v_date date := public.shift_date(); v_stats jsonb; v_name text;
begin
  if v_emp is null then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.attendance set check_out_at = now(), report = p_report
  where employee_id = v_emp and work_date = v_date and check_in_at is not null and check_out_at is null;
  if not found then raise exception 'not_checked_in'; end if;

  select jsonb_build_object(
    'total', count(*), 'done', count(*) filter (where status = 'done'),
    'not_placed', count(*) filter (where status = 'not_placed'),
    'problem', count(*) filter (where status = 'problem'),
    'pending', count(*) filter (where status = 'pending')) into v_stats
  from public.daily_tasks where employee_id = v_emp and task_date = v_date;
  select full_name into v_name from public.employees where id = v_emp;

  perform public.notify_roles(array['operations_manager']::public.app_role[], 'shift_report',
    'Smena yakunlandi: ' || v_name,
    'Bajarildi ' || (v_stats->>'done') || '/' || (v_stats->>'total') || ', qoldi ' || (v_stats->>'pending'),
    v_stats || jsonb_build_object('employee_id', v_emp, 'date', v_date, 'report', p_report),
    'shift_report:' || v_emp || ':' || v_date);
  return v_stats;
end $$;

-- Confirms one task. Server re-checks the subscription, QR, ownership and the
-- photo hash. p_client_op_id makes retries from the offline queue idempotent.
create or replace function public.complete_task(
  p_task_id uuid, p_action public.task_status, p_qr_token text default null,
  p_photo_path text default null, p_photo_sha256 text default null, p_photo_size integer default null,
  p_problem public.problem_type default null, p_note text default null,
  p_client_op_id text default null, p_client_time timestamptz default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_emp uuid := public.current_employee_id(); v_task public.daily_tasks; v_sub public.subscriptions;
  v_apt public.apartments; v_suspicious boolean := false; v_reason text; v_prev public.task_status;
begin
  if v_emp is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_client_op_id is not null and exists (select 1 from public.task_status_history where client_op_id = p_client_op_id) then
    select * into v_task from public.daily_tasks where id = p_task_id;
    return jsonb_build_object('ok', true, 'duplicate', true, 'status', v_task.status);
  end if;
  if p_action not in ('done', 'not_placed', 'problem') then raise exception 'invalid_action'; end if;

  select * into v_task from public.daily_tasks where id = p_task_id for update;
  if not found or v_task.employee_id is distinct from v_emp then raise exception 'forbidden' using errcode = '42501'; end if;
  if v_task.status = 'done' then raise exception 'already_done'; end if;
  if v_task.status = 'blocked' then raise exception 'subscription_inactive'; end if;

  if not exists (select 1 from public.attendance where employee_id = v_emp and work_date = v_task.task_date
                 and check_in_at is not null) then
    raise exception 'not_checked_in';
  end if;

  -- server-side subscription re-check (never trust the client cache)
  select * into v_sub from public.subscriptions where id = v_task.subscription_id;
  if v_sub.status <> 'active' or v_task.task_date not between v_sub.start_date and v_sub.end_date then
    update public.daily_tasks set status = 'blocked' where id = p_task_id;
    insert into public.task_status_history(task_id, from_status, to_status, changed_by, note)
    values (p_task_id, v_task.status, 'blocked', auth.uid(), 'subscription_inactive');
    return jsonb_build_object('ok', false, 'error', 'subscription_inactive');
  end if;

  select * into v_apt from public.apartments where id = v_task.apartment_id;

  if p_action = 'done' then
    if p_qr_token is null or p_qr_token <> v_apt.qr_token then raise exception 'qr_mismatch'; end if;
    if p_photo_path is null or p_photo_sha256 is null then raise exception 'photo_required'; end if;
  end if;
  if p_action = 'problem' and p_problem is null then raise exception 'problem_type_required'; end if;

  if p_photo_path is not null then
    if split_part(p_photo_path, '/', 1) <> v_emp::text then raise exception 'invalid_photo_path'; end if;
    if p_photo_sha256 !~ '^[0-9a-f]{64}$' then raise exception 'invalid_photo_hash'; end if;
    if exists (select 1 from public.task_photos where sha256 = p_photo_sha256) then
      v_suspicious := true; v_reason := 'duplicate_photo';
    elsif p_client_time is not null and abs(extract(epoch from (now() - p_client_time))) > 6 * 3600 then
      v_suspicious := true; v_reason := 'stale_capture_time';
    end if;
    insert into public.task_photos(task_id, employee_id, kind, storage_path, sha256, size_bytes, captured_at,
                                   is_suspicious, suspicious_reason)
    values (p_task_id, v_emp, case when p_action = 'done' then 'service' else 'problem' end,
            p_photo_path, p_photo_sha256, p_photo_size, p_client_time, v_suspicious, v_reason);
  end if;

  v_prev := v_task.status;
  update public.daily_tasks
  set status = p_action,
      problem = case when p_action = 'problem' then p_problem else null end,
      note = coalesce(p_note, note),
      qr_verified = (p_action = 'done'),
      completed_at = now(),
      client_completed_at = p_client_time,
      needs_cleanup = (p_action = 'problem' and p_problem = 'bag_torn')
  where id = p_task_id;

  insert into public.task_status_history(task_id, from_status, to_status, changed_by, note, client_op_id)
  values (p_task_id, v_prev, p_action, auth.uid(), p_note, p_client_op_id);

  if p_action = 'done' then
    perform public.notify_apartment(v_apt.id, 'service_done', jsonb_build_object('date', v_task.task_date),
                                    'done:' || p_task_id);
  elsif p_action = 'not_placed' then
    perform public.notify_apartment(v_apt.id, 'not_placed', jsonb_build_object('date', v_task.task_date),
                                    'not_placed:' || p_task_id);
  else
    perform public.notify_roles(array['operations_manager']::public.app_role[], 'task_problem',
      'Muammo: ' || v_apt.code, coalesce(p_note, p_problem::text),
      jsonb_build_object('task_id', p_task_id, 'problem', p_problem), 'problem:' || p_task_id);
  end if;
  if v_suspicious then
    perform public.notify_roles(array['operations_manager','super_admin']::public.app_role[], 'suspicious_photo',
      'Shubhali rasm: ' || v_apt.code, v_reason, jsonb_build_object('task_id', p_task_id), 'suspicious:' || p_task_id);
  end if;

  return jsonb_build_object('ok', true, 'status', p_action, 'suspicious', v_suspicious);
end $$;

-- Operations manager moves a no-show worker's open tasks to a reserve worker.
create or replace function public.reassign_tasks(p_from uuid, p_to uuid, p_date date default null)
returns integer language plpgsql security definer set search_path = public as $$
declare v_date date := coalesce(p_date, public.shift_date()); v_n integer;
begin
  perform public.require_role('super_admin', 'operations_manager');
  if not exists (select 1 from public.employees where id = p_to and is_active and position = 'worker') then
    raise exception 'employee_not_found';
  end if;
  update public.daily_tasks set employee_id = p_to
  where employee_id = p_from and task_date = v_date and status = 'pending';
  get diagnostics v_n = row_count;

  insert into public.attendance(employee_id, work_date, status, marked_by)
  values (p_from, v_date, 'absent', auth.uid())
  on conflict (employee_id, work_date) do update set status = 'absent', marked_by = auth.uid()
  where public.attendance.check_in_at is null;

  perform public.write_audit('tasks.reassigned', 'daily_tasks', null, null,
    jsonb_build_object('from', p_from, 'to', p_to, 'date', v_date, 'count', v_n));
  return v_n;
end $$;

-- 22:30 job: notify managers about workers who have not checked in.
create or replace function public.flag_absent_workers(p_date date default null)
returns integer language plpgsql security definer set search_path = public as $$
declare v_date date := coalesce(p_date, public.shift_date()); v_n integer := 0; e record;
begin
  perform public.require_role('super_admin', 'operations_manager');
  for e in
    select emp.id, emp.full_name, count(t.id) as tasks
    from public.employees emp
    join public.daily_tasks t on t.employee_id = emp.id and t.task_date = v_date and t.status = 'pending'
    left join public.attendance a on a.employee_id = emp.id and a.work_date = v_date
    where emp.is_active and emp.position = 'worker' and a.check_in_at is null
    group by emp.id, emp.full_name
  loop
    v_n := v_n + 1;
    perform public.notify_roles(array['operations_manager','super_admin']::public.app_role[], 'worker_absent',
      'Xodim ishga chiqmadi: ' || e.full_name, e.tasks || ' ta vazifa zaxira xodimga o''tkazilishi kerak',
      jsonb_build_object('employee_id', e.id, 'date', v_date), 'absent:' || e.id || ':' || v_date);
  end loop;
  return v_n;
end $$;

-- ---------------------------------------------------------------------------
-- Complaints (customer side, via bot)
-- ---------------------------------------------------------------------------
create or replace function public.create_complaint(
  p_customer_id uuid, p_apartment_id uuid, p_category text, p_body text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_task uuid;
begin
  perform public.require_service();
  if not exists (select 1 from public.apartment_members where apartment_id = p_apartment_id and customer_id = p_customer_id) then
    raise exception 'not_a_member';
  end if;
  -- attach the latest task so evidence (photo, worker, server time) is one click away
  select id into v_task from public.daily_tasks where apartment_id = p_apartment_id order by task_date desc limit 1;
  insert into public.complaints(apartment_id, customer_id, task_id, category, body)
  values (p_apartment_id, p_customer_id, v_task, p_category, p_body) returning id into v_id;
  perform public.notify_roles(array['operations_manager','super_admin']::public.app_role[], 'complaint',
    'Yangi shikoyat', left(p_body, 200), jsonb_build_object('complaint_id', v_id), 'complaint:' || v_id);
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- KPI & payroll
-- ---------------------------------------------------------------------------
create or replace function public.calculate_kpi(p_month date)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_end date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
  r_worker public.kpi_rules; r_manager public.kpi_rules; e record; v_n integer := 0;
  v_total_apts integer; v_eligible integer; v_sched integer; v_valid integer; v_coef numeric; v_bonus bigint;
  v_base bigint;
begin
  perform public.require_role('super_admin', 'finance_manager');
  select * into r_worker from public.kpi_rules where role = 'worker' and is_active;
  select * into r_manager from public.kpi_rules where role = 'operations_manager' and is_active;

  -- Workers: an apartment counts if the worker completed at least min_completion_rate %
  -- of its scheduled tasks this month. "Not placed" is the customer's fault and counts
  -- as fulfilled; tasks with suspicious photos do not count until a manager clears them.
  if r_worker.id is not null then
    for e in select id from public.employees where position = 'worker' and (is_active or fire_date >= v_month) loop
      with per_apt as (
        select t.apartment_id,
               count(*) filter (where t.status <> 'blocked') as scheduled,
               count(*) filter (where t.status = 'not_placed'
                                or (t.status = 'done' and not exists (
                                     select 1 from public.task_photos p where p.task_id = t.id and p.is_suspicious))) as valid
        from public.daily_tasks t
        where t.employee_id = e.id and t.task_date between v_month and v_end
        group by t.apartment_id
      )
      select count(*) filter (where scheduled > 0),
             count(*) filter (where scheduled > 0 and valid * 100.0 / scheduled >= r_worker.min_completion_rate),
             coalesce(sum(scheduled), 0), coalesce(sum(valid), 0)
      into v_total_apts, v_eligible, v_sched, v_valid from per_apt;

      v_coef := case when not r_worker.quality_coefficient_enabled or v_sched = 0 then 1
                     else least(1, round(v_valid::numeric / v_sched, 4)) end;
      v_bonus := case when v_sched > 0 and v_valid * 100.0 / v_sched >= r_worker.bonus_threshold_rate
                      then r_worker.bonus_amount else 0 end;
      v_base := v_eligible * r_worker.rate_per_apartment;

      insert into public.kpi_records(employee_id, period_month, role, apartments_count, eligible_apartments, rate,
                                     base_amount, quality_coefficient, bonus, total, details, calculated_at)
      values (e.id, v_month, 'worker', v_total_apts, v_eligible, r_worker.rate_per_apartment, v_base, v_coef, v_bonus,
              round(v_base * v_coef) + v_bonus,
              jsonb_build_object('scheduled', v_sched, 'valid', v_valid, 'min_rate', r_worker.min_completion_rate), now())
      on conflict (employee_id, period_month) do update
        set apartments_count = excluded.apartments_count, eligible_apartments = excluded.eligible_apartments,
            rate = excluded.rate, base_amount = excluded.base_amount, quality_coefficient = excluded.quality_coefficient,
            bonus = excluded.bonus, total = excluded.base_amount * 0 + round(excluded.base_amount * excluded.quality_coefficient)
                    + excluded.bonus + public.kpi_records.adjustment,
            details = excluded.details, calculated_at = now()
        where public.kpi_records.status = 'draft';
      v_n := v_n + 1;
    end loop;
  end if;

  -- Operations managers: assigned apartments with a paid service period overlapping the month.
  if r_manager.id is not null then
    for e in select id from public.employees where position = 'operations_manager' and (is_active or fire_date >= v_month) loop
      select count(distinct a.id) into v_eligible
      from public.apartments a
      join public.payments p on p.apartment_id = a.id
      where a.assigned_manager_id = e.id and p.service_start <= v_end and p.service_end >= v_month;

      select count(*) filter (where t.status <> 'blocked'),
             count(*) filter (where t.status in ('done', 'not_placed'))
      into v_sched, v_valid
      from public.daily_tasks t join public.apartments a on a.id = t.apartment_id
      where a.assigned_manager_id = e.id and t.task_date between v_month and v_end;

      v_coef := case when not r_manager.quality_coefficient_enabled or v_sched = 0 then 1
                     else least(1, round(v_valid::numeric / v_sched, 4)) end;
      v_bonus := case when v_sched > 0 and v_valid * 100.0 / v_sched >= r_manager.bonus_threshold_rate
                      then r_manager.bonus_amount else 0 end;
      v_base := v_eligible * r_manager.rate_per_apartment;

      insert into public.kpi_records(employee_id, period_month, role, apartments_count, eligible_apartments, rate,
                                     base_amount, quality_coefficient, bonus, total, details, calculated_at)
      values (e.id, v_month, 'operations_manager', v_eligible, v_eligible, r_manager.rate_per_apartment, v_base, v_coef,
              v_bonus, round(v_base * v_coef) + v_bonus,
              jsonb_build_object('scheduled', v_sched, 'valid', v_valid), now())
      on conflict (employee_id, period_month) do update
        set apartments_count = excluded.apartments_count, eligible_apartments = excluded.eligible_apartments,
            rate = excluded.rate, base_amount = excluded.base_amount, quality_coefficient = excluded.quality_coefficient,
            bonus = excluded.bonus,
            total = round(excluded.base_amount * excluded.quality_coefficient) + excluded.bonus + public.kpi_records.adjustment,
            details = excluded.details, calculated_at = now()
        where public.kpi_records.status = 'draft';
      v_n := v_n + 1;
    end loop;
  end if;
  return v_n;
end $$;

create or replace function public.adjust_kpi(p_record_id uuid, p_adjustment bigint, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_role('super_admin', 'finance_manager');
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'reason_required'; end if;
  update public.kpi_records
  set total = total - adjustment + p_adjustment, adjustment = p_adjustment, adjustment_reason = trim(p_reason)
  where id = p_record_id and status = 'draft';
  if not found then raise exception 'not_editable'; end if;
end $$;

create or replace function public.approve_kpi(p_record_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_rec public.kpi_records; v_emp public.employees; v_payroll uuid;
begin
  perform public.require_role('super_admin', 'finance_manager');
  if auth.uid() is null then raise exception 'actor_required'; end if;
  update public.kpi_records set status = 'approved', approved_by = auth.uid(), approved_at = now()
  where id = p_record_id and status = 'draft' returning * into v_rec;
  if not found then raise exception 'already_processed'; end if;
  select * into v_emp from public.employees where id = v_rec.employee_id;

  insert into public.payroll(employee_id, period_month, base_salary, kpi_amount, total)
  values (v_rec.employee_id, v_rec.period_month, v_emp.base_salary, v_rec.total, v_emp.base_salary + v_rec.total)
  on conflict (employee_id, period_month) do update
    set kpi_amount = excluded.kpi_amount,
        total = public.payroll.base_salary + excluded.kpi_amount - public.payroll.deductions
  where public.payroll.status = 'draft'
  returning id into v_payroll;
  return v_payroll;
end $$;

create or replace function public.approve_payroll(p_payroll_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_role('super_admin', 'finance_manager');
  update public.payroll set status = 'approved', approved_by = auth.uid(), approved_at = now()
  where id = p_payroll_id and status = 'draft';
  if not found then raise exception 'already_processed'; end if;
end $$;

-- Paying payroll books the salary and KPI as expenses (single transaction).
create or replace function public.mark_payroll_paid(p_payroll_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_p public.payroll; v_name text; v_day date := public.tz_today();
begin
  perform public.require_role('super_admin', 'finance_manager');
  update public.payroll set status = 'paid', paid_at = now()
  where id = p_payroll_id and status = 'approved' returning * into v_p;
  if not found then raise exception 'not_approved'; end if;
  select full_name into v_name from public.employees where id = v_p.employee_id;
  if v_p.base_salary > 0 then
    insert into public.expenses(spent_on, category, amount, description, payroll_id, created_by)
    values (v_day, 'salary', v_p.base_salary, 'Oylik: ' || v_name || ' ' || to_char(v_p.period_month, 'YYYY-MM'),
            v_p.id, auth.uid());
  end if;
  if v_p.kpi_amount > 0 then
    insert into public.expenses(spent_on, category, amount, description, payroll_id, created_by)
    values (v_day, 'kpi', v_p.kpi_amount, 'KPI: ' || v_name || ' ' || to_char(v_p.period_month, 'YYYY-MM'),
            v_p.id, auth.uid());
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Staff lifecycle
-- ---------------------------------------------------------------------------
create or replace function public.set_user_blocked(p_user_id uuid, p_blocked boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_role('super_admin');
  if p_user_id = auth.uid() then raise exception 'cannot_block_self'; end if;
  update public.users
  set is_active = not p_blocked,
      blocked_at = case when p_blocked then now() else null end,
      blocked_reason = case when p_blocked then p_reason else null end
  where id = p_user_id;
  if not found then raise exception 'not_found'; end if;
  update public.employees set is_active = not p_blocked,
         fire_date = case when p_blocked then coalesce(fire_date, public.tz_today()) else null end
  where user_id = p_user_id;
end $$;

-- ---------------------------------------------------------------------------
-- Reporting
-- ---------------------------------------------------------------------------
create or replace function public.dashboard_stats(p_date date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_date date := coalesce(p_date, public.shift_date()); v_today date := public.tz_today();
        v_month date := date_trunc('month', v_today)::date; v_res jsonb; v_fin boolean;
begin
  perform public.require_role('super_admin', 'operations_manager', 'finance_manager', 'commercial_manager');
  v_fin := public.is_service() or public.has_role('super_admin', 'finance_manager');
  select jsonb_build_object(
    'date', v_date,
    'apartments_total', (select count(*) from public.apartments),
    'subs_active', (select count(*) from public.subscriptions where status = 'active'),
    'subs_expired', (select count(*) from public.subscriptions where status = 'expired'),
    'subs_pending', (select count(*) from public.subscriptions where status = 'pending_payment'),
    'customers_new_30d', (select count(*) from public.customers where created_at >= now() - interval '30 days'),
    'tasks_total', (select count(*) from public.daily_tasks where task_date = v_date and status <> 'blocked'),
    'tasks_done', (select count(*) from public.daily_tasks where task_date = v_date and status = 'done'),
    'tasks_not_placed', (select count(*) from public.daily_tasks where task_date = v_date and status = 'not_placed'),
    'tasks_problem', (select count(*) from public.daily_tasks where task_date = v_date and status = 'problem'),
    'tasks_pending', (select count(*) from public.daily_tasks where task_date = v_date and status = 'pending'),
    'workers_total', (select count(*) from public.employees where is_active and position = 'worker' and not is_reserve),
    'workers_present', (select count(*) from public.attendance a join public.employees e on e.id = a.employee_id
                        where a.work_date = v_date and a.check_in_at is not null and e.position = 'worker'),
    'payments_pending', (select count(*) from public.payment_requests where status = 'pending'),
    'complaints_open', (select count(*) from public.complaints where status in ('open', 'in_progress')),
    'revenue_today', case when v_fin then (select coalesce(sum(amount), 0) from public.income_records
                                           where received_on = v_today and not is_void) end,
    'revenue_month', case when v_fin then (select coalesce(sum(amount), 0) from public.income_records
                                           where received_on >= v_month and not is_void) end,
    'expenses_month', case when v_fin then (select coalesce(sum(amount), 0) from public.expenses
                                            where spent_on >= v_month and not is_void) end
  ) into v_res;
  if v_fin then
    v_res := v_res || jsonb_build_object('profit_month', (v_res->>'revenue_month')::bigint - (v_res->>'expenses_month')::bigint);
  end if;
  return v_res;
end $$;

-- Time series for dashboard charts. p_district filters geography.
create or replace function public.dashboard_series(p_from date, p_to date, p_district uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_fin boolean;
begin
  perform public.require_role('super_admin', 'operations_manager', 'finance_manager', 'commercial_manager');
  v_fin := public.is_service() or public.has_role('super_admin', 'finance_manager');
  return jsonb_build_object(
    'daily_revenue', case when v_fin then (
      select coalesce(jsonb_agg(jsonb_build_object('date', d::date, 'amount', coalesce(x.amount, 0)) order by d), '[]')
      from generate_series(p_from, p_to, interval '1 day') d
      left join (select i.received_on, sum(i.amount) amount from public.income_records i
                 left join public.payments p on p.id = i.payment_id
                 left join public.apartments a on a.id = p.apartment_id
                 left join public.buildings b on b.id = a.building_id
                 left join public.residential_complexes rc on rc.id = b.complex_id
                 left join public.mahallas m on m.id = rc.mahalla_id
                 where not i.is_void and (p_district is null or m.district_id = p_district)
                 group by i.received_on) x on x.received_on = d::date) end,
    'monthly', case when v_fin then (
      select coalesce(jsonb_agg(jsonb_build_object('month', to_char(m, 'YYYY-MM'),
               'revenue', (select coalesce(sum(amount),0) from public.income_records
                           where not is_void and date_trunc('month', received_on) = m),
               'expenses', (select coalesce(sum(amount),0) from public.expenses
                            where not is_void and date_trunc('month', spent_on) = m)) order by m), '[]')
      from generate_series(date_trunc('month', p_from), date_trunc('month', p_to), interval '1 month') m) end,
    'customer_growth', (
      select coalesce(jsonb_agg(jsonb_build_object('month', to_char(m, 'YYYY-MM'),
               'customers', (select count(*) from public.customers c where c.created_at < m + interval '1 month')) order by m), '[]')
      from generate_series(date_trunc('month', p_from), date_trunc('month', p_to), interval '1 month') m),
    'by_district', (
      select coalesce(jsonb_agg(jsonb_build_object('district', x.name, 'active', x.active,
                                                   'revenue', case when v_fin then x.revenue end) order by x.active desc), '[]')
      from (select dd.name,
                   count(distinct s.id) filter (where s.status = 'active') active,
                   (select coalesce(sum(p.amount),0) from public.payments p
                    join public.apartments a2 on a2.id = p.apartment_id
                    join public.buildings b2 on b2.id = a2.building_id
                    join public.residential_complexes rc2 on rc2.id = b2.complex_id
                    join public.mahallas m2 on m2.id = rc2.mahalla_id
                    where m2.district_id = dd.id and p.paid_on between p_from and p_to) revenue
            from public.districts dd
            left join public.mahallas m on m.district_id = dd.id
            left join public.residential_complexes rc on rc.mahalla_id = m.id
            left join public.buildings b on b.complex_id = rc.id
            left join public.apartments a on a.building_id = b.id
            left join public.subscriptions s on s.apartment_id = a.id
            where p_district is null or dd.id = p_district
            group by dd.id, dd.name) x),
    'renewal', (
      -- share of subscriptions that ended in the window and were renewed (another payment started right after)
      select jsonb_build_object(
        'ended', count(*),
        'renewed', count(*) filter (where exists (
           select 1 from public.payments p2 where p2.subscription_id = p.subscription_id
             and p2.service_start = p.service_end + 1)))
      from public.payments p where p.service_end between p_from and p_to),
    'workers', (
      select coalesce(jsonb_agg(jsonb_build_object('name', x.full_name, 'total', x.total, 'done', x.done,
                                'rate', case when x.total = 0 then 0 else round(x.done * 100.0 / x.total, 1) end)
                                order by x.done desc), '[]')
      from (select e.full_name, count(t.id) filter (where t.status <> 'blocked') total,
                   count(t.id) filter (where t.status in ('done','not_placed')) done
            from public.employees e
            left join public.daily_tasks t on t.employee_id = e.id and t.task_date between p_from and p_to
            where e.position = 'worker' and e.is_active and not e.is_reserve
            group by e.id, e.full_name) x)
  );
end $$;

-- P&L. Cash revenue = money received in the period; accrued revenue = the part
-- of each payment's service period that falls inside the period.
create or replace function public.pnl_report(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cash bigint; v_accrued bigint; v_by_cat jsonb; v_cogs bigint; v_opex bigint; v_tax bigint;
        v_income_cat jsonb;
begin
  perform public.require_role('super_admin', 'finance_manager');
  select coalesce(sum(amount), 0) into v_cash from public.income_records
  where not is_void and received_on between p_from and p_to;

  select coalesce(sum(round(i.amount::numeric
           * greatest(0, least(i.service_end, p_to) - greatest(i.service_start, p_from) + 1)
           / (i.service_end - i.service_start + 1))), 0)
       + coalesce((select sum(amount) from public.income_records
                   where not is_void and service_start is null and received_on between p_from and p_to), 0)
  into v_accrued
  from public.income_records i
  where not i.is_void and i.service_start is not null
    and i.service_start <= p_to and i.service_end >= p_from;

  select coalesce(jsonb_object_agg(category, total), '{}') into v_by_cat
  from (select category, sum(amount) total from public.expenses
        where not is_void and spent_on between p_from and p_to group by category) x;
  select coalesce(jsonb_object_agg(category, total), '{}') into v_income_cat
  from (select category, sum(amount) total from public.income_records
        where not is_void and received_on between p_from and p_to group by category) x;

  select coalesce(sum(amount) filter (where category in ('salary','kpi','bags','gloves','uniform','transport')), 0),
         coalesce(sum(amount) filter (where category in ('marketing','software','other')), 0),
         coalesce(sum(amount) filter (where category = 'tax'), 0)
  into v_cogs, v_opex, v_tax
  from public.expenses where not is_void and spent_on between p_from and p_to;

  return jsonb_build_object(
    'from', p_from, 'to', p_to,
    'cash_revenue', v_cash, 'revenue', v_accrued, 'income_by_category', v_income_cat,
    'cost_of_service', v_cogs, 'gross_profit', v_accrued - v_cogs,
    'operating_expenses', v_opex, 'taxes', v_tax,
    'net_profit', v_accrued - v_cogs - v_opex - v_tax,
    'expenses_by_category', v_by_cat);
end $$;

-- ---------------------------------------------------------------------------
-- Demo data isolation
-- ---------------------------------------------------------------------------
create or replace function public.demo_data_counts() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'districts', (select count(*) from public.districts where is_demo),
    'apartments', (select count(*) from public.apartments where is_demo),
    'customers', (select count(*) from public.customers where is_demo),
    'employees', (select count(*) from public.employees where is_demo))
$$;

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
-- service-only entry points (bot / cron) — authenticated callers are rejected inside as well
revoke execute on function public.bot_register_apartment(uuid, uuid, integer, integer, text) from authenticated;
revoke execute on function public.create_payment_request(uuid, uuid, uuid, public.payment_method, text) from authenticated;
revoke execute on function public.attach_receipt(uuid, text, text, text, integer, text) from authenticated;
revoke execute on function public.create_complaint(uuid, uuid, text, text) from authenticated;
revoke execute on function public.queue_customer_notification(uuid, text, text, jsonb, text) from authenticated;
revoke execute on function public.notify_apartment(uuid, text, jsonb, text) from authenticated;
revoke execute on function public.notify_roles(public.app_role[], text, text, text, jsonb, text) from authenticated;
revoke execute on function public.write_audit(text, text, text, jsonb, jsonb, text) from authenticated;
