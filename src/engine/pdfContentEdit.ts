/**
 * src/engine/pdfContentEdit.ts
 * Real PDF content-stream editing engine (v2 / beta.22):
 * - Full graphics & text state stack (q/Q, cm, BT/ET, Tm/Td/TD/T* /TL, Tf/Tz/Tc/Tw/Ts/Tr, g/rg/k/cs/sc/scn).
 * - Recursive Form XObject (/Subtype /Form via Do) scanning & per-stream Flate rewriting with cycle protection.
 * - Safe inline image (BI .. ID .. EI) skipping without aborting the page stream.
 * - Baseline + X-interval intersection, multi-run line support, partial TJ array splitting, and detailed op snapshots.
 * - Original PDF font resource inspection & encoding (Type0/Identity-H reverse /ToUnicode CMap, simple /Encoding + /Differences).
 * - True vector redaction (page + Form XObjects + inline-image pages) and searchable invisible OCR layer (`3 Tr`).
 */
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFFont,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  PDFStream,
  PDFString,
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

/** Inverts a 2D affine matrix `[a, b, c, d, e, f]`, returning `null` if singular. */
export function invertMatrix(m: Matrix): Matrix | null {
  const det = m[0] * m[3] - m[1] * m[2];
  if (!Number.isFinite(det) || Math.abs(det) < 1e-10) return null;
  const invDet = 1 / det;
  const a = m[3] * invDet;
  const b = -m[1] * invDet;
  const c = -m[2] * invDet;
  const d = m[0] * invDet;
  const e = -(a * m[4] + c * m[5]);
  const f = -(b * m[4] + d * m[5]);
  return [a, b, c, d, e, f];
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
  | 'op'
  | 'inlineImage'
  | 'corrupt';

export interface CtsToken {
  kind: CtsTokenKind;
  start: number;
  end: number;
  raw: string;
}

function isTokenBoundary(src: string, idx: number): boolean {
  if (idx < 0 || idx >= src.length) return true;
  const ch = src[idx];
  return CTS_WS.has(ch) || CTS_DELIM.has(ch);
}

/**
 * Skips a PDF inline image (`BI` <dict> `ID` <1-ws> <binary-data> `EI`) starting at `afterBi`.
 * Respects `/L` or `/Length` if specified in the inline dictionary; otherwise scans for a valid `EI` boundary.
 * Returns the end offset right after `EI`, or `-1` if the inline image is truncated/corrupt.
 */
function skipInlineImage(src: string, afterBi: number): number {
  const n = src.length;
  let i = afterBi;
  let explicitLength: number | null = null;
  let lastKey: string | null = null;
  let foundId = false;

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
    if (ch === '(') {
      let depth = 0;
      i++;
      while (i < n) {
        if (src[i] === '\\') {
          i += 2;
          continue;
        }
        if (src[i] === '(') depth++;
        else if (src[i] === ')') {
          if (depth === 0) {
            i++;
            break;
          }
          depth--;
        }
        i++;
      }
      lastKey = null;
      continue;
    }
    if (ch === '<') {
      if (src[i + 1] === '<') {
        i += 2;
        continue;
      }
      const close = src.indexOf('>', i + 1);
      if (close === -1) return -1;
      i = close + 1;
      lastKey = null;
      continue;
    }
    if (ch === '>' || ch === '[' || ch === ']') {
      i += ch === '>' && src[i + 1] === '>' ? 2 : 1;
      continue;
    }
    if (ch === '/') {
      const kStart = i;
      i++;
      while (i < n && !CTS_WS.has(src[i]) && !CTS_DELIM.has(src[i])) i++;
      lastKey = src.slice(kStart, i);
      continue;
    }
    const wStart = i;
    while (i < n && !CTS_WS.has(src[i]) && !CTS_DELIM.has(src[i])) i++;
    const word = src.slice(wStart, i);
    if (word === 'ID') {
      foundId = true;
      break;
    }
    if ((lastKey === '/L' || lastKey === '/Length') && /^\d+$/.test(word)) {
      const parsed = parseInt(word, 10);
      if (Number.isFinite(parsed) && parsed >= 0) explicitLength = parsed;
    }
    lastKey = null;
  }

  if (!foundId) return -1;

  // PDF spec §8.9.7: single whitespace character follows `ID` (CRLF counts as single EOL)
  if (i < n) {
    if (src[i] === '\r' && src[i + 1] === '\n') i += 2;
    else if (CTS_WS.has(src[i])) i += 1;
  }
  const dataStart = i;

  if (explicitLength !== null) {
    // P2.6: When `/L` or `/Length` is declared, enforce exact payload boundary;
    // NEVER fall back to scanning arbitrary binary bytes for `EI` on mismatch.
    const afterData = dataStart + explicitLength;
    if (afterData > n) return -1;
    let j = afterData;
    while (j < n && CTS_WS.has(src[j])) j++;
    if (src.slice(j, j + 2) === 'EI' && isTokenBoundary(src, j + 2)) {
      return j + 2;
    }
    return -1;
  }

  // Scan forward for `EI` preceded by whitespace (or at dataStart) and followed by token boundary
  while (i < n) {
    const idx = src.indexOf('EI', i);
    if (idx === -1) return -1;
    const prevOk = idx === dataStart || CTS_WS.has(src[idx - 1]);
    const nextOk = isTokenBoundary(src, idx + 2);
    if (prevOk && nextOk) {
      return idx + 2;
    }
    i = idx + 2;
  }
  return -1;
}

/** Tokenizes a PDF content stream while preserving exact source byte/char offsets and safely skipping inline images. */
export function scanCtsTokens(src: string): CtsToken[] {
  const out: CtsToken[] = [];
  let i = 0;
  const n = src.length;
  let arrDepth = 0;
  let dictDepth = 0;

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
      let closed = false;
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
            closed = true;
            break;
          }
          depth--;
        }
        i++;
      }
      if (!closed) {
        out.push({kind: 'corrupt', start, end: n, raw: src.slice(start, n)});
        break;
      }
      out.push({kind: 'str', start, end: i, raw: src.slice(start, i)});
      continue;
    }
    if (ch === '<') {
      if (src[i + 1] === '<') {
        dictDepth++;
        out.push({kind: 'dictOpen', start, end: i + 2, raw: '<<'});
        i += 2;
        continue;
      }
      const close = src.indexOf('>', i + 1);
      if (close === -1) {
        out.push({kind: 'corrupt', start, end: n, raw: src.slice(start, n)});
        break;
      }
      i = close + 1;
      out.push({kind: 'hex', start, end: i, raw: src.slice(start, i)});
      continue;
    }
    if (ch === '>') {
      const two = src[i + 1] === '>';
      if (two) dictDepth = Math.max(0, dictDepth - 1);
      i += two ? 2 : 1;
      out.push({kind: 'dictClose', start, end: i, raw: two ? '>>' : '>'});
      continue;
    }
    if (ch === '[') {
      arrDepth++;
      i++;
      out.push({kind: 'arrOpen', start, end: i, raw: '['});
      continue;
    }
    if (ch === ']') {
      arrDepth = Math.max(0, arrDepth - 1);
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
    if (word === 'BI' && arrDepth === 0 && dictDepth === 0) {
      const endPos = skipInlineImage(src, i);
      if (endPos === -1) {
        out.push({kind: 'corrupt', start, end: n, raw: src.slice(start, n)});
        break;
      }
      out.push({kind: 'inlineImage', start, end: endPos, raw: 'BI..EI'});
      i = endPos;
      continue;
    }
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
    if (t.kind === 'corrupt') {
      ops.push({op: '__CORRUPT__', operands: [], start: t.start, end: t.end});
      pending = [];
      continue;
    }
    if (t.kind === 'inlineImage') {
      ops.push({op: '__INLINE_IMAGE__', operands: [], start: t.start, end: t.end});
      pending = [];
      continue;
    }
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
  /** Effective font size scaled by CTM × Tm. */
  fontSize: number;
  /** Raw `Tf` font size before CTM/Tm scaling. */
  rawFontSize: number;
  /** Font resource name from `Tf`, e.g. `/F1`. */
  fontKey: string;
  /** Combined 6-element text matrix (`ctm × tm`) in page user-space. */
  tm: Matrix;
  /** Stream-local 6-element text matrix (`tm`) before CTM. */
  localTm: Matrix;
  /** Active CTM at the moment of the operator. */
  ctm: Matrix;
  /** Horizontal scaling percentage (`Tz`, default 100). */
  tz: number;
  /** Character spacing (`Tc`, default 0). */
  tc: number;
  /** Word spacing (`Tw`, default 0). */
  tw: number;
  /** Text rise (`Ts`, default 0). */
  ts: number;
  /** Text rendering mode (`Tr`, default 0). */
  tr: number;
  /** Text leading (`TL`, default 0). */
  tl: number;
  /** Effective fill color as `[r, g, b]` in `0..1`. */
  fillColor: [number, number, number];
  /** Approximate run width (pt) in page user-space (includes TJ kerning and Tz). */
  approxWidth: number;
  /** Owner stream identifier: `'page'` or Form XObject path (e.g. `'xobj:/Fm1'`). */
  owner: string;
  /** Indirect stream reference when `owner !== 'page'`. */
  streamRef?: PDFRef;
  /** Optional replacement text when stripping side-effect operators (`'` / `"`). */
  replacementOp?: string;
}

function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
}

function cmykToRgb(c: number, m: number, y: number, k: number): [number, number, number] {
  const cc = clamp01(c);
  const mm = clamp01(m);
  const yy = clamp01(y);
  const kk = clamp01(k);
  return [
    clamp01((1 - cc) * (1 - kk)),
    clamp01((1 - mm) * (1 - kk)),
    clamp01((1 - yy) * (1 - kk)),
  ];
}

/** Counts bytes and spaces in a PDF literal string token `(...)`. */
function measureLiteralStringToken(raw: string): {bytes: number; spaces: number} {
  let bytes = 0;
  let spaces = 0;
  for (let i = 1; i < raw.length - 1; i++) {
    const ch = raw[i];
    if (ch === '\\') {
      const next = raw[i + 1];
      if (next === '\r' && raw[i + 2] === '\n') {
        i += 2;
        continue;
      }
      if (next === '\n' || next === '\r') {
        i += 1;
        continue;
      }
      if (next >= '0' && next <= '7') {
        let oct = next;
        if (raw[i + 2] >= '0' && raw[i + 2] <= '7') {
          oct += raw[i + 2];
          i++;
          if (raw[i + 2] >= '0' && raw[i + 2] <= '7') {
            oct += raw[i + 2];
            i++;
          }
        }
        i++;
        bytes++;
        if (parseInt(oct, 8) === 0x20) spaces++;
        continue;
      }
      i++;
      bytes++;
      continue;
    }
    bytes++;
    if (ch === ' ') spaces++;
  }
  return {bytes, spaces};
}

