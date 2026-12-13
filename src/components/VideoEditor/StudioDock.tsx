import React from 'react';
import {
  AudioLines,
  Crop,
  Gauge,
  Palette,
  Scissors,
  Stamp,
  Trash2,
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
 * Matte Studio Bottom Dock with single-accent active highlight, readable micro-labels,
 * and a contextual quick-action strip whenever a clip/layer is actively selected.
 */
export const StudioDock: React.FC<StudioDockProps> = ({
  isTr,
  activeTab,
  isInspectorOpen,
  isPortraitMode,
  isCompactLandscape = false,
  hasActiveWatermark = false,
  selectedContextLabel = null,
  onQuickSplit,
  onQuickDelete,
  onSelectTab,
}) => {
  const tr = (t: string, e: string) => (isTr ? t : e);

  const items: {
    id: VideoEditorTab;
    label: string;
    icon: React.ComponentType<{className?: string}>;
    badge?: boolean;
  }[] = [
    {id: 'trim', label: tr('Klip', 'Clip'), icon: Scissors},
    {id: 'audio', label: tr('Ses', 'Audio'), icon: AudioLines},
    {id: 'transform', label: tr('Kadraj', 'Crop'), icon: Crop},
    {id: 'color', label: tr('Renk', 'Color'), icon: Palette},
    {id: 'text', label: tr('Metin', 'Text'), icon: Type},
    {id: 'watermark', label: tr('Filigran', 'Mark'), icon: Stamp, badge: hasActiveWatermark},
    {id: 'fx', label: tr('Hız/FX', 'FX'), icon: Gauge},
  ];

  const showContextStrip = Boolean(selectedContextLabel) && !isCompactLandscape && !isInspectorOpen;

  return (
    <div className="shrink-0 bg-[#08080A]">
      {showContextStrip && (
        <div className="no-scrollbar flex flex-nowrap items-center gap-1 overflow-x-auto border-b border-white/[0.07] bg-[#0E0E11] px-2 py-1">
          <span className="max-w-[96px] shrink-0 truncate rounded-md border border-white/[0.08] bg-[#16161B] px-2 py-1.5 text-[10.5px] font-bold text-white/85">
            {selectedContextLabel}
          </span>
          {onQuickSplit && (
            <button
              type="button"
              onClick={onQuickSplit}
              className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-md border border-white/[0.08] bg-[#141418] px-2.5 text-[11px] font-semibold text-white/85 transition-colors hover:border-[var(--accent)]/50 hover:text-white active:scale-95"
            >
              <Scissors className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>{tr('Böl', 'Split')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onSelectTab('transform')}
            className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-md border border-white/[0.08] bg-[#141418] px-2.5 text-[11px] font-semibold text-white/80 transition-colors hover:border-white/20 hover:text-white active:scale-95"
          >
            <Crop className="h-3.5 w-3.5" />
            <span>{tr('Kırp', 'Crop')}</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('fx')}
            className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-md border border-white/[0.08] bg-[#141418] px-2.5 text-[11px] font-semibold text-white/80 transition-colors hover:border-white/20 hover:text-white active:scale-95"
          >
            <Gauge className="h-3.5 w-3.5" />
            <span>{tr('Hız', 'Speed')}</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('audio')}
            className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-md border border-white/[0.08] bg-[#141418] px-2.5 text-[11px] font-semibold text-white/80 transition-colors hover:border-white/20 hover:text-white active:scale-95"
          >
            <AudioLines className="h-3.5 w-3.5" />
            <span>{tr('Ses', 'Audio')}</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('color')}
            className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-md border border-white/[0.08] bg-[#141418] px-2.5 text-[11px] font-semibold text-white/80 transition-colors hover:border-white/20 hover:text-white active:scale-95"
          >
            <Palette className="h-3.5 w-3.5" />
            <span>{tr('Renk', 'Color')}</span>
          </button>
          {onQuickDelete && (
            <button
              type="button"
              onClick={onQuickDelete}
              className="ml-auto flex min-h-[36px] shrink-0 items-center gap-1 rounded-md border border-rose-500/25 bg-rose-500/10 px-2.5 text-[11px] font-semibold text-rose-300 transition-colors hover:bg-rose-500/20 active:scale-95"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{tr('Sil', 'Delete')}</span>
            </button>
          )}
        </div>
      )}

      <nav
        className={`no-scrollbar flex items-center justify-between gap-0.5 overflow-x-auto bg-[#08080A] px-1.5 ${
          isPortraitMode ? 'pt-0.5 pb-[max(2px,var(--morph-safe-bottom))]' : 'py-0.5'
        }`}
      >
        {items.map((tab) => {
          const Icon = tab.icon;
          const isHighlighted = activeTab === tab.id && (!isPortraitMode || isInspectorOpen);
          return (
            <button
              key={tab.id}
              type="button"
              title={tab.label}
              aria-label={tab.label}
              onClick={() => onSelectTab(tab.id)}
              className={`group relative flex min-w-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-lg border px-1 transition-colors ${
                isCompactLandscape
                  ? 'min-h-[36px] py-1'
                  : 'min-h-[var(--ve-dock-h,46px)] py-1.5'
              } ${
                isHighlighted
                  ? 'border-[var(--accent)]/45 bg-[var(--accent)]/14 text-[var(--accent)]'
                  : 'border-transparent text-white/70 hover:bg-white/[0.05] hover:text-white/95'
              }`}
            >
              <Icon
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
