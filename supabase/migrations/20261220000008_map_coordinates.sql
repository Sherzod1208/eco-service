-- Xarita 3D: majmua va binolarning xaritadagi joyi (ixtiyoriy, faqat qo'shimcha ustunlar).
alter table public.residential_complexes
  add column if not exists lat double precision check (lat between -90 and 90),
  add column if not exists lng double precision check (lng between -180 and 180);

alter table public.buildings
  add column if not exists lat double precision check (lat between -90 and 90),
  add column if not exists lng double precision check (lng between -180 and 180);
