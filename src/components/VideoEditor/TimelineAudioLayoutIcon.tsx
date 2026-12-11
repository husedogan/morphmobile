import React from 'react';
import {ExpTimelineAudioLayoutMode} from '../../data/models';

interface TimelineAudioLayoutIconProps {
  mode: ExpTimelineAudioLayoutMode;
  className?: string;
}

/**
 * Custom bespoke schematic SVG icons depicting each Video/Audio timeline track arrangement:
 * - classic: V1 + V2 grouped on top, A1 + A2 grouped below
 * - paired: V1->A1 and V2->A2 interleaved with side link markers
 * - embedded ("Yapışık"): Video clips with flush audio dock fused directly underneath (zero gap)
 * - paired_ondemand ("Aç/Kapa"): Compact video clip with disclosure toggle revealing expandable audio lane
 */
export const TimelineAudioLayoutIcon: React.FC<TimelineAudioLayoutIconProps> = ({
  mode,
  className = 'h-5 w-6',
}) => {
  if (mode === 'classic') {
    return (
      <svg
        viewBox="0 0 28 22"
        fill="none"
        aria-hidden="true"
        className={className}
      >
        {/* V1 & V2 stacked on top */}
        <rect x="2" y="2" width="18" height="3.6" rx="1.4" fill="#FB7185" />
        <rect x="8" y="6.8" width="18" height="3.6" rx="1.4" fill="#C084FC" fillOpacity="0.92" />
        {/* Divider */}
        <line x1="2" y1="11.6" x2="26" y2="11.6" stroke="currentColor" strokeOpacity="0.22" strokeWidth="0.9" />
        {/* A1 & A2 stacked at bottom */}
        <rect x="2" y="13" width="18" height="3.2" rx="1.3" fill="#34D399" />
        <rect x="8" y="17.3" width="18" height="3.2" rx="1.3" fill="#38BDF8" fillOpacity="0.92" />
      </svg>
    );
  }

  if (mode === 'paired') {
    return (
      <svg
        viewBox="0 0 28 22"
        fill="none"
        aria-hidden="true"
        className={className}
      >
        {/* Pair 1: V1 + A1 with left bracket */}
        <path d="M2.2 3.2V9.3" stroke="#34D399" strokeWidth="1.5" strokeLinecap="round" />
        <rect x="4.5" y="2" width="18.5" height="4.2" rx="1.4" fill="#FB7185" />
        <rect x="4.5" y="7.1" width="18.5" height="2.7" rx="1.1" fill="#34D399" />
        {/* Pair 2: V2 + A2 with left bracket */}
        <path d="M5.2 13.4V19.5" stroke="#38BDF8" strokeWidth="1.5" strokeLinecap="round" />
        <rect x="7.5" y="12.2" width="18.5" height="4.2" rx="1.4" fill="#C084FC" />
        <rect x="7.5" y="17.3" width="18.5" height="2.7" rx="1.1" fill="#38BDF8" />
      </svg>
    );
  }

  if (mode === 'embedded') {
    return (
      <svg
        viewBox="0 0 28 22"
        fill="none"
        aria-hidden="true"
        className={className}
      >
        {/* Bonded Clip 1: V1 top + flush glued A1 bottom dock (0px gap) */}
        <path
          d="M2 3.6C2 2.716 2.716 2 3.6 2H20.4C21.284 2 22 2.716 22 3.6V7.2H2V3.6Z"
          fill="#FB7185"
        />
        <path
          d="M2 7.2H22V9.1C22 9.873 21.373 10.5 20.6 10.5H3.4C2.627 10.5 2 9.873 2 9.1V7.2Z"
          fill="#10B981"
        />
        <path
          d="M5 8.85H7.2M9.2 8.85H13.6M15.6 8.85H19"
          stroke="#ECFDF5"
          strokeWidth="1.15"
          strokeLinecap="round"
          strokeOpacity="0.9"
        />
        {/* Bonded Clip 2: V2 top + flush glued A2 bottom dock (0px gap) */}
        <path
          d="M6 13.4C6 12.516 6.716 11.8 7.6 11.8H24.4C25.284 11.8 26 12.516 26 13.4V17H6V13.4Z"
          fill="#C084FC"
        />
        <path
          d="M6 17H26V18.9C26 19.673 25.373 20.3 24.6 20.3H7.4C6.627 20.3 6 19.673 6 18.9V17Z"
          fill="#38BDF8"
        />
        <path
          d="M9 18.65H12.2M14.2 18.65H18.4M20.4 18.65H23"
          stroke="#F0F9FF"
          strokeWidth="1.15"
          strokeLinecap="round"
          strokeOpacity="0.9"
        />
      </svg>
    );
  }

  // paired_ondemand ("Aç/Kapa")
  return (
    <svg
      viewBox="0 0 28 22"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* Expanded V1 + disclosure chevron + dashed/opened A1 drawer */}
      <rect x="2" y="2" width="20" height="4.4" rx="1.4" fill="#FB7185" />
      <path
        d="M23.5 3.4L25 5L26.5 3.4"
        stroke="#6EE7B7"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect
        x="4"
        y="7.6"
        width="18"
        height="3.6"
        rx="1.2"
        fill="#34D399"
        fillOpacity="0.28"
        stroke="#34D399"
        strokeWidth="1.15"
        strokeDasharray="2.4 1.6"
      />
      {/* Collapsed V2 with slim bonded lip + closed chevron */}
      <path
        d="M5 14.4C5 13.627 5.627 13 6.4 13H21.6C22.373 13 23 13.627 23 14.4V17.6H5V14.4Z"
        fill="#C084FC"
      />
      <path
        d="M5 17.6H23V18.9C23 19.563 22.463 20.1 21.8 20.1H6.2C5.537 20.1 5 19.563 5 18.9V17.6Z"
        fill="#38BDF8"
      />
      <path
        d="M24.2 15.1L25.8 16.5L24.2 17.9"
        stroke="#7DD3FC"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};
