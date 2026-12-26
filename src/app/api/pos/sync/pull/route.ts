import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/auth/admin-guard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET(req: Request) {
  const auth = await requireAdminUser();
  if (!auth.user) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const sinceRaw = new URL(req.url).searchParams.get("since");
  const since = sinceRaw
    ? new Date(Math.max(0, new Date(sinceRaw).getTime() - 2000)).toISOString()
    : null;

  const admin = createSupabaseAdminClient();
  const serverTime = new Date().toISOString();

  let custQ = admin.from("customers").select("*").order("updated_at", { ascending: true }).limit(500);
  let refQ = admin.from("referrals").select("*").limit(500);
  let rewQ = admin.from("rewards").select("*").limit(500);
  let couponQ = admin.from("coupons").select("*").limit(500);
  let catQ = admin.from("categories").select("*").order("sort_order");
  let menuQ = admin.from("menu_items").select("*").order("sort_order");
  const sizeQ = admin.from("item_sizes").select("*").order("sort_order");
  let stockQ = admin.from("stock_items").select("*").order("name");
  let offerQ = admin.from("offer_rules").select("*");
  let counterQ = admin.from("fy_bill_counters").select("*");
  let resolvedChecksQ = admin
    .from("check_ins")
    .select("*")
    .neq("status", "waiting")
    .order("resolved_at", { ascending: false })
    .limit(50);

  if (since) {
    custQ = custQ.gte("updated_at", since);
    rewQ = rewQ.gte("updated_at", since);
    refQ = refQ.gte("created_at", since);
    couponQ = couponQ.gte("updated_at", since);
    catQ = catQ.gte("updated_at", since);
    menuQ = menuQ.gte("updated_at", since);
    stockQ = stockQ.gte("updated_at", since);
    offerQ = offerQ.gte("updated_at", since);
    counterQ = counterQ.gte("updated_at", since);
    resolvedChecksQ = resolvedChecksQ.gte("resolved_at", since);
  }

  const [
    customersRes,
    waitingChecksRes,
    resolvedChecksRes,
    referralsRes,
    rewardsRes,
    couponsRes,
    categoriesRes,
    menuRes,
    sizesRes,
    stockRes,
    offersRes,
    countersRes,
    settingsRes,
  ] = await Promise.all([
    custQ,
    admin
      .from("check_ins")
      .select("*")
      .eq("status", "waiting")
      .gt("expires_at", serverTime)
      .order("checked_in_at", { ascending: false })
      .limit(100),
    since ? resolvedChecksQ : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    refQ,
    rewQ,
    couponQ,
    catQ,
    menuQ,
    since ? Promise.resolve({ data: [] as Record<string, unknown>[] }) : sizeQ,
    stockQ,
    offerQ,
    counterQ,
    admin.from("shop_settings").select("*").eq("id", 1).maybeSingle(),
  ]);

  const customerMap = new Map<string, Record<string, unknown>>();
  for (const c of customersRes.data ?? []) {
    customerMap.set(c.id, c);
  }

  const waitingChecks = waitingChecksRes.data ?? [];
  const missingCustIds = [
    ...new Set(waitingChecks.map((ci) => ci.customer_id).filter((id) => !customerMap.has(id))),
  ];
  if (missingCustIds.length > 0) {
    const { data: extraCusts } = await admin
      .from("customers")
      .select("*")
      .in("id", missingCustIds);
    for (const c of extraCusts ?? []) {
      customerMap.set(c.id, c);
    }
  }

  const activeWaiting = waitingChecks.filter((ci) => {
    const cust = customerMap.get(ci.customer_id) as { status?: string } | undefined;
    return cust?.status === "active";
  });

  const resolvedChecks = (resolvedChecksRes.data ?? []) as Array<Record<string, unknown>>;

  return NextResponse.json({
    serverTime,
    customers: [...customerMap.values()],
    check_ins: [...activeWaiting, ...resolvedChecks],
    referrals: referralsRes.data ?? [],
    rewards: rewardsRes.data ?? [],
    coupons: couponsRes.data ?? [],
    categories: categoriesRes.data ?? [],
    menu_items: menuRes.data ?? [],
    item_sizes: sizesRes.data ?? [],
    stock_items: stockRes.data ?? [],
    offer_rules: offersRes.data ?? [],
    fy_bill_counters: countersRes.data ?? [],
    shop_settings: settingsRes.data ?? null,
  });
}
