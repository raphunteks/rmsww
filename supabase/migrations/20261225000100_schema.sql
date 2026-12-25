-- RMS v1.2 — schema
-- Greenfield migration. All timestamps are stored in UTC (timestamptz); display is WITA.


create schema if not exists private;
revoke all on schema private from public;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.app_role as enum ('superadmin', 'staff');
create type public.attempt_status as enum ('accepted', 'duplicate', 'invalid', 'failed');
create type public.batch_source as enum ('single', 'bulk');

-- ---------------------------------------------------------------------------
-- profiles: one row per auth user. Role is never taken from user metadata.
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete restrict,
  email text not null,
  full_name text not null default '',
  role public.app_role not null default 'staff',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_full_name_len check (char_length(full_name) <= 120),
  constraint profiles_full_name_chars check (full_name !~ '[[:cntrl:]]')
);
create index profiles_role_active_idx on public.profiles (role, is_active);

-- ---------------------------------------------------------------------------
-- referrals: global uniqueness on normalized (user_id, referral).
-- Phone number is TEXT, never part of uniqueness, leading zeros preserved.
-- ---------------------------------------------------------------------------
create table public.referrals (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  phone_number text not null,
  referral_code text not null,
  user_id_normalized text generated always as (upper(btrim(user_id))) stored,
  referral_normalized text generated always as (upper(btrim(referral_code))) stored,
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_by_name text not null default '',
  owner_id uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references public.profiles (id) on delete restrict,
  constraint referrals_user_id_valid check (
    btrim(user_id) <> '' and char_length(btrim(user_id)) <= 128 and user_id !~ '[[:cntrl:]]'
  ),
  constraint referrals_referral_valid check (
    btrim(referral_code) <> '' and char_length(btrim(referral_code)) <= 128 and referral_code !~ '[[:cntrl:]]'
  ),
  -- Trimmed, optional leading +, 6–15 ASCII digits (provisional format).
  constraint referrals_phone_valid check (phone_number ~ '^\+?[0-9]{6,15}$'),
  constraint referrals_deleted_consistent check ((deleted_at is null) = (deleted_by is null)),
  -- Soft-deleted rows stay in the index, so the pair remains reserved.
  constraint referrals_pair_unique unique (user_id_normalized, referral_normalized)
);
create index referrals_owner_created_idx on public.referrals (owner_id, created_at desc, id desc);
create index referrals_created_idx on public.referrals (created_at desc, id desc);
create index referrals_user_id_prefix_idx on public.referrals (user_id_normalized text_pattern_ops);
create index referrals_referral_prefix_idx on public.referrals (referral_normalized text_pattern_ops);
create index referrals_created_by_idx on public.referrals (created_by);
create index referrals_deleted_by_idx on public.referrals (deleted_by) where deleted_by is not null;

-- ---------------------------------------------------------------------------
-- submission_batches: idempotency record for single and bulk submissions.
-- ---------------------------------------------------------------------------
create table public.submission_batches (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.profiles (id) on delete restrict,
  idempotency_key text not null,
  payload_hash text not null,
  source public.batch_source not null,
  status text not null default 'completed' check (status in ('completed')),
  total_rows integer not null default 0,
  accepted_count integer not null default 0,
  duplicate_count integer not null default 0,
  invalid_count integer not null default 0,
  failed_count integer not null default 0,
  results jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint submission_batches_key_len check (char_length(idempotency_key) between 8 and 128),
  constraint submission_batches_key_unique unique (staff_id, idempotency_key)
);
create index submission_batches_staff_created_idx on public.submission_batches (staff_id, created_at desc);

-- ---------------------------------------------------------------------------
-- submission_attempts: per-row history (historical performance).
-- No phone numbers here.
-- ---------------------------------------------------------------------------
create table public.submission_attempts (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.profiles (id) on delete restrict,
  batch_id uuid references public.submission_batches (id) on delete restrict,
  row_number integer not null check (row_number >= 1),
  user_id_normalized text,
  referral_normalized text,
  referral_id uuid references public.referrals (id) on delete restrict,
  status public.attempt_status not null,
  error_code text,
  created_at timestamptz not null default now(),
  constraint submission_attempts_batch_row_unique unique (batch_id, row_number)
);
create index submission_attempts_staff_created_idx on public.submission_attempts (staff_id, created_at desc);
create index submission_attempts_status_created_idx on public.submission_attempts (status, created_at desc);
create index submission_attempts_referral_idx on public.submission_attempts (referral_id) where referral_id is not null;

-- ---------------------------------------------------------------------------
-- audit_logs: append-only for application users.
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles (id) on delete restrict,
  action text not null,
  entity_type text not null,
  entity_id text,
  old_values jsonb,
  new_values jsonb,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_created_idx on public.audit_logs (created_at desc, id desc);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);
create index audit_logs_actor_idx on public.audit_logs (actor_id, created_at desc);

-- ---------------------------------------------------------------------------
-- app_settings
-- ---------------------------------------------------------------------------
create table public.app_settings (
  key text primary key check (key in ('timezone', 'page_size', 'bulk_limit', 'submit_rate_per_minute')),
  value jsonb not null,
  updated_by uuid references public.profiles (id) on delete restrict,
  updated_at timestamptz not null default now()
);
create index app_settings_updated_by_idx on public.app_settings (updated_by);

insert into public.app_settings (key, value) values
  ('timezone', '"Asia/Makassar"'),
  ('page_size', '25'),
  ('bulk_limit', '500'),
  ('submit_rate_per_minute', '30');
