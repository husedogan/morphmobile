import {
  PDFCheckBox,
  PDFDocument,
  PDFDropdown,
  PDFRadioGroup,
  PDFTextField,
  StandardFonts,
  rgb,
} from 'pdf-lib';

let cachedUnicodeTtfBytes: Uint8Array | null = null;
const cachedStyledTtfMap = new Map<string, Uint8Array>();

function resolveBundledFontFileName(
  family: 'sans' | 'serif' | 'mono',
  bold: boolean,
  italic: boolean
): {fileName: string; exactBold: boolean; exactItalic: boolean} {
  if (family === 'serif') {
    if (bold && italic) return {fileName: 'DejaVuSerif-BoldItalic.ttf', exactBold: true, exactItalic: true};
    if (bold) return {fileName: 'DejaVuSerif-Bold.ttf', exactBold: true, exactItalic: false};
    if (italic) return {fileName: 'DejaVuSerif-Italic.ttf', exactBold: false, exactItalic: true};
    return {fileName: 'DejaVuSerif.ttf', exactBold: false, exactItalic: false};
  }
  if (family === 'mono') {
    // DejaVuSansMono italic TTF is not bundled; italic always uses synthetic Tm shear.
    if (bold) return {fileName: 'DejaVuSansMono-Bold.ttf', exactBold: true, exactItalic: false};
    return {fileName: 'DejaVuSansMono.ttf', exactBold: false, exactItalic: false};
  }
  if (bold && italic) return {fileName: 'DejaVuSans-BoldOblique.ttf', exactBold: true, exactItalic: true};
  if (bold) return {fileName: 'DejaVuSans-Bold.ttf', exactBold: true, exactItalic: false};
  if (italic) return {fileName: 'DejaVuSans-Oblique.ttf', exactBold: false, exactItalic: true};
  return {fileName: 'DejaVuSans.ttf', exactBold: false, exactItalic: false};
}

async function fetchBundledFontBytes(fileName: string): Promise<Uint8Array | null> {
  const cached = cachedStyledTtfMap.get(fileName);
  if (cached) return cached;
  if (typeof window !== 'undefined' && typeof fetch === 'function') {
    try {
      const base = window.location?.origin ? window.location.origin : '';
      const resp = await fetch(`${base}/fonts/${fileName}`);
      if (!resp.ok) return null;
      const buf = new Uint8Array(await resp.arrayBuffer());
      if (buf.byteLength < 10_000) return null;
      cachedStyledTtfMap.set(fileName, buf);
      return buf;
    } catch {
      return null;
    }
  }
  // Node.js test/runtime fallback so Turkish Unicode PDF tests load the real bundled font
  try {
    const fs = await import(/* @vite-ignore */ 'node:fs/promises');
    const path = await import(/* @vite-ignore */ 'node:path');
    const abs = path.resolve(process.cwd(), 'public/fonts', fileName);
    const buf = await fs.readFile(abs);
    if (buf.byteLength < 10_000) return null;
    const out = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    cachedStyledTtfMap.set(fileName, out);
    return out;
  } catch {
    return null;
  }
}

export async function loadBundledUnicodeTtf(): Promise<Uint8Array | null> {
  if (cachedUnicodeTtfBytes) return cachedUnicodeTtfBytes;
  const buf = await fetchBundledFontBytes('DejaVuSans.ttf');
  if (buf) cachedUnicodeTtfBytes = buf;
  return buf;
}

/**
 * Loads a lazy, Turkish-complete bundled TTF matching the requested PDF font family/weight/slant
 * (`DejaVuSerif`, `DejaVuSans`, or `DejaVuSansMono`). Falls back to `DejaVuSans.ttf` if unavailable.
 */
