/**
 * src/engine/pdfContentEdit.ts
 * Real PDF content-stream editing engine:
 * - P1: Surgical removal of text-showing operators (Tj / TJ / ' / ") inside target PDF user-space rects.
 * - P2: True vector redaction (strips text operators in redacted boxes without rasterizing the page).
 * - P5: Invisible searchable OCR text layer (`3 Tr` render mode) with Unicode subset font support.
 */
import {
  PDFArray,
  PDFDocument,
  PDFFont,
  PDFName,
  PDFRawStream,
  PDFStream,
  StandardFonts,
  decodePDFRawStream,
} from 'pdf-lib';

export type Matrix = [number, number, number, number, number, number];
export const IDENTITY_MATRIX: Matrix = [1, 0, 0, 1, 0, 0];

/** PDF row-vector matrix multiplication: m1 × m2 (applies m2 first, then m1). */
export function mulMatrix(m1: Matrix, m2: Matrix): Matrix {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

const CTS_WS = new Set(['\0', '\t', '\n', '\f', '\r', ' ']);
const CTS_DELIM = new Set(['(', ')', '<', '>', '[', ']', '{', '}', '/', '%']);

export type CtsTokenKind =
  | 'num'
  | 'name'
  | 'str'
  | 'hex'
  | 'arrOpen'
  | 'arrClose'
  | 'dictOpen'
  | 'dictClose'
  | 'op';

export interface CtsToken {
  kind: CtsTokenKind;
  start: number;
  end: number;
  raw: string;
}

/** Tokenizes a PDF content stream while preserving exact source byte/char offsets. */
export function scanCtsTokens(src: string): CtsToken[] {
  const out: CtsToken[] = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    if (CTS_WS.has(ch)) {
      i++;
      continue;
    }
    if (ch === '%') {
      while (i < n && src[i] !== '\n' && src[i] !== '\r') i++;
      continue;
    }
    const start = i;
    if (ch === '(') {
      let depth = 0;
      i++;
      while (i < n) {
        const c = src[i];
        if (c === '\\') {
          i += 2;
          continue;
        }
        if (c === '(') depth++;
        else if (c === ')') {
          if (depth === 0) {
            i++;
            break;
          }
          depth--;
        }
        i++;
      }
      out.push({kind: 'str', start, end: i, raw: src.slice(start, i)});
      continue;
    }
    if (ch === '<') {
      if (src[i + 1] === '<') {
        out.push({kind: 'dictOpen', start, end: i + 2, raw: '<<'});
        i += 2;
        continue;
      }
      const close = src.indexOf('>', i + 1);
      i = close === -1 ? n : close + 1;
      out.push({kind: 'hex', start, end: i, raw: src.slice(start, i)});
      continue;
    }
    if (ch === '>') {
      const two = src[i + 1] === '>';
      i += two ? 2 : 1;
      out.push({kind: 'dictClose', start, end: i, raw: two ? '>>' : '>'});
      continue;
    }
    if (ch === '[') {
      i++;
      out.push({kind: 'arrOpen', start, end: i, raw: '['});
      continue;
    }
    if (ch === ']') {
      i++;
      out.push({kind: 'arrClose', start, end: i, raw: ']'});
      continue;
    }
    if (ch === '/') {
      i++;
      while (i < n && !CTS_WS.has(src[i]) && !CTS_DELIM.has(src[i])) i++;
      out.push({kind: 'name', start, end: i, raw: src.slice(start, i)});
      continue;
    }
    while (i < n && !CTS_WS.has(src[i]) && !CTS_DELIM.has(src[i])) i++;
    const word = src.slice(start, i);
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(word)) {
      out.push({kind: 'num', start, end: i, raw: word});
    } else if (word.length > 0) {
      out.push({kind: 'op', start, end: i, raw: word});
    }
  }
  return out;
}

export interface CtsOp {
  op: string;
  operands: CtsToken[];
  start: number;
  end: number;
}

/** Groups content-stream tokens into operand + operator instructions. */
export function groupCtsOps(tokens: CtsToken[]): CtsOp[] {
  const ops: CtsOp[] = [];
  let pending: CtsToken[] = [];
  let arrDepth = 0;
  let dictDepth = 0;
  for (const t of tokens) {
    if (t.kind === 'arrOpen') arrDepth++;
    else if (t.kind === 'arrClose') arrDepth = Math.max(0, arrDepth - 1);
    else if (t.kind === 'dictOpen') dictDepth++;
    else if (t.kind === 'dictClose') dictDepth = Math.max(0, dictDepth - 1);
    if (t.kind === 'op' && arrDepth === 0 && dictDepth === 0) {
      const start = pending.length > 0 ? pending[0].start : t.start;
      ops.push({op: t.raw, operands: pending, start, end: t.end});
      pending = [];
    } else {
      pending.push(t);
    }
  }
  return ops;
}

