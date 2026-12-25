import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Copy, Download, Layers, Loader2, Pipette, RotateCcw, Sparkles, Stamp, Sun, Undo2, Wand2, ZoomIn} from 'lucide-react';
import {
  applyCloneStamp,
  applyLocalAutoEnhance,
  applySpotHealBrush,
  upscaleAndSharpenBufferAsync,
} from '../engine/imageEnhanceOps';

export interface ImageDevelopRecipe {
  wbR: number;
  wbG: number;
  wbB: number;
  exposure: number; // -50..50
  contrast: number; // -50..50
  horizonDeg: number; // -15..15
  vignette: number; // 0..100
  autoEnhance?: boolean;
}

interface SpotHealMark {
  nx: number; // 0..1
  ny: number; // 0..1
  radiusPct: number; // 0.015..0.06
}

interface CloneStampMark {
  srcNx: number;
  srcNy: number;
  dstNx: number;
  dstNy: number;
  radiusPct: number;
}

const RECIPE_STORAGE_KEY = 'morph_image_recipe_v1';

const DEFAULT_RECIPE: ImageDevelopRecipe = {
  wbR: 1,
  wbG: 1,
  wbB: 1,
  exposure: 0,
  contrast: 0,
  horizonDeg: 0,
  vignette: 0,
  autoEnhance: false,
};

interface ImageDevelopPanelProps {
  file: File;
  batchFiles?: File[];
  isTr: boolean;
  onExportBlob: (blob: Blob, fileName: string, toolLabel: string) => void;
  onShowToast?: (msg: string) => void;
}

