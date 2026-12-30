import { getPosLocalDb, type JuicePosLocalDb } from "./db";
import { generateUuidV7, randomAlphanumCode, randomTokenHex, sha256Hex } from "./crypto-local";
import { calculateBillTax } from "@/lib/domain/gst";
import { buildRewardExpiryIso, computeStickerEarn, computeStickerReverse } from "@/lib/domain/loyalty";
import { getIndianFinancialYear, getIstDateString, getNextBillAndToken } from "@/lib/domain/numbering";
import { computeBillLineRecipeUsage, computeDailyCorrection, computeWeightedAvgCost } from "@/lib/domain/stock";
import type {
  AuditLogRecord,
  BillLineAddonRecord,
  BillLineRecord,
  BillRecord,
  CartLine,
  CouponBatchRecord,
  CouponRecord,
  CustomerCardRecord,
  CustomerRecord,
  DayClosingRecord,
  ExpenseRecord,
  PaymentMethod,
  PaymentRecord,
  PurchaseRecord,
  RewardRecord,
  StickerEventRecord,
  StockMovementRecord,
  SyncOutboxRecord,
} from "@/lib/types/domain";

const DEVICE_ID = "tablet-1";

async function nextClientSeq(db: JuicePosLocalDb): Promise<number> {
  const rec = await db.sync_meta.get("client_seq");
  const next = (rec ? Number.parseInt(rec.value, 10) : 0) + 1;
  await db.sync_meta.put({ key: "client_seq", value: String(next) });
  return next;
}

export async function enqueueOutboxEvent(
  db: JuicePosLocalDb,
  entityType: string,
  operation: string,
  payload: Record<string, unknown>,
  explicitKey?: string
): Promise<SyncOutboxRecord> {
  const seq = await nextClientSeq(db);
  const id = generateUuidV7();
  const row: SyncOutboxRecord = {
    id,
    device_id: DEVICE_ID,
    client_seq: seq,
    idempotency_key: explicitKey ?? `${DEVICE_ID}:${entityType}:${operation}:${id}`,
    entity_type: entityType,
    operation,
    payload_json: JSON.stringify(payload),
    status: "pending",
    error_message: null,
    created_at: new Date().toISOString(),
    synced_at: null,
  };
  await db.sync_outbox.put(row);
  return row;
}

export async function appendAuditLog(
  db: JuicePosLocalDb,
  action: string,
  entityType: string,
  entityId: string,
  metadata: Record<string, unknown> = {}
): Promise<void> {
  const row: AuditLogRecord = {
    id: generateUuidV7(),
    actor_type: "admin",
    actor_id: "owner",
    action,
    entity_type: entityType,
    entity_id: entityId,
    metadata,
    created_at: new Date().toISOString(),
  };
  await db.audit_log.put(row);
  await enqueueOutboxEvent(db, "audit_log", "insert", row as unknown as Record<string, unknown>, `audit:${row.id}`);
}

export interface AppliedDiscountChoice {
  sourceType: "reward" | "offer_rule" | "coupon" | "manual";
  sourceId?: string | null;
  label: string;
  discountPaise: number;
}

