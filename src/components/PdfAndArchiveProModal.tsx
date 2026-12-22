import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import JSZip from 'jszip';
import {PDFArray, PDFDict, PDFDocument, PDFName, StandardFonts, degrees, rgb} from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import {
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  FilePlus2,
  FileText,
  Folder,
  FolderArchive,
  FolderOpen,
  FolderTree,
  GripVertical,
  ImagePlus,
  Info,
  List,
  Loader2,
  Lock,
  Move,
  PenTool,
  Pencil,
  Play,
  Plus,
  RotateCw,
  Scissors,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Stamp,
  Trash2,
  Type,
  Undo2,
  Unlock,
  Upload,
  Workflow,
  X,
  ZoomIn,
} from 'lucide-react';
import {Lang} from '../data/i18n';
import {PickedFile, detectFileKind, formatBytes} from '../data/models';
import {ensurePdfWorker} from '../engine/pdfOps';
import {PdfCanvasViewer, PdfReaderModal} from './PdfCanvasViewer';
import {useModalFocusTrap} from '../utils/focusTrap';
import {
  MorphPipeline,
  PipelineStep,
  PipelineStepType,
  executePipeline,
  loadPipelines,
  savePipelines,
} from '../engine/workspaceProStore';
import type {PdfClassificationResult, PdfFormFieldEntry, PdfSpaceAuditResult} from '../engine/pdfProExtras';

const loadPdfProExtras = () => import('../engine/pdfProExtras');
const loadFontkit = () => import('@pdf-lib/fontkit').then((m) => m.default);
const LazyPdfDirectEditModal = React.lazy(() =>
  import('./PdfDirectEditModal').then((m) => ({default: m.PdfDirectEditModal}))
);
const LazyPdfAdvancedToolsPanel = React.lazy(() =>
  import('./PdfAdvancedToolsPanel').then((m) => ({default: m.PdfAdvancedToolsPanel}))
);

export type PdfArchiveTab = 'pdf_organize' | 'pdf_sign' | 'pdf_security' | 'archive' | 'pipeline';

interface PdfAndArchiveProModalProps {
  open: boolean;
  lang: Lang;
  initialTab?: PdfArchiveTab;
  initialZipFile?: File | null;
  initialPdfFile?: File | null;
  studioFiles: PickedFile[];
  onClose: () => void;
  onExportBlobs: (items: Array<{blob: Blob; name: string}>, toolLabel: string) => void;
  onShowToast?: (msg: string) => void;
}

interface PdfRedactBox {
  id: string;
  pageNum: number; // 1-based page number
  x: number; // normalized 0..1 top-left origin
  y: number;
  w: number;
  h: number;
  kind?: 'redact' | 'highlight';
}

// [Roadmap 2 #19] Free text / date stamp overlay model (works on any PDF)
interface PdfTextStamp {
  id: string;
  text: string;
  pageNum: number; // 1-based page number, or 0 for all pages
  x: number; // normalized 0..1 left
  y: number; // normalized 0..1 top
  fontSize: number; // pt
  color: string;
  bordered: boolean;
}

// [Roadmap 2 #19] Signature canvas stroke history item for Undo support
interface SigStroke {
  color: string;
  width: number;
  points: Array<{x: number; y: number}>;
}

// [Roadmap 3C] PDF Sanitization report
interface PdfSanitizeReport {
  jsActionsRemoved: number;
  embeddedFilesRemoved: number;
  metadataCleared: string[];
}

function hexToPdfRgb(hex: string) {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return rgb(r, g, b);
    }
  }
  return rgb(0.1, 0.1, 0.15);
}

// [Roadmap 2 #19] Organizer page card supporting blank pages, external merged PDFs, and multi-select
interface PdfPageCard {
  uid: string;
  sourceId: 'primary' | 'blank' | string;
  sourceLabel?: string;
  origIndex: number; // 0-based in source PDF (-1 for blank)
  thumbUrl: string;
  rotation: number; // 0, 90, 180, 270
  deleted: boolean;
  selected: boolean;
}

// [Roadmap 2 #19] ZIP entry row with encryption flag
interface ZipEntryRow {
  path: string;
  dir: boolean;
  size: number;
  selected: boolean;
  encrypted?: boolean;
}

// [Roadmap 2 #19] Extended automation pipeline step types
type ExtendedStepType =
  | PipelineStepType
  | 'pdf_optimize'
  | 'pdf_watermark'
  | 'pdf_sanitize'
  | 'strip_exif'
  | 'batch_rename';

interface ExtendedPipelineStep {
  id: string;
  type: ExtendedStepType;
  param?: string;
}

interface ExtendedMorphPipeline {
  id: string;
  name: string;
  description: string;
  steps: ExtendedPipelineStep[];
  createdAt: number;
}

const BUILTIN_PIPELINE_STEP_TYPES = new Set<string>([
  'resize',
  'convert_webp',
  'convert_jpeg',
  'convert_png',
  'compress_target_kb',
  'watermark_text',
  'remove_bg',
  'grayscale',
  'zip_bundle',
]);

const STEP_LABELS: Record<
  ExtendedStepType,
  {tr: string; en: string; defaultParam?: string; hintTr?: string; hintEn?: string}
> = {
  resize: {tr: 'Genişlik Boyutlandır (px)', en: 'Resize Max Width (px)', defaultParam: '1080', hintTr: 'örn. 1080', hintEn: 'e.g. 1080'},
  convert_webp: {tr: 'WebP’ye Dönüştür (Kalite)', en: 'Convert to WebP (Q)', defaultParam: '82', hintTr: '1-100', hintEn: '1-100'},
  convert_jpeg: {tr: 'JPG’ye Dönüştür (Kalite)', en: 'Convert to JPG (Q)', defaultParam: '85', hintTr: '1-100', hintEn: '1-100'},
  convert_png: {tr: 'PNG’ye Dönüştür', en: 'Convert to PNG'},
  compress_target_kb: {tr: 'Hedef KB Altına Sıkıştır', en: 'Compress Under Target KB', defaultParam: '500', hintTr: 'KB', hintEn: 'KB'},
  watermark_text: {tr: 'Görsel Filigranı Ekle', en: 'Add Image Watermark', defaultParam: 'Morph Studio', hintTr: 'Metin', hintEn: 'Text'},
  remove_bg: {tr: 'Arka Planı Sil (Tolerans)', en: 'Remove Background', defaultParam: '36', hintTr: '10-85', hintEn: '10-85'},
  grayscale: {tr: 'Siyah-Beyaz Filtre', en: 'Grayscale Filter'},
  // [Roadmap 2 #19] New automation recipe steps
  strip_exif: {tr: 'EXIF / Üstveri Temizle (Görsel)', en: 'Strip EXIF Metadata (Image)'},
  pdf_optimize: {tr: 'PDF Optimize Et (Kalite)', en: 'PDF Optimize (Quality)', defaultParam: '78', hintTr: '40-95', hintEn: '40-95'},
  pdf_watermark: {tr: 'PDF Metin Filigranı', en: 'PDF Text Watermark', defaultParam: 'GİZLİ', hintTr: 'Metin', hintEn: 'Text'},
  pdf_sanitize: {tr: 'PDF Temizle (JS/Ek/Üstveri)', en: 'PDF Sanitize (JS/Files/Meta)'},
  batch_rename: {tr: 'Toplu Yeniden Adlandır', en: 'Batch Rename', defaultParam: 'morph_{n}', hintTr: '{n} / {name}', hintEn: '{n} / {name}'},
  zip_bundle: {tr: 'Hepsini ZIP Paketi Yap', en: 'Bundle All into ZIP', defaultParam: 'morph-pack.zip', hintTr: 'Dosya adı', hintEn: 'Filename'},
};

// [Roadmap 2 #19] Signature color swatches, brush sizes & typed font presets
const SIG_COLORS = [
  {hex: '#0f172a', tr: 'Siyah', en: 'Black'},
  {hex: '#1d4ed8', tr: 'Lacivert', en: 'Navy'},
  {hex: '#b91c1c', tr: 'Kırmızı', en: 'Crimson'},
  {hex: '#047857', tr: 'Orman Yeşili', en: 'Forest'},
] as const;

const SIG_THICKNESSES = [
  {px: 2, tr: 'İnce', en: 'Thin'},
  {px: 3.5, tr: 'Orta', en: 'Medium'},
  {px: 6, tr: 'Kalın', en: 'Thick'},
] as const;

const SIG_FONT_STYLES = [
  {id: 'cursive', tr: 'El Yazısı', en: 'Cursive', css: 'italic 58px "Brush Script MT", "Segoe Script", "Apple Chancery", cursive'},
  {id: 'script', tr: 'Kaligrafi', en: 'Script', css: 'italic 50px "Lucida Handwriting", "Snell Roundhand", "Segoe Script", cursive'},
  {id: 'serif', tr: 'Serif', en: 'Serif', css: 'italic 50px Georgia, "Times New Roman", serif'},
  {id: 'classic', tr: 'Klasik', en: 'Classic', css: '700 italic 46px "Palatino Linotype", "Book Antiqua", Georgia, serif'},
] as const;

// [Roadmap 3C] 1-tap auto-redaction regex presets
const REDACT_PRESETS = [
  {
    id: 'email',
    tr: 'E-posta',
    en: 'Email',
    pattern: '[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}',
  },
  {
    id: 'phone',
    tr: 'Telefon',
    en: 'Phone',
    pattern: '(?:\\+?90|0)?\\s*(?:\\(?\\d{3}\\)?[\\s.-]*)\\d{3}[\\s.-]*\\d{2}[\\s.-]*\\d{2}',
  },
  {
    id: 'iban',
    tr: 'IBAN',
    en: 'IBAN',
    pattern: 'TR\\d{2}(?:\\s?\\d{4}){5}\\s?\\d{2}|[A-Z]{2}\\d{2}[A-Z0-9]{11,30}',
  },
  {
    id: 'tckn',
    tr: 'TCKN',
    en: 'National ID',
    pattern: '\\b[1-9]\\d{10}\\b',
  },
] as const;

// [Roadmap 2 #19] Render typed signature text onto transparent PNG canvas
function renderTypedSignatureToPng(text: string, fontCss: string, color: string): string | null {
  const clean = text.trim();
  if (!clean || typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 540;
  canvas.height = 150;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Scale down font if signature text is long
  ctx.font = fontCss;
  const measured = ctx.measureText(clean).width;
  if (measured > 500) {
    const scale = 500 / measured;
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.scale(scale, scale);
    ctx.fillText(clean, 0, 0);
    ctx.restore();
  } else {
    ctx.fillText(clean, canvas.width / 2, canvas.height / 2);
  }
  const url = canvas.toDataURL('image/png');
  canvas.width = 0;
  canvas.height = 0;
  return url;
}

// [Roadmap 2 #19] Render free text / approval stamp onto high-DPI transparent PNG (100% Turkish Unicode safe)
function renderTextStampToPng(
  text: string,
  fontSizePt: number,
  color: string,
  bordered: boolean
): {dataUrl: string; widthPt: number; heightPt: number} | null {
  const clean = text.trim();
  if (!clean || typeof document === 'undefined') return null;
  const scale = 3;
  const fontPx = Math.max(18, Math.round(fontSizePt * scale));
  const padX = bordered ? Math.round(fontPx * 0.55) : Math.round(fontPx * 0.2);
  const padY = bordered ? Math.round(fontPx * 0.35) : Math.round(fontPx * 0.16);
  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) return null;
  const fontSpec = `800 ${fontPx}px system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif`;
  mctx.font = fontSpec;
  const textW = Math.ceil(mctx.measureText(clean).width);
  const cw = Math.max(32, textW + padX * 2);
  const ch = Math.max(24, Math.ceil(fontPx * 1.25) + padY * 2);
  measureCanvas.width = cw;
  measureCanvas.height = ch;
  const ctx = measureCanvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, cw, ch);
  if (bordered) {
    const strokeW = Math.max(3, Math.round(fontPx * 0.1));
    ctx.strokeStyle = color;
    ctx.lineWidth = strokeW;
    const r = Math.round(fontPx * 0.22);
    const x0 = strokeW / 2;
    const y0 = strokeW / 2;
    const bw = cw - strokeW;
    const bh = ch - strokeW;
    ctx.beginPath();
    ctx.moveTo(x0 + r, y0);
    ctx.lineTo(x0 + bw - r, y0);
    ctx.quadraticCurveTo(x0 + bw, y0, x0 + bw, y0 + r);
    ctx.lineTo(x0 + bw, y0 + bh - r);
    ctx.quadraticCurveTo(x0 + bw, y0 + bh, x0 + bw - r, y0 + bh);
    ctx.lineTo(x0 + r, y0 + bh);
    ctx.quadraticCurveTo(x0, y0 + bh, x0, y0 + bh - r);
    ctx.lineTo(x0, y0 + r);
    ctx.quadraticCurveTo(x0, y0, x0 + r, y0);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.font = fontSpec;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(clean, cw / 2, ch / 2 + fontPx * 0.04);
  const dataUrl = measureCanvas.toDataURL('image/png');
  measureCanvas.width = 0;
  measureCanvas.height = 0;
  return {dataUrl, widthPt: cw / scale, heightPt: ch / scale};
}

// [Roadmap 3C] 2D affine point transform helper for PDF text bounding boxes
function applyAffinePoint(m: number[], x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

// [Roadmap 3C] Sanitize PDF: strip JavaScript actions, embedded files, and metadata via pdf-lib
async function sanitizePdfBytes(
  ab: ArrayBuffer
): Promise<{bytes: Uint8Array; report: PdfSanitizeReport}> {
  const doc = await PDFDocument.load(ab, {ignoreEncryption: true});
  let jsActionsRemoved = 0;
  let embeddedFilesRemoved = 0;
  const metadataCleared: string[] = [];

  // 1. Catalog-level JavaScript, OpenAction, Additional Actions, EmbeddedFiles, Associated Files, XMP Metadata
  for (const key of ['OpenAction', 'AA', 'JavaScript', 'JS']) {
    const name = PDFName.of(key);
    if (doc.catalog.has(name)) {
      doc.catalog.delete(name);
      jsActionsRemoved++;
    }
  }
  const namesDict = doc.catalog.lookupMaybe(PDFName.of('Names'), PDFDict);
  if (namesDict) {
    if (namesDict.has(PDFName.of('JavaScript'))) {
      namesDict.delete(PDFName.of('JavaScript'));
      jsActionsRemoved++;
    }
    if (namesDict.has(PDFName.of('EmbeddedFiles'))) {
      namesDict.delete(PDFName.of('EmbeddedFiles'));
      embeddedFilesRemoved++;
    }
  }
  if (doc.catalog.has(PDFName.of('AF'))) {
    doc.catalog.delete(PDFName.of('AF'));
    embeddedFilesRemoved++;
  }
  if (doc.catalog.has(PDFName.of('Metadata'))) {
    doc.catalog.delete(PDFName.of('Metadata'));
    metadataCleared.push('XMP');
  }

  // 2. Per-page additional actions & JavaScript / FileAttachment annotations
  for (const pg of doc.getPages()) {
    if (pg.node.has(PDFName.of('AA'))) {
      pg.node.delete(PDFName.of('AA'));
      jsActionsRemoved++;
    }
    const annots = pg.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    if (annots) {
      for (let i = annots.size() - 1; i >= 0; i--) {
        const annotDict = doc.context.lookupMaybe(annots.get(i), PDFDict);
        if (!annotDict) continue;
        const subtype = annotDict.get(PDFName.of('Subtype'));
        if (subtype === PDFName.of('FileAttachment')) {
          annots.remove(i);
          embeddedFilesRemoved++;
          continue;
        }
        if (annotDict.has(PDFName.of('AA'))) {
          annotDict.delete(PDFName.of('AA'));
          jsActionsRemoved++;
        }
        const actionDict = annotDict.lookupMaybe(PDFName.of('A'), PDFDict);
        if (actionDict) {
          const actionType = actionDict.get(PDFName.of('S'));
          if (
            actionType === PDFName.of('JavaScript') ||
            actionType === PDFName.of('Launch') ||
            actionDict.has(PDFName.of('JS')) ||
            actionDict.has(PDFName.of('JavaScript'))
          ) {
            annotDict.delete(PDFName.of('A'));
            jsActionsRemoved++;
          }
        }
      }
    }
  }

  // 3. Document Info metadata cleanup
  if (doc.getTitle()) metadataCleared.push('Title');
  if (doc.getAuthor()) metadataCleared.push('Author');
  if (doc.getSubject()) metadataCleared.push('Subject');
  if (doc.getKeywords()) metadataCleared.push('Keywords');
  if (doc.getCreator()) metadataCleared.push('Creator');
  if (doc.getProducer()) metadataCleared.push('Producer');
  if (doc.getCreationDate()) metadataCleared.push('CreationDate');
  if (doc.getModificationDate()) metadataCleared.push('ModDate');

  doc.setTitle('');
  doc.setAuthor('');
  doc.setSubject('');
  doc.setKeywords([]);
  doc.setCreator('');
  doc.setProducer('');

  const infoRef = doc.context.trailerInfo.Info;
  if (infoRef) {
    const infoDict = doc.context.lookupMaybe(infoRef, PDFDict);
    if (infoDict) {
      for (const k of ['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer', 'CreationDate', 'ModDate', 'Trapped']) {
        const kn = PDFName.of(k);
        if (infoDict.has(kn)) infoDict.delete(kn);
      }
    }
  }

  const bytes = await doc.save({useObjectStreams: true});
  return {
    bytes,
    report: {jsActionsRemoved, embeddedFilesRemoved, metadataCleared},
  };
}

// [Roadmap 2 #19] Raw ZIP local/central header parser for reliable encrypted-ZIP detection (bit 0 at +6)
function inspectRawZipEntries(buffer: ArrayBuffer): {
  hasEncrypted: boolean;
  encryptedPaths: Set<string>;
  fallbackRows: ZipEntryRow[];
} {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const decoder = new TextDecoder('utf-8', {fatal: false});
  const encryptedPaths = new Set<string>();
  const rowMap = new Map<string, ZipEntryRow>();
  let hasEncrypted = false;

  // Scan Local File Headers (PK\x03\x04): general-purpose bit flag is uint16 LE at offset +6
  for (let i = 0; i <= bytes.length - 30; i++) {
    if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x03 && bytes[i + 3] === 0x04) {
      const flags = view.getUint16(i + 6, true);
      const uncompressedSize = view.getUint32(i + 22, true);
      const nameLen = view.getUint16(i + 26, true);
      if (nameLen > 0 && i + 30 + nameLen <= bytes.length) {
        const path = decoder.decode(bytes.subarray(i + 30, i + 30 + nameLen));
        const isEnc = (flags & 0x0001) !== 0;
        if (isEnc) {
          hasEncrypted = true;
          encryptedPaths.add(path);
        }
        const isDir = path.endsWith('/');
        rowMap.set(path, {
          path,
          dir: isDir,
          size: uncompressedSize,
          selected: false,
          encrypted: isEnc,
        });
      }
    } else if (
      i <= bytes.length - 46 &&
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x01 &&
      bytes[i + 3] === 0x02
    ) {
      // Central Directory Header (PK\x01\x02): general-purpose bit flag at offset +8, accurate size at +24
      const flags = view.getUint16(i + 8, true);
      const uncompressedSize = view.getUint32(i + 24, true);
      const nameLen = view.getUint16(i + 28, true);
      if (nameLen > 0 && i + 46 + nameLen <= bytes.length) {
        const path = decoder.decode(bytes.subarray(i + 46, i + 46 + nameLen));
        const isEnc = (flags & 0x0001) !== 0;
        if (isEnc) {
          hasEncrypted = true;
          encryptedPaths.add(path);
        }
        const prev = rowMap.get(path);
        rowMap.set(path, {
          path,
          dir: path.endsWith('/'),
          size: uncompressedSize || prev?.size || 0,
          selected: false,
          encrypted: isEnc || prev?.encrypted,
        });
      }
    }
  }

  return {
    hasEncrypted,
    encryptedPaths,
    fallbackRows: Array.from(rowMap.values()).sort((a, b) => a.path.localeCompare(b.path)),
  };
}

// [Roadmap 2 #19] Real EXIF strip via canvas re-encode for automation pipelines
async function stripImageExifBlob(blob: Blob, mime: string): Promise<{blob: Blob; mime: string}> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const el = new Image();
      el.onload = () => res(el);
      el.onerror = () => rej(new Error('Image decode failed for EXIF strip'));
      el.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || 1;
    canvas.height = img.naturalHeight || 1;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable');
    ctx.drawImage(img, 0, 0);
    const outMime = mime.includes('png')
      ? 'image/png'
      : mime.includes('webp')
        ? 'image/webp'
        : 'image/jpeg';
    const outBlob = await new Promise<Blob>((res, rej) =>
      canvas.toBlob((b) => (b ? res(b) : rej(new Error('EXIF strip encode failed'))), outMime, 0.92)
    );
    canvas.width = 0;
    canvas.height = 0;
    return {blob: outBlob, mime: outMime};
  } finally {
    URL.revokeObjectURL(url);
  }
}

// [Roadmap 2 #19] Real PDF Optimize for automation pipelines (object streams + optional compressed raster when smaller)
async function optimizePdfBlob(blob: Blob, qualityPct: number): Promise<Blob> {
  const ab = await blob.arrayBuffer();
  const doc = await PDFDocument.load(ab, {ignoreEncryption: true});
  const streamBytes = await doc.save({useObjectStreams: true, addDefaultPage: false});
  let bestBytes: Uint8Array = streamBytes;

  const q = Math.max(40, Math.min(95, Number.isFinite(qualityPct) ? qualityPct : 78));
  if (q < 86 && doc.getPageCount() <= 40 && typeof document !== 'undefined') {
    try {
      await ensurePdfWorker();
      const task = pdfjsLib.getDocument({data: new Uint8Array(ab)});
      const pdf = await task.promise;
      const rebuilt = await PDFDocument.create();
      try {
        const scale = q <= 60 ? 1.15 : 1.4;
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const vp1 = page.getViewport({scale: 1});
          const vp = page.getViewport({scale});
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(vp.width));
          canvas.height = Math.max(1, Math.round(vp.height));
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            await page.render({canvasContext: ctx, viewport: vp, canvas}).promise;
            const jpgUrl = canvas.toDataURL('image/jpeg', q / 100);
            const jpgBuf = await fetch(jpgUrl).then((r) => r.arrayBuffer());
            const img = await rebuilt.embedJpg(jpgBuf);
            const outPg = rebuilt.addPage([vp1.width, vp1.height]);
            outPg.drawImage(img, {x: 0, y: 0, width: vp1.width, height: vp1.height});
          }
          page.cleanup();
          canvas.width = 0;
          canvas.height = 0;
        }
        const rasterBytes = await rebuilt.save({useObjectStreams: true});
        if (rasterBytes.byteLength < bestBytes.byteLength) {
          bestBytes = rasterBytes;
        }
      } finally {
        await task.destroy();
      }
    } catch {
      // Keep structural object-stream optimization if raster pass fails
    }
  }
  return new Blob([bestBytes as unknown as BlobPart], {type: 'application/pdf'});
}

// [Roadmap 2 #19] Real PDF Watermark for automation pipelines (Turkish-safe)
async function watermarkPdfBlob(blob: Blob, rawText: string): Promise<Blob> {
  const text = rawText.trim() || 'MORPH';
  const ab = await blob.arrayBuffer();
  const doc = await PDFDocument.load(ab, {ignoreEncryption: true});
  const hasNonAscii = /[^\x20-\x7E]/.test(text);
  let font: Awaited<ReturnType<typeof doc.embedFont>> | null = null;
  let useUnicode = false;
  const {loadBundledUnicodeTtf, toAsciiSafePdfText} = await loadPdfProExtras();
  if (hasNonAscii) {
    const ttf = await loadBundledUnicodeTtf();
    if (ttf) {
      try {
        doc.registerFontkit(await loadFontkit());
        font = await doc.embedFont(ttf, {subset: false});
        useUnicode = true;
      } catch {
        font = null;
      }
    }
  }
  const pngStamp = !font && hasNonAscii ? renderTextStampToPng(text, 36, '#DC2626', false) : null;
  const embeddedStamp = pngStamp ? await doc.embedPng(pngStamp.dataUrl) : null;
  if (!font && !embeddedStamp) {
    font = await doc.embedFont(StandardFonts.HelveticaBold);
  }

  for (const pg of doc.getPages()) {
    const {width, height} = pg.getSize();
    if (embeddedStamp && pngStamp) {
      const targetW = Math.min(width * 0.62, pngStamp.widthPt * 1.4);
      const targetH = targetW * (pngStamp.heightPt / Math.max(1, pngStamp.widthPt));
      pg.drawImage(embeddedStamp, {
        x: (width - targetW) / 2,
        y: (height - targetH) / 2,
        width: targetW,
        height: targetH,
        opacity: 0.28,
        rotate: degrees(30),
      });
    } else if (font) {
      const size = Math.max(20, Math.min(54, width * 0.08));
      const drawStr = useUnicode ? text : toAsciiSafePdfText(text);
      const tw = font.widthOfTextAtSize(drawStr, size);
      pg.drawText(drawStr, {
        x: Math.max(20, (width - tw * 0.85) / 2),
        y: height / 2 - size * 0.4,
        size,
        font,
        color: rgb(0.86, 0.15, 0.15),
        opacity: 0.26,
        rotate: degrees(30),
      });
    }
  }

  const outBytes = await doc.save();
  return new Blob([outBytes as unknown as BlobPart], {type: 'application/pdf'});
}

