"use client";

import { QRCodeSVG } from "qrcode.react";

export type QrTheme = "shop" | "gift" | "referral" | "card" | "upi";

export const QR_THEME_COLORS: Record<
  QrTheme,
  {
    fg: string;
    bg: string;
    borderClass: string;
    frameGradientFrom: string;
    frameGradientMid: string;
    frameGradientTo: string;
    showLogo: boolean;
  }
> = {
  shop: {
    fg: "#0F6B43",
    bg: "#FFFFFF",
    borderClass: "border-emerald-400",
    frameGradientFrom: "#059669",
    frameGradientMid: "#0D9488",
    frameGradientTo: "#65A30D",
    showLogo: true,
  },
  gift: {
    fg: "#C01849",
    bg: "#FFFFFF",
    borderClass: "border-rose-400",
    frameGradientFrom: "#F59E0B",
    frameGradientMid: "#F97316",
    frameGradientTo: "#FF4D6D",
    showLogo: true,
  },
  referral: {
    fg: "#5B2A86",
    bg: "#FFFFFF",
    borderClass: "border-purple-400",
    frameGradientFrom: "#5B2A86",
    frameGradientMid: "#9333EA",
    frameGradientTo: "#FF4D6D",
    showLogo: true,
  },
  card: {
    fg: "#0F5E3C",
    bg: "#FFFFFF",
    borderClass: "border-emerald-400",
    frameGradientFrom: "#1E8E5A",
    frameGradientMid: "#0D9488",
    frameGradientTo: "#FFB300",
    showLogo: true,
  },
  upi: {
    fg: "#1A1D23",
    bg: "#FFFFFF",
    borderClass: "border-pos-border",
    frameGradientFrom: "#1A1D23",
    frameGradientMid: "#1A1D23",
    frameGradientTo: "#1A1D23",
    showLogo: false,
  },
};

interface ColorfulQrProps {
  value: string;
  theme?: QrTheme;
  size?: number;
  logoSrc?: string | null;
  svgId?: string;
  className?: string;
  withFrame?: boolean;
}

/**
 * Compact, high-contrast colorful QR code using Level H error correction so
 * scanners read it reliably even with the centered Fresh Juice Point emblem.
 */
export function ColorfulQr({
  value,
  theme = "shop",
  size = 128,
  logoSrc,
  svgId,
  className = "",
  withFrame = true,
}: ColorfulQrProps) {
  const palette = QR_THEME_COLORS[theme];
  const logoSize = Math.max(20, Math.round(size * 0.22));
  const resolvedLogo = logoSrc && logoSrc.trim() ? logoSrc.trim() : "/logo.png";

  const qr = (
    <QRCodeSVG
      id={svgId}
      value={value}
      size={size}
      level={palette.showLogo ? "H" : "M"}
      fgColor={palette.fg}
      bgColor={palette.bg}
      marginSize={2}
      style={{ display: "block", width: size, height: size }}
      imageSettings={
        palette.showLogo
          ? {
              src: resolvedLogo,
              height: logoSize,
              width: logoSize,
              excavate: true,
            }
          : undefined
      }
    />
  );

  if (!withFrame) return qr;

  return (
    <div
      className={`inline-flex items-center justify-center rounded-[16px] border-2 border-dashed bg-white p-2 shadow-sm ${palette.borderClass} ${className}`}
      style={{ backgroundColor: "#FFFFFF" }}
    >
      {qr}
    </div>
  );
}
