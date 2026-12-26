"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Gift, Home, Share2, UtensilsCrossed } from "lucide-react";

const TABS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/menu", label: "Menu", icon: UtensilsCrossed },
  { href: "/rewards", label: "Rewards", icon: Gift },
  { href: "/refer", label: "Refer", icon: Share2 },
] as const;

export function CustomerBottomNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Customer navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-berry-ink/10 bg-white/95 backdrop-blur"
    >
      <ul className="mx-auto grid max-w-md grid-cols-4 px-2 py-1.5">
        {TABS.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={[
                  "flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-2xl text-xs font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-grape",
                  active
                    ? "bg-cream-soft text-grape font-extrabold"
                    : "text-berry-ink/70 hover:bg-cream-soft/60 hover:text-berry-ink",
                ].join(" ")}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
