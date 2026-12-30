import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/auth/admin-guard";
import {
  findMissingMilestoneRewards,
  reconcileCustomerLoyaltySnapshot,
  type MilestoneRule,
} from "@/lib/domain/loyalty";
import { resolveBillCollisionNumbers } from "@/lib/domain/numbering";
import { generateUuidV7 } from "@/lib/offline/crypto-local";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { DiscountType } from "@/lib/types/domain";
import { syncPushBatchSchema } from "@/lib/validation";

export async function POST(req: Request) {
  const auth = await requireAdminUser();
  if (!auth.user) {
    return NextResponse.json(
      { error: auth.error, code: auth.code, email: auth.email },
      { status: auth.status }
    );
  }

  const parsed = syncPushBatchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid sync batch" },
      { status: 400 }
    );
  }

  const admin = createSupabaseAdminClient();
  const ordered = [...parsed.data.events].sort((a, b) => a.client_seq - b.client_seq);
  const results: Array<{
    id: string;
    status: "applied" | "skipped" | "error";
    error?: string;
    reassigned_bill?: {
      id: string;
      financial_year: string;
      business_date: string;
      bill_seq: number;
      bill_number: string;
      token_number: number;
    };
  }> = [];

  for (const ev of ordered) {
    const { data: existingRows } = await admin.rpc("check_processed_sync_event", {
      p_idempotency_key: ev.idempotency_key,
    });
    if (Array.isArray(existingRows) && existingRows.length > 0) {
      results.push({ id: ev.id, status: "skipped" });
      continue;
    }

    try {
      const p = ev.payload as Record<string, unknown>;
      const mustOk = (err: { message: string } | null) => {
        if (err) throw new Error(err.message);
      };
      const nowIso = new Date().toISOString();
      let reassignedBill:
        | {
            id: string;
            financial_year: string;
            business_date: string;
            bill_seq: number;
            bill_number: string;
            token_number: number;
          }
        | undefined;

      if (ev.entity_type === "bill_bundle" && ev.operation === "create") {
        const bill = p.bill as Record<string, unknown>;
        const lines = (p.bill_lines as Array<Record<string, unknown>>) ?? [];
        const addons = (p.bill_line_addons as Array<Record<string, unknown>>) ?? [];
        const payment = p.payment as Record<string, unknown> | undefined;
        const movements = (p.stock_movements as Array<Record<string, unknown>>) ?? [];
        const stockQtyUpdates = (p.stock_qty_updates as Array<{ stock_item_id: string; current_qty: number; updated_at?: string }>) ?? [];
        const fyCounter = p.fy_bill_counter as Record<string, unknown> | null | undefined;
        const resolvedCheckInIds = (p.resolved_check_in_ids as string[]) ?? [];
        const stickerEvent = p.sticker_event as Record<string, unknown> | null | undefined;
        const newRewards = (p.new_rewards as Array<Record<string, unknown>>) ?? [];
        const convertedReferral = p.converted_referral as Record<string, unknown> | null | undefined;
        const updatedCustomer = p.updated_customer as Record<string, unknown> | null | undefined;
        const usedRewardId = typeof p.used_reward_id === "string" ? p.used_reward_id : null;
        const usedCouponId = typeof p.used_coupon_id === "string" ? p.used_coupon_id : null;
        const paidAt = String(bill.paid_at ?? nowIso);

        // Sanitize optional FK references that may only exist locally on the tablet
        // (all display snapshots are preserved on bills / bill_lines / bill_line_addons).
        const safeBill = { ...bill };
        if (typeof safeBill.check_in_id === "string") {
          const { data: ci } = await admin.from("check_ins").select("id").eq("id", safeBill.check_in_id).maybeSingle();
          if (!ci) safeBill.check_in_id = null;
        }
        if (typeof safeBill.applied_offer_rule_id === "string") {
          const { data: orow } = await admin.from("offer_rules").select("id").eq("id", safeBill.applied_offer_rule_id).maybeSingle();
          if (!orow) safeBill.applied_offer_rule_id = null;
        }
        if (typeof safeBill.applied_reward_id === "string") {
          const { data: rrow } = await admin.from("rewards").select("id").eq("id", safeBill.applied_reward_id).maybeSingle();
          if (!rrow) safeBill.applied_reward_id = null;
        }
        if (typeof safeBill.applied_coupon_id === "string") {
          const { data: crow } = await admin.from("coupons").select("id").eq("id", safeBill.applied_coupon_id).maybeSingle();
          if (!crow) safeBill.applied_coupon_id = null;
        }

        const origBillNumber = String(safeBill.bill_number ?? "");
        const origTokenNumber = Number(safeBill.token_number ?? 1);
        const fy = String(safeBill.financial_year ?? "");
        const bDate = String(safeBill.business_date ?? "");
        const safeBillId = String(safeBill.id);

        // If this bill UUID is new, detect & safely re-sequence any (financial_year, bill_number/seq)
        // or (business_date, token_number) collision caused by another browser/origin or cleared IndexedDB.
        const { data: sameIdBill } = await admin
          .from("bills")
          .select("id")
          .eq("id", safeBillId)
          .maybeSingle();

        if (!sameIdBill && fy && bDate) {
          const { data: shopCfg } = await admin
            .from("shop_settings")
            .select("invoice_prefix")
            .eq("id", 1)
            .maybeSingle();
          const prefix = shopCfg?.invoice_prefix || "FJ";

          for (let attempt = 0; attempt < 3; attempt++) {
            const [byNumRes, bySeqRes, byTokRes] = await Promise.all([
              admin
                .from("bills")
                .select("id")
                .eq("financial_year", fy)
                .eq("bill_number", String(safeBill.bill_number))
                .maybeSingle(),
              admin
                .from("bills")
                .select("id")
                .eq("financial_year", fy)
                .eq("bill_seq", Number(safeBill.bill_seq))
                .maybeSingle(),
              admin
                .from("bills")
                .select("id")
                .eq("business_date", bDate)
                .eq("token_number", Number(safeBill.token_number))
                .maybeSingle(),
            ]);

            const hasNumConflict =
              Boolean(byNumRes.data && byNumRes.data.id !== safeBillId) ||
              Boolean(bySeqRes.data && bySeqRes.data.id !== safeBillId);
            const hasTokConflict = Boolean(byTokRes.data && byTokRes.data.id !== safeBillId);

            if (!hasNumConflict && !hasTokConflict) break;

            const [maxSeqRes, fyRowRes, maxTokRes] = await Promise.all([
              admin
                .from("bills")
                .select("bill_seq")
                .eq("financial_year", fy)
                .order("bill_seq", { ascending: false })
                .limit(1)
                .maybeSingle(),
              admin
                .from("fy_bill_counters")
                .select("last_bill_seq")
                .eq("financial_year", fy)
                .maybeSingle(),
              admin
                .from("bills")
                .select("token_number")
                .eq("business_date", bDate)
                .order("token_number", { ascending: false })
                .limit(1)
                .maybeSingle(),
            ]);

            const resolved = resolveBillCollisionNumbers({
              prefix,
              financialYear: fy,
              desiredSeq: Number(safeBill.bill_seq ?? 1),
              desiredToken: Number(safeBill.token_number ?? 1),
              maxExistingSeqInFy: Number(maxSeqRes.data?.bill_seq ?? 0),
              counterSeqInFy: Number(fyRowRes.data?.last_bill_seq ?? 0),
              maxExistingTokenOnDate: Number(maxTokRes.data?.token_number ?? 0),
              hasBillNumberOrSeqConflict: hasNumConflict,
              hasTokenConflict: hasTokConflict,
            });

            if (resolved.changed) {
              safeBill.bill_seq = resolved.billSeq;
              safeBill.bill_number = resolved.billNumber;
              safeBill.token_number = resolved.tokenNumber;
              reassignedBill = {
                id: safeBillId,
                financial_year: fy,
                business_date: bDate,
                bill_seq: resolved.billSeq,
                bill_number: resolved.billNumber,
                token_number: resolved.tokenNumber,
              };
            }
          }
        }

        const billUpsertErr = (await admin.from("bills").upsert(safeBill as never, { onConflict: "id" })).error;
        if (billUpsertErr) {
          throw new Error(`Bill ${String(safeBill.bill_number ?? "")} failed to sync: ${billUpsertErr.message}`);
        }

        if (reassignedBill) {
          await admin.from("audit_log").upsert(
            {
              id: generateUuidV7(),
              actor_type: "system",
              actor_id: auth.user.id,
              action: "bill.renumbered_on_sync",
              entity_type: "bill",
              entity_id: safeBillId,
              metadata: {
                old_bill_number: origBillNumber,
                new_bill_number: reassignedBill.bill_number,
                old_token: origTokenNumber,
                new_token: reassignedBill.token_number,
              },
            },
            { onConflict: "id" }
          );
        }

        if (lines.length) {
          const itemIds = [...new Set(lines.map((l) => l.menu_item_id).filter((v): v is string => typeof v === "string"))];
          const sizeIds = [...new Set(lines.map((l) => l.size_id).filter((v): v is string => typeof v === "string"))];
          const [validItemsRes, validSizesRes] = await Promise.all([
            itemIds.length ? admin.from("menu_items").select("id").in("id", itemIds) : Promise.resolve({ data: [] as Array<{ id: string }> }),
            sizeIds.length ? admin.from("item_sizes").select("id").in("id", sizeIds) : Promise.resolve({ data: [] as Array<{ id: string }> }),
          ]);
          const validItemSet = new Set((validItemsRes.data ?? []).map((r) => r.id));
          const validSizeSet = new Set((validSizesRes.data ?? []).map((r) => r.id));
          const safeLines = lines.map((l) => ({
            ...l,
            menu_item_id: typeof l.menu_item_id === "string" && validItemSet.has(l.menu_item_id) ? l.menu_item_id : null,
            size_id: typeof l.size_id === "string" && validSizeSet.has(l.size_id) ? l.size_id : null,
          }));
          mustOk((await admin.from("bill_lines").upsert(safeLines as never[], { onConflict: "id" })).error);
        }
        if (addons.length) {
          const addonIds = [...new Set(addons.map((a) => a.addon_id).filter((v): v is string => typeof v === "string"))];
          const { data: validAddons } = addonIds.length
            ? await admin.from("addons").select("id").in("id", addonIds)
            : { data: [] as Array<{ id: string }> };
          const validAddonSet = new Set((validAddons ?? []).map((r) => r.id));
          const safeAddons = addons.map((a) => ({
            ...a,
            addon_id: typeof a.addon_id === "string" && validAddonSet.has(a.addon_id) ? a.addon_id : null,
          }));
          mustOk((await admin.from("bill_line_addons").upsert(safeAddons as never[], { onConflict: "id" })).error);
        }
        if (payment) {
          mustOk((await admin.from("payments").upsert(payment as never, { onConflict: "id" })).error);
        }
        if (movements.length) {
          const stkIds = [...new Set(movements.map((m) => m.stock_item_id).filter((v): v is string => typeof v === "string"))];
          const { data: validStk } = stkIds.length
            ? await admin.from("stock_items").select("id").in("id", stkIds)
            : { data: [] as Array<{ id: string }> };
          const validStkSet = new Set((validStk ?? []).map((r) => r.id));
          const safeMovs = movements.filter(
            (m) => typeof m.stock_item_id === "string" && validStkSet.has(m.stock_item_id)
          );
          if (safeMovs.length) {
            const finalMovs = reassignedBill
              ? safeMovs.map((m) => ({
                  ...m,
                  reason: `Bill ${reassignedBill!.bill_number}`,
                }))
              : safeMovs;
            const { error: movErr } = await admin.from("stock_movements").upsert(finalMovs as never[], { onConflict: "id" });
            if (movErr && !movErr.message.includes("stock_movements_bill_deduct_uniq")) {
              throw new Error(movErr.message);
            }
          }
        }
        for (const sq of stockQtyUpdates) {
          mustOk(
            (
              await admin
                .from("stock_items")
                .update({ current_qty: Number(sq.current_qty) })
                .eq("id", String(sq.stock_item_id))
            ).error
          );
        }
        const counterFy =
          fyCounter && typeof fyCounter.financial_year === "string"
            ? fyCounter.financial_year
            : fy;
        if (counterFy) {
          const effectiveSeq = Math.max(
            Number(fyCounter?.last_bill_seq ?? 0),
            Number(safeBill.bill_seq ?? 0)
          );
          const { data: existingFy } = await admin
            .from("fy_bill_counters")
            .select("last_bill_seq, last_token_date, last_token_number")
            .eq("financial_year", counterFy)
            .maybeSingle();
          const nextSeq = Math.max(Number(existingFy?.last_bill_seq ?? 0), effectiveSeq);
          const inDate =
            fyCounter?.last_token_date
              ? String(fyCounter.last_token_date)
              : bDate || null;
          const curDate = existingFy?.last_token_date ? String(existingFy.last_token_date) : null;
          const nextDate =
            inDate && (!curDate || inDate >= curDate) ? inDate : curDate;
          const effectiveTok = Math.max(
            Number(fyCounter?.last_token_number ?? 0),
            Number(safeBill.token_number ?? 0)
          );
          const nextTok =
            inDate && curDate === inDate
              ? Math.max(Number(existingFy?.last_token_number ?? 0), effectiveTok)
              : inDate && (!curDate || inDate > curDate)
                ? effectiveTok
                : Number(existingFy?.last_token_number ?? 0);
          mustOk(
            (
              await admin.from("fy_bill_counters").upsert(
                {
                  financial_year: counterFy,
                  last_bill_seq: nextSeq,
                  last_token_date: nextDate,
                  last_token_number: nextTok,
                },
                { onConflict: "financial_year" }
              )
            ).error
          );
        }
        if (stickerEvent) {
          mustOk(
            (await admin.from("sticker_events").upsert(stickerEvent as never, { onConflict: "bill_id,event_type" }))
              .error
          );
        }
        if (newRewards.length) {
          mustOk((await admin.from("rewards").upsert(newRewards as never[], { onConflict: "id" })).error);
        }
        if (convertedReferral) {
          mustOk((await admin.from("referrals").upsert(convertedReferral as never, { onConflict: "id" })).error);
        }
        if (updatedCustomer) {
          const custId = String(updatedCustomer.id);
          // Reconcile against BOTH sticker_events AND qualifying paid bills so a sticker is NEVER dropped
          const [{ data: events }, { data: paidBills }, { data: settings }] = await Promise.all([
            admin.from("sticker_events").select("bill_id, event_type, delta").eq("customer_id", custId),
            admin.from("bills").select("id, subtotal_paise, total_paise").eq("customer_id", custId).eq("status", "paid"),
            admin.from("shop_settings").select("sticker_board_size, min_bill_for_sticker_paise").eq("id", 1).maybeSingle(),
          ]);
          const boardSize = Math.max(2, Number(settings?.sticker_board_size ?? 10));
          const minBill = Number(settings?.min_bill_for_sticker_paise ?? 0);
          const rec = reconcileCustomerLoyaltySnapshot({
            storedCurrentStickers: Number(updatedCustomer.current_stickers ?? 0),
            storedCompletedBoards: Number(updatedCustomer.completed_boards ?? 0),
            storedTotalVisits: Number(updatedCustomer.total_visits ?? 0),
            storedTotalSpentPaise: Number(updatedCustomer.total_spent_paise ?? 0),
            boardSize,
            minBillForStickerPaise: minBill,
            stickerEvents: (events ?? []) as Array<{ bill_id: string | null; event_type: "earn" | "reverse"; delta: number }>,
            paidBills: (paidBills ?? []) as Array<{ id: string; subtotal_paise: number | null; total_paise: number }>,
          });

          mustOk(
            (
              await admin
                .from("customers")
                .update({
                  current_stickers: rec.currentStickers,
                  completed_boards: rec.completedBoards,
                  total_visits: rec.totalVisits,
                  total_spent_paise: rec.totalSpentPaise,
                  last_visit_at: updatedCustomer.last_visit_at
                    ? String(updatedCustomer.last_visit_at)
                    : paidAt,
                })
                .eq("id", custId)
            ).error
          );

          // Ensure any un-reversed earned milestone slot (e.g. 5th sticker 10% off) has its reward row
          const [{ data: allEvs }, { data: existingRews }, { data: mRules }] = await Promise.all([
            admin
              .from("sticker_events")
              .select("bill_id, event_type, slot_number, created_at")
              .eq("customer_id", custId),
            admin
              .from("rewards")
              .select("source_type, source_bill_id, milestone_slot")
              .eq("customer_id", custId),
            admin
              .from("offer_rules")
              .select(
                "id, name, description, milestone_slot, discount_type, discount_value, min_bill_paise, max_discount_paise, validity_days, eligible_menu_item_ids, is_active"
              )
              .eq("offer_type", "sticker_milestone")
              .eq("is_active", true),
          ]);
          const activeMilestoneRules: MilestoneRule[] = (mRules ?? [])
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
          const missingMilestoneRews = findMissingMilestoneRewards({
            customerId: custId,
            stickerEvents: (allEvs ?? []) as Array<{
              bill_id: string | null;
              event_type: "earn" | "reverse";
              slot_number: number;
              created_at: string | null;
            }>,
            existingRewards: existingRews ?? [],
            milestoneRules: activeMilestoneRules,
          });
          for (const mr of missingMilestoneRews) {
            const { error: rewInsErr } = await admin.from("rewards").insert({
              id: generateUuidV7(),
              ...mr,
              flagged_after_source_cancel: false,
              used_bill_id: null,
              used_at: null,
              revoked_reason: null,
            } as never);
            if (rewInsErr && !rewInsErr.message.includes("rewards_milestone_uniq") && rewInsErr.code !== "23505") {
              throw new Error(rewInsErr.message);
            }
          }
        }
        if (usedRewardId) {
          mustOk(
            (
              await admin
                .from("rewards")
                .update({
                  status: "used",
                  used_bill_id: String(bill.id),
                  used_at: paidAt,
                })
                .eq("id", usedRewardId)
            ).error
          );
        }
        if (usedCouponId) {
          const [{ data: cpnRow }, { count: paidCount }] = await Promise.all([
            admin.from("coupons").select("id, batch_id").eq("id", usedCouponId).maybeSingle(),
            admin
              .from("bills")
              .select("id", { count: "exact", head: true })
              .eq("applied_coupon_id", usedCouponId)
              .eq("status", "paid"),
          ]);
          let maxUses = 1;
          if (cpnRow?.batch_id) {
            const { data: bRow } = await admin
              .from("coupon_batches")
              .select("quantity")
              .eq("id", cpnRow.batch_id)
              .maybeSingle();
            if (bRow?.quantity) maxUses = Math.max(1, Number(bRow.quantity));
          }
          const usedCount = Math.max(1, Number(paidCount ?? 1));
          const nextStatus = usedCount >= maxUses ? "used" : "unused";
          const { error: updErr } = await admin
            .from("coupons")
            .update({
              status: nextStatus,
              used_bill_id: String(bill.id),
              used_at: paidAt,
              used_count: usedCount,
              max_uses: maxUses,
            } as never)
            .eq("id", usedCouponId);
          if (updErr && (updErr.code === "42703" || updErr.message.includes("used_count") || updErr.message.includes("max_uses"))) {
            mustOk(
              (
                await admin
                  .from("coupons")
                  .update({
                    status: nextStatus,
                    used_bill_id: String(bill.id),
                    used_at: paidAt,
                  })
                  .eq("id", usedCouponId)
              ).error
            );
          } else {
            mustOk(updErr);
          }
        }
        // Resolve explicit check_in_id plus any active waiting check-ins for this customer
        const checkIds = new Set<string>(resolvedCheckInIds);
        if (typeof bill.check_in_id === "string") checkIds.add(bill.check_in_id);
        for (const ciId of checkIds) {
          mustOk(
            (
              await admin
                .from("check_ins")
                .update({
                  status: "billed",
                  resolved_at: paidAt,
                  resolved_bill_id: String(bill.id),
                })
                .eq("id", ciId)
            ).error
          );
        }
        if (typeof bill.customer_id === "string") {
          mustOk(
            (
              await admin
                .from("check_ins")
                .update({
                  status: "billed",
                  resolved_at: paidAt,
                  resolved_bill_id: String(bill.id),
                })
                .eq("customer_id", bill.customer_id)
                .eq("status", "waiting")
            ).error
          );
        }
      } else if (ev.entity_type === "bill_bundle" && ev.operation === "cancel") {
        const billId = String(p.bill_id);
        mustOk(
          (
            await admin
              .from("bills")
              .update({
                status: "cancelled",
                cancel_reason: String(p.reason ?? ""),
                cancel_juice_already_made: Boolean(p.juice_already_made),
                cancel_flagged_review: Boolean(p.cancel_flagged_review),
                cancelled_at: String(p.cancelled_at ?? nowIso),
              })
              .eq("id", billId)
          ).error
        );

        const reversalMovements = (p.reversal_movements as Array<Record<string, unknown>>) ?? [];
        if (reversalMovements.length) {
          mustOk((await admin.from("stock_movements").upsert(reversalMovements as never[], { onConflict: "id" })).error);
        }
        const stockQtyUpdates = (p.stock_qty_updates as Array<{ stock_item_id: string; current_qty: number }>) ?? [];
        for (const sq of stockQtyUpdates) {
          mustOk(
            (
              await admin
                .from("stock_items")
                .update({ current_qty: Number(sq.current_qty) })
                .eq("id", String(sq.stock_item_id))
            ).error
          );
        }
        const reverseStickerEvent = p.reverse_sticker_event as Record<string, unknown> | null | undefined;
        if (reverseStickerEvent) {
          mustOk(
            (await admin.from("sticker_events").upsert(reverseStickerEvent as never, { onConflict: "bill_id,event_type" }))
              .error
          );
        }
        const updatedCustomer = p.updated_customer as Record<string, unknown> | null | undefined;
        if (updatedCustomer && typeof updatedCustomer.id === "string") {
          const custId = updatedCustomer.id;
          const [{ data: events }, { data: paidBills }, { data: settings }] = await Promise.all([
            admin.from("sticker_events").select("bill_id, event_type, delta").eq("customer_id", custId),
            admin.from("bills").select("id, subtotal_paise, total_paise").eq("customer_id", custId).eq("status", "paid"),
            admin.from("shop_settings").select("sticker_board_size, min_bill_for_sticker_paise").eq("id", 1).maybeSingle(),
          ]);
          const boardSize = Math.max(2, Number(settings?.sticker_board_size ?? 10));
          const rec = reconcileCustomerLoyaltySnapshot({
            storedCurrentStickers: Number(updatedCustomer.current_stickers ?? 0),
            storedCompletedBoards: Number(updatedCustomer.completed_boards ?? 0),
            storedTotalVisits: Number(updatedCustomer.total_visits ?? 0),
            storedTotalSpentPaise: Number(updatedCustomer.total_spent_paise ?? 0),
            boardSize,
            minBillForStickerPaise: Number(settings?.min_bill_for_sticker_paise ?? 0),
            stickerEvents: (events ?? []) as Array<{ bill_id: string | null; event_type: "earn" | "reverse"; delta: number }>,
            paidBills: (paidBills ?? []) as Array<{ id: string; subtotal_paise: number | null; total_paise: number }>,
          });
          mustOk(
            (
              await admin
                .from("customers")
                .update({
                  current_stickers: rec.currentStickers,
                  completed_boards: rec.completedBoards,
                  total_visits: rec.totalVisits,
                  total_spent_paise: rec.totalSpentPaise,
                })
                .eq("id", custId)
            ).error
          );
        }
        const restoredCoupon = p.restored_coupon as Record<string, unknown> | null | undefined;
        if (restoredCoupon && typeof restoredCoupon.id === "string") {
          const [{ data: cpnRow }, { count: paidCount }] = await Promise.all([
            admin.from("coupons").select("id, batch_id, status").eq("id", restoredCoupon.id).maybeSingle(),
            admin
              .from("bills")
              .select("id", { count: "exact", head: true })
              .eq("applied_coupon_id", restoredCoupon.id)
              .eq("status", "paid"),
          ]);
          if (cpnRow && cpnRow.status !== "disabled") {
            let maxUses = 1;
            if (cpnRow.batch_id) {
              const { data: bRow } = await admin
                .from("coupon_batches")
                .select("quantity")
                .eq("id", cpnRow.batch_id)
                .maybeSingle();
              if (bRow?.quantity) maxUses = Math.max(1, Number(bRow.quantity));
            }
            const usedCount = Math.max(0, Number(paidCount ?? 0));
            const targetStatus =
              restoredCoupon.status === "expired"
                ? "expired"
                : usedCount >= maxUses
                  ? "used"
                  : "unused";
            const { error: restErr } = await admin
              .from("coupons")
              .update({
                status: targetStatus,
                used_count: usedCount,
                max_uses: maxUses,
                ...(usedCount === 0 ? { used_bill_id: null, used_at: null } : {}),
              } as never)
              .eq("id", restoredCoupon.id);
            if (restErr && (restErr.code === "42703" || restErr.message.includes("used_count") || restErr.message.includes("max_uses"))) {
              mustOk(
                (
                  await admin
                    .from("coupons")
                    .update({
                      status: targetStatus,
                      ...(usedCount === 0 ? { used_bill_id: null, used_at: null } : {}),
                    })
                    .eq("id", restoredCoupon.id)
                ).error
              );
            } else {
              mustOk(restErr);
            }
          }
        }
        const restoredReward = p.restored_reward as Record<string, unknown> | null | undefined;
        if (restoredReward && typeof restoredReward.id === "string") {
          mustOk(
            (
              await admin
                .from("rewards")
                .update({
                  status: String(restoredReward.status ?? "ready"),
                  used_bill_id: null,
                  used_at: null,
                })
                .eq("id", restoredReward.id)
            ).error
          );
        }
        const updatedSpawnedRewards = (p.updated_spawned_rewards as Array<Record<string, unknown>>) ?? [];
        for (const rew of updatedSpawnedRewards) {
          if (typeof rew.id !== "string") continue;
          mustOk(
            (
              await admin
                .from("rewards")
                .update({
                  status: String(rew.status ?? "revoked"),
                  flagged_after_source_cancel: Boolean(rew.flagged_after_source_cancel),
                  revoked_reason: rew.revoked_reason ? String(rew.revoked_reason) : null,
                })
                .eq("id", rew.id)
            ).error
          );
        }
        const revokedReferral = p.revoked_referral as Record<string, unknown> | null | undefined;
        if (revokedReferral && typeof revokedReferral.id === "string") {
          mustOk(
            (
              await admin
                .from("referrals")
                .update({ status: "revoked", qualifying_bill_id: null, converted_at: null })
                .eq("id", revokedReferral.id)
            ).error
          );
        }
        const refundPayment = p.refund_payment as Record<string, unknown> | null | undefined;
        if (refundPayment) {
          mustOk((await admin.from("payments").upsert(refundPayment as never, { onConflict: "id" })).error);
        }
      } else if (ev.entity_type === "bill" && ev.operation === "whatsapp_status") {
        mustOk(
          (
            await admin
              .from("bills")
              .update({
                whatsapp_status: String(p.whatsapp_status ?? "opened"),
                whatsapp_opened_at: p.whatsapp_opened_at ? String(p.whatsapp_opened_at) : null,
              })
              .eq("id", String(p.id))
          ).error
        );
      } else if (ev.entity_type === "check_in" && ev.operation === "update") {
        mustOk(
          (
            await admin
              .from("check_ins")
              .update({
                status: String(p.status ?? "dismissed"),
                resolved_at: String(p.resolved_at ?? nowIso),
              })
              .eq("id", String(p.id))
          ).error
        );
      } else if (ev.entity_type === "customer" && ev.operation === "upsert") {
        mustOk((await admin.from("customers").upsert(p as never, { onConflict: "id" })).error);
      } else if (ev.entity_type === "customer" && ev.operation === "merge") {
        const primaryId = String(p.primary_id);
        const dupId = String(p.duplicate_id);
        const mergedAt = String(p.merged_at ?? nowIso);
        const primaryCustomer = p.primary_customer as Record<string, unknown> | undefined;

        mustOk((await admin.from("bills").update({ customer_id: primaryId }).eq("customer_id", dupId)).error);
        mustOk((await admin.from("rewards").update({ customer_id: primaryId }).eq("customer_id", dupId)).error);
        mustOk((await admin.from("sticker_events").update({ customer_id: primaryId }).eq("customer_id", dupId)).error);
        mustOk(
          (
            await admin
              .from("customer_cards")
              .update({
                status: "replaced",
                blocked_reason: "Merged into another account",
                blocked_at: mergedAt,
              })
              .eq("customer_id", dupId)
              .eq("status", "active")
          ).error
        );
        mustOk(
          (
            await admin
              .from("customers")
              .update({
                phone: null,
                status: "merged",
                merged_into_customer_id: primaryId,
              })
              .eq("id", dupId)
          ).error
        );
        if (primaryCustomer) {
          mustOk(
            (
              await admin
                .from("customers")
                .update({
                  phone: primaryCustomer.phone ? String(primaryCustomer.phone) : null,
                  birthday: primaryCustomer.birthday ? String(primaryCustomer.birthday) : null,
                  current_stickers: Number(primaryCustomer.current_stickers ?? 0),
                  completed_boards: Number(primaryCustomer.completed_boards ?? 0),
                  total_visits: Number(primaryCustomer.total_visits ?? 0),
                  total_spent_paise: Number(primaryCustomer.total_spent_paise ?? 0),
                  consent_offers: Boolean(primaryCustomer.consent_offers),
                })
                .eq("id", primaryId)
            ).error
          );
        }
      } else if (ev.entity_type === "customer_card" && ev.operation === "upsert") {
        mustOk((await admin.from("customer_cards").upsert(p as never, { onConflict: "id" })).error);
      } else if (ev.entity_type === "reward" && ev.operation === "upsert") {
        mustOk((await admin.from("rewards").upsert(p as never, { onConflict: "id" })).error);
      } else if (ev.entity_type === "offer_rule" && ev.operation === "upsert") {
        mustOk((await admin.from("offer_rules").upsert(p as never, { onConflict: "id" })).error);
      } else if (ev.entity_type === "category" && ev.operation === "upsert") {
        mustOk((await admin.from("categories").upsert(p as never, { onConflict: "id" })).error);
      } else if (ev.entity_type === "menu_item" && ev.operation === "upsert") {
        // Strip transient helper field before writing to Postgres
        const { category_snapshot, ...cleanMenuItem } = p;
        let resolvedCategoryId = typeof cleanMenuItem.category_id === "string" ? cleanMenuItem.category_id : null;

        if (resolvedCategoryId) {
          const { data: existingCat } = await admin
            .from("categories")
            .select("id")
            .eq("id", resolvedCategoryId)
            .maybeSingle();

          if (!existingCat) {
            const snap = category_snapshot as Record<string, unknown> | undefined;
            const snapName = typeof snap?.name === "string" ? snap.name.trim() : "";

            // Reuse existing category if one with the same name already exists in Supabase
            if (snapName) {
              const { data: byName } = await admin
                .from("categories")
                .select("id")
                .ilike("name", snapName)
                .maybeSingle();
              if (byName?.id) {
                resolvedCategoryId = byName.id;
              } else {
                const { error: catErr } = await admin.from("categories").upsert(
                  {
                    id: resolvedCategoryId,
                    name: snapName,
                    sort_order: Number(snap?.sort_order ?? 1),
                    is_active: true,
                  } as never,
                  { onConflict: "id" }
                );
                if (catErr) {
                  const { data: fallbackCat } = await admin
                    .from("categories")
                    .select("id")
                    .eq("is_active", true)
                    .order("sort_order", { ascending: true })
                    .limit(1)
                    .maybeSingle();
                  if (fallbackCat?.id) resolvedCategoryId = fallbackCat.id;
                }
              }
            } else {
              // No snapshot attached (legacy queued event): pick first active category or create default
              const { data: firstCat } = await admin
                .from("categories")
                .select("id")
                .eq("is_active", true)
                .order("sort_order", { ascending: true })
                .limit(1)
                .maybeSingle();
              if (firstCat?.id) {
                resolvedCategoryId = firstCat.id;
              } else {
                await admin.from("categories").upsert(
                  {
                    id: resolvedCategoryId,
                    name: "Fresh Juices",
                    sort_order: 1,
                    is_active: true,
                  } as never,
                  { onConflict: "id" }
                );
              }
            }
          }
        }

        mustOk(
          (
            await admin
              .from("menu_items")
              .upsert(
                { ...cleanMenuItem, ...(resolvedCategoryId ? { category_id: resolvedCategoryId } : {}) } as never,
                { onConflict: "id" }
              )
          ).error
        );
      } else if (ev.entity_type === "item_size" && ev.operation === "upsert") {
        const menuId = typeof p.menu_item_id === "string" ? p.menu_item_id : null;
        if (menuId) {
          const { data: menuRow } = await admin.from("menu_items").select("id").eq("id", menuId).maybeSingle();
          if (!menuRow) {
            throw new Error(`Parent juice item missing for size ${String(p.name ?? "")}`);
          }
        }
        mustOk((await admin.from("item_sizes").upsert(p as never, { onConflict: "id" })).error);
      } else if (ev.entity_type === "recipe" && ev.operation === "upsert") {
        mustOk((await admin.from("recipes").upsert(p as never, { onConflict: "id" })).error);
      } else if (ev.entity_type === "recipe" && ev.operation === "delete") {
        mustOk((await admin.from("recipes").delete().eq("id", String(p.id))).error);
      } else if (ev.entity_type === "stock_item" && ev.operation === "upsert") {
        mustOk((await admin.from("stock_items").upsert(p as never, { onConflict: "id" })).error);
      } else if (ev.entity_type === "shop_settings" && ev.operation === "upsert") {
        mustOk((await admin.from("shop_settings").upsert({ ...p, id: 1 } as never, { onConflict: "id" })).error);
      } else if (ev.entity_type === "message_log" && ev.operation === "insert") {
        mustOk((await admin.from("message_log").upsert(p as never, { onConflict: "id" })).error);
      } else if (ev.entity_type === "coupon_batch" && ev.operation === "create") {
        if (p.batch) {
          mustOk((await admin.from("coupon_batches").upsert(p.batch as never, { onConflict: "id" })).error);
        }
        const coupons = (p.coupons as Array<Record<string, unknown>>) ?? [];
        if (coupons.length) {
          const { error: cpnErr } = await admin.from("coupons").upsert(coupons as never[], { onConflict: "id" });
          if (cpnErr && (cpnErr.code === "42703" || cpnErr.message.includes("max_uses") || cpnErr.message.includes("used_count"))) {
            const stripped = coupons.map(({ max_uses: _m, used_count: _u, ...rest }) => {
              void _m;
              void _u;
              return rest;
            });
            mustOk((await admin.from("coupons").upsert(stripped as never[], { onConflict: "id" })).error);
          } else {
            mustOk(cpnErr);
          }
        }
      } else if (ev.entity_type === "coupon" && ev.operation === "update") {
        mustOk(
          (
            await admin
              .from("coupons")
              .update({ status: String(p.status ?? "disabled") })
              .eq("id", String(p.id))
          ).error
        );
      } else if (ev.entity_type === "purchase" && ev.operation === "create") {
        if (p.purchase) mustOk((await admin.from("purchases").upsert(p.purchase as never, { onConflict: "id" })).error);
        if (p.movement) mustOk((await admin.from("stock_movements").upsert(p.movement as never, { onConflict: "id" })).error);
        if (p.stock_item) mustOk((await admin.from("stock_items").upsert(p.stock_item as never, { onConflict: "id" })).error);
      } else if (ev.entity_type === "stock_correction" && ev.operation === "create") {
        const movements = (p.movements as Array<Record<string, unknown>>) ?? [];
        if (movements.length) {
          mustOk((await admin.from("stock_movements").upsert(movements as never[], { onConflict: "id" })).error);
        }
        mustOk(
          (
            await admin
              .from("stock_items")
              .update({ current_qty: Number(p.new_qty) })
              .eq("id", String(p.stock_item_id))
          ).error
        );
      } else if (ev.entity_type === "expense" && ev.operation === "create") {
        mustOk((await admin.from("expenses").upsert(p as never, { onConflict: "id" })).error);
      } else if (ev.entity_type === "day_closing" && ev.operation === "create") {
        mustOk((await admin.from("day_closings").upsert(p as never, { onConflict: "id" })).error);
      } else if (ev.entity_type === "audit_log" && ev.operation === "insert") {
        mustOk((await admin.from("audit_log").upsert(p as never, { onConflict: "id" })).error);
      }

      await admin.rpc("record_processed_sync_event", {
        p_idempotency_key: ev.idempotency_key,
        p_device_id: ev.device_id,
        p_client_seq: ev.client_seq,
        p_entity_type: ev.entity_type,
        p_operation: ev.operation,
        p_result_status: "applied",
        p_result_json: { ok: true },
      });
      await admin.from("sync_outbox").upsert(
        {
          id: ev.id,
          device_id: ev.device_id,
          client_seq: ev.client_seq,
          idempotency_key: ev.idempotency_key,
          entity_type: ev.entity_type,
          operation: ev.operation,
          payload_json: ev.payload as never,
          status: "synced",
          synced_at: nowIso,
        },
        { onConflict: "idempotency_key" }
      );
      results.push({
        id: ev.id,
        status: "applied",
        ...(reassignedBill ? { reassigned_bill: reassignedBill } : {}),
      });
    } catch (err) {
      results.push({
        id: ev.id,
        status: "error",
        error: err instanceof Error ? err.message : "Apply error",
      });
    }
  }

  return NextResponse.json({ results });
}
