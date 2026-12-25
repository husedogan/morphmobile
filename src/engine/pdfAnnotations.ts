/**
 * src/engine/pdfAnnotations.ts
 * P3: Native PDF Annotation layer (/Annots) — Highlight, Underline, StrikeOut, Sticky Note (/Text),
 * FreeText, and Ink (freehand strokes), plus listing and removal compatible with Acrobat/Chrome/Foxit.
 */
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFFont,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRef,
  PDFString,
  StandardFonts,
} from 'pdf-lib';
import {isWinAnsiEncodable} from './pdfContentEdit';

export type PdfMarkupKind = 'Highlight' | 'Underline' | 'StrikeOut';
export type PdfAnnotKind = PdfMarkupKind | 'Text' | 'FreeText' | 'Ink';

export interface PdfAnnotationEntry {
  index: number;
  pageNumber: number; // 1-based
  subtype: string;
  rect: [number, number, number, number]; // PDF points [x0, y0, x1, y1]
  author: string;
  contents: string;
  modifiedAt: string;
  color: [number, number, number];
}

export interface PdfBatchAnnotationDraft {
  id: string;
  pageNumber: number; // 1-based
  kind: PdfAnnotKind;
  /** Normalized 0..1 top-left box for Highlight/Underline/StrikeOut/FreeText */
  rect?: {x: number; y: number; w: number; h: number};
  /** Normalized 0..1 top-left point for Sticky Note */
  point?: {x: number; y: number};
  /** Normalized 0..1 top-left polyline paths for Ink */
  paths?: Array<Array<[number, number]>>;
  color: [number, number, number];
  author: string;
  note?: string;
  icon?: 'Comment' | 'Note';
  strokeWidth?: number;
}

interface DocAnnotFontCache {
  helv?: PDFFont;
  unicode?: PDFFont | null;
  unicodeTried?: boolean;
}

function nowPdfDate(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  const tzOffsetMin = -d.getTimezoneOffset();
  const sign = tzOffsetMin >= 0 ? '+' : '-';
  const absMin = Math.abs(tzOffsetMin);
  const tzH = p(Math.floor(absMin / 60));
  const tzM = p(absMin % 60);
  return `D:${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}${sign}${tzH}'${tzM}'`;
}

function decodePdfTextValue(obj: unknown): string {
  if (!obj) return '';
  if (obj instanceof PDFHexString) {
    try {
      return obj.decodeText();
    } catch {
      return obj.asString();
    }
  }
  if (obj instanceof PDFString) {
    try {
      return obj.decodeText();
    } catch {
      return obj.asString();
    }
  }
  return String(obj);
}

