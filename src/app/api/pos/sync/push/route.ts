import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/auth/admin-guard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { syncPushBatchSchema } from "@/lib/validation";

export async function POST(req: Request) {
  const auth = await requireAdminUser();
  if (!auth.user) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const parsed = syncPushBatchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid sync batch" }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const ordered = [...parsed.data.events].sort((a, b) => a.client_seq - b.client_seq);
  const results: Array<{ id: string; status: "applied" | "skipped" | "error"; error?: string }> = [];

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

      if (ev.entity_type === "bill_bundle" && ev.operation === "create") {
        const bill = p.bill as Record<string, unknown>;
        const lines = (p.bill_lines as Array<Record<string, unknown>>) ?? [];
        const addons = (p.bill_line_addons as Array<Record<string, unknown>>) ?? [];
        const payment = p.payment as Record<string, unknown> | undefined;
        const movements = (p.stock_movements as Array<Record<string, unknown>>) ?? [];
        const stickerEvent = p.sticker_event as Record<string, unknown> | null | undefined;
        const newRewards = (p.new_rewards as Array<Record<string, unknown>>) ?? [];
        const convertedReferral = p.converted_referral as Record<string, unknown> | null | undefined;
        const updatedCustomer = p.updated_customer as Record<string, unknown> | null | undefined;
        const usedRewardId = typeof p.used_reward_id === "string" ? p.used_reward_id : null;
        const usedCouponId = typeof p.used_coupon_id === "string" ? p.used_coupon_id : null;

        mustOk((await admin.from("bills").upsert(bill as never, { onConflict: "id" })).error);
        if (lines.length) mustOk((await admin.from("bill_lines").upsert(lines as never[], { onConflict: "id" })).error);
        if (addons.length) mustOk((await admin.from("bill_line_addons").upsert(addons as never[], { onConflict: "id" })).error);
        if (payment) mustOk((await admin.from("payments").upsert(payment as never, { onConflict: "id" })).error);
        if (movements.length) mustOk((await admin.from("stock_movements").upsert(movements as never[], { onConflict: "id" })).error);
        if (stickerEvent) mustOk((await admin.from("sticker_events").upsert(stickerEvent as never, { onConflict: "id" })).error);
        if (newRewards.length) mustOk((await admin.from("rewards").upsert(newRewards as never[], { onConflict: "id" })).error);
        if (convertedReferral) mustOk((await admin.from("referrals").upsert(convertedReferral as never, { onConflict: "id" })).error);
        if (updatedCustomer) {
          mustOk(
            (
              await admin
                .from("customers")
                .update({
                  current_stickers: Number(updatedCustomer.current_stickers ?? 0),
                  completed_boards: Number(updatedCustomer.completed_boards ?? 0),
                  total_visits: Number(updatedCustomer.total_visits ?? 0),
                  total_spent_paise: Number(updatedCustomer.total_spent_paise ?? 0),
                  last_visit_at: updatedCustomer.last_visit_at ? String(updatedCustomer.last_visit_at) : null,
                })
                .eq("id", String(updatedCustomer.id))
            ).error
          );
        }
        if (usedRewardId) {
          mustOk(
            (
              await admin
                .from("rewards")
                .update({
                  status: "used",
                  used_bill_id: String(bill.id),
                  used_at: String(bill.paid_at ?? new Date().toISOString()),
                })
                .eq("id", usedRewardId)
            ).error
          );
        }
        if (usedCouponId) {
          mustOk(
            (
              await admin
                .from("coupons")
                .update({
                  status: "used",
                  used_bill_id: String(bill.id),
                  used_at: String(bill.paid_at ?? new Date().toISOString()),
                })
                .eq("id", usedCouponId)
            ).error
          );
        }
        if (bill.check_in_id) {
          mustOk(
            (
              await admin
                .from("check_ins")
                .update({
                  status: "billed",
                  resolved_at: String(bill.paid_at ?? new Date().toISOString()),
                  resolved_bill_id: String(bill.id),
                })
                .eq("id", String(bill.check_in_id))
            ).error
          );
        }
      } else if (ev.entity_type === "bill_bundle" && ev.operation === "cancel") {
        mustOk(
          (
            await admin
              .from("bills")
              .update({
                status: "cancelled",
                cancel_reason: String(p.reason ?? ""),
                cancel_juice_already_made: Boolean(p.juice_already_made),
                cancelled_at: String(p.cancelled_at ?? new Date().toISOString()),
              })
              .eq("id", String(p.bill_id))
          ).error
        );
      } else if (ev.entity_type === "check_in" && ev.operation === "update") {
        mustOk(
          (
            await admin
              .from("check_ins")
              .update({
                status: String(p.status ?? "dismissed"),
                resolved_at: String(p.resolved_at ?? new Date().toISOString()),
              })
              .eq("id", String(p.id))
          ).error
        );
      } else if (ev.entity_type === "customer" && ev.operation === "upsert") {
        mustOk((await admin.from("customers").upsert(p as never, { onConflict: "id" })).error);
      } else if (ev.entity_type === "customer_card" && ev.operation === "upsert") {
        mustOk((await admin.from("customer_cards").upsert(p as never, { onConflict: "id" })).error);
      } else if (ev.entity_type === "reward" && ev.operation === "upsert") {
        mustOk((await admin.from("rewards").upsert(p as never, { onConflict: "id" })).error);
      } else if (ev.entity_type === "coupon_batch" && ev.operation === "create") {
        if (p.batch) mustOk((await admin.from("coupon_batches").upsert(p.batch as never, { onConflict: "id" })).error);
        const coupons = (p.coupons as Array<Record<string, unknown>>) ?? [];
        if (coupons.length) mustOk((await admin.from("coupons").upsert(coupons as never[], { onConflict: "id" })).error);
      } else if (ev.entity_type === "purchase" && ev.operation === "create") {
        if (p.purchase) mustOk((await admin.from("purchases").upsert(p.purchase as never, { onConflict: "id" })).error);
        if (p.movement) mustOk((await admin.from("stock_movements").upsert(p.movement as never, { onConflict: "id" })).error);
        if (p.stock_item) mustOk((await admin.from("stock_items").upsert(p.stock_item as never, { onConflict: "id" })).error);
      } else if (ev.entity_type === "stock_correction" && ev.operation === "create") {
        const movements = (p.movements as Array<Record<string, unknown>>) ?? [];
        if (movements.length) mustOk((await admin.from("stock_movements").upsert(movements as never[], { onConflict: "id" })).error);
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
          synced_at: new Date().toISOString(),
        },
        { onConflict: "idempotency_key" }
      );
      results.push({ id: ev.id, status: "applied" });
    } catch (err) {
      results.push({ id: ev.id, status: "error", error: err instanceof Error ? err.message : "Apply error" });
    }
  }

  return NextResponse.json({ results });
}