export async function loadBundledStyledUnicodeTtf(
  family: 'sans' | 'serif' | 'mono',
  bold: boolean,
  italic: boolean
): Promise<{bytes: Uint8Array; fileName: string; exactBold: boolean; exactItalic: boolean} | null> {
  const spec = resolveBundledFontFileName(family, bold, italic);
  const bytes = await fetchBundledFontBytes(spec.fileName);
  if (bytes) {
    return {
      bytes,
      fileName: spec.fileName,
      exactBold: spec.exactBold,
      exactItalic: spec.exactItalic,
    };
  }
  const fallback = await loadBundledUnicodeTtf();
  if (!fallback) return null;
  return {
    bytes: fallback,
    fileName: 'DejaVuSans.ttf',
    exactBold: !bold,
    exactItalic: !italic,
  };
}

export interface PdfSpaceAuditResult {
  pageCount: number;
  totalBytes: number;
  avgBytesPerPage: number;
  formFieldCount: number;
  hasOutlines: boolean;
  estimatedSavingsPct: number;
}

export interface PdfClassificationResult {
  kind: 'text' | 'scanned' | 'hybrid';
  totalPages: number;
  textPages: number;
  scannedPages: number;
  avgCharsPerPage: number;
  recommendOcr: boolean;
}

/**
 * Classifies a PDF as text-based, scanned (image-only), or hybrid by sampling
 * page text content via pdf.js (with a Node-safe fallback when DOM/worker is unavailable).
 */
export async function classifyPdfContent(
  file: File | Blob
): Promise<PdfClassificationResult> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const MIN_TEXT_CHARS = 40;
  const MAX_SAMPLE_PAGES = 12;

  try {
    const pdfjsLib = await import('pdfjs-dist');
    const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';
    if (!isBrowser) {
      throw new Error('DOM unavailable');
    }
    const {ensurePdfWorker} = await import('./pdfOps');
    await ensurePdfWorker();
    const task = pdfjsLib.getDocument({data: bytes.slice()});
    const pdf = await task.promise;
    try {
      const totalPages = Math.max(0, pdf.numPages || 0);
      if (totalPages === 0) {
        return {
          kind: 'scanned',
          totalPages: 0,
          textPages: 0,
          scannedPages: 0,
          avgCharsPerPage: 0,
          recommendOcr: false,
        };
      }

      const sampleIndices: number[] = [];
      if (totalPages <= MAX_SAMPLE_PAGES) {
        for (let i = 1; i <= totalPages; i++) sampleIndices.push(i);
      } else {
        const step = (totalPages - 1) / (MAX_SAMPLE_PAGES - 1);
        const seen = new Set<number>();
        for (let k = 0; k < MAX_SAMPLE_PAGES; k++) {
          const idx = Math.max(1, Math.min(totalPages, Math.round(1 + k * step)));
          if (!seen.has(idx)) {
            seen.add(idx);
            sampleIndices.push(idx);
          }
        }
      }

      let sampledTextPages = 0;
      let sampledScannedPages = 0;
      let totalChars = 0;

      for (const pageNum of sampleIndices) {
        const page = await pdf.getPage(pageNum);
        try {
          const content = await page.getTextContent();
          let charCount = 0;
          for (const item of content.items) {
            if (item && typeof (item as {str?: unknown}).str === 'string') {
              charCount += (item as {str: string}).str.replace(/\s+/g, '').length;
            }
          }
          totalChars += charCount;
          if (charCount >= MIN_TEXT_CHARS) sampledTextPages++;
          else sampledScannedPages++;
        } finally {
          page.cleanup?.();
        }
      }

      const sampledCount = Math.max(1, sampleIndices.length);
      const avgCharsPerPage = Math.round(totalChars / sampledCount);
      const textPages =
        sampledCount === totalPages
          ? sampledTextPages
          : Math.round((sampledTextPages / sampledCount) * totalPages);
      const scannedPages = Math.max(0, totalPages - textPages);

      const kind: 'text' | 'scanned' | 'hybrid' =
        sampledScannedPages === 0
          ? 'text'
          : sampledTextPages === 0
            ? 'scanned'
            : 'hybrid';

      const recommendOcr =
        kind === 'scanned' || (kind === 'hybrid' && scannedPages >= textPages);

      return {
        kind,
        totalPages,
        textPages,
        scannedPages,
        avgCharsPerPage,
        recommendOcr,
      };
    } finally {
      await task.destroy().catch(() => {});
    }
  } catch {
    // Node-safe / worker-less fallback using pdf-lib page count
    let totalPages = 0;
    try {
      const doc = await PDFDocument.load(bytes, {ignoreEncryption: true});
      totalPages = doc.getPageCount();
    } catch {
      totalPages = 0;
    }
    return {
      kind: totalPages > 0 ? 'hybrid' : 'scanned',
      totalPages,
      textPages: 0,
      scannedPages: totalPages,
      avgCharsPerPage: 0,
      recommendOcr: false,
    };
  }
}