function getVisualMetrics(page: ReturnType<PDFDocument['getPage']>) {
  const rawSize = page.getSize();
  const rawCb = page.getCropBox();
  const cb = {
    x: Number.isFinite(rawCb.x) ? rawCb.x : 0,
    y: Number.isFinite(rawCb.y) ? rawCb.y : 0,
    width: rawCb.width > 0 ? rawCb.width : rawSize.width,
    height: rawCb.height > 0 ? rawCb.height : rawSize.height,
  };
  const rot = ((page.getRotation().angle % 360) + 360) % 360;
  return {cb, rot};
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function fmtPt(v: number): string {
  const n = Number.isFinite(v) ? v : 0;
  return Number(n.toFixed(2)).toString();
}

function latin1Bytes(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
  return out;
}

/**
 * K-8: Determines coordinate space at the whole-annotation level rather than per-point.
 * Slight touch-drag overshoots (e.g. -0.05..1.05) stay in normalized space and are clamped to [0, 1].
 */
function areCoordsNormalized(values: number[]): boolean {
  if (values.length === 0) return false;
  return values.every((v) => Number.isFinite(v) && v >= -0.15 && v <= 1.15);
}

function normToPdfPoint(
  nx: number,
  ny: number,
  cb: {x: number; y: number; width: number; height: number},
  rot: number
): [number, number] {
  const cx = clamp01(nx);
  const cy = clamp01(ny);
  if (rot === 90) return [cb.x + cy * cb.width, cb.y + cx * cb.height];
  if (rot === 180) return [cb.x + (1 - cx) * cb.width, cb.y + cy * cb.height];
  if (rot === 270) return [cb.x + (1 - cy) * cb.width, cb.y + (1 - cx) * cb.height];
  return [cb.x + cx * cb.width, cb.y + (1 - cy) * cb.height];
}

function normQuadToPdfBox(
  quad: [number, number, number, number],
  page: ReturnType<PDFDocument['getPage']>
): [number, number, number, number] {
  const [nx0, ny0, nx1, ny1] = quad;
  if (!areCoordsNormalized([nx0, ny0, nx1, ny1])) {
    return [Math.min(nx0, nx1), Math.min(ny0, ny1), Math.max(nx0, nx1), Math.max(ny0, ny1)];
  }
  const {cb, rot} = getVisualMetrics(page);
  const a = normToPdfPoint(nx0, ny0, cb, rot);
  const b = normToPdfPoint(nx1, ny1, cb, rot);
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
}

/** K-7: Registers a Form XObject normal appearance stream (`/AP << /N ref >>`) for Preview/QuickLook/Acrobat compatibility. */
function registerAppearanceStream(
  doc: PDFDocument,
  bbox: [number, number, number, number],
  streamContent: string,
  resourcesDict?: PDFDict
): PDFRef {
  const res = resourcesDict ?? doc.context.obj({});
  const stream = doc.context.flateStream(latin1Bytes(streamContent), {
    Type: PDFName.of('XObject'),
    Subtype: PDFName.of('Form'),
    FormType: PDFNumber.of(1),
    BBox: doc.context.obj(bbox),
    Resources: res,
  });
  return doc.context.register(stream);
}

/** K-7: Ensures `/AcroForm /DR /Font /<key>` is registered on the document catalog for FreeText `/DA`. */
function registerAcroFormDrFont(doc: PDFDocument, key: string, fontRef: PDFRef): void {
  let acro = doc.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
  if (!acro) {
    acro = doc.context.obj({Fields: []});
    doc.catalog.set(PDFName.of('AcroForm'), doc.context.register(acro));
  }
  let dr = acro.lookupMaybe(PDFName.of('DR'), PDFDict);
  if (!dr) {
    dr = doc.context.obj({});
    acro.set(PDFName.of('DR'), dr);
  }
  let fonts = dr.lookupMaybe(PDFName.of('Font'), PDFDict);
  if (!fonts) {
    fonts = doc.context.obj({});
    dr.set(PDFName.of('Font'), fonts);
  }
  if (!fonts.has(PDFName.of(key))) {
    fonts.set(PDFName.of(key), fontRef);
  }
}

async function resolveFreeTextFont(
  doc: PDFDocument,
  text: string,
  cache: DocAnnotFontCache
): Promise<{font: PDFFont; fontKey: string; safeText: string}> {
  if (!cache.helv) {
    cache.helv = await doc.embedFont(StandardFonts.Helvetica);
    registerAcroFormDrFont(doc, 'Helv', cache.helv.ref);
  }
  if (isWinAnsiEncodable(text)) {
    return {font: cache.helv, fontKey: 'Helv', safeText: text};
  }
  if (!cache.unicodeTried) {
    cache.unicodeTried = true;
    try {
      const [{default: fontkit}, {loadBundledUnicodeTtf}] = await Promise.all([
        import('@pdf-lib/fontkit'),
        import('./pdfProExtras'),
      ]);
      const ttfBytes = await loadBundledUnicodeTtf();
      if (ttfBytes && ttfBytes.length > 0) {
        doc.registerFontkit(fontkit);
        cache.unicode = await doc.embedFont(ttfBytes, {subset: true});
        registerAcroFormDrFont(doc, 'MorphFT', cache.unicode.ref);
      }
    } catch {
      cache.unicode = null;
    }
  }
  if (cache.unicode) {
    return {font: cache.unicode, fontKey: 'MorphFT', safeText: text};
  }
  const {toAsciiSafePdfText} = await import('./pdfProExtras');
  return {font: cache.helv, fontKey: 'Helv', safeText: toAsciiSafePdfText(text)};
}

function appendAnnotToDoc(doc: PDFDocument, pageNumber: number, dict: PDFDict): void {
  const idx = Math.max(0, Math.min(doc.getPageCount() - 1, pageNumber - 1));
  const page = doc.getPage(idx);
  const ref = doc.context.register(dict);
  page.node.addAnnot(ref);
}

function addMarkupToDoc(
  doc: PDFDocument,
  opts: {
    page: number;
    kind: PdfMarkupKind;
    quad: [number, number, number, number];
    color: [number, number, number];
    author: string;
    note?: string;
  }
): void {
  const idx = Math.max(0, Math.min(doc.getPageCount() - 1, opts.page - 1));
  const page = doc.getPage(idx);
  const [x0, y0, x1, y1] = normQuadToPdfBox(opts.quad, page);
  const w = Math.max(2, x1 - x0);
  const h = Math.max(2, y1 - y0);
  const [r, g, b] = opts.color;
  const rS = fmtPt(r);
  const gS = fmtPt(g);
  const bS = fmtPt(b);

  let apStreamStr: string;
  let apRes: PDFDict | undefined;
  if (opts.kind === 'Highlight') {
    const gsDict = doc.context.obj({
      Type: PDFName.of('ExtGState'),
      ca: PDFNumber.of(0.35),
      CA: PDFNumber.of(0.35),
      BM: PDFName.of('Multiply'),
    });
    apRes = doc.context.obj({ExtGState: doc.context.obj({GS0: gsDict})});
    apStreamStr = `q /GS0 gs ${rS} ${gS} ${bS} rg 0 0 ${fmtPt(w)} ${fmtPt(h)} re f Q\n`;
  } else if (opts.kind === 'Underline') {
    apStreamStr = `q ${rS} ${gS} ${bS} RG 1.2 w 0 1.2 m ${fmtPt(w)} 1.2 l S Q\n`;
  } else {
    const midY = fmtPt(h * 0.5);
    apStreamStr = `q ${rS} ${gS} ${bS} RG 1.2 w 0 ${midY} m ${fmtPt(w)} ${midY} l S Q\n`;
  }
  const apRef = registerAppearanceStream(doc, [0, 0, w, h], apStreamStr, apRes);

  const dict = doc.context.obj({
    Type: 'Annot',
    Subtype: opts.kind,
    Rect: [x0, y0, x1, y1],
    QuadPoints: [x0, y1, x1, y1, x0, y0, x1, y0],
    C: opts.color,
    CA: opts.kind === 'Highlight' ? 0.35 : 0.95,
    F: 4,
    T: PDFHexString.fromText(opts.author || 'Morph'),
    Contents: PDFHexString.fromText(opts.note || ''),
    M: PDFString.of(nowPdfDate()),
    AP: doc.context.obj({N: apRef}),
  });
  appendAnnotToDoc(doc, opts.page, dict);
}

function addStickyNoteToDoc(
  doc: PDFDocument,
  opts: {
    page: number;
    point: [number, number];
    author: string;
    text: string;
    icon?: 'Comment' | 'Note';
    color?: [number, number, number];
  }
): void {
  const idx = Math.max(0, Math.min(doc.getPageCount() - 1, opts.page - 1));
  const page = doc.getPage(idx);
  const [px, py] = opts.point;
  const {cb, rot} = getVisualMetrics(page);
  const [x, y] = areCoordsNormalized([px, py]) ? normToPdfPoint(px, py, cb, rot) : [px, py];
  const color: [number, number, number] = opts.color || [0.98, 0.8, 0.18];
  const [r, g, b] = color;

  const apStreamStr = [
    'q',
    `${fmtPt(r)} ${fmtPt(g)} ${fmtPt(b)} rg`,
    '0.25 0.25 0.25 RG 1 w',
    '2 2 20 20 re B',
    '6 15 m 18 15 l 6 10 m 15 10 l S',
    'Q',
  ].join('\n') + '\n';
  const apRef = registerAppearanceStream(doc, [0, 0, 24, 24], apStreamStr);

  const dict = doc.context.obj({
    Type: 'Annot',
    Subtype: 'Text',
    Rect: [x, Math.max(0, y - 24), x + 24, y],
    Name: opts.icon || 'Comment',
    C: color,
    F: 4,
    T: PDFHexString.fromText(opts.author || 'Morph'),
    Contents: PDFHexString.fromText(opts.text || ''),
    M: PDFString.of(nowPdfDate()),
    AP: doc.context.obj({N: apRef}),
  });
  appendAnnotToDoc(doc, opts.page, dict);
}

async function addFreeTextToDoc(
  doc: PDFDocument,
  opts: {
    page: number;
    rect: [number, number, number, number];
    text: string;
    author?: string;
    color?: [number, number, number];
    fontSize?: number;
  },
  fontCache: DocAnnotFontCache
): Promise<void> {
  const idx = Math.max(0, Math.min(doc.getPageCount() - 1, opts.page - 1));
  const page = doc.getPage(idx);
  const [x0, y0, x1, y1] = normQuadToPdfBox(opts.rect, page);
  const rectX1 = Math.max(x0 + 24, x1);
  const rectY1 = Math.max(y0 + 18, y1);
  const w = rectX1 - x0;
  const h = rectY1 - y0;
  const fs = Math.max(8, Math.min(36, Math.round(opts.fontSize || 12)));
  const bgColor: [number, number, number] = opts.color || [1, 0.98, 0.88];
  const [r, g, b] = bgColor;

  const {font, fontKey, safeText} = await resolveFreeTextFont(doc, opts.text || '', fontCache);
  const pad = 4;
  const maxTextW = Math.max(12, w - pad * 2);
  const rawLines = safeText.split(/\r?\n/);
  const wrapped: string[] = [];
  for (const para of rawLines) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      wrapped.push('');
      continue;
    }
    let line = '';
    for (const word of words) {
      const cand = line ? `${line} ${word}` : word;
      let fits = true;
      try {
        fits = font.widthOfTextAtSize(cand, fs) <= maxTextW;
      } catch {
        fits = cand.length * fs * 0.55 <= maxTextW;
      }
      if (!line || fits) {
        line = cand;
      } else {
        wrapped.push(line);
        line = word;
      }
    }
    if (line) wrapped.push(line);
  }

  const lineH = fs * 1.2;
  const apOps: string[] = [
    'q',
    `${fmtPt(r)} ${fmtPt(g)} ${fmtPt(b)} rg`,
    '0.35 0.38 0.44 RG 0.8 w',
    `0.4 0.4 ${fmtPt(Math.max(1, w - 0.8))} ${fmtPt(Math.max(1, h - 0.8))} re B`,
    'BT',
    `/${fontKey} ${fs} Tf`,
    '0 0 0 rg',
  ];
  let cursorY = h - pad - fs * 0.88;
  for (const ln of wrapped) {
    if (cursorY < pad * 0.5) break;
    if (ln) {
      const encoded = font.encodeText(ln).toString();
      apOps.push(`1 0 0 1 ${fmtPt(pad)} ${fmtPt(cursorY)} Tm`, `${encoded} Tj`);
    }
    cursorY -= lineH;
  }
  apOps.push('ET', 'Q');

  const apRes = doc.context.obj({Font: doc.context.obj({[fontKey]: font.ref})});
  const apRef = registerAppearanceStream(doc, [0, 0, w, h], apOps.join('\n') + '\n', apRes);

  const dict = doc.context.obj({
    Type: 'Annot',
    Subtype: 'FreeText',
    Rect: [x0, y0, rectX1, rectY1],
    DA: PDFString.of(`/${fontKey} ${fs} Tf 0 g`),
    Border: [0, 0, 1],
    C: bgColor,
    F: 4,
    T: PDFHexString.fromText(opts.author || 'Morph'),
    Contents: PDFHexString.fromText(opts.text || ''),
    M: PDFString.of(nowPdfDate()),
    AP: doc.context.obj({N: apRef}),
  });
  appendAnnotToDoc(doc, opts.page, dict);
}