export async function savePaidBillAtomic(params: {
  db?: JuicePosLocalDb;
  cartLines: readonly CartLine[];
  customerId: string | null;
  checkInId: string | null;
  discount: AppliedDiscountChoice | null;
  paymentMethod: PaymentMethod;
  cashReceivedPaise?: number | null;
  upiRefNote?: string | null;
  activeDraftId?: string | null;
  now?: Date;
}): Promise<{
  bill: BillRecord;
  lines: BillLineRecord[];
  lineAddons: BillLineAddonRecord[];
  payment: PaymentRecord;
  stickerEvent: StickerEventRecord | null;
  newRewards: RewardRecord[];
}> {
  const db = params.db ?? getPosLocalDb();
  const now = params.now ?? new Date();
  const nowIso = now.toISOString();

  if (params.cartLines.length === 0) {
    throw new Error("Cannot finalize an empty bill.");
  }

  return db.transaction(
    "rw",
    [
      db.shop_settings,
      db.fy_bill_counters,
      db.customers,
      db.check_ins,
      db.recipes,
      db.stock_items,
      db.stock_movements,
      db.offer_rules,
      db.rewards,
      db.coupons,
      db.referrals,
      db.sticker_events,
      db.bills,
      db.bill_lines,
      db.bill_line_addons,
      db.payments,
      db.draft_carts,
      db.sync_outbox,
      db.sync_meta,
    ],
    async () => {
      const settings = await db.shop_settings.get(1);
      if (!settings) throw new Error("Shop settings missing.");

      const businessDate = getIstDateString(now);
      const financialYear = getIndianFinancialYear(businessDate);
      const existingCounter = await db.fy_bill_counters.get(financialYear);
      const seqInfo = getNextBillAndToken({
        prefix: settings.invoice_prefix,
        now,
        lastBillSeq: existingCounter?.last_bill_seq ?? 0,
        lastTokenDate: existingCounter?.last_token_date ?? null,
        lastTokenNumber: existingCounter?.last_token_number ?? 0,
      });

      const billId = generateUuidV7();
      const customer = params.customerId ? await db.customers.get(params.customerId) : undefined;
      const allRecipes = await db.recipes.toArray();
      const allStockItems = await db.stock_items.toArray();
      const stockMap = new Map(allStockItems.map((s) => [s.id, s]));

      const preparedLines = params.cartLines.map((line, index) => {
        const addonsUnitTotal = line.addons.reduce((s, a) => s + a.pricePaise, 0);
        const unitPrice = line.unitBasePricePaise + addonsUnitTotal;
        const lineSubtotal = unitPrice * line.quantity;
        return { id: generateUuidV7(), index, line, addonsUnitTotal, unitPrice, lineSubtotal };
      });

      const taxSummary = calculateBillTax({
        lines: preparedLines.map((pl) => ({
          id: pl.id,
          lineSubtotalPaise: pl.lineSubtotal,
          taxRateBps: pl.line.taxRateBps,
        })),
        billDiscountPaise: params.discount?.discountPaise ?? 0,
        gstMode: settings.gst_mode,
        priceTaxMode: settings.price_tax_mode,
      });

      const billLines: BillLineRecord[] = [];
      const billLineAddons: BillLineAddonRecord[] = [];
      const stockMovements: StockMovementRecord[] = [];
      const stockQtyUpdates = new Map<string, number>();

      for (const pl of preparedLines) {
        const lineTax = taxSummary.lines.find((l) => l.id === pl.id)!;
        const usage = computeBillLineRecipeUsage({
          menuItemId: pl.line.menuItemId,
          sizeId: pl.line.sizeId,
          addonIds: pl.line.addons.map((a) => a.addonId),
          quantity: pl.line.quantity,
          recipes: allRecipes.map((r) => ({
            menuItemId: r.menu_item_id,
            sizeId: r.size_id,
            addonId: r.addon_id,
            stockItemId: r.stock_item_id,
            qtyDelta: r.qty_delta,
          })),
        });

        let lineCogs = 0;
        for (const u of usage) {
          const item = stockMap.get(u.stockItemId);
          if (!item) continue;
          const costDelta = Math.round(u.qtyToDeduct * item.avg_cost_paise_per_unit);
          lineCogs += costDelta;
          stockMovements.push({
            id: generateUuidV7(),
            stock_item_id: u.stockItemId,
            movement_type: "sale",
            qty_delta: -u.qtyToDeduct,
            cost_delta_paise: -costDelta,
            avg_cost_snapshot: item.avg_cost_paise_per_unit,
            bill_id: billId,
            bill_line_id: pl.id,
            purchase_id: null,
            reason: `Bill ${seqInfo.billNumber}`,
            business_date: seqInfo.businessDate,
            created_at: nowIso,
          });
          stockQtyUpdates.set(
            u.stockItemId,
            Number(((stockQtyUpdates.get(u.stockItemId) ?? item.current_qty) - u.qtyToDeduct).toFixed(3))
          );
        }

        billLines.push({
          id: pl.id,
          bill_id: billId,
          menu_item_id: pl.line.menuItemId,
          size_id: pl.line.sizeId,
          item_name_snapshot: pl.line.menuItemName,
          size_name_snapshot: pl.line.sizeName,
          hsn_sac_snapshot: pl.line.hsnSacCode,
          tax_rate_bps_snapshot: pl.line.taxRateBps,
          quantity: pl.line.quantity,
          unit_price_paise: pl.unitPrice,
          addons_total_paise: pl.addonsUnitTotal * pl.line.quantity,
          line_subtotal_paise: lineTax.lineSubtotalPaise,
          line_discount_paise: lineTax.lineDiscountPaise,
          line_taxable_paise: lineTax.lineTaxablePaise,
          line_cgst_paise: lineTax.lineCgstPaise,
          line_sgst_paise: lineTax.lineSgstPaise,
          line_total_paise: lineTax.lineTotalPaise,
          est_cogs_paise: lineCogs,
          sort_order: pl.index,
        });

        for (const addon of pl.line.addons) {
          billLineAddons.push({
            id: generateUuidV7(),
            bill_line_id: pl.id,
            addon_id: addon.addonId,
            addon_name_snapshot: addon.name,
            unit_price_paise: addon.pricePaise,
          });
        }
      }

      const shopAddress = [settings.address_line, settings.city, settings.state_name, settings.pincode]
        .filter(Boolean)
        .join(", ");

      const bill: BillRecord = {
        id: billId,
        financial_year: seqInfo.financialYear,
        bill_seq: seqInfo.billSeq,
        bill_number: seqInfo.billNumber,
        business_date: seqInfo.businessDate,
        token_number: seqInfo.tokenNumber,
        customer_id: customer?.id ?? null,
        check_in_id: params.checkInId,
        status: "paid",
        gst_mode: settings.gst_mode,
        price_tax_mode: settings.price_tax_mode,
        shop_name_snapshot: settings.shop_name,
        shop_address_snapshot: shopAddress || null,
        shop_gstin_snapshot: settings.gstin,
        customer_name_snapshot: customer?.name ?? "Walk-in",
        customer_phone_snapshot: customer?.phone ?? null,
        subtotal_paise: taxSummary.subtotalPaise,
        discount_source_type: params.discount && taxSummary.discountPaise > 0 ? params.discount.sourceType : null,
        applied_reward_id:
          params.discount?.sourceType === "reward" && taxSummary.discountPaise > 0
            ? params.discount.sourceId ?? null
            : null,
        applied_offer_rule_id:
          params.discount?.sourceType === "offer_rule" && taxSummary.discountPaise > 0
            ? params.discount.sourceId ?? null
            : null,
        applied_coupon_id:
          params.discount?.sourceType === "coupon" && taxSummary.discountPaise > 0
            ? params.discount.sourceId ?? null
            : null,
        discount_label_snapshot: params.discount && taxSummary.discountPaise > 0 ? params.discount.label : null,
        discount_paise: taxSummary.discountPaise,
        taxable_paise: taxSummary.taxablePaise,
        cgst_paise: taxSummary.cgstPaise,
        sgst_paise: taxSummary.sgstPaise,
        round_off_paise: taxSummary.roundOffPaise,
        total_paise: taxSummary.totalPaise,
        whatsapp_status: customer?.phone ? "pending" : "no_phone",
        whatsapp_opened_at: null,
        cancelled_at: null,
        cancel_reason: null,
        cancel_juice_already_made: null,
        cancel_flagged_review: false,
        device_id: DEVICE_ID,
        paid_at: nowIso,
        created_at: nowIso,
        updated_at: nowIso,
      };

      const cashReceived =
        params.paymentMethod === "cash" ? params.cashReceivedPaise ?? taxSummary.totalPaise : null;
      const changePaise =
        params.paymentMethod === "cash" && cashReceived != null
          ? Math.max(0, cashReceived - taxSummary.totalPaise)
          : null;

      const payment: PaymentRecord = {
        id: generateUuidV7(),
        bill_id: billId,
        direction: "in",
        method: params.paymentMethod,
        amount_paise: taxSummary.totalPaise,
        cash_received_paise: cashReceived,
        change_paise: changePaise,
        upi_ref_note: params.paymentMethod === "upi" ? params.upiRefNote?.trim() || null : null,
        business_date: seqInfo.businessDate,
        confirmed_at: nowIso,
      };

      // Update counters, bill, lines, addons, payment
      await db.fy_bill_counters.put({
        financial_year: seqInfo.financialYear,
        last_bill_seq: seqInfo.billSeq,
        last_token_date: seqInfo.businessDate,
        last_token_number: seqInfo.tokenNumber,
        updated_at: nowIso,
      });
      await db.bills.put(bill);
      await db.bill_lines.bulkPut(billLines);
      if (billLineAddons.length > 0) await db.bill_line_addons.bulkPut(billLineAddons);
      await db.payments.put(payment);

      // Update stock quantities & ledger
      if (stockMovements.length > 0) await db.stock_movements.bulkPut(stockMovements);
      for (const [stockItemId, newQty] of stockQtyUpdates.entries()) {
        await db.stock_items.update(stockItemId, { current_qty: newQty, updated_at: nowIso });
      }

      // Mark applied reward used
      if (bill.applied_reward_id) {
        await db.rewards.update(bill.applied_reward_id, {
          status: "used",
          used_bill_id: billId,
          used_at: nowIso,
          updated_at: nowIso,
        });
      }

      // Guard against over-using a single/multi-use Gift QR inside the atomic transaction
      let usedCouponUpdate: {
        id: string;
        status: "unused" | "used";
        used_count: number;
        max_uses: number;
        used_bill_id: string;
        used_at: string;
      } | null = null;
      if (bill.applied_coupon_id) {
        const couponRow = await db.coupons.get(bill.applied_coupon_id);
        if (!couponRow || couponRow.status === "disabled") {
          throw new Error("This gift QR has been disabled or not found.");
        }
        const maxUses = Math.max(1, couponRow.max_uses ?? 1);
        const usedCount = couponRow.used_count ?? (couponRow.status === "used" ? maxUses : 0);
        if (couponRow.status === "used" || usedCount >= maxUses) {
          throw new Error(
            maxUses > 1
              ? `All ${maxUses} uses of this gift QR have been redeemed.`
              : "This gift QR has already been used."
          );
        }
        if (customer) {
          const priorForCust = await db.bills
            .where("customer_id")
            .equals(customer.id)
            .filter((b) => b.status === "paid" && b.applied_coupon_id === couponRow.id)
            .first();
          if (priorForCust) {
            throw new Error(`${customer.name} has already used this gift QR.`);
          }
        }
        const nextUsed = usedCount + 1;
        const nextStatus: "unused" | "used" = nextUsed >= maxUses ? "used" : "unused";
        await db.coupons.update(bill.applied_coupon_id, {
          status: nextStatus,
          used_count: nextUsed,
          max_uses: maxUses,
          used_bill_id: billId,
          used_at: nowIso,
          updated_at: nowIso,
        });
        usedCouponUpdate = {
          id: bill.applied_coupon_id,
          status: nextStatus,
          used_count: nextUsed,
          max_uses: maxUses,
          used_bill_id: billId,
          used_at: nowIso,
        };
      }

      // Mark selected check-in AND any other active waiting check-in for this customer as billed
      const resolvedCheckInIds: string[] = [];
      if (params.checkInId) {
        await db.check_ins.update(params.checkInId, {
          status: "billed",
          resolved_at: nowIso,
          resolved_bill_id: billId,
        });
        resolvedCheckInIds.push(params.checkInId);
      }
      if (customer) {
        const waitingForCust = await db.check_ins
          .where("customer_id")
          .equals(customer.id)
          .filter((ci) => ci.status === "waiting" && ci.id !== params.checkInId)
          .toArray();
        for (const ci of waitingForCust) {
          await db.check_ins.update(ci.id, {
            status: "billed",
            resolved_at: nowIso,
            resolved_bill_id: billId,
          });
          resolvedCheckInIds.push(ci.id);
        }
      }

      // Loyalty sticker, milestone rewards, and referral conversion on friend's 1st paid bill
      let stickerEvent: StickerEventRecord | null = null;
      const newRewards: RewardRecord[] = [];
      let convertedReferral = null;

      if (customer) {
        const offerRules = await db.offer_rules.toArray();
        const milestoneRules = offerRules
          .filter((r) => r.offer_type === "sticker_milestone" && r.milestone_slot != null)
          .map((r) => ({
            id: r.id,
            name: r.name,
            milestoneSlot: r.milestone_slot!,
            discountType: r.discount_type,
            discountValue: r.discount_value,
            minBillPaise: r.min_bill_paise,
            maxDiscountPaise: r.max_discount_paise,
            validityDays: r.validity_days,
            eligibleMenuItemIds: r.eligible_menu_item_ids,
            description: r.description,
            isActive: r.is_active,
          }));

        const earn = computeStickerEarn({
          subtotalPaise: bill.subtotal_paise,
          minBillForStickerPaise: settings.min_bill_for_sticker_paise,
          currentStickers: customer.current_stickers,
          completedBoards: customer.completed_boards,
          boardSize: settings.sticker_board_size,
          milestoneRules,
        });

        if (earn.awarded) {
          stickerEvent = {
            id: generateUuidV7(),
            customer_id: customer.id,
            bill_id: billId,
            event_type: "earn",
            delta: 1,
            board_number: earn.boardNumber,
            slot_number: earn.slotNumber,
            seen_by_customer: false,
            created_at: nowIso,
          };
          await db.sticker_events.put(stickerEvent);

          for (const rule of earn.triggeredMilestones) {
            const rew: RewardRecord = {
              id: generateUuidV7(),
              customer_id: customer.id,
              offer_rule_id: rule.id,
              source_type: "sticker_milestone",
              source_bill_id: billId,
              referral_id: null,
              milestone_slot: rule.milestoneSlot,
              birthday_year: null,
              title: rule.name,
              conditions_text:
                rule.description ?? `Valid for ${rule.validityDays} days on next bill`,
              discount_type: rule.discountType,
              discount_value: rule.discountValue,
              min_bill_paise: rule.minBillPaise,
              max_discount_paise: rule.maxDiscountPaise,
              eligible_menu_item_ids: rule.eligibleMenuItemIds,
              status: "ready",
              flagged_after_source_cancel: false,
              issued_at: nowIso,
              expires_at: buildRewardExpiryIso(rule.validityDays, now),
              used_bill_id: null,
              used_at: null,
              revoked_reason: null,
              updated_at: nowIso,
            };
            newRewards.push(rew);
            await db.rewards.put(rew);
          }
        }

        // Convert referral on friend's FIRST paid bill
        const pendingRef = await db.referrals
          .where("referred_customer_id")
          .equals(customer.id)
          .first();
        if (pendingRef && pendingRef.status === "joined") {
          convertedReferral = {
            ...pendingRef,
            status: "converted" as const,
            qualifying_bill_id: billId,
            converted_at: nowIso,
          };
          await db.referrals.put(convertedReferral);

          const refRule = offerRules.find((r) => r.offer_type === "referral_referrer" && r.is_active);
          if (refRule) {
            const refReward: RewardRecord = {
              id: generateUuidV7(),
              customer_id: pendingRef.referrer_customer_id,
              offer_rule_id: refRule.id,
              source_type: "referral",
              source_bill_id: billId,
              referral_id: pendingRef.id,
              milestone_slot: null,
              birthday_year: null,
              title: refRule.name,
              conditions_text:
                refRule.description ?? `Unlocked when your friend paid their first bill`,
              discount_type: refRule.discount_type,
              discount_value: refRule.discount_value,
              min_bill_paise: refRule.min_bill_paise,
              max_discount_paise: refRule.max_discount_paise,
              eligible_menu_item_ids: refRule.eligible_menu_item_ids,
              status: "ready",
              flagged_after_source_cancel: false,
              issued_at: nowIso,
              expires_at: buildRewardExpiryIso(refRule.validity_days, now),
              used_bill_id: null,
              used_at: null,
              revoked_reason: null,
              updated_at: nowIso,
            };
            newRewards.push(refReward);
            await db.rewards.put(refReward);
          }
        }

        await db.customers.update(customer.id, {
          current_stickers: earn.newCurrentStickers,
          completed_boards: earn.newCompletedBoards,
          total_visits: customer.total_visits + 1,
          total_spent_paise: customer.total_spent_paise + bill.total_paise,
          last_visit_at: nowIso,
          updated_at: nowIso,
        });
      }

      if (params.activeDraftId) {
        await db.draft_carts.delete(params.activeDraftId);
      }

      // Append single atomic idempotent sync event for the complete bill bundle
      const updatedCustForSync = customer ? await db.customers.get(customer.id) : null;
      const fyCounterForSync = await db.fy_bill_counters.get(seqInfo.financialYear);
      const stockSnapshots = [...stockQtyUpdates.entries()].map(([stock_item_id, current_qty]) => ({
        stock_item_id,
        current_qty,
        updated_at: nowIso,
      }));
      await enqueueOutboxEvent(
        db,
        "bill_bundle",
        "create",
        {
          bill,
          bill_lines: billLines,
          bill_line_addons: billLineAddons,
          payment,
          stock_movements: stockMovements,
          stock_qty_updates: stockSnapshots,
          fy_bill_counter: fyCounterForSync ?? null,
          resolved_check_in_ids: resolvedCheckInIds,
          sticker_event: stickerEvent,
          new_rewards: newRewards,
          converted_referral: convertedReferral,
          updated_customer: updatedCustForSync,
          used_reward_id: bill.applied_reward_id,
          used_coupon_id: bill.applied_coupon_id,
          used_coupon_update: usedCouponUpdate,
        },
        `bill_bundle:create:${billId}`
      );

      return { bill, lines: billLines, lineAddons: billLineAddons, payment, stickerEvent, newRewards };
    }
  );
}