export interface PdfFormFieldEntry {
  name: string;
  kind: 'text' | 'checkbox' | 'dropdown' | 'radio';
  value: string | boolean;
  options?: string[];
}

export async function auditPdfSpace(file: File): Promise<PdfSpaceAuditResult> {
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, {ignoreEncryption: true});
  const pageCount = doc.getPageCount();
  const totalBytes = bytes.byteLength;
  const avgBytesPerPage = Math.round(totalBytes / Math.max(1, pageCount));
  let formFieldCount = 0;
  try {
    formFieldCount = doc.getForm().getFields().length;
  } catch {
    formFieldCount = 0;
  }
  const hasOutlines = Boolean(doc.catalog.lookup(doc.context.obj('Outlines')));
  // Heuristic savings estimate based on bytes/page density (scanned/heavy PDFs save more)
  const estimatedSavingsPct =
    avgBytesPerPage > 450_000 ? 55 : avgBytesPerPage > 180_000 ? 35 : avgBytesPerPage > 70_000 ? 18 : 8;

  return {
    pageCount,
    totalBytes,
    avgBytesPerPage,
    formFieldCount,
    hasOutlines,
    estimatedSavingsPct,
  };
}

export async function readPdfFormFields(file: File): Promise<PdfFormFieldEntry[]> {
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, {ignoreEncryption: true});
  const out: PdfFormFieldEntry[] = [];
  try {
    const fields = doc.getForm().getFields();
    for (const f of fields) {
      if (f instanceof PDFTextField) {
        out.push({name: f.getName(), kind: 'text', value: f.getText() || ''});
      } else if (f instanceof PDFCheckBox) {
        out.push({name: f.getName(), kind: 'checkbox', value: f.isChecked()});
      } else if (f instanceof PDFDropdown) {
        out.push({
          name: f.getName(),
          kind: 'dropdown',
          value: f.getSelected()[0] || '',
          options: f.getOptions(),
        });
      } else if (f instanceof PDFRadioGroup) {
        out.push({
          name: f.getName(),
          kind: 'radio',
          value: f.getSelected() || '',
          options: f.getOptions(),
        });
      }
    }
  } catch {
    // PDF has no AcroForm dictionary
  }
  return out;
}

export interface PdfNewFormFieldSpec {
  kind: 'text' | 'checkbox' | 'dropdown';
  name?: string;
  /** Either normalized 0..1 top-left coordinates (`normalized: true`) or PDF points (`x, y` bottom-left) */
  x: number;
  y: number;
  width?: number;
  height?: number;
  normalized?: boolean;
  defaultValue?: string | boolean;
  options?: string[];
}

/**
 * P7: Creates interactive AcroForm fields (TextField, CheckBox, Dropdown) on a given 0-based page
 * with automatic collision-safe naming (`morph.field.N` / `_2`).
 */
