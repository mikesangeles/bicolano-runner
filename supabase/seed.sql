-- Team Bicolano Runner — Initial Seed Data
-- Run AFTER 001_initial_schema.sql in Supabase SQL Editor.
-- Update Mike, Jenneth, and Rafa's email addresses before they log in to /admin.

insert into public.app_settings (
  id,
  brand_name,
  slogan,
  watermark_enabled,
  auto_archive_days,
  team_gcash_name,
  team_gcash_number,
  tip_presets,
  high_res_price,
  bundle_price,
  delivery_fee,
  free_shipping_min,
  sponsor_title,
  sponsor_body,
  sponsor_code,
  sponsor_active
)
values (
  1,
  'Team Bicolano Runner',
  'WE RUN. WE SHOOT.',
  true,
  90,
  'Team Bicolano Runner (Mike)',
  '0917-000-0000',
  '{20,50,100}',
  75,
  199,
  120,
  1200,
  'Mayon Trail & Gear Hub',
  'Show your Bicolano Runner download for 10% off hydration gear in Legazpi.',
  'BICOLRUN10',
  true
)
on conflict (id) do nothing;

-- Crew seed (replace placeholder emails with Mike, Jenneth, and Rafa's real Supabase Auth emails)
insert into public.photographers (id, name, handle, email, role, primary_beat, gcash_number, is_active)
values
  ('11111111-1111-4111-8111-111111111101', 'Mike', '@mikeshoots', 'mike@bicolanorunner.ph', 'super_admin', 'Pre-dawn road & finish sprints', '0917-000-0001', true),
  ('11111111-1111-4111-8111-111111111102', 'Jenneth', '@jennethruns', 'jenneth@bicolanorunner.ph', 'photographer', '21K & half-marathon action', '0917-000-0002', true),
  ('11111111-1111-4111-8111-111111111103', 'Rafa', '@rafalens', 'rafa@bicolanorunner.ph', 'photographer', 'Track events & color runs', '0917-000-0003', true)
on conflict (email) do nothing;

-- Events seed (3 published sample events + upcoming Bicol calendar events)
insert into public.events (id, slug, name, event_date, location, distances, status, allow_paid_unlocks, rsvp_count)
values
  ('22222222-2222-4222-8222-222222222201', 'run-subic-bay-leg-3', 'Run Subic Bay Leg 3', '2026-11-22', 'Subic Bay Freeport Zone', '10K / 21K', 'published', true, 142),
  ('22222222-2222-4222-8222-222222222202', 'bcda-color-run-fest-2026', 'BCDA Color Run Fest 2026', '2026-12-06', 'New Clark City Athletics Stadium', '5K / 10K', 'published', true, 210),
  ('22222222-2222-4222-8222-222222222203', 'angat-bayanihan-run-2026', 'Angat Bayanihan Run 2026', '2026-12-13', 'Quezon City Memorial Circle', '5K / 10K', 'published', true, 178),
  ('22222222-2222-4222-8222-222222222204', 'legazpi-city-sunset-10k', 'Legazpi City Sunset 10K', '2027-01-18', 'Legazpi Boulevard, Albay', '5K / 10K', 'upcoming', true, 184),
  ('22222222-2222-4222-8222-222222222205', 'naga-city-half-marathon', 'Naga City Half Marathon', '2027-02-08', 'Plaza Quezon, Naga City', '5K / 10K / 21K', 'upcoming', true, 312),
  ('22222222-2222-4222-8222-222222222206', 'mayon-360-trail-ultra', 'Mayon 360 Trail Ultra', '2027-03-15', 'Cagsawa Ruins, Daraga', '21K / 50K', 'upcoming', true, 96)
on conflict (slug) do nothing;

-- Sample photos using built-in /images/ assets
insert into public.photos (id, event_id, photographer_id, bib_numbers, km_marker, shot_time, preview_url, votes, free_downloads)
values
  ('33333333-3333-4333-8333-333333333301', '22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111102', '{"21169"}', '21K Finish Approach', '06:48 AM', '/images/sample-21169.jpg', 184, 42),
  ('33333333-3333-4333-8333-333333333302', '22222222-2222-4222-8222-222222222202', '11111111-1111-4111-8111-111111111103', '{"10196"}', 'Track Finish', '07:12 AM', '/images/sample-10196.jpg', 148, 36),
  ('33333333-3333-4333-8333-333333333303', '22222222-2222-4222-8222-222222222203', '11111111-1111-4111-8111-111111111101', '{"5605"}', '5K Pre-Dawn Pace', '05:18 AM', '/images/sample-5605.jpg', 96, 29)
on conflict (id) do nothing;

-- Official Merch Products
insert into public.merch_products (slug, name, variant, category, price_php, description, image_url, sort_order)
values
  (
    'bicolano-runner-dri-fit-tee',
    'Bicolano Runner Dri-Fit Tee',
    'Midnight Navy · Team One Athletic',
    'Dri-Fit Tees',
    599,
    'Official navy moisture-wicking dri-fit running tee with the signature winking chili flame print. Ultralight breathable mesh built for humid Bicol race mornings.',
    '/images/merch-navy-tee.jpg',
    1
  ),
  (
    'free-your-sole-running-singlet',
    'Free Your Sole Running Singlet',
    'Crisp White · Race-Day Tank',
    'Singlets',
    499,
    'Featherlight race-day singlet featuring the bold Free Your Sole footprint graphic. Chafe-free armhole cut ideal for 10K, half marathons, and barefoot/minimalist runners.',
    '/images/merch-free-sole-singlet.jpg',
    2
  ),
  (
    'team-bicolano-runner-official-tee',
    'Team Bicolano Runner Official Tee',
    'Stealth Black · WE RUN. WE SHOOT.',
    'Dri-Fit Tees',
    599,
    'Official black crew edition dri-fit shirt featuring the Team Bicolano Runner flame logo and WE RUN. WE SHOOT. slogan. Quick-dry athletic cut.',
    '/images/merch-team-black-tee.jpg',
    3
  )
on conflict (slug) do nothing;

-- Bicol Running Clubs Directory
insert into public.running_clubs (id, name, area, schedule, pace_info, member_count)
values
  ('44444444-4444-4444-8444-444444444401', 'Albay Road Runners', 'Legazpi & Daraga', 'Sundays 5:00 AM at Legazpi Blvd', '5:30 to 8:00/km (All paces)', '420+ runners'),
  ('44444444-4444-4444-8444-444444444402', 'Naga City Striders', 'Naga & CamSur', 'Saturdays 5:15 AM at Metro Naga Sports Complex', 'Speed & LSD groups', '350+ runners'),
  ('44444444-4444-4444-8444-444444444403', 'Sorsogon Trail Blazers', 'Sorsogon City & Bacon', 'Sundays 5:00 AM at Bulusan / Rompeolas', 'Trail & beginner friendly', '180+ runners'),
  ('44444444-4444-4444-8444-444444444404', 'CamSur Pacers', 'Pili / CWC', 'Wednesdays & Sundays 5:00 AM at CWC', 'Marathon prep (4:45 to 6:30/km)', '210+ runners')
on conflict (id) do nothing;
