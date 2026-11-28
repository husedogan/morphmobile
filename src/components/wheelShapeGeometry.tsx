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
    shape === 'shield_crest'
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
        clipPath:
          'polygon(50% 2%, 63% 35%, 98% 38%, 71% 60%, 79% 95%, 50% 75%, 21% 95%, 29% 60%, 2% 38%, 37% 35%)',
        polygonPoints: '50,2 63,35 98,38 71,60 79,95 50,75 21,95 29,60 2,38 37,35',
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
