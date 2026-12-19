-- ECO SERVICE — RBAC helpers, Row Level Security and private storage

-- ---------------------------------------------------------------------------
-- Helpers (security definer so they can read users/employees under RLS)
-- ---------------------------------------------------------------------------
create or replace function public.tz_today() returns date
language sql stable as $$ select (now() at time zone 'Asia/Tashkent')::date $$;

-- Role of the signed-in staff member; NULL when blocked or not staff.
-- Because every policy goes through this function, blocking a user revokes
-- access to all data on their very next request.
create or replace function public.current_app_role() returns public.app_role
language sql stable security definer set search_path = public as $$
  select u.role from public.users u
  where u.id = auth.uid() and u.is_active
$$;

create or replace function public.has_role(variadic roles public.app_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.current_app_role() = any(roles), false)
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select public.current_app_role() is not null
$$;

create or replace function public.is_manager() returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_role('super_admin','commercial_manager','operations_manager','finance_manager')
$$;

create or replace function public.current_employee_id() returns uuid
language sql stable security definer set search_path = public as $$
  select e.id from public.employees e
  join public.users u on u.id = e.user_id
  where e.user_id = auth.uid() and e.is_active and u.is_active
$$;

create or replace function public.has_permission(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when public.current_app_role() is null then false
    when public.current_app_role() = 'super_admin' then true
    else coalesce(
      (select up.granted from public.user_permissions up where up.user_id = auth.uid() and up.permission = p),
      exists (select 1 from public.role_permissions rp where rp.role = public.current_app_role() and rp.permission = p)
    )
  end
$$;

create or replace function public.require_role(variadic roles public.app_role[]) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  -- service_role (server jobs, bot) bypasses the check
  if coalesce(auth.role(), '') = 'service_role' or current_user in ('postgres', 'service_role') then
    return;
  end if;
  if not public.has_role(variadic roles) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Enable RLS everywhere
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

-- Tables that are only reachable through the service role / definer functions
-- (bot_sessions, rate_limits) get no policies at all.

-- Reference data readable by every active staff member
do $$
declare t text;
begin
  foreach t in array array['roles','permissions','role_permissions','districts','mahallas',
                           'residential_complexes','buildings','entrances','tariffs']
  loop
    execute format('create policy staff_read on public.%I for select to authenticated using (public.is_staff())', t);
  end loop;
end $$;

-- Geography & tariffs: super admin + commercial + operations may edit
do $$
declare t text;
begin
  foreach t in array array['districts','mahallas','residential_complexes','buildings','entrances']
  loop
    execute format($p$create policy managers_write on public.%I for all to authenticated
      using (public.has_role('super_admin','commercial_manager','operations_manager'))
      with check (public.has_role('super_admin','commercial_manager','operations_manager'))$p$, t);
  end loop;
end $$;

create policy admin_write on public.tariffs for all to authenticated
  using (public.has_role('super_admin')) with check (public.has_role('super_admin'));
create policy admin_write on public.role_permissions for all to authenticated
  using (public.has_role('super_admin')) with check (public.has_role('super_admin'));

-- users
create policy self_or_manager_read on public.users for select to authenticated
  using (id = auth.uid() or public.is_manager());
create policy admin_write on public.users for all to authenticated
  using (public.has_role('super_admin')) with check (public.has_role('super_admin'));

create policy admin_read on public.user_permissions for select to authenticated
  using (user_id = auth.uid() or public.has_role('super_admin'));
create policy admin_write on public.user_permissions for all to authenticated
  using (public.has_role('super_admin')) with check (public.has_role('super_admin'));

-- employees: managers see all; a worker sees only their own row
create policy read_employees on public.employees for select to authenticated
  using (public.is_manager() or id = public.current_employee_id());
create policy write_employees on public.employees for all to authenticated
  using (public.has_role('super_admin','operations_manager','finance_manager'))
  with check (public.has_role('super_admin','operations_manager','finance_manager'));

-- customers & membership: managers only (workers never see customer PII)
create policy managers_read on public.customers for select to authenticated using (public.is_manager());
create policy managers_write on public.customers for all to authenticated
  using (public.has_role('super_admin','commercial_manager','operations_manager'))
  with check (public.has_role('super_admin','commercial_manager','operations_manager'));
create policy managers_read on public.apartment_members for select to authenticated using (public.is_manager());
create policy managers_write on public.apartment_members for all to authenticated
  using (public.has_role('super_admin','commercial_manager','operations_manager'))
  with check (public.has_role('super_admin','commercial_manager','operations_manager'));

-- apartments: managers all, worker only assigned ones
create policy read_apartments on public.apartments for select to authenticated
  using (public.is_manager() or assigned_worker_id = public.current_employee_id());
create policy write_apartments on public.apartments for all to authenticated
  using (public.has_role('super_admin','commercial_manager','operations_manager'))
  with check (public.has_role('super_admin','commercial_manager','operations_manager'));

-- CRM
create policy crm_read on public.crm_leads for select to authenticated
  using (public.has_role('super_admin','commercial_manager','operations_manager'));
create policy crm_write on public.crm_leads for all to authenticated
  using (public.has_role('super_admin','commercial_manager'))
  with check (public.has_role('super_admin','commercial_manager'));
create policy crm_read on public.crm_activities for select to authenticated
  using (public.has_role('super_admin','commercial_manager','operations_manager'));
create policy crm_insert on public.crm_activities for insert to authenticated
  with check (public.has_role('super_admin','commercial_manager'));

-- subscriptions: managers read; writes only through definer functions
create policy managers_read on public.subscriptions for select to authenticated using (public.is_manager());
create policy worker_read_own on public.subscriptions for select to authenticated
  using (exists (select 1 from public.apartments a where a.id = apartment_id
                 and a.assigned_worker_id = public.current_employee_id()));
create policy admin_write on public.subscriptions for update to authenticated
  using (public.has_role('super_admin','finance_manager'))
  with check (public.has_role('super_admin','finance_manager'));

-- payments: finance + super admin; commercial/ops may read requests status
do $$
declare t text;
begin
  foreach t in array array['payment_requests','payment_receipts','payments','income_records','expenses','payroll']
  loop
    execute format($p$create policy finance_read on public.%I for select to authenticated
      using (public.has_role('super_admin','finance_manager'))$p$, t);
  end loop;
end $$;
create policy finance_write on public.expenses for insert to authenticated
  with check (public.has_role('super_admin','finance_manager'));
create policy finance_void on public.expenses for update to authenticated
  using (public.has_role('super_admin','finance_manager'))
  with check (public.has_role('super_admin','finance_manager'));
create policy finance_write on public.income_records for insert to authenticated
  with check (public.has_role('super_admin','finance_manager') and payment_id is null);
create policy finance_void on public.income_records for update to authenticated
  using (public.has_role('super_admin','finance_manager'))
  with check (public.has_role('super_admin','finance_manager'));
create policy own_payroll on public.payroll for select to authenticated
  using (employee_id = public.current_employee_id());

-- assignments, attendance
create policy managers_read on public.employee_assignments for select to authenticated using (public.is_manager());
create policy own_read on public.employee_assignments for select to authenticated
  using (employee_id = public.current_employee_id());

create policy managers_read on public.attendance for select to authenticated using (public.is_manager());
create policy own_read on public.attendance for select to authenticated
  using (employee_id = public.current_employee_id());
create policy ops_write on public.attendance for all to authenticated
  using (public.has_role('super_admin','operations_manager'))
  with check (public.has_role('super_admin','operations_manager'));

-- tasks: worker only own tasks; changes only through complete_task()
create policy managers_read on public.daily_tasks for select to authenticated using (public.is_manager());
create policy own_read on public.daily_tasks for select to authenticated
  using (employee_id = public.current_employee_id());
create policy managers_read on public.task_photos for select to authenticated using (public.is_manager());
create policy own_read on public.task_photos for select to authenticated
  using (employee_id = public.current_employee_id());
create policy managers_read on public.task_status_history for select to authenticated using (public.is_manager());
create policy own_read on public.task_status_history for select to authenticated
  using (exists (select 1 from public.daily_tasks t where t.id = task_id and t.employee_id = public.current_employee_id()));

-- complaints
create policy managers_read on public.complaints for select to authenticated using (public.is_manager());
create policy ops_write on public.complaints for update to authenticated
  using (public.has_role('super_admin','operations_manager','commercial_manager'))
  with check (public.has_role('super_admin','operations_manager','commercial_manager'));

-- contracts & documents
create policy docs_read on public.contracts for select to authenticated using (public.is_manager());
create policy docs_write on public.contracts for all to authenticated
  using (public.has_role('super_admin','commercial_manager','finance_manager'))
  with check (public.has_role('super_admin','commercial_manager','finance_manager'));
create policy docs_read on public.employee_documents for select to authenticated
  using (public.has_role('super_admin','finance_manager','operations_manager'));
create policy docs_write on public.employee_documents for insert to authenticated
  with check (public.has_role('super_admin','finance_manager'));

-- KPI
create policy kpi_rules_read on public.kpi_rules for select to authenticated using (public.is_staff());
create policy kpi_rules_write on public.kpi_rules for all to authenticated
  using (public.has_role('super_admin')) with check (public.has_role('super_admin'));
create policy kpi_read on public.kpi_records for select to authenticated
  using (public.has_role('super_admin','finance_manager','operations_manager')
         or employee_id = public.current_employee_id());

-- notifications: own in-app notifications
create policy own_read on public.notifications for select to authenticated
  using (user_id = auth.uid() and public.is_staff());
create policy own_mark_read on public.notifications for update to authenticated
  using (user_id = auth.uid() and public.is_staff())
  with check (user_id = auth.uid());

-- audit log: super admin only
create policy admin_read on public.audit_logs for select to authenticated using (public.has_role('super_admin'));

-- settings: staff read, admin write
create policy staff_read on public.system_settings for select to authenticated using (public.is_staff());
create policy admin_write on public.system_settings for all to authenticated
  using (public.has_role('super_admin')) with check (public.has_role('super_admin'));

create policy admin_read on public.job_runs for select to authenticated using (public.has_role('super_admin'));

-- Nothing in public is reachable by anonymous visitors.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;

-- ---------------------------------------------------------------------------
-- Private storage buckets
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('receipts', 'receipts', false, 10485760, array['image/jpeg','image/png','image/webp','application/pdf']),
  ('task-photos', 'task-photos', false, 8388608, array['image/jpeg','image/png','image/webp']),
  ('documents', 'documents', false, 20971520, null)
on conflict (id) do nothing;

create policy receipts_finance_read on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and public.has_role('super_admin','finance_manager'));

create policy task_photos_manager_read on storage.objects for select to authenticated
  using (bucket_id = 'task-photos' and public.is_manager());
-- worker uploads into a folder named after their employee id
create policy task_photos_worker_rw on storage.objects for select to authenticated
  using (bucket_id = 'task-photos' and (storage.foldername(name))[1] = public.current_employee_id()::text);
create policy task_photos_worker_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'task-photos' and (storage.foldername(name))[1] = public.current_employee_id()::text);

create policy documents_read on storage.objects for select to authenticated
  using (bucket_id = 'documents' and public.is_manager());
create policy documents_write on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and public.has_role('super_admin','finance_manager','commercial_manager'));
