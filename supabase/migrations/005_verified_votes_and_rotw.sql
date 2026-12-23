-- Verified per-device/IP voting audit log & Runner of the Week official winner announcements

create table if not exists public.photo_votes (
  id uuid primary key default gen_random_uuid(),
  photo_id uuid not null references public.photos(id) on delete cascade,
  voter_hash text not null,
  ip_hash text,
  created_at timestamptz not null default now(),
  unique (photo_id, voter_hash)
);

create index if not exists idx_photo_votes_photo_id_created
  on public.photo_votes (photo_id, created_at desc);

create index if not exists idx_photo_votes_photo_ip
  on public.photo_votes (photo_id, ip_hash);

create table if not exists public.runner_of_week_winners (
  id uuid primary key default gen_random_uuid(),
  week_start date not null,
  week_end date not null,
  photo_id uuid not null references public.photos(id) on delete cascade,
  photographer_id uuid references public.photographers(id) on delete set null,
  event_id uuid references public.events(id) on delete set null,
  bib_number text not null default '0000',
  verified_votes integer not null default 0,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  validated_by text,
  validated_at timestamptz,
  note text,
  created_at timestamptz not null default now(),
  unique (week_start, week_end)
);

alter table public.photo_votes enable row level security;
alter table public.runner_of_week_winners enable row level security;

-- photo_votes: only server (service_role) inserts; super admins can read for audits
drop policy if exists "Super admins can read photo_votes" on public.photo_votes;
create policy "Super admins can read photo_votes"
  on public.photo_votes for select
  using (public.is_super_admin());

-- runner_of_week_winners: public sees approved winners; super admins manage all
drop policy if exists "Public can read approved rotw winners" on public.runner_of_week_winners;
create policy "Public can read approved rotw winners"
  on public.runner_of_week_winners for select
  using (status = 'approved' or public.is_super_admin());

drop policy if exists "Super admins can manage rotw winners" on public.runner_of_week_winners;
create policy "Super admins can manage rotw winners"
  on public.runner_of_week_winners for all
  using (public.is_super_admin())
  with check (public.is_super_admin());

grant usage on schema public to anon, authenticated, service_role;
grant select on public.runner_of_week_winners to anon;
grant select on public.photo_votes to authenticated;
grant select, insert, update, delete on public.runner_of_week_winners to authenticated;
grant all on public.photo_votes, public.runner_of_week_winners to service_role;