export async function cancelBillAtomic(params: {
  db?: JuicePosLocalDb;
  billId: string;
  reason: string;
  juiceAlreadyMade: boolean;
  refundMethod?: PaymentMethod | null;
  now?: Date;
}): Promise<{ flaggedReview: boolean; cancelledBill: BillRecord }> {
  const db = params.db ?? getPosLocalDb();
  const now = params.now ?? new Date();
  const nowIso = now.toISOString();
  const cleanReason = params.reason.trim();
  if (!cleanReason) throw new Error("Cancellation reason is required.");

  return db.transaction(
    "rw",
    [
      db.shop_settings,
      db.bills,
      db.payments,
      db.customers,
      db.sticker_events,
      db.rewards,
      db.coupons,
      db.referrals,
      db.stock_items,
      db.stock_movements,
      db.audit_log,
      db.sync_outbox,
      db.sync_meta,
    ],
    async () => {
      const bill = await db.bills.get(params.billId);
      if (!bill) throw new Error("Bill not found.");
      if (bill.status === "cancelled") {
        return { flaggedReview: bill.cancel_flagged_review, cancelledBill: bill };
      }

      const settings = await db.shop_settings.get(1);
      const boardSize = settings?.sticker_board_size ?? 10;
      let flaggedReview = false;

      // 1. Reverse stock deductions (and record wastage if juice already made!)
      const origMovements = await db.stock_movements
        .where("bill_id")
        .equals(bill.id)
        .filter((m) => m.movement_type === "sale")
        .toArray();
      const reversalMovements: StockMovementRecord[] = [];
      const stockQtyUpdates: Array<{ stock_item_id: string; current_qty: number; updated_at: string }> = [];
      for (const mov of origMovements) {
        const revQty = Number((-mov.qty_delta).toFixed(3));
        const revMov: StockMovementRecord = {
          id: generateUuidV7(),
          stock_item_id: mov.stock_item_id,
          movement_type: "cancellation_reversal",
          qty_delta: revQty,
          cost_delta_paise: -mov.cost_delta_paise,
          avg_cost_snapshot: mov.avg_cost_snapshot,
          bill_id: bill.id,
          bill_line_id: mov.bill_line_id,
          purchase_id: null,
          reason: `Cancelled ${bill.bill_number}: ${cleanReason}`,
          business_date: bill.business_date,
          created_at: nowIso,
        };
        reversalMovements.push(revMov);

        const item = await db.stock_items.get(mov.stock_item_id);
        if (item) {
          let nextQty = Number((item.current_qty + revQty).toFixed(3));
          if (params.juiceAlreadyMade) {
            const wasteMov: StockMovementRecord = {
              id: generateUuidV7(),
              stock_item_id: mov.stock_item_id,
              movement_type: "wastage",
              qty_delta: mov.qty_delta, // negative again
              cost_delta_paise: mov.cost_delta_paise,
              avg_cost_snapshot: mov.avg_cost_snapshot,
              bill_id: bill.id,
              bill_line_id: mov.bill_line_id,
              purchase_id: null,
              reason: `Already made before cancel (${bill.bill_number})`,
              business_date: bill.business_date,
              created_at: nowIso,
            };
            reversalMovements.push(wasteMov);
            nextQty = Number((nextQty + mov.qty_delta).toFixed(3));
          }
          await db.stock_items.update(item.id, { current_qty: nextQty, updated_at: nowIso });
          stockQtyUpdates.push({ stock_item_id: item.id, current_qty: nextQty, updated_at: nowIso });
        }
      }
      if (reversalMovements.length > 0) await db.stock_movements.bulkPut(reversalMovements);

      // 2. Restore applied coupon usage (works for both 1-use and shared multi-use Gift QRs)
      let restoredCoupon: CouponRecord | null = null;
      if (bill.applied_coupon_id) {
        const coupon = await db.coupons.get(bill.applied_coupon_id);
        if (coupon && coupon.status !== "disabled") {
          const maxUses = Math.max(1, coupon.max_uses ?? 1);
          const currentUsed = coupon.used_count ?? (coupon.status === "used" ? maxUses : 1);
          const nextUsed = Math.max(0, currentUsed - 1);
          const isExpired = new Date(coupon.expires_at).getTime() < now.getTime();
          restoredCoupon = {
            ...coupon,
            max_uses: maxUses,
            used_count: nextUsed,
            status: isExpired ? "expired" : nextUsed >= maxUses ? "used" : "unused",
            used_bill_id: nextUsed === 0 ? null : coupon.used_bill_id === bill.id ? null : coupon.used_bill_id,
            used_at: nextUsed === 0 ? null : coupon.used_bill_id === bill.id ? null : coupon.used_at,
            updated_at: nowIso,
          };
          await db.coupons.put(restoredCoupon);
        }
      }

      // 3. Restore applied personal reward used on this bill
      let restoredReward: RewardRecord | null = null;
      if (bill.applied_reward_id) {
        const usedRew = await db.rewards.get(bill.applied_reward_id);
        if (usedRew && usedRew.status === "used" && usedRew.used_bill_id === bill.id) {
          const isExpired = new Date(usedRew.expires_at).getTime() < now.getTime();
          restoredReward = {
            ...usedRew,
            status: isExpired ? "expired" : "ready",
            used_bill_id: null,
            used_at: null,
            updated_at: nowIso,
          };
          await db.rewards.put(restoredReward);
        }
      }

      // 4. Reverse earned sticker + handle rewards spawned by this bill
      let reverseStickerEvent: StickerEventRecord | null = null;
      let updatedCustomerForSync: CustomerRecord | null = null;
      const earnEvent = await db.sticker_events
        .where("bill_id")
        .equals(bill.id)
        .filter((e) => e.event_type === "earn")
        .first();
      if (earnEvent && bill.customer_id) {
        const customer = await db.customers.get(bill.customer_id);
        reverseStickerEvent = {
          id: generateUuidV7(),
          customer_id: bill.customer_id,
          bill_id: bill.id,
          event_type: "reverse",
          delta: -1,
          board_number: earnEvent.board_number,
          slot_number: earnEvent.slot_number,
          seen_by_customer: true,
          created_at: nowIso,
        };
        await db.sticker_events.put(reverseStickerEvent);

        if (customer) {
          const rev = computeStickerReverse({
            currentStickers: customer.current_stickers,
            completedBoards: customer.completed_boards,
            boardSize,
          });
          updatedCustomerForSync = {
            ...customer,
            current_stickers: rev.newCurrentStickers,
            completed_boards: rev.newCompletedBoards,
            total_visits: Math.max(0, customer.total_visits - 1),
            total_spent_paise: Math.max(0, customer.total_spent_paise - bill.total_paise),
            updated_at: nowIso,
          };
          await db.customers.put(updatedCustomerForSync);
        }
      }

      // Handle rewards earned from this bill (revoke if unused, flag if already used!)
      const updatedSpawnedRewards: RewardRecord[] = [];
      const spawnedRewards = await db.rewards
        .where("source_bill_id")
        .equals(bill.id)
        .toArray();
      for (const rew of spawnedRewards) {
        if (rew.status === "used") {
          flaggedReview = true;
          const updated = { ...rew, flagged_after_source_cancel: true, updated_at: nowIso };
          await db.rewards.put(updated);
          updatedSpawnedRewards.push(updated);
        } else if (rew.status === "ready") {
          const updated = {
            ...rew,
            status: "revoked" as const,
            revoked_reason: `Source bill ${bill.bill_number} cancelled: ${cleanReason}`,
            updated_at: nowIso,
          };
          await db.rewards.put(updated);
          updatedSpawnedRewards.push(updated);
        }
      }

      // Handle referral converted by this bill
      let revokedReferral = null;
      const convertedRef = await db.referrals
        .where("status")
        .equals("converted")
        .filter((r) => r.qualifying_bill_id === bill.id)
        .first();
      if (convertedRef) {
        revokedReferral = {
          ...convertedRef,
          status: "revoked" as const,
          qualifying_bill_id: null,
          converted_at: null,
        };
        await db.referrals.put(revokedReferral);
      }

      // Optional refund payment entry for Day Closing accuracy
      let refundPayment: PaymentRecord | null = null;
      const origPayment = await db.payments
        .where("bill_id")
        .equals(bill.id)
        .filter((p) => p.direction === "in")
        .first();
      if (origPayment) {
        refundPayment = {
          id: generateUuidV7(),
          bill_id: bill.id,
          direction: "out",
          method: params.refundMethod ?? origPayment.method,
          amount_paise: bill.total_paise,
          cash_received_paise: null,
          change_paise: null,
          upi_ref_note: `Refund for cancelled ${bill.bill_number}`,
          business_date: getIstDateString(now),
          confirmed_at: nowIso,
        };
        await db.payments.put(refundPayment);
      }

      const cancelledBill: BillRecord = {
        ...bill,
        status: "cancelled",
        cancelled_at: nowIso,
        cancel_reason: cleanReason,
        cancel_juice_already_made: params.juiceAlreadyMade,
        cancel_flagged_review: flaggedReview,
        updated_at: nowIso,
      };
      await db.bills.put(cancelledBill);

      await appendAuditLog(db, "bill.cancel", "bill", bill.id, {
        bill_number: bill.bill_number,
        reason: cleanReason,
        juice_already_made: params.juiceAlreadyMade,
        flagged_review: flaggedReview,
      });

      await enqueueOutboxEvent(
        db,
        "bill_bundle",
        "cancel",
        {
          bill_id: bill.id,
          reason: cleanReason,
          juice_already_made: params.juiceAlreadyMade,
          cancelled_at: nowIso,
          cancel_flagged_review: flaggedReview,
          reversal_movements: reversalMovements,
          stock_qty_updates: stockQtyUpdates,
          reverse_sticker_event: reverseStickerEvent,
          updated_customer: updatedCustomerForSync,
          restored_coupon: restoredCoupon,
          restored_reward: restoredReward,
          updated_spawned_rewards: updatedSpawnedRewards,
          revoked_referral: revokedReferral,
          refund_payment: refundPayment,
        },
        `bill_bundle:cancel:${bill.id}`
      );

      return { flaggedReview, cancelledBill };
    }
  );
}

