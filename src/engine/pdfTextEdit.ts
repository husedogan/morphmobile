/**
 * PDF-11 & Direct PDF Text Editing Engine v2 (beta.22)
 * - Surgical content-stream text editing across page `/Contents` and recursive Form XObjects.
 * - Priority font selection: (1) original PDF font resource, (2) family-matched Standard 14 variants
 *   (Times/Courier/Helvetica + real Bold/Oblique), (3) bundled Unicode TTF (`DejaVuSans.ttf`) with
 *   real PDF `2 Tr` fill+stroke bold and `Tm` shear italic (zero faux double-draw).
 * - Exact baseline/rotation/Tz/fillColor placement from removed operator's `Tm` snapshot.
 * - Single-column paragraph reflow shifting downstream text operators cleanly without touching vector graphics.
 * - Strict fallback policy: never draws opaque cover rects on normal edits unless user explicitly confirms.
 * - Blocks saving encrypted PDFs (`encryptedBlocked: true`).
 * - Preserves shapes, stamps, blank pages, annotations, and form fields 100%.
 */

import {PDFDict, PDFDocument, PDFFont, PDFName, PDFStream, StandardFonts, degrees, rgb} from 'pdf-lib';
import {
  IDENTITY_MATRIX,
  encodeTextWithPdfFont,
  groupCtsOps,
  inspectPdfFontResource,
  invertMatrix,
  isWinAnsiEncodable,
  mulMatrix,
  removeTextOpsInRectDetailed,
  replacePageContent,
  replaceStreamContent,
  scanContentTextOps,
  scanCtsTokens,
  scanPageTextOpsRecursive,
  type ContentTextOp,
  type Matrix,
  type PageStreamUnit,
  type PdfFontResourceInfo,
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
  bgColor: string; // hex #rrggbb or 'transparent'
  textColor: string; // hex #rrggbb
  fontSize: number; // PDF pt
  fontFamily?: 'sans' | 'serif' | 'mono';
  bold?: boolean;
  italic?: boolean;
  isNewBox?: boolean;
  whiteoutOnly?: boolean;
  /** Optional flags so engine preserves original PDF style unless explicitly changed in UI. */
  userModifiedFontSize?: boolean;
  userModifiedColor?: boolean;
  userModifiedStyle?: boolean;
  /** Explicit per-item opt-in to draw opaque fallback cover rectangle when surgical fails. */
  allowFallbackFill?: boolean;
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
  /**
   * Strict fallback policy (B5):
   * - `false` (default): never draw opaque cover rectangle for normal text edits that fail surgical removal.
   * - `true`: user explicitly confirmed visual overlay fallback -> draw cover rect + text for fallback items.
   */
  allowFallbackOverlay?: boolean;
  /** When `true`, skip fallback edits silently while applying all surgical edits. */
  skipFallbackEdits?: boolean;
}

export interface PdfEditorApplyReport {
  bytes: Uint8Array;
  surgicalCount: number;
  fallbackOverlayCount: number;
  fallbackEditIds: string[];
  reflowedCount: number;
  reflowSkippedIds?: string[];
  encryptedBlocked: boolean;
}

