-- Notifications. Run once in Supabase (SQL Editor → New query → paste → Run), AFTER the
-- edge function "notify" is deployed (see README). Safe to run again.

-- 1. The phones that want notifications, and for whom.
create table if not exists public.push_subscriptions (
  endpoint text primary key,
  person text not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  last_nudged_at timestamptz
);
alter table public.push_subscriptions enable row level security;
drop policy if exists "app access" on public.push_subscriptions;
create policy "app access" on public.push_subscriptions for all to anon, authenticated using (true) with check (true);
grant select, insert, update, delete on public.push_subscriptions to anon, authenticated;

-- 2. Which workouts have been announced. Everything logged before today counts as announced.
alter table public.workouts add column if not exists notified_at timestamptz;
update public.workouts set notified_at = now() where notified_at is null;

-- 3. After each new workout, ask the function to announce it.
create extension if not exists pg_net with schema extensions;

create or replace function public.notify_new_workout() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform net.http_post(
    url := 'https://wbnelfoqibgcjzooshng.supabase.co/functions/v1/notify',
    body := jsonb_build_object('kind', 'workout'),
    headers := jsonb_build_object('Content-Type', 'application/json')
  );
  return new;
end $$;

drop trigger if exists workouts_notify on public.workouts;
create trigger workouts_notify after insert on public.workouts
  for each row execute function public.notify_new_workout();

-- 4. Every day at 16:00 UTC (17:00 in Denmark in winter), nudge whoever has gone 3 days without a session.
create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname = 'fitness-nudge';
select cron.schedule(
  'fitness-nudge',
  '0 16 * * *',
  $$ select net.http_post(
       url := 'https://wbnelfoqibgcjzooshng.supabase.co/functions/v1/notify',
       body := '{"kind":"nudge"}'::jsonb,
       headers := '{"Content-Type":"application/json"}'::jsonb
     ) $$
);

notify pgrst, 'reload schema';
