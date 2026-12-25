# Status keamanan RMS v1.3 (Upstash Redis)

## Ringkasan

Review independen Tahap 3 dilakukan pada v1.2, yang memakai implementasi penyimpanan lama. Sejak v1.3 seluruh penyimpanan, auth, sesi, audit, pengaturan, dan rate limit pindah ke Upstash Redis, jadi temuan dan buktinya tidak berlaku lagi untuk kode ini. Laporan lama dihapus dari repositori agar tidak dibaca sebagai bukti untuk v1.3.

**Kode v1.3 belum direview ulang oleh pihak independen.** Lakukan review keamanan baru sebelum rilis production.

## Yang saat ini dibuktikan oleh tes (v1.3)

| Kontrol | Bukti |
|---|---|
| Keunikan global UserID + Referral atomik, termasuk request paralel | `tests/redis/redis.test.ts` (Lua di Redis sungguhan) |
| Nomor HP disimpan sebagai teks, angka 0 di depan utuh, boleh berulang | `tests/redis/redis.test.ts` |
| Soft-delete tetap mencadangkan pasangan; transfer pemilik; audit tercatat | `tests/redis/redis.test.ts` |
| Idempotensi batch dan penolakan payload berbeda dengan kunci sama | `tests/redis/redis.test.ts` |
| Isolasi data antar staff; akun nonaktif langsung ditolak; Superadmin terakhir terlindungi | `tests/redis/redis.test.ts` |
| Timestamp disimpan UTC; statistik dihitung per zona perangkat | `tests/redis/redis.test.ts`, `tests/unit/timezone.test.ts` |
| Cookie zona waktu divalidasi ketat (hanya nama IANA valid, fallback `Asia/Makassar`) | `tests/unit/timezone.test.ts` |
| Netralisasi formula CSV, token recovery HMAC, allowlist ASCII | `tests/unit/*.test.ts` |
| CSP nonce tanpa pelanggaran, header keamanan, redirect halaman privat, API anonim 401, tidak ada signup publik | `tests/e2e/*.spec.ts` |

## Area yang perlu fokus pada review berikutnya

- Hash kata sandi scrypt (`src/lib/auth/password.ts`) dan sesi `rms_session` di Redis (`src/lib/auth/session.ts`): parameter, rotasi, pencabutan.
- Skrip Lua di `src/lib/redis/store.ts`: atomisitas tiap operasi tulis dan kunci yang disentuh.
- Rate limit `@upstash/ratelimit` (`src/lib/server/ratelimit.ts`) untuk login, reset, dan ganti kata sandi.
- Alur reset kata sandi lewat tautan sekali pakai yang dibagikan Superadmin.
- Cakupan token Upstash: satu token memberi akses penuh ke semua data.
