import React from 'react';
import {WheelIconStylePref} from '../data/models';

export interface WheelOuterShapeGeometry {
  clipPath?: string;
  polygonPoints?: string;
  baseRotationDeg: number;
  defaultBorderRadius: string;
}

export function isPolygonOuterShape(shape: WheelIconStylePref): boolean {
  return (
    shape === 'octa_shield' ||
    shape === 'blade_hex' ||
    shape === 'star_prism' ||
    shape === 'shield_crest' ||
    shape === 'penta_badge' ||
    shape === 'crystal_gem' ||
    shape === 'cut_corner' ||
    shape === 'trapezoid_pod' ||
    shape === 'kite_dart' ||
    shape === 'ticket_notch'
  );
}

export function getWheelOuterShapeGeometry(shape: WheelIconStylePref): WheelOuterShapeGeometry {
  switch (shape) {
    case 'octa_shield':
      return {
        clipPath: 'polygon(29% 2%, 71% 2%, 98% 29%, 98% 71%, 71% 98%, 29% 98%, 2% 71%, 2% 29%)',
        polygonPoints: '29,2 71,2 98,29 98,71 71,98 29,98 2,71 2,29',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
      };
    case 'blade_hex':
      return {
        clipPath: 'polygon(25% 4%, 75% 4%, 99% 50%, 75% 96%, 25% 96%, 1% 50%)',
        polygonPoints: '25,4 75,4 99,50 75,96 25,96 1,50',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
      };
    case 'star_prism':
      return {
        clipPath: 'polygon(50% 2%, 67% 33%, 98% 50%, 67% 67%, 50% 98%, 33% 67%, 2% 50%, 33% 33%)',
        polygonPoints: '50,2 67,33 98,50 67,67 50,98 33,67 2,50 33,33',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
      };
    case 'shield_crest':
      return {
        clipPath: 'polygon(50% 2%, 95% 26%, 88% 78%, 50% 99%, 12% 78%, 5% 26%)',
        polygonPoints: '50,2 95,26 88,78 50,99 12,78 5,26',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
      };
    case 'penta_badge':
      return {
        clipPath: 'polygon(50% 3%, 97% 37%, 79% 94%, 21% 94%, 3% 37%)',
        polygonPoints: '50,3 97,37 79,94 21,94 3,37',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
      };
    case 'crystal_gem':
      return {
        clipPath: 'polygon(50% 2%, 88% 25%, 88% 75%, 50% 98%, 12% 75%, 12% 25%)',
        polygonPoints: '50,2 88,25 88,75 50,98 12,75 12,25',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
      };
    case 'cut_corner':
      return {
        clipPath: 'polygon(24% 4%, 96% 4%, 96% 76%, 76% 96%, 4% 96%, 4% 24%)',
        polygonPoints: '24,4 96,4 96,76 76,96 4,96 4,24',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
      };
    case 'trapezoid_pod':
      return {
        clipPath: 'polygon(8% 6%, 92% 6%, 80% 94%, 20% 94%)',
        polygonPoints: '8,6 92,6 80,94 20,94',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
      };
    case 'kite_dart':
      return {
        clipPath: 'polygon(50% 2%, 94% 46%, 50% 98%, 6% 46%)',
        polygonPoints: '50,2 94,46 50,98 6,46',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
      };
    case 'ticket_notch':
      return {
        clipPath: 'polygon(18% 3%, 82% 3%, 97% 18%, 97% 82%, 82% 97%, 18% 97%, 3% 82%, 3% 18%)',
        polygonPoints: '18,3 82,3 97,18 97,82 82,97 18,97 3,82 3,18',
        baseRotationDeg: 0,
        defaultBorderRadius: '0%',
      };
    case 'arch_dome':
      return {
        baseRotationDeg: 0,
        defaultBorderRadius: '999px 999px 14px 14px',
      };
    case 'leaf_drop':
      return {
        baseRotationDeg: 0,
        defaultBorderRadius: '999px 999px 999px 8px',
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
  const points = geom.polygonPoints ?? '50,2 95,26 88,78 50,99 12,78 5,26';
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
