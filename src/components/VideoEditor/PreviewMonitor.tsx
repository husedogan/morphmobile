import React from 'react';
import {resolveCaptionFont} from '../../engine/textFonts';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Diamond,
  Maximize2,
  Minimize2,
  Move,
  Pause,
  Play,
  Redo2,
  RotateCcw,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  AudioMasterDspSettings,
  ClipMaskSettings,
  ColorGradingSettings,
  DEFAULT_PIP_RECT,
  DEFAULT_WATERMARK,
  NleProjectState,
  TimelineFxClip,
  TimelineShapeClip,
  TimelineTextClip,
  TimelineVideoClip,
  audioClipTimelineDuration,
  clipTimelineDuration,
  formatSmpteTimecode,
  getClipAudioTrackRow,
  getClipTrackIndex,
  interpolateAudioVolume,
  interpolateMotionKeyframes,
  isClipPipOverlay,
  sampleClipSpeedAtProgress,
  timelineOffsetToSourceOffset,
} from '../../engine/videoTimelineEngine';
import {applyLiveAudioDsp} from '../../engine/liveAudioDsp';
import {InterpolatedKeyframeState, interpolateClipKeyframes} from '../../engine/keyframeEngine';
import {
  ActiveFxOverlayEntry,
  EvaluatedClipAnimStyle,
  EvaluatedTransitionStyle,
  evaluateActiveFxStack,
  evaluateClipAnimation,
} from '../../engine/previewEngine';
import {evaluateTextAnimation} from '../../engine/textAnimationEngine';
import {StudioTooltipBtn} from './StudioTooltipBtn';

function buildCssMaskStyle(mask?: ClipMaskSettings): React.CSSProperties {
  if (!mask || mask.shape === 'none') return {};
  const cx = Math.max(0, Math.min(100, mask.posX ?? 50));
  const cy = Math.max(0, Math.min(100, mask.posY ?? 50));
  const scale = Math.max(10, Math.min(150, mask.scale ?? 70));
  const feather = Math.max(0, Math.min(100, mask.feather ?? 0));
  const angle = Number.isFinite(mask.angle) ? mask.angle : 0;
  const inv = Boolean(mask.invert);

  const solid = inv ? 'transparent' : 'black';
  const clear = inv ? 'black' : 'transparent';

  if (mask.shape === 'linear') {
    const halfFeather = Math.max(0.5, feather * 0.45);
    const stopA = Math.max(0, Math.min(100, cy - halfFeather));
    const stopB = Math.max(stopA + 0.1, Math.min(100, cy + halfFeather));
    const grad = `linear-gradient(${angle}deg, ${solid} 0%, ${solid} ${stopA.toFixed(1)}%, ${clear} ${stopB.toFixed(1)}%, ${clear} 100%)`;
    return {maskImage: grad, WebkitMaskImage: grad};
  }

  if (mask.shape === 'radial' || mask.shape === 'circle') {
    const r = Math.max(8, scale * 0.5);
    const inner = Math.max(0, r - feather * 0.38);
    const outer = Math.min(100, r + Math.max(0.5, feather * 0.38));
    const grad = `radial-gradient(circle at ${cx.toFixed(1)}% ${cy.toFixed(1)}%, ${solid} 0%, ${solid} ${inner.toFixed(1)}%, ${clear} ${outer.toFixed(1)}%, ${clear} 100%)`;
    return {maskImage: grad, WebkitMaskImage: grad};
  }

  if (mask.shape === 'rect') {
    const halfW = Math.max(6, scale * 0.44);
    const halfH = Math.max(6, scale * 0.44);
    const f = Math.max(0.5, feather * 0.25);
    if (!inv && feather < 2) {
      const top = Math.max(0, cy - halfH);
      const bottom = Math.max(0, 100 - (cy + halfH));
      const left = Math.max(0, cx - halfW);
      const right = Math.max(0, 100 - (cx + halfW));
      return {
        clipPath: `inset(${top.toFixed(1)}% ${right.toFixed(1)}% ${bottom.toFixed(1)}% ${left.toFixed(1)}% round 12px)`,
      };
    }
    const inner = Math.max(0, Math.min(halfW, halfH) - f);
    const outer = Math.min(100, Math.max(halfW, halfH) + f);
    const grad = `radial-gradient(ellipse ${halfW.toFixed(1)}% ${halfH.toFixed(1)}% at ${cx.toFixed(1)}% ${cy.toFixed(1)}%, ${solid} 0%, ${solid} ${Math.max(0, 100 - (outer - inner) * 1.4).toFixed(1)}%, ${clear} 100%)`;
    return {maskImage: grad, WebkitMaskImage: grad};
  }

  return {};
}

function buildClipColorCssFilter(
  grading?: Partial<ColorGradingSettings>,
  colorFilter?: string
): string {
  const parts: string[] = [];
  if (grading) {
    const bright =
      1 +
      ((grading.brightness || 0) +
        (grading.exposure || 0) * 0.45 +
        (grading.hslLumShift || 0) * 0.4 +
        (grading.curveMid || 0) * 0.35) /
        100;
    const cont =
      1 +
      ((grading.contrast || 0) +
        ((grading.curveHighlight || 0) - (grading.curveShadow || 0)) * 0.45) /
        100;
    const sat = 1 + ((grading.saturation || 0) + (grading.hslSatBoost || 0) * 0.6) / 100;
    if (Math.abs(bright - 1) > 0.01) parts.push(`brightness(${Math.max(0.2, bright).toFixed(2)})`);
    if (Math.abs(cont - 1) > 0.01) parts.push(`contrast(${Math.max(0.2, cont).toFixed(2)})`);
    if (Math.abs(sat - 1) > 0.01) parts.push(`saturate(${Math.max(0, sat).toFixed(2)})`);
    if (Math.abs(grading.temperature || 0) > 2) {
      if ((grading.temperature || 0) > 0) {
        parts.push(`sepia(${Math.min(0.65, (grading.temperature || 0) / 160).toFixed(2)})`);
      } else {
        parts.push(`hue-rotate(${Math.round((grading.temperature || 0) * 0.35)}deg)`);
      }
    }
    const hueDeg = Math.round((grading.hslHueShift || 0) + (grading.tint || 0) * 0.25);
    if (Math.abs(hueDeg) > 1) {
      parts.push(`hue-rotate(${hueDeg}deg)`);
    }
  }
  if (colorFilter && colorFilter !== 'none' && colorFilter !== 'orig') {
    if (colorFilter === 'bw' || colorFilter === 'noir') parts.push('grayscale(1) contrast(1.15)');
    else if (colorFilter === 'cinema' || colorFilter === 'cinematic')
      parts.push('contrast(1.14) saturate(0.88) brightness(0.98)');
    else if (colorFilter === 'warm') parts.push('sepia(0.22) saturate(1.15)');
    else if (colorFilter === 'cold' || colorFilter === 'cool')
      parts.push('hue-rotate(-14deg) saturate(1.08) brightness(0.99)');
    else if (colorFilter === 'vintage')
      parts.push('sepia(0.32) contrast(0.94) saturate(0.78) brightness(1.03)');
    else if (colorFilter === 'film')
      parts.push('contrast(1.10) saturate(0.92) brightness(1.02)');
    else if (colorFilter === 'retro')
      parts.push('contrast(1.08) saturate(1.18) sepia(0.14)');
    else if (colorFilter === 'vivid') parts.push('contrast(1.14) saturate(1.38)');
  }
  return parts.join(' ');
}

function mapBlendModeCss(mode?: TimelineVideoClip['blendMode']): React.CSSProperties['mixBlendMode'] {
  if (!mode || mode === 'normal') return undefined;
  if (mode === 'add') return 'plus-lighter';
  return mode;
}

const TRANSPARENT_POSTER =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

/** Unified single-piece Downward Floor Lock icon (solid padlock body with crisp downward arrow + integrated floor barrier) */
const FloorStopLockIcon: React.FC<{unlocked?: boolean; className?: string}> = ({
  unlocked = false,
  className = 'h-[18px] w-[18px]',
}) =>
  unlocked ? (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      {/* Open shackle */}
      <path
        d="M8.5 8.4V5.9a3.5 3.5 0 0 1 6.6-1.5"
        stroke="#34D399"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      {/* Solid lock body */}
      <rect x="5.2" y="8" width="13.6" height="9.4" rx="2.6" fill="#34D399" />
      {/* High-contrast downward arrow stamped inside */}
      <path
        d="M12 10.1V15.1M9.5 12.9L12 15.3L14.5 12.9"
        stroke="#052118"
        strokeWidth="2.15"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Split open floor rails + downward pass-through chevron */}
      <path
        d="M4 20.8H8M16 20.8H20"
        stroke="#34D399"
        strokeOpacity="0.6"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M10.1 19.6L12 21.6L13.9 19.6"
        stroke="#A7F3D0"
        strokeWidth="2.05"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      {/* Closed shackle */}
      <path
        d="M8.5 8.4V6a3.5 3.5 0 0 1 7 0v2.4"
        stroke="#FB7185"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      {/* Solid lock body */}
      <rect x="5.2" y="8" width="13.6" height="9.6" rx="2.6" fill="#FB7185" />
      {/* High-contrast downward arrow stamped inside */}
      <path
        d="M12 10.2V15.3M9.5 13L12 15.5L14.5 13"
        stroke="#1B0A10"
        strokeWidth="2.15"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Solid bottom floor barrier blocking downward drag */}
      <path
        d="M4 21H20"
        stroke="#FB7185"
        strokeWidth="2.25"
        strokeLinecap="round"
      />
    </svg>
  );

// Text overlays used to be styled with fixed Tailwind sizes (text-sm = 14px) on an unscaled
// overlay layer. On a phone the stage is only ~396px wide, so 14px is ~3.5% of the frame while the
// exported 1080p frame draws 0.054 * 1080 = 58px (~5.4%). Result: the preview caption rendered
// ~3x too big relative to the scene, and the fixed 1px -webkit-text-stroke (0.5px burned into the
// glyph body) ate the letterforms at that tiny size. Measure the stage and scale both the font and
// the stroke from the same factors the export canvas uses so the preview is WYSIWYG.
const TEXT_FONT_SIZE_FACTOR = {sm: 0.038, md: 0.054, lg: 0.072, xl: 0.092} as const;

