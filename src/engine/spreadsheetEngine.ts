// [OF-02] Zero-dependency Offline Spreadsheet Formula Engine + CSV & Minimal OOXML XLSX Round-Trip

import JSZip from 'jszip';

export interface SpreadsheetSheet {
  name: string;
  rows: number;
  cols: number;
  /** Keyed by A1 cell ref (e.g. "A1", "B12") -> raw user input (value or "=SUM(A1:A5)") */
  cells: Record<string, string>;
}

export function colIndexToLetter(colIdx: number): string {
  let n = colIdx + 1;
  let s = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export function letterToColIndex(letters: string): number {
  const upper = letters.toUpperCase();
  let n = 0;
  for (let i = 0; i < upper.length; i++) {
    n = n * 26 + (upper.charCodeAt(i) - 64);
  }
  return n - 1;
}

export function toCellRef(row: number, col: number): string {
  return `${colIndexToLetter(col)}${row + 1}`;
}

export function parseCellRef(ref: string): {row: number; col: number} | null {
  const m = /^([A-Z]+)(\d+)$/i.exec(ref.trim());
  if (!m) return null;
  const col = letterToColIndex(m[1]);
  const row = parseInt(m[2], 10) - 1;
  if (row < 0 || col < 0) return null;
  return {row, col};
}

export function expandCellRange(rangeStr: string): string[] {
  const parts = rangeStr.split(':');
  if (parts.length !== 2) return [rangeStr.trim().toUpperCase()];
  const a = parseCellRef(parts[0]);
  const b = parseCellRef(parts[1]);
  if (!a || !b) return [];
  const r0 = Math.min(a.row, b.row);
  const r1 = Math.max(a.row, b.row);
  const c0 = Math.min(a.col, b.col);
  const c1 = Math.max(a.col, b.col);
  const refs: string[] = [];
  for (let r = r0; r <= r1 && refs.length < 5000; r++) {
    for (let c = c0; c <= c1 && refs.length < 5000; c++) {
      refs.push(toCellRef(r, c));
    }
  }
  return refs;
}

function splitFormulaArgs(argText: string): string[] {
  const args: string[] = [];
  let cur = '';
  let depth = 0;
  let inStr = false;
  for (let i = 0; i < argText.length; i++) {
    const ch = argText[i];
    if (ch === '"') {
      inStr = !inStr;
      cur += ch;
    } else if (!inStr && ch === '(') {
      depth += 1;
      cur += ch;
    } else if (!inStr && ch === ')') {
      depth -= 1;
      cur += ch;
    } else if (!inStr && depth === 0 && (ch === ',' || ch === ';')) {
      args.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim() || args.length > 0) args.push(cur.trim());
  return args;
}

/** Safe arithmetic expression evaluator (no eval/Function) supporting + - * / () and unary minus */
function evaluateArithmetic(expr: string): number {
  let pos = 0;
  const src = expr.replace(/\s+/g, '');

  const parseExpr = (): number => {
    let val = parseTerm();
    while (pos < src.length && (src[pos] === '+' || src[pos] === '-')) {
      const op = src[pos++];
      const rhs = parseTerm();
      val = op === '+' ? val + rhs : val - rhs;
    }
    return val;
  };

  const parseTerm = (): number => {
    let val = parseFactor();
    while (pos < src.length && (src[pos] === '*' || src[pos] === '/')) {
      const op = src[pos++];
      const rhs = parseFactor();
      if (op === '/') {
        if (rhs === 0) throw new Error('#DIV/0!');
        val /= rhs;
      } else {
        val *= rhs;
      }
    }
    return val;
  };

  const parseFactor = (): number => {
    if (src[pos] === '+') {
      pos++;
      return parseFactor();
    }
    if (src[pos] === '-') {
      pos++;
      return -parseFactor();
    }
    if (src[pos] === '(') {
      pos++;
      const val = parseExpr();
      if (src[pos] !== ')') throw new Error('#ERR!');
      pos++;
      return val;
    }
    const start = pos;
    while (pos < src.length && /[0-9.]/.test(src[pos])) pos++;
    if (pos === start) throw new Error('#ERR!');
    const n = Number(src.slice(start, pos));
    if (!Number.isFinite(n)) throw new Error('#ERR!');
    return n;
  };

  const result = parseExpr();
  if (pos !== src.length) throw new Error('#ERR!');
  return result;
}

function evaluateCondition(condExpr: string, resolveToken: (tok: string) => string | number): boolean {
  const ops = ['>=', '<=', '<>', '!=', '=', '>', '<'] as const;
  for (const op of ops) {
    const idx = condExpr.indexOf(op);
    if (idx > 0) {
      const lhs = resolveToken(condExpr.slice(0, idx).trim());
      const rhs = resolveToken(condExpr.slice(idx + op.length).trim());
      const ln = Number(lhs);
      const rn = Number(rhs);
      const bothNum = lhs !== '' && rhs !== '' && Number.isFinite(ln) && Number.isFinite(rn);
      if (op === '=') return bothNum ? ln === rn : String(lhs) === String(rhs);
      if (op === '<>' || op === '!=') return bothNum ? ln !== rn : String(lhs) !== String(rhs);
      if (op === '>') return bothNum ? ln > rn : String(lhs) > String(rhs);
      if (op === '<') return bothNum ? ln < rn : String(lhs) < String(rhs);
      if (op === '>=') return bothNum ? ln >= rn : String(lhs) >= String(rhs);
      if (op === '<=') return bothNum ? ln <= rn : String(lhs) <= String(rhs);
    }
  }
  const v = resolveToken(condExpr.trim());
  return Boolean(v && v !== '0' && v !== 'FALSE');
}

function isFormulaError(val: string): boolean {
  return val.startsWith('#');
}

function isSingleQuotedLiteral(expr: string): boolean {
  if (expr.length < 2) return false;
  const q = expr[0];
  if ((q !== '"' && q !== "'") || expr[expr.length - 1] !== q) return false;
  for (let i = 1; i < expr.length - 1; i++) {
    if (expr[i] === q) return false;
  }
  return true;
}

function matchWholeFunctionCall(expr: string): {fnName: string; argText: string} | null {
  const m = /^([A-Z]+)\(/i.exec(expr);
  if (!m || !expr.endsWith(')')) return null;
  let depth = 0;
  let inStr: '"' | "'" | null = null;
  for (let i = m[0].length - 1; i < expr.length; i++) {
    const ch = expr[i];
    if (inStr) {
      if (ch === inStr) inStr = null;
    } else if (ch === '"' || ch === "'") {
      inStr = ch;
    } else if (ch === '(') {
      depth += 1;
    } else if (ch === ')') {
      depth -= 1;
      if (depth === 0) {
        if (i === expr.length - 1) {
          return {fnName: m[1].toUpperCase(), argText: expr.slice(m[0].length, -1)};
        }
        return null;
      }
    }
  }
  return null;
}

function findInnermostFunctionCall(
  expr: string
): {start: number; end: number; fnName: string; argText: string} | null {
  const stack: Array<{start: number; openIdx: number; fnName: string | null}> = [];
  let inStr: '"' | "'" | null = null;

  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (inStr) {
      if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inStr = ch;
      continue;
    }
    if (ch === '(') {
      let nameStart = i;
      while (nameStart > 0 && /[A-Z]/i.test(expr[nameStart - 1])) {
        nameStart--;
      }
      const hasName =
        nameStart < i && (nameStart === 0 || !/[A-Z0-9_]/i.test(expr[nameStart - 1]));
      stack.push({
        start: hasName ? nameStart : i,
        openIdx: i,
        fnName: hasName ? expr.slice(nameStart, i).toUpperCase() : null,
      });
    } else if (ch === ')' && stack.length > 0) {
      const top = stack.pop()!;
      if (top.fnName) {
        return {
          start: top.start,
          end: i + 1,
          fnName: top.fnName,
          argText: expr.slice(top.openIdx + 1, i),
        };
      }
    }
  }
  return null;
}

export function evaluateSheetCell(
  sheet: SpreadsheetSheet,
  ref: string,
  visiting = new Set<string>()
): string {
  const key = ref.trim().toUpperCase();
  if (visiting.has(key)) return '#CYCLE!';
  const raw = sheet.cells[key];
  if (raw === undefined || raw === '') return '';
  if (!raw.startsWith('=')) return raw;

  const nextVisiting = new Set(visiting);
  nextVisiting.add(key);

  const evalFunctionCall = (fnName: string, argText: string): string => {
    const args = splitFormulaArgs(argText);

    const collectValues = (argList: string[]): string[] => {
      const out: string[] = [];
      for (const a of argList) {
        if (/^[A-Z]+\d+:[A-Z]+\d+$/i.test(a)) {
          for (const r of expandCellRange(a)) {
            const v = evaluateSheetCell(sheet, r, nextVisiting);
            if (isFormulaError(v)) throw new Error(v);
            out.push(v);
          }
        } else {
          const v = evalSub(a);
          if (isFormulaError(v)) throw new Error(v);
          out.push(v);
        }
      }
      return out;
    };

    const collectNumbers = (argList: string[]): number[] =>
      collectValues(argList)
        .map((s) => (s.trim() === '' ? NaN : Number(s)))
        .filter((n) => Number.isFinite(n));

    if (fnName === 'SUM') {
      return String(collectNumbers(args).reduce((a, b) => a + b, 0));
    }
    if (fnName === 'AVG' || fnName === 'AVERAGE') {
      const nums = collectNumbers(args);
      return nums.length === 0 ? '0' : String(nums.reduce((a, b) => a + b, 0) / nums.length);
    }
    if (fnName === 'MIN') {
      const nums = collectNumbers(args);
      return nums.length === 0 ? '0' : String(Math.min(...nums));
    }
    if (fnName === 'MAX') {
      const nums = collectNumbers(args);
      return nums.length === 0 ? '0' : String(Math.max(...nums));
    }
    if (fnName === 'COUNT') {
      return String(collectNumbers(args).length);
    }
    if (fnName === 'ABS') {
      const v = evalSub(args[0] || '0');
      if (isFormulaError(v)) return v;
      const n = Number(v);
      return Number.isFinite(n) ? String(Math.abs(n)) : '#VALUE!';
    }
    if (fnName === 'ROUND') {
      const v0 = evalSub(args[0] || '0');
      if (isFormulaError(v0)) return v0;
      const v1 = evalSub(args[1] || '0');
      if (isFormulaError(v1)) return v1;
      const n = Number(v0);
      const digits = Number(v1);
      if (!Number.isFinite(n) || !Number.isFinite(digits)) return '#VALUE!';
      const p = Math.pow(10, Math.max(0, Math.min(8, Math.round(digits || 0))));
      return String(Math.round(n * p) / p);
    }
    if (fnName === 'IF') {
      const cond = evaluateCondition(args[0] || '', (t) => {
        const res = evalSub(t);
        if (isFormulaError(res)) throw new Error(res);
        return res;
      });
      return cond ? evalSub(args[1] || '') : evalSub(args[2] || '');
    }
    if (fnName === 'CONCAT') {
      return collectValues(args).join('');
    }
    if (fnName === 'LEN') {
      const v = evalSub(args[0] || '');
      if (isFormulaError(v)) return v;
      return String(v.length);
    }
    if (fnName === 'UPPER') {
      const v = evalSub(args[0] || '');
      if (isFormulaError(v)) return v;
      return v.toUpperCase();
    }
    if (fnName === 'LOWER') {
      const v = evalSub(args[0] || '');
      if (isFormulaError(v)) return v;
      return v.toLowerCase();
    }
    return '#NAME?';
  };

  const evalSub = (exprRaw: string): string => {
    const expr = exprRaw.trim();
    if (!expr) return '';
    if (isFormulaError(expr)) return expr;
    if (isSingleQuotedLiteral(expr)) {
      return expr.slice(1, -1);
    }
    if (/^[A-Z]+\d+$/i.test(expr)) {
      return evaluateSheetCell(sheet, expr, nextVisiting);
    }

    // Whole-expression single function call (preserves string-returning functions like IF/CONCAT)
    const wholeFn = matchWholeFunctionCall(expr);
    if (wholeFn) {
      return evalFunctionCall(wholeFn.fnName, wholeFn.argText);
    }

    // Iteratively resolve innermost FUNC(...) calls inside compound expressions (e.g. =SUM(A1:A3)+SUM(B1:B3) or =SUM(A1:A3)+10)
    let resolvedExpr = expr;
    for (let iter = 0; iter < 64; iter++) {
      const inner = findInnermostFunctionCall(resolvedExpr);
      if (!inner) break;
      const fnVal = evalFunctionCall(inner.fnName, inner.argText);
      if (isFormulaError(fnVal)) return fnVal;
      resolvedExpr =
        resolvedExpr.slice(0, inner.start) + fnVal + resolvedExpr.slice(inner.end);
    }

    // Substitute inline cell refs inside arithmetic expressions (e.g. A1+B1*2)
    let errHit: string | null = null;
    const replaced = resolvedExpr.replace(/\b([A-Z]+\d+)\b/gi, (match) => {
      const v = evaluateSheetCell(sheet, match, nextVisiting);
      if (isFormulaError(v)) {
        if (!errHit) errHit = v;
        return '0';
      }
      if (v.trim() === '') return '0';
      const n = Number(v);
      if (!Number.isFinite(n)) {
        if (!errHit) errHit = '#VALUE!';
        return '0';
      }
      return String(n);
    });
    if (errHit) return errHit;
    const num = evaluateArithmetic(replaced);
    return Number.isInteger(num) ? String(num) : String(Number(num.toFixed(6)));
  };

  try {
    return evalSub(raw.slice(1));
  } catch (err) {
    return err instanceof Error && err.message.startsWith('#') ? err.message : '#ERR!';
  }
}

export function createEmptySheet(rows = 20, cols = 8, name = 'Sheet1'): SpreadsheetSheet {
  return {name, rows, cols, cells: {}};
}

export function sheetFromRows(rows: string[][], name = 'Sheet1'): SpreadsheetSheet {
  const cells: Record<string, string> = {};
  let maxCols = 6;
  for (let r = 0; r < rows.length; r++) {
    const cols = rows[r];
    maxCols = Math.max(maxCols, cols.length);
    for (let c = 0; c < cols.length; c++) {
      if (cols[c] !== '') cells[toCellRef(r, c)] = cols[c];
    }
  }
  return {name, rows: Math.max(12, rows.length + 4), cols: Math.max(6, maxCols + 2), cells};
}

function parseDelimitedRows(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  if (!text.trim()) return [];
  // Detect delimiter (\t, ;, ,) outside quotes on the first non-empty line
  const firstLine = text.split(/\r?\n/).find((l) => l.trim().length > 0) || '';
  const countOutsideQuotes = (line: string, delim: string): number => {
    let inQ = false;
    let count = 0;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQ && line[i + 1] === '"') {
          i++;
        } else {
          inQ = !inQ;
        }
      } else if (!inQ && ch === delim) {
        count++;
      }
    }
    return count;
  };
  const tabCount = countOutsideQuotes(firstLine, '\t');
  const semiCount = countOutsideQuotes(firstLine, ';');
  const commaCount = countOutsideQuotes(firstLine, ',');
  const delim =
    tabCount > 0 && tabCount >= semiCount && tabCount >= commaCount
      ? '\t'
      : semiCount > commaCount
        ? ';'
        : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export function sheetFromCsv(csv: string, name = 'Sheet1'): SpreadsheetSheet {
  return sheetFromRows(parseDelimitedRows(csv), name);
}

