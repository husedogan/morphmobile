import React, {useId} from 'react';
import {ExpTimelineWaveformStyle, getTimelineWaveformStyleMeta} from '../../data/models';

interface TimelineWaveformSvgProps {
  bars: number[];
  style: ExpTimelineWaveformStyle;
  color?: string;
  muted?: boolean;
  selected?: boolean;
  widthPx?: number;
  compact?: boolean;
  className?: string;
}

function resamplePeaks(bars: number[], sampleCount: number): number[] {
  const out: number[] = [];
  if (bars.length === 0 || sampleCount <= 0) return out;
  if (sampleCount > bars.length && bars.length > 1) {
    // Smooth linear interpolation when upsampling so peaks stay crisp instead of blocky duplicates
    for (let i = 0; i < sampleCount; i += 1) {
      const pos = (i / Math.max(1, sampleCount - 1)) * (bars.length - 1);
      const lo = Math.floor(pos);
      const hi = Math.min(bars.length - 1, lo + 1);
      const frac = pos - lo;
      const val = bars[lo] * (1 - frac) + bars[hi] * frac;
      out.push(Math.max(0, Math.min(1, val)));
    }
    return out;
  }
  for (let i = 0; i < sampleCount; i += 1) {
    const startIdx = Math.floor((i / sampleCount) * bars.length);
    const endIdx = Math.max(startIdx + 1, Math.floor(((i + 1) / sampleCount) * bars.length));
    let maxAmp = 0;
    for (let j = startIdx; j < Math.min(endIdx, bars.length); j += 1) {
      if (bars[j] > maxAmp) maxAmp = bars[j];
    }
    out.push(Math.max(0, Math.min(1, maxAmp)));
  }
  return out;
}

function buildSmoothPath(points: Array<{x: number; y: number}>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const midX = Number(((points[i].x + points[i + 1].x) / 2).toFixed(2));
    const midY = Number(((points[i].y + points[i + 1].y) / 2).toFixed(2));
    d += ` Q ${points[i].x} ${points[i].y} ${midX} ${midY}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x} ${last.y}`;
  return d;
}

/**
 * High-resolution peak-resampled SVG audio waveform renderer with signature color identities:
 * - bars (Çubuk / Emerald): Precision vertical studio bars
 * - mountain (Tepe / Sky Blue): Bottom-anchored gradient mountain + glowing ridge
 * - mirror (Ayna / Violet): Symmetrical center-axis luminous dual waveform
 * - pulse (Spektrum / Golden Amber): Glowing multi-row dot-matrix frequency spectrum
 * - blocks (Blok / Vibrant Orange): Segmented LED hardware VU-meter blocks
 * - ribbon (Aurora / Crimson-Amber-Orchid): Multi-strand luminous silk sine waves
 */
