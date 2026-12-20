import JSZip from 'jszip';
import {PDFDocument} from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import {PickedFile} from '../data/models';
import {canvasToBlob} from './imaging';
import {ensurePdfWorker} from './pdfOps';

const RTF_SKIP_DESTINATIONS = new Set([
  'fonttbl',
  'colortbl',
  'stylesheet',
  'info',
  'pict',
  'header',
  'headerl',
  'headerr',
  'headerf',
  'footer',
  'footerl',
  'footerr',
  'footerf',
  'listtable',
  'listoverridetable',
  'revtbl',
  'rsidtbl',
  'generator',
  'mmathpr',
  'themedata',
  'colorschememapping',
  'latentstyles',
  'datastore',
  'xmlnstbl',
  'object',
  'fldinst',
]);

function decodeWin1254Bytes(bytes: number[]): string {
  if (bytes.length === 0) return '';
  try {
    return new TextDecoder('windows-1254').decode(new Uint8Array(bytes));
  } catch {
    try {
      return new TextDecoder('windows-1252').decode(new Uint8Array(bytes));
    } catch {
      return String.fromCharCode(...bytes);
    }
  }
}

function stripRtfHeaderGroups(rtf: string): string {
  let out = '';
  let i = 0;
  const len = rtf.length;
  while (i < len) {
    if (rtf[i] === '{') {
      const rest = rtf.slice(i + 1);
      const isIgnorable = /^\s*\\\*/.test(rest);
      const destMatch = /^\s*\\([a-zA-Z]+)/.exec(rest);
      const destName = destMatch ? destMatch[1].toLowerCase() : '';
      if (isIgnorable || (destName && RTF_SKIP_DESTINATIONS.has(destName))) {
        let depth = 1;
        i++;
        while (i < len && depth > 0) {
          if (rtf[i] === '\\' && i + 1 < len) {
            i += 2;
            continue;
          }
          if (rtf[i] === '{') depth++;
          else if (rtf[i] === '}') depth--;
          i++;
        }
        continue;
      }
    }
    out += rtf[i++];
  }
  return out;
}