function useStageSize(ref: React.RefObject<HTMLDivElement | null>) {
  const [size, setSize] = React.useState({w: 0, h: 0});
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setSize((prev) =>
        Math.abs(prev.w - r.width) < 0.5 && Math.abs(prev.h - r.height) < 0.5
          ? prev
          : {w: r.width, h: r.height}
      );
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

interface PreviewMonitorProps {
  isTr: boolean;
  project: NleProjectState;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  v2VideoRef: React.RefObject<HTMLVideoElement | null>;
  compareVideoRef: React.RefObject<HTMLVideoElement | null>;
  previewStageRef: React.RefObject<HTMLDivElement | null>;
  animStageRef?: React.RefObject<HTMLDivElement | null>;
  fxClips?: TimelineFxClip[];
  activePreviewVideoSrc: string;
  activeV2VideoSrc: string | null;
  blurBgVideoSrc: string;
  playhead: number;
  totalTimelineDur: number;
  isPlaying: boolean;
  isInGap: boolean;
  isPortraitMode: boolean;
  isCompactLandscape?: boolean;
  isInspectorOpen?: boolean;
  isExpandedWheelMode?: boolean;
  expArmadilloReel?: boolean;
  armadilloFoldProgress?: number;
  isFullscreenPreview: boolean;
  previewHeightVh: number;
  isResizingPreview: boolean;
  expVeUnlimitedPanelTop?: boolean;
  expVeSmartInspectorPreview?: boolean;
  inspectorTopLiftVh?: number;
  isResizingInspector?: boolean;
  showFloorLock?: boolean;
  floorLockUnlocked?: boolean;
  floorLockBumpTick?: number;
  onUnlockPreviewFloor?: () => void;
  onLockPreviewFloor?: () => void;
  onStartUnlockedResize?: (clientY: number) => void;
  compareOriginal: boolean;
  splitCompareEnabled: boolean;
  splitComparePct: number;
  showGrid: boolean;
  showSafeArea?: boolean;
  showMobileMuteBtn?: boolean;
  isCropTabActive: boolean;
  isWatermarkTabActive?: boolean;
  freePositionMode?: boolean;
  snapCenterGuides?: {x: boolean; y: boolean};
  trackVisibility: {t1: boolean; v1: boolean; v2: boolean; a1: boolean; a2: boolean; w1: boolean};
  selectedClip: TimelineVideoClip | undefined;
  selectedTextId?: string | null;
  activeTimelineClip: TimelineVideoClip | undefined;
  activeV2Clip: TimelineVideoClip | undefined;
  activePipClips?: TimelineVideoClip[];
  resolveClipVideoSrc?: (clip: TimelineVideoClip) => string | null;
  activeTextOverlays: TimelineTextClip[];
  videoMeta?: {w: number; h: number};
  interpolatedKeyframe: InterpolatedKeyframeState;
  evaluatedTransition: EvaluatedTransitionStyle;
  evaluatedClipAnim?: EvaluatedClipAnimStyle;
  cssFilter: string;
  previewTransform: string;
  transitionUnderlayCanvasRef?: React.RefObject<HTMLCanvasElement | null>;
  showTransitionUnderlay?: boolean;
  outgoingCssFilter?: string;
  outgoingTransform?: string;
  statusBanner: string | null;
  canUndo: boolean;
  canRedo: boolean;
  hasKeyframeAtPlayhead: boolean;
  onTogglePlay: () => void;
  onLoadedMetadata: () => void;
  onVideoFrameReady?: () => void;
  onTimeUpdate: () => void;
  onEnded?: () => void;
  onSetPlaying: (playing: boolean) => void;
  isLargeVideo?: boolean;
  playbackError?: string | null;
  isGeneratingProxy?: boolean;
  proxyProgress?: number;
  onVideoError?: (message: string) => void;
  onGenerateProxy?: () => void;
  onToggleFreePositionMode?: () => void;
  onResetCanvasPosition?: () => void;
  onStartVideoCanvasDrag?: (e: React.PointerEvent) => void;
  onStartTextDrag?: (e: React.PointerEvent, textId: string) => void;
  onStartCropDrag: (
    e: React.PointerEvent,
    handle: 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w'
  ) => void;
  onStartPipDrag: (e: React.PointerEvent, clipId: string) => void;
  onStartWatermarkDrag: (e: React.PointerEvent) => void;
  onStartWatermarkScale?: (e: React.PointerEvent) => void;
  onChangeWatermarkScale?: (scale: number, commit?: boolean) => void;
  onResetWatermarkTransform?: () => void;
  expFxHoldCompare?: boolean;
  expFxWatermarkSafeZone?: boolean;
  onChangeSplitComparePct: (pct: number) => void;
  onStartPreviewResize: (e: React.PointerEvent) => void;
  onCyclePreviewHeight: () => void;
  onToggleFullscreen: () => void;
  onSeekTimelineTo: (sec: number) => void;
  onStepFrame: (delta: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onQuickToggleKeyframe: () => void;
  onToggleMute: () => void;
  onCaptureSnapshot: () => void;
  selectedShapeId?: string | null;
  onSelectShape?: (shapeId: string) => void;
  onStartShapeDrag?: (e: React.PointerEvent, shapeId: string, mode?: 'move' | 'resize') => void;
}

/**
 * Unobstructed cinematic Preview Monitor + Clip-Aligned Multi-Track Overview Strip
 * + Live Draggable Watermark Overlay + Near-Fullscreen Resize Handle (transforms bottom dock into Radial Wheel!).
 */
export const PreviewMonitor: React.FC<PreviewMonitorProps> = ({
  isTr,
  project,
  videoRef,
  v2VideoRef,
  compareVideoRef,
  previewStageRef,
  animStageRef,
  fxClips,
  activePreviewVideoSrc,
  activeV2VideoSrc,
  blurBgVideoSrc,
  playhead,
  totalTimelineDur,
  isPlaying,
  isInGap,
  isPortraitMode,
  isCompactLandscape = false,
  isInspectorOpen = false,
  isExpandedWheelMode = false,
  expArmadilloReel = false,
  armadilloFoldProgress = 0,
  isFullscreenPreview,
  previewHeightVh,
  isResizingPreview,
  expVeUnlimitedPanelTop = false,
  expVeSmartInspectorPreview = false,
  inspectorTopLiftVh = 36,
  isResizingInspector = false,
  showFloorLock = false,
  floorLockUnlocked = false,
  floorLockBumpTick = 0,
  onUnlockPreviewFloor,
  onLockPreviewFloor,
  onStartUnlockedResize,
  compareOriginal: compareOriginalProp,
  splitCompareEnabled,
  splitComparePct,
  showGrid,
  showSafeArea = false,
  showMobileMuteBtn = true,
  isCropTabActive,
  isWatermarkTabActive = false,
  freePositionMode = false,
  snapCenterGuides = {x: false, y: false},
  trackVisibility,
  selectedClip,
  selectedTextId = null,
  activeTimelineClip,
  activeV2Clip,
  activePipClips,
  resolveClipVideoSrc,
  activeTextOverlays,
  videoMeta,
  interpolatedKeyframe,
  evaluatedTransition,
  evaluatedClipAnim,
  cssFilter,
  previewTransform,
  transitionUnderlayCanvasRef,
  showTransitionUnderlay = false,
  outgoingCssFilter,
  outgoingTransform,
  statusBanner,
  canUndo,
  canRedo,
  hasKeyframeAtPlayhead,
  onTogglePlay,
  onLoadedMetadata,
  onVideoFrameReady,
  onTimeUpdate,
  onEnded,
  onSetPlaying,
  isLargeVideo = false,
  playbackError = null,
  isGeneratingProxy = false,
  proxyProgress = 0,
  onVideoError,
  onGenerateProxy,
  onToggleFreePositionMode,
  onResetCanvasPosition,
  onStartVideoCanvasDrag,
  onStartTextDrag,
  onStartCropDrag,
  onStartPipDrag,
  onStartWatermarkDrag,
  onStartWatermarkScale: _onStartWatermarkScale,
  onChangeWatermarkScale,
  onResetWatermarkTransform,
  expFxHoldCompare = false,
  expFxWatermarkSafeZone = false,
  onChangeSplitComparePct,
  onStartPreviewResize,
  onCyclePreviewHeight,
  onToggleFullscreen,
  onSeekTimelineTo,
  onStepFrame,
  onUndo,
  onRedo,
  onQuickToggleKeyframe,
  onToggleMute,
  onCaptureSnapshot,
  selectedShapeId = null,
  onSelectShape,
  onStartShapeDrag,
}) => {
  const tr = (t: string, e: string) => (isTr ? t : e);
  const [holdCompareActive, setHoldCompareActive] = React.useState(false);
  const holdCompareTimerRef = React.useRef<number | null>(null);
  const suppressNextVideoClickRef = React.useRef(false);
  const compareOriginal = compareOriginalProp || holdCompareActive;
  const effectiveCssFilter = holdCompareActive ? 'none' : cssFilter;

  React.useEffect(() => {
    if (!expFxHoldCompare && holdCompareActive) {
      setHoldCompareActive(false);
    }
  }, [expFxHoldCompare, holdCompareActive]);

  React.useEffect(() => {
    return () => {
      if (holdCompareTimerRef.current !== null) {
        window.clearTimeout(holdCompareTimerRef.current);
      }
    };
  }, []);

  const startHoldCompare = (e: React.PointerEvent) => {
    if (!expFxHoldCompare || freePositionMode || e.button !== 0) return;
    const pointerId = e.pointerId;
    const startX = e.clientX;
    const startY = e.clientY;
    if (holdCompareTimerRef.current !== null) {
      window.clearTimeout(holdCompareTimerRef.current);
      holdCompareTimerRef.current = null;
    }
    const cleanup = () => {
      if (holdCompareTimerRef.current !== null) {
        window.clearTimeout(holdCompareTimerRef.current);
        holdCompareTimerRef.current = null;
      }
      setHoldCompareActive(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 12 && holdCompareTimerRef.current !== null) {
        cleanup();
      }
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      cleanup();
    };
    holdCompareTimerRef.current = window.setTimeout(() => {
      holdCompareTimerRef.current = null;
      suppressNextVideoClickRef.current = true;
      setHoldCompareActive(true);
    }, 220);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };
  const safeTotalDur = Math.max(0.2, totalTimelineDur);
  const playheadPct = Math.min(100, Math.max(0, (playhead / safeTotalDur) * 100));
  const resolvedPipList =
    activePipClips && activePipClips.length > 0
      ? activePipClips
      : activeV2Clip
        ? [activeV2Clip]
        : [];

  // 500ms (50 salise) press-and-hold state for unlocking the downward floor lock
  const [isHoldingFloorLock, setIsHoldingFloorLock] = React.useState(false);
  const [holdCancelBumpTick, setHoldCancelBumpTick] = React.useState(0);
  const [floorLockHint, setFloorLockHint] = React.useState<{
    text: string;
    tone: 'warn' | 'open' | 'info';
  } | null>(null);
  const floorHintTimerRef = React.useRef<number | null>(null);
  const prevFloorBumpTickRef = React.useRef<number>(floorLockBumpTick);
  const floorHoldCleanupRef = React.useRef<(() => void) | null>(null);
  const prevFoldProgressRef = React.useRef<number>(armadilloFoldProgress);
  const [isUnfoldingArmadillo, setIsUnfoldingArmadillo] = React.useState(false);

  const triggerFloorLockHint = React.useCallback(
    (text: string, tone: 'warn' | 'open' | 'info', durationMs = 2600) => {
      if (floorHintTimerRef.current !== null) {
        window.clearTimeout(floorHintTimerRef.current);
      }
      setFloorLockHint({text, tone});
      floorHintTimerRef.current = window.setTimeout(() => {
        floorHintTimerRef.current = null;
        setFloorLockHint(null);
      }, durationMs);
    },
    []
  );

  React.useEffect(() => {
    if (floorLockBumpTick > prevFloorBumpTickRef.current && !floorLockUnlocked) {
      triggerFloorLockHint(
        isTr
          ? 'Alt sınır kilitli · Tam aşağı çekmek için kilide 0,5 sn basılı tut'
          : 'Bottom floor locked · Hold lock 0.5s to drag all the way down',
        'warn',
        2800
      );
    }
    prevFloorBumpTickRef.current = floorLockBumpTick;
  }, [floorLockBumpTick, floorLockUnlocked, isTr, triggerFloorLockHint]);

  React.useEffect(() => {
    const prev = prevFoldProgressRef.current;
    if (armadilloFoldProgress < prev - 0.004) {
      setIsUnfoldingArmadillo(true);
    } else if (armadilloFoldProgress > prev + 0.004 || armadilloFoldProgress <= 0.015) {
      setIsUnfoldingArmadillo(false);
    }
    prevFoldProgressRef.current = armadilloFoldProgress;
  }, [armadilloFoldProgress]);

  React.useEffect(() => {
    return () => {
      floorHoldCleanupRef.current?.();
      floorHoldCleanupRef.current = null;
      if (floorHintTimerRef.current !== null) {
        window.clearTimeout(floorHintTimerRef.current);
        floorHintTimerRef.current = null;
      }
    };
  }, []);

  const handleFloorLockPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    // If already unlocked, tapping the unlocked badge re-locks immediately
    if (floorLockUnlocked) {
      e.preventDefault();
      onLockPreviewFloor?.();
      triggerFloorLockHint(
        isTr ? 'Alt sınır tekrar kilitlendi' : 'Bottom floor locked again',
        'info',
        1800
      );
      return;
    }

    e.preventDefault();
    floorHoldCleanupRef.current?.();

    const startX = e.clientX;
    const startY = e.clientY;
    const pointerId = e.pointerId;
    let latestY = startY;
    let unlockedThisHold = false;
    let handedOffToDrag = false;
    let timerId: number | null = null;

    setIsHoldingFloorLock(true);

    const cleanup = () => {
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setIsHoldingFloorLock(false);
      if (floorHoldCleanupRef.current === cleanup) {
        floorHoldCleanupRef.current = null;
      }
    };
    floorHoldCleanupRef.current = cleanup;

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      latestY = ev.clientY;
      if (!unlockedThisHold) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 22) {
          setHoldCancelBumpTick((t) => t + 1);
          triggerFloorLockHint(
            isTr
              ? 'Alt sınır kilitli · Tam aşağı çekmek için 0,5 sn basılı tut'
              : 'Bottom floor locked · Press & hold 0.5s to drag down',
            'warn',
            2600
          );
          cleanup();
        }
      } else if (!handedOffToDrag && ev.clientY - startY > 4) {
        handedOffToDrag = true;
        cleanup();
        onStartUnlockedResize?.(latestY);
      }
    };

    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      if (!unlockedThisHold) {
        setHoldCancelBumpTick((t) => t + 1);
        triggerFloorLockHint(
          isTr
            ? 'Alt sınır kilitli · Tam aşağı çekmek için 0,5 sn basılı tut'
            : 'Bottom floor locked · Press & hold 0.5s to drag down',
          'warn',
          2600
        );
      }
      cleanup();
    };

    timerId = window.setTimeout(() => {
      timerId = null;
      unlockedThisHold = true;
      setIsHoldingFloorLock(false);
      onUnlockPreviewFloor?.();
      triggerFloorLockHint(
        isTr
          ? 'Alt sınır açıldı · Önizlemeyi en alta çekebilirsin'
          : 'Floor unlocked · Drag preview all the way down',
        'open',
        2100
      );
    }, 500);

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };
  const v1Clips = project.videoClips.filter((c) => getClipTrackIndex(c) === 0);
  const externalAudios = project.audioClips.filter((a) => a.kind !== 'original');
  const resolvedFxClips = fxClips ?? project.fxClips;
  const activeFxStack = React.useMemo(
    () =>
      compareOriginal
        ? {cssFilter: '', activeOverlays: [] as ActiveFxOverlayEntry[], activeEffectIds: [], hasActiveFx: false}
        : evaluateActiveFxStack(
            resolvedFxClips,
            playhead,
            project.vfx.visualFx,
            project.vfx.visualFxIntensity ?? 75
          ),
    [compareOriginal, resolvedFxClips, playhead, project.vfx.visualFx, project.vfx.visualFxIntensity]
  );
  const activeFxSet = React.useMemo(
    () => new Set(activeFxStack.activeEffectIds),
    [activeFxStack.activeEffectIds]
  );
  const mirrorFxEntry = activeFxStack.activeOverlays.find((e) => e.effectId === 'mirror');
  const isMirrorFxActive = !compareOriginal && !isInGap && Boolean(mirrorFxEntry);
  const mirrorFxStrength = mirrorFxEntry?.strength ?? Math.max(0.1, Math.min(1, (project.vfx.visualFxIntensity ?? 75) / 100));
  const hasShakeFx = !compareOriginal && activeFxSet.has('shake');
  const hasZoomPulseFx = !compareOriginal && activeFxSet.has('zoom_pulse');
  const hasCanvasOffset =
    Math.abs(project.canvasPosX ?? 0) > 0.2 || Math.abs(project.canvasPosY ?? 0) > 0.2;

  const watermark = project.watermark ?? DEFAULT_WATERMARK;
  const isWatermarkVisibleNow =
    trackVisibility.w1 &&
    watermark.mode !== 'none' &&
    !compareOriginal &&
    (watermark.fullDuration ||
      (playhead >= watermark.startSec - 0.02 && playhead <= watermark.endSec + 0.02));

  const activeFadeMultiplier = (() => {
    if (!activeTimelineClip) return 1;
    const clipDur = Math.max(0.05, clipTimelineDuration(activeTimelineClip));
    const localTime = Math.max(0, playhead - activeTimelineClip.timelineStart);
    const fadeIn = Math.max(0, activeTimelineClip.fadeInSec ?? 0);
    const fadeOut = Math.max(0, activeTimelineClip.fadeOutSec ?? 0);
    let mult = 1;
    if (fadeIn > 0.01 && localTime < fadeIn) {
      mult *= Math.min(1, Math.max(0, localTime / fadeIn));
    }
    if (fadeOut > 0.01 && localTime > clipDur - fadeOut) {
      mult *= Math.min(1, Math.max(0, (clipDur - localTime) / fadeOut));
    }
    return mult;
  })();

  const v1Opacity = compareOriginal
    ? 1
    : !trackVisibility.v1 || isInGap
      ? 0
      : ((interpolatedKeyframe.hasKeyframes
          ? interpolatedKeyframe.opacity
          : activeTimelineClip
            ? activeTimelineClip.opacity
            : 100) /
          100) *
        evaluatedTransition.opacityMultiplier *
        (evaluatedClipAnim?.opacityMultiplier ?? 1) *
        activeFadeMultiplier;

  const isNaturalAspectRatio = project.aspectRatio === 'orig' || project.aspectRatio === 'free';
  const hasNaturalVideoMeta = Boolean(videoMeta && videoMeta.w > 0 && videoMeta.h > 0);
  const naturalAspectRatioStr = hasNaturalVideoMeta
    ? project.rotateDeg === 90 || project.rotateDeg === 270
      ? `${videoMeta!.h} / ${videoMeta!.w}`
      : `${videoMeta!.w} / ${videoMeta!.h}`
    : undefined;
  const isBlurFillActive =
    !isNaturalAspectRatio && project.fitMode === 'blur' && Boolean(blurBgVideoSrc) && !isInGap;
  const isCropFillActive = !isNaturalAspectRatio && project.fitMode === 'crop';
  const hasCustomCropBox =
    project.cropBox.w < 0.992 ||
    project.cropBox.h < 0.992 ||
    project.cropBox.x > 0.008 ||
    project.cropBox.y > 0.008;

  const customCropClipPath =
    !compareOriginal && !isCropTabActive && hasCustomCropBox
      ? `inset(${(project.cropBox.y * 100).toFixed(2)}% ${(Math.max(0, 1 - project.cropBox.x - project.cropBox.w) * 100).toFixed(2)}% ${(Math.max(0, 1 - project.cropBox.y - project.cropBox.h) * 100).toFixed(2)}% ${(project.cropBox.x * 100).toFixed(2)}%)`
      : undefined;

  const stageSize = useStageSize(previewStageRef);
  // Export canvas: `shortEdge * sizeFactor` with a hard 18px floor. Mirror it on the stage so the
  // preview matches the burned-in caption (min 18 screen px keeps it readable on very small stages).
  const stageShortEdge = Math.min(stageSize.w, stageSize.h);

  // Match the export mask PNG geometry exactly (VideoEditor.buildMaskOverlayPngDataUrl):
  // circle r = 42% of short edge; rect inset 12% with radius max(12px, 2.8% of short edge).
  const animClipPathInset =
    !compareOriginal && evaluatedClipAnim?.clipPathInset
      ? `inset(${evaluatedClipAnim.clipPathInset.top.toFixed(1)}% ${evaluatedClipAnim.clipPathInset.right.toFixed(1)}% ${evaluatedClipAnim.clipPathInset.bottom.toFixed(1)}% ${evaluatedClipAnim.clipPathInset.left.toFixed(1)}%)`
      : undefined;

  const activeClipMaskStyle = React.useMemo(
    () => (!compareOriginal ? buildCssMaskStyle(activeTimelineClip?.mask) : {}),
    [compareOriginal, activeTimelineClip?.mask]
  );

  const stageMaskClipPath =
    evaluatedTransition.clipPathOverride ||
    animClipPathInset ||
    activeClipMaskStyle.clipPath ||
    (!compareOriginal
      ? project.vfx.maskShape === 'circle'
        ? `circle(${Math.max(1, Math.round(stageShortEdge * 0.42))}px at 50% 50%)`
        : project.vfx.maskShape === 'rect'
          ? `inset(12% 12% 12% 12% round ${Math.max(12, Math.round(stageShortEdge * 0.028))}px)`
          : undefined
      : undefined);

  const activeAdjustmentLayers = React.useMemo(
    () =>
      compareOriginal
        ? []
        : project.videoClips.filter(
            (c) =>
              Boolean(c.isAdjustmentLayer) &&
              playhead >= c.timelineStart - 0.02 &&
              playhead <= c.timelineStart + clipTimelineDuration(c) + 0.02
          ),
    [compareOriginal, project.videoClips, playhead]
  );

  const activeShapeOverlays = React.useMemo(
    () =>
      compareOriginal
        ? []
        : (project.shapeClips ?? []).filter(
            (s) =>
              playhead >= s.timelineStart - 0.02 &&
              playhead <= s.timelineStart + s.durationSec + 0.02
          ),
    [compareOriginal, project.shapeClips, playhead]
  );

  // Compose extended 3D / non-uniform clip animation transform for paused state (when playing, VideoEditor drives animStageRef at 60fps imperatively)
  const animStageTransform = React.useMemo(() => {
    if (compareOriginal || !evaluatedClipAnim || !evaluatedClipAnim.isActive) {
      return 'translateZ(0)';
    }
    const parts: string[] = [];
    const rx = evaluatedClipAnim.extraRotateXDeg ?? 0;
    const ry = evaluatedClipAnim.extraRotateYDeg ?? 0;
    const skewX = evaluatedClipAnim.extraSkewXDeg ?? 0;
    const sx = evaluatedClipAnim.extraScaleX ?? 1;
    const sy = evaluatedClipAnim.extraScaleY ?? 1;
    if (Math.abs(rx) > 0.05 || Math.abs(ry) > 0.05) {
      parts.push('perspective(800px)');
      if (Math.abs(rx) > 0.05) parts.push(`rotateX(${rx.toFixed(1)}deg)`);
      if (Math.abs(ry) > 0.05) parts.push(`rotateY(${ry.toFixed(1)}deg)`);
    }
    if (Math.abs(skewX) > 0.05) parts.push(`skewX(${skewX.toFixed(1)}deg)`);
    if (Math.abs(sx - 1) > 0.002 || Math.abs(sy - 1) > 0.002) {
      parts.push(`scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`);
    }
    parts.push('translateZ(0)');
    return parts.join(' ');
  }, [compareOriginal, evaluatedClipAnim]);

  const startSplitHandleDrag = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const stage = previewStageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const update = (clientX: number) => {
      const pct = Math.min(94, Math.max(6, ((clientX - rect.left) / Math.max(1, rect.width)) * 100));
      onChangeSplitComparePct(Math.round(pct));
    };
    update(e.clientX);
    const onMove = (ev: PointerEvent) => update(ev.clientX);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const wmPinchRef = React.useRef<{startDist: number; initScale: number; moved: boolean} | null>(null);
  const wmLastTapRef = React.useRef<number>(0);
  const [isResizingWatermark, setIsResizingWatermark] = React.useState(false);
  const [isDraggingWatermark, setIsDraggingWatermark] = React.useState(false);

  const renderWatermarkMarkContent = (forTile = false) => {
    const effectiveShortEdge = stageShortEdge > 20 ? stageShortEdge : 280;
    const wmScale = Math.min(2.5, Math.max(0.2, watermark.scale || 1));
    const scaleMult = forTile ? 0.72 : 1;

    if (watermark.mode === 'image') {
      const src =
        watermark.imagePreset === 'morph'
          ? '/morph-mark.png'
          : watermark.imageDataUrl || '/morph-mark.png';
      const targetW = Math.max(16, Math.round(effectiveShortEdge * 0.22 * wmScale * scaleMult));
      return (
        <img
          src={src}
          alt="Watermark"
          draggable={false}
          style={{
            width: `${targetW}px`,
            height: 'auto',
            maxWidth: 'none',
            maxHeight: 'none',
            filter: watermark.shadowEnabled ? 'drop-shadow(0 2px 6px rgba(0,0,0,0.7))' : 'none',
          }}
          className="pointer-events-none block select-none"
        />
      );
    }

    const label = watermark.text.trim() || '@morph';
    const fontPx = Math.max(10, Math.round(effectiveShortEdge * 0.048 * wmScale * scaleMult));
    const padX = Math.round(fontPx * 0.65);
    const padY = Math.round(fontPx * 0.36);
    const radiusPx = Math.round(fontPx * 0.35);
    return (
      <span
        style={{
          color: watermark.textColor,
          fontFamily: watermark.fontFamily,
          fontSize: `${fontPx}px`,
          lineHeight: 1.2,
          padding: watermark.bgEnabled ? `${padY}px ${padX}px` : undefined,
          borderRadius: watermark.bgEnabled ? `${radiusPx}px` : undefined,
          backgroundColor: watermark.bgEnabled ? watermark.bgColor : 'transparent',
          textShadow: watermark.shadowEnabled ? '0 2px 6px rgba(0,0,0,0.85)' : 'none',
        }}
        className="pointer-events-none block select-none whitespace-nowrap font-extrabold tracking-tight"
      >
        {label}
      </span>
    );
  };

  const blurBgVideoRef = React.useRef<HTMLVideoElement | null>(null);
  const mirrorVideoRef = React.useRef<HTMLVideoElement | null>(null);

  React.useEffect(() => {
    const main = videoRef.current;
    if (!main) return;
    const syncAuxVideo = (aux: HTMLVideoElement | null) => {
      if (!aux) return;
      if (Math.abs(aux.currentTime - main.currentTime) > 0.12) {
        try {
          aux.currentTime = main.currentTime;
        } catch {
          // Ignore seek before metadata ready
        }
      }
      if (aux.playbackRate !== main.playbackRate) {
        aux.playbackRate = main.playbackRate;
      }
      if (!main.paused && isPlaying && aux.paused) {
        void aux.play().catch(() => {});
      } else if ((main.paused || !isPlaying) && !aux.paused) {
        aux.pause();
      }
    };
    const pauseAuxVideo = (aux: HTMLVideoElement | null) => {
      if (aux && !aux.paused) {
        aux.pause();
      }
    };
    if (isBlurFillActive) {
      syncAuxVideo(blurBgVideoRef.current);
    } else {
      pauseAuxVideo(blurBgVideoRef.current);
    }
    if (isMirrorFxActive) {
      syncAuxVideo(mirrorVideoRef.current);
    } else {
      pauseAuxVideo(mirrorVideoRef.current);
    }
  }, [playhead, isPlaying, isBlurFillActive, isMirrorFxActive, videoRef]);

  const chromaKeyActive = Boolean(project.vfx.chromaKeyEnabled) && !compareOriginal && !isInGap;
  const hasActivePipOverlays = trackVisibility.v2 && resolvedPipList.length > 0;
  const chromaOnMain = chromaKeyActive && !hasActivePipOverlays;
  const chromaOnPip = chromaKeyActive && hasActivePipOverlays;
  const isVerticalSafeArea =
    project.aspectRatio === '9:16' ||
    (project.aspectRatio === 'free' &&
      Boolean(videoMeta && videoMeta.h > videoMeta.w * 1.15));

  const showArmadilloPill =
    expArmadilloReel && (armadilloFoldProgress > 0.015 || isExpandedWheelMode);
  const showFloorLockBtn =
    (showFloorLock || floorLockUnlocked) && Boolean(onUnlockPreviewFloor);
  const hasInlineControls = showArmadilloPill || showFloorLockBtn;
  const closedHandlePx = hasInlineControls ? 36 : 14;
  const isSmallPreviewLocked =
    expVeSmartInspectorPreview &&
    previewHeightVh <= 36 &&
    Math.abs(inspectorTopLiftVh - previewHeightVh) < 0.05;

  return (
    <div
      data-preview-monitor-root="true"
      style={
        !isFullscreenPreview && isPortraitMode
          ? isInspectorOpen && !isExpandedWheelMode
            ? isSmallPreviewLocked
              ? {
                  height: `calc(${previewHeightVh}dvh - ${closedHandlePx}px)`,
                  minHeight: expVeUnlimitedPanelTop
                    ? `${Math.max(96, 132 - closedHandlePx)}px`
                    : `min(${Math.max(120, 220 - closedHandlePx)}px, calc(100dvh - ${126 + closedHandlePx}px - var(--morph-safe-top, 0px) - var(--morph-safe-bottom, 0px)))`,
                  maxHeight: `min(calc(85dvh - ${closedHandlePx}px), calc(100dvh - ${122 + closedHandlePx}px - var(--morph-safe-top, 0px) - var(--morph-safe-bottom, 0px)))`,
                }
              : expVeUnlimitedPanelTop || (expVeSmartInspectorPreview && inspectorTopLiftVh < 36)
                ? {height: `${inspectorTopLiftVh}dvh`, minHeight: '132px', maxHeight: '290px'}
                : {height: 'clamp(216px, 36dvh, 290px)', minHeight: '216px', maxHeight: '290px'}
            : {
                height: `${previewHeightVh}dvh`,
                minHeight: expVeUnlimitedPanelTop
                  ? '132px'
                  : 'min(220px, calc(100dvh - 126px - var(--morph-safe-top, 0px) - var(--morph-safe-bottom, 0px)))',
                maxHeight: 'min(85dvh, calc(100dvh - 122px - var(--morph-safe-top, 0px) - var(--morph-safe-bottom, 0px)))',
              }
          : undefined
      }
      className={`flex w-full min-w-0 max-w-full flex-col overflow-hidden bg-[#08080A] ${
        isResizingPreview || isResizingInspector || isSmallPreviewLocked
          ? ''
          : 'transition-[height] duration-150'
      } ${
        isFullscreenPreview
          ? 'fixed inset-0 z-50 p-3'
          : isPortraitMode
            ? 'shrink-0'
            : 'min-h-0 flex-1'
      }`}
    >
      {/* Clean Unobstructed Video Viewport */}
      <div
        className={`relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-[#050507] ${
          isCompactLandscape ? 'px-0 py-0.5' : 'px-0 py-0.5'
        }`}
      >
        <div
          ref={previewStageRef}
          className={`relative flex h-full max-h-full max-w-full items-center justify-center overflow-hidden rounded-md bg-black shadow-[0_14px_40px_rgba(0,0,0,0.75)] ring-1 ring-white/[0.08] ${
            isNaturalAspectRatio && !hasNaturalVideoMeta ? 'w-full' : ''
          }`}
          style={{
            aspectRatio:
              project.aspectRatio === '1:1'
                ? '1 / 1'
                : project.aspectRatio === '16:9'
                  ? '16 / 9'
                  : project.aspectRatio === '9:16'
                    ? '9 / 16'
                    : project.aspectRatio === '4:5'
                      ? '4 / 5'
                      : project.aspectRatio === '3:4'
                        ? '3 / 4'
                        : naturalAspectRatioStr,
          }}
        >
          {isBlurFillActive && (
            <video
              ref={blurBgVideoRef}
              src={blurBgVideoSrc}
              muted
              playsInline
              poster={TRANSPARENT_POSTER}
              className="morph-nle-video pointer-events-none absolute inset-0 z-0 h-full w-full scale-110 object-cover opacity-50 blur-xl"
            />
          )}

          {/* Outgoing-Frame Transition Underlay: holds previous clip's last frame during Dissolve/Slide/Wipe/Zoom/Blur and cross-source decode */}
          <canvas
            ref={transitionUnderlayCanvasRef}
            aria-hidden="true"
            style={{
              opacity: showTransitionUnderlay ? 1 : 0,
              filter: holdCompareActive ? 'none' : (outgoingCssFilter ?? effectiveCssFilter),
              transform: outgoingTransform ?? 'none',
              clipPath: customCropClipPath,
            }}
            className={`pointer-events-none absolute inset-0 z-[1] h-full w-full ${
              isCropFillActive ? 'object-cover' : 'object-contain'
            }`}
          />

          {/* V1 Primary Video Layer (Wrapped with imperative animStageRef for 60fps zero-re-render clip animations, Mask Clip & Free Canvas Drag) */}
          {activePreviewVideoSrc && (
            <div
              onPointerDown={(e) => {
                if (freePositionMode && onStartVideoCanvasDrag) {
                  onStartVideoCanvasDrag(e);
                  return;
                }
                startHoldCompare(e);
              }}
              style={{
                clipPath: stageMaskClipPath,
                maskImage: activeClipMaskStyle.maskImage,
                WebkitMaskImage: activeClipMaskStyle.WebkitMaskImage,
              }}
              className={`relative z-[1] h-full w-full ${
                hasShakeFx
                  ? 'morph-fx-anim-shake'
                  : hasZoomPulseFx
                    ? 'morph-fx-anim-zoom-pulse'
                    : ''
              } ${freePositionMode ? 'cursor-grab touch-none active:cursor-grabbing' : ''}`}
            >
              <div
                ref={animStageRef}
                style={{
                  willChange: 'transform, opacity, filter',
                  transform: animStageTransform,
                }}
                className="relative h-full w-full"
              >
              <video
                ref={videoRef}
                src={activePreviewVideoSrc}
                playsInline
                preload={isLargeVideo ? 'metadata' : 'auto'}
                poster={TRANSPARENT_POSTER}
                onLoadStart={() => {
                  // FIRST FRAME (BUG 5): with preload="metadata" on large (1h+) videos,
                  // Android WebView may never fire `loadeddata` until a seek occurs, leaving
                  // the transparent poster (black) stuck at 00:00:00. Snap to 0.001s on
                  // `loadedmetadata` AND `loadeddata` so frame 0 paints immediately.
                  const el = videoRef.current;
                  if (!el) return;
                  const reveal = () => {
                    el.removeEventListener('loadedmetadata', reveal);
                    el.removeEventListener('loadeddata', reveal);
                    if (el.currentTime < 0.05 && !el.seeking) {
                      try {
                        el.currentTime = 0.001;
                      } catch {
                        // Ignore seek error before metadata ready
                      }
                    }
                  };
                  el.addEventListener('loadedmetadata', reveal);
                  el.addEventListener('loadeddata', reveal);
                }}
                onError={(e) => {
                  const err = e.currentTarget.error;
                  const code = err?.code;
                  const detail =
                    code === 3
                      ? isTr
                        ? 'Video çözücü hatası (yüksek boyut/kodek). Proxy önizleme ile akıcı oynatabilirsiniz.'
                        : 'Video decode error (large file/codec). Generate a Proxy preview to play smoothly.'
                      : code === 4
                        ? isTr
                          ? 'Bu video formatı/kodeği WebView oynatıcısında desteklenmiyor. Proxy oluşturun.'
                          : 'This video format/codec is not supported directly in WebView. Generate a Proxy.'
                        : isTr
                          ? 'Büyük video doğrudan oynatılamadı. Proxy önizleme oluşturarak devam edebilirsiniz.'
                          : 'Large video could not play directly. Generate a Proxy preview to continue.';
                  onVideoError?.(detail);
                }}
                onClick={() => {
                  if (suppressNextVideoClickRef.current) {
                    suppressNextVideoClickRef.current = false;
                    return;
                  }
                  if (!freePositionMode) onTogglePlay();
                }}
                onLoadedMetadata={onLoadedMetadata}
                onLoadedData={onVideoFrameReady}
                onCanPlay={onVideoFrameReady}
                onTimeUpdate={onTimeUpdate}
                onEnded={onEnded}
                onPlay={() => onSetPlaying(true)}
                onPause={() => onSetPlaying(false)}
                style={{
                  opacity: chromaOnMain ? 0 : v1Opacity,
                  filter: effectiveCssFilter,
                  transform: previewTransform,
                  clipPath: customCropClipPath,
                }}
                className={`morph-nle-video h-full w-full ${
                  project.fitMode === 'blur' || showTransitionUnderlay || chromaOnMain ? '' : 'bg-black'
                } ${isCropFillActive ? 'object-cover' : 'object-contain'} ${
                  isPlaying || evaluatedClipAnim?.isActive ? '' : 'transition-transform duration-100'
                } ${
                  freePositionMode ? 'pointer-events-none' : 'cursor-pointer'
                }`}
              />
              {chromaOnMain && (
                <div
                  aria-hidden="true"
                  style={{
                    opacity: v1Opacity,
                    backgroundImage:
                      'linear-gradient(45deg, #1b1d24 25%, transparent 25%), linear-gradient(-45deg, #1b1d24 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1b1d24 75%), linear-gradient(-45deg, transparent 75%, #1b1d24 75%)',
                    backgroundSize: '16px 16px',
                    backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
                    backgroundColor: '#111318',
                  }}
                  className="pointer-events-none absolute inset-0 z-[2]"
                >
                  <ChromaKeyCanvasOverlay
                    videoElRef={videoRef}
                    enabled={chromaOnMain}
                    keyColorHex={project.vfx.chromaKeyColor || '#00FF00'}
                    similarity={project.vfx.chromaKeySimilarity ?? 25}
                    isPlaying={isPlaying}
                    playhead={playhead}
                    style={{
                      filter: cssFilter,
                      transform: previewTransform,
                      clipPath: customCropClipPath,
                    }}
                    className={`h-full w-full ${isCropFillActive ? 'object-cover' : 'object-contain'}`}
                  />
                </div>
              )}
              {/* Live Split Mirror FX reflection */}
              {playbackError && (
                <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2.5 bg-black/85 p-4 text-center backdrop-blur-sm">
                  <p className="max-w-xs text-xs font-semibold leading-relaxed text-white/90">
                    {playbackError}
                  </p>
                  {onGenerateProxy && (
                    <button
                      type="button"
                      disabled={isGeneratingProxy}
                      onClick={(e) => {
                        e.stopPropagation();
                        onGenerateProxy();
                      }}
                      className="rounded-xl border border-white/25 bg-[var(--accent)] px-3.5 py-2 text-xs font-bold text-white shadow-lg transition active:scale-95 disabled:opacity-60"
                    >
                      {isGeneratingProxy
                        ? isTr
                          ? `Proxy Hazırlanıyor %${Math.round(proxyProgress * 100)}`
                          : `Creating Proxy ${Math.round(proxyProgress * 100)}%`
                        : isTr
                          ? 'Hızlı Proxy Oluştur & Oynat'
                          : 'Create Fast Proxy & Play'}
                    </button>
                  )}
                </div>
              )}
              {isMirrorFxActive && (
                <div
                  style={{
                    opacity: Math.min(0.95, 0.45 + mirrorFxStrength * 0.5),
                    clipPath: 'inset(0 0 0 50%)',
                  }}
                  className="pointer-events-none absolute inset-0 overflow-hidden"
                >
                  <video
                    ref={mirrorVideoRef}
                    src={activePreviewVideoSrc}
                    muted
                    playsInline
                    poster={TRANSPARENT_POSTER}
                    style={{
                      opacity: v1Opacity,
                      filter: cssFilter,
                      transform: `${previewTransform} scaleX(-1)`,
                      clipPath: customCropClipPath,
                    }}
                    className={`morph-nle-video h-full w-full ${
                      project.fitMode === 'blur' ? '' : 'bg-black'
                    } ${isCropFillActive ? 'object-cover' : 'object-contain'}`}
                  />
                </div>
              )}
              {/* Blind Slats clip animation overlay */}
              {!isInGap && !compareOriginal && (evaluatedClipAnim?.blindSlats ?? 0) > 0.02 && (
                <div
                  aria-hidden="true"
                  style={{
                    backgroundImage: `repeating-linear-gradient(0deg, rgba(0,0,0,0.96) 0%, rgba(0,0,0,0.96) ${(
                      Math.min(1, evaluatedClipAnim!.blindSlats!) * 12.5
                    ).toFixed(1)}%, transparent ${(
                      Math.min(1, evaluatedClipAnim!.blindSlats!) * 12.5
                    ).toFixed(1)}%, transparent 12.5%)`,
                  }}
                  className="pointer-events-none absolute inset-0 z-[5]"
                />
              )}
              </div>
            </div>
          )}

          {/* Split-Screen Before/After Wipe Comparison Layer */}
          {splitCompareEnabled && !compareOriginal && !isInGap && activePreviewVideoSrc && (
            <>
              <div
                style={{
                  opacity: v1Opacity,
                  clipPath: `inset(0 ${(100 - splitComparePct).toFixed(1)}% 0 0)`,
                }}
                className="pointer-events-none absolute inset-0 z-[2] overflow-hidden"
              >
                <video
                  ref={compareVideoRef}
                  src={activePreviewVideoSrc}
                  muted
                  playsInline
                  preload="auto"
                  poster={TRANSPARENT_POSTER}
                  style={{
                    filter: 'none',
                    transform: previewTransform,
                    clipPath: customCropClipPath,
                  }}
                  className={`morph-nle-video h-full w-full ${
                    project.fitMode === 'blur' ? '' : 'bg-black'
                  } ${isCropFillActive ? 'object-cover' : 'object-contain'}`}
                />
              </div>
              <div
                onPointerDown={startSplitHandleDrag}
                style={{left: `${splitComparePct}%`}}
                className="absolute inset-y-0 z-20 w-9 -translate-x-1/2 cursor-ew-resize touch-none"
              >
                <div className="mx-auto h-full w-[2px] bg-[#F43F5E] shadow-[0_0_10px_rgba(244,63,94,0.9)]" />
                <div className="absolute left-1/2 top-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-[#F43F5E] text-[10px] font-black text-white shadow-lg">
                  ↔
                </div>
              </div>
              <span className="pointer-events-none absolute left-2 top-2 z-20 rounded bg-black/70 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white/85">
                {tr('Orijinal', 'Original')}
              </span>
              <span className="pointer-events-none absolute right-2 top-2 z-20 rounded bg-[#F43F5E]/90 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-white">
                {tr('Renkli', 'Graded')}
              </span>
            </>
          )}

          {/* Synchronized Multi-Row V2..V5 Overlay / Picture-in-Picture Layers */}
          {trackVisibility.v2 &&
            !compareOriginal &&
            resolvedPipList
              .filter((c) => !c.isAdjustmentLayer)
              .map((pipClip, pipIdx) => {
                const pipSrc =
                  (resolveClipVideoSrc ? resolveClipVideoSrc(pipClip) : null) ??
                  (pipIdx === 0 ? activeV2VideoSrc : null) ??
                  activePreviewVideoSrc;
                if (!pipSrc) return null;
                return (
                  <PipLayerVideo
                    key={pipClip.id}
                    pipClip={pipClip}
                    src={pipSrc}
                    isPrimaryPip={pipIdx === 0}
                    primaryRef={v2VideoRef}
                    isSelected={selectedClip?.id === pipClip.id}
                    zOrder={10 + getClipTrackIndex(pipClip)}
                    playhead={playhead}
                    isPlaying={isPlaying}
                    masterMuted={project.masterMuted}
                    masterVolume={project.masterVolume}
                    a1Visible={trackVisibility.a1}
                    a2Visible={trackVisibility.a2}
                    audioDsp={project.audioDsp}
                    chromaKeyEnabled={
                      pipClip.vfx?.chromaKeyEnabled !== undefined
                        ? Boolean(pipClip.vfx.chromaKeyEnabled)
                        : chromaOnPip
                    }
                    chromaKeyColor={
                      pipClip.vfx?.chromaKeyColor || project.vfx.chromaKeyColor || '#00FF00'
                    }
                    chromaKeySimilarity={
                      pipClip.vfx?.chromaKeySimilarity ?? project.vfx.chromaKeySimilarity ?? 25
                    }
                    onStartPipDrag={onStartPipDrag}
                  />
                );
              })}

          {/* VE-03: Active Adjustment Layers (color/LUT grading across all tracks beneath) */}
          {!compareOriginal &&
            !isInGap &&
            activeAdjustmentLayers.map((adj) => {
              const adjFilter = buildClipColorCssFilter(adj.colorGrading, adj.colorFilter);
              if (!adjFilter) return null;
              const adjMask = buildCssMaskStyle(adj.mask);
              return (
                <div
                  key={adj.id}
                  aria-hidden="true"
                  style={{
                    backdropFilter: adjFilter,
                    WebkitBackdropFilter: adjFilter,
                    opacity: Math.max(0.05, Math.min(1, (adj.opacity ?? 100) / 100)),
                    ...adjMask,
                  }}
                  className="pointer-events-none absolute inset-0 z-[15]"
                />
              );
            })}

          {/* VE-14: Vector Shapes, Arrows & Regional Censor (Blur / Pixelate) Boxes */}
          {!compareOriginal &&
            activeShapeOverlays.map((shape: TimelineShapeClip) => {
              const isSel = selectedShapeId === shape.id;
              const op = Math.max(0.05, Math.min(1, (shape.opacity ?? 100) / 100));
              const isBlur = shape.shapeType === 'blur_box';
              const isPixel = shape.shapeType === 'pixelate_box';
              const blurPx = Math.max(4, Math.min(48, Math.round(shape.blurStrength ?? 18)));
              const shapeTrackPt = interpolateMotionKeyframes(
                shape.motionKeyframes,
                Math.max(0, playhead - shape.timelineStart)
              );
              const shapeLeftPct = (shapeTrackPt ? shapeTrackPt.x - shape.w / 2 : shape.x) * 100;
              const shapeTopPct = (shapeTrackPt ? shapeTrackPt.y - shape.h / 2 : shape.y) * 100;
              return (
                <div
                  key={shape.id}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectShape?.(shape.id);
                    onStartShapeDrag?.(e, shape.id, 'move');
                  }}
                  style={{
                    left: `${shapeLeftPct}%`,
                    top: `${shapeTopPct}%`,
                    width: `${shape.w * 100}%`,
                    height: `${shape.h * 100}%`,
                    opacity: op,
                    transform: shape.rotation ? `rotate(${shape.rotation}deg)` : undefined,
                    backdropFilter: isBlur
                      ? `blur(${blurPx}px)`
                      : isPixel
                        ? `blur(${Math.max(4, Math.round(blurPx * 0.55))}px) contrast(1.15)`
                        : undefined,
                    WebkitBackdropFilter: isBlur
                      ? `blur(${blurPx}px)`
                      : isPixel
                        ? `blur(${Math.max(4, Math.round(blurPx * 0.55))}px) contrast(1.15)`
                        : undefined,
                    backgroundColor:
                      isBlur || isPixel
                        ? 'rgba(15, 23, 42, 0.16)'
                        : shape.shapeType === 'arrow'
                          ? 'transparent'
                          : shape.filled
                            ? shape.color || 'transparent'
                            : 'transparent',
                    backgroundImage: isPixel
                      ? 'repeating-linear-gradient(0deg, rgba(255,255,255,0.14) 0px, rgba(255,255,255,0.14) 1px, transparent 1px, transparent 8px), repeating-linear-gradient(90deg, rgba(0,0,0,0.2) 0px, rgba(0,0,0,0.2) 1px, transparent 1px, transparent 8px)'
                      : undefined,
                    border:
                      shape.shapeType === 'rect' || shape.shapeType === 'circle'
                        ? `${Math.max(1, shape.strokeWidth)}px solid ${shape.color}`
                        : undefined,
                    borderRadius: shape.shapeType === 'circle' ? '9999px' : '4px',
                  }}
                  className={`absolute z-[24] cursor-move touch-none select-none ${
                    isSel ? 'ring-2 ring-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.45)]' : ''
                  }`}
                >
                  {shape.shapeType === 'arrow' && (
                    <svg
                      viewBox="0 0 100 40"
                      preserveAspectRatio="none"
                      className="pointer-events-none h-full w-full overflow-visible"
                    >
                      <line
                        x1="6"
                        y1="20"
                        x2="82"
                        y2="20"
                        stroke={shape.color}
                        strokeWidth={Math.max(2, shape.strokeWidth * 1.4)}
                        strokeLinecap="round"
                      />
                      <polyline
                        points="68,8 88,20 68,32"
                        fill="none"
                        stroke={shape.color}
                        strokeWidth={Math.max(2, shape.strokeWidth * 1.4)}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  )}
                  {isSel && onStartShapeDrag && (
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onStartShapeDrag(e, shape.id, 'resize');
                      }}
                      className="absolute -bottom-2 -right-2 flex h-7 w-7 cursor-nwse-resize touch-none items-center justify-center rounded-full border-2 border-white bg-amber-400 shadow"
                    />
                  )}
                </div>
              );
            })}

          {/* Vignette Overlay */}
          {project.colorGrading.vignette > 5 && !compareOriginal && !isInGap && (
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background: `radial-gradient(circle, transparent 52%, rgba(0,0,0,${(
                  project.colorGrading.vignette / 115
                ).toFixed(2)}) 100%)`,
              }}
            />
          )}

          {/* LIVE STACKED VISUAL FX PROCEDURAL OVERLAYS (Legacy + P6 CapCut Catalog) */}
          {!isInGap &&
            !compareOriginal &&
            activeFxStack.activeOverlays.map((entry) => {
              const fxId = entry.effectId;
              const s = entry.strength;
              const oc = entry.overlayClass;
              return (
                <React.Fragment key={entry.id}>
                  {fxId === 'vhs' && (
                    <>
                      <div
                        style={{
                          opacity: 0.35 + s * 0.45,
                          backgroundImage:
                            'repeating-linear-gradient(0deg, rgba(255,255,255,0.08) 0px, rgba(255,255,255,0.08) 1px, transparent 1px, transparent 4px)',
                        }}
                        className="morph-fx-anim-vhs pointer-events-none absolute inset-0 z-12 mix-blend-overlay"
                      />
                      <div
                        style={{
                          opacity: 0.22 * s,
                          background:
                            'linear-gradient(90deg, rgba(244,63,94,0.45), transparent 16%, transparent 84%, rgba(56,189,248,0.45))',
                        }}
                        className="pointer-events-none absolute inset-0 z-12 mix-blend-screen"
                      />
                    </>
                  )}
                  {(fxId === 'glitch' || fxId === 'chromatic_aberration' || oc === 'morph-fx-anim-glitch') && (
                    <>
                      <div
                        style={{
                          opacity: 0.35 * s,
                          background:
                            'repeating-linear-gradient(0deg, rgba(244,63,94,0.22) 0px, transparent 3px, rgba(56,189,248,0.22) 6px, transparent 14px)',
                        }}
                        className="morph-fx-anim-glitch pointer-events-none absolute inset-0 z-12 mix-blend-screen"
                      />
                      <div
                        style={{
                          opacity: 0.28 * s,
                          boxShadow:
                            'inset 4px 0 0 rgba(244,63,94,0.7), inset -4px 0 0 rgba(56,189,248,0.7)',
                        }}
                        className="pointer-events-none absolute inset-0 z-12"
                      />
                    </>
                  )}
                  {fxId === 'cinema_grain' && (
                    <>
                      <div
                        style={{
                          opacity: 0.22 * s,
                          backgroundImage:
                            'radial-gradient(rgba(255,255,255,0.25) 1px, transparent 0), radial-gradient(rgba(0,0,0,0.35) 1px, transparent 0)',
                          backgroundSize: '4px 4px',
                          backgroundPosition: '0 0, 2px 2px',
                        }}
                        className="pointer-events-none absolute inset-0 z-12 mix-blend-overlay"
                      />
                      <div
                        style={{height: `${Math.round(9 * s)}%`}}
                        className="pointer-events-none absolute inset-x-0 top-0 z-12 bg-black/95"
                      />
                      <div
                        style={{height: `${Math.round(9 * s)}%`}}
                        className="pointer-events-none absolute inset-x-0 bottom-0 z-12 bg-black/95"
                      />
                    </>
                  )}
                  {fxId === 'neon_glow' && (
                    <div
                      style={{
                        opacity: 0.42 * s,
                        background:
                          'radial-gradient(circle at 20% 20%, rgba(192,132,252,0.55), transparent 55%), radial-gradient(circle at 80% 80%, rgba(244,63,94,0.5), transparent 55%)',
                      }}
                      className="pointer-events-none absolute inset-0 z-12 mix-blend-screen"
                    />
                  )}
                  {fxId === 'dreamy' && (
                    <div
                      style={{
                        opacity: 0.4 * s,
                        background:
                          'radial-gradient(circle at 50% 35%, rgba(255,244,248,0.52), rgba(56,189,248,0.18) 55%, transparent 85%)',
                      }}
                      className="pointer-events-none absolute inset-0 z-12 mix-blend-screen"
                    />
                  )}
                  {fxId === 'fisheye' && (
                    <div
                      style={{
                        boxShadow: `inset 0 0 ${Math.round(54 * s)}px ${Math.round(26 * s)}px rgba(0,0,0,0.92)`,
                        borderRadius: '18%',
                      }}
                      className="pointer-events-none absolute inset-0 z-12"
                    />
                  )}
                  {fxId === 'crt' && (
                    <div
                      style={{
                        opacity: 0.42 + s * 0.4,
                        backgroundImage:
                          'repeating-linear-gradient(0deg, rgba(0,0,0,0.52) 0px, rgba(0,0,0,0.52) 1px, transparent 1px, transparent 3px)',
                        boxShadow: 'inset 0 0 36px rgba(45,212,191,0.22)',
                      }}
                      className="pointer-events-none absolute inset-0 z-12"
                    />
                  )}
                  {fxId === 'duotone' && (
                    <div
                      style={{
                        opacity: 0.58 * s,
                        background:
                          'linear-gradient(135deg, rgba(244,63,94,0.85) 0%, rgba(168,85,247,0.45) 50%, rgba(56,189,248,0.85) 100%)',
                      }}
                      className="pointer-events-none absolute inset-0 z-12 mix-blend-color"
                    />
                  )}
                  {fxId === 'hdr_4k' && (
                    <div
                      style={{
                        opacity: 0.24 * s,
                        background:
                          'radial-gradient(circle at 50% 40%, rgba(255,255,255,0.22), transparent 68%)',
                        boxShadow: 'inset 0 0 28px rgba(56,189,248,0.22)',
                      }}
                      className="pointer-events-none absolute inset-0 z-12 mix-blend-overlay"
                    />
                  )}
                  {(fxId === 'strobe_flash' || oc === 'morph-fx-anim-strobe') && (
                    <div
                      style={{
                        opacity: Math.min(1, 0.35 + s * 0.65),
                        background:
                          'radial-gradient(circle at 50% 45%, rgba(255,255,255,0.85), rgba(250,204,21,0.35) 55%, rgba(255,255,255,0.22) 100%)',
                      }}
                      className="morph-fx-anim-strobe pointer-events-none absolute inset-0 z-12 mix-blend-screen"
                    />
                  )}
                  {(fxId === 'light_leak' || fxId === 'lens_flare') && (
                    <div
                      style={{
                        opacity: 0.62 * s,
                        background:
                          'linear-gradient(122deg, rgba(251,146,60,0.78) 0%, rgba(244,63,94,0.42) 34%, transparent 65%, rgba(250,204,21,0.28) 100%)',
                      }}
                      className="pointer-events-none absolute inset-0 z-12 mix-blend-screen"
                    />
                  )}
                  {(fxId === 'radial_blur' || fxId === 'tilt_shift') && (
                    <div
                      style={{
                        opacity: 0.85 * s,
                        backdropFilter: `blur(${(3.5 * s).toFixed(1)}px)`,
                        WebkitBackdropFilter: `blur(${(3.5 * s).toFixed(1)}px)`,
                        maskImage:
                          fxId === 'tilt_shift'
                            ? 'linear-gradient(180deg, black 0%, transparent 32%, transparent 68%, black 100%)'
                            : 'radial-gradient(circle at center, transparent 42%, black 88%)',
                        WebkitMaskImage:
                          fxId === 'tilt_shift'
                            ? 'linear-gradient(180deg, black 0%, transparent 32%, transparent 68%, black 100%)'
                            : 'radial-gradient(circle at center, transparent 42%, black 88%)',
                      }}
                      className="pointer-events-none absolute inset-0 z-12"
                    />
                  )}
                  {fxId === 'rain' && (
                    <div
                      style={{
                        opacity: 0.25 + s * 0.45,
                        backgroundImage:
                          'repeating-linear-gradient(105deg, transparent 0px, transparent 7px, rgba(186,230,253,0.35) 7px, rgba(186,230,253,0.35) 8px, transparent 8px, transparent 15px)',
                        backgroundSize: '90px 90px',
                      }}
                      className="morph-fx-anim-rain pointer-events-none absolute inset-0 z-12 mix-blend-screen"
                    />
                  )}
                  {fxId === 'snow' && (
                    <div
                      style={{
                        opacity: 0.35 + s * 0.5,
                        backgroundImage:
                          'radial-gradient(rgba(255,255,255,0.95) 1.6px, transparent 1.7px), radial-gradient(rgba(255,255,255,0.75) 2.6px, transparent 2.7px)',
                        backgroundSize: '46px 46px, 72px 72px',
                      }}
                      className="morph-fx-anim-snow pointer-events-none absolute inset-0 z-12 mix-blend-screen"
                    />
                  )}
                  {(fxId === 'fire_glow' || fxId === 'fire_flame' || oc === 'morph-fx-anim-fire') && (
                    <div
                      style={{
                        opacity: 0.3 + s * 0.45,
                        background:
                          'radial-gradient(ellipse 90% 55% at 50% 108%, rgba(249,115,22,0.75) 0%, rgba(234,88,12,0.38) 45%, transparent 75%)',
                      }}
                      className="morph-fx-anim-fire pointer-events-none absolute inset-0 z-12 mix-blend-screen"
                    />
                  )}
                  {fxId === 'bokeh' && (
                    <div
                      style={{
                        opacity: 0.3 + s * 0.45,
                        backgroundImage:
                          'radial-gradient(rgba(253,230,138,0.5) 0 6px, transparent 7px), radial-gradient(rgba(255,255,255,0.35) 0 10px, transparent 11px), radial-gradient(rgba(125,211,252,0.35) 0 4px, transparent 5px)',
                        backgroundSize: '130px 130px, 210px 210px, 84px 84px',
                        backgroundPosition: '12px 20px, 60px 90px, 30px 60px',
                        filter: 'blur(2px)',
                      }}
                      className="pointer-events-none absolute inset-0 z-12 mix-blend-screen"
                    />
                  )}
                  {fxId === 'vignette' && (
                    <div
                      style={{
                        opacity: 0.35 + s * 0.6,
                        background:
                          'radial-gradient(circle at center, transparent 52%, rgba(0,0,0,0.88) 100%)',
                      }}
                      className="pointer-events-none absolute inset-0 z-12"
                    />
                  )}
                  {fxId === 'gothic_dark' && (
                    <div
                      style={{
                        opacity: 0.78 * s,
                        background:
                          'radial-gradient(circle at 50% 46%, rgba(15,23,42,0.14) 24%, rgba(2,6,23,0.9) 100%)',
                      }}
                      className="pointer-events-none absolute inset-0 z-12"
                    />
                  )}
                  {fxId === 'vintage_film' && (
                    <>
                      <div
                        style={{
                          opacity: 0.34 * s,
                          backgroundImage:
                            'radial-gradient(rgba(255,236,196,0.3) 1px, transparent 0), radial-gradient(rgba(0,0,0,0.42) 1px, transparent 0)',
                          backgroundSize: '4px 4px',
                          backgroundPosition: '0 0, 2px 2px',
                        }}
                        className="pointer-events-none absolute inset-0 z-12 mix-blend-overlay"
                      />
                      <div
                        style={{
                          opacity: 0.48 * s,
                          background:
                            'radial-gradient(circle at center, rgba(245,158,11,0.12) 45%, rgba(24,12,4,0.82) 100%)',
                        }}
                        className="pointer-events-none absolute inset-0 z-12"
                      />
                    </>
                  )}
                  {/* P6 New GPU-Composited FX Overlay Classes */}
                  {oc === 'morph-fx-anim-lightning' && (
                    <div
                      style={{
                        opacity: Math.min(1, 0.4 + s * 0.6),
                        background:
                          'linear-gradient(115deg, transparent 42%, rgba(224,242,254,0.9) 49%, rgba(56,189,248,0.55) 52%, transparent 58%), radial-gradient(circle at 50% 30%, rgba(255,255,255,0.65), transparent 65%)',
                      }}
                      className="morph-fx-anim-lightning pointer-events-none absolute inset-0 z-12 mix-blend-screen"
                    />
                  )}
                  {oc === 'morph-fx-anim-leaves' && (
                    <div
                      style={{
                        opacity: 0.35 + s * 0.55,
                        backgroundImage:
                          'radial-gradient(ellipse 6px 3px at 20% 20%, rgba(245,158,11,0.85) 60%, transparent 70%), radial-gradient(ellipse 7px 3.5px at 72% 45%, rgba(234,88,12,0.8) 60%, transparent 70%), radial-gradient(ellipse 5px 2.5px at 45% 80%, rgba(251,191,36,0.75) 60%, transparent 70%)',
                        backgroundSize: '92px 92px',
                      }}
                      className="morph-fx-anim-leaves pointer-events-none absolute inset-0 z-12"
                    />
                  )}
                  {oc === 'morph-fx-anim-petals' && (
                    <div
                      style={{
                        opacity: 0.35 + s * 0.55,
                        backgroundImage:
                          'radial-gradient(ellipse 5px 3px at 25% 25%, rgba(251,113,133,0.85) 60%, transparent 70%), radial-gradient(ellipse 6px 3.5px at 75% 55%, rgba(244,114,182,0.82) 60%, transparent 70%), radial-gradient(ellipse 4px 2.5px at 50% 82%, rgba(253,164,175,0.8) 60%, transparent 70%)',
                        backgroundSize: '86px 86px',
                      }}
                      className="morph-fx-anim-petals pointer-events-none absolute inset-0 z-12"
                    />
                  )}
                  {oc === 'morph-fx-anim-hearts' && (
                    <div
                      style={{
                        opacity: 0.35 + s * 0.55,
                        backgroundImage:
                          'radial-gradient(circle 4px at 25% 70%, rgba(244,63,94,0.85) 65%, transparent 75%), radial-gradient(circle 5px at 72% 35%, rgba(236,72,153,0.82) 65%, transparent 75%), radial-gradient(circle 3.5px at 50% 18%, rgba(251,113,133,0.8) 65%, transparent 75%)',
                        backgroundSize: '84px 84px',
                      }}
                      className="morph-fx-anim-hearts pointer-events-none absolute inset-0 z-12 mix-blend-screen"
                    />
                  )}
                  {oc === 'morph-fx-anim-disco' && (
                    <div
                      style={{
                        opacity: 0.32 + s * 0.48,
                        background:
                          'conic-gradient(from 0deg at 50% 50%, rgba(244,63,94,0.45), rgba(168,85,247,0.45), rgba(56,189,248,0.45), rgba(52,211,153,0.45), rgba(250,204,21,0.45), rgba(244,63,94,0.45))',
                      }}
                      className="morph-fx-anim-disco pointer-events-none absolute inset-0 z-12 mix-blend-screen"
                    />
                  )}
                  {oc === 'morph-fx-anim-speedlines' && (
                    <div
                      style={{
                        opacity: 0.32 + s * 0.52,
                        background:
                          'repeating-conic-gradient(from 0deg at 50% 50%, rgba(255,255,255,0.45) 0deg 2deg, transparent 2deg 14deg)',
                        maskImage: 'radial-gradient(circle at center, transparent 36%, black 80%)',
                        WebkitMaskImage:
                          'radial-gradient(circle at center, transparent 36%, black 80%)',
                      }}
                      className="morph-fx-anim-speedlines pointer-events-none absolute inset-0 z-12 mix-blend-screen"
                    />
                  )}
                  {oc === 'morph-fx-anim-tvstatic' && (
                    <div
                      style={{
                        opacity: 0.28 + s * 0.48,
                        backgroundImage:
                          'repeating-linear-gradient(0deg, rgba(255,255,255,0.22) 0px, rgba(0,0,0,0.3) 2px, transparent 4px)',
                        backgroundSize: '100% 6px',
                      }}
                      className="morph-fx-anim-tvstatic pointer-events-none absolute inset-0 z-12 mix-blend-overlay"
                    />
                  )}
                  {oc === 'morph-fx-anim-cctv' && (
                    <div
                      style={{
                        opacity: 0.4 + s * 0.45,
                        backgroundImage:
                          'repeating-linear-gradient(0deg, rgba(16,185,129,0.14) 0px, rgba(0,0,0,0.35) 1px, transparent 2px, transparent 4px)',
                        boxShadow: 'inset 0 0 42px rgba(0,0,0,0.85)',
                      }}
                      className="morph-fx-anim-cctv pointer-events-none absolute inset-0 z-12"
                    />
                  )}
                  {oc === 'morph-fx-anim-smoke' && (
                    <div
                      style={{
                        opacity: 0.28 + s * 0.5,
                        background:
                          'radial-gradient(ellipse 80% 55% at 30% 85%, rgba(226,232,240,0.48), transparent 70%), radial-gradient(ellipse 75% 50% at 75% 75%, rgba(203,213,225,0.42), transparent 68%)',
                      }}
                      className="morph-fx-anim-smoke pointer-events-none absolute inset-0 z-12 mix-blend-screen"
                    />
                  )}
                </React.Fragment>
              );
            })}

          {/* Live Glitch-In Clip Animation RGB Split Accent */}
          {!isInGap && !compareOriginal && (evaluatedClipAnim?.glitchSplitPx ?? 0) > 0.4 && (
            <div
              style={{
                boxShadow: `inset ${(evaluatedClipAnim!.glitchSplitPx).toFixed(1)}px 0 0 rgba(244,63,94,0.72), inset ${(-evaluatedClipAnim!.glitchSplitPx).toFixed(1)}px 0 0 rgba(56,189,248,0.72)`,
              }}
              className="pointer-events-none absolute inset-0 z-12 mix-blend-screen"
            />
          )}

          {/* Magnetic Center Snap Alignment Guides (Visible while dragging in Free Mode) */}
          {snapCenterGuides.x && (
            <div className="pointer-events-none absolute inset-y-0 left-1/2 z-30 w-px -translate-x-1/2 bg-[#F43F5E] shadow-[0_0_8px_#F43F5E]" />
          )}
          {snapCenterGuides.y && (
            <div className="pointer-events-none absolute inset-x-0 top-1/2 z-30 h-px -translate-y-1/2 bg-[#F43F5E] shadow-[0_0_8px_#F43F5E]" />
          )}

          {/* Rule of Thirds Grid */}
          {showGrid && (
            <div className="pointer-events-none absolute inset-0 z-18 grid grid-cols-3 grid-rows-3">
              {Array.from({length: 9}).map((_, i) => (
                <div key={i} className="border border-white/15" />
              ))}
            </div>
          )}

          {/* Social Safe Area Guide (9:16 Reels / TikTok / Shorts UI Danger Zones or Broadcast Title Safe) */}
          {showSafeArea && (
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-19 overflow-hidden">
              {isVerticalSafeArea ? (
                <>
                  {/* Top status / search danger zone */}
                  <div className="absolute inset-x-0 top-0 h-[11%] border-b border-dashed border-amber-400/65 bg-amber-500/10" />
                  {/* Right like/comment/share rail danger zone */}
                  <div className="absolute bottom-[22%] right-0 top-[42%] w-[17%] border-l border-t border-dashed border-rose-400/70 bg-rose-500/12" />
                  {/* Bottom caption & audio bar danger zone */}
                  <div className="absolute inset-x-0 bottom-0 h-[22%] border-t border-dashed border-rose-400/70 bg-rose-500/12" />
                  {/* Safe inner outline */}
                  <div className="absolute bottom-[22%] left-[5%] right-[17%] top-[11%] rounded-sm border border-dashed border-emerald-400/70">
                    <span className="absolute left-1.5 top-1 rounded bg-black/70 px-1.5 py-0.5 text-[8.5px] font-bold tracking-wide text-emerald-300">
                      {tr('Reels / TikTok Güvenli Alan', 'Reels / TikTok Safe Zone')}
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div className="absolute inset-[5%] border border-dashed border-amber-400/45" />
                  <div className="absolute inset-[10%] border border-dashed border-emerald-400/70">
                    <span className="absolute left-1.5 top-1 rounded bg-black/70 px-1.5 py-0.5 text-[8.5px] font-bold tracking-wide text-emerald-300">
                      {tr('Başlık Güvenli Alanı', 'Title Safe Area')}
                    </span>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Interactive 8-handle / Corner & Edge Crop Box */}
          {isCropTabActive && !compareOriginal && (
            // Dim only the area AROUND the crop frame. A 9999px box-shadow on the frame itself leaks
            // past the clipped stage and paints a translucent black layer over the whole editor
            // (and, in the vertical-flow layout, on top of its own preview video).
            <div className="pointer-events-none absolute inset-0 z-25 overflow-hidden">
              <div
                aria-hidden
                className="pointer-events-none absolute"
                style={{
                  left: 0,
                  top: 0,
                  width: '100%',
                  height: `${project.cropBox.y * 100}%`,
                  background: 'rgba(0, 0, 0, 0.62)',
                }}
              />
              <div
                aria-hidden
                className="pointer-events-none absolute"
                style={{
                  left: 0,
                  top: `${(project.cropBox.y + project.cropBox.h) * 100}%`,
                  width: '100%',
                  bottom: 0,
                  background: 'rgba(0, 0, 0, 0.62)',
                }}
              />
              <div
                aria-hidden
                className="pointer-events-none absolute"
                style={{
                  left: 0,
                  top: `${project.cropBox.y * 100}%`,
                  width: `${project.cropBox.x * 100}%`,
                  height: `${project.cropBox.h * 100}%`,
                  background: 'rgba(0, 0, 0, 0.62)',
                }}
              />
              <div
                aria-hidden
                className="pointer-events-none absolute"
                style={{
                  left: `${(project.cropBox.x + project.cropBox.w) * 100}%`,
                  top: `${project.cropBox.y * 100}%`,
                  right: 0,
                  height: `${project.cropBox.h * 100}%`,
                  background: 'rgba(0, 0, 0, 0.62)',
                }}
              />
              <div
                onPointerDown={(e) => onStartCropDrag(e, 'move')}
                style={{
                  left: `${project.cropBox.x * 100}%`,
                  top: `${project.cropBox.y * 100}%`,
                  width: `${project.cropBox.w * 100}%`,
                  height: `${project.cropBox.h * 100}%`,
                }}
                className="pointer-events-auto absolute cursor-move touch-none select-none border-[1.5px] border-[#F43F5E]"
              >
                {/* Edge hit-zones (generous mobile-friendly 36px touch zones with slim visual pills) */}
                <div
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onStartCropDrag(e, 'n');
                  }}
                  className="absolute inset-x-10 -top-2 z-10 flex h-9 cursor-ns-resize touch-none items-start justify-center pt-1.5"
                >
                  <span className="h-1 w-8 rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,0.85)] ring-1 ring-[#F43F5E]/80" />
                </div>
                <div
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onStartCropDrag(e, 's');
                  }}
                  className="absolute inset-x-10 -bottom-2 z-10 flex h-9 cursor-ns-resize touch-none items-end justify-center pb-1.5"
                >
                  <span className="h-1 w-8 rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,0.85)] ring-1 ring-[#F43F5E]/80" />
                </div>
                <div
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onStartCropDrag(e, 'w');
                  }}
                  className="absolute inset-y-10 -left-2 z-10 flex w-9 cursor-ew-resize touch-none items-center justify-start pl-1.5"
                >
                  <span className="h-8 w-1 rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,0.85)] ring-1 ring-[#F43F5E]/80" />
                </div>
                <div
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onStartCropDrag(e, 'e');
                  }}
                  className="absolute inset-y-10 -right-2 z-10 flex w-9 cursor-ew-resize touch-none items-center justify-end pr-1.5"
                >
                  <span className="h-8 w-1 rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,0.85)] ring-1 ring-[#F43F5E]/80" />
                </div>

                {/* Corner hit-zones (44x44px inward-biased touch zones so they're never clipped at 0%/100%) */}
                <div
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onStartCropDrag(e, 'nw');
                  }}
                  className="absolute -left-1 -top-1 z-20 flex h-11 w-11 cursor-nwse-resize touch-none items-start justify-start p-1"
                >
                  <span className="h-4 w-4 rounded-tl-xs border-l-[3px] border-t-[3px] border-white drop-shadow-[0_1px_3px_rgba(244,63,94,0.95)]" />
                </div>
                <div
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onStartCropDrag(e, 'ne');
                  }}
                  className="absolute -right-1 -top-1 z-20 flex h-11 w-11 cursor-nesw-resize touch-none items-start justify-end p-1"
                >
                  <span className="h-4 w-4 rounded-tr-xs border-r-[3px] border-t-[3px] border-white drop-shadow-[0_1px_3px_rgba(244,63,94,0.95)]" />
                </div>
                <div
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onStartCropDrag(e, 'sw');
                  }}
                  className="absolute -bottom-1 -left-1 z-20 flex h-11 w-11 cursor-nesw-resize touch-none items-end justify-start p-1"
                >
                  <span className="h-4 w-4 rounded-bl-xs border-b-[3px] border-l-[3px] border-white drop-shadow-[0_1px_3px_rgba(244,63,94,0.95)]" />
                </div>
                <div
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onStartCropDrag(e, 'se');
                  }}
                  className="absolute -bottom-1 -right-1 z-20 flex h-11 w-11 cursor-nwse-resize touch-none items-end justify-end p-1"
                >
                  <span className="h-4 w-4 rounded-br-xs border-b-[3px] border-r-[3px] border-white drop-shadow-[0_1px_3px_rgba(244,63,94,0.95)]" />
                </div>
              </div>
            </div>
          )}

          {/* Live Watermark Overlay (Single Draggable + Resizable OR Tiled Diagonal Grid!) */}
          {isWatermarkVisibleNow && (
            watermark.tiled ? (
              <div
                style={{opacity: Math.max(0.1, Math.min(1, watermark.opacity / 100))}}
                className="pointer-events-none absolute inset-0 z-[24] overflow-hidden"
              >
                {[20, 50, 80].map((py) =>
                  [20, 50, 80].map((px) => (
                    <div
                      key={`${px}-${py}`}
                      style={{
                        left: `${px}%`,
                        top: `${py}%`,
                        transform: `translate(-50%, -50%) rotate(${watermark.rotation}deg)`,
                      }}
                      className="absolute flex items-center justify-center"
                    >
                      {renderWatermarkMarkContent(true)}
                    </div>
                  ))
                )}
              </div>
            ) : (
              <>
                {expFxWatermarkSafeZone && isDraggingWatermark && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-[23]"
                  >
                    {/* Top 10% subtle status/header margin */}
                    <div className="absolute inset-x-0 top-0 h-[10%] border-b border-dashed border-amber-300/45 bg-amber-500/[0.06]" />
                    {/* Bottom 18% Reels/TikTok/Shorts caption & progress safe margin */}
                    <div className="absolute inset-x-0 bottom-0 h-[18%] border-t border-dashed border-amber-300/55 bg-amber-500/[0.09]" />
                    {/* Right 14% action icons margin */}
                    <div className="absolute bottom-[18%] right-0 top-[10%] w-[14%] border-l border-dashed border-amber-300/50 bg-amber-500/[0.08]" />
                    <span className="absolute left-2 top-[11%] rounded border border-amber-300/45 bg-black/75 px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-amber-200">
                      {tr('Güvenli Alan', 'Safe Zone')}
                    </span>
                  </div>
                )}
                <div
                  onPointerDown={(e) => {
                    if (wmPinchRef.current) return;
                    const now = Date.now();
                    if (isWatermarkTabActive && onResetWatermarkTransform && now - wmLastTapRef.current < 280) {
                      wmLastTapRef.current = 0;
                      e.stopPropagation();
                      onResetWatermarkTransform();
                      return;
                    }
                    wmLastTapRef.current = now;
                    setIsDraggingWatermark(true);
                    const clearDrag = () => {
                      setIsDraggingWatermark(false);
                      window.removeEventListener('pointerup', clearDrag);
                      window.removeEventListener('pointercancel', clearDrag);
                    };
                    window.addEventListener('pointerup', clearDrag);
                    window.addEventListener('pointercancel', clearDrag);
                    onStartWatermarkDrag(e);
                  }}
                  onTouchStart={(e) => {
                    if (e.touches.length === 2 && onChangeWatermarkScale) {
                      const t0 = e.touches[0];
                      const t1 = e.touches[1];
                      const dist = Math.max(16, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY));
                      wmPinchRef.current = {
                        startDist: dist,
                        initScale: Math.min(2.5, Math.max(0.2, watermark.scale || 1)),
                        moved: false,
                      };
                    }
                  }}
                  onTouchMove={(e) => {
                    if (e.touches.length === 2 && wmPinchRef.current && onChangeWatermarkScale) {
                      e.stopPropagation();
                      const t0 = e.touches[0];
                      const t1 = e.touches[1];
                      const dist = Math.max(8, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY));
                      wmPinchRef.current.moved = true;
                      setIsResizingWatermark(true);
                      onChangeWatermarkScale(wmPinchRef.current.initScale * (dist / wmPinchRef.current.startDist), false);
                    }
                  }}
                  onTouchEnd={(e) => {
                    if (wmPinchRef.current && e.touches.length < 2) {
                      const didMove = wmPinchRef.current.moved;
                      wmPinchRef.current = null;
                      setIsResizingWatermark(false);
                      if (didMove && onChangeWatermarkScale) {
                        onChangeWatermarkScale(watermark.scale, true);
                      }
                    }
                  }}
                  title={tr(
                    'Sürükle: Taşı · İki parmak: Ölçekle · Çift dokun: Ortala',
                    'Drag: Move · Pinch: Scale · Double-tap: Center'
                  )}
                  style={{
                    left: `${watermark.posX * 100}%`,
                    top: `${watermark.posY * 100}%`,
                    transform: `translate(-50%, -50%) rotate(${watermark.rotation}deg)`,
                  }}
                  className={`absolute ${isWatermarkTabActive ? 'z-[28]' : 'z-[25]'} flex cursor-move select-none touch-none items-center justify-center rounded-sm ${
                    isWatermarkTabActive ? 'p-1.5' : ''
                  }`}
                >
                  <div
                    style={{opacity: Math.max(0.1, Math.min(1, watermark.opacity / 100))}}
                    className="pointer-events-none flex items-center justify-center"
                  >
                    {renderWatermarkMarkContent(false)}
                  </div>
                  {isWatermarkTabActive && (
                    <>
                      {/* Razor-thin 4-corner camera viewfinder frame (zero floating buttons/circles) */}
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-0 top-0 h-2 w-2 border-l-[1.5px] border-t-[1.5px] border-white/80 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute right-0 top-0 h-2 w-2 border-r-[1.5px] border-t-[1.5px] border-white/80 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute bottom-0 left-0 h-2 w-2 border-b-[1.5px] border-l-[1.5px] border-white/80 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute bottom-0 right-0 h-2 w-2 border-b-[1.5px] border-r-[1.5px] border-white/80 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
                      />
                      {isResizingWatermark && (
                        <span
                          style={{transform: `rotate(${-watermark.rotation}deg)`}}
                          className="font-mono-num pointer-events-none absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded border border-white/20 bg-[#121216]/90 px-1.5 py-0.5 text-[9.5px] font-bold text-white/90 shadow-sm backdrop-blur-sm"
                        >
                          {Math.round(watermark.scale * 100)}%
                        </span>
                      )}
                    </>
                  )}
                </div>
              </>
            )
          )}

          {/* Hold-to-Compare Original Badge (Diğer 3) */}
          {holdCompareActive && (
            <div className="pointer-events-none absolute left-1/2 top-2 z-30 -translate-x-1/2 rounded-md border border-white/25 bg-black/80 px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-white shadow-md backdrop-blur-sm">
              {tr('Orijinal (Basılı Tut)', 'Original (Hold)')}
            </div>
          )}

          {/* Synchronized Text & SRT Overlays (Supports BOTH Preset Alignment AND Free 2D Drag!) */}
          {trackVisibility.t1 && activeTextOverlays.length > 0 && !compareOriginal && (
            <div className="pointer-events-none absolute inset-0 z-[26]">
              {activeTextOverlays.map((tItem) => {
                const elapsed = Math.max(0, playhead - tItem.timelineStart);
                const textTrackPt = interpolateMotionKeyframes(tItem.motionKeyframes, elapsed);
                const hasCustom =
                  Boolean(textTrackPt) ||
                  (typeof tItem.customPosX === 'number' && typeof tItem.customPosY === 'number');
                const leftPct = textTrackPt
                  ? textTrackPt.x * 100
                  : hasCustom
                    ? tItem.customPosX! * 100
                    : tItem.align === 'left'
                      ? 10
                      : tItem.align === 'right'
                        ? 90
                        : 50;
                const topPct = textTrackPt
                  ? textTrackPt.y * 100
                  : hasCustom
                    ? tItem.customPosY! * 100
                    : tItem.posY === 'top'
                      ? 14
                      : tItem.posY === 'center'
                        ? 50
                        : 84;
                const anchorTransform = hasCustom
                  ? 'translate(-50%, -50%)'
                  : tItem.align === 'left'
                    ? 'translate(0, -50%)'
                    : tItem.align === 'right'
                      ? 'translate(-100%, -50%)'
                      : 'translate(-50%, -50%)';
                const textAlignClass =
                  tItem.align === 'left'
                    ? 'text-left'
                    : tItem.align === 'right'
                      ? 'text-right'
                      : 'text-center';
                const textAnim = evaluateTextAnimation(tItem, elapsed, tItem.durationSec);
                const animOpacity = textAnim.opacity;
                const displayText = textAnim.visibleText;
                const textAnimTransformParts: string[] = [];
                if (
                  Math.abs(textAnim.translateX) > 0.05 ||
                  Math.abs(textAnim.translateY) > 0.05
                ) {
                  textAnimTransformParts.push(
                    `translate(${textAnim.translateX.toFixed(1)}%, ${textAnim.translateY.toFixed(1)}%)`
                  );
                }
                if (Math.abs(textAnim.rotateDeg) > 0.05) {
                  textAnimTransformParts.push(`rotate(${textAnim.rotateDeg.toFixed(1)}deg)`);
                }
                if (
                  Math.abs(textAnim.scaleX - 1) > 0.002 ||
                  Math.abs(textAnim.scaleY - 1) > 0.002
                ) {
                  textAnimTransformParts.push(
                    `scale(${textAnim.scaleX.toFixed(3)}, ${textAnim.scaleY.toFixed(3)})`
                  );
                }
                const animTransform =
                  textAnimTransformParts.length > 0 ? textAnimTransformParts.join(' ') : undefined;
                const animFilter =
                  textAnim.blurPx > 0.15 ? `blur(${textAnim.blurPx.toFixed(1)}px)` : undefined;
                const animGlowShadow =
                  textAnim.glowStrength > 0.05
                    ? `0 0 ${Math.round(14 * textAnim.glowStrength)}px ${tItem.textColor}, 0 2px 6px rgba(0,0,0,0.85)`
                    : tItem.shadowEnabled
                      ? '0 2px 6px rgba(0,0,0,0.85)'
                      : 'none';
                const isSelectedText = selectedTextId === tItem.id;
                const textFactor = TEXT_FONT_SIZE_FACTOR[tItem.fontSize] ?? TEXT_FONT_SIZE_FACTOR.md;
                // Same formula the export canvas uses (VideoEditor.renderSingleTextClipPng).
                const previewFontPx =
                  stageShortEdge > 0
                    ? Math.max(18, Math.round(stageShortEdge * textFactor))
                    : 0;
                const captionFont = resolveCaptionFont(tItem.fontFamily);
                // Export geometry is expressed in multiples of the caption font size
                // (padX 0.7em, padY 0.42em, radius 0.4em, stroke 2px @58px). Reproduce the same
                // ratios here instead of Tailwind's fixed px-2.5/py-1 so the preview matches.
                const padX = Math.round(previewFontPx * 0.7);
                const padY = Math.round(previewFontPx * 0.42);
                const radius = Math.round(previewFontPx * 0.4);
                const strokePx = previewFontPx > 0 ? (Math.max(2, tItem.strokeWidth * 2) / 58) * previewFontPx : 0;
                return (
                  <div
                    key={tItem.id}
                    onPointerDown={(e) => {
                      if (freePositionMode && onStartTextDrag) {
                        onStartTextDrag(e, tItem.id);
                      }
                    }}
                    title={
                      freePositionMode
                        ? tr('Metni taşımak için sürükleyin', 'Drag to reposition text')
                        : undefined
                    }
                    style={{
                      left: `${leftPct}%`,
                      top: `${topPct}%`,
                      transform: anchorTransform,
                    }}
                    className={`absolute max-w-[86%] ${
                      freePositionMode
                        ? `pointer-events-auto cursor-move touch-none rounded-lg p-0.5 ${
                            isSelectedText
                              ? 'ring-1.5 ring-[#38BDF8] shadow-[0_0_12px_rgba(56,189,248,0.45)]'
                              : 'ring-1 ring-[#38BDF8]/40 hover:ring-[#38BDF8]'
                          }`
                        : 'pointer-events-none'
                    }`}
                  >
                    <span
                      style={{
                        color: tItem.textColor,
                        fontFamily: captionFont.id,
                        fontWeight: captionFont.weight,
                        letterSpacing: captionFont.tracking ? `${captionFont.tracking}em` : undefined,
                        textTransform: captionFont.uppercase ? 'uppercase' : undefined,
                        backgroundColor: tItem.bgEnabled ? tItem.bgColor : 'transparent',
                        padding: `${padY}px ${padX}px`,
                        borderRadius: `${radius}px`,
                        opacity: animOpacity,
                        transform: animTransform,
                        filter: animFilter,
                        clipPath: textAnim.clipPath,
                        // Scale the stroke with the stage instead of pinning it to 1 CSS px: the old
                        // fixed 1px burned ~half a pixel into each glyph and turned a 14px caption
                        // into an unreadable smear on phones.
                        WebkitTextStroke:
                          tItem.strokeWidth > 0 && strokePx > 0
                            ? `${Math.max(0.5, strokePx).toFixed(2)}px ${tItem.strokeColor}`
                            : undefined,
                        textShadow: animGlowShadow,
                        ...(previewFontPx > 0
                          ? {fontSize: `${previewFontPx}px`, lineHeight: 1.26}
                          : {}),
                      }}
                      className={`block whitespace-pre-line break-words ${textAlignClass}`}
                    >
                      {displayText}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Center Reset Chip (only visible when canvas has been dragged off-center in Free Mode) */}
          {freePositionMode && hasCanvasOffset && onResetCanvasPosition && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onResetCanvasPosition();
              }}
              title={tr('Video konumunu ortala', 'Center video position')}
              aria-label={tr('Video konumunu ortala', 'Center video position')}
              className={`pointer-events-auto absolute left-2 top-2 z-25 flex items-center justify-center rounded-lg border border-[#38BDF8]/45 bg-[#141418]/90 text-[#38BDF8] shadow-lg backdrop-blur-md hover:bg-[#1E1E24] ${
                isCompactLandscape ? 'h-8 w-8' : 'h-9 w-9'
              }`}
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Transient Action Toast */}
        {statusBanner && (
          <div className="pointer-events-none absolute left-1/2 top-2.5 z-30 max-w-[92%] -translate-x-1/2 whitespace-normal rounded-lg border border-white/15 bg-[#141418]/95 px-3 py-1.5 text-center text-[11px] font-semibold leading-snug text-white shadow-xl backdrop-blur-md">
            {statusBanner}
          </div>
        )}

        {/* Floating Bottom-Left Free Positioning Corner Toggle (symmetric with Fullscreen) */}
        {onToggleFreePositionMode && (
          <div
            className={`absolute left-2 z-20 ${
              isCompactLandscape ? 'bottom-1' : 'bottom-1.5 sm:bottom-2 sm:left-2.5'
            }`}
          >
            <StudioTooltipBtn
              tooltip={
                freePositionMode
                  ? tr('Serbest Yerleşim Açık (Kapatmak için dokun)', 'Free Positioning ON (Tap to lock)')
                  : tr('Serbest Yerleşim (Sürükleyerek Konumlandır)', 'Free Positioning Mode (Drag layers)')
              }
              align="left"
              onClick={onToggleFreePositionMode}
              className={`flex items-center justify-center rounded-lg backdrop-blur-sm transition-colors ${
                isCompactLandscape ? 'h-8 w-8' : 'h-9 w-9 sm:rounded-xl'
              } ${
                freePositionMode
                  ? 'border border-[#38BDF8]/60 bg-[#0F172A]/85 text-[#38BDF8] shadow-[0_2px_10px_rgba(56,189,248,0.32)]'
                  : 'bg-black/55 text-white/80 hover:bg-black/80 hover:text-white'
              }`}
            >
              <Move className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            </StudioTooltipBtn>
          </div>
        )}

        {/* Minimal Floating Fullscreen Corner Trigger (moves to top-right in fullscreen so it never collides with Cinema Wheel) */}
        <div
          className={`absolute right-2 z-20 ${
            isFullscreenPreview
              ? 'top-2.5 sm:right-2.5'
              : isCompactLandscape
                ? 'bottom-1'
                : 'bottom-1.5 sm:right-2.5 sm:bottom-2'
          }`}
        >
          <StudioTooltipBtn
            tooltip={
              isFullscreenPreview
                ? tr('Tam Ekrandan Çık', 'Exit Fullscreen')
                : tr('Tam Ekran Önizleme', 'Fullscreen Preview')
            }
            align="right"
            onClick={onToggleFullscreen}
            className={`flex items-center justify-center rounded-lg bg-black/55 text-white/80 backdrop-blur-sm transition-colors hover:bg-black/80 hover:text-white ${
              isCompactLandscape ? 'h-8 w-8' : 'h-9 w-9 sm:rounded-xl'
            }`}
          >
            {isFullscreenPreview ? (
              <Minimize2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            )}
          </StudioTooltipBtn>
        </div>
      </div>

      {/* Multi-Track Overview Mini-Bar (Clip-Aligned Audio + Text + Video + Watermark) */}
      <div
        role="slider"
        tabIndex={0}
        aria-label={tr('Zaman çizelgesi genel görünüm çubuğu', 'Timeline overview scrubber')}
        aria-valuemin={0}
        aria-valuemax={Number(safeTotalDur.toFixed(2))}
        aria-valuenow={Number(playhead.toFixed(2))}
        onPointerDown={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)));
          onSeekTimelineTo(ratio * safeTotalDur);
        }}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 2 : 0.5;
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            onSeekTimelineTo(Math.max(0, playhead - step));
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            onSeekTimelineTo(Math.min(safeTotalDur, playhead + step));
          } else if (e.key === 'Home') {
            e.preventDefault();
            onSeekTimelineTo(0);
          } else if (e.key === 'End') {
            e.preventDefault();
            onSeekTimelineTo(safeTotalDur);
          }
        }}
        title={tr('Proje genel görünüm çubuğu — atlamak için dokunun', 'Project overview bar — tap to jump')}
        className={`relative flex shrink-0 cursor-ew-resize touch-none flex-col justify-center overflow-hidden border-t border-white/[0.06] bg-[#0B0B0E] px-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] after:absolute after:inset-x-0 after:-inset-y-2.5 after:content-[''] ${
          isCompactLandscape ? 'h-3 gap-[1px]' : 'h-4 gap-[2px]'
        }`}
      >
        {/* Text + Watermark mini-band */}
        <div className="relative h-[2px] w-full overflow-hidden rounded-full bg-white/[0.06]">
          {project.textClips.map((t) => (
            <div
              key={t.id}
              style={{
                left: `${(t.timelineStart / safeTotalDur) * 100}%`,
                width: `${Math.max(3, (t.durationSec / safeTotalDur) * 100)}%`,
              }}
              className="absolute inset-y-0 rounded-full bg-[#38BDF8]"
            />
          ))}
          {watermark.mode !== 'none' && trackVisibility.w1 && (
            <div
              style={{
                left: `${((watermark.fullDuration ? 0 : watermark.startSec) / safeTotalDur) * 100}%`,
                width: `${
                  (((watermark.fullDuration ? safeTotalDur : watermark.endSec) -
                    (watermark.fullDuration ? 0 : watermark.startSec)) /
                    safeTotalDur) *
                  100
                }%`,
              }}
              className="absolute inset-y-0 rounded-full bg-[#FB923C]/80"
            />
          )}
        </div>

        {/* Video mini-band (V1 + V2 PiP) */}
        <div className="relative h-[2.5px] w-full overflow-hidden rounded-full bg-white/[0.06]">
          {project.videoClips.map((c) => (
            <div
              key={c.id}
              style={{
                left: `${(c.timelineStart / safeTotalDur) * 100}%`,
                width: `${Math.max(2, (clipTimelineDuration(c) / safeTotalDur) * 100)}%`,
              }}
              className={`absolute inset-y-0 rounded-full ${
                isClipPipOverlay(c)
                  ? 'bg-[#A855F7]'
                  : selectedClip?.id === c.id
                    ? 'bg-[#F43F5E]'
                    : 'bg-[#FB7185]/45'
              }`}
            />
          ))}
        </div>

        {/* Audio mini-band — Strictly aligned to V1 clips + A2 clips */}
        <div className="relative h-[2px] w-full overflow-hidden rounded-full bg-white/[0.06]">
          {v1Clips.map((c) => (
            <div
              key={`mini-a1-${c.id}`}
              style={{
                left: `${(c.timelineStart / safeTotalDur) * 100}%`,
                width: `${Math.max(2, (clipTimelineDuration(c) / safeTotalDur) * 100)}%`,
              }}
              className={`absolute inset-y-0 rounded-full ${
                project.masterMuted || !trackVisibility.a1 || c.muted || c.audioDetached
                  ? 'bg-rose-500/35'
                  : 'bg-[#34D399]/80'
              }`}
            />
          ))}
          {externalAudios.map((a) => (
            <div
              key={a.id}
              style={{
                left: `${(a.timelineStart / safeTotalDur) * 100}%`,
                width: `${Math.max(4, (Math.max(0.4, audioClipTimelineDuration(a)) / safeTotalDur) * 100)}%`,
              }}
              className="absolute inset-y-0 rounded-full bg-[#818CF8]"
            />
          ))}
        </div>

        {/* Overview Playhead Needle (edge-clamped so 0% and 100% stay crisp inside overflow-hidden) */}
        <div
          style={{left: `clamp(1px, ${playheadPct.toFixed(4)}%, calc(100% - 1px))`}}
          className="pointer-events-none absolute inset-y-0 w-[1.5px] -translate-x-1/2 bg-[#F43F5E] shadow-[0_0_6px_rgba(244,63,94,0.85)]"
        />
      </div>

      {/* Minimalist Matte Transport Bar — Safe 360px-412px Fit & Compact Landscape Mode */}
      {(() => {
        const showTransportHours = safeTotalDur >= 3600 || playhead >= 3600;
        const formatCompactHourTimecode = (sec: number): string => {
          const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
          const totalSec = Math.floor(safe);
          const h = Math.floor(totalSec / 3600);
          const m = Math.floor((totalSec % 3600) / 60);
          const s = totalSec % 60;
          const pad = (n: number) => String(n).padStart(2, '0');
          return `${h}:${pad(m)}:${pad(s)}`;
        };
        const fullPlayheadTc = formatSmpteTimecode(playhead, project.fps);
        const fullTotalTc = formatSmpteTimecode(safeTotalDur, project.fps);
        const transportBtnSizeClass = isCompactLandscape
          ? 'aspect-square h-[min(28px,var(--ve-tr-btn-w,28px))] w-[min(28px,var(--ve-tr-btn-w,28px))]'
          : "relative aspect-square h-[var(--ve-tr-btn-w,30px)] w-[var(--ve-tr-btn-w,30px)] sm:h-[var(--ve-btn-size,36px)] sm:w-[var(--ve-btn-size,36px)] sm:rounded-xl after:absolute after:-inset-1 after:content-['']";
        const transportIconSizeClass = isCompactLandscape
          ? 'h-3.5 w-3.5'
          : 'h-3.5 w-3.5 min-[390px]:h-4 min-[390px]:w-4';

        return (
          <div
            className={`no-scrollbar relative z-30 flex w-full min-w-0 max-w-full shrink-0 flex-nowrap items-center justify-between gap-[2px] overflow-hidden bg-[#09090B] sm:overflow-visible ${
              isCompactLandscape
                ? 'border-y border-white/[0.08] px-1 py-[2px]'
                : isPortraitMode && !isFullscreenPreview
                  ? isInspectorOpen && !isExpandedWheelMode
                    ? 'border-y border-white/[0.08] px-1 py-[3px] sm:gap-1.5 sm:px-2'
                    : 'border-t border-white/[0.08] px-1 py-[3px] sm:gap-1.5 sm:px-2'
                  : 'border-y border-white/[0.08] px-1 py-[3px] sm:gap-1.5 sm:px-2'
            }`}
          >
            <div className="flex shrink-0 items-center gap-[2px] sm:gap-1">
              <StudioTooltipBtn
                tooltip={isPlaying ? tr('Duraklat', 'Pause') : tr('Oynat', 'Play')}
                align="left"
                onClick={onTogglePlay}
                className={`flex shrink-0 items-center justify-center rounded-lg border border-white/[0.12] bg-[#16161A] text-white transition-colors hover:bg-white/[0.14] active:scale-95 ${transportBtnSizeClass}`}
              >
                {isPlaying ? (
                  <Pause className={`${transportIconSizeClass} fill-current`} />
                ) : (
                  <Play className={`${transportIconSizeClass} translate-x-[1px] fill-current`} />
                )}
              </StudioTooltipBtn>

              <StudioTooltipBtn
                tooltip={tr('1 Kare Geri', 'Step Back 1 Frame')}
                onClick={() => onStepFrame(-1)}
                className={`flex items-center justify-center rounded-lg text-white/70 transition-colors hover:bg-white/[0.06] hover:text-white ${transportBtnSizeClass}`}
              >
                <ChevronLeft className={transportIconSizeClass} />
              </StudioTooltipBtn>

              <StudioTooltipBtn
                tooltip={tr('1 Kare İleri', 'Step Forward 1 Frame')}
                onClick={() => onStepFrame(1)}
                className={`flex items-center justify-center rounded-lg text-white/70 transition-colors hover:bg-white/[0.06] hover:text-white ${transportBtnSizeClass}`}
              >
                <ChevronRight className={transportIconSizeClass} />
              </StudioTooltipBtn>
            </div>

            {/* Center: Crisp Tabular Timecode (compact H:MM:SS on narrow screens when >= 1h, never truncated) */}
            <div
              title={`${fullPlayheadTc} / ${fullTotalTc}`}
              className={`font-mono-num flex shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-white/[0.1] bg-[#141418] px-2.5 py-1 font-bold tracking-tight min-[390px]:gap-1.5 min-[390px]:px-3.5 sm:gap-1.5 sm:rounded-xl sm:px-4 sm:py-1.5 ${
                isCompactLandscape
                  ? 'py-0.5 text-[10.5px]'
                  : 'text-[10.5px] min-[390px]:text-[11.5px] sm:text-[13px]'
              }`}
            >
              {showTransportHours ? (
                <>
                  <span className="shrink-0 text-white sm:hidden">
                    {formatCompactHourTimecode(playhead)}
                  </span>
                  <span className="hidden text-white sm:inline">{fullPlayheadTc}</span>
                  <span className="shrink-0 text-white/40">/</span>
                  <span
                    className={`shrink-0 font-medium text-white/65 sm:hidden ${
                      isCompactLandscape ? 'text-[10px]' : 'text-[10px] min-[390px]:text-[11px]'
                    }`}
                  >
                    {formatCompactHourTimecode(safeTotalDur)}
                  </span>
                  <span className="hidden font-medium text-white/65 sm:inline sm:text-xs">
                    {fullTotalTc}
                  </span>
                </>
              ) : (
                <>
                  <span className="shrink-0 text-white">{fullPlayheadTc}</span>
                  <span className="shrink-0 text-white/40">/</span>
                  <span
                    className={`shrink-0 font-medium text-white/65 ${
                      isCompactLandscape ? 'text-[10px]' : 'text-[10px] min-[390px]:text-[11px] sm:text-xs'
                    }`}
                  >
                    {fullTotalTc}
                  </span>
                </>
              )}
            </div>

            {/* Right: Undo/Redo + Keyframe Diamond + Mute + Snapshot */}
            <div className="flex shrink-0 items-center gap-[2px] sm:gap-1">
              <StudioTooltipBtn
                tooltip={tr('Geri Al', 'Undo')}
                onClick={onUndo}
                disabled={!canUndo}
                className={`flex items-center justify-center rounded-lg text-white/70 transition-colors hover:bg-white/[0.06] hover:text-white disabled:opacity-25 ${transportBtnSizeClass}`}
              >
                <Undo2 className={transportIconSizeClass} />
              </StudioTooltipBtn>

              <StudioTooltipBtn
                tooltip={tr('İleri Al', 'Redo')}
                onClick={onRedo}
                disabled={!canRedo}
                className={`flex items-center justify-center rounded-lg text-white/70 transition-colors hover:bg-white/[0.06] hover:text-white disabled:opacity-25 ${transportBtnSizeClass}`}
              >
                <Redo2 className={transportIconSizeClass} />
              </StudioTooltipBtn>

              <StudioTooltipBtn
                tooltip={
                  hasKeyframeAtPlayhead
                    ? tr('Bu Kareden Keyframe Kaldır', 'Remove Keyframe at Playhead')
                    : tr('Bu Kareye Keyframe Ekle (◆)', 'Add Keyframe at Playhead (◆)')
                }
                onClick={onQuickToggleKeyframe}
                className={`flex items-center justify-center rounded-lg transition-colors ${transportBtnSizeClass} ${
                  hasKeyframeAtPlayhead
                    ? 'bg-[#F43F5E]/20 text-[#FB7185]'
                    : 'text-white/70 hover:bg-white/[0.06] hover:text-[#FB7185]'
                }`}
              >
                <Diamond
                  className={`${transportIconSizeClass} ${hasKeyframeAtPlayhead ? 'fill-current' : ''}`}
                />
              </StudioTooltipBtn>

              <StudioTooltipBtn
                tooltip={project.masterMuted ? tr('Sesi Aç', 'Unmute') : tr('Sesi Kapat', 'Mute')}
                onClick={onToggleMute}
                className={`${showMobileMuteBtn ? 'flex' : 'hidden sm:flex'} items-center justify-center rounded-lg transition-colors ${transportBtnSizeClass} ${
                  project.masterMuted
                    ? 'text-rose-400'
                    : 'text-white/70 hover:bg-white/[0.06] hover:text-white'
                }`}
              >
                {project.masterMuted ? (
                  <VolumeX className={transportIconSizeClass} />
                ) : (
                  <Volume2 className={transportIconSizeClass} />
                )}
              </StudioTooltipBtn>

              <StudioTooltipBtn
                tooltip={tr('Kare Yakala (Fotoğraf)', 'Capture Frame Snapshot')}
                align="right"
                onClick={onCaptureSnapshot}
                className={`flex items-center justify-center rounded-lg text-white/70 transition-colors hover:bg-white/[0.06] hover:text-white ${transportBtnSizeClass}`}
              >
                <Camera className={transportIconSizeClass} />
              </StudioTooltipBtn>
            </div>
          </div>
        );
      })()}

      {/* Sleek Integrated Monitor Height Handle in Portrait Mode (Timeline view) */}
      {isPortraitMode &&
        !isFullscreenPreview &&
        !(isInspectorOpen && !isExpandedWheelMode) &&
        (() => {
          const showArmadilloPill =
            expArmadilloReel && (armadilloFoldProgress > 0.015 || isExpandedWheelMode);
          const showFloorLockBtn =
            (showFloorLock || floorLockUnlocked) && Boolean(onUnlockPreviewFloor);
          const hasInlineControls = showArmadilloPill || showFloorLockBtn;

          return (
            <div
              onPointerDown={onStartPreviewResize}
              onDoubleClick={onCyclePreviewHeight}
              title={
                expArmadilloReel
                  ? tr(
                      'Aşağı sürükleyerek alt çubuğu çarka katlayın, yukarı çekerek geri açın',
                      'Drag down to roll bottom dock into Cinema Wheel, drag up to unfold'
                    )
                  : tr('Önizleme yüksekliğini ayarlamak için sürükleyin', 'Drag to resize preview height')
              }
              className={`group relative z-20 flex shrink-0 cursor-ns-resize touch-none select-none items-center justify-center gap-2 border-b border-white/[0.08] px-2 transition-[height,background-color] duration-150 after:absolute after:-top-3.5 after:bottom-0 after:inset-x-4 after:content-[''] ${
                hasInlineControls ? 'h-9' : 'h-3.5'
              } ${
                floorLockUnlocked
                  ? 'bg-[#10B981]/12 hover:bg-[#10B981]/18'
                  : showArmadilloPill
                    ? 'bg-[#F43F5E]/10 hover:bg-[#F43F5E]/16'
                    : 'bg-[#0D0D10] hover:bg-white/[0.04]'
              }`}
            >
              <span
                className={`h-[2.5px] rounded-full transition-all duration-150 ${
                  floorLockUnlocked
                    ? 'w-9 bg-[#34D399]'
                    : showArmadilloPill || isResizingPreview
                      ? 'w-11 bg-[#F43F5E]'
                      : 'w-7 bg-[#FB7185]/40 group-hover:w-10 group-hover:bg-[#FB7185]'
                }`}
              />
              {showArmadilloPill && (
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onCyclePreviewHeight();
                  }}
                  className="relative z-10 inline-flex h-[26px] items-center rounded-md border border-[#F43F5E]/35 bg-[#F43F5E]/12 px-2 text-[10px] font-bold tracking-wide text-[#FB7185] transition-colors hover:bg-[#F43F5E]/22"
                >
                  {isExpandedWheelMode
                    ? tr('Sinema Çarkı · Geri aç', 'Cinema Wheel · Unroll')
                    : isUnfoldingArmadillo
                      ? tr('Çubuk açılıyor…', 'Unrolling dock…')
                      : tr('Çarka yuvarlanıyor…', 'Rolling into wheel…')}
                </button>
              )}
              {showFloorLockBtn && onUnlockPreviewFloor && (
                <button
                  key={`floor-lock-${floorLockUnlocked ? 'open' : `${floorLockBumpTick}-${holdCancelBumpTick}`}`}
                  type="button"
                  onContextMenu={(e) => e.preventDefault()}
                  onPointerDown={handleFloorLockPointerDown}
                  onClick={(e) => e.stopPropagation()}
                  title={
                    floorLockUnlocked
                      ? tr(
                          'Aşağı kaydırma açık · Tekrar kilitlemek için dokun',
                          'Downward drag unlocked · Tap to re-lock'
                        )
                      : tr(
                          'Tam aşağı kaydırmayı açmak için 0.5 sn basılı tut',
                          'Press and hold 0.5s to unlock full downward drag'
                        )
                  }
                  aria-label={
                    floorLockUnlocked
                      ? tr('Aşağı kaydırma açık', 'Downward drag unlocked')
                      : tr('Kilidi açmak için 0.5 saniye basılı tut', 'Hold 0.5s to unlock downward drag')
                  }
                  className={`relative z-10 ml-0.5 inline-flex h-[28px] min-w-[32px] shrink-0 touch-none items-center justify-center gap-1 overflow-hidden rounded-lg border px-2 text-[10px] font-extrabold leading-snug transition-colors ${
                    floorLockUnlocked
                      ? 'border-[#34D399]/65 bg-[#10B981]/24 text-[#6EE7B7] shadow-[0_0_10px_rgba(16,185,129,0.35)]'
                      : isHoldingFloorLock
                        ? 'scale-[1.04] border-[#34D399]/75 bg-[#10B981]/14 text-white shadow-[0_0_10px_rgba(16,185,129,0.28)]'
                        : `border-[#FB7185]/35 bg-[#191116]/95 text-white/90 hover:border-[#FB7185]/65 hover:bg-[#F43F5E]/20 hover:text-white ${
                            floorLockBumpTick > 0 || holdCancelBumpTick > 0 ? 'morph-floor-lock-bump' : ''
                          }`
                  }`}
                >
                  {isHoldingFloorLock && !floorLockUnlocked && (
                    <>
                      <span
                        aria-hidden="true"
                        className="morph-floor-hold-bar pointer-events-none absolute inset-0 bg-[#10B981]/32"
                      />
                      <span
                        aria-hidden="true"
                        className="morph-floor-hold-bar pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[#34D399]"
                      />
                    </>
                  )}
                  {floorLockUnlocked ? (
                    <>
                      <FloorStopLockIcon unlocked className="relative z-10 h-[18px] w-[18px] shrink-0" />
                      <span className="relative z-10">{tr('Açık', 'Open')}</span>
                    </>
                  ) : (
                    <FloorStopLockIcon className="relative z-10 h-[18px] w-[18px] shrink-0" />
                  )}
                </button>
              )}
              {floorLockHint && (
                <div
                  role="status"
                  aria-live="polite"
                  className={`pointer-events-none absolute bottom-[calc(100%+6px)] left-1/2 z-50 flex w-max max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10.5px] font-bold leading-snug shadow-[0_10px_28px_rgba(0,0,0,0.75)] backdrop-blur-md ${
                    floorLockHint.tone === 'open'
                      ? 'border-[#34D399]/55 bg-[#0A201A]/95 text-[#A7F3D0]'
                      : floorLockHint.tone === 'warn'
                        ? 'border-[#FB7185]/55 bg-[#200E15]/95 text-[#FFE4E6]'
                        : 'border-white/20 bg-[#141418]/95 text-white/90'
                  }`}
                >
                  <FloorStopLockIcon
                    unlocked={floorLockHint.tone === 'open'}
                    className="h-4 w-4 shrink-0"
                  />
                  <span className="break-normal text-center">{floorLockHint.text}</span>
                </div>
              )}
            </div>
          );
        })()}
    </div>
  );
};

