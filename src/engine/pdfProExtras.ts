import {
  PDFCheckBox,
  PDFDocument,
  PDFDropdown,
  PDFRadioGroup,
  PDFTextField,
  StandardFonts,
  rgb,
} from 'pdf-lib';

export interface PdfSpaceAuditResult {
  pageCount: number;
  totalBytes: number;
  avgBytesPerPage: number;
  formFieldCount: number;
  hasOutlines: boolean;
  estimatedSavingsPct: number;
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

export async function fillAndFlattenPdfForm(
  file: File,
  values: Record<string, string | boolean>,
  flatten = true
): Promise<Blob> {
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, {ignoreEncryption: true});
  const form = doc.getForm();
  for (const field of form.getFields()) {
    const name = field.getName();
    if (!(name in values)) continue;
    const val = values[name];
    if (field instanceof PDFTextField && typeof val === 'string') {
      field.setText(val);
    } else if (field instanceof PDFCheckBox && typeof val === 'boolean') {
      if (val) field.check();
      else field.uncheck();
    } else if (field instanceof PDFDropdown && typeof val === 'string' && val) {
      field.select(val);
    } else if (field instanceof PDFRadioGroup && typeof val === 'string' && val) {
      field.select(val);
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
  return new Blob([saved.buffer as ArrayBuffer], {type: 'application/pdf'});
}

function toAsciiSafePdfText(str: string): string {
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
  const doc = await PDFDocument.create();
  doc.setTitle(docTitle || 'Morph Document');

  const pageW = 595.28;
  const pageH = 841.89;

  // Render via high-DPI Canvas in browser/WebView so Turkish & Unicode characters (ğ, ş, ı, İ, ö, ü, ç) are preserved faithfully
  if (typeof document !== 'undefined') {
    const scale = 2;
    const cw = Math.round(pageW * scale);
    const ch = Math.round(pageH * scale);
    const margin = Math.round(48 * scale);
    const maxW = cw - margin * 2;
    const fontFamily = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif';

    const canvases: HTMLCanvasElement[] = [];
    const newPageCanvas = (): {canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D} => {
      const canvas = document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('PDF sayfa tuvali oluşturulamadı.');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, cw, ch);
      ctx.textBaseline = 'top';
      canvases.push(canvas);
      return {canvas, ctx};
    };

    let {ctx} = newPageCanvas();
    let y = margin;

    const ensureSpace = (needed: number) => {
      if (y + needed > ch - margin) {
        ({ctx} = newPageCanvas());
        y = margin;
      }
    };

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

      ctx.font = `${isHeading ? '700' : '400'} ${sizePx}px ${fontFamily}`;
      ctx.fillStyle = isH1 || isH2 ? '#0F141F' : '#242933';

      const words = (isBullet ? `• ${clean.slice(2)}` : clean).split(/\s+/);
      let current = '';
      for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if (ctx.measureText(candidate).width > maxW && current) {
          ensureSpace(lineHeight);
          ctx.font = `${isHeading ? '700' : '400'} ${sizePx}px ${fontFamily}`;
          ctx.fillStyle = isH1 || isH2 ? '#0F141F' : '#242933';
          ctx.fillText(current, margin, y);
          y += lineHeight;
          current = word;
        } else {
          current = candidate;
        }
      }
      if (current) {
        ensureSpace(lineHeight);
        ctx.font = `${isHeading ? '700' : '400'} ${sizePx}px ${fontFamily}`;
        ctx.fillStyle = isH1 || isH2 ? '#0F141F' : '#242933';
        ctx.fillText(current, margin, y);
        y += lineHeight + Math.round((isH1 ? 6 : isH2 ? 4 : 1) * scale);
      }
    }

    for (const c of canvases) {
      const pngDataUrl = c.toDataURL('image/png');
      const pngBytes = await fetch(pngDataUrl).then((r) => r.arrayBuffer());
      const img = await doc.embedPng(pngBytes);
      const p = doc.addPage([pageW, pageH]);
      p.drawImage(img, {x: 0, y: 0, width: pageW, height: pageH});
    }

    const saved = await doc.save();
    return new Blob([saved.buffer as ArrayBuffer], {type: 'application/pdf'});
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
  return new Blob([saved.buffer as ArrayBuffer], {type: 'application/pdf'});
}
