import { BRAND_COLORS, HOA_MAI_DATA_URI } from '../constants/brand';
import {
  EmptyBackdropMode,
  OverlayContent,
  OverlayLayout,
} from '../types/studio';
import {
  formatSubtitleParagraphs,
  splitFooterSentences,
  wrapVietnameseLines,
} from './vietnameseWrap';

let cachedHoaMaiImage: HTMLImageElement | null = null;
let hoaMaiLoadPromise: Promise<HTMLImageElement> | null = null;
let fontsLoaded = false;

/**
 * Ensures the 5-petal SVG Hoa Mai vector image is decoded and cached for synchronous canvas draws.
 */
export function preloadHoaMaiImage(): Promise<HTMLImageElement> {
  if (cachedHoaMaiImage && cachedHoaMaiImage.complete && cachedHoaMaiImage.naturalWidth > 0) {
    return Promise.resolve(cachedHoaMaiImage);
  }
  if (hoaMaiLoadPromise) {
    return hoaMaiLoadPromise;
  }
  hoaMaiLoadPromise = new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      cachedHoaMaiImage = img;
      resolve(img);
    };
    img.onerror = (err) => {
      hoaMaiLoadPromise = null;
      reject(err);
    };
    img.src = HOA_MAI_DATA_URI;
  });
  return hoaMaiLoadPromise;
}

export function getCachedHoaMaiImage(): HTMLImageElement | null {
  if (cachedHoaMaiImage && cachedHoaMaiImage.complete && cachedHoaMaiImage.naturalWidth > 0) {
    return cachedHoaMaiImage;
  }
  // Kick off background load if not started yet
  void preloadHoaMaiImage().catch(() => {});
  return null;
}

/**
 * Ensures Vietnamese-ready fonts (Barlow Condensed & Be Vietnam Pro) are ready
 * before rendering preview snapshots or exporting MP4 frames.
 */
export async function ensureOverlayFontsLoaded(): Promise<void> {
  if (fontsLoaded || typeof document === 'undefined' || !('fonts' in document)) {
    return;
  }
  try {
    await Promise.all([
      document.fonts.load('800 80px "Barlow Condensed"'),
      document.fonts.load('700 36px "Be Vietnam Pro"'),
      document.fonts.load('800 38px "Be Vietnam Pro"'),
    ]);
    await document.fonts.ready;
    fontsLoaded = true;
  } catch {
    // Proceed cleanly with loaded/fallback fonts
  }
}

/**
 * Preload all assets required for pixel-accurate overlay rendering and export.
 */
export async function ensureOverlayAssetsReady(): Promise<void> {
  await Promise.all([ensureOverlayFontsLoaded(), preloadHoaMaiImage().catch(() => {})]);
}

/**
 * Draw the pure vector 5-petal Hoa Mai directly using Canvas2D path geometry
 * as a zero-latency fallback if the SVG image is still decoding.
 */
