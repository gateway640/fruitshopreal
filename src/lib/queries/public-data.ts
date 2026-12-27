import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseAdminEnv } from "@/lib/auth/customer-session";
import type { PublicShopInfo } from "@/lib/types/domain";

export const DEFAULT_PUBLIC_SHOP_INFO: PublicShopInfo = {
  shop_name: "Fresh Juice Point",
  tagline: "Pressed fresh every glass",
  logo_url: "/logo.png",
  google_review_url: null,
  whatsapp_phone: null,
  instagram_url: null,
  sticker_board_size: 10,
  default_reward_validity_days: 30,
  privacy_notice_md:
    "We store your name, mobile number, optional birthday, and visit history only to manage your loyalty stickers, rewards, and GST bills. Offer messages are sent only if you opt in, and you can turn them off or request account deletion at any time. Tax records are retained as required by law.",
};

export async function getPublicShopInfo(): Promise<PublicShopInfo> {
  if (!hasSupabaseAdminEnv()) return DEFAULT_PUBLIC_SHOP_INFO;
  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("public_shop_info")
      .select("*")
      .maybeSingle();
    if (error || !data) return DEFAULT_PUBLIC_SHOP_INFO;
    return data as PublicShopInfo;
  } catch {
    return DEFAULT_PUBLIC_SHOP_INFO;
  }
}

export interface CustomerMenuItemDto {
  id: string;
  category_id: string;
  category_name: string;
  name: string;
  description: string | null;
  photo_url: string | null;
  base_price_paise: number;
  label: "bestseller" | "new" | "sold_out" | null;
  is_sold_out: boolean;
  sizes: Array<{ id: string; name: string; price_paise: number; is_default: boolean }>;
  addons: Array<{ id: string; name: string; price_paise: number }>;
}

const FALLBACK_CATEGORIES = [
  { id: "01940000-0000-7000-8000-000000000101", name: "Fresh Juices", sort_order: 1 },
  { id: "01940000-0000-7000-8000-000000000102", name: "Shakes", sort_order: 2 },
  { id: "01940000-0000-7000-8000-000000000103", name: "Fruit Bowls", sort_order: 3 },
  { id: "01940000-0000-7000-8000-000000000104", name: "Coolers", sort_order: 4 },
];

const FALLBACK_ITEMS: CustomerMenuItemDto[] = [
  {
    id: "01940000-0000-7000-8000-000000000301",
    category_id: "01940000-0000-7000-8000-000000000101",
    category_name: "Fresh Juices",
    name: "Mango Juice",
    description: "Thick Alphonso-style fresh mango juice",
    photo_url: null,
    base_price_paise: 8000,
    label: "bestseller",
    is_sold_out: false,
    sizes: [
      { id: "01940000-0000-7000-8000-000000000401", name: "Regular", price_paise: 8000, is_default: true },
      { id: "01940000-0000-7000-8000-000000000402", name: "Large", price_paise: 11000, is_default: false },
    ],
    addons: [
      { id: "01940000-0000-7000-8000-000000000501", name: "Less sugar", price_paise: 0 },
      { id: "01940000-0000-7000-8000-000000000502", name: "No ice", price_paise: 0 },
      { id: "01940000-0000-7000-8000-000000000503", name: "Extra mango scoop", price_paise: 2000 },
    ],
  },
  {
    id: "01940000-0000-7000-8000-000000000302",
    category_id: "01940000-0000-7000-8000-000000000101",
    category_name: "Fresh Juices",
    name: "Sweet Lime Juice",
    description: "Refreshing freshly pressed mosambi juice",
    photo_url: null,
    base_price_paise: 6000,
    label: null,
    is_sold_out: false,
    sizes: [
      { id: "01940000-0000-7000-8000-000000000403", name: "Regular", price_paise: 6000, is_default: true },
      { id: "01940000-0000-7000-8000-000000000404", name: "Large", price_paise: 8500, is_default: false },
    ],
    addons: [
      { id: "01940000-0000-7000-8000-000000000501", name: "Less sugar", price_paise: 0 },
      { id: "01940000-0000-7000-8000-000000000502", name: "No ice", price_paise: 0 },
    ],
  },
  {
    id: "01940000-0000-7000-8000-000000000303",
    category_id: "01940000-0000-7000-8000-000000000101",
    category_name: "Fresh Juices",
    name: "Watermelon Juice",
    description: "Chilled ruby watermelon press",
    photo_url: null,
    base_price_paise: 5000,
    label: "new",
    is_sold_out: false,
    sizes: [{ id: "01940000-0000-7000-8000-000000000405", name: "Regular", price_paise: 5000, is_default: true }],
    addons: [],
  },
  {
    id: "01940000-0000-7000-8000-000000000304",
    category_id: "01940000-0000-7000-8000-000000000102",
    category_name: "Shakes",
    name: "Banana Milkshake",
    description: "Creamy ripe banana blended with chilled milk",
    photo_url: null,
    base_price_paise: 7000,
    label: "bestseller",
    is_sold_out: false,
    sizes: [{ id: "01940000-0000-7000-8000-000000000406", name: "Regular", price_paise: 7000, is_default: true }],
    addons: [],
  },
  {
    id: "01940000-0000-7000-8000-000000000305",
    category_id: "01940000-0000-7000-8000-000000000102",
    category_name: "Shakes",
    name: "Mango Shake",
    description: "Rich mango and milk summer classic",
    photo_url: null,
    base_price_paise: 9000,
    label: null,
    is_sold_out: false,
    sizes: [{ id: "01940000-0000-7000-8000-000000000407", name: "Regular", price_paise: 9000, is_default: true }],
    addons: [],
  },
  {
    id: "01940000-0000-7000-8000-000000000306",
    category_id: "01940000-0000-7000-8000-000000000103",
    category_name: "Fruit Bowls",
    name: "Seasonal Fruit Bowl",
    description: "Freshly cut mango, banana and watermelon",
    photo_url: null,
    base_price_paise: 10000,
    label: "new",
    is_sold_out: false,
    sizes: [],
    addons: [],
  },
  {
    id: "01940000-0000-7000-8000-000000000307",
    category_id: "01940000-0000-7000-8000-000000000104",
    category_name: "Coolers",
    name: "Mint Lime Cooler",
    description: "Zesty lime, chilled soda and fresh mint",
    photo_url: null,
    base_price_paise: 5000,
    label: null,
    is_sold_out: false,
    sizes: [],
    addons: [],
  },
];

