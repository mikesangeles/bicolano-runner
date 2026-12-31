-- Articles / Race Stories table for Team Bicolano Runner
create table if not exists public.articles (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  title text not null,
  body text not null default '',
  cover_image_url text,
  author_name text not null default 'Mike (Team Bicolano Runner)',
  status text not null default 'draft' check (status in ('draft', 'published')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists articles_status_published_idx
  on public.articles (status, published_at desc, created_at desc);

alter table public.articles enable row level security;

drop policy if exists "Public can read published articles" on public.articles;
create policy "Public can read published articles"
  on public.articles for select
  using (status = 'published' or public.is_super_admin());

drop policy if exists "Super admin manages articles" on public.articles;
create policy "Super admin manages articles"
  on public.articles for all
  using (public.is_super_admin())
  with check (public.is_super_admin());

grant select on public.articles to anon;
grant select, insert, update, delete on public.articles to authenticated;
