# RMS — Referral Management System v1.2

Panel Staff/Superadmin untuk mencatat data member referral. Next.js 16 (App Router, RSC) + Supabase (PostgreSQL, Auth, RLS) + Vercel. UI berbahasa Indonesia, waktu ditampilkan dalam WITA.

## Aturan inti (dijaga di PostgreSQL)

- Dua role saja: **Superadmin** dan **Staff**. Member adalah data, bukan akun.
- Pasangan **UserID + Referral** unik secara global setelah trim + uppercase (`UNIQUE` di database, `INSERT … ON CONFLICT DO NOTHING`). Data yang di-soft-delete tetap memegang pasangannya.
- **Nomor HP** disimpan sebagai TEXT (6–15 digit, `+` opsional), angka 0 di depan tetap utuh, boleh berulang, tidak ikut keunikan.
- `created_by` ("Diinput oleh") tidak bisa diubah; `owner_id` menentukan akses dan bisa dipindahkan Superadmin.
- Semua tulis lewat RPC; RLS membatasi baca. Akun nonaktif langsung kehilangan akses.

## Menjalankan secara lokal

```bash
npm ci
cp .env.example .env.local   # isi URL dan key project Supabase (test/staging)
npm run dev                  # http://localhost:3000
```

### Menyiapkan database Supabase

1. Buat project Supabase (pisahkan test / staging / production; pilih region dekat region Vercel, mis. Singapura).
2. Terapkan migrasi berurutan dari `supabase/migrations/` (SQL Editor, atau `npx supabase db push` bila project sudah di-link).
   **Jangan** terapkan `supabase/test-shim/` ke Supabase — itu hanya untuk tes lokal.
3. Auth → Providers → Email: **matikan "Allow new users to sign up"**.
4. Auth → URL Configuration: Site URL = `NEXT_PUBLIC_APP_URL`; tambahkan `…/auth/confirm` ke Redirect URLs.
5. Auth → Email Templates → **Reset Password**: ganti tautan menjadi
   `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password/update`
6. Konfigurasikan SMTP sendiri untuk email reset kata sandi di production.
7. Buat Superadmin pertama (sekali, aman diulang):

```bash
npm run bootstrap:superadmin -- --email admin@perusahaan.id --name "Nama Admin"
# kata sandi diminta tanpa ditampilkan (atau set BOOTSTRAP_PASSWORD)
```

8. (Opsional) Perbarui tipe dari project: `npx supabase gen types typescript --project-id <ref> --schema public > src/types/database.types.ts`

## Tes

| Perintah | Isi |
|---|---|
| `npm run lint` | ESLint 10 + config Next |
| `npm run typecheck` | TypeScript strict |
| `npm test` | Unit: validasi, parser massal, keamanan CSV, batas hari WITA |
| `npm run test:db` | **PostgreSQL sungguhan** (initdb lokal, atau `DATABASE_URL` database tes): keunikan, konkurensi, RLS, idempotensi, audit, transfer |
| `npm run test:e2e` | Playwright (butuh server berjalan di `E2E_BASE_URL`, default `http://localhost:3100`) |
| `npm run build` | Build production |

`npm run test:db` butuh binari PostgreSQL 15+ (`initdb`, `pg_ctl`, `psql`). Di macOS: `brew install postgresql@16`.

## Motion & 3D

- **GSAP 3** (`gsap`, `@gsap/react`): plugin didaftarkan sekali di `src/lib/motion/gsap.ts`. Dipakai untuk slip bercap (timeline + DrawSVG), hitungan angka statistik, judul login (SplitText), dan reveal panel (ScrollTrigger.batch, sekali saja).
- **Motion** (ex Framer Motion, `motion/react`): indikator tab dan baris hasil input massal. `MotionConfig reducedMotion="user"`.
- **Three.js**: tumpukan lembar register di panel login. Dimuat lazy, hanya di layar ≥1024px, satu draw call, berhenti saat tab tersembunyi.
- Semua animasi menghormati `prefers-reduced-motion`. Tidak ada smooth-scroll/Lenis karena merugikan aplikasi entri data.

## Struktur

```
supabase/migrations/   skema, RLS, RPC, grants
src/lib/server/        layanan server (dipakai Server Actions & Route Handlers)
src/features/          fitur per domain (referrals, members, dashboard, staff, reports, audit, settings, profile)
src/app/(auth)         login, reset password
src/app/(app)/staff    dashboard, input, data saya, performa, profil
src/app/(app)/admin    dashboard, input, semua data, staff, performa, laporan, audit, pengaturan, profil
src/app/api/           REST API dengan kontrak error yang sama
```
