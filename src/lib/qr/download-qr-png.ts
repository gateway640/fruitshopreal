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
  showStampPreview?: boolean;
  boardSize?: number;
  steps?: readonly string[];
}

/**
 * Renders a crisp, print-ready Mini-A4 portrait sticker PNG (744 x 1052 px, exact 210:297 A4 ratio)
 * preserving vibrant gradients, shop logo, 10th-stamp reward visual, colorful QR, and clear steps.
 */
async function renderQrCardCanvas(opts: QrStickerDownloadOptions): Promise<HTMLCanvasElement | null> {
  const svgEl = document.getElementById(opts.svgId) as unknown as SVGSVGElement | null;
  if (!svgEl) return null;

  const qrImg = await svgElementToImage(svgEl);
  if (!qrImg) return null;

  const logoSrc = opts.logoUrl && opts.logoUrl.startsWith("/") ? opts.logoUrl : "/logo.png";
  const logoImg = (await loadImageSafe(logoSrc)) ?? (await loadImageSafe("/logo.png"));

  const palette = QR_THEME_COLORS[opts.theme];
  // Exact A4 portrait aspect ratio (210 : 297)
  const W = 744;
  const H = 1052;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Soft tinted outer background
  ctx.fillStyle =
    opts.theme === "gift" ? "#FFF5F7" : opts.theme === "referral" ? "#FAF5FF" : "#F0FBF6";
  ctx.fillRect(0, 0, W, H);

  // Main rounded A4 poster card
  const cx = 34;
  const cy = 34;
  const cw = W - 68;
  const ch = H - 68;
  ctx.save();
  drawRoundRect(ctx, cx, cy, cw, ch, 38);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.clip();

  // Colorful gradient header
  const headerH = 250;
  const grad = ctx.createLinearGradient(cx, cy, cx + cw, cy + headerH);
  grad.addColorStop(0, palette.frameGradientFrom);
  grad.addColorStop(0.55, palette.frameGradientMid);
  grad.addColorStop(1, palette.frameGradientTo);
  ctx.fillStyle = grad;
  ctx.fillRect(cx, cy, cw, headerH);

  // Subtle decorative bubbles in header
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.beginPath();
  ctx.arc(cx + 76, cy + 64, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx + cw - 62, cy + 196, 82, 0, Math.PI * 2);
  ctx.fill();

  // Logo inside crisp cream tile
  const logoBox = 98;
  const lx = (W - logoBox) / 2;
  const ly = cy + 32;
  drawRoundRect(ctx, lx, ly, logoBox, logoBox, 24);
  ctx.fillStyle = "#FFF8EC";
  ctx.fill();
  if (logoImg) {
    ctx.drawImage(logoImg, lx + 8, ly + 8, logoBox - 16, logoBox - 16);
  }

  // Shop name & tagline
  ctx.textAlign = "center";
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "900 40px Inter, system-ui, -apple-system, sans-serif";
  ctx.fillText(fitText(ctx, opts.shopName.toUpperCase(), cw - 60, 40, 900), W / 2, ly + logoBox + 52);

  if (opts.tagline) {
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.font = "600 22px Inter, system-ui, -apple-system, sans-serif";
    ctx.fillText(fitText(ctx, opts.tagline, cw - 72, 22, 600), W / 2, ly + logoBox + 86);
  }

  // Reward pill badge
  let cursorY = cy + headerH + 34;
  ctx.font = "900 24px Inter, system-ui, -apple-system, sans-serif";
  const badgeLabel = fitText(ctx, opts.badgeText, cw - 92, 24, 900);
  const bw = Math.min(cw - 64, ctx.measureText(badgeLabel).width + 54);
  const bh = 50;
  drawRoundRect(ctx, (W - bw) / 2, cursorY, bw, bh, 25);
  ctx.fillStyle =
    opts.theme === "gift" ? "#FEF3C7" : opts.theme === "referral" ? "#F3E8FF" : "#DCFCE7";
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle =
    opts.theme === "gift" ? "#F59E0B" : opts.theme === "referral" ? "#9333EA" : "#10B981";
  ctx.stroke();

  ctx.fillStyle =
    opts.theme === "gift" ? "#92400E" : opts.theme === "referral" ? "#5B21B6" : "#065F46";
  ctx.textBaseline = "middle";
  ctx.fillText(badgeLabel, W / 2, cursorY + bh / 2 + 1);
  ctx.textBaseline = "alphabetic";
  cursorY += bh + 22;

  if (opts.subtitle) {
    ctx.fillStyle = "#1A1D23";
    ctx.font = "800 26px Inter, system-ui, -apple-system, sans-serif";
    ctx.fillText(fitText(ctx, opts.subtitle, cw - 72, 26, 800), W / 2, cursorY + 12);
    cursorY += 42;
  }

  // Mini 10-stamp tracker highlighting the actual 10th stamp = FREE JUICE
  if (opts.showStampPreview) {
    const total = Math.max(2, Math.min(12, opts.boardSize ?? 10));
    const stripW = cw - 76;
    const stripX = cx + 38;
    const stripY = cursorY + 2;
    drawRoundRect(ctx, stripX, stripY, stripW, 82, 20);
    ctx.fillStyle = "#FFF8EC";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#FCD34D";
    ctx.stroke();

    const gap = 8;
    const cellR = 20;
    const totalRowW = total * (cellR * 2) + (total - 1) * gap;
    let sx = (W - totalRowW) / 2 + cellR;
    const sy = stripY + 34;
    for (let i = 1; i <= total; i++) {
      const isLast = i === total;
      ctx.beginPath();
      ctx.arc(sx, sy, isLast ? cellR + 4 : cellR, 0, Math.PI * 2);
      if (isLast) {
        ctx.fillStyle = "#FF4D6D";
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = "#FFB300";
        ctx.stroke();
        ctx.fillStyle = "#FFFFFF";
        ctx.font = "900 15px Inter, system-ui, sans-serif";
      } else {
        ctx.fillStyle = "#FFFFFF";
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#10B981";
        ctx.stroke();
        ctx.fillStyle = "#065F46";
        ctx.font = "800 14px Inter, system-ui, sans-serif";
      }
      ctx.textBaseline = "middle";
      ctx.fillText(String(i), sx, sy + 1);
      sx += cellR * 2 + gap;
    }
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#B41F4A";
    ctx.font = "900 13px Inter, system-ui, sans-serif";
    ctx.fillText(
      `STAMP #${total} = 1 FREE JUICE REWARD!`,
      W / 2,
      stripY + 71
    );
    cursorY = stripY + 102;
  }

  // Compact colorful QR box with clean dashed border
  const qrFrameSize = opts.showStampPreview ? 326 : 364;
  const qrX = (W - qrFrameSize) / 2;
  const qrY = cursorY + (opts.showStampPreview ? 10 : 28);
  drawRoundRect(ctx, qrX, qrY, qrFrameSize, qrFrameSize, 28);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.save();
  ctx.setLineDash([11, 8]);
  ctx.lineWidth = 4;
  ctx.strokeStyle = palette.frameGradientTo;
  ctx.stroke();
  ctx.restore();

  const innerPad = 20;
  const drawSize = qrFrameSize - innerPad * 2;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qrImg, qrX + innerPad, qrY + innerPad, drawSize, drawSize);
  ctx.imageSmoothingEnabled = true;

  // Center crisp logo cleanly over QR excavated zone
  if (palette.showLogo && logoImg) {
    const centerBox = Math.round(drawSize * 0.22);
    const centerX = (W - centerBox) / 2;
    const centerY = qrY + innerPad + (drawSize - centerBox) / 2;
    drawRoundRect(ctx, centerX - 6, centerY - 6, centerBox + 12, centerBox + 12, 16);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();
    ctx.drawImage(logoImg, centerX, centerY, centerBox, centerBox);
  }

  // Footer CTA pill
  const footerY = qrY + qrFrameSize + 44;
  drawRoundRect(ctx, cx + 62, footerY - 24, cw - 124, 48, 24);
  ctx.fillStyle = opts.theme === "gift" ? "#1F2937" : palette.fg;
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.textBaseline = "middle";
  ctx.font = "900 19px Inter, system-ui, -apple-system, sans-serif";
  ctx.fillText(fitText(ctx, opts.footerTitle.toUpperCase(), cw - 154, 19, 900), W / 2, footerY);
  ctx.textBaseline = "alphabetic";

  if (opts.steps && opts.steps.length > 0) {
    const boxY = footerY + 42;
    const boxH = 82;
    drawRoundRect(ctx, cx + 44, boxY, cw - 88, boxH, 20);
    ctx.fillStyle = "#ECFDF5";
    ctx.fill();
    const stepColors = ["#059669", "#F59E0B", "#FF4D6D"];
    const colW = (cw - 88) / opts.steps.length;
    opts.steps.forEach((step, idx) => {
      const mx = cx + 44 + colW * idx + colW / 2;
      ctx.beginPath();
      ctx.arc(mx, boxY + 28, 17, 0, Math.PI * 2);
      ctx.fillStyle = stepColors[idx % stepColors.length]!;
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "900 16px Inter, system-ui, sans-serif";
      ctx.textBaseline = "middle";
      ctx.fillText(String(idx + 1), mx, boxY + 29);
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = "#1A1D23";
      ctx.font = "800 17px Inter, system-ui, sans-serif";
      ctx.fillText(step, mx, boxY + 67);
    });
  } else {
    if (opts.footerSubtitle) {
      ctx.fillStyle = "#475467";
      ctx.font = "700 21px Inter, system-ui, -apple-system, sans-serif";
      ctx.fillText(fitText(ctx, opts.footerSubtitle, cw - 72, 21, 700), W / 2, footerY + 56);
    }
    if (opts.codeText) {
      ctx.fillStyle = "#667085";
      ctx.font = "600 16px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText(
        fitText(ctx, opts.codeText, cw - 80, 16, 600),
        W / 2,
        opts.footerSubtitle ? footerY + 96 : footerY + 56
      );
    }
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
 * Exports a print-ready A4 2x2 table sticker sheet (1240 x 1754 px, true A4 ratio)
 * with 4 compact mini-A4 cards and dashed cut guides.
 */
export async function downloadQrSheet4Png(opts: QrStickerDownloadOptions): Promise<boolean> {
  const single = await renderQrCardCanvas(opts);
  if (!single) return false;

  const sheetW = 1240;
  const sheetH = 1754;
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

  const pad = 28;
  const cellW = sheetW / 2 - pad * 1.4;
  const cellH = sheetH / 2 - pad * 1.4;
  const positions: ReadonlyArray<readonly [number, number]> = [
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
 * Exports a crisp compact wallet-sized (680x390) colorful loyalty card PNG.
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