export async function createCustomerLocal(params: {
  db?: JuicePosLocalDb;
  name: string;
  phone?: string | null;
  birthday?: string | null;
  channel: "web" | "keypad" | "card";
  consentOffers?: boolean;
  issueCard?: boolean;
}): Promise<{ customer: CustomerRecord; card: CustomerCardRecord | null; welcomeReward: RewardRecord | null }> {
  const db = params.db ?? getPosLocalDb();
  const now = new Date();
  const nowIso = now.toISOString();
  const cleanPhone = params.phone?.trim() || null;

  return db.transaction(
    "rw",
    [db.customers, db.customer_cards, db.offer_rules, db.rewards, db.sync_outbox, db.sync_meta],
    async () => {
      if (cleanPhone) {
        const dup = await db.customers
          .where("phone")
          .equals(cleanPhone)
          .filter((c) => c.status === "active")
          .first();
        if (dup) throw new Error(`Phone ${cleanPhone} is already registered to ${dup.name}.`);
      }

      const customer: CustomerRecord = {
        id: generateUuidV7(),
        name: params.name.trim(),
        phone: cleanPhone,
        birthday: params.birthday || null,
        channel: params.channel,
        has_web_login: false,
        consent_offers: Boolean(params.consentOffers),
        consent_updated_at: params.consentOffers ? nowIso : null,
        referral_code: randomAlphanumCode(8),
        current_stickers: 0,
        completed_boards: 0,
        total_visits: 0,
        total_spent_paise: 0,
        last_visit_at: null,
        status: "active",
        merged_into_customer_id: null,
        deletion_requested_at: null,
        notes: null,
        created_at: nowIso,
        updated_at: nowIso,
      };
      await db.customers.put(customer);

      let card: CustomerCardRecord | null = null;
      if (params.issueCard || params.channel === "card") {
        card = {
          id: generateUuidV7(),
          customer_id: customer.id,
          qr_token: `card_${randomTokenHex(16)}`,
          status: "active",
          blocked_reason: null,
          issued_at: nowIso,
          blocked_at: null,
        };
        await db.customer_cards.put(card);
      }

      const welcomeRule = await db.offer_rules
        .where("offer_type")
        .equals("welcome")
        .filter((r) => r.is_active)
        .first();
      let welcomeReward: RewardRecord | null = null;
      if (welcomeRule) {
        welcomeReward = {
          id: generateUuidV7(),
          customer_id: customer.id,
          offer_rule_id: welcomeRule.id,
          source_type: "welcome",
          source_bill_id: null,
          referral_id: null,
          milestone_slot: null,
          birthday_year: null,
          title: welcomeRule.name,
          conditions_text: welcomeRule.description ?? `Valid for ${welcomeRule.validity_days} days`,
          discount_type: welcomeRule.discount_type,
          discount_value: welcomeRule.discount_value,
          min_bill_paise: welcomeRule.min_bill_paise,
          max_discount_paise: welcomeRule.max_discount_paise,
          eligible_menu_item_ids: welcomeRule.eligible_menu_item_ids,
          status: "ready",
          flagged_after_source_cancel: false,
          issued_at: nowIso,
          expires_at: buildRewardExpiryIso(welcomeRule.validity_days, now),
          used_bill_id: null,
          used_at: null,
          revoked_reason: null,
          updated_at: nowIso,
        };
        await db.rewards.put(welcomeReward);
      }

      await enqueueOutboxEvent(db, "customer", "upsert", customer as unknown as Record<string, unknown>);
      if (card) await enqueueOutboxEvent(db, "customer_card", "upsert", card as unknown as Record<string, unknown>);
      if (welcomeReward) {
        await enqueueOutboxEvent(db, "reward", "upsert", welcomeReward as unknown as Record<string, unknown>);
      }
      return { customer, card, welcomeReward };
    }
  );
}

