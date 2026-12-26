"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Calculator,
  CupSoda,
  Lock,
  MessageSquare,
  Package,
  QrCode,
  ReceiptIndianRupee,
  Settings,
  Users,
} from "lucide-react";
import { usePos } from "./PosProvider";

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
  const { lockPos, hasPinConfigured } = usePos();

  return (
    <aside
      aria-label="POS sections"
      className="no-print flex w-[88px] shrink-0 flex-col items-center border-r border-pos-border bg-pos-surface py-2.5 pb-16 select-none lg:w-[98px]"
    >
      <div className="flex w-full flex-col items-center gap-1 px-1.5">
        <Link
          href="/"
          title="Customer View"
          className="mb-1.5 flex h-11 w-11 items-center justify-center rounded-[12px] bg-pos-primary text-sm font-extrabold text-white shadow-sm"
        >
          FS
        </Link>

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
