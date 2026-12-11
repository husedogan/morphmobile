import React from 'react';
import {ExpTimelineWaveformStyle} from '../../data/models';

interface TimelineWaveformSvgProps {
  bars: number[];
  style: ExpTimelineWaveformStyle;
  color: string;
  muted?: boolean;
  selected?: boolean;
  widthPx?: number;
  className?: string;
}

function resamplePeaks(bars: number[], sampleCount: number): number[] {
  const out: number[] = [];
  if (bars.length === 0) return out;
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

/**
 * High-resolution peak-resampled SVG audio waveform renderer supporting 5 distinct styles:
 * - bars: Precision vertical studio bars
 * - mountain: Bottom-anchored filled studio mountain + crisp contour line
 * - mirror: Symmetrical center-axis dual waveform
 * - pulse: Minimal glowing oscillogram peak line
 * - blocks: Segmented LED / VU-meter stacked micro-blocks
 */
export const TimelineWaveformSvg: React.FC<TimelineWaveformSvgProps> = ({
  bars,
  style,
  color,
  muted = false,
  selected = false,
  widthPx = 220,
  className = 'h-full w-full',
}) => {
  const strokeColor = muted ? '#FB7185' : color;
  const fillOpacity = muted ? 0.16 : selected ? 0.36 : 0.25;
  const lineOpacity = muted ? 0.52 : selected ? 0.96 : 0.82;

  if (bars.length === 0) {
    return (
      <svg viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true" className={className}>
        <line
          x1="0"
          y1={style === 'mirror' ? 12 : 21.5}
          x2="200"
          y2={style === 'mirror' ? 12 : 21.5}
          stroke={strokeColor}
          strokeOpacity="0.28"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    );
  }

  if (style === 'mountain') {
    const sampleCount = Math.min(96, Math.max(24, Math.round(widthPx / 3.2)));
    const peaks = resamplePeaks(bars, sampleCount);
    const stepX = sampleCount > 1 ? 200 / (sampleCount - 1) : 200;
    const pts = peaks.map((amp, i) => {
      const lifted = amp < 0.03 ? 0 : Math.pow(amp, 0.72);
      const y = Number((21.5 - lifted * 18.2).toFixed(2));
      const x = Number((i * stepX).toFixed(2));
      return `${x} ${y}`;
    });
    const linePath = `M ${pts.join(' L ')}`;
    const areaPath = `M 0 24 L ${pts.join(' L ')} L 200 24 Z`;
    return (
      <svg viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true" className={className}>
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
        <path d={areaPath} fill={strokeColor} fillOpacity={fillOpacity} />
        <path
          d={linePath}
          fill="none"
          stroke={strokeColor}
          strokeOpacity={lineOpacity}
          strokeWidth="1.2"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    );
  }

  if (style === 'mirror') {
    const sampleCount = Math.min(92, Math.max(24, Math.round(widthPx / 3.4)));
    const peaks = resamplePeaks(bars, sampleCount);
    const stepX = sampleCount > 1 ? 200 / (sampleCount - 1) : 200;
    const topPts: string[] = [];
    const botPts: string[] = [];
    for (let i = 0; i < peaks.length; i += 1) {
      const amp = peaks[i];
      const half = amp < 0.03 ? 0.55 : Math.pow(amp, 0.74) * 9.5;
      const x = Number((i * stepX).toFixed(2));
      topPts.push(`${x} ${Number((12 - half).toFixed(2))}`);
      botPts.unshift(`${x} ${Number((12 + half).toFixed(2))}`);
    }
    const polyPath = `M ${topPts.join(' L ')} L ${botPts.join(' L ')} Z`;
    return (
      <svg viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true" className={className}>
        <line
          x1="0"
          y1="12"
          x2="200"
          y2="12"
          stroke={strokeColor}
          strokeOpacity="0.22"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={polyPath}
          fill={strokeColor}
          fillOpacity={muted ? 0.24 : selected ? 0.48 : 0.36}
          stroke={strokeColor}
          strokeOpacity={lineOpacity}
          strokeWidth="0.9"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    );
  }

  if (style === 'pulse') {
    const sampleCount = Math.min(96, Math.max(24, Math.round(widthPx / 3.2)));
    const peaks = resamplePeaks(bars, sampleCount);
    const stepX = sampleCount > 1 ? 200 / (sampleCount - 1) : 200;
    const pts = peaks.map((amp, i) => {
      const lifted = amp < 0.03 ? 0 : Math.pow(amp, 0.7);
      const y = Number((20.5 - lifted * 17.5).toFixed(2));
      const x = Number((i * stepX).toFixed(2));
      return `${x} ${y}`;
    });
    const linePath = `M ${pts.join(' L ')}`;
    return (
      <svg viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true" className={className}>
        <line
          x1="0"
          y1="20.5"
          x2="200"
          y2="20.5"
          stroke={strokeColor}
          strokeOpacity="0.18"
          strokeWidth="1"
          strokeDasharray="2 3"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={linePath}
          fill="none"
          stroke={strokeColor}
          strokeOpacity={muted ? 0.2 : 0.32}
          strokeWidth="3.2"
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={linePath}
          fill="none"
          stroke={strokeColor}
          strokeOpacity={muted ? 0.65 : 0.98}
          strokeWidth="1.35"
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    );
  }

  if (style === 'blocks') {
    const colCount = Math.min(44, Math.max(14, Math.round(widthPx / 6.5)));
    const peaks = resamplePeaks(bars, colCount);
    const colSlot = 200 / colCount;
    const blockW = Math.max(1.8, colSlot * 0.64);
    const rows = 4;
    const rowH = 3.4;
    const rowGap = 1.6;
    return (
      <svg viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true" className={className}>
        {peaks.map((amp, ci) => {
          const lifted = amp < 0.03 ? 0 : Math.pow(amp, 0.72);
          const litRows = lifted === 0 ? 1 : Math.max(1, Math.min(rows, Math.ceil(lifted * rows)));
          const x = ci * colSlot + (colSlot - blockW) / 2;
          return Array.from({length: litRows}, (_, ri) => {
            const y = 21.5 - (ri + 1) * rowH - ri * rowGap;
            const isBaseQuiet = lifted === 0 && ri === 0;
            return (
              <rect
                key={`${ci}-${ri}`}
                x={Number(x.toFixed(2))}
                y={Number(y.toFixed(2))}
                width={Number(blockW.toFixed(2))}
                height={isBaseQuiet ? 1.5 : rowH}
                rx="0.9"
                fill={strokeColor}
                fillOpacity={
                  isBaseQuiet
                    ? 0.24
                    : muted
                      ? 0.48
                      : selected
                        ? 0.65 + ri * 0.1
                        : 0.52 + ri * 0.11
                }
              />
            );
          });
        })}
      </svg>
    );
  }

  // Default: 'bars' (precision resampled vertical studio bars)
  const barCount = Math.min(76, Math.max(18, Math.round(widthPx / 4)));
  const peaks = resamplePeaks(bars, barCount);
  const slot = 200 / barCount;
  const barW = Math.max(1.1, Math.min(2.1, slot * 0.56));
  return (
    <svg viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true" className={className}>
      {peaks.map((amp, i) => {
        const lifted = amp < 0.03 ? 0 : Math.pow(amp, 0.74);
        const h = lifted === 0 ? 1.8 : Math.max(3, lifted * 18.5);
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
            fill={strokeColor}
            fillOpacity={lifted === 0 ? 0.25 : muted ? 0.48 : selected ? 0.92 : 0.76}
          />
        );
      })}
    </svg>
  );
};

const PREVIEW_WAVE_SAMPLES = [
  0.04, 0.05, 0.14, 0.32, 0.68, 0.92, 0.54, 0.76, 0.44, 0.22,
  0.08, 0.18, 0.62, 0.95, 0.82, 0.48, 0.3, 0.12, 0.05, 0.24,
  0.58, 0.88, 0.72, 0.36, 0.14, 0.04,
];

export const TimelineWaveformPreviewIcon: React.FC<{
  style: ExpTimelineWaveformStyle;
  color?: string;
  className?: string;
}> = ({style, color = '#34D399', className = 'h-4.5 w-11'}) => (
  <TimelineWaveformSvg
    bars={PREVIEW_WAVE_SAMPLES}
    style={style}
    color={color}
    selected={true}
    widthPx={76}
    className={className}
  />
);
