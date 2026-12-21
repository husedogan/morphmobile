import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Check,
  Copy,
  Download,
  Eraser,
  Gauge,
  Image as ImageIcon,
  Layers,
  Loader2,
  Palette,
  Pipette,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {Lang} from '../data/i18n';
import {PickedFile, Prefs, formatBytes} from '../data/models';
import {
  PaletteSwatch,
  compressImageToTargetKb,
  encodeIcoFromImage,
  extractColorPalette,
  removeImageBackground,
  renderLiveImagePreview,
  renderPaletteCardPng,
} from '../engine/imageProOps';
import {ImageDevelopPanel} from './ImageDevelopPanel';
import {useModalFocusTrap} from '../utils/focusTrap';

export type ImageProTab = 'compare' | 'develop' | 'target_kb' | 'bg_palette' | 'modern';

// [Roadmap 3C] Sampled eyedropper target color metadata
interface BgTargetColor {
  hex: string;
  rgb: [number, number, number];
  normX: number;
  normY: number;
}

// [Roadmap 3C] Real canvas background remover using an eyedropper-sampled target RGB color
async function removeImageBackgroundWithColor(
  blob: Blob,
  targetRgb: [number, number, number],
  tolerance = 36,
  feather = 14,
  mode: 'edges' | 'global' = 'edges',
  seedNorm?: {x: number; y: number}
): Promise<Blob> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = url;
    });
    const maxDim = 1800;
    let w = img.naturalWidth || 800;
    let h = img.naturalHeight || 800;
    if (Math.max(w, h) > maxDim) {
      const s = maxDim / Math.max(w, h);
      w = Math.max(1, Math.round(w * s));
      h = Math.max(1, Math.round(h * s));
    }
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable');
    ctx.drawImage(img, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;

    const [bgR, bgG, bgB] = targetRgb;
    const tolDist = Math.max(6, tolerance) * 2.2;
    const featherRange = Math.max(1, feather) * 2.2;

    const colorDist = (idx4: number) => {
      const dr = d[idx4] - bgR;
      const dg = d[idx4 + 1] - bgG;
      const db = d[idx4 + 2] - bgB;
      return Math.sqrt(dr * dr + dg * dg + db * db);
    };

    if (mode === 'global') {
      for (let i = 0; i < d.length; i += 4) {
        const dist = colorDist(i);
        if (dist <= tolDist) {
          d[i + 3] = 0;
        } else if (dist < tolDist + featherRange) {
          const factor = (dist - tolDist) / featherRange;
          d[i + 3] = Math.round(d[i + 3] * factor);
        }
      }
    } else {
      // BFS flood-fill from matching borders + clicked eyedropper seed point
      const visited = new Uint8Array(w * h);
      const queue = new Int32Array(w * h);
      let head = 0;
      let tail = 0;

      const trySeed = (x: number, y: number) => {
        if (x < 0 || x >= w || y < 0 || y >= h) return;
        const p = y * w + x;
        if (visited[p]) return;
        const dist = colorDist(p * 4);
        if (dist <= tolDist + featherRange) {
          visited[p] = 1;
          queue[tail++] = p;
        }
      };

      for (let x = 0; x < w; x++) {
        trySeed(x, 0);
        trySeed(x, h - 1);
      }
      for (let y = 0; y < h; y++) {
        trySeed(0, y);
        trySeed(w - 1, y);
      }
      if (seedNorm) {
        const sx = Math.max(0, Math.min(w - 1, Math.round(seedNorm.x * (w - 1))));
        const sy = Math.max(0, Math.min(h - 1, Math.round(seedNorm.y * (h - 1))));
        trySeed(sx, sy);
      }

      while (head < tail) {
        const p = queue[head++];
        const idx4 = p * 4;
        const dist = colorDist(idx4);
        if (dist <= tolDist) {
          d[idx4 + 3] = 0;
        } else {
          const factor = Math.min(1, (dist - tolDist) / featherRange);
          d[idx4 + 3] = Math.round(d[idx4 + 3] * factor);
          continue;
        }
        const x = p % w;
        const y = (p - x) / w;
        if (x > 0) trySeed(x - 1, y);
        if (x < w - 1) trySeed(x + 1, y);
        if (y > 0) trySeed(x, y - 1);
        if (y < h - 1) trySeed(x, y + 1);
      }
    }

    ctx.putImageData(imgData, 0, 0);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (out) => {
          canvas.width = 0;
          canvas.height = 0;
          if (out) resolve(out);
          else reject(new Error('Canvas encode failed'));
        },
        'image/png'
      );
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Reusable Before/After interactive split comparison slider with Zoom / Loupe (1x / 2x / 4x).
 */
