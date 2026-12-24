-- Service proof without door stickers: photo + the worker's GPS position at the building.
-- Additive: new nullable columns, no data removed. complete_task gains three optional
-- arguments (the old signature is dropped so the call is not ambiguous).
alter table public.daily_tasks
  add column if not exists geo_verified boolean not null default false,
  add column if not exists geo_distance_m integer,
  add column if not exists done_lat double precision,
  add column if not exists done_lng double precision,
  add column if not exists done_accuracy_m integer;

drop function if exists public.complete_task(uuid, public.task_status, text, text, text, integer,
  public.problem_type, text, text, timestamptz);

create or replace function public.complete_task(
  p_task_id uuid, p_action public.task_status, p_qr_token text default null,
  p_photo_path text default null, p_photo_sha256 text default null, p_photo_size integer default null,
  p_problem public.problem_type default null, p_note text default null,
  p_client_op_id text default null, p_client_time timestamptz default null,
  p_lat double precision default null, p_lng double precision default null, p_accuracy double precision default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_emp uuid := public.current_employee_id(); v_task public.daily_tasks; v_sub public.subscriptions;
  v_apt public.apartments; v_suspicious boolean := false; v_reason text; v_prev public.task_status;
  v_blat double precision; v_blng double precision; v_dist integer; v_geo boolean := false; v_limit integer;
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
    -- No door stickers: proof is the photo plus the phone's location at the building.
    -- A QR code is still accepted (old stickers), but must match if given.
    if p_qr_token is not null and p_qr_token <> v_apt.qr_token then raise exception 'qr_mismatch'; end if;
    if p_photo_path is null or p_photo_sha256 is null then raise exception 'photo_required'; end if;
    if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
      raise exception 'location_required';
    end if;
    select coalesce(b.lat, rc.lat), coalesce(b.lng, rc.lng) into v_blat, v_blng
    from public.buildings b join public.residential_complexes rc on rc.id = b.complex_id
    where b.id = v_apt.building_id;
    if v_blat is not null then
      -- haversine distance in metres
      v_dist := round(2 * 6371000 * asin(sqrt(
        power(sin(radians(p_lat - v_blat) / 2), 2)
        + cos(radians(v_blat)) * cos(radians(p_lat)) * power(sin(radians(p_lng - v_blng) / 2), 2))));
      -- GPS indoors is rough: allow 150 m plus the phone's own reported accuracy (capped)
      v_limit := 150 + least(coalesce(p_accuracy, 0), 150)::integer;
      v_geo := v_dist <= v_limit;
    end if;
  end if;
  if p_action = 'problem' and p_problem is null then raise exception 'problem_type_required'; end if;

  if p_photo_path is not null then
    if split_part(p_photo_path, '/', 1) <> v_emp::text then raise exception 'invalid_photo_path'; end if;
    if p_photo_sha256 !~ '^[0-9a-f]{64}$' then raise exception 'invalid_photo_hash'; end if;
    if exists (select 1 from public.task_photos where sha256 = p_photo_sha256) then
      v_suspicious := true; v_reason := 'duplicate_photo';
    elsif p_client_time is not null and abs(extract(epoch from (now() - p_client_time))) > 6 * 3600 then
      v_suspicious := true; v_reason := 'stale_capture_time';
    elsif p_action = 'done' and v_dist is not null and not v_geo then
      v_suspicious := true; v_reason := 'far_from_building';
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
      qr_verified = (p_action = 'done' and p_qr_token is not null),
      geo_verified = (p_action = 'done' and v_geo),
      geo_distance_m = case when p_action = 'done' then v_dist end,
      done_lat = case when p_action = 'done' then p_lat end,
      done_lng = case when p_action = 'done' then p_lng end,
      done_accuracy_m = case when p_action = 'done' then round(p_accuracy)::integer end,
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

  return jsonb_build_object('ok', true, 'status', p_action, 'suspicious', v_suspicious,
                            'geo_verified', v_geo, 'distance_m', v_dist);
end $$;

revoke execute on function public.complete_task(uuid, public.task_status, text, text, text, integer,
  public.problem_type, text, text, timestamptz, double precision, double precision, double precision) from public, anon;
grant execute on function public.complete_task(uuid, public.task_status, text, text, text, integer,
  public.problem_type, text, text, timestamptz, double precision, double precision, double precision) to authenticated, service_role;