function parseHexColorRgb(hex: string): [number, number, number] {
  const clean = (hex || '#00FF00').replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return [Number.isFinite(r) ? r : 0, Number.isFinite(g) ? g : 255, Number.isFinite(b) ? b : 0];
  }
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [Number.isFinite(r) ? r : 0, Number.isFinite(g) ? g : 255, Number.isFinite(b) ? b : 0];
}

interface ChromaKeyCanvasOverlayProps {
  videoElRef: React.RefObject<HTMLVideoElement | null>;
  enabled: boolean;
  keyColorHex: string;
  similarity: number;
  isPlaying: boolean;
  playhead: number;
  className?: string;
  style?: React.CSSProperties;
}

const ChromaKeyCanvasOverlay: React.FC<ChromaKeyCanvasOverlayProps> = ({
  videoElRef,
  enabled,
  keyColorHex,
  similarity,
  isPlaying,
  playhead,
  className,
  style,
}) => {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const renderFrameRef = React.useRef<(() => void) | null>(null);

  React.useEffect(() => {
    if (!enabled) {
      renderFrameRef.current = null;
      return;
    }
    let cancelled = false;
    let rafId = 0;
    const [kr, kg, kb] = parseHexColorRgb(keyColorHex);
    const simNorm = Math.min(0.6, Math.max(0.05, (Number(similarity) || 25) / 100));
    const blendSpan = 0.1;
    const maxDist = 441.67295593;

    const renderFrame = () => {
      const video = videoElRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2 || video.videoWidth < 2 || video.videoHeight < 2) {
        return;
      }
      const maxEdge = 320;
      const scale = Math.min(1, maxEdge / Math.max(video.videoWidth, video.videoHeight));
      const tw = Math.max(2, Math.round(video.videoWidth * scale));
      const th = Math.max(2, Math.round(video.videoHeight * scale));
      if (canvas.width !== tw || canvas.height !== th) {
        canvas.width = tw;
        canvas.height = th;
      }
      const ctx = canvas.getContext('2d', {willReadFrequently: true});
      if (!ctx) return;
      try {
        ctx.drawImage(video, 0, 0, tw, th);
        const frame = ctx.getImageData(0, 0, tw, th);
        const data = frame.data;
        for (let i = 0; i < data.length; i += 4) {
          const dr = data[i] - kr;
          const dg = data[i + 1] - kg;
          const db = data[i + 2] - kb;
          const distNorm = Math.sqrt(dr * dr + dg * dg + db * db) / maxDist;
          if (distNorm <= simNorm) {
            data[i + 3] = 0;
          } else if (distNorm < simNorm + blendSpan) {
            const factor = (distNorm - simNorm) / blendSpan;
            data[i + 3] = Math.round(data[i + 3] * factor);
          }
        }
        ctx.putImageData(frame, 0, 0);
      } catch {
        // Ignore cross-origin tainted frame
      }
    };

    renderFrameRef.current = renderFrame;
    renderFrame();
    if (isPlaying) {
      let lastDrawTs = 0;
      let lastDrawnTime = -1;
      const tick = (now: number) => {
        if (cancelled) return;
        const vidEl = videoElRef.current;
        if (
          now - lastDrawTs >= 48 &&
          vidEl &&
          !vidEl.paused &&
          Math.abs(vidEl.currentTime - lastDrawnTime) > 0.005
        ) {
          lastDrawTs = now;
          lastDrawnTime = vidEl.currentTime;
          renderFrame();
        }
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    }

    const vid = videoElRef.current;
    const onSeeked = () => renderFrame();
    vid?.addEventListener('seeked', onSeeked);
    vid?.addEventListener('loadeddata', onSeeked);
    return () => {
      cancelled = true;
      renderFrameRef.current = null;
      if (rafId) cancelAnimationFrame(rafId);
      vid?.removeEventListener('seeked', onSeeked);
      vid?.removeEventListener('loadeddata', onSeeked);
    };
  }, [enabled, keyColorHex, similarity, isPlaying, videoElRef]);

  React.useEffect(() => {
    if (!enabled || isPlaying) return;
    renderFrameRef.current?.();
  }, [enabled, isPlaying, playhead]);

  return <canvas ref={canvasRef} style={style} className={className} />;
};

