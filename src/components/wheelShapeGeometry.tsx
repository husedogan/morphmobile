import React from 'react';
import {WheelIconStylePref, WheelInnerStylePref} from '../data/models';

export interface WheelOuterShapeGeometry {
  clipPath?: string;
  polygonPoints?: string;
  baseRotationDeg: number;
  defaultBorderRadius: string;
  /** Safe inner SVG scale multiplier derived from each shape's inscribed circle so inner icons never clip. */
  innerScale: number;
  /** Optical vertical centroid offset (as % of outer shell height) for asymmetric polygons like pentagon/delta/star. */
  innerOffsetY: number;
}

/** Migrate retired organic/legacy outer shape IDs to geometric equivalents without breaking saved prefs. */
export function normalizeWheelOuterShape(shape?: WheelIconStylePref | null): WheelIconStylePref {
  switch (shape) {
    case 'clover_four':
      return 'octa_star';
    case 'pebble_soft':
      return 'squircle';
    case 'arch_dome':
      return 'shield_crest';
    case 'leaf_drop':
      return 'chamfer_box';
    case 'morph':
    case 'gear':
    case 'compass':
    case 'hex':
      return 'wheel';
    case undefined:
    case null:
      return 'wheel';
    default:
      return shape;
  }
}

/** Map legacy circular shape IDs or modern outer shapes to their paired automatic inner core. */
export function resolveAutoWheelInnerCore(
  shape?: WheelIconStylePref | null
): Exclude<WheelInnerStylePref, 'auto'> {
  switch (shape) {
    case 'morph':
      return 'morph_m';
    case 'gear':
      return 'halo_core';
    case 'compass':
      return 'polar_star';
    case 'hex':
      return 'pulse_core';
    default:
      break;
  }

  switch (normalizeWheelOuterShape(shape)) {
    case 'wheel':
      return 'wheel_spokes';
    case 'squircle':
      return 'pulse_core';
    case 'diamond':
      return 'diamond_core';
    case 'pill_dock':
      return 'morph_m';
    case 'octa_shield':
      return 'halo_core';
    case 'blade_hex':
      return 'turbine';
    case 'star_prism':
      return 'orbit';
    case 'shield_crest':
      return 'diamond_core';
    case 'clover_badge':
      return 'sparkles_core';
    case 'chamfer_box':
      return 'pulse_core';
    case 'penta_crest':
      return 'polar_star';
    case 'seal_badge':
      return 'polar_star';
    case 'hex_tall':
      return 'infinity_loop';
    case 'octa_star':
      return 'polar_star';
    case 'star_five':
      return 'polar_star';
    case 'star_six':
      return 'infinity_loop';
    case 'plus_cross':
      return 'sparkles_core';
    case 'delta_tri':
      return 'diamond_core';
    default:
      return 'wheel_spokes';
  }
}

export function isPolygonOuterShape(shape: WheelIconStylePref): boolean {
  const s = normalizeWheelOuterShape(shape);
  return (
    s === 'octa_shield' ||
    s === 'blade_hex' ||
    s === 'star_prism' ||
    s === 'shield_crest' ||
    s === 'clover_badge' ||
    s === 'chamfer_box' ||
    s === 'penta_crest' ||
    s === 'seal_badge' ||
    s === 'hex_tall' ||
    s === 'octa_star' ||
    s === 'star_five' ||
    s === 'star_six' ||
    s === 'plus_cross' ||
    s === 'delta_tri'
  );
}