export async function issueReplacementCardLocal(
  customerId: string,
  blockedReason: string
): Promise<CustomerCardRecord> {
  const db = getPosLocalDb();
  const nowIso = new Date().toISOString();
  return db.transaction("rw", [db.customer_cards, db.audit_log, db.sync_outbox, db.sync_meta], async () => {
    const activeCards = await db.customer_cards
      .where("customer_id")
      .equals(customerId)
      .filter((c) => c.status === "active")
      .toArray();
    for (const c of activeCards) {
      await db.customer_cards.update(c.id, {
        status: "blocked",
        blocked_reason: blockedReason || "Replaced / lost",
        blocked_at: nowIso,
      });
    }
    const newCard: CustomerCardRecord = {
      id: generateUuidV7(),
      customer_id: customerId,
      qr_token: `card_${randomTokenHex(16)}`,
      status: "active",
      blocked_reason: null,
      issued_at: nowIso,
      blocked_at: null,
    };
    await db.customer_cards.put(newCard);
    await appendAuditLog(db, "card.replace", "customer", customerId, { new_card_id: newCard.id, reason: blockedReason });
    await enqueueOutboxEvent(db, "customer_card", "upsert", newCard as unknown as Record<string, unknown>);
    return newCard;
  });
}

export async function mergeCustomersLocal(primaryId: string, duplicateId: string): Promise<void> {
  if (primaryId === duplicateId) throw new Error("Choose two different customers to merge.");
  const db = getPosLocalDb();
  const nowIso = new Date().toISOString();
  await db.transaction(
    "rw",
    [db.shop_settings, db.customers, db.bills, db.rewards, db.sticker_events, db.customer_cards, db.audit_log, db.sync_outbox, db.sync_meta],
    async () => {
      const primary = await db.customers.get(primaryId);
      const dup = await db.customers.get(duplicateId);
      const settings = await db.shop_settings.get(1);
      if (!primary || !dup) throw new Error("Customer record not found.");
      const boardSize = settings?.sticker_board_size ?? 10;

      const totalStickers =
        primary.completed_boards * boardSize +
        primary.current_stickers +
        dup.completed_boards * boardSize +
        dup.current_stickers;

      await db.bills.where("customer_id").equals(duplicateId).modify({ customer_id: primaryId, updated_at: nowIso });
      await db.rewards.where("customer_id").equals(duplicateId).modify({ customer_id: primaryId, updated_at: nowIso });
      await db.sticker_events.where("customer_id").equals(duplicateId).modify({ customer_id: primaryId });
      await db.customer_cards
        .where("customer_id")
        .equals(duplicateId)
        .filter((c) => c.status === "active")
        .modify({ status: "replaced", blocked_reason: "Merged into another account", blocked_at: nowIso });

      await db.customers.update(primaryId, {
        phone: primary.phone ?? dup.phone,
        birthday: primary.birthday ?? dup.birthday,
        current_stickers: totalStickers % boardSize,
        completed_boards: Math.floor(totalStickers / boardSize),
        total_visits: primary.total_visits + dup.total_visits,
        total_spent_paise: primary.total_spent_paise + dup.total_spent_paise,
        consent_offers: primary.consent_offers || dup.consent_offers,
        updated_at: nowIso,
      });

      await db.customers.update(duplicateId, {
        phone: null,
        status: "merged",
        merged_into_customer_id: primaryId,
        updated_at: nowIso,
      });

      await appendAuditLog(db, "customer.merge", "customer", primaryId, { merged_from: duplicateId });
      await enqueueOutboxEvent(db, "customer", "merge", {
        primary_id: primaryId,
        duplicate_id: duplicateId,
        primary_customer: await db.customers.get(primaryId),
        merged_at: nowIso,
      });
    }
  );
}