export interface ContentTextOp {
  op: 'Tj' | 'TJ' | "'" | '"';
  start: number;
  end: number;
  /** Text start point in PDF user-space (baseline, left). */
  x: number;
  y: number;
  fontSize: number;
  /** Approximate run width (pt) for intersection checks. */
  approxWidth: number;
  /** Optional replacement text when stripping side-effect operators (`'` / `"`). */
  replacementOp?: string;
}

/**
 * Lists text-showing operators in a content stream with their resolved PDF user-space coordinates.
 * Tracks q/Q/cm (CTM), BT/ET, Tm/Td/TD/T* /TL, Tf, Tz state.
 * Returns `null` when inline images (`BI`..`EI`) are detected so callers fall back safely.
 */
export function scanContentTextOps(content: string): ContentTextOp[] | null {
  if (/(^|[\s\r\n])BI([\s\r\n]|$)/.test(content)) return null;
  const ops = groupCtsOps(scanCtsTokens(content));
  let ctm: Matrix = [...IDENTITY_MATRIX] as Matrix;
  const stack: Matrix[] = [];
  let tm: Matrix = [...IDENTITY_MATRIX] as Matrix;
  let tlm: Matrix = [...IDENTITY_MATRIX] as Matrix;
  let fontSize = 12;
  let leading = 0;
  let hScale = 1;
  const result: ContentTextOp[] = [];

  const nextLine = () => {
    tlm = mulMatrix(tlm, [1, 0, 0, 1, 0, -leading]);
    tm = [...tlm] as Matrix;
  };

  for (const o of ops) {
    const nums = o.operands
      .filter((t) => t.kind === 'num')
      .map((t) => parseFloat(t.raw))
      .filter((v) => Number.isFinite(v));
    switch (o.op) {
      case 'q':
        stack.push(ctm);
        break;
      case 'Q':
        ctm = stack.pop() ?? ([...IDENTITY_MATRIX] as Matrix);
        break;
      case 'cm':
        if (nums.length >= 6) ctm = mulMatrix(ctm, nums.slice(-6) as Matrix);
        break;
      case 'BT':
        tm = [...IDENTITY_MATRIX] as Matrix;
        tlm = [...IDENTITY_MATRIX] as Matrix;
        break;
      case 'Tf':
        if (nums.length >= 1) fontSize = nums[nums.length - 1];
        break;
      case 'TL':
        if (nums.length >= 1) leading = nums[nums.length - 1];
        break;
      case 'Tz':
        if (nums.length >= 1) hScale = nums[nums.length - 1] / 100;
        break;
      case 'Td':
        if (nums.length >= 2) {
          tlm = mulMatrix(tlm, [1, 0, 0, 1, nums[0], nums[1]]);
          tm = [...tlm] as Matrix;
        }
        break;
      case 'TD':
        if (nums.length >= 2) {
          leading = -nums[1];
          tlm = mulMatrix(tlm, [1, 0, 0, 1, nums[0], nums[1]]);
          tm = [...tlm] as Matrix;
        }
        break;
      case 'Tm':
        if (nums.length >= 6) {
          tlm = nums.slice(-6) as Matrix;
          tm = [...tlm] as Matrix;
        }
        break;
      case 'T*':
        nextLine();
        break;
      case 'Tj':
      case 'TJ':
      case "'":
      case '"': {
        let replacementOp: string | undefined;
        if (o.op === "'") {
          nextLine();
          replacementOp = 'T*';
        } else if (o.op === '"') {
          nextLine();
          replacementOp =
            nums.length >= 2 ? `${nums[0]} Tw ${nums[1]} Tc T*` : 'T*';
        }
        const m = mulMatrix(ctm, tm);
        const scale = Math.hypot(m[0], m[1]) || 1;
        let glyphs = 0;
        for (const t of o.operands) {
          if (t.kind === 'str') glyphs += Math.max(0, t.raw.length - 2);
          else if (t.kind === 'hex') glyphs += Math.max(0, (t.raw.length - 2) / 2);
        }
        result.push({
          op: o.op as ContentTextOp['op'],
          start: o.start,
          end: o.end,
          x: m[4],
          y: m[5],
          fontSize: Math.max(1, Math.abs(fontSize * scale)),
          approxWidth: Math.abs(glyphs * fontSize * 0.5 * hScale * scale),
          replacementOp,
        });
        break;
      }
      default:
        break;
    }
  }
  return result;
}