export function getWheelOuterShapeGeometry(shape: WheelIconStylePref): WheelOuterShapeGeometry {
  switch (normalizeWheelOuterShape(shape)) {
    case 'octa_shield':
      return {
        clipPath: 'polygon(29% 2%, 71% 2%, 98% 29%, 98% 71%, 71% 98%, 29% 98%, 2% 71%, 2% 29%)',
        polygonPoints: '29,2 71,2 98,29 98,71 71,98 29,98 2,71 2,29',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
        innerScale: 0.96,
        innerOffsetY: 0,
      };
    case 'blade_hex':
      return {
        clipPath: 'polygon(25% 5%, 75% 5%, 98% 50%, 75% 95%, 25% 95%, 2% 50%)',
        polygonPoints: '25,5 75,5 98,50 75,95 25,95 2,50',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
        innerScale: 0.94,
        innerOffsetY: 0,
      };
    case 'star_prism':
      return {
        clipPath: 'polygon(50% 2%, 67% 33%, 98% 50%, 67% 67%, 50% 98%, 33% 67%, 2% 50%, 33% 33%)',
        polygonPoints: '50,2 67,33 98,50 67,67 50,98 33,67 2,50 33,33',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
        innerScale: 0.72,
        innerOffsetY: 0,
      };
    case 'shield_crest':
      return {
        clipPath: 'polygon(50% 3%, 94% 25%, 86% 77%, 50% 98%, 14% 77%, 6% 25%)',
        polygonPoints: '50,3 94,25 86,77 50,98 14,77 6,25',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
        innerScale: 0.88,
        innerOffsetY: -1.5,
      };
    case 'chamfer_box':
      return {
        clipPath: 'polygon(24% 4%, 96% 4%, 96% 76%, 76% 96%, 4% 96%, 4% 24%)',
        polygonPoints: '24,4 96,4 96,76 76,96 4,96 4,24',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
        innerScale: 0.94,
        innerOffsetY: 0,
      };
    case 'seal_badge': {
      const verts = Array.from({length: 32}, (_, i) => {
        const rad = (i * 11.25 * Math.PI) / 180;
        const r = 42.5 + 5.5 * Math.cos(8 * rad);
        return [
          Number((50 + r * Math.cos(rad)).toFixed(1)),
          Number((50 + r * Math.sin(rad)).toFixed(1)),
        ] as const;
      });
      return {
        clipPath: `polygon(${verts.map(([x, y]) => `${x}% ${y}%`).join(', ')})`,
        polygonPoints: verts.map(([x, y]) => `${x},${y}`).join(' '),
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
        innerScale: 0.88,
        innerOffsetY: 0,
      };
    }
    case 'penta_crest':
      return {
        clipPath: 'polygon(50% 4%, 96% 37%, 78% 94%, 22% 94%, 4% 37%)',
        polygonPoints: '50,4 96,37 78,94 22,94 4,37',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
        innerScale: 0.86,
        innerOffsetY: 3.5,
      };
    case 'clover_badge': {
      // Exact outer envelope of 4 plump circular petals at 0°, 90°, 180°, 270°
      const d = 22.5;
      const rc = 24.5;
      const lobes = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2];
      const verts = Array.from({length: 48}, (_, i) => {
        const theta = (i * 7.5 * Math.PI) / 180;
        let maxR = 0;
        for (const phi of lobes) {
          const diff = theta - phi;
          const sinD = Math.sin(diff);
          const disc = rc * rc - d * d * sinD * sinD;
          if (disc >= 0) {
            const r = d * Math.cos(diff) + Math.sqrt(disc);
            if (r > maxR) maxR = r;
          }
        }
        return [
          Number((50 + maxR * Math.cos(theta)).toFixed(1)),
          Number((50 + maxR * Math.sin(theta)).toFixed(1)),
        ] as const;
      });
      return {
        clipPath: `polygon(${verts.map(([x, y]) => `${x}% ${y}%`).join(', ')})`,
        polygonPoints: verts.map(([x, y]) => `${x},${y}`).join(' '),
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
        innerScale: 0.88,
        innerOffsetY: 0,
      };
    }
    case 'hex_tall':
      return {
        clipPath: 'polygon(50% 2%, 84% 16%, 98% 50%, 84% 84%, 50% 98%, 16% 84%, 2% 50%, 16% 16%)',
        polygonPoints: '50,2 84,16 98,50 84,84 50,98 16,84 2,50 16,16',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
        innerScale: 0.88,
        innerOffsetY: 0,
      };
    case 'octa_star':
      return {
        clipPath:
          'polygon(50% 2%, 62% 22%, 84% 16%, 78% 38%, 98% 50%, 78% 62%, 84% 84%, 62% 78%, 50% 98%, 38% 78%, 16% 84%, 22% 62%, 2% 50%, 22% 38%, 16% 16%, 38% 22%)',
        polygonPoints:
          '50,2 62,22 84,16 78,38 98,50 78,62 84,84 62,78 50,98 38,78 16,84 22,62 2,50 22,38 16,16 38,22',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
        innerScale: 0.82,
        innerOffsetY: 0,
      };
    case 'star_five':
      return {
        clipPath:
          'polygon(50% 5%, 64% 35%, 97% 39%, 73% 62%, 79% 94%, 50% 79%, 21% 94%, 27% 62%, 3% 39%, 36% 35%)',
        polygonPoints: '50,5 64,35 97,39 73,62 79,94 50,79 21,94 27,62 3,39 36,35',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
        innerScale: 0.72,
        innerOffsetY: 4.5,
      };
    case 'star_six':
      return {
        clipPath:
          'polygon(50% 2%, 66% 23%, 92% 26%, 81% 50%, 92% 74%, 66% 77%, 50% 98%, 34% 77%, 8% 74%, 19% 50%, 8% 26%, 34% 23%)',
        polygonPoints:
          '50,2 66,23 92,26 81,50 92,74 66,77 50,98 34,77 8,74 19,50 8,26 34,23',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
        innerScale: 0.8,
        innerOffsetY: 0,
      };
    case 'plus_cross':
      return {
        clipPath:
          'polygon(32% 4%, 68% 4%, 68% 32%, 96% 32%, 96% 68%, 68% 68%, 68% 96%, 32% 96%, 32% 68%, 4% 68%, 4% 32%, 32% 32%)',
        polygonPoints:
          '32,4 68,4 68,32 96,32 96,68 68,68 68,96 32,96 32,68 4,68 4,32 32,32',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
        innerScale: 0.78,
        innerOffsetY: 0,
      };
    case 'delta_tri':
      return {
        clipPath: 'polygon(45% 6%, 55% 6%, 95% 80%, 90% 90%, 10% 90%, 5% 80%)',
        polygonPoints: '45,6 55,6 95,80 90,90 10,90 5,80',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
        innerScale: 0.78,
        innerOffsetY: 9.5,
      };
    case 'diamond':
      return {
        baseRotationDeg: 45,
        defaultBorderRadius: '24%',
        innerScale: 0.9,
        innerOffsetY: 0,
      };
    case 'squircle':
      return {
        baseRotationDeg: 0,
        defaultBorderRadius: '30%',
        innerScale: 1,
        innerOffsetY: 0,
      };
    case 'pill_dock':
      return {
        baseRotationDeg: 0,
        defaultBorderRadius: '9999px',
        innerScale: 1,
        innerOffsetY: 0,
      };
    default:
      return {
        baseRotationDeg: 0,
        defaultBorderRadius: '50%',
        innerScale: 1,
        innerOffsetY: 0,
      };
  }
}

