-- 20261224000001_init_schemas_and_tables.sql
-- Fruit Juice Shop POS & Customer Loyalty System
-- Schemas: private (auth secrets/tokens/idempotency — never exposed via Data API) and public

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create extension if not exists pgcrypto with schema extensions;

-- ============================================================================
-- PRIVATE SCHEMA: Credentials, Sessions, Setup Codes, Rate Limits, Idempotency
-- ============================================================================

create table private.customer_credentials (
  customer_id       uuid primary key,
  pin_hash          text not null,
  pin_algo          text not null default 'scrypt-v1',
  failed_attempts   integer not null default 0 check (failed_attempts >= 0),
  locked_until      timestamptz,
  updated_at        timestamptz not null default now()
);

create table private.customer_sessions (
  id                uuid primary key default gen_random_uuid(),
  customer_id       uuid not null,
  token_hash        text not null unique,
  user_agent        text,
  expires_at        timestamptz not null,
  revoked_at        timestamptz,
  created_at        timestamptz not null default now()
);

create table private.setup_codes (
  id                uuid primary key default gen_random_uuid(),
  customer_id       uuid not null,
  code_hash         text not null unique,
  expires_at        timestamptz not null,
  used_at           timestamptz,
  created_at        timestamptz not null default now()
);

create table private.admin_security (
  id                smallint primary key default 1 check (id = 1),
  owner_user_id     uuid unique references auth.users(id),
  admin_pin_hash    text not null,
  pin_algo          text not null default 'scrypt-v1',
  failed_attempts   integer not null default 0 check (failed_attempts >= 0),
  locked_until      timestamptz,
  auto_lock_minutes integer not null default 10 check (auto_lock_minutes between 1 and 120),
  updated_at        timestamptz not null default now()
);

create table private.rate_limits (
  bucket_key        text primary key,
  hits              integer not null default 1 check (hits >= 0),
  window_ends_at    timestamptz not null
);

create table private.processed_sync_events (
  idempotency_key   text primary key,
  device_id         text not null,
  client_seq        bigint not null,
  entity_type       text not null,
  operation         text not null,
  result_status     text not null check (result_status in ('applied', 'skipped', 'error')),
  result_json       jsonb not null default '{}'::jsonb,
  processed_at      timestamptz not null default now()
);

-- ============================================================================
-- PUBLIC SCHEMA: Settings, Counters, Customers, Cards, Check-ins
-- ============================================================================

create table public.shop_settings (
  id                           smallint primary key default 1 check (id = 1),
  shop_name                    text not null default 'FreshSip Juice Bar',
  tagline                      text,
  logo_url                     text,
  address_line                 text,
  city                         text,
  state_name                   text,
  state_code                   text,
  pincode                      text,
  contact_phone                text,
  whatsapp_phone               text,
  gstin                        text,
  gst_mode                     text not null default 'composition' check (gst_mode in ('regular', 'composition')),
  price_tax_mode               text not null default 'inclusive' check (price_tax_mode in ('inclusive', 'exclusive')),
  invoice_prefix               text not null default 'FJ' check (char_length(invoice_prefix) between 1 and 6),
  upi_id                       text,
  upi_payee_name               text,
  google_review_url            text,
  instagram_url                text,
  shop_qr_token                text not null unique,
  sticker_board_size           integer not null default 10 check (sticker_board_size between 2 and 30),
  default_reward_validity_days integer not null default 30 check (default_reward_validity_days between 1 and 365),
  min_bill_for_sticker_paise   bigint not null default 0 check (min_bill_for_sticker_paise >= 0),
  checkin_expiry_minutes       integer not null default 120 check (checkin_expiry_minutes between 15 and 480),
  low_stock_days_cover         numeric(5, 2) not null default 2.00 check (low_stock_days_cover > 0),
  opening_cash_default_paise   bigint not null default 50000 check (opening_cash_default_paise >= 0),
  privacy_notice_md            text,
  updated_at                   timestamptz not null default now()
);

create table public.fy_bill_counters (
  financial_year    text primary key,
  last_bill_seq     bigint not null default 0 check (last_bill_seq >= 0),
  last_token_date   date,
  last_token_number integer not null default 0 check (last_token_number >= 0),
  updated_at        timestamptz not null default now()
);