export function sheetToCsv(sheet: SpreadsheetSheet, evaluateFormulas = true): string {
  let maxR = 0;
  let maxC = 0;
  for (const key of Object.keys(sheet.cells)) {
    const parsed = parseCellRef(key);
    if (!parsed) continue;
    maxR = Math.max(maxR, parsed.row + 1);
    maxC = Math.max(maxC, parsed.col + 1);
  }
  const lines: string[] = [];
  for (let r = 0; r < maxR; r++) {
    const rowVals: string[] = [];
    for (let c = 0; c < maxC; c++) {
      const ref = toCellRef(r, c);
      const val = evaluateFormulas ? evaluateSheetCell(sheet, ref) : sheet.cells[ref] ?? '';
      if (/[",\n\r]/.test(val)) {
        rowVals.push(`"${val.replace(/"/g, '""')}"`);
      } else {
        rowVals.push(val);
      }
    }
    lines.push(rowVals.join(','));
  }
  return lines.join('\n');
}

function escapeXmlStr(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Minimal valid OOXML .xlsx generator (preserves both raw formulas & cached evaluated values) */
export async function exportSheetToXlsxBytes(sheet: SpreadsheetSheet): Promise<Uint8Array> {
  const zip = new JSZip();
  const rowsMap = new Map<number, Array<{ref: string; col: number; raw: string; evalVal: string}>>();

  for (const [ref, raw] of Object.entries(sheet.cells)) {
    if (!raw) continue;
    const parsed = parseCellRef(ref);
    if (!parsed) continue;
    const list = rowsMap.get(parsed.row + 1) ?? [];
    list.push({ref, col: parsed.col, raw, evalVal: evaluateSheetCell(sheet, ref)});
    rowsMap.set(parsed.row + 1, list);
  }

  const sortedRows = Array.from(rowsMap.keys()).sort((a, b) => a - b);
  const rowXmls = sortedRows.map((rowNum) => {
    const items = (rowsMap.get(rowNum) ?? []).sort((a, b) => a.col - b.col);
    const cellsXml = items
      .map((cell) => {
        if (cell.raw.startsWith('=')) {
          const formulaBody = escapeXmlStr(cell.raw.slice(1));
          const evalNum = Number(cell.evalVal);
          if (cell.evalVal !== '' && Number.isFinite(evalNum)) {
            return `<c r="${cell.ref}"><f>${formulaBody}</f><v>${evalNum}</v></c>`;
          }
          return `<c r="${cell.ref}" t="str"><f>${formulaBody}</f><v>${escapeXmlStr(cell.evalVal)}</v></c>`;
        }
        const n = Number(cell.raw);
        if (cell.raw.trim() !== '' && Number.isFinite(n)) {
          return `<c r="${cell.ref}"><v>${n}</v></c>`;
        }
        return `<c r="${cell.ref}" t="inlineStr"><is><t>${escapeXmlStr(cell.raw)}</t></is></c>`;
      })
      .join('');
    return `<row r="${rowNum}">${cellsXml}</row>`;
  });

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rowXmls.join('')}</sheetData></worksheet>`;

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );
  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="${escapeXmlStr(sheet.name || 'Sheet1')}" sheetId="1" r:id="rId1"/></sheets>
</workbook>`
  );
  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`
  );
  zip.file('xl/worksheets/sheet1.xml', sheetXml);

  return zip.generateAsync({type: 'uint8array', compression: 'DEFLATE'});
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/** Reads an OOXML .xlsx file back into a SpreadsheetSheet (preserving formulas, inlineStr, sharedStrings, and numbers) */
export async function importSheetFromXlsxBytes(xlsxBytes: Uint8Array): Promise<SpreadsheetSheet> {
  const zip = await JSZip.loadAsync(xlsxBytes);
  const sharedStrings: string[] = [];
  const ssXml = await zip.file('xl/sharedStrings.xml')?.async('string');
  if (ssXml) {
    const siRe = /<si\b[\s\S]*?<\/si>/g;
    let m: RegExpExecArray | null;
    while ((m = siRe.exec(ssXml)) !== null) {
      const texts: string[] = [];
      const tRe = /<t[^>]*>([\s\S]*?)<\/t>/g;
      let tm: RegExpExecArray | null;
      while ((tm = tRe.exec(m[0])) !== null) {
        texts.push(decodeXmlEntities(tm[1]));
      }
      sharedStrings.push(texts.join(''));
    }
  }

  const sheetXml = await zip.file('xl/worksheets/sheet1.xml')?.async('string');
  if (!sheetXml) return createEmptySheet();

  const cells: Record<string, string> = {};
  let maxRow = 12;
  let maxCol = 6;
  const cellRe = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
  let cm: RegExpExecArray | null;
  while ((cm = cellRe.exec(sheetXml)) !== null) {
    const attrs = cm[1];
    const body = cm[2];
    const refM = /r="([A-Z]+\d+)"/i.exec(attrs);
    if (!refM) continue;
    const ref = refM[1].toUpperCase();
    const parsed = parseCellRef(ref);
    if (parsed) {
      maxRow = Math.max(maxRow, parsed.row + 4);
      maxCol = Math.max(maxCol, parsed.col + 2);
    }

    const typeM = /t="([^"]+)"/.exec(attrs);
    const cellType = typeM ? typeM[1] : '';
    const fM = /<f[^>]*>([\s\S]*?)<\/f>/.exec(body);
    if (fM) {
      cells[ref] = '=' + decodeXmlEntities(fM[1]);
      continue;
    }
    if (cellType === 'inlineStr') {
      const tM = /<t[^>]*>([\s\S]*?)<\/t>/.exec(body);
      if (tM) {
        cells[ref] = decodeXmlEntities(tM[1]);
      }
      continue;
    }
    const vM = /<v[^>]*>([\s\S]*?)<\/v>/.exec(body);
    if (vM) {
      if (cellType === 's') {
        const idx = parseInt(vM[1], 10);
        cells[ref] = sharedStrings[idx] ?? '';
      } else {
        cells[ref] = vM[1];
      }
    }
  }

  return {name: 'Sheet1', rows: maxRow, cols: maxCol, cells};
}
