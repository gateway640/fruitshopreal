import { NextResponse } from "next/server";
import { getAuthenticatedCustomerId, hasSupabaseAdminEnv } from "@/lib/auth/customer-session";
import { loadSavedCouponsForCustomer } from "@/lib/auth/saved-coupons-cookie";
import {
  findMissingMilestoneRewards,
  reconcileCustomerLoyaltySnapshot,
  type MilestoneRule,
} from "@/lib/domain/loyalty";
import { formatInr } from "@/lib/domain/money";
import { generateUuidV7 } from "@/lib/offline/crypto-local";
import { getPublicShopInfo } from "@/lib/queries/public-data";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { CustomerMilestoneDto, DiscountType } from "@/lib/types/domain";

function milestoneBadgeLabel(rule: { discount_type: string; discount_value: number }): string {
  if (rule.discount_type === "free_item") return "FREE JUICE";
  if (rule.discount_type === "percent") return `${Math.round(rule.discount_value / 100)}%`;
  return formatInr(rule.discount_value);
}

export async function GET() {
  const shop = await getPublicShopInfo();
  if (!hasSupabaseAdminEnv()) {
    return NextResponse.json({ authenticated: false, shop, savedCoupons: [] });
  }

  const admin = createSupabaseAdminClient();
  const nowIso = new Date().toISOString();
  const boardSize = Math.max(2, shop.sticker_board_size || 10);

  const loadMilestones = async (): Promise<CustomerMilestoneDto[]> => {
    const { data: rules } = await admin
      .from("offer_rules")
      .select("name, milestone_slot, discount_type, discount_value, is_active")
      .eq("offer_type", "sticker_milestone")
      .eq("is_active", true)
      .order("milestone_slot", { ascending: true });
    return (rules ?? [])
      .filter((r) => r.milestone_slot != null && r.milestone_slot <= boardSize)
      .map((r) => ({
        slot: Number(r.milestone_slot),
        title: r.name,
        label: milestoneBadgeLabel(r),
        discount_type: r.discount_type as CustomerMilestoneDto["discount_type"],
        discount_value: Number(r.discount_value),
      }));
  };

  const customerId = await getAuthenticatedCustomerId();
  if (!customerId) {
    const [savedCoupons, milestones] = await Promise.all([
      loadSavedCouponsForCustomer(null),
      loadMilestones().catch(() => [] as CustomerMilestoneDto[]),
    ]);
    return NextResponse.json({ authenticated: false, shop, savedCoupons, milestones });
  }

  const [
    { data: customer },
    { data: rewards },
    { data: bills },
    { data: referrals },
    { data: stickerEvents },
    { data: milestoneRules },
    { data: activeCheckIn },
    { data: stickerRuleSetting },
    savedCoupons,
  ] = await Promise.all([
    admin
      .from("customers")
      .select(
        "id, name, phone, birthday, consent_offers, referral_code, current_stickers, completed_boards, total_visits, total_spent_paise, status"
      )
      .eq("id", customerId)
      .eq("status", "active")
      .maybeSingle(),
    admin
      .from("rewards")
      .select(
        "id, title, conditions_text, discount_type, discount_value, min_bill_paise, max_discount_paise, status, expires_at, used_at, source_type, source_bill_id, milestone_slot"
      )
      .eq("customer_id", customerId)
      .order("issued_at", { ascending: false }),
    admin
      .from("bills")
      .select(
        "id, bill_number, business_date, token_number, subtotal_paise, discount_paise, discount_label_snapshot, total_paise, status, paid_at"
      )
      .eq("customer_id", customerId)
      .order("paid_at", { ascending: false })
      .limit(500),
    admin
      .from("referrals")
      .select(
        "id, channel, status, created_at, converted_at, referred:customers!referrals_referred_customer_id_fkey(name)"
      )
      .eq("referrer_customer_id", customerId)
      .order("created_at", { ascending: false }),
    admin
      .from("sticker_events")
      .select("id, bill_id, event_type, delta, slot_number, seen_by_customer, created_at")
      .eq("customer_id", customerId)
      .order("created_at", { ascending: false })
      .limit(500),
    admin
      .from("offer_rules")
      .select(
        "id, name, description, milestone_slot, discount_type, discount_value, min_bill_paise, max_discount_paise, validity_days, eligible_menu_item_ids, is_active"
      )
      .eq("offer_type", "sticker_milestone")
      .eq("is_active", true)
      .order("milestone_slot", { ascending: true }),
    admin
      .from("check_ins")
      .select("id, status, checked_in_at, expires_at")
      .eq("customer_id", customerId)
      .eq("status", "waiting")
      .gt("expires_at", nowIso)
      .order("checked_in_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    admin
      .from("shop_settings")
      .select("min_bill_for_sticker_paise")
      .eq("id", 1)
      .maybeSingle(),
    loadSavedCouponsForCustomer(customerId),
  ]);

  if (!customer) {
    return NextResponse.json({ authenticated: false, shop, savedCoupons });
  }

  const paidBills = (bills ?? []).filter((b) => b.status === "paid");
  const events = (stickerEvents ?? []) as Array<{
    id: string;
    bill_id: string | null;
    event_type: "earn" | "reverse";
    delta: number;
    slot_number: number;
    seen_by_customer: boolean;
    created_at: string;
  }>;

  const reconciled = reconcileCustomerLoyaltySnapshot({
    storedCurrentStickers: Number(customer.current_stickers ?? 0),
    storedCompletedBoards: Number(customer.completed_boards ?? 0),
    storedTotalVisits: Number(customer.total_visits ?? 0),
    storedTotalSpentPaise: Number(customer.total_spent_paise ?? 0),
    boardSize,
    minBillForStickerPaise: Number(stickerRuleSetting?.min_bill_for_sticker_paise ?? 0),
    stickerEvents: events,
    paidBills,
  });

  // Never downgrade `customers` on a read if stored total is higher without a cancellation event.
  const storedTotalStickers =
    Number(customer.completed_boards ?? 0) * boardSize + Number(customer.current_stickers ?? 0);
  const hasAnyReversal = events.some((e) => e.event_type === "reverse");
  const shouldHealUp =
    reconciled.totalNetStickers > storedTotalStickers ||
    reconciled.totalVisits > Number(customer.total_visits ?? 0) ||
    reconciled.totalSpentPaise > Number(customer.total_spent_paise ?? 0);

  if (reconciled.isStale && (shouldHealUp || hasAnyReversal)) {
    admin
      .from("customers")
      .update({
        current_stickers: reconciled.currentStickers,
        completed_boards: reconciled.completedBoards,
        total_visits: reconciled.totalVisits,
        total_spent_paise: reconciled.totalSpentPaise,
      })
      .eq("id", customerId)
      .then(() => {}, () => {});
  }

  // Auto-heal any missing milestone reward (e.g. 5th sticker 10% off) for un-reversed earned slots
  const fullMilestoneRules: MilestoneRule[] = (milestoneRules ?? [])
    .filter((r) => r.milestone_slot != null && r.milestone_slot <= boardSize)
    .map((r) => ({
      id: String(r.id),
      name: r.name,
      milestoneSlot: Number(r.milestone_slot),
      discountType: r.discount_type as DiscountType,
      discountValue: Number(r.discount_value),
      minBillPaise: Number(r.min_bill_paise ?? 0),
      maxDiscountPaise: r.max_discount_paise != null ? Number(r.max_discount_paise) : null,
      validityDays: Number(r.validity_days ?? 30),
      eligibleMenuItemIds: (r.eligible_menu_item_ids as string[] | null) ?? null,
      description: (r.description as string | null) ?? null,
      isActive: Boolean(r.is_active),
    }));

  const currentRewards = [...(rewards ?? [])];
  const missingRewards = findMissingMilestoneRewards({
    customerId,
    stickerEvents: events,
    existingRewards: currentRewards,
    milestoneRules: fullMilestoneRules,
  });

  if (missingRewards.length > 0) {
    for (const mr of missingRewards) {
      const id = generateUuidV7();
      const { error: insErr } = await admin.from("rewards").insert({
        id,
        ...mr,
        flagged_after_source_cancel: false,
        used_bill_id: null,
        used_at: null,
        revoked_reason: null,
      } as never);
      if (!insErr) {
        currentRewards.unshift({
          id,
          title: mr.title,
          conditions_text: mr.conditions_text,
          discount_type: mr.discount_type,
          discount_value: mr.discount_value,
          min_bill_paise: mr.min_bill_paise,
          max_discount_paise: mr.max_discount_paise,
          status: "ready",
          expires_at: mr.expires_at,
          used_at: null,
          source_type: mr.source_type,
          source_bill_id: mr.source_bill_id,
          milestone_slot: mr.milestone_slot,
        });
      }
    }
  }

  const latestUnseenEarn = events.find((ev) => ev.event_type === "earn" && !ev.seen_by_customer);

  const milestones: CustomerMilestoneDto[] = fullMilestoneRules.map((r) => ({
    slot: r.milestoneSlot,
    title: r.name,
    label: milestoneBadgeLabel({ discount_type: r.discountType, discount_value: r.discountValue }),
    discount_type: r.discountType,
    discount_value: r.discountValue,
  }));

  return NextResponse.json({
    authenticated: true,
    shop,
    customer: {
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      birthday: customer.birthday,
      consent_offers: customer.consent_offers,
      referral_code: customer.referral_code,
      current_stickers: reconciled.currentStickers,
      completed_boards: reconciled.completedBoards,
      total_net_stickers: reconciled.totalNetStickers,
      total_visits: reconciled.totalVisits,
      total_spent_paise: reconciled.totalSpentPaise,
    },
    rewards: currentRewards,
    savedCoupons,
    milestones,
    bills: (bills ?? []).slice(0, 20),
    referrals: (referrals ?? []).map((r) => ({
      id: r.id,
      channel: r.channel,
      status: r.status,
      created_at: r.created_at,
      converted_at: r.converted_at,
      friend_name: (r.referred as { name?: string } | null)?.name ?? "Friend",
    })),
    newestStickerSlot: latestUnseenEarn?.slot_number ?? null,
    latestStickerEventId: latestUnseenEarn?.id ?? null,
    activeCheckIn: activeCheckIn ?? null,
  });
}
