import React from 'react';
import {
  AudioLines,
  Crop,
  Gauge,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Type,
} from 'lucide-react';
import type {VideoEditorTab} from '../VideoEditor';

interface StudioDockProps {
  isTr: boolean;
  activeTab: VideoEditorTab;
  isInspectorOpen: boolean;
  isPortraitMode: boolean;
  isCompactLandscape?: boolean;
  hasActiveWatermark?: boolean;
  selectedContextLabel?: string | null;
  onQuickSplit?: () => void;
  onQuickDelete?: () => void;
  onSelectTab: (tab: VideoEditorTab) => void;
}

/**
 * Clean flat Matte Studio Bottom Dock matching ArmadilloReelDock flat layout:
 * borderless transparent inactive tabs, per-tab accent glow on hover/active, and bottom active indicator.
 */
export const StudioDock: React.FC<StudioDockProps> = ({
  isTr,
  activeTab,
  isInspectorOpen,
  isPortraitMode,
  isCompactLandscape = false,
  hasActiveWatermark = false,
  onSelectTab,
}) => {
  const tr = (t: string, e: string) => (isTr ? t : e);
  const normalizedActiveTab: VideoEditorTab =
    activeTab === 'color' || activeTab === 'watermark' ? 'fx' : activeTab;

  const items: {
    id: VideoEditorTab;
    label: string;
    accent: string;
    icon: React.ComponentType<{className?: string; style?: React.CSSProperties}>;
    badge?: boolean;
  }[] = [
    {id: 'trim', label: tr('Klip', 'Clip'), accent: '#FB7185', icon: Scissors},
    {id: 'audio', label: tr('Ses', 'Audio'), accent: '#34D399', icon: AudioLines},
    {id: 'transform', label: tr('Kadraj', 'Crop'), accent: '#A78BFA', icon: Crop},
    {id: 'text', label: tr('Metin', 'Text'), accent: '#38BDF8', icon: Type},
    {id: 'fx', label: tr('Stil & FX', 'Style & FX'), accent: '#E879F9', icon: Sparkles, badge: hasActiveWatermark},
    {id: 'speed', label: tr('Hız', 'Speed'), accent: '#FBBF24', icon: Gauge},
    {id: 'export', label: tr('Aktar', 'Export'), accent: '#F43F5E', icon: SlidersHorizontal},
  ];

  return (
    <div className="w-full max-w-full shrink-0 overflow-x-hidden bg-[#08080A]">
      <nav
        className={`flex w-full items-stretch gap-0.5 bg-[#08080A] px-1 ${
          isPortraitMode ? 'pt-0.5 pb-[max(2px,var(--morph-safe-bottom))]' : 'py-0.5'
        }`}
      >
        {items.map((tab) => {
          const Icon = tab.icon;
          const isHighlighted = normalizedActiveTab === tab.id && (!isPortraitMode || isInspectorOpen);
          return (
            <button
              key={tab.id}
              type="button"
              title={tab.label}
              aria-label={tab.label}
              onClick={() => onSelectTab(tab.id)}
              style={{
                borderRadius: '11px',
                borderColor: isHighlighted ? `${tab.accent}66` : 'transparent',
                backgroundColor: isHighlighted ? `${tab.accent}24` : 'transparent',
                color: isHighlighted ? tab.accent : undefined,
              }}
              className={`group relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 border px-0.5 transition-colors sm:px-1 ${
                isCompactLandscape
                  ? 'min-h-[36px] py-1'
                  : 'min-h-[var(--ve-dock-h,46px)] py-1.5'
              } ${
                isHighlighted
                  ? ''
                  : 'text-white/75 hover:bg-white/[0.04] hover:text-white'
              }`}
            >
              <Icon
                style={isHighlighted ? {color: tab.accent} : undefined}
                className={`shrink-0 transition-transform group-active:scale-90 ${
                  isCompactLandscape
                    ? 'h-3.5 w-3.5'
                    : 'h-[var(--ve-dock-icon,17px)] w-[var(--ve-dock-icon,17px)]'
                }`}
              />
              {!isCompactLandscape && (
                <span
                  style={{fontSize: 'var(--ve-dock-font, 10px)'}}
                  className="max-w-full truncate py-[1px] font-semibold leading-[1.3] tracking-tight"
                >
                  {tab.label}
                </span>
              )}
              {isHighlighted && !isCompactLandscape && (
                <span
                  style={{backgroundColor: tab.accent}}
                  className="absolute bottom-0.5 h-[2px] w-4 rounded-full"
                />
              )}
              {tab.badge && !isHighlighted && (
                <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#34D399]" />
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
};
