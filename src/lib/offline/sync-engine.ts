import { getPosLocalDb } from "./db";
import type { SyncOutboxRecord } from "@/lib/types/domain";

export interface SyncStatusSummary {
  pendingCount: number;
  failedCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
}

export async function getSyncStatusSummary(): Promise<SyncStatusSummary> {
  const db = getPosLocalDb();
  const [pendingCount, failedCount, lastSynced] = await Promise.all([
    db.sync_outbox.where("status").equals("pending").count(),
    db.sync_outbox.where("status").equals("failed").count(),
    db.sync_meta.get("last_synced_at"),
  ]);
  const firstFailed = failedCount > 0 ? await db.sync_outbox.where("status").equals("failed").first() : null;
  return {
    pendingCount,
    failedCount,
    lastSyncedAt: lastSynced?.value ?? null,
    lastError: firstFailed?.error_message ?? null,
  };
}

/**
 * Pure idempotent replay helper (shared conceptually with server sync handler & unit-tested
 * for Acceptance Test #6: 20 offline bills synced twice -> 20 bills, 20 stickers, 20 stock deductions).
 */
export function replaySyncEventsIdempotently<T extends { idempotency_key: string; client_seq: number }>(
  events: readonly T[],
  processedKeys: Set<string>,
  apply: (event: T) => void
): { applied: number; skipped: number } {
  const ordered = [...events].sort((a, b) => a.client_seq - b.client_seq);
  let applied = 0;
  let skipped = 0;
  for (const event of ordered) {
    if (processedKeys.has(event.idempotency_key)) {
      skipped += 1;
      continue;
    }
    apply(event);
    processedKeys.add(event.idempotency_key);
    applied += 1;
  }
  return { applied, skipped };
}

/**
 * Pushes pending outbox events in strict client_seq order and pulls server delta updates
 * (new web sign-ups, check-ins, profile edits). Safe to run offline (no-op).
 */