export class PdfEncryptedError extends Error {
  readonly encryptedBlocked = true;
  constructor(message = 'Encrypted PDF cannot be edited directly. Unlock/decrypt the PDF first.') {
    super(message);
    this.name = 'PdfEncryptedError';
  }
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

/* ---------------- B1/B2/B3/B4 Helpers: Font Mapping, Raw Stream Emission & Reflow ---------------- */

function pickStandardFontName(
  family: 'sans' | 'serif' | 'mono',
  bold: boolean,
  italic: boolean
): StandardFonts {
  if (family === 'serif') {
    if (bold && italic) return StandardFonts.TimesRomanBoldItalic;
    if (bold) return StandardFonts.TimesRomanBold;
    if (italic) return StandardFonts.TimesRomanItalic;
    return StandardFonts.TimesRoman;
  }
  if (family === 'mono') {
    if (bold && italic) return StandardFonts.CourierBoldOblique;
    if (bold) return StandardFonts.CourierBold;
    if (italic) return StandardFonts.CourierOblique;
    return StandardFonts.Courier;
  }
  if (bold && italic) return StandardFonts.HelveticaBoldOblique;
  if (bold) return StandardFonts.HelveticaBold;
  if (italic) return StandardFonts.HelveticaOblique;
  return StandardFonts.Helvetica;
}

function fmtNum(v: number): string {
  const clean = Number.isFinite(v) ? v : 0;
  return Number(clean.toFixed(4)).toString();
}

/** Ensures a font resource is attached to a Form XObject's `/Resources /Font` dict and returns its name without `/`. */
function attachFontToFormXObject(
  doc: PDFDocument,
  streamUnit: PageStreamUnit,
  fontRef: PDFFont['ref'],
  prefix: string
): string | null {
  if (!streamUnit.streamRef) return null;
  const obj = doc.context.lookup(streamUnit.streamRef);
  if (!(obj instanceof PDFStream)) return null;
  let resDict = obj.dict.lookupMaybe(PDFName.of('Resources'), PDFDict);
  if (!resDict) {
    resDict = streamUnit.resources ? streamUnit.resources.clone(doc.context) : doc.context.obj({});
    obj.dict.set(PDFName.of('Resources'), resDict);
  }
  let fontDict = resDict.lookupMaybe(PDFName.of('Font'), PDFDict);
  if (!fontDict) {
    fontDict = doc.context.obj({});
    resDict.set(PDFName.of('Font'), fontDict);
  }
  // Reuse existing key if same font ref already attached
  for (const [k, v] of fontDict.entries()) {
    if (v === fontRef) return k.toString().replace(/^\//, '');
  }
  let idx = 1;
  while (fontDict.has(PDFName.of(`${prefix}${idx}`))) idx++;
  const key = `${prefix}${idx}`;
  fontDict.set(PDFName.of(key), fontRef);
  streamUnit.resources = resDict;
  return key;
}

interface TextStreamEmissionOpts {
  fontKey: string; // without leading '/'
  encodedLines: string[];
  /** Stream-local unit-scale orientation matrix `[a, b, c, d, x, y]` at baseline of line 0. */
  baseTm: Matrix;
  drawFontSize: number;
  lineStepStream: number;
  tz: number;
  fillColor: [number, number, number];
  /** True when using single-weight Unicode TTF for bold -> emits `2 Tr` + thin stroke width (NO double-draw). */
  syntheticBoldTr: boolean;
  /** True when using single-weight Unicode TTF for italic -> applies slight `Tm` shear. */
  syntheticItalicShear: boolean;
}

/** Builds a clean `q BT ... ET Q` content-stream block placed at exact baseline, rotation, Tz, and color. */
function buildSurgicalTextBlock(opts: TextStreamEmissionOpts): string {
  const [r, g, b] = opts.fillColor;
  const linesOut: string[] = [
    'q',
    `${fmtNum(r)} ${fmtNum(g)} ${fmtNum(b)} rg`,
  ];
  if (opts.syntheticBoldTr) {
    const strokeW = Math.max(0.2, Math.min(2.5, opts.drawFontSize * 0.035));
    linesOut.push(`${fmtNum(r)} ${fmtNum(g)} ${fmtNum(b)} RG`);
    linesOut.push(`${fmtNum(strokeW)} w`);
  }
  linesOut.push('BT');
  linesOut.push(`/${opts.fontKey} ${fmtNum(opts.drawFontSize)} Tf`);
  if (Math.abs(opts.tz - 100) > 0.1) {
    linesOut.push(`${fmtNum(opts.tz)} Tz`);
  }
  if (opts.syntheticBoldTr) {
    linesOut.push('2 Tr');
  }

  for (let i = 0; i < opts.encodedLines.length; i++) {
    const encoded = opts.encodedLines[i];
    if (!encoded) continue;
    let lineTm = mulMatrix(opts.baseTm, [1, 0, 0, 1, 0, -i * opts.lineStepStream]);
    if (opts.syntheticItalicShear) {
      lineTm = mulMatrix(lineTm, [1, 0, 0.21, 1, 0, 0]);
    }
    linesOut.push(
      `${fmtNum(lineTm[0])} ${fmtNum(lineTm[1])} ${fmtNum(lineTm[2])} ${fmtNum(lineTm[3])} ${fmtNum(lineTm[4])} ${fmtNum(lineTm[5])} Tm`
    );
    linesOut.push(`${encoded} Tj`);
  }

  if (opts.syntheticBoldTr) {
    linesOut.push('0 Tr');
  }
  linesOut.push('ET', 'Q');
  return '\n' + linesOut.join('\n') + '\n';
}

/**
 * B4: Simple single-column paragraph reflow inside a single content stream.
 * Shifts downstream text operators in the same horizontal column down by `deltaYPage`
 * until a paragraph break (`gap > lineH * 1.9`) or column change, without touching vector graphics.
 */
function reflowDownstreamTextInStream(
  content: string,
  streamUnit: PageStreamUnit,
  y0Page: number,
  colMinX: number,
  colMaxX: number,
  lineHPage: number,
  deltaYPage: number,
  fontSizePage: number
): {content: string; reflowedLines: number; skippedComplex: boolean} {
  if (deltaYPage <= 0.5) return {content, reflowedLines: 0, skippedComplex: false};

  const remaining = scanContentTextOps(content, {
    initialCtm: streamUnit.ctm,
    owner: streamUnit.owner,
    streamRef: streamUnit.streamRef ?? undefined,
    twoByteFonts: streamUnit.twoByteFonts,
  });
  if (!remaining || remaining.length === 0) {
    return {content, reflowedLines: 0, skippedComplex: false};
  }

  // Group remaining ops visually below y0 into lines by baseline Y
  const below = remaining.filter((op) => op.y < y0Page - fontSizePage * 0.45);
  if (below.length === 0) return {content, reflowedLines: 0, skippedComplex: false};

  // Sort descending Y (top-to-bottom), then ascending X
  below.sort((a, b) => {
    const dy = b.y - a.y;
    if (Math.abs(dy) > fontSizePage * 0.35) return dy;
    return a.x - b.x;
  });

  const visualLines: Array<{y: number; ops: ContentTextOp[]}> = [];
  for (const op of below) {
    const last = visualLines[visualLines.length - 1];
    if (last && Math.abs(last.y - op.y) <= Math.max(fontSizePage, op.fontSize) * 0.38) {
      last.ops.push(op);
    } else {
      visualLines.push({y: op.y, ops: [op]});
    }
  }

  const targetOpStarts = new Set<number>();
  let reflowedLines = 0;
  let prevY = y0Page;
  let skippedComplex = false;

  for (const line of visualLines) {
    const gap = prevY - line.y;
    if (gap > lineHPage * 1.9) {
      // Paragraph break reached
      break;
    }

    const matchingOps = line.ops.filter((op) => {
      const opMinX = op.x;
      const opMaxX = op.x + Math.max(op.approxWidth, op.fontSize);
      const overlap = Math.min(opMaxX, colMaxX + 10) - Math.max(opMinX, colMinX - 10);
      return overlap >= 0;
    });

    if (matchingOps.length === 0) {
      // Line belongs solely to another column -> skip it without advancing prevY
      continue;
    }

    // Check if there's an unrelated column on the same baseline (allowed as long as ops are separate)
    const hasSideColumn = matchingOps.length < line.ops.length;
    if (hasSideColumn) {
      // Ensure side column ops aren't coupled via T*/Td inside the same BT without Tm
      // We handle compensation below; flag complex only if we cannot safely mutate
      const anyNonHoriz = matchingOps.some((op) => {
        const len = Math.hypot(op.tm[0], op.tm[1]) || 1;
        return Math.abs(op.tm[0] / len) < 0.85;
      });
      if (anyNonHoriz) {
        skippedComplex = true;
        break;
      }
    }

    for (const op of matchingOps) {
      targetOpStarts.add(op.start);
    }
    reflowedLines++;
    prevY = line.y;
  }

  if (targetOpStarts.size === 0) {
    return {content, reflowedLines: 0, skippedComplex};
  }

  // Convert deltaYPage into stream-local coordinate delta
  const streamScaleY = Math.hypot(streamUnit.ctm[2], streamUnit.ctm[3]) || 1;
  const deltaYLocal = deltaYPage / streamScaleY;

  // Walk parsed ops in the stream to rewrite positioning ops cleanly without double-shifting
  const tokens = scanCtsTokens(content);
  const ctsOps = groupCtsOps(tokens);
  const patches: Array<{start: number; end: number; text: string}> = [];

  let currentBtShift = 0;
  let pendingPosOpIdx = -1;
  let pendingPosOpKind: 'Tm' | 'Td' | 'TD' | 'T*' | null = null;
  let inBt = false;

  for (let i = 0; i < ctsOps.length; i++) {
    const o = ctsOps[i];
    if (o.op === 'BT') {
      inBt = true;
      currentBtShift = 0;
      pendingPosOpIdx = -1;
      pendingPosOpKind = null;
      continue;
    }
    if (o.op === 'ET') {
      inBt = false;
      currentBtShift = 0;
      pendingPosOpIdx = -1;
      pendingPosOpKind = null;
      continue;
    }
    if (!inBt) continue;

    if (o.op === 'Tm' || o.op === 'Td' || o.op === 'TD' || o.op === 'T*') {
      pendingPosOpIdx = i;
      pendingPosOpKind = o.op;
      if (o.op === 'Tm') {
        // Absolute Tm resets any inherited shift from earlier lines in this BT
        currentBtShift = 0;
      }
      continue;
    }

    if (o.op === 'Tj' || o.op === 'TJ' || o.op === "'" || o.op === '"') {
      const shouldShift = targetOpStarts.has(o.start);
      const isQuote = o.op === "'" || o.op === '"';

      if (shouldShift && currentBtShift === 0) {
        if (isQuote) {
          patches.push({start: o.start, end: o.start, text: `0 ${fmtNum(-deltaYLocal)} Td\n`});
          currentBtShift = deltaYLocal;
        } else if (pendingPosOpIdx >= 0 && pendingPosOpKind === 'Tm') {
          const posOp = ctsOps[pendingPosOpIdx];
          const nums = posOp.operands.filter((t) => t.kind === 'num');
          if (nums.length >= 6) {
            const fTok = nums[nums.length - 1];
            const oldF = parseFloat(fTok.raw);
            if (Number.isFinite(oldF)) {
              patches.push({start: fTok.start, end: fTok.end, text: fmtNum(oldF - deltaYLocal)});
              currentBtShift = deltaYLocal;
            }
          }
        } else if (pendingPosOpIdx >= 0 && pendingPosOpKind === 'Td') {
          const posOp = ctsOps[pendingPosOpIdx];
          const nums = posOp.operands.filter((t) => t.kind === 'num');
          if (nums.length >= 2) {
            const tyTok = nums[nums.length - 1];
            const oldTy = parseFloat(tyTok.raw);
            if (Number.isFinite(oldTy)) {
              patches.push({start: tyTok.start, end: tyTok.end, text: fmtNum(oldTy - deltaYLocal)});
              currentBtShift = deltaYLocal;
            }
          }
        } else if (pendingPosOpIdx >= 0 && (pendingPosOpKind === 'TD' || pendingPosOpKind === 'T*')) {
          const posOp = ctsOps[pendingPosOpIdx];
          patches.push({start: posOp.start, end: posOp.start, text: `0 ${fmtNum(-deltaYLocal)} Td\n`});
          currentBtShift = deltaYLocal;
        } else {
          patches.push({start: o.start, end: o.start, text: `0 ${fmtNum(-deltaYLocal)} Td\n`});
          currentBtShift = deltaYLocal;
        }
      } else if (!shouldShift && currentBtShift !== 0) {
        // Compensate back up for non-target lines inside the same BT block that didn't reset via Tm
        const anchorIdx = isQuote ? -1 : pendingPosOpIdx;
        const insertAt = anchorIdx >= 0 ? ctsOps[anchorIdx].start : o.start;
        patches.push({start: insertAt, end: insertAt, text: `0 ${fmtNum(currentBtShift)} Td\n`});
        currentBtShift = 0;
      }

      pendingPosOpIdx = -1;
      pendingPosOpKind = null;
    }
  }

  if (patches.length === 0) {
    return {content, reflowedLines: 0, skippedComplex: true};
  }

  let out = content;
  for (const p of [...patches].sort((a, b) => b.start - a.start)) {
    out = out.slice(0, p.start) + p.text + out.slice(p.end);
  }
  return {content: out, reflowedLines, skippedComplex};
}

/**
 * Applies PDF-11/v2 text edits (with recursive surgical content-stream removal, original font or
 * family-matched Standard 14 / Unicode TTF placement, real bold/italic, single-column reflow,
 * strict fallback confirmation policy, and encrypted PDF protection), whiteouts, vector shapes,
 * stamps/images, and blank/lined note pages onto original PDF vector bytes.
 */
export async function applyPdfTextAndOverlayEditsWithReport(
  pdfBytes: Uint8Array | ArrayBuffer,
  payload: PdfEditorApplyPayload
): Promise<PdfEditorApplyReport> {
  const doc = await PDFDocument.load(pdfBytes, {ignoreEncryption: true});
  if (doc.isEncrypted) {
    return {
      bytes: new Uint8Array(0),
      surgicalCount: 0,
      fallbackOverlayCount: 0,
      fallbackEditIds: [],
      reflowedCount: 0,
      encryptedBlocked: true,
    };
  }

  // Lazy font caches (never load missing TTF files; only bundled public/fonts/DejaVuSans.ttf + Standard 14)
  const stdFontCache = new Map<StandardFonts, PDFFont>();
  const getStdFont = async (name: StandardFonts): Promise<PDFFont> => {
    const cached = stdFontCache.get(name);
    if (cached) return cached;
    const f = await doc.embedFont(name);
    stdFontCache.set(name, f);
    return f;
  };

  let unicodeFont: PDFFont | null = null;
  let unicodeTried = false;
  const getUnicodeFont = async (): Promise<PDFFont | null> => {
    if (unicodeTried) return unicodeFont;
    unicodeTried = true;
    try {
      const [{default: fontkit}, {loadBundledUnicodeTtf}] = await Promise.all([
        import('@pdf-lib/fontkit'),
        import('./pdfProExtras'),
      ]);
      const ttfBytes = await loadBundledUnicodeTtf();
      if (ttfBytes && ttfBytes.length > 0) {
        doc.registerFontkit(fontkit);
        unicodeFont = await doc.embedFont(ttfBytes, {subset: true});
      }
    } catch {
      unicodeFont = null;
    }
    return unicodeFont;
  };

  const toAsciiSafe = async (raw: string): Promise<string> => {
    try {
      const {toAsciiSafePdfText} = await import('./pdfProExtras');
      return toAsciiSafePdfText(raw);
    } catch {
      return raw.replace(/[^\x20-\x7E]/g, '?');
    }
  };

  /** Picks a family-matched embedded font (Standard 14 for WinAnsi, DejaVuSans.ttf for Unicode). */
  const pickEmbeddedFont = async (
    text: string,
    family: 'sans' | 'serif' | 'mono',
    bold: boolean,
    italic: boolean
  ): Promise<{
    font: PDFFont;
    text: string;
    syntheticBoldTr: boolean;
    syntheticItalicShear: boolean;
  }> => {
    if (isWinAnsiEncodable(text)) {
      const stdName = pickStandardFontName(family, bold, italic);
      return {
        font: await getStdFont(stdName),
        text,
        syntheticBoldTr: false,
        syntheticItalicShear: false,
      };
    }
    const uni = await getUnicodeFont();
    if (uni) {
      return {
        font: uni,
        text,
        syntheticBoldTr: bold,
        syntheticItalicShear: italic,
      };
    }
    // Last-resort fallback only if bundled TTF unavailable
    const stdName = pickStandardFontName(family, bold, italic);
    return {
      font: await getStdFont(stdName),
      text: await toAsciiSafe(text),
      syntheticBoldTr: false,
      syntheticItalicShear: false,
    };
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

  // Group normal text edits by page for surgical content-stream processing
  const surgicalByPage = new Map<number, PdfTextEditItem[]>();
  for (const edit of payload.textEdits || []) {
    if (edit.whiteoutOnly || edit.isNewBox) continue;
    if ((edit.newText || '').trim() === (edit.originalText || '').trim()) continue;
    const list = surgicalByPage.get(edit.pageNumber) || [];
    list.push(edit);
    surgicalByPage.set(edit.pageNumber, list);
  }

  const surgicallyEditedIds = new Set<string>();
  const fallbackEditIds: string[] = [];
  const reflowSkippedIds: string[] = [];
  let reflowedCount = 0;

  for (const [pageNumber, pageEdits] of surgicalByPage) {
    const pageIdx = pageNumber - 1;
    if (pageIdx < 0 || pageIdx >= doc.getPageCount()) continue;
    const page = doc.getPage(pageIdx);
    const {cb, rot, visW} = getPageVisualMetrics(page);
    const scanned = scanPageTextOpsRecursive(doc, pageIdx);

    if (!scanned.supported || scanned.streams.length === 0) {
      for (const edit of pageEdits) fallbackEditIds.push(edit.id);
      continue;
    }

    // Track mutable stream contents keyed by stream identity
    const streamStateMap = new Map<string, {unit: PageStreamUnit; content: string; dirty: boolean}>();
    for (const unit of scanned.streams) {
      const key = unit.isFormXObject && unit.streamRef ? unit.streamRef.toString() : 'page';
      if (!streamStateMap.has(key)) {
        streamStateMap.set(key, {unit, content: unit.content, dirty: false});
      }
    }

    // Also store newly attached fonts for Form XObjects to apply after stream replacement
    const deferredFormFonts: Array<{unit: PageStreamUnit; fontRef: PDFFont['ref']; key: string}> = [];

    for (const edit of pageEdits) {
      const a = visualToPdfPoint(edit.rect.x, edit.rect.y, cb, rot);
      const b = visualToPdfPoint(edit.rect.x + edit.rect.w, edit.rect.y + edit.rect.h, cb, rot);
      const box: PdfRectBox = {
        x0: Math.min(a.x, b.x),
        y0: Math.min(a.y, b.y),
        x1: Math.max(a.x, b.x),
        y1: Math.max(a.y, b.y),
      };

      // Find & strip matching text ops across all streams (page + Form XObjects)
      let primaryStreamEntry: {unit: PageStreamUnit; content: string; dirty: boolean} | null = null;
      const allRemoved: ContentTextOp[] = [];

      for (const unit of scanned.streams) {
        const key = unit.isFormXObject && unit.streamRef ? unit.streamRef.toString() : 'page';
        const stateEntry = streamStateMap.get(key)!;
        const res = removeTextOpsInRectDetailed(stateEntry.content, box, {
          initialCtm: unit.ctm,
          owner: unit.owner,
          streamRef: unit.streamRef ?? undefined,
          twoByteFonts: unit.twoByteFonts,
        });
        if (res.removed.length > 0) {
          stateEntry.content = res.content;
          stateEntry.dirty = true;
          if (!primaryStreamEntry) primaryStreamEntry = stateEntry;
          allRemoved.push(...res.removed);
        }
      }

      if (allRemoved.length === 0 || !primaryStreamEntry) {
        fallbackEditIds.push(edit.id);
        continue;
      }

      surgicallyEditedIds.add(edit.id);

      const newText = edit.newText.trim();
      if (newText.length === 0) {
        // Surgical deletion (blank replacement) -> nothing to draw!
        continue;
      }

      // Pick leftmost/first op along baseline direction as exact style & position anchor
      const dirRef = allRemoved[0];
      const dirLen = Math.hypot(dirRef.tm[0], dirRef.tm[1]) || 1;
      const ux = dirRef.tm[0] / dirLen;
      const uy = dirRef.tm[1] / dirLen;
      const sortedRemoved = [...allRemoved].sort(
        (o1, o2) => (o1.x * ux + o1.y * uy) - (o2.x * ux + o2.y * uy)
      );
      const anchor = sortedRemoved[0];

      // Inspect original font resource for Priority 1 encoding + family/bold/italic inheritance
      const origFontInfo: PdfFontResourceInfo | null = anchor.fontKey
        ? inspectPdfFontResource(doc, primaryStreamEntry.unit.resources, anchor.fontKey)
        : null;

      const family: 'sans' | 'serif' | 'mono' =
        origFontInfo?.family ?? edit.fontFamily ?? 'sans';
      const bold = edit.userModifiedStyle
        ? Boolean(edit.bold)
        : (edit.bold ?? origFontInfo?.bold ?? false);
      const italic = edit.userModifiedStyle
        ? Boolean(edit.italic)
        : (edit.italic ?? origFontInfo?.italic ?? false);

      // B3: Exact font size (preserve original unless user explicitly changed it)
      const effectiveFontSize = edit.userModifiedFontSize
        ? Math.max(6, Math.min(96, edit.fontSize || anchor.fontSize))
        : Math.max(6, Math.min(96, anchor.fontSize));

      // B3: Exact fill color (preserve original unless user explicitly changed it)
      const effectiveFillColor: [number, number, number] = edit.userModifiedColor
        ? hexToRgbTuple(edit.textColor, anchor.fillColor)
        : anchor.fillColor;

      // B3: Compute stream-local unit-orientation base matrix from anchor.tm
      const invStreamCtm = invertMatrix(primaryStreamEntry.unit.ctm) ?? IDENTITY_MATRIX;
      const streamTm = mulMatrix(invStreamCtm, anchor.tm);
      const sx = Math.hypot(streamTm[0], streamTm[1]) || 1;
      const sy = Math.hypot(streamTm[2], streamTm[3]) || sx;
      const baseTm: Matrix = [
        streamTm[0] / sx,
        streamTm[1] / sx,
        streamTm[2] / sy,
        streamTm[3] / sy,
        streamTm[4],
        streamTm[5],
      ];
      const streamCtmScaleY = Math.hypot(primaryStreamEntry.unit.ctm[2], primaryStreamEntry.unit.ctm[3]) || 1;
      const drawFontSize = effectiveFontSize / streamCtmScaleY;

      // Determine line height for wrapping & reflow
      const lineHPage =
        anchor.tl > effectiveFontSize * 0.9 && anchor.tl < effectiveFontSize * 2.5
          ? anchor.tl * streamCtmScaleY
          : effectiveFontSize * 1.22;
      const lineStepStream = lineHPage / streamCtmScaleY;

      // Determine available wrapping width along the text box
      const boxW = Math.max(16, edit.rect.w * visW);

      // Priority 1: Attempt original PDF font resource if style matches & all glyphs encode
      const styleMatchesOrig =
        origFontInfo != null &&
        !origFontInfo.isType3 &&
        Boolean(bold) === Boolean(origFontInfo.bold) &&
        Boolean(italic) === Boolean(origFontInfo.italic);

      let emittedBlock: string | null = null;
      let wrappedLineCount = 1;

      if (styleMatchesOrig && origFontInfo) {
        const tzFactor = (anchor.tz || 100) / 100;
        // Measure width with family-matched font proxy so line wrapping is accurate
        const measureProxy = await getStdFont(pickStandardFontName(family, bold, italic));
        const wrapped = wrapTextToWidth(newText, boxW, (s) => {
          try {
            if (isWinAnsiEncodable(s)) {
              return measureProxy.widthOfTextAtSize(s, effectiveFontSize) * tzFactor;
            }
          } catch {
            // fall through to heuristic
          }
          return s.length * effectiveFontSize * 0.54 * tzFactor;
        });

        const encodedLines: string[] = [];
        let allEncoded = true;
        for (const line of wrapped) {
          if (!line) {
            encodedLines.push('');
            continue;
          }
          const enc = encodeTextWithPdfFont(
            doc,
            primaryStreamEntry.unit.resources,
            anchor.fontKey,
            line
          );
          if (enc === null) {
            allEncoded = false;
            break;
          }
          encodedLines.push(enc);
        }

        if (allEncoded) {
          wrappedLineCount = wrapped.length;
          emittedBlock = buildSurgicalTextBlock({
            fontKey: anchor.fontKey.replace(/^\//, ''),
            encodedLines,
            baseTm,
            drawFontSize,
            lineStepStream,
            tz: anchor.tz || 100,
            fillColor: effectiveFillColor,
            syntheticBoldTr: false,
            syntheticItalicShear: false,
          });
        }
      }

      // Priority 2 / 3: Family-matched Standard 14 (WinAnsi) or bundled Unicode TTF (DejaVuSans.ttf)
      if (!emittedBlock) {
        const picked = await pickEmbeddedFont(newText, family, bold, italic);
        const tzFactor = (anchor.tz || 100) / 100;
        const wrapped = wrapTextToWidth(picked.text, boxW, (s) => {
          try {
            return picked.font.widthOfTextAtSize(s, effectiveFontSize) * tzFactor;
          } catch {
            return s.length * effectiveFontSize * 0.54 * tzFactor;
          }
        });
        wrappedLineCount = wrapped.length;

        const encodedLines = wrapped.map((line) =>
          line ? picked.font.encodeText(line).toString() : ''
        );

        let attachedKey: string;
        if (primaryStreamEntry.unit.isFormXObject && primaryStreamEntry.unit.streamRef) {
          attachedKey =
            attachFontToFormXObject(doc, primaryStreamEntry.unit, picked.font.ref, 'MorphF') ??
            page.node.newFontDictionary('MorphF', picked.font.ref).toString().replace(/^\//, '');
          deferredFormFonts.push({
            unit: primaryStreamEntry.unit,
            fontRef: picked.font.ref,
            key: attachedKey,
          });
        } else {
          attachedKey = page.node
            .newFontDictionary('MorphF', picked.font.ref)
            .toString()
            .replace(/^\//, '');
        }

        emittedBlock = buildSurgicalTextBlock({
          fontKey: attachedKey,
          encodedLines,
          baseTm,
          drawFontSize,
          lineStepStream,
          tz: anchor.tz || 100,
          fillColor: effectiveFillColor,
          syntheticBoldTr: picked.syntheticBoldTr,
          syntheticItalicShear: picked.syntheticItalicShear,
        });
      }

      // B4: Reflow downstream lines in the same column BEFORE appending our new text block
      if (wrappedLineCount > 1 && Math.abs(ux) > 0.85) {
        const deltaLines = wrappedLineCount - 1;
        const deltaYPage = deltaLines * lineHPage;
        const colMinX = Math.min(anchor.x, box.x0);
        const colMaxX = Math.max(
          ...sortedRemoved.map((o) => o.x + o.approxWidth),
          box.x1
        );
        const reflow = reflowDownstreamTextInStream(
          primaryStreamEntry.content,
          primaryStreamEntry.unit,
          anchor.y,
          colMinX,
          colMaxX,
          lineHPage,
          deltaYPage,
          effectiveFontSize
        );
        primaryStreamEntry.content = reflow.content;
        reflowedCount += reflow.reflowedLines;
        if (reflow.skippedComplex) {
          reflowSkippedIds.push(edit.id);
        }
      }

      // Append emitted surgical text block into the exact owner stream (page or Form XObject)
      primaryStreamEntry.content += emittedBlock;
      primaryStreamEntry.dirty = true;
    }

    // Write back modified streams (Form XObjects & page /Contents)
    for (const entry of streamStateMap.values()) {
      if (!entry.dirty) continue;
      if (entry.unit.isFormXObject && entry.unit.streamRef) {
        replaceStreamContent(doc, entry.unit.streamRef, entry.content);
      } else {
        replacePageContent(doc, pageIdx, entry.content);
      }
    }

    // Re-ensure Form XObject font attachments survive stream replacement
    for (const df of deferredFormFonts) {
      if (df.unit.streamRef) {
        const obj = doc.context.lookup(df.unit.streamRef);
        if (obj instanceof PDFStream) {
          let resDict = obj.dict.lookupMaybe(PDFName.of('Resources'), PDFDict);
          if (!resDict) {
            resDict = doc.context.obj({});
            obj.dict.set(PDFName.of('Resources'), resDict);
          }
          let fontDict = resDict.lookupMaybe(PDFName.of('Font'), PDFDict);
          if (!fontDict) {
            fontDict = doc.context.obj({});
            resDict.set(PDFName.of('Font'), fontDict);
          }
          if (!fontDict.has(PDFName.of(df.key))) {
            fontDict.set(PDFName.of(df.key), df.fontRef);
          }
        }
      }
    }
  }

  // 1. Apply non-surgical text edits (whiteouts, new text boxes, and explicitly confirmed fallbacks)
  for (const edit of payload.textEdits || []) {
    const pageIdx = edit.pageNumber - 1;
    if (pageIdx < 0 || pageIdx >= doc.getPageCount()) continue;
    if (surgicallyEditedIds.has(edit.id)) continue;
    if (!edit.whiteoutOnly && !edit.isNewBox && (edit.newText || '').trim() === (edit.originalText || '').trim()) {
      continue;
    }

    const isNormalFallback = !edit.whiteoutOnly && !edit.isNewBox;
    if (isNormalFallback) {
      if (payload.skipFallbackEdits) continue;
      const allowFallback = Boolean(payload.allowFallbackOverlay || edit.allowFallbackFill);
      if (!allowFallback) {
        // Strict B5 policy: never draw opaque cover rectangle without explicit confirmation
        continue;
      }
    }

    const page = doc.getPage(pageIdx);
    const {cb, rot, visW: pw, visH: ph} = getPageVisualMetrics(page);

    const boxX = Math.max(0, edit.rect.x * pw);
    const boxYTop = Math.max(0, edit.rect.y * ph);
    const boxW = Math.max(10, edit.rect.w * pw);
    const boxH = Math.max(10, edit.rect.h * ph);

    const hasTextToDraw = !edit.whiteoutOnly && edit.newText.trim().length > 0;
    const fontSize = Math.max(6, Math.min(96, edit.fontSize || 12));
    const lineStep = fontSize * 1.22;

    const picked = hasTextToDraw
      ? await pickEmbeddedFont(
          edit.newText,
          edit.fontFamily ?? 'sans',
          Boolean(edit.bold),
          Boolean(edit.italic)
        )
      : null;

    const lines =
      hasTextToDraw && picked
        ? wrapTextToWidth(picked.text, boxW, (s) => picked.font.widthOfTextAtSize(s, fontSize))
        : [];

    const bgHeight = Math.max(boxH + 3, lines.length > 0 ? lines.length * lineStep + 4 : boxH + 3);
    const bgLeft = Math.max(0, boxX - 1.5);
    const bgWidth = Math.min(pw - bgLeft, boxW + 3);
    const bgTop = Math.max(0, boxYTop - 1.5);
    const bgClampedH = Math.min(ph - bgTop, bgHeight);

    // Draw opaque cover rectangle ONLY for whiteoutOnly, explicit fallback confirmation, or filled newBox
    const shouldDrawBg =
      Boolean(edit.whiteoutOnly) ||
      (isNormalFallback && Boolean(payload.allowFallbackOverlay || edit.allowFallbackFill)) ||
      (Boolean(edit.isNewBox) && Boolean(edit.bgColor && edit.bgColor !== 'transparent' && edit.allowFallbackFill));

    if (shouldDrawBg) {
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

    if (hasTextToDraw && picked) {
      const [tr, tg, tb] = hexToRgbTuple(edit.textColor, [0.07, 0.09, 0.15]);
      // Use raw stream emission for single-weight TTF bold (`2 Tr`) / italic (`Tm` shear) so zero double-draw occurs
      if (picked.syntheticBoldTr || picked.syntheticItalicShear) {
        const fontKey = page.node
          .newFontDictionary('MorphF', picked.font.ref)
          .toString()
          .replace(/^\//, '');
        const rad = (rot * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const pt0 = visualToPdfPoint(boxX / pw, (boxYTop + fontSize * 0.88) / ph, cb, rot);
        const baseTm: Matrix = [cos, sin, -sin, cos, pt0.x, pt0.y];
        const encodedLines = lines.map((l) => (l ? picked.font.encodeText(l).toString() : ''));
        const block = buildSurgicalTextBlock({
          fontKey,
          encodedLines,
          baseTm,
          drawFontSize: fontSize,
          lineStepStream: lineStep,
          tz: 100,
          fillColor: [tr, tg, tb],
          syntheticBoldTr: picked.syntheticBoldTr,
          syntheticItalicShear: picked.syntheticItalicShear,
        });
        const extraStream = doc.context.flateStream(new TextEncoder().encode(block));
        const extraRef = doc.context.register(extraStream);
        page.node.addContentStream(extraRef);
      } else {
        let cursorTop = boxYTop + fontSize * 0.88;
        for (const line of lines) {
          if (cursorTop > ph - 4) break;
          if (line.length > 0) {
            const pt = visualToPdfPoint(boxX / pw, cursorTop / ph, cb, rot);
            page.drawText(line, {
              x: pt.x,
              y: pt.y,
              size: fontSize,
              font: picked.font,
              rotate: degrees(rot),
              color: rgb(tr, tg, tb),
            });
          }
          cursorTop += lineStep;
        }
      }
    }
  }

  // 2. Apply vector shapes (rect, circle, line, arrow) — untouched behavior (B7)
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

  // 3. Apply stamps (ready stamps + date + image/logo overlays) — untouched behavior (B7)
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
      const pickedStamp = await pickEmbeddedFont(rawText, 'sans', true, false);
      const text = pickedStamp.text;
      let fontSize = Math.max(9, Math.min(24, sh * 0.44));
      let tw = pickedStamp.font.widthOfTextAtSize(text, fontSize);
      const maxInnerW = Math.max(12, sw - 12);
      if (tw > maxInnerW && tw > 0) {
        fontSize = Math.max(6, fontSize * (maxInnerW / tw));
        tw = pickedStamp.font.widthOfTextAtSize(text, fontSize);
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
        font: pickedStamp.font,
        rotate: degrees(rot),
        color: rgb(cr, cg, cbCol),
        opacity: stamp.opacity ?? 0.9,
      });
    }
  }

  // 4. Insert blank or lined note pages (sorted descending so indices don't shift earlier inserts) — untouched (B7)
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
    fallbackOverlayCount: fallbackEditIds.length,
    fallbackEditIds,
    reflowedCount,
    ...(reflowSkippedIds.length > 0 ? {reflowSkippedIds} : {}),
    encryptedBlocked: false,
  };
}

export async function applyPdfTextAndOverlayEdits(
  pdfBytes: Uint8Array | ArrayBuffer,
  payload: PdfEditorApplyPayload
): Promise<Uint8Array> {
  const report = await applyPdfTextAndOverlayEditsWithReport(pdfBytes, payload);
  if (report.encryptedBlocked) {
    throw new PdfEncryptedError();
  }
  return report.bytes;
}

/* ---------------- C5: Pure Snapshot-Based Undo Helpers ---------------- */

export type PdfTextUndoEntry =
  | {kind: 'text'; id: string; prev: PdfTextEditItem | null}
  | {kind: 'shape' | 'stamp' | 'blank' | 'annot' | 'form'; id: string};

/**
 * Commits a text edit while pushing a snapshot of the previous edit state (`prev: PdfTextEditItem | null`)
 * onto the undo stack so repeated edits to the same line undo step-by-step instead of deleting the edit.
 */
export function commitTextEditWithHistory(
  edits: PdfTextEditItem[],
  undoStack: PdfTextUndoEntry[],
  nextEdit: PdfTextEditItem
): {edits: PdfTextEditItem[]; undoStack: PdfTextUndoEntry[]} {
  const existing = edits.find((e) => e.id === nextEdit.id) ?? null;
  const prevSnapshot: PdfTextEditItem | null = existing
    ? {...existing, rect: {...existing.rect}}
    : null;
  const nextEdits = existing
    ? edits.map((e) => (e.id === nextEdit.id ? nextEdit : e))
    : [...edits, nextEdit];
  const nextUndo: PdfTextUndoEntry[] = [
    ...undoStack,
    {kind: 'text' as const, id: nextEdit.id, prev: prevSnapshot},
  ].slice(-100);
  return {edits: nextEdits, undoStack: nextUndo};
}

/**
 * Pops the top entry from the undo stack; if it is a `'text'` entry, restores its `prev` snapshot
 * (or removes the edit when `prev === null`).
 */
export function undoLastTextEditSnapshot(
  edits: PdfTextEditItem[],
  undoStack: PdfTextUndoEntry[]
): {edits: PdfTextEditItem[]; undoStack: PdfTextUndoEntry[]; popped: PdfTextUndoEntry | null} {
  if (undoStack.length === 0) {
    return {edits, undoStack, popped: null};
  }
  const popped = undoStack[undoStack.length - 1];
  const nextUndo = undoStack.slice(0, -1);
  if (popped.kind !== 'text') {
    return {edits, undoStack: nextUndo, popped};
  }
  if (popped.prev) {
    const exists = edits.some((e) => e.id === popped.id);
    const nextEdits = exists
      ? edits.map((e) => (e.id === popped.id ? popped.prev! : e))
      : [...edits, popped.prev];
    return {edits: nextEdits, undoStack: nextUndo, popped};
  }
  return {
    edits: edits.filter((e) => e.id !== popped.id),
    undoStack: nextUndo,
    popped,
  };
}