/** Derive centered polygon vertices ([-halfExtent, +halfExtent]) for burn corona / aura perimeter tracing. */
export function getWheelOuterPolygonVerts(
  shape: WheelIconStylePref,
  halfExtent = 29
): Array<[number, number]> | null {
  const geom = getWheelOuterShapeGeometry(shape);
  if (!geom.polygonPoints) return null;
  return geom.polygonPoints.split(' ').map((pair) => {
    const [x, y] = pair.split(',').map(Number);
    return [((x - 50) / 50) * halfExtent, ((y - 50) / 50) * halfExtent];
  });
}

export const WheelPolygonBorder: React.FC<{
  shape: WheelIconStylePref;
  color: string;
  width?: number;
}> = ({shape, color, width = 1}) => {
  if (!isPolygonOuterShape(shape) || width <= 0.1) return null;
  const geom = getWheelOuterShapeGeometry(shape);
  const points = geom.polygonPoints ?? '50,3 94,25 86,77 50,98 14,77 6,25';
  const sw = Math.max(1.15, width * 1.35);

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 z-[3] h-full w-full"
    >
      <polygon
        points={points}
        transform="translate(50 50) scale(0.976) translate(-50 -50)"
        fill="none"
        stroke={color}
        strokeWidth={sw}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
};

/** Shared 28x28 outline SVG for outer shape selectors, derived from the exact polygon geometry. */
export function renderWheelOuterOutlineSvg(shape: WheelIconStylePref): React.ReactNode {
  const s = normalizeWheelOuterShape(shape);
  const geom = getWheelOuterShapeGeometry(s);
  if (geom.polygonPoints) {
    const scaled = geom.polygonPoints
      .split(' ')
      .map((pair) => {
        const [x, y] = pair.split(',').map(Number);
        return `${(3.2 + x * 0.216).toFixed(1)},${(3.2 + y * 0.216).toFixed(1)}`;
      })
      .join(' ');
    return <polygon points={scaled} stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" />;
  }
  switch (s) {
    case 'squircle':
      return <rect x="4.6" y="4.6" width="18.8" height="18.8" rx="5.4" stroke="currentColor" strokeWidth="1.95" />;
    case 'diamond':
      return (
        <rect
          x="7.2"
          y="7.2"
          width="13.6"
          height="13.6"
          rx="3"
          transform="rotate(45 14 14)"
          stroke="currentColor"
          strokeWidth="1.95"
        />
      );
    case 'pill_dock':
      return <rect x="2.8" y="8.2" width="22.4" height="11.6" rx="5.8" stroke="currentColor" strokeWidth="1.95" />;
    case 'wheel':
    default:
      return <circle cx="14" cy="14" r="9.4" stroke="currentColor" strokeWidth="1.95" />;
  }
}

