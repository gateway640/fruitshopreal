"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Calculator,
  Cloud,
  CloudOff,
  CupSoda,
  Lock,
  MessageSquare,
  Package,
  QrCode,
  ReceiptIndianRupee,
  RefreshCw,
  Settings,
  Users,
} from "lucide-react";
import { usePos } from "./PosProvider";
import { BrandLogo } from "@/components/shared/BrandLogo";

const NAV_ITEMS = [
  { href: "/admin", label: "Billing", icon: ReceiptIndianRupee },
  { href: "/admin/menu", label: "Juices", icon: CupSoda },
  { href: "/admin/customers", label: "Customers", icon: Users },
  { href: "/admin/offers", label: "QR Stickers", icon: QrCode },
  { href: "/admin/stock", label: "Stock", icon: Package },
  { href: "/admin/messages", label: "Messages", icon: MessageSquare },
  { href: "/admin/reports", label: "Reports", icon: BarChart3 },
  { href: "/admin/closing", label: "Day Close", icon: Calculator },
  { href: "/admin/settings", label: "Settings", icon: Settings },
] as const;

export function NavRail() {
  const pathname = usePathname();
  const { isOnline, authRequired, authState, syncStatus, triggerSync, lockPos, hasPinConfigured } = usePos();
  const waitingCount = syncStatus.pendingCount + syncStatus.failedCount;

  return (
    <aside
      aria-label="POS sections"
      className="no-print flex w-[88px] shrink-0 flex-col items-center border-r border-pos-border bg-pos-surface py-2.5 pb-16 select-none lg:w-[98px]"
    >
      <div className="flex w-full flex-col items-center gap-1 px-1.5">
        <Link
          href="/"
          title="Fresh Juice Point — Customer View"
          className="mb-1 flex flex-col items-center gap-0.5 rounded-[12px] p-0.5 transition hover:scale-[1.03]"
        >
          <BrandLogo alt="Fresh Juice Point" size={46} priority className="drop-shadow-sm" />
        </Link>

        <button
          type="button"
          onClick={() => void triggerSync()}
          title={
            !isOnline
              ? "Offline — billing saved locally"
              : authState === "forbidden"
                ? "Signed in, but missing admin role in Supabase"
                : authRequired
                  ? "Sign in needed to sync"
                  : waitingCount > 0
                    ? `${waitingCount} waiting to sync — tap to retry`
                    : "Online & synced — tap to sync now"
          }
          className={[
            "mb-1.5 flex w-full items-center justify-center gap-1 rounded-full px-1.5 py-1 text-[10px] font-bold transition",
            !isOnline || authRequired || syncStatus.failedCount > 0
              ? "bg-pos-warning-bg text-pos-warning"
              : waitingCount > 0
                ? "bg-amber-100 text-amber-800"
                : "bg-emerald-50 text-emerald-700",
          ].join(" ")}
        >
          {!isOnline ? (
            <CloudOff className="h-3 w-3 shrink-0" />
          ) : waitingCount > 0 ? (
            <RefreshCw className="h-3 w-3 shrink-0" />
          ) : (
            <Cloud className="h-3 w-3 shrink-0" />
          )}
          <span className="truncate">
            {!isOnline
              ? "Offline"
              : authState === "forbidden"
                ? "No role"
                : authRequired
                  ? "Sign in"
                  : waitingCount > 0
                    ? `${waitingCount} sync`
                    : "Online"}
          </span>
        </button>

        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active =
            href === "/admin"
              ? pathname === "/admin" || pathname === "/admin/bills"
              : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={[
                "flex min-h-[50px] w-full flex-col items-center justify-center gap-1 rounded-[12px] px-1 py-1.5 text-center text-[11px] font-semibold leading-tight transition",
                active
                  ? "bg-pos-primary text-white shadow-sm"
                  : "text-pos-muted hover:bg-pos-bg hover:text-pos-ink",
              ].join(" ")}
            >
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="max-w-full truncate">{label}</span>
            </Link>
          );
        })}

        {hasPinConfigured && (
          <button
            type="button"
            onClick={lockPos}
            aria-label="Lock Screen"
            className="mt-2 flex min-h-[42px] w-full items-center justify-center gap-1 rounded-[10px] border border-pos-border bg-pos-bg text-[11px] font-semibold text-pos-muted hover:text-pos-ink"
          >
            <Lock className="h-3.5 w-3.5" />
            Lock
          </button>
        )}
      </div>
    </aside>
  );
}