export async function runPosSyncOnce(): Promise<{
  pushed: number;
  pulled: number;
  authRequired: boolean;
  error: string | null;
}> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { pushed: 0, pulled: 0, authRequired: false, error: null };
  }

  const db = getPosLocalDb();
  let pushed = 0;
  let pulled = 0;

  try {
    const pending: SyncOutboxRecord[] = await db.sync_outbox
      .where("status")
      .anyOf(["pending", "failed"])
      .sortBy("client_seq");

    if (pending.length > 0) {
      const batch = pending.slice(0, 50);
      const res = await fetch("/api/pos/sync/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          events: batch.map((e) => ({
            id: e.id,
            device_id: e.device_id,
            client_seq: e.client_seq,
            idempotency_key: e.idempotency_key,
            entity_type: e.entity_type,
            operation: e.operation,
            payload: JSON.parse(e.payload_json),
            created_at: e.created_at,
          })),
        }),
      });

      if (res.status === 401 || res.status === 403) {
        return { pushed: 0, pulled: 0, authRequired: true, error: null };
      }
      if (res.status === 503) {
        return { pushed: 0, pulled: 0, authRequired: false, error: "Supabase env not configured" };
      }

      if (!res.ok) {
        const msg = await res.text().catch(() => `HTTP ${res.status}`);
        for (const ev of batch) {
          await db.sync_outbox.update(ev.id, { status: "failed", error_message: msg.slice(0, 240) });
        }
        // Keep going to run pull so newly registered web customers still arrive even if a push item failed!
      } else {
        const data = (await res.json()) as { results?: Array<{ id: string; status: string; error?: string }> };
        const nowIso = new Date().toISOString();
        for (const item of data.results ?? []) {
          if (item.status === "applied" || item.status === "skipped") {
            await db.sync_outbox.update(item.id, { status: "synced", error_message: null, synced_at: nowIso });
            pushed += 1;
          } else {
            await db.sync_outbox.update(item.id, {
              status: "failed",
              error_message: item.error ?? "Sync rejected by server",
            });
          }
        }
      }
    }

    const cursor = await db.sync_meta.get("pull_cursor");
    const pullUrl = cursor?.value
      ? `/api/pos/sync/pull?since=${encodeURIComponent(cursor.value)}`
      : "/api/pos/sync/pull";
    const pullRes = await fetch(pullUrl, { method: "GET", cache: "no-store" });

    if (pullRes.status === 401 || pullRes.status === 403) {
      return { pushed, pulled: 0, authRequired: true, error: null };
    }
    if (pullRes.status === 503) {
      return { pushed, pulled: 0, authRequired: false, error: "Supabase env not configured" };
    }

    if (pullRes.ok) {
      const delta = (await pullRes.json()) as {
        serverTime?: string;
        customers?: Array<Record<string, unknown>>;
        check_ins?: Array<Record<string, unknown>>;
        referrals?: Array<Record<string, unknown>>;
        rewards?: Array<Record<string, unknown>>;
      };

      // Avoid overwriting any record still waiting in local outbox
      const stillPending = await db.sync_outbox.where("status").anyOf(["pending", "failed"]).toArray();
      const pendingIds = new Set<string>();
      for (const ev of stillPending) {
        try {
          const pl = JSON.parse(ev.payload_json) as Record<string, unknown>;
          if (typeof pl.id === "string") pendingIds.add(pl.id);
          if (pl.bill && typeof (pl.bill as { customer_id?: string }).customer_id === "string") {
            pendingIds.add((pl.bill as { customer_id: string }).customer_id);
          }
        } catch {
          // ignore
        }
      }

      await db.transaction(
        "rw",
        [db.customers, db.check_ins, db.referrals, db.rewards, db.sync_meta],
        async () => {
          if (delta.customers?.length) {
            const safe = delta.customers.filter((c) => !pendingIds.has(String(c.id)));
            if (safe.length) {
              await db.customers.bulkPut(safe as never[]);
              pulled += safe.length;
            }
          }
          if (delta.check_ins) {
            // Reconcile waiting check-ins without resurrecting locally dismissed/billed ones
            const safeChecks = delta.check_ins.filter((ci) => !pendingIds.has(String(ci.id)));
            for (const ci of safeChecks) {
              const local = await db.check_ins.get(String(ci.id));
              if (!local || local.status === "waiting") {
                await db.check_ins.put(ci as never);
                pulled += 1;
              }
            }
          }
          if (delta.referrals?.length) {
            await db.referrals.bulkPut(delta.referrals as never[]);
            pulled += delta.referrals.length;
          }
          if (delta.rewards?.length) {
            const safeRew = delta.rewards.filter((r) => !pendingIds.has(String(r.id)));
            if (safeRew.length) {
              await db.rewards.bulkPut(safeRew as never[]);
              pulled += safeRew.length;
            }
          }
          if (delta.serverTime) {
            await db.sync_meta.put({ key: "pull_cursor", value: delta.serverTime });
            await db.sync_meta.put({ key: "last_synced_at", value: delta.serverTime });
          }
        }
      );
    }

    return { pushed, pulled, authRequired: false, error: null };
  } catch (err) {
    return { pushed, pulled, authRequired: false, error: err instanceof Error ? err.message : "Network error" };
  }
}

export async function exportLocalBackupJson(): Promise<string> {
  const db = getPosLocalDb();
  const payload = {
    exported_at: new Date().toISOString(),
    schema_version: 2,
    shop_settings: await db.shop_settings.toArray(),
    fy_bill_counters: await db.fy_bill_counters.toArray(),
    categories: await db.categories.toArray(),
    menu_items: await db.menu_items.toArray(),
    item_sizes: await db.item_sizes.toArray(),
    addons: await db.addons.toArray(),
    menu_item_addons: await db.menu_item_addons.toArray(),
    stock_items: await db.stock_items.toArray(),
    recipes: await db.recipes.toArray(),
    suppliers: await db.suppliers.toArray(),
    purchases: await db.purchases.toArray(),
    stock_movements: await db.stock_movements.toArray(),
    offer_rules: await db.offer_rules.toArray(),
    coupon_batches: await db.coupon_batches.toArray(),
    coupons: await db.coupons.toArray(),
    customers: await db.customers.toArray(),
    customer_cards: await db.customer_cards.toArray(),
    check_ins: await db.check_ins.toArray(),
    referrals: await db.referrals.toArray(),
    rewards: await db.rewards.toArray(),
    sticker_events: await db.sticker_events.toArray(),
    bills: await db.bills.toArray(),
    bill_lines: await db.bill_lines.toArray(),
    bill_line_addons: await db.bill_line_addons.toArray(),
    payments: await db.payments.toArray(),
    expenses: await db.expenses.toArray(),
    day_closings: await db.day_closings.toArray(),
    message_templates: await db.message_templates.toArray(),
    message_log: await db.message_log.toArray(),
    audit_log: await db.audit_log.toArray(),
  };
  return JSON.stringify(payload, null, 2);
}
