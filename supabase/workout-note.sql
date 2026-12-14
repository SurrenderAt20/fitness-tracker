-- A short note with a workout, shown in the other one's notification ("First of two today").
-- Run once in Supabase: SQL Editor → New query → paste → Run. Safe to run again.
-- Until it has run, the app saves workouts without the note.

alter table public.workouts add column if not exists note text check (char_length(note) <= 120);

notify pgrst, 'reload schema';
