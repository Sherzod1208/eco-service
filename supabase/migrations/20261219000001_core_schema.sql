-- ECO SERVICE — core schema
-- Timezone: Asia/Tashkent. Currency: UZS (stored as bigint so'm, no fractions).

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.app_role as enum (
  'super_admin', 'commercial_manager', 'operations_manager', 'finance_manager', 'worker'
);
create type public.crm_status as enum (
  'new', 'negotiating', 'contract_preparing', 'contract_signed', 'active', 'rejected'
);
create type public.crm_org_type as enum (
  'mahalla', 'jek', 'management_company', 'residential_complex', 'district_inspector', 'individual', 'other'
);
create type public.tariff_type as enum ('one_time', 'every_other_day', 'daily', 'premium', 'individual');
create type public.subscription_status as enum ('active', 'pending_payment', 'expired', 'paused', 'cancelled');
create type public.payment_request_status as enum ('pending', 'approved', 'rejected');
create type public.payment_method as enum ('payme_transfer', 'click_transfer', 'bank_transfer', 'payme_api', 'click_api');
create type public.task_status as enum ('pending', 'done', 'not_placed', 'problem', 'blocked');
create type public.problem_type as enum (
  'lift_broken', 'entrance_closed', 'bag_torn', 'excess_waste', 'hazardous_waste', 'wrong_apartment', 'other'
);
create type public.complaint_status as enum ('open', 'in_progress', 'resolved', 'rejected');
create type public.attendance_status as enum ('present', 'late', 'absent', 'excused');
create type public.record_status as enum ('draft', 'approved', 'paid', 'void');
create type public.expense_category as enum (
  'salary', 'kpi', 'bags', 'gloves', 'uniform', 'transport', 'marketing', 'tax', 'software', 'other'
);
create type public.income_category as enum ('subscription', 'one_time', 'extra');
create type public.lang as enum ('uz', 'ru');

-- ---------------------------------------------------------------------------
-- Access control
-- ---------------------------------------------------------------------------
create table public.roles (
  code public.app_role primary key,
  name_uz text not null,
  name_ru text not null,
  description text
);

create table public.permissions (
  code text primary key,
  description text not null
);

create table public.role_permissions (
  role public.app_role not null references public.roles(code) on delete cascade,
  permission text not null references public.permissions(code) on delete cascade,
  primary key (role, permission)
);

-- Staff profiles (1:1 with auth.users). Customers live in public.customers.
create table public.users (
  id uuid primary key references auth.users(id) on delete restrict,
  email text not null unique,
  full_name text not null,
  phone text,
  role public.app_role not null,
  is_active boolean not null default true,
  blocked_at timestamptz,
  blocked_reason text,
  language public.lang not null default 'uz',
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_permissions (
  user_id uuid not null references public.users(id) on delete cascade,
  permission text not null references public.permissions(code) on delete cascade,
  granted boolean not null default true,
  primary key (user_id, permission)
);

create table public.employees (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references public.users(id) on delete restrict,
  full_name text not null,
  phone text,
  position public.app_role not null,
  is_reserve boolean not null default false,
  workload_limit integer not null default 400 check (workload_limit > 0),
  base_salary bigint not null default 0 check (base_salary >= 0),
  hire_date date not null default current_date,
  fire_date date,
  telegram_id bigint unique,
  is_active boolean not null default true,
  notes text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index employees_position_idx on public.employees(position) where is_active;

-- ---------------------------------------------------------------------------
-- Geography: City → District → Mahalla → Complex → Building → Entrance → Floor → Apartment
-- ---------------------------------------------------------------------------
create table public.districts (
  id uuid primary key default gen_random_uuid(),
  city text not null default 'Toshkent',
  name text not null,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  unique (city, name)
);

create table public.mahallas (
  id uuid primary key default gen_random_uuid(),
  district_id uuid not null references public.districts(id) on delete restrict,
  name text not null,
  chairman_name text,
  chairman_phone text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  unique (district_id, name)
);
create index mahallas_district_idx on public.mahallas(district_id);

create table public.residential_complexes (
  id uuid primary key default gen_random_uuid(),
  mahalla_id uuid not null references public.mahallas(id) on delete restrict,
  name text not null,
  address text,
  management_company text,
  management_phone text,
  waste_point text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  unique (mahalla_id, name)
);
create index complexes_mahalla_idx on public.residential_complexes(mahalla_id);

create table public.buildings (
  id uuid primary key default gen_random_uuid(),
  complex_id uuid not null references public.residential_complexes(id) on delete restrict,
  number text not null,
  address text,
  floors integer not null default 9 check (floors between 1 and 100),
  has_lift boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  unique (complex_id, number)
);
create index buildings_complex_idx on public.buildings(complex_id);

create table public.entrances (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings(id) on delete restrict,
  number integer not null check (number > 0),
  access_code text,
  is_demo boolean not null default false,
  unique (building_id, number)
);
create index entrances_building_idx on public.entrances(building_id);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  phone text not null,
  telegram_id bigint unique,
  telegram_username text,
  language public.lang not null default 'uz',
  accepted_terms_at timestamptz,
  is_blocked boolean not null default false,
  notes text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index customers_phone_uidx on public.customers(phone);

create table public.apartments (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,                    -- human readable unique ID, e.g. ES-000123
  building_id uuid not null references public.buildings(id) on delete restrict,
  entrance_id uuid not null references public.entrances(id) on delete restrict,
  floor integer not null check (floor >= -2 and floor <= 100),
  number text not null,
  qr_token text not null unique default encode(extensions.gen_random_bytes(12), 'hex'),
  assigned_worker_id uuid references public.employees(id) on delete set null,
  assigned_manager_id uuid references public.employees(id) on delete set null,
  sort_order integer not null default 0,
  notes text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (building_id, number)
);
create index apartments_worker_idx on public.apartments(assigned_worker_id);
create index apartments_manager_idx on public.apartments(assigned_manager_id);
create index apartments_entrance_idx on public.apartments(entrance_id, floor);

create sequence public.apartment_code_seq start 1;

create table public.apartment_members (
  apartment_id uuid not null references public.apartments(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  is_owner boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (apartment_id, customer_id)
);
create index apartment_members_customer_idx on public.apartment_members(customer_id);

-- ---------------------------------------------------------------------------
-- CRM (commercial manager)
-- ---------------------------------------------------------------------------
create table public.crm_leads (
  id uuid primary key default gen_random_uuid(),
  org_type public.crm_org_type not null default 'individual',
  name text not null,
  contact_person text,
  phone text,
  email text,
  district_id uuid references public.districts(id) on delete set null,
  complex_id uuid references public.residential_complexes(id) on delete set null,
  status public.crm_status not null default 'new',
  potential_apartments integer check (potential_apartments >= 0),
  owner_id uuid references public.users(id) on delete set null,
  next_contact_at timestamptz,
  rejection_reason text,
  notes text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index crm_leads_status_idx on public.crm_leads(status);

create table public.crm_activities (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.crm_leads(id) on delete cascade,
  kind text not null check (kind in ('note', 'call', 'meeting', 'status_change', 'document')),
  body text not null,
  from_status public.crm_status,
  to_status public.crm_status,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index crm_activities_lead_idx on public.crm_activities(lead_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Tariffs & subscriptions
-- ---------------------------------------------------------------------------
create table public.tariffs (
  id uuid primary key default gen_random_uuid(),
  name_uz text not null,
  name_ru text not null,
  type public.tariff_type not null,
  price bigint not null check (price >= 0),
  duration_days integer not null check (duration_days between 1 and 366),
  max_bags integer not null default 2 check (max_bags > 0),
  max_weight_kg numeric(6,2) not null default 10,
  rules_uz text,
  rules_ru text,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  apartment_id uuid not null references public.apartments(id) on delete restrict,
  tariff_id uuid not null references public.tariffs(id) on delete restrict,
  customer_id uuid references public.customers(id) on delete set null,
  status public.subscription_status not null default 'pending_payment',
  start_date date,
  end_date date,
  paused_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date)
);
-- One live subscription per apartment, no matter how many family members.
create unique index subscriptions_one_live_per_apartment
  on public.subscriptions(apartment_id) where status <> 'cancelled';
create index subscriptions_status_end_idx on public.subscriptions(status, end_date);

-- ---------------------------------------------------------------------------
-- Payments (manual verification phase; architecture ready for Payme/Click API)
-- ---------------------------------------------------------------------------
create table public.payment_requests (
  id uuid primary key default gen_random_uuid(),
  apartment_id uuid not null references public.apartments(id) on delete restrict,
  customer_id uuid not null references public.customers(id) on delete restrict,
  tariff_id uuid not null references public.tariffs(id) on delete restrict,
  amount bigint not null check (amount > 0),
  method public.payment_method not null,
  status public.payment_request_status not null default 'pending',
  provider_ref text,            -- reserved for Payme/Click API transaction id
  customer_comment text,
  reviewed_by uuid references public.users(id),
  reviewed_at timestamptz,
  reject_reason text,
  created_at timestamptz not null default now()
);
create index payment_requests_status_idx on public.payment_requests(status, created_at);
create index payment_requests_apartment_idx on public.payment_requests(apartment_id);

create table public.payment_receipts (
  id uuid primary key default gen_random_uuid(),
  payment_request_id uuid not null references public.payment_requests(id) on delete restrict,
  storage_path text not null unique,
  file_sha256 text not null,
  mime_type text not null,
  size_bytes integer not null check (size_bytes > 0),
  telegram_file_unique_id text,
  duplicate_of uuid references public.payment_receipts(id),
  created_at timestamptz not null default now()
);
create index payment_receipts_hash_idx on public.payment_receipts(file_sha256);
create index payment_receipts_tg_idx on public.payment_receipts(telegram_file_unique_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  payment_request_id uuid not null unique references public.payment_requests(id) on delete restrict,
  apartment_id uuid not null references public.apartments(id) on delete restrict,
  subscription_id uuid not null references public.subscriptions(id) on delete restrict,
  customer_id uuid not null references public.customers(id) on delete restrict,
  amount bigint not null check (amount > 0),
  method public.payment_method not null,
  transaction_ref text not null,
  paid_on date not null,
  service_start date not null,
  service_end date not null,
  approved_by uuid not null references public.users(id),
  approved_at timestamptz not null default now(),
  check (service_end >= service_start)
);
-- The same bank transaction can never be approved twice.
create unique index payments_transaction_uidx on public.payments(method, lower(transaction_ref));
create index payments_paid_on_idx on public.payments(paid_on);

-- ---------------------------------------------------------------------------
-- Operations
-- ---------------------------------------------------------------------------
create table public.employee_assignments (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete restrict,
  building_id uuid not null references public.buildings(id) on delete restrict,
  entrance_id uuid references public.entrances(id) on delete restrict,
  kind text not null check (kind in ('worker', 'manager')),
  apartments_count integer not null default 0,
  assigned_by uuid references public.users(id),
  started_at timestamptz not null default now(),
  ended_at timestamptz
);
create index employee_assignments_emp_idx on public.employee_assignments(employee_id) where ended_at is null;

create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete restrict,
  work_date date not null,
  status public.attendance_status not null default 'present',
  check_in_at timestamptz,
  check_out_at timestamptz,
  check_in_lat numeric(9,6),
  check_in_lng numeric(9,6),
  report text,
  marked_by uuid references public.users(id),
  created_at timestamptz not null default now(),
  unique (employee_id, work_date)
);

create table public.daily_tasks (
  id uuid primary key default gen_random_uuid(),
  task_date date not null,
  apartment_id uuid not null references public.apartments(id) on delete restrict,
  subscription_id uuid not null references public.subscriptions(id) on delete restrict,
  employee_id uuid references public.employees(id) on delete set null,
  original_employee_id uuid references public.employees(id) on delete set null,
  status public.task_status not null default 'pending',
  problem public.problem_type,
  note text,
  qr_verified boolean not null default false,
  completed_at timestamptz,
  client_completed_at timestamptz,
  sort_key text not null default '',
  needs_cleanup boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (apartment_id, task_date)   -- never two tasks for one apartment on one day
);
create index daily_tasks_emp_date_idx on public.daily_tasks(employee_id, task_date);
create index daily_tasks_date_status_idx on public.daily_tasks(task_date, status);

create table public.task_photos (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.daily_tasks(id) on delete restrict,
  employee_id uuid not null references public.employees(id) on delete restrict,
  kind text not null default 'service' check (kind in ('service', 'problem', 'cleanup')),
  storage_path text not null unique,
  sha256 text not null,
  size_bytes integer,
  captured_at timestamptz,
  uploaded_at timestamptz not null default now(),
  is_suspicious boolean not null default false,
  suspicious_reason text
);
create index task_photos_hash_idx on public.task_photos(sha256);
create index task_photos_task_idx on public.task_photos(task_id);

create table public.task_status_history (
  id bigint generated always as identity primary key,
  task_id uuid not null references public.daily_tasks(id) on delete cascade,
  from_status public.task_status,
  to_status public.task_status not null,
  changed_by uuid references public.users(id),
  note text,
  client_op_id text unique,          -- idempotency key for offline sync
  created_at timestamptz not null default now()
);
create index task_status_history_task_idx on public.task_status_history(task_id);

create table public.complaints (
  id uuid primary key default gen_random_uuid(),
  apartment_id uuid references public.apartments(id) on delete restrict,
  customer_id uuid references public.customers(id) on delete set null,
  task_id uuid references public.daily_tasks(id) on delete set null,
  category text not null default 'missed_pickup'
    check (category in ('missed_pickup', 'quality', 'worker_behavior', 'payment', 'other')),
  body text not null,
  status public.complaint_status not null default 'open',
  assigned_to uuid references public.users(id),
  resolution text,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index complaints_status_idx on public.complaints(status, created_at desc);

-- ---------------------------------------------------------------------------
-- Documents & contracts
-- ---------------------------------------------------------------------------
create table public.contracts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('customer', 'organization', 'employment', 'legal', 'supplier')),
  number text,
  title text not null,
  lead_id uuid references public.crm_leads(id) on delete set null,
  employee_id uuid references public.employees(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'sent', 'signed', 'expired', 'terminated')),
  signed_on date,
  valid_until date,
  amount bigint,
  storage_path text,
  notes text,
  created_by uuid references public.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.employee_documents (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete restrict,
  doc_type text not null check (doc_type in ('passport', 'contract', 'medical', 'id_card', 'other')),
  title text not null,
  storage_path text not null,
  expires_on date,
  uploaded_by uuid references public.users(id),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Finance
-- ---------------------------------------------------------------------------
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  spent_on date not null,
  category public.expense_category not null,
  amount bigint not null check (amount > 0),
  description text,
  payroll_id uuid,
  is_void boolean not null default false,
  void_reason text,
  voided_by uuid references public.users(id),
  created_by uuid references public.users(id),
  created_at timestamptz not null default now()
);
create index expenses_date_idx on public.expenses(spent_on);

create table public.income_records (
  id uuid primary key default gen_random_uuid(),
  received_on date not null,
  category public.income_category not null,
  amount bigint not null check (amount > 0),
  payment_id uuid unique references public.payments(id) on delete restrict,
  service_start date,
  service_end date,
  description text,
  is_void boolean not null default false,
  void_reason text,
  created_by uuid references public.users(id),
  created_at timestamptz not null default now()
);
create index income_records_date_idx on public.income_records(received_on);

create table public.kpi_rules (
  id uuid primary key default gen_random_uuid(),
  role public.app_role not null,
  rate_per_apartment bigint not null check (rate_per_apartment >= 0),
  calculation_period text not null default 'monthly' check (calculation_period in ('monthly')),
  min_completion_rate numeric(5,2) not null default 80 check (min_completion_rate between 0 and 100),
  quality_coefficient_enabled boolean not null default true,
  bonus_amount bigint not null default 0,
  bonus_threshold_rate numeric(5,2) not null default 98,
  rule_text text,
  is_active boolean not null default true,
  updated_by uuid references public.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index kpi_rules_active_role_uidx on public.kpi_rules(role) where is_active;

create table public.kpi_records (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete restrict,
  period_month date not null check (extract(day from period_month) = 1),
  role public.app_role not null,
  apartments_count integer not null default 0,
  eligible_apartments integer not null default 0,
  rate bigint not null,
  base_amount bigint not null default 0,
  quality_coefficient numeric(5,4) not null default 1,
  bonus bigint not null default 0,
  adjustment bigint not null default 0,
  adjustment_reason text,
  total bigint not null default 0,
  details jsonb not null default '{}'::jsonb,
  status public.record_status not null default 'draft',
  calculated_at timestamptz not null default now(),
  approved_by uuid references public.users(id),
  approved_at timestamptz,
  unique (employee_id, period_month)
);

create table public.payroll (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete restrict,
  period_month date not null check (extract(day from period_month) = 1),
  base_salary bigint not null default 0,
  kpi_amount bigint not null default 0,
  deductions bigint not null default 0,
  total bigint not null default 0,
  status public.record_status not null default 'draft',
  approved_by uuid references public.users(id),
  approved_at timestamptz,
  paid_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  unique (employee_id, period_month)
);
alter table public.expenses
  add constraint expenses_payroll_fk foreign key (payroll_id) references public.payroll(id);

-- ---------------------------------------------------------------------------
-- Notifications, audit, settings, bot
-- ---------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers(id) on delete cascade,
  user_id uuid references public.users(id) on delete cascade,
  channel text not null default 'telegram' check (channel in ('telegram', 'in_app')),
  type text not null,
  title text,
  body text not null,
  payload jsonb not null default '{}'::jsonb,
  dedupe_key text unique,    -- makes reminder/notification jobs idempotent
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'skipped')),
  attempts integer not null default 0,
  last_error text,
  sent_at timestamptz,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  check (customer_id is not null or user_id is not null)
);
create index notifications_queue_idx on public.notifications(status, created_at) where status = 'queued';
create index notifications_user_idx on public.notifications(user_id, created_at desc);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid,
  actor_type text not null default 'user' check (actor_type in ('user', 'customer', 'system', 'bot')),
  action text not null,
  entity text not null,
  entity_id text,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_entity_idx on public.audit_logs(entity, entity_id);
create index audit_logs_actor_idx on public.audit_logs(actor_id, created_at desc);
create index audit_logs_created_idx on public.audit_logs(created_at desc);

create table public.system_settings (
  key text primary key,
  value jsonb not null,
  description text,
  updated_by uuid references public.users(id),
  updated_at timestamptz not null default now()
);

create table public.bot_sessions (
  telegram_id bigint primary key,
  state text not null default 'start',
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table public.rate_limits (
  bucket text primary key,
  window_start timestamptz not null,
  hits integer not null
);

create table public.job_runs (
  id bigint generated always as identity primary key,
  job text not null,
  run_for date not null,
  result jsonb,
  created_at timestamptz not null default now()
);
create index job_runs_job_idx on public.job_runs(job, created_at desc);

-- ---------------------------------------------------------------------------
-- updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['users','employees','customers','apartments','crm_leads','tariffs',
                           'subscriptions','daily_tasks','complaints','contracts','kpi_rules']
  loop
    execute format('create trigger %I_touch before update on public.%I
                    for each row execute function public.touch_updated_at()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Financial records are never silently removed
-- ---------------------------------------------------------------------------
create or replace function public.forbid_delete() returns trigger
language plpgsql as $$
begin
  raise exception 'Delete is not allowed on %. Use void/reject instead.', tg_table_name
    using errcode = 'P0001';
end $$;

create or replace function public.forbid_update() returns trigger
language plpgsql as $$
begin
  raise exception 'Records in % are immutable.', tg_table_name using errcode = 'P0001';
end $$;

do $$
declare t text;
begin
  foreach t in array array['payments','payment_requests','payment_receipts','income_records',
                           'expenses','payroll','kpi_records','audit_logs','task_photos',
                           'task_status_history','attendance']
  loop
    execute format('create trigger %I_no_delete before delete on public.%I
                    for each row execute function public.forbid_delete()', t, t);
  end loop;
end $$;

create trigger payments_immutable before update on public.payments
  for each row execute function public.forbid_update();
create trigger audit_logs_immutable before update on public.audit_logs
  for each row execute function public.forbid_update();
