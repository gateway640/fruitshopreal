"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Cake, Clock, MessageCircle, Search, Star, Users } from "lucide-react";
import { usePos } from "@/components/admin/PosProvider";
import { buildWhatsAppUrl, interpolateTemplate } from "@/lib/domain/whatsapp";
import { generateUuidV7 } from "@/lib/offline/crypto-local";
import { getIstDateString } from "@/lib/domain/numbering";
import { getPosLocalDb } from "@/lib/offline/db";
import { enqueueEntitySync } from "@/lib/offline/repository";
import type { CustomerRecord, MessageLogRecord, MessageTemplateRecord, ShopSettingsRecord } from "@/lib/types/domain";

const AUDIENCES = [
  { id: "all", label: "All Customers", icon: Users, desc: "Everyone with a phone" },
  { id: "inactive_15", label: "Missed 15 Days", icon: Clock, desc: "Haven't visited lately" },
  { id: "one_short", label: "1 Stamp Left", icon: Star, desc: "Almost free juice!" },
  { id: "birthday", label: "Birthday Month", icon: Cake, desc: "Wish them happy birthday" },
] as const;

export default function AdminMessagesPage() {
  const { ready, dataRevision, bumpRevision, refreshSyncStatus, triggerSync } = usePos();
  const [settings, setSettings] = useState<ShopSettingsRecord | null>(null);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [templates, setTemplates] = useState<MessageTemplateRecord[]>([]);
  const [logs, setLogs] = useState<MessageLogRecord[]>([]);

  const [audience, setAudience] = useState<"all" | "inactive_15" | "one_short" | "birthday">("all");
  const [search, setSearch] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [offerText, setOfferText] = useState("10% off your next juice");
  const [customText, setCustomText] = useState("Hi {{name}}! Come enjoy a fresh juice at {{shop_name}} today!");
  const [optedInOnly, setOptedInOnly] = useState(false);
  const [loadedAtMs, setLoadedAtMs] = useState(0);

  const load = useCallback(async () => {
    const db = getPosLocalDb();
    const [s, c, t, lg] = await Promise.all([
      db.shop_settings.get(1),
      db.customers.toArray(),
      db.message_templates.toArray(),
      db.message_log.toArray(),
    ]);
    setSettings(s ?? null);
    setCustomers(
      c
        .filter((x) => x.status === "active" && Boolean(x.phone?.trim()))
        .sort((a, b) => b.total_visits - a.total_visits)
    );
    setTemplates(t);
    setLogs(lg);
    setLoadedAtMs(Date.now());
    if (!templateId && t[0]) setTemplateId(t[0].id);
  }, [templateId]);

  const todayPrefix = loadedAtMs > 0 ? getIstDateString(new Date(loadedAtMs)) : getIstDateString();
  const openedTodayByCustId = useMemo(() => {
    const set = new Set<string>();
    for (const l of logs) {
      if (l.status === "opened" && getIstDateString(new Date(l.opened_at)) === todayPrefix) {
        set.add(l.customer_id);
      }
    }
    return set;
  }, [logs, todayPrefix]);

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(t);
  }, [ready, dataRevision, load]);

  const targetCustomers = useMemo(() => {
    const boardSize = settings?.sticker_board_size ?? 10;
    const now = loadedAtMs;
    const thisMonth = now > 0 ? new Date(now).getMonth() + 1 : 0;
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (optedInOnly && !c.consent_offers) return false;
      if (q && !c.name.toLowerCase().includes(q) && !(c.phone ?? "").includes(q)) {
        return false;
      }
      if (audience === "inactive_15") {
        return !c.last_visit_at || (now > 0 && now - new Date(c.last_visit_at).getTime() >= 15 * 86400000);
      }
      if (audience === "one_short") {
        return c.current_stickers === 4 || c.current_stickers === boardSize - 1;
      }
      if (audience === "birthday") {
        if (!c.birthday || thisMonth === 0) return false;
        return Number.parseInt(c.birthday.split("-")[1] ?? "0", 10) === thisMonth;
      }
      return true;
    });
  }, [customers, audience, settings, loadedAtMs, search, optedInOnly]);

  const activeTemplate = templates.find((t) => t.id === templateId) ?? templates[0];

  async function logOpened(customer: CustomerRecord, text: string) {
    const log = {
      id: generateUuidV7(),
      customer_id: customer.id,
      template_id: templateId === "custom" ? null : activeTemplate?.id ?? null,
      bill_id: null,
      audience_key: audience,
      message_text: text,
      status: "opened" as const,
      opened_at: new Date().toISOString(),
    };
    await getPosLocalDb().message_log.put(log);
    await enqueueEntitySync("message_log", "insert", log);
    await refreshSyncStatus();
    void triggerSync();
    bumpRevision();
  }

  return (
    <main className="p-4 sm:p-5 space-y-5">
      <div>
        <h1 className="text-xl font-extrabold text-pos-ink">WhatsApp Messages</h1>
        <p className="text-xs text-pos-muted">
          Pick who to message and tap the green button to send on WhatsApp.
        </p>
      </div>

      {/* Visual Audience Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {AUDIENCES.map((a) => {
          const Icon = a.icon;
          const active = audience === a.id;
          return (
            <button
              key={a.id}
              type="button"
              onClick={() => setAudience(a.id)}
              className={[
                "flex flex-col items-start rounded-[14px] border p-3.5 text-left transition shadow-sm",
                active
                  ? "border-pos-primary bg-pos-primary text-white"
                  : "border-pos-border bg-pos-surface text-pos-ink hover:border-pos-primary",
              ].join(" ")}
            >
              <Icon className={`h-5 w-5 ${active ? "text-white" : "text-pos-primary"}`} />
              <span className="mt-2 text-sm font-extrabold">{a.label}</span>
              <span className={`text-[11px] ${active ? "text-white/90" : "text-pos-muted"}`}>
                {a.desc}
              </span>
            </button>
          );
        })}
      </div>

      {/* Message Text & Offer */}
      <div className="grid gap-3 rounded-[14px] border border-pos-border bg-pos-surface p-4 sm:grid-cols-2 shadow-sm">
        <label className="text-xs font-bold text-pos-ink">
          Choose Message
          <select
            value={templateId}
            onChange={(e) => setTemplateId(e.target.value)}
            className="mt-1 h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-xs font-semibold"
          >
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
            <option value="custom">Write Your Own Message</option>
          </select>
        </label>
        {templateId === "custom" ? (
          <label className="text-xs font-bold text-pos-ink">
            Your Message
            <input
              value={customText}
              onChange={(e) => setCustomText(e.target.value)}
              className="mt-1 h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-xs font-medium"
            />
          </label>
        ) : (
          <label className="text-xs font-bold text-pos-ink">
            Special Offer Text
            <input
              value={offerText}
              onChange={(e) => setOfferText(e.target.value)}
              className="mt-1 h-11 w-full rounded-[10px] border border-pos-border bg-pos-bg px-3 text-xs font-medium"
            />
          </label>
        )}
      </div>

      {/* Recipients List */}
      <section className="rounded-[14px] border border-pos-border bg-pos-surface shadow-sm overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-pos-border bg-pos-bg px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-extrabold text-pos-ink">
              Customers ({targetCustomers.length})
            </span>
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
              Opened today: {openedTodayByCustId.size}
            </span>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-pos-muted">
              <input
                type="checkbox"
                checked={optedInOnly}
                onChange={(e) => setOptedInOnly(e.target.checked)}
                className="h-4 w-4"
              />
              Opted-in only
            </label>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-pos-muted" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or phone..."
              className="h-9 w-full rounded-[8px] border border-pos-border bg-white pr-3 pl-9 text-xs"
            />
          </div>
        </div>
        {targetCustomers.length === 0 ? (
          <p className="p-8 text-center text-xs text-pos-muted">
            No customers with a phone number match this group.
          </p>
        ) : (
          <ul className="divide-y divide-pos-border">
            {targetCustomers.map((c) => {
              const boardSize = settings?.sticker_board_size ?? 10;
              const nextMilestone = c.current_stickers < 5 ? 5 : boardSize;
              const bodyToUse = templateId === "custom" ? customText : activeTemplate?.body ?? offerText;
              const text = interpolateTemplate(bodyToUse, {
                name: c.name.split(" ")[0] ?? c.name,
                shop_name: settings?.shop_name ?? "FreshSip Juice Bar",
                offer: offerText,
                stickers_left: Math.max(0, nextMilestone - c.current_stickers),
              });
              const href = buildWhatsAppUrl(c.phone, text);
              return (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-pos-ink">
                        {c.name}{" "}
                        <span className="text-xs font-normal text-pos-muted tabular-nums">({c.phone})</span>
                      </p>
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 tabular-nums">
                        ⭐ {c.current_stickers}/{boardSize}
                      </span>
                      {openedTodayByCustId.has(c.id) && (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          Opened today
                        </span>
                      )}
                      {!c.consent_offers && (
                        <span className="rounded-full bg-pos-bg px-2 py-0.5 text-[10px] font-semibold text-pos-muted">
                          No opt-in
                        </span>
                      )}
                    </div>
                    <p className="mt-1 rounded-[8px] bg-emerald-50 px-2.5 py-1.5 text-xs text-emerald-900 line-clamp-2">
                      {text}
                    </p>
                  </div>
                  {href && (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => logOpened(c, text)}
                      className="inline-flex h-11 shrink-0 items-center gap-2 rounded-[10px] bg-pos-primary px-4 text-xs font-extrabold text-white shadow-sm"
                    >
                      <MessageCircle className="h-4 w-4" />
                      Send WhatsApp
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
