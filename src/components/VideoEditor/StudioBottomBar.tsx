import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  AudioLines,
  Crop,
  Film,
  Image as ImageIcon,
  Palette,
  Scissors,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Stamp,
  Type,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';

export type StudioBottomToolId =
  | 'edit'
  | 'split'
  | 'animation'
  | 'effects'
  | 'text'
  | 'audio'
  | 'color'
  | 'canvas'
  | 'cover'
  | 'extract'
  | 'watermark'
  | 'settings';

export type StudioSheetDetent = 'peek' | 'half';

export interface StudioBottomToolMeta {
  id: StudioBottomToolId;
  labelTr: string;
  labelEn: string;
  accent: string;
  isInstantAction?: boolean;
  icon: React.ComponentType<{className?: string; style?: React.CSSProperties}>;
}

export const STUDIO_BOTTOM_TOOLS: readonly StudioBottomToolMeta[] = [
  {id: 'edit', labelTr: 'Düzenle', labelEn: 'Edit', accent: '#F43F5E', icon: SlidersHorizontal},
  {
    id: 'split',
    labelTr: 'Böl',
    labelEn: 'Split',
    accent: '#FB7185',
    isInstantAction: true,
    icon: Scissors,
  },
  {id: 'animation', labelTr: 'Animasyon', labelEn: 'Animation', accent: '#A855F7', icon: Sparkles},
  {id: 'effects', labelTr: 'Efektler', labelEn: 'Effects', accent: '#A855F7', icon: Wand2},
  {id: 'text', labelTr: 'Metin', labelEn: 'Text', accent: '#C084FC', icon: Type},
  {id: 'audio', labelTr: 'Ses', labelEn: 'Audio', accent: '#34D399', icon: AudioLines},
  {id: 'color', labelTr: 'Renk', labelEn: 'Color', accent: '#A855F7', icon: Palette},
  {id: 'canvas', labelTr: 'Tuval', labelEn: 'Canvas', accent: '#2DD4BF', icon: Crop},
  {id: 'cover', labelTr: 'Kapak', labelEn: 'Cover', accent: '#FB7185', icon: ImageIcon},
  {id: 'extract', labelTr: 'Ayıkla', labelEn: 'Extract', accent: '#F43F5E', icon: VolumeX},
  {id: 'watermark', labelTr: 'Filigran', labelEn: 'Watermark', accent: '#FB923C', icon: Stamp},
  {id: 'settings', labelTr: 'Ayarlar', labelEn: 'Settings', accent: '#A855F7', icon: Settings},
] as const;

export interface StudioBottomBarProps {
  isTr: boolean;
  activeTool: StudioBottomToolId | null;
  isSheetOpen?: boolean;
  isCompactLandscape?: boolean;
  hasActiveWatermark?: boolean;
  fxClipCount?: number;
  badges?: Partial<Record<StudioBottomToolId, boolean | number>>;
  disabledTools?: Partial<Record<StudioBottomToolId, boolean>>;
  selectedContextLabel?: string | null;
  showWheelTrigger?: boolean;
  onOpenWheel?: () => void;
  onQuickSplit?: () => void;
  onSelectTool: (tool: StudioBottomToolId) => void;
  className?: string;
}

/**
 * CapCut-style persistent horizontally scrollable bottom tool bar matching Morph's dark studio theme.
 * Safe-area aware for Android nav bar / iOS home indicator and compatible with ArmadilloReelDock.
 */
