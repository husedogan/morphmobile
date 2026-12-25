/**
 * PDF-01, PDF-02, PDF-04, PDF-05, PDF-06, N-08:
 * Modular PDF post-processing engine (safe text-stripping redaction, auto/manual crop,
 * Bates numbering, header/footer, metadata edit, file attachments, visual/text compare,
 * and A4 saddle-stitch booklet imposition). Zero new npm packages.
 */

import {PDFArray, PDFDocument, PDFName, PDFDict, PDFStream, PDFRawStream, PDFNumber, PDFString, PDFHexString, StandardFonts, decodePDFRawStream, degrees, rgb} from 'pdf-lib';
import type {PdfRectBox} from './pdfContentEdit';

function decodeAnyStream(stream: PDFStream): Uint8Array {
  if (stream instanceof PDFRawStream) return decodePDFRawStream(stream).decode();
  const raw = {dict: stream.dict, contents: stream.getContents()} as PDFRawStream;
  return decodePDFRawStream(raw).decode();
}

/** O-16: Strips Info dictionary & catalog XMP /Metadata in-place while preserving /Outlines, /AcroForm, and /EmbeddedFiles. */
export async function stripPdfMetadataBytes(pdfBytes: Uint8Array | ArrayBuffer): Promise<Uint8Array> {
  const src = await PDFDocument.load(pdfBytes, {ignoreEncryption: true});
  src.setTitle('');
  src.setAuthor('');
  src.setSubject('');
  src.setKeywords([]);
  src.setCreator('');
  src.setProducer('');
  src.catalog.delete(PDFName.of('Metadata'));
  return new Uint8Array(await src.save({useObjectStreams: true}));
}

/* ---------------- PDF-02 + P2: Safe Vector-First Text-Stripping Redaction ---------------- */

export interface RedactionBox {
  x: number; // 0..1 from left
  y: number; // 0..1 from top
  w: number; // 0..1
  h: number; // 0..1
}

export interface SafeRedactionOptions {
  /**
   * 'vector' (default): strips underlying text operators inside redacted boxes via content-stream surgery
   * (including Form XObjects and pages with inline images) and draws opaque redaction boxes without
   * rasterizing the page; automatically falls back per-page to `renderPageToPng` if the page is encrypted
   * or has a genuinely unreadable/corrupt stream.
   * 'raster': rasterizes ONLY redacted pages to PNG via `renderPageToPng` while untouched pages stay vector.
   */
  mode?: 'vector' | 'raster';
  /** Optional fill color for vector redaction boxes (default black #000000). */
  fillColor?: 'black' | 'white';
  /**
   * Callback to rasterize a redacted page to PNG when `mode === 'raster'` or as automatic fallback
   * when vector surgery cannot strip a page's content stream.
   */
  renderPageToPng?: (pageNumber: number, redactions: RedactionBox[]) => Promise<Uint8Array>;
}

function visualToPdfPointForRedact(
  nx: number,
  ny: number,
  cb: {x: number; y: number; width: number; height: number},
  rot: number
): {x: number; y: number} {
  if (rot === 90) return {x: cb.x + ny * cb.width, y: cb.y + nx * cb.height};
  if (rot === 180) return {x: cb.x + (1 - nx) * cb.width, y: cb.y + ny * cb.height};
  if (rot === 270) return {x: cb.x + (1 - ny) * cb.width, y: cb.y + (1 - nx) * cb.height};
  return {x: cb.x + nx * cb.width, y: cb.y + (1 - ny) * cb.height};
}

export async function burnRedactionsSafely(
  pdfBytes: Uint8Array | ArrayBuffer,
  boxesByPage: Record<number, RedactionBox[]>,
  options?: SafeRedactionOptions
): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(pdfBytes, {ignoreEncryption: true});
  const totalPages = srcDoc.getPageCount();
  const redactedPages = new Set(
    Object.entries(boxesByPage)
      .filter(([, boxes]) => Array.isArray(boxes) && boxes.length > 0)
      .map(([p]) => Number(p))
  );

  if (redactedPages.size === 0) return srcDoc.save();

  const mode = options?.mode ?? (options?.renderPageToPng ? 'raster' : 'vector');
  const fillRgb = options?.fillColor === 'white' ? rgb(1, 1, 1) : rgb(0, 0, 0);
  const pagesNeedingRaster = new Set<number>();

  if (mode === 'raster') {
    for (const p of redactedPages) {
      if (p >= 1 && p <= totalPages) pagesNeedingRaster.add(p);
    }
  } else {
    // Vector-first redaction: strip text operators inside boxes and draw opaque redaction rectangles
    const {redactTextInRects} = await import('./pdfContentEdit');
    for (const p of redactedPages) {
      if (p < 1 || p > totalPages) continue;
      const page = srcDoc.getPage(p - 1);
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

      const boxes = boxesByPage[p] || [];
      const pdfRects: PdfRectBox[] = boxes.map((box) => {
        const a = visualToPdfPointForRedact(box.x, box.y, cb, rot);
        const b = visualToPdfPointForRedact(box.x + box.w, box.y + box.h, cb, rot);
        return {
          x0: Math.min(a.x, b.x),
          y0: Math.min(a.y, b.y),
          x1: Math.max(a.x, b.x),
          y1: Math.max(a.y, b.y),
        };
      });

      const res = redactTextInRects(srcDoc, p - 1, pdfRects);
      if (!res.supported) {
        if (options?.renderPageToPng) {
          pagesNeedingRaster.add(p);
          continue;
        }
        // K-9: Fail closed — never silently draw an opaque box over intact selectable text!
        throw new Error(
          `Safe redaction aborted on page ${p}: content stream cannot be stripped cleanly in vector mode and no raster fallback (renderPageToPng) was provided.`
        );
      }

      for (const box of boxes) {
        const bl = visualToPdfPointForRedact(box.x, box.y + box.h, cb, rot);
        page.drawRectangle({
          x: bl.x,
          y: bl.y,
          width: Math.max(2, box.w * visW),
          height: Math.max(2, box.h * visH),
          rotate: degrees(rot),
          color: fillRgb,
          opacity: 1,
        });
      }
    }
  }

  // Only rasterize pages explicitly in 'raster' mode or where vector surgery was unsupported
  if (pagesNeedingRaster.size > 0 && options?.renderPageToPng) {
    const outDoc = await PDFDocument.create();
    for (let p = 1; p <= totalPages; p++) {
      if (pagesNeedingRaster.has(p)) {
        const srcPage = srcDoc.getPage(p - 1);
        const {width: rawW, height: rawH} = srcPage.getSize();
        const rot = ((srcPage.getRotation().angle % 360) + 360) % 360;
        const width = rot === 90 || rot === 270 ? rawH : rawW;
        const height = rot === 90 || rot === 270 ? rawW : rawH;
        const pngBytes = await options.renderPageToPng(p, boxesByPage[p] || []);
        const img = await outDoc.embedPng(pngBytes);
        const newPage = outDoc.addPage([width, height]);
        newPage.drawImage(img, {x: 0, y: 0, width, height});
      } else {
        const [copied] = await outDoc.copyPages(srcDoc, [p - 1]);
        outDoc.addPage(copied);
      }
    }
    return outDoc.save({useObjectStreams: true});
  }

  return srcDoc.save({useObjectStreams: true});
}

