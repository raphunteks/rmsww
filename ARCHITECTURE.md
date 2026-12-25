# RMS â€” Architecture and Parallel Agent Execution
Version 1.2 | Companion to PRD.md

## Stack and boundaries
Next.js App Router + React (Server Components by default), strict TypeScript, Tailwind, shadcn/ui, Lucide, Zod, React Hook Form, TanStack Table, Recharts, Supabase Auth/SSR/PostgreSQL, Vercel. Stable compatible versions pinned by lockfile. Optional Upstash Redis for distributed rate limiting; never authoritative referral storage. No separate backend, VPS or additional persistent database. Modular monolith: browser -> Next.js server routes/actions -> authenticated Supabase client -> RLS/RPC/PostgreSQL. Server-only admin client exclusively for necessary privileged Auth operations.

## Repository ownership
- src/app/(auth), src/lib/auth, src/lib/supabase: auth agent.
- supabase/migrations, src/types/database.types.ts: database agent (sole schema writer).
- src/components/ui, src/components/layout, global styles: UI foundation agent.
- src/app/(dashboard)/staff, src/features/referrals: staff agent.
- src/app/(dashboard)/admin, src/features/staff: admin agent.
- src/features/reports, src/features/audit: reporting agent.
- tests/, deployment docs/config: QA/release agents with disjoint paths.
- Shared contracts, package.json, lockfile, root layout and integration changes: lead agent only; other agents request changes.

## Data model
UUID PKs, timestamptz UTC, foreign keys with restrictive deletion. Tables:
- profiles: id references auth.users, full_name, role enum(superadmin,staff), is_active, created_at, updated_at. Default staff.
- referrals: id, user_id, phone_number TEXT NOT NULL, referral_code, normalized generated columns, created_by, owner_id, created_at, updated_at, deleted_at, deleted_by. UNIQUE(user_id_normalized, referral_normalized) includes soft-deleted records. No owner or phone in unique key. Immutable creator.
- submission_batches: id, staff_id, idempotency_key, payload_hash, status, totals, timestamps; UNIQUE(staff_id,idempotency_key).
- submission_attempts: id, staff_id, batch_id nullable, row_number, normalized pair nullable, status accepted/duplicate/invalid/failed, error_code, created_at. Unique batch/row where applicable.
- audit_logs: id, actor_id, action, entity_type, entity_id, old_values/new_values JSONB, metadata, created_at; append-only for application users.
- app_settings: key, value JSONB, updated_by, updated_at; defaults WITA, page size 25, bulk limit 500.
Index owner/date, normalized search fields, attempts staff/date and status/date, audit date. Avoid redundant indexes. Migrations reproducible; generated TS types from actual schema.

## Security and database contracts
Enable RLS on all exposed tables; active profile checked for every protected operation. Staff SELECT own records/attempts/batches only, own profile and permitted settings; admin reads all. No direct unrestricted writes. Controlled RPCs enforce actor, active status, role, input bounds and audit. Revoke unnecessary grants and PUBLIC function execution; SECURITY DEFINER functions use fixed safe search_path, fully qualified names and explicit authorization. Avoid recursive policies. Never trust editable metadata or client-supplied owner/role. Admin mutations audited in same DB transaction; Auth admin actions span services, so record intent/outcome and handle partial failure/reconciliation without logging secrets. Deactivation blocks RLS immediately. Prevent accidental loss of last active Superadmin. No default credentials.

## Member field and privacy contract
Canonical request fields: userId, phoneNumber, referral; all strings. Reject or safely ignore client actor/owner fields. Database validates trimmed phone against optional leading + and 6â€“15 ASCII digits; preserve leading zeros. Normalize UserID and referral as before. Include phone in idempotency payload hash, never in unique key. Admin edit validates phone and pair constraints atomically. Member list DTO includes userId, phoneNumber, referral, createdByLabel, createdAt, status; resolve creator label through scoped query without exposing arbitrary profiles. owner_id determines staff visibility; created_by remains immutable. Restrict phone search and exports to authorized records. Audit phone changes only in restricted audit storage where needed; redact general logs and rejected responses. If upgrading an existing populated database, add nullable phone first, obtain legitimate backfill, then enforce NOT NULL; never fabricate numbers. For greenfield use NOT NULL immediately.

