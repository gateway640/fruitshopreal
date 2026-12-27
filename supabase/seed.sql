-- DEV-ONLY seed data for local/staging testing.
-- Safe to re-run (ON CONFLICT DO NOTHING). Replace shop details in Admin Settings before going live.

insert into public.shop_settings (
  id, shop_name, tagline, logo_url, gst_mode, price_tax_mode, invoice_prefix,
  shop_qr_token, sticker_board_size, default_reward_validity_days,
  min_bill_for_sticker_paise, checkin_expiry_minutes, low_stock_days_cover,
  opening_cash_default_paise, privacy_notice_md
) values (
  1,
  'Fresh Juice Point',
  'Pressed fresh every glass',
  '/logo.png',
  'composition',
  'inclusive',
  'FJ',
  'shop_' || encode(extensions.gen_random_bytes(16), 'hex'),
  10,
  30,
  0,
  120,
  2.00,
  50000,
  'We store your name, mobile number, optional birthday, and visit history only to manage your loyalty stickers, rewards, and GST bills. Offer messages are sent only if you opt in, and you can turn them off or request account deletion at any time. Tax records are retained as required by law.'
) on conflict (id) do nothing;

-- Categories
insert into public.categories (id, name, sort_order) values
  ('01940000-0000-7000-8000-000000000101', 'Fresh Juices', 1),
  ('01940000-0000-7000-8000-000000000102', 'Shakes',       2),
  ('01940000-0000-7000-8000-000000000103', 'Fruit Bowls',  3),
  ('01940000-0000-7000-8000-000000000104', 'Coolers',      4)
on conflict (id) do nothing;

-- Stock items (base units: g, ml, piece; avg_cost_paise_per_unit supports sub-paise precision)
insert into public.stock_items (id, name, base_unit, display_unit, current_qty, low_stock_qty, avg_cost_paise_per_unit) values
  ('01940000-0000-7000-8000-000000000201', 'Mango (whole)',      'g',     'kg',    10000.000, 6000.000,  10.0000), -- ₹100/kg
  ('01940000-0000-7000-8000-000000000202', 'Sweet Lime (whole)', 'g',     'kg',     8000.000, 3000.000,   6.0000), -- ₹60/kg
  ('01940000-0000-7000-8000-000000000203', 'Watermelon (whole)', 'g',     'kg',    12000.000, 4000.000,   3.5000), -- ₹35/kg
  ('01940000-0000-7000-8000-000000000204', 'Banana (whole)',     'g',     'kg',     5000.000, 2000.000,   5.0000), -- ₹50/kg
  ('01940000-0000-7000-8000-000000000205', 'Milk',               'ml',    'l',      6000.000, 2000.000,   6.0000), -- ₹60/l
  ('01940000-0000-7000-8000-000000000206', 'Sugar',              'g',     'kg',     5000.000, 1500.000,   4.5000), -- ₹45/kg
  ('01940000-0000-7000-8000-000000000207', 'Ice',                'g',     'kg',    10000.000, 3000.000,   2.0000), -- ₹20/kg
  ('01940000-0000-7000-8000-000000000208', 'Cup & Straw',        'piece', 'piece',   300.000,   80.000, 300.0000)  -- ₹3/pc
on conflict (id) do nothing;

-- Menu items (tax_rate_bps set per item — editable in Admin Menu; never hard-coded in app logic)
insert into public.menu_items (id, category_id, name, description, base_price_paise, hsn_sac_code, tax_rate_bps, label, sort_order) values
  ('01940000-0000-7000-8000-000000000301', '01940000-0000-7000-8000-000000000101', 'Mango Juice',      'Thick Alphonso-style fresh mango juice',      8000, '2009', 500, 'bestseller', 1),
  ('01940000-0000-7000-8000-000000000302', '01940000-0000-7000-8000-000000000101', 'Sweet Lime Juice', 'Refreshing freshly pressed mosambi juice',    6000, '2009', 500, null,         2),
  ('01940000-0000-7000-8000-000000000303', '01940000-0000-7000-8000-000000000101', 'Watermelon Juice', 'Chilled ruby watermelon press',               5000, '2009', 500, 'new',        3),
  ('01940000-0000-7000-8000-000000000304', '01940000-0000-7000-8000-000000000102', 'Banana Milkshake', 'Creamy ripe banana blended with chilled milk', 7000, '2202', 500, 'bestseller', 1),
  ('01940000-0000-7000-8000-000000000305', '01940000-0000-7000-8000-000000000102', 'Mango Shake',      'Rich mango and milk summer classic',          9000, '2202', 500, null,         2),
  ('01940000-0000-7000-8000-000000000306', '01940000-0000-7000-8000-000000000103', 'Seasonal Fruit Bowl', 'Freshly cut mango, banana and watermelon', 10000, '0810', 0,   'new',        1),
  ('01940000-0000-7000-8000-000000000307', '01940000-0000-7000-8000-000000000104', 'Mint Lime Cooler', 'Zesty lime, chilled soda and fresh mint',     5000, '2202', 500, null,         1)