export async function addFormFields(
  pdfBytes: Uint8Array | ArrayBuffer,
  pageIndex: number,
  fields: PdfNewFormFieldSpec[]
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes, {ignoreEncryption: true});
  if (doc.getPageCount() === 0 || !fields || fields.length === 0) {
    return new Uint8Array(await doc.save({useObjectStreams: true}));
  }
  const idx = Math.max(0, Math.min(doc.getPageCount() - 1, pageIndex));
  const page = doc.getPage(idx);
  const {width: pw, height: ph} = page.getSize();
  const form = doc.getForm();

  const usedNames = new Set<string>();
  try {
    for (const existing of form.getFields()) {
      usedNames.add(existing.getName());
    }
  } catch {
    // No existing form fields
  }

  let autoCounter = usedNames.size + 1;
  const resolveUniqueName = (rawName?: string, kindPrefix = 'field'): string => {
    const base = (rawName || '').trim() || `morph.${kindPrefix}.${autoCounter++}`;
    if (!usedNames.has(base)) {
      usedNames.add(base);
      return base;
    }
    let suffix = 2;
    while (usedNames.has(`${base}_${suffix}`)) {
      suffix++;
    }
    const unique = `${base}_${suffix}`;
    usedNames.add(unique);
    return unique;
  };

  // O-14: Embed bundled Unicode TTF when any defaultValue or dropdown option contains non-ASCII characters
  const needsUnicode = fields.some((spec) => {
    if (typeof spec.defaultValue === 'string' && /[^\x20-\x7E]/.test(spec.defaultValue)) return true;
    if (Array.isArray(spec.options) && spec.options.some((o) => /[^\x20-\x7E]/.test(o))) return true;
    return false;
  });
  let unicodeFont: Awaited<ReturnType<typeof doc.embedFont>> | null = null;
  if (needsUnicode) {
    try {
      const ttfBytes = await loadBundledUnicodeTtf();
      if (ttfBytes && ttfBytes.length > 0) {
        const {default: fontkit} = await import('@pdf-lib/fontkit');
        doc.registerFontkit(fontkit);
        unicodeFont = await doc.embedFont(ttfBytes, {subset: true});
      }
    } catch {
      unicodeFont = null;
    }
  }
  const encodeFieldStr = (val: string) =>
    !unicodeFont && /[^\x20-\x7E]/.test(val) ? toAsciiSafePdfText(val) : val;

  for (const spec of fields) {
    const defaultW = spec.kind === 'checkbox' ? 18 : spec.kind === 'dropdown' ? 140 : 200;
    const defaultH = spec.kind === 'checkbox' ? 18 : 22;
    let w = spec.width ?? defaultW;
    let h = spec.height ?? defaultH;
    let pdfX = spec.x;
    let pdfY = spec.y;

    if (spec.normalized) {
      w = spec.width !== undefined && spec.width <= 1 ? Math.max(18, spec.width * pw) : defaultW;
      h = spec.height !== undefined && spec.height <= 1 ? Math.max(16, spec.height * ph) : defaultH;
      pdfX = Math.max(8, Math.min(pw - w - 8, spec.x * pw));
      pdfY = Math.max(8, Math.min(ph - h - 8, ph - spec.y * ph - h));
    }

    const name = resolveUniqueName(spec.name, spec.kind);
    if (spec.kind === 'text') {
      const tf = form.createTextField(name);
      if (typeof spec.defaultValue === 'string' && spec.defaultValue.length > 0) {
        tf.setText(encodeFieldStr(spec.defaultValue));
      }
      tf.addToPage(page, {x: pdfX, y: pdfY, width: w, height: h, ...(unicodeFont ? {font: unicodeFont} : {})});
    } else if (spec.kind === 'checkbox') {
      const cb = form.createCheckBox(name);
      if (spec.defaultValue === true) cb.check();
      cb.addToPage(page, {x: pdfX, y: pdfY, width: w, height: h});
    } else if (spec.kind === 'dropdown') {
      const dd = form.createDropdown(name);
      const opts = (spec.options && spec.options.length > 0 ? spec.options : ['Option A', 'Option B']).map(
        (o) => encodeFieldStr(o)
      );
      dd.addOptions(opts);
      const safeDefault =
        typeof spec.defaultValue === 'string' ? encodeFieldStr(spec.defaultValue) : undefined;
      if (safeDefault !== undefined && opts.includes(safeDefault)) {
        dd.select(safeDefault);
      } else if (opts.length > 0) {
        dd.select(opts[0]);
      }
      dd.addToPage(page, {x: pdfX, y: pdfY, width: w, height: h, ...(unicodeFont ? {font: unicodeFont} : {})});
    }
  }

  if (unicodeFont) {
    try {
      form.updateFieldAppearances(unicodeFont);
    } catch {
      // Continue saving even if a pre-existing custom widget lacks standard appearance
    }
  }

  return new Uint8Array(await doc.save({useObjectStreams: true}));
}