/**
 * Shared 28x28 inner core SVG used by both Settings preview/grid and the live WheelMenu FAB.
 * Every glyph is strictly bounded within r <= 9.0 around (14, 14) so it stays optically centered
 * and never clips inside any outer polygon when paired with shapeGeom.innerScale.
 */
export function renderWheelInnerCoreSvg(
  coreId: WheelInnerStylePref,
  tone = 'currentColor',
  toothReveal = 0
): React.ReactNode {
  switch (coreId) {
    case 'auto':
      return (
        <>
          <circle cx="14" cy="14" r="8.2" stroke={tone} strokeWidth="1.75" strokeDasharray="3 2.3" />
          <circle cx="14" cy="14" r="2.7" fill={tone} />
        </>
      );
    case 'wheel_spokes':
      return (
        <>
          {[0, 60, 120, 180, 240, 300].map((deg) => {
            const a1 = ((deg - 82) * Math.PI) / 180;
            const a2 = ((deg - 38) * Math.PI) / 180;
            const r = 8.6;
            return (
              <path
                key={deg}
                d={`M ${(14 + r * Math.cos(a1)).toFixed(2)} ${(14 + r * Math.sin(a1)).toFixed(2)} A ${r} ${r} 0 0 1 ${(14 + r * Math.cos(a2)).toFixed(2)} ${(14 + r * Math.sin(a2)).toFixed(2)}`}
                stroke={tone}
                strokeWidth="2"
                strokeLinecap="round"
              />
            );
          })}
          <circle cx="14" cy="14" r={2.3 + toothReveal * 0.5} fill={tone} />
        </>
      );
    case 'morph_m':
      return (
        <>
          <circle cx="14" cy="14" r="8.8" stroke={tone} strokeWidth="1.55" strokeOpacity="0.45" />
          <path
            d="M 8.9 17.4 V 12.6 C 8.9 11.3 10.0 10.7 11.2 10.7 C 12.4 10.7 13.4 11.4 14.0 12.4 C 14.6 11.4 15.6 10.7 16.8 10.7 C 18.0 10.7 19.1 11.3 19.1 12.6 V 17.4 M 14.0 12.4 V 17.4"
            stroke={tone}
            strokeWidth="1.95"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );
    case 'halo_core':
      return (
        <>
          <circle
            cx="14"
            cy="14"
            r="8.6"
            stroke={tone}
            strokeWidth="1.75"
            strokeDasharray="18 6"
            strokeLinecap="round"
          />
          <circle cx="14" cy="14" r="4.6" stroke={tone} strokeWidth="1.65" strokeOpacity="0.75" />
          <circle cx="14" cy="14" r={1.6 + toothReveal * 0.4} fill={tone} />
        </>
      );
    case 'vortex_core':
      return (
        <>
          {[0, 90, 180, 270].map((deg) => (
            <path
              key={deg}
              d="M14 14 C 14 9.6, 17.6 7.4, 21.2 9.2"
              stroke={tone}
              strokeWidth="1.85"
              strokeLinecap="round"
              transform={`rotate(${deg} 14 14)`}
            />
          ))}
          <circle cx="14" cy="14" r={2.0 + toothReveal * 0.4} fill={tone} />
        </>
      );
    case 'pulse_core':
      return (
        <>
          <line x1="6.4" y1="11.5" x2="6.4" y2="16.5" stroke={tone} strokeWidth="2.0" strokeLinecap="round" strokeOpacity="0.65" />
          <line x1="10.2" y1="8.8" x2="10.2" y2="19.2" stroke={tone} strokeWidth="2.1" strokeLinecap="round" />
          <line x1="14" y1="6.2" x2="14" y2="21.8" stroke={tone} strokeWidth="2.2" strokeLinecap="round" />
          <line x1="17.8" y1="8.8" x2="17.8" y2="19.2" stroke={tone} strokeWidth="2.1" strokeLinecap="round" />
          <line x1="21.6" y1="11.5" x2="21.6" y2="16.5" stroke={tone} strokeWidth="2.0" strokeLinecap="round" strokeOpacity="0.65" />
        </>
      );
    case 'sparkles_core':
      return (
        <>
          <path
            d="M11.6 6.8 L13.2 11.8 L18.2 13.4 L13.2 15.0 L11.6 20.0 L10.0 15.0 L5.0 13.4 L10.0 11.8 Z"
            fill={tone}
          />
          <path
            d="M19.4 6.2 L20.2 8.4 L22.4 9.2 L20.2 10.0 L19.4 12.2 L18.6 10.0 L16.4 9.2 L18.6 8.4 Z"
            fill={tone}
            fillOpacity="0.88"
          />
          <circle cx="19.2" cy="18.6" r="1.3" fill={tone} fillOpacity="0.72" />
        </>
      );
    case 'compass_core':
      return (
        <>
          <circle cx="14" cy="14" r="8.4" stroke={tone} strokeWidth="1.65" strokeOpacity="0.65" />
          <g transform="rotate(45 14 14)">
            <path d="M14 7.4 L16.4 14 L14 20.6 L11.6 14 Z" fill={tone} />
            <circle cx="14" cy="14" r="1.45" fill="var(--surface, #0B0B0E)" />
          </g>
        </>
      );
    case 'atom_core':
      return (
        <>
          <ellipse
            cx="14"
            cy="14"
            rx="8.6"
            ry="3.8"
            stroke={tone}
            strokeWidth="1.65"
            transform="rotate(45 14 14)"
          />
          <ellipse
            cx="14"
            cy="14"
            rx="8.6"
            ry="3.8"
            stroke={tone}
            strokeWidth="1.65"
            transform="rotate(-45 14 14)"
          />
          <circle cx="14" cy="14" r={2.3 + toothReveal * 0.45} fill={tone} />
        </>
      );
    case 'gear_hub':
      return (
        <>
          <circle cx="14" cy="14" r="5.6" stroke={tone} strokeWidth="1.85" />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => {
            const rad = (deg * Math.PI) / 180;
            return (
              <line
                key={deg}
                x1={(14 + 6.4 * Math.cos(rad)).toFixed(2)}
                y1={(14 + 6.4 * Math.sin(rad)).toFixed(2)}
                x2={(14 + 8.7 * Math.cos(rad)).toFixed(2)}
                y2={(14 + 8.7 * Math.sin(rad)).toFixed(2)}
                stroke={tone}
                strokeWidth="2.05"
                strokeLinecap="round"
              />
            );
          })}
          <circle cx="14" cy="14" r={2.3 + toothReveal * 0.45} fill={tone} />
        </>
      );
    case 'polar_star':
      return (
        <path
          d="M14 5.2 L16.3 11.7 L22.8 14 L16.3 16.3 L14 22.8 L11.7 16.3 L5.2 14 L11.7 11.7 Z"
          fill={tone}
        />
      );
    case 'hex_core':
      return (
        <>
          <polygon
            points="14,5.2 21.6,9.6 21.6,18.4 14,22.8 6.4,18.4 6.4,9.6"
            stroke={tone}
            strokeWidth="1.85"
            strokeLinejoin="round"
          />
          <circle cx="14" cy="14" r={2.5 + toothReveal * 0.45} fill={tone} />
        </>
      );
    case 'turbine':
      return (
        <>
          {[0, 120, 240].map((deg) => (
            <path
              key={deg}
              d="M14 14 Q 17.5 8.2 22.0 10.8 Q 19.0 14.4 14 14 Z"
              fill={tone}
              transform={`rotate(${deg} 14 14)`}
            />
          ))}
          <circle cx="14" cy="14" r={2.3 + toothReveal * 0.45} fill={tone} />
        </>
      );
    case 'orbit':
      return (
        <>
          <path
            d="M 8.4 10.3 A 6.7 6.7 0 0 1 19.6 10.3"
            stroke={tone}
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M 19.6 17.7 A 6.7 6.7 0 0 1 8.4 17.7"
            stroke={tone}
            strokeWidth="2"
            strokeLinecap="round"
            strokeOpacity="0.82"
          />
          <circle cx="19.8" cy="10.5" r="1.45" fill={tone} />
          <circle cx="8.2" cy="17.5" r="1.45" fill={tone} fillOpacity="0.85" />
          <circle cx="14" cy="14" r={2.35 + toothReveal * 0.45} fill={tone} />
        </>
      );
    case 'bolt':
      return (
        <>
          <circle cx="14" cy="14" r="8.8" stroke={tone} strokeWidth="1.5" strokeOpacity="0.4" />
          <path
            d="M15.1 6.6 L9.6 14.5 H13.7 L12.8 21.4 L18.4 13.5 H14.3 Z"
            fill={tone}
            strokeLinejoin="round"
          />
        </>
      );
    case 'diamond_core':
      return (
        <>
          <polygon
            points="14,5.0 23.0,14 14,23.0 5.0,14"
            stroke={tone}
            strokeWidth="1.85"
            strokeLinejoin="round"
          />
          <polygon points="14,9.3 18.7,14 14,18.7 9.3,14" fill={tone} />
        </>
      );
    case 'infinity_loop':
      return (
        <path
          d="M9.7 17.3 C7.2 17.3 5.6 15.8 5.6 14 C5.6 12.2 7.2 10.7 9.7 10.7 C12.2 10.7 15.8 17.3 18.3 17.3 C20.8 17.3 22.4 15.8 22.4 14 C22.4 12.2 20.8 10.7 18.3 10.7 C15.8 10.7 12.2 17.3 9.7 17.3 Z"
          stroke={tone}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    case 'crosshair':
      return (
        <>
          <circle cx="14" cy="14" r="6.2" stroke={tone} strokeWidth="1.7" strokeOpacity="0.7" />
          <line x1="14" y1="5.2" x2="14" y2="9.2" stroke={tone} strokeWidth="1.9" strokeLinecap="round" />
          <line x1="14" y1="18.8" x2="14" y2="22.8" stroke={tone} strokeWidth="1.9" strokeLinecap="round" />
          <line x1="5.2" y1="14" x2="9.2" y2="14" stroke={tone} strokeWidth="1.9" strokeLinecap="round" />
          <line x1="18.8" y1="14" x2="22.8" y2="14" stroke={tone} strokeWidth="1.9" strokeLinecap="round" />
          <circle cx="14" cy="14" r={2.0 + toothReveal * 0.4} fill={tone} />
        </>
      );
    case 'grid_quad':
      return (
        <>
          <rect x="6.8" y="6.8" width="5.8" height="5.8" rx="1.7" stroke={tone} strokeWidth="1.8" />
          <rect x="15.4" y="6.8" width="5.8" height="5.8" rx="1.7" stroke={tone} strokeWidth="1.8" />
          <rect x="6.8" y="15.4" width="5.8" height="5.8" rx="1.7" stroke={tone} strokeWidth="1.8" />
          <rect x="15.4" y="15.4" width="5.8" height="5.8" rx="1.7" fill={tone} />
        </>
      );
    case 'aperture':
      return (
        <>
          <circle cx="14" cy="14" r="8.6" stroke={tone} strokeWidth="1.55" strokeOpacity="0.48" />
          {[0, 60, 120, 180, 240, 300].map((deg) => {
            const rad = (deg * Math.PI) / 180;
            const nextRad = ((deg + 75) * Math.PI) / 180;
            return (
              <line
                key={deg}
                x1={(14 + 3.0 * Math.cos(rad)).toFixed(2)}
                y1={(14 + 3.0 * Math.sin(rad)).toFixed(2)}
                x2={(14 + 8.1 * Math.cos(nextRad)).toFixed(2)}
                y2={(14 + 8.1 * Math.sin(nextRad)).toFixed(2)}
                stroke={tone}
                strokeWidth="1.7"
                strokeLinecap="round"
              />
            );
          })}
          <circle cx="14" cy="14" r={1.8 + toothReveal * 0.35} fill={tone} />
        </>
      );
    case 'prism_tri':
      return (
        <>
          <polygon
            points="14,5.8 21.5,18.8 6.5,18.8"
            stroke={tone}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <circle cx="14" cy="14.5" r={2.2 + toothReveal * 0.45} fill={tone} />
        </>
      );
    case 'minimal_dot':
    default:
      return (
        <>
          <circle cx="14" cy="14" r="8.4" stroke={tone} strokeWidth="1.85" strokeOpacity="0.58" />
          <circle cx="14" cy="14" r={3.3 + toothReveal * 0.5} fill={tone} />
        </>
      );
  }
}
