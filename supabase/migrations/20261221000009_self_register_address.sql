-- Mijoz o'z manzilini o'zi qo'shadi: tuman/majmua/uy/xonadon kerak bo'lsa avtomatik yaratiladi.
-- Yangi yaratilgan majmua va uylar "needs_review" belgisi bilan chiqadi — hodim faqat tasdiqlaydi.

alter table public.residential_complexes add column if not exists needs_review boolean not null default false;
alter table public.buildings add column if not exists needs_review boolean not null default false;

create or replace function public.self_register_address(
  p_customer_id uuid, p_district text, p_complex text, p_house text,
  p_entrance integer, p_floor integer, p_number text,
  p_lat double precision default null, p_lng double precision default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_district uuid; v_mahalla uuid; v_complex uuid; v_building uuid; v_floors integer;
  v_lat double precision := case when p_lat between -90 and 90 and p_lng between -180 and 180 then p_lat end;
  v_lng double precision := case when p_lat between -90 and 90 and p_lng between -180 and 180 then p_lng end;
begin
  perform public.require_service();
  p_district := btrim(regexp_replace(coalesce(p_district, ''), '\s+', ' ', 'g'));
  p_complex := btrim(regexp_replace(coalesce(p_complex, ''), '\s+', ' ', 'g'));
  p_house := upper(btrim(coalesce(p_house, '')));
  if length(p_district) not between 2 and 60 then raise exception 'district_required'; end if;
  if length(p_complex) not between 2 and 120 then raise exception 'complex_required'; end if;
  if p_house !~ '^[0-9]{1,4}[A-Z]?(/[0-9]{1,3})?$' then raise exception 'invalid_house_number'; end if;
  if p_entrance is null or p_entrance not between 1 and 30 then raise exception 'entrance_not_found'; end if;
  if p_floor is null or p_floor not between 1 and 60 then raise exception 'invalid_floor'; end if;
  if not exists (select 1 from public.customers where id = p_customer_id) then raise exception 'not_registered'; end if;

  -- tuman
  select id into v_district from public.districts where lower(name) = lower(p_district) order by created_at limit 1;
  if v_district is null then
    insert into public.districts(name) values (p_district)
    on conflict (city, name) do update set name = excluded.name returning id into v_district;
  end if;

  -- majmua (shu tumandagi istalgan mahallada)
  select rc.id into v_complex from public.residential_complexes rc join public.mahallas m on m.id = rc.mahalla_id
  where m.district_id = v_district and lower(rc.name) = lower(p_complex) order by rc.created_at limit 1;
  if v_complex is null then
    insert into public.mahallas(district_id, name) values (v_district, 'Aniqlanmagan')
    on conflict (district_id, name) do update set name = excluded.name returning id into v_mahalla;
    insert into public.residential_complexes(mahalla_id, name, lat, lng, needs_review)
    values (v_mahalla, p_complex, v_lat, v_lng, true)
    on conflict (mahalla_id, name) do update set name = excluded.name returning id into v_complex;
  end if;

  -- uy
  select id, floors into v_building, v_floors from public.buildings where complex_id = v_complex and upper(number) = p_house;
  if v_building is null then
    insert into public.buildings(complex_id, number, floors, lat, lng, needs_review, is_demo)
    values (v_complex, p_house, greatest(p_floor, 1), v_lat, v_lng, true, (select is_demo from public.residential_complexes where id = v_complex))
    on conflict (complex_id, number) do update set number = excluded.number returning id, floors into v_building, v_floors;
  end if;
  if p_floor > v_floors then
    update public.buildings set floors = p_floor where id = v_building;
  end if;
  update public.buildings set lat = coalesce(lat, v_lat), lng = coalesce(lng, v_lng) where id = v_building and lat is null;

  -- pod'yezd
  insert into public.entrances(building_id, number) values (v_building, p_entrance) on conflict (building_id, number) do nothing;

  -- xonadon + mijozni bog'lash (mavjud mantiq)
  return public.bot_register_apartment(p_customer_id, v_building, p_entrance, p_floor, p_number);
end $$;

revoke execute on function public.self_register_address(uuid, text, text, text, integer, integer, text, double precision, double precision) from public, anon, authenticated;