export async function updateBillWhatsappStatusLocal(
  billId: string,
  status: "opened" | "skipped"
): Promise<void> {
  const db = getPosLocalDb();
  const nowIso = new Date().toISOString();
  await db.transaction("rw", [db.bills, db.sync_outbox, db.sync_meta], async () => {
    await db.bills.update(billId, {
      whatsapp_status: status,
      whatsapp_opened_at: status === "opened" ? nowIso : null,
      updated_at: nowIso,
    });
    await enqueueOutboxEvent(db, "bill", "whatsapp_status", {
      id: billId,
      whatsapp_status: status,
      whatsapp_opened_at: status === "opened" ? nowIso : null,
    });
  });
}

export async function disableCouponLocal(couponId: string): Promise<void> {
  const db = getPosLocalDb();
  const nowIso = new Date().toISOString();
  await db.transaction("rw", [db.coupons, db.sync_outbox, db.sync_meta], async () => {
    await db.coupons.update(couponId, { status: "disabled", updated_at: nowIso });
    await enqueueOutboxEvent(db, "coupon", "update", {
      id: couponId,
      status: "disabled",
      updated_at: nowIso,
    });
  });
}

export async function enqueueEntitySync(
  entityType:
    | "offer_rule"
    | "category"
    | "menu_item"
    | "item_size"
    | "recipe"
    | "stock_item"
    | "shop_settings"
    | "message_log"
    | "customer",
  operation: "upsert" | "insert" | "delete",
  payload: Record<string, unknown>
): Promise<void> {
  const db = getPosLocalDb();
  await db.transaction("rw", [db.sync_outbox, db.sync_meta], async () => {
    await enqueueOutboxEvent(db, entityType, operation, payload);
  });
}

