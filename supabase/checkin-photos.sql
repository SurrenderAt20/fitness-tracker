-- Gym check-in photos. Run this once in Supabase: SQL Editor → New query → paste → Run.
-- Safe to run again.

-- 1. Each workout can point to one check-in photo.
alter table public.workouts add column if not exists photo_path text;

-- 2. A bucket for the photos: JPEG only, at most 5 MB each (the app sends about 0.2 MB).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('checkins', 'checkins', true, 5242880, array['image/jpeg'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 3. Like the rest of the app (no login), the app may read, add and remove photos in this bucket only.
drop policy if exists "checkins read" on storage.objects;
create policy "checkins read" on storage.objects
  for select to anon, authenticated using (bucket_id = 'checkins');

drop policy if exists "checkins upload" on storage.objects;
create policy "checkins upload" on storage.objects
  for insert to anon, authenticated with check (bucket_id = 'checkins');

drop policy if exists "checkins delete" on storage.objects;
create policy "checkins delete" on storage.objects
  for delete to anon, authenticated using (bucket_id = 'checkins');

-- 4. Make the API see the new column right away.
notify pgrst, 'reload schema';