function drawHoaMaiVectorFallback(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number
): void {
  ctx.save();
  ctx.translate(x + size / 2, y + size / 2);
  const scale = size / 64;
  ctx.scale(scale, scale);

  // 5 petals in bright metallic gold (#FFD700) with subtle dark contour
  ctx.fillStyle = BRAND_COLORS.champagne;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.lineWidth = 1.4;
  ctx.lineJoin = 'round';
  for (let i = 0; i < 5; i++) {
    ctx.save();
    ctx.rotate((i * 72 * Math.PI) / 180);
    ctx.beginPath();
    ctx.moveTo(0, -2);
    ctx.bezierCurveTo(-6.5, -9, -8.5, -20.5, 0, -24.5);
    ctx.bezierCurveTo(8.5, -20.5, 6.5, -9, 0, -2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Subtle jade center ring + cream pistil dots (strictly brand palette)
  ctx.beginPath();
  ctx.arc(0, 0, 4.6, 0, Math.PI * 2);
  ctx.fillStyle = BRAND_COLORS.jade;
  ctx.fill();
  ctx.lineWidth = 0.9;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.stroke();

  ctx.fillStyle = BRAND_COLORS.cream;
  ctx.beginPath();
  ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
  ctx.fill();

  for (let i = 0; i < 5; i++) {
    const angle = ((i * 72 - 90) * Math.PI) / 180;
    ctx.beginPath();
    ctx.arc(Math.cos(angle) * 7.8, Math.sin(angle) * 7.8, 1.25, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawHoaMai(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  img: HTMLImageElement | null
): void {
  if (img) {
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.32)';
    ctx.shadowBlur = Math.max(2, size * 0.14);
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = Math.max(1, size * 0.05);
    ctx.drawImage(img, x, y, size, size);
    ctx.restore();
  } else {
    drawHoaMaiVectorFallback(ctx, x, y, size);
  }
}

// Note: line wrapping uses wrapVietnameseLines() from ./vietnameseWrap
// to keep Vietnamese compound words, codes (e.g. SPF 50+), and numbers+units intact.

/**
 * Draws text with crisp black outline + subtle shadow (NO background boxes).
 */
function drawOutlinedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fillColor: string,
  strokeWidth: number,
  shadowBlur: number,
  shadowOffsetY: number
): void {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  if (strokeWidth > 0) {
    ctx.strokeStyle = BRAND_COLORS.outlineBlack;
    ctx.lineWidth = strokeWidth;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.48)';
    ctx.shadowBlur = shadowBlur;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = shadowOffsetY;
    ctx.strokeText(text, x, y);
  }

  // Subtle tight luminous lift so text pops cleanly (+10% perceived brightness)
  ctx.shadowColor = fillColor === BRAND_COLORS.cream ? 'rgba(255, 255, 255, 0.35)' : 'rgba(255, 232, 105, 0.32)';
  ctx.shadowBlur = Math.max(2, strokeWidth * 0.42);
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  ctx.fillStyle = fillColor;
  ctx.fillText(text, x, y);
  // Crisp solid pass on top keeps glyphs razor-sharp
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/**
 * Draws a rounded stadium/pill rectangle path (cross-browser safe).
 */
function roundedPillPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const r = h / 2;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

/**
 * Measures tracked text width cleanly across browsers (some don't honor ctx.letterSpacing).
 */
function measureTrackedText(ctx: CanvasRenderingContext2D, text: string, tracking: number): number {
  if (!text) return 0;
  if (tracking <= 0) return ctx.measureText(text).width;
  const chars = Array.from(text);
  let total = 0;
  for (let i = 0; i < chars.length; i++) {
    total += ctx.measureText(chars[i]).width;
    if (i < chars.length - 1) total += tracking;
  }
  return total;
}

function drawTrackedTextCentered(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  centerY: number,
  tracking: number
): void {
  if (tracking <= 0) {
    ctx.textAlign = 'center';
    ctx.fillText(text, centerX, centerY);
    return;
  }
  const chars = Array.from(text);
  const totalWidth = measureTrackedText(ctx, text, tracking);
  let cursorX = centerX - totalWidth / 2;
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    ctx.fillText(ch, cursorX, centerY);
    cursorX += ctx.measureText(ch).width + tracking;
  }
}

/**
 * Draws the user video UNTOUCHED — zero darkening, zero tint, zero blur, zero scrims.
 */
export function drawRawVideoFrame(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement | HTMLCanvasElement | ImageBitmap,
  sourceWidth: number,
  sourceHeight: number,
  canvasWidth: number,
  canvasHeight: number,
  fitMode: 'cover' | 'contain'
): void {
  if (sourceWidth <= 0 || sourceHeight <= 0) return;

  if (fitMode === 'contain') {
    ctx.fillStyle = '#0E1211';
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    const scale = Math.min(canvasWidth / sourceWidth, canvasHeight / sourceHeight);
    const dw = sourceWidth * scale;
    const dh = sourceHeight * scale;
    const dx = (canvasWidth - dw) / 2;
    const dy = (canvasHeight - dh) / 2;
    ctx.drawImage(video, dx, dy, dw, dh);
  } else {
    const scale = Math.max(canvasWidth / sourceWidth, canvasHeight / sourceHeight);
    const sw = canvasWidth / scale;
    const sh = canvasHeight / scale;
    const sx = (sourceWidth - sw) / 2;
    const sy = (sourceHeight - sh) / 2;
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvasWidth, canvasHeight);
  }
}

/**
 * Applies a uniform adjustable dark overlay on top of the background video
 * so crisp white (#FFFFFF) and bright metallic gold (#FFE869) text stay sharp on bright scenes.
 */
export function drawVideoDarkenOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  opacity: number
): void {
  const clamped = Math.max(0, Math.min(0.85, Number.isFinite(opacity) ? opacity : 0));
  if (clamped <= 0) return;
  ctx.save();
  ctx.fillStyle = `rgba(0, 0, 0, ${clamped})`;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

/**
 * Renders an honest matte inspection backdrop ONLY when no user video is loaded yet.
 * Never used to replace an uploaded user video.
 */
export function drawEmptyBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  mode: EmptyBackdropMode
): void {
  if (mode === 'bright-test') {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#DCDAD3');
    grad.addColorStop(0.5, '#C8C5BC');
    grad.addColorStop(1, '#B6B2A8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    return;
  }

  if (mode === 'dark-test') {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#1B2220');
    grad.addColorStop(0.5, '#131817');
    grad.addColorStop(1, '#0D1110');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    return;
  }

  // Default: calm neutral slate-sage studio matte so cream & champagne text contrast reads accurately
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, '#3C4744');
  grad.addColorStop(0.55, '#303937');
  grad.addColorStop(1, '#262E2C');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
}

