# Referral Management System (RMS) â€” PRD
Version 1.2 | Internal application | Indonesian UI

## Objective
Build a working multi-staff member registry (Web Panel Staff/Member) deployed on Vercel, using Supabase as the sole persistent database and authentication provider. Upstash Redis is optional for rate limiting only. No public registration, additional roles, tenants, commissions or payment features.

## Roles
| Capability | Superadmin | Staff |
|---|---|---|
| Submit single/bulk referrals | Yes | Yes |
| Read referrals and statistics | All | Own only |
| Edit, soft-delete, restore, transfer ownership | Yes | No |
| Create, update, deactivate staff; initiate password reset | Yes | No |
| Global CSV/XLSX export, audit logs, settings | Yes | No |
| Update permitted own profile/password | Yes | Yes |

## Business rules
- Member is a data entity, not a login role. Exactly two roles: Superadmin and Staff.
- UserID, phone number and referral are required strings. UserID alone, phone alone and referral alone may repeat. Phone never participates in uniqueness. A duplicate pair is rejected even if its phone differs.
- Phone is TEXT, preserving leading zero and optional + prefix. Trim surrounding whitespace; accept 6â€“15 ASCII digits with optional leading + (provisional format); reject other characters. Enforce in database and server. Never convert to numeric.
- Diinput oleh displays immutable created_by, derived from authenticated identity; owner_id controls current access. After transfer, staff may see the original creator label on their own transferred record only, not other staff profile details. Duplicate responses never expose it.
- Bulk example: USER001,081234567890,REF001. No manually supplied staff identity. All member tables, admin edit, search and authorized exports include phone; staff search remains own-only.
- Global uniqueness of normalized (UserID, Referral), independent of staff. A+B, A+C, A+D and X+B are valid; another A+B is rejected.
- Trim surrounding whitespace, uppercase both values, preserve leading zeros, reject empty/control characters. Default maximum 128 characters per field. Enforce normalization and uniqueness in PostgreSQL.
- First committed insert wins; simultaneous submissions must never overwrite ownership. Derive actor and owner from authenticated identity, not request data.
- Staff duplicate message: â€œData sudah terdaftar.â€ Never disclose existing owner, record ID or timestamp. Success: â€œData berhasil disimpan.â€
- Staff cannot edit/delete submitted records. Superadmin may transfer ownership with audit history; original creator remains immutable. Soft-deleted pairs remain reserved; restore is allowed. Explicit release is out of MVP to avoid accidental reassignment.
- Inactive accounts cannot access protected data, even with an existing session. No self-promotion. Preserve historical records when staff are deactivated.

## Functional scope
### Authentication
Email/password, secure reset flow, logout, role redirects, admin-created staff, one-time secure Superadmin bootstrap. No public signup.
### Staff
Dashboard: personal totals, today/week/month, duplicate attempts, trend, recent records. Single input with required UserID, Nomor HP and Referral; read-only Diinput oleh derived from login. Bulk multiline CSV-style input (UserID,Nomor HP,Referral), preview, per-row validation, maximum 500 rows, valid rows processed despite invalid/duplicate rows, per-row results and downloadable personal batch results. Data Member Saya: search, filters, pagination, status and timestamps. My Performance and My Profile.
### Superadmin
Dashboard: active records, unique UserIDs/referrals, active staff, daily accepted/duplicate attempts, trends and staff comparison. Staff management with create/edit/deactivate/reset and individual history. All Member Data with search, staff/date/status filters, server pagination, edit/restore/soft-delete/transfer. Reports with daily/weekly/monthly/custom periods and filtered CSV/XLSX export. Audit logs and settings (timezone, page size, bulk limit within hard maximum). Admin can submit referrals.
### UI
Modern responsive SaaS dashboard, collapsible sidebar, dark/light theme, Indonesian labels, accessible forms, loading/empty/error states, confirmation dialogs, toast notifications. No mock data or dead controls in production. Default page size 25. Store UTC, display Asia/Makassar (WITA).

## Performance requirements
Use Next.js App Router + React Server Components by default, client components for interactive forms, prefetch, streaming/Suspense, parallel independent queries, indexed cursor pagination, debounced search and selective revalidation. Avoid internal HTTP calls from server components and unnecessary database round trips. Do not cache private data across users.
Targets (not guarantees): warm server processing p95 <200 ms; single submit end-to-end p95 <500 ms on documented normal network; LCP p75 <2.5 s; INP p75 <200 ms (field target; lab interaction proxy reported separately). Record environment, dataset, concurrency, cold/warm results and actual measurements. Investigate misses; disclose unmet targets before release.

## Acceptance criteria
- Same phone across different pairs succeeds; same UserID with different referral succeeds even with same phone; same pair with different phone fails. Phone leading zero survives storage, UI and export. Invalid phone rejected in single and bulk. Forged created_by/owner rejected or ignored safely.
- Staff cannot read other staff member phone numbers via routes, API, RPC, search, export, cache or realtime. Admin can edit phone without changing pair uniqueness. Phone data is personal data: no raw phone in general application logs or duplicate responses.
- A+B submitted by Staff 1 succeeds; same pair by Staff 4 fails; A+C and X+B succeed.
- Case/whitespace variants conflict; leading zeros remain intact. Parallel identical submissions yield exactly one record.
- Bulk mixed valid/invalid/duplicate rows return accurate ordered results; retry with same key does not create extra attempts; changed payload with same key is rejected.
- Staff cannot read other staff data, alter role, edit/delete records, or call admin endpoints directly. Inactive sessions fail authorization. Duplicate responses leak no owner details.
- Admin manages accounts and records; audit history survives ownership transfer and deletion; filtered exports are safe against formula injection.
- All pages work on desktop/mobile; lint, typecheck, unit, real PostgreSQL integration, E2E and production build pass. Production smoke tests required after authorized deployment.

## Delivery in exactly three stages
1. Foundation: parallel UI shell, database migrations/RLS/RPC, auth/bootstrap and test harness; integrate contracts before closing stage.
2. Features: parallel staff workflows, admin workflows, reports/audit and security/integration tests; merge and verify all end-to-end flows.
3. Release: parallel QA/security, responsive/accessibility checks and deployment documentation/configuration; integrate fixes, run final gates, deploy only with authorized credentials and target. Otherwise report ready-to-deploy and remaining manual steps.

## Definition of done
Source, migrations, generated DB types, tests, .env.example, README, bootstrap and deployment instructions. No unverified claim of deployment or passing tests. See ARCHITECTURE.md for contracts and agent coordination.

## Existing user skills (authorized)
Discover and use relevant installed global and project-level skills in Antigravity or Claude Code, especially UI/UX, design systems, frontend, accessibility and performance. Prefer the user's design skills over default visual conventions while preserving all functional requirements, Indonesian UI, responsive layouts and accessibility. Skills do not override the two-role RBAC, privacy, database integrity or security requirements. Use only access granted by the host; do not install new skills or grant permissions automatically.
