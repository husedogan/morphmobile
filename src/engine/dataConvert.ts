// [CV-04] Zero-dependency Offline Structured Data Converter: JSON <-> CSV <-> XML <-> YAML-lite
// Protected with 5 MB input size guard and max nesting depth 32.

export type StructuredDataFormat = 'json' | 'csv' | 'xml' | 'yaml';

export const MAX_DATA_CONVERT_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_DATA_NESTING_DEPTH = 32;

function assertSafeInput(raw: string): void {
  if (raw.length > MAX_DATA_CONVERT_BYTES) {
    throw new Error(`Input exceeds maximum safe size (${MAX_DATA_CONVERT_BYTES} bytes).`);
  }
}

/** RFC 4180 compliant CSV parser (supports quoted fields, escaped "", embedded newlines & commas) */
export function parseCsv(raw: string, delimiter = ','): Array<Record<string, string>> {
  assertSafeInput(raw);
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  const nonEmpty = rows.filter((r) => r.some((cell) => cell.trim() !== ''));
  if (nonEmpty.length === 0) return [];
  const headers = nonEmpty[0].map((h, idx) => h.trim() || `col_${idx + 1}`);
  const out: Array<Record<string, string>> = [];
  for (let r = 1; r < nonEmpty.length; r++) {
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = nonEmpty[r][c] ?? '';
    }
    out.push(obj);
  }
  return out;
}

function escapeCsvCell(val: unknown, delimiter = ','): string {
  const s = val === null || val === undefined ? '' : typeof val === 'object' ? JSON.stringify(val) : String(val);
  if (s.includes('"') || s.includes(delimiter) || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function serializeCsv(data: unknown, delimiter = ','): string {
  const arr = Array.isArray(data) ? data : data && typeof data === 'object' ? [data] : [{value: data}];
  if (arr.length === 0) return '';
  const headers: string[] = [];
  const headerSet = new Set<string>();
  for (const item of arr) {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      for (const k of Object.keys(item as Record<string, unknown>)) {
        if (!headerSet.has(k)) {
          headerSet.add(k);
          headers.push(k);
        }
      }
    } else if (!headerSet.has('value')) {
      headerSet.add('value');
      headers.push('value');
    }
  }
  const lines = [headers.map((h) => escapeCsvCell(h, delimiter)).join(delimiter)];
  for (const item of arr) {
    const rec: Record<string, unknown> =
      item && typeof item === 'object' && !Array.isArray(item)
        ? (item as Record<string, unknown>)
        : {value: item};
    lines.push(headers.map((h) => escapeCsvCell(rec[h], delimiter)).join(delimiter));
  }
  return lines.join('\n');
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function unescapeXml(s: string): string {
  return s
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');
}

function safeXmlTag(name: string): string {
  const clean = name.replace(/[^a-zA-Z0-9_.-]/g, '_');
  if (!clean || /^[0-9.-]/.test(clean)) return `item_${clean}`;
  return clean;
}

export function serializeXml(data: unknown, rootName = 'root', depth = 0): string {
  if (depth > MAX_DATA_NESTING_DEPTH) {
    throw new Error(`Maximum nesting depth (${MAX_DATA_NESTING_DEPTH}) exceeded.`);
  }
  const pad = '  '.repeat(depth);
  const tag = safeXmlTag(rootName);

  if (data === null || data === undefined) {
    return `${pad}<${tag} />`;
  }
  if (typeof data !== 'object') {
    return `${pad}<${tag}>${escapeXml(String(data))}</${tag}>`;
  }
  if (Array.isArray(data)) {
    const children = data.map((item) => serializeXml(item, 'item', depth + 1)).join('\n');
    return `${pad}<${tag}>\n${children}\n${pad}</${tag}>`;
  }
  const entries = Object.entries(data as Record<string, unknown>);
  if (entries.length === 0) return `${pad}<${tag} />`;
  const children = entries.map(([k, v]) => serializeXml(v, k, depth + 1)).join('\n');
  return `${pad}<${tag}>\n${children}\n${pad}</${tag}>`;
}

/** Pure-JS XML parser (no DOMParser dependency so it works identically in Node & Browser) */
export function parseXml(raw: string): unknown {
  assertSafeInput(raw);
  const stripped = raw
    .replace(/^\uFEFF/, '')
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .trim();

  const tokenRe = /<(\/?)([a-zA-Z_][\w:.-]*)([^>]*?)(\/?)>|([^<]+)/g;
  type Node = {tag: string; children: Node[]; text: string};
  const root: Node = {tag: '__doc__', children: [], text: ''};
  const stack: Node[] = [root];

  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(stripped)) !== null) {
    const [, closing, tagName, , selfClosing, textChunk] = match;
    if (textChunk !== undefined) {
      const t = unescapeXml(textChunk.trim());
      if (t) {
        const cur = stack[stack.length - 1];
        cur.text = cur.text ? `${cur.text} ${t}` : t;
      }
      continue;
    }
    if (closing) {
      if (stack.length > 1) stack.pop();
    } else {
      if (stack.length > MAX_DATA_NESTING_DEPTH) {
        throw new Error(`XML nesting exceeds max depth (${MAX_DATA_NESTING_DEPTH}).`);
      }
      const node: Node = {tag: tagName, children: [], text: ''};
      stack[stack.length - 1].children.push(node);
      if (!selfClosing) stack.push(node);
    }
  }

  const nodeToJs = (n: Node): unknown => {
    if (n.children.length === 0) return parseScalar(n.text);
    const allItem = n.children.length > 0 && n.children.every((c) => c.tag === 'item');
    if (allItem) return n.children.map(nodeToJs);
    const obj: Record<string, unknown> = {};
    for (const c of n.children) {
      const val = nodeToJs(c);
      if (c.tag in obj) {
        const prev = obj[c.tag];
        obj[c.tag] = Array.isArray(prev) ? [...prev, val] : [prev, val];
      } else {
        obj[c.tag] = val;
      }
    }
    return obj;
  };

  if (root.children.length === 1) {
    return nodeToJs(root.children[0]);
  }
  return root.children.map(nodeToJs);
}

