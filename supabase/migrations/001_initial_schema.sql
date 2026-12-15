-- Team Bicolano Runner — Initial Production Schema & Two-Tier RLS
-- Run this in Supabase Dashboard -> SQL Editor -> New Query

create extension if not exists "pgcrypto";

-- 1. Singleton App Settings (Handover controls for Mike)
create table if not exists public.app_settings (
  id integer primary key default 1 check (id = 1),
  brand_name text not null default 'Team Bicolano Runner',
  slogan text not null default 'WE RUN. WE SHOOT.',
  watermark_enabled boolean not null default true,
  auto_archive_days integer not null default 90 check (auto_archive_days in (60, 90, 180, 365)),
  team_gcash_name text not null default 'Team Bicolano Runner (Mike)',
  team_gcash_number text not null default '0917-000-0000',
  team_gcash_qr_url text,
  tip_presets integer[] not null default '{20,50,100}',
  high_res_price integer not null default 75 check (high_res_price >= 0),
  bundle_price integer not null default 199 check (bundle_price >= 0),
  delivery_fee integer not null default 120 check (delivery_fee >= 0),
  free_shipping_min integer not null default 1200 check (free_shipping_min >= 0),
  sponsor_title text not null default 'Mayon Trail & Gear Hub',
  sponsor_body text not null default 'Show your Bicolano Runner download for 10% off hydration gear in Legazpi.',
  sponsor_code text not null default 'BICOLRUN10',
  sponsor_active boolean not null default true,
  updated_at timestamptz not null default now()
);

-- 2. Photographers & Crew (Two-tier: super_admin vs photographer)
create table if not exists public.photographers (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  name text not null,
  handle text not null,
  email text not null unique,
  role text not null default 'photographer' check (role in ('super_admin', 'photographer')),
  primary_beat text not null default 'Race Coverage',
  gcash_number text,
  gcash_qr_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 3. Race Events & Calendar
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  event_date date not null,
  location text not null,
  distances text not null default '5K / 10K / 21K',
  status text not null default 'published' check (status in ('published', 'upcoming', 'archived')),
  co_sponsor_logo_url text,
  allow_paid_unlocks boolean not null default true,
  rsvp_count integer not null default 0,
  created_at timestamptz not null default now()
);

-- 4. Race Photos (indexed by GIN on bib_numbers for instant search)
create table if not exists public.photos (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  photographer_id uuid not null references public.photographers(id) on delete restrict,
  bib_numbers text[] not null default '{}',
  km_marker text not null default 'Finish Line',
  shot_time text not null default '06:00 AM',
  preview_url text not null,
  original_path text,
  votes integer not null default 0,
  free_downloads integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_photos_bib_numbers_gin on public.photos using gin (bib_numbers);
create index if not exists idx_photos_event_id on public.photos (event_id);
create index if not exists idx_photos_photographer_id on public.photos (photographer_id);

-- 5. GCash Tips & High-Res / Bundle Unlock Requests
create table if not exists public.unlock_requests (
  id uuid primary key default gen_random_uuid(),
  photo_id uuid references public.photos(id) on delete set null,
  event_id uuid references public.events(id) on delete set null,
  bib_number text not null,
  request_type text not null check (request_type in ('tip', 'single_high_res', 'bib_bundle')),
  photographer_id uuid references public.photographers(id) on delete set null,
  amount_php integer not null check (amount_php >= 0),
  runner_name text not null,
  runner_contact text,
  gcash_ref text not null,
  receipt_url text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);

-- 6. Official Merch Products (with per-size availability)
create table if not exists public.merch_products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  variant text not null,
  category text not null default 'Dri-Fit Tees',
  price_php integer not null check (price_php >= 0),
  description text not null default '',
  image_url text not null,
  size_stock jsonb not null default '{"XS":"in_stock","S":"in_stock","M":"in_stock","L":"in_stock","XL":"in_stock","2XL":"in_stock"}'::jsonb,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- 7. Merch Orders
create table if not exists public.merch_orders (
  id uuid primary key default gen_random_uuid(),
  order_ref text not null unique,
  runner_name text not null,
  runner_contact text not null default '',
  items jsonb not null default '[]'::jsonb,
  fulfillment text not null check (fulfillment in ('pickup', 'delivery')),
  payment_method text not null default 'GCash / Maya',
  shipping_address text,
  subtotal_php integer not null check (subtotal_php >= 0),
  shipping_php integer not null default 0 check (shipping_php >= 0),
  total_php integer not null check (total_php >= 0),
  gcash_ref text,
  receipt_url text,
  status text not null default 'pending' check (status in ('pending', 'paid', 'ready_for_pickup', 'completed', 'cancelled')),
  created_at timestamptz not null default now()
);

-- 8. Bicol Running Clubs Directory
create table if not exists public.running_clubs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  area text not null,
  schedule text not null,
  pace_info text not null,
  member_count text not null default '100+ runners',
  contact_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- Helper Functions & Safe Public RPCs
-- ============================================================================

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.photographers p
    where p.auth_user_id = auth.uid()
      and p.role = 'super_admin'
      and p.is_active = true
  );
$$;

create or replace function public.is_crew_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.photographers p
    where p.auth_user_id = auth.uid()
      and p.is_active = true
  );
$$;

