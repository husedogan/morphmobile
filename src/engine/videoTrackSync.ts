/**
 * [Roadmap VE-11 & VE-12] Zero-dependency local Multicam Audio Sync & 2D Motion Tracking engine.
 * - VE-11: Energy-envelope Normalized Cross-Correlation (NCC) aligns 2–3 camera audio tracks.
 * - VE-12: Grayscale Zero-Mean Normalized Cross-Correlation (ZNCC) block tracker tracks a
 *   user-selected ROI across video frames and exports keyframes + FFmpeg overlay expressions.
 */

export interface AudioSyncResult {
  offsetSec: number;
  offsetMs: number;
  confidence: number;
  direction: 'target_delayed' | 'target_early' | 'aligned';
  ffmpegOffsetHint: string;
}

export interface MulticamTrackInput {
  id: string;
  label: string;
  pcm: Float32Array;
  sampleRate: number;
}

export interface MulticamSyncItem {
  id: string;
  label: string;
  isReference: boolean;
  offsetSec: number;
  offsetMs: number;
  confidence: number;
  direction: AudioSyncResult['direction'];
  ffmpegOffsetHint: string;
}

export interface NormalizedRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GrayscaleFrame {
  timeSec: number;
  width: number;
  height: number;
  luma: Uint8Array;
}

export interface MotionTrackKeyframe {
  timeSec: number;
  x: number;
  y: number;
  w: number;
  h: number;
  confidence: number;
}

function buildEnergyEnvelope(pcm: Float32Array, sampleRate: number, envelopeHz: number): Float32Array {
  const safeRate = Math.max(800, sampleRate);
  const hop = Math.max(1, Math.round(safeRate / envelopeHz));
  const bins = Math.max(1, Math.floor(pcm.length / hop));
  const env = new Float32Array(bins);
  for (let b = 0; b < bins; b++) {
    const start = b * hop;
    const end = Math.min(pcm.length, start + hop);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      const s = pcm[i];
      sumSq += s * s;
    }
    env[b] = Math.sqrt(sumSq / Math.max(1, end - start));
  }
  return env;
}

/**
 * Computes time offset between a reference audio track and a target camera audio track.
 * Positive `offsetSec` means an acoustic event occurs LATER in `target` than in `ref`
 * (so `target` starts earlier or needs `offsetSec` trimmed from its start to align with `ref`).
 */
export function computeAudioSyncOffset(
  refPcm: Float32Array,
  targetPcm: Float32Array,
  sampleRate: number,
  options?: {maxLagSec?: number; envelopeHz?: number; targetSampleRate?: number}
): AudioSyncResult {
  const envelopeHz = Math.max(20, Math.min(250, options?.envelopeHz ?? 100));
  const maxLagSec = Math.max(0.5, Math.min(30, options?.maxLagSec ?? 10));
  const targetSampleRate = options?.targetSampleRate ?? sampleRate;

  const refEnv = buildEnergyEnvelope(refPcm, sampleRate, envelopeHz);
  const tgtEnv = buildEnergyEnvelope(targetPcm, targetSampleRate, envelopeHz);

  const nRef = refEnv.length;
  const nTgt = tgtEnv.length;
  if (nRef < 4 || nTgt < 4) {
    return {
      offsetSec: 0,
      offsetMs: 0,
      confidence: 0,
      direction: 'aligned',
      ffmpegOffsetHint: '-itsoffset 0.000',
    };
  }

  let refMean = 0;
  for (let i = 0; i < nRef; i++) refMean += refEnv[i];
  refMean /= nRef;
  let tgtMean = 0;
  for (let i = 0; i < nTgt; i++) tgtMean += tgtEnv[i];
  tgtMean /= nTgt;

  const refNorm = new Float32Array(nRef);
  const tgtNorm = new Float32Array(nTgt);
  let totalRefEnergy = 0;
  let totalTgtEnergy = 0;
  for (let i = 0; i < nRef; i++) {
    const v = refEnv[i] - refMean;
    refNorm[i] = v;
    totalRefEnergy += v * v;
  }
  for (let i = 0; i < nTgt; i++) {
    const v = tgtEnv[i] - tgtMean;
    tgtNorm[i] = v;
    totalTgtEnergy += v * v;
  }

  const totalDenom = Math.sqrt(totalRefEnergy * totalTgtEnergy);
  const maxLagBins = Math.min(Math.round(maxLagSec * envelopeHz), Math.max(nRef, nTgt) - 4);

  let bestLag = 0;
  let bestCorr = -Infinity;

  // lag > 0: target[i + lag] aligns with ref[i] => event happens later in target by +lag
  for (let lag = -maxLagBins; lag <= maxLagBins; lag++) {
    const startRef = Math.max(0, -lag);
    const endRef = Math.min(nRef, nTgt - lag);
    const overlap = endRef - startRef;
    if (overlap < Math.max(4, Math.min(nRef, nTgt) * 0.2)) continue;

    let dot = 0;
    for (let i = startRef; i < endRef; i++) {
      dot += refNorm[i] * tgtNorm[i + lag];
    }
    const corr = totalDenom > 1e-9 ? dot / totalDenom : 0;
    if (corr > bestCorr) {
      bestCorr = corr;
      bestLag = lag;
    }
  }

  const offsetSec = Number((bestLag / envelopeHz).toFixed(3));
  const offsetMs = Math.round(offsetSec * 1000);
  const confidence = Number(Math.max(0, Math.min(1, Number.isFinite(bestCorr) ? bestCorr : 0)).toFixed(3));
  const direction: AudioSyncResult['direction'] =
    Math.abs(offsetMs) <= 15 ? 'aligned' : offsetSec > 0 ? 'target_delayed' : 'target_early';

  const ffmpegOffsetHint =
    direction === 'aligned'
      ? '-itsoffset 0.000'
      : offsetSec > 0
        ? `-ss ${offsetSec.toFixed(3)}`
        : `-itsoffset ${Math.abs(offsetSec).toFixed(3)}`;

  return {
    offsetSec,
    offsetMs,
    confidence,
    direction,
    ffmpegOffsetHint,
  };
}

