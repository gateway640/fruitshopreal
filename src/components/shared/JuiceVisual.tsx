"use client";

import {
  MangoIcon,
  OrangeIcon,
  PineappleIcon,
  StrawberryIcon,
  WatermelonIcon,
} from "@/components/customer/FruitIllustrations";

interface JuiceVisualProps {
  name: string;
  photoUrl?: string | null;
  className?: string;
  iconSize?: string;
}

function getTheme(name: string) {
  const n = name.toLowerCase();
  if (n.includes("mango")) {
    return { bg: "from-amber-100 to-orange-200", ring: "border-amber-300", kind: "mango" as const };
  }
  if (n.includes("watermelon") || n.includes("melon")) {
    return { bg: "from-rose-100 to-pink-200", ring: "border-rose-300", kind: "watermelon" as const };
  }
  if (n.includes("orange") || n.includes("mosambi") || n.includes("sweet lime") || n.includes("citrus")) {
    return { bg: "from-orange-100 to-amber-200", ring: "border-orange-300", kind: "orange" as const };
  }
  if (n.includes("pineapple")) {
    return { bg: "from-yellow-100 to-amber-200", ring: "border-yellow-300", kind: "pineapple" as const };
  }
  if (n.includes("strawberry") || n.includes("berry") || n.includes("pomegranate") || n.includes("apple")) {
    return { bg: "from-pink-100 to-rose-200", ring: "border-pink-300", kind: "strawberry" as const };
  }
  if (n.includes("banana") || n.includes("shake") || n.includes("milk")) {
    return { bg: "from-yellow-50 to-amber-100", ring: "border-yellow-300", kind: "shake" as const };
  }
  if (n.includes("mint") || n.includes("lime") || n.includes("lemon") || n.includes("cooler") || n.includes("kiwi")) {
    return { bg: "from-lime-100 to-emerald-200", ring: "border-lime-300", kind: "cooler" as const };
  }
  if (n.includes("bowl") || n.includes("salad") || n.includes("mix")) {
    return { bg: "from-fuchsia-100 to-orange-100", ring: "border-fuchsia-300", kind: "bowl" as const };
  }
  return { bg: "from-emerald-100 to-teal-200", ring: "border-emerald-300", kind: "glass" as const };
}

export function JuiceVisual({ name, photoUrl, className = "", iconSize = "h-12 w-12" }: JuiceVisualProps) {
  const theme = getTheme(name);

  if (photoUrl) {
    return (
      <div className={`relative overflow-hidden bg-pos-bg ${className}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photoUrl} alt={name} className="h-full w-full object-cover" />
      </div>
    );
  }

  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden bg-gradient-to-br ${theme.bg} ${className}`}
    >
      {theme.kind === "mango" && <MangoIcon className={iconSize} />}
      {theme.kind === "watermelon" && <WatermelonIcon className={iconSize} />}
      {theme.kind === "orange" && <OrangeIcon className={iconSize} />}
      {theme.kind === "pineapple" && <PineappleIcon className={iconSize} />}
      {theme.kind === "strawberry" && <StrawberryIcon className={iconSize} />}
      {theme.kind === "shake" && (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={iconSize}>
          <path d="M40 8l-4 14" stroke="#FF4D6D" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M20 22h24l-3 32a4 4 0 0 1-4 3H27a4 4 0 0 1-4-3l-3-32Z" fill="#FFF8EC" stroke="#2B1B3D" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M21.5 32h21l-2 21a2.5 2.5 0 0 1-2.5 2h-12a2.5 2.5 0 0 1-2.5-2l-2-21Z" fill="#FDE047" />
          <path d="M18 22c0-5 6-9 14-9s14 4 14 9H18Z" fill="#FFFFFF" stroke="#2B1B3D" strokeWidth="2.5" strokeLinejoin="round" />
          <circle cx="32" cy="11" r="3" fill="#FF4D6D" stroke="#2B1B3D" strokeWidth="2" />
        </svg>
      )}
      {theme.kind === "cooler" && (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={iconSize}>
          <path d="M38 9l-3 15" stroke="#2B1B3D" strokeWidth="3" strokeLinecap="round" />
          <path d="M20 22h24l-2.5 32a3.5 3.5 0 0 1-3.5 3H26a3.5 3.5 0 0 1-3.5-3L20 22Z" fill="#D1FAE5" stroke="#2B1B3D" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M21.5 30h21l-1.8 23a2 2 0 0 1-2 2H25.3a2 2 0 0 1-2-2L21.5 30Z" fill="#34D399" />
          <circle cx="28" cy="39" r="3" fill="#FFFFFF" opacity="0.7" />
          <circle cx="36" cy="45" r="2.2" fill="#FFFFFF" opacity="0.7" />
          <circle cx="43" cy="22" r="7" fill="#A3E635" stroke="#2B1B3D" strokeWidth="2.2" />
        </svg>
      )}
      {theme.kind === "bowl" && (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={iconSize}>
          <circle cx="23" cy="28" r="8" fill="#FFB300" stroke="#2B1B3D" strokeWidth="2.2" />
          <circle cx="39" cy="26" r="8" fill="#FF4D6D" stroke="#2B1B3D" strokeWidth="2.2" />
          <circle cx="31" cy="22" r="7" fill="#7CC243" stroke="#2B1B3D" strokeWidth="2.2" />
          <path d="M13 31h38c0 12-8.5 21-19 21S13 43 13 31Z" fill="#FFF8EC" stroke="#2B1B3D" strokeWidth="2.5" strokeLinejoin="round" />
        </svg>
      )}
      {theme.kind === "glass" && (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={iconSize}>
          <path d="M39 10l-4 14" stroke="#FF4D6D" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M20 22h24l-2.5 32a3.5 3.5 0 0 1-3.5 3H26a3.5 3.5 0 0 1-3.5-3L20 22Z" fill="#FFF8EC" stroke="#2B1B3D" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M21.5 31h21l-1.8 22a2 2 0 0 1-2 2H25.3a2 2 0 0 1-2-2L21.5 31Z" fill="#FB923C" />
          <circle cx="43" cy="21" r="6.5" fill="#FFB300" stroke="#2B1B3D" strokeWidth="2.2" />
        </svg>
      )}
    </div>
  );
}
