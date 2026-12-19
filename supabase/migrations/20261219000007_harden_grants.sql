-- Hardening from the Supabase security advisor:
-- functions created after the global revoke (migration 000005) were callable by anon.
revoke execute on all functions in schema public from public, anon;
alter default privileges in schema public revoke execute on functions from public, anon;
-- pin search_path on helper/trigger functions
alter function public.touch_updated_at() set search_path = public;
alter function public.forbid_delete() set search_path = public;
alter function public.forbid_update() set search_path = public;
alter function public.shift_date(timestamptz) set search_path = public;
alter function public.tz_today() set search_path = public;
alter function public.is_service() set search_path = public;
alter function public.require_service() set search_path = public;
alter function public.task_photos_guard() set search_path = public;