export interface PdfRectBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * Removes text-showing operators whose starting point falls within the given PDF user-space rect.
 * Preserves line progression (`T*`) when stripping `'` / `"` so subsequent lines inside BT..ET do not shift.
 */
export function removeTextOpsInRect(
  content: string,
  rect: PdfRectBox
): {content: string; removed: number} {
  const ops = scanContentTextOps(content);
  if (!ops) return {content, removed: 0};
  const pad = 2;
  const targets = ops.filter(
    (o) =>
      o.x >= rect.x0 - pad &&
      o.x <= rect.x1 + pad &&
      o.y >= rect.y0 - pad &&
      o.y <= rect.y1 + pad
  );
  if (targets.length === 0) return {content, removed: 0};
  let out = content;
  for (const t of [...targets].sort((a, b) => b.start - a.start)) {
    const replacement = t.replacementOp ?? '';
    out = out.slice(0, t.start) + replacement + out.slice(t.end);
  }
  return {content: out, removed: targets.length};
}

export function bytesToLatin1(bytes: Uint8Array): string {
  let out = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    out += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return out;
}

export function latin1ToBytes(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
  return out;
}

function decodeAnyStream(stream: PDFStream): Uint8Array {
  if (stream instanceof PDFRawStream) return decodePDFRawStream(stream).decode();
  const raw = {dict: stream.dict, contents: stream.getContents()} as PDFRawStream;
  return decodePDFRawStream(raw).decode();
}

/** Decodes a page's `/Contents` (single stream or stream array) into a unified Latin-1 string. */
export function decodePageContent(doc: PDFDocument, pageIndex: number): string | null {
  try {
    if (doc.isEncrypted) return null;
    const page = doc.getPage(pageIndex);
    const contents = page.node.Contents();
    if (!contents) return '';
    const chunks: Uint8Array[] = [];
    if (contents instanceof PDFArray) {
      for (let i = 0; i < contents.size(); i++) {
        const item = contents.lookup(i);
        if (item instanceof PDFStream) chunks.push(decodeAnyStream(item));
      }
    } else if (contents instanceof PDFStream) {
      chunks.push(decodeAnyStream(contents));
    } else {
      return null;
    }
    return chunks.map(bytesToLatin1).join('\n');
  } catch {
    return null;
  }
}

/** Replaces a page's `/Contents` with a newly Flate-compressed stream. */
export function replacePageContent(
  doc: PDFDocument,
  pageIndex: number,
  content: string
): void {
  const stream = doc.context.flateStream(latin1ToBytes(content));
  const ref = doc.context.register(stream);
  doc.getPage(pageIndex).node.set(PDFName.of('Contents'), ref);
}

/**
 * P2: Strips all text-showing operators inside the given PDF user-space redaction rects.
 * Returns `{removed, supported}` where `supported=false` signals Form XObject/inline-image/encrypted
 * streams that should fall back to safe rasterization.
 */
export function redactTextInRects(
  doc: PDFDocument,
  pageIndex: number,
  rects: PdfRectBox[]
): {removed: number; supported: boolean} {
  if (rects.length === 0) return {removed: 0, supported: true};
  const decoded = decodePageContent(doc, pageIndex);
  if (decoded == null) return {removed: 0, supported: false};
  if (decoded.length === 0) return {removed: 0, supported: true};

  const scanned = scanContentTextOps(decoded);
  if (scanned === null) {
    // Inline image stream detected -> fall back safely
    return {removed: 0, supported: false};
  }

  let content = decoded;
  let totalRemoved = 0;
  for (const rect of rects) {
    const res = removeTextOpsInRect(content, rect);
    if (res.removed > 0) {
      content = res.content;
      totalRemoved += res.removed;
    }
  }

  // If no operators were found in direct stream AND page references Form XObjects (`Do`),
  // signal unsupported so caller can safely rasterize when text may reside inside XObjects.
  if (totalRemoved === 0 && /(^|[\s\r\n])Do([\s\r\n]|$)/.test(decoded)) {
    const hasFormXObject = (() => {
      try {
        const resDict = doc.getPage(pageIndex).node.Resources();
        const xobj = resDict?.lookup(PDFName.of('XObject'));
        if (!xobj || typeof (xobj as unknown as {entries?: unknown}).entries !== 'function') return false;
        for (const [, val] of (xobj as unknown as {entries: () => Iterable<[PDFName, unknown]>}).entries()) {
          const obj = doc.context.lookup(val as Parameters<typeof doc.context.lookup>[0]);
          if (obj instanceof PDFStream) {
            const sub = obj.dict.lookup(PDFName.of('Subtype'));
            if (sub === PDFName.of('Form')) return true;
          }
        }
      } catch {
        return false;
      }
      return false;
    })();
    if (hasFormXObject) {
      return {removed: 0, supported: false};
    }
  }

  if (totalRemoved > 0) {
    replacePageContent(doc, pageIndex, content);
  }
  return {removed: totalRemoved, supported: true};
}

