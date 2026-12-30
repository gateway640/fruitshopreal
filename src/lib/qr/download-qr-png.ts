"use client";

import { QR_THEME_COLORS, type QrTheme } from "@/components/shared/ColorfulQr";

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function svgElementToImage(svgEl: SVGSVGElement): Promise<HTMLImageElement | null> {
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  // Strip any nested <image> element inside the SVG before serializing so the canvas never taints;
  // we composite the centered crisp logo directly on the canvas afterwards.
  clone.querySelectorAll("image").forEach((node) => node.remove());
  if (!clone.getAttribute("xmlns")) {
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  }
  const xml = new XMLSerializer().serializeToString(clone);
  const blob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const img = await loadImageSafe(url);
  URL.revokeObjectURL(url);
  return img;
}

function triggerDownload(canvas: HTMLCanvasElement, filename: string) {
  const safeName = filename.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-");
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = safeName.endsWith(".png") ? safeName : `${safeName}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, "image/png");
}

function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  fontSize: number,
  weight = 800,
  family = "Inter, system-ui, -apple-system, sans-serif"
): string {
  ctx.font = `${weight} ${fontSize}px ${family}`;
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 3 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

export interface QrStickerDownloadOptions {
  svgId: string;
  filename: string;
  theme: QrTheme;
  shopName: string;
  tagline?: string | null;
  logoUrl?: string | null;
  badgeText: string;
  subtitle?: string | null;
  footerTitle: string;
  footerSubtitle?: string | null;
  codeText?: string | null;
}

async function renderQrCardCanvas(opts: QrStickerDownloadOptions): Promise<HTMLCanvasElement | null> {
  const svgEl = document.getElementById(opts.svgId) as unknown as SVGSVGElement | null;
  if (!svgEl) return null;

  const qrImg = await svgElementToImage(svgEl);
  if (!qrImg) return null;

  const logoSrc = opts.logoUrl && opts.logoUrl.startsWith("/") ? opts.logoUrl : "/logo.png";
  const logoImg = (await loadImageSafe(logoSrc)) ?? (await loadImageSafe("/logo.png"));

  const palette = QR_THEME_COLORS[opts.theme];
  const W = 680;
  const H = 840;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Soft tinted outer background
  ctx.fillStyle = opts.theme === "gift" ? "#FFF7F5" : opts.theme === "referral" ? "#FAF5FF" : "#F3FBF7";
  ctx.fillRect(0, 0, W, H);

  // Main rounded white sticker card
  const cx = 36;
  const cy = 32;
  const cw = W - 72;
  const ch = H - 64;
  ctx.save();
  drawRoundRect(ctx, cx, cy, cw, ch, 38);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.clip();

  // Colorful gradient header
  const headerH = 224;
  const grad = ctx.createLinearGradient(cx, cy, cx + cw, cy + headerH);
  grad.addColorStop(0, palette.frameGradientFrom);
  grad.addColorStop(0.55, palette.frameGradientMid);
  grad.addColorStop(1, palette.frameGradientTo);
  ctx.fillStyle = grad;
  ctx.fillRect(cx, cy, cw, headerH);

  // Decorative subtle fruit-bubble circles in header
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.beginPath();
  ctx.arc(cx + 68, cy + 56, 56, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx + cw - 54, cy + 178, 72, 0, Math.PI * 2);
  ctx.fill();

  // Logo inside crisp cream tile
  const logoBox = 86;
  const lx = (W - logoBox) / 2;
  const ly = cy + 28;
  drawRoundRect(ctx, lx, ly, logoBox, logoBox, 22);
  ctx.fillStyle = "#FFF8EC";
  ctx.fill();
  if (logoImg) {
    ctx.drawImage(logoImg, lx + 8, ly + 8, logoBox - 16, logoBox - 16);
  }

  // Shop name & tagline
  ctx.textAlign = "center";
  ctx.fillStyle = "#FFFFFF";
  const shopText = fitText(ctx, opts.shopName.toUpperCase(), cw - 60, 34, 900);
  ctx.font = "900 34px Inter, system-ui, -apple-system, sans-serif";
  ctx.fillText(shopText, W / 2, ly + logoBox + 46);

  if (opts.tagline) {
    ctx.fillStyle = "rgba(255,255,255,0.94)";
    ctx.font = "600 20px Inter, system-ui, -apple-system, sans-serif";
    ctx.fillText(fitText(ctx, opts.tagline, cw - 72, 20, 600), W / 2, ly + logoBox + 78);
  }

  // Colorful reward pill badge
  const badgeY = cy + headerH + 34;
  ctx.font = "900 22px Inter, system-ui, -apple-system, sans-serif";
  const badgeLabel = fitText(ctx, opts.badgeText, cw - 96, 22, 900);
  const bw = Math.min(cw - 72, ctx.measureText(badgeLabel).width + 52);
  const bh = 46;
  drawRoundRect(ctx, (W - bw) / 2, badgeY, bw, bh, 23);
  ctx.fillStyle =
    opts.theme === "gift" ? "#FEF3C7" : opts.theme === "referral" ? "#F3E8FF" : "#DCFCE7";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle =
    opts.theme === "gift" ? "#F59E0B" : opts.theme === "referral" ? "#9333EA" : "#10B981";
  ctx.stroke();

  ctx.fillStyle =
    opts.theme === "gift" ? "#92400E" : opts.theme === "referral" ? "#5B21B6" : "#065F46";
  ctx.textBaseline = "middle";
  ctx.fillText(badgeLabel, W / 2, badgeY + bh / 2 + 1);
  ctx.textBaseline = "alphabetic";

  let cursorY = badgeY + bh + 28;
  if (opts.subtitle) {
    ctx.fillStyle = "#1A1D23";
    ctx.font = "800 23px Inter, system-ui, -apple-system, sans-serif";
    ctx.fillText(fitText(ctx, opts.subtitle, cw - 72, 23, 800), W / 2, cursorY + 8);
    cursorY += 38;
  }

  // Compact colorful QR box with clean dashed border
  const qrFrameSize = opts.subtitle ? 290 : 322;
  const qrX = (W - qrFrameSize) / 2;
  const qrY = cursorY + 4;
  drawRoundRect(ctx, qrX, qrY, qrFrameSize, qrFrameSize, 26);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.save();
  ctx.setLineDash([10, 8]);
  ctx.lineWidth = 4;
  ctx.strokeStyle = palette.frameGradientTo;
  ctx.stroke();
  ctx.restore();

  const innerPad = 18;
  const drawSize = qrFrameSize - innerPad * 2;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qrImg, qrX + innerPad, qrY + innerPad, drawSize, drawSize);
  ctx.imageSmoothingEnabled = true;

  // Center crisp logo cleanly over QR excavated zone
  if (palette.showLogo && logoImg) {
    const centerBox = Math.round(drawSize * 0.23);
    const centerX = (W - centerBox) / 2;
    const centerY = qrY + innerPad + (drawSize - centerBox) / 2;
    drawRoundRect(ctx, centerX - 6, centerY - 6, centerBox + 12, centerBox + 12, 16);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();
    ctx.drawImage(logoImg, centerX, centerY, centerBox, centerBox);
  }

  // Footer title & subtitle
  const footerY = qrY + qrFrameSize + 44;
  drawRoundRect(ctx, cx + 64, footerY - 26, cw - 128, 42, 21);
  ctx.fillStyle = opts.theme === "gift" ? "#1F2937" : palette.fg;
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.textBaseline = "middle";
  ctx.font = "900 18px Inter, system-ui, -apple-system, sans-serif";
  ctx.fillText(fitText(ctx, opts.footerTitle.toUpperCase(), cw - 156, 18, 900), W / 2, footerY - 4);
  ctx.textBaseline = "alphabetic";

  if (opts.footerSubtitle) {
    ctx.fillStyle = "#475467";
    ctx.font = "700 19px Inter, system-ui, -apple-system, sans-serif";
    ctx.fillText(fitText(ctx, opts.footerSubtitle, cw - 72, 19, 700), W / 2, footerY + 46);
  }

  if (opts.codeText) {
    ctx.fillStyle = "#667085";
    ctx.font = "600 15px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText(fitText(ctx, opts.codeText, cw - 80, 15, 600), W / 2, cy + ch - 26);
  }

  ctx.restore();

  // Crisp outer card stroke
  drawRoundRect(ctx, cx, cy, cw, ch, 38);
  ctx.lineWidth = 6;
  ctx.strokeStyle = palette.frameGradientFrom;
  ctx.stroke();

  return canvas;
}

export async function downloadQrStickerPng(opts: QrStickerDownloadOptions): Promise<boolean> {
  const canvas = await renderQrCardCanvas(opts);
  if (!canvas) return false;
  triggerDownload(canvas, opts.filename);
  return true;
}

/**
 * Exports a print-ready 2x2 colorful table sticker sheet (4 compact cards with cut guides).
 */
export async function downloadQrSheet4Png(opts: QrStickerDownloadOptions): Promise<boolean> {
  const single = await renderQrCardCanvas(opts);
  if (!single) return false;

  const sheetW = 1240;
  const sheetH = 1520;
  const canvas = document.createElement("canvas");
  canvas.width = sheetW;
  canvas.height = sheetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, sheetW, sheetH);

  // Subtle dashed cut guides
  ctx.save();
  ctx.setLineDash([12, 10]);
  ctx.strokeStyle = "#CBD5E1";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(sheetW / 2, 24);
  ctx.lineTo(sheetW / 2, sheetH - 24);
  ctx.moveTo(24, sheetH / 2);
  ctx.lineTo(sheetW - 24, sheetH / 2);
  ctx.stroke();
  ctx.restore();

  const pad = 34;
  const cellW = sheetW / 2 - pad * 1.4;
  const cellH = sheetH / 2 - pad * 1.4;
  const positions = [
    [pad, pad],
    [sheetW / 2 + pad * 0.4, pad],
    [pad, sheetH / 2 + pad * 0.4],
    [sheetW / 2 + pad * 0.4, sheetH / 2 + pad * 0.4],
  ];
  for (const [x, y] of positions) {
    ctx.drawImage(single, x, y, cellW, cellH);
  }

  triggerDownload(canvas, opts.filename);
  return true;
}

/**
 * Exports a crisp compact wallet-sized (640x380) colorful loyalty card PNG.
 */
export async function downloadLoyaltyCardPng(opts: {
  svgId: string;
  filename: string;
  shopName: string;
  customerName: string;
  logoUrl?: string | null;
}): Promise<boolean> {
  const svgEl = document.getElementById(opts.svgId) as unknown as SVGSVGElement | null;
  if (!svgEl) return false;
  const qrImg = await svgElementToImage(svgEl);
  if (!qrImg) return false;
  const logoSrc = opts.logoUrl && opts.logoUrl.startsWith("/") ? opts.logoUrl : "/logo.png";
  const logoImg = (await loadImageSafe(logoSrc)) ?? (await loadImageSafe("/logo.png"));

  const W = 680;
  const H = 390;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;

  ctx.fillStyle = "#F0FDF4";
  ctx.fillRect(0, 0, W, H);

  drawRoundRect(ctx, 20, 20, W - 40, H - 40, 28);
  const grad = ctx.createLinearGradient(20, 20, W - 20, H - 20);
  grad.addColorStop(0, "#059669");
  grad.addColorStop(0.65, "#0D9488");
  grad.addColorStop(1, "#65A30D");
  ctx.fillStyle = grad;
  ctx.fill();

  // Logo + Shop Name
  if (logoImg) {
    drawRoundRect(ctx, 48, 48, 66, 66, 16);
    ctx.fillStyle = "#FFF8EC";
    ctx.fill();
    ctx.drawImage(logoImg, 54, 54, 54, 54);
  }
  ctx.fillStyle = "#FFFFFF";
  ctx.textAlign = "left";
  ctx.font = "900 28px Inter, system-ui, sans-serif";
  ctx.fillText(fitText(ctx, opts.shopName.toUpperCase(), 320, 28, 900), 128, 80);
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.font = "700 16px Inter, system-ui, sans-serif";
  ctx.fillText("LOYALTY REWARDS CARD", 128, 106);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "900 30px Inter, system-ui, sans-serif";
  ctx.fillText(fitText(ctx, opts.customerName, 360, 30, 900), 48, 224);
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.font = "600 18px Inter, system-ui, sans-serif";
  ctx.fillText("Show this card at every visit", 48, 260);
  ctx.fillText("to collect fruit stickers!", 48, 286);

  // Compact colorful QR on right
  const qSize = 216;
  const qx = W - qSize - 48;
  const qy = (H - qSize) / 2;
  drawRoundRect(ctx, qx, qy, qSize, qSize, 20);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qrImg, qx + 12, qy + 12, qSize - 24, qSize - 24);
  ctx.imageSmoothingEnabled = true;

  if (logoImg) {
    const cBox = 44;
    const lx = qx + (qSize - cBox) / 2;
    const ly = qy + (qSize - cBox) / 2;
    drawRoundRect(ctx, lx - 4, ly - 4, cBox + 8, cBox + 8, 10);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();
    ctx.drawImage(logoImg, lx, ly, cBox, cBox);
  }

  triggerDownload(canvas, opts.filename);
  return true;
}
