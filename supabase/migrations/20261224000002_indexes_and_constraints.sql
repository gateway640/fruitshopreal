-- 20261224000002_indexes_and_constraints.sql
-- Partial unique business invariants, FK indexes, hot-path query indexes, updated_at triggers

-- Partial unique invariants
create unique index customers_active_phone_uniq
  on public.customers (phone) where phone is not null and status = 'active';
create unique index customer_cards_one_active_uniq
  on public.customer_cards (customer_id) where status = 'active';
create unique index rewards_welcome_uniq
  on public.rewards (customer_id) where source_type = 'welcome';
create unique index rewards_milestone_uniq
  on public.rewards (source_bill_id, milestone_slot) where source_type = 'sticker_milestone';
create unique index rewards_referral_uniq
  on public.rewards (referral_id) where source_type = 'referral';
create unique index rewards_birthday_uniq
  on public.rewards (customer_id, birthday_year) where source_type = 'birthday';
create unique index stock_movements_bill_deduct_uniq
  on public.stock_movements (bill_id, bill_line_id, stock_item_id, movement_type)
  where bill_id is not null and movement_type in ('sale', 'cancellation_reversal');

-- Foreign key & hot-path query indexes
create index customer_cards_customer_idx on public.customer_cards (customer_id);
create index customers_name_lower_idx on public.customers (lower(name)) where status = 'active';
create index customers_merged_into_idx on public.customers (merged_into_customer_id) where merged_into_customer_id is not null;
create index check_ins_customer_idx on public.check_ins (customer_id);
create index check_ins_waiting_idx on public.check_ins (checked_in_at desc) where status = 'waiting';
create index check_ins_resolved_bill_idx on public.check_ins (resolved_bill_id) where resolved_bill_id is not null;

create index menu_items_category_idx on public.menu_items (category_id, sort_order);
create index item_sizes_menu_item_idx on public.item_sizes (menu_item_id, sort_order);
create index menu_item_addons_addon_idx on public.menu_item_addons (addon_id);
create index recipes_menu_item_idx on public.recipes (menu_item_id);
create index recipes_size_idx on public.recipes (size_id);
create index recipes_addon_idx on public.recipes (addon_id);
create index recipes_stock_item_idx on public.recipes (stock_item_id);

create index coupons_batch_idx on public.coupons (batch_id);
create index coupons_used_bill_idx on public.coupons (used_bill_id) where used_bill_id is not null;
create index coupons_status_expiry_idx on public.coupons (status, expires_at);

create index bills_business_date_status_idx on public.bills (business_date desc, status);
create index bills_customer_paid_idx on public.bills (customer_id, paid_at desc);
create index bills_check_in_idx on public.bills (check_in_id) where check_in_id is not null;
create index bills_applied_reward_idx on public.bills (applied_reward_id) where applied_reward_id is not null;
create index bills_applied_offer_idx on public.bills (applied_offer_rule_id) where applied_offer_rule_id is not null;
create index bills_applied_coupon_idx on public.bills (applied_coupon_id) where applied_coupon_id is not null;
create index bills_whatsapp_pending_idx on public.bills (paid_at desc) where whatsapp_status = 'pending';

create index bill_lines_bill_idx on public.bill_lines (bill_id);
create index bill_lines_menu_item_idx on public.bill_lines (menu_item_id);
create index bill_lines_size_idx on public.bill_lines (size_id);
create index bill_line_addons_line_idx on public.bill_line_addons (bill_line_id);
create index bill_line_addons_addon_idx on public.bill_line_addons (addon_id);
create index payments_bill_idx on public.payments (bill_id);
create index payments_business_date_method_idx on public.payments (business_date, method);

create index referrals_referrer_idx on public.referrals (referrer_customer_id);
create index referrals_qualifying_bill_idx on public.referrals (qualifying_bill_id) where qualifying_bill_id is not null;
create index rewards_customer_status_exp_idx on public.rewards (customer_id, status, expires_at);
create index rewards_offer_rule_idx on public.rewards (offer_rule_id);
create index rewards_source_bill_idx on public.rewards (source_bill_id) where source_bill_id is not null;
create index rewards_used_bill_idx on public.rewards (used_bill_id) where used_bill_id is not null;
create index sticker_events_customer_idx on public.sticker_events (customer_id, created_at desc);

create index purchases_stock_item_idx on public.purchases (stock_item_id, purchase_date desc);
create index purchases_supplier_idx on public.purchases (supplier_id);
create index stock_movements_item_date_idx on public.stock_movements (stock_item_id, created_at desc);
create index stock_movements_bill_idx on public.stock_movements (bill_id) where bill_id is not null;
create index stock_movements_bill_line_idx on public.stock_movements (bill_line_id) where bill_line_id is not null;
create index stock_movements_purchase_idx on public.stock_movements (purchase_id) where purchase_id is not null;
create index stock_movements_date_type_idx on public.stock_movements (business_date, movement_type);

create index message_log_customer_idx on public.message_log (customer_id, opened_at desc);
create index message_log_template_idx on public.message_log (template_id);
create index message_log_bill_idx on public.message_log (bill_id) where bill_id is not null;
create index expenses_business_date_idx on public.expenses (business_date desc);
create index sync_outbox_status_seq_idx on public.sync_outbox (status, client_seq);
create index audit_log_entity_idx on public.audit_log (entity_type, entity_id, created_at desc);

create index private_sessions_customer_idx on private.customer_sessions (customer_id);
create index private_setup_codes_customer_idx on private.setup_codes (customer_id);
create index private_processed_sync_at_idx on private.processed_sync_events (processed_at desc);

-- updated_at trigger helper (SECURITY INVOKER + fixed search_path)
create or replace function private.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'shop_settings', 'fy_bill_counters', 'customers', 'categories',
    'menu_items', 'addons', 'stock_items', 'offer_rules', 'coupons',
    'bills', 'rewards', 'suppliers', 'message_templates'
  ] loop
    execute format(
      'drop trigger if exists set_updated_at on public.%I;
       create trigger set_updated_at before update on public.%I
       for each row execute function private.set_updated_at();',
      tbl, tbl
    );
  end loop;
end $$;
