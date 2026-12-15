-- Fix missing PostgreSQL table & function grants for Supabase anon/authenticated roles
grant usage on schema public to anon, authenticated;

grant execute on function public.is_super_admin() to anon, authenticated;
grant execute on function public.is_crew_member() to anon, authenticated;

-- Public read access (still filtered by RLS policies)
grant select on
  public.app_settings,
  public.photographers,
  public.events,
  public.photos,
  public.merch_products,
  public.running_clubs
to anon;

-- Public submission access (runners submitting tips, unlock requests, merch orders)
grant insert on
  public.unlock_requests,
  public.merch_orders
to anon;

-- Authenticated crew & Super Admin (two-tier RLS enforces super_admin vs photographer)
grant select, insert, update, delete on
  public.app_settings,
  public.photographers,
  public.events,
  public.photos,
  public.unlock_requests,
  public.merch_products,
  public.merch_orders,
  public.running_clubs
to authenticated;

-- Allow crew upsert/overwrite on race-photos storage bucket
drop policy if exists "Crew can update race-photos" on storage.objects;
create policy "Crew can update race-photos"
  on storage.objects for update
  using (bucket_id = 'race-photos' and public.is_crew_member())
  with check (bucket_id = 'race-photos' and public.is_crew_member());
