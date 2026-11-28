import React from 'react';
import {WheelIconStylePref, WheelInnerStylePref} from '../data/models';

export interface WheelOuterShapeGeometry {
  clipPath?: string;
  polygonPoints?: string;
  baseRotationDeg: number;
  defaultBorderRadius: string;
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

export function isPolygonOuterShape(shape: WheelIconStylePref): boolean {
  const s = normalizeWheelOuterShape(shape);
  return (
    s === 'octa_shield' ||
    s === 'blade_hex' ||
    s === 'star_prism' ||
    s === 'shield_crest' ||
    s === 'chamfer_box' ||
    s === 'penta_crest' ||
    s === 'hex_tall' ||
    s === 'octa_star'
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
      };
    case 'blade_hex':
      return {
        clipPath: 'polygon(25% 5%, 75% 5%, 98% 50%, 75% 95%, 25% 95%, 2% 50%)',
        polygonPoints: '25,5 75,5 98,50 75,95 25,95 2,50',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
      };
    case 'star_prism':
      return {
        clipPath: 'polygon(50% 2%, 66% 34%, 98% 50%, 66% 66%, 50% 98%, 34% 66%, 2% 50%, 34% 34%)',
        polygonPoints: '50,2 66,34 98,50 66,66 50,98 34,66 2,50 34,34',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
      };
    case 'shield_crest':
      return {
        clipPath: 'polygon(50% 3%, 94% 25%, 86% 77%, 50% 98%, 14% 77%, 6% 25%)',
        polygonPoints: '50,3 94,25 86,77 50,98 14,77 6,25',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
      };
    case 'chamfer_box':
      return {
        clipPath: 'polygon(18% 4%, 82% 4%, 96% 18%, 96% 82%, 82% 96%, 18% 96%, 4% 82%, 4% 18%)',
        polygonPoints: '18,4 82,4 96,18 96,82 82,96 18,96 4,82 4,18',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
      };
    case 'penta_crest':
      return {
        clipPath: 'polygon(50% 4%, 96% 37%, 78% 94%, 22% 94%, 4% 37%)',
        polygonPoints: '50,4 96,37 78,94 22,94 4,37',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
      };
    case 'hex_tall':
      return {
        clipPath: 'polygon(50% 2%, 90% 26%, 90% 74%, 50% 98%, 10% 74%, 10% 26%)',
        polygonPoints: '50,2 90,26 90,74 50,98 10,74 10,26',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
      };
    case 'octa_star':
      return {
        clipPath:
          'polygon(50% 2%, 62% 22%, 84% 16%, 78% 38%, 98% 50%, 78% 62%, 84% 84%, 62% 78%, 50% 98%, 38% 78%, 16% 84%, 22% 62%, 2% 50%, 22% 38%, 16% 16%, 38% 22%)',
        polygonPoints:
          '50,2 62,22 84,16 78,38 98,50 78,62 84,84 62,78 50,98 38,78 16,84 22,62 2,50 22,38 16,16 38,22',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
      };
    case 'diamond':
      return {
        baseRotationDeg: 45,
        defaultBorderRadius: '24%',
      };
    case 'squircle':
      return {
        baseRotationDeg: 0,
        defaultBorderRadius: '30%',
      };
    case 'pill_dock':
      return {
        baseRotationDeg: 0,
        defaultBorderRadius: '9999px',
      };
    default:
      return {
        baseRotationDeg: 0,
        defaultBorderRadius: '50%',
      };
  }
}

export const WheelPolygonBorder: React.FC<{
  shape: WheelIconStylePref;
  color: string;
  width?: number;
}> = ({shape, color, width = 1}) => {
  if (!isPolygonOuterShape(shape) || width <= 0.1) return null;
  const geom = getWheelOuterShapeGeometry(shape);
  const points = geom.polygonPoints ?? '50,3 94,25 86,77 50,98 14,77 6,25';
  const sw = Math.max(1.5, width * 1.9);

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 z-[3] h-full w-full"
    >
      <polygon
        points={points}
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
        return `${(2.8 + x * 0.224).toFixed(1)},${(2.8 + y * 0.224).toFixed(1)}`;
      })
      .join(' ');
    return <polygon points={scaled} stroke="currentColor" strokeWidth="1.95" strokeLinejoin="round" />;
  }
  switch (s) {
    case 'squircle':
      return <rect x="4.5" y="4.5" width="19" height="19" rx="5.5" stroke="currentColor" strokeWidth="2" />;
    case 'diamond':
      return (
        <rect
          x="7"
          y="7"
          width="14"
          height="14"
          rx="3.2"
          transform="rotate(45 14 14)"
          stroke="currentColor"
          strokeWidth="2"
        />
      );
    case 'pill_dock':
      return <rect x="2.5" y="8" width="23" height="12" rx="6" stroke="currentColor" strokeWidth="2" />;
    case 'wheel':
    default:
      return <circle cx="14" cy="14" r="9.5" stroke="currentColor" strokeWidth="2" />;
  }
}