-- Automatically binds a newly logged-in crew member's auth.uid() by email
create or replace function public.link_my_photographer_profile()
returns public.photographers
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_row public.photographers;
begin
  v_email := lower(coalesce(auth.jwt() ->> 'email', ''));
  if v_email = '' then
    return null;
  end if;

  update public.photographers
  set auth_user_id = auth.uid()
  where lower(email) = v_email
    and (auth_user_id is null or auth_user_id = auth.uid())
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.increment_photo_vote(p_photo_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_votes integer;
begin
  update public.photos
  set votes = votes + 1
  where id = p_photo_id
  returning votes into v_votes;
  return coalesce(v_votes, 0);
end;
$$;

create or replace function public.increment_photo_download(p_photo_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dl integer;
begin
  update public.photos
  set free_downloads = free_downloads + 1
  where id = p_photo_id
  returning free_downloads into v_dl;
  return coalesce(v_dl, 0);
end;
$$;

create or replace function public.increment_event_rsvp(p_event_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  update public.events
  set rsvp_count = rsvp_count + 1
  where id = p_event_id
  returning rsvp_count into v_count;
  return coalesce(v_count, 0);
end;
$$;

grant execute on function public.link_my_photographer_profile() to authenticated;
grant execute on function public.increment_photo_vote(uuid) to anon, authenticated;
grant execute on function public.increment_photo_download(uuid) to anon, authenticated;
grant execute on function public.increment_event_rsvp(uuid) to anon, authenticated;

-- ============================================================================
-- Row-Level Security (RLS)
-- ============================================================================

alter table public.app_settings enable row level security;
alter table public.photographers enable row level security;
alter table public.events enable row level security;
alter table public.photos enable row level security;
alter table public.unlock_requests enable row level security;
alter table public.merch_products enable row level security;
alter table public.merch_orders enable row level security;
alter table public.running_clubs enable row level security;

-- app_settings
create policy "Public can read app settings"
  on public.app_settings for select
  using (true);

create policy "Super admin manages app settings"
  on public.app_settings for all
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- photographers
create policy "Public can read active photographers"
  on public.photographers for select
  using (is_active = true or public.is_super_admin() or auth_user_id = auth.uid());

create policy "Super admin manages photographers"
  on public.photographers for all
  using (public.is_super_admin())
  with check (public.is_super_admin());

create policy "Photographer updates own profile safely"
  on public.photographers for update
  using (auth_user_id = auth.uid() and is_active = true)
  with check (auth_user_id = auth.uid() and role = 'photographer' and is_active = true);

-- events
create policy "Public can read active events"
  on public.events for select
  using (status <> 'archived' or public.is_crew_member());

create policy "Super admin manages events"
  on public.events for all
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- photos
create policy "Public can read photos from non-archived events"
  on public.photos for select
  using (
    exists (
      select 1 from public.events e
      where e.id = photos.event_id
        and (e.status <> 'archived' or public.is_crew_member())
    )
  );

create policy "Crew can insert own photos"
  on public.photos for insert
  with check (
    public.is_super_admin()
    or exists (
      select 1 from public.photographers p
      where p.id = photos.photographer_id
        and p.auth_user_id = auth.uid()
        and p.is_active = true
    )
  );

create policy "Crew can update own photos and super admin updates all"
  on public.photos for update
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.photographers p
      where p.id = photos.photographer_id
        and p.auth_user_id = auth.uid()
        and p.is_active = true
    )
  )
  with check (
    public.is_super_admin()
    or exists (
      select 1 from public.photographers p
      where p.id = photos.photographer_id
        and p.auth_user_id = auth.uid()
        and p.is_active = true
    )
  );

create policy "Crew can delete own photos and super admin deletes all"
  on public.photos for delete
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.photographers p
      where p.id = photos.photographer_id
        and p.auth_user_id = auth.uid()
        and p.is_active = true
    )
  );

-- unlock_requests
create policy "Public can submit unlock or tip requests"
  on public.unlock_requests for insert
  with check (true);

create policy "Super admin and recipient photographer can read unlock requests"
  on public.unlock_requests for select
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.photographers p
      where p.id = unlock_requests.photographer_id
        and p.auth_user_id = auth.uid()
    )
  );

create policy "Super admin manages unlock requests"
  on public.unlock_requests for update
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- merch_products
create policy "Public can read active merch products"
  on public.merch_products for select
  using (is_active = true or public.is_super_admin());

create policy "Super admin manages merch products"
  on public.merch_products for all
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- merch_orders
create policy "Public can create merch orders"
  on public.merch_orders for insert
  with check (true);

create policy "Super admin manages merch orders"
  on public.merch_orders for all
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- running_clubs
create policy "Public can read active running clubs"
  on public.running_clubs for select
  using (is_active = true or public.is_super_admin());

create policy "Super admin manages running clubs"
  on public.running_clubs for all
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- ============================================================================
-- Storage Buckets & Policies (Free Tier Friendly)
-- ============================================================================

insert into storage.buckets (id, name, public)
values
  ('race-photos', 'race-photos', true),
  ('merch-assets', 'merch-assets', true),
  ('receipts', 'receipts', false)
on conflict (id) do nothing;

-- race-photos: public read, crew upload/delete
create policy "Public can view race-photos"
  on storage.objects for select
  using (bucket_id = 'race-photos');

create policy "Crew can upload race-photos"
  on storage.objects for insert
  with check (bucket_id = 'race-photos' and public.is_crew_member());

create policy "Crew can delete race-photos"
  on storage.objects for delete
  using (bucket_id = 'race-photos' and public.is_crew_member());

-- merch-assets: public read, super admin write
create policy "Public can view merch-assets"
  on storage.objects for select
  using (bucket_id = 'merch-assets');

create policy "Super admin manages merch-assets"
  on storage.objects for all
  using (bucket_id = 'merch-assets' and public.is_super_admin())
  with check (bucket_id = 'merch-assets' and public.is_super_admin());

-- receipts: public can upload GCash receipt screenshots, super admin views
create policy "Public can upload receipts"
  on storage.objects for insert
  with check (bucket_id = 'receipts');

create policy "Super admin can view receipts"
  on storage.objects for select
  using (bucket_id = 'receipts' and public.is_super_admin());