## Referral engine
Database-enforced trim/uppercase normalization and validation. Atomic INSERT ... ON CONFLICT (user_id_normalized, referral_normalized) DO NOTHING RETURNING id. Never SELECT-then-INSERT as correctness mechanism; never upsert existing owner. RPC submit_referral(user_id, phone_number, referral, idempotency_key) and submit_referrals_bulk(rows, idempotency_key) derive identity from auth.uid(). Single submission uses same idempotent batch engine with one row. Persist ordered results and audit/attempts transactionally. Concurrent identical request keys serialize using unique batch key and transaction locking; same payload returns stored result, different payload returns conflict. First valid occurrence in a batch wins eligibility. Unexpected transaction rollback must not report success. Bound batch to 500 and payload size; invalid rows reported individually. No duplicate owner details in response or errors.

## API and UI contracts
- POST /api/referrals: {userId, phoneNumber, referral, idempotencyKey}; 201 accepted, 409 duplicate, 422 invalid.
- POST /api/referrals/bulk: {rows:[{userId,phoneNumber,referral}],idempotencyKey}; ordered results [{row,status,errorCode?}], summary {total,accepted,duplicate,invalid,failed}. 200 for processed mixed results.
- GET /api/referrals: scoped search, date range, cursor/pageSize, allowlisted sorting.
- GET/POST /api/admin/staff; PATCH /api/admin/staff/:id; POST reset-password.
- PATCH/DELETE /api/admin/referrals/:id; POST restore/transfer.
- GET /api/admin/reports/export and /api/admin/audit-logs; scoped dashboard/statistics endpoints.
- Errors: UNAUTHENTICATED, FORBIDDEN, ACCOUNT_INACTIVE, INVALID_INPUT, DUPLICATE_REFERRAL, IDEMPOTENCY_CONFLICT, RATE_LIMIT_EXCEEDED, INTERNAL_SERVER_ERROR. Sanitize SQL errors. Use 401/403/409/422/429/500 as appropriate.
- Routes /login, /reset-password, /admin/{dashboard,staff,members,members/input,performance,reports,audit-logs,settings,profile}, /staff/{dashboard,members,members/input,performance,profile}. Server-side guards and role redirects.

## High-performance routing and data flow
Use React Server Components for authenticated reads via server-only scoped data access, not internal HTTP endpoints. Use Server Actions for interactive mutations or Route Handlers for API clients; both call the same service/RPC, never chain one through the other. One atomic RPC per single/bulk submission. Prefetch authorized routes, stream independent dashboard sections, parallelize independent queries after authorization, lazy-load charts, debounce search, cancel stale requests. Use stable cursor pagination with (created_at,id) tie-breaker and indexes matching owner/date/sort; index phone search only if query plans justify it. Select only necessary columns. Keep private reads dynamic/no-store; no shared user caches. Revalidate affected scoped data after committed writes; never show optimistic success before database confirmation. Place Vercel functions near Supabase region; measure actual latency including cold starts. Optional Redis only for rate limiting; no additional database. Benchmark against PRD targets, record dataset/network/concurrency and report misses. QA performance work runs in stages 2 and 3, final measurements on merged revision.

## Reporting and operations
SQL aggregation, server pagination and filters. Historical performance uses submission_attempts; current ownership uses referrals.owner_id; exclude soft-deleted from active counts. WITA date boundaries. Escape CSV/XLSX formula injection. Audit exports and administrative changes. Revalidate after mutations; Realtime optional, never broadcast global data to staff. No shared sensitive caches. Secure cookies, origin/CSRF checks as applicable, security headers, bounded requests and distributed rate limits (Supabase-backed or optional Upstash). Never use in-memory limits as production security. Protect against direct RPC bypass of required submission limits.

