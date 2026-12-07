-- Fitness Tracker database. Run this once in Supabase: SQL Editor → New query → paste → Run.

create table if not exists public.workouts (
  id uuid primary key default gen_random_uuid(),
  person text not null,
  date date not null,
  day_key text not null,
  body_weight_kg numeric(5, 2),
  created_at timestamptz not null default now()
);

create table if not exists public.sets (
  id uuid primary key default gen_random_uuid(),
  workout_id uuid not null references public.workouts (id) on delete cascade,
  exercise text not null,
  set_no int not null,
  weight_kg numeric(6, 2),
  reps int,
  created_at timestamptz not null default now()
);

create index if not exists workouts_person_date on public.workouts (person, date desc);
create index if not exists sets_workout on public.sets (workout_id);

-- The app has no login: anyone with the page (and so the public key) can read and write.
alter table public.workouts enable row level security;
alter table public.sets enable row level security;

drop policy if exists "app access" on public.workouts;
create policy "app access" on public.workouts for all to anon, authenticated using (true) with check (true);
drop policy if exists "app access" on public.sets;
create policy "app access" on public.sets for all to anon, authenticated using (true) with check (true);

grant select, insert, update, delete on public.workouts, public.sets to anon, authenticated;
