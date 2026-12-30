import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/auth/admin-guard";
import { reconcileCustomerLoyaltySnapshot } from "@/lib/domain/loyalty";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET(req: Request) {
  const auth = await requireAdminUser();
  if (!auth.user) {
    return NextResponse.json(
      { error: auth.error, code: auth.code, email: auth.email },
      { status: auth.status }
    );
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
  const customerList = [...customerMap.values()];

  // Reconcile pulled customers against sticker_events + paid bills so Admin & Customer always match
  if (customerList.length > 0) {
    const custIds = customerList.map((c) => String(c.id));
    const boardSize = Math.max(2, Number(settingsRes.data?.sticker_board_size ?? 10));
    const minBill = Number(settingsRes.data?.min_bill_for_sticker_paise ?? 0);
    const [{ data: allEvents }, { data: allPaidBills }] = await Promise.all([
      admin.from("sticker_events").select("customer_id, bill_id, event_type, delta").in("customer_id", custIds),
      admin.from("bills").select("id, customer_id, subtotal_paise, total_paise").in("customer_id", custIds).eq("status", "paid"),
    ]);

    const eventsByCust = new Map<string, Array<{ bill_id: string | null; event_type: "earn" | "reverse"; delta: number }>>();
    for (const ev of allEvents ?? []) {
      const list = eventsByCust.get(ev.customer_id) ?? [];
      list.push({ bill_id: ev.bill_id, event_type: ev.event_type as "earn" | "reverse", delta: ev.delta });
      eventsByCust.set(ev.customer_id, list);
    }
    const billsByCust = new Map<string, Array<{ id: string; subtotal_paise: number | null; total_paise: number }>>();
    for (const b of allPaidBills ?? []) {
      if (!b.customer_id) continue;
      const list = billsByCust.get(b.customer_id) ?? [];
      list.push({ id: b.id, subtotal_paise: b.subtotal_paise, total_paise: b.total_paise });
      billsByCust.set(b.customer_id, list);
    }

    for (const c of customerList) {
      const id = String(c.id);
      const evs = eventsByCust.get(id) ?? [];
      const bList = billsByCust.get(id) ?? [];
      if (evs.length === 0 && bList.length === 0) continue;
      const rec = reconcileCustomerLoyaltySnapshot({
        storedCurrentStickers: Number(c.current_stickers ?? 0),
        storedCompletedBoards: Number(c.completed_boards ?? 0),
        storedTotalVisits: Number(c.total_visits ?? 0),
        storedTotalSpentPaise: Number(c.total_spent_paise ?? 0),
        boardSize,
        minBillForStickerPaise: minBill,
        stickerEvents: evs,
        paidBills: bList,
      });
      c.current_stickers = rec.currentStickers;
      c.completed_boards = rec.completedBoards;
      c.total_visits = rec.totalVisits;
      c.total_spent_paise = rec.totalSpentPaise;
    }
  }

  const couponList = (couponsRes.data ?? []) as Array<Record<string, unknown>>;
  if (couponList.length > 0) {
    const batchIds = [
      ...new Set(couponList.map((c) => c.batch_id).filter((id): id is string => typeof id === "string")),
    ];
    const cpnIds = couponList.map((c) => String(c.id));
    const [{ data: batches }, { data: cpnBills }] = await Promise.all([
      batchIds.length
        ? admin.from("coupon_batches").select("id, quantity").in("id", batchIds)
        : Promise.resolve({ data: [] as Array<{ id: string; quantity: number }> }),
      admin
        .from("bills")
        .select("applied_coupon_id")
        .in("applied_coupon_id", cpnIds)
        .eq("status", "paid"),
    ]);
    const qtyByBatch = new Map((batches ?? []).map((b) => [b.id, Math.max(1, Number(b.quantity || 1))]));
    const countByCoupon = new Map<string, number>();
    for (const b of cpnBills ?? []) {
      if (!b.applied_coupon_id) continue;
      countByCoupon.set(b.applied_coupon_id, (countByCoupon.get(b.applied_coupon_id) ?? 0) + 1);
    }
    for (const c of couponList) {
      const id = String(c.id);
      const batchQty = typeof c.batch_id === "string" ? qtyByBatch.get(c.batch_id) ?? 1 : 1;
      const maxUses = Math.max(1, Number(c.max_uses ?? batchQty ?? 1));
      const paidUses = countByCoupon.get(id) ?? 0;
      const usedCount = Math.max(paidUses, Number(c.used_count ?? (c.status === "used" ? 1 : 0)));
      c.max_uses = maxUses;
      c.used_count = usedCount;
    }
  }

  return NextResponse.json({
    serverTime,
    customers: customerList,
    check_ins: [...activeWaiting, ...resolvedChecks],
    referrals: referralsRes.data ?? [],
    rewards: rewardsRes.data ?? [],
    coupons: couponList,
    categories: categoriesRes.data ?? [],
    menu_items: menuRes.data ?? [],
    item_sizes: sizesRes.data ?? [],
    stock_items: stockRes.data ?? [],
    offer_rules: offersRes.data ?? [],
    fy_bill_counters: countersRes.data ?? [],
    shop_settings: settingsRes.data ?? null,
  });
}
