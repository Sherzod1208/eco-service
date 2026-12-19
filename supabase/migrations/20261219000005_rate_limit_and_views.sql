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
