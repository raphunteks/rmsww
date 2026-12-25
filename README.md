# RMS — Referral Management System v1.3 (Upstash Redis Edition)

Panel Staff/Superadmin untuk mencatat data member referral. Next.js 16 (App Router, RSC) + **Upstash Redis** (auth, sesi, penyimpanan data atomik Lua, audit log, & rate limit) + Vercel. UI berbahasa Indonesia, waktu ditampilkan dalam WITA.

## Aturan inti (dijaga atomik di Upstash Redis)

- Dua role saja: **Superadmin** dan **Staff**. Member adalah data, bukan akun.
- Pasangan **UserID + Referral** unik secara global setelah NFKC + trim + uppercase (atomik via Redis Lua `EXISTS`/`SET`). Data yang di-soft-delete tetap memegang pasangannya.
- **Nomor HP** disimpan sebagai string (`^\+?[0-9]{6,15}$`), angka 0 di depan tetap utuh, boleh berulang, tidak ikut keunikan.
- `created_by` ("Diinput oleh") tidak bisa diubah; `owner_id` menentukan akses dan bisa dipindahkan Superadmin.
- Akun nonaktif langsung dicabut seluruh sesinya dan kehilangan akses di setiap request.

## Menjalankan secara lokal

```bash
npm ci
cp .env.example .env.local   # isi KV_REST_API_URL & KV_REST_API_TOKEN dari Upstash
npm run bootstrap:superadmin -- --email admin@rmsmember.id --name "Superadmin RMS"
npm run dev                  # http://localhost:3000
```

## Variabel Environment Vercel

Cukup set variabel berikut di Vercel Project Settings → Environment Variables:
- `KV_REST_API_URL` (atau `UPSTASH_REDIS_REST_URL`)
- `KV_REST_API_TOKEN` (atau `UPSTASH_REDIS_REST_TOKEN`)
- `NEXT_PUBLIC_APP_URL` (mis. `https://rmsmember.vercel.app`)

## Tes

| Perintah | Isi |
|---|---|
| `npm run lint` | ESLint 10 + config Next |
| `npm run typecheck` | TypeScript strict |
| `npm test` | Unit: validasi, parser massal, keamanan CSV, batas hari WITA, token recovery |
| `npm run test:redis` | Integrasi Upstash Redis sungguhan (terisolasi via prefix tes): keunikan atomik, konkurensi, isolasi staff, idempotensi, soft-delete, transfer, audit |
| `npm run test:e2e` | Playwright (butuh server berjalan di `E2E_BASE_URL`, default `http://localhost:3100`) |
| `npm run build` | Build production |