/** Shared 28x28 inner core SVG used by both Settings preview/grid and the live WheelMenu FAB. */
export function renderWheelInnerCoreSvg(
  coreId: WheelInnerStylePref,
  tone = 'currentColor',
  toothReveal = 0
): React.ReactNode {
  switch (coreId) {
    case 'auto':
      return (
        <>
          <circle cx="14" cy="14" r="8.5" stroke={tone} strokeWidth="1.7" strokeDasharray="3 2.3" />
          <circle cx="14" cy="14" r="2.8" fill={tone} />
        </>
      );
    case 'wheel_spokes':
      return (
        <>
          {[0, 60, 120, 180, 240, 300].map((deg) => {
            const a1 = ((deg - 82) * Math.PI) / 180;
            const a2 = ((deg - 38) * Math.PI) / 180;
            const r = 9.4;
            return (
              <path
                key={deg}
                d={`M ${(14 + r * Math.cos(a1)).toFixed(2)} ${(14 + r * Math.sin(a1)).toFixed(2)} A ${r} ${r} 0 0 1 ${(14 + r * Math.cos(a2)).toFixed(2)} ${(14 + r * Math.sin(a2)).toFixed(2)}`}
                stroke={tone}
                strokeWidth="2.1"
                strokeLinecap="round"
              />
            );
          })}
          <circle cx="14" cy="14" r={2.4 + toothReveal * 0.5} fill={tone} />
        </>
      );
    case 'morph_m':
      return (
        <>
          <circle cx="14" cy="14" r="9.4" stroke={tone} strokeWidth="1.6" strokeOpacity="0.4" />
          <text x="14" y="18" textAnchor="middle" fontSize="13.5" fontWeight="800" fill={tone}>
            m
          </text>
        </>
      );
    case 'gear_hub':
      return (
        <>
          <circle cx="14" cy="14" r="6.8" stroke={tone} strokeWidth="2.4" strokeDasharray="3.1 2" />
          <circle cx="14" cy="14" r={2.8 + toothReveal * 0.5} fill={tone} />
        </>
      );
    case 'polar_star':
      return (
        <path
          d="M14 4.5 L16.5 11.5 L23.5 14 L16.5 16.5 L14 23.5 L11.5 16.5 L4.5 14 L11.5 11.5 Z"
          fill={tone}
        />
      );
    case 'hex_core':
      return (
        <>
          <polygon
            points="14,4.5 22,9 22,19 14,23.5 6,19 6,9"
            stroke={tone}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <circle cx="14" cy="14" r={2.6 + toothReveal * 0.5} fill={tone} />
        </>
      );
    case 'turbine':
      return (
        <>
          {[0, 120, 240].map((deg) => (
            <path
              key={deg}
              d="M14 14 Q 18 7.5 22.8 10.5 Q 19.5 14.5 14 14 Z"
              fill={tone}
              transform={`rotate(${deg} 14 14)`}
            />
          ))}
          <circle cx="14" cy="14" r={2.4 + toothReveal * 0.5} fill={tone} />
        </>
      );
    case 'orbit':
      return (
        <>
          <path
            d="M 8.2 10.2 A 6.9 6.9 0 0 1 19.8 10.2"
            stroke={tone}
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <path
            d="M 19.8 17.8 A 6.9 6.9 0 0 1 8.2 17.8"
            stroke={tone}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeOpacity="0.82"
          />
          <circle cx="20.0" cy="10.4" r="1.55" fill={tone} />
          <circle cx="8.0" cy="17.6" r="1.55" fill={tone} fillOpacity="0.85" />
          <circle cx="14" cy="14" r={2.5 + toothReveal * 0.5} fill={tone} />
        </>
      );
    case 'bolt':
      return (
        <>
          <circle cx="14" cy="14" r="9.6" stroke={tone} strokeWidth="1.5" strokeOpacity="0.38" />
          <path
            d="M15.4 5.4 L9.0 14.6 H13.6 L12.5 22.6 L19.0 13.2 H14.4 Z"
            fill={tone}
            strokeLinejoin="round"
          />
        </>
      );
    case 'diamond_core':
      return (
        <>
          <polygon
            points="14,4.2 22.8,14 14,23.8 5.2,14"
            stroke={tone}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <polygon points="14,8.6 18.4,14 14,19.4 9.6,14" fill={tone} />
        </>
      );
    case 'infinity_loop':
      return (
        <path
          d="M9.6 17.6 C6.7 17.6 4.8 15.8 4.8 14 C4.8 12.2 6.7 10.4 9.6 10.4 C12.4 10.4 15.6 17.6 18.4 17.6 C21.3 17.6 23.2 15.8 23.2 14 C23.2 12.2 21.3 10.4 18.4 10.4 C15.6 10.4 12.4 17.6 9.6 17.6 Z"
          stroke={tone}
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    case 'minimal_dot':
    default:
      return (
        <>
          <circle cx="14" cy="14" r="8.6" stroke={tone} strokeWidth="1.9" strokeOpacity="0.55" />
          <circle cx="14" cy="14" r={3.5 + toothReveal * 0.5} fill={tone} />
        </>
      );
  }
}
