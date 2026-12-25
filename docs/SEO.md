# SEO Register Referral

## Cakupan
RMS adalah panel internal. Hanya halaman depan (`/`) yang publik dan diindeks. Semua halaman panel, akun, dan API tetap `noindex` dan diblokir di `robots.txt`.

## Yang sudah terpasang
| Elemen | Implementasi |
|---|---|
| Title (55 karakter) | "Register Referral: Pencatatan Referral Tanpa Data Ganda" |
| Meta description (149 karakter) | `src/features/landing/content.ts` |
| Robots | `/`: `index, follow`, `max-image-preview:large`. Halaman lain: `noindex, nofollow` (bawaan `app/layout.tsx`) |
| Canonical | `/` (absolut lewat `metadataBase` = `NEXT_PUBLIC_APP_URL`) |
| Open Graph & X | `og:*`, `twitter:card=summary_large_image`, gambar 1200×630 dari `app/opengraph-image.tsx` |
| `robots.txt` | `app/robots.ts`: blokir `/admin/`, `/staff/`, `/api/`, `/auth/`, `/reset-password`; tautan sitemap |
| `sitemap.xml` | `app/sitemap.ts`: hanya `/` |
| Manifest | `app/manifest.webmanifest` |
| JSON-LD | `WebSite`, `SoftwareApplication`, `FAQPage` (di `app/page.tsx`). FAQ tidak lagi memunculkan rich result Google, tetapi tetap valid untuk mesin jawaban AI |
| Struktur | Satu H1, H2 per section, H3 per item; teks judul animasi hanya ada sekali di DOM |
| Bahasa | `lang="id"`, `og:locale=id_ID` |

## Langkah setelah deploy
1. Pastikan `NEXT_PUBLIC_APP_URL` di Vercel = domain final (canonical, sitemap, dan OG memakainya).
2. Daftarkan domain di Google Search Console, kirim `https://<domain>/sitemap.xml`.
3. Uji pratinjau tautan (WhatsApp/LinkedIn) dan Rich Results Test untuk JSON-LD.
4. Pantau Core Web Vitals lapangan (CrUX) setelah ada trafik.

## Batasan
Karena produknya internal tanpa pendaftaran publik, strategi konten (blog, kata kunci volume tinggi, backlink) tidak relevan. Target realistis: halaman depan muncul untuk pencarian nama merek dan tampil rapi saat tautannya dibagikan.
