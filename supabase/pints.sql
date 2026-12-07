-- Guinness debts: which race's pint has been paid, and the photo of it. Run once in Supabase:
-- SQL Editor → New query → paste → Run. Safe to run again.

create table if not exists public.pints (
  race_no int primary key,
  winner text not null,
  paid_at timestamptz not null default now(),
  photo_path text
);

alter table public.pints enable row level security;
drop policy if exists "app access" on public.pints;
create policy "app access" on public.pints for all to anon, authenticated using (true) with check (true);
grant select, insert, update, delete on public.pints to anon, authenticated;

notify pgrst, 'reload schema';
