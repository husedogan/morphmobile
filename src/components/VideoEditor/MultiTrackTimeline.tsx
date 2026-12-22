import React, {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {
  AlertTriangle,
  ArrowUpDown,
  AudioLines,
  BookmarkPlus,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Crosshair,
  Diamond,
  EyeOff,
  Film,
  FilePlus2,
  GripVertical,
  Layers,
  Lock,
  Magnet,
  Maximize2,
  Mic,
  MoreHorizontal,
  Move,
  Music,
  PictureInPicture2,
  Pin,
  Plus,
  RotateCcw,
  Scissors,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  Square,
  SquareSplitHorizontal,
  Stamp,
  Trash2,
  Type,
  Undo2,
  Unlock,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  DEFAULT_WATERMARK,
  MAX_FX_TRACK_ROW,
  NleProjectState,
  TimelineAudioClip,
  TimelineFxClip,
  TimelineShapeClip,
  TimelineTextClip,
  TimelineVideoClip,
  audioClipTimelineDuration,
  clipTimelineDuration,
  clipTimelineEnd,
  computeAttachedAudioRowMap,
  formatSecondsShort,
  formatSmpteTimecode,
  getClipMediaId,
  getClipTrackIndex,
  isClipPipOverlay,
} from '../../engine/videoTimelineEngine';
import {PRIMARY_MEDIA_ID} from '../../engine/mediaLibraryEngine';
import {
  FilmstripSourceDescriptor,
  computeVisibleClipFilmstripPlan,
  getCachedFilmstripFrame,
  getNearestCachedFilmstripFrame,
  requestFilmstripFrames,
  subscribeFilmstripUpdates,
} from '../../engine/filmstripEngine';
import {StudioTooltipBtn} from './StudioTooltipBtn';
import {
  EXP_TIMELINE_AUDIO_LAYOUTS,
  EXP_TIMELINE_WAVEFORM_STYLES,
  ExpTimelineAudioLayoutMode,
  ExpTimelineWaveformStyle,
  normalizeExpTimelineAudioLayoutMode,
  normalizeExpTimelineWaveformStyle,
} from '../../data/models';
import {TimelineAudioLayoutIcon} from './TimelineAudioLayoutIcon';
import {TimelineWaveformPreviewIcon, TimelineWaveformSvg} from './TimelineWaveformSvg';
import {
  CLIP_ANIM_COMBO_PRESETS,
  CLIP_ANIM_IN_PRESETS,
  CLIP_ANIM_OUT_PRESETS,
  VISUAL_FX_PRESETS,
} from '../../engine/previewEngine';

/** Custom-designed Detach Audio icon (video frame + split down-chevron + emerald waveform) */
const DetachAudioCustomIcon: React.FC<{className?: string}> = ({className = 'h-[20px] w-[20px]'}) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect
      x="4.5"
      y="3.2"
      width="15"
      height="6"
      rx="1.8"
      fill="#FB7185"
      fillOpacity="0.18"
      stroke="#FB7185"
      strokeWidth="1.65"
    />
    <path d="M11 5.1 13.7 6.2 11 7.3Z" fill="#FB7185" />
    <path
      d="M4 12h3.5M16.5 12H20"
      stroke="#FFFFFF"
      strokeOpacity="0.5"
      strokeWidth="1.4"
      strokeLinecap="round"
    />
    <path
      d="M10 11.1 12 13.1 14 11.1"
      stroke="#FFFFFF"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M6 17v2M9 15.7v4.6M12 14.8v6.4M15 15.7v4.6M18 17v2"
      stroke="#34D399"
      strokeWidth="1.85"
      strokeLinecap="round"
    />
  </svg>
);

/** Matching custom-designed Reattach Audio icon (up-chevron rejoining emerald waveform into video frame) */
const ReattachAudioCustomIcon: React.FC<{className?: string}> = ({
  className = 'h-[20px] w-[20px]',
}) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect
      x="4.5"
      y="3.2"
      width="15"
      height="6"
      rx="1.8"
      fill="#34D399"
      fillOpacity="0.16"
      stroke="#34D399"
      strokeWidth="1.65"
    />
    <path d="M11 5.1 13.7 6.2 11 7.3Z" fill="#34D399" />
    <path
      d="M10 13.2 12 11.1 14 13.2"
      stroke="#FFFFFF"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M6 17v2M9 15.7v4.6M12 14.8v6.4M15 15.7v4.6M18 17v2"
      stroke="#34D399"
      strokeWidth="1.85"
      strokeLinecap="round"
    />
  </svg>
);

/** Compact trim-left-at-playhead micro icon */
const CutLeftIcon: React.FC<{className?: string}> = ({className = 'h-3.5 w-3.5'}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <line x1="10" y1="3" x2="10" y2="21" />
    <path d="M10 6h8.5a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H10" />
    <path d="M6.5 9.5 3.5 12l3 2.5" />
    <path d="M3.5 12H7.5" />
  </svg>
);

/** Compact trim-right-at-playhead micro icon */
const CutRightIcon: React.FC<{className?: string}> = ({className = 'h-3.5 w-3.5'}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <line x1="14" y1="3" x2="14" y2="21" />
    <path d="M14 6H5.5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2H14" />
    <path d="M17.5 9.5 20.5 12l-3 2.5" />
    <path d="M20.5 12h-4" />
  </svg>
);

export type SelectedLayerType = 'video' | 'audio' | 'text' | 'watermark';
export type ActiveDragLaneHint = {
  kind: 'video' | 'text' | 'audio';
  row: number;
} | null;

export type TimelineDragMode =
  | 'playhead'
  | 'trim-left'
  | 'trim-right'
  | 'move-video'
  | 'move-text'
  | 'trim-text-left'
  | 'trim-text-right'
  | 'move-audio'
  | 'trim-audio-left'
  | 'trim-audio-right'
  | 'move-watermark'
  | 'trim-watermark-left'
  | 'trim-watermark-right';

type TimelineToolbarToolId =
  | 'split_cut'
  | 'delete'
  | 'free_timeline'
  | 'snap'
  | 'quick_menu'
  | 'row_switch'
  | 'duplicate'
  | 'ripple_delete'
  | 'freeze'
  | 'locate_playhead'
  | 'zoom_fit'
  | 'add_marker'
  | 'multi_select';

const ALL_TOOLBAR_TOOLS: TimelineToolbarToolId[] = [
  'split_cut',
  'delete',
  'free_timeline',
  'snap',
  'quick_menu',
  'row_switch',
  'duplicate',
  'ripple_delete',
  'freeze',
  'locate_playhead',
  'zoom_fit',
  'add_marker',
  'multi_select',
];

const FIXED_LEFT_TOOLBAR_TOOL: TimelineToolbarToolId = 'split_cut';

const DEFAULT_PINNED_TOOLBAR_TOOLS: TimelineToolbarToolId[] = [
  'split_cut',
  'delete',
  'free_timeline',
  'snap',
];

const DEFAULT_RIGHT_PINNED_TOOLBAR_TOOLS: TimelineToolbarToolId[] = [];

const TOOLBAR_PINNED_STORAGE_KEY = 'morph_nle_toolbar_pinned_v1';
const TOOLBAR_RIGHT_PINNED_STORAGE_KEY = 'morph_nle_toolbar_right_pinned_v1';
const QUICK_ADD_BAR_STORAGE_KEY = 'morph_nle_show_quick_add_v2';

function enforceFixedToolbarLayout(
  left: TimelineToolbarToolId[],
  right: TimelineToolbarToolId[]
): {left: TimelineToolbarToolId[]; right: TimelineToolbarToolId[]} {
  const cleanLeft = Array.from(
    new Set(
      left.filter(
        (id) => ALL_TOOLBAR_TOOLS.includes(id) && id !== FIXED_LEFT_TOOLBAR_TOOL
      )
    )
  );
  const nextLeft: TimelineToolbarToolId[] = [FIXED_LEFT_TOOLBAR_TOOL, ...cleanLeft];
  const leftSet = new Set(nextLeft);
  const nextRight = Array.from(
    new Set(right.filter((id) => ALL_TOOLBAR_TOOLS.includes(id) && !leftSet.has(id)))
  );
  return {left: nextLeft, right: nextRight};
}

function loadPinnedToolbarTools(): TimelineToolbarToolId[] {
  if (typeof window === 'undefined') return DEFAULT_PINNED_TOOLBAR_TOOLS;
  try {
    const raw = window.localStorage.getItem(TOOLBAR_PINNED_STORAGE_KEY);
    if (!raw) return DEFAULT_PINNED_TOOLBAR_TOOLS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_PINNED_TOOLBAR_TOOLS;
    const valid = parsed.filter((id): id is TimelineToolbarToolId =>
      ALL_TOOLBAR_TOOLS.includes(id as TimelineToolbarToolId)
    );
    const normalized = enforceFixedToolbarLayout(
      valid.length > 0 ? valid : DEFAULT_PINNED_TOOLBAR_TOOLS,
      []
    );
    return normalized.left;
  } catch {
    return DEFAULT_PINNED_TOOLBAR_TOOLS;
  }
}

function loadRightPinnedToolbarTools(leftPinned: TimelineToolbarToolId[]): TimelineToolbarToolId[] {
  if (typeof window === 'undefined') return DEFAULT_RIGHT_PINNED_TOOLBAR_TOOLS;
  try {
    const raw = window.localStorage.getItem(TOOLBAR_RIGHT_PINNED_STORAGE_KEY);
    if (!raw) return DEFAULT_RIGHT_PINNED_TOOLBAR_TOOLS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_RIGHT_PINNED_TOOLBAR_TOOLS;
    const valid = parsed.filter((id): id is TimelineToolbarToolId =>
      ALL_TOOLBAR_TOOLS.includes(id as TimelineToolbarToolId)
    );
    return enforceFixedToolbarLayout(leftPinned, valid).right;
  } catch {
    return DEFAULT_RIGHT_PINNED_TOOLBAR_TOOLS;
  }
}

function loadShowQuickAddBar(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(QUICK_ADD_BAR_STORAGE_KEY);
    if (raw === null) return false;
    return raw === 'true';
  } catch {
    return false;
  }
}

interface MultiTrackTimelineProps {
  isTr: boolean;
  project: NleProjectState;
  playhead: number;
  totalTimelineDur: number;
  canvasDuration: number;
  sourceDuration: number;
  timelineZoom: number;
  selectedLayerType: SelectedLayerType;
  activeDragLaneHint: ActiveDragLaneHint;
  selectedClip: TimelineVideoClip | undefined;
  selectedTextId: string | null;
  selectedAudioId: string | null;
  fxClips?: TimelineFxClip[];
  selectedFxClipId?: string | null;
  onSelectFxClip?: (fxId: string) => void;
  onMoveFxClip?: (fxId: string, targetStartSec: number, targetRow?: number) => void;
  onTrimFxClip?: (fxId: string, side: 'left' | 'right', targetSec: number) => void;
  onCommitFxDrag?: () => void;
  onDeleteFxClip?: (fxId: string) => void;
  onResizeClipAnimDuration?: (
    clipId: string,
    kind: 'in' | 'out',
    nextDurSec: number,
    commit?: boolean
  ) => void;
  onOpenClipAnimation?: (clipId: string) => void;
  thumbnails: string[];
  mediaSources?: Map<string, FilmstripSourceDescriptor>;
  waveformBars: number[];
  waveformStatus?: 'loading' | 'ready' | 'silent';
  isPortraitMode?: boolean;
  isCompactLandscape?: boolean;
  landscapeTimelineState?: 'compact' | 'expanded' | 'collapsed';
  onSetLandscapeTimelineState?: (state: 'compact' | 'expanded' | 'collapsed') => void;
  isInspectorOpen?: boolean;
  isExpandedWheelMode?: boolean;
  freeTimelineMode?: boolean;
  snapGuideTime: number | null;
  trackVisibility: {t1: boolean; v1: boolean; v2: boolean; a1: boolean; a2: boolean; w1: boolean};
  timelineScrollRef: React.RefObject<HTMLDivElement | null>;
  timelineTrackRef: React.RefObject<HTMLDivElement | null>;
  onSelectClip: (clipId: string) => void;
  onSelectTextClip: (textId: string, openInspector?: boolean) => void;
  onSelectAudioClip: (audioId: string) => void;
  onSelectWatermark: () => void;
  onOpenItemPopup: (type: 'video' | 'audio' | 'text', id: string) => void;
  onOpenSeamTransition: (type: 'video' | 'audio' | 'text', id: string) => void;
  onQuickAddText: (targetRow?: number) => void;
  onQuickAddAudio: (targetRow?: number) => void;
  onOpenWatermarkTab: () => void;
  onImportVideos: (targetTrack: number) => void;
  extraTrackRows?: {audio: number; text: number; pip: number};
  onAddTrackRow?: (kind: 'audio' | 'text' | 'pip') => void;
  onRemoveEmptyTrackRow?: (kind: 'audio' | 'text' | 'pip', rowIdx?: number) => void;
  onToggleSelectedLayerRow: () => void;
  onOpenFxOrColor: (tab: 'color' | 'fx') => void;
  skipLookDeleteConfirm?: boolean;
  onClearActiveLookOrFx?: () => void;
  onStartTimelineDrag: (
    e: React.PointerEvent,
    mode: TimelineDragMode,
    targetId?: string
  ) => void;
  onTouchStart: (e: React.TouchEvent<HTMLDivElement>) => void;
  onTouchMove: (e: React.TouchEvent<HTMLDivElement>) => void;
  onTouchEnd: (e: React.TouchEvent<HTMLDivElement>) => void;
  onSplit: () => void;
  onCutSide: (side: 'left' | 'right') => void;
  onDeleteKeepGap: () => void;
  onRippleDelete: () => void;
  onDuplicate: () => void;
  onFreezeFrame: () => void;
  onToggleFreeTimelineMode?: () => void;
  sideHandleTrimMode?: boolean;
  onToggleSideHandleTrimMode?: () => void;
  onToggleSnap: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onLocatePlayhead: () => void;
  detachPromptClipId?: string | null;
  onDetachPromptAudio?: (clipId: string) => void;
  onReattachDetachedAudio?: (audioId: string) => void;
  expTimelineAudioLayoutEnabled?: boolean;
  expTimelineAudioLayoutMode?: ExpTimelineAudioLayoutMode;
  onChangeTimelineAudioLayoutMode?: (mode: ExpTimelineAudioLayoutMode) => void;
  expTimelineWaveformStyleEnabled?: boolean;
  expTimelineWaveformStyle?: ExpTimelineWaveformStyle;
  onChangeTimelineWaveformStyle?: (style: ExpTimelineWaveformStyle) => void;
  compactTimeline?: boolean;
  // VE-07..VE-18 Pro NLE Timeline Props
  selectedClipIds?: string[];
  multiSelectMode?: boolean;
  onToggleMultiSelectMode?: () => void;
  onToggleClipMultiSelect?: (clipId: string) => void;
  onToggleTrackLock?: (trackKey: string) => void;
  onToggleTrackSolo?: (trackKey: string) => void;
  onMoveKeyframe?: (clipId: string, kfId: string, newOffsetSec: number, commit?: boolean) => void;
  onJumpKeyframe?: (dir: -1 | 1) => void;
  onSeekToTime?: (sec: number) => void;
  onAddMarkerAtPlayhead?: () => void;
  selectedShapeId?: string | null;
  onSelectShape?: (shapeId: string) => void;
  onMoveShapeClip?: (shapeId: string, nextStartSec: number, commit?: boolean) => void;
  onDeleteShapeClip?: (shapeId: string) => void;
  inOutRange?: {enabled: boolean; startSec: number; endSec: number};
  onZoomToFit?: () => void;
}

/**
 * Full-width Morph Multi-Track NLE Timeline:
 * - Zero left sidebar rail: every track spans 100% edge-to-edge with crisp inner-left card type icons
 * - Zero double scrollbars: single clean horizontal+vertical scroll container with hidden native scrollbar
 * - Decoupled canvasDuration: shrinking a clip NEVER collapses the ruler or traps the clip
 * - Independent 2D drag (left/right + up/down row swap), trim, split, duplicate, delete & cut-seam transitions
 *   across Video (V1/V2), Text (T1/T2), Watermark (W1), and Audio (A1/A2)
 */