// [Roadmap 2 #19] Execute extended multi-step automation pipeline in exact step order
async function executeExtendedPipeline(
  files: PickedFile[],
  pipeline: ExtendedMorphPipeline
): Promise<Array<{name: string; blob: Blob; mime: string}>> {
  let working: Array<{name: string; blob: Blob; mime: string}> = files.map((f) => ({
    name: f.name,
    blob: f.file,
    mime: f.mime || f.file.type || 'application/octet-stream',
  }));

  for (const step of pipeline.steps) {
    if (BUILTIN_PIPELINE_STEP_TYPES.has(step.type)) {
      const tempPicked: PickedFile[] = working.map((item, idx) => {
        const dotIdx = item.name.lastIndexOf('.');
        const baseName = dotIdx > 0 ? item.name.slice(0, dotIdx) : item.name;
        const ext = dotIdx > 0 ? item.name.slice(dotIdx + 1).toLowerCase() : '';
        return {
          id: `tmp_${idx}_${Date.now()}`,
          file: new File([item.blob], item.name, {type: item.mime}),
          name: item.name,
          baseName,
          ext,
          size: item.blob.size,
          mime: item.mime,
          kind: detectFileKind(item.name, item.mime),
        };
      });
      working = await executePipeline(tempPicked, {
        id: pipeline.id,
        name: pipeline.name,
        description: pipeline.description,
        createdAt: pipeline.createdAt,
        steps: [step as PipelineStep],
      });
      continue;
    }

    if (step.type === 'batch_rename') {
      const tpl = (step.param || 'morph_{n}').trim() || 'morph_{n}';
      working = working.map((item, idx) => {
        const dotIdx = item.name.lastIndexOf('.');
        const stem = dotIdx > 0 ? item.name.slice(0, dotIdx) : item.name;
        const ext = dotIdx > 0 ? item.name.slice(dotIdx) : '';
        const num = String(idx + 1).padStart(2, '0');
        let nextStem: string;
        if (tpl.includes('{n}') || tpl.includes('{name}')) {
          nextStem = tpl.replace(/\{n\}/g, num).replace(/\{name\}/g, stem);
        } else {
          nextStem = `${tpl}_${num}`;
        }
        return {...item, name: `${nextStem}${ext}`};
      });
      continue;
    }

    const nextBatch: typeof working = [];
    for (const item of working) {
      const kind = detectFileKind(item.name, item.mime);
      const isPdf = kind === 'pdf' || /\.pdf$/i.test(item.name);
      const stem = item.name.replace(/\.[^.]+$/, '');

      if (step.type === 'strip_exif' && kind === 'image') {
        const res = await stripImageExifBlob(item.blob, item.mime);
        const ext = res.mime === 'image/png' ? 'png' : res.mime === 'image/webp' ? 'webp' : 'jpg';
        nextBatch.push({name: `${stem}_noexif.${ext}`, blob: res.blob, mime: res.mime});
      } else if (step.type === 'pdf_optimize' && isPdf) {
        const q = Number(step.param) || 78;
        const optBlob = await optimizePdfBlob(item.blob, q);
        nextBatch.push({name: `${stem}_optimized.pdf`, blob: optBlob, mime: 'application/pdf'});
      } else if (step.type === 'pdf_watermark' && isPdf) {
        const wmBlob = await watermarkPdfBlob(item.blob, step.param || 'MORPH');
        nextBatch.push({name: `${stem}_watermarked.pdf`, blob: wmBlob, mime: 'application/pdf'});
      } else if (step.type === 'pdf_sanitize' && isPdf) {
        const {bytes} = await sanitizePdfBytes(await item.blob.arrayBuffer());
        nextBatch.push({
          name: `${stem}_sanitized.pdf`,
          blob: new Blob([bytes as unknown as BlobPart], {type: 'application/pdf'}),
          mime: 'application/pdf',
        });
      } else {
        nextBatch.push(item);
      }
    }
    working = nextBatch;
  }

  return working;
}

