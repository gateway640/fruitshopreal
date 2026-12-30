import type { JuicePosLocalDb } from "./db";
import { randomTokenHex } from "./crypto-local";

/**
 * Seeds the local IndexedDB catalog with the exact same sample data as supabase/seed.sql
 * ONLY when local storage is completely empty (e.g., fresh offline dev run).
 * Never overwrites synced live records.
 */
export async function ensureLocalSeedData(db: JuicePosLocalDb): Promise<void> {
  const existingSettings = await db.shop_settings.get(1);
  if (existingSettings) {
    // Gently upgrade legacy default branding without overwriting custom user names/logos
    const legacyNames = new Set(["FreshSip Juice Bar", "Fresh Juice Point"]);
    const needsNameUpgrade = legacyNames.has(existingSettings.shop_name);
    const needsUpiUpgrade = existingSettings.upi_payee_name ? legacyNames.has(existingSettings.upi_payee_name) : false;
    const needsLogoUpgrade = !existingSettings.logo_url;
    if (needsNameUpgrade || needsUpiUpgrade || needsLogoUpgrade) {
      await db.shop_settings.update(1, {
        ...(needsNameUpgrade ? { shop_name: "Sip n Smile" } : {}),
        ...(needsUpiUpgrade ? { upi_payee_name: "Sip n Smile" } : {}),
        ...(needsLogoUpgrade ? { logo_url: "/logo.png" } : {}),
      });
    }
    return;
  }

  const now = new Date().toISOString();

  await db.transaction(
    "rw",
    [
      db.shop_settings,
      db.categories,
      db.stock_items,
      db.menu_items,
      db.item_sizes,
      db.addons,
      db.menu_item_addons,
      db.recipes,
      db.offer_rules,
      db.suppliers,
      db.message_templates,
    ],
    async () => {
      const again = await db.shop_settings.get(1);
      if (again) return;

      await db.shop_settings.put({
        id: 1,
        shop_name: "Sip n Smile",
        tagline: "Pressed fresh every glass",
        logo_url: "/logo.png",
        address_line: null,
        city: null,
        state_name: null,
        state_code: null,
        pincode: null,
        contact_phone: null,
        whatsapp_phone: null,
        gstin: null,
        gst_mode: "composition",
        price_tax_mode: "inclusive",
        invoice_prefix: "FJ",
        upi_id: null,
        upi_payee_name: "Sip n Smile",
        google_review_url: null,
        instagram_url: null,
        shop_qr_token: `shop_${randomTokenHex(16)}`,
        sticker_board_size: 10,
        default_reward_validity_days: 30,
        min_bill_for_sticker_paise: 0,
        checkin_expiry_minutes: 120,
        low_stock_days_cover: 2,
        opening_cash_default_paise: 50000,
        privacy_notice_md:
          "We store your name, mobile number, optional birthday, and visit history only to manage your loyalty stickers, rewards, and GST bills. Offer messages are sent only if you opt in, and you can turn them off or request account deletion at any time. Tax records are retained as required by law.",
        updated_at: now,
      });

      await db.categories.bulkPut([
        { id: "01940000-0000-7000-8000-000000000101", name: "Fresh Juices", sort_order: 1, is_active: true },
        { id: "01940000-0000-7000-8000-000000000102", name: "Shakes", sort_order: 2, is_active: true },
        { id: "01940000-0000-7000-8000-000000000103", name: "Fruit Bowls", sort_order: 3, is_active: true },
        { id: "01940000-0000-7000-8000-000000000104", name: "Coolers", sort_order: 4, is_active: true },
      ]);

      await db.stock_items.bulkPut([
        { id: "01940000-0000-7000-8000-000000000201", name: "Mango (whole)", base_unit: "g", display_unit: "kg", current_qty: 10000, low_stock_qty: 6000, avg_cost_paise_per_unit: 10, is_active: true },
        { id: "01940000-0000-7000-8000-000000000202", name: "Sweet Lime (whole)", base_unit: "g", display_unit: "kg", current_qty: 8000, low_stock_qty: 3000, avg_cost_paise_per_unit: 6, is_active: true },
        { id: "01940000-0000-7000-8000-000000000203", name: "Watermelon (whole)", base_unit: "g", display_unit: "kg", current_qty: 12000, low_stock_qty: 4000, avg_cost_paise_per_unit: 3.5, is_active: true },
        { id: "01940000-0000-7000-8000-000000000204", name: "Banana (whole)", base_unit: "g", display_unit: "kg", current_qty: 5000, low_stock_qty: 2000, avg_cost_paise_per_unit: 5, is_active: true },
        { id: "01940000-0000-7000-8000-000000000205", name: "Milk", base_unit: "ml", display_unit: "l", current_qty: 6000, low_stock_qty: 2000, avg_cost_paise_per_unit: 6, is_active: true },
        { id: "01940000-0000-7000-8000-000000000206", name: "Sugar", base_unit: "g", display_unit: "kg", current_qty: 5000, low_stock_qty: 1500, avg_cost_paise_per_unit: 4.5, is_active: true },
        { id: "01940000-0000-7000-8000-000000000207", name: "Ice", base_unit: "g", display_unit: "kg", current_qty: 10000, low_stock_qty: 3000, avg_cost_paise_per_unit: 2, is_active: true },
        { id: "01940000-0000-7000-8000-000000000208", name: "Cup & Straw", base_unit: "piece", display_unit: "piece", current_qty: 300, low_stock_qty: 80, avg_cost_paise_per_unit: 300, is_active: true },
      ]);

      await db.menu_items.bulkPut([
        { id: "01940000-0000-7000-8000-000000000301", category_id: "01940000-0000-7000-8000-000000000101", name: "Mango Juice", description: "Thick Alphonso-style fresh mango juice", photo_url: null, base_price_paise: 8000, hsn_sac_code: "2009", tax_rate_bps: 500, label: "bestseller", is_sold_out: false, is_active: true, sort_order: 1 },
        { id: "01940000-0000-7000-8000-000000000302", category_id: "01940000-0000-7000-8000-000000000101", name: "Sweet Lime Juice", description: "Refreshing freshly pressed mosambi juice", photo_url: null, base_price_paise: 6000, hsn_sac_code: "2009", tax_rate_bps: 500, label: null, is_sold_out: false, is_active: true, sort_order: 2 },
        { id: "01940000-0000-7000-8000-000000000303", category_id: "01940000-0000-7000-8000-000000000101", name: "Watermelon Juice", description: "Chilled ruby watermelon press", photo_url: null, base_price_paise: 5000, hsn_sac_code: "2009", tax_rate_bps: 500, label: "new", is_sold_out: false, is_active: true, sort_order: 3 },
        { id: "01940000-0000-7000-8000-000000000304", category_id: "01940000-0000-7000-8000-000000000102", name: "Banana Milkshake", description: "Creamy ripe banana blended with chilled milk", photo_url: null, base_price_paise: 7000, hsn_sac_code: "2202", tax_rate_bps: 500, label: "bestseller", is_sold_out: false, is_active: true, sort_order: 1 },
        { id: "01940000-0000-7000-8000-000000000305", category_id: "01940000-0000-7000-8000-000000000102", name: "Mango Shake", description: "Rich mango and milk summer classic", photo_url: null, base_price_paise: 9000, hsn_sac_code: "2202", tax_rate_bps: 500, label: null, is_sold_out: false, is_active: true, sort_order: 2 },
        { id: "01940000-0000-7000-8000-000000000306", category_id: "01940000-0000-7000-8000-000000000103", name: "Seasonal Fruit Bowl", description: "Freshly cut mango, banana and watermelon", photo_url: null, base_price_paise: 10000, hsn_sac_code: "0810", tax_rate_bps: 0, label: "new", is_sold_out: false, is_active: true, sort_order: 1 },
        { id: "01940000-0000-7000-8000-000000000307", category_id: "01940000-0000-7000-8000-000000000104", name: "Mint Lime Cooler", description: "Zesty lime, chilled soda and fresh mint", photo_url: null, base_price_paise: 5000, hsn_sac_code: "2202", tax_rate_bps: 500, label: null, is_sold_out: false, is_active: true, sort_order: 1 },
      ]);

      await db.item_sizes.bulkPut([
        { id: "01940000-0000-7000-8000-000000000401", menu_item_id: "01940000-0000-7000-8000-000000000301", name: "Regular", price_paise: 8000, is_default: true, sort_order: 1, is_active: true },
        { id: "01940000-0000-7000-8000-000000000402", menu_item_id: "01940000-0000-7000-8000-000000000301", name: "Large", price_paise: 11000, is_default: false, sort_order: 2, is_active: true },
        { id: "01940000-0000-7000-8000-000000000403", menu_item_id: "01940000-0000-7000-8000-000000000302", name: "Regular", price_paise: 6000, is_default: true, sort_order: 1, is_active: true },
        { id: "01940000-0000-7000-8000-000000000404", menu_item_id: "01940000-0000-7000-8000-000000000302", name: "Large", price_paise: 8500, is_default: false, sort_order: 2, is_active: true },
        { id: "01940000-0000-7000-8000-000000000405", menu_item_id: "01940000-0000-7000-8000-000000000303", name: "Regular", price_paise: 5000, is_default: true, sort_order: 1, is_active: true },
        { id: "01940000-0000-7000-8000-000000000406", menu_item_id: "01940000-0000-7000-8000-000000000304", name: "Regular", price_paise: 7000, is_default: true, sort_order: 1, is_active: true },
        { id: "01940000-0000-7000-8000-000000000407", menu_item_id: "01940000-0000-7000-8000-000000000305", name: "Regular", price_paise: 9000, is_default: true, sort_order: 1, is_active: true },
      ]);

      await db.addons.bulkPut([
        { id: "01940000-0000-7000-8000-000000000501", name: "Less sugar", price_paise: 0, is_active: true, sort_order: 1 },
        { id: "01940000-0000-7000-8000-000000000502", name: "No ice", price_paise: 0, is_active: true, sort_order: 2 },
        { id: "01940000-0000-7000-8000-000000000503", name: "Extra mango scoop", price_paise: 2000, is_active: true, sort_order: 3 },
      ]);

      await db.menu_item_addons.bulkPut([
        { key: "01940000-0000-7000-8000-000000000301:01940000-0000-7000-8000-000000000501", menu_item_id: "01940000-0000-7000-8000-000000000301", addon_id: "01940000-0000-7000-8000-000000000501", price_override_paise: null },
        { key: "01940000-0000-7000-8000-000000000301:01940000-0000-7000-8000-000000000502", menu_item_id: "01940000-0000-7000-8000-000000000301", addon_id: "01940000-0000-7000-8000-000000000502", price_override_paise: null },
        { key: "01940000-0000-7000-8000-000000000301:01940000-0000-7000-8000-000000000503", menu_item_id: "01940000-0000-7000-8000-000000000301", addon_id: "01940000-0000-7000-8000-000000000503", price_override_paise: null },
        { key: "01940000-0000-7000-8000-000000000302:01940000-0000-7000-8000-000000000501", menu_item_id: "01940000-0000-7000-8000-000000000302", addon_id: "01940000-0000-7000-8000-000000000501", price_override_paise: null },
        { key: "01940000-0000-7000-8000-000000000302:01940000-0000-7000-8000-000000000502", menu_item_id: "01940000-0000-7000-8000-000000000302", addon_id: "01940000-0000-7000-8000-000000000502", price_override_paise: null },
      ]);

      await db.recipes.bulkPut([
        { id: "01940000-0000-7000-8000-000000000601", menu_item_id: "01940000-0000-7000-8000-000000000301", size_id: "01940000-0000-7000-8000-000000000401", addon_id: null, stock_item_id: "01940000-0000-7000-8000-000000000201", qty_delta: 200 },
        { id: "01940000-0000-7000-8000-000000000602", menu_item_id: "01940000-0000-7000-8000-000000000301", size_id: "01940000-0000-7000-8000-000000000401", addon_id: null, stock_item_id: "01940000-0000-7000-8000-000000000206", qty_delta: 20 },
        { id: "01940000-0000-7000-8000-000000000603", menu_item_id: "01940000-0000-7000-8000-000000000301", size_id: "01940000-0000-7000-8000-000000000401", addon_id: null, stock_item_id: "01940000-0000-7000-8000-000000000208", qty_delta: 1 },
        { id: "01940000-0000-7000-8000-000000000604", menu_item_id: "01940000-0000-7000-8000-000000000301", size_id: "01940000-0000-7000-8000-000000000402", addon_id: null, stock_item_id: "01940000-0000-7000-8000-000000000201", qty_delta: 300 },
        { id: "01940000-0000-7000-8000-000000000605", menu_item_id: "01940000-0000-7000-8000-000000000301", size_id: "01940000-0000-7000-8000-000000000402", addon_id: null, stock_item_id: "01940000-0000-7000-8000-000000000206", qty_delta: 30 },
        { id: "01940000-0000-7000-8000-000000000606", menu_item_id: "01940000-0000-7000-8000-000000000301", size_id: "01940000-0000-7000-8000-000000000402", addon_id: null, stock_item_id: "01940000-0000-7000-8000-000000000208", qty_delta: 1 },
        { id: "01940000-0000-7000-8000-000000000607", menu_item_id: "01940000-0000-7000-8000-000000000302", size_id: "01940000-0000-7000-8000-000000000403", addon_id: null, stock_item_id: "01940000-0000-7000-8000-000000000202", qty_delta: 250 },
        { id: "01940000-0000-7000-8000-000000000608", menu_item_id: "01940000-0000-7000-8000-000000000302", size_id: "01940000-0000-7000-8000-000000000403", addon_id: null, stock_item_id: "01940000-0000-7000-8000-000000000206", qty_delta: 15 },
        { id: "01940000-0000-7000-8000-000000000609", menu_item_id: "01940000-0000-7000-8000-000000000302", size_id: "01940000-0000-7000-8000-000000000403", addon_id: null, stock_item_id: "01940000-0000-7000-8000-000000000208", qty_delta: 1 },
        { id: "01940000-0000-7000-8000-000000000610", menu_item_id: "01940000-0000-7000-8000-000000000303", size_id: "01940000-0000-7000-8000-000000000405", addon_id: null, stock_item_id: "01940000-0000-7000-8000-000000000203", qty_delta: 350 },
        { id: "01940000-0000-7000-8000-000000000611", menu_item_id: "01940000-0000-7000-8000-000000000303", size_id: "01940000-0000-7000-8000-000000000405", addon_id: null, stock_item_id: "01940000-0000-7000-8000-000000000208", qty_delta: 1 },
        { id: "01940000-0000-7000-8000-000000000612", menu_item_id: null, size_id: null, addon_id: "01940000-0000-7000-8000-000000000501", stock_item_id: "01940000-0000-7000-8000-000000000206", qty_delta: -10 },
        { id: "01940000-0000-7000-8000-000000000613", menu_item_id: null, size_id: null, addon_id: "01940000-0000-7000-8000-000000000503", stock_item_id: "01940000-0000-7000-8000-000000000201", qty_delta: 50 },
      ]);

      await db.offer_rules.bulkPut([
        { id: "01940000-0000-7000-8000-000000000701", name: "Welcome 10% Off", offer_type: "welcome", discount_type: "percent", discount_value: 1000, min_bill_paise: 0, max_discount_paise: 10000, validity_days: 30, milestone_slot: null, eligible_menu_item_ids: null, birthday_days_before: 0, birthday_days_after: 7, priority: 10, is_active: true, starts_at: null, ends_at: null, description: "10% off your first visit (up to ₹100)" },
        { id: "01940000-0000-7000-8000-000000000702", name: "5th Sticker: 10% Off", offer_type: "sticker_milestone", discount_type: "percent", discount_value: 1000, min_bill_paise: 0, max_discount_paise: 10000, validity_days: 30, milestone_slot: 5, eligible_menu_item_ids: null, birthday_days_before: 0, birthday_days_after: 7, priority: 20, is_active: true, starts_at: null, ends_at: null, description: "10% off next bill after 5 visits (up to ₹100)" },
        { id: "01940000-0000-7000-8000-000000000703", name: "10th Sticker: Free Juice", offer_type: "sticker_milestone", discount_type: "free_item", discount_value: 1, min_bill_paise: 0, max_discount_paise: 10000, validity_days: 30, milestone_slot: 10, eligible_menu_item_ids: null, birthday_days_before: 0, birthday_days_after: 7, priority: 30, is_active: true, starts_at: null, ends_at: null, description: "One free juice up to ₹100 after 10 visits" },
        { id: "01940000-0000-7000-8000-000000000704", name: "Referral Thank You 10%", offer_type: "referral_referrer", discount_type: "percent", discount_value: 1000, min_bill_paise: 0, max_discount_paise: 10000, validity_days: 30, milestone_slot: null, eligible_menu_item_ids: null, birthday_days_before: 0, birthday_days_after: 7, priority: 20, is_active: true, starts_at: null, ends_at: null, description: "10% off unlocked after your friend's first paid bill" },
        { id: "01940000-0000-7000-8000-000000000705", name: "20% Off Above ₹200", offer_type: "bill_amount", discount_type: "percent", discount_value: 2000, min_bill_paise: 20000, max_discount_paise: 20000, validity_days: 365, milestone_slot: null, eligible_menu_item_ids: null, birthday_days_before: 0, birthday_days_after: 7, priority: 25, is_active: true, starts_at: null, ends_at: null, description: "20% off bills of ₹200 or more (up to ₹200)" },
        { id: "01940000-0000-7000-8000-000000000706", name: "Birthday Treat 15% Off", offer_type: "birthday", discount_type: "percent", discount_value: 1500, min_bill_paise: 0, max_discount_paise: 10000, validity_days: 7, milestone_slot: null, eligible_menu_item_ids: null, birthday_days_before: 0, birthday_days_after: 7, priority: 22, is_active: true, starts_at: null, ends_at: null, description: "15% off during your birthday week" },
      ]);

      await db.suppliers.bulkPut([
        { id: "01940000-0000-7000-8000-000000000801", name: "Koyambedu Fresh Mandi", phone: null, notes: "Daily morning fruit supply", is_active: true, created_at: now, updated_at: now },
        { id: "01940000-0000-7000-8000-000000000802", name: "Local Dairy & Cups", phone: null, notes: "Milk, sugar, cups and straws", is_active: true, created_at: now, updated_at: now },
      ]);

      await db.message_templates.bulkPut([
        { id: "01940000-0000-7000-8000-000000000901", name: "We Miss You", body: "Hi {{name}}! It's been a while since your last glass at {{shop_name}}. Drop by soon — {{offer}} awaits you! Reply STOP to opt out.", category: "reminder", is_active: true, updated_at: now },
        { id: "01940000-0000-7000-8000-000000000902", name: "One Sticker Short", body: "Hi {{name}}! You are just {{stickers_left}} visit away from unlocking your next reward at {{shop_name}}! Reply STOP to opt out.", category: "reminder", is_active: true, updated_at: now },
        { id: "01940000-0000-7000-8000-000000000903", name: "Birthday Special", body: "Happy Birthday {{name}}! Celebrate with us at {{shop_name}} — {{offer}}. Reply STOP to opt out.", category: "birthday", is_active: true, updated_at: now },
      ]);
    }
  );
}