/** Measures glyph count and spaces in a PDF hex string token `<...>`. */
function measureHexStringToken(raw: string, isTwoByteFont: boolean): {glyphs: number; spaces: number} {
  const clean = raw.slice(1, -1).replace(/\s+/g, '');
  const byteCount = Math.ceil(clean.length / 2);
  if (byteCount === 0) return {glyphs: 0, spaces: 0};

  let twoByte = isTwoByteFont;
  if (!twoByte && byteCount >= 2 && byteCount % 2 === 0) {
    // Heuristic for Identity-H / 2-byte CID hex strings when font dict isn't inspected
    let zeroHighCount = 0;
    const pairs = byteCount / 2;
    for (let p = 0; p < pairs; p++) {
      if (clean.slice(p * 4, p * 4 + 2) === '00') zeroHighCount++;
    }
    if (zeroHighCount >= Math.max(1, Math.floor(pairs * 0.5))) {
      twoByte = true;
    }
  }

  if (twoByte) {
    const glyphs = Math.max(1, Math.floor(byteCount / 2));
    let spaces = 0;
    for (let p = 0; p < glyphs; p++) {
      const code = parseInt(clean.slice(p * 4, p * 4 + 4), 16);
      if (code === 0x0020 || code === 0x0003) spaces++;
    }
    return {glyphs, spaces};
  }

  let spaces = 0;
  for (let b = 0; b < byteCount; b++) {
    const code = parseInt(clean.slice(b * 2, b * 2 + 2), 16);
    if (code === 0x20) spaces++;
  }
  return {glyphs: byteCount, spaces};
}

function estimateStringAdvanceTextSpace(
  tok: CtsToken,
  rawFontSize: number,
  tz: number,
  tc: number,
  tw: number,
  isTwoByteFont: boolean
): number {
  const hScale = tz / 100;
  const fs = Math.abs(rawFontSize);
  if (tok.kind === 'str') {
    const {bytes, spaces} = measureLiteralStringToken(tok.raw);
    return (bytes * fs * 0.52 + bytes * tc + spaces * tw) * hScale;
  }
  if (tok.kind === 'hex') {
    const {glyphs, spaces} = measureHexStringToken(tok.raw, isTwoByteFont);
    return (glyphs * fs * 0.52 + glyphs * tc + spaces * tw) * hScale;
  }
  return 0;
}

export interface ScanContentOptions {
  initialCtm?: Matrix;
  owner?: string;
  streamRef?: PDFRef;
  /** Optional set of fontKeys (e.g. `'/F1'`) known to be 2-byte Type0/CID fonts. */
  twoByteFonts?: Set<string>;
  /** Optional callback invoked for each `Do` operator encountered. */
  onDo?: (xobjName: string, activeCtm: Matrix, nameStart: number, nameEnd: number) => void;
}

interface GraphicsTextState {
  ctm: Matrix;
  fontKey: string;
  fontSize: number;
  leading: number;
  tz: number;
  tc: number;
  tw: number;
  ts: number;
  tr: number;
  fillCs: string;
  fillColor: [number, number, number];
}

function cloneState(s: GraphicsTextState): GraphicsTextState {
  return {
    ctm: [...s.ctm] as Matrix,
    fontKey: s.fontKey,
    fontSize: s.fontSize,
    leading: s.leading,
    tz: s.tz,
    tc: s.tc,
    tw: s.tw,
    ts: s.ts,
    tr: s.tr,
    fillCs: s.fillCs,
    fillColor: [s.fillColor[0], s.fillColor[1], s.fillColor[2]],
  };
}

/**
 * Lists text-showing operators in a content stream with full graphics/text state tracking.
 * Safely skips valid inline images (`BI`..`ID`..`EI`).
 * Returns `null` only when the stream is genuinely corrupt/unparseable (e.g. truncated inline image or unclosed string).
 */