export const TimelineWaveformSvg: React.FC<TimelineWaveformSvgProps> = ({
  bars,
  style,
  muted = false,
  selected = false,
  widthPx = 220,
  compact = false,
  className = 'h-full w-full',
}) => {
  const uid = useId().replace(/:/g, '');
  const meta = getTimelineWaveformStyleMeta(style);
  const strokeColor = muted ? '#FB7185' : meta.accentHex;
  const glowColor = muted ? '#FDA4AF' : meta.glowHex;
  const lineOpacity = muted ? 0.54 : selected ? 0.98 : 0.86;

  if (bars.length === 0) {
    return (
      <svg viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true" className={className}>
        <line
          x1="0"
          y1={style === 'mirror' || style === 'ribbon' || style === 'bars' ? 12 : 21.5}
          x2="200"
          y2={style === 'mirror' || style === 'ribbon' || style === 'bars' ? 12 : 21.5}
          stroke={strokeColor}
          strokeOpacity="0.28"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    );
  }

  if (style === 'mountain') {
    const sampleCount = Math.min(84, Math.max(22, Math.round(widthPx / 3.4)));
    const rawPeaks = resamplePeaks(bars, sampleCount);
    const smoothed = rawPeaks.map((p, i) => {
      const prev = rawPeaks[Math.max(0, i - 1)];
      const next = rawPeaks[Math.min(rawPeaks.length - 1, i + 1)];
      return prev * 0.2 + p * 0.6 + next * 0.2;
    });
    const stepX = sampleCount > 1 ? 200 / (sampleCount - 1) : 200;
    const pts = smoothed.map((amp, i) => {
      const lifted = amp < 0.03 ? 0 : Math.pow(amp, 0.72);
      const y = Number((21.5 - lifted * 18).toFixed(2));
      const x = Number((i * stepX).toFixed(2));
      return {x, y};
    });
    const linePath = buildSmoothPath(pts);
    const areaPath = `${linePath} L 200 24 L 0 24 Z`;
    const gradId = `mw-mt-${uid}`;
    return (
      <svg viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true" className={className}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={glowColor} stopOpacity={muted ? 0.3 : selected ? 0.62 : 0.48} />
            <stop offset="100%" stopColor={strokeColor} stopOpacity={muted ? 0.08 : selected ? 0.18 : 0.12} />
          </linearGradient>
        </defs>
        <line
          x1="0"
          y1="21.5"
          x2="200"
          y2="21.5"
          stroke={strokeColor}
          strokeOpacity="0.22"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
        <path d={areaPath} fill={`url(#${gradId})`} />
        <path
          d={linePath}
          fill="none"
          stroke={glowColor}
          strokeOpacity={muted ? 0.16 : 0.34}
          strokeWidth="3.2"
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={linePath}
          fill="none"
          stroke={glowColor}
          strokeOpacity={lineOpacity}
          strokeWidth="1.3"
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    );
  }

  if (style === 'mirror') {
    const sampleCount = Math.min(82, Math.max(22, Math.round(widthPx / 3.6)));
    const rawPeaks = resamplePeaks(bars, sampleCount);
    const smoothed = rawPeaks.map((p, i) => {
      const prev = rawPeaks[Math.max(0, i - 1)];
      const next = rawPeaks[Math.min(rawPeaks.length - 1, i + 1)];
      return prev * 0.2 + p * 0.6 + next * 0.2;
    });
    const stepX = sampleCount > 1 ? 200 / (sampleCount - 1) : 200;
    const topPts: Array<{x: number; y: number}> = [];
    const botPts: Array<{x: number; y: number}> = [];
    for (let i = 0; i < smoothed.length; i += 1) {
      const amp = smoothed[i];
      const half = amp < 0.03 ? 0.55 : Math.pow(amp, 0.72) * 9.4;
      const x = Number((i * stepX).toFixed(2));
      topPts.push({x, y: Number((12 - half).toFixed(2))});
      botPts.push({x, y: Number((12 + half).toFixed(2))});
    }
    const topPath = buildSmoothPath(topPts);
    const botReversed = [...botPts].reverse();
    let polyPath = topPath;
    if (botReversed.length > 1) {
      polyPath += ` L ${botReversed[0].x} ${botReversed[0].y}`;
      for (let i = 1; i < botReversed.length - 1; i += 1) {
        const midX = Number(((botReversed[i].x + botReversed[i + 1].x) / 2).toFixed(2));
        const midY = Number(((botReversed[i].y + botReversed[i + 1].y) / 2).toFixed(2));
        polyPath += ` Q ${botReversed[i].x} ${botReversed[i].y} ${midX} ${midY}`;
      }
      const lastBot = botReversed[botReversed.length - 1];
      polyPath += ` L ${lastBot.x} ${lastBot.y} Z`;
    }
    const gradId = `mw-mr-${uid}`;
    return (
      <svg viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true" className={className}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={glowColor} stopOpacity={muted ? 0.3 : selected ? 0.68 : 0.54} />
            <stop offset="50%" stopColor={strokeColor} stopOpacity={muted ? 0.2 : selected ? 0.44 : 0.34} />
            <stop offset="100%" stopColor={glowColor} stopOpacity={muted ? 0.3 : selected ? 0.68 : 0.54} />
          </linearGradient>
        </defs>
        <line
          x1="0"
          y1="12"
          x2="200"
          y2="12"
          stroke={glowColor}
          strokeOpacity="0.22"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={polyPath}
          fill={`url(#${gradId})`}
          stroke={glowColor}
          strokeOpacity={lineOpacity}
          strokeWidth="1.05"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    );
  }

  if (style === 'pulse') {
    // Spektrum / Spectrum: Dense luminous golden-amber circular dot-matrix frequency spectrum
    // Uses vectorEffect="non-scaling-stroke" + round caps on zero-length subpaths so every dot
    // stays a crisp, mathematically perfect circle regardless of timeline zoom or card aspect ratio.
    const colCount = compact
      ? 22
      : Math.min(88, Math.max(30, Math.round(widthPx / 3.9)));
    const peaks = resamplePeaks(bars, colCount);
    const padX = compact ? 5 : 4;
    const usableW = 200 - padX * 2;
    const stepX = colCount > 1 ? usableW / (colCount - 1) : 0;
    const rows = compact ? 5 : 8;
    const baseY = compact ? 21.0 : 21.8;
    const topY = compact ? 3.0 : 2.2;
    const rowStep = rows > 1 ? (baseY - topY) / (rows - 1) : 0;
    const dotSize = compact ? 1.45 : 1.75;

    const auraPts: Array<{x: number; y: number}> = [];
    const baseDots: string[] = [];
    const midDots: string[] = [];
    const crestDots: string[] = [];
    const glowDots: string[] = [];

    for (let ci = 0; ci < colCount; ci += 1) {
      const amp = peaks[ci] ?? 0;
      const lifted = amp < 0.03 ? 0 : Math.pow(amp, 0.78);
      const litRows = lifted === 0 ? 1 : Math.max(1, Math.min(rows, Math.round(1 + lifted * (rows - 1))));
      const cx = Number((padX + ci * stepX).toFixed(2));
      const peakTopY = Number((baseY - (litRows - 1) * rowStep).toFixed(2));
      auraPts.push({x: cx, y: Math.max(1, peakTopY - 1.5)});

      for (let ri = 0; ri < litRows; ri += 1) {
        const cy = Number((baseY - ri * rowStep).toFixed(2));
        const seg = `M ${cx} ${cy} l 0.001 0`;
        const ratio = rows > 1 ? ri / (rows - 1) : 1;
        const isCrest = litRows >= 3 && ri >= litRows - 1;
        const isHotCore = litRows >= 5 && ri >= litRows - 2;

        if (isCrest || isHotCore) {
          crestDots.push(seg);
        } else if (ratio >= 0.35 || ri === 0) {
          midDots.push(seg);
        } else {
          baseDots.push(seg);
        }

        if (ri >= Math.max(1, litRows - 3) || (ri === 0 && ci % 2 === 0)) {
          glowDots.push(seg);
        }
      }
    }

    const auraLine = buildSmoothPath(auraPts);
    const auraArea = auraLine ? `${auraLine} L ${200 - padX} 24 L ${padX} 24 Z` : '';
    const auraGradId = `mw-sp-${uid}`;
    const deepAmber = muted ? '#E11D48' : '#F59E0B';
    const richGold = muted ? '#FB7185' : '#FBBF24';
    const hotGold = muted ? '#FDA4AF' : '#FEF08A';

    return (
      <svg viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true" className={className}>
        <defs>
          <linearGradient id={auraGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={richGold} stopOpacity={muted ? 0.14 : selected ? 0.28 : 0.2} />
            <stop offset="55%" stopColor={deepAmber} stopOpacity={muted ? 0.1 : selected ? 0.18 : 0.13} />
            <stop offset="100%" stopColor={deepAmber} stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Warm ambient luminescence hugging the spectrum mountain */}
        {auraArea && <path d={auraArea} fill={`url(#${auraGradId})`} />}

        {/* Soft outer golden bloom behind active matrix dots */}
        {!muted && glowDots.length > 0 && (
          <path
            d={glowDots.join(' ')}
            fill="none"
            stroke={deepAmber}
            strokeOpacity={selected ? 0.26 : 0.19}
            strokeWidth={dotSize * 2.6}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        )}

        {/* Inner halo around peak crests */}
        {!muted && crestDots.length > 0 && (
          <path
            d={crestDots.join(' ')}
            fill="none"
            stroke={richGold}
            strokeOpacity={selected ? 0.42 : 0.3}
            strokeWidth={dotSize * 1.9}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        )}

        {/* Warm amber lower/outer dots */}
        {baseDots.length > 0 && (
          <path
            d={baseDots.join(' ')}
            fill="none"
            stroke={deepAmber}
            strokeOpacity={muted ? 0.42 : selected ? 0.88 : 0.76}
            strokeWidth={dotSize}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        )}

        {/* Vibrant golden body & baseline dots */}
        {midDots.length > 0 && (
          <path
            d={midDots.join(' ')}
            fill="none"
            stroke={richGold}
            strokeOpacity={muted ? 0.55 : selected ? 0.96 : 0.86}
            strokeWidth={dotSize}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        )}

        {/* Luminous champagne-gold peak crest dots */}
        {crestDots.length > 0 && (
          <path
            d={crestDots.join(' ')}
            fill="none"
            stroke={hotGold}
            strokeOpacity={muted ? 0.68 : selected ? 1 : 0.92}
            strokeWidth={dotSize * 1.04}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
    );
  }

  if (style === 'blocks') {
    // Blok / Blocks: Vibrant orange segmented LED equalizer VU-meter with subtle unlit matrix slots
    const colCount = Math.min(40, Math.max(12, Math.round(widthPx / 6.8)));
    const peaks = resamplePeaks(bars, colCount);
    const colSlot = 200 / colCount;
    const blockW = Math.max(2, colSlot * 0.68);
    const rows = 5;
    const rowH = 2.75;
    const rowGap = 1.45;
    return (
      <svg viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true" className={className}>
        {peaks.map((amp, ci) => {
          const lifted = amp < 0.03 ? 0 : Math.pow(amp, 0.72);
          const litRows = lifted === 0 ? 1 : Math.max(1, Math.min(rows, Math.ceil(lifted * rows)));
          const x = Number((ci * colSlot + (colSlot - blockW) / 2).toFixed(2));
          const w = Number(blockW.toFixed(2));
          return Array.from({length: rows}, (_, ri) => {
            const y = Number((22.2 - (ri + 1) * rowH - ri * rowGap).toFixed(2));
            const isLit = ri < litRows;
            const isBaseQuiet = lifted === 0 && ri === 0;
            const isTopLit = isLit && !isBaseQuiet && ri === litRows - 1;
            return (
              <rect
                key={`${ci}-${ri}`}
                x={x}
                y={y}
                width={w}
                height={rowH}
                rx="0.85"
                fill={isTopLit ? glowColor : strokeColor}
                fillOpacity={
                  !isLit
                    ? 0.1
                    : isBaseQuiet
                      ? 0.28
                      : muted
                        ? 0.48
                        : selected
                          ? 0.68 + ri * 0.08
                          : 0.56 + ri * 0.09
                }
              />
            );
          });
        })}
      </svg>
    );
  }

  if (style === 'ribbon') {
    // Multi-strand luminous silk Aurora sine wave:
    // 3 intertwined phase-shifted harmonic waves that flow, breathe, and cross continuously
    // via native SVG <animate attributeName="d"> (zero JS rAF overhead, seamless 2π phase loop).
    const sampleCount = compact
      ? 26
      : Math.min(54, Math.max(28, Math.round(widthPx / 4.2)));
    const rawPeaks = resamplePeaks(bars, sampleCount);
    const smoothOnce = rawPeaks.map((p, i) => {
      const prev = rawPeaks[Math.max(0, i - 1)];
      const next = rawPeaks[Math.min(rawPeaks.length - 1, i + 1)];
      return prev * 0.25 + p * 0.5 + next * 0.25;
    });
    const smoothed = smoothOnce.map((p, i) => {
      const prev = smoothOnce[Math.max(0, i - 1)];
      const next = smoothOnce[Math.min(smoothOnce.length - 1, i + 1)];
      return prev * 0.22 + p * 0.56 + next * 0.22;
    });

    const stepX = sampleCount > 1 ? 200 / (sampleCount - 1) : 200;
    const baseCycles = compact ? 2.2 : Math.max(2.2, Math.min(7.2, widthPx / 44));
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const shouldAnimate = !muted && !prefersReducedMotion;

    const buildStrandAtPhase = (
      cycles: number,
      phaseRad: number,
      ampScale: number,
      breathGain: number
    ): string => {
      const pts: Array<{x: number; y: number}> = [];
      for (let i = 0; i < smoothed.length; i += 1) {
        const t = sampleCount > 1 ? i / (sampleCount - 1) : 0;
        const x = Number((i * stepX).toFixed(2));
        // Smooth edge feathering so waves gracefully converge to horizon at both ends
        const edgeTaper = Math.sin(Math.min(1, t * 4.8, (1 - t) * 4.8) * (Math.PI / 2));
        const amp = smoothed[i];
        const lifted = amp < 0.03 ? 0 : Math.pow(amp, 0.65);
        const env = (lifted === 0 ? 0.5 : 2.1 + lifted * 7.6) * edgeTaper * breathGain;
        const y = 12 + Math.sin(t * Math.PI * 2 * cycles + phaseRad) * (env * ampScale);
        pts.push({x, y: Number(y.toFixed(2))});
      }
      return buildSmoothPath(pts);
    };

    const PHASE_STEPS = 8;
    const buildPhaseLoop = (
      cycles: number,
      basePhase: number,
      direction: 1 | -1,
      ampScale: number,
      breathPhaseOffset: number
    ): {initial: string; values: string} => {
      const frames: string[] = [];
      const count = shouldAnimate ? PHASE_STEPS : 1;
      for (let k = 0; k < count; k += 1) {
        const frac = k / PHASE_STEPS;
        const phi = frac * Math.PI * 2;
        const breath = shouldAnimate ? 0.85 + 0.15 * Math.sin(phi + breathPhaseOffset) : 1;
        frames.push(buildStrandAtPhase(cycles, basePhase + direction * phi, ampScale, breath));
      }
      if (shouldAnimate) {
        // Close loop identically to frame 0 for zero-seam indefinite repeat
        frames.push(frames[0]);
      }
      return {initial: frames[0], values: frames.join(';')};
    };

    const primaryLoop = buildPhaseLoop(baseCycles, 0, -1, 1.0, 0);
    const warmLoop = buildPhaseLoop(baseCycles * 1.28, 1.55, -1, 0.72, 1.8);
    const auraLoop = buildPhaseLoop(baseCycles * 0.78, 3.05, 1, 0.58, 3.4);

    const primaryColor = muted ? '#FB7185' : '#FF2E63';
    const warmColor = muted ? '#FDA4AF' : '#FB923C';
    const auraColor = muted ? '#F472B6' : '#C084FC';
    const horizonColor = muted ? '#FB7185' : strokeColor;

    const gradPrimaryId = `mw-rp-${uid}`;
    const gradWarmId = `mw-rw-${uid}`;
    const gradAuraId = `mw-ra-${uid}`;
    const gradHorizonId = `mw-rh-${uid}`;

    return (
      <svg viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true" className={className}>
        <defs>
          <linearGradient id={gradPrimaryId} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="200" y2="0">
            <stop offset="0%" stopColor={primaryColor} stopOpacity="0" />
            <stop offset="10%" stopColor={primaryColor} stopOpacity="1" />
            <stop offset="50%" stopColor={muted ? primaryColor : '#FB7185'} stopOpacity="1" />
            <stop offset="90%" stopColor={primaryColor} stopOpacity="1" />
            <stop offset="100%" stopColor={primaryColor} stopOpacity="0" />
          </linearGradient>
          <linearGradient id={gradWarmId} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="200" y2="0">
            <stop offset="0%" stopColor={warmColor} stopOpacity="0" />
            <stop offset="12%" stopColor={warmColor} stopOpacity="0.95" />
            <stop offset="52%" stopColor={muted ? warmColor : '#FBBF24'} stopOpacity="0.98" />
            <stop offset="88%" stopColor={warmColor} stopOpacity="0.95" />
            <stop offset="100%" stopColor={warmColor} stopOpacity="0" />
          </linearGradient>
          <linearGradient id={gradAuraId} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="200" y2="0">
            <stop offset="0%" stopColor={auraColor} stopOpacity="0" />
            <stop offset="14%" stopColor={auraColor} stopOpacity="0.9" />
            <stop offset="50%" stopColor={muted ? auraColor : '#E879F9'} stopOpacity="0.95" />
            <stop offset="86%" stopColor={auraColor} stopOpacity="0.9" />
            <stop offset="100%" stopColor={auraColor} stopOpacity="0" />
          </linearGradient>
          <linearGradient id={gradHorizonId} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="200" y2="0">
            <stop offset="0%" stopColor={horizonColor} stopOpacity="0" />
            <stop offset="18%" stopColor={auraColor} stopOpacity="0.45" />
            <stop offset="50%" stopColor={primaryColor} stopOpacity="0.62" />
            <stop offset="82%" stopColor={warmColor} stopOpacity="0.45" />
            <stop offset="100%" stopColor={horizonColor} stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Soft central luminous horizon mist */}
        <line
          x1="0"
          y1="12"
          x2="200"
          y2="12"
          stroke={`url(#${gradHorizonId})`}
          strokeOpacity={muted ? 0.25 : selected ? 0.58 : 0.42}
          strokeWidth="3.4"
          vectorEffect="non-scaling-stroke"
        />

        {/* Strand 3: Diffused violet/magenta counter-flowing aura ribbon */}
        <path
          d={auraLoop.initial}
          fill="none"
          stroke={`url(#${gradAuraId})`}
          strokeOpacity={muted ? 0.14 : selected ? 0.32 : 0.22}
          strokeWidth="4.6"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        >
          {shouldAnimate && (
            <animate attributeName="d" values={auraLoop.values} dur="3.9s" repeatCount="indefinite" />
          )}
        </path>
        <path
          d={auraLoop.initial}
          fill="none"
          stroke={`url(#${gradAuraId})`}
          strokeOpacity={muted ? 0.32 : selected ? 0.72 : 0.56}
          strokeWidth="1.05"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        >
          {shouldAnimate && (
            <animate attributeName="d" values={auraLoop.values} dur="3.9s" repeatCount="indefinite" />
          )}
        </path>

        {/* Strand 2: Warm amber/gold crossing harmonic */}
        <path
          d={warmLoop.initial}
          fill="none"
          stroke={`url(#${gradWarmId})`}
          strokeOpacity={muted ? 0.14 : selected ? 0.3 : 0.22}
          strokeWidth="3.8"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        >
          {shouldAnimate && (
            <animate attributeName="d" values={warmLoop.values} dur="3.0s" repeatCount="indefinite" />
          )}
        </path>
        <path
          d={warmLoop.initial}
          fill="none"
          stroke={`url(#${gradWarmId})`}
          strokeOpacity={muted ? 0.42 : selected ? 0.92 : 0.78}
          strokeWidth="1.2"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        >
          {shouldAnimate && (
            <animate attributeName="d" values={warmLoop.values} dur="3.0s" repeatCount="indefinite" />
          )}
        </path>

        {/* Strand 1: Hero neon crimson/rose silk wave with dual bloom */}
        <path
          d={primaryLoop.initial}
          fill="none"
          stroke={`url(#${gradPrimaryId})`}
          strokeOpacity={muted ? 0.16 : selected ? 0.3 : 0.22}
          strokeWidth="5.4"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        >
          {shouldAnimate && (
            <animate attributeName="d" values={primaryLoop.values} dur="2.2s" repeatCount="indefinite" />
          )}
        </path>
        <path
          d={primaryLoop.initial}
          fill="none"
          stroke={`url(#${gradPrimaryId})`}
          strokeOpacity={muted ? 0.28 : selected ? 0.52 : 0.4}
          strokeWidth="2.5"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        >
          {shouldAnimate && (
            <animate attributeName="d" values={primaryLoop.values} dur="2.2s" repeatCount="indefinite" />
          )}
        </path>
        <path
          d={primaryLoop.initial}
          fill="none"
          stroke={`url(#${gradPrimaryId})`}
          strokeOpacity={muted ? 0.62 : selected ? 1 : 0.92}
          strokeWidth="1.3"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        >
          {shouldAnimate && (
            <animate attributeName="d" values={primaryLoop.values} dur="2.2s" repeatCount="indefinite" />
          )}
        </path>
      </svg>
    );
  }

  // Default: 'bars' (Çubuk — precision resampled vertical emerald studio bars)
  const barCount = Math.min(76, Math.max(18, Math.round(widthPx / 4)));
  const peaks = resamplePeaks(bars, barCount);
  const slot = 200 / barCount;
  const barW = Math.max(1.1, Math.min(2.1, slot * 0.56));
  return (
    <svg viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true" className={className}>
      {peaks.map((amp, i) => {
        const lifted = amp < 0.03 ? 0 : Math.pow(amp, 0.74);
        const h = lifted === 0 ? 1.8 : Math.max(3, lifted * 18.8);
        const y = 12 - h / 2;
        const x = i * slot + (slot - barW) / 2;
        return (
          <rect
            key={i}
            x={Number(x.toFixed(2))}
            y={Number(y.toFixed(2))}
            width={Number(barW.toFixed(2))}
            height={Number(h.toFixed(2))}
            rx={Number((barW / 2).toFixed(2))}
            fill={lifted > 0.72 && !muted ? glowColor : strokeColor}
            fillOpacity={lifted === 0 ? 0.26 : muted ? 0.48 : selected ? 0.94 : 0.78}
          />
        );
      })}
    </svg>
  );
};

const PREVIEW_WAVE_SAMPLES = [
  0.04, 0.14, 0.28, 0.48, 0.72, 0.94, 0.78, 0.52, 0.34, 0.22,
  0.18, 0.32, 0.56, 0.84, 0.98, 0.74, 0.54, 0.42, 0.26, 0.16,
  0.24, 0.44, 0.76, 0.88, 0.62, 0.36, 0.22, 0.34, 0.64, 0.78,
  0.52, 0.32, 0.18, 0.14, 0.3, 0.48, 0.34, 0.18, 0.08, 0.04,
];

export const TimelineWaveformPreviewIcon: React.FC<{
  style: ExpTimelineWaveformStyle;
  color?: string;
  compact?: boolean;
  className?: string;
}> = ({style, color, compact = false, className = 'h-4.5 w-11'}) => (
  <TimelineWaveformSvg
    bars={PREVIEW_WAVE_SAMPLES}
    style={style}
    color={color}
    selected={true}
    compact={compact}
    widthPx={compact ? 84 : 156}
    className={className}
  />
);
