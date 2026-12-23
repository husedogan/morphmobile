/**
 * src/engine/pdfAnnotations.ts
 * P3: Native PDF Annotation layer (/Annots) — Highlight, Underline, StrikeOut, Sticky Note (/Text),
 * FreeText, and Ink (freehand strokes), plus listing and removal compatible with Acrobat/Chrome/Foxit.
 */
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFString,
} from 'pdf-lib';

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

function normToPdfPoint(
  nx: number,
  ny: number,
  cb: {x: number; y: number; width: number; height: number},
  rot: number
): [number, number] {
  if (rot === 90) return [cb.x + ny * cb.width, cb.y + nx * cb.height];
  if (rot === 180) return [cb.x + (1 - nx) * cb.width, cb.y + ny * cb.height];
  if (rot === 270) return [cb.x + (1 - ny) * cb.width, cb.y + (1 - nx) * cb.height];
  return [cb.x + nx * cb.width, cb.y + (1 - ny) * cb.height];
}

function normQuadToPdfBox(
  quad: [number, number, number, number],
  page: ReturnType<PDFDocument['getPage']>
): [number, number, number, number] {
  const [nx0, ny0, nx1, ny1] = quad;
  const isNormalized =
    nx0 >= 0 && nx0 <= 1 && ny0 >= 0 && ny0 <= 1 && nx1 >= 0 && nx1 <= 1 && ny1 >= 0 && ny1 <= 1;
  if (!isNormalized) {
    return [Math.min(nx0, nx1), Math.min(ny0, ny1), Math.max(nx0, nx1), Math.max(ny0, ny1)];
  }
  const {cb, rot} = getVisualMetrics(page);
  const a = normToPdfPoint(nx0, ny0, cb, rot);
  const b = normToPdfPoint(nx1, ny1, cb, rot);
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
}

function appendAnnotToDoc(doc: PDFDocument, pageNumber: number, dict: PDFDict): void {
  const idx = Math.max(0, Math.min(doc.getPageCount() - 1, pageNumber - 1));
  const page = doc.getPage(idx);
  const ref = doc.context.register(dict);
  page.node.addAnnot(ref);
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
  const idx = Math.max(0, Math.min(doc.getPageCount() - 1, opts.page - 1));
  const page = doc.getPage(idx);
  const [x0, y0, x1, y1] = normQuadToPdfBox(opts.quad, page);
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
  });
  appendAnnotToDoc(doc, opts.page, dict);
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
  const idx = Math.max(0, Math.min(doc.getPageCount() - 1, opts.page - 1));
  const page = doc.getPage(idx);
  const [px, py] = opts.point;
  const isNorm = px >= 0 && px <= 1 && py >= 0 && py <= 1;
  const {cb, rot} = getVisualMetrics(page);
  const [x, y] = isNorm ? normToPdfPoint(px, py, cb, rot) : [px, py];
  const dict = doc.context.obj({
    Type: 'Annot',
    Subtype: 'Text',
    Rect: [x, Math.max(0, y - 24), x + 24, y],
    Name: opts.icon || 'Comment',
    C: opts.color || [0.98, 0.8, 0.18],
    F: 4,
    T: PDFHexString.fromText(opts.author || 'Morph'),
    Contents: PDFHexString.fromText(opts.text || ''),
    M: PDFString.of(nowPdfDate()),
  });
  appendAnnotToDoc(doc, opts.page, dict);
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
  const idx = Math.max(0, Math.min(doc.getPageCount() - 1, opts.page - 1));
  const page = doc.getPage(idx);
  const [x0, y0, x1, y1] = normQuadToPdfBox(opts.rect, page);
  const fs = Math.max(8, Math.min(36, Math.round(opts.fontSize || 12)));
  const dict = doc.context.obj({
    Type: 'Annot',
    Subtype: 'FreeText',
    Rect: [x0, y0, Math.max(x0 + 24, x1), Math.max(y0 + 18, y1)],
    DA: PDFString.of(`/Helv ${fs} Tf 0 g`),
    Border: [0, 0, 1],
    C: opts.color || [1, 0.98, 0.88],
    F: 4,
    T: PDFHexString.fromText(opts.author || 'Morph'),
    Contents: PDFHexString.fromText(opts.text || ''),
    M: PDFString.of(nowPdfDate()),
  });
  appendAnnotToDoc(doc, opts.page, dict);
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
  const idx = Math.max(0, Math.min(doc.getPageCount() - 1, opts.page - 1));
  const page = doc.getPage(idx);
  const {cb, rot} = getVisualMetrics(page);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const inkList: number[][] = [];

  for (const path of opts.paths || []) {
    if (path.length === 0) continue;
    const flat: number[] = [];
    for (const [rawX, rawY] of path) {
      const isNorm = rawX >= 0 && rawX <= 1 && rawY >= 0 && rawY <= 1;
      const [px, py] = isNorm ? normToPdfPoint(rawX, rawY, cb, rot) : [rawX, rawY];
      flat.push(Number(px.toFixed(2)), Number(py.toFixed(2)));
      if (px < minX) minX = px;
      if (py < minY) minY = py;
      if (px > maxX) maxX = px;
      if (py > maxY) maxY = py;
    }
    if (flat.length >= 2) inkList.push(flat);
  }

  if (inkList.length === 0) {
    return new Uint8Array(await doc.save({useObjectStreams: true}));
  }

  const strokeW = Math.max(1, Math.min(16, opts.width || 2.5));
  const pad = strokeW + 2;
  const dict = doc.context.obj({
    Type: 'Annot',
    Subtype: 'Ink',
    Rect: [minX - pad, minY - pad, maxX + pad, maxY + pad],
    InkList: inkList,
    BS: {Type: 'Border', W: strokeW, S: 'S'},
    C: opts.color,
    F: 4,
    T: PDFHexString.fromText(opts.author || 'Morph'),
    Contents: PDFHexString.fromText(opts.note || ''),
    M: PDFString.of(nowPdfDate()),
  });
  appendAnnotToDoc(doc, opts.page, dict);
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
  const idx = pageNumber - 1;
  if (idx < 0 || idx >= doc.getPageCount()) {
    return new Uint8Array(await doc.save({useObjectStreams: true}));
  }
  const page = doc.getPage(idx);
  const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
  if (annots && annotIndex >= 0 && annotIndex < annots.size()) {
    annots.remove(annotIndex);
  }
  return new Uint8Array(await doc.save({useObjectStreams: true}));
}

