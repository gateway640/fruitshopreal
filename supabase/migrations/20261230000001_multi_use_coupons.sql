-- 20261230000001_multi_use_coupons.sql
-- Supports a single shared Gift QR code usable by N people (max_uses)
-- and gently upgrades default shop branding to 'Sip n Smile' without overwriting custom names.

alter table public.coupons
  add column if not exists max_uses integer not null default 1 check (max_uses >= 1),
  add column if not exists used_count integer not null default 0 check (used_count >= 0);

-- Sync existing coupon rows with batch quantity & actual paid bill usage
update public.coupons c
set max_uses = greatest(1, coalesce((select cb.quantity from public.coupon_batches cb where cb.id = c.batch_id), c.max_uses, 1)),
    used_count = greatest(
      case when c.status = 'used' then 1 else 0 end,
      coalesce((select count(*)::integer from public.bills b where b.applied_coupon_id = c.id and b.status = 'paid'), 0)
    );

update public.shop_settings
set shop_name = case
      when shop_name in ('FreshSip Juice Bar', 'Fresh Juice Point') then 'Sip n Smile'
      else shop_name
    end,
    upi_payee_name = case
      when upi_payee_name in ('FreshSip Juice Bar', 'Fresh Juice Point') then 'Sip n Smile'
      else upi_payee_name
    end,
    logo_url = coalesce(nullif(logo_url, ''), '/logo.png')
where id = 1;