/* ---------------- P5: Searchable Invisible OCR Text Layer (`3 Tr`) ---------------- */

export interface InvisibleOcrWord {
  text: string;
  /** Normalized 0..1 top-left coordinates */
  x: number;
  y: number;
  w: number;
  h: number;
  fontSize?: number;
}

/**
 * Appends an invisible searchable text layer (`3 Tr` PDF rendering mode) to specified pages
 * so scanned PDFs become Ctrl+F searchable & copyable without altering visual appearance.
 */
export async function appendInvisibleTextLayer(
  pdfBytes: Uint8Array | ArrayBuffer,
  wordsByPage: Record<number, InvisibleOcrWord[]>
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes, {ignoreEncryption: true});
  const targetPages = Object.entries(wordsByPage)
    .map(([p, words]) => ({pageNumber: Number(p), words: (words || []).filter((w) => w.text.trim().length > 0)}))
    .filter((entry) => entry.pageNumber >= 1 && entry.pageNumber <= doc.getPageCount() && entry.words.length > 0);

  if (targetPages.length === 0) {
    return doc.save({useObjectStreams: true});
  }

  let font: PDFFont = await doc.embedFont(StandardFonts.Helvetica);
  let hasUnicodeFont = false;
  try {
    const [{default: fontkit}, {loadBundledUnicodeTtf}] = await Promise.all([
      import('@pdf-lib/fontkit'),
      import('./pdfProExtras'),
    ]);
    const ttfBytes = await loadBundledUnicodeTtf();
    if (ttfBytes && ttfBytes.length > 0) {
      doc.registerFontkit(fontkit);
      font = await doc.embedFont(ttfBytes, {subset: true});
      hasUnicodeFont = true;
    }
  } catch {
    // StandardFonts fallback
  }

  const encodeSafe = async (raw: string): Promise<string> => {
    const clean = raw.replace(/[\r\n\t]+/g, ' ').trim();
    if (hasUnicodeFont) return clean;
    try {
      const {toAsciiSafePdfText} = await import('./pdfProExtras');
      return toAsciiSafePdfText(clean);
    } catch {
      return clean.replace(/[^\x20-\x7E]/g, ' ');
    }
  };

  for (const {pageNumber, words} of targetPages) {
    const page = doc.getPage(pageNumber - 1);
    const {width: pw, height: ph} = page.getSize();
    const fontKey = page.node.newFontDictionary('MorphOCR', font.ref);

    const ops: string[] = ['q', 'BT', `/${fontKey} 1 Tf`, '3 Tr'];
    for (const w of words) {
      const safeStr = await encodeSafe(w.text);
      if (!safeStr) continue;
      const boxW = Math.max(4, w.w * pw);
      const boxH = Math.max(6, w.h * ph);
      const fontSize = Math.max(6, Math.min(72, w.fontSize || boxH * 0.85));
      const pdfX = Math.max(0, w.x * pw);
      const pdfY = Math.max(0, ph - (w.y + w.h) * ph + boxH * 0.18);

      let hScale = 100;
      try {
        const naturalW = font.widthOfTextAtSize(safeStr, fontSize);
        if (naturalW > 0 && boxW > 0) {
          hScale = Math.max(35, Math.min(240, Math.round((boxW / naturalW) * 100)));
        }
      } catch {
        hScale = 100;
      }

      const encodedHex = font.encodeText(safeStr).toString();
      ops.push(
        `/${fontKey} ${fontSize.toFixed(2)} Tf`,
        `${hScale} Tz`,
        `1 0 0 1 ${pdfX.toFixed(2)} ${pdfY.toFixed(2)} Tm`,
        `${encodedHex} Tj`
      );
    }
    ops.push('ET', 'Q');

    if (ops.length > 6) {
      const layerStream = doc.context.flateStream(latin1ToBytes(ops.join('\n') + '\n'));
      const layerRef = doc.context.register(layerStream);
      page.node.addContentStream(layerRef);
    }
  }

  return doc.save({useObjectStreams: true});
}
