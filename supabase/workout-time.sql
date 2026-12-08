-- The time of day a workout started. Run once in Supabase: SQL Editor → New query → paste → Run.
-- Safe to run again. Until it has run, the app saves workouts without the time.

alter table public.workouts add column if not exists start_time time;

notify pgrst, 'reload schema';
