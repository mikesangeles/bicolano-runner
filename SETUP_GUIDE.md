# ₱0 Launch & Handover Setup Guide — Team Bicolano Runner

Follow this 10-minute checklist to deploy the live public app with **₱0 out of pocket** (no credit card required).

---

## Step 1: Create Your Free Supabase Backend (5 Minutes)

1. Go to [supabase.com](https://supabase.com), create a free account (ideally under Mike's email or shared team email), and click **New Project** (e.g., `bicolano-runner`, Singapore region for lowest latency in the Philippines).
2. Open **SQL Editor → New Query**, paste the contents of `supabase/migrations/001_initial_schema.sql`, and click **Run**.
3. Open a second **New Query**, edit Mike, Jenneth, and Rafa's real email addresses inside `supabase/seed.sql`, paste it in, and click **Run**.
4. Create Mike's login account:
   - Go to **Authentication → Users → Add User → Create new user**.
   - Enter Mike's exact email (matching `public.photographers`) and a temporary password.
   - *(Repeat for Jenneth, Rafa, or any additional crew—or let them sign up with their matching email, which auto-links on first login.)*
5. Copy your API keys from **Project Settings → API**:
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon public` key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`

---

## Step 2: Deploy Free to Vercel (3 Minutes)

1. Go to [vercel.com](https://vercel.com), sign in with GitHub, and click **Add New → Project**.
2. Import `mikesangeles/bicolano-runner`.
3. Under **Environment Variables**, add:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `NEXT_PUBLIC_SITE_URL` (set to your Vercel URL, e.g., `https://bicolano-runner.vercel.app`)
   - `NEXT_PUBLIC_STORAGE_BUCKET` = `race-photos`
   - `NEXT_PUBLIC_BUILDER_CREDIT` = `Mike S.` *(your portfolio footer credit)*
   - `SUPABASE_SERVICE_ROLE_KEY` *(optional, server-only — copy the **Secret key** / `service_role` key from Supabase **Project Settings → API Keys**; lets Mike create crew logins and reset passwords directly inside `/admin → Team & Photographers` without opening Supabase)*
4. Click **Deploy**. Your PWA will be live with free SSL in ~60 seconds!

---

## Step 3: What We Need From Mike Before Public Launch

Ask Mike for these 4 things once he logs into `/admin`:
1. **Crew Emails & Tip QRs:** Real email addresses for Mike, Jenneth, Rafa, and any extra photographers, plus their personal GCash QR images.
2. **Team Main GCash QR & Number:** Used for High-Res photo unlocks, ₱199 Bundles, and Merch checkouts.
3. **Final Merch Catalog:** Confirm prices, sizes, and stock for the Navy Tee, Free Your Sole Singlet, Black Team Tee, or any extra gear.
4. **Slogans & Sponsors:** Any extra slogans/taglines beyond `WE RUN. WE SHOOT.`, plus any local running shop/organizer sponsor banner details.