export async function fillAndFlattenPdfForm(
  file: File,
  values: Record<string, string | boolean>,
  flatten = true
): Promise<Blob> {
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, {ignoreEncryption: true});
  const form = doc.getForm();

  const hasNonAsciiText = Object.values(values).some(
    (v) => typeof v === 'string' && /[^\x20-\x7E]/.test(v)
  );
  let unicodeFont: Awaited<ReturnType<typeof doc.embedFont>> | null = null;
  if (hasNonAsciiText) {
    try {
      const ttfBytes = await loadBundledUnicodeTtf();
      if (ttfBytes && ttfBytes.length > 0) {
        const {default: fontkit} = await import('@pdf-lib/fontkit');
        doc.registerFontkit(fontkit);
        unicodeFont = await doc.embedFont(ttfBytes, {subset: true});
      }
    } catch {
      unicodeFont = null;
    }
  }

  for (const field of form.getFields()) {
    const name = field.getName();
    if (!(name in values)) continue;
    const val = values[name];
    if (field instanceof PDFTextField && typeof val === 'string') {
      const safeVal = !unicodeFont && /[^\x20-\x7E]/.test(val) ? toAsciiSafePdfText(val) : val;
      field.setText(safeVal);
    } else if (field instanceof PDFCheckBox && typeof val === 'boolean') {
      if (val) field.check();
      else field.uncheck();
    } else if (field instanceof PDFDropdown && typeof val === 'string' && val) {
      field.select(val);
    } else if (field instanceof PDFRadioGroup && typeof val === 'string' && val) {
      field.select(val);
    }
  }
  if (unicodeFont) {
    try {
      form.updateFieldAppearances(unicodeFont);
    } catch {
      // Continue to flatten/save even if a custom widget lacks standard appearance
    }
  }
  if (flatten) {
    try {
      form.flatten();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(`Form alanları düzleştirilemedi (flatten): ${msg}`);
    }
  }
  const saved = await doc.save();
  return new Blob([new Uint8Array(saved)], {type: 'application/pdf'});
}

export function toAsciiSafePdfText(str: string): string {
  return str
    .replace(/ğ/g, 'g')
    .replace(/Ğ/g, 'G')
    .replace(/ü/g, 'u')
    .replace(/Ü/g, 'U')
    .replace(/ş/g, 's')
    .replace(/Ş/g, 'S')
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'I')
    .replace(/ö/g, 'o')
    .replace(/Ö/g, 'O')
    .replace(/ç/g, 'c')
    .replace(/Ç/g, 'C')
    .replace(/[^\x20-\x7E]/g, ' ');
}