/**
 * Preview-only Facebook Reels / TikTok 9:16 safe-zone guide.
 * Strictly NEVER drawn when exporting MP4 videos.
 */
export function drawSafeZoneGuide(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): void {
  const s = width / 1080;
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 249, 239, 0.48)';
  ctx.lineWidth = Math.max(1, 2 * s);
  ctx.setLineDash([8 * s, 8 * s]);

  // Top & bottom safe area lines (Reels/TikTok chrome margins)
  const topY = height * 0.08;
  const bottomY = height * 0.89;
  const leftX = width * 0.06;
  const rightX = width * 0.88; // extra room on right for Like/Comment/Share buttons

  ctx.strokeRect(leftX, topY, rightX - leftX, bottomY - topY);

  // Subtle labels
  ctx.setLineDash([]);
  ctx.font = `600 ${Math.round(20 * s)}px "Be Vietnam Pro", sans-serif`;
  ctx.fillStyle = 'rgba(255, 249, 239, 0.72)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillText('Vùng an toàn Reels / TikTok', leftX + 10 * s, topY - 10 * s);
  ctx.restore();
}

export interface DrawOverlayOptions {
  /** Show preview-only TikTok/Reels safe-zone overlay (never pass true in MP4 export!) */
  showSafeZones?: boolean;
  /** Optional preloaded Hoa Mai image override */
  hoaMaiImage?: HTMLImageElement | null;
}

/**
 * SINGLE SOURCE OF TRUTH: Renders the complete Bích Ngọc Text Overlay onto any 9:16 canvas.
 * Shared verbatim by both real-time live preview and MP4 export (single & batch).
 *
 * - Entire post stack is vertically dead-centered inside the 9:16 Reels/TikTok safe area.
 * - Every section (badge, title, subtitle, every content item line, and footer) is horizontally centered.
 * - Supports per-post font size overrides via `content.fontScales`.
 */
