-- 20261227000001_coupons_claim_and_atomic_sync.sql
-- Adds customer coupon claiming (so scanned VIP gift stickers attach to a customer's
-- dashboard and show up in Admin Billing) plus service_role-only loyalty reconciliation RPCs.

alter table public.coupons
  add column if not exists claimed_by_customer_id uuid references public.customers(id),
  add column if not exists claimed_at timestamptz;

create index if not exists coupons_claimed_customer_idx
  on public.coupons (claimed_by_customer_id, status, expires_at)
  where claimed_by_customer_id is not null;

-- Reconcile a single customer's summary counters from BOTH sticker_events AND qualifying paid bills.
-- Never drops an earned sticker when a paid bill is missing its sticker_events row!
create or replace function public.reconcile_customer_loyalty(p_customer_id uuid)
returns table (
  customer_id       uuid,
  current_stickers  integer,
  completed_boards  integer,
  total_visits      integer,
  total_spent_paise bigint
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_board_size    integer;
  v_min_bill      bigint;
  v_has_events    boolean;
  v_event_net     integer;
  v_missing_bills integer;
  v_net_stickers  integer;
  v_paid_visits   integer;
  v_paid_spend    bigint;
  v_cur_stickers  integer;
  v_comp_boards   integer;
begin
  select
    greatest(2, coalesce(s.sticker_board_size, 10)),
    greatest(0, coalesce(s.min_bill_for_sticker_paise, 0))
    into v_board_size, v_min_bill
  from public.shop_settings s
  where s.id = 1;

  v_board_size := coalesce(v_board_size, 10);
  v_min_bill := coalesce(v_min_bill, 0);

  select
    count(*) > 0,
    greatest(0, coalesce(sum(case when se.event_type = 'earn' then abs(se.delta) else -abs(se.delta) end), 0))::integer
  into v_has_events, v_event_net
  from public.sticker_events se
  where se.customer_id = p_customer_id;

  select count(*)::integer
    into v_missing_bills
  from public.bills b
  where b.customer_id = p_customer_id
    and b.status = 'paid'
    and b.subtotal_paise >= v_min_bill
    and not exists (
      select 1
      from public.sticker_events se
      where se.bill_id = b.id
    );

  select
    count(*)::integer,
    coalesce(sum(b.total_paise), 0)::bigint
  into v_paid_visits, v_paid_spend
  from public.bills b
  where b.customer_id = p_customer_id
    and b.status = 'paid';

  v_net_stickers := v_event_net + coalesce(v_missing_bills, 0);

  if v_has_events or coalesce(v_missing_bills, 0) > 0 then
    v_cur_stickers := v_net_stickers % v_board_size;
    v_comp_boards := v_net_stickers / v_board_size;
  else
    select c.current_stickers, c.completed_boards
      into v_cur_stickers, v_comp_boards
    from public.customers c
    where c.id = p_customer_id;
  end if;

  update public.customers c
  set current_stickers = coalesce(v_cur_stickers, c.current_stickers),
      completed_boards = coalesce(v_comp_boards, c.completed_boards),
      total_visits = case when v_paid_visits > 0 then v_paid_visits else c.total_visits end,
      total_spent_paise = case when v_paid_visits > 0 then v_paid_spend else c.total_spent_paise end,
      updated_at = now()
  where c.id = p_customer_id
  returning c.id, c.current_stickers, c.completed_boards, c.total_visits, c.total_spent_paise
  into customer_id, current_stickers, completed_boards, total_visits, total_spent_paise;

  return next;
end;
$$;

-- Reconcile all active customers (useful once after reconnecting or during maintenance).
create or replace function public.reconcile_all_customer_loyalty()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer := 0;
  v_rec   record;
begin
  for v_rec in select id from public.customers where status = 'active' loop
    perform public.reconcile_customer_loyalty(v_rec.id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.reconcile_customer_loyalty(uuid) from public, anon, authenticated;
grant execute on function public.reconcile_customer_loyalty(uuid) to service_role;

revoke all on function public.reconcile_all_customer_loyalty() from public, anon, authenticated;
grant execute on function public.reconcile_all_customer_loyalty() to service_role;
