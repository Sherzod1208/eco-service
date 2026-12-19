-- Fix: CASE yields text; attendance.status is an enum, so cast explicitly.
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
  values (v_emp, v_date, (case when v_late then 'late' else 'present' end)::public.attendance_status, now(), p_lat, p_lng)
  on conflict (employee_id, work_date) do update
    set check_in_at = coalesce(public.attendance.check_in_at, excluded.check_in_at),
        status = case when public.attendance.check_in_at is null then excluded.status else public.attendance.status end,
        check_in_lat = coalesce(public.attendance.check_in_lat, excluded.check_in_lat),
        check_in_lng = coalesce(public.attendance.check_in_lng, excluded.check_in_lng)
  returning * into v_row;
  return to_jsonb(v_row);
end $$;