/* ---------------- PDF-04: Crop, Bates Numbering & Header/Footer ---------------- */

export async function cropPdfPages(
  pdfBytes: Uint8Array | ArrayBuffer,
  marginsPt: {top: number; right: number; bottom: number; left: number},
  pageNumbers?: number[]
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes, {ignoreEncryption: true});
  const count = doc.getPageCount();
  const targets =
    pageNumbers && pageNumbers.length > 0
      ? pageNumbers.filter((n) => n >= 1 && n <= count)
      : Array.from({length: count}, (_, i) => i + 1);

  for (const p of targets) {
    const page = doc.getPage(p - 1);
    const cb = page.getCropBox();
    const originX = Number.isFinite(cb.x) ? cb.x : 0;
    const originY = Number.isFinite(cb.y) ? cb.y : 0;
    const width = cb.width || page.getSize().width;
    const height = cb.height || page.getSize().height;
    const left = Math.max(0, Math.min(width * 0.4, marginsPt.left));
    const right = Math.max(0, Math.min(width * 0.4, marginsPt.right));
    const bottom = Math.max(0, Math.min(height * 0.4, marginsPt.bottom));
    const top = Math.max(0, Math.min(height * 0.4, marginsPt.top));
    const newW = Math.max(36, width - left - right);
    const newH = Math.max(36, height - top - bottom);
    page.setCropBox(originX + left, originY + bottom, newW, newH);
  }
  return doc.save({useObjectStreams: true});
}

export interface BatesOptions {
  prefix: string;
  start?: number;
  digits?: number;
  position?: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';
  fontSize?: number;
}

async function embedOptionalUnicodeFont(
  doc: PDFDocument,
  fallback: StandardFonts,
  needsUnicode: boolean
): Promise<{font: Awaited<ReturnType<typeof doc.embedFont>>; isUnicode: boolean}> {
  if (needsUnicode) {
    try {
      const [{default: fontkit}, {loadBundledUnicodeTtf}] = await Promise.all([
        import('@pdf-lib/fontkit'),
        import('./pdfProExtras'),
      ]);
      const ttfBytes = await loadBundledUnicodeTtf();
      if (ttfBytes && ttfBytes.length > 0) {
        doc.registerFontkit(fontkit);
        return {font: await doc.embedFont(ttfBytes, {subset: true}), isUnicode: true};
      }
    } catch {
      // Fall back to StandardFonts + transliteration
    }
  }
  return {font: await doc.embedFont(fallback), isUnicode: false};
}

function transliterateForWinAnsi(text: string): string {
  const map: Record<string, string> = {
    ğ: 'g', Ğ: 'G', ü: 'u', Ü: 'U', ş: 's', Ş: 'S',
    ı: 'i', İ: 'I', ö: 'o', Ö: 'O', ç: 'c', Ç: 'C',
  };
  return text.replace(/[^\x20-\x7E]/g, (ch) => map[ch] ?? '');
}

function getPageVisualBox(page: ReturnType<PDFDocument['getPage']>) {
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
}

