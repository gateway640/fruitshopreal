-- 20261224000004_sync_and_helper_functions.sql
-- Atomic server-side rate limiting helper (private schema) + Realtime check_ins publication

create or replace function private.apply_rate_limit(
  p_bucket_key     text,
  p_max_hits       integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_now  timestamptz := now();
  v_hits integer;
begin
  insert into private.rate_limits (bucket_key, hits, window_ends_at)
  values (p_bucket_key, 1, v_now + make_interval(secs => p_window_seconds))
  on conflict (bucket_key) do update
    set hits = case
                 when private.rate_limits.window_ends_at <= v_now then 1
                 else private.rate_limits.hits + 1
               end,
        window_ends_at = case
                           when private.rate_limits.window_ends_at <= v_now
                             then v_now + make_interval(secs => p_window_seconds)
                           else private.rate_limits.window_ends_at
                         end
  returning hits into v_hits;

  return v_hits <= p_max_hits;
end;
$$;

revoke all on function private.apply_rate_limit(text, integer, integer) from public, anon, authenticated;

-- Enable Supabase Realtime on public.check_ins for instant admin arrival alerts
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'check_ins'
    ) then
      alter publication supabase_realtime add table public.check_ins;
    end if;
  end if;
end $$;
