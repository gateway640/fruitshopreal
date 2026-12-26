import Dexie, { type Table } from "dexie";
import type {
  AddonRecord,
  AuditLogRecord,
  BillLineAddonRecord,
  BillLineRecord,
  BillRecord,
  CategoryRecord,
  CheckInRecord,
  CouponBatchRecord,
  CouponRecord,
  CustomerCardRecord,
  CustomerRecord,
  DayClosingRecord,
  DraftCartRecord,
  ExpenseRecord,
  FyBillCounterRecord,
  ItemSizeRecord,
  MenuItemAddonRecord,
  MenuItemRecord,
  MessageLogRecord,
  MessageTemplateRecord,
  OfferRuleRecord,
  PaymentRecord,
  PurchaseRecord,
  RecipeRecord,
  ReferralRecord,
  RewardRecord,
  ShopSettingsRecord,
  StickerEventRecord,
  StockItemRecord,
  StockMovementRecord,
  SupplierRecord,
  SyncOutboxRecord,
} from "@/lib/types/domain";

export class JuicePosLocalDb extends Dexie {
  shop_settings!: Table<ShopSettingsRecord, number>;
  fy_bill_counters!: Table<FyBillCounterRecord, string>;
  customers!: Table<CustomerRecord, string>;
  customer_cards!: Table<CustomerCardRecord, string>;
  check_ins!: Table<CheckInRecord, string>;
  categories!: Table<CategoryRecord, string>;
  menu_items!: Table<MenuItemRecord, string>;
  item_sizes!: Table<ItemSizeRecord, string>;
  addons!: Table<AddonRecord, string>;
  menu_item_addons!: Table<MenuItemAddonRecord, string>;
  stock_items!: Table<StockItemRecord, string>;
  recipes!: Table<RecipeRecord, string>;
  offer_rules!: Table<OfferRuleRecord, string>;
  coupon_batches!: Table<CouponBatchRecord, string>;
  coupons!: Table<CouponRecord, string>;
  bills!: Table<BillRecord, string>;
  bill_lines!: Table<BillLineRecord, string>;
  bill_line_addons!: Table<BillLineAddonRecord, string>;
  payments!: Table<PaymentRecord, string>;
  referrals!: Table<ReferralRecord, string>;
  rewards!: Table<RewardRecord, string>;
  sticker_events!: Table<StickerEventRecord, string>;
  suppliers!: Table<SupplierRecord, string>;
  purchases!: Table<PurchaseRecord, string>;
  stock_movements!: Table<StockMovementRecord, string>;
  message_templates!: Table<MessageTemplateRecord, string>;
  message_log!: Table<MessageLogRecord, string>;
  expenses!: Table<ExpenseRecord, string>;
  day_closings!: Table<DayClosingRecord, string>;
  audit_log!: Table<AuditLogRecord, string>;
  draft_carts!: Table<DraftCartRecord, string>;
  sync_outbox!: Table<SyncOutboxRecord, string>;
  sync_meta!: Table<{ key: string; value: string }, string>;

  constructor() {
    super("fruitshop_pos_v1");

    this.version(1).stores({
      categories: "id, sort_order, is_active",
      menu_items: "id, category_id, is_active, is_sold_out, sort_order",
      draft_carts: "id, updated_at",
      sync_outbox: "id, &idempotency_key, status, client_seq",
      sync_meta: "key",
    });

    this.version(2).stores({
      shop_settings: "id",
      fy_bill_counters: "financial_year",
      customers: "id, phone, referral_code, status, name",
      customer_cards: "id, customer_id, &qr_token, status",
      check_ins: "id, customer_id, status, checked_in_at",
      categories: "id, sort_order, is_active",
      menu_items: "id, category_id, is_active, is_sold_out, sort_order",
      item_sizes: "id, menu_item_id, sort_order",
      addons: "id, sort_order, is_active",
      menu_item_addons: "key, menu_item_id, addon_id",
      stock_items: "id, name, is_active",
      recipes: "id, menu_item_id, size_id, addon_id, stock_item_id",
      offer_rules: "id, offer_type, is_active, milestone_slot",
      coupon_batches: "id, created_at",
      coupons: "id, batch_id, &token, &token_hash, status, expires_at",
      bills: "id, financial_year, bill_number, business_date, customer_id, status, whatsapp_status, paid_at",
      bill_lines: "id, bill_id, menu_item_id",
      bill_line_addons: "id, bill_line_id",
      payments: "id, bill_id, business_date, method, direction",
      referrals: "id, referrer_customer_id, &referred_customer_id, status",
      rewards: "id, customer_id, status, expires_at, source_bill_id, referral_id",
      sticker_events: "id, customer_id, bill_id, event_type",
      suppliers: "id, name, is_active",
      purchases: "id, stock_item_id, supplier_id, purchase_date",
      stock_movements: "id, stock_item_id, movement_type, bill_id, business_date, created_at",
      message_templates: "id, category, is_active",
      message_log: "id, customer_id, opened_at",
      expenses: "id, business_date, method",
      day_closings: "id, &business_date",
      audit_log: "id, entity_type, entity_id, created_at",
      draft_carts: "id, updated_at",
      sync_outbox: "id, &idempotency_key, status, client_seq",
      sync_meta: "key",
    });

    this.version(3).stores({
      coupons: "id, batch_id, &token, &token_hash, status, expires_at, created_at",
    });
  }
}

let dbInstance: JuicePosLocalDb | null = null;

export function getPosLocalDb(): JuicePosLocalDb {
  if (!dbInstance) {
    dbInstance = new JuicePosLocalDb();
  }
  return dbInstance;
}