export async function generateCouponBatchLocal(params: {
  name: string;
  discountType: "percent" | "flat";
  discountValue: number;
  minBillPaise: number;
  maxDiscountPaise: number | null;
  quantity: number; // Max number of people who can redeem this single shared QR
  expiresAtIso: string;
}): Promise<{ batch: CouponBatchRecord; coupons: CouponRecord[] }> {
  const db = getPosLocalDb();
  const nowIso = new Date().toISOString();
  const maxUses = Math.max(1, Math.min(1000, Math.round(params.quantity || 1)));
  const batch: CouponBatchRecord = {
    id: generateUuidV7(),
    name: params.name.trim(),
    discount_type: params.discountType,
    discount_value: params.discountValue,
    min_bill_paise: params.minBillPaise,
    max_discount_paise: params.maxDiscountPaise,
    quantity: maxUses,
    expires_at: params.expiresAtIso,
    created_at: nowIso,
  };

  // Create ONE single shared Gift QR usable up to `maxUses` times (instead of N separate QRs)
  const token = `cpn_${randomTokenHex(10)}`;
  const tokenHash = await sha256Hex(token);
  const coupons: CouponRecord[] = [
    {
      id: generateUuidV7(),
      batch_id: batch.id,
      token,
      token_hash: tokenHash,
      label: batch.name,
      discount_type: batch.discount_type,
      discount_value: batch.discount_value,
      min_bill_paise: batch.min_bill_paise,
      max_discount_paise: batch.max_discount_paise,
      status: "unused",
      expires_at: batch.expires_at,
      used_at: null,
      used_bill_id: null,
      max_uses: maxUses,
      used_count: 0,
      created_at: nowIso,
      updated_at: nowIso,
    },
  ];

  await db.transaction("rw", [db.coupon_batches, db.coupons, db.sync_outbox, db.sync_meta], async () => {
    await db.coupon_batches.put(batch);
    await db.coupons.bulkPut(coupons);
    await enqueueOutboxEvent(db, "coupon_batch", "create", { batch, coupons });
  });
  return { batch, coupons };
}

export async function recordPurchaseAtomic(params: {
  stockItemId: string;
  supplierId: string | null;
  receiptRef: string | null;
  qtyBaseUnit: number;
  totalCostPaise: number;
  purchaseDate: string;
  notes: string | null;
}): Promise<PurchaseRecord> {
  const db = getPosLocalDb();
  const nowIso = new Date().toISOString();

  return db.transaction(
    "rw",
    [db.stock_items, db.purchases, db.stock_movements, db.sync_outbox, db.sync_meta],
    async () => {
      const item = await db.stock_items.get(params.stockItemId);
      if (!item) throw new Error("Stock item not found.");

      const calc = computeWeightedAvgCost({
        currentQtyBase: item.current_qty,
        currentAvgCostPaisePerUnit: item.avg_cost_paise_per_unit,
        purchaseQtyBase: params.qtyBaseUnit,
        purchaseTotalCostPaise: params.totalCostPaise,
      });

      const purchase: PurchaseRecord = {
        id: generateUuidV7(),
        stock_item_id: item.id,
        supplier_id: params.supplierId,
        receipt_ref: params.receiptRef?.trim() || null,
        qty_base_unit: params.qtyBaseUnit,
        total_cost_paise: params.totalCostPaise,
        unit_cost_paise: calc.unitCostPaise,
        purchase_date: params.purchaseDate,
        notes: params.notes?.trim() || null,
        created_at: nowIso,
      };

      const mov: StockMovementRecord = {
        id: generateUuidV7(),
        stock_item_id: item.id,
        movement_type: "purchase",
        qty_delta: params.qtyBaseUnit,
        cost_delta_paise: params.totalCostPaise,
        avg_cost_snapshot: calc.newAvgCostPaisePerUnit,
        bill_id: null,
        bill_line_id: null,
        purchase_id: purchase.id,
        reason: params.receiptRef ? `Purchase ${params.receiptRef}` : "Stock purchase",
        business_date: params.purchaseDate,
        created_at: nowIso,
      };

      await db.purchases.put(purchase);
      await db.stock_movements.put(mov);
      await db.stock_items.update(item.id, {
        current_qty: calc.newQtyBase,
        avg_cost_paise_per_unit: calc.newAvgCostPaisePerUnit,
        updated_at: nowIso,
      });

      await enqueueOutboxEvent(db, "purchase", "create", { purchase, movement: mov, stock_item: await db.stock_items.get(item.id) });
      return purchase;
    }
  );
}