export const ImageCompareSlider: React.FC<{
  beforeUrl: string;
  afterUrl: string;
  beforeLabel: string;
  afterLabel: string;
  lang?: Lang;
}> = ({beforeUrl, afterUrl, beforeLabel, afterLabel, lang = 'en'}) => {
  const isTr = lang === 'tr';
  const [splitPct, setSplitPct] = useState(50);
  // [Roadmap 3C] Squoosh-style 1x / 2x / 4x zoom loupe & pan state
  const [zoom, setZoom] = useState<1 | 2 | 4>(1);
  const [pan, setPan] = useState<{x: number; y: number}>({x: 0, y: 0});
  const boxRef = useRef<HTMLDivElement>(null);
  const dragModeRef = useRef<'none' | 'divider' | 'pan'>('none');
  const panStartRef = useRef<{x: number; y: number; panX: number; panY: number}>({
    x: 0,
    y: 0,
    panX: 0,
    panY: 0,
  });

  const clampPan = useCallback((nx: number, ny: number, targetZoom: 1 | 2 | 4) => {
    if (targetZoom <= 1) return {x: 0, y: 0};
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect) return {x: 0, y: 0};
    const maxX = (rect.width * (targetZoom - 1)) / 2;
    const maxY = (rect.height * (targetZoom - 1)) / 2;
    return {
      x: Math.max(-maxX, Math.min(maxX, nx)),
      y: Math.max(-maxY, Math.min(maxY, ny)),
    };
  }, []);

  const handleSetZoom = (nextZoom: 1 | 2 | 4) => {
    setZoom(nextZoom);
    if (nextZoom === 1) {
      setPan({x: 0, y: 0});
    } else {
      setPan((prev) => clampPan(prev.x, prev.y, nextZoom));
    }
  };

  const updateFromClientX = (clientX: number) => {
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPct(Math.max(4, Math.min(96, pct)));
  };

  const imgTransformStyle: React.CSSProperties =
    zoom > 1
      ? {
          transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
          transformOrigin: '50% 50%',
          imageRendering: zoom === 4 ? 'pixelated' : undefined,
        }
      : {};

  return (
    <div
      ref={boxRef}
      onPointerDown={(e) => {
        const rect = boxRef.current?.getBoundingClientRect();
        if (!rect || rect.width <= 0) return;
        const dividerClientX = rect.left + (splitPct / 100) * rect.width;
        const nearDivider = Math.abs(e.clientX - dividerClientX) <= 28;
        if (zoom === 1 || nearDivider) {
          dragModeRef.current = 'divider';
          updateFromClientX(e.clientX);
        } else {
          dragModeRef.current = 'pan';
          panStartRef.current = {x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y};
        }
        try {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        } catch {
          // Ignore pointer capture errors
        }
      }}
      onPointerMove={(e) => {
        if (dragModeRef.current === 'divider') {
          updateFromClientX(e.clientX);
        } else if (dragModeRef.current === 'pan') {
          const ps = panStartRef.current;
          setPan(clampPan(ps.panX + (e.clientX - ps.x), ps.panY + (e.clientY - ps.y), zoom));
        }
      }}
      onPointerUp={(e) => {
        dragModeRef.current = 'none';
        try {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore release errors
        }
      }}
      onPointerCancel={(e) => {
        dragModeRef.current = 'none';
        try {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore release errors
        }
      }}
      onLostPointerCapture={() => {
        dragModeRef.current = 'none';
      }}
      className={`relative h-64 w-full select-none overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)] touch-none sm:h-72 ${
        zoom > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-ew-resize'
      }`}
    >
      {/* After (Full Right) */}
      <img
        src={afterUrl}
        alt="After"
        draggable={false}
        style={imgTransformStyle}
        className="pointer-events-none absolute inset-0 h-full w-full object-contain will-change-transform"
      />
      {/* Before (Clipped Left) */}
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden"
        style={{clipPath: `inset(0 ${100 - splitPct}% 0 0)`}}
      >
        <img
          src={beforeUrl}
          alt="Before"
          draggable={false}
          style={imgTransformStyle}
          className="h-full w-full object-contain will-change-transform"
        />
      </div>

      {/* Divider Line + Handle */}
      <div
        className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.8)]"
        style={{left: `${splitPct}%`}}
      >
        <div className="absolute left-1/2 top-1/2 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-black/75 text-xs font-black text-white shadow-lg">
          ⇄
        </div>
      </div>

      {/* Corner Badges */}
      <span className="pointer-events-none absolute left-2.5 top-2.5 rounded-lg bg-black/70 px-2 py-1 font-mono text-[10px] font-bold text-white">
        {beforeLabel}
      </span>
      <span className="pointer-events-none absolute right-2.5 top-2.5 rounded-lg bg-[var(--accent-btn-start,var(--accent))] px-2 py-1 font-mono text-[10px] font-bold text-[var(--accent-ink)]">
        {afterLabel}
      </span>

      {/* [Roadmap 3C] Pan hint when zoomed in */}
      {zoom > 1 && (
        <span className="pointer-events-none absolute bottom-2.5 left-2.5 rounded-lg bg-black/70 px-2 py-1 text-[10px] font-semibold text-white backdrop-blur-sm">
          {isTr ? 'Kaydırmak için sürükle' : 'Drag to pan'}
        </span>
      )}

      {/* [Roadmap 3C] Zoom / Loupe (1x / 2x / 4x) Segmented Control */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute bottom-2.5 right-2.5 z-10 flex items-center gap-0.5 rounded-xl border border-white/20 bg-black/75 p-0.5 shadow-lg backdrop-blur-md"
      >
        {([1, 2, 4] as const).map((z) => (
          <button
            key={z}
            type="button"
            onClick={() => handleSetZoom(z)}
            aria-pressed={zoom === z}
            aria-label={`${z}× ${isTr ? 'Yakınlaştırma' : 'Zoom'}`}
            className={`font-mono-num min-w-[30px] rounded-lg px-2 py-1 text-[10px] font-bold transition-colors ${
              zoom === z ? 'bg-white text-black' : 'text-white/85 hover:bg-white/15'
            }`}
          >
            {z}×
          </button>
        ))}
      </div>
    </div>
  );
};

interface ImageProStudioModalProps {
  open: boolean;
  lang: Lang;
  prefs?: Prefs;
  initialFile?: File | null;
  // [Roadmap 3C] Optional multi-image batch files prop (backward-compatible)
  files?: PickedFile[];
  initialTab?: ImageProTab;
  onClose: () => void;
  onExportBlob: (blob: Blob, fileName: string, toolLabel: string) => void;
  onExportBlobs?: (outputs: Array<{blob: Blob; name: string}>, toolLabel: string) => void;
  onShowToast?: (msg: string) => void;
}

