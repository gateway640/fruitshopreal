-- 20261224000006_fix_rls_initplan_jwt.sql
-- Wrap bare auth.jwt() in (select auth.jwt()) so Postgres InitPlan caches it once per query
-- and Supabase linter 0003_auth_rls_initplan reports zero warnings.

drop policy if exists "categories_public_read" on public.categories;
create policy "categories_public_read" on public.categories
  for select to anon, authenticated
  using (is_active = true or ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists "menu_items_public_read" on public.menu_items;
create policy "menu_items_public_read" on public.menu_items
  for select to anon, authenticated
  using (is_active = true or ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists "item_sizes_public_read" on public.item_sizes;
create policy "item_sizes_public_read" on public.item_sizes
  for select to anon, authenticated
  using (is_active = true or ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists "addons_public_read" on public.addons;
create policy "addons_public_read" on public.addons
  for select to anon, authenticated
  using (is_active = true or ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

do $$
declare
  tbl text;
  admin_cond text := $cond$((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'$cond$;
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
      execute format('drop policy if exists %I on public.%I;', tbl || '_admin_select', tbl);
      execute format('create policy %I on public.%I for select to authenticated using (%s);', tbl || '_admin_select', tbl, admin_cond);
    end if;

    execute format('drop policy if exists %I on public.%I;', tbl || '_admin_insert', tbl);
    execute format('create policy %I on public.%I for insert to authenticated with check (%s);', tbl || '_admin_insert', tbl, admin_cond);

    execute format('drop policy if exists %I on public.%I;', tbl || '_admin_update', tbl);
    execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s);', tbl || '_admin_update', tbl, admin_cond, admin_cond);
  end loop;
end $$;

drop policy if exists "menu_item_addons_admin_delete" on public.menu_item_addons;
create policy "menu_item_addons_admin_delete" on public.menu_item_addons
  for delete to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists "recipes_admin_delete" on public.recipes;
create policy "recipes_admin_delete" on public.recipes
  for delete to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists "item_sizes_admin_delete" on public.item_sizes;
create policy "item_sizes_admin_delete" on public.item_sizes
  for delete to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists "shop_media_admin_insert" on storage.objects;
create policy "shop_media_admin_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id in ('menu-images', 'shop-assets')
    and ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
  );

drop policy if exists "shop_media_admin_update" on storage.objects;
create policy "shop_media_admin_update" on storage.objects
  for update to authenticated
  using (
    bucket_id in ('menu-images', 'shop-assets')
    and ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
  )
  with check (
    bucket_id in ('menu-images', 'shop-assets')
    and ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
  );

drop policy if exists "shop_media_admin_delete" on storage.objects;
create policy "shop_media_admin_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id in ('menu-images', 'shop-assets')
    and ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
  );
