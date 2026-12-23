/**
 * PDF-11 & Extended PDF Editor Engine (Zero-Breakage Vector Text Editing)
 * - Unedited pages & regions stay 100% untouched original PDF vector bytes (never rasterizes pages for text edits).
 * - Samples true background color (median of border pixels) & foreground text color from rendered canvas.
 * - Uses lazy `@pdf-lib/fontkit` + `loadBundledUnicodeTtf()` for full Turkish/Unicode selectable PDF text.
 * - Supports: tap-to-edit existing text, whiteout + free text boxes, vector shapes (rect/circle/line/arrow),
 *   ready stamps (ONAYLANDI/GİZLİ/TASLAK + date) & image overlays, blank/lined note page insertion,
 *   and optional OCR bounding-box extraction for scanned PDFs via lazy `tesseract.js`.
 */

import {PDFDocument, StandardFonts, degrees, rgb} from 'pdf-lib';
import {
  decodePageContent,
  removeTextOpsInRect,
  replacePageContent,
  type PdfRectBox,
} from './pdfContentEdit';

export interface NormRect {
  x: number; // 0..1 from left
  y: number; // 0..1 from top
  w: number; // 0..1
  h: number; // 0..1
}

export interface PdfTextBlock {
  id: string;
  pageNumber: number; // 1-based
  text: string;
  rect: NormRect; // normalized top-left coords for UI overlay
  pdfX: number; // PDF points from left
  pdfY: number; // PDF points baseline from bottom
  pdfW: number;
  pdfH: number;
  fontSize: number;
  fontFamily: 'sans' | 'serif' | 'mono';
  bold: boolean;
  italic: boolean;
  fromOcr?: boolean;
}

export interface PdfTextEditItem {
  id: string;
  pageNumber: number; // 1-based
  rect: NormRect;
  originalText: string;
  newText: string; // empty string = whiteout/delete only
  bgColor: string; // hex #rrggbb
  textColor: string; // hex #rrggbb
  fontSize: number; // PDF pt
  bold?: boolean;
  italic?: boolean;
  isNewBox?: boolean;
  whiteoutOnly?: boolean;
}

export type PdfShapeKind = 'rect' | 'circle' | 'line' | 'arrow';

export interface PdfShapeOverlay {
  id: string;
  pageNumber: number;
  kind: PdfShapeKind;
  x1: number; // 0..1 from left
  y1: number; // 0..1 from top
  x2: number;
  y2: number;
  strokeColor: string;
  fillColor?: string;
  strokeWidth: number; // px/pt scale 1..10
  opacity?: number;
}

export interface PdfStampOverlay {
  id: string;
  pageNumber: number;
  rect: NormRect;
  kind: 'text_stamp' | 'image';
  label?: string;
  includeDate?: boolean;
  color?: string;
  imageBytes?: Uint8Array;
  imageMime?: 'image/png' | 'image/jpeg';
  opacity?: number;
}

export interface PdfBlankPageInsert {
  afterPageNumber: number; // 0 = before page 1, N = after page N
  style: 'blank' | 'lined';
  width?: number;
  height?: number;
}

export interface PdfEditorApplyPayload {
  textEdits?: PdfTextEditItem[];
  shapes?: PdfShapeOverlay[];
  stamps?: PdfStampOverlay[];
  blankPages?: PdfBlankPageInsert[];
}

export interface PdfEditorApplyReport {
  bytes: Uint8Array;
  surgicalCount: number;
  fallbackOverlayCount: number;
  encryptedBlocked: boolean;
}

export interface RawPdfJsTextItem {
  str?: string;
  transform?: number[]; // [a, b, c, d, e(x), f(y)]
  width?: number;
  height?: number;
  fontName?: string;
}

export function formatStampDisplayText(label?: string, includeDate?: boolean): string {
  const dateStr = includeDate ? new Date().toISOString().slice(0, 10) : '';
  return [label || 'ONAYLANDI', dateStr].filter(Boolean).join(' · ');
}

export function hexToRgbTuple(hex: string, fallback: [number, number, number] = [0.07, 0.09, 0.15]): [number, number, number] {
  const clean = (hex || '').trim().replace(/^#/, '');
  if (!/^[0-9a-f]{6}$/i.test(clean)) return fallback;
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

function rgbBytesToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    clamp(r).toString(16).padStart(2, '0') +
    clamp(g).toString(16).padStart(2, '0') +
    clamp(b).toString(16).padStart(2, '0')
  );
}

