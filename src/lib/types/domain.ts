export type GstMode = "regular" | "composition";
export type PriceTaxMode = "inclusive" | "exclusive";
export type PaymentMethod = "cash" | "upi";
export type ItemLabel = "bestseller" | "new" | "sold_out" | null;
export type DiscountType = "percent" | "flat" | "free_item";
export type OfferType =
  | "welcome"
  | "sticker_milestone"
  | "referral_referrer"
  | "bill_amount"
  | "birthday"
  | "custom";

export interface PublicShopInfo {
  shop_name: string;
  tagline: string | null;
  logo_url: string | null;
  google_review_url: string | null;
  whatsapp_phone: string | null;
  instagram_url: string | null;
  sticker_board_size: number;
  default_reward_validity_days: number;
  privacy_notice_md: string | null;
}

export interface ShopSettingsRecord extends PublicShopInfo {
  id: number;
  address_line: string | null;
  city: string | null;
  state_name: string | null;
  state_code: string | null;
  pincode: string | null;
  contact_phone: string | null;
  gstin: string | null;
  gst_mode: GstMode;
  price_tax_mode: PriceTaxMode;
  invoice_prefix: string;
  upi_id: string | null;
  upi_payee_name: string | null;
  shop_qr_token: string;
  min_bill_for_sticker_paise: number;
  checkin_expiry_minutes: number;
  low_stock_days_cover: number;
  opening_cash_default_paise: number;
  updated_at: string;
}

export interface FyBillCounterRecord {
  financial_year: string;
  last_bill_seq: number;
  last_token_date: string | null;
  last_token_number: number;
  updated_at: string;
}

