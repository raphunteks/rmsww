-- RMS v1.2 — functions, triggers, RLS and grants.
-- Conventions:
--   * SECURITY DEFINER functions use `set search_path = ''` and fully qualified names.
--   * Errors are raised with SQLSTATE P0001 and a stable code as MESSAGE
--     (UNAUTHENTICATED, FORBIDDEN, ACCOUNT_INACTIVE, INVALID_INPUT, DUPLICATE_REFERRAL,
--      IDEMPOTENCY_CONFLICT, RATE_LIMIT_EXCEEDED, NOT_FOUND, LAST_SUPERADMIN, ...).
--     DETAIL may carry a field-level code. No owner, record id or phone ever appears in errors.

alter default privileges in schema public revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
alter default privileges in schema private revoke execute on functions from public;

-- ---------------------------------------------------------------------------
-- Generic helpers
-- ---------------------------------------------------------------------------
create or replace function private.raise_app_error(p_code text, p_detail text default null)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_detail is null then
    raise exception using errcode = 'P0001', message = p_code;
  else
    raise exception using errcode = 'P0001', message = p_code, detail = p_detail;
  end if;
end;
$$;

-- Active role of the caller, or null when unauthenticated / inactive / missing.
create or replace function private.active_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = auth.uid() and p.is_active
$$;

create or replace function private.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_active)
$$;

create or replace function private.is_superadmin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.is_active and p.role = 'superadmin'
  )
$$;

-- Returns the caller's profile or raises UNAUTHENTICATED / ACCOUNT_INACTIVE.
create or replace function private.require_active_profile()
returns public.profiles
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
begin
  if v_uid is null then
    perform private.raise_app_error('UNAUTHENTICATED');
  end if;
  select * into v_profile from public.profiles where id = v_uid;
  if not found then
    perform private.raise_app_error('FORBIDDEN');
  end if;
  if not v_profile.is_active then
    perform private.raise_app_error('ACCOUNT_INACTIVE');
  end if;
  return v_profile;
end;
$$;

create or replace function private.require_superadmin()
returns public.profiles
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
begin
  v_profile := private.require_active_profile();
  if v_profile.role <> 'superadmin' then
    perform private.raise_app_error('FORBIDDEN');
  end if;
  return v_profile;
end;
$$;

create or replace function private.setting_int(p_key text, p_default integer)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select case when jsonb_typeof(s.value) = 'number' then (s.value #>> '{}')::integer end
       from public.app_settings s where s.key = p_key),
    p_default)
$$;

create or replace function private.app_tz()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select s.value #>> '{}' from public.app_settings s where s.key = 'timezone'),
    'Asia/Makassar')
$$;