/**
 * Applies a batch of new annotations and/or removals in a single pass.
 */
export async function applyPdfAnnotationsBatch(
  pdfBytes: Uint8Array | ArrayBuffer,
  drafts: PdfBatchAnnotationDraft[],
  removals?: Array<{pageNumber: number; annotIndex: number}>
): Promise<Uint8Array> {
  let current = pdfBytes instanceof Uint8Array ? pdfBytes : new Uint8Array(pdfBytes);

  // Process removals in descending index order per page so earlier indices stay valid
  if (removals && removals.length > 0) {
    const sorted = [...removals].sort(
      (a, b) => b.pageNumber - a.pageNumber || b.annotIndex - a.annotIndex
    );
    for (const rem of sorted) {
      current = await removeAnnotation(current, rem.pageNumber, rem.annotIndex);
    }
  }

  for (const d of drafts) {
    if (d.kind === 'Highlight' || d.kind === 'Underline' || d.kind === 'StrikeOut') {
      if (!d.rect) continue;
      current = await addMarkupAnnotation(current, {
        page: d.pageNumber,
        kind: d.kind,
        quad: [d.rect.x, d.rect.y, d.rect.x + d.rect.w, d.rect.y + d.rect.h],
        color: d.color,
        author: d.author,
        note: d.note,
      });
    } else if (d.kind === 'Text') {
      if (!d.point) continue;
      current = await addStickyNote(current, {
        page: d.pageNumber,
        point: [d.point.x, d.point.y],
        author: d.author,
        text: d.note || '',
        icon: d.icon || 'Comment',
        color: d.color,
      });
    } else if (d.kind === 'FreeText') {
      if (!d.rect) continue;
      current = await addFreeTextAnnotation(current, {
        page: d.pageNumber,
        rect: [d.rect.x, d.rect.y, d.rect.x + d.rect.w, d.rect.y + d.rect.h],
        text: d.note || '',
        author: d.author,
        color: d.color,
      });
    } else if (d.kind === 'Ink') {
      if (!d.paths || d.paths.length === 0) continue;
      current = await addInkAnnotation(current, {
        page: d.pageNumber,
        paths: d.paths,
        color: d.color,
        width: d.strokeWidth || 2.5,
        author: d.author,
        note: d.note,
      });
    }
  }

  return current;
}
