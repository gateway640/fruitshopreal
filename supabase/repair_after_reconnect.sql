-- Run this in Supabase SQL Editor after reconnecting Supabase
-- AND after applying migration `20261227000001_coupons_claim_and_atomic_sync.sql`.
-- Safe & idempotent: never drops a sticker, and backfills any missing `earn` sticker_events rows
-- for paid bills that synced without their sticker event.

-- 1. Backfill missing `earn` sticker_events for any qualifying paid bill lacking a sticker event
with settings as (
  select
    greatest(2, coalesce(sticker_board_size, 10)) as board_size,
    greatest(0, coalesce(min_bill_for_sticker_paise, 0)) as min_bill
  from public.shop_settings
  where id = 1
),
missing_bills as (
  select
    b.id as bill_id,
    b.customer_id,
    b.paid_at,
    row_number() over (partition by b.customer_id order by b.paid_at, b.id) as seq_num,
    coalesce((
      select greatest(0, sum(case when se.event_type = 'earn' then abs(se.delta) else -abs(se.delta) end))
      from public.sticker_events se
      where se.customer_id = b.customer_id
    ), 0) as existing_net,
    (select board_size from settings) as board_size
  from public.bills b
  cross join settings s
  where b.status = 'paid'
    and b.customer_id is not null
    and b.subtotal_paise >= s.min_bill
    and not exists (
      select 1 from public.sticker_events se where se.bill_id = b.id
    )
)
insert into public.sticker_events (
  id, customer_id, bill_id, event_type, delta, board_number, slot_number, seen_by_customer, created_at
)
select
  gen_random_uuid(),
  mb.customer_id,
  mb.bill_id,
  'earn',
  1,
  ((mb.existing_net + mb.seq_num - 1) / mb.board_size)::integer + 1,
  (((mb.existing_net + mb.seq_num - 1) % mb.board_size)::integer) + 1,
  false,
  mb.paid_at
from missing_bills mb
on conflict (bill_id, event_type) do nothing;

-- 2. Reconcile stale customer sticker, visit, and spend totals from immutable ledgers
select public.reconcile_all_customer_loyalty() as reconciled_customers;

-- 3. Mark expired waiting check-ins as `expired`
update public.check_ins
set status = 'expired',
    resolved_at = coalesce(resolved_at, now())
where status = 'waiting'
  and expires_at <= now();

-- 4. Mark waiting check-ins as `billed` if that customer already paid a bill after check-in
update public.check_ins ci
set status = 'billed',
    resolved_at = b.paid_at,
    resolved_bill_id = b.id
from (
  select distinct on (customer_id) id, customer_id, paid_at
  from public.bills
  where status = 'paid' and customer_id is not null
  order by customer_id, paid_at desc
) b
where ci.status = 'waiting'
  and ci.customer_id = b.customer_id
  and b.paid_at >= ci.checked_in_at;

-- 5. Verification snapshot: confirm paid_bills == net_stickers == current_stickers + completed_boards * board_size
select
  c.name,
  c.phone,
  c.current_stickers,
  c.completed_boards,
  c.total_visits,
  (select count(*) from public.bills b where b.customer_id = c.id and b.status = 'paid') as paid_bills,
  (select coalesce(sum(case when se.event_type = 'earn' then abs(se.delta) else -abs(se.delta) end), 0)
     from public.sticker_events se where se.customer_id = c.id) as net_sticker_events
from public.customers c
where c.status = 'active'
order by c.updated_at desc;

select id, entity_type, operation, status, error_message, created_at
from public.sync_outbox
where status <> 'synced'
order by created_at desc
limit 20;