function stripRtf(rtf: string): string {
  const withoutGroups = stripRtfHeaderGroups(rtf);
  const withUnicode = withoutGroups.replace(
    /\\u(-?\d+)(?:\\'[0-9a-fA-F]{2}| ?[^\\{}]?)/g,
    (_, numStr: string) => {
      let code = parseInt(numStr, 10);
      if (!Number.isFinite(code)) return '';
      if (code < 0) code += 65536;
      return String.fromCharCode(code);
    }
  );
  const withHexDecoded = withUnicode.replace(/(?:\\'[0-9a-fA-F]{2})+/g, (seq) => {
    const bytes: number[] = [];
    const hexRe = /\\'([0-9a-fA-F]{2})/g;
    let m: RegExpExecArray | null;
    while ((m = hexRe.exec(seq)) !== null) {
      bytes.push(parseInt(m[1], 16));
    }
    return decodeWin1254Bytes(bytes);
  });

  return withHexDecoded
    .replace(/\\(par[d]?|line)\b ?/g, '\n')
    .replace(/\\tab\b ?/g, '\t')
    .replace(/\\~/g, ' ')
    .replace(/\\_/g, '-')
    .replace(/\\-/g, '')
    .replace(/\\([\\{}])/g, '$1')
    .replace(/\\[a-zA-Z]+-?\d* ?/g, '')
    .replace(/[{}]/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function stripHtml(html: string): string {
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script, style, noscript').forEach((el) => el.remove());
    return (doc.body?.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim();
  }
  return html
    .replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseCsvRows(raw: string, delimiter?: string): string[][] {
  const clean = raw.replace(/^\uFEFF/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0] || '';
  const sep =
    delimiter ||
    (firstLine.includes('\t') && !firstLine.includes(',')
      ? '\t'
      : firstLine.split(';').length > firstLine.split(',').length
        ? ';'
        : ',');

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === sep) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((c) => c.trim().length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((c) => c.trim().length > 0)) {
      rows.push(row);
    }
  }
  return rows;
}

function serializeCsvRows(rows: string[][]): string {
  return rows
    .map((r) =>
      r
        .map((cell) => {
          const val = cell ?? '';
          if (/[",\r\n]/.test(val)) {
            return `"${val.replace(/"/g, '""')}"`;
          }
          return val;
        })
        .join(',')
    )
    .join('\r\n');
}

function colRefToIndex(ref: string | null): number | null {
  if (!ref) return null;
  const m = ref.trim().toUpperCase().match(/^([A-Z]+)/);
  if (!m) return null;
  let idx = 0;
  for (let i = 0; i < m[1].length; i++) {
    idx = idx * 26 + (m[1].charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

async function extractXlsxRows(file: Blob): Promise<string[][]> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const sharedStrings: string[] = [];
  const shared = zip.file('xl/sharedStrings.xml');
  if (shared && typeof DOMParser !== 'undefined') {
    const xml = await shared.async('text');
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const siNodes = Array.from(doc.getElementsByTagName('si'));
    for (const si of siNodes) {
      const parts = Array.from(si.getElementsByTagName('t')).map((t) => t.textContent ?? '');
      sharedStrings.push(parts.join(''));
    }
  }

  const sheetPaths = Object.keys(zip.files)
    .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k))
    .sort((a, b) => a.localeCompare(b, undefined, {numeric: true}));

  const allRows: string[][] = [];
  for (const sp of sheetPaths) {
    const xml = await zip.files[sp].async('text');
    if (typeof DOMParser === 'undefined') continue;
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const rows = Array.from(doc.getElementsByTagName('row'));
    for (const row of rows) {
      const cells = Array.from(row.getElementsByTagName('c'));
      const vals: string[] = [];
      let nextCol = 0;
      for (const cell of cells) {
        const parsedCol = colRefToIndex(cell.getAttribute('r'));
        const colIdx = parsedCol !== null ? parsedCol : nextCol;
        nextCol = colIdx + 1;

        const cellType = cell.getAttribute('t');
        let cellVal = '';
        if (cellType === 'inlineStr') {
          cellVal = Array.from(cell.getElementsByTagName('t'))
            .map((t) => t.textContent ?? '')
            .join('')
            .trim();
        } else {
          const vNode = cell.getElementsByTagName('v')[0];
          const rawVal = vNode?.textContent?.trim() ?? '';
          if (rawVal) {
            if (cellType === 's') {
              const idx = parseInt(rawVal, 10);
              cellVal = Number.isFinite(idx) ? (sharedStrings[idx] ?? rawVal).trim() : rawVal;
            } else if (cellType === 'b') {
              cellVal = rawVal === '1' || rawVal.toLowerCase() === 'true' ? 'TRUE' : 'FALSE';
            } else {
              // Preserves numeric values, formula strings ('str'), and error codes ('e' e.g. #N/A, #DIV/0!)
              cellVal = rawVal;
            }
          }
        }
        vals[colIdx] = cellVal;
      }
      for (let i = 0; i < vals.length; i++) {
        if (vals[i] === undefined) vals[i] = '';
      }
      if (vals.some((v) => v.length > 0)) {
        allRows.push(vals);
      }
    }
  }
  return allRows;
}

async function extractOdsRows(file: Blob): Promise<string[][]> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const xmlEntry = zip.file('content.xml');
  if (!xmlEntry || typeof DOMParser === 'undefined') return [];
  const xml = await xmlEntry.async('text');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const rowNodes = Array.from(doc.getElementsByTagName('*')).filter(
    (el) => el.localName === 'table-row'
  );
  const allRows: string[][] = [];
  for (const rowEl of rowNodes) {
    const cellNodes = Array.from(rowEl.children).filter(
      (el) => el.localName === 'table-cell' || el.localName === 'covered-table-cell'
    );
    const vals: string[] = [];
    for (const cell of cellNodes) {
      const repAttr = cell.getAttribute('table:number-columns-repeated');
      const repeat = Math.min(32, Math.max(1, parseInt(repAttr || '1', 10) || 1));
      const pNodes = Array.from(cell.getElementsByTagName('*')).filter((el) => el.localName === 'p');
      const txt = pNodes.length > 0
        ? pNodes.map((p) => p.textContent ?? '').join(' ').trim()
        : (cell.textContent ?? '').trim();
      for (let r = 0; r < repeat; r++) {
        vals.push(txt);
      }
    }
    while (vals.length > 0 && vals[vals.length - 1] === '') {
      vals.pop();
    }
    if (vals.some((v) => v.length > 0)) {
      allRows.push(vals);
    }
    if (allRows.length >= 500) break;
  }
  return allRows;
}

export async function extractStructuredRows(file: PickedFile): Promise<string[][]> {
  const ext = file.ext.toLowerCase();
  if (ext === 'xlsx') {
    const rows = await extractXlsxRows(file.file);
    if (rows.length > 0) return rows;
    return [];
  }
  if (ext === 'ods') {
    const rows = await extractOdsRows(file.file);
    return rows;
  }
  if (ext === 'xls') {
    const headBytes = new Uint8Array(await file.file.slice(0, 8).arrayBuffer());
    const isZipContainer = headBytes[0] === 0x50 && headBytes[1] === 0x4b;
    if (isZipContainer) {
      const rows = await extractXlsxRows(file.file);
      if (rows.length > 0) return rows;
    }
    throw new Error(
      'Eski ikili Office biçimi (.xls) cihaz içinde doğrudan ayrıştırılamıyor. Lütfen dosyayı .xlsx veya CSV olarak kaydedip tekrar deneyin.'
    );
  }
  const raw = await file.file.text();
  if (ext === 'json') {
    const parsed = JSON.parse(raw);
    const arr = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).data)
        ? ((parsed as Record<string, unknown>).data as unknown[])
        : [parsed];
    if (arr.length === 0) return [];
    if (Array.isArray(arr[0])) {
      return arr.map((r) => (Array.isArray(r) ? r.map((v) => String(v ?? '')) : [String(r ?? '')]));
    }
    if (arr[0] && typeof arr[0] === 'object') {
      const keys = Array.from(
        new Set(arr.flatMap((item) => (item && typeof item === 'object' ? Object.keys(item as object) : [])))
      );
      const header = keys;
      const body = arr.map((item) => {
        const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        return keys.map((k) => {
          const v = rec[k];
          if (v === null || v === undefined) return '';
          return typeof v === 'object' ? JSON.stringify(v) : String(v);
        });
      });
      return [header, ...body];
    }
  }
  return parseCsvRows(raw, ext === 'tsv' ? '\t' : undefined);
}

