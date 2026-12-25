# RMS — Referral Management System v1.3 (Upstash Redis Edition)

Panel Staff/Superadmin untuk mencatat data member referral. Next.js 16 (App Router, RSC) + **Upstash Redis** (auth, sesi, penyimpanan data atomik Lua, audit log, & rate limit) + Vercel. UI berbahasa Indonesia. Timestamp disimpan dalam UTC (ISO-8601) dan ditampilkan otomatis sesuai zona waktu perangkat masing-masing pengguna.

## Aturan inti (dijaga atomik di Upstash Redis)

- Dua role saja: **Superadmin** dan **Staff**. Member adalah data, bukan akun.
- Pasangan **UserID + Referral** unik secara global setelah NFKC + trim + uppercase (atomik via Redis Lua `EXISTS`/`SET`). Data yang di-soft-delete tetap memegang pasangannya.
- **Nomor HP** disimpan sebagai string (`^\+?[0-9]{6,15}$`), angka 0 di depan tetap utuh, boleh berulang, tidak ikut keunikan.
- `created_by` ("Diinput oleh") tidak bisa diubah; `owner_id` menentukan akses dan bisa dipindahkan Superadmin.
- Akun nonaktif langsung dicabut seluruh sesinya dan kehilangan akses di setiap request.
- Staff masuk dengan **UserID atau email**. UserID wajib saat membuat staff (3–32 karakter: huruf kecil, angka, titik, garis bawah, strip); email opsional.
- Kelola Staff: kolom **Aksi** (ubah data, atur kata sandi, tautan reset, aktif/nonaktif, detail, hapus) dan **hapus massal** dengan centang. Data member milik staff yang dihapus dipindahkan ke akun aktif pilihan Superadmin; pasangan UserID + Referral tetap tercadang, riwayat audit tetap utuh.

## Zona waktu

- Penyimpanan: selalu UTC (ISO-8601) di Redis. Tidak ada pengaturan zona waktu global.
- Tampilan: browser membaca `Intl.DateTimeFormat().resolvedOptions().timeZone` dan mengirimnya sebagai cookie `rms_tz` (`src/components/timezone-sync.tsx`). Server merender dengan zona yang sama, jadi tidak ada hydration mismatch.
- Batas "hari ini", "minggu ini", tren harian, laporan, dan filter tanggal mengikuti zona perangkat yang membuka halaman.
- Sebelum zona terdeteksi (kunjungan pertama, sebelum JavaScript jalan), dipakai `Asia/Makassar`.
- Label zona: WIB/WITA/WIT untuk zona Indonesia, selain itu offset UTC (mis. `UTC+9`).

## Menjalankan secara lokal

```bash
npm ci
cp .env.example .env.local   # isi KV_REST_API_URL & KV_REST_API_TOKEN dari Upstash
npm run bootstrap:superadmin -- --email admin@rmsmember.id --username admin --name "Superadmin RMS"
npm run dev                  # http://localhost:3000
```

## Variabel Environment Vercel

Cukup set variabel berikut di Vercel Project Settings → Environment Variables:
- `KV_REST_API_URL` (atau `UPSTASH_REDIS_REST_URL`)
- `KV_REST_API_TOKEN` (atau `UPSTASH_REDIS_REST_TOKEN`)
- `NEXT_PUBLIC_APP_URL` (mis. `https://rmsmember.vercel.app`)
- `SESSION_SECRET` (opsional, disarankan: string acak ≥ 32 karakter)

Backup otomatis ke email (Sistem > Backup) memakai `BACKUP_EMAIL_TO`, `SMTP_*`, `MAIL_FROM`, `UPSTASH_MGMT_*`, `UPSTASH_DATABASE_ID`, `BACKUP_ENCRYPTION_KEY`, dan `CRON_SECRET`; contoh di `.env.example`.

Langkah lengkap ada di `DEPLOYMENT.md`.

## Tes

| Perintah | Isi |
|---|---|
| `npm run lint` | ESLint 10 + config Next |
| `npm run typecheck` | TypeScript strict |
| `npm test` | Unit: validasi, parser massal, keamanan CSV, zona waktu perangkat & batas hari, token recovery |
| `npm run test:redis` | Integrasi Redis (terisolasi via prefix tes): keunikan atomik, konkurensi, isolasi staff, idempotensi, soft-delete, transfer, audit, statistik per zona waktu. Tanpa Upstash: jalankan `redis-server` + `scripts/upstash-local.mjs` (lihat komentar di file itu) |
| `npm run test:e2e` | Playwright. Untuk tes backup jalankan juga `scripts/mock-backup-services.mjs` (SMTP penangkap + tiruan Upstash API) lalu set `E2E_MAIL_DIR` dan `E2E_CRON_SECRET`; (butuh server berjalan di `E2E_BASE_URL`, default `http://localhost:3100`) |
| `npm run build` | Build production |