export const PdfAndArchiveProModal: React.FC<PdfAndArchiveProModalProps> = ({
  open,
  lang,
  initialTab = 'pdf_organize',
  initialZipFile = null,
  initialPdfFile = null,
  studioFiles,
  onClose,
  onExportBlobs,
  onShowToast,
}) => {
  const isTr = lang === 'tr';
  const [tab, setTab] = useState<PdfArchiveTab>(initialTab);
  const [busy, setBusy] = useState(false);

  // ---- PDF Organize State ----
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pages, setPages] = useState<PdfPageCard[]>([]);
  const [addPageNumbers, setAddPageNumbers] = useState(false);
  const [targetSplitMb, setTargetSplitMb] = useState<number>(5);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [readerPage, setReaderPage] = useState<number | null>(null);
  const [directEditSession, setDirectEditSession] = useState<{
    pdfDoc: pdfjsLib.PDFDocumentProxy;
    loadingTask: pdfjsLib.PDFDocumentLoadingTask;
    sourceBytes: Uint8Array;
    totalPages: number;
  } | null>(null);
  const directEditSessionRef = useRef<typeof directEditSession>(null);
  directEditSessionRef.current = directEditSession;

  const closeDirectEditSession = useCallback(() => {
    const s = directEditSessionRef.current;
    if (s) {
      try {
        s.pdfDoc.cleanup();
      } catch {
        // ignore
      }
      s.loadingTask.destroy().catch(() => {});
    }
    setDirectEditSession(null);
  }, []);
  const [showAdvTools, setShowAdvTools] = useState(false);
  // [Roadmap 2 #19] Organizer multi-PDF merge, drag/drop reorder, move-to-position
  const [extraPdfSources, setExtraPdfSources] = useState<Record<string, File>>({});
  const [dragPageIdx, setDragPageIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [movePosEditor, setMovePosEditor] = useState<{uid: string; val: string} | null>(null);

  // ---- PDF Security (AES-256 Encrypt / Unlock / Sanitize) State ----
  const [secMode, setSecMode] = useState<'encrypt' | 'unlock' | 'sanitize'>('encrypt');
  const [secPassword, setSecPassword] = useState('');
  const [secOwnerPassword, setSecOwnerPassword] = useState('');
  const [secShowPwd, setSecShowPwd] = useState(false);
  const [secAllowPrint, setSecAllowPrint] = useState(true);
  const [secAllowCopy, setSecAllowCopy] = useState(true);
  const [secAllowModify, setSecAllowModify] = useState(false);
  // [Roadmap 3C] PDF Sanitize report summary
  const [sanitizeReport, setSanitizeReport] = useState<PdfSanitizeReport | null>(null);

  // ---- PDF Visual Sign, Multi-Redact, Stamps, Watermark & Subject Metadata State ----
  const [signPageNum, setSignPageNum] = useState(1);
  const [signPageLoading, setSignPageLoading] = useState(false);
  const [signPageSize, setSignPageSize] = useState<{w: number; h: number}>({w: 595, h: 842});
  const [signPageRotation, setSignPageRotation] = useState(0);
  const [signToolMode, setSignToolMode] = useState<'redact' | 'signature' | 'watermark' | 'stamp'>('redact');
  const [redactions, setRedactions] = useState<PdfRedactBox[]>([]);
  const [selectedRedactId, setSelectedRedactId] = useState<string | null>(null);
  const [draftRedact, setDraftRedact] = useState<{x0: number; y0: number; x1: number; y1: number} | null>(null);
  const [flattenRedactedPages, setFlattenRedactedPages] = useState(true);
  // [Roadmap 3C] Keyword / Regex Auto-Redaction state
  const [autoRedactQuery, setAutoRedactQuery] = useState('');
  const [autoRedactRegex, setAutoRedactRegex] = useState(false);
  const [autoRedactCaseSensitive, setAutoRedactCaseSensitive] = useState(false);
  const [autoRedactScope, setAutoRedactScope] = useState<'current' | 'all'>('all');
  const [autoRedactScanning, setAutoRedactScanning] = useState(false);
  const [autoRedactSummary, setAutoRedactSummary] = useState<{
    total: number;
    byPage: Array<{page: number; count: number}>;
  } | null>(null);
  // [Roadmap 2 #19] Signature canvas styling, history undo, typed & PNG modes
  const [sigMode, setSigMode] = useState<'draw' | 'type' | 'upload'>('draw');
  const [sigColor, setSigColor] = useState<string>('#0f172a');
  const [sigWidth, setSigWidth] = useState<number>(3.5);
  const sigStrokesRef = useRef<SigStroke[]>([]);
  const [sigStrokeCount, setSigStrokeCount] = useState(0);
  const [typedSigText, setTypedSigText] = useState('');
  const [typedSigFontId, setTypedSigFontId] = useState<(typeof SIG_FONT_STYLES)[number]['id']>('cursive');
  // [Roadmap 2 #19] Free Text / Date Stamp Overlay state
  const [textStamps, setTextStamps] = useState<PdfTextStamp[]>([]);
  const [selectedStampId, setSelectedStampId] = useState<string | null>(null);
  const [stampDraftText, setStampDraftText] = useState('');
  const [stampDraftPageMode, setStampDraftPageMode] = useState<'current' | 'all' | 'custom'>('current');
  const [stampDraftCustomPage, setStampDraftCustomPage] = useState('1');
  const [stampDraftX, setStampDraftX] = useState(12);
  const [stampDraftY, setStampDraftY] = useState(12);
  const [stampDraftSize, setStampDraftSize] = useState(16);
  const [stampDraftColor, setStampDraftColor] = useState('#b91c1c');
  const [stampDraftBordered, setStampDraftBordered] = useState(true);
  const [sigOverlay, setSigOverlay] = useState<{x: number; y: number; w: number; aspect: number}>({
    x: 0.56,
    y: 0.78,
    w: 0.34,
    aspect: 540 / 150,
  });
  const [sigPageNum, setSigPageNum] = useState(1);
  const [sigScope, setSigScope] = useState<'current' | 'all'>('current');
  const [sigDataUrl, setSigDataUrl] = useState<string | null>(null);
  const [wmEnabled, setWmEnabled] = useState(false);
  const [wmScope, setWmScope] = useState<'current' | 'all'>('all');
  const [wmPageNum, setWmPageNum] = useState(1);
  const [wmText, setWmText] = useState('MORPH');
  const [wmOverlay, setWmOverlay] = useState<{cx: number; cy: number; sizePct: number; opacity: number; color: string; diagonal: boolean}>({
    cx: 0.5,
    cy: 0.5,
    sizePct: 0.075,
    opacity: 0.3,
    color: '#DC2626',
    diagonal: true,
  });
  const [subjectNote, setSubjectNote] = useState('');
  const [drawBoxKind, setDrawBoxKind] = useState<'redact' | 'highlight'>('redact');
  const [pdfAudit, setPdfAudit] = useState<PdfSpaceAuditResult | null>(null);
  const [pdfClass, setPdfClass] = useState<PdfClassificationResult | null>(null);
  const [pdfFormFields, setPdfFormFields] = useState<PdfFormFieldEntry[]>([]);
  const [pdfFormValues, setPdfFormValues] = useState<Record<string, string | boolean>>({});
  const [flattenForm, setFlattenForm] = useState(true);
  const [pdfTotalPages, setPdfTotalPages] = useState(0);
  const cachedPdfRef = useRef<{
    file: File;
    task: ReturnType<typeof pdfjsLib.getDocument>;
    docPromise: Promise<pdfjsLib.PDFDocumentProxy>;
  } | null>(null);

  const destroyCachedPdf = useCallback(() => {
    const prev = cachedPdfRef.current;
    cachedPdfRef.current = null;
    if (prev) {
      void prev.task.destroy().catch(() => {});
    }
  }, []);

  const getCachedPdfDoc = useCallback(
    async (file: File): Promise<pdfjsLib.PDFDocumentProxy> => {
      if (cachedPdfRef.current && cachedPdfRef.current.file === file) {
        return cachedPdfRef.current.docPromise;
      }
      destroyCachedPdf();
      await ensurePdfWorker();
      const ab = await file.arrayBuffer();
      const task = pdfjsLib.getDocument({data: new Uint8Array(ab)});
      const entry = {file, task, docPromise: task.promise};
      cachedPdfRef.current = entry;
      try {
        return await entry.docPromise;
      } catch (err) {
        if (cachedPdfRef.current === entry) {
          cachedPdfRef.current = null;
        }
        void task.destroy().catch(() => {});
        throw err;
      }
    },
    [destroyCachedPdf]
  );

  useEffect(() => {
    if (!open || !pdfFile) {
      destroyCachedPdf();
    }
  }, [open, pdfFile, destroyCachedPdf]);

  useEffect(() => {
    return () => {
      destroyCachedPdf();
    };
  }, [destroyCachedPdf]);

  useEffect(() => {
    if (!pdfFile) {
      setPdfAudit(null);
      setPdfClass(null);
      setPdfFormFields([]);
      setPdfFormValues({});
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const {auditPdfSpace, classifyPdfContent, readPdfFormFields} = await loadPdfProExtras();
        const [auditRes, fieldsRes, classRes] = await Promise.all([
          auditPdfSpace(pdfFile),
          readPdfFormFields(pdfFile),
          classifyPdfContent(pdfFile).catch(() => null),
        ]);
        if (cancelled) return;
        setPdfAudit(auditRes);
        setPdfClass(classRes);
        setPdfFormFields(fieldsRes);
        const initVals: Record<string, string | boolean> = {};
        for (const f of fieldsRes) initVals[f.name] = f.value;
        setPdfFormValues(initVals);
      } catch {
        // ignore unreadable metadata
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pdfFile]);
  const sigCanvasRef = useRef<HTMLCanvasElement>(null);
  const signPageCanvasRef = useRef<HTMLCanvasElement>(null);
  const signStageRef = useRef<HTMLDivElement>(null);
  const stageDragRef = useRef<
    | {type: 'draw'; x0: number; y0: number}
    | {type: 'move_redact'; id: string; startX: number; startY: number; origX: number; origY: number}
    | {type: 'resize_redact'; id: string; startX: number; startY: number; origW: number; origH: number}
    | {type: 'move_sig'; startX: number; startY: number; origX: number; origY: number}
    | {type: 'resize_sig'; startX: number; origW: number}
    | {type: 'move_wm'; startX: number; startY: number; origCx: number; origCy: number}
    | {type: 'resize_wm'; startX: number; origSizePct: number}
    | {type: 'move_stamp'; id: string; startX: number; startY: number; origX: number; origY: number}
    | null
  >(null);
  const sigDrawingRef = useRef(false);
  const [hasSigStroke, setHasSigStroke] = useState(false);
  const [savedSignatures, setSavedSignatures] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('morph_saved_signatures_v1');
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === 'string').slice(0, 4) : [];
    } catch {
      return [];
    }
  });

  const persistSavedSignatures = (next: string[]) => {
    setSavedSignatures(next);
    try {
      localStorage.setItem('morph_saved_signatures_v1', JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  };

  // [Roadmap 2 #19] Redraw drawn signature strokes from stroke history array (supports Undo)
  const redrawSigStrokes = useCallback((strokes: SigStroke[]) => {
    const c = sigCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    for (const s of strokes) {
      if (s.points.length === 0) continue;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(s.points[0].x, s.points[0].y);
      if (s.points.length === 1) {
        ctx.lineTo(s.points[0].x + 0.5, s.points[0].y + 0.5);
      } else {
        for (let i = 1; i < s.points.length; i++) {
          ctx.lineTo(s.points[i].x, s.points[i].y);
        }
      }
      ctx.stroke();
    }
    if (strokes.length > 0) {
      setSigDataUrl(c.toDataURL('image/png'));
      setHasSigStroke(true);
    } else {
      setSigDataUrl(null);
      setHasSigStroke(false);
    }
  }, []);

  const handleUndoSigStroke = () => {
    if (sigStrokesRef.current.length === 0) return;
    const next = sigStrokesRef.current.slice(0, -1);
    sigStrokesRef.current = next;
    setSigStrokeCount(next.length);
    redrawSigStrokes(next);
  };

  const handleApplyTypedSignature = () => {
    const fontDef = SIG_FONT_STYLES.find((f) => f.id === typedSigFontId) ?? SIG_FONT_STYLES[0];
    const url = renderTypedSignatureToPng(typedSigText, fontDef.css, sigColor);
    if (!url) {
      onShowToast?.(isTr ? 'Lütfen imza metni girin.' : 'Please enter signature text.');
      return;
    }
    setSigOverlay((prev) => ({...prev, aspect: 540 / 150}));
    setSigDataUrl(url);
    setHasSigStroke(true);
    setSigPageNum(signPageNum);
    setSignToolMode('signature');
    onShowToast?.(isTr ? 'Yazılı imza sayfaya yerleştirildi.' : 'Typed signature placed on page.');
  };

  const handleUploadPngSignature = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) return;
      const img = new Image();
      img.onload = () => {
        const w = Math.max(1, img.naturalWidth);
        const h = Math.max(1, img.naturalHeight);
        const maxSide = 900;
        const scale = Math.min(1, maxSide / Math.max(w, h));
        const cw = Math.max(1, Math.round(w * scale));
        const ch = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.clearRect(0, 0, cw, ch);
        ctx.drawImage(img, 0, 0, cw, ch);
        const pngUrl = canvas.toDataURL('image/png');
        canvas.width = 0;
        canvas.height = 0;
        setSigOverlay((prev) => ({...prev, aspect: Math.max(0.35, Math.min(6, cw / ch))}));
        setSigDataUrl(pngUrl);
        setHasSigStroke(true);
        setSigPageNum(signPageNum);
        setSignToolMode('signature');
        onShowToast?.(isTr ? 'PNG imza yüklendi ve yerleştirildi.' : 'PNG signature uploaded & placed.');
      };
      img.onerror = () => {
        onShowToast?.(isTr ? 'PNG imza okunamadı.' : 'Failed to load PNG signature.');
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  };

  const applySavedSignature = (dataUrl: string) => {
    setSigDataUrl(dataUrl);
    setHasSigStroke(true);
    setSigPageNum(signPageNum);
    setSignToolMode('signature');
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        setSigOverlay((prev) => ({
          ...prev,
          aspect: Math.max(0.35, Math.min(6, img.naturalWidth / img.naturalHeight)),
        }));
      }
      const c = sigCanvasRef.current;
      if (c) {
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, c.width, c.height);
          ctx.drawImage(img, 0, 0, c.width, c.height);
        }
      }
    };
    img.src = dataUrl;
  };

  // ---- Archive Explorer State ----
  const [zipFile, setZipFile] = useState<File | null>(null);
  const [zipObj, setZipObj] = useState<JSZip | null>(null);
  const [zipEntries, setZipEntries] = useState<ZipEntryRow[]>([]);
  const [zipSearch, setZipSearch] = useState('');
  const [archiveFormat, setArchiveFormat] = useState<'zip' | 'rar' | '7z' | 'tar' | 'tgz' | 'gz'>('zip');
  const [archivePassword, setArchivePassword] = useState('');
  const [archiveReloadNonce, setArchiveReloadNonce] = useState(0);
  const [archiveNeedsPassword, setArchiveNeedsPassword] = useState(false);
  const [archiveLoading, setArchiveLoading] = useState(false);
  // [Roadmap 2 #19] Archive folder tree toggle & encrypted ZIP detection state
  const [zipViewMode, setZipViewMode] = useState<'flat' | 'tree'>('flat');
  const [collapsedZipFolders, setCollapsedZipFolders] = useState<Record<string, boolean>>({});
  const [zipEncryptedWarning, setZipEncryptedWarning] = useState<{
    hasEncrypted: boolean;
    encryptedCount: number;
    loadBlocked: boolean;
  }>({hasEncrypted: false, encryptedCount: 0, loadBlocked: false});
  const [zipPreview, setZipPreview] = useState<{
    name: string;
    kind: 'text' | 'image' | 'audio' | 'video' | 'pdf' | 'binary';
    content: string;
    blob?: Blob;
    size?: number;
    isObjectUrl?: boolean;
  } | null>(null);
  const zipPreviewUrlRef = useRef<string | null>(null);

  // ---- Pipeline Builder State ----
  // [Roadmap 2 #19] Extended automation recipes with Edit & Step Reorder support
  const [pipelines, setPipelines] = useState<ExtendedMorphPipeline[]>(
    () => loadPipelines() as unknown as ExtendedMorphPipeline[]
  );
  const [selectedPipeId, setSelectedPipeId] = useState<string>(() => loadPipelines()[0]?.id || '');
  const [creatingPipe, setCreatingPipe] = useState(false);
  const [editingPipeId, setEditingPipeId] = useState<string | null>(null);
  const [newPipeName, setNewPipeName] = useState('');
  const [newPipeSteps, setNewPipeSteps] = useState<ExtendedPipelineStep[]>([
    {id: 'ns1', type: 'resize', param: '1080'},
    {id: 'ns2', type: 'convert_webp', param: '82'},
  ]);

  const pdfInputRef = useRef<HTMLInputElement>(null);
  const mergePdfInputRef = useRef<HTMLInputElement>(null);
  const sigPngInputRef = useRef<HTMLInputElement>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);
  const zipAddFileRef = useRef<HTMLInputElement>(null);

  const clearZipPreview = () => {
    if (zipPreviewUrlRef.current) {
      URL.revokeObjectURL(zipPreviewUrlRef.current);
      zipPreviewUrlRef.current = null;
    }
    setZipPreview(null);
  };

  useEffect(() => {
    return () => {
      if (zipPreviewUrlRef.current) {
        URL.revokeObjectURL(zipPreviewUrlRef.current);
        zipPreviewUrlRef.current = null;
      }
      if (directEditSessionRef.current) {
        try {
          directEditSessionRef.current.pdfDoc.cleanup();
        } catch {
          // ignore
        }
        directEditSessionRef.current.loadingTask.destroy().catch(() => {});
        directEditSessionRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!open) {
      clearZipPreview();
      closeDirectEditSession();
      setSecPassword('');
      setSecOwnerPassword('');
      setArchivePassword('');
      return;
    }
    setTab(initialTab);
    if (initialPdfFile) {
      setPdfFile(initialPdfFile);
    } else if (!pdfFile) {
      const firstPdf = studioFiles.find((f) => f.kind === 'pdf');
      if (firstPdf) setPdfFile(firstPdf.file);
    }
    if (initialZipFile) {
      clearZipPreview();
      setZipFile(initialZipFile);
    } else if (!zipFile) {
      const firstZip = studioFiles.find((f) => f.kind === 'archive' || /\.(zip|rar|7z)$/i.test(f.name));
      if (firstZip) setZipFile(firstZip.file);
    }
  }, [open, initialTab, initialZipFile, initialPdfFile, studioFiles]);

  // Load PDF page thumbnails when pdfFile changes
  useEffect(() => {
    if (!open || !pdfFile) {
      setPdfTotalPages(0);
      return;
    }
    let cancelled = false;
    setPdfLoading(true);
    setExtraPdfSources({});
    setMovePosEditor(null);
    setRedactions([]);
    setSelectedRedactId(null);
    setAutoRedactSummary(null);
    setTextStamps([]);
    setSelectedStampId(null);
    setSanitizeReport(null);
    setSignPageNum(1);
    setSigPageNum(1);
    setWmPageNum(1);

    (async () => {
      try {
        const doc = await getCachedPdfDoc(pdfFile);
        if (cancelled) return;
        setPdfTotalPages(doc.numPages);
        const thumbLimit = Math.min(doc.numPages, 60);
        const cards: PdfPageCard[] = [];
        for (let i = 1; i <= thumbLimit; i++) {
          if (cancelled) return;
          const page = await doc.getPage(i);
          try {
            if (cancelled) return;
            const vp = page.getViewport({scale: 0.42});
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(80, Math.round(vp.width));
            canvas.height = Math.max(100, Math.round(vp.height));
            const ctx = canvas.getContext('2d');
            if (ctx) {
              await page.render({canvasContext: ctx, viewport: vp, canvas}).promise;
            }
            cards.push({
              uid: `p_primary_${i - 1}`,
              sourceId: 'primary',
              origIndex: i - 1,
              thumbUrl: canvas.toDataURL('image/jpeg', 0.72),
              rotation: 0,
              deleted: false,
              selected: false,
            });
            canvas.width = 0;
            canvas.height = 0;
          } finally {
            page.cleanup();
          }
        }
        // Preserve pages beyond the 60-thumbnail cap so saving never silently truncates them
        for (let i = thumbLimit + 1; i <= doc.numPages; i++) {
          cards.push({
            uid: `p_primary_${i - 1}`,
            sourceId: 'primary',
            origIndex: i - 1,
            thumbUrl: '',
            rotation: 0,
            deleted: false,
            selected: false,
          });
        }
        if (!cancelled) setPages(cards);
      } catch {
        // Fallback via pdf-lib page count without thumbnails
        try {
          const ab = await pdfFile.arrayBuffer();
          const doc = await PDFDocument.load(ab, {ignoreEncryption: true});
          if (!cancelled) {
            const total = doc.getPageCount();
            setPdfTotalPages(total);
            setPages(
              Array.from({length: total}, (_, i) => ({
                uid: `p_primary_${i}`,
                sourceId: 'primary',
                origIndex: i,
                thumbUrl: '',
                rotation: 0,
                deleted: false,
                selected: false,
              }))
            );
          }
        } catch {
          if (!cancelled) {
            setPdfTotalPages(0);
            setPages([]);
          }
        }
      } finally {
        if (!cancelled) setPdfLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pdfFile, open, getCachedPdfDoc]);

  // Render full-resolution active PDF page for visual Sign/Redact/Watermark canvas
  useEffect(() => {
    if (!open || tab !== 'pdf_sign' || !pdfFile) return;
    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;
    setSignPageLoading(true);
    (async () => {
      try {
        const doc = await getCachedPdfDoc(pdfFile);
        if (cancelled) return;
        setPdfTotalPages(doc.numPages);
        const pageNum = Math.max(1, Math.min(doc.numPages, signPageNum));
        const page = await doc.getPage(pageNum);
        try {
          const vp1 = page.getViewport({scale: 1});
          const rot = (((page.rotate ?? 0) % 360) + 360) % 360;
          const scale = Math.min(2.2, Math.max(1.2, 860 / Math.max(200, vp1.width)));
          const vp = page.getViewport({scale});
          if (cancelled) return;
          setSignPageSize({w: vp1.width, h: vp1.height});
          setSignPageRotation(rot);
          const canvas = signPageCanvasRef.current;
          if (canvas) {
            canvas.width = Math.round(vp.width);
            canvas.height = Math.round(vp.height);
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, canvas.width, canvas.height);
              renderTask = page.render({canvasContext: ctx, viewport: vp, canvas});
              await renderTask.promise;
            }
          }
        } finally {
          page.cleanup();
        }
      } catch (err) {
        const isCancel =
          cancelled ||
          (err instanceof Error &&
            (err.name === 'RenderingCancelledException' ||
              err.message.toLowerCase().includes('cancel')));
        if (!isCancel) {
          // Ignore preview error; fallback blank canvas keeps aspect ratio
        }
      } finally {
        if (!cancelled) setSignPageLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [open, tab, pdfFile, signPageNum, getCachedPdfDoc]);

  // [Roadmap 2 #19 + CV-10] Load ZIP, RAR, or 7z archive contents lazily with safe path filtering
  useEffect(() => {
    if (!open || !zipFile) return;
    let cancelled = false;
    setZipEncryptedWarning({hasEncrypted: false, encryptedCount: 0, loadBlocked: false});
    setArchiveNeedsPassword(false);
    setCollapsedZipFolders({});
    setArchiveLoading(true);
    (async () => {
      let rawScan: ReturnType<typeof inspectRawZipEntries> = {
        hasEncrypted: false,
        encryptedPaths: new Set<string>(),
        fallbackRows: [],
      };
      try {
        const ab = await zipFile.arrayBuffer();
        if (cancelled) return;
        const u8 = new Uint8Array(ab);
        const {
          detectArchiveFormat,
          extractRarArchive,
          extractSevenZipArchive,
          extractTarEntries,
          gunzipBytes,
        } = await import('../engine/archiveExtras');
        const fmt = detectArchiveFormat(zipFile.name, u8);

        if (fmt === 'tar' || fmt === 'tgz' || fmt === 'gz') {
          setArchiveFormat(fmt);
          const memZip = new JSZip();
          const rows: ZipEntryRow[] = [];
          let skippedUnsafeCount = 0;
          let truncatedByLimit = false;
          if (fmt === 'gz') {
            const decompressed = await gunzipBytes(u8);
            if (cancelled) return;
            const innerName = zipFile.name.replace(/\.gz$/i, '') || 'file.bin';
            memZip.file(innerName, decompressed);
            rows.push({
              path: innerName,
              dir: false,
              size: decompressed.byteLength,
              selected: false,
            });
          } else {
            const tarBytes = fmt === 'tgz' ? await gunzipBytes(u8) : u8;
            if (cancelled) return;
            const extracted = extractTarEntries(tarBytes);
            skippedUnsafeCount = extracted.skippedUnsafeCount;
            truncatedByLimit = extracted.truncatedByLimit;
            for (const entry of extracted.entries) {
              memZip.file(entry.path, entry.bytes);
              rows.push({
                path: entry.path,
                dir: false,
                size: entry.size,
                selected: false,
              });
            }
          }
          setZipObj(memZip);
          setZipEntries(rows);
          if (skippedUnsafeCount > 0) {
            onShowToast?.(
              isTr
                ? `${skippedUnsafeCount} güvensiz dosya yolu güvenlik nedeniyle atlandı.`
                : `Skipped ${skippedUnsafeCount} unsafe archive path(s) for security.`
            );
          }
          if (truncatedByLimit) {
            onShowToast?.(
              isTr
                ? 'Arşiv güvenlik sınırına ulaştığı için kısmi listelendi.'
                : 'Archive listing truncated at safety limit.'
            );
          }
          return;
        }

        if (fmt === 'rar' || fmt === '7z') {
          setArchiveFormat(fmt);
          const extracted =
            fmt === 'rar'
              ? await extractRarArchive(u8, archivePassword || undefined)
              : await extractSevenZipArchive(u8, archivePassword || undefined);
          if (cancelled) return;
          const memZip = new JSZip();
          const rows: ZipEntryRow[] = [];
          for (const entry of extracted.entries) {
            memZip.file(entry.path, entry.bytes);
            rows.push({
              path: entry.path,
              dir: false,
              size: entry.size,
              selected: false,
              encrypted: Boolean(entry.encrypted),
            });
          }
          setZipObj(memZip);
          setZipEntries(rows);
          if (extracted.skippedUnsafeCount > 0) {
            onShowToast?.(
              isTr
                ? `${extracted.skippedUnsafeCount} güvensiz dosya yolu güvenlik nedeniyle atlandı.`
                : `Skipped ${extracted.skippedUnsafeCount} unsafe archive path(s) for security.`
            );
          }
          if (extracted.truncatedByLimit) {
            onShowToast?.(
              isTr
                ? 'Arşiv güvenlik sınırına ulaştığı için kısmi listelendi.'
                : 'Archive listing truncated at safety limit.'
            );
          }
          return;
        }

        setArchiveFormat('zip');
        rawScan = inspectRawZipEntries(ab);
        const z = await JSZip.loadAsync(ab);
        if (cancelled) return;
        setZipObj(z);
        const rows: ZipEntryRow[] = [];
        z.forEach((relPath, entry) => {
          const internal = entry as unknown as {_data?: {uncompressedSize?: number}};
          const isEnc = rawScan.encryptedPaths.has(relPath);
          rows.push({
            path: relPath,
            dir: entry.dir,
            size: internal._data?.uncompressedSize ?? 0,
            selected: false,
            encrypted: isEnc,
          });
        });
        const encCount = rows.filter((r) => r.encrypted && !r.dir).length;
        setZipEncryptedWarning({
          hasEncrypted: rawScan.hasEncrypted || encCount > 0,
          encryptedCount: encCount || rawScan.encryptedPaths.size,
          loadBlocked: false,
        });
        setZipEntries(rows.sort((a, b) => a.path.localeCompare(b.path)));
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : String(err);
          const isEncErr = rawScan.hasEncrypted || /encrypt|password|unsupported|missing/i.test(msg);
          setZipObj(null);
          if (isEncErr && /\.(rar|7z)$/i.test(zipFile.name)) {
            setArchiveNeedsPassword(true);
            setZipEntries([]);
          } else if (isEncErr) {
            setZipEntries(rawScan.fallbackRows);
            const encCount =
              rawScan.fallbackRows.filter((r) => r.encrypted && !r.dir).length ||
              rawScan.encryptedPaths.size ||
              rawScan.fallbackRows.filter((r) => !r.dir).length;
            setZipEncryptedWarning({
              hasEncrypted: true,
              encryptedCount: encCount,
              loadBlocked: true,
            });
          } else {
            setZipEntries([]);
            onShowToast?.(
              isTr
                ? `Arşiv açılamadı: ${msg}`
                : `Failed to open archive: ${msg}`
            );
          }
        }
      } finally {
        if (!cancelled) setArchiveLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [zipFile, open, archiveReloadNonce]);

  // [Roadmap 2 #19] Organizer helpers: insert blank page, merge external PDF, reorder, export subset/all
  const handleInsertBlankPage = () => {
    const uid = `blank_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const blankCard: PdfPageCard = {
      uid,
      sourceId: 'blank',
      origIndex: -1,
      thumbUrl: '',
      rotation: 0,
      deleted: false,
      selected: false,
    };
    setPages((prev) => {
      let lastSel = -1;
      for (let i = prev.length - 1; i >= 0; i--) {
        if (prev[i].selected) {
          lastSel = i;
          break;
        }
      }
      if (lastSel >= 0) {
        const next = [...prev];
        next.splice(lastSel + 1, 0, blankCard);
        return next;
      }
      return [...prev, blankCard];
    });
    onShowToast?.(isTr ? 'Boş A4 sayfa eklendi' : 'Blank A4 page inserted');
  };

  const handleMergeAnotherPdf = async (file: File) => {
    setBusy(true);
    try {
      const sourceId = `ext_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const ab = await file.arrayBuffer();
      const newCards: PdfPageCard[] = [];
      try {
        await ensurePdfWorker();
        const task = pdfjsLib.getDocument({data: new Uint8Array(ab)});
        const doc = await task.promise;
        try {
          const thumbLimit = Math.min(doc.numPages, 30);
          for (let i = 1; i <= thumbLimit; i++) {
            const page = await doc.getPage(i);
            try {
              const vp = page.getViewport({scale: 0.42});
              const canvas = document.createElement('canvas');
              canvas.width = Math.max(80, Math.round(vp.width));
              canvas.height = Math.max(100, Math.round(vp.height));
              const ctx = canvas.getContext('2d');
              if (ctx) {
                await page.render({canvasContext: ctx, viewport: vp, canvas}).promise;
              }
              newCards.push({
                uid: `${sourceId}_${i - 1}`,
                sourceId,
                sourceLabel: file.name,
                origIndex: i - 1,
                thumbUrl: canvas.toDataURL('image/jpeg', 0.72),
                rotation: 0,
                deleted: false,
                selected: false,
              });
              canvas.width = 0;
              canvas.height = 0;
            } finally {
              page.cleanup();
            }
          }
          for (let i = thumbLimit + 1; i <= doc.numPages; i++) {
            newCards.push({
              uid: `${sourceId}_${i - 1}`,
              sourceId,
              sourceLabel: file.name,
              origIndex: i - 1,
              thumbUrl: '',
              rotation: 0,
              deleted: false,
              selected: false,
            });
          }
        } finally {
          await task.destroy();
        }
      } catch {
        const fallbackDoc = await PDFDocument.load(ab, {ignoreEncryption: true});
        const total = fallbackDoc.getPageCount();
        for (let i = 0; i < total; i++) {
          newCards.push({
            uid: `${sourceId}_${i}`,
            sourceId,
            sourceLabel: file.name,
            origIndex: i,
            thumbUrl: '',
            rotation: 0,
            deleted: false,
            selected: false,
          });
        }
      }
      if (newCards.length > 0) {
        setExtraPdfSources((prev) => ({...prev, [sourceId]: file}));
        setPages((prev) => [...prev, ...newCards]);
        onShowToast?.(
          isTr
            ? `"${file.name}" (${newCards.length} sayfa) eklendi`
            : `Inserted "${file.name}" (${newCards.length} pages)`
        );
      }
    } catch (err) {
      onShowToast?.(
        err instanceof Error
          ? err.message
          : isTr
            ? 'Ek PDF dosyası okunamadı.'
            : 'Failed to load external PDF.'
      );
    } finally {
      setBusy(false);
    }
  };

  const movePageToIndex = (fromIdx: number, toIdxRaw: number) => {
    setPages((prev) => {
      if (fromIdx < 0 || fromIdx >= prev.length) return prev;
      const toIdx = Math.max(0, Math.min(prev.length - 1, toIdxRaw));
      if (fromIdx === toIdx) return prev;
      const next = [...prev];
      const [item] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, item);
      return next;
    });
  };

  // [Roadmap 2 #19] Unified PDF builder supporting primary PDF, external merged PDFs, and blank pages
  const buildPdfFromCards = async (cardsToExport: PdfPageCard[]): Promise<Uint8Array> => {
    const srcDocs = new Map<string, PDFDocument>();
    if (pdfFile && cardsToExport.some((c) => c.sourceId === 'primary')) {
      srcDocs.set('primary', await PDFDocument.load(await pdfFile.arrayBuffer(), {ignoreEncryption: true}));
    }
    for (const card of cardsToExport) {
      if (card.sourceId !== 'primary' && card.sourceId !== 'blank' && !srcDocs.has(card.sourceId)) {
        const extFile = extraPdfSources[card.sourceId];
        if (extFile) {
          srcDocs.set(card.sourceId, await PDFDocument.load(await extFile.arrayBuffer(), {ignoreEncryption: true}));
        }
      }
    }

    const dst = await PDFDocument.create();
    const font = addPageNumbers ? await dst.embedFont(StandardFonts.HelveticaBold) : null;
    // Reference page size for blank pages (matches primary first page or standard A4)
    let refSize: [number, number] = [595.28, 841.89];
    const primaryDoc = srcDocs.get('primary');
    if (primaryDoc && primaryDoc.getPageCount() > 0) {
      const firstSz = primaryDoc.getPage(0).getSize();
      refSize = [firstSz.width, firstSz.height];
    }

    const builtPages = [];
    for (const card of cardsToExport) {
      let pg;
      if (card.sourceId === 'blank') {
        pg = dst.addPage(refSize);
      } else {
        const srcDoc = srcDocs.get(card.sourceId);
        if (!srcDoc || card.origIndex < 0 || card.origIndex >= srcDoc.getPageCount()) continue;
        const [copied] = await dst.copyPages(srcDoc, [card.origIndex]);
        pg = dst.addPage(copied);
      }
      if (card.rotation) {
        pg.setRotation(degrees((pg.getRotation().angle + card.rotation) % 360));
      }
      builtPages.push(pg);
    }

    if (addPageNumbers && font) {
      builtPages.forEach((pg, idx) => {
        const {width} = pg.getSize();
        const label = `${idx + 1} / ${builtPages.length}`;
        const tw = font.widthOfTextAtSize(label, 10);
        pg.drawText(label, {
          x: (width - tw) / 2,
          y: 18,
          size: 10,
          font,
          color: rgb(0.35, 0.35, 0.4),
        });
      });
    }

    return dst.save();
  };

  // ---- PDF Organize Export ----
  const handleSaveOrganizedPdf = async () => {
    if (!pdfFile && pages.length === 0) return;
    const kept = pages.filter((p) => !p.deleted);
    if (kept.length === 0) return;
    setBusy(true);
    try {
      const bytes = await buildPdfFromCards(kept);
      const blob = new Blob([bytes as unknown as BlobPart], {type: 'application/pdf'});
      const stem = (pdfFile?.name || 'document').replace(/\.pdf$/i, '');
      onExportBlobs([{blob, name: `${stem}_organized.pdf`}], isTr ? 'PDF Sayfa Yöneticisi' : 'PDF Visual Organizer');
      onClose();
    } catch (err) {
      onShowToast?.(
        err instanceof Error
          ? err.message
          : isTr
            ? 'PDF düzenleme kaydedilemedi.'
            : 'Failed to save organized PDF.'
      );
    } finally {
      setBusy(false);
    }
  };

  // [Roadmap 2 #19] Extract Selected Pages as Separate PDF
  const handleExtractSelectedPages = async () => {
    const selectedKept = pages.filter((p) => p.selected && !p.deleted);
    if (selectedKept.length === 0) {
      onShowToast?.(isTr ? 'Önce ayırmak istediğiniz sayfaları seçin.' : 'Select pages to extract first.');
      return;
    }
    setBusy(true);
    try {
      const bytes = await buildPdfFromCards(selectedKept);
      const blob = new Blob([bytes as unknown as BlobPart], {type: 'application/pdf'});
      const stem = (pdfFile?.name || 'document').replace(/\.pdf$/i, '');
      onExportBlobs(
        [{blob, name: `${stem}_extracted_${selectedKept.length}p.pdf`}],
        isTr ? 'PDF Sayfa Ayırma' : 'PDF Extract Pages'
      );
      onClose();
    } catch (err) {
      onShowToast?.(
        err instanceof Error
          ? err.message
          : isTr
            ? 'Seçili sayfalar ayrı PDF olarak kaydedilemedi.'
            : 'Failed to extract selected pages.'
      );
    } finally {
      setBusy(false);
    }
  };

  // [Roadmap 3C] Keyword / Regex Auto-Redaction using pdfjs-dist page.getTextContent()
  const handleRunAutoRedactScan = async () => {
    if (!pdfFile) {
      onShowToast?.(isTr ? 'Önce bir PDF dosyası seçin.' : 'Pick a PDF file first.');
      return;
    }
    const query = autoRedactQuery.trim();
    if (!query) {
      onShowToast?.(isTr ? 'Lütfen aranacak kelime veya regex girin.' : 'Enter a keyword or regex pattern.');
      return;
    }
    let regex: RegExp;
    try {
      const flags = autoRedactCaseSensitive ? 'g' : 'gi';
      if (autoRedactRegex) {
        regex = new RegExp(query, flags);
      } else {
        const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        regex = new RegExp(escaped, flags);
      }
    } catch (err) {
      onShowToast?.(
        isTr
          ? `Geçersiz regex deseni: ${err instanceof Error ? err.message : ''}`
          : `Invalid regex pattern: ${err instanceof Error ? err.message : ''}`
      );
      return;
    }

    setAutoRedactScanning(true);
    try {
      const doc = await getCachedPdfDoc(pdfFile);
      const startPage = autoRedactScope === 'current' ? Math.max(1, Math.min(doc.numPages, signPageNum)) : 1;
      const endPage = autoRedactScope === 'current' ? startPage : doc.numPages;
      const foundBoxes: PdfRedactBox[] = [];
      const byPage: Array<{page: number; count: number}> = [];

      for (let pNum = startPage; pNum <= endPage; pNum++) {
        const page = await doc.getPage(pNum);
        let pageMatches = 0;
        try {
          const vp = page.getViewport({scale: 1});
          const tc = await page.getTextContent();
          interface TextSpanItem {
            str: string;
            transform: number[];
            width: number;
            height: number;
            baselineY: number;
            startX: number;
          }
          const rawItems: TextSpanItem[] = [];
          for (const it of tc.items) {
            if (!('str' in it) || typeof it.str !== 'string' || !it.str) continue;
            const tr = it.transform as number[];
            if (!Array.isArray(tr) || tr.length < 6) continue;
            const [vx, vy] = applyAffinePoint(vp.transform, tr[4], tr[5]);
            rawItems.push({
              str: it.str,
              transform: tr,
              width: typeof it.width === 'number' ? it.width : 0,
              height: typeof it.height === 'number' ? it.height : 0,
              baselineY: vy,
              startX: vx,
            });
          }

          // Group items sharing a visual line so patterns spanning adjacent PDF text runs match accurately
          const lines: TextSpanItem[][] = [];
          for (const item of rawItems) {
            const lastLine = lines[lines.length - 1];
            if (lastLine && Math.abs(lastLine[0].baselineY - item.baselineY) <= 4.5) {
              lastLine.push(item);
            } else {
              lines.push([item]);
            }
          }

          for (const line of lines) {
            let lineStr = '';
            const spans: Array<{item: TextSpanItem; start: number; end: number}> = [];
            for (const item of line) {
              const start = lineStr.length;
              lineStr += item.str;
              const end = lineStr.length;
              spans.push({item, start, end});
            }
            if (!lineStr.trim()) continue;
            regex.lastIndex = 0;
            let match: RegExpExecArray | null;
            while ((match = regex.exec(lineStr)) !== null) {
              if (match[0].length === 0) {
                regex.lastIndex++;
                continue;
              }
              const mStart = match.index;
              const mEnd = mStart + match[0].length;
              let minX = Infinity;
              let minY = Infinity;
              let maxX = -Infinity;
              let maxY = -Infinity;

              for (const sp of spans) {
                if (sp.end <= mStart || sp.start >= mEnd) continue;
                const ovStart = Math.max(sp.start, mStart);
                const ovEnd = Math.min(sp.end, mEnd);
                const len = Math.max(1, sp.end - sp.start);
                const frac0 = (ovStart - sp.start) / len;
                const frac1 = (ovEnd - sp.start) / len;

                const tr = sp.item.transform;
                const tx = tr[4];
                const ty = tr[5];
                const ux = tr[0];
                const uy = tr[1];
                const uLen = Math.hypot(ux, uy) || 1;
                const itemW = sp.item.width > 0 ? sp.item.width : Math.max(4, sp.item.str.length * Math.hypot(tr[2], tr[3]) * 0.55);
                const wx = (ux / uLen) * itemW;
                const wy = (uy / uLen) * itemW;
                let hx = tr[2];
                let hy = tr[3];
                if (Math.hypot(hx, hy) < 1) {
                  const hVal = sp.item.height || 10;
                  hx = (-uy / uLen) * hVal;
                  hy = (ux / uLen) * hVal;
                }

                const p0x = tx + wx * frac0;
                const p0y = ty + wy * frac0;
                const p1x = tx + wx * frac1;
                const p1y = ty + wy * frac1;

                const corners: Array<[number, number]> = [
                  applyAffinePoint(vp.transform, p0x - hx * 0.22, p0y - hy * 0.22),
                  applyAffinePoint(vp.transform, p1x - hx * 0.22, p1y - hy * 0.22),
                  applyAffinePoint(vp.transform, p0x + hx * 1.05, p0y + hy * 1.05),
                  applyAffinePoint(vp.transform, p1x + hx * 1.05, p1y + hy * 1.05),
                ];
                for (const [cx, cy] of corners) {
                  if (cx < minX) minX = cx;
                  if (cy < minY) minY = cy;
                  if (cx > maxX) maxX = cx;
                  if (cy > maxY) maxY = cy;
                }
              }

              if (Number.isFinite(minX) && maxX > minX && maxY > minY) {
                const padX = 2;
                const padY = 1.5;
                const nx = Math.max(0, Math.min(1, (minX - padX) / Math.max(1, vp.width)));
                const ny = Math.max(0, Math.min(1, (minY - padY) / Math.max(1, vp.height)));
                const nw = Math.max(0.012, Math.min(1 - nx, (maxX - minX + padX * 2) / Math.max(1, vp.width)));
                const nh = Math.max(0.01, Math.min(1 - ny, (maxY - minY + padY * 2) / Math.max(1, vp.height)));
                foundBoxes.push({
                  id: `auto_${pNum}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                  pageNum: pNum,
                  x: nx,
                  y: ny,
                  w: nw,
                  h: nh,
                  kind: 'redact',
                });
                pageMatches++;
              }
            }
          }
        } finally {
          page.cleanup();
        }
        if (pageMatches > 0) {
          byPage.push({page: pNum, count: pageMatches});
        }
      }

      setAutoRedactSummary({total: foundBoxes.length, byPage});
      if (foundBoxes.length > 0) {
        setRedactions((prev) => [...prev, ...foundBoxes]);
        setSignToolMode('redact');
        if (byPage[0] && byPage[0].page !== signPageNum) {
          setSignPageNum(byPage[0].page);
        }
        onShowToast?.(
          isTr
            ? `${foundBoxes.length} eşleşme sansür kutusu olarak işaretlendi.`
            : `Marked ${foundBoxes.length} matches for redaction.`
        );
      } else {
        onShowToast?.(
          isTr ? 'Belgede eşleşen metin bulunamadı.' : 'No matching text found in PDF.'
        );
      }
    } catch (err) {
      onShowToast?.(
        err instanceof Error
          ? err.message
          : isTr
            ? 'Otomatik sansür taraması başarısız oldu.'
            : 'Auto-redaction scan failed.'
      );
    } finally {
      setAutoRedactScanning(false);
    }
  };

  // [Roadmap 2 #19] Add Free Text / Date Stamp Overlay
  const handleAddTextStamp = (overrideText?: string, overrideColor?: string, overrideBordered?: boolean) => {
    const txt = (overrideText ?? stampDraftText).trim();
    if (!txt) {
      onShowToast?.(isTr ? 'Damga metni boş olamaz.' : 'Stamp text cannot be empty.');
      return;
    }
    const maxPages = Math.max(1, pdfTotalPages || pages.length);
    const targetPage =
      stampDraftPageMode === 'all'
        ? 0
        : stampDraftPageMode === 'custom'
          ? Math.max(1, Math.min(maxPages, parseInt(stampDraftCustomPage, 10) || 1))
          : signPageNum;
    const newStamp: PdfTextStamp = {
      id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      text: txt,
      pageNum: targetPage,
      x: Math.max(0.02, Math.min(0.85, stampDraftX / 100)),
      y: Math.max(0.02, Math.min(0.9, stampDraftY / 100)),
      fontSize: stampDraftSize,
      color: overrideColor ?? stampDraftColor,
      bordered: overrideBordered ?? stampDraftBordered,
    };
    setTextStamps((prev) => [...prev, newStamp]);
    setSelectedStampId(newStamp.id);
    setSignToolMode('stamp');
    onShowToast?.(isTr ? 'Metin/tarih damgası eklendi.' : 'Text/date stamp added.');
  };

  // [Roadmap 3C] PDF Sanitize action (strips JS, embedded files, metadata)
  const handleSanitizePdf = async () => {
    if (!pdfFile) {
      onShowToast?.(isTr ? 'Önce bir PDF dosyası seçin.' : 'Pick a PDF file first.');
      return;
    }
    setBusy(true);
    try {
      const {bytes, report} = await sanitizePdfBytes(await pdfFile.arrayBuffer());
      setSanitizeReport(report);
      const blob = new Blob([bytes as unknown as BlobPart], {type: 'application/pdf'});
      const stem = pdfFile.name.replace(/\.pdf$/i, '') || 'document';
      onExportBlobs(
        [{blob, name: `${stem}_sanitized.pdf`}],
        isTr ? 'PDF Temizleme (Sanitize)' : 'PDF Sanitize'
      );
      onShowToast?.(
        isTr
          ? `Temizlendi: ${report.jsActionsRemoved} JS, ${report.embeddedFilesRemoved} ek, ${report.metadataCleared.length} üstveri`
          : `Sanitized: ${report.jsActionsRemoved} JS, ${report.embeddedFilesRemoved} attachments, ${report.metadataCleared.length} metadata fields`
      );
    } catch (err) {
      onShowToast?.(
        err instanceof Error
          ? err.message
          : isTr
            ? 'PDF temizleme başarısız oldu.'
            : 'PDF sanitize failed.'
      );
    } finally {
      setBusy(false);
    }
  };

  // ---- PDF Sign / Visual Redact / Stamps / Watermark / Protect Export ----
  const handleSaveSignedPdf = async () => {
    if (!pdfFile) return;
    setBusy(true);
    try {
      const doc = await PDFDocument.load(await pdfFile.arrayBuffer(), {ignoreEncryption: true});
      const sigSourceUrl =
        hasSigStroke && sigDataUrl
          ? sigDataUrl
          : hasSigStroke && sigCanvasRef.current
            ? sigCanvasRef.current.toDataURL('image/png')
            : null;
      const sigImg = sigSourceUrl ? await doc.embedPng(sigSourceUrl) : null;
      let wmFont: Awaited<ReturnType<typeof doc.embedFont>> | null = null;
      let wmUsesUnicodeFont = false;
      let asciiFallback: ((value: string) => string) | null = null;
      const needsTextFont = (wmEnabled && wmText.trim()) || textStamps.length > 0;
      if (needsTextFont) {
        const {loadBundledUnicodeTtf, toAsciiSafePdfText} = await loadPdfProExtras();
        asciiFallback = toAsciiSafePdfText;
        const ttfBytes = await loadBundledUnicodeTtf();
        if (ttfBytes) {
          try {
            doc.registerFontkit(await loadFontkit());
            wmFont = await doc.embedFont(ttfBytes, {subset: false});
            wmUsesUnicodeFont = true;
          } catch {
            wmFont = null;
          }
        }
        if (!wmFont) {
          wmFont = await doc.embedFont(StandardFonts.HelveticaBold);
          wmUsesUnicodeFont = false;
        }
      }

      // [Roadmap 2 #19] Pre-embed stamp PNGs for bordered stamps or non-WinAnsi (Turkish) characters
      const stampPngCache = new Map<
        string,
        {img: Awaited<ReturnType<typeof doc.embedPng>>; widthPt: number; heightPt: number}
      >();
      for (const st of textStamps) {
        const hasNonAscii = /[^\x20-\x7E]/.test(st.text);
        if (st.bordered || (hasNonAscii && !wmUsesUnicodeFont)) {
          const rendered = renderTextStampToPng(st.text, st.fontSize, st.color, st.bordered);
          if (rendered) {
            const embedded = await doc.embedPng(rendered.dataUrl);
            stampPngCache.set(st.id, {
              img: embedded,
              widthPt: rendered.widthPt,
              heightPt: rendered.heightPt,
            });
          }
        }
      }

      const pageCount = doc.getPageCount();

      for (let p = 0; p < pageCount; p++) {
        const pageNumber = p + 1;
        const pg = doc.getPage(p);
        const crop = pg.getCropBox();
        const rotAngle = ((pg.getRotation().angle % 360) + 360) % 360;
        const visW = rotAngle === 90 || rotAngle === 270 ? crop.height : crop.width;
        const visH = rotAngle === 90 || rotAngle === 270 ? crop.width : crop.height;

        // Convert normalized [0..1] top-left visual box into pdf-lib unrotated user-space crop rect
        const toPdfRect = (vx: number, vy: number, vw: number, vh: number) => {
          if (rotAngle === 90) {
            return {
              x: crop.x + vy * crop.width,
              y: crop.y + vx * crop.height,
              w: vh * crop.width,
              h: vw * crop.height,
            };
          }
          if (rotAngle === 180) {
            return {
              x: crop.x + (1 - vx - vw) * crop.width,
              y: crop.y + vy * crop.height,
              w: vw * crop.width,
              h: vh * crop.height,
            };
          }
          if (rotAngle === 270) {
            return {
              x: crop.x + (1 - vy - vh) * crop.width,
              y: crop.y + (1 - vx - vw) * crop.height,
              w: vh * crop.width,
              h: vw * crop.height,
            };
          }
          return {
            x: crop.x + vx * crop.width,
            y: crop.y + crop.height - (vy + vh) * crop.height,
            w: vw * crop.width,
            h: vh * crop.height,
          };
        };

        const drawRotatedImage = (
          img: Awaited<ReturnType<typeof doc.embedPng>>,
          r: {x: number; y: number; w: number; h: number}
        ) => {
          if (rotAngle === 90) {
            pg.drawImage(img, {
              x: r.x + r.w,
              y: r.y,
              width: r.h,
              height: r.w,
              rotate: degrees(90),
            });
          } else if (rotAngle === 180) {
            pg.drawImage(img, {
              x: r.x + r.w,
              y: r.y + r.h,
              width: r.w,
              height: r.h,
              rotate: degrees(180),
            });
          } else if (rotAngle === 270) {
            pg.drawImage(img, {
              x: r.x,
              y: r.y + r.h,
              width: r.h,
              height: r.w,
              rotate: degrees(270),
            });
          } else {
            pg.drawImage(img, {
              x: r.x,
              y: r.y,
              width: r.w,
              height: r.h,
            });
          }
        };

        // 1. Per-page visual black redaction or yellow highlight rectangles
        const boxesForPage = redactions.filter((b) => b.pageNum === pageNumber);
        for (const box of boxesForPage) {
          const r = toPdfRect(box.x, box.y, box.w, box.h);
          if (box.kind === 'highlight') {
            pg.drawRectangle({
              x: r.x,
              y: r.y,
              width: r.w,
              height: r.h,
              color: rgb(1, 0.92, 0.25),
              opacity: 0.42,
            });
          } else {
            pg.drawRectangle({
              x: r.x,
              y: r.y,
              width: r.w,
              height: r.h,
              color: rgb(0, 0, 0),
            });
          }
        }

        // 2. Signature PNG on target page(s) with rotation-aware drawImage
        if (sigImg && (sigScope === 'all' || sigPageNum === pageNumber)) {
          const pageAspect = visW / Math.max(1, visH);
          const normH = (sigOverlay.w / Math.max(0.2, sigOverlay.aspect)) * pageAspect;
          const clampedY = Math.min(Math.max(0, sigOverlay.y), Math.max(0, 1 - normH));
          const r = toPdfRect(sigOverlay.x, clampedY, sigOverlay.w, normH);
          drawRotatedImage(sigImg, r);
        }

        // 2b. [Roadmap 2 #19] Free Text / Date Stamp Overlays (works on ANY PDF, Turkish-safe)
        const stampsForPage = textStamps.filter((st) => st.pageNum === 0 || st.pageNum === pageNumber);
        for (const st of stampsForPage) {
          const cachedPng = stampPngCache.get(st.id);
          if (cachedPng) {
            const normW = Math.min(0.92, cachedPng.widthPt / Math.max(1, visW));
            const normH = Math.min(0.45, cachedPng.heightPt / Math.max(1, visH));
            const clampedX = Math.max(0, Math.min(1 - normW, st.x));
            const clampedY = Math.max(0, Math.min(1 - normH, st.y));
            const r = toPdfRect(clampedX, clampedY, normW, normH);
            drawRotatedImage(cachedPng.img, r);
          } else if (wmFont) {
            const textStr = wmUsesUnicodeFont
              ? st.text
              : asciiFallback
                ? asciiFallback(st.text)
                : st.text;
            const normW = Math.min(0.9, (wmFont.widthOfTextAtSize(textStr, st.fontSize) + 4) / Math.max(1, visW));
            const normH = Math.min(0.3, (st.fontSize * 1.2) / Math.max(1, visH));
            const r = toPdfRect(
              Math.max(0, Math.min(1 - normW, st.x)),
              Math.max(0, Math.min(1 - normH, st.y)),
              normW,
              normH
            );
            const baselineOffset = st.fontSize * 0.15;
            let textX = r.x;
            let textY = r.y + baselineOffset;
            if (rotAngle === 90) {
              textX = r.x + r.w - baselineOffset;
              textY = r.y;
            } else if (rotAngle === 180) {
              textX = r.x + r.w;
              textY = r.y + r.h - baselineOffset;
            } else if (rotAngle === 270) {
              textX = r.x + baselineOffset;
              textY = r.y + r.h;
            }
            pg.drawText(textStr, {
              x: textX,
              y: textY,
              size: st.fontSize,
              font: wmFont,
              color: hexToPdfRgb(st.color),
              rotate: rotAngle ? degrees(rotAngle) : undefined,
            });
          }
        }

        // 3. Optional text watermark on active page or all pages
        if (wmFont && wmEnabled && wmText.trim() && (wmScope === 'all' || wmPageNum === pageNumber)) {
          const fontSize = Math.max(8, wmOverlay.sizePct * visW);
          const trimmedWm = wmText.trim();
          const text = wmUsesUnicodeFont
            ? trimmedWm
            : asciiFallback
              ? asciiFallback(trimmedWm)
              : trimmedWm;
          const textW = wmFont.widthOfTextAtSize(text, fontSize);
          const totalDeg = (rotAngle + (wmOverlay.diagonal ? 30 : 0)) % 360;
          const angleRad = (totalDeg * Math.PI) / 180;

          let centerPdfX = crop.x + wmOverlay.cx * crop.width;
          let centerPdfY = crop.y + (1 - wmOverlay.cy) * crop.height;
          if (rotAngle === 90) {
            centerPdfX = crop.x + wmOverlay.cy * crop.width;
            centerPdfY = crop.y + wmOverlay.cx * crop.height;
          } else if (rotAngle === 180) {
            centerPdfX = crop.x + (1 - wmOverlay.cx) * crop.width;
            centerPdfY = crop.y + wmOverlay.cy * crop.height;
          } else if (rotAngle === 270) {
            centerPdfX = crop.x + (1 - wmOverlay.cy) * crop.width;
            centerPdfY = crop.y + (1 - wmOverlay.cx) * crop.height;
          }

          const halfW = textW / 2;
          const halfH = fontSize * 0.35;
          const x = centerPdfX - (halfW * Math.cos(angleRad) - halfH * Math.sin(angleRad));
          const y = centerPdfY - (halfW * Math.sin(angleRad) + halfH * Math.cos(angleRad));

          pg.drawText(text, {
            x,
            y,
            size: fontSize,
            font: wmFont,
            color: hexToPdfRgb(wmOverlay.color),
            opacity: Math.max(0.08, Math.min(1, wmOverlay.opacity)),
            rotate: degrees(totalDeg),
          });
        }
      }

      // Write standard PDF Subject metadata if provided
      if (subjectNote.trim()) {
        doc.setSubject(subjectNote.trim());
      }

      const redactedPageNums = new Set(
        redactions.filter((b) => b.kind !== 'highlight').map((b) => b.pageNum)
      );

      let bytes: Uint8Array;
      if (redactedPageNums.size > 0 && flattenRedactedPages) {
        // Destructive redaction: rasterize redacted pages so underlying text/glyphs are permanently removed
        const intermediateBytes = await doc.save();
        await ensurePdfWorker();
        const loadingTask = pdfjsLib.getDocument({data: new Uint8Array(intermediateBytes)});
        const renderedPdf = await loadingTask.promise;
        const finalDoc = await PDFDocument.create();
        try {
          for (let i = 0; i < renderedPdf.numPages; i++) {
            const pNum = i + 1;
            if (!redactedPageNums.has(pNum)) {
              const [copied] = await finalDoc.copyPages(doc, [i]);
              finalDoc.addPage(copied);
              continue;
            }
            const rPage = await renderedPdf.getPage(pNum);
            const vp1 = rPage.getViewport({scale: 1});
            const scale = 2;
            const vp = rPage.getViewport({scale});
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(vp.width));
            canvas.height = Math.max(1, Math.round(vp.height));
            const ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('Canvas 2D context unavailable for redaction');
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            await rPage.render({canvasContext: ctx, viewport: vp, canvas}).promise;
            rPage.cleanup();
            const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.92);
            const jpegRes = await fetch(jpegDataUrl);
            const jpegBuf = await jpegRes.arrayBuffer();
            const embeddedImg = await finalDoc.embedJpg(jpegBuf);
            const flatPage = finalDoc.addPage([vp1.width, vp1.height]);
            flatPage.drawImage(embeddedImg, {
              x: 0,
              y: 0,
              width: vp1.width,
              height: vp1.height,
            });
            canvas.width = 0;
            canvas.height = 0;
          }
        } finally {
          await loadingTask.destroy();
        }
        if (subjectNote.trim()) {
          finalDoc.setSubject(subjectNote.trim());
        }
        bytes = await finalDoc.save();
      } else {
        bytes = await doc.save();
      }

      const blob = new Blob([bytes as unknown as BlobPart], {type: 'application/pdf'});
      const stem = pdfFile.name.replace(/\.pdf$/i, '');
      onExportBlobs(
        [{blob, name: `${stem}_signed.pdf`}],
        isTr ? 'PDF İmza & Sansürleme' : 'PDF Sign & Redact'
      );
      onClose();
    } catch (err) {
      onShowToast?.(
        err instanceof Error
          ? err.message
          : isTr
            ? 'PDF dışa aktarılırken hata oluştu.'
            : 'Failed to export PDF.'
      );
    } finally {
      setBusy(false);
    }
  };

  // Signature canvas pointer handlers
  const getSigPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * e.currentTarget.width,
      y: ((e.clientY - rect.top) / rect.height) * e.currentTarget.height,
    };
  };

  // ---- Archive Explorer Helpers ----
  const filteredZipEntries = useMemo(() => {
    const q = zipSearch.trim().toLowerCase();
    return zipEntries.filter((e) => !e.dir && (!q || e.path.toLowerCase().includes(q)));
  }, [zipEntries, zipSearch]);

  // [Roadmap 2 #19] Folder tree grouping for Archive Explorer
  const groupedZipFolders = useMemo(() => {
    const map = new Map<string, {folder: string; entries: ZipEntryRow[]; totalSize: number}>();
    for (const row of filteredZipEntries) {
      const slashIdx = row.path.lastIndexOf('/');
      const folder = slashIdx >= 0 ? row.path.slice(0, slashIdx + 1) : '';
      const existing = map.get(folder);
      if (existing) {
        existing.entries.push(row);
        existing.totalSize += row.size;
      } else {
        map.set(folder, {folder, entries: [row], totalSize: row.size});
      }
    }
    return Array.from(map.values()).sort((a, b) => a.folder.localeCompare(b.folder));
  }, [filteredZipEntries]);

  const allFilteredZipSelected = useMemo(
    () => filteredZipEntries.length > 0 && filteredZipEntries.every((e) => e.selected),
    [filteredZipEntries]
  );

  const handleToggleSelectAllZip = () => {
    if (filteredZipEntries.length === 0) return;
    const targetPaths = new Set(filteredZipEntries.map((e) => e.path));
    const nextVal = !allFilteredZipSelected;
    setZipEntries((prev) => prev.map((r) => (targetPaths.has(r.path) ? {...r, selected: nextVal} : r)));
  };

  const handleSaveAsSevenZip = async () => {
    if (!zipObj) return;
    setBusy(true);
    try {
      const filesToPack: Array<{name: string; bytes: Uint8Array}> = [];
      for (const row of zipEntries) {
        if (row.dir) continue;
        const entry = zipObj.file(row.path);
        if (!entry) continue;
        const bytes = await entry.async('uint8array');
        filesToPack.push({name: row.path, bytes});
      }
      if (filesToPack.length === 0) return;
      const {createSevenZipArchive} = await import('../engine/archiveExtras');
      const outBytes = await createSevenZipArchive(filesToPack);
      const ab = outBytes.buffer.slice(outBytes.byteOffset, outBytes.byteOffset + outBytes.byteLength) as ArrayBuffer;
      const base = (zipFile?.name || 'morph-archive').replace(/\.(zip|rar|7z)$/i, '');
      onExportBlobs([{blob: new Blob([ab], {type: 'application/x-7z-compressed'}), name: `${base}.7z`}], '7z Arşiv');
      onClose();
    } catch (err) {
      onShowToast?.(err instanceof Error ? err.message : isTr ? '7z arşivi oluşturulamadı.' : 'Failed to create 7z archive.');
    } finally {
      setBusy(false);
    }
  };

  const handleExtractSelectedZip = async () => {
    if (!zipObj) {
      if (zipEncryptedWarning.hasEncrypted) {
        onShowToast?.(
          isTr
            ? 'Şifreli ZIP dosyaları tarayıcıda doğrudan çıkarılamaz.'
            : 'Password-protected ZIP entries cannot be extracted directly in browser.'
        );
      }
      return;
    }
    const chosen = zipEntries.filter((e) => e.selected && !e.dir);
    if (chosen.length === 0) return;
    if (chosen.some((c) => c.encrypted)) {
      onShowToast?.(
        isTr
          ? 'Seçili şifreli ZIP girdileri parolasız çıkarılamaz.'
          : 'Selected encrypted ZIP entries cannot be extracted without decryption.'
      );
      return;
    }
    setBusy(true);
    try {
      const outputs: Array<{blob: Blob; name: string}> = [];
      for (const row of chosen) {
        const entry = zipObj.file(row.path);
        if (!entry) continue;
        const blob = await entry.async('blob');
        outputs.push({blob, name: row.path.split('/').pop() || row.path});
      }
      if (outputs.length > 0) {
        onExportBlobs(outputs, isTr ? 'Akıllı Arşiv Gezgini' : 'Archive Explorer');
        onClose();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const isEnc = /encrypt|password|unsupported/i.test(msg);
      onShowToast?.(
        isEnc
          ? isTr
            ? 'Bu ZIP girdisi şifreli olduğu için çıkarılamadı.'
            : 'Cannot extract encrypted ZIP entry.'
          : msg || (isTr ? 'Arşiv dosyaları çıkarılamadı.' : 'Failed to extract archive entries.')
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePreviewZipEntry = async (path: string) => {
    const meta = zipEntries.find((r) => r.path === path);
    if (meta?.encrypted || !zipObj) {
      onShowToast?.(
        isTr
          ? 'Şifreli ZIP dosyaları önizlenemez.'
          : 'Encrypted ZIP entries cannot be previewed.'
      );
      return;
    }
    const entry = zipObj.file(path);
    if (!entry) return;
    clearZipPreview();
    try {
      if (/\.(png|jpg|jpeg|webp|gif|svg)$/i.test(path)) {
        const blob = await entry.async('blob');
        const url = URL.createObjectURL(blob);
        zipPreviewUrlRef.current = url;
        setZipPreview({name: path, kind: 'image', content: url, isObjectUrl: true});
      } else if (/\.pdf$/i.test(path)) {
        const raw = await entry.async('arraybuffer');
        const blob = new Blob([raw], {type: 'application/pdf'});
        setZipPreview({name: path, kind: 'pdf', content: '', blob, size: blob.size});
      } else if (/\.(mp3|wav|ogg|m4a|aac|flac|opus)$/i.test(path)) {
        const raw = await entry.async('arraybuffer');
        const ext = path.split('.').pop()?.toLowerCase() ?? 'mp3';
        const mime = ext === 'mp3' ? 'audio/mpeg' : ext === 'm4a' ? 'audio/mp4' : `audio/${ext}`;
        const url = URL.createObjectURL(new Blob([raw], {type: mime}));
        zipPreviewUrlRef.current = url;
        setZipPreview({name: path, kind: 'audio', content: url, isObjectUrl: true});
      } else if (/\.(mp4|webm|mov|mkv|m4v|avi)$/i.test(path)) {
        const raw = await entry.async('arraybuffer');
        const ext = path.split('.').pop()?.toLowerCase() ?? 'mp4';
        const mime = ext === 'mov' ? 'video/quicktime' : `video/${ext === 'm4v' ? 'mp4' : ext}`;
        const url = URL.createObjectURL(new Blob([raw], {type: mime}));
        zipPreviewUrlRef.current = url;
        setZipPreview({name: path, kind: 'video', content: url, isObjectUrl: true});
      } else if (/\.(apk|zip|rar|7z|gz|tar|exe|dll|so|bin|wasm|class|dex|ttf|otf|woff|woff2|docx|xlsx|pptx|odt|ods|odp|morph)$/i.test(path)) {
        const blob = await entry.async('blob');
        setZipPreview({name: path, kind: 'binary', content: '', blob, size: blob.size});
      } else {
        const bytes = await entry.async('uint8array');
        // Guard against non-UTF8 / binary blobs masquerading with unknown extension
        let nullCount = 0;
        const sampleLen = Math.min(bytes.length, 512);
        for (let i = 0; i < sampleLen; i++) {
          if (bytes[i] === 0) nullCount++;
        }
        if (nullCount > 2) {
          const blob = new Blob([new Uint8Array(bytes)]);
          setZipPreview({name: path, kind: 'binary', content: '', blob, size: blob.size});
        } else {
          const text = new TextDecoder('utf-8', {fatal: false}).decode(bytes.slice(0, 24000));
          setZipPreview({name: path, kind: 'text', content: text.slice(0, 12000)});
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const isEnc = /encrypt|password|unsupported/i.test(msg);
      onShowToast?.(
        isEnc
          ? isTr
            ? 'Bu dosya şifreli olduğu için önizlenemedi.'
            : 'Encrypted file cannot be previewed.'
          : msg || (isTr ? 'Dosya önizlenemedi.' : 'Failed to preview file.')
      );
    }
  };

  const handleAddFilesToZip = async (fileList: FileList) => {
    const baseZip = zipObj ?? new JSZip();
    for (const f of Array.from(fileList)) {
      baseZip.file(f.name, f);
    }
    setZipObj(baseZip);
    setZipEncryptedWarning((prev) => ({...prev, loadBlocked: false}));
    const rows: ZipEntryRow[] = [];
    baseZip.forEach((relPath, entry) => {
      const internal = entry as unknown as {_data?: {uncompressedSize?: number}};
      rows.push({
        path: relPath,
        dir: entry.dir,
        size: internal._data?.uncompressedSize ?? 0,
        selected: false,
      });
    });
    setZipEntries(rows.sort((a, b) => a.path.localeCompare(b.path)));
    onShowToast?.(isTr ? `${fileList.length} dosya arşive eklendi` : `Added ${fileList.length} files to archive`);
  };

  const handleSaveModifiedZip = async () => {
    if (!zipObj) return;
    setBusy(true);
    try {
      const blob = await zipObj.generateAsync({type: 'blob', compression: 'DEFLATE'});
      const name = zipFile ? zipFile.name.replace(/\.zip$/i, '_updated.zip') : 'morph-archive.zip';
      onExportBlobs([{blob, name}], isTr ? 'Arşiv Düzenleyici' : 'Archive Editor');
      onClose();
    } catch (err) {
      onShowToast?.(
        err instanceof Error
          ? err.message
          : isTr
            ? 'Güncel ZIP arşivi kaydedilemedi.'
            : 'Failed to save updated ZIP archive.'
      );
    } finally {
      setBusy(false);
    }
  };

  // ---- Pipeline Runner ----
  const handleRunPipeline = async (pipe: ExtendedMorphPipeline) => {
    if (studioFiles.length === 0) {
      onShowToast?.(
        isTr
          ? 'Önce Stüdyo’ya en az 1 dosya ekleyin.'
          : 'Add at least 1 file to Studio first.'
      );
      return;
    }
    setBusy(true);
    try {
      const results = await executeExtendedPipeline(studioFiles, pipe);
      onExportBlobs(
        results.map((r) => ({blob: r.blob, name: r.name})),
        pipe.name
      );
      onClose();
    } catch (err) {
      onShowToast?.(
        err instanceof Error
          ? err.message
          : isTr
            ? 'Otomasyon tarifi çalıştırılamadı.'
            : 'Automation pipeline failed.'
      );
    } finally {
      setBusy(false);
    }
  };

  // ---- [P-02 / P-04] PDF -> Markdown, Blank-Page Remover & Split by Target Size (MB) ----
  const handleExportPdfMarkdown = async () => {
    if (!pdfFile || busy) return;
    setBusy(true);
    try {
      const {convertDocumentToMarkdown} = await import('../engine/officeOps');
      const res = await convertDocumentToMarkdown(pdfFile, pdfFile.name);
      onExportBlobs([{blob: res.blob, name: res.fileName}], isTr ? 'PDF → Markdown (.md)' : 'PDF to Markdown (.md)');
      onShowToast?.(isTr ? 'Markdown (.md) oluşturuldu' : 'Markdown (.md) exported');
    } catch (err) {
      onShowToast?.(
        err instanceof Error
          ? err.message
          : isTr
            ? 'Markdown dışa aktarılamadı.'
            : 'Failed to export Markdown.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveBlankPages = async () => {
    if (!pdfFile || busy) return;
    setBusy(true);
    try {
      const {removeBlankPdfPages} = await import('../engine/pdfPostProcess');
      const res = await removeBlankPdfPages(pdfFile);
      if (res.removedPages.length === 0) {
        onShowToast?.(isTr ? 'Boş sayfa bulunamadı.' : 'No blank pages detected.');
        return;
      }
      const stem = pdfFile.name.replace(/\.pdf$/i, '') || 'document';
      onExportBlobs(
        [{blob: res.blob, name: `${stem}_temiz.pdf`}],
        isTr ? 'Boş Sayfa Temizle' : 'Remove Blank Pages'
      );
      onShowToast?.(
        isTr
          ? `${res.removedPages.length} boş sayfa kaldırıldı (${res.keptCount} sayfa kaldı).`
          : `Removed ${res.removedPages.length} blank page(s) (${res.keptCount} kept).`
      );
    } catch (err) {
      onShowToast?.(
        err instanceof Error
          ? err.message
          : isTr
            ? 'Boş sayfalar temizlenemedi.'
            : 'Could not remove blank pages.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSplitPdfBySize = async () => {
    if (!pdfFile || busy) return;
    setBusy(true);
    try {
      const {splitPdfByTargetSizeMb} = await import('../engine/pdfOps');
      const parts = await splitPdfByTargetSizeMb(pdfFile, targetSplitMb, pdfFile.name);
      onExportBlobs(
        parts.map((p) => ({blob: p.blob, name: p.name})),
        isTr ? `PDF Böl (${targetSplitMb} MB)` : `Split PDF (${targetSplitMb} MB)`
      );
      onShowToast?.(
        isTr
          ? `PDF ${parts.length} parçaya bölündü (≤ ${targetSplitMb} MB).`
          : `Split PDF into ${parts.length} part(s) (≤ ${targetSplitMb} MB).`
      );
    } catch (err) {
      onShowToast?.(
        err instanceof Error
          ? err.message
          : isTr
            ? 'PDF boyuta göre bölünemedi.'
            : 'Could not split PDF by size.'
      );
    } finally {
      setBusy(false);
    }
  };

  // ---- PDF Security Encrypt / Unlock ----
  const handleRunPdfSecurity = async () => {
    if (!pdfFile) {
      onShowToast?.(isTr ? 'Önce bir PDF dosyası seçin.' : 'Pick a PDF file first.');
      return;
    }
    if (secMode === 'sanitize') {
      await handleSanitizePdf();
      return;
    }
    if (!secPassword) {
      onShowToast?.(isTr ? 'Lütfen parola girin.' : 'Please enter a password.');
      return;
    }
    setBusy(true);
    try {
      const stem = pdfFile.name.replace(/\.pdf$/i, '') || 'document';
      const {encryptPdfWithPassword, unlockPdfWithPassword} = await loadPdfProExtras();
      if (secMode === 'encrypt') {
        const outBlob = await encryptPdfWithPassword(pdfFile, {
          userPassword: secPassword,
          ownerPassword: secOwnerPassword.trim() || undefined,
          allowPrinting: secAllowPrint,
          allowCopying: secAllowCopy,
          allowModifying: secAllowModify,
        });
        onExportBlobs(
          [{blob: outBlob, name: `${stem}_sifreli.pdf`}],
          isTr ? 'PDF Şifreleme (AES-256)' : 'PDF Encryption (AES-256)'
        );
      } else {
        const outBlob = await unlockPdfWithPassword(pdfFile, secPassword);
        onExportBlobs(
          [{blob: outBlob, name: `${stem}_kilitsiz.pdf`}],
          isTr ? 'PDF Kilit Açma' : 'PDF Unlock'
        );
      }
      setSecPassword('');
      setSecOwnerPassword('');
      onClose();
    } catch (err) {
      onShowToast?.(
        err instanceof Error
          ? err.message
          : isTr
            ? 'PDF güvenlik işlemi başarısız oldu.'
            : 'PDF security operation failed.'
      );
    } finally {
      setBusy(false);
    }
  };

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const isTopModalActive = open && !showAdvTools && !directEditSession && readerPage === null;
  useModalFocusTrap(dialogRef, isTopModalActive);

  useEffect(() => {
    if (!isTopModalActive) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isTopModalActive, onClose]);

  if (!open) return null;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={isTr ? 'PDF ve Arşiv Stüdyosu' : 'PDF and Archive Studio'}
      tabIndex={-1}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 px-safe sm:p-5 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex h-[100dvh] w-full max-w-3xl flex-col overflow-hidden bg-[var(--surface)] shadow-2xl sm:h-auto sm:max-h-[92dvh] sm:rounded-3xl sm:border sm:border-[var(--line)]"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={pdfInputRef}
          type="file"
          accept=".pdf,application/pdf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) setPdfFile(f);
            e.target.value = '';
          }}
        />
        {/* [Roadmap 2 #19] Merge another PDF & PNG signature upload inputs */}
        <input
          ref={mergePdfInputRef}
          type="file"
          accept=".pdf,application/pdf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleMergeAnotherPdf(f);
            e.target.value = '';
          }}
        />
        <input
          ref={sigPngInputRef}
          type="file"
          accept="image/png,image/webp,image/jpeg"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleUploadPngSignature(f);
            e.target.value = '';
          }}
        />
        <input
          ref={zipInputRef}
          type="file"
          accept=".zip,.rar,.7z,.tar,.tgz,.gz,application/zip,application/x-rar-compressed,application/x-7z-compressed,application/x-tar,application/gzip"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) {
              setArchivePassword('');
              setArchiveNeedsPassword(false);
              setZipFile(f);
            }
            e.target.value = '';
          }}
        />
        <input
          ref={zipAddFileRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) void handleAddFilesToZip(e.target.files);
            e.target.value = '';
          }}
        />

        {/* Header */}
        <div className="flex items-center justify-between gap-2.5 border-b border-[var(--line)] px-4 pt-[calc(var(--morph-safe-top)+0.65rem)] pb-3 sm:py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)]/15 text-[var(--accent-text)]">
              <FileText className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold leading-tight text-[var(--ink)]">
                {isTr ? 'PDF & Arşiv Stüdyosu' : 'PDF & Archive Studio'}
              </h2>
              <p className="text-[11px] leading-snug text-[var(--muted)]">
                {isTr
                  ? 'Sayfa düzenleme, imza, sansür, ZIP ve otomasyon'
                  : 'Page editor, sign, redact, ZIP explorer & recipes'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isTr ? 'Kapat' : 'Close'}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-5 gap-1 border-b border-[var(--line)] bg-[var(--inset)] p-1.5">
          {(
            [
              {id: 'pdf_organize' as const, icon: FileText, tr: 'Sayfa', en: 'Pages'},
              {id: 'pdf_sign' as const, icon: PenTool, tr: 'İmza', en: 'Sign'},
              {id: 'pdf_security' as const, icon: Lock, tr: 'Kilit', en: 'Lock'},
              {id: 'archive' as const, icon: FolderArchive, tr: 'Arşiv', en: 'Archive'},
              {id: 'pipeline' as const, icon: Workflow, tr: 'Tarif', en: 'Recipes'},
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[9.5px] font-bold break-normal transition-colors sm:flex-row sm:gap-1.5 sm:px-2 sm:text-xs ${
                  active ? 'morph-accent-btn shadow-sm' : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="break-normal">{isTr ? item.tr : item.en}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 pb-[calc(var(--morph-safe-bottom)+1rem)]">
          {/* ==================== TAB 1: VISUAL PDF PAGE ORGANIZER ==================== */}
          {tab === 'pdf_organize' && (
            <div className="space-y-3">
              {pdfFile && pdfClass && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-1.5 text-[11px]">
                  <span
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-extrabold ${
                      pdfClass.kind === 'text'
                        ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-800 dark:text-emerald-200'
                        : pdfClass.kind === 'scanned'
                          ? 'border-amber-500/45 bg-amber-500/15 text-amber-900 dark:text-amber-200'
                          : 'border-sky-500/40 bg-sky-500/12 text-sky-900 dark:text-sky-200'
                    }`}
                  >
                    {pdfClass.kind === 'text'
                      ? isTr
                        ? 'Metin PDF'
                        : 'Text PDF'
                      : pdfClass.kind === 'scanned'
                        ? isTr
                          ? 'Taranmış PDF · OCR önerilir'
                          : 'Scanned PDF · OCR recommended'
                        : isTr
                          ? 'Hibrit PDF'
                          : 'Hybrid PDF'}
                  </span>
                  <span className="text-[var(--muted)]">
                    {isTr
                      ? `${pdfClass.totalPages} sayfa · ort. ${pdfClass.avgCharsPerPage} karakter/sayfa`
                      : `${pdfClass.totalPages} page(s) · avg ${pdfClass.avgCharsPerPage} chars/page`}
                    {pdfClass.kind === 'hybrid'
                      ? isTr
                        ? ` · ${pdfClass.textPages} metin / ${pdfClass.scannedPages} taranmış`
                        : ` · ${pdfClass.textPages} text / ${pdfClass.scannedPages} scanned`
                      : ''}
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => pdfInputRef.current?.click()}
                  className="flex min-h-[38px] min-w-0 max-w-full items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-1.5 text-xs font-bold text-[var(--ink)] hover:border-[var(--accent)]"
                >
                  <Upload className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                  <span className="truncate">{pdfFile ? pdfFile.name : isTr ? 'PDF Dosyası Seç' : 'Pick PDF File'}</span>
                </button>
                <div className="flex flex-wrap items-center gap-1.5">
                  {pdfFile && (
                    <>
                      <button
                        type="button"
                        onClick={() => setReaderPage(1)}
                        className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-bold text-[var(--ink)] hover:border-[var(--accent)]"
                      >
                        <Eye className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                        <span>{isTr ? 'Tam Görüntüle' : 'Full View'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!pdfFile) return;
                          try {
                            await ensurePdfWorker();
                            const bytes = new Uint8Array(await pdfFile.arrayBuffer());
                            const loadingTask = pdfjsLib.getDocument({data: bytes.slice()});
                            try {
                              const doc = await loadingTask.promise;
                              setDirectEditSession({
                                pdfDoc: doc,
                                loadingTask,
                                sourceBytes: bytes,
                                totalPages: doc.numPages,
                              });
                            } catch (loadErr) {
                              loadingTask.destroy().catch(() => {});
                              throw loadErr;
                            }
                          } catch {
                            onShowToast?.(isTr ? 'PDF metin düzenleyici açılamadı' : 'Could not open PDF text editor');
                          }
                        }}
                        className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-bold text-[var(--ink)] hover:border-[var(--accent)]"
                      >
                        <Pencil className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                        <span>{isTr ? 'Metni Düzenle' : 'Edit Text'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowAdvTools(true)}
                        className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-bold text-[var(--ink)] hover:border-[var(--accent)]"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                        <span>{isTr ? 'Bates / Üstveri' : 'Bates / Meta'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleExportPdfMarkdown()}
                        className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-bold text-[var(--accent-text)] hover:border-[var(--accent)] disabled:opacity-45"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Markdown (.md)</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setAddPageNumbers((v) => !v)}
                    className={`flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold ${
                      addPageNumbers
                        ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                    }`}
                  >
                    <Check className={`h-3.5 w-3.5 ${addPageNumbers ? 'opacity-100' : 'opacity-25'}`} />
                    <span>{isTr ? 'Sayfa Numarası' : 'Page Numbers'}</span>
                  </button>
                </div>
              </div>

              {pdfLoading && (
                <div className="flex items-center justify-center gap-2 py-10 text-xs text-[var(--muted)]">
                  <Loader2 className="h-5 w-5 animate-spin text-[var(--accent-text)]" />
                  <span>{isTr ? 'PDF sayfaları önizleniyor...' : 'Rendering PDF thumbnails...'}</span>
                </div>
              )}

              {!pdfFile && !pdfLoading && (
                <button
                  type="button"
                  onClick={() => pdfInputRef.current?.click()}
                  className="flex w-full flex-col items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-[var(--line)] bg-[var(--inset)] py-12 text-center hover:border-[var(--accent)]"
                >
                  <FileText className="h-8 w-8 text-[var(--accent-text)]" />
                  <p className="text-sm font-bold text-[var(--ink)]">
                    {isTr ? 'Sayfaları Sıralamak / Döndürmek İçin PDF Seç' : 'Pick a PDF to Reorder / Rotate / Delete Pages'}
                  </p>
                </button>
              )}

              {pages.length > 0 && !pdfLoading && (
                <>
                  {/* [Roadmap 2 #19] >60 page thumbnail cap notice banner */}
                  {pdfTotalPages > 60 && (
                    <div className="flex items-start gap-2 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-2.5 text-[11px] leading-snug text-amber-700 dark:text-amber-300">
                      <Info className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>
                        {isTr
                          ? `Bu PDF ${pdfTotalPages} sayfa içeriyor. Performans için ilk 60 sayfanın küçük resmi oluşturuldu; tüm ${pdfTotalPages} sayfa listede korunur, sıralanabilir ve dışa aktarılır.`
                          : `This PDF has ${pdfTotalPages} pages. Previews are capped at the first 60 pages for performance; all ${pdfTotalPages} pages remain included, editable, and exported.`}
                      </span>
                    </div>
                  )}

                  {/* [Roadmap 2 #19] Organizer Batch Action Toolbar */}
                  <div className="space-y-2 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setPages((prev) => [...prev].reverse());
                          onShowToast?.(isTr ? 'Sayfa sırası ters çevrildi' : 'Page order reversed');
                        }}
                        className="flex min-h-[36px] items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-bold text-[var(--ink)] hover:border-[var(--accent)]"
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                        <span>{isTr ? 'Ters Çevir' : 'Reverse'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleInsertBlankPage}
                        className="flex min-h-[36px] items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-bold text-[var(--ink)] hover:border-[var(--accent)]"
                      >
                        <FilePlus2 className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                        <span>{isTr ? 'Boş Sayfa Ekle' : 'Blank Page'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => mergePdfInputRef.current?.click()}
                        className="flex min-h-[36px] items-center gap-1 rounded-xl border border-[var(--accent)]/45 bg-[var(--accent)]/12 px-2.5 text-[11px] font-bold text-[var(--accent-text)] disabled:opacity-40"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{isTr ? 'Başka PDF Ekle' : 'Merge PDF'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRemoveBlankPages()}
                        className="flex min-h-[36px] items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-bold text-[var(--ink)] hover:border-[var(--accent)] disabled:opacity-40"
                      >
                        <Trash2 className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                        <span>{isTr ? 'Boş Sayfaları Sil' : 'Remove Blanks'}</span>
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--line)] pt-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
                        {isTr ? 'Hedef Boyut Böl:' : 'Split Size:'}
                      </span>
                      {[2, 5, 10].map((mb) => (
                        <button
                          key={mb}
                          type="button"
                          onClick={() => setTargetSplitMb(mb)}
                          className={`min-h-[34px] rounded-lg border px-2 text-[11px] font-bold ${
                            targetSplitMb === mb
                              ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
                              : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
                          }`}
                        >
                          {mb} MB
                        </button>
                      ))}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSplitPdfBySize()}
                        className="flex min-h-[34px] items-center gap-1 rounded-lg border border-[var(--accent)]/45 bg-[var(--accent)]/12 px-2.5 text-[11px] font-bold text-[var(--accent-text)] hover:border-[var(--accent)] disabled:opacity-40"
                      >
                        <Scissors className="h-3.5 w-3.5" />
                        <span>{isTr ? `≤ ${targetSplitMb} MB Böl` : `Split ≤ ${targetSplitMb} MB`}</span>
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--line)] pt-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
                        {isTr ? 'Seçim:' : 'Select:'}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPages((prev) =>
                            prev.map((p, i) => ({...p, selected: !p.deleted && (i + 1) % 2 === 1}))
                          )
                        }
                        className="min-h-[34px] rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-bold text-[var(--ink)] hover:border-[var(--accent)]"
                      >
                        {isTr ? 'Tek Sayfalar' : 'Odd'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPages((prev) =>
                            prev.map((p, i) => ({...p, selected: !p.deleted && (i + 1) % 2 === 0}))
                          )
                        }
                        className="min-h-[34px] rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-bold text-[var(--ink)] hover:border-[var(--accent)]"
                      >
                        {isTr ? 'Çift Sayfalar' : 'Even'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPages((prev) => prev.map((p) => ({...p, selected: !p.deleted})))
                        }
                        className="min-h-[34px] rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-bold text-[var(--ink)] hover:border-[var(--accent)]"
                      >
                        {isTr ? 'Tümü' : 'All'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPages((prev) => prev.map((p) => ({...p, selected: false})))
                        }
                        className="min-h-[34px] rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-bold text-[var(--muted)] hover:text-[var(--ink)]"
                      >
                        {isTr ? 'Temizle' : 'Clear'}
                      </button>
                      <span className="ml-auto text-[10.5px] font-semibold text-[var(--muted)]">
                        {isTr ? 'Sürükle-bırak veya # konumla taşı' : 'Drag & drop or tap # to move'}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
                    {pages.map((p, idx) => {
                      const isDragging = dragPageIdx === idx;
                      const isDragTarget = dragOverIdx === idx && dragPageIdx !== null && dragPageIdx !== idx;
                      const isEditingMove = movePosEditor?.uid === p.uid;
                      return (
                        <div
                          key={p.uid}
                          draggable={!p.deleted}
                          onDragStart={(e) => {
                            setDragPageIdx(idx);
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', String(idx));
                          }}
                          onDragOver={(e) => {
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'move';
                            if (dragOverIdx !== idx) setDragOverIdx(idx);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            const from = dragPageIdx ?? parseInt(e.dataTransfer.getData('text/plain'), 10);
                            if (Number.isFinite(from) && from !== idx) {
                              movePageToIndex(from, idx);
                            }
                            setDragPageIdx(null);
                            setDragOverIdx(null);
                          }}
                          onDragEnd={() => {
                            setDragPageIdx(null);
                            setDragOverIdx(null);
                          }}
                          className={`flex flex-col overflow-hidden rounded-2xl border p-2 transition-all ${
                            p.deleted
                              ? 'border-[var(--danger)]/45 bg-[var(--danger)]/10 opacity-45'
                              : isDragTarget
                                ? 'border-[var(--accent)] bg-[var(--accent)]/12 ring-2 ring-[var(--accent)]'
                                : p.selected
                                  ? 'border-[var(--accent)] bg-[var(--accent)]/10 ring-1 ring-[var(--accent)]/60'
                                  : 'border-[var(--line)] bg-[var(--inset)]'
                          } ${isDragging ? 'opacity-50 scale-95' : ''}`}
                        >
                          <div className="relative flex h-32 items-center justify-center overflow-hidden rounded-xl bg-white">
                            {p.sourceId === 'blank' ? (
                              <div className="flex flex-col items-center gap-1 text-slate-700">
                                <FilePlus2 className="h-5 w-5" />
                                <span className="text-[10px] font-bold">
                                  {isTr ? 'Boş Sayfa' : 'Blank Page'}
                                </span>
                              </div>
                            ) : p.thumbUrl ? (
                              <img
                                src={p.thumbUrl}
                                alt={`Page ${p.origIndex + 1}`}
                                draggable={false}
                                className="max-h-full max-w-full object-contain transition-transform"
                                style={{transform: `rotate(${p.rotation}deg)`}}
                              />
                            ) : (
                              <span className="text-lg font-extrabold text-slate-700">#{p.origIndex + 1}</span>
                            )}
                            {/* Selection checkbox (bottom-left) */}
                            <button
                              type="button"
                              disabled={p.deleted}
                              onClick={() =>
                                setPages((prev) =>
                                  prev.map((x, i) => (i === idx ? {...x, selected: !x.selected} : x))
                                )
                              }
                              aria-label={isTr ? `Sayfa ${idx + 1} seç` : `Select page ${idx + 1}`}
                              className="absolute bottom-1.5 left-1.5 flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)]/92 text-[var(--accent-text)] shadow-sm"
                            >
                              {p.selected ? (
                                <CheckSquare className="h-3.5 w-3.5" />
                              ) : (
                                <Square className="h-3.5 w-3.5 text-[var(--muted)]" />
                              )}
                            </button>
                            {/* Tactile position badge -> opens move-to-position input */}
                            <button
                              type="button"
                              onClick={() =>
                                setMovePosEditor((curr) =>
                                  curr?.uid === p.uid ? null : {uid: p.uid, val: String(idx + 1)}
                                )
                              }
                              title={isTr ? 'Konuma Taşı' : 'Move to Position'}
                              className="absolute left-1.5 top-1.5 flex items-center gap-0.5 rounded-md bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white hover:bg-black"
                            >
                              <GripVertical className="h-3 w-3 opacity-75" />
                              <span>{idx + 1}</span>
                            </button>
                            {p.sourceLabel && (
                              <span className="absolute bottom-1.5 right-1.5 max-w-[70%] truncate rounded bg-black/70 px-1.5 py-0.5 text-[9px] font-bold text-white">
                                {p.sourceLabel}
                              </span>
                            )}
                            {p.sourceId === 'primary' && (
                              <button
                                type="button"
                                onClick={() => setReaderPage(p.origIndex + 1)}
                                aria-label={isTr ? `Sayfa ${p.origIndex + 1} büyüt` : `Zoom page ${p.origIndex + 1}`}
                                title={isTr ? 'Sayfayı Büyüt / Oku' : 'Read / Zoom Page'}
                                className="absolute right-1.5 top-1.5 flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)]/92 text-[var(--ink)] shadow-md hover:border-[var(--accent)] active:scale-95"
                              >
                                <ZoomIn className="h-4 w-4" />
                              </button>
                            )}
                          </div>

                          {/* [Roadmap 2 #19] Tactile Move-to-Position input for touch & quick jump */}
                          {isEditingMove && (
                            <div className="mt-1.5 flex items-center gap-1">
                              <input
                                type="number"
                                min={1}
                                max={pages.length}
                                value={movePosEditor.val}
                                onChange={(e) => setMovePosEditor({uid: p.uid, val: e.target.value})}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    const target = parseInt(movePosEditor.val, 10);
                                    if (Number.isFinite(target)) movePageToIndex(idx, target - 1);
                                    setMovePosEditor(null);
                                  }
                                }}
                                aria-label={isTr ? 'Hedef sıra' : 'Target position'}
                                className="min-h-[32px] w-14 flex-1 rounded-lg border border-[var(--accent)] bg-[var(--surface)] px-2 font-mono text-xs text-[var(--ink)]"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const target = parseInt(movePosEditor.val, 10);
                                  if (Number.isFinite(target)) movePageToIndex(idx, target - 1);
                                  setMovePosEditor(null);
                                }}
                                className="morph-accent-btn min-h-[32px] rounded-lg px-2 text-[10.5px] font-bold"
                              >
                                {isTr ? 'Taşı' : 'Go'}
                              </button>
                            </div>
                          )}

                          <div className="mt-2 flex items-center justify-between gap-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => {
                                const next = [...pages];
                                [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                                setPages(next);
                              }}
                              className="flex min-h-[38px] min-w-0 flex-1 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] disabled:opacity-30"
                              title={isTr ? 'Sola Taşı' : 'Move Left'}
                              aria-label={isTr ? 'Sola Taşı' : 'Move Left'}
                            >
                              <ArrowLeft className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPages((prev) =>
                                  prev.map((x, i) => (i === idx ? {...x, rotation: (x.rotation + 90) % 360} : x))
                                )
                              }
                              className="flex min-h-[38px] min-w-0 flex-1 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"
                              title={isTr ? '90° Döndür' : 'Rotate 90°'}
                              aria-label={isTr ? '90° Döndür' : 'Rotate 90°'}
                            >
                              <RotateCw className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPages((prev) =>
                                  prev.map((x, i) => (i === idx ? {...x, deleted: !x.deleted} : x))
                                )
                              }
                              className={`flex min-h-[38px] min-w-0 flex-1 items-center justify-center rounded-xl border ${
                                p.deleted
                                  ? 'border-[var(--accent)]/40 bg-[var(--accent)]/15 text-[var(--accent-text)]'
                                  : 'border-[var(--danger)]/35 bg-[var(--danger)]/10 text-[var(--danger)]'
                              }`}
                              title={p.deleted ? (isTr ? 'Geri Al' : 'Restore') : isTr ? 'Sil' : 'Delete'}
                              aria-label={p.deleted ? (isTr ? 'Geri Al' : 'Restore') : isTr ? 'Sil' : 'Delete'}
                            >
                              {p.deleted ? <Undo2 className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5" />}
                            </button>
                            <button
                              type="button"
                              disabled={idx === pages.length - 1}
                              onClick={() => {
                                const next = [...pages];
                                [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                                setPages(next);
                              }}
                              className="flex min-h-[38px] min-w-0 flex-1 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] disabled:opacity-30"
                              title={isTr ? 'Sağa Taşı' : 'Move Right'}
                              aria-label={isTr ? 'Sağa Taşı' : 'Move Right'}
                            >
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* [Roadmap 2 #19] Export Full Rebuilt PDF + Extract Selected Pages as Separate PDF */}
                  <div className="flex flex-col gap-2 sm:flex-row">
                    {pages.some((p) => p.selected && !p.deleted) && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleExtractSelectedPages()}
                        className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-2xl border border-[var(--accent)]/55 bg-[var(--accent)]/12 px-4 text-xs font-extrabold text-[var(--accent-text)] disabled:opacity-40"
                      >
                        <Scissors className="h-4 w-4" />
                        <span>
                          {isTr
                            ? `Seçili Sayfaları Ayrı PDF Yap (${pages.filter((p) => p.selected && !p.deleted).length})`
                            : `Extract Selected as PDF (${pages.filter((p) => p.selected && !p.deleted).length})`}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy || pages.every((p) => p.deleted)}
                      onClick={handleSaveOrganizedPdf}
                      className="morph-accent-btn flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-2xl px-4 text-xs font-extrabold shadow-md disabled:opacity-40"
                    >
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                      <span>
                        {isTr
                          ? `PDF’i Yeniden Oluştur (${pages.filter((p) => !p.deleted).length} Sayfa)`
                          : `Save Rebuilt PDF (${pages.filter((p) => !p.deleted).length} Pages)`}
                      </span>
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* ==================== TAB 2: VISUAL PDF REDACT, SIGNATURE & WATERMARK ==================== */}
          {tab === 'pdf_sign' && (
            <div className="space-y-4">
              {pdfFile && pdfClass && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-1.5 text-[11px]">
                  <span
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-extrabold ${
                      pdfClass.kind === 'text'
                        ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-800 dark:text-emerald-200'
                        : pdfClass.kind === 'scanned'
                          ? 'border-amber-500/45 bg-amber-500/15 text-amber-900 dark:text-amber-200'
                          : 'border-sky-500/40 bg-sky-500/12 text-sky-900 dark:text-sky-200'
                    }`}
                  >
                    {pdfClass.kind === 'text'
                      ? isTr
                        ? 'Metin PDF'
                        : 'Text PDF'
                      : pdfClass.kind === 'scanned'
                        ? isTr
                          ? 'Taranmış PDF · OCR önerilir'
                          : 'Scanned PDF · OCR recommended'
                        : isTr
                          ? 'Hibrit PDF'
                          : 'Hybrid PDF'}
                  </span>
                  <span className="text-[var(--muted)]">
                    {isTr
                      ? `${pdfClass.totalPages} sayfa · ort. ${pdfClass.avgCharsPerPage} karakter/sayfa`
                      : `${pdfClass.totalPages} page(s) · avg ${pdfClass.avgCharsPerPage} chars/page`}
                    {pdfClass.kind === 'hybrid'
                      ? isTr
                        ? ` · ${pdfClass.textPages} metin / ${pdfClass.scannedPages} taranmış`
                        : ` · ${pdfClass.textPages} text / ${pdfClass.scannedPages} scanned`
                      : ''}
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => pdfInputRef.current?.click()}
                  className="flex h-10 min-w-0 max-w-full items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs font-bold text-[var(--ink)]"
                >
                  <Upload className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                  <span className="truncate">{pdfFile ? pdfFile.name : isTr ? 'PDF Seç' : 'Pick PDF'}</span>
                </button>
                <div className="flex items-center gap-1.5 text-xs">
                  <button
                    type="button"
                    disabled={signPageNum <= 1}
                    onClick={() => setSignPageNum((p) => Math.max(1, p - 1))}
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--ink)] disabled:opacity-35"
                    aria-label={isTr ? 'Önceki sayfa' : 'Previous page'}
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <span className="font-mono-num min-w-[54px] text-center font-bold text-[var(--ink)]">
                    {signPageNum} / {Math.max(1, pdfTotalPages || pages.length)}
                  </span>
                  <button
                    type="button"
                    disabled={signPageNum >= Math.max(1, pdfTotalPages || pages.length)}
                    onClick={() =>
                      setSignPageNum((p) => Math.min(Math.max(1, pdfTotalPages || pages.length), p + 1))
                    }
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--ink)] disabled:opacity-35"
                    aria-label={isTr ? 'Sonraki sayfa' : 'Next page'}
                  >
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  {pdfFile && (
                    <button
                      type="button"
                      onClick={() => setReaderPage(signPageNum)}
                      aria-label={isTr ? 'Tam ekranda oku' : 'Full page reader'}
                      title={isTr ? 'Tam Görüntüle' : 'Full View'}
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]"
                    >
                      <ZoomIn className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Active Tool Mode Switcher for Interactive Canvas */}
              {(() => {
                const pageRedactions = redactions.filter((r) => r.pageNum === signPageNum);
                const redactBadge =
                  redactions.length > pageRedactions.length
                    ? `${pageRedactions.length}/${redactions.length}`
                    : String(pageRedactions.length);
                return (
                  <div className="grid grid-cols-4 gap-1 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-1.5">
                    {(
                      [
                        {id: 'redact' as const, icon: ShieldAlert, tr: `Sansür (${redactBadge})`, en: `Redact (${redactBadge})`},
                        {id: 'signature' as const, icon: PenTool, tr: 'İmza', en: 'Sign'},
                        {id: 'stamp' as const, icon: Stamp, tr: `Damga (${textStamps.length})`, en: `Stamp (${textStamps.length})`},
                        {id: 'watermark' as const, icon: Type, tr: 'Filigran', en: 'Watermark'},
                      ] as const
                    ).map((modeBtn) => {
                      const Icon = modeBtn.icon;
                      const active = signToolMode === modeBtn.id;
                      return (
                        <button
                          key={modeBtn.id}
                          type="button"
                          onClick={() => setSignToolMode(modeBtn.id)}
                          className={`flex min-h-[40px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[9.5px] font-bold break-normal sm:flex-row sm:gap-1.5 sm:px-2 sm:text-[11px] ${
                            active ? 'morph-accent-btn shadow-sm' : 'text-[var(--muted)] hover:text-[var(--ink)]'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" />
                          <span className="whitespace-nowrap">{isTr ? modeBtn.tr : modeBtn.en}</span>
                        </button>
                      );
                    })}
                  </div>
                );
              })()}

              {/* Interactive Visual PDF Page Stage */}
              {pdfFile ? (
                <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                    <p className="text-[11px] text-[var(--muted)]">
                      {signToolMode === 'redact'
                        ? isTr
                          ? `Sayfa ${signPageNum} üzerinde parmakla sürükleyip siyah sansür kutusu çiz, taşı veya boyutlandır.`
                          : `Drag on page ${signPageNum} to draw, move, or resize black redaction boxes.`
                        : signToolMode === 'signature'
                          ? isTr
                            ? 'İmzayı sürükleyerek taşı; sağ alt tutamaçla ölçeklendir.'
                            : 'Drag signature to move; drag corner handle to resize.'
                          : signToolMode === 'stamp'
                            ? isTr
                              ? 'Metin/tarih damgasını sayfa üzerinde sürükleyerek konumlandır.'
                              : 'Drag text/date stamp overlays directly on the page.'
                            : isTr
                              ? 'Filigranı sayfa üzerinde sürükle ve köşeden boyutlandır.'
                              : 'Drag watermark on page and resize from corner.'}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono-num inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--muted)]">
                        <span>{Math.round(signPageSize.w)}×{Math.round(signPageSize.h)} pt</span>
                        <span aria-hidden="true">·</span>
                        <span>{signPageRotation}°</span>
                      </span>
                      {signToolMode === 'redact' && (
                        <div className="flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] p-0.5">
                          <button
                            type="button"
                            onClick={() => setDrawBoxKind('redact')}
                            className={`min-h-[36px] rounded-md px-2.5 py-1 text-[10.5px] font-bold transition-colors ${
                              drawBoxKind === 'redact'
                                ? 'bg-black text-white'
                                : 'text-[var(--muted)] hover:text-[var(--ink)]'
                            }`}
                          >
                            {isTr ? 'Siyah Sansür' : 'Black Redact'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDrawBoxKind('highlight')}
                            className={`min-h-[36px] rounded-md px-2.5 py-1 text-[10.5px] font-bold transition-colors ${
                              drawBoxKind === 'highlight'
                                ? 'bg-yellow-300 text-black'
                                : 'text-[var(--muted)] hover:text-[var(--ink)]'
                            }`}
                          >
                            {isTr ? 'Sarı Vurgu' : 'Highlight'}
                          </button>
                        </div>
                      )}
                      {redactions.some((r) => r.pageNum === signPageNum) && (
                      <div className="flex items-center gap-1.5">
                        {selectedRedactId && (
                          <button
                            type="button"
                            onClick={() => {
                              setRedactions((prev) => prev.filter((r) => r.id !== selectedRedactId));
                              setSelectedRedactId(null);
                            }}
                            className="flex min-h-[38px] items-center gap-1 rounded-lg border border-[var(--danger)]/45 bg-[var(--danger)]/15 px-2.5 text-[11px] font-bold text-[var(--danger)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>{isTr ? 'Seçiliyi Sil' : 'Delete Box'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setRedactions((prev) => prev.filter((r) => r.pageNum !== signPageNum));
                            setSelectedRedactId(null);
                          }}
                          className="flex min-h-[38px] items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-bold text-[var(--muted)] hover:text-[var(--ink)]"
                        >
                          <Undo2 className="h-3.5 w-3.5" />
                          <span>{isTr ? 'Sayfayı Temizle' : 'Clear Page'}</span>
                        </button>
                      </div>
                    )}
                    </div>
                  </div>

                  <div className="p-2.5">
                  <div
                    ref={signStageRef}
                    style={{
                      aspectRatio: `${signPageSize.w} / ${signPageSize.h}`,
                      maxWidth: `min(28rem, calc(54vh * ${signPageSize.w / Math.max(1, signPageSize.h)}))`,
                      containerType: 'inline-size',
                    }}
                    onPointerDown={(e) => {
                      if (signToolMode !== 'redact') return;
                      const stage = signStageRef.current;
                      if (!stage) return;
                      const rect = stage.getBoundingClientRect();
                      const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                      const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
                      stageDragRef.current = {type: 'draw', x0: nx, y0: ny};
                      setDraftRedact({x0: nx, y0: ny, x1: nx, y1: ny});
                      setSelectedRedactId(null);
                      stage.setPointerCapture(e.pointerId);
                    }}
                    onPointerMove={(e) => {
                      const drag = stageDragRef.current;
                      const stage = signStageRef.current;
                      if (!drag || !stage) return;
                      const rect = stage.getBoundingClientRect();
                      const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                      const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
                      const dx = nx - ('startX' in drag ? drag.startX : 0);
                      const dy = ny - ('startY' in drag ? drag.startY : 0);

                      if (drag.type === 'draw') {
                        setDraftRedact({x0: drag.x0, y0: drag.y0, x1: nx, y1: ny});
                      } else if (drag.type === 'move_redact') {
                        setRedactions((prev) =>
                          prev.map((r) =>
                            r.id === drag.id
                              ? {
                                  ...r,
                                  x: Math.max(0, Math.min(1 - r.w, drag.origX + dx)),
                                  y: Math.max(0, Math.min(1 - r.h, drag.origY + dy)),
                                }
                              : r
                          )
                        );
                      } else if (drag.type === 'resize_redact') {
                        setRedactions((prev) =>
                          prev.map((r) =>
                            r.id === drag.id
                              ? {
                                  ...r,
                                  w: Math.max(0.03, Math.min(1 - r.x, drag.origW + dx)),
                                  h: Math.max(0.02, Math.min(1 - r.y, drag.origH + dy)),
                                }
                              : r
                          )
                        );
                      } else if (drag.type === 'move_sig') {
                        const pageAspect = signPageSize.w / Math.max(1, signPageSize.h);
                        const normH = (sigOverlay.w / Math.max(0.2, sigOverlay.aspect)) * pageAspect;
                        setSigOverlay((prev) => ({
                          ...prev,
                          x: Math.max(0, Math.min(1 - prev.w, drag.origX + dx)),
                          y: Math.max(0, Math.min(Math.max(0, 1 - normH), drag.origY + dy)),
                        }));
                      } else if (drag.type === 'resize_sig') {
                        setSigOverlay((prev) => ({
                          ...prev,
                          w: Math.max(0.1, Math.min(0.85, drag.origW + dx)),
                        }));
                      } else if (drag.type === 'move_wm') {
                        setWmOverlay((prev) => ({
                          ...prev,
                          cx: Math.max(0.05, Math.min(0.95, drag.origCx + dx)),
                          cy: Math.max(0.05, Math.min(0.95, drag.origCy + dy)),
                        }));
                      } else if (drag.type === 'resize_wm') {
                        setWmOverlay((prev) => ({
                          ...prev,
                          sizePct: Math.max(0.025, Math.min(0.18, drag.origSizePct + dx * 0.35)),
                        }));
                      } else if (drag.type === 'move_stamp') {
                        setTextStamps((prev) =>
                          prev.map((st) =>
                            st.id === drag.id
                              ? {
                                  ...st,
                                  x: Math.max(0.01, Math.min(0.88, drag.origX + dx)),
                                  y: Math.max(0.01, Math.min(0.92, drag.origY + dy)),
                                }
                              : st
                          )
                        );
                      }
                    }}
                    onPointerUp={() => {
                      if (stageDragRef.current?.type === 'draw' && draftRedact) {
                        const x = Math.min(draftRedact.x0, draftRedact.x1);
                        const y = Math.min(draftRedact.y0, draftRedact.y1);
                        const w = Math.abs(draftRedact.x1 - draftRedact.x0);
                        const h = Math.abs(draftRedact.y1 - draftRedact.y0);
                        if (w >= 0.025 && h >= 0.015) {
                          const newBox: PdfRedactBox = {
                            id: `red-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                            pageNum: signPageNum,
                            x,
                            y,
                            w,
                            h,
                            kind: drawBoxKind,
                          };
                          setRedactions((prev) => [...prev, newBox]);
                          setSelectedRedactId(newBox.id);
                        }
                      }
                      stageDragRef.current = null;
                      setDraftRedact(null);
                    }}
                    onPointerCancel={() => {
                      stageDragRef.current = null;
                      setDraftRedact(null);
                    }}
                    className="relative mx-auto w-full touch-none select-none rounded-xl bg-white shadow-xl"
                  >
                    <div className="h-full w-full overflow-hidden rounded-xl">
                      <canvas ref={signPageCanvasRef} className="h-full w-full block object-contain" />
                    </div>
                    {signPageLoading && (
                      <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/35">
                        <Loader2 className="h-6 w-6 animate-spin text-white" />
                      </div>
                    )}

                    {/* Draft Redaction / Highlight Preview */}
                    {draftRedact && (
                      <div
                        className={`pointer-events-none absolute border-2 border-dashed border-[var(--accent)] ${
                          drawBoxKind === 'highlight' ? 'bg-yellow-300/45' : 'bg-black/85'
                        }`}
                        style={{
                          left: `${Math.min(draftRedact.x0, draftRedact.x1) * 100}%`,
                          top: `${Math.min(draftRedact.y0, draftRedact.y1) * 100}%`,
                          width: `${Math.abs(draftRedact.x1 - draftRedact.x0) * 100}%`,
                          height: `${Math.abs(draftRedact.y1 - draftRedact.y0) * 100}%`,
                        }}
                      />
                    )}

                    {/* Existing Multi-Box Redactions for Active Page */}
                    {redactions
                      .filter((box) => box.pageNum === signPageNum)
                      .map((box) => {
                      const isSel = selectedRedactId === box.id;
                      return (
                        <div
                          key={box.id}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            setSelectedRedactId(box.id);
                            setSignToolMode('redact');
                            const stage = signStageRef.current;
                            if (!stage) return;
                            const rect = stage.getBoundingClientRect();
                            const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
                            const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
                            stageDragRef.current = {
                              type: 'move_redact',
                              id: box.id,
                              startX: nx,
                              startY: ny,
                              origX: box.x,
                              origY: box.y,
                            };
                            stage.setPointerCapture(e.pointerId);
                          }}
                          style={{
                            left: `${box.x * 100}%`,
                            top: `${box.y * 100}%`,
                            width: `${box.w * 100}%`,
                            height: `${box.h * 100}%`,
                          }}
                          className={`absolute cursor-move ${
                            box.kind === 'highlight' ? 'bg-yellow-300/45' : 'bg-black'
                          } ${
                            isSel ? 'ring-2 ring-[var(--accent)]' : 'ring-1 ring-white/40'
                          }`}
                        >
                          {isSel && (
                            <>
                              <button
                                type="button"
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setRedactions((prev) => prev.filter((r) => r.id !== box.id));
                                  setSelectedRedactId(null);
                                }}
                                aria-label={isTr ? 'Sil' : 'Delete'}
                                className="absolute -right-3 -top-3 flex h-9 w-9 items-center justify-center rounded-full bg-[var(--danger-btn,var(--danger))] text-[var(--danger-ink,#ffffff)] shadow-md"
                              >
                                <X className="h-4 w-4" />
                              </button>
                              <div
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  const stage = signStageRef.current;
                                  if (!stage) return;
                                  const rect = stage.getBoundingClientRect();
                                  const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
                                  const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
                                  stageDragRef.current = {
                                    type: 'resize_redact',
                                    id: box.id,
                                    startX: nx,
                                    startY: ny,
                                    origW: box.w,
                                    origH: box.h,
                                  };
                                  stage.setPointerCapture(e.pointerId);
                                }}
                                className="absolute -bottom-3 -right-3 flex h-9 w-9 cursor-nwse-resize items-center justify-center rounded-full border-2 border-[var(--accent-single-ink)] bg-[var(--accent-btn-start,var(--accent))] text-[var(--accent-ink)] shadow-md"
                              >
                                <Move className="h-3.5 w-3.5" />
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}

                    {/* [Roadmap 2 #19] Live Draggable Free Text / Date Stamp Overlays */}
                    {textStamps
                      .filter((st) => st.pageNum === 0 || st.pageNum === signPageNum)
                      .map((st) => {
                        const isSel = selectedStampId === st.id;
                        const sizeCqw = (st.fontSize / Math.max(200, signPageSize.w)) * 100;
                        return (
                          <div
                            key={st.id}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              setSelectedStampId(st.id);
                              setSignToolMode('stamp');
                              const stage = signStageRef.current;
                              if (!stage) return;
                              const rect = stage.getBoundingClientRect();
                              const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
                              const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
                              stageDragRef.current = {
                                type: 'move_stamp',
                                id: st.id,
                                startX: nx,
                                startY: ny,
                                origX: st.x,
                                origY: st.y,
                              };
                              stage.setPointerCapture(e.pointerId);
                            }}
                            style={{
                              left: `${st.x * 100}%`,
                              top: `${st.y * 100}%`,
                              color: st.color,
                              borderColor: st.bordered ? st.color : undefined,
                              fontSize: `${Math.max(1.8, Math.min(9, sizeCqw))}cqw`,
                            }}
                            className={`absolute cursor-move select-none whitespace-nowrap rounded-md px-2 py-0.5 font-extrabold leading-tight ${
                              st.bordered ? 'border-2 bg-white/75' : 'bg-white/40'
                            } ${isSel ? 'ring-2 ring-[var(--accent)]' : ''}`}
                          >
                            {st.text}
                            {isSel && (
                              <button
                                type="button"
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setTextStamps((prev) => prev.filter((item) => item.id !== st.id));
                                  setSelectedStampId(null);
                                }}
                                aria-label={isTr ? 'Damgayı sil' : 'Delete stamp'}
                                className="absolute -right-2.5 -top-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-[var(--danger-btn,var(--danger))] text-white shadow-md"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        );
                      })}

                    {/* Live Draggable & Scalable Signature Overlay */}
                    {hasSigStroke && sigDataUrl && (sigScope === 'all' || sigPageNum === signPageNum) && (
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setSignToolMode('signature');
                          setSigPageNum(signPageNum);
                          const stage = signStageRef.current;
                          if (!stage) return;
                          const rect = stage.getBoundingClientRect();
                          const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
                          const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
                          stageDragRef.current = {
                            type: 'move_sig',
                            startX: nx,
                            startY: ny,
                            origX: sigOverlay.x,
                            origY: sigOverlay.y,
                          };
                          stage.setPointerCapture(e.pointerId);
                        }}
                        style={{
                          left: `${sigOverlay.x * 100}%`,
                          top: `${sigOverlay.y * 100}%`,
                          width: `${sigOverlay.w * 100}%`,
                        }}
                        className={`absolute cursor-move rounded-lg p-0.5 ${
                          signToolMode === 'signature'
                            ? 'border-2 border-dashed border-[var(--accent)] bg-[var(--accent)]/10'
                            : 'border border-[var(--accent)]/45'
                        }`}
                      >
                        <img src={sigDataUrl} alt="Signature" className="pointer-events-none w-full h-auto" />
                        {signToolMode === 'signature' && (
                          <div
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              const stage = signStageRef.current;
                              if (!stage) return;
                              const rect = stage.getBoundingClientRect();
                              const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
                              stageDragRef.current = {
                                type: 'resize_sig',
                                startX: nx,
                                origW: sigOverlay.w,
                              };
                              stage.setPointerCapture(e.pointerId);
                            }}
                            className="absolute -bottom-3 -right-3 flex h-9 w-9 cursor-nwse-resize items-center justify-center rounded-full border-2 border-[var(--accent-single-ink)] bg-[var(--accent-btn-start,var(--accent))] text-[var(--accent-ink)] shadow-md"
                          >
                            <Move className="h-3.5 w-3.5" />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Live Draggable & Scalable Text Watermark Overlay */}
                    {wmEnabled && wmText.trim() && (wmScope === 'all' || wmPageNum === signPageNum) && (
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setSignToolMode('watermark');
                          setWmPageNum(signPageNum);
                          const stage = signStageRef.current;
                          if (!stage) return;
                          const rect = stage.getBoundingClientRect();
                          const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
                          const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
                          stageDragRef.current = {
                            type: 'move_wm',
                            startX: nx,
                            startY: ny,
                            origCx: wmOverlay.cx,
                            origCy: wmOverlay.cy,
                          };
                          stage.setPointerCapture(e.pointerId);
                        }}
                        style={{
                          left: `${wmOverlay.cx * 100}%`,
                          top: `${wmOverlay.cy * 100}%`,
                          transform: `translate(-50%, -50%) ${wmOverlay.diagonal ? 'rotate(-30deg)' : ''}`,
                          color: wmOverlay.color,
                          opacity: wmOverlay.opacity,
                          fontSize: `${wmOverlay.sizePct * 100}cqw`,
                        }}
                        className={`absolute cursor-move select-none whitespace-nowrap rounded-lg px-2 py-0.5 font-extrabold tracking-wide ${
                          signToolMode === 'watermark' ? 'ring-2 ring-dashed ring-[var(--accent)]' : ''
                        }`}
                      >
                        {wmText.trim()}
                        {signToolMode === 'watermark' && (
                          <div
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              const stage = signStageRef.current;
                              if (!stage) return;
                              const rect = stage.getBoundingClientRect();
                              const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
                              stageDragRef.current = {
                                type: 'resize_wm',
                                startX: nx,
                                origSizePct: wmOverlay.sizePct,
                              };
                              stage.setPointerCapture(e.pointerId);
                            }}
                            className="absolute -bottom-3 -right-3 flex h-9 w-9 cursor-nwse-resize items-center justify-center rounded-full border-2 border-[var(--accent-single-ink)] bg-[var(--accent-btn-start,var(--accent))] text-[var(--accent-ink)] shadow-md"
                            style={{opacity: 1}}
                          >
                            <Move className="h-3.5 w-3.5" />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => pdfInputRef.current?.click()}
                  className="flex w-full flex-col items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-[var(--line)] bg-[var(--inset)] py-10 text-center hover:border-[var(--accent)]"
                >
                  <FileText className="h-8 w-8 text-[var(--accent-text)]" />
                  <p className="text-sm font-bold text-[var(--ink)]">
                    {isTr ? 'Sayfada Sansür / İmza İçin PDF Seç' : 'Pick a PDF to Sign / Redact Visually'}
                  </p>
                </button>
              )}

              {/* [Roadmap 3C] Keyword / Regex Auto-Redaction */}
              <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink)]">
                    <Sparkles className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                    {isTr ? 'Otomatik Sansür (Kelime / Regex)' : 'Auto-Redaction (Keyword / Regex)'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAutoRedactScope((s) => (s === 'all' ? 'current' : 'all'))}
                      className="min-h-[34px] rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-bold text-[var(--ink)]"
                    >
                      {autoRedactScope === 'all'
                        ? isTr
                          ? 'Tüm Sayfalar'
                          : 'All Pages'
                        : isTr
                          ? `Sayfa ${signPageNum}`
                          : `Page ${signPageNum}`}
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
                    {isTr ? 'Hazır Desen:' : 'Presets:'}
                  </span>
                  {REDACT_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setAutoRedactQuery(preset.pattern);
                        setAutoRedactRegex(true);
                      }}
                      className="min-h-[30px] rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-[10.5px] font-bold text-[var(--ink)] hover:border-[var(--accent)]"
                    >
                      {isTr ? preset.tr : preset.en}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={autoRedactQuery}
                    onChange={(e) => setAutoRedactQuery(e.target.value)}
                    placeholder={
                      autoRedactRegex
                        ? isTr
                          ? 'Regex deseni (örn. TR\\d{2}...)'
                          : 'Regex pattern (e.g. \\b\\d{11}\\b)'
                        : isTr
                          ? 'Sansürlenecek kelime veya ifade...'
                          : 'Keyword or phrase to redact...'
                    }
                    className="min-h-[38px] min-w-[160px] flex-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 font-mono text-xs text-[var(--ink)]"
                  />
                  <button
                    type="button"
                    disabled={!pdfFile || autoRedactScanning}
                    onClick={() => void handleRunAutoRedactScan()}
                    className="morph-accent-btn flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-bold disabled:opacity-40"
                  >
                    {autoRedactScanning ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Search className="h-3.5 w-3.5" />
                    )}
                    <span>{isTr ? 'Tara & Sansürle' : 'Scan & Redact'}</span>
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-[var(--muted)]">
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={autoRedactRegex}
                      onChange={(e) => setAutoRedactRegex(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    <span>Regex</span>
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={autoRedactCaseSensitive}
                      onChange={(e) => setAutoRedactCaseSensitive(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    <span>{isTr ? 'Büyük/Küçük Duyarlı' : 'Case Sensitive'}</span>
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={flattenRedactedPages}
                      onChange={(e) => setFlattenRedactedPages(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    <span>{isTr ? 'Sansürlü sayfayı düzleştir (kopyalanamaz)' : 'Flatten redacted pages (non-copyable)'}</span>
                  </label>
                </div>
                {autoRedactSummary && (
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-[11px] text-[var(--ink)]">
                    <span className="font-bold text-[var(--accent-text)]">
                      {isTr
                        ? `Toplam ${autoRedactSummary.total} eşleşme:`
                        : `Total ${autoRedactSummary.total} matches:`}
                    </span>{' '}
                    {autoRedactSummary.byPage.length > 0 ? (
                      <span className="font-mono-num text-[var(--muted)]">
                        {autoRedactSummary.byPage
                          .map((bp) => (isTr ? `S.${bp.page}: ${bp.count}` : `P.${bp.page}: ${bp.count}`))
                          .join(' · ')}
                      </span>
                    ) : (
                      <span className="text-[var(--muted)]">{isTr ? 'Eşleşme yok' : 'No matches'}</span>
                    )}
                  </div>
                )}
              </div>

              {/* [Roadmap 2 #19] Signature Pad (Draw + Color/Width/Undo, Typed Font, PNG Upload) */}
              <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink)]">
                    <PenTool className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                    {isTr ? 'İmza Stüdyosu (Çiz / Yaz / PNG)' : 'Signature Studio (Draw / Type / PNG)'}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSigScope((prev) => {
                          const next = prev === 'current' ? 'all' : 'current';
                          if (next === 'current') setSigPageNum(signPageNum);
                          return next;
                        });
                      }}
                      className="min-h-[36px] rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-bold text-[var(--ink)] hover:border-[var(--accent)]"
                    >
                      {sigScope === 'all'
                        ? isTr
                          ? 'Tüm Sayfalar'
                          : 'All Pages'
                        : isTr
                          ? `Sayfa ${sigPageNum}`
                          : `Page ${sigPageNum}`}
                    </button>
                    <button
                      type="button"
                      disabled={!hasSigStroke}
                      onClick={() => {
                        const url = sigDataUrl || sigCanvasRef.current?.toDataURL('image/png') || null;
                        if (!url) return;
                        const next = [url, ...savedSignatures.filter((s) => s !== url)].slice(0, 4);
                        persistSavedSignatures(next);
                        onShowToast?.(isTr ? 'İmza kaydedildi' : 'Signature saved');
                      }}
                      className="min-h-[36px] rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-bold text-[var(--accent-text)] hover:border-[var(--accent)] disabled:opacity-40"
                    >
                      {isTr ? 'Kaydet' : 'Save'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const c = sigCanvasRef.current;
                        if (c) c.getContext('2d')?.clearRect(0, 0, c.width, c.height);
                        sigStrokesRef.current = [];
                        setSigStrokeCount(0);
                        setHasSigStroke(false);
                        setSigDataUrl(null);
                      }}
                      className="min-h-[36px] rounded-xl px-2.5 text-[11px] font-bold text-[var(--danger)] hover:underline"
                    >
                      {isTr ? 'Temizle' : 'Clear'}
                    </button>
                  </div>
                </div>

                {/* Mode Switch: Draw / Type / Upload PNG */}
                <div className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-1">
                  {(
                    [
                      {id: 'draw' as const, tr: 'Çiz', en: 'Draw'},
                      {id: 'type' as const, tr: 'Yazılı İmza', en: 'Typed Font'},
                      {id: 'upload' as const, tr: 'PNG Yükle', en: 'Upload PNG'},
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSigMode(m.id)}
                      className={`min-h-[34px] rounded-lg px-2 text-[11px] font-bold transition-colors ${
                        sigMode === m.id
                          ? 'morph-accent-btn shadow-xs'
                          : 'text-[var(--muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {isTr ? m.tr : m.en}
                    </button>
                  ))}
                </div>

                {/* Stroke Color Swatches (shared by Draw & Typed) */}
                {sigMode !== 'upload' && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {SIG_COLORS.map((c) => (
                        <button
                          key={c.hex}
                          type="button"
                          onClick={() => setSigColor(c.hex)}
                          title={isTr ? c.tr : c.en}
                          aria-label={isTr ? c.tr : c.en}
                          className={`h-7 w-7 rounded-full border-2 transition-transform ${
                            sigColor === c.hex ? 'border-[var(--accent)] scale-110' : 'border-[var(--line)]'
                          }`}
                          style={{backgroundColor: c.hex}}
                        />
                      ))}
                    </div>
                    {sigMode === 'draw' && (
                      <div className="flex items-center gap-1">
                        {SIG_THICKNESSES.map((t) => (
                          <button
                            key={t.px}
                            type="button"
                            onClick={() => setSigWidth(t.px)}
                            className={`min-h-[32px] rounded-lg border px-2 text-[10.5px] font-bold ${
                              sigWidth === t.px
                                ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
                                : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
                            }`}
                          >
                            {isTr ? t.tr : t.en}
                          </button>
                        ))}
                        <button
                          type="button"
                          disabled={sigStrokeCount === 0}
                          onClick={handleUndoSigStroke}
                          title={isTr ? 'Son Çizgiyi Geri Al' : 'Undo Last Stroke'}
                          aria-label={isTr ? 'Son Çizgiyi Geri Al' : 'Undo Last Stroke'}
                          className="flex min-h-[32px] items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-[10.5px] font-bold text-[var(--ink)] disabled:opacity-35"
                        >
                          <Undo2 className="h-3.5 w-3.5" />
                          <span>{isTr ? 'Geri Al' : 'Undo'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {sigMode === 'draw' && (
                  <canvas
                    ref={sigCanvasRef}
                    width={540}
                    height={150}
                    onPointerDown={(e) => {
                      sigDrawingRef.current = true;
                      setHasSigStroke(true);
                      setSigPageNum(signPageNum);
                      const ctx = e.currentTarget.getContext('2d');
                      if (!ctx) return;
                      const p = getSigPos(e);
                      sigStrokesRef.current = [
                        ...sigStrokesRef.current,
                        {color: sigColor, width: sigWidth, points: [p]},
                      ];
                      setSigStrokeCount(sigStrokesRef.current.length);
                      ctx.strokeStyle = sigColor;
                      ctx.lineWidth = sigWidth;
                      ctx.lineCap = 'round';
                      ctx.lineJoin = 'round';
                      ctx.beginPath();
                      ctx.moveTo(p.x, p.y);
                      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                    }}
                    onPointerMove={(e) => {
                      if (!sigDrawingRef.current) return;
                      const ctx = e.currentTarget.getContext('2d');
                      if (!ctx) return;
                      const p = getSigPos(e);
                      const currentStroke = sigStrokesRef.current[sigStrokesRef.current.length - 1];
                      if (currentStroke) currentStroke.points.push(p);
                      ctx.lineTo(p.x, p.y);
                      ctx.stroke();
                    }}
                    onPointerUp={() => {
                      sigDrawingRef.current = false;
                      if (sigCanvasRef.current) {
                        setSigOverlay((prev) => ({...prev, aspect: 540 / 150}));
                        setSigDataUrl(sigCanvasRef.current.toDataURL('image/png'));
                        setSigPageNum(signPageNum);
                        setSignToolMode('signature');
                      }
                    }}
                    onPointerCancel={() => {
                      sigDrawingRef.current = false;
                    }}
                    onLostPointerCapture={() => {
                      sigDrawingRef.current = false;
                    }}
                    className="h-28 w-full cursor-crosshair touch-none rounded-xl border border-[var(--line)] bg-white"
                  />
                )}

                {sigMode === 'type' && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={typedSigText}
                        onChange={(e) => setTypedSigText(e.target.value)}
                        placeholder={isTr ? 'Ad Soyad yazın...' : 'Type your signature...'}
                        className="min-h-[38px] min-w-[160px] flex-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs text-[var(--ink)]"
                      />
                      <button
                        type="button"
                        disabled={!typedSigText.trim()}
                        onClick={handleApplyTypedSignature}
                        className="morph-accent-btn min-h-[38px] shrink-0 rounded-xl px-3 text-xs font-bold disabled:opacity-40"
                      >
                        {isTr ? 'Sayfaya Yerleştir' : 'Place on Page'}
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                      {SIG_FONT_STYLES.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setTypedSigFontId(st.id)}
                          className={`min-h-[42px] rounded-xl border px-2 py-1 text-center transition-colors ${
                            typedSigFontId === st.id
                              ? 'border-[var(--accent)] bg-white ring-2 ring-[var(--accent)]/35'
                              : 'border-[var(--line)] bg-white/90 hover:border-[var(--accent)]'
                          }`}
                        >
                          <span
                            className="block truncate text-base leading-tight"
                            style={{
                              fontFamily: st.css.replace(/^(?:700\s+)?(?:italic\s+)?\d+px\s+/, ''),
                              fontStyle: 'italic',
                              fontWeight: st.id === 'classic' ? 700 : 400,
                              color: sigColor,
                            }}
                          >
                            {typedSigText.trim() || (isTr ? st.tr : st.en)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {sigMode === 'upload' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-[var(--line)] bg-[var(--surface)] p-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-[var(--ink)]">
                        {isTr ? 'Şeffaf PNG İmza Yükle' : 'Upload Transparent PNG Signature'}
                      </p>
                      <p className="text-[10.5px] text-[var(--muted)]">
                        {isTr
                          ? 'Şeffaf arka planlı imzanızı seçin, doğrudan PDF sayfasına yerleşsin.'
                          : 'Pick a transparent PNG signature to stamp onto the PDF page.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => sigPngInputRef.current?.click()}
                      className="morph-accent-btn flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-bold"
                    >
                      <ImagePlus className="h-3.5 w-3.5" />
                      <span>{isTr ? 'PNG Seç' : 'Pick PNG'}</span>
                    </button>
                  </div>
                )}

                {savedSignatures.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
                      {isTr ? 'Kayıtlı İmzalar (Tek dokunuşla uygula)' : 'Saved Signatures (Tap to apply)'}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {savedSignatures.map((sigUrl, idx) => (
                        <div
                          key={`${idx}-${sigUrl.slice(-16)}`}
                          className={`group relative flex items-center rounded-xl border p-1 transition ${
                            sigDataUrl === sigUrl
                              ? 'border-[var(--accent)] bg-white ring-2 ring-[var(--accent)]/35'
                              : 'border-[var(--line)] bg-white/95 hover:border-[var(--accent)]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => applySavedSignature(sigUrl)}
                            className="h-9 w-24 overflow-hidden rounded-lg bg-white"
                            title={isTr ? `Kayıtlı imza #${idx + 1}` : `Saved signature #${idx + 1}`}
                          >
                            <img src={sigUrl} alt="" className="h-full w-full object-contain" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const next = savedSignatures.filter((_, i) => i !== idx);
                              persistSavedSignatures(next);
                            }}
                            aria-label={isTr ? 'İmzayı sil' : 'Delete signature'}
                            className="relative ml-1 flex h-8 w-8 items-center justify-center rounded-lg text-slate-700 hover:bg-rose-500/10 hover:text-rose-700 after:absolute after:-inset-1.5 after:content-['']"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* [Roadmap 2 #19] Free Text / Date Stamp Overlay (works on ANY PDF including non-AcroForm) */}
              <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink)]">
                    <Stamp className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                    {isTr ? 'Serbest Metin / Tarih Damgası (Tüm PDF’lerde)' : 'Free Text / Date Stamp Overlay (Any PDF)'}
                  </span>
                  <span className="text-[10px] font-semibold text-[var(--muted)]">
                    {isTr ? 'Türkçe karakter uyumlu' : 'Unicode / TR safe'}
                  </span>
                </div>

                {/* 1-tap quick presets */}
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const d = new Date().toLocaleDateString(isTr ? 'tr-TR' : 'en-US');
                      setStampDraftText(d);
                      handleAddTextStamp(d, '#0f172a', false);
                    }}
                    className="min-h-[32px] rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[10.5px] font-bold text-[var(--ink)] hover:border-[var(--accent)]"
                  >
                    {isTr ? 'Bugünün Tarihi' : "Today's Date"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const lbl = isTr ? 'ONAYLANDI' : 'APPROVED';
                      setStampDraftText(lbl);
                      handleAddTextStamp(lbl, '#047857', true);
                    }}
                    className="min-h-[32px] rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 text-[10.5px] font-bold text-emerald-700 dark:text-emerald-300"
                  >
                    {isTr ? 'ONAYLANDI' : 'APPROVED'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const lbl = isTr ? 'GİZLİ' : 'CONFIDENTIAL';
                      setStampDraftText(lbl);
                      handleAddTextStamp(lbl, '#b91c1c', true);
                    }}
                    className="min-h-[32px] rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 text-[10.5px] font-bold text-rose-700 dark:text-rose-300"
                  >
                    {isTr ? 'GİZLİ' : 'CONFIDENTIAL'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const lbl = isTr ? 'TASLAK' : 'DRAFT';
                      setStampDraftText(lbl);
                      handleAddTextStamp(lbl, '#1d4ed8', true);
                    }}
                    className="min-h-[32px] rounded-lg border border-blue-500/35 bg-blue-500/10 px-2.5 text-[10.5px] font-bold text-blue-700 dark:text-blue-300"
                  >
                    {isTr ? 'TASLAK' : 'DRAFT'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={stampDraftText}
                    onChange={(e) => setStampDraftText(e.target.value)}
                    placeholder={isTr ? 'Özel metin, not veya tarih yazın...' : 'Enter custom text, note or date...'}
                    className="min-h-[38px] min-w-[160px] flex-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs text-[var(--ink)]"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddTextStamp()}
                    className="morph-accent-btn flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl px-3 text-xs font-bold"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{isTr ? 'Damga Ekle' : 'Add Stamp'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold text-[var(--muted)]">
                      {isTr ? 'Sayfa' : 'Page'}
                    </label>
                    <select
                      value={stampDraftPageMode}
                      onChange={(e) => setStampDraftPageMode(e.target.value as 'current' | 'all' | 'custom')}
                      className="min-h-[34px] w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-[11px] font-bold text-[var(--ink)]"
                    >
                      <option value="current">{isTr ? `Bu Sayfa (${signPageNum})` : `Current (${signPageNum})`}</option>
                      <option value="all">{isTr ? 'Tüm Sayfalar' : 'All Pages'}</option>
                      <option value="custom">{isTr ? 'Özel Sayfa #' : 'Page #'}</option>
                    </select>
                  </div>
                  {stampDraftPageMode === 'custom' && (
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-[var(--muted)]">
                        {isTr ? 'Sayfa No' : 'Page No'}
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={Math.max(1, pdfTotalPages || pages.length)}
                        value={stampDraftCustomPage}
                        onChange={(e) => setStampDraftCustomPage(e.target.value)}
                        className="min-h-[34px] w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 font-mono text-xs text-[var(--ink)]"
                      />
                    </div>
                  )}
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold text-[var(--muted)]">X / Y (%)</label>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        max={90}
                        value={stampDraftX}
                        onChange={(e) => setStampDraftX(Math.max(0, Math.min(90, Number(e.target.value) || 0)))}
                        aria-label="X %"
                        className="min-h-[34px] w-1/2 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-1.5 font-mono text-xs text-[var(--ink)]"
                      />
                      <input
                        type="number"
                        min={0}
                        max={92}
                        value={stampDraftY}
                        onChange={(e) => setStampDraftY(Math.max(0, Math.min(92, Number(e.target.value) || 0)))}
                        aria-label="Y %"
                        className="min-h-[34px] w-1/2 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-1.5 font-mono text-xs text-[var(--ink)]"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold text-[var(--muted)]">
                      {isTr ? 'Boyut (pt)' : 'Size (pt)'}
                    </label>
                    <select
                      value={stampDraftSize}
                      onChange={(e) => setStampDraftSize(Number(e.target.value) || 16)}
                      className="min-h-[34px] w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 font-mono text-xs text-[var(--ink)]"
                    >
                      {[11, 14, 16, 20, 26, 32].map((sz) => (
                        <option key={sz} value={sz}>
                          {sz} pt
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {SIG_COLORS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() => setStampDraftColor(c.hex)}
                        aria-label={isTr ? c.tr : c.en}
                        className={`h-6 w-6 rounded-full border-2 ${
                          stampDraftColor === c.hex ? 'border-[var(--accent)] scale-110' : 'border-[var(--line)]'
                        }`}
                        style={{backgroundColor: c.hex}}
                      />
                    ))}
                  </div>
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--muted)]">
                    <input
                      type="checkbox"
                      checked={stampDraftBordered}
                      onChange={(e) => setStampDraftBordered(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    <span>{isTr ? 'Çerçeveli Damga' : 'Bordered Stamp'}</span>
                  </label>
                </div>

                {textStamps.length > 0 && (
                  <div className="space-y-1 border-t border-[var(--line)] pt-2">
                    {textStamps.map((st) => (
                      <div
                        key={st.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="truncate font-bold" style={{color: st.color}}>
                          {st.text}
                        </span>
                        <span className="font-mono-num shrink-0 text-[10px] text-[var(--muted)]">
                          {st.pageNum === 0
                            ? isTr
                              ? 'Tümü'
                              : 'All'
                            : isTr
                              ? `S.${st.pageNum}`
                              : `P.${st.pageNum}`}{' '}
                          · {st.fontSize}pt
                        </span>
                        <button
                          type="button"
                          onClick={() => setTextStamps((prev) => prev.filter((item) => item.id !== st.id))}
                          aria-label={isTr ? 'Damgayı sil' : 'Delete stamp'}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] hover:text-[var(--danger)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* PDF Space Audit & AcroForm Field Filler */}
              {pdfAudit && (
                <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--ink)]">
                      {isTr ? 'PDF Alan Denetçisi & Formlar' : 'PDF Space Audit & Forms'}
                    </span>
                    <span className="font-mono-num rounded-md border border-[var(--line)] bg-[var(--surface)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-text)]">
                      ~%{pdfAudit.estimatedSavingsPct} {isTr ? 'tasarruf potansiyeli' : 'est. savings'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-3">
                    <div className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2">
                      <p className="text-[10px] text-[var(--muted)]">{isTr ? 'Boyut' : 'Size'}</p>
                      <p className="font-mono-num text-xs font-extrabold text-[var(--ink)]">
                        {formatBytes(pdfAudit.totalBytes)}
                      </p>
                    </div>
                    <div className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2">
                      <p className="text-[10px] text-[var(--muted)]">{isTr ? 'Sayfa Başına' : 'Per Page'}</p>
                      <p className="font-mono-num text-xs font-extrabold text-[var(--ink)]">
                        {formatBytes(pdfAudit.avgBytesPerPage)}
                      </p>
                    </div>
                    <div className="col-span-2 min-w-0 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2 sm:col-span-1">
                      <p className="text-[10px] text-[var(--muted)]">{isTr ? 'Form / Yer İmi' : 'Forms / TOC'}</p>
                      <p className="font-mono-num text-xs font-extrabold text-[var(--ink)]">
                        {pdfAudit.formFieldCount} / {pdfAudit.hasOutlines ? '✓' : '—'}
                      </p>
                    </div>
                  </div>
                  {pdfFormFields.length > 0 && (
                    <div className="space-y-2 border-t border-[var(--line)] pt-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-[var(--ink)]">
                          {isTr
                            ? `AcroForm Alanları (${pdfFormFields.length})`
                            : `AcroForm Fields (${pdfFormFields.length})`}
                        </span>
                        <label className="flex items-center gap-1.5 text-[10.5px] font-semibold text-[var(--muted)]">
                          <input
                            type="checkbox"
                            checked={flattenForm}
                            onChange={(e) => setFlattenForm(e.target.checked)}
                            className="accent-[var(--accent)]"
                          />
                          <span>{isTr ? 'Düzleştir (Kilitle)' : 'Flatten (Lock)'}</span>
                        </label>
                      </div>
                      <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                        {pdfFormFields.map((field) => (
                          <div key={field.name} className="flex items-center gap-2">
                            <span className="w-28 shrink-0 truncate text-[10.5px] font-semibold text-[var(--muted)]">
                              {field.name}
                            </span>
                            {field.kind === 'checkbox' ? (
                              <input
                                type="checkbox"
                                checked={Boolean(pdfFormValues[field.name])}
                                onChange={(e) =>
                                  setPdfFormValues((prev) => ({...prev, [field.name]: e.target.checked}))
                                }
                                className="h-4 w-4 accent-[var(--accent)]"
                              />
                            ) : (field.kind === 'dropdown' || field.kind === 'radio') &&
                              field.options &&
                              field.options.length > 0 ? (
                                <div className="relative min-w-0 flex-1">
                                  <select
                                    value={String(pdfFormValues[field.name] ?? '')}
                                    onChange={(e) =>
                                      setPdfFormValues((prev) => ({...prev, [field.name]: e.target.value}))
                                    }
                                    className="min-h-[38px] w-full appearance-none rounded-lg border border-[var(--line)] bg-[var(--surface)] pl-2.5 pr-7 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                                  >
                                    <option value="">{isTr ? 'Seçiniz...' : 'Select...'}</option>
                                    {field.options.map((opt) => (
                                      <option key={opt} value={opt}>
                                        {opt}
                                      </option>
                                    ))}
                                  </select>
                                  <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
                                </div>
                              ) : (
                                <input
                                  type="text"
                                  value={String(pdfFormValues[field.name] ?? '')}
                                  onChange={(e) =>
                                    setPdfFormValues((prev) => ({...prev, [field.name]: e.target.value}))
                                  }
                                  className="min-h-[38px] flex-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                                />
                            )}
                          </div>
                        ))}
                      </div>
                      <button
                        type="button"
                        disabled={busy || !pdfFile}
                        onClick={async () => {
                          if (!pdfFile) return;
                          setBusy(true);
                          try {
                            const {fillAndFlattenPdfForm} = await loadPdfProExtras();
                            const blob = await fillAndFlattenPdfForm(pdfFile, pdfFormValues, flattenForm);
                            const base = pdfFile.name.replace(/\.pdf$/i, '') || 'document';
                            onExportBlobs([{blob, name: `${base}_filled.pdf`}], isTr ? 'PDF Form' : 'PDF Form');
                            onShowToast?.(isTr ? 'Form doldurulup kaydedildi' : 'Form filled & saved');
                            onClose();
                          } catch {
                            onShowToast?.(isTr ? 'Form kaydedilemedi' : 'Failed to save form');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="morph-accent-btn flex min-h-[38px] w-full items-center justify-center rounded-xl text-xs font-extrabold"
                      >
                        {isTr ? 'Formu Doldur & PDF Kaydet' : 'Fill Form & Save PDF'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Optional Text Watermark Controls */}
              <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink)]">
                    <Type className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                    {isTr ? 'Metin Filigranı (Sayfada Sürükle)' : 'Text Watermark (Drag on Page)'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {wmEnabled && (
                      <button
                        type="button"
                        onClick={() => {
                          setWmScope((prev) => {
                            const next = prev === 'all' ? 'current' : 'all';
                            if (next === 'current') setWmPageNum(signPageNum);
                            return next;
                          });
                        }}
                        className="min-h-[36px] rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-bold text-[var(--ink)] hover:border-[var(--accent)]"
                      >
                        {wmScope === 'all'
                          ? isTr
                            ? 'Tüm Sayfalar'
                            : 'All Pages'
                          : isTr
                            ? `Sayfa ${wmPageNum}`
                            : `Page ${wmPageNum}`}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setWmEnabled((v) => !v);
                        if (!wmEnabled) {
                          setWmPageNum(signPageNum);
                          setSignToolMode('watermark');
                        }
                      }}
                      className={`min-h-[36px] rounded-xl px-3 text-[11px] font-bold ${
                        wmEnabled ? 'morph-accent-btn' : 'border border-[var(--line)] text-[var(--muted)]'
                      }`}
                    >
                      {wmEnabled ? (isTr ? 'Aktif' : 'ON') : isTr ? 'Ekle' : 'Enable'}
                    </button>
                  </div>
                </div>
                {wmEnabled && (
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={wmText}
                        onChange={(e) => setWmText(e.target.value)}
                        placeholder={isTr ? 'Örn: GİZLİ / MORPH' : 'e.g. CONFIDENTIAL'}
                        className="min-h-[40px] min-w-0 flex-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs text-[var(--ink)]"
                      />
                      <button
                        type="button"
                        onClick={() => setWmOverlay((p) => ({...p, diagonal: !p.diagonal}))}
                        className={`min-h-[40px] shrink-0 rounded-xl border px-3 text-xs font-bold ${
                          wmOverlay.diagonal
                            ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
                            : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
                        }`}
                      >
                        {wmOverlay.diagonal ? '30°' : '0°'}
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        {['#DC2626', '#0F172A', '#2563EB', '#64748B'].map((col) => (
                          <button
                            key={col}
                            type="button"
                            onClick={() => setWmOverlay((p) => ({...p, color: col}))}
                            className={`h-9 w-9 rounded-full border-2 ${
                              wmOverlay.color === col ? 'border-[var(--accent)] scale-110' : 'border-[var(--line)]'
                            }`}
                            style={{backgroundColor: col}}
                            aria-label={col}
                          />
                        ))}
                      </div>
                      <div className="flex items-center gap-1">
                        {[0.18, 0.3, 0.5, 0.75].map((op) => (
                          <button
                            key={op}
                            type="button"
                            onClick={() => setWmOverlay((p) => ({...p, opacity: op}))}
                            className={`min-h-[36px] rounded-lg border px-2.5 text-[11px] font-bold ${
                              Math.abs(wmOverlay.opacity - op) < 0.05
                                ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
                                : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
                            }`}
                          >
                            %{Math.round(op * 100)}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* PDF Subject Metadata Note */}
              <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3.5">
                <label className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink)]">
                  <FileText className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                  {isTr ? 'PDF Konu / Üstveri Notu (Metadata)' : 'PDF Subject / Metadata Note'}
                </label>
                <input
                  type="text"
                  value={subjectNote}
                  onChange={(e) => setSubjectNote(e.target.value)}
                  placeholder={isTr ? 'Örn: Dahili Belge' : 'e.g. Internal Document'}
                  className="mt-2 min-h-[40px] w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs text-[var(--ink)]"
                />
                <p className="mt-1.5 text-[10px] leading-snug text-[var(--muted)]">
                  {isTr
                    ? 'İsteğe bağlı olarak PDF belge özelliklerindeki Konu (Subject) alanına standart üstveri notu yazar.'
                    : 'Optionally writes a standard Subject metadata field to the PDF document properties.'}
                </p>
              </div>

              <button
                type="button"
                disabled={!pdfFile || busy}
                onClick={handleSaveSignedPdf}
                className="morph-accent-btn flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl text-xs font-extrabold shadow-md disabled:opacity-40"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                <span>{isTr ? 'İmzalı / Sansürlü PDF’i Kaydet' : 'Save Signed / Redacted PDF'}</span>
              </button>
            </div>
          )}

          {/* ==================== TAB 3: SMART ARCHIVE EXPLORER ==================== */}
          {tab === 'archive' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => zipInputRef.current?.click()}
                  className="flex min-h-[38px] min-w-0 max-w-full items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-1.5 text-xs font-bold text-[var(--ink)]"
                >
                  <Archive className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                  <span className="truncate">
                    {zipFile ? zipFile.name : isTr ? 'ZIP / RAR / 7z / TAR / GZ Aç' : 'Open ZIP / RAR / 7z / TAR / GZ'}
                  </span>
                  {zipFile && (
                    <span className="ml-1 rounded-md border border-[var(--line)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[var(--accent-text)]">
                      {archiveFormat}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => zipAddFileRef.current?.click()}
                  className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--accent)]/45 bg-[var(--accent)]/12 px-3 py-1.5 text-xs font-bold text-[var(--accent-text)]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{isTr ? 'Arşive Dosya Ekle' : 'Add Files'}</span>
                </button>
              {zipObj && (
                  <div className="ml-auto flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSaveAsSevenZip()}
                      className="flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1.5 text-xs font-bold text-[var(--ink)]"
                    >
                      <Download className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                      <span>.7z</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleSaveModifiedZip}
                      className="morph-accent-btn flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold shadow-xs"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>{isTr ? 'ZIP Kaydet' : 'Save ZIP'}</span>
                    </button>
                  </div>
                )}
              </div>

              {archiveLoading && (
                <div className="flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2.5 text-xs text-[var(--muted)]">
                  <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-text)]" />
                  <span>{isTr ? 'Arşiv motoru hazırlanıyor ve açılıyor…' : 'Loading archive engine & unpacking…'}</span>
                </div>
              )}

              {zipFile && archiveFormat === 'rar' && zipObj && (
                <p className="rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-1.5 text-[11px] text-[var(--muted)]">
                  {isTr
                    ? 'RAR arşivi salt-okunur çıkarıldı. Değişiklik yaparsan ZIP veya 7z olarak kaydedebilirsin.'
                    : 'RAR archive unpacked read-only. Any edits can be exported as ZIP or 7z.'}
                </p>
              )}

              {archiveNeedsPassword && (
                <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3">
                  <input
                    type="password"
                    value={archivePassword}
                    onChange={(e) => setArchivePassword(e.target.value)}
                    placeholder={isTr ? 'Şifreli RAR / 7z parolası' : 'Encrypted RAR / 7z password'}
                    className="h-9 min-w-[160px] flex-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs text-[var(--ink)]"
                  />
                  <button
                    type="button"
                    onClick={() => setArchiveReloadNonce((n) => n + 1)}
                    className="morph-accent-btn h-9 rounded-xl px-3 text-xs font-bold"
                  >
                    {isTr ? 'Kilidi Aç' : 'Unlock'}
                  </button>
                </div>
              )}

              {!zipObj && !archiveLoading && !archiveNeedsPassword && (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--line)] bg-[var(--inset)]/60 px-4 py-10 text-center">
                  <Archive className="mb-2.5 h-8 w-8 text-[var(--accent-text)] opacity-80" />
                  <p className="text-xs font-bold text-[var(--ink)]">
                    {isTr ? 'Henüz arşiv yüklenmedi' : 'No archive loaded yet'}
                  </p>
                  <p className="mt-1 max-w-[280px] text-[11px] leading-relaxed text-[var(--muted)]">
                    {isTr
                      ? 'ZIP, RAR, 7z, TAR, TAR.GZ veya GZ dosyası açarak içeriği inceleyebilir ya da yukarıdan dosya ekleyip yeni ZIP/7z oluşturabilirsin.'
                      : 'Open a ZIP, RAR, 7z, TAR, TAR.GZ, or GZ file to inspect its contents, or add files above to build a new ZIP/7z archive.'}
                  </p>
                </div>
              )}

              {zipObj && (
                <>
                  <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                    <div className="relative min-w-0 flex-1">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
                      <input
                        type="text"
                        value={zipSearch}
                        onChange={(e) => setZipSearch(e.target.value)}
                        placeholder={isTr ? 'Arşiv içinde dosya ara...' : 'Search inside archive...'}
                        className="min-h-[40px] w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] py-2 pl-8 pr-3 text-xs text-[var(--ink)]"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={busy || !zipEntries.some((e) => e.selected)}
                      onClick={handleExtractSelectedZip}
                      className="morph-accent-btn min-h-[40px] shrink-0 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-bold disabled:opacity-40"
                    >
                      {isTr
                        ? `Seçilenleri Çıkar (${zipEntries.filter((e) => e.selected).length})`
                        : `Extract Selected (${zipEntries.filter((e) => e.selected).length})`}
                    </button>
                  </div>

                  <div className="max-h-64 divide-y divide-[var(--line)] overflow-y-auto rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
                    {filteredZipEntries.map((row) => (
                      <div key={row.path} className="flex items-center gap-2 px-2.5 py-2">
                        <button
                          type="button"
                          onClick={() =>
                            setZipEntries((prev) =>
                              prev.map((r) => (r.path === row.path ? {...r, selected: !r.selected} : r))
                            )
                          }
                          aria-label={row.path}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--accent-text)] hover:bg-[var(--surface)]"
                        >
                          {row.selected ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4 text-[var(--muted)]" />}
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-mono text-xs text-[var(--ink)]">{row.path}</p>
                          <p className="font-mono-num text-[10px] text-[var(--muted)]">{formatBytes(row.size)}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handlePreviewZipEntry(row.path)}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]"
                          title={isTr ? 'Önizle' : 'Preview'}
                          aria-label={isTr ? 'Önizle' : 'Preview'}
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            zipObj.remove(row.path);
                            setZipEntries((prev) => prev.filter((r) => r.path !== row.path));
                          }}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-red-400"
                          title={isTr ? 'Arşivden Sil' : 'Remove from ZIP'}
                          aria-label={isTr ? 'Arşivden Sil' : 'Remove from ZIP'}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>

                  {zipPreview && (
                    <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="min-w-0 flex-1 truncate font-mono text-xs font-bold text-[var(--ink)]">
                          {zipPreview.name}
                        </span>
                        <button
                          type="button"
                          onClick={clearZipPreview}
                          aria-label={isTr ? 'Önizlemeyi kapat' : 'Close preview'}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      {zipPreview.kind === 'image' ? (
                        <img src={zipPreview.content} alt={zipPreview.name} className="max-h-56 w-full rounded-xl object-contain" />
                      ) : zipPreview.kind === 'pdf' && zipPreview.blob ? (
                        <div className="h-80 overflow-hidden rounded-xl border border-[var(--line)]">
                          <PdfCanvasViewer
                            file={zipPreview.blob}
                            fileName={zipPreview.name}
                            lang={lang}
                          />
                        </div>
                      ) : zipPreview.kind === 'audio' ? (
                        <audio src={zipPreview.content} controls className="w-full" />
                      ) : zipPreview.kind === 'video' ? (
                        <video
                          src={zipPreview.content}
                          controls
                          playsInline
                          className="max-h-56 w-full rounded-xl bg-black"
                        />
                      ) : zipPreview.kind === 'binary' ? (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-[var(--ink)]">
                              {isTr ? 'İkili (Binary) Dosya' : 'Binary File'}
                            </p>
                            <p className="font-mono-num mt-0.5 text-[11px] text-[var(--muted)]">
                              {(zipPreview.name.split('.').pop() || 'BIN').toUpperCase()} · {formatBytes(zipPreview.size ?? 0)}
                            </p>
                          </div>
                          {zipPreview.blob && (
                            <button
                              type="button"
                              onClick={() => {
                                if (!zipPreview.blob) return;
                                onExportBlobs(
                                  [{blob: zipPreview.blob, name: zipPreview.name.split('/').pop() || zipPreview.name}],
                                  isTr ? 'Akıllı Arşiv Gezgini' : 'Archive Explorer'
                                );
                                onClose();
                              }}
                              className="morph-accent-btn flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-bold"
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>{isTr ? 'Bu Dosyayı Çıkar' : 'Extract File'}</span>
                            </button>
                          )}
                        </div>
                      ) : (
                        <pre className="max-h-44 overflow-auto rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2.5 font-mono text-[11px] text-[var(--ink)] whitespace-pre-wrap">
                          {zipPreview.content}
                        </pre>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ==================== TAB 4: AUTOMATION PIPELINES ==================== */}
          {tab === 'pipeline' && (
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-[var(--ink)]">
                    {isTr
                      ? `Otomasyon Tarifleri (${pipelines.length})`
                      : `Automation Pipelines (${pipelines.length})`}
                  </p>
                  <p className="text-[11px] text-[var(--muted)]">
                    {isTr
                      ? `Çok adımlı işlemleri tek tuşla çalıştır · Stüdyo: ${studioFiles.length} dosya`
                      : `Run multi-step workflows in 1 tap · Studio: ${studioFiles.length} file(s)`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCreatingPipe((v) => !v)}
                  className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--accent)]/50 bg-[var(--accent)]/12 px-3 py-1.5 text-xs font-bold text-[var(--accent-text)]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{isTr ? 'Yeni Tarif' : 'New Recipe'}</span>
                </button>
              </div>

              {creatingPipe && (
                <div className="rounded-2xl border border-[var(--accent)]/40 bg-[var(--inset)] p-3.5 space-y-2.5">
                  <input
                    type="text"
                    value={newPipeName}
                    onChange={(e) => setNewPipeName(e.target.value)}
                    placeholder={isTr ? 'Tarif adı (örn. Reels Paketi)' : 'Recipe name (e.g. Reels Pack)'}
                    className="w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs font-bold text-[var(--ink)]"
                  />
                  <div className="space-y-1.5">
                    {newPipeSteps.map((st, i) => (
                      <div key={st.id} className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[10px] font-bold text-[var(--muted)]">{i + 1}.</span>
                        <div className="relative min-w-[180px] flex-1">
                          <select
                            value={st.type}
                            onChange={(e) => {
                              const nextType = e.target.value as PipelineStepType;
                              setNewPipeSteps((prev) =>
                                prev.map((x) =>
                                  x.id === st.id
                                    ? {...x, type: nextType, param: STEP_LABELS[nextType].defaultParam}
                                    : x
                                )
                              );
                            }}
                            className="min-h-[38px] w-full appearance-none rounded-lg border border-[var(--line)] bg-[var(--surface)] pl-2.5 pr-7 py-1.5 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                          >
                            {Object.entries(STEP_LABELS).map(([k, meta]) => (
                              <option key={k} value={k}>
                                {isTr ? meta.tr : meta.en}
                              </option>
                            ))}
                          </select>
                          <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
                        </div>
                        {STEP_LABELS[st.type].defaultParam !== undefined && (
                          <input
                            type="text"
                            value={st.param ?? ''}
                            onChange={(e) =>
                              setNewPipeSteps((prev) =>
                                prev.map((x) => (x.id === st.id ? {...x, param: e.target.value} : x))
                              )
                            }
                            placeholder={isTr ? STEP_LABELS[st.type].hintTr : STEP_LABELS[st.type].hintEn}
                            className="min-h-[38px] w-24 flex-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 py-1.5 font-mono text-xs text-[var(--ink)] sm:flex-none"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => setNewPipeSteps((prev) => prev.filter((x) => x.id !== st.id))}
                          aria-label={isTr ? 'Adımı sil' : 'Delete step'}
                          className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-red-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setNewPipeSteps((prev) => [
                          ...prev,
                          {id: `ns_${Date.now()}`, type: 'watermark_text', param: 'Morph'},
                        ])
                      }
                      className="min-h-[38px] rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-bold text-[var(--ink)]"
                    >
                      + {isTr ? 'Adım Ekle' : 'Add Step'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!newPipeName.trim() || newPipeSteps.length === 0) return;
                        const created: MorphPipeline = {
                          id: `pipe_${Date.now()}`,
                          name: newPipeName.trim(),
                          description: newPipeSteps
                            .map((s) => (isTr ? STEP_LABELS[s.type].tr : STEP_LABELS[s.type].en))
                            .join(' → '),
                          steps: newPipeSteps as unknown as MorphPipeline['steps'],
                          createdAt: Date.now(),
                        };
                        const next = [created, ...pipelines];
                        setPipelines(next);
                        savePipelines(next as unknown as MorphPipeline[]);
                        setSelectedPipeId(created.id);
                        setNewPipeName('');
                        setCreatingPipe(false);
                      }}
                      className="morph-accent-btn ml-auto min-h-[38px] rounded-xl px-4 py-1.5 text-xs font-bold"
                    >
                      {isTr ? 'Tarifi Kaydet' : 'Save Recipe'}
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                {pipelines.map((pipe) => (
                  <div
                    key={pipe.id}
                    className={`flex items-center gap-3 rounded-2xl border p-3.5 transition-colors ${
                      selectedPipeId === pipe.id
                        ? 'border-[var(--accent)] bg-[var(--accent)]/10'
                        : 'border-[var(--line)] bg-[var(--inset)]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-extrabold text-[var(--ink)]">{pipe.name}</p>
                      <p className="mt-0.5 text-[11px] text-[var(--muted)]">{pipe.description}</p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setSelectedPipeId(pipe.id);
                        void handleRunPipeline(pipe);
                      }}
                      className="morph-accent-btn flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold disabled:opacity-45"
                    >
                      {busy && selectedPipeId === pipe.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Play className="h-3.5 w-3.5" />
                      )}
                      <span>{isTr ? 'Çalıştır' : 'Run'}</span>
                    </button>
                    {!pipe.id.startsWith('pipe_web_pack') && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = pipelines.filter((p) => p.id !== pipe.id);
                          setPipelines(next);
                          savePipelines(next as unknown as MorphPipeline[]);
                        }}
                        aria-label={isTr ? 'Tarifi sil' : 'Delete recipe'}
                        className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--danger)]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ==================== TAB 5: PDF PASSWORD ENCRYPT / UNLOCK ==================== */}
          {tab === 'pdf_security' && (
            <div className="space-y-4">
              {pdfFile && pdfClass && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-1.5 text-[11px]">
                  <span
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-extrabold ${
                      pdfClass.kind === 'text'
                        ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-800 dark:text-emerald-200'
                        : pdfClass.kind === 'scanned'
                          ? 'border-amber-500/45 bg-amber-500/15 text-amber-900 dark:text-amber-200'
                          : 'border-sky-500/40 bg-sky-500/12 text-sky-900 dark:text-sky-200'
                    }`}
                  >
                    {pdfClass.kind === 'text'
                      ? isTr
                        ? 'Metin PDF'
                        : 'Text PDF'
                      : pdfClass.kind === 'scanned'
                        ? isTr
                          ? 'Taranmış PDF · OCR önerilir'
                          : 'Scanned PDF · OCR recommended'
                        : isTr
                          ? 'Hibrit PDF'
                          : 'Hybrid PDF'}
                  </span>
                  <span className="text-[var(--muted)]">
                    {isTr
                      ? `${pdfClass.totalPages} sayfa · ort. ${pdfClass.avgCharsPerPage} karakter/sayfa`
                      : `${pdfClass.totalPages} page(s) · avg ${pdfClass.avgCharsPerPage} chars/page`}
                    {pdfClass.kind === 'hybrid'
                      ? isTr
                        ? ` · ${pdfClass.textPages} metin / ${pdfClass.scannedPages} taranmış`
                        : ` · ${pdfClass.textPages} text / ${pdfClass.scannedPages} scanned`
                      : ''}
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => pdfInputRef.current?.click()}
                  className="flex min-h-[42px] min-w-0 max-w-full items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-1.5 text-xs font-bold text-[var(--ink)] hover:border-[var(--accent)]"
                >
                  <Upload className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                  <span className="truncate">
                    {pdfFile ? pdfFile.name : isTr ? 'PDF Dosyası Seç' : 'Pick PDF File'}
                  </span>
                </button>
                {pdfFile && (
                  <span className="font-mono-num text-[11px] font-semibold text-[var(--muted)]">
                    {formatBytes(pdfFile.size)}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setSecMode('encrypt')}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-bold transition-colors ${
                    secMode === 'encrypt'
                      ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
                      : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  <Lock className="h-4 w-4 shrink-0" />
                  <span className="truncate">{isTr ? 'Şifrele' : 'Encrypt'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSecMode('unlock')}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-bold transition-colors ${
                    secMode === 'unlock'
                      ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
                      : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  <Unlock className="h-4 w-4 shrink-0" />
                  <span className="truncate">{isTr ? 'Kilidi Aç' : 'Unlock'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSecMode('sanitize')}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-bold transition-colors ${
                    secMode === 'sanitize'
                      ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
                      : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  <Sparkles className="h-4 w-4 shrink-0" />
                  <span className="truncate">{isTr ? 'Temizle' : 'Sanitize'}</span>
                </button>
              </div>

              <div className="space-y-3 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-4">
                {secMode === 'sanitize' ? (
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-[var(--ink)]">
                      {isTr
                        ? 'PDF Temizleme (JavaScript, Gömülü Ekler ve Üstveri)'
                        : 'PDF Sanitization (JavaScript, Embedded Files & Metadata)'}
                    </p>
                    <p className="text-[11px] leading-relaxed text-[var(--muted)]">
                      {isTr
                        ? 'Belgedeki gömülü JavaScript eylemlerini, ekli dosyaları ve yazar/başlık üstverilerini güvenli biçimde temizler.'
                        : 'Safely strips embedded JavaScript actions, attached files, and document metadata fields from the PDF.'}
                    </p>
                    {sanitizeReport && (
                      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] font-semibold text-emerald-400">
                        {isTr
                          ? `Son temizlik: ${sanitizeReport.jsActionsRemoved} JS, ${sanitizeReport.embeddedFilesRemoved} ek, ${sanitizeReport.metadataCleared.length} üstveri alanı temizlendi.`
                          : `Last sanitize: removed ${sanitizeReport.jsActionsRemoved} JS actions, ${sanitizeReport.embeddedFilesRemoved} attachments, ${sanitizeReport.metadataCleared.length} metadata fields.`}
                      </div>
                    )}
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-bold text-[var(--ink)]">
                      {secMode === 'encrypt'
                        ? isTr
                          ? 'Açılış Parolası'
                          : 'Open Password'
                        : isTr
                          ? 'Mevcut PDF Parolası'
                          : 'Current PDF Password'}
                    </label>
                    <div className="relative mt-1.5">
                      <input
                        type={secShowPwd ? 'text' : 'password'}
                        value={secPassword}
                        onChange={(e) => setSecPassword(e.target.value)}
                        placeholder={
                          secMode === 'encrypt'
                            ? isTr
                              ? 'PDF açılış parolası belirle…'
                              : 'Enter open password…'
                            : isTr
                              ? 'Kilidi açmak için parolayı gir…'
                              : 'Enter password to unlock…'
                        }
                        className="min-h-[44px] w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] pl-3.5 pr-11 text-sm font-medium text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                      />
                      <button
                        type="button"
                        onClick={() => setSecShowPwd((v) => !v)}
                        aria-label={secShowPwd ? (isTr ? 'Gizle' : 'Hide') : isTr ? 'Göster' : 'Show'}
                        className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--muted)] hover:text-[var(--ink)]"
                      >
                        {secShowPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                )}

                {secMode === 'encrypt' && (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-[var(--ink)]">
                        {isTr ? 'Yönetici Parolası (İsteğe Bağlı)' : 'Owner Password (Optional)'}
                      </label>
                      <input
                        type={secShowPwd ? 'text' : 'password'}
                        value={secOwnerPassword}
                        onChange={(e) => setSecOwnerPassword(e.target.value)}
                        placeholder={
                          isTr ? 'Boş bırakılırsa açılış parolası kullanılır' : 'Defaults to open password'
                        }
                        className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 text-sm font-medium text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                      />
                    </div>

                    <div className="space-y-2 pt-1">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                        {isTr ? 'Belge İzinleri' : 'Document Permissions'}
                      </p>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <button
                          type="button"
                          onClick={() => setSecAllowPrint((v) => !v)}
                          className={`flex min-h-[42px] items-center gap-2 rounded-xl border px-3 text-xs font-semibold ${
                            secAllowPrint
                              ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--ink)]'
                              : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
                          }`}
                        >
                          <Check className={`h-3.5 w-3.5 shrink-0 ${secAllowPrint ? 'text-[var(--accent-text)]' : 'opacity-25'}`} />
                          <span className="break-normal">{isTr ? 'Yazdırma' : 'Printing'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSecAllowCopy((v) => !v)}
                          className={`flex min-h-[42px] items-center gap-2 rounded-xl border px-3 text-xs font-semibold ${
                            secAllowCopy
                              ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--ink)]'
                              : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
                          }`}
                        >
                          <Check className={`h-3.5 w-3.5 shrink-0 ${secAllowCopy ? 'text-[var(--accent-text)]' : 'opacity-25'}`} />
                          <span className="break-normal">{isTr ? 'Kopyalama' : 'Copying'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSecAllowModify((v) => !v)}
                          className={`flex min-h-[42px] items-center gap-2 rounded-xl border px-3 text-xs font-semibold ${
                            secAllowModify
                              ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--ink)]'
                              : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
                          }`}
                        >
                          <Check className={`h-3.5 w-3.5 shrink-0 ${secAllowModify ? 'text-[var(--accent-text)]' : 'opacity-25'}`} />
                          <span className="break-normal">{isTr ? 'Düzenleme' : 'Modifying'}</span>
                        </button>
                      </div>
                    </div>
                  </>
                )}

                <button
                  type="button"
                  disabled={!pdfFile || (secMode !== 'sanitize' && !secPassword) || busy}
                  onClick={() => void handleRunPdfSecurity()}
                  className="morph-accent-btn flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-[var(--accent)]/60 px-4 text-sm font-bold shadow-md disabled:opacity-45"
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : secMode === 'encrypt' ? (
                    <Lock className="h-4 w-4" />
                  ) : secMode === 'sanitize' ? (
                    <Sparkles className="h-4 w-4" />
                  ) : (
                    <Unlock className="h-4 w-4" />
                  )}
                  <span className="break-normal">
                    {secMode === 'encrypt'
                      ? isTr
                        ? 'PDF’yi Şifrele ve Kaydet'
                        : 'Encrypt & Save PDF'
                      : secMode === 'sanitize'
                        ? isTr
                          ? 'PDF’yi Temizle ve Kaydet'
                          : 'Sanitize & Save PDF'
                        : isTr
                          ? 'PDF Kilidini Aç ve Kaydet'
                          : 'Unlock & Save PDF'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <PdfReaderModal
        open={readerPage !== null}
        file={pdfFile}
        fileName={pdfFile?.name ?? 'document.pdf'}
        lang={lang}
        initialPage={readerPage ?? 1}
        onClose={() => setReaderPage(null)}
        onExportAnnotatedPdf={(blob, name) => {
          onExportBlobs([{blob, name}], isTr ? 'PDF Not & İşaretleme' : 'Annotated PDF');
          setReaderPage(null);
        }}
      />

      {directEditSession && pdfFile && (
        <React.Suspense fallback={null}>
          <LazyPdfDirectEditModal
            pdfDoc={directEditSession.pdfDoc}
            sourceBytes={directEditSession.sourceBytes}
            fileName={pdfFile.name}
            initialPage={1}
            totalPages={directEditSession.totalPages}
            lang={lang}
            onClose={() => {
              closeDirectEditSession();
            }}
            onSavedPdf={(blob: Blob, name: string) => {
              onExportBlobs([{blob, name}], isTr ? 'PDF Doğrudan Metin Düzenle' : 'Direct PDF Edit');
              closeDirectEditSession();
            }}
          />
        </React.Suspense>
      )}

      {showAdvTools && pdfFile && (
        <React.Suspense fallback={null}>
          <LazyPdfAdvancedToolsPanel
            open={showAdvTools}
            file={pdfFile}
            fileName={pdfFile.name}
            lang={lang}
            onClose={() => setShowAdvTools(false)}
            onExportPdf={(blob, name, label) => {
              onExportBlobs([{blob, name}], label);
              setShowAdvTools(false);
            }}
            onToast={onShowToast}
          />
        </React.Suspense>
      )}
    </div>
  );
};