export async function extractDocumentText(file: PickedFile): Promise<string> {
  let ext = file.ext.toLowerCase();

  if (ext === 'doc' || ext === 'xls' || ext === 'ppt') {
    const headBytes = new Uint8Array(await file.file.slice(0, 8).arrayBuffer());
    const isZipContainer = headBytes[0] === 0x50 && headBytes[1] === 0x4b;
    const isOleBinary =
      headBytes.length >= 4 &&
      headBytes[0] === 0xd0 &&
      headBytes[1] === 0xcf &&
      headBytes[2] === 0x11 &&
      headBytes[3] === 0xe0;
    if (isOleBinary || !isZipContainer) {
      const modernExt = ext === 'doc' ? '.docx' : ext === 'xls' ? '.xlsx' : '.pptx';
      throw new Error(
        `Eski ikili Office biçimi (.${ext}) cihaz içinde doğrudan ayrıştırılamıyor. Lütfen dosyayı ${modernExt} veya PDF olarak kaydedip tekrar deneyin.`
      );
    }
    ext = ext === 'doc' ? 'docx' : ext === 'xls' ? 'xlsx' : 'pptx';
  }

  if (ext === 'docx') {
    const zip = await JSZip.loadAsync(await file.file.arrayBuffer());
    const xmlEntry = zip.file('word/document.xml');
    if (!xmlEntry) throw new Error('Geçersiz DOCX dosyası.');
    const xml = await xmlEntry.async('text');
    if (typeof DOMParser !== 'undefined') {
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      const paragraphs = Array.from(doc.getElementsByTagName('w:p'));
      const lines = paragraphs.map((p) => {
        const parts: string[] = [];
        const nodes = Array.from(p.getElementsByTagName('*'));
        for (const node of nodes) {
          if (node.localName === 't') {
            parts.push(node.textContent ?? '');
          } else if (node.localName === 'tab') {
            parts.push('\t');
          } else if (node.localName === 'br' || node.localName === 'cr') {
            parts.push('\n');
          }
        }
        return parts.join('');
      });
      return lines.join('\n').trim();
    }
    return xml.replace(/<[^>]+>/g, ' ').trim();
  }

  if (ext === 'odt' || ext === 'odp') {
    const zip = await JSZip.loadAsync(await file.file.arrayBuffer());
    const xmlEntry = zip.file('content.xml');
    if (!xmlEntry) throw new Error(`Geçersiz ${ext.toUpperCase()} dosyası.`);
    const xml = await xmlEntry.async('text');
    if (typeof DOMParser !== 'undefined') {
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      const blocks = Array.from(doc.getElementsByTagName('*')).filter(
        (el) => el.localName === 'h' || el.localName === 'p'
      );
      return blocks.map((b) => b.textContent ?? '').join('\n').trim();
    }
    return xml.replace(/<[^>]+>/g, ' ').trim();
  }

  if (ext === 'ods') {
    const rows = await extractOdsRows(file.file);
    if (rows.length > 0) {
      return rows.map((r) => r.join(' \t ')).join('\n');
    }
    throw new Error('Bu ODS dosyasında çıkarılabilir metin bulunamadı.');
  }

  if (ext === 'xlsx' || ext === 'pptx') {
    if (ext === 'xlsx') {
      const rows = await extractXlsxRows(file.file);
      if (rows.length > 0) {
        return rows.map((r) => r.join(' \t ')).join('\n');
      }
      throw new Error('Bu XLSX dosyasında çıkarılabilir metin bulunamadı.');
    }
    if (ext === 'pptx') {
      const {extractOrderedPptxSlides} = await import('./docOfficeExtras');
      const cards = await extractOrderedPptxSlides(new Uint8Array(await file.file.arrayBuffer()));
      const blocks = cards
        .map((c) => [`[${c.slideNumber}] ${c.title}`, ...c.paragraphs].filter(Boolean).join('\n'))
        .filter((s) => s.trim().length > 0);
      if (blocks.length > 0) return blocks.join('\n\n');
      throw new Error('Bu PPTX dosyasında çıkarılabilir metin bulunamadı (yalnızca görsel içeriyor olabilir).');
    }
  }

  const headCheck = new Uint8Array(await file.file.slice(0, 4).arrayBuffer());
  if (
    headCheck.length >= 4 &&
    headCheck[0] === 0x50 &&
    headCheck[1] === 0x4b &&
    headCheck[2] === 0x03 &&
    headCheck[3] === 0x04
  ) {
    throw new Error('Bu dosyada çıkarılabilir metin bulunamadı.');
  }

  const raw = await file.file.text();
  if (ext === 'rtf') return stripRtf(raw);
  if (ext === 'html' || ext === 'htm') return stripHtml(raw);
  return raw;
}