create table public.customers (
  id                       uuid primary key,
  name                     text not null check (char_length(trim(name)) between 1 and 100),
  phone                    text check (phone ~ '^[6-9][0-9]{9}$'),
  birthday                 date,
  channel                  text not null default 'web' check (channel in ('web', 'keypad', 'card')),
  has_web_login            boolean not null default false,
  consent_offers           boolean not null default false,
  consent_updated_at       timestamptz,
  referral_code            text not null unique,
  current_stickers         integer not null default 0 check (current_stickers >= 0),
  completed_boards         integer not null default 0 check (completed_boards >= 0),
  total_visits             integer not null default 0 check (total_visits >= 0),
  total_spent_paise        bigint not null default 0 check (total_spent_paise >= 0),
  last_visit_at            timestamptz,
  status                   text not null default 'active' check (status in ('active', 'merged', 'deleted')),
  merged_into_customer_id  uuid references public.customers(id),
  deletion_requested_at    timestamptz,
  notes                    text,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

alter table private.customer_credentials
  add constraint customer_credentials_customer_fk
  foreign key (customer_id) references public.customers(id) on delete cascade;

alter table private.customer_sessions
  add constraint customer_sessions_customer_fk
  foreign key (customer_id) references public.customers(id) on delete cascade;

alter table private.setup_codes
  add constraint setup_codes_customer_fk
  foreign key (customer_id) references public.customers(id) on delete cascade;

create table public.customer_cards (
  id                uuid primary key,
  customer_id       uuid not null references public.customers(id),
  qr_token          text not null unique,
  status            text not null default 'active' check (status in ('active', 'blocked', 'replaced')),
  blocked_reason    text,
  issued_at         timestamptz not null default now(),
  blocked_at        timestamptz
);

create table public.check_ins (
  id                uuid primary key,
  customer_id       uuid not null references public.customers(id),
  source            text not null default 'shop_qr' check (source in ('shop_qr', 'card_scan', 'manual')),
  status            text not null default 'waiting' check (status in ('waiting', 'billed', 'dismissed', 'expired')),
  checked_in_at     timestamptz not null default now(),
  expires_at        timestamptz not null,
  resolved_at       timestamptz,
  resolved_bill_id  uuid
);

-- ============================================================================
-- PUBLIC SCHEMA: Menu, Sizes, Add-ons, Stock Items & Recipes
-- ============================================================================

create table public.categories (
  id                uuid primary key,
  name              text not null unique,
  sort_order        integer not null default 0,
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table public.menu_items (
  id                uuid primary key,
  category_id       uuid not null references public.categories(id),
  name              text not null,
  description       text,
  photo_url         text,
  base_price_paise  bigint not null check (base_price_paise >= 0),
  hsn_sac_code      text,
  tax_rate_bps      integer not null default 0 check (tax_rate_bps between 0 and 5000),
  label             text check (label in ('bestseller', 'new', 'sold_out')),
  is_sold_out       boolean not null default false,
  is_active         boolean not null default true,
  sort_order        integer not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table public.item_sizes (
  id                uuid primary key,
  menu_item_id      uuid not null references public.menu_items(id),
  name              text not null,
  price_paise       bigint not null check (price_paise >= 0),
  is_default        boolean not null default false,
  sort_order        integer not null default 0,
  is_active         boolean not null default true,
  unique (menu_item_id, name)
);

create table public.addons (
  id                uuid primary key,
  name              text not null unique,
  price_paise       bigint not null default 0 check (price_paise >= 0),
  is_active         boolean not null default true,
  sort_order        integer not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table public.menu_item_addons (
  menu_item_id          uuid not null references public.menu_items(id),
  addon_id              uuid not null references public.addons(id),
  price_override_paise  bigint check (price_override_paise >= 0),
  primary key (menu_item_id, addon_id)
);

create table public.stock_items (
  id                      uuid primary key,
  name                    text not null unique,
  base_unit               text not null check (base_unit in ('g', 'ml', 'piece')),
  display_unit            text not null check (display_unit in ('g', 'kg', 'ml', 'l', 'piece')),
  current_qty             numeric(14, 3) not null default 0,
  low_stock_qty           numeric(14, 3) not null default 0 check (low_stock_qty >= 0),
  avg_cost_paise_per_unit numeric(14, 4) not null default 0 check (avg_cost_paise_per_unit >= 0),
  is_active               boolean not null default true,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create table public.recipes (
  id                uuid primary key,
  menu_item_id      uuid references public.menu_items(id),
  size_id           uuid references public.item_sizes(id),
  addon_id          uuid references public.addons(id),
  stock_item_id     uuid not null references public.stock_items(id),
  qty_delta         numeric(14, 3) not null check (qty_delta <> 0),
  check (
    (menu_item_id is not null and addon_id is null)
    or (menu_item_id is null and addon_id is not null)
  ),
  constraint recipes_unique_entry unique nulls not distinct (menu_item_id, size_id, addon_id, stock_item_id)
);

-- ============================================================================
-- PUBLIC SCHEMA: Offer Rules, Coupons, Bills, Payments, Referrals, Rewards, Stickers
-- ============================================================================

create table public.offer_rules (
  id                      uuid primary key,
  name                    text not null,
  offer_type              text not null check (offer_type in (
    'welcome', 'sticker_milestone', 'referral_referrer', 'bill_amount', 'birthday', 'custom'
  )),
  discount_type           text not null check (discount_type in ('percent', 'flat', 'free_item')),
  discount_value          bigint not null check (discount_value > 0),
  min_bill_paise          bigint not null default 0 check (min_bill_paise >= 0),
  max_discount_paise      bigint check (max_discount_paise > 0),
  validity_days           integer not null default 30 check (validity_days between 1 and 365),
  milestone_slot          integer check (milestone_slot > 0),
  eligible_menu_item_ids  uuid[],
  birthday_days_before    integer not null default 0 check (birthday_days_before >= 0),
  birthday_days_after     integer not null default 7 check (birthday_days_after >= 0),
  priority                integer not null default 0,
  is_active               boolean not null default true,
  starts_at               timestamptz,
  ends_at                 timestamptz,
  description             text,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create table public.coupon_batches (
  id                  uuid primary key,
  name                text not null,
  discount_type       text not null check (discount_type in ('percent', 'flat')),
  discount_value      bigint not null check (discount_value > 0),
  min_bill_paise      bigint not null default 0 check (min_bill_paise >= 0),
  max_discount_paise  bigint check (max_discount_paise > 0),
  quantity            integer not null check (quantity between 1 and 1000),
  expires_at          timestamptz not null,
  created_at          timestamptz not null default now()
);

create table public.coupons (
  id                  uuid primary key,
  batch_id            uuid references public.coupon_batches(id),
  token               text not null unique,
  token_hash          text not null unique,
  label               text not null,
  discount_type       text not null check (discount_type in ('percent', 'flat')),
  discount_value      bigint not null check (discount_value > 0),
  min_bill_paise      bigint not null default 0 check (min_bill_paise >= 0),
  max_discount_paise  bigint check (max_discount_paise > 0),
  status              text not null default 'unused' check (status in ('unused', 'used', 'expired', 'disabled')),
  expires_at          timestamptz not null,
  used_at             timestamptz,
  used_bill_id        uuid,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create table public.bills (
  id                        uuid primary key,
  financial_year            text not null,
  bill_seq                  bigint not null check (bill_seq > 0),
  bill_number               text not null check (char_length(bill_number) <= 16),
  business_date             date not null,
  token_number              integer not null check (token_number > 0),
  customer_id               uuid references public.customers(id),
  check_in_id               uuid references public.check_ins(id),
  status                    text not null default 'paid' check (status in ('paid', 'cancelled')),
  gst_mode                  text not null check (gst_mode in ('regular', 'composition')),
  price_tax_mode            text not null check (price_tax_mode in ('inclusive', 'exclusive')),
  shop_name_snapshot        text not null,
  shop_address_snapshot     text,
  shop_gstin_snapshot       text,
  customer_name_snapshot    text,
  customer_phone_snapshot   text,
  subtotal_paise            bigint not null check (subtotal_paise >= 0),
  discount_source_type      text check (discount_source_type in ('reward', 'offer_rule', 'coupon', 'manual')),
  applied_reward_id         uuid,
  applied_offer_rule_id     uuid references public.offer_rules(id),
  applied_coupon_id         uuid references public.coupons(id),
  discount_label_snapshot   text,
  discount_paise            bigint not null default 0 check (discount_paise >= 0),
  taxable_paise             bigint not null check (taxable_paise >= 0),
  cgst_paise                bigint not null default 0 check (cgst_paise >= 0),
  sgst_paise                bigint not null default 0 check (sgst_paise >= 0),
  round_off_paise           bigint not null default 0 check (round_off_paise between -100 and 100),
  total_paise               bigint not null check (total_paise >= 0),
  whatsapp_status           text not null default 'pending' check (whatsapp_status in ('pending', 'opened', 'skipped', 'no_phone')),
  whatsapp_opened_at        timestamptz,
  cancelled_at              timestamptz,
  cancel_reason             text,
  cancel_juice_already_made boolean,
  cancel_flagged_review     boolean not null default false,
  device_id                 text not null default 'tablet-1',
  paid_at                   timestamptz not null default now(),
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  unique (financial_year, bill_number),
  unique (financial_year, bill_seq),
  unique (business_date, token_number)
);

alter table public.check_ins
  add constraint check_ins_resolved_bill_fk
  foreign key (resolved_bill_id) references public.bills(id);

alter table public.coupons
  add constraint coupons_used_bill_fk
  foreign key (used_bill_id) references public.bills(id);

create table public.bill_lines (
  id                      uuid primary key,
  bill_id                 uuid not null references public.bills(id),
  menu_item_id            uuid references public.menu_items(id),
  size_id                 uuid references public.item_sizes(id),
  item_name_snapshot      text not null,
  size_name_snapshot      text,
  hsn_sac_snapshot        text,
  tax_rate_bps_snapshot   integer not null default 0 check (tax_rate_bps_snapshot between 0 and 5000),
  quantity                integer not null check (quantity > 0),
  unit_price_paise        bigint not null check (unit_price_paise >= 0),
  addons_total_paise      bigint not null default 0 check (addons_total_paise >= 0),
  line_subtotal_paise     bigint not null check (line_subtotal_paise >= 0),
  line_discount_paise     bigint not null default 0 check (line_discount_paise >= 0),
  line_taxable_paise      bigint not null check (line_taxable_paise >= 0),
  line_cgst_paise         bigint not null default 0 check (line_cgst_paise >= 0),
  line_sgst_paise         bigint not null default 0 check (line_sgst_paise >= 0),
  line_total_paise        bigint not null check (line_total_paise >= 0),
  est_cogs_paise          bigint not null default 0 check (est_cogs_paise >= 0),
  sort_order              integer not null default 0
);

create table public.bill_line_addons (
  id                      uuid primary key,
  bill_line_id            uuid not null references public.bill_lines(id),
  addon_id                uuid references public.addons(id),
  addon_name_snapshot     text not null,
  unit_price_paise        bigint not null default 0 check (unit_price_paise >= 0)
);

create table public.payments (
  id                  uuid primary key,
  bill_id             uuid not null references public.bills(id),
  direction           text not null default 'in' check (direction in ('in', 'out')),
  method              text not null check (method in ('cash', 'upi')),
  amount_paise        bigint not null check (amount_paise >= 0),
  cash_received_paise bigint check (cash_received_paise >= 0),
  change_paise        bigint check (change_paise >= 0),
  upi_ref_note        text,
  business_date       date not null,
  confirmed_at        timestamptz not null default now()
);

create table public.referrals (
  id                    uuid primary key,
  referrer_customer_id  uuid not null references public.customers(id),
  referred_customer_id  uuid not null references public.customers(id),
  channel               text not null check (channel in ('scan', 'share')),
  status                text not null default 'joined' check (status in ('joined', 'converted', 'revoked')),
  qualifying_bill_id    uuid references public.bills(id),
  converted_at          timestamptz,
  created_at            timestamptz not null default now(),
  check (referrer_customer_id <> referred_customer_id),
  unique (referred_customer_id)
);

create table public.rewards (
  id                          uuid primary key,
  customer_id                 uuid not null references public.customers(id),
  offer_rule_id               uuid references public.offer_rules(id),
  source_type                 text not null check (source_type in (
    'welcome', 'sticker_milestone', 'referral', 'birthday', 'manual'
  )),
  source_bill_id              uuid references public.bills(id),
  referral_id                 uuid references public.referrals(id),
  milestone_slot              integer,
  birthday_year               integer,
  title                       text not null,
  conditions_text             text not null,
  discount_type               text not null check (discount_type in ('percent', 'flat', 'free_item')),
  discount_value              bigint not null check (discount_value > 0),
  min_bill_paise              bigint not null default 0 check (min_bill_paise >= 0),
  max_discount_paise          bigint check (max_discount_paise > 0),
  eligible_menu_item_ids      uuid[],
  status                      text not null default 'ready' check (status in ('ready', 'used', 'expired', 'revoked')),
  flagged_after_source_cancel boolean not null default false,
  issued_at                   timestamptz not null default now(),
  expires_at                  timestamptz not null,
  used_bill_id                uuid references public.bills(id),
  used_at                     timestamptz,
  revoked_reason              text,
  updated_at                  timestamptz not null default now()
);

alter table public.bills
  add constraint bills_applied_reward_fk
  foreign key (applied_reward_id) references public.rewards(id);

create table public.sticker_events (
  id                uuid primary key,
  customer_id       uuid not null references public.customers(id),
  bill_id           uuid not null references public.bills(id),
  event_type        text not null check (event_type in ('earn', 'reverse')),
  delta             integer not null check (delta in (1, -1)),
  board_number      integer not null check (board_number >= 1),
  slot_number       integer not null check (slot_number >= 1),
  seen_by_customer  boolean not null default false,
  created_at        timestamptz not null default now(),
  unique (bill_id, event_type)
);

-- ============================================================================
-- PUBLIC SCHEMA: Suppliers, Purchases, Stock Ledger, Messages, Expenses, Closings, Outbox, Audit
-- ============================================================================

create table public.suppliers (
  id                uuid primary key,
  name              text not null unique,
  phone             text,
  notes             text,
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table public.purchases (
  id                uuid primary key,
  stock_item_id     uuid not null references public.stock_items(id),
  supplier_id       uuid references public.suppliers(id),
  receipt_ref       text,
  qty_base_unit     numeric(14, 3) not null check (qty_base_unit > 0),
  total_cost_paise  bigint not null check (total_cost_paise >= 0),
  unit_cost_paise   numeric(14, 4) not null check (unit_cost_paise >= 0),
  purchase_date     date not null,
  notes             text,
  created_at        timestamptz not null default now()
);

create table public.stock_movements (
  id                uuid primary key,
  stock_item_id     uuid not null references public.stock_items(id),
  movement_type     text not null check (movement_type in (
    'purchase', 'sale', 'cancellation_reversal', 'wastage', 'adjustment', 'opening'
  )),
  qty_delta         numeric(14, 3) not null check (qty_delta <> 0),
  cost_delta_paise  bigint not null default 0,
  avg_cost_snapshot numeric(14, 4) not null default 0,
  bill_id           uuid references public.bills(id),
  bill_line_id      uuid references public.bill_lines(id),
  purchase_id       uuid references public.purchases(id),
  reason            text,
  business_date     date not null,
  created_at        timestamptz not null default now()
);

create table public.message_templates (
  id                uuid primary key,
  name              text not null unique,
  body              text not null,
  category          text not null check (category in ('bill', 'offer', 'reminder', 'birthday')),
  is_active         boolean not null default true,
  updated_at        timestamptz not null default now()
);

create table public.message_log (
  id                uuid primary key,
  customer_id       uuid not null references public.customers(id),
  template_id       uuid references public.message_templates(id),
  bill_id           uuid references public.bills(id),
  audience_key      text,
  message_text      text not null,
  status            text not null default 'opened' check (status in ('opened', 'skipped')),
  opened_at         timestamptz not null default now()
);

create table public.expenses (
  id                uuid primary key,
  business_date     date not null,
  category          text not null,
  amount_paise      bigint not null check (amount_paise > 0),
  method            text not null default 'cash' check (method in ('cash', 'upi')),
  note              text not null,
  created_at        timestamptz not null default now()
);

create table public.day_closings (
  id                      uuid primary key,
  business_date           date not null unique,
  opening_cash_paise      bigint not null check (opening_cash_paise >= 0),
  cash_sales_paise        bigint not null default 0 check (cash_sales_paise >= 0),
  cash_refunds_paise      bigint not null default 0 check (cash_refunds_paise >= 0),
  cash_expenses_paise     bigint not null default 0 check (cash_expenses_paise >= 0),
  expected_cash_paise     bigint not null,
  counted_cash_paise      bigint not null check (counted_cash_paise >= 0),
  difference_paise        bigint not null,
  upi_sales_paise         bigint not null default 0 check (upi_sales_paise >= 0),
  upi_verified_note       text,
  notes                   text,
  status                  text not null default 'closed' check (status in ('closed')),
  closed_at               timestamptz not null default now()
);

create table public.sync_outbox (
  id                uuid primary key,
  device_id         text not null,
  client_seq        bigint not null,
  idempotency_key   text not null unique,
  entity_type       text not null,
  operation         text not null,
  payload_json      jsonb not null,
  status            text not null default 'synced' check (status in ('pending', 'synced', 'failed')),
  error_message     text,
  created_at        timestamptz not null default now(),
  synced_at         timestamptz
);

create table public.audit_log (
  id                uuid primary key,
  actor_type        text not null check (actor_type in ('admin', 'customer', 'system')),
  actor_id          text,
  action            text not null,
  entity_type       text not null,
  entity_id         text not null,
  metadata          jsonb not null default '{}'::jsonb,
  created_at        timestamptz not null default now()
);

-- Public-safe view (accessible only to authenticated / server-side reads; anon uses server projection)
create view public.public_shop_info
with (security_invoker = true) as
select
  shop_name,
  tagline,
  logo_url,
  google_review_url,
  whatsapp_phone,
  instagram_url,
  sticker_board_size,
  default_reward_validity_days,
  privacy_notice_md
from public.shop_settings
where id = 1;