function addInkToDoc(
  doc: PDFDocument,
  opts: {
    page: number;
    paths: Array<Array<[number, number]>>;
    color: [number, number, number];
    width?: number;
    author?: string;
    note?: string;
  }
): void {
  const idx = Math.max(0, Math.min(doc.getPageCount() - 1, opts.page - 1));
  const page = doc.getPage(idx);
  const {cb, rot} = getVisualMetrics(page);

  // K-8: Decide coordinate space once across ALL points in the Ink annotation
  const allScalars: number[] = [];
  for (const path of opts.paths || []) {
    for (const [rx, ry] of path) {
      allScalars.push(rx, ry);
    }
  }
  const isAllNorm = areCoordsNormalized(allScalars);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const inkList: number[][] = [];

  for (const path of opts.paths || []) {
    if (path.length === 0) continue;
    const flat: number[] = [];
    for (const [rawX, rawY] of path) {
      const [px, py] = isAllNorm ? normToPdfPoint(rawX, rawY, cb, rot) : [rawX, rawY];
      flat.push(Number(px.toFixed(2)), Number(py.toFixed(2)));
      if (px < minX) minX = px;
      if (py < minY) minY = py;
      if (px > maxX) maxX = px;
      if (py > maxY) maxY = py;
    }
    if (flat.length >= 2) inkList.push(flat);
  }

  if (inkList.length === 0) return;

  const strokeW = Math.max(1, Math.min(16, opts.width || 2.5));
  const pad = strokeW + 2;
  const rect: [number, number, number, number] = [minX - pad, minY - pad, maxX + pad, maxY + pad];
  const [r, g, b] = opts.color;

  // K-7: Normal appearance Form XObject drawing the exact Ink polylines
  const apLines: string[] = ['q', `${fmtPt(r)} ${fmtPt(g)} ${fmtPt(b)} RG ${fmtPt(strokeW)} w 1 J 1 j`];
  for (const flat of inkList) {
    if (flat.length < 2) continue;
    apLines.push(`${fmtPt(flat[0])} ${fmtPt(flat[1])} m`);
    if (flat.length === 2) {
      apLines.push(`${fmtPt(flat[0] + 0.1)} ${fmtPt(flat[1])} l`);
    } else {
      for (let i = 2; i + 1 < flat.length; i += 2) {
        apLines.push(`${fmtPt(flat[i])} ${fmtPt(flat[i + 1])} l`);
      }
    }
    apLines.push('S');
  }
  apLines.push('Q');
  const apRef = registerAppearanceStream(doc, rect, apLines.join('\n') + '\n');

  const dict = doc.context.obj({
    Type: 'Annot',
    Subtype: 'Ink',
    Rect: rect,
    InkList: inkList,
    BS: {Type: 'Border', W: strokeW, S: 'S'},
    C: opts.color,
    F: 4,
    T: PDFHexString.fromText(opts.author || 'Morph'),
    Contents: PDFHexString.fromText(opts.note || ''),
    M: PDFString.of(nowPdfDate()),
    AP: doc.context.obj({N: apRef}),
  });
  appendAnnotToDoc(doc, opts.page, dict);
}