export async function exportMarkdownToPdfBlob(rawText: string, docTitle: string): Promise<Blob> {
  let doc = await PDFDocument.create();
  doc.setTitle(docTitle || 'Morph Document');

  const pageW = 595.28;
  const pageH = 841.89;

  // Primary path: real selectable & searchable vector Unicode text using bundled OFL TTF + @pdf-lib/fontkit
  const ttfBytes = await loadBundledUnicodeTtf();
  if (ttfBytes) {
    try {
      const {default: fontkit} = await import('@pdf-lib/fontkit');
      doc.registerFontkit(fontkit);
      const unicodeFont = await doc.embedFont(ttfBytes, {subset: false});
      const margin = 48;
      const maxWidth = pageW - margin * 2;
      let page = doc.addPage([pageW, pageH]);
      let y = pageH - margin;

      const ensureSpace = (needed: number) => {
        if (y - needed < margin) {
          page = doc.addPage([pageW, pageH]);
          y = pageH - margin;
        }
      };

      const lines = rawText.replace(/\r\n/g, '\n').split('\n');
      for (const rawLine of lines) {
        const trimmed = rawLine.trim();
        if (!trimmed) {
          y -= 10;
          continue;
        }
        const isH1 = trimmed.startsWith('# ');
        const isH2 = trimmed.startsWith('## ');
        const isH3 = trimmed.startsWith('### ');
        const isBullet = trimmed.startsWith('- ') || trimmed.startsWith('* ');

        const clean = trimmed
          .replace(/^#{1,3}\s+/, '')
          .replace(/\*\*(.*?)\*\*/g, '$1')
          .replace(/`(.*?)`/g, '$1');

        const size = isH1 ? 18 : isH2 ? 14 : isH3 ? 12 : 10.5;
        const lineHeight = size * 1.45;
        const color = isH1 || isH2 ? rgb(0.06, 0.08, 0.12) : rgb(0.14, 0.16, 0.2);

        const words = (isBullet ? `• ${clean.slice(2)}` : clean).split(/\s+/);
        let current = '';
        for (const word of words) {
          const candidate = current ? `${current} ${word}` : word;
          if (unicodeFont.widthOfTextAtSize(candidate, size) > maxWidth && current) {
            ensureSpace(lineHeight);
            page.drawText(current, {
              x: margin,
              y,
              size,
              font: unicodeFont,
              color,
            });
            y -= lineHeight;
            current = word;
          } else {
            current = candidate;
          }
        }
        if (current) {
          ensureSpace(lineHeight);
          page.drawText(current, {
            x: margin,
            y,
            size,
            font: unicodeFont,
            color,
          });
          y -= lineHeight + (isH1 ? 6 : isH2 ? 4 : 1);
        }
      }

      const saved = await doc.save();
      return new Blob([new Uint8Array(saved)], {type: 'application/pdf'});
    } catch {
      // Discard any partially rendered vector pages and start with a fresh PDFDocument for fallback
      doc = await PDFDocument.create();
      doc.setTitle(docTitle || 'Morph Document');
    }
  }

  // Fallback path: page-by-page high-DPI Canvas rasterization (releases each canvas immediately after embed)
  if (typeof document !== 'undefined') {
    const scale = 2;
    const cw = Math.round(pageW * scale);
    const ch = Math.round(pageH * scale);
    const margin = Math.round(48 * scale);
    const maxW = cw - margin * 2;
    const fontFamily = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif';

    // Always assigned by beginPage() before first use; non-null types keep TS from narrowing to `never`.
    let canvas!: HTMLCanvasElement;
    let ctx!: CanvasRenderingContext2D;
    let y = margin;

    const beginPage = () => {
      canvas = document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      const c = canvas.getContext('2d');
      if (!c) throw new Error('PDF sayfa tuvali oluşturulamadı.');
      ctx = c;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, cw, ch);
      ctx.textBaseline = 'top';
      y = margin;
    };

    const embedCurrentPage = async () => {
      const pngBytes = await fetch(canvas.toDataURL('image/png')).then((r) => r.arrayBuffer());
      const img = await doc.embedPng(pngBytes);
      const p = doc.addPage([pageW, pageH]);
      p.drawImage(img, {x: 0, y: 0, width: pageW, height: pageH});
      // Release the bitmap immediately once it has been embedded.
      canvas.width = 0;
      canvas.height = 0;
    };

    const ensureSpace = async (needed: number) => {
      if (y + needed > ch - margin) {
        await embedCurrentPage();
        beginPage();
      }
    };

    beginPage();

    const lines = rawText.replace(/\r\n/g, '\n').split('\n');
    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) {
        y += Math.round(10 * scale);
        continue;
      }
      const isH1 = trimmed.startsWith('# ');
      const isH2 = trimmed.startsWith('## ');
      const isH3 = trimmed.startsWith('### ');
      const isBullet = trimmed.startsWith('- ') || trimmed.startsWith('* ');

      const clean = trimmed
        .replace(/^#{1,3}\s+/, '')
        .replace(/\*\*(.*?)\*\*/g, '$1')
        .replace(/`(.*?)`/g, '$1');

      const isHeading = isH1 || isH2 || isH3;
      const sizePt = isH1 ? 18 : isH2 ? 14 : isH3 ? 12 : 10.5;
      const sizePx = Math.round(sizePt * scale);
      const lineHeight = Math.round(sizePx * 1.45);
      const fontSpec = `${isHeading ? '700' : '400'} ${sizePx}px ${fontFamily}`;
      const fillColor = isH1 || isH2 ? '#0F141F' : '#242933';

      ctx.font = fontSpec;
      ctx.fillStyle = fillColor;

      const words = (isBullet ? `• ${clean.slice(2)}` : clean).split(/\s+/);
      let current = '';
      for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if (ctx.measureText(candidate).width > maxW && current) {
          await ensureSpace(lineHeight);
          ctx.font = fontSpec;
          ctx.fillStyle = fillColor;
          ctx.fillText(current, margin, y);
          y += lineHeight;
          current = word;
        } else {
          current = candidate;
        }
      }
      if (current) {
        await ensureSpace(lineHeight);
        ctx.font = fontSpec;
        ctx.fillStyle = fillColor;
        ctx.fillText(current, margin, y);
        y += lineHeight + Math.round((isH1 ? 6 : isH2 ? 4 : 1) * scale);
      }
    }

    await embedCurrentPage();

    const saved = await doc.save();
    return new Blob([new Uint8Array(saved)], {type: 'application/pdf'});
  }

  // Non-DOM fallback
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const margin = 48;
  const maxWidth = pageW - margin * 2;
  let page = doc.addPage([pageW, pageH]);
  let y = pageH - margin;
  const ensureSpace = (needed: number) => {
    if (y - needed < margin) {
      page = doc.addPage([pageW, pageH]);
      y = pageH - margin;
    }
  };
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      y -= 10;
      continue;
    }
    const isH1 = trimmed.startsWith('# ');
    const isH2 = trimmed.startsWith('## ');
    const isH3 = trimmed.startsWith('### ');
    const isBullet = trimmed.startsWith('- ') || trimmed.startsWith('* ');
    const clean = toAsciiSafePdfText(
      trimmed
        .replace(/^#{1,3}\s+/, '')
        .replace(/\*\*(.*?)\*\*/g, '$1')
        .replace(/`(.*?)`/g, '$1')
    );
    const font = isH1 || isH2 || isH3 ? fontBold : fontRegular;
    const size = isH1 ? 18 : isH2 ? 14 : isH3 ? 12 : 10.5;
    const lineHeight = size * 1.42;
    const words = (isBullet ? `• ${clean.slice(2)}` : clean).split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) > maxWidth && current) {
        ensureSpace(lineHeight);
        page.drawText(current, {x: margin, y, size, font, color: rgb(0.1, 0.12, 0.16)});
        y -= lineHeight;
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) {
      ensureSpace(lineHeight);
      page.drawText(current, {
        x: margin,
        y,
        size,
        font,
        color: isH1 || isH2 ? rgb(0.06, 0.08, 0.12) : rgb(0.14, 0.16, 0.2),
      });
      y -= lineHeight + (isH1 ? 6 : isH2 ? 4 : 1);
    }
  }

  const saved = await doc.save();
  return new Blob([new Uint8Array(saved)], {type: 'application/pdf'});
}