on conflict (id) do nothing;

-- Sizes
insert into public.item_sizes (id, menu_item_id, name, price_paise, is_default, sort_order) values
  ('01940000-0000-7000-8000-000000000401', '01940000-0000-7000-8000-000000000301', 'Regular', 8000,  true,  1),
  ('01940000-0000-7000-8000-000000000402', '01940000-0000-7000-8000-000000000301', 'Large',   11000, false, 2),
  ('01940000-0000-7000-8000-000000000403', '01940000-0000-7000-8000-000000000302', 'Regular', 6000,  true,  1),
  ('01940000-0000-7000-8000-000000000404', '01940000-0000-7000-8000-000000000302', 'Large',   8500,  false, 2),
  ('01940000-0000-7000-8000-000000000405', '01940000-0000-7000-8000-000000000303', 'Regular', 5000,  true,  1),
  ('01940000-0000-7000-8000-000000000406', '01940000-0000-7000-8000-000000000304', 'Regular', 7000,  true,  1),
  ('01940000-0000-7000-8000-000000000407', '01940000-0000-7000-8000-000000000305', 'Regular', 9000,  true,  1)
on conflict (id) do nothing;

-- Add-ons
insert into public.addons (id, name, price_paise, sort_order) values
  ('01940000-0000-7000-8000-000000000501', 'Less sugar',        0,    1),
  ('01940000-0000-7000-8000-000000000502', 'No ice',            0,    2),
  ('01940000-0000-7000-8000-000000000503', 'Extra mango scoop', 2000, 3)
on conflict (id) do nothing;

-- Attach add-ons to Mango Juice & Sweet Lime
insert into public.menu_item_addons (menu_item_id, addon_id) values
  ('01940000-0000-7000-8000-000000000301', '01940000-0000-7000-8000-000000000501'),
  ('01940000-0000-7000-8000-000000000301', '01940000-0000-7000-8000-000000000502'),
  ('01940000-0000-7000-8000-000000000301', '01940000-0000-7000-8000-000000000503'),
  ('01940000-0000-7000-8000-000000000302', '01940000-0000-7000-8000-000000000501'),
  ('01940000-0000-7000-8000-000000000302', '01940000-0000-7000-8000-000000000502')
on conflict do nothing;