export const ImageProStudioModal: React.FC<ImageProStudioModalProps> = ({
  open,
  lang,
  prefs,
  initialFile = null,
  files,
  initialTab = 'compare',
  onClose,
  onExportBlob,
  onExportBlobs,
  onShowToast,
}) => {
  const isTr = lang === 'tr';
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalFocusTrap(dialogRef, open);
  const [tab, setTab] = useState<ImageProTab>(initialTab);

  // [Roadmap 3C] Batch file queue state
  const [batchFiles, setBatchFiles] = useState<File[]>(() => {
    if (files && files.length > 0) return files.map((pf) => pf.file);
    return initialFile ? [initialFile] : [];
  });
  const [activeIdx, setActiveIdx] = useState<number>(0);
  const [batchProgress, setBatchProgress] = useState<{
    current: number;
    total: number;
    fileName: string;
  } | null>(null);

  const file: File | null = batchFiles[activeIdx] ?? batchFiles[0] ?? null;
  const isBatch = batchFiles.length > 1;

  const [origUrl, setOrigUrl] = useState('');
  const [busy, setBusy] = useState(false);

  // Tab 1: Live Compare
  const [cmpFormat, setCmpFormat] = useState<'webp' | 'jpeg' | 'avif' | 'png'>('webp');
  const [cmpQuality, setCmpQuality] = useState(78);
  const [cmpMaxW, setCmpMaxW] = useState(0);
  const [cmpPreview, setCmpPreview] = useState<{
    url: string;
    blob: Blob;
    size: number;
    mime: string;
    key: string;
  } | null>(null);

  // Tab 2: Target KB
  const [targetKb, setTargetKb] = useState(500);
  const [targetFmt, setTargetFmt] = useState<'webp' | 'jpeg'>('webp');
  const [targetResult, setTargetResult] = useState<{blob: Blob; quality: number; scale: number; ext: string} | null>(null);

  // Tab 3: BG Remove & Color Palette + [Roadmap 3C] Eyedropper Color-Pick
  const [bgTol, setBgTol] = useState(34);
  const [bgFeather, setBgFeather] = useState(14);
  const [bgMode, setBgMode] = useState<'edges' | 'global'>('edges');
  const [bgPreviewUrl, setBgPreviewUrl] = useState('');
  const [bgBlob, setBgBlob] = useState<Blob | null>(null);
  const [bgTargetColor, setBgTargetColor] = useState<BgTargetColor | null>(null);
  const [bgShowOriginal, setBgShowOriginal] = useState<boolean>(false);
  const [palette, setPalette] = useState<PaletteSwatch[]>([]);
  const [copiedHex, setCopiedHex] = useState('');

  // Tab 4: Modern Formats
  const [modernFmt, setModernFmt] = useState<'ico' | 'avif' | 'webp' | 'png'>('ico');

  const inputRef = useRef<HTMLInputElement>(null);
  const appendOnPickRef = useRef<boolean>(false);
  const bgPreviewUrlRef = useRef<string>('');
  const cmpPreviewUrlRef = useRef<string>('');
  // [Roadmap 3C] Cached offscreen source canvas for instant eyedropper pixel sampling
  const sourceCanvasRef = useRef<{file: File; canvas: HTMLCanvasElement} | null>(null);

  useEffect(() => {
    return () => {
      if (bgPreviewUrlRef.current) {
        URL.revokeObjectURL(bgPreviewUrlRef.current);
        bgPreviewUrlRef.current = '';
      }
      if (cmpPreviewUrlRef.current) {
        URL.revokeObjectURL(cmpPreviewUrlRef.current);
        cmpPreviewUrlRef.current = '';
      }
      if (sourceCanvasRef.current) {
        sourceCanvasRef.current.canvas.width = 0;
        sourceCanvasRef.current.canvas.height = 0;
        sourceCanvasRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      if (files && files.length > 0) {
        const mapped = files.map((pf) => pf.file);
        setBatchFiles(mapped);
        const foundIdx = initialFile ? mapped.findIndex((f) => f === initialFile) : 0;
        setActiveIdx(foundIdx >= 0 ? foundIdx : 0);
      } else if (initialFile) {
        setBatchFiles([initialFile]);
        setActiveIdx(0);
      }
      if (prefs) {
        if (prefs.proImageDefaultFormat) setCmpFormat(prefs.proImageDefaultFormat);
        if (typeof prefs.proImageDefaultQuality === 'number') setCmpQuality(prefs.proImageDefaultQuality);
        if (typeof prefs.proImageDefaultTargetKb === 'number') setTargetKb(prefs.proImageDefaultTargetKb);
        if (typeof prefs.proImageBgTolerance === 'number') setBgTol(prefs.proImageBgTolerance);
      }
    }
  }, [
    open,
    initialFile,
    files,
    initialTab,
    prefs?.proImageDefaultFormat,
    prefs?.proImageDefaultQuality,
    prefs?.proImageDefaultTargetKb,
    prefs?.proImageBgTolerance,
  ]);

  useEffect(() => {
    if (bgPreviewUrlRef.current) {
      URL.revokeObjectURL(bgPreviewUrlRef.current);
      bgPreviewUrlRef.current = '';
    }
    if (cmpPreviewUrlRef.current) {
      URL.revokeObjectURL(cmpPreviewUrlRef.current);
      cmpPreviewUrlRef.current = '';
    }
    if (sourceCanvasRef.current && sourceCanvasRef.current.file !== file) {
      sourceCanvasRef.current.canvas.width = 0;
      sourceCanvasRef.current.canvas.height = 0;
      sourceCanvasRef.current = null;
    }
    setCmpPreview(null);
    setBgTargetColor(null);
    setBgShowOriginal(false);
    if (!file) {
      setOrigUrl('');
      setBgBlob(null);
      setBgPreviewUrl('');
      setPalette([]);
      return;
    }
    const url = URL.createObjectURL(file);
    setOrigUrl(url);
    setTargetResult(null);
    setBgBlob(null);
    setBgPreviewUrl('');
    void extractColorPalette(file, 6).then(setPalette).catch(() => setPalette([]));
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // Invalidate cached results when their parameters change
  useEffect(() => {
    setTargetResult(null);
  }, [targetKb, targetFmt]);

  useEffect(() => {
    setBgBlob(null);
  }, [bgTol, bgFeather, bgMode, bgTargetColor]);

  // Debounced live compression preview
  useEffect(() => {
    if (!open || !file || tab !== 'compare') return;
    let cancelled = false;
    const renderKey = `${cmpFormat}:${cmpQuality}:${cmpMaxW}`;
    const timer = window.setTimeout(async () => {
      try {
        const res = await renderLiveImagePreview(file, cmpFormat, cmpQuality / 100, cmpMaxW);
        if (cancelled) return;
        const url = URL.createObjectURL(res.blob);
        if (cmpPreviewUrlRef.current) URL.revokeObjectURL(cmpPreviewUrlRef.current);
        cmpPreviewUrlRef.current = url;
        setCmpPreview({url, blob: res.blob, size: res.blob.size, mime: res.mime, key: renderKey});
      } catch {
        // ignore
      }
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, file, tab, cmpFormat, cmpQuality, cmpMaxW]);

  // [Roadmap 3C] Unified BG removal runner supporting both auto-corner and eyedropper target color
  const runBgRemoveForFile = useCallback(
    async (targetFile: File, overrideColor?: BgTargetColor | null): Promise<Blob> => {
      const colorToUse = overrideColor !== undefined ? overrideColor : bgTargetColor;
      if (colorToUse) {
        return removeImageBackgroundWithColor(
          targetFile,
          colorToUse.rgb,
          bgTol,
          bgFeather,
          bgMode,
          targetFile === file ? {x: colorToUse.normX, y: colorToUse.normY} : undefined
        );
      }
      return removeImageBackground(targetFile, bgTol, bgFeather, bgMode);
    },
    [bgTargetColor, bgTol, bgFeather, bgMode, file]
  );

  // [Roadmap 3C] Ensure cached offscreen canvas of source image for instant eyedropper sampling
  const getSourceCanvasForEyedropper = useCallback(async (sourceFile: File): Promise<HTMLCanvasElement> => {
    if (sourceCanvasRef.current && sourceCanvasRef.current.file === sourceFile) {
      return sourceCanvasRef.current.canvas;
    }
    const url = URL.createObjectURL(sourceFile);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image decode failed'));
        el.src = url;
      });
      const maxDim = 1600;
      let w = Math.max(1, img.naturalWidth || img.width || 1);
      let h = Math.max(1, img.naturalHeight || img.height || 1);
      if (Math.max(w, h) > maxDim) {
        const s = maxDim / Math.max(w, h);
        w = Math.max(1, Math.round(w * s));
        h = Math.max(1, Math.round(h * s));
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', {willReadFrequently: true});
      if (!ctx) throw new Error('2D context unavailable');
      ctx.drawImage(img, 0, 0, w, h);
      if (sourceCanvasRef.current) {
        sourceCanvasRef.current.canvas.width = 0;
        sourceCanvasRef.current.canvas.height = 0;
      }
      sourceCanvasRef.current = {file: sourceFile, canvas};
      return canvas;
    } finally {
      URL.revokeObjectURL(url);
    }
  }, []);

  const handleRunTargetKb = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const res = await compressImageToTargetKb(file, targetKb, targetFmt);
      setTargetResult({blob: res.blob, quality: res.qualityUsed, scale: res.scaleUsed, ext: res.ext});
    } catch (err) {
      onShowToast?.(
        err instanceof Error
          ? err.message
          : isTr
            ? 'Hedef boyut sıkıştırma başarısız oldu.'
            : 'Target KB compression failed.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRunRemoveBg = async (overrideColor?: BgTargetColor | null) => {
    if (!file) return;
    setBusy(true);
    try {
      const blob = await runBgRemoveForFile(file, overrideColor);
      if (bgPreviewUrlRef.current) URL.revokeObjectURL(bgPreviewUrlRef.current);
      const nextUrl = URL.createObjectURL(blob);
      bgPreviewUrlRef.current = nextUrl;
      setBgBlob(blob);
      setBgPreviewUrl(nextUrl);
      setBgShowOriginal(false);
    } catch (err) {
      onShowToast?.(
        err instanceof Error
          ? err.message
          : isTr
            ? 'Arka plan silme başarısız oldu.'
            : 'Background removal failed.'
      );
    } finally {
      setBusy(false);
    }
  };

  // [Roadmap 3C] Eyedropper click/tap handler on BG Remover preview image
  const handleEyedropperSample = async (e: React.MouseEvent<HTMLImageElement>) => {
    if (!file || busy) return;
    const imgEl = e.currentTarget;
    const rect = imgEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const natW = imgEl.naturalWidth || rect.width;
    const natH = imgEl.naturalHeight || rect.height;
    const scale = Math.min(rect.width / natW, rect.height / natH);
    const dispW = natW * scale;
    const dispH = natH * scale;
    const offsetX = (rect.width - dispW) / 2;
    const offsetY = (rect.height - dispH) / 2;
    const relX = (e.clientX - rect.left - offsetX) / dispW;
    const relY = (e.clientY - rect.top - offsetY) / dispH;
    if (relX < 0 || relX > 1 || relY < 0 || relY > 1) return;

    try {
      const canvas = await getSourceCanvasForEyedropper(file);
      const ctx = canvas.getContext('2d', {willReadFrequently: true});
      if (!ctx) return;
      const px = Math.max(0, Math.min(canvas.width - 1, Math.floor(relX * canvas.width)));
      const py = Math.max(0, Math.min(canvas.height - 1, Math.floor(relY * canvas.height)));
      const pixel = ctx.getImageData(px, py, 1, 1).data;
      const rgb: [number, number, number] = [pixel[0], pixel[1], pixel[2]];
      const toHex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
      const hex = `#${toHex(rgb[0])}${toHex(rgb[1])}${toHex(rgb[2])}`;
      const sampled: BgTargetColor = {hex, rgb, normX: relX, normY: relY};
      setBgTargetColor(sampled);
      onShowToast?.(isTr ? `Hedef renk seçildi: ${hex}` : `Target color picked: ${hex}`);
      await handleRunRemoveBg(sampled);
    } catch {
      onShowToast?.(isTr ? 'Renk okunamadı.' : 'Unable to sample pixel color.');
    }
  };

  // [Roadmap 3C] Single & Batch export engine across Compare, Target KB, BG Remove, and Modern tabs
  const handleExportCurrent = async () => {
    const queue = batchFiles.length > 0 ? batchFiles : file ? [file] : [];
    if (queue.length === 0) return;

    const extFromMime = (mime: string, fallback: string) => {
      const m = (mime || '').toLowerCase();
      if (m.includes('avif')) return 'avif';
      if (m.includes('webp')) return 'webp';
      if (m.includes('png')) return 'png';
      if (m.includes('jpeg') || m.includes('jpg')) return 'jpg';
      return fallback === 'jpeg' ? 'jpg' : fallback;
    };

    const processSingleFile = async (
      itemFile: File
    ): Promise<{blob: Blob; name: string; toolLabel: string} | null> => {
      const stem = itemFile.name.replace(/\.[^.]+$/, '');
      if (tab === 'compare') {
        const currentKey = `${cmpFormat}:${cmpQuality}:${cmpMaxW}`;
        const preview =
          itemFile === file && cmpPreview && cmpPreview.key === currentKey
            ? cmpPreview
            : await renderLiveImagePreview(itemFile, cmpFormat, cmpQuality / 100, cmpMaxW);
        const ext = extFromMime(preview.blob.type || preview.mime, cmpFormat);
        return {blob: preview.blob, name: `${stem}_q${cmpQuality}.${ext}`, toolLabel: isTr ? 'Canlı Sıkıştırma' : 'Live Compare Compress'};
      } else if (tab === 'target_kb') {
        const res =
          itemFile === file && targetResult
            ? targetResult
            : await compressImageToTargetKb(itemFile, targetKb, targetFmt);
        const ext = res.ext || extFromMime(res.blob.type, targetFmt);
        return {blob: res.blob, name: `${stem}_${targetKb}kb.${ext}`, toolLabel: isTr ? 'Hedef Boyut Sıkıştırma' : 'Target KB Compress'};
      } else if (tab === 'bg_palette') {
        const out = itemFile === file && bgBlob ? bgBlob : await runBgRemoveForFile(itemFile);
        return {blob: out, name: `${stem}_nobg.png`, toolLabel: isTr ? 'Arka Plan Silici' : 'Background Remover'};
      } else if (tab === 'modern') {
        if (modernFmt === 'ico') {
          const ico = await encodeIcoFromImage(itemFile);
          return {blob: ico, name: `${stem}.ico`, toolLabel: isTr ? 'ICO Dönüştürücü' : 'ICO Generator'};
        } else {
          const res = await renderLiveImagePreview(itemFile, modernFmt, 0.88, 0);
          const ext = extFromMime(res.blob.type || res.mime, modernFmt);
          return {blob: res.blob, name: `${stem}.${ext}`, toolLabel: isTr ? 'Modern Format Dönüştürücü' : 'Modern Image Export'};
        }
      }
      return null;
    };

    setBusy(true);
    try {
      if (queue.length === 1) {
        const single = await processSingleFile(queue[0]);
        if (single) {
          if (onExportBlobs) {
            onExportBlobs([{blob: single.blob, name: single.name}], single.toolLabel);
          } else {
            onExportBlob(single.blob, single.name, single.toolLabel);
          }
        }
        onClose();
      } else {
        const outputs: Array<{blob: Blob; name: string}> = [];
        let batchLabel = isTr ? 'Toplu Görsel İşlem' : 'Batch Image Export';
        for (let i = 0; i < queue.length; i++) {
          const itemFile = queue[i];
          setBatchProgress({current: i + 1, total: queue.length, fileName: itemFile.name});
          await new Promise<void>((r) => window.setTimeout(r, 0));
          const res = await processSingleFile(itemFile);
          if (res) {
            outputs.push({blob: res.blob, name: res.name});
            batchLabel = res.toolLabel;
          }
        }
        if (outputs.length > 0) {
          if (onExportBlobs) {
            onExportBlobs(outputs, batchLabel);
          } else {
            for (const o of outputs) onExportBlob(o.blob, o.name, batchLabel);
            onShowToast?.(
              isTr
                ? `${outputs.length} görsel toplu olarak işlendi ve dışa aktarıldı.`
                : `Processed and exported ${outputs.length} images.`
            );
          }
        }
        onClose();
      }
    } catch (err) {
      onShowToast?.(
        err instanceof Error
          ? err.message
          : isTr
            ? 'Görsel dışa aktarılırken hata oluştu.'
            : 'Failed to export image.'
      );
    } finally {
      setBatchProgress(null);
      setBusy(false);
    }
  };

  if (!open) return null;

  const savingsPct =
    file && cmpPreview && file.size > 0
      ? Math.round(((file.size - cmpPreview.size) / file.size) * 100)
      : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isTr ? 'Görsel Stüdyosu' : 'Image Studio'}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 pt-[max(0.75rem,var(--morph-safe-top))] pb-[max(0.75rem,var(--morph-safe-bottom))] pl-[max(0.75rem,var(--morph-safe-left))] pr-[max(0.75rem,var(--morph-safe-right))] sm:pt-[max(1.25rem,var(--morph-safe-top))] sm:pb-[max(1.25rem,var(--morph-safe-bottom))] sm:pl-[max(1.25rem,var(--morph-safe-left))] sm:pr-[max(1.25rem,var(--morph-safe-right))] backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* [Roadmap 3C] Multi-file input for single or batch image selection */}
        <input
          ref={inputRef}
          type="file"
          accept="image/*,.svg"
          multiple
          className="hidden"
          onChange={(e) => {
            const picked = e.target.files ? Array.from(e.target.files) : [];
            if (picked.length > 0) {
              if (appendOnPickRef.current && batchFiles.length > 0) {
                setBatchFiles((prev) => [...prev, ...picked]);
              } else {
                setBatchFiles(picked);
                setActiveIdx(0);
              }
            }
            appendOnPickRef.current = false;
            e.target.value = '';
          }}
        />

        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)]/15 text-[var(--accent-text)]">
              <ImageIcon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-base font-extrabold text-[var(--ink)]">
                {isTr ? 'Görsel Stüdyosu' : 'Image Studio'}
              </h2>
              <p className="truncate text-[11px] text-[var(--muted)]">
                {file
                  ? isBatch
                    ? `${activeIdx + 1}/${batchFiles.length} · ${file.name} · ${formatBytes(file.size)}`
                    : `${file.name} · ${formatBytes(file.size)}`
                  : isTr
                    ? 'Bir veya birden fazla görsel seçin'
                    : 'Pick one or more images'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                appendOnPickRef.current = false;
                inputRef.current?.click();
              }}
              aria-label={isTr ? 'Görsel seç' : 'Pick image'}
              title={isTr ? 'Görsel Seç (Çoklu)' : 'Pick Images'}
              className="flex min-h-[40px] min-w-[40px] items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs font-bold text-[var(--ink)]"
            >
              <Upload className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{isTr ? 'Görsel Seç' : 'Pick Images'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={isTr ? 'Kapat' : 'Close'}
              title={isTr ? 'Kapat' : 'Close'}
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>

        {/* [Roadmap 3C] Compact Batch Queue Strip when >1 image is loaded */}
        {isBatch && (
          <div className="border-b border-[var(--line)] bg-[var(--inset)]/80 px-4 py-2">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--accent-text)]">
                <Layers className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {isTr
                    ? `Toplu Kuyruk · ${batchFiles.length} görsel`
                    : `Batch Queue · ${batchFiles.length} images`}
                </span>
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    appendOnPickRef.current = true;
                    inputRef.current?.click();
                  }}
                  className="flex min-h-[28px] items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-[10px] font-bold text-[var(--ink)] hover:border-[var(--accent)] disabled:opacity-40"
                >
                  <Plus className="h-3 w-3" />
                  <span>{isTr ? 'Ekle' : 'Add'}</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setBatchFiles([]);
                    setActiveIdx(0);
                  }}
                  className="flex min-h-[28px] items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-[10px] font-bold text-red-700 hover:border-red-500/50 dark:text-red-300 disabled:opacity-40"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>{isTr ? 'Temizle' : 'Clear'}</span>
                </button>
              </div>
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {batchFiles.map((bf, idx) => {
                const selected = idx === activeIdx;
                return (
                  <div
                    key={`${bf.name}-${bf.size}-${idx}`}
                    className={`flex shrink-0 items-center gap-1 rounded-lg border pl-2 pr-1 py-1 text-[11px] font-semibold transition-colors ${
                      selected
                        ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--ink)]'
                        : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveIdx(idx)}
                      className="max-w-[120px] truncate text-left"
                      title={bf.name}
                    >
                      {idx + 1}. {bf.name}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setBatchFiles((prev) => {
                          const next = prev.filter((_, i) => i !== idx);
                          setActiveIdx((cur) => Math.max(0, Math.min(cur, next.length - 1)));
                          return next;
                        });
                      }}
                      aria-label={`${isTr ? 'Kaldır' : 'Remove'} ${bf.name}`}
                      className="flex h-5 w-5 items-center justify-center rounded-md hover:bg-black/10 dark:hover:bg-white/10"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Tabs (2-col mobile grid -> 5-col desktop grid so Mono + Large scale never truncates) */}
        <div className="grid grid-cols-2 gap-1.5 border-b border-[var(--line)] bg-[var(--inset)] p-1.5 sm:grid-cols-5">
          {(
            [
              {id: 'compare' as const, icon: SlidersHorizontal, tr: 'Kıyasla', en: 'Compare'},
              {id: 'develop' as const, icon: Sparkles, tr: 'Geliştir', en: 'Develop'},
              {id: 'target_kb' as const, icon: Gauge, tr: 'Hedef KB', en: 'Target KB'},
              {id: 'bg_palette' as const, icon: Palette, tr: 'Arka Plan', en: 'BG & Pal'},
              {id: 'modern' as const, icon: ImageIcon, tr: 'ICO/AVIF', en: 'ICO/AVIF'},
            ] as const
          ).map((item, idx) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex min-h-[42px] min-w-0 items-center justify-center gap-1.5 rounded-xl border px-2 py-1.5 text-xs font-bold break-normal ${
                  idx === 4 ? 'col-span-2 sm:col-span-1' : ''
                } ${
                  active
                    ? 'morph-accent-btn border-[var(--accent)]/60 shadow-sm'
                    : 'border-[var(--line)]/70 bg-[var(--surface)]/60 text-[var(--muted)] hover:border-[var(--accent)]/40 hover:text-[var(--ink)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{isTr ? item.tr : item.en}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4">
          {/* [Roadmap 3C] Live i / N Batch Processing Progress Banner */}
          {batchProgress && (
            <div className="rounded-2xl border border-[var(--accent)]/45 bg-[var(--accent)]/12 p-3">
              <div className="mb-1.5 flex items-center justify-between gap-2 text-xs font-bold">
                <span className="flex min-w-0 items-center gap-2 text-[var(--ink)]">
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--accent-text)]" />
                  <span className="truncate">
                    {isTr ? 'Toplu işleniyor:' : 'Batch processing:'} {batchProgress.fileName}
                  </span>
                </span>
                <span className="font-mono-num shrink-0 text-[var(--accent-text)]">
                  {batchProgress.current} / {batchProgress.total}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface)]">
                <div
                  className="h-full rounded-full bg-[var(--accent-btn-start,var(--accent))] transition-all duration-200"
                  style={{width: `${Math.round((batchProgress.current / batchProgress.total) * 100)}%`}}
                />
              </div>
            </div>
          )}

          {!file ? (
            <button
              type="button"
              onClick={() => {
                appendOnPickRef.current = false;
                inputRef.current?.click();
              }}
              className="flex w-full flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-[var(--line)] bg-[var(--inset)] py-14 text-center hover:border-[var(--accent)]"
            >
              <Upload className="h-8 w-8 text-[var(--accent-text)]" />
              <p className="text-sm font-bold text-[var(--ink)]">
                {isTr ? 'Görsel veya SVG Dosyaları Seç' : 'Pick Image or SVG Files'}
              </p>
              <p className="text-xs text-[var(--muted)]">
                {isTr ? 'Toplu işlem için birden fazla görsel seçebilirsiniz' : 'Select multiple images for batch processing'}
              </p>
            </button>
          ) : (
            <>
              {/* TAB 1: LIVE COMPARE */}
              {tab === 'compare' && (
                <div className="space-y-3.5">
                  {origUrl && cmpPreview && (() => {
                    const mimeLower = (cmpPreview.mime || cmpPreview.blob.type || '').toLowerCase();
                    const actualFmtLabel = mimeLower.includes('avif')
                      ? 'AVIF'
                      : mimeLower.includes('webp')
                        ? cmpFormat === 'avif'
                          ? 'WEBP (AVIF Fallback)'
                          : 'WEBP'
                        : mimeLower.includes('png')
                          ? 'PNG'
                          : mimeLower.includes('jpeg') || mimeLower.includes('jpg')
                            ? 'JPEG'
                            : cmpFormat.toUpperCase();
                    return (
                      <ImageCompareSlider
                        beforeUrl={origUrl}
                        afterUrl={cmpPreview.url}
                        lang={lang}
                        beforeLabel={`${isTr ? 'Orijinal' : 'Original'} · ${formatBytes(file.size)}`}
                        afterLabel={`${actualFmtLabel} · ${formatBytes(cmpPreview.size)} ${
                          savingsPct !== null && savingsPct > 0 ? `(-%${savingsPct})` : ''
                        }`}
                      />
                    );
                  })()}
                  <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3.5 sm:grid-cols-2">
                    <div>
                      <p className="mb-1.5 text-[11px] font-bold text-[var(--muted)]">
                        {isTr ? 'Çıktı Formatı' : 'Output Format'}
                      </p>
                      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                        {(['webp', 'jpeg', 'avif', 'png'] as const).map((fmt) => (
                          <button
                            key={fmt}
                            type="button"
                            onClick={() => setCmpFormat(fmt)}
                            className={`min-h-[38px] rounded-xl border py-1.5 text-xs font-bold uppercase ${
                              cmpFormat === fmt
                                ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
                                : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
                            }`}
                          >
                            {fmt}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="flex items-center justify-between text-[11px] font-bold text-[var(--muted)]">
                        <span>{isTr ? 'Kalite' : 'Quality'}</span>
                        <span className="font-mono-num text-[var(--accent-text)]">%{cmpQuality}</span>
                      </label>
                      <input
                        type="range"
                        aria-label={isTr ? 'Kalite' : 'Quality'}
                        min={15}
                        max={100}
                        value={cmpQuality}
                        onChange={(e) => setCmpQuality(Number(e.target.value))}
                        style={{'--slider-pct': `${((cmpQuality - 15) / 85) * 100}%`} as React.CSSProperties}
                        className="morph-slider mt-2"
                      />
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] text-[var(--muted)]">{isTr ? 'Maks Genişlik:' : 'Max W:'}</span>
                        {[0, 1920, 1280, 800].map((mw) => (
                          <button
                            key={mw}
                            type="button"
                            onClick={() => setCmpMaxW(mw)}
                            className={`min-h-[36px] rounded-lg border px-2.5 text-[11px] font-bold ${
                              cmpMaxW === mw
                                ? 'border-[var(--accent-btn-start,var(--accent))] bg-[var(--accent-btn-start,var(--accent))] text-[var(--accent-ink)]'
                                : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--accent)]/50'
                            }`}
                          >
                            {mw === 0 ? (isTr ? 'Orijinal' : 'Orig') : `${mw}px`}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: SMART TARGET KB */}
              {tab === 'target_kb' && (
                <div className="space-y-3.5">
                  <div className="space-y-3 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-4">
                    <p className="text-xs font-bold text-[var(--ink)]">
                      {isTr
                        ? 'Hedef Boyuta Göre Akıllı Sıkıştırma'
                        : 'Smart Target File Size Compression'}
                    </p>
                    <p className="text-[11px] text-[var(--muted)]">
                      {isTr
                        ? 'İstediğin KB sınırını gir; Morph ikili arama ile o sınırın altındaki en yüksek kaliteyi otomatik bulur.'
                        : 'Enter your KB budget; Morph binary-searches the highest possible quality under that limit.'}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {[100, 250, 500, 1024, 2048].map((kb) => (
                        <button
                          key={kb}
                          type="button"
                          onClick={() => setTargetKb(kb)}
                          className={`min-h-[38px] rounded-xl border px-3 py-1.5 font-mono text-xs font-bold ${
                            targetKb === kb
                              ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
                              : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
                          }`}
                        >
                          {kb >= 1024 ? `${kb / 1024} MB` : `${kb} KB`}
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="number"
                        min={20}
                        max={20000}
                        value={targetKb}
                        onChange={(e) => setTargetKb(Math.max(20, Number(e.target.value) || 500))}
                        className="font-mono-num min-h-[40px] w-24 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm font-bold text-[var(--ink)] outline-none focus:border-[var(--accent)] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                      />
                      <span className="text-xs font-bold text-[var(--muted)]">KB</span>
                      <div className="ml-auto flex gap-1">
                        {(['webp', 'jpeg'] as const).map((f) => (
                          <button
                            key={f}
                            type="button"
                            onClick={() => setTargetFmt(f)}
                            className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-bold uppercase ${
                              targetFmt === f
                                ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
                                : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
                            }`}
                          >
                            {f}
                          </button>
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleRunTargetKb}
                      className="morph-accent-btn flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--accent)]/60 text-xs font-bold"
                    >
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Gauge className="h-4 w-4" />}
                      <span>{isTr ? 'En İyi Kaliteyi Hesapla' : 'Calculate Optimal Quality'}</span>
                    </button>
                    {targetResult && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/12 px-3.5 py-2.5 text-xs">
                        <span className="font-bold text-[var(--accent-text)]">
                          ✓ {formatBytes(file.size)} → {formatBytes(targetResult.blob.size)}
                        </span>
                        <span className="font-mono-num text-[var(--muted)]">
                          Q:%{targetResult.quality} · {isTr ? 'Ölçek' : 'Scale'}:%{targetResult.scale}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: BACKGROUND REMOVER & COLOR PALETTE */}
              {tab === 'bg_palette' && (
                <div className="space-y-4">
                  {/* Color Palette Strip */}
                  <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3.5">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-bold text-[var(--ink)]">
                        {isTr ? 'Baskın Renk Paleti (HEX)' : 'Dominant Color Palette (HEX)'}
                      </span>
                      <button
                        type="button"
                        disabled={palette.length === 0 || busy}
                        onClick={async () => {
                          if (palette.length === 0) return;
                          setBusy(true);
                          try {
                            const png = await renderPaletteCardPng(palette, file.name);
                            onExportBlob(png, `${file.name.replace(/\.[^.]+$/, '')}_palette.png`, isTr ? 'Renk Paleti' : 'Color Palette');
                            onClose();
                          } catch (err) {
                            onShowToast?.(
                              err instanceof Error
                                ? err.message
                                : isTr
                                  ? 'Palet kartı oluşturulamadı.'
                                  : 'Failed to export swatch PNG.'
                            );
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="min-h-[36px] rounded-xl border border-[var(--accent)]/45 bg-[var(--accent)]/10 px-2 text-[11px] font-bold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent)]/18 disabled:opacity-40"
                      >
                        {isTr ? 'Palet Kartı İndir (PNG)' : 'Export Swatch PNG'}
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2 min-[400px]:grid-cols-3 sm:grid-cols-6">
                      {palette.map((sw) => (
                        <button
                          key={sw.hex}
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(sw.hex);
                            setCopiedHex(sw.hex);
                            onShowToast?.(`${sw.hex} ${isTr ? 'kopyalandı' : 'copied'}`);
                            setTimeout(() => setCopiedHex(''), 1500);
                          }}
                          className="group min-w-0 overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface)] text-left"
                        >
                          <div className="h-10 w-full" style={{backgroundColor: sw.hex}} />
                          <div className="flex items-center justify-between gap-1 px-2 py-1.5">
                            <span className="font-mono text-[10px] font-bold text-[var(--ink)]">{sw.hex}</span>
                            {copiedHex === sw.hex ? (
                              <Check className="h-3 w-3 shrink-0 text-[var(--accent-text)]" />
                            ) : (
                              <Copy className="h-3 w-3 shrink-0 text-[var(--muted)] opacity-60 group-hover:opacity-100" />
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Background Remover + [Roadmap 3C] Eyedropper Color-Pick */}
                  <div className="space-y-3 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink)]">
                        <Eraser className="h-4 w-4 text-[var(--accent-text)]" />
                        {isTr ? 'Tek Dokunuşla Arka Plan Sil (Şeffaf PNG)' : 'One-Tap Background Remover (Transparent PNG)'}
                      </span>
                      <div className="flex gap-1">
                        {(['edges', 'global'] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setBgMode(m)}
                            className={`min-h-[36px] rounded-xl border px-2.5 text-[11px] font-bold ${
                              bgMode === m
                                ? 'border-[var(--accent-btn-start,var(--accent))] bg-[var(--accent-btn-start,var(--accent))] text-[var(--accent-ink)]'
                                : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--accent)]/50'
                            }`}
                          >
                            {m === 'edges' ? (isTr ? 'Kenardan' : 'Edge Fill') : isTr ? 'Tüm Renk' : 'Global'}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* [Roadmap 3C] Eyedropper Target Color Swatch Feedback Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2">
                      <div className="flex items-center gap-2 text-[11px]">
                        <Pipette className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                        {bgTargetColor ? (
                          <span className="flex items-center gap-1.5 font-bold text-[var(--ink)]">
                            <span
                              className="inline-block h-4 w-4 shrink-0 rounded-md border border-black/25 shadow-sm"
                              style={{backgroundColor: bgTargetColor.hex}}
                            />
                            <span className="font-mono-num">{bgTargetColor.hex}</span>
                            <span className="text-[10px] font-semibold text-[var(--muted)]">
                              ({isTr ? 'Damlalık' : 'Picked'})
                            </span>
                          </span>
                        ) : (
                          <span className="font-semibold text-[var(--muted)]">
                            {isTr
                              ? 'Hedef renk için önizlemeye dokunun (Otomatik köşe)'
                              : 'Tap preview to sample color (Auto corners)'}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        {bgPreviewUrl && (
                          <button
                            type="button"
                            onClick={() => setBgShowOriginal((v) => !v)}
                            className="min-h-[28px] rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2 text-[10px] font-bold text-[var(--ink)] hover:border-[var(--accent)]"
                          >
                            {bgShowOriginal
                              ? isTr
                                ? 'Sonucu Göster'
                                : 'Show Result'
                              : isTr
                                ? 'Orijinali Göster'
                                : 'Show Original'}
                          </button>
                        )}
                        {bgTargetColor && (
                          <button
                            type="button"
                            onClick={() => {
                              setBgTargetColor(null);
                              void handleRunRemoveBg(null);
                            }}
                            className="min-h-[28px] rounded-lg border border-[var(--accent)]/40 bg-[var(--accent)]/12 px-2 text-[10px] font-bold text-[var(--accent-text)]"
                          >
                            {isTr ? 'Otomatik' : 'Auto'}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3.5">
                      <label className="block text-[11px] text-[var(--muted)]">
                        <span className="flex items-center justify-between">
                          <span>{isTr ? 'Tolerans' : 'Tolerance'}</span>
                          <span className="font-mono-num font-bold text-[var(--accent-text)]">{bgTol}</span>
                        </span>
                        <input
                          type="range"
                          aria-label={isTr ? 'Tolerans' : 'Tolerance'}
                          min={8}
                          max={85}
                          value={bgTol}
                          onChange={(e) => setBgTol(Number(e.target.value))}
                          style={{'--slider-pct': `${((bgTol - 8) / 77) * 100}%`} as React.CSSProperties}
                          className="morph-slider mt-2"
                        />
                      </label>
                      <label className="block text-[11px] text-[var(--muted)]">
                        <span className="flex items-center justify-between">
                          <span>{isTr ? 'Yumuşatma' : 'Feather'}</span>
                          <span className="font-mono-num font-bold text-[var(--accent-text)]">{bgFeather}</span>
                        </span>
                        <input
                          type="range"
                          aria-label={isTr ? 'Yumuşatma' : 'Feather'}
                          min={2}
                          max={40}
                          value={bgFeather}
                          onChange={(e) => setBgFeather(Number(e.target.value))}
                          style={{'--slider-pct': `${((bgFeather - 2) / 38) * 100}%`} as React.CSSProperties}
                          className="morph-slider mt-2"
                        />
                      </label>
                    </div>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRunRemoveBg()}
                      className="morph-accent-btn flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--accent)]/60 text-xs font-bold"
                    >
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eraser className="h-4 w-4" />}
                      <span>{isTr ? 'Arka Planı Önizle' : 'Preview Transparent Result'}</span>
                    </button>

                    {/* [Roadmap 3C] Interactive Eyedropper Preview Canvas (always visible when image loaded) */}
                    {(bgPreviewUrl || origUrl) && (
                      <div
                        className="relative flex h-52 items-center justify-center overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2"
                        style={{
                          backgroundImage:
                            'linear-gradient(45deg, rgba(148,163,184,0.18) 25%, transparent 25%), linear-gradient(-45deg, rgba(148,163,184,0.18) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.18) 75%), linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.18) 75%)',
                          backgroundSize: '16px 16px',
                          backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
                        }}
                      >
                        <img
                          src={bgPreviewUrl && !bgShowOriginal ? bgPreviewUrl : origUrl}
                          alt={bgPreviewUrl && !bgShowOriginal ? 'No BG' : file.name}
                          onClick={handleEyedropperSample}
                          title={isTr ? 'Renk seçmek için tıklayın' : 'Click to pick background color'}
                          className="max-h-full max-w-full cursor-crosshair select-none object-contain"
                        />
                        <span className="pointer-events-none absolute left-2 top-2 flex items-center gap-1 rounded-lg bg-black/70 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-sm">
                          <Pipette className="h-3 w-3" />
                          <span>
                            {bgPreviewUrl && !bgShowOriginal
                              ? isTr
                                ? 'Şeffaf Önizleme · Renk Seç'
                                : 'Transparent · Tap to Pick'
                              : isTr
                                ? 'Renk Seçmek İçin Tıkla'
                                : 'Tap Image to Sample Color'}
                          </span>
                        </span>
                        {bgTargetColor && (
                          <span className="pointer-events-none absolute bottom-2 right-2 flex items-center gap-1.5 rounded-lg bg-black/75 px-2 py-1 font-mono text-[10px] font-bold text-white shadow backdrop-blur-sm">
                            <span
                              className="inline-block h-3 w-3 rounded-sm border border-white/60"
                              style={{backgroundColor: bgTargetColor.hex}}
                            />
                            {bgTargetColor.hex}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {tab === 'develop' && file && (
                <ImageDevelopPanel
                  file={file}
                  batchFiles={batchFiles}
                  isTr={isTr}
                  onExportBlob={onExportBlob}
                  onShowToast={onShowToast}
                />
              )}

              {/* TAB 4: MODERN FORMATS (ICO / AVIF / SVG->PNG) */}
              {tab === 'modern' && (
                <div className="space-y-3 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-4">
                  <p className="text-xs font-bold text-[var(--ink)]">
                    {isTr ? 'Yeni Nesil Format & Uygulama İkonu (.ICO / AVIF / SVG→PNG)' : 'Next-Gen Format & Icon Export (.ICO / AVIF / SVG→PNG)'}
                  </p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(
                      [
                        {id: 'ico' as const, title: 'Windows .ICO', desc: isTr ? '16–256px çoklu boyut' : '16–256px multi-size'},
                        {id: 'avif' as const, title: 'AVIF', desc: isTr ? 'Ultra küçük yeni nesil' : 'Ultra-small next-gen'},
                        {id: 'webp' as const, title: 'WebP', desc: isTr ? 'Yüksek hız / web' : 'Fast / web-ready'},
                        {id: 'png' as const, title: 'PNG (SVG→PNG)', desc: isTr ? 'Kayıpsız şeffaf' : 'Lossless transparent'},
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setModernFmt(opt.id)}
                        className={`rounded-2xl border p-3 text-left transition-colors ${
                          modernFmt === opt.id
                            ? 'border-[var(--accent)] bg-[var(--accent)]/14 text-[var(--ink)]'
                            : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
                        }`}
                      >
                        <p className="text-xs font-extrabold text-[var(--ink)]">{opt.title}</p>
                        <p className="mt-0.5 text-[10px] text-[var(--muted)]">{opt.desc}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-[var(--line)] px-4 pt-3 pb-[max(0.75rem,var(--morph-safe-bottom))]">
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-4 text-xs font-bold text-[var(--muted)]"
          >
            {isTr ? 'Kapat' : 'Close'}
          </button>
          {tab !== 'develop' && (
            <button
              type="button"
              disabled={!file || busy}
              onClick={handleExportCurrent}
              className="morph-accent-btn flex min-h-[42px] items-center gap-2 rounded-2xl border border-[var(--accent)]/60 px-6 text-xs font-extrabold shadow-md disabled:opacity-40"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              <span>
                {batchProgress
                  ? `${batchProgress.current} / ${batchProgress.total}`
                  : isBatch
                    ? isTr
                      ? `Tümünü Dışa Aktar (${batchFiles.length})`
                      : `Export All (${batchFiles.length})`
                    : isTr
                      ? 'Dışa Aktar ve Kaydet'
                      : 'Export & Save'}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
