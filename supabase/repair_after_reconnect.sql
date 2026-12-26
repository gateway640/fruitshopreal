-- Run this ONCE in Supabase SQL Editor (or via MCP) after reconnecting Supabase
-- AND after applying migration `20261227000001_coupons_claim_and_atomic_sync.sql`.

-- 1. Reconcile stale customer sticker, visit, and spend totals from immutable ledgers
--    (Fixes `siva` 9849497912 showing 0 stickers despite paid bill FJ2627-00001!)
select public.reconcile_all_customer_loyalty() as reconciled_customers;

-- 2. Mark expired waiting check-ins as `expired`
update public.check_ins
set status = 'expired',
    resolved_at = coalesce(resolved_at, now())
where status = 'waiting'
  and expires_at <= now();

-- 3. Mark waiting check-ins as `billed` if that customer already paid a bill after check-in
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

-- 4. Verification snapshot
select name, phone, current_stickers, completed_boards, total_visits, total_spent_paise, has_web_login
from public.customers
where status = 'active'
order by updated_at desc;

select id, label, status, claimed_by_customer_id, expires_at
from public.coupons
order by created_at desc
limit 20;

select id, customer_id, status, checked_in_at, expires_at
from public.check_ins
where status = 'waiting'
order by checked_in_at desc;