interface PipLayerVideoProps {
  pipClip: TimelineVideoClip;
  src: string;
  isPrimaryPip: boolean;
  primaryRef: React.RefObject<HTMLVideoElement | null>;
  isSelected: boolean;
  zOrder: number;
  playhead: number;
  isPlaying: boolean;
  masterMuted: boolean;
  masterVolume: number;
  a1Visible: boolean;
  a2Visible: boolean;
  audioDsp?: AudioMasterDspSettings;
  chromaKeyEnabled?: boolean;
  chromaKeyColor?: string;
  chromaKeySimilarity?: number;
  onStartPipDrag: (e: React.PointerEvent, clipId: string) => void;
}

const PipLayerVideo: React.FC<PipLayerVideoProps> = ({
  pipClip,
  src,
  isPrimaryPip,
  primaryRef,
  isSelected,
  zOrder,
  playhead,
  isPlaying,
  masterMuted,
  masterVolume,
  a1Visible,
  a2Visible,
  audioDsp,
  chromaKeyEnabled = false,
  chromaKeyColor = '#00FF00',
  chromaKeySimilarity = 25,
  onStartPipDrag,
}) => {
  const localRef = React.useRef<HTMLVideoElement | null>(null);
  const rect = pipClip.pipRect ?? DEFAULT_PIP_RECT;

  React.useEffect(() => {
    const el = localRef.current;
    if (!el) return;
    if (isPrimaryPip && primaryRef) {
      primaryRef.current = el;
    }
    return () => {
      if (isPrimaryPip && primaryRef && primaryRef.current === el) {
        primaryRef.current = null;
      }
    };
  }, [isPrimaryPip, primaryRef]);

  React.useEffect(() => {
    const el = localRef.current;
    if (!el) return;
    applyLiveAudioDsp(el, audioDsp);
  }, [audioDsp, src]);

  const playheadRef = React.useRef(playhead);
  playheadRef.current = playhead;

  React.useEffect(() => {
    const el = localRef.current;
    if (!el) return;
    if (!isPlaying || !pipClip.reversed || pipClip.isFreezeFrame) return;

    const startPlayhead = playheadRef.current;
    const startTs = performance.now();
    let lastSeekTs = 0;
    let rafId = 0;

    const stepReverse = (now: number) => {
      const elapsedSec = Math.max(0, (now - startTs) / 1000);
      const virtualPlayhead = startPlayhead + elapsedSec;
      const localOffset = Math.max(0, virtualPlayhead - pipClip.timelineStart);
      const targetSrcTime = Math.max(
        pipClip.sourceStart,
        pipClip.sourceEnd - timelineOffsetToSourceOffset(pipClip, localOffset)
      );
      if (now - lastSeekTs >= 33 && Math.abs(el.currentTime - targetSrcTime) > 0.035) {
        lastSeekTs = now;
        try {
          el.currentTime = targetSrcTime;
        } catch {
          // Ignore seek errors while loading
        }
      }
      if (virtualPlayhead <= pipClip.timelineStart + clipTimelineDuration(pipClip)) {
        rafId = requestAnimationFrame(stepReverse);
      }
    };

    rafId = requestAnimationFrame(stepReverse);
    return () => cancelAnimationFrame(rafId);
  }, [
    isPlaying,
    pipClip.reversed,
    pipClip.isFreezeFrame,
    pipClip.timelineStart,
    pipClip.sourceStart,
    pipClip.sourceEnd,
    pipClip.speed,
  ]);

  React.useEffect(() => {
    const el = localRef.current;
    if (!el) return;
    const localOffset = Math.max(0, playhead - pipClip.timelineStart);
    const clipDur = Math.max(0.1, clipTimelineDuration(pipClip));
    const srcOff = timelineOffsetToSourceOffset(pipClip, localOffset);
    const spd = sampleClipSpeedAtProgress(pipClip, Math.min(1, Math.max(0, localOffset / clipDur)));
    const targetSrcTime = pipClip.isFreezeFrame
      ? pipClip.sourceStart
      : pipClip.reversed
        ? Math.max(pipClip.sourceStart, pipClip.sourceEnd - srcOff)
        : Math.min(pipClip.sourceEnd, pipClip.sourceStart + srcOff);

    let fadeGain = 1;
    if (pipClip.fadeInSec > 0.01 && localOffset < pipClip.fadeInSec) {
      fadeGain = Math.min(fadeGain, Math.max(0, localOffset / pipClip.fadeInSec));
    }
    const remSec = Math.max(0, clipDur - localOffset);
    if (pipClip.fadeOutSec > 0.01 && remSec < pipClip.fadeOutSec) {
      fadeGain = Math.min(fadeGain, Math.max(0, remSec / pipClip.fadeOutSec));
    }

    const audioRow = getClipAudioTrackRow(pipClip);
    const rowVisible = audioRow === 0 ? a1Visible : a2Visible;
    const envVol = interpolateAudioVolume(pipClip.audioVolumeKeyframes, localOffset, pipClip.volume);
    const effVol = Math.min(
      1,
      Math.max(0, (masterVolume / 100) * (envVol / 100) * fadeGain)
    );
    const effMuted =
      masterMuted ||
      !rowVisible ||
      pipClip.muted ||
      pipClip.audioDetached ||
      pipClip.isFreezeFrame ||
      effVol <= 0.005;
    el.muted = effMuted;
    el.volume = effVol;
    el.playbackRate = spd;

    if (Math.abs(el.currentTime - targetSrcTime) > (pipClip.reversed ? 0.04 : 0.22)) {
      try {
        el.currentTime = targetSrcTime;
      } catch {
        // Ignore seek before metadata ready
      }
    }

    if (isPlaying && !pipClip.isFreezeFrame && !pipClip.reversed) {
      if (el.paused) void el.play().catch(() => {});
    } else if (!el.paused) {
      el.pause();
    }
  }, [
    pipClip,
    isPrimaryPip,
    primaryRef,
    playhead,
    isPlaying,
    masterMuted,
    masterVolume,
    a1Visible,
    a2Visible,
  ]);

  // Visual fadeIn/fadeOut multiplier — previously PiP fades only affected
  // audio in preview while export faded the picture as well.
  const pipLocalOffset = Math.max(0, playhead - pipClip.timelineStart);
  const pipClipDur = Math.max(0.1, clipTimelineDuration(pipClip));
  let visualFadeMult = 1;
  if (pipClip.fadeInSec > 0.01 && pipLocalOffset < pipClip.fadeInSec) {
    visualFadeMult *= Math.min(1, Math.max(0, pipLocalOffset / pipClip.fadeInSec));
  }
  if (pipClip.fadeOutSec > 0.01 && pipLocalOffset > pipClipDur - pipClip.fadeOutSec) {
    visualFadeMult *= Math.min(
      1,
      Math.max(0, (pipClipDur - pipLocalOffset) / pipClip.fadeOutSec)
    );
  }

  // Evaluate keyframes & CapCut clip animations on PiP layer (VE-02, VE-04, VE-05)
  const pipKf = interpolateClipKeyframes(pipClip, playhead, 1, pipClip.opacity ?? 100);
  const pipAnim = evaluateClipAnimation(pipClip, playhead);
  const pipMaskStyle = buildCssMaskStyle(pipClip.mask);
  const pipTransformParts: string[] = [];
  if (pipKf.hasKeyframes) {
    if (Math.abs(pipKf.rotation) > 0.1) {
      pipTransformParts.push(`rotate(${pipKf.rotation.toFixed(1)}deg)`);
    }
    if (Math.abs(pipKf.zoom - 1) > 0.005) {
      pipTransformParts.push(`scale(${pipKf.zoom.toFixed(3)})`);
    }
  }
  if (pipClip.rotateDeg) {
    pipTransformParts.push(`rotate(${pipClip.rotateDeg}deg)`);
  }
  if (pipClip.flipH) pipTransformParts.push('scaleX(-1)');
  if (pipClip.flipV) pipTransformParts.push('scaleY(-1)');
  if (pipAnim.isActive) {
    if (Math.abs(pipAnim.extraRotateXDeg) > 0.05 || Math.abs(pipAnim.extraRotateYDeg) > 0.05) {
      pipTransformParts.push('perspective(800px)');
      if (Math.abs(pipAnim.extraRotateXDeg) > 0.05) {
        pipTransformParts.push(`rotateX(${pipAnim.extraRotateXDeg.toFixed(1)}deg)`);
      }
      if (Math.abs(pipAnim.extraRotateYDeg) > 0.05) {
        pipTransformParts.push(`rotateY(${pipAnim.extraRotateYDeg.toFixed(1)}deg)`);
      }
    }
    if (
      Math.abs(pipAnim.extraTranslateXPct) > 0.05 ||
      Math.abs(pipAnim.extraTranslateYPct) > 0.05
    ) {
      pipTransformParts.push(
        `translate(${pipAnim.extraTranslateXPct.toFixed(1)}%, ${pipAnim.extraTranslateYPct.toFixed(1)}%)`
      );
    }
    if (Math.abs(pipAnim.extraRotateDeg) > 0.05) {
      pipTransformParts.push(`rotate(${pipAnim.extraRotateDeg.toFixed(1)}deg)`);
    }
    if (Math.abs(pipAnim.extraSkewXDeg) > 0.05) {
      pipTransformParts.push(`skewX(${pipAnim.extraSkewXDeg.toFixed(1)}deg)`);
    }
    const psx = pipAnim.extraScale * pipAnim.extraScaleX;
    const psy = pipAnim.extraScale * pipAnim.extraScaleY;
    if (Math.abs(psx - 1) > 0.002 || Math.abs(psy - 1) > 0.002) {
      pipTransformParts.push(`scale(${psx.toFixed(3)}, ${psy.toFixed(3)})`);
    }
  }
  const pipClipPath = pipAnim.clipPathInset
    ? `inset(${pipAnim.clipPathInset.top.toFixed(1)}% ${pipAnim.clipPathInset.right.toFixed(1)}% ${pipAnim.clipPathInset.bottom.toFixed(1)}% ${pipAnim.clipPathInset.left.toFixed(1)}%)`
    : pipMaskStyle.clipPath;
  const pipFilterParts: string[] = [];
  const pipColorCss = buildClipColorCssFilter(pipClip.colorGrading, pipClip.colorFilter);
  if (pipColorCss) pipFilterParts.push(pipColorCss);
  if (pipAnim.extraBlurPx > 0.15) pipFilterParts.push(`blur(${pipAnim.extraBlurPx.toFixed(1)}px)`);
  if (Math.abs(pipAnim.extraBrightness - 1) > 0.02) {
    pipFilterParts.push(`brightness(${pipAnim.extraBrightness.toFixed(2)})`);
  }
  const pipBaseOpacity = pipKf.hasKeyframes ? pipKf.opacity : pipClip.opacity;

  return (
    <div
      onPointerDown={(e) => onStartPipDrag(e, pipClip.id)}
      style={{
        left: `${rect.x * 100 + (pipKf.hasKeyframes ? pipKf.posX : 0)}%`,
        top: `${rect.y * 100 + (pipKf.hasKeyframes ? pipKf.posY : 0)}%`,
        width: `${rect.w * 100}%`,
        height: `${rect.h * 100}%`,
        opacity: Math.max(0, (pipBaseOpacity / 100) * visualFadeMult * pipAnim.opacityMultiplier),
        transform: pipTransformParts.length > 0 ? pipTransformParts.join(' ') : undefined,
        clipPath: pipClipPath,
        maskImage: pipMaskStyle.maskImage,
        WebkitMaskImage: pipMaskStyle.WebkitMaskImage,
        mixBlendMode: mapBlendModeCss(pipClip.blendMode),
        filter: pipFilterParts.length > 0 ? pipFilterParts.join(' ') : undefined,
        zIndex: zOrder,
      }}
      className={`absolute cursor-move overflow-hidden rounded-md touch-none ${
        chromaKeyEnabled ? 'bg-transparent' : 'bg-black shadow-2xl'
      } ${
        isSelected ? 'ring-2 ring-[#A855F7]' : chromaKeyEnabled ? 'ring-1 ring-emerald-400/45' : 'ring-1 ring-[#A855F7]/45'
      }`}
    >
      <video
        ref={localRef}
        src={src}
        playsInline
        preload="metadata"
        poster={TRANSPARENT_POSTER}
        className={`morph-nle-video pointer-events-none h-full w-full object-cover ${
          chromaKeyEnabled ? 'opacity-0' : ''
        }`}
      />
      {(pipAnim.blindSlats ?? 0) > 0.02 && (
        <div
          aria-hidden="true"
          style={{
            backgroundImage: `repeating-linear-gradient(0deg, rgba(0,0,0,0.96) 0%, rgba(0,0,0,0.96) ${(
              Math.min(1, pipAnim.blindSlats!) * 12.5
            ).toFixed(1)}%, transparent ${(
              Math.min(1, pipAnim.blindSlats!) * 12.5
            ).toFixed(1)}%, transparent 12.5%)`,
          }}
          className="pointer-events-none absolute inset-0 z-[5]"
        />
      )}
      {chromaKeyEnabled && (
        <ChromaKeyCanvasOverlay
          videoElRef={localRef}
          enabled={chromaKeyEnabled}
          keyColorHex={chromaKeyColor}
          similarity={chromaKeySimilarity}
          isPlaying={isPlaying}
          playhead={playhead}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        />
      )}
    </div>
  );
};
