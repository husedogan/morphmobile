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
 * High-resolution peak-resampled SVG audio waveform renderer with 9 signature styles:
 * - bars (Çubuk / Emerald): Precision vertical studio bars
 * - mountain (Tepe / Sky Blue): Bottom-anchored gradient mountain + glowing ridge
 * - mirror (Ayna / Violet): Symmetrical center-axis luminous dual waveform
 * - pulse (Nabız / Peach-Coral): Oscillating synth pulse trace with soft ghost echo
 * - blocks (Kristal / Lavender-Ice-Rose): Frosted liquid-glass undulating ribbon + white specular ridge
 * - silk (İpek / Mint-Aqua & Periwinkle): Twin intertwined animated pastel-neon silk ribbons
 * - mist (Sis / Pastel Rose & Lilac): Depth-layered atmospheric cloud hills with base fade
 * - halo (Hale / Ice-Sky-Aqua): Symmetrical airy aura radiating around an incandescent horizon beam
 * - ribbon (Aurora / Crimson-Amber-Orchid): Multi-strand luminous silk sine waves (LAST)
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
    const emptyY = style === 'mountain' || style === 'mist' ? 21.5 : 12;
    return (
      <svg viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true" className={className}>
        <line
          x1="0"
          y1={emptyY}
          x2="200"
          y2={emptyY}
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
    // Nabız / Pulse: Crisp oscillating pastel peach → coral-rose synth pulse trace with soft ghost echo
    const sampleCount = compact
      ? 34
      : Math.min(104, Math.max(38, Math.round(widthPx / 3.0)));
    const peaks = resamplePeaks(bars, sampleCount);
    const stepX = sampleCount > 1 ? 200 / (sampleCount - 1) : 200;

    const mainSegs: string[] = [];
    const echoSegs: string[] = [];
    const echoShiftX = compact ? 3.2 : 2.3;

    for (let i = 0; i < sampleCount; i += 1) {
      const t = sampleCount > 1 ? i / (sampleCount - 1) : 0;
      const x = i * stepX;
      const edgeTaper = Math.sin(Math.min(1, t * 7.5, (1 - t) * 7.5) * (Math.PI / 2));
      const amp = peaks[i] ?? 0;
      const lifted = amp < 0.03 ? 0 : Math.pow(amp, 0.72);
      const polarity = i % 2 === 0 ? -1 : 1;
      const harmonic = 0.78 + 0.22 * Math.abs(Math.cos(i * 0.72));
      const swing = (lifted === 0 ? 0.25 : 1.0 + lifted * 8.9 * harmonic) * edgeTaper;
      const y = Number((12 + polarity * swing).toFixed(2));
      const cmd = i === 0 ? 'M' : 'L';
      mainSegs.push(`${cmd} ${Number(x.toFixed(2))} ${y}`);

      const echoX = Math.min(200, x + echoShiftX);
      const echoY = Number((12 + polarity * swing * 0.72).toFixed(2));
      echoSegs.push(`${cmd} ${Number(echoX.toFixed(2))} ${echoY}`);
    }

    const mainPath = mainSegs.join(' ');
    const echoPath = echoSegs.join(' ');
    const gradMainId = `mw-nb-${uid}`;
    const gradEchoId = `mw-nbe-${uid}`;
    const peach = muted ? '#FDA4AF' : '#FDBA74';
    const coral = muted ? '#FB7185' : '#FB923C';
    const rose = muted ? '#F43F5E' : '#FB7185';
    const cream = muted ? '#FFE4E6' : '#FFEDD5';

    return (
      <svg viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true" className={className}>
        <defs>
          <linearGradient id={gradMainId} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="200" y2="0">
            <stop offset="0%" stopColor={peach} stopOpacity="0.15" />
            <stop offset="10%" stopColor={peach} stopOpacity="1" />
            <stop offset="52%" stopColor={coral} stopOpacity="1" />
            <stop offset="90%" stopColor={rose} stopOpacity="1" />
            <stop offset="100%" stopColor={rose} stopOpacity="0.15" />
          </linearGradient>
          <linearGradient id={gradEchoId} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="200" y2="0">
            <stop offset="0%" stopColor={rose} stopOpacity="0.08" />
            <stop offset="15%" stopColor={rose} stopOpacity="0.95" />
            <stop offset="85%" stopColor={peach} stopOpacity="0.95" />
            <stop offset="100%" stopColor={peach} stopOpacity="0.08" />
          </linearGradient>
        </defs>

        {/* Faint horizontal synth baseline */}
        <line
          x1="0"
          y1="12"
          x2="200"
          y2="12"
          stroke={`url(#${gradMainId})`}
          strokeOpacity="0.22"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />

        {/* Soft translucent ghost echo trace shifted slightly ahead */}
        <path
          d={echoPath}
          fill="none"
          stroke={`url(#${gradEchoId})`}
          strokeOpacity={muted ? 0.16 : selected ? 0.36 : 0.26}
          strokeWidth="1.2"
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />

        {/* Wide warm neon bloom */}
        {!muted && (
          <path
            d={mainPath}
            fill="none"
            stroke={`url(#${gradMainId})`}
            strokeOpacity={selected ? 0.24 : 0.17}
            strokeWidth="4.6"
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        )}

        {/* Inner coral halo */}
        <path
          d={mainPath}
          fill="none"
          stroke={`url(#${gradMainId})`}
          strokeOpacity={muted ? 0.22 : selected ? 0.44 : 0.32}
          strokeWidth="2.2"
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />

        {/* Crisp incandescent synth pulse core */}
        <path
          d={mainPath}
          fill="none"
          stroke={`url(#${gradMainId})`}
          strokeOpacity={lineOpacity}
          strokeWidth="1.3"
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
        {!muted && (
          <path
            d={mainPath}
            fill="none"
            stroke={cream}
            strokeOpacity={selected ? 0.46 : 0.3}
            strokeWidth="0.65"
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
    );
  }

  if (style === 'blocks') {
    // Kristal / Crystal: Frosted liquid-glass undulating ribbon in lavender → ice-blue → soft-rose
    // with luminous inset white specular highlight ridge
    const sampleCount = compact
      ? 24
      : Math.min(72, Math.max(24, Math.round(widthPx / 3.9)));
    const rawPeaks = resamplePeaks(bars, sampleCount);
    const pass1 = rawPeaks.map((p, i) => {
      const prev = rawPeaks[Math.max(0, i - 1)];
      const next = rawPeaks[Math.min(rawPeaks.length - 1, i + 1)];
      return prev * 0.24 + p * 0.52 + next * 0.24;
    });
    const smoothed = pass1.map((p, i) => {
      const prev = pass1[Math.max(0, i - 1)];
      const next = pass1[Math.min(pass1.length - 1, i + 1)];
      return prev * 0.2 + p * 0.6 + next * 0.2;
    });

    const stepX = sampleCount > 1 ? 200 / (sampleCount - 1) : 200;
    const topPts: Array<{x: number; y: number}> = [];
    const botPts: Array<{x: number; y: number}> = [];
    const innerTopPts: Array<{x: number; y: number}> = [];
    const innerBotPts: Array<{x: number; y: number}> = [];
    const specPts: Array<{x: number; y: number}> = [];

    for (let i = 0; i < smoothed.length; i += 1) {
      const t = sampleCount > 1 ? i / (sampleCount - 1) : 0;
      const edgeTaper = Math.sin(Math.min(1, t * 6, (1 - t) * 6) * (Math.PI / 2));
      const amp = smoothed[i];
      const lifted = amp < 0.03 ? 0 : Math.pow(amp, 0.7);
      const half = (lifted === 0 ? 0.9 : 1.7 + lifted * 7.8) * (0.35 + 0.65 * edgeTaper);
      const x = Number((i * stepX).toFixed(2));
      topPts.push({x, y: Number((12 - half).toFixed(2))});
      botPts.push({x, y: Number((12 + half).toFixed(2))});
      innerTopPts.push({x, y: Number((12 - half * 0.56).toFixed(2))});
      innerBotPts.push({x, y: Number((12 + half * 0.56).toFixed(2))});
      specPts.push({x, y: Number((12 - Math.max(0.4, half * 0.72)).toFixed(2))});
    }

    const closeSymmetric = (
      upper: Array<{x: number; y: number}>,
      lower: Array<{x: number; y: number}>
    ): string => {
      const upperPath = buildSmoothPath(upper);
      const rev = [...lower].reverse();
      if (rev.length <= 1) return `${upperPath} Z`;
      let d = `${upperPath} L ${rev[0].x} ${rev[0].y}`;
      for (let i = 1; i < rev.length - 1; i += 1) {
        const midX = Number(((rev[i].x + rev[i + 1].x) / 2).toFixed(2));
        const midY = Number(((rev[i].y + rev[i + 1].y) / 2).toFixed(2));
        d += ` Q ${rev[i].x} ${rev[i].y} ${midX} ${midY}`;
      }
      const last = rev[rev.length - 1];
      return `${d} L ${last.x} ${last.y} Z`;
    };

    const outerGlassPath = closeSymmetric(topPts, botPts);
    const innerCorePath = closeSymmetric(innerTopPts, innerBotPts);
    const specularPath = buildSmoothPath(specPts);

    const fillGradId = `mw-krf-${uid}`;
    const strokeGradId = `mw-krs-${uid}`;
    const specGradId = `mw-krw-${uid}`;
    const lav = muted ? '#FDA4AF' : '#C4B5FD';
    const ice = muted ? '#FB7185' : '#93C5FD';
    const rose = muted ? '#F43F5E' : '#F9A8D4';

    return (
      <svg viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true" className={className}>
        <defs>
          <linearGradient id={fillGradId} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="200" y2="0">
            <stop offset="0%" stopColor={lav} stopOpacity={muted ? 0.14 : selected ? 0.34 : 0.26} />
            <stop offset="28%" stopColor={lav} stopOpacity={muted ? 0.24 : selected ? 0.56 : 0.44} />
            <stop offset="56%" stopColor={ice} stopOpacity={muted ? 0.24 : selected ? 0.58 : 0.46} />
            <stop offset="86%" stopColor={rose} stopOpacity={muted ? 0.22 : selected ? 0.52 : 0.42} />
            <stop offset="100%" stopColor={rose} stopOpacity={muted ? 0.12 : selected ? 0.28 : 0.2} />
          </linearGradient>
          <linearGradient id={strokeGradId} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="200" y2="0">
            <stop offset="0%" stopColor={lav} stopOpacity="0.2" />
            <stop offset="14%" stopColor={lav} stopOpacity="1" />
            <stop offset="52%" stopColor={ice} stopOpacity="1" />
            <stop offset="88%" stopColor={rose} stopOpacity="1" />
            <stop offset="100%" stopColor={rose} stopOpacity="0.2" />
          </linearGradient>
          <linearGradient id={specGradId} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="200" y2="0">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
            <stop offset="16%" stopColor="#FFFFFF" stopOpacity="0.92" />
            <stop offset="52%" stopColor="#E0F2FE" stopOpacity="1" />
            <stop offset="84%" stopColor="#FCE7F3" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Soft iridescent outer aura behind frosted glass */}
        {!muted && (
          <path
            d={outerGlassPath}
            fill="none"
            stroke={`url(#${strokeGradId})`}
            strokeOpacity={selected ? 0.26 : 0.18}
            strokeWidth="4.2"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        )}

        {/* Frosted translucent liquid-glass body */}
        <path d={outerGlassPath} fill={`url(#${fillGradId})`} />

        {/* Inner refracted core sheen */}
        <path
          d={innerCorePath}
          fill="#FFFFFF"
          fillOpacity={muted ? 0.08 : selected ? 0.2 : 0.14}
        />

        {/* Crisp glass perimeter outline */}
        <path
          d={outerGlassPath}
          fill="none"
          stroke={`url(#${strokeGradId})`}
          strokeOpacity={lineOpacity}
          strokeWidth="1.2"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />

        {/* Luminous inset white specular glass highlight */}
        <path
          d={specularPath}
          fill="none"
          stroke={`url(#${specGradId})`}
          strokeOpacity={muted ? 0.28 : selected ? 0.72 : 0.56}
          strokeWidth="0.95"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    );
  }

  if (style === 'silk') {
    // İpek / Silk: Twin intertwined flowing pastel mint-aqua & periwinkle neon ribbons
    // Smooth native SVG <animate attributeName="d"> motion, paused when muted or prefers-reduced-motion.
    const sampleCount = compact
      ? 24
      : Math.min(50, Math.max(26, Math.round(widthPx / 4.4)));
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
    const baseCycles = compact ? 1.85 : Math.max(1.9, Math.min(5.6, widthPx / 52));
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const shouldAnimate = !muted && !prefersReducedMotion;

    const buildSilkWave = (
      cycles: number,
      phaseRad: number,
      ampScale: number,
      breathGain: number
    ): string => {
      const pts: Array<{x: number; y: number}> = [];
      for (let i = 0; i < smoothed.length; i += 1) {
        const t = sampleCount > 1 ? i / (sampleCount - 1) : 0;
        const x = Number((i * stepX).toFixed(2));
        const edgeTaper = Math.sin(Math.min(1, t * 4.5, (1 - t) * 4.5) * (Math.PI / 2));
        const amp = smoothed[i];
        const lifted = amp < 0.03 ? 0 : Math.pow(amp, 0.66);
        const env = (lifted === 0 ? 0.55 : 2.2 + lifted * 7.2) * edgeTaper * breathGain;
        const y = 12 + Math.sin(t * Math.PI * 2 * cycles + phaseRad) * (env * ampScale);
        pts.push({x, y: Number(y.toFixed(2))});
      }
      return buildSmoothPath(pts);
    };

    const PHASE_STEPS = 8;
    const buildSilkLoop = (
      cycles: number,
      basePhase: number,
      direction: 1 | -1,
      ampScale: number,
      breathOffset: number
    ): {initial: string; values: string} => {
      const frames: string[] = [];
      const count = shouldAnimate ? PHASE_STEPS : 1;
      for (let k = 0; k < count; k += 1) {
        const phi = (k / PHASE_STEPS) * Math.PI * 2;
        const breath = shouldAnimate ? 0.87 + 0.13 * Math.sin(phi + breathOffset) : 1;
        frames.push(buildSilkWave(cycles, basePhase + direction * phi, ampScale, breath));
      }
      if (shouldAnimate) frames.push(frames[0]);
      return {initial: frames[0], values: frames.join(';')};
    };

    const mintLoop = buildSilkLoop(baseCycles, 0.2, -1, 0.96, 0);
    const periLoop = buildSilkLoop(baseCycles * 0.88, 2.75, 1, 0.86, 2.1);

    const mintA = muted ? '#FDA4AF' : '#5EEAD4';
    const mintB = muted ? '#FB7185' : '#67E8F9';
    const periA = muted ? '#F472B6' : '#818CF8';
    const periB = muted ? '#FB7185' : '#C4B5FD';

    const gradMintId = `mw-skm-${uid}`;
    const gradPeriId = `mw-skp-${uid}`;
    const gradSpineId = `mw-skw-${uid}`;

    return (
      <svg viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true" className={className}>
        <defs>
          <linearGradient id={gradMintId} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="200" y2="0">
            <stop offset="0%" stopColor={mintA} stopOpacity="0" />
            <stop offset="12%" stopColor={mintA} stopOpacity="1" />
            <stop offset="50%" stopColor={muted ? mintA : '#99F6E4'} stopOpacity="1" />
            <stop offset="88%" stopColor={mintB} stopOpacity="1" />
            <stop offset="100%" stopColor={mintB} stopOpacity="0" />
          </linearGradient>
          <linearGradient id={gradPeriId} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="200" y2="0">
            <stop offset="0%" stopColor={periA} stopOpacity="0" />
            <stop offset="12%" stopColor={periA} stopOpacity="1" />
            <stop offset="50%" stopColor={muted ? periA : '#A5B4FC'} stopOpacity="1" />
            <stop offset="88%" stopColor={periB} stopOpacity="1" />
            <stop offset="100%" stopColor={periB} stopOpacity="0" />
          </linearGradient>
          <linearGradient id={gradSpineId} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="200" y2="0">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
            <stop offset="18%" stopColor="#ECFEFF" stopOpacity="0.9" />
            <stop offset="82%" stopColor="#EEF2FF" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Ribbon 2 (back): Flowing pastel periwinkle silk band */}
        <path
          d={periLoop.initial}
          fill="none"
          stroke={`url(#${gradPeriId})`}
          strokeOpacity={muted ? 0.14 : selected ? 0.28 : 0.2}
          strokeWidth="6.0"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        >
          {shouldAnimate && (
            <animate attributeName="d" values={periLoop.values} dur="4.2s" repeatCount="indefinite" />
          )}
        </path>
        <path
          d={periLoop.initial}
          fill="none"
          stroke={`url(#${gradPeriId})`}
          strokeOpacity={muted ? 0.34 : selected ? 0.72 : 0.58}
          strokeWidth="2.6"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        >
          {shouldAnimate && (
            <animate attributeName="d" values={periLoop.values} dur="4.2s" repeatCount="indefinite" />
          )}
        </path>
        <path
          d={periLoop.initial}
          fill="none"
          stroke={`url(#${gradSpineId})`}
          strokeOpacity={muted ? 0.2 : selected ? 0.55 : 0.42}
          strokeWidth="0.95"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        >
          {shouldAnimate && (
            <animate attributeName="d" values={periLoop.values} dur="4.2s" repeatCount="indefinite" />
          )}
        </path>

        {/* Ribbon 1 (front): Luminous pastel mint-aqua silk band */}
        <path
          d={mintLoop.initial}
          fill="none"
          stroke={`url(#${gradMintId})`}
          strokeOpacity={muted ? 0.16 : selected ? 0.3 : 0.22}
          strokeWidth="6.2"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        >
          {shouldAnimate && (
            <animate attributeName="d" values={mintLoop.values} dur="3.2s" repeatCount="indefinite" />
          )}
        </path>
        <path
          d={mintLoop.initial}
          fill="none"
          stroke={`url(#${gradMintId})`}
          strokeOpacity={muted ? 0.44 : selected ? 0.84 : 0.7}
          strokeWidth="2.8"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        >
          {shouldAnimate && (
            <animate attributeName="d" values={mintLoop.values} dur="3.2s" repeatCount="indefinite" />
          )}
        </path>
        <path
          d={mintLoop.initial}
          fill="none"
          stroke={`url(#${gradSpineId})`}
          strokeOpacity={muted ? 0.26 : selected ? 0.74 : 0.58}
          strokeWidth="1.05"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        >
          {shouldAnimate && (
            <animate attributeName="d" values={mintLoop.values} dur="3.2s" repeatCount="indefinite" />
          )}
        </path>
      </svg>
    );
  }

  if (style === 'mist') {
    // Sis / Mist: 3 overlapping depth-layered translucent pastel rose-lilac cloud hills with soft base fade
    const sampleCount = compact
      ? 22
      : Math.min(68, Math.max(24, Math.round(widthPx / 4.2)));
    const rawPeaks = resamplePeaks(bars, sampleCount);

    const smoothArray = (arr: number[], passes: number): number[] => {
      let cur = arr;
      for (let p = 0; p < passes; p += 1) {
        cur = cur.map((v, i) => {
          const prev = cur[Math.max(0, i - 1)];
          const next = cur[Math.min(cur.length - 1, i + 1)];
          return prev * 0.26 + v * 0.48 + next * 0.26;
        });
      }
      return cur;
    };

    const shiftPeaks = (arr: number[], offset: number): number[] =>
      arr.map((_, i) => {
        const idx = Math.max(0, Math.min(arr.length - 1, i + offset));
        return arr[idx];
      });

    const backPeaks = smoothArray(shiftPeaks(rawPeaks, -2), 3);
    const midPeaks = smoothArray(shiftPeaks(rawPeaks, 1), 2);
    const frontPeaks = smoothArray(rawPeaks, 2);

    const stepX = sampleCount > 1 ? 200 / (sampleCount - 1) : 200;
    const buildHill = (peaks: number[], heightScale: number, baseLift: number) => {
      const pts = peaks.map((amp, i) => {
        const lifted = amp < 0.03 ? 0 : Math.pow(amp, 0.74);
        const y = Number((22.6 - baseLift - lifted * 18.2 * heightScale).toFixed(2));
        const x = Number((i * stepX).toFixed(2));
        return {x, y: Math.max(1.5, Math.min(22.8, y))};
      });
      const ridge = buildSmoothPath(pts);
      return {ridge, area: `${ridge} L 200 24 L 0 24 Z`};
    };

    const backHill = buildHill(backPeaks, 1.02, 0.8);
    const midHill = buildHill(midPeaks, 0.82, 0.35);
    const frontHill = buildHill(frontPeaks, 0.64, 0);

    const backGradId = `mw-msb-${uid}`;
    const midGradId = `mw-msm-${uid}`;
    const frontGradId = `mw-msf-${uid}`;
    const lilac = muted ? '#FB7185' : '#C084FC';
    const orchid = muted ? '#FDA4AF' : '#E879F9';
    const rose = muted ? '#FFE4E6' : '#F9A8D4';
    const rimRose = muted ? '#FDA4AF' : '#FBCFE8';

    return (
      <svg viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true" className={className}>
        <defs>
          <linearGradient id={backGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={lilac} stopOpacity={muted ? 0.24 : selected ? 0.44 : 0.34} />
            <stop offset="68%" stopColor={lilac} stopOpacity={muted ? 0.1 : selected ? 0.18 : 0.13} />
            <stop offset="100%" stopColor={lilac} stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id={midGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={orchid} stopOpacity={muted ? 0.26 : selected ? 0.5 : 0.38} />
            <stop offset="72%" stopColor={orchid} stopOpacity={muted ? 0.1 : selected ? 0.2 : 0.14} />
            <stop offset="100%" stopColor={orchid} stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id={frontGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={rose} stopOpacity={muted ? 0.32 : selected ? 0.64 : 0.5} />
            <stop offset="70%" stopColor={rose} stopOpacity={muted ? 0.12 : selected ? 0.24 : 0.17} />
            <stop offset="100%" stopColor={rose} stopOpacity="0.03" />
          </linearGradient>
        </defs>

        {/* Layer 1 (Back): Tall diffused lilac cloud silhouette */}
        <path d={backHill.area} fill={`url(#${backGradId})`} />
        <path
          d={backHill.ridge}
          fill="none"
          stroke={lilac}
          strokeOpacity={muted ? 0.26 : selected ? 0.55 : 0.42}
          strokeWidth="1"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />

        {/* Layer 2 (Mid): Overlapping orchid atmospheric hill */}
        <path d={midHill.area} fill={`url(#${midGradId})`} />
        <path
          d={midHill.ridge}
          fill="none"
          stroke={orchid}
          strokeOpacity={muted ? 0.32 : selected ? 0.68 : 0.52}
          strokeWidth="1.05"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />

        {/* Layer 3 (Front): Luminous pastel rose foreground cloud + soft rim bloom */}
        <path d={frontHill.area} fill={`url(#${frontGradId})`} />
        {!muted && (
          <path
            d={frontHill.ridge}
            fill="none"
            stroke={rose}
            strokeOpacity={selected ? 0.28 : 0.2}
            strokeWidth="3.0"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        )}
        <path
          d={frontHill.ridge}
          fill="none"
          stroke={rimRose}
          strokeOpacity={muted ? 0.46 : selected ? 0.92 : 0.78}
          strokeWidth="1.2"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    );
  }

  if (style === 'halo') {
    // Hale / Halo: Symmetrical airy ice-blue → sky → aqua aura radiating above & below an incandescent horizon beam
    const sampleCount = compact
      ? 26
      : Math.min(78, Math.max(26, Math.round(widthPx / 3.7)));
    const rawPeaks = resamplePeaks(bars, sampleCount);
    const smoothed = rawPeaks.map((p, i) => {
      const prev = rawPeaks[Math.max(0, i - 1)];
      const next = rawPeaks[Math.min(rawPeaks.length - 1, i + 1)];
      return prev * 0.24 + p * 0.52 + next * 0.24;
    });

    const stepX = sampleCount > 1 ? 200 / (sampleCount - 1) : 200;
    const buildAuraLayer = (scale: number): string => {
      const topPts: Array<{x: number; y: number}> = [];
      const botPts: Array<{x: number; y: number}> = [];
      for (let i = 0; i < smoothed.length; i += 1) {
        const t = sampleCount > 1 ? i / (sampleCount - 1) : 0;
        const edgeTaper = Math.sin(Math.min(1, t * 5.5, (1 - t) * 5.5) * (Math.PI / 2));
        const amp = smoothed[i];
        const lifted = amp < 0.03 ? 0 : Math.pow(amp, 0.72);
        const half = (lifted === 0 ? 0.65 : 1.3 + lifted * 8.6) * scale * (0.28 + 0.72 * edgeTaper);
        const x = Number((i * stepX).toFixed(2));
        topPts.push({x, y: Number((12 - half).toFixed(2))});
        botPts.push({x, y: Number((12 + half).toFixed(2))});
      }
      const upper = buildSmoothPath(topPts);
      const rev = [...botPts].reverse();
      if (rev.length <= 1) return `${upper} Z`;
      let d = `${upper} L ${rev[0].x} ${rev[0].y}`;
      for (let i = 1; i < rev.length - 1; i += 1) {
        const midX = Number(((rev[i].x + rev[i + 1].x) / 2).toFixed(2));
        const midY = Number(((rev[i].y + rev[i + 1].y) / 2).toFixed(2));
        d += ` Q ${rev[i].x} ${rev[i].y} ${midX} ${midY}`;
      }
      const last = rev[rev.length - 1];
      return `${d} L ${last.x} ${last.y} Z`;
    };

    const outerAura = buildAuraLayer(1.0);
    const midAura = buildAuraLayer(0.66);
    const coreAura = buildAuraLayer(0.36);

    const auraGradId = `mw-hla-${uid}`;
    const beamGradId = `mw-hlb-${uid}`;
    const ice = muted ? '#FFE4E6' : '#BAE6FD';
    const sky = muted ? '#FB7185' : '#38BDF8';
    const aqua = muted ? '#FDA4AF' : '#5EEAD4';

    return (
      <svg viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true" className={className}>
        <defs>
          <linearGradient id={auraGradId} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="200" y2="0">
            <stop offset="0%" stopColor={ice} stopOpacity="0.1" />
            <stop offset="16%" stopColor={ice} stopOpacity="1" />
            <stop offset="52%" stopColor={sky} stopOpacity="1" />
            <stop offset="86%" stopColor={aqua} stopOpacity="1" />
            <stop offset="100%" stopColor={aqua} stopOpacity="0.1" />
          </linearGradient>
          <linearGradient id={beamGradId} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="200" y2="0">
            <stop offset="0%" stopColor={sky} stopOpacity="0" />
            <stop offset="10%" stopColor="#F0F9FF" stopOpacity="0.96" />
            <stop offset="50%" stopColor="#FFFFFF" stopOpacity="1" />
            <stop offset="90%" stopColor="#CCFBF1" stopOpacity="0.96" />
            <stop offset="100%" stopColor={aqua} stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Nested concentric atmospheric aura envelopes (smooth fade without filter cost) */}
        <path d={outerAura} fill={`url(#${auraGradId})`} fillOpacity={muted ? 0.1 : selected ? 0.2 : 0.15} />
        <path d={midAura} fill={`url(#${auraGradId})`} fillOpacity={muted ? 0.16 : selected ? 0.34 : 0.25} />
        <path d={coreAura} fill={`url(#${auraGradId})`} fillOpacity={muted ? 0.22 : selected ? 0.48 : 0.36} />

        {/* Soft glowing horizon halo around y=12 */}
        <line
          x1="0"
          y1="12"
          x2="200"
          y2="12"
          stroke={`url(#${auraGradId})`}
          strokeOpacity={muted ? 0.26 : selected ? 0.56 : 0.42}
          strokeWidth="3.6"
          vectorEffect="non-scaling-stroke"
        />

        {/* Razor-sharp incandescent white-cyan horizon beam */}
        <line
          x1="0"
          y1="12"
          x2="200"
          y2="12"
          stroke={`url(#${beamGradId})`}
          strokeOpacity={muted ? 0.56 : selected ? 0.98 : 0.88}
          strokeWidth="1.15"
          vectorEffect="non-scaling-stroke"
        />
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
