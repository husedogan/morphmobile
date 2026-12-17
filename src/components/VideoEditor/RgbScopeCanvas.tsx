import React, {useEffect, useRef, useState} from 'react';
import {ColorGradingSettings} from '../../engine/videoTimelineEngine';

// [Roadmap Stage 3B] Multi-Mode Video Scopes (RGB Histogram / Luma Waveform / Vectorscope) + Live Audio VU/Peak (dBFS) Meter
export type VideoScopeMode = 'rgb' | 'waveform' | 'vectorscope';

interface RgbScopeCanvasProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  cssFilter: string;
  grading: ColorGradingSettings;
  playhead: number;
  label: string;
  /** Optional live audio level in dBFS (-60..0) for VU/Peak meter */
  audioLevelDb?: {left: number; right: number; peak: number} | null;
  /** Optional audio volume scalar (0..2) for analytic fallback when live WebAudio meter isn't attached */
  audioVolumeScalar?: number;
  isPlaying?: boolean;
  isMuted?: boolean;
}

/**
 * Live RGB Histogram, Luma Waveform, Vectorscope & Audio VU/Peak (dBFS) Scope.
 * Samples a tiny 96×54 offscreen buffer to keep frame rendering instantaneous on Android WebView.
 */
export const RgbScopeCanvas: React.FC<RgbScopeCanvasProps> = ({
  videoRef,
  cssFilter,
  grading,
  playhead,
  label,
  audioLevelDb,
  audioVolumeScalar = 1,
  isPlaying = false,
  isMuted = false,
}) => {
  const [scopeMode, setScopeMode] = useState<VideoScopeMode>('rgb');
  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const peakHoldRef = useRef<{db: number; ts: number}>({db: -60, ts: 0});

  useEffect(() => {
    const scope = scopeCanvasRef.current;
    if (!scope) return;
    const sCtx = scope.getContext('2d');
    if (!sCtx) return;

    const w = scope.width;
    const h = scope.height;
    sCtx.clearRect(0, 0, w, h);
    sCtx.fillStyle = '#0D1320';
    sCtx.fillRect(0, 0, w, h);

    const video = videoRef.current;
    let imgData: Uint8ClampedArray | null = null;
    const sampleW = 96;
    const sampleH = 54;

    if (video && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
      if (!sampleCanvasRef.current) {
        sampleCanvasRef.current = document.createElement('canvas');
        sampleCanvasRef.current.width = sampleW;
        sampleCanvasRef.current.height = sampleH;
      }
      const off = sampleCanvasRef.current;
      const oCtx = off.getContext('2d', {willReadFrequently: true});
      if (oCtx) {
        try {
          oCtx.filter = cssFilter || 'none';
          oCtx.drawImage(video, 0, 0, sampleW, sampleH);
          imgData = oCtx.getImageData(0, 0, sampleW, sampleH).data;
        } catch {
          imgData = null;
        }
      }
    }

    if (scopeMode === 'waveform') {
      // Luma Waveform Monitor (IRE 0..100 vertical across X columns)
      sCtx.strokeStyle = 'rgba(255,255,255,0.08)';
      sCtx.lineWidth = 1;
      for (const frac of [0.1, 0.25, 0.5, 0.75, 0.9]) {
        const y = Math.round(h * frac) + 0.5;
        sCtx.beginPath();
        sCtx.moveTo(0, y);
        sCtx.lineTo(w, y);
        sCtx.stroke();
      }
      if (imgData) {
        sCtx.fillStyle = 'rgba(56, 224, 180, 0.24)';
        for (let sx = 0; sx < sampleW; sx += 1) {
          const dx = Math.floor((sx / sampleW) * w);
          for (let sy = 0; sy < sampleH; sy += 2) {
            const idx = (sy * sampleW + sx) * 4;
            const luma = (0.299 * imgData[idx] + 0.587 * imgData[idx + 1] + 0.114 * imgData[idx + 2]) / 255;
            const dy = Math.max(2, Math.min(h - 2, Math.round((1 - luma) * (h - 4) + 2)));
            sCtx.fillRect(dx, dy, 2, 1.5);
          }
        }
      } else {
        // Analytic luma waveform trace fallback
        const brightShift = (grading.brightness + grading.exposure * 0.5) / 140;
        sCtx.strokeStyle = 'rgba(56, 224, 180, 0.78)';
        sCtx.lineWidth = 1.4;
        sCtx.beginPath();
        for (let x = 0; x < w; x += 2) {
          const norm = 0.5 + brightShift + Math.sin(x * 0.08 + playhead * 3) * 0.16;
          const y = h - Math.max(0.05, Math.min(0.95, norm)) * (h - 6) - 3;
          if (x === 0) sCtx.moveTo(x, y);
          else sCtx.lineTo(x, y);
        }
        sCtx.stroke();
      }
      return;
    }

    if (scopeMode === 'vectorscope') {
      const cx = w / 2;
      const cy = h / 2;
      const radius = Math.min(w, h) * 0.44;

      // Circular vectorscope graticule + skin-tone I-line
      sCtx.strokeStyle = 'rgba(255,255,255,0.12)';
      sCtx.lineWidth = 1;
      sCtx.beginPath();
      sCtx.arc(cx, cy, radius, 0, Math.PI * 2);
      sCtx.stroke();
      sCtx.beginPath();
      sCtx.arc(cx, cy, radius * 0.5, 0, Math.PI * 2);
      sCtx.stroke();
      sCtx.beginPath();
      sCtx.moveTo(cx - radius, cy);
      sCtx.lineTo(cx + radius, cy);
      sCtx.moveTo(cx, cy - radius);
      sCtx.lineTo(cx, cy + radius);
      sCtx.stroke();

      // Skin-tone I-line (~123 deg in Cb/Cr space)
      sCtx.strokeStyle = 'rgba(251, 146, 60, 0.45)';
      sCtx.beginPath();
      sCtx.moveTo(cx, cy);
      sCtx.lineTo(cx - radius * 0.52, cy - radius * 0.85);
      sCtx.stroke();

      // Primary/secondary chroma target dots (R, Mg, B, Cy, G, Yl)
      const targets: Array<{angle: number; color: string}> = [
        {angle: -103, color: '#FF5C6C'},
        {angle: -61, color: '#E879F9'},
        {angle: 13, color: '#60A5FA'},
        {angle: 77, color: '#22D3EE'},
        {angle: 119, color: '#4ADE80'},
        {angle: -167, color: '#FACC15'},
      ];
      for (const t of targets) {
        const rad = (t.angle * Math.PI) / 180;
        const tx = cx + Math.cos(rad) * radius * 0.78;
        const ty = cy + Math.sin(rad) * radius * 0.78;
        sCtx.strokeStyle = t.color;
        sCtx.strokeRect(tx - 2.5, ty - 2.5, 5, 5);
      }

      if (imgData) {
        for (let i = 0; i < imgData.length; i += 12) {
          const r = imgData[i] / 255;
          const g = imgData[i + 1] / 255;
          const b = imgData[i + 2] / 255;
          const cb = -0.168736 * r - 0.331264 * g + 0.5 * b;
          const cr = 0.5 * r - 0.418688 * g - 0.081312 * b;
          const px = cx + cb * radius * 2.1;
          const py = cy - cr * radius * 2.1;
          sCtx.fillStyle = `rgba(${imgData[i]}, ${imgData[i + 1]}, ${imgData[i + 2]}, 0.45)`;
          sCtx.fillRect(px, py, 1.5, 1.5);
        }
      } else {
        // Fallback chroma cluster reflecting saturation/temp/tint
        const satK = Math.max(0.15, 1 + grading.saturation / 100);
        const shiftX = -(grading.temperature / 40) * radius * 0.25;
        const shiftY = -(grading.tint / 40) * radius * 0.25;
        sCtx.fillStyle = 'rgba(56, 189, 248, 0.38)';
        sCtx.beginPath();
        sCtx.arc(cx + shiftX, cy + shiftY, radius * 0.22 * satK, 0, Math.PI * 2);
        sCtx.fill();
      }
      return;
    }

    // Default: RGB Histogram + Luma IRE
    const bins = 48;
    const rHist = new Float32Array(bins);
    const gHist = new Float32Array(bins);
    const bHist = new Float32Array(bins);
    const lHist = new Float32Array(bins);

    if (imgData) {
      for (let i = 0; i < imgData.length; i += 4) {
        const r = imgData[i];
        const g = imgData[i + 1];
        const b = imgData[i + 2];
        const luma = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
        rHist[Math.min(bins - 1, Math.floor((r / 256) * bins))]++;
        gHist[Math.min(bins - 1, Math.floor((g / 256) * bins))]++;
        bHist[Math.min(bins - 1, Math.floor((b / 256) * bins))]++;
        lHist[Math.min(bins - 1, Math.floor((luma / 256) * bins))]++;
      }
    } else {
      const brightShift = (grading.brightness + grading.exposure * 0.5) / 140;
      const tempShift = grading.temperature / 160;
      const contrastSpread = Math.max(0.14, 0.24 - grading.contrast / 400);
      for (let i = 0; i < bins; i++) {
        const x = i / (bins - 1);
        const gauss = (center: number) =>
          Math.exp(-Math.pow((x - center) / contrastSpread, 2));
        rHist[i] = gauss(0.5 + brightShift + tempShift * 0.5);
        gHist[i] = gauss(0.5 + brightShift - (grading.tint / 220) * 0.4);
        bHist[i] = gauss(0.5 + brightShift - tempShift * 0.5);
        lHist[i] = (rHist[i] + gHist[i] + bHist[i]) / 3;
      }
    }

    // Subtle IRE graticule lines (25%, 50%, 75%)
    sCtx.strokeStyle = 'rgba(255,255,255,0.07)';
    sCtx.lineWidth = 1;
    for (const frac of [0.25, 0.5, 0.75]) {
      const y = Math.round(h * frac) + 0.5;
      sCtx.beginPath();
      sCtx.moveTo(0, y);
      sCtx.lineTo(w, y);
      sCtx.stroke();
    }

    let maxVal = 0.001;
    for (let i = 0; i < bins; i++) {
      if (rHist[i] > maxVal) maxVal = rHist[i];
      if (gHist[i] > maxVal) maxVal = gHist[i];
      if (bHist[i] > maxVal) maxVal = bHist[i];
    }

    const drawChannel = (hist: Float32Array, stroke: string, fill: string) => {
      sCtx.beginPath();
      sCtx.moveTo(0, h);
      for (let i = 0; i < bins; i++) {
        const x = (i / (bins - 1)) * w;
        const norm = Math.pow(Math.min(1, hist[i] / maxVal), 0.72);
        const y = h - norm * (h - 6);
        sCtx.lineTo(x, y);
      }
      sCtx.lineTo(w, h);
      sCtx.closePath();
      sCtx.fillStyle = fill;
      sCtx.fill();
      sCtx.strokeStyle = stroke;
      sCtx.lineWidth = 1.25;
      sCtx.stroke();
    };

    sCtx.globalCompositeOperation = 'screen';
    drawChannel(rHist, 'rgba(255, 92, 108, 0.92)', 'rgba(255, 92, 108, 0.28)');
    drawChannel(gHist, 'rgba(97, 201, 149, 0.92)', 'rgba(97, 201, 149, 0.28)');
    drawChannel(bHist, 'rgba(69, 197, 215, 0.92)', 'rgba(69, 197, 215, 0.28)');
    sCtx.globalCompositeOperation = 'source-over';
    drawChannel(lHist, 'rgba(255, 255, 255, 0.5)', 'rgba(255, 255, 255, 0.06)');
  }, [videoRef, cssFilter, grading, playhead, scopeMode]);

  // Compute VU/Peak dBFS readout (-60..0 dBFS)
  const rawDbL = audioLevelDb
    ? audioLevelDb.left
    : isMuted || !isPlaying
      ? -60
      : Math.max(
          -56,
          Math.min(
            -1,
            20 * Math.log10(Math.max(0.002, Math.min(1, audioVolumeScalar * (0.28 + Math.abs(Math.sin(playhead * 11.7)) * 0.42))))
          )
        );
  const rawDbR = audioLevelDb
    ? audioLevelDb.right
    : isMuted || !isPlaying
      ? -60
      : Math.max(
          -56,
          Math.min(
            -1,
            20 * Math.log10(Math.max(0.002, Math.min(1, audioVolumeScalar * (0.26 + Math.abs(Math.cos(playhead * 9.3)) * 0.44))))
          )
        );
  const curPeak = audioLevelDb ? audioLevelDb.peak : Math.max(rawDbL, rawDbR);
  const nowTs = Date.now();
  if (curPeak >= peakHoldRef.current.db || nowTs - peakHoldRef.current.ts > 1600) {
    peakHoldRef.current = {db: curPeak, ts: nowTs};
  }
  const dbToPct = (db: number) => Math.max(0, Math.min(100, ((db + 60) / 60) * 100));
  const peakPct = dbToPct(peakHoldRef.current.db);

  return (
    <div className="overflow-hidden rounded-xl border border-[var(--line)] bg-[#0D1320]">
      <div className="flex items-center justify-between gap-1.5 border-b border-white/10 px-2.5 py-1 text-[10px] font-bold">
        <span className="truncate text-white/80">{label}</span>
        <div className="flex shrink-0 items-center gap-1">
          {(
            [
              {id: 'rgb', label: 'RGB'},
              {id: 'waveform', label: 'LUMA'},
              {id: 'vectorscope', label: 'VEC'},
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setScopeMode(m.id)}
              className={`rounded px-1.5 py-0.5 font-mono-num text-[9px] font-extrabold transition-colors ${
                scopeMode === m.id
                  ? 'bg-[#38BDF8]/25 text-[#38BDF8] ring-1 ring-[#38BDF8]/40'
                  : 'text-white/50 hover:text-white/80'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <canvas ref={scopeCanvasRef} width={288} height={68} className="block h-[60px] w-full" />

      {/* Live Audio VU / Peak (dBFS) Meter */}
      <div className="border-t border-white/10 bg-[#090D16] px-2.5 py-1.5">
        <div className="mb-1 flex items-center justify-between font-mono-num text-[9px] font-bold">
          <span className="text-white/55">VU / PEAK</span>
          <span
            className={
              peakHoldRef.current.db > -3
                ? 'text-rose-400'
                : peakHoldRef.current.db > -12
                  ? 'text-amber-300'
                  : 'text-emerald-400'
            }
          >
            {peakHoldRef.current.db <= -59 ? '-∞ dBFS' : `${peakHoldRef.current.db.toFixed(1)} dBFS`}
          </span>
        </div>
        <div className="space-y-0.5">
          {[
            {ch: 'L', pct: dbToPct(rawDbL)},
            {ch: 'R', pct: dbToPct(rawDbR)},
          ].map((row) => (
            <div key={row.ch} className="flex items-center gap-1.5">
              <span className="w-2.5 font-mono-num text-[8px] font-bold text-white/45">{row.ch}</span>
              <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
                <div
                  style={{width: `${row.pct.toFixed(1)}%`}}
                  className="h-full rounded-full bg-gradient-to-r from-[#22C55E] via-[#FACC15] to-[#EF4444] transition-[width] duration-75"
                />
                {peakPct > 2 && (
                  <span
                    style={{left: `${peakPct.toFixed(1)}%`}}
                    className="absolute inset-y-0 w-[1.5px] bg-white/90"
                  />
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
