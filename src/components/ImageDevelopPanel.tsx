import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Copy, Download, Pipette, RotateCcw, Sparkles, Sun, Undo2} from 'lucide-react';

export interface ImageDevelopRecipe {
  wbR: number;
  wbG: number;
  wbB: number;
  exposure: number; // -50..50
  contrast: number; // -50..50
  horizonDeg: number; // -15..15
  vignette: number; // 0..100
}

interface SpotHealMark {
  nx: number; // 0..1
  ny: number; // 0..1
  radiusPct: number; // 0.015..0.06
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
};

interface ImageDevelopPanelProps {
  file: File;
  isTr: boolean;
  onExportBlob: (blob: Blob, fileName: string, toolLabel: string) => void;
  onShowToast?: (msg: string) => void;
}

export const ImageDevelopPanel: React.FC<ImageDevelopPanelProps> = ({
  file,
  isTr,
  onExportBlob,
  onShowToast,
}) => {
  const [recipe, setRecipe] = useState<ImageDevelopRecipe>(DEFAULT_RECIPE);
  const [tool, setTool] = useState<'none' | 'wb' | 'heal'>('none');
  const [showClipping, setShowClipping] = useState(false);
  const [healRadiusPct, setHealRadiusPct] = useState(0.03);
  const [spots, setSpots] = useState<SpotHealMark[]>([]);
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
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
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => setImgEl(img);
    img.src = url;
    setSpots([]);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  const renderToCanvas = useCallback(
    (
      canvas: HTMLCanvasElement,
      sourceImg: HTMLImageElement,
      rec: ImageDevelopRecipe,
      healSpots: SpotHealMark[],
      withClippingOverlay: boolean,
      maxDim: number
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
      ctx.clearRect(0, 0, w, h);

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
      const data = imgData.data;

      // Apply Spot Healing marks (surrounding ring average smooth radial blend)
      for (const sp of healSpots) {
        const cx = Math.round(sp.nx * w);
        const cy = Math.round(sp.ny * h);
        const r = Math.max(4, Math.round(sp.radiusPct * Math.min(w, h)));
        const outerR = Math.round(r * 1.65);
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let cnt = 0;
        for (let dy = -outerR; dy <= outerR; dy++) {
          const py = cy + dy;
          if (py < 0 || py >= h) continue;
          for (let dx = -outerR; dx <= outerR; dx++) {
            const px = cx + dx;
            if (px < 0 || px >= w) continue;
            const d = Math.hypot(dx, dy);
            if (d > r && d <= outerR) {
              const idx = (py * w + px) * 4;
              sumR += data[idx];
              sumG += data[idx + 1];
              sumB += data[idx + 2];
              cnt++;
            }
          }
        }
        if (cnt > 0) {
          const avgR = sumR / cnt;
          const avgG = sumG / cnt;
          const avgB = sumB / cnt;
          for (let dy = -r; dy <= r; dy++) {
            const py = cy + dy;
            if (py < 0 || py >= h) continue;
            for (let dx = -r; dx <= r; dx++) {
              const px = cx + dx;
              if (px < 0 || px >= w) continue;
              const d = Math.hypot(dx, dy);
              if (d <= r) {
                const idx = (py * w + px) * 4;
                const blend = Math.pow(1 - d / r, 0.7);
                data[idx] = Math.round(data[idx] * (1 - blend) + avgR * blend);
                data[idx + 1] = Math.round(data[idx + 1] * (1 - blend) + avgG * blend);
                data[idx + 2] = Math.round(data[idx + 2] * (1 - blend) + avgB * blend);
              }
            }
          }
        }
      }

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
    const stats = renderToCanvas(canvas, imgEl, recipe, spots, showClipping, 900);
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
  }, [imgEl, recipe, spots, showClipping, renderToCanvas]);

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
    if (!imgEl) return;
    const outCanvas = document.createElement('canvas');
    renderToCanvas(outCanvas, imgEl, recipe, spots, false, 2400);
    outCanvas.toBlob(
      (blob) => {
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

  return (
    <div className="space-y-3">
      {/* Interactive Canvas Stage */}
      <div className="relative flex items-center justify-center overflow-hidden rounded-2xl border border-[var(--line)] bg-[#09090B] p-2">
        <canvas
          ref={previewCanvasRef}
          onPointerDown={handleCanvasTap}
          className={`max-h-[38vh] w-auto max-w-full rounded-lg ${
            tool !== 'none' ? 'cursor-crosshair touch-none' : ''
          }`}
        />
        {tool !== 'none' && (
          <span className="pointer-events-none absolute left-2.5 top-2.5 rounded-lg bg-black/80 px-2.5 py-1 text-[10.5px] font-bold text-white">
            {tool === 'wb'
              ? isTr
                ? 'Beyaz/gri bir noktaya dokun'
                : 'Tap a neutral white/gray point'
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

      {/* Tools Row: WB Eyedropper, Spot Healing, Undo Spot, Copy/Paste Recipe, Reset */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setTool((t) => (t === 'wb' ? 'none' : 'wb'))}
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
          onClick={() => setTool((t) => (t === 'heal' ? 'none' : 'heal'))}
          className={`flex min-h-[40px] items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-bold transition-colors ${
            tool === 'heal'
              ? 'border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--accent-text)]'
              : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>{isTr ? `Leke Sil (${spots.length})` : `Spot Heal (${spots.length})`}</span>
        </button>

        {spots.length > 0 && (
          <button
            type="button"
            onClick={() => setSpots((prev) => prev.slice(0, -1))}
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
            setTool('none');
          }}
          className="ml-auto flex min-h-[40px] items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-bold text-[var(--muted)] hover:text-[var(--ink)]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>{isTr ? 'Sıfırla' : 'Reset'}</span>
        </button>
      </div>

      {tool === 'heal' && (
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

      <button
        type="button"
        onClick={handleExportDeveloped}
        className="morph-accent-btn flex min-h-[42px] w-full items-center justify-center gap-2 rounded-2xl text-xs font-extrabold shadow-md"
      >
        <Download className="h-4 w-4" />
        <span>{isTr ? 'Geliştirilmiş Fotoğrafı Kaydet' : 'Save Developed Photo'}</span>
      </button>
    </div>
  );
};