export async function recordDailyCorrectionAtomic(params: {
  stockItemId: string;
  actualQtyBase: number;
  spoiledQtyBase: number;
  reason: string;
  businessDate: string;
}): Promise<{ wastageDelta: number; adjustmentDelta: number }> {
  const db = getPosLocalDb();
  const nowIso = new Date().toISOString();

  return db.transaction("rw", [db.stock_items, db.stock_movements, db.sync_outbox, db.sync_meta], async () => {
    const item = await db.stock_items.get(params.stockItemId);
    if (!item) throw new Error("Stock item not found.");

    const corr = computeDailyCorrection({
      systemQtyBase: item.current_qty,
      actualQtyBase: params.actualQtyBase,
      spoiledQtyBase: params.spoiledQtyBase,
    });

    const movements: StockMovementRecord[] = [];
    if (corr.wastageDelta !== 0) {
      movements.push({
        id: generateUuidV7(),
        stock_item_id: item.id,
        movement_type: "wastage",
        qty_delta: corr.wastageDelta,
        cost_delta_paise: Math.round(corr.wastageDelta * item.avg_cost_paise_per_unit),
        avg_cost_snapshot: item.avg_cost_paise_per_unit,
        bill_id: null,
        bill_line_id: null,
        purchase_id: null,
        reason: params.reason.trim() || "Spoiled / damaged stock",
        business_date: params.businessDate,
        created_at: nowIso,
      });
    }
    if (corr.adjustmentDelta !== 0) {
      movements.push({
        id: generateUuidV7(),
        stock_item_id: item.id,
        movement_type: "adjustment",
        qty_delta: corr.adjustmentDelta,
        cost_delta_paise: Math.round(corr.adjustmentDelta * item.avg_cost_paise_per_unit),
        avg_cost_snapshot: item.avg_cost_paise_per_unit,
        bill_id: null,
        bill_line_id: null,
        purchase_id: null,
        reason: params.reason.trim() || "Unexplained daily count difference",
        business_date: params.businessDate,
        created_at: nowIso,
      });
    }

    if (movements.length > 0) await db.stock_movements.bulkPut(movements);
    await db.stock_items.update(item.id, { current_qty: corr.newQtyBase, updated_at: nowIso });
    await enqueueOutboxEvent(db, "stock_correction", "create", {
      stock_item_id: item.id,
      new_qty: corr.newQtyBase,
      movements,
    });
    return { wastageDelta: corr.wastageDelta, adjustmentDelta: corr.adjustmentDelta };
  });
}

export async function addExpenseLocal(params: {
  businessDate: string;
  category: string;
  amountPaise: number;
  method: PaymentMethod;
  note: string;
}): Promise<ExpenseRecord> {
  const db = getPosLocalDb();
  const expense: ExpenseRecord = {
    id: generateUuidV7(),
    business_date: params.businessDate,
    category: params.category.trim(),
    amount_paise: params.amountPaise,
    method: params.method,
    note: params.note.trim(),
    created_at: new Date().toISOString(),
  };
  await db.transaction("rw", [db.expenses, db.sync_outbox, db.sync_meta], async () => {
    await db.expenses.put(expense);
    await enqueueOutboxEvent(db, "expense", "create", expense as unknown as Record<string, unknown>);
  });
  return expense;
}

export async function closeDayLocal(params: {
  businessDate: string;
  openingCashPaise: number;
  countedCashPaise: number;
  upiVerifiedNote: string;
  notes: string;
}): Promise<DayClosingRecord> {
  const db = getPosLocalDb();
  const nowIso = new Date().toISOString();

  return db.transaction(
    "rw",
    [db.day_closings, db.payments, db.expenses, db.audit_log, db.sync_outbox, db.sync_meta],
    async () => {
      const existing = await db.day_closings.where("business_date").equals(params.businessDate).first();
      if (existing) throw new Error(`${params.businessDate} is already closed and cannot be overwritten.`);

      const payments = await db.payments.where("business_date").equals(params.businessDate).toArray();
      const expenses = await db.expenses.where("business_date").equals(params.businessDate).toArray();

      const cashSales = payments
        .filter((p) => p.method === "cash" && p.direction === "in")
        .reduce((s, p) => s + p.amount_paise, 0);
      const cashRefunds = payments
        .filter((p) => p.method === "cash" && p.direction === "out")
        .reduce((s, p) => s + p.amount_paise, 0);
      const upiSales = payments
        .filter((p) => p.method === "upi" && p.direction === "in")
        .reduce((s, p) => s + p.amount_paise, 0);
      const cashExpenses = expenses
        .filter((e) => e.method === "cash")
        .reduce((s, e) => s + e.amount_paise, 0);

      const expectedCash = params.openingCashPaise + cashSales - cashRefunds - cashExpenses;
      const diff = params.countedCashPaise - expectedCash;

      const closing: DayClosingRecord = {
        id: generateUuidV7(),
        business_date: params.businessDate,
        opening_cash_paise: params.openingCashPaise,
        cash_sales_paise: cashSales,
        cash_refunds_paise: cashRefunds,
        cash_expenses_paise: cashExpenses,
        expected_cash_paise: expectedCash,
        counted_cash_paise: params.countedCashPaise,
        difference_paise: diff,
        upi_sales_paise: upiSales,
        upi_verified_note: params.upiVerifiedNote.trim() || null,
        notes: params.notes.trim() || null,
        status: "closed",
        closed_at: nowIso,
      };
      await db.day_closings.put(closing);
      await appendAuditLog(db, "day_closing.close", "day_closing", closing.id, {
        business_date: params.businessDate,
        difference_paise: diff,
      });
      await enqueueOutboxEvent(db, "day_closing", "create", closing as unknown as Record<string, unknown>);
      return closing;
    }
  );
}
