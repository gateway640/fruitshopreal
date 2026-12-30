import { getPosLocalDb } from "./db";
import { broadcastSyncPulse } from "./saved-coupons";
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
  const firstFailed =
    failedCount > 0 ? await db.sync_outbox.where("status").equals("failed").first() : null;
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
export function replaySyncEventsIdempotently<
  T extends { idempotency_key: string; client_seq: number },
>(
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
 * Collects every entity ID referenced by pending/failed outbox payloads so a delta pull
 * cannot overwrite unsynced local mutations with stale server rows.
 */
export function collectPendingEntityIds(events: readonly SyncOutboxRecord[]): Set<string> {
  const ids = new Set<string>();
  const addId = (val: unknown) => {
    if (typeof val === "string" && val.length > 0) ids.add(val);
  };
  const addObjId = (obj: unknown) => {
    if (obj && typeof obj === "object" && "id" in obj) {
      addId((obj as { id?: unknown }).id);
    }
  };
  const addArrayIds = (arr: unknown) => {
    if (Array.isArray(arr)) {
      for (const item of arr) addObjId(item);
    }
  };

  for (const ev of events) {
    try {
      const pl = JSON.parse(ev.payload_json) as Record<string, unknown>;
      addId(pl.id);
      addId(pl.bill_id);
      addId(pl.stock_item_id);
      addId(pl.used_reward_id);
      addId(pl.used_coupon_id);
      addId(pl.primary_id);
      addId(pl.duplicate_id);

      addObjId(pl.bill);
      addObjId(pl.cancelled_bill);
      addObjId(pl.updated_customer);
      addObjId(pl.primary_customer);
      addObjId(pl.sticker_event);
      addObjId(pl.reverse_sticker_event);
      addObjId(pl.converted_referral);
      addObjId(pl.revoked_referral);
      addObjId(pl.restored_coupon);
      addObjId(pl.restored_reward);
      addObjId(pl.stock_item);

      if (pl.bill && typeof pl.bill === "object") {
        const b = pl.bill as { customer_id?: unknown; check_in_id?: unknown };
        addId(b.customer_id);
        addId(b.check_in_id);
      }
      if (Array.isArray(pl.resolved_check_in_ids)) {
        for (const id of pl.resolved_check_in_ids) addId(id);
      }
      if (Array.isArray(pl.stock_qty_updates)) {
        for (const u of pl.stock_qty_updates) {
          if (u && typeof u === "object") addId((u as { stock_item_id?: unknown }).stock_item_id);
        }
      }
      addArrayIds(pl.new_rewards);
      addArrayIds(pl.updated_spawned_rewards);
      addArrayIds(pl.coupons);
    } catch {
      // ignore malformed payload
    }
  }
  return ids;
}

/**
 * Shallow-compares record fields (ignoring volatile undefined vs null mismatches only carefully)
 * so polling an unchanged server row does NOT trigger spurious Dexie writes or UI re-renders.
 */
export function hasRecordChanged(
  local: Record<string, unknown> | undefined,
  incoming: Record<string, unknown>
): boolean {
  if (!local) return true;
  for (const key of Object.keys(incoming)) {
    const a = local[key];
    const b = incoming[key];
    if (a === b) continue;
    if ((a === undefined || a === null) && (b === undefined || b === null)) continue;
    if (typeof a === "object" || typeof b === "object") {
      if (JSON.stringify(a) !== JSON.stringify(b)) return true;
      continue;
    }
    return true;
  }
  return false;
}

function isIncomingStale(
  local: Record<string, unknown> | undefined,
  incoming: Record<string, unknown>
): boolean {
  if (!local) return false;
  const localTs = typeof local.updated_at === "string" ? Date.parse(local.updated_at) : NaN;
  const incomingTs = typeof incoming.updated_at === "string" ? Date.parse(incoming.updated_at) : NaN;
  if (Number.isFinite(localTs) && Number.isFinite(incomingTs)) {
    return incomingTs < localTs;
  }
  return false;
}

export type SyncAuthState = "ok" | "unauthenticated" | "forbidden" | "misconfigured";

export interface SyncRunResult {
  pushed: number;
  pulled: number;
  authRequired: boolean;
  authState: SyncAuthState;
  signedInEmail: string | null;
  error: string | null;
}

async function parseAuthFailure(
  res: Response
): Promise<{ authState: SyncAuthState; signedInEmail: string | null; error: string | null }> {
  let body: { error?: string; email?: string | null; code?: string | null } = {};
  try {
    body = (await res.json()) as { error?: string; email?: string | null; code?: string | null };
  } catch {
    body = {};
  }
  if (res.status === 403 || body.code === "FORBIDDEN_NOT_ADMIN") {
    return {
      authState: "forbidden",
      signedInEmail: body.email ?? null,
      error: body.error ?? "Signed in account does not have admin role.",
    };
  }
  if (res.status === 503 || body.code === "CONFIG_MISSING") {
    return {
      authState: "misconfigured",
      signedInEmail: null,
      error: body.error ?? "Supabase env not configured",
    };
  }
  return {
    authState: "unauthenticated",
    signedInEmail: null,
    error: null,
  };
}

let activeSyncPromise: Promise<SyncRunResult> | null = null;

/**
 * Pushes pending outbox events in strict client_seq order and pulls server delta updates.
 * Coalesces concurrent calls with an in-flight mutex and only counts `pulled` when actual
 * field changes occur (prevents 2-second full-table re-render storms!).
 */
export function runPosSyncOnce(): Promise<SyncRunResult> {
  if (activeSyncPromise) return activeSyncPromise;
  activeSyncPromise = executePosSync().finally(() => {
    activeSyncPromise = null;
  });
  return activeSyncPromise;
}

async function executePosSync(): Promise<SyncRunResult> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { pushed: 0, pulled: 0, authRequired: false, authState: "ok", signedInEmail: null, error: null };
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
      // Keep batches small (10 events) so Vercel serverless sync calls stay fast and well under timeouts.
      const batch = pending.slice(0, 10);
      const localCategories = await db.categories.toArray();
      const categoryById = new Map(localCategories.map((c) => [c.id, c]));
      const serializedEvents = batch.map((e) => {
        const parsedPayload = JSON.parse(e.payload_json) as Record<string, unknown>;
        // Attach category_snapshot for menu_item upserts so already-queued items never fail FK checks
        if (
          e.entity_type === "menu_item" &&
          e.operation === "upsert" &&
          typeof parsedPayload.category_id === "string"
        ) {
          const cat = categoryById.get(parsedPayload.category_id);
          if (cat) {
            parsedPayload.category_snapshot = cat;
          }
        }
        return {
          id: e.id,
          device_id: e.device_id,
          client_seq: e.client_seq,
          idempotency_key: e.idempotency_key,
          entity_type: e.entity_type,
          operation: e.operation,
          payload: parsedPayload,
          created_at: e.created_at,
        };
      });
      const res = await fetch("/api/pos/sync/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ events: serializedEvents }),
      });

      if (res.status === 401 || res.status === 403 || res.status === 503) {
        const failure = await parseAuthFailure(res);
        return {
          pushed: 0,
          pulled: 0,
          authRequired: failure.authState === "unauthenticated" || failure.authState === "forbidden",
          authState: failure.authState,
          signedInEmail: failure.signedInEmail,
          error: failure.error,
        };
      }

      if (!res.ok) {
        const msg = await res.text().catch(() => `HTTP ${res.status}`);
        for (const ev of batch) {
          await db.sync_outbox.update(ev.id, { status: "failed", error_message: msg.slice(0, 240) });
        }
      } else {
        const data = (await res.json()) as {
          results?: Array<{
            id: string;
            status: string;
            error?: string;
            reassigned_bill?: {
              id: string;
              financial_year: string;
              business_date: string;
              bill_seq: number;
              bill_number: string;
              token_number: number;
            };
          }>;
        };
        const nowIso = new Date().toISOString();
        for (const item of data.results ?? []) {
          if (item.status === "applied" || item.status === "skipped") {
            if (item.reassigned_bill) {
              const rb = item.reassigned_bill;
              await db.bills.update(rb.id, {
                bill_seq: rb.bill_seq,
                bill_number: rb.bill_number,
                token_number: rb.token_number,
                updated_at: nowIso,
              });
              const localFy = await db.fy_bill_counters.get(rb.financial_year);
              await db.fy_bill_counters.put({
                financial_year: rb.financial_year,
                last_bill_seq: Math.max(localFy?.last_bill_seq ?? 0, rb.bill_seq),
                last_token_date:
                  !localFy?.last_token_date || rb.business_date >= localFy.last_token_date
                    ? rb.business_date
                    : localFy.last_token_date,
                last_token_number:
                  localFy?.last_token_date === rb.business_date
                    ? Math.max(localFy.last_token_number, rb.token_number)
                    : !localFy?.last_token_date || rb.business_date > localFy.last_token_date
                      ? rb.token_number
                      : localFy.last_token_number,
                updated_at: nowIso,
              });
            }
            await db.sync_outbox.update(item.id, {
              status: "synced",
              error_message: null,
              synced_at: nowIso,
            });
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

    if (pullRes.status === 401 || pullRes.status === 403 || pullRes.status === 503) {
      const failure = await parseAuthFailure(pullRes);
      return {
        pushed,
        pulled: 0,
        authRequired: failure.authState === "unauthenticated" || failure.authState === "forbidden",
        authState: failure.authState,
        signedInEmail: failure.signedInEmail,
        error: failure.error,
      };
    }

    if (pullRes.ok) {
      const delta = (await pullRes.json()) as {
        serverTime?: string;
        customers?: Array<Record<string, unknown>>;
        check_ins?: Array<Record<string, unknown>>;
        referrals?: Array<Record<string, unknown>>;
        rewards?: Array<Record<string, unknown>>;
        coupons?: Array<Record<string, unknown>>;
        categories?: Array<Record<string, unknown>>;
        menu_items?: Array<Record<string, unknown>>;
        item_sizes?: Array<Record<string, unknown>>;
        stock_items?: Array<Record<string, unknown>>;
        offer_rules?: Array<Record<string, unknown>>;
        fy_bill_counters?: Array<Record<string, unknown>>;
        shop_settings?: Record<string, unknown> | null;
      };

      const stillPending = await db.sync_outbox
        .where("status")
        .anyOf(["pending", "failed"])
        .toArray();
      const pendingIds = collectPendingEntityIds(stillPending);

      await db.transaction(
        "rw",
        [
          db.customers,
          db.check_ins,
          db.referrals,
          db.rewards,
          db.coupons,
          db.categories,
          db.menu_items,
          db.item_sizes,
          db.stock_items,
          db.offer_rules,
          db.fy_bill_counters,
          db.shop_settings,
          db.sync_meta,
        ],
        async () => {
          const putChanged = async (
            table: {
              get: (key: never) => Promise<unknown>;
              put: (val: never) => Promise<unknown>;
            },
            rows: Array<Record<string, unknown>> | undefined,
            keyField = "id",
            opts?: { respectPending?: boolean; checkUpdatedAt?: boolean }
          ) => {
            if (!rows?.length) return;
            for (const row of rows) {
              const id = String(row[keyField] ?? "");
              if (!id) continue;
              if (opts?.respectPending !== false && pendingIds.has(id)) continue;
              const local = (await table.get(id as never)) as Record<string, unknown> | undefined;
              if (opts?.checkUpdatedAt && isIncomingStale(local, row)) continue;
              if (hasRecordChanged(local, row)) {
                await table.put((local ? { ...local, ...row } : row) as never);
                pulled += 1;
              }
            }
          };

          await putChanged(db.customers, delta.customers, "id", { checkUpdatedAt: true });
          await putChanged(db.referrals, delta.referrals, "id");
          await putChanged(db.rewards, delta.rewards, "id", { checkUpdatedAt: true });
          await putChanged(db.coupons, delta.coupons, "id", { checkUpdatedAt: true });
          await putChanged(db.categories, delta.categories, "id", { checkUpdatedAt: true });
          await putChanged(db.menu_items, delta.menu_items, "id", { checkUpdatedAt: true });
          await putChanged(db.item_sizes, delta.item_sizes, "id");
          await putChanged(db.stock_items, delta.stock_items, "id", { checkUpdatedAt: true });
          await putChanged(db.offer_rules, delta.offer_rules, "id", { checkUpdatedAt: true });

          if (delta.fy_bill_counters?.length) {
            for (const remote of delta.fy_bill_counters) {
              const fy = String(remote.financial_year ?? "");
              if (!fy) continue;
              const local = await db.fy_bill_counters.get(fy);
              const remoteSeq = Number(remote.last_bill_seq ?? 0);
              const remoteDate = typeof remote.last_token_date === "string" ? remote.last_token_date : null;
              const remoteTok = Number(remote.last_token_number ?? 0);
              const shouldUpdate =
                !local ||
                remoteSeq > local.last_bill_seq ||
                (remoteDate && (!local.last_token_date || remoteDate > local.last_token_date)) ||
                (remoteDate && remoteDate === local.last_token_date && remoteTok > local.last_token_number);
              if (shouldUpdate) {
                await db.fy_bill_counters.put({
                  financial_year: fy,
                  last_bill_seq: Math.max(local?.last_bill_seq ?? 0, remoteSeq),
                  last_token_date:
                    remoteDate && (!local?.last_token_date || remoteDate >= local.last_token_date)
                      ? remoteDate
                      : local?.last_token_date ?? null,
                  last_token_number:
                    remoteDate && local?.last_token_date === remoteDate
                      ? Math.max(local.last_token_number, remoteTok)
                      : remoteDate && (!local?.last_token_date || remoteDate > local.last_token_date)
                        ? remoteTok
                        : local?.last_token_number ?? 0,
                  updated_at: String(remote.updated_at ?? new Date().toISOString()),
                });
                pulled += 1;
              }
            }
          }

          if (delta.shop_settings) {
            const localSettings = (await db.shop_settings.get(1)) as unknown as Record<string, unknown> | undefined;
            if (!isIncomingStale(localSettings, delta.shop_settings) && hasRecordChanged(localSettings, delta.shop_settings)) {
              await db.shop_settings.put({
                ...(localSettings ?? {}),
                ...delta.shop_settings,
                id: 1,
              } as never);
              pulled += 1;
            }
          }

          if (delta.check_ins?.length) {
            for (const ci of delta.check_ins) {
              const id = String(ci.id ?? "");
              if (!id || pendingIds.has(id)) continue;
              const local = (await db.check_ins.get(id)) as unknown as Record<string, unknown> | undefined;
              const incomingStatus = String(ci.status ?? "waiting");
              // Never resurrect locally billed/dismissed check-ins with an older waiting snapshot
              if (local && local.status !== "waiting" && incomingStatus === "waiting") continue;
              if (hasRecordChanged(local, ci)) {
                await db.check_ins.put((local ? { ...local, ...ci } : ci) as never);
                pulled += 1;
              }
            }
          }

          if (delta.serverTime) {
            await db.sync_meta.put({ key: "pull_cursor", value: delta.serverTime });
            await db.sync_meta.put({ key: "last_synced_at", value: delta.serverTime });
          }
        }
      );
    }

    if (pushed > 0 || pulled > 0) {
      broadcastSyncPulse("pos_sync_changed");
    }

    return { pushed, pulled, authRequired: false, authState: "ok", signedInEmail: null, error: null };
  } catch (err) {
    return {
      pushed,
      pulled,
      authRequired: false,
      authState: "ok",
      signedInEmail: null,
      error: err instanceof Error ? err.message : "Network error",
    };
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