function parseScalar(raw: string): unknown {
  const t = raw.trim();
  if (t === '') return '';
  if (t === 'null' || t === '~') return null;
  if (t === 'true') return true;
  if (t === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(t)) {
    const n = Number(t);
    if (Number.isFinite(n)) return n;
  }
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    return t.slice(1, -1);
  }
  return t;
}

/** YAML-lite serializer (supports nested objects, arrays, primitives cleanly) */
export function serializeYaml(data: unknown, depth = 0): string {
  if (depth > MAX_DATA_NESTING_DEPTH) {
    throw new Error(`Maximum nesting depth (${MAX_DATA_NESTING_DEPTH}) exceeded.`);
  }
  const pad = '  '.repeat(depth);
  if (data === null || data === undefined) return 'null';
  if (typeof data === 'boolean' || typeof data === 'number') return String(data);
  if (typeof data === 'string') {
    if (data === '' || /[:#\n\r"']|^\s|\s$/.test(data) || /^(true|false|null|~|-?\d+(\.\d+)?)$/i.test(data)) {
      return JSON.stringify(data);
    }
    return data;
  }
  if (Array.isArray(data)) {
    if (data.length === 0) return '[]';
    return data
      .map((item) => {
        if (item !== null && typeof item === 'object') {
          const nested = serializeYaml(item, depth + 1);
          const firstTrimmed = nested.trimStart();
          return `${pad}- ${firstTrimmed}`;
        }
        return `${pad}- ${serializeYaml(item, depth + 1)}`;
      })
      .join('\n');
  }
  const entries = Object.entries(data as Record<string, unknown>);
  if (entries.length === 0) return '{}';
  return entries
    .map(([k, v]) => {
      if (v !== null && typeof v === 'object') {
        const isEmpty = Array.isArray(v) ? v.length === 0 : Object.keys(v).length === 0;
        if (isEmpty) return `${pad}${k}: ${Array.isArray(v) ? '[]' : '{}'}`;
        return `${pad}${k}:\n${serializeYaml(v, depth + 1)}`;
      }
      return `${pad}${k}: ${serializeYaml(v, depth + 1)}`;
    })
    .join('\n');
}

/** YAML-lite parser supporting indentation-based mappings, sequences, and scalars */
export function parseYaml(raw: string): unknown {
  assertSafeInput(raw);
  const lines = raw
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((l) => l.trim() !== '' && !l.trim().startsWith('#'));

  if (lines.length === 0) return {};

  let idx = 0;
  const getIndent = (line: string) => line.length - line.trimStart().length;

  const parseBlock = (minIndent: number, depth: number): unknown => {
    if (depth > MAX_DATA_NESTING_DEPTH) {
      throw new Error(`YAML nesting exceeds max depth (${MAX_DATA_NESTING_DEPTH}).`);
    }
    if (idx >= lines.length) return null;
    const firstTrim = lines[idx].trim();

    if (firstTrim.startsWith('- ') || firstTrim === '-') {
      const arr: unknown[] = [];
      const baseIndent = getIndent(lines[idx]);
      while (idx < lines.length) {
        const ind = getIndent(lines[idx]);
        const t = lines[idx].trim();
        if (ind < baseIndent || (!t.startsWith('- ') && t !== '-')) break;
        const rest = t === '-' ? '' : t.slice(2).trim();
        idx += 1;
        if (!rest) {
          arr.push(parseBlock(baseIndent + 1, depth + 1));
        } else if (rest.includes(': ') || rest.endsWith(':')) {
          const obj: Record<string, unknown> = {};
          const colon = rest.indexOf(':');
          const k = rest.slice(0, colon).trim();
          const vStr = rest.slice(colon + 1).trim();
          obj[k] = vStr ? parseScalar(vStr) : parseBlock(baseIndent + 2, depth + 1);
          while (idx < lines.length && getIndent(lines[idx]) > baseIndent) {
            const subLine = lines[idx].trim();
            const subColon = subLine.indexOf(':');
            if (subColon < 0) break;
            const sk = subLine.slice(0, subColon).trim();
            const sv = subLine.slice(subColon + 1).trim();
            const subInd = getIndent(lines[idx]);
            idx += 1;
            obj[sk] = sv ? parseScalar(sv) : parseBlock(subInd + 1, depth + 1);
          }
          arr.push(obj);
        } else {
          arr.push(parseScalar(rest));
        }
      }
      return arr;
    }

    const obj: Record<string, unknown> = {};
    const baseIndent = getIndent(lines[idx]);
    while (idx < lines.length) {
      const ind = getIndent(lines[idx]);
      if (ind < minIndent || ind < baseIndent) break;
      const t = lines[idx].trim();
      const colon = t.indexOf(':');
      if (colon < 0) {
        idx += 1;
        continue;
      }
      const key = t.slice(0, colon).trim();
      const valStr = t.slice(colon + 1).trim();
      idx += 1;
      if (valStr === '[]') {
        obj[key] = [];
      } else if (valStr === '{}') {
        obj[key] = {};
      } else if (valStr) {
        obj[key] = parseScalar(valStr);
      } else if (idx < lines.length && getIndent(lines[idx]) > ind) {
        obj[key] = parseBlock(ind + 1, depth + 1);
      } else {
        obj[key] = null;
      }
    }
    return obj;
  };

  return parseBlock(0, 0);
}

export function convertStructuredData(
  raw: string,
  from: StructuredDataFormat,
  to: StructuredDataFormat
): string {
  assertSafeInput(raw);
  let parsed: unknown;
  if (from === 'json') {
    parsed = JSON.parse(raw);
  } else if (from === 'csv') {
    parsed = parseCsv(raw);
  } else if (from === 'xml') {
    parsed = parseXml(raw);
  } else {
    parsed = parseYaml(raw);
  }

  if (to === 'json') return JSON.stringify(parsed, null, 2);
  if (to === 'csv') return serializeCsv(parsed);
  if (to === 'xml') return `<?xml version="1.0" encoding="UTF-8"?>\n${serializeXml(parsed, 'root', 0)}`;
  return serializeYaml(parsed, 0);
}