export const StudioBottomBar: React.FC<StudioBottomBarProps> = React.memo(
  ({
    isTr,
    activeTool,
    isSheetOpen = false,
    isCompactLandscape = false,
    hasActiveWatermark = false,
    fxClipCount = 0,
    badges,
    disabledTools,
    selectedContextLabel = null,
    showWheelTrigger = false,
    onOpenWheel,
    onQuickSplit,
    onSelectTool,
    className = '',
  }) => {
    const tr = (trText: string, enText: string) => (isTr ? trText : enText);

    const handleToolClick = (tool: StudioBottomToolMeta) => {
      if (disabledTools?.[tool.id]) return;
      if (tool.id === 'split' && onQuickSplit) {
        onQuickSplit();
        return;
      }
      onSelectTool(tool.id);
    };

    const resolveBadge = (toolId: StudioBottomToolId): boolean | number | undefined => {
      if (badges && toolId in badges) return badges[toolId];
      if (toolId === 'watermark' && hasActiveWatermark) return true;
      if (toolId === 'effects' && fxClipCount > 0) return fxClipCount;
      return undefined;
    };

    return (
      <div
        className={`min-w-0 max-w-full shrink-0 overflow-hidden border-t border-white/10 bg-[#08080A] pb-[env(safe-area-inset-bottom)] ${className}`}
        style={{
          paddingBottom: 'max(4px, var(--morph-safe-bottom, env(safe-area-inset-bottom, 0px)))',
        }}
      >
        <div className="flex min-w-0 items-center">
          {/* Optional compact Armadillo quick-wheel trigger */}
          {showWheelTrigger && onOpenWheel && (
            <div className="flex shrink-0 items-center border-r border-white/10 pl-1.5 pr-1">
              <button
                type="button"
                onClick={onOpenWheel}
                title={tr('Hızlı Çark', 'Quick Wheel')}
                aria-label={tr('Hızlı Çark', 'Quick Wheel')}
                className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-[#F43F5E]/35 bg-[#121216]/90 text-[#FB7185] transition-transform hover:border-[#F43F5E]/60 hover:bg-[#F43F5E]/15 active:scale-90"
              >
                <Film className="h-[18px] w-[18px]" />
              </button>
            </div>
          )}

          {/* Horizontally scrollable primary tool strip */}
          <nav
            aria-label={tr('Video Düzenleyici Araç Çubuğu', 'Video Editor Toolbar')}
            className={`no-scrollbar morph-scroll-fade-x flex min-w-0 flex-1 flex-nowrap items-center gap-1 overflow-x-auto px-2 ${
              isCompactLandscape ? 'py-1' : 'pt-1.5 pb-1'
            }`}
          >
            {selectedContextLabel && !isCompactLandscape && (
              <span
                title={selectedContextLabel}
                className="mr-0.5 max-w-[78px] shrink-0 truncate rounded-lg border border-[#F43F5E]/30 bg-[#F43F5E]/12 px-2 py-1 text-[10px] font-bold text-[#FB7185]"
              >
                {selectedContextLabel}
              </span>
            )}

            {STUDIO_BOTTOM_TOOLS.map((tool) => {
              const Icon = tool.icon;
              const label = isTr ? tool.labelTr : tool.labelEn;
              const isDisabled = Boolean(disabledTools?.[tool.id]);
              const isHighlighted =
                !tool.isInstantAction && activeTool === tool.id && isSheetOpen;
              const badge = resolveBadge(tool.id);

              return (
                <button
                  key={tool.id}
                  type="button"
                  disabled={isDisabled}
                  title={label}
                  aria-label={label}
                  aria-pressed={isHighlighted}
                  onClick={() => handleToolClick(tool)}
                  className={`group relative flex shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-2 transition-colors ${
                    isCompactLandscape
                      ? 'min-h-[38px] min-w-[44px] py-1'
                      : 'min-h-[46px] min-w-[54px] py-1.5'
                  } ${
                    isDisabled
                      ? 'cursor-not-allowed border-transparent text-white/30 opacity-50'
                      : isHighlighted
                        ? 'border-[#A855F7]/50 bg-[#A855F7]/16 text-[#C084FC]'
                        : 'border-transparent text-white/75 hover:bg-white/[0.06] hover:text-white active:scale-95'
                  }`}
                >
                  <Icon
                    className={`shrink-0 transition-transform group-active:scale-90 ${
                      isCompactLandscape ? 'h-4 w-4' : 'h-[18px] w-[18px]'
                    }`}
                    style={
                      isHighlighted
                        ? {color: tool.accent}
                        : tool.isInstantAction && !isDisabled
                          ? {color: '#FB7185'}
                          : undefined
                    }
                  />

                  {!isCompactLandscape && (
                    <span className="max-w-[60px] truncate text-[10px] font-semibold leading-[1.25] tracking-tight">
                      {label}
                    </span>
                  )}

                  {/* Active bottom accent pill */}
                  {isHighlighted && !isCompactLandscape && (
                    <span
                      style={{backgroundColor: tool.accent}}
                      className="absolute bottom-0.5 h-[2px] w-4 rounded-full"
                    />
                  )}

                  {/* Numeric or dot badge */}
                  {typeof badge === 'number' && badge > 0 && (
                    <span className="font-mono-num absolute right-1 top-1 flex h-[15px] min-w-[15px] items-center justify-center rounded-full bg-[#A855F7] px-1 text-[9px] font-extrabold leading-none text-white shadow">
                      {badge > 99 ? '99+' : badge}
                    </span>
                  )}
                  {badge === true && !isHighlighted && (
                    <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#34D399]" />
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </div>
    );
  }
);

StudioBottomBar.displayName = 'StudioBottomBar';

export interface StudioBottomSheetProps {
  open: boolean;
  isTr: boolean;
  title: string;
  subtitle?: string | null;
  accentColor?: string;
  detent?: StudioSheetDetent;
  defaultDetent?: StudioSheetDetent;
  onDetentChange?: (detent: StudioSheetDetent) => void;
  onClose: () => void;
  headerRight?: React.ReactNode;
  /** Optional height offset in px if rendered as an overlay above the bottom bar (default: 0 for flex-stacked layouts) */
  bottomOffsetPx?: number;
  /** Extra bottom padding in px so sheet content never hides behind a fixed dock (e.g. ArmadilloReelDock) */
  bottomClearancePx?: number;
  /** Hide the sheet's own title header when the child inspector already renders its own sticky header */
  hideHeader?: boolean;
  zIndex?: number;
  children: React.ReactNode;
  className?: string;
}

const PEEK_DVH = 46;
const HALF_DVH = 68;
const MIN_DRAG_DVH = 18;
const MAX_DRAG_DVH = 78;

/**
 * Draggable 2-detent (peek ~34dvh / half ~52dvh) dark glass bottom sheet anchored above
 * the persistent bottom tool bar so the preview + timeline remain visible above it.
 */
export const StudioBottomSheet: React.FC<StudioBottomSheetProps> = ({
  open,
  isTr,
  title,
  subtitle = null,
  accentColor = '#A855F7',
  detent: controlledDetent,
  defaultDetent = 'peek',
  onDetentChange,
  onClose,
  headerRight,
  bottomOffsetPx,
  bottomClearancePx = 0,
  hideHeader = false,
  zIndex = 48,
  children,
  className = '',
}) => {
  const tr = (trText: string, enText: string) => (isTr ? trText : enText);
  const [internalDetent, setInternalDetent] = useState<StudioSheetDetent>(defaultDetent);
  const activeDetent = controlledDetent ?? internalDetent;

  const [dragHeightDvh, setDragHeightDvh] = useState<number | null>(null);
  const isDraggingRef = useRef(false);
  const dragMovedRef = useRef(false);
  const dragStartYRef = useRef(0);
  const dragStartDvhRef = useRef(PEEK_DVH);
  const dragStartTimeRef = useRef(0);

  const setDetent = useCallback(
    (next: StudioSheetDetent) => {
      if (controlledDetent === undefined) {
        setInternalDetent(next);
      }
      onDetentChange?.(next);
    },
    [controlledDetent, onDetentChange]
  );

  // Reset drag state whenever sheet opens/closes
  useEffect(() => {
    if (!open) {
      isDraggingRef.current = false;
      setDragHeightDvh(null);
    }
  }, [open]);

  // Escape key closes the sheet
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleDragPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();

    const target = e.currentTarget;
    const pointerId = e.pointerId;
    try {
      target.setPointerCapture(pointerId);
    } catch {
      // Ignore pointer capture errors on unsupported devices
    }

    isDraggingRef.current = true;
    dragMovedRef.current = false;
    dragStartYRef.current = e.clientY;
    dragStartDvhRef.current = activeDetent === 'half' ? HALF_DVH : PEEK_DVH;
    dragStartTimeRef.current = performance.now();
    setDragHeightDvh(dragStartDvhRef.current);
  };

  const handleDragPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    const dy = e.clientY - dragStartYRef.current;
    if (Math.abs(dy) > 4) {
      dragMovedRef.current = true;
    }
    const vh = Math.max(320, window.innerHeight || 667);
    const deltaDvh = (-dy / vh) * 100;
    const clamped = Math.max(MIN_DRAG_DVH, Math.min(MAX_DRAG_DVH, dragStartDvhRef.current + deltaDvh));
    setDragHeightDvh(clamped);
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;

    const target = e.currentTarget;
    try {
      if (target.hasPointerCapture?.(e.pointerId)) {
        target.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    const dy = e.clientY - dragStartYRef.current;
    const elapsedMs = Math.max(16, performance.now() - dragStartTimeRef.current);
    const velocityPxPerMs = dy / elapsedMs; // positive = downward swipe

    const finalDvh = dragHeightDvh ?? dragStartDvhRef.current;
    setDragHeightDvh(null);

    // Simple tap on the pill toggles peek <-> half
    if (!dragMovedRef.current) {
      setDetent(activeDetent === 'peek' ? 'half' : 'peek');
      return;
    }

    // Fast downward flick or dragged well below peek -> close
    if (
      (velocityPxPerMs > 0.55 && (activeDetent === 'peek' || dy > 110)) ||
      finalDvh < 22
    ) {
      onClose();
      return;
    }

    // Fast upward flick -> half
    if (velocityPxPerMs < -0.45) {
      setDetent('half');
      return;
    }

    // Snap by midpoint between peek (34) and half (52) -> 43
    const midpoint = (PEEK_DVH + HALF_DVH) / 2;
    setDetent(finalDvh >= midpoint ? 'half' : 'peek');
  };

  if (!open) return null;

  const targetHeightDvh =
    dragHeightDvh !== null ? dragHeightDvh : activeDetent === 'half' ? HALF_DVH : PEEK_DVH;

  const positionStyle: React.CSSProperties =
    typeof bottomOffsetPx === 'number'
      ? {
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: `${bottomOffsetPx}px`,
          zIndex,
        }
      : {
          position: 'relative',
          zIndex,
        };

  return (
    <section
      role="region"
      aria-label={title}
      style={{
        ...positionStyle,
        height: `${targetHeightDvh.toFixed(1)}dvh`,
        paddingBottom: bottomClearancePx > 0 ? `calc(${bottomClearancePx}px + var(--morph-safe-bottom, 0px))` : undefined,
        transition:
          dragHeightDvh !== null
            ? 'none'
            : 'height 220ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
      className={`flex w-full shrink-0 flex-col overflow-hidden rounded-t-3xl border-t border-white/[0.14] bg-[#0D0D10] shadow-[0_-14px_36px_rgba(0,0,0,0.82)] ${className}`}
    >
      {/* Top draggable pill handle */}
      <div
        role="button"
        tabIndex={0}
        aria-label={tr(
          activeDetent === 'half' ? 'Paneli küçült' : 'Paneli genişlet',
          activeDetent === 'half' ? 'Collapse sheet' : 'Expand sheet'
        )}
        onPointerDown={handleDragPointerDown}
        onPointerMove={handleDragPointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setDetent(activeDetent === 'peek' ? 'half' : 'peek');
          }
        }}
        className="flex shrink-0 cursor-grab touch-none select-none items-center justify-center pb-1.5 pt-2 active:cursor-grabbing"
      >
        <span className="h-1 w-11 rounded-full bg-white/30 transition-colors hover:bg-white/45" />
      </div>

      {/* Sheet Header (hidden when child inspector renders its own header to avoid double headers) */}
      {!hideHeader && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 px-3.5 pb-2 pt-0.5">
          <div className="flex min-w-0 items-center gap-2">
            <span
              style={{backgroundColor: accentColor}}
              className="h-2 w-2 shrink-0 rounded-full shadow-[0_0_8px_rgba(168,85,247,0.6)]"
            />
            <h3 className="truncate text-[13px] font-extrabold tracking-tight text-white">
              {title}
            </h3>
            {subtitle && (
              <span className="truncate rounded-md border border-white/10 bg-white/[0.05] px-1.5 py-0.5 text-[10px] font-semibold text-white/65">
                {subtitle}
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {headerRight}
            <button
              type="button"
              onClick={onClose}
              aria-label={tr('Kapat', 'Close')}
              title={tr('Kapat', 'Close')}
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-white/75 transition-colors hover:border-white/20 hover:bg-white/[0.1] hover:text-white active:scale-95"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Sheet Content: when hideHeader is true, let child inspector manage its own sticky header & inner scroll cleanly */}
      {hideHeader ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {children}
        </div>
      ) : (
        <div className="morph-nle-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2.5">
          {children}
        </div>
      )}
    </section>
  );
};