export async function getCustomerPublicMenu(): Promise<{
  categories: Array<{ id: string; name: string; sort_order: number }>;
  items: CustomerMenuItemDto[];
  source: "live" | "fallback";
}> {
  if (!hasSupabaseAdminEnv()) {
    return { categories: FALLBACK_CATEGORIES, items: FALLBACK_ITEMS, source: "fallback" };
  }
  try {
    const admin = createSupabaseAdminClient();
    const [{ data: cats }, { data: items }, { data: sizes }, { data: addons }, { data: links }] =
      await Promise.all([
        admin.from("categories").select("id, name, sort_order").eq("is_active", true).order("sort_order"),
        admin
          .from("menu_items")
          .select("id, category_id, name, description, photo_url, base_price_paise, label, is_sold_out, sort_order")
          .eq("is_active", true)
          .order("sort_order"),
        admin.from("item_sizes").select("id, menu_item_id, name, price_paise, is_default, sort_order").eq("is_active", true).order("sort_order"),
        admin.from("addons").select("id, name, price_paise").eq("is_active", true),
        admin.from("menu_item_addons").select("menu_item_id, addon_id, price_override_paise"),
      ]);

    if (!cats?.length || !items?.length) {
      return { categories: FALLBACK_CATEGORIES, items: FALLBACK_ITEMS, source: "fallback" };
    }

    const catMap = new Map(cats.map((c) => [c.id, c.name]));
    const addonMap = new Map((addons ?? []).map((a) => [a.id, a]));

    return {
      categories: cats,
      source: "live",
      items: items.map((item) => ({
        id: item.id,
        category_id: item.category_id,
        category_name: catMap.get(item.category_id) ?? "Menu",
        name: item.name,
        description: item.description,
        photo_url: item.photo_url,
        base_price_paise: item.base_price_paise,
        label: item.is_sold_out ? "sold_out" : (item.label as CustomerMenuItemDto["label"]),
        is_sold_out: item.is_sold_out,
        sizes: (sizes ?? [])
          .filter((s) => s.menu_item_id === item.id)
          .map((s) => ({ id: s.id, name: s.name, price_paise: s.price_paise, is_default: s.is_default })),
        addons: (links ?? [])
          .filter((l) => l.menu_item_id === item.id && addonMap.has(l.addon_id))
          .map((l) => {
            const a = addonMap.get(l.addon_id)!;
            return { id: a.id, name: a.name, price_paise: l.price_override_paise ?? a.price_paise };
          }),
      })),
    };
  } catch {
    return { categories: FALLBACK_CATEGORIES, items: FALLBACK_ITEMS, source: "fallback" };
  }
}