export async function documentToTextBlob(file: PickedFile): Promise<Blob> {
  const text = await extractDocumentText(file);
  return new Blob([text], {type: 'text/plain;charset=utf-8'});
}

function wrapParagraph(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  if (!text) return [''];
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) {
        lines.push(current);
        current = '';
      }
      if (ctx.measureText(word).width <= maxWidth) {
        current = word;
      } else {
        let chunk = '';
        for (const ch of word) {
          const nextChunk = chunk + ch;
          if (chunk && ctx.measureText(nextChunk).width > maxWidth) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk = nextChunk;
          }
        }
        current = chunk;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

export async function documentToPdfBlob(
  file: PickedFile,
  onProgress?: (ratio: number) => void
): Promise<Blob> {
  const text = await extractDocumentText(file);
  const rawParagraphs = (text || '(Boş belge)').split(/\r?\n/);

  const pageW = 1240;
  const pageH = 1754;
  const marginX = 96;
  const marginY = 104;
  const lineH = 38;
  const maxTextW = pageW - marginX * 2;

  const measureCanvas = document.createElement('canvas');
  const pageCanvas = document.createElement('canvas');
  try {
    const mCtx = measureCanvas.getContext('2d');
    if (!mCtx) throw new Error('Canvas unavailable');
    mCtx.font = '400 24px "Plus Jakarta Sans", Arial, sans-serif';

    const wrappedLines: string[] = [];
    for (const para of rawParagraphs) {
      wrappedLines.push(...wrapParagraph(mCtx, para, maxTextW));
    }

    const linesPerPage = Math.max(10, Math.floor((pageH - marginY * 2) / lineH));
    const totalPages = Math.max(1, Math.ceil(wrappedLines.length / linesPerPage));
    const doc = await PDFDocument.create();

    pageCanvas.width = pageW;
    pageCanvas.height = pageH;
    const ctx = pageCanvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');

    for (let p = 0; p < totalPages; p++) {
      onProgress?.((p / totalPages) * 0.85);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, pageW, pageH);
      ctx.fillStyle = '#18202C';
      ctx.font = '400 24px "Plus Jakarta Sans", Arial, sans-serif';
      ctx.textBaseline = 'top';

      const slice = wrappedLines.slice(p * linesPerPage, (p + 1) * linesPerPage);
      slice.forEach((line, idx) => {
        ctx.fillText(line, marginX, marginY + idx * lineH);
      });

      ctx.fillStyle = '#6E7B8F';
      ctx.font = '500 18px "Plus Jakarta Sans", Arial, sans-serif';
      ctx.fillText(`${p + 1} / ${totalPages}`, pageW - marginX - 60, pageH - 58);

      const jpgBlob = await canvasToBlob(pageCanvas, 'jpg', 90);
      const embedded = await doc.embedJpg(await jpgBlob.arrayBuffer());
      const page = doc.addPage([595.28, 841.89]);
      page.drawImage(embedded, {x: 0, y: 0, width: 595.28, height: 841.89});
    }

    onProgress?.(0.95);
    const bytes = await doc.save();
    return new Blob([new Uint8Array(bytes)], {type: 'application/pdf'});
  } finally {
    measureCanvas.width = 0;
    measureCanvas.height = 0;
    pageCanvas.width = 0;
    pageCanvas.height = 0;
  }
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function packParagraphsIntoDocxBlob(paragraphs: string[]): Promise<Blob> {
  const safeList = paragraphs.length > 0 ? paragraphs : [''];
  const bodyXml = safeList
    .map((rawLine) => {
      const trimmed = rawLine.trim();
      if (/^#{1,3}\s+/.test(trimmed)) {
        const cleanTitle = trimmed.replace(/^#{1,3}\s+/, '');
        return `<w:p><w:r><w:rPr><w:b/><w:sz w:val="28"/></w:rPr><w:t xml:space="preserve">${escapeXml(cleanTitle)}</w:t></w:r></w:p>`;
      }
      return `<w:p><w:r><w:t xml:space="preserve">${escapeXml(rawLine)}</w:t></w:r></w:p>`;
    })
    .join('');

  const documentXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    `<w:body>${bodyXml}<w:sectPr/></w:body></w:document>`;

  const contentTypesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '</Types>';

  const relsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>';

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypesXml);
  zip.file('_rels/.rels', relsXml);
  zip.file('word/document.xml', documentXml);

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

export async function documentToDocxBlob(
  file: PickedFile,
  onProgress?: (ratio: number) => void
): Promise<Blob> {
  onProgress?.(0.3);
  const text = await extractDocumentText(file);
  const lines = (text || '').split(/\r?\n/);
  onProgress?.(0.8);
  return packParagraphsIntoDocxBlob(lines);
}

function buildHtmlTablePage(title: string, rows: string[][]): string {
  const header = rows[0] ?? [];
  const bodyRows = rows.slice(1);
  const thHtml = header.map((h) => `<th>${escapeHtml(h)}</th>`).join('');
  const tbodyHtml = bodyRows
    .map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`)
    .join('\n');

  return `<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 2rem auto; max-width: 1120px; padding: 0 1.25rem; background: #0f172a; color: #e2e8f0; }
    h1 { font-size: 1.4rem; margin-bottom: 1rem; }
    .wrap { overflow-x: auto; border: 1px solid #334155; border-radius: 12px; background: #1e293b; }
    table { width: 100%; border-collapse: collapse; font-size: 0.875rem; font-variant-numeric: tabular-nums; }
    th, td { padding: 0.65rem 0.9rem; border-bottom: 1px solid #334155; text-align: left; }
    th { background: #0f172a; font-weight: 700; color: #f8fafc; }
    @media (prefers-color-scheme: light) {
      body { background: #f8fafc; color: #0f172a; }
      .wrap { background: #ffffff; border-color: #cbd5e1; }
      th, td { border-color: #e2e8f0; }
      th { background: #f1f5f9; color: #0f172a; }
    }
  </style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <div class="wrap">
    <table>
      <thead><tr>${thHtml}</tr></thead>
      <tbody>${tbodyHtml}</tbody>
    </table>
  </div>
</body>
</html>`;
}

export async function documentToHtmlBlob(file: PickedFile): Promise<Blob> {
  const ext = file.ext.toLowerCase();
  if (['csv', 'tsv', 'xlsx', 'ods', 'xls', 'json'].includes(ext)) {
    const rows = await extractStructuredRows(file);
    if (rows.length > 0) {
      return new Blob([buildHtmlTablePage(file.baseName, rows)], {type: 'text/html;charset=utf-8'});
    }
  }

  const text = await extractDocumentText(file);
  const lines = text.split(/\r?\n/);
  const htmlBlocks: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('### ')) {
      htmlBlocks.push(`<h3>${escapeHtml(trimmed.slice(4))}</h3>`);
    } else if (trimmed.startsWith('## ')) {
      htmlBlocks.push(`<h2>${escapeHtml(trimmed.slice(3))}</h2>`);
    } else if (trimmed.startsWith('# ')) {
      htmlBlocks.push(`<h1>${escapeHtml(trimmed.slice(2))}</h1>`);
    } else if (/^[-*]\s+/.test(trimmed)) {
      htmlBlocks.push(`<p>• ${escapeHtml(trimmed.replace(/^[-*]\s+/, ''))}</p>`);
    } else {
      htmlBlocks.push(`<p>${escapeHtml(line)}</p>`);
    }
  }

  const docHtml = `<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(file.baseName)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; max-width: 780px; margin: 2.5rem auto; padding: 0 1.25rem; line-height: 1.7; background: #0f172a; color: #e2e8f0; }
    h1, h2, h3 { color: #f8fafc; line-height: 1.3; margin-top: 1.6rem; }
    p { margin: 0.65rem 0; white-space: pre-wrap; }
    @media (prefers-color-scheme: light) {
      body { background: #ffffff; color: #0f172a; }
      h1, h2, h3 { color: #0f172a; }
    }
  </style>
</head>
<body>
  ${htmlBlocks.join('\n  ') || `<p>${escapeHtml(file.baseName)}</p>`}
</body>
</html>`;
  return new Blob([docHtml], {type: 'text/html;charset=utf-8'});
}

export async function convertTableDataBlob(
  file: PickedFile,
  targetFormat: 'csv' | 'json' | 'html'
): Promise<Blob> {
  const rows = await extractStructuredRows(file);
  if (rows.length === 0) {
    throw new Error('Tablo verisi bulunamadı. CSV, XLSX veya JSON dosyası seçin.');
  }

  if (targetFormat === 'csv') {
    const csv = '\uFEFF' + serializeCsvRows(rows);
    return new Blob([csv], {type: 'text/csv;charset=utf-8'});
  }

  if (targetFormat === 'html') {
    return new Blob([buildHtmlTablePage(file.baseName, rows)], {type: 'text/html;charset=utf-8'});
  }

  // JSON: use row[0] as keys if 2+ rows exist
  if (rows.length >= 2) {
    const headers = rows[0].map((h, idx) => h.trim() || `col_${idx + 1}`);
    const records = rows.slice(1).map((r) => {
      const obj: Record<string, string | number | boolean | null> = {};
      headers.forEach((key, idx) => {
        const raw = (r[idx] ?? '').trim();
        const lowerRaw = raw.toLowerCase();
        if (raw === '') {
          obj[key] = null;
        } else if (lowerRaw === 'true' || lowerRaw === 'false') {
          obj[key] = lowerRaw === 'true';
        } else if (
          /^-?\d+(\.\d+)?$/.test(raw) &&
          raw.replace(/^-/, '').split('.')[0].length < 15 &&
          !/^-?0\d/.test(raw)
        ) {
          obj[key] = Number(raw);
        } else {
          obj[key] = r[idx] ?? '';
        }
      });
      return obj;
    });
    return new Blob([JSON.stringify(records, null, 2)], {type: 'application/json;charset=utf-8'});
  }

  return new Blob([JSON.stringify(rows, null, 2)], {type: 'application/json;charset=utf-8'});
}

export async function pdfToDocxBlob(
  file: Blob,
  onProgress?: (ratio: number) => void
): Promise<Blob> {
  await ensurePdfWorker();
  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({data});
  const pdf = await loadingTask.promise;
  const pageParagraphs: string[] = [];

  try {
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      onProgress?.((pageNum - 1) / pdf.numPages);
      const page = await pdf.getPage(pageNum);
      const tc = await page.getTextContent();
      const strings = tc.items
        .map((item) => ('str' in item ? item.str : ''))
        .filter((s) => s.trim().length > 0);
      if (strings.length > 0) {
        pageParagraphs.push(strings.join(' '));
      }
      page.cleanup();
    }
  } finally {
    await loadingTask.destroy();
  }

  if (pageParagraphs.length === 0) {
    pageParagraphs.push('(PDF metin katmanı içermiyor veya görsel tabanlı.)');
  }

  onProgress?.(0.95);
  return packParagraphsIntoDocxBlob(pageParagraphs);
}