function removeAnnotFromDoc(doc: PDFDocument, pageNumber: number, annotIndex: number): void {
  const idx = pageNumber - 1;
  if (idx < 0 || idx >= doc.getPageCount()) return;
  const page = doc.getPage(idx);
  const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
  if (annots && annotIndex >= 0 && annotIndex < annots.size()) {
    annots.remove(annotIndex);
  }
}

/**
 * Adds a Highlight, Underline, or StrikeOut markup annotation to the given 1-based page.
 * `quad` accepts either normalized 0..1 [x0, y0, x1, y1] (top-left) or raw PDF point coords.
 */
export async function addMarkupAnnotation(
  pdfBytes: Uint8Array | ArrayBuffer,
  opts: {
    page: number;
    kind: PdfMarkupKind;
    quad: [number, number, number, number];
    color: [number, number, number];
    author: string;
    note?: string;
  }
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes, {ignoreEncryption: true});
  addMarkupToDoc(doc, opts);
  return new Uint8Array(await doc.save({useObjectStreams: true}));
}

/**
 * Adds a Sticky Note (`/Subtype /Text`) annotation at a normalized (0..1) or PDF-point coordinate.
 */
export async function addStickyNote(
  pdfBytes: Uint8Array | ArrayBuffer,
  opts: {
    page: number;
    point: [number, number];
    author: string;
    text: string;
    icon?: 'Comment' | 'Note';
    color?: [number, number, number];
  }
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes, {ignoreEncryption: true});
  addStickyNoteToDoc(doc, opts);
  return new Uint8Array(await doc.save({useObjectStreams: true}));
}