/**
 * Aligns 2–3 multicam clips against track[0] (Camera A reference).
 */
export function syncMulticamTracks(
  tracks: MulticamTrackInput[],
  maxLagSec = 10
): MulticamSyncItem[] {
  if (tracks.length === 0) return [];
  const ref = tracks[0];
  return tracks.map((track, idx) => {
    if (idx === 0) {
      return {
        id: track.id,
        label: track.label,
        isReference: true,
        offsetSec: 0,
        offsetMs: 0,
        confidence: 1,
        direction: 'aligned',
        ffmpegOffsetHint: '-itsoffset 0.000',
      };
    }
    const res = computeAudioSyncOffset(ref.pcm, track.pcm, ref.sampleRate, {
      maxLagSec,
      targetSampleRate: track.sampleRate,
    });
    return {
      id: track.id,
      label: track.label,
      isReference: false,
      ...res,
    };
  });
}

/**
 * Converts RGBA pixel buffer (from Canvas 2D getImageData) into compact 8-bit grayscale luma.
 */
export function rgbaToLuma(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const count = width * height;
  const luma = new Uint8Array(count);
  for (let i = 0, p = 0; i < count; i++, p += 4) {
    luma[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
  }
  return luma;
}

/**
 * Tracks a rectangular template region across a sequence of grayscale frames using
 * Zero-Mean Normalized Cross-Correlation (ZNCC) with bounded local search.
 */
export function trackTemplateInFrames(
  frames: GrayscaleFrame[],
  initialRoi: NormalizedRect,
  options?: {searchRadiusPx?: number; templateUpdateAlpha?: number}
): MotionTrackKeyframe[] {
  if (frames.length === 0) return [];

  const first = frames[0];
  const fw = first.width;
  const fh = first.height;
  const searchRadius = Math.max(4, Math.min(48, Math.round(options?.searchRadiusPx ?? 20)));
  const updateAlpha = Math.max(0, Math.min(0.25, options?.templateUpdateAlpha ?? 0.06));

  const rw = Math.max(4, Math.min(fw - 2, Math.round(initialRoi.w * fw)));
  const rh = Math.max(4, Math.min(fh - 2, Math.round(initialRoi.h * fh)));
  let curX = Math.max(0, Math.min(fw - rw, Math.round(initialRoi.x * fw)));
  let curY = Math.max(0, Math.min(fh - rh, Math.round(initialRoi.y * fh)));

  const patchLen = rw * rh;
  const template = new Float32Array(patchLen);
  for (let py = 0; py < rh; py++) {
    const rowOff = (curY + py) * fw + curX;
    for (let px = 0; px < rw; px++) {
      template[py * rw + px] = first.luma[rowOff + px];
    }
  }

  const keyframes: MotionTrackKeyframe[] = [
    {
      timeSec: Number(first.timeSec.toFixed(3)),
      x: Number((curX / fw).toFixed(4)),
      y: Number((curY / fh).toFixed(4)),
      w: Number((rw / fw).toFixed(4)),
      h: Number((rh / fh).toFixed(4)),
      confidence: 1,
    },
  ];

  for (let fIdx = 1; fIdx < frames.length; fIdx++) {
    const frame = frames[fIdx];
    if (frame.width !== fw || frame.height !== fh) continue;

    let tMean = 0;
    for (let i = 0; i < patchLen; i++) tMean += template[i];
    tMean /= patchLen;
    let tVar = 0;
    for (let i = 0; i < patchLen; i++) {
      const d = template[i] - tMean;
      tVar += d * d;
    }
    const tStd = Math.sqrt(tVar);

    const minX = Math.max(0, curX - searchRadius);
    const maxX = Math.min(fw - rw, curX + searchRadius);
    const minY = Math.max(0, curY - searchRadius);
    const maxY = Math.min(fh - rh, curY + searchRadius);

    let bestX = curX;
    let bestY = curY;
    let bestScore = -Infinity;

    for (let sy = minY; sy <= maxY; sy++) {
      for (let sx = minX; sx <= maxX; sx++) {
        let pMean = 0;
        for (let py = 0; py < rh; py++) {
          const rowOff = (sy + py) * fw + sx;
          for (let px = 0; px < rw; px++) {
            pMean += frame.luma[rowOff + px];
          }
        }
        pMean /= patchLen;

        let dot = 0;
        let pVar = 0;
        let sad = 0;
        for (let py = 0; py < rh; py++) {
          const rowOff = (sy + py) * fw + sx;
          const tOff = py * rw;
          for (let px = 0; px < rw; px++) {
            const pVal = frame.luma[rowOff + px];
            const tVal = template[tOff + px];
            const pd = pVal - pMean;
            const td = tVal - tMean;
            dot += pd * td;
            pVar += pd * pd;
            sad += Math.abs(pVal - tVal);
          }
        }

        let score: number;
        if (tStd > 1e-4 && pVar > 1e-4) {
          score = dot / (tStd * Math.sqrt(pVar));
        } else {
          // Flat patch fallback: normalized inverse SAD
          score = 1 - sad / (patchLen * 255);
        }

        if (score > bestScore) {
          bestScore = score;
          bestX = sx;
          bestY = sy;
        }
      }
    }

    curX = bestX;
    curY = bestY;
    const confidence = Number(Math.max(0, Math.min(1, bestScore)).toFixed(3));

    if (confidence >= 0.72 && updateAlpha > 0) {
      for (let py = 0; py < rh; py++) {
        const rowOff = (curY + py) * fw + curX;
        const tOff = py * rw;
        for (let px = 0; px < rw; px++) {
          template[tOff + px] =
            template[tOff + px] * (1 - updateAlpha) + frame.luma[rowOff + px] * updateAlpha;
        }
      }
    }

    keyframes.push({
      timeSec: Number(frame.timeSec.toFixed(3)),
      x: Number((curX / fw).toFixed(4)),
      y: Number((curY / fh).toFixed(4)),
      w: Number((rw / fw).toFixed(4)),
      h: Number((rh / fh).toFixed(4)),
      confidence,
    });
  }

  return keyframes;
}

/**
 * Generates a piecewise-linear FFmpeg `overlay` filter expression that moves an overlay
 * (sticker, text, blur box) along the tracked keyframes.
 */
export function buildTrackedOverlayFilter(
  keyframes: MotionTrackKeyframe[],
  outputWidth: number,
  outputHeight: number
): string {
  if (keyframes.length === 0) return 'overlay=x=0:y=0';
  const sampled = keyframes.length > 24
    ? keyframes.filter((_, i) => i === 0 || i === keyframes.length - 1 || i % Math.ceil(keyframes.length / 24) === 0)
    : keyframes;

  const buildAxisExpr = (axis: 'x' | 'y', dim: number): string => {
    const last = sampled[sampled.length - 1];
    let expr = String(Math.round((last[axis] + (axis === 'x' ? last.w : last.h) / 2) * dim));
    for (let i = sampled.length - 2; i >= 0; i--) {
      const a = sampled[i];
      const b = sampled[i + 1];
      const p0 = Math.round((a[axis] + (axis === 'x' ? a.w : a.h) / 2) * dim);
      const p1 = Math.round((b[axis] + (axis === 'x' ? b.w : b.h) / 2) * dim);
      const dt = Math.max(0.001, b.timeSec - a.timeSec);
      const seg = `${p0}+(${p1 - p0})*(t-${a.timeSec.toFixed(2)})/${dt.toFixed(2)}`;
      expr = `if(lt(t,${b.timeSec.toFixed(2)}),${seg},${expr})`;
    }
    return expr;
  };

  const xExpr = buildAxisExpr('x', outputWidth);
  const yExpr = buildAxisExpr('y', outputHeight);
  return `overlay=x='${xExpr}-w/2':y='${yExpr}-h/2'`;
}
