# Review keamanan independen: RMS v1.2 (Tahap 3)

Review ini dilakukan oleh agen terpisah yang **tidak** menulis kodenya, dalam tiga putaran: review awal, verifikasi perbaikan, dan verifikasi putaran 2. Setiap putaran memakai cluster PostgreSQL 16 UTF8 baru dengan semua migrasi. Skrip PoC dijalankan di workspace pengembangan (`/tmp/poc`) dan tidak ikut repositori. Tes regresinya kini ada di `tests/db/hardening.test.ts`.

## Status akhir

| # | Sev | Temuan | Status | Bukti / tes regresi |
|---|---|---|---|---|
| 1 | Sedang | Akun hasil signup otomatis menjadi staff aktif | **Tertutup** | Profil baru `is_active=false`; `hardening.test.ts` #1 |
| 2 | Sedang | Look-alike Unicode menembus keunikan | **Tertutup** | Allowlist ASCII cetak + kunci NFKC + spasi beruntun diciutkan; 6 varian + spasi ganda diuji |
| 3 | Sedang | Rate limit bisa ditembus dengan request paralel | **Tertutup** | Advisory lock per staff; 20 paralel dengan batas 2 → tepat 2 |
| 4 | Sedang | Bootstrap memakai ulang akun yang sudah ada tanpa reset | **Tertutup** | Wajib `--reuse-existing`, lalu kata sandi diganti |
| 5 | Rendah | Rate limit login tidak aktif tanpa Upstash; IP bisa dipalsukan | **Tertutup** | Fallback `public.rate_hit` (service-role saja); batas per IP, per IP+akun, per akun 20/15 menit; header IP Vercel hanya dipercaya di Vercel |
| 6 | Rendah | Deadlock antar input massal yang tumpang tindih | **Tertutup** | Penyisipan berurutan kunci; 300 pasangan terbalik paralel lolos |
| 7 | Rendah | Otorisasi basi saat menunggu lock | **Tertutup** | Cek ulang aktor setelah lock; tes menghasilkan `FORBIDDEN` |
| 8 | Rendah | Tanpa CSP; cookie sesi bisa dibaca JS | **Tertutup** | CSP nonce per request + `strict-dynamic`, tanpa `unsafe-inline` untuk skrip; cookie httpOnly; E2E tanpa pelanggaran |
| 9 | Rendah | `/auth/inactive` logout global via tautan | **Tertutup** | Hanya akun nonaktif, `scope: local` |
| 10 | Rendah | Ganti kata sandi tanpa kata sandi lama via halaman reset | **Tertutup** | Cookie HMAC recovery 15 menit; tes unit |
| 11 | Info | Prefiks `'` terlihat di XLSX | **Tertutup** | XLSX menulis string mentah; CSV tetap dinetralkan |
| 12 | Info | Entri audit dari aplikasi tidak dibedakan | **Tertutup** | `metadata.source = app_reported` |
| 13 | Info | Staff bisa mengganti email login sendiri via API Auth | **Terdokumentasi** | Pengaturan Supabase "Secure email change"; lihat `DEPLOYMENT.md` |
| 14 | Info | DB tes ASCII tidak menguji input Unicode | **Tertutup** | `initdb -E UTF8 --locale=C.UTF-8` |

Yang dinyatakan sehat sejak putaran pertama: RLS dan read model (staff tidak bisa membaca data atau nomor HP staff lain lewat route, API, RPC, pencarian, ekspor, maupun cache), respons duplikat tanpa info pemilik, semua fungsi `SECURITY DEFINER` dengan `search_path` terkunci dan tertutup untuk `anon`/PUBLIC, pencegahan eskalasi, idempotensi, open redirect, CSRF, pemetaan error, header cache, dan cakupan secret key. SQL dinamis di `list_referrals` sudah diuji injeksi: semua nilai lewat parameter, dan RLS tetap berlaku.

Risiko sisa yang diterima dan didokumentasikan di `DEPLOYMENT.md`:
- Migrasi 0004 butuh pemeriksaan data lebih dulu pada database yang sudah berisi data.
- Kunci NFKC bergantung pada tabel Unicode PostgreSQL; periksa ulang sebelum upgrade versi mayor.

