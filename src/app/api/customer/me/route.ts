import { NextResponse } from "next/server";
import { getAuthenticatedCustomerId } from "@/lib/auth/customer-session";
import { getPublicShopInfo } from "@/lib/queries/public-data";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  const shop = await getPublicShopInfo();
  const customerId = await getAuthenticatedCustomerId();
  if (!customerId) {
    return NextResponse.json({ authenticated: false, shop });
  }

  const admin = createSupabaseAdminClient();
  const [
    { data: customer },
    { data: rewards },
    { data: bills },
    { data: referrals },
    { data: unseenStickers },
    { data: activeCheckIn },
  ] = await Promise.all([
    admin
      .from("customers")
      .select("id, name, phone, birthday, consent_offers, referral_code, current_stickers, completed_boards, total_visits, total_spent_paise")
      .eq("id", customerId)
      .maybeSingle(),
    admin
      .from("rewards")
      .select("id, title, conditions_text, discount_type, discount_value, min_bill_paise, max_discount_paise, status, expires_at, used_at, source_type")
      .eq("customer_id", customerId)
      .order("issued_at", { ascending: false }),
    admin
      .from("bills")
      .select("id, bill_number, business_date, token_number, subtotal_paise, discount_paise, total_paise, status, paid_at")
      .eq("customer_id", customerId)
      .order("paid_at", { ascending: false })
      .limit(20),
    admin
      .from("referrals")
      .select("id, channel, status, created_at, converted_at, referred:customers!referrals_referred_customer_id_fkey(name)")
      .eq("referrer_customer_id", customerId)
      .order("created_at", { ascending: false }),
    admin
      .from("sticker_events")
      .select("id, slot_number")
      .eq("customer_id", customerId)
      .eq("event_type", "earn")
      .eq("seen_by_customer", false)
      .order("created_at", { ascending: false })
      .limit(1),
    admin
      .from("check_ins")
      .select("id, status, checked_in_at, expires_at")
      .eq("customer_id", customerId)
      .eq("status", "waiting")
      .gt("expires_at", new Date().toISOString())
      .order("checked_in_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  if (!customer) {
    return NextResponse.json({ authenticated: false, shop });
  }

  // Mark latest earned sticker animation as seen after delivering once
  if (unseenStickers && unseenStickers.length > 0) {
    await admin
      .from("sticker_events")
      .update({ seen_by_customer: true })
      .eq("id", unseenStickers[0]!.id);
  }

  return NextResponse.json({
    authenticated: true,
    shop,
    customer,
    rewards: rewards ?? [],
    bills: bills ?? [],
    referrals: (referrals ?? []).map((r) => ({
      id: r.id,
      channel: r.channel,
      status: r.status,
      created_at: r.created_at,
      converted_at: r.converted_at,
      friend_name: (r.referred as { name?: string } | null)?.name ?? "Friend",
    })),
    newestStickerSlot: unseenStickers?.[0]?.slot_number ?? null,
    activeCheckIn: activeCheckIn ?? null,
  });
}
