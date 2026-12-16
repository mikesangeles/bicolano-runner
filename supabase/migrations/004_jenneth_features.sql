-- Event posters, custom event watermarks, and optional free Hi-Res download toggle
alter table public.events
  add column if not exists poster_url text,
  add column if not exists watermark_text text,
  add column if not exists watermark_logo_url text,
  add column if not exists free_hires_download boolean not null default false;

-- On-device face recognition embeddings (array of 128-d vectors per photo)
alter table public.photos
  add column if not exists face_descriptors jsonb not null default '[]'::jsonb;

-- Private bucket for clean unwatermarked Hi-Res originals
insert into storage.buckets (id, name, public)
values ('originals', 'originals', false)
on conflict (id) do nothing;

drop policy if exists "Crew can upload originals" on storage.objects;
create policy "Crew can upload originals"
  on storage.objects for insert
  with check (bucket_id = 'originals' and public.is_crew_member());

drop policy if exists "Crew can update originals" on storage.objects;
create policy "Crew can update originals"
  on storage.objects for update
  using (bucket_id = 'originals' and public.is_crew_member())
  with check (bucket_id = 'originals' and public.is_crew_member());

drop policy if exists "Crew can delete originals" on storage.objects;
create policy "Crew can delete originals"
  on storage.objects for delete
  using (bucket_id = 'originals' and public.is_crew_member());

drop policy if exists "Super admin can view originals" on storage.objects;
create policy "Super admin can view originals"
  on storage.objects for select
  using (bucket_id = 'originals' and public.is_super_admin());

-- Ensure service_role has full access to public schema for server API routes
grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