export interface PdfEncryptOptions {
  userPassword: string;
  ownerPassword?: string;
  allowPrinting?: boolean;
  allowCopying?: boolean;
  allowModifying?: boolean;
}

export async function encryptPdfWithPassword(
  file: Blob,
  opts: PdfEncryptOptions
): Promise<Blob> {
  const userPassword = opts.userPassword;
  if (!userPassword || userPassword.length === 0) {
    throw new Error('Şifreleme için en az 1 karakter parola girilmelidir.');
  }
  const {PDFDocument: CantooPDFDocument} = await import('@cantoo/pdf-lib');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const doc = await CantooPDFDocument.load(bytes, {ignoreEncryption: true});
  if (doc.isEncrypted) {
    throw new Error('Bu PDF zaten şifreli. Yeniden şifrelemeden önce kilidini açın.');
  }
  doc.encrypt({
    userPassword,
    ownerPassword: opts.ownerPassword?.trim() || userPassword,
    algorithm: 'AES-256',
    permissions: {
      printing: opts.allowPrinting === false ? false : 'highResolution',
      copying: opts.allowCopying !== false,
      modifying: opts.allowModifying === true,
      annotating: opts.allowModifying === true,
      fillingForms: opts.allowModifying === true,
      contentAccessibility: opts.allowCopying !== false,
      documentAssembly: opts.allowModifying === true,
    },
  });
  const saved = await doc.save();
  return new Blob([new Uint8Array(saved)], {type: 'application/pdf'});
}