export async function addBatesNumbers(
  pdfBytes: Uint8Array | ArrayBuffer,
  opts: BatesOptions
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes, {ignoreEncryption: true});
  const rawPrefix = opts.prefix || 'DOC-';
  const needsUnicode = /[^\x20-\x7E]/.test(rawPrefix);
  const {font, isUnicode} = await embedOptionalUnicodeFont(doc, StandardFonts.HelveticaBold, needsUnicode);
  const start = Math.max(0, Math.floor(opts.start ?? 1));
  const digits = Math.max(2, Math.min(10, Math.floor(opts.digits ?? 6)));
  const fontSize = Math.max(7, Math.min(20, opts.fontSize ?? 10));
  const pos = opts.position ?? 'bottom-right';
  const prefix = isUnicode ? rawPrefix : transliterateForWinAnsi(rawPrefix);

  const pages = doc.getPages();
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    // O-13: Respect CropBox origin & page rotation
    const {cb, rot, visW, visH} = getPageVisualBox(page);
    const label = `${prefix}${String(start + i).padStart(digits, '0')}`;
    const tw = font.widthOfTextAtSize(label, fontSize);
    const vx = pos.endsWith('right') ? Math.max(18, visW - tw - 24) : 24;
    const vyTop = pos.startsWith('top') ? Math.min(visH - 18, 24) : Math.max(18, visH - 18);
    const pt = visualToPdfPointForRedact(vx / Math.max(1, visW), vyTop / Math.max(1, visH), cb, rot);
    page.drawText(label, {
      x: pt.x,
      y: pt.y,
      size: fontSize,
      font,
      rotate: degrees(rot),
      color: rgb(0.15, 0.18, 0.24),
    });
  }
  return doc.save({useObjectStreams: true});
}

export interface HeaderFooterOptions {
  header?: string;
  footer?: string;
  pageStart?: number;
  fontSize?: number;
}

export async function addPdfHeaderFooter(
  pdfBytes: Uint8Array | ArrayBuffer,
  opts: HeaderFooterOptions
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes, {ignoreEncryption: true});
  const needsUnicode = /[^\x20-\x7E]/.test(`${opts.header || ''}${opts.footer || ''}`);
  const {font, isUnicode} = await embedOptionalUnicodeFont(doc, StandardFonts.Helvetica, needsUnicode);
  const fontSize = Math.max(7, Math.min(18, opts.fontSize ?? 9.5));
  const start = Math.max(1, Math.floor(opts.pageStart ?? 1));
  const pages = doc.getPages();
  const total = pages.length;

  const format = (tpl: string, num: number) => {
    const substituted = tpl
      .replace(/\{page\}/gi, String(num))
      .replace(/\{total\}/gi, String(total));
    return isUnicode ? substituted : transliterateForWinAnsi(substituted);
  };

  for (let i = 0; i < total; i++) {
    const page = pages[i];
    // O-13: Respect CropBox origin & page rotation
    const {cb, rot, visW, visH} = getPageVisualBox(page);
    const pageNum = start + i;
    if (opts.header?.trim()) {
      const txt = format(opts.header.trim(), pageNum);
      const tw = font.widthOfTextAtSize(txt, fontSize);
      const vx = Math.max(20, (visW - tw) / 2);
      const vyTop = Math.min(visH - 16, 22);
      const pt = visualToPdfPointForRedact(vx / Math.max(1, visW), vyTop / Math.max(1, visH), cb, rot);
      page.drawText(txt, {
        x: pt.x,
        y: pt.y,
        size: fontSize,
        font,
        rotate: degrees(rot),
        color: rgb(0.32, 0.36, 0.42),
      });
    }
    if (opts.footer?.trim()) {
      const txt = format(opts.footer.trim(), pageNum);
      const tw = font.widthOfTextAtSize(txt, fontSize);
      const vx = Math.max(20, (visW - tw) / 2);
      const vyTop = Math.max(16, visH - 16);
      const pt = visualToPdfPointForRedact(vx / Math.max(1, visW), vyTop / Math.max(1, visH), cb, rot);
      page.drawText(txt, {
        x: pt.x,
        y: pt.y,
        size: fontSize,
        font,
        rotate: degrees(rot),
        color: rgb(0.32, 0.36, 0.42),
      });
    }
  }
  return doc.save({useObjectStreams: true});
}

/* ---------------- PDF-05: Metadata Read & Edit ---------------- */

export interface PdfMetadataInfo {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
  pageCount: number;
}

export async function getPdfMetadata(pdfBytes: Uint8Array | ArrayBuffer): Promise<PdfMetadataInfo> {
  const doc = await PDFDocument.load(pdfBytes, {ignoreEncryption: true});
  return {
    title: doc.getTitle() || '',
    author: doc.getAuthor() || '',
    subject: doc.getSubject() || '',
    keywords: doc.getKeywords() || '',
    creator: doc.getCreator() || '',
    producer: doc.getProducer() || '',
    pageCount: doc.getPageCount(),
  };
}

export async function setPdfMetadata(
  pdfBytes: Uint8Array | ArrayBuffer,
  patch: Partial<Omit<PdfMetadataInfo, 'pageCount'>> & {language?: string}
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes, {ignoreEncryption: true});
  if (patch.title !== undefined) doc.setTitle(patch.title);
  if (patch.author !== undefined) doc.setAuthor(patch.author);
  if (patch.subject !== undefined) doc.setSubject(patch.subject);
  if (patch.keywords !== undefined) {
    doc.setKeywords(
      patch.keywords
        .split(/[,;]+/)
        .map((k) => k.trim())
        .filter(Boolean)
    );
  }
  if (patch.creator !== undefined) doc.setCreator(patch.creator);
  if (patch.producer !== undefined) doc.setProducer(patch.producer);
  if (patch.language !== undefined) doc.setLanguage(patch.language);
  doc.setModificationDate(new Date());
  return doc.save({useObjectStreams: true});
}

/* ---------------- PDF-06: File Attachments ---------------- */