export const ImageDevelopPanel: React.FC<ImageDevelopPanelProps> = ({
  file,
  batchFiles,
  isTr,
  onExportBlob,
  onShowToast,
}) => {
  const [recipe, setRecipe] = useState<ImageDevelopRecipe>(DEFAULT_RECIPE);
  const [tool, setTool] = useState<'none' | 'wb' | 'heal' | 'clone'>('none');
  const [showClipping, setShowClipping] = useState(false);
  const [healRadiusPct, setHealRadiusPct] = useState(0.03);
  const [spots, setSpots] = useState<SpotHealMark[]>([]);
  const [clones, setClones] = useState<CloneStampMark[]>([]);
  const [cloneSource, setCloneSource] = useState<{nx: number; ny: number} | null>(null);
  const [upscaling, setUpscaling] = useState(false);
  const [batchApplying, setBatchApplying] = useState<{current: number; total: number} | null>(null);
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [loadError, setLoadError] = useState(false);
  const loadTokenRef = useRef(0);
  const [hasSavedRecipe, setHasSavedRecipe] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem(RECIPE_STORAGE_KEY));
    } catch {
      return false;
    }
  });

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const histCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const token = ++loadTokenRef.current;
    setImgEl(null);
    setLoadError(false);
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (loadTokenRef.current !== token) return;
      setImgEl(img);
      setLoadError(false);
    };
    img.onerror = () => {
      if (loadTokenRef.current !== token) return;
      setImgEl(null);
      setLoadError(true);
    };
    img.src = url;
    setSpots([]);
    setClones([]);
    setCloneSource(null);
    return () => {
      loadTokenRef.current += 1;
      URL.revokeObjectURL(url);
    };
  }, [file]);

  const renderToCanvas = useCallback(
    (
      canvas: HTMLCanvasElement,
      sourceImg: HTMLImageElement,
      rec: ImageDevelopRecipe,
      healSpots: SpotHealMark[],
      cloneMarks: CloneStampMark[],
      withClippingOverlay: boolean,
      maxDim: number,
      fillWhite = false
    ) => {
      const natW = sourceImg.naturalWidth || 800;
      const natH = sourceImg.naturalHeight || 600;
      const scale = Math.min(1, maxDim / Math.max(natW, natH));
      const w = Math.max(16, Math.round(natW * scale));
      const h = Math.max(16, Math.round(natH * scale));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      const ctx = canvas.getContext('2d', {willReadFrequently: true});
      if (!ctx) return null;

      ctx.save();
      if (fillWhite) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
      } else {
        ctx.clearRect(0, 0, w, h);
      }

      // Horizon straighten with auto-zoom so corners never show black triangles
      const rad = (rec.horizonDeg * Math.PI) / 180;
      const absSin = Math.abs(Math.sin(rad));
      const absCos = Math.abs(Math.cos(rad));
      const zoom = rec.horizonDeg === 0 ? 1 : Math.max(absCos + (absSin * h) / w, absCos + (absSin * w) / h);
      ctx.translate(w / 2, h / 2);
      ctx.rotate(rad);
      ctx.scale(zoom, zoom);
      ctx.drawImage(sourceImg, -w / 2, -h / 2, w, h);
      ctx.restore();

      const imgData = ctx.getImageData(0, 0, w, h);
      let workingData: Uint8ClampedArray = imgData.data;

      // [AI-04] Apply Clone Stamp marks
      for (const cm of cloneMarks) {
        const r = Math.max(4, Math.round(cm.radiusPct * Math.min(w, h)));
        const stamped = applyCloneStamp(
          {width: w, height: h, data: workingData},
          Math.round(cm.srcNx * w),
          Math.round(cm.srcNy * h),
          Math.round(cm.dstNx * w),
          Math.round(cm.dstNy * h),
          r
        );
        workingData = stamped.data;
      }

      // [AI-04] Apply Harmonic Spot Healing marks
      for (const sp of healSpots) {
        const r = Math.max(4, Math.round(sp.radiusPct * Math.min(w, h)));
        const healed = applySpotHealBrush(
          {width: w, height: h, data: workingData},
          Math.round(sp.nx * w),
          Math.round(sp.ny * h),
          r,
          16
        );
        workingData = healed.data;
      }

      // [AI-06] Optional AI-Free Local Auto Enhance (percentile stretch + damped Gray-World WB + S-curve)
      if (rec.autoEnhance) {
        const enhanced = applyLocalAutoEnhance(
          {width: w, height: h, data: workingData},
          {strength: 0.72, whiteBalance: true, contrastBoost: 0.18}
        );
        workingData = enhanced.buffer.data;
      }

      if (workingData !== imgData.data) {
        imgData.data.set(workingData);
      }
      const data = imgData.data;

      // Apply White Balance + Exposure + Contrast + compute RGB Histogram
      const expGain = Math.pow(2, rec.exposure / 35);
      const contrastFactor = (100 + rec.contrast) / 100;
      const histR = new Uint32Array(64);
      const histG = new Uint32Array(64);
      const histB = new Uint32Array(64);
      const cleanData = withClippingOverlay ? new Uint8ClampedArray(data.length) : null;

      for (let i = 0; i < data.length; i += 4) {
        let rVal = data[i] * rec.wbR * expGain;
        let gVal = data[i + 1] * rec.wbG * expGain;
        let bVal = data[i + 2] * rec.wbB * expGain;

        rVal = (rVal - 128) * contrastFactor + 128;
        gVal = (gVal - 128) * contrastFactor + 128;
        bVal = (bVal - 128) * contrastFactor + 128;

        const cr = Math.max(0, Math.min(255, Math.round(rVal)));
        const cg = Math.max(0, Math.min(255, Math.round(gVal)));
        const cb = Math.max(0, Math.min(255, Math.round(bVal)));

        histR[cr >> 2]++;
        histG[cg >> 2]++;
        histB[cb >> 2]++;

        if (cleanData) {
          cleanData[i] = cr;
          cleanData[i + 1] = cg;
          cleanData[i + 2] = cb;
          cleanData[i + 3] = data[i + 3];
        }

        if (withClippingOverlay) {
          if (cr >= 252 && cg >= 252 && cb >= 252) {
            data[i] = 244;
            data[i + 1] = 63;
            data[i + 2] = 94;
            continue;
          }
          if (cr <= 3 && cg <= 3 && cb <= 3) {
            data[i] = 56;
            data[i + 1] = 189;
            data[i + 2] = 248;
            continue;
          }
        }
        data[i] = cr;
        data[i + 1] = cg;
        data[i + 2] = cb;
      }

      ctx.putImageData(imgData, 0, 0);

      // Natural radial vignette
      if (rec.vignette > 0) {
        const grad = ctx.createRadialGradient(
          w / 2,
          h / 2,
          Math.min(w, h) * 0.25,
          w / 2,
          h / 2,
          Math.hypot(w, h) * 0.55
        );
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, `rgba(0,0,0,${((rec.vignette / 100) * 0.78).toFixed(3)})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }

      return {histR, histG, histB, w, h, cleanData};
    },
    []
  );

  const cleanPreviewRef = useRef<{w: number; h: number; data: Uint8ClampedArray} | null>(null);

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !imgEl) return;
    const stats = renderToCanvas(canvas, imgEl, recipe, spots, clones, showClipping, 900);
    cleanPreviewRef.current = stats?.cleanData
      ? {w: stats.w, h: stats.h, data: stats.cleanData}
      : null;
    const hCanvas = histCanvasRef.current;
    if (!stats || !hCanvas) return;
    const hCtx = hCanvas.getContext('2d');
    if (!hCtx) return;
    const hw = hCanvas.width;
    const hh = hCanvas.height;
    hCtx.clearRect(0, 0, hw, hh);
    hCtx.fillStyle = '#09090B';
    hCtx.fillRect(0, 0, hw, hh);
    let maxBin = 1;
    for (let i = 1; i < 63; i++) {
      maxBin = Math.max(maxBin, stats.histR[i], stats.histG[i], stats.histB[i]);
    }
    const drawChannel = (bins: Uint32Array, color: string) => {
      hCtx.beginPath();
      hCtx.moveTo(0, hh);
      for (let i = 0; i < 64; i++) {
        const x = (i / 63) * hw;
        const y = hh - Math.min(1, bins[i] / maxBin) * (hh - 4);
        hCtx.lineTo(x, y);
      }
      hCtx.lineTo(hw, hh);
      hCtx.closePath();
      hCtx.fillStyle = color;
      hCtx.fill();
    };
    hCtx.globalCompositeOperation = 'lighter';
    drawChannel(stats.histR, 'rgba(244,63,94,0.55)');
    drawChannel(stats.histG, 'rgba(52,211,153,0.55)');
    drawChannel(stats.histB, 'rgba(56,189,248,0.55)');
    hCtx.globalCompositeOperation = 'source-over';
  }, [imgEl, recipe, spots, clones, showClipping, renderToCanvas]);

  const handleCanvasTap = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = previewCanvasRef.current;
    if (!canvas || tool === 'none') return;
    const rect = canvas.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));

    if (tool === 'wb') {
      const px = Math.min(canvas.width - 1, Math.max(0, Math.round(nx * canvas.width)));
      const py = Math.min(canvas.height - 1, Math.max(0, Math.round(ny * canvas.height)));
      let r: number;
      let g: number;
      let b: number;
      const clean = cleanPreviewRef.current;
      if (clean && clean.w === canvas.width && clean.h === canvas.height) {
        const idx = (py * clean.w + px) * 4;
        r = Math.max(12, clean.data[idx]);
        g = Math.max(12, clean.data[idx + 1]);
        b = Math.max(12, clean.data[idx + 2]);
      } else {
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const d = ctx.getImageData(px, py, 1, 1).data;
        r = Math.max(12, d[0]);
        g = Math.max(12, d[1]);
        b = Math.max(12, d[2]);
      }
      const gray = (r + g + b) / 3;
      setRecipe((prev) => ({
        ...prev,
        wbR: Math.max(0.65, Math.min(1.5, prev.wbR * (gray / r))),
        wbG: Math.max(0.65, Math.min(1.5, prev.wbG * (gray / g))),
        wbB: Math.max(0.65, Math.min(1.5, prev.wbB * (gray / b))),
      }));
      setTool('none');
      onShowToast?.(isTr ? 'Beyaz dengesi nötrlendi' : 'White balance neutralized');
      return;
    }

    if (tool === 'heal') {
      setSpots((prev) => [...prev, {nx, ny, radiusPct: healRadiusPct}]);
      return;
    }

    if (tool === 'clone') {
      if (!cloneSource) {
        setCloneSource({nx, ny});
        onShowToast?.(
          isTr ? 'Kaynak noktası seçildi — şimdi hedef noktaya dokun' : 'Source picked — now tap target spot'
        );
      } else {
        setClones((prev) => [
          ...prev,
          {srcNx: cloneSource.nx, srcNy: cloneSource.ny, dstNx: nx, dstNy: ny, radiusPct: healRadiusPct},
        ]);
        setCloneSource(null);
      }
    }
  };

  const handleCopyRecipe = () => {
    try {
      localStorage.setItem(RECIPE_STORAGE_KEY, JSON.stringify(recipe));
      setHasSavedRecipe(true);
      onShowToast?.(isTr ? 'Düzenleme tarifi kopyalandı' : 'Edit recipe copied');
    } catch {
      // ignore storage errors
    }
  };

  const handlePasteRecipe = () => {
    try {
      const raw = localStorage.getItem(RECIPE_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<ImageDevelopRecipe>;
      setRecipe({...DEFAULT_RECIPE, ...parsed});
      onShowToast?.(isTr ? 'Düzenleme tarifi uygulandı' : 'Edit recipe pasted');
    } catch {
      // ignore parse errors
    }
  };

  const handleExportDeveloped = () => {
    if (!imgEl) {
      onShowToast?.(isTr ? 'Görsel yüklenemedi.' : 'Image could not be loaded.');
      return;
    }
    const outCanvas = document.createElement('canvas');
    renderToCanvas(outCanvas, imgEl, recipe, spots, clones, false, 2400, true);
    outCanvas.toBlob(
      (blob) => {
        outCanvas.width = 0;
        outCanvas.height = 0;
        if (!blob) {
          onShowToast?.(isTr ? 'Görsel dışa aktarılamadı.' : 'Failed to export developed image.');
          return;
        }
        const base = file.name.replace(/\.[^/.]+$/, '') || 'morph-photo';
        onExportBlob(blob, `${base}_developed.jpg`, isTr ? 'Fotoğraf Geliştir' : 'Photo Develop');
      },
      'image/jpeg',
      0.92
    );
  };

  // [Feature #2] Batch apply current Develop recipe across all queued images
  const handleBatchApplyRecipe = async () => {
    if (!batchFiles || batchFiles.length <= 1 || batchApplying || upscaling) return;
    setBatchApplying({current: 0, total: batchFiles.length});
    let exportedCount = 0;
    try {
      for (let i = 0; i < batchFiles.length; i++) {
        const itemFile = batchFiles[i];
        setBatchApplying({current: i + 1, total: batchFiles.length});
        await new Promise<void>((r) => window.setTimeout(r, 0));
        const url = URL.createObjectURL(itemFile);
        const workCanvas = document.createElement('canvas');
        try {
          const loadedImg = await new Promise<HTMLImageElement>((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = () => reject(new Error('Image decode failed'));
            el.src = url;
          });
          const itemSpots = itemFile === file ? spots : [];
          const itemClones = itemFile === file ? clones : [];
          renderToCanvas(workCanvas, loadedImg, recipe, itemSpots, itemClones, false, 2400, true);
          const blob = await new Promise<Blob | null>((resolve) =>
            workCanvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92)
          );
          if (blob) {
            const base = itemFile.name.replace(/\.[^/.]+$/, '') || `morph-photo-${i + 1}`;
            onExportBlob(blob, `${base}_developed.jpg`, isTr ? 'Toplu Fotoğraf Geliştir' : 'Batch Photo Develop');
            exportedCount++;
          }
        } finally {
          workCanvas.width = 0;
          workCanvas.height = 0;
          URL.revokeObjectURL(url);
        }
      }
      if (exportedCount > 0) {
        onShowToast?.(
          isTr
            ? `Tarif ${exportedCount} görsele uygulandı ve dışa aktarıldı.`
            : `Recipe applied and exported to ${exportedCount} images.`
        );
      } else {
        onShowToast?.(isTr ? 'Hiçbir görsel işlenemedi.' : 'No images could be processed.');
      }
    } catch (err) {
      onShowToast?.(
        err instanceof Error
          ? err.message
          : isTr
            ? 'Toplu tarif uygulaması başarısız oldu.'
            : 'Batch recipe apply failed.'
      );
    } finally {
      setBatchApplying(null);
    }
  };

  // [AI-05] Offline 2x Upscale + Unsharp Mask (O-3: async chunked, in-place sharpen, mobile-safe RAM cap)
  const handleExportUpscaled2x = () => {
    if (!imgEl || upscaling || batchApplying) return;
    setUpscaling(true);
    void (async () => {
      let upCanvas: HTMLCanvasElement | null = null;
      try {
        await new Promise((resolve) => setTimeout(resolve, 16));
        const navMem = (navigator as Navigator & {deviceMemory?: number}).deviceMemory;
        const isMobileOrLowRam =
          (typeof navMem === 'number' && navMem <= 4) ||
          /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent || '');
        const maxEdge = isMobileOrLowRam ? 3072 : 4096;
        const maxPixels = isMobileOrLowRam ? 8_388_608 : 16_777_216;

        const baseCanvas = document.createElement('canvas');
        renderToCanvas(baseCanvas, imgEl, recipe, spots, clones, false, isMobileOrLowRam ? 1536 : 2048, true);
        const bCtx = baseCanvas.getContext('2d');
        if (!bCtx) throw new Error('2D context unavailable');
        const srcData = bCtx.getImageData(0, 0, baseCanvas.width, baseCanvas.height);
        baseCanvas.width = 0;
        baseCanvas.height = 0;

        const {buffer: upBuf, clamped} = await upscaleAndSharpenBufferAsync(
          {width: srcData.width, height: srcData.height, data: srcData.data},
          {scale: 2, sharpenAmount: 0.55, maxEdge, maxPixels}
        );

        upCanvas = document.createElement('canvas');
        upCanvas.width = upBuf.width;
        upCanvas.height = upBuf.height;
        const uCtx = upCanvas.getContext('2d');
        if (!uCtx) throw new Error('2D context unavailable');
        const outImg = new ImageData(
          new Uint8ClampedArray(upBuf.data.buffer as ArrayBuffer, upBuf.data.byteOffset, upBuf.data.byteLength),
          upBuf.width,
          upBuf.height
        );
        uCtx.putImageData(outImg, 0, 0);

        const blob = await new Promise<Blob | null>((resolve) =>
          upCanvas!.toBlob((b) => resolve(b), 'image/jpeg', 0.93)
        );
        upCanvas.width = 0;
        upCanvas.height = 0;
        upCanvas = null;
        if (!blob) {
          onShowToast?.(isTr ? '2× büyütme başarısız oldu.' : '2× upscale failed.');
          return;
        }
        const base = file.name.replace(/\.[^/.]+$/, '') || 'morph-photo';
        onExportBlob(blob, `${base}_2x_${upBuf.width}x${upBuf.height}.jpg`, isTr ? '2× Büyüt & Keskinleştir' : '2× Upscale & Sharpen');
        if (clamped) {
          onShowToast?.(
            isTr ? `Bellek güvenliği için ${upBuf.width}×${upBuf.height}px ile sınırlandı` : `Capped to ${upBuf.width}×${upBuf.height}px for memory safety`
          );
        }
      } catch {
        if (upCanvas) {
          upCanvas.width = 0;
          upCanvas.height = 0;
        }
        onShowToast?.(isTr ? '2× büyütme başarısız oldu.' : '2× upscale failed.');
      } finally {
        setUpscaling(false);
      }
    })();
  };

  return (
    <div className="space-y-3">
      {/* Interactive Canvas Stage */}
      <div className="relative flex min-h-[160px] items-center justify-center overflow-hidden rounded-2xl border border-[var(--line)] bg-[#09090B] p-2">
        {loadError ? (
          <p className="px-4 py-8 text-center text-xs font-semibold text-rose-400">
            {isTr
              ? 'Görsel okunamadı (dosya bozuk veya desteklenmeyen biçimde olabilir).'
              : 'Unable to decode image (file may be corrupted or unsupported).'}
          </p>
        ) : (
          <canvas
            ref={previewCanvasRef}
            onPointerDown={handleCanvasTap}
            className={`max-h-[38vh] w-auto max-w-full rounded-lg ${
              tool !== 'none' ? 'cursor-crosshair touch-none' : ''
            }`}
          />
        )}
        {tool !== 'none' && (
          <span className="pointer-events-none absolute left-2.5 top-2.5 rounded-lg bg-black/80 px-2.5 py-1 text-[10.5px] font-bold text-white">
            {tool === 'wb'
              ? isTr
                ? 'Beyaz/gri bir noktaya dokun'
                : 'Tap a neutral white/gray point'
              : tool === 'clone'
                ? cloneSource
                  ? isTr
                    ? 'Şimdi yapıştırılacak hedef noktaya dokun'
                    : 'Now tap target spot to stamp'
                  : isTr
                    ? 'Klonlanacak kaynak noktaya dokun'
                    : 'Tap source area to clone from'
                : isTr
                  ? 'Leke üzerine dokunarak temizle'
                  : 'Tap blemish to spot heal'}
          </span>
        )}
      </div>

      {/* Live RGB Histogram + Clipping Toggle */}
      <div className="flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--inset)] p-2">
        <canvas
          ref={histCanvasRef}
          width={220}
          height={44}
          className="h-11 flex-1 rounded-lg border border-[var(--line)]"
        />
        <button
          type="button"
          onClick={() => setShowClipping((v) => !v)}
          className={`min-h-[40px] shrink-0 rounded-lg border px-2.5 text-[10.5px] font-bold transition-colors ${
            showClipping
              ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
              : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
          }`}
        >
          <span className="flex items-center gap-1">
            <Sun className="h-3.5 w-3.5" />
            <span>{isTr ? 'Kırpılma' : 'Clipping'}</span>
          </span>
        </button>
      </div>

      {/* Tools Row: AI-06 Auto Enhance, WB Eyedropper, Spot Healing, Clone Stamp, Undo, Copy/Paste Recipe, Reset */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setRecipe((prev) => ({...prev, autoEnhance: !prev.autoEnhance}))}
          className={`flex min-h-[40px] items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-bold transition-colors ${
            recipe.autoEnhance
              ? 'border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--accent-text)]'
              : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]'
          }`}
        >
          <Wand2 className="h-3.5 w-3.5" />
          <span>{isTr ? 'Oto İyileştir' : 'Auto Enhance'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setCloneSource(null);
            setTool((t) => (t === 'wb' ? 'none' : 'wb'));
          }}
          className={`flex min-h-[40px] items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-bold transition-colors ${
            tool === 'wb'
              ? 'border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--accent-text)]'
              : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]'
          }`}
        >
          <Pipette className="h-3.5 w-3.5" />
          <span>{isTr ? 'Beyaz Dengesi' : 'WB Picker'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setCloneSource(null);
            setTool((t) => (t === 'heal' ? 'none' : 'heal'));
          }}
          className={`flex min-h-[40px] items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-bold transition-colors ${
            tool === 'heal'
              ? 'border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--accent-text)]'
              : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>{isTr ? `Leke Sil (${spots.length})` : `Spot Heal (${spots.length})`}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setCloneSource(null);
            setTool((t) => (t === 'clone' ? 'none' : 'clone'));
          }}
          className={`flex min-h-[40px] items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-bold transition-colors ${
            tool === 'clone'
              ? 'border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--accent-text)]'
              : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]'
          }`}
        >
          <Stamp className="h-3.5 w-3.5" />
          <span>{isTr ? `Klon (${clones.length})` : `Clone (${clones.length})`}</span>
        </button>

        {(spots.length > 0 || clones.length > 0) && (
          <button
            type="button"
            onClick={() => {
              if (tool === 'clone' && clones.length > 0) {
                setClones((prev) => prev.slice(0, -1));
              } else if (spots.length > 0) {
                setSpots((prev) => prev.slice(0, -1));
              } else if (clones.length > 0) {
                setClones((prev) => prev.slice(0, -1));
              }
            }}
            className="flex min-h-[40px] items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-bold text-[var(--muted)] hover:text-[var(--ink)]"
          >
            <Undo2 className="h-3.5 w-3.5" />
            <span>{isTr ? 'Geri' : 'Undo'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleCopyRecipe}
          className="flex min-h-[40px] items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-bold text-[var(--ink)]"
        >
          <Copy className="h-3.5 w-3.5" />
          <span>{isTr ? 'Tarifi Kopyala' : 'Copy Recipe'}</span>
        </button>

        {hasSavedRecipe && (
          <button
            type="button"
            onClick={handlePasteRecipe}
            className="flex min-h-[40px] items-center gap-1 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/12 px-2.5 text-[11px] font-bold text-[var(--accent-text)]"
          >
            <span>{isTr ? 'Yapıştır' : 'Paste'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            setRecipe(DEFAULT_RECIPE);
            setSpots([]);
            setClones([]);
            setCloneSource(null);
            setTool('none');
          }}
          className="ml-auto flex min-h-[40px] items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-bold text-[var(--muted)] hover:text-[var(--ink)]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>{isTr ? 'Sıfırla' : 'Reset'}</span>
        </button>
      </div>

      {(tool === 'heal' || tool === 'clone') && (
        <div className="rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2">
          <div className="flex items-center justify-between text-[11px] font-bold text-[var(--muted)]">
            <span>{isTr ? 'Fırça Boyutu' : 'Brush Size'}</span>
            <span className="font-mono-num text-[var(--accent-text)]">{(healRadiusPct * 100).toFixed(1)}%</span>
          </div>
          <input
            type="range"
            aria-label={isTr ? 'Fırça Boyutu' : 'Brush Size'}
            min={0.015}
            max={0.06}
            step={0.005}
            value={healRadiusPct}
            onChange={(e) => setHealRadiusPct(Number(e.target.value))}
            style={{'--slider-pct': `${Math.max(0, Math.min(100, ((healRadiusPct - 0.015) / (0.06 - 0.015)) * 100))}%`} as React.CSSProperties}
            className="mt-1 w-full accent-[var(--accent)]"
          />
        </div>
      )}

      {/* Sliders: Exposure, Contrast, Horizon Straighten, Natural Vignette */}
      <div className="grid grid-cols-1 gap-2.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3 sm:grid-cols-2">
        {[
          {label: isTr ? 'Pozlama' : 'Exposure', key: 'exposure' as const, min: -50, max: 50, step: 1, unit: ''},
          {label: isTr ? 'Kontrast' : 'Contrast', key: 'contrast' as const, min: -50, max: 50, step: 1, unit: ''},
          {label: isTr ? 'Ufuk Düzeltme' : 'Horizon', key: 'horizonDeg' as const, min: -15, max: 15, step: 0.5, unit: '°'},
          {label: isTr ? 'Doğal Vinyet' : 'Vignette', key: 'vignette' as const, min: 0, max: 100, step: 2, unit: '%'},
        ].map((ctrl) => {
          const pct = Math.max(0, Math.min(100, ((recipe[ctrl.key] - ctrl.min) / (ctrl.max - ctrl.min)) * 100));
          return (
            <div key={ctrl.key}>
              <div className="flex items-center justify-between text-[11px] font-bold text-[var(--muted)]">
                <span>{ctrl.label}</span>
                <span className="font-mono-num text-[var(--accent-text)]">
                  {recipe[ctrl.key]}
                  {ctrl.unit}
                </span>
              </div>
              <input
                type="range"
                aria-label={ctrl.label}
                min={ctrl.min}
                max={ctrl.max}
                step={ctrl.step}
                value={recipe[ctrl.key]}
                onChange={(e) => setRecipe((p) => ({...p, [ctrl.key]: Number(e.target.value)}))}
                style={{'--slider-pct': `${pct}%`} as React.CSSProperties}
                className="mt-1 w-full accent-[var(--accent)]"
              />
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          disabled={!imgEl || Boolean(batchApplying)}
          onClick={handleExportDeveloped}
          className="morph-accent-btn flex min-h-[42px] w-full items-center justify-center gap-2 rounded-2xl text-xs font-extrabold shadow-md disabled:opacity-50"
        >
          <Download className="h-4 w-4" />
          <span>{isTr ? 'Geliştirilmiş Fotoğrafı Kaydet' : 'Save Developed Photo'}</span>
        </button>
        <button
          type="button"
          disabled={upscaling || !imgEl || Boolean(batchApplying)}
          onClick={handleExportUpscaled2x}
          className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-2xl border border-[var(--accent)]/50 bg-[var(--accent)]/12 px-3 text-xs font-extrabold text-[var(--accent-text)] disabled:opacity-50"
        >
          <ZoomIn className="h-4 w-4" />
          <span>
            {upscaling
              ? isTr
                ? '2× Büyütülüyor...'
                : 'Upscaling 2×...'
              : isTr
                ? '2× Büyüt & Keskinleştir (Maks 4096px)'
                : '2× Upscale & Sharpen (Max 4096px)'}
          </span>
        </button>
        {batchFiles && batchFiles.length > 1 && (
          <button
            type="button"
            disabled={upscaling || Boolean(batchApplying)}
            onClick={() => void handleBatchApplyRecipe()}
            className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-2xl border border-[var(--accent)]/50 bg-[var(--surface)] px-3 text-xs font-extrabold text-[var(--ink)] transition-colors hover:border-[var(--accent)] disabled:opacity-50 sm:col-span-2"
          >
            {batchApplying ? (
              <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-text)]" />
            ) : (
              <Layers className="h-4 w-4 text-[var(--accent-text)]" />
            )}
            <span>
              {batchApplying
                ? isTr
                  ? `Tarif uygulanıyor (${batchApplying.current}/${batchApplying.total})...`
                  : `Applying recipe (${batchApplying.current}/${batchApplying.total})...`
                : isTr
                  ? `Tümüne Uygula (${batchFiles.length})`
                  : `Apply Recipe to All (${batchFiles.length})`}
            </span>
          </button>
        )}
      </div>
    </div>
  );
};
