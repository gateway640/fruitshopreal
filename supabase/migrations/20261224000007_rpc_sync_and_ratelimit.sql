-- 20261224000007_rpc_sync_and_ratelimit.sql
-- Narrow service_role-only SECURITY DEFINER RPCs so Next.js API routes can access
-- the unexposed `private` schema over HTTPS without exposing private tables via PostgREST.
-- Every function revokes EXECUTE from PUBLIC, anon, and authenticated.

create or replace function public.consume_rate_limit(
  p_bucket_key     text,
  p_max_hits       integer,
  p_window_seconds integer
)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select private.apply_rate_limit(p_bucket_key, p_max_hits, p_window_seconds);
$$;

create or replace function public.upsert_customer_credential(
  p_customer_id uuid,
  p_pin_hash    text,
  p_pin_algo    text default 'scrypt-v1'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.customer_credentials (customer_id, pin_hash, pin_algo, failed_attempts, locked_until, updated_at)
  values (p_customer_id, p_pin_hash, p_pin_algo, 0, null, now())
  on conflict (customer_id) do update
    set pin_hash = excluded.pin_hash,
        pin_algo = excluded.pin_algo,
        failed_attempts = 0,
        locked_until = null,
        updated_at = now();
end;
$$;

create or replace function public.get_customer_credential(p_customer_id uuid)
returns table (
  customer_id     uuid,
  pin_hash        text,
  pin_algo        text,
  failed_attempts integer,
  locked_until    timestamptz
)
language sql
security definer
set search_path = ''
as $$
  select c.customer_id, c.pin_hash, c.pin_algo, c.failed_attempts, c.locked_until
  from private.customer_credentials c
  where c.customer_id = p_customer_id;
$$;

create or replace function public.record_customer_pin_failure(
  p_customer_id  uuid,
  p_max_attempts integer default 5,
  p_lock_minutes integer default 15
)
returns table (failed_attempts integer, locked_until timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attempts integer;
  v_lock     timestamptz;
begin
  update private.customer_credentials cc
  set failed_attempts = cc.failed_attempts + 1,
      locked_until = case
                       when cc.failed_attempts + 1 >= p_max_attempts
                         then now() + make_interval(mins => p_lock_minutes)
                       else cc.locked_until
                     end,
      updated_at = now()
  where cc.customer_id = p_customer_id
  returning cc.failed_attempts, cc.locked_until into v_attempts, v_lock;

  return query select v_attempts, v_lock;
end;
$$;

create or replace function public.reset_customer_pin_failures(p_customer_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.customer_credentials
  set failed_attempts = 0, locked_until = null, updated_at = now()
  where customer_id = p_customer_id;
$$;

create or replace function public.create_customer_session(
  p_customer_id uuid,
  p_token_hash  text,
  p_user_agent  text,
  p_expires_at  timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into private.customer_sessions (customer_id, token_hash, user_agent, expires_at)
  values (p_customer_id, p_token_hash, p_user_agent, p_expires_at)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.get_active_customer_session(p_token_hash text)
returns table (session_id uuid, customer_id uuid, expires_at timestamptz)
language sql
security definer
set search_path = ''
as $$
  select s.id, s.customer_id, s.expires_at
  from private.customer_sessions s
  where s.token_hash = p_token_hash
    and s.revoked_at is null
    and s.expires_at > now();
$$;

create or replace function public.revoke_customer_session(p_token_hash text)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.customer_sessions
  set revoked_at = now()
  where token_hash = p_token_hash and revoked_at is null;
$$;

create or replace function public.revoke_all_customer_sessions(p_customer_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.customer_sessions
  set revoked_at = now()
  where customer_id = p_customer_id and revoked_at is null;
$$;

create or replace function public.create_setup_code(
  p_customer_id uuid,
  p_code_hash   text,
  p_expires_at  timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  -- Invalidate prior unused setup codes for the same customer
  update private.setup_codes
  set used_at = now()
  where customer_id = p_customer_id and used_at is null;

  insert into private.setup_codes (customer_id, code_hash, expires_at)
  values (p_customer_id, p_code_hash, p_expires_at)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.consume_setup_code(
  p_customer_id uuid,
  p_code_hash   text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  update private.setup_codes
  set used_at = now()
  where customer_id = p_customer_id
    and code_hash = p_code_hash
    and used_at is null
    and expires_at > now()
  returning id into v_id;

  return v_id is not null;
end;
$$;

create or replace function public.check_processed_sync_event(p_idempotency_key text)
returns table (result_status text, result_json jsonb)
language sql
security definer
set search_path = ''
as $$
  select e.result_status, e.result_json
  from private.processed_sync_events e
  where e.idempotency_key = p_idempotency_key;
$$;

create or replace function public.record_processed_sync_event(
  p_idempotency_key text,
  p_device_id       text,
  p_client_seq      bigint,
  p_entity_type     text,
  p_operation       text,
  p_result_status   text,
  p_result_json     jsonb
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.processed_sync_events (
    idempotency_key, device_id, client_seq, entity_type, operation, result_status, result_json
  ) values (
    p_idempotency_key, p_device_id, p_client_seq, p_entity_type, p_operation, p_result_status, p_result_json
  )
  on conflict (idempotency_key) do nothing;
$$;

-- Lock ALL helper RPCs strictly to service_role (never callable by anon/authenticated/PUBLIC)
do $$
declare
  sig text;
begin
  foreach sig in array array[
    'public.consume_rate_limit(text, integer, integer)',
    'public.upsert_customer_credential(uuid, text, text)',
    'public.get_customer_credential(uuid)',
    'public.record_customer_pin_failure(uuid, integer, integer)',
    'public.reset_customer_pin_failures(uuid)',
    'public.create_customer_session(uuid, text, text, timestamptz)',
    'public.get_active_customer_session(text)',
    'public.revoke_customer_session(text)',
    'public.revoke_all_customer_sessions(uuid)',
    'public.create_setup_code(uuid, text, timestamptz)',
    'public.consume_setup_code(uuid, text)',
    'public.check_processed_sync_event(text)',
    'public.record_processed_sync_event(text, text, bigint, text, text, text, jsonb)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated;', sig);
    execute format('grant execute on function %s to service_role;', sig);
  end loop;
end $$;