export interface PdfAttachmentEntry {
  name: string;
  bytes: Uint8Array;
  mimeType?: string;
}

export async function attachFilesToPdf(
  pdfBytes: Uint8Array | ArrayBuffer,
  files: PdfAttachmentEntry[]
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes, {ignoreEncryption: true});
  for (const f of files) {
    await doc.attach(f.bytes, f.name, {
      mimeType: f.mimeType || 'application/octet-stream',
      description: f.name,
      creationDate: new Date(),
      modificationDate: new Date(),
    });
  }
  return doc.save({useObjectStreams: true});
}

export async function listPdfAttachments(
  pdfBytes: Uint8Array | ArrayBuffer
): Promise<Array<{name: string; size: number}>> {
  const doc = await PDFDocument.load(pdfBytes, {ignoreEncryption: true});
  const catalog = doc.catalog;
  const namesDict = catalog.lookupMaybe(PDFName.of('Names'), PDFDict);
  if (!namesDict) return [];
  const embedded = namesDict.lookupMaybe(PDFName.of('EmbeddedFiles'), PDFDict);
  if (!embedded) return [];

  const out: Array<{name: string; size: number}> = [];
  const visited = new Set<PDFDict>();

  const collectNode = (node: PDFDict, depth = 0) => {
    if (depth > 32 || visited.has(node)) return;
    visited.add(node);

    const namesArr = node.lookupMaybe(PDFName.of('Names'), PDFArray);
    if (namesArr) {
      for (let i = 0; i + 1 < namesArr.size(); i += 2) {
        const rawKey = doc.context.lookup(namesArr.get(i));
        const fileSpec = doc.context.lookupMaybe(namesArr.get(i + 1), PDFDict);
        let name =
          rawKey instanceof PDFHexString || rawKey instanceof PDFString
            ? rawKey.decodeText().trim()
            : rawKey
              ? String(rawKey).replace(/^\(|\)$/g, '').trim()
              : '';
        if (!name && fileSpec) {
          const uf = fileSpec.lookup(PDFName.of('UF')) ?? fileSpec.lookup(PDFName.of('F'));
          if (uf instanceof PDFHexString || uf instanceof PDFString) {
            name = uf.decodeText().trim();
          }
        }
        if (!name) name = `attachment-${out.length + 1}`;
        let size = 0;
        if (fileSpec) {
          const ef = fileSpec.lookupMaybe(PDFName.of('EF'), PDFDict);
          const stream = ef?.lookupMaybe(PDFName.of('F'), PDFStream) ?? ef?.lookupMaybe(PDFName.of('UF'), PDFStream);
          if (stream) {
            const params = stream.dict.lookupMaybe(PDFName.of('Params'), PDFDict);
            const paramSize = params?.lookupMaybe(PDFName.of('Size'), PDFNumber);
            size = paramSize ? paramSize.asNumber() : stream.getContents().length;
          }
        }
        out.push({name, size});
      }
    }

    const kidsArr = node.lookupMaybe(PDFName.of('Kids'), PDFArray);
    if (kidsArr) {
      for (let i = 0; i < kidsArr.size(); i++) {
        const child = doc.context.lookupMaybe(kidsArr.get(i), PDFDict);
        if (child) collectNode(child, depth + 1);
      }
    }
  };

  collectNode(embedded);
  return out;
}

/* ---------------- PDF-01: Compare PDFs (Text & Pixel Diff) ---------------- */

export interface PdfPageDiffSummary {
  page: number;
  equal: boolean;
  addedLines: string[];
  removedLines: string[];
}

function computeLineSequenceDiff(
  linesA: string[],
  linesB: string[]
): {equal: boolean; addedLines: string[]; removedLines: string[]} {
  // O-12: Exact order- and multiplicity-sensitive equality check
  const equal =
    linesA.length === linesB.length && linesA.every((line, idx) => line === linesB[idx]);
  if (equal) {
    return {equal: true, addedLines: [], removedLines: []};
  }

  const m = linesA.length;
  const n = linesB.length;
  // Exact LCS diff for normal pages (handles reordering + duplicate line counts cleanly)
  if (m * n <= 250_000) {
    const dp = new Uint32Array((m + 1) * (n + 1));
    const stride = n + 1;
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (linesA[i] === linesB[j]) {
          dp[i * stride + j] = dp[(i + 1) * stride + (j + 1)] + 1;
        } else {
          const down = dp[(i + 1) * stride + j];
          const right = dp[i * stride + (j + 1)];
          dp[i * stride + j] = down >= right ? down : right;
        }
      }
    }
    const addedLines: string[] = [];
    const removedLines: string[] = [];
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (linesA[i] === linesB[j]) {
        i++;
        j++;
      } else if (dp[(i + 1) * stride + j] >= dp[i * stride + (j + 1)]) {
        removedLines.push(linesA[i++]);
      } else {
        addedLines.push(linesB[j++]);
      }
    }
    while (i < m) removedLines.push(linesA[i++]);
    while (j < n) addedLines.push(linesB[j++]);
    return {equal: false, addedLines, removedLines};
  }

  // Multiset fallback for extraordinarily large pages (>500x500 lines)
  const countA = new Map<string, number>();
  for (const l of linesA) countA.set(l, (countA.get(l) ?? 0) + 1);
  const countB = new Map<string, number>();
  for (const l of linesB) countB.set(l, (countB.get(l) ?? 0) + 1);

  const removedLines: string[] = [];
  const remB = new Map(countB);
  for (const l of linesA) {
    const c = remB.get(l) ?? 0;
    if (c > 0) remB.set(l, c - 1);
    else removedLines.push(l);
  }
  const addedLines: string[] = [];
  const remA = new Map(countA);
  for (const l of linesB) {
    const c = remA.get(l) ?? 0;
    if (c > 0) remA.set(l, c - 1);
    else addedLines.push(l);
  }
  return {equal: false, addedLines, removedLines};
}