export interface CustomerRecord {
  id: string;
  name: string;
  phone: string | null;
  birthday: string | null;
  channel: "web" | "keypad" | "card";
  has_web_login: boolean;
  consent_offers: boolean;
  consent_updated_at: string | null;
  referral_code: string;
  current_stickers: number;
  completed_boards: number;
  total_visits: number;
  total_spent_paise: number;
  last_visit_at: string | null;
  status: "active" | "merged" | "deleted";
  merged_into_customer_id: string | null;
  deletion_requested_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface CustomerCardRecord {
  id: string;
  customer_id: string;
  qr_token: string;
  status: "active" | "blocked" | "replaced";
  blocked_reason: string | null;
  issued_at: string;
  blocked_at: string | null;
}

export interface CheckInRecord {
  id: string;
  customer_id: string;
  source: "shop_qr" | "card_scan" | "manual";
  status: "waiting" | "billed" | "dismissed" | "expired";
  checked_in_at: string;
  expires_at: string;
  resolved_at: string | null;
  resolved_bill_id: string | null;
}

export interface CategoryRecord {
  id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface MenuItemRecord {
  id: string;
  category_id: string;
  name: string;
  description: string | null;
  photo_url: string | null;
  base_price_paise: number;
  hsn_sac_code: string | null;
  tax_rate_bps: number;
  label: ItemLabel;
  is_sold_out: boolean;
  is_active: boolean;
  sort_order: number;
  created_at?: string;
  updated_at?: string;
}

export interface ItemSizeRecord {
  id: string;
  menu_item_id: string;
  name: string;
  price_paise: number;
  is_default: boolean;
  sort_order: number;
  is_active: boolean;
}

export interface AddonRecord {
  id: string;
  name: string;
  price_paise: number;
  is_active: boolean;
  sort_order: number;
}

export interface MenuItemAddonRecord {
  key: string;
  menu_item_id: string;
  addon_id: string;
  price_override_paise: number | null;
}

export interface StockItemRecord {
  id: string;
  name: string;
  base_unit: "g" | "ml" | "piece";
  display_unit: "g" | "kg" | "ml" | "l" | "piece";
  current_qty: number;
  low_stock_qty: number;
  avg_cost_paise_per_unit: number;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface RecipeRecord {
  id: string;
  menu_item_id: string | null;
  size_id: string | null;
  addon_id: string | null;
  stock_item_id: string;
  qty_delta: number;
}

export interface OfferRuleRecord {
  id: string;
  name: string;
  offer_type: OfferType;
  discount_type: DiscountType;
  discount_value: number;
  min_bill_paise: number;
  max_discount_paise: number | null;
  validity_days: number;
  milestone_slot: number | null;
  eligible_menu_item_ids: string[] | null;
  birthday_days_before: number;
  birthday_days_after: number;
  priority: number;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  description: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface CouponBatchRecord {
  id: string;
  name: string;
  discount_type: "percent" | "flat";
  discount_value: number;
  min_bill_paise: number;
  max_discount_paise: number | null;
  quantity: number;
  expires_at: string;
  created_at: string;
}

export interface CouponRecord {
  id: string;
  batch_id: string | null;
  token: string;
  token_hash: string;
  label: string;
  discount_type: "percent" | "flat";
  discount_value: number;
  min_bill_paise: number;
  max_discount_paise: number | null;
  status: "unused" | "used" | "expired" | "disabled";
  expires_at: string;
  used_at: string | null;
  used_bill_id: string | null;
  max_uses?: number;
  used_count?: number;
  claimed_by_customer_id?: string | null;
  claimed_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CustomerMilestoneDto {
  slot: number;
  title: string;
  label: string;
  discount_type: DiscountType;
  discount_value: number;
}

export interface SavedCouponDto {
  id?: string;
  token: string;
  label: string;
  discount_type: "percent" | "flat";
  discount_value: number;
  min_bill_paise: number;
  max_discount_paise: number | null;
  status: "unused" | "used" | "expired" | "disabled";
  expires_at: string;
  used_at: string | null;
  max_uses?: number;
  used_count?: number;
  saved_at?: string;
}

export interface BillRecord {
  id: string;
  financial_year: string;
  bill_seq: number;
  bill_number: string;
  business_date: string;
  token_number: number;
  customer_id: string | null;
  check_in_id: string | null;
  status: "paid" | "cancelled";
  gst_mode: GstMode;
  price_tax_mode: PriceTaxMode;
  shop_name_snapshot: string;
  shop_address_snapshot: string | null;
  shop_gstin_snapshot: string | null;
  customer_name_snapshot: string | null;
  customer_phone_snapshot: string | null;
  subtotal_paise: number;
  discount_source_type: "reward" | "offer_rule" | "coupon" | "manual" | null;
  applied_reward_id: string | null;
  applied_offer_rule_id: string | null;
  applied_coupon_id: string | null;
  discount_label_snapshot: string | null;
  discount_paise: number;
  taxable_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  round_off_paise: number;
  total_paise: number;
  whatsapp_status: "pending" | "opened" | "skipped" | "no_phone";
  whatsapp_opened_at: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  cancel_juice_already_made: boolean | null;
  cancel_flagged_review: boolean;
  device_id: string;
  paid_at: string;
  created_at: string;
  updated_at: string;
}

export interface BillLineRecord {
  id: string;
  bill_id: string;
  menu_item_id: string | null;
  size_id: string | null;
  item_name_snapshot: string;
  size_name_snapshot: string | null;
  hsn_sac_snapshot: string | null;
  tax_rate_bps_snapshot: number;
  quantity: number;
  unit_price_paise: number;
  addons_total_paise: number;
  line_subtotal_paise: number;
  line_discount_paise: number;
  line_taxable_paise: number;
  line_cgst_paise: number;
  line_sgst_paise: number;
  line_total_paise: number;
  est_cogs_paise: number;
  sort_order: number;
}

export interface BillLineAddonRecord {
  id: string;
  bill_line_id: string;
  addon_id: string | null;
  addon_name_snapshot: string;
  unit_price_paise: number;
}

export interface PaymentRecord {
  id: string;
  bill_id: string;
  direction: "in" | "out";
  method: PaymentMethod;
  amount_paise: number;
  cash_received_paise: number | null;
  change_paise: number | null;
  upi_ref_note: string | null;
  business_date: string;
  confirmed_at: string;
}

export interface ReferralRecord {
  id: string;
  referrer_customer_id: string;
  referred_customer_id: string;
  channel: "scan" | "share";
  status: "joined" | "converted" | "revoked";
  qualifying_bill_id: string | null;
  converted_at: string | null;
  created_at: string;
}

export interface RewardRecord {
  id: string;
  customer_id: string;
  offer_rule_id: string | null;
  source_type: "welcome" | "sticker_milestone" | "referral" | "birthday" | "manual";
  source_bill_id: string | null;
  referral_id: string | null;
  milestone_slot: number | null;
  birthday_year: number | null;
  title: string;
  conditions_text: string;
  discount_type: DiscountType;
  discount_value: number;
  min_bill_paise: number;
  max_discount_paise: number | null;
  eligible_menu_item_ids: string[] | null;
  status: "ready" | "used" | "expired" | "revoked";
  flagged_after_source_cancel: boolean;
  issued_at: string;
  expires_at: string;
  used_bill_id: string | null;
  used_at: string | null;
  revoked_reason: string | null;
  updated_at: string;
}

export interface StickerEventRecord {
  id: string;
  customer_id: string;
  bill_id: string;
  event_type: "earn" | "reverse";
  delta: 1 | -1;
  board_number: number;
  slot_number: number;
  seen_by_customer: boolean;
  created_at: string;
}

export interface SupplierRecord {
  id: string;
  name: string;
  phone: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface PurchaseRecord {
  id: string;
  stock_item_id: string;
  supplier_id: string | null;
  receipt_ref: string | null;
  qty_base_unit: number;
  total_cost_paise: number;
  unit_cost_paise: number;
  purchase_date: string;
  notes: string | null;
  created_at: string;
}

export interface StockMovementRecord {
  id: string;
  stock_item_id: string;
  movement_type: "purchase" | "sale" | "cancellation_reversal" | "wastage" | "adjustment" | "opening";
  qty_delta: number;
  cost_delta_paise: number;
  avg_cost_snapshot: number;
  bill_id: string | null;
  bill_line_id: string | null;
  purchase_id: string | null;
  reason: string | null;
  business_date: string;
  created_at: string;
}

export interface MessageTemplateRecord {
  id: string;
  name: string;
  body: string;
  category: "bill" | "offer" | "reminder" | "birthday";
  is_active: boolean;
  updated_at: string;
}

export interface MessageLogRecord {
  id: string;
  customer_id: string;
  template_id: string | null;
  bill_id: string | null;
  audience_key: string | null;
  message_text: string;
  status: "opened" | "skipped";
  opened_at: string;
}

export interface ExpenseRecord {
  id: string;
  business_date: string;
  category: string;
  amount_paise: number;
  method: PaymentMethod;
  note: string;
  created_at: string;
}

export interface DayClosingRecord {
  id: string;
  business_date: string;
  opening_cash_paise: number;
  cash_sales_paise: number;
  cash_refunds_paise: number;
  cash_expenses_paise: number;
  expected_cash_paise: number;
  counted_cash_paise: number;
  difference_paise: number;
  upi_sales_paise: number;
  upi_verified_note: string | null;
  notes: string | null;
  status: "closed";
  closed_at: string;
}

export interface AuditLogRecord {
  id: string;
  actor_type: "admin" | "customer" | "system";
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface SyncOutboxRecord {
  id: string;
  device_id: string;
  client_seq: number;
  idempotency_key: string;
  entity_type: string;
  operation: string;
  payload_json: string;
  status: "pending" | "synced" | "failed";
  error_message: string | null;
  created_at: string;
  synced_at: string | null;
}

export interface CartLine {
  uid: string;
  menuItemId: string;
  menuItemName: string;
  sizeId: string | null;
  sizeName: string | null;
  hsnSacCode: string | null;
  taxRateBps: number;
  unitBasePricePaise: number;
  addons: Array<{ addonId: string; name: string; pricePaise: number }>;
  quantity: number;
}

export interface DraftCartRecord {
  id: string;
  label: string;
  customer_id: string | null;
  customer_name: string | null;
  check_in_id: string | null;
  items_json: string;
  coupon_id: string | null;
  selected_discount_override_json: string | null;
  updated_at: string;
}
