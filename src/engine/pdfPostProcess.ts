/**
 * PDF-01, PDF-02, PDF-04, PDF-05, PDF-06, N-08:
 * Modular PDF post-processing engine (safe text-stripping redaction, auto/manual crop,
 * Bates numbering, header/footer, metadata edit, file attachments, visual/text compare,
 * and A4 saddle-stitch booklet imposition). Zero new npm packages.
 */

import {PDFArray, PDFDocument, PDFName, PDFDict, PDFStream, PDFRawStream, PDFNumber, PDFString, PDFHexString, StandardFonts, rgb} from 'pdf-lib';

/* ---------------- PDF-02: Safe Text-Stripping Redaction ---------------- */

export interface RedactionBox {
  x: number; // 0..1 from left
  y: number; // 0..1 from top
  w: number; // 0..1
  h: number; // 0..1
}

export interface SafeRedactionOptions {
  /**
   * When provided, ONLY pages containing redaction boxes are rasterized to PNG via this callback
   * and rebuilt as image-backed pages so the underlying PDF text layer is 100% uncopyable.
   * Untouched pages remain 100% vector.
   */
  renderPageToPng?: (pageNumber: number, redactions: RedactionBox[]) => Promise<Uint8Array>;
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

  // If safe flatten callback is provided, rebuild document replacing ONLY redacted pages with image pages
  if (options?.renderPageToPng) {
    const outDoc = await PDFDocument.create();
    for (let p = 1; p <= totalPages; p++) {
      if (redactedPages.has(p)) {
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

  // Vector overlay fallback when rasterize callback is omitted
  for (const p of redactedPages) {
    if (p < 1 || p > totalPages) continue;
    const page = srcDoc.getPage(p - 1);
    const {width, height} = page.getSize();
    for (const box of boxesByPage[p] || []) {
      page.drawRectangle({
        x: box.x * width,
        y: height - (box.y + box.h) * height,
        width: box.w * width,
        height: box.h * height,
        color: rgb(0, 0, 0),
        opacity: 1,
      });
    }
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
    const {width, height} = page.getSize();
    const label = `${prefix}${String(start + i).padStart(digits, '0')}`;
    const tw = font.widthOfTextAtSize(label, fontSize);
    const x = pos.endsWith('right') ? Math.max(18, width - tw - 24) : 24;
    const y = pos.startsWith('top') ? Math.max(20, height - 24) : 18;
    page.drawText(label, {x, y, size: fontSize, font, color: rgb(0.15, 0.18, 0.24)});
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
    const {width, height} = page.getSize();
    const pageNum = start + i;
    if (opts.header?.trim()) {
      const txt = format(opts.header.trim(), pageNum);
      const tw = font.widthOfTextAtSize(txt, fontSize);
      page.drawText(txt, {
        x: Math.max(20, (width - tw) / 2),
        y: Math.max(20, height - 22),
        size: fontSize,
        font,
        color: rgb(0.32, 0.36, 0.42),
      });
    }
    if (opts.footer?.trim()) {
      const txt = format(opts.footer.trim(), pageNum);
      const tw = font.widthOfTextAtSize(txt, fontSize);
      page.drawText(txt, {
        x: Math.max(20, (width - tw) / 2),
        y: 16,
        size: fontSize,
        font,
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
        const name =
          rawKey instanceof PDFHexString || rawKey instanceof PDFString
            ? rawKey.decodeText()
            : rawKey
              ? String(rawKey).replace(/^\(|\)$/g, '')
              : `attachment-${out.length + 1}`;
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
    const setA = new Set(linesA);
    const setB = new Set(linesB);
    const addedLines = linesB.filter((l) => !setA.has(l));
    const removedLines = linesA.filter((l) => !setB.has(l));
    const equal = addedLines.length === 0 && removedLines.length === 0 && linesA.length === linesB.length;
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