-- Field validation shared by submission and admin edit. Returns an error code or null.
create or replace function private.text_field_error(p_prefix text, p_value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_value is null or btrim(p_value) = '' then p_prefix || '_REQUIRED'
    when p_value ~ '[[:cntrl:]]' then p_prefix || '_INVALID'
    when char_length(btrim(p_value)) > 128 then p_prefix || '_TOO_LONG'
    else null
  end
$$;

create or replace function private.phone_error(p_value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_value is null or btrim(p_value) = '' then 'PHONE_REQUIRED'
    when btrim(p_value) !~ '^\+?[0-9]{6,15}$' then 'PHONE_INVALID'
    else null
  end
$$;

create or replace function private.write_audit(
  p_actor uuid, p_action text, p_entity_type text, p_entity_id text,
  p_old jsonb default null, p_new jsonb default null, p_metadata jsonb default '{}'::jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, old_values, new_values, metadata)
  values (p_actor, p_action, p_entity_type, p_entity_id, p_old, p_new, coalesce(p_metadata, '{}'::jsonb));
$$;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  -- Only the display name is read from metadata; role always defaults to staff.
  v_name := left(regexp_replace(coalesce(new.raw_user_meta_data ->> 'full_name', ''), '[[:cntrl:]]', '', 'g'), 120);
  insert into public.profiles (id, email, full_name)
  values (new.id, coalesce(new.email, ''), btrim(v_name))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_auth_user();

create or replace function private.sync_auth_user_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is distinct from old.email then
    update public.profiles set email = coalesce(new.email, '') where id = new.id;
  end if;
  return new;
end;
$$;

create trigger on_auth_user_email_updated
  after update of email on auth.users
  for each row execute function private.sync_auth_user_email();

create or replace function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_touch before update on public.profiles
  for each row execute function private.touch_updated_at();
create trigger referrals_touch before update on public.referrals
  for each row execute function private.touch_updated_at();

create or replace function private.guard_referral_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id <> old.id
     or new.created_by <> old.created_by
     or new.created_by_name <> old.created_by_name
     or new.created_at <> old.created_at then
    raise exception using errcode = 'P0001', message = 'IMMUTABLE_FIELD';
  end if;
  return new;
end;
$$;

create trigger referrals_guard_immutable before update on public.referrals
  for each row execute function private.guard_referral_immutable();

create or replace function private.guard_profile_id()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id <> old.id or new.created_at <> old.created_at then
    raise exception using errcode = 'P0001', message = 'IMMUTABLE_FIELD';
  end if;
  return new;
end;
$$;

create trigger profiles_guard_id before update on public.profiles
  for each row execute function private.guard_profile_id();

create or replace function private.block_audit_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception using errcode = 'P0001', message = 'AUDIT_LOG_IMMUTABLE';
end;
$$;

create trigger audit_logs_append_only before update or delete on public.audit_logs
  for each row execute function private.block_audit_mutation();
create trigger audit_logs_no_truncate before truncate on public.audit_logs
  for each statement execute function private.block_audit_mutation();

-- ---------------------------------------------------------------------------
-- Session / access
-- ---------------------------------------------------------------------------
create or replace function public.get_my_access()
returns table (id uuid, email text, full_name text, role public.app_role, is_active boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.email, p.full_name, p.role, p.is_active
  from public.profiles p
  where p.id = auth.uid()
$$;

-- ---------------------------------------------------------------------------
-- Referral engine
-- ---------------------------------------------------------------------------
create or replace function private.process_submission(
  p_rows jsonb, p_idempotency_key text, p_source public.batch_source)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_count integer;
  v_limit integer;
  v_rate integer;
  v_recent integer;
  v_hash text;
  v_batch_id uuid;
  v_existing public.submission_batches;
  v_row jsonb;
  v_idx bigint;
  v_user text;
  v_phone text;
  v_ref text;
  v_err text;
  v_status public.attempt_status;
  v_referral_id uuid;
  v_results jsonb := '[]'::jsonb;
  v_accepted integer := 0;
  v_duplicate integer := 0;
  v_invalid integer := 0;
  v_label text;
begin
  v_profile := private.require_active_profile();

  if p_idempotency_key is null
     or char_length(p_idempotency_key) not between 8 and 128
     or p_idempotency_key !~ '^[A-Za-z0-9_-]+$' then
    perform private.raise_app_error('INVALID_INPUT', 'IDEMPOTENCY_KEY_INVALID');
  end if;

  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    perform private.raise_app_error('INVALID_INPUT', 'ROWS_INVALID');
  end if;

  v_count := jsonb_array_length(p_rows);
  v_limit := least(greatest(private.setting_int('bulk_limit', 500), 1), 500);

  if v_count = 0 then
    perform private.raise_app_error('INVALID_INPUT', 'ROWS_EMPTY');
  end if;
  if p_source = 'single' and v_count <> 1 then
    perform private.raise_app_error('INVALID_INPUT', 'ROWS_INVALID');
  end if;
  if v_count > v_limit then
    perform private.raise_app_error('INVALID_INPUT', 'BATCH_TOO_LARGE');
  end if;
  if octet_length(p_rows::text) > 512 * 1024 then
    perform private.raise_app_error('INVALID_INPUT', 'PAYLOAD_TOO_LARGE');
  end if;

  -- Phone is part of the payload hash (never of the unique key).
  v_hash := encode(sha256(convert_to(p_source::text || ':' || p_rows::text, 'UTF8')), 'hex');

  -- Concurrent requests with the same key serialize on the unique index:
  -- the second waits for the first to commit, then sees the conflict.
  insert into public.submission_batches (staff_id, idempotency_key, payload_hash, source, total_rows)
  values (v_profile.id, p_idempotency_key, v_hash, p_source, v_count)
  on conflict (staff_id, idempotency_key) do nothing
  returning id into v_batch_id;

  if v_batch_id is null then
    select * into v_existing
    from public.submission_batches
    where staff_id = v_profile.id and idempotency_key = p_idempotency_key;

    if v_existing.payload_hash <> v_hash then
      perform private.raise_app_error('IDEMPOTENCY_CONFLICT');
    end if;

    return jsonb_build_object(
      'batchId', v_existing.id,
      'replayed', true,
      'results', v_existing.results,
      'summary', jsonb_build_object(
        'total', v_existing.total_rows,
        'accepted', v_existing.accepted_count,
        'duplicate', v_existing.duplicate_count,
        'invalid', v_existing.invalid_count,
        'failed', v_existing.failed_count));
  end if;

  -- Database-backed rate limit (cannot be bypassed by calling the RPC directly).
  v_rate := least(greatest(private.setting_int('submit_rate_per_minute', 30), 1), 600);
  select count(*) into v_recent
  from public.submission_batches
  where staff_id = v_profile.id
    and created_at > now() - interval '1 minute'
    and id <> v_batch_id;
  if v_recent >= v_rate then
    perform private.raise_app_error('RATE_LIMIT_EXCEEDED');
  end if;

  v_label := coalesce(nullif(v_profile.full_name, ''), split_part(v_profile.email, '@', 1), 'Staff');

  for v_row, v_idx in
    select e.value, e.ordinality from jsonb_array_elements(p_rows) with ordinality as e(value, ordinality)
  loop
    v_err := null;
    v_referral_id := null;
    v_user := null; v_phone := null; v_ref := null;

    if jsonb_typeof(v_row) <> 'object' then
      v_err := 'ROW_INVALID';
    else
      if jsonb_typeof(v_row -> 'userId') = 'string' then v_user := v_row ->> 'userId'; end if;
      if jsonb_typeof(v_row -> 'phoneNumber') = 'string' then v_phone := v_row ->> 'phoneNumber'; end if;
      if jsonb_typeof(v_row -> 'referral') = 'string' then v_ref := v_row ->> 'referral'; end if;
      v_err := coalesce(
        private.text_field_error('USER_ID', v_user),
        private.phone_error(v_phone),
        private.text_field_error('REFERRAL', v_ref));
    end if;

    if v_err is not null then
      v_status := 'invalid';
      v_invalid := v_invalid + 1;
    else
      insert into public.referrals (user_id, phone_number, referral_code, created_by, created_by_name, owner_id)
      values (btrim(v_user), btrim(v_phone), btrim(v_ref), v_profile.id, v_label, v_profile.id)
      on conflict (user_id_normalized, referral_normalized) do nothing
      returning id into v_referral_id;

      if v_referral_id is null then
        v_status := 'duplicate';
        v_err := 'DUPLICATE_REFERRAL';
        v_duplicate := v_duplicate + 1;
      else
        v_status := 'accepted';
        v_accepted := v_accepted + 1;
      end if;
    end if;

    insert into public.submission_attempts
      (staff_id, batch_id, row_number, user_id_normalized, referral_normalized, referral_id, status, error_code)
    values (
      v_profile.id, v_batch_id, v_idx,
      case when v_status <> 'invalid' then upper(btrim(v_user)) end,
      case when v_status <> 'invalid' then upper(btrim(v_ref)) end,
      v_referral_id, v_status, v_err);

    v_results := v_results || jsonb_build_array(
      jsonb_strip_nulls(jsonb_build_object('row', v_idx, 'status', v_status, 'errorCode', v_err)));
  end loop;

  update public.submission_batches
  set accepted_count = v_accepted,
      duplicate_count = v_duplicate,
      invalid_count = v_invalid,
      failed_count = 0,
      results = v_results,
      completed_at = now()
  where id = v_batch_id;

  perform private.write_audit(
    v_profile.id, 'referral.batch_submitted', 'submission_batch', v_batch_id::text, null, null,
    jsonb_build_object('source', p_source, 'total', v_count, 'accepted', v_accepted,
                       'duplicate', v_duplicate, 'invalid', v_invalid));

  return jsonb_build_object(
    'batchId', v_batch_id,
    'replayed', false,
    'results', v_results,
    'summary', jsonb_build_object(
      'total', v_count, 'accepted', v_accepted, 'duplicate', v_duplicate,
      'invalid', v_invalid, 'failed', 0));
end;
$$;

create or replace function public.submit_referrals_bulk(p_rows jsonb, p_idempotency_key text)
returns jsonb
language sql
volatile
security definer
set search_path = ''
as $$
  select private.process_submission(p_rows, p_idempotency_key, 'bulk'::public.batch_source)
$$;

create or replace function public.submit_referral(
  p_user_id text, p_phone_number text, p_referral text, p_idempotency_key text)
returns jsonb
language sql
volatile
security definer
set search_path = ''
as $$
  select private.process_submission(
    jsonb_build_array(jsonb_build_object(
      'userId', p_user_id, 'phoneNumber', p_phone_number, 'referral', p_referral)),
    p_idempotency_key,
    'single'::public.batch_source)
$$;

-- ---------------------------------------------------------------------------
-- Superadmin: referral management (audited in the same transaction)
-- ---------------------------------------------------------------------------
create or replace function private.referral_snapshot(r public.referrals)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'userId', r.user_id, 'phoneNumber', r.phone_number, 'referral', r.referral_code,
    'ownerId', r.owner_id, 'deletedAt', r.deleted_at)
$$;

create or replace function public.admin_update_referral(
  p_id uuid, p_user_id text, p_phone_number text, p_referral text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_actor public.profiles;
  v_old public.referrals;
  v_new public.referrals;
  v_err text;
begin
  v_actor := private.require_superadmin();
  v_err := coalesce(
    private.text_field_error('USER_ID', p_user_id),
    private.phone_error(p_phone_number),
    private.text_field_error('REFERRAL', p_referral));
  if v_err is not null then
    perform private.raise_app_error('INVALID_INPUT', v_err);
  end if;

  select * into v_old from public.referrals where id = p_id for update;
  if not found then
    perform private.raise_app_error('NOT_FOUND');
  end if;

  begin
    update public.referrals
    set user_id = btrim(p_user_id),
        phone_number = btrim(p_phone_number),
        referral_code = btrim(p_referral)
    where id = p_id
    returning * into v_new;
  exception when unique_violation then
    perform private.raise_app_error('DUPLICATE_REFERRAL');
  end;

  perform private.write_audit(v_actor.id, 'referral.updated', 'referral', p_id::text,
    private.referral_snapshot(v_old), private.referral_snapshot(v_new));
end;
$$;

create or replace function public.admin_soft_delete_referral(p_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_actor public.profiles;
  v_old public.referrals;
  v_new public.referrals;
begin
  v_actor := private.require_superadmin();
  select * into v_old from public.referrals where id = p_id for update;
  if not found then
    perform private.raise_app_error('NOT_FOUND');
  end if;
  if v_old.deleted_at is not null then
    perform private.raise_app_error('INVALID_STATE', 'ALREADY_DELETED');
  end if;
  update public.referrals set deleted_at = now(), deleted_by = v_actor.id
  where id = p_id returning * into v_new;
  perform private.write_audit(v_actor.id, 'referral.soft_deleted', 'referral', p_id::text,
    private.referral_snapshot(v_old), private.referral_snapshot(v_new));
end;
$$;

create or replace function public.admin_restore_referral(p_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_actor public.profiles;
  v_old public.referrals;
  v_new public.referrals;
begin
  v_actor := private.require_superadmin();
  select * into v_old from public.referrals where id = p_id for update;
  if not found then
    perform private.raise_app_error('NOT_FOUND');
  end if;
  if v_old.deleted_at is null then
    perform private.raise_app_error('INVALID_STATE', 'NOT_DELETED');
  end if;
  update public.referrals set deleted_at = null, deleted_by = null
  where id = p_id returning * into v_new;
  perform private.write_audit(v_actor.id, 'referral.restored', 'referral', p_id::text,
    private.referral_snapshot(v_old), private.referral_snapshot(v_new));
end;
$$;

create or replace function public.admin_transfer_referral(p_id uuid, p_new_owner uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_actor public.profiles;
  v_old public.referrals;
  v_new public.referrals;
begin
  v_actor := private.require_superadmin();
  if not exists (select 1 from public.profiles where id = p_new_owner and is_active) then
    perform private.raise_app_error('INVALID_INPUT', 'OWNER_INVALID');
  end if;
  select * into v_old from public.referrals where id = p_id for update;
  if not found then
    perform private.raise_app_error('NOT_FOUND');
  end if;
  if v_old.owner_id = p_new_owner then
    perform private.raise_app_error('INVALID_INPUT', 'OWNER_UNCHANGED');
  end if;
  update public.referrals set owner_id = p_new_owner
  where id = p_id returning * into v_new;
  perform private.write_audit(v_actor.id, 'referral.transferred', 'referral', p_id::text,
    jsonb_build_object('ownerId', v_old.owner_id), jsonb_build_object('ownerId', v_new.owner_id),
    jsonb_build_object('createdBy', v_old.created_by));
end;
$$;

-- ---------------------------------------------------------------------------
-- Profiles & staff
-- ---------------------------------------------------------------------------
create or replace function public.update_own_profile(p_full_name text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_actor public.profiles;
  v_name text := btrim(coalesce(p_full_name, ''));
begin
  v_actor := private.require_active_profile();
  if v_name = '' or char_length(v_name) > 120 or v_name ~ '[[:cntrl:]]' then
    perform private.raise_app_error('INVALID_INPUT', 'FULL_NAME_INVALID');
  end if;
  update public.profiles set full_name = v_name where id = v_actor.id;
  perform private.write_audit(v_actor.id, 'profile.self_updated', 'profile', v_actor.id::text,
    jsonb_build_object('fullName', v_actor.full_name), jsonb_build_object('fullName', v_name));
end;
$$;

create or replace function public.admin_update_profile(
  p_id uuid, p_full_name text, p_role public.app_role, p_is_active boolean)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_actor public.profiles;
  v_old public.profiles;
  v_name text := btrim(coalesce(p_full_name, ''));
  v_remaining integer;
begin
  v_actor := private.require_superadmin();
  if v_name = '' or char_length(v_name) > 120 or v_name ~ '[[:cntrl:]]' then
    perform private.raise_app_error('INVALID_INPUT', 'FULL_NAME_INVALID');
  end if;
  if p_role is null or p_is_active is null then
    perform private.raise_app_error('INVALID_INPUT');
  end if;

  -- Serialize superadmin changes to protect the last active superadmin.
  perform 1 from public.profiles where role = 'superadmin' for update;

  select * into v_old from public.profiles where id = p_id for update;
  if not found then
    perform private.raise_app_error('NOT_FOUND');
  end if;

  if p_id = v_actor.id and (p_role <> v_old.role or not p_is_active) then
    perform private.raise_app_error('FORBIDDEN', 'SELF_ROLE_OR_STATUS_CHANGE');
  end if;

  if v_old.role = 'superadmin' and v_old.is_active and (p_role <> 'superadmin' or not p_is_active) then
    select count(*) into v_remaining from public.profiles
    where role = 'superadmin' and is_active and id <> p_id;
    if v_remaining = 0 then
      perform private.raise_app_error('LAST_SUPERADMIN');
    end if;
  end if;

  update public.profiles
  set full_name = v_name, role = p_role, is_active = p_is_active
  where id = p_id;

  perform private.write_audit(v_actor.id,
    case when v_old.is_active and not p_is_active then 'staff.deactivated'
         when not v_old.is_active and p_is_active then 'staff.reactivated'
         else 'staff.updated' end,
    'profile', p_id::text,
    jsonb_build_object('fullName', v_old.full_name, 'role', v_old.role, 'isActive', v_old.is_active),
    jsonb_build_object('fullName', v_name, 'role', p_role, 'isActive', p_is_active));
end;
$$;

-- Records intent/outcome of Auth admin operations that span services (no secrets).
create or replace function public.admin_log_event(
  p_action text, p_entity_type text, p_entity_id text, p_metadata jsonb default '{}'::jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_actor public.profiles;
begin
  v_actor := private.require_superadmin();
  if p_action not in (
      'staff.create_requested', 'staff.created', 'staff.create_failed',
      'staff.password_reset_requested', 'staff.password_reset_sent', 'staff.password_reset_failed',
      'staff.auth_ban_synced', 'staff.auth_ban_failed',
      'export.referrals', 'export.report') then
    perform private.raise_app_error('INVALID_INPUT', 'ACTION_NOT_ALLOWED');
  end if;
  if p_entity_type not in ('profile', 'referral', 'report') then
    perform private.raise_app_error('INVALID_INPUT', 'ENTITY_NOT_ALLOWED');
  end if;
  if p_metadata is not null and octet_length(p_metadata::text) > 8192 then
    perform private.raise_app_error('INVALID_INPUT', 'METADATA_TOO_LARGE');
  end if;
  perform private.write_audit(v_actor.id, p_action, p_entity_type, p_entity_id, null, null, p_metadata);
end;
$$;

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------
create or replace function public.admin_update_setting(p_key text, p_value jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_actor public.profiles;
  v_old jsonb;
  v_int integer;
begin
  v_actor := private.require_superadmin();

  if p_key = 'timezone' then
    if jsonb_typeof(p_value) <> 'string'
       or not exists (select 1 from pg_catalog.pg_timezone_names where name = p_value #>> '{}') then
      perform private.raise_app_error('INVALID_INPUT', 'TIMEZONE_INVALID');
    end if;
  elsif p_key in ('page_size', 'bulk_limit', 'submit_rate_per_minute') then
    if jsonb_typeof(p_value) <> 'number' or (p_value #>> '{}') !~ '^[0-9]+$' then
      perform private.raise_app_error('INVALID_INPUT', 'NUMBER_INVALID');
    end if;
    v_int := (p_value #>> '{}')::integer;
    if (p_key = 'page_size' and v_int not in (10, 25, 50, 100))
       or (p_key = 'bulk_limit' and (v_int < 1 or v_int > 500))
       or (p_key = 'submit_rate_per_minute' and (v_int < 1 or v_int > 600)) then
      perform private.raise_app_error('INVALID_INPUT', 'NUMBER_OUT_OF_RANGE');
    end if;
  else
    perform private.raise_app_error('INVALID_INPUT', 'SETTING_UNKNOWN');
  end if;

  select value into v_old from public.app_settings where key = p_key for update;
  insert into public.app_settings (key, value, updated_by, updated_at)
  values (p_key, p_value, v_actor.id, now())
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();

  perform private.write_audit(v_actor.id, 'settings.updated', 'app_setting', p_key,
    jsonb_build_object('value', v_old), jsonb_build_object('value', p_value));
end;
$$;

-- ---------------------------------------------------------------------------
-- Bootstrap (service_role only)
-- ---------------------------------------------------------------------------
create or replace function public.bootstrap_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'hasActiveSuperadmin',
    exists (select 1 from public.profiles where role = 'superadmin' and is_active))
$$;

create or replace function public.bootstrap_superadmin(p_user_id uuid, p_full_name text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_full_name, ''));
begin
  perform pg_catalog.pg_advisory_xact_lock(hashtext('rms.bootstrap_superadmin'));

  if exists (select 1 from public.profiles where role = 'superadmin' and is_active) then
    if exists (select 1 from public.profiles where id = p_user_id and role = 'superadmin' and is_active) then
      return 'ALREADY_SUPERADMIN';
    end if;
    perform private.raise_app_error('ALREADY_BOOTSTRAPPED');
  end if;

  if v_name = '' or char_length(v_name) > 120 or v_name ~ '[[:cntrl:]]' then
    perform private.raise_app_error('INVALID_INPUT', 'FULL_NAME_INVALID');
  end if;

  update public.profiles
  set role = 'superadmin', is_active = true, full_name = v_name
  where id = p_user_id;
  if not found then
    perform private.raise_app_error('NOT_FOUND', 'PROFILE_MISSING');
  end if;

  perform private.write_audit(null, 'superadmin.bootstrapped', 'profile', p_user_id::text,
    null, jsonb_build_object('role', 'superadmin'), jsonb_build_object('source', 'bootstrap_script'));
  return 'BOOTSTRAPPED';
end;
$$;

-- ---------------------------------------------------------------------------
-- Read models (SECURITY INVOKER: RLS scopes every row)
-- ---------------------------------------------------------------------------
create or replace function private.escape_like(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select replace(replace(replace(p, '\', '\\'), '%', '\%'), '_', '\_')
$$;

create or replace function public.list_referrals(
  p_search text default null,
  p_status text default 'active',
  p_owner uuid default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_cursor_created_at timestamptz default null,
  p_cursor_id uuid default null,
  p_limit integer default 26)
returns table (
  id uuid, user_id text, phone_number text, referral_code text,
  created_by_name text, owner_id uuid, owner_name text,
  created_at timestamptz, updated_at timestamptz, deleted_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (
    select nullif(private.escape_like(upper(btrim(coalesce(p_search, '')))), '') as term
  )
  select r.id, r.user_id, r.phone_number, r.referral_code, r.created_by_name,
         r.owner_id, o.full_name, r.created_at, r.updated_at, r.deleted_at
  from public.referrals r
  cross join q
  left join public.profiles o on o.id = r.owner_id
  where (p_owner is null or r.owner_id = p_owner)
    and (case coalesce(p_status, 'active')
           when 'active' then r.deleted_at is null
           when 'deleted' then r.deleted_at is not null
           else true end)
    and (p_from is null or r.created_at >= p_from)
    and (p_to is null or r.created_at < p_to)
    and (q.term is null
         or r.user_id_normalized like q.term || '%'
         or r.referral_normalized like q.term || '%'
         or r.phone_number like q.term || '%')
    and (p_cursor_created_at is null
         or (r.created_at, r.id) < (p_cursor_created_at, p_cursor_id))
  order by r.created_at desc, r.id desc
  limit least(greatest(coalesce(p_limit, 26), 1), 1001)
$$;

create or replace function public.get_dashboard_stats(p_staff uuid default null)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_tz text := private.app_tz();
  v_now_local timestamp := now() at time zone v_tz;
  v_today timestamptz := date_trunc('day', v_now_local) at time zone v_tz;
  v_week timestamptz := date_trunc('week', v_now_local) at time zone v_tz;
  v_month timestamptz := date_trunc('month', v_now_local) at time zone v_tz;
  v_ref jsonb;
  v_att jsonb;
  v_staff integer;
begin
  select jsonb_build_object(
    'activeRecords', count(*) filter (where r.deleted_at is null),
    'deletedRecords', count(*) filter (where r.deleted_at is not null),
    'uniqueUserIds', count(distinct r.user_id_normalized) filter (where r.deleted_at is null),
    'uniqueReferrals', count(distinct r.referral_normalized) filter (where r.deleted_at is null))
  into v_ref
  from public.referrals r
  where p_staff is null or r.owner_id = p_staff;

  select jsonb_build_object(
    'acceptedToday', count(*) filter (where a.status = 'accepted' and a.created_at >= v_today),
    'acceptedWeek', count(*) filter (where a.status = 'accepted' and a.created_at >= v_week),
    'acceptedMonth', count(*) filter (where a.status = 'accepted' and a.created_at >= v_month),
    'duplicateToday', count(*) filter (where a.status = 'duplicate' and a.created_at >= v_today),
    'duplicateMonth', count(*) filter (where a.status = 'duplicate' and a.created_at >= v_month),
    'invalidToday', count(*) filter (where a.status = 'invalid' and a.created_at >= v_today))
  into v_att
  from public.submission_attempts a
  where a.created_at >= least(v_week, v_month)
    and (p_staff is null or a.staff_id = p_staff);

  select count(*) into v_staff from public.profiles where is_active and role = 'staff';

  return v_ref || v_att || jsonb_build_object('activeStaff', v_staff, 'timezone', v_tz);
end;
$$;

create or replace function public.get_submission_trend(
  p_from date, p_to date, p_staff uuid default null)
returns table (day date, accepted bigint, duplicate bigint, invalid bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with bounds as (
    select private.app_tz() as tz,
           least(p_from, p_to) as d0,
           least(greatest(p_from, p_to), least(p_from, p_to) + 366) as d1
  ),
  days as (
    select gs::date as day from bounds, generate_series(bounds.d0, bounds.d1, interval '1 day') gs
  ),
  agg as (
    select (a.created_at at time zone b.tz)::date as day,
           count(*) filter (where a.status = 'accepted') as accepted,
           count(*) filter (where a.status = 'duplicate') as duplicate,
           count(*) filter (where a.status = 'invalid') as invalid
    from public.submission_attempts a, bounds b
    where a.created_at >= (b.d0::timestamp at time zone b.tz)
      and a.created_at < ((b.d1 + 1)::timestamp at time zone b.tz)
      and (p_staff is null or a.staff_id = p_staff)
    group by 1
  )
  select d.day, coalesce(g.accepted, 0), coalesce(g.duplicate, 0), coalesce(g.invalid, 0)
  from days d left join agg g using (day)
  order by d.day
$$;

create or replace function public.get_staff_performance(p_from date, p_to date)
returns table (
  staff_id uuid, full_name text, email text, role public.app_role, is_active boolean,
  accepted bigint, duplicate bigint, invalid bigint, active_owned bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with bounds as (
    select private.app_tz() as tz, least(p_from, p_to) as d0, greatest(p_from, p_to) as d1
  ),
  att as (
    select a.staff_id,
           count(*) filter (where a.status = 'accepted') as accepted,
           count(*) filter (where a.status = 'duplicate') as duplicate,
           count(*) filter (where a.status = 'invalid') as invalid
    from public.submission_attempts a, bounds b
    where a.created_at >= (b.d0::timestamp at time zone b.tz)
      and a.created_at < ((b.d1 + 1)::timestamp at time zone b.tz)
    group by a.staff_id
  ),
  own as (
    select r.owner_id, count(*) as active_owned
    from public.referrals r
    where r.deleted_at is null
    group by r.owner_id
  )
  select p.id, p.full_name, p.email, p.role, p.is_active,
         coalesce(att.accepted, 0), coalesce(att.duplicate, 0), coalesce(att.invalid, 0),
         coalesce(own.active_owned, 0)
  from public.profiles p
  left join att on att.staff_id = p.id
  left join own on own.owner_id = p.id
  order by coalesce(att.accepted, 0) desc, p.full_name
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.referrals enable row level security;
alter table public.submission_batches enable row level security;
alter table public.submission_attempts enable row level security;
alter table public.audit_logs enable row level security;
alter table public.app_settings enable row level security;

create policy profiles_select on public.profiles
  for select to authenticated
  using ((select private.is_superadmin())
         or (id = (select auth.uid()) and (select private.is_active_user())));

create policy referrals_select on public.referrals
  for select to authenticated
  using ((select private.is_superadmin())
         or (owner_id = (select auth.uid()) and (select private.is_active_user())));

create policy submission_batches_select on public.submission_batches
  for select to authenticated
  using ((select private.is_superadmin())
         or (staff_id = (select auth.uid()) and (select private.is_active_user())));

create policy submission_attempts_select on public.submission_attempts
  for select to authenticated
  using ((select private.is_superadmin())
         or (staff_id = (select auth.uid()) and (select private.is_active_user())));

create policy audit_logs_select on public.audit_logs
  for select to authenticated
  using ((select private.is_superadmin()));

create policy app_settings_select on public.app_settings
  for select to authenticated
  using ((select private.is_active_user()));

-- No INSERT/UPDATE/DELETE policies: all writes go through the controlled RPCs above.

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
grant select on public.profiles, public.referrals, public.submission_batches,
  public.submission_attempts, public.audit_logs, public.app_settings to authenticated;

revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;

grant usage on schema private to authenticated;
grant execute on function private.is_active_user() to authenticated;
grant execute on function private.is_superadmin() to authenticated;
grant execute on function private.active_role() to authenticated;
grant execute on function private.app_tz() to authenticated;
grant execute on function private.escape_like(text) to authenticated;

grant execute on function public.get_my_access() to authenticated;
grant execute on function public.submit_referral(text, text, text, text) to authenticated;
grant execute on function public.submit_referrals_bulk(jsonb, text) to authenticated;
grant execute on function public.admin_update_referral(uuid, text, text, text) to authenticated;
grant execute on function public.admin_soft_delete_referral(uuid) to authenticated;
grant execute on function public.admin_restore_referral(uuid) to authenticated;
grant execute on function public.admin_transfer_referral(uuid, uuid) to authenticated;
grant execute on function public.update_own_profile(text) to authenticated;
grant execute on function public.admin_update_profile(uuid, text, public.app_role, boolean) to authenticated;
grant execute on function public.admin_log_event(text, text, text, jsonb) to authenticated;
grant execute on function public.admin_update_setting(text, jsonb) to authenticated;
grant execute on function public.list_referrals(text, text, uuid, timestamptz, timestamptz, timestamptz, uuid, integer) to authenticated;
grant execute on function public.get_dashboard_stats(uuid) to authenticated;
grant execute on function public.get_submission_trend(date, date, uuid) to authenticated;
grant execute on function public.get_staff_performance(date, date) to authenticated;

grant execute on function public.bootstrap_status() to service_role;
grant execute on function public.bootstrap_superadmin(uuid, text) to service_role;
