# QMMA Interactive Hung Gar Learning Center (`hunggarscience.com`)

A 100% personally owned, external-facing web learning center for **Quam Mixed Martial Arts (QMMA)** supporting a 10-user invite-only cohort (`Michael` Shifu + `9` students, including `<18` minor protections for Liam and Zella).

## Stack (`< $25/mo` Personal Ceiling)
- **Framework:** Next.js 15 (App Router, TypeScript, Tailwind CSS, PWA) hosted on **Vercel** (`$0` Hobby tier)
- **Database & Auth:** **Supabase** (Consumer Google OAuth + Email/Password, PostgreSQL 15+ with Row-Level Security)
- **Media Storage:** **Cloudflare R2** (`$0` egress fees for `<= 250 MB` Gate videos, welcome tour MP4, and 9 NotebookLM Audio Overviews)
- **Domain & DNS:** **Cloudflare Registrar** (`hunggarscience.com`, `~$10–$12/yr`)
- **Transactional Email:** **Resend** (`noreply@hunggarscience.com`)

---

## 1. Domain & DNS Setup (`hunggarscience.com`)
1. In **Cloudflare Registrar** (`dash.cloudflare.com`), verify `hunggarscience.com` is active.
2. In **Vercel** -> Project Settings -> **Domains**, add `hunggarscience.com` and `www.hunggarscience.com`. Copy the `A` / `CNAME` records into Cloudflare DNS (proxy disabled / DNS-only while Vercel issues TLS certs).
3. In **Resend** -> **Domains** -> Add `hunggarscience.com` and authorize Cloudflare one-click DNS setup for `SPF`, `DKIM`, and `DMARC` (`noreply@hunggarscience.com`).

## 2. Supabase Migrations & Auth Setup
1. Create a personal Supabase project (US Central / US East).
2. In the **Supabase SQL Editor**, run migrations strictly in order:
   1. `supabase/migrations/001_schema.sql`
   2. `supabase/migrations/002_rls_policies.sql`
   3. `supabase/migrations/003_ask_tabletop.sql`
   4. `supabase/migrations/004_welcome_video_seen.sql`
3. Under **Authentication -> Providers**:
   - Enable **Email** (with email confirmation enabled).
   - Enable **Google** using a personal Google Cloud OAuth Client ID (User Type: **External**; redirect URI: `https://<your-ref>.supabase.co/auth/v1/callback`).
   - Disable open signups in app logic (`/api/invites/accept` enforces allowlisted invite tokens).
4. Set **Site URL** to `https://hunggarscience.com` and add `https://hunggarscience.com/**` to Redirect URLs.

## 3. Cloudflare R2 Bucket & CORS Setup
1. Create a private R2 bucket named `qmma-media-prod`.
2. Add an R2 CORS policy permitting direct browser `PUT` and `GET` from `https://hunggarscience.com` (and `http://localhost:3000` during local dev):
   ```json
   [
     {
       "AllowedOrigins": ["https://hunggarscience.com", "http://localhost:3000"],
       "AllowedMethods": ["GET", "PUT", "HEAD"],
       "AllowedHeaders": ["Content-Type", "Content-Length"],
       "ExposeHeaders": ["ETag"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```
3. Upload the 9 NotebookLM Audio Overviews to `audio/vol-1/` in `qmma-media-prod` matching the keys in `seed/`.

## 4. Seed Day-1 Curriculum (`Vol 1: No Sash`) & Bootstrap Shifu Admin
```bash
cp .env.example .env.local
# Fill in NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, R2_*, RESEND_API_KEY, CRON_SECRET
npm install
npm run seed
```
To promote Michael's user row to `ADMIN_SHIFU` after initial signup:
```sql
UPDATE public.users
SET role = 'ADMIN_SHIFU',
    account_status = 'ACTIVE',
    is_minor = false,
    blue_sash_locked = false,
    cohort_feed_allowed = true,
    challenge_mode_allowed = true
WHERE email = 'your-personal-email@gmail.com';
```

## 5. Deploy to Vercel & Wire Hourly Cron
1. Push repository to your **personal** GitHub account and import into **Vercel**.
2. Add all variables from `.env.example` into Vercel Project Environment Variables.
3. Configure a free **Cloudflare Workers Cron Trigger** (`0 * * * *`) calling `POST https://hunggarscience.com/api/cron/hourly-sweep` with header `Authorization: Bearer <CRON_SECRET>`.
4. Run verification before launch:
   ```bash
   npm run typecheck
   npm test
   npm run build
   ```
