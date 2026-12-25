-- Workers see tonight's tasks from the morning: the shift day now flips at 06:00 Tashkent
-- (was 12:00). The 22:00 shift running past midnight still belongs to the previous day.
create or replace function public.shift_date(p_at timestamptz default now()) returns date
language sql stable set search_path = public as $$
  select case when (p_at at time zone 'Asia/Tashkent')::time < time '06:00'
              then (p_at at time zone 'Asia/Tashkent')::date - 1
              else (p_at at time zone 'Asia/Tashkent')::date end
$$;