---

## Lampiran A: laporan review awal

# RMS v1.2 security review (independent)

Scope: `/home/claude/rms` (read-only). Evidence comes from a throwaway PostgreSQL 16 cluster at `/tmp/secpg`, with the repo's shim and migrations applied. The DB was created as `UTF8 / C.UTF-8` to resemble Supabase. PoC scripts are in `/tmp/poc/`. The repo suite (`npm run test:db`) passes 56/56.

## Findings (ranked)

| # | Sev | Location | Failure / exploit scenario | Evidence | Fix |
|---|---|---|---|---|---|
| 1 | **Medium** (High if the Supabase signup toggle is left at its default) | `functions_rls.sql:178-198` (`handle_new_auth_user`), `schema.sql:22-23` (`role default 'staff'`, `is_active default true`) | Every `auth.users` row automatically becomes an **active staff** profile. The only thing that enforces "no public signup" is a manual dashboard toggle (README step 3). If that toggle is missed or re-enabled, anyone with the public publishable key can call `auth.signUp()`, become an active staff member, submit records and use the duplicate oracle. | `/tmp/poc/p1.sql`: after inserting an auth user, the profile is `staff \| t`, and `submit_referral` as that user returns `accepted: 1`. | Make the trigger insert `is_active = false` unless `new.raw_app_meta_data->>'rms_invited' = 'true'`. Set that flag in `createStaff`/bootstrap via `app_metadata`, which users cannot edit. Alternatively, create profiles only inside `admin_update_profile`. Also add a startup/CI check that `GET /auth/v1/settings` reports `disable_signup: true`. |
| 2 | **Medium** | `schema.sql:40-41,59`; `functions_rls.sql:136-148` (`text_field_error`) | Global uniqueness can be bypassed with look-alike pairs. Normalization is only `upper(btrim())`: `btrim` removes ASCII spaces only, and `[[:cntrl:]]` does not match format or space characters. A staff member can register `VICTIMUSER` + zero-width space, + NBSP, or with a fullwidth `Ｖ`, next to an existing `VICTIMUSER/VICTIMREF`. These display identically but are stored as separate records. | `p1.sql`: all three variants return `accepted`. Stored hex: `…55534552e2808b`, `…c2a0`, `efbcb6…`. Lower-case `victimuser` is correctly rejected as `duplicate`. | Reject anything outside an allow-list, e.g. `^[\x21-\x7E]+( [\x21-\x7E]+)*$` (or whatever charset the product needs), in both `text_field_error` and a CHECK constraint. Or normalize with `normalize(…, NFKC)`, strip `\p{Cf}\p{Zs}`, and keep the generated columns in step. Mirror the change in `validation/referral.ts`. |
| 3 | **Medium** | `functions_rls.sql:392-401` | The DB rate limit is check-then-act on committed rows only (READ COMMITTED). Concurrent requests cannot see each other's uncommitted batches, so a burst gets past the limit. Each batch can hold 500 rows, which enables mass inserts and fast pair-existence enumeration. | `/tmp/poc/race.mjs`, limit = 2/min, 45 parallel calls by one user: runs gave **27**, 4 and 23 committed batches. | Serialize per staff member before counting: `perform pg_advisory_xact_lock(hashtext('rms.rate:'||v_profile.id::text));` (or `select … from profiles where id = v_profile.id for update`) right after `require_active_profile`. Then count. |
| 4 | **Medium** | `scripts/bootstrap-superadmin.mjs:84-97` | Bootstrap reuses any existing Auth user that has the target email, without resetting its password or checking that it is confirmed. It then promotes that user to superadmin. Combined with #1 (signup on), an attacker who pre-registers `admin@perusahaan.id` with their own password becomes the first superadmin. Even without an attacker, the operator's typed password is silently ignored when an account is reused. | Unproven at runtime (needs GoTrue). The logic is unconditional at L84-86 → L99. | When reusing, call `auth.admin.updateUserById(id, { password, email_confirm: true, ban_duration: 'none' })`. Or refuse to reuse unless the operator passes `--reuse`, the account has no `last_sign_in_at`, and it carries an app_metadata invite flag. |
| 5 | Low | `src/lib/server/ratelimit.ts:14-21`; `features/auth/actions.ts:17-20,32` | Login and reset brute-force protection is off by default: the limiter is a no-op without Upstash. It is also keyed on the left-most `X-Forwarded-For` value, which clients control behind a VPS/nginx (Vercel overwrites it). GoTrue sees every login coming from the server's IP, so its per-IP limit is a single shared bucket: one attacker can lock everyone out, and there is no per-account lockout. `changePasswordAction` (`profile/actions.ts:26`) is a password oracle with no limit at all. | Unproven (needs GoTrue/Upstash). | Make Upstash required in production (fail closed). Key the limit on both IP and email. Use the platform's trusted IP (`request.ip`/`x-real-ip` on Vercel, or the right-most trusted hop). Rate-limit `changePasswordAction`. Consider forwarding the client IP to GoTrue (`x-forwarded-for` on a server-only client, if trusted). |
| 6 | Low | `functions_rls.sql:405-431` | Two bulk batches that contain the same new pairs in a different order deadlock on the unique index. One request fails with 40P01, which maps to a 500 (`INTERNAL_SERVER_ERROR`), and its whole batch is lost. | `/tmp/poc/deadlock.mjs`: `['{"accepted":300…}', 'ERR 40P01 deadlock detected']`. | Insert in a fixed order: loop over rows ordered by `(upper(btrim(userId)), upper(btrim(referral)))` and record results by original index. Or have the server retry once on 40P01; the same idempotency key is safe to reuse because the failed batch rolled back. |
| 7 | Low | `functions_rls.sql:685,694` (also every `require_superadmin` caller) | Authorization goes stale. The actor check runs **before** the superadmin row lock. If superadmin A deactivates B while B's call is queued on the lock, B's call still commits afterwards. Result: a deactivated account promotes C to superadmin, which breaks "inactive loses access immediately". | `/tmp/poc/stale.mjs`: `B's promotion committed` → `{ b_active: false, c_role: 'superadmin' }`. | After `perform 1 … for update`, re-check `exists(select 1 from profiles where id = v_actor.id and role = 'superadmin' and is_active)`. Or take the lock first, then call `require_superadmin()`. |
| 8 | Low | `next.config.ts:3-10`; `lib/supabase/server.ts:10`, `proxy.ts:12` | There is no Content-Security-Policy. Supabase session cookies use `httpOnly: false` (the `@supabase/ssr` default), but the app has **no browser Supabase client**, so nothing requires JS-readable cookies. Any future XSS would therefore leak access and refresh tokens, which can then be used directly against PostgREST/GoTrue. | `node_modules/@supabase/ssr/dist/module/utils/constants.js:4 httpOnly: false`; `grep createBrowserClient` → none. | Pass `cookieOptions: { httpOnly: true, secure: true, sameSite: 'lax' }` to both `createServerClient` calls. Add a nonce-based CSP: `default-src 'self'; script-src 'self' 'nonce-…' 'strict-dynamic'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'`. |
| 9 | Low | `src/app/auth/inactive/route.ts:5-8` | `GET /auth/inactive` calls `signOut()`, whose default scope is **global**, with no origin check. Any site can make a top-level navigation or link to it (SameSite=Lax cookies are sent) and revoke the victim's sessions on all devices. `/auth/signout` (POST) is also global. | `auth-js GoTrueClient.js:3439 signOut(options = { scope: 'global' })`. | Use `signOut({ scope: 'local' })` here, or make it POST with an origin check. Render the inactive notice from `requirePage` and sign out there server-side. |
| 10 | Low | `features/auth/actions.ts:72-88`; `profile/actions.ts:26-28` | Re-verifying the current password does nothing in practice. `updatePasswordAction` (the `/reset-password/update` page, a public prefix) accepts **any** live session, not only a recovery session, and changes the password without the current one. Calling GoTrue `PUT /user` with the cookie token also works. A stolen session therefore becomes a permanent account takeover. | Code inspection; the page guard only checks `getClaims().sub` (`reset-password/update/page.tsx:10-11`). | Require a recent recovery login: check `claims.amr` contains `otp`/`recovery` and that `iat` is under 10 minutes. Enable GoTrue "Secure password change" (reauthentication nonce). |
| 11 | Info | `src/lib/csv.ts:5`, `server/exports.ts:35` | Formula neutralisation is correct for CSV. In XLSX, though, cells are always written as strings (never formulas), so the `'` prefix becomes visible data: `+62…` phones export as `'+62…`. | Code inspection. | Apply `safeCell` only to CSV. For XLSX, write the raw string, keep the `numFmt '@'`, and never assign `{ formula }`. |
| 12 | Info | `functions_rls.sql:728-755` | `admin_log_event` lets any superadmin write arbitrary entries of the allowed types for any `entity_id` (e.g. a fake `staff.created`). That weakens the audit trail as evidence. | Code inspection. | Mark these entries as `source: 'app_reported'` in metadata, or record the Auth outcome from a server-only path. |
| 13 | Info | `functions_rls.sql:200-216`; `staff.ts:88-103` | Staff can change their own login email directly through GoTrue, and `profiles.email` follows it. Accounts are meant to be admin-managed. Separately, if `admin_update_profile` fails after `createUser`, a working, active login is left behind ("reconcile"). | Code inspection. | Disable email change in GoTrue, or block it with a `before update` trigger on `auth.users` (allowed only for service_role). On profile-sync failure, ban or delete the new Auth user. |
| 14 | Info | `scripts/test-db.sh:124-128` | The test DB is created as `SQL_ASCII`, collation `C`. The suite therefore never exercises non-ASCII input (#2), and `upper()` behaves differently from Supabase. | `datcollate = C`; non-ASCII literals fail with "conversion between UTF8 and SQL_ASCII". | `initdb -E UTF8 --locale=C.UTF-8`, and add Unicode look-alike tests. |

## Checked and sound
- **SECURITY DEFINER**: every definer function pins `search_path=''` and uses fully qualified names. None is executable by `anon` or PUBLIC (full ACL dump in `p2.sql`). `bootstrap_*` is service_role only. `private.process_submission` cannot be called directly.
- **Explicit authz in definer RPCs**: `require_active_profile`/`require_superadmin` read role and `is_active` from `profiles` by `auth.uid()`. Actor, owner and `created_by` come from the session, never from the payload, and `pickRow` strips extra fields.
- **RLS**: all six tables have RLS on, with SELECT-only policies. Staff see only their own `referrals`/`attempts`/`batches`/profile and no audit logs. Writes go through RPCs only. Grants: `authenticated` has SELECT only; `anon` has nothing.
- **SECURITY INVOKER read models** (`list_referrals`, `get_dashboard_stats`, `get_submission_trend`, `get_staff_performance`): as a second staff member, passing another user's owner id, searching by a phone prefix, or reading trend/perf/stats all return 0 rows or only the caller's own row. The `profiles` join cannot leak names, emails or phones.
- **Duplicate responses**: these carry only `{row, status, errorCode}`. The attempt row stores `referral_id = null`. No owner, id, timestamp or phone appears anywhere. Atomic `ON CONFLICT` on a unique constraint that includes soft-deleted rows; the parallel test passes.
- **Privilege escalation**: `created_by`/`created_by_name`/`created_at` are immutable (trigger). Role, `is_active` and owner change only through superadmin RPCs. Self role/status change is blocked. The last active superadmin is protected under a lock, re-checked here. The signup metadata `role` is ignored.
- **Inactive accounts**: blocked at the DB (RLS plus every RPC), in `authorize()`/`requirePage()`, and at Auth (ban sync).
- **Idempotency**: per-staff unique key, payload hash includes the phone, concurrent same-key requests serialize, and replays return stored results without a phone.
- **Open redirects**: login `safeNext` allows only `/admin|/staff` paths matching the role. `/auth/confirm` `next` must match `^/[\w/-]*$`, `//` is rejected, and the URL is built on the request origin. Reset `redirectTo` uses `NEXT_PUBLIC_APP_URL`, not the Host header.
- **CSRF**: mutating route handlers call `assertSameOrigin`, server actions get Next's built-in origin check, cookies are SameSite=Lax, and `/auth/signout` is POST with an origin check.
- **Error mapping**: `fromDbError` forwards only app-raised codes and their DETAIL; anything unknown becomes 500. `errorResponse` logs only the error name, so no phones or payloads reach logs. No `console.*` call prints data.
- **Caching**: `json()` plus `next.config` set `private, no-store` on all `/api/*`. Exports are `no-store` + `nosniff`. Pages are dynamic and cookie-bound. No `use cache`/`unstable_cache`/ISR.
- **Exports**: `/api/admin/reports/export` requires `authorize("superadmin")`, so staff get 403. Filters are validated (uuid/date regexes), the filename comes from validated dates, the export is audited, and the search term is masked in the audit log.
- **Secrets**: the secret key is used only in `server-only` modules (`admin.ts`), only after a superadmin check, and only for Auth admin calls. No hardcoded keys. `.env*` is gitignored. The bootstrap script never prints the password and reads it hidden or from env.
- **Audit logs**: append-only (UPDATE/DELETE/TRUNCATE triggers), readable by superadmin only. The PostgREST `or()` filter input is regex-restricted to `[0-9a-f-]{36}`.
- **Headers**: X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy, HSTS, COOP, and `poweredByHeader` off. CSP is missing (#8).

---

## Lampiran B: verifikasi perbaikan (putaran 1 & 2)

# RMS v1.2 security re-check

Setup: a fresh cluster at `/tmp/secpg2` (`initdb -E UTF8 --locale=C.UTF-8`, PG16), with the shim and **all four** migrations (0100–0400) applied without errors. The PoCs were re-run from `/tmp/poc`; `r_*.mjs` are copies that activate their test users, because new users now start inactive. The repo suite `npm run test:db` passes 69/69 (3 files) and `tsc --noEmit` is clean.

## Verdict per finding

| # | Verdict | Evidence | Remaining gap / fix |
|---|---|---|---|
| 1 Self-signup → active staff | **FIXED** | `r1.sql`: a new `auth.users` row → profile `staff \| f`. `submit_referral` and `update_own_profile` both raise `ACCOUNT_INACTIVE`; `select … from referrals` → 0. `createStaff` and bootstrap still activate through `admin_update_profile`/`bootstrap_superadmin`. | — |
| 2 Unicode look-alikes | **PARTIAL** | `r1b.mjs` against existing `VICTIMUSER/VICTIMREF`. Now **rejected or duplicate**: ZWSP, NBSP, soft hyphen, word joiner, U+2062, U+3000, U+2028, U+3164, U+FFA0, U+180E, fullwidth, math-bold, circled, lower case. Still **accepted as new records**: tag characters U+E0041/U+E007F (invisible), variation selector U+E0100, braille blank U+2800, musical format U+1D173, interlinear U+FFF9, shorthand format U+1BCA0, object replacement U+FFFC, combining marks U+0323/U+0335, and Cyrillic/Greek homoglyphs (`VІCTIMUSER` U+0406, `VIСTIMUSER` U+0421, `VΙCTIMUSER` U+0399). | The blocklist cannot be complete. Use an **allow-list**: if IDs/referrals are ASCII in practice, `^[\x21-\x7E]+( [\x21-\x7E]+)*$` in `text_field_error` plus a CHECK. If non-ASCII must be allowed, at least add `\U000E0000-\U000E0FFF`, `\U0001D173-\U0001D17A`, `\U0001BCA0-\U0001BCA3`, `\uFFF9-\uFFFC`, `\u2800`, all combining marks (`\u0300-\u036F`, `\u1AB0-\u1AFF`, `\u1DC0-\u1DFF`, `\u20D0-\u20FF`, `\uFE20-\uFE2F`), and add a confusables (skeleton) key for Latin/Cyrillic/Greek. Mirror this in `INVISIBLE_RE`. |
| 3 Rate-limit race | **FIXED** | `r_race.mjs`, limit = 2/min, 45 parallel calls, 5 runs: **2** committed batches every time (before: 27/4/23). | — |
| 4 Bootstrap reuses foreign account | **FIXED** (low residual) | Code: L84-96 refuses without `--reuse-existing`, then `updateUserById({password, email_confirm:true})`. | Unproven residual: the password reset may not revoke existing refresh tokens of the reused account. If someone else had registered it, their live session becomes superadmin. When reusing, also refuse if `user.last_sign_in_at` is set, or delete and recreate the Auth user. |
| 5 Login rate limiting | **PARTIAL** | `features/auth/actions.ts:23-31,44`; `ratelimit.ts` is unchanged. | (a) It is still a **no-op without Upstash**: fail closed in production. (b) The key is `ip:email` only, so one IP can spray unlimited emails. That also drains GoTrue's single server-IP bucket, so the "cannot lock every user out" comment does not hold. Add a separate per-IP limit and a per-email limit. (c) `x-real-ip`/`x-vercel-forwarded-for` are trusted on any host; on a VPS they can be spoofed unless nginx overwrites them. Trust them only when `process.env.VERCEL` is set. (d) `changePasswordAction` (current-password oracle) is still unlimited. |
| 6 Bulk deadlock | **FIXED** | `r_deadlock.mjs`, 300 overlapping rows in reverse order, 3 runs: `accepted 300` / `duplicate 300`, no 40P01. Results are re-sorted by row (tests pass). | — |
| 7 Stale superadmin authz | **FIXED** | `r_stale.mjs`: `B rejected: FORBIDDEN`, C stays `staff`. | Info: the other admin RPCs (transfer/edit/settings) still check before any lock, but they don't wait on the superadmin lock, so the window is negligible. |
| 8 CSP / httpOnly | **PARTIAL** | httpOnly, SameSite=Lax and Secure (prod) cookieOptions are set on both `createServerClient` calls (`server.ts:12`, `proxy.ts:14`), and no browser client exists. CSP is present, but `script-src 'self' 'unsafe-inline'` (`next.config.ts:10`) means it does **not** block injected inline scripts. | Use a per-request nonce (generated in `src/proxy.ts`, CSP header set there, read via `headers()` in the root layout) with `'strict-dynamic'`, and drop `'unsafe-inline'` from `script-src`. |
| 9 Logout CSRF | **FIXED** | `auth/inactive/route.ts:10-13`: active users are only redirected; inactive users are signed out with `scope:"local"`. `signout` and the login/update actions use `scope:"local"`. | — |
| 10 Password change without current password | **FIXED** (app) | `recovery.ts`: HMAC-SHA256 token bound to the user id, 15-minute expiry, `timingSafeEqual`, httpOnly cookie. It is issued only for `type=recovery` in `/auth/confirm` and required by both the page and `updatePasswordAction`, and deleted after use. `next` was removed from `/auth/confirm` (no redirect surface). | Residual: a stolen access token can still call GoTrue `PUT /user` directly. httpOnly cookies now keep it away from XSS. Enable "Secure password change" in Supabase Auth. Info: the HMAC key reuses `SUPABASE_SECRET_KEY`; a separate `RECOVERY_COOKIE_SECRET` would give key separation. |
| 11 XLSX apostrophe | **FIXED** | `exports.ts:37` writes raw strings (never formulas) with `numFmt '@'`. CSV still uses `safeCell`. | — |
| 12 Forgeable audit events | **FIXED** (mitigated) | `0400:429-430` appends `source:'app_reported'` last, so caller metadata cannot override it. | — |
| 13 Email self-change / orphan account | **PARTIAL** | A failed profile sync now leaves an **inactive** account, because of #1. Staff can still change their own login email through GoTrue. | Disable email change in GoTrue, or add a `before update of email` trigger on `auth.users`. |
| 14 Test DB encoding | **FIXED** | `scripts/test-db.sh:23` uses `-E UTF8 --locale=C.UTF-8`; there is a new `tests/db/hardening.test.ts`. | — |

## Review of new code (0300/0400)

- **`list_referrals` dynamic SQL: no injection.** Only constant fragments are concatenated into `v_where`, and every value is passed through `EXECUTE … USING $1…$7`. Tested as a second staff member (`r2.sql`):
  - `p_status => "x' or true --"` → 1 row (own only);
  - `p_search => "' or 1=1) --"` → 0;
  - `p_search => "$4 || '%' or true or $4"` → 0;
  - `p_search => '%'` → 0 (escaped literal, also for superadmin).
- **RLS still applies**: the function is `SECURITY INVOKER` and `EXECUTE` inside it runs with RLS. As the second staff member: foreign owner filter → 0, phone-prefix search for the other staff member's `0811…` → 0, all rows → only their own 1 row. A superadmin sees all 26. A fullwidth search term matches through `norm_key`.
- **Grants** (ACL dump in `r2.sql`): `private.norm_key` and `private.has_invisible` are `IMMUTABLE`, `SECURITY INVOKER`, pinned `search_path`, executable by `authenticated` only and not `anon`. They are pure, read no data, and the `private` schema is not exposed via PostgREST, so this is harmless. No new definer functions are exposed. `process_submission`, `require_*`, `write_audit` and `setting_int` are still not executable by `authenticated`.
- **Other new-code checks**: generated columns and CHECKs call `private.*`. Writes happen only inside definer RPCs, so the constraints are evaluated with owner privileges: OK. The advisory lock key `hashtextextended('rms.submit:'||uid,0)` is per staff member and also covers the idempotent replay path: OK. NFKC expansion (e.g. 128 × U+FDFA, or random U+3300 square words: about 1.4 KB per key) was accepted without an index-size error, so a single row cannot abort a batch that way.

## New issues introduced by the fixes

| Sev | Location | Issue | Fix |
|---|---|---|---|
| Info | `0400:51-71` | On a non-empty database, migration 0400 would fail if existing rows collide under NFKC or contain the now-banned characters: the unique constraint and CHECKs are added without `NOT VALID` or pre-cleaning. This is fine for greenfield. | Before applying to any populated environment, run a pre-check query for collisions or invalid rows. |
| Info | `0400:25-33` | Stored generated columns depend on `normalize()`'s Unicode tables. A PostgreSQL major upgrade that bumps the Unicode version can change `norm_key` for newly assigned code points without updating stored values. | After a major upgrade, re-check with `select … where user_id_normalized <> private.norm_key(user_id)`. The ASCII allow-list from #2 removes this concern. |

No regressions were found in authorization, RLS, duplicate non-disclosure, idempotency, redirects or caching. PoC scripts: `/tmp/poc/r1.sql`, `r1b.mjs`, `r2.sql`, `r3.mjs`, `r_race.mjs`, `r_deadlock.mjs`, `r_stale.mjs`.

---

## Round 2

Setup:
- **Database:** a fresh cluster at `/tmp/secpg3` (`-E UTF8 --locale=C.UTF-8`) with all 4 migrations applied. `npm run test:db` passes 74/74.
- **Build:** done in a copy at `/tmp/rmsbuild`, so the repo and its `.next` were untouched, with dummy env values. The server ran with `PORT=3200 next start` and was stopped afterwards. The coordinator's server on :3100 was not touched; it still answers 200.

| # | Verdict | Evidence | Remaining |
|---|---|---|---|
| 2 Look-alikes | **FIXED** | `/tmp/poc/r1c.mjs` against `VICTIMUSER/VICTIMREF`. Every earlier bypass now returns `invalid USER_ID_INVALID`: tag U+E0041/U+E007F, variation selector U+E0100, braille U+2800, U+1D173, U+FFF9, U+FFFC, U+1BCA0, combining U+0323/U+0335, Cyrillic U+0406/U+0421, Greek U+0399, fullwidth, math-bold, circled, all the zero-width and space characters, and `É`. Lower case is still `duplicate`. The table CHECK rejects a direct owner `INSERT` of `X\u200BY` (`referrals_user_id_valid`). The client `DISALLOWED_RE = /[^\x20-\x7e]/` matches `p !~ '^[ -~]*$'`. | **Low (new):** runs of interior spaces are distinct keys. `VICTIM USER` is a duplicate, but `VICTIM  USER` was **accepted** (`r1d.mjs`), and HTML collapses whitespace, so both rows look identical in the members table. Fix: `norm_key` = `upper(regexp_replace(btrim(p), ' {2,}', ' ', 'g'))`, or reject `'  '` in `text_field_error` and the CHECK, mirrored on the client. (ASCII look-alikes like `O`/`0` and `l`/`I` are out of scope.) Info: non-ASCII IDs are now refused outright; confirm that is acceptable to the business. |
| 8 CSP | **FIXED** | `curl -I /login` → `content-security-policy: default-src 'self'; script-src 'self' 'nonce-…' 'strict-dynamic'; style-src 'self' 'unsafe-inline'; … frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`. No `'unsafe-inline'`/`'unsafe-eval'` for scripts in prod. The nonce is different on every request. All **20/20** `<script>` tags in `/login` carry the matching nonce. Headless Chrome (`/tmp/poc/csp.cjs`) on `/login` and `/reset-password`: **0 CSP violations**, and React hydrated (fiber keys on the form). Every route is dynamic (ƒ), so no prerendered page lacks a nonce. The other security headers are still present. | Info: 307/401 responses from the proxy carry no CSP. They are not HTML, so this is harmless. The `clientIp` docstring is stale ("left-most"). |
| 5 Login rate limiting | **PARTIAL** (design limit) | `actions.ts:23-30`: `x-vercel-*`/`x-real-ip` are trusted only when `VERCEL` is set; otherwise the right-most XFF hop is used. `login-ip:${ip}` allows 30/min and `login:${ip}:${email}` 10/min. `changePasswordAction` allows `pwchange:${userId}` 5/min. Code review only, because Upstash is unavailable here. | (a) Still a **no-op without Upstash**: production must fail closed (throw at startup when `NODE_ENV=production` and Upstash is unset) instead of relying on documentation alone. (b) There is no per-account limit independent of IP, so a distributed attacker using many IPs can try one account without limit. Add `login-acct:${email}` (e.g. 20 per 15 minutes; this deliberately trades a small lockout-DoS risk for brute-force resistance). (c) Self-hosted without a reverse proxy that appends XFF, the right-most hop is client-controlled. DEPLOYMENT.md should require nginx `proxy_set_header X-Forwarded-For $remote_addr` (overwrite, not append). (d) It is inherent that GoTrue sees only the server IP, so a large distributed spray can still drain Supabase's auth limit. Raise the project's auth rate limits and rely on the app limiter. |

### Cheap DB-backed fallback for #5 (recommended over a pure no-op)
```sql
create table private.rate_hits (bucket text, win timestamptz, hits int not null, primary key (bucket, win));
create function private.rate_hit(p_bucket text, p_max int, p_window_s int) returns boolean
language sql volatile security definer set search_path = '' as $$
  insert into private.rate_hits as r (bucket, win, hits)
  values (encode(sha256(convert_to(p_bucket,'UTF8')),'hex'),
          to_timestamp(floor(extract(epoch from now()) / p_window_s) * p_window_s), 1)
  on conflict (bucket, win) do update set hits = r.hits + 1
  returning hits <= p_max $$;
revoke all on function private.rate_hit(text,int,int) from public, anon, authenticated;
grant usage on schema private to service_role; grant execute on function private.rate_hit(text,int,int) to service_role;
```
- Expose it through a thin `public.rate_hit` wrapper that is likewise executable **only by service_role**, and call it from `limit()` with `createAdminClient()` when Upstash is absent.
- The key is hashed, so no email or IP is stored in clear text.
- It is atomic under concurrency (one row upsert), with fixed windows.
- Purge old windows with pg_cron, e.g. `delete … where win < now() - interval '1 day'`.
- The cost is one round trip per login. Do not grant it to `anon`, since that would let anyone exhaust or pollute other users' buckets.

### Regressions
None found. DB suite 74/74. The build succeeds and every route is dynamic. Login renders and hydrates under the nonce CSP. Security headers, `private, no-store` on `/api/*`, and the unauthenticated redirect to `/login?next=…` all still work.


> Catatan: setelah putaran 2, dua saran tambahan (spasi beruntun dan batas per akun + fallback database) juga sudah diterapkan dan diuji (`hardening.test.ts`, 76/76).
