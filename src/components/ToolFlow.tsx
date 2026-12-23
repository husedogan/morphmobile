import React, {Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUp,
  AudioLines,
  Bolt,
  Camera,
  Check,
  ChevronDown,
  Clapperboard,
  ClipboardPaste,
  Contact,
  Contrast,
  Copy,
  Crop,
  Download,
  Droplets,
  Eye,
  EyeOff,
  FileArchive,
  FileCheck2,
  FileImage,
  FileMinus,
  FileOutput,
  FileText,
  Film,
  FlipHorizontal,
  FlipVertical,
  Gauge,
  Globe,
  Grid,
  Hash,
  Headphones,
  Info,
  Layers,
  LayoutGrid,
  Link2,
  Loader2,
  Lock,
  MapPin,
  Maximize2,
  Minimize2,
  Minus,
  Music,
  Package,
  Pause,
  PenLine,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  RotateCw,
  ScanLine,
  ScanText,
  Scissors,
  Search,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  SquareSplitHorizontal,
  Table2,
  Tag,
  Trash2,
  Type,
  Undo2,
  Unlock,
  VolumeX,
  WifiOff,
  X,
  ZoomIn,
} from 'lucide-react';
import {PDFDocument, StandardFonts, rgb} from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import {Lang, t} from '../data/i18n';
import {
  ALL_TOOLS,
  DownloadEngineId,
  ENCODABLE_IMAGE_FORMATS,
  ExportItem,
  PickedFile,
  Prefs,
  SERVER_TOOLS,
  DeviceOptimalVeSizingResult,
  ServerToolDef,
  ToolDef,
  ToolId,
  computeDeviceOptimalVeSizing,
  convertTargetsForSelection,
  formatBytes,
  serverToolsForSelection,
  toolsForSelection,
} from '../data/models';
import {
  BatchRenameRules,
  InspectedFileInfo,
  computeBatchRenamedNames,
  inspectPickedFile,
  normalizeSha256Input,
} from '../engine/fileInspector';
import {ExifSummary, readImageExif} from '../engine/exifReader';
import {LinkDownloaderPro} from './LinkDownloaderPro';
import {
  CollageCellTransform,
  DEFAULT_SCAN_CORNERS,
  DecodedImage,
  FilterPreset,
  MockupBgPreset,
  MockupFrameStyle,
  PerspectiveCorners,
  RedactBox,
  RedactStyle,
  ScanMode,
  SocialAspect,
  SocialFillMode,
  WatermarkPosition,
  compressImageBlob,
  computeCollageLayout,
  computeStraightenScale,
  convertImageBlob,
  decodeImage,
  preprocessImageForOcr,
  readImageDpiFromBlob,
  renderCollageToCanvas,
  renderEditedToCanvas,
  renderFilteredToCanvas,
  renderFrameToCanvas,
  renderMockupToCanvas,
  renderPassportGridToCanvas,
  renderRedactToCanvas,
  renderScanDocToCanvas,
  renderSocialFitToCanvas,
  renderWatermarkToCanvas,
} from '../engine/imaging';
import {extractRealAudioWaveform} from '../engine/audioEngine';
import {runLocalFfmpegTool} from '../engine/ffmpegOps';
import {lazyWithRetry} from '../engine/lazyRetry';
import {saveExportItems} from '../engine/libraryDb';
import {EngineCardInfo, getAllEnginesStatus} from '../engine/morphEnginesBridge';
import {isNativeApp, saveOrDownloadBlob, shareNativeOrWebBlob} from '../engine/nativeBridge';
import {extractDocumentText} from '../engine/officeOps';
import {ensurePdfWorker} from '../engine/pdfOps';
import {fileExtLower, isQuickViewOfficeExt, isRichDocumentExt} from '../engine/previewParsers';
import {ToolOptions} from '../engine/processor';
import {NleProjectState} from '../engine/videoTimelineEngine';
import {CropEditor, CropRect} from './CropEditor';
import {AudioEffectPreview, AudioEffectToolId} from './AudioEffectPreview';
import {FileThumb} from './FileThumb';
import {LongPressTruncatedText} from './LongPressFullName';
import {MediaJoinTimeline} from './MediaJoinTimeline';
import {MediaRangeMode, MediaRangeTrimmer} from './MediaRangeTrimmer';
import {
  PdfExtractVisualPicker,
  PdfNupVisualPreview,
  PdfQuickPagePreview,
  PdfRemoveVisualPicker,
  PdfRotateVisualPicker,
  PdfSplitVisualPicker,
  PdfStampVisualPreview,
  PdfWatermarkVisualPreview,
} from './PdfVisualTools';
import {PdfCanvasViewer, PdfReaderModal} from './PdfCanvasViewer';
import type {VideoEditorState, VideoEditorTab} from './VideoEditor';
import type {LinkDownloadFailureState} from './LinkDownloaderPro';
import {BottomProgressBarCard} from './JobOverlay';

export interface ToolFlowBottomJobBar {
  status: 'running' | 'done';
  pct: number;
  elapsedSec: number;
  indeterminate?: boolean;
  stepLabel?: string;
  sourceDomain?: string;
  accelMultiplier?: number | null;
  onExpand: () => void;
  onCancel: () => void;
  onSwitchToCapsule?: () => void;
  onDownloadDone?: () => void;
}

const ConfigShellJobContext = React.createContext<ToolFlowBottomJobBar | null>(null);

// [Roadmap 2 #18, #19 & 3C, 4] Extended OCR languages, filename templating, AVIF, batch crop, metadata write & searchable PDF OCR helpers
type ExtendedOcrLang = 'tur+eng' | 'tur' | 'eng' | 'deu' | 'fra' | 'spa' | 'ara' | 'rus';

interface CustomExportResultState {
  title: string;
  items: Array<{id: string; name: string; blob: Blob; mime: string}>;
  notice?: string;
}

function sanitizeOutputStem(raw: string, fallback: string): string {
  const cleaned = raw.replace(/[<>:"/\\|?*\x00-\x1F]+/g, '_').replace(/\s+/g, ' ').trim();
  return cleaned || fallback;
}

function formatDateIso(ts: number): string {
  const d = new Date(Number.isFinite(ts) && ts > 0 ? ts : Date.now());
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function applyFilenameTemplate(
  baseName: string,
  toolSlug: string,
  ext: string,
  template?: string
): string {
  const cleanExt = ext.replace(/^\.+/, '').toLowerCase() || 'bin';
  const tpl = (template || '').trim();
  const now = new Date();
  const dateStr = formatDateIso(now.getTime());
  const timeStr = `${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
  const stem = tpl
    ? tpl
        .replace(/\{name\}/gi, baseName)
        .replace(/\{tool\}/gi, toolSlug)
        .replace(/\{date\}/gi, dateStr)
        .replace(/\{time\}/gi, timeStr)
        .replace(/\{ext\}/gi, cleanExt)
    : `${baseName}_${toolSlug}`;
  const safeStem = sanitizeOutputStem(stem, `${baseName}_${toolSlug}`);
  if (safeStem.toLowerCase().endsWith(`.${cleanExt}`)) return safeStem;
  return `${safeStem}.${cleanExt}`;
}

function mimeForExt(ext: string): string {
  const e = ext.toLowerCase().replace(/^\.+/, '');
  if (e === 'jpg' || e === 'jpeg') return 'image/jpeg';
  if (e === 'png') return 'image/png';
  if (e === 'webp') return 'image/webp';
  if (e === 'avif') return 'image/avif';
  if (e === 'gif') return 'image/gif';
  if (e === 'bmp') return 'image/bmp';
  if (e === 'svg') return 'image/svg+xml';
  if (e === 'ico') return 'image/x-icon';
  if (e === 'pdf') return 'application/pdf';
  if (e === 'txt') return 'text/plain;charset=utf-8';
  if (e === 'html') return 'text/html;charset=utf-8';
  if (e === 'mp4') return 'video/mp4';
  if (e === 'webm') return 'video/webm';
  if (e === 'mp3') return 'audio/mpeg';
  if (e === 'wav') return 'audio/wav';
  if (e === 'm4a') return 'audio/mp4';
  if (e === 'ogg') return 'audio/ogg';
  return 'application/octet-stream';
}

// [Roadmap 2 #18] Real AVIF canvas encoder with graceful WebP fallback when browser lacks AVIF encoding
async function encodeImageAvifWithFallback(
  file: File | Blob,
  quality: number,
  maxDim?: number
): Promise<{blob: Blob; ext: 'avif' | 'webp'; fellBack: boolean}> {
  const decoded = await decodeImage(file, maxDim && maxDim > 0 ? maxDim : 4096);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, decoded.width);
  canvas.height = Math.max(1, decoded.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    decoded.bitmap.close();
    throw new Error('Canvas 2D context unavailable.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(decoded.bitmap, 0, 0, canvas.width, canvas.height);
  decoded.bitmap.close();

  const q = Math.max(0.1, Math.min(1, quality / 100));
  const avifBlob = await new Promise<Blob | null>((resolve) => {
    try {
      canvas.toBlob((b) => resolve(b), 'image/avif', q);
    } catch {
      resolve(null);
    }
  });

  if (avifBlob && avifBlob.type === 'image/avif' && avifBlob.size > 0) {
    canvas.width = 0;
    canvas.height = 0;
    return {blob: avifBlob, ext: 'avif', fellBack: false};
  }

  const webpBlob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((b) => resolve(b), 'image/webp', q);
  });
  canvas.width = 0;
  canvas.height = 0;
  if (!webpBlob) throw new Error('Image encoding failed.');
  return {blob: webpBlob, ext: 'webp', fellBack: true};
}

// [Roadmap 3C] Extended Cropper supporting 90° Rotate, Flip H/V, Straighten, Circle Avatar Mask & Batch
async function cropImageWithTransforms(
  file: File | Blob,
  srcExt: string,
  rect: CropRect,
  quality = 92
): Promise<{blob: Blob; ext: string}> {
  const decoded = await decodeImage(file);
  const rot90 = ((rect.rotate90Deg ?? 0) % 360 + 360) % 360;
  const swap = rot90 === 90 || rot90 === 270;
  const baseW = swap ? decoded.height : decoded.width;
  const baseH = swap ? decoded.width : decoded.height;

  // Step 1: Apply 90° rotation + Flip H/V + Straighten onto oriented canvas
  const oriented = document.createElement('canvas');
  oriented.width = Math.max(1, baseW);
  oriented.height = Math.max(1, baseH);
  const octx = oriented.getContext('2d');
  if (!octx) {
    decoded.bitmap.close();
    throw new Error('Canvas 2D context unavailable.');
  }
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';
  octx.save();
  octx.translate(oriented.width / 2, oriented.height / 2);
  const angleDeg = rect.angleDeg ?? 0;
  if (angleDeg !== 0) {
    const scaleFactor = computeStraightenScale(oriented.width, oriented.height, angleDeg);
    octx.scale(scaleFactor, scaleFactor);
    octx.rotate((angleDeg * Math.PI) / 180);
  }
  octx.scale(rect.flipH ? -1 : 1, rect.flipV ? -1 : 1);
  if (rot90 !== 0) {
    octx.rotate((rot90 * Math.PI) / 180);
  }
  octx.drawImage(decoded.bitmap, -decoded.width / 2, -decoded.height / 2);
  octx.restore();
  decoded.bitmap.close();

  // Step 2: Crop normalized rectangle
  const sx = Math.max(0, Math.min(oriented.width - 1, Math.round(rect.left * oriented.width)));
  const sy = Math.max(0, Math.min(oriented.height - 1, Math.round(rect.top * oriented.height)));
  const ex = Math.max(sx + 1, Math.min(oriented.width, Math.round(rect.right * oriented.width)));
  const ey = Math.max(sy + 1, Math.min(oriented.height, Math.round(rect.bottom * oriented.height)));
  const outW = Math.max(1, ex - sx);
  const outH = Math.max(1, ey - sy);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const ctx = outCanvas.getContext('2d');
  if (!ctx) {
    oriented.width = 0;
    oriented.height = 0;
    throw new Error('Canvas 2D context unavailable.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const targetExt = rect.circleMask
    ? 'png'
    : ['png', 'webp'].includes(srcExt.toLowerCase())
      ? srcExt.toLowerCase()
      : 'jpg';
  const targetMime = targetExt === 'png' ? 'image/png' : targetExt === 'webp' ? 'image/webp' : 'image/jpeg';

  if (targetExt === 'jpg') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, outW, outH);
  }

  if (rect.circleMask) {
    const r = Math.min(outW, outH) / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(outW / 2, outH / 2, r, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(oriented, sx, sy, outW, outH, 0, 0, outW, outH);
    ctx.restore();
  } else {
    ctx.drawImage(oriented, sx, sy, outW, outH, 0, 0, outW, outH);
  }
  oriented.width = 0;
  oriented.height = 0;

  const blob = await new Promise<Blob | null>((resolve) =>
    outCanvas.toBlob((b) => resolve(b), targetMime, targetExt === 'png' ? undefined : quality / 100)
  );
  outCanvas.width = 0;
  outCanvas.height = 0;
  if (!blob) throw new Error('Crop encoding failed.');
  return {blob, ext: targetExt};
}

// [Roadmap 4] Real PNG tEXt chunk & JPEG COM marker binary metadata writers
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32Bytes(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c = CRC32_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function encodeLatin1Bytes(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    out[i] = code <= 0xff ? code : 0x3f;
  }
  return out;
}

function buildPngTextChunk(keyword: string, value: string): Uint8Array {
  const keyBytes = encodeLatin1Bytes(keyword.slice(0, 79));
  const valBytes = encodeLatin1Bytes(value);
  const dataLen = keyBytes.length + 1 + valBytes.length;
  const chunk = new Uint8Array(12 + dataLen);
  const dv = new DataView(chunk.buffer);
  dv.setUint32(0, dataLen, false);
  chunk[4] = 0x74; // 't'
  chunk[5] = 0x45; // 'E'
  chunk[6] = 0x58; // 'X'
  chunk[7] = 0x74; // 't'
  chunk.set(keyBytes, 8);
  chunk[8 + keyBytes.length] = 0;
  chunk.set(valBytes, 9 + keyBytes.length);
  const crc = crc32Bytes(chunk.subarray(4, 8 + dataLen));
  dv.setUint32(8 + dataLen, crc, false);
  return chunk;
}

async function injectPngTextMetadata(
  pngBlob: Blob,
  entries: Array<{key: string; value: string}>
): Promise<Blob> {
  const valid = entries.filter((e) => e.value.trim().length > 0);
  if (valid.length === 0) return pngBlob;
  const bytes = new Uint8Array(await pngBlob.arrayBuffer());
  if (bytes.length < 33 || bytes[0] !== 0x89 || bytes[1] !== 0x50) return pngBlob;
  // Find IEND chunk (last 12 bytes in standard canvas PNG, or scan chunks)
  let offset = 8;
  let iendOffset = bytes.length - 12;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  while (offset + 12 <= bytes.length) {
    const len = dv.getUint32(offset, false);
    const type =
      String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
    if (type === 'IEND') {
      iendOffset = offset;
      break;
    }
    offset += 12 + len;
  }
  const textChunks = valid.map((e) => buildPngTextChunk(e.key, e.value.trim()));
  const extraLen = textChunks.reduce((sum, c) => sum + c.length, 0);
  const merged = new Uint8Array(bytes.length + extraLen);
  merged.set(bytes.subarray(0, iendOffset), 0);
  let pos = iendOffset;
  for (const ch of textChunks) {
    merged.set(ch, pos);
    pos += ch.length;
  }
  merged.set(bytes.subarray(iendOffset), pos);
  return new Blob([merged], {type: 'image/png'});
}

async function injectJpegCommentMetadata(jpegBlob: Blob, comment: string): Promise<Blob> {
  const clean = comment.trim();
  if (!clean) return jpegBlob;
  const bytes = new Uint8Array(await jpegBlob.arrayBuffer());
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return jpegBlob;
  const commentBytes = new TextEncoder().encode(clean.slice(0, 60000));
  const segLen = commentBytes.length + 2;
  const seg = new Uint8Array(2 + segLen);
  seg[0] = 0xff;
  seg[1] = 0xfe; // JPEG COM marker
  seg[2] = (segLen >>> 8) & 0xff;
  seg[3] = segLen & 0xff;
  seg.set(commentBytes, 4);
  const merged = new Uint8Array(bytes.length + seg.length);
  merged.set(bytes.subarray(0, 2), 0);
  merged.set(seg, 2);
  merged.set(bytes.subarray(2), 2 + seg.length);
  return new Blob([merged], {type: 'image/jpeg'});
}

function transliterateForWinAnsi(text: string): string {
  const map: Record<string, string> = {
    ç: 'c', Ç: 'C', ğ: 'g', Ğ: 'G', ı: 'i', İ: 'I',
    ö: 'o', Ö: 'O', ş: 's', Ş: 'S', ü: 'u', Ü: 'U',
    '—': '-', '–': '-', '’': "'", '‘': "'", '“': '"', '”': '"', '…': '...',
  };
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (map[ch]) {
      out += map[ch];
    } else {
      const code = ch.charCodeAt(0);
      if (code >= 0x20 && code <= 0x7e) out += ch;
      else if (code >= 0xa0 && code <= 0xff) out += ch;
      else out += ' ';
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

// [Roadmap 2 #19] Scanned PDF -> OCR Text or Searchable PDF (invisible selectable text layer via pdf-lib)
async function runPdfOcrEngine(
  file: File,
  ocrLang: ExtendedOcrLang,
  outputMode: 'txt' | 'searchable_pdf',
  onProgress: (pct: number, label: string) => void
): Promise<{text: string; pdfBlob?: Blob; pageCount: number; processedPages: number}> {
  await ensurePdfWorker();
  const rawBytes = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({data: rawBytes.slice()});
  const pdfDoc = await loadingTask.promise;
  const totalPages = pdfDoc.numPages;
  const maxPages = Math.min(totalPages, 30);
  const Tesseract = await import('tesseract.js');

  let outPdf: PDFDocument | null = null;
  let helvFont: Awaited<ReturnType<PDFDocument['embedFont']>> | null = null;
  if (outputMode === 'searchable_pdf') {
    outPdf = await PDFDocument.load(rawBytes, {ignoreEncryption: true});
    helvFont = await outPdf.embedFont(StandardFonts.Helvetica);
  }

  const textChunks: string[] = [];
  const renderScale = 1.75;

  for (let p = 1; p <= maxPages; p++) {
    const page = await pdfDoc.getPage(p);
    const viewport = page.getViewport({scale: renderScale});
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({canvasContext: ctx, viewport, canvas}).promise;

    const res = await Tesseract.recognize(canvas, ocrLang, {
      logger: (m) => {
        if (typeof m.progress === 'number') {
          const overall = Math.round((((p - 1) + m.progress) / maxPages) * 95);
          onProgress(Math.max(5, Math.min(98, overall)), `${p}/${maxPages}`);
        }
      },
    });

    const pageText = (res.data?.text || '').trim();
    textChunks.push(`--- Sayfa ${p} / Page ${p} ---\n${pageText || '(Boş / Empty)'}`);

    if (outPdf && helvFont) {
      const pdfPage = outPdf.getPage(p - 1);
      const {width: pdfW, height: pdfH} = pdfPage.getSize();
      const sx = pdfW / canvas.width;
      const sy = pdfH / canvas.height;
      const ocrData = res.data as unknown as {
        lines?: Array<{text?: string; bbox?: {x0: number; y0: number; x1: number; y1: number}}>;
        blocks?: Array<{
          paragraphs?: Array<{
            lines?: Array<{text?: string; bbox?: {x0: number; y0: number; x1: number; y1: number}}>;
          }>;
        }>;
      };
      const lines: Array<{text?: string; bbox?: {x0: number; y0: number; x1: number; y1: number}}> = [];
      if (Array.isArray(ocrData.lines) && ocrData.lines.length > 0) {
        lines.push(...ocrData.lines);
      } else if (Array.isArray(ocrData.blocks)) {
        for (const blk of ocrData.blocks) {
          for (const para of blk.paragraphs ?? []) {
            for (const ln of para.lines ?? []) lines.push(ln);
          }
        }
      }

      if (lines.length > 0) {
        for (const ln of lines) {
          const safeText = transliterateForWinAnsi(ln.text || '');
          if (!safeText || !ln.bbox) continue;
          const x = Math.max(0, ln.bbox.x0 * sx);
          const boxH = Math.max(4, (ln.bbox.y1 - ln.bbox.y0) * sy);
          const y = Math.max(2, pdfH - ln.bbox.y1 * sy);
          const fontSize = Math.max(5, Math.min(32, boxH * 0.82));
          try {
            pdfPage.drawText(safeText, {
              x,
              y,
              size: fontSize,
              font: helvFont,
              color: rgb(0, 0, 0),
              opacity: 0.001,
            });
          } catch {
            // Skip unencodable line safely
          }
        }
      } else if (pageText) {
        // Fallback: embed full page text lines invisibly at top margin if bbox lines absent
        const fallbackLines = pageText.split(/\r?\n/).slice(0, 80);
        fallbackLines.forEach((line, idx) => {
          const safeText = transliterateForWinAnsi(line);
          if (!safeText) return;
          try {
            pdfPage.drawText(safeText, {
              x: 16,
              y: Math.max(12, pdfH - 20 - idx * 10),
              size: 8,
              font: helvFont!,
              color: rgb(0, 0, 0),
              opacity: 0.001,
            });
          } catch {
            // Skip safely
          }
        });
      }
    }

    canvas.width = 0;
    canvas.height = 0;
  }

  await (pdfDoc as unknown as {destroy?: () => Promise<void>}).destroy?.();
  let pdfBlob: Blob | undefined;
  if (outPdf) {
    const saved = await outPdf.save({useObjectStreams: true});
    const copy = new Uint8Array(saved.byteLength);
    copy.set(saved);
    pdfBlob = new Blob([copy], {type: 'application/pdf'});
  }
  onProgress(100, `${maxPages}/${maxPages}`);
  return {
    text: textChunks.join('\n\n'),
    pdfBlob,
    pageCount: totalPages,
    processedPages: maxPages,
  };
}

// [Roadmap 2 #18 & 3C] Shared Export Result Overlay for ToolFlow local Pro exports (persisted to Library)
const CustomExportResultOverlay: React.FC<{
  result: CustomExportResultState;
  lang: Lang;
  onClose: () => void;
}> = ({result, lang, onClose}) => {
  const isTr = lang === 'tr';
  const [savingIdx, setSavingIdx] = useState<number | null>(null);
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({});
  const [savingAll, setSavingAll] = useState(false);

  const handleSaveOne = async (idx: number) => {
    const item = result.items[idx];
    if (!item) return;
    setSavingIdx(idx);
    try {
      await saveOrDownloadBlob(item.blob, item.name);
      setSavedIds((prev) => ({...prev, [item.id]: true}));
    } catch {
      // ignore user cancel
    } finally {
      setSavingIdx(null);
    }
  };

  const handleSaveAll = async () => {
    if (savingAll) return;
    setSavingAll(true);
    try {
      for (let i = 0; i < result.items.length; i++) {
        await saveOrDownloadBlob(result.items[i].blob, result.items[i].name);
        setSavedIds((prev) => ({...prev, [result.items[i].id]: true}));
      }
    } catch {
      // ignore user cancel
    } finally {
      setSavingAll(false);
    }
  };

  const handleShareOne = async (item: {name: string; blob: Blob; mime: string}) => {
    try {
      await shareNativeOrWebBlob(item.blob, item.name, item.mime);
    } catch {
      // ignore user cancel
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[82] flex items-end justify-center bg-black/65 px-safe backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[var(--line)] bg-[var(--surface)] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Check className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <h3 className="truncate text-base font-extrabold text-[var(--ink)]">{result.title}</h3>
            </div>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              {isTr
                ? `${result.items.length} dosya Kitaplığa kaydedildi.`
                : `${result.items.length} file(s) saved to Library.`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Close', lang)}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5">
          {result.notice && (
            <div className="flex items-start gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs font-medium text-amber-700 dark:text-amber-300">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="break-normal leading-relaxed">{result.notice}</span>
            </div>
          )}

          <div className="divide-y divide-[var(--line)] rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
            {result.items.map((item, idx) => (
              <div key={item.id} className="flex items-center gap-2.5 px-3.5 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-[var(--ink)]">{item.name}</p>
                  <p className="font-mono-num text-[10.5px] text-[var(--muted)]">
                    {formatBytes(item.blob.size)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleShareOne(item)}
                  aria-label={t('Share', lang)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]"
                >
                  <Share2 className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                </button>
                <button
                  type="button"
                  disabled={savingIdx === idx}
                  onClick={() => void handleSaveOne(idx)}
                  aria-label={t('Download', lang)}
                  className="flex h-9 items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-bold text-[var(--ink)] hover:border-[var(--accent)]"
                >
                  {savingIdx === idx ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent-text)]" />
                  ) : savedIds[item.id] ? (
                    <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                  ) : (
                    <Download className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                  )}
                  <span>{isTr ? 'Kaydet' : 'Save'}</span>
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 border-t border-[var(--line)] px-5 py-3.5 pb-[max(0.875rem,var(--morph-safe-bottom))]">
          <button
            type="button"
            disabled={savingAll}
            onClick={() => void handleSaveAll()}
            className="morph-accent-btn flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-2xl px-4 text-xs font-bold shadow"
          >
            {savingAll ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            <span>
              {result.items.length > 1
                ? isTr
                  ? `Tümünü Kaydet (${result.items.length})`
                  : `Save All (${result.items.length})`
                : isTr
                  ? 'Cihaza Kaydet'
                  : 'Save to Device'}
            </span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[46px] items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-4 text-xs font-bold text-[var(--ink)]"
          >
            {isTr ? 'Tamam' : 'Done'}
          </button>
        </div>
      </div>
    </div>
  );
};

const AUDIO_EFFECT_TOOL_IDS = new Set<AudioEffectToolId>([
  'audio_normalize',
  'audio_speed',
  'audio_fade',
  'audio_reverse',
  'audio_channels',
  'audio_to_video',
  'audio_convert',
]);

const VideoEditor = lazyWithRetry(() =>
  import('./VideoEditor').then((mod) => ({default: mod.VideoEditor}))
);

const VIDEO_STUDIO_TOOL_IDS = new Set([
  'video_studio',
  'video_trim',
  'video_split',
  'video_crop',
  'video_rotate',
  'video_speed',
  'video_reverse',
  'video_boomerang',
  'video_loop',
  'video_mute',
]);

function videoEditorPresetForTool(
  toolId: string,
  formatOverride?: VideoEditorState['format'] | null
): {tab: VideoEditorTab; preset: Partial<VideoEditorState>} {
  const baseFmt = formatOverride ? {format: formatOverride} : {};
  switch (toolId) {
    case 'video_crop':
      return {tab: 'transform', preset: {cropAspect: '1:1', ...baseFmt}};
    case 'video_rotate':
      return {tab: 'transform', preset: {rotateDeg: 90, ...baseFmt}};
    case 'video_speed':
      return {tab: 'fx', preset: {speed: 1.5, ...baseFmt}};
    case 'video_reverse':
      return {tab: 'fx', preset: {effect: 'reverse', ...baseFmt}};
    case 'video_boomerang':
      return {tab: 'fx', preset: {effect: 'boomerang', ...baseFmt}};
    case 'video_loop':
      return {tab: 'fx', preset: {effect: 'loop', loopCount: 2, ...baseFmt}};
    case 'video_mute':
      return {tab: 'trim', preset: {mute: true, ...baseFmt}};
    case 'video_trim':
    case 'video_split':
    default:
      return {tab: 'trim', preset: {...baseFmt}};
  }
}

const COMPACT_FALLBACK_WAVE = Array.from({length: 44}, (_, i) =>
  Math.min(0.92, Math.max(0.18, Number((0.35 + 0.34 * Math.abs(Math.sin(i * 0.52 + 0.4)) + 0.18 * Math.abs(Math.cos(i * 0.9))).toFixed(3))))
);

function formatMiniTime(sec: number): string {
  const s = Number.isFinite(sec) && sec > 0 ? sec : 0;
  const m = Math.floor(s / 60);
  const r = Math.floor(s - m * 60);
  return `${m}:${String(r).padStart(2, '0')}`;
}

const InlineMediaPreview: React.FC<{files: PickedFile[]; lang: Lang}> = ({files, lang}) => {
  const [activeIdx, setActiveIdx] = useState(0);
  const safeIdx = Math.min(activeIdx, Math.max(0, files.length - 1));
  const activeFile = files[safeIdx];
  const [mediaUrl, setMediaUrl] = useState('');
  const [videoPosterUrl, setVideoPosterUrl] = useState('');
  const [videoLoadError, setVideoLoadError] = useState(false);
  const [audioDur, setAudioDur] = useState(0);
  const [audioPos, setAudioPos] = useState(0);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [waveBars, setWaveBars] = useState<number[]>(COMPACT_FALLBACK_WAVE);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const waveTrackRef = useRef<HTMLDivElement | null>(null);
  const waveDraggingRef = useRef(false);

  useEffect(() => {
    setActiveIdx(0);
  }, [files]);

  useEffect(() => {
    if (!activeFile || (activeFile.kind !== 'video' && activeFile.kind !== 'audio')) {
      setMediaUrl('');
      return;
    }
    const url = URL.createObjectURL(activeFile.file);
    setMediaUrl(url);
    setVideoPosterUrl('');
    setVideoLoadError(false);
    setAudioDur(0);
    setAudioPos(0);
    setAudioPlaying(false);
    return () => URL.revokeObjectURL(url);
  }, [activeFile]);

  // Extract a crisp real video cover frame so Android WebView never shows its stretched grey default play icon
  useEffect(() => {
    if (!activeFile || activeFile.kind !== 'video' || !mediaUrl) {
      setVideoPosterUrl('');
      return;
    }
    // Skip secondary decoder probe for large videos (>=80MB) so main <video> keeps full Android MediaCodec priority
    if (activeFile.size >= 80 * 1024 * 1024) {
      setVideoPosterUrl('');
      return;
    }
    let cancelled = false;
    const probe = document.createElement('video');
    probe.muted = true;
    probe.playsInline = true;
    probe.preload = 'metadata';
    probe.src = mediaUrl;
    const cleanupProbe = () => {
      probe.removeEventListener('loadeddata', onLoaded);
      probe.removeEventListener('seeked', captureFrame);
      probe.removeAttribute('src');
      probe.load();
    };
    const captureFrame = () => {
      if (cancelled) return;
      try {
        const vw = probe.videoWidth || 0;
        const vh = probe.videoHeight || 0;
        if (vw > 0 && vh > 0) {
          const maxSide = 720;
          const scale = Math.min(1, maxSide / Math.max(vw, vh));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(vw * scale));
          canvas.height = Math.max(1, Math.round(vh * scale));
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(probe, 0, 0, canvas.width, canvas.height);
            const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
            if (!cancelled && dataUrl.startsWith('data:image/')) {
              setVideoPosterUrl(dataUrl);
            }
          }
          canvas.width = 0;
          canvas.height = 0;
        }
      } catch {
        // Keep dark poster fallback
      } finally {
        cleanupProbe();
      }
    };
    const onLoaded = () => {
      if (cancelled) return;
      try {
        const targetTime = Number.isFinite(probe.duration) && probe.duration > 0.25 ? 0.15 : 0;
        if (targetTime > 0) {
          probe.currentTime = targetTime;
        } else {
          captureFrame();
        }
      } catch {
        captureFrame();
      }
    };
    const timeoutId = window.setTimeout(cleanupProbe, 3000);
    probe.addEventListener('loadeddata', onLoaded, {once: true});
    probe.addEventListener('seeked', captureFrame, {once: true});
    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      cleanupProbe();
    };
  }, [activeFile, mediaUrl]);

  useEffect(() => {
    if (!activeFile || activeFile.kind !== 'audio') return;
    let cancelled = false;
    extractRealAudioWaveform(activeFile.file, 44)
      .then((bars) => {
        if (!cancelled && bars && bars.length > 0) setWaveBars(bars);
        else if (!cancelled) setWaveBars(COMPACT_FALLBACK_WAVE);
      })
      .catch(() => {
        if (!cancelled) setWaveBars(COMPACT_FALLBACK_WAVE);
      });
    return () => {
      cancelled = true;
    };
  }, [activeFile]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el || !audioPlaying) return;
    let raf = 0;
    const step = () => {
      setAudioPos(el.currentTime || 0);
      if (!el.paused && !el.ended) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [audioPlaying]);

  if (!activeFile || (activeFile.kind !== 'video' && activeFile.kind !== 'audio')) {
    return null;
  }

  const toggleAudio = () => {
    const el = audioRef.current;
    if (!el) return;
    if (!el.paused) {
      el.pause();
      setAudioPlaying(false);
    } else {
      if (audioDur > 0 && el.currentTime >= audioDur - 0.08) {
        el.currentTime = 0;
        setAudioPos(0);
      }
      void el.play().then(() => setAudioPlaying(true)).catch(() => setAudioPlaying(false));
    }
  };

  const scrubAudio = (clientX: number) => {
    const track = waveTrackRef.current;
    const el = audioRef.current;
    if (!track || !el || audioDur <= 0) return;
    const rect = track.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
    const next = ratio * audioDur;
    el.currentTime = next;
    setAudioPos(next);
  };

  const progressPct = audioDur > 0 ? Math.min(100, (audioPos / audioDur) * 100) : 0;

  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-3.5 py-2">
        <div className="flex min-w-0 items-center gap-2">
          {activeFile.kind === 'video' ? (
            <Film className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
          ) : (
            <Music className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
          )}
          <LongPressTruncatedText
            text={activeFile.name}
            lang={lang}
            className="truncate text-xs font-bold text-[var(--ink)]"
          />
        </div>
        <span className="font-mono-num shrink-0 text-[11px] font-semibold text-[var(--muted)]">
          {formatBytes(activeFile.size)}
        </span>
      </div>

      {files.length > 1 && (
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto border-b border-[var(--line)] bg-[var(--inset)]/60 px-3 py-1.5">
          {files.map((f, idx) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setActiveIdx(idx)}
              className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                idx === safeIdx
                  ? 'border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--ink)]'
                  : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
              }`}
            >
              {idx + 1}. {f.name.slice(0, 18)}
            </button>
          ))}
        </div>
      )}

      {activeFile.kind === 'video' && mediaUrl ? (
        <div className="relative bg-black">
          <video
            key={mediaUrl}
            src={mediaUrl}
            poster={
              videoPosterUrl ||
              'data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2216%22 height=%229%22><rect width=%22100%25%22 height=%22100%25%22 fill=%22%230b111b%22/></svg>'
            }
            controls
            playsInline
            preload="metadata"
            onError={() => setVideoLoadError(true)}
            className="max-h-60 w-full object-contain"
          />
          {videoLoadError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-black/85 px-4 text-center">
              <p className="text-xs font-semibold text-white/90">
                {lang === 'tr'
                  ? 'Büyük/yüksek bit hızlı video önizlemede çözülemedi.'
                  : 'Large/high-bitrate video could not be decoded in preview.'}
              </p>
              <p className="text-[11px] text-white/60">
                {lang === 'tr'
                  ? 'Yine de dönüştürebilir veya Video Düzenleyicide Proxy ile oynatabilirsiniz.'
                  : 'You can still convert it or play via Proxy in Video Editor.'}
              </p>
            </div>
          )}
        </div>
      ) : activeFile.kind === 'audio' && mediaUrl ? (
        <div className="flex items-center gap-3 bg-[var(--inset)]/70 px-3.5 py-3">
          <audio
            ref={audioRef}
            key={mediaUrl}
            src={mediaUrl}
            preload="metadata"
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration;
              if (Number.isFinite(d) && d > 0) setAudioDur(d);
            }}
            onDurationChange={(e) => {
              const d = e.currentTarget.duration;
              if (Number.isFinite(d) && d > 0) setAudioDur(d);
            }}
            onEnded={() => setAudioPlaying(false)}
            className="hidden"
          />
          <button
            type="button"
            onClick={toggleAudio}
            aria-label={audioPlaying ? (lang === 'tr' ? 'Duraklat' : 'Pause') : (lang === 'tr' ? 'Oynat' : 'Play')}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent-btn-start,var(--accent))] text-[var(--accent-ink)] shadow-sm transition-transform active:scale-95"
          >
            {audioPlaying ? (
              <Pause className="h-4 w-4 fill-current" />
            ) : (
              <Play className="ml-0.5 h-4 w-4 fill-current" />
            )}
          </button>
          <div
            ref={waveTrackRef}
            onPointerDown={(e) => {
              waveDraggingRef.current = true;
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Ignore pointer capture errors
              }
              scrubAudio(e.clientX);
            }}
            onPointerMove={(e) => {
              if (waveDraggingRef.current) scrubAudio(e.clientX);
            }}
            onPointerUp={(e) => {
              waveDraggingRef.current = false;
              try {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              } catch {
                // Ignore release errors
              }
            }}
            onPointerCancel={(e) => {
              waveDraggingRef.current = false;
              try {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              } catch {
                // Ignore release errors
              }
            }}
            onLostPointerCapture={() => {
              waveDraggingRef.current = false;
            }}
            className="flex h-10 flex-1 cursor-pointer items-center gap-[2px] touch-none"
          >
            {waveBars.map((amp, i) => {
              const barPct = ((i + 0.5) / waveBars.length) * 100;
              return (
                <div
                  key={i}
                  style={{height: `${Math.max(18, Math.round(amp * 92))}%`}}
                  className={`flex-1 rounded-full transition-colors duration-75 ${
                    barPct <= progressPct ? 'bg-[var(--accent)]' : 'bg-[var(--muted)]/35'
                  }`}
                />
              );
            })}
          </div>
          <span className="font-mono-num shrink-0 whitespace-nowrap text-[11px] font-bold text-[var(--muted)]">
            {formatMiniTime(audioPos)} / {audioDur > 0 ? formatMiniTime(audioDur) : '--:--'}
          </span>
        </div>
      ) : null}
    </div>
  );
};

const DocumentQuickViewCard: React.FC<{
  file: PickedFile;
  lang: Lang;
  onOpenFullPreview?: (file: PickedFile) => void;
}> = ({file, lang, onOpenFullPreview}) => {
  const isTr = lang === 'tr';
  const ext = fileExtLower(file.name);
  const isOffice = isQuickViewOfficeExt(ext);
  const [snippet, setSnippet] = useState<string>('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    extractDocumentText(file)
      .then((text) => {
        if (!active) return;
        const trimmed = text.trim();
        setSnippet(trimmed ? trimmed.slice(0, 1400) : '');
      })
      .catch(() => {
        if (active) setSnippet('');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [file]);

  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <FileText className="h-4 w-4 shrink-0 text-[var(--accent)]" />
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-[var(--ink)]">
              {isOffice
                ? isTr
                  ? 'Hızlı Okuma (Quick View)'
                  : 'Quick View'
                : isTr
                  ? 'Belge Önizleme'
                  : 'Document Preview'}
            </p>
            <p className="truncate text-[10px] text-[var(--muted)]">
              {file.name} · {ext.toUpperCase() || 'DOC'} · {formatBytes(file.size)}
            </p>
          </div>
        </div>
        {onOpenFullPreview && (
          <button
            type="button"
            onClick={() => onOpenFullPreview(file)}
            className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--accent)]/45 bg-[var(--accent)]/12 px-3 text-[11px] font-bold text-[var(--ink)] hover:border-[var(--accent)]"
          >
            <Eye className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span>{isTr ? 'Tam Aç' : 'Open'}</span>
          </button>
        )}
      </div>
      <div className="max-h-36 overflow-y-auto bg-[var(--inset)]/70 p-3 text-xs leading-relaxed text-[var(--ink)]">
        {loading ? (
          <p className="text-[var(--muted)]">{isTr ? 'İçerik okunuyor...' : 'Reading content...'}</p>
        ) : snippet ? (
          <pre className="whitespace-pre-wrap break-words font-sans text-[11.5px] leading-relaxed text-[var(--ink)]">
            {snippet}
            {snippet.length >= 1400 ? '\n…' : ''}
          </pre>
        ) : (
          <p className="text-[var(--muted)]">
            {isTr ? 'Metin önizlemesi bulunamadı.' : 'No text preview available.'}
          </p>
        )}
      </div>
    </div>
  );
};

interface ToolFlowProps {
  mode: 'convert' | 'tools' | 'web';
  files: PickedFile[];
  lang: Lang;
  prefs?: Prefs;
  onChangePrefs?: (updater: (prev: Prefs) => Prefs) => void;
  serverReady: boolean;
  initialTool?: ToolId | null;
  initialConvertFormat?: string | null;
  initialServerTool?: ServerToolDef | null;
  initialImportedProject?: NleProjectState | null;
  initialLinkUrl?: string;
  linkError?: LinkDownloadFailureState | null;
  onClearLinkError?: () => void;
  directEntry?: boolean;
  onBack: () => void;
  onRunLocal: (tool: ToolId, title: string, options: ToolOptions) => void;
  onRunServer: (tool: ServerToolDef, options: Record<string, string>, sourceFile?: File) => void;
  onRunLink: (url: string, options: Record<string, string>) => void | Promise<void>;
  onCancelQueue?: () => void;
  onOpenSettings: () => void;
  onOpenDownloads?: () => void;
  onOpenDocumentPreview?: (file: PickedFile) => void;
  onOpenPdfPro?: (tab: 'pdf_organize' | 'pdf_sign', file?: PickedFile) => void;
  subCloseSignal?: number;
  onSubOverlayChange?: (open: boolean) => void;
  bottomJobBar?: ToolFlowBottomJobBar | null;
  // [Roadmap 2 #18 & 3C] Optional direct custom-blob export hook (backward-compatible)
  onExportBlobs?: (outputs: Array<{blob: Blob; name: string}>, toolLabel: string) => void | Promise<void>;
}

const FRAME_SWATCHES = [
  '#101D31',
  '#192B43',
  '#F5F2F5',
  '#F0788A',
  '#62B5FF',
  '#58D7B1',
  '#B8A1FF',
  '#FFC46B',
  '#000000',
];

type ToolCategory = 'all' | 'edit' | 'pdfdoc' | 'media' | 'batch';

function iconForTool(id: ToolId) {
  switch (id) {
    case 'CONVERT':
      return ArrowLeftRight;
    case 'COMPRESS':
      return Minimize2;
    case 'METADATA':
      return Tag;
    case 'EDIT':
      return SlidersHorizontal;
    case 'CROP':
      return Crop;
    case 'FILTERS':
      return Sparkles;
    case 'WATERMARK':
    case 'PDF_WATERMARK':
      return Droplets;
    case 'FRAME':
      return FileImage;
    case 'COLLAGE':
      return Grid;
    case 'STITCH_IMAGES':
      return Layers;
    case 'SCAN_DOC':
      return ScanLine;
    case 'SOCIAL_FIT':
      return Maximize2;
    case 'REDACT':
      return EyeOff;
    case 'IMAGE_GRID_SPLIT':
      return LayoutGrid;
    case 'GIF_MAKE':
      return Film;
    case 'PASSPORT_GRID':
      return Contact;
    case 'DPI_CONVERT':
      return Gauge;
    case 'ICON_PACK':
      return Package;
    case 'PDF_VIEWER':
      return Eye;
    case 'PDF_CREATE':
    case 'PDF_MERGE':
    case 'PDF_TO_IMAGES':
      return FileText;
    case 'PDF_SPLIT':
      return Scissors;
    case 'PDF_REMOVE_PAGES':
      return FileMinus;
    case 'PDF_EXTRACT_PAGES':
      return FileOutput;
    case 'PDF_ROTATE':
      return RotateCw;
    case 'PDF_GRAYSCALE':
      return Contrast;
    case 'PDF_NUP':
      return Layers;
    case 'PDF_OPTIMIZE':
      return Bolt;
    case 'PDF_STAMP':
      return Hash;
    case 'ZIP_CREATE':
    case 'ZIP_EXTRACT':
      return FileArchive;
    case 'BATCH_RENAME':
      return PenLine;
    case 'FILE_HASH_INFO':
      return FileCheck2;
    case 'OCR_TEXT':
      return ScanText;
    case 'FILE_ENCRYPT':
      return Lock;
    case 'FILE_DECRYPT':
      return Unlock;
  }
}

function resolveToolTitle(def: ToolDef, lang: Lang): string {
  if (lang === 'tr' && def.titleTr) return def.titleTr;
  if (lang === 'en' && def.titleEn) return def.titleEn;
  return t(def.titleKey, lang);
}

function resolveToolDesc(def: ToolDef, lang: Lang): string {
  if (lang === 'tr' && def.descTr) return def.descTr;
  if (lang === 'en' && def.descEn) return def.descEn;
  return t(def.descKey, lang);
}

function categoryForLocalTool(id: ToolId, firstKind?: string): ToolCategory {
  if (
    id === 'BATCH_RENAME' ||
    id === 'FILE_HASH_INFO' ||
    id === 'FILE_ENCRYPT' ||
    id === 'FILE_DECRYPT' ||
    id === 'ZIP_CREATE' ||
    id === 'ZIP_EXTRACT'
  ) {
    return 'batch';
  }
  if (id.startsWith('PDF_') || firstKind === 'pdf') {
    return 'pdfdoc';
  }
  return 'edit';
}

function categoryForServerTool(id: string): ToolCategory {
  if (id.startsWith('video_') || id.startsWith('audio_')) return 'media';
  return 'pdfdoc';
}

function iconForServerTool(id: string) {
  switch (id) {
    case 'audio_trim':
    case 'video_trim':
      return Scissors;
    case 'video_split':
      return SquareSplitHorizontal;
    case 'audio_join':
    case 'video_join':
      return Link2;
    case 'audio_bleep':
    case 'video_mute':
      return VolumeX;
    case 'audio_speed':
    case 'video_speed':
      return Gauge;
    case 'audio_fade':
      return AudioLines;
    case 'audio_normalize':
      return SlidersHorizontal;
    case 'audio_reverse':
    case 'video_reverse':
      return Undo2;
    case 'audio_channels':
      return Headphones;
    case 'audio_convert':
    case 'video_convert':
      return ArrowLeftRight;
    case 'audio_to_video':
    case 'video_studio':
      return Clapperboard;
    case 'video_compress':
      return Minimize2;
    case 'video_rotate':
      return RotateCw;
    case 'video_crop':
      return Crop;
    case 'video_boomerang':
    case 'video_loop':
      return Repeat;
    case 'video_extract_audio':
    case 'video_to_audio':
      return Music;
    case 'video_gif':
      return Sparkles;
    case 'video_snapshots':
      return Camera;
    case 'video_storyboard':
      return LayoutGrid;
    case 'video_compat_fix':
      return ShieldCheck;
    case 'table_convert':
      return Table2;
    case 'doc_to_html':
      return Globe;
    case 'office_to_pdf':
    case 'doc_to_docx':
      return FileOutput;
    default:
      return id.startsWith('video') ? Film : id.startsWith('audio') ? Music : FileText;
  }
}

export const ToolFlow: React.FC<ToolFlowProps> = ({
  mode,
  files,
  lang,
  prefs,
  onChangePrefs,
  serverReady,
  initialTool = null,
  initialConvertFormat = null,
  initialServerTool = null,
  initialImportedProject = null,
  initialLinkUrl = '',
  linkError = null,
  onClearLinkError,
  directEntry = false,
  onBack,
  onRunLocal,
  onRunServer,
  onRunLink,
  onCancelQueue,
  onOpenSettings,
  onOpenDownloads,
  onOpenDocumentPreview,
  onOpenPdfPro,
  subCloseSignal = 0,
  onSubOverlayChange,
  bottomJobBar = null,
  onExportBlobs,
}) => {
  const [selectedTool, setSelectedTool] = useState<ToolId | null>(initialTool);
  const [convertFormat, setConvertFormat] = useState<string | null>(initialConvertFormat);
  const [selectedServerTool, setSelectedServerTool] = useState<ServerToolDef | null>(initialServerTool);
  const [studioFormatHint, setStudioFormatHint] = useState<VideoEditorState['format'] | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<ToolCategory>('all');
  const [localShowLabels, setLocalShowLabels] = useState(Boolean(prefs?.showToolLabels));
  const [simpleShowAllTools, setSimpleShowAllTools] = useState(false);
  // [Roadmap 2 #18, #19 & 3C] Local Pro job runner state for AVIF, mixed batch, batch crop, PDF OCR, metadata write
  const [customBusy, setCustomBusy] = useState<{label: string; pct: number} | null>(null);
  const [customResult, setCustomResult] = useState<CustomExportResultState | null>(null);
  const [customError, setCustomError] = useState<string | null>(null);
  const simpleMode = Boolean(prefs?.simpleMode);

  const commitCustomOutputs = useCallback(
    async (
      title: string,
      outputs: Array<{name: string; blob: Blob; mime?: string}>,
      notice?: string
    ) => {
      if (outputs.length === 0) return;
      const now = Date.now();
      const exportItems: ExportItem[] = outputs.map((o, idx) => ({
        id: `exp_${now}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        name: o.name,
        mime: o.mime || o.blob.type || 'application/octet-stream',
        size: o.blob.size,
        createdAt: now + idx,
        tool: title,
        blob: o.blob,
      }));
      try {
        await saveExportItems(exportItems);
      } catch {
        // Non-fatal IDB quota issue; still allow direct save/share in overlay
      }
      if (onExportBlobs) {
        try {
          await onExportBlobs(
            outputs.map((o) => ({blob: o.blob, name: o.name})),
            title
          );
        } catch {
          // Ignore optional hook failure
        }
      }
      setCustomResult({
        title,
        items: exportItems.map((it) => ({
          id: it.id,
          name: it.name,
          blob: it.blob,
          mime: it.mime,
        })),
        notice,
      });
    },
    [onExportBlobs]
  );
  const showToolLabels = simpleMode ? true : onChangePrefs ? Boolean(prefs?.showToolLabels) : localShowLabels;
  const toggleToolLabels = useCallback(() => {
    if (onChangePrefs) {
      onChangePrefs((p) => ({...p, showToolLabels: !p.showToolLabels}));
    } else {
      setLocalShowLabels((v) => !v);
    }
  }, [onChangePrefs]);

  useEffect(() => {
    setSelectedTool(initialTool);
    setConvertFormat(initialConvertFormat);
    setSelectedServerTool(initialServerTool);
    setStudioFormatHint(null);
  }, [initialTool, initialConvertFormat, initialServerTool]);

  const hasToolSubView =
    !directEntry &&
    mode !== 'web' &&
    Boolean(selectedTool || convertFormat || selectedServerTool);

  useEffect(() => {
    onSubOverlayChange?.(hasToolSubView);
  }, [hasToolSubView, onSubOverlayChange]);

  useEffect(() => {
    return () => {
      onSubOverlayChange?.(false);
    };
  }, [onSubOverlayChange]);

  const prevSubCloseSignalRef = useRef(subCloseSignal);
  useEffect(() => {
    if (subCloseSignal === prevSubCloseSignalRef.current) return;
    prevSubCloseSignalRef.current = subCloseSignal;
    if (selectedServerTool) {
      setSelectedServerTool(null);
    } else if (selectedTool) {
      setSelectedTool(null);
    } else if (convertFormat) {
      setConvertFormat(null);
    }
  }, [subCloseSignal, selectedServerTool, selectedTool, convertFormat]);

  useEffect(() => {
    if (!hasToolSubView) return;
    if (selectedTool === 'CROP' || selectedServerTool?.id === 'video_studio') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      if (selectedServerTool) setSelectedServerTool(null);
      else if (selectedTool) setSelectedTool(null);
      else if (convertFormat) setConvertFormat(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hasToolSubView, selectedTool, selectedServerTool, convertFormat]);

  const openVideoEditorStudio = (fmtHint?: string) => {
    const allowed: VideoEditorState['format'][] = ['mp4', 'mov', 'webm', 'mkv', 'gif'];
    const normalized = fmtHint ? fmtHint.toLowerCase() : '';
    setStudioFormatHint(
      allowed.includes(normalized as VideoEditorState['format'])
        ? (normalized as VideoEditorState['format'])
        : null
    );
    setConvertFormat(null);
    const studioDef = SERVER_TOOLS.find((s) => s.id === 'video_studio') ?? null;
    setSelectedServerTool(studioDef);
  };

  const localTools = useMemo(() => toolsForSelection(files), [files]);
  const serverTools = useMemo(() => serverToolsForSelection(files), [files]);
  const targets = useMemo(() => convertTargetsForSelection(files), [files]);
  const firstKind = files[0]?.kind;
  // [Roadmap 2 #18] Detect heterogeneous (mixed-type) batch selection
  const isHeterogeneousBatch = useMemo(() => {
    if (files.length <= 1) return false;
    return new Set(files.map((f) => f.kind)).size > 1;
  }, [files]);
  const hasCustomFilenameTemplate = Boolean(
    prefs?.defaultFilenameTemplate &&
      prefs.defaultFilenameTemplate.trim() &&
      prefs.defaultFilenameTemplate.trim() !== '{name}_{tool}'
  );

  const renderCustomOverlays = () => (
    <>
      {customBusy && (
        <div className="fixed inset-0 z-[81] flex items-center justify-center bg-black/55 px-4 backdrop-blur-sm">
          <div className="w-full max-w-xs space-y-3 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-2xl">
            <div className="flex items-center gap-2.5">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[var(--accent-text)]" />
              <p className="truncate text-xs font-bold text-[var(--ink)]">{customBusy.label}</p>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--inset)]">
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-all duration-200"
                style={{width: `${Math.max(4, Math.min(100, customBusy.pct))}%`}}
              />
            </div>
            <p className="font-mono-num text-right text-[11px] font-bold text-[var(--muted)]">
              %{Math.round(customBusy.pct)}
            </p>
          </div>
        </div>
      )}
      {customResult && (
        <CustomExportResultOverlay
          result={customResult}
          lang={lang}
          onClose={() => setCustomResult(null)}
        />
      )}
      {customError && (
        <div
          role="alertdialog"
          aria-modal="true"
          className="fixed inset-0 z-[82] flex items-center justify-center bg-black/55 px-4 backdrop-blur-sm"
          onClick={() => setCustomError(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm space-y-3 rounded-3xl border border-rose-500/40 bg-[var(--surface)] p-5 shadow-2xl"
          >
            <p className="text-sm font-extrabold text-[var(--ink)]">
              {lang === 'tr' ? 'İşlem Tamamlanamadı' : 'Operation Failed'}
            </p>
            <p className="break-words text-xs leading-relaxed text-[var(--muted)]">{customError}</p>
            <button
              type="button"
              onClick={() => setCustomError(null)}
              className="morph-accent-btn flex min-h-[42px] w-full items-center justify-center rounded-2xl text-xs font-bold"
            >
              {lang === 'tr' ? 'Tamam' : 'OK'}
            </button>
          </div>
        </div>
      )}
    </>
  );

  const availableCategories = useMemo(() => {
    const present = new Set<ToolCategory>();
    localTools.forEach((tool) => present.add(categoryForLocalTool(tool.id, firstKind)));
    serverTools.forEach((tool) => present.add(categoryForServerTool(tool.id)));
    const ordered: ToolCategory[] = ['all'];
    (['edit', 'pdfdoc', 'media', 'batch'] as const).forEach((c) => {
      if (present.has(c)) ordered.push(c);
    });
    return ordered;
  }, [localTools, serverTools, firstKind]);

  const filteredLocalTools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return localTools.filter((tool) => {
      if (activeCategory !== 'all' && categoryForLocalTool(tool.id, firstKind) !== activeCategory) {
        return false;
      }
      if (!q) return true;
      const title = resolveToolTitle(tool, lang).toLowerCase();
      const desc = resolveToolDesc(tool, lang).toLowerCase();
      return title.includes(q) || desc.includes(q) || tool.id.toLowerCase().includes(q);
    });
  }, [localTools, activeCategory, searchQuery, lang, firstKind]);

  const filteredServerTools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return serverTools.filter((tool) => {
      if (activeCategory !== 'all' && categoryForServerTool(tool.id) !== activeCategory) {
        return false;
      }
      if (!q) return true;
      const title = (lang === 'tr' ? tool.titleTr : tool.titleEn).toLowerCase();
      const desc = (lang === 'tr' ? tool.descTr : tool.descEn).toLowerCase();
      return title.includes(q) || desc.includes(q) || tool.id.toLowerCase().includes(q);
    });
  }, [serverTools, activeCategory, searchQuery, lang]);

  void serverReady;
  void onOpenSettings;

  if (mode === 'web') {
    return (
      <LinkDownloaderPro
        lang={lang}
        prefs={prefs}
        initialUrl={initialLinkUrl}
        linkError={linkError}
        onClearLinkError={onClearLinkError}
        onChangePrefs={onChangePrefs}
        onOpenSettings={onOpenSettings}
        onOpenDownloads={onOpenDownloads}
        onBack={onBack}
        onRun={onRunLink}
        onCancelQueue={onCancelQueue}
      />
    );
  }

  // [Roadmap 2 #18] Heterogeneous (Mixed-Type) Batch Converter view
  if (convertFormat === '__mixed__' || (mode === 'convert' && isHeterogeneousBatch && !convertFormat)) {
    return (
      <>
        <ConfigShellJobContext.Provider value={bottomJobBar}>
          <MixedBatchConvertConfig
            files={files}
            lang={lang}
            prefs={prefs}
            onBack={() => (convertFormat === '__mixed__' && !directEntry ? setConvertFormat(null) : onBack())}
            onRunMixed={async (perFileFormats, quality, maxDim) => {
              const title = lang === 'tr' ? 'Karışık Toplu Dönüştürme' : 'Mixed Batch Convert';
              setCustomBusy({
                label: lang === 'tr' ? 'Dönüştürülüyor...' : 'Converting...',
                pct: 5,
              });
              const outputs: Array<{name: string; blob: Blob; mime?: string}> = [];
              const notices: string[] = [];
              let avifFallbackCount = 0;
              try {
                for (let i = 0; i < files.length; i++) {
                  const f = files[i];
                  const fmt = (perFileFormats[f.id] || '').toLowerCase();
                  if (!fmt) continue;
                  const basePct = Math.round((i / files.length) * 90) + 5;
                  setCustomBusy({
                    label: `${i + 1}/${files.length} · ${f.name} → ${fmt.toUpperCase()}`,
                    pct: basePct,
                  });
                  try {
                    if (f.kind === 'image') {
                      if (fmt === 'avif') {
                        const res = await encodeImageAvifWithFallback(f.file, quality, maxDim > 0 ? maxDim : undefined);
                        if (res.fellBack) avifFallbackCount++;
                        outputs.push({
                          name: applyFilenameTemplate(f.baseName, 'convert', res.ext, prefs?.defaultFilenameTemplate),
                          blob: res.blob,
                          mime: mimeForExt(res.ext),
                        });
                      } else if (fmt === 'mp4' || fmt === 'webm') {
                        const ffRes = await runLocalFfmpegTool(
                          'video_convert',
                          [f],
                          {format: fmt, quality: '24'},
                          (r) =>
                            setCustomBusy({
                              label: `${i + 1}/${files.length} · ${f.name} → ${fmt.toUpperCase()}`,
                              pct: Math.min(98, basePct + Math.round(r * (90 / files.length))),
                            })
                        );
                        for (const out of ffRes) {
                          const outExt = out.name.split('.').pop() || fmt;
                          outputs.push({
                            name: applyFilenameTemplate(f.baseName, 'convert', outExt, prefs?.defaultFilenameTemplate),
                            blob: out.blob,
                            mime: out.blob.type || mimeForExt(outExt),
                          });
                        }
                      } else if (fmt === 'pdf') {
                        const pdfDoc = await PDFDocument.create();
                        const jpgBlob = await convertImageBlob(f.file, 'jpg', quality, maxDim > 0 ? maxDim : undefined);
                        const img = await pdfDoc.embedJpg(await jpgBlob.arrayBuffer());
                        const page = pdfDoc.addPage([img.width, img.height]);
                        page.drawImage(img, {x: 0, y: 0, width: img.width, height: img.height});
                        const pdfBytes = await pdfDoc.save({useObjectStreams: true});
                        const copy = new Uint8Array(pdfBytes.byteLength);
                        copy.set(pdfBytes);
                        outputs.push({
                          name: applyFilenameTemplate(f.baseName, 'convert', 'pdf', prefs?.defaultFilenameTemplate),
                          blob: new Blob([copy], {type: 'application/pdf'}),
                          mime: 'application/pdf',
                        });
                      } else {
                        const blob = await convertImageBlob(f.file, fmt, quality, maxDim > 0 ? maxDim : undefined);
                        outputs.push({
                          name: applyFilenameTemplate(f.baseName, 'convert', fmt, prefs?.defaultFilenameTemplate),
                          blob,
                          mime: mimeForExt(fmt),
                        });
                      }
                    } else if (f.kind === 'pdf') {
                      await ensurePdfWorker();
                      const raw = new Uint8Array(await f.file.arrayBuffer());
                      const doc = await pdfjsLib.getDocument({data: raw}).promise;
                      if (fmt === 'txt') {
                        const pagesTxt: string[] = [];
                        for (let p = 1; p <= doc.numPages; p++) {
                          const page = await doc.getPage(p);
                          const content = await page.getTextContent();
                          const str = content.items
                            .map((it) => ('str' in it ? it.str : ''))
                            .join(' ');
                          pagesTxt.push(str);
                        }
                        const txtBlob = new Blob([pagesTxt.join('\n\n')], {type: 'text/plain;charset=utf-8'});
                        outputs.push({
                          name: applyFilenameTemplate(f.baseName, 'convert', 'txt', prefs?.defaultFilenameTemplate),
                          blob: txtBlob,
                          mime: 'text/plain;charset=utf-8',
                        });
                      } else {
                        const limit = Math.min(doc.numPages, 20);
                        for (let p = 1; p <= limit; p++) {
                          const page = await doc.getPage(p);
                          const vp = page.getViewport({scale: 1.5});
                          const canvas = document.createElement('canvas');
                          canvas.width = Math.max(1, Math.round(vp.width));
                          canvas.height = Math.max(1, Math.round(vp.height));
                          const ctx = canvas.getContext('2d');
                          if (ctx) {
                            ctx.fillStyle = '#FFFFFF';
                            ctx.fillRect(0, 0, canvas.width, canvas.height);
                            await page.render({canvasContext: ctx, viewport: vp, canvas}).promise;
                            const mime = fmt === 'png' ? 'image/png' : fmt === 'webp' ? 'image/webp' : 'image/jpeg';
                            const blob = await new Promise<Blob | null>((r) =>
                              canvas.toBlob((b) => r(b), mime, fmt === 'png' ? undefined : quality / 100)
                            );
                            if (blob) {
                              outputs.push({
                                name: applyFilenameTemplate(`${f.baseName}_p${p}`, 'convert', fmt, prefs?.defaultFilenameTemplate),
                                blob,
                                mime,
                              });
                            }
                          }
                          canvas.width = 0;
                          canvas.height = 0;
                        }
                      }
                      await (doc as unknown as {destroy?: () => Promise<void>}).destroy?.();
                    } else if (f.kind === 'document') {
                      const extracted = await extractDocumentText(f);
                      if (fmt === 'html') {
                        const esc = extracted.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                        const html = `<!doctype html><html><head><meta charset="utf-8"><title>${f.baseName}</title></head><body><pre style="white-space:pre-wrap;font-family:system-ui,sans-serif">${esc}</pre></body></html>`;
                        outputs.push({
                          name: applyFilenameTemplate(f.baseName, 'convert', 'html', prefs?.defaultFilenameTemplate),
                          blob: new Blob([html], {type: 'text/html;charset=utf-8'}),
                          mime: 'text/html;charset=utf-8',
                        });
                      } else if (fmt === 'pdf') {
                        const pdfDoc = await PDFDocument.create();
                        const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
                        const lines = transliterateForWinAnsi(extracted || f.name).match(/.{1,86}/g) ?? [''];
                        let page = pdfDoc.addPage([595, 842]);
                        let y = 790;
                        for (const ln of lines) {
                          if (y < 48) {
                            page = pdfDoc.addPage([595, 842]);
                            y = 790;
                          }
                          page.drawText(ln, {x: 42, y, size: 10.5, font, color: rgb(0.1, 0.1, 0.1)});
                          y -= 15;
                        }
                        const pdfBytes = await pdfDoc.save({useObjectStreams: true});
                        const copy = new Uint8Array(pdfBytes.byteLength);
                        copy.set(pdfBytes);
                        outputs.push({
                          name: applyFilenameTemplate(f.baseName, 'convert', 'pdf', prefs?.defaultFilenameTemplate),
                          blob: new Blob([copy], {type: 'application/pdf'}),
                          mime: 'application/pdf',
                        });
                      } else {
                        outputs.push({
                          name: applyFilenameTemplate(f.baseName, 'convert', 'txt', prefs?.defaultFilenameTemplate),
                          blob: new Blob([extracted], {type: 'text/plain;charset=utf-8'}),
                          mime: 'text/plain;charset=utf-8',
                        });
                      }
                    } else if (f.kind === 'video' || f.kind === 'audio') {
                      const ffRes = await runLocalFfmpegTool(
                        f.kind === 'video' ? 'video_convert' : 'audio_convert',
                        [f],
                        {format: fmt, quality: String(quality)},
                        (r) =>
                          setCustomBusy({
                            label: `${i + 1}/${files.length} · ${f.name} → ${fmt.toUpperCase()}`,
                            pct: Math.min(98, basePct + Math.round(r * (90 / files.length))),
                          })
                      );
                      for (const out of ffRes) {
                        const outExt = out.name.split('.').pop() || fmt;
                        const capSuffix =
                          f.kind === 'video' && (fmt === 'gif' || fmt === 'webp')
                            ? fmt === 'gif'
                              ? '-5s'
                              : '-8s'
                            : '';
                        outputs.push({
                          name: applyFilenameTemplate(
                            `${f.baseName}${capSuffix}`,
                            'convert',
                            outExt,
                            prefs?.defaultFilenameTemplate
                          ),
                          blob: out.blob,
                          mime: out.blob.type || mimeForExt(outExt),
                        });
                      }
                      if (f.kind === 'video' && fmt === 'gif') {
                        notices.push(
                          lang === 'tr'
                            ? `${f.name}: GIF çıktısı ilk 5 sn ile sınırlandı (sessiz).`
                            : `${f.name}: GIF output capped at first 5 s (muted).`
                        );
                      } else if (f.kind === 'video' && fmt === 'webp') {
                        notices.push(
                          lang === 'tr'
                            ? `${f.name}: Animasyonlu WebP ilk 8 sn ile sınırlandı (sessiz).`
                            : `${f.name}: Animated WebP capped at first 8 s (muted).`
                        );
                      }
                    }
                  } catch (err) {
                    notices.push(
                      `${f.name}: ${err instanceof Error ? err.message : lang === 'tr' ? 'dönüştürülemedi' : 'failed'}`
                    );
                  }
                }
                if (avifFallbackCount > 0) {
                  notices.unshift(
                    lang === 'tr'
                      ? `${avifFallbackCount} görselde tarayıcı AVIF kodlayıcısı bulunmadığı için yüksek verimli WEBP olarak kaydedildi.`
                      : `${avifFallbackCount} image(s) fell back to high-efficiency WEBP because this browser lacks an AVIF encoder.`
                  );
                }
                if (prefs?.autoStripExifOnExport) {
                  notices.push(
                    lang === 'tr'
                      ? 'EXIF/GPS gizlilik temizliği aktif: görsel üstverileri temizlendi.'
                      : 'Auto EXIF/GPS strip active: image metadata stripped.'
                  );
                }
                await commitCustomOutputs(title, outputs, notices.length > 0 ? notices.join(' · ') : undefined);
              } catch (err) {
                setCustomError(
                  err instanceof Error
                    ? err.message
                    : lang === 'tr'
                      ? 'Toplu dönüştürme sırasında hata oluştu.'
                      : 'Batch conversion failed.'
                );
              } finally {
                setCustomBusy(null);
              }
            }}
          />
        </ConfigShellJobContext.Provider>
        {renderCustomOverlays()}
      </>
    );
  }

  if (convertFormat) {
    return (
      <>
      <ConfigShellJobContext.Provider value={bottomJobBar}>
      <ConvertConfig
        files={files}
        format={convertFormat}
        availableFormats={targets}
        onChangeFormat={setConvertFormat}
        lang={lang}
        prefs={prefs}
        onBack={() => (directEntry ? onBack() : setConvertFormat(null))}
        onOpenVideoEditor={
          files.length === 1 && files[0]?.kind === 'video'
            ? () => openVideoEditorStudio(convertFormat)
            : undefined
        }
        onOpenDocumentPreview={onOpenDocumentPreview}
        onExport={(opts) => {
          const kind = files[0]?.kind;
          if (kind === 'image' && (convertFormat === 'mp4' || convertFormat === 'webm')) {
            const vidTool = SERVER_TOOLS.find((s) => s.id === 'video_convert');
            if (vidTool) {
              const srvOpts: Record<string, string> = {format: convertFormat};
              if (opts.kind === 'convert' && opts.quality) {
                srvOpts.quality = String(opts.quality);
              }
              onRunServer(vidTool, srvOpts);
            }
            return;
          }
          // [Roadmap 2 #18 & 3A] Handle AVIF output conversion & custom filename templates cleanly
          if (
            kind === 'image' &&
            opts.kind === 'convert' &&
            (convertFormat === 'avif' || hasCustomFilenameTemplate)
          ) {
            void (async () => {
              const title = `${t('Convert', lang)} · ${convertFormat.toUpperCase()}`;
              setCustomBusy({
                label: lang === 'tr' ? 'Görseller dönüştürülüyor...' : 'Converting images...',
                pct: 8,
              });
              const outputs: Array<{name: string; blob: Blob; mime?: string}> = [];
              let fellBackCount = 0;
              try {
                for (let i = 0; i < files.length; i++) {
                  const f = files[i];
                  setCustomBusy({
                    label: `${i + 1}/${files.length} · ${f.name}`,
                    pct: Math.round(((i + 0.5) / files.length) * 90) + 5,
                  });
                  if (convertFormat === 'avif') {
                    const res = await encodeImageAvifWithFallback(f.file, opts.quality, opts.maxDim);
                    if (res.fellBack) fellBackCount++;
                    outputs.push({
                      name: applyFilenameTemplate(f.baseName, 'convert', res.ext, prefs?.defaultFilenameTemplate),
                      blob: res.blob,
                      mime: mimeForExt(res.ext),
                    });
                  } else {
                    const blob = await convertImageBlob(f.file, convertFormat, opts.quality, opts.maxDim);
                    outputs.push({
                      name: applyFilenameTemplate(f.baseName, 'convert', convertFormat, prefs?.defaultFilenameTemplate),
                      blob,
                      mime: mimeForExt(convertFormat),
                    });
                  }
                }
                const notices: string[] = [];
                if (fellBackCount > 0) {
                  notices.push(
                    lang === 'tr'
                      ? 'Bu tarayıcı yerleşik AVIF kodlayıcı desteklemediği için çıktılar yüksek verimli WEBP olarak kaydedildi.'
                      : 'This browser lacks a built-in AVIF encoder; outputs were saved as high-efficiency WEBP instead.'
                  );
                }
                if (prefs?.autoStripExifOnExport) {
                  notices.push(
                    lang === 'tr'
                      ? 'Otomatik EXIF/GPS temizleme uygulandı.'
                      : 'Automatic EXIF/GPS stripping applied.'
                  );
                }
                await commitCustomOutputs(title, outputs, notices.length > 0 ? notices.join(' · ') : undefined);
              } catch (err) {
                setCustomError(
                  err instanceof Error
                    ? err.message
                    : lang === 'tr'
                      ? 'Görsel dönüştürme başarısız oldu.'
                      : 'Image conversion failed.'
                );
              } finally {
                setCustomBusy(null);
              }
            })();
            return;
          }
          if (kind === 'pdf' && (convertFormat === 'docx' || convertFormat === 'txt' || convertFormat === 'html')) {
            const toolId =
              convertFormat === 'docx'
                ? 'pdf_to_docx'
                : convertFormat === 'txt'
                  ? 'pdf_to_txt'
                  : 'pdf_to_html';
            const pdfTool = SERVER_TOOLS.find((s) => s.id === toolId);
            if (pdfTool) onRunServer(pdfTool, {});
            return;
          }
          if (kind === 'video') {
            const vidTool = SERVER_TOOLS.find((s) => s.id === 'video_convert');
            if (vidTool) {
              const srvOpts: Record<string, string> = {format: convertFormat};
              if (opts.kind === 'convert' && opts.quality) {
                srvOpts.quality = String(opts.quality);
              }
              onRunServer(vidTool, srvOpts);
            }
            return;
          }
          if (kind === 'audio') {
            const audTool = SERVER_TOOLS.find((s) => s.id === 'audio_convert');
            if (audTool) onRunServer(audTool, {format: convertFormat});
            return;
          }
          if (kind === 'document') {
            if (convertFormat === 'csv' || convertFormat === 'json') {
              const tblTool = SERVER_TOOLS.find((s) => s.id === 'table_convert');
              if (tblTool) onRunServer(tblTool, {format: convertFormat});
              return;
            }
            const docId =
              convertFormat === 'pdf'
                ? 'office_to_pdf'
                : convertFormat === 'docx'
                  ? 'doc_to_docx'
                  : convertFormat === 'html'
                    ? 'doc_to_html'
                    : 'office_to_text';
            const docTool = SERVER_TOOLS.find((s) => s.id === docId);
            if (docTool) onRunServer(docTool, {});
            return;
          }
          if (kind === 'pdf' && opts.kind === 'convert') {
            onRunLocal('PDF_TO_IMAGES', t('ToolPdfToImages', lang), {
              kind: 'pdfToImages',
              format: opts.format,
              quality: opts.quality,
              maxDim: opts.maxDim,
            });
          } else if (convertFormat === 'pdf') {
            onRunLocal('PDF_CREATE', t('ToolPdfCreate', lang), {kind: 'none'});
          } else {
            onRunLocal('CONVERT', `${t('Convert', lang)} · ${convertFormat.toUpperCase()}`, opts);
          }
        }}
      />
      </ConfigShellJobContext.Provider>
      {renderCustomOverlays()}
      </>
    );
  }

  if (
    selectedServerTool &&
    VIDEO_STUDIO_TOOL_IDS.has(selectedServerTool.id) &&
    files[0]?.kind === 'video'
  ) {
    const {tab: initVeTab, preset: initVePreset} = videoEditorPresetForTool(
      selectedServerTool.id,
      studioFormatHint
    );
    const studioDef = SERVER_TOOLS.find((s) => s.id === 'video_studio') ?? selectedServerTool;
    return (
      <Suspense
        fallback={
          <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-[#07080B] text-white">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-[var(--accent)]" />
            <p className="text-xs font-semibold text-white/70">
              {lang === 'tr' ? 'Video Düzenleyici yükleniyor...' : 'Loading Video Editor...'}
            </p>
          </div>
        }
      >
        <VideoEditor
          file={files[0]}
          lang={lang}
          initialTab={initVeTab}
          initialPreset={initVePreset}
          expArmadilloReel={!simpleMode && Boolean(prefs?.expArmadilloReel)}
          expArmadilloHideOnFullPreview={prefs?.expArmadilloHideOnFullPreview !== false}
          expArmadilloHideOnPlay={prefs?.expArmadilloHideOnPlay !== false}
          expVideoMobileGridInHeader={prefs?.expVideoMobileGridInHeader !== false}
          expVideoMobileMuteInTransport={prefs?.expVideoMobileMuteInTransport !== false}
          expTimelineAudioLayoutEnabled={!simpleMode && Boolean(prefs?.expTimelineAudioLayoutEnabled)}
          expTimelineAudioLayoutMode={prefs?.expTimelineAudioLayoutMode ?? 'paired'}
          onChangeTimelineAudioLayoutMode={
            onChangePrefs
              ? (mode) =>
                  onChangePrefs((prev) => ({
                    ...prev,
                    timelineAudioLayoutEnabled: true,
                    expTimelineAudioLayoutEnabled: true,
                    timelineAudioLayoutMode: mode,
                    expTimelineAudioLayoutMode: mode,
                  }))
              : undefined
          }
          expTimelineWaveformStyleEnabled={
            !simpleMode && Boolean(prefs?.expTimelineWaveformStyleEnabled)
          }
          expTimelineWaveformStyle={prefs?.expTimelineWaveformStyle ?? 'bars'}
          onChangeTimelineWaveformStyle={
            onChangePrefs
              ? (style) =>
                  onChangePrefs((prev) => ({
                    ...prev,
                    timelineWaveformStyleEnabled: true,
                    expTimelineWaveformStyleEnabled: true,
                    timelineWaveformStyle: style,
                    expTimelineWaveformStyle: style,
                  }))
              : undefined
          }
          compactTimeline={Boolean(prefs?.studioCompactTimeline)}
          expVideoExtraTimecodes={!simpleMode && Boolean(prefs?.expVideoExtraTimecodes)}
          expFxStickySlider={!simpleMode && Boolean(prefs?.expFxStickySlider)}
          expFxFavRecent={!simpleMode && Boolean(prefs?.expFxFavRecent)}
          expFxHoldCompare={!simpleMode && Boolean(prefs?.expFxHoldCompare)}
          expFxApplyAllClips={!simpleMode && Boolean(prefs?.expFxApplyAllClips)}
          expFxStyleRecipes={!simpleMode && Boolean(prefs?.expFxStyleRecipes)}
          expFxWatermarkSafeZone={!simpleMode && Boolean(prefs?.expFxWatermarkSafeZone)}
          expFxMiniTimelineBar={!simpleMode && Boolean(prefs?.expFxMiniTimelineBar)}
          expFxDragToTimeline={!simpleMode && Boolean(prefs?.expFxDragToTimeline)}
          expFxRangePainter={!simpleMode && Boolean(prefs?.expFxRangePainter)}
          expVeUnlimitedPanelTop={!simpleMode && Boolean(prefs?.expVeUnlimitedPanelTop)}
          expVeSmartInspectorPreview={Boolean(prefs?.expVeSmartInspectorPreview)}
          expVeSkipLookDeleteConfirm={!simpleMode && Boolean(prefs?.expVeSkipLookDeleteConfirm)}
          expAltLauncher={!simpleMode && Boolean(prefs?.expAltLauncher) && prefs?.expAltLauncherForVideo !== false}
          expAltLauncherStyle={prefs?.expAltLauncherStyle ?? 'cascade_sheet'}
          expAltLauncherLabelsEnabled={prefs?.expAltLauncherLabelsEnabled}
          expAltLauncherLabelMode={prefs?.expAltLauncherLabelMode ?? 'wrap'}
          expAltLauncherShowDesc={prefs?.expAltLauncherShowDesc !== false}
          expAltLauncherTextSize={prefs?.expAltLauncherTextSize ?? 'md'}
          videoEditorSizing={prefs?.videoEditorSizing}
          videoEditorAutoSizing={Boolean(prefs?.videoEditorAutoSizing)}
          veUtilityDockAlign={prefs?.veUtilityDockAlign ?? 'right'}
          onChangeVeUtilityDockAlign={
            onChangePrefs
              ? (align) =>
                  onChangePrefs((prev) => ({
                    ...prev,
                    veUtilityDockAlign: align,
                  }))
              : undefined
          }
          hideSystemNavBar={Boolean(prefs?.videoEditorHideNavBar)}
          onChangeVideoEditorSizing={
            onChangePrefs
              ? (patch) =>
                  onChangePrefs((prev) => ({
                    ...prev,
                    videoEditorAutoSizing: false,
                    videoEditorSizing: {...prev.videoEditorSizing, ...patch},
                  }))
              : undefined
          }
          onToggleVideoEditorAutoSizing={
            onChangePrefs
              ? (enabled) => {
                  const res = computeDeviceOptimalVeSizing();
                  onChangePrefs((prev) => ({
                    ...prev,
                    videoEditorAutoSizing: enabled,
                    ...(enabled ? {videoEditorSizing: res.sizing} : {}),
                  }));
                }
              : undefined
          }
          onOptimizeVideoEditorSizing={
            onChangePrefs
              ? (): DeviceOptimalVeSizingResult => {
                  const res = computeDeviceOptimalVeSizing();
                  onChangePrefs((prev) => ({
                    ...prev,
                    videoEditorAutoSizing: false,
                    videoEditorSizing: res.sizing,
                  }));
                  return res;
                }
              : undefined
          }
          onBack={() => (directEntry ? onBack() : setSelectedServerTool(null))}
          onExport={(opts, sourceFile) => onRunServer(studioDef, opts, sourceFile)}
        />
      </Suspense>
    );
  }

  if (selectedServerTool) {
    return (
      <ConfigShellJobContext.Provider value={bottomJobBar}>
      <ServerToolConfig
        key={selectedServerTool.id}
        tool={selectedServerTool}
        files={files}
        lang={lang}
        showToolLabels={showToolLabels}
        onToggleToolLabels={toggleToolLabels}
        onBack={() => (directEntry ? onBack() : setSelectedServerTool(null))}
        onOpenVideoEditor={
          files.length === 1 && files[0]?.kind === 'video'
            ? () => openVideoEditorStudio(selectedServerTool.id === 'video_convert' ? undefined : 'mp4')
            : undefined
        }
        onOpenDocumentPreview={onOpenDocumentPreview}
        onRun={(opts) => onRunServer(selectedServerTool, opts)}
      />
      </ConfigShellJobContext.Provider>
    );
  }

  if (selectedTool === 'PDF_VIEWER' && files[0]?.kind === 'pdf') {
    const activePdf = files[0];
    return (
      <div className="fixed inset-0 z-[75] flex flex-col overflow-hidden bg-[var(--surface)] px-safe">
        <PdfCanvasViewer
          file={activePdf.file}
          lang={lang}
          fileName={activePdf.name}
          fullScreen={true}
          onClose={() => (directEntry ? onBack() : setSelectedTool(null))}
          onOpenInStudio={onOpenPdfPro ? () => onOpenPdfPro('pdf_sign', activePdf) : undefined}
        />
      </div>
    );
  }

  if (selectedTool === 'CROP' && files[0]) {
    const imageFiles = files.filter((f) => f.kind === 'image');
    const primaryImg = imageFiles[0] ?? files[0];
    return (
      <>
        <CropEditor
          file={primaryImg}
          files={imageFiles}
          lang={lang}
          showToolLabels={showToolLabels}
          bottomJobBar={bottomJobBar}
          onBack={() => (directEntry ? onBack() : setSelectedTool(null))}
          onApply={(rect) => {
            // [Roadmap 3C] Handle Batch Crop, 90° Rotate, Flip H/V, Circle Avatar Mask, and custom filename template
            const applyBatch = Boolean(rect.applyToAll) && imageFiles.length > 1;
            const activeTarget =
              (rect.targetFileId ? imageFiles.find((f) => f.id === rect.targetFileId) : undefined) ?? primaryImg;
            const needsExtended =
              applyBatch ||
              activeTarget.id !== primaryImg.id ||
              Boolean(rect.rotate90Deg) ||
              Boolean(rect.flipH) ||
              Boolean(rect.flipV) ||
              Boolean(rect.circleMask) ||
              hasCustomFilenameTemplate;
            if (!needsExtended) {
              onRunLocal('CROP', t('ToolCrop', lang), {
                kind: 'crop',
                left: rect.left,
                top: rect.top,
                right: rect.right,
                bottom: rect.bottom,
                angleDeg: rect.angleDeg,
              });
              return;
            }
            const targetsToCrop = applyBatch ? imageFiles : [activeTarget];
            void (async () => {
              const title = applyBatch
                ? lang === 'tr'
                  ? `Toplu Kırpma (${targetsToCrop.length})`
                  : `Batch Crop (${targetsToCrop.length})`
                : t('ToolCrop', lang);
              setCustomBusy({
                label: lang === 'tr' ? 'Kırpılıyor...' : 'Cropping...',
                pct: 8,
              });
              try {
                const outputs: Array<{name: string; blob: Blob; mime?: string}> = [];
                for (let i = 0; i < targetsToCrop.length; i++) {
                  const f = targetsToCrop[i];
                  setCustomBusy({
                    label: `${i + 1}/${targetsToCrop.length} · ${f.name}`,
                    pct: Math.round(((i + 0.5) / targetsToCrop.length) * 90) + 5,
                  });
                  const {blob, ext} = await cropImageWithTransforms(f.file, f.ext, rect, 92);
                  const slug = rect.circleMask ? 'avatar' : 'crop';
                  outputs.push({
                    name: applyFilenameTemplate(f.baseName, slug, ext, prefs?.defaultFilenameTemplate),
                    blob,
                    mime: mimeForExt(ext),
                  });
                }
                const notice = prefs?.autoStripExifOnExport
                  ? lang === 'tr'
                    ? 'Otomatik EXIF/GPS temizleme uygulandı.'
                    : 'Automatic EXIF/GPS stripping applied.'
                  : undefined;
                await commitCustomOutputs(title, outputs, notice);
              } catch (err) {
                setCustomError(
                  err instanceof Error
                    ? err.message
                    : lang === 'tr'
                      ? 'Görsel kırpılırken hata oluştu.'
                      : 'Failed to crop image.'
                );
              } finally {
                setCustomBusy(null);
              }
            })();
          }}
        />
        {renderCustomOverlays()}
      </>
    );
  }

  if (selectedTool) {
    return (
      <>
      <ConfigShellJobContext.Provider value={bottomJobBar}>
      <LocalToolConfig
        key={selectedTool}
        toolId={selectedTool}
        files={files}
        lang={lang}
        prefs={prefs}
        showToolLabels={showToolLabels}
        onToggleToolLabels={toggleToolLabels}
        onBack={() => (directEntry ? onBack() : setSelectedTool(null))}
        onOpenPdfPro={onOpenPdfPro}
        onCommitCustomOutputs={commitCustomOutputs}
        onSetCustomBusy={setCustomBusy}
        onCustomError={setCustomError}
        onExport={(opts) => {
          const def = ALL_TOOLS[selectedTool];
          const title = def ? resolveToolTitle(def, lang) : selectedTool;
          onRunLocal(selectedTool, title, opts);
        }}
      />
      </ConfigShellJobContext.Provider>
      {renderCustomOverlays()}
      </>
    );
  }

  const totalToolsCount = localTools.length + serverTools.length;
  const categoryLabel = (cat: ToolCategory): string => {
    switch (cat) {
      case 'all':
        return t('CatAll', lang);
      case 'edit':
        return t('CatEdit', lang);
      case 'pdfdoc':
        return t('CatPdfDoc', lang);
      case 'media':
        return t('CatMedia', lang);
      case 'batch':
        return t('CatBatch', lang);
    }
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-[calc(6rem+var(--morph-safe-bottom))] pt-4 sm:px-6">
      <TopSubBar
        title={mode === 'convert' ? t('Convert', lang) : t('Tools', lang)}
        subtitle={`${files.length} ${t('FilesCount', lang)}`}
        lang={lang}
        onBack={onBack}
        rightAction={
          mode === 'tools' && !simpleMode ? (
            <button
              type="button"
              onClick={toggleToolLabels}
              aria-pressed={showToolLabels}
              aria-label={
                lang === 'tr'
                  ? showToolLabels
                    ? 'Simge odaklı görünüme geç'
                    : 'Açıklama ve etiketleri göster'
                  : showToolLabels
                    ? 'Switch to icon-first view'
                    : 'Show labels and descriptions'
              }
              title={
                lang === 'tr'
                  ? showToolLabels
                    ? 'Yazılar açık (Sade simgeye geç)'
                    : 'Simge modu (Yazıları aç)'
                  : showToolLabels
                    ? 'Labels on (Switch to icons)'
                    : 'Icon mode (Show labels)'
              }
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition-colors ${
                showToolLabels
                  ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                  : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--ink)]'
              }`}
            >
              <Type className="h-4.5 w-4.5" />
            </button>
          ) : undefined
        }
      />

      {/* Preview Strip or Live Video/Audio Player */}
      {firstKind === 'video' || firstKind === 'audio' ? (
        <div className="mt-4 space-y-3">
          <InlineMediaPreview files={files} lang={lang} />
          {files.length === 1 && firstKind === 'video' && (
            <button
              type="button"
              onClick={() => openVideoEditorStudio('mp4')}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-[var(--accent)]/45 bg-[var(--accent)]/12 px-4 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
            >
              <Scissors className="h-4 w-4 text-[var(--accent)]" />
              <span>{t('VeOpenStudioBtn', lang)}</span>
            </button>
          )}
        </div>
      ) : files[0] && (firstKind === 'document' || isRichDocumentExt(fileExtLower(files[0].name))) ? (
        <div className="mt-4">
          <DocumentQuickViewCard file={files[0]} lang={lang} onOpenFullPreview={onOpenDocumentPreview} />
        </div>
      ) : (
        <div className="mt-4 flex items-center gap-2 overflow-x-auto pb-1">
          {files.slice(0, 6).map((f) => (
            <FileThumb key={f.id} previewUrl={f.previewUrl} kind={f.kind} alt={f.name} sizeClass="h-14 w-14" />
          ))}
          {files.length > 6 && (
            <div className="font-mono-num flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-xs font-bold text-[var(--muted)]">
              +{files.length - 6}
            </div>
          )}
        </div>
      )}

      {mode === 'convert' ? (
        <div className="mt-6">
          <p className="mb-2.5 text-xs font-semibold text-[var(--muted)]">{t('SelectTargetFormat', lang)}</p>
          {targets.length === 0 ? (
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-4 text-sm text-[var(--muted)]">
              {t('NoToolsForMix', lang)}
            </div>
          ) : (
            <div className="divide-y divide-[var(--line)] rounded-3xl border border-[var(--line)] bg-[var(--surface)]">
              {targets.map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setConvertFormat(fmt)}
                  className="flex min-h-[60px] w-full items-center gap-3.5 px-4 py-3 text-left transition-colors hover:bg-[var(--inset)]/60 first:rounded-t-3xl last:rounded-b-3xl"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--accent)]">
                    <ArrowLeftRight className="h-4 w-4" />
                  </div>
                  <span className="flex-1 text-base font-bold text-[var(--ink)]">{fmt.toUpperCase()}</span>
                  <span className="text-xs font-medium text-[var(--muted)]">{t('Convert', lang)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="mt-5 space-y-5">
          {!simpleMode && totalToolsCount >= 5 && (
            <div className="space-y-3">
              <div className="relative flex items-center">
                <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--muted)]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('SearchToolsPlaceholder', lang)}
                  className="min-h-[44px] w-full rounded-2xl border border-[var(--line)] bg-[var(--surface)] pl-10 pr-12 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label={t('Clear', lang)}
                    className="absolute right-1 flex h-10 w-10 items-center justify-center rounded-xl text-[var(--muted)] hover:text-[var(--ink)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              {availableCategories.length > 2 && (
                <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)]/75 p-1">
                  <div className="no-scrollbar flex flex-nowrap items-center gap-1 overflow-x-auto">
                    {availableCategories.map((cat) => {
                      const active = activeCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setActiveCategory(cat)}
                          className={`inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-xl border px-3 text-[11.5px] font-bold whitespace-nowrap transition-colors active:scale-[0.97] ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)] shadow-sm'
                              : 'border-transparent bg-transparent text-[var(--muted)] hover:bg-[var(--surface)]/55 hover:text-[var(--ink)]'
                          }`}
                        >
                          {categoryLabel(cat)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {(() => {
            const CORE_LOCAL = new Set<ToolId>([
              'COMPRESS',
              'CROP',
              'FILTERS',
              'SCAN_DOC',
              'PDF_VIEWER',
              'PDF_CREATE',
              'PDF_MERGE',
              'PDF_SPLIT',
              'PDF_REMOVE_PAGES',
              'PDF_TO_IMAGES',
              'ZIP_CREATE',
              'ZIP_EXTRACT',
            ]);
            const CORE_SERVER = new Set<string>([
              'video_studio',
              'video_compress',
              'video_extract_audio',
              'video_trim',
              'audio_trim',
              'audio_convert',
              'audio_normalize',
              'office_to_pdf',
              'pdf_to_docx',
            ]);
            const visibleLocal =
              simpleMode && !simpleShowAllTools
                ? filteredLocalTools.filter((tool) => CORE_LOCAL.has(tool.id))
                : filteredLocalTools;
            const visibleServer =
              simpleMode && !simpleShowAllTools
                ? filteredServerTools.filter((tool) => CORE_SERVER.has(tool.id))
                : filteredServerTools;
            const hiddenCount =
              filteredLocalTools.length + filteredServerTools.length - (visibleLocal.length + visibleServer.length);

            return (
              <>
                {visibleLocal.length === 0 && visibleServer.length === 0 && (
                  <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-4 text-center text-xs text-[var(--muted)]">
                    {t('NoMatchingTools', lang)}
                  </div>
                )}

                {visibleLocal.length > 0 && (
                  <div>
                    {showToolLabels && !simpleMode && (
                      <p className="mb-2.5 text-xs font-semibold text-[var(--muted)]">
                        {t('ToolsForSelection', lang)}
                      </p>
                    )}
                    {showToolLabels ? (
                      <div className="divide-y divide-[var(--line)] rounded-3xl border border-[var(--line)] bg-[var(--surface)]">
                        {visibleLocal.map((tool: ToolDef) => {
                          const Icon = iconForTool(tool.id);
                          return (
                            <button
                              key={tool.id}
                              type="button"
                              onClick={() => {
                                if (tool.id === 'CONVERT') {
                                  setConvertFormat(isHeterogeneousBatch ? '__mixed__' : targets[0] ?? 'jpg');
                                } else {
                                  setSelectedTool(tool.id);
                                }
                              }}
                              className="flex min-h-[60px] w-full items-center gap-3.5 px-4 py-3 text-left transition-colors hover:bg-[var(--inset)]/60 first:rounded-t-3xl last:rounded-b-3xl"
                            >
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--accent)]">
                                <Icon className="h-5 w-5" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-bold text-[var(--ink)]">{resolveToolTitle(tool, lang)}</p>
                                {!simpleMode && (
                                  <p className="text-pretty text-xs leading-snug text-[var(--muted)]">{resolveToolDesc(tool, lang)}</p>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2.5 min-[380px]:grid-cols-3 sm:grid-cols-4">
                        {visibleLocal.map((tool: ToolDef) => {
                          const Icon = iconForTool(tool.id);
                          return (
                            <button
                              key={tool.id}
                              type="button"
                              onClick={() => {
                                if (tool.id === 'CONVERT') {
                                  setConvertFormat(isHeterogeneousBatch ? '__mixed__' : targets[0] ?? 'jpg');
                                } else {
                                  setSelectedTool(tool.id);
                                }
                              }}
                              title={`${resolveToolTitle(tool, lang)} — ${resolveToolDesc(tool, lang)}`}
                              className="flex min-h-[86px] flex-col items-center justify-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-2 py-3 text-center transition-all hover:border-[var(--accent)]/60 hover:bg-[var(--inset)]/50 active:scale-[0.97]"
                            >
                              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent)]/12 text-[var(--accent)]">
                                <Icon className="h-5 w-5" />
                              </div>
                              <span className="line-clamp-2 pb-[1px] text-[11px] font-bold leading-snug text-[var(--ink)]">
                                {resolveToolTitle(tool, lang)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {visibleServer.length > 0 && (
                  <div>
                    {showToolLabels && !simpleMode && (
                      <p className="mb-2.5 text-xs font-semibold text-[var(--muted)]">
                        {t('ServerTools', lang)}
                      </p>
                    )}
                    {showToolLabels ? (
                      <div className="divide-y divide-[var(--line)] rounded-3xl border border-[var(--line)] bg-[var(--surface)]">
                        {visibleServer.map((tool) => {
                          const ToolIcon = iconForServerTool(tool.id);
                          return (
                            <button
                              key={tool.id}
                              type="button"
                              onClick={() => setSelectedServerTool(tool)}
                              className="flex min-h-[60px] w-full items-center gap-3.5 px-4 py-3 text-left transition-colors hover:bg-[var(--inset)]/60 first:rounded-t-3xl last:rounded-b-3xl"
                            >
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--accent)]">
                                <ToolIcon className="h-5 w-5" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-bold text-[var(--ink)]">
                                  {lang === 'tr' ? tool.titleTr : tool.titleEn}
                                </p>
                                {!simpleMode && (
                                  <p className="text-pretty text-xs leading-snug text-[var(--muted)]">
                                    {lang === 'tr' ? tool.descTr : tool.descEn}
                                  </p>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2.5 min-[380px]:grid-cols-3 sm:grid-cols-4">
                        {visibleServer.map((tool) => {
                          const ToolIcon = iconForServerTool(tool.id);
                          const fullTitle = lang === 'tr' ? tool.titleTr : tool.titleEn;
                          const compactTitle = fullTitle.replace(/\s*\([^)]*\)/g, '').trim();
                          return (
                            <button
                              key={tool.id}
                              type="button"
                              onClick={() => setSelectedServerTool(tool)}
                              title={`${fullTitle} — ${lang === 'tr' ? tool.descTr : tool.descEn}`}
                              className="flex min-h-[86px] flex-col items-center justify-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-2 py-3 text-center transition-all hover:border-[var(--accent)]/60 hover:bg-[var(--inset)]/50 active:scale-[0.97]"
                            >
                              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent)]/12 text-[var(--accent)]">
                                <ToolIcon className="h-5 w-5" />
                              </div>
                              <span className="line-clamp-2 pb-[1px] text-[11px] font-bold leading-snug text-[var(--ink)]">
                                {compactTitle}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {simpleMode && hiddenCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setSimpleShowAllTools(true)}
                    className="flex min-h-[44px] w-full items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--surface)] text-xs font-bold text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--ink)]"
                  >
                    {lang === 'tr' ? `Diğer ${hiddenCount} aracı da göster` : `Show ${hiddenCount} more tools`}
                  </button>
                )}
              </>
            );
          })()}
        </div>
      )}
    </div>
  );
};

/* ---------- Sub-configurators with Live Canvas Previews ---------- */

const TopSubBar: React.FC<{
  title: string;
  subtitle: string;
  lang: Lang;
  onBack: () => void;
  rightAction?: React.ReactNode;
}> = ({title, subtitle, lang, onBack, rightAction}) => (
  <div className="flex items-center gap-2">
    <button
      type="button"
      onClick={onBack}
      aria-label={t('Back', lang)}
      className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]"
    >
      <ArrowLeft className="h-5 w-5" />
    </button>
    <div className="min-w-0 flex-1">
      <h2 className="text-balance text-[17px] font-extrabold leading-tight tracking-tight text-[var(--ink)] sm:text-xl">{title}</h2>
      <p className="mt-0.5 text-pretty text-xs leading-snug text-[var(--muted)]">{subtitle}</p>
    </div>
    {rightAction}
  </div>
);

const ConfigShell: React.FC<{
  title: string;
  subtitle: string;
  lang: Lang;
  exportLabel?: string;
  exportDisabled?: boolean;
  showToolLabels?: boolean;
  onToggleToolLabels?: () => void;
  pdfFile?: PickedFile | null;
  onBack: () => void;
  onExport: () => void;
  children: React.ReactNode;
}> = ({
  title,
  subtitle,
  lang,
  exportLabel,
  exportDisabled = false,
  showToolLabels,
  onToggleToolLabels,
  pdfFile,
  onBack,
  onExport,
  children,
}) => {
  const [pdfReaderOpen, setPdfReaderOpen] = useState(false);
  const [exportPending, setExportPending] = useState(false);
  const activeJobBar = React.useContext(ConfigShellJobContext);

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-[calc(7.5rem+var(--morph-safe-bottom))] pt-4 sm:px-6 lg:pb-10 [@media(max-height:580px)]:pb-4">
      <TopSubBar
        title={title}
        subtitle={subtitle}
        lang={lang}
        onBack={onBack}
        rightAction={
          pdfFile || onToggleToolLabels ? (
            <div className="flex shrink-0 items-center gap-1.5">
              {pdfFile && (
                <button
                  type="button"
                  onClick={() => setPdfReaderOpen(true)}
                  aria-label={lang === 'tr' ? 'PDF tam görüntüle' : 'Full PDF viewer'}
                  title={lang === 'tr' ? 'Tam Görüntüle' : 'Full View'}
                  className="flex h-11 items-center justify-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
                >
                  <Eye className="h-4 w-4 text-[var(--accent-text)]" />
                  <span className="hidden sm:inline">{lang === 'tr' ? 'Tam Görüntüle' : 'Read'}</span>
                </button>
              )}
              {onToggleToolLabels && (
                <button
                  type="button"
                  onClick={onToggleToolLabels}
                  aria-pressed={Boolean(showToolLabels)}
                  aria-label={
                    lang === 'tr'
                      ? showToolLabels
                        ? 'Simge odaklı görünüme geç'
                        : 'Yazı ve açıklamaları göster'
                      : showToolLabels
                        ? 'Switch to icon-first view'
                        : 'Show labels and descriptions'
                  }
                  title={
                    lang === 'tr'
                      ? showToolLabels
                        ? 'Yazılar açık (Sade simgeye geç)'
                        : 'Simge modu (Yazıları aç)'
                      : showToolLabels
                        ? 'Labels on (Switch to icons)'
                        : 'Icon mode (Show labels)'
                  }
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition-colors ${
                    showToolLabels
                      ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                      : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--ink)]'
                  }`}
                >
                  <Type className="h-4.5 w-4.5" />
                </button>
              )}
            </div>
          ) : undefined
        }
      />
      <div className="mt-5 space-y-5">{children}</div>
      {/* Ş8 & Ş9: Horizontal margin strictly >=16dp (48px), 50dp rounded-2xl single bottom slot (idle/running/done) */}
      <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-[var(--line)] bg-[var(--paper)]/95 pl-[max(1rem,var(--morph-safe-left))] pr-[max(1rem,var(--morph-safe-right))] pt-3 pb-[max(0.75rem,var(--morph-safe-bottom))] backdrop-blur-md sm:px-6 lg:static lg:mt-6 lg:border-0 lg:bg-transparent lg:p-0 [@media(max-height:580px)]:static [@media(max-height:580px)]:mt-4 [@media(max-height:580px)]:border-0 [@media(max-height:580px)]:bg-transparent [@media(max-height:580px)]:p-0">
        <div className="mx-auto max-w-2xl">
          {activeJobBar?.status === 'running' ? (
            <BottomProgressBarCard
              pct={activeJobBar.pct}
              elapsedSec={activeJobBar.elapsedSec}
              lang={lang}
              indeterminate={activeJobBar.indeterminate}
              stepLabel={activeJobBar.stepLabel}
              sourceDomain={activeJobBar.sourceDomain}
              accelMultiplier={activeJobBar.accelMultiplier}
              onExpand={activeJobBar.onExpand}
              onCancel={activeJobBar.onCancel}
              onSwitchToCapsule={activeJobBar.onSwitchToCapsule}
            />
          ) : activeJobBar?.status === 'done' ? (
            <div className="flex min-h-[50px] w-full items-stretch gap-2">
              <button
                type="button"
                onClick={activeJobBar.onDownloadDone}
                className="flex min-h-[50px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-2xl border border-emerald-500/50 bg-emerald-500/15 px-3 text-xs font-bold text-emerald-700 shadow-lg transition-transform active:scale-[0.98] dark:text-emerald-300 sm:gap-2 sm:px-5 sm:text-sm"
              >
                <Check className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap">
                  {isNativeApp()
                    ? lang === 'tr'
                      ? 'Tamamlandı · Klasöre Kaydet'
                      : 'Completed · Save to Folder'
                    : lang === 'tr'
                      ? 'Tamamlandı · İndir'
                      : 'Completed · Download'}
                </span>
              </button>
              <button
                type="button"
                onClick={activeJobBar.onCancel}
                aria-label={lang === 'tr' ? 'Tamamlandı çubuğunu kapat' : 'Dismiss completed bar'}
                title={lang === 'tr' ? 'Kapat — dışa aktarma butonuna dön' : 'Dismiss — back to export button'}
                className="flex h-[50px] w-[50px] shrink-0 items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] transition-colors hover:text-[var(--ink)] active:scale-95"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={exportPending || exportDisabled}
              onClick={() => {
                if (exportPending || exportDisabled) return;
                setExportPending(true);
                try {
                  onExport();
                } finally {
                  window.setTimeout(() => setExportPending(false), 1200);
                }
              }}
              className="morph-accent-btn flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl px-5 text-sm font-semibold shadow-lg transition-transform active:scale-[0.98] disabled:pointer-events-none disabled:opacity-60"
            >
              {exportPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4 w-4" />
              )}
              <span>{exportLabel ?? t('Export', lang)}</span>
            </button>
          )}
        </div>
      </div>

      {pdfFile && (
        <PdfReaderModal
          open={pdfReaderOpen}
          file={pdfFile.file}
          fileName={pdfFile.name}
          lang={lang}
          onClose={() => setPdfReaderOpen(false)}
        />
      )}
    </div>
  );
};

let lastOptionRailPeekAt = 0;

const OptionPills: React.FC<{
  options: Array<{value: string; label: string; icon?: React.ReactNode}>;
  selected: string;
  onSelect: (v: string) => void;
  layout?: 'auto' | 'grid' | 'scroll';
}> = ({options, selected, onSelect, layout = 'auto'}) => {
  const activeBtnRef = useRef<HTMLButtonElement | null>(null);
  const scrollRailRef = useRef<HTMLDivElement | null>(null);
  const count = options.length;
  const maxLabelLen = options.reduce((m, o) => Math.max(m, o.label.length), 0);
  const totalLabelLen = options.reduce((sum, o) => sum + o.label.length, 0);
  const hasIcons = options.some((o) => Boolean(o.icon));

  const fitsEqualGrid =
    count >= 2 &&
    count <= 5 &&
    ((count === 2 && maxLabelLen <= 22) ||
      (count === 3 && maxLabelLen <= 14 && totalLabelLen <= 34) ||
      (count === 4 && !hasIcons && maxLabelLen <= 9 && totalLabelLen <= 30) ||
      (count === 5 && !hasIcons && maxLabelLen <= 6 && totalLabelLen <= 26));

  const useGrid = layout === 'grid' || (layout === 'auto' && fitsEqualGrid);

  useEffect(() => {
    if (useGrid) return;
    const el = activeBtnRef.current;
    if (el && typeof el.scrollIntoView === 'function') {
      try {
        el.scrollIntoView({inline: 'center', block: 'nearest', behavior: 'smooth'});
      } catch {
        // Ignore smooth scroll unsupported environments
      }
    }
  }, [selected, useGrid]);

  useEffect(() => {
    if (useGrid) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const rail = scrollRailRef.current;
    if (!rail) return;

    let rafId = 0;
    let timerId = 0;
    let userInteracted = false;
    let unmounted = false;
    let peekCount = 0;
    let prevScrollBehavior = '';
    let behaviorOverridden = false;

    const cleanupBehavior = () => {
      if (behaviorOverridden && rail) {
        rail.style.scrollBehavior = prevScrollBehavior;
        behaviorOverridden = false;
      }
    };

    const stopCurrentAnim = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      cleanupBehavior();
    };

    const onUserInteract = () => {
      userInteracted = true;
      if (timerId) {
        window.clearTimeout(timerId);
        timerId = 0;
      }
      stopCurrentAnim();
    };

    rail.addEventListener('touchstart', onUserInteract, {passive: true});
    rail.addEventListener('pointerdown', onUserInteract, {passive: true});
    rail.addEventListener('wheel', onUserInteract, {passive: true});

    const easeInOutSine = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * x);

    const scheduleNext = (delayMs: number) => {
      if (unmounted || userInteracted || peekCount >= 3) return;
      timerId = window.setTimeout(() => {
        timerId = 0;
        if (unmounted || userInteracted) return;
        if (typeof document !== 'undefined' && document.hidden) {
          scheduleNext(10_000);
          return;
        }

        const maxScroll = rail.scrollWidth - rail.clientWidth;
        if (maxScroll <= 12) return;

        const startLeft = rail.scrollLeft;
        const peekSpan = Math.min(60, Math.max(30, Math.round(maxScroll * 0.45)));
        const targetLeft =
          maxScroll - startLeft > 12
            ? Math.min(maxScroll, startLeft + peekSpan)
            : Math.max(0, startLeft - peekSpan);
        if (Math.abs(targetLeft - startLeft) < 8) return;

        peekCount += 1;
        lastOptionRailPeekAt = Date.now();
        prevScrollBehavior = rail.style.scrollBehavior;
        rail.style.scrollBehavior = 'auto';
        behaviorOverridden = true;

        const outMs = 640;
        const holdMs = 260;
        const backMs = 720;
        const totalMs = outMs + holdMs + backMs;
        const t0 = performance.now();

        const step = (now: number) => {
          if (unmounted || userInteracted) return;
          const elapsed = now - t0;
          if (elapsed < outMs) {
            const p = easeInOutSine(elapsed / outMs);
            rail.scrollLeft = startLeft + (targetLeft - startLeft) * p;
          } else if (elapsed < outMs + holdMs) {
            rail.scrollLeft = targetLeft;
          } else if (elapsed < totalMs) {
            const p = easeInOutSine((elapsed - outMs - holdMs) / backMs);
            rail.scrollLeft = targetLeft + (startLeft - targetLeft) * p;
          } else {
            rail.scrollLeft = startLeft;
            cleanupBehavior();
            rafId = 0;
            scheduleNext(11_000);
            return;
          }
          rafId = requestAnimationFrame(step);
        };
        rafId = requestAnimationFrame(step);
      }, delayMs);
    };

    const sinceLast = Date.now() - lastOptionRailPeekAt;
    const initialDelay = lastOptionRailPeekAt === 0 || sinceLast > 30_000 ? 480 : 10_000;
    scheduleNext(initialDelay);

    return () => {
      unmounted = true;
      if (timerId) window.clearTimeout(timerId);
      stopCurrentAnim();
      rail.removeEventListener('touchstart', onUserInteract);
      rail.removeEventListener('pointerdown', onUserInteract);
      rail.removeEventListener('wheel', onUserInteract);
    };
  }, [useGrid]);

  const gridColsCls =
    count <= 2
      ? 'grid-cols-2'
      : count === 3
        ? 'grid-cols-3'
        : count === 4
          ? 'grid-cols-4'
          : 'grid-cols-5';

  if (useGrid) {
    return (
      <div
        role="group"
        className={`grid w-full ${gridColsCls} gap-1 rounded-2xl border border-[var(--line)] bg-[var(--inset)]/75 p-1`}
      >
        {options.map((opt) => {
          const active = opt.value === selected;
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => onSelect(opt.value)}
              className={`inline-flex min-h-[38px] w-full min-w-0 items-center justify-center gap-1 rounded-xl border px-1.5 py-1 text-center text-[11.5px] font-bold whitespace-nowrap transition-colors active:scale-[0.97] ${
                active
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)] shadow-sm'
                  : 'border-transparent bg-transparent text-[var(--muted)] hover:bg-[var(--surface)]/55 hover:text-[var(--ink)]'
              }`}
            >
              {opt.icon}
              <span className="truncate">{opt.label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      role="group"
      className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]/75"
    >
      <div
        ref={scrollRailRef}
        className="no-scrollbar flex flex-nowrap items-center gap-1 overflow-x-auto scroll-smooth p-1 scroll-px-1"
      >
        {options.map((opt) => {
          const active = opt.value === selected;
          return (
            <button
              key={opt.value}
              ref={active ? activeBtnRef : undefined}
              type="button"
              aria-pressed={active}
              onClick={() => onSelect(opt.value)}
              className={`inline-flex min-h-[38px] flex-1 shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 py-1 text-center text-[11.5px] font-bold whitespace-nowrap transition-colors active:scale-[0.97] ${
                active
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)] shadow-sm'
                  : 'border-transparent bg-transparent text-[var(--muted)] hover:bg-[var(--surface)]/55 hover:text-[var(--ink)]'
              }`}
            >
              {opt.icon}
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

const SliderField: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  onChange: (v: number) => void;
}> = ({label, value, min, max, step = 1, suffix = '%', onChange}) => {
  const [draft, setDraft] = useState(String(value));
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!editing) setDraft(String(value));
  }, [value, editing]);

  const commitDraft = (raw: string) => {
    const parsed = Number(raw);
    if (raw.trim() !== '' && Number.isFinite(parsed)) {
      const clamped = Math.max(min, Math.min(max, Math.round(parsed / step) * step));
      onChange(clamped);
      setDraft(String(clamped));
    } else {
      setDraft(String(value));
    }
  };

  const visibleLen = Math.max(1, (editing ? draft : String(value)).length);
  const inputWidthClass =
    visibleLen <= 2 ? 'w-[14px]' : visibleLen === 3 ? 'w-[21px]' : 'w-[28px]';

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--muted)]">{label}</span>
        <div className="inline-flex h-[22px] shrink-0 items-center gap-0.5 rounded-md border border-[var(--line)] bg-[var(--inset)] px-1.5 focus-within:border-[var(--accent)]">
          <input
            type="number"
            inputMode="numeric"
            min={min}
            max={max}
            step={step}
            aria-label={label}
            value={editing ? draft : value}
            onFocus={() => {
              setEditing(true);
              setDraft(String(value));
            }}
            onChange={(e) => {
              const nextRaw = e.target.value;
              setDraft(nextRaw);
              const parsed = Number(nextRaw);
              if (nextRaw.trim() !== '' && Number.isFinite(parsed) && parsed >= min && parsed <= max) {
                onChange(parsed);
              }
            }}
            onBlur={() => {
              setEditing(false);
              commitDraft(draft);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                setEditing(false);
                commitDraft(draft);
                (e.target as HTMLInputElement).blur();
              }
            }}
            className={`font-mono-num morph-num-input ${inputWidthClass} bg-transparent p-0 text-right text-[11px] leading-none font-bold text-[var(--accent)] outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`}
          />
          {suffix.trim() && (
            <span className="font-mono-num text-[10px] leading-none font-semibold text-[var(--muted)]">
              {suffix.trim()}
            </span>
          )}
        </div>
      </div>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={Math.max(min, Math.min(max, value))}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{
          '--slider-pct': `${max > min ? ((Math.max(min, Math.min(max, value)) - min) / (max - min)) * 100 : 0}%`,
        } as React.CSSProperties}
        className="morph-slider"
      />
    </div>
  );
};

const MAX_DIM_PRESETS = ['0', '3000', '2048', '1600', '1080'] as const;

const MaxDimControl: React.FC<{
  value: string;
  onChange: (v: string) => void;
  lang: Lang;
}> = ({value, onChange, lang}) => {
  const num = Number(value) || 0;
  const isCustom = num > 0 && !MAX_DIM_PRESETS.includes(String(num) as (typeof MAX_DIM_PRESETS)[number]);
  const [showBar, setShowBar] = useState(isCustom);
  const prevIsCustomRef = useRef(isCustom);

  useEffect(() => {
    if (isCustom && !prevIsCustomRef.current) {
      setShowBar(true);
    }
    prevIsCustomRef.current = isCustom;
  }, [isCustom]);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-[var(--muted)]">{t('MaxDimension', lang)}</p>
        <button
          type="button"
          onClick={() => {
            if (!showBar && num === 0) onChange('1920');
            setShowBar((v) => !v);
          }}
          className={`rounded-lg border px-2 py-0.5 text-[10.5px] font-bold transition-colors ${
            showBar
              ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
              : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]'
          }`}
        >
          {lang === 'tr' ? 'Özel px' : 'Custom px'}
        </button>
      </div>
      <OptionPills
        selected={isCustom ? 'custom' : value}
        onSelect={(v) => {
          if (v === '0') {
            setShowBar(false);
            onChange('0');
          } else {
            onChange(v);
          }
        }}
        options={[
          {value: '0', label: t('Original', lang)},
          {value: '3000', label: '3000'},
          {value: '2048', label: '2048'},
          {value: '1600', label: '1600'},
          {value: '1080', label: '1080'},
        ]}
      />
      {showBar && (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)]/60 px-3 py-2.5">
          <SliderField
            label={lang === 'tr' ? 'Piksel Sınırı (uzun kenar)' : 'Pixel Limit (long edge)'}
            value={num > 0 ? num : 1920}
            min={200}
            max={4096}
            step={10}
            suffix=" px"
            onChange={(v) => onChange(String(v))}
          />
        </div>
      )}
    </div>
  );
};

const ImageLiveEstimatePreview: React.FC<{
  file: PickedFile;
  mode: 'convert' | 'compress';
  format: string;
  quality: number;
  maxDim: number;
  targetPercent?: number;
  lang: Lang;
}> = ({file, mode, format, quality, maxDim, targetPercent, lang}) => {
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [outSize, setOutSize] = useState<number | null>(null);
  const [outDims, setOutDims] = useState<{w: number; h: number} | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [avifFellBack, setAvifFellBack] = useState(false);

  useEffect(() => {
    let active = true;
    let objUrl = '';
    const timer = window.setTimeout(async () => {
      setBusy(true);
      setAvifFellBack(false);
      try {
        let blob: Blob;
        if (mode === 'compress') {
          const res = await compressImageBlob(
            file.file,
            file.ext,
            quality,
            maxDim > 0 ? maxDim : undefined,
            targetPercent && targetPercent > 0 ? targetPercent : undefined
          );
          blob = res.blob;
        } else if (format === 'avif') {
          const avifRes = await encodeImageAvifWithFallback(
            file.file,
            quality,
            maxDim > 0 ? maxDim : undefined
          );
          blob = avifRes.blob;
          if (active) setAvifFellBack(avifRes.fellBack);
        } else {
          blob = await convertImageBlob(
            file.file,
            format,
            quality,
            maxDim > 0 ? maxDim : undefined
          );
        }
        if (!active) return;
        objUrl = URL.createObjectURL(blob);
        setPreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return objUrl;
        });
        setOutSize(blob.size);
        try {
          const dec = await decodeImage(blob, 4096);
          if (active) setOutDims({w: dec.width, h: dec.height});
          dec.bitmap.close();
        } catch {
          // ignore dim readout errors
        }
      } catch {
        // fallback to original previewUrl
      } finally {
        if (active) setBusy(false);
      }
    }, 220);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [file, mode, format, quality, maxDim, targetPercent]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const origSize = file.size || file.file.size;
  const savingsPct =
    outSize !== null && origSize > 0 ? Math.round(((origSize - outSize) / origSize) * 100) : null;
  const displayUrl = showOriginal ? file.previewUrl || previewUrl : previewUrl || file.previewUrl;

  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-2.5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-[var(--line)] bg-[var(--surface)] p-0.5 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => setShowOriginal(false)}
            className={`rounded-lg px-2.5 py-1 transition-colors ${
              !showOriginal
                ? 'bg-[var(--accent-btn-start,var(--accent))] text-[var(--accent-single-ink)] shadow-sm'
                : 'text-[var(--muted)] hover:text-[var(--ink)]'
            }`}
          >
            {lang === 'tr' ? 'Sonra' : 'After'}
          </button>
          <button
            type="button"
            onClick={() => setShowOriginal(true)}
            className={`rounded-lg px-2.5 py-1 transition-colors ${
              showOriginal
                ? 'bg-[var(--accent-btn-start,var(--accent))] text-[var(--accent-single-ink)] shadow-sm'
                : 'text-[var(--muted)] hover:text-[var(--ink)]'
            }`}
          >
            {lang === 'tr' ? 'Önce' : 'Before'}
          </button>
        </div>

        <div className="font-mono-num flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
          {busy ? (
            <span className="text-[var(--muted)]">
              {lang === 'tr' ? 'Hesaplanıyor…' : 'Estimating…'}
            </span>
          ) : outSize !== null ? (
            <>
              <span className="text-[var(--muted)]">{formatBytes(origSize)}</span>
              <span className="text-[var(--muted)]">→</span>
              <span className="font-bold text-[var(--ink)]">{formatBytes(outSize)}</span>
              {savingsPct !== null && savingsPct !== 0 && (
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold ${
                    savingsPct > 0
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {savingsPct > 0 ? `-%${savingsPct}` : `+%${Math.abs(savingsPct)}`}
                </span>
              )}
              {outDims && (
                <span className="rounded-md bg-[var(--surface)] px-1.5 py-0.5 text-[10px] text-[var(--muted)]">
                  {outDims.w}×{outDims.h}
                </span>
              )}
            </>
          ) : null}
        </div>
      </div>

      {displayUrl ? (
        <div className="relative flex items-center justify-center overflow-hidden rounded-xl bg-black/25">
          <img
            src={displayUrl}
            alt={file.name}
            className="mx-auto max-h-56 w-auto rounded-xl object-contain"
          />
          <span className="pointer-events-none absolute bottom-2 left-2 rounded-md bg-black/65 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-sm">
            {showOriginal
              ? lang === 'tr'
                ? 'Orijinal'
                : 'Original'
              : `${
                  mode === 'compress'
                    ? lang === 'tr'
                      ? 'Sıkıştırılmış'
                      : 'Compressed'
                    : avifFellBack
                      ? 'WEBP (AVIF Fallback)'
                      : format.toUpperCase()
                }`}
          </span>
        </div>
      ) : null}
      {avifFellBack && (
        <p className="mt-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 break-normal text-[11px] font-medium text-amber-700 dark:text-amber-300">
          {lang === 'tr'
            ? 'Bu tarayıcı yerel AVIF kodlayıcı desteklemiyor; dışa aktarmada otomatik WEBP kullanılacak.'
            : 'This browser lacks a native AVIF encoder; export will gracefully fall back to WEBP.'}
        </p>
      )}
    </div>
  );
};

interface VideoSizeEstimateDetails {
  originalLabel: string;
  rangeLabel: string;
  minSavedPct: number;
  maxSavedPct: number;
}

function formatCompactByteRange(low: number, high: number): string {
  const lowText = formatBytes(low);
  const highText = formatBytes(high);
  const lowParts = lowText.split(' ');
  const highParts = highText.split(' ');
  if (lowParts.length === 2 && highParts.length === 2 && lowParts[1] === highParts[1]) {
    return `~${lowParts[0]} – ${highParts[0]} ${highParts[1]}`;
  }
  return `~${lowText} – ${highText}`;
}

function estimateVideoSizeDetails(
  totalBytes: number,
  crf: string,
  resolution?: string,
  isGifSource?: boolean
): VideoSizeEstimateDetails | null {
  if (!totalBytes || totalBytes <= 0) return null;
  let low: number;
  let high: number;
  if (isGifSource) {
    low = Math.max(1024, Math.round(totalBytes * 0.15));
    high = Math.max(low + 1024, Math.round(totalBytes * 0.42));
  } else {
    const crfNum = Number(crf) || 26;
    const [qLow, qHigh] = crfNum <= 21 ? [0.72, 0.95] : crfNum <= 28 ? [0.45, 0.66] : [0.22, 0.38];
    const resFactor = resolution === '720' ? 0.68 : resolution === '480' ? 0.42 : 1;
    low = Math.max(1024, Math.round(totalBytes * qLow * resFactor));
    high = Math.max(low + 1024, Math.round(totalBytes * qHigh * resFactor));
  }
  const minSavedPct = Math.max(5, Math.min(95, Math.round((1 - high / totalBytes) * 100)));
  const maxSavedPct = Math.max(minSavedPct, Math.min(95, Math.round((1 - low / totalBytes) * 100)));
  return {
    originalLabel: formatBytes(totalBytes),
    rangeLabel: formatCompactByteRange(low, high),
    minSavedPct,
    maxSavedPct,
  };
}

export function estimateVideoSizeRange(
  totalBytes: number,
  crf: string,
  resolution?: string,
  isGifSource?: boolean
): string | null {
  const d = estimateVideoSizeDetails(totalBytes, crf, resolution, isGifSource);
  return d ? `${d.originalLabel} → ${d.rangeLabel}` : null;
}

const VideoOutputEstimateCard: React.FC<{
  specLabel: string;
  details: VideoSizeEstimateDetails | null;
  targetMb?: number | null;
  lang: Lang;
}> = ({specLabel, details, targetMb, lang}) => {
  const isTr = lang === 'tr';
  const hasTarget = typeof targetMb === 'number' && Number.isFinite(targetMb) && targetMb > 0;
  const badgeText = hasTarget
    ? `≤ ${targetMb} MB`
    : details
      ? isTr
        ? `-%${details.minSavedPct}–${details.maxSavedPct}`
        : `-${details.minSavedPct}–${details.maxSavedPct}%`
      : null;

  return (
    <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3.5 text-xs">
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--line)]/60">
        <span className="truncate text-[11px] font-semibold text-[var(--muted)]">
          {specLabel}
        </span>
        {badgeText && (
          <span className="font-mono-num shrink-0 rounded-lg border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-bold tabular-nums text-[var(--accent-text)]">
            {badgeText}
          </span>
        )}
      </div>

      {(details || hasTarget) && (
        <div className="grid grid-cols-2 divide-x divide-[var(--line)]/60 pt-2.5">
          <div className="min-w-0 pr-3">
            <p className="text-[11px] font-medium text-[var(--muted)]">
              {isTr ? 'Mevcut boyut' : 'Current size'}
            </p>
            <p className="font-mono-num mt-0.5 truncate text-[14px] font-extrabold tabular-nums text-[var(--ink)]">
              {details ? details.originalLabel : '—'}
            </p>
          </div>
          <div className="min-w-0 pl-3">
            <p className="text-[11px] font-medium text-[var(--muted)]">
              {hasTarget
                ? isTr
                  ? 'Hedef sınır'
                  : 'Target limit'
                : isTr
                  ? 'Tahmini çıktı'
                  : 'Est. output'}
            </p>
            <p className="font-mono-num mt-0.5 truncate text-[14px] font-extrabold tabular-nums text-[var(--accent-text)]">
              {hasTarget ? `≤ ${targetMb} MB` : details?.rangeLabel}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

function audioFormatSummary(fmt: string, lang: Lang): string {
  const f = fmt.toLowerCase();
  const isTr = lang === 'tr';
  if (f === 'mp3') return 'MP3 · 192 kbps (LAME)';
  if (f === 'm4a' || f === 'aac') return 'AAC · 192 kbps';
  if (f === 'ogg') return 'Vorbis · ~192 kbps';
  if (f === 'opus') return 'Opus · 128 kbps';
  if (f === 'wav') {
    return isTr
      ? 'WAV · Kayıpsız PCM (dosya boyutu belirgin artabilir)'
      : 'WAV · Lossless PCM (output file can be much larger)';
  }
  if (f === 'flac') {
    return isTr
      ? 'FLAC · Kayıpsız sıkıştırma (MP3’ten daha büyük)'
      : 'FLAC · Lossless compression (larger than MP3)';
  }
  if (f === 'mp4') {
    return isTr ? 'H.264 MP4 · AAC ses (video kapsayıcı)' : 'H.264 MP4 · AAC audio (video container)';
  }
  return `${f.toUpperCase()} · ${isTr ? 'Yerel FFmpeg ses kodlama' : 'Local FFmpeg audio encoding'}`;
}

const ConvertConfig: React.FC<{
  files: PickedFile[];
  format: string;
  availableFormats?: string[];
  onChangeFormat?: (nextFmt: string) => void;
  lang: Lang;
  prefs?: Prefs;
  onBack: () => void;
  onOpenVideoEditor?: () => void;
  onOpenDocumentPreview?: (file: PickedFile) => void;
  onExport: (opts: ToolOptions) => void;
}> = ({
  files,
  format,
  availableFormats = [],
  onChangeFormat,
  lang,
  prefs,
  onBack,
  onOpenVideoEditor,
  onOpenDocumentPreview,
  onExport,
}) => {
  const [quality, setQuality] = useState(90);
  const [videoCrf, setVideoCrf] = useState('24');
  const [maxDim, setMaxDim] = useState('0');
  const firstKind = files[0]?.kind;
  const fmtLower = format.toLowerCase();
  const isGifSource =
    firstKind === 'image' &&
    files.every((f) => f.ext.toLowerCase() === 'gif' || (f.mime || '').toLowerCase() === 'image/gif');
  const isRasterConvert =
    (firstKind === 'image' && !['pdf', 'ico', 'svg', 'mp4', 'webm'].includes(fmtLower)) ||
    (firstKind === 'pdf' && ['jpg', 'png', 'webp'].includes(fmtLower));
  const lossy = isRasterConvert && (fmtLower === 'jpg' || fmtLower === 'webp' || fmtLower === 'avif');
  const isVideoTranscode =
    (firstKind === 'video' && ['mp4', 'mov', 'webm', 'mkv'].includes(fmtLower)) ||
    (isGifSource && ['mp4', 'webm'].includes(fmtLower));
  const isVideoToGif = firstKind === 'video' && fmtLower === 'gif';
  const isVideoToWebp = firstKind === 'video' && fmtLower === 'webp';
  const isAudioTarget =
    firstKind === 'audio' ||
    (firstKind === 'video' && ['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'opus'].includes(fmtLower));
  const totalInputBytes = useMemo(() => files.reduce((acc, f) => acc + (f.size || 0), 0), [files]);
  const videoEstimateDetails = useMemo(
    () => (isVideoTranscode ? estimateVideoSizeDetails(totalInputBytes, videoCrf, undefined, isGifSource) : null),
    [isVideoTranscode, totalInputBytes, videoCrf, isGifSource]
  );
  const formatChoices = useMemo(() => {
    const list = availableFormats.length > 0 ? [...availableFormats] : [format];
    if (!list.includes(format)) list.unshift(format);
    return list;
  }, [availableFormats, format]);

  return (
    <ConfigShell
      title={`${t('Convert', lang)} · ${format.toUpperCase()}`}
      subtitle={`${files.length} ${t('FilesCount', lang)}`}
      lang={lang}
      pdfFile={firstKind === 'pdf' ? files[0] : null}
      onBack={onBack}
      onExport={() =>
        onExport({
          kind: 'convert',
          format,
          quality: isVideoTranscode ? Number(videoCrf) : quality,
          maxDim: Number(maxDim) > 0 ? Number(maxDim) : undefined,
        })
      }
    >
      {onChangeFormat && formatChoices.length > 1 && (
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[var(--muted)]">
              {lang === 'tr' ? 'Hedef Format' : 'Target Format'}
            </p>
            <span className="font-mono-num shrink-0 text-[11px] font-bold text-[var(--accent-text)]">
              {format.toUpperCase()}
            </span>
          </div>
          <OptionPills
            selected={format}
            onSelect={onChangeFormat}
            layout={formatChoices.length > 4 ? 'scroll' : 'auto'}
            options={formatChoices.map((fmt) => ({value: fmt, label: fmt.toUpperCase()}))}
          />
        </div>
      )}

      {(prefs?.autoStripExifOnExport || (prefs?.defaultFilenameTemplate && prefs.defaultFilenameTemplate !== '{name}_{tool}')) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {prefs?.autoStripExifOnExport && firstKind === 'image' && (
            <span className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>{lang === 'tr' ? 'Oto EXIF/GPS Temizliği Aktif' : 'Auto EXIF/GPS Strip Active'}</span>
            </span>
          )}
          {prefs?.defaultFilenameTemplate && prefs.defaultFilenameTemplate !== '{name}_{tool}' && (
            <span className="font-mono-num inline-flex items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1 text-[10.5px] font-semibold text-[var(--muted)]">
              <Tag className="h-3 w-3 text-[var(--accent-text)]" />
              <span>{prefs.defaultFilenameTemplate}</span>
            </span>
          )}
        </div>
      )}

      {(firstKind === 'video' || firstKind === 'audio') && (
        <InlineMediaPreview files={files} lang={lang} />
      )}

      {firstKind === 'pdf' && files[0] && (
        <PdfQuickPagePreview file={files[0].file} lang={lang} />
      )}

      {files[0] && (firstKind === 'document' || isRichDocumentExt(fileExtLower(files[0].name))) && (
        <DocumentQuickViewCard file={files[0]} lang={lang} onOpenFullPreview={onOpenDocumentPreview} />
      )}

      {firstKind === 'video' && onOpenVideoEditor && (
        <button
          type="button"
          onClick={onOpenVideoEditor}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-[var(--accent)]/45 bg-[var(--accent)]/12 px-4 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
        >
          <Scissors className="h-4 w-4 text-[var(--accent-text)]" />
          <span>{t('VeOpenStudioBtn', lang)}</span>
        </button>
      )}

      {firstKind === 'image' && files[0] && (
        isRasterConvert ? (
          <ImageLiveEstimatePreview
            file={files[0]}
            mode="convert"
            format={format}
            quality={quality}
            maxDim={Number(maxDim) || 0}
            lang={lang}
          />
        ) : files[0].previewUrl ? (
          <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-2">
            <img
              src={files[0].previewUrl}
              alt={files[0].name}
              className="mx-auto max-h-56 w-auto rounded-xl object-contain"
            />
          </div>
        ) : null
      )}

      {isVideoTranscode && (
        <div className="space-y-3">
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[var(--muted)]">{t('Quality', lang)}</p>
              <span className="font-mono-num shrink-0 text-[11px] font-semibold text-[var(--ink)]">
                CRF {videoCrf}
              </span>
            </div>
            <OptionPills
              selected={videoCrf}
              onSelect={setVideoCrf}
              layout="grid"
              options={[
                {value: '20', label: t('High', lang)},
                {value: '24', label: t('Balanced', lang)},
                {value: '32', label: t('Small', lang)},
              ]}
            />
          </div>
          <VideoOutputEstimateCard
            specLabel={`${fmtLower === 'webm' ? 'VP8 WebM' : `H.264 ${format.toUpperCase()}`} · CRF ${videoCrf}${isGifSource ? (lang === 'tr' ? ' · Sessiz' : ' · Muted') : ''}`}
            details={videoEstimateDetails}
            lang={lang}
          />
        </div>
      )}

      {isVideoToGif && (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2.5 text-xs text-[var(--muted)]">
          {lang === 'tr'
            ? 'İlk 5 sn · 10 FPS · maks. 400 px genişlik · sessiz (dosya adına -5s eklenir).'
            : 'First 5 s · 10 FPS · max 400 px width · muted (adds -5s to filename).'}
        </div>
      )}

      {isVideoToWebp && (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2.5 text-xs text-[var(--muted)]">
          {lang === 'tr'
            ? 'İlk 8 sn · 12 FPS · maks. 480 px genişlik · Animasyonlu WebP, sessiz (dosya adına -8s eklenir).'
            : 'First 8 s · 12 FPS · max 480 px width · Animated WebP, muted (adds -8s to filename).'}
        </div>
      )}

      {isAudioTarget && (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2.5 text-xs text-[var(--muted)]">
          {audioFormatSummary(format, lang)}
        </div>
      )}

      {lossy && (
        <SliderField label={t('Quality', lang)} value={quality} min={40} max={100} onChange={setQuality} />
      )}
      {isRasterConvert ? (
        <MaxDimControl value={maxDim} onChange={setMaxDim} lang={lang} />
      ) : (
        <div className="divide-y divide-[var(--line)] rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
          {files.map((f, i) => (
            <div key={f.id} className="flex items-center gap-3 px-4 py-2.5">
              <span className="font-mono-num text-xs font-bold text-[var(--accent-text)]">{i + 1}.</span>
              <FileThumb previewUrl={f.previewUrl} kind={f.kind} alt={f.name} sizeClass="h-9 w-9" />
              <LongPressTruncatedText text={f.name} lang={lang} className="flex-1 truncate text-sm text-[var(--ink)]" />
              <span className="font-mono-num text-xs font-semibold text-[var(--accent-text)]">
                → {format.toUpperCase()}
              </span>
            </div>
          ))}
        </div>
      )}
    </ConfigShell>
  );
};

// [Roadmap 2 #18] Heterogeneous (Mixed-Type) Batch Converter — per-file target format selector
const MixedBatchConvertConfig: React.FC<{
  files: PickedFile[];
  lang: Lang;
  prefs?: Prefs;
  onBack: () => void;
  onRunMixed: (perFileFormats: Record<string, string>, quality: number, maxDim: number) => Promise<void>;
}> = ({files, lang, prefs, onBack, onRunMixed}) => {
  const isTr = lang === 'tr';
  const [quality, setQuality] = useState(88);
  const [maxDim, setMaxDim] = useState('0');
  const [formatsById, setFormatsById] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const f of files) {
      const choices = convertTargetsForSelection([f]).filter((c) => {
        if (f.kind === 'pdf') return ['jpg', 'png', 'webp', 'txt'].includes(c);
        if (f.kind === 'document') return ['pdf', 'txt', 'html'].includes(c);
        return true;
      });
      const preferred = choices.find((c) => c !== f.ext.toLowerCase()) ?? choices[0] ?? '';
      if (preferred) init[f.id] = preferred;
    }
    return init;
  });

  useEffect(() => {
    setFormatsById((prev) => {
      const next: Record<string, string> = {};
      for (const f of files) {
        if (prev[f.id]) {
          next[f.id] = prev[f.id];
          continue;
        }
        const choices = convertTargetsForSelection([f]).filter((c) => {
          if (f.kind === 'pdf') return ['jpg', 'png', 'webp', 'txt'].includes(c);
          if (f.kind === 'document') return ['pdf', 'txt', 'html'].includes(c);
          return true;
        });
        const preferred = choices.find((c) => c !== f.ext.toLowerCase()) ?? choices[0] ?? '';
        if (preferred) next[f.id] = preferred;
      }
      return next;
    });
  }, [files]);

  const convertibleCount = files.filter((f) => Boolean(formatsById[f.id])).length;

  return (
    <ConfigShell
      title={isTr ? 'Karışık Toplu Dönüştürme' : 'Mixed-Type Batch Convert'}
      subtitle={`${files.length} ${t('FilesCount', lang)}`}
      lang={lang}
      exportLabel={
        isTr ? `Tümünü Dönüştür (${convertibleCount})` : `Convert All (${convertibleCount})`
      }
      exportDisabled={convertibleCount === 0}
      onBack={onBack}
      onExport={() => {
        void onRunMixed(formatsById, quality, Number(maxDim) || 0);
      }}
    >
      <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3.5 text-xs leading-relaxed text-[var(--muted)]">
        <p className="break-normal">
          {isTr
            ? 'Farklı türdeki dosyalar için her satırdan ayrı hedef format seçebilirsiniz. Tüm dönüşümler cihazınızda yerel olarak çalışır.'
            : 'Choose an individual target format for each file across mixed types. All conversions run locally on your device.'}
        </p>
        {prefs?.autoStripExifOnExport && (
          <p className="mt-1.5 inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{isTr ? 'Oto EXIF/GPS Temizliği Aktif' : 'Auto EXIF/GPS Strip Active'}</span>
          </p>
        )}
      </div>

      <div className="divide-y divide-[var(--line)] rounded-3xl border border-[var(--line)] bg-[var(--surface)]">
        {files.map((f, idx) => {
          const choices = convertTargetsForSelection([f]).filter((c) => {
            if (f.kind === 'pdf') return ['jpg', 'png', 'webp', 'txt'].includes(c);
            if (f.kind === 'document') return ['pdf', 'txt', 'html'].includes(c);
            return true;
          });
          const selected = formatsById[f.id] || '';
          return (
            <div key={f.id} className="flex items-center gap-3 px-4 py-3">
              <span className="font-mono-num shrink-0 text-xs font-bold text-[var(--accent-text)]">
                {idx + 1}.
              </span>
              <FileThumb previewUrl={f.previewUrl} kind={f.kind} alt={f.name} sizeClass="h-10 w-10" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-[var(--ink)]">{f.name}</p>
                <p className="font-mono-num text-[10.5px] text-[var(--muted)]">
                  {(f.ext || f.kind).toUpperCase()} · {formatBytes(f.size)}
                </p>
              </div>
              {choices.length > 0 ? (
                <select
                  aria-label={`${f.name} ${isTr ? 'hedef format' : 'target format'}`}
                  value={selected}
                  onChange={(e) =>
                    setFormatsById((prev) => ({...prev, [f.id]: e.target.value}))
                  }
                  className="font-mono-num min-h-[40px] shrink-0 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-xs font-bold uppercase text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                >
                  {choices.map((c) => (
                    <option key={c} value={c}>
                      → {c.toUpperCase()}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="shrink-0 rounded-lg bg-[var(--inset)] px-2 py-1 text-[10px] font-semibold text-[var(--muted)]">
                  {isTr ? 'Desteklenmez' : 'Unsupported'}
                </span>
              )}
            </div>
          );
        })}
      </div>

      <SliderField label={t('Quality', lang)} value={quality} min={40} max={100} onChange={setQuality} />
      <MaxDimControl value={maxDim} onChange={setMaxDim} lang={lang} />
    </ConfigShell>
  );
};

const LocalToolConfig: React.FC<{
  toolId: ToolId;
  files: PickedFile[];
  lang: Lang;
  prefs?: Prefs;
  showToolLabels?: boolean;
  onToggleToolLabels?: () => void;
  onBack: () => void;
  onOpenPdfPro?: (tab: 'pdf_organize' | 'pdf_sign', file?: PickedFile) => void;
  onCommitCustomOutputs?: (
    title: string,
    outputs: Array<{name: string; blob: Blob; mime?: string}>,
    notice?: string
  ) => Promise<void>;
  onSetCustomBusy?: (busy: {label: string; pct: number} | null) => void;
  onCustomError?: (msg: string) => void;
  onExport: (opts: ToolOptions) => void;
}> = ({
  toolId,
  files,
  lang,
  prefs,
  showToolLabels = false,
  onToggleToolLabels,
  onBack,
  onOpenPdfPro,
  onCommitCustomOutputs,
  onSetCustomBusy,
  onCustomError,
  onExport,
}) => {
  // Compress
  const [quality, setQuality] = useState(toolId === 'COMPRESS' ? 82 : 92);
  const [maxDim, setMaxDim] = useState('0');
  const [reduction, setReduction] = useState('0');

  // Shared image format
  const initialImgFmt = ENCODABLE_IMAGE_FORMATS.includes(files[0]?.ext)
    ? ['ico', 'svg', 'gif', 'bmp'].includes(files[0].ext)
      ? 'png'
      : files[0].ext === 'jpeg'
        ? 'jpg'
        : files[0].ext
    : 'jpg';
  const [format, setFormat] = useState(toolId === 'METADATA' ? initialImgFmt : 'jpg');

  // Long-Screenshot Stitcher (M-07)
  const [stitchDirection, setStitchDirection] = useState<'vertical' | 'horizontal'>('vertical');
  const [stitchGap, setStitchGap] = useState('0');

  // DPI Converter
  const [targetDpi, setTargetDpi] = useState(300);
  const [dpiMode, setDpiMode] = useState<'metadata' | 'resample'>('metadata');
  const [sourceDpi, setSourceDpi] = useState(72);
  const [dpiFormat, setDpiFormat] = useState<'jpg' | 'png'>(initialImgFmt === 'png' ? 'png' : 'jpg');
  const [dpiSrcDims, setDpiSrcDims] = useState<{w: number; h: number} | null>(null);
  const [detectedDpi, setDetectedDpi] = useState<number | null>(null);

  useEffect(() => {
    if (toolId !== 'DPI_CONVERT' || !files[0]) return;
    let active = true;
    void readImageDpiFromBlob(files[0].file).then((dpiVal) => {
      if (!active) return;
      setDetectedDpi(dpiVal);
      if (dpiVal && dpiVal >= 50 && dpiVal <= 1200) {
        setSourceDpi(dpiVal);
      }
    });
    void decodeImage(files[0].file, 4096)
      .then((d) => {
        if (active) setDpiSrcDims({w: d.width, h: d.height});
        d.bitmap.close();
      })
      .catch(() => {
        if (active) setDpiSrcDims(null);
      });
    return () => {
      active = false;
    };
  }, [toolId, files]);

  // Edit
  const [rotate, setRotate] = useState('0');
  const [editSrcDims, setEditSrcDims] = useState<{w: number; h: number} | null>(null);

  useEffect(() => {
    if (toolId !== 'EDIT' || !files[0]) return;
    let active = true;
    const f = files[0].file;
    createImageBitmap(f)
      .then((bmp) => {
        if (active) setEditSrcDims({w: bmp.width, h: bmp.height});
        bmp.close();
      })
      .catch(() => {
        if (files[0]?.previewUrl) {
          const img = new Image();
          img.onload = () => {
            if (active && img.naturalWidth > 0 && img.naturalHeight > 0) {
              setEditSrcDims({w: img.naturalWidth, h: img.naturalHeight});
            }
          };
          img.src = files[0].previewUrl;
        } else if (active) {
          setEditSrcDims(null);
        }
      });
    return () => {
      active = false;
    };
  }, [toolId, files]);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [scale, setScale] = useState('100');

  // Frame
  const [bgColor, setBgColor] = useState('#192B43');
  const [padding, setPadding] = useState(40);
  const [radius, setRadius] = useState(20);
  const [shadow, setShadow] = useState(true);
  const [frameStyle, setFrameStyle] = useState<MockupFrameStyle>('classic');
  const [frameBgPreset, setFrameBgPreset] = useState<MockupBgPreset>('midnight');
  const [frameExifSummary, setFrameExifSummary] = useState('');

  // Collage
  const [columns, setColumns] = useState('2');
  const [gap, setGap] = useState(14);
  const [collageTransforms, setCollageTransforms] = useState<Record<number, CollageCellTransform>>({});
  const [selectedCollageCell, setSelectedCollageCell] = useState<number>(0);
  const collageStageRef = useRef<HTMLCanvasElement>(null);
  const collagePointersRef = useRef<Map<number, {x: number; y: number}>>(new Map());
  const collageGestureRef = useRef<{
    mode: 'pan' | 'pinch';
    cellIdx: number;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
    origZoom: number;
    startDist: number;
  } | null>(null);

  // Scan Doc
  const [scanMode, setScanMode] = useState<ScanMode>('bw');
  const [scanStrength, setScanStrength] = useState(65);
  const [scanFormat, setScanFormat] = useState('pdf');
  const [scanCorners, setScanCorners] = useState<PerspectiveCorners>(
    () => DEFAULT_SCAN_CORNERS.map((p) => ({...p})) as PerspectiveCorners
  );
  const [scanEditCorners, setScanEditCorners] = useState(false);
  const [scanAspect, setScanAspect] = useState<number>(0.75);
  const scanStageRef = useRef<HTMLDivElement>(null);
  const activeCornerDragRef = useRef<number | null>(null);

  // Social Fit
  const [socialAspect, setSocialAspect] = useState<SocialAspect>('4:5');
  const [socialFill, setSocialFill] = useState<SocialFillMode>('blur');

  // Redact
  const [redactBoxes, setRedactBoxes] = useState<RedactBox[]>([{x: 0.25, y: 0.36, w: 0.5, h: 0.22}]);
  const [redactStyle, setRedactStyle] = useState<RedactStyle>('pixelate');
  const [redactStrength, setRedactStrength] = useState(62);
  const [draftBox, setDraftBox] = useState<{x0: number; y0: number; x1: number; y1: number} | null>(null);
  const [hasCustomDrawn, setHasCustomDrawn] = useState(false);

  // Grid Split
  const [gridPreset, setGridPreset] = useState('3x1');

  // GIF Maker
  const [gifFps, setGifFps] = useState('4');
  const [gifMaxDim, setGifMaxDim] = useState('720');

  // Passport / ID Grid
  const [passportPaper, setPassportPaper] = useState<'10x15' | 'a4'>('10x15');
  const [passportCount, setPassportCount] = useState<'4' | '8' | '9'>('8');
  const [passportFormat, setPassportFormat] = useState('jpg');

  // PDF Split / Remove / Extract / Rotate / Watermark / N-Up
  const [splitMode, setSplitMode] = useState<'every' | 'ranges'>('ranges');
  const [everyN, setEveryN] = useState(1);
  const [ranges, setRanges] = useState('');
  const [pdfDeg, setPdfDeg] = useState('90');
  const [pdfPageRotations, setPdfPageRotations] = useState<number[]>([]);
  const [pdfDeleteRanges, setPdfDeleteRanges] = useState('');
  const [pdfExtractMode, setPdfExtractMode] = useState<'reverse' | 'custom'>('custom');
  const [pdfExtractOrder, setPdfExtractOrder] = useState('1');
  const [pdfWmText, setPdfWmText] = useState(lang === 'tr' ? 'ÖRNEK' : 'CONFIDENTIAL');
  const [pdfWmPos, setPdfWmPos] = useState<'diagonal' | 'center'>('diagonal');
  const [pdfWmOpacity, setPdfWmOpacity] = useState(28);
  const [pdfWmColor, setPdfWmColor] = useState('#64748B');
  const [pdfWmCx, setPdfWmCx] = useState(0.5);
  const [pdfWmCy, setPdfWmCy] = useState(0.5);
  const [pdfWmScale, setPdfWmScale] = useState(1);
  const [pdfNupCount, setPdfNupCount] = useState<'2' | '4'>('2');

  // Filters
  const [filterPreset, setFilterPreset] = useState<FilterPreset>('none');
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [blurPx, setBlurPx] = useState(0);

  // Watermark
  const [wmText, setWmText] = useState('Morph');
  const [wmPos, setWmPos] = useState<WatermarkPosition>('bottom-right');
  const [wmCx, setWmCx] = useState(0.5);
  const [wmCy, setWmCy] = useState(0.5);
  const [wmOpacity, setWmOpacity] = useState(75);
  const [wmScale, setWmScale] = useState('1');
  const [wmColor, setWmColor] = useState('#FFFFFF');
  const wmDraggingRef = useRef(false);

  // GIF live animated preview
  const [gifPlaying, setGifPlaying] = useState(true);
  const [gifFrameIdx, setGifFrameIdx] = useState(0);

  useEffect(() => {
    if (toolId !== 'GIF_MAKE') return;
    setGifFrameIdx((prev) => (files.length > 0 ? prev % files.length : 0));
  }, [toolId, files.length]);

  useEffect(() => {
    if (toolId !== 'GIF_MAKE' || !gifPlaying || files.length <= 1) return;
    const fpsNum = Math.max(1, Number(gifFps) || 4);
    const intervalMs = Math.max(60, Math.round(1000 / fpsNum));
    const timer = window.setInterval(() => {
      setGifFrameIdx((prev) => (prev + 1) % files.length);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [toolId, gifPlaying, gifFps, files.length]);

  // PDF Stamp
  const [stampText, setStampText] = useState('');
  const [stampPageNums, setStampPageNums] = useState(true);
  const [stampPos, setStampPos] = useState<'bottom' | 'top'>('bottom');

  // Batch Rename
  const [renameBase, setRenameBase] = useState('');
  const [renamePrefix, setRenamePrefix] = useState('');
  const [renameSuffix, setRenameSuffix] = useState('');
  const [renameFind, setRenameFind] = useState('');
  const [renameReplace, setRenameReplace] = useState('');
  const [renameNumbering, setRenameNumbering] = useState(files.length > 1);
  const [renameStartNum, setRenameStartNum] = useState(1);
  const [renameCase, setRenameCase] = useState<BatchRenameRules['letterCase']>('keep');
  const [renameAdvancedOpen, setRenameAdvancedOpen] = useState(false);
  const [renameShowAllPreview, setRenameShowAllPreview] = useState(false);
  // [Roadmap 4] Batch Rename tokens ({date}, {w}x{h}) & Regex Find/Replace
  const [renameUseRegex, setRenameUseRegex] = useState(false);
  const [renameMetaById, setRenameMetaById] = useState<Record<string, {date: string; dims: string}>>({});

  useEffect(() => {
    if (toolId !== 'BATCH_RENAME') return;
    let active = true;
    void (async () => {
      const next: Record<string, {date: string; dims: string}> = {};
      for (const f of files.slice(0, 60)) {
        let dateStr = formatDateIso(f.file.lastModified || Date.now());
        let dimsStr = '';
        if (f.kind === 'image') {
          try {
            const exif = await readImageExif(f.file);
            if (exif?.dateTaken) {
              const m = exif.dateTaken.match(/(\d{4})[:/-](\d{2})[:/-](\d{2})/);
              if (m) dateStr = `${m[1]}-${m[2]}-${m[3]}`;
            }
          } catch {
            // Keep lastModified fallback
          }
          try {
            const dec = await decodeImage(f.file, 4096);
            dimsStr = `${dec.width}x${dec.height}`;
            dec.bitmap.close();
          } catch {
            // Ignore dim decode errors
          }
        }
        next[f.id] = {date: dateStr, dims: dimsStr};
      }
      if (active) setRenameMetaById(next);
    })();
    return () => {
      active = false;
    };
  }, [toolId, files]);

  // File Hash Report & Optional Verification
  const [hashReportFmt, setHashReportFmt] = useState<'txt' | 'json'>('txt');
  const [hashExpectedInput, setHashExpectedInput] = useState('');
  const [hashLiveMap, setHashLiveMap] = useState<Record<string, InspectedFileInfo>>({});
  const [hashLiveLoading, setHashLiveLoading] = useState(false);
  const [hashCopiedKey, setHashCopiedKey] = useState<string | null>(null);

  // EXIF & GPS Viewer + Metadata Editor (METADATA)
  const [exifInfo, setExifInfo] = useState<ExifSummary | null>(null);
  const [exifLoading, setExifLoading] = useState(false);
  const [exifCopied, setExifCopied] = useState(false);
  // [Roadmap 4] Metadata edit & write state for PDF (Title/Author/Subject/Keywords) & Image (Description/Copyright)
  const [metaMode, setMetaMode] = useState<'strip' | 'edit'>('strip');
  const [pdfMetaTitle, setPdfMetaTitle] = useState('');
  const [pdfMetaAuthor, setPdfMetaAuthor] = useState('');
  const [pdfMetaSubject, setPdfMetaSubject] = useState('');
  const [pdfMetaKeywords, setPdfMetaKeywords] = useState('');
  const [imgMetaDesc, setImgMetaDesc] = useState('');
  const [imgMetaCopyright, setImgMetaCopyright] = useState('');

  useEffect(() => {
    if (toolId !== 'METADATA' || files[0]?.kind !== 'pdf') return;
    let active = true;
    void (async () => {
      try {
        const doc = await PDFDocument.load(await files[0].file.arrayBuffer(), {ignoreEncryption: true});
        if (!active) return;
        setPdfMetaTitle(doc.getTitle() || '');
        setPdfMetaAuthor(doc.getAuthor() || '');
        setPdfMetaSubject(doc.getSubject() || '');
        setPdfMetaKeywords(doc.getKeywords() || '');
      } catch {
        // Ignore encrypted/unreadable PDF metadata
      }
    })();
    return () => {
      active = false;
    };
  }, [toolId, files]);

  // [Roadmap 2 #19] Offline OCR (OCR_TEXT) — 8 languages respecting prefs?.defaultOcrLang, multi-image & PDF searchable output
  const [ocrLang, setOcrLang] = useState<ExtendedOcrLang>(
    (prefs?.defaultOcrLang as ExtendedOcrLang) || 'tur+eng'
  );
  const [ocrPreprocess, setOcrPreprocess] = useState(false);
  const [ocrPdfOutputMode, setOcrPdfOutputMode] = useState<'txt' | 'searchable_pdf'>('searchable_pdf');
  const [ocrRunning, setOcrRunning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrStatusLabel, setOcrStatusLabel] = useState('');
  const [ocrText, setOcrText] = useState('');
  const [ocrError, setOcrError] = useState('');
  const [ocrCopied, setOcrCopied] = useState(false);
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  useEffect(() => {
    if (toolId !== 'OCR_TEXT') return;
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [toolId]);

  // Offline AES-256-GCM File Encryption / Decryption
  const [cryptoPassword, setCryptoPassword] = useState('');
  const [cryptoConfirm, setCryptoConfirm] = useState('');
  const [cryptoShowPass, setCryptoShowPass] = useState(false);

  // Live Canvas preview for image tools
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const decodedSingleRef = useRef<DecodedImage | null>(null);
  const decodedListRef = useRef<DecodedImage[]>([]);
  const [previewTick, setPreviewTick] = useState(0);

  const normalizedDraftBox: RedactBox | null = useMemo(() => {
    if (!draftBox) return null;
    const x = Math.min(draftBox.x0, draftBox.x1);
    const y = Math.min(draftBox.y0, draftBox.y1);
    const w = Math.abs(draftBox.x1 - draftBox.x0);
    const h = Math.abs(draftBox.y1 - draftBox.y0);
    if (w < 0.015 || h < 0.015) return null;
    return {x, y, w, h};
  }, [draftBox]);

  useEffect(() => {
    let active = true;
    const singlePreviewTools: ToolId[] = [
      'EDIT',
      'FILTERS',
      'WATERMARK',
      'FRAME',
      'SCAN_DOC',
      'SOCIAL_FIT',
      'REDACT',
      'IMAGE_GRID_SPLIT',
      'PASSPORT_GRID',
    ];
    if (singlePreviewTools.includes(toolId) && files[0]) {
      decodeImage(files[0].file, 900)
        .then((d) => {
          if (!active) {
            d.bitmap.close();
            return;
          }
          decodedSingleRef.current?.bitmap.close();
          decodedSingleRef.current = d;
          setPreviewTick((n) => n + 1);
        })
        .catch(() => {});
    } else if (toolId === 'COLLAGE' && files.length > 0) {
      Promise.all(files.slice(0, 12).map((f) => decodeImage(f.file, 500)))
        .then((list) => {
          if (!active) {
            list.forEach((d) => d.bitmap.close());
            return;
          }
          decodedListRef.current.forEach((d) => d.bitmap.close());
          decodedListRef.current = list;
          setPreviewTick((n) => n + 1);
        })
        .catch(() => {});
    }
    return () => {
      active = false;
      decodedSingleRef.current?.bitmap.close();
      decodedSingleRef.current = null;
      decodedListRef.current.forEach((d) => d.bitmap.close());
      decodedListRef.current = [];
    };
  }, [toolId, files]);

  useEffect(() => {
    const target = previewCanvasRef.current;
    if (!target) return;
    let source: HTMLCanvasElement | null = null;

    if (toolId === 'EDIT' && decodedSingleRef.current) {
      source = renderEditedToCanvas(decodedSingleRef.current.bitmap, {
        rotate: Number(rotate) || 0,
        flipH,
        flipV,
        scalePercent: Number(scale) || 100,
      });
    } else if (toolId === 'FILTERS' && decodedSingleRef.current) {
      source = renderFilteredToCanvas(decodedSingleRef.current.bitmap, {
        preset: filterPreset,
        brightness,
        contrast,
        saturation,
        blur: blurPx,
      });
    } else if (toolId === 'WATERMARK' && decodedSingleRef.current) {
      source = renderWatermarkToCanvas(decodedSingleRef.current.bitmap, {
        text: wmText,
        position: wmPos,
        cx: wmPos === 'custom' ? wmCx : undefined,
        cy: wmPos === 'custom' ? wmCy : undefined,
        opacity: wmOpacity,
        scale: Number(wmScale) || 1,
        color: wmColor,
      });
    } else if (toolId === 'FRAME' && decodedSingleRef.current) {
      if (frameStyle !== 'classic') {
        source = renderMockupToCanvas(decodedSingleRef.current.bitmap, {
          style: frameStyle,
          bgPreset: frameBgPreset,
          exifSummary: frameExifSummary,
        });
      } else {
        const ratio = decodedSingleRef.current.width / 700;
        const scaledPad = ratio > 1 ? Math.round(padding * ratio) : padding;
        const scaledRad = ratio > 1 ? Math.round(radius * ratio) : radius;
        source = renderFrameToCanvas(decodedSingleRef.current.bitmap, {
          backgroundColor: bgColor,
          padding: scaledPad,
          radius: scaledRad,
          shadow,
        });
      }
    } else if (toolId === 'COLLAGE' && decodedListRef.current.length > 0) {
      const bitmaps = decodedListRef.current.map((d) => d.bitmap);
      const cellTransforms = bitmaps.map((_, idx) => collageTransforms[idx] ?? {zoom: 1, panX: 0, panY: 0});
      const accentColor =
        getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#f0788a';
      source = renderCollageToCanvas(bitmaps, {
        columns: Number(columns) || 2,
        gap,
        backgroundColor: bgColor,
        targetWidth: 720,
        cellTransforms,
        selectedCellIndex: selectedCollageCell,
        accentColor,
      });
    } else if (toolId === 'SCAN_DOC' && decodedSingleRef.current) {
      const bmp = decodedSingleRef.current.bitmap;
      const nextAspect = bmp.width / Math.max(1, bmp.height);
      if (Math.abs(scanAspect - nextAspect) > 0.01) {
        setScanAspect(nextAspect);
      }
      if (scanEditCorners) {
        const rawCanvas = document.createElement('canvas');
        rawCanvas.width = bmp.width;
        rawCanvas.height = bmp.height;
        rawCanvas.getContext('2d')?.drawImage(bmp, 0, 0);
        source = rawCanvas;
      } else {
        source = renderScanDocToCanvas(bmp, {
          mode: scanMode,
          strength: scanStrength,
          corners: scanCorners,
        });
      }
    } else if (toolId === 'SOCIAL_FIT' && decodedSingleRef.current) {
      source = renderSocialFitToCanvas(decodedSingleRef.current.bitmap, {
        aspect: socialAspect,
        fillMode: socialFill,
        color: bgColor,
        targetLongEdge: 720,
      });
    } else if (toolId === 'REDACT' && decodedSingleRef.current) {
      const activeBoxes = normalizedDraftBox ? [...redactBoxes, normalizedDraftBox] : redactBoxes;
      source = renderRedactToCanvas(decodedSingleRef.current.bitmap, {
        boxes: activeBoxes,
        style: redactStyle,
        strength: redactStrength,
      });
      const rCtx = source.getContext('2d');
      if (rCtx) {
        const accentColor =
          getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#f0788a';
        rCtx.save();
        rCtx.strokeStyle = accentColor;
        rCtx.lineWidth = Math.max(2, Math.round(source.width * 0.004));
        rCtx.setLineDash([8, 6]);
        for (const b of activeBoxes) {
          rCtx.strokeRect(b.x * source.width, b.y * source.height, b.w * source.width, b.h * source.height);
        }
        rCtx.restore();
      }
    } else if (toolId === 'IMAGE_GRID_SPLIT' && decodedSingleRef.current) {
      const bmp = decodedSingleRef.current.bitmap;
      const c = document.createElement('canvas');
      c.width = bmp.width;
      c.height = bmp.height;
      const gCtx = c.getContext('2d');
      if (gCtx) {
        gCtx.drawImage(bmp, 0, 0);
        const [colsN, rowsN] = gridPreset.split('x').map((n) => Number(n) || 1);
        gCtx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
        gCtx.lineWidth = Math.max(2, Math.round(Math.min(c.width, c.height) * 0.006));
        gCtx.setLineDash([10, 8]);
        for (let i = 1; i < colsN; i++) {
          const x = Math.round((c.width * i) / colsN);
          gCtx.beginPath();
          gCtx.moveTo(x, 0);
          gCtx.lineTo(x, c.height);
          gCtx.stroke();
        }
        for (let j = 1; j < rowsN; j++) {
          const y = Math.round((c.height * j) / rowsN);
          gCtx.beginPath();
          gCtx.moveTo(0, y);
          gCtx.lineTo(c.width, y);
          gCtx.stroke();
        }
      }
      source = c;
    } else if (toolId === 'PASSPORT_GRID' && decodedSingleRef.current) {
      source = renderPassportGridToCanvas(decodedSingleRef.current.bitmap, {
        paper: passportPaper,
        count: Number(passportCount) as 4 | 8 | 9,
        targetScale: 0.36,
      });
    }

    if (!source) return;
    target.width = source.width;
    target.height = source.height;
    const ctx = target.getContext('2d');
    ctx?.drawImage(source, 0, 0);
  }, [
    toolId,
    previewTick,
    rotate,
    flipH,
    flipV,
    scale,
    filterPreset,
    brightness,
    contrast,
    saturation,
    blurPx,
    wmText,
    wmPos,
    wmCx,
    wmCy,
    wmOpacity,
    wmScale,
    wmColor,
    bgColor,
    padding,
    radius,
    shadow,
    frameStyle,
    frameBgPreset,
    frameExifSummary,
    columns,
    gap,
    collageTransforms,
    selectedCollageCell,
    scanMode,
    scanStrength,
    scanCorners,
    scanEditCorners,
    scanAspect,
    socialAspect,
    socialFill,
    redactBoxes,
    normalizedDraftBox,
    redactStyle,
    redactStrength,
    gridPreset,
    passportPaper,
    passportCount,
  ]);

  useEffect(() => {
    if (toolId !== 'FILE_HASH_INFO' || files.length === 0) {
      setHashLiveLoading(false);
      return;
    }
    let alive = true;
    setHashLiveLoading(true);
    Promise.all(
      files.map(async (f) => {
        try {
          const info = await inspectPickedFile(f);
          return [f.id, info] as const;
        } catch {
          return null;
        }
      })
    )
      .then((entries) => {
        if (!alive) return;
        const next: Record<string, InspectedFileInfo> = {};
        for (const entry of entries) {
          if (entry) next[entry[0]] = entry[1];
        }
        setHashLiveMap(next);
      })
      .finally(() => {
        if (alive) setHashLiveLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [toolId, files]);

  useEffect(() => {
    if (toolId !== 'METADATA' || !files[0] || files[0].kind === 'pdf') {
      setExifInfo(null);
      setExifLoading(false);
      return;
    }
    let alive = true;
    setExifLoading(true);
    void readImageExif(files[0].file)
      .then((res) => {
        if (alive) setExifInfo(res);
      })
      .catch(() => {
        if (alive) setExifInfo(null);
      })
      .finally(() => {
        if (alive) setExifLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [toolId, files]);

  const firstIsPdf = files[0]?.kind === 'pdf';

  if (toolId === 'COMPRESS') {
    return (
      <ConfigShell
        title={t('ToolCompress', lang)}
        subtitle={firstIsPdf ? 'PDF' : `${files.length} ${t('FilesCount', lang)}`}
        lang={lang}
        onBack={onBack}
        pdfFile={firstIsPdf ? files[0] : null}
        onExport={() =>
          onExport({
            kind: 'compress',
            quality,
            maxDim: Number(maxDim) > 0 ? Number(maxDim) : undefined,
            targetPercent: Number(reduction) > 0 ? Number(reduction) : undefined,
          })
        }
      >
        {firstIsPdf ? (
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2.5 text-xs text-[var(--muted)]">
            {lang === 'tr'
              ? `Üstveri temizliği ve nesne akışı optimizasyonu uygular · Mevcut: ${formatBytes(files.reduce((a, f) => a + (f.size || 0), 0))}`
              : `Applies metadata cleanup & object-stream optimization · Current: ${formatBytes(files.reduce((a, f) => a + (f.size || 0), 0))}`}
          </div>
        ) : (
          <>
            {files[0] && (
              <ImageLiveEstimatePreview
                file={files[0]}
                mode="compress"
                format={files[0].ext}
                quality={quality}
                maxDim={Number(maxDim) || 0}
                targetPercent={Number(reduction) || 0}
                lang={lang}
              />
            )}
            <SliderField label={t('Quality', lang)} value={quality} min={40} max={100} onChange={setQuality} />
            <MaxDimControl value={maxDim} onChange={setMaxDim} lang={lang} />
            <div>
              <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('TargetReduction', lang)}</p>
              <OptionPills
                selected={reduction}
                onSelect={setReduction}
                options={[
                  {value: '0', label: t('None', lang)},
                  {value: '25', label: '%25'},
                  {value: '50', label: '%50'},
                  {value: '75', label: '%75'},
                ]}
              />
            </div>
          </>
        )}
      </ConfigShell>
    );
  }

  if (toolId === 'METADATA') {
    const gpsCoords = exifInfo?.gps
      ? `${exifInfo.gps.latitude.toFixed(6)}, ${exifInfo.gps.longitude.toFixed(6)}`
      : null;
    const cameraTitle = exifInfo?.camera ?? '';
    const shotSpecs = [
      exifInfo?.focalLength,
      exifInfo?.aperture,
      exifInfo?.exposure,
      exifInfo?.iso
        ? /^ISO\b/i.test(exifInfo.iso)
          ? exifInfo.iso
          : `ISO ${exifInfo.iso}`
        : undefined,
    ]
      .filter(Boolean)
      .join(' · ');

    // [Roadmap 4] Real PDF & Image Metadata Writer (Title/Author/Subject/Keywords or Description/Copyright)
    const handleMetadataExport = () => {
      if (metaMode === 'strip' && (!prefs?.defaultFilenameTemplate || prefs.defaultFilenameTemplate === '{name}_{tool}')) {
        onExport({kind: 'strip', format: firstIsPdf ? 'pdf' : format, quality});
        return;
      }
      if (!onCommitCustomOutputs) {
        onExport({kind: 'strip', format: firstIsPdf ? 'pdf' : format, quality});
        return;
      }
      void (async () => {
        const title =
          metaMode === 'edit'
            ? lang === 'tr'
              ? 'Üstveri Güncellendi'
              : 'Metadata Updated'
            : t('ToolMetadata', lang);
        onSetCustomBusy?.({
          label: lang === 'tr' ? 'Üstveri işleniyor...' : 'Processing metadata...',
          pct: 12,
        });
        try {
          const outputs: Array<{name: string; blob: Blob; mime?: string}> = [];
          for (let i = 0; i < files.length; i++) {
            const f = files[i];
            onSetCustomBusy?.({
              label: `${i + 1}/${files.length} · ${f.name}`,
              pct: Math.round(((i + 0.5) / files.length) * 85) + 10,
            });
            if (f.kind === 'pdf') {
              const doc = await PDFDocument.load(await f.file.arrayBuffer(), {ignoreEncryption: true});
              if (metaMode === 'edit') {
                if (pdfMetaTitle.trim()) doc.setTitle(pdfMetaTitle.trim());
                if (pdfMetaAuthor.trim()) doc.setAuthor(pdfMetaAuthor.trim());
                if (pdfMetaSubject.trim()) doc.setSubject(pdfMetaSubject.trim());
                if (pdfMetaKeywords.trim()) {
                  doc.setKeywords(
                    pdfMetaKeywords
                      .split(/[,;]+/)
                      .map((k) => k.trim())
                      .filter(Boolean)
                  );
                }
                doc.setProducer('MorphMobile');
                doc.setModificationDate(new Date());
              } else {
                doc.setTitle('');
                doc.setAuthor('');
                doc.setSubject('');
                doc.setKeywords([]);
                doc.setCreator('');
                doc.setProducer('');
              }
              const saved = await doc.save({useObjectStreams: true});
              const copy = new Uint8Array(saved.byteLength);
              copy.set(saved);
              outputs.push({
                name: applyFilenameTemplate(
                  f.baseName,
                  metaMode === 'edit' ? 'meta' : 'clean',
                  'pdf',
                  prefs?.defaultFilenameTemplate
                ),
                blob: new Blob([copy], {type: 'application/pdf'}),
                mime: 'application/pdf',
              });
            } else {
              const targetFmt = metaMode === 'edit' && format === 'webp' ? 'png' : format;
              let blob = await convertImageBlob(f.file, targetFmt, quality);
              if (metaMode === 'edit' && (imgMetaDesc.trim() || imgMetaCopyright.trim())) {
                if (targetFmt === 'png') {
                  blob = await injectPngTextMetadata(blob, [
                    {key: 'Description', value: imgMetaDesc},
                    {key: 'Copyright', value: imgMetaCopyright},
                  ]);
                } else {
                  const commentParts: string[] = [];
                  if (imgMetaDesc.trim()) commentParts.push(`Description: ${imgMetaDesc.trim()}`);
                  if (imgMetaCopyright.trim()) commentParts.push(`Copyright: ${imgMetaCopyright.trim()}`);
                  blob = await injectJpegCommentMetadata(blob, commentParts.join(' | '));
                }
              }
              outputs.push({
                name: applyFilenameTemplate(
                  f.baseName,
                  metaMode === 'edit' ? 'meta' : 'clean',
                  targetFmt,
                  prefs?.defaultFilenameTemplate
                ),
                blob,
                mime: mimeForExt(targetFmt),
              });
            }
          }
          const notice =
            metaMode === 'edit' && !firstIsPdf && format === 'webp'
              ? lang === 'tr'
                ? 'WEBP yerine gömülü üstveri destekleyen PNG olarak kaydedildi (eski EXIF/GPS temizlendi).'
                : 'Saved as PNG to embed Description/Copyright chunks cleanly (old EXIF/GPS stripped).'
              : metaMode === 'edit'
                ? lang === 'tr'
                  ? 'Yeni üstveriler yazıldı ve eski hassas konum/kamera etiketleri temizlendi.'
                  : 'Updated metadata written; sensitive camera/GPS tags stripped.'
                : undefined;
          await onCommitCustomOutputs(title, outputs, notice);
        } finally {
          onSetCustomBusy?.(null);
        }
      })();
    };

    return (
      <ConfigShell
        title={t('ToolMetadata', lang)}
        subtitle={firstIsPdf ? 'PDF' : `${files.length} ${t('FilesCount', lang)}`}
        lang={lang}
        exportLabel={
          metaMode === 'edit'
            ? lang === 'tr'
              ? 'Üstveriyi Yaz & Kaydet'
              : 'Write Metadata & Save'
            : lang === 'tr'
              ? 'EXIF/Üstveriyi Temizle'
              : 'Strip Metadata'
        }
        showToolLabels={showToolLabels}
        onToggleToolLabels={onToggleToolLabels}
        onBack={onBack}
        pdfFile={firstIsPdf ? files[0] : null}
        onExport={handleMetadataExport}
      >
        {showToolLabels && (
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-4 text-xs text-[var(--muted)]">
            {t('ToolMetadataDesc', lang)}
          </div>
        )}

        {/* [Roadmap 4] Mode toggle: Strip EXIF vs Edit & Write Metadata */}
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">
            {lang === 'tr' ? 'İşlem Modu' : 'Operation Mode'}
          </p>
          <OptionPills
            selected={metaMode}
            onSelect={(v) => setMetaMode(v as 'strip' | 'edit')}
            options={[
              {
                value: 'strip',
                label: lang === 'tr' ? 'Tümünü Temizle (Gizlilik)' : 'Strip All (Privacy)',
              },
              {
                value: 'edit',
                label: firstIsPdf
                  ? lang === 'tr'
                    ? 'PDF Üstverisi Düzenle'
                    : 'Edit PDF Metadata'
                  : lang === 'tr'
                    ? 'Açıklama / Telif Yaz'
                    : 'Write Description / Copyright',
              },
            ]}
          />
        </div>

        {firstIsPdf && metaMode === 'edit' && (
          <div className="space-y-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4">
            <p className="text-xs font-bold text-[var(--ink)]">
              {lang === 'tr' ? 'PDF Belge Üstverisi' : 'PDF Document Metadata'}
            </p>
            <div>
              <label htmlFor="morph-pdf-meta-title" className="mb-1 block text-[11px] font-semibold text-[var(--muted)]">
                {lang === 'tr' ? 'Başlık (Title)' : 'Title'}
              </label>
              <input
                id="morph-pdf-meta-title"
                type="text"
                value={pdfMetaTitle}
                onChange={(e) => setPdfMetaTitle(e.target.value)}
                placeholder={files[0]?.baseName || ''}
                className="min-h-[42px] w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
              />
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label htmlFor="morph-pdf-meta-author" className="mb-1 block text-[11px] font-semibold text-[var(--muted)]">
                  {lang === 'tr' ? 'Yazar (Author)' : 'Author'}
                </label>
                <input
                  id="morph-pdf-meta-author"
                  type="text"
                  value={pdfMetaAuthor}
                  onChange={(e) => setPdfMetaAuthor(e.target.value)}
                  placeholder={lang === 'tr' ? 'Ad Soyad / Kurum' : 'Name / Organization'}
                  className="min-h-[42px] w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div>
                <label htmlFor="morph-pdf-meta-subject" className="mb-1 block text-[11px] font-semibold text-[var(--muted)]">
                  {lang === 'tr' ? 'Konu (Subject)' : 'Subject'}
                </label>
                <input
                  id="morph-pdf-meta-subject"
                  type="text"
                  value={pdfMetaSubject}
                  onChange={(e) => setPdfMetaSubject(e.target.value)}
                  placeholder={lang === 'tr' ? 'Belge özeti' : 'Document subject'}
                  className="min-h-[42px] w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>
            <div>
              <label htmlFor="morph-pdf-meta-kw" className="mb-1 block text-[11px] font-semibold text-[var(--muted)]">
                {lang === 'tr' ? 'Anahtar Kelimeler (virgülle ayırın)' : 'Keywords (comma-separated)'}
              </label>
              <input
                id="morph-pdf-meta-kw"
                type="text"
                value={pdfMetaKeywords}
                onChange={(e) => setPdfMetaKeywords(e.target.value)}
                placeholder={lang === 'tr' ? 'fatura, 2026, arşiv' : 'invoice, 2026, archive'}
                className="min-h-[42px] w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>
        )}

        {!firstIsPdf && (
          <>
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Camera className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                  <p className="break-normal text-xs font-bold text-[var(--ink)]">
                    {lang === 'tr' ? 'Mevcut EXIF & GPS Meta Verileri' : 'Detected EXIF & GPS Metadata'}
                  </p>
                </div>
                {exifInfo?.hasExif && (
                  <span className="font-mono-num shrink-0 text-[11px] font-semibold text-[var(--accent-text)]">
                    {exifInfo.tagCount} {lang === 'tr' ? 'etiket' : 'tags'}
                  </span>
                )}
              </div>

              {exifLoading ? (
                <div className="flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2.5 text-xs text-[var(--muted)]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent-text)]" />
                  <span>{lang === 'tr' ? 'EXIF başlıkları okunuyor…' : 'Reading EXIF headers…'}</span>
                </div>
              ) : exifInfo?.hasExif ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {cameraTitle && (
                      <div className="rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2">
                        <p className="text-[10.5px] font-medium text-[var(--muted)]">
                          {lang === 'tr' ? 'Kamera / Cihaz' : 'Camera / Device'}
                        </p>
                        <p className="mt-0.5 break-normal text-xs font-semibold text-[var(--ink)]">{cameraTitle}</p>
                      </div>
                    )}
                    {exifInfo.dateTaken && (
                      <div className="rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2">
                        <p className="text-[10.5px] font-medium text-[var(--muted)]">
                          {lang === 'tr' ? 'Çekim Tarihi' : 'Date Taken'}
                        </p>
                        <p className="font-mono-num mt-0.5 text-xs font-semibold text-[var(--ink)]">{exifInfo.dateTaken}</p>
                      </div>
                    )}
                    {exifInfo.lens && (
                      <div className="rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2">
                        <p className="text-[10.5px] font-medium text-[var(--muted)]">
                          {lang === 'tr' ? 'Lens' : 'Lens'}
                        </p>
                        <p className="mt-0.5 break-normal text-xs font-semibold text-[var(--ink)]">{exifInfo.lens}</p>
                      </div>
                    )}
                    {shotSpecs && (
                      <div className="rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2">
                        <p className="text-[10.5px] font-medium text-[var(--muted)]">
                          {lang === 'tr' ? 'Çekim Ayarları' : 'Exposure'}
                        </p>
                        <p className="font-mono-num mt-0.5 text-xs font-semibold text-[var(--ink)]">{shotSpecs}</p>
                      </div>
                    )}
                    {exifInfo.software && (
                      <div className="rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2">
                        <p className="text-[10.5px] font-medium text-[var(--muted)]">
                          {lang === 'tr' ? 'Yazılım' : 'Software'}
                        </p>
                        <p className="mt-0.5 break-normal text-xs font-semibold text-[var(--ink)]">{exifInfo.software}</p>
                      </div>
                    )}
                    {exifInfo.orientation && (
                      <div className="rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2">
                        <p className="text-[10.5px] font-medium text-[var(--muted)]">
                          {lang === 'tr' ? 'Yönelim' : 'Orientation'}
                        </p>
                        <p className="mt-0.5 break-normal text-xs font-semibold text-[var(--ink)]">{exifInfo.orientation}</p>
                      </div>
                    )}
                  </div>

                  {gpsCoords && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/45 bg-amber-500/10 px-3 py-2.5">
                      <div className="flex min-w-0 items-center gap-2">
                        <MapPin className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
                        <div className="min-w-0">
                          <p className="text-[10.5px] font-bold text-amber-700 dark:text-amber-300">
                            {lang === 'tr' ? 'GPS Konum Verisi Bulundu' : 'GPS Location Detected'}
                          </p>
                          <p className="font-mono-num truncate text-xs font-semibold text-[var(--ink)]">
                            {gpsCoords}
                            {exifInfo?.gps?.altitudeM !== undefined ? ` · ${exifInfo.gps.altitudeM}m` : ''}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(gpsCoords).catch(() => {});
                          setExifCopied(true);
                          window.setTimeout(() => setExifCopied(false), 1800);
                        }}
                        aria-label={lang === 'tr' ? 'GPS Koordinatını Kopyala' : 'Copy GPS Coordinates'}
                        title={lang === 'tr' ? 'GPS Koordinatını Kopyala' : 'Copy GPS Coordinates'}
                        className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
                      >
                        {exifCopied ? (
                          <Check className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                        ) : (
                          <Copy className="h-4 w-4 text-[var(--accent-text)]" />
                        )}
                      </button>
                    </div>
                  )}

                  <p className="break-normal text-[11px] leading-relaxed text-[var(--muted)]">
                    {lang === 'tr'
                      ? 'Dışa aktar dediğinde bu EXIF, kamera ve GPS bilgileri yeni dosyadan tamamen silinir.'
                      : 'Exporting will strip all EXIF, camera, and GPS tags cleanly from the output file.'}
                  </p>
                </div>
              ) : (
                <p className="rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2.5 break-normal text-xs text-[var(--muted)]">
                  {lang === 'tr'
                    ? 'Bu görselde EXIF veya GPS meta verisi bulunamadı. Yine de temiz yeniden kodlama yapabilirsin.'
                    : 'No EXIF or GPS tags found in this image. You can still re-encode a clean copy.'}
                </p>
              )}
            </div>

            {metaMode === 'edit' && (
              <div className="space-y-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4">
                <p className="text-xs font-bold text-[var(--ink)]">
                  {lang === 'tr'
                    ? 'Görsel Açıklama & Telif Hakkı Yaz'
                    : 'Write Image Description & Copyright'}
                </p>
                <div>
                  <label htmlFor="morph-img-desc" className="mb-1 block text-[11px] font-semibold text-[var(--muted)]">
                    {lang === 'tr' ? 'Açıklama (Description)' : 'Description'}
                  </label>
                  <input
                    id="morph-img-desc"
                    type="text"
                    value={imgMetaDesc}
                    onChange={(e) => setImgMetaDesc(e.target.value)}
                    placeholder={lang === 'tr' ? 'Fotoğraf açıklaması...' : 'Photo description...'}
                    className="min-h-[42px] w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                  />
                </div>
                <div>
                  <label htmlFor="morph-img-copy" className="mb-1 block text-[11px] font-semibold text-[var(--muted)]">
                    {lang === 'tr' ? 'Telif Hakkı (Copyright)' : 'Copyright'}
                  </label>
                  <input
                    id="morph-img-copy"
                    type="text"
                    value={imgMetaCopyright}
                    onChange={(e) => setImgMetaCopyright(e.target.value)}
                    placeholder={`© ${new Date().getFullYear()}`}
                    className="min-h-[42px] w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                  />
                </div>
                <p className="break-normal text-[11px] text-[var(--muted)]">
                  {lang === 'tr'
                    ? 'PNG tEXt bloklarına veya JPEG yorum başlığına yazılır; eski GPS/kamera verileri silinir.'
                    : 'Embedded into PNG tEXt chunks or JPEG comment header; old GPS/camera tags are removed.'}
                </p>
              </div>
            )}

            <div>
              <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('Format', lang)}</p>
              <OptionPills
                selected={format}
                onSelect={setFormat}
                options={[
                  {value: 'jpg', label: 'JPG'},
                  {value: 'png', label: 'PNG'},
                  {value: 'webp', label: 'WEBP'},
                ]}
              />
            </div>
            {format !== 'png' && (
              <SliderField label={t('Quality', lang)} value={quality} min={60} max={100} onChange={setQuality} />
            )}
          </>
        )}
      </ConfigShell>
    );
  }

  if (toolId === 'EDIT') {
    const rotDeg = (((Number(rotate) || 0) % 360) + 360) % 360;
    const swapped = rotDeg === 90 || rotDeg === 270;
    const scalePct = Number(scale) || 100;
    const editOutW = editSrcDims
      ? Math.max(1, Math.round((swapped ? editSrcDims.h : editSrcDims.w) * (scalePct / 100)))
      : null;
    const editOutH = editSrcDims
      ? Math.max(1, Math.round((swapped ? editSrcDims.w : editSrcDims.h) * (scalePct / 100)))
      : null;
    return (
      <ConfigShell
        title={t('ToolEdit', lang)}
        subtitle={files[0]?.name ?? ''}
        lang={lang}
        showToolLabels={showToolLabels}
        onToggleToolLabels={onToggleToolLabels}
        onBack={onBack}
        onExport={() =>
          onExport({
            kind: 'edit',
            rotate: Number(rotate) || 0,
            flipH,
            flipV,
            scalePercent: Number(scale) || 100,
            quality,
          })
        }
      >
        <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
          {showToolLabels && (
            <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('LivePreview', lang)}</p>
          )}
          <canvas ref={previewCanvasRef} className="mx-auto max-h-60 max-w-full rounded-lg object-contain" />
        </div>
        {editSrcDims && editOutW && editOutH && (
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2.5 text-xs text-[var(--muted)]">
            {lang === 'tr' ? 'Çıktı boyutu: ' : 'Output size: '}
            <span className="font-mono-num font-bold text-[var(--ink)]">
              {editOutW}×{editOutH} px
            </span>
            <span className="font-mono-num">
              {' '}
              ({lang === 'tr' ? 'orijinal' : 'original'} {editSrcDims.w}×{editSrcDims.h} px · {scalePct}%)
            </span>
          </div>
        )}
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('Rotation', lang)}</p>
          <OptionPills
            selected={rotate}
            onSelect={setRotate}
            options={[
              {value: '0', label: '0°'},
              {value: '90', label: '90°'},
              {value: '180', label: '180°'},
              {value: '270', label: '270°'},
            ]}
          />
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setFlipH((v) => !v)}
            aria-label={t('FlipHorizontal', lang)}
            title={t('FlipHorizontal', lang)}
            className={`flex min-h-[44px] items-center justify-center gap-2 rounded-2xl border px-3 text-xs font-semibold ${
              flipH
                ? 'border-[var(--accent)] bg-[var(--accent)]/20 text-[var(--ink)]'
                : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
            }`}
          >
            <FlipHorizontal className="h-4.5 w-4.5" />
            {showToolLabels && <span>{t('FlipHorizontal', lang)}</span>}
          </button>
          <button
            type="button"
            onClick={() => setFlipV((v) => !v)}
            aria-label={t('FlipVertical', lang)}
            title={t('FlipVertical', lang)}
            className={`flex min-h-[44px] items-center justify-center gap-2 rounded-2xl border px-3 text-xs font-semibold ${
              flipV
                ? 'border-[var(--accent)] bg-[var(--accent)]/20 text-[var(--ink)]'
                : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
            }`}
          >
            <FlipVertical className="h-4.5 w-4.5" />
            {showToolLabels && <span>{t('FlipVertical', lang)}</span>}
          </button>
        </div>
        <div className="space-y-2.5">
          <p className="text-xs font-semibold text-[var(--muted)]">{t('Scale', lang)}</p>
          <OptionPills
            selected={scale}
            onSelect={setScale}
            options={[
              {value: '100', label: '100%'},
              {value: '75', label: '75%'},
              {value: '50', label: '50%'},
              {value: '25', label: '25%'},
            ]}
          />
          <SliderField
            label={lang === 'tr' ? 'Özel Ölçek' : 'Custom Scale'}
            value={Number(scale) || 100}
            min={10}
            max={100}
            suffix="%"
            onChange={(v) => setScale(String(v))}
          />
        </div>
        <SliderField label={t('Quality', lang)} value={quality} min={50} max={100} onChange={setQuality} />
      </ConfigShell>
    );
  }

  if (toolId === 'SCAN_DOC') {
    const isTr = lang === 'tr';
    const cornerLabels = ['TL', 'TR', 'BR', 'BL'];
    return (
      <ConfigShell
        title={t('ToolScanDoc', lang)}
        subtitle={`${files.length} ${t('FilesCount', lang)}`}
        lang={lang}
        onBack={onBack}
        onExport={() =>
          onExport({
            kind: 'scanDoc',
            mode: scanMode,
            strength: scanStrength,
            format: scanFormat,
            quality: 92,
            corners: scanCorners,
          })
        }
      >
        <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="grid min-w-0 flex-1 grid-cols-2 gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-1">
              <button
                type="button"
                onClick={() => setScanEditCorners(false)}
                className={`min-h-[40px] min-w-0 truncate rounded-lg px-2 text-xs font-bold transition-colors ${
                  !scanEditCorners
                    ? 'bg-[var(--accent-btn-start,var(--accent))] text-[var(--accent-ink)]'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {isTr ? 'Tarama Önizleme' : 'Scan Preview'}
              </button>
              <button
                type="button"
                onClick={() => setScanEditCorners(true)}
                className={`min-h-[40px] min-w-0 truncate rounded-lg px-2 text-xs font-bold transition-colors ${
                  scanEditCorners
                    ? 'bg-[var(--accent-btn-start,var(--accent))] text-[var(--accent-ink)]'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {isTr ? '4 Köşe Düzelt' : '4-Corner Warp'}
              </button>
            </div>
            <button
              type="button"
              onClick={() =>
                setScanCorners(DEFAULT_SCAN_CORNERS.map((p) => ({...p})) as PerspectiveCorners)
              }
              title={isTr ? 'Köşeleri Sıfırla' : 'Reset Corners'}
              aria-label={isTr ? 'Köşeleri Sıfırla' : 'Reset Corners'}
              className="flex min-h-[40px] shrink-0 items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 text-xs font-bold text-[var(--muted)] hover:text-[var(--ink)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{isTr ? 'Sıfırla' : 'Reset'}</span>
            </button>
          </div>

          <div
            ref={scanStageRef}
            style={{aspectRatio: scanEditCorners ? `${scanAspect}` : undefined}}
            onPointerMove={(e) => {
              const idx = activeCornerDragRef.current;
              const stage = scanStageRef.current;
              if (idx === null || !stage) return;
              const rect = stage.getBoundingClientRect();
              const nx = Math.max(0.01, Math.min(0.99, (e.clientX - rect.left) / Math.max(1, rect.width)));
              const ny = Math.max(0.01, Math.min(0.99, (e.clientY - rect.top) / Math.max(1, rect.height)));
              setScanCorners((prev) => {
                const next = [...prev] as PerspectiveCorners;
                next[idx] = {x: nx, y: ny};
                return next;
              });
            }}
            onPointerUp={() => {
              activeCornerDragRef.current = null;
            }}
            onPointerCancel={() => {
              activeCornerDragRef.current = null;
            }}
            className="relative mx-auto max-h-72 w-full max-w-full overflow-hidden rounded-lg select-none"
          >
            <canvas
              ref={previewCanvasRef}
              className="mx-auto block h-full max-h-72 w-full max-w-full rounded-lg object-contain"
            />
            {scanEditCorners && (
              <>
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                >
                  <polygon
                    points={scanCorners.map((c) => `${c.x * 100},${c.y * 100}`).join(' ')}
                    fill="var(--accent)"
                    fillOpacity="0.14"
                    stroke="var(--accent)"
                    strokeWidth="0.9"
                  />
                </svg>
                {scanCorners.map((pt, idx) => (
                  <div
                    key={cornerLabels[idx]}
                    role="slider"
                    aria-label={cornerLabels[idx]}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      activeCornerDragRef.current = idx;
                      scanStageRef.current?.setPointerCapture(e.pointerId);
                    }}
                    style={{
                      left: `${pt.x * 100}%`,
                      top: `${pt.y * 100}%`,
                      transform: 'translate(-50%, -50%)',
                    }}
                    className="absolute flex h-11 w-11 cursor-grab touch-none items-center justify-center active:cursor-grabbing"
                  >
                    <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-[var(--accent-ink)] bg-[var(--accent-btn-start,var(--accent))] text-[var(--accent-ink)] shadow-lg text-[8px] font-extrabold" />
                  </div>
                ))}
              </>
            )}
          </div>
          {scanEditCorners && (
            <p className="text-center text-[11px] text-[var(--muted)]">
              {isTr
                ? 'Belgenin 4 köşesini parmakla sürükleyin, ardından Tarama Önizleme ile sonucu görün.'
                : 'Drag the 4 document corners with your finger, then switch to Scan Preview.'}
            </p>
          )}
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('ScanModeLabel', lang)}</p>
          <OptionPills
            selected={scanMode}
            onSelect={(v) => setScanMode(v as ScanMode)}
            options={[
              {value: 'bw', label: t('ScanModeBw', lang)},
              {value: 'gray', label: t('ScanModeGray', lang)},
              {value: 'color', label: t('ScanModeColor', lang)},
            ]}
          />
        </div>
        <SliderField
          label={t('ScanStrengthLabel', lang)}
          value={scanStrength}
          min={15}
          max={100}
          onChange={setScanStrength}
        />
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('Format', lang)}</p>
          <OptionPills
            selected={scanFormat}
            onSelect={setScanFormat}
            options={[
              {value: 'pdf', label: 'PDF'},
              {value: 'jpg', label: 'JPG'},
              {value: 'png', label: 'PNG'},
            ]}
          />
        </div>
      </ConfigShell>
    );
  }

  if (toolId === 'SOCIAL_FIT') {
    return (
      <ConfigShell
        title={t('ToolSocialFit', lang)}
        subtitle={`${files.length} ${t('FilesCount', lang)}`}
        lang={lang}
        showToolLabels={showToolLabels}
        onToggleToolLabels={onToggleToolLabels}
        onBack={onBack}
        onExport={() =>
          onExport({
            kind: 'socialFit',
            aspect: socialAspect,
            fillMode: socialFill,
            color: bgColor,
            format,
            quality,
          })
        }
      >
        <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
          {showToolLabels && (
            <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('LivePreview', lang)}</p>
          )}
          <canvas ref={previewCanvasRef} className="mx-auto max-h-64 max-w-full rounded-lg object-contain" />
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('Aspect', lang)}</p>
          <OptionPills
            selected={socialAspect}
            onSelect={(v) => setSocialAspect(v as SocialAspect)}
            options={[
              {value: '1:1', label: lang === 'tr' ? '1:1 Kare' : '1:1 Square'},
              {value: '4:5', label: lang === 'tr' ? '4:5 Portre' : '4:5 Portrait'},
              {value: '9:16', label: lang === 'tr' ? '9:16 Hikaye' : '9:16 Story'},
              {value: '16:9', label: lang === 'tr' ? '16:9 Yatay' : '16:9 Landscape'},
            ]}
          />
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('FillStyleLabel', lang)}</p>
          <OptionPills
            selected={socialFill}
            onSelect={(v) => setSocialFill(v as SocialFillMode)}
            options={[
              {value: 'blur', label: t('FillBlur', lang)},
              {value: 'color', label: t('FillColor', lang)},
            ]}
          />
        </div>
        {socialFill === 'color' && (
          <div>
            <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('BackgroundColor', lang)}</p>
            <div className="flex flex-wrap items-center gap-2.5">
              {FRAME_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  aria-label={swatch}
                  onClick={() => setBgColor(swatch)}
                  className={`h-9 w-9 rounded-full border-2 transition-transform ${
                    bgColor === swatch ? 'scale-110 border-[var(--accent)]' : 'border-[var(--line)]'
                  }`}
                  style={{backgroundColor: swatch}}
                />
              ))}
              <input
                type="color"
                value={bgColor}
                onChange={(e) => setBgColor(e.target.value)}
                className="h-9 w-11 cursor-pointer rounded-xl border border-[var(--line)] bg-transparent p-0.5"
              />
            </div>
          </div>
        )}
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('Format', lang)}</p>
          <OptionPills
            selected={format}
            onSelect={setFormat}
            options={[
              {value: 'jpg', label: 'JPG'},
              {value: 'png', label: 'PNG'},
              {value: 'webp', label: 'WEBP'},
            ]}
          />
        </div>
        {format !== 'png' && (
          <SliderField label={t('Quality', lang)} value={quality} min={50} max={100} onChange={setQuality} />
        )}
      </ConfigShell>
    );
  }

  if (toolId === 'REDACT') {
    const getRelCoords = (e: React.PointerEvent<HTMLCanvasElement>): {x: number; y: number} => {
      const rect = e.currentTarget.getBoundingClientRect();
      const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)));
      const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / Math.max(1, rect.height)));
      return {x, y};
    };

    return (
      <ConfigShell
        title={t('ToolRedact', lang)}
        subtitle={files[0]?.name ?? ''}
        lang={lang}
        showToolLabels={showToolLabels}
        onToggleToolLabels={onToggleToolLabels}
        onBack={onBack}
        onExport={() =>
          onExport({
            kind: 'redact',
            boxes: redactBoxes,
            style: redactStyle,
            strength: redactStrength,
            format,
            quality,
          })
        }
      >
        <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            {showToolLabels ? (
              <p className="text-xs font-semibold text-[var(--muted)]">{t('LivePreview', lang)}</p>
            ) : (
              <span className="font-mono-num text-[11px] font-bold text-[var(--muted)]">
                {redactBoxes.length}
              </span>
            )}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={redactBoxes.length === 0}
                onClick={() => setRedactBoxes((prev) => prev.slice(0, -1))}
                aria-label={t('UndoLastBox', lang)}
                title={t('UndoLastBox', lang)}
                className={`inline-flex h-9 items-center justify-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[11px] font-semibold text-[var(--ink)] disabled:opacity-40 ${
                  showToolLabels ? 'px-2.5' : 'w-9 px-0'
                }`}
              >
                <Undo2 className="h-3.5 w-3.5 text-[var(--accent)]" />
                {showToolLabels && <span>{t('UndoLastBox', lang)}</span>}
              </button>
              <button
                type="button"
                disabled={redactBoxes.length === 0}
                onClick={() => {
                  setRedactBoxes([]);
                  setHasCustomDrawn(true);
                }}
                aria-label={t('ClearBoxes', lang)}
                title={t('ClearBoxes', lang)}
                className={`inline-flex h-9 items-center justify-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[11px] font-semibold text-[var(--ink)] disabled:opacity-40 ${
                  showToolLabels ? 'px-2.5' : 'w-9 px-0'
                }`}
              >
                <Trash2 className="h-3.5 w-3.5 text-[var(--accent)]" />
                {showToolLabels && <span>{t('ClearBoxes', lang)}</span>}
              </button>
            </div>
          </div>
          <canvas
            ref={previewCanvasRef}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              const pt = getRelCoords(e);
              if (!hasCustomDrawn) {
                setRedactBoxes([]);
                setHasCustomDrawn(true);
              }
              setDraftBox({x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y});
            }}
            onPointerMove={(e) => {
              if (!draftBox) return;
              const pt = getRelCoords(e);
              setDraftBox((prev) => (prev ? {...prev, x1: pt.x, y1: pt.y} : null));
            }}
            onPointerUp={() => {
              if (normalizedDraftBox) {
                setRedactBoxes((prev) => [...prev, normalizedDraftBox]);
              }
              setDraftBox(null);
            }}
            onPointerCancel={() => setDraftBox(null)}
            className="mx-auto max-h-72 max-w-full cursor-crosshair touch-none rounded-lg object-contain select-none"
          />
          {showToolLabels && (
            <p className="mt-2 text-center text-[11px] text-[var(--muted)]">{t('RedactHint', lang)}</p>
          )}
        </div>

        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('RedactStyleLabel', lang)}</p>
          <OptionPills
            selected={redactStyle}
            onSelect={(v) => setRedactStyle(v as RedactStyle)}
            options={[
              {value: 'pixelate', label: t('RedactPixelate', lang)},
              {value: 'blur', label: t('RedactBlur', lang)},
              {value: 'black', label: t('RedactBlack', lang)},
            ]}
          />
        </div>

        {redactStyle !== 'black' && (
          <SliderField
            label={t('StrengthLabel', lang)}
            value={redactStrength}
            min={20}
            max={100}
            onChange={setRedactStrength}
          />
        )}

        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('Format', lang)}</p>
          <OptionPills
            selected={format}
            onSelect={setFormat}
            options={[
              {value: 'jpg', label: 'JPG'},
              {value: 'png', label: 'PNG'},
              {value: 'webp', label: 'WEBP'},
            ]}
          />
        </div>
        {format !== 'png' && (
          <SliderField label={t('Quality', lang)} value={quality} min={50} max={100} onChange={setQuality} />
        )}
      </ConfigShell>
    );
  }

  if (toolId === 'IMAGE_GRID_SPLIT') {
    const [colsN, rowsN] = gridPreset.split('x').map((n) => Number(n) || 1);
    return (
      <ConfigShell
        title={t('ToolGridSplit', lang)}
        subtitle={files[0]?.name ?? ''}
        lang={lang}
        showToolLabels={showToolLabels}
        onToggleToolLabels={onToggleToolLabels}
        onBack={onBack}
        onExport={() =>
          onExport({
            kind: 'gridSplit',
            cols: colsN,
            rows: rowsN,
            format,
            quality,
          })
        }
      >
        <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
          {showToolLabels && (
            <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('LivePreview', lang)}</p>
          )}
          <canvas ref={previewCanvasRef} className="mx-auto max-h-64 max-w-full rounded-lg object-contain" />
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('GridPresetLabel', lang)}</p>
          <OptionPills
            selected={gridPreset}
            onSelect={setGridPreset}
            options={[
              {value: '3x1', label: '3×1 Panorama'},
              {value: '3x2', label: lang === 'tr' ? '3×2 (6 Parça)' : '3×2 (6 Tiles)'},
              {value: '3x3', label: lang === 'tr' ? '3×3 Profil (9 Parça)' : '3×3 Profile (9 Tiles)'},
              {value: '2x2', label: lang === 'tr' ? '2×2 (4 Parça)' : '2×2 (4 Tiles)'},
              {value: '1x2', label: lang === 'tr' ? '1×2 Dikey' : '1×2 Vertical'},
            ]}
          />
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('Format', lang)}</p>
          <OptionPills
            selected={format}
            onSelect={setFormat}
            options={[
              {value: 'jpg', label: 'JPG'},
              {value: 'png', label: 'PNG'},
              {value: 'webp', label: 'WEBP'},
            ]}
          />
        </div>
        {format !== 'png' && (
          <SliderField label={t('Quality', lang)} value={quality} min={50} max={100} onChange={setQuality} />
        )}
      </ConfigShell>
    );
  }

  if (toolId === 'STITCH_IMAGES') {
    const stitchDef = ALL_TOOLS.STITCH_IMAGES;
    const gapVal = Number(stitchGap) || 0;
    return (
      <ConfigShell
        title={resolveToolTitle(stitchDef, lang)}
        subtitle={`${files.length} ${t('FilesCount', lang)}`}
        lang={lang}
        showToolLabels={showToolLabels}
        onToggleToolLabels={onToggleToolLabels}
        onBack={onBack}
        onExport={() =>
          onExport({
            kind: 'stitchImages',
            direction: stitchDirection,
            gapPx: gapVal,
            bgHex: '#000000',
            format: 'png',
            quality: 92,
          })
        }
      >
        <div className="space-y-2 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
          <div className="flex items-center justify-between text-xs text-[var(--muted)]">
            <span className="font-semibold text-[var(--ink)]">
              {lang === 'tr' ? 'Birleştirme Önizlemesi' : 'Stitch Preview'}
            </span>
            <span className="font-mono-num">
              {files.length} {lang === 'tr' ? 'görsel' : 'images'}
            </span>
          </div>
          <div
            className={`flex max-h-52 overflow-auto rounded-xl border border-[var(--line)]/60 bg-black/90 p-2 ${
              stitchDirection === 'vertical' ? 'flex-col items-center' : 'flex-row items-center'
            }`}
            style={{gap: `${Math.min(12, Math.round(gapVal / 2))}px`}}
          >
            {files.map((f, idx) => (
              <div
                key={f.id}
                className={`relative shrink-0 overflow-hidden rounded border border-white/15 bg-[var(--surface)] ${
                  stitchDirection === 'vertical' ? 'w-28' : 'h-24'
                }`}
              >
                {f.previewUrl ? (
                  <img
                    src={f.previewUrl}
                    alt={f.name}
                    className={stitchDirection === 'vertical' ? 'h-auto w-full object-contain' : 'h-full w-auto object-contain'}
                  />
                ) : (
                  <div className="flex h-16 w-24 items-center justify-center text-xs font-bold text-[var(--muted)]">
                    #{idx + 1}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">
            {lang === 'tr' ? 'Yön' : 'Direction'}
          </p>
          <OptionPills
            selected={stitchDirection}
            onSelect={(v) => setStitchDirection(v === 'horizontal' ? 'horizontal' : 'vertical')}
            options={[
              {value: 'vertical', label: lang === 'tr' ? 'Dikey' : 'Vertical'},
              {value: 'horizontal', label: lang === 'tr' ? 'Yatay' : 'Horizontal'},
            ]}
          />
        </div>

        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">
            {lang === 'tr' ? 'Boşluk' : 'Gap'}
          </p>
          <OptionPills
            selected={stitchGap}
            onSelect={setStitchGap}
            options={[
              {value: '0', label: '0px'},
              {value: '8', label: '8px'},
              {value: '16', label: '16px'},
            ]}
          />
        </div>

        <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2.5 text-xs text-[var(--muted)]">
          <span className="font-semibold text-[var(--ink)]">
            {stitchDirection === 'vertical'
              ? lang === 'tr'
                ? 'Dikey uzun ekran görüntüsü'
                : 'Vertical long screenshot'
              : lang === 'tr'
                ? 'Yatay kesintisiz şerit'
                : 'Horizontal seamless strip'}
          </span>
          <span>
            {' '}
            · {gapVal}px · {lang === 'tr' ? 'Kırpmadan, otomatik ölçekli' : 'No crop, auto-aligned'}
          </span>
        </div>
      </ConfigShell>
    );
  }

  if (toolId === 'GIF_MAKE') {
    const activeGifFile = files[gifFrameIdx] ?? files[0];
    return (
      <ConfigShell
        title={t('ToolGifMake', lang)}
        subtitle={`${files.length} ${t('FilesCount', lang)}`}
        lang={lang}
        onBack={onBack}
        onExport={() =>
          onExport({
            kind: 'gifMake',
            fps: Number(gifFps) || 4,
            maxDim: Number(gifMaxDim) || 720,
          })
        }
      >
        {activeGifFile?.previewUrl && (
          <div className="space-y-2.5 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono-num text-xs font-semibold text-[var(--muted)]">
                {lang === 'tr' ? 'Kare' : 'Frame'} {gifFrameIdx + 1} / {files.length} · {gifFps} FPS
              </span>
              <button
                type="button"
                onClick={() => setGifPlaying((p) => !p)}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
              >
                {gifPlaying ? (
                  <>
                    <Pause className="h-3.5 w-3.5 text-[var(--accent)]" />
                    <span>{lang === 'tr' ? 'Duraklat' : 'Pause'}</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 text-[var(--accent)]" />
                    <span>{lang === 'tr' ? 'Oynat' : 'Play'}</span>
                  </>
                )}
              </button>
            </div>
            <div className="flex h-52 items-center justify-center overflow-hidden rounded-xl border border-[var(--line)]/60 bg-[var(--surface)] p-1.5">
              <img
                src={activeGifFile.previewUrl}
                alt={activeGifFile.name}
                className="max-h-full max-w-full rounded-lg object-contain"
              />
            </div>
          </div>
        )}
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('GifFpsLabel', lang)}</p>
          <OptionPills
            selected={gifFps}
            onSelect={setGifFps}
            options={[
              {value: '1', label: '1 FPS'},
              {value: '2', label: '2 FPS'},
              {value: '4', label: '4 FPS'},
              {value: '8', label: '8 FPS'},
              {value: '12', label: '12 FPS'},
            ]}
          />
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('MaxDimension', lang)}</p>
          <OptionPills
            selected={gifMaxDim}
            onSelect={setGifMaxDim}
            options={[
              {value: '480', label: '480 px'},
              {value: '720', label: '720 px'},
              {value: '1080', label: '1080 px'},
            ]}
          />
        </div>
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2.5 text-xs text-[var(--muted)]">
          <span className="font-mono-num font-semibold text-[var(--ink)]">
            {files.length} {lang === 'tr' ? 'kare' : 'frames'} · ~
            {(files.length / Math.max(1, Number(gifFps) || 4)).toFixed(1)} {lang === 'tr' ? 'sn' : 's'} · {gifMaxDim} px
          </span>
          {gifMaxDim === '1080' && (
            <span>
              {' '}
              · {lang === 'tr' ? '1080 px büyük boyutlu GIF üretebilir.' : '1080 px may produce large GIF files.'}
            </span>
          )}
        </div>
        <div className="divide-y divide-[var(--line)] rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
          {files.map((f, i) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setGifPlaying(false);
                setGifFrameIdx(i);
              }}
              className={`flex min-h-[48px] w-full items-center gap-3 px-4 py-2 text-left transition-colors ${
                i === gifFrameIdx ? 'bg-[var(--accent)]/12' : 'hover:bg-[var(--inset)]'
              }`}
            >
              <span className="font-mono-num text-xs font-bold text-[var(--accent-text)]">{i + 1}.</span>
              <FileThumb previewUrl={f.previewUrl} kind={f.kind} alt={f.name} sizeClass="h-9 w-9" />
              <LongPressTruncatedText text={f.name} lang={lang} className="min-w-0 flex-1 truncate text-sm text-[var(--ink)]" />
            </button>
          ))}
        </div>
      </ConfigShell>
    );
  }

  if (toolId === 'DPI_CONVERT') {
    const isTr = lang === 'tr';
    const dpiPresets = [72, 96, 150, 300, 600];
    const safeTargetDpi = Math.max(50, Math.min(1200, Math.round(targetDpi || 300)));
    const safeSourceDpi = Math.max(50, Math.min(1200, Math.round(sourceDpi || 72)));
    const outDims = dpiSrcDims
      ? dpiMode === 'resample'
        ? (() => {
            const factor = safeTargetDpi / safeSourceDpi;
            const rawW = Math.max(1, Math.round(dpiSrcDims.w * factor));
            const rawH = Math.max(1, Math.round(dpiSrcDims.h * factor));
            const clamp = Math.max(rawW, rawH) > 6000 ? 6000 / Math.max(rawW, rawH) : 1;
            return {
              w: Math.max(1, Math.round(rawW * clamp)),
              h: Math.max(1, Math.round(rawH * clamp)),
            };
          })()
        : dpiSrcDims
      : null;
    const printCm = outDims
      ? {
          w: ((outDims.w / safeTargetDpi) * 2.54).toFixed(2),
          h: ((outDims.h / safeTargetDpi) * 2.54).toFixed(2),
        }
      : null;
    const printIn = outDims
      ? {
          w: (outDims.w / safeTargetDpi).toFixed(2),
          h: (outDims.h / safeTargetDpi).toFixed(2),
        }
      : null;

    return (
      <ConfigShell
        title={t('ToolDpiConvert', lang)}
        subtitle={files.length > 1 ? `${files.length} ${t('FilesCount', lang)}` : (files[0]?.name ?? '')}
        lang={lang}
        showToolLabels={showToolLabels}
        onToggleToolLabels={onToggleToolLabels}
        onBack={onBack}
        onExport={() =>
          onExport({
            kind: 'dpi',
            targetDpi: safeTargetDpi,
            mode: dpiMode,
            sourceDpi: safeSourceDpi,
            format: dpiFormat,
            quality,
          })
        }
      >
        {files[0]?.previewUrl && (
          <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-2.5">
            <img
              src={files[0].previewUrl}
              alt={files[0].name}
              className="mx-auto max-h-52 w-auto rounded-xl object-contain"
            />
          </div>
        )}

        {dpiSrcDims && outDims && printCm && printIn && (
          <div className="grid grid-cols-3 divide-x divide-[var(--line)]/70 rounded-2xl border border-[var(--line)] bg-[var(--surface)] py-2.5 text-center">
            <div className="min-w-0 px-2">
              <p className="text-[10px] font-medium text-[var(--muted)]">
                {isTr ? 'Mevcut' : 'Current'}
              </p>
              <p className="font-mono-num mt-0.5 truncate text-xs font-bold text-[var(--ink)]">
                {detectedDpi ? `${detectedDpi} DPI` : '72 DPI'}
              </p>
              <p className="font-mono-num truncate text-[10px] text-[var(--muted)]">
                {dpiSrcDims.w}×{dpiSrcDims.h}
              </p>
            </div>
            <div className="min-w-0 px-2">
              <p className="text-[10px] font-medium text-[var(--muted)]">
                {isTr ? 'Çıktı Piksel' : 'Output px'}
              </p>
              <p className="font-mono-num mt-0.5 truncate text-xs font-extrabold text-[var(--accent-text)]">
                {outDims.w}×{outDims.h}
              </p>
              <p className="font-mono-num truncate text-[10px] text-[var(--muted)]">
                {safeTargetDpi} DPI
              </p>
            </div>
            <div className="min-w-0 px-2">
              <p className="text-[10px] font-medium text-[var(--muted)]">
                {isTr ? 'Baskı Boyutu' : 'Print Size'}
              </p>
              <p className="font-mono-num mt-0.5 truncate text-xs font-bold text-[var(--ink)]">
                {printCm.w}×{printCm.h} cm
              </p>
              <p className="font-mono-num truncate text-[10px] text-[var(--muted)]">
                {printIn.w}×{printIn.h} in
              </p>
            </div>
          </div>
        )}

        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">
            {isTr ? 'Hedef DPI (Hazır Seçenekler)' : 'Target DPI Presets'}
          </p>
          <OptionPills
            selected={dpiPresets.includes(safeTargetDpi) ? String(safeTargetDpi) : ''}
            onSelect={(v) => setTargetDpi(Number(v))}
            options={dpiPresets.map((d) => ({value: String(d), label: `${d}`}))}
          />
        </div>

        <SliderField
          label={isTr ? 'Özel DPI Değeri' : 'Custom DPI'}
          value={safeTargetDpi}
          min={50}
          max={1200}
          step={1}
          suffix=" DPI"
          onChange={setTargetDpi}
        />

        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">
            {isTr ? 'Dönüştürme Yöntemi' : 'Conversion Mode'}
          </p>
          <OptionPills
            selected={dpiMode}
            onSelect={(v) => setDpiMode(v as 'metadata' | 'resample')}
            options={[
              {
                value: 'metadata',
                label: isTr ? 'Meta Veri (Piksel Aynı)' : 'Metadata Only (Keep px)',
              },
              {
                value: 'resample',
                label: isTr ? 'Pikselleri Ölçekle' : 'Resample Pixels',
              },
            ]}
          />
        </div>

        {dpiMode === 'resample' && (
          <SliderField
            label={isTr ? 'Kaynak DPI Referansı' : 'Source DPI Reference'}
            value={safeSourceDpi}
            min={50}
            max={600}
            step={1}
            suffix=" DPI"
            onChange={setSourceDpi}
          />
        )}

        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('Format', lang)}</p>
          <OptionPills
            selected={dpiFormat}
            onSelect={(v) => setDpiFormat(v as 'jpg' | 'png')}
            options={[
              {value: 'jpg', label: 'JPG'},
              {value: 'png', label: 'PNG'},
            ]}
          />
        </div>

        {dpiFormat === 'jpg' && (
          <SliderField label={t('Quality', lang)} value={quality} min={50} max={100} onChange={setQuality} />
        )}
      </ConfigShell>
    );
  }

  if (toolId === 'PASSPORT_GRID') {
    return (
      <ConfigShell
        title={t('ToolPassportGrid', lang)}
        subtitle={files[0]?.name ?? ''}
        lang={lang}
        showToolLabels={showToolLabels}
        onToggleToolLabels={onToggleToolLabels}
        onBack={onBack}
        onExport={() =>
          onExport({
            kind: 'passportGrid',
            paper: passportPaper,
            count: Number(passportCount) as 4 | 8 | 9,
            format: passportFormat,
            quality: 95,
          })
        }
      >
        <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
          {showToolLabels && (
            <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('LivePreview', lang)}</p>
          )}
          <canvas ref={previewCanvasRef} className="mx-auto max-h-64 max-w-full rounded-lg object-contain" />
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('PaperSizeLabel', lang)}</p>
          <OptionPills
            selected={passportPaper}
            onSelect={(v) => setPassportPaper(v as '10x15' | 'a4')}
            options={[
              {value: '10x15', label: lang === 'tr' ? '10×15 cm Fotoğraf' : '10×15 cm Photo'},
              {value: 'a4', label: lang === 'tr' ? 'A4 Sayfa' : 'A4 Page'},
            ]}
          />
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('PhotoCountLabel', lang)}</p>
          <OptionPills
            selected={passportCount}
            onSelect={(v) => setPassportCount(v as '4' | '8' | '9')}
            options={[
              {value: '4', label: lang === 'tr' ? '4 Adet (2×2)' : '4 Photos (2×2)'},
              {value: '8', label: lang === 'tr' ? '8 Adet (4×2)' : '8 Photos (4×2)'},
              {value: '9', label: lang === 'tr' ? '9 Adet (3×3)' : '9 Photos (3×3)'},
            ]}
          />
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('Format', lang)}</p>
          <OptionPills
            selected={passportFormat}
            onSelect={setPassportFormat}
            options={[
              {value: 'jpg', label: 'JPG'},
              {value: 'png', label: 'PNG'},
              {value: 'pdf', label: 'PDF'},
            ]}
          />
        </div>
      </ConfigShell>
    );
  }

  if (toolId === 'FRAME') {
    return (
      <ConfigShell
        title={t('ToolFrame', lang)}
        subtitle={files[0]?.name ?? ''}
        lang={lang}
        showToolLabels={showToolLabels}
        onToggleToolLabels={onToggleToolLabels}
        onBack={onBack}
        onExport={() =>
          onExport({
            kind: 'frame',
            color: bgColor,
            padding,
            radius,
            shadow,
            format,
            quality,
            style: frameStyle,
            bgPreset: frameBgPreset,
            exifSummary: frameExifSummary,
          })
        }
      >
        <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
          {showToolLabels && (
            <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('LivePreview', lang)}</p>
          )}
          <canvas ref={previewCanvasRef} className="mx-auto max-h-64 max-w-full rounded-lg object-contain" />
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">
            {lang === 'tr' ? 'Çerçeve Stili' : 'Frame Style'}
          </p>
          <OptionPills
            selected={frameStyle}
            onSelect={(v) => setFrameStyle(v as MockupFrameStyle)}
            options={[
              {value: 'classic', label: lang === 'tr' ? 'Klasik' : 'Classic'},
              {value: 'phone', label: lang === 'tr' ? 'Telefon' : 'Phone'},
              {value: 'browser', label: lang === 'tr' ? 'Tarayıcı' : 'Browser'},
              {value: 'exif_strip', label: lang === 'tr' ? 'EXIF Şerit' : 'EXIF Strip'},
            ]}
          />
        </div>
        {(frameStyle === 'phone' || frameStyle === 'browser') && (
          <div>
            <p className="mb-2 text-xs font-semibold text-[var(--muted)]">
              {lang === 'tr' ? 'Arka Plan Teması' : 'Backdrop Preset'}
            </p>
            <OptionPills
              selected={frameBgPreset}
              onSelect={(v) => setFrameBgPreset(v as MockupBgPreset)}
              options={[
                {value: 'midnight', label: 'Midnight'},
                {value: 'sunset', label: 'Sunset'},
                {value: 'emerald', label: 'Emerald'},
                {value: 'slate', label: 'Slate'},
              ]}
            />
          </div>
        )}
        {frameStyle === 'exif_strip' && (
          <div>
            <p className="mb-2 text-xs font-semibold text-[var(--muted)]">
              {lang === 'tr' ? 'Kamera / EXIF Bilgisi (isteğe bağlı)' : 'Camera / EXIF Caption (optional)'}
            </p>
            <input
              type="text"
              value={frameExifSummary}
              onChange={(e) => setFrameExifSummary(e.target.value)}
              placeholder="Sony A7 IV · 35mm · f/1.8 · ISO 200"
              className="h-11 w-full rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)]"
            />
          </div>
        )}
        {frameStyle === 'classic' && (
          <>
            <div>
              <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('BackgroundColor', lang)}</p>
              <div className="flex flex-wrap items-center gap-2.5">
                {FRAME_SWATCHES.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    aria-label={swatch}
                    onClick={() => setBgColor(swatch)}
                    className={`h-9 w-9 rounded-full border-2 transition-transform ${
                      bgColor === swatch ? 'scale-110 border-[var(--accent)]' : 'border-[var(--line)]'
                    }`}
                    style={{backgroundColor: swatch}}
                  />
                ))}
                <input
                  type="color"
                  value={bgColor}
                  onChange={(e) => setBgColor(e.target.value)}
                  className="h-9 w-11 cursor-pointer rounded-xl border border-[var(--line)] bg-transparent p-0.5"
                />
              </div>
            </div>
            <SliderField label={t('Padding', lang)} value={padding} min={0} max={160} suffix=" px" onChange={setPadding} />
            <SliderField label={t('CornerRadius', lang)} value={radius} min={0} max={96} suffix=" px" onChange={setRadius} />
            <button
              type="button"
              onClick={() => setShadow((s) => !s)}
              className="flex min-h-[46px] w-full items-center justify-between rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4"
            >
              <span className="text-sm font-medium text-[var(--ink)]">{t('Shadow', lang)}</span>
              <span className="morph-switch" data-checked={shadow ? 'true' : 'false'}>
                <span className="morph-switch-thumb" />
              </span>
            </button>
          </>
        )}
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('Format', lang)}</p>
          <OptionPills
            selected={format}
            onSelect={setFormat}
            options={[
              {value: 'jpg', label: 'JPG'},
              {value: 'png', label: 'PNG'},
              {value: 'webp', label: 'WEBP'},
            ]}
          />
        </div>
        {format !== 'png' && (
          <SliderField label={t('Quality', lang)} value={quality} min={50} max={100} onChange={setQuality} />
        )}
      </ConfigShell>
    );
  }

  if (toolId === 'COLLAGE') {
    const isTr = lang === 'tr';
    const currentCellTf = collageTransforms[selectedCollageCell] ?? {zoom: 1, panX: 0, panY: 0};
    const updateCellTf = (idx: number, patch: Partial<CollageCellTransform>) => {
      setCollageTransforms((prev) => {
        const cur = prev[idx] ?? {zoom: 1, panX: 0, panY: 0};
        return {
          ...prev,
          [idx]: {
            zoom: Math.min(3, Math.max(1, patch.zoom ?? cur.zoom)),
            panX: Math.min(1, Math.max(-1, patch.panX ?? cur.panX)),
            panY: Math.min(1, Math.max(-1, patch.panY ?? cur.panY)),
          },
        };
      });
    };

    const hitTestCollageCell = (clientX: number, clientY: number, canvasEl: HTMLCanvasElement): number => {
      const rect = canvasEl.getBoundingClientRect();
      const bitmaps = decodedListRef.current.map((d) => d.bitmap);
      if (bitmaps.length === 0) return 0;
      const layout = computeCollageLayout(bitmaps, {
        columns: Number(columns) || 2,
        gap,
        targetWidth: 720,
      });
      const cx = ((clientX - rect.left) / Math.max(1, rect.width)) * layout.width;
      const cy = ((clientY - rect.top) / Math.max(1, rect.height)) * layout.height;
      const col = Math.min(
        layout.cols - 1,
        Math.max(0, Math.floor((cx - layout.gap / 2) / Math.max(1, layout.cellW + layout.gap)))
      );
      const row = Math.min(
        layout.rows - 1,
        Math.max(0, Math.floor((cy - layout.gap / 2) / Math.max(1, layout.cellH + layout.gap)))
      );
      const idx = row * layout.cols + col;
      return Math.min(bitmaps.length - 1, Math.max(0, idx));
    };

    return (
      <ConfigShell
        title={t('ToolCollage', lang)}
        subtitle={`${files.length} ${t('FilesCount', lang)}`}
        lang={lang}
        onBack={onBack}
        onExport={() =>
          onExport({
            kind: 'collage',
            columns: Number(columns) || 2,
            gap,
            color: bgColor,
            format,
            quality,
            cellTransforms: files.map((_, idx) => collageTransforms[idx] ?? {zoom: 1, panX: 0, panY: 0}),
          })
        }
      >
        <div className="space-y-3 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="whitespace-nowrap text-xs font-semibold text-[var(--muted)]">
              {isTr
                ? `Hücre #${selectedCollageCell + 1} · Sürükle`
                : `Cell #${selectedCollageCell + 1} · Drag`}
            </span>
            <button
              type="button"
              onClick={() => updateCellTf(selectedCollageCell, {zoom: 1, panX: 0, panY: 0})}
              className="flex min-h-[40px] shrink-0 items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-bold text-[var(--muted)] hover:text-[var(--ink)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{isTr ? 'Hücreyi Sıfırla' : 'Reset Cell'}</span>
            </button>
          </div>
          <canvas
            ref={(el) => {
              (previewCanvasRef as React.MutableRefObject<HTMLCanvasElement | null>).current = el;
              (collageStageRef as React.MutableRefObject<HTMLCanvasElement | null>).current = el;
            }}
            onPointerDown={(e) => {
              const canvasEl = e.currentTarget;
              canvasEl.setPointerCapture(e.pointerId);
              collagePointersRef.current.set(e.pointerId, {x: e.clientX, y: e.clientY});
              if (collagePointersRef.current.size === 1) {
                const cellIdx = hitTestCollageCell(e.clientX, e.clientY, canvasEl);
                setSelectedCollageCell(cellIdx);
                const cur = collageTransforms[cellIdx] ?? {zoom: 1, panX: 0, panY: 0};
                collageGestureRef.current = {
                  mode: 'pan',
                  cellIdx,
                  startX: e.clientX,
                  startY: e.clientY,
                  origPanX: cur.panX,
                  origPanY: cur.panY,
                  origZoom: cur.zoom,
                  startDist: 1,
                };
              } else if (collagePointersRef.current.size >= 2) {
                const pts = Array.from(collagePointersRef.current.values());
                const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
                const cur = collageTransforms[selectedCollageCell] ?? {zoom: 1, panX: 0, panY: 0};
                collageGestureRef.current = {
                  mode: 'pinch',
                  cellIdx: selectedCollageCell,
                  startX: pts[0].x,
                  startY: pts[0].y,
                  origPanX: cur.panX,
                  origPanY: cur.panY,
                  origZoom: cur.zoom,
                  startDist: dist,
                };
              }
            }}
            onPointerMove={(e) => {
              if (!collagePointersRef.current.has(e.pointerId)) return;
              collagePointersRef.current.set(e.pointerId, {x: e.clientX, y: e.clientY});
              const g = collageGestureRef.current;
              if (!g) return;
              if (g.mode === 'pinch' && collagePointersRef.current.size >= 2) {
                const pts = Array.from(collagePointersRef.current.values());
                const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
                const ratio = dist / g.startDist;
                updateCellTf(g.cellIdx, {zoom: Number((g.origZoom * ratio).toFixed(2))});
              } else if (g.mode === 'pan') {
                const rect = e.currentTarget.getBoundingClientRect();
                const dx = (e.clientX - g.startX) / Math.max(40, rect.width * 0.25);
                const dy = (e.clientY - g.startY) / Math.max(40, rect.height * 0.25);
                updateCellTf(g.cellIdx, {
                  panX: Number((g.origPanX + dx).toFixed(3)),
                  panY: Number((g.origPanY + dy).toFixed(3)),
                });
              }
            }}
            onPointerUp={(e) => {
              collagePointersRef.current.delete(e.pointerId);
              if (collagePointersRef.current.size === 0) {
                collageGestureRef.current = null;
              }
            }}
            onPointerCancel={(e) => {
              collagePointersRef.current.delete(e.pointerId);
              if (collagePointersRef.current.size === 0) {
                collageGestureRef.current = null;
              }
            }}
            className="mx-auto max-h-64 max-w-full cursor-grab touch-none rounded-lg object-contain select-none active:cursor-grabbing"
          />
          <div className="flex items-center gap-3 pt-1">
            <ZoomIn className="h-4 w-4 shrink-0 text-[var(--accent)]" />
            <div className="min-w-0 flex-1">
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <span className="font-semibold text-[var(--muted)]">
                  {isTr ? `Hücre #${selectedCollageCell + 1} Yakınlaştır` : `Cell #${selectedCollageCell + 1} Zoom`}
                </span>
                <span className="font-mono-num font-bold text-[var(--accent)]">
                  {currentCellTf.zoom.toFixed(2)}×
                </span>
              </div>
              <input
                type="range"
                aria-label={isTr ? `Hücre #${selectedCollageCell + 1} Yakınlaştır` : `Cell #${selectedCollageCell + 1} Zoom`}
                min={100}
                max={300}
                value={Math.round(currentCellTf.zoom * 100)}
                onChange={(e) => updateCellTf(selectedCollageCell, {zoom: Number(e.target.value) / 100})}
                style={{'--slider-pct': `${((currentCellTf.zoom - 1) / 2) * 100}%`} as React.CSSProperties}
                className="morph-slider"
              />
            </div>
          </div>
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('Columns', lang)}</p>
          <OptionPills
            selected={columns}
            onSelect={setColumns}
            options={[
              {value: '1', label: '1'},
              {value: '2', label: '2'},
              {value: '3', label: '3'},
              {value: '4', label: '4'},
            ]}
          />
        </div>
        <SliderField label={t('Gap', lang)} value={gap} min={0} max={48} suffix=" px" onChange={setGap} />
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('BackgroundColor', lang)}</p>
          <div className="flex flex-wrap items-center gap-2.5">
            {FRAME_SWATCHES.map((swatch) => (
              <button
                key={swatch}
                type="button"
                aria-label={swatch}
                onClick={() => setBgColor(swatch)}
                className={`h-9 w-9 rounded-full border-2 transition-transform ${
                  bgColor === swatch ? 'scale-110 border-[var(--accent)]' : 'border-[var(--line)]'
                }`}
                style={{backgroundColor: swatch}}
              />
            ))}
            <input
              type="color"
              value={bgColor}
              onChange={(e) => setBgColor(e.target.value)}
              className="h-9 w-11 cursor-pointer rounded-xl border border-[var(--line)] bg-transparent p-0.5"
            />
          </div>
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('Format', lang)}</p>
          <OptionPills
            selected={format}
            onSelect={setFormat}
            options={[
              {value: 'jpg', label: 'JPG'},
              {value: 'png', label: 'PNG'},
              {value: 'webp', label: 'WEBP'},
            ]}
          />
        </div>
        {format !== 'png' && (
          <SliderField label={t('Quality', lang)} value={quality} min={50} max={100} onChange={setQuality} />
        )}
      </ConfigShell>
    );
  }

  if (toolId === 'PDF_SPLIT') {
    return (
      <ConfigShell
        title={t('ToolPdfSplit', lang)}
        subtitle={files[0]?.name ?? ''}
        lang={lang}
        pdfFile={files[0] ?? null}
        onBack={onBack}
        onExport={() => {
          const trimmedRanges = splitMode === 'ranges' ? ranges.trim() : '';
          onExport({
            kind: 'pdfSplit',
            everyN: splitMode === 'ranges' && !trimmedRanges ? 1 : everyN,
            ranges: trimmedRanges,
          });
        }}
      >
        <PdfSplitVisualPicker
          file={files[0]?.file}
          lang={lang}
          splitMode={splitMode}
          everyN={everyN}
          ranges={ranges}
          onChangeMode={setSplitMode}
          onChangeEveryN={setEveryN}
          onChangeRanges={setRanges}
        />
        {onOpenPdfPro && (
          <button
            type="button"
            onClick={() => onOpenPdfPro('pdf_organize', files[0])}
            className="flex min-h-[40px] w-full items-center justify-between rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)]"
          >
            <span className="flex min-w-0 items-center gap-2 truncate">
              <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
              <span className="whitespace-nowrap">
                {lang === 'tr' ? 'PDF Stüdyosu · İmza & Sansür' : 'PDF Studio · Sign & Redact'}
              </span>
            </span>
            <span className="shrink-0">→</span>
          </button>
        )}
      </ConfigShell>
    );
  }

  if (toolId === 'PDF_REMOVE_PAGES') {
    return (
      <ConfigShell
        title={t('ToolPdfRemovePages', lang)}
        subtitle={files[0]?.name ?? ''}
        lang={lang}
        showToolLabels={showToolLabels}
        onToggleToolLabels={onToggleToolLabels}
        pdfFile={files[0] ?? null}
        onBack={onBack}
        onExport={() =>
          onExport({
            kind: 'pdfRemovePages',
            ranges: pdfDeleteRanges,
          })
        }
      >
        {showToolLabels && (
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3.5 text-xs text-[var(--muted)]">
            {t('ToolPdfRemovePagesDesc', lang)}
          </div>
        )}
        <PdfRemoveVisualPicker
          file={files[0]?.file}
          lang={lang}
          ranges={pdfDeleteRanges}
          onChangeRanges={setPdfDeleteRanges}
        />
        {onOpenPdfPro && (
          <button
            type="button"
            onClick={() => onOpenPdfPro('pdf_organize', files[0])}
            className="flex min-h-[40px] w-full items-center justify-between rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)]"
          >
            <span className="flex min-w-0 items-center gap-2 truncate">
              <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
              <span className="truncate">
                {lang === 'tr' ? 'PDF Stüdyosu’nda Düzenle' : 'Open in PDF Studio'}
              </span>
            </span>
            <span className="shrink-0">→</span>
          </button>
        )}
      </ConfigShell>
    );
  }

  if (toolId === 'PDF_EXTRACT_PAGES') {
    return (
      <ConfigShell
        title={t('ToolPdfExtractPages', lang)}
        subtitle={files[0]?.name ?? ''}
        lang={lang}
        pdfFile={files[0] ?? null}
        onBack={onBack}
        onExport={() =>
          onExport({
            kind: 'pdfExtractPages',
            mode: pdfExtractMode,
            ranges: pdfExtractOrder,
          })
        }
      >
        <PdfExtractVisualPicker
          file={files[0]?.file}
          lang={lang}
          mode={pdfExtractMode}
          ranges={pdfExtractOrder}
          onChangeMode={setPdfExtractMode}
          onChangeRanges={setPdfExtractOrder}
        />
        {onOpenPdfPro && (
          <button
            type="button"
            onClick={() => onOpenPdfPro('pdf_organize', files[0])}
            className="flex min-h-[40px] w-full items-center justify-between rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)]"
          >
            <span className="flex min-w-0 items-center gap-2 truncate">
              <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
              <span className="truncate">{lang === 'tr' ? 'PDF Stüdyosu’nda Aç' : 'Open in PDF Studio'}</span>
            </span>
            <span className="shrink-0">→</span>
          </button>
        )}
      </ConfigShell>
    );
  }

  if (toolId === 'PDF_ROTATE') {
    return (
      <ConfigShell
        title={t('ToolPdfRotate', lang)}
        subtitle={files[0]?.name ?? ''}
        lang={lang}
        pdfFile={files[0] ?? null}
        onBack={onBack}
        onExport={() => {
          const parsedDeg = Number(pdfDeg);
          onExport({
            kind: 'pdfRotate',
            degrees: Number.isFinite(parsedDeg) ? parsedDeg : 90,
            pageRotations: pdfPageRotations.length > 0 ? pdfPageRotations : undefined,
          });
        }}
      >
        <PdfRotateVisualPicker
          file={files[0]?.file}
          lang={lang}
          degrees={Number(pdfDeg) || 0}
          pageRotations={pdfPageRotations}
          onChangeDegrees={(d) => setPdfDeg(String(d))}
          onChangePageRotations={setPdfPageRotations}
        />
        {onOpenPdfPro && (
          <button
            type="button"
            onClick={() => onOpenPdfPro('pdf_organize', files[0])}
            className="flex min-h-[40px] w-full items-center justify-between rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)]"
          >
            <span className="flex min-w-0 items-center gap-2 truncate">
              <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
              <span className="truncate">
                {lang === 'tr' ? 'PDF Stüdyosu’nda Düzenle' : 'Open in PDF Studio'}
              </span>
            </span>
            <span className="shrink-0">→</span>
          </button>
        )}
      </ConfigShell>
    );
  }

  if (toolId === 'PDF_WATERMARK') {
    const PDF_WM_COLORS = ['#64748B', '#DC2626', '#1E3A8A', '#0F172A'];
    return (
      <ConfigShell
        title={t('ToolPdfWatermark', lang)}
        subtitle={files[0]?.name ?? ''}
        lang={lang}
        pdfFile={files[0] ?? null}
        onBack={onBack}
        onExport={() =>
          onExport({
            kind: 'pdfWatermark',
            text: pdfWmText,
            opacity: pdfWmOpacity,
            color: pdfWmColor,
            position: pdfWmPos,
            cx: pdfWmCx,
            cy: pdfWmCy,
            scale: pdfWmScale,
          })
        }
      >
        <PdfWatermarkVisualPreview
          file={files[0]?.file}
          lang={lang}
          text={pdfWmText}
          opacity={pdfWmOpacity}
          color={pdfWmColor}
          position={pdfWmPos}
          cx={pdfWmCx}
          cy={pdfWmCy}
          scale={pdfWmScale}
          onChangeCoords={(cx, cy) => {
            setPdfWmCx(cx);
            setPdfWmCy(cy);
          }}
          onChangeScale={setPdfWmScale}
        />
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('WatermarkText', lang)}</p>
          <input
            type="text"
            value={pdfWmText}
            onChange={(e) => setPdfWmText(e.target.value)}
            placeholder={t('WatermarkPlaceholder', lang)}
            className="min-h-[46px] w-full rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-4 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)]"
          />
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{lang === 'tr' ? 'Açı / Yön' : 'Orientation'}</p>
          <OptionPills
            selected={pdfWmPos}
            onSelect={(v) => setPdfWmPos(v as 'diagonal' | 'center')}
            options={[
              {value: 'diagonal', label: lang === 'tr' ? 'Çapraz (-34°)' : 'Diagonal (-34°)'},
              {value: 'center', label: lang === 'tr' ? 'Yatay (0°)' : 'Horizontal (0°)'},
            ]}
          />
        </div>
        <SliderField
          label={t('Opacity', lang)}
          value={pdfWmOpacity}
          min={10}
          max={75}
          onChange={setPdfWmOpacity}
        />
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('TextColor', lang)}</p>
          <div className="flex items-center gap-2.5">
            {PDF_WM_COLORS.map((swatch) => (
              <button
                key={swatch}
                type="button"
                aria-label={swatch}
                onClick={() => setPdfWmColor(swatch)}
                className={`h-9 w-9 rounded-full border-2 transition-transform ${
                  pdfWmColor === swatch ? 'scale-110 border-[var(--accent)]' : 'border-[var(--line)]'
                }`}
                style={{backgroundColor: swatch}}
              />
            ))}
          </div>
        </div>
        {onOpenPdfPro && (
          <button
            type="button"
            onClick={() => onOpenPdfPro('pdf_sign', files[0])}
            className="flex min-h-[40px] w-full items-center justify-between rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)]"
          >
            <span className="flex min-w-0 items-center gap-2 truncate">
              <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
              <span className="whitespace-nowrap">
                {lang === 'tr' ? 'PDF Stüdyosu · İmza & Sansür' : 'PDF Studio · Sign & Redact'}
              </span>
            </span>
            <span className="shrink-0">→</span>
          </button>
        )}
      </ConfigShell>
    );
  }

  if (toolId === 'PDF_NUP') {
    return (
      <ConfigShell
        title={t('ToolPdfNup', lang)}
        subtitle={files[0]?.name ?? ''}
        lang={lang}
        showToolLabels={showToolLabels}
        onToggleToolLabels={onToggleToolLabels}
        pdfFile={files[0] ?? null}
        onBack={onBack}
        onExport={() =>
          onExport({
            kind: 'pdfNup',
            pagesPerSheet: Number(pdfNupCount) as 2 | 4,
          })
        }
      >
        <PdfNupVisualPreview
          file={files[0]?.file}
          lang={lang}
          pagesPerSheet={Number(pdfNupCount) as 2 | 4}
        />
        {showToolLabels && (
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3.5 text-xs text-[var(--muted)]">
            {t('ToolPdfNupDesc', lang)}
          </div>
        )}
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('PagesPerSheetLabel', lang)}</p>
          <OptionPills
            selected={pdfNupCount}
            onSelect={(v) => setPdfNupCount(v as '2' | '4')}
            options={[
              {value: '2', label: lang === 'tr' ? '2 Sayfa / A4' : '2 Pages / A4'},
              {value: '4', label: lang === 'tr' ? '4 Sayfa / A4 (2×2)' : '4 Pages / A4 (2×2)'},
            ]}
          />
        </div>
      </ConfigShell>
    );
  }

  if (toolId === 'PDF_TO_IMAGES') {
    return (
      <ConfigShell
        title={t('ToolPdfToImages', lang)}
        subtitle={files[0]?.name ?? ''}
        lang={lang}
        pdfFile={files[0] ?? null}
        onBack={onBack}
        onExport={() =>
          onExport({
            kind: 'pdfToImages',
            format,
            quality,
            maxDim: Number(maxDim) > 0 ? Number(maxDim) : undefined,
          })
        }
      >
        <PdfQuickPagePreview file={files[0]?.file} lang={lang} />
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('Format', lang)}</p>
          <OptionPills
            selected={format}
            onSelect={setFormat}
            options={[
              {value: 'jpg', label: 'JPG'},
              {value: 'png', label: 'PNG'},
              {value: 'webp', label: 'WEBP'},
            ]}
          />
        </div>
        {format !== 'png' ? (
          <SliderField label={t('Quality', lang)} value={quality} min={50} max={100} onChange={setQuality} />
        ) : (
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2.5 text-xs text-[var(--muted)]">
            {lang === 'tr'
              ? 'PNG kayıpsızdır; kalite ayarı uygulanmaz.'
              : 'PNG is lossless; quality setting is not needed.'}
          </div>
        )}
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('MaxDimension', lang)}</p>
          <OptionPills
            selected={maxDim}
            onSelect={setMaxDim}
            options={[
              {value: '0', label: t('Original', lang)},
              {value: '2048', label: '2048 px'},
              {value: '1600', label: '1600 px'},
              {value: '1080', label: '1080 px'},
            ]}
          />
        </div>
      </ConfigShell>
    );
  }

  if (toolId === 'FILTERS') {
    return (
      <ConfigShell
        title={t('ToolFilters', lang)}
        subtitle={`${files.length} ${t('FilesCount', lang)}`}
        lang={lang}
        showToolLabels={showToolLabels}
        onToggleToolLabels={onToggleToolLabels}
        onBack={onBack}
        onExport={() =>
          onExport({
            kind: 'filters',
            preset: filterPreset,
            brightness,
            contrast,
            saturation,
            blur: blurPx,
            format,
            quality,
          })
        }
      >
        <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
          {showToolLabels && (
            <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('LivePreview', lang)}</p>
          )}
          <canvas ref={previewCanvasRef} className="mx-auto max-h-60 max-w-full rounded-lg object-contain" />
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('FilterPresetLabel', lang)}</p>
          <OptionPills
            selected={filterPreset}
            onSelect={(v) => setFilterPreset(v as FilterPreset)}
            options={[
              {value: 'none', label: t('FilterPresetNone', lang)},
              {value: 'vivid', label: t('FilterPresetVivid', lang)},
              {value: 'mono', label: t('FilterPresetMono', lang)},
              {value: 'sepia', label: t('FilterPresetSepia', lang)},
              {value: 'cool', label: t('FilterPresetCool', lang)},
              {value: 'warm', label: t('FilterPresetWarm', lang)},
            ]}
          />
        </div>
        <SliderField label={t('Brightness', lang)} value={brightness} min={50} max={150} onChange={setBrightness} />
        <SliderField label={t('Contrast', lang)} value={contrast} min={50} max={150} onChange={setContrast} />
        <SliderField label={t('Saturation', lang)} value={saturation} min={0} max={200} onChange={setSaturation} />
        <SliderField label={t('Blur', lang)} value={blurPx} min={0} max={10} suffix=" px" onChange={setBlurPx} />
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('Format', lang)}</p>
          <OptionPills
            selected={format}
            onSelect={setFormat}
            options={[
              {value: 'jpg', label: 'JPG'},
              {value: 'png', label: 'PNG'},
              {value: 'webp', label: 'WEBP'},
            ]}
          />
        </div>
        {format !== 'png' && (
          <SliderField label={t('Quality', lang)} value={quality} min={50} max={100} onChange={setQuality} />
        )}
      </ConfigShell>
    );
  }

  if (toolId === 'WATERMARK') {
    const WM_COLORS = ['#FFFFFF', '#101D31', '#F0788A', '#F0B429'];
    const handleWmPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = Math.max(0.05, Math.min(0.95, (e.clientX - rect.left) / rect.width));
      const ny = Math.max(0.05, Math.min(0.95, (e.clientY - rect.top) / rect.height));
      setWmPos('custom');
      setWmCx(nx);
      setWmCy(ny);
    };
    return (
      <ConfigShell
        title={t('ToolWatermark', lang)}
        subtitle={`${files.length} ${t('FilesCount', lang)}`}
        lang={lang}
        onBack={onBack}
        onExport={() =>
          onExport({
            kind: 'watermark',
            text: wmText,
            position: wmPos,
            cx: wmPos === 'custom' ? wmCx : undefined,
            cy: wmPos === 'custom' ? wmCy : undefined,
            opacity: wmOpacity,
            scale: Number(wmScale) || 1,
            color: wmColor,
            format,
            quality,
          })
        }
      >
        <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="whitespace-nowrap text-xs font-semibold text-[var(--muted)]">
              {lang === 'tr' ? 'Filigranı sürükleyip yerleştir' : 'Drag watermark to position'}
            </p>
            {wmPos === 'custom' && (
              <span className="font-mono-num shrink-0 text-[10px] font-bold text-[var(--accent-text)]">
                {Math.round(wmCx * 100)}%, {Math.round(wmCy * 100)}%
              </span>
            )}
          </div>
          <canvas
            ref={previewCanvasRef}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              wmDraggingRef.current = true;
              handleWmPointer(e);
            }}
            onPointerMove={(e) => {
              if (!wmDraggingRef.current) return;
              handleWmPointer(e);
            }}
            onPointerUp={() => {
              wmDraggingRef.current = false;
            }}
            onPointerCancel={() => {
              wmDraggingRef.current = false;
            }}
            className="mx-auto max-h-60 max-w-full cursor-move touch-none rounded-lg object-contain select-none"
          />
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('WatermarkText', lang)}</p>
          <input
            type="text"
            value={wmText}
            onChange={(e) => setWmText(e.target.value)}
            placeholder={t('WatermarkPlaceholder', lang)}
            className="min-h-[46px] w-full rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-4 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)]"
          />
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('Position', lang)}</p>
          <OptionPills
            selected={wmPos}
            onSelect={(v) => setWmPos(v as WatermarkPosition)}
            options={[
              {value: 'bottom-right', label: t('PosBottomRight', lang)},
              {value: 'bottom-left', label: t('PosBottomLeft', lang)},
              {value: 'top-right', label: t('PosTopRight', lang)},
              {value: 'top-left', label: t('PosTopLeft', lang)},
              {value: 'center', label: t('PosCenter', lang)},
              {value: 'tile', label: t('PosTile', lang)},
              {value: 'custom', label: lang === 'tr' ? 'Serbest' : 'Custom'},
            ]}
          />
        </div>
        <SliderField label={t('Opacity', lang)} value={wmOpacity} min={15} max={100} onChange={setWmOpacity} />
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('Scale', lang)}</p>
          <OptionPills
            selected={wmScale}
            onSelect={setWmScale}
            options={[
              {value: '1', label: '1×'},
              {value: '1.5', label: '1.5×'},
              {value: '2', label: '2×'},
            ]}
          />
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('TextColor', lang)}</p>
          <div className="flex flex-wrap items-center gap-2.5">
            {WM_COLORS.map((swatch) => (
              <button
                key={swatch}
                type="button"
                aria-label={swatch}
                onClick={() => setWmColor(swatch)}
                className={`h-9 w-9 rounded-full border-2 transition-transform ${
                  wmColor === swatch ? 'scale-110 border-[var(--accent)]' : 'border-[var(--line)]'
                }`}
                style={{backgroundColor: swatch}}
              />
            ))}
            <input
              type="color"
              value={wmColor}
              onChange={(e) => setWmColor(e.target.value)}
              aria-label={lang === 'tr' ? 'Özel renk' : 'Custom color'}
              className="h-9 w-11 cursor-pointer rounded-xl border border-[var(--line)] bg-transparent p-0.5"
            />
          </div>
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('Format', lang)}</p>
          <OptionPills
            selected={format}
            onSelect={setFormat}
            options={[
              {value: 'jpg', label: 'JPG'},
              {value: 'png', label: 'PNG'},
              {value: 'webp', label: 'WEBP'},
            ]}
          />
        </div>
        {format !== 'png' && (
          <SliderField label={t('Quality', lang)} value={quality} min={50} max={100} onChange={setQuality} />
        )}
      </ConfigShell>
    );
  }

  if (toolId === 'PDF_STAMP') {
    return (
      <ConfigShell
        title={t('ToolPdfStamp', lang)}
        subtitle={files[0]?.name ?? ''}
        lang={lang}
        pdfFile={files[0] ?? null}
        onBack={onBack}
        onExport={() =>
          onExport({
            kind: 'pdfStamp',
            text: stampText,
            pageNumbers: stampPageNums,
            position: stampPos,
          })
        }
      >
        <PdfStampVisualPreview
          file={files[0]?.file}
          lang={lang}
          text={stampText}
          pageNumbers={stampPageNums}
          position={stampPos}
          onChangePosition={setStampPos}
        />
        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('StampText', lang)}</p>
          <input
            type="text"
            value={stampText}
            onChange={(e) => setStampText(e.target.value)}
            placeholder={t('StampPlaceholder', lang)}
            className="min-h-[46px] w-full rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-4 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)]"
          />
        </div>
        <button
          type="button"
          onClick={() => setStampPageNums((v) => !v)}
          className="flex min-h-[46px] w-full items-center justify-between rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4"
        >
          <span className="text-sm font-medium text-[var(--ink)]">{t('IncludePageNumbers', lang)}</span>
          <span className="morph-switch" data-checked={stampPageNums ? 'true' : 'false'}>
            <span className="morph-switch-thumb" />
          </span>
        </button>
      </ConfigShell>
    );
  }

  if (toolId === 'BATCH_RENAME') {
    const rules: BatchRenameRules = {
      baseName: renameBase,
      prefix: renamePrefix,
      suffix: renameSuffix,
      findText: renameUseRegex ? '' : renameFind,
      replaceText: renameUseRegex ? '' : renameReplace,
      numbering: renameNumbering,
      startNumber: Math.max(0, renameStartNum),
      letterCase: renameCase,
    };

    // [Roadmap 4] Support {date}, {w}x{h} tokens + Regex Find/Replace in live preview & export
    let regexError = '';
    let compiledRegex: RegExp | null = null;
    if (renameUseRegex && renameFind.trim()) {
      try {
        compiledRegex = new RegExp(renameFind, 'g');
      } catch (err) {
        regexError = err instanceof Error ? err.message : 'Invalid regex';
      }
    }

    const usesSpecialTokens =
      /\{date\}|\{w\}x\{h\}/i.test(renameBase) ||
      /\{date\}|\{w\}x\{h\}/i.test(renamePrefix) ||
      /\{date\}|\{w\}x\{h\}/i.test(renameSuffix);
    const usesExtendedRename =
      usesSpecialTokens ||
      (renameUseRegex && Boolean(renameFind.trim())) ||
      Boolean(prefs?.autoStripExifOnExport);

    const previewList = (() => {
      const baseList = computeBatchRenamedNames(files, rules);
      if (!usesSpecialTokens && !(renameUseRegex && compiledRegex)) return baseList;
      const used = new Set<string>();
      return files.map((file, idx) => {
        const meta = renameMetaById[file.id] ?? {
          date: formatDateIso(file.file.lastModified || Date.now()),
          dims: '',
        };
        const expandTokens = (s: string) =>
          s
            .replace(/\{date\}/gi, meta.date)
            .replace(/\{w\}x\{h\}/gi, meta.dims || '');
        const singleRule: BatchRenameRules = {
          baseName: expandTokens(renameBase),
          prefix: expandTokens(renamePrefix),
          suffix: expandTokens(renameSuffix),
          findText: renameUseRegex ? '' : renameFind,
          replaceText: renameUseRegex ? '' : renameReplace,
          numbering: renameNumbering,
          startNumber: Math.max(0, renameStartNum) + idx,
          letterCase: renameCase,
        };
        const computed = computeBatchRenamedNames([file], singleRule)[0];
        let stem = computed.newBaseName;
        if (renameUseRegex && compiledRegex) {
          stem = stem.replace(compiledRegex, renameReplace);
        }
        stem = sanitizeOutputStem(stem, file.baseName);
        const extPart = file.ext ? `.${file.ext}` : '';
        let candidate = `${stem}${extPart}`;
        let dedupe = 2;
        while (used.has(candidate.toLowerCase())) {
          candidate = `${stem}_${dedupe}${extPart}`;
          dedupe++;
        }
        used.add(candidate.toLowerCase());
        return {
          id: file.id,
          oldName: file.name,
          newName: candidate,
          newBaseName: stem,
        };
      });
    })();

    const changedCount = previewList.filter((item) => item.oldName !== item.newName).length;
    const advancedActiveCount =
      (renamePrefix.trim() ? 1 : 0) +
      (renameSuffix.trim() ? 1 : 0) +
      (renameFind ? 1 : 0) +
      (renameUseRegex ? 1 : 0);
    const hasAnyRule =
      Boolean(renameBase.trim()) ||
      advancedActiveCount > 0 ||
      renameNumbering !== (files.length > 1) ||
      renameStartNum !== 1 ||
      renameCase !== 'keep';
    const visiblePreview = renameShowAllPreview ? previewList : previewList.slice(0, 3);
    const hiddenPreviewCount = Math.max(0, previewList.length - visiblePreview.length);
    const caseOptions: Array<{value: BatchRenameRules['letterCase']; label: string; sample: string}> = [
      {value: 'keep', label: t('CaseKeep', lang), sample: 'Aa'},
      {value: 'lower', label: t('CaseLower', lang), sample: 'aa'},
      {value: 'upper', label: t('CaseUpper', lang), sample: 'AA'},
      {value: 'slug', label: t('CaseLowerSlug', lang), sample: 'a-b'},
    ];

    const resetRenameRules = () => {
      setRenameBase('');
      setRenamePrefix('');
      setRenameSuffix('');
      setRenameFind('');
      setRenameReplace('');
      setRenameUseRegex(false);
      setRenameNumbering(files.length > 1);
      setRenameStartNum(1);
      setRenameCase('keep');
    };

    const handleBatchRenameExport = () => {
      if (!usesExtendedRename || !onCommitCustomOutputs) {
        onExport({kind: 'batchRename', rules});
        return;
      }
      void (async () => {
        onSetCustomBusy?.({
          label: lang === 'tr' ? 'Dosyalar adlandırılıyor...' : 'Renaming files...',
          pct: 12,
        });
        try {
          const outputs: Array<{name: string; blob: Blob; mime?: string}> = [];
          for (let i = 0; i < files.length; i++) {
            const f = files[i];
            const nextName = previewList[i]?.newName || f.name;
            onSetCustomBusy?.({
              label: `${i + 1}/${files.length} · ${nextName}`,
              pct: Math.round(((i + 0.5) / files.length) * 85) + 10,
            });
            let outBlob: Blob = f.file;
            if (prefs?.autoStripExifOnExport && f.kind === 'image') {
              try {
                const fmt = ['png', 'webp'].includes(f.ext.toLowerCase()) ? f.ext.toLowerCase() : 'jpg';
                outBlob = await convertImageBlob(f.file, fmt, 95);
              } catch {
                outBlob = f.file;
              }
            }
            outputs.push({
              name: nextName,
              blob: outBlob,
              mime: outBlob.type || f.mime || 'application/octet-stream',
            });
          }
          const notice = prefs?.autoStripExifOnExport
            ? lang === 'tr'
              ? 'Otomatik EXIF/GPS temizliği görsellere uygulandı.'
              : 'Auto EXIF/GPS stripping applied to images.'
            : undefined;
          await onCommitCustomOutputs(t('ToolBatchRename', lang), outputs, notice);
        } catch (err) {
          onCustomError?.(
            err instanceof Error
              ? err.message
              : lang === 'tr'
                ? 'Toplu adlandırma başarısız oldu.'
                : 'Batch rename failed.'
          );
        } finally {
          onSetCustomBusy?.(null);
        }
      })();
    };

    return (
      <ConfigShell
        title={
          files.length === 1
            ? lang === 'tr'
              ? 'Yeniden Adlandır'
              : 'Rename File'
            : t('ToolBatchRename', lang)
        }
        subtitle={`${files.length} ${t('FilesCount', lang)}`}
        lang={lang}
        exportDisabled={Boolean(regexError)}
        onBack={onBack}
        onExport={handleBatchRenameExport}
      >
        {/* 1. Live Preview pinned at top — immediately visible, never buried under export bar */}
        <div className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="text-xs font-bold tracking-tight text-[var(--ink)]">
                {lang === 'tr' ? 'Canlı Önizleme' : 'Live Preview'}
              </span>
              <span
                className={`rounded-lg px-2 py-0.5 text-[10px] font-bold ${
                  changedCount > 0
                    ? 'bg-[var(--accent)]/15 text-[var(--accent-text)]'
                    : 'bg-[var(--inset)] text-[var(--muted)]'
                }`}
              >
                {changedCount > 0
                  ? lang === 'tr'
                    ? `${changedCount} değişecek`
                    : `${changedCount} changed`
                  : lang === 'tr'
                    ? 'Aynı'
                    : 'Unchanged'}
              </span>
            </div>
            {hasAnyRule && (
              <button
                type="button"
                onClick={resetRenameRules}
                className="flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1 text-[11px] font-semibold text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)] active:scale-95"
              >
                <RotateCcw className="h-3 w-3" />
                <span>{lang === 'tr' ? 'Sıfırla' : 'Reset'}</span>
              </button>
            )}
          </div>

          <div className="divide-y divide-[var(--line)]/70 rounded-2xl border border-[var(--line)]/80 bg-[var(--inset)]/70">
            {visiblePreview.map((item, idx) => {
              const changed = item.oldName !== item.newName;
              return (
                <div key={item.id} className="space-y-0.5 px-3 py-2 text-xs">
                  <div className="flex min-w-0 items-center gap-1.5">
                    {files.length > 1 && (
                      <span className="font-mono-num shrink-0 text-[10px] font-bold text-[var(--muted)]">
                        {idx + 1}.
                      </span>
                    )}
                    <span
                      className={`truncate text-[11px] text-[var(--muted)] ${
                        changed ? 'line-through opacity-75' : ''
                      }`}
                    >
                      {item.oldName}
                    </span>
                  </div>
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="shrink-0 text-[11px] font-bold text-[var(--accent-text)]">→</span>
                    <span
                      className={`font-mono-num truncate text-xs font-semibold ${
                        changed ? 'text-[var(--ink)]' : 'text-[var(--muted)]'
                      }`}
                    >
                      {item.newName}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {previewList.length > 3 && (
            <button
              type="button"
              onClick={() => setRenameShowAllPreview((v) => !v)}
              className="mt-2 flex w-full items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-semibold text-[var(--accent-text)] hover:bg-[var(--inset)]"
            >
              <span>
                {renameShowAllPreview
                  ? lang === 'tr'
                    ? 'Daha az göster'
                    : 'Show less'
                  : lang === 'tr'
                    ? `Tüm dosyaları gör (+${hiddenPreviewCount})`
                    : `Show all files (+${hiddenPreviewCount})`}
              </span>
            </button>
          )}
        </div>

        {/* 2. Primary Naming & Format Card */}
        <div className="space-y-4 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <div>
            <div className="mb-1.5 flex items-baseline justify-between gap-2">
              <label
                htmlFor="morph-rename-base"
                className="text-xs font-bold text-[var(--ink)]"
              >
                {lang === 'tr' ? 'Yeni Ad' : 'New Name'}
              </label>
              <span className="text-[11px] text-[var(--muted)]">
                {lang === 'tr' ? 'Boş = orijinal ad' : 'Empty = keep original'}
              </span>
            </div>
            <div className="relative">
              <input
                id="morph-rename-base"
                type="text"
                value={renameBase}
                onChange={(e) => setRenameBase(e.target.value)}
                placeholder={files[0]?.baseName || (lang === 'tr' ? 'tatil-2026' : 'vacation-2026')}
                className="min-h-[46px] w-full rounded-2xl border border-[var(--line)] bg-[var(--inset)] pl-4 pr-12 text-sm text-[var(--ink)] outline-none transition-colors focus:border-[var(--accent)]"
              />
              {renameBase && (
                <button
                  type="button"
                  onClick={() => setRenameBase('')}
                  aria-label={lang === 'tr' ? 'Temizle' : 'Clear'}
                  className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-xl text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--ink)]"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            {/* [Roadmap 4] Dynamic EXIF {date} & {w}x{h} token chips */}
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-[10.5px] font-semibold text-[var(--muted)]">
                {lang === 'tr' ? 'Etiket ekle:' : 'Insert token:'}
              </span>
              <button
                type="button"
                onClick={() => setRenameBase((v) => `${v}${v && !v.endsWith('_') && !v.endsWith('-') ? '_' : ''}{date}`)}
                className="font-mono-num rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2 py-1 text-[10.5px] font-bold text-[var(--accent-text)] hover:border-[var(--accent)]"
              >
                + {'{date}'}
              </button>
              {files.some((f) => f.kind === 'image') && (
                <button
                  type="button"
                  onClick={() => setRenameBase((v) => `${v}${v && !v.endsWith('_') && !v.endsWith('-') ? '_' : ''}{w}x{h}`)}
                  className="font-mono-num rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2 py-1 text-[10.5px] font-bold text-[var(--accent-text)] hover:border-[var(--accent)]"
                >
                  + {'{w}x{h}'}
                </button>
              )}
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <p className="text-xs font-bold text-[var(--ink)]">{t('RenameCaseLabel', lang)}</p>
              <span className="text-[11px] font-medium text-[var(--accent-text)]">
                {caseOptions.find((o) => o.value === renameCase)?.label}
              </span>
            </div>
            <div
              className="grid grid-cols-4 gap-1 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-1"
              role="radiogroup"
              aria-label={t('RenameCaseLabel', lang)}
            >
              {caseOptions.map((opt) => {
                const active = renameCase === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    aria-label={opt.label}
                    title={opt.label}
                    onClick={() => setRenameCase(opt.value)}
                    className={`font-mono-num flex min-h-[40px] items-center justify-center rounded-xl border text-xs font-bold transition-all active:scale-[0.97] ${
                      active
                        ? 'border-[var(--accent)]/60 bg-[var(--surface)] text-[var(--accent-text)] shadow-sm'
                        : 'border-transparent bg-transparent text-[var(--muted)] hover:bg-[var(--surface)]/45 hover:text-[var(--ink)]'
                    }`}
                  >
                    {opt.sample}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-[var(--line)]/70 pt-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[var(--ink)]">
                  {lang === 'tr' ? 'Sıra Numarası Ekle' : 'Add Sequence Number'}
                </p>
                <p className="text-[11px] text-[var(--muted)]">
                  {lang === 'tr'
                    ? `Dosya sonuna _${String(renameStartNum).padStart(2, '0')} ekler`
                    : `Appends _${String(renameStartNum).padStart(2, '0')} to each file`}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={renameNumbering}
                aria-label={t('RenameNumberingLabel', lang)}
                onClick={() => setRenameNumbering((v) => !v)}
                className="morph-switch shrink-0"
                data-checked={renameNumbering ? 'true' : 'false'}
              >
                <span className="morph-switch-thumb" />
              </button>
            </div>

            {renameNumbering && (
              <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2">
                <span className="text-xs font-semibold text-[var(--muted)]">
                  {lang === 'tr' ? 'Başlangıç' : 'Start From'}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setRenameStartNum((n) => Math.max(0, n - 1))}
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-sm font-bold text-[var(--ink)] active:scale-95"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    min={0}
                    max={9999}
                    value={renameStartNum}
                    onChange={(e) => setRenameStartNum(Math.max(0, parseInt(e.target.value, 10) || 0))}
                    className="font-mono-num h-10 w-14 rounded-xl border border-[var(--line)] bg-[var(--surface)] text-center text-xs font-bold text-[var(--ink)] outline-none focus:border-[var(--accent)] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                  <button
                    type="button"
                    onClick={() => setRenameStartNum((n) => Math.min(9999, n + 1))}
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-sm font-bold text-[var(--ink)] active:scale-95"
                  >
                    +
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 3. Collapsible Advanced Card — Prefix/Suffix & Find/Replace */}
        <div className="overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)]">
          <button
            type="button"
            onClick={() => setRenameAdvancedOpen((v) => !v)}
            aria-expanded={renameAdvancedOpen}
            className="flex min-h-[52px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--inset)]/50"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-[var(--ink)]">
                  {lang === 'tr' ? 'Ekler & Bul-Değiştir' : 'Affixes & Find-Replace'}
                </span>
                {advancedActiveCount > 0 && (
                  <span className="rounded-lg bg-[var(--accent)]/15 px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-text)]">
                    {advancedActiveCount}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[var(--muted)]">
                {lang === 'tr'
                  ? 'İsteğe bağlı ön ek, son ek veya metin değiştirme'
                  : 'Optional prefix, suffix, or text replacement'}
              </p>
            </div>
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-[var(--muted)] transition-transform duration-200 ${
                renameAdvancedOpen ? 'rotate-180 text-[var(--accent-text)]' : ''
              }`}
            />
          </button>

          {renameAdvancedOpen && (
            <div className="space-y-3 border-t border-[var(--line)]/70 px-4 pb-4 pt-3.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <p className="mb-1.5 text-xs font-semibold text-[var(--muted)]">
                    {t('RenamePrefixLabel', lang)}
                  </p>
                  <input
                    type="text"
                    value={renamePrefix}
                    onChange={(e) => setRenamePrefix(e.target.value)}
                    placeholder="morph-"
                    className="min-h-[42px] w-full rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                  />
                </div>
                <div>
                  <p className="mb-1.5 text-xs font-semibold text-[var(--muted)]">
                    {t('RenameSuffixLabel', lang)}
                  </p>
                  <input
                    type="text"
                    value={renameSuffix}
                    onChange={(e) => setRenameSuffix(e.target.value)}
                    placeholder="-hd"
                    className="min-h-[42px] w-full rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <p className="mb-1.5 text-xs font-semibold text-[var(--muted)]">
                    {t('RenameFindLabel', lang)}
                  </p>
                  <input
                    type="text"
                    value={renameFind}
                    onChange={(e) => setRenameFind(e.target.value)}
                    placeholder={renameUseRegex ? 'IMG_(\\d+)' : 'IMG_'}
                    className="min-h-[42px] w-full rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                  />
                </div>
                <div>
                  <p className="mb-1.5 text-xs font-semibold text-[var(--muted)]">
                    {t('RenameReplaceLabel', lang)}
                  </p>
                  <input
                    type="text"
                    value={renameReplace}
                    onChange={(e) => setRenameReplace(e.target.value)}
                    placeholder={renameUseRegex ? 'foto_$1' : lang === 'tr' ? 'foto-' : 'photo-'}
                    className="min-h-[42px] w-full rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                  />
                </div>
              </div>

              {/* [Roadmap 4] Regex Find/Replace toggle + syntax error indicator */}
              <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--ink)]">
                    {lang === 'tr' ? 'Regex (Düzenli İfade) Kullan' : 'Use Regular Expression (Regex)'}
                  </p>
                  <p className="text-[10.5px] text-[var(--muted)]">
                    {lang === 'tr' ? 'Örn: (\\d+) → $1 gruplarıyla değiştir' : 'E.g. (\\d+) → $1 capture groups'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={renameUseRegex}
                  onClick={() => setRenameUseRegex((v) => !v)}
                  className="morph-switch shrink-0"
                  data-checked={renameUseRegex ? 'true' : 'false'}
                >
                  <span className="morph-switch-thumb" />
                </button>
              </div>
              {regexError && (
                <p className="break-normal text-[11px] font-semibold text-[var(--danger)]">
                  {lang === 'tr' ? `Geçersiz Regex: ${regexError}` : `Invalid Regex: ${regexError}`}
                </p>
              )}
            </div>
          )}
        </div>
      </ConfigShell>
    );
  }

  if (toolId === 'FILE_HASH_INFO') {
    const normalizedExpected = normalizeSha256Input(hashExpectedInput);
    const hasInput = normalizedExpected.length > 0;
    const isHexChars = /^[0-9a-f]*$/.test(normalizedExpected);
    const isValidExpected = /^[0-9a-f]{64}$/.test(normalizedExpected);

    const handlePasteHash = async () => {
      try {
        const clip = await navigator.clipboard.readText();
        if (clip.trim()) setHashExpectedInput(clip.trim());
      } catch {
        // Clipboard permission unavailable; user can paste directly into input
      }
    };

    const handleCopyHash = async (key: string, value: string) => {
      try {
        await navigator.clipboard.writeText(value);
      } catch {
        const ta = document.createElement('textarea');
        ta.value = value;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      setHashCopiedKey(key);
      window.setTimeout(() => {
        setHashCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    };

    const verifiedEntries = isValidExpected
      ? files.map((f) => {
          const info = hashLiveMap[f.id];
          const sha = info?.sha256 ?? '';
          const computable = /^[0-9a-f]{64}$/i.test(sha);
          return {
            id: f.id,
            computable,
            matched: computable && sha.toLowerCase() === normalizedExpected,
          };
        })
      : [];
    const matchedCount = verifiedEntries.filter((e) => e.matched).length;
    const mismatchCount = verifiedEntries.filter((e) => e.computable && !e.matched).length;

    return (
      <ConfigShell
        title={t('ToolFileHashInfo', lang)}
        subtitle={`${files.length} ${t('FilesCount', lang)}`}
        lang={lang}
        showToolLabels={showToolLabels}
        onToggleToolLabels={onToggleToolLabels}
        onBack={onBack}
        onExport={() =>
          onExport({
            kind: 'fileHashInfo',
            format: hashReportFmt,
            expectedSha256: isValidExpected ? normalizedExpected : undefined,
          })
        }
      >
        {showToolLabels && (
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-4 text-xs text-[var(--muted)]">
            {t('ToolFileHashInfoDesc', lang)}
          </div>
        )}

        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('ReportFormatLabel', lang)}</p>
          <OptionPills
            selected={hashReportFmt}
            onSelect={(v) => setHashReportFmt(v as 'txt' | 'json')}
            options={[
              {value: 'txt', label: lang === 'tr' ? 'TXT Rapor' : 'TXT Report'},
              {value: 'json', label: lang === 'tr' ? 'JSON Veri' : 'JSON Data'},
            ]}
          />
        </div>

        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="morph-expected-sha256"
              className="break-normal text-xs font-semibold text-[var(--ink)]"
            >
              {lang === 'tr'
                ? 'Beklenen SHA-256 ile Doğrula (İsteğe Bağlı)'
                : 'Verify Expected SHA-256 (Optional)'}
            </label>
            {hasInput && (
              <span className="font-mono-num shrink-0 text-[11px] text-[var(--muted)]">
                {normalizedExpected.length}/64
              </span>
            )}
          </div>

          <div className="flex items-start gap-2">
            <textarea
              id="morph-expected-sha256"
              rows={2}
              value={hashExpectedInput}
              onChange={(e) => setHashExpectedInput(e.target.value.replace(/[\r\n]+/g, ''))}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              placeholder={lang === 'tr' ? 'SHA-256 kodunu buraya yapıştır' : 'Paste SHA-256 hash here'}
              className="font-mono-num min-h-[56px] min-w-0 flex-1 resize-none break-all rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2.5 text-xs leading-relaxed text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
            />
            <div className="flex shrink-0 flex-col gap-1.5">
              <button
                type="button"
                onClick={() => void handlePasteHash()}
                title={lang === 'tr' ? 'Panodan yapıştır' : 'Paste from clipboard'}
                aria-label={lang === 'tr' ? 'Panodan yapıştır' : 'Paste from clipboard'}
                className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
              >
                <ClipboardPaste className="h-4 w-4 text-[var(--accent-text)]" />
              </button>
              {hashExpectedInput && (
                <button
                  type="button"
                  onClick={() => setHashExpectedInput('')}
                  title={lang === 'tr' ? 'Temizle' : 'Clear'}
                  aria-label={lang === 'tr' ? 'Temizle' : 'Clear'}
                  className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] transition-colors hover:border-[var(--danger)] hover:text-[var(--danger)]"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {!hasInput ? (
            <p className="break-normal text-[11px] leading-relaxed text-[var(--muted)]">
              {lang === 'tr'
                ? 'Zorunlu değildir: boş bıraksanız da dosya SHA-256 özeti aşağıda otomatik hesaplanır.'
                : 'Not required: file SHA-256 checksums are computed automatically below even when left blank.'}
            </p>
          ) : !isHexChars ? (
            <p className="break-normal text-[11px] font-medium text-[var(--danger)]">
              {lang === 'tr'
                ? 'Geçersiz karakter: SHA-256 yalnızca 0–9 ve a–f karakterlerinden oluşmalıdır.'
                : 'Invalid character: SHA-256 must only contain hex characters (0–9, a–f).'}
            </p>
          ) : !isValidExpected ? (
            <p className="break-normal text-[11px] text-[var(--muted)]">
              {lang === 'tr'
                ? `Tam 64 karakter bekleniyor (${normalizedExpected.length}/64).`
                : `Expecting 64 hex characters (${normalizedExpected.length}/64).`}
            </p>
          ) : !hashLiveLoading ? (
            <div
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                matchedCount > 0 && mismatchCount === 0
                  ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                  : matchedCount > 0
                    ? 'border-[var(--accent)]/45 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'border-[var(--danger)]/45 bg-[var(--danger)]/10 text-[var(--danger)]'
              }`}
            >
              {matchedCount > 0 ? (
                <ShieldCheck className="h-4 w-4 shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              )}
              <span className="break-normal">
                {matchedCount > 0 && mismatchCount === 0
                  ? lang === 'tr'
                    ? 'Doğrulandı · SHA-256 birebir eşleşiyor.'
                    : 'Verified · SHA-256 matches exactly.'
                  : matchedCount > 0
                    ? lang === 'tr'
                      ? `${matchedCount} dosya eşleşti, ${mismatchCount} dosya uyuşmadı.`
                      : `${matchedCount} matched, ${mismatchCount} did not match.`
                    : lang === 'tr'
                      ? 'Uyuşmuyor · Hesaplanan SHA-256 beklenen değerle farklı.'
                      : 'Mismatch · Computed SHA-256 differs from expected value.'}
              </span>
            </div>
          ) : null}
        </div>

        <div className="divide-y divide-[var(--line)] rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
          {files.map((f, i) => {
            const info = hashLiveMap[f.id];
            const sha256 = info?.sha256 ?? '';
            const hasValidSha = /^[0-9a-f]{64}$/i.test(sha256);
            const isMatch = isValidExpected && hasValidSha && sha256.toLowerCase() === normalizedExpected;
            const isMismatch = isValidExpected && hasValidSha && sha256.toLowerCase() !== normalizedExpected;
            const copied = hashCopiedKey === f.id;
            return (
              <div key={f.id} className="space-y-2.5 px-4 py-3">
                <div className="flex items-center gap-3">
                  <span className="font-mono-num text-xs font-bold text-[var(--accent)]">{i + 1}.</span>
                  <FileThumb previewUrl={f.previewUrl} kind={f.kind} alt={f.name} sizeClass="h-9 w-9" />
                  <LongPressTruncatedText text={f.name} lang={lang} className="flex-1 truncate text-sm font-medium text-[var(--ink)]" />
                  <span className="font-mono-num shrink-0 text-xs text-[var(--muted)]">{formatBytes(f.size)}</span>
                </div>

                {hashLiveLoading && !info ? (
                  <div className="flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2 text-xs text-[var(--muted)]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
                    <span>{lang === 'tr' ? 'SHA-256 hesaplanıyor…' : 'Computing SHA-256…'}</span>
                  </div>
                ) : info ? (
                  <div className="space-y-2 rounded-xl border border-[var(--line)] bg-[var(--inset)] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[var(--muted)]">SHA-256</span>
                      {isMatch && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          {lang === 'tr' ? 'Eşleşiyor' : 'Match'}
                        </span>
                      )}
                      {isMismatch && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--danger)]">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          {lang === 'tr' ? 'Uyuşmuyor' : 'Mismatch'}
                        </span>
                      )}
                    </div>
                    <p className="font-mono-num break-all text-[11px] leading-relaxed text-[var(--ink)]">
                      {info.sha256}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-2">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="font-mono-num truncate text-[10.5px] text-[var(--muted)]">
                          SHA-1: {info.sha1}
                        </p>
                        <p className="truncate text-[10.5px] text-[var(--muted)]">
                          {info.details} · {info.mime}
                        </p>
                      </div>
                      {hasValidSha && (
                        <button
                          type="button"
                          onClick={() => void handleCopyHash(f.id, info.sha256)}
                          title={
                            copied
                              ? lang === 'tr'
                                ? 'Kopyalandı'
                                : 'Copied'
                              : lang === 'tr'
                                ? 'SHA-256 Kopyala'
                                : 'Copy SHA-256'
                          }
                          aria-label={
                            copied
                              ? lang === 'tr'
                                ? 'Kopyalandı'
                                : 'Copied'
                              : lang === 'tr'
                                ? 'SHA-256 Kopyala'
                                : 'Copy SHA-256'
                          }
                          className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
                        >
                          {copied ? (
                            <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Copy className="h-4 w-4 text-[var(--accent-text)]" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </ConfigShell>
    );
  }

  if (toolId === 'OCR_TEXT') {
    const isPdfOcr = files.some((f) => f.kind === 'pdf');
    const ocrLangOptions: Array<{value: ExtendedOcrLang; label: string}> = [
      {value: 'tur+eng', label: 'TR + EN'},
      {value: 'tur', label: 'Türkçe'},
      {value: 'eng', label: 'English'},
      {value: 'deu', label: 'Deutsch'},
      {value: 'fra', label: 'Français'},
      {value: 'spa', label: 'Español'},
      {value: 'ara', label: 'العربية'},
      {value: 'rus', label: 'Русский'},
    ];

    // [Roadmap 2 #19] Fix Multi-Image OCR (loop over ALL selected files!) + Scanned PDF -> OCR Text / Searchable PDF
    const runLiveOcr = async () => {
      if (ocrRunning || files.length === 0) return;
      setOcrRunning(true);
      setOcrError('');
      setOcrProgress(5);
      setOcrStatusLabel('');
      try {
        if (isPdfOcr) {
          const allTextParts: string[] = [];
          for (let idx = 0; idx < files.length; idx++) {
            const f = files[idx];
            if (f.kind !== 'pdf') continue;
            const res = await runPdfOcrEngine(f.file, ocrLang, 'txt', (pct, pageTag) => {
              const overall = Math.round(((idx + pct / 100) / files.length) * 100);
              setOcrProgress(Math.max(5, Math.min(99, overall)));
              setOcrStatusLabel(`${f.name} · ${pageTag}`);
            });
            allTextParts.push(files.length > 1 ? `=== ${idx + 1}. ${f.name} ===\n${res.text}` : res.text);
          }
          setOcrText(allTextParts.join('\n\n'));
          setOcrProgress(100);
        } else {
          const Tesseract = await import('tesseract.js');
          const chunks: string[] = [];
          for (let idx = 0; idx < files.length; idx++) {
            const f = files[idx];
            setOcrStatusLabel(`${idx + 1}/${files.length} · ${f.name}`);
            const res = await Tesseract.recognize(
              ocrPreprocess ? await preprocessImageForOcr(f.file) : f.file,
              ocrLang,
              {
                logger: (m) => {
                  if (typeof m.progress === 'number') {
                    const overall = Math.round(((idx + m.progress) / files.length) * 100);
                    setOcrProgress(Math.max(5, Math.min(99, overall)));
                  }
                },
              }
            );
            const extracted = (res.data?.text || '').trim();
            chunks.push(
              files.length > 1
                ? `=== ${idx + 1}. ${f.name} ===\n${extracted || (lang === 'tr' ? '(Metin bulunamadı)' : '(No text found)')}`
                : extracted
            );
          }
          setOcrText(chunks.join('\n\n'));
          setOcrProgress(100);
        }
      } catch (err) {
        setOcrError(
          err instanceof Error
            ? err.message
            : lang === 'tr'
              ? 'Metin okuma başlatılamadı (çevrimdışıysa dil paketi indirilmemiş olabilir).'
              : 'Could not run OCR (if offline, the language pack may not be cached yet).'
        );
      } finally {
        setOcrRunning(false);
        setOcrStatusLabel('');
      }
    };

    const handleOcrExport = () => {
      if (isPdfOcr && onCommitCustomOutputs) {
        void (async () => {
          const title =
            ocrPdfOutputMode === 'searchable_pdf'
              ? lang === 'tr'
                ? 'Aranabilir PDF (OCR)'
                : 'Searchable PDF (OCR)'
              : lang === 'tr'
                ? 'PDF OCR Metni'
                : 'PDF OCR Text';
          onSetCustomBusy?.({
            label: lang === 'tr' ? 'PDF OCR işleniyor...' : 'Running PDF OCR...',
            pct: 5,
          });
          try {
            const outputs: Array<{name: string; blob: Blob; mime?: string}> = [];
            let truncatedNotice = '';
            for (let idx = 0; idx < files.length; idx++) {
              const f = files[idx];
              if (f.kind !== 'pdf') continue;
              const res = await runPdfOcrEngine(f.file, ocrLang, ocrPdfOutputMode, (pct, pageTag) => {
                const overall = Math.round(((idx + pct / 100) / files.length) * 95) + 4;
                onSetCustomBusy?.({
                  label: `${f.name} (${pageTag})`,
                  pct: Math.min(99, overall),
                });
              });
              if (res.pageCount > res.processedPages) {
                truncatedNotice =
                  lang === 'tr'
                    ? `Bellek koruması için ilk ${res.processedPages}/${res.pageCount} sayfa OCR işlendi.`
                    : `First ${res.processedPages}/${res.pageCount} pages processed for memory safety.`;
              }
              if (ocrPdfOutputMode === 'searchable_pdf' && res.pdfBlob) {
                outputs.push({
                  name: applyFilenameTemplate(f.baseName, 'searchable', 'pdf', prefs?.defaultFilenameTemplate),
                  blob: res.pdfBlob,
                  mime: 'application/pdf',
                });
              } else {
                outputs.push({
                  name: applyFilenameTemplate(f.baseName, 'ocr', 'txt', prefs?.defaultFilenameTemplate),
                  blob: new Blob([res.text], {type: 'text/plain;charset=utf-8'}),
                  mime: 'text/plain;charset=utf-8',
                });
              }
            }
            await onCommitCustomOutputs(title, outputs, truncatedNotice || undefined);
          } catch (err) {
            setOcrError(
              err instanceof Error
                ? err.message
                : lang === 'tr'
                  ? 'PDF OCR başarısız oldu.'
                  : 'PDF OCR failed.'
            );
          } finally {
            onSetCustomBusy?.(null);
          }
        })();
        return;
      }

      // Multi-image OCR or extra languages (deu/fra/spa/ara/rus) or custom filename template
      const needsCustomOcrRun =
        files.length > 1 ||
        !['tur+eng', 'tur', 'eng'].includes(ocrLang) ||
        Boolean(ocrText.trim()) ||
        Boolean(prefs?.defaultFilenameTemplate && prefs.defaultFilenameTemplate !== '{name}_{tool}');

      if (needsCustomOcrRun && onCommitCustomOutputs) {
        void (async () => {
          onSetCustomBusy?.({
            label: lang === 'tr' ? 'Görseller okunuyor...' : 'Reading images...',
            pct: 8,
          });
          try {
            let finalText = ocrText.trim();
            if (!finalText) {
              const Tesseract = await import('tesseract.js');
              const chunks: string[] = [];
              for (let idx = 0; idx < files.length; idx++) {
                const f = files[idx];
                const res = await Tesseract.recognize(
                  ocrPreprocess ? await preprocessImageForOcr(f.file) : f.file,
                  ocrLang,
                  {
                    logger: (m) => {
                      if (typeof m.progress === 'number') {
                        const overall = Math.round(((idx + m.progress) / files.length) * 92) + 5;
                        onSetCustomBusy?.({
                          label: `${idx + 1}/${files.length} · ${f.name}`,
                          pct: Math.min(99, overall),
                        });
                      }
                    },
                  }
                );
                const txt = (res.data?.text || '').trim();
                chunks.push(files.length > 1 ? `=== ${idx + 1}. ${f.name} ===\n${txt}` : txt);
              }
              finalText = chunks.join('\n\n');
              setOcrText(finalText);
            }
            const base = files.length === 1 ? files[0].baseName : `${files[0].baseName}_${files.length}files`;
            const outName = applyFilenameTemplate(base, 'ocr', 'txt', prefs?.defaultFilenameTemplate);
            await onCommitCustomOutputs(t('ToolOcrText', lang), [
              {
                name: outName,
                blob: new Blob([finalText], {type: 'text/plain;charset=utf-8'}),
                mime: 'text/plain;charset=utf-8',
              },
            ]);
          } catch (err) {
            setOcrError(
              err instanceof Error
                ? err.message
                : lang === 'tr'
                  ? 'Metin okuma başarısız oldu.'
                  : 'OCR failed.'
            );
          } finally {
            onSetCustomBusy?.(null);
          }
        })();
        return;
      }

      onExport({
        kind: 'ocrText',
        ocrLang: ocrLang as 'tur+eng' | 'tur' | 'eng',
        precomputedText: files.length === 1 && ocrText.trim() ? ocrText : undefined,
        ocrPreprocess,
      });
    };

    return (
      <ConfigShell
        title={t('ToolOcrText', lang)}
        subtitle={`${files.length} ${t('FilesCount', lang)}`}
        lang={lang}
        exportLabel={
          isPdfOcr && ocrPdfOutputMode === 'searchable_pdf'
            ? lang === 'tr'
              ? 'Aranabilir PDF Oluştur'
              : 'Create Searchable PDF'
            : lang === 'tr'
              ? 'TXT Olarak Dışa Aktar'
              : 'Export as TXT'
        }
        showToolLabels={showToolLabels}
        onToggleToolLabels={onToggleToolLabels}
        onBack={onBack}
        pdfFile={isPdfOcr ? files.find((f) => f.kind === 'pdf') ?? null : null}
        onExport={handleOcrExport}
      >
        {showToolLabels && (
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-4 text-xs text-[var(--muted)]">
            {t('ToolOcrTextDesc', lang)}
          </div>
        )}

        {/* [Roadmap 2 #19] Offline language pack warning banner */}
        <div
          className={`flex items-start gap-2 rounded-2xl border px-3.5 py-2.5 text-xs ${
            isOffline
              ? 'border-amber-500/45 bg-amber-500/12 text-amber-700 dark:text-amber-300'
              : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
          }`}
        >
          {isOffline ? (
            <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
          ) : (
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-text)]" />
          )}
          <span className="break-normal leading-relaxed">
            {isOffline
              ? lang === 'tr'
                ? 'Çevrimdışısınız: seçili OCR dil paketi daha önce cihazda önbelleğe alınmadıysa indirme başarısız olabilir.'
                : 'You are offline: OCR requires the selected language pack to have been cached once while online.'
              : lang === 'tr'
                ? 'Seçilen dil paketi ilk kullanımda bir kez cihaz önbelleğine indirilir; ardından çevrimdışı çalışır.'
                : 'The selected language pack downloads once on first use, then runs offline from device cache.'}
          </span>
        </div>

        {isPdfOcr && (
          <div>
            <p className="mb-2 text-xs font-semibold text-[var(--muted)]">
              {lang === 'tr' ? 'PDF Çıktı Modu' : 'PDF Output Mode'}
            </p>
            <OptionPills
              selected={ocrPdfOutputMode}
              onSelect={(v) => setOcrPdfOutputMode(v as 'txt' | 'searchable_pdf')}
              options={[
                {
                  value: 'searchable_pdf',
                  label: lang === 'tr' ? 'Aranabilir PDF (Searchable)' : 'Searchable PDF',
                },
                {
                  value: 'txt',
                  label: lang === 'tr' ? 'Yalnızca Metin (.txt)' : 'Plain Text (.txt)',
                },
              ]}
            />
          </div>
        )}

        {!isPdfOcr && files.length === 1 && files[0]?.previewUrl && (
          <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-2.5">
            <img
              src={files[0].previewUrl}
              alt={files[0].name}
              className="mx-auto max-h-52 rounded-xl object-contain"
            />
          </div>
        )}

        {!isPdfOcr && files.length > 1 && (
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
            <p className="mb-2 text-[11px] font-bold text-[var(--ink)]">
              {lang === 'tr'
                ? `Toplu OCR: Seçili ${files.length} görselin tamamı sırayla okunacak`
                : `Batch OCR: All ${files.length} selected images will be recognized in sequence`}
            </p>
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {files.slice(0, 8).map((f) => (
                <FileThumb key={f.id} previewUrl={f.previewUrl} kind={f.kind} alt={f.name} sizeClass="h-12 w-12" />
              ))}
              {files.length > 8 && (
                <span className="font-mono-num flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-xs font-bold text-[var(--muted)]">
                  +{files.length - 8}
                </span>
              )}
            </div>
          </div>
        )}

        <div>
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">
            {lang === 'tr' ? 'Metin Dili' : 'Recognition Language'}
          </p>
          <OptionPills
            selected={ocrLang}
            onSelect={(v) => setOcrLang(v as ExtendedOcrLang)}
            options={ocrLangOptions}
          />
        </div>

        {!isPdfOcr && (
          <button
            type="button"
            onClick={() => setOcrPreprocess((v) => !v)}
            className="flex min-h-[46px] w-full items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4"
          >
            <div className="min-w-0 text-left">
              <span className="block text-sm font-medium text-[var(--ink)]">
                {lang === 'tr' ? 'Belge Ön-İşleme (Gölgeli Foto)' : 'Document Pre-Process (Shadowed Photo)'}
              </span>
              <span className="block text-[11px] text-[var(--muted)]">
                {lang === 'tr'
                  ? 'Otsu eşikleme ile gölgeli/düşük kontrastlı belge fotoğraflarını netleştirir'
                  : 'Otsu thresholding sharpens shadowed or low-contrast document photos'}
              </span>
            </div>
            <span className="morph-switch shrink-0" data-checked={ocrPreprocess ? 'true' : 'false'}>
              <span className="morph-switch-thumb" />
            </span>
          </button>
        )}

        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={ocrRunning}
              onClick={() => void runLiveOcr()}
              className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-[var(--accent)]/55 bg-[var(--accent)]/12 px-4 text-xs font-bold text-[var(--accent-text)] transition-colors hover:border-[var(--accent)] disabled:opacity-60"
            >
              {ocrRunning ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ScanText className="h-4 w-4" />
              )}
              <span>
                {ocrRunning
                  ? lang === 'tr'
                    ? `Okunuyor… %${ocrProgress}${ocrStatusLabel ? ` (${ocrStatusLabel})` : ''}`
                    : `Reading… ${ocrProgress}%${ocrStatusLabel ? ` (${ocrStatusLabel})` : ''}`
                  : files.length > 1
                    ? lang === 'tr'
                      ? `Tümünü Şimdi Oku (${files.length})`
                      : `Extract All Now (${files.length})`
                    : lang === 'tr'
                      ? 'Metni Şimdi Oku'
                      : 'Extract Text Now'}
              </span>
            </button>
            {ocrText && (
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(ocrText).catch(() => {});
                  setOcrCopied(true);
                  window.setTimeout(() => setOcrCopied(false), 1800);
                }}
                aria-label={lang === 'tr' ? 'Metni Kopyala' : 'Copy Text'}
                title={lang === 'tr' ? 'Metni Kopyala' : 'Copy Text'}
                className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
              >
                {ocrCopied ? (
                  <Check className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                ) : (
                  <Copy className="h-4 w-4 text-[var(--accent-text)]" />
                )}
              </button>
            )}
          </div>

          {ocrRunning && (
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--inset)]">
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-all duration-200"
                style={{width: `${ocrProgress}%`}}
              />
            </div>
          )}

          {ocrError && (
            <p className="break-normal text-xs font-medium text-[var(--danger)]">{ocrError}</p>
          )}

          <textarea
            rows={7}
            value={ocrText}
            onChange={(e) => setOcrText(e.target.value)}
            placeholder={
              lang === 'tr'
                ? 'Çıkarılan metin burada görünür. Dilersen düzenleyip kopyalayabilir veya dışa aktarabilirsin.'
                : 'Extracted text appears here. You can edit, copy, or export.'
            }
            className="w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] p-3 text-xs leading-relaxed text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
          />
        </div>
      </ConfigShell>
    );
  }

  if (toolId === 'FILE_ENCRYPT') {
    const passTooShort = cryptoPassword.length > 0 && cryptoPassword.length < 6;
    const passMismatch = cryptoConfirm.length > 0 && cryptoPassword !== cryptoConfirm;
    const canEncrypt = cryptoPassword.length >= 6 && cryptoPassword === cryptoConfirm;

    return (
      <ConfigShell
        title={t('ToolFileEncrypt', lang)}
        subtitle={`${files.length} ${t('FilesCount', lang)}`}
        lang={lang}
        exportLabel={lang === 'tr' ? 'Şifrele (.morphlock)' : 'Encrypt (.morphlock)'}
        exportDisabled={!canEncrypt}
        showToolLabels={showToolLabels}
        onToggleToolLabels={onToggleToolLabels}
        onBack={onBack}
        onExport={() => onExport({kind: 'fileEncrypt', password: cryptoPassword})}
      >
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-text)]" />
            <p className="break-normal text-xs leading-relaxed text-[var(--muted)]">
              {lang === 'tr'
                ? 'Dosyalar cihazında PBKDF2-SHA256 + AES-256-GCM ile şifrelenir. Parolayı unutursan dosya kurtarılamaz.'
                : 'Files are encrypted locally with PBKDF2-SHA256 + AES-256-GCM. Forgotten passwords cannot be recovered.'}
            </p>
          </div>

          <div className="space-y-2.5">
            <div>
              <label htmlFor="morph-enc-pass" className="mb-1.5 block text-xs font-semibold text-[var(--ink)]">
                {lang === 'tr' ? 'Parola' : 'Password'}
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="morph-enc-pass"
                  type={cryptoShowPass ? 'text' : 'password'}
                  value={cryptoPassword}
                  onChange={(e) => setCryptoPassword(e.target.value)}
                  placeholder={lang === 'tr' ? 'En az 6 karakter' : 'At least 6 characters'}
                  className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="button"
                  onClick={() => setCryptoShowPass((v) => !v)}
                  aria-label={cryptoShowPass ? (lang === 'tr' ? 'Gizle' : 'Hide') : lang === 'tr' ? 'Göster' : 'Show'}
                  className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--ink)]"
                >
                  {cryptoShowPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="morph-enc-confirm" className="mb-1.5 block text-xs font-semibold text-[var(--ink)]">
                {lang === 'tr' ? 'Parolayı Doğrula' : 'Confirm Password'}
              </label>
              <input
                id="morph-enc-confirm"
                type={cryptoShowPass ? 'text' : 'password'}
                value={cryptoConfirm}
                onChange={(e) => setCryptoConfirm(e.target.value)}
                placeholder={lang === 'tr' ? 'Parolayı tekrar gir' : 'Re-enter password'}
                className="min-h-[44px] w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>

          {passTooShort && (
            <p className="break-normal text-xs font-medium text-[var(--danger)]">
              {lang === 'tr' ? 'Parola en az 6 karakter olmalıdır.' : 'Password must be at least 6 characters.'}
            </p>
          )}
          {passMismatch && (
            <p className="break-normal text-xs font-medium text-[var(--danger)]">
              {lang === 'tr' ? 'Parolalar birbiriyle eşleşmiyor.' : 'Passwords do not match.'}
            </p>
          )}
        </div>

        <div className="divide-y divide-[var(--line)] rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
          {files.map((f) => (
            <div key={f.id} className="flex items-center gap-3 px-4 py-2.5">
              <FileThumb previewUrl={f.previewUrl} kind={f.kind} alt={f.name} sizeClass="h-9 w-9" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-[var(--ink)]">{f.name}</p>
                <p className="font-mono-num truncate text-[11px] text-[var(--muted)]">
                  → {f.name}.morphlock
                </p>
              </div>
            </div>
          ))}
        </div>
      </ConfigShell>
    );
  }

  if (toolId === 'FILE_DECRYPT') {
    const canDecrypt = cryptoPassword.length >= 1;
    return (
      <ConfigShell
        title={t('ToolFileDecrypt', lang)}
        subtitle={`${files.length} ${t('FilesCount', lang)}`}
        lang={lang}
        exportLabel={lang === 'tr' ? 'Kilidi Aç ve Çıkar' : 'Unlock & Restore'}
        exportDisabled={!canDecrypt}
        showToolLabels={showToolLabels}
        onToggleToolLabels={onToggleToolLabels}
        onBack={onBack}
        onExport={() => onExport({kind: 'fileDecrypt', password: cryptoPassword})}
      >
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            <Unlock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-text)]" />
            <p className="break-normal text-xs leading-relaxed text-[var(--muted)]">
              {lang === 'tr'
                ? 'Şifreleme sırasında belirlediğin parolayı gir. Orijinal dosya adı ve içeriği cihazında geri açılır.'
                : 'Enter the password used to lock this .morphlock file to restore its original filename and content.'}
            </p>
          </div>
          <div>
            <label htmlFor="morph-dec-pass" className="mb-1.5 block text-xs font-semibold text-[var(--ink)]">
              {lang === 'tr' ? 'Parola' : 'Password'}
            </label>
            <div className="flex items-center gap-2">
              <input
                id="morph-dec-pass"
                type={cryptoShowPass ? 'text' : 'password'}
                value={cryptoPassword}
                onChange={(e) => setCryptoPassword(e.target.value)}
                placeholder={lang === 'tr' ? 'Kasayı açmak için parolayı gir' : 'Enter vault password'}
                className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)]"
              />
              <button
                type="button"
                onClick={() => setCryptoShowPass((v) => !v)}
                aria-label={cryptoShowPass ? (lang === 'tr' ? 'Gizle' : 'Hide') : lang === 'tr' ? 'Göster' : 'Show'}
                className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--ink)]"
              >
                {cryptoShowPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>
      </ConfigShell>
    );
  }

  // Simple one-tap tools: PDF_CREATE, PDF_MERGE, PDF_OPTIMIZE, PDF_GRAYSCALE, ICON_PACK, ZIP_CREATE, ZIP_EXTRACT
  const def = ALL_TOOLS[toolId];
  return (
    <ConfigShell
      title={def ? resolveToolTitle(def, lang) : toolId}
      subtitle={`${files.length} ${t('FilesCount', lang)}`}
      lang={lang}
      showToolLabels={showToolLabels}
      onToggleToolLabels={onToggleToolLabels}
      pdfFile={files[0]?.kind === 'pdf' ? files[0] : null}
      onBack={onBack}
      onExport={() => onExport({kind: 'none'})}
    >
      {toolId === 'PDF_GRAYSCALE' && files[0] && (
        <PdfQuickPagePreview file={files[0].file} lang={lang} grayscale />
      )}
      {toolId === 'PDF_OPTIMIZE' ? (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2.5 text-xs text-[var(--muted)]">
          {lang === 'tr'
            ? `Üstveri temizliği ve nesne akışı optimizasyonu uygular · Mevcut: ${formatBytes(files.reduce((a, f) => a + (f.size || 0), 0))}`
            : `Applies metadata cleanup & object-stream optimization · Current: ${formatBytes(files.reduce((a, f) => a + (f.size || 0), 0))}`}
        </div>
      ) : def ? (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2.5 text-xs text-[var(--muted)]">
          {resolveToolDesc(def, lang)}
        </div>
      ) : null}
      <div className="divide-y divide-[var(--line)] rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
        {files.map((f, i) => (
          <div key={f.id} className="flex items-center gap-3 px-4 py-2.5">
            <span className="font-mono-num text-xs font-bold text-[var(--accent)]">{i + 1}.</span>
            <FileThumb previewUrl={f.previewUrl} kind={f.kind} alt={f.name} sizeClass="h-9 w-9" />
            <LongPressTruncatedText text={f.name} lang={lang} className="flex-1 truncate text-sm text-[var(--ink)]" />
            <span className="font-mono-num text-xs text-[var(--muted)]">{formatBytes(f.size)}</span>
          </div>
        ))}
      </div>
    </ConfigShell>
  );
};

const ServerToolConfig: React.FC<{
  tool: ServerToolDef;
  files: PickedFile[];
  lang: Lang;
  showToolLabels?: boolean;
  onToggleToolLabels?: () => void;
  onBack: () => void;
  onOpenVideoEditor?: () => void;
  onOpenDocumentPreview?: (file: PickedFile) => void;
  onRun: (options: Record<string, string>) => void;
}> = ({
  tool,
  files,
  lang,
  showToolLabels = false,
  onToggleToolLabels,
  onBack,
  onOpenVideoEditor,
  onOpenDocumentPreview,
  onRun,
}) => {
  const [format, setFormat] = useState(tool.formats[0] ?? '');
  const [quality, setQuality] = useState('26');
  const [resolution, setResolution] = useState('');
  const [targetMb, setTargetMb] = useState('');
  const [customTargetMbOpen, setCustomTargetMbOpen] = useState(false);
  const [start, setStart] = useState('0');
  const [end, setEnd] = useState('');
  const [speed, setSpeed] = useState('1.5');
  const [channels, setChannels] = useState('mono');
  const [aspect, setAspect] = useState('1:1');
  const [interval, setInterval] = useState('5');
  const [rotateMode, setRotateMode] = useState('90');
  const [loopCount, setLoopCount] = useState('2');
  const [fadeSec, setFadeSec] = useState('2');
  const [audioSpeedMode, setAudioSpeedMode] = useState('1.25');
  const [joinOrder, setJoinOrder] = useState<number[]>(() => files.map((_, idx) => idx));
  const firstKind = files[0]?.kind;
  const usesVisualTrimmer =
    tool.fields.includes('time') && (firstKind === 'audio' || firstKind === 'video');
  const usesVisualJoiner =
    (tool.id === 'audio_join' || tool.id === 'video_join') &&
    files.length >= 2 &&
    (firstKind === 'audio' || firstKind === 'video');
  const usesAudioEffectPreview =
    firstKind === 'audio' && AUDIO_EFFECT_TOOL_IDS.has(tool.id as AudioEffectToolId);
  const trimMode: MediaRangeMode =
    tool.id === 'video_split' ? 'split' : tool.id === 'audio_bleep' ? 'bleep' : 'trim';

  useEffect(() => {
    setJoinOrder(files.map((_, idx) => idx));
  }, [files]);

  const handleRangeChange = useCallback((nextStart: string, nextEnd: string) => {
    setStart(nextStart);
    setEnd(nextEnd);
  }, []);

  return (
    <ConfigShell
      title={lang === 'tr' ? tool.titleTr : tool.titleEn}
      subtitle={`${files.length} ${t('FilesCount', lang)}`}
      lang={lang}
      showToolLabels={showToolLabels}
      onToggleToolLabels={onToggleToolLabels}
      pdfFile={firstKind === 'pdf' ? files[0] : null}
      onBack={onBack}
      onExport={() => {
        const opts: Record<string, string> = {};
        if (tool.fields.includes('format')) opts.format = format;
        if (tool.fields.includes('quality')) opts.quality = quality;
        if (tool.id === 'video_compress' && resolution) opts.resolution = resolution;
        if (tool.id === 'video_compress' && targetMb) {
          const parsedMb = Number(targetMb);
          if (Number.isFinite(parsedMb) && parsedMb > 0) {
            opts.targetMb = String(parsedMb);
          }
        }
        if (tool.fields.includes('time')) {
          opts.start = start;
          opts.end = end;
        }
        if (usesVisualJoiner) {
          opts.order = joinOrder.join(',');
        }
        if (tool.fields.includes('speed')) opts.speed = speed;
        if (tool.fields.includes('channels')) opts.channels = channels;
        if (tool.fields.includes('aspect')) opts.aspect = aspect;
        if (tool.fields.includes('interval')) opts.interval = interval;
        if (tool.fields.includes('rotateMode')) opts.rotateMode = rotateMode;
        if (tool.fields.includes('loopCount')) opts.loopCount = loopCount;
        if (tool.fields.includes('fadeSec')) opts.fadeSec = fadeSec;
        if (tool.fields.includes('audioSpeedMode')) opts.audioSpeedMode = audioSpeedMode;
        onRun(opts);
      }}
    >
      {showToolLabels && (
        <p className="text-xs text-[var(--muted)]">{lang === 'tr' ? tool.descTr : tool.descEn}</p>
      )}

      {usesVisualTrimmer ? (
        <MediaRangeTrimmer
          files={files}
          lang={lang}
          mode={trimMode}
          startValue={start}
          endValue={end}
          showToolLabels={showToolLabels}
          onChangeRange={handleRangeChange}
        />
      ) : usesVisualJoiner ? (
        <MediaJoinTimeline
          files={files}
          lang={lang}
          order={joinOrder}
          showToolLabels={showToolLabels}
          onChangeOrder={setJoinOrder}
        />
      ) : usesAudioEffectPreview ? (
        <AudioEffectPreview
          files={files}
          lang={lang}
          toolId={tool.id as AudioEffectToolId}
          audioSpeedMode={audioSpeedMode}
          fadeSec={fadeSec}
          channels={channels}
          format={format}
          showToolLabels={showToolLabels}
        />
      ) : (firstKind === 'video' || firstKind === 'audio') ? (
        <InlineMediaPreview files={files} lang={lang} />
      ) : files[0] && (firstKind === 'document' || isRichDocumentExt(fileExtLower(files[0].name))) ? (
        <DocumentQuickViewCard file={files[0]} lang={lang} onOpenFullPreview={onOpenDocumentPreview} />
      ) : null}

      {firstKind === 'video' && onOpenVideoEditor && (
        <button
          type="button"
          onClick={onOpenVideoEditor}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-[var(--accent)]/45 bg-[var(--accent)]/12 px-4 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
        >
          <Scissors className="h-4 w-4 text-[var(--accent)]" />
          <span>{t('VeOpenStudioBtn', lang)}</span>
        </button>
      )}

      {tool.fields.includes('format') && tool.formats.length > 0 && (
        <div>
          {showToolLabels && (
            <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('Format', lang)}</p>
          )}
          <OptionPills
            selected={format}
            onSelect={setFormat}
            options={tool.formats.map((f) => ({value: f, label: f.toUpperCase()}))}
          />
        </div>
      )}
      {tool.fields.includes('quality') && (
        <div>
          {(showToolLabels || tool.id === 'video_compress') && (
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[var(--muted)]">{t('Quality', lang)}</p>
              <span className="font-mono-num shrink-0 text-[11px] font-semibold text-[var(--ink)]">
                CRF {quality} ·{' '}
                {quality === '20'
                  ? t('High', lang)
                  : quality === '34'
                    ? t('Small', lang)
                    : t('Balanced', lang)}
              </span>
            </div>
          )}
          <OptionPills
            selected={quality}
            onSelect={setQuality}
            layout="grid"
            options={[
              {value: '20', label: t('High', lang)},
              {value: '26', label: t('Balanced', lang)},
              {value: '34', label: t('Small', lang)},
            ]}
          />
        </div>
      )}
      {tool.id === 'video_compress' && (() => {
        const isPresetMb = ['', '10', '16', '25'].includes(targetMb);
        const showCustomInput = customTargetMbOpen || (!isPresetMb && targetMb.trim() !== '');
        const activeTargetSlot = showCustomInput ? 'custom' : targetMb;
        const parsedTargetMb = Number(targetMb);
        const hasTargetMb = Number.isFinite(parsedTargetMb) && parsedTargetMb > 0;
        const targetReadout = !hasTargetMb
          ? showCustomInput
            ? lang === 'tr'
              ? 'Özel MB'
              : 'Custom MB'
            : lang === 'tr'
              ? 'Kapalı'
              : 'Off'
          : targetMb === '10'
            ? 'Discord · ≤10 MB'
            : targetMb === '16'
              ? 'WhatsApp · ≤16 MB'
              : `≤${parsedTargetMb} MB`;
        const totalBytes = files.reduce((acc, f) => acc + (f.size || 0), 0);
        const estDetails = estimateVideoSizeDetails(totalBytes, quality, resolution);
        const resLabel = resolution ? `${resolution}p` : lang === 'tr' ? 'Orijinal' : 'Original';

        return (
          <div className="space-y-3">
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--muted)]">
                  {lang === 'tr' ? 'Hedef Boyut (MB)' : 'Target Size (MB)'}
                </p>
                <span className="font-mono-num shrink-0 text-[11px] font-semibold text-[var(--ink)]">
                  {targetReadout}
                </span>
              </div>
              <OptionPills
                selected={activeTargetSlot}
                onSelect={(v) => {
                  if (v === 'custom') {
                    setCustomTargetMbOpen(true);
                    if (isPresetMb) setTargetMb('');
                  } else {
                    setCustomTargetMbOpen(false);
                    setTargetMb(v);
                  }
                }}
                layout="grid"
                options={[
                  {value: '', label: lang === 'tr' ? 'Kapalı' : 'Off'},
                  {value: '10', label: '10 MB'},
                  {value: '16', label: '16 MB'},
                  {value: '25', label: '25 MB'},
                  {value: 'custom', label: lang === 'tr' ? 'Özel' : 'Custom'},
                ]}
              />
              {showCustomInput && (
                <div className="mt-2 flex items-center gap-2">
                  <div className="flex min-h-[40px] flex-1 items-center gap-2 rounded-xl border border-[var(--accent)]/60 bg-[var(--inset)] px-3">
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={500}
                      step={1}
                      value={targetMb}
                      onChange={(e) => setTargetMb(e.target.value)}
                      placeholder={lang === 'tr' ? 'Özel boyut (örn. 15)' : 'Custom size (e.g. 15)'}
                      className="font-mono-num min-w-0 flex-1 bg-transparent text-xs font-semibold text-[var(--ink)] outline-none placeholder:font-normal placeholder:text-[var(--muted)] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    />
                    <span className="font-mono-num shrink-0 text-[11px] font-bold text-[var(--muted)]">MB</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTargetMb('');
                      setCustomTargetMbOpen(false);
                    }}
                    className="min-h-[40px] shrink-0 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--muted)] hover:text-[var(--ink)]"
                  >
                    {lang === 'tr' ? 'Kapat' : 'Close'}
                  </button>
                </div>
              )}
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--muted)]">
                  {lang === 'tr' ? 'Çözünürlük' : 'Resolution'}
                </p>
                <span className="font-mono-num shrink-0 text-[11px] font-semibold text-[var(--ink)]">
                  {resLabel}
                </span>
              </div>
              <OptionPills
                selected={resolution}
                onSelect={setResolution}
                layout="grid"
                options={[
                  {value: '', label: lang === 'tr' ? 'Orijinal' : 'Original'},
                  {value: '720', label: '720p'},
                  {value: '480', label: '480p'},
                ]}
              />
            </div>

            <VideoOutputEstimateCard
              specLabel={
                hasTargetMb
                  ? `H.264 MP4 · ${resLabel}`
                  : `H.264 MP4 · CRF ${quality} · ${resLabel}`
              }
              details={estDetails}
              targetMb={hasTargetMb ? parsedTargetMb : null}
              lang={lang}
            />
          </div>
        );
      })()}
      {tool.id === 'video_storyboard' && (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2.5 text-xs text-[var(--muted)]">
          {lang === 'tr'
            ? 'Videodan eşit aralıklı 16 kare alınır ve 4×4 önizleme tablosu (320px/kare) olarak kaydedilir.'
            : 'Samples 16 evenly spaced frames into a 4×4 contact sheet (320px/tile).'}
        </div>
      )}
      {tool.id === 'video_compat_fix' && (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2.5 text-xs text-[var(--muted)]">
          {lang === 'tr'
            ? 'H.264 High@4.0 · YUV420p · 30 fps CFR · Stereo AAC 128k · faststart (WhatsApp, iOS & Android uyumlu).'
            : 'H.264 High@4.0 · YUV420p · 30 fps CFR · Stereo AAC 128k · faststart (WhatsApp, iOS & Android ready).'}
        </div>
      )}
      {tool.id === 'video_convert' &&
        (() => {
          const fmtLower = format.toLowerCase();
          if (fmtLower === 'webp') {
            return (
              <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2.5 text-xs text-[var(--muted)]">
                {lang === 'tr'
                  ? 'İlk 8 sn · 12 FPS · maks. 480 px genişlik · Animasyonlu WebP, sessiz (dosya adına -8s eklenir).'
                  : 'First 8 s · 12 FPS · max 480 px width · Animated WebP, muted (adds -8s to filename).'}
              </div>
            );
          }
          if (fmtLower === 'gif') {
            return (
              <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2.5 text-xs text-[var(--muted)]">
                {lang === 'tr'
                  ? 'İlk 5 sn · 10 FPS · maks. 400 px genişlik · sessiz (dosya adına -5s eklenir).'
                  : 'First 5 s · 10 FPS · max 400 px width · muted (adds -5s to filename).'}
              </div>
            );
          }
          if (['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'opus'].includes(fmtLower)) {
            return (
              <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2.5 text-xs text-[var(--muted)]">
                {audioFormatSummary(fmtLower, lang)}
              </div>
            );
          }
          const totalBytes = files.reduce((acc, f) => acc + (f.size || 0), 0);
          const estDetails = estimateVideoSizeDetails(totalBytes, quality);
          const codecLabel =
            fmtLower === 'webm'
              ? 'VP8 WebM'
              : fmtLower === 'avi'
                ? 'MPEG-4 AVI'
                : `H.264 ${format.toUpperCase()}`;
          return (
            <VideoOutputEstimateCard
              specLabel={`${codecLabel} · CRF ${quality}`}
              details={estDetails}
              lang={lang}
            />
          );
        })()}
      {(tool.id === 'audio_convert' || tool.id === 'video_extract_audio') && (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2.5 text-xs text-[var(--muted)]">
          {audioFormatSummary(format, lang)}
        </div>
      )}
      {tool.id === 'audio_normalize' && (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2.5 text-xs text-[var(--muted)]">
          {lang === 'tr'
            ? 'Hedef ses düzeyi: -14 LUFS · -1.5 dBTP (EBU R128 akış standardı).'
            : 'Target loudness: -14 LUFS · -1.5 dBTP (EBU R128 streaming standard).'}
        </div>
      )}
      {tool.id === 'video_reverse' && (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2.5 text-xs text-[var(--muted)]">
          {lang === 'tr'
            ? 'İlk 20 sn ile sınırlıdır; video (ve varsa ses) geriye sarılır.'
            : 'Capped at first 20 s; reverses video (and audio if present).'}
        </div>
      )}
      {tool.id === 'video_boomerang' && (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2.5 text-xs text-[var(--muted)]">
          {lang === 'tr'
            ? 'Varsayılan ilk 8 sn (maks. 20 sn sınır) · sessiz ileri + geri döngü MP4 (süre ve sessiz bilgisi dosya adına eklenir).'
            : 'Defaults to first 8 s (capped at 20 s max) · muted forward + reverse loop MP4 (duration & muted status added to filename).'}
        </div>
      )}
      {tool.fields.includes('time') &&
        !usesVisualTrimmer &&
        (tool.id === 'video_split' ? (
          <input
            type="text"
            value={start === '0' ? '' : start}
            onChange={(e) => setStart(e.target.value)}
            placeholder={t('SplitAtTime', lang)}
            className="min-h-[46px] w-full rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-4 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)]"
          />
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              value={start}
              onChange={(e) => setStart(e.target.value)}
              placeholder={t('StartTime', lang)}
              className="min-h-[46px] rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-4 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)]"
            />
            <input
              type="text"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
              placeholder={t('EndTime', lang)}
              className="min-h-[46px] rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-4 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)]"
            />
          </div>
        ))}
      {tool.fields.includes('speed') && (
        <OptionPills
          selected={speed}
          onSelect={setSpeed}
          options={[
            {value: '0.5', label: '0.5×'},
            {value: '0.75', label: '0.75×'},
            {value: '1.5', label: '1.5×'},
            {value: '2', label: '2×'},
          ]}
        />
      )}
      {tool.fields.includes('rotateMode') && (
        <div>
          {showToolLabels && (
            <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('RotateVideoLabel', lang)}</p>
          )}
          <OptionPills
            selected={rotateMode}
            onSelect={setRotateMode}
            options={[
              {value: '90', label: '90°', icon: <RotateCw className="h-3.5 w-3.5" />},
              {value: '180', label: '180°', icon: <RotateCw className="h-3.5 w-3.5" />},
              {value: '270', label: '270°', icon: <RotateCw className="h-3.5 w-3.5" />},
              {
                value: 'hflip',
                label: showToolLabels ? t('FlipHorizontal', lang) : '↔',
                icon: <FlipHorizontal className="h-3.5 w-3.5" />,
              },
              {
                value: 'vflip',
                label: showToolLabels ? t('FlipVertical', lang) : '↕',
                icon: <FlipVertical className="h-3.5 w-3.5" />,
              },
            ]}
          />
        </div>
      )}
      {tool.fields.includes('loopCount') && (
        <div>
          {showToolLabels && (
            <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('LoopCountLabel', lang)}</p>
          )}
          <OptionPills
            selected={loopCount}
            onSelect={setLoopCount}
            options={[
              {value: '2', label: '2×', icon: <Repeat className="h-3.5 w-3.5" />},
              {value: '3', label: '3×', icon: <Repeat className="h-3.5 w-3.5" />},
              {value: '4', label: '4×', icon: <Repeat className="h-3.5 w-3.5" />},
            ]}
          />
        </div>
      )}
      {tool.fields.includes('audioSpeedMode') && (
        <div>
          {showToolLabels && (
            <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('Speed', lang)}</p>
          )}
          <OptionPills
            selected={audioSpeedMode}
            onSelect={setAudioSpeedMode}
            options={[
              {value: '0.75', label: '0.75×'},
              {value: 'slowed', label: 'Slowed'},
              {value: '1.25', label: '1.25×'},
              {value: '1.5', label: '1.5×'},
              {value: '2', label: '2×'},
              {value: 'nightcore', label: 'Nightcore'},
            ]}
          />
          <div className="mt-2.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2.5 text-xs text-[var(--muted)]">
            {audioSpeedMode === 'slowed'
              ? lang === 'tr'
                ? 'Slowed (0.86×): hem tempo hem ses perdesi düşer.'
                : 'Slowed (0.86×): lowers both tempo and pitch.'
              : audioSpeedMode === 'nightcore'
                ? lang === 'tr'
                  ? 'Nightcore (1.22×): hem tempo hem ses perdesi yükselir.'
                  : 'Nightcore (1.22×): raises both tempo and pitch.'
                : lang === 'tr'
                  ? `Yalnızca tempo değişir (${audioSpeedMode}×); ses perdesi korunur.`
                  : `Changes tempo only (${audioSpeedMode}×); pitch is preserved.`}
          </div>
        </div>
      )}
      {tool.fields.includes('fadeSec') && (
        <div>
          {showToolLabels && (
            <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('FadeDurationLabel', lang)}</p>
          )}
          <OptionPills
            selected={fadeSec}
            onSelect={setFadeSec}
            options={[
              {value: '1', label: lang === 'tr' ? '1 sn' : '1 s'},
              {value: '2', label: lang === 'tr' ? '2 sn' : '2 s'},
              {value: '3', label: lang === 'tr' ? '3 sn' : '3 s'},
              {value: '5', label: lang === 'tr' ? '5 sn' : '5 s'},
            ]}
          />
        </div>
      )}
      {tool.fields.includes('channels') && (
        <div className="space-y-2.5">
          <OptionPills
            selected={channels}
            onSelect={setChannels}
            options={[
              {value: 'mono', label: 'Mono', icon: <Headphones className="h-3.5 w-3.5" />},
              {value: 'stereo', label: 'Stereo', icon: <Headphones className="h-3.5 w-3.5" />},
            ]}
          />
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2.5 text-xs text-[var(--muted)]">
            {channels === 'mono'
              ? lang === 'tr'
                ? 'Mono (1 kanal): sol ve sağ kanallar tek kanalda birleştirilir.'
                : 'Mono (1 ch): mixes left and right channels into one.'
              : lang === 'tr'
                ? 'Stereo (2 kanal): çift kanallı (L/R) çıktı üretilir.'
                : 'Stereo (2 ch): outputs dual-channel (L/R) audio.'}
          </div>
        </div>
      )}
      {tool.fields.includes('aspect') && (
        <OptionPills
          selected={aspect}
          onSelect={setAspect}
          options={[
            {value: '1:1', label: '1:1'},
            {value: '16:9', label: '16:9'},
            {value: '9:16', label: '9:16'},
            {value: '4:5', label: '4:5'},
          ]}
        />
      )}
      {tool.fields.includes('interval') && (
        <div className="space-y-2.5">
          <input
            type="number"
            min={1}
            value={interval}
            onChange={(e) => setInterval(e.target.value)}
            placeholder={t('Interval', lang)}
            className="min-h-[46px] w-full rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-4 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
          {(() => {
            const sec = Math.max(1, Number(interval) || 5);
            const perMin = Math.max(1, Math.round(60 / sec));
            return (
              <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2.5 text-xs text-[var(--muted)]">
                {lang === 'tr'
                  ? `Aralık: her ${sec} saniyede 1 PNG kare (1 dk video ≈ ${perMin} kare).`
                  : `Interval: 1 PNG frame every ${sec} s (~${perMin} frames per minute of video).`}
              </div>
            );
          })()}
        </div>
      )}
      {files.length > 1 && !usesVisualJoiner && (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('SourceOrder', lang)}</p>
          <div className="space-y-1">
            {files.map((f, idx) => (
              <p key={f.id} className="truncate text-xs text-[var(--ink)]">
                <span className="font-mono-num font-bold text-[var(--accent)]">{idx + 1}.</span> {f.name}
              </p>
            ))}
          </div>
        </div>
      )}
    </ConfigShell>
  );
};
