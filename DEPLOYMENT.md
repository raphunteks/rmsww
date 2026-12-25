# Checklist deploy RMS v1.3 (Upstash Redis)

Ikuti berurutan. Satu-satunya penyimpanan adalah Upstash Redis: auth, sesi, data member, audit log, pengaturan, dan rate limit.

## 0. Prasyarat
- [ ] Dua database Upstash Redis terpisah: **staging** dan **production**. Pilih region Singapura (`ap-southeast-1`), dekat region fungsi Vercel `sin1` di `vercel.json`.
- [ ] Repositori Git terhubung ke Vercel.
- [ ] Backup Upstash aktif di database production (fitur Backup/Restore di konsol Upstash, sesuai paket Anda).
- [ ] Self-hosted (bukan Vercel): reverse proxy wajib **menimpa** `X-Forwarded-For` dengan IP klien (`proxy_set_header X-Forwarded-For $remote_addr;`). Kalau tidak, klien bisa memalsukan IP untuk rate limit.

## 1. Environment variables di Vercel
Production dan Preview diisi terpisah, masing-masing ke database Upstash-nya. Integrasi Upstash di Vercel mengisi `KV_REST_API_*` otomatis.

| Variabel | Wajib | Keterangan |
|---|---|---|
| `KV_REST_API_URL` atau `UPSTASH_REDIS_REST_URL` | Ya | REST URL database |
| `KV_REST_API_TOKEN` atau `UPSTASH_REDIS_REST_TOKEN` | Ya | **Sensitive**. Jangan diberi prefiks `NEXT_PUBLIC_`, jangan pakai token read-only |
| `SESSION_SECRET` | Disarankan | String acak ≥ 32 karakter (`openssl rand -hex 32`). Bila kosong, diturunkan dari token Redis, artinya rotasi token Redis akan mengeluarkan semua sesi |
| `NEXT_PUBLIC_APP_URL` | Disarankan | Mis. `https://rmsmember.vercel.app`. Dipakai untuk tautan reset kata sandi. Fallback: URL Vercel |

Tidak ada variabel zona waktu: waktu disimpan UTC dan ditampilkan sesuai perangkat pengguna.

## 2. Gate sebelum rilis (di commit yang akan dirilis)
```bash
npm ci
npm run lint && npm run typecheck && npm test
npm run test:redis      # ke database staging (prefix tes terisolasi & dibersihkan), atau ke emulator lokal
npm run build
```

## 3. Urutan rilis
1. [ ] Deploy Preview ke database staging → uji manual (bagian 5).
2. [ ] Deploy production (merge ke `main`).
3. [ ] Bootstrap Superadmin pertama (sekali, dari komputer Anda):
   ```bash
   KV_REST_API_URL=… KV_REST_API_TOKEN=… \
     npm run bootstrap:superadmin -- --email admin@perusahaan.id --name "Nama Admin"
   ```
   Kata sandi diminta tanpa tampil di layar (atau lewat `BOOTSTRAP_PASSWORD`).

## 4. Smoke test production (tanpa kredensial)
```bash
npm run smoke -- https://rmsmember.vercel.app
```
Harus OK semua: health, header keamanan, redirect halaman privat, API anonim 401, ekspor anonim 401.

## 5. Uji manual setelah login (staging dulu)
- [ ] Superadmin masuk → buat 2 staff (S1, S2) di Kelola Staff.
- [ ] S1 input `USER001,081234567890,REF001` → slip "TERCATAT".
- [ ] S2 input pasangan yang sama dengan HP lain → "Data sudah terdaftar." tanpa nama atau ID pemilik.
- [ ] S2 input `USER001` + `REF002` → tercatat; `X` + `REF001` → tercatat.
- [ ] Input massal campuran (valid, HP salah, kembar) → hasil per baris berurutan; kirim ulang → "sudah diproses sebelumnya".
- [ ] S2 tidak melihat data S1 (cari nomor HP S1 → kosong).
- [ ] Superadmin ubah HP, hapus, pulihkan, pindahkan pemilik → semua tercatat di Log Audit.
- [ ] Ekspor CSV & XLSX → angka 0 di depan nomor HP utuh.
- [ ] Nonaktifkan S2 saat S2 login → request berikutnya S2 diarahkan ke login.
- [ ] Reset kata sandi: Superadmin → Kelola Staff → reset → salin tautan (berlaku 15 menit, sekali pakai) → staff membuat kata sandi baru.
- [ ] Zona waktu: buka dari dua perangkat berbeda zona (mis. WIB dan WITA). Data yang sama tampil dengan jam lokal masing-masing; label menyesuaikan.
- [ ] Mobile (iPhone/Android): menu, input, tabel tampil sebagai daftar, tema gelap.

## 6. Rollback
- Kode: Vercel → Deployments → Promote deployment sebelumnya.
- Data: pulihkan dari backup Upstash. Jangan menjalankan `FLUSHDB`/`DEL` manual di production.

## Catatan keamanan operasional
- Token Upstash memberi akses penuh ke semua data. Simpan hanya di Vercel (Sensitive) dan di mesin admin saat bootstrap; rotasi segera bila bocor, lalu perbarui env Vercel.
- UserID dan Referral dibatasi ke karakter ASCII cetak untuk menutup celah huruf mirip dari alfabet lain.
- `scripts/upstash-local.mjs` hanya untuk tes lokal/CI. Jangan pernah mengekspos emulator itu ke internet.
