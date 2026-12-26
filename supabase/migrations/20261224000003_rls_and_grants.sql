-- 20261224000003_rls_and_grants.sql
-- Supabase 2026 explicit Data API GRANTs + strict Row Level Security on every table.
-- Never uses deprecated auth.role() or user_metadata; checks app_metadata.role = 'admin'.

-- ============================================================================
-- 1. Enable RLS on EVERY table in public AND private (defense in depth)
-- ============================================================================
do $$
declare
  r record;
begin
  for r in
    select schemaname, tablename
    from pg_tables
    where schemaname in ('public', 'private')
  loop
    execute format('alter table %I.%I enable row level security;', r.schemaname, r.tablename);
  end loop;
end $$;

-- ============================================================================
-- 2. Least-privilege explicit GRANTs (2026 Data API exposure rule)
-- ============================================================================
revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all tables in schema private from public, anon, authenticated;

-- Public read-only menu catalog (active rows only enforced by RLS below)
grant select on public.categories, public.menu_items, public.item_sizes,
                public.addons, public.menu_item_addons
  to anon, authenticated;

-- Admin-only read/write (NO DELETE on financial/audit/ledger tables)
grant select, insert, update on
  public.shop_settings, public.fy_bill_counters, public.customers, public.customer_cards,
  public.check_ins, public.categories, public.menu_items, public.item_sizes,
  public.addons, public.menu_item_addons, public.stock_items, public.recipes,
  public.offer_rules, public.coupon_batches, public.coupons, public.bills,
  public.bill_lines, public.bill_line_addons, public.payments, public.referrals,
  public.rewards, public.sticker_events, public.suppliers, public.purchases,
  public.stock_movements, public.message_templates, public.message_log,
  public.expenses, public.day_closings, public.sync_outbox, public.audit_log
  to authenticated;

-- Safe delete allowed ONLY for menu-configuration link/recipe rows
grant delete on public.menu_item_addons, public.recipes, public.item_sizes
  to authenticated;

-- View grant (authenticated admin only; customer web reads safe fields via server route)
grant select on public.public_shop_info to authenticated;

-- ============================================================================
-- 3. Public catalog SELECT policies (anon sees active catalog only; admin sees all)
-- ============================================================================
create policy "categories_public_read" on public.categories
  for select to anon, authenticated
  using (
    is_active = true
    or (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy "menu_items_public_read" on public.menu_items
  for select to anon, authenticated
  using (
    is_active = true
    or (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy "item_sizes_public_read" on public.item_sizes
  for select to anon, authenticated
  using (
    is_active = true
    or (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy "addons_public_read" on public.addons
  for select to anon, authenticated
  using (
    is_active = true
    or (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy "menu_item_addons_public_read" on public.menu_item_addons
  for select to anon, authenticated
  using (true);

-- ============================================================================
-- 4. Admin-only policies (explicit per-operation SELECT / INSERT / UPDATE)
-- ============================================================================
do $$
declare
  tbl text;
  admin_cond text := $cond$(select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'$cond$;
  public_read_tbls text[] := array['categories', 'menu_items', 'item_sizes', 'addons', 'menu_item_addons'];
  admin_tbls text[] := array[
    'shop_settings', 'fy_bill_counters', 'customers', 'customer_cards',
    'check_ins', 'categories', 'menu_items', 'item_sizes',
    'addons', 'menu_item_addons', 'stock_items', 'recipes',
    'offer_rules', 'coupon_batches', 'coupons', 'bills',
    'bill_lines', 'bill_line_addons', 'payments', 'referrals',
    'rewards', 'sticker_events', 'suppliers', 'purchases',
    'stock_movements', 'message_templates', 'message_log',
    'expenses', 'day_closings', 'sync_outbox', 'audit_log'
  ];
begin
  foreach tbl in array admin_tbls loop
    if not (tbl = any(public_read_tbls)) then
      execute format(
        'create policy %I on public.%I for select to authenticated using (%s);',
        tbl || '_admin_select', tbl, admin_cond
      );
    end if;

    execute format(
      'create policy %I on public.%I for insert to authenticated with check (%s);',
      tbl || '_admin_insert', tbl, admin_cond
    );

    execute format(
      'create policy %I on public.%I for update to authenticated using (%s) with check (%s);',
      tbl || '_admin_update', tbl, admin_cond, admin_cond
    );
  end loop;
end $$;

-- Safe DELETE policies matching explicit DELETE grants
create policy "menu_item_addons_admin_delete" on public.menu_item_addons
  for delete to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "recipes_admin_delete" on public.recipes
  for delete to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "item_sizes_admin_delete" on public.item_sizes
  for delete to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