export async function unlockPdfWithPassword(file: Blob, password: string): Promise<Blob> {
  const {PDFDocument: CantooPDFDocument, PDFName: CantooPDFName} = await import('@cantoo/pdf-lib');
  const bytes = new Uint8Array(await file.arrayBuffer());
  let src: Awaited<ReturnType<typeof CantooPDFDocument.load>>;
  try {
    src = await CantooPDFDocument.load(bytes, {password, updateMetadata: false});
  } catch {
    throw new Error('PDF kilidi açılamadı. Parola hatalı olabilir.');
  }
  // O-15: Strip encryption objects in-place on the decrypted document so /Outlines, /AcroForm,
  // /Names (/EmbeddedFiles), and document metadata are fully preserved without lossy copyPages.
  const refsToDelete: unknown[] = [];
  for (const [ref, obj] of src.context.enumerateIndirectObjects()) {
    if (obj && obj.constructor && obj.constructor.name === 'PDFInvalidObject') {
      refsToDelete.push(ref);
      continue;
    }
    const maybeDict =
      obj && typeof obj === 'object' && 'dict' in obj
        ? (obj as {dict?: {get?: (k: unknown) => unknown}}).dict
        : obj && typeof obj === 'object' && 'get' in obj
          ? (obj as {get?: (k: unknown) => unknown})
          : null;
    if (!maybeDict || typeof maybeDict.get !== 'function') continue;
    const typeStr = maybeDict.get(CantooPDFName.of('Type'))?.toString();
    const filterStr = maybeDict.get(CantooPDFName.of('Filter'))?.toString();
    if (typeStr === '/XRef' || typeStr === '/ObjStm') {
      refsToDelete.push(ref);
    } else if (
      filterStr === '/Standard' &&
      maybeDict.get(CantooPDFName.of('O')) &&
      maybeDict.get(CantooPDFName.of('U'))
    ) {
      refsToDelete.push(ref);
    }
  }
  if (src.context.trailerInfo.Encrypt) {
    refsToDelete.push(src.context.trailerInfo.Encrypt);
    delete src.context.trailerInfo.Encrypt;
  }
  for (const r of refsToDelete) {
    try {
      src.context.delete(r as Parameters<typeof src.context.delete>[0]);
    } catch {
      // Ignore already-removed indirect objects
    }
  }
  const saved = await src.save({useObjectStreams: true});
  return new Blob([new Uint8Array(saved)], {type: 'application/pdf'});
}