export function drawBichNgocOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  content: OverlayContent,
  layout: OverlayLayout,
  options: DrawOverlayOptions = {}
): void {
  const s = width / 1080;
  const globalScale = Number.isFinite(layout.fontScale) ? layout.fontScale : 1;
  const strokeScale = Number.isFinite(layout.strokeScale) ? layout.strokeScale : 1;
  const padX = width * layout.sidePadding;
  const maxTextWidth = width - padX * 2;
  const centerX = width / 2;
  const hoaMaiImg = options.hoaMaiImage ?? getCachedHoaMaiImage();

  const sec = content.fontScales;
  const badgeScale = globalScale * (Number.isFinite(sec?.badge) ? (sec!.badge as number) : 1);
  const titleScale = globalScale * (Number.isFinite(sec?.title) ? (sec!.title as number) : 1);
  const subScale = globalScale * (Number.isFinite(sec?.subtitle) ? (sec!.subtitle as number) : 1);
  const itemScale = globalScale * (Number.isFinite(sec?.items) ? (sec!.items as number) : 1);
  const footerScale = globalScale * (Number.isFinite(sec?.footer) ? (sec!.footer as number) : 1);

  const headerGapLines = Number.isFinite(layout.headerListGap) ? layout.headerListGap : 1.2;
  const footerGapLines = Number.isFinite(layout.listFooterGap) ? layout.listFooterGap : 1.2;

  ctx.save();
  ctx.textBaseline = 'top';

  // =========================================================
  // PASS 1: MEASURE EVERY SECTION SO ENTIRE POST CENTERS EXACTLY
  // =========================================================

  // 1. Tiêu đề chính (measured first so badge text matches 1/2 of title size)
  const titleUpper = content.title.trim().toLocaleUpperCase('vi-VN');
  let titleFontSize = Math.round(80 * s * titleScale);
  let titleLines: string[] = [];
  if (titleUpper) {
    ctx.font = `800 ${titleFontSize}px "Barlow Condensed", "Be Vietnam Pro", sans-serif`;
    titleLines = wrapVietnameseLines(ctx, titleUpper, maxTextWidth);
    if (titleLines.length > 3) {
      titleFontSize = Math.round(68 * s * titleScale);
      ctx.font = `800 ${titleFontSize}px "Barlow Condensed", "Be Vietnam Pro", sans-serif`;
      titleLines = wrapVietnameseLines(ctx, titleUpper, maxTextWidth);
    }
    if (titleLines.length >= 2 && !titleLines[1].startsWith('.')) {
      const prefixed = `. ${titleLines[1]}`;
      if (ctx.measureText(prefixed).width <= maxTextWidth) {
        titleLines[1] = prefixed;
      } else {
        const dotWidth = ctx.measureText('. ').width;
        const rewrapped = wrapVietnameseLines(
          ctx,
          titleUpper,
          Math.max(80, maxTextWidth - dotWidth)
        );
        if (rewrapped.length >= 2) {
          titleLines = rewrapped;
          if (!titleLines[1].startsWith('.')) {
            titleLines[1] = `. ${titleLines[1]}`;
          }
        } else {
          titleLines[1] = prefixed;
        }
      }
      if (titleLines.length > 3) {
        titleFontSize = Math.round(68 * s * titleScale);
        ctx.font = `800 ${titleFontSize}px "Barlow Condensed", "Be Vietnam Pro", sans-serif`;
        const dotWidth = ctx.measureText('. ').width;
        const shrunk = wrapVietnameseLines(
          ctx,
          titleUpper,
          Math.max(80, maxTextWidth - dotWidth)
        );
        titleLines = shrunk;
        if (titleLines.length >= 2 && !titleLines[1].startsWith('.')) {
          titleLines[1] = `. ${titleLines[1]}`;
        }
      }
    }
  }
  const titleLineHeight = titleFontSize * 1.1;
  const titleBlockHeight = titleLines.length * titleLineHeight;

  // 2. Nhãn đầu tiên (mặc định: "Góc Tết Nhà Ngọc") — font size is 1/2 of main title font size (scaled by user's per-post badge slider)
  const badgeLabel = content.badgeText.trim();
  const badgeUserFactor = Number.isFinite(sec?.badge) ? (sec!.badge as number) : 1;
  let badgeFontSize = Math.round(titleFontSize * 0.5 * badgeUserFactor);
  let badgeTracking = badgeFontSize * 0.03;
  let badgeFlowerSize = content.showBadgeFlowers ? Math.round(badgeFontSize * 0.85) : 0;
  let badgeFlowerGap = content.showBadgeFlowers ? Math.round(badgeFontSize * 0.36) : 0;
  let badgePillPadX = Math.round(badgeFontSize * 0.72);
  let badgePillHeight = badgeLabel ? Math.round(badgeFontSize * 1.82) : 0;
  let badgePillWidth = 0;

  if (badgeLabel) {
    ctx.font = `800 ${badgeFontSize}px "Be Vietnam Pro", sans-serif`;
    const badgeTextWidth = measureTrackedText(ctx, badgeLabel, badgeTracking);
    const flowerTotal = content.showBadgeFlowers ? (badgeFlowerSize + badgeFlowerGap) * 2 : 0;
    const rawPillWidth = badgeTextWidth + flowerTotal + badgePillPadX * 2;

    if (rawPillWidth > maxTextWidth) {
      const shrink = maxTextWidth / rawPillWidth;
      badgeFontSize = Math.max(12, Math.round(badgeFontSize * shrink));
      badgeTracking = badgeFontSize * 0.03;
      badgeFlowerSize = content.showBadgeFlowers ? Math.round(badgeFontSize * 0.85) : 0;
      badgeFlowerGap = content.showBadgeFlowers ? Math.round(badgeFontSize * 0.36) : 0;
      badgePillPadX = Math.round(badgeFontSize * 0.72);
      badgePillHeight = Math.round(badgeFontSize * 1.82);
      badgePillWidth = maxTextWidth;
    } else {
      badgePillWidth = rawPillWidth;
    }
  }

  // 3. Tiêu đề phụ (line 1 UPPERCASE; line 2+ sentence case, auto line-break between sentences)
  const subParagraphs = formatSubtitleParagraphs(content.subtitle);
  const subFontSize = Math.round(37 * s * subScale);
  let subLines: string[] = [];
  if (subParagraphs.length > 0) {
    ctx.font = `800 ${subFontSize}px "Be Vietnam Pro", sans-serif`;
    for (const para of subParagraphs) {
      subLines.push(...wrapVietnameseLines(ctx, para, maxTextWidth));
    }
  }
  const subLineHeight = subFontSize * 1.28;
  const subBlockHeight = subLines.length * subLineHeight;

  // 4. Danh sách nội dung (each row & wrapped line horizontally centered, keeping phrases intact!)
  const validItems = content.items.map((item) => item.trim()).filter(Boolean);
  const itemFontSize = Math.round(36 * s * itemScale);
  const itemLineHeight = itemFontSize * 1.38;
  const iconSize = Math.round(34 * s * itemScale);
  const iconTextGap = Math.round(16 * s * itemScale);
  const rowGap = 24 * s * layout.lineGapScale * itemScale;
  const itemTextMaxWidth = maxTextWidth - iconSize - iconTextGap;

  let wrappedItemRows: string[][] = [];
  if (validItems.length > 0) {
    ctx.font = `700 ${itemFontSize}px "Be Vietnam Pro", sans-serif`;
    wrappedItemRows = validItems.map((text) =>
      wrapVietnameseLines(ctx, text, itemTextMaxWidth)
    );
  }
  const itemsBlockHeight =
    wrappedItemRows.length > 0
      ? wrappedItemRows.reduce((sum, lines) => sum + lines.length * itemLineHeight, 0) +
        Math.max(0, wrappedItemRows.length - 1) * rowGap
      : 0;

  // 5. Dòng cuối video (auto line-break between sentences so 2 sentences never run inline)
  const footerText = splitFooterSentences(content.footer);
  const footerFontSize = Math.round(35 * s * footerScale);
  const footerLineHeight = footerFontSize * 1.32;
  let footerLines: string[] = [];
  if (footerText) {
    ctx.font = `700 ${footerFontSize}px "Be Vietnam Pro", sans-serif`;
    footerLines = wrapVietnameseLines(ctx, footerText, maxTextWidth);
  }
  const footerBlockHeight = footerLines.length * footerLineHeight;

  // Inter-section gaps
  const hasHeader = titleLines.length > 0 || subLines.length > 0;
  const badgeToHeaderGap =
    badgeLabel && hasHeader ? 34 * s * Math.max(badgeScale, titleScale * 0.9) : 0;
  const titleToSubGap = titleLines.length > 0 && subLines.length > 0 ? 16 * s * subScale : 0;
  const headerRefLineHeight = itemLineHeight;

  let headerToListGap =
    (badgeLabel || hasHeader) && wrappedItemRows.length > 0
      ? headerRefLineHeight * headerGapLines
      : 0;
  let listToFooterGap =
    footerLines.length > 0 && (wrappedItemRows.length > 0 || hasHeader || badgeLabel)
      ? headerRefLineHeight * footerGapLines
      : 0;

  const safeTop = height * 0.08;
  const safeBottom = height * 0.92;
  const maxSafeHeight = safeBottom - safeTop;

  let totalBlockHeight =
    badgePillHeight +
    badgeToHeaderGap +
    titleBlockHeight +
    titleToSubGap +
    subBlockHeight +
    headerToListGap +
    itemsBlockHeight +
    listToFooterGap +
    footerBlockHeight;

  // Gentle gap compression if a very tall post exceeds safe vertical bounds
  if (totalBlockHeight > maxSafeHeight && totalBlockHeight > 0) {
    const excess = totalBlockHeight - maxSafeHeight;
    const minH = headerToListGap * 0.5;
    const minF = listToFooterGap * 0.5;
    const reducible = Math.max(0, headerToListGap - minH) + Math.max(0, listToFooterGap - minF);
    if (reducible > 0) {
      const ratio = Math.min(1, excess / reducible);
      headerToListGap -= (headerToListGap - minH) * ratio;
      listToFooterGap -= (listToFooterGap - minF) * ratio;
      totalBlockHeight =
        badgePillHeight +
        badgeToHeaderGap +
        titleBlockHeight +
        titleToSubGap +
        subBlockHeight +
        headerToListGap +
        itemsBlockHeight +
        listToFooterGap +
        footerBlockHeight;
    }
  }

  // Exact dead-center starting Y + optional fine user vertical nudge
  const verticalNudge = Number.isFinite(layout.verticalOffset) ? layout.verticalOffset : 0;
  const safeCenterY = (safeTop + safeBottom) / 2;
  const centeredStartY = safeCenterY - totalBlockHeight / 2 + height * verticalNudge;
  let cursorY = Math.max(safeTop, Math.min(safeBottom - totalBlockHeight, centeredStartY));

  // =========================================================
  // PASS 2: DRAW EVERY SECTION CENTERED ON centerX
  // =========================================================

  // 1. NHÃN ĐẦU TIÊN (mặc định: Góc Tết Nhà Ngọc)
  if (badgeLabel) {
    const pillX = centerX - badgePillWidth / 2;
    const pillY = cursorY;

    ctx.save();
    roundedPillPath(ctx, pillX, pillY, badgePillWidth, badgePillHeight);
    ctx.shadowColor = 'rgba(0, 0, 0, 0.34)';
    ctx.shadowBlur = 14 * s;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 4 * s;
    ctx.fillStyle = BRAND_COLORS.jade;
    ctx.fill();
    ctx.restore();

    ctx.save();
    roundedPillPath(ctx, pillX, pillY, badgePillWidth, badgePillHeight);
    ctx.strokeStyle = BRAND_COLORS.champagne;
    ctx.lineWidth = Math.max(1.5, 3.6 * s);
    ctx.stroke();
    ctx.restore();

    if (content.showBadgeFlowers) {
      const flowerY = pillY + (badgePillHeight - badgeFlowerSize) / 2;
      const leftFlowerX = pillX + badgePillPadX;
      const rightFlowerX = pillX + badgePillWidth - badgePillPadX - badgeFlowerSize;
      drawHoaMai(ctx, leftFlowerX, flowerY, badgeFlowerSize, hoaMaiImg);
      drawHoaMai(ctx, rightFlowerX, flowerY, badgeFlowerSize, hoaMaiImg);
    }

    ctx.save();
    ctx.font = `800 ${badgeFontSize}px "Be Vietnam Pro", sans-serif`;
    ctx.fillStyle = BRAND_COLORS.cream;
    ctx.textBaseline = 'middle';
    drawTrackedTextCentered(
      ctx,
      badgeLabel,
      centerX,
      pillY + badgePillHeight / 2 + 1 * s,
      badgeTracking
    );
    ctx.restore();

    cursorY = pillY + badgePillHeight + badgeToHeaderGap;
  }

  // 2. TIÊU ĐỀ CHÍNH (Centered)
  if (titleLines.length > 0) {
    ctx.font = `800 ${titleFontSize}px "Barlow Condensed", "Be Vietnam Pro", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const strokeW = 11 * s * strokeScale;
    for (const line of titleLines) {
      drawOutlinedText(ctx, line, centerX, cursorY, BRAND_COLORS.cream, strokeW, 10 * s, 3.5 * s);
      cursorY += titleLineHeight;
    }
    cursorY += titleToSubGap;
  }

  // 3. TIÊU ĐỀ PHỤ (Centered)
  if (subLines.length > 0) {
    ctx.font = `800 ${subFontSize}px "Be Vietnam Pro", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const strokeW = 7.2 * s * strokeScale;
    for (const line of subLines) {
      drawOutlinedText(
        ctx,
        line,
        centerX,
        cursorY,
        BRAND_COLORS.champagneLight,
        strokeW,
        8 * s,
        2.5 * s
      );
      cursorY += subLineHeight;
    }
  }

  cursorY += headerToListGap;

  // 4. DANH SÁCH NỘI DUNG (Centered block, all Hoa Mai markers aligned on one vertical column!)
  if (wrappedItemRows.length > 0) {
    ctx.font = `700 ${itemFontSize}px "Be Vietnam Pro", sans-serif`;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    const strokeW = 6 * s * strokeScale;

    let maxLineTextW = 0;
    for (const lines of wrappedItemRows) {
      for (const line of lines) {
        const w = ctx.measureText(line).width;
        if (w > maxLineTextW) maxLineTextW = w;
      }
    }
    const listGroupWidth = Math.min(maxTextWidth, iconSize + iconTextGap + maxLineTextW);
    const listStartX = centerX - listGroupWidth / 2;
    const iconX = listStartX;
    const textX = listStartX + iconSize + iconTextGap;

    for (let i = 0; i < wrappedItemRows.length; i++) {
      const lines = wrappedItemRows[i];

      for (let li = 0; li < lines.length; li++) {
        const line = lines[li];
        if (li === 0) {
          const iconY = cursorY + (itemLineHeight - iconSize) / 2 - 2 * s;
          drawHoaMai(ctx, iconX, iconY, iconSize, hoaMaiImg);
        }

        drawOutlinedText(
          ctx,
          line,
          textX,
          cursorY,
          BRAND_COLORS.cream,
          strokeW,
          7 * s,
          2 * s
        );
        cursorY += itemLineHeight;
      }

      if (i < wrappedItemRows.length - 1) {
        cursorY += rowGap;
      }
    }
  }

  cursorY += listToFooterGap;

  // 5. DÒNG CUỐI VIDEO (Simple, bold, bright metallic gold #FFE869, centered)
  if (footerLines.length > 0) {
    ctx.font = `700 ${footerFontSize}px "Be Vietnam Pro", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const strokeW = 5.5 * s * strokeScale;
    for (const line of footerLines) {
      drawOutlinedText(
        ctx,
        line,
        centerX,
        cursorY,
        BRAND_COLORS.champagneLight,
        strokeW,
        6 * s,
        2 * s
      );
      cursorY += footerLineHeight;
    }
  }

  // Preview-only Reels/TikTok safe zone guide (never drawn during MP4 export)
  if (options.showSafeZones) {
    drawSafeZoneGuide(ctx, width, height);
  }

  ctx.restore();
}
