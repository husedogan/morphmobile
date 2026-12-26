import React, {useEffect, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckSquare,
  Circle,
  Eraser,
  FilePlus2,
  Highlighter,
  ImagePlus,
  Loader2,
  Lock,
  MessageSquarePlus,
  Minus,
  PenLine,
  Plus,
  Save,
  ScanText,
  Square,
  Stamp,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import {PDFDocument} from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import type {Lang} from '../data/i18n';
import {useModalFocusTrap} from '../utils/focusTrap';
import {
  applyMorphPdfCoreEdits,
  hexToUnitRgb,
  type MorphPdfCoreEditInput,
} from '../engine/morphPdfCoreBridge';
import {
  applyPdfTextAndOverlayEditsWithReport,
  commitTextEditWithHistory,
  executePdfDirectSaveFlow,
  extractEditableTextLines,
  extractOcrEditableBlocks,
  formatStampDisplayText,
  probePdfBlockTrueStyle,
  sampleCanvasBoxColors,
  shouldKeepPdfTextEdit,
  undoLastTextEditSnapshot,
  type NormRect,
  type PdfBlankPageInsert,
  type PdfShapeKind,
  type PdfShapeOverlay,
  type PdfStampOverlay,
  type PdfTextBlock,
  type PdfTextEditItem,
  type PdfTextUndoEntry,
  type PendingFallbackSession,
} from '../engine/pdfTextEdit';
import type {
  PdfAnnotKind,
  PdfAnnotationEntry,
  PdfBatchAnnotationDraft,
} from '../engine/pdfAnnotations';
import type {PdfNewFormFieldSpec} from '../engine/pdfProExtras';

const LOUPE_SIZE = 112;
const LOUPE_ZOOM = 2.2;
const LOUPE_OFFSET_Y = 56;

export function shouldKeepEdit(ed: PdfTextEditItem): boolean {
  return shouldKeepPdfTextEdit(ed);
}

export interface PdfDirectEditModalProps {
  pdfDoc: unknown;
  sourceBytes: Uint8Array;
  fileName: string;
  initialPage: number;
  totalPages: number;
  lang: Lang;
  defaultOcrLang?: string;
  onClose: () => void;
  onSavedPdf: (blob: Blob, name: string) => void;
}

type EditorToolMode =
  | 'edit_text'
  | 'new_box'
  | 'whiteout'
  | 'shape'
  | 'stamp'
  | 'annotate'
  | 'form_field'
  | 'eraser';

interface QueuedFormField {
  id: string;
  pageNumber: number;
  spec: PdfNewFormFieldSpec;
}

function hexToRgb01(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [1, 0.9, 0.2];
  const n = parseInt(m[1], 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function rgb01ToHex(rgb: [number, number, number]): string {
  const toHex = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v * 255)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(rgb[0])}${toHex(rgb[1])}${toHex(rgb[2])}`;
}

function resolvePreviewFontFamily(family?: 'sans' | 'serif' | 'mono'): string {
  if (family === 'serif') return '"DejaVu Serif", Georgia, "Times New Roman", Times, serif';
  if (family === 'mono') return '"DejaVu Sans Mono", "Courier New", Courier, ui-monospace, monospace';
  return '"DejaVu Sans", Arial, Helvetica, sans-serif';
}

let _previewMetricCtx: CanvasRenderingContext2D | null | undefined;
/**
 * Computes visual metric scale so the browser preview font (e.g. DejaVu Serif, wider/taller)
 * matches the PDF's actual embedded font proportions (e.g. PlayfairDisplay, condensed invoice fonts)
 * without altering the stored PDF point fontSize.
 */
function computePreviewMetricScale(
  originalText: string,
  origBoxWidthPt: number,
  baseFontSizePt: number,
  fontFamily?: 'sans' | 'serif' | 'mono',
  bold?: boolean,
  italic?: boolean,
  isNewBox?: boolean,
): number {
  if (isNewBox || !originalText || originalText.includes('\n') || origBoxWidthPt <= 4) return 1;
  const trimmed = originalText.trim();
  if (trimmed.length < 2 || typeof document === 'undefined') return 1;
  if (_previewMetricCtx === undefined) {
    try {
      _previewMetricCtx = document.createElement('canvas').getContext('2d');
    } catch {
      _previewMetricCtx = null;
    }
  }
  if (!_previewMetricCtx) return 1;
  const weight = bold ? '700' : '400';
  const style = italic ? 'italic' : 'normal';
  _previewMetricCtx.font = `${style} ${weight} ${Math.max(3, baseFontSizePt)}px ${resolvePreviewFontFamily(fontFamily)}`;
  const measuredW = _previewMetricCtx.measureText(trimmed).width;
  if (!Number.isFinite(measuredW) || measuredW <= 1) return 1;
  return Math.max(0.58, Math.min(1.08, origBoxWidthPt / measuredW));
}

const STAMP_PRESETS = [
  {labelTr: 'ONAYLANDI', labelEn: 'APPROVED', color: '#16A34A'},
  {labelTr: 'GİZLİ', labelEn: 'CONFIDENTIAL', color: '#DC2626'},
  {labelTr: 'TASLAK', labelEn: 'DRAFT', color: '#D97706'},
  {labelTr: 'KOPYA', labelEn: 'COPY', color: '#2563EB'},
] as const;

export const PdfDirectEditModal: React.FC<PdfDirectEditModalProps> = ({
  pdfDoc,
  sourceBytes,
  fileName,
  initialPage,
  totalPages,
  lang,
  defaultOcrLang = 'tur+eng',
  onClose,
  onSavedPdf,
}) => {
  const isTr = lang === 'tr';
  const [pageNumber, setPageNumber] = useState(Math.max(1, Math.min(totalPages, initialPage)));
  const [toolMode, setToolMode] = useState<EditorToolMode>('edit_text');
  const [shapeKind, setShapeKind] = useState<PdfShapeKind>('arrow');
  const [stampPresetIdx, setStampPresetIdx] = useState(0);
  const [stampWithDate, setStampWithDate] = useState(true);
  const [strokeColor, setStrokeColor] = useState('#DC2626');

  const [blocks, setBlocks] = useState<PdfTextBlock[]>([]);
  const [loadingPage, setLoadingPage] = useState(true);
  const [runningOcr, setRunningOcr] = useState(false);
  const [ocrMarginPct, setOcrMarginPct] = useState<0 | 8 | 12>(0);
  const [ocrProgress, setOcrProgress] = useState<{current: number; total: number} | null>(null);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [textEdits, setTextEdits] = useState<PdfTextEditItem[]>([]);
  const [shapes, setShapes] = useState<PdfShapeOverlay[]>([]);
  const [stamps, setStamps] = useState<PdfStampOverlay[]>([]);
  const [blankPages, setBlankPages] = useState<PdfBlankPageInsert[]>([]);
  const [undoStack, setUndoStack] = useState<PdfTextUndoEntry[]>([]);
  const [isEncryptedPdf, setIsEncryptedPdf] = useState(false);
  const [pendingFallbackConfirm, setPendingFallbackConfirm] = useState<PendingFallbackSession | null>(null);

  // P3: Native PDF annotations (/Annots)
  const [annotKind, setAnnotKind] = useState<PdfAnnotKind>('Highlight');
  const [annotColorHex, setAnnotColorHex] = useState('#FACC15');
  const [annotNoteText, setAnnotNoteText] = useState('');
  const [existingAnnots, setExistingAnnots] = useState<PdfAnnotationEntry[]>([]);
  const [removedAnnotKeys, setRemovedAnnotKeys] = useState<Array<{pageNumber: number; index: number}>>([]);
  const [draftAnnots, setDraftAnnots] = useState<PdfBatchAnnotationDraft[]>([]);
  const [showAnnotsDrawer, setShowAnnotsDrawer] = useState(false);
  const [inkActivePath, setInkActivePath] = useState<Array<[number, number]> | null>(null);

  // P5: Searchable invisible OCR text layer
  const [embedSearchableOcr, setEmbedSearchableOcr] = useState(false);
  const [ocrLineCount, setOcrLineCount] = useState(0);

  // P7: Interactive PDF Form Field placement
  const [formFieldKind, setFormFieldKind] = useState<'text' | 'checkbox' | 'dropdown'>('text');
  const [formFieldLabel, setFormFieldLabel] = useState('');
  const [formFieldOptions, setFormFieldOptions] = useState(
    isTr ? 'Seçenek 1, Seçenek 2' : 'Option 1, Option 2'
  );
  const [newFormFields, setNewFormFields] = useState<QueuedFormField[]>([]);

  // Active in-place text editing state
  const [activeEdit, setActiveEdit] = useState<PdfTextEditItem | null>(null);
  const [fontSizeDraft, setFontSizeDraft] = useState<string>('');
  const [dragStart, setDragStart] = useState<{x: number; y: number} | null>(null);
  const [dragNow, setDragNow] = useState<{x: number; y: number} | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loupeBubbleRef = useRef<HTMLDivElement | null>(null);
  const loupePosRef = useRef<{
    xPx: number;
    yPx: number;
    stageW: number;
    stageH: number;
    normX: number;
    normY: number;
  } | null>(null);
  const loupeRafRef = useRef<number | null>(null);
  const probeDocCacheRef = useRef<{
    bytes: Uint8Array;
    promise: Promise<PDFDocument | null>;
  } | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inPlaceTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const bottomTextInputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const pageSizeRef = useRef<{w: number; h: number}>({w: 595, h: 842});
  const ocrBlocksByPageRef = useRef<Map<number, PdfTextBlock[]>>(new Map());
  const [stageWidthPx, setStageWidthPx] = useState(0);
  const [surgicallyRenderedIds, setSurgicallyRenderedIds] = useState<Set<string>>(() => new Set());
  const surgicalPreviewSeqRef = useRef(0);
  const surgicalCanvasWasDirtyRef = useRef(false);
  const offscreenCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const imeComposingRef = useRef(false);
  const [imeTick, setImeTick] = useState(0);
  const [zoomPct, setZoomPct] = useState(100);
  const [draggingOverlay, setDraggingOverlay] = useState<{
    kind: 'text' | 'stamp';
    id: string;
    startX: number;
    startY: number;
    initRect: NormRect;
    moved: boolean;
  } | null>(null);
  const suppressNextClickRef = useRef(false);

  const getProbeDoc = (): Promise<PDFDocument | null> => {
    if (probeDocCacheRef.current && probeDocCacheRef.current.bytes === sourceBytes) {
      return probeDocCacheRef.current.promise;
    }
    const promise = PDFDocument.load(sourceBytes, {ignoreEncryption: true}).catch(() => null);
    probeDocCacheRef.current = {bytes: sourceBytes, promise};
    return promise;
  };

  const paintLoupe = () => {
    const pos = loupePosRef.current;
    const bubble = loupeBubbleRef.current;
    if (!pos || !bubble) return;
    const half = LOUPE_SIZE / 2;
    const clampedLeft = Math.max(half + 4, Math.min(pos.stageW - half - 4, pos.xPx));
    const aboveTop = pos.yPx - LOUPE_OFFSET_Y - half;
    const topPos =
      aboveTop >= 4
        ? aboveTop
        : Math.max(4, Math.min(pos.stageH - LOUPE_SIZE - 4, pos.yPx + LOUPE_OFFSET_Y - half));
    bubble.style.left = `${clampedLeft - half}px`;
    bubble.style.top = `${topPos}px`;

    const srcCanvas = canvasRef.current;
    const dstCanvas = loupeCanvasRef.current;
    if (!srcCanvas || !dstCanvas || srcCanvas.width <= 0 || srcCanvas.height <= 0) return;
    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    const targetPx = Math.round(LOUPE_SIZE * dpr);
    if (dstCanvas.width !== targetPx || dstCanvas.height !== targetPx) {
      dstCanvas.width = targetPx;
      dstCanvas.height = targetPx;
    }
    const ctx = dstCanvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    try {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, LOUPE_SIZE, LOUPE_SIZE);
      const scaleX = srcCanvas.width / Math.max(1, pos.stageW);
      const scaleY = srcCanvas.height / Math.max(1, pos.stageH);
      const sw = (LOUPE_SIZE / LOUPE_ZOOM) * scaleX;
      const sh = (LOUPE_SIZE / LOUPE_ZOOM) * scaleY;
      const sx = pos.normX * srcCanvas.width - sw / 2;
      const sy = pos.normY * srcCanvas.height - sh / 2;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, LOUPE_SIZE, LOUPE_SIZE);
    } catch {
      // Ignore transient drawImage errors while PDF.js is mid-render
    } finally {
      ctx.restore();
    }
  };

  const updateLoupe = (clientX: number, clientY: number) => {
    const el = stageRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    const xPx = Math.max(0, Math.min(r.width, clientX - r.left));
    const yPx = Math.max(0, Math.min(r.height, clientY - r.top));
    loupePosRef.current = {
      xPx,
      yPx,
      stageW: r.width,
      stageH: r.height,
      normX: xPx / r.width,
      normY: yPx / r.height,
    };
    if (loupeBubbleRef.current) {
      loupeBubbleRef.current.style.display = 'block';
    }
    if (typeof requestAnimationFrame !== 'undefined') {
      if (loupeRafRef.current === null) {
        loupeRafRef.current = requestAnimationFrame(() => {
          loupeRafRef.current = null;
          paintLoupe();
        });
      }
    } else {
      paintLoupe();
    }
  };

  const hideLoupe = () => {
    loupePosRef.current = null;
    if (loupeRafRef.current !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(loupeRafRef.current);
      loupeRafRef.current = null;
    }
    if (loupeBubbleRef.current) {
      loupeBubbleRef.current.style.display = 'none';
    }
  };

  useEffect(() => {
    if (activeEdit) hideLoupe();
  }, [activeEdit]);

  useEffect(() => {
    return () => {
      if (loupeRafRef.current !== null && typeof cancelAnimationFrame !== 'undefined') {
        cancelAnimationFrame(loupeRafRef.current);
        loupeRafRef.current = null;
      }
    };
  }, []);

  useModalFocusTrap(dialogRef, true);

  useEffect(() => {
    ocrBlocksByPageRef.current.clear();
    probeDocCacheRef.current = null;
    hideLoupe();
    setOcrLineCount(0);
    setEmbedSearchableOcr(false);
    setTextEdits([]);
    setShapes([]);
    setStamps([]);
    setBlankPages([]);
    setUndoStack([]);
    setActiveEdit(null);
    setPendingFallbackConfirm(null);
    setIsEncryptedPdf(false);
    setStatusMsg(null);
    setSurgicallyRenderedIds(new Set());
    surgicalCanvasWasDirtyRef.current = false;
  }, [pdfDoc, sourceBytes, fileName]);

  useEffect(() => {
    setFontSizeDraft(activeEdit ? String(activeEdit.fontSize) : '');
  }, [activeEdit?.id, activeEdit?.fontSize]);

  useEffect(() => {
    const ta = inPlaceTextareaRef.current;
    if (!ta || !activeEdit) return;
    const blockHeightPt = activeEdit.rect.h * Math.max(1, pageSizeRef.current.h);
    const fontLinePt = Math.ceil(Math.max(3, activeEdit.fontSize) * 1.25);
    const isMultiLine =
      activeEdit.newText.includes('\n') || activeEdit.originalText.includes('\n');
    if (!isMultiLine) {
      // Single-line cell in unscaled PDF pt space: expand height smoothly if user increased fontSize
      ta.style.height = `${Math.max(Math.ceil(blockHeightPt), fontLinePt, 4)}px`;
      return;
    }
    ta.style.height = 'auto';
    const targetH = Math.max(ta.scrollHeight, Math.ceil(blockHeightPt), fontLinePt, 4);
    ta.style.height = `${targetH}px`;
  }, [
    activeEdit?.id,
    activeEdit?.newText,
    activeEdit?.fontSize,
    activeEdit?.fontFamily,
    activeEdit?.bold,
    activeEdit?.italic,
    activeEdit?.rect.h,
    stageWidthPx,
    zoomPct,
  ]);

  useEffect(() => {
    const ta = inPlaceTextareaRef.current;
    const bottomInput = bottomTextInputRef.current;
    if (!activeEdit) return;
    const focusTarget = bottomInput ?? ta;
    if (focusTarget) {
      try {
        focusTarget.focus({preventScroll: true});
      } catch {
        focusTarget.focus();
      }
    }
    const recenter = () => {
      if (!ta) return;
      try {
        ta.scrollIntoView({block: 'center', inline: 'center', behavior: 'smooth'});
      } catch {
        try {
          ta.scrollIntoView();
        } catch {
          // ignore
        }
      }
    };
    recenter();
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!vv) return;
    vv.addEventListener('resize', recenter);
    return () => vv.removeEventListener('resize', recenter);
  }, [activeEdit?.id]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const {listAnnotations} = await import('../engine/pdfAnnotations');
        const [annots, probeDoc] = await Promise.all([
          listAnnotations(sourceBytes).catch(() => []),
          getProbeDoc(),
        ]);
        if (!cancelled) {
          setExistingAnnots(annots);
          setIsEncryptedPdf(Boolean(probeDoc?.isEncrypted));
        }
      } catch {
        // Ignore non-fatal metadata probe errors
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sourceBytes, isTr]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const sync = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 0) setStageWidthPx(w);
    };
    sync();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [pageNumber, zoomPct, loadingPage]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (activeEdit) {
          setActiveEdit(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeEdit, onClose]);

  useEffect(() => {
    const doc = pdfDoc as {getPage?: (n: number) => Promise<unknown>} | null;
    if (!doc?.getPage || !canvasRef.current) return;
    let cancelled = false;
    let renderTask: {promise: Promise<void>; cancel?: () => void} | null = null;
    hideLoupe();
    setLoadingPage(true);
    setActiveEdit(null);
    setSurgicallyRenderedIds(new Set());
    surgicalCanvasWasDirtyRef.current = false;

    (async () => {
      type DirectEditPageProxy = {
        getViewport: (o: {scale: number}) => {width: number; height: number; transform?: number[]};
        render: (o: {canvasContext: CanvasRenderingContext2D; viewport: {width: number; height: number}}) => {promise: Promise<void>; cancel?: () => void};
        getTextContent: () => Promise<{items: unknown[]; styles?: Record<string, {fontFamily?: string}>}>;
        cleanup?: () => void;
      };
      let page: DirectEditPageProxy | null = null;
      try {
        page = (await doc.getPage!(pageNumber)) as DirectEditPageProxy;
        if (cancelled || !page || !canvasRef.current) return;
        const baseVp = page.getViewport({scale: 1});
        pageSizeRef.current = {w: baseVp.width, h: baseVp.height};
        const dpr = Math.min(2.5, Math.max(1, window.devicePixelRatio || 1));
        const targetWidth = Math.min(2000, Math.max(1100, 960 * dpr));
        const targetScale = Math.min(3.0, Math.max(1.2, targetWidth / Math.max(1, baseVp.width)));
        const vp = page.getViewport({scale: targetScale});
        const canvas = canvasRef.current;
        canvas.width = Math.round(vp.width);
        canvas.height = Math.round(vp.height);
        const ctx = canvas.getContext('2d', {willReadFrequently: true});
        if (ctx) {
          const task = page.render({canvasContext: ctx, viewport: vp});
          renderTask = task;
          await task.promise;
        }
        if (cancelled) return;
        const textContent = await page.getTextContent();
        if (cancelled) return;
        const extracted = extractEditableTextLines(
          textContent.items as Parameters<typeof extractEditableTextLines>[0],
          baseVp.width,
          baseVp.height,
          pageNumber,
          textContent.styles,
          baseVp.transform
        );
        if (!cancelled) {
          const cachedOcr = ocrBlocksByPageRef.current.get(pageNumber);
          if (cachedOcr && cachedOcr.length > 0) {
            setBlocks(cachedOcr);
          } else {
            setBlocks(extracted);
          }
        }
      } catch (err) {
        const isCancel =
          cancelled ||
          (err instanceof Error &&
            (err.name === 'RenderingCancelledException' ||
              err.message.toLowerCase().includes('cancel')));
        if (!isCancel && !cancelled) {
          setBlocks([]);
        }
      } finally {
        page?.cleanup?.();
        if (!cancelled) setLoadingPage(false);
      }
    })();

    return () => {
      cancelled = true;
      renderTask?.cancel?.();
    };
  }, [pdfDoc, pageNumber]);

  // Release reusable offscreen surgical preview canvas GPU backing store on unmount
  useEffect(() => {
    return () => {
      if (offscreenCanvasRef.current) {
        offscreenCanvasRef.current.width = 0;
        offscreenCanvasRef.current.height = 0;
        offscreenCanvasRef.current = null;
      }
    };
  }, []);

  // Reset IME composing flag whenever active edit switches or closes
  useEffect(() => {
    imeComposingRef.current = false;
  }, [activeEdit?.id]);

  // Adobe-style Live Surgical Canvas: renders both committed edits AND the active draft live
  // directly into the real PDF stream via Morph's Rust/WASM core + double-buffered pdf.js canvas.
  // Eliminates white boxes, HTML font mismatch, and Android WebView text scaling completely.
  useEffect(() => {
    if (loadingPage || isEncryptedPdf || !canvasRef.current || !sourceBytes || sourceBytes.length === 0) {
      return;
    }
    const pageCommitted = textEdits.filter(
      (e) =>
        e.pageNumber === pageNumber &&
        !e.isNewBox &&
        !e.whiteoutOnly &&
        e.id !== activeEdit?.id
    );
    const activeHasCommittedEntry = Boolean(activeEdit && textEdits.some((e) => e.id === activeEdit.id));
    const activeIsDirty = Boolean(
      activeEdit &&
        (activeEdit.newText !== activeEdit.originalText ||
          Boolean(activeEdit.userModifiedFontSize) ||
          Boolean(activeEdit.userModifiedColor) ||
          Boolean(activeEdit.userModifiedStyle))
    );
    const activeSurgicalEdit: PdfTextEditItem[] =
      activeEdit &&
      activeEdit.pageNumber === pageNumber &&
      !activeEdit.isNewBox &&
      !activeEdit.whiteoutOnly &&
      (activeIsDirty || activeHasCommittedEntry)
        ? [
            {
              ...activeEdit,
              whiteoutOnly: false,
              allowFallbackFill: false,
            },
          ]
        : [];
    const previewEdits: PdfTextEditItem[] = [
      ...pageCommitted.map((e) => ({...e, allowFallbackFill: false})),
      ...activeSurgicalEdit,
    ];

    const getReusableOffscreen = (): HTMLCanvasElement => {
      if (!offscreenCanvasRef.current) {
        offscreenCanvasRef.current = document.createElement('canvas');
      }
      return offscreenCanvasRef.current;
    };

    if (previewEdits.length === 0) {
      if (!surgicalCanvasWasDirtyRef.current) return;
      const seq = ++surgicalPreviewSeqRef.current;
      let cancelled = false;
      let restoreRenderTask: {promise: Promise<void>; cancel?: () => void} | null = null;
      const doc = pdfDoc as {
        getPage?: (n: number) => Promise<{
          getViewport: (o: {scale: number}) => {width: number; height: number};
          render: (o: {
            canvas: HTMLCanvasElement;
            canvasContext: CanvasRenderingContext2D;
            viewport: {width: number; height: number};
          }) => {
            promise: Promise<void>;
            cancel?: () => void;
          };
          cleanup?: () => void;
        }>;
      } | null;
      if (!doc?.getPage) return;
      (async () => {
        let page: Awaited<ReturnType<NonNullable<typeof doc.getPage>>> | null = null;
        try {
          page = await doc.getPage!(pageNumber);
          if (cancelled || seq !== surgicalPreviewSeqRef.current || !canvasRef.current || !page) return;
          const baseVp = page.getViewport({scale: 1});
          const dpr = Math.min(2.5, Math.max(1, window.devicePixelRatio || 1));
          const targetWidth = Math.min(2000, Math.max(1100, 960 * dpr));
          const targetScale = Math.min(3.0, Math.max(1.2, targetWidth / Math.max(1, baseVp.width)));
          const vp = page.getViewport({scale: targetScale});
          const off = getReusableOffscreen();
          off.width = Math.round(vp.width);
          off.height = Math.round(vp.height);
          const offCtx = off.getContext('2d');
          if (offCtx) {
            restoreRenderTask = page.render({canvas: off, canvasContext: offCtx, viewport: vp});
            await restoreRenderTask.promise;
            if (!cancelled && seq === surgicalPreviewSeqRef.current && canvasRef.current) {
              const dst = canvasRef.current;
              if (dst.width !== off.width) dst.width = off.width;
              if (dst.height !== off.height) dst.height = off.height;
              const dstCtx = dst.getContext('2d', {willReadFrequently: true});
              dstCtx?.drawImage(off, 0, 0);
              surgicalCanvasWasDirtyRef.current = false;
              setSurgicallyRenderedIds(new Set());
            }
          }
        } catch {
          // ignore cancelled/transient restore
        } finally {
          page?.cleanup?.();
        }
      })();
      return () => {
        cancelled = true;
        try {
          restoreRenderTask?.cancel?.();
        } catch {
          // ignore
        }
      };
    }

    const seq = ++surgicalPreviewSeqRef.current;
    let cancelled = false;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    let previewDoc: pdfjsLib.PDFDocumentProxy | null = null;
    let activeRenderTask: {promise: Promise<void>; cancel?: () => void} | null = null;
    const isTypingActive = Boolean(activeEdit && activeEdit.pageNumber === pageNumber);
    const debounceMs = isTypingActive ? (imeComposingRef.current ? 500 : 240) : 0;
    const timer = window.setTimeout(() => {
      if (cancelled || seq !== surgicalPreviewSeqRef.current) return;
      (async () => {
        try {
          let previewBytes: Uint8Array | null = null;
          let surgicalIds: string[] = [];

          // 1) Try Morph native Rust/WASM PDF core first (true COS CoW, exact fonts, zero white boxes)
          try {
            const pW = Math.max(1, pageSizeRef.current.w);
            const pH = Math.max(1, pageSizeRef.current.h);
            const coreInputs: MorphPdfCoreEditInput[] = previewEdits.map((ed) => {
              const x0 = ed.rect.x * pW;
              const x1 = (ed.rect.x + ed.rect.w) * pW;
              const y1 = pH - ed.rect.y * pH;
              const y0 = pH - (ed.rect.y + ed.rect.h) * pH;
              const isClear = ed.newText.trim().length === 0;
              return {
                id: ed.id,
                pageIndex: pageNumber - 1,
                rect: [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)],
                originalText: ed.originalText,
                newText: isClear ? '' : ed.newText,
                clearOnly: isClear,
                fontSize: !isClear && ed.userModifiedFontSize ? Math.max(3, Math.min(200, ed.fontSize)) : undefined,
                bold: !isClear && ed.userModifiedStyle ? Boolean(ed.bold) : undefined,
                color: !isClear && ed.userModifiedColor ? hexToUnitRgb(ed.textColor) : undefined,
              };
            });
            const coreRep = await applyMorphPdfCoreEdits(sourceBytes, coreInputs);
            if (coreRep && coreRep.appliedIds.length > 0 && coreRep.bytes.length > 0) {
              previewBytes = coreRep.bytes;
              surgicalIds = coreRep.appliedIds;
            }
          } catch {
            // fall back cleanly
          }

          // 2) Fallback to TypeScript surgical engine if WASM core skipped or unavailable
          if (!previewBytes || surgicalIds.length === 0) {
            const report = await applyPdfTextAndOverlayEditsWithReport(sourceBytes, {
              textEdits: previewEdits,
              shapes: [],
              stamps: [],
            });
            previewBytes = report.bytes;
            surgicalIds = report.surgicalEditIds ?? [];
          }

          if (cancelled || seq !== surgicalPreviewSeqRef.current) return;
          if (!previewBytes || previewBytes.length === 0 || surgicalIds.length === 0) {
            setSurgicallyRenderedIds(new Set());
            return;
          }
          const pdfJsData =
            previewBytes.byteOffset === 0 && previewBytes.byteLength === previewBytes.buffer.byteLength
              ? previewBytes
              : previewBytes.slice();
          loadingTask = pdfjsLib.getDocument({data: pdfJsData});
          previewDoc = await loadingTask.promise;
          if (cancelled || seq !== surgicalPreviewSeqRef.current) return;
          const page = await previewDoc.getPage(pageNumber);
          try {
            if (cancelled || seq !== surgicalPreviewSeqRef.current || !canvasRef.current) return;
            const baseVp = page.getViewport({scale: 1});
            const dpr = Math.min(2.5, Math.max(1, window.devicePixelRatio || 1));
            const targetWidth = isTypingActive
              ? Math.min(1300, Math.max(820, 760 * dpr))
              : Math.min(2000, Math.max(1100, 960 * dpr));
            const targetScale = Math.min(3.0, Math.max(1.2, targetWidth / Math.max(1, baseVp.width)));
            const vp = page.getViewport({scale: targetScale});
            const off = getReusableOffscreen();
            off.width = Math.round(vp.width);
            off.height = Math.round(vp.height);
            const offCtx = off.getContext('2d');
            if (offCtx) {
              activeRenderTask = page.render({canvas: off, canvasContext: offCtx, viewport: vp});
              await activeRenderTask.promise;
              if (!cancelled && seq === surgicalPreviewSeqRef.current && canvasRef.current) {
                const dst = canvasRef.current;
                if (dst.width !== off.width) dst.width = off.width;
                if (dst.height !== off.height) dst.height = off.height;
                const dstCtx = dst.getContext('2d', {willReadFrequently: true});
                dstCtx?.drawImage(off, 0, 0);
                surgicalCanvasWasDirtyRef.current = true;
                setSurgicallyRenderedIds(new Set(surgicalIds));
              }
            }
          } finally {
            page.cleanup();
          }
        } catch {
          if (!cancelled && seq === surgicalPreviewSeqRef.current) {
            setSurgicallyRenderedIds(new Set());
          }
        } finally {
          try {
            await previewDoc?.cleanup();
          } catch {
            // ignore
          }
          try {
            await loadingTask?.destroy();
          } catch {
            // ignore
          }
        }
      })();
    }, debounceMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      try {
        activeRenderTask?.cancel?.();
      } catch {
        // ignore
      }
      try {
        void loadingTask?.destroy();
      } catch {
        // ignore
      }
    };
  }, [
    sourceBytes,
    pdfDoc,
    pageNumber,
    isEncryptedPdf,
    loadingPage,
    textEdits,
    activeEdit?.id,
    activeEdit?.newText,
    activeEdit?.fontSize,
    activeEdit?.bold,
    activeEdit?.italic,
    activeEdit?.textColor,
    imeTick,
  ]);

  const handleRunOcr = async () => {
    if (!canvasRef.current || runningOcr) return;
    setRunningOcr(true);
    setOcrProgress({current: pageNumber, total: totalPages});
    setStatusMsg(isTr ? 'Taranmış sayfa OCR ile okunuyor…' : 'Scanning page with OCR…');
    try {
      const ocrBlocks = await extractOcrEditableBlocks(
        canvasRef.current,
        pageSizeRef.current.w,
        pageSizeRef.current.h,
        pageNumber,
        defaultOcrLang,
        ocrMarginPct > 0 ? {topPct: ocrMarginPct, bottomPct: ocrMarginPct} : undefined
      );
      ocrBlocksByPageRef.current.set(pageNumber, ocrBlocks);
      setBlocks(ocrBlocks);
      let countSum = 0;
      for (const list of ocrBlocksByPageRef.current.values()) countSum += list.length;
      setOcrLineCount(countSum);
      if (countSum > 0) setEmbedSearchableOcr(true);
      setStatusMsg(
        ocrBlocks.length > 0
          ? isTr
            ? `${ocrBlocks.length} düzenlenebilir satır bulundu. Kaydederken görünmez aranabilir metin katmanı eklenebilir.`
            : `Found ${ocrBlocks.length} editable lines. You can save with an invisible searchable OCR text layer.`
          : isTr
            ? 'OCR metin bulamadı.'
            : 'OCR found no text.'
      );
    } catch {
      setStatusMsg(isTr ? 'OCR çalıştırılamadı.' : 'Could not run OCR.');
    } finally {
      setRunningOcr(false);
      setOcrProgress(null);
    }
  };

  const handleRunBatchOcr = async () => {
    const doc = pdfDoc as {getPage?: (n: number) => Promise<unknown>} | null;
    if (!doc?.getPage || runningOcr) return;
    setRunningOcr(true);
    let totalLines = 0;
    try {
      for (let p = 1; p <= totalPages; p++) {
        setOcrProgress({current: p, total: totalPages});
        setStatusMsg(isTr ? `Toplu OCR · Sayfa ${p} / ${totalPages}` : `Batch OCR · Page ${p} / ${totalPages}`);
        type BatchPageProxy = {
          getViewport: (o: {scale: number}) => {width: number; height: number};
          render: (o: {canvasContext: CanvasRenderingContext2D; viewport: {width: number; height: number}}) => {promise: Promise<void>};
          cleanup?: () => void;
        };
        const page = (await doc.getPage(p)) as BatchPageProxy;
        const offCanvas = document.createElement('canvas');
        try {
          const baseVp = page.getViewport({scale: 1});
          const vp = page.getViewport({scale: 1.5});
          offCanvas.width = Math.max(1, Math.round(vp.width));
          offCanvas.height = Math.max(1, Math.round(vp.height));
          const ctx = offCanvas.getContext('2d');
          if (ctx) {
            await page.render({canvasContext: ctx, viewport: vp}).promise;
            const ocrBlocks = await extractOcrEditableBlocks(
              offCanvas,
              baseVp.width,
              baseVp.height,
              p,
              defaultOcrLang,
              ocrMarginPct > 0 ? {topPct: ocrMarginPct, bottomPct: ocrMarginPct} : undefined
            );
            totalLines += ocrBlocks.length;
            ocrBlocksByPageRef.current.set(p, ocrBlocks);
            if (p === pageNumber) setBlocks(ocrBlocks);
          }
        } finally {
          page.cleanup?.();
          offCanvas.width = 0;
          offCanvas.height = 0;
        }
      }
      let countSum = 0;
      for (const list of ocrBlocksByPageRef.current.values()) countSum += list.length;
      setOcrLineCount(countSum);
      if (countSum > 0) setEmbedSearchableOcr(true);
      setStatusMsg(
        isTr
          ? `Toplu OCR tamamlandı: ${totalPages} sayfa, ${totalLines} satır. Aranabilir PDF olarak kaydedebilirsiniz.`
          : `Batch OCR complete: ${totalPages} page(s), ${totalLines} line(s). Ready to save as searchable PDF.`
      );
    } catch {
      setStatusMsg(isTr ? 'Toplu OCR çalıştırılamadı.' : 'Could not run batch OCR.');
    } finally {
      setRunningOcr(false);
      setOcrProgress(null);
    }
  };

  const commitEditNow = (ed: PdfTextEditItem) => {
    if (!shouldKeepEdit(ed)) {
      const existing = textEdits.find((e) => e.id === ed.id) ?? null;
      if (existing) {
        setTextEdits((prev) => prev.filter((e) => e.id !== ed.id));
        setUndoStack((prev) =>
          [
            ...prev,
            {kind: 'text' as const, id: ed.id, prev: {...existing, rect: {...existing.rect}}},
          ].slice(-100)
        );
      }
      return;
    }
    const next = commitTextEditWithHistory(textEdits, undoStack, ed);
    setTextEdits(next.edits);
    setUndoStack(next.undoStack);
  };

  const hasUnsavedDraftChanges = (ed: PdfTextEditItem | null): boolean => {
    if (!ed) return false;
    return (
      ed.newText !== ed.originalText ||
      Boolean(ed.userModifiedFontSize) ||
      Boolean(ed.userModifiedColor) ||
      Boolean(ed.userModifiedStyle)
    );
  };

  const openBlockEditor = (block: PdfTextBlock) => {
    if (isEncryptedPdf) return;
    if (activeEdit && activeEdit.id !== block.id) {
      if (hasUnsavedDraftChanges(activeEdit)) {
        setStatusMsg(
          isTr
            ? 'Önce açık metin düzenlemesinde Uygula veya İptal’e dokunun.'
            : 'Apply or Cancel the active text edit first.'
        );
        return;
      }
      setActiveEdit(null);
    }
    const existing = textEdits.find((e) => e.id === block.id);
    if (existing) {
      setActiveEdit({...existing});
      return;
    }
    const sampled = sampleCanvasBoxColors(canvasRef.current, block.rect);
    const baseEdit: PdfTextEditItem = {
      id: block.id,
      pageNumber,
      rect: block.rect,
      originalText: block.text,
      newText: block.text,
      bgColor: sampled.bgColor,
      textColor: sampled.textColor,
      fontSize: Math.max(3, Math.min(96, Math.round(block.fontSize * 10) / 10)),
      fontFamily: block.fontFamily,
      bold: block.bold,
      italic: block.italic,
      isNewBox: false,
      userModifiedFontSize: false,
      userModifiedColor: false,
      userModifiedStyle: false,
    };
    setActiveEdit(baseEdit);

    const targetId = block.id;
    const targetPage = pageNumber;
    const baseFontSize = block.fontSize;
    void (async () => {
      try {
        const doc = await getProbeDoc();
        const probed = doc
          ? await probePdfBlockTrueStyle(sourceBytes, pageNumber, block.rect, doc)
          : await probePdfBlockTrueStyle(sourceBytes, pageNumber, block.rect);
        if (!probed) return;
        setActiveEdit((cur) => {
          if (!cur || cur.id !== targetId || cur.pageNumber !== targetPage) return cur;
          // Do not mutate style/size while the user has already started typing or changed styles
          if (cur.newText !== cur.originalText) return cur;
          const probedSizeConsistent =
            probed.fontSize >= 3 &&
            probed.fontSize <= Math.max(baseFontSize * 1.35, baseFontSize + 4) &&
            probed.fontSize >= baseFontSize * 0.65;
          const nextFontSize =
            !cur.userModifiedFontSize && probedSizeConsistent
              ? Math.max(3, Math.min(96, Math.round(probed.fontSize * 10) / 10))
              : cur.fontSize;
          return {
            ...cur,
            textColor: !cur.userModifiedColor && probed.textColor ? probed.textColor : cur.textColor,
            fontSize: nextFontSize,
            fontFamily: !cur.userModifiedStyle ? probed.fontFamily : cur.fontFamily,
            bold: !cur.userModifiedStyle ? probed.bold : cur.bold,
            italic: !cur.userModifiedStyle ? probed.italic : cur.italic,
          };
        });
      } catch (err) {
        if (import.meta.env.DEV) {
          console.warn('[PdfDirectEditModal] Style probe failed; keeping heuristic block style.', err);
        }
      }
    })();
  };

  const pushUndo = (entry: Exclude<PdfTextUndoEntry, {kind: 'text'}>) => {
    setUndoStack((prev) => [...prev.filter((u) => u.id !== entry.id), entry].slice(-100));
  };

  const commitActiveEdit = () => {
    if (!activeEdit) return;
    commitEditNow(activeEdit);
    setActiveEdit(null);
  };

  const clearActivePointerGestures = () => {
    setDragStart(null);
    setDragNow(null);
    setInkActivePath(null);
    setDraggingOverlay(null);
  };

  const selectToolMode = (mode: EditorToolMode) => {
    if (activeEdit && mode !== 'edit_text') {
      if (hasUnsavedDraftChanges(activeEdit)) {
        setStatusMsg(
          isTr
            ? 'Araç değiştirmeden önce açık düzenlemede Uygula veya İptal’e dokunun.'
            : 'Apply or Cancel the active edit before switching tools.'
        );
        return;
      }
      setActiveEdit(null);
    }
    clearActivePointerGestures();
    hideLoupe();
    setToolMode(mode);
  };

  const changePage = (next: number) => {
    if (activeEdit) {
      if (hasUnsavedDraftChanges(activeEdit)) {
        setStatusMsg(
          isTr
            ? 'Sayfa değiştirmeden önce açık düzenlemede Uygula veya İptal’e dokunun.'
            : 'Apply or Cancel the active edit before changing pages.'
        );
        return;
      }
      setActiveEdit(null);
    }
    clearActivePointerGestures();
    hideLoupe();
    setPageNumber(next);
  };

  const getNormPoint = (e: React.PointerEvent<HTMLDivElement>): {x: number; y: number} | null => {
    const el = stageRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleStagePointerDown = async (e: React.PointerEvent<HTMLDivElement>) => {
    if (isEncryptedPdf) return;
    if (toolMode === 'edit_text') return;
    const pt = getNormPoint(e);
    if (!pt) return;

    if (toolMode === 'eraser') {
      // F-69: hit-test shapes so eraser can delete vector shapes as well as text/stamps
      const hitThreshold = 0.035;
      const distToSegment = (px: number, py: number, x1: number, y1: number, x2: number, y2: number) => {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const lenSq = dx * dx + dy * dy;
        if (lenSq < 1e-8) return Math.hypot(px - x1, py - y1);
        const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
        return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
      };
      const targetShape = [...pageShapes].reverse().find((s) => {
        if (s.kind === 'rect' || s.kind === 'circle') {
          const minX = Math.min(s.x1, s.x2) - hitThreshold;
          const maxX = Math.max(s.x1, s.x2) + hitThreshold;
          const minY = Math.min(s.y1, s.y2) - hitThreshold;
          const maxY = Math.max(s.y1, s.y2) + hitThreshold;
          return pt.x >= minX && pt.x <= maxX && pt.y >= minY && pt.y <= maxY;
        }
        return distToSegment(pt.x, pt.y, s.x1, s.y1, s.x2, s.y2) <= hitThreshold;
      });
      if (targetShape) {
        setShapes((prev) => prev.filter((s) => s.id !== targetShape.id));
        setUndoStack((prev) =>
          [...prev, {kind: 'shape' as const, id: targetShape.id, deletedItem: {...targetShape}}].slice(-100)
        );
        setStatusMsg(isTr ? 'Şekil silindi.' : 'Shape deleted.');
      }
      return;
    }

    if (toolMode === 'new_box') {
      if (isEncryptedPdf) return;
      const rect: NormRect = {x: Math.min(0.7, pt.x), y: Math.min(0.92, pt.y), w: 0.28, h: 0.045};
      const sampled = sampleCanvasBoxColors(canvasRef.current, rect);
      setActiveEdit({
        id: `newbox-${Date.now()}`,
        pageNumber,
        rect,
        originalText: '',
        newText: '',
        bgColor: 'transparent',
        textColor: sampled.textColor,
        fontSize: 13,
        fontFamily: 'sans',
        bold: false,
        italic: false,
        isNewBox: true,
        userModifiedFontSize: true,
        userModifiedColor: true,
        userModifiedStyle: true,
      });
      return;
    }

    if (toolMode === 'stamp') {
      const preset = STAMP_PRESETS[stampPresetIdx] || STAMP_PRESETS[0];
      const id = `stamp-${Date.now()}`;
      const stamp: PdfStampOverlay = {
        id,
        pageNumber,
        rect: {x: Math.max(0.02, Math.min(0.68, pt.x - 0.14)), y: Math.max(0.02, Math.min(0.9, pt.y - 0.03)), w: 0.3, h: 0.06},
        kind: 'text_stamp',
        label: isTr ? preset.labelTr : preset.labelEn,
        includeDate: stampWithDate,
        color: preset.color,
        opacity: 0.9,
      };
      setStamps((prev) => [...prev, stamp]);
      pushUndo({kind: 'stamp', id});
      return;
    }

    if (toolMode === 'form_field') {
      const id = `field-${Date.now()}`;
      const isCb = formFieldKind === 'checkbox';
      const w = isCb ? 0.045 : 0.28;
      const h = isCb ? 0.032 : 0.045;
      const opts =
        formFieldKind === 'dropdown'
          ? formFieldOptions
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : undefined;
      const spec: PdfNewFormFieldSpec = {
        kind: formFieldKind,
        name: formFieldLabel.trim() || undefined,
        x: Math.max(0.01, Math.min(1 - w - 0.01, pt.x - w / 2)),
        y: Math.max(0.01, Math.min(1 - h - 0.01, pt.y - h / 2)),
        width: w,
        height: h,
        normalized: true,
        options: opts && opts.length > 0 ? opts : undefined,
      };
      setNewFormFields((prev) => [...prev, {id, pageNumber, spec}]);
      pushUndo({kind: 'form', id});
      setStatusMsg(
        isTr
          ? `${formFieldKind === 'text' ? 'Metin' : formFieldKind === 'checkbox' ? 'Onay kutusu' : 'Açılır liste'} form alanı eklendi.`
          : `Added ${formFieldKind} form field.`
      );
      return;
    }

    if (toolMode === 'annotate') {
      if (annotKind === 'Text') {
        const id = `annot-${Date.now()}`;
        const draft: PdfBatchAnnotationDraft = {
          id,
          pageNumber,
          kind: 'Text',
          point: pt,
          color: hexToRgb01(annotColorHex),
          author: 'MorphMobile',
          note: annotNoteText.trim() || (isTr ? 'Yapışkan not' : 'Sticky note'),
          icon: 'Comment',
        };
        setDraftAnnots((prev) => [...prev, draft]);
        pushUndo({kind: 'annot', id});
        setStatusMsg(isTr ? 'Yapışkan not eklendi.' : 'Sticky note placed.');
        return;
      }
      if (annotKind === 'Ink') {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore unsupported capture
        }
        setInkActivePath([[pt.x, pt.y]]);
        return;
      }
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore unsupported capture
      }
      setDragStart(pt);
      setDragNow(pt);
      return;
    }

    if (toolMode === 'shape' || toolMode === 'whiteout') {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore unsupported capture
      }
      setDragStart(pt);
      setDragNow(pt);
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (inkActivePath) {
      const pt = getNormPoint(e);
      if (pt) {
        const last = inkActivePath[inkActivePath.length - 1];
        if (!last || Math.hypot(pt.x - last[0], pt.y - last[1]) >= 0.004) {
          setInkActivePath((prev) => (prev ? [...prev, [pt.x, pt.y]] : [[pt.x, pt.y]]));
        }
      }
      return;
    }
    if (!dragStart) return;
    const pt = getNormPoint(e);
    if (pt) setDragNow(pt);
  };

  const handleStagePointerUp = async () => {
    if (inkActivePath) {
      const path = inkActivePath;
      setInkActivePath(null);
      if (path.length >= 2) {
        const id = `annot-ink-${Date.now()}`;
        const draft: PdfBatchAnnotationDraft = {
          id,
          pageNumber,
          kind: 'Ink',
          paths: [path],
          color: hexToRgb01(annotColorHex),
          author: 'MorphMobile',
          note: annotNoteText.trim() || undefined,
          strokeWidth: 2,
        };
        setDraftAnnots((prev) => [...prev, draft]);
        pushUndo({kind: 'annot', id});
      }
      return;
    }

    if (!dragStart || !dragNow) return;
    const x1 = dragStart.x;
    const y1 = dragStart.y;
    const x2 = dragNow.x;
    const y2 = dragNow.y;
    setDragStart(null);
    setDragNow(null);
    if (Math.hypot(x2 - x1, y2 - y1) < 0.015) return;

    const normBox: NormRect = {
      x: Math.min(x1, x2),
      y: Math.min(y1, y2),
      w: Math.abs(x2 - x1),
      h: Math.abs(y2 - y1),
    };

    if (toolMode === 'whiteout') {
      const id = `whiteout-${Date.now()}`;
      let sampledBg = '#ffffff';
      try {
        sampledBg = sampleCanvasBoxColors(canvasRef.current, normBox).bgColor;
      } catch {
        sampledBg = '#ffffff';
      }
      const edit: PdfTextEditItem = {
        id,
        pageNumber,
        rect: normBox,
        originalText: '',
        newText: '',
        bgColor: sampledBg,
        textColor: '#111827',
        fontSize: 12,
        whiteoutOnly: true,
      };
      const next = commitTextEditWithHistory(textEdits, undoStack, edit);
      setTextEdits(next.edits);
      setUndoStack(next.undoStack);
    } else if (toolMode === 'shape') {
      const id = `shape-${Date.now()}`;
      setShapes((prev) => [
        ...prev,
        {id, pageNumber, kind: shapeKind, x1, y1, x2, y2, strokeColor, strokeWidth: 2.5},
      ]);
      pushUndo({kind: 'shape', id});
    } else if (toolMode === 'annotate' && annotKind !== 'Text' && annotKind !== 'Ink') {
      const id = `annot-${Date.now()}`;
      const draft: PdfBatchAnnotationDraft = {
        id,
        pageNumber,
        kind: annotKind,
        rect: normBox,
        color: hexToRgb01(annotColorHex),
        author: 'MorphMobile',
        note:
          annotNoteText.trim() ||
          (annotKind === 'FreeText' ? (isTr ? 'Serbest not' : 'Free text note') : undefined),
      };
      setDraftAnnots((prev) => [...prev, draft]);
      pushUndo({kind: 'annot', id});
    }
  };

  const handleAddImageStamp = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const mime = f.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
    const bytes = new Uint8Array(await f.arrayBuffer());
    const id = `imgstamp-${Date.now()}`;
    setStamps((prev) => [
      ...prev,
      {
        id,
        pageNumber,
        rect: {x: 0.35, y: 0.35, w: 0.28, h: 0.16},
        kind: 'image',
        imageBytes: bytes,
        imageMime: mime,
        opacity: 1,
      },
    ]);
    pushUndo({kind: 'stamp', id});
  };

  const handleInsertBlankPage = (style: 'blank' | 'lined') => {
    const id = `blank-${Date.now()}`;
    setBlankPages((prev) => [...prev, {afterPageNumber: pageNumber, style}]);
    pushUndo({kind: 'blank', id});
    setStatusMsg(
      isTr
        ? `Sayfa ${pageNumber} sonrasına ${style === 'lined' ? 'çizgili' : 'boş'} sayfa kuyruğa eklendi.`
        : `Queued ${style} page after page ${pageNumber}.`
    );
  };

  const handleUndo = () => {
    if (activeEdit && hasUnsavedDraftChanges(activeEdit)) {
      setStatusMsg(
        isTr
          ? 'Geri almadan önce açık düzenlemede Uygula veya İptal’e dokunun.'
          : 'Apply or Cancel the active edit before undoing.'
      );
      return;
    }
    const res = undoLastTextEditSnapshot(textEdits, undoStack);
    if (!res.popped) return;
    setUndoStack(res.undoStack);
    if (res.popped.kind === 'text') {
      setTextEdits(res.edits);
      if (activeEdit && activeEdit.id === res.popped.id) {
        setActiveEdit(res.popped.prev ? {...res.popped.prev} : null);
      }
    } else if (res.popped.kind === 'shape') {
      const deleted = res.popped.deletedItem as PdfShapeOverlay | undefined;
      if (deleted) {
        setShapes((prev) => (prev.some((x) => x.id === deleted.id) ? prev : [...prev, deleted]));
      } else {
        setShapes((prev) => prev.filter((x) => x.id !== res.popped!.id));
      }
    } else if (res.popped.kind === 'stamp') {
      const deleted = res.popped.deletedItem as PdfStampOverlay | undefined;
      if (deleted) {
        setStamps((prev) => (prev.some((x) => x.id === deleted.id) ? prev : [...prev, deleted]));
      } else {
        setStamps((prev) => prev.filter((x) => x.id !== res.popped!.id));
      }
    } else if (res.popped.kind === 'blank') {
      setBlankPages((prev) => prev.slice(0, -1));
    } else if (res.popped.kind === 'annot') {
      const deleted = res.popped.deletedItem as PdfBatchAnnotationDraft | undefined;
      if (deleted) {
        setDraftAnnots((prev) => (prev.some((x) => x.id === deleted.id) ? prev : [...prev, deleted]));
      } else {
        setDraftAnnots((prev) => prev.filter((x) => x.id !== res.popped!.id));
      }
    } else if (res.popped.kind === 'form') {
      const deleted = res.popped.deletedItem as QueuedFormField | undefined;
      if (deleted) {
        setNewFormFields((prev) => (prev.some((x) => x.id === deleted.id) ? prev : [...prev, deleted]));
      } else {
        setNewFormFields((prev) => prev.filter((x) => x.id !== res.popped!.id));
      }
    }
  };

  // Counter & Save strictly include only committed edits (never silently leak uncommitted drafts)
  const hasSearchableOcrPending = embedSearchableOcr && ocrLineCount > 0;
  const totalPendingChanges =
    textEdits.length +
    shapes.length +
    stamps.length +
    blankPages.length +
    draftAnnots.length +
    removedAnnotKeys.length +
    newFormFields.length +
    (hasSearchableOcrPending ? 1 : 0);

  const handleSave = async (
    fallbackPolicy: 'strict' | 'allow_fallback' | 'skip_fallback' = 'strict',
    cachedSession?: PendingFallbackSession | null
  ) => {
    if (activeEdit && hasUnsavedDraftChanges(activeEdit)) {
      setStatusMsg(
        isTr
          ? 'Kaydetmeden önce açık düzenlemede Uygula veya İptal’e dokunun.'
          : 'Apply or Cancel the active text edit before saving.'
      );
      return;
    }
    if (totalPendingChanges === 0 || saving) return;
    if (isEncryptedPdf) {
      setStatusMsg(
        isTr
          ? 'Şifreli PDF — metin düzenlemek için önce şifresini kaldırın.'
          : 'Encrypted PDF — remove password protection before editing text.'
      );
      return;
    }
    setSaving(true);
    try {
      const flow = await executePdfDirectSaveFlow(
        sourceBytes,
        {textEdits, shapes, stamps, blankPages},
        fallbackPolicy,
        cachedSession
      );

      if (flow.status === 'encrypted_blocked') {
        setIsEncryptedPdf(true);
        setStatusMsg(
          isTr
            ? 'Şifreli PDF — metin düzenlemek için önce şifresini kaldırın.'
            : 'Encrypted PDF — remove password protection before editing text.'
        );
        return;
      }

      if (flow.status === 'needs_fallback_confirm') {
        setPendingFallbackConfirm(flow.session);
        return;
      }

      let outBytes: Uint8Array = flow.bytes;
      const saveNotices: string[] = [];
      if (flow.reflowSkippedIds.length > 0) {
        saveNotices.push(
          isTr
            ? 'Karmaşık düzen/dönüş nedeniyle bazı satırlarda otomatik kaydırma (reflow) atlandı.'
            : 'Automatic reflow was skipped for some lines due to complex or rotated layout.'
        );
      }
      if (flow.partialWarningEditIds.length > 0) {
        saveNotices.push(
          isTr
            ? 'Bazı satırlarda kısmi metin bölme uygulandı; komşu metin korundu.'
            : 'Partial line split was applied on some runs while preserving neighbor text.'
        );
      }
      if (saveNotices.length > 0) {
        setStatusMsg(saveNotices.join(' '));
      }

      if (draftAnnots.length > 0 || removedAnnotKeys.length > 0) {
        const {applyPdfAnnotationsBatch} = await import('../engine/pdfAnnotations');
        outBytes = await applyPdfAnnotationsBatch(
          outBytes,
          draftAnnots,
          removedAnnotKeys.map((r) => ({pageNumber: r.pageNumber, annotIndex: r.index}))
        );
      }

      if (newFormFields.length > 0) {
        const {addFormFields} = await import('../engine/pdfProExtras');
        const byPage = new Map<number, PdfNewFormFieldSpec[]>();
        for (const item of newFormFields) {
          const list = byPage.get(item.pageNumber) || [];
          list.push(item.spec);
          byPage.set(item.pageNumber, list);
        }
        for (const [pNum, specs] of byPage.entries()) {
          outBytes = await addFormFields(outBytes, pNum - 1, specs);
        }
      }

      if (hasSearchableOcrPending) {
        const {appendInvisibleTextLayer} = await import('../engine/pdfContentEdit');
        const wordsByPage: Record<number, Array<{text: string; x: number; y: number; w: number; h: number; fontSize?: number}>> = {};
        for (const [pNum, ocrList] of ocrBlocksByPageRef.current.entries()) {
          if (ocrList.length > 0) {
            wordsByPage[pNum] = ocrList.map((b) => ({
              text: b.text,
              x: b.rect.x,
              y: b.rect.y,
              w: b.rect.w,
              h: b.rect.h,
              fontSize: b.fontSize,
            }));
          }
        }
        outBytes = await appendInvisibleTextLayer(outBytes, wordsByPage);
      }

      setPendingFallbackConfirm(null);
      const blob = new Blob([new Uint8Array(outBytes)], {type: 'application/pdf'});
      const base = fileName.replace(/\.pdf$/i, '') || 'document';
      onSavedPdf(blob, `${base}_duzenli.pdf`);
      onClose();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : isTr ? 'PDF kaydedilemedi.' : 'Could not save PDF.');
    } finally {
      setSaving(false);
    }
  };

  const pageEdits = textEdits.filter((e) => e.pageNumber === pageNumber);
  const pageShapes = shapes.filter((s) => s.pageNumber === pageNumber);
  const pageStamps = stamps.filter((s) => s.pageNumber === pageNumber);
  const pageDraftAnnots = draftAnnots.filter((a) => a.pageNumber === pageNumber);
  const pageNewFields = newFormFields.filter((f) => f.pageNumber === pageNumber);
  const activeExistingAnnots = existingAnnots.filter(
    (a) => !removedAnnotKeys.some((r) => r.pageNumber === a.pageNumber && r.index === a.index)
  );

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={isTr ? 'Doğrudan PDF Düzenleyici' : 'Direct PDF Editor'}
      className="fixed inset-0 z-[80] flex flex-col bg-[var(--surface)] text-[var(--ink)]"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-3 py-2.5 pt-[calc(var(--morph-safe-top,0px)+0.5rem)]">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            aria-label={isTr ? 'Kapat' : 'Close'}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--ink)]"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <p className="truncate text-xs font-bold">{isTr ? 'Doğrudan PDF Düzenleyici' : 'Direct PDF Editor'}</p>
            <p className="truncate text-[11px] text-[var(--muted)]">
              {isTr ? `Sayfa ${pageNumber}/${totalPages}` : `Page ${pageNumber}/${totalPages}`}
              {totalPendingChanges > 0 ? ` · ${totalPendingChanges} ${isTr ? 'değişiklik' : 'edits'}` : ''}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {undoStack.length > 0 && (
            <button
              type="button"
              onClick={handleUndo}
              aria-label={isTr ? 'Geri Al' : 'Undo'}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--ink)]"
            >
              <Undo2 className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            disabled={totalPendingChanges === 0 || saving || isEncryptedPdf}
            onClick={() => void handleSave('strict')}
            className="morph-accent-btn flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-bold whitespace-nowrap disabled:opacity-40"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            <span>{isTr ? 'PDF Kaydet' : 'Save PDF'}</span>
          </button>
        </div>
      </div>

      {/* C4: Persistent Encrypted PDF Guard Banner */}
      {isEncryptedPdf && (
        <div
          role="alert"
          className="flex items-center justify-center gap-2 border-b border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-700 dark:text-rose-200"
        >
          <Lock className="h-4 w-4 shrink-0" />
          <span>
            {isTr
              ? 'Şifreli PDF — metin düzenlemek için önce şifresini kaldırın'
              : 'Encrypted PDF — remove password protection before editing text'}
          </span>
        </div>
      )}

      {/* Mode Strip: single-row horizontally scrollable rail (collapses while activeEdit is open to maximize mobile canvas) */}
      {!activeEdit && (
      <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-[var(--line)] bg-[var(--inset)] px-2.5 py-1.5">
        {(
          [
            {id: 'edit_text', icon: Type, tr: 'Metin Düzenle', en: 'Edit Text'},
            {id: 'new_box', icon: Plus, tr: 'Metin Ekle', en: 'Add Text'},
            {id: 'whiteout', icon: Square, tr: 'Daksil', en: 'Whiteout'},
            {id: 'annotate', icon: Highlighter, tr: 'Yorum', en: 'Annotate'},
            {id: 'form_field', icon: CheckSquare, tr: 'Form Alanı', en: 'Form Field'},
            {id: 'shape', icon: ArrowRight, tr: 'Şekil', en: 'Shape'},
            {id: 'stamp', icon: Stamp, tr: 'Kaşe', en: 'Stamp'},
            {id: 'eraser', icon: Eraser, tr: 'Silgi', en: 'Eraser'},
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = toolMode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => selectToolMode(item.id)}
              className={`flex min-h-[40px] shrink-0 items-center gap-1 rounded-xl px-2.5 text-[11px] font-bold whitespace-nowrap ${
                active ? 'morph-accent-btn' : 'border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{isTr ? item.tr : item.en}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => handleInsertBlankPage('lined')}
          className="flex min-h-[40px] shrink-0 items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-semibold text-[var(--ink)] whitespace-nowrap"
        >
          <FilePlus2 className="h-3.5 w-3.5 shrink-0" />
          <span>{isTr ? '+ Sayfa' : '+ Page'}</span>
        </button>

        {ocrLineCount > 0 && (
          <label className="flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-2.5 text-[11px] font-bold text-[var(--accent-text)] whitespace-nowrap">
            <input
              type="checkbox"
              checked={embedSearchableOcr}
              onChange={(e) => setEmbedSearchableOcr(e.target.checked)}
            />
            <span>{isTr ? 'Aranabilir PDF olarak kaydet' : 'Save as Searchable PDF'}</span>
          </label>
        )}

        {blocks.length === 0 && !loadingPage && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={runningOcr}
              onClick={() => void handleRunOcr()}
              className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/12 px-2.5 text-[11px] font-bold text-[var(--accent-text)] whitespace-nowrap disabled:opacity-50"
            >
              {runningOcr ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ScanText className="h-3.5 w-3.5" />}
              <span>
                {runningOcr && ocrProgress
                  ? isTr
                    ? `Sayfa ${ocrProgress.current} / ${ocrProgress.total}`
                    : `Page ${ocrProgress.current} / ${ocrProgress.total}`
                  : isTr
                    ? 'OCR ile Metin Bul'
                    : 'Find Text via OCR'}
              </span>
            </button>
            {totalPages > 1 && (
              <button
                type="button"
                disabled={runningOcr}
                onClick={() => void handleRunBatchOcr()}
                className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-semibold text-[var(--ink)] whitespace-nowrap disabled:opacity-50"
              >
                <span>{isTr ? 'Tümünü Tara' : 'Scan All'}</span>
              </button>
            )}
            <div
              className="flex items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-1.5 py-0.5 text-[10.5px]"
              aria-label={isTr ? 'Üst/alt kenar boşluğu hariç tut' : 'Exclude header/footer margins'}
            >
              <span className="px-1 font-semibold text-[var(--muted)] whitespace-nowrap">
                {isTr ? 'Üst/Alt:' : 'Margin:'}
              </span>
              {([0, 8, 12] as const).map((pct) => (
                <button
                  key={pct}
                  type="button"
                  disabled={runningOcr}
                  onClick={() => setOcrMarginPct(pct)}
                  className={`h-7 rounded-lg px-2 font-bold whitespace-nowrap ${
                    ocrMarginPct === pct
                      ? 'morph-accent-btn'
                      : 'text-[var(--muted)] hover:bg-[var(--inset)]'
                  }`}
                >
                  {pct === 0 ? (isTr ? 'Kapalı' : 'Off') : `${pct}%`}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      )}

      {/* Secondary Sub-Options for Shape / Stamp */}
      {toolMode === 'shape' && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-[11px]">
          {(
            [
              {id: 'arrow', icon: ArrowRight, label: isTr ? 'Ok' : 'Arrow'},
              {id: 'rect', icon: Square, label: isTr ? 'Kutu' : 'Rect'},
              {id: 'circle', icon: Circle, label: isTr ? 'Daire' : 'Circle'},
              {id: 'line', icon: Minus, label: isTr ? 'Çizgi' : 'Line'},
            ] as const
          ).map((s) => {
            const Icon = s.icon;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setShapeKind(s.id)}
                className={`flex h-8 items-center gap-1 rounded-lg px-2 font-semibold ${
                  shapeKind === s.id ? 'morph-accent-btn' : 'border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{s.label}</span>
              </button>
            );
          })}
          {['#DC2626', '#2563EB', '#16A34A', '#111827'].map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              onClick={() => setStrokeColor(c)}
              className={`h-6 w-6 rounded-full border-2 ${strokeColor === c ? 'border-[var(--ink)] scale-110' : 'border-transparent'}`}
              style={{backgroundColor: c}}
            />
          ))}
        </div>
      )}

      {toolMode === 'stamp' && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-[11px]">
          {STAMP_PRESETS.map((p, idx) => (
            <button
              key={p.labelEn}
              type="button"
              onClick={() => setStampPresetIdx(idx)}
              className={`h-8 rounded-lg px-2 font-bold ${
                stampPresetIdx === idx ? 'morph-accent-btn' : 'border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
              }`}
            >
              {isTr ? p.labelTr : p.labelEn}
            </button>
          ))}
          <label className="flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2 font-semibold text-[var(--ink)]">
            <input type="checkbox" checked={stampWithDate} onChange={(e) => setStampWithDate(e.target.checked)} />
            <span>{isTr ? 'Tarih' : 'Date'}</span>
          </label>
          <label className="flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2 font-semibold text-[var(--ink)]">
            <ImagePlus className="h-3.5 w-3.5" />
            <span>{isTr ? 'Logo/Görsel' : 'Image'}</span>
            <input type="file" accept="image/png,image/jpeg" className="hidden" onChange={(e) => void handleAddImageStamp(e)} />
          </label>
        </div>
      )}

      {toolMode === 'annotate' && (
        <div className="space-y-1.5 border-b border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                {id: 'Highlight', tr: 'Vurgula', en: 'Highlight'},
                {id: 'Underline', tr: 'Altı Çizili', en: 'Underline'},
                {id: 'StrikeOut', tr: 'Üstü Çizili', en: 'StrikeOut'},
                {id: 'Text', tr: 'Yapışkan Not', en: 'Sticky Note'},
                {id: 'FreeText', tr: 'Serbest Metin', en: 'FreeText'},
                {id: 'Ink', tr: 'Serbest Kalem', en: 'Ink'},
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  clearActivePointerGestures();
                  setAnnotKind(opt.id);
                }}
                className={`flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 font-bold whitespace-nowrap ${
                  annotKind === opt.id
                    ? 'morph-accent-btn'
                    : 'border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                }`}
              >
                {opt.id === 'Ink' ? <PenLine className="h-3 w-3" /> : opt.id === 'Text' ? <MessageSquarePlus className="h-3 w-3" /> : null}
                <span>{isTr ? opt.tr : opt.en}</span>
              </button>
            ))}
            <div className="flex items-center gap-1.5 pl-1">
              {['#FACC15', '#22C55E', '#38BDF8', '#F43F5E', '#A855F7'].map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={c}
                  onClick={() => setAnnotColorHex(c)}
                  className={`h-6 w-6 rounded-full border-2 ${annotColorHex === c ? 'border-[var(--ink)] scale-110' : 'border-transparent'}`}
                  style={{backgroundColor: c}}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowAnnotsDrawer((v) => !v)}
              className="ml-auto flex min-h-[36px] items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2.5 font-bold text-[var(--ink)] whitespace-nowrap"
            >
              <span>
                {isTr
                  ? `Yorum Listesi (${activeExistingAnnots.length + draftAnnots.length})`
                  : `Annotations (${activeExistingAnnots.length + draftAnnots.length})`}
              </span>
            </button>
          </div>
          <div className="flex items-center gap-2">
            <input
              value={annotNoteText}
              onChange={(e) => setAnnotNoteText(e.target.value)}
              placeholder={
                annotKind === 'Text' || annotKind === 'FreeText'
                  ? isTr
                    ? 'Not metnini yazın, ardından sayfaya dokunun veya sürükleyin…'
                    : 'Type note text, then tap or drag on the page…'
                  : isTr
                    ? 'İsteğe bağlı yorum notu (eklemek için sayfada sürükleyin)…'
                    : 'Optional comment note (drag on page to apply)…'
              }
              className="h-9 min-w-0 flex-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs text-[var(--ink)]"
            />
          </div>
          {showAnnotsDrawer && (
            <div className="max-h-36 overflow-y-auto rounded-xl border border-[var(--line)] bg-[var(--inset)] p-2 space-y-1.5">
              {activeExistingAnnots.length === 0 && draftAnnots.length === 0 ? (
                <p className="text-center text-[11px] text-[var(--muted)]">
                  {isTr ? 'Bu PDF üzerinde kayıtlı yorum yok.' : 'No PDF annotations yet.'}
                </p>
              ) : (
                <>
                  {activeExistingAnnots.map((a) => (
                    <div
                      key={`ex-${a.pageNumber}-${a.index}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-bold text-[var(--ink)]">
                          S.{a.pageNumber} · {a.subtype}
                          {a.author ? ` · ${a.author}` : ''}
                        </p>
                        {a.contents && <p className="truncate text-[10.5px] text-[var(--muted)]">{a.contents}</p>}
                      </div>
                      <button
                        type="button"
                        aria-label={isTr ? 'Yorumu sil' : 'Delete annotation'}
                        onClick={() =>
                          setRemovedAnnotKeys((prev) => [...prev, {pageNumber: a.pageNumber, index: a.index}])
                        }
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  {draftAnnots.map((d) => (
                    <div
                      key={d.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[var(--accent)]/40 bg-[var(--surface)] px-2.5 py-1.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-bold text-[var(--accent-text)]">
                          {isTr ? 'Yeni' : 'New'} · S.{d.pageNumber} · {d.kind}
                        </p>
                        {d.note && <p className="truncate text-[10.5px] text-[var(--muted)]">{d.note}</p>}
                      </div>
                      <button
                        type="button"
                        aria-label={isTr ? 'Taslak yorumu sil' : 'Remove draft annotation'}
                        onClick={() => {
                          setDraftAnnots((prev) => prev.filter((x) => x.id !== d.id));
                          setUndoStack((prev) =>
                            [...prev, {kind: 'annot' as const, id: d.id, deletedItem: {...d}}].slice(-100)
                          );
                        }}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}
        </div>
      )}

      {toolMode === 'form_field' && (
        <div className="space-y-1.5 border-b border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                {id: 'text', tr: 'Metin Kutusu', en: 'Text Field'},
                {id: 'checkbox', tr: 'Onay Kutusu', en: 'CheckBox'},
                {id: 'dropdown', tr: 'Açılır Liste', en: 'Dropdown'},
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFormFieldKind(opt.id)}
                className={`flex min-h-[36px] items-center rounded-lg px-2.5 font-bold whitespace-nowrap ${
                  formFieldKind === opt.id
                    ? 'morph-accent-btn'
                    : 'border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                }`}
              >
                {isTr ? opt.tr : opt.en}
              </button>
            ))}
            <span className="text-[10.5px] text-[var(--muted)]">
              {isTr ? 'Eklemek için sayfada konuma dokunun.' : 'Tap anywhere on the page to place.'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={formFieldLabel}
              onChange={(e) => setFormFieldLabel(e.target.value)}
              placeholder={isTr ? 'Alan adı (isteğe bağlı, ör. ad_soyad)' : 'Field name (optional, e.g. full_name)'}
              className="h-9 min-w-[160px] flex-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs text-[var(--ink)]"
            />
            {formFieldKind === 'dropdown' && (
              <input
                value={formFieldOptions}
                onChange={(e) => setFormFieldOptions(e.target.value)}
                placeholder={isTr ? 'Seçenekler (virgülle)' : 'Options (comma-separated)'}
                className="h-9 min-w-[160px] flex-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs text-[var(--ink)]"
              />
            )}
          </div>
        </div>
      )}

      {statusMsg && (
        <div className="border-b border-[var(--line)] bg-[var(--inset)] px-3 py-1 text-center text-[11px] font-medium text-[var(--muted)]">
          {statusMsg}
        </div>
      )}

      {/* F-80: Zoom Control Bar kept outside horizontal scroll container */}
      <div className="flex items-center justify-center border-b border-[var(--line)] bg-[var(--surface)] px-3 py-1.5">
        <div className="flex items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-1.5 py-0.5 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => setZoomPct((z) => Math.max(50, z - 25))}
            aria-label={isTr ? 'Uzaklaştır' : 'Zoom out'}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ink)] hover:bg-[var(--surface)]"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-[42px] text-center font-mono-num text-[var(--ink)]">{zoomPct}%</span>
          <button
            type="button"
            onClick={() => setZoomPct((z) => Math.min(400, z + 25))}
            aria-label={isTr ? 'Yakınlaştır' : 'Zoom in'}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ink)] hover:bg-[var(--surface)]"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          {zoomPct !== 100 && (
            <button
              type="button"
              onClick={() => setZoomPct(100)}
              className="rounded-lg px-2 py-1 text-[10.5px] font-bold text-[var(--accent-text)] hover:bg-[var(--surface)]"
            >
              {isTr ? 'Sığdır' : 'Fit'}
            </button>
          )}
        </div>
      </div>

      {/* Interactive PDF Canvas Stage */}
      <div className="flex-1 overflow-auto bg-[var(--inset)] p-3">
        <div
          className="mx-auto flex flex-col items-center"
          style={{
            width: `${zoomPct}%`,
            maxWidth: `${((48 * zoomPct) / 100).toFixed(2)}rem`,
          }}
        >
          <div
            ref={stageRef}
            onPointerDown={(e) => {
              if (!activeEdit) updateLoupe(e.clientX, e.clientY);
              void handleStagePointerDown(e);
            }}
            onPointerMove={(e) => {
              if (!activeEdit && (loupePosRef.current || e.buttons > 0)) {
                updateLoupe(e.clientX, e.clientY);
              }
              if (draggingOverlay && stageRef.current) {
                const movedDist = Math.hypot(
                  e.clientX - draggingOverlay.startX,
                  e.clientY - draggingOverlay.startY
                );
                if (!draggingOverlay.moved && movedDist < 4) return;
                if (!draggingOverlay.moved) {
                  suppressNextClickRef.current = true;
                  setDraggingOverlay({...draggingOverlay, moved: true});
                }
                const r = stageRef.current.getBoundingClientRect();
                if (r.width > 0 && r.height > 0) {
                  const dx = (e.clientX - draggingOverlay.startX) / r.width;
                  const dy = (e.clientY - draggingOverlay.startY) / r.height;
                  const nx = Math.max(0, Math.min(1 - draggingOverlay.initRect.w, draggingOverlay.initRect.x + dx));
                  const ny = Math.max(0, Math.min(1 - draggingOverlay.initRect.h, draggingOverlay.initRect.y + dy));
                  if (draggingOverlay.kind === 'text') {
                    setTextEdits((prev) =>
                      prev.map((item) =>
                        item.id === draggingOverlay.id
                          ? {...item, rect: {...item.rect, x: nx, y: ny}}
                          : item
                      )
                    );
                  } else {
                    setStamps((prev) =>
                      prev.map((item) =>
                        item.id === draggingOverlay.id
                          ? {...item, rect: {...item.rect, x: nx, y: ny}}
                          : item
                      )
                    );
                  }
                }
                return;
              }
              handleStagePointerMove(e);
            }}
            onPointerUp={() => {
              hideLoupe();
              if (draggingOverlay) {
                if (draggingOverlay.moved) {
                  suppressNextClickRef.current = true;
                }
                setDraggingOverlay(null);
                return;
              }
              void handleStagePointerUp();
            }}
            onPointerCancel={() => {
              hideLoupe();
              setDraggingOverlay(null);
              setDragStart(null);
              setDragNow(null);
              setInkActivePath(null);
            }}
            onPointerLeave={() => {
              if (!draggingOverlay && !dragStart && !inkActivePath) hideLoupe();
            }}
            onLostPointerCapture={() => {
              hideLoupe();
              setDraggingOverlay(null);
              setDragStart(null);
              setDragNow(null);
              setInkActivePath(null);
            }}
            className={`relative w-full select-none overflow-hidden rounded-xl border border-[var(--line)] bg-white shadow-md ${
              toolMode === 'shape' ||
              toolMode === 'whiteout' ||
              toolMode === 'new_box' ||
              toolMode === 'annotate' ||
              toolMode === 'form_field'
                ? 'touch-none'
                : 'touch-manipulation'
            }`}
          >
            <canvas ref={canvasRef} className="block h-auto w-full" />

            {/* Clickable detected PDF text lines */}
            {toolMode === 'edit_text' &&
              !isEncryptedPdf &&
              blocks.map((block) => {
                const isActive = activeEdit?.id === block.id;
                if (isActive) return null;
                return (
                  <button
                    key={block.id}
                    type="button"
                    onClick={() => openBlockEditor(block)}
                    title={block.text}
                    className="absolute rounded-sm border border-sky-400/35 bg-sky-400/[0.04] transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:border-dashed [@media(hover:hover)_and_(pointer:fine)]:hover:border-sky-500/70 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-sky-400/10 focus-visible:border-sky-500 focus-visible:bg-sky-400/12"
                    style={{
                      left: `${block.rect.x * 100}%`,
                      top: `${block.rect.y * 100}%`,
                      width: `${block.rect.w * 100}%`,
                      height: `${block.rect.h * 100}%`,
                    }}
                  />
                );
              })}

            {/* C2: Live Opaque Preview of Committed Text Edits & Whiteouts */}
            {pageEdits.map((ed) => {
              if (activeEdit?.id === ed.id) return null;
              const liveStageW =
                stageWidthPx > 0
                  ? stageWidthPx
                  : stageRef.current?.getBoundingClientRect().width || pageSizeRef.current.w;
              const scaleRatio = liveStageW / Math.max(1, pageSizeRef.current.w);
              const edPageW = Math.max(1, pageSizeRef.current.w);
              const edOrigBoxW = ed.rect.w * edPageW;
              const edBaseFontPt = blocks.find((b) => b.id === ed.id)?.fontSize ?? ed.fontSize;
              const edMetricScale = computePreviewMetricScale(
                ed.originalText,
                edOrigBoxW,
                edBaseFontPt,
                ed.fontFamily,
                ed.bold,
                ed.italic,
                ed.isNewBox,
              );
              const edPreviewFontPt = Math.max(3, ed.fontSize * edMetricScale);
              const isSurgicallyRendered =
                !ed.isNewBox && !ed.whiteoutOnly && surgicallyRenderedIds.has(ed.id);
              return (
                <React.Fragment key={ed.id}>
                  {/* Opaque veil only when NOT surgically rendered onto the real PDF canvas (e.g. scanned/OCR PDFs) */}
                  {!isSurgicallyRendered && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute"
                      style={{
                        left: `${ed.rect.x * 100}%`,
                        top: `${ed.rect.y * 100}%`,
                        width: `${ed.rect.w * 100}%`,
                        height: `${ed.rect.h * 100}%`,
                        backgroundColor: ed.bgColor && ed.bgColor !== 'transparent' ? ed.bgColor : 'transparent',
                      }}
                    />
                  )}
                  <div
                    onPointerDown={(e) => {
                    if (toolMode === 'eraser') {
                      // F-79: prevent erasing both the text overlay and an underlying shape on the same event
                      e.stopPropagation();
                      return;
                    }
                    if (toolMode === 'edit_text' && ed.isNewBox && !isEncryptedPdf) {
                      e.stopPropagation();
                      try {
                        stageRef.current?.setPointerCapture(e.pointerId);
                      } catch {
                        // ignore unsupported capture
                      }
                      suppressNextClickRef.current = false;
                      setDraggingOverlay({
                        kind: 'text',
                        id: ed.id,
                        startX: e.clientX,
                        startY: e.clientY,
                        initRect: {...ed.rect},
                        moved: false,
                      });
                    }
                  }}
                  onClick={() => {
                    if (suppressNextClickRef.current) {
                      suppressNextClickRef.current = false;
                      return;
                    }
                    if (toolMode === 'eraser') {
                      setTextEdits((prev) => prev.filter((x) => x.id !== ed.id));
                      setUndoStack((prev) =>
                        [...prev, {kind: 'text' as const, id: ed.id, prev: {...ed, rect: {...ed.rect}}}].slice(-100)
                      );
                    } else if (toolMode === 'edit_text' && !isEncryptedPdf) {
                      if (activeEdit && activeEdit.id !== ed.id) {
                        if (hasUnsavedDraftChanges(activeEdit)) {
                          setStatusMsg(
                            isTr
                              ? 'Önce açık metin düzenlemesinde Uygula veya İptal’e dokunun.'
                              : 'Apply or Cancel the active text edit first.'
                          );
                          return;
                        }
                      }
                      setActiveEdit({...ed});
                    }
                  }}
                  className={`absolute box-border leading-[1.15] ${
                    ed.newText.includes('\n') || ed.originalText.includes('\n')
                      ? 'whitespace-pre-wrap break-normal'
                      : 'overflow-visible whitespace-nowrap'
                  } ${
                    toolMode === 'eraser'
                      ? 'cursor-pointer'
                      : ed.isNewBox
                        ? 'cursor-move touch-none'
                        : 'cursor-pointer'
                  }`}
                  style={{
                    left: `${ed.rect.x * 100}%`,
                    top: `${ed.rect.y * 100}%`,
                    minWidth: `${(ed.rect.w * Math.max(1, pageSizeRef.current.w)).toFixed(2)}px`,
                    width:
                      ed.newText.includes('\n') || ed.originalText.includes('\n')
                        ? `${(ed.rect.w * Math.max(1, pageSizeRef.current.w)).toFixed(2)}px`
                        : 'max-content',
                    maxWidth: `${Math.max(24, Math.max(1, pageSizeRef.current.w) - ed.rect.x * Math.max(1, pageSizeRef.current.w) - 4).toFixed(2)}px`,
                    minHeight: `${Math.max(
                      ed.rect.h * Math.max(1, pageSizeRef.current.h),
                      Math.max(3, ed.fontSize) * 1.15
                    ).toFixed(2)}px`,
                    maxHeight:
                      ed.newText.includes('\n') || ed.originalText.includes('\n') || ed.userModifiedFontSize
                        ? undefined
                        : `${Math.max(
                            ed.rect.h * Math.max(1, pageSizeRef.current.h),
                            Math.max(3, ed.fontSize) * 1.25
                          ).toFixed(2)}px`,
                    transform: `scale(${scaleRatio})`,
                    transformOrigin: 'top left',
                    backgroundColor: 'transparent',
                    color: isSurgicallyRendered ? 'transparent' : ed.textColor,
                    fontFamily: resolvePreviewFontFamily(ed.fontFamily),
                    fontSize: `${edPreviewFontPt.toFixed(2)}px`,
                    fontWeight: ed.bold ? 700 : 400,
                    fontStyle: ed.italic ? 'italic' : 'normal',
                    WebkitTextSizeAdjust: 'none',
                    textSizeAdjust: 'none',
                  }}
                >
                  {!ed.whiteoutOnly ? ed.newText : ''}
                </div>
                </React.Fragment>
              );
            })}

            {/* C1: In-Place On-Page Overlay Text Editor (unscaled PDF pt + transform:scale immune to WebView min-font-size) */}
            {activeEdit && activeEdit.pageNumber === pageNumber && (() => {
              const pageW = Math.max(1, pageSizeRef.current.w);
              const pageH = Math.max(1, pageSizeRef.current.h);
              const liveStageW =
                stageWidthPx > 0
                  ? stageWidthPx
                  : stageRef.current?.getBoundingClientRect().width || pageW;
              const scaleRatio = liveStageW / pageW;
              const boxWidthPct = activeEdit.isNewBox
                ? Math.max(activeEdit.rect.w * 100, 16)
                : activeEdit.rect.w * 100;
              const boxWidthPt = (boxWidthPct / 100) * pageW;
              const boxHeightPt = activeEdit.rect.h * pageH;
              const isMultiLineActive =
                activeEdit.newText.includes('\n') || activeEdit.originalText.includes('\n');
              const baseBlockFontSize =
                blocks.find((b) => b.id === activeEdit.id)?.fontSize ?? activeEdit.fontSize;
              const activeMetricScale = computePreviewMetricScale(
                activeEdit.originalText,
                boxWidthPt,
                baseBlockFontSize,
                activeEdit.fontFamily,
                activeEdit.bold,
                activeEdit.italic,
                activeEdit.isNewBox,
              );
              const activePreviewFontPt = Math.max(3, activeEdit.fontSize * activeMetricScale);
              const fontGrowth = Math.max(
                1,
                Math.max(3, activeEdit.fontSize) / Math.max(3, baseBlockFontSize),
              );
              const textLenGrowth = activeEdit.originalText.length
                ? Math.max(1, activeEdit.newText.length / activeEdit.originalText.length)
                : 1;
              const maxAvailWidthPt = Math.max(24, pageW - activeEdit.rect.x * pageW - 4);
              const activeTextareaWidthPt = isMultiLineActive
                ? boxWidthPt
                : Math.min(
                    maxAvailWidthPt,
                    Math.max(boxWidthPt * 1.35 + 12, boxWidthPt * fontGrowth * textLenGrowth * 1.25 + 16),
                  );
              const veilBg =
                activeEdit.bgColor && activeEdit.bgColor !== 'transparent'
                  ? activeEdit.bgColor
                  : '#ffffff';
              const isActiveSurgicallyErased =
                !activeEdit.isNewBox &&
                !activeEdit.whiteoutOnly &&
                surgicallyRenderedIds.has(activeEdit.id);
              const isUntouchedOriginalDraft =
                !activeEdit.isNewBox &&
                !activeEdit.whiteoutOnly &&
                activeEdit.newText === activeEdit.originalText &&
                !activeEdit.userModifiedFontSize &&
                !activeEdit.userModifiedStyle &&
                !activeEdit.userModifiedColor &&
                !textEdits.some((e) => e.id === activeEdit.id);
              return (
                <>
                  {/* Opaque veil only when old text could not be surgically erased from the PDF canvas */}
                  {!isActiveSurgicallyErased && !activeEdit.isNewBox && !isUntouchedOriginalDraft && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute rounded-sm"
                      style={{
                        left: `${activeEdit.rect.x * 100}%`,
                        top: `${activeEdit.rect.y * 100}%`,
                        width: `${boxWidthPct}%`,
                        minHeight: `${activeEdit.rect.h * 100}%`,
                        backgroundColor: veilBg,
                      }}
                    />
                  )}
                  <textarea
                    ref={inPlaceTextareaRef}
                    rows={1}
                    cols={1}
                    aria-label={isTr ? 'Sayfa üstünde metin düzenle' : 'Edit PDF text in place'}
                    value={activeEdit.newText}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                    onCompositionStart={() => {
                      imeComposingRef.current = true;
                    }}
                    onCompositionEnd={() => {
                      imeComposingRef.current = false;
                      setImeTick((n) => n + 1);
                    }}
                    onBlur={() => {
                      if (imeComposingRef.current) {
                        imeComposingRef.current = false;
                        setImeTick((n) => n + 1);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing || imeComposingRef.current) return;
                      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                        e.preventDefault();
                        commitActiveEdit();
                      }
                    }}
                    onChange={(e) => {
                      const nextVal = e.target.value;
                      setActiveEdit((cur) => (cur ? {...cur, newText: nextVal} : cur));
                    }}
                    placeholder={isTr ? 'Metni yazın (boş = sil)…' : 'Type text (empty = delete)…'}
                    className={`absolute z-20 m-0 box-border min-w-0 resize-none rounded-sm border-0 p-0 outline-none ring-2 ring-[var(--accent)] ${
                      activeEdit.newText.includes('\n') || activeEdit.originalText.includes('\n')
                        ? 'overflow-visible break-normal'
                        : 'overflow-visible whitespace-nowrap'
                    }`}
                    style={{
                      left: `${activeEdit.rect.x * 100}%`,
                      top: `${activeEdit.rect.y * 100}%`,
                      width: `${activeTextareaWidthPt.toFixed(2)}px`,
                      minHeight: `${Math.max(boxHeightPt, Math.max(3, activeEdit.fontSize) * 1.25).toFixed(2)}px`,
                      transform: `scale(${scaleRatio})`,
                      transformOrigin: 'top left',
                      backgroundColor: 'transparent',
                      color:
                        isActiveSurgicallyErased || isUntouchedOriginalDraft
                          ? 'transparent'
                          : activeEdit.textColor,
                      caretColor: activeEdit.textColor,
                      fontFamily: resolvePreviewFontFamily(activeEdit.fontFamily),
                      fontSize: `${activePreviewFontPt.toFixed(2)}px`,
                      lineHeight: 1.15,
                      fontWeight: activeEdit.bold ? 700 : 400,
                      fontStyle: activeEdit.italic ? 'italic' : 'normal',
                      WebkitTextSizeAdjust: 'none',
                      textSizeAdjust: 'none',
                    }}
                  />
                </>
              );
            })()}

            {/* Live Preview of Vector Shapes */}
            <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
              {pageShapes.map((s) => {
                const x1 = s.x1 * 100;
                const y1 = s.y1 * 100;
                const x2 = s.x2 * 100;
                const y2 = s.y2 * 100;
                if (s.kind === 'rect') {
                  return (
                    <rect
                      key={s.id}
                      x={Math.min(x1, x2)}
                      y={Math.min(y1, y2)}
                      width={Math.abs(x2 - x1)}
                      height={Math.abs(y2 - y1)}
                      fill="none"
                      stroke={s.strokeColor}
                      strokeWidth="0.6"
                    />
                  );
                }
                if (s.kind === 'circle') {
                  return (
                    <ellipse
                      key={s.id}
                      cx={(x1 + x2) / 2}
                      cy={(y1 + y2) / 2}
                      rx={Math.abs(x2 - x1) / 2}
                      ry={Math.abs(y2 - y1) / 2}
                      fill="none"
                      stroke={s.strokeColor}
                      strokeWidth="0.6"
                    />
                  );
                }
                if (s.kind === 'arrow') {
                  const angle = Math.atan2(y2 - y1, x2 - x1);
                  const headLen = 2.6;
                  const wing = Math.PI / 6;
                  const ax1 = x2 - headLen * Math.cos(angle - wing);
                  const ay1 = y2 - headLen * Math.sin(angle - wing);
                  const ax2 = x2 - headLen * Math.cos(angle + wing);
                  const ay2 = y2 - headLen * Math.sin(angle + wing);
                  return (
                    <g key={s.id} stroke={s.strokeColor} strokeWidth="0.7" strokeLinecap="round">
                      <line x1={x1} y1={y1} x2={x2} y2={y2} />
                      <line x1={x2} y1={y2} x2={ax1} y2={ay1} />
                      <line x1={x2} y1={y2} x2={ax2} y2={ay2} />
                    </g>
                  );
                }
                return <line key={s.id} x1={x1} y1={y1} x2={x2} y2={y2} stroke={s.strokeColor} strokeWidth="0.7" />;
              })}
              {dragStart && dragNow && (() => {
                const dx1 = dragStart.x * 100;
                const dy1 = dragStart.y * 100;
                const dx2 = dragNow.x * 100;
                const dy2 = dragNow.y * 100;
                if (toolMode === 'shape' && shapeKind === 'circle') {
                  return (
                    <ellipse
                      cx={(dx1 + dx2) / 2}
                      cy={(dy1 + dy2) / 2}
                      rx={Math.abs(dx2 - dx1) / 2}
                      ry={Math.abs(dy2 - dy1) / 2}
                      fill="rgba(56,189,248,0.12)"
                      stroke={strokeColor}
                      strokeWidth="0.6"
                      strokeDasharray="1.5 1"
                    />
                  );
                }
                if (toolMode === 'shape' && shapeKind === 'line') {
                  return (
                    <line
                      x1={dx1}
                      y1={dy1}
                      x2={dx2}
                      y2={dy2}
                      stroke={strokeColor}
                      strokeWidth="0.7"
                      strokeDasharray="1.5 1"
                    />
                  );
                }
                if (toolMode === 'shape' && shapeKind === 'arrow') {
                  const angle = Math.atan2(dy2 - dy1, dx2 - dx1);
                  const headLen = 2.6;
                  const wing = Math.PI / 6;
                  const ax1 = dx2 - headLen * Math.cos(angle - wing);
                  const ay1 = dy2 - headLen * Math.sin(angle - wing);
                  const ax2 = dx2 - headLen * Math.cos(angle + wing);
                  const ay2 = dy2 - headLen * Math.sin(angle + wing);
                  return (
                    <g stroke={strokeColor} strokeWidth="0.7" strokeLinecap="round" strokeDasharray="1.5 1">
                      <line x1={dx1} y1={dy1} x2={dx2} y2={dy2} />
                      <line x1={dx2} y1={dy2} x2={ax1} y2={ay1} />
                      <line x1={dx2} y1={dy2} x2={ax2} y2={ay2} />
                    </g>
                  );
                }
                return (
                  <rect
                    x={Math.min(dx1, dx2)}
                    y={Math.min(dy1, dy2)}
                    width={Math.abs(dx2 - dx1)}
                    height={Math.abs(dy2 - dy1)}
                    fill={toolMode === 'annotate' ? `${annotColorHex}44` : 'rgba(56,189,248,0.12)'}
                    stroke={toolMode === 'shape' ? strokeColor : toolMode === 'annotate' ? annotColorHex : '#0284C7'}
                    strokeWidth="0.5"
                    strokeDasharray="1.5 1"
                  />
                );
              })()}
              {/* P3: Live preview of Ink annotations (committed + active stroke) */}
              {pageDraftAnnots
                .filter((a) => a.kind === 'Ink' && a.paths)
                .map((a) =>
                  (a.paths || []).map((pts, idx) => (
                    <polyline
                      key={`${a.id}-${idx}`}
                      points={pts.map(([x, y]) => `${x * 100},${y * 100}`).join(' ')}
                      fill="none"
                      stroke={rgb01ToHex(a.color)}
                      strokeWidth="0.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ))
                )}
              {inkActivePath && inkActivePath.length >= 2 && (
                <polyline
                  points={inkActivePath.map(([x, y]) => `${x * 100},${y * 100}`).join(' ')}
                  fill="none"
                  stroke={annotColorHex}
                  strokeWidth="0.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
            </svg>

            {/* P3: Live preview of Markup, StickyNote & FreeText Draft Annotations */}
            {pageDraftAnnots.map((a) => {
              const hex = rgb01ToHex(a.color);
              if (a.kind === 'Text' && a.point) {
                return (
                  <div
                    key={a.id}
                    onClick={(e) => {
                      if (toolMode === 'eraser') {
                        e.stopPropagation();
                        setDraftAnnots((prev) => prev.filter((x) => x.id !== a.id));
                        setUndoStack((prev) =>
                          [...prev, {kind: 'annot' as const, id: a.id, deletedItem: {...a}}].slice(-100)
                        );
                      }
                    }}
                    title={a.note || 'Note'}
                    className={`absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-md border border-black/30 text-[10px] font-bold text-black shadow ${
                      toolMode === 'eraser' ? 'cursor-pointer' : 'pointer-events-none'
                    }`}
                    style={{
                      left: `${a.point.x * 100}%`,
                      top: `${a.point.y * 100}%`,
                      backgroundColor: hex,
                    }}
                  >
                    ✎
                  </div>
                );
              }
              if (!a.rect) return null;
              return (
                <div
                  key={a.id}
                  onClick={(e) => {
                    if (toolMode === 'eraser') {
                      e.stopPropagation();
                      setDraftAnnots((prev) => prev.filter((x) => x.id !== a.id));
                      setUndoStack((prev) =>
                        [...prev, {kind: 'annot' as const, id: a.id, deletedItem: {...a}}].slice(-100)
                      );
                    }
                  }}
                  className={`absolute flex items-center overflow-hidden px-1 text-[10px] font-semibold ${
                    toolMode === 'eraser' ? 'cursor-pointer' : 'pointer-events-none'
                  }`}
                  style={{
                    left: `${a.rect.x * 100}%`,
                    top: `${a.rect.y * 100}%`,
                    width: `${a.rect.w * 100}%`,
                    height: `${a.rect.h * 100}%`,
                    backgroundColor: a.kind === 'Highlight' ? `${hex}55` : a.kind === 'FreeText' ? `${hex}28` : 'transparent',
                    borderBottom: a.kind === 'Underline' ? `2px solid ${hex}` : undefined,
                    border: a.kind === 'FreeText' ? `1.5px solid ${hex}` : undefined,
                    color: '#111827',
                  }}
                >
                  {a.kind === 'StrikeOut' && (
                    <span className="h-[2px] w-full" style={{backgroundColor: hex}} />
                  )}
                  {a.kind === 'FreeText' && <span className="truncate">{a.note || 'Text'}</span>}
                </div>
              );
            })}

            {/* P7: Live preview of Queued Interactive Form Fields */}
            {pageNewFields.map((f) => (
              <div
                key={f.id}
                onClick={(e) => {
                  if (toolMode === 'eraser') {
                    e.stopPropagation();
                    setNewFormFields((prev) => prev.filter((x) => x.id !== f.id));
                    setUndoStack((prev) =>
                      [...prev, {kind: 'form' as const, id: f.id, deletedItem: {...f}}].slice(-100)
                    );
                  }
                }}
                className={`absolute flex items-center justify-between gap-1 rounded border-2 border-dashed border-sky-600 bg-sky-500/15 px-1.5 text-[10px] font-bold text-sky-900 ${
                  toolMode === 'eraser' ? 'cursor-pointer' : 'pointer-events-none'
                }`}
                style={{
                  left: `${f.spec.x * 100}%`,
                  top: `${f.spec.y * 100}%`,
                  width: `${(f.spec.width ?? 0.25) * 100}%`,
                  height: `${(f.spec.height ?? 0.045) * 100}%`,
                }}
              >
                <span className="truncate">
                  {f.spec.kind === 'checkbox'
                    ? '☐'
                    : f.spec.name || (f.spec.kind === 'dropdown' ? (isTr ? 'Liste ▾' : 'List ▾') : 'Aa')}
                </span>
              </div>
            ))}

            {/* Live Preview of Stamps (F-68 draggable + F-71 synced local date label) */}
            {pageStamps.map((st) => {
              const stampLabel = formatStampDisplayText(st.label, st.includeDate);
              return (
                <div
                  key={st.id}
                  onPointerDown={(e) => {
                    if (toolMode === 'eraser') {
                      e.stopPropagation();
                      return;
                    }
                    e.stopPropagation();
                    try {
                      stageRef.current?.setPointerCapture(e.pointerId);
                    } catch {
                      // ignore unsupported capture
                    }
                    suppressNextClickRef.current = false;
                    setDraggingOverlay({
                      kind: 'stamp',
                      id: st.id,
                      startX: e.clientX,
                      startY: e.clientY,
                      initRect: {...st.rect},
                      moved: false,
                    });
                  }}
                  onClick={() => {
                    if (suppressNextClickRef.current) {
                      suppressNextClickRef.current = false;
                      return;
                    }
                    if (toolMode === 'eraser') {
                      setStamps((prev) => prev.filter((x) => x.id !== st.id));
                      setUndoStack((prev) =>
                        [...prev, {kind: 'stamp' as const, id: st.id, deletedItem: {...st, rect: {...st.rect}}}].slice(
                          -100
                        )
                      );
                    }
                  }}
                  className={`absolute flex items-center justify-center rounded border-2 px-1 text-center text-[10px] font-extrabold ${
                    toolMode === 'eraser' ? 'cursor-pointer' : 'cursor-move touch-none'
                  }`}
                  style={{
                    left: `${st.rect.x * 100}%`,
                    top: `${st.rect.y * 100}%`,
                    width: `${st.rect.w * 100}%`,
                    height: `${st.rect.h * 100}%`,
                    borderColor: st.color || '#DC2626',
                    color: st.color || '#DC2626',
                  }}
                >
                  {st.kind === 'image' ? (isTr ? 'Görsel' : 'Image') : stampLabel}
                </div>
              );
            })}

            {/* 2.2x Imperative Raster Loupe Magnifier Bubble (zero React re-renders during pointermove) */}
            <div
              ref={loupeBubbleRef}
              aria-hidden="true"
              data-testid="pdf-loupe-bubble"
              className="pointer-events-none absolute z-30 overflow-hidden rounded-full border-2 border-white bg-white shadow-2xl ring-1 ring-black/30"
              style={{
                display: 'none',
                width: `${LOUPE_SIZE}px`,
                height: `${LOUPE_SIZE}px`,
              }}
            >
              <canvas ref={loupeCanvasRef} className="block h-full w-full" />
              <span className="pointer-events-none absolute left-1/2 top-1/2 h-[1px] w-4 -translate-x-1/2 -translate-y-1/2 bg-neutral-700/75" />
              <span className="pointer-events-none absolute left-1/2 top-1/2 h-4 w-[1px] -translate-x-1/2 -translate-y-1/2 bg-neutral-700/75" />
              <span className="pointer-events-none absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white bg-neutral-800" />
            </div>
          </div>

          {/* Page Navigation */}
          {totalPages > 1 && (
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                disabled={pageNumber <= 1}
                onClick={() => changePage(Math.max(1, pageNumber - 1))}
                className="h-9 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-bold disabled:opacity-40"
              >
                {isTr ? 'Önceki' : 'Prev'}
              </button>
              <span className="text-xs font-bold">
                {pageNumber} / {totalPages}
              </span>
              <button
                type="button"
                disabled={pageNumber >= totalPages}
                onClick={() => changePage(Math.min(totalPages, pageNumber + 1))}
                className="h-9 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-bold disabled:opacity-40"
              >
                {isTr ? 'Sonraki' : 'Next'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* C1: Compact Bottom Edit & Formatting Bar (comfortable readable input + single-row controls) */}
      {activeEdit && (
        <div className="border-t border-[var(--line)] bg-[var(--surface)] px-2 py-1.5 pb-[calc(var(--morph-safe-bottom,0px)+0.375rem)] shadow-xl">
          {/* Readable, horizontally scrollable text edit box synced live with PDF overlay */}
          <div className="mx-auto mb-1.5 flex max-w-3xl items-center gap-1.5">
            {activeEdit.newText.includes('\n') || activeEdit.originalText.includes('\n') ? (
              <textarea
                ref={(el) => {
                  bottomTextInputRef.current = el;
                }}
                rows={2}
                aria-label={isTr ? 'Seçili metni düzenle' : 'Edit selected text'}
                value={activeEdit.newText}
                onCompositionStart={() => {
                  imeComposingRef.current = true;
                }}
                onCompositionEnd={() => {
                  imeComposingRef.current = false;
                  setImeTick((n) => n + 1);
                }}
                onBlur={() => {
                  if (imeComposingRef.current) {
                    imeComposingRef.current = false;
                    setImeTick((n) => n + 1);
                  }
                }}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  setActiveEdit((cur) => (cur ? {...cur, newText: nextVal} : cur));
                }}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || imeComposingRef.current) return;
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault();
                    commitActiveEdit();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setActiveEdit(null);
                  }
                }}
                placeholder={isTr ? 'Metni düzenle (boş = sil)…' : 'Edit text (empty = delete)…'}
                className="min-w-0 flex-1 resize-none rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-1.5 text-sm font-medium text-[var(--ink)] outline-none focus:border-[var(--accent)]"
              />
            ) : (
              <input
                ref={(el) => {
                  bottomTextInputRef.current = el;
                }}
                type="text"
                aria-label={isTr ? 'Seçili metni düzenle' : 'Edit selected text'}
                value={activeEdit.newText}
                onCompositionStart={() => {
                  imeComposingRef.current = true;
                }}
                onCompositionEnd={() => {
                  imeComposingRef.current = false;
                  setImeTick((n) => n + 1);
                }}
                onBlur={() => {
                  if (imeComposingRef.current) {
                    imeComposingRef.current = false;
                    setImeTick((n) => n + 1);
                  }
                }}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  setActiveEdit((cur) => (cur ? {...cur, newText: nextVal} : cur));
                }}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || imeComposingRef.current) return;
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitActiveEdit();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setActiveEdit(null);
                  }
                }}
                placeholder={isTr ? 'Metni düzenle (boş = sil)…' : 'Edit text (empty = delete)…'}
                className="h-10 min-w-0 flex-1 overflow-x-auto rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-sm font-medium text-[var(--ink)] outline-none focus:border-[var(--accent)]"
              />
            )}
            {activeEdit.newText.length > 0 && (
              <button
                type="button"
                aria-label={isTr ? 'Metni temizle' : 'Clear text'}
                onClick={() => {
                  imeComposingRef.current = false;
                  setActiveEdit((cur) => (cur ? {...cur, newText: ''} : cur));
                  bottomTextInputRef.current?.focus();
                }}
                className="flex h-10 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <div className="mx-auto flex max-w-3xl flex-nowrap items-center justify-between gap-1.5">
            <div className="flex min-w-0 flex-nowrap items-center gap-1 overflow-x-auto no-scrollbar text-xs">
              {/* Font size stepper */}
              <div className="flex shrink-0 items-center rounded-xl border border-[var(--line)] bg-[var(--inset)] p-0.5">
                <button
                  type="button"
                  aria-label={isTr ? 'Punto küçült' : 'Decrease font size'}
                  onClick={() =>
                    setActiveEdit((cur) =>
                      cur
                        ? {
                            ...cur,
                            fontSize: Math.max(3, Math.round((cur.fontSize - 1) * 10) / 10),
                            userModifiedFontSize: true,
                          }
                        : cur
                    )
                  }
                  className="flex h-9 w-8 items-center justify-center rounded-lg text-[var(--ink)] hover:bg-[var(--surface)]"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label={isTr ? 'Punto boyutu' : 'Font size'}
                  value={fontSizeDraft}
                  onChange={(e) => {
                    const raw = e.target.value.replace(',', '.');
                    setFontSizeDraft(e.target.value);
                    const parsed = Number(raw);
                    if (raw.trim() !== '' && Number.isFinite(parsed) && parsed >= 3 && parsed <= 96) {
                      const nextSz = Math.round(parsed * 10) / 10;
                      setActiveEdit((cur) =>
                        cur ? {...cur, fontSize: nextSz, userModifiedFontSize: true} : cur
                      );
                    }
                  }}
                  onBlur={() => {
                    const raw = fontSizeDraft.replace(',', '.').trim();
                    const parsed = Number(raw);
                    if (raw !== '' && Number.isFinite(parsed)) {
                      const clamped = Math.max(3, Math.min(96, Math.round(parsed * 10) / 10));
                      setActiveEdit((cur) =>
                        cur ? {...cur, fontSize: clamped, userModifiedFontSize: true} : cur
                      );
                      setFontSizeDraft(String(clamped));
                    } else if (activeEdit) {
                      setFontSizeDraft(String(activeEdit.fontSize));
                    }
                  }}
                  className="w-10 bg-transparent text-center font-mono-num text-xs font-bold text-[var(--ink)] outline-none"
                />
                <button
                  type="button"
                  aria-label={isTr ? 'Punto büyüt' : 'Increase font size'}
                  onClick={() =>
                    setActiveEdit((cur) =>
                      cur
                        ? {
                            ...cur,
                            fontSize: Math.min(96, Math.round((cur.fontSize + 1) * 10) / 10),
                            userModifiedFontSize: true,
                          }
                        : cur
                    )
                  }
                  className="flex h-9 w-8 items-center justify-center rounded-lg text-[var(--ink)] hover:bg-[var(--surface)]"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Ink color */}
              <label className="flex h-10 shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2">
                <input
                  type="color"
                  aria-label={isTr ? 'Metin rengi' : 'Text color'}
                  value={activeEdit.textColor}
                  onChange={(e) => {
                    const nextColor = e.target.value;
                    setActiveEdit((cur) =>
                      cur ? {...cur, textColor: nextColor, userModifiedColor: true} : cur
                    );
                  }}
                  className="h-6 w-6 cursor-pointer rounded border border-[var(--line)]"
                />
              </label>

              {/* Bold toggle */}
              <button
                type="button"
                aria-pressed={Boolean(activeEdit.bold)}
                aria-label={isTr ? 'Kalın' : 'Bold'}
                onClick={() =>
                  setActiveEdit((cur) =>
                    cur ? {...cur, bold: !cur.bold, userModifiedStyle: true} : cur
                  )
                }
                className={`flex h-10 min-w-[38px] shrink-0 items-center justify-center rounded-xl px-2.5 text-sm font-extrabold ${
                  activeEdit.bold
                    ? 'morph-accent-btn'
                    : 'border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                }`}
              >
                B
              </button>

              {/* Italic toggle */}
              <button
                type="button"
                aria-pressed={Boolean(activeEdit.italic)}
                aria-label={isTr ? 'İtalik' : 'Italic'}
                onClick={() =>
                  setActiveEdit((cur) =>
                    cur ? {...cur, italic: !cur.italic, userModifiedStyle: true} : cur
                  )
                }
                className={`flex h-10 min-w-[38px] shrink-0 items-center justify-center rounded-xl px-2.5 font-serif text-sm italic font-bold ${
                  activeEdit.italic
                    ? 'morph-accent-btn'
                    : 'border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                }`}
              >
                I
              </button>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => setActiveEdit(null)}
                aria-label={isTr ? 'İptal' : 'Cancel'}
                className="flex h-10 items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-xs font-semibold text-[var(--ink)]"
              >
                <X className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{isTr ? 'İptal' : 'Cancel'}</span>
              </button>
              <button
                type="button"
                onClick={commitActiveEdit}
                className="morph-accent-btn flex h-10 items-center gap-1 rounded-xl px-3 text-xs font-bold"
              >
                <Check className="h-4 w-4" />
                <span>{isTr ? 'Uygula' : 'Apply'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* C3: Persistent 3-Option Fallback Confirmation Dialog */}
      {pendingFallbackConfirm && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-label={isTr ? 'Yedek kapama onayı' : 'Visual fallback confirmation'}
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-300">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-[var(--ink)]">
                  {isTr ? 'Cerrahi Düzenleme Uyarısı' : 'Surgical Edit Warning'}
                </h3>
                <p className="text-xs leading-relaxed text-[var(--muted)]">
                  {isTr
                    ? `${pendingFallbackConfirm.count} satır gerçek metin olarak düzenlenemedi; Sayfa ${pendingFallbackConfirm.pages.join(', ')} üzerinde görsel katmanla kaplanacak.`
                    : `${pendingFallbackConfirm.count} line(s) could not be edited surgically and will be covered with a visual overlay on page(s) ${pendingFallbackConfirm.pages.join(', ')}.`}
                </p>
              </div>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setPendingFallbackConfirm(null)}
                className="flex h-11 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3.5 text-xs font-semibold text-[var(--ink)]"
              >
                {isTr ? 'Vazgeç' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  const session = pendingFallbackConfirm;
                  setPendingFallbackConfirm(null);
                  void handleSave('skip_fallback', session);
                }}
                className="flex h-11 items-center justify-center rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/12 px-3.5 text-xs font-bold text-[var(--accent-text)] disabled:opacity-50"
              >
                {isTr ? 'Yedekleri atla' : 'Skip fallbacks'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  const session = pendingFallbackConfirm;
                  setPendingFallbackConfirm(null);
                  void handleSave('allow_fallback', session);
                }}
                className="morph-accent-btn flex h-11 items-center justify-center rounded-xl px-4 text-xs font-bold disabled:opacity-50"
              >
                {isTr ? 'Yine de kaydet' : 'Save anyway'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