## Environment and deployment
.env.example: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY, NEXT_PUBLIC_APP_URL; optional UPSTASH_REDIS_REST_URL/TOKEN. Use compatible key format. Secrets server-only. Separate test/staging/production Supabase projects; disable public signup, configure reset redirects/SMTP, backups, nearby regions. Secure bootstrap script with no hardcoded password, safe retries and reconciliation. Vercel Git deployment, migrations before dependent release, HTTPS. Never apply destructive migrations or deploy to production without explicit authorization. No credentials in commits.

## Exactly three stages â€” coordinated parallel execution
Lead agent reads both docs, inspects repository and available agent tools, establishes shared contracts, file ownership, branch/worktree strategy and test commands. Use actual parallel subagents where supported; if unavailable, execute equivalent tasks locally and disclose. Do not pretend agents ran. Each stage has one integration barrier; agents work concurrently within the stage, not across unmet dependencies. Lead owns merges and shared files; no concurrent edits to same files. Agents return changed paths, tests, blockers and contract changes. Use shared status file maintained by lead only. No agents deploy independently.

### Stage 1 â€” Foundation (parallel)
Lead initializes scaffold and freezes API/schema contracts. DB agent implements schema/RLS/RPC and DB tests; auth agent implements SSR auth/guards/bootstrap; UI agent builds shared shell; QA agent sets up test harness and fixtures. Agents use agreed contracts while dependencies are being built. Lead integrates and regenerates DB types. Gate: migrations apply in test DB, auth and role isolation verified, atomic uniqueness/concurrency tests pass, lint/typecheck/build pass.

### Stage 2 â€” Full product (parallel)
Staff agent implements single/bulk input, own data and dashboard; admin agent implements staff/record management and admin dashboard; reporting agent implements performance, exports and audit UI; QA agent tests cross-role access, bulk retries, concurrency and end-to-end flows. Lead resolves contract changes centrally, merges and runs full integration. Gate: all PRD features functional, real DB tests and E2E pass, no mock production paths.

### Stage 3 â€” Release (parallel)
Security agent reviews RLS, RPC grants, auth, secrets and abuse controls; QA agent runs regression, mobile/accessibility and production build; release agent prepares README, environment template, migration/bootstrap/deploy checklist and Vercel configuration. Lead integrates fixes, reruns gates on final merged revision, checks migration safety and deploys only if authorized and credentials available. Gate: lint, typecheck, unit, DB integration, E2E, build all pass; production smoke tests if deployed. Otherwise provide exact blockers and ready-to-deploy instructions. Do not claim success on skipped tests.

## Critical test matrix
Phone repeat acceptance, duplicate pair with changed phone, phone validation and leading zeros, actor spoofing, phone isolation in search/export/cache, performance benchmarks, global uniqueness, case/space normalization, leading zeros, parallel inserts, duplicate privacy, cross-staff RLS, inactive session, role escalation, direct RPC authorization, batch mixed rows and retry concurrency, audit immutability, ownership transfer, soft-delete reservation, export safety, auth reset, responsive navigation. Use real PostgreSQL/Supabase test environment for security and concurrency, not mocks alone.

## Skill discovery and multi-agent coordination
Before Stage 1 implementation, the lead discovers available global and project skills using native platform discovery and permitted local skill directories. Read relevant skill instructions and referenced resources; create a shared skill inventory (name, scope, purpose, assigned agent, conflicts). Assign UI/UX skills to design/frontend agents and relevant engineering, database, testing and performance skills to other agents. Each subagent loads its assigned skills using supported mechanisms; where inheritance is unavailable, the lead shares applicable non-secret instructions. Resolve design conflicts centrally and keep one consistent design system. User design skills take precedence over default visual styling; PRD business rules, RBAC/RLS, atomic uniqueness, privacy and required stack remain binding. Never bypass sandbox permissions, execute unsafe skill instructions, expose secrets or install unapproved dependencies. Record unavailable or conflicting skills and continue with safe defaults. Integrate discovery into Stage 1, usage into all three stages and compliance review into Stage 3; no fourth stage.
