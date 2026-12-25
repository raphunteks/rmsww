# Checklist deploy RMS v1.2

Ikuti berurutan. Jangan menerapkan migrasi destruktif ke production tanpa persetujuan pemilik data.

## 0. Prasyarat
- [ ] Tiga project Supabase terpisah: **test**, **staging**, **production** (region Singapura `ap-southeast-1`, sama dengan Vercel `sin1` di `vercel.json`).
- [ ] Repositori Git terhubung ke Vercel (Git deployment).
- [ ] SMTP sendiri dikonfigurasi di Supabase (Auth → SMTP) untuk email reset kata sandi.
- [ ] Disarankan untuk production: Upstash Redis untuk rate limit login, reset, dan ganti kata sandi (sliding window, tanpa beban ke database). Tanpa Upstash, aplikasi memakai fallback di PostgreSQL (`public.rate_hit`, fixed window, hanya bisa dipanggil secret key), jadi batasnya tetap aktif.
- [ ] Self-hosted (bukan Vercel): reverse proxy (nginx) wajib **menimpa** `X-Forwarded-For` dengan IP klien (`proxy_set_header X-Forwarded-For $remote_addr;`), bukan menambahkannya. Kalau tidak, klien bisa memalsukan IP yang dibaca aplikasi.

## 1. Supabase (lakukan dulu di staging, lalu production)
- [ ] Database berencoding **UTF8** (default Supabase), karena normalisasi NFKC membutuhkannya.
- [ ] Terapkan migrasi **berurutan**:
  1. `20261225000100_schema.sql`
  2. `20261225000200_functions_rls.sql`
  3. `20261225000300_list_referrals_perf.sql`
  4. `20261225000400_security_hardening.sql`

  Pakai `npx supabase link --project-ref <ref>` lalu `npx supabase db push`, atau SQL Editor (satu file per eksekusi).
  **Jangan** terapkan `supabase/test-shim/`.
- [ ] Bila database **sudah berisi data** sebelum migrasi 0004, jalankan dua pemeriksaan ini. Keduanya harus kosong/0; kalau tidak, bereskan datanya bersama pemilik data sebelum menerapkan 0004:
  ```sql
  -- pasangan yang menjadi kembar setelah normalisasi NFKC
  select upper(btrim(normalize(user_id, NFKC))) u, upper(btrim(normalize(referral_code, NFKC))) r, count(*)
  from referrals group by 1, 2 having count(*) > 1;
  -- nilai di luar ASCII cetak (akan ditolak constraint baru)
  select count(*) from referrals where user_id !~ '^[ -~]*$' or referral_code !~ '^[ -~]*$';
  ```
- [ ] Auth → Providers → Email: **matikan "Allow new users to sign up"**. Pertahanan kedua sudah ada: akun yang mendaftar sendiri otomatis nonaktif.
- [ ] Auth → URL Configuration: Site URL = URL production; Redirect URLs berisi `https://<domain>/auth/confirm`.
- [ ] Auth → Email Templates → **Reset Password**:
  `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery`
- [ ] Auth → Rate limits: naikkan batas sign-in per IP di Supabase secukupnya. Semua login datang dari IP server Vercel, sedangkan batas per IP klien dan per akun dijaga aplikasi.
- [ ] Settings → API Keys: buat **publishable key** dan **secret key** (format `sb_publishable_…` / `sb_secret_…`).
- [ ] Database → Backups aktif (Point-in-Time Recovery untuk production bila tersedia).

## 2. Vercel
- [ ] Environment variables (Production & Preview terpisah, masing-masing ke project Supabase-nya):
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
  - `SUPABASE_SECRET_KEY` (**Sensitive**, jangan pernah diberi prefiks `NEXT_PUBLIC_`)
  - `NEXT_PUBLIC_APP_URL` (mis. `https://rms.perusahaan.id`)
  - `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` (disarankan; tanpa ini dipakai fallback database)
- [ ] Region fungsi `sin1` (sudah di `vercel.json`), dekat region Supabase.
- [ ] Domain kustom + HTTPS aktif (HSTS dikirim aplikasi).
- [ ] CI GitHub Actions (`.github/workflows/ci.yml`) hijau di commit yang akan dirilis.

## 3. Urutan rilis
1. [ ] Migrasi diterapkan ke staging → deploy Preview → uji manual (bagian 5).
2. [ ] Migrasi diterapkan ke production **sebelum** deploy kode yang membutuhkannya.
3. [ ] Deploy production (merge ke `main`).
4. [ ] Bootstrap Superadmin pertama (sekali):
   ```bash
   NEXT_PUBLIC_SUPABASE_URL=… SUPABASE_SECRET_KEY=… \
     npm run bootstrap:superadmin -- --email admin@perusahaan.id --name "Nama Admin"
   ```
   Bila email sudah ada di Auth (percobaan sebelumnya gagal), tambahkan `--reuse-existing`; kata sandinya akan diganti.

## 4. Smoke test production (tanpa kredensial)
```bash
npm run smoke -- https://rms.perusahaan.id
```
Harus OK semua: health, header keamanan, redirect halaman privat, API anonim 401, ekspor anonim 401.

## 5. Uji manual setelah login (staging dulu)
- [ ] Superadmin masuk → buat 2 staff (S1, S2) di Kelola Staff.
- [ ] S1 input `USER001,081234567890,REF001` → slip "TERCATAT".
- [ ] S2 input pasangan yang sama dengan HP lain → "Data sudah terdaftar." tanpa nama atau ID pemilik.
- [ ] S2 input `USER001` + `REF002` → tercatat; `X` + `REF001` → tercatat.
- [ ] Input massal campuran (valid, HP salah, kembar) → hasil per baris berurutan; kirim ulang → "sudah diproses sebelumnya".
- [ ] S2 tidak melihat data S1 di Data Member Saya (cari nomor HP S1 → kosong).
- [ ] Superadmin ubah HP, hapus, pulihkan, dan pindahkan pemilik → semua tercatat di Log Audit.
- [ ] Ekspor CSV & XLSX → angka 0 di depan nomor HP utuh di XLSX.
- [ ] Nonaktifkan S2 saat S2 sedang login → halaman berikutnya S2 diarahkan ke login dengan pesan akun nonaktif.
- [ ] Lupa kata sandi → email → tautan → kata sandi baru → bisa masuk.
- [ ] Mobile (iPhone/Android): menu, input, tabel tampil sebagai daftar, tema gelap.

## 6. Rollback
- Kode: Vercel → Deployments → Promote deployment sebelumnya.
- Database: migrasi bersifat maju. Untuk mundur, pulihkan dari backup/PITR. Jangan menjalankan `drop` manual di production.

## Catatan keamanan operasional
- Staff dapat mengganti email login sendiri lewat API Auth Supabase. Bila tidak diinginkan, aktifkan "Secure email change" dan pantau `profiles.email` di Log Audit.
- Normalisasi NFKC bergantung pada tabel Unicode PostgreSQL. Sebelum upgrade versi mayor PostgreSQL, jalankan ulang pemeriksaan kembar di atas.
- UserID dan Referral dibatasi ke karakter ASCII cetak (keputusan keamanan Tahap 3, menutup celah huruf mirip dari alfabet lain). Bila bisnis membutuhkan huruf non-ASCII, ubah `private.has_disallowed_chars` dan validasi klien secara bersamaan, lalu tambahkan pemeriksaan homoglyph.
- Secret key hanya untuk server (`src/lib/supabase/admin.ts`, skrip bootstrap). Rotasi segera bila bocor.