function median(vals: number[]): number {
  if (vals.length === 0) return 255;
  const sorted = [...vals].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function multiplyTransform(m1: number[], m2: number[]): number[] {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function visualToPdfPoint(
  nx: number,
  ny: number,
  cb: {x: number; y: number; width: number; height: number},
  rot: number
): {x: number; y: number} {
  if (rot === 90) {
    return {x: cb.x + ny * cb.width, y: cb.y + nx * cb.height};
  }
  if (rot === 180) {
    return {x: cb.x + (1 - nx) * cb.width, y: cb.y + ny * cb.height};
  }
  if (rot === 270) {
    return {x: cb.x + (1 - ny) * cb.width, y: cb.y + (1 - nx) * cb.height};
  }
  return {x: cb.x + nx * cb.width, y: cb.y + (1 - ny) * cb.height};
}

/**
 * Groups pdfjs-dist `page.getTextContent()` items on the same visual baseline into clickable editable lines.
 * When `viewportTransform` (`baseVp.transform`) is provided, handles `/Rotate` (90/180/270) and non-zero CropBox.
 */
export function extractEditableTextLines(
  items: RawPdfJsTextItem[],
  pageWidth: number,
  pageHeight: number,
  pageNumber: number,
  styles?: Record<string, {fontFamily?: string}>,
  viewportTransform?: number[]
): PdfTextBlock[] {
  if (!pageWidth || !pageHeight) return [];

  interface Run {
    str: string;
    x: number;
    y: number;
    w: number;
    h: number;
    fontSize: number;
    fontName: string;
  }

  const hasVp = Array.isArray(viewportTransform) && viewportTransform.length >= 6;
  const runs: Run[] = [];
  for (const it of items) {
    const str = typeof it.str === 'string' ? it.str : '';
    if (!str.trim() || !Array.isArray(it.transform) || it.transform.length < 6) continue;
    const t = hasVp ? multiplyTransform(viewportTransform!, it.transform) : it.transform;
    const [a, b, c, d, tx, ty] = t;
    const fontSize = Math.max(6, Math.hypot(c, d) || Math.hypot(a, b) || it.height || 12);
    const w = Math.max(fontSize * 0.4, it.width || str.length * fontSize * 0.52);
    const h = Math.max(fontSize * 1.15, it.height || fontSize * 1.15);
    runs.push({
      str,
      x: tx,
      y: hasVp ? pageHeight - ty : ty,
      w,
      h,
      fontSize,
      fontName: it.fontName || '',
    });
  }

  // Sort top-to-bottom (higher PDF y first), then left-to-right
  runs.sort((r1, r2) => {
    const dy = r2.y - r1.y;
    if (Math.abs(dy) > Math.max(r1.fontSize, r2.fontSize) * 0.42) return dy;
    return r1.x - r2.x;
  });

  const groups: Run[][] = [];
  for (const run of runs) {
    const lastGroup = groups[groups.length - 1];
    if (lastGroup) {
      const prev = lastGroup[lastGroup.length - 1];
      const sameBaseline = Math.abs(prev.y - run.y) <= Math.max(prev.fontSize, run.fontSize) * 0.42;
      const gap = run.x - (prev.x + prev.w);
      const reasonableGap = gap >= -prev.fontSize * 0.5 && gap <= prev.fontSize * 2.4;
      if (sameBaseline && reasonableGap) {
        lastGroup.push(run);
        continue;
      }
    }
    groups.push([run]);
  }

  return groups.map((grp, idx) => {
    grp.sort((a, b) => a.x - b.x);
    let text = '';
    for (let i = 0; i < grp.length; i++) {
      if (i > 0) {
        const gap = grp[i].x - (grp[i - 1].x + grp[i - 1].w);
        if (gap > grp[i].fontSize * 0.18 && !text.endsWith(' ') && !grp[i].str.startsWith(' ')) {
          text += ' ';
        }
      }
      text += grp[i].str;
    }
    const minX = grp[0].x;
    const maxX = Math.max(...grp.map((r) => r.x + r.w));
    const avgY = grp.reduce((s, r) => s + r.y, 0) / grp.length;
    const maxFont = Math.max(...grp.map((r) => r.fontSize));
    const maxH = Math.max(...grp.map((r) => r.h), maxFont * 1.2);
    const pdfW = Math.max(12, maxX - minX);
    const fontName = grp[0].fontName || '';
    const familyRaw = `${fontName} ${styles?.[fontName]?.fontFamily || ''}`.toLowerCase();
    const fontFamily: 'sans' | 'serif' | 'mono' =
      familyRaw.includes('mono') || familyRaw.includes('courier')
        ? 'mono'
        : familyRaw.includes('serif') || familyRaw.includes('times') || familyRaw.includes('georgia')
          ? 'serif'
          : 'sans';
    const bold = /bold|black|heavy|semibold|700|800/i.test(familyRaw);
    const italic = /italic|oblique/i.test(familyRaw);

    // Convert PDF bottom-left baseline to normalized top-left box (with slight vertical padding)
    const padX = Math.min(4, maxFont * 0.18);
    const descender = maxFont * 0.24;
    const topFromBottom = avgY + maxH * 0.92;
    const bottomFromBottom = Math.max(0, avgY - descender);
    const boxTop = Math.max(0, pageHeight - topFromBottom);
    const boxH = Math.max(8, topFromBottom - bottomFromBottom);

    return {
      id: `p${pageNumber}-line-${idx}`,
      pageNumber,
      text: text.trim(),
      rect: {
        x: Math.max(0, Math.min(0.98, (minX - padX) / pageWidth)),
        y: Math.max(0, Math.min(0.98, boxTop / pageHeight)),
        w: Math.max(0.02, Math.min(1, (pdfW + padX * 2) / pageWidth)),
        h: Math.max(0.014, Math.min(1, boxH / pageHeight)),
      },
      pdfX: minX,
      pdfY: avgY,
      pdfW,
      pdfH: boxH,
      fontSize: Math.round(maxFont * 10) / 10,
      fontFamily,
      bold,
      italic,
    };
  });
}

/**
 * Samples the true background color (median of outer border pixels) and foreground ink color
 * (pixels with highest contrast against background) from a rendered PDF canvas.
 */
export function sampleCanvasBoxColors(
  canvas: HTMLCanvasElement | null | undefined,
  rect: NormRect
): {bgColor: string; textColor: string} {
  if (!canvas || canvas.width < 4 || canvas.height < 4) {
    return {bgColor: '#ffffff', textColor: '#111827'};
  }
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  if (!ctx) return {bgColor: '#ffffff', textColor: '#111827'};

  const x0 = Math.max(0, Math.floor(rect.x * canvas.width) - 2);
  const y0 = Math.max(0, Math.floor(rect.y * canvas.height) - 2);
  const x1 = Math.min(canvas.width - 1, Math.ceil((rect.x + rect.w) * canvas.width) + 2);
  const y1 = Math.min(canvas.height - 1, Math.ceil((rect.y + rect.h) * canvas.height) + 2);
  const w = Math.max(1, x1 - x0 + 1);
  const h = Math.max(1, y1 - y0 + 1);

  try {
    const img = ctx.getImageData(x0, y0, w, h).data;
    const bgR: number[] = [];
    const bgG: number[] = [];
    const bgB: number[] = [];

    for (let px = 0; px < w; px++) {
      const topIdx = px * 4;
      const botIdx = ((h - 1) * w + px) * 4;
      bgR.push(img[topIdx], img[botIdx]);
      bgG.push(img[topIdx + 1], img[botIdx + 1]);
      bgB.push(img[topIdx + 2], img[botIdx + 2]);
    }
    for (let py = 0; py < h; py++) {
      const leftIdx = py * w * 4;
      const rightIdx = (py * w + (w - 1)) * 4;
      bgR.push(img[leftIdx], img[rightIdx]);
      bgG.push(img[leftIdx + 1], img[rightIdx + 1]);
      bgB.push(img[leftIdx + 2], img[rightIdx + 2]);
    }

    const mr = median(bgR);
    const mg = median(bgG);
    const mb = median(bgB);

    // Sample highest-contrast interior pixels for ink color
    let bestDist = -1;
    let inkR = mr > 128 ? 17 : 248;
    let inkG = mg > 128 ? 24 : 250;
    let inkB = mb > 128 ? 39 : 252;
    const step = Math.max(1, Math.floor((w * h) / 600));
    for (let i = 0; i < w * h; i += step) {
      const idx = i * 4;
      const r = img[idx];
      const g = img[idx + 1];
      const b = img[idx + 2];
      const dist = Math.abs(r - mr) + Math.abs(g - mg) + Math.abs(b - mb);
      if (dist > bestDist && dist > 60) {
        bestDist = dist;
        inkR = r;
        inkG = g;
        inkB = b;
      }
    }

    return {
      bgColor: rgbBytesToHex(mr, mg, mb),
      textColor: rgbBytesToHex(inkR, inkG, inkB),
    };
  } catch {
    return {bgColor: '#ffffff', textColor: '#111827'};
  }
}

/**
 * Pure helper that filters OCR text lines to exclude running headers, footers,
 * and page numbers outside `[topPct%, 100 - bottomPct%]` of the page height.
 */
export function filterOcrLinesByMargins<
  T extends {bbox?: {x0: number; y0: number; x1: number; y1: number}},
>(lines: T[], topPct: number, bottomPct: number, pageHeight: number): T[] {
  if (!pageHeight || pageHeight <= 0) return lines;
  const clampedTop = Math.max(0, Math.min(45, Number.isFinite(topPct) ? topPct : 0));
  const clampedBottom = Math.max(0, Math.min(45, Number.isFinite(bottomPct) ? bottomPct : 0));
  if (clampedTop === 0 && clampedBottom === 0) return lines;
  const minY = (clampedTop / 100) * pageHeight;
  const maxY = ((100 - clampedBottom) / 100) * pageHeight;
  return lines.filter((line) => {
    const bb = line.bbox;
    if (!bb) return true;
    const midY = (bb.y0 + bb.y1) / 2;
    return midY >= minY && midY <= maxY;
  });
}

/**
 * Optional scanned-PDF fallback: lazy-loads tesseract.js to turn image-only PDF pages into clickable text blocks.
 */
export async function extractOcrEditableBlocks(
  canvas: HTMLCanvasElement,
  pageWidth: number,
  pageHeight: number,
  pageNumber: number,
  lang = 'tur+eng',
  marginExclude?: {topPct: number; bottomPct: number}
): Promise<PdfTextBlock[]> {
  const Tesseract = await import('tesseract.js');
  const dataUrl = canvas.toDataURL('image/png');
  const res = await Tesseract.recognize(dataUrl, lang);
  const rawLines = (res?.data as {lines?: Array<{text?: string; bbox?: {x0: number; y0: number; x1: number; y1: number}}>})?.lines || [];
  const cw = Math.max(1, canvas.width);
  const ch = Math.max(1, canvas.height);
  const lines = marginExclude
    ? filterOcrLinesByMargins(rawLines, marginExclude.topPct, marginExclude.bottomPct, ch)
    : rawLines;

  const blocks: PdfTextBlock[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const txt = (line.text || '').trim();
    const bb = line.bbox;
    if (!txt || !bb) continue;
    const nx = Math.max(0, bb.x0 / cw);
    const ny = Math.max(0, bb.y0 / ch);
    const nw = Math.max(0.02, Math.min(1 - nx, (bb.x1 - bb.x0) / cw));
    const nh = Math.max(0.015, Math.min(1 - ny, (bb.y1 - bb.y0) / ch));
    const pdfH = nh * pageHeight;
    blocks.push({
      id: `p${pageNumber}-ocr-${i}`,
      pageNumber,
      text: txt,
      rect: {x: nx, y: ny, w: nw, h: nh},
      pdfX: nx * pageWidth,
      pdfY: pageHeight - (ny + nh) * pageHeight + pdfH * 0.2,
      pdfW: nw * pageWidth,
      pdfH,
      fontSize: Math.max(8, Math.round(pdfH * 0.78)),
      fontFamily: 'sans',
      bold: false,
      italic: false,
      fromOcr: true,
    });
  }
  return blocks;
}

export function wrapTextToWidth(
  text: string,
  maxWidth: number,
  measure: (s: string) => number
): string[] {
  const safeMax = Math.max(12, maxWidth);
  const paragraphs = text.split(/\r?\n/);
  const lines: string[] = [];

  const splitLongWord = (word: string): string[] => {
    if (measure(word) <= safeMax) return [word];
    const chunks: string[] = [];
    let part = '';
    for (const ch of Array.from(word)) {
      const next = part + ch;
      if (part && measure(next) > safeMax) {
        chunks.push(part);
        part = ch;
      } else {
        part = next;
      }
    }
    if (part) chunks.push(part);
    return chunks;
  };

  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let current = '';
    for (const rawWord of words) {
      for (const word of splitLongWord(rawWord)) {
        const candidate = current ? `${current} ${word}` : word;
        if (!current || measure(candidate) <= safeMax) {
          current = candidate;
        } else {
          lines.push(current);
          current = word;
        }
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

/**
 * Applies PDF-11 text edits (with P1 surgical content-stream operator removal + safe overlay fallback),
 * whiteouts, vector shapes, stamps/images, and blank/lined note pages onto original PDF vector bytes.
 */
export async function applyPdfTextAndOverlayEditsWithReport(
  pdfBytes: Uint8Array | ArrayBuffer,
  payload: PdfEditorApplyPayload
): Promise<PdfEditorApplyReport> {
  const doc = await PDFDocument.load(pdfBytes, {ignoreEncryption: true});
  const encryptedBlocked = Boolean(doc.isEncrypted);

  // Lazy-load fontkit + bundled Unicode TTF only when text/stamp glyphs are actually written
  const needsTextFont =
    (payload.textEdits?.some((e) => !e.whiteoutOnly && e.newText.trim().length > 0) ?? false) ||
    (payload.stamps?.some((s) => s.kind === 'text_stamp') ?? false);

  let unicodeFont = await doc.embedFont(StandardFonts.Helvetica);
  let boldFallbackFont = await doc.embedFont(StandardFonts.HelveticaBold);
  let hasUnicodeFont = false;

  if (needsTextFont) {
    try {
      const [{default: fontkit}, {loadBundledUnicodeTtf}] = await Promise.all([
        import('@pdf-lib/fontkit'),
        import('./pdfProExtras'),
      ]);
      const ttfBytes = await loadBundledUnicodeTtf();
      if (ttfBytes && ttfBytes.length > 0) {
        doc.registerFontkit(fontkit);
        unicodeFont = await doc.embedFont(ttfBytes, {subset: true});
        boldFallbackFont = unicodeFont;
        hasUnicodeFont = true;
      }
    } catch {
      // Fall back to StandardFonts + ASCII transliteration only if TTF unavailable
    }
  }

  const safeEncodeText = async (raw: string): Promise<string> => {
    if (hasUnicodeFont) return raw;
    try {
      const {toAsciiSafePdfText} = await import('./pdfProExtras');
      return toAsciiSafePdfText(raw);
    } catch {
      return raw.replace(/[^\x20-\x7E]/g, '?');
    }
  };

  const getPageVisualMetrics = (page: ReturnType<PDFDocument['getPage']>) => {
    const rawSize = page.getSize();
    const rawCb = page.getCropBox();
    const cb = {
      x: Number.isFinite(rawCb.x) ? rawCb.x : 0,
      y: Number.isFinite(rawCb.y) ? rawCb.y : 0,
      width: rawCb.width > 0 ? rawCb.width : rawSize.width,
      height: rawCb.height > 0 ? rawCb.height : rawSize.height,
    };
    const rot = ((page.getRotation().angle % 360) + 360) % 360;
    const isSwapped = rot === 90 || rot === 270;
    const visW = isSwapped ? cb.height : cb.width;
    const visH = isSwapped ? cb.width : cb.height;
    return {cb, rot, visW, visH};
  };

  // P1: Attempt true content-stream surgical text removal BEFORE drawText appends to Contents
  const surgicalByPage = new Map<number, PdfTextEditItem[]>();
  for (const edit of payload.textEdits || []) {
    if (edit.whiteoutOnly || edit.isNewBox) continue;
    if ((edit.newText || '').trim() === (edit.originalText || '').trim()) continue;
    const list = surgicalByPage.get(edit.pageNumber) || [];
    list.push(edit);
    surgicalByPage.set(edit.pageNumber, list);
  }

  const surgicallyEditedIds = new Set<string>();
  let fallbackOverlayCount = 0;

  for (const [pageNumber, pageEdits] of surgicalByPage) {
    const pageIdx = pageNumber - 1;
    if (pageIdx < 0 || pageIdx >= doc.getPageCount()) continue;
    const page = doc.getPage(pageIdx);
    const {cb, rot} = getPageVisualMetrics(page);
    const decoded = decodePageContent(doc, pageIdx);
    if (decoded == null || decoded.length === 0) {
      fallbackOverlayCount += pageEdits.length;
      continue;
    }

    let content = decoded;
    let removedOnPage = 0;

    for (const edit of pageEdits) {
      const a = visualToPdfPoint(edit.rect.x, edit.rect.y, cb, rot);
      const b = visualToPdfPoint(edit.rect.x + edit.rect.w, edit.rect.y + edit.rect.h, cb, rot);
      const box: PdfRectBox = {
        x0: Math.min(a.x, b.x),
        y0: Math.min(a.y, b.y),
        x1: Math.max(a.x, b.x),
        y1: Math.max(a.y, b.y),
      };
      const res = removeTextOpsInRect(content, box);
      if (res.removed > 0) {
        content = res.content;
        removedOnPage += res.removed;
        surgicallyEditedIds.add(edit.id);
      } else {
        fallbackOverlayCount += 1;
      }
    }

    if (removedOnPage > 0) {
      replacePageContent(doc, pageIdx, content);
    }
  }

  // 1. Apply PDF-11 text edits & whiteouts on original pages
  for (const edit of payload.textEdits || []) {
    const pageIdx = edit.pageNumber - 1;
    if (pageIdx < 0 || pageIdx >= doc.getPageCount()) continue;
    if (!edit.whiteoutOnly && !edit.isNewBox && (edit.newText || '').trim() === (edit.originalText || '').trim()) {
      continue;
    }
    const page = doc.getPage(pageIdx);
    const {cb, rot, visW: pw, visH: ph} = getPageVisualMetrics(page);

    const boxX = Math.max(0, edit.rect.x * pw);
    const boxYTop = Math.max(0, edit.rect.y * ph);
    const boxW = Math.max(10, edit.rect.w * pw);
    const boxH = Math.max(10, edit.rect.h * ph);

    const hasTextToDraw = !edit.whiteoutOnly && edit.newText.trim().length > 0;
    const font = edit.bold && !hasUnicodeFont ? boldFallbackFont : unicodeFont;
    const fontSize = Math.max(6, Math.min(96, edit.fontSize || 12));
    const lineStep = fontSize * 1.22;
    const encoded = hasTextToDraw ? await safeEncodeText(edit.newText) : '';
    const maxLineW = boxW;
    const lines = hasTextToDraw
      ? wrapTextToWidth(encoded, maxLineW, (s) => font.widthOfTextAtSize(s, fontSize))
      : [];
    const bgHeight = Math.max(boxH + 3, lines.length > 0 ? lines.length * lineStep + 4 : boxH + 3);
    const bgLeft = Math.max(0, boxX - 1.5);
    const bgWidth = Math.min(pw - bgLeft, boxW + 3);
    const bgTop = Math.max(0, boxYTop - 1.5);
    const bgClampedH = Math.min(ph - bgTop, bgHeight);

    // Only draw cover rectangle when surgical removal did NOT succeed (fallback / whiteout / filled new box)
    const isSurgical = surgicallyEditedIds.has(edit.id);
    if (!isSurgical && (!edit.isNewBox || edit.whiteoutOnly || edit.bgColor !== 'transparent')) {
      const [br, bg, bb] = hexToRgbTuple(edit.bgColor, [1, 1, 1]);
      const bl = visualToPdfPoint(bgLeft / pw, (bgTop + bgClampedH) / ph, cb, rot);
      page.drawRectangle({
        x: bl.x,
        y: bl.y,
        width: bgWidth,
        height: bgClampedH,
        rotate: degrees(rot),
        color: rgb(br, bg, bb),
        borderWidth: 0,
      });
    }

    if (hasTextToDraw) {
      const [tr, tg, tb] = hexToRgbTuple(edit.textColor, [0.07, 0.09, 0.15]);
      let cursorTop = boxYTop + fontSize * 0.92;

      for (const line of lines) {
        if (cursorTop > ph - 4) break;
        if (line.length > 0) {
          const pt = visualToPdfPoint((boxX + 1) / pw, cursorTop / ph, cb, rot);
          page.drawText(line, {
            x: pt.x,
            y: pt.y,
            size: fontSize,
            font,
            rotate: degrees(rot),
            color: rgb(tr, tg, tb),
          });
          // Faux bold stroke pass when using single bundled Unicode TTF weight
          if (edit.bold && hasUnicodeFont) {
            const ptBold = visualToPdfPoint((boxX + 1.35) / pw, cursorTop / ph, cb, rot);
            page.drawText(line, {
              x: ptBold.x,
              y: ptBold.y,
              size: fontSize,
              font,
              rotate: degrees(rot),
              color: rgb(tr, tg, tb),
            });
          }
        }
        cursorTop += lineStep;
      }
    }
  }

  // 2. Apply vector shapes (rect, circle, line, arrow)
  for (const shape of payload.shapes || []) {
    const pageIdx = shape.pageNumber - 1;
    if (pageIdx < 0 || pageIdx >= doc.getPageCount()) continue;
    const page = doc.getPage(pageIdx);
    const {cb, rot, visW: pw, visH: ph} = getPageVisualMetrics(page);
    const p1 = visualToPdfPoint(shape.x1, shape.y1, cb, rot);
    const p2 = visualToPdfPoint(shape.x2, shape.y2, cb, rot);
    const [sr, sg, sb] = hexToRgbTuple(shape.strokeColor, [0.86, 0.15, 0.15]);
    const sw = Math.max(1, Math.min(12, shape.strokeWidth || 2));
    const opacity = shape.opacity ?? 0.95;

    if (shape.kind === 'rect') {
      const fillTuple = shape.fillColor ? hexToRgbTuple(shape.fillColor) : null;
      const nxMin = Math.min(shape.x1, shape.x2);
      const nyMax = Math.max(shape.y1, shape.y2);
      const bl = visualToPdfPoint(nxMin, nyMax, cb, rot);
      page.drawRectangle({
        x: bl.x,
        y: bl.y,
        width: Math.max(4, Math.abs(shape.x2 - shape.x1) * pw),
        height: Math.max(4, Math.abs(shape.y2 - shape.y1) * ph),
        rotate: degrees(rot),
        borderColor: rgb(sr, sg, sb),
        borderWidth: sw,
        borderOpacity: opacity,
        ...(fillTuple ? {color: rgb(fillTuple[0], fillTuple[1], fillTuple[2]), opacity: Math.min(0.35, opacity)} : {}),
      });
    } else if (shape.kind === 'circle') {
      const center = visualToPdfPoint((shape.x1 + shape.x2) / 2, (shape.y1 + shape.y2) / 2, cb, rot);
      const rxVis = Math.max(4, (Math.abs(shape.x2 - shape.x1) * pw) / 2);
      const ryVis = Math.max(4, (Math.abs(shape.y2 - shape.y1) * ph) / 2);
      const isSwapped = rot === 90 || rot === 270;
      page.drawEllipse({
        x: center.x,
        y: center.y,
        xScale: isSwapped ? ryVis : rxVis,
        yScale: isSwapped ? rxVis : ryVis,
        borderColor: rgb(sr, sg, sb),
        borderWidth: sw,
        borderOpacity: opacity,
      });
    } else if (shape.kind === 'line' || shape.kind === 'arrow') {
      page.drawLine({
        start: {x: p1.x, y: p1.y},
        end: {x: p2.x, y: p2.y},
        thickness: sw,
        color: rgb(sr, sg, sb),
        opacity,
      });
      if (shape.kind === 'arrow') {
        const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
        const headLen = Math.max(10, sw * 4.5);
        for (const delta of [Math.PI / 6, -Math.PI / 6]) {
          page.drawLine({
            start: {x: p2.x, y: p2.y},
            end: {
              x: p2.x - headLen * Math.cos(angle + delta),
              y: p2.y - headLen * Math.sin(angle + delta),
            },
            thickness: sw,
            color: rgb(sr, sg, sb),
            opacity,
          });
        }
      }
    }
  }

  // 3. Apply stamps (ready stamps + date + image/logo overlays)
  for (const stamp of payload.stamps || []) {
    const pageIdx = stamp.pageNumber - 1;
    if (pageIdx < 0 || pageIdx >= doc.getPageCount()) continue;
    const page = doc.getPage(pageIdx);
    const {cb, rot, visW: pw, visH: ph} = getPageVisualMetrics(page);
    const sx = stamp.rect.x * pw;
    const syTop = stamp.rect.y * ph;
    const sw = Math.max(24, stamp.rect.w * pw);
    const sh = Math.max(20, stamp.rect.h * ph);
    const bl = visualToPdfPoint(sx / pw, Math.min(1, (syTop + sh) / ph), cb, rot);

    if (stamp.kind === 'image' && stamp.imageBytes && stamp.imageBytes.length > 0) {
      const embedded =
        stamp.imageMime === 'image/jpeg'
          ? await doc.embedJpg(stamp.imageBytes)
          : await doc.embedPng(stamp.imageBytes);
      page.drawImage(embedded, {
        x: bl.x,
        y: bl.y,
        width: sw,
        height: sh,
        rotate: degrees(rot),
        opacity: stamp.opacity ?? 1,
      });
    } else if (stamp.kind === 'text_stamp') {
      const [cr, cg, cbCol] = hexToRgbTuple(stamp.color || '#DC2626', [0.86, 0.15, 0.15]);
      const rawText = formatStampDisplayText(stamp.label, stamp.includeDate);
      const text = await safeEncodeText(rawText);
      let fontSize = Math.max(9, Math.min(24, sh * 0.44));
      let tw = unicodeFont.widthOfTextAtSize(text, fontSize);
      const maxInnerW = Math.max(12, sw - 12);
      if (tw > maxInnerW && tw > 0) {
        fontSize = Math.max(6, fontSize * (maxInnerW / tw));
        tw = unicodeFont.widthOfTextAtSize(text, fontSize);
      }
      page.drawRectangle({
        x: bl.x,
        y: bl.y,
        width: sw,
        height: sh,
        rotate: degrees(rot),
        borderColor: rgb(cr, cg, cbCol),
        borderWidth: 2,
        borderOpacity: stamp.opacity ?? 0.9,
      });
      const textX = sx + Math.max(6, (sw - tw) / 2);
      const textBaselineTop = syTop + sh - (sh - fontSize) / 2 - fontSize * 0.15;
      const textPt = visualToPdfPoint(textX / pw, textBaselineTop / ph, cb, rot);
      page.drawText(text, {
        x: textPt.x,
        y: textPt.y,
        size: fontSize,
        font: unicodeFont,
        rotate: degrees(rot),
        color: rgb(cr, cg, cbCol),
        opacity: stamp.opacity ?? 0.9,
      });
    }
  }

  // 4. Insert blank or lined note pages (sorted descending so indices don't shift earlier inserts)
  const inserts = [...(payload.blankPages || [])].sort((a, b) => b.afterPageNumber - a.afterPageNumber);
  for (const ins of inserts) {
    const refPage = doc.getPageCount() > 0 ? doc.getPage(Math.max(0, Math.min(doc.getPageCount() - 1, ins.afterPageNumber - 1))) : null;
    const size = refPage ? refPage.getSize() : {width: 595.28, height: 841.89};
    const w = ins.width || size.width;
    const h = ins.height || size.height;
    const insertIdx = Math.max(0, Math.min(doc.getPageCount(), ins.afterPageNumber));
    const newPage = doc.insertPage(insertIdx, [w, h]);
    if (ins.style === 'lined') {
      const step = 26;
      for (let y = h - 64; y >= 48; y -= step) {
        newPage.drawLine({
          start: {x: 42, y},
          end: {x: w - 42, y},
          thickness: 0.6,
          color: rgb(0.82, 0.85, 0.9),
        });
      }
    }
  }

  const saved = await doc.save({useObjectStreams: true});
  return {
    bytes: new Uint8Array(saved),
    surgicalCount: surgicallyEditedIds.size,
    fallbackOverlayCount,
    encryptedBlocked,
  };
}

export async function applyPdfTextAndOverlayEdits(
  pdfBytes: Uint8Array | ArrayBuffer,
  payload: PdfEditorApplyPayload
): Promise<Uint8Array> {
  const report = await applyPdfTextAndOverlayEditsWithReport(pdfBytes, payload);
  return report.bytes;
}