export function scanContentTextOps(
  content: string,
  options?: ScanContentOptions
): ContentTextOp[] | null {
  const tokens = scanCtsTokens(content);
  if (tokens.some((t) => t.kind === 'corrupt')) return null;

  const ops = groupCtsOps(tokens);
  const initialCtm: Matrix = options?.initialCtm
    ? ([...options.initialCtm] as Matrix)
    : ([...IDENTITY_MATRIX] as Matrix);
  const owner = options?.owner ?? 'page';
  const streamRef = options?.streamRef;
  const twoByteFonts = options?.twoByteFonts;

  let st: GraphicsTextState = {
    ctm: initialCtm,
    fontKey: '',
    fontSize: 12,
    leading: 0,
    tz: 100,
    tc: 0,
    tw: 0,
    ts: 0,
    tr: 0,
    fillCs: 'DeviceGray',
    fillColor: [0, 0, 0],
  };
  const stack: GraphicsTextState[] = [];
  let tm: Matrix = [...IDENTITY_MATRIX] as Matrix;
  let tlm: Matrix = [...IDENTITY_MATRIX] as Matrix;
  const result: ContentTextOp[] = [];

  const nextLine = () => {
    tlm = mulMatrix(tlm, [1, 0, 0, 1, 0, -st.leading]);
    tm = [...tlm] as Matrix;
  };

  for (const o of ops) {
    if (o.op === '__CORRUPT__') return null;
    if (o.op === '__INLINE_IMAGE__') continue;

    const nums = o.operands
      .filter((t) => t.kind === 'num')
      .map((t) => parseFloat(t.raw))
      .filter((v) => Number.isFinite(v));
    const names = o.operands.filter((t) => t.kind === 'name');

    switch (o.op) {
      case 'q':
        stack.push(cloneState(st));
        break;
      case 'Q':
        st = stack.pop() ?? {
          ctm: [...initialCtm] as Matrix,
          fontKey: '',
          fontSize: 12,
          leading: 0,
          tz: 100,
          tc: 0,
          tw: 0,
          ts: 0,
          tr: 0,
          fillCs: 'DeviceGray',
          fillColor: [0, 0, 0],
        };
        break;
      case 'cm':
        if (nums.length >= 6) st.ctm = mulMatrix(st.ctm, nums.slice(-6) as Matrix);
        break;
      case 'BT':
        tm = [...IDENTITY_MATRIX] as Matrix;
        tlm = [...IDENTITY_MATRIX] as Matrix;
        break;
      case 'ET':
        break;
      case 'Tf':
        if (names.length >= 1) st.fontKey = names[names.length - 1].raw;
        if (nums.length >= 1) st.fontSize = nums[nums.length - 1];
        break;
      case 'TL':
        if (nums.length >= 1) st.leading = nums[nums.length - 1];
        break;
      case 'Tz':
        if (nums.length >= 1) st.tz = nums[nums.length - 1];
        break;
      case 'Tc':
        if (nums.length >= 1) st.tc = nums[nums.length - 1];
        break;
      case 'Tw':
        if (nums.length >= 1) st.tw = nums[nums.length - 1];
        break;
      case 'Ts':
        if (nums.length >= 1) st.ts = nums[nums.length - 1];
        break;
      case 'Tr':
        if (nums.length >= 1) st.tr = Math.round(nums[nums.length - 1]);
        break;
      case 'g':
        if (nums.length >= 1) {
          const g = clamp01(nums[nums.length - 1]);
          st.fillCs = 'DeviceGray';
          st.fillColor = [g, g, g];
        }
        break;
      case 'rg':
        if (nums.length >= 3) {
          const [r, g, b] = nums.slice(-3);
          st.fillCs = 'DeviceRGB';
          st.fillColor = [clamp01(r), clamp01(g), clamp01(b)];
        }
        break;
      case 'k':
        if (nums.length >= 4) {
          const [c, m, y, k] = nums.slice(-4);
          st.fillCs = 'DeviceCMYK';
          st.fillColor = cmykToRgb(c, m, y, k);
        }
        break;
      case 'cs':
        if (names.length >= 1) {
          st.fillCs = names[names.length - 1].raw.replace(/^\//, '');
        }
        break;
      case 'sc':
      case 'scn':
        if (nums.length === 1) {
          const g = clamp01(nums[0]);
          st.fillColor = [g, g, g];
        } else if (nums.length === 3) {
          st.fillColor = [clamp01(nums[0]), clamp01(nums[1]), clamp01(nums[2])];
        } else if (nums.length >= 4) {
          const [c, m, y, k] = nums.slice(-4);
          st.fillColor = cmykToRgb(c, m, y, k);
        }
        break;
      case 'Td':
        if (nums.length >= 2) {
          tlm = mulMatrix(tlm, [1, 0, 0, 1, nums[0], nums[1]]);
          tm = [...tlm] as Matrix;
        }
        break;
      case 'TD':
        if (nums.length >= 2) {
          st.leading = -nums[1];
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
      case 'Do':
        if (options?.onDo && names.length >= 1) {
          const nameTok = names[names.length - 1];
          options.onDo(nameTok.raw, [...st.ctm] as Matrix, nameTok.start, nameTok.end);
        }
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
          if (nums.length >= 2) {
            st.tw = nums[0];
            st.tc = nums[1];
          }
          nextLine();
          replacementOp =
            nums.length >= 2 ? `${nums[0]} Tw ${nums[1]} Tc T*` : 'T*';
        }

        const localTmSnap: Matrix = [...tm] as Matrix;
        const mBase = mulMatrix(st.ctm, tm);
        const m = st.ts !== 0 ? mulMatrix(mBase, [1, 0, 0, 1, 0, st.ts]) : mBase;
        const scaleX = Math.hypot(m[0], m[1]) || 1;
        const scaleY = Math.hypot(m[2], m[3]) || scaleX;
        const isTwoByte = twoByteFonts ? twoByteFonts.has(st.fontKey) : false;

        let localAdvance = 0;
        if (o.op === 'TJ') {
          const hScale = st.tz / 100;
          for (const t of o.operands) {
            if (t.kind === 'str' || t.kind === 'hex') {
              localAdvance += estimateStringAdvanceTextSpace(
                t,
                st.fontSize,
                st.tz,
                st.tc,
                st.tw,
                isTwoByte
              );
            } else if (t.kind === 'num') {
              const adj = parseFloat(t.raw);
              if (Number.isFinite(adj)) {
                localAdvance += (-adj / 1000) * Math.abs(st.fontSize) * hScale;
              }
            }
          }
        } else {
          for (const t of o.operands) {
            if (t.kind === 'str' || t.kind === 'hex') {
              localAdvance += estimateStringAdvanceTextSpace(
                t,
                st.fontSize,
                st.tz,
                st.tc,
                st.tw,
                isTwoByte
              );
            }
          }
        }

        result.push({
          op: o.op as ContentTextOp['op'],
          start: o.start,
          end: o.end,
          x: m[4],
          y: m[5],
          fontSize: Math.max(1, Math.abs(st.fontSize * scaleY)),
          rawFontSize: st.fontSize,
          fontKey: st.fontKey,
          tm: m,
          localTm: localTmSnap,
          ctm: [...st.ctm] as Matrix,
          tz: st.tz,
          tc: st.tc,
          tw: st.tw,
          ts: st.ts,
          tr: st.tr,
          tl: st.leading,
          fillColor: [st.fillColor[0], st.fillColor[1], st.fillColor[2]],
          approxWidth: Math.max(0, Math.abs(localAdvance * scaleX)),
          owner,
          streamRef,
          replacementOp,
        });

        // Advance text matrix horizontally for subsequent runs on the same line
        if (Number.isFinite(localAdvance) && localAdvance !== 0) {
          tm = mulMatrix(tm, [1, 0, 0, 1, localAdvance, 0]);
        }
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

/** Checks whether a text operator's baseline & horizontal/vertical run span meaningfully intersects `rect`. */
function opIntersectsRect(op: ContentTextOp, rect: PdfRectBox): {hit: boolean; fullyInside: boolean} {
  const padY = Math.max(2.5, op.fontSize * 0.28);
  const padX = 2.5;
  const dirLen = Math.hypot(op.tm[0], op.tm[1]) || 1;
  const ux = op.tm[0] / dirLen;
  const uy = op.tm[1] / dirLen;
  const ex = op.x + ux * op.approxWidth;
  const ey = op.y + uy * op.approxWidth;

  if (Math.abs(ux) >= Math.abs(uy)) {
    // Horizontal (0° or 180°) text baseline
    const yMid = (op.y + ey) / 2;
    const baselineInY =
      (op.y >= rect.y0 - padY && op.y <= rect.y1 + padY) ||
      (yMid >= rect.y0 - padY && yMid <= rect.y1 + padY);
    if (!baselineInY) return {hit: false, fullyInside: false};

    const minX = Math.min(op.x, ex);
    const maxX = Math.max(op.x, ex);
    if (op.approxWidth <= 1) {
      const inside = op.x >= rect.x0 - padX && op.x <= rect.x1 + padX;
      return {hit: inside, fullyInside: inside};
    }
    const overlap = Math.min(maxX, rect.x1 + padX) - Math.max(minX, rect.x0 - padX);
    const startInside = op.x >= rect.x0 - padX && op.x <= rect.x1 + padX;
    const hit = startInside || overlap >= Math.min(op.approxWidth * 0.25, 4);
    const fullyInside =
      minX >= rect.x0 - padX - op.fontSize * 0.5 &&
      maxX <= rect.x1 + padX + op.fontSize * 0.5;
    return {hit, fullyInside};
  }

  // Vertical (90° or 270°) text baseline
  const xMid = (op.x + ex) / 2;
  const baselineInX =
    (op.x >= rect.x0 - padY && op.x <= rect.x1 + padY) ||
    (xMid >= rect.x0 - padY && xMid <= rect.x1 + padY);
  if (!baselineInX) return {hit: false, fullyInside: false};

  const minY = Math.min(op.y, ey);
  const maxY = Math.max(op.y, ey);
  if (op.approxWidth <= 1) {
    const inside = op.y >= rect.y0 - padX && op.y <= rect.y1 + padX;
    return {hit: inside, fullyInside: inside};
  }
  const overlap = Math.min(maxY, rect.y1 + padX) - Math.max(minY, rect.y0 - padX);
  const startInside = op.y >= rect.y0 - padX && op.y <= rect.y1 + padX;
  const hit = startInside || overlap >= Math.min(op.approxWidth * 0.25, 4);
  const fullyInside =
    minY >= rect.y0 - padX - op.fontSize * 0.5 &&
    maxY <= rect.y1 + padX + op.fontSize * 0.5;
  return {hit, fullyInside};
}

/**
 * Attempts partial splitting of a `TJ` operator when only a subset of its string elements fall inside `rect`.
 * Preserves untouched strings and converts stripped strings into equivalent numeric kerning offsets so
 * subsequent glyphs remain at their exact original coordinates.
 * Returns `null` if all strings are stripped (caller should delete the entire operator), or the rewritten `TJ` string.
 */
function formatKernNum(val: number): string {
  if (!Number.isFinite(val) || Math.abs(val) < 0.005) return '0';
  const rounded = Math.round(val * 100) / 100;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

function unescapePdfLiteral(raw: string): string | null {
  if (!raw.startsWith('(') || !raw.endsWith(')')) return null;
  let out = '';
  for (let i = 1; i < raw.length - 1; i++) {
    const ch = raw[i];
    if (ch === '\\' && i + 1 < raw.length - 1) {
      const next = raw[++i];
      // ISO 32000-1 §7.3.4.2: backslash followed by EOL (\r, \n, or \r\n) is a line continuation (ignored)
      if (next === '\r') {
        if (i + 1 < raw.length - 1 && raw[i + 1] === '\n') i++;
        continue;
      }
      if (next === '\n') {
        continue;
      }
      if (next === 'n') out += '\n';
      else if (next === 'r') out += '\r';
      else if (next === 't') out += '\t';
      else if (next === 'b') out += '\b';
      else if (next === 'f') out += '\f';
      else if (next === '(' || next === ')' || next === '\\') out += next;
      else if (next >= '0' && next <= '7') {
        let oct = next;
        if (i + 1 < raw.length - 1 && raw[i + 1] >= '0' && raw[i + 1] <= '7') oct += raw[++i];
        if (i + 1 < raw.length - 1 && raw[i + 1] >= '0' && raw[i + 1] <= '7') oct += raw[++i];
        out += String.fromCharCode(parseInt(oct, 8) & 0xff);
      } else {
        out += next;
      }
    } else {
      out += ch;
    }
  }
  return out;
}

function escapePdfLiteralText(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const code = text.charCodeAt(i);
    if (ch === '\\' || ch === '(' || ch === ')') out += '\\' + ch;
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else if (ch === '\b') out += '\\b';
    else if (ch === '\f') out += '\\f';
    else if (code < 0x20 || code === 0x7f) out += '\\' + (code & 0xff).toString(8).padStart(3, '0');
    else out += ch;
  }
  return `(${out})`;
}

/**
 * Splits a multi-word PDF literal string on ASCII space/tab word boundaries when `rect` only covers
 * a subset of words. Preserves NBSP (`\u00A0`) and control bytes intact; keeps untouched outer words
 * in place and converts stripped words into precision kerning offsets.
 */
function splitLiteralByWords(
  rawLit: string,
  startCursorLocal: number,
  totalAdvLocal: number,
  op: ContentTextOp,
  rect: PdfRectBox,
  ux: number,
  uy: number,
  scaleX: number,
  hScale: number,
  isHoriz: boolean,
  padX: number
): {parts: string[]; kept: number; stripped: number} | null {
  const decoded = unescapePdfLiteral(rawLit);
  if (!decoded || decoded.length < 3 || !/[ \t]/.test(decoded)) return null;
  const segments = decoded.match(/[^ \t]+|[ \t]+/g);
  if (!segments || segments.length < 3) return null;

  const totalChars = decoded.length || 1;
  const denom = Math.abs(op.rawFontSize) * hScale;
  const parts: string[] = [];
  let kept = 0;
  let stripped = 0;
  let segOffset = 0;

  for (const seg of segments) {
    const segAdv = (seg.length / totalChars) * totalAdvLocal;
    const segStart = startCursorLocal + segOffset;
    const segEnd = segStart + segAdv;
    const px0 = op.x + ux * (segStart * scaleX);
    const py0 = op.y + uy * (segStart * scaleX);
    const px1 = op.x + ux * (segEnd * scaleX);
    const py1 = op.y + uy * (segEnd * scaleX);

    let inRect: boolean;
    if (isHoriz) {
      const midX = (Math.min(px0, px1) + Math.max(px0, px1)) / 2;
      inRect = midX >= rect.x0 - padX && midX <= rect.x1 + padX;
    } else {
      const midY = (Math.min(py0, py1) + Math.max(py0, py1)) / 2;
      inRect = midY >= rect.y0 - padX && midY <= rect.y1 + padX;
    }

    if (inRect) {
      stripped++;
      if (denom > 0.01 && segAdv !== 0) {
        const kern = (-segAdv / denom) * 1000;
        const kStr = formatKernNum(kern);
        if (kStr !== '0') parts.push(kStr);
      }
    } else {
      if (/[^ \t]/.test(seg)) kept++;
      parts.push(escapePdfLiteralText(seg));
    }
    segOffset += segAdv;
  }

  if (kept === 0 || stripped === 0) return null;
  return {parts, kept, stripped};
}

/**
 * Attempts partial splitting of a `TJ` operator when only a subset of its string elements (or words
 * within a multi-word literal) fall inside `rect`. Preserves untouched strings/words and converts
 * stripped segments into precision floating-point numeric kerning offsets.
 */
function splitPartialTjOp(
  opSlice: string,
  op: ContentTextOp,
  rect: PdfRectBox,
  twoByteFonts?: Set<string>
): {rewritten: string | null; strippedAny: boolean; partialSplit: boolean} {
  const tokens = scanCtsTokens(opSlice);
  const openIdx = tokens.findIndex((t) => t.kind === 'arrOpen');
  const closeIdx = tokens.map((t) => t.kind).lastIndexOf('arrClose');
  if (openIdx === -1 || closeIdx <= openIdx) return {rewritten: null, strippedAny: true, partialSplit: false};

  const inner = tokens.slice(openIdx + 1, closeIdx);
  const dirLen = Math.hypot(op.tm[0], op.tm[1]) || 1;
  const ux = op.tm[0] / dirLen;
  const uy = op.tm[1] / dirLen;
  const scaleX = dirLen;
  const hScale = op.tz / 100 || 1;
  const isTwoByte = twoByteFonts ? twoByteFonts.has(op.fontKey) : false;
  const padX = 2.5;
  const isHoriz = Math.abs(ux) >= Math.abs(uy);

  let cursorLocal = 0;
  let keptStrings = 0;
  let strippedStrings = 0;
  const outParts: string[] = [];

  for (const tok of inner) {
    if (tok.kind === 'num') {
      const adj = parseFloat(tok.raw);
      if (Number.isFinite(adj)) {
        cursorLocal += (-adj / 1000) * Math.abs(op.rawFontSize) * hScale;
      }
      outParts.push(tok.raw);
      continue;
    }
    if (tok.kind === 'str' || tok.kind === 'hex') {
      const advLocal = estimateStringAdvanceTextSpace(
        tok,
        op.rawFontSize,
        op.tz,
        op.tc,
        op.tw,
        isTwoByte
      );
      const px0 = op.x + ux * (cursorLocal * scaleX);
      const py0 = op.y + uy * (cursorLocal * scaleX);
      const px1 = op.x + ux * ((cursorLocal + advLocal) * scaleX);
      const py1 = op.y + uy * ((cursorLocal + advLocal) * scaleX);

      const minSpan = isHoriz ? Math.min(px0, px1) : Math.min(py0, py1);
      const maxSpan = isHoriz ? Math.max(px0, px1) : Math.max(py0, py1);
      const r0 = isHoriz ? rect.x0 - padX : rect.y0 - padX;
      const r1 = isHoriz ? rect.x1 + padX : rect.y1 + padX;
      const elemFullyInside = minSpan >= r0 && maxSpan <= r1;
      const elemIntersects = maxSpan >= r0 && minSpan <= r1;

      if (tok.kind === 'str' && !isTwoByte && elemIntersects && !elemFullyInside) {
        const wordSplit = splitLiteralByWords(
          tok.raw,
          cursorLocal,
          advLocal,
          op,
          rect,
          ux,
          uy,
          scaleX,
          hScale,
          isHoriz,
          padX
        );
        if (wordSplit) {
          keptStrings += wordSplit.kept;
          strippedStrings += wordSplit.stripped;
          outParts.push(...wordSplit.parts);
          cursorLocal += advLocal;
          continue;
        }
      }

      const mid = (minSpan + maxSpan) / 2;
      const elemInRect = mid >= r0 && mid <= r1;

      if (elemInRect) {
        strippedStrings++;
        const denom = Math.abs(op.rawFontSize) * hScale;
        if (denom > 0.01 && advLocal !== 0) {
          const kernStr = formatKernNum((-advLocal / denom) * 1000);
          if (kernStr !== '0') outParts.push(kernStr);
        }
      } else {
        keptStrings++;
        outParts.push(tok.raw);
      }
      cursorLocal += advLocal;
    }
  }

  if (strippedStrings === 0) return {rewritten: opSlice, strippedAny: false, partialSplit: false};
  if (keptStrings === 0) return {rewritten: null, strippedAny: true, partialSplit: false};
  return {rewritten: `[${outParts.join(' ')}] TJ`, strippedAny: true, partialSplit: true};
}

/**
 * Attempts word-level partial splitting of a multi-word `Tj` literal when `rect` only covers part of it.
 */
function splitPartialTjSingleOp(
  opSlice: string,
  op: ContentTextOp,
  rect: PdfRectBox,
  twoByteFonts?: Set<string>
): {rewritten: string | null; partialSplit: boolean} {
  const isTwoByte = twoByteFonts ? twoByteFonts.has(op.fontKey) : false;
  if (isTwoByte) return {rewritten: null, partialSplit: false};
  const tokens = scanCtsTokens(opSlice);
  const strTok = tokens.find((t) => t.kind === 'str');
  if (!strTok) return {rewritten: null, partialSplit: false};

  const dirLen = Math.hypot(op.tm[0], op.tm[1]) || 1;
  const ux = op.tm[0] / dirLen;
  const uy = op.tm[1] / dirLen;
  const scaleX = dirLen;
  const hScale = op.tz / 100 || 1;
  const isHoriz = Math.abs(ux) >= Math.abs(uy);
  const advLocal = estimateStringAdvanceTextSpace(strTok, op.rawFontSize, op.tz, op.tc, op.tw, false);
  const split = splitLiteralByWords(
    strTok.raw,
    0,
    advLocal,
    op,
    rect,
    ux,
    uy,
    scaleX,
    hScale,
    isHoriz,
    2.5
  );
  if (!split) return {rewritten: null, partialSplit: false};
  return {rewritten: `[${split.parts.join(' ')}] TJ`, partialSplit: true};
}

/**
 * Removes (or partially splits for `TJ` / multi-word `Tj`) text-showing operators intersecting `rect`
 * and returns the updated stream, removed `ContentTextOp` snapshots, and any ops where partial overlap
 * required either partial splitting or full-run fallback replacement.
 */
export function removeTextOpsInRectDetailed(
  content: string,
  rect: PdfRectBox,
  options?: ScanContentOptions
): {content: string; removed: ContentTextOp[]; partialWarnings: ContentTextOp[]} {
  const ops = scanContentTextOps(content, options);
  if (!ops) return {content, removed: [], partialWarnings: []};

  const edits: Array<{op: ContentTextOp; replacement: string}> = [];
  const partialWarnings: ContentTextOp[] = [];
  for (const op of ops) {
    const check = opIntersectsRect(op, rect);
    if (!check.hit) continue;
    if (op.op === 'TJ' && !check.fullyInside) {
      const split = splitPartialTjOp(
        content.slice(op.start, op.end),
        op,
        rect,
        options?.twoByteFonts
      );
      if (!split.strippedAny) continue;
      if (split.partialSplit) partialWarnings.push(op);
      edits.push({op, replacement: split.rewritten ?? ''});
    } else if (op.op === 'Tj' && !check.fullyInside) {
      const split = splitPartialTjSingleOp(
        content.slice(op.start, op.end),
        op,
        rect,
        options?.twoByteFonts
      );
      partialWarnings.push(op);
      edits.push({op, replacement: split.rewritten ?? (op.replacementOp ?? '')});
    } else {
      if (!check.fullyInside) partialWarnings.push(op);
      edits.push({op, replacement: op.replacementOp ?? ''});
    }
  }

  if (edits.length === 0) return {content, removed: [], partialWarnings: []};
  let out = content;
  for (const e of [...edits].sort((a, b) => b.op.start - a.op.start)) {
    out = out.slice(0, e.op.start) + e.replacement + out.slice(e.op.end);
  }
  return {content: out, removed: edits.map((e) => e.op), partialWarnings};
}

/**
 * Removes text-showing operators whose baseline and run span fall within the given PDF user-space rect.
 * Preserves line progression (`T*`) when stripping `'` / `"` so subsequent lines inside BT..ET do not shift.
 */
export function removeTextOpsInRect(
  content: string,
  rect: PdfRectBox
): {content: string; removed: number} {
  const res = removeTextOpsInRectDetailed(content, rect);
  return {content: res.content, removed: res.removed.length};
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

export function decodeAnyStream(stream: PDFStream): Uint8Array {
  if (stream instanceof PDFRawStream) return decodePDFRawStream(stream).decode();
  const raw = {dict: stream.dict, contents: stream.getContents()} as PDFRawStream;
  return decodePDFRawStream(raw).decode();
}

/** Resolves a page's effective `/Resources` dictionary, walking `/Parent` inheritance chain if needed. */
export function resolvePageResources(doc: PDFDocument, pageNode: PDFDict): PDFDict | null {
  let curr: PDFDict | undefined = pageNode;
  let guard = 0;
  while (curr && guard < 16) {
    guard++;
    const res = curr.lookupMaybe(PDFName.of('Resources'), PDFDict);
    if (res) return res;
    curr = curr.lookupMaybe(PDFName.of('Parent'), PDFDict);
  }
  return null;
}

/** Collects font keys in `/Resources /Font` that are `/Subtype /Type0` (2-byte CID fonts). */
function collectTwoByteFontKeys(doc: PDFDocument, resources: PDFDict | null): Set<string> {
  const out = new Set<string>();
  if (!resources) return out;
  try {
    const fonts = resources.lookupMaybe(PDFName.of('Font'), PDFDict);
    if (!fonts) return out;
    for (const [k, v] of fonts.entries()) {
      const fDict = doc.context.lookup(v);
      if (fDict instanceof PDFDict) {
        const sub = fDict.lookup(PDFName.of('Subtype'));
        if (sub === PDFName.of('Type0')) {
          out.add(k.toString());
        }
      }
    }
  } catch {
    // ignore malformed font resource dictionary
  }
  return out;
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

/** Replaces a page's `/Contents` with a newly Flate-compressed stream wrapped in a PDFArray (safe for subsequent pdf-lib draws). */
export function replacePageContent(
  doc: PDFDocument,
  pageIndex: number,
  content: string
): void {
  const stream = doc.context.flateStream(latin1ToBytes(content));
  const ref = doc.context.register(stream);
  doc.getPage(pageIndex).node.set(PDFName.of('Contents'), doc.context.obj([ref]));
}

/**
 * Replaces an indirect Form XObject (or other) stream's payload with newly Flate-compressed Latin-1 content
 * while preserving its dictionary (`/Subtype`, `/BBox`, `/Matrix`, `/Resources`, etc.) and indirect reference.
 */
export function replaceStreamContent(
  doc: PDFDocument,
  streamRef: PDFRef,
  content: string
): boolean {
  try {
    const existing = doc.context.lookup(streamRef);
    if (!(existing instanceof PDFStream)) return false;
    const newDict = existing.dict.clone(doc.context);
    newDict.delete(PDFName.of('Filter'));
    newDict.delete(PDFName.of('DecodeParms'));
    newDict.delete(PDFName.of('Length'));
    const compressed = doc.context.flateStream(latin1ToBytes(content));
    const filterVal = compressed.dict.get(PDFName.of('Filter'));
    const lengthVal = compressed.dict.get(PDFName.of('Length'));
    if (filterVal) newDict.set(PDFName.of('Filter'), filterVal);
    if (lengthVal) newDict.set(PDFName.of('Length'), lengthVal);
    const updated = PDFRawStream.of(newDict, compressed.contents);
    doc.context.assign(streamRef, updated);
    return true;
  } catch {
    return false;
  }
}

export interface PageStreamUnit {
  owner: string;
  streamRef: PDFRef | null;
  content: string;
  ctm: Matrix;
  resources: PDFDict | null;
  twoByteFonts: Set<string>;
  isFormXObject: boolean;
  ops: ContentTextOp[];
  /** Index of the parent stream unit in `scanned.streams` when this unit is a Form XObject invocation. */
  parentUnitIdx?: number;
  /** Parent's `/Resources` dict that owns the `/XObject` entry for this Form XObject invocation. */
  parentResources?: PDFDict | null;
  /** Raw PDF name token (e.g. `'/Fm1'`) used by the parent `Do` operator that invoked this Form XObject. */
  doName?: string;
  /** Character offset of `doName` start in the parent stream's initial content string. */
  doNameStart?: number;
  /** Character offset of `doName` end in the parent stream's initial content string. */
  doNameEnd?: number;
}

/**
 * Clones an existing Form XObject stream (`streamRef`) into a brand-new indirect object so editing
 * one instance of a shared Form XObject never mutates other instances on the same or other pages (O-2).
 */
export function cloneFormXObjectStream(
  doc: PDFDocument,
  sourceRef: PDFRef,
  newContent: string
): PDFRef | null {
  try {
    const existing = doc.context.lookup(sourceRef);
    if (!(existing instanceof PDFStream)) return null;
    const newDict = existing.dict.clone(doc.context);
    const origRes = existing.dict.lookupMaybe(PDFName.of('Resources'), PDFDict);
    if (origRes) {
      const clonedRes = origRes.clone(doc.context);
      const origFonts = origRes.lookupMaybe(PDFName.of('Font'), PDFDict);
      if (origFonts) {
        clonedRes.set(PDFName.of('Font'), origFonts.clone(doc.context));
      }
      const origXObjs = origRes.lookupMaybe(PDFName.of('XObject'), PDFDict);
      if (origXObjs) {
        clonedRes.set(PDFName.of('XObject'), origXObjs.clone(doc.context));
      }
      newDict.set(PDFName.of('Resources'), clonedRes);
    }
    newDict.delete(PDFName.of('Filter'));
    newDict.delete(PDFName.of('DecodeParms'));
    newDict.delete(PDFName.of('Length'));
    const compressed = doc.context.flateStream(latin1ToBytes(newContent));
    const filterVal = compressed.dict.get(PDFName.of('Filter'));
    const lengthVal = compressed.dict.get(PDFName.of('Length'));
    if (filterVal) newDict.set(PDFName.of('Filter'), filterVal);
    if (lengthVal) newDict.set(PDFName.of('Length'), lengthVal);
    const clonedStream = PDFRawStream.of(newDict, compressed.contents);
    return doc.context.register(clonedStream);
  } catch {
    return null;
  }
}

/**
 * Counts how many XObject resource entries across all pages and Form XObjects in `doc` reference
 * `targetRef`, so callers know whether mutating `targetRef` in-place would affect another page/owner.
 */
export function countXObjectRefUsagesInDoc(doc: PDFDocument, targetRef: PDFRef): number {
  const targetKey = targetRef.toString();
  let count = 0;
  const visitedDicts = new Set<PDFDict>();
  const walkResources = (res: PDFDict | null | undefined) => {
    if (!res || visitedDicts.has(res)) return;
    visitedDicts.add(res);
    const xobj = res.lookupMaybe(PDFName.of('XObject'), PDFDict);
    if (!xobj) return;
    for (const [, rawVal] of xobj.entries()) {
      if (rawVal instanceof PDFRef && rawVal.toString() === targetKey) {
        count++;
      }
      const resolved = doc.context.lookup(rawVal);
      if (resolved instanceof PDFStream && resolved.dict.lookup(PDFName.of('Subtype')) === PDFName.of('Form')) {
        const subRes = resolved.dict.lookupMaybe(PDFName.of('Resources'), PDFDict);
        if (subRes) walkResources(subRes);
      }
    }
  };
  for (let i = 0; i < doc.getPageCount(); i++) {
    const page = doc.getPage(i);
    walkResources(resolvePageResources(doc, page.node));
  }
  return count;
}

function readMatrixFromDict(doc: PDFDocument, dict: PDFDict): Matrix {
  const matRaw = dict.get(PDFName.of('Matrix'));
  if (!matRaw) return [...IDENTITY_MATRIX] as Matrix;
  const resolved = doc.context.lookup(matRaw);
  if (!(resolved instanceof PDFArray) || resolved.size() < 6) {
    return [...IDENTITY_MATRIX] as Matrix;
  }
  const vals: number[] = [];
  for (let i = 0; i < 6; i++) {
    const item = doc.context.lookup(resolved.get(i));
    vals.push(item instanceof PDFNumber ? item.asNumber() : IDENTITY_MATRIX[i]);
  }
  return vals as Matrix;
}

/**
 * Recursively scans a page's `/Contents` and all referenced `/Subtype /Form` XObjects (up to depth 8
 * with cycle protection) returning every stream unit and flattened text operator list in page user-space.
 */
export function scanPageTextOpsRecursive(
  doc: PDFDocument,
  pageIndex: number
): {streams: PageStreamUnit[]; ops: ContentTextOp[]; supported: boolean} {
  const pageContent = decodePageContent(doc, pageIndex);
  if (pageContent == null) return {streams: [], ops: [], supported: false};

  const page = doc.getPage(pageIndex);
  const rootResources = resolvePageResources(doc, page.node);
  const streams: PageStreamUnit[] = [];
  const allOps: ContentTextOp[] = [];
  let supported = true;
  let totalVisited = 0;
  const MAX_DEPTH = 8;
  const MAX_STREAMS = 64;

  const scanUnit = (
    owner: string,
    streamRef: PDFRef | null,
    content: string,
    ctm: Matrix,
    resources: PDFDict | null,
    isFormXObject: boolean,
    depth: number,
    ancestors: Set<string>,
    invokeMeta?: {
      parentUnitIdx: number;
      parentResources: PDFDict | null;
      doName: string;
      doNameStart: number;
      doNameEnd: number;
    }
  ) => {
    const twoByteFonts = collectTwoByteFontKeys(doc, resources);
    const pendingDos: Array<{name: string; activeCtm: Matrix; nameStart: number; nameEnd: number}> = [];
    const ops = scanContentTextOps(content, {
      initialCtm: ctm,
      owner,
      streamRef: streamRef ?? undefined,
      twoByteFonts,
      onDo: (name, activeCtm, nameStart, nameEnd) => {
        pendingDos.push({name, activeCtm, nameStart, nameEnd});
      },
    });
    if (ops === null) {
      supported = false;
      return;
    }

    const myUnitIdx = streams.length;
    streams.push({
      owner,
      streamRef,
      content,
      ctm,
      resources,
      twoByteFonts,
      isFormXObject,
      ops,
      parentUnitIdx: invokeMeta?.parentUnitIdx,
      parentResources: invokeMeta?.parentResources,
      doName: invokeMeta?.doName,
      doNameStart: invokeMeta?.doNameStart,
      doNameEnd: invokeMeta?.doNameEnd,
    });
    allOps.push(...ops);

    if (depth >= MAX_DEPTH || !resources) return;
    const xobjDict = resources.lookupMaybe(PDFName.of('XObject'), PDFDict);
    if (!xobjDict) return;

    for (const d of pendingDos) {
      if (totalVisited >= MAX_STREAMS) break;
      const key = PDFName.of(d.name.replace(/^\//, ''));
      const rawRef = xobjDict.get(key);
      if (!rawRef) continue;
      const obj = doc.context.lookup(rawRef);
      if (!(obj instanceof PDFStream)) continue;
      const subtype = obj.dict.lookup(PDFName.of('Subtype'));
      if (subtype !== PDFName.of('Form')) continue;

      const ref = rawRef instanceof PDFRef ? rawRef : null;
      const refTag = ref ? ref.toString() : `${owner}>${d.name}`;
      if (ancestors.has(refTag)) continue;

      let decodedForm: string;
      try {
        decodedForm = bytesToLatin1(decodeAnyStream(obj));
      } catch {
        supported = false;
        continue;
      }

      totalVisited++;
      const formMatrix = readMatrixFromDict(doc, obj.dict);
      const childCtm = mulMatrix(d.activeCtm, formMatrix);
      const childRes = obj.dict.lookupMaybe(PDFName.of('Resources'), PDFDict) ?? resources;
      const nextAncestors = new Set(ancestors);
      nextAncestors.add(refTag);
      const childOwner = owner === 'page' ? `xobj:${d.name}` : `${owner}>${d.name}`;
      scanUnit(childOwner, ref, decodedForm, childCtm, childRes, true, depth + 1, nextAncestors, {
        parentUnitIdx: myUnitIdx,
        parentResources: resources,
        doName: d.name,
        doNameStart: d.nameStart,
        doNameEnd: d.nameEnd,
      });
    }
  };

  scanUnit('page', null, pageContent, [...IDENTITY_MATRIX] as Matrix, rootResources, false, 0, new Set());
  return {streams, ops: allOps, supported};
}

/* ---------------- A6: Original PDF Font Inspection & Encoding ---------------- */

/** WinAnsi (CP1252) Unicode codepoint -> byte table for `0x80..0x9F` + standard `0x20..0x7E`, `0xA0..0xFF`. */
const WIN_ANSI_HIGH_MAP: Record<number, number> = {
  0x20ac: 0x80, // €
  0x201a: 0x82, // ‚
  0x0192: 0x83, // ƒ
  0x201e: 0x84, // „
  0x2026: 0x85, // …
  0x2020: 0x86, // †
  0x2021: 0x87, // ‡
  0x02c6: 0x88, // ˆ
  0x2030: 0x89, // ‰
  0x0160: 0x8a, // Š
  0x2039: 0x8b, // ‹
  0x0152: 0x8c, // Œ
  0x017d: 0x8e, // Ž
  0x2018: 0x91, // ‘
  0x2019: 0x92, // ’
  0x201c: 0x93, // “
  0x201d: 0x94, // ”
  0x2022: 0x95, // •
  0x2013: 0x96, // –
  0x2014: 0x97, // —
  0x02dc: 0x98, // ˜
  0x2122: 0x99, // ™
  0x0161: 0x9a, // š
  0x203a: 0x9b, // ›
  0x0153: 0x9c, // œ
  0x017e: 0x9e, // ž
  0x0178: 0x9f, // Ÿ
};

/** Subset of Adobe Glyph List for `/Encoding /Differences` resolution (covers Latin + Turkish + punctuation). */
const ADOBE_GLYPH_TO_CHAR: Record<string, string> = {
  space: ' ',
  exclam: '!',
  quotedbl: '"',
  numbersign: '#',
  dollar: '$',
  percent: '%',
  ampersand: '&',
  quotesingle: "'",
  parenleft: '(',
  parenright: ')',
  asterisk: '*',
  plus: '+',
  comma: ',',
  hyphen: '-',
  minus: '-',
  period: '.',
  slash: '/',
  zero: '0',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  colon: ':',
  semicolon: ';',
  less: '<',
  equal: '=',
  greater: '>',
  question: '?',
  at: '@',
  bracketleft: '[',
  backslash: '\\',
  bracketright: ']',
  asciicircum: '^',
  underscore: '_',
  grave: '`',
  braceleft: '{',
  bar: '|',
  braceright: '}',
  asciitilde: '~',
  Euro: '€',
  endash: '–',
  emdash: '—',
  bullet: '•',
  quoteleft: '‘',
  quoteright: '’',
  quotedblleft: '“',
  quotedblright: '”',
  trademark: '™',
  copyright: '©',
  registered: '®',
  degree: '°',
  plusminus: '±',
  sterling: '£',
  section: '§',
  gbreve: 'ğ',
  Gbreve: 'Ğ',
  scedilla: 'ş',
  Scedilla: 'Ş',
  dotlessi: 'ı',
  Idotaccent: 'İ',
  udieresis: 'ü',
  Udieresis: 'Ü',
  odieresis: 'ö',
  Odieresis: 'Ö',
  ccedilla: 'ç',
  Ccedilla: 'Ç',
  eacute: 'é',
  Eacute: 'É',
  egrave: 'è',
  aacute: 'á',
  agrave: 'à',
  acircumflex: 'â',
  icircumflex: 'î',
  ucircumflex: 'û',
  ntilde: 'ñ',
  Ntilde: 'Ñ',
  germandbls: 'ß',
};

function buildDefaultWinAnsiCharToByte(): Map<string, number> {
  const map = new Map<string, number>();
  for (let b = 0x20; b <= 0x7e; b++) map.set(String.fromCharCode(b), b);
  for (let b = 0xa0; b <= 0xff; b++) map.set(String.fromCharCode(b), b);
  for (const [cpStr, b] of Object.entries(WIN_ANSI_HIGH_MAP)) {
    map.set(String.fromCharCode(Number(cpStr)), b);
  }
  return map;
}

/** ISO 32000-1 Annex D.2 MacRomanEncoding (`0x80..0xFF` codepoints; `0x20..0x7E` match ASCII). */
const MAC_ROMAN_HIGH_CHARS: readonly number[] = [
  0x00c4, 0x00c5, 0x00c7, 0x00c9, 0x00d1, 0x00d6, 0x00dc, 0x00e1, // 0x80..0x87: Ä Å Ç É Ñ Ö Ü á
  0x00e0, 0x00e2, 0x00e4, 0x00e3, 0x00e5, 0x00e7, 0x00e9, 0x00e8, // 0x88..0x8F: à â ä ã å ç é è
  0x00ea, 0x00eb, 0x00ed, 0x00ec, 0x00ee, 0x00ef, 0x00f1, 0x00f3, // 0x90..0x97: ê ë í ì î ï ñ ó
  0x00f2, 0x00f4, 0x00f6, 0x00f5, 0x00fa, 0x00f9, 0x00fb, 0x00fc, // 0x98..0x9F: ò ô ö õ ú ù û ü
  0x2020, 0x00b0, 0x00a2, 0x00a3, 0x00a7, 0x2022, 0x00b6, 0x00df, // 0xA0..0xA7: † ° ¢ £ § • ¶ ß
  0x00ae, 0x00a9, 0x2122, 0x00b4, 0x00a8, 0x2260, 0x00c6, 0x00d8, // 0xA8..0xAF: ® © ™ ´ ¨ ≠ Æ Ø
  0x221e, 0x00b1, 0x2264, 0x2265, 0x00a5, 0x00b5, 0x2202, 0x2211, // 0xB0..0xB7: ∞ ± ≤ ≥ ¥ µ ∂ ∑
  0x220f, 0x03c0, 0x222b, 0x00aa, 0x00ba, 0x03a9, 0x00e6, 0x00f8, // 0xB8..0xBF: ∏ π ∫ ª º Ω æ ø
  0x00bf, 0x00a1, 0x00ac, 0x221a, 0x0192, 0x2248, 0x2206, 0x00ab, // 0xC0..0xC7: ¿ ¡ ¬ √ ƒ ≈ ∆ «
  0x00bb, 0x2026, 0x00a0, 0x00c0, 0x00c3, 0x00d5, 0x0152, 0x0153, // 0xC8..0xCF: » … NBSP À Ã Õ Œ œ
  0x2013, 0x2014, 0x201c, 0x201d, 0x2018, 0x2019, 0x00f7, 0x25ca, // 0xD0..0xD7: – — “ ” ‘ ’ ÷ ◊
  0x00ff, 0x0178, 0x2044, 0x20ac, 0x2039, 0x203a, 0xfb01, 0xfb02, // 0xD8..0xDF: ÿ Ÿ ⁄ € ‹ › ﬁ ﬂ
  0x2021, 0x00b7, 0x201a, 0x201e, 0x2030, 0x00c2, 0x00ca, 0x00c1, // 0xE0..0xE7: ‡ · ‚ „ ‰ Â Ê Á
  0x00cb, 0x00c8, 0x00cd, 0x00ce, 0x00cf, 0x00cc, 0x00d3, 0x00d4, // 0xE8..0xEF: Ë È Í Î Ï Ì Ó Ô
  0xf8ff, 0x00d2, 0x00da, 0x00db, 0x00d9, 0x0131, 0x02c6, 0x02dc, // 0xF0..0xF7:  Ò Ú Û Ù ı ˆ ˜
  0x00af, 0x02d8, 0x02d9, 0x02da, 0x00b8, 0x02dd, 0x02db, 0x02c7, // 0xF8..0xFF: ¯ ˘ ˙ ˚ ¸ ˝ ˛ ˇ
];

function buildMacRomanCharToByte(): Map<string, number> {
  const map = new Map<string, number>();
  for (let b = 0x20; b <= 0x7e; b++) map.set(String.fromCharCode(b), b);
  for (let i = 0; i < MAC_ROMAN_HIGH_CHARS.length; i++) {
    map.set(String.fromCharCode(MAC_ROMAN_HIGH_CHARS[i]), 0x80 + i);
  }
  return map;
}

/** ISO 32000-1 Annex D.2 StandardEncoding high-byte table (`0xA1..0xFF`). */
const STANDARD_ENCODING_HIGH_MAP: Record<number, number> = {
  0x00a1: 0xa1, 0x00a2: 0xa2, 0x00a3: 0xa3, 0x2044: 0xa4, 0x00a5: 0xa5, 0x0192: 0xa6,
  0x00a7: 0xa7, 0x00a4: 0xa8, 0x0027: 0xa9, 0x201c: 0xaa, 0x00ab: 0xab, 0x2039: 0xac,
  0x203a: 0xad, 0xfb01: 0xae, 0xfb02: 0xaf, 0x2013: 0xb1, 0x2020: 0xb2, 0x2021: 0xb3,
  0x00b7: 0xb4, 0x00b6: 0xb6, 0x2022: 0xb7, 0x201a: 0xb8, 0x201e: 0xb9, 0x201d: 0xba,
  0x00bb: 0xbb, 0x2026: 0xbc, 0x2030: 0xbd, 0x00bf: 0xbf, 0x0060: 0xc1, 0x00b4: 0xc2,
  0x02c6: 0xc3, 0x02dc: 0xc4, 0x00af: 0xc5, 0x02d8: 0xc6, 0x02d9: 0xc7, 0x00a8: 0xc8,
  0x02da: 0xca, 0x00b8: 0xcb, 0x02dd: 0xcd, 0x02db: 0xce, 0x02c7: 0xcf, 0x2014: 0xd0,
  0x00c6: 0xe1, 0x00aa: 0xe3, 0x0141: 0xe8, 0x00d8: 0xe9, 0x0152: 0xea, 0x00ba: 0xeb,
  0x00e6: 0xf1, 0x0131: 0xf5, 0x0142: 0xf8, 0x00f8: 0xf9, 0x0153: 0xfa, 0x00df: 0xfb,
};

function buildStandardEncodingCharToByte(): Map<string, number> {
  const map = new Map<string, number>();
  for (let b = 0x20; b <= 0x7e; b++) map.set(String.fromCharCode(b), b);
  // In StandardEncoding, 0x27 is quoteright (’) and 0x60 is quoteleft (‘); ASCII quotesingle is 0xA9, grave is 0xC1
  map.set('\u2019', 0x27);
  map.set('\u2018', 0x60);
  for (const [cpStr, b] of Object.entries(STANDARD_ENCODING_HIGH_MAP)) {
    map.set(String.fromCharCode(Number(cpStr)), b);
  }
  return map;
}

function buildBaseEncodingCharToByte(encName: string): Map<string, number> {
  if (encName === 'WinAnsiEncoding') return buildDefaultWinAnsiCharToByte();
  if (encName === 'MacRomanEncoding') return buildMacRomanCharToByte();
  if (encName === 'StandardEncoding') return buildStandardEncodingCharToByte();
  return new Map<string, number>();
}

/** Checks whether every character in `text` can be encoded in WinAnsi (CP1252). */
export function isWinAnsiEncodable(text: string): boolean {
  for (const ch of Array.from(text)) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp === 0x0a || cp === 0x0d || cp === 0x09) continue;
    if (cp >= 0x20 && cp <= 0x7e) continue;
    if (cp >= 0xa0 && cp <= 0xff) continue;
    if (WIN_ANSI_HIGH_MAP[cp] !== undefined) continue;
    return false;
  }
  return true;
}

/**
 * Decodes a PDF `/ToUnicode` hex string as full UTF-16BE (including surrogate pairs for non-BMP
 * codepoints such as emojis or supplementary CJK) or single-byte Latin for 2-hex-digit entries.
 */
export function decodeUtf16BeHex(hex: string): string {
  const clean = hex.replace(/\s+/g, '');
  if (!clean) return '';
  if (clean.length === 2) {
    return String.fromCharCode(parseInt(clean, 16));
  }
  const padded = clean.length % 4 === 0 ? clean : clean.padStart(Math.ceil(clean.length / 4) * 4, '0');
  const codeUnits: number[] = [];
  for (let i = 0; i + 3 < padded.length; i += 4) {
    codeUnits.push(parseInt(padded.slice(i, i + 4), 16));
  }
  return String.fromCharCode(...codeUnits);
}

/** Increments a UTF-16BE hex string's last code unit by `offset` (PDF spec §9.10.3 bfrange). */
function incrementUtf16BeHex(baseHex: string, offset: number): string {
  const clean = baseHex.replace(/\s+/g, '');
  if (clean.length <= 4) {
    const val = parseInt(clean, 16) + offset;
    return decodeUtf16BeHex(val.toString(16).padStart(clean.length <= 2 ? 2 : 4, '0'));
  }
  const prefix = clean.slice(0, -4);
  const lowUnit = parseInt(clean.slice(-4), 16) + offset;
  return decodeUtf16BeHex(prefix + (lowUnit & 0xffff).toString(16).padStart(4, '0'));
}

/**
 * Parses a PDF `/ToUnicode` CMap stream into a reverse map `unicodeScalar -> uppercase hex code`.
 * Supports full UTF-16BE surrogate pairs, array-form `beginbfrange` targets, and excludes ambiguous
 * multi-codepoint ligature entries so single-codepoint encoding falls back safely.
 */
export function parseToUnicodeReverseMap(cmapText: string): Map<string, string> {
  const reverse = new Map<string, string>();
  const registerSingleScalar = (dstStr: string, srcHex: string) => {
    if (!dstStr) return;
    // Multi-codepoint ligatures (e.g., "fi", "fl") cannot be safely round-tripped per-codepoint
    const scalars = Array.from(dstStr);
    if (scalars.length !== 1) return;
    const ch = scalars[0];
    const existing = reverse.get(ch);
    const isZero = /^0+$/.test(srcHex);
    if (!existing || (/^0+$/.test(existing) && !isZero)) {
      reverse.set(ch, srcHex);
    }
  };

  // 1. beginbfchar ... endbfchar
  const bfcharBlocks = cmapText.matchAll(/beginbfchar([\s\S]*?)endbfchar/g);
  for (const blk of bfcharBlocks) {
    const pairs = blk[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g);
    for (const p of pairs) {
      const srcHex = p[1].toUpperCase();
      const dstStr = decodeUtf16BeHex(p[2]);
      registerSingleScalar(dstStr, srcHex);
    }
  }

  // 2. beginbfrange ... endbfrange
  const bfrangeBlocks = cmapText.matchAll(/beginbfrange([\s\S]*?)endbfrange/g);
  for (const blk of bfrangeBlocks) {
    const body = blk[1];
    // Array form: <start> <end> [<u1> <u2> ...]
    const arrPattern = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*\[([\s\S]*?)\]/g;
    const arrMatches = body.matchAll(arrPattern);
    for (const m of arrMatches) {
      const startCode = parseInt(m[1], 16);
      const endCode = parseInt(m[2], 16);
      const srcWidth = m[1].length;
      const dests = [...m[3].matchAll(/<([0-9A-Fa-f]+)>/g)];
      const count = Math.min(dests.length, Math.max(0, endCode - startCode + 1));
      for (let k = 0; k < count && k < 4096; k++) {
        const dstStr = decodeUtf16BeHex(dests[k][1]);
        registerSingleScalar(
          dstStr,
          (startCode + k).toString(16).toUpperCase().padStart(srcWidth, '0')
        );
      }
    }
    // K-1: Strip already-parsed array-form bfrange blocks so scalarMatches cannot re-parse hex triplets inside [...]
    const bodyWithoutArrays = body.replace(arrPattern, ' ');
    // Scalar range form: <start> <end> <destStart>
    const scalarMatches = bodyWithoutArrays.matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g);
    for (const m of scalarMatches) {
      const startCode = parseInt(m[1], 16);
      const endCode = parseInt(m[2], 16);
      const srcWidth = m[1].length;
      const destHex = m[3];
      const count = Math.min(4096, Math.max(0, endCode - startCode + 1));
      for (let k = 0; k < count; k++) {
        const dstStr = incrementUtf16BeHex(destHex, k);
        registerSingleScalar(
          dstStr,
          (startCode + k).toString(16).toUpperCase().padStart(srcWidth, '0')
        );
      }
    }
  }

  return reverse;
}

/** Formats raw bytes as a PDF literal string `(...)` if clean ASCII, or `<HEX>` if any byte is non-ASCII. */
export function formatPdfByteString(bytes: number[]): string {
  const needsHex = bytes.some((b) => b < 0x20 || b > 0x7e);
  if (needsHex) {
    return `<${bytes.map((b) => (b & 0xff).toString(16).toUpperCase().padStart(2, '0')).join('')}>`;
  }
  let out = '';
  for (const b of bytes) {
    const ch = String.fromCharCode(b);
    if (ch === '\\' || ch === '(' || ch === ')') out += '\\' + ch;
    else out += ch;
  }
  return `(${out})`;
}

export interface PdfFontResourceInfo {
  fontKey: string;
  baseFontName: string;
  subtype: string;
  family: 'sans' | 'serif' | 'mono';
  bold: boolean;
  italic: boolean;
  isType3: boolean;
  isSymbolic: boolean;
  isSubset: boolean;
  /** FontDescriptor /CapHeight in 1/1000 em units (e.g. 570 for PlayfairDisplay, 729 for DejaVu). */
  capHeight?: number;
  encode: (text: string) => string | null;
  /** Exact text width in PDF points computed from `/Widths` or CID `/W`+`/DW`, or `null` when unavailable. */
  measureWidth?: (text: string, fontSize: number) => number | null;
}

/** Reads CIDFont `/W` width array into a `cid -> width(1/1000 em)` lookup map (PDF spec §9.7.4.3). */
function parseCidWidthsMap(doc: PDFDocument, cidFontDict: PDFDict): Map<number, number> {
  const map = new Map<number, number>();
  const wArr = cidFontDict.lookupMaybe(PDFName.of('W'), PDFArray);
  if (!wArr) return map;
  let i = 0;
  const len = wArr.size();
  while (i + 1 < len) {
    const first = doc.context.lookup(wArr.get(i));
    if (!(first instanceof PDFNumber)) {
      i++;
      continue;
    }
    const cFirst = first.asNumber();
    const second = doc.context.lookup(wArr.get(i + 1));
    if (second instanceof PDFArray) {
      for (let k = 0; k < second.size(); k++) {
        const wNum = doc.context.lookup(second.get(k));
        if (wNum instanceof PDFNumber) map.set(cFirst + k, wNum.asNumber());
      }
      i += 2;
    } else if (second instanceof PDFNumber && i + 2 < len) {
      const cLast = second.asNumber();
      const third = doc.context.lookup(wArr.get(i + 2));
      if (third instanceof PDFNumber) {
        const wVal = third.asNumber();
        const span = Math.min(4096, Math.max(0, cLast - cFirst + 1));
        for (let k = 0; k < span; k++) map.set(cFirst + k, wVal);
      }
      i += 3;
    } else {
      i++;
    }
  }
  return map;
}

/**
 * Inspects a PDF font resource (`/Resources /Font /<fontKey>`) to determine its family, bold/italic
 * style flags (from `/FontDescriptor` + `/BaseFont`), exact width metrics (`/Widths` / `/W`),
 * and produces a strict encoder (`null` on missing/out-of-subset glyph).
 */
export function inspectPdfFontResource(
  doc: PDFDocument,
  resources: PDFDict | null,
  fontKey: string
): PdfFontResourceInfo | null {
  if (!resources || !fontKey) return null;
  try {
    const fonts = resources.lookupMaybe(PDFName.of('Font'), PDFDict);
    if (!fonts) return null;
    const cleanKey = fontKey.replace(/^\//, '');
    const fDict = fonts.lookupMaybe(PDFName.of(cleanKey), PDFDict);
    if (!fDict) return null;

    const subtypeObj = fDict.lookup(PDFName.of('Subtype'));
    const subtype = subtypeObj ? subtypeObj.toString().replace(/^\//, '') : '';
    const baseFontObj = fDict.lookup(PDFName.of('BaseFont'));
    const rawBaseFont = baseFontObj ? baseFontObj.toString().replace(/^\//, '') : '';
    const hasSubsetPrefix = /^[A-Z]{6}\+/.test(rawBaseFont);
    const baseFontName = rawBaseFont.replace(/^[A-Z]{6}\+/, '');
    const isType3 = subtype === 'Type3';

    // Locate FontDescriptor & Descendant CIDFont (for Type0)
    let descriptor = fDict.lookupMaybe(PDFName.of('FontDescriptor'), PDFDict);
    let cidFontDict: PDFDict | undefined;
    if (subtype === 'Type0') {
      const descArr = fDict.lookupMaybe(PDFName.of('DescendantFonts'), PDFArray);
      if (descArr && descArr.size() > 0) {
        cidFontDict = doc.context.lookupMaybe(descArr.get(0), PDFDict);
        if (!descriptor) {
          descriptor = cidFontDict?.lookupMaybe(PDFName.of('FontDescriptor'), PDFDict);
        }
      }
    }

    const hasEmbeddedFontFile = Boolean(
      descriptor &&
        (descriptor.has(PDFName.of('FontFile')) ||
          descriptor.has(PDFName.of('FontFile2')) ||
          descriptor.has(PDFName.of('FontFile3')))
    );
    const isSubset = hasSubsetPrefix || hasEmbeddedFontFile;

    const flagsNum = descriptor?.lookupMaybe(PDFName.of('Flags'), PDFNumber)?.asNumber() ?? 0;
    const weightNum = descriptor?.lookupMaybe(PDFName.of('FontWeight'), PDFNumber)?.asNumber() ?? 400;
    const italicAngle = descriptor?.lookupMaybe(PDFName.of('ItalicAngle'), PDFNumber)?.asNumber() ?? 0;
    const capHeightNum = descriptor?.lookupMaybe(PDFName.of('CapHeight'), PDFNumber)?.asNumber();

    const isFixedPitch = (flagsNum & 1) !== 0;
    const isSerifFlag = (flagsNum & 2) !== 0;
    const isSymbolic = (flagsNum & 4) !== 0;
    const isItalicFlag = (flagsNum & 64) !== 0;
    const isForceBold = (flagsNum & 262144) !== 0;

    const lower = baseFontName.toLowerCase();
    const family: 'sans' | 'serif' | 'mono' =
      isFixedPitch ||
      lower.includes('courier') ||
      lower.includes('mono') ||
      lower.includes('consolas') ||
      lower.includes('menlo')
        ? 'mono'
        : isSerifFlag ||
            ((lower.includes('times') ||
              lower.includes('serif') ||
              lower.includes('georgia') ||
              lower.includes('garamond') ||
              lower.includes('cambria') ||
              lower.includes('palatino') ||
              lower.includes('minion') ||
              lower.includes('playfair') ||
              lower.includes('baskerville') ||
              lower.includes('crimson') ||
              lower.includes('merriweather') ||
              lower.includes('lora') ||
              lower.includes('tinos') ||
              lower.includes('century') ||
              lower.includes('bookman') ||
              lower.includes('bodoni') ||
              lower.includes('didot') ||
              lower.includes('caslon') ||
              lower.includes('roman') ||
              lower.includes('vollkorn') ||
              lower.includes('spectral') ||
              lower.includes('charter')) &&
              !lower.includes('sans-serif'))
          ? 'serif'
          : 'sans';

    const bold =
      isForceBold ||
      weightNum >= 600 ||
      lower.includes('bold') ||
      lower.includes('black') ||
      lower.includes('heavy') ||
      lower.includes('semibold') ||
      lower.includes('demi');

    const italic =
      isItalicFlag ||
      Math.abs(italicAngle) >= 2 ||
      lower.includes('italic') ||
      lower.includes('oblique') ||
      lower.includes('slant');

    let encode: (text: string) => string | null = () => null;
    let measureWidth: ((text: string, fontSize: number) => number | null) | undefined;

    if (!isType3) {
      const toUnicodeObj = fDict.get(PDFName.of('ToUnicode'));
      const toUnicodeStream = toUnicodeObj ? doc.context.lookup(toUnicodeObj) : undefined;
      let toUnicodeMap: Map<string, string> | null = null;
      if (toUnicodeStream instanceof PDFStream) {
        try {
          const cmapText = bytesToLatin1(decodeAnyStream(toUnicodeStream));
          const parsed = parseToUnicodeReverseMap(cmapText);
          if (parsed.size > 0) toUnicodeMap = parsed;
        } catch {
          toUnicodeMap = null;
        }
      }

      if (subtype === 'Type0') {
        const encObj = fDict.lookup(PDFName.of('Encoding'));
        const encName = encObj ? encObj.toString().replace(/^\//, '') : '';
        if (toUnicodeMap && (encName === 'Identity-H' || encName === 'Identity-V' || encName === '')) {
          const mapRef = toUnicodeMap;
          const cidWidths = cidFontDict ? parseCidWidthsMap(doc, cidFontDict) : new Map<number, number>();
          const defaultW = cidFontDict?.lookupMaybe(PDFName.of('DW'), PDFNumber)?.asNumber() ?? 1000;
          encode = (text: string) => {
            if (!text) return '<>';
            const hexParts: string[] = [];
            for (const ch of Array.from(text)) {
              const cidHex = mapRef.get(ch);
              if (!cidHex) return null;
              hexParts.push(cidHex);
            }
            return `<${hexParts.join('')}>`;
          };
          if (cidWidths.size > 0 || cidFontDict?.has(PDFName.of('DW'))) {
            measureWidth = (text: string, fontSize: number) => {
              let sum = 0;
              for (const ch of Array.from(text)) {
                const cidHex = mapRef.get(ch);
                if (!cidHex) return null;
                const cid = parseInt(cidHex, 16);
                sum += cidWidths.get(cid) ?? defaultW;
              }
              return (sum * fontSize) / 1000;
            };
          }
        }
      } else if (subtype === 'Type1' || subtype === 'TrueType' || subtype === 'MMType1') {
        const encObj = fDict.lookup(PDFName.of('Encoding'));
        let charToByte = buildDefaultWinAnsiCharToByte();
        const byteToGlyphName = new Map<number, string>();

        if (encObj instanceof PDFDict) {
          const baseEnc = encObj.lookup(PDFName.of('BaseEncoding'));
          const baseEncName = baseEnc ? baseEnc.toString().replace(/^\//, '') : 'WinAnsiEncoding';
          // K-2: Load exact WinAnsi, MacRoman, or StandardEncoding base table
          charToByte = buildBaseEncodingCharToByte(baseEncName);
          const diffs = encObj.lookupMaybe(PDFName.of('Differences'), PDFArray);
          if (diffs) {
            let code = 0;
            for (let i = 0; i < diffs.size(); i++) {
              const item = doc.context.lookup(diffs.get(i));
              if (item instanceof PDFNumber) {
                code = item.asNumber();
              } else if (item instanceof PDFName) {
                const gName = item.toString().replace(/^\//, '');
                byteToGlyphName.set(code, gName);
                let mappedChar: string | undefined = ADOBE_GLYPH_TO_CHAR[gName];
                if (!mappedChar && gName.length === 1) mappedChar = gName;
                if (!mappedChar && /^uni([0-9A-Fa-f]{4})$/.test(gName)) {
                  mappedChar = String.fromCharCode(parseInt(gName.slice(3), 16));
                }
                if (mappedChar) {
                  charToByte.set(mappedChar, code);
                }
                code++;
              }
            }
          }
        } else if (encObj instanceof PDFName) {
          const encName = encObj.toString().replace(/^\//, '');
          // K-2: Load exact WinAnsi, MacRoman, or StandardEncoding table
          charToByte = buildBaseEncodingCharToByte(encName);
        }

        // Merge any explicit /ToUnicode single-byte mappings on top
        if (toUnicodeMap) {
          for (const [ch, hex] of toUnicodeMap.entries()) {
            if (hex.length <= 2) {
              charToByte.set(ch, parseInt(hex, 16));
            }
          }
        }

        // P1.3: Inspect /FirstChar, /LastChar, /Widths, and /CharSet for subset glyph coverage validation
        const firstChar = fDict.lookupMaybe(PDFName.of('FirstChar'), PDFNumber)?.asNumber();
        const lastChar = fDict.lookupMaybe(PDFName.of('LastChar'), PDFNumber)?.asNumber();
        const widthsArr = fDict.lookupMaybe(PDFName.of('Widths'), PDFArray);
        const missingWidth = descriptor?.lookupMaybe(PDFName.of('MissingWidth'), PDFNumber)?.asNumber() ?? 0;
        const widthsByCode = new Map<number, number>();
        if (firstChar !== undefined && widthsArr) {
          for (let i = 0; i < widthsArr.size(); i++) {
            const wObj = doc.context.lookup(widthsArr.get(i));
            if (wObj instanceof PDFNumber) {
              widthsByCode.set(firstChar + i, wObj.asNumber());
            }
          }
        }

        // Parse Type1 /FontDescriptor /CharSet if present (e.g., `/A/B/C/space`)
        let charSetGlyphs: Set<string> | null = null;
        const charSetRaw = descriptor?.lookup(PDFName.of('CharSet'));
        if (charSetRaw instanceof PDFString) {
          const rawStr = charSetRaw.decodeText();
          const names = rawStr.match(/\/[^\s/()<>[\]{}%]+/g);
          if (names && names.length > 0) {
            charSetGlyphs = new Set(names.map((nm) => nm.slice(1)));
          }
        }

        // Build reverse Adobe glyph-name lookup for /CharSet checks
        const charToAdobeGlyph = new Map<string, string>();
        for (const [gName, ch] of Object.entries(ADOBE_GLYPH_TO_CHAR)) {
          if (!charToAdobeGlyph.has(ch)) charToAdobeGlyph.set(ch, gName);
        }

        const hasStrictRange = firstChar !== undefined && lastChar !== undefined;
        const isByteCoveredInFont = (ch: string, b: number): boolean => {
          if (hasStrictRange && (b < firstChar! || b > lastChar!)) {
            return false;
          }
          if (widthsByCode.size > 0) {
            const w = widthsByCode.get(b);
            if (w === undefined) return false;
            // Zero width for a non-whitespace character strongly indicates an unencoded/missing subset glyph
            if (w <= 0 && ch !== ' ' && b !== 32) return false;
            // In an embedded subset font with explicit /MissingWidth, reject non-space bytes matching MissingWidth
            // unless /ToUnicode explicitly confirms the glyph is mapped in the subset.
            if (
              isSubset &&
              missingWidth > 0 &&
              w === missingWidth &&
              ch !== ' ' &&
              b !== 32 &&
              (!toUnicodeMap || !toUnicodeMap.has(ch))
            ) {
              return false;
            }
          }
          if (isSubset && toUnicodeMap && ch !== ' ') {
            if (!toUnicodeMap.has(ch)) return false;
          }
          if (charSetGlyphs && ch !== ' ') {
            const gName = byteToGlyphName.get(b) ?? (ch.length === 1 && /^[A-Za-z]$/.test(ch) ? ch : charToAdobeGlyph.get(ch));
            if (!gName || !charSetGlyphs.has(gName)) return false;
          }
          // Embedded subset TrueType/Type1 with NO /Widths, NO /ToUnicode, and NO /CharSet cannot safely verify
          // which bytes inside /FirstChar../LastChar actually have glyphs in the subset -> force safe fallback.
          if (isSubset && widthsByCode.size === 0 && !toUnicodeMap && !charSetGlyphs) {
            return false;
          }
          return true;
        };

        if (!isSymbolic || toUnicodeMap) {
          encode = (text: string) => {
            const bytes: number[] = [];
            for (const ch of Array.from(text)) {
              const b = charToByte.get(ch);
              if (b === undefined) return null;
              if (!isByteCoveredInFont(ch, b)) return null;
              bytes.push(b);
            }
            return formatPdfByteString(bytes);
          };
          if (widthsByCode.size > 0) {
            measureWidth = (text: string, fontSize: number) => {
              let sum = 0;
              for (const ch of Array.from(text)) {
                const b = charToByte.get(ch);
                if (b === undefined) return null;
                const w = widthsByCode.get(b);
                if (w === undefined) return null;
                sum += w;
              }
              return (sum * fontSize) / 1000;
            };
          }
        }
      }
    }

    return {
      fontKey: fontKey.startsWith('/') ? fontKey : `/${fontKey}`,
      baseFontName,
      subtype,
      family,
      bold,
      italic,
      isType3,
      isSymbolic,
      isSubset,
      capHeight: capHeightNum,
      encode,
      measureWidth,
    };
  } catch {
    return null;
  }
}

/**
 * Encodes `text` using the page/XObject's original PDF font resource (`/Resources /Font /<fontKey>`).
 * Returns a PDF string operand (`<HEX>` or `(...)`), or `null` if any glyph is not representable
 * (signaling the caller to fall back to a family-matched Standard 14 or Unicode TTF font).
 */
export function encodeTextWithPdfFont(
  doc: PDFDocument,
  resources: PDFDict | null,
  fontKey: string,
  text: string
): string | null {
  const info = inspectPdfFontResource(doc, resources, fontKey);
  if (!info) return null;
  return info.encode(text);
}

export interface ProbedBlockStyle {
  family: 'sans' | 'serif' | 'mono';
  bold: boolean;
  italic: boolean;
  fillColor: [number, number, number];
  fontSize: number;
}

/**
 * Probes the actual PDF content stream (including Form XObjects) to read the true font family,
 * bold/italic style, ink color, and font size for a target rect on a page. Used so preview UI
 * and surgical export start from the exact same ground truth.
 */
export function probePageBlockStyle(
  doc: PDFDocument,
  pageIndex: number,
  rect: PdfRectBox
): ProbedBlockStyle | null {
  try {
    const scanned = scanPageTextOpsRecursive(doc, pageIndex);
    if (!scanned.supported || scanned.streams.length === 0) return null;
    const matches: Array<{op: ContentTextOp; unit: PageStreamUnit}> = [];
    for (const unit of scanned.streams) {
      for (const op of unit.ops) {
        if (opIntersectsRect(op, rect).hit) {
          matches.push({op, unit});
        }
      }
    }
    if (matches.length === 0) return null;
    const dirRef = matches[0].op;
    const dirLen = Math.hypot(dirRef.tm[0], dirRef.tm[1]) || 1;
    const ux = dirRef.tm[0] / dirLen;
    const uy = dirRef.tm[1] / dirLen;
    matches.sort(
      (a, b) => (a.op.x * ux + a.op.y * uy) - (b.op.x * ux + b.op.y * uy)
    );
    // Majority vote across all runs in the block weighted by run horizontal advance (fallback to token span)
    // so mixed-style lines (e.g., regular prefix + bold body) inherit the dominant run style & color.
    const fontCache = new Map<string, ReturnType<typeof inspectPdfFontResource>>();
    const buckets = new Map<
      string,
      {
        weight: number;
        family: 'sans' | 'serif' | 'mono';
        bold: boolean;
        italic: boolean;
        fillColor: [number, number, number];
        fontSize: number;
        bestOpWeight: number;
      }
    >();
    let bestBucketKey: string | null = null;
    let bestBucketWeight = -1;

    for (const m of matches) {
      const fKey = m.op.fontKey || '';
      const cacheKey = `${m.unit.streamRef?.toString() ?? m.unit.owner}:${fKey}`;
      let fontInfo = fontCache.get(cacheKey);
      if (fontInfo === undefined) {
        fontInfo = fKey ? inspectPdfFontResource(doc, m.unit.resources, fKey) : null;
        fontCache.set(cacheKey, fontInfo);
      }
      const family: 'sans' | 'serif' | 'mono' = fontInfo?.family ?? 'sans';
      const bold = fontInfo?.bold ?? false;
      const italic = fontInfo?.italic ?? false;
      const [r, g, b] = m.op.fillColor;
      const colorSig = `${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)}`;
      const bucketKey = `${family}|${bold ? 1 : 0}|${italic ? 1 : 0}|${colorSig}`;
      const opWeight = Math.max(1, m.op.approxWidth > 0 ? m.op.approxWidth : m.op.end - m.op.start);

      const prev = buckets.get(bucketKey);
      if (prev) {
        prev.weight += opWeight;
        if (opWeight > prev.bestOpWeight) {
          prev.bestOpWeight = opWeight;
          prev.fontSize = m.op.fontSize;
        }
        if (prev.weight > bestBucketWeight) {
          bestBucketWeight = prev.weight;
          bestBucketKey = bucketKey;
        }
      } else {
        buckets.set(bucketKey, {
          weight: opWeight,
          family,
          bold,
          italic,
          fillColor: [r, g, b],
          fontSize: m.op.fontSize,
          bestOpWeight: opWeight,
        });
        if (opWeight > bestBucketWeight) {
          bestBucketWeight = opWeight;
          bestBucketKey = bucketKey;
        }
      }
    }

    const winner = bestBucketKey ? buckets.get(bestBucketKey) : null;
    if (!winner) return null;
    return {
      family: winner.family,
      bold: winner.bold,
      italic: winner.italic,
      fillColor: winner.fillColor,
      fontSize: winner.fontSize,
    };
  } catch {
    return null;
  }
}

/**
 * P2 + beta.22: Strips all text-showing operators inside the given PDF user-space redaction rects,
 * including text inside Form XObjects and on pages containing inline images (`BI..ID..EI`).
 * Returns `{removed, supported}` where `supported=false` signals encrypted or genuinely corrupt streams
 * that should fall back to safe rasterization.
 */
export function redactTextInRects(
  doc: PDFDocument,
  pageIndex: number,
  rects: PdfRectBox[]
): {removed: number; supported: boolean} {
  if (rects.length === 0) return {removed: 0, supported: true};
  if (doc.isEncrypted) return {removed: 0, supported: false};

  const scanned = scanPageTextOpsRecursive(doc, pageIndex);
  if (!scanned.supported) {
    return {removed: 0, supported: false};
  }
  if (scanned.streams.length === 0) {
    return {removed: 0, supported: true};
  }

  let totalRemoved = 0;
  // Track mutated stream content by owner/ref so multiple rects on the same stream compose cleanly
  const streamContentMap = new Map<string, {unit: PageStreamUnit; content: string; dirty: boolean}>();

  for (const unit of scanned.streams) {
    const key = unit.isFormXObject && unit.streamRef ? unit.streamRef.toString() : 'page';
    const entry = streamContentMap.get(key) ?? {unit, content: unit.content, dirty: false};
    streamContentMap.set(key, entry);

    for (const rect of rects) {
      const res = removeTextOpsInRectDetailed(entry.content, rect, {
        initialCtm: unit.ctm,
        owner: unit.owner,
        streamRef: unit.streamRef ?? undefined,
        twoByteFonts: unit.twoByteFonts,
      });
      if (res.removed.length > 0) {
        entry.content = res.content;
        entry.dirty = true;
        totalRemoved += res.removed.length;
      }
    }
  }

  for (const entry of streamContentMap.values()) {
    if (!entry.dirty) continue;
    if (entry.unit.isFormXObject && entry.unit.streamRef) {
      replaceStreamContent(doc, entry.unit.streamRef, entry.content);
    } else {
      replacePageContent(doc, pageIndex, entry.content);
    }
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
    const rad = (rot * Math.PI) / 180;
    const cosR = Math.round(Math.cos(rad));
    const sinR = Math.round(Math.sin(rad));

    const mapVisualNormToPdf = (nx: number, ny: number): {x: number; y: number} => {
      if (rot === 90) return {x: cb.x + ny * cb.width, y: cb.y + nx * cb.height};
      if (rot === 180) return {x: cb.x + (1 - nx) * cb.width, y: cb.y + ny * cb.height};
      if (rot === 270) return {x: cb.x + (1 - ny) * cb.width, y: cb.y + (1 - nx) * cb.height};
      return {x: cb.x + nx * cb.width, y: cb.y + (1 - ny) * cb.height};
    };

    const fontKey = page.node.newFontDictionary('MorphOCR', font.ref);

    const ops: string[] = ['q', 'BT', `/${fontKey} 1 Tf`, '3 Tr'];
    for (const w of words) {
      const safeStr = await encodeSafe(w.text);
      if (!safeStr) continue;
      const boxW = Math.max(4, w.w * visW);
      const boxH = Math.max(6, w.h * visH);
      const fontSize = Math.max(6, Math.min(72, w.fontSize || boxH * 0.85));
      // Baseline-left in normalized top-left visual coords (accounting for CropBox + Rotate)
      const baselineNormY = Math.max(0, Math.min(1, w.y + w.h - (boxH * 0.18) / Math.max(1, visH)));
      const baselineNormX = Math.max(0, Math.min(1, w.x));
      const {x: pdfX, y: pdfY} = mapVisualNormToPdf(baselineNormX, baselineNormY);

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
        `${cosR} ${sinR} ${-sinR} ${cosR} ${pdfX.toFixed(2)} ${pdfY.toFixed(2)} Tm`,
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