/**
 * Adds a `/Subtype /FreeText` annotation box onto the given 1-based page.
 */
export async function addFreeTextAnnotation(
  pdfBytes: Uint8Array | ArrayBuffer,
  opts: {
    page: number;
    rect: [number, number, number, number];
    text: string;
    author?: string;
    color?: [number, number, number];
    fontSize?: number;
  }
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes, {ignoreEncryption: true});
  await addFreeTextToDoc(doc, opts, {});
  return new Uint8Array(await doc.save({useObjectStreams: true}));
}

/**
 * Adds a `/Subtype /Ink` freehand drawing annotation onto the given 1-based page.
 */
export async function addInkAnnotation(
  pdfBytes: Uint8Array | ArrayBuffer,
  opts: {
    page: number;
    paths: Array<Array<[number, number]>>;
    color: [number, number, number];
    width?: number;
    author?: string;
    note?: string;
  }
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes, {ignoreEncryption: true});
  addInkToDoc(doc, opts);
  return new Uint8Array(await doc.save({useObjectStreams: true}));
}

/**
 * Lists user-visible PDF annotations across all pages (or a single 1-based page).
 */
export async function listAnnotations(
  pdfBytes: Uint8Array | ArrayBuffer,
  pageFilter?: number
): Promise<PdfAnnotationEntry[]> {
  const doc = await PDFDocument.load(pdfBytes, {ignoreEncryption: true});
  const out: PdfAnnotationEntry[] = [];
  const total = doc.getPageCount();
  const start = pageFilter ? Math.max(1, Math.min(total, pageFilter)) : 1;
  const end = pageFilter ? start : total;

  for (let p = start; p <= end; p++) {
    const page = doc.getPage(p - 1);
    const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    if (!annots) continue;
    for (let i = 0; i < annots.size(); i++) {
      const dict = annots.lookupMaybe(i, PDFDict);
      if (!dict) continue;
      const subtypeObj = dict.lookup(PDFName.of('Subtype'));
      const subtype = subtypeObj instanceof PDFName ? subtypeObj.decodeText() : '';
      // Skip form widgets & links in comment listings
      if (!subtype || subtype === 'Widget' || subtype === 'Link') continue;

      const rectArr = dict.lookupMaybe(PDFName.of('Rect'), PDFArray);
      const rect: [number, number, number, number] = [0, 0, 0, 0];
      if (rectArr && rectArr.size() >= 4) {
        for (let r = 0; r < 4; r++) {
          const num = rectArr.lookupMaybe(r, PDFNumber);
          rect[r] = num ? num.asNumber() : 0;
        }
      }

      const colorArr = dict.lookupMaybe(PDFName.of('C'), PDFArray);
      const color: [number, number, number] = [0.98, 0.8, 0.18];
      if (colorArr && colorArr.size() >= 3) {
        for (let c = 0; c < 3; c++) {
          const num = colorArr.lookupMaybe(c, PDFNumber);
          color[c] = num ? num.asNumber() : color[c];
        }
      }

      out.push({
        index: i,
        pageNumber: p,
        subtype,
        rect,
        author: decodePdfTextValue(dict.lookup(PDFName.of('T'))),
        contents: decodePdfTextValue(dict.lookup(PDFName.of('Contents'))),
        modifiedAt: decodePdfTextValue(dict.lookup(PDFName.of('M'))),
        color,
      });
    }
  }
  return out;
}

