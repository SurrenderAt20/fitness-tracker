-- PureGym check for check-in photos. Run this once in Supabase: SQL Editor → New query → paste → Run.
-- Safe to run again. Only the distance to the nearest PureGym and its name are stored,
-- never where the phone was.

alter table public.workouts add column if not exists checkin_distance_m integer;
alter table public.workouts add column if not exists checkin_gym text;

notify pgrst, 'reload schema';
