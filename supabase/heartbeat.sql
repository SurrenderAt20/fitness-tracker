-- Keeps the free Supabase project awake. Run once in Supabase (SQL Editor → New query → paste → Run).
-- Safe to run again.
--
-- A free project is paused after a week with too little activity. The daily backup (see backup/README.md)
-- calls keep_awake(), which writes one row, so the database sees a write every day even when nobody trains.

create table if not exists public.heartbeat (
  id int primary key default 1 check (id = 1),
  beat_at timestamptz not null default now(),
  beats bigint not null default 0
);

-- No policies: the app's public key can't read or change this table directly, only through the function.
alter table public.heartbeat enable row level security;

create or replace function public.keep_awake() returns timestamptz
language sql security definer set search_path = public as $$
  insert into public.heartbeat (id, beat_at, beats) values (1, now(), 1)
  on conflict (id) do update set beat_at = now(), beats = public.heartbeat.beats + 1
  returning beat_at;
$$;

revoke all on function public.keep_awake() from public;
grant execute on function public.keep_awake() to anon, authenticated;

notify pgrst, 'reload schema';