-- Recipes (Mango Juice Regular = 200g mango + 20g sugar + 1 cup = ₹23.90 COGS!)
insert into public.recipes (id, menu_item_id, size_id, addon_id, stock_item_id, qty_delta) values
  ('01940000-0000-7000-8000-000000000601', '01940000-0000-7000-8000-000000000301', '01940000-0000-7000-8000-000000000401', null, '01940000-0000-7000-8000-000000000201', 200.000),
  ('01940000-0000-7000-8000-000000000602', '01940000-0000-7000-8000-000000000301', '01940000-0000-7000-8000-000000000401', null, '01940000-0000-7000-8000-000000000206',  20.000),
  ('01940000-0000-7000-8000-000000000603', '01940000-0000-7000-8000-000000000301', '01940000-0000-7000-8000-000000000401', null, '01940000-0000-7000-8000-000000000208',   1.000),
  ('01940000-0000-7000-8000-000000000604', '01940000-0000-7000-8000-000000000301', '01940000-0000-7000-8000-000000000402', null, '01940000-0000-7000-8000-000000000201', 300.000),
  ('01940000-0000-7000-8000-000000000605', '01940000-0000-7000-8000-000000000301', '01940000-0000-7000-8000-000000000402', null, '01940000-0000-7000-8000-000000000206',  30.000),
  ('01940000-0000-7000-8000-000000000606', '01940000-0000-7000-8000-000000000301', '01940000-0000-7000-8000-000000000402', null, '01940000-0000-7000-8000-000000000208',   1.000),
  ('01940000-0000-7000-8000-000000000607', '01940000-0000-7000-8000-000000000302', '01940000-0000-7000-8000-000000000403', null, '01940000-0000-7000-8000-000000000202', 250.000),
  ('01940000-0000-7000-8000-000000000608', '01940000-0000-7000-8000-000000000302', '01940000-0000-7000-8000-000000000403', null, '01940000-0000-7000-8000-000000000206',  15.000),
  ('01940000-0000-7000-8000-000000000609', '01940000-0000-7000-8000-000000000302', '01940000-0000-7000-8000-000000000403', null, '01940000-0000-7000-8000-000000000208',   1.000),
  ('01940000-0000-7000-8000-000000000610', '01940000-0000-7000-8000-000000000303', '01940000-0000-7000-8000-000000000405', null, '01940000-0000-7000-8000-000000000203', 350.000),
  ('01940000-0000-7000-8000-000000000611', '01940000-0000-7000-8000-000000000303', '01940000-0000-7000-8000-000000000405', null, '01940000-0000-7000-8000-000000000208',   1.000),
  -- Add-on signed deltas
  ('01940000-0000-7000-8000-000000000612', null, null, '01940000-0000-7000-8000-000000000501', '01940000-0000-7000-8000-000000000206', -10.000),
  ('01940000-0000-7000-8000-000000000613', null, null, '01940000-0000-7000-8000-000000000503', '01940000-0000-7000-8000-000000000201',  50.000)
on conflict (id) do nothing;

-- Offer rules (all editable in Admin -> QR & Offers)
insert into public.offer_rules (id, name, offer_type, discount_type, discount_value, min_bill_paise, max_discount_paise, validity_days, milestone_slot, priority, description) values
  ('01940000-0000-7000-8000-000000000701', 'Welcome 10% Off',          'welcome',           'percent',   1000, 0,     10000, 30, null, 10, '10% off your first visit (up to ₹100)'),
  ('01940000-0000-7000-8000-000000000702', '5th Sticker: 10% Off',     'sticker_milestone', 'percent',   1000, 0,     10000, 30, 5,    20, '10% off next bill after 5 visits (up to ₹100)'),
  ('01940000-0000-7000-8000-000000000703', '10th Sticker: Free Juice', 'sticker_milestone', 'free_item', 1,    0,     10000, 30, 10,   30, 'One free juice up to ₹100 after 10 visits'),
  ('01940000-0000-7000-8000-000000000704', 'Referral Thank You 10%',   'referral_referrer', 'percent',   1000, 0,     10000, 30, null, 20, '10% off unlocked after your friend''s first paid bill'),
  ('01940000-0000-7000-8000-000000000705', '20% Off Above ₹200',       'bill_amount',       'percent',   2000, 20000, 20000, 365, null, 25, '20% off bills of ₹200 or more (up to ₹200)'),
  ('01940000-0000-7000-8000-000000000706', 'Birthday Treat 15% Off',   'birthday',          'percent',   1500, 0,     10000, 7,  null, 22, '15% off during your birthday week')
on conflict (id) do nothing;

-- Suppliers
insert into public.suppliers (id, name, phone, notes) values
  ('01940000-0000-7000-8000-000000000801', 'Koyambedu Fresh Mandi', null, 'Daily morning fruit supply'),
  ('01940000-0000-7000-8000-000000000802', 'Local Dairy & Cups',    null, 'Milk, sugar, cups and straws')
on conflict (id) do nothing;

-- Message templates
insert into public.message_templates (id, name, body, category) values
  ('01940000-0000-7000-8000-000000000901', 'We Miss You',        'Hi {{name}}! It''s been a while since your last glass at {{shop_name}}. Drop by soon — {{offer}} awaits you! Reply STOP to opt out.', 'reminder'),
  ('01940000-0000-7000-8000-000000000902', 'One Sticker Short',  'Hi {{name}}! You are just {{stickers_left}} visit away from unlocking your next reward at {{shop_name}}! Reply STOP to opt out.', 'reminder'),
  ('01940000-0000-7000-8000-000000000903', 'Birthday Special',   'Happy Birthday {{name}}! Celebrate with us at {{shop_name}} — {{offer}}. Reply STOP to opt out.', 'birthday')
on conflict (id) do nothing;
