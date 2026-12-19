-- Rate limiting (fixed window) used by the bot webhook, Mini App API and login.
create or replace function public.hit_rate_limit(p_bucket text, p_max integer, p_window_seconds integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_hits integer;
begin
  insert into public.rate_limits(bucket, window_start, hits) values (p_bucket, now(), 1)
  on conflict (bucket) do update
    set hits = case when public.rate_limits.window_start < now() - make_interval(secs => p_window_seconds)
                    then 1 else public.rate_limits.hits + 1 end,
        window_start = case when public.rate_limits.window_start < now() - make_interval(secs => p_window_seconds)
                            then now() else public.rate_limits.window_start end
  returning hits into v_hits;
  return v_hits <= p_max;
end $$;
revoke execute on function public.hit_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text, integer, integer) to service_role;

-- Flat apartment view used by panels (RLS of the underlying tables applies: security_invoker).
create view public.apartment_overview with (security_invoker = true) as
select a.id, a.code, a.number, a.floor, a.qr_token, a.notes, a.is_demo, a.created_at,
       a.assigned_worker_id, a.assigned_manager_id,
       e.id as entrance_id, e.number as entrance_number,
       b.id as building_id, b.number as building_number,
       rc.id as complex_id, rc.name as complex_name,
       m.id as mahalla_id, m.name as mahalla_name,
       d.id as district_id, d.name as district_name, d.city,
       s.id as subscription_id, s.status as subscription_status, s.start_date, s.end_date, s.tariff_id,
       w.full_name as worker_name, mg.full_name as manager_name,
       lpad(b.number, 6, '0') || '-' || lpad(e.number::text, 3, '0') || '-' ||
         lpad(a.floor::text, 3, '0') || '-' || lpad(a.number, 6, '0') as sort_key
from public.apartments a
join public.entrances e on e.id = a.entrance_id
join public.buildings b on b.id = a.building_id
join public.residential_complexes rc on rc.id = b.complex_id
join public.mahallas m on m.id = rc.mahalla_id
join public.districts d on d.id = m.district_id
left join public.subscriptions s on s.apartment_id = a.id and s.status <> 'cancelled'
left join public.employees w on w.id = a.assigned_worker_id
left join public.employees mg on mg.id = a.assigned_manager_id;

grant select on public.apartment_overview to authenticated, service_role;

-- Connect a new building: creates entrances and numbered apartments atomically.
create or replace function public.create_building_with_apartments(
  p_complex_id uuid, p_number text, p_floors integer, p_entrances integer, p_per_floor integer,
  p_start_number integer default 1, p_has_lift boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_building uuid; v_entrance uuid; v_no integer := p_start_number; e integer; f integer; k integer; v_count integer := 0;
begin
  perform public.require_role('super_admin', 'commercial_manager', 'operations_manager');
  if p_floors not between 1 and 60 or p_entrances not between 1 and 30 or p_per_floor not between 1 and 30 then
    raise exception 'invalid_building_layout';
  end if;
  insert into public.buildings(complex_id, number, floors, has_lift, is_demo)
  values (p_complex_id, trim(p_number), p_floors, p_has_lift, (select is_demo from public.residential_complexes where id = p_complex_id))
  returning id into v_building;
  for e in 1..p_entrances loop
    insert into public.entrances(building_id, number) values (v_building, e) returning id into v_entrance;
    for f in 1..p_floors loop
      for k in 1..p_per_floor loop
        insert into public.apartments(building_id, entrance_id, floor, number) values (v_building, v_entrance, f, v_no::text);
        v_no := v_no + 1; v_count := v_count + 1;
      end loop;
    end loop;
  end loop;
  return jsonb_build_object('building_id', v_building, 'apartments', v_count);
end $$;
grant execute on function public.create_building_with_apartments(uuid, text, integer, integer, integer, integer, boolean) to authenticated;

-- Operations manager reviews a suspicious/problem task.
-- accept = photo is fine (clears the suspicious flag, task counts for KPI);
-- reject = task goes back to "pending" and the worker must redo it.
create or replace function public.manager_review_task(p_task_id uuid, p_accept boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_task public.daily_tasks;
begin
  perform public.require_role('super_admin', 'operations_manager');
  select * into v_task from public.daily_tasks where id = p_task_id for update;
  if not found then raise exception 'not_found'; end if;
  if p_accept then
    update public.task_photos set is_suspicious = false,
      suspicious_reason = coalesce(suspicious_reason, '') || ' → cleared'
    where task_id = p_task_id and is_suspicious;
    update public.daily_tasks set needs_cleanup = false where id = p_task_id;
  else
    update public.daily_tasks set status = 'pending', qr_verified = false, completed_at = null where id = p_task_id;
    insert into public.task_status_history(task_id, from_status, to_status, changed_by, note)
    values (p_task_id, v_task.status, 'pending', auth.uid(), coalesce(p_note, 'rejected by manager'));
  end if;
  perform public.write_audit(case when p_accept then 'task.review_accepted' else 'task.review_rejected' end,
                             'daily_tasks', p_task_id::text, null, jsonb_build_object('note', p_note));
end $$;
grant execute on function public.manager_review_task(uuid, boolean, text) to authenticated;
-- task_photos must stay immutable except for this review flag
drop trigger if exists task_photos_guard on public.task_photos;
create or replace function public.task_photos_guard() returns trigger language plpgsql as $$
begin
  if new.storage_path <> old.storage_path or new.sha256 <> old.sha256 or new.task_id <> old.task_id then
    raise exception 'Records in task_photos are immutable.';
  end if;
  return new;
end $$;
create trigger task_photos_guard before update on public.task_photos for each row execute function public.task_photos_guard();