const MultiTrackTimelineInner: React.FC<MultiTrackTimelineProps> = ({
  isTr,
  project,
  playhead,
  totalTimelineDur,
  canvasDuration,
  sourceDuration,
  timelineZoom,
  selectedLayerType,
  activeDragLaneHint,
  selectedClip,
  selectedTextId,
  selectedAudioId,
  fxClips,
  selectedFxClipId = null,
  onSelectFxClip,
  onMoveFxClip,
  onTrimFxClip,
  onCommitFxDrag,
  onDeleteFxClip,
  onResizeClipAnimDuration,
  onOpenClipAnimation,
  thumbnails,
  mediaSources,
  waveformBars,
  waveformStatus = 'ready',
  isPortraitMode = false,
  isCompactLandscape = false,
  landscapeTimelineState = 'compact',
  onSetLandscapeTimelineState,
  isInspectorOpen = false,
  isExpandedWheelMode = false,
  freeTimelineMode = false,
  snapGuideTime,
  trackVisibility,
  timelineScrollRef,
  timelineTrackRef,
  onSelectClip,
  onSelectTextClip,
  onSelectAudioClip,
  onSelectWatermark,
  onOpenItemPopup,
  onOpenSeamTransition,
  onQuickAddText,
  onQuickAddAudio,
  onOpenWatermarkTab,
  onImportVideos,
  extraTrackRows = {audio: 0, text: 0, pip: 0},
  onAddTrackRow,
  onRemoveEmptyTrackRow,
  onToggleSelectedLayerRow,
  onOpenFxOrColor,
  skipLookDeleteConfirm = false,
  onClearActiveLookOrFx,
  onStartTimelineDrag,
  onTouchStart,
  onTouchMove,
  onTouchEnd,
  onSplit,
  onCutSide,
  onDeleteKeepGap,
  onRippleDelete,
  onDuplicate,
  onFreezeFrame,
  onToggleFreeTimelineMode,
  sideHandleTrimMode = false,
  onToggleSideHandleTrimMode,
  onToggleSnap,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onLocatePlayhead,
  detachPromptClipId,
  onDetachPromptAudio,
  onReattachDetachedAudio,
  expTimelineAudioLayoutEnabled = false,
  expTimelineAudioLayoutMode = 'paired',
  onChangeTimelineAudioLayoutMode,
  expTimelineWaveformStyleEnabled = false,
  expTimelineWaveformStyle = 'mountain',
  onChangeTimelineWaveformStyle,
  compactTimeline = false,
  selectedClipIds = [],
  multiSelectMode = false,
  onToggleMultiSelectMode,
  onToggleClipMultiSelect,
  onToggleTrackLock,
  onToggleTrackSolo,
  onMoveKeyframe,
  onJumpKeyframe,
  onSeekToTime,
  onAddMarkerAtPlayhead,
  selectedShapeId = null,
  onSelectShape,
  onMoveShapeClip,
  onDeleteShapeClip,
  inOutRange,
  onZoomToFit,
}) => {
  const isDenseTracks = isCompactLandscape || compactTimeline;
  const tr = (t: string, e: string) => (isTr ? t : e);
  const lockedSet = React.useMemo(
    () =>
      new Set<string>(
        Object.entries(project.lockedTracks ?? {})
          .filter(([, v]) => Boolean(v))
          .map(([k]) => k)
      ),
    [project.lockedTracks]
  );
  const soloSet = React.useMemo(
    () =>
      new Set<string>(
        Object.entries(project.soloTracks ?? {})
          .filter(([, v]) => Boolean(v))
          .map(([k]) => k)
      ),
    [project.soloTracks]
  );
  const selectedClipIdSet = React.useMemo(() => new Set(selectedClipIds), [selectedClipIds]);
  const renderLaneLockSolo = (trackKey: string, label: string, toneClass: string) => {
    const isLocked = lockedSet.has(trackKey);
    const isSolo = soloSet.has(trackKey);
    return (
      <div className="pointer-events-none absolute inset-0 z-[5] flex items-center">
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="pointer-events-auto sticky left-1 inline-flex w-fit items-center gap-0.5 rounded bg-black/65 px-1 py-[1px] backdrop-blur-xs"
        >
          <span className={`text-[8px] font-black tracking-wider ${toneClass}`}>{label}</span>
          {onToggleTrackLock && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onToggleTrackLock(trackKey);
              }}
              title={isLocked ? tr(`${label} Kilidini Aç`, `Unlock ${label}`) : tr(`${label} Kilitle`, `Lock ${label}`)}
              aria-label={isLocked ? tr(`${label} Kilidini Aç`, `Unlock ${label}`) : tr(`${label} Kilitle`, `Lock ${label}`)}
              className={`flex h-3.5 w-3.5 items-center justify-center rounded transition-colors ${
                isLocked ? 'bg-amber-500/30 text-amber-300' : 'text-white/40 hover:text-white/85'
              }`}
            >
              {isLocked ? <Lock className="h-2.5 w-2.5" /> : <Unlock className="h-2.5 w-2.5" />}
            </button>
          )}
          {onToggleTrackSolo && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onToggleTrackSolo(trackKey);
              }}
              title={isSolo ? tr(`${label} Solo Kapat`, `Unsolo ${label}`) : tr(`${label} Solo`, `Solo ${label}`)}
              aria-label={isSolo ? tr(`${label} Solo Kapat`, `Unsolo ${label}`) : tr(`${label} Solo`, `Solo ${label}`)}
              className={`flex h-3.5 w-3.5 items-center justify-center rounded text-[7.5px] font-black leading-none transition-colors ${
                isSolo ? 'bg-emerald-500/35 text-emerald-300' : 'text-white/40 hover:text-white/85'
              }`}
            >
              S
            </button>
          )}
        </div>
      </div>
    );
  };
  const startKeyframeDiamondDrag = (
    e: React.PointerEvent,
    clip: TimelineVideoClip,
    kfId: string,
    initOffsetSec: number,
    clipDur: number,
    clipWidthPx: number
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    e.preventDefault();
    const pointerId = e.pointerId;
    const startX = e.clientX;
    const safePx = Math.max(24, clipWidthPx);
    let latestSec = initOffsetSec;
    let moved = false;
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const dx = ev.clientX - startX;
      if (Math.abs(dx) > 3) moved = true;
      if (!moved) return;
      const deltaSec = (dx / safePx) * clipDur;
      latestSec = Math.round(Math.max(0, Math.min(clipDur, initOffsetSec + deltaSec)) * 100) / 100;
      onMoveKeyframe?.(clip.id, kfId, latestSec, false);
    };
    const cleanupKf = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
    const onCancel = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      cleanupKf();
      if (moved) {
        onMoveKeyframe?.(clip.id, kfId, initOffsetSec, false);
      }
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      cleanupKf();
      if (moved) {
        onMoveKeyframe?.(clip.id, kfId, latestSec, true);
      } else {
        onSelectClip(clip.id);
        onSeekToTime?.(clip.timelineStart + initOffsetSec);
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  };
  const startShapeClipDrag = (e: React.PointerEvent, shape: TimelineShapeClip) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    const trackEl = timelineTrackRef.current;
    if (!trackEl) return;
    const pointerId = e.pointerId;
    const startX = e.clientX;
    const trackW = Math.max(120, trackEl.getBoundingClientRect().width);
    const initStart = shape.timelineStart;
    let latestStart = initStart;
    let moved = false;
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const dx = ev.clientX - startX;
      if (Math.abs(dx) > 3) moved = true;
      if (!moved) return;
      const deltaSec = (dx / trackW) * safeCanvasDur;
      latestStart = Math.max(0, Math.round((initStart + deltaSec) * 100) / 100);
      onMoveShapeClip?.(shape.id, latestStart, false);
    };
    const cleanupShape = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
    const onCancel = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      cleanupShape();
      if (moved) {
        onMoveShapeClip?.(shape.id, initStart, false);
      }
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      cleanupShape();
      if (moved) {
        onMoveShapeClip?.(shape.id, latestStart, true);
      } else {
        onSelectShape?.(shape.id);
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  };
  const activeAudioLayoutMode: ExpTimelineAudioLayoutMode = expTimelineAudioLayoutEnabled
    ? normalizeExpTimelineAudioLayoutMode(expTimelineAudioLayoutMode)
    : 'classic';
  const activeWaveformStyle: ExpTimelineWaveformStyle = normalizeExpTimelineWaveformStyle(
    expTimelineWaveformStyle
  );
  const bondedWaveformStyle: ExpTimelineWaveformStyle = expTimelineWaveformStyleEnabled
    ? activeWaveformStyle
    : 'mountain';
  const trackWaveformStyle: ExpTimelineWaveformStyle = expTimelineWaveformStyleEnabled
    ? activeWaveformStyle
    : 'bars';
  const [expandedAttachedRows, setExpandedAttachedRows] = useState<Record<number, boolean>>({});
  const toggleAttachedRowExpanded = (trackIdx: number) =>
    setExpandedAttachedRows((prev) => ({...prev, [trackIdx]: !prev[trackIdx]}));
  const [cutMenuAnchor, setCutMenuAnchor] = useState<{top: number; left: number} | null>(null);
  const cutMenuRef = useRef<HTMLDivElement | null>(null);
  const fxDragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      fxDragCleanupRef.current?.();
      fxDragCleanupRef.current = null;
    };
  }, []);

  // Quick-Add & Add-Row Popup state (anchored to toolbar + button)
  const [fabAnchor, setFabAnchor] = useState<{bottom?: number; top?: number; right: number} | null>(
    null
  );
  const fabMenuRef = useRef<HTMLDivElement | null>(null);
  const fabTriggerRef = useRef<HTMLButtonElement | null>(null);

  // Windows 11-style Show Hidden Icons (^) overflow tray + live Customize/Edit mode (Left + Right Upper Bar)
  const [pinnedTools, setPinnedTools] = useState<TimelineToolbarToolId[]>(loadPinnedToolbarTools);
  const [rightPinnedTools, setRightPinnedTools] = useState<TimelineToolbarToolId[]>(() =>
    loadRightPinnedToolbarTools(loadPinnedToolbarTools())
  );
  const [toolbarUndoStack, setToolbarUndoStack] = useState<
    Array<{left: TimelineToolbarToolId[]; right: TimelineToolbarToolId[]}>
  >([]);
  const [pendingHideDeleteConfirm, setPendingHideDeleteConfirm] = useState(false);
  const [toolbarDrag, setToolbarDrag] = useState<{
    id: TimelineToolbarToolId;
    sourceZone: 'left' | 'right' | 'hidden';
    pointerY: number;
    overZone: 'left' | 'right' | 'hidden';
    overTargetId: TimelineToolbarToolId | null;
    insertAfter: boolean;
  } | null>(null);
  const toolbarDragRef = useRef<typeof toolbarDrag>(null);
  toolbarDragRef.current = toolbarDrag;
  const editListRef = useRef<HTMLDivElement | null>(null);
  const [showQuickAddBar, setShowQuickAddBar] = useState<boolean>(loadShowQuickAddBar);
  const [trayAnchor, setTrayAnchor] = useState<{bottom: number; left: number} | null>(null);
  const [trayEditMode, setTrayEditMode] = useState(false);
  const trayRef = useRef<HTMLDivElement | null>(null);
  const trayTriggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(TOOLBAR_PINNED_STORAGE_KEY, JSON.stringify(pinnedTools));
    } catch {
      // ignore storage quota / private mode
    }
  }, [pinnedTools]);

  useEffect(() => {
    try {
      window.localStorage.setItem(TOOLBAR_RIGHT_PINNED_STORAGE_KEY, JSON.stringify(rightPinnedTools));
    } catch {
      // ignore storage quota / private mode
    }
  }, [rightPinnedTools]);

  useEffect(() => {
    try {
      window.localStorage.setItem(QUICK_ADD_BAR_STORAGE_KEY, showQuickAddBar ? 'true' : 'false');
    } catch {
      // ignore storage quota / private mode
    }
  }, [showQuickAddBar]);

  useEffect(() => {
    if (!trayAnchor) return;
    const onPointerDown = (ev: PointerEvent) => {
      const target = ev.target as Node;
      if (trayRef.current?.contains(target) || trayTriggerRef.current?.contains(target)) return;
      setTrayAnchor(null);
      setTrayEditMode(false);
      setPendingHideDeleteConfirm(false);
      setToolbarDrag(null);
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setTrayAnchor(null);
        setTrayEditMode(false);
        setPendingHideDeleteConfirm(false);
        setToolbarDrag(null);
      }
    };
    const onResize = () => {
      setTrayAnchor(null);
      setTrayEditMode(false);
      setPendingHideDeleteConfirm(false);
      setToolbarDrag(null);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
  }, [trayAnchor]);

  const getSafeTopHeaderPx = () => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return 64;
    const raw = getComputedStyle(document.documentElement).getPropertyValue('--morph-safe-top');
    const safeTop = Number.parseFloat(raw) || 0;
    return Math.max(64, Math.ceil(safeTop) + 56);
  };

  const toggleHiddenTray = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setCutMenuAnchor(null);
    if (trayAnchor) {
      setTrayAnchor(null);
      setTrayEditMode(false);
      setPendingHideDeleteConfirm(false);
      setToolbarDrag(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const trayWidth = 224;
    const left = Math.max(8, Math.min(vw - trayWidth - 8, rect.left + rect.width / 2 - trayWidth / 2));
    const maxBottom = Math.max(12, vh - getSafeTopHeaderPx() - 160);
    const bottom = Math.min(maxBottom, Math.max(12, vh - rect.top + 8));
    setTrayAnchor({bottom, left});
  };

  const commitToolbarLayout = (
    nextLeftRaw: TimelineToolbarToolId[],
    nextRightRaw: TimelineToolbarToolId[]
  ) => {
    const normalized = enforceFixedToolbarLayout(nextLeftRaw, nextRightRaw);
    const sameLeft =
      normalized.left.length === pinnedTools.length &&
      normalized.left.every((id, i) => id === pinnedTools[i]);
    const sameRight =
      normalized.right.length === rightPinnedTools.length &&
      normalized.right.every((id, i) => id === rightPinnedTools[i]);
    if (sameLeft && sameRight) return;
    setToolbarUndoStack((prev) => [...prev.slice(-19), {left: pinnedTools, right: rightPinnedTools}]);
    setPinnedTools(normalized.left);
    setRightPinnedTools(normalized.right);
  };

  const undoToolbarLayout = () => {
    setPendingHideDeleteConfirm(false);
    setToolbarUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      const normalized = enforceFixedToolbarLayout(last.left, last.right);
      setPinnedTools(normalized.left);
      setRightPinnedTools(normalized.right);
      return prev.slice(0, -1);
    });
  };

  const pinToolToZone = (
    id: TimelineToolbarToolId,
    zone: 'left' | 'right' | 'hidden',
    opts?: {bypassDeleteWarning?: boolean}
  ) => {
    if (id === FIXED_LEFT_TOOLBAR_TOOL) return;
    if (zone === 'hidden' && id === 'delete' && !opts?.bypassDeleteWarning) {
      setPendingHideDeleteConfirm(true);
      editListRef.current?.scrollTo({top: 0, behavior: 'smooth'});
      return;
    }
    if (id === 'delete' && zone !== 'hidden') {
      setPendingHideDeleteConfirm(false);
    }
    if (zone === 'left') {
      const nextRight = rightPinnedTools.filter((item) => item !== id);
      const nextLeft = pinnedTools.includes(id) ? pinnedTools : [...pinnedTools, id];
      commitToolbarLayout(nextLeft, nextRight);
    } else if (zone === 'right') {
      const nextLeft = pinnedTools.filter((item) => item !== id);
      const nextRight = rightPinnedTools.includes(id) ? rightPinnedTools : [...rightPinnedTools, id];
      commitToolbarLayout(nextLeft, nextRight);
    } else {
      const nextLeft = pinnedTools.filter((item) => item !== id);
      const nextRight = rightPinnedTools.filter((item) => item !== id);
      commitToolbarLayout(nextLeft, nextRight);
    }
  };

  const startToolbarDrag = (
    e: React.PointerEvent,
    id: TimelineToolbarToolId,
    sourceZone: 'left' | 'right' | 'hidden'
  ) => {
    if (id === FIXED_LEFT_TOOLBAR_TOOL) return;
    e.preventDefault();
    e.stopPropagation();
    const initial = {
      id,
      sourceZone,
      pointerY: e.clientY,
      overZone: sourceZone,
      overTargetId: id,
      insertAfter: false,
    };
    toolbarDragRef.current = initial;
    setToolbarDrag(initial);

    const handleMove = (ev: PointerEvent) => {
      const container = editListRef.current;
      if (!container) return;
      const cRect = container.getBoundingClientRect();
      if (ev.clientY < cRect.top + 28) {
        container.scrollTop = Math.max(0, container.scrollTop - 10);
      } else if (ev.clientY > cRect.bottom - 28) {
        container.scrollTop += 10;
      }

      const zoneEls = Array.from(container.querySelectorAll<HTMLElement>('[data-toolbar-zone]'));
      let overZone: 'left' | 'right' | 'hidden' = toolbarDragRef.current?.overZone ?? sourceZone;
      let bestZoneDist = Number.POSITIVE_INFINITY;
      for (const zEl of zoneEls) {
        const zName = zEl.dataset.toolbarZone as 'left' | 'right' | 'hidden' | undefined;
        if (!zName) continue;
        const r = zEl.getBoundingClientRect();
        if (ev.clientY >= r.top && ev.clientY <= r.bottom) {
          overZone = zName;
          bestZoneDist = 0;
          break;
        }
        const dist = ev.clientY < r.top ? r.top - ev.clientY : ev.clientY - r.bottom;
        if (dist < bestZoneDist) {
          bestZoneDist = dist;
          overZone = zName;
        }
      }

      const rowEls = Array.from(
        container.querySelectorAll<HTMLElement>(`[data-toolbar-row-zone="${overZone}"]`)
      );
      let overTargetId: TimelineToolbarToolId | null = null;
      let insertAfter = true;
      let bestRowDist = Number.POSITIVE_INFINITY;
      for (const rEl of rowEls) {
        const rowId = rEl.dataset.toolbarRowId as TimelineToolbarToolId | undefined;
        if (!rowId) continue;
        const r = rEl.getBoundingClientRect();
        const mid = r.top + r.height / 2;
        const dist = Math.abs(ev.clientY - mid);
        if (dist < bestRowDist) {
          bestRowDist = dist;
          overTargetId = rowId;
          insertAfter = ev.clientY >= mid;
        }
      }
      if (overZone === 'left' && overTargetId === FIXED_LEFT_TOOLBAR_TOOL) {
        insertAfter = true;
      }

      const nextState = {
        id,
        sourceZone,
        pointerY: ev.clientY,
        overZone,
        overTargetId,
        insertAfter,
      };
      toolbarDragRef.current = nextState;
      setToolbarDrag(nextState);
    };

    const cleanupDragListeners = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleCancel);
      window.removeEventListener('blur', handleCancel);
    };

    const handleCancel = () => {
      cleanupDragListeners();
      toolbarDragRef.current = null;
      setToolbarDrag(null);
    };

    const handleUp = () => {
      cleanupDragListeners();
      const finalDrag = toolbarDragRef.current;
      toolbarDragRef.current = null;
      setToolbarDrag(null);
      if (!finalDrag) return;

      const {overZone, overTargetId, insertAfter} = finalDrag;
      if (overZone === 'hidden') {
        if (finalDrag.sourceZone !== 'hidden') {
          pinToolToZone(finalDrag.id, 'hidden');
        }
        return;
      }

      const baseLeft = pinnedTools.filter((item) => item !== finalDrag.id);
      const baseRight = rightPinnedTools.filter((item) => item !== finalDrag.id);
      const targetList = overZone === 'left' ? [...baseLeft] : [...baseRight];

      let insertIdx = targetList.length;
      if (overTargetId && overTargetId !== finalDrag.id) {
        const tIdx = targetList.indexOf(overTargetId);
        if (tIdx !== -1) {
          insertIdx = insertAfter ? tIdx + 1 : tIdx;
        }
      }
      if (overZone === 'left') {
        insertIdx = Math.max(1, insertIdx);
      }
      targetList.splice(insertIdx, 0, finalDrag.id);

      if (overZone === 'left') {
        commitToolbarLayout(targetList, baseRight);
      } else {
        commitToolbarLayout(baseLeft, targetList);
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleCancel);
    window.addEventListener('blur', handleCancel);
  };

  useEffect(() => {
    if (!cutMenuAnchor) return;
    const onPointerDown = (ev: PointerEvent) => {
      if (cutMenuRef.current?.contains(ev.target as Node)) return;
      setCutMenuAnchor(null);
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setCutMenuAnchor(null);
    };
    const onScrollOrResize = () => setCutMenuAnchor(null);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [cutMenuAnchor]);

  const openCutMenuFromButton = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setTrayAnchor(null);
    setTrayEditMode(false);
    if (cutMenuAnchor) {
      setCutMenuAnchor(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
    const menuWidth = Math.min(vw - 16, 336);
    const left = Math.max(8, Math.min(vw - menuWidth - 8, rect.left + rect.width / 2 - menuWidth / 2));
    const top = Math.max(getSafeTopHeaderPx(), rect.top - 56);
    setCutMenuAnchor({top, left});
  };

  useEffect(() => {
    if (!fabAnchor) return;
    const onPointerDown = (ev: PointerEvent) => {
      const target = ev.target as Node;
      if (fabMenuRef.current?.contains(target) || fabTriggerRef.current?.contains(target)) return;
      setFabAnchor(null);
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setFabAnchor(null);
    };
    const onResize = () => setFabAnchor(null);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
  }, [fabAnchor]);

  const toggleFloatingAddPopup = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setCutMenuAnchor(null);
    setTrayAnchor(null);
    setTrayEditMode(false);
    if (fabAnchor) {
      setFabAnchor(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const right = Math.max(8, Math.min(vw - 272, vw - rect.right));
    const safeTopHeader = getSafeTopHeaderPx();
    if (rect.top >= safeTopHeader + 160) {
      const maxBottom = Math.max(12, vh - safeTopHeader - 160);
      setFabAnchor({bottom: Math.min(maxBottom, Math.max(12, vh - rect.top + 8)), right});
    } else {
      setFabAnchor({top: Math.max(safeTopHeader, Math.min(vh - 210, rect.bottom + 8)), right});
    }
  };

  // Follow the real content; a hard 4s floor on a 1s clip would waste 3/4 of the ruler width.
  const safeCanvasDur = Math.max(0.5, canvasDuration, totalTimelineDur);
  const safeSourceDur = Math.max(0.2, sourceDuration || totalTimelineDur || 10);
  const playheadPct = Math.min(100, Math.max(0, (playhead / safeCanvasDur) * 100));

  const v1Clips = React.useMemo(
    () =>
      project.videoClips
        .filter((c) => getClipTrackIndex(c) === 0)
        .sort((a, b) => a.timelineStart - b.timelineStart),
    [project.videoClips]
  );
  const allPipClips = React.useMemo(
    () => project.videoClips.filter((c) => getClipTrackIndex(c) >= 1),
    [project.videoClips]
  );

  const independentAudios = React.useMemo(
    () => project.audioClips.filter((a) => a.kind !== 'original'),
    [project.audioClips]
  );

  // Dynamic Row Counts (V2..V5, T1..T6, A1..A6)
  const maxUsedPipRow = allPipClips.reduce((m, c) => Math.max(m, getClipTrackIndex(c)), 0);
  const pipRowCount = Math.min(
    4,
    Math.max(
      maxUsedPipRow,
      extraTrackRows.pip,
      activeDragLaneHint?.kind === 'video' ? activeDragLaneHint.row : 0
    )
  );

  const maxUsedTextRow =
    project.textClips.length > 0
      ? project.textClips.reduce((m, t) => Math.max(m, t.trackRow ?? 0), 0)
      : -1;
  const textRowCount = Math.min(
    6,
    Math.max(
      maxUsedTextRow + 1,
      extraTrackRows.text,
      activeDragLaneHint?.kind === 'text' ? activeDragLaneHint.row + 1 : 0
    )
  );

  // Attached original audio segments from ALL video tracks (V1..V5) that haven't been detached yet.
  // Shared helper guarantees exact row parity between timeline rendering and empty-row deletion.
  const {attachedOrigClips, byRow: attachedOrigByAudioRow} = computeAttachedAudioRowMap(
    project.videoClips,
    independentAudios
  );

  // Group attached original audio clips directly by their owning video track index (0=V1, 1=V2, ...)
  // for paired (V1->A1 / V2->A2) and on-demand experimental layouts.
  const attachedOrigByVideoTrack: Record<number, TimelineVideoClip[]> = {};
  for (const clip of attachedOrigClips) {
    const vIdx = getClipTrackIndex(clip);
    if (!attachedOrigByVideoTrack[vIdx]) attachedOrigByVideoTrack[vIdx] = [];
    attachedOrigByVideoTrack[vIdx].push(clip);
  }
  const isAttachedHandledByVideoLanes =
    activeAudioLayoutMode === 'paired' || activeAudioLayoutMode === 'embedded';
  const isVideoTrackAudioEmbedded = (trackIdx: number): boolean => {
    if (activeAudioLayoutMode === 'embedded') return !expandedAttachedRows[trackIdx];
    return false;
  };
  const hasPairedAudioSubLane = (trackIdx: number): boolean => {
    const count = attachedOrigByVideoTrack[trackIdx]?.length ?? 0;
    if (count === 0) return false;
    if (activeAudioLayoutMode === 'paired') return true;
    if (activeAudioLayoutMode === 'embedded') return Boolean(expandedAttachedRows[trackIdx]);
    return false;
  };
  const bondedAudioPx = isDenseTracks ? 16 : 22;
  const isRowBondedAudio = (trackIdx: number): boolean =>
    isVideoTrackAudioEmbedded(trackIdx) && (attachedOrigByVideoTrack[trackIdx]?.length ?? 0) > 0;

  const maxUsedAttachedAudioRow = isAttachedHandledByVideoLanes
    ? 0
    : Object.keys(attachedOrigByAudioRow).reduce((m, k) => Math.max(m, Number(k)), 0);
  const maxUsedIndependentAudioRow = independentAudios.reduce(
    (m, a) => Math.max(m, a.trackRow ?? 0),
    0
  );
  const maxUsedAudioRow = Math.max(maxUsedIndependentAudioRow, maxUsedAttachedAudioRow);
  const audioRowCount = Math.min(
    6,
    Math.max(
      1,
      maxUsedAudioRow + 1,
      1 + extraTrackRows.audio,
      activeDragLaneHint?.kind === 'audio' ? activeDragLaneHint.row + 1 : 1
    )
  );

  const watermark = project.watermark ?? DEFAULT_WATERMARK;
  const hasWatermark = watermark.mode !== 'none';

  // Determine if playhead can split the currently active layer (Video, Audio, OR Text!)
  const canSplitVideo = project.videoClips.some(
    (c) => playhead > c.timelineStart + 0.14 && playhead < clipTimelineEnd(c) - 0.14
  );
  const canSplitText = project.textClips.some(
    (t) => playhead > t.timelineStart + 0.25 && playhead < t.timelineStart + t.durationSec - 0.25
  );
  const canSplitAudio =
    independentAudios.some((a) => {
      const end = a.timelineStart + audioClipTimelineDuration(a);
      return playhead > a.timelineStart + 0.25 && playhead < end - 0.25;
    }) ||
    attachedOrigClips.some(
      (c) => playhead > c.timelineStart + 0.25 && playhead < clipTimelineEnd(c) - 0.25
    );

  const canSplitActiveLayer =
    selectedLayerType === 'text'
      ? canSplitText
      : selectedLayerType === 'audio'
        ? canSplitAudio
        : canSplitVideo;

  const nonPipVideoCount = project.videoClips.filter((c) => !isClipPipOverlay(c)).length;
  const resolvedFxClips = fxClips ?? project.fxClips ?? [];
  const hasSelectedFxClip = Boolean(
    selectedFxClipId && resolvedFxClips.some((f) => f.id === selectedFxClipId)
  );

  const canDeleteActive = hasSelectedFxClip
    ? true
    : selectedLayerType === 'text'
      ? Boolean(selectedTextId && project.textClips.some((t) => t.id === selectedTextId))
      : selectedLayerType === 'audio'
        ? Boolean(selectedAudioId)
        : selectedLayerType === 'watermark'
          ? hasWatermark
          : Boolean(
              selectedClip && (isClipPipOverlay(selectedClip) || nonPipVideoCount > 1)
            );

  const activeLayerMeta = hasSelectedFxClip
    ? {label: tr('Efekt', 'FX'), color: '#C084FC', icon: Sparkles}
    : selectedLayerType === 'audio'
      ? {label: tr('Ses', 'Audio'), color: '#34D399', icon: AudioLines}
      : selectedLayerType === 'text'
        ? {label: tr('Metin', 'Text'), color: '#38BDF8', icon: Type}
        : selectedLayerType === 'watermark'
          ? {label: tr('Filigran', 'Mark'), color: '#FB923C', icon: Stamp}
          : {label: tr('Video', 'Video'), color: '#FB7185', icon: Film};
  const ActiveLayerIcon = activeLayerMeta.icon;

  const assetThumbMap = new Map(
    (project.mediaAssets || []).map((a) => [a.id, a.thumbnailDataUrl])
  );
  const assetNameMap = new Map((project.mediaAssets || []).map((a) => [a.id, a.name]));

  // Live filmstrip track width + visible horizontal scroll viewport measurement + decoded frame subscription
  const [trackWidthPx, setTrackWidthPx] = useState<number>(360);
  const [viewportWindow, setViewportWindow] = useState<{scrollLeft: number; width: number}>({
    scrollLeft: 0,
    width: 420,
  });
  const emptyRowStickyWidthPx = Math.max(
    200,
    Math.min(
      Math.max(200, Math.round(trackWidthPx)),
      Math.round(viewportWindow.width > 40 ? viewportWindow.width : trackWidthPx)
    )
  );
  const [, setFilmstripRevision] = useState<number>(0);
  const [scrubPopupPos, setScrubPopupPos] = useState<{x: number; y: number} | null>(null);
  const [lookHoldProgress, setLookHoldProgress] = useState<number>(0);
  const [showLookDeleteConfirm, setShowLookDeleteConfirm] = useState<boolean>(false);
  const lookHoldRafRef = useRef<number | null>(null);
  const lookHoldSuppressedClickRef = useRef<boolean>(false);
  const lookHoldStartRef = useRef<{
    x: number;
    y: number;
    startedAt: number;
    pointerId: number;
  } | null>(null);

  const cancelLookHold = (suppressIfHeld = false) => {
    if (lookHoldRafRef.current !== null) {
      window.cancelAnimationFrame(lookHoldRafRef.current);
      lookHoldRafRef.current = null;
    }
    if (
      suppressIfHeld &&
      lookHoldStartRef.current &&
      performance.now() - lookHoldStartRef.current.startedAt > 240
    ) {
      lookHoldSuppressedClickRef.current = true;
    }
    lookHoldStartRef.current = null;
    setLookHoldProgress(0);
  };

  useEffect(() => {
    return () => {
      if (lookHoldRafRef.current !== null) {
        window.cancelAnimationFrame(lookHoldRafRef.current);
      }
    };
  }, []);

  const handleLookBarPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!onClearActiveLookOrFx) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    cancelLookHold(false);
    lookHoldSuppressedClickRef.current = false;
    const startedAt = performance.now();
    lookHoldStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      startedAt,
      pointerId: e.pointerId,
    };
    const HOLD_DELETE_MS = 1050;
    const GRACE_MS = 120;
    const tick = () => {
      const st = lookHoldStartRef.current;
      if (!st) return;
      const elapsed = performance.now() - st.startedAt;
      if (elapsed >= HOLD_DELETE_MS) {
        lookHoldRafRef.current = null;
        lookHoldStartRef.current = null;
        lookHoldSuppressedClickRef.current = true;
        setLookHoldProgress(0);
        try {
          if (document.documentElement.dataset.haptics !== 'off') {
            navigator.vibrate?.(16);
          }
        } catch {
          // Ignore vibrate restrictions
        }
        if (skipLookDeleteConfirm) {
          onClearActiveLookOrFx();
        } else {
          setShowLookDeleteConfirm(true);
        }
        return;
      }
      const pct = elapsed <= GRACE_MS ? 0 : Math.min(1, (elapsed - GRACE_MS) / (HOLD_DELETE_MS - GRACE_MS));
      setLookHoldProgress(pct);
      lookHoldRafRef.current = window.requestAnimationFrame(tick);
    };
    lookHoldRafRef.current = window.requestAnimationFrame(tick);
  };

  const handleLookBarPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const st = lookHoldStartRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    if (Math.hypot(e.clientX - st.x, e.clientY - st.y) > 10) {
      cancelLookHold(false);
    }
  };

  const scrollPanGuardRef = useRef({
    downX: 0,
    downY: 0,
    startScrollLeft: 0,
    startScrollTop: 0,
    moved: false,
    lastPanEndMs: 0,
  });
  const isRecentScrollPan = () =>
    scrollPanGuardRef.current.moved || Date.now() - scrollPanGuardRef.current.lastPanEndMs < 260;

  const beginPlayheadScrubWithPopup = (e: React.PointerEvent) => {
    setScrubPopupPos({x: e.clientX, y: e.clientY});
    const onMove = (ev: PointerEvent) => {
      setScrubPopupPos({x: ev.clientX, y: ev.clientY});
    };
    const onEnd = () => {
      setScrubPopupPos(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
    onStartTimelineDrag(e, 'playhead');
  };

  useEffect(() => {
    return subscribeFilmstripUpdates(() => {
      setFilmstripRevision((rev) => rev + 1);
    });
  }, []);

  useEffect(() => {
    const trackEl = timelineTrackRef.current;
    const scrollEl = timelineScrollRef.current;
    if (!trackEl && !scrollEl) return;

    let rafId: number | null = null;
    const measure = () => {
      if (trackEl && trackEl.clientWidth > 0) {
        setTrackWidthPx(trackEl.clientWidth);
      }
      if (scrollEl) {
        const nextLeft = scrollEl.scrollLeft;
        const nextWidth = scrollEl.clientWidth || 420;
        setViewportWindow((prev) =>
          Math.abs(prev.scrollLeft - nextLeft) >= 12 || Math.abs(prev.width - nextWidth) >= 8
            ? {scrollLeft: nextLeft, width: nextWidth}
            : prev
        );
      }
    };

    const onScroll = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        measure();
      });
    };

    measure();
    scrollEl?.addEventListener('scroll', onScroll, {passive: true});

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measure);
      if (trackEl) ro.observe(trackEl);
      if (scrollEl) ro.observe(scrollEl);
    } else {
      window.addEventListener('resize', measure);
    }

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      scrollEl?.removeEventListener('scroll', onScroll);
      if (ro) ro.disconnect();
      else window.removeEventListener('resize', measure);
    };
  }, [timelineTrackRef, timelineScrollRef, timelineZoom, isPortraitMode, isCompactLandscape, compactTimeline]);

  const v1LaneHeightPx = isDenseTracks ? 36 : 52;
  // Overlay (V2+) video rows use the SAME lane height as V1 — moving a clip down must not shrink it.
  const pipLaneHeightPx = v1LaneHeightPx;

  // Request clip-specific visible multi-frame filmstrip tiles responsive to trim, split, zoom, scroll & media source
  useEffect(() => {
    if (!mediaSources || mediaSources.size === 0) return;

    const enqueueForClips = (clips: TimelineVideoClip[], laneHeightPx: number) => {
      for (const clip of clips) {
        const mediaId = getClipMediaId(clip);
        const source = mediaSources.get(mediaId);
        if (!source?.url) continue;

        const dur = clipTimelineDuration(clip);
        const leftPct = Math.min(94, Math.max(0, (clip.timelineStart / safeCanvasDur) * 100));
        const widthPct = Math.max(5.5, (dur / safeCanvasDur) * 100);
        const renderedWidthPct = Math.min(100 - leftPct, widthPct);
        const clipLeftPx = (leftPct / 100) * trackWidthPx;
        const clipWidthPx = Math.max(24, (renderedWidthPct / 100) * trackWidthPx);

        const localVisStart = Math.max(0, viewportWindow.scrollLeft - clipLeftPx);
        const localVisEnd = Math.min(
          clipWidthPx,
          viewportWindow.scrollLeft + viewportWindow.width - clipLeftPx
        );

        const plan = computeVisibleClipFilmstripPlan(
          clip,
          clipWidthPx,
          laneHeightPx,
          source,
          localVisStart,
          localVisEnd,
          240
        );
        if (plan.visibleSlots.length === 0) continue;

        const isSelected = selectedLayerType === 'video' && selectedClip?.id === clip.id;
        const localVisCenter = Math.max(
          0,
          Math.min(clipWidthPx, viewportWindow.scrollLeft + viewportWindow.width * 0.5 - clipLeftPx)
        );
        requestFilmstripFrames(source, plan.visibleSlots, isSelected ? 20 : 10, localVisCenter);
      }
    };

    enqueueForClips(v1Clips, v1LaneHeightPx);
    enqueueForClips(allPipClips, pipLaneHeightPx);
  }, [
    v1Clips,
    allPipClips,
    mediaSources,
    trackWidthPx,
    viewportWindow,
    safeCanvasDur,
    v1LaneHeightPx,
    pipLaneHeightPx,
    selectedLayerType,
    selectedClip?.id,
  ]);

  const renderVideoFilmstripCells = (
    clip: TimelineVideoClip,
    leftPct: number,
    renderedWidthPct: number,
    laneHeightPx: number,
    isPip: boolean,
    fallbackImgSrc?: string
  ) => {
    const mediaId = getClipMediaId(clip);
    const source = mediaSources?.get(mediaId);
    const clipLeftPx = (Math.max(0, leftPct) / 100) * trackWidthPx;
    const clipWidthPx = Math.max(24, (renderedWidthPct / 100) * trackWidthPx);

    const localVisStart = Math.max(0, viewportWindow.scrollLeft - clipLeftPx);
    const localVisEnd = Math.min(
      clipWidthPx,
      viewportWindow.scrollLeft + viewportWindow.width - clipLeftPx
    );

    if (source?.url) {
      const plan = computeVisibleClipFilmstripPlan(
        clip,
        clipWidthPx,
        laneHeightPx,
        source,
        localVisStart,
        localVisEnd,
        240
      );
      const clipMinMs = Math.max(0, Math.floor((clip.sourceStart || 0) * 1000) - 500);
      const clipMaxMs = Math.ceil((clip.sourceEnd || source.durationSec || 1) * 1000) + 500;
      const totalSlots = Math.max(1, plan.totalSlots);
      return plan.visibleSlots.map((slot) => {
        const exactFrame = getCachedFilmstripFrame(slot.cacheKey);
        const nearestFrame = exactFrame
          ? undefined
          : getNearestCachedFilmstripFrame(
              source.versionKey,
              slot.quantizedMs,
              Infinity,
              clipMinMs,
              clipMaxMs
            );
        const thumbFallback =
          !exactFrame && !nearestFrame && !isPip && thumbnails.length > 0
            ? thumbnails[
                Math.min(
                  thumbnails.length - 1,
                  Math.max(0, Math.floor((slot.slotIndex / totalSlots) * thumbnails.length))
                )
              ]
            : undefined;
        const resolvedFallback = nearestFrame ?? fallbackImgSrc ?? thumbFallback;
        return (
          <div
            key={slot.slotIndex}
            style={{
              left: `${slot.leftPx}px`,
              width: `${slot.widthPx}px`,
            }}
            className="absolute inset-y-0 overflow-hidden border-r border-slate-950/60"
          >
            {exactFrame ? (
              <img
                src={exactFrame}
                alt=""
                draggable={false}
                className={`h-full w-full object-cover ${isPip ? 'opacity-78' : 'opacity-92'}`}
              />
            ) : resolvedFallback ? (
              <img
                src={resolvedFallback}
                alt=""
                draggable={false}
                className={`h-full w-full object-cover ${
                  nearestFrame ? (isPip ? 'opacity-68' : 'opacity-80') : 'opacity-55'
                }`}
              />
            ) : (
              <div className="relative flex h-full w-full items-center justify-center bg-gradient-to-b from-[#1E202B] via-[#171923] to-[#13151D]">
                <div className="pointer-events-none absolute inset-x-1 top-1 flex justify-between opacity-35">
                  <span className="h-[2px] w-1 rounded-full bg-slate-400/60" />
                  <span className="h-[2px] w-1 rounded-full bg-slate-400/60" />
                  <span className="h-[2px] w-1 rounded-full bg-slate-400/60" />
                </div>
                <div className="h-3.5 w-5 animate-pulse rounded-[2px] border border-slate-500/25 bg-slate-400/10" />
                <div className="pointer-events-none absolute inset-x-1 bottom-1 flex justify-between opacity-35">
                  <span className="h-[2px] w-1 rounded-full bg-slate-400/60" />
                  <span className="h-[2px] w-1 rounded-full bg-slate-400/60" />
                  <span className="h-[2px] w-1 rounded-full bg-slate-400/60" />
                </div>
              </div>
            )}
          </div>
        );
      });
    }

    // Fallback when media source metadata is still initializing — repeat fixed-width tiles, never stretch!
    const fallbackTileW = Math.max(30, Math.round(laneHeightPx * (isPip ? 1.0 : 0.72)));
    const fallbackTiles = !isPip && thumbnails.length > 0 ? thumbnails : fallbackImgSrc ? [fallbackImgSrc] : [];
    if (fallbackTiles.length > 0) {
      const totalFallbackSlots = Math.max(1, Math.ceil(clipWidthPx / fallbackTileW));
      const firstIdx = Math.max(0, Math.floor((localVisStart - 160) / fallbackTileW));
      const lastIdx = Math.min(totalFallbackSlots - 1, Math.ceil((localVisEnd + 160) / fallbackTileW));
      const nodes: React.ReactNode[] = [];
      for (let i = firstIdx; i <= lastIdx; i++) {
        const srcIdx = Math.min(
          fallbackTiles.length - 1,
          Math.floor((i / Math.max(1, totalFallbackSlots)) * fallbackTiles.length)
        );
        nodes.push(
          <div
            key={i}
            style={{left: `${i * fallbackTileW}px`, width: `${fallbackTileW}px`}}
            className="absolute inset-y-0 overflow-hidden border-r border-black/45"
          >
            <img
              src={fallbackTiles[srcIdx]}
              alt=""
              draggable={false}
              className={`h-full w-full object-cover ${isPip ? 'opacity-58' : 'opacity-78'}`}
            />
          </div>
        );
      }
      return nodes;
    }

    return (
      <div className="h-full w-full bg-gradient-to-r from-[#18181D] via-[#222229] to-[#18181D]" />
    );
  };

  const hasCustomColorGrade =
    project.colorGrading.brightness !== 0 ||
    project.colorGrading.contrast !== 0 ||
    project.colorGrading.saturation !== 0 ||
    project.colorGrading.exposure !== 0 ||
    project.colorGrading.temperature !== 0 ||
    project.colorGrading.tint !== 0 ||
    project.colorGrading.highlights !== 0 ||
    project.colorGrading.shadows !== 0 ||
    project.colorGrading.sharpness !== 0 ||
    project.colorGrading.vignette !== 0 ||
    (project.colorGrading.lift ?? 0) !== 0 ||
    (project.colorGrading.gamma ?? 0) !== 0 ||
    (project.colorGrading.gain ?? 0) !== 0;

  const hasActiveLookOrFx =
    project.colorFilter !== 'orig' ||
    project.effectMode !== 'none' ||
    Boolean(project.vfx.visualFx && project.vfx.visualFx !== 'none') ||
    project.vfx.chromaKeyEnabled ||
    project.vfx.maskShape !== 'none' ||
    hasCustomColorGrade;

  const colorFilterDisplayLabel = (id: NleProjectState['colorFilter']): string => {
    switch (id) {
      case 'cinema':
        return tr('Sinema', 'Cinema');
      case 'vintage':
        return tr('Nostaljik', 'Vintage');
      case 'bw':
        return tr('Siyah & Beyaz', 'B&W');
      case 'warm':
        return tr('Sıcak', 'Warm');
      case 'cold':
        return tr('Soğuk', 'Cold');
      case 'film':
        return 'Film';
      case 'retro':
        return 'Retro';
      default:
        return tr('Orijinal', 'Original');
    }
  };

  const effectModeDisplayLabel = (mode: NleProjectState['effectMode']): string => {
    switch (mode) {
      case 'reverse':
        return tr('Ters', 'Reverse');
      case 'boomerang':
        return tr('Bumerang', 'Boomerang');
      case 'loop':
        return tr('Döngü', 'Loop');
      default:
        return '';
    }
  };

  const resolveVisualFxLabel = (fxId: string | undefined): string | null => {
    if (!fxId || fxId === 'none') return null;
    const found = VISUAL_FX_PRESETS.find((p) => p.id === fxId);
    if (found) return isTr ? found.labelTr : found.labelEn;
    return fxId.replace(/_/g, ' ');
  };

  const resolveClipAnimLabel = (
    kind: 'in' | 'out' | 'combo',
    animId: string | undefined
  ): string | null => {
    if (!animId || animId === 'none') return null;
    const list =
      kind === 'in'
        ? CLIP_ANIM_IN_PRESETS
        : kind === 'out'
          ? CLIP_ANIM_OUT_PRESETS
          : CLIP_ANIM_COMBO_PRESETS;
    const found = list.find((p) => p.id === animId);
    return found ? (isTr ? found.labelTr : found.labelEn) : animId;
  };

  const startClipAnimEdgeDrag = (
    e: React.PointerEvent,
    clip: TimelineVideoClip,
    kind: 'in' | 'out',
    clipDur: number,
    clipRenderedPx: number
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const initDur =
      kind === 'in'
        ? Math.max(0.15, clip.animInDurationSec ?? 0.6)
        : Math.max(0.15, clip.animOutDurationSec ?? 0.6);
    const maxAllowed = Math.max(0.25, Math.min(4.0, clipDur * 0.92));
    const safePx = Math.max(36, clipRenderedPx);
    let latestDur = initDur;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      if (Math.abs(dx) > 2) moved = true;
      if (!moved) return;
      const deltaSec = (dx / safePx) * clipDur;
      const rawNext = kind === 'in' ? initDur + deltaSec : initDur - deltaSec;
      latestDur = Math.round(Math.min(maxAllowed, Math.max(0.15, rawNext)) * 20) / 20;
      onResizeClipAnimDuration?.(clip.id, kind, latestDur, false);
    };
    const cleanupAnim = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
    const onCancel = () => {
      cleanupAnim();
      if (moved) {
        onResizeClipAnimDuration?.(clip.id, kind, initDur, false);
      }
    };
    const onUp = () => {
      cleanupAnim();
      if (moved) {
        onResizeClipAnimDuration?.(clip.id, kind, latestDur, true);
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  };

  const activeFxLabel = [
    project.vfx.visualFx && project.vfx.visualFx !== 'none'
      ? `${tr('Efekt', 'FX')}: ${resolveVisualFxLabel(project.vfx.visualFx)}`
      : null,
    project.colorFilter !== 'orig' ? colorFilterDisplayLabel(project.colorFilter) : null,
    project.effectMode !== 'none' ? effectModeDisplayLabel(project.effectMode) : null,
    project.vfx.chromaKeyEnabled ? tr('Yeşil Perde', 'Chroma Key') : null,
    project.vfx.maskShape !== 'none' ? tr('Maske', 'Mask') : null,
    project.colorFilter === 'orig' && hasCustomColorGrade
      ? tr('Renk Ayarı', 'Color Grade')
      : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const rulerSpanSec = Math.max(0.1, safeCanvasDur);
  const safeTrackWidthPx = Math.max(1, trackWidthPx);
  const rulerSpanPx = safeTrackWidthPx;
  const showHours = safeCanvasDur >= 3600;
  const approxTickCount = Math.min(48, Math.max(2, Math.round(rulerSpanPx / 84)));
  const approxTickStepSec = rulerSpanSec / Math.max(1, approxTickCount - 1);
  // Never append .270 milliseconds on 1h+ timelines unless zoomed in extremely close (<0.25s/tick)
  const showMilliseconds = showHours ? approxTickStepSec < 0.25 : approxTickStepSec < 0.5;
  const showCentiseconds =
    !showMilliseconds && (showHours ? approxTickStepSec < 1.0 : approxTickStepSec < 1.5);
  const minPxPerTick = showHours
    ? showMilliseconds
      ? 120
      : showCentiseconds
        ? 110
        : 98
    : showMilliseconds
      ? 100
      : showCentiseconds
        ? 92
        : 82;
  const rawTickCount =
    rulerSpanPx < minPxPerTick * 1.65
      ? 2
      : Math.min(48, Math.max(2, Math.floor(rulerSpanPx / minPxPerTick) + 1));
  const formatRulerTime = (sec: number): string => {
    const clamped = Math.max(0, sec);
    const totalWholeSec = Math.floor(clamped);
    const hrs = Math.floor(totalWholeSec / 3600);
    const mins = Math.floor((totalWholeSec % 3600) / 60);
    const secs = totalWholeSec % 60;
    const base = showHours
      ? `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
      : `${String(Math.floor(totalWholeSec / 60)).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    if (showMilliseconds) {
      const ms = Math.floor((clamped - totalWholeSec) * 1000);
      return `${base}.${String(ms).padStart(3, '0')}`;
    }
    if (showCentiseconds) {
      const cs = Math.floor((clamped - totalWholeSec) * 100);
      return `${base}.${String(cs).padStart(2, '0')}`;
    }
    return base;
  };
  const endTickPx = (rulerSpanSec / Math.max(0.1, safeCanvasDur)) * safeTrackWidthPx;
  const rulerTicks: Array<{ratio: number; label: string}> = [];
  let lastKeptPx = -Infinity;
  for (let i = 0; i < rawTickCount; i += 1) {
    const isFirst = i === 0;
    const isLast = i === rawTickCount - 1;
    const tickSec = (i / Math.max(1, rawTickCount - 1)) * rulerSpanSec;
    const posPx = (tickSec / Math.max(0.1, safeCanvasDur)) * safeTrackWidthPx;
    if (!isFirst && !isLast) {
      if (posPx - lastKeptPx < minPxPerTick * 0.78 || endTickPx - posPx < minPxPerTick * 0.78) {
        continue;
      }
    } else if (isLast && rulerTicks.length > 0 && endTickPx - lastKeptPx < 44) {
      if (rulerTicks.length === 1) {
        // Keep 00:00 and final endpoint even on very tiny spans unless narrower than 1px
      } else {
        rulerTicks.pop();
      }
    }
    rulerTicks.push({
      ratio: Math.min(1, tickSec / Math.max(0.1, safeCanvasDur)),
      label: formatRulerTime(tickSec),
    });
    lastKeptPx = posPx;
  }

  const getClipWaveformSlice = (sourceStart: number, sourceEnd: number): number[] => {
    if (waveformBars.length === 0) return [];
    const total = waveformBars.length;
    const startIdx = Math.max(
      0,
      Math.min(total - 1, Math.floor((sourceStart / safeSourceDur) * total))
    );
    const endIdx = Math.max(
      startIdx + 1,
      Math.min(total, Math.ceil((sourceEnd / safeSourceDur) * total))
    );
    const sliced = waveformBars.slice(startIdx, endIdx);
    return sliced.length > 0 ? sliced : waveformBars.slice(0, Math.min(8, total));
  };

  const openQuickPopupForActive = () => {
    if (selectedLayerType === 'text' && selectedTextId) {
      onOpenItemPopup('text', selectedTextId);
    } else if (selectedLayerType === 'audio' && selectedAudioId) {
      onOpenItemPopup('audio', selectedAudioId);
    } else if (selectedClip) {
      onOpenItemPopup('video', selectedClip.id);
    }
  };

  // Helper to render any Text row (T1, T2, T3...) with 2D drag, trim handles, inner-left icon & cut-seam transitions
  const renderTextRow = (clips: TimelineTextClip[], rowIdx: number, isRemovableEmpty: boolean) => {
    const isDropTarget =
      activeDragLaneHint?.kind === 'text' && activeDragLaneHint.row === rowIdx;
    const rowTag = `T${rowIdx + 1}`;
    return (
      <div
        key={`text-row-${rowIdx}`}
        className={`relative rounded-lg transition-all ${
          isDenseTracks ? 'h-6.5' : 'h-8'
        } ${
          lockedSet.has(`t${rowIdx + 1}`)
            ? 'bg-amber-950/25 ring-1 ring-amber-400/35'
            : isDropTarget
              ? 'bg-[#38BDF8]/18 ring-1 ring-[#38BDF8]'
              : rowIdx % 2 === 1
                ? 'bg-[#0D1A26]/75'
                : 'bg-white/[0.025]'
        } ${trackVisibility.t1 ? 'opacity-100' : 'opacity-30'}`}
      >
        {onToggleTrackLock || onToggleTrackSolo ? (
          renderLaneLockSolo(`t${rowIdx + 1}`, rowTag, 'text-[#7DD3FC]')
        ) : (
          <span className="pointer-events-none absolute left-1.5 top-1/2 z-0 -translate-y-1/2 rounded bg-black/45 px-1 py-0.5 text-[8px] font-black tracking-wider text-[#7DD3FC]/70">
            {rowTag}
          </span>
        )}
        {clips.length === 0 && (
          <div
            style={{width: `${emptyRowStickyWidthPx}px`, maxWidth: '100%'}}
            className="sticky left-0 z-[4] flex h-full items-center justify-center gap-2 px-7 text-[10px] font-semibold text-[#7DD3FC]/75"
          >
            {isDropTarget ? (
              <span>
                {tr(`${rowTag} Metin Satırına Bırak`, `Drop onto Text Row (${rowTag})`)}
              </span>
            ) : (
              <>
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => onQuickAddText(rowIdx)}
                  className="flex items-center gap-1 rounded border border-[#38BDF8]/25 bg-[#38BDF8]/8 px-2 py-0.5 text-[#7DD3FC]/90 transition-colors hover:border-[#38BDF8]/50 hover:bg-[#38BDF8]/18 hover:text-[#BAE6FD]"
                >
                  <Plus className="h-3 w-3" />
                  <span>{tr(`${rowTag} Metin Ekle`, `Add to ${rowTag}`)}</span>
                </button>
                {isRemovableEmpty && onRemoveEmptyTrackRow && (
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveEmptyTrackRow('text', rowIdx);
                    }}
                    title={tr(`${rowTag} boş satırını sil`, `Delete empty ${rowTag} row`)}
                    aria-label={tr(`${rowTag} boş satırını sil`, `Delete empty ${rowTag} row`)}
                    className="flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/12 px-2 py-0.5 text-[9.5px] font-bold text-rose-300 transition-colors hover:border-rose-400 hover:bg-rose-500/24 hover:text-white active:scale-95"
                  >
                    <Trash2 className="h-2.5 w-2.5 shrink-0" />
                    <span>{tr('Satır Sil', 'Remove Row')}</span>
                  </button>
                )}
              </>
            )}
          </div>
        )}
        {clips.map((tItem, idx) => {
          const leftPct = (tItem.timelineStart / safeCanvasDur) * 100;
          const widthPct = Math.max(5.5, (tItem.durationSec / safeCanvasDur) * 100);
          const isSelected = selectedLayerType === 'text' && selectedTextId === tItem.id;
          const prev = idx > 0 ? clips[idx - 1] : null;
          const isTouchingPrev = prev
            ? Math.abs(tItem.timelineStart - (prev.timelineStart + prev.durationSec)) < 0.2
            : false;
          const hasTrans = Boolean(tItem.transitionIn && tItem.transitionIn !== 'none');

          return (
            <React.Fragment key={tItem.id}>
              <div
                role="button"
                tabIndex={0}
                aria-label={`${tr('Metin klibi', 'Text clip')}: ${tItem.text}`}
                aria-pressed={isSelected}
                onPointerDown={(e) => onStartTimelineDrag(e, 'move-text', tItem.id)}
                onClick={(e) => {
                  e.stopPropagation();
                  if (isRecentScrollPan()) return;
                  onSelectTextClip(tItem.id, false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    e.stopPropagation();
                    onSelectTextClip(tItem.id, false);
                  }
                }}
                style={{
                  left: `${Math.min(94, Math.max(0, leftPct))}%`,
                  width: `${Math.min(100 - Math.max(0, leftPct), widthPct)}%`,
                }}
                className={`absolute inset-y-0.5 flex items-center overflow-hidden rounded-md text-left text-[10px] font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
                  freeTimelineMode || isSelected ? 'touch-none' : 'touch-pan-x touch-pan-y'
                } ${
                  isSelected
                    ? `z-20 cursor-grab bg-[#163B54] text-[#E0F2FE] shadow-[0_0_12px_rgba(56,189,248,0.4)] ring-[1.5px] ring-inset ${
                        sideHandleTrimMode ? 'ring-[#FB923C]' : 'ring-[#38BDF8]'
                      } active:cursor-grabbing`
                    : 'z-10 cursor-grab bg-[#112A3A] text-[#BAE6FD] ring-1 ring-inset ring-[#38BDF8]/40 hover:bg-[#17384D]'
                }`}
              >
                {/* Left Slim CapCut Edge Handle (Selected Only) */}
                {isSelected && (
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onStartTimelineDrag(e, 'trim-text-left', tItem.id);
                    }}
                    className={`absolute inset-y-0 left-0 z-20 flex w-2.5 cursor-ew-resize touch-none items-center justify-center rounded-l-md after:absolute after:-inset-x-1.5 after:inset-y-0 after:content-[''] ${
                      sideHandleTrimMode ? 'bg-[#FB923C]' : 'bg-[#38BDF8]'
                    }`}
                  >
                    <span className="h-3.5 w-[2px] rounded-full bg-[#09090B]/80" />
                  </div>
                )}

                {/* Inner-Left Type Badge Icon + Text Content */}
                <div
                  className={`pointer-events-none flex min-w-0 flex-1 items-center gap-1 overflow-hidden ${
                    isSelected ? 'pl-3.5' : 'pl-1.5'
                  } ${isSelected && widthPct >= 20 ? 'pr-9' : isSelected ? 'pr-3.5' : 'pr-1.5'}`}
                >
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded ${
                      isSelected ? 'bg-[#38BDF8]/25 text-[#7DD3FC]' : 'bg-[#0B2230]/80 text-[#38BDF8]'
                    }`}
                  >
                    <Type className="h-2.5 w-2.5" />
                  </span>
                  <span className="truncate">{tItem.text}</span>
                  {widthPct >= (isSelected ? 34 : 24) && (
                    <span className="font-mono-num ml-auto shrink-0 text-[8px] opacity-70">
                      {formatSecondsShort(tItem.durationSec)}
                    </span>
                  )}
                </div>

                {/* Selected Quick Menu Button */}
                {isSelected && widthPct >= 20 && (
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenItemPopup('text', tItem.id);
                    }}
                    title={tr('Metin İşlemleri', 'Text Actions')}
                    aria-label={tr('Metin İşlemleri', 'Text Actions')}
                    className="absolute right-3.5 top-1/2 z-25 flex h-4 w-4 -translate-y-1/2 items-center justify-center rounded bg-[#07131C]/85 text-[#38BDF8] ring-1 ring-[#38BDF8]/40 hover:bg-[#07131C] after:absolute after:-inset-2 after:content-['']"
                  >
                    <MoreHorizontal className="h-2.5 w-2.5" />
                  </button>
                )}

                {/* Right Slim CapCut Edge Handle (Selected Only) */}
                {isSelected && (
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onStartTimelineDrag(e, 'trim-text-right', tItem.id);
                    }}
                    className={`absolute inset-y-0 right-0 z-20 flex w-2.5 cursor-ew-resize touch-none items-center justify-center rounded-r-md after:absolute after:-inset-x-1.5 after:inset-y-0 after:content-[''] ${
                      sideHandleTrimMode ? 'bg-[#FB923C]' : 'bg-[#38BDF8]'
                    }`}
                  >
                    <span className="h-3.5 w-[2px] rounded-full bg-[#09090B]/80" />
                  </div>
                )}
              </div>

              {/* Cut-Seam Transition Button between touching text clips or when transition is active */}
              {(isTouchingPrev || hasTrans) && (
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenSeamTransition('text', tItem.id);
                  }}
                  style={{left: `${Math.min(98, Math.max(2, leftPct))}%`}}
                  title={
                    hasTrans
                      ? `${String(tItem.transitionIn).toUpperCase()} (${(tItem.transitionDurationSec ?? 0.4).toFixed(1)}s)`
                      : tr('Metin Geçiş Efekti Ekle', 'Add Text Transition')
                  }
                  className={`absolute top-1/2 z-30 flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-md border shadow-md transition-transform active:scale-90 after:absolute after:-inset-2.5 after:content-[''] ${
                    hasTrans
                      ? 'border-[#38BDF8] bg-[#0B1F2E] text-[#38BDF8]'
                      : 'border-[#38BDF8]/35 bg-[#101820] text-[#7DD3FC]/85 hover:border-[#38BDF8] hover:text-[#38BDF8]'
                  }`}
                >
                  {hasTrans ? <Sparkles className="h-2.5 w-2.5" /> : <Plus className="h-3 w-3" />}
                </button>
              )}
            </React.Fragment>
          );
        })}
      </div>
    );
  };

  // Helper to render an Independent Audio row (A1 or A2) with 2D drag, trim handles, inner-left icon & cut-seam crossfade transitions
  const renderIndependentAudioCards = (clips: TimelineAudioClip[]) => {
    return clips.map((aItem, idx) => {
      const aDur = audioClipTimelineDuration(aItem);
      const leftPct = (aItem.timelineStart / safeCanvasDur) * 100;
      const widthPct = Math.max(
        (12 / Math.max(1, trackWidthPx)) * 100,
        (aDur / safeCanvasDur) * 100
      );
      const isSelected = selectedLayerType === 'audio' && selectedAudioId === aItem.id;
      const isVoice = aItem.kind === 'voiceover';
      const isDetachedVideoAudio = aItem.id.startsWith('aud-detached-');
      const prev = idx > 0 ? clips[idx - 1] : null;
      const prevEnd = prev
        ? prev.timelineStart + audioClipTimelineDuration(prev)
        : -99;
      const isTouchingPrev = prev ? Math.abs(aItem.timelineStart - prevEnd) < 0.2 : false;
      const hasTrans = Boolean(
        (aItem.transitionIn && aItem.transitionIn !== 'none') || aItem.fadeInSec > 0.05
      );

      const touchModeClass =
        freeTimelineMode || isSelected
          ? 'touch-none'
          : 'touch-pan-x touch-pan-y';
      const themeClasses = isSelected
        ? isDetachedVideoAudio
          ? `z-20 cursor-grab ${touchModeClass} bg-[#12382D] text-[#A7F3D0] ring-[1.5px] ring-inset ${sideHandleTrimMode ? 'ring-[#FB923C]' : 'ring-[#34D399]'} shadow-[0_0_12px_rgba(52,211,153,0.35)] active:cursor-grabbing`
          : `z-20 cursor-grab ${touchModeClass} bg-[#2D2A5E] text-[#E0E7FF] ring-[1.5px] ring-inset ${sideHandleTrimMode ? 'ring-[#FB923C]' : 'ring-[#818CF8]'} shadow-[0_0_12px_rgba(129,140,248,0.35)] active:cursor-grabbing`
        : isDetachedVideoAudio
          ? `z-10 cursor-grab ${touchModeClass} bg-[#0E2922] text-[#A7F3D0] ring-1 ring-inset ring-[#34D399]/40 hover:ring-[#34D399]`
          : `z-10 cursor-grab ${touchModeClass} bg-[#1E1C3F] text-[#C7D2FE] ring-1 ring-inset ring-[#818CF8]/40 hover:ring-[#818CF8]`;

      const handleColor = sideHandleTrimMode
        ? 'bg-[#FB923C]'
        : isDetachedVideoAudio
          ? 'bg-[#34D399]'
          : 'bg-[#818CF8]';

      const waveSlice = isDetachedVideoAudio
        ? getClipWaveformSlice(aItem.sourceStart, aItem.sourceEnd)
        : [];
      const clampedLeftPct = Math.min(94, Math.max(0, leftPct));
      const clampedWidthPct = Math.min(100 - Math.max(0, leftPct), widthPct);
      const rightEndPct = Math.min(100, clampedLeftPct + clampedWidthPct);
      const renderedAudioWidthPx = (clampedWidthPct / 100) * Math.max(1, trackWidthPx);
      const isNarrowAudio = renderedAudioWidthPx < 104;
      const showAudioTrimHandles = isSelected && renderedAudioWidthPx >= 28;
      const audioHandleWidthPx = Math.min(10, Math.max(6, Math.round(renderedAudioWidthPx / 4)));
      const showReattachBtn = Boolean(
        isDetachedVideoAudio && isSelected && onReattachDetachedAudio
      );
      const tuckReattachInside = showReattachBtn && rightEndPct >= 92;

      return (
        <React.Fragment key={aItem.id}>
          <div
            role="button"
            tabIndex={0}
            aria-label={`${tr('Ses klibi', 'Audio clip')}: ${aItem.label}`}
            aria-pressed={isSelected}
            onPointerDown={(e) => onStartTimelineDrag(e, 'move-audio', aItem.id)}
            onClick={(e) => {
              e.stopPropagation();
              if (isRecentScrollPan()) return;
              onSelectAudioClip(aItem.id);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                onSelectAudioClip(aItem.id);
              }
            }}
            style={{
              left: `${clampedLeftPct}%`,
              width: `${clampedWidthPct}%`,
            }}
            className={`absolute inset-y-0.5 flex items-center overflow-hidden rounded-md text-[10px] font-bold focus-visible:outline-none focus-visible:ring-2 ${
              isDetachedVideoAudio ? 'focus-visible:ring-[#34D399]' : 'focus-visible:ring-[#818CF8]'
            } ${themeClasses}`}
          >
            {/* Background waveform for detached original audio */}
            {waveSlice.length > 0 && (
              <TimelineWaveformSvg
                style={trackWaveformStyle}
                bars={waveSlice}
                widthPx={renderedAudioWidthPx}
                color={aItem.muted || project.masterMuted ? '#FB7185' : '#34D399'}
                muted={Boolean(aItem.muted || project.masterMuted)}
                selected={isSelected}
                className="pointer-events-none absolute inset-0 h-full w-full opacity-90"
              />
            )}

            {/* Left Slim CapCut Edge Handle (Selected Only) */}
            {showAudioTrimHandles && (
              <div
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onStartTimelineDrag(e, 'trim-audio-left', aItem.id);
                }}
                style={{width: `${audioHandleWidthPx}px`}}
                className={`absolute inset-y-0 left-0 z-20 flex cursor-ew-resize touch-none items-center justify-center rounded-l-md after:absolute after:inset-y-0 after:content-[''] ${isNarrowAudio ? 'after:inset-x-0' : 'after:-inset-x-1.5'} ${handleColor}`}
              >
                <span className="h-3.5 w-[2px] rounded-full bg-[#09090B]/80" />
              </div>
            )}

            {/* Inner-Left Audio Icon + Label */}
            <div
              className={`pointer-events-none relative z-10 flex min-w-0 flex-1 items-center gap-1 overflow-hidden ${showAudioTrimHandles ? 'pl-3.5' : 'pl-2'} ${
                isSelected && widthPct >= 20 ? 'pr-9' : showAudioTrimHandles ? 'pr-3.5' : 'pr-2'
              }`}
            >
              <span
                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded ${
                  isDetachedVideoAudio
                    ? 'bg-[#34D399]/20 text-[#34D399]'
                    : 'bg-[#818CF8]/25 text-[#A5B4FC]'
                }`}
              >
                {aItem.muted ? (
                  <VolumeX className="h-2.5 w-2.5 text-rose-400" />
                ) : isVoice ? (
                  <Mic className="h-2.5 w-2.5" />
                ) : isDetachedVideoAudio ? (
                  <AudioLines className="h-2.5 w-2.5" />
                ) : (
                  <Music className="h-2.5 w-2.5" />
                )}
              </span>
              <span className="truncate drop-shadow-[0_1px_1px_rgba(0,0,0,0.65)]">{aItem.label}</span>
              {widthPct >= (isSelected ? 34 : 24) && (
                <span className="font-mono-num ml-auto shrink-0 rounded bg-black/35 px-1 py-[1px] text-[8px] opacity-85">
                  {formatSecondsShort(aDur)}
                </span>
              )}
            </div>

            {/* Quick Action Popup Trigger on Selected Audio */}
            {isSelected && renderedAudioWidthPx >= 84 && !tuckReattachInside && (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenItemPopup('audio', aItem.id);
                }}
                title={tr('Ses İşlemleri', 'Audio Actions')}
                aria-label={tr('Ses İşlemleri', 'Audio Actions')}
                className="absolute right-3.5 top-1/2 z-25 flex h-4 w-4 -translate-y-1/2 items-center justify-center rounded bg-black/75 text-[#34D399] hover:bg-black after:absolute after:-inset-2 after:content-['']"
              >
                <MoreHorizontal className="h-2.5 w-2.5" />
              </button>
            )}

            {/* Right Slim CapCut Edge Handle (Selected Only) */}
            {showAudioTrimHandles && (
              <div
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onStartTimelineDrag(e, 'trim-audio-right', aItem.id);
                }}
                style={{width: `${audioHandleWidthPx}px`}}
                className={`absolute inset-y-0 right-0 z-20 flex cursor-ew-resize touch-none items-center justify-center rounded-r-md after:absolute after:inset-y-0 after:content-[''] ${isNarrowAudio ? 'after:inset-x-0' : 'after:-inset-x-1.5'} ${handleColor}`}
              >
                <span className="h-3.5 w-[2px] rounded-full bg-[#09090B]/80" />
              </div>
            )}
          </div>

          {/* Outside-Right 1-Tap Reattach Button on Selected Detached Video Audio */}
          {showReattachBtn && onReattachDetachedAudio && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onReattachDetachedAudio(aItem.id);
              }}
              title={tr(
                'Sesi Klibe Geri Bağla · Ayrılan sesi orijinal video klibine geri birleştir',
                'Reattach Audio · Merge detached audio back to its video clip'
              )}
              aria-label={tr('Sesi Klibe Geri Bağla', 'Reattach Audio')}
              style={
                tuckReattachInside
                  ? {right: '18px', top: '50%'}
                  : {left: `calc(${rightEndPct}% + 6px)`, top: '50%'}
              }
              className="pointer-events-auto absolute z-50 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-[#34D399]/75 bg-[#081C16]/95 shadow-[0_4px_14px_rgba(0,0,0,0.65),0_0_10px_rgba(52,211,153,0.3)] backdrop-blur-md transition-transform hover:scale-105 hover:border-[#6EE7B7] active:scale-95"
            >
              <ReattachAudioCustomIcon className="h-[19px] w-[19px]" />
            </button>
          )}

          {/* Cut-Seam Audio Transition / Crossfade Button */}
          {(isTouchingPrev || hasTrans) && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onOpenSeamTransition('audio', aItem.id);
              }}
              style={{left: `${Math.min(98, Math.max(2, leftPct))}%`}}
              title={
                hasTrans
                  ? tr('Ses Geçişi / Crossfade Aktif', 'Audio Transition / Crossfade Active')
                  : tr('Ses Geçiş Efekti Ekle', 'Add Audio Transition')
              }
              className={`absolute top-1/2 z-30 flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-md border shadow-md transition-transform active:scale-90 after:absolute after:-inset-2.5 after:content-[''] ${
                hasTrans
                  ? 'border-[#34D399] bg-[#0B221B] text-[#34D399]'
                  : 'border-[#34D399]/35 bg-[#0E1815] text-[#6EE7B7]/85 hover:border-[#34D399] hover:text-[#34D399]'
              }`}
            >
              {hasTrans ? <Sparkles className="h-2.5 w-2.5" /> : <Plus className="h-3 w-3" />}
            </button>
          )}
        </React.Fragment>
      );
    });
  };

  const zoomStepIndex =
    timelineZoom < 0.75 ? -1 : timelineZoom < 1.5 ? 0 : timelineZoom < 3 ? 1 : timelineZoom < 6 ? 2 : 3;
  const zoomPercent = Math.round(timelineZoom * 100);

  const cutMenuPortal =
    cutMenuAnchor && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={cutMenuRef}
            style={{
              position: 'fixed',
              top: `${cutMenuAnchor.top}px`,
              left: `${cutMenuAnchor.left}px`,
              zIndex: 9998,
            }}
            className="flex max-w-[calc(100vw-16px)] flex-wrap items-center gap-1 rounded-xl border border-white/[0.14] bg-[#141418]/98 p-1 shadow-[0_12px_32px_rgba(0,0,0,0.8)] backdrop-blur-md"
          >
            <button
              type="button"
              disabled={!canSplitActiveLayer}
              onClick={() => {
                setCutMenuAnchor(null);
                onCutSide('left');
              }}
              className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[10.5px] font-bold text-white/90 transition-colors hover:bg-[#F43F5E]/20 hover:text-[#FB7185] disabled:opacity-35"
            >
              <CutLeftIcon className="h-3.5 w-3.5 text-[#FB7185]" />
              <span className="whitespace-nowrap">{tr('Solunu Kes', 'Trim Left')}</span>
            </button>
            <span className="h-4 w-px bg-white/[0.1]" />
            <button
              type="button"
              disabled={!canSplitActiveLayer}
              onClick={() => {
                setCutMenuAnchor(null);
                onCutSide('right');
              }}
              className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[10.5px] font-bold text-white/90 transition-colors hover:bg-[#F43F5E]/20 hover:text-[#FB7185] disabled:opacity-35"
            >
              <CutRightIcon className="h-3.5 w-3.5 text-[#FB7185]" />
              <span className="whitespace-nowrap">{tr('Sağını Kes', 'Trim Right')}</span>
            </button>
            {onToggleSideHandleTrimMode && (
              <>
                <span className="h-4 w-px bg-white/[0.1]" />
                <button
                  type="button"
                  onClick={() => {
                    setCutMenuAnchor(null);
                    onToggleSideHandleTrimMode();
                  }}
                  className={`flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[10.5px] font-bold transition-colors ${
                    sideHandleTrimMode
                      ? 'bg-[#FB923C]/25 text-[#FDBA74]'
                      : 'text-white/90 hover:bg-[#FB923C]/18 hover:text-[#FDBA74]'
                  }`}
                >
                  <Scissors className="h-3.5 w-3.5 text-[#FB923C]" />
                  <span className="whitespace-nowrap">
                    {sideHandleTrimMode
                      ? tr('Kenar Kırp: Açık', 'Edge Trim: ON')
                      : tr('Kenar Kırp', 'Edge Trim')}
                  </span>
                </button>
              </>
            )}
            {canDeleteActive && (
              <>
                <span className="h-4 w-px bg-white/[0.1]" />
                <button
                  type="button"
                  onClick={() => {
                    setCutMenuAnchor(null);
                    if (selectedLayerType === 'video') onRippleDelete();
                    else onDeleteKeepGap();
                  }}
                  title={tr('Seçili Parçayı Kes & Çıkar', 'Cut Out Selected Segment')}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-rose-400 transition-colors hover:bg-rose-500/20"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>,
          document.body
        )
      : null;

  const pipRowIndices = Array.from({length: pipRowCount}, (_, i) => i + 1); // e.g. [1, 2] -> V2, V3 below V1
  const textRowIndices = Array.from({length: textRowCount}, (_, i) => i); // 0..textRowCount-1 -> T1..Tn
  const extraAudioRowIndices = Array.from({length: Math.max(0, audioRowCount - 1)}, (_, i) => i + 1); // 1..audioRowCount-1 -> A2..An
  const allowImmediateVerticalVideoDrag =
    pipRowCount <= 2 && textRowCount === 0 && audioRowCount <= 1;
  const a1Audios = independentAudios
    .filter((a) => (a.trackRow ?? 0) === 0)
    .sort((a, b) => a.timelineStart - b.timelineStart);

  const isQuickMenuDisabled =
    selectedLayerType === 'watermark' || (!selectedClip && !selectedAudioId && !selectedTextId);

  const toolMetaMap: Record<
    TimelineToolbarToolId,
    {
      labelTr: string;
      labelEn: string;
      shortTr: string;
      shortEn: string;
      icon: React.ComponentType<{className?: string}>;
      accentClass: string;
      active?: boolean;
      disabled?: boolean;
      onRun: (e: React.MouseEvent<HTMLButtonElement>) => void;
    }
  > = {
    split_cut: {
      labelTr: 'Böl & Kes',
      labelEn: 'Split & Cut',
      shortTr: 'Böl / Kes',
      shortEn: 'Split/Cut',
      icon: SquareSplitHorizontal,
      accentClass: 'text-[#FB7185]',
      active: Boolean(cutMenuAnchor),
      disabled: false,
      onRun: (e) => openCutMenuFromButton(e),
    },
    delete: {
      labelTr: 'Seçili Öğeyi Sil',
      labelEn: 'Delete Selected',
      shortTr: 'Sil',
      shortEn: 'Delete',
      icon: Trash2,
      accentClass: 'text-rose-400',
      disabled: !canDeleteActive,
      onRun: () => {
        onDeleteKeepGap();
        setTrayAnchor(null);
      },
    },
    free_timeline: {
      labelTr: 'Serbest Yerleşim (Klip & Ses)',
      labelEn: 'Free Placement (Clips & Audio)',
      shortTr: 'Serbest',
      shortEn: 'Free Move',
      icon: Move,
      accentClass: 'text-[#38BDF8]',
      active: freeTimelineMode,
      disabled: !onToggleFreeTimelineMode,
      onRun: () => onToggleFreeTimelineMode?.(),
    },
    snap: {
      labelTr: 'Mıknatıs Hizalama',
      labelEn: 'Magnetic Snap',
      shortTr: 'Mıknatıs',
      shortEn: 'Snap',
      icon: Magnet,
      accentClass: 'text-[#FB7185]',
      active: project.snapEnabled && !freeTimelineMode,
      disabled: false,
      onRun: () => onToggleSnap(),
    },
    quick_menu: {
      labelTr: 'Seçili Öğe Menüsü',
      labelEn: 'Item Quick Menu',
      shortTr: 'İşlemler',
      shortEn: 'Actions',
      icon: MoreHorizontal,
      accentClass: 'text-white/85',
      disabled: isQuickMenuDisabled,
      onRun: () => {
        setTrayAnchor(null);
        openQuickPopupForActive();
      },
    },
    row_switch: {
      labelTr: 'Üst / Alt Satıra Taşı',
      labelEn: 'Switch Upper / Lower Row',
      shortTr: 'Satır Taşı',
      shortEn: 'Row Swap',
      icon: ArrowUpDown,
      accentClass: 'text-[#C084FC]',
      disabled: selectedLayerType === 'watermark',
      onRun: () => {
        onToggleSelectedLayerRow();
        setTrayAnchor(null);
      },
    },
    duplicate: {
      labelTr: 'Seçili Öğeyi Çoğalt',
      labelEn: 'Duplicate Selected',
      shortTr: 'Çoğalt',
      shortEn: 'Duplicate',
      icon: Copy,
      accentClass: 'text-white/80',
      disabled: !hasSelectedFxClip && selectedLayerType === 'watermark',
      onRun: () => {
        onDuplicate();
        setTrayAnchor(null);
      },
    },
    ripple_delete: {
      labelTr: 'Boşluksuz Sil (Ripple)',
      labelEn: 'Ripple Delete',
      shortTr: 'Boşluksuz',
      shortEn: 'Ripple',
      icon: Layers,
      accentClass: 'text-white/80',
      disabled: selectedLayerType !== 'video' || !canDeleteActive,
      onRun: () => {
        onRippleDelete();
        setTrayAnchor(null);
      },
    },
    freeze: {
      labelTr: '2 sn Kare Dondur',
      labelEn: '2s Freeze Frame',
      shortTr: 'Dondur',
      shortEn: 'Freeze',
      icon: Snowflake,
      accentClass: 'text-[#38BDF8]',
      disabled: selectedLayerType !== 'video',
      onRun: () => {
        onFreezeFrame();
        setTrayAnchor(null);
      },
    },
    locate_playhead: {
      labelTr: 'İmleci Ekranda Ortala',
      labelEn: 'Center Playhead',
      shortTr: 'İmleç',
      shortEn: 'Locate',
      icon: Crosshair,
      accentClass: 'text-[#FB7185]',
      disabled: timelineZoom <= 1,
      onRun: () => {
        onLocatePlayhead();
        setTrayAnchor(null);
      },
    },
    zoom_fit: {
      labelTr: 'Tümüne Sığdır (Zoom-to-Fit)',
      labelEn: 'Zoom to Fit',
      shortTr: 'Sığdır',
      shortEn: 'Fit',
      icon: Maximize2,
      accentClass: 'text-white/80',
      disabled: !onZoomToFit && !onResetZoom,
      onRun: () => {
        (onZoomToFit ?? onResetZoom)();
        setTrayAnchor(null);
      },
    },
    add_marker: {
      labelTr: 'Bölüm İşaretçisi Ekle',
      labelEn: 'Add Chapter Marker',
      shortTr: 'İşaretçi',
      shortEn: 'Marker',
      icon: BookmarkPlus,
      accentClass: 'text-amber-300',
      disabled: !onAddMarkerAtPlayhead,
      onRun: () => {
        onAddMarkerAtPlayhead?.();
        setTrayAnchor(null);
      },
    },
    multi_select: {
      labelTr: 'Çoklu Klip Seçimi',
      labelEn: 'Multi-Clip Select',
      shortTr: 'Çoklu Seç',
      shortEn: 'Multi',
      icon: CheckSquare,
      accentClass: 'text-[#7DD3FC]',
      active: Boolean(multiSelectMode || (selectedClipIds && selectedClipIds.length > 1)),
      disabled: !onToggleMultiSelectMode,
      onRun: () => {
        onToggleMultiSelectMode?.();
        setTrayAnchor(null);
      },
    },
  };

  const hiddenTools = ALL_TOOLBAR_TOOLS.filter(
    (id) => !pinnedTools.includes(id) && !rightPinnedTools.includes(id)
  );
  const hasActiveHiddenTool = hiddenTools.some((id) => toolMetaMap[id].active);

  const renderPinnedToolbarTool = (id: TimelineToolbarToolId) => {
    if (id === 'split_cut') {
      return (
        <div
          key="split_cut"
          className={`flex shrink-0 items-center gap-[2px] rounded-lg border border-white/[0.09] bg-white/[0.03] p-[2px] ${
            isCompactLandscape ? 'h-7' : 'h-[var(--ve-tl-btn,30px)]'
          }`}
        >
          <StudioTooltipBtn
            tooltip={tr(
              `Böl · ${activeLayerMeta.label} katmanını imleçten ikiye ayır`,
              `Split · Divide ${activeLayerMeta.label} at playhead`
            )}
            align="left"
            onClick={onSplit}
            className={`relative flex shrink-0 items-center justify-center rounded-[6px] transition-colors after:absolute after:-inset-1 after:content-[''] ${
              isCompactLandscape
                ? 'h-6 w-6'
                : 'h-[var(--ve-tl-inner,26px)] w-[var(--ve-tl-inner-w,26px)] sm:w-[var(--ve-tl-inner,26px)]'
            } ${
              canSplitActiveLayer
                ? 'bg-[#F43F5E]/20 text-[#FB7185] hover:bg-[#F43F5E]/30'
                : 'text-white/65 hover:bg-white/[0.08] hover:text-[#FB7185]'
            }`}
          >
            <SquareSplitHorizontal className="h-3.5 w-3.5" />
          </StudioTooltipBtn>

          <span className="h-3.5 w-px bg-white/[0.08]" aria-hidden="true" />

          <StudioTooltipBtn
            tooltip={tr(
              `Kes · ${activeLayerMeta.label} katmanını imleçten kırp / kes`,
              `Cut · Trim or cut ${activeLayerMeta.label} at playhead`
            )}
            align="left"
            onClick={openCutMenuFromButton}
            className={`relative flex shrink-0 items-center justify-center rounded-[6px] transition-colors after:absolute after:-inset-1 after:content-[''] ${
              isCompactLandscape
                ? 'h-6 w-6'
                : 'h-[var(--ve-tl-inner,26px)] w-[var(--ve-tl-inner-w,26px)] sm:w-[var(--ve-tl-inner,26px)]'
            } ${
              cutMenuAnchor || sideHandleTrimMode
                ? 'bg-[#FB923C]/28 text-[#FDBA74] ring-1 ring-[#FB923C]/50'
                : canSplitActiveLayer
                  ? 'bg-[#FB923C]/14 text-[#FB923C] hover:bg-[#FB923C]/24'
                  : 'text-white/65 hover:bg-white/[0.08] hover:text-[#FB923C]'
            }`}
          >
            <Scissors className="h-3.5 w-3.5" />
          </StudioTooltipBtn>
        </div>
      );
    }

    const meta = toolMetaMap[id];
    const Icon = meta.icon;
    // Uniform disciplined monochrome when idle; crisp semantic highlight ONLY when active
    const toolVisualClass =
      (id === 'free_timeline' || id === 'multi_select') && meta.active
        ? 'border-[#38BDF8]/45 bg-[#38BDF8]/18 text-[#38BDF8]'
        : id === 'snap' && meta.active
          ? 'border-[#F43F5E]/45 bg-[#F43F5E]/18 text-[#FB7185]'
          : id === 'delete'
            ? meta.disabled
              ? 'border-white/[0.06] bg-white/[0.015] text-white/25 cursor-not-allowed'
              : 'border-rose-500/50 bg-rose-500/20 text-rose-400 shadow-[0_0_8px_rgba(244,63,94,0.2)] hover:border-rose-400/70 hover:bg-rose-500/30 hover:text-rose-300'
            : id === 'add_marker'
              ? 'border-white/[0.08] bg-white/[0.03] text-amber-300/85 hover:border-amber-400/45 hover:bg-amber-400/15 hover:text-amber-200'
              : 'border-white/[0.08] bg-white/[0.03] text-white/55 hover:border-white/[0.16] hover:bg-white/[0.07] hover:text-white';

    return (
      <StudioTooltipBtn
        key={id}
        tooltip={tr(meta.labelTr, meta.labelEn)}
        onClick={meta.onRun}
        disabled={meta.disabled}
        className={`flex shrink-0 items-center justify-center rounded-lg border transition-colors ${
          id === 'delete' ? 'disabled:opacity-100' : 'disabled:opacity-30'
        } ${
          isCompactLandscape
            ? 'h-7 w-7'
            : 'h-[var(--ve-tl-btn,30px)] w-[var(--ve-tl-btn-w,30px)] sm:w-[var(--ve-tl-btn,30px)]'
        } ${toolVisualClass}`}
      >
        <Icon className="h-3.5 w-3.5" />
      </StudioTooltipBtn>
    );
  };

  // Morph Studio Floating Overflow Tray (inspired by Windows hidden-icons flyout) + Live Customize Mode
  const hiddenTrayPortal =
    trayAnchor && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={trayRef}
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              bottom: `${trayAnchor.bottom}px`,
              left: `${Math.max(8, Math.min((typeof window !== 'undefined' ? window.innerWidth : 390) - (trayEditMode ? 292 : 232), trayAnchor.left))}px`,
              width: trayEditMode ? 'min(284px, calc(100vw - 16px))' : '224px',
              maxHeight: `max(160px, calc(100dvh - var(--morph-safe-top, 0px) - 56px - ${trayAnchor.bottom}px))`,
              zIndex: 9998,
            }}
            className="morph-nle-scroll overflow-y-auto rounded-xl border border-white/[0.12] bg-[#16161B]/96 p-2 text-white shadow-[0_14px_42px_rgba(0,0,0,0.78)] backdrop-blur-xl"
          >
            {/* Tray Header */}
            <div className="mb-1.5 flex items-center justify-between gap-1.5 border-b border-white/[0.08] pb-1.5">
              <span className="truncate text-[10px] font-extrabold tracking-tight text-white/90">
                {trayEditMode
                  ? tr('Üst Barı Düzenle', 'Customize Top Bar')
                  : tr('Gizli Öğeler', 'Hidden Tools')}
              </span>
              <div className="flex shrink-0 items-center gap-1">
                {trayEditMode ? (
                  <>
                    <button
                      type="button"
                      disabled={toolbarUndoStack.length === 0}
                      onClick={undoToolbarLayout}
                      title={tr('Son değişikliği geri al', 'Undo last change')}
                      aria-label={tr('Geri Al', 'Undo')}
                      className="flex h-6 items-center gap-1 rounded border border-white/[0.1] bg-white/[0.04] px-1.5 text-[9px] font-bold text-white/75 transition-colors hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      <Undo2 className="h-3 w-3" />
                      <span>{tr('Geri Al', 'Undo')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingHideDeleteConfirm(false);
                        commitToolbarLayout(
                          DEFAULT_PINNED_TOOLBAR_TOOLS,
                          DEFAULT_RIGHT_PINNED_TOOLBAR_TOOLS
                        );
                      }}
                      title={tr('Varsayılana Sıfırla', 'Reset Default')}
                      aria-label={tr('Varsayılana Sıfırla', 'Reset Default')}
                      className="flex h-6 w-6 items-center justify-center rounded border border-white/[0.1] bg-white/[0.04] text-white/65 hover:text-white"
                    >
                      <RotateCcw className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingHideDeleteConfirm(false);
                        setTrayEditMode(false);
                      }}
                      title={tr('Bitti', 'Done')}
                      aria-label={tr('Bitti', 'Done')}
                      className="flex h-6 w-6 items-center justify-center rounded border border-emerald-400/50 bg-emerald-500/18 text-emerald-300 hover:bg-emerald-500/28"
                    >
                      <Check className="h-3 w-3" />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setTrayEditMode(true)}
                    title={tr('Üst Barı Düzenle (Sol / Sağ)', 'Customize Top Bar (Left / Right)')}
                    aria-label={tr('Düzenle', 'Edit')}
                    className="flex h-6 items-center gap-1 rounded-md border border-rose-400/40 bg-rose-500/14 px-2 text-[9.5px] font-extrabold text-rose-200 transition-colors hover:border-rose-400/65 hover:bg-rose-500/24"
                  >
                    <SlidersHorizontal className="h-3 w-3" />
                    <span>{tr('Düzenle', 'Edit')}</span>
                  </button>
                )}
              </div>
            </div>

            {!trayEditMode ? (
              hiddenTools.length > 0 ? (
                <div className="grid grid-cols-3 gap-1">
                  {hiddenTools.map((id) => {
                    const meta = toolMetaMap[id];
                    const Icon = meta.icon;
                    return (
                      <button
                        key={id}
                        type="button"
                        disabled={meta.disabled}
                        onClick={(e) => {
                          e.stopPropagation();
                          meta.onRun(e);
                        }}
                        className={`flex flex-col items-center justify-center gap-0.5 rounded-lg border px-1 py-1.5 text-center transition-all disabled:cursor-not-allowed disabled:opacity-30 ${
                          meta.active
                            ? id === 'free_timeline' || id === 'multi_select'
                              ? 'border-[#38BDF8]/55 bg-[#38BDF8]/18 text-[#38BDF8]'
                              : 'border-[#F43F5E]/50 bg-[#F43F5E]/16 text-[#FB7185]'
                            : id === 'delete' && !meta.disabled
                              ? 'border-rose-500/45 bg-rose-500/18 text-rose-300 hover:bg-rose-500/28'
                              : 'border-white/[0.06] bg-white/[0.03] text-white/80 hover:border-white/[0.16] hover:bg-white/[0.08]'
                        }`}
                      >
                        <Icon className={`h-3 w-3 ${meta.active ? '' : meta.accentClass}`} />
                        <span className="w-full whitespace-nowrap py-[1px] text-[8.5px] font-bold leading-[1.3] tracking-tight">
                          {tr(meta.shortTr, meta.shortEn)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center gap-1.5 py-4 text-center">
                  <p className="text-[11px] font-semibold text-white/55">
                    {tr('Tüm araçlar üst çubukta sabitli.', 'All tools are pinned on the top bar.')}
                  </p>
                  <button
                    type="button"
                    onClick={() => setTrayEditMode(true)}
                    className="rounded-md bg-rose-500/16 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/25"
                  >
                    {tr('Düzenle', 'Edit')}
                  </button>
                </div>
              )
            ) : (
              <div
                ref={editListRef}
                className="morph-nle-scroll max-h-[320px] space-y-2.5 overflow-y-auto pr-0.5"
              >
                <p className="px-1 text-[9.5px] leading-snug text-white/55">
                  {tr(
                    'Araçları sol tutamaçtan tutup kaydırarak sırala veya bölge değiştir. Böl / Kes her zaman sabittir.',
                    'Drag the grip handle to reorder or move tools across zones. Split / Cut stays pinned.'
                  )}
                </p>

                {/* Inline warning when hiding Delete ('Sil') */}
                {pendingHideDeleteConfirm && (
                  <div
                    role="alert"
                    className="space-y-2 rounded-xl border border-amber-400/45 bg-amber-500/14 p-2.5 text-amber-100"
                  >
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                      <p className="text-[10px] font-semibold leading-snug">
                        {tr(
                          'Sil aracını gizlemek üzeresin! Gizlendiğinde klipleri silmek için Gizli Öğeler tepsisini açman gerekir. Yine de gizlensin mi?',
                          'You are about to hide Delete! You will need to open Hidden Tools to delete clips. Hide anyway?'
                        )}
                      </p>
                    </div>
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPendingHideDeleteConfirm(false)}
                        className="rounded-lg border border-white/15 bg-white/[0.06] px-2 py-1 text-[9.5px] font-bold text-white/85 hover:bg-white/12"
                      >
                        {tr('Vazgeç', 'Cancel')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPendingHideDeleteConfirm(false);
                          pinToolToZone('delete', 'hidden', {bypassDeleteWarning: true});
                        }}
                        className="rounded-lg border border-rose-400/50 bg-rose-500/25 px-2 py-1 text-[9.5px] font-extrabold text-rose-100 hover:bg-rose-500/35"
                      >
                        {tr('Yine de Gizle', 'Hide Anyway')}
                      </button>
                    </div>
                  </div>
                )}

                {/* Notice when Delete is currently hidden */}
                {!pendingHideDeleteConfirm && hiddenTools.includes('delete') && (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-400/30 bg-amber-500/10 px-2 py-1.5 text-[9.5px] text-amber-200">
                    <span className="flex items-center gap-1.5 font-semibold">
                      <AlertTriangle className="h-3 w-3 shrink-0 text-amber-300" />
                      {tr('Sil aracı şu an gizli', 'Delete tool is hidden')}
                    </span>
                    <button
                      type="button"
                      onClick={() => pinToolToZone('delete', 'left')}
                      className="shrink-0 rounded border border-amber-300/40 bg-amber-400/18 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-100 hover:bg-amber-400/28"
                    >
                      {tr('Geri Getir', 'Restore')}
                    </button>
                  </div>
                )}

                {/* Section 1: Left Upper Bar */}
                <div
                  data-toolbar-zone="left"
                  className={`space-y-1 rounded-xl p-1 transition-colors ${
                    toolbarDrag && toolbarDrag.overZone === 'left'
                      ? 'bg-rose-500/[0.1] ring-1 ring-rose-400/45'
                      : ''
                  }`}
                >
                  <p className="px-1 text-[9.5px] font-extrabold uppercase tracking-wider text-rose-300">
                    {tr(`Sol Üst Bar (${pinnedTools.length})`, `Left Top Bar (${pinnedTools.length})`)}
                  </p>
                  {pinnedTools.map((id) => {
                    const meta = toolMetaMap[id];
                    const Icon = meta.icon;
                    const isFixed = id === FIXED_LEFT_TOOLBAR_TOOL;
                    const isDragging = toolbarDrag?.id === id;
                    const isDropTarget =
                      toolbarDrag &&
                      toolbarDrag.id !== id &&
                      toolbarDrag.overZone === 'left' &&
                      toolbarDrag.overTargetId === id;
                    return (
                      <div key={id} className="relative">
                        {isDropTarget && !toolbarDrag.insertAfter && !isFixed && (
                          <div className="mb-1 h-0.5 rounded-full bg-rose-400" />
                        )}
                        <div
                          data-toolbar-row-zone="left"
                          data-toolbar-row-id={id}
                          className={`flex items-center justify-between gap-1 rounded-lg border px-1.5 py-1 transition-all ${
                            isFixed
                              ? 'border-rose-400/40 bg-rose-500/[0.12]'
                              : isDragging
                                ? 'scale-[0.98] border-rose-400 bg-rose-500/20 opacity-60'
                                : 'border-rose-400/25 bg-rose-500/[0.07]'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            {isFixed ? (
                              <span
                                title={tr('Her zaman sabit', 'Always pinned')}
                                className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-rose-300"
                              >
                                <Lock className="h-3 w-3" />
                              </span>
                            ) : (
                              <button
                                type="button"
                                onPointerDown={(e) => startToolbarDrag(e, id, 'left')}
                                title={tr('Kaydırarak yer değiştir', 'Drag to reorder')}
                                aria-label={tr('Kaydırarak yer değiştir', 'Drag to reorder')}
                                className="flex h-6 w-6 shrink-0 touch-none cursor-grab items-center justify-center rounded text-white/55 hover:bg-white/10 hover:text-white active:cursor-grabbing"
                              >
                                <GripVertical className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <Icon className={`h-3.5 w-3.5 shrink-0 ${meta.accentClass}`} />
                            <span className="truncate text-[10px] font-bold text-white/90">
                              {tr(meta.shortTr, meta.shortEn)}
                            </span>
                          </div>
                          {isFixed ? (
                            <span className="shrink-0 rounded border border-rose-400/35 bg-rose-500/15 px-1.5 py-0.5 text-[8.5px] font-extrabold uppercase tracking-wide text-rose-200">
                              {tr('Sabit', 'Fixed')}
                            </span>
                          ) : (
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() => pinToolToZone(id, 'right')}
                                title={tr('Sağ üst bara taşı', 'Move to right top bar')}
                                aria-label={tr('Sağ üst bara taşı', 'Move to right top bar')}
                                className="rounded border border-emerald-400/35 bg-emerald-500/14 px-1.5 py-1 text-[9px] font-extrabold text-emerald-200 hover:bg-emerald-500/24"
                              >
                                {tr('Sağ', 'Right')}
                              </button>
                              <button
                                type="button"
                                onClick={() => pinToolToZone(id, 'hidden')}
                                title={tr('Gizli tepsiye al', 'Move to hidden tray')}
                                aria-label={tr('Gizli tepsiye al', 'Move to hidden tray')}
                                className="flex h-7 w-7 items-center justify-center rounded bg-white/[0.08] text-white/80 hover:bg-white/16 hover:text-white"
                              >
                                <EyeOff className="h-3 w-3" />
                              </button>
                            </div>
                          )}
                        </div>
                        {isDropTarget && toolbarDrag.insertAfter && (
                          <div className="mt-1 h-0.5 rounded-full bg-rose-400" />
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Section 2: Right Upper Bar */}
                <div
                  data-toolbar-zone="right"
                  className={`space-y-1 rounded-xl p-1 transition-colors ${
                    toolbarDrag && toolbarDrag.overZone === 'right'
                      ? 'bg-emerald-500/[0.11] ring-1 ring-emerald-400/45'
                      : ''
                  }`}
                >
                  <p className="px-1 text-[9.5px] font-extrabold uppercase tracking-wider text-emerald-300">
                    {tr(`Sağ Üst Bar (${rightPinnedTools.length})`, `Right Top Bar (${rightPinnedTools.length})`)}
                  </p>
                  {rightPinnedTools.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-white/[0.1] px-2 py-2 text-[9.5px] text-white/45">
                      {tr(
                        'Aracı buraya sürükle veya aşağıdan "Sağ" ile ekle.',
                        'Drag a tool here or tap "Right" below.'
                      )}
                    </p>
                  ) : (
                    rightPinnedTools.map((id) => {
                      const meta = toolMetaMap[id];
                      const Icon = meta.icon;
                      const isDragging = toolbarDrag?.id === id;
                      const isDropTarget =
                        toolbarDrag &&
                        toolbarDrag.id !== id &&
                        toolbarDrag.overZone === 'right' &&
                        toolbarDrag.overTargetId === id;
                      return (
                        <div key={id} className="relative">
                          {isDropTarget && !toolbarDrag.insertAfter && (
                            <div className="mb-1 h-0.5 rounded-full bg-emerald-400" />
                          )}
                          <div
                            data-toolbar-row-zone="right"
                            data-toolbar-row-id={id}
                            className={`flex items-center justify-between gap-1 rounded-lg border px-1.5 py-1 transition-all ${
                              isDragging
                                ? 'scale-[0.98] border-emerald-300 bg-emerald-500/20 opacity-60'
                                : 'border-emerald-400/25 bg-emerald-500/[0.08]'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-1.5">
                              <button
                                type="button"
                                onPointerDown={(e) => startToolbarDrag(e, id, 'right')}
                                title={tr('Kaydırarak yer değiştir', 'Drag to reorder')}
                                aria-label={tr('Kaydırarak yer değiştir', 'Drag to reorder')}
                                className="flex h-6 w-6 shrink-0 touch-none cursor-grab items-center justify-center rounded text-white/55 hover:bg-white/10 hover:text-white active:cursor-grabbing"
                              >
                                <GripVertical className="h-3.5 w-3.5" />
                              </button>
                              <Icon className={`h-3.5 w-3.5 shrink-0 ${meta.accentClass}`} />
                              <span className="truncate text-[10px] font-bold text-white/90">
                                {tr(meta.shortTr, meta.shortEn)}
                              </span>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() => pinToolToZone(id, 'left')}
                                title={tr('Sol üst bara taşı', 'Move to left top bar')}
                                aria-label={tr('Sol üst bara taşı', 'Move to left top bar')}
                                className="rounded border border-rose-400/35 bg-rose-500/14 px-1.5 py-1 text-[9px] font-extrabold text-rose-200 hover:bg-rose-500/24"
                              >
                                {tr('Sol', 'Left')}
                              </button>
                              <button
                                type="button"
                                onClick={() => pinToolToZone(id, 'hidden')}
                                title={tr('Gizli tepsiye al', 'Move to hidden tray')}
                                aria-label={tr('Gizli tepsiye al', 'Move to hidden tray')}
                                className="flex h-7 w-7 items-center justify-center rounded bg-white/[0.08] text-white/80 hover:bg-white/16 hover:text-white"
                              >
                                <EyeOff className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                          {isDropTarget && toolbarDrag.insertAfter && (
                            <div className="mt-1 h-0.5 rounded-full bg-emerald-400" />
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Section 3: In Hidden Tray */}
                <div
                  data-toolbar-zone="hidden"
                  className={`space-y-1 rounded-xl p-1 pt-0.5 transition-colors ${
                    toolbarDrag && toolbarDrag.overZone === 'hidden'
                      ? 'bg-white/[0.08] ring-1 ring-white/25'
                      : ''
                  }`}
                >
                  <p className="px-1 text-[9.5px] font-extrabold uppercase tracking-wider text-white/65">
                    {tr(`Gizli Tepside (${hiddenTools.length})`, `In Hidden Tray (${hiddenTools.length})`)}
                  </p>
                  {hiddenTools.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-white/[0.08] px-2 py-2 text-[9.5px] text-white/40">
                      {tr(
                        'Üst bardan bir aracı gizlemek için buraya sürükle.',
                        'Drag a tool here to hide it from the top bar.'
                      )}
                    </p>
                  ) : (
                    hiddenTools.map((id) => {
                      const meta = toolMetaMap[id];
                      const Icon = meta.icon;
                      const isDragging = toolbarDrag?.id === id;
                      return (
                        <div
                          key={id}
                          data-toolbar-row-zone="hidden"
                          data-toolbar-row-id={id}
                          className={`flex items-center justify-between gap-1.5 rounded-lg border px-1.5 py-1 transition-all ${
                            isDragging
                              ? 'scale-[0.98] border-white/30 bg-white/12 opacity-60'
                              : id === 'delete'
                                ? 'border-amber-400/30 bg-amber-500/[0.08]'
                                : 'border-white/[0.06] bg-white/[0.03]'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            <button
                              type="button"
                              onPointerDown={(e) => startToolbarDrag(e, id, 'hidden')}
                              title={tr('Üst bara sürükle', 'Drag to top bar')}
                              aria-label={tr('Üst bara sürükle', 'Drag to top bar')}
                              className="flex h-6 w-6 shrink-0 touch-none cursor-grab items-center justify-center rounded text-white/45 hover:bg-white/10 hover:text-white active:cursor-grabbing"
                            >
                              <GripVertical className="h-3.5 w-3.5" />
                            </button>
                            <Icon className={`h-3.5 w-3.5 shrink-0 ${meta.accentClass}`} />
                            <span className="truncate text-[10px] font-semibold text-white/75">
                              {tr(meta.shortTr, meta.shortEn)}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => pinToolToZone(id, 'left')}
                              title={tr('Sol Üst Bara Ekle', 'Pin to Left Top Bar')}
                              aria-label={tr('Sol Üst Bara Ekle', 'Pin to Left Top Bar')}
                              className="flex h-7 items-center gap-0.5 rounded border border-rose-400/35 bg-rose-500/14 px-1.5 text-[9px] font-extrabold text-rose-200 hover:bg-rose-500/24"
                            >
                              <Pin className="h-2.5 w-2.5" />
                              <span>{tr('Sol', 'Left')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => pinToolToZone(id, 'right')}
                              title={tr('Sağ Üst Bara Ekle', 'Pin to Right Top Bar')}
                              aria-label={tr('Sağ Üst Bara Ekle', 'Pin to Right Top Bar')}
                              className="flex h-7 items-center gap-0.5 rounded border border-emerald-400/35 bg-emerald-500/14 px-1.5 text-[9px] font-extrabold text-emerald-200 hover:bg-emerald-500/24"
                            >
                              <Pin className="h-2.5 w-2.5" />
                              <span>{tr('Sağ', 'Right')}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* Experimental Video-Audio Track Layout Switcher (Inside Gizli Öğeler — zero extra bars on timeline) */}
            {expTimelineAudioLayoutEnabled && !trayEditMode && (
              <div className="mt-1.5 border-t border-white/[0.08] pt-1.5">
                <div className="mb-1 flex items-center justify-between gap-1.5 px-0.5">
                  <span className="text-[9px] font-extrabold uppercase tracking-wider text-white/65">
                    {tr('Ses-Video Düzeni', 'Audio-Video Layout')}
                  </span>
                  <span className="font-mono-num text-[8.5px] font-bold text-[#7DD3FC]">
                    {EXP_TIMELINE_AUDIO_LAYOUTS.find((o) => o.id === activeAudioLayoutMode)?.stackTag}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {EXP_TIMELINE_AUDIO_LAYOUTS.map((opt) => {
                    const isSel = activeAudioLayoutMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={isSel}
                        title={`${isTr ? opt.labelTr : opt.labelEn} — ${isTr ? opt.descTr : opt.descEn}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onChangeTimelineAudioLayoutMode?.(opt.id);
                        }}
                        className={`flex flex-col items-center justify-center gap-0.5 rounded-lg border px-1 py-1 text-center transition-all active:scale-[0.98] ${
                          isSel
                            ? 'border-[#F43F5E]/60 bg-[#F43F5E]/16 text-white shadow-[0_0_8px_rgba(244,63,94,0.2)]'
                            : 'border-white/[0.07] bg-white/[0.03] text-white/75 hover:border-white/[0.16] hover:bg-white/[0.07] hover:text-white'
                        }`}
                      >
                        <TimelineAudioLayoutIcon mode={opt.id} className="h-3.5 w-5 shrink-0" />
                        <span className="w-full whitespace-nowrap break-normal py-[1px] text-[8.5px] font-bold leading-[1.3] tracking-tight">
                          {isTr ? opt.shortTr : opt.shortEn}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {activeAudioLayoutMode === 'embedded' && attachedOrigClips.length > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const allTracks = [0, ...pipRowIndices].filter(
                        (ti) => (attachedOrigByVideoTrack[ti]?.length ?? 0) > 0
                      );
                      const allOpen = allTracks.every((ti) => Boolean(expandedAttachedRows[ti]));
                      const next: Record<number, boolean> = {};
                      for (const ti of allTracks) next[ti] = !allOpen;
                      setExpandedAttachedRows(next);
                    }}
                    className="mt-1 flex w-full items-center justify-center gap-1 rounded-lg border border-[#34D399]/35 bg-[#10B981]/12 px-1.5 py-1 text-[9px] font-bold text-[#6EE7B7] transition-colors hover:bg-[#10B981]/22 active:scale-[0.98]"
                  >
                    <AudioLines className="h-2.5 w-2.5 shrink-0" />
                    <span>
                      {[0, ...pipRowIndices]
                        .filter((ti) => (attachedOrigByVideoTrack[ti]?.length ?? 0) > 0)
                        .every((ti) => Boolean(expandedAttachedRows[ti]))
                        ? tr('Tüm Bağlı Sesleri Kapat', 'Collapse All Attached Audio')
                        : tr('Tüm Bağlı Sesleri Aç', 'Expand All Attached Audio')}
                    </span>
                  </button>
                )}
              </div>
            )}

            {/* Experimental 6 Audio Waveform Styles Switcher (Inside Gizli Öğeler) */}
            {expTimelineWaveformStyleEnabled && !trayEditMode && (() => {
              const activeWaveMeta =
                EXP_TIMELINE_WAVEFORM_STYLES.find((o) => o.id === activeWaveformStyle) ??
                EXP_TIMELINE_WAVEFORM_STYLES[1];
              return (
              <div className="mt-1.5 border-t border-white/[0.08] pt-1.5">
                <div className="mb-1 flex items-center justify-between gap-1.5 px-0.5">
                  <span className="text-[9px] font-extrabold uppercase tracking-wider text-white/65">
                    {tr('Ses Dalga Formu', 'Audio Waveform')}
                  </span>
                  <span className={`text-[8.5px] font-bold ${activeWaveMeta.glowTextCls}`}>
                    {isTr ? activeWaveMeta.shortTr : activeWaveMeta.shortEn}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {EXP_TIMELINE_WAVEFORM_STYLES.map((opt) => {
                    const isSel = activeWaveformStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={isSel}
                        title={`${isTr ? opt.labelTr : opt.labelEn} — ${isTr ? opt.descTr : opt.descEn}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onChangeTimelineWaveformStyle?.(opt.id);
                        }}
                        className={`flex flex-col items-center justify-center gap-0.5 rounded-lg border px-1 py-1 text-center transition-all active:scale-[0.97] ${
                          isSel
                            ? opt.selectedPillCls
                            : 'border-white/[0.07] bg-white/[0.03] text-white/75 hover:border-white/[0.16] hover:bg-white/[0.07] hover:text-white'
                        }`}
                      >
                        <TimelineWaveformPreviewIcon
                          style={opt.id}
                          compact={true}
                          className="h-3.5 w-full"
                        />
                        <span className="w-full whitespace-nowrap break-normal py-[1px] text-[8.5px] font-bold leading-[1.3] tracking-tight">
                          {isTr ? opt.shortTr : opt.shortEn}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
              );
            })()}

            {/* Quick-Add Strip Visibility Toggle (+ Video / + PiP / + Ses / + Metin / Filigran) */}
            <div className="mt-1.5 border-t border-white/[0.08] pt-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowQuickAddBar((prev) => !prev);
                }}
                className="flex w-full items-center justify-between gap-1.5 rounded-lg border border-white/[0.07] bg-white/[0.03] px-2 py-1 text-left transition-colors hover:border-white/[0.15] hover:bg-white/[0.06]"
              >
                <div className="flex min-w-0 items-center gap-1 text-[9.5px] font-bold text-white/90">
                  <Plus className="h-2.5 w-2.5 shrink-0 text-[#38BDF8]" />
                  <span className="truncate">{tr('Alt Ekleme Çubuğu', 'Bottom Quick-Add Bar')}</span>
                </div>
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-3.5 w-7 shrink-0 items-center rounded-full border transition-colors ${
                    showQuickAddBar
                      ? 'border-[#38BDF8]/60 bg-[#38BDF8]/30'
                      : 'border-white/[0.12] bg-white/[0.08]'
                  }`}
                >
                  <span
                    className={`h-2.5 w-2.5 rounded-full transition-transform ${
                      showQuickAddBar
                        ? 'translate-x-[13px] bg-[#38BDF8] shadow-[0_0_6px_#38BDF8]'
                        : 'translate-x-[2px] bg-[#9CA3AF]/75'
                    }`}
                  />
                </span>
              </button>
            </div>
          </div>,
          document.body
        )
      : null;

  // Floating Corner Quick-Add & Track-Row Pop-up (Portal)
  const floatingAddPortal =
    fabAnchor && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={fabMenuRef}
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              ...(fabAnchor.bottom !== undefined ? {bottom: `${fabAnchor.bottom}px`} : {}),
              ...(fabAnchor.top !== undefined
                ? {top: `max(calc(var(--morph-safe-top, 0px) + 56px), ${fabAnchor.top}px)`}
                : {}),
              right: `${fabAnchor.right}px`,
              width: '264px',
              maxHeight:
                fabAnchor.bottom !== undefined
                  ? `max(140px, calc(100dvh - var(--morph-safe-top, 0px) - 64px - ${fabAnchor.bottom}px))`
                  : 'calc(100dvh - var(--morph-safe-top, 0px) - 72px)',
              zIndex: 9998,
            }}
            className="morph-nle-scroll overflow-y-auto rounded-2xl border border-white/[0.14] bg-[#14141A]/96 p-2.5 text-white shadow-[0_16px_46px_rgba(0,0,0,0.84)] backdrop-blur-xl"
          >
            {/* Section 1: Quick Add Media & Overlays (from bottom strip icons) */}
            <div className="mb-1.5 flex items-center justify-between px-0.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-white/55">
                {tr('Hızlı Ekle', 'Quick Add')}
              </span>
              <button
                type="button"
                onClick={() => setFabAnchor(null)}
                aria-label={tr('Kapat', 'Close')}
                className="flex h-8 w-8 items-center justify-center rounded-md text-white/65 hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              <button
                type="button"
                title={tr('Video Ekle', 'Add Video')}
                aria-label={tr('Video Ekle', 'Add Video')}
                onClick={() => {
                  setFabAnchor(null);
                  onImportVideos(0);
                }}
                className="flex h-10 items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.03] text-white/85 transition-all hover:border-[#F43F5E]/45 hover:bg-[#F43F5E]/12 hover:text-[#FB7185] active:scale-95"
              >
                <FilePlus2 className="h-[18px] w-[18px] text-[#FB7185]" />
              </button>

              <button
                type="button"
                title={tr('Video / PiP Ekle', 'Add Video / PiP')}
                aria-label={tr('Video / PiP Ekle', 'Add Video / PiP')}
                onClick={() => {
                  setFabAnchor(null);
                  onImportVideos(1);
                }}
                className="flex h-10 items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.03] text-white/85 transition-all hover:border-[#C084FC]/45 hover:bg-[#C084FC]/12 hover:text-[#D8B4FE] active:scale-95"
              >
                <PictureInPicture2 className="h-[18px] w-[18px] text-[#C084FC]" />
              </button>

              <button
                type="button"
                title={tr('Ses Ekle', 'Add Audio')}
                aria-label={tr('Ses Ekle', 'Add Audio')}
                onClick={() => {
                  setFabAnchor(null);
                  onQuickAddAudio();
                }}
                className="flex h-10 items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.03] text-white/85 transition-all hover:border-[#34D399]/45 hover:bg-[#34D399]/12 hover:text-[#6EE7B7] active:scale-95"
              >
                <Music className="h-[18px] w-[18px] text-[#34D399]" />
              </button>

              <button
                type="button"
                title={tr('Metin Ekle', 'Add Text')}
                aria-label={tr('Metin Ekle', 'Add Text')}
                onClick={() => {
                  setFabAnchor(null);
                  onQuickAddText();
                }}
                className="flex h-10 items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.03] text-white/85 transition-all hover:border-[#38BDF8]/45 hover:bg-[#38BDF8]/12 hover:text-[#7DD3FC] active:scale-95"
              >
                <Type className="h-[18px] w-[18px] text-[#38BDF8]" />
              </button>

              <button
                type="button"
                title={tr('Filigran', 'Watermark')}
                aria-label={tr('Filigran', 'Watermark')}
                onClick={() => {
                  setFabAnchor(null);
                  onOpenWatermarkTab();
                }}
                className="flex h-10 items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.03] text-white/85 transition-all hover:border-[#FB923C]/45 hover:bg-[#FB923C]/12 hover:text-[#FDBA74] active:scale-95"
              >
                <Stamp className="h-[18px] w-[18px] text-[#FB923C]" />
              </button>
            </div>

            {/* Section 2: Add Empty Track Row (A2..A6, T1..T6, V2..V5) */}
            {onAddTrackRow && (
              <div className="mt-2.5 border-t border-white/[0.08] pt-2">
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    disabled={audioRowCount >= 6}
                    title={tr(`Yeni Ses Satırı Ekle (A${Math.min(6, audioRowCount + 1)})`, `Add Audio Track Row (A${Math.min(6, audioRowCount + 1)})`)}
                    aria-label={tr(`Yeni Ses Satırı Ekle (A${Math.min(6, audioRowCount + 1)})`, `Add Audio Track Row (A${Math.min(6, audioRowCount + 1)})`)}
                    onClick={() => onAddTrackRow('audio')}
                    className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[#34D399]/28 bg-[#34D399]/10 px-2 text-[10px] font-bold text-[#6EE7B7] transition-all hover:border-[#34D399]/55 hover:bg-[#34D399]/18 active:scale-95 disabled:opacity-35"
                  >
                    <Plus className="h-3 w-3 shrink-0" />
                    <Music className="h-3.5 w-3.5 shrink-0" />
                    <span className="font-mono-num rounded bg-black/35 px-1 text-[9px] opacity-90">
                      A{Math.min(6, audioRowCount + 1)}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={textRowCount >= 6}
                    title={tr(`Yeni Metin Satırı Ekle (T${Math.min(6, textRowCount + 1)})`, `Add Text Track Row (T${Math.min(6, textRowCount + 1)})`)}
                    aria-label={tr(`Yeni Metin Satırı Ekle (T${Math.min(6, textRowCount + 1)})`, `Add Text Track Row (T${Math.min(6, textRowCount + 1)})`)}
                    onClick={() => onAddTrackRow('text')}
                    className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[#38BDF8]/28 bg-[#38BDF8]/10 px-2 text-[10px] font-bold text-[#7DD3FC] transition-all hover:border-[#38BDF8]/55 hover:bg-[#38BDF8]/18 active:scale-95 disabled:opacity-35"
                  >
                    <Plus className="h-3 w-3 shrink-0" />
                    <Type className="h-3.5 w-3.5 shrink-0" />
                    <span className="font-mono-num rounded bg-black/35 px-1 text-[9px] opacity-90">
                      T{Math.min(6, textRowCount + 1)}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={pipRowCount >= 4}
                    title={tr(`Yeni Katman Satırı Ekle (V${Math.min(5, pipRowCount + 2)})`, `Add Layer Track Row (V${Math.min(5, pipRowCount + 2)})`)}
                    aria-label={tr(`Yeni Katman Satırı Ekle (V${Math.min(5, pipRowCount + 2)})`, `Add Layer Track Row (V${Math.min(5, pipRowCount + 2)})`)}
                    onClick={() => onAddTrackRow('pip')}
                    className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[#C084FC]/28 bg-[#C084FC]/10 px-2 text-[10px] font-bold text-[#D8B4FE] transition-all hover:border-[#C084FC]/55 hover:bg-[#C084FC]/18 active:scale-95 disabled:opacity-35"
                  >
                    <Plus className="h-3 w-3 shrink-0" />
                    <Layers className="h-3.5 w-3.5 shrink-0" />
                    <span className="font-mono-num rounded bg-black/35 px-1 text-[9px] opacity-90">
                      V{Math.min(5, pipRowCount + 2)}
                    </span>
                  </button>
                </div>

                {/* Section 3: Remove Empty Track Row (any empty A1..A6 when >1 audio row, T1..T6, V1..V5 when >0 pip rows) */}
                {onRemoveEmptyTrackRow && (() => {
                  let emptyPipRow: number | null = null;
                  for (let r = pipRowCount; r >= 1; r -= 1) {
                    if (!allPipClips.some((c) => getClipTrackIndex(c) === r)) {
                      emptyPipRow = r;
                      break;
                    }
                  }
                  if (emptyPipRow === null && pipRowCount >= 1 && v1Clips.length === 0) {
                    emptyPipRow = 0;
                  }
                  let emptyTextRow: number | null = null;
                  for (let r = textRowCount - 1; r >= 0; r -= 1) {
                    if (!project.textClips.some((t) => (t.trackRow ?? 0) === r)) {
                      emptyTextRow = r;
                      break;
                    }
                  }
                  let emptyAudioRow: number | null = null;
                  const minRemovableAudioRow = audioRowCount > 1 ? 0 : 1;
                  for (let r = audioRowCount - 1; r >= minRemovableAudioRow; r -= 1) {
                    const hasInd = independentAudios.some((a) => (a.trackRow ?? 0) === r);
                    const hasAtt = (attachedOrigByAudioRow[r]?.length ?? 0) > 0;
                    if (!hasInd && !hasAtt) {
                      emptyAudioRow = r;
                      break;
                    }
                  }
                  const hasAnyRemovable =
                    emptyPipRow !== null || emptyTextRow !== null || emptyAudioRow !== null;
                  if (!hasAnyRemovable) return null;
                  return (
                    <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        disabled={emptyAudioRow === null}
                        title={
                          emptyAudioRow !== null
                            ? tr(`Boş A${emptyAudioRow + 1} Satırını Sil`, `Delete Empty A${emptyAudioRow + 1} Row`)
                            : tr('Silinecek boş ses satırı yok', 'No empty audio row')
                        }
                        onClick={() => {
                          if (emptyAudioRow !== null) onRemoveEmptyTrackRow('audio', emptyAudioRow);
                        }}
                        className="flex h-9 items-center justify-center gap-1 rounded-xl border border-rose-500/35 bg-rose-500/10 px-1.5 text-[10px] font-bold text-rose-300 transition-all hover:border-rose-400 hover:bg-rose-500/20 hover:text-white active:scale-95 disabled:opacity-30"
                      >
                        <Trash2 className="h-3 w-3 shrink-0" />
                        <span className="font-mono-num rounded bg-black/35 px-1 text-[9px]">
                          {emptyAudioRow !== null ? `A${emptyAudioRow + 1}` : 'A-'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={emptyTextRow === null}
                        title={
                          emptyTextRow !== null
                            ? tr(`Boş T${emptyTextRow + 1} Satırını Sil`, `Delete Empty T${emptyTextRow + 1} Row`)
                            : tr('Silinecek boş metin satırı yok', 'No empty text row')
                        }
                        onClick={() => {
                          if (emptyTextRow !== null) onRemoveEmptyTrackRow('text', emptyTextRow);
                        }}
                        className="flex h-9 items-center justify-center gap-1 rounded-xl border border-rose-500/35 bg-rose-500/10 px-1.5 text-[10px] font-bold text-rose-300 transition-all hover:border-rose-400 hover:bg-rose-500/20 hover:text-white active:scale-95 disabled:opacity-30"
                      >
                        <Trash2 className="h-3 w-3 shrink-0" />
                        <span className="font-mono-num rounded bg-black/35 px-1 text-[9px]">
                          {emptyTextRow !== null ? `T${emptyTextRow + 1}` : 'T-'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={emptyPipRow === null}
                        title={
                          emptyPipRow !== null
                            ? tr(`Boş V${emptyPipRow + 1} Satırını Sil`, `Delete Empty V${emptyPipRow + 1} Row`)
                            : tr('Silinecek boş video satırı yok', 'No empty video row')
                        }
                        onClick={() => {
                          if (emptyPipRow !== null) onRemoveEmptyTrackRow('pip', emptyPipRow);
                        }}
                        className="flex h-9 items-center justify-center gap-1 rounded-xl border border-rose-500/35 bg-rose-500/10 px-1.5 text-[10px] font-bold text-rose-300 transition-all hover:border-rose-400 hover:bg-rose-500/20 hover:text-white active:scale-95 disabled:opacity-30"
                      >
                        <Trash2 className="h-3 w-3 shrink-0" />
                        <span className="font-mono-num rounded bg-black/35 px-1 text-[9px]">
                          {emptyPipRow !== null ? `V${emptyPipRow + 1}` : 'V-'}
                        </span>
                      </button>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>,
          document.body
        )
      : null;

  const renderBondedAudioFooter = (
    clip: TimelineVideoClip,
    trackIdx: number,
    renderedWidthPx: number,
    isParentVideoSelected: boolean,
    rightEndPct: number
  ) => {
    const origVirtualId = `orig:${clip.id}`;
    const isAudSel = selectedLayerType === 'audio' && selectedAudioId === origVirtualId;
    const isV2Plus = trackIdx > 0;
    const laneVisible = isV2Plus ? trackVisibility.a2 : trackVisibility.a1;
    const isAudMuted = project.masterMuted || !laneVisible || clip.muted;
    const bars = getClipWaveformSlice(clip.sourceStart, clip.sourceEnd);
    const hasWave = waveformStatus === 'ready' && bars.length > 0;
    const waveStrokeColor = isAudMuted ? '#FB7185' : isV2Plus ? '#38BDF8' : '#34D399';
    // clip.volume is stored as 0..200 percent (default 100)
    const volPct = Math.round(clip.volume ?? 100);
    const showOutsideDetach = Boolean(
      onDetachPromptAudio && (isAudSel || detachPromptClipId === clip.id)
    );
    const tuckDetachInside = showOutsideDetach && rightEndPct >= 92;

    return (
      <div
        style={{height: `${bondedAudioPx}px`}}
        className="relative z-20 w-full shrink-0"
      >
        <div
          role="button"
          tabIndex={0}
          onClick={(e) => {
            e.stopPropagation();
            if (isRecentScrollPan()) return;
            if (isAudSel) {
              onOpenItemPopup('audio', origVirtualId);
            } else {
              onSelectAudioClip(origVirtualId);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              if (isAudSel) onOpenItemPopup('audio', origVirtualId);
              else onSelectAudioClip(origVirtualId);
            }
          }}
          title={tr(
            `Bitişik V${trackIdx + 1} Sesi · Seçmek için dokun, tekrar dokunarak ses ayarlarını aç`,
            `Docked V${trackIdx + 1} Audio · Tap to select, tap again for audio actions`
          )}
          aria-label={`${tr(`Bitişik V${trackIdx + 1} Sesi`, `Docked V${trackIdx + 1} Audio`)}: ${clip.label}`}
          aria-pressed={isAudSel}
          className={`relative flex h-full w-full cursor-pointer items-center justify-between overflow-hidden rounded-b-md shadow-[inset_0_2px_5px_rgba(0,0,0,0.5)] transition-all focus-visible:outline-none focus-visible:ring-2 ${
            isV2Plus ? 'focus-visible:ring-[#38BDF8]' : 'focus-visible:ring-[#34D399]'
          } ${
            isAudMuted
              ? isAudSel
                ? 'bg-[#260D16] ring-[1.5px] ring-inset ring-rose-400 shadow-[0_0_10px_rgba(251,113,133,0.28)]'
                : 'bg-[#17090E] ring-1 ring-inset ring-rose-400/35 hover:ring-rose-400/60'
              : isV2Plus
                ? isAudSel
                  ? 'bg-[#0D2A40] ring-[1.5px] ring-inset ring-[#38BDF8] shadow-[0_0_10px_rgba(56,189,248,0.3)]'
                  : isParentVideoSelected
                    ? 'bg-[#091C2B] ring-1 ring-inset ring-[#38BDF8]/60 hover:ring-[#38BDF8]/85'
                    : 'bg-[#071522] ring-1 ring-inset ring-[#38BDF8]/35 hover:ring-[#38BDF8]/65'
                : isAudSel
                  ? 'bg-[#0B3025] ring-[1.5px] ring-inset ring-[#34D399] shadow-[0_0_10px_rgba(52,211,153,0.3)]'
                  : isParentVideoSelected
                    ? 'bg-[#071F19] ring-1 ring-inset ring-[#34D399]/60 hover:ring-[#34D399]/85'
                    : 'bg-[#061713] ring-1 ring-inset ring-[#34D399]/35 hover:ring-[#34D399]/65'
          }`}
        >
          {/* Subtle Top Magnetic Seam Highlight */}
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-x-0 top-0 z-10 h-px ${
              isAudMuted
                ? 'bg-rose-400/35'
                : isV2Plus
                  ? 'bg-[#38BDF8]/35'
                  : 'bg-[#34D399]/35'
            }`}
          />

          {/* Edge-to-Edge Continuous High-Resolution Studio SVG Waveform */}
          <TimelineWaveformSvg
            style={bondedWaveformStyle}
            bars={hasWave ? bars : []}
            widthPx={renderedWidthPx}
            color={waveStrokeColor}
            muted={isAudMuted}
            selected={isAudSel}
            className="pointer-events-none absolute inset-0 h-full w-full"
          />

          {/* Left Translucent Channel Tag (A1/A2 + optional Vol % when modified) */}
          <div
            className={`pointer-events-none relative z-10 flex h-full items-center gap-1 bg-gradient-to-r pl-1.5 pr-3 ${
              isAudMuted
                ? 'from-[#17090E]/92 via-[#17090E]/65 to-transparent'
                : isV2Plus
                  ? 'from-[#071522]/92 via-[#071522]/65 to-transparent'
                  : 'from-[#061713]/92 via-[#061713]/65 to-transparent'
            }`}
          >
            {isAudMuted ? (
              <VolumeX className="h-2.5 w-2.5 shrink-0 text-rose-300" />
            ) : (
              <AudioLines
                className={`h-2.5 w-2.5 shrink-0 ${isV2Plus ? 'text-[#38BDF8]' : 'text-[#34D399]'}`}
              />
            )}
            {renderedWidthPx >= 68 && (
              <span
                className={`font-mono-num shrink-0 text-[8.5px] font-black leading-none tracking-wider ${
                  isAudMuted
                    ? 'text-rose-200/90'
                    : isV2Plus
                      ? 'text-[#BAE6FD]'
                      : 'text-[#A7F3D0]'
                }`}
              >
                {`A${trackIdx + 1}`}
              </span>
            )}
            {renderedWidthPx >= 135 && !isAudMuted && volPct !== 100 && (
              <span className="font-mono-num shrink-0 text-[8px] font-bold text-white/65">
                {volPct}%
              </span>
            )}
          </div>

          {/* Right Compact Quick-Menu Button inside Bonded Audio when Selected */}
          {isAudSel && renderedWidthPx >= 64 && (
            <div
              className={`relative z-20 flex h-full items-center bg-gradient-to-l from-black/75 via-black/45 to-transparent pl-3 ${
                tuckDetachInside ? 'pr-10' : 'pr-1'
              }`}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (isRecentScrollPan()) return;
                  onOpenItemPopup('audio', origVirtualId);
                }}
                title={tr('Ses İşlemleri', 'Audio Actions')}
                aria-label={tr('Ses İşlemleri', 'Audio Actions')}
                className={`flex h-4 w-4.5 items-center justify-center rounded bg-black/75 ring-1 hover:bg-black ${
                  isV2Plus
                    ? 'text-[#7DD3FC] ring-[#38BDF8]/40'
                    : 'text-[#6EE7B7] ring-[#34D399]/40'
                }`}
              >
                <MoreHorizontal className="h-2.5 w-2.5" />
              </button>
            </div>
          )}
        </div>

        {/* Outside-Right Custom-Designed Detach Audio Icon Button */}
        {showOutsideDetach && onDetachPromptAudio && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onDetachPromptAudio(clip.id);
            }}
            title={tr(
              'Sesi Ayır · Sesi videodan bağımsız katmana ayır',
              'Detach Audio · Separate audio from video'
            )}
            aria-label={tr('Sesi Ayır', 'Detach Audio')}
            style={
              tuckDetachInside
                ? {right: '4px', top: '50%'}
                : {left: 'calc(100% + 6px)', top: '50%'}
            }
            className="pointer-events-auto absolute z-50 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-[#F43F5E]/70 bg-[#140B11]/95 shadow-[0_4px_14px_rgba(0,0,0,0.65),0_0_10px_rgba(244,63,94,0.32)] backdrop-blur-md transition-transform hover:scale-105 hover:border-[#FB7185] active:scale-95"
          >
            <DetachAudioCustomIcon className="h-[19px] w-[19px]" />
          </button>
        )}
      </div>
    );
  };

  const renderAttachedOrigAudioCards = (clips: TimelineVideoClip[], targetRowIdx: number) =>
    clips.map((clip) => {
      const dur = clipTimelineDuration(clip);
      const leftPct = (clip.timelineStart / safeCanvasDur) * 100;
      const widthPct = Math.max(
        (12 / Math.max(1, trackWidthPx)) * 100,
        (dur / safeCanvasDur) * 100
      );
      const clampedWidthPct = Math.min(100 - Math.max(0, leftPct), widthPct);
      const renderedAttachedWidthPx = (clampedWidthPct / 100) * Math.max(1, trackWidthPx);
      const origVirtualId = `orig:${clip.id}`;
      const isSelected = selectedLayerType === 'audio' && selectedAudioId === origVirtualId;
      const clipTrackIdx = getClipTrackIndex(clip);
      const isV2Plus = clipTrackIdx > 0;
      const isA2PlusRow = targetRowIdx > 0;
      const laneAudible = isA2PlusRow ? trackVisibility.a2 : trackVisibility.a1;
      const isClipMuted = project.masterMuted || !laneAudible || clip.muted;
      const clipBars = getClipWaveformSlice(clip.sourceStart, clip.sourceEnd);

      return (
        <div
          key={`orig-audio-${clip.id}`}
          role="button"
          tabIndex={0}
          aria-label={`${tr('Video sesi', 'Video audio')}: ${clip.label}`}
          aria-pressed={isSelected}
          onPointerDown={(e) => onStartTimelineDrag(e, 'move-audio', origVirtualId)}
          onClick={(e) => {
            e.stopPropagation();
            if (isRecentScrollPan()) return;
            onSelectAudioClip(origVirtualId);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              onSelectAudioClip(origVirtualId);
            }
          }}
          style={{
            left: `${Math.min(94, Math.max(0, leftPct))}%`,
            width: `${clampedWidthPct}%`,
          }}
          className={`absolute inset-y-0.5 flex items-center overflow-hidden rounded-md focus-visible:outline-none focus-visible:ring-2 ${
            isA2PlusRow ? 'focus-visible:ring-[#38BDF8]' : 'focus-visible:ring-[#34D399]'
          } ${
            freeTimelineMode ? 'touch-none' : 'touch-pan-x touch-pan-y'
          } ${
            isA2PlusRow
              ? isSelected
                ? 'z-20 cursor-grab bg-[#123047] ring-2 ring-inset ring-[#38BDF8] shadow-[0_0_12px_rgba(56,189,248,0.35)] active:cursor-grabbing'
                : 'z-10 cursor-grab bg-[#0E2030] ring-1 ring-inset ring-[#38BDF8]/45 hover:ring-[#38BDF8]/80'
              : isSelected
                ? 'z-20 cursor-grab bg-[#10362B] ring-2 ring-inset ring-[#34D399] shadow-[0_0_12px_rgba(52,211,153,0.35)] active:cursor-grabbing'
                : 'z-10 cursor-grab bg-[#0F241F] ring-1 ring-inset ring-[#34D399]/40 hover:ring-[#34D399]/75'
          }`}
        >
          {/* Waveform SVG (supports all 5 selectable waveform styles) */}
          <TimelineWaveformSvg
            style={trackWaveformStyle}
            bars={waveformStatus === 'ready' && clipBars.length > 0 ? clipBars : []}
            widthPx={renderedAttachedWidthPx}
            color={isClipMuted ? '#FB7185' : isA2PlusRow ? '#38BDF8' : '#34D399'}
            muted={isClipMuted}
            selected={isSelected}
            className="pointer-events-none absolute inset-0 h-full w-full opacity-90"
          />

          {/* Inner-Left Audio Icon + Label */}
          <div
            className={`pointer-events-none relative z-10 flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden pl-2 text-[9.5px] font-bold ${
              isA2PlusRow ? 'text-[#E0F2FE]' : 'text-[#A7F3D0]'
            } ${isSelected && widthPct >= 20 ? 'pr-8' : 'pr-2.5'}`}
          >
            <span
              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded ${
                isA2PlusRow
                  ? 'bg-[#38BDF8]/22 text-[#7DD3FC]'
                  : 'bg-[#34D399]/22 text-[#34D399]'
              }`}
            >
              {isClipMuted ? (
                <VolumeX className="h-2.5 w-2.5 text-rose-400" />
              ) : (
                <AudioLines className="h-2.5 w-2.5" />
              )}
            </span>
            <span className="truncate drop-shadow-[0_1px_1px_rgba(0,0,0,0.75)]">
              {isV2Plus
                ? `${clip.label} · V${clipTrackIdx + 1} ${tr('Sesi', 'Audio')}`
                : `${tr('Video Sesi', 'Video Audio')} · ${clip.label}`}
            </span>
            {widthPct >= (isSelected ? 34 : 24) && (
              <span className="font-mono-num ml-auto shrink-0 rounded bg-black/40 px-1 py-[1px] text-[8px] opacity-90">
                {formatSecondsShort(dur)}
              </span>
            )}
          </div>

          {/* Quick Menu on Selected Attached Audio */}
          {isSelected && widthPct >= 20 && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onOpenItemPopup('audio', origVirtualId);
              }}
              title={tr('Ses İşlemleri', 'Audio Actions')}
              aria-label={tr('Ses İşlemleri', 'Audio Actions')}
              className={`absolute right-2 top-1/2 z-25 flex h-4 w-4 -translate-y-1/2 items-center justify-center rounded bg-black/80 hover:bg-black after:absolute after:-inset-2 after:content-[''] ${
                isA2PlusRow ? 'text-[#7DD3FC]' : 'text-[#34D399]'
              }`}
            >
              <MoreHorizontal className="h-2.5 w-2.5" />
            </button>
          )}
        </div>
      );
    });

  const renderDetachPromptForClips = (clips: TimelineVideoClip[]) => {
    if (!detachPromptClipId || !onDetachPromptAudio) return null;
    const promptClip = clips.find((c) => c.id === detachPromptClipId);
    if (!promptClip) return null;
    const dur = clipTimelineDuration(promptClip);
    const startPct = Math.max(0, (promptClip.timelineStart / safeCanvasDur) * 100);
    const widthPct = Math.max(
      (12 / Math.max(1, trackWidthPx)) * 100,
      (dur / safeCanvasDur) * 100
    );
    const endPct = Math.min(100, startPct + widthPct);
    const anchorPct = Math.min(94, Math.max(6, (startPct + endPct) / 2));
    return (
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onDetachPromptAudio(promptClip.id);
        }}
        title={tr(
          'Sesi Ayır · Sesi videodan bağımsız katmana ayır',
          'Detach Audio · Separate audio from video'
        )}
        aria-label={tr('Sesi Ayır', 'Detach Audio')}
        style={{left: `${anchorPct}%`, top: '-3px'}}
        className="pointer-events-auto absolute z-50 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-[#F43F5E]/70 bg-[#140B11]/95 shadow-[0_4px_16px_rgba(0,0,0,0.65),0_0_12px_rgba(244,63,94,0.32)] backdrop-blur-md transition-transform hover:scale-105 hover:border-[#FB7185] active:scale-95"
      >
        <DetachAudioCustomIcon className="h-[22px] w-[22px]" />
      </button>
    );
  };

  const renderPairedAttachedAudioRow = (trackIdx: number) => {
    const clips = attachedOrigByVideoTrack[trackIdx] ?? [];
    if (clips.length === 0) return null;
    const isV2Plus = trackIdx > 0;
    const laneVisible = isV2Plus ? trackVisibility.a2 : trackVisibility.a1;
    const label = `A${trackIdx + 1}`;
    return (
      <div
        key={`paired-audio-${trackIdx}`}
        className={`relative -mt-0.5 rounded-lg transition-all ${
          isDenseTracks ? 'h-6.5' : 'h-8.5'
        } ${
          isV2Plus
            ? 'bg-[#0B1723]/88 shadow-[inset_2px_0_0_rgba(56,189,248,0.7)]'
            : 'bg-[#0A1714]/88 shadow-[inset_2px_0_0_rgba(52,211,153,0.7)]'
        } ${laneVisible && !project.masterMuted ? 'opacity-100' : 'opacity-40'}`}
      >
        <span
          className={`pointer-events-none absolute left-1.5 top-1/2 z-0 -translate-y-1/2 rounded bg-black/50 px-1 py-0.5 text-[8px] font-black tracking-wider ${
            isV2Plus ? 'text-[#7DD3FC]/80' : 'text-[#6EE7B7]/80'
          }`}
        >
          {label}
        </span>
        {renderAttachedOrigAudioCards(clips, trackIdx)}
        {renderDetachPromptForClips(clips)}
      </div>
    );
  };

  return (
    <section
      className={`relative flex flex-col overflow-hidden bg-[#09090B] ${
        isPortraitMode && isInspectorOpen
          ? 'h-[182px] min-h-[168px] shrink-0 border-t border-white/[0.08]'
          : 'min-h-0 flex-1'
      }`}
    >
      {cutMenuPortal}
      {hiddenTrayPortal}
      {floatingAddPortal}
      {scrubPopupPos &&
        typeof document !== 'undefined' &&
        (() => {
          const activeV1 =
            v1Clips.find((c) => playhead >= c.timelineStart && playhead <= clipTimelineEnd(c)) ||
            v1Clips[0];
          const srcDesc = activeV1 ? mediaSources?.get(getClipMediaId(activeV1)) : undefined;
          let previewSrc: string | undefined;
          if (activeV1 && srcDesc) {
            const offsetInClip = Math.max(0, playhead - activeV1.timelineStart) * (activeV1.speed || 1);
            const targetSec = Math.min(
              activeV1.sourceEnd,
              Math.max(activeV1.sourceStart, activeV1.sourceStart + offsetInClip)
            );
            const targetMs = Math.round(targetSec * 1000);
            previewSrc =
              getNearestCachedFilmstripFrame(srcDesc.versionKey, targetMs, 2500) ||
              thumbnails[
                Math.min(
                  thumbnails.length - 1,
                  Math.max(0, Math.floor((playhead / Math.max(0.1, safeCanvasDur)) * thumbnails.length))
                )
              ];
          } else if (thumbnails.length > 0) {
            previewSrc =
              thumbnails[
                Math.min(
                  thumbnails.length - 1,
                  Math.max(0, Math.floor((playhead / Math.max(0.1, safeCanvasDur)) * thumbnails.length))
                )
              ];
          }
          const clampedX = Math.min(
            Math.max(82, scrubPopupPos.x),
            (typeof window !== 'undefined' ? window.innerWidth : 390) - 82
          );
          const popupTop = Math.max(getSafeTopHeaderPx(), scrubPopupPos.y - 108);
          return createPortal(
            <div
              style={{
                left: `${clampedX}px`,
                top: `max(calc(var(--morph-safe-top, 0px) + 56px), ${popupTop}px)`,
              }}
              className="pointer-events-none fixed z-[120] -translate-x-1/2 overflow-hidden rounded-xl border border-white/20 bg-[#09090B] shadow-[0_12px_32px_rgba(0,0,0,0.85)]"
            >
              <div className="relative h-[82px] w-[146px] bg-black">
                {previewSrc ? (
                  <img
                    src={previewSrc}
                    alt=""
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-[10.5px] font-semibold text-white/65">
                    {formatSecondsShort(playhead)}
                  </div>
                )}
                <div className="font-mono-num absolute bottom-1 right-1 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {formatSecondsShort(playhead)}
                </div>
              </div>
            </div>,
            document.body
          );
        })()}
      {/* Context-Aware Action Bar (Compact 360px+ Fit + Show Hidden Tools ^ Trigger + Zoom + Landscape Height) */}
      <div
        className={`relative z-20 flex w-full max-w-full shrink-0 items-center justify-between overflow-x-hidden border-b border-white/[0.08] bg-[#0E0E11] ${
          isCompactLandscape
            ? 'h-8 gap-[3px] px-1'
            : 'h-[var(--ve-tl-bar-h,36px)] gap-[3px] px-1 sm:gap-1.5 sm:px-2'
        }`}
      >
        <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-[3px] overflow-x-auto pr-[2px] sm:gap-1.5 sm:pr-1">
          {/* Active Layer Indicator (Icon-Only so all pinned tools incl. Magnet fit cleanly on 360px+) */}
          <span
            title={tr(`Aktif Katman: ${activeLayerMeta.label}`, `Active Layer: ${activeLayerMeta.label}`)}
            aria-label={tr(`Aktif Katman: ${activeLayerMeta.label}`, `Active Layer: ${activeLayerMeta.label}`)}
            style={{
              color: activeLayerMeta.color,
              borderColor: `${activeLayerMeta.color}48`,
              backgroundColor: `${activeLayerMeta.color}14`,
            }}
            className={`flex shrink-0 items-center justify-center rounded-lg border ${
              isCompactLandscape
                ? 'h-7 w-[min(28px,var(--ve-tl-btn-w,28px))]'
                : 'h-[var(--ve-tl-btn,30px)] w-[var(--ve-tl-btn-w,30px)] sm:w-[var(--ve-tl-btn,30px)]'
            }`}
          >
            <ActiveLayerIcon className="h-3.5 w-3.5" />
          </span>

          {/* User-Customizable Pinned Tools */}
          {pinnedTools.map((toolId) => renderPinnedToolbarTool(toolId))}
        </div>

        {/* Right: User-Customizable Right Upper Bar Tools + Quick-Add (+), Show Hidden Tools (^) Trigger + Dedicated Timeline Zoom + Landscape Height */}
        <div className="flex shrink-0 items-center gap-[3px] border-l border-white/[0.08] pl-[4px] sm:gap-1.5 sm:pl-1.5">
          {rightPinnedTools.length > 0 && (
            <div className="no-scrollbar flex max-w-[44vw] items-center gap-[3px] overflow-x-auto pr-[2px] sm:max-w-none sm:gap-1.5">
              {rightPinnedTools.map((toolId) => renderPinnedToolbarTool(toolId))}
            </div>
          )}
          <button
            ref={fabTriggerRef}
            type="button"
            onClick={toggleFloatingAddPopup}
            title={
              fabAnchor
                ? tr('Ekleme Menüsünü Kapat', 'Close Quick-Add Menu')
                : tr('Medya, Katman & Satır Ekle', 'Add Media, Layer & Track Row')
            }
            aria-label={tr('Medya ve Satır Ekle', 'Add Media and Track Row')}
            className={`flex items-center justify-center rounded-lg border transition-all active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
              isCompactLandscape
                ? 'h-7 w-7'
                : 'h-[var(--ve-tl-btn,30px)] w-[var(--ve-tl-btn-w,30px)] sm:w-[var(--ve-tl-btn,30px)]'
            } ${
              fabAnchor
                ? 'border-[#F43F5E] bg-[#F43F5E] text-white shadow-[0_0_12px_rgba(244,63,94,0.45)]'
                : 'border-[#F43F5E]/40 bg-[#F43F5E]/15 text-[#FB7185] hover:border-[#F43F5E]/65 hover:bg-[#F43F5E]/24 hover:text-white'
            }`}
          >
            <Plus
              className={`h-3.5 w-3.5 stroke-[2.6] transition-transform duration-200 sm:h-4 sm:w-4 ${
                fabAnchor ? 'rotate-45' : ''
              }`}
            />
          </button>

          <button
            ref={trayTriggerRef}
            type="button"
            onClick={toggleHiddenTray}
            title={
              trayAnchor
                ? tr('Gizli Öğeleri Kapat', 'Close Hidden Tools')
                : tr('Gizli Öğeleri Göster & Düzenle', 'Show Hidden Tools & Customize')
            }
            aria-label={
              trayAnchor
                ? tr('Gizli Öğeleri Kapat', 'Close Hidden Tools')
                : tr('Gizli Öğeleri Göster & Düzenle', 'Show Hidden Tools & Customize')
            }
            aria-expanded={Boolean(trayAnchor)}
            className={`relative flex items-center justify-center rounded-lg border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
              isCompactLandscape
                ? 'h-7 w-7'
                : 'h-[var(--ve-tl-btn,30px)] w-[var(--ve-tl-btn-w,30px)] sm:w-[var(--ve-tl-btn,30px)]'
            } ${
              trayAnchor
                ? 'border-[#38BDF8]/50 bg-[#38BDF8]/18 text-[#38BDF8]'
                : 'border-white/[0.09] bg-white/[0.03] text-white/70 hover:border-white/[0.16] hover:bg-white/[0.08] hover:text-white'
            }`}
          >
            <ChevronUp
              className={`h-3.5 w-3.5 transition-transform duration-200 sm:h-4 sm:w-4 ${
                trayAnchor ? 'rotate-180' : ''
              }`}
            />
            {(hasActiveHiddenTool ||
              (expTimelineAudioLayoutEnabled && activeAudioLayoutMode !== 'classic') ||
              expTimelineWaveformStyleEnabled) &&
              !trayAnchor && (
              <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#38BDF8] shadow-[0_0_6px_#38BDF8]" />
            )}
          </button>

          {/* Dedicated Timeline Magnifier Zoom & Marker/Multi-Select/Keyframe Controls (Landscape/Desktop only; in Portrait mode these live in the flush bottom utility bar above the bottom dock) */}
          {!isPortraitMode && (
            <>
              <div
                className={`flex items-center rounded-lg border border-white/[0.09] bg-white/[0.03] p-[2px] ${
                  isCompactLandscape ? 'h-7' : 'h-[var(--ve-tl-btn,30px)]'
                }`}
              >
                <StudioTooltipBtn
                  tooltip={tr(
                    `Zaman Çizelgesini Uzaklaştır (%${zoomPercent})`,
                    `Zoom Out Timeline (${zoomPercent}%)`
                  )}
                  align="right"
                  disabled={timelineZoom <= 0.25}
                  onClick={onZoomOut}
                  className={`relative flex items-center justify-center rounded-[6px] text-white/70 transition-colors hover:bg-white/[0.08] hover:text-white disabled:opacity-25 after:absolute after:-inset-1 after:content-[''] ${
                    isCompactLandscape
                      ? 'h-6 w-6'
                      : 'h-[var(--ve-tl-inner,26px)] w-[var(--ve-tl-inner-w,26px)] sm:w-[var(--ve-tl-inner,26px)]'
                  }`}
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </StudioTooltipBtn>

                <StudioTooltipBtn
                  tooltip={tr(
                    `Yakınlaştırma: %${zoomPercent}${timelineZoom !== 1 ? ' · Sıfırlamak için dokun' : ''}`,
                    `Timeline Zoom: ${zoomPercent}%${timelineZoom !== 1 ? ' · Tap to reset' : ''}`
                  )}
                  align="right"
                  onClick={onResetZoom}
                  className={`relative flex items-center justify-center gap-[1.5px] rounded-[6px] px-[3px] transition-colors hover:bg-white/[0.08] after:absolute after:-inset-1 after:content-[''] min-[390px]:gap-[2px] min-[390px]:px-1 ${
                    isCompactLandscape ? 'h-6' : 'h-[var(--ve-tl-inner,26px)] sm:px-1.5'
                  }`}
                >
                  {[0, 1, 2, 3].map((idx) => (
                    <span
                      key={idx}
                      className={`h-2.5 w-[2px] rounded-full transition-colors min-[390px]:w-[2.5px] ${
                        idx <= zoomStepIndex ? 'bg-[#FB7185]' : 'bg-white/25'
                      }`}
                    />
                  ))}
                </StudioTooltipBtn>

                <StudioTooltipBtn
                  tooltip={tr(
                    `Zaman Çizelgesini Yakınlaştır (%${zoomPercent})`,
                    `Zoom In Timeline (${zoomPercent}%)`
                  )}
                  align="right"
                  disabled={timelineZoom >= 8}
                  onClick={onZoomIn}
                  className={`relative flex items-center justify-center rounded-[6px] text-white/70 transition-colors hover:bg-white/[0.08] hover:text-white disabled:opacity-25 after:absolute after:-inset-1 after:content-[''] ${
                    isCompactLandscape
                      ? 'h-6 w-[min(24px,var(--ve-tl-inner-w,24px))]'
                      : 'h-[var(--ve-tl-inner,26px)] w-[var(--ve-tl-inner-w,26px)] sm:w-[var(--ve-tl-inner,26px)]'
                  }`}
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </StudioTooltipBtn>

                {/* VE-17: One-tap Zoom-to-Fit */}
                <StudioTooltipBtn
                  tooltip={tr('Tümüne Sığdır (Zoom-to-Fit)', 'Zoom to Fit')}
                  align="right"
                  onClick={onZoomToFit ?? onResetZoom}
                  className={`relative flex items-center justify-center rounded-[6px] text-white/70 transition-colors hover:bg-white/[0.08] hover:text-white after:absolute after:-inset-1 after:content-[''] ${
                    isCompactLandscape
                      ? 'h-6 w-[min(24px,var(--ve-tl-inner-w,24px))]'
                      : 'h-[var(--ve-tl-inner,26px)] w-[var(--ve-tl-inner-w,26px)] sm:w-[var(--ve-tl-inner,26px)]'
                  }`}
                >
                  <Maximize2 className="h-3 w-3" />
                </StudioTooltipBtn>
              </div>

              {/* VE-07/VE-09/VE-13: Compact Marker, Multi-Select & Keyframe Prev/Next Controls */}
              {(onAddMarkerAtPlayhead || onToggleMultiSelectMode || (onJumpKeyframe && selectedClip && selectedClip.keyframes.length > 0)) && (
                <div
                  className={`flex items-center gap-0.5 rounded-lg border border-white/[0.09] bg-white/[0.03] p-[2px] ${
                    isCompactLandscape ? 'h-7' : 'h-[var(--ve-tl-btn,30px)]'
                  }`}
                >
                  {onAddMarkerAtPlayhead && (
                    <StudioTooltipBtn
                      tooltip={tr('İmlece Bölüm İşaretçisi Ekle', 'Add Chapter Marker at Playhead')}
                      align="right"
                      onClick={onAddMarkerAtPlayhead}
                      className={`flex items-center justify-center rounded-[6px] text-amber-300/85 transition-colors hover:bg-amber-400/15 hover:text-amber-200 ${
                        isCompactLandscape ? 'h-6 w-6' : 'h-[var(--ve-tl-inner,26px)] w-[var(--ve-tl-inner-w,26px)]'
                      }`}
                    >
                      <BookmarkPlus className="h-3.5 w-3.5" />
                    </StudioTooltipBtn>
                  )}
                  {onToggleMultiSelectMode && (
                    <StudioTooltipBtn
                      tooltip={
                        multiSelectMode
                          ? tr(`Çoklu Seçim Açık (${selectedClipIds.length})`, `Multi-Select ON (${selectedClipIds.length})`)
                          : tr('Çoklu Klip Seçimi', 'Multi-Clip Select')
                      }
                      align="right"
                      onClick={onToggleMultiSelectMode}
                      className={`relative flex items-center justify-center rounded-[6px] transition-colors ${
                        isCompactLandscape ? 'h-6 w-6' : 'h-[var(--ve-tl-inner,26px)] w-[var(--ve-tl-inner-w,26px)]'
                      } ${
                        multiSelectMode || selectedClipIds.length > 1
                          ? 'bg-[#38BDF8]/25 text-[#7DD3FC]'
                          : 'text-white/70 hover:bg-white/[0.08] hover:text-white'
                      }`}
                    >
                      <CheckSquare className="h-3.5 w-3.5" />
                      {selectedClipIds.length > 1 && (
                        <span className="font-mono-num absolute -right-0.5 -top-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-[#38BDF8] px-0.5 text-[8px] font-black text-slate-950">
                          {selectedClipIds.length}
                        </span>
                      )}
                    </StudioTooltipBtn>
                  )}
                  {onJumpKeyframe && selectedClip && selectedClip.keyframes.length > 0 && (
                    <>
                      <StudioTooltipBtn
                        tooltip={tr('Önceki Anahtar Kare', 'Previous Keyframe')}
                        align="right"
                        onClick={() => onJumpKeyframe(-1)}
                        className={`flex items-center justify-center rounded-[6px] text-[#FB7185] transition-colors hover:bg-[#F43F5E]/20 ${
                          isCompactLandscape ? 'h-6 w-5' : 'h-[var(--ve-tl-inner,26px)] w-5'
                        }`}
                      >
                        <ChevronLeft className="h-3 w-3" />
                      </StudioTooltipBtn>
                      <Diamond className="h-2.5 w-2.5 shrink-0 text-[#FB7185]" />
                      <StudioTooltipBtn
                        tooltip={tr('Sonraki Anahtar Kare', 'Next Keyframe')}
                        align="right"
                        onClick={() => onJumpKeyframe(1)}
                        className={`flex items-center justify-center rounded-[6px] text-[#FB7185] transition-colors hover:bg-[#F43F5E]/20 ${
                          isCompactLandscape ? 'h-6 w-5' : 'h-[var(--ve-tl-inner,26px)] w-5'
                        }`}
                      >
                        <ChevronRight className="h-3 w-3" />
                      </StudioTooltipBtn>
                    </>
                  )}
                </div>
              )}
            </>
          )}

          {/* Mobile Landscape Timeline Height Presets (Collapsed / Compact / Expanded) */}
          {isCompactLandscape && onSetLandscapeTimelineState && (
            <div className="flex h-7 items-center rounded-lg border border-white/[0.09] bg-white/[0.03] p-[2px]">
              <button
                type="button"
                disabled={landscapeTimelineState === 'collapsed'}
                onClick={() =>
                  onSetLandscapeTimelineState(
                    landscapeTimelineState === 'expanded' ? 'compact' : 'collapsed'
                  )
                }
                title={tr('Zaman çizelgesini küçült', 'Shrink timeline')}
                aria-label={tr('Zaman çizelgesini küçült', 'Shrink timeline')}
                className="flex h-[22px] w-5 items-center justify-center rounded-[6px] text-white/70 transition-colors hover:bg-white/[0.08] hover:text-white disabled:opacity-25"
              >
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={landscapeTimelineState === 'expanded'}
                onClick={() =>
                  onSetLandscapeTimelineState(
                    landscapeTimelineState === 'collapsed' ? 'compact' : 'expanded'
                  )
                }
                title={tr('Zaman çizelgesini genişlet', 'Expand timeline')}
                aria-label={tr('Zaman çizelgesini genişlet', 'Expand timeline')}
                className="flex h-[22px] w-5 items-center justify-center rounded-[6px] text-white/70 transition-colors hover:bg-white/[0.08] hover:text-white disabled:opacity-25"
              >
                <ChevronUp className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* SINGLE CLEAN FULL-WIDTH SCROLLABLE CANVAS (Zero left sidebar rail & ZERO double scrollbars!) */}
      <div
        ref={timelineScrollRef}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onPointerDownCapture={(e) => {
          const el = timelineScrollRef.current;
          scrollPanGuardRef.current.downX = e.clientX;
          scrollPanGuardRef.current.downY = e.clientY;
          scrollPanGuardRef.current.startScrollLeft = el?.scrollLeft ?? 0;
          scrollPanGuardRef.current.startScrollTop = el?.scrollTop ?? 0;
          scrollPanGuardRef.current.moved = false;
        }}
        onPointerMoveCapture={(e) => {
          const g = scrollPanGuardRef.current;
          const el = timelineScrollRef.current;
          if (
            Math.hypot(e.clientX - g.downX, e.clientY - g.downY) > 8 ||
            (el &&
              (Math.abs(el.scrollLeft - g.startScrollLeft) > 4 ||
                Math.abs(el.scrollTop - g.startScrollTop) > 4))
          ) {
            g.moved = true;
            g.lastPanEndMs = Date.now();
          }
        }}
        onPointerUpCapture={() => {
          const g = scrollPanGuardRef.current;
          if (g.moved) {
            g.lastPanEndMs = Date.now();
            window.setTimeout(() => {
              scrollPanGuardRef.current.moved = false;
            }, 0);
          }
        }}
        onPointerCancelCapture={() => {
          const g = scrollPanGuardRef.current;
          if (g.moved) {
            g.lastPanEndMs = Date.now();
            g.moved = false;
          }
        }}
        onScroll={() => {
          scrollPanGuardRef.current.lastPanEndMs = Date.now();
        }}
        className={`no-scrollbar relative min-h-0 flex-1 bg-[#09090B] ${
          timelineZoom <= 1.001 ? 'overflow-y-auto overflow-x-hidden' : 'overflow-auto'
        } ${
          isCompactLandscape && landscapeTimelineState === 'collapsed'
            ? 'hidden'
            : isCompactLandscape
              ? 'px-[var(--ve-tl-side-pad,6px)] pt-0 pb-1'
              : isPortraitMode
                ? 'px-[var(--ve-tl-side-pad,6px)] pt-0 pb-6'
                : 'px-[var(--ve-tl-side-pad,6px)] pt-0 pb-1.5'
        }`}
      >
        <div
          ref={timelineTrackRef}
          style={{width: `${Math.max(1, timelineZoom) * 100}%`, minWidth: '100%'}}
          className={`relative flex flex-col ${
            isDenseTracks
              ? `gap-1 ${isExpandedWheelMode && !isCompactLandscape ? 'pb-16' : 'pb-2'}`
              : `gap-1.5 ${isExpandedWheelMode ? 'pb-16' : 'pb-5'}`
          }`}
        >
          {/* Tight tracks wrapper so the vertical playhead & snap guide end cleanly below the lowest track bar */}
          <div
            className={`relative flex flex-col ${
              isDenseTracks
                ? `gap-1 ${canSplitActiveLayer ? 'pb-5' : 'pb-1.5'}`
                : `gap-1.5 ${canSplitActiveLayer ? 'pb-6' : 'pb-2'}`
            }`}
          >
          {/* SCRUBBABLE TIME RULER */}
          <div
            onPointerDown={beginPlayheadScrubWithPopup}
            title={tr('Zamanı kaydırmak için cetveli sürükleyin', 'Drag ruler to scrub playhead')}
            className={`font-mono-num sticky top-0 z-30 cursor-ew-resize touch-none overflow-hidden border-b border-white/[0.08] bg-[#0B0B0E]/95 text-[9.5px] font-medium text-white/70 backdrop-blur-xs hover:bg-white/[0.04] ${
              isDenseTracks ? 'h-6' : 'h-7'
            }`}
          >
            {rulerTicks.map((tk, idx) => {
              const isFirst = idx === 0;
              const isLast = idx === rulerTicks.length - 1;
              return (
                <span
                  key={idx}
                  style={{
                    left: `${(tk.ratio * 100).toFixed(4)}%`,
                    transform: isFirst
                      ? 'translateX(0)'
                      : isLast
                        ? 'translateX(-100%)'
                        : 'translateX(-50%)',
                  }}
                  className={`pointer-events-none absolute bottom-0.5 flex flex-col gap-0.5 leading-none whitespace-nowrap ${
                    isFirst ? 'items-start pl-1' : isLast ? 'items-end pr-1' : 'items-center'
                  }`}
                >
                  <span>{tk.label}</span>
                  <span className="h-1 w-px bg-[#F43F5E]/35" />
                </span>
              );
            })}

            {/* VE-17: In / Out Export Range Highlight on Ruler */}
            {inOutRange?.enabled && inOutRange.endSec > inOutRange.startSec && (
              <div
                aria-hidden="true"
                style={{
                  left: `${Math.max(0, Math.min(100, (inOutRange.startSec / safeCanvasDur) * 100))}%`,
                  width: `${Math.max(
                    0.5,
                    Math.min(
                      100,
                      ((inOutRange.endSec - inOutRange.startSec) / safeCanvasDur) * 100
                    )
                  )}%`,
                }}
                className="pointer-events-none absolute inset-y-0 border-x-2 border-emerald-400 bg-emerald-400/18"
              />
            )}

            {/* VE-07: Persistent Beat Markers on Ruler */}
            {(project.beatMarkers ?? []).map((beatSec, bIdx) => {
              const pct = (beatSec / safeCanvasDur) * 100;
              if (pct < 0 || pct > 100) return null;
              return (
                <button
                  key={`beat-${bIdx}`}
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSeekToTime?.(beatSec);
                  }}
                  title={`${tr('Ritim', 'Beat')} ${beatSec.toFixed(2)}s`}
                  style={{left: `${pct.toFixed(3)}%`}}
                  className="absolute bottom-0 z-10 h-2.5 w-1 -translate-x-1/2 rounded-t-xs bg-[#2DD4BF]/85 hover:bg-[#5EEAD4]"
                />
              );
            })}

            {/* VE-07: User Chapter / Section Markers on Ruler */}
            {(project.markers ?? []).map((mk) => {
              const pct = (mk.timeSec / safeCanvasDur) * 100;
              if (pct < 0 || pct > 100) return null;
              return (
                <button
                  key={mk.id}
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSeekToTime?.(mk.timeSec);
                  }}
                  title={`${mk.label} (${formatSmpteTimecode(mk.timeSec, project.exportSettings?.fps || project.fps || 30)})`}
                  style={{
                    left: `${pct.toFixed(3)}%`,
                    backgroundColor: mk.color || '#F59E0B',
                  }}
                  className="absolute top-0.5 z-20 flex h-3.5 min-w-2.5 -translate-x-1/2 items-center rounded-b-sm px-1 text-[7.5px] font-black text-slate-950 shadow"
                >
                  <span className="max-w-[44px] truncate">{mk.label}</span>
                </button>
              );
            })}
          </div>

          {/* DEDICATED STACKABLE FX LANE(S) DIRECTLY ABOVE V1 (Draggable, trimmable & 1-tap delete) */}
          {(() => {
            const resolvedFx = fxClips ?? project.fxClips ?? [];
            if (resolvedFx.length === 0) return null;
            const maxFxRow = resolvedFx.reduce((m, f) => Math.max(m, f.trackRow ?? 0), 0);
            const fxRows = Array.from({length: maxFxRow + 1}, (_, i) => i);

            const startFxPointerDrag = (
              e: React.PointerEvent,
              fx: TimelineFxClip,
              dragKind: 'move' | 'trim-left' | 'trim-right'
            ) => {
              if (e.button !== 0 && e.pointerType === 'mouse') return;
              e.stopPropagation();
              if (e.pointerType !== 'touch') {
                e.preventDefault();
              }
              const trackEl = timelineTrackRef.current;
              const scrollEl = timelineScrollRef.current;
              if (!trackEl) return;
              fxDragCleanupRef.current?.();
              const pointerId = e.pointerId;
              const startX = e.clientX;
              const startY = e.clientY;
              const trackW = Math.max(120, trackEl.getBoundingClientRect().width);
              const cardH = Math.max(24, (e.currentTarget as HTMLElement).getBoundingClientRect().height || 28);
              const fxRowPitch = Math.max(28, Math.round(cardH + 4));
              const initStart = fx.timelineStart;
              const initEnd = fx.timelineStart + fx.durationSec;
              const initFxRow = Math.max(0, fx.trackRow ?? 0);
              const maxFxRowTarget = Math.min(MAX_FX_TRACK_ROW, Math.max(1, maxFxRow + 1));
              let lastFxRow = initFxRow;
              let moved = false;
              let prevScrollOverflow: string | null = null;
              let prevScrollTouchAction: string | null = null;

              const onTouchMoveBlock = (tev: TouchEvent) => {
                if (tev.touches.length === 1 && tev.cancelable) {
                  tev.preventDefault();
                }
              };

              const onMove = (ev: PointerEvent) => {
                if (ev.pointerId !== pointerId) return;
                const dx = ev.clientX - startX;
                const dy = ev.clientY - startY;
                if (!moved && Math.hypot(dx, dy) > 4) {
                  moved = true;
                  if (scrollEl) {
                    prevScrollOverflow = scrollEl.style.overflow;
                    prevScrollTouchAction = scrollEl.style.touchAction;
                    scrollEl.style.overflow = 'hidden';
                    scrollEl.style.touchAction = 'none';
                  }
                  window.addEventListener('touchmove', onTouchMoveBlock, {passive: false});
                }
                if (!moved) return;
                if (ev.cancelable) ev.preventDefault();
                const deltaSec = (dx / trackW) * safeCanvasDur;
                if (dragKind === 'move') {
                  const rowDelta =
                    Math.abs(dy) < fxRowPitch * 0.42 ? 0 : Math.round(dy / fxRowPitch);
                  const nextFxRow = Math.max(0, Math.min(maxFxRowTarget, initFxRow + rowDelta));
                  if (nextFxRow !== lastFxRow) {
                    lastFxRow = nextFxRow;
                    try {
                      navigator.vibrate?.(10);
                    } catch {
                      // ignore
                    }
                  }
                  const nextStart =
                    rowDelta !== 0 && Math.abs(dx) < 14
                      ? initStart
                      : Math.max(0, initStart + deltaSec);
                  onMoveFxClip?.(fx.id, nextStart, nextFxRow);
                } else if (dragKind === 'trim-left') {
                  onTrimFxClip?.(fx.id, 'left', Math.max(0, initStart + deltaSec));
                } else {
                  onTrimFxClip?.(fx.id, 'right', Math.max(0.25, initEnd + deltaSec));
                }
              };
              const cleanup = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                window.removeEventListener('pointercancel', onCancel);
                window.removeEventListener('touchmove', onTouchMoveBlock);
                if (scrollEl && prevScrollOverflow !== null) {
                  scrollEl.style.overflow = prevScrollOverflow;
                  prevScrollOverflow = null;
                }
                if (scrollEl && prevScrollTouchAction !== null) {
                  scrollEl.style.touchAction = prevScrollTouchAction;
                  prevScrollTouchAction = null;
                }
                if (fxDragCleanupRef.current === cleanup) {
                  fxDragCleanupRef.current = null;
                }
              };
              const onCancel = (ev: PointerEvent) => {
                if (ev.pointerId !== pointerId) return;
                cleanup();
                if (moved) {
                  if (dragKind === 'move') {
                    onMoveFxClip?.(fx.id, initStart, initFxRow);
                  } else if (dragKind === 'trim-left') {
                    onTrimFxClip?.(fx.id, 'left', initStart);
                  } else {
                    onTrimFxClip?.(fx.id, 'right', initEnd);
                  }
                }
              };
              const onUp = (ev: PointerEvent) => {
                if (ev.pointerId !== pointerId) return;
                cleanup();
                if (moved) onCommitFxDrag?.();
              };
              fxDragCleanupRef.current = cleanup;
              window.addEventListener('pointermove', onMove, {passive: false});
              window.addEventListener('pointerup', onUp);
              window.addEventListener('pointercancel', onCancel);
            };

            return (
              <div className={`flex flex-col ${isCompactLandscape ? 'gap-1' : 'gap-1'}`}>
                {fxRows.map((fxRowIdx) => {
                  const rowFx = resolvedFx
                    .filter((f) => (f.trackRow ?? 0) === fxRowIdx)
                    .sort((a, b) => a.timelineStart - b.timelineStart);
                  return (
                    <div
                      key={`fx-row-${fxRowIdx}`}
                      className={`relative rounded-lg bg-[#1A0D2E]/80 ring-1 ring-inset ring-[#A855F7]/25 ${
                        isDenseTracks ? 'h-6.5' : 'h-7.5'
                      }`}
                    >
                      <div className="pointer-events-none sticky left-1.5 z-10 inline-flex h-full items-center">
                        <span className="rounded bg-[#120820]/85 px-1 py-0.5 text-[8px] font-black tracking-wider text-[#D8B4FE]/85 ring-1 ring-[#A855F7]/25">
                          {fxRowIdx === 0 ? 'FX' : `FX${fxRowIdx + 1}`}
                        </span>
                      </div>
                      {rowFx.map((fx) => {
                        const leftPct = Math.min(99, Math.max(0, (fx.timelineStart / safeCanvasDur) * 100));
                        const widthPct = Math.max(6, (fx.durationSec / safeCanvasDur) * 100);
                        const renderedWidthPct = Math.min(100 - leftPct, widthPct);
                        const isSelected = selectedFxClipId === fx.id;
                        const displayFxName = resolveVisualFxLabel(fx.effectId) || fx.label;
                        return (
                          <div
                            key={fx.id}
                            role="button"
                            tabIndex={0}
                            aria-label={`${tr('Efekt', 'FX')}: ${displayFxName} (${fx.intensity}%)`}
                            aria-pressed={isSelected}
                            onPointerDown={(e) => startFxPointerDrag(e, fx, 'move')}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isRecentScrollPan()) return;
                              onSelectFxClip?.(fx.id);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                e.stopPropagation();
                                onSelectFxClip?.(fx.id);
                              }
                            }}
                            style={{
                              left: `${leftPct}%`,
                              width: `${renderedWidthPct}%`,
                            }}
                            className={`absolute inset-y-0.5 flex cursor-grab touch-none items-center overflow-clip rounded-md text-[10px] font-bold backdrop-blur-md active:cursor-grabbing ${
                              isSelected
                                ? 'z-20 bg-[#A855F7]/42 text-white ring-[1.5px] ring-inset ring-[#D8B4FE] shadow-[0_0_12px_rgba(168,85,247,0.45)]'
                                : 'z-15 bg-[#A855F7]/26 text-[#E9D5FF] ring-1 ring-inset ring-[#A855F7]/55 hover:bg-[#A855F7]/36'
                            }`}
                          >
                            {/* Left trim handle */}
                            <div
                              onPointerDown={(e) => startFxPointerDrag(e, fx, 'trim-left')}
                              title={tr('Efekt başlangıcını kırp', 'Trim FX start')}
                              className={`absolute inset-y-0 left-0 z-20 flex w-2.5 cursor-ew-resize touch-none items-center justify-center rounded-l-md after:absolute after:-inset-x-1.5 after:inset-y-0 after:content-[''] ${
                                isSelected ? 'bg-[#C084FC]' : 'bg-[#A855F7]/65 hover:bg-[#C084FC]'
                              }`}
                            >
                              <span className="h-3 w-[1.5px] rounded-full bg-[#09090B]/85" />
                            </div>

                            <div className="pointer-events-none flex h-full w-full min-w-0 items-center px-3.5">
                              <div className="sticky left-2 inline-flex max-w-full min-w-0 items-center gap-1 text-[10px] font-bold text-[#F3E8FF] drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]">
                                <Sparkles className="h-2.5 w-2.5 shrink-0 text-[#E9D5FF]" />
                                <span className="truncate">{displayFxName}</span>
                                <span className="shrink-0 text-[#D8B4FE]/70">·</span>
                                <span className="font-mono-num shrink-0 text-[9px] font-extrabold text-[#D8B4FE]">
                                  {Math.round(fx.intensity)}%
                                </span>
                              </div>
                            </div>

                            {/* Quick inline delete button when selected */}
                            {isSelected && onDeleteFxClip && renderedWidthPct >= 10 && (
                              <button
                                type="button"
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDeleteFxClip(fx.id);
                                }}
                                title={tr('Efekti sil', 'Remove FX')}
                                aria-label={tr('Efekti sil', 'Remove FX')}
                                className="absolute right-3 top-1/2 z-30 flex h-4.5 w-4.5 -translate-y-1/2 items-center justify-center rounded-full border border-rose-300/60 bg-rose-600/90 text-white shadow-sm hover:bg-rose-500 active:scale-90 after:absolute after:-inset-1.5 after:content-['']"
                              >
                                <X className="h-2.5 w-2.5" />
                              </button>
                            )}

                            {/* Right trim handle */}
                            <div
                              onPointerDown={(e) => startFxPointerDrag(e, fx, 'trim-right')}
                              title={tr('Efekt bitişini kırp', 'Trim FX end')}
                              className={`absolute inset-y-0 right-0 z-20 flex w-2.5 cursor-ew-resize touch-none items-center justify-center rounded-r-md after:absolute after:-inset-x-1.5 after:inset-y-0 after:content-[''] ${
                                isSelected ? 'bg-[#C084FC]' : 'bg-[#A855F7]/65 hover:bg-[#C084FC]'
                              }`}
                            >
                              <span className="h-3 w-[1.5px] rounded-full bg-[#09090B]/85" />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            );
          })()}

          {/* LANE V1: PRIMARY VIDEO FILMSTRIP (Full Width, Inner-Left Film Icon, 2D Drag & Expandable Trimming) */}
          <div
            data-video-track-row={0}
            style={
              isRowBondedAudio(0)
                ? {height: `${v1LaneHeightPx + bondedAudioPx}px`}
                : undefined
            }
            className={`relative rounded-lg transition-all ${
              isRowBondedAudio(0) ? '' : isDenseTracks ? 'h-9' : 'h-13'
            } ${
              lockedSet.has('v1')
                ? 'bg-amber-950/25 ring-1 ring-amber-400/35'
                : activeDragLaneHint?.kind === 'video' && activeDragLaneHint.row === 0
                  ? 'bg-[#F43F5E]/15 ring-1 ring-[#F43F5E]'
                  : 'bg-white/[0.03]'
            } ${trackVisibility.v1 ? 'opacity-100' : 'opacity-30'}`}
          >
            {(onToggleTrackLock || onToggleTrackSolo) &&
              renderLaneLockSolo('v1', 'V1', 'text-[#FDA4AF]')}
            {v1Clips.length === 0 && (
              <>
                {!(onToggleTrackLock || onToggleTrackSolo) && (
                  <span className="pointer-events-none absolute left-1.5 top-1/2 z-0 -translate-y-1/2 rounded bg-black/45 px-1 py-0.5 text-[8px] font-black tracking-wider text-[#FDA4AF]/75">
                    V1
                  </span>
                )}
                <div
                  style={{width: `${emptyRowStickyWidthPx}px`, maxWidth: '100%'}}
                  className="sticky left-0 z-[4] flex h-full items-center justify-center gap-2 px-7 text-[10px] font-bold text-[#FDA4AF]/85"
                >
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => onImportVideos(0)}
                    className="flex items-center gap-1 rounded border border-[#FB7185]/30 bg-[#F43F5E]/12 px-2 py-1 text-[#FECDD3]/95 transition-colors hover:border-[#FB7185]/60 hover:bg-[#F43F5E]/24 hover:text-white"
                  >
                    <Plus className="h-3 w-3 shrink-0" />
                    <span>{tr('V1 Video Ekle', 'Add Video to V1')}</span>
                  </button>
                  {pipRowCount >= 1 && onRemoveEmptyTrackRow && (
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveEmptyTrackRow('pip', 0);
                      }}
                      title={tr('V1 boş satırını sil', 'Delete empty V1 row')}
                      aria-label={tr('V1 boş satırını sil', 'Delete empty V1 row')}
                      className="flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/12 px-2 py-1 text-[10px] font-bold text-rose-300 transition-colors hover:border-rose-400 hover:bg-rose-500/24 hover:text-white active:scale-95"
                    >
                      <Trash2 className="h-3 w-3 shrink-0" />
                      <span>{tr('Satır Sil', 'Remove Row')}</span>
                    </button>
                  )}
                </div>
              </>
            )}
            {v1Clips.map((clip, clipIdx) => {
              const dur = clipTimelineDuration(clip);
              const leftPct = (clip.timelineStart / safeCanvasDur) * 100;
              // Width follows the REAL duration. The old 5.5% floor widened a 0.17s clip to ~22px
              // (its true width is ~6px) and left both trim handles on top of each other. The floor
              // now only guarantees room for the two trim handles.
              const widthPct = Math.max((12 / Math.max(1, trackWidthPx)) * 100, (dur / safeCanvasDur) * 100);
              // Pixel width of the rendered card (after the left/right clamping used in style below).
              const renderedWidthPx =
                (Math.min(100 - Math.max(0, leftPct), widthPct) / 100) * trackWidthPx;
              const isSelected = selectedLayerType === 'video' && selectedClip?.id === clip.id;
              const mediaId = getClipMediaId(clip);
              const isSecondarySource = mediaId !== PRIMARY_MEDIA_ID;
              const secThumb = isSecondarySource ? assetThumbMap.get(mediaId) : undefined;
              const secName = isSecondarySource ? assetNameMap.get(mediaId) : undefined;
              const hasActiveTransition = clip.transitionIn !== 'none';
              const isTouchingPrev = project.videoClips.some(
                (other) =>
                  other.id !== clip.id &&
                  !isClipPipOverlay(other) &&
                  Math.abs(clip.timelineStart - clipTimelineEnd(other)) < 0.12
              );

              const hasBondedAudio =
                isVideoTrackAudioEmbedded(0) && !clip.audioDetached && !clip.isFreezeFrame;
              const isBondedAudSel =
                hasBondedAudio &&
                selectedLayerType === 'audio' &&
                selectedAudioId === `orig:${clip.id}`;

              return (
                <React.Fragment key={clip.id}>
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label={`${tr('Video klibi', 'Video clip')}: ${clip.label}`}
                    aria-pressed={isSelected}
                    onPointerDown={(e) => {
                      if (lockedSet.has('v1')) return;
                      onStartTimelineDrag(e, 'move-video', clip.id);
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isRecentScrollPan()) return;
                      if ((multiSelectMode || e.shiftKey) && onToggleClipMultiSelect) {
                        onToggleClipMultiSelect(clip.id);
                        return;
                      }
                      onSelectClip(clip.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        e.stopPropagation();
                        onSelectClip(clip.id);
                      }
                    }}
                    style={{
                      left: `${Math.min(94, Math.max(0, leftPct))}%`,
                      width: `${Math.min(100 - Math.max(0, leftPct), widthPct)}%`,
                      height: hasBondedAudio
                        ? `${v1LaneHeightPx + bondedAudioPx}px`
                        : `${v1LaneHeightPx}px`,
                    }}
                    className={`absolute top-0 flex flex-col focus-visible:outline-none ${
                      freeTimelineMode || isSelected
                        ? 'touch-none'
                        : allowImmediateVerticalVideoDrag
                          ? 'touch-pan-x'
                          : 'touch-pan-x touch-pan-y'
                    } ${
                      isBondedAudSel
                        ? 'z-25 cursor-grab'
                        : isSelected
                          ? 'z-20 cursor-grab active:cursor-grabbing'
                          : 'z-10 cursor-grab'
                    }`}
                  >
                    {/* Top Video Frame Section (Clean CapCut-style studio-accent/amber frame & slim grabbable edge bars on selected clip only) */}
                    <div
                      style={{height: `${v1LaneHeightPx}px`}}
                      className={`relative w-full shrink-0 overflow-hidden bg-[#0C0C0E] ${
                        hasBondedAudio ? 'rounded-t-md' : 'rounded-md'
                      } ${
                        selectedClipIdSet.has(clip.id) && selectedClipIds.length > 1
                          ? 'ring-[2px] ring-inset ring-[#38BDF8]'
                          : isSelected
                            ? sideHandleTrimMode
                              ? 'ring-[2px] ring-inset ring-[#FB923C]'
                              : 'ring-[2px] ring-inset ring-[#F43F5E]'
                            : isSecondarySource
                              ? 'ring-1 ring-inset ring-[#34D399]/50 hover:ring-[#34D399]'
                              : 'ring-1 ring-inset ring-[#FB7185]/22 hover:ring-[#FB7185]/55'
                      }`}
                    >
                      {renderVideoFilmstripCells(
                        clip,
                        Math.min(94, Math.max(0, leftPct)),
                        Math.min(100 - Math.max(0, leftPct), widthPct),
                        v1LaneHeightPx,
                        false,
                        secThumb ?? thumbnails[0]
                      )}

                      {/* Interactive Top-Edge Clip Animation Bars (Draggable duration handles directly on the video bar) */}
                      {(() => {
                        const hasAnimIn = Boolean(clip.animIn && clip.animIn !== 'none');
                        const hasAnimOut = Boolean(clip.animOut && clip.animOut !== 'none');
                        const hasAnimCombo = Boolean(clip.animCombo && clip.animCombo !== 'none');
                        if (!hasAnimIn && !hasAnimOut && !hasAnimCombo) return null;

                        const safeDur = Math.max(0.15, dur);
                        const animInDur = Math.min(safeDur, Math.max(0.15, clip.animInDurationSec ?? 0.6));
                        const animOutDur = Math.min(safeDur, Math.max(0.15, clip.animOutDurationSec ?? 0.6));
                        const inPct = Math.min(100, Math.max(12, (animInDur / safeDur) * 100));
                        const outPct = Math.min(100, Math.max(12, (animOutDur / safeDur) * 100));
                        const inLabel = resolveClipAnimLabel('in', clip.animIn);
                        const outLabel = resolveClipAnimLabel('out', clip.animOut);
                        const comboLabel = resolveClipAnimLabel('combo', clip.animCombo);

                        return (
                          <div className="pointer-events-none absolute inset-x-0 top-0 z-25 h-3.5">
                            {hasAnimCombo ? (
                              <button
                                type="button"
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectClip(clip.id);
                                  onOpenClipAnimation?.(clip.id);
                                }}
                                title={tr('Karma animasyonu düzenle', 'Edit combo animation')}
                                className="pointer-events-auto flex h-3.5 w-full items-center gap-1 border-b border-amber-300/60 bg-amber-500/80 px-2 text-[8px] font-extrabold text-black backdrop-blur-xs hover:bg-amber-400/90"
                              >
                                <Sparkles className="h-2.5 w-2.5 shrink-0" />
                                <span className="truncate">
                                  {tr('Karma', 'Combo')}: {comboLabel}
                                </span>
                              </button>
                            ) : (
                              <>
                                {hasAnimIn && (
                                  <div
                                    style={{width: `${inPct}%`}}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onSelectClip(clip.id);
                                      onOpenClipAnimation?.(clip.id);
                                    }}
                                    title={tr(
                                      'Giriş animasyonu · Sağ kenardan çekerek süreyi ayarla',
                                      'In animation · Drag right edge to adjust duration'
                                    )}
                                    className="pointer-events-auto absolute bottom-0 left-0 top-0 flex cursor-pointer items-center justify-between overflow-hidden rounded-br border-b border-r border-sky-200/75 bg-sky-500/85 pl-1.5 pr-2 text-[8px] font-extrabold text-white shadow-xs"
                                  >
                                    <span className="truncate">
                                      {inLabel} · {animInDur.toFixed(1)}s
                                    </span>
                                    <div
                                      onPointerDown={(e) =>
                                        startClipAnimEdgeDrag(e, clip, 'in', safeDur, renderedWidthPx)
                                      }
                                      className="absolute inset-y-0 right-0 flex w-2.5 cursor-ew-resize touch-none items-center justify-center bg-sky-200/90 after:absolute after:-inset-x-2 after:-inset-y-1 after:content-['']"
                                    >
                                      <span className="h-2 w-[1.5px] rounded-full bg-slate-900" />
                                    </div>
                                  </div>
                                )}
                                {hasAnimOut && (
                                  <div
                                    style={{width: `${outPct}%`}}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onSelectClip(clip.id);
                                      onOpenClipAnimation?.(clip.id);
                                    }}
                                    title={tr(
                                      'Çıkış animasyonu · Sol kenardan çekerek süreyi ayarla',
                                      'Out animation · Drag left edge to adjust duration'
                                    )}
                                    className="pointer-events-auto absolute bottom-0 right-0 top-0 flex cursor-pointer items-center justify-end overflow-hidden rounded-bl border-b border-l border-violet-200/75 bg-violet-500/85 pl-2.5 pr-1.5 text-[8px] font-extrabold text-white shadow-xs"
                                  >
                                    <div
                                      onPointerDown={(e) =>
                                        startClipAnimEdgeDrag(e, clip, 'out', safeDur, renderedWidthPx)
                                      }
                                      className="absolute inset-y-0 left-0 flex w-2.5 cursor-ew-resize touch-none items-center justify-center bg-violet-200/90 after:absolute after:-inset-x-2 after:-inset-y-1 after:content-['']"
                                    >
                                      <span className="h-2 w-[1.5px] rounded-full bg-slate-900" />
                                    </div>
                                    <span className="truncate">
                                      {outLabel} · {animOutDur.toFixed(1)}s
                                    </span>
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        );
                      })()}

                      {/* Inner-Left Video Badge Icon + Clip Name + Duration */}
                      <div
                        className={`pointer-events-none absolute inset-x-0 flex items-center justify-between gap-1 overflow-hidden bg-gradient-to-b from-black/82 via-black/35 to-transparent py-0.5 text-[9px] font-bold text-white/95 ${
                          (clip.animIn && clip.animIn !== 'none') ||
                          (clip.animOut && clip.animOut !== 'none') ||
                          (clip.animCombo && clip.animCombo !== 'none')
                            ? 'top-3.5'
                            : 'top-0'
                        } ${isSelected ? 'pl-4 pr-4' : 'pl-2 pr-2'}`}
                      >
                        <span className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
                          <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded bg-[#F43F5E]/25 text-[#FB7185]">
                            <Film className="h-2.5 w-2.5" />
                          </span>
                          <span className="truncate">
                            {isSecondarySource && secName
                              ? `${clip.label} · ${secName.replace(/\.[^.]+$/, '')}`
                              : clip.label}
                          </span>
                          {widthPct >= 26 && (
                            <span className="font-mono-num shrink-0 text-[8px] text-white/65">
                              {formatSecondsShort(dur)}
                            </span>
                          )}
                        </span>
                        <span className="flex shrink-0 items-center gap-1">
                          {clip.compoundGroupId && (
                            <span className="rounded bg-indigo-500/80 px-1 text-[7.5px] font-black text-white">
                              GRP
                            </span>
                          )}
                          {Math.abs(clip.audioOffsetSec ?? 0) > 0.05 && (
                            <span className="font-mono-num rounded bg-emerald-500/75 px-1 text-[7.5px] font-black text-slate-950">
                              {(clip.audioOffsetSec ?? 0) < 0 ? 'J' : 'L'}
                            </span>
                          )}
                          {clip.speed !== 1 && (
                            <span className="font-mono-num text-[#FB7185]">{clip.speed}×</span>
                          )}
                          {clip.muted && <VolumeX className="h-2.5 w-2.5 text-rose-400" />}
                        </span>
                      </div>

                      {/* Floating Quick-Actions Dots on Selected Clip (taps open menu; drags bubble smoothly to move clip) */}
                      {isSelected && renderedWidthPx >= 84 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (isRecentScrollPan()) return;
                            onOpenItemPopup('video', clip.id);
                          }}
                          title={tr('Klip İşlemleri', 'Clip Actions')}
                          aria-label={tr('Klip İşlemleri', 'Clip Actions')}
                          className="absolute bottom-1 right-4 z-25 flex h-4 w-5 items-center justify-center rounded bg-black/80 text-[#FB7185] ring-1 ring-[#F43F5E]/55 hover:bg-black after:absolute after:-inset-0.5 after:content-['']"
                        >
                          <MoreHorizontal className="h-3 w-3" />
                        </button>
                      )}

                      {/* VE-13: Interactive Draggable Keyframe Diamond Markers (◆) */}
                      {clip.keyframes.length > 0 && (
                        <div className="pointer-events-none absolute inset-x-3 bottom-1 z-30 h-3">
                          {clip.keyframes.map((kf) => {
                            const kfPct = Math.min(
                              96,
                              Math.max(4, (kf.timeOffsetSec / Math.max(0.1, dur)) * 100)
                            );
                            return (
                              <button
                                key={kf.id}
                                type="button"
                                onPointerDown={(e) =>
                                  startKeyframeDiamondDrag(
                                    e,
                                    clip,
                                    kf.id,
                                    kf.timeOffsetSec,
                                    dur,
                                    renderedWidthPx
                                  )
                                }
                                title={`${tr('Anahtar Kare', 'Keyframe')} @ ${kf.timeOffsetSec.toFixed(2)}s (${tr('Sürükle', 'Drag')})`}
                                aria-label={`${tr('Anahtar Kare', 'Keyframe')} ${kf.timeOffsetSec.toFixed(2)}s`}
                                style={{left: `${kfPct}%`}}
                                className="pointer-events-auto absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 cursor-ew-resize touch-none bg-[#FB7185] shadow-[0_0_6px_rgba(244,63,94,0.9)] ring-1 ring-white/80 hover:scale-125 after:absolute after:-inset-2 after:content-['']"
                              />
                            );
                          })}
                        </div>
                      )}

                      {/* CapCut-Style Slim Left Grabbable Edge Bar (Selected Clip Only) */}
                      {isSelected && (
                        <div
                          onPointerDown={(e) => {
                            if (!sideHandleTrimMode && renderedWidthPx < 76) return;
                            e.stopPropagation();
                            onStartTimelineDrag(e, 'trim-left', clip.id);
                          }}
                          title={
                            sideHandleTrimMode
                              ? tr('Sol kenarı kırp', 'Trim left edge')
                              : tr(
                                  'Zaman çizelgesini yakınlaştır (Kırpma için Kes → Kenar Kırp)',
                                  'Drag to zoom timeline (Cut → Edge Trim to trim)'
                                )
                          }
                          style={{
                            width: `min(11px, max(5px, ${renderedWidthPx / 4}px))`,
                            minWidth: 0,
                          }}
                          className={`absolute inset-y-0 left-0 z-25 flex items-center justify-center transition-colors after:absolute after:inset-y-0 after:content-[''] ${
                            !sideHandleTrimMode && renderedWidthPx < 76
                              ? 'pointer-events-none after:inset-x-0'
                              : !sideHandleTrimMode || renderedWidthPx < 44
                                ? 'cursor-ew-resize touch-none after:inset-x-0'
                                : 'cursor-ew-resize touch-none after:-inset-x-1.5'
                          } ${hasBondedAudio ? 'rounded-tl-md' : 'rounded-l-md'} ${
                            sideHandleTrimMode ? 'bg-[#FB923C]' : 'bg-[#FB7185]'
                          }`}
                        >
                          <span className="h-4 w-[2px] rounded-full bg-[#09090B]/85" />
                        </div>
                      )}

                      {/* CapCut-Style Slim Right Grabbable Edge Bar (Selected Clip Only) */}
                      {isSelected && (
                        <div
                          onPointerDown={(e) => {
                            if (!sideHandleTrimMode && renderedWidthPx < 76) return;
                            e.stopPropagation();
                            onStartTimelineDrag(e, 'trim-right', clip.id);
                          }}
                          title={
                            sideHandleTrimMode
                              ? tr('Sağ kenarı kırp', 'Trim right edge')
                              : tr(
                                  'Zaman çizelgesini yakınlaştır (Kırpma için Kes → Kenar Kırp)',
                                  'Drag to zoom timeline (Cut → Edge Trim to trim)'
                                )
                          }
                          style={{
                            width: `min(11px, max(5px, ${renderedWidthPx / 4}px))`,
                            minWidth: 0,
                          }}
                          className={`absolute inset-y-0 right-0 z-30 flex items-center justify-center transition-colors after:absolute after:inset-y-0 after:content-[''] ${
                            !sideHandleTrimMode && renderedWidthPx < 76
                              ? 'pointer-events-none after:inset-x-0'
                              : !sideHandleTrimMode || renderedWidthPx < 44
                                ? 'cursor-ew-resize touch-none after:inset-x-0'
                                : 'cursor-ew-resize touch-none after:-inset-x-1.5'
                          } ${hasBondedAudio ? 'rounded-tr-md' : 'rounded-r-md'} ${
                            sideHandleTrimMode ? 'bg-[#FB923C]' : 'bg-[#FB7185]'
                          }`}
                        >
                          <span className="h-4 w-[2px] rounded-full bg-[#09090B]/85" />
                        </div>
                      )}
                    </div>

                    {/* Flush Bonded Audio Dock directly underneath the video frame (zero overlap) */}
                    {hasBondedAudio &&
                      renderBondedAudioFooter(
                        clip,
                        0,
                        renderedWidthPx,
                        isSelected,
                        Math.min(
                          100,
                          Math.min(94, Math.max(0, leftPct)) +
                            Math.min(100 - Math.max(0, leftPct), widthPct)
                        )
                      )}
                  </div>

                  {/* Interactive Cut Seam Transition Marker centered on video filmstrip */}
                  {(hasActiveTransition || (isTouchingPrev && renderedWidthPx >= 28)) && (
                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                      }}
                      onTouchStart={(e) => {
                        e.stopPropagation();
                      }}
                      onMouseDown={(e) => {
                        e.stopPropagation();
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenSeamTransition('video', clip.id);
                      }}
                      style={{
                        left: `${Math.min(98, Math.max(2, leftPct))}%`,
                        top: `${Math.round(v1LaneHeightPx / 2)}px`,
                      }}
                      aria-label={
                        clip.transitionIn !== 'none'
                          ? `${clip.transitionIn.toUpperCase()} (${clip.transitionDurationSec.toFixed(1)}s)`
                          : tr('Video Geçiş Efekti Ekle', 'Add Video Cut Transition')
                      }
                      title={
                        clip.transitionIn !== 'none'
                          ? `${clip.transitionIn.toUpperCase()} (${clip.transitionDurationSec.toFixed(1)}s)`
                          : tr('Video Geçiş Efekti Ekle', 'Add Video Cut Transition')
                      }
                      className={`absolute z-40 flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-md border shadow-md transition-transform active:scale-90 after:absolute after:-inset-0.5 after:content-[''] ${
                        clip.transitionIn !== 'none'
                          ? 'border-[#F43F5E] bg-[#281018] text-[#FB7185]'
                          : 'border-[#FB7185]/35 bg-[#141418] text-[#FDA4AF]/90 hover:border-[#F43F5E] hover:text-[#FB7185]'
                      }`}
                    >
                      {clip.transitionIn !== 'none' ? (
                        <Sparkles className="h-3 w-3" />
                      ) : (
                        <Plus className="h-3 w-3" />
                      )}
                    </button>
                  )}
                </React.Fragment>
              );
            })}
            {activeAudioLayoutMode === 'embedded' &&
              (attachedOrigByVideoTrack[0]?.length ?? 0) > 0 && (
                <div
                  style={{width: `${emptyRowStickyWidthPx}px`, maxWidth: '100%'}}
                  className="pointer-events-none sticky left-0 top-0 z-35 flex justify-end px-1.5 pt-1"
                >
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleAttachedRowExpanded(0);
                    }}
                    title={
                      expandedAttachedRows[0]
                        ? tr('V1 bağlı A1 ses satırını kapat', 'Collapse V1 attached A1 lane')
                        : tr('V1 bağlı A1 ses satırını altında aç', 'Expand V1 attached A1 lane below')
                    }
                    aria-label={tr('V1 bağlı A1 ses satırını aç/kapat', 'Toggle V1 attached A1 lane')}
                    className={`pointer-events-auto flex h-4.5 items-center gap-0.5 rounded border px-1.5 text-[8.5px] font-black shadow-md transition-colors active:scale-95 ${
                      expandedAttachedRows[0]
                        ? 'border-[#34D399] bg-[#0F3328]/95 text-[#6EE7B7]'
                        : 'border-[#34D399]/55 bg-[#0A1F1A]/90 text-[#A7F3D0] hover:border-[#34D399]'
                    }`}
                  >
                    <span>A1</span>
                    {expandedAttachedRows[0] ? (
                      <ChevronUp className="h-2.5 w-2.5" />
                    ) : (
                      <ChevronDown className="h-2.5 w-2.5" />
                    )}
                  </button>
                </div>
              )}
          </div>
          {hasPairedAudioSubLane(0) && renderPairedAttachedAudioRow(0)}

          {/* DYNAMIC OVERLAY / PIP VIDEO LANES (V2, V3, V4, V5) */}
          {pipRowIndices.map((pipTrackIdx) => {
            const rowClips = allPipClips
              .filter((c) => getClipTrackIndex(c) === pipTrackIdx)
              .sort((a, b) => a.timelineStart - b.timelineStart);
            const isDropTarget =
              activeDragLaneHint?.kind === 'video' && activeDragLaneHint.row === pipTrackIdx;
            const rowLabel = `V${pipTrackIdx + 1}`;
            const isRemovableEmpty = rowClips.length === 0;
            const rowBonded = isRowBondedAudio(pipTrackIdx);

            return (
              <React.Fragment key={`pip-row-${pipTrackIdx}`}>
              <div
                data-video-track-row={pipTrackIdx}
                style={rowBonded ? {height: `${pipLaneHeightPx + bondedAudioPx}px`} : undefined}
                className={`relative rounded-lg transition-all ${
                  rowBonded ? '' : isDenseTracks ? 'h-9' : 'h-13'
                } ${
                  lockedSet.has(`v${pipTrackIdx + 1}`)
                    ? 'bg-amber-950/25 ring-1 ring-amber-400/35'
                    : isDropTarget
                      ? 'bg-[#A855F7]/22 ring-1 ring-[#C084FC]'
                      : pipTrackIdx % 2 === 0
                        ? 'bg-[#1D1230]/75'
                        : 'bg-[#161024]/75'
                } ${trackVisibility.v2 ? 'opacity-100' : 'opacity-30'}`}
              >
                {onToggleTrackLock || onToggleTrackSolo ? (
                  renderLaneLockSolo(`v${pipTrackIdx + 1}`, rowLabel, 'text-[#D8B4FE]')
                ) : (
                  <span className="pointer-events-none absolute left-1.5 top-1/2 z-0 -translate-y-1/2 rounded bg-black/45 px-1 py-0.5 text-[8px] font-black tracking-wider text-[#D8B4FE]/75">
                    {rowLabel}
                  </span>
                )}
                {rowClips.length === 0 && (
                  <div
                    style={{width: `${emptyRowStickyWidthPx}px`, maxWidth: '100%'}}
                    className="sticky left-0 z-[4] flex h-full items-center justify-center gap-2 px-7 text-[10px] font-bold text-[#D8B4FE]/80"
                  >
                    {isDropTarget ? (
                      <>
                        <Film className="h-3.5 w-3.5 text-[#FDA4AF]" />
                        <span className="text-[#FDA4AF]">
                          {tr(
                            `Alt Video Satırına Bırak (${rowLabel})`,
                            `Drop onto Video Row (${rowLabel})`
                          )}
                        </span>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() => onImportVideos(pipTrackIdx)}
                          className="flex items-center gap-1 rounded border border-[#C084FC]/28 bg-[#A855F7]/10 px-2 py-1 text-[#E9D5FF]/90 transition-colors hover:border-[#C084FC]/55 hover:bg-[#A855F7]/22 hover:text-white"
                        >
                          <Plus className="h-3 w-3 shrink-0" />
                          <span>{tr(`${rowLabel} Video / PiP Ekle`, `Add Video / PiP to ${rowLabel}`)}</span>
                        </button>
                        {isRemovableEmpty && onRemoveEmptyTrackRow && (
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              onRemoveEmptyTrackRow('pip', pipTrackIdx);
                            }}
                            title={tr(`${rowLabel} boş satırını sil`, `Delete empty ${rowLabel} row`)}
                            aria-label={tr(`${rowLabel} boş satırını sil`, `Delete empty ${rowLabel} row`)}
                            className="flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/12 px-2 py-1 text-[10px] font-bold text-rose-300 transition-colors hover:border-rose-400 hover:bg-rose-500/24 hover:text-white active:scale-95"
                          >
                            <Trash2 className="h-3 w-3 shrink-0" />
                            <span>{tr('Satır Sil', 'Remove Row')}</span>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}
                {rowClips.map((clip, idx) => {
                  const dur = clipTimelineDuration(clip);
                  const leftPct = (clip.timelineStart / safeCanvasDur) * 100;
                  const widthPct = Math.max((12 / Math.max(1, trackWidthPx)) * 100, (dur / safeCanvasDur) * 100);
                  const renderedWidthPx =
                    (Math.min(100 - Math.max(0, leftPct), widthPct) / 100) * trackWidthPx;
                  const isSelected = selectedLayerType === 'video' && selectedClip?.id === clip.id;
                  const isPip = isClipPipOverlay(clip);
                  const assetThumb = assetThumbMap.get(getClipMediaId(clip));
                  const prev = idx > 0 ? rowClips[idx - 1] : null;
                  const hasActiveTransition = clip.transitionIn !== 'none';
                  const isTouchingPrev = isPip
                    ? prev
                      ? Math.abs(clip.timelineStart - clipTimelineEnd(prev)) < 0.12
                      : false
                    : project.videoClips.some(
                        (other) =>
                          other.id !== clip.id &&
                          !isClipPipOverlay(other) &&
                          Math.abs(clip.timelineStart - clipTimelineEnd(other)) < 0.12
                      );
                  const hasBondedAudio =
                    isVideoTrackAudioEmbedded(pipTrackIdx) &&
                    !clip.audioDetached &&
                    !clip.isFreezeFrame;
                  const isBondedAudSel =
                    hasBondedAudio &&
                    selectedLayerType === 'audio' &&
                    selectedAudioId === `orig:${clip.id}`;

                  return (
                    <React.Fragment key={clip.id}>
                      <div
                        role="button"
                        tabIndex={0}
                        aria-label={`${isPip ? tr('PiP video katmanı', 'PiP video overlay') : tr('Video klibi', 'Video clip')}: ${clip.label}`}
                        aria-pressed={isSelected}
                        onPointerDown={(e) => {
                          if (lockedSet.has(`v${pipTrackIdx + 1}`)) return;
                          onStartTimelineDrag(e, 'move-video', clip.id);
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isRecentScrollPan()) return;
                          if ((multiSelectMode || e.shiftKey) && onToggleClipMultiSelect) {
                            onToggleClipMultiSelect(clip.id);
                            return;
                          }
                          onSelectClip(clip.id);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            e.stopPropagation();
                            onSelectClip(clip.id);
                          }
                        }}
                        style={{
                          left: `${Math.min(94, Math.max(0, leftPct))}%`,
                          width: `${Math.min(100 - Math.max(0, leftPct), widthPct)}%`,
                          height: hasBondedAudio
                            ? `${pipLaneHeightPx + bondedAudioPx}px`
                            : `${pipLaneHeightPx}px`,
                        }}
                        className={`absolute top-0 flex flex-col focus-visible:outline-none ${
                          freeTimelineMode || isSelected
                            ? 'touch-none'
                            : allowImmediateVerticalVideoDrag
                              ? 'touch-pan-x'
                              : 'touch-pan-x touch-pan-y'
                        } ${
                          isBondedAudSel
                            ? 'z-25 cursor-grab'
                            : isSelected
                              ? 'z-20 cursor-grab active:cursor-grabbing'
                              : 'z-10 cursor-grab'
                        }`}
                      >
                        <div
                          style={{height: `${pipLaneHeightPx}px`}}
                          className={`relative w-full shrink-0 overflow-hidden ${
                            hasBondedAudio ? 'rounded-t-md' : 'rounded-md'
                          } ${
                            clip.isAdjustmentLayer
                              ? 'bg-gradient-to-r from-amber-500/35 via-fuchsia-500/30 to-violet-600/35'
                              : isPip
                                ? 'bg-[#2B1B46]'
                                : 'bg-[#17171E]'
                          } ${
                            selectedClipIdSet.has(clip.id) && selectedClipIds.length > 1
                              ? 'ring-[2px] ring-inset ring-[#38BDF8]'
                              : isSelected
                                ? sideHandleTrimMode
                                  ? 'ring-[2px] ring-inset ring-[#FB923C]'
                                  : clip.isAdjustmentLayer
                                    ? 'ring-[2px] ring-inset ring-amber-400'
                                    : isPip
                                      ? 'ring-[2px] ring-inset ring-[#C084FC] shadow-[0_0_12px_rgba(192,132,252,0.4)]'
                                      : 'ring-[2px] ring-inset ring-[#F43F5E]'
                                : clip.isAdjustmentLayer
                                  ? 'ring-1 ring-inset ring-amber-400/60'
                                  : isPip
                                    ? 'ring-1 ring-inset ring-[#A855F7]/50 hover:ring-[#C084FC]'
                                    : 'ring-1 ring-inset ring-[#FB7185]/25 hover:ring-[#FB7185]/70'
                          }`}
                        >
                          {!clip.isAdjustmentLayer &&
                            renderVideoFilmstripCells(
                              clip,
                              Math.min(94, Math.max(0, leftPct)),
                              Math.min(100 - Math.max(0, leftPct), widthPct),
                              pipLaneHeightPx,
                              true,
                              assetThumb ??
                                (getClipMediaId(clip) === PRIMARY_MEDIA_ID ? thumbnails[0] : undefined)
                            )}
                          <div
                            className={`pointer-events-none absolute inset-0 flex items-center gap-1 overflow-hidden text-[9px] font-bold ${
                              isSelected ? 'pl-4' : 'pl-2'
                            } ${
                              isSelected && renderedWidthPx >= 84 ? 'pr-9' : isSelected ? 'pr-4' : 'pr-2'
                            } ${
                              clip.isAdjustmentLayer
                                ? 'bg-gradient-to-r from-amber-950/75 via-fuchsia-950/35 to-transparent text-amber-100'
                                : isPip
                                  ? 'bg-gradient-to-r from-[#3B0764]/85 via-[#3B0764]/40 to-transparent text-purple-100'
                                  : 'bg-gradient-to-r from-[#0E0E13]/85 via-[#0E0E13]/35 to-transparent text-white'
                            }`}
                          >
                            <span
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded ${
                                clip.isAdjustmentLayer
                                  ? 'bg-amber-400/30 text-amber-200'
                                  : isPip
                                    ? 'bg-[#A855F7]/30 text-[#E9D5FF]'
                                    : 'bg-[#F43F5E]/30 text-[#FDA4AF]'
                              }`}
                            >
                              {clip.isAdjustmentLayer ? (
                                <SlidersHorizontal className="h-2.5 w-2.5" />
                              ) : isPip ? (
                                <PictureInPicture2 className="h-2.5 w-2.5" />
                              ) : (
                                <Film className="h-2.5 w-2.5" />
                              )}
                            </span>
                            <span className="truncate">{clip.label}</span>
                            {clip.isAdjustmentLayer && (
                              <span className="rounded bg-amber-400/85 px-1 text-[7.5px] font-black text-slate-950">
                                ADJ
                              </span>
                            )}
                            {clip.compoundGroupId && (
                              <span className="rounded bg-indigo-500/85 px-1 text-[7.5px] font-black text-white">
                                GRP
                              </span>
                            )}
                            {Boolean(
                              (clip.animIn && clip.animIn !== 'none') ||
                                (clip.animOut && clip.animOut !== 'none') ||
                                (clip.animCombo && clip.animCombo !== 'none')
                            ) && (
                              <Sparkles className="h-2.5 w-2.5 shrink-0 text-[#38BDF8]" />
                            )}
                            {widthPct >= 24 && (
                              <span
                                className={`font-mono-num ml-auto shrink-0 text-[8px] ${
                                  isPip ? 'text-purple-200/80' : 'text-white/70'
                                }`}
                              >
                                {formatSecondsShort(dur)}
                              </span>
                            )}
                          </div>
                          {clip.keyframes.length > 0 && (
                            <div className="pointer-events-none absolute inset-x-3 bottom-1 z-30 h-3">
                              {clip.keyframes.map((kf) => {
                                const kfPct = Math.min(
                                  96,
                                  Math.max(4, (kf.timeOffsetSec / Math.max(0.1, dur)) * 100)
                                );
                                return (
                                  <button
                                    key={kf.id}
                                    type="button"
                                    onPointerDown={(e) =>
                                      startKeyframeDiamondDrag(
                                        e,
                                        clip,
                                        kf.id,
                                        kf.timeOffsetSec,
                                        dur,
                                        renderedWidthPx
                                      )
                                    }
                                    title={`${tr('Anahtar Kare', 'Keyframe')} @ ${kf.timeOffsetSec.toFixed(2)}s`}
                                    style={{left: `${kfPct}%`}}
                                    className="pointer-events-auto absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 cursor-ew-resize touch-none bg-[#C084FC] shadow-[0_0_6px_rgba(192,132,252,0.9)] ring-1 ring-white/80 hover:scale-125 after:absolute after:-inset-2 after:content-['']"
                                  />
                                );
                              })}
                            </div>
                          )}
                          {isSelected && renderedWidthPx >= 84 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (isRecentScrollPan()) return;
                                onOpenItemPopup('video', clip.id);
                              }}
                              title={tr('Klip İşlemleri', 'Clip Actions')}
                              aria-label={tr('Klip İşlemleri', 'Clip Actions')}
                              className={`absolute right-4 top-1/2 z-30 flex h-4.5 w-4.5 -translate-y-1/2 items-center justify-center rounded bg-black/80 ring-1 hover:bg-[#F43F5E] hover:text-white after:absolute after:-inset-0.5 after:content-[''] ${
                                isPip
                                  ? 'text-[#D8B4FE] ring-[#C084FC]/45'
                                  : 'text-[#FB7185] ring-[#F43F5E]/45'
                              }`}
                            >
                              <MoreHorizontal className="h-3 w-3" />
                            </button>
                          )}
                          {isSelected && (
                            <div
                              onPointerDown={(e) => {
                                if (!sideHandleTrimMode && renderedWidthPx < 76) return;
                                e.stopPropagation();
                                onStartTimelineDrag(e, 'trim-left', clip.id);
                              }}
                              title={
                                sideHandleTrimMode
                                  ? tr('Sol kenarı kırp', 'Trim left edge')
                                  : tr(
                                      'Zaman çizelgesini yakınlaştır (Kırpma için Kes → Kenar Kırp)',
                                      'Drag to zoom timeline (Cut → Edge Trim to trim)'
                                    )
                              }
                              style={{width: `min(11px, max(5px, ${renderedWidthPx / 4}px))`}}
                              className={`absolute inset-y-0 left-0 z-25 flex items-center justify-center after:absolute after:inset-y-0 after:content-[''] ${
                                !sideHandleTrimMode && renderedWidthPx < 76
                                  ? 'pointer-events-none after:inset-x-0'
                                  : !sideHandleTrimMode || renderedWidthPx < 44
                                    ? 'cursor-ew-resize touch-none after:inset-x-0'
                                    : 'cursor-ew-resize touch-none after:-inset-x-1.5'
                              } ${hasBondedAudio ? 'rounded-tl-md' : 'rounded-l-md'} ${
                                sideHandleTrimMode
                                  ? 'bg-[#FB923C]'
                                  : isPip
                                    ? 'bg-[#C084FC]'
                                    : 'bg-[#FB7185]'
                              }`}
                            >
                              <span className="h-3.5 w-[2px] rounded-full bg-[#09090B]/85" />
                            </div>
                          )}
                          {isSelected && (
                            <div
                              onPointerDown={(e) => {
                                if (!sideHandleTrimMode && renderedWidthPx < 76) return;
                                e.stopPropagation();
                                onStartTimelineDrag(e, 'trim-right', clip.id);
                              }}
                              title={
                                sideHandleTrimMode
                                  ? tr('Sağ kenarı kırp', 'Trim right edge')
                                  : tr(
                                      'Zaman çizelgesini yakınlaştır (Kırpma için Kes → Kenar Kırp)',
                                      'Drag to zoom timeline (Cut → Edge Trim to trim)'
                                    )
                              }
                              style={{width: `min(11px, max(5px, ${renderedWidthPx / 4}px))`}}
                              className={`absolute inset-y-0 right-0 z-30 flex items-center justify-center after:absolute after:inset-y-0 after:content-[''] ${
                                !sideHandleTrimMode && renderedWidthPx < 76
                                  ? 'pointer-events-none after:inset-x-0'
                                  : !sideHandleTrimMode || renderedWidthPx < 44
                                    ? 'cursor-ew-resize touch-none after:inset-x-0'
                                    : 'cursor-ew-resize touch-none after:-inset-x-1.5'
                              } ${hasBondedAudio ? 'rounded-tr-md' : 'rounded-r-md'} ${
                                sideHandleTrimMode
                                  ? 'bg-[#FB923C]'
                                  : isPip
                                    ? 'bg-[#C084FC]'
                                    : 'bg-[#FB7185]'
                              }`}
                            >
                              <span className="h-3.5 w-[2px] rounded-full bg-[#09090B]/85" />
                            </div>
                          )}
                        </div>

                        {/* Flush Bonded Audio Dock directly underneath V2..V5 video frame */}
                        {hasBondedAudio &&
                          renderBondedAudioFooter(
                            clip,
                            pipTrackIdx,
                            renderedWidthPx,
                            isSelected,
                            Math.min(
                              100,
                              Math.min(94, Math.max(0, leftPct)) +
                                Math.min(100 - Math.max(0, leftPct), widthPct)
                            )
                          )}
                      </div>

                      {(hasActiveTransition || (isTouchingPrev && renderedWidthPx >= 28)) && (
                        <button
                          type="button"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                          }}
                          onTouchStart={(e) => {
                            e.stopPropagation();
                          }}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenSeamTransition('video', clip.id);
                          }}
                          style={{
                            left: `${Math.min(98, Math.max(2, leftPct))}%`,
                            top: `${Math.round(pipLaneHeightPx / 2)}px`,
                          }}
                          title={
                            hasActiveTransition
                              ? `${clip.transitionIn.toUpperCase()} (${clip.transitionDurationSec.toFixed(1)}s)`
                              : tr('Video Geçiş Efekti Ekle', 'Add Video Cut Transition')
                          }
                          aria-label={
                            hasActiveTransition
                              ? `${clip.transitionIn.toUpperCase()} (${clip.transitionDurationSec.toFixed(1)}s)`
                              : tr('Video Geçiş Efekti Ekle', 'Add Video Cut Transition')
                          }
                          className={`absolute z-40 flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-md border shadow-md transition-transform active:scale-90 after:absolute after:-inset-0.5 after:content-[''] ${
                            hasActiveTransition
                              ? isPip
                                ? 'border-[#C084FC] bg-[#24123D] text-[#E9D5FF]'
                                : 'border-[#F43F5E] bg-[#281018] text-[#FB7185]'
                              : isPip
                                ? 'border-[#C084FC]/35 bg-[#141418] text-[#E9D5FF]/85 hover:border-[#C084FC]'
                                : 'border-[#FB7185]/35 bg-[#141418] text-[#FDA4AF]/90 hover:border-[#F43F5E] hover:text-[#FB7185]'
                          }`}
                        >
                          {hasActiveTransition ? (
                            <Sparkles className="h-3 w-3" />
                          ) : (
                            <Plus className="h-3 w-3" />
                          )}
                        </button>
                      )}
                    </React.Fragment>
                  );
                })}
                {activeAudioLayoutMode === 'embedded' &&
                  (attachedOrigByVideoTrack[pipTrackIdx]?.length ?? 0) > 0 && (
                    <div
                      style={{width: `${emptyRowStickyWidthPx}px`, maxWidth: '100%'}}
                      className="pointer-events-none sticky left-0 top-0 z-35 flex justify-end px-1.5 pt-1"
                    >
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleAttachedRowExpanded(pipTrackIdx);
                        }}
                        title={
                          expandedAttachedRows[pipTrackIdx]
                            ? tr(
                                `V${pipTrackIdx + 1} bağlı A${pipTrackIdx + 1} ses satırını kapat`,
                                `Collapse V${pipTrackIdx + 1} attached A${pipTrackIdx + 1} lane`
                              )
                            : tr(
                                `V${pipTrackIdx + 1} bağlı A${pipTrackIdx + 1} ses satırını altında aç`,
                                `Expand V${pipTrackIdx + 1} attached A${pipTrackIdx + 1} lane below`
                              )
                        }
                        aria-label={tr(
                          `V${pipTrackIdx + 1} bağlı A${pipTrackIdx + 1} ses satırını aç/kapat`,
                          `Toggle V${pipTrackIdx + 1} attached A${pipTrackIdx + 1} lane`
                        )}
                        className={`pointer-events-auto flex h-4.5 items-center gap-0.5 rounded border px-1.5 text-[8.5px] font-black shadow-md transition-colors active:scale-95 ${
                          expandedAttachedRows[pipTrackIdx]
                            ? 'border-[#38BDF8] bg-[#103048]/95 text-[#7DD3FC]'
                            : 'border-[#38BDF8]/55 bg-[#0C1D2B]/90 text-[#BAE6FD] hover:border-[#38BDF8]'
                        }`}
                      >
                        <span>{`A${pipTrackIdx + 1}`}</span>
                        {expandedAttachedRows[pipTrackIdx] ? (
                          <ChevronUp className="h-2.5 w-2.5" />
                        ) : (
                          <ChevronDown className="h-2.5 w-2.5" />
                        )}
                      </button>
                    </div>
                  )}
              </div>
              {hasPairedAudioSubLane(pipTrackIdx) && renderPairedAttachedAudioRow(pipTrackIdx)}
              </React.Fragment>
            );
          })}

          {/* DYNAMIC TEXT LANES (T1..T6) & WATERMARK (W1) */}
          {(textRowIndices.length > 0 || hasWatermark) && (
            <div className={`flex flex-col ${isDenseTracks ? 'gap-1' : 'gap-1.5'}`}>
          {textRowIndices.map((rowIdx) => {
            const rowClips = project.textClips
              .filter((t) => (t.trackRow ?? 0) === rowIdx)
              .sort((a, b) => a.timelineStart - b.timelineStart);
            const isRemovableEmpty = rowClips.length === 0;
            return renderTextRow(rowClips, rowIdx, isRemovableEmpty);
          })}

          {/* LANE W1: WATERMARK TIMED BAR (Shown when watermark active) */}
          {hasWatermark && (
            <div
              className={`relative rounded-lg bg-white/[0.025] transition-opacity ${
                isDenseTracks ? 'h-6.5' : 'h-7.5'
              } ${
                trackVisibility.w1 ? 'opacity-100' : 'opacity-30'
              }`}
            >
              {(() => {
                const wmStart = watermark.fullDuration ? 0 : watermark.startSec;
                const wmEnd = watermark.fullDuration ? totalTimelineDur : watermark.endSec;
                const wmDur = Math.max(0.4, wmEnd - wmStart);
                const leftPct = (wmStart / safeCanvasDur) * 100;
                const widthPct = Math.max(7, (wmDur / safeCanvasDur) * 100);
                const isSelected = selectedLayerType === 'watermark';
                return (
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label={
                      watermark.mode === 'image'
                        ? tr('Logo Filigranı', 'Logo Watermark')
                        : `${tr('Filigran', 'Watermark')}: ${watermark.text || '@morph'}`
                    }
                    aria-pressed={isSelected}
                    onPointerDown={(e) => onStartTimelineDrag(e, 'move-watermark')}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isRecentScrollPan()) return;
                      onSelectWatermark();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        e.stopPropagation();
                        onSelectWatermark();
                      }
                    }}
                    style={{
                      left: `${Math.min(93, Math.max(0, leftPct))}%`,
                      width: `${Math.min(100 - Math.max(0, leftPct), widthPct)}%`,
                    }}
                    className={`absolute inset-y-0.5 flex items-center overflow-hidden rounded-md text-[10px] font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FB923C] ${
                      freeTimelineMode || isSelected ? 'touch-none' : 'touch-pan-x touch-pan-y'
                    } ${
                      isSelected
                        ? `z-20 cursor-grab bg-[#F97316]/35 text-[#FFEDD5] ring-[1.5px] ring-inset ${
                            sideHandleTrimMode ? 'ring-[#F59E0B]' : 'ring-[#FB923C]'
                          } active:cursor-grabbing`
                        : 'cursor-grab bg-[#F97316]/22 text-[#FED7AA] ring-1 ring-inset ring-[#F97316]/45 hover:bg-[#F97316]/32'
                    }`}
                  >
                    {isSelected && (
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          onStartTimelineDrag(e, 'trim-watermark-left');
                        }}
                        className={`absolute inset-y-0 left-0 z-20 flex w-2.5 cursor-ew-resize touch-none items-center justify-center rounded-l-md after:absolute after:-inset-x-1.5 after:inset-y-0 after:content-[''] ${
                          sideHandleTrimMode ? 'bg-[#F59E0B]' : 'bg-[#FB923C]'
                        }`}
                      >
                        <span className="h-3.5 w-[2px] rounded-full bg-[#09090B]/80" />
                      </div>
                    )}
                    <div
                      className={`pointer-events-none flex min-w-0 flex-1 items-center gap-1 ${
                        isSelected ? 'pl-3.5 pr-3.5' : 'pl-2 pr-2'
                      }`}
                    >
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded bg-[#F97316]/25 text-[#FB923C]">
                        <Stamp className="h-2.5 w-2.5" />
                      </span>
                      <span className="truncate">
                        {watermark.mode === 'image'
                          ? tr('Logo Filigranı', 'Logo Watermark')
                          : watermark.text || '@morph'}
                      </span>
                    </div>
                    {isSelected && (
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          onStartTimelineDrag(e, 'trim-watermark-right');
                        }}
                        className={`absolute inset-y-0 right-0 z-20 flex w-2.5 cursor-ew-resize touch-none items-center justify-center rounded-r-md after:absolute after:-inset-x-1.5 after:inset-y-0 after:content-[''] ${
                          sideHandleTrimMode ? 'bg-[#F59E0B]' : 'bg-[#FB923C]'
                        }`}
                      >
                        <span className="h-3.5 w-[2px] rounded-full bg-[#09090B]/80" />
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}
            </div>
          )}

          {/* VE-14: DEDICATED VECTOR SHAPE & REGIONAL BLUR/PIXELATE CENSOR LANE (S1) */}
          {(project.shapeClips?.length ?? 0) > 0 && (
            <div className={`relative rounded-lg bg-[#1C160C]/80 ${isDenseTracks ? 'h-6.5' : 'h-7.5'}`}>
              <span className="pointer-events-none absolute left-1.5 top-1/2 z-0 -translate-y-1/2 rounded bg-black/45 px-1 py-0.5 text-[8px] font-black tracking-wider text-amber-300/80">
                S1
              </span>
              {(project.shapeClips ?? []).map((shape) => {
                const leftPct = (shape.timelineStart / safeCanvasDur) * 100;
                const widthPct = Math.max(5.5, (shape.durationSec / safeCanvasDur) * 100);
                const isSel = selectedShapeId === shape.id;
                const kindLabel =
                  shape.shapeType === 'blur_box'
                    ? tr('Bulanık Sansür', 'Blur Censor')
                    : shape.shapeType === 'pixelate_box'
                      ? tr('Piksel Sansür', 'Pixelate')
                      : shape.shapeType === 'arrow'
                        ? tr('Ok', 'Arrow')
                        : shape.shapeType === 'circle'
                          ? tr('Daire', 'Circle')
                          : tr('Kutu', 'Rect');
                return (
                  <div
                    key={shape.id}
                    role="button"
                    tabIndex={0}
                    onPointerDown={(e) => startShapeClipDrag(e, shape)}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectShape?.(shape.id);
                    }}
                    style={{
                      left: `${Math.min(94, Math.max(0, leftPct))}%`,
                      width: `${Math.min(100 - Math.max(0, leftPct), widthPct)}%`,
                    }}
                    className={`absolute inset-y-0.5 flex cursor-grab items-center gap-1 overflow-hidden rounded-md px-1.5 text-[9.5px] font-bold touch-none ${
                      isSel
                        ? 'z-20 bg-amber-500/35 text-amber-100 ring-[1.5px] ring-inset ring-amber-400'
                        : 'z-10 bg-amber-500/20 text-amber-200 ring-1 ring-inset ring-amber-400/45 hover:bg-amber-500/30'
                    }`}
                  >
                    <Square className="h-2.5 w-2.5 shrink-0 text-amber-300" />
                    <span className="truncate">{kindLabel}</span>
                    {isSel && onDeleteShapeClip && (
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteShapeClip(shape.id);
                        }}
                        title={tr('Şekli Sil', 'Delete Shape')}
                        className="ml-auto flex h-4 w-4 shrink-0 items-center justify-center rounded bg-black/70 text-rose-300 hover:bg-rose-500 hover:text-white"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* LANE A1 + DYNAMIC EXTRA AUDIO LANES (Full A1..A6 in Classic; Independent/Detached Audio in Paired/Bonded/Toggle) */}
          <div className={`flex flex-col ${isDenseTracks ? 'gap-1' : 'gap-1.5'}`}>
          {(() => {
            const a1AttachedOrig = isAttachedHandledByVideoLanes ? [] : (attachedOrigByAudioRow[0] ?? []);
            const a1HasContent = a1Audios.length > 0 || a1AttachedOrig.length > 0;
            const isA1DropTarget =
              activeDragLaneHint?.kind === 'audio' && activeDragLaneHint.row === 0;
            const isA1RemovableEmpty = !a1HasContent && audioRowCount > 1;
            const isCompactIndependentEmpty =
              isAttachedHandledByVideoLanes &&
              !a1HasContent &&
              extraAudioRowIndices.length === 0 &&
              !isA1DropTarget;

            return (
              <>
                {/* LANE A1 / INDEPENDENT AUDIO ROW 0 */}
                <div
                  className={`relative rounded-lg transition-all ${
                    isCompactIndependentEmpty
                      ? 'h-7'
                      : isDenseTracks
                        ? 'h-7'
                        : 'h-9'
                  } ${
                    isA1DropTarget
                      ? 'bg-[#34D399]/16 ring-1 ring-inset ring-[#34D399]'
                      : isAttachedHandledByVideoLanes
                        ? 'bg-[#0D101B]/65'
                        : 'bg-[#0C1614]/85'
                  } ${trackVisibility.a1 && !project.masterMuted ? 'opacity-100' : 'opacity-40'}`}
                >
                  {isAttachedHandledByVideoLanes && !isA1DropTarget && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 rounded-lg border border-dashed border-white/[0.08]"
                    />
                  )}
                  {onToggleTrackLock || onToggleTrackSolo ? (
                    renderLaneLockSolo(
                      'a1',
                      isAttachedHandledByVideoLanes ? 'M1' : 'A1',
                      'text-[#6EE7B7]'
                    )
                  ) : (
                    <span className="pointer-events-none absolute left-1.5 top-1/2 z-0 -translate-y-1/2 rounded bg-black/45 px-1 py-0.5 text-[8px] font-black tracking-wider text-[#6EE7B7]/70">
                      {isAttachedHandledByVideoLanes ? 'M1' : 'A1'}
                    </span>
                  )}
                  {!a1HasContent && (
                    <div
                      style={{width: `${emptyRowStickyWidthPx}px`, maxWidth: '100%'}}
                      className="sticky left-0 z-[4] flex h-full items-center justify-center gap-2 px-7 text-[10px] font-bold text-[#6EE7B7]/80"
                    >
                      {isA1DropTarget ? (
                        <>
                          <Music className="h-3.5 w-3.5" />
                          <span>
                            {isAttachedHandledByVideoLanes
                              ? tr('Bağımsız Ses Satırına Bırak (M1)', 'Drop onto External Audio (M1)')
                              : tr('Ses Satırına Bırak (A1)', 'Drop onto Audio Row (A1)')}
                          </span>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={() => onQuickAddAudio(0)}
                            className="flex items-center gap-1 rounded border border-[#34D399]/30 bg-[#10B981]/10 px-2 py-0.5 text-[#A7F3D0]/95 transition-colors hover:border-[#34D399]/60 hover:bg-[#10B981]/22 hover:text-white"
                          >
                            <Plus className="h-3 w-3 shrink-0" />
                            <span>
                              {isAttachedHandledByVideoLanes
                                ? tr('Harici / Ayrılmış Ses Ekle', 'Add External / Detached Audio')
                                : tr('A1 Ses Ekle', 'Add Audio to A1')}
                            </span>
                          </button>
                          {isA1RemovableEmpty && onRemoveEmptyTrackRow && (
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                onRemoveEmptyTrackRow('audio', 0);
                              }}
                              title={tr('A1 boş satırını sil', 'Delete empty A1 row')}
                              aria-label={tr('A1 boş satırını sil', 'Delete empty A1 row')}
                              className="flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/12 px-2 py-0.5 text-[9.5px] font-bold text-rose-300 transition-colors hover:border-rose-400 hover:bg-rose-500/24 hover:text-white active:scale-95"
                            >
                              <Trash2 className="h-2.5 w-2.5 shrink-0" />
                              <span>{tr('Satır Sil', 'Remove Row')}</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )}
                  {renderAttachedOrigAudioCards(a1AttachedOrig, 0)}
                  {renderDetachPromptForClips(a1AttachedOrig)}
                  {renderIndependentAudioCards(a1Audios)}
                </div>

                {/* DYNAMIC EXTRA AUDIO LANES (A2, A3, A4, A5, A6 — Never overlap on same row!) */}
                {extraAudioRowIndices.map((rowIdx) => {
                  const rowAudios = independentAudios
                    .filter((a) => (a.trackRow ?? 0) === rowIdx)
                    .sort((a, b) => a.timelineStart - b.timelineStart);
                  const rowAttachedOrig = isAttachedHandledByVideoLanes
                    ? []
                    : (attachedOrigByAudioRow[rowIdx] ?? []);
                  const rowHasContent = rowAudios.length > 0 || rowAttachedOrig.length > 0;
                  const isDropTarget =
                    activeDragLaneHint?.kind === 'audio' && activeDragLaneHint.row === rowIdx;
                  const rowLabel = isAttachedHandledByVideoLanes ? `M${rowIdx + 1}` : `A${rowIdx + 1}`;
                  const isRemovableEmpty = !rowHasContent && rowIdx >= 1;

                  return (
                    <div
                      key={`audio-row-${rowIdx}`}
                      className={`relative rounded-lg transition-all ${
                        isDenseTracks ? 'h-7' : 'h-9'
                      } ${
                        isDropTarget
                          ? 'bg-[#818CF8]/22 ring-1 ring-[#818CF8]'
                          : rowIdx % 2 === 1
                            ? 'bg-[#12122A]/80'
                            : 'bg-[#0F1B24]/80'
                      } ${trackVisibility.a2 && !project.masterMuted ? 'opacity-100' : 'opacity-35'}`}
                    >
                      {onToggleTrackLock || onToggleTrackSolo ? (
                        renderLaneLockSolo(`a${rowIdx + 1}`, rowLabel, 'text-[#A5B4FC]')
                      ) : (
                        <span className="pointer-events-none absolute left-1.5 top-1/2 z-0 -translate-y-1/2 rounded bg-black/45 px-1 py-0.5 text-[8px] font-black tracking-wider text-[#A5B4FC]/75">
                          {rowLabel}
                        </span>
                      )}
                      {!rowHasContent && (
                        <div
                          style={{width: `${emptyRowStickyWidthPx}px`, maxWidth: '100%'}}
                          className="sticky left-0 z-[4] flex h-full items-center justify-center gap-2 px-7 text-[10px] font-bold text-[#C7D2FE]/75"
                        >
                          {isDropTarget ? (
                            <>
                              <Music className="h-3.5 w-3.5" />
                              <span>
                                {tr(
                                  `Ses Satırına Bırak (${rowLabel})`,
                                  `Drop onto Audio Row (${rowLabel})`
                                )}
                              </span>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={() => onQuickAddAudio(rowIdx)}
                                className="flex items-center gap-1 rounded border border-[#818CF8]/28 bg-[#818CF8]/10 px-2 py-0.5 text-[#C7D2FE]/90 transition-colors hover:border-[#818CF8]/55 hover:bg-[#818CF8]/22 hover:text-white"
                              >
                                <Plus className="h-3 w-3 shrink-0" />
                                <span>{tr(`${rowLabel} Ses Ekle`, `Add Audio to ${rowLabel}`)}</span>
                              </button>
                              {isRemovableEmpty && onRemoveEmptyTrackRow && (
                                <button
                                  type="button"
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onRemoveEmptyTrackRow('audio', rowIdx);
                                  }}
                                  title={tr(`${rowLabel} boş satırını sil`, `Delete empty ${rowLabel} row`)}
                                  aria-label={tr(`${rowLabel} boş satırını sil`, `Delete empty ${rowLabel} row`)}
                                  className="flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/12 px-2 py-0.5 text-[9.5px] font-bold text-rose-300 transition-colors hover:border-rose-400 hover:bg-rose-500/24 hover:text-white active:scale-95"
                                >
                                  <Trash2 className="h-2.5 w-2.5 shrink-0" />
                                  <span>{tr('Satır Sil', 'Remove Row')}</span>
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      )}
                      {renderAttachedOrigAudioCards(rowAttachedOrig, rowIdx)}
                      {renderDetachPromptForClips(rowAttachedOrig)}
                      {renderIndependentAudioCards(rowAudios)}
                    </div>
                  );
                })}
              </>
            );
          })()}
          </div>

          {/* OPTIONAL ACTIVE FX / COLOR INDICATOR BAR (Tap to edit · Press & hold to delete) */}
          {hasActiveLookOrFx && (
            <button
              type="button"
              onPointerDown={handleLookBarPointerDown}
              onPointerMove={handleLookBarPointerMove}
              onPointerUp={() => cancelLookHold(true)}
              onPointerCancel={() => cancelLookHold(false)}
              onPointerLeave={() => cancelLookHold(false)}
              onContextMenu={(e) => e.preventDefault()}
              onClick={() => {
                if (lookHoldSuppressedClickRef.current) {
                  lookHoldSuppressedClickRef.current = false;
                  return;
                }
                onOpenFxOrColor(
                  project.colorFilter !== 'orig' ||
                    (hasCustomColorGrade && (!project.vfx.visualFx || project.vfx.visualFx === 'none'))
                    ? 'color'
                    : 'fx'
                );
              }}
              title={tr(
                'Düzenlemek için dokun · Silmek için basılı tut',
                'Tap to edit · Press & hold to delete'
              )}
              className={`relative flex h-6 w-full select-none items-center justify-between overflow-hidden rounded-md px-2.5 text-[9.5px] font-bold transition-colors ${
                lookHoldProgress > 0
                  ? 'bg-rose-500/15 text-rose-200 ring-1 ring-rose-400/70'
                  : 'bg-[#2DD4BF]/12 text-[#5EEAD4] ring-1 ring-[#2DD4BF]/25 hover:bg-[#2DD4BF]/18'
              }`}
            >
              {lookHoldProgress > 0 && (
                <span
                  aria-hidden="true"
                  style={{width: `${Math.round(lookHoldProgress * 100)}%`}}
                  className="pointer-events-none absolute inset-y-0 left-0 bg-rose-500/35"
                />
              )}
              <span className="sticky left-0 z-10 flex min-w-0 items-center gap-1.5 truncate">
                <Sparkles className="h-3 w-3 shrink-0" />
                <span className="truncate">{activeFxLabel}</span>
              </span>
              {lookHoldProgress > 0 ? (
                <span className="sticky right-0 z-10 shrink-0 text-[9px] font-extrabold text-rose-200">
                  {tr('Siliniyor…', 'Deleting…')}
                </span>
              ) : (
                <ChevronRight className="sticky right-0 z-10 h-3 w-3 shrink-0 opacity-75" />
              )}
            </button>
          )}

          {/* Zero-height marker at exact bottom pixel of the lowest timeline track row for 1:1 parallel Armadillo fold */}
          <div
            data-armadillo-tracks-end="true"
            aria-hidden="true"
            className="pointer-events-none -mt-1.5 h-0 w-full shrink-0"
          />

          {/* MAGNETIC SNAP GUIDE LINE — centered dot on line, draws cleanly into side margin without inner clip */}
          {snapGuideTime !== null && (() => {
            const snapPct = Math.min(100, Math.max(0, (snapGuideTime / safeCanvasDur) * 100));
            return (
              <div
                style={{left: `${snapPct}%`}}
                className="pointer-events-none absolute bottom-0 top-0 z-30 w-[1.5px] -translate-x-1/2 bg-[#38BDF8] shadow-[0_0_10px_#38BDF8]"
              >
                <span className="absolute -top-0.5 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-[#38BDF8] shadow-[0_0_6px_#38BDF8]" />
              </div>
            );
          })()}

          {/* PLAYHEAD NEEDLE + STRICTLY CENTERED CAP + INTERACTIVE SPLIT TRIGGER */}
          <div
            style={{left: `${playheadPct}%`}}
            className="pointer-events-none absolute bottom-0 top-0 z-40 w-[1.5px] -translate-x-1/2 bg-[#F43F5E] shadow-[0_0_6px_rgba(244,63,94,0.65)]"
          >
            {/* Draggable Playhead Cap — always dead-centered on the vertical red line */}
            <div
              onPointerDown={beginPlayheadScrubWithPopup}
              className="pointer-events-auto absolute top-0 left-1/2 flex h-[9px] w-3 -translate-x-1/2 cursor-ew-resize touch-none items-center justify-center rounded-b-[3px] bg-[#F43F5E] shadow-md after:absolute after:-inset-y-2 after:inset-x-0 after:content-['']"
            >
              <span className="h-1.5 w-[1.5px] rounded-full bg-[#FFE4E6]/90" />
            </div>
          </div>

          {/* Live Split Trigger cleanly positioned at the bottom tip of active tracks (clamped inside edges) */}
          {canSplitActiveLayer && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onSplit();
              }}
              style={{left: `clamp(12px, ${playheadPct}%, calc(100% - 12px))`}}
              title={tr(
                `Aktif ${activeLayerMeta.label} Katmanını Buradan Böl`,
                `Split Active ${activeLayerMeta.label} Here`
              )}
              aria-label={tr(
                `Aktif ${activeLayerMeta.label} Katmanını Buradan Böl`,
                `Split Active ${activeLayerMeta.label} Here`
              )}
              className="pointer-events-auto absolute bottom-0 z-40 flex h-6 w-6 -translate-x-1/2 items-center justify-center rounded-full border border-white/25 bg-[#F43F5E] text-white shadow-[0_2px_10px_rgba(244,63,94,0.65)] transition-transform hover:scale-110 active:scale-95 after:absolute after:-inset-y-2 after:inset-x-0 after:content-['']"
            >
              <SquareSplitHorizontal className="h-3 w-3" />
            </button>
          )}
          </div>

          {/* SLEEK ICON-FIRST INLINE QUICK-ADD STRIP (Toggleable from ^ Hidden Tools tray) */}
          {showQuickAddBar && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1.5">
              <button
                type="button"
                title={tr('Video Ekle', 'Add Video')}
                aria-label={tr('Video Ekle', 'Add Video')}
                onClick={() => onImportVideos(0)}
                className="flex h-7 w-9 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-white/[0.03] text-[#FB7185] hover:border-[#F43F5E]/45 hover:bg-[#F43F5E]/12"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title={tr('PiP Video Ekle', 'Add PiP Video')}
                aria-label={tr('PiP Video Ekle', 'Add PiP Video')}
                onClick={() => onImportVideos(1)}
                className="flex h-7 w-9 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-white/[0.03] text-[#C084FC] hover:border-[#C084FC]/40 hover:bg-[#C084FC]/12"
              >
                <PictureInPicture2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title={tr('Ses Ekle', 'Add Audio')}
                aria-label={tr('Ses Ekle', 'Add Audio')}
                onClick={() => onQuickAddAudio()}
                className="flex h-7 w-9 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-white/[0.03] text-[#34D399] hover:border-[#34D399]/40 hover:bg-[#34D399]/12"
              >
                <Music className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title={tr('Metin Ekle', 'Add Text')}
                aria-label={tr('Metin Ekle', 'Add Text')}
                onClick={() => onQuickAddText()}
                className="flex h-7 w-9 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-white/[0.03] text-[#38BDF8] hover:border-[#38BDF8]/40 hover:bg-[#38BDF8]/12"
              >
                <Type className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title={tr('Filigran', 'Watermark')}
                aria-label={tr('Filigran', 'Watermark')}
                onClick={onOpenWatermarkTab}
                className="flex h-7 w-9 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-white/[0.03] text-[#FB923C] hover:border-[#FB923C]/45 hover:bg-[#FB923C]/12"
              >
                <Stamp className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Confirmation dialog when holding to delete active Color / FX bar */}
      {showLookDeleteConfirm &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setShowLookDeleteConfirm(false)}
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[320px] rounded-2xl border border-white/[0.12] bg-[#131318] p-4 text-white shadow-[0_20px_50px_rgba(0,0,0,0.85)]"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-500/35 bg-rose-500/15 text-rose-400">
                  <Trash2 className="h-4.5 w-4.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="break-normal text-sm font-bold text-white">
                    {tr('Filtre / Efekt Silinsin mi?', 'Delete Filter / FX?')}
                  </h3>
                  <p className="mt-1 break-normal text-xs leading-relaxed text-white/70">
                    {tr(
                      `"${activeFxLabel}" katmanı kaldırılacak. İstersen Geri Al ile tekrar getirebilirsin.`,
                      `"${activeFxLabel}" layer will be removed. You can restore it anytime with Undo.`
                    )}
                  </p>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setShowLookDeleteConfirm(false)}
                  className="flex min-h-[44px] items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] px-3 text-xs font-bold text-white/85 transition-colors hover:bg-white/[0.09] active:scale-[0.98]"
                >
                  {tr('Vazgeç', 'Cancel')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowLookDeleteConfirm(false);
                    onClearActiveLookOrFx?.();
                  }}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-rose-400/50 bg-rose-500/20 px-3 text-xs font-bold text-rose-200 transition-colors hover:bg-rose-500/30 hover:text-white active:scale-[0.98]"
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0" />
                  <span>{tr('Sil', 'Delete')}</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
};

export const MultiTrackTimeline = React.memo(MultiTrackTimelineInner);
MultiTrackTimeline.displayName = 'MultiTrackTimeline';