/**
 * Removes an annotation by its 1-based page number and `/Annots` array index.
 */
export async function removeAnnotation(
  pdfBytes: Uint8Array | ArrayBuffer,
  pageNumber: number,
  annotIndex: number
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes, {ignoreEncryption: true});
  removeAnnotFromDoc(doc, pageNumber, annotIndex);
  return new Uint8Array(await doc.save({useObjectStreams: true}));
}

/**
 * O-9: Applies a batch of new annotations and/or removals in a true single load + single save pass.
 */
export async function applyPdfAnnotationsBatch(
  pdfBytes: Uint8Array | ArrayBuffer,
  drafts: PdfBatchAnnotationDraft[],
  removals?: Array<{pageNumber: number; annotIndex: number}>
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes, {ignoreEncryption: true});
  const fontCache: DocAnnotFontCache = {};

  // Process removals in descending index order per page so earlier indices stay valid
  if (removals && removals.length > 0) {
    const sorted = [...removals].sort(
      (a, b) => b.pageNumber - a.pageNumber || b.annotIndex - a.annotIndex
    );
    for (const rem of sorted) {
      removeAnnotFromDoc(doc, rem.pageNumber, rem.annotIndex);
    }
  }

  for (const d of drafts) {
    if (d.kind === 'Highlight' || d.kind === 'Underline' || d.kind === 'StrikeOut') {
      if (!d.rect) continue;
      addMarkupToDoc(doc, {
        page: d.pageNumber,
        kind: d.kind,
        quad: [d.rect.x, d.rect.y, d.rect.x + d.rect.w, d.rect.y + d.rect.h],
        color: d.color,
        author: d.author,
        note: d.note,
      });
    } else if (d.kind === 'Text') {
      if (!d.point) continue;
      addStickyNoteToDoc(doc, {
        page: d.pageNumber,
        point: [d.point.x, d.point.y],
        author: d.author,
        text: d.note || '',
        icon: d.icon || 'Comment',
        color: d.color,
      });
    } else if (d.kind === 'FreeText') {
      if (!d.rect) continue;
      await addFreeTextToDoc(
        doc,
        {
          page: d.pageNumber,
          rect: [d.rect.x, d.rect.y, d.rect.x + d.rect.w, d.rect.y + d.rect.h],
          text: d.note || '',
          author: d.author,
          color: d.color,
        },
        fontCache
      );
    } else if (d.kind === 'Ink') {
      if (!d.paths || d.paths.length === 0) continue;
      addInkToDoc(doc, {
        page: d.pageNumber,
        paths: d.paths,
        color: d.color,
        width: d.strokeWidth || 2.5,
        author: d.author,
        note: d.note,
      });
    }
  }

  return new Uint8Array(await doc.save({useObjectStreams: true}));
}