export function comparePdfTextPages(pagesA: string[], pagesB: string[]): {
  samePageCount: boolean;
  pagesACount: number;
  pagesBCount: number;
  changedPages: number[];
  diffs: PdfPageDiffSummary[];
} {
  const maxPages = Math.max(pagesA.length, pagesB.length);
  const diffs: PdfPageDiffSummary[] = [];
  const changedPages: number[] = [];

  for (let i = 0; i < maxPages; i++) {
    const linesA = (pagesA[i] || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const linesB = (pagesB[i] || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const {equal, addedLines, removedLines} = computeLineSequenceDiff(linesA, linesB);
    if (!equal) changedPages.push(i + 1);
    diffs.push({page: i + 1, equal, addedLines, removedLines});
  }

  return {
    samePageCount: pagesA.length === pagesB.length,
    pagesACount: pagesA.length,
    pagesBCount: pagesB.length,
    changedPages,
    diffs,
  };
}

export function computeImagePixelDiffPercent(
  dataA: Uint8ClampedArray,
  dataB: Uint8ClampedArray,
  channelThreshold = 28
): number {
  const pixels = Math.min(dataA.length, dataB.length) >> 2;
  if (pixels <= 0) return 0;
  let diffCount = 0;
  for (let i = 0; i < pixels * 4; i += 4) {
    const delta =
      Math.abs(dataA[i] - dataB[i]) +
      Math.abs(dataA[i + 1] - dataB[i + 1]) +
      Math.abs(dataA[i + 2] - dataB[i + 2]);
    if (delta > channelThreshold * 3) diffCount++;
  }
  return Math.round((diffCount / pixels) * 10000) / 100;
}

/* ---------------- N-08: Booklet Imposition (A4 Saddle-Stitch) ---------------- */

/**
 * Computes duplex saddle-stitch booklet pairs (1-based page indices; `null` = padded blank page).
 * Example for 4 pages: [[4, 1], [2, 3]]. Example for 6 pages (padded to 8): [[null, 1], [2, null], [6, 3], [4, 5]].
 */
export function computeBookletPageOrder(totalPages: number): Array<[number | null, number | null]> {
  if (totalPages <= 0) return [];
  const padded = Math.ceil(totalPages / 4) * 4;
  const sheets: Array<[number | null, number | null]> = [];
  let low = 1;
  let high = padded;
  let front = true;
  while (low < high) {
    const pLow = low <= totalPages ? low : null;
    const pHigh = high <= totalPages ? high : null;
    sheets.push(front ? [pHigh, pLow] : [pLow, pHigh]);
    low += 1;
    high -= 1;
    front = !front;
  }
  return sheets;
}

export async function createBookletPdf(pdfBytes: Uint8Array | ArrayBuffer): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(pdfBytes, {ignoreEncryption: true});
  const total = srcDoc.getPageCount();
  if (total === 0) throw new Error('PDF sayfası bulunamadı.');
  const pairs = computeBookletPageOrder(total);
  const outDoc = await PDFDocument.create();
  const allIndices = Array.from({length: total}, (_, i) => i);
  const embeddedPages = await outDoc.embedPdf(srcDoc, allIndices);
  // Landscape A4 sheet (841.89 x 595.28 pt)
  const sheetW = 841.89;
  const sheetH = 595.28;
  const halfW = sheetW / 2;

  for (const [leftNum, rightNum] of pairs) {
    const outPage = outDoc.addPage([sheetW, sheetH]);
    const slots: Array<[number | null, number]> = [
      [leftNum, 0],
      [rightNum, halfW],
    ];
    for (const [pageNum, xOffset] of slots) {
      if (!pageNum) continue;
      const embedded = embeddedPages[pageNum - 1];
      if (!embedded) continue;
      const scale = Math.min((halfW - 16) / embedded.width, (sheetH - 16) / embedded.height);
      const drawW = embedded.width * scale;
      const drawH = embedded.height * scale;
      outPage.drawPage(embedded, {
        x: xOffset + (halfW - drawW) / 2,
        y: (sheetH - drawH) / 2,
        width: drawW,
        height: drawH,
      });
    }
  }
  return outDoc.save({useObjectStreams: true});
}

/* ---------------- PDF-06: Extract Embedded Original Images ---------------- */

export interface ExtractedPdfImage {
  name: string;
  mime: string;
  ext: string;
  width: number;
  height: number;
  filter: string;
  bytes: Uint8Array;
}

/**
 * Scans indirect PDF XObject streams for `/Subtype /Image` and extracts original
 * embedded JPEG (`/DCTDecode`), JPEG2000 (`/JPXDecode`), or PNG-wrapped raw/flate image bytes.
 */
export async function extractPdfEmbeddedImages(
  pdfBytes: Uint8Array | ArrayBuffer
): Promise<ExtractedPdfImage[]> {
  const doc = await PDFDocument.load(pdfBytes, {ignoreEncryption: true});
  const out: ExtractedPdfImage[] = [];
  let idx = 0;

  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue;
    const dict = obj.dict;
    const subtype = dict.get(PDFName.of('Subtype'));
    if (!subtype || subtype.toString() !== '/Image') continue;

    const wObj = dict.lookupMaybe(PDFName.of('Width'), PDFNumber);
    const hObj = dict.lookupMaybe(PDFName.of('Height'), PDFNumber);
    const width = wObj ? wObj.asNumber() : 0;
    const height = hObj ? hObj.asNumber() : 0;
    const filterRaw = dict.get(PDFName.of('Filter'));
    const filterResolved = filterRaw ? doc.context.lookup(filterRaw) : undefined;
    const filters: string[] = [];
    if (filterResolved instanceof PDFArray) {
      for (let i = 0; i < filterResolved.size(); i++) {
        const f = doc.context.lookup(filterResolved.get(i));
        if (f) filters.push(f.toString().replace(/^\//, ''));
      }
    } else if (filterResolved) {
      filters.push(filterResolved.toString().replace(/^\//, ''));
    }
    const soleFilter = filters.length === 1 ? filters[0] : '';
    const filterStr = filters.length > 0 ? filters.join('+') : 'Raw';
    const raw = obj.getContents();
    if (!raw || raw.length === 0) continue;

    idx += 1;
    if (soleFilter === 'DCTDecode') {
      out.push({
        name: `pdf-image-${String(idx).padStart(2, '0')}.jpg`,
        mime: 'image/jpeg',
        ext: 'jpg',
        width,
        height,
        filter: 'DCTDecode',
        bytes: new Uint8Array(raw),
      });
    } else if (soleFilter === 'JPXDecode') {
      out.push({
        name: `pdf-image-${String(idx).padStart(2, '0')}.jp2`,
        mime: 'image/jp2',
        ext: 'jp2',
        width,
        height,
        filter: 'JPXDecode',
        bytes: new Uint8Array(raw),
      });
    } else {
      // Preserve stream payload for lossless inspection/export (including multi-filter chains)
      out.push({
        name: `pdf-image-${String(idx).padStart(2, '0')}.bin`,
        mime: 'application/octet-stream',
        ext: 'bin',
        width,
        height,
        filter: filterStr,
        bytes: new Uint8Array(raw),
      });
    }
  }
  return out;
}

/* ---------------- [P-04] Blank-Page Remover ---------------- */

function readPdfPageContentText(doc: PDFDocument, pageNode: PDFDict): {
  hasXObjectDraw: boolean;
  hasInlineImage: boolean;
  estimatedTextChars: number;
  paintOpCount: number;
} {
  let hasXObjects = false;
  const resources = pageNode.lookupMaybe(PDFName.of('Resources'), PDFDict);
  if (resources) {
    const xObj = resources.lookupMaybe(PDFName.of('XObject'), PDFDict);
    if (xObj && xObj.keys().length > 0) hasXObjects = true;
  }

  const contentsRaw = pageNode.get(PDFName.of('Contents'));
  const streams: PDFStream[] = [];
  if (contentsRaw) {
    const resolved = doc.context.lookup(contentsRaw);
    if (resolved instanceof PDFStream) {
      streams.push(resolved);
    } else if (resolved instanceof PDFArray) {
      for (let i = 0; i < resolved.size(); i++) {
        const s = doc.context.lookup(resolved.get(i));
        if (s instanceof PDFStream) streams.push(s);
      }
    }
  }

  if (streams.length === 0) {
    return {hasXObjectDraw: false, hasInlineImage: false, estimatedTextChars: 0, paintOpCount: 0};
  }

  const decoder = new TextDecoder('latin1');
  let combined = '';
  for (const st of streams) {
    try {
      // K-10: Decompress FlateDecode / ASCII85 / ASCIIHex streams before scanning content operators
      const decodedBytes = decodeAnyStream(st);
      if (decodedBytes && decodedBytes.length > 0) {
        combined += '\n' + decoder.decode(decodedBytes);
      }
    } catch {
      try {
        const raw = st.getContents();
        if (raw && raw.length > 0) {
          combined += '\n' + decoder.decode(raw);
        }
      } catch {
        // Ignore unreadable streams
      }
    }
  }

  const hasDoOp = /\bDo\b/.test(combined);
  const hasInlineImage = /\bBI\b[\s\S]*?\bID\b/.test(combined);

  // Estimate literal & hex text chars inside (...) / <...> Tj / TJ operators as Node-safe fallback
  let estimatedTextChars = 0;
  const tjMatches = combined.match(/\((?:\\.|[^()\\])*\)\s*(?:Tj|'|")/g);
  if (tjMatches) {
    for (const m of tjMatches) {
      const inner = m.slice(1, m.lastIndexOf(')')).replace(/\s+/g, '');
      estimatedTextChars += inner.length;
    }
  }
  const hexTjMatches = combined.match(/<([0-9A-Fa-f\s]+)>\s*(?:Tj|'|")/g);
  if (hexTjMatches) {
    for (const m of hexTjMatches) {
      const hexOnly = m.slice(1, m.lastIndexOf('>')).replace(/\s+/g, '');
      if (hexOnly.length >= 2) {
        estimatedTextChars += Math.max(1, Math.floor(hexOnly.length / 4));
      }
    }
  }
  const tjArrMatches = combined.match(/\[([\s\S]*?)\]\s*TJ/g);
  if (tjArrMatches) {
    for (const m of tjArrMatches) {
      const strParts = m.match(/\((?:\\.|[^()\\])*\)/g);
      if (strParts) {
        for (const sp of strParts) {
          estimatedTextChars += sp.slice(1, -1).replace(/\s+/g, '').length;
        }
      }
      const hexParts = m.match(/<([0-9A-Fa-f\s]+)>/g);
      if (hexParts) {
        for (const hp of hexParts) {
          const hexOnly = hp.slice(1, -1).replace(/\s+/g, '');
          if (hexOnly.length >= 2) {
            estimatedTextChars += Math.max(1, Math.floor(hexOnly.length / 4));
          }
        }
      }
    }
  }

  const paintOps = combined.match(/(?:^|\s)(?:S|s|f|F|f\*|B|B\*|b|b\*|sh)(?=\s|$)/g);
  const paintOpCount = paintOps ? paintOps.length : 0;

  return {
    hasXObjectDraw: hasXObjects && (hasDoOp || combined.length > 0),
    hasInlineImage,
    estimatedTextChars,
    paintOpCount,
  };
}

export async function removeBlankPdfPages(
  file: File | Blob,
  options?: {minTextChars?: number}
): Promise<{blob: Blob; removedPages: number[]; keptCount: number}> {
  const minTextChars = Math.max(0, options?.minTextChars ?? 8);
  const rawBytes = new Uint8Array(await file.arrayBuffer());
  const srcDoc = await PDFDocument.load(rawBytes, {ignoreEncryption: true});
  const total = srcDoc.getPageCount();
  if (total === 0) throw new Error('PDF has no pages.');

  // Optional pdf.js text extraction (gracefully skipped if unavailable in Node/headless)
  let pdfJsTextLengths: number[] | null = null;
  if (typeof window !== 'undefined') {
    try {
      const [pdfjsLib, {ensurePdfWorker}] = await Promise.all([
        import('pdfjs-dist'),
        import('./pdfOps'),
      ]);
      await ensurePdfWorker();
      const loadingTask = pdfjsLib.getDocument({data: rawBytes.slice()});
      try {
        const pdf = await loadingTask.promise;
        const lengths: number[] = [];
        for (let p = 1; p <= pdf.numPages; p++) {
          const pg = await pdf.getPage(p);
          try {
            const tc = await pg.getTextContent();
            const chars = tc.items
              .map((it) => ('str' in it ? it.str : ''))
              .join('')
              .replace(/\s+/g, '').length;
            lengths.push(chars);
          } finally {
            pg.cleanup();
          }
        }
        pdfJsTextLengths = lengths;
      } finally {
        await loadingTask.destroy().catch(() => {});
      }
    } catch {
      pdfJsTextLengths = null;
    }
  }

  const keptIndices: number[] = [];
  const removedPages: number[] = [];
  const pages = srcDoc.getPages();

  for (let i = 0; i < total; i++) {
    const page = pages[i];
    const info = readPdfPageContentText(srcDoc, page.node);
    const textChars =
      pdfJsTextLengths && typeof pdfJsTextLengths[i] === 'number'
        ? Math.max(pdfJsTextLengths[i], info.estimatedTextChars)
        : info.estimatedTextChars;

    const hasContent =
      textChars >= minTextChars ||
      info.hasXObjectDraw ||
      info.hasInlineImage ||
      info.paintOpCount >= 4;

    if (hasContent) {
      keptIndices.push(i);
    } else {
      removedPages.push(i + 1);
    }
  }

  // Always keep at least 1 page
  if (keptIndices.length === 0) {
    keptIndices.push(0);
    const firstRemovedIdx = removedPages.indexOf(1);
    if (firstRemovedIdx !== -1) removedPages.splice(firstRemovedIdx, 1);
  }

  if (removedPages.length === 0) {
    return {
      blob: new Blob([rawBytes], {type: 'application/pdf'}),
      removedPages: [],
      keptCount: total,
    };
  }

  const outDoc = await PDFDocument.create();
  const copied = await outDoc.copyPages(srcDoc, keptIndices);
  copied.forEach((p) => outDoc.addPage(p));
  const outBytes = await outDoc.save({useObjectStreams: true});
  return {
    blob: new Blob([new Uint8Array(outBytes)], {type: 'application/pdf'}),
    removedPages,
    keptCount: keptIndices.length,
  };
}

/* ---------------- [P-05] Uniform Page Size (A4 / Letter) & Auto-Crop Whitespace ---------------- */

export async function normalizePdfPageSize(
  file: File | Blob,
  preset: 'A4' | 'Letter'
): Promise<Blob> {
  const {PDFDocument: DynamicPDFDocument} = await import('pdf-lib');
  const targetW = preset === 'Letter' ? 612 : 595.28;
  const targetH = preset === 'Letter' ? 792 : 841.89;

  const srcBytes = await file.arrayBuffer();
  const srcDoc = await DynamicPDFDocument.load(srcBytes, {ignoreEncryption: true});
  const total = srcDoc.getPageCount();
  if (total === 0) throw new Error('PDF has no pages.');

  const outDoc = await DynamicPDFDocument.create();
  const allIndices = Array.from({length: total}, (_, i) => i);
  const embeddedPages = await outDoc.embedPdf(srcDoc, allIndices);

  for (const emb of embeddedPages) {
    const outPage = outDoc.addPage([targetW, targetH]);
    const scale = Math.min(targetW / Math.max(1, emb.width), targetH / Math.max(1, emb.height));
    const drawW = emb.width * scale;
    const drawH = emb.height * scale;
    outPage.drawPage(emb, {
      x: (targetW - drawW) / 2,
      y: (targetH - drawH) / 2,
      width: drawW,
      height: drawH,
    });
  }

  const outBytes = await outDoc.save({useObjectStreams: true});
  return new Blob([new Uint8Array(outBytes)], {type: 'application/pdf'});
}

export async function autoCropPdfWhitespace(
  file: File | Blob,
  paddingPt = 12
): Promise<Blob> {
  const rawBytes = new Uint8Array(await file.arrayBuffer());
  const pad = Math.max(0, Math.min(120, Number.isFinite(paddingPt) ? paddingPt : 12));

  // Graceful fallback when DOM / canvas is unavailable (e.g. Node or headless test environment)
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return new Blob([rawBytes], {type: 'application/pdf'});
  }

  const doc = await PDFDocument.load(rawBytes, {ignoreEncryption: true});
  const total = doc.getPageCount();
  if (total === 0) return new Blob([rawBytes], {type: 'application/pdf'});

  try {
    const [pdfjsLib, {ensurePdfWorker}] = await Promise.all([
      import('pdfjs-dist'),
      import('./pdfOps'),
    ]);
    await ensurePdfWorker();
    const loadingTask = pdfjsLib.getDocument({data: rawBytes.slice()});
    try {
      const pdf = await loadingTask.promise;
      const count = Math.min(total, pdf.numPages);

      for (let p = 1; p <= count; p++) {
        const pdfJsPage = await pdf.getPage(p);
        const vp1 = pdfJsPage.getViewport({scale: 1});
        const renderScale = Math.min(1.5, 960 / Math.max(vp1.width, vp1.height, 1));
        const viewport = pdfJsPage.getViewport({scale: renderScale});
        const canvas = document.createElement('canvas');
        try {
          canvas.width = Math.max(1, Math.round(viewport.width));
          canvas.height = Math.max(1, Math.round(viewport.height));
          const ctx = canvas.getContext('2d', {willReadFrequently: true});
          if (!ctx) continue;

          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await pdfJsPage.render({canvasContext: ctx, viewport, canvas}).promise;

          const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const px = imgData.data;
          const cw = canvas.width;
          const ch = canvas.height;
          let minX = cw;
          let minY = ch;
          let maxX = -1;
          let maxY = -1;

          for (let y = 0; y < ch; y++) {
            const rowOffset = y * cw * 4;
            for (let x = 0; x < cw; x++) {
              const i = rowOffset + x * 4;
              if (px[i + 3] > 10 && (px[i] < 245 || px[i + 1] < 245 || px[i + 2] < 245)) {
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
              }
            }
          }

          if (maxX < minX || maxY < minY) continue; // Blank page: leave unchanged

          const leftR = minX / cw;
          const rightR = (maxX + 1) / cw;
          const topR = minY / ch;
          const bottomR = (maxY + 1) / ch;

          const libPage = doc.getPage(p - 1);
          const cb = libPage.getCropBox();
          const cbX = Number.isFinite(cb.x) ? cb.x : 0;
          const cbY = Number.isFinite(cb.y) ? cb.y : 0;
          const cbW = cb.width || libPage.getSize().width;
          const cbH = cb.height || libPage.getSize().height;
          const rot = ((libPage.getRotation().angle % 360) + 360) % 360;

          let x0: number;
          let x1: number;
          let y0: number;
          let y1: number;

          if (rot === 180) {
            x0 = cbX + Math.max(0, (1 - rightR) * cbW - pad);
            x1 = cbX + Math.min(cbW, (1 - leftR) * cbW + pad);
            y0 = cbY + Math.max(0, topR * cbH - pad);
            y1 = cbY + Math.min(cbH, bottomR * cbH + pad);
          } else if (rot === 90) {
            x0 = cbX + Math.max(0, topR * cbW - pad);
            x1 = cbX + Math.min(cbW, bottomR * cbW + pad);
            y0 = cbY + Math.max(0, leftR * cbH - pad);
            y1 = cbY + Math.min(cbH, rightR * cbH + pad);
          } else if (rot === 270) {
            x0 = cbX + Math.max(0, (1 - bottomR) * cbW - pad);
            x1 = cbX + Math.min(cbW, (1 - topR) * cbW + pad);
            y0 = cbY + Math.max(0, (1 - rightR) * cbH - pad);
            y1 = cbY + Math.min(cbH, (1 - leftR) * cbH + pad);
          } else {
            x0 = cbX + Math.max(0, leftR * cbW - pad);
            x1 = cbX + Math.min(cbW, rightR * cbW + pad);
            y0 = cbY + Math.max(0, (1 - bottomR) * cbH - pad);
            y1 = cbY + Math.min(cbH, (1 - topR) * cbH + pad);
          }

          const newW = Math.max(36, x1 - x0);
          const newH = Math.max(36, y1 - y0);
          libPage.setCropBox(x0, y0, newW, newH);
        } finally {
          canvas.width = 0;
          canvas.height = 0;
          pdfJsPage.cleanup();
        }
      }
    } finally {
      await loadingTask.destroy().catch(() => {});
    }
  } catch {
    // Graceful fallback if pdf.js / canvas fails
    return new Blob([rawBytes], {type: 'application/pdf'});
  }

  const outBytes = await doc.save({useObjectStreams: true});
  return new Blob([new Uint8Array(outBytes)], {type: 'application/pdf'});
}

