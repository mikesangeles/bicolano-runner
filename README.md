# Team Bicolano Runner — Web App (PWA)

Official mobile-first PWA and Multi-Photographer Admin Portal for **Team Bicolano Runner** (*WE RUN. WE SHOOT.*), designed to launch and operate on **₱0/month** free cloud tiers.

## Included Features
- **Runner App (Mobile-First PWA):**
  - **Race Photos & AI Bib Search:** Instant search by bib number (`#10196`, `#5605`, `#21169`), event, or photographer, plus quick-tap bibs and Runner of the Week voting.
  - **Free Watermarked Downloads + Hybrid GCash Support:** Free corner-watermarked JPEGs generated in-browser, direct-to-photographer GCash tips (`₱20 / ₱50 / ₱100`), and Team GCash High-Res (`₱75`) / Race Bundle (`₱199`) unlock requests.
  - **Official Merch Shop & Cart:** Studio product cards, per-size stock status (`In Stock / Sold Out / Pre-Order`), size guide, slide-over cart drawer, Race-Day Booth Pickup vs. nationwide delivery (`₱120`, free over `₱1,200`), and GCash receipt submission.
  - **Community Hub:** Bicol Race Calendar (*I'm Running* RSVPs), Bicol Running Clubs directory, and Saved Race Memories.
- **Two-Tier Photographer & Super Admin Portal (`/admin`):**
  - **Bulk Upload & Free Browser Bib OCR:** Auto-watermarks JPEGs and runs client-side `tesseract.js` OCR (`₱0` forever) before uploading.
  - **Receipts & Orders:** Approve GCash High-Res unlock requests and update Merch order statuses (`pending → paid → ready_for_pickup → completed`).
  - **Merch Manager:** Add/edit/hide merch items, upload photos, update prices, and toggle per-size stock.
  - **Team & Photographers:** Super Admin (Mike) can add unlimited photographers, change roles, or pause crew; photographers can edit their own profile and personal GCash QR.
  - **App Settings & Sponsors:** Edit brand slogan, watermark toggle, auto-archive days (`60/90/180`), Team GCash QR & pricing, event co-sponsor logos, and featured sponsor banner.

## Quick Local Run
```bash
npm install
cp .env.example .env.local
# Works immediately in Demo Mode even without Supabase env vars!
npm run dev
```

See [SETUP_GUIDE.md](./SETUP_GUIDE.md) for the complete 10-minute **₱0 Public Deployment Guide** (Supabase + Vercel).
