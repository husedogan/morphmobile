import React, {Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowUp,
  ArrowUpDown,
  AudioLines,
  Bookmark,
  BookmarkPlus,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Columns2,
  Copy,
  Crop,
  Crosshair,
  Diamond,
  Download,
  FilePlus2,
  Film,
  FlipHorizontal,
  FlipVertical,
  Gauge,
  Grid,
  Image as ImageIcon,
  Layers,
  Magnet,
  Maximize2,
  Mic,
  Minus,
  Move,
  Music,
  Palette,
  PanelBottomOpen,
  PanelLeftOpen,
  PanelRightOpen,
  PictureInPicture2,
  Plus,
  RotateCcw,
  RotateCw,
  Save,
  Scissors,
  Search,
  Sliders,
  SlidersHorizontal,
  Smartphone,
  Snowflake,
  Sparkles,
  Stamp,
  Trash2,
  Type,
  Upload,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {Capacitor, SystemBars, SystemBarsStyle, SystemBarType} from '@capacitor/core';
import nleSampleImg from '../assets/images/nle_filter_reference_1795084645929.jpg';
import {Lang} from '../data/i18n';
import {
  DEFAULT_VE_SIZING,
  DeviceOptimalVeSizingResult,
  ExpLauncherLabelMode,
  ExpLauncherStyle,
  ExpLauncherTextSize,
  ExpTimelineAudioLayoutMode,
  ExpTimelineWaveformStyle,
  normalizeExpTimelineAudioLayoutMode,
  PickedFile,
  VE_SIZING_BOUNDS,
  VE_SIZING_PRESETS,
  VideoEditorSizingPrefs,
  WheelSidePref,
  computeDeviceOptimalVeSizing,
  formatBytes,
  resolveEffectiveVideoEditorSizing,
} from '../data/models';
import {
  EXP_LAUNCHER_STYLES,
  ExperimentalToolLauncher,
  LauncherCategoryNode,
  resolveLauncherLabelPrefs,
} from './ExperimentalToolLauncher';
import {MorphTabBar, MorphTabItem} from './MorphTabBar';
import {isNativeApp, saveOrDownloadBlob} from '../engine/nativeBridge';
import {CAPTION_FONTS, resolveCaptionFont} from '../engine/textFonts';
import {applyScreenOrientationPref} from '../engine/morphEnginesBridge';
import {loadPrefs, savePrefs} from '../engine/libraryDb';
import {
  AspectRatioPreset,
  ClipAnimComboPreset,
  ClipAnimInPreset,
  ClipAnimOutPreset,
  ClipBlendMode,
  ClipMaskShape,
  ClipTransitionType,
  ColorFilterPreset,
  ColorGradingSettings,
  DEFAULT_AUDIO_DSP,
  DEFAULT_PIP_RECT,
  DEFAULT_WATERMARK,
  ExportCodec,
  ExportFormat,
  ExportQualityCrf,
  ExportResolution,
  FitFillMode,
  KEYFRAME_BEZIER_PRESETS,
  KeyframeEasingType,
  NleProjectState,
  ProjectFps,
  SavedNleProjectSummary,
  ShapeLayerType,
  TextAnimationPreset,
  TimelineAudioClip,
  TimelineMarker,
  TimelineShapeClip,
  TimelineTextClip,
  TimelineVideoClip,
  VideoSpeedRampPreset,
  WatermarkSettings,
  audioClipTimelineDuration,
  buildPipKeyframesFromTrack,
  shiftMotionKeyframes,
  autoCutSilenceIntervals,
  clipTimelineDuration,
  clipTimelineEnd,
  computeAttachedAudioRowMap,
  TimelineFxClip,
  VideoVisualFxPreset,
  addFxClipToTimeline,
  computeTotalTimelineDuration,
  createAdjustmentLayerClip,
  createAppendedVideoClip,
  createInitialNleProject,
  deleteClipKeepGap,
  deleteClipRipple,
  deleteFxClipFromTimeline,
  duplicateAudioClip,
  duplicateFxClipOnTimeline,
  duplicateTextClip,
  duplicateVideoClip,
  estimateOutputFileSizeBytes,
  exportProjectToEdl,
  exportProjectToOtioJson,
  findAvailableAudioRow,
  findAvailableTextRow,
  findAllOverlayVideoClipsAtTime,
  findMainVideoClipAtTime,
  findOverlayVideoClipAtTime,
  findVideoClipAtTime,
  formatSecondsShort,
  formatSmpteTimecode,
  formatYouTubeChapters,
  getAttachedV1AudioIntervals,
  getClipAudioTrackRow,
  getClipMediaId,
  getClipTrackIndex,
  insertFreezeFrameAtPlayhead,
  interpolateAudioVolume,
  isClipPipOverlay,
  loadSavedNleProjects,
  migrateLegacyVisualFxToClips,
  moveAudioClipOnTimeline,
  moveFxClipOnTimeline,
  moveTextClipOnTimeline,
  mapTimelineAfterRemovals,
  moveVideoClip2D,
  parseSrtSubtitles,
  relabelTrackClips,
  reorderClipByStep,
  slideTouchingRowVideoClips,
  resolveEffectiveClipColor,
  sampleClipSpeedAtProgress,
  shiftFxClipsAfterRemovals,
  sourceOffsetToTimelineOffset,
  splitVideoClipsAtTimestamps,
  timelineOffsetToSourceOffset,
  resolveOutputDimensions,
  resolveMotionTrackTargetLayer,
  EXPORT_RESOLUTION_SHORT_EDGE,
  setVideoClipLayerMode,
  snapToFrame,
  splitAudioClipAtPlayhead,
  splitTextClipAtPlayhead,
  splitVideoClipAtPlayhead,
  timelineToSourceTime,
  toggleClipTrackLayer,
  trimAudioClipHandle,
  trimFxClipHandle,
  trimTextClipHandle,
  trimVideoClipHandle,
  updateFxClipProps,
} from '../engine/videoTimelineEngine';
import {
  PRIMARY_MEDIA_ID,
  ProjectMediaAssetMeta,
  clearSecondaryMediaBlobs,
  getMediaAssetBlob,
  getMediaAssetUrl,
  probeVideoAssetMetadata,
  registerMediaAssetBlob,
} from '../engine/mediaLibraryEngine';
import {
  FilmstripSourceDescriptor,
  clearFilmstripCache,
  setFilmstripDecodingPaused,
} from '../engine/filmstripEngine';
import {
  clearAudioClipBlobs,
  cloneAudioClipBlob,
  detectAudioSilences,
  extractRealAudioWaveformProgressive,
  getAudioClipBlob,
  registerAudioClipBlob,
  removeAudioClipBlob,
} from '../engine/audioEngine';
import {decodeAudioBlob, detectAudioBeats} from '../engine/audioProOps';
import {detectVideoSceneAndBlackFrames} from '../engine/ffmpegOps';
import {applyLiveAudioDsp, resumeLiveAudioDspContext} from '../engine/liveAudioDsp';
import {interpolateClipKeyframes} from '../engine/keyframeEngine';
import {
  deleteNleProjectIdb,
  duplicateNleProjectIdb,
  exportMorphPackage,
  importMorphPackage,
  listNleProjectsIdb,
  loadNleProjectIdb,
  saveNleProjectIdb,
} from '../engine/projectStorage';
import {
  clearActiveNleDraft,
  loadActiveNleDraft,
  saveActiveNleDraft,
} from '../engine/sessionDraftDb';
import {
  VISUAL_FX_PRESETS,
  evaluateActiveFxStack,
  evaluateClipAnimation,
  evaluateClipTransition,
} from '../engine/previewEngine';
import {
  EvaluatedTextAnimStyle,
  evaluateTextAnimation,
} from '../engine/textAnimationEngine';
import {
  clearProxyCache,
  evaluateProxyRecommendation,
  generateProxyPreviewUrl,
  getCachedProxyUrl,
} from '../engine/proxyEngine';
import {
  CustomColorPreset,
  deleteCustomColorPreset,
  loadCustomColorPresets,
  parseCubeLutToGrading,
  saveCustomColorPreset,
} from '../engine/colorEngine';
import {RgbScopeCanvas} from './VideoEditor/RgbScopeCanvas';
import {ProjectsModal, SocialProjectTemplate} from './VideoEditor/ProjectsModal';
import {StudioHeader} from './VideoEditor/StudioHeader';
import {PreviewMonitor} from './VideoEditor/PreviewMonitor';
import {AutoCaptionPanel} from './VideoEditor/AutoCaptionPanel';
import {ClipAnimationFxPanel, FxInsertDurationMode} from './VideoEditor/ClipAnimationFxPanel';
import {
  CaptionDensityMode,
  CaptionStylePresetId,
  buildSubtitleTextClips,
  buildWordTimingsForClip,
  downloadAssFile,
  downloadSrtFile,
  downloadVttFile,
  extractMonoWavForTranscription,
  getCaptionStylePatch,
  parseAssSubtitles,
  requestAutoCaptions,
  requestTranslateCaptions,
} from '../engine/autoCaptionEngine';
import {
  ActiveDragLaneHint,
  MultiTrackTimeline,
  SelectedLayerType,
  TimelineDragMode,
} from './VideoEditor/MultiTrackTimeline';
import {StudioDock} from './VideoEditor/StudioDock';
import {FxClipSettingsSheet} from './VideoEditor/FxClipSettingsSheet';
import {ArmadilloReelDock} from './VideoEditor/ArmadilloReelDock';
import {WatermarkPanel} from './VideoEditor/WatermarkPanel';
import {
  StyleFxCardDragPayload,
  StyleFxMiniTimeline,
} from './VideoEditor/StyleFxMiniTimeline';
import {
  ClipQuickActionPopup,
  ExportConfirmPopup,
  MediaLayerQuickPopup,
  TransitionPickerPopup,
} from './VideoEditor/EditorPopups';

const LazyVideoExtrasDrawer = lazy(() =>
  import('./VideoExtrasDrawer').then((m) => ({default: m.VideoExtrasDrawer}))
);

export type VideoEditorTab =
  | 'trim'
  | 'audio'
  | 'transform'
  | 'color'
  | 'text'
  | 'watermark'
  | 'fx'
  | 'speed'
  | 'export';
type StyleFxSubTab = 'effects' | 'animation' | 'color' | 'watermark';
export type CropAspect = AspectRatioPreset;
export type FitMode = FitFillMode;
export type ColorPreset = ColorFilterPreset;
export type VideoEffect = 'none' | 'reverse' | 'boomerang' | 'loop';

export interface CropBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface VideoEditorState {
  startSec: number;
  endSec: number;
  cropAspect: CropAspect;
  cropBox: CropBox;
  fitMode: FitMode;
  zoom: number;
  rotateDeg: 0 | 90 | 180 | 270;
  flipH: boolean;
  flipV: boolean;
  colorPreset: ColorPreset;
  brightness: number;
  contrast: number;
  saturation: number;
  temperature: number;
  overlayText: string;
  textPos: 'top' | 'center' | 'bottom';
  textSize: 'sm' | 'md' | 'lg';
  textColor: string;
  textBg: boolean;
  speed: number;
  effect: VideoEffect;
  loopCount: 2 | 3 | 4;
  videoFadeSec: number;
  mute: boolean;
  volume: number;
  audioFadeSec: number;
  resolution: ExportResolution;
  quality: ExportQualityCrf;
  format: ExportFormat;
}

interface VideoEditorProps {
  file: PickedFile;
  lang: Lang;
  initialTab?: VideoEditorTab;
  initialPreset?: Partial<VideoEditorState>;
  initialImportedProject?: NleProjectState | null;
  expArmadilloReel?: boolean;
  expArmadilloHideOnFullPreview?: boolean;
  expArmadilloHideOnPlay?: boolean;
  expVideoExtraTimecodes?: boolean;
  expVideoMobileGridInHeader?: boolean;
  expVideoMobileMuteInTransport?: boolean;
  expTimelineAudioLayoutEnabled?: boolean;
  expTimelineAudioLayoutMode?: ExpTimelineAudioLayoutMode;
  onChangeTimelineAudioLayoutMode?: (mode: ExpTimelineAudioLayoutMode) => void;
  expTimelineWaveformStyleEnabled?: boolean;
  expTimelineWaveformStyle?: ExpTimelineWaveformStyle;
  onChangeTimelineWaveformStyle?: (style: ExpTimelineWaveformStyle) => void;
  compactTimeline?: boolean;
  expFxStickySlider?: boolean;
  expFxFavRecent?: boolean;
  expFxHoldCompare?: boolean;
  expFxApplyAllClips?: boolean;
  expFxStyleRecipes?: boolean;
  expFxWatermarkSafeZone?: boolean;
  expFxMiniTimelineBar?: boolean;
  expFxDragToTimeline?: boolean;
  expFxRangePainter?: boolean;
  expVeUnlimitedPanelTop?: boolean;
  expVeSmartInspectorPreview?: boolean;
  expVeSkipLookDeleteConfirm?: boolean;
  expAltLauncher?: boolean;
  expAltLauncherStyle?: ExpLauncherStyle;
  expAltLauncherLabelsEnabled?: boolean;
  expAltLauncherLabelMode?: ExpLauncherLabelMode;
  expAltLauncherShowDesc?: boolean;
  expAltLauncherTextSize?: ExpLauncherTextSize;
  videoEditorSizing?: Partial<VideoEditorSizingPrefs>;
  videoEditorAutoSizing?: boolean;
  veUtilityDockAlign?: 'left' | 'center' | 'right';
  onChangeVeUtilityDockAlign?: (align: 'left' | 'center' | 'right') => void;
  onChangeVideoEditorSizing?: (patch: Partial<VideoEditorSizingPrefs>) => void;
  onToggleVideoEditorAutoSizing?: (enabled: boolean) => void;
  onOptimizeVideoEditorSizing?: () => DeviceOptimalVeSizingResult;
  hideSystemNavBar?: boolean;
  onBack: () => void;
  /**
   * `sourceFile` is the media of the project that is currently open in the editor. It differs from
   * the `file` the editor was launched with whenever the user opens a saved project: export must
   * read the project's own video, otherwise clip trim ranges are applied to the wrong file (a
   * 0.8 s launch file made every snapshot past 0.8 s fail with "İşlem tamamlanamadı").
   */
  onExport: (options: Record<string, string>, sourceFile?: File) => void;
}

const SPEED_OPTIONS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 4] as const;
const EXPORT_RESOLUTION_STEPS: {id: ExportResolution; labelTr: string; labelEn: string}[] = [
  {id: '480', labelTr: '480p', labelEn: '480p'},
  {id: '720', labelTr: '720p', labelEn: '720p'},
  {id: '1080', labelTr: '1080p', labelEn: '1080p'},
  {id: '1440', labelTr: '1440p', labelEn: '1440p'},
  {id: '2160', labelTr: '4K', labelEn: '4K'},
  {id: 'orig', labelTr: 'Orijinal', labelEn: 'Orig'},
];
const EXPORT_QUALITY_STEPS: {id: ExportQualityCrf; labelTr: string; labelEn: string}[] = [
  {id: '28', labelTr: 'Kompakt', labelEn: 'Low'},
  {id: '23', labelTr: 'Dengeli', labelEn: 'Medium'},
  {id: '18', labelTr: 'Yüksek', labelEn: 'High'},
];
const EXPORT_AUDIO_BITRATES = ['128k', '192k', '256k', '320k'] as const;

const COLOR_PRESET_VALUES: Record<
  ColorFilterPreset,
  {labelTr: string; labelEn: string; grading: Partial<ColorGradingSettings>}
> = {
  orig: {
    labelTr: 'Orijinal',
    labelEn: 'Original',
    grading: {
      brightness: 0,
      contrast: 0,
      saturation: 0,
      exposure: 0,
      temperature: 0,
      tint: 0,
      highlights: 0,
      shadows: 0,
      sharpness: 0,
      vignette: 0,
      lift: 0,
      gamma: 0,
      gain: 0,
    },
  },
  cinema: {
    labelTr: 'Sinema',
    labelEn: 'Cinema',
    grading: {
      brightness: -4,
      contrast: 22,
      saturation: -12,
      exposure: -2,
      temperature: -10,
      tint: 4,
      highlights: -10,
      shadows: 12,
      sharpness: 18,
      vignette: 28,
      lift: 0,
      gamma: 0,
      gain: 0,
    },
  },
  vintage: {
    labelTr: 'Nostaljik',
    labelEn: 'Vintage',
    grading: {
      brightness: 4,
      contrast: -8,
      saturation: -28,
      exposure: 2,
      temperature: 26,
      tint: 8,
      highlights: -12,
      shadows: 14,
      sharpness: 0,
      vignette: 35,
      lift: 0,
      gamma: 0,
      gain: 0,
    },
  },
  warm: {
    labelTr: 'Sıcak',
    labelEn: 'Warm',
    grading: {
      brightness: 4,
      contrast: 10,
      saturation: 16,
      exposure: 4,
      temperature: 28,
      tint: 4,
      highlights: 6,
      shadows: 4,
      sharpness: 10,
      vignette: 10,
      lift: 0,
      gamma: 0,
      gain: 0,
    },
  },
  cold: {
    labelTr: 'Soğuk',
    labelEn: 'Cold',
    grading: {
      brightness: 0,
      contrast: 12,
      saturation: -8,
      exposure: 0,
      temperature: -28,
      tint: -6,
      highlights: 8,
      shadows: -4,
      sharpness: 14,
      vignette: 12,
      lift: 0,
      gamma: 0,
      gain: 0,
    },
  },
  bw: {
    labelTr: 'Siyah Beyaz',
    labelEn: 'Black & White',
    grading: {
      brightness: 2,
      contrast: 28,
      saturation: -100,
      exposure: 0,
      temperature: 0,
      tint: 0,
      highlights: 10,
      shadows: -10,
      sharpness: 22,
      vignette: 24,
      lift: 0,
      gamma: 0,
      gain: 0,
    },
  },
  film: {
    labelTr: 'Film',
    labelEn: 'Film',
    grading: {
      brightness: -2,
      contrast: 18,
      saturation: 14,
      exposure: 2,
      temperature: 12,
      tint: -4,
      highlights: -14,
      shadows: 16,
      sharpness: 15,
      vignette: 22,
      lift: 0,
      gamma: 0,
      gain: 0,
    },
  },
  retro: {
    labelTr: 'Retro',
    labelEn: 'Retro',
    grading: {
      brightness: 6,
      contrast: -12,
      saturation: -18,
      exposure: 4,
      temperature: 20,
      tint: 14,
      highlights: -8,
      shadows: 18,
      sharpness: 0,
      vignette: 40,
      lift: 0,
      gamma: 0,
      gain: 0,
    },
  },
};

function buildCssFilterFromGrading(
  g: Partial<ColorGradingSettings>,
  motionBlur = 0
): string {
  const brightness = g.brightness ?? 0;
  const exposure = g.exposure ?? 0;
  const contrast = g.contrast ?? 0;
  const saturation = g.saturation ?? 0;
  const temperature = g.temperature ?? 0;
  const lift = g.lift ?? 0;
  const gamma = g.gamma ?? 0;
  const gain = g.gain ?? 0;
  const tint = g.tint ?? 0;
  const highlights = g.highlights ?? 0;
  const shadows = g.shadows ?? 0;
  const sharpness = g.sharpness ?? 0;

  const b = Math.max(
    0.2,
    1 +
      (brightness +
        exposure * 0.65 +
        gamma * 0.45 +
        lift * 0.25 +
        gain * 0.35 +
        highlights * 0.18 +
        shadows * 0.22) /
        100
  );
  const c = Math.max(
    0.2,
    1 + (contrast + (gain - lift) * 0.3 + (highlights - shadows) * 0.16 + sharpness * 0.18) / 100
  );
  const s = Math.max(0, 1 + saturation / 100);
  const parts = [
    `brightness(${b.toFixed(2)})`,
    `contrast(${c.toFixed(2)})`,
    `saturate(${s.toFixed(2)})`,
  ];
  if (temperature > 0) {
    parts.push(`sepia(${(temperature / 110).toFixed(2)})`);
  }
  const hueDeg = Math.round((temperature < 0 ? temperature * 0.45 : 0) + tint * 0.45);
  if (hueDeg !== 0) {
    parts.push(`hue-rotate(${hueDeg}deg)`);
  }
  if (motionBlur > 5) {
    parts.push(`blur(${(motionBlur / 45).toFixed(2)}px)`);
  }
  return parts.join(' ');
}

const TRANSITION_OPTIONS: {id: ClipTransitionType; labelTr: string; labelEn: string}[] = [
  {id: 'none', labelTr: 'Yok', labelEn: 'None'},
  {id: 'fade', labelTr: 'Solma', labelEn: 'Fade'},
  {id: 'dissolve', labelTr: 'Eritme', labelEn: 'Dissolve'},
  {id: 'slide', labelTr: 'Kaydır', labelEn: 'Slide'},
  {id: 'zoom', labelTr: 'Yakınlaş', labelEn: 'Zoom'},
  {id: 'blur', labelTr: 'Bulanık', labelEn: 'Blur'},
  {id: 'wipe', labelTr: 'Süpür', labelEn: 'Wipe'},
];

const TEXT_FONTS = CAPTION_FONTS.map((f) => ({id: f.id, label: f.label}));

const TEXT_COLORS = ['#FFFFFF', '#FDE047', '#E94F78', '#38BDF8', '#34D399', '#FB923C', '#101114'];

// Reusable sleek theme-colored slider with zero ugly white browser bars
interface NleSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  defaultValue?: number;
  valueText: string;
  onChange: (val: number) => void;
}

const NleSlider: React.FC<NleSliderProps> = ({
  label,
  value,
  min,
  max,
  step,
  defaultValue,
  valueText,
  onChange,
}) => {
  const pct = Math.min(100, Math.max(0, ((value - min) / Math.max(0.0001, max - min)) * 100));
  const isModified =
    defaultValue !== undefined && Math.abs(value - defaultValue) > step * 0.25;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
        <span className="truncate text-[var(--muted)]">{label}</span>
        <button
          type="button"
          onClick={() => {
            if (isModified && defaultValue !== undefined) onChange(defaultValue);
          }}
          title={isModified ? 'Reset' : undefined}
          className={`font-mono-num flex items-center gap-1 rounded px-1 py-0.5 text-[11px] font-bold transition-colors ${
            isModified
              ? 'bg-[var(--accent)]/15 text-[var(--accent)] hover:bg-[var(--accent)]/25'
              : 'text-[var(--ink)]'
          }`}
        >
          <span>{valueText}</span>
          {isModified && <RotateCcw className="h-2.5 w-2.5 opacity-80" />}
        </button>
      </div>
      <div className="relative flex min-h-[28px] items-center">
        <input
          type="range"
          aria-label={label}
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          style={{'--nle-pct': `${pct.toFixed(1)}%`} as React.CSSProperties}
          className="morph-nle-range w-full"
        />
      </div>
    </div>
  );
};

export const VideoEditor: React.FC<VideoEditorProps> = ({
  file,
  lang,
  initialTab = 'trim',
  initialPreset,
  initialImportedProject = null,
  expArmadilloReel = false,
  expArmadilloHideOnFullPreview = true,
  expArmadilloHideOnPlay = true,
  expVideoExtraTimecodes = false,
  expVideoMobileGridInHeader = true,
  expVideoMobileMuteInTransport = true,
  expTimelineAudioLayoutEnabled = false,
  expTimelineAudioLayoutMode = 'paired',
  onChangeTimelineAudioLayoutMode,
  expTimelineWaveformStyleEnabled = false,
  expTimelineWaveformStyle = 'bars',
  onChangeTimelineWaveformStyle,
  compactTimeline = false,
  expFxStickySlider = false,
  expFxFavRecent = false,
  expFxHoldCompare = false,
  expFxApplyAllClips = false,
  expFxStyleRecipes = false,
  expFxWatermarkSafeZone = false,
  expFxMiniTimelineBar = false,
  expFxDragToTimeline = false,
  expFxRangePainter = false,
  expVeUnlimitedPanelTop = false,
  expVeSmartInspectorPreview = false,
  expVeSkipLookDeleteConfirm = false,
  expAltLauncher = false,
  expAltLauncherStyle = 'cascade_sheet',
  expAltLauncherLabelsEnabled,
  expAltLauncherLabelMode = 'wrap',
  expAltLauncherShowDesc = true,
  expAltLauncherTextSize = 'md',
  videoEditorSizing,
  videoEditorAutoSizing = false,
  veUtilityDockAlign = 'right',
  onChangeVeUtilityDockAlign,
  onChangeVideoEditorSizing,
  onToggleVideoEditorAutoSizing,
  onOptimizeVideoEditorSizing,
  hideSystemNavBar = false,
  onBack,
  onExport,
}) => {
  const isTr = lang === 'tr';
  const tr = useCallback((trText: string, enText: string) => (isTr ? trText : enText), [isTr]);
  const [autoSizingViewportTick, setAutoSizingViewportTick] = useState(0);
  const autoSizingSync = useMemo(() => {
    const effectiveAutoSizing = Boolean(videoEditorAutoSizing);
    return {effectiveAutoSizing, scaleBias: undefined};
  }, [videoEditorAutoSizing, videoEditorSizing, autoSizingViewportTick]);
  useEffect(() => {
    if (!autoSizingSync.effectiveAutoSizing) return;
    let timer: number | null = null;
    const onResize = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        setAutoSizingViewportTick((t) => t + 1);
      }, 100);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
    };
  }, [autoSizingSync.effectiveAutoSizing]);
  const veSizing = useMemo(
    () =>
      resolveEffectiveVideoEditorSizing(
        videoEditorSizing,
        autoSizingSync.effectiveAutoSizing,
        autoSizingSync.scaleBias
      ),
    [videoEditorSizing, autoSizingSync, autoSizingViewportTick]
  );
  // Armadillo Reel Dock stays active even when Cascading Launcher is enabled; tapping the rolled-up wheel opens Cascading Launcher if Video Editor scope is enabled
  const effectiveArmadilloReel = expArmadilloReel;

  // Lock html/body/#root/theme-color/status-bar to cinema dark synchronously before paint so Light Mode never bleeds white edges or rounded corners
  useLayoutEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const metaTheme = document.querySelector('meta[name="theme-color"]');

    root.classList.add('morph-studio-active');
    root.style.backgroundColor = '#08080A';
    root.style.colorScheme = 'dark';
    if (metaTheme) metaTheme.setAttribute('content', '#08080A');
    let insetTimer1: number | null = null;
    let insetTimer2: number | null = null;
    try {
      if (Capacitor.isNativePlatform()) {
        SystemBars.setStyle({style: SystemBarsStyle.Dark}).catch(() => {});
        const syncNavBar = hideSystemNavBar
          ? SystemBars.hide({bar: SystemBarType.NavigationBar})
          : SystemBars.show({bar: SystemBarType.NavigationBar});
        syncNavBar.catch(() => {});
        const refreshLayout = () => {
          setAutoSizingViewportTick((t) => t + 1);
          window.dispatchEvent(new Event('resize'));
        };
        insetTimer1 = window.setTimeout(refreshLayout, 80);
        insetTimer2 = window.setTimeout(refreshLayout, 260);
      }
    } catch {
      // Ignore on web
    }

    return () => {
      if (insetTimer1 !== null) window.clearTimeout(insetTimer1);
      if (insetTimer2 !== null) window.clearTimeout(insetTimer2);
      root.classList.remove('morph-studio-active');
      const currentIsLight = !root.classList.contains('dark');
      const currentPaper = root.style.getPropertyValue('--paper').trim() || (currentIsLight ? '#EDEFF3' : '#101722');
      root.style.backgroundColor = currentPaper;
      root.style.colorScheme = currentIsLight ? 'light' : 'dark';
      if (metaTheme) {
        metaTheme.setAttribute('content', currentPaper);
      }
      try {
        if (Capacitor.isNativePlatform()) {
          SystemBars.show({bar: SystemBarType.NavigationBar}).catch(() => {});
          SystemBars.setStyle({
            style: currentIsLight ? SystemBarsStyle.Light : SystemBarsStyle.Dark,
          }).catch(() => {});
        }
      } catch {
        // Ignore on web
      }
    };
  }, [hideSystemNavBar]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const v2VideoRef = useRef<HTMLVideoElement | null>(null);
  const compareVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewStageRef = useRef<HTMLDivElement | null>(null);
  const timelineScrollRef = useRef<HTMLDivElement | null>(null);
  const timelineTrackRef = useRef<HTMLDivElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const srtInputRef = useRef<HTMLInputElement | null>(null);
  const morphImportInputRef = useRef<HTMLInputElement | null>(null);
  const cubeLutInputRef = useRef<HTMLInputElement | null>(null);
  const relinkVideoInputRef = useRef<HTMLInputElement | null>(null);
  const mediaImportInputRef = useRef<HTMLInputElement | null>(null);
  const importTargetTrackRef = useRef<number>(0);
  const preferredAudioRowRef = useRef<number | null>(null);
  const hasInitializedMetadataRef = useRef<boolean>(false);
  const pendingSourceSeekRef = useRef<{
    time: number;
    autoplay: boolean;
    playbackRate?: number;
    muted?: boolean;
    volume?: number;
  } | null>(null);
  // SEAM RE-ENTRY LOCK: after crossing a V1 seam we set currentTime + setPlayhead ASYNC. Until the
  // render lands, `activeTimelineClip` still maps to the outgoing clip, so the very next
  // `timeupdate` can re-enter the branch and re-issue the same seek. On 3+ clip timelines that
  // produced a seek storm (`seeking@1.367 -> seeked@1.367 ...`) and pinned playback at the seam.
  // The lock ignores timeupdates for one async tick after a seam hop.
  const seamHopLockRef = useRef(false);
  const seamHopLockTimerRef = useRef<number | null>(null);
  const transitionUnderlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [underlayMeta, setUnderlayMeta] = useState<{
    forClipId: string;
    hasFrame: boolean;
    sourceSwapPending: boolean;
  }>({forClipId: '', hasFrame: false, sourceSwapPending: false});
  const captureOutgoingFrameForClip = useCallback(
    (v: HTMLVideoElement | null, nextClipId: string, isCrossSource: boolean) => {
      const canvas = transitionUnderlayCanvasRef.current;
      if (!v || !canvas || v.readyState < 2 || v.videoWidth <= 0 || v.videoHeight <= 0) {
        if (isCrossSource) {
          setUnderlayMeta({forClipId: nextClipId, hasFrame: false, sourceSwapPending: true});
        }
        return;
      }
      try {
        const maxDim = 960;
        const longest = Math.max(v.videoWidth, v.videoHeight);
        const scale = longest > maxDim ? maxDim / longest : 1;
        const w = Math.max(2, Math.round(v.videoWidth * scale));
        const h = Math.max(2, Math.round(v.videoHeight * scale));
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== h) canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(v, 0, 0, w, h);
        setUnderlayMeta({
          forClipId: nextClipId,
          hasFrame: true,
          sourceSwapPending: isCrossSource,
        });
      } catch {
        // Gracefully ignore cross-origin or tainted frame errors
      }
    },
    []
  );
  const handleVideoFrameReady = useCallback(() => {
    setUnderlayMeta((prev) =>
      prev.sourceSwapPending ? {...prev, sourceSwapPending: false} : prev
    );
  }, []);
  useEffect(() => {
    if (!underlayMeta.sourceSwapPending) return;
    const timer = window.setTimeout(() => {
      setUnderlayMeta((prev) =>
        prev.sourceSwapPending ? {...prev, sourceSwapPending: false} : prev
      );
    }, 550);
    return () => window.clearTimeout(timer);
  }, [underlayMeta.sourceSwapPending, underlayMeta.forClipId]);
  const suppressVideoPauseRef = useRef(false);
  const suppressVideoPauseTimerRef = useRef<number | null>(null);
  const isSpecialClockActiveRef = useRef(false);
  const lockSeamHop = useCallback((ms = 120) => {
    seamHopLockRef.current = true;
    if (seamHopLockTimerRef.current !== null) {
      window.clearTimeout(seamHopLockTimerRef.current);
    }
    seamHopLockTimerRef.current = window.setTimeout(() => {
      seamHopLockRef.current = false;
      seamHopLockTimerRef.current = null;
    }, ms);
  }, []);
  const pauseVideoForSpecialClock = useCallback((v: HTMLVideoElement | null) => {
    if (!v || v.paused) return;
    suppressVideoPauseRef.current = true;
    if (suppressVideoPauseTimerRef.current !== null) {
      window.clearTimeout(suppressVideoPauseTimerRef.current);
    }
    v.pause();
    suppressVideoPauseTimerRef.current = window.setTimeout(() => {
      suppressVideoPauseRef.current = false;
      suppressVideoPauseTimerRef.current = null;
    }, 140);
  }, []);
  // Blob URL adopted for the currently loaded saved project. Kept in a ref (not just state) so
  // rapid open→open cycles always revoke the previous one; the old owners were only reachable
  // through a stale closure inside the [relinkedVideoUrl] cleanup effect, leaking (and reviving)
  // projects' source URLs and making "rebind on open" intermittently fall back to the launch file.
  const pendingRelinkSrcRef = useRef<string | null>(null);
  // Media of the project currently open in the editor (null = the launch file is the source).
  // Export reads this instead of the launch file so reopened projects render their own video.
  const projectSourceFileRef = useRef<File | null>(null);
  const pinchStartDistRef = useRef<number | null>(null);
  const externalAudioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceChunksRef = useRef<Blob[]>([]);
  const boomerangPhaseRef = useRef<'forward' | 'backward'>('forward');
  // Single source of truth for "which file is the project's media". Everything that reads the
  // original video (export, snapshot, save/autosave, package export, transcription, silence detect)
  // must use this instead of `file.file`, because a reopened project carries its own video blob.
  const getActiveSourceFile = () => projectSourceFileRef.current ?? file.file;

  const [videoUrl, setVideoUrl] = useState('');
  const [relinkedVideoUrl, setRelinkedVideoUrl] = useState<string | null>(null);
  const [proxyUrl, setProxyUrl] = useState<string | null>(null);
  const [isProxyEnabled, setIsProxyEnabled] = useState(false);
  const [isGeneratingProxy, setIsGeneratingProxy] = useState(false);
  const [proxyProgress, setProxyProgress] = useState(0);
  const [videoPlaybackError, setVideoPlaybackError] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [videoMeta, setVideoMeta] = useState<{w: number; h: number}>({w: 1280, h: 720});
  const [playhead, setPlayhead] = useState(0);
  const playheadRef = useRef(0);
  playheadRef.current = playhead;
  const animStageRef = useRef<HTMLDivElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeTab, setActiveTab] = useState<VideoEditorTab>(() =>
    initialTab === 'color' || initialTab === 'watermark' ? 'fx' : initialTab
  );
  const [fxPanelSection, setFxPanelSection] = useState<StyleFxSubTab>(() =>
    initialTab === 'color' ? 'color' : initialTab === 'watermark' ? 'watermark' : 'effects'
  );
  const [selectedFxClipId, setSelectedFxClipId] = useState<string | null>(null);
  const [replacingFxClipId, setReplacingFxClipId] = useState<string | null>(null);
  const [isInspectorOpen, setIsInspectorOpen] = useState<boolean>(initialTab !== 'trim');
  const minPreviewFloorVh = expVeUnlimitedPanelTop ? 18 : 34;
  const [previewHeightVh, setPreviewHeightVh] = useState<number>(50);
  const [isResizingPreview, setIsResizingPreview] = useState<boolean>(false);
  const portraitWorkspaceRef = useRef<HTMLDivElement | null>(null);
  const [inspectorRevealPx, setInspectorRevealPx] = useState<number>(0);
  const [inspectorManualLiftVh, setInspectorManualLiftVh] = useState<number | null>(null);
  const [timelineUtilityDockOpen, setTimelineUtilityDockOpen] = useState<boolean>(false);
  const [isResizingInspector, setIsResizingInspector] = useState<boolean>(false);
  const [inspectorDismissArmed, setInspectorDismissArmed] = useState<boolean>(false);
  const inspectorRevealPxRef = useRef<number>(0);
  inspectorRevealPxRef.current = inspectorRevealPx;
  const smartBaseInspectorVh = expVeSmartInspectorPreview
    ? Math.min(36, Math.max(18, previewHeightVh))
    : 36;
  const inspectorTopLiftVh =
    inspectorManualLiftVh !== null
      ? Math.min(smartBaseInspectorVh, inspectorManualLiftVh)
      : smartBaseInspectorVh;
  const inspectorTopLiftVhRef = useRef<number>(inspectorTopLiftVh);
  inspectorTopLiftVhRef.current = inspectorTopLiftVh;
  const [isSnappingPreview, setIsSnappingPreview] = useState<boolean>(false);
  const [filterPreviewMode, setFilterPreviewMode] = useState<'sample' | 'video'>('sample');
  const [showGrid, setShowGrid] = useState(false);
  const [showSafeArea, setShowSafeArea] = useState(false);
  const [compareOriginal, setCompareOriginal] = useState(false);
  const [splitCompareEnabled, setSplitCompareEnabled] = useState(false);
  const [splitComparePct, setSplitComparePct] = useState(50);
  const [isFullscreenPreview, setIsFullscreenPreview] = useState(false);
  const [freePositionMode, setFreePositionMode] = useState(false);
  const [freeTimelineMode, setFreeTimelineMode] = useState(false);
  const [snapCenterGuides, setSnapCenterGuides] = useState<{x: boolean; y: boolean}>({
    x: false,
    y: false,
  });
  const [timelineZoom, setTimelineZoom] = useState<number>(1);
  const [thumbnails, setThumbnails] = useState<string[]>([]);
  const [liveVideoFrameThumb, setLiveVideoFrameThumb] = useState<string | null>(null);
  const miniTimelineRailRef = useRef<HTMLDivElement | null>(null);
  const [styleFxPaintActive, setStyleFxPaintActive] = useState(false);
  const [lastPickedFxForPaint, setLastPickedFxForPaint] =
    useState<VideoVisualFxPreset>('vintage_film');
  const [styleFxCardDrag, setStyleFxCardDrag] = useState<{
    payload: StyleFxCardDragPayload;
    x: number;
    y: number;
    hoverTimeSec: number | null;
    hoverClipId: string | null;
    snapped: boolean;
  } | null>(null);
  const lastCardDragScrubRef = useRef<number>(-1);
  const lastCardDragSnapRef = useRef<number | null>(null);
  const [realWaveformBars, setRealWaveformBars] = useState<number[] | null>(null);
  const [waveformStatus, setWaveformStatus] = useState<'loading' | 'ready' | 'silent'>('loading');
  const [trackVisibility, setTrackVisibility] = useState({
    t1: true,
    v1: true,
    v2: true,
    a1: true,
    a2: true,
    w1: true,
  });
  const [customColorPresets, setCustomColorPresets] = useState<CustomColorPreset[]>(() =>
    loadCustomColorPresets()
  );
  const [activeCustomPresetId, setActiveCustomPresetId] = useState<string | null>(null);
  const [isCuttingSilence, setIsCuttingSilence] = useState(false);
  const [captionLang, setCaptionLang] = useState<string>('auto');
  const [captionStyle, setCaptionStyle] = useState<CaptionStylePresetId>('classic');
  const [captionDensity, setCaptionDensity] = useState<CaptionDensityMode>('standard');
  const [captionReplaceExisting, setCaptionReplaceExisting] = useState<boolean>(true);
  const [captionTranslateLang, setCaptionTranslateLang] = useState<string>(isTr ? 'en' : 'tr');
  const [isGeneratingCaptions, setIsGeneratingCaptions] = useState<boolean>(false);
  const [captionProgressLabel, setCaptionProgressLabel] = useState<string>('');
  const [isTranslatingCaptions, setIsTranslatingCaptions] = useState<boolean>(false);
  const [captionError, setCaptionError] = useState<string | null>(null);
  const [isImportingMedia, setIsImportingMedia] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const hasUnsavedChangesRef = useRef(false);
  hasUnsavedChangesRef.current = hasUnsavedChanges;
  const userEditedRef = useRef(false);
  const discardedOnExitRef = useRef(false);
  const exportedOnExitRef = useRef(false);
  const [showUnsavedExitDialog, setShowUnsavedExitDialog] = useState(false);
  const [pendingRecoveryDraft, setPendingRecoveryDraft] = useState<{
    state: NleProjectState;
    savedAt: number;
  } | null>(null);
  const [selectedClipIds, setSelectedClipIds] = useState<string[]>([]);
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null);
  const [colorEditScope, setColorEditScope] = useState<'project' | 'clip'>('project');
  const [transformEditScope, setTransformEditScope] = useState<'project' | 'clip'>('project');
  const [isDetectingScenes, setIsDetectingScenes] = useState(false);
  const [kfBezierPresetId, setKfBezierPresetId] = useState<string>('smooth');
  const [captionAudioSourceId, setCaptionAudioSourceId] = useState<string>('primary');
  const [captionKaraokeEnabled, setCaptionKaraokeEnabled] = useState<boolean>(false);
  const assInputRef = useRef<HTMLInputElement | null>(null);
  const [savedExportTemplates, setSavedExportTemplates] = useState<
    Array<{
      id: string;
      name: string;
      aspectRatio: AspectRatioPreset;
      colorFilter: ColorFilterPreset;
      colorGrading: ColorGradingSettings;
      watermark?: WatermarkSettings;
      exportSettings: NleProjectState['exportSettings'];
      loudnormLufs14?: boolean;
    }>
  >(() => {
    try {
      const raw = window.localStorage.getItem('morph_nle_export_templates_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage read errors
    }
    return [];
  });
  const [exportTemplateNameInput, setExportTemplateNameInput] = useState('');
  const [selectedLayerType, setSelectedLayerType] = useState<SelectedLayerType>('video');
  const [activeDragLaneHint, setActiveDragLaneHint] = useState<ActiveDragLaneHint>(null);
  const [extraTrackRows, setExtraTrackRows] = useState<{audio: number; text: number; pip: number}>({
    audio: 0,
    text: 0,
    pip: 0,
  });
  const [itemPopup, setItemPopup] = useState<{
    type: 'video' | 'audio' | 'text';
    id: string;
  } | null>(null);
  const [seamTransition, setSeamTransition] = useState<{
    type: 'video' | 'audio' | 'text';
    id: string;
  } | null>(null);
  const [showExportConfirm, setShowExportConfirm] = useState(false);
  const [showVideoExtras, setShowVideoExtras] = useState(false);
  const [isPreparingExport, setIsPreparingExport] = useState(false);
  const [wheelMenuOpen, setWheelMenuOpen] = useState(false);
  const [expEditorLauncherOpen, setExpEditorLauncherOpen] = useState(false);
  const [editorWheelSide, setEditorWheelSide] = useState<WheelSidePref>('right');
  const [kfPosX, setKfPosX] = useState(0);
  const [kfPosY, setKfPosY] = useState(0);
  const [kfRotation, setKfRotation] = useState(0);
  const [kfEasing, setKfEasing] = useState<KeyframeEasingType>('easeInOut');
  const [beatMarkers, setBeatMarkers] = useState<number[]>([]);
  const [isScanningBeats, setIsScanningBeats] = useState(false);
  const [isPortraitMode, setIsPortraitMode] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerHeight >= window.innerWidth : false
  );
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? (window.visualViewport?.width ?? window.innerWidth) : 1280
  );
  const [viewportHeight, setViewportHeight] = useState<number>(() =>
    typeof window !== 'undefined' ? (window.visualViewport?.height ?? window.innerHeight) : 800
  );
  const [landscapeLockNoticeOpen, setLandscapeLockNoticeOpen] = useState<boolean>(false);
  const [orientationLockHint, setOrientationLockHint] = useState<boolean>(false);
  const [landscapeTimelineState, setLandscapeTimelineState] = useState<
    'compact' | 'expanded' | 'collapsed'
  >('compact');
  const isCoarsePointer =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(pointer: coarse)').matches);
  const shortestViewportSide = Math.min(viewportWidth, viewportHeight);
  // Tablets (Android sw600dp+ / iPad Mini 744px+ / 8-13" tablets) must NEVER be forced into portrait mode
  const isTabletViewport = shortestViewportSide >= 600;
  const isMobileEditorContext =
    !isTabletViewport &&
    (isNativeApp() || isCoarsePointer || viewportWidth < 900 || viewportHeight < 600);
  const isMobileLandscapeBlocked =
    !isTabletViewport &&
    !isPortraitMode &&
    (isNativeApp() ||
      viewportHeight < 600 ||
      (isCoarsePointer && viewportWidth < 1024));
  const isCompactLandscape = !isPortraitMode && viewportHeight < 560;
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [detachPromptClipId, setDetachPromptClipId] = useState<string | null>(null);
  const [sideHandleTrimMode, setSideHandleTrimMode] = useState(false);
  const [snapGuideTime, setSnapGuideTime] = useState<number | null>(null);
  const [showProjectsModal, setShowProjectsModal] = useState(false);
  const [savedProjects, setSavedProjects] = useState<SavedNleProjectSummary[]>(() =>
    loadSavedNleProjects()
  );
  const [isBusyPackage, setIsBusyPackage] = useState(false);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);

  // Dynamically measured previewHeightVh thresholds:
  // - rollStartVh: lowest track bar touches the flat bottom dock
  // - wheelEndVh: dock finishes rolling into the Cinema Wheel
  // - maxFitVh: exact preview height where ALL current track bars stay 100% unclipped (dynamic floor stop!)
  const [armadilloFoldRange, setArmadilloFoldRange] = useState<{
    rollStartVh: number;
    wheelEndVh: number;
    maxFitVh: number;
  }>({
    rollStartVh: 58,
    wheelEndVh: 64.5,
    maxFitVh: 66,
  });
  const armadilloFoldRangeRef = useRef(armadilloFoldRange);
  armadilloFoldRangeRef.current = armadilloFoldRange;
  const previewSnapRafRef = useRef<number | null>(null);
  const previewHeightVhRef = useRef<number>(previewHeightVh);
  previewHeightVhRef.current = previewHeightVh;
  const isResizingPreviewRef = useRef<boolean>(isResizingPreview);
  isResizingPreviewRef.current = isResizingPreview;

  // Dynamic track-fit floor lock: hold lock button for 500ms (50 salise) to unlock downward full-preview drag
  const [floorLockVisible, setFloorLockVisible] = useState(false);
  const [floorLockBumpTick, setFloorLockBumpTick] = useState(0);
  const [floorUnlockActive, setFloorUnlockActive] = useState(false);
  const floorUnlockActiveRef = useRef(false);
  floorUnlockActiveRef.current = floorUnlockActive;

  const handleUnlockPreviewFloor = useCallback(() => {
    setFloorUnlockActive(true);
    floorUnlockActiveRef.current = true;
    if (
      typeof document !== 'undefined' &&
      document.documentElement.dataset.haptics !== 'off' &&
      typeof navigator !== 'undefined' &&
      'vibrate' in navigator
    ) {
      navigator.vibrate(14);
    }
  }, []);

  const handleLockPreviewFloor = useCallback(() => {
    setFloorUnlockActive(false);
    floorUnlockActiveRef.current = false;
  }, []);

  const isExpandedWheelMode =
    effectiveArmadilloReel &&
    isPortraitMode &&
    (isFullscreenPreview || previewHeightVh >= armadilloFoldRange.wheelEndVh - 0.15);

  const armadilloFold =
    !effectiveArmadilloReel || !isPortraitMode || (isInspectorOpen && !isExpandedWheelMode)
      ? 0
      : isFullscreenPreview
        ? 1
        : Math.max(
            0,
            Math.min(
              1,
              (previewHeightVh - armadilloFoldRange.rollStartVh) /
                Math.max(4, armadilloFoldRange.wheelEndVh - armadilloFoldRange.rollStartVh)
            )
          );
  const armadilloFoldRef = useRef<number>(armadilloFold);
  armadilloFoldRef.current = armadilloFold;

  const prevExpandedWheelRef = useRef<boolean>(false);

  useEffect(() => {
    if (isExpandedWheelMode && !prevExpandedWheelRef.current) {
      setIsInspectorOpen(false);
    } else if (!isExpandedWheelMode && prevExpandedWheelRef.current) {
      setWheelMenuOpen(false);
    }
    prevExpandedWheelRef.current = isExpandedWheelMode;
  }, [isExpandedWheelMode]);

  useEffect(() => {
    return () => {
      if (previewSnapRafRef.current) window.cancelAnimationFrame(previewSnapRafRef.current);
    };
  }, []);

  const prevTrackRowCountRef = useRef<number>(
    extraTrackRows.audio + extraTrackRows.text + extraTrackRows.pip
  );

  // Dynamically measure exact track-fit floor (maxFitVh) and Armadillo roll thresholds for ANY number of
  // bars (2, 3, 4, 5+ tracks) whenever settled in flat OR rolled state (skipping mid-drag / mid-snap / mid-CSS-transition).
  useEffect(() => {
    if (!isPortraitMode || isFullscreenPreview || isInspectorOpen || wheelMenuOpen || expEditorLauncherOpen) {
      return;
    }
    let debounceTimer: number | null = null;
    let retryTimer: number | null = null;
    const currentTrackRowCount = extraTrackRows.audio + extraTrackRows.text + extraTrackRows.pip;
    const tracksIncreased = currentTrackRowCount > prevTrackRowCountRef.current;
    prevTrackRowCountRef.current = currentTrackRowCount;

    const measure = () => {
      if (isResizingPreviewRef.current || previewSnapRafRef.current !== null) {
        return;
      }
      const foldNow = armadilloFoldRef.current;
      // If somehow stranded mid-roll while idle (not dragging), settle cleanly instead of freezing half-rolled
      if (effectiveArmadilloReel && foldNow > 0.005 && foldNow < 0.99) {
        const {rollStartVh, maxFitVh} = armadilloFoldRangeRef.current;
        animatePreviewHeightTo(
          foldNow >= 0.4 ? maxFitVh : Math.max(minPreviewFloorVh, Number((rollStartVh - 0.8).toFixed(1)))
        );
        return;
      }
      const scroller = timelineScrollRef.current;
      const trackEl = timelineTrackRef.current;
      if (!scroller || !trackEl || typeof window === 'undefined') return;

      const rootEl = scroller.closest<HTMLElement>('.morph-studio-dark');
      const dvhBasePx = Math.max(
        360,
        rootEl?.clientHeight ||
          window.visualViewport?.height ||
          document.documentElement.clientHeight ||
          window.innerHeight
      );
      const currentVh = previewHeightVhRef.current;

      // Guard against measuring mid-CSS-transition (PreviewMonitor has 150ms height transition when idle)
      const previewRootEl = rootEl?.querySelector<HTMLElement>('[data-preview-monitor-root="true"]');
      if (previewRootEl) {
        const actualPreviewPx = previewRootEl.getBoundingClientRect().height;
        const maxPortraitPreviewPx = Math.min(dvhBasePx * 0.85, Math.max(132, dvhBasePx - 122));
        const minExpectedPx = expVeUnlimitedPanelTop ? 132 : Math.min(220, Math.max(132, dvhBasePx - 126));
        const expectedPreviewPx = Math.max(
          minExpectedPx,
          Math.min(maxPortraitPreviewPx, (currentVh / 100) * dvhBasePx)
        );
        if (Math.abs(actualPreviewPx - expectedPreviewPx) > 3.5) {
          if (retryTimer !== null) window.clearTimeout(retryTimer);
          retryTimer = window.setTimeout(measure, 160);
          return;
        }
      }

      const scrollerRect = scroller.getBoundingClientRect();
      if (scrollerRect.height <= 0) return;

      const marker = trackEl.querySelector<HTMLElement>('[data-armadillo-tracks-end="true"]');
      const rawTracksH = marker
        ? Math.max(76, marker.getBoundingClientRect().bottom - scrollerRect.top + scroller.scrollTop)
        : Math.max(88, trackEl.scrollHeight - 44);
      // Protect up to ~44% of viewport height (comfortably fits 1–4 tracks unclipped while keeping 5+ track projects draggable!)
      const desiredTracksH = Math.min(rawTracksH + 10, Math.round(dvhBasePx * 0.44));
      const slackPx = scrollerRect.height - desiredTracksH;
      const dockVh = (52 / dvhBasePx) * 100;

      let exactFitVh: number;
      if (effectiveArmadilloReel && foldNow >= 0.99) {
        // Rolled up: 52px dock spacer is already 0px, so scrollerRect.height is full track space
        exactFitVh = currentVh + (slackPx / dvhBasePx) * 100;
      } else if (effectiveArmadilloReel) {
        // Flat: 52px dock spacer is active; rolling into Cinema Wheel frees 52px (dockVh)
        exactFitVh = currentVh + (slackPx / dvhBasePx) * 100 + dockVh;
      } else {
        // Flat StudioDock mode: dock stays 52px tall
        exactFitVh = currentVh + (slackPx / dvhBasePx) * 100;
      }

      const nextMaxFit = Math.max(46, Math.min(78.5, Number(exactFitVh.toFixed(1))));
      const rollSpan = Math.min(6.2, Math.max(4.4, Number((dockVh - 0.5).toFixed(1))));
      const nextWheelEnd = effectiveArmadilloReel
        ? Math.max(44, Number((nextMaxFit - 0.5).toFixed(1)))
        : nextMaxFit;
      const rawRollStart = Number((nextWheelEnd - rollSpan).toFixed(1));
      // While flat, NEVER let rollStart drop below currentVh + 0.8 (adding bars must never trigger an accidental half-roll!)
      const minSafeRollStart =
        effectiveArmadilloReel && foldNow <= 0.005
          ? Math.max(42, Math.min(nextWheelEnd - 4.0, currentVh + 0.8))
          : 42;
      const nextRollStart = Math.max(minSafeRollStart, Math.min(nextWheelEnd - 4.0, rawRollStart));

      const prevRange = armadilloFoldRangeRef.current;
      const changed =
        Math.abs(prevRange.rollStartVh - nextRollStart) >= 0.6 ||
        Math.abs(prevRange.wheelEndVh - nextWheelEnd) >= 0.6 ||
        Math.abs(prevRange.maxFitVh - nextMaxFit) >= 0.6;
      if (changed) {
        setArmadilloFoldRange({
          rollStartVh: nextRollStart,
          wheelEndVh: nextWheelEnd,
          maxFitVh: nextMaxFit,
        });
        // ONLY when user actually added a new track bar while sitting at the previous track-fit limit,
        // gently raise the preview so the newly added bottom bar stays 100% unclipped!
        if (
          tracksIncreased &&
          nextMaxFit < prevRange.maxFitVh - 0.6 &&
          currentVh > nextMaxFit + 0.5 &&
          currentVh <= prevRange.maxFitVh + 1.5
        ) {
          setPreviewHeightVh(nextMaxFit);
        }
      }
    };

    const scheduleMeasure = (delayMs = 190) => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        measure();
      }, delayMs);
    };

    const rafId = window.requestAnimationFrame(measure);
    // Re-measure right after PreviewMonitor's 150ms height transition settles when inspector closes
    const settleTimer = window.setTimeout(measure, 210);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => scheduleMeasure(190));
      if (timelineScrollRef.current) ro.observe(timelineScrollRef.current);
      if (timelineTrackRef.current) ro.observe(timelineTrackRef.current);
    }
    const onResize = () => scheduleMeasure(120);
    window.addEventListener('resize', onResize);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(settleTimer);
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      ro?.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [
    effectiveArmadilloReel,
    isPortraitMode,
    isFullscreenPreview,
    isExpandedWheelMode,
    isInspectorOpen,
    wheelMenuOpen,
    expEditorLauncherOpen,
    extraTrackRows.audio,
    extraTrackRows.text,
    extraTrackRows.pip,
  ]);

  const isCanvasMostlyBlack = useCallback(
    (ctx: CanvasRenderingContext2D, w: number, h: number): boolean => {
      try {
        const sampleW = Math.min(32, w);
        const sampleH = Math.min(18, h);
        const data = ctx.getImageData(0, 0, sampleW, sampleH).data;
        let sum = 0;
        let count = 0;
        for (let i = 0; i < data.length; i += 16) {
          sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          count++;
        }
        return count > 0 && sum / count < 5.5;
      } catch {
        return false;
      }
    },
    []
  );

  const captureCurrentVideoFrameThumb = useCallback((): boolean => {
    const v = videoRef.current;
    if (!v || v.readyState < 2 || v.videoWidth <= 0 || v.videoHeight <= 0) return false;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 144;
      const ctx = canvas.getContext('2d', {willReadFrequently: true});
      if (!ctx) return false;
      const vw = v.videoWidth;
      const vh = v.videoHeight;
      const targetRatio = canvas.width / canvas.height;
      const srcRatio = vw / vh;
      let sx = 0;
      let sy = 0;
      let sw = vw;
      let sh = vh;
      if (srcRatio > targetRatio) {
        sw = vh * targetRatio;
        sx = (vw - sw) * 0.5;
      } else {
        sh = vw / targetRatio;
        sy = (vh - sh) * 0.5;
      }
      ctx.drawImage(v, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      if (isCanvasMostlyBlack(ctx, canvas.width, canvas.height)) return false;
      const url = canvas.toDataURL('image/jpeg', 0.84);
      if (url && url.length > 256) {
        setLiveVideoFrameThumb(url);
        return true;
      }
    } catch {
      // Ignore canvas capture errors
    }
    return false;
  }, [isCanvasMostlyBlack]);

  useEffect(() => {
    if (filterPreviewMode !== 'video') return;
    captureCurrentVideoFrameThumb();
    const v = videoRef.current;
    if (!v) return;
    const onFrameReady = () => {
      captureCurrentVideoFrameThumb();
    };
    v.addEventListener('loadeddata', onFrameReady);
    v.addEventListener('seeked', onFrameReady);
    return () => {
      v.removeEventListener('loadeddata', onFrameReady);
      v.removeEventListener('seeked', onFrameReady);
    };
  }, [filterPreviewMode, videoUrl, captureCurrentVideoFrameThumb]);

  const previewThumbSrc = useMemo(() => {
    if (filterPreviewMode === 'video') {
      if (liveVideoFrameThumb) return liveVideoFrameThumb;
      if (thumbnails.length > 0) {
        return thumbnails[Math.floor(thumbnails.length / 2)] || thumbnails[0];
      }
    }
    return nleSampleImg;
  }, [filterPreviewMode, liveVideoFrameThumb, thumbnails]);

  const openEditorTab = useCallback(
    (tab: VideoEditorTab, subTab?: StyleFxSubTab, openInspector = true) => {
      if (tab === 'color') {
        setActiveTab('fx');
        setFxPanelSection('color');
      } else if (tab === 'watermark') {
        setActiveTab('fx');
        setFxPanelSection('watermark');
      } else {
        setActiveTab(tab);
        if (subTab) setFxPanelSection(subTab);
      }
      if (openInspector && isPortraitMode) {
        setIsInspectorOpen(true);
      }
    },
    [isPortraitMode]
  );

  const handleSelectDockTab = useCallback(
    (tab: VideoEditorTab) => {
      const mappedSub: StyleFxSubTab | null =
        tab === 'color' ? 'color' : tab === 'watermark' ? 'watermark' : null;
      const resolvedTab: VideoEditorTab = mappedSub ? 'fx' : tab;
      if (mappedSub) {
        setFxPanelSection(mappedSub);
      }
      if (isPortraitMode) {
        if (
          resolvedTab === activeTab &&
          isInspectorOpen &&
          (!mappedSub || fxPanelSection === mappedSub)
        ) {
          setIsInspectorOpen(false);
          return;
        }
        setActiveTab(resolvedTab);
        setIsInspectorOpen(true);
      } else {
        setActiveTab(resolvedTab);
      }
    },
    [activeTab, fxPanelSection, isInspectorOpen, isPortraitMode]
  );

  // Initialize NLE Project State (with automatic legacy visualFx -> fxClips migration)
  const [project, setProject] = useState<NleProjectState>(() =>
    migrateLegacyVisualFxToClips(
      initialImportedProject ?? createInitialNleProject(file.name, 10, 30, lang === 'tr')
    )
  );
  const [historyState, setHistoryState] = useState<{
    entries: NleProjectState[];
    index: number;
  }>(() => ({
    entries: initialImportedProject ? [initialImportedProject] : [],
    index: initialImportedProject ? 0 : -1,
  }));
  const history = historyState.entries;
  const historyIdx = historyState.index;
  const projectRef = useRef<NleProjectState>(project);
  const historyStateRef = useRef(historyState);
  historyStateRef.current = historyState;
  const [customLookNameInput, setCustomLookNameInput] = useState('');
  const audioObjectUrlsRef = useRef<Set<string>>(new Set());
  const desktopKeyActionsRef = useRef<{
    togglePlay: () => void;
    stepFrame: (d: number) => void;
    undo: () => void;
    redo: () => void;
  }>({
    togglePlay: () => {},
    stepFrame: () => {},
    undo: () => {},
    redo: () => {},
  });
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);

  // Strict desktop-web detection: NEVER true on Android native app or touch phones/tablets
  const isDesktopWeb = useMemo(
    () =>
      !isNativeApp() &&
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches,
    []
  );
  projectRef.current = project;

  const [selectedClipId, setSelectedClipId] = useState<string>(
    () => initialImportedProject?.videoClips[0]?.id || 'clip-main-1'
  );
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const [selectedAudioId, setSelectedAudioId] = useState<string | null>('aud-orig-1');

  const notifyStatus = useCallback((msg: string) => {
    setStatusBanner(msg);
  }, []);

  useEffect(() => {
    if (!statusBanner) return;
    const timer = window.setTimeout(() => setStatusBanner(null), 3200);
    return () => window.clearTimeout(timer);
  }, [statusBanner]);

  useEffect(() => {
    if (!detachPromptClipId) return;
    const timer = window.setTimeout(() => setDetachPromptClipId(null), 4800);
    return () => window.clearTimeout(timer);
  }, [detachPromptClipId]);

  useEffect(() => {
    if (!detachPromptClipId) return;
    const vc = project.videoClips.find((c) => c.id === detachPromptClipId);
    if (!vc || vc.audioDetached) {
      setDetachPromptClipId(null);
    }
  }, [detachPromptClipId, project.videoClips]);

  const lastHistoryMetaRef = useRef<{key: string | null; at: number}>({key: null, at: 0});

  const resetHistoryState = useCallback((entry: NleProjectState) => {
    const next = {entries: [entry], index: 0};
    historyStateRef.current = next;
    lastHistoryMetaRef.current = {key: null, at: 0};
    setHistoryState(next);
  }, []);

  const pushHistoryEntry = useCallback(
    (entry: NleProjectState, seedPrevIfEmpty?: NleProjectState, coalesceKey?: string) => {
      const now = Date.now();
      const canCoalesce =
        Boolean(coalesceKey) &&
        lastHistoryMetaRef.current.key === coalesceKey &&
        now - lastHistoryMetaRef.current.at < 900;
      lastHistoryMetaRef.current = {key: coalesceKey ?? null, at: now};

      setHistoryState((prev) => {
        if (
          canCoalesce &&
          prev.entries.length >= 2 &&
          prev.index === prev.entries.length - 1
        ) {
          const nextEntries = [...prev.entries.slice(0, -1), entry];
          const nextState = {entries: nextEntries, index: nextEntries.length - 1};
          historyStateRef.current = nextState;
          return nextState;
        }
        const baseEntries =
          prev.entries.length === 0 && seedPrevIfEmpty
            ? [seedPrevIfEmpty]
            : prev.entries.slice(0, prev.index + 1);
        const nextEntries = [...baseEntries.slice(-35), entry];
        const nextState = {entries: nextEntries, index: nextEntries.length - 1};
        historyStateRef.current = nextState;
        return nextState;
      });
    },
    []
  );

  const commitProject = useCallback(
    (
      updater: NleProjectState | ((prev: NleProjectState) => NleProjectState),
      coalesceKey?: string
    ) => {
      const prev = projectRef.current;
      const next = typeof updater === 'function' ? updater(prev) : updater;
      if (next === prev) return;
      const updated = {...next, updatedAt: Date.now()};
      projectRef.current = updated;
      setProject(updated);
      pushHistoryEntry(updated, prev, coalesceKey);
      userEditedRef.current = true;
      setHasUnsavedChanges(true);
    },
    [pushHistoryEntry]
  );

  const commitDragSnapshot = useCallback(() => {
    const snap = {...projectRef.current, updatedAt: Date.now()};
    projectRef.current = snap;
    lastHistoryMetaRef.current = {key: null, at: 0};
    pushHistoryEntry(snap);
    userEditedRef.current = true;
    setHasUnsavedChanges(true);
  }, [pushHistoryEntry]);

  // Sync device orientation and viewport dimensions + enforce Portrait Lock on mobile devices
  useEffect(() => {
    const onResize = () => {
      const vw = window.visualViewport?.width ?? window.innerWidth;
      const vh = window.visualViewport?.height ?? window.innerHeight;
      setViewportWidth(vw);
      setViewportHeight(vh);
      setIsPortraitMode(vh >= vw);
      if (vh >= vw) {
        setOrientationLockHint(false);
      }
    };
    onResize();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
    };
  }, []);

  // Automatically lock screen orientation to Portrait ONLY on compact phones (never tablets sw600dp+),
  // and restore the user's global orientation preference cleanly on exit.
  useEffect(() => {
    const initW = window.visualViewport?.width ?? window.innerWidth;
    const initH = window.visualViewport?.height ?? window.innerHeight;
    const isTabletDevice = Math.min(initW, initH) >= 600;
    const shouldLockPortrait =
      !isTabletDevice &&
      (isNativeApp() ||
        initW < 900 ||
        initH < 600 ||
        Boolean(window.matchMedia?.('(pointer: coarse)').matches));
    if (!shouldLockPortrait) return;
    applyScreenOrientationPref('portrait').catch(() => {});
    return () => {
      const savedPref = loadPrefs().screenOrientationLock ?? 'auto';
      applyScreenOrientationPref(savedPref).catch(() => {});
    };
  }, []);

  // Pause active playback & close overlays whenever mobile landscape warning blocks the editor
  useEffect(() => {
    if (!isMobileLandscapeBlocked) return;
    try {
      videoRef.current?.pause();
      v2VideoRef.current?.pause();
      compareVideoRef.current?.pause();
    } catch {
      // Ignore pause errors
    }
    setIsPlaying(false);
    setWheelMenuOpen(false);
    setExpEditorLauncherOpen(false);
    applyScreenOrientationPref('portrait').catch(() => {});
  }, [isMobileLandscapeBlocked]);

  const requestPortraitRelock = async () => {
    await applyScreenOrientationPref('portrait').catch(() => {});
    window.setTimeout(() => {
      const vw = window.visualViewport?.width ?? window.innerWidth;
      const vh = window.visualViewport?.height ?? window.innerHeight;
      if (vw > vh) {
        setOrientationLockHint(true);
      } else {
        setOrientationLockHint(false);
        setLandscapeLockNoticeOpen(false);
      }
    }, 280);
  };

  const toggleOrientationLock = async () => {
    // On mobile/touch devices, lock landscape transitions and inform the user that portrait is recommended
    if (isMobileEditorContext) {
      await applyScreenOrientationPref('portrait').catch(() => {});
      setLandscapeLockNoticeOpen(true);
      return;
    }
    const nextPortrait = !isPortraitMode;
    setIsPortraitMode(nextPortrait);
    try {
      const scr = window.screen as Screen & {
        orientation?: {lock?: (mode: string) => Promise<void>};
      };
      if (scr.orientation?.lock) {
        await scr.orientation.lock(nextPortrait ? 'portrait' : 'landscape');
      }
    } catch {
      // Responsive layout switches immediately even if browser blocks screen lock
    }
  };

  // Load source video blob URL & register in multi-source Media Library
  useEffect(() => {
    hasInitializedMetadataRef.current = false;
    clearSecondaryMediaBlobs();
    clearAudioClipBlobs();
    clearProxyCache();
    // Launch file is the source again (fresh project or a different file picked).
    projectSourceFileRef.current = null;
    registerMediaAssetBlob(PRIMARY_MEDIA_ID, file.file, file.name);
    const url = URL.createObjectURL(file.file);
    setVideoUrl(url);
    // Drop any blob URL adopted by a previously opened saved project: it belonged to THAT project's
    // bundled source and would otherwise be revived by the unmount cleanup during the next load.
    if (pendingRelinkSrcRef.current) {
      if (pendingRelinkSrcRef.current !== url) URL.revokeObjectURL(pendingRelinkSrcRef.current);
      pendingRelinkSrcRef.current = null;
    }
    setRelinkedVideoUrl(null);
    const cached = getCachedProxyUrl(file, '480') ?? getCachedProxyUrl(file, '720');
    setProxyUrl(cached?.url ?? null);
    setIsProxyEnabled(false);
    setHasUnsavedChanges(false);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    return () => {
      // Real project URLs are owned by pendingRelinkSrcRef (replaced on every load / unmount);
      // revoking them on the dependency change could hit a URL that the current render still uses.
      // Cleanup keeps only the pre-existing 'URL.revokeObjectURL(relinkedVideoUrl)' behaviour for
      // cases where the caller replaced the value.
      if (!relinkedVideoUrl) return;
      if (pendingRelinkSrcRef.current === relinkedVideoUrl) return;
      try {
        URL.revokeObjectURL(relinkedVideoUrl);
      } catch {
        // Ignore
      }
    };
  }, [relinkedVideoUrl]);

  // The project source URL lives in a ref; drop it when the editor unmounts.
  useEffect(() => {
    return () => {
      const src = pendingRelinkSrcRef.current;
      pendingRelinkSrcRef.current = null;
      if (src) {
        try {
          URL.revokeObjectURL(src);
        } catch {
          // Ignore
        }
      }
    };
  }, []);

  // Revoke all imported external audio, voiceover, proxy & secondary V2-V5 video Blob URLs on editor unmount
  useEffect(() => {
    return () => {
      audioObjectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      audioObjectUrlsRef.current.clear();
      clearSecondaryMediaBlobs();
      clearAudioClipBlobs();
      clearProxyCache();
    };
  }, []);

  const proxyRecommendation = useMemo(
    () => evaluateProxyRecommendation(videoMeta.w, videoMeta.h, file.size),
    [videoMeta.w, videoMeta.h, file.size]
  );

  const isLargeSourceVideo = file.size >= 80 * 1024 * 1024;

  const primaryPreviewVideoSrc = useMemo(() => {
    if (isProxyEnabled && proxyUrl) return proxyUrl;
    if (relinkedVideoUrl) return relinkedVideoUrl;
    return videoUrl;
  }, [isProxyEnabled, proxyUrl, relinkedVideoUrl, videoUrl]);

  useEffect(() => {
    setVideoPlaybackError(null);
  }, [primaryPreviewVideoSrc]);

  useEffect(() => {
    setFilmstripDecodingPaused(isPlaying && isLargeSourceVideo && !isProxyEnabled);
    return () => {
      setFilmstripDecodingPaused(false);
    };
  }, [isPlaying, isLargeSourceVideo, isProxyEnabled]);

  // Build filmstrip source descriptors for V1 + V2–V5 clips (tracks primary, proxy, relink & secondary media assets)
  const filmstripSources = useMemo(() => {
    const map = new Map<string, FilmstripSourceDescriptor>();
    if (primaryPreviewVideoSrc) {
      map.set(PRIMARY_MEDIA_ID, {
        mediaId: PRIMARY_MEDIA_ID,
        url: primaryPreviewVideoSrc,
        versionKey: `primary:${file.name}:${file.size}:${isProxyEnabled ? 'px' : relinkedVideoUrl ? 'relink' : 'orig'}:${videoMeta.w}x${videoMeta.h}:${Math.round((duration || 0) * 100)}`,
        durationSec: Math.max(0.2, duration || 10),
        width: videoMeta.w || 1280,
        height: videoMeta.h || 720,
      });
    }
    for (const asset of project.mediaAssets || []) {
      if (!asset.id || asset.id === PRIMARY_MEDIA_ID) continue;
      const url = getMediaAssetUrl(asset.id);
      if (!url) continue;
      map.set(asset.id, {
        mediaId: asset.id,
        url,
        versionKey: `${asset.id}:${asset.name}:${asset.size}:${asset.width}x${asset.height}`,
        durationSec: Math.max(0.2, asset.durationSec || 6),
        width: asset.width || 1280,
        height: asset.height || 720,
      });
    }
    for (const clip of project.videoClips) {
      const mid = getClipMediaId(clip);
      if (!map.has(mid) && mid !== PRIMARY_MEDIA_ID) {
        const fallbackUrl = getMediaAssetUrl(mid);
        if (fallbackUrl) {
          map.set(mid, {
            mediaId: mid,
            url: fallbackUrl,
            versionKey: `${mid}:fallback`,
            durationSec: Math.max(0.5, clip.sourceEnd || 6),
            width: videoMeta.w || 1280,
            height: videoMeta.h || 720,
          });
        }
      }
    }
    return map;
  }, [
    primaryPreviewVideoSrc,
    file.name,
    file.size,
    isProxyEnabled,
    relinkedVideoUrl,
    videoMeta.w,
    videoMeta.h,
    duration,
    project.mediaAssets,
    project.videoClips,
  ]);

  useEffect(() => {
    return () => {
      clearFilmstripCache();
      const rec = mediaRecorderRef.current;
      if (rec) {
        try {
          if (rec.state !== 'inactive') rec.stop();
          rec.stream?.getTracks().forEach((tr) => tr.stop());
        } catch {
          // Ignore unmount stop errors
        }
        mediaRecorderRef.current = null;
      }
    };
  }, []);

  // Generate lightweight overview thumbnails for Filter/LUT sample preview & Media Bin card
  useEffect(() => {
    if (!videoUrl) return;
    let cancelled = false;
    const isLarge = file.size >= 80 * 1024 * 1024;
    const extractFrames = async () => {
      if (isLarge) {
        // Let the main <video> acquire the hardware MediaCodec decoder first on Android WebView
        await new Promise<void>((resolve) => setTimeout(resolve, 900));
        if (cancelled) return;
      }
      const vid = document.createElement('video');
      try {
        vid.src = videoUrl;
        vid.muted = true;
        vid.playsInline = true;
        vid.preload = 'metadata';
        await new Promise<void>((resolve) => {
          const done = () => resolve();
          vid.addEventListener('loadeddata', done, {once: true});
          vid.addEventListener('error', done, {once: true});
          setTimeout(done, isLarge ? 3500 : 2500);
        });
        if (cancelled || !Number.isFinite(vid.duration) || vid.duration <= 0) return;

        const count = isLarge ? 4 : 10;
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 144;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';

        const brightFrames: string[] = [];
        const fallbackFrames: string[] = [];
        for (let i = 0; i < count; i++) {
          if (cancelled) return;
          const targetTime = Math.min(
            vid.duration - 0.05,
            Math.max(0.12, ((i + 0.35) / count) * vid.duration)
          );
          vid.currentTime = targetTime;
          await new Promise<void>((resolve) => {
            const onSeeked = () => resolve();
            vid.addEventListener('seeked', onSeeked, {once: true});
            setTimeout(onSeeked, isLarge ? 1400 : 1100);
          });
          if (vid.readyState < 2) continue;
          ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
          try {
            const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
            if (!isCanvasMostlyBlack(ctx, canvas.width, canvas.height)) {
              brightFrames.push(dataUrl);
            } else {
              fallbackFrames.push(dataUrl);
            }
          } catch {
            break;
          }
        }
        const finalFrames = brightFrames.length > 0 ? brightFrames : fallbackFrames;
        if (!cancelled && finalFrames.length > 0) {
          setThumbnails(finalFrames);
        }
      } finally {
        try {
          vid.pause();
          vid.removeAttribute('src');
          vid.load();
        } catch {
          // Ignore decoder release issues
        }
      }
    };
    void extractFrames();
    return () => {
      cancelled = true;
    };
  }, [videoUrl]);

  // Extract real waveform progressively:
  // 1) Instant (~15-30ms) MP4 moov/stsz energy profile for immediate display (even on 5+ min / 250MB+ videos)
  // 2) Low-RAM 8 kHz mono OfflineAudioContext PCM RMS refinement in the background
  useEffect(() => {
    let cancelled = false;
    setRealWaveformBars(null);
    setWaveformStatus('loading');
    void extractRealAudioWaveformProgressive(getActiveSourceFile(), 112, (quickBars) => {
      if (cancelled) return;
      if (quickBars.length > 0 && quickBars.some((b) => b > 0.015)) {
        setRealWaveformBars(quickBars);
        setWaveformStatus('ready');
      }
    }).then((bars) => {
      if (cancelled) return;
      if (bars && bars.length > 0 && bars.some((b) => b > 0.015)) {
        setRealWaveformBars(bars);
        setWaveformStatus('ready');
      } else {
        setRealWaveformBars([]);
        setWaveformStatus('silent');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [file, relinkedVideoUrl]);

  // Keyboard shortcuts: Escape works on all devices; ?, Ctrl/Cmd+Z, Ctrl/Cmd+Y, Space, Arrows on desktop web
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (showShortcutsModal) {
          e.preventDefault();
          setShowShortcutsModal(false);
        } else if (wheelMenuOpen) {
          e.preventDefault();
          setWheelMenuOpen(false);
        } else if (expEditorLauncherOpen) {
          e.preventDefault();
          setExpEditorLauncherOpen(false);
        } else if (showExportConfirm) {
          e.preventDefault();
          setShowExportConfirm(false);
        } else if (seamTransition) {
          e.preventDefault();
          setSeamTransition(null);
        } else if (itemPopup) {
          e.preventDefault();
          setItemPopup(null);
        } else if (showUnsavedExitDialog) {
          e.preventDefault();
          setShowUnsavedExitDialog(false);
        } else if (showProjectsModal) {
          e.preventDefault();
          setShowProjectsModal(false);
        } else if (isFullscreenPreview) {
          e.preventDefault();
          setIsFullscreenPreview(false);
        }
        return;
      }

      if (!isDesktopWeb) return;
      if (isTyping) return;

      if (e.key === '?' && !isPortraitMode) {
        e.preventDefault();
        setShowShortcutsModal((v) => !v);
        return;
      }

      if (e.code === 'Space' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        desktopKeyActionsRef.current.togglePlay();
        return;
      }

      if (e.key === 'ArrowLeft' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        desktopKeyActionsRef.current.stepFrame(-1);
        return;
      }

      if (e.key === 'ArrowRight' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        desktopKeyActionsRef.current.stepFrame(1);
        return;
      }

      if (e.ctrlKey || e.metaKey) {
        const lower = e.key.toLowerCase();
        if (lower === 'z' && !e.shiftKey) {
          e.preventDefault();
          desktopKeyActionsRef.current.undo();
          return;
        }
        if (lower === 'y' || (lower === 'z' && e.shiftKey)) {
          e.preventDefault();
          desktopKeyActionsRef.current.redo();
          return;
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isDesktopWeb,
    isPortraitMode,
    showShortcutsModal,
    wheelMenuOpen,
    expEditorLauncherOpen,
    showExportConfirm,
    seamTransition,
    itemPopup,
    showUnsavedExitDialog,
    showProjectsModal,
    isFullscreenPreview,
  ]);

  // Hydrate IndexedDB project list on mount & when modal opens
  useEffect(() => {
    let cancelled = false;
    void listNleProjectsIdb()
      .then((list) => {
        if (!cancelled) setSavedProjects(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [showProjectsModal]);

  const waveformBars = realWaveformBars ?? [];

  const totalTimelineDur = useMemo(() => {
    let maxEnd = computeTotalTimelineDuration(project.videoClips, duration || 10);
    for (const a of project.audioClips) {
      if (a.kind === 'original') continue;
      const end = a.timelineStart + audioClipTimelineDuration(a);
      if (end > maxEnd) maxEnd = end;
    }
    for (const t of project.textClips) {
      const end = t.timelineStart + Math.max(0.25, t.durationSec);
      if (end > maxEnd) maxEnd = end;
    }
    return Math.max(0.5, Number(maxEnd.toFixed(4)));
  }, [project.videoClips, project.audioClips, project.textClips, duration]);

  // Decoupled timeline canvas span: shrinking a clip to 0.15s NEVER collapses the ruler or traps the clip.
  // The span must follow the REAL content: a fixed 8s/10s floor used to lay a 5s project across a
  // 10s ruler (ruler showed 00:00..00:10 while the video ended at 00:05), so every clip looked half
  // size and its right edge sat mid-screen, making over-drags very easy.
  const canvasDuration = useMemo(() => {
    // Follow the real trimmed timeline duration (not raw un-trimmed file `duration`) once clips exist
    const contentSpan =
      project.videoClips.length > 0
        ? Math.max(0.5, totalTimelineDur)
        : Math.max(0.5, totalTimelineDur, duration || 0);
    // ~10% breathing room (min 0.5s) so the last clip edge stays grabbable at the right edge.
    const padding = Math.max(0.5, contentSpan * 0.1);
    const baseSpan = Math.max(2, Number((contentSpan + padding).toFixed(2)));
    // When zoomed out below 1x (e.g. 0.5x, 0.25x), keep the timeline track & top time ruler full 100% width
    // while expanding the visible time scale proportionally so the clip shrinks smoothly and the ruler stays fixed & full-width.
    if (timelineZoom < 1) {
      return Number((baseSpan / Math.max(0.1, timelineZoom)).toFixed(2));
    }
    return baseSpan;
  }, [duration, totalTimelineDur, project.videoClips.length, timelineZoom]);

  const selectedClip: TimelineVideoClip | undefined = useMemo(
    () =>
      project.videoClips.find((c) => c.id === selectedClipId) ||
      findVideoClipAtTime(project.videoClips, playhead, 0) ||
      project.videoClips[0],
    [project.videoClips, selectedClipId, playhead]
  );

  const activeTimelineClip = useMemo(
    () => findMainVideoClipAtTime(project.videoClips, playhead),
    [project.videoClips, playhead]
  );

  const activeV2Clip = useMemo(
    () => findOverlayVideoClipAtTime(project.videoClips, playhead),
    [project.videoClips, playhead]
  );

  const isInGap = useMemo(
    () =>
      !activeTimelineClip &&
      project.videoClips.some((c) => !isClipPipOverlay(c)),
    [activeTimelineClip, project.videoClips]
  );

  const activePreviewVideoSrc = useMemo(() => {
    const targetClip = activeTimelineClip;
    if (targetClip) {
      const mid = getClipMediaId(targetClip);
      if (mid !== PRIMARY_MEDIA_ID) {
        const secUrl = getMediaAssetUrl(mid);
        if (secUrl) return secUrl;
      }
    }
    return primaryPreviewVideoSrc;
  }, [activeTimelineClip, primaryPreviewVideoSrc]);

  const activeV2VideoSrc = useMemo(() => {
    if (!activeV2Clip) return null;
    const mid = getClipMediaId(activeV2Clip);
    if (mid === PRIMARY_MEDIA_ID) return primaryPreviewVideoSrc;
    return getMediaAssetUrl(mid) ?? primaryPreviewVideoSrc;
  }, [activeV2Clip, primaryPreviewVideoSrc]);

  const activePipClips = useMemo(
    () => findAllOverlayVideoClipsAtTime(project.videoClips, playhead),
    [project.videoClips, playhead]
  );

  const resolveClipVideoSrc = useCallback(
    (clip: TimelineVideoClip): string | null => {
      const mid = getClipMediaId(clip);
      if (mid === PRIMARY_MEDIA_ID) return primaryPreviewVideoSrc;
      return getMediaAssetUrl(mid) ?? primaryPreviewVideoSrc;
    },
    [primaryPreviewVideoSrc]
  );

  const activeTextOverlays = useMemo(
    () =>
      project.textClips.filter(
        (tItem) =>
          tItem.text.trim().length > 0 &&
          playhead >= tItem.timelineStart &&
          playhead <= tItem.timelineStart + tItem.durationSec
      ),
    [project.textClips, playhead]
  );

  const selectedTextClip: TimelineTextClip | undefined = useMemo(
    () => project.textClips.find((tItem) => tItem.id === selectedTextId) || project.textClips[0],
    [project.textClips, selectedTextId]
  );

  const handleLoadedMetadata = () => {
    const v = videoRef.current;
    if (!v) return;
    setVideoPlaybackError(null);

    // On multi-source clip switches after initial boot, just honor pending seek without resetting project!
    if (hasInitializedMetadataRef.current) {
      const pending = pendingSourceSeekRef.current;
      if (pending) {
        pendingSourceSeekRef.current = null;
        if (pending.playbackRate !== undefined) {
          v.playbackRate = pending.playbackRate;
        }
        if (pending.muted !== undefined) {
          v.muted = pending.muted;
        }
        if (pending.volume !== undefined) {
          v.volume = pending.volume;
        }
        try {
          v.currentTime = Math.max(0, Math.min(v.duration || 3600, pending.time));
        } catch {
          // Ignore seek errors
        }
        if (pending.autoplay) {
          lockSeamHop(280);
          const onSeekDone = () => {
            seamHopLockRef.current = false;
          };
          v.addEventListener('seeked', onSeekDone, {once: true});
          void v.play().catch(() => {});
        } else {
          seamHopLockRef.current = false;
        }
      }
      return;
    }

    hasInitializedMetadataRef.current = true;
    const d = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 10;
    const vw = v.videoWidth || 1280;
    const vh = v.videoHeight || 720;
    setDuration(d);
    setVideoMeta({w: vw, h: vh});

    if (initialImportedProject) {
      setPlayhead(0);
      try {
        v.currentTime = 0.001;
      } catch {
        // Ignore initial seek errors
      }
      return;
    }

    if (draftRestoredRef.current || userEditedRef.current) {
      setPlayhead(0);
      try {
        v.currentTime = 0.001;
      } catch {
        // Ignore initial seek errors
      }
      return;
    }

    const initialProj = createInitialNleProject(file.name, d, 30, lang === 'tr');
    if (initialProj.mediaAssets?.[0]) {
      initialProj.mediaAssets[0].size = file.size;
      initialProj.mediaAssets[0].width = vw;
      initialProj.mediaAssets[0].height = vh;
      initialProj.mediaAssets[0].mime = file.file.type || 'video/mp4';
    }
    if (initialPreset) {
      if (initialPreset.cropAspect) initialProj.aspectRatio = initialPreset.cropAspect;
      if (initialPreset.rotateDeg !== undefined) initialProj.rotateDeg = initialPreset.rotateDeg;
      if (initialPreset.format) initialProj.exportSettings.format = initialPreset.format;
      if (initialPreset.speed && initialProj.videoClips[0]) {
        initialProj.videoClips[0].speed = initialPreset.speed;
      }
      if (initialPreset.mute !== undefined) {
        initialProj.masterMuted = initialPreset.mute;
      }
      if (initialPreset.effect) {
        initialProj.effectMode = initialPreset.effect;
      }
    }
    projectRef.current = initialProj;
    setProject(initialProj);
    resetHistoryState(initialProj);
    setSelectedClipId(initialProj.videoClips[0]?.id || 'clip-main-1');
    setPlayhead(0);
    try {
      v.currentTime = 0.001;
    } catch {
      // Ignore initial seek errors
    }
  };

  // Keep HTML5 <video> element synchronized with multi-source & multi-clip V1 timeline
  const handleTimeUpdate = (forceAtEnd = false) => {
    const v = videoRef.current;
    if (!v || !isPlaying || isInGap) return;
    // A seam hop or cross-source swap is still in flight or the element is mid-seek; wait until it lands.
    if (!forceAtEnd && (seamHopLockRef.current || v.seeking || pendingSourceSeekRef.current !== null)) {
      return;
    }
    const loadedSrc = v.currentSrc || v.src || '';
    const clipMatchesLoadedSrc = (c: TimelineVideoClip) => {
      const expected = resolveClipVideoSrc(c);
      if (!expected || !loadedSrc) return true;
      return loadedSrc === expected || loadedSrc.endsWith(expected);
    };
    // GUARD: On a cross-source seam, activeTimelineClip switches to the NEXT clip immediately via
    // setPlayhead, while the <video> element still holds the OUTGOING clip's src & currentTime (e.g. 1:40).
    // Never map the outgoing video's currentTime onto the incoming clip's timelineStart!
    if (activeTimelineClip && !clipMatchesLoadedSrc(activeTimelineClip)) {
      return;
    }
    // GUARD: On a same-source seam the playhead jumps to the next clip's timelineStart while the <video>
    // still holds the previous clip's sourceEnd. The element's own source range is the ground truth.
    const srcNow = v.currentTime;
    const isInsideSource = (c: TimelineVideoClip) =>
      srcNow >= c.sourceStart - 0.05 && srcNow <= c.sourceEnd + 0.05;
    let currentClip = activeTimelineClip;
    // CRITICAL FIX: HTML5 timeupdate fires every ~250ms, so when playback crosses a trimmed clip's
    // sourceEnd (e.g. 10.00s -> 10.22s), srcNow > sourceEnd is EXPECTED — we MUST NOT return early
    // or the video will keep playing all the way to the raw file's end (e.g. 60s)!
    const passedActiveClipEnd =
      Boolean(currentClip) &&
      !currentClip!.isFreezeFrame &&
      !currentClip!.reversed &&
      (forceAtEnd || v.ended || srcNow >= currentClip!.sourceEnd - 0.035);

    if (currentClip?.isFreezeFrame || currentClip?.reversed) {
      // Special-clock clips do not advance the element; keep the original branch behaviour.
    } else if (passedActiveClipEnd) {
      // Keep currentClip = activeTimelineClip so the end-of-clip / seam-hop / pause branch below runs!
    } else if (!currentClip || !isInsideSource(currentClip)) {
      const srcMatches = project.videoClips
        .filter(
          (c) =>
            !isClipPipOverlay(c) &&
            !c.isFreezeFrame &&
            clipMatchesLoadedSrc(c) &&
            isInsideSource(c)
        )
        .sort((a, b) => a.timelineStart - b.timelineStart);
      const mapped = timelineToSourceTime(project.videoClips, playhead, 0);
      currentClip =
        srcMatches.find((c) => c.id === mapped.clip?.id) ??
        srcMatches[0] ??
        (mapped.clip && clipMatchesLoadedSrc(mapped.clip) ? mapped.clip : null);
      if (!currentClip || srcNow < currentClip.sourceStart - 0.05) {
        // Only guard against stale pre-start seeks; past-end must fall through to stop/hop!
        return;
      }
    }
    if (!currentClip || currentClip.isFreezeFrame || currentClip.reversed) return;
    if (project.effectMode === 'boomerang' && boomerangPhaseRef.current === 'backward') return;

    const srcTime = v.currentTime;
    const clipOffset = sourceOffsetToTimelineOffset(
      currentClip,
      Math.max(0, srcTime - currentClip.sourceStart)
    );
    const nextTimelineTime = Math.max(0, currentClip.timelineStart + clipOffset);
    const currentEnd = clipTimelineEnd(currentClip);

    // Helper: hand off main <video> playback cleanly to a target clip at an exact targetTimelinePos
    const handoffMainPlaybackTo = (targetClip: TimelineVideoClip, targetTimelinePos: number) => {
      const curMid = getClipMediaId(currentClip!);
      const nextMid = getClipMediaId(targetClip);
      const nextRate = Math.min(4, Math.max(0.25, targetClip.speed));
      const targetRow = getClipAudioTrackRow(targetClip);
      const targetTrackAudioVisible = targetRow === 0 ? trackVisibility.a1 : trackVisibility.a2;
      const nextMuted =
        project.masterMuted ||
        !targetTrackAudioVisible ||
        targetClip.muted ||
        Boolean(targetClip.audioDetached) ||
        project.masterVolume === 0;
      const nextVol = Math.min(
        1,
        Math.max(0, (project.masterVolume / 100) * (targetClip.volume / 100))
      );
      const localOffset = Math.max(0, targetTimelinePos - targetClip.timelineStart);
      const entrySource = targetClip.isFreezeFrame
        ? targetClip.sourceStart
        : targetClip.reversed
          ? Math.max(
              targetClip.sourceStart,
              targetClip.sourceEnd - timelineOffsetToSourceOffset(targetClip, localOffset)
            )
          : Math.min(
              targetClip.sourceEnd,
              targetClip.sourceStart + timelineOffsetToSourceOffset(targetClip, localOffset)
            );

      captureOutgoingFrameForClip(v, targetClip.id, curMid !== nextMid);
      lockSeamHop(curMid !== nextMid ? 2400 : 140);
      if (curMid !== nextMid) {
        // Stop outgoing <video> immediately so it never fires stale timeupdate ticks while incoming src loads
        pauseVideoForSpecialClock(v);
      }
      setSelectedClipId(targetClip.id);
      setPlayhead(targetTimelinePos);
      v.playbackRate = nextRate;
      v.muted = nextMuted;
      v.volume = nextVol;
      if (targetClip.isFreezeFrame || targetClip.reversed) {
        pauseVideoForSpecialClock(v);
        if (curMid !== nextMid) {
          pendingSourceSeekRef.current = {
            time: entrySource,
            autoplay: false,
            playbackRate: nextRate,
            muted: nextMuted,
            volume: nextVol,
          };
        } else {
          v.currentTime = entrySource;
        }
        return;
      }
      if (curMid !== nextMid) {
        pendingSourceSeekRef.current = {
          time: entrySource,
          autoplay: true,
          playbackRate: nextRate,
          muted: nextMuted,
          volume: nextVol,
        };
      } else {
        if (
          Math.abs(v.currentTime - entrySource) > 0.04 ||
          v.currentTime < targetClip.sourceStart ||
          v.paused ||
          v.ended
        ) {
          v.currentTime = entrySource;
        }
        if (v.paused || v.ended) {
          void v.play().catch(() => {});
        }
      }
    };

    const visibleMainClips = project.videoClips.filter(
      (c) => !isClipPipOverlay(c) && (trackVisibility.v2 || getClipTrackIndex(c) === 0)
    );

    // Check if an overlapping higher-track normal clip (e.g. V2 over V1) begins during currentClip
    if (!forceAtEnd && !v.ended && srcTime < currentClip.sourceEnd - 0.035) {
      const curTrack = getClipTrackIndex(currentClip);
      const incomingOverlap = visibleMainClips
        .filter(
          (c) =>
            c.id !== currentClip!.id &&
            getClipTrackIndex(c) > curTrack &&
            c.timelineStart > currentClip!.timelineStart + 0.02 &&
            c.timelineStart < currentEnd - 0.02 &&
            nextTimelineTime >= c.timelineStart - 0.035
        )
        .sort((a, b) => a.timelineStart - b.timelineStart || getClipTrackIndex(b) - getClipTrackIndex(a))[0];
      if (incomingOverlap) {
        handoffMainPlaybackTo(incomingOverlap, incomingOverlap.timelineStart);
        return;
      }
    }

    if (forceAtEnd || v.ended || srcTime >= currentClip.sourceEnd - 0.035) {
      // First check if an underlying/overlapping visible clip (e.g., V1 continuing beneath a finished V2 clip) is active right after currentEnd
      const resumeClip = findMainVideoClipAtTime(
        visibleMainClips.filter((c) => c.id !== currentClip!.id),
        currentEnd + 0.015
      );
      if (resumeClip && currentEnd + 0.015 < clipTimelineEnd(resumeClip) - 0.02) {
        handoffMainPlaybackTo(resumeClip, Number((currentEnd + 0.015).toFixed(4)));
        return;
      }

      const mainSorted = [...visibleMainClips].sort(
        (a, b) => a.timelineStart - b.timelineStart || getClipTrackIndex(b) - getClipTrackIndex(a)
      );
      const nextClip =
        mainSorted.find(
          (c) => c.id !== currentClip!.id && c.timelineStart >= currentEnd - 0.04
        ) ?? null;

      if (nextClip) {
        // If there is a real black gap before nextClip, step into gap so rAF clock plays black accurately
        if (nextClip.timelineStart - currentEnd > 0.06) {
          lockSeamHop();
          pauseVideoForSpecialClock(v);
          setPlayhead(Number((currentEnd + 0.02).toFixed(4)));
          return;
        }
        handoffMainPlaybackTo(nextClip, nextClip.timelineStart);
      } else if (project.effectMode === 'boomerang') {
        lockSeamHop();
        boomerangPhaseRef.current = 'backward';
        pauseVideoForSpecialClock(v);
        setPlayhead(Math.max(0, currentEnd - 0.01));
      } else if (project.effectMode === 'loop' && mainSorted[0]) {
        const firstClip = mainSorted[0];
        const curMid = getClipMediaId(currentClip);
        const firstMid = getClipMediaId(firstClip);
        const firstRate = Math.min(4, Math.max(0.25, firstClip.speed));
        const firstRow = getClipAudioTrackRow(firstClip);
        const firstTrackAudioVisible = firstRow === 0 ? trackVisibility.a1 : trackVisibility.a2;
        const firstMuted =
          project.masterMuted ||
          !firstTrackAudioVisible ||
          firstClip.muted ||
          Boolean(firstClip.audioDetached) ||
          project.masterVolume === 0;
        const firstVol = Math.min(
          1,
          Math.max(0, (project.masterVolume / 100) * (firstClip.volume / 100))
        );
        captureOutgoingFrameForClip(v, firstClip.id, curMid !== firstMid);
        lockSeamHop(curMid !== firstMid ? 900 : 120);
        setSelectedClipId(firstClip.id);
        setPlayhead(firstClip.timelineStart);
        v.playbackRate = firstRate;
        v.muted = firstMuted;
        v.volume = firstVol;
        const entrySource = firstClip.reversed ? firstClip.sourceEnd : firstClip.sourceStart;
        if (firstClip.isFreezeFrame || firstClip.reversed) {
          pauseVideoForSpecialClock(v);
          if (curMid !== firstMid) {
            pendingSourceSeekRef.current = {
              time: entrySource,
              autoplay: false,
              playbackRate: firstRate,
              muted: firstMuted,
              volume: firstVol,
            };
          } else {
            v.currentTime = entrySource;
          }
        } else if (curMid !== firstMid) {
          pendingSourceSeekRef.current = {
            time: entrySource,
            autoplay: true,
            playbackRate: firstRate,
            muted: firstMuted,
            volume: firstVol,
          };
        } else {
          v.currentTime = entrySource;
          void v.play().catch(() => {});
        }
      } else {
        v.pause();
        setIsPlaying(false);
        const firstClip = mainSorted[0];
        if (firstClip) {
          setPlayhead(firstClip.timelineStart);
          const entrySource = firstClip.reversed ? firstClip.sourceEnd : firstClip.sourceStart;
          if (getClipMediaId(firstClip) !== getClipMediaId(currentClip)) {
            pendingSourceSeekRef.current = {time: entrySource, autoplay: false};
          } else {
            v.currentTime = entrySource;
          }
        }
      }
    } else {
      setPlayhead(Math.min(totalTimelineDur, nextTimelineTime));
    }
  };

  const handleVideoEnded = () => {
    handleTimeUpdate(true);
  };

  const handleTimeUpdateRef = useRef(handleTimeUpdate);
  handleTimeUpdateRef.current = handleTimeUpdate;

  // Clamp playhead if trimming shortened totalTimelineDur below current playhead
  useEffect(() => {
    if (!isPlaying && playhead > totalTimelineDur + 0.001) {
      setPlayhead(totalTimelineDur);
    }
  }, [isPlaying, playhead, totalTimelineDur]);

  // Real-time rAF clock for black gaps, Freeze Frames, Reversed clips, and Boomerang return phase
  const isSpecialClockActive = Boolean(
    isPlaying &&
      (isInGap ||
        activeTimelineClip?.isFreezeFrame ||
        activeTimelineClip?.reversed ||
        (project.effectMode === 'boomerang' && boomerangPhaseRef.current === 'backward'))
  );
  isSpecialClockActiveRef.current = isSpecialClockActive;

  // Frame-accurate (~16ms) end-of-clip guard for normal playback so trimmed clips NEVER overshoot
  // between HTML5 <video> timeupdate's 250ms ticks
  useEffect(() => {
    if (!isPlaying || isSpecialClockActive) return;
    let rafId = 0;
    const pollEnd = () => {
      const v = videoRef.current;
      if (
        v &&
        !v.paused &&
        !v.seeking &&
        !seamHopLockRef.current &&
        pendingSourceSeekRef.current === null
      ) {
        const clip = activeTimelineClip;
        const expectedUrl = clip ? resolveClipVideoSrc(clip) : null;
        const loadedUrl = v.currentSrc || v.src || '';
        const srcSynced = !expectedUrl || !loadedUrl || loadedUrl === expectedUrl || loadedUrl.endsWith(expectedUrl);
        if (clip && srcSynced && (v.ended || v.currentTime >= clip.sourceEnd - 0.025)) {
          handleTimeUpdateRef.current(v.ended);
        }
      }
      rafId = window.requestAnimationFrame(pollEnd);
    };
    rafId = window.requestAnimationFrame(pollEnd);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isPlaying, isSpecialClockActive, activeTimelineClip]);

  // P0 + BUG 1/2/5: Imperative 60fps clip animation driver — writes transform/opacity/filter/clipPath
  // directly to animStageRef.current.style during playback without triggering React setState per frame.
  // On pause or cleanup, `restorePausedTransform` resets all inline styles back to the exact paused state.
  useEffect(() => {
    const stageEl = animStageRef.current;
    if (!stageEl) return;

    const composeAnimTransform = (anim: ReturnType<typeof evaluateClipAnimation>): string => {
      if (!anim.isActive) return 'translateZ(0)';
      const tParts: string[] = [];
      if (Math.abs(anim.extraRotateXDeg) > 0.05 || Math.abs(anim.extraRotateYDeg) > 0.05) {
        tParts.push('perspective(800px)');
        if (Math.abs(anim.extraRotateXDeg) > 0.05) {
          tParts.push(`rotateX(${anim.extraRotateXDeg.toFixed(1)}deg)`);
        }
        if (Math.abs(anim.extraRotateYDeg) > 0.05) {
          tParts.push(`rotateY(${anim.extraRotateYDeg.toFixed(1)}deg)`);
        }
      }
      if (
        Math.abs(anim.extraTranslateXPct) > 0.05 ||
        Math.abs(anim.extraTranslateYPct) > 0.05
      ) {
        tParts.push(
          `translate(${anim.extraTranslateXPct.toFixed(2)}%, ${anim.extraTranslateYPct.toFixed(2)}%)`
        );
      }
      if (Math.abs(anim.extraRotateDeg) > 0.05) {
        tParts.push(`rotate(${anim.extraRotateDeg.toFixed(1)}deg)`);
      }
      if (Math.abs(anim.extraSkewXDeg) > 0.05) {
        tParts.push(`skewX(${anim.extraSkewXDeg.toFixed(1)}deg)`);
      }
      const sx = anim.extraScale * anim.extraScaleX;
      const sy = anim.extraScale * anim.extraScaleY;
      if (Math.abs(sx - 1) > 0.002 || Math.abs(sy - 1) > 0.002) {
        tParts.push(`scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`);
      }
      tParts.push('translateZ(0)');
      return tParts.join(' ');
    };

    const restorePausedTransform = () => {
      const el = animStageRef.current;
      if (!el) return;
      el.style.opacity = '';
      el.style.filter = '';
      el.style.clipPath = '';
      if (compareOriginal || !activeTimelineClip) {
        el.style.transform = 'translateZ(0)';
        return;
      }
      const pausedTime = playheadRef.current;
      const localOffset = Math.max(0, pausedTime - activeTimelineClip.timelineStart);
      // BUG 5a: At exact clip start (p=0) while paused, keep frame visible rather than stuck at 0 opacity/wipe
      if (localOffset < 0.02) {
        el.style.transform = 'translateZ(0)';
        return;
      }
      const pausedAnim = evaluateClipAnimation(activeTimelineClip, pausedTime);
      el.style.transform = composeAnimTransform(pausedAnim);
    };

    if (!isPlaying || compareOriginal) {
      restorePausedTransform();
      return;
    }

    let rafId = 0;
    let wasActive = false;
    const driveAnimFrame = () => {
      const el = animStageRef.current;
      if (!el) return;
      const v = videoRef.current;
      let liveTimelineTime = playheadRef.current;
      const clip = activeTimelineClip;
      const expectedAnimUrl = clip ? resolveClipVideoSrc(clip) : null;
      const loadedAnimUrl = v ? v.currentSrc || v.src || '' : '';
      const animSrcSynced =
        !expectedAnimUrl ||
        !loadedAnimUrl ||
        loadedAnimUrl === expectedAnimUrl ||
        loadedAnimUrl.endsWith(expectedAnimUrl);
      if (
        !isSpecialClockActiveRef.current &&
        pendingSourceSeekRef.current === null &&
        animSrcSynced &&
        v &&
        clip &&
        !clip.isFreezeFrame &&
        !clip.reversed &&
        !v.seeking
      ) {
        const srcOffset = Math.max(0, v.currentTime - clip.sourceStart);
        liveTimelineTime = clip.timelineStart + sourceOffsetToTimelineOffset(clip, srcOffset);
      }

      const anim = evaluateClipAnimation(clip, liveTimelineTime);
      if (!anim.isActive) {
        if (wasActive) {
          wasActive = false;
          el.style.transform = 'translateZ(0)';
          el.style.opacity = '';
          el.style.filter = '';
          el.style.clipPath = '';
        }
      } else {
        wasActive = true;
        el.style.transform = composeAnimTransform(anim);
        el.style.opacity = String(Math.max(0, Math.min(1, anim.opacityMultiplier)).toFixed(3));
        const fParts: string[] = [];
        if (anim.extraBlurPx > 0.15) fParts.push(`blur(${anim.extraBlurPx.toFixed(2)}px)`);
        if (Math.abs(anim.extraBrightness - 1) > 0.02) {
          fParts.push(`brightness(${anim.extraBrightness.toFixed(2)})`);
        }
        el.style.filter = fParts.length > 0 ? fParts.join(' ') : '';
        el.style.clipPath = anim.clipPathInset
          ? `inset(${anim.clipPathInset.top.toFixed(1)}% ${anim.clipPathInset.right.toFixed(1)}% ${anim.clipPathInset.bottom.toFixed(1)}% ${anim.clipPathInset.left.toFixed(1)}%)`
          : '';
      }
      rafId = window.requestAnimationFrame(driveAnimFrame);
    };

    rafId = window.requestAnimationFrame(driveAnimFrame);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      restorePausedTransform();
    };
  }, [isPlaying, compareOriginal, activeTimelineClip]);

  useEffect(() => {
    if (!isSpecialClockActive) return;
    const v = videoRef.current;
    if (v && !v.paused && !isInGap) {
      pauseVideoForSpecialClock(v);
    }
    let rafId = 0;
    let lastTs = performance.now();
    let lastSeekTs = 0;
    let lastPlayheadStateSyncTs = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      const isBoomerangBack =
        project.effectMode === 'boomerang' && boomerangPhaseRef.current === 'backward';
      const prev = playheadRef.current;

      if (isBoomerangBack) {
        const next = prev - dt;
        if (next <= 0.01) {
          boomerangPhaseRef.current = 'forward';
          const firstV1 = [...project.videoClips]
            .filter((c) => !isClipPipOverlay(c) && (trackVisibility.v2 || getClipTrackIndex(c) === 0))
            .sort((a, b) => a.timelineStart - b.timelineStart || getClipTrackIndex(b) - getClipTrackIndex(a))[0];
          if (v && firstV1 && !firstV1.isFreezeFrame && !firstV1.reversed) {
            const entrySrc = firstV1.sourceStart;
            const targetUrl = resolveClipVideoSrc(firstV1);
            if (targetUrl && v.currentSrc !== targetUrl && v.src !== targetUrl) {
              pendingSourceSeekRef.current = {time: entrySrc, autoplay: true};
            } else {
              try {
                v.currentTime = entrySrc;
              } catch {
                // Ignore
              }
              void v.play().catch(() => {});
            }
          }
          const targetPos = firstV1?.timelineStart ?? 0;
          playheadRef.current = targetPos;
          lastPlayheadStateSyncTs = now;
          setPlayhead(targetPos);
          rafId = window.requestAnimationFrame(tick);
          return;
        }
        const mapped = timelineToSourceTime(project.videoClips, next, 0);
        if (v && mapped.clip && now - lastSeekTs >= 33) {
          lastSeekTs = now;
          if (Math.abs(v.currentTime - mapped.sourceTime) > 0.025) {
            try {
              v.currentTime = mapped.sourceTime;
            } catch {
              // Ignore
            }
          }
        }
        playheadRef.current = next;
        if (now - lastPlayheadStateSyncTs >= 55) {
          lastPlayheadStateSyncTs = now;
          setPlayhead(next);
        }
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      const next = prev + dt;
      const mainSorted = project.videoClips
        .filter((c) => !isClipPipOverlay(c) && (trackVisibility.v2 || getClipTrackIndex(c) === 0))
        .sort((a, b) => a.timelineStart - b.timelineStart || getClipTrackIndex(b) - getClipTrackIndex(a));

      if (next >= totalTimelineDur - 0.008) {
        if (project.effectMode === 'boomerang') {
          boomerangPhaseRef.current = 'backward';
          const targetPos = Math.max(0, totalTimelineDur - 0.01);
          playheadRef.current = targetPos;
          lastPlayheadStateSyncTs = now;
          setPlayhead(targetPos);
          rafId = window.requestAnimationFrame(tick);
          return;
        }
        if (project.effectMode === 'loop' && mainSorted[0]) {
          const firstClip = mainSorted[0];
          setSelectedClipId(firstClip.id);
          if (v && !firstClip.isFreezeFrame && !firstClip.reversed) {
            const entrySrc = firstClip.sourceStart;
            pendingSourceSeekRef.current = {time: entrySrc, autoplay: true};
            const targetUrl = resolveClipVideoSrc(firstClip);
            if (targetUrl && (v.currentSrc === targetUrl || v.src === targetUrl)) {
              try {
                v.currentTime = entrySrc;
              } catch {
                // Ignore
              }
              void v.play().catch(() => {});
            }
          }
          playheadRef.current = firstClip.timelineStart;
          lastPlayheadStateSyncTs = now;
          setPlayhead(firstClip.timelineStart);
          rafId = window.requestAnimationFrame(tick);
          return;
        }
        setIsPlaying(false);
        const firstClip = mainSorted[0];
        if (firstClip && v) {
          const entrySource = firstClip.reversed ? firstClip.sourceEnd : firstClip.sourceStart;
          const targetUrl = resolveClipVideoSrc(firstClip);
          if (targetUrl && v.currentSrc !== targetUrl && v.src !== targetUrl) {
            pendingSourceSeekRef.current = {time: entrySource, autoplay: false};
          } else {
            try {
              v.currentTime = entrySource;
            } catch {
              // Ignore
            }
          }
        }
        const resetPos = firstClip?.timelineStart ?? 0;
        playheadRef.current = resetPos;
        lastPlayheadStateSyncTs = now;
        setPlayhead(resetPos);
        return;
      }

      const curMain = findMainVideoClipAtTime(project.videoClips, prev);
      const nextMain = findMainVideoClipAtTime(project.videoClips, next);

      if (curMain && (curMain.isFreezeFrame || curMain.reversed)) {
        if (nextMain && nextMain.id !== curMain.id) {
          setSelectedClipId(nextMain.id);
          const mappedNext = timelineToSourceTime(project.videoClips, next, 0);
          if (!nextMain.isFreezeFrame && !nextMain.reversed && v) {
            pendingSourceSeekRef.current = {time: mappedNext.sourceTime, autoplay: true};
            if (getClipMediaId(nextMain) === getClipMediaId(curMain)) {
              try {
                v.currentTime = mappedNext.sourceTime;
              } catch {
                // Ignore
              }
              void v.play().catch(() => {});
            }
          }
        } else if (curMain.reversed && v && now - lastSeekTs >= 33) {
          lastSeekTs = now;
          const mappedRev = timelineToSourceTime(project.videoClips, next, 0);
          if (Math.abs(v.currentTime - mappedRev.sourceTime) > 0.025) {
            try {
              v.currentTime = mappedRev.sourceTime;
            } catch {
              // Ignore
            }
          }
        } else if (curMain.isFreezeFrame && v && Math.abs(v.currentTime - curMain.sourceStart) > 0.05) {
          try {
            v.currentTime = curMain.sourceStart;
          } catch {
            // Ignore
          }
        }
      } else if (isInGap && nextMain) {
        const mapped = timelineToSourceTime(project.videoClips, next, 0);
        pendingSourceSeekRef.current = {
          time: mapped.sourceTime,
          autoplay: !nextMain.isFreezeFrame && !nextMain.reversed,
        };
        const targetUrl = resolveClipVideoSrc(nextMain);
        if (
          v &&
          !nextMain.isFreezeFrame &&
          !nextMain.reversed &&
          targetUrl &&
          (v.currentSrc === targetUrl || v.src === targetUrl)
        ) {
          try {
            v.currentTime = mapped.sourceTime;
          } catch {
            // Ignore
          }
          void v.play().catch(() => {});
        }
      }

      playheadRef.current = next;
      if (now - lastPlayheadStateSyncTs >= 55) {
        lastPlayheadStateSyncTs = now;
        setPlayhead(next);
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    isSpecialClockActive,
    isInGap,
    totalTimelineDur,
    project.videoClips,
    project.effectMode,
    trackVisibility.v2,
  ]);

  // Synchronize Split-Screen Original Comparison <video> (PipLayerVideo owns V2-V5 sync)
  useEffect(() => {
    const cv = compareVideoRef.current;
    const mainV = videoRef.current;
    if (cv && mainV && splitCompareEnabled && !isInGap) {
      if (Math.abs(cv.currentTime - mainV.currentTime) > 0.08) {
        try {
          cv.currentTime = mainV.currentTime;
        } catch {
          // Ignore
        }
      }
      cv.playbackRate = mainV.playbackRate;
      if (isPlaying && cv.paused) {
        void cv.play().catch(() => {});
      } else if (!isPlaying && !cv.paused) {
        cv.pause();
      }
    } else if (cv && !cv.paused) {
      cv.pause();
    }
  }, [
    activeV2Clip,
    trackVisibility.v2,
    project.videoClips,
    playhead,
    isPlaying,
    splitCompareEnabled,
    isInGap,
  ]);

  const seekTimelineTo = useCallback(
    (targetTimelineSec: number) => {
      const clamped = snapToFrame(
        Math.max(0, Math.min(totalTimelineDur, targetTimelineSec)),
        project.fps
      );
      setPlayhead(clamped);

      const v = videoRef.current;
      if (!v) return;
      const mapped = timelineToSourceTime(project.videoClips, clamped, 0);
      if (mapped.clip) {
        const expectedSrc = resolveClipVideoSrc(mapped.clip) || '';
        const loadedSrc = v.currentSrc || v.src || '';
        const srcMatchesLoaded =
          !expectedSrc || !loadedSrc || loadedSrc === expectedSrc || loadedSrc.endsWith(expectedSrc);
        if (!srcMatchesLoaded) {
          pendingSourceSeekRef.current = {time: mapped.sourceTime, autoplay: isPlaying};
        } else {
          pendingSourceSeekRef.current = null;
          try {
            v.currentTime = Math.max(0, Math.min(v.duration || duration || 3600, mapped.sourceTime));
          } catch {
            // Ignore
          }
        }
        const cDur = Math.max(0.05, clipTimelineDuration(mapped.clip));
        const cProg = Math.min(1, Math.max(0, (clamped - mapped.clip.timelineStart) / cDur));
        v.playbackRate = Math.min(
          4,
          Math.max(0.25, sampleClipSpeedAtProgress(mapped.clip, cProg))
        );
      }
    },
    [totalTimelineDur, project.fps, project.videoClips, duration, resolveClipVideoSrc, isPlaying]
  );

  const seekTimelineToRef = useRef(seekTimelineTo);
  seekTimelineToRef.current = seekTimelineTo;

  // Sync audio & playback rate whenever project or selected clip settings change
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const clip = activeTimelineClip || selectedClip;
    const effSpeed = clip
      ? sampleClipSpeedAtProgress(
          clip,
          Math.min(1, Math.max(0, (playhead - clip.timelineStart) / Math.max(0.05, clipTimelineDuration(clip))))
        )
      : 1;
    const clipAudioRow = clip ? getClipAudioTrackRow(clip) : 0;
    const clipTrackVisible = clipAudioRow >= 1 ? trackVisibility.a2 : trackVisibility.a1;
    const soloAudioKeys = Object.entries(project.soloTracks || {})
      .filter(([k, v]) => v && k.startsWith('a'))
      .map(([k]) => k);
    const soloBlocked =
      soloAudioKeys.length > 0 && !soloAudioKeys.includes(`a${clipAudioRow + 1}`);
    const effMuted =
      project.masterMuted ||
      !clipTrackVisible ||
      soloBlocked ||
      (clip ? clip.muted || Boolean(clip.audioDetached) : false);
    const hasActiveVoiceover = project.audioClips.some(
      (a) =>
        a.kind === 'voiceover' &&
        !a.muted &&
        playhead >= a.timelineStart &&
        playhead <=
          a.timelineStart + Math.max(0.2, (a.sourceEnd - a.sourceStart) / Math.max(0.25, a.playbackRate ?? 1))
    );
    const duckFactor = project.audioDucking && hasActiveVoiceover ? 0.55 : 1;
    let mainFadeGain = 1;
    let clipEnvVol = clip ? clip.volume : 100;
    if (clip) {
      const clipDur = Math.max(0.1, clipTimelineDuration(clip));
      const localT = Math.max(0, playhead - clip.timelineStart);
      clipEnvVol = interpolateAudioVolume(clip.audioVolumeKeyframes, localT, clip.volume);
      const fadeIn = Math.max(0, clip.fadeInSec ?? 0);
      const fadeOut = Math.max(0, clip.fadeOutSec ?? 0);
      if (fadeIn > 0.01 && localT < fadeIn) {
        mainFadeGain = Math.min(mainFadeGain, Math.max(0, localT / fadeIn));
      }
      if (fadeOut > 0.01 && localT > clipDur - fadeOut) {
        mainFadeGain = Math.min(mainFadeGain, Math.max(0, (clipDur - localT) / fadeOut));
      }
    }
    const effVol =
      (project.masterVolume / 100) * (clipEnvVol / 100) * duckFactor * mainFadeGain;
    v.playbackRate = Math.min(4, Math.max(0.25, effSpeed));
    v.muted = effMuted || effVol <= 0.005;
    v.volume = Math.min(1, Math.max(0, effVol));
  }, [
    project.masterMuted,
    project.masterVolume,
    project.audioDucking,
    project.audioClips,
    project.soloTracks,
    trackVisibility.a1,
    trackVisibility.a2,
    activeTimelineClip,
    selectedClip,
    playhead,
  ]);

  // Apply Live Web Audio DSP + Stereo Pan when DSP, clip pan, or play state changes
  useEffect(() => {
    const activeMainPan = (activeTimelineClip || selectedClip)?.audioPan ?? 0;
    const activeV2Pan = activeV2Clip?.audioPan ?? 0;
    applyLiveAudioDsp(videoRef.current, project.audioDsp, activeMainPan);
    applyLiveAudioDsp(v2VideoRef.current, project.audioDsp, activeV2Pan);
    for (const [id, el] of externalAudioElsRef.current.entries()) {
      const ac = project.audioClips.find((a) => a.id === id);
      applyLiveAudioDsp(el, project.audioDsp, ac?.pan ?? 0);
    }
    if (isPlaying) {
      resumeLiveAudioDspContext();
    }
  }, [
    project.audioDsp,
    project.audioClips,
    activeTimelineClip?.audioPan,
    selectedClip?.audioPan,
    activeV2Clip?.audioPan,
    isPlaying,
  ]);

  // Synchronize external music & voiceover HTMLAudio elements with live preview playback
  useEffect(() => {
    const map = externalAudioElsRef.current;
    const hasExternalClips = project.audioClips.some((a) => a.kind !== 'original' && Boolean(a.blobUrl));
    if (!hasExternalClips && map.size === 0) return;

    const activeIds = new Set<string>();
    const soloAudioKeys = Object.entries(project.soloTracks || {})
      .filter(([k, v]) => v && k.startsWith('a'))
      .map(([k]) => k);
    const hasActiveVoiceover = project.audioClips.some(
      (a) =>
        a.kind === 'voiceover' &&
        !a.muted &&
        playhead >= a.timelineStart &&
        playhead <=
          a.timelineStart + Math.max(0.2, (a.sourceEnd - a.sourceStart) / Math.max(0.25, a.playbackRate ?? 1))
    );

    for (const aClip of project.audioClips) {
      if (aClip.kind === 'original' || !aClip.blobUrl) continue;
      activeIds.add(aClip.id);
      let el = map.get(aClip.id);
      if (!el || el.src !== aClip.blobUrl) {
        if (el) el.pause();
        el = new Audio(aClip.blobUrl);
        el.preload = 'auto';
        map.set(aClip.id, el);
        applyLiveAudioDsp(el, project.audioDsp, aClip.pan ?? 0);
      }

      const rate = Math.min(4, Math.max(0.25, aClip.playbackRate ?? 1));
      const clipDur = Math.max(0.2, (aClip.sourceEnd - aClip.sourceStart) / rate);
      const localT = Math.max(0, playhead - aClip.timelineStart);
      const inRange =
        playhead >= aClip.timelineStart && playhead < aClip.timelineStart + clipDur;
      const targetTime = aClip.sourceStart + localT * rate;
      el.playbackRate = rate;

      const duckMult =
        aClip.kind === 'music' && (project.audioDucking || aClip.ducking) && hasActiveVoiceover
          ? 0.45
          : 1;
      let audFadeGain = 1;
      const aFadeIn = Math.max(0, aClip.fadeInSec ?? 0);
      const aFadeOut = Math.max(0, aClip.fadeOutSec ?? 0);
      if (aFadeIn > 0.01 && localT < aFadeIn) {
        audFadeGain = Math.min(audFadeGain, Math.max(0, localT / aFadeIn));
      }
      if (aFadeOut > 0.01 && localT > clipDur - aFadeOut) {
        audFadeGain = Math.min(audFadeGain, Math.max(0, (clipDur - localT) / aFadeOut));
      }
      const envVol = interpolateAudioVolume(aClip.volumeKeyframes, localT, aClip.volume);
      const vol = Math.min(
        1,
        Math.max(0, (project.masterVolume / 100) * (envVol / 100) * duckMult * audFadeGain)
      );
      const aRow = aClip.trackRow ?? 0;
      const isRowVisible = aRow === 0 ? trackVisibility.a1 : trackVisibility.a2;
      const soloBlocked =
        soloAudioKeys.length > 0 && !soloAudioKeys.includes(`a${aRow + 1}`);
      el.muted =
        project.masterMuted || !isRowVisible || soloBlocked || aClip.muted || vol <= 0.005;
      el.volume = vol;

      if (isPlaying && inRange && !el.muted) {
        if (Math.abs(el.currentTime - targetTime) > 0.28) {
          try {
            el.currentTime = targetTime;
          } catch {
            // Ignore seek before ready
          }
        }
        if (el.paused) {
          void el.play().catch(() => {});
        }
      } else {
        if (!el.paused) el.pause();
        if (inRange && Math.abs(el.currentTime - targetTime) > 0.25) {
          try {
            el.currentTime = targetTime;
          } catch {
            // Ignore seek before ready
          }
        }
      }
    }

    for (const [id, el] of Array.from(map.entries())) {
      if (!activeIds.has(id)) {
        el.pause();
        map.delete(id);
      }
    }
  }, [
    project.audioClips,
    project.masterMuted,
    project.masterVolume,
    project.audioDucking,
    project.soloTracks,
    trackVisibility.a1,
    trackVisibility.a2,
    isPlaying,
    playhead,
  ]);

  useEffect(() => {
    const map = externalAudioElsRef.current;
    return () => {
      for (const el of map.values()) {
        el.pause();
      }
      map.clear();
    };
  }, []);

  const syncPlayheadFromLiveVideo = useCallback((): number => {
    const v = videoRef.current;
    if (
      !v ||
      isSpecialClockActiveRef.current ||
      isInGap ||
      seamHopLockRef.current ||
      pendingSourceSeekRef.current !== null ||
      v.seeking
    ) {
      return playhead;
    }
    const clip =
      activeTimelineClip ?? findMainVideoClipAtTime(projectRef.current.videoClips, playhead);
    if (!clip || clip.isFreezeFrame || clip.reversed) return playhead;
    const expectedUrl = resolveClipVideoSrc(clip);
    const loadedUrl = v.currentSrc || v.src || '';
    if (expectedUrl && loadedUrl && loadedUrl !== expectedUrl && !loadedUrl.endsWith(expectedUrl)) {
      return playhead;
    }
    const srcTime = v.currentTime;
    if (!Number.isFinite(srcTime)) return playhead;
    if (srcTime < clip.sourceStart - 0.1 || srcTime > clip.sourceEnd + 0.1) return playhead;
    const clampedSrc = Math.max(clip.sourceStart, Math.min(clip.sourceEnd, srcTime));
    const liveTimelineTime = Math.min(
      totalTimelineDur,
      Math.max(
        0,
        clip.timelineStart + sourceOffsetToTimelineOffset(clip, clampedSrc - clip.sourceStart)
      )
    );
    setPlayhead(liveTimelineTime);
    return liveTimelineTime;
  }, [playhead, isInGap, activeTimelineClip, totalTimelineDur, resolveClipVideoSrc]);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (!isPlaying) {
      boomerangPhaseRef.current = 'forward';
      const mapped = timelineToSourceTime(project.videoClips, playhead, 0);
      if (mapped.isInGap) {
        setIsPlaying(true);
        return;
      }
      if (mapped.clip) {
        const targetUrl = resolveClipVideoSrc(mapped.clip);
        if (targetUrl && v.currentSrc !== targetUrl && v.src !== targetUrl) {
          pendingSourceSeekRef.current = {
            time: mapped.sourceTime,
            autoplay: !mapped.clip.isFreezeFrame && !mapped.clip.reversed,
          };
          setIsPlaying(true);
          return;
        }
        v.currentTime = mapped.sourceTime;
        if (mapped.clip.isFreezeFrame || mapped.clip.reversed) {
          v.pause();
          setIsPlaying(true);
          return;
        }
      } else {
        const firstV1 = [...project.videoClips]
          .filter((c) => !isClipPipOverlay(c))
          .sort((a, b) => a.timelineStart - b.timelineStart || getClipTrackIndex(b) - getClipTrackIndex(a))[0];
        if (firstV1) {
          const entrySrc = firstV1.reversed ? firstV1.sourceEnd : firstV1.sourceStart;
          setSelectedClipId(firstV1.id);
          setPlayhead(firstV1.timelineStart);
          const targetUrl = resolveClipVideoSrc(firstV1);
          if (targetUrl && v.currentSrc !== targetUrl && v.src !== targetUrl) {
            pendingSourceSeekRef.current = {
              time: entrySrc,
              autoplay: !firstV1.isFreezeFrame && !firstV1.reversed,
            };
            setIsPlaying(true);
            return;
          }
          v.currentTime = entrySrc;
          if (firstV1.isFreezeFrame || firstV1.reversed) {
            v.pause();
            setIsPlaying(true);
            return;
          }
        }
      }
      void v.play().catch((err) => {
        setIsPlaying(false);
        if (v.error) {
          setVideoPlaybackError(
            tr(
              'Bu büyük/yüksek bit hızlı video doğrudan oynatılamadı. Proxy oluşturarak akıcı oynatabilirsiniz.',
              'This large/high-bitrate video could not play directly. Create a Proxy to play smoothly.'
            )
          );
        } else if (err instanceof Error && err.name !== 'AbortError') {
          notifyStatus(
            tr('Video oynatılamadı. Tekrar dokunun veya Proxy deneyin.', 'Could not play video. Tap again or try Proxy.')
          );
        }
      });
      setIsPlaying(true);
    } else {
      v.pause();
      syncPlayheadFromLiveVideo();
      setIsPlaying(false);
    }
  };

  const stepFrame = (deltaFrames: number) => {
    const v = videoRef.current;
    let basePlayhead = playhead;
    if (v) {
      if (!v.paused) {
        v.pause();
        setIsPlaying(false);
      }
      basePlayhead = syncPlayheadFromLiveVideo();
    }
    const frameDur = 1 / project.fps;
    seekTimelineTo(basePlayhead + deltaFrames * frameDur);
  };

  const canUndo = historyIdx > 0;
  const canRedo = historyIdx >= 0 && historyIdx < history.length - 1;

  const syncSelectionAfterSnapshot = (snap: NleProjectState) => {
    if (selectedLayerType === 'audio' && selectedAudioId) {
      const existsInAudio = snap.audioClips.some((a) => a.id === selectedAudioId);
      const isValidOrig =
        selectedAudioId.startsWith('orig:') &&
        snap.videoClips.some(
          (c) => c.id === selectedAudioId.slice(5) && !c.audioDetached && !c.isFreezeFrame
        );
      if (!existsInAudio && !isValidOrig) {
        const attachedFallback =
          snap.videoClips.find((c) => c.id === selectedClipId && !c.audioDetached && !c.isFreezeFrame) ||
          snap.videoClips.find((c) => !c.audioDetached && !c.isFreezeFrame);
        if (attachedFallback) {
          setSelectedAudioId(`orig:${attachedFallback.id}`);
        } else if (snap.audioClips[0]) {
          setSelectedAudioId(snap.audioClips[0].id);
        } else {
          setSelectedLayerType('video');
        }
      }
    }
    if (selectedTextId && !snap.textClips.some((t) => t.id === selectedTextId)) {
      const fallbackText = snap.textClips[0]?.id ?? null;
      setSelectedTextId(fallbackText);
      if (selectedLayerType === 'text' && !fallbackText) {
        setSelectedLayerType('video');
      }
    }
    if (selectedLayerType === 'watermark' && (snap.watermark?.mode ?? 'none') === 'none') {
      setSelectedLayerType('video');
    }
    if (selectedFxClipId && !(snap.fxClips ?? []).some((f) => f.id === selectedFxClipId)) {
      setSelectedFxClipId(null);
    }
    if (replacingFxClipId && !(snap.fxClips ?? []).some((f) => f.id === replacingFxClipId)) {
      setReplacingFxClipId(null);
    }
    if (activeCustomPresetId) {
      const matchedPreset = customColorPresets.find((cp) => cp.id === activeCustomPresetId);
      const stillMatches =
        Boolean(matchedPreset) &&
        snap.colorFilter === 'orig' &&
        matchedPreset &&
        matchedPreset.grading.brightness === snap.colorGrading.brightness &&
        matchedPreset.grading.contrast === snap.colorGrading.contrast &&
        matchedPreset.grading.saturation === snap.colorGrading.saturation;
      if (!stillMatches) {
        setActiveCustomPresetId(null);
      }
    }
    if (selectedClipId && !snap.videoClips.some((c) => c.id === selectedClipId)) {
      if (snap.videoClips[0]) setSelectedClipId(snap.videoClips[0].id);
    }
  };

  const handleUndo = () => {
    const cur = historyStateRef.current;
    if (cur.index <= 0) return;
    const nextIdx = cur.index - 1;
    const snap = cur.entries[nextIdx];
    if (!snap) return;
    const nextHist = {entries: cur.entries, index: nextIdx};
    historyStateRef.current = nextHist;
    lastHistoryMetaRef.current = {key: null, at: 0};
    projectRef.current = snap;
    setHistoryState(nextHist);
    setProject(snap);
    setExtraTrackRows(snap.extraTrackRows ?? {audio: 0, text: 0, pip: 0});
    syncSelectionAfterSnapshot(snap);
    notifyStatus(tr('İşlem geri alındı.', 'Action undone.'));
  };

  const handleRedo = () => {
    const cur = historyStateRef.current;
    if (cur.index < 0 || cur.index >= cur.entries.length - 1) return;
    const nextIdx = cur.index + 1;
    const snap = cur.entries[nextIdx];
    if (!snap) return;
    const nextHist = {entries: cur.entries, index: nextIdx};
    historyStateRef.current = nextHist;
    lastHistoryMetaRef.current = {key: null, at: 0};
    projectRef.current = snap;
    setHistoryState(nextHist);
    setProject(snap);
    setExtraTrackRows(snap.extraTrackRows ?? {audio: 0, text: 0, pip: 0});
    syncSelectionAfterSnapshot(snap);
    notifyStatus(tr('İşlem ileri alındı.', 'Action redone.'));
  };

  desktopKeyActionsRef.current = {
    togglePlay,
    stepFrame,
    undo: handleUndo,
    redo: handleRedo,
  };

  // ============================================================================
  // AUTO-DETACH ORIGINAL AUDIO + CONTEXT-AWARE SPLIT, DELETE, MOVE, DUPLICATE
  // ============================================================================
  const detachOriginalAudioClip = useCallback(
    (v1ClipId: string, silent = false): string | null => {
      const vc = project.videoClips.find((c) => c.id === v1ClipId);
      if (!vc) return null;
      const newId = `aud-detached-${Date.now().toString(36).slice(-5)}`;
      const mediaId = getClipMediaId(vc);
      const secAsset = mediaId === PRIMARY_MEDIA_ID ? undefined : getMediaAssetBlob(mediaId);
      const activeSrcFile = getActiveSourceFile();
      const srcUrl =
        secAsset?.objectUrl ||
        (mediaId === PRIMARY_MEDIA_ID
          ? primaryPreviewVideoSrc || videoUrl
          : getMediaAssetUrl(mediaId) || primaryPreviewVideoSrc || videoUrl);
      registerAudioClipBlob(
        newId,
        secAsset?.blob ?? activeSrcFile,
        secAsset?.fileName ?? activeSrcFile.name
      );
      const assetDur =
        (project.mediaAssets || []).find((m) => m.id === mediaId)?.durationSec ||
        duration ||
        vc.sourceEnd;
      const clipSpeed = Math.max(0.25, Math.min(4, vc.speed || 1));
      const detachedSpanSec = Math.max(0.25, (vc.sourceEnd - vc.sourceStart) / clipSpeed);
      const inheritNoiseReduction =
        Boolean(project.audioDsp?.denoise) ||
        project.audioClips.some((a) => a.kind === 'original' && a.noiseReduction);
      const preferredRow = getClipAudioTrackRow(vc);
      const detachedClip: TimelineAudioClip = {
        id: newId,
        label: `${tr('Video Sesi', 'Video Audio')} · ${vc.label}`,
        kind: 'music',
        trackRow: preferredRow,
        sourceStart: vc.sourceStart,
        sourceEnd: vc.sourceEnd,
        sourceDurationSec: Math.max(assetDur, vc.sourceEnd),
        timelineStart: vc.timelineStart,
        playbackRate: clipSpeed,
        volume: vc.volume,
        muted: vc.muted,
        fadeInSec: vc.fadeInSec,
        fadeOutSec: vc.fadeOutSec,
        transitionIn: 'none',
        transitionDurationSec: 0.4,
        noiseReduction: inheritNoiseReduction,
        ducking: false,
        blobUrl: srcUrl,
        detachedFromVideoClipId: vc.id,
      };
      commitProject((prev) => {
        const nextVideoClips = prev.videoClips.map((c) =>
          c.id === v1ClipId ? {...c, audioDetached: true, muted: true} : c
        );
        const safeRow = findAvailableAudioRow(
          prev.audioClips,
          nextVideoClips,
          detachedClip.timelineStart,
          detachedClip.timelineStart + detachedSpanSec,
          preferredRow
        );
        return {
          ...prev,
          videoClips: nextVideoClips,
          audioClips: [...prev.audioClips, {...detachedClip, trackRow: safeRow}],
        };
      });
      setSelectedAudioId(newId);
      setSelectedLayerType('audio');
      if (!silent) {
        notifyStatus(
          tr(
            'Video sesi bağımsız ses kartına ayrıldı — artık serbestçe taşıyıp kesebilirsiniz.',
            'Video audio detached — drag, trim, and split freely.'
          )
        );
      }
      return newId;
    },
    [
      project.videoClips,
      project.audioClips,
      project.audioDsp?.denoise,
      project.mediaAssets,
      duration,
      primaryPreviewVideoSrc,
      videoUrl,
      file.file,
      file.name,
      commitProject,
      notifyStatus,
      tr,
    ]
  );

  const reattachOriginalAudioClip = useCallback(
    (targetVideoClipId?: string, detachedAudioId?: string): boolean => {
      const detachedAud = detachedAudioId
        ? project.audioClips.find((a) => a.id === detachedAudioId)
        : targetVideoClipId
          ? project.audioClips.find(
              (a) =>
                a.id.startsWith('aud-detached-') &&
                a.detachedFromVideoClipId === targetVideoClipId
            ) ||
            (() => {
              const vcMatch = project.videoClips.find((c) => c.id === targetVideoClipId);
              if (!vcMatch) return undefined;
              return project.audioClips.find(
                (a) =>
                  a.id.startsWith('aud-detached-') &&
                  Math.abs(a.timelineStart - vcMatch.timelineStart) < 0.25 &&
                  Math.abs(a.sourceStart - vcMatch.sourceStart) < 0.25
              );
            })()
          : undefined;

      const resolvedVideoId = targetVideoClipId || detachedAud?.detachedFromVideoClipId;
      let targetVc = resolvedVideoId
        ? project.videoClips.find((c) => c.id === resolvedVideoId)
        : undefined;

      if (!targetVc && detachedAud) {
        const detachedCandidates = project.videoClips.filter((c) => c.audioDetached);
        targetVc =
          detachedCandidates.find(
            (c) =>
              Math.abs(c.timelineStart - detachedAud.timelineStart) < 0.25 &&
              Math.abs(c.sourceStart - detachedAud.sourceStart) < 0.25
          ) ||
          (detachedCandidates.length === 1 ? detachedCandidates[0] : undefined);
      }

      if (!targetVc) {
        notifyStatus(
          tr(
            'Bağlanacak video klibi bulunamadı.',
            'Original video clip not found to reattach.'
          )
        );
        return false;
      }

      const vcId = targetVc.id;
      const removeAudId = detachedAud?.id;
      commitProject((prev) => ({
        ...prev,
        videoClips: prev.videoClips.map((c) =>
          c.id === vcId
            ? {
                ...c,
                audioDetached: false,
                muted: detachedAud ? detachedAud.muted : false,
                volume: detachedAud ? detachedAud.volume : c.volume,
                fadeInSec: detachedAud ? detachedAud.fadeInSec : c.fadeInSec,
                fadeOutSec: detachedAud ? detachedAud.fadeOutSec : c.fadeOutSec,
              }
            : c
        ),
        audioClips: removeAudId
          ? prev.audioClips.filter((a) => a.id !== removeAudId)
          : prev.audioClips,
      }));

      setSelectedClipId(vcId);
      setSelectedAudioId(`orig:${vcId}`);
      setSelectedLayerType('audio');
      notifyStatus(
        tr('Video sesi klibe geri bağlandı.', 'Audio reattached to video clip.')
      );
      return true;
    },
    [project.videoClips, project.audioClips, commitProject, notifyStatus, tr]
  );

  const handleSplitAtPlayhead = () => {
    const splitPlayhead = syncPlayheadFromLiveVideo();
    // 1. Active Text Layer Split
    if (selectedLayerType === 'text') {
      const res = splitTextClipAtPlayhead(project.textClips, selectedTextId, splitPlayhead, project.fps);
      if (!res.didSplit) {
        notifyStatus(
          tr(
            'Metni bölmek için imleci seçili metin kartının içine getirin.',
            'Move playhead inside the text clip to split.'
          )
        );
        return;
      }
      commitProject((prev) => ({...prev, textClips: res.textClips}));
      if (res.secondId) setSelectedTextId(res.secondId);
      notifyStatus(
        tr(
          `Metin ${formatSmpteTimecode(splitPlayhead, project.fps)} karesinde ikiye bölündü.`,
          `Text split at ${formatSmpteTimecode(splitPlayhead, project.fps)}.`
        )
      );
      return;
    }

    // 2. Active Audio Layer Split (auto-detaches original audio if needed!)
    if (selectedLayerType === 'audio') {
      let targetAudioId = selectedAudioId;
      let workingAudioClips = project.audioClips;
      let nextVideoClips = project.videoClips;

      if (targetAudioId && targetAudioId.startsWith('orig:')) {
        const v1Id = targetAudioId.slice(5);
        const vc = project.videoClips.find((c) => c.id === v1Id);
        if (vc && splitPlayhead > vc.timelineStart + 0.25 && splitPlayhead < clipTimelineEnd(vc) - 0.25) {
          const newId = `aud-detached-${Date.now().toString(36).slice(-5)}`;
          const mediaId = getClipMediaId(vc);
          const secAsset = mediaId === PRIMARY_MEDIA_ID ? undefined : getMediaAssetBlob(mediaId);
          const activeSrcFile = getActiveSourceFile();
          const srcUrl =
            secAsset?.objectUrl ||
            (mediaId === PRIMARY_MEDIA_ID
              ? primaryPreviewVideoSrc || videoUrl
              : getMediaAssetUrl(mediaId) || primaryPreviewVideoSrc || videoUrl);
          registerAudioClipBlob(
            newId,
            secAsset?.blob ?? activeSrcFile,
            secAsset?.fileName ?? activeSrcFile.name
          );
          const assetDur =
            (project.mediaAssets || []).find((m) => m.id === mediaId)?.durationSec ||
            duration ||
            vc.sourceEnd;
          const clipSpeed = Math.max(0.25, Math.min(4, vc.speed || 1));
          const spanSec = Math.max(0.25, (vc.sourceEnd - vc.sourceStart) / clipSpeed);
          const preferredRow = getClipAudioTrackRow(vc);
          const inheritNoiseReduction =
            Boolean(project.audioDsp?.denoise) ||
            project.audioClips.some((a) => a.kind === 'original' && a.noiseReduction);
          nextVideoClips = project.videoClips.map((c) =>
            c.id === v1Id ? {...c, audioDetached: true, muted: true} : c
          );
          const detachedClip: TimelineAudioClip = {
            id: newId,
            label: `${tr('Video Sesi', 'Video Audio')} · ${vc.label}`,
            kind: 'music',
            trackRow: findAvailableAudioRow(
              project.audioClips,
              nextVideoClips,
              vc.timelineStart,
              vc.timelineStart + spanSec,
              preferredRow
            ),
            sourceStart: vc.sourceStart,
            sourceEnd: vc.sourceEnd,
            sourceDurationSec: Math.max(assetDur, vc.sourceEnd),
            timelineStart: vc.timelineStart,
            playbackRate: clipSpeed,
            volume: vc.volume,
            muted: vc.muted,
            fadeInSec: vc.fadeInSec,
            fadeOutSec: vc.fadeOutSec,
            transitionIn: 'none',
            transitionDurationSec: 0.4,
            noiseReduction: inheritNoiseReduction,
            ducking: false,
            blobUrl: srcUrl,
          };
          workingAudioClips = [...project.audioClips, detachedClip];
          targetAudioId = newId;
        }
      }

      const res = splitAudioClipAtPlayhead(workingAudioClips, targetAudioId, splitPlayhead, project.fps);
      if (!res.didSplit) {
        notifyStatus(
          tr(
            'Sesi bölmek için imleci seçili ses kartının içine getirin.',
            'Move playhead inside the audio clip to split.'
          )
        );
        return;
      }
      if (targetAudioId && res.secondId) {
        cloneAudioClipBlob(targetAudioId, res.secondId);
      }
      commitProject((prev) => ({
        ...prev,
        videoClips: nextVideoClips,
        audioClips: res.audioClips,
      }));
      if (res.secondId) setSelectedAudioId(res.secondId);
      notifyStatus(
        tr(
          `Ses ${formatSmpteTimecode(splitPlayhead, project.fps)} karesinde ikiye bölündü.`,
          `Audio split at ${formatSmpteTimecode(splitPlayhead, project.fps)}.`
        )
      );
      return;
    }

    // 3. Default Video Layer Split
    const res = splitVideoClipAtPlayhead(
      project.videoClips,
      selectedClip?.id || null,
      splitPlayhead,
      project.fps
    );
    if (!res.didSplit) {
      notifyStatus(
        res.reason ||
          tr(
            'Bölmek için imleci seçili klibin iç kısmına getirin.',
            'Move the playhead inside the selected clip to split.'
          )
      );
      return;
    }
    commitProject((prev) => ({
      ...prev,
      videoClips: res.clips,
    }));
    if (res.secondClipId) {
      setSelectedClipId(res.secondClipId);
    }
    notifyStatus(
      tr(
        `Klip ${formatSmpteTimecode(splitPlayhead, project.fps)} karesinde iki parçaya bölündü.`,
        `Clip split into two segments at ${formatSmpteTimecode(splitPlayhead, project.fps)}.`
      )
    );
  };

  const handleCutAtPlayhead = (side: 'left' | 'right') => {
    const cutPlayhead = syncPlayheadFromLiveVideo();
    const safeDur = Math.max(1, duration || totalTimelineDur || 10);

    // 1. Active Text Layer Cut
    if (selectedLayerType === 'text') {
      const target =
        (selectedTextId ? project.textClips.find((t) => t.id === selectedTextId) : null) ||
        project.textClips.find(
          (t) => cutPlayhead > t.timelineStart + 0.25 && cutPlayhead < t.timelineStart + t.durationSec - 0.25
        );
      if (
        !target ||
        cutPlayhead <= target.timelineStart + 0.25 ||
        cutPlayhead >= target.timelineStart + target.durationSec - 0.25
      ) {
        notifyStatus(
          tr(
            'Kesmek için imleci seçili metin kartının içine getirin.',
            'Move playhead inside the text clip to trim.'
          )
        );
        return;
      }
      commitProject((prev) => ({
        ...prev,
        textClips: trimTextClipHandle(prev.textClips, target.id, side, cutPlayhead, Math.max(canvasDuration, safeDur), prev.fps),
      }));
      setSelectedTextId(target.id);
      notifyStatus(
        side === 'left'
          ? tr('Metnin imleçten solu kesildi.', 'Text trimmed from left at playhead.')
          : tr('Metnin imleçten sağı kesildi.', 'Text trimmed from right at playhead.')
      );
      return;
    }

    // 2. Active Audio Layer Cut (auto-detaches original audio if needed)
    if (selectedLayerType === 'audio') {
      let targetAudioId = selectedAudioId;
      let workingAudioClips = project.audioClips;
      let nextVideoClips = project.videoClips;

      if (targetAudioId && targetAudioId.startsWith('orig:')) {
        const v1Id = targetAudioId.slice(5);
        const vc = project.videoClips.find((c) => c.id === v1Id);
        if (vc && cutPlayhead > vc.timelineStart + 0.25 && cutPlayhead < clipTimelineEnd(vc) - 0.25) {
          const newId = `aud-detached-${Date.now().toString(36).slice(-5)}`;
          const mediaId = getClipMediaId(vc);
          const secAsset = mediaId === PRIMARY_MEDIA_ID ? undefined : getMediaAssetBlob(mediaId);
          const activeSrcFile = getActiveSourceFile();
          const srcUrl =
            secAsset?.objectUrl ||
            (mediaId === PRIMARY_MEDIA_ID
              ? primaryPreviewVideoSrc || videoUrl
              : getMediaAssetUrl(mediaId) || primaryPreviewVideoSrc || videoUrl);
          registerAudioClipBlob(
            newId,
            secAsset?.blob ?? activeSrcFile,
            secAsset?.fileName ?? activeSrcFile.name
          );
          const assetDur =
            (project.mediaAssets || []).find((m) => m.id === mediaId)?.durationSec ||
            duration ||
            vc.sourceEnd;
          const clipSpeed = Math.max(0.25, Math.min(4, vc.speed || 1));
          const spanSec = Math.max(0.25, (vc.sourceEnd - vc.sourceStart) / clipSpeed);
          const preferredRow = getClipAudioTrackRow(vc);
          const inheritNoiseReduction =
            Boolean(project.audioDsp?.denoise) ||
            project.audioClips.some((a) => a.kind === 'original' && a.noiseReduction);
          nextVideoClips = project.videoClips.map((c) =>
            c.id === v1Id ? {...c, audioDetached: true, muted: true} : c
          );
          const detachedClip: TimelineAudioClip = {
            id: newId,
            label: `${tr('Video Sesi', 'Video Audio')} · ${vc.label}`,
            kind: 'music',
            trackRow: findAvailableAudioRow(
              project.audioClips,
              nextVideoClips,
              vc.timelineStart,
              vc.timelineStart + spanSec,
              preferredRow
            ),
            sourceStart: vc.sourceStart,
            sourceEnd: vc.sourceEnd,
            sourceDurationSec: Math.max(assetDur, vc.sourceEnd),
            timelineStart: vc.timelineStart,
            playbackRate: clipSpeed,
            volume: vc.volume,
            muted: vc.muted,
            fadeInSec: vc.fadeInSec,
            fadeOutSec: vc.fadeOutSec,
            transitionIn: 'none',
            transitionDurationSec: 0.4,
            noiseReduction: inheritNoiseReduction,
            ducking: false,
            blobUrl: srcUrl,
          };
          workingAudioClips = [...project.audioClips, detachedClip];
          targetAudioId = newId;
        }
      }

      const targetAud =
        (targetAudioId ? workingAudioClips.find((a) => a.id === targetAudioId) : null) ||
        workingAudioClips.find((a) => {
          if (a.kind === 'original') return false;
          const end = a.timelineStart + audioClipTimelineDuration(a);
          return cutPlayhead > a.timelineStart + 0.25 && cutPlayhead < end - 0.25;
        });

      const audEnd = targetAud
        ? targetAud.timelineStart + audioClipTimelineDuration(targetAud)
        : 0;
      if (!targetAud || cutPlayhead <= targetAud.timelineStart + 0.25 || cutPlayhead >= audEnd - 0.25) {
        notifyStatus(
          tr(
            'Kesmek için imleci seçili ses kartının içine getirin.',
            'Move playhead inside the audio clip to trim.'
          )
        );
        return;
      }

      const trimmedAuds = trimAudioClipHandle(
        workingAudioClips,
        targetAud.id,
        side,
        cutPlayhead,
        project.fps,
        getAttachedV1AudioIntervals(
          nextVideoClips,
          workingAudioClips.filter((a) => a.kind !== 'original' && a.id !== targetAud.id)
        )
      );
      commitProject((prev) => ({
        ...prev,
        videoClips: nextVideoClips,
        audioClips: trimmedAuds,
      }));
      setSelectedAudioId(targetAud.id);
      notifyStatus(
        side === 'left'
          ? tr('Sesin imleçten solu kesildi.', 'Audio trimmed from left at playhead.')
          : tr('Sesin imleçten sağı kesildi.', 'Audio trimmed from right at playhead.')
      );
      return;
    }

    // 3. Default Video Layer Cut
    const targetClip =
      (selectedClip &&
      cutPlayhead > selectedClip.timelineStart + 0.15 &&
      cutPlayhead < clipTimelineEnd(selectedClip) - 0.15
        ? selectedClip
        : null) ||
      project.videoClips.find(
        (c) => cutPlayhead > c.timelineStart + 0.15 && cutPlayhead < clipTimelineEnd(c) - 0.15
      );

    if (!targetClip) {
      notifyStatus(
        tr(
          'Kesmek için imleci klibin iç kısmına getirin.',
          'Move playhead inside the clip to trim.'
        )
      );
      return;
    }

    const speed = Math.max(0.25, targetClip.speed || 1);
    const localTimelineOffset = (cutPlayhead - targetClip.timelineStart) * speed;
    const targetSourceSec = targetClip.reversed
      ? targetClip.sourceEnd - localTimelineOffset
      : targetClip.sourceStart + localTimelineOffset;
    const assetDur =
      project.mediaAssets?.find((a) => a.id === getClipMediaId(targetClip))?.durationSec || safeDur;
    const trimmedClips = trimVideoClipHandle(
      project.videoClips,
      targetClip.id,
      side,
      targetSourceSec,
      Math.max(assetDur, targetClip.sourceEnd),
      project.fps,
      true,
      Boolean(project.allowVideoLayerOverlap)
    );
    const newVideoEnd = computeTotalTimelineDuration(trimmedClips, 0.5);
    const prevClipStart = targetClip.timelineStart;
    const nextTargetClip = trimmedClips.find((c) => c.id === targetClip.id);
    const leftTrimDeltaSec =
      side === 'left' && nextTargetClip
        ? Math.max(
            0,
            targetClip.reversed
              ? (targetClip.sourceEnd - nextTargetClip.sourceEnd) / speed
              : (nextTargetClip.sourceStart - targetClip.sourceStart) / speed
          )
        : 0;
    const isV1Main = !isClipPipOverlay(targetClip) && getClipTrackIndex(targetClip) === 0;
    const v1Sorted = project.videoClips
      .filter((c) => !isClipPipOverlay(c) && getClipTrackIndex(c) === 0)
      .sort((a, b) => a.timelineStart - b.timelineStart);
    const isLeadingV1Cut = side === 'left' && isV1Main && v1Sorted[0]?.id === targetClip.id;
    const isTrailingV1Cut =
      side === 'right' && isV1Main && v1Sorted[v1Sorted.length - 1]?.id === targetClip.id;
    const shouldSyncAudio = isLeadingV1Cut || isTrailingV1Cut;

    const syncAudioForVideoTrim = (auds: TimelineAudioClip[]): TimelineAudioClip[] => {
      if (!shouldSyncAudio) return auds;
      return auds
        .map((a) => {
          if (a.kind === 'original') return a;
          const aRate = Math.max(0.25, a.playbackRate ?? 1);
          const aLen = Math.max(0.25, (a.sourceEnd - a.sourceStart) / aRate);
          const aEnd = a.timelineStart + aLen;
          if (side === 'right') {
            if (a.timelineStart >= newVideoEnd - 0.05) return null;
            if (aEnd > newVideoEnd + 0.01) {
              const nextEnd = Math.max(
                a.sourceStart + 0.25,
                a.sourceStart + (newVideoEnd - a.timelineStart) * aRate
              );
              return {...a, sourceEnd: snapToFrame(nextEnd, project.fps)};
            }
            return a;
          } else {
            // Left trim on leading V1 clip: trim audio overlapping the cut point & shift with V1 leading ripple
            if (aEnd <= cutPlayhead + 0.05) return null;
            if (a.timelineStart < cutPlayhead && aEnd > cutPlayhead) {
              const cutAmt = (cutPlayhead - a.timelineStart) * aRate;
              const nextSrcStart = Math.min(a.sourceEnd - 0.25, a.sourceStart + cutAmt);
              const nextTlStart =
                prevClipStart <= 0.001 ? 0 : snapToFrame(cutPlayhead, project.fps);
              return {
                ...a,
                sourceStart: snapToFrame(nextSrcStart, project.fps),
                timelineStart: nextTlStart,
              };
            }
            if (prevClipStart <= 0.001 && leftTrimDeltaSec > 0.001) {
              return {
                ...a,
                timelineStart: Math.max(0, snapToFrame(a.timelineStart - leftTrimDeltaSec, project.fps)),
              };
            }
            return a;
          }
        })
        .filter((x): x is TimelineAudioClip => x !== null);
    };
    commitProject((prev) => ({
      ...prev,
      videoClips: trimmedClips,
      audioClips: syncAudioForVideoTrim(prev.audioClips),
    }));
    setSelectedClipId(targetClip.id);
    notifyStatus(
      shouldSyncAudio
        ? side === 'left'
          ? tr('Video ve sesin imleçten solu kesildi.', 'Video & audio trimmed from left at playhead.')
          : tr('Video ve sesin imleçten sağı kesildi.', 'Video & audio trimmed from right at playhead.')
        : side === 'left'
          ? tr('Klibin imleçten solu kesildi.', 'Clip trimmed from left at playhead.')
          : tr('Klibin imleçten sağı kesildi.', 'Clip trimmed from right at playhead.')
    );
  };

  const animatePreviewHeightTo = useCallback((targetVh: number) => {
    if (previewSnapRafRef.current) {
      window.cancelAnimationFrame(previewSnapRafRef.current);
      previewSnapRafRef.current = null;
    }
    const startVal = previewHeightVhRef.current;
    if (Math.abs(targetVh - startVal) < 0.2) {
      setIsSnappingPreview(false);
      setPreviewHeightVh(targetVh);
      return;
    }
    setIsSnappingPreview(true);
    const duration = 200;
    const startTime = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const next = Number((startVal + (targetVh - startVal) * eased).toFixed(1));
      setPreviewHeightVh(next);
      if (p < 1) {
        previewSnapRafRef.current = window.requestAnimationFrame(tick);
      } else {
        previewSnapRafRef.current = null;
        setIsSnappingPreview(false);
      }
    };
    previewSnapRafRef.current = window.requestAnimationFrame(tick);
  }, []);

  const startPreviewResizeFromY = (
    startY: number,
    forceUnlocked = false,
    activePointerId?: number,
    captureEl?: HTMLElement | null
  ) => {
    if (previewSnapRafRef.current) {
      window.cancelAnimationFrame(previewSnapRafRef.current);
      previewSnapRafRef.current = null;
      setIsSnappingPreview(false);
    }
    if (captureEl && activePointerId !== undefined) {
      try {
        captureEl.setPointerCapture(activePointerId);
      } catch {
        // Ignore capture error
      }
    }
    const startVh = previewHeightVhRef.current;
    const initialMaxFit = armadilloFoldRangeRef.current.maxFitVh;
    // Allow dragging past track-fit floor ONLY if unlocked via 500ms hold OR already below floor
    let allowPastFloor = forceUnlocked || floorUnlockActiveRef.current || startVh > initialMaxFit + 0.8;
    let bumpedFloorThisDrag = false;
    let latestVh = startVh;
    setIsResizingPreview(true);
    const onMove = (ev: PointerEvent) => {
      if (activePointerId !== undefined && ev.pointerId !== activePointerId) return;
      const deltaVh = ((ev.clientY - startY) / Math.max(320, window.innerHeight)) * 100;
      const rawTargetVh = Math.min(85, Math.max(minPreviewFloorVh, Number((startVh + deltaVh).toFixed(1))));
      const curMaxFit = armadilloFoldRangeRef.current.maxFitVh;

      // Once user pulls back up above the track-fit limit, re-engage the floor lock automatically
      if (allowPastFloor && rawTargetVh <= curMaxFit - 1.5) {
        allowPastFloor = false;
        if (floorUnlockActiveRef.current) {
          setFloorUnlockActive(false);
          floorUnlockActiveRef.current = false;
        }
      }

      if (!allowPastFloor && rawTargetVh > curMaxFit) {
        latestVh = curMaxFit;
        setPreviewHeightVh(curMaxFit);
        setFloorLockVisible(true);
        if (!bumpedFloorThisDrag && rawTargetVh > curMaxFit + 0.6) {
          bumpedFloorThisDrag = true;
          setFloorLockBumpTick((t) => t + 1);
          if (
            typeof document !== 'undefined' &&
            document.documentElement.dataset.haptics !== 'off' &&
            typeof navigator !== 'undefined' &&
            'vibrate' in navigator
          ) {
            navigator.vibrate(10);
          }
        }
      } else {
        latestVh = rawTargetVh;
        setPreviewHeightVh(latestVh);
        if (latestVh < curMaxFit - 2.5 || latestVh > curMaxFit + 2.5) {
          setFloorLockVisible(false);
        }
      }
    };
    const onUp = (ev: PointerEvent) => {
      if (activePointerId !== undefined && ev.pointerId !== activePointerId) return;
      setIsResizingPreview(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (captureEl && activePointerId !== undefined) {
        try {
          if (captureEl.hasPointerCapture?.(activePointerId)) {
            captureEl.releasePointerCapture(activePointerId);
          }
        } catch {
          // Ignore release error
        }
      }

      const {rollStartVh, wheelEndVh, maxFitVh} = armadilloFoldRangeRef.current;

      // Once user settled past the floor (full-preview zone), hide the lock chip & clear active unlock state
      // (dragging further while already below floor remains free, and dragging back up above maxFitVh re-arms lock!)
      if (latestVh > maxFitVh + 1.2) {
        setFloorUnlockActive(false);
        floorUnlockActiveRef.current = false;
        setFloorLockVisible(false);
      }

      // If released while partially curling in the overlap zone, settle cleanly either into
      // full Cinema Wheel (>=36% curled, cleanly at maxFitVh) or back to the crisp flat boundary (<36%).
      if (effectiveArmadilloReel && isPortraitMode && !isFullscreenPreview) {
        if (latestVh > rollStartVh && latestVh < maxFitVh) {
          const ratio = (latestVh - rollStartVh) / Math.max(4, wheelEndVh - rollStartVh);
          const snapTarget =
            ratio >= 0.36
              ? maxFitVh
              : Math.max(minPreviewFloorVh, Number((rollStartVh - 0.8).toFixed(1)));
          animatePreviewHeightTo(snapTarget);
        }
      }
    };
    window.addEventListener('pointermove', onMove, {passive: true});
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const startPreviewResize = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();
    startPreviewResizeFromY(e.clientY, false, e.pointerId, e.currentTarget as HTMLElement);
  };

  useEffect(() => {
    if (!isInspectorOpen) {
      setInspectorRevealPx(0);
      setInspectorManualLiftVh(null);
      setInspectorDismissArmed(false);
    }
  }, [isInspectorOpen]);

  useEffect(() => {
    if (!expVeUnlimitedPanelTop) {
      setInspectorManualLiftVh(null);
      setPreviewHeightVh((prev) => (prev < 34 ? 34 : prev));
    }
  }, [expVeUnlimitedPanelTop]);

  const startInspectorResize = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();

    const captureEl = e.currentTarget as HTMLElement | null;
    const pointerId = e.pointerId;
    if (captureEl) {
      try {
        captureEl.setPointerCapture(pointerId);
      } catch {
        // Ignore capture error
      }
    }

    const viewportH = Math.max(
      360,
      window.visualViewport?.height || document.documentElement.clientHeight || window.innerHeight
    );
    const workspaceH = Math.max(
      200,
      portraitWorkspaceRef.current?.getBoundingClientRect().height || viewportH * 0.56
    );
    const maxRevealPx = Math.max(120, workspaceH - 64);
    const dismissPx = Math.max(110, workspaceH * 0.68);
    const smartBaseLiftVh = expVeSmartInspectorPreview
      ? Math.min(36, Math.max(18, previewHeightVhRef.current))
      : 36;
    const startY = e.clientY;
    const startPx = inspectorRevealPxRef.current;
    const startLiftVh = Math.min(smartBaseLiftVh, inspectorTopLiftVhRef.current);
    const baseOffsetPx = expVeUnlimitedPanelTop
      ? startPx - ((smartBaseLiftVh - startLiftVh) / 100) * viewportH
      : startPx;
    const startTime = performance.now();
    let latestPx = startPx;
    let lastClientY = startY;
    let armedNotified = false;
    setIsResizingInspector(true);

    const preventTouchScroll = (ev: TouchEvent) => {
      if (ev.cancelable) ev.preventDefault();
    };

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      lastClientY = ev.clientY;
      const dy = ev.clientY - startY;

      let nextPx: number;
      if (expVeUnlimitedPanelTop) {
        const totalOffsetPx = baseOffsetPx + dy;
        if (totalOffsetPx < 0) {
          nextPx = 0;
          const nextLiftVh = Math.max(
            18,
            Math.min(
              smartBaseLiftVh,
              Number((smartBaseLiftVh + (totalOffsetPx / viewportH) * 100).toFixed(1))
            )
          );
          setInspectorManualLiftVh(nextLiftVh);
        } else {
          if (inspectorTopLiftVhRef.current !== smartBaseLiftVh) {
            setInspectorManualLiftVh(null);
          }
          nextPx = Math.min(maxRevealPx, Math.round(totalOffsetPx));
        }
      } else {
        nextPx = Math.min(maxRevealPx, Math.max(0, Math.round(startPx + dy)));
      }

      latestPx = nextPx;
      setInspectorRevealPx(nextPx);

      const isArmed = nextPx >= dismissPx;
      setInspectorDismissArmed(isArmed);
      if (isArmed && !armedNotified) {
        armedNotified = true;
        try {
          if (document.documentElement.dataset.haptics !== 'off') navigator.vibrate?.(10);
        } catch {
          // Ignore vibrate restrictions
        }
      } else if (!isArmed) {
        armedNotified = false;
      }
    };

    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      window.removeEventListener('touchmove', preventTouchScroll);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (captureEl) {
        try {
          if (captureEl.hasPointerCapture?.(pointerId)) {
            captureEl.releasePointerCapture(pointerId);
          }
        } catch {
          // Ignore release error
        }
      }

      setIsResizingInspector(false);
      setInspectorDismissArmed(false);

      const dy = lastClientY - startY;
      const elapsedMs = Math.max(16, performance.now() - startTime);
      const velocityPxPerMs = dy / elapsedMs;

      // Pull down past dismiss threshold OR fast downward flick while revealing -> close inspector to show full Timeline Layers
      if (latestPx >= dismissPx || (velocityPxPerMs > 0.55 && dy > 65 && latestPx > 24)) {
        try {
          if (document.documentElement.dataset.haptics !== 'off') navigator.vibrate?.(12);
        } catch {
          // Ignore vibrate restrictions
        }
        setIsInspectorOpen(false);
        setInspectorRevealPx(0);
        setInspectorManualLiftVh(null);
      } else if (latestPx < 24) {
        // Snap cleanly back to full inspector when near top
        setInspectorRevealPx(0);
        if (inspectorTopLiftVhRef.current > smartBaseLiftVh - 1.5) {
          setInspectorManualLiftVh(null);
        }
      }
    };

    window.addEventListener('touchmove', preventTouchScroll, {passive: false});
    window.addEventListener('pointermove', onMove, {passive: true});
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const cycleInspectorHeight = () => {
    const smartBaseLiftVh = expVeSmartInspectorPreview
      ? Math.min(36, Math.max(18, previewHeightVhRef.current))
      : 36;
    if (expVeUnlimitedPanelTop && inspectorTopLiftVhRef.current < smartBaseLiftVh - 0.5) {
      setInspectorManualLiftVh(null);
      setInspectorRevealPx(0);
      return;
    }
    const workspaceH = Math.max(
      220,
      portraitWorkspaceRef.current?.getBoundingClientRect().height || window.innerHeight * 0.56
    );
    const splitPx = Math.round(workspaceH * 0.48);
    setInspectorRevealPx((prev) => (prev < 24 ? splitPx : 0));
  };

  const cyclePreviewHeight = () => {
    const {rollStartVh, wheelEndVh, maxFitVh} = armadilloFoldRangeRef.current;
    const expandedTarget = maxFitVh;
    const cur = previewHeightVhRef.current;
    setFloorUnlockActive(false);
    floorUnlockActiveRef.current = false;
    if (effectiveArmadilloReel && isPortraitMode && !isFullscreenPreview) {
      const target =
        cur >= wheelEndVh - 0.5
          ? Math.min(46, Math.max(minPreviewFloorVh, Number((rollStartVh - 2).toFixed(1))))
          : expandedTarget;
      setFloorLockVisible(false);
      animatePreviewHeightTo(target);
      return;
    }
    setPreviewHeightVh((prev) =>
      prev < Math.max(36, minPreviewFloorVh + 2)
        ? 46
        : prev < maxFitVh - 1
          ? expandedTarget
          : minPreviewFloorVh
    );
  };

  const handleNormalDelete = () => {
    if (selectedFxClipId && (project.fxClips ?? []).some((f) => f.id === selectedFxClipId)) {
      commitProject((prev) => ({
        ...prev,
        fxClips: deleteFxClipFromTimeline(prev.fxClips ?? [], selectedFxClipId),
      }));
      setSelectedFxClipId(null);
      setReplacingFxClipId((cur) => (cur === selectedFxClipId ? null : cur));
      notifyStatus(tr('Efekt katmanı silindi.', 'FX clip deleted.'));
      return;
    }

    if (selectedLayerType === 'text' && selectedTextId) {
      commitProject((prev) => ({
        ...prev,
        textClips: prev.textClips.filter((t) => t.id !== selectedTextId),
      }));
      setSelectedTextId(null);
      setSelectedLayerType('video');
      notifyStatus(tr('Metin katmanı silindi.', 'Text clip deleted.'));
      return;
    }

    if (selectedLayerType === 'audio' && selectedAudioId) {
      if (selectedAudioId.startsWith('orig:')) {
        const v1Id = selectedAudioId.slice(5);
        commitProject((prev) => ({
          ...prev,
          videoClips: prev.videoClips.map((c) =>
            c.id === v1Id ? {...c, audioDetached: true, muted: true} : c
          ),
        }));
        setSelectedAudioId(null);
        setSelectedLayerType('video');
        notifyStatus(tr('Video klibinin orijinal sesi kaldırıldı.', 'Video clip original audio removed.'));
        return;
      }
      // Keep audio blobUrl and registry entry alive so Undo restores working audio;
      // object URLs are revoked cleanly on editor unmount.
      commitProject((prev) => ({
        ...prev,
        audioClips: prev.audioClips.filter((a) => a.id !== selectedAudioId),
      }));
      setSelectedAudioId(null);
      setSelectedLayerType('video');
      notifyStatus(tr('Ses kartı silindi.', 'Audio clip deleted.'));
      return;
    }

    if (selectedLayerType === 'watermark') {
      commitProject((prev) => ({
        ...prev,
        watermark: {...(prev.watermark ?? DEFAULT_WATERMARK), mode: 'none'},
      }));
      setSelectedLayerType('video');
      notifyStatus(tr('Filigran kaldırıldı.', 'Watermark removed.'));
      return;
    }

    if (!selectedClip) return;
    const res = deleteClipKeepGap(project.videoClips, selectedClip.id);
    if (!res.didDelete) {
      notifyStatus(
        res.reason || tr('Ana katmandaki son klip silinemez.', 'Cannot delete the only clip.')
      );
      return;
    }
    commitProject((prev) => ({
      ...prev,
      videoClips: res.clips,
    }));
    if (res.nextSelectedId) setSelectedClipId(res.nextSelectedId);
    notifyStatus(tr('Klip silindi (Boşluk korundu).', 'Clip deleted (Gap preserved).'));
  };

  const handleRippleDelete = () => {
    if (selectedFxClipId && (project.fxClips ?? []).some((f) => f.id === selectedFxClipId)) {
      commitProject((prev) => ({
        ...prev,
        fxClips: deleteFxClipFromTimeline(prev.fxClips ?? [], selectedFxClipId),
      }));
      setSelectedFxClipId(null);
      setReplacingFxClipId((cur) => (cur === selectedFxClipId ? null : cur));
      notifyStatus(tr('Efekt katmanı silindi.', 'FX clip deleted.'));
      return;
    }

    if (selectedLayerType === 'text' && selectedTextId) {
      const target = project.textClips.find((t) => t.id === selectedTextId);
      if (!target) return;
      const targetRow = target.trackRow ?? 0;
      const shift = Math.max(0.25, target.durationSec);
      const remaining = project.textClips
        .filter((t) => t.id !== selectedTextId)
        .map((t) =>
          (t.trackRow ?? 0) === targetRow && t.timelineStart > target.timelineStart + 0.002
            ? {...t, timelineStart: Math.max(0, snapToFrame(t.timelineStart - shift, project.fps))}
            : t
        );
      commitProject((prev) => ({
        ...prev,
        textClips: remaining,
      }));
      const nextText = remaining.find((t) => (t.trackRow ?? 0) === targetRow) || remaining[0] || null;
      setSelectedTextId(nextText ? nextText.id : null);
      if (!nextText) setSelectedLayerType('video');
      notifyStatus(
        tr('Metin silindi ve boşluk kapatıldı (Ripple Delete).', 'Text deleted and gap closed.')
      );
      return;
    }

    if (selectedLayerType === 'audio' && selectedAudioId) {
      if (selectedAudioId.startsWith('orig:')) {
        handleNormalDelete();
        return;
      }
      const target = project.audioClips.find((a) => a.id === selectedAudioId);
      if (!target) return;
      const targetRow = target.trackRow ?? 0;
      const shift = Math.max(0.25, audioClipTimelineDuration(target));
      // Keep audio blobUrl and registry entry alive so Undo restores working audio.
      const remaining = project.audioClips
        .filter((a) => a.id !== selectedAudioId)
        .map((a) =>
          a.kind !== 'original' &&
          (a.trackRow ?? 0) === targetRow &&
          a.timelineStart > target.timelineStart + 0.002
            ? {...a, timelineStart: Math.max(0, snapToFrame(a.timelineStart - shift, project.fps))}
            : a
        );
      commitProject((prev) => ({
        ...prev,
        audioClips: remaining,
      }));
      const nextAud = remaining.find((a) => a.kind !== 'original') || null;
      setSelectedAudioId(nextAud ? nextAud.id : null);
      if (!nextAud) setSelectedLayerType('video');
      notifyStatus(
        tr('Ses kartı silindi ve boşluk kapatıldı (Ripple Delete).', 'Audio deleted and gap closed.')
      );
      return;
    }

    if (!selectedClip) return;
    const res = deleteClipRipple(
      project.videoClips,
      project.textClips,
      project.audioClips,
      selectedClip.id,
      true,
      project.fps
    );
    if (!res.didDelete) {
      notifyStatus(
        res.reason || tr('Ana katmandaki son klip silinemez.', 'Cannot delete the only clip.')
      );
      return;
    }
    commitProject((prev) => ({
      ...prev,
      videoClips: res.videoClips,
      textClips: res.textClips,
      audioClips: res.audioClips,
    }));
    if (res.nextSelectedId) setSelectedClipId(res.nextSelectedId);
    notifyStatus(
      tr(
        'Klip silindi ve boşluk kapatıldı (Ripple Delete).',
        'Clip deleted and gap closed (Ripple Delete).'
      )
    );
  };

  const handleDuplicateClip = () => {
    if (selectedFxClipId && (project.fxClips ?? []).some((f) => f.id === selectedFxClipId)) {
      let dupId: string | null = null;
      commitProject((prev) => {
        const res = duplicateFxClipOnTimeline(prev.fxClips ?? [], selectedFxClipId, prev.fps);
        dupId = res.newId;
        return {...prev, fxClips: res.fxClips};
      });
      if (dupId) setSelectedFxClipId(dupId);
      notifyStatus(tr('Seçili efekt çoğaltıldı.', 'Selected FX duplicated.'));
      return;
    }

    if (selectedLayerType === 'text' && selectedTextId) {
      const res = duplicateTextClip(project.textClips, selectedTextId, project.fps);
      commitProject((prev) => ({...prev, textClips: res.textClips}));
      if (res.newId) setSelectedTextId(res.newId);
      notifyStatus(tr('Seçili metin çoğaltıldı.', 'Selected text duplicated.'));
      return;
    }

    if (selectedLayerType === 'audio' && selectedAudioId) {
      let targetId = selectedAudioId;
      if (targetId.startsWith('orig:')) {
        const detached = detachOriginalAudioClip(targetId.slice(5), true);
        if (!detached) return;
        targetId = detached;
      }
      const baseProj = projectRef.current;
      const res = duplicateAudioClip(baseProj.audioClips, targetId, baseProj.fps, baseProj.videoClips);
      if (res.newId) {
        cloneAudioClipBlob(targetId, res.newId);
        setSelectedAudioId(res.newId);
      }
      commitProject({...baseProj, audioClips: res.audioClips, updatedAt: Date.now()});
      setHasUnsavedChanges(true);
      notifyStatus(tr('Seçili ses çoğaltıldı.', 'Selected audio duplicated.'));
      return;
    }

    if (!selectedClip) return;
    const res = duplicateVideoClip(
      project.videoClips,
      selectedClip.id,
      project.fps,
      Boolean(project.allowVideoLayerOverlap)
    );
    commitProject((prev) => ({
      ...prev,
      videoClips: res.clips,
    }));
    if (res.newClipId) setSelectedClipId(res.newClipId);
    notifyStatus(tr('Seçili klip çoğaltıldı.', 'Selected clip duplicated.'));
  };

  const handleFreezeFrame = () => {
    const res = insertFreezeFrameAtPlayhead(
      project.videoClips,
      selectedClip?.id || null,
      playhead,
      2.0,
      project.fps
    );
    if (!res.didInsert) {
      notifyStatus(
        tr(
          'Dondurulmuş kare eklemek için imleci bir klibin üzerine getirin.',
          'Place playhead over a clip to insert a freeze frame.'
        )
      );
      return;
    }
    commitProject((prev) => ({
      ...prev,
      videoClips: res.clips,
    }));
    if (res.freezeClipId) setSelectedClipId(res.freezeClipId);
    notifyStatus(
      tr(
        '2.0sn dondurulmuş kare (Freeze Frame) eklendi.',
        '2.0s Freeze Frame inserted at playhead.'
      )
    );
  };

  // ============================================================================
  // AUDIO DETACH, EXTERNAL MUSIC & VOICEOVER
  // ============================================================================
  const handleDetachAudio = () => {
    if (!selectedClip) return;
    detachOriginalAudioClip(selectedClip.id, false);
  };

  const handleImportExternalAudio = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const url = URL.createObjectURL(f);
    audioObjectUrlsRef.current.add(url);
    const aud = document.createElement('audio');
    let settled = false;
    const cleanupFailed = (msg: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(loadTimer);
      aud.src = '';
      audioObjectUrlsRef.current.delete(url);
      URL.revokeObjectURL(url);
      preferredAudioRowRef.current = null;
      notifyStatus(msg);
    };
    const loadTimer = window.setTimeout(() => {
      cleanupFailed(
        tr(
          `"${f.name}" ses dosyası zaman aşımına uğradı veya okunamadı.`,
          `Audio file "${f.name}" timed out or could not be decoded.`
        )
      );
    }, 10000);
    aud.addEventListener(
      'error',
      () => {
        cleanupFailed(
          tr(
            `"${f.name}" desteklenmeyen veya bozuk bir ses dosyası.`,
            `"${f.name}" is an unsupported or corrupted audio file.`
          )
        );
      },
      {once: true}
    );
    aud.addEventListener(
      'loadedmetadata',
      () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(loadTimer);
        const dur = Number.isFinite(aud.duration) && aud.duration > 0 ? aud.duration : 15;
        const clipId = `aud-music-${Date.now()}`;
        registerAudioClipBlob(clipId, f, f.name);
        const clipEnd = Math.min(dur, Math.max(totalTimelineDur, 1));
        const prefRow = preferredAudioRowRef.current ?? 1;
        preferredAudioRowRef.current = null;
        let assignedRow = prefRow;
        commitProject((prev) => {
          assignedRow = findAvailableAudioRow(
            prev.audioClips,
            prev.videoClips,
            playhead,
            playhead + Math.max(0.25, clipEnd),
            prefRow
          );
          const newTrack: TimelineAudioClip = {
            id: clipId,
            label: f.name.replace(/\.[^.]+$/, ''),
            kind: 'music',
            trackRow: assignedRow,
            sourceStart: 0,
            sourceEnd: clipEnd,
            sourceDurationSec: dur,
            timelineStart: playhead,
            volume: 90,
            muted: false,
            fadeInSec: 0.5,
            fadeOutSec: 0.5,
            noiseReduction: false,
            ducking: prev.audioDucking,
            blobUrl: url,
          };
          return {
            ...prev,
            audioClips: [...prev.audioClips, newTrack],
          };
        });
        setSelectedAudioId(clipId);
        setSelectedLayerType('audio');
        notifyStatus(
          tr(
            `"${f.name}" A${assignedRow + 1} ses satırına eklendi.`,
            `"${f.name}" added to audio row A${assignedRow + 1}.`
          )
        );
      },
      {once: true}
    );
    aud.src = url;
  };

  const handleToggleVoiceover = async () => {
    if (isRecordingVoice) {
      mediaRecorderRef.current?.stop();
      setIsRecordingVoice(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      voiceChunksRef.current = [];
      const preferredMimes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/aac',
        'audio/ogg;codecs=opus',
      ];
      const supportedMime =
        typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
          ? preferredMimes.find((m) => MediaRecorder.isTypeSupported(m)) || ''
          : '';
      const rec = supportedMime
        ? new MediaRecorder(stream, {mimeType: supportedMime})
        : new MediaRecorder(stream);
      const recordStartPlayhead = playhead;
      const startedAt = Date.now();
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) voiceChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const finalMime = rec.mimeType || supportedMime || 'audio/webm';
        const ext =
          finalMime.includes('mp4') || finalMime.includes('aac')
            ? 'm4a'
            : finalMime.includes('ogg')
              ? 'ogg'
              : 'webm';
        const blob = new Blob(voiceChunksRef.current, {type: finalMime});
        const url = URL.createObjectURL(blob);
        audioObjectUrlsRef.current.add(url);
        let recDur = Math.max(0.5, Number(((Date.now() - startedAt) / 1000).toFixed(2)));
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
          if (AudioCtx) {
            const ctx = new AudioCtx();
            try {
              const arr = await blob.arrayBuffer();
              const decoded = await ctx.decodeAudioData(arr.slice(0));
              if (Number.isFinite(decoded.duration) && decoded.duration > 0.15) {
                recDur = Number(decoded.duration.toFixed(2));
              }
            } finally {
              void ctx.close().catch(() => {});
            }
          }
        } catch {
          // Fallback to wall-clock duration
        }
        const voId = `aud-vo-${Date.now()}`;
        registerAudioClipBlob(voId, blob, `${voId}.${ext}`);
        let assignedRow = 1;
        commitProject((prev) => {
          assignedRow = findAvailableAudioRow(
            prev.audioClips,
            prev.videoClips,
            recordStartPlayhead,
            recordStartPlayhead + recDur,
            1
          );
          const voClip: TimelineAudioClip = {
            id: voId,
            label: `Seslendirme #${prev.audioClips.length}`,
            kind: 'voiceover',
            trackRow: assignedRow,
            sourceStart: 0,
            sourceEnd: recDur,
            sourceDurationSec: recDur,
            timelineStart: recordStartPlayhead,
            volume: 110,
            muted: false,
            fadeInSec: 0.2,
            fadeOutSec: 0.2,
            noiseReduction: true,
            ducking: false,
            blobUrl: url,
          };
          return {
            ...prev,
            audioClips: [...prev.audioClips, voClip],
          };
        });
        setSelectedAudioId(voId);
        setSelectedLayerType('audio');
        notifyStatus(
          tr(
            `Seslendirme (${recDur.toFixed(1)}sn) A${assignedRow + 1} satırına eklendi.`,
            `Voiceover (${recDur.toFixed(1)}s) added to row A${assignedRow + 1}.`
          )
        );
      };
      mediaRecorderRef.current = rec;
      rec.start();
      setIsRecordingVoice(true);
      notifyStatus(
        tr('Mikrofon kaydı başladı... Bitirmek için tekrar dokunun.', 'Recording voiceover...')
      );
    } catch {
      notifyStatus(
        tr(
          'Mikrofon izni alınamadı. Cihaz izinlerini kontrol edin.',
          'Microphone permission denied.'
        )
      );
    }
  };

  // ============================================================================
  // TEXT & .SRT SUBTITLE IMPORT
  // ============================================================================
  const handleAddTextClip = (preferredRow?: number | React.MouseEvent) => {
    const safePrefRow = typeof preferredRow === 'number' ? preferredRow : 0;
    const start = snapToFrame(playhead, project.fps);
    const dur = Math.min(4, Math.max(1.5, totalTimelineDur - start));
    const newId = `txt-${Date.now()}`;
    let assignedRow = safePrefRow;
    commitProject((prev) => {
      assignedRow = findAvailableTextRow(
        prev.textClips,
        start,
        start + dur,
        safePrefRow
      );
      const newText: TimelineTextClip = {
        id: newId,
        text: tr('Yeni Başlık / Altyazı', 'New Title / Subtitle'),
        trackRow: assignedRow,
        timelineStart: start,
        durationSec: dur,
        fontFamily: CAPTION_FONTS[0].id,
        fontSize: 'md',
        textColor: '#FFFFFF',
        // Clean broadcast look by default: heavy 800 weight + soft shadow instead of the old
        // opaque grey box, which read as a "template" watermark on real footage. Both the box
        // and the outline stay available in the inspector.
        bgEnabled: false,
        bgColor: 'rgba(9,10,12,0.62)',
        strokeColor: '#000000',
        strokeWidth: 0,
        shadowEnabled: true,
        align: 'center',
        posY: 'bottom',
        animation: 'fade',
      };
      return {
        ...prev,
        textClips: [...prev.textClips, newText],
      };
    });
    setSelectedTextId(newId);
    setSelectedLayerType('text');
    setActiveTab('text');
    notifyStatus(
      tr(
        `Yeni metin katmanı (T${assignedRow + 1}) eklendi.`,
        `New text layer (T${assignedRow + 1}) added.`
      )
    );
  };

  const handleImportSrtFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const rawText = await f.text();
      const parsed = parseSrtSubtitles(rawText);
      if (parsed.length === 0) {
        notifyStatus(
          tr('SRT dosyasında geçerli zamanlı altyazı bulunamadı.', 'No valid SRT entries found.')
        );
        return;
      }
      commitProject((prev) => ({
        ...prev,
        textClips: [...prev.textClips, ...parsed],
      }));
      setSelectedTextId(parsed[0].id);
      setActiveTab('text');
      notifyStatus(
        tr(
          `${parsed.length} adet SRT altyazı satırı timeline'a aktarıldı.`,
          `Imported ${parsed.length} SRT subtitle blocks to timeline.`
        )
      );
    } catch {
      notifyStatus(tr('SRT dosyası okunamadı.', 'Failed to read SRT file.'));
    }
  };

  const handleGenerateAutoCaptions = async () => {
    if (isGeneratingCaptions || isTranslatingCaptions) return;
    setIsGeneratingCaptions(true);
    setCaptionError(null);
    setCaptionProgressLabel(tr('Ses ayrıştırılıyor...', 'Extracting audio...'));

    try {
      let sourceBlob: Blob = getActiveSourceFile();
      let sourceOffsetSec = 0;
      if (captionAudioSourceId !== 'primary') {
        const reg = getAudioClipBlob(captionAudioSourceId);
        const aClip = project.audioClips.find((a) => a.id === captionAudioSourceId);
        if (reg?.blob) {
          sourceBlob = reg.blob;
          sourceOffsetSec = aClip ? aClip.timelineStart : 0;
        }
      }
      const extracted = await extractMonoWavForTranscription(sourceBlob);
      setCaptionProgressLabel(tr('Konuşma çözülüyor...', 'Transcribing speech...'));

      const result = await requestAutoCaptions({
        audioBase64: extracted.audioBase64,
        mimeType: extracted.mimeType,
        durationSec: extracted.durationSec,
        language: captionLang,
        density: captionDensity,
        speechWindows: extracted.speechWindows,
      });

      if (!result.segments || result.segments.length === 0) {
        const msg = tr(
          'Videoda çözümlenecek belirgin bir konuşma algılanamadı.',
          'No clear spoken speech was detected in this video.'
        );
        setCaptionError(msg);
        notifyStatus(msg);
        return;
      }

      setCaptionProgressLabel(tr('Zaman çizelgesine ekleniyor...', 'Adding to timeline...'));
      const rawGeneratedClips = buildSubtitleTextClips(
        result.segments,
        captionStyle,
        project.fps,
        captionAudioSourceId === 'primary' ? project.videoClips : [],
        PRIMARY_MEDIA_ID
      );
      const generatedClips = rawGeneratedClips.map((c) => {
        const shiftedStart =
          captionAudioSourceId === 'primary'
            ? c.timelineStart
            : snapToFrame(Math.max(0, c.timelineStart + sourceOffsetSec), project.fps);
        const withPos = {...c, timelineStart: shiftedStart};
        if (captionKaraokeEnabled) {
          return {
            ...withPos,
            karaokeEnabled: true,
            wordTimings: buildWordTimingsForClip(withPos.text, withPos.durationSec),
          };
        }
        return withPos;
      });

      if (generatedClips.length === 0) {
        const msg = tr('Altyazı blokları oluşturulamadı.', 'Could not create subtitle blocks.');
        setCaptionError(msg);
        notifyStatus(msg);
        return;
      }

      commitProject((prev) => ({
        ...prev,
        textClips: captionReplaceExisting
          ? generatedClips
          : [...prev.textClips, ...generatedClips],
      }));
      setSelectedTextId(generatedClips[0].id);
      setSelectedLayerType('text');
      setActiveTab('text');
      notifyStatus(
        tr(
          `${generatedClips.length} adet otomatik altyazı T1 katmanına eklendi.`,
          `Added ${generatedClips.length} auto-captions to track T1.`
        )
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('Otomatik altyazı oluşturulurken hata oluştu.', 'Failed to generate auto captions.');
      setCaptionError(msg);
      notifyStatus(msg);
    } finally {
      setIsGeneratingCaptions(false);
      setCaptionProgressLabel('');
    }
  };

  const handleTranslateCaptions = async () => {
    if (isTranslatingCaptions || isGeneratingCaptions) return;
    const targets = project.textClips
      .filter((t) => t.text.trim().length > 0)
      .map((t) => ({id: t.id, text: t.text.trim()}));
    if (targets.length === 0) return;

    setIsTranslatingCaptions(true);
    setCaptionError(null);
    try {
      const translated = await requestTranslateCaptions({
        segments: targets,
        targetLanguage: captionTranslateLang,
      });
      if (translated.length === 0) {
        throw new Error(tr('Çeviri sonucu boş döndü.', 'Translation returned empty result.'));
      }
      const map = new Map<string, string>();
      for (const item of translated) {
        if (item.id && item.text?.trim()) {
          map.set(item.id, item.text.trim());
        }
      }
      commitProject((prev) => ({
        ...prev,
        textClips: prev.textClips.map((clip) =>
          map.has(clip.id) ? {...clip, text: map.get(clip.id)!} : clip
        ),
      }));
      notifyStatus(
        tr(
          `${map.size} altyazı satırı başarıyla çevrildi.`,
          `Translated ${map.size} subtitle lines.`
        )
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('Altyazı çevirisi başarısız oldu.', 'Subtitle translation failed.');
      setCaptionError(msg);
      notifyStatus(msg);
    } finally {
      setIsTranslatingCaptions(false);
    }
  };

  const handleApplyCaptionStyleToAll = () => {
    if (project.textClips.length === 0) return;
    const patch = getCaptionStylePatch(captionStyle);
    commitProject((prev) => ({
      ...prev,
      textClips: prev.textClips.map((clip) => ({
        ...clip,
        ...patch,
      })),
    }));
    notifyStatus(
      tr(
        'Seçili altyazı stili tüm satırlara uygulandı.',
        'Applied selected caption style to all lines.'
      )
    );
  };

  const handleExportSrtFile = async () => {
    try {
      const ok = await downloadSrtFile(project.textClips, file.file.name || 'morph-video');
      if (ok) {
        notifyStatus(tr('Altyazılar .SRT olarak kaydedildi.', 'Exported subtitles as .SRT.'));
      } else {
        notifyStatus(tr('Dışa aktarılacak altyazı bulunamadı.', 'No subtitles to export.'));
      }
    } catch {
      notifyStatus(tr('.SRT altyazı dosyası kaydedilemedi.', 'Failed to export .SRT subtitle file.'));
    }
  };

  const handleExportVttFile = async () => {
    try {
      const ok = await downloadVttFile(project.textClips, file.file.name || 'morph-video');
      if (ok) {
        notifyStatus(tr('Altyazılar .VTT (WebVTT) olarak kaydedildi.', 'Exported subtitles as .VTT.'));
      } else {
        notifyStatus(tr('Dışa aktarılacak altyazı bulunamadı.', 'No subtitles to export.'));
      }
    } catch {
      notifyStatus(tr('.VTT altyazı dosyası kaydedilemedi.', 'Failed to export .VTT subtitle file.'));
    }
  };

  const handleExportAssFile = async () => {
    try {
      const ok = await downloadAssFile(project.textClips, file.file.name || 'morph-video');
      if (ok) {
        notifyStatus(tr('Stilli altyazılar .ASS olarak kaydedildi.', 'Exported styled subtitles as .ASS.'));
      } else {
        notifyStatus(tr('Dışa aktarılacak altyazı bulunamadı.', 'No subtitles to export.'));
      }
    } catch {
      notifyStatus(tr('.ASS altyazı dosyası kaydedilemedi.', 'Failed to export .ASS subtitle file.'));
    }
  };

  const handleImportAssFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const content = await f.text();
      const parsed = parseAssSubtitles(content, project.fps);
      if (parsed.length === 0) {
        notifyStatus(tr('.ASS dosyasında altyazı satırı bulunamadı.', 'No subtitle events found in .ASS file.'));
        return;
      }
      commitProject((prev) => ({
        ...prev,
        textClips: [...prev.textClips, ...parsed],
      }));
      setSelectedTextId(parsed[0].id);
      setSelectedLayerType('text');
      notifyStatus(
        tr(
          `${parsed.length} adet .ASS altyazı katmanı içe aktarıldı.`,
          `Imported ${parsed.length} .ASS subtitle layers.`
        )
      );
    } catch {
      notifyStatus(tr('.ASS dosyası okunamadı.', 'Failed to parse .ASS file.'));
    }
  };

  const getClipSourceDurationBound = (c: TimelineVideoClip): number => {
    const mid = getClipMediaId(c);
    const assetDur = Number((project.mediaAssets || []).find((m) => m.id === mid)?.durationSec);
    if (Number.isFinite(assetDur) && assetDur > 0) return assetDur;
    if (mid === PRIMARY_MEDIA_ID && Number.isFinite(duration) && duration > 0) return duration;
    return c.sourceEnd;
  };

  const handleSlipSelectedClip = (deltaSec: number) => {
    if (!selectedClip) return;
    const span = selectedClip.sourceEnd - selectedClip.sourceStart;
    const assetMax = getClipSourceDurationBound(selectedClip);
    const minStart = Math.max(0, selectedClip.lockedSourceStart ?? 0);
    const maxEnd =
      typeof selectedClip.lockedSourceEnd === 'number'
        ? Math.min(assetMax, selectedClip.lockedSourceEnd)
        : assetMax;
    const nextStart = Math.max(minStart, Math.min(maxEnd - span, selectedClip.sourceStart + deltaSec));
    const nextEnd = nextStart + span;
    if (nextEnd > maxEnd + 0.001 || Math.abs(nextStart - selectedClip.sourceStart) < 0.01) {
      notifyStatus(tr('Klip kaynak sınırına ulaştı.', 'Clip reached source boundary.'));
      return;
    }
    commitProject((prev) => ({
      ...prev,
      videoClips: prev.videoClips.map((c) =>
        c.id === selectedClip.id ? {...c, sourceStart: nextStart, sourceEnd: nextEnd} : c
      ),
    }));
    notifyStatus(
      tr(
        `Slip kaydırıldı (${deltaSec > 0 ? '+' : ''}${deltaSec.toFixed(2)}s)`,
        `Slipped clip (${deltaSec > 0 ? '+' : ''}${deltaSec.toFixed(2)}s)`
      )
    );
  };

  const handleRollSelectedClipSeam = (deltaSec: number) => {
    if (!selectedClip || isClipPipOverlay(selectedClip)) {
      notifyStatus(tr('Roll için ana akışta bir klip seçin.', 'Select a main-timeline clip to roll.'));
      return;
    }
    const selTrack = getClipTrackIndex(selectedClip);
    const v1 = project.videoClips
      .filter(
        (c) =>
          !isClipPipOverlay(c) &&
          (!project.allowVideoLayerOverlap || getClipTrackIndex(c) === selTrack)
      )
      .sort((a, b) => a.timelineStart - b.timelineStart || getClipTrackIndex(b) - getClipTrackIndex(a));
    const idx = v1.findIndex((c) => c.id === selectedClip.id);
    if (idx < 0 || idx >= v1.length - 1) {
      notifyStatus(tr('Roll için sağda bitişik bir klip gerekli.', 'Roll requires an adjacent next clip.'));
      return;
    }
    const cur = v1[idx];
    const next = v1[idx + 1];
    if (Math.abs(clipTimelineEnd(cur) - next.timelineStart) > 0.08) {
      notifyStatus(tr('Ek yeri kaydırma için klipler bitişik olmalıdır.', 'Clips must be adjacent to roll the edit point.'));
      return;
    }
    if (cur.isFreezeFrame || next.isFreezeFrame) {
      notifyStatus(tr('Dondurulmuş kare ek yeri kaydırılamaz.', 'Cannot roll a freeze-frame seam.'));
      return;
    }
    const curSpeed = cur.speed || 1;
    const nextSpeed = next.speed || 1;
    const curAssetMax = getClipSourceDurationBound(cur);
    const nextAssetMax = getClipSourceDurationBound(next);
    const curMinStart = Math.max(0, cur.lockedSourceStart ?? 0);
    const curMaxEnd =
      typeof cur.lockedSourceEnd === 'number' ? Math.min(curAssetMax, cur.lockedSourceEnd) : curAssetMax;
    const nextMinStart = Math.max(0, next.lockedSourceStart ?? 0);
    const nextMaxEnd =
      typeof next.lockedSourceEnd === 'number' ? Math.min(nextAssetMax, next.lockedSourceEnd) : nextAssetMax;

    const curNewSourceStart = cur.reversed
      ? cur.sourceStart - deltaSec * curSpeed
      : cur.sourceStart;
    const curNewSourceEnd = cur.reversed
      ? cur.sourceEnd
      : cur.sourceEnd + deltaSec * curSpeed;

    const nextNewSourceStart = next.reversed
      ? next.sourceStart
      : next.sourceStart + deltaSec * nextSpeed;
    const nextNewSourceEnd = next.reversed
      ? next.sourceEnd - deltaSec * nextSpeed
      : next.sourceEnd;

    if (
      curNewSourceEnd - curNewSourceStart < 0.25 ||
      curNewSourceStart < curMinStart - 0.001 ||
      curNewSourceEnd > curMaxEnd + 0.001 ||
      nextNewSourceEnd - nextNewSourceStart < 0.25 ||
      nextNewSourceStart < nextMinStart - 0.001 ||
      nextNewSourceEnd > nextMaxEnd + 0.001
    ) {
      notifyStatus(tr('Ek yeri daha fazla kaydırılamıyor.', 'Cannot roll edit point further.'));
      return;
    }
    commitProject((prev) => ({
      ...prev,
      videoClips: prev.videoClips.map((c) => {
        if (c.id === cur.id) {
          return {
            ...c,
            sourceStart: curNewSourceStart,
            sourceEnd: curNewSourceEnd,
          };
        }
        if (c.id === next.id) {
          return {
            ...c,
            sourceStart: nextNewSourceStart,
            sourceEnd: nextNewSourceEnd,
            timelineStart: Math.max(0, c.timelineStart + deltaSec),
          };
        }
        return c;
      }),
    }));
    notifyStatus(
      tr(
        `Roll ek yeri kaydırıldı (${deltaSec > 0 ? '+' : ''}${deltaSec.toFixed(2)}s)`,
        `Rolled seam (${deltaSec > 0 ? '+' : ''}${deltaSec.toFixed(2)}s)`
      )
    );
  };

  const handleExportPngSequenceZip = async () => {
    const vid = videoRef.current;
    const srcUrl = vid?.currentSrc || vid?.src || primaryPreviewVideoSrc;
    if (!vid || !srcUrl || !Number.isFinite(vid.duration) || vid.duration <= 0) {
      notifyStatus(tr('Önce geçerli bir video yükleyin.', 'Load a valid video first.'));
      return;
    }
    if (isPlaying) {
      vid.pause();
      setIsPlaying(false);
    }
    const offVid = document.createElement('video');
    offVid.muted = true;
    offVid.playsInline = true;
    offVid.preload = 'auto';
    offVid.crossOrigin = 'anonymous';
    try {
      notifyStatus(tr('PNG kare dizisi (ZIP) hazırlanıyor…', 'Building PNG frame sequence ZIP…'));
      offVid.src = srcUrl;
      await new Promise<void>((resolve, reject) => {
        if (offVid.readyState >= 1 && Number.isFinite(offVid.duration) && offVid.duration > 0) {
          resolve();
          return;
        }
        const timer = window.setTimeout(() => resolve(), 3000);
        offVid.addEventListener(
          'loadedmetadata',
          () => {
            window.clearTimeout(timer);
            resolve();
          },
          {once: true}
        );
        offVid.addEventListener(
          'error',
          () => {
            window.clearTimeout(timer);
            reject(new Error('Failed to load offscreen video'));
          },
          {once: true}
        );
        offVid.load();
      });

      const offDur = Number.isFinite(offVid.duration) && offVid.duration > 0 ? offVid.duration : vid.duration;
      const targetClip = selectedClip || activeTimelineClip || project.videoClips[0] || null;
      const rangeStart = Math.max(0, Math.min(offDur - 0.05, targetClip ? targetClip.sourceStart : 0));
      const rangeEnd = Math.min(
        offDur,
        Math.max(rangeStart + 0.05, targetClip ? targetClip.sourceEnd : offDur)
      );
      const spanDur = Math.max(0.05, rangeEnd - rangeStart);

      const {default: JSZip} = await import('jszip');
      const zip = new JSZip();
      const rawW = offVid.videoWidth || vid.videoWidth || 640;
      const rawH = offVid.videoHeight || vid.videoHeight || 360;
      const rotNorm = ((project.rotateDeg % 360) + 360) % 360;
      const swapAxes = rotNorm === 90 || rotNorm === 270;
      const outBaseW = swapAxes ? rawH : rawW;
      const outBaseH = swapAxes ? rawW : rawH;
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(1280, outBaseW);
      canvas.height = Math.round(canvas.width * (outBaseH / Math.max(1, outBaseW)));
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const activeFilterCss = cssFilter && cssFilter !== 'none' ? cssFilter : 'none';
      const frameCount = Math.min(24, Math.max(6, Math.round(Math.min(12, spanDur) * 2)));
      for (let i = 0; i < frameCount; i++) {
        const frac = frameCount > 1 ? i / (frameCount - 1) : 0;
        const tSec = Math.min(
          Math.max(rangeStart, rangeEnd - 0.03),
          Math.max(rangeStart, rangeStart + frac * spanDur)
        );
        offVid.currentTime = tSec;
        await new Promise<void>((resolve) => {
          const done = () => resolve();
          offVid.addEventListener('seeked', done, {once: true});
          window.setTimeout(done, 420);
        });
        ctx.save();
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.filter = activeFilterCss;
        ctx.translate(canvas.width / 2, canvas.height / 2);
        if (project.rotateDeg) {
          ctx.rotate((project.rotateDeg * Math.PI) / 180);
        }
        ctx.scale(project.flipH ? -1 : 1, project.flipV ? -1 : 1);
        const drawW = swapAxes ? canvas.height : canvas.width;
        const drawH = swapAxes ? canvas.width : canvas.height;
        ctx.drawImage(offVid, -drawW / 2, -drawH / 2, drawW, drawH);
        ctx.restore();
        const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
        if (blob) {
          zip.file(`frame_${String(i + 1).padStart(4, '0')}.png`, blob);
        }
      }
      const zipBlob = await zip.generateAsync({type: 'blob'});
      const base = (file.file.name || 'morph-video').replace(/\.[^/.]+$/, '');
      const saveRes = await saveOrDownloadBlob(zipBlob, `${base}_frames_png.zip`);
      notifyStatus(
        saveRes === 'saved'
          ? tr(`${frameCount} kare PNG ZIP olarak kaydedildi.`, `Saved ${frameCount} PNG frames as ZIP.`)
          : tr(`${frameCount} kare PNG ZIP olarak indirildi.`, `Exported ${frameCount} PNG frames as ZIP.`)
      );
    } catch {
      notifyStatus(tr('PNG kare dizisi oluşturulamadı.', 'Failed to export PNG sequence.'));
    } finally {
      offVid.pause();
      offVid.removeAttribute('src');
      offVid.load();
    }
  };

  const handleClearAllTextClips = () => {
    if (project.textClips.length === 0) return;
    commitProject((prev) => ({
      ...prev,
      textClips: [],
    }));
    setSelectedTextId(null);
    notifyStatus(tr('Tüm altyazı ve metin katmanları temizlendi.', 'Cleared all subtitle/text layers.'));
  };

  // ============================================================================
  // MULTI-SOURCE VIDEO IMPORT (V1 APPEND / V2+ PIP OVERLAY) & LAYER SWITCHING
  // ============================================================================
  const triggerImportVideos = (targetTrack: number) => {
    importTargetTrackRef.current = targetTrack;
    mediaImportInputRef.current?.click();
  };

  const handleAddTrackRow = (kind: 'audio' | 'text' | 'pip') => {
    if (kind === 'audio') {
      const independentAudios = project.audioClips.filter((a) => a.kind !== 'original');
      const {byRow: attachedByRow} = computeAttachedAudioRowMap(
        project.videoClips,
        independentAudios
      );
      const maxUsedInd = independentAudios.reduce((m, a) => Math.max(m, a.trackRow ?? 0), 0);
      const maxUsedAtt = Object.keys(attachedByRow).reduce((m, k) => Math.max(m, Number(k)), 0);
      const curCount = Math.min(
        6,
        Math.max(1, Math.max(maxUsedInd, maxUsedAtt) + 1, 1 + extraTrackRows.audio)
      );
      if (curCount >= 6) return;
      const nextCount = curCount + 1;
      const nextRows = {
        ...extraTrackRows,
        audio: Math.max(extraTrackRows.audio + 1, nextCount - 1),
      };
      setExtraTrackRows(nextRows);
      commitProject((prev) => ({...prev, extraTrackRows: nextRows}));
      window.requestAnimationFrame(() => {
        const sc = timelineScrollRef.current;
        if (sc) sc.scrollTo({top: sc.scrollHeight, behavior: 'smooth'});
      });
      notifyStatus(tr(`Yeni ses satırı (A${nextCount}) eklendi.`, `Added audio row (A${nextCount}).`));
      return;
    }
    if (kind === 'text') {
      const maxUsed =
        project.textClips.length > 0
          ? project.textClips.reduce((m, t) => Math.max(m, t.trackRow ?? 0), 0)
          : -1;
      const curCount = Math.min(6, Math.max(maxUsed + 1, extraTrackRows.text));
      if (curCount >= 6) return;
      const nextCount = curCount + 1;
      const nextRows = {
        ...extraTrackRows,
        text: Math.max(extraTrackRows.text + 1, nextCount),
      };
      setExtraTrackRows(nextRows);
      commitProject((prev) => ({...prev, extraTrackRows: nextRows}));
      notifyStatus(tr(`Yeni metin satırı (T${nextCount}) eklendi.`, `Added text row (T${nextCount}).`));
      return;
    }
    const maxUsedPip = project.videoClips
      .filter((c) => getClipTrackIndex(c) >= 1)
      .reduce((m, c) => Math.max(m, getClipTrackIndex(c)), 0);
    const curPipCount = Math.min(4, Math.max(maxUsedPip, extraTrackRows.pip));
    if (curPipCount >= 4) return;
    const nextPipCount = curPipCount + 1;
    const nextRows = {
      ...extraTrackRows,
      pip: Math.max(extraTrackRows.pip + 1, nextPipCount),
    };
    setExtraTrackRows(nextRows);
    commitProject((prev) => ({...prev, extraTrackRows: nextRows}));
    window.requestAnimationFrame(() => {
      const sc = timelineScrollRef.current;
      if (sc) sc.scrollTo({top: 0, behavior: 'smooth'});
    });
    notifyStatus(
      tr(`Yeni PiP satırı (V${nextPipCount + 1}) eklendi.`, `Added PiP row (V${nextPipCount + 1}).`)
    );
  };

  const handleRemoveEmptyTrackRow = (kind: 'audio' | 'text' | 'pip', rowIdx?: number) => {
    if (kind === 'pip') {
      const maxUsedPip = project.videoClips
        .filter((c) => getClipTrackIndex(c) >= 1)
        .reduce((m, c) => Math.max(m, getClipTrackIndex(c)), 0);
      const curPipCount = Math.min(4, Math.max(maxUsedPip, extraTrackRows.pip));
      if (curPipCount < 1) return;

      let targetRow = rowIdx;
      if (targetRow === undefined) {
        for (let r = curPipCount; r >= 1; r -= 1) {
          if (!project.videoClips.some((c) => getClipTrackIndex(c) === r)) {
            targetRow = r;
            break;
          }
        }
        if (targetRow === undefined && !project.videoClips.some((c) => getClipTrackIndex(c) === 0)) {
          targetRow = 0;
        }
      }
      if (targetRow === undefined || targetRow < 0) return;
      if (project.videoClips.some((c) => getClipTrackIndex(c) === targetRow)) return;

      const hasHigher = project.videoClips.some((c) => getClipTrackIndex(c) > targetRow!);
      const nextExtraPip = Math.min(
        Math.max(0, curPipCount - 1),
        Math.max(0, extraTrackRows.pip > 0 ? extraTrackRows.pip - 1 : 0)
      );
      const nextRows = {...extraTrackRows, pip: nextExtraPip};
      setExtraTrackRows(nextRows);
      commitProject((prev) => ({
        ...prev,
        extraTrackRows: nextRows,
        videoClips: hasHigher
          ? relabelTrackClips(
              prev.videoClips.map((c) => {
                const idx = getClipTrackIndex(c);
                if (idx <= targetRow!) return c;
                const nextIdx = idx - 1;
                return {
                  ...c,
                  trackIndex: nextIdx,
                  layerMode: nextIdx === 0 ? 'video' : c.layerMode,
                };
              })
            )
          : prev.videoClips,
      }));
      notifyStatus(
        tr(`Boş V${targetRow + 1} satırı silindi.`, `Removed empty V${targetRow + 1} row.`)
      );
      return;
    }

    if (kind === 'text') {
      const maxUsedText =
        project.textClips.length > 0
          ? project.textClips.reduce((m, t) => Math.max(m, t.trackRow ?? 0), 0)
          : -1;
      const curTextCount = Math.min(6, Math.max(maxUsedText + 1, extraTrackRows.text));
      if (curTextCount < 1) return;

      let targetRow = rowIdx;
      if (targetRow === undefined) {
        for (let r = curTextCount - 1; r >= 0; r -= 1) {
          if (!project.textClips.some((t) => (t.trackRow ?? 0) === r)) {
            targetRow = r;
            break;
          }
        }
      }
      if (targetRow === undefined || targetRow < 0) return;
      if (project.textClips.some((t) => (t.trackRow ?? 0) === targetRow)) return;

      const hasHigher = project.textClips.some((t) => (t.trackRow ?? 0) > targetRow!);
      const nextExtraText = Math.min(
        Math.max(0, curTextCount - 1),
        Math.max(0, extraTrackRows.text > 0 ? extraTrackRows.text - 1 : 0)
      );
      const nextRows = {...extraTrackRows, text: nextExtraText};
      setExtraTrackRows(nextRows);
      commitProject((prev) => ({
        ...prev,
        extraTrackRows: nextRows,
        textClips: hasHigher
          ? prev.textClips.map((t) => {
              const r = t.trackRow ?? 0;
              return r > targetRow! ? {...t, trackRow: r - 1} : t;
            })
          : prev.textClips,
      }));
      notifyStatus(
        tr(`Boş T${targetRow + 1} satırı silindi.`, `Removed empty T${targetRow + 1} row.`)
      );
      return;
    }

    // Audio rows: A1..A6 (allow deleting empty A1 too whenever curAudioCount > 1 so A2 -> A1, A3 -> A2!)
    const independentAudios = project.audioClips.filter((a) => a.kind !== 'original');
    const {byRow: attachedByRow, rowByClipId: attachedRowByClipId} = computeAttachedAudioRowMap(
      project.videoClips,
      independentAudios
    );
    const maxUsedInd = independentAudios.reduce((m, a) => Math.max(m, a.trackRow ?? 0), 0);
    const maxUsedAtt = Object.keys(attachedByRow).reduce((m, k) => Math.max(m, Number(k)), 0);
    const curAudioCount = Math.min(
      6,
      Math.max(1, Math.max(maxUsedInd, maxUsedAtt) + 1, 1 + extraTrackRows.audio)
    );
    if (curAudioCount <= 1) return;

    const isAudioRowOccupied = (r: number) =>
      (attachedByRow[r]?.length ?? 0) > 0 ||
      independentAudios.some((a) => (a.trackRow ?? 0) === r);

    let targetRow = rowIdx;
    if (targetRow === undefined) {
      for (let r = curAudioCount - 1; r >= 0; r -= 1) {
        if (!isAudioRowOccupied(r)) {
          targetRow = r;
          break;
        }
      }
    }
    if (targetRow === undefined || targetRow < 0) return;
    if (isAudioRowOccupied(targetRow)) return;

    const hasHigherInd = independentAudios.some((a) => (a.trackRow ?? 0) > targetRow!);
    const hasHigherAtt = Object.values(attachedRowByClipId).some((r) => r > targetRow!);
    const nextExtraAudio = Math.min(
      Math.max(0, curAudioCount - 2),
      Math.max(0, extraTrackRows.audio > 0 ? extraTrackRows.audio - 1 : 0)
    );
    const nextRows = {...extraTrackRows, audio: nextExtraAudio};
    setExtraTrackRows(nextRows);
    commitProject((prev) => ({
      ...prev,
      extraTrackRows: nextRows,
      audioClips: hasHigherInd
        ? prev.audioClips.map((a) => {
            if (a.kind === 'original') return a;
            const r = a.trackRow ?? 0;
            return r > targetRow! ? {...a, trackRow: Math.max(0, r - 1)} : a;
          })
        : prev.audioClips,
      videoClips: hasHigherAtt
        ? prev.videoClips.map((c) => {
            const curRow = attachedRowByClipId[c.id];
            if (curRow !== undefined && curRow > targetRow!) {
              return {...c, audioTrackRow: Math.max(0, curRow - 1)};
            }
            return c;
          })
        : prev.videoClips,
    }));
    notifyStatus(
      tr(`Boş A${targetRow + 1} satırı silindi.`, `Removed empty A${targetRow + 1} row.`)
    );
  };

  const handleImportMultiVideos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setIsImportingMedia(true);
    const targetTrack = importTargetTrackRef.current;
    try {
      const probedAssets: ProjectMediaAssetMeta[] = [];
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        const mediaId = `media-${Date.now().toString(36)}-${i}`;
        const meta = await probeVideoAssetMetadata(f, mediaId, f.name, false);
        probedAssets.push(meta);
      }

      let lastNewClipId: string | null = null;
      commitProject((prev) => {
        let nextClips = [...prev.videoClips];
        let cursorPlayhead = playhead;
        for (const asset of probedAssets) {
          const appended = createAppendedVideoClip(
            nextClips,
            asset,
            targetTrack,
            cursorPlayhead,
            prev.fps
          );
          nextClips = appended.clips;
          lastNewClipId = appended.newClipId;
          if (targetTrack >= 1) {
            cursorPlayhead += Math.min(2, asset.durationSec);
          }
        }
        return {
          ...prev,
          mediaAssets: [...(prev.mediaAssets || []), ...probedAssets],
          videoClips: nextClips,
        };
      });
      if (lastNewClipId) setSelectedClipId(lastNewClipId);
      notifyStatus(
        targetTrack >= 1
          ? tr(
              `${probedAssets.length} video V${targetTrack + 1} PiP üst katmanına eklendi.`,
              `Added ${probedAssets.length} video(s) to V${targetTrack + 1} PiP overlay track.`
            )
          : tr(
              `${probedAssets.length} video ana zaman çizelgesine (V1) eklendi.`,
              `Appended ${probedAssets.length} video(s) to V1 main timeline.`
            )
      );
    } catch {
      notifyStatus(tr('Video dosyası içe aktarılamadı.', 'Failed to import video clip(s).'));
    } finally {
      setIsImportingMedia(false);
    }
  };

  const handleToggleSelectedClipLayer = () => {
    if (selectedLayerType === 'text' && selectedTextId) {
      const target = project.textClips.find((t) => t.id === selectedTextId);
      if (!target) return;
      const maxRow = Math.min(
        5,
        Math.max(
          1,
          extraTrackRows.text - 1,
          project.textClips.reduce((m, t) => Math.max(m, t.trackRow ?? 0), 0)
        )
      );
      const curRow = target.trackRow ?? 0;
      const nextRow = curRow >= maxRow ? 0 : curRow + 1;
      commitProject((prev) => ({
        ...prev,
        textClips: moveTextClipOnTimeline(
          prev.textClips,
          selectedTextId,
          target.timelineStart,
          prev.fps,
          nextRow
        ),
      }));
      notifyStatus(
        tr(`Metin T${nextRow + 1} satırına taşındı.`, `Moved text to row T${nextRow + 1}.`)
      );
      return;
    }

    if (selectedLayerType === 'audio' && selectedAudioId) {
      let targetId = selectedAudioId;
      if (targetId.startsWith('orig:')) {
        const detached = detachOriginalAudioClip(targetId.slice(5), true);
        if (!detached) return;
        targetId = detached;
      }
      let movedRow = 1;
      commitProject((prev) => {
        const item = prev.audioClips.find((a) => a.id === targetId);
        if (!item) return prev;
        const maxRow = Math.min(
          5,
          Math.max(
            1,
            extraTrackRows.audio,
            prev.audioClips
              .filter((a) => a.kind !== 'original')
              .reduce((m, a) => Math.max(m, a.trackRow ?? 0), 0)
          )
        );
        const curRow = item.trackRow ?? 0;
        movedRow = curRow >= maxRow ? 0 : curRow + 1;
        return {
          ...prev,
          audioClips: moveAudioClipOnTimeline(
            prev.audioClips,
            targetId,
            item.timelineStart,
            prev.fps,
            movedRow,
            getAttachedV1AudioIntervals(
              prev.videoClips,
              prev.audioClips.filter((a) => a.kind !== 'original' && a.id !== targetId)
            )
          ),
        };
      });
      notifyStatus(
        tr(`Ses A${movedRow + 1} satırına taşındı.`, `Moved audio to row A${movedRow + 1}.`)
      );
      return;
    }

    if (!selectedClip) return;
    const res = toggleClipTrackLayer(
      project.videoClips,
      selectedClip.id,
      project.fps,
      Boolean(project.allowVideoLayerOverlap)
    );
    if (!res.didMove) {
      notifyStatus(
        res.reason || tr('Bu klip katman değiştiremiyor.', 'Cannot switch track layer for this clip.')
      );
      return;
    }
    commitProject((prev) => ({
      ...prev,
      videoClips: res.clips,
    }));
    notifyStatus(
      res.movedToTrack === 1
        ? tr('Klip alt video satırına (V2) taşındı.', 'Moved clip to lower video row (V2).')
        : tr('Klip ana video satırına (V1) taşındı.', 'Moved clip to main video row (V1).')
    );
  };

  const handleSetClipLayerMode = (clipId: string, mode: 'video' | 'pip') => {
    commitProject((prev) => ({
      ...prev,
      videoClips: setVideoClipLayerMode(
        prev.videoClips,
        clipId,
        mode,
        prev.fps,
        Boolean(prev.allowVideoLayerOverlap)
      ),
    }));
    notifyStatus(
      mode === 'pip'
        ? tr('Klip PiP (küçük pencere) moduna alındı.', 'Switched clip to PiP overlay mode.')
        : tr('Klip normal tam ekran video moduna alındı.', 'Switched clip to normal full-frame video mode.')
    );
  };

  const handleToggleAllowVideoLayerOverlap = () => {
    const nextOverlap = !Boolean(project.allowVideoLayerOverlap);
    commitProject((prev) => ({
      ...prev,
      allowVideoLayerOverlap: nextOverlap,
    }));
    notifyStatus(
      nextOverlap
        ? tr(
            'Alt satırlardaki normal videolar artık zaman olarak üst üste binebilir.',
            'Lower-row normal videos can now overlap in time.'
          )
        : tr(
            'Çakışma engeli açık: Normal videolar (V1–V5) üst üste gelmez.',
            'Overlap protection ON: Normal videos (V1–V5) will not overlap.'
          )
    );
  };

  const handleUpdateSeamTransition = (
    type: 'video' | 'audio' | 'text',
    id: string,
    transitionIn: ClipTransitionType,
    durationSec: number
  ) => {
    if (type === 'video') {
      commitProject((prev) => ({
        ...prev,
        videoClips: prev.videoClips.map((c) =>
          c.id === id ? {...c, transitionIn, transitionDurationSec: durationSec} : c
        ),
      }));
      return;
    }
    if (type === 'audio') {
      const fadeSec = transitionIn === 'none' ? 0 : Math.max(0.15, Number(durationSec.toFixed(2)));
      commitProject((prev) => {
        const target = prev.audioClips.find((a) => a.id === id);
        if (!target) return prev;
        const row = target.trackRow ?? 0;
        // Find immediately preceding audio clip on the same row to apply matching fadeOut for crossfade
        const prevNeighbor = prev.audioClips
          .filter((a) => a.kind !== 'original' && a.id !== id && (a.trackRow ?? 0) === row)
          .find((a) => {
            const end = a.timelineStart + audioClipTimelineDuration(a);
            return Math.abs(target.timelineStart - end) < 0.25;
          });
        return {
          ...prev,
          audioClips: prev.audioClips.map((a) => {
            if (a.id === id) {
              return {
                ...a,
                transitionIn,
                transitionDurationSec: durationSec,
                fadeInSec: fadeSec,
              };
            }
            if (prevNeighbor && a.id === prevNeighbor.id && transitionIn !== 'none') {
              return {...a, fadeOutSec: fadeSec};
            }
            return a;
          }),
        };
      });
      return;
    }
    if (type === 'text') {
      const mappedAnim: TextAnimationPreset =
        transitionIn === 'slide'
          ? 'slide_up'
          : transitionIn === 'zoom'
            ? 'pop'
            : transitionIn === 'none'
              ? 'none'
              : 'fade';
      commitProject((prev) => ({
        ...prev,
        textClips: prev.textClips.map((t) =>
          t.id === id
            ? {
                ...t,
                transitionIn,
                transitionDurationSec: durationSec,
                animation: mappedAnim,
              }
            : t
        ),
      }));
    }
  };

  const startPipDrag = (e: React.PointerEvent, clipId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const stage = previewStageRef.current;
    const target = project.videoClips.find((c) => c.id === clipId);
    if (!stage || !target) return;
    setSelectedClipId(clipId);
    const rect = stage.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const initPip = {...(target.pipRect ?? DEFAULT_PIP_RECT)};

    let didMove = false;
    const onMove = (ev: PointerEvent) => {
      didMove = true;
      const dx = (ev.clientX - startX) / Math.max(1, rect.width);
      const dy = (ev.clientY - startY) / Math.max(1, rect.height);
      let nx = Math.max(0, Math.min(1 - initPip.w, initPip.x + dx));
      let ny = Math.max(0, Math.min(1 - initPip.h, initPip.y + dy));
      const snapX = Math.abs(nx + initPip.w / 2 - 0.5) < 0.025;
      const snapY = Math.abs(ny + initPip.h / 2 - 0.5) < 0.025;
      if (snapX) nx = Math.max(0, Math.min(1 - initPip.w, 0.5 - initPip.w / 2));
      if (snapY) ny = Math.max(0, Math.min(1 - initPip.h, 0.5 - initPip.h / 2));
      setSnapCenterGuides({x: snapX, y: snapY});
      setProject((prev) => {
        const updated = {
          ...prev,
          videoClips: prev.videoClips.map((c) =>
            c.id === clipId
              ? {
                  ...c,
                  pipRect: {
                    ...initPip,
                    x: Number(nx.toFixed(4)),
                    y: Number(ny.toFixed(4)),
                  },
                }
              : c
          ),
        };
        projectRef.current = updated;
        return updated;
      });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setSnapCenterGuides({x: false, y: false});
      if (didMove) commitDragSnapshot();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // [VE-14] Interactive drag & resize for vector shape / blur-box / censor overlays on preview stage
  const startShapeDrag = (
    e: React.PointerEvent,
    shapeId: string,
    mode: 'move' | 'resize' = 'move'
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const stage = previewStageRef.current;
    const target = (projectRef.current.shapeClips || []).find((s) => s.id === shapeId);
    if (!stage || !target) return;
    setSelectedShapeId(shapeId);
    const rect = stage.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const init = {...target};

    let didMove = false;
    const onMove = (ev: PointerEvent) => {
      didMove = true;
      const dx = (ev.clientX - startX) / Math.max(1, rect.width);
      const dy = (ev.clientY - startY) / Math.max(1, rect.height);
      setProject((prev) => {
        const updated = {
          ...prev,
          shapeClips: (prev.shapeClips || []).map((s) => {
            if (s.id !== shapeId) return s;
            if (mode === 'resize') {
              const nw = Math.max(0.06, Math.min(1 - init.x, init.w + dx));
              const nh = Math.max(0.06, Math.min(1 - init.y, init.h + dy));
              return {...s, w: Number(nw.toFixed(4)), h: Number(nh.toFixed(4))};
            }
            const nx = Math.max(0, Math.min(1 - init.w, init.x + dx));
            const ny = Math.max(0, Math.min(1 - init.h, init.y + dy));
            const clampedDx = init.motionKeyframes
              ? Math.max(
                  ...init.motionKeyframes.map((k) => -k.x),
                  Math.min(
                    ...init.motionKeyframes.map((k) => 1 - k.x),
                    nx - init.x
                  )
                )
              : nx - init.x;
            const clampedDy = init.motionKeyframes
              ? Math.max(
                  ...init.motionKeyframes.map((k) => -k.y),
                  Math.min(
                    ...init.motionKeyframes.map((k) => 1 - k.y),
                    ny - init.y
                  )
                )
              : ny - init.y;
            const syncedX = Math.max(0, Math.min(1 - init.w, init.x + clampedDx));
            const syncedY = Math.max(0, Math.min(1 - init.h, init.y + clampedDy));
            return {
              ...s,
              x: Number(syncedX.toFixed(4)),
              y: Number(syncedY.toFixed(4)),
              ...(init.motionKeyframes
                ? {motionKeyframes: shiftMotionKeyframes(init.motionKeyframes, syncedX - init.x, syncedY - init.y)}
                : {}),
            };
          }),
        };
        projectRef.current = updated;
        return updated;
      });
    };
            const cleanupShapeDrag = () => {
              window.removeEventListener('pointermove', onMove);
              window.removeEventListener('pointerup', onUp);
              window.removeEventListener('pointercancel', onCancel);
            };
            const onCancel = () => {
              cleanupShapeDrag();
              if (didMove) {
                setProject((prev) => {
                  const reverted = {
                    ...prev,
                    shapeClips: (prev.shapeClips || []).map((s) => (s.id === shapeId ? init : s)),
                  };
                  projectRef.current = reverted;
                  return reverted;
                });
              }
            };
            const onUp = () => {
              cleanupShapeDrag();
              if (didMove) commitDragSnapshot();
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
            window.addEventListener('pointercancel', onCancel);
  };

  // [VE-14] Add / Move / Delete Shape & Blur-Box Censor layers
  const handleAddShapeLayer = (shapeType: ShapeLayerType) => {
    const dur = Math.min(4, Math.max(1.5, totalTimelineDur - playhead || 3));
    const labels: Record<ShapeLayerType, string> = {
      rect: tr('Kutu', 'Box'),
      circle: tr('Daire', 'Circle'),
      arrow: tr('Ok İşareti', 'Arrow'),
      blur_box: tr('Bulanık Sansür', 'Blur Censor'),
      pixelate_box: tr('Mozaik Sansür', 'Pixelate Censor'),
    };
    const nextShape: TimelineShapeClip = {
      id: `shp-${Date.now().toString(36)}`,
      shapeType,
      label: labels[shapeType],
      timelineStart: snapToFrame(playhead, project.fps),
      durationSec: Number(dur.toFixed(2)),
      x: 0.34,
      y: 0.34,
      w: shapeType === 'arrow' ? 0.34 : 0.32,
      h: shapeType === 'arrow' ? 0.14 : 0.24,
      color: shapeType === 'arrow' ? '#F43F5E' : '#38BDF8',
      strokeWidth: 4,
      opacity: 90,
      blurStrength: shapeType === 'blur_box' || shapeType === 'pixelate_box' ? 18 : 0,
      rotation: 0,
      filled: false,
      trackRow: 0,
    };
    commitProject((prev) => ({
      ...prev,
      shapeClips: [...(prev.shapeClips || []), nextShape],
    }));
    setSelectedShapeId(nextShape.id);
    notifyStatus(
      tr(
        `"${nextShape.label}" katmanı eklendi. Önizlemeden sürükleyip boyutlandırabilirsiniz.`,
        `Added "${nextShape.label}" layer. Drag or resize it on the preview.`
      )
    );
  };

  const handleMoveShapeClip = (shapeId: string, nextStartSec: number, commit = false) => {
    setProject((prev) => {
      const updated = {
        ...prev,
        shapeClips: (prev.shapeClips || []).map((s) =>
          s.id === shapeId
            ? {...s, timelineStart: snapToFrame(Math.max(0, nextStartSec), prev.fps)}
            : s
        ),
      };
      projectRef.current = updated;
      return updated;
    });
    if (commit) commitDragSnapshot();
  };

  const handleDeleteShapeClip = (shapeId: string) => {
    commitProject((prev) => ({
      ...prev,
      shapeClips: (prev.shapeClips || []).filter((s) => s.id !== shapeId),
    }));
    setSelectedShapeId((cur) => (cur === shapeId ? null : cur));
    notifyStatus(tr('Şekil / sansür katmanı silindi.', 'Shape / censor layer deleted.'));
  };

  // [VE-03] Add Adjustment Layer above timeline tracks
  const handleAddAdjustmentLayer = () => {
    const dur = Math.max(2, Math.min(6, Math.max(2, totalTimelineDur - playhead)));
    const adj = createAdjustmentLayerClip(
      snapToFrame(playhead, project.fps),
      dur,
      1,
      tr('Ayar Katmanı', 'Adjustment Layer')
    );
    commitProject((prev) => ({
      ...prev,
      videoClips: [...prev.videoClips, adj],
    }));
    setSelectedClipId(adj.id);
    setSelectedLayerType('video');
    setColorEditScope('clip');
    notifyStatus(
      tr(
        'Ayar Katmanı (V2) eklendi. Renk sekmesinden altındaki tüm klipleri topluca derecelendirin.',
        'Adjustment Layer added on V2. Grade all clips beneath from the Color panel.'
      )
    );
  };

  // [VE-10] Track Lock & Solo toggles (persisted in project)
  const handleToggleTrackLock = (trackKey: string) => {
    commitProject((prev) => {
      const nextLocked = {...(prev.lockedTracks || {})};
      nextLocked[trackKey] = !nextLocked[trackKey];
      return {...prev, lockedTracks: nextLocked};
    });
  };

  const handleToggleTrackSolo = (trackKey: string) => {
    commitProject((prev) => {
      const nextSolo = {...(prev.soloTracks || {})};
      nextSolo[trackKey] = !nextSolo[trackKey];
      return {...prev, soloTracks: nextSolo};
    });
  };

  // [VE-09 & VE-18] Multi-clip selection, bulk delete & Compound Clip group/ungroup
  const handleToggleClipMultiSelect = (clipId: string) => {
    setSelectedClipIds((prev) =>
      prev.includes(clipId) ? prev.filter((id) => id !== clipId) : [...prev, clipId]
    );
    setSelectedClipId(clipId);
    setSelectedLayerType('video');
  };

  const handleBulkDeleteSelectedClips = () => {
    if (selectedClipIds.length === 0) return;
    const locked = project.lockedTracks || {};
    const deletableIds = selectedClipIds.filter((id) => {
      const vc = project.videoClips.find((c) => c.id === id);
      if (!vc) return false;
      return !locked[`v${getClipTrackIndex(vc) + 1}`];
    });
    if (deletableIds.length === 0) {
      notifyStatus(tr('Seçili klipler kilitli kanallarda.', 'Selected clips are on locked tracks.'));
      return;
    }
    const remaining = project.videoClips.filter((c) => !deletableIds.includes(c.id));
    if (remaining.length === 0) {
      notifyStatus(tr('En az bir video klibi kalmalıdır.', 'At least one video clip must remain.'));
      return;
    }
    commitProject((prev) => ({
      ...prev,
      videoClips: relabelTrackClips(prev.videoClips.filter((c) => !deletableIds.includes(c.id))),
    }));
    setSelectedClipIds([]);
    setSelectedClipId(remaining[0]?.id || '');
    notifyStatus(
      tr(
        `${deletableIds.length} klip topluca silindi.`,
        `Deleted ${deletableIds.length} selected clips.`
      )
    );
  };

  const handleToggleCompoundGroup = () => {
    const ids =
      selectedClipIds.length >= 2
        ? selectedClipIds
        : selectedClip?.compoundGroupId
          ? project.videoClips
              .filter((c) => c.compoundGroupId === selectedClip.compoundGroupId)
              .map((c) => c.id)
          : [];
    if (ids.length < 2) {
      notifyStatus(
        tr(
          'Bileşik klip oluşturmak için Çoklu Seçim ile en az 2 klip seçin.',
          'Select at least 2 clips in Multi-Select mode to create a Compound Clip.'
        )
      );
      return;
    }
    const alreadyGrouped = ids.every((id) =>
      Boolean(project.videoClips.find((c) => c.id === id)?.compoundGroupId)
    );
    if (alreadyGrouped) {
      commitProject((prev) => ({
        ...prev,
        videoClips: prev.videoClips.map((c) =>
          ids.includes(c.id) ? {...c, compoundGroupId: undefined, compoundLabel: undefined} : c
        ),
      }));
      notifyStatus(tr('Bileşik klip grubu çözüldü.', 'Compound clip ungrouped.'));
      return;
    }
    const gid = `cmp-${Date.now().toString(36)}`;
    const glabel = tr('Bileşik Grup', 'Compound');
    commitProject((prev) => ({
      ...prev,
      videoClips: prev.videoClips.map((c) =>
        ids.includes(c.id) ? {...c, compoundGroupId: gid, compoundLabel: glabel} : c
      ),
    }));
    notifyStatus(
      tr(
        `${ids.length} klip Bileşik Klip (GRP) olarak gruplandı.`,
        `Grouped ${ids.length} clips into a Compound Clip (GRP).`
      )
    );
  };

  // [VE-13] Draggable timeline keyframe diamonds + Prev/Next keyframe navigation
  const handleMoveKeyframe = (
    clipId: string,
    keyframeId: string,
    nextOffsetSec: number,
    commit = false
  ) => {
    setProject((prev) => {
      const updated = {
        ...prev,
        videoClips: prev.videoClips.map((c) => {
          if (c.id !== clipId) return c;
          const dur = Math.max(0.1, clipTimelineDuration(c));
          const clamped = Number(Math.max(0, Math.min(dur, nextOffsetSec)).toFixed(2));
          return {
            ...c,
            keyframes: c.keyframes.map((k) =>
              k.id === keyframeId ? {...k, timeOffsetSec: clamped} : k
            ),
          };
        }),
      };
      projectRef.current = updated;
      return updated;
    });
    if (commit) commitDragSnapshot();
  };

  const handleJumpKeyframe = (direction: 'prev' | 'next') => {
    const clip = selectedClip ?? activeTimelineClip;
    if (!clip || !clip.keyframes || clip.keyframes.length === 0) {
      notifyStatus(tr('Seçili klipte keyframe yok.', 'No keyframes on selected clip.'));
      return;
    }
    const times = clip.keyframes
      .map((k) => clip.timelineStart + k.timeOffsetSec)
      .sort((a, b) => a - b);
    const target =
      direction === 'prev'
        ? [...times].reverse().find((t) => t < playhead - 0.04) ?? times[0]
        : times.find((t) => t > playhead + 0.04) ?? times[times.length - 1];
    if (typeof target === 'number') {
      seekTimelineTo(target);
    }
  };

  // [VE-07 & VE-08] Chapter Markers, Split-at-Beats & YouTube Chapters (.txt)
  const handleAddMarkerAtPlayhead = () => {
    const t = snapToFrame(playhead, project.fps);
    const existingCount = (project.markers || []).length;
    const nextMarker: TimelineMarker = {
      id: `mk-${Date.now().toString(36)}`,
      timeSec: t,
      label: tr(`Bölüm ${existingCount + 1}`, `Chapter ${existingCount + 1}`),
      color: '#38BDF8',
      kind: 'chapter',
    };
    commitProject((prev) => ({
      ...prev,
      markers: [...(prev.markers || []), nextMarker].sort((a, b) => a.timeSec - b.timeSec),
    }));
    notifyStatus(
      tr(
        `${formatSecondsShort(t)} konumuna bölüm işareti eklendi.`,
        `Added chapter marker at ${formatSecondsShort(t)}.`
      )
    );
  };

  const handleExportYouTubeChapters = async () => {
    const list = project.markers || [];
    if (list.length === 0) {
      notifyStatus(
        tr(
          'Önce zaman çizelgesine en az 1 bölüm işareti ekleyin.',
          'Add at least 1 chapter marker on the timeline first.'
        )
      );
      return;
    }
    const txt = formatYouTubeChapters(list, tr('Giriş', 'Intro'));
    const blob = new Blob([txt], {type: 'text/plain;charset=utf-8'});
    const base = (project.projectName || 'morph-project').replace(/[^a-zA-Z0-9_-]/g, '_');
    await saveOrDownloadBlob(blob, `${base}_youtube_chapters.txt`);
    notifyStatus(
      tr(
        `YouTube Bölümleri (${list.length} işaret) .txt olarak indirildi.`,
        `Exported YouTube Chapters (${list.length} markers) as .txt.`
      )
    );
  };

  const handleSplitAtBeats = () => {
    const beats = (project.beatMarkers && project.beatMarkers.length > 0 ? project.beatMarkers : beatMarkers) || [];
    if (beats.length === 0) {
      notifyStatus(
        tr(
          'Önce "Ritim İşaretleri (Beat Sync)" ile vuruşları tarayın.',
          'Run "Beat Sync" first to detect beats.'
        )
      );
      return;
    }
    const targetTrack = selectedClip ? getClipTrackIndex(selectedClip) : 0;
    const res = splitVideoClipsAtTimestamps(project.videoClips, beats, project.fps, targetTrack);
    if (res.splitCount === 0) {
      notifyStatus(tr('Ritim konumlarında bölünecek uygun klip aralığı yok.', 'No splittable clip spans at beat positions.'));
      return;
    }
    commitProject((prev) => ({
      ...prev,
      videoClips: relabelTrackClips(res.clips),
    }));
    notifyStatus(
      tr(
        `Ritimlere göre ${res.splitCount} noktadan otomatik bölündü.`,
        `Auto-split clips at ${res.splitCount} beat markers.`
      )
    );
  };

  // [VE-15] FFmpeg scdet / blackdetect automatic scene & black-frame split
  const handleDetectSceneOrBlack = async (mode: 'scene' | 'black') => {
    if (isDetectingScenes) return;
    setIsDetectingScenes(true);
    notifyStatus(
      mode === 'scene'
        ? tr('Sahne değişimleri taranıyor (scdet)...', 'Detecting scene changes (scdet)...')
        : tr('Siyah kare geçişleri taranıyor (blackdetect)...', 'Detecting black frames (blackdetect)...')
    );
    try {
      const srcFile = getActiveSourceFile();
      const picked: PickedFile = {
        ...file,
        file: srcFile,
        name: srcFile.name,
        size: srcFile.size,
      };
      const cuts = await detectVideoSceneAndBlackFrames(picked, mode, mode === 'scene' ? 12 : 10);
      if (cuts.length === 0) {
        notifyStatus(
          mode === 'scene'
            ? tr('Belirgin sahne değişimi bulunamadı.', 'No distinct scene cuts detected.')
            : tr('Siyah kare geçişi bulunamadı.', 'No black-frame intervals detected.')
        );
        return;
      }
      const res = splitVideoClipsAtTimestamps(projectRef.current.videoClips, cuts, projectRef.current.fps, 0);
      if (res.splitCount > 0) {
        commitProject((prev) => ({
          ...prev,
          videoClips: relabelTrackClips(res.clips),
        }));
        notifyStatus(
          tr(
            `${cuts.length} geçiş algılandı, zaman çizelgesi ${res.splitCount} noktadan bölündü.`,
            `Detected ${cuts.length} cuts and split timeline at ${res.splitCount} points.`
          )
        );
      } else {
        notifyStatus(
          tr(
            `${cuts.length} geçiş bulundu ancak mevcut klipler zaten bölünmüş.`,
            `Found ${cuts.length} cuts, but clips are already split there.`
          )
        );
      }
    } catch {
      notifyStatus(tr('Sahne / siyah kare taraması başarısız oldu.', 'Scene / black-frame detection failed.'));
    } finally {
      setIsDetectingScenes(false);
    }
  };

  // [VE-17] One-tap Zoom-to-Fit timeline
  const handleZoomToFit = () => {
    setTimelineZoom(1);
    if (timelineScrollRef.current) {
      timelineScrollRef.current.scrollLeft = 0;
    }
    notifyStatus(tr('Zaman çizelgesi ekrana sığdırıldı.', 'Timeline zoomed to fit.'));
  };

  // [VE-22] Local Macro Recipes (1-tap multi-step automation)
  const handleApplyMacroRecipe = async (macroId: 'reels_pack' | 'cinema_1080' | 'podcast_clean') => {
    if (macroId === 'reels_pack') {
      commitProject((prev) => ({
        ...prev,
        aspectRatio: '9:16',
        fitMode: 'crop',
        audioDsp: {
          ...(prev.audioDsp ?? DEFAULT_AUDIO_DSP),
          loudnormLufs14: true,
          limiter: true,
        },
        exportSettings: {
          ...prev.exportSettings,
          resolution: '1080',
          fps: 30,
          format: 'mp4',
        },
      }));
      await handleAutoCutSilence();
      notifyStatus(
        tr(
          'Reels Paketi uygulandı: 9:16 + -14 LUFS + Sessizlik Kesimi.',
          'Applied Reels Pack: 9:16 + -14 LUFS + Auto Silence Cut.'
        )
      );
      return;
    }
    if (macroId === 'cinema_1080') {
      commitProject((prev) => ({
        ...prev,
        aspectRatio: '16:9',
        colorFilter: 'cinema',
        colorGrading: {
          ...prev.colorGrading,
          ...COLOR_PRESET_VALUES.cinema.grading,
        },
        videoClips: prev.videoClips.map((c, idx, arr) => ({
          ...c,
          fadeInSec: idx === 0 ? Math.max(c.fadeInSec || 0, 0.5) : c.fadeInSec,
          fadeOutSec: idx === arr.length - 1 ? Math.max(c.fadeOutSec || 0, 0.6) : c.fadeOutSec,
        })),
        exportSettings: {
          ...prev.exportSettings,
          resolution: '1080',
          fps: 24,
          qualityCrf: '18',
          format: 'mp4',
        },
      }));
      notifyStatus(
        tr(
          'Sinematik 1080p reçetesi uygulandı: 16:9 · Sinema LUT · Fade · 24fps HQ.',
          'Applied Cinema 1080p macro: 16:9 · Cinema LUT · Fade · 24fps HQ.'
        )
      );
      return;
    }
    commitProject((prev) => ({
      ...prev,
      audioDsp: {
        ...(prev.audioDsp ?? DEFAULT_AUDIO_DSP),
        denoise: true,
        compressor: true,
        limiter: true,
        loudnormLufs14: true,
        eqMid: 2,
      },
      audioDucking: true,
    }));
    notifyStatus(
      tr(
        'Podcast Temiz Ses reçetesi uygulandı: Denoise + Kompresör + -14 LUFS + Ducking.',
        'Applied Clean Podcast macro: Denoise + Compressor + -14 LUFS + Ducking.'
      )
    );
  };

  // [VE-20] Saved Export / Style / Watermark Templates
  const handleSaveExportTemplate = () => {
    const name =
      exportTemplateNameInput.trim() ||
      tr(`Şablon #${savedExportTemplates.length + 1}`, `Template #${savedExportTemplates.length + 1}`);
    const entry = {
      id: `tpl-${Date.now().toString(36)}`,
      name,
      aspectRatio: project.aspectRatio,
      colorFilter: project.colorFilter,
      colorGrading: {...project.colorGrading},
      watermark: project.watermark ? {...project.watermark} : undefined,
      exportSettings: {...project.exportSettings},
      loudnormLufs14: Boolean(project.audioDsp?.loudnormLufs14),
    };
    const next = [entry, ...savedExportTemplates].slice(0, 12);
    setSavedExportTemplates(next);
    setExportTemplateNameInput('');
    try {
      window.localStorage.setItem('morph_nle_export_templates_v1', JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
    notifyStatus(tr(`"${name}" dışa aktarım şablonu kaydedildi.`, `Saved export template "${name}".`));
  };

  const handleApplyExportTemplate = (tplId: string) => {
    const tpl = savedExportTemplates.find((t) => t.id === tplId);
    if (!tpl) return;
    commitProject((prev) => ({
      ...prev,
      aspectRatio: tpl.aspectRatio,
      colorFilter: tpl.colorFilter,
      colorGrading: {...prev.colorGrading, ...tpl.colorGrading},
      watermark: tpl.watermark ? {...tpl.watermark} : prev.watermark,
      exportSettings: {...prev.exportSettings, ...tpl.exportSettings},
      audioDsp: {
        ...(prev.audioDsp ?? DEFAULT_AUDIO_DSP),
        loudnormLufs14: Boolean(tpl.loudnormLufs14),
      },
    }));
    notifyStatus(tr(`"${tpl.name}" şablonu uygulandı.`, `Applied template "${tpl.name}".`));
  };

  const handleDeleteExportTemplate = (tplId: string) => {
    const next = savedExportTemplates.filter((t) => t.id !== tplId);
    setSavedExportTemplates(next);
    try {
      window.localStorage.setItem('morph_nle_export_templates_v1', JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  };

  // ============================================================================
  // PROJECT SAVE / LOAD + DEBOUNCED INDEXEDDB AUTOSAVE
  // ============================================================================
  const handleSaveProject = useCallback(async () => {
    const res = await saveNleProjectIdb(project, getActiveSourceFile());
    setSavedProjects(res.projects);
    setHasUnsavedChanges(false);
    notifyStatus(
      res.savedInIdb
        ? tr(
            `Proje "${project.projectName}" kaydedildi (${res.savedVideoCount + 1} video · ${res.savedAudioCount} ses).`,
            `Project "${project.projectName}" saved (${res.savedVideoCount + 1} video · ${res.savedAudioCount} audio).`
          )
        : tr(`Proje "${project.projectName}" kaydedildi.`, `Project "${project.projectName}" saved.`)
    );
  }, [project, file.file, notifyStatus, tr]);

  // Background debounced IndexedDB autosave (12s for full project + 1.5s fast draft + immediate background flush)
  const [activeDraftProjectKey, setActiveDraftProjectKey] = useState<string | null>(() =>
    initialImportedProject ? `proj:${initialImportedProject.projectId}` : null
  );
  const nleDraftKey =
    activeDraftProjectKey ?? `${file.name}:${file.size}:${file.file?.lastModified ?? 0}`;
  const nleDraftHydratedRef = useRef(false);
  const draftRestoredRef = useRef(false);
  const skipNextDraftRestoreRef = useRef(Boolean(initialImportedProject));

  const syncDraftStorageKey = `morph_nle_draft_sync_v2::${nleDraftKey}`;

  const clearCurrentRecoveryDrafts = useCallback(() => {
    try {
      window.localStorage.removeItem(syncDraftStorageKey);
    } catch {
      // Ignore storage removal errors
    }
    void clearActiveNleDraft();
  }, [syncDraftStorageKey]);

  const writeSyncDraftFallback = useCallback(
    (stateToSave: NleProjectState) => {
      if (
        discardedOnExitRef.current ||
        exportedOnExitRef.current ||
        !userEditedRef.current ||
        !hasUnsavedChangesRef.current
      ) {
        return;
      }
      try {
        const payload = JSON.stringify({
          draftKey: nleDraftKey,
          savedAt: Date.now(),
          dirty: true,
          state: stateToSave,
        });
        if (payload.length <= 450_000) {
          window.localStorage.setItem(syncDraftStorageKey, payload);
        }
      } catch {
        // Ignore storage quota errors
      }
    },
    [nleDraftKey, syncDraftStorageKey]
  );

  // [VE-20] Timestamped Crash Recovery check on open — ONLY prompts when a genuine interrupted unsaved draft matches this exact file
  useEffect(() => {
    discardedOnExitRef.current = false;
    exportedOnExitRef.current = false;
    if (skipNextDraftRestoreRef.current) {
      skipNextDraftRestoreRef.current = false;
      nleDraftHydratedRef.current = true;
      return;
    }
    let cancelled = false;
    draftRestoredRef.current = false;
    userEditedRef.current = false;
    loadActiveNleDraft(nleDraftKey)
      .then((idbDraft) => {
        if (cancelled) return;
        nleDraftHydratedRef.current = true;
        if (userEditedRef.current || discardedOnExitRef.current || exportedOnExitRef.current) return;

        let syncDraft: {draftKey?: string; dirty?: boolean; savedAt?: number; state?: NleProjectState} | null = null;
        try {
          const raw = window.localStorage.getItem(syncDraftStorageKey);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && parsed.draftKey === nleDraftKey && parsed.dirty === true) {
              syncDraft = parsed;
            }
          }
        } catch {
          syncDraft = null;
        }

        const idbState =
          idbDraft?.state && Array.isArray(idbDraft.state.videoClips) && idbDraft.state.videoClips.length > 0
            ? idbDraft.state
            : null;
        const syncState =
          syncDraft?.state && Array.isArray(syncDraft.state.videoClips) && syncDraft.state.videoClips.length > 0
            ? syncDraft.state
            : null;

        // Only offer crash recovery if the draft was genuinely marked dirty (sync) or matches an exact IDB key with actual edits
        let chosenState: NleProjectState | null = syncState;
        let chosenSavedAt = syncDraft?.savedAt || syncState?.updatedAt || Date.now();
        if (
          idbState &&
          (!syncState || (idbState.updatedAt || 0) > (syncState.updatedAt || 0))
        ) {
          const hasRealIdbEdit =
            idbState.videoClips.length > 1 ||
            idbState.audioClips.length > 0 ||
            idbState.textClips.length > 0 ||
            (idbState.fxClips?.length ?? 0) > 0 ||
            (idbState.shapeClips?.length ?? 0) > 0 ||
            Boolean(syncDraft?.dirty);
          if (hasRealIdbEdit) {
            chosenState = idbState;
            chosenSavedAt = idbDraft?.savedAt || idbState.updatedAt || Date.now();
          }
        }

        if (chosenState) {
          const migratedDraft = migrateLegacyVisualFxToClips(chosenState);
          setPendingRecoveryDraft({state: migratedDraft, savedAt: chosenSavedAt});
        }
      })
      .catch(() => {
        nleDraftHydratedRef.current = true;
      });
    return () => {
      cancelled = true;
    };
  }, [nleDraftKey, syncDraftStorageKey]);

  // Fast 1.2s debounced NLE timeline draft persistence (IDB + sync localStorage) — ONLY when user actually edited
  useEffect(() => {
    if (
      !nleDraftHydratedRef.current ||
      !hasUnsavedChanges ||
      !userEditedRef.current ||
      discardedOnExitRef.current ||
      exportedOnExitRef.current
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      if (
        discardedOnExitRef.current ||
        exportedOnExitRef.current ||
        !userEditedRef.current ||
        !hasUnsavedChangesRef.current
      ) {
        return;
      }
      writeSyncDraftFallback(project);
      void saveActiveNleDraft(nleDraftKey, project);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [hasUnsavedChanges, project, nleDraftKey, writeSyncDraftFallback]);

  // Immediate flush when app goes to background or is evicted by OEM fast-kill (NEVER saves untouched or exported sessions)
  useEffect(() => {
    const flushNleDraft = () => {
      if (
        !nleDraftHydratedRef.current ||
        discardedOnExitRef.current ||
        exportedOnExitRef.current ||
        !userEditedRef.current ||
        !hasUnsavedChangesRef.current
      ) {
        return;
      }
      writeSyncDraftFallback(projectRef.current);
      void saveActiveNleDraft(nleDraftKey, projectRef.current);
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') flushNleDraft();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', flushNleDraft);
    window.addEventListener('beforeunload', flushNleDraft);
    return () => {
      flushNleDraft();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', flushNleDraft);
      window.removeEventListener('beforeunload', flushNleDraft);
    };
  }, [nleDraftKey, writeSyncDraftFallback]);

  useEffect(() => {
    if (
      !hasUnsavedChanges ||
      !userEditedRef.current ||
      discardedOnExitRef.current ||
      exportedOnExitRef.current
    ) {
      return;
    }
    const savedUpdatedAt = project.updatedAt;
    const timer = window.setTimeout(() => {
      if (discardedOnExitRef.current || exportedOnExitRef.current || !hasUnsavedChangesRef.current) return;
      writeSyncDraftFallback(project);
      void saveActiveNleDraft(nleDraftKey, project);
      void saveNleProjectIdb(project, getActiveSourceFile())
        .then((res) => {
          if (res.savedInIdb) {
            setSavedProjects(res.projects);
            if (projectRef.current.updatedAt === savedUpdatedAt) {
              setHasUnsavedChanges(false);
            }
          }
        })
        .catch(() => {});
    }, 12000);
    return () => window.clearTimeout(timer);
  }, [hasUnsavedChanges, project, file.file, nleDraftKey, writeSyncDraftFallback]);

  const handleRequestExit = () => {
    if (hasUnsavedChanges) {
      setShowUnsavedExitDialog(true);
    } else {
      discardedOnExitRef.current = true;
      clearCurrentRecoveryDrafts();
      onBack();
    }
  };

  const applyLoadedProjectWithSource = (
    nextState: NleProjectState,
    sourceVideoBlob?: Blob | null,
    fallbackName?: string
  ) => {
    // Rebind the project's bundled source video to PRIMARY_MEDIA_ID so timeline time == element time.
    if (sourceVideoBlob && sourceVideoBlob.size > 0) {
      const sourceName =
        nextState.sourceFileName ||
        (sourceVideoBlob instanceof File
          ? sourceVideoBlob.name
          : `${fallbackName || nextState.projectName || 'project'}.mp4`);
      registerMediaAssetBlob(PRIMARY_MEDIA_ID, sourceVideoBlob, sourceName);
      projectSourceFileRef.current =
        sourceVideoBlob instanceof File
          ? sourceVideoBlob
          : new File([sourceVideoBlob], sourceName, {
              type: sourceVideoBlob.type || 'video/mp4',
            });
      const nextUrl = URL.createObjectURL(sourceVideoBlob);
      const prevUrl = pendingRelinkSrcRef.current;
      pendingRelinkSrcRef.current = nextUrl;
      if (prevUrl && prevUrl !== nextUrl) URL.revokeObjectURL(prevUrl);
      setRelinkedVideoUrl(nextUrl);
      setIsProxyEnabled(false);
      const keepIds = new Set<string>([
        ...(nextState.mediaAssets ?? []).map((m) => m.id),
        ...nextState.videoClips.map((c) => getClipMediaId(c)),
      ]);
      clearSecondaryMediaBlobs(keepIds);
    }
    const migratedState = migrateLegacyVisualFxToClips(nextState);
    skipNextDraftRestoreRef.current = true;
    setActiveDraftProjectKey(`proj:${migratedState.projectId}`);
    projectRef.current = migratedState;
    setProject(migratedState);
    setExtraTrackRows(migratedState.extraTrackRows ?? {audio: 0, text: 0, pip: 0});
    resetHistoryState(migratedState);
    setHasUnsavedChanges(false);
    setSelectedClipId(migratedState.videoClips[0]?.id || 'clip-main-1');
    setSelectedFxClipId(null);
    setShowProjectsModal(false);
    hasInitializedMetadataRef.current = true;
    if (typeof nextState.videoClips[0]?.timelineStart === 'number') {
      setPlayhead(nextState.videoClips[0].timelineStart);
    }
  };

  const handleLoadProject = async (summary: SavedNleProjectSummary) => {
    const loaded = await loadNleProjectIdb(summary.projectId);
    const nextState = loaded?.state ?? summary.state;
    applyLoadedProjectWithSource(nextState, loaded?.sourceVideoBlob, summary.projectName);

    // #3: Detect corrupted/short bundled source media (e.g. legacy 0.8s launch file saved over a 5s project)
    const maxClipSourceEnd = nextState.videoClips.reduce(
      (acc, c) => (!c.isFreezeFrame && (!c.mediaId || c.mediaId === PRIMARY_MEDIA_ID) ? Math.max(acc, c.sourceEnd) : acc),
      0
    );
    if (loaded?.sourceVideoBlob && maxClipSourceEnd > 0.5 && typeof document !== 'undefined') {
      const probeUrl = URL.createObjectURL(loaded.sourceVideoBlob);
      const probeVid = document.createElement('video');
      probeVid.preload = 'metadata';
      probeVid.muted = true;
      probeVid.src = probeUrl;
      const cleanupProbe = () => {
        probeVid.src = '';
        URL.revokeObjectURL(probeUrl);
      };
      const probeTimer = window.setTimeout(cleanupProbe, 6000);
      probeVid.onloadedmetadata = () => {
        window.clearTimeout(probeTimer);
        const realDur = Number.isFinite(probeVid.duration) ? probeVid.duration : 0;
        cleanupProbe();
        if (realDur > 0 && realDur + 0.5 < maxClipSourceEnd) {
          notifyStatus(
            tr(
              `Uyarı: Proje medyası kısa (${realDur.toFixed(1)} sn < ${maxClipSourceEnd.toFixed(1)} sn). Projeler → Medya Bağla ile orijinal videoyu yeniden bağlayın.`,
              `Warning: Project media is shorter than timeline (${realDur.toFixed(1)}s < ${maxClipSourceEnd.toFixed(1)}s). Use Projects → Relink Media.`
            )
          );
        }
      };
      probeVid.onerror = () => {
        window.clearTimeout(probeTimer);
        cleanupProbe();
      };
    }

    notifyStatus(
      loaded && (loaded.restoredAudioCount > 0 || loaded.restoredVideoCount > 0)
        ? tr(
            `"${summary.projectName}" yüklendi (${loaded.restoredVideoCount} ek video, ${loaded.restoredAudioCount} ses geri yüklendi).`,
            `Loaded "${summary.projectName}" (${loaded.restoredVideoCount} extra videos, ${loaded.restoredAudioCount} audio restored).`
          )
        : tr(`"${summary.projectName}" projesi yüklendi.`, `Loaded project "${summary.projectName}".`)
    );
  };

  const handleExportMorphPackage = async () => {
    if (isBusyPackage) return;
    setIsBusyPackage(true);
    try {
      const pkg = await exportMorphPackage(project, getActiveSourceFile());
      const saveRes = await saveOrDownloadBlob(pkg.blob, pkg.fileName);
      notifyStatus(
        tr(
          `${pkg.fileName} ${saveRes === 'saved' ? 'kaydedildi' : 'dışa aktarıldı'} (${pkg.includedAudioCount} ses${pkg.includesVideo ? ' + video' : ''}).`,
          `${saveRes === 'saved' ? 'Saved' : 'Exported'} ${pkg.fileName} (${pkg.includedAudioCount} audio${pkg.includesVideo ? ' + video' : ''}).`
        )
      );
    } catch {
      notifyStatus(tr('.morph paketi oluşturulamadı.', 'Failed to export .morph package.'));
    } finally {
      setIsBusyPackage(false);
    }
  };

  const handleImportMorphPackage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setIsBusyPackage(true);
    try {
      const imported = await importMorphPackage(f);
      applyLoadedProjectWithSource(
        imported.project,
        imported.sourceVideoBlob,
        imported.project.projectName
      );
      const list = await listNleProjectsIdb();
      setSavedProjects(list);
      notifyStatus(
        tr(
          `"${imported.project.projectName}" içe aktarıldı (${imported.restoredAudioCount} ses geri yüklendi).`,
          `Imported "${imported.project.projectName}" (${imported.restoredAudioCount} audio restored).`
        )
      );
    } catch (err) {
      notifyStatus(
        err instanceof Error
          ? err.message
          : tr('.morph paketi içe aktarılamadı.', 'Failed to import .morph package.')
      );
    } finally {
      setIsBusyPackage(false);
    }
  };

  // ============================================================================
  // PROXY PREVIEW, PINCH ZOOM, AUTO SILENCE CUT, .CUBE LUT & TEMPLATES
  // ============================================================================
  const handleToggleProxyPreview = async () => {
    if (isGeneratingProxy) return;
    if (isProxyEnabled) {
      setIsProxyEnabled(false);
      notifyStatus(
        tr(
          'Orijinal yüksek çözünürlüklü önizlemeye geçildi.',
          'Switched back to original high-res preview.'
        )
      );
      return;
    }

    const cached = getCachedProxyUrl(file, proxyRecommendation.targetResolution);
    if (cached?.url) {
      setProxyUrl(cached.url);
      setIsProxyEnabled(true);
      notifyStatus(
        tr(
          `${cached.resolution} Proxy önizleme aktif (dışa aktarma orijinal kalitede yapılır).`,
          `${cached.resolution} Proxy preview enabled (final export uses original).`
        )
      );
      return;
    }

    setIsGeneratingProxy(true);
    setProxyProgress(0);
    notifyStatus(
      tr(
        'Hafif Proxy önizleme hazırlanıyor...',
        'Generating lightweight Proxy preview...'
      )
    );
    try {
      const entry = await generateProxyPreviewUrl(
        file,
        proxyRecommendation.targetResolution,
        (ratio) => setProxyProgress(Math.min(1, Math.max(0, ratio)))
      );
      setProxyUrl(entry.url);
      setIsProxyEnabled(true);
      notifyStatus(
        tr(
          `${entry.resolution} Proxy hazır (${formatBytes(entry.sizeBytes)}) · Orijinal kalite dışa aktarımda korunur.`,
          `${entry.resolution} Proxy ready (${formatBytes(entry.sizeBytes)}) · Original quality preserved on export.`
        )
      );
    } catch (err) {
      notifyStatus(
        err instanceof Error
          ? err.message
          : tr('Proxy önizleme oluşturulamadı.', 'Failed to generate proxy preview.')
      );
    } finally {
      setIsGeneratingProxy(false);
      setProxyProgress(0);
    }
  };

  const handleTimelineTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDistRef.current = Math.hypot(dx, dy);
    } else {
      pinchStartDistRef.current = null;
    }
  };

  const handleTimelineTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 2 || pinchStartDistRef.current === null) return;
    const dx = e.touches[0].clientX - e.touches[1].clientX;
    const dy = e.touches[0].clientY - e.touches[1].clientY;
    const dist = Math.hypot(dx, dy);
    const ratio = dist / Math.max(1, pinchStartDistRef.current);
    const steps = [0.25, 0.5, 1, 2, 4, 8];
    const currentIdx = steps.findIndex((s) => s >= timelineZoom - 0.05);
    const safeIdx = currentIdx >= 0 ? currentIdx : steps.length - 1;

    if (ratio > 1.28 && safeIdx < steps.length - 1) {
      setTimelineZoom(steps[safeIdx + 1]);
      pinchStartDistRef.current = dist;
    } else if (ratio < 0.78 && safeIdx > 0) {
      setTimelineZoom(steps[safeIdx - 1]);
      pinchStartDistRef.current = dist;
    }
  };

  const handleTimelineTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) {
      pinchStartDistRef.current = null;
    }
  };

  const handleAutoCutSilence = async () => {
    if (isCuttingSilence) return;
    setIsCuttingSilence(true);
    notifyStatus(
      tr(
        'Ses dalgası taranıyor, sessiz aralıklar bulunuyor...',
        'Scanning audio waveform for silent gaps...'
      )
    );
    try {
      const silences = await detectAudioSilences(getActiveSourceFile(), 0.024, 0.55);
      if (silences.length === 0) {
        notifyStatus(
          tr(
            'Kesilecek belirgin sessiz bölüm algılanmadı.',
            'No notable silent sections detected.'
          )
        );
        return;
      }
      const result = autoCutSilenceIntervals(project.videoClips, silences, project.fps);
      if (result.removedCount === 0) {
        notifyStatus(
          tr(
            'Mevcut kliplerde sessiz bölüm çıkarılamadı.',
            'Could not remove silent ranges from current clips.'
          )
        );
        return;
      }
      const newMaxEnd = Math.max(
        0.5,
        computeTotalTimelineDuration(result.clips, Math.max(0.5, duration - result.removedSec))
      );
      commitProject((prev) => ({
        ...prev,
        videoClips: result.clips,
        // Shift text/audio through the same removal map the video packing
        // used (silences + gaps). Previously they were only clamped to the
        // new end, so everything after a cut drifted out of sync.
        textClips: prev.textClips.map((t) => {
          const mappedStart = mapTimelineAfterRemovals(t.timelineStart, result.removedTimelineRanges);
          const mappedEnd = mapTimelineAfterRemovals(
            t.timelineStart + t.durationSec,
            result.removedTimelineRanges
          );
          const newDur = Math.max(0.25, mappedEnd - mappedStart);
          const clampedStart = Math.max(
            0,
            snapToFrame(Math.min(mappedStart, Math.max(0, newMaxEnd - Math.min(newDur, newMaxEnd))), prev.fps)
          );
          return clampedStart !== t.timelineStart || newDur !== t.durationSec
            ? {...t, timelineStart: clampedStart, durationSec: Number(newDur.toFixed(3))}
            : t;
        }),
        audioClips: prev.audioClips.map((a) => {
          if (a.kind === 'original') return a;
          const durA = audioClipTimelineDuration(a);
          const mappedStart = mapTimelineAfterRemovals(a.timelineStart, result.removedTimelineRanges);
          const clampedStart = Math.max(
            0,
            snapToFrame(Math.min(mappedStart, Math.max(0, newMaxEnd - Math.min(durA, newMaxEnd))), prev.fps)
          );
          return clampedStart !== a.timelineStart ? {...a, timelineStart: clampedStart} : a;
        }),
        fxClips: shiftFxClipsAfterRemovals(prev.fxClips, result.removedTimelineRanges, prev.fps),
      }));
      if (result.clips[0]) {
        setSelectedClipId(result.clips[0].id);
      }
      notifyStatus(
        tr(
          `${result.removedCount} sessiz bölüm kesildi (${result.removedSec.toFixed(1)} sn kısaldı).`,
          `Removed ${result.removedCount} silent gaps (${result.removedSec.toFixed(1)}s trimmed).`
        )
      );
    } catch {
      notifyStatus(
        tr('Sessizlik analizi tamamlanamadı.', 'Could not analyze audio for silences.')
      );
    } finally {
      setIsCuttingSilence(false);
    }
  };

  const handleImportCubeLut = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const text = await f.text();
      const parsed = parseCubeLutToGrading(text, f.name);
      const updated = saveCustomColorPreset(parsed.title, parsed.grading, 'cube');
      setCustomColorPresets(updated);
      setActiveCustomPresetId(updated[0]?.id ?? null);
      // [VE-06] Preserve raw .cube file text for true FFmpeg lut3d export alongside CSS approximation
      const rawCube = text.length <= 2_500_000 ? text : undefined;
      if (colorEditScope === 'clip' && selectedClip) {
        commitProject((prev) => ({
          ...prev,
          videoClips: prev.videoClips.map((c) =>
            c.id === selectedClip.id
              ? {
                  ...c,
                  colorFilter: 'orig',
                  colorGrading: {...(c.colorGrading || {}), ...parsed.grading},
                  customCubeLutText: rawCube,
                  customCubeLutName: f.name,
                }
              : c
          ),
        }));
      } else {
        commitProject((prev) => ({
          ...prev,
          colorFilter: 'orig',
          colorGrading: {...parsed.grading},
          customCubeLutText: rawCube,
          customCubeLutName: f.name,
        }));
      }
      notifyStatus(
        tr(
          `"${parsed.title}" gerçek 3D .cube LUT uygulandı (${parsed.sampleCount} nokta).`,
          `Applied real 3D .cube LUT "${parsed.title}" (${parsed.sampleCount} entries).`
        )
      );
    } catch (err) {
      notifyStatus(
        err instanceof Error
          ? err.message
          : tr('.cube LUT dosyası okunamadı.', 'Failed to parse .cube LUT file.')
      );
    }
  };

  const handleSaveCustomFilterPreset = () => {
    const idx = customColorPresets.length + 1;
    const defaultName = tr(`Stil #${idx}`, `Look #${idx}`);
    const finalName = customLookNameInput.trim() || defaultName;
    const updated = saveCustomColorPreset(finalName, project.colorGrading, 'custom');
    setCustomColorPresets(updated);
    setActiveCustomPresetId(updated[0]?.id ?? null);
    setCustomLookNameInput('');
    notifyStatus(
      tr(
        `"${finalName}" özel renk stili kaydedildi.`,
        `Saved custom color look "${finalName}".`
      )
    );
  };

  const handleRelinkVideoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    registerMediaAssetBlob(PRIMARY_MEDIA_ID, f, f.name);
    projectSourceFileRef.current = f;
    const nextUrl = URL.createObjectURL(f);
    const prevPending = pendingRelinkSrcRef.current;
    pendingRelinkSrcRef.current = nextUrl;
    if (prevPending && prevPending !== nextUrl) {
      URL.revokeObjectURL(prevPending);
    }
    setRelinkedVideoUrl((prev) => {
      if (prev && prev !== prevPending && prev !== nextUrl) URL.revokeObjectURL(prev);
      return nextUrl;
    });
    setIsProxyEnabled(false);
    commitProject((prev) => ({
      ...prev,
      sourceFileName: f.name,
    }));
    setShowProjectsModal(false);
    notifyStatus(
      tr(
        `"${f.name}" kaynak medyası zaman çizelgesine yeniden bağlandı.`,
        `Relinked source media "${f.name}" to timeline.`
      )
    );
  };

  const handleApplySocialTemplate = (tpl: SocialProjectTemplate) => {
    commitProject((prev) => ({
      ...prev,
      aspectRatio: tpl.aspectRatio,
      fps: tpl.fps,
      exportSettings: {
        ...prev.exportSettings,
        fps: tpl.fps,
        resolution: tpl.resolution,
      },
    }));
    setShowProjectsModal(false);
    notifyStatus(
      tr(
        `${tpl.labelTr} şablonu uygulandı (${tpl.meta}).`,
        `Applied ${tpl.labelEn} template (${tpl.meta}).`
      )
    );
  };

  // ============================================================================
  // TIMELINE SCRUBBING, 2D DRAG & EXPANDABLE TRIM (V1/V2, T1/T2, W1, A1/A2)
  // ============================================================================
  const locatePlayheadInTimeline = useCallback(
    (smooth = true) => {
      const scroller = timelineScrollRef.current;
      const track = timelineTrackRef.current;
      if (!scroller || !track || canvasDuration <= 0) return;
      const playheadPx = (playhead / Math.max(0.1, canvasDuration)) * track.scrollWidth;
      // #6: Clamp scrollLeft strictly to [0, maxScroll] so 4x/8x zoom never pushes ruler off-screen
      const maxScroll = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
      const targetScroll = Math.max(0, Math.min(maxScroll, playheadPx - scroller.clientWidth * 0.5));
      scroller.scrollTo({
        left: targetScroll,
        behavior: smooth ? 'smooth' : 'auto',
      });
    },
    [playhead, canvasDuration]
  );

  // Keep playhead centered immediately whenever zoom level changes
  useEffect(() => {
    const id = window.requestAnimationFrame(() => locatePlayheadInTimeline(false));
    return () => window.cancelAnimationFrame(id);
  }, [timelineZoom]); // eslint-disable-line react-hooks/exhaustive-deps

  // Gently follow playhead during active playback when zoomed in
  useEffect(() => {
    if (!isPlaying || timelineZoom <= 1) return;
    const scroller = timelineScrollRef.current;
    const track = timelineTrackRef.current;
    if (!scroller || !track || canvasDuration <= 0) return;
    const playheadPx = (playhead / Math.max(0.1, canvasDuration)) * track.scrollWidth;
    const maxScroll = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
    const viewLeft = scroller.scrollLeft;
    const viewRight = viewLeft + scroller.clientWidth;
    if (playheadPx > viewRight - 36 || playheadPx < viewLeft + 16) {
      scroller.scrollLeft = Math.max(0, Math.min(maxScroll, playheadPx - scroller.clientWidth * 0.25));
    }
  }, [isPlaying, playhead, canvasDuration, timelineZoom]);

  const snapTimelineSec = useCallback(
    (
      rawSec: number,
      excludeClipId?: string,
      refSpan = canvasDuration,
      bypassSnap = false,
      clipSpanSec = 0
    ): number => {
      const clamped = Math.max(0, rawSec);
      if (!project.snapEnabled || bypassSnap) {
        setSnapGuideTime(null);
        return snapToFrame(clamped, project.fps);
      }
      // Screen-pixel-based snap (~8px on current zoomed track), capped to [0.04s, 0.18s]
      // so zoomed-in or long timelines never teleport across clip seams.
      const trackPx = Math.max(180, timelineTrackRef.current?.getBoundingClientRect().width || 360);
      const snapThresholdSec = Math.min(0.18, Math.max(0.04, (8 / trackPx) * Math.max(0.5, refSpan)));
      const targets: number[] = [0];
      if (excludeClipId !== '__playhead__') {
        targets.push(playhead);
      }
      for (const c of project.videoClips) {
        if (c.id === excludeClipId) continue;
        targets.push(c.timelineStart, clipTimelineEnd(c));
      }
      for (const t of project.textClips) {
        if (t.id === excludeClipId) continue;
        targets.push(t.timelineStart, t.timelineStart + t.durationSec);
      }
      for (const a of project.audioClips) {
        if (a.kind === 'original' || a.id === excludeClipId) continue;
        targets.push(a.timelineStart, a.timelineStart + audioClipTimelineDuration(a));
      }
      if (project.watermark && !project.watermark.fullDuration && excludeClipId !== '__watermark__') {
        targets.push(project.watermark.startSec, project.watermark.endSec);
      }
      // [VE-07] Magnetic snap to persistent beat markers and user chapter markers
      for (const bt of project.beatMarkers || []) {
        if (Number.isFinite(bt) && bt >= 0) targets.push(bt);
      }
      for (const mk of project.markers || []) {
        if (Number.isFinite(mk.timeSec) && mk.timeSec >= 0) targets.push(mk.timeSec);
      }

      let bestStart = clamped;
      let bestDist = snapThresholdSec + 0.0001;
      let bestGuide: number | null = null;

      for (const target of targets) {
        // 1) Snap item START edge (or single trim/playhead edge) to closest target
        const startDist = Math.abs(clamped - target);
        if (startDist < bestDist) {
          bestDist = startDist;
          bestStart = target;
          bestGuide = target;
        }
        // 2) Snap item END edge to closest target when moving a clip with duration
        if (clipSpanSec > 0.05) {
          const endSec = clamped + clipSpanSec;
          const endDist = Math.abs(endSec - target);
          if (endDist < bestDist && target - clipSpanSec >= 0) {
            bestDist = endDist;
            bestStart = target - clipSpanSec;
            bestGuide = target;
          }
        }
      }

      if (bestGuide !== null) {
        setSnapGuideTime(bestGuide);
        return snapToFrame(Math.max(0, bestStart), project.fps);
      }
      setSnapGuideTime(null);
      return snapToFrame(clamped, project.fps);
    },
    [
      project.snapEnabled,
      project.fps,
      project.videoClips,
      project.textClips,
      project.audioClips,
      project.watermark,
      project.beatMarkers,
      project.markers,
      canvasDuration,
      playhead,
    ]
  );

  const startTimelineDrag = (
    e: React.PointerEvent,
    mode: TimelineDragMode,
    rawTargetId?: string
  ) => {
    const isMoveMode =
      mode === 'move-video' ||
      mode === 'move-text' ||
      mode === 'move-audio' ||
      mode === 'move-watermark';

    const isSelectedCard =
      (mode === 'move-video' && selectedLayerType === 'video' && selectedClip?.id === rawTargetId) ||
      (mode === 'move-text' && selectedLayerType === 'text' && selectedTextId === rawTargetId) ||
      (mode === 'move-audio' && selectedLayerType === 'audio' && selectedAudioId === rawTargetId) ||
      (mode === 'move-watermark' && selectedLayerType === 'watermark');

    const pointerType = e.pointerType;
    const activePointerId = e.pointerId;
    // Selected bars on touch respond immediately to horizontal drags (zero multi-second wait!);
    // unselected bars use a short 110ms hold so vertical/horizontal timeline scrolling stays effortless.
    const isTouchSelectedInstantDrag =
      pointerType === 'touch' && isMoveMode && !freeTimelineMode && isSelectedCard;
    const isTouchClipMove =
      pointerType === 'touch' && isMoveMode && !freeTimelineMode && !isSelectedCard;

    if (!isMoveMode || freeTimelineMode || (isSelectedCard && pointerType !== 'touch')) {
      e.preventDefault();
      e.stopPropagation();
    }

    const pausePlayback = () => {
      const v = videoRef.current;
      if (v && !v.paused) {
        v.pause();
        setIsPlaying(false);
      }
    };

    const track = timelineTrackRef.current;
    const scrollEl = timelineScrollRef.current;
    const trackRect = track?.getBoundingClientRect();
    const trackWidthPx = Math.max(140, trackRect?.width || 320);
    const trackLeftPx = trackRect?.left ?? 0;
    const cardHeightPx = Math.max(
      26,
      (e.currentTarget as HTMLElement | null)?.getBoundingClientRect().height || 36
    );
    const dragCanvasDur = Math.max(0.5, canvasDuration, totalTimelineDur);
    let startClientX = e.clientX;
    let startClientY = e.clientY;
    let lastClientX = e.clientX;
    let lastClientY = e.clientY;
    const initScrollLeft = scrollEl?.scrollLeft ?? 0;
    const initScrollTop = scrollEl?.scrollTop ?? 0;
    const initZoom = timelineZoom;

    // Keep video-bound original audio (`orig:`) synced to its video clip: never silently detach on trim!
    let targetId = rawTargetId;
    if (
      (mode === 'trim-audio-left' || mode === 'trim-audio-right') &&
      targetId &&
      targetId.startsWith('orig:')
    ) {
      setDetachPromptClipId(targetId.slice(5));
      notifyStatus(tr('Ses videoya bağlı', 'Audio linked to video'));
      return;
    }

    if (!isMoveMode) {
      pausePlayback();
      if ((mode === 'trim-left' || mode === 'trim-right') && targetId) {
        setSelectedClipId(targetId);
        setSelectedLayerType('video');
      } else if ((mode === 'trim-text-left' || mode === 'trim-text-right') && targetId) {
        setSelectedTextId(targetId);
        setSelectedLayerType('text');
      } else if ((mode === 'trim-audio-left' || mode === 'trim-audio-right') && targetId) {
        setSelectedAudioId(targetId);
        setSelectedLayerType('audio');
      } else if (mode === 'trim-watermark-left' || mode === 'trim-watermark-right') {
        setSelectedLayerType('watermark');
      }
    }

    // Freeze starting snapshot ONCE on pointerdown so shrinking/expanding NEVER drifts or gets trapped!
    let initStartSec = 0;
    let initSpanSec = 2;
    let initSourceStart = 0;
    let initSourceEnd = duration || 10;
    let initSpeed = 1;
    let initReversed = false;
    let initRow = 0;
    let maxSrcDur = Math.max(duration || 10, 1);
    const initVideoClipsSnapshot = project.videoClips;

    // [VE-10] Block drag / trim on locked tracks
    const lockedMap = project.lockedTracks || {};
    if ((mode === 'move-video' || mode === 'trim-left' || mode === 'trim-right') && targetId) {
      const vc = project.videoClips.find((c) => c.id === targetId);
      if (!vc) return;
      if (lockedMap[`v${getClipTrackIndex(vc) + 1}`]) {
        notifyStatus(tr('Bu video kanalı kilitli.', 'This video track is locked.'));
        return;
      }
      initStartSec = vc.timelineStart;
      initSpanSec = clipTimelineDuration(vc);
      initSourceStart = vc.sourceStart;
      initSourceEnd = vc.sourceEnd;
      initSpeed = Math.max(0.25, vc.speed || 1);
      initReversed = Boolean(vc.reversed);
      initRow = getClipTrackIndex(vc);
      const mediaId = getClipMediaId(vc);
      const assetMeta = (project.mediaAssets || []).find((m) => m.id === mediaId);
      const assetDur = Number(assetMeta?.durationSec);
      const fallbackDur = Number(duration);
      const realDur =
        Number.isFinite(assetDur) && assetDur > 0
          ? assetDur
          : Number.isFinite(fallbackDur) && fallbackDur > 0
            ? fallbackDur
            : vc.sourceEnd;
      maxSrcDur = realDur;
    } else if (
      (mode === 'move-text' || mode === 'trim-text-left' || mode === 'trim-text-right') &&
      targetId
    ) {
      const tc = project.textClips.find((t) => t.id === targetId);
      if (!tc) return;
      const tRow = Math.max(0, Math.floor(tc.trackRow ?? 0));
      if (lockedMap[`t${tRow + 1}`]) {
        notifyStatus(tr('Bu metin kanalı kilitli.', 'This text track is locked.'));
        return;
      }
      initStartSec = tc.timelineStart;
      initSpanSec = tc.durationSec;
      initRow = tRow;
    } else if (
      (mode === 'move-audio' || mode === 'trim-audio-left' || mode === 'trim-audio-right') &&
      targetId
    ) {
      if (targetId.startsWith('orig:')) {
        const vc = project.videoClips.find((c) => c.id === targetId!.slice(5));
        if (!vc) return;
        const nextVideoClips = project.videoClips.map((c) =>
          c.id === vc.id ? {...c, audioDetached: true, muted: true} : c
        );
        const audioSpan = Math.max(0.25, clipTimelineDuration(vc));
        initStartSec = vc.timelineStart;
        initSpanSec = audioSpan;
        initSourceStart = vc.sourceStart;
        initSourceEnd = vc.sourceEnd;
        initRow = findAvailableAudioRow(
          project.audioClips,
          nextVideoClips,
          vc.timelineStart,
          vc.timelineStart + audioSpan,
          getClipAudioTrackRow(vc)
        );
      } else {
        const ac = project.audioClips.find((a) => a.id === targetId);
        if (!ac) {
          // Detached synchronously above — compute exact row & audio duration from matching V1 clip fallback
          const v1Fallback = project.videoClips.find(
            (c) => rawTargetId?.startsWith('orig:') && c.id === rawTargetId.slice(5)
          );
          if (!v1Fallback) return;
          const nextVideoClips = project.videoClips.map((c) =>
            c.id === v1Fallback.id ? {...c, audioDetached: true, muted: true} : c
          );
          const audioSpan = Math.max(0.25, clipTimelineDuration(v1Fallback));
          initStartSec = v1Fallback.timelineStart;
          initSpanSec = audioSpan;
          initSourceStart = v1Fallback.sourceStart;
          initSourceEnd = v1Fallback.sourceEnd;
          initRow = findAvailableAudioRow(
            project.audioClips,
            nextVideoClips,
            v1Fallback.timelineStart,
            v1Fallback.timelineStart + audioSpan,
            getClipAudioTrackRow(v1Fallback)
          );
        } else {
          initStartSec = ac.timelineStart;
          initSpanSec = audioClipTimelineDuration(ac);
          initSourceStart = ac.sourceStart;
          initSourceEnd = ac.sourceEnd;
          initRow = Math.max(0, Math.floor(ac.trackRow ?? 0));
        }
      }
    } else if (
      mode === 'move-watermark' ||
      mode === 'trim-watermark-left' ||
      mode === 'trim-watermark-right'
    ) {
      const wm = project.watermark ?? DEFAULT_WATERMARK;
      initStartSec = !wm.fullDuration ? wm.startSec : 0;
      const wmEnd = !wm.fullDuration ? wm.endSec : totalTimelineDur;
      initSpanSec = Math.max(0.4, wmEnd - initStartSec);
    }

    const maxAudioRowIndex = Math.min(
      5,
      Math.max(
        1,
        extraTrackRows.audio,
        project.audioClips
          .filter((a) => a.kind !== 'original')
          .reduce((m, a) => Math.max(m, a.trackRow ?? 0), 0) + 1
      )
    );
    const maxTextRowIndex = Math.min(
      5,
      Math.max(
        1,
        extraTrackRows.text,
        project.textClips.reduce((m, t) => Math.max(m, t.trackRow ?? 0), 0) + 1
      )
    );
    const maxPipRowIndex = Math.min(
      4,
      Math.max(
        1,
        extraTrackRows.pip,
        project.videoClips
          .filter((c) => getClipTrackIndex(c) >= 1)
          .reduce((m, c) => Math.max(m, getClipTrackIndex(c)), 0) + 1
      )
    );

    let dragActivated = !isMoveMode;
    let didMutate = false;
    let lastRowHint = initRow;

    const triggerRowSwitchHaptic = (nextRowVal: number) => {
      if (nextRowVal !== lastRowHint) {
        lastRowHint = nextRowVal;
        try {
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate(10);
          }
        } catch {
          // Ignore vibrate errors
        }
      }
    };

    const applyDragProject = (updater: (prev: NleProjectState) => NleProjectState) => {
      const updated = updater(projectRef.current);
      projectRef.current = updated;
      setProject(updated);
    };

    const applyAt = (clientX: number, clientY: number) => {
      if (mode === 'playhead') {
        const liveRect = track?.getBoundingClientRect();
        const liveLeft = liveRect ? liveRect.left : trackLeftPx;
        const liveWidth = Math.max(140, liveRect?.width || trackWidthPx);
        const ratio = Math.min(1, Math.max(0, (clientX - liveLeft) / liveWidth));
        // Playhead scrubbing tracks the pointer 1:1 smoothly without magnetic jumping across clip seams
        setSnapGuideTime(null);
        const rawSec = Math.min(Math.max(totalTimelineDur, 0.5), ratio * dragCanvasDur);
        seekTimelineToRef.current(snapToFrame(rawSec, project.fps));
        return;
      }

      const dxPx = clientX - startClientX;
      const deltaSec = (dxPx / trackWidthPx) * dragCanvasDur;
      const dy = clientY - startClientY;

      if (isMoveMode) {
        const snapExcludeId = mode === 'move-watermark' ? '__watermark__' : targetId;
        const snappedStart = snapTimelineSec(
          Math.max(0, initStartSec + deltaSec),
          snapExcludeId,
          dragCanvasDur,
          freeTimelineMode,
          initSpanSec
        );
        didMutate = true;

        if (mode === 'move-video' && targetId) {
          // Hit-test actual rendered [data-video-track-row] DOM bands so expanded A1/A2 sub-lanes,
          // embedded/paired audio docks, compact heights, and scroll position NEVER drift row targeting.
          const rowNodes = track
            ? Array.from(track.querySelectorAll<HTMLElement>('[data-video-track-row]'))
                .map((el) => ({
                  row: Number(el.dataset.videoTrackRow),
                  rect: el.getBoundingClientRect(),
                }))
                .filter((entry) => Number.isFinite(entry.row) && entry.rect.height > 0)
                .sort((a, b) => a.row - b.row)
            : [];

          let nextTrack: number;
          if (rowNodes.length > 0) {
            const firstRow = rowNodes[0];
            const lastRow = rowNodes[rowNodes.length - 1];
            if (clientY <= firstRow.rect.bottom) {
              nextTrack = firstRow.row;
            } else if (clientY > lastRow.rect.bottom + 10 && lastRow.row < maxPipRowIndex) {
              nextTrack = Math.min(maxPipRowIndex, lastRow.row + 1);
            } else if (clientY >= lastRow.rect.top) {
              nextTrack = lastRow.row;
            } else {
              // Exact band containment first; otherwise gap/sub-lane midpoint with 6px hysteresis toward lastRowHint
              let picked: number | null = null;
              for (const entry of rowNodes) {
                if (clientY >= entry.rect.top && clientY <= entry.rect.bottom) {
                  picked = entry.row;
                  break;
                }
              }
              if (picked === null) {
                for (let i = 0; i < rowNodes.length - 1; i++) {
                  const upper = rowNodes[i];
                  const lower = rowNodes[i + 1];
                  if (clientY > upper.rect.bottom && clientY < lower.rect.top) {
                    const gapMid = (upper.rect.bottom + lower.rect.top) / 2;
                    const bias = lastRowHint === upper.row ? 6 : lastRowHint === lower.row ? -6 : 0;
                    picked = clientY >= gapMid + bias ? lower.row : upper.row;
                    break;
                  }
                }
              }
              nextTrack = Math.max(0, Math.min(maxPipRowIndex, picked ?? lastRowHint));
            }
          } else {
            const activeLayoutMode: ExpTimelineAudioLayoutMode = expTimelineAudioLayoutEnabled
              ? normalizeExpTimelineAudioLayoutMode(expTimelineAudioLayoutMode)
              : 'classic';
            const rowPitch =
              activeLayoutMode === 'paired'
                ? Math.max(54, Math.round(cardHeightPx * 1.65))
                : activeLayoutMode === 'embedded'
                  ? Math.max(46, Math.round(cardHeightPx * 1.35))
                  : Math.max(36, Math.round(cardHeightPx + 6));
            const rowDelta = Math.abs(dy) < rowPitch * 0.42 ? 0 : Math.round(dy / rowPitch);
            nextTrack = Math.max(0, Math.min(maxPipRowIndex, initRow + rowDelta));
          }
          // Keep horizontal timestamp steady when sliding straight up/down between rows on touch
          const effStart =
            nextTrack !== initRow && Math.abs(dxPx) < 16 ? initStartSec : snappedStart;
          triggerRowSwitchHaptic(nextTrack);
          setActiveDragLaneHint({kind: 'video', row: nextTrack});
          // [VE-09 & VE-18] Group move when dragging a clip inside multi-select or a compound clip group
          const draggedClipInit = project.videoClips.find((c) => c.id === targetId);
          const groupClipIds =
            selectedClipIds.length > 1 && selectedClipIds.includes(targetId!)
              ? selectedClipIds
              : draggedClipInit?.compoundGroupId
                ? project.videoClips
                    .filter((c) => c.compoundGroupId === draggedClipInit.compoundGroupId)
                    .map((c) => c.id)
                : [];
          if (groupClipIds.length > 1) {
            const initStartsMap = new Map<string, number>();
            for (const gid of groupClipIds) {
              const found = project.videoClips.find((c) => c.id === gid);
              if (found) initStartsMap.set(gid, found.timelineStart);
            }
            const shiftDelta = effStart - initStartSec;
            applyDragProject((prev) => ({
              ...prev,
              videoClips: prev.videoClips.map((c) => {
                if (!initStartsMap.has(c.id)) return c;
                const baseS = initStartsMap.get(c.id) ?? c.timelineStart;
                return {
                  ...c,
                  timelineStart: Math.max(0, snapToFrame(baseS + shiftDelta, prev.fps)),
                };
              }),
            }));
          } else {
            applyDragProject((prev) => {
              // Isolated same-row touching-clip contact-chain slide (vertical row switch & fallbacks stay 100% on moveVideoClip2D)
              const pushed =
                nextTrack === initRow
                  ? slideTouchingRowVideoClips(
                      initVideoClipsSnapshot,
                      targetId!,
                      effStart,
                      prev.fps,
                      Boolean(prev.allowVideoLayerOverlap)
                    )
                  : null;
              return {
                ...prev,
                videoClips:
                  pushed ??
                  moveVideoClip2D(
                    prev.videoClips,
                    targetId!,
                    effStart,
                    nextTrack,
                    prev.fps,
                    freeTimelineMode,
                    Boolean(prev.allowVideoLayerOverlap)
                  ),
              };
            });
          }
        } else if (mode === 'move-text' && targetId) {
          // Dragging DOWN moves T1 -> T2 -> T3...; dragging UP moves back toward T1
          const textRowPitch = Math.max(28, Math.round(cardHeightPx + 4));
          const rowDelta = Math.abs(dy) < textRowPitch * 0.42 ? 0 : Math.round(dy / textRowPitch);
          const nextRow = Math.max(0, Math.min(maxTextRowIndex, initRow + rowDelta));
          const effStart =
            rowDelta !== 0 && Math.abs(dxPx) < 14 ? initStartSec : snappedStart;
          triggerRowSwitchHaptic(nextRow);
          setActiveDragLaneHint({kind: 'text', row: nextRow});
          applyDragProject((prev) => ({
            ...prev,
            textClips: moveTextClipOnTimeline(
              prev.textClips,
              targetId!,
              effStart,
              prev.fps,
              nextRow
            ),
          }));
        } else if (mode === 'move-audio' && targetId) {
          // Dragging DOWN moves A1 -> A2 -> A3...; dragging UP moves back toward A1 (never overlaps on same row!)
          const audioRowPitch = Math.max(28, Math.round(cardHeightPx + 4));
          const rowDelta = Math.abs(dy) < audioRowPitch * 0.42 ? 0 : Math.round(dy / audioRowPitch);
          const nextRow = Math.max(0, Math.min(maxAudioRowIndex, initRow + rowDelta));
          const effStart =
            rowDelta !== 0 && Math.abs(dxPx) < 14 ? initStartSec : snappedStart;
          triggerRowSwitchHaptic(nextRow);
          setActiveDragLaneHint({kind: 'audio', row: nextRow});
          applyDragProject((prev) => ({
            ...prev,
            audioClips: moveAudioClipOnTimeline(
              prev.audioClips,
              targetId!,
              effStart,
              prev.fps,
              nextRow,
              getAttachedV1AudioIntervals(
                prev.videoClips,
                prev.audioClips.filter((a) => a.kind !== 'original' && a.id !== targetId)
              )
            ),
          }));
        } else if (mode === 'move-watermark') {
          const clampedStart = Math.max(0, snappedStart);
          const clampedEnd = Math.max(clampedStart + 0.4, clampedStart + initSpanSec);
          applyDragProject((prev) => ({
            ...prev,
            watermark: {
              ...(prev.watermark ?? DEFAULT_WATERMARK),
              fullDuration: false,
              startSec: Number(clampedStart.toFixed(2)),
              endSec: Number(clampedEnd.toFixed(2)),
            },
          }));
        }
        return;
      }

      // PURE DELTA-FROM-SNAPSHOT TRIMMING (Can ALWAYS shrink down to 0.15s AND smoothly expand back out!)
      didMutate = true;

      if ((mode === 'trim-left' || mode === 'trim-right') && targetId) {
        if (!sideHandleTrimMode) {
          // Default mode: side-handle drag controls smooth Timeline Zoom (0.25x..8x) without cutting!
          const dxPx = clientX - startClientX;
          const zoomDir = mode === 'trim-right' ? 1 : -1;
          const nextZoom = Number(
            Math.max(0.25, Math.min(8, initZoom * Math.pow(2, (dxPx * zoomDir) / 140))).toFixed(2)
          );
          setTimelineZoom(nextZoom);
          return;
        }
        const deltaSourceSec = deltaSec * initSpeed;
        const targetSourceSec = initReversed
          ? mode === 'trim-left'
            ? Math.max(initSourceStart + 0.25, Math.min(maxSrcDur, initSourceEnd - deltaSourceSec))
            : Math.max(0, Math.min(initSourceEnd - 0.25, initSourceStart - deltaSourceSec))
          : mode === 'trim-left'
            ? Math.max(0, Math.min(initSourceEnd - 0.25, initSourceStart + deltaSourceSec))
            : Math.max(initSourceStart + 0.25, Math.min(maxSrcDur, initSourceEnd + deltaSourceSec));
        let nextTrimmedClip: TimelineVideoClip | undefined;
        applyDragProject((prev) => {
          const nextVideoClips = trimVideoClipHandle(
            prev.videoClips,
            targetId!,
            mode === 'trim-left' ? 'left' : 'right',
            targetSourceSec,
            maxSrcDur,
            prev.fps,
            false,
            Boolean(prev.allowVideoLayerOverlap)
          );
          nextTrimmedClip = nextVideoClips.find((c) => c.id === targetId);
          return {
            ...prev,
            videoClips: nextVideoClips,
          };
        });
        // Live Trim Frame Scrubbing: show the exact incoming/outgoing cut frame on the monitor while dragging handles
        if (nextTrimmedClip && !isClipPipOverlay(nextTrimmedClip)) {
          const edgeTimelineSec =
            mode === 'trim-left'
              ? nextTrimmedClip.timelineStart
              : Math.max(nextTrimmedClip.timelineStart, clipTimelineEnd(nextTrimmedClip) - 0.02);
          setPlayhead(edgeTimelineSec);
          const v = videoRef.current;
          if (v && !v.seeking && Math.abs(v.currentTime - targetSourceSec) > 0.025) {
            try {
              v.currentTime = Math.max(0, Math.min(v.duration || maxSrcDur, targetSourceSec));
            } catch {
              // Ignore seek before metadata ready
            }
          }
        }
      } else if ((mode === 'trim-text-left' || mode === 'trim-text-right') && targetId) {
        const rawEdgeSec =
          mode === 'trim-text-left'
            ? Math.max(0, initStartSec + deltaSec)
            : Math.max(initStartSec + 0.25, initStartSec + initSpanSec + deltaSec);
        const targetEdgeSec = snapTimelineSec(rawEdgeSec, targetId, dragCanvasDur, freeTimelineMode);
        applyDragProject((prev) => ({
          ...prev,
          textClips: trimTextClipHandle(
            prev.textClips,
            targetId!,
            mode === 'trim-text-left' ? 'left' : 'right',
            targetEdgeSec,
            dragCanvasDur,
            prev.fps
          ),
        }));
      } else if ((mode === 'trim-audio-left' || mode === 'trim-audio-right') && targetId) {
        if (!sideHandleTrimMode) {
          // Match video clip rule: default side-handle drag controls smooth Timeline Zoom (0.25x..8x)!
          // Explicit edge trimming is available via the Cut -> Edge Trim toggle.
          const dxPx = clientX - startClientX;
          const zoomDir = mode === 'trim-audio-right' ? 1 : -1;
          const nextZoom = Number(
            Math.max(0.25, Math.min(8, initZoom * Math.pow(2, (dxPx * zoomDir) / 140))).toFixed(2)
          );
          setTimelineZoom(nextZoom);
          return;
        }
        const rawEdgeSec =
          mode === 'trim-audio-left'
            ? Math.max(0, initStartSec + deltaSec)
            : Math.max(initStartSec + 0.25, initStartSec + initSpanSec + deltaSec);
        const targetEdgeSec = snapTimelineSec(rawEdgeSec, targetId, dragCanvasDur, freeTimelineMode);
        applyDragProject((prev) => ({
          ...prev,
          audioClips: trimAudioClipHandle(
            prev.audioClips,
            targetId!,
            mode === 'trim-audio-left' ? 'left' : 'right',
            targetEdgeSec,
            prev.fps,
            getAttachedV1AudioIntervals(
              prev.videoClips,
              prev.audioClips.filter((a) => a.kind !== 'original' && a.id !== targetId)
            )
          ),
        }));
      } else if (mode === 'trim-watermark-left' || mode === 'trim-watermark-right') {
        const initEnd = initStartSec + initSpanSec;
        if (mode === 'trim-watermark-left') {
          const snappedStart = snapTimelineSec(
            Math.max(0, Math.min(initEnd - 0.4, initStartSec + deltaSec)),
            '__watermark__',
            dragCanvasDur,
            freeTimelineMode
          );
          const nextStart = Math.max(0, Math.min(initEnd - 0.4, snappedStart));
          applyDragProject((prev) => ({
            ...prev,
            watermark: {
              ...(prev.watermark ?? DEFAULT_WATERMARK),
              fullDuration: false,
              startSec: Number(nextStart.toFixed(2)),
              endSec: Number(initEnd.toFixed(2)),
            },
          }));
        } else {
          const snappedEnd = snapTimelineSec(
            Math.max(initStartSec + 0.4, initEnd + deltaSec),
            '__watermark__',
            dragCanvasDur,
            freeTimelineMode
          );
          const nextEnd = Math.max(initStartSec + 0.4, snappedEnd);
          applyDragProject((prev) => ({
            ...prev,
            watermark: {
              ...(prev.watermark ?? DEFAULT_WATERMARK),
              fullDuration: false,
              startSec: Number(initStartSec.toFixed(2)),
              endSec: Number(nextEnd.toFixed(2)),
            },
          }));
        }
      }
    };

    if (!isMoveMode) {
      applyAt(e.clientX, e.clientY);
    }

    let longPressTimer: number | null = null;
    let prevScrollTouchAction: string | null = null;
    let prevScrollOverflow: string | null = null;
    let touchMoveLocked = false;
    let pointerCapturedOnTrack = false;

    const onActiveTouchMoveLock = (tev: TouchEvent) => {
      // Prevent Android Chrome/WebView from stealing vertical drags for native scroll / pull-to-refresh
      if ((dragActivated || isTouchSelectedInstantDrag) && tev.touches.length === 1 && tev.cancelable) {
        tev.preventDefault();
      }
    };

    const activateMoveDrag = (fromHold = false) => {
      if (dragActivated) return;
      // Never silently detach video-bound original audio when dragged: keep it synced with its video clip!
      if (mode === 'move-audio' && targetId && targetId.startsWith('orig:')) {
        cleanup();
        setDetachPromptClipId(targetId.slice(5));
        notifyStatus(tr('Ses videoya bağlı', 'Audio linked to video'));
        return;
      }

      dragActivated = true;
      pausePlayback();

      // Capture pointer on the stable timeline track container so moving a clip between V1/V2/V3
      // (which unmounts the original clip DOM node) NEVER fires pointercancel on Android WebView.
      if (track && !pointerCapturedOnTrack) {
        try {
          track.setPointerCapture(activePointerId);
          pointerCapturedOnTrack = true;
        } catch {
          // Ignore if browser rejects capture during synthetic/delayed activation
        }
      }

      if (isTouchClipMove || isTouchSelectedInstantDrag || (pointerType === 'touch' && freeTimelineMode)) {
        if (isTouchClipMove && fromHold) {
          // Re-anchor origin to finger position at hold completion so there is zero jump
          startClientX = lastClientX;
          startClientY = lastClientY;
        }
        if (scrollEl) {
          prevScrollTouchAction = scrollEl.style.touchAction;
          prevScrollOverflow = scrollEl.style.overflow;
          scrollEl.style.touchAction = 'none';
          scrollEl.style.overflow = 'hidden';
        }
        if (!touchMoveLocked) {
          touchMoveLocked = true;
          window.addEventListener('touchmove', onActiveTouchMoveLock, {passive: false});
        }
        if (isTouchClipMove && fromHold) {
          try {
            if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
              navigator.vibrate(14);
            }
          } catch {
            // Ignore vibrate errors
          }
          notifyStatus(tr('Klip taşınıyor — sürükle', 'Moving clip — drag'));
        }
      }

      if (mode === 'move-video' && targetId) {
        setSelectedClipId(targetId);
        setSelectedLayerType('video');
      } else if (mode === 'move-text' && targetId) {
        setSelectedTextId(targetId);
        setSelectedLayerType('text');
      } else if (mode === 'move-audio' && targetId) {
        setSelectedAudioId(targetId);
        setSelectedLayerType('audio');
      } else if (mode === 'move-watermark') {
        setSelectedLayerType('watermark');
      }
    };

    const onScrollDuringHold = () => {
      if (dragActivated || !scrollEl) return;
      if (
        Math.abs(scrollEl.scrollLeft - initScrollLeft) > 4 ||
        Math.abs(scrollEl.scrollTop - initScrollTop) > 4
      ) {
        cleanup();
      }
    };

    const onSecondaryPointerDown = (ev: PointerEvent) => {
      // Cancel clip move immediately if a second finger touches down (pinch-to-zoom gesture)
      if (!dragActivated && ev.pointerId !== activePointerId) {
        cleanup();
      }
    };

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== activePointerId) return;
      lastClientX = ev.clientX;
      lastClientY = ev.clientY;

      if (!dragActivated) {
        const dx = ev.clientX - startClientX;
        const dy = ev.clientY - startClientY;
        const dist = Math.hypot(dx, dy);

        // Selected timeline bars on touch have full 2D (left/right + up/down) instant drag freedom;
        // unselected bars and empty canvas scroll normally, except vertical pull on non-overflowing video lanes.
        if (isTouchSelectedInstantDrag) {
          if (dist >= 5) {
            activateMoveDrag(false);
            if (!dragActivated) return;
          } else {
            return;
          }
        } else if (isTouchClipMove) {
          const canScrollY = Boolean(scrollEl && scrollEl.scrollHeight > scrollEl.clientHeight + 12);
          if (
            mode === 'move-video' &&
            !canScrollY &&
            Math.abs(dy) >= 10 &&
            Math.abs(dy) > Math.abs(dx) * 1.35
          ) {
            if (longPressTimer !== null) {
              window.clearTimeout(longPressTimer);
              longPressTimer = null;
            }
            activateMoveDrag(false);
            if (!dragActivated) return;
          } else {
            // Unselected touch clip bodies: allow natural finger tremor up to 14px while holding,
            // and yield cleanly to native scroll if user swipes further.
            if (dist > 14) {
              cleanup();
            }
            return;
          }
        } else {
          const threshold = isSelectedCard || freeTimelineMode ? 4 : 8;
          if (dist < threshold) return;

          activateMoveDrag(false);
          if (!dragActivated) return;
        }
      }
      if ((isTouchClipMove || isTouchSelectedInstantDrag || pointerType === 'touch') && ev.cancelable) {
        ev.preventDefault();
      }
      applyAt(ev.clientX, ev.clientY);
    };

    const cleanup = () => {
      if (longPressTimer !== null) {
        window.clearTimeout(longPressTimer);
        longPressTimer = null;
      }
      if (pointerCapturedOnTrack && track) {
        pointerCapturedOnTrack = false;
        try {
          if (track.hasPointerCapture?.(activePointerId)) {
            track.releasePointerCapture(activePointerId);
          }
        } catch {
          // Ignore release errors
        }
      }
      if (touchMoveLocked) {
        touchMoveLocked = false;
        window.removeEventListener('touchmove', onActiveTouchMoveLock);
      }
      if (scrollEl && prevScrollTouchAction !== null) {
        scrollEl.style.touchAction = prevScrollTouchAction;
        prevScrollTouchAction = null;
      }
      if (scrollEl && prevScrollOverflow !== null) {
        scrollEl.style.overflow = prevScrollOverflow;
        prevScrollOverflow = null;
      }
      setSnapGuideTime(null);
      setActiveDragLaneHint(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('pointerdown', onSecondaryPointerDown, true);
      scrollEl?.removeEventListener('scroll', onScrollDuringHold);
    };

    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== activePointerId) return;
      cleanup();
      const isZoomSideDrag =
        !sideHandleTrimMode &&
        (mode === 'trim-left' ||
          mode === 'trim-right' ||
          mode === 'trim-audio-left' ||
          mode === 'trim-audio-right');
      if (didMutate && mode !== 'playhead' && !isZoomSideDrag) {
        commitDragSnapshot();
      }
    };

    if (isTouchClipMove) {
      longPressTimer = window.setTimeout(() => {
        longPressTimer = null;
        if (
          scrollEl &&
          (Math.abs(scrollEl.scrollLeft - initScrollLeft) > 4 ||
            Math.abs(scrollEl.scrollTop - initScrollTop) > 4)
        ) {
          cleanup();
          return;
        }
        activateMoveDrag(true);
      }, 110);
      scrollEl?.addEventListener('scroll', onScrollDuringHold, {passive: true});
      window.addEventListener('pointerdown', onSecondaryPointerDown, true);
    } else if (isTouchSelectedInstantDrag) {
      if (!touchMoveLocked) {
        touchMoveLocked = true;
        window.addEventListener('touchmove', onActiveTouchMoveLock, {passive: false});
      }
      window.addEventListener('pointerdown', onSecondaryPointerDown, true);
    }

    window.addEventListener('pointermove', onMove, {passive: false});
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Watermark updates & direct on-preview drag placement
  const updateWatermark = useCallback(
    (patch: Partial<WatermarkSettings>) => {
      const keys = Object.keys(patch);
      const isContinuousKey =
        keys.length === 1 &&
        (keys[0] === 'text' ||
          keys[0] === 'opacity' ||
          keys[0] === 'scale' ||
          keys[0] === 'rotation' ||
          keys[0] === 'startSec' ||
          keys[0] === 'endSec');
      const coalesceKey = isContinuousKey ? `watermark:${keys[0]}` : undefined;
      commitProject(
        (prev) => ({
          ...prev,
          watermark: {
            ...(prev.watermark ?? DEFAULT_WATERMARK),
            ...patch,
          },
        }),
        coalesceKey
      );
    },
    [commitProject]
  );

  const resetWatermark = useCallback(() => {
    commitProject((prev) => {
      if ((prev.watermark?.mode ?? 'none') === 'none') return prev;
      return {
        ...prev,
        watermark: {...DEFAULT_WATERMARK},
      };
    });
    if (selectedLayerType === 'watermark') {
      setSelectedLayerType('video');
    }
    notifyStatus(tr('Filigran kaldırıldı.', 'Watermark removed.'));
  }, [commitProject, notifyStatus, selectedLayerType, tr]);

  const handleToggleFreeTimelineMode = useCallback(() => {
    setFreeTimelineMode((prev) => {
      const next = !prev;
      notifyStatus(
        next
          ? tr(
              'Serbest Yerleşim Açık: Klip ve sesleri zaman çizelgesinde istediğiniz yere sürükleyebilirsiniz.',
              'Free Timeline Placement ON: Drag clips & audio freely anywhere.'
            )
          : tr(
              'Serbest Yerleşim Kapalı: Sıralı ve mıknatıslı hizalama aktif.',
              'Free Timeline Placement OFF: Ordered & magnetic snap active.'
            )
      );
      return next;
    });
  }, [notifyStatus, tr]);

  const handleToggleFreePositionMode = useCallback(() => {
    setFreePositionMode((prev) => {
      const next = !prev;
      notifyStatus(
        next
          ? tr(
              'Serbest Yerleşim açık: Video, metin ve filigranı sürükleyerek taşıyabilirsiniz.',
              'Free Positioning ON: Drag video, text, or watermark freely on canvas.'
            )
          : tr('Serbest Yerleşim kapatıldı.', 'Free Positioning turned off.')
      );
      return next;
    });
  }, [notifyStatus, tr]);

  const handleResetCanvasPosition = useCallback(() => {
    commitProject((prev) => ({
      ...prev,
      canvasPosX: 0,
      canvasPosY: 0,
    }));
    notifyStatus(tr('Video konumu merkeze sıfırlandı.', 'Video frame centered.'));
  }, [commitProject, notifyStatus, tr]);

  const startVideoCanvasDrag = (e: React.PointerEvent) => {
    if (!freePositionMode) return;
    e.preventDefault();
    e.stopPropagation();
    const stage = previewStageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const initX = project.canvasPosX ?? 0;
    const initY = project.canvasPosY ?? 0;

    let didMove = false;
    const onMove = (ev: PointerEvent) => {
      didMove = true;
      const dxPct = ((ev.clientX - startX) / Math.max(1, rect.width)) * 100;
      const dyPct = ((ev.clientY - startY) / Math.max(1, rect.height)) * 100;
      let nextX = Math.max(-55, Math.min(55, initX + dxPct));
      let nextY = Math.max(-55, Math.min(55, initY + dyPct));
      const snapX = Math.abs(nextX) < 2.5;
      const snapY = Math.abs(nextY) < 2.5;
      if (snapX) nextX = 0;
      if (snapY) nextY = 0;
      setSnapCenterGuides({x: snapX, y: snapY});
      setProject((prev) => {
        const updated = {
          ...prev,
          canvasPosX: Number(nextX.toFixed(1)),
          canvasPosY: Number(nextY.toFixed(1)),
        };
        projectRef.current = updated;
        return updated;
      });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setSnapCenterGuides({x: false, y: false});
      if (didMove) commitDragSnapshot();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const startTextDrag = (e: React.PointerEvent, textId: string) => {
    if (!freePositionMode) return;
    e.preventDefault();
    e.stopPropagation();
    const stage = previewStageRef.current;
    const target = project.textClips.find((t) => t.id === textId);
    if (!stage || !target) return;
    setSelectedTextId(textId);
    setSelectedLayerType('text');
    const rect = stage.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const initX =
      typeof target.customPosX === 'number'
        ? target.customPosX
        : target.align === 'left'
          ? 0.25
          : target.align === 'right'
            ? 0.75
            : 0.5;
    const initY =
      typeof target.customPosY === 'number'
        ? target.customPosY
        : target.posY === 'top'
          ? 0.14
          : target.posY === 'center'
            ? 0.5
            : 0.85;

    let didMove = false;
    const onMove = (ev: PointerEvent) => {
      didMove = true;
      const dx = (ev.clientX - startX) / Math.max(1, rect.width);
      const dy = (ev.clientY - startY) / Math.max(1, rect.height);
      let nextX = Math.max(0.06, Math.min(0.94, initX + dx));
      let nextY = Math.max(0.06, Math.min(0.94, initY + dy));
      const snapX = Math.abs(nextX - 0.5) < 0.025;
      const snapY = Math.abs(nextY - 0.5) < 0.025;
      if (snapX) nextX = 0.5;
      if (snapY) nextY = 0.5;
      setSnapCenterGuides({x: snapX, y: snapY});
      setProject((prev) => {
        const updated = {
          ...prev,
          textClips: prev.textClips.map((tItem) =>
            tItem.id === textId
              ? {
                  ...tItem,
                  customPosX: Number(nextX.toFixed(4)),
                  customPosY: Number(nextY.toFixed(4)),
                }
              : tItem
          ),
        };
        projectRef.current = updated;
        return updated;
      });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setSnapCenterGuides({x: false, y: false});
      if (didMove) commitDragSnapshot();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const startWatermarkDrag = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const stage = previewStageRef.current;
    if (!stage) return;
    const targetEl = e.currentTarget as HTMLElement | null;
    const pointerId = e.pointerId;
    try {
      targetEl?.setPointerCapture?.(pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }
    const rect = stage.getBoundingClientRect();
    const boxRect = targetEl?.getBoundingClientRect();
    const halfWFrac = boxRect ? Math.min(0.42, (boxRect.width * 0.5) / Math.max(1, rect.width)) : 0.05;
    const halfHFrac = boxRect ? Math.min(0.42, (boxRect.height * 0.5) / Math.max(1, rect.height)) : 0.05;
    const minX = Math.max(0.03, halfWFrac);
    const maxX = Math.min(0.97, 1 - halfWFrac);
    const minY = Math.max(0.03, halfHFrac);
    const maxY = Math.min(0.97, 1 - halfHFrac);

    const startX = e.clientX;
    const startY = e.clientY;
    const curWm = projectRef.current.watermark ?? DEFAULT_WATERMARK;
    const initX = curWm.posX;
    const initY = curWm.posY;

    let didMove = false;
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      didMove = true;
      const dx = (ev.clientX - startX) / Math.max(1, rect.width);
      const dy = (ev.clientY - startY) / Math.max(1, rect.height);
      let nextX = Math.max(minX, Math.min(maxX, initX + dx));
      let nextY = Math.max(minY, Math.min(maxY, initY + dy));
      if (expFxWatermarkSafeZone) {
        const safeRight = Math.max(minX, Math.min(maxX, 0.86 - halfWFrac));
        const safeTop = Math.max(minY, Math.min(maxY, 0.1 + halfHFrac));
        const safeBottom = Math.max(minY, Math.min(maxY, 0.82 - halfHFrac));
        if (Math.abs(nextX - safeRight) < 0.028) nextX = safeRight;
        if (Math.abs(nextY - safeTop) < 0.028) nextY = safeTop;
        if (Math.abs(nextY - safeBottom) < 0.028) nextY = safeBottom;
      }
      const snapX = Math.abs(nextX - 0.5) < 0.025;
      const snapY = Math.abs(nextY - 0.5) < 0.025;
      if (snapX) nextX = 0.5;
      if (snapY) nextY = 0.5;
      setSnapCenterGuides({x: snapX, y: snapY});
      setProject((prev) => {
        const updated = {
          ...prev,
          watermark: {
            ...(prev.watermark ?? DEFAULT_WATERMARK),
            positionPreset: 'custom' as const,
            posX: Number(nextX.toFixed(4)),
            posY: Number(nextY.toFixed(4)),
          },
        };
        projectRef.current = updated;
        return updated;
      });
    };

    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      try {
        targetEl?.releasePointerCapture?.(pointerId);
      } catch {
        // Ignore
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setSnapCenterGuides({x: false, y: false});
      if (didMove) commitDragSnapshot();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const startWatermarkScale = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const stage = previewStageRef.current;
    if (!stage) return;
    const targetEl = e.currentTarget as HTMLElement | null;
    const pointerId = e.pointerId;
    try {
      targetEl?.setPointerCapture?.(pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }
    const rect = stage.getBoundingClientRect();
    const curWm = projectRef.current.watermark ?? DEFAULT_WATERMARK;
    const centerX = rect.left + curWm.posX * rect.width;
    const centerY = rect.top + curWm.posY * rect.height;
    const startDist = Math.max(18, Math.hypot(e.clientX - centerX, e.clientY - centerY));
    const initScale = Math.min(2.5, Math.max(0.2, curWm.scale || 1));

    let didScale = false;
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      didScale = true;
      const curDist = Math.max(8, Math.hypot(ev.clientX - centerX, ev.clientY - centerY));
      const rawScale = initScale * (curDist / startDist);
      const nextScale = Number(Math.min(2.5, Math.max(0.2, rawScale)).toFixed(2));
      setProject((prev) => {
        const updated = {
          ...prev,
          watermark: {
            ...(prev.watermark ?? DEFAULT_WATERMARK),
            scale: nextScale,
          },
        };
        projectRef.current = updated;
        return updated;
      });
    };

    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      try {
        targetEl?.releasePointerCapture?.(pointerId);
      } catch {
        // Ignore
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (didScale) commitDragSnapshot();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleWatermarkScaleChange = useCallback(
    (nextScale: number, commit = false) => {
      const clamped = Number(Math.min(2.5, Math.max(0.2, nextScale)).toFixed(2));
      setProject((prev) => {
        const updated = {
          ...prev,
          watermark: {
            ...(prev.watermark ?? DEFAULT_WATERMARK),
            scale: clamped,
          },
        };
        projectRef.current = updated;
        return updated;
      });
      if (commit) commitDragSnapshot();
    },
    [commitDragSnapshot]
  );

  // Interactive On-Screen Crop Box Drag (corners + edges + move, touch-friendly with pointer capture)
  const startCropDrag = (
    e: React.PointerEvent,
    mode: 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w'
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const stage = previewStageRef.current;
    if (!stage) return;
    const targetEl = e.currentTarget as HTMLElement | null;
    const pointerId = e.pointerId;
    try {
      targetEl?.setPointerCapture?.(pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }
    const rect = stage.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const initBox = {...projectRef.current.cropBox};

    let didMove = false;
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      didMove = true;
      const dx = (ev.clientX - startX) / Math.max(1, rect.width);
      const dy = (ev.clientY - startY) / Math.max(1, rect.height);
      const minSize = 0.16;
      let {x, y, w, h} = initBox;

      if (mode === 'move') {
        x = Math.max(0, Math.min(1 - w, initBox.x + dx));
        y = Math.max(0, Math.min(1 - h, initBox.y + dy));
      } else {
        if (mode === 'nw' || mode === 'sw' || mode === 'w') {
          const maxLeft = initBox.x + initBox.w - minSize;
          const nextX = Math.max(0, Math.min(maxLeft, initBox.x + dx));
          w = initBox.w + (initBox.x - nextX);
          x = nextX;
        }
        if (mode === 'ne' || mode === 'se' || mode === 'e') {
          w = Math.max(minSize, Math.min(1 - initBox.x, initBox.w + dx));
        }
        if (mode === 'nw' || mode === 'ne' || mode === 'n') {
          const maxTop = initBox.y + initBox.h - minSize;
          const nextY = Math.max(0, Math.min(maxTop, initBox.y + dy));
          h = initBox.h + (initBox.y - nextY);
          y = nextY;
        }
        if (mode === 'sw' || mode === 'se' || mode === 's') {
          h = Math.max(minSize, Math.min(1 - initBox.y, initBox.h + dy));
        }
      }

      const nextCrop = {
        x: Number(x.toFixed(4)),
        y: Number(y.toFixed(4)),
        w: Number(w.toFixed(4)),
        h: Number(h.toFixed(4)),
      };
      setProject((prev) => {
        const updated = {
          ...prev,
          cropBox: nextCrop,
        };
        projectRef.current = updated;
        return updated;
      });
    };

    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      try {
        if (targetEl?.hasPointerCapture?.(pointerId)) {
          targetEl.releasePointerCapture(pointerId);
        }
      } catch {
        // Ignore release errors
      }
      if (didMove) commitDragSnapshot();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Real-time 5-Channel Keyframe Interpolation (zoom, opacity, posX, posY, rotation)
  const interpolatedKeyframe = useMemo(
    () =>
      interpolateClipKeyframes(
        activeTimelineClip || selectedClip,
        playhead,
        project.zoom,
        selectedClip ? selectedClip.opacity : 100
      ),
    [activeTimelineClip, selectedClip, playhead, project.zoom]
  );

  // Keep Keyframe Studio sliders synced with playhead & selected clip
  useEffect(() => {
    setKfPosX(Math.round(interpolatedKeyframe.posX));
    setKfPosY(Math.round(interpolatedKeyframe.posY));
    setKfRotation(Math.round(interpolatedKeyframe.rotation));
  }, [
    interpolatedKeyframe.posX,
    interpolatedKeyframe.posY,
    interpolatedKeyframe.rotation,
    selectedClip?.id,
  ]);

  // Real-time Clip Intro Transition Evaluator (fade, dissolve, slide, zoom, blur, wipe)
  const evaluatedTransition = useMemo(
    () => evaluateClipTransition(activeTimelineClip, playhead),
    [activeTimelineClip, playhead]
  );

  // P2: Stackable FX Track CRUD Handlers
  const handleAddFxClip = useCallback(
    (effectId: VideoVisualFxPreset) => {
      if (effectId === 'none') return;
      const meta = VISUAL_FX_PRESETS.find((p) => p.id === effectId);
      const label = meta ? (isTr ? meta.labelTr : meta.labelEn) : effectId.replace(/_/g, ' ');
      const startSec = Math.max(0, playheadRef.current);
      const remaining = Math.max(0.5, totalTimelineDur - startSec);
      const durSec = Math.min(3, remaining);
      let createdId: string | null = null;
      commitProject((prev) => {
        const res = addFxClipToTimeline(
          prev.fxClips ?? [],
          effectId,
          label,
          startSec,
          durSec,
          prev.fps,
          prev.vfx.visualFxIntensity ?? 75
        );
        createdId = res.newClip.id;
        return {
          ...prev,
          vfx: {...prev.vfx, visualFx: 'none'},
          fxClips: res.fxClips,
        };
      });
      if (createdId) {
        setSelectedFxClipId(createdId);
      }
      notifyStatus(
        tr(
          `"${label}" FX katmanına eklendi.`,
          `"${label}" added to FX timeline lane.`
        )
      );
    },
    [commitProject, isTr, notifyStatus, totalTimelineDur, tr]
  );

  const handleAddFxClipWithDuration = useCallback(
    (effectId: VideoVisualFxPreset, mode: FxInsertDurationMode) => {
      if (effectId === 'none') return;
      const meta = VISUAL_FX_PRESETS.find((p) => p.id === effectId);
      const label = meta ? (isTr ? meta.labelTr : meta.labelEn) : effectId.replace(/_/g, ' ');
      let startSec = Math.max(0, playheadRef.current);
      let durSec = Math.min(3, Math.max(0.5, totalTimelineDur - startSec));
      if (mode === 'clip' && selectedClip) {
        startSec = Math.max(0, selectedClip.timelineStart);
        durSec = Math.max(0.5, clipTimelineDuration(selectedClip));
      } else if (mode === '5s') {
        startSec = Math.max(0, playheadRef.current);
        durSec = Math.min(5, Math.max(0.5, totalTimelineDur - startSec));
      } else if (mode === 'all') {
        startSec = 0;
        durSec = Math.max(0.5, totalTimelineDur);
      }
      let createdId: string | null = null;
      commitProject((prev) => {
        const res = addFxClipToTimeline(
          prev.fxClips ?? [],
          effectId,
          label,
          startSec,
          durSec,
          prev.fps,
          prev.vfx.visualFxIntensity ?? 75
        );
        createdId = res.newClip.id;
        return {
          ...prev,
          vfx: {...prev.vfx, visualFx: 'none'},
          fxClips: res.fxClips,
        };
      });
      if (createdId) {
        setSelectedFxClipId(createdId);
      }
      notifyStatus(
        tr(
          `"${label}" FX katmanına eklendi (${durSec.toFixed(1)} sn).`,
          `"${label}" added to FX timeline lane (${durSec.toFixed(1)}s).`
        )
      );
    },
    [commitProject, isTr, notifyStatus, selectedClip, totalTimelineDur, tr]
  );

  const handleMoveFxClip = useCallback(
    (fxId: string, targetStartSec: number, targetRow?: number) => {
      setProject((prev) => {
        const updated: NleProjectState = {
          ...prev,
          updatedAt: Date.now(),
          fxClips: moveFxClipOnTimeline(prev.fxClips ?? [], fxId, targetStartSec, prev.fps, targetRow),
        };
        projectRef.current = updated;
        return updated;
      });
      userEditedRef.current = true;
      setHasUnsavedChanges(true);
    },
    []
  );

  const handleTrimFxClip = useCallback(
    (fxId: string, side: 'left' | 'right', targetSec: number) => {
      setProject((prev) => {
        const updated: NleProjectState = {
          ...prev,
          updatedAt: Date.now(),
          fxClips: trimFxClipHandle(
            prev.fxClips ?? [],
            fxId,
            side,
            targetSec,
            Math.max(totalTimelineDur, canvasDuration),
            prev.fps
          ),
        };
        projectRef.current = updated;
        return updated;
      });
      userEditedRef.current = true;
      setHasUnsavedChanges(true);
    },
    [canvasDuration, totalTimelineDur]
  );

  const handleUpdateFxClip = useCallback(
    (fxId: string, patch: Partial<Omit<TimelineFxClip, 'id'>>, coalesceKey?: string) => {
      commitProject(
        (prev) => ({
          ...prev,
          fxClips: updateFxClipProps(prev.fxClips ?? [], fxId, patch),
        }),
        coalesceKey
      );
    },
    [commitProject]
  );

  const handleDeleteFxClip = useCallback(
    (fxId: string) => {
      commitProject((prev) => {
        const cur = prev.fxClips ?? [];
        if (!cur.some((f) => f.id === fxId)) return prev;
        return {
          ...prev,
          fxClips: deleteFxClipFromTimeline(cur, fxId),
        };
      });
      setSelectedFxClipId((cur) => (cur === fxId ? null : cur));
      setReplacingFxClipId((cur) => (cur === fxId ? null : cur));
      notifyStatus(tr('Efekt katmanı silindi.', 'FX clip deleted.'));
    },
    [commitProject, notifyStatus, tr]
  );

  const handleClearAllFx = useCallback(() => {
    const cur = projectRef.current;
    const hasLegacy = (cur.vfx.visualFx ?? 'none') !== 'none';
    const hasClips = (cur.fxClips?.length ?? 0) > 0;
    if (!hasLegacy && !hasClips) return;
    commitProject((prev) => ({
      ...prev,
      vfx: {...prev.vfx, visualFx: 'none'},
      fxClips: [],
    }));
    setSelectedFxClipId(null);
    setReplacingFxClipId(null);
    notifyStatus(tr('Tüm video efektleri kaldırıldı.', 'All video effects cleared.'));
  }, [commitProject, notifyStatus, tr]);

  const handleDuplicateFxClip = useCallback(
    (fxId: string) => {
      let dupId: string | null = null;
      commitProject((prev) => {
        const res = duplicateFxClipOnTimeline(prev.fxClips ?? [], fxId, prev.fps);
        dupId = res.newId;
        return {...prev, fxClips: res.fxClips};
      });
      if (dupId) setSelectedFxClipId(dupId);
      notifyStatus(tr('Efekt katmanı çoğaltıldı.', 'FX clip duplicated.'));
    },
    [commitProject, notifyStatus, tr]
  );

  const handleResetWatermarkTransform = useCallback(() => {
    commitProject((prev) => ({
      ...prev,
      watermark: {
        ...(prev.watermark ?? DEFAULT_WATERMARK),
        positionPreset: 'center',
        posX: 0.5,
        posY: 0.5,
        scale: 1,
        rotation: 0,
      },
    }));
    notifyStatus(tr('Filigran ortalandı (%100).', 'Watermark centered (100%).'));
  }, [commitProject, notifyStatus, tr]);

  const handleResizeClipAnimDuration = useCallback(
    (clipId: string, kind: 'in' | 'out', nextDurSec: number, commit = false) => {
      const clamped = Number(Math.max(0.15, Math.min(4.0, nextDurSec)).toFixed(2));
      setProject((prev) => {
        const updated: NleProjectState = {
          ...prev,
          updatedAt: Date.now(),
          videoClips: prev.videoClips.map((c) =>
            c.id === clipId
              ? kind === 'in'
                ? {...c, animInDurationSec: clamped}
                : {...c, animOutDurationSec: clamped}
              : c
          ),
        };
        projectRef.current = updated;
        return updated;
      });
      userEditedRef.current = true;
      setHasUnsavedChanges(true);
      if (commit) {
        commitDragSnapshot();
      }
    },
    [commitDragSnapshot]
  );

  const handleApplyClipAnimToAll = useCallback(() => {
    if (!selectedClip) return;
    const count = projectRef.current.videoClips.length;
    if (count <= 1) return;
    commitProject((prev) => ({
      ...prev,
      videoClips: prev.videoClips.map((c) => ({
        ...c,
        animIn: selectedClip.animIn ?? 'none',
        animInDurationSec: selectedClip.animInDurationSec ?? 0.6,
        animOut: selectedClip.animOut ?? 'none',
        animOutDurationSec: selectedClip.animOutDurationSec ?? 0.6,
        animCombo: selectedClip.animCombo ?? 'none',
        animComboIntensity: selectedClip.animComboIntensity ?? 75,
      })),
    }));
    notifyStatus(
      tr(
        `Animasyon tüm kliplere uygulandı (${count} klip).`,
        `Animation applied to all ${count} clips.`
      )
    );
  }, [commitProject, notifyStatus, selectedClip, tr]);

  const handleApplyStyleRecipe = useCallback(
    (recipe: {
      id: string;
      labelTr: string;
      labelEn: string;
      colorFilter: ColorFilterPreset;
      fxId: VideoVisualFxPreset;
      fxIntensity: number;
      animIn: ClipAnimInPreset;
    }) => {
      const meta = VISUAL_FX_PRESETS.find((p) => p.id === recipe.fxId);
      const fxLabel = meta ? (isTr ? meta.labelTr : meta.labelEn) : recipe.fxId;
      const presetGrading = COLOR_PRESET_VALUES[recipe.colorFilter].grading;
      const targetDur = Math.max(0.5, totalTimelineDur);
      let createdFxId: string | null = null;
      setActiveCustomPresetId(null);
      commitProject((prev) => {
        const res = addFxClipToTimeline(
          [],
          recipe.fxId,
          fxLabel,
          0,
          targetDur,
          prev.fps,
          recipe.fxIntensity
        );
        createdFxId = res.newClip.id;
        return {
          ...prev,
          colorFilter: recipe.colorFilter,
          colorGrading: {
            ...prev.colorGrading,
            ...presetGrading,
          },
          vfx: {
            ...prev.vfx,
            visualFx: 'none',
          },
          fxClips: res.fxClips,
          videoClips: prev.videoClips.map((c) =>
            c.id === (selectedClip?.id ?? prev.videoClips[0]?.id)
              ? {
                  ...c,
                  animIn: recipe.animIn,
                  animInDurationSec: 0.6,
                  animCombo: 'none',
                }
              : c
          ),
        };
      });
      if (createdFxId) setSelectedFxClipId(createdFxId);
      notifyStatus(
        tr(
          `"${recipe.labelTr}" tarifi uygulandı.`,
          `"${recipe.labelEn}" recipe applied.`
        )
      );
    },
    [commitProject, isTr, notifyStatus, selectedClip, totalTimelineDur, tr]
  );

  const handleMiniTimelineMoveFx = useCallback(
    (fxId: string, nextStartSec: number, commit: boolean) => {
      const updater = (prev: NleProjectState): NleProjectState => ({
        ...prev,
        fxClips: moveFxClipOnTimeline(prev.fxClips ?? [], fxId, nextStartSec, prev.fps),
      });
      if (commit) commitProject(updater);
      else setProject(updater);
    },
    [commitProject]
  );

  const handleMiniTimelineTrimFx = useCallback(
    (fxId: string, edge: 'left' | 'right', nextSec: number, commit: boolean) => {
      const updater = (prev: NleProjectState): NleProjectState => ({
        ...prev,
        fxClips: trimFxClipHandle(
          prev.fxClips ?? [],
          fxId,
          edge,
          nextSec,
          Math.max(0.5, totalTimelineDur),
          prev.fps
        ),
      });
      if (commit) commitProject(updater);
      else setProject(updater);
    },
    [commitProject, totalTimelineDur]
  );

  const handleMiniTimelinePaintRange = useCallback(
    (startSec: number, endSec: number) => {
      const existingSelected = selectedFxClipId
        ? (projectRef.current.fxClips ?? []).find((f) => f.id === selectedFxClipId)
        : null;
      const fxId: VideoVisualFxPreset =
        existingSelected?.effectId ||
        (lastPickedFxForPaint && lastPickedFxForPaint !== 'none'
          ? lastPickedFxForPaint
          : 'vintage_film');
      const meta = VISUAL_FX_PRESETS.find((p) => p.id === fxId);
      const label = meta ? (isTr ? meta.labelTr : meta.labelEn) : fxId;
      const dur = Math.max(0.25, endSec - startSec);
      let createdId: string | null = null;
      commitProject((prev) => {
        const res = addFxClipToTimeline(
          prev.fxClips ?? [],
          fxId,
          label,
          startSec,
          dur,
          prev.fps,
          prev.vfx.visualFxIntensity ?? 75
        );
        createdId = res.newClip.id;
        return {
          ...prev,
          vfx: {...prev.vfx, visualFx: 'none'},
          fxClips: res.fxClips,
        };
      });
      if (createdId) setSelectedFxClipId(createdId);
      seekTimelineTo(startSec);
      notifyStatus(
        tr(
          `"${label}" çizilen aralığa yerleştirildi (${startSec.toFixed(1)}s – ${endSec.toFixed(1)}s).`,
          `Painted "${label}" (${startSec.toFixed(1)}s – ${endSec.toFixed(1)}s).`
        )
      );
    },
    [commitProject, isTr, lastPickedFxForPaint, notifyStatus, seekTimelineTo, selectedFxClipId, tr]
  );

  const handleMiniTimelineFitFxToSelected = useCallback(
    (fxId: string) => {
      if (!selectedClip) return;
      const clipStart = selectedClip.timelineStart;
      const clipDur = Math.max(0.25, clipTimelineDuration(selectedClip));
      commitProject((prev) => ({
        ...prev,
        fxClips: (prev.fxClips ?? []).map((f) =>
          f.id === fxId
            ? {
                ...f,
                timelineStart: clipStart,
                durationSec: clipDur,
              }
            : f
        ),
      }));
      seekTimelineTo(clipStart);
      notifyStatus(
        tr(
          `Efekt "${selectedClip.label}" süresine hizalandı (${clipDur.toFixed(1)}s).`,
          `Fitted FX to "${selectedClip.label}" (${clipDur.toFixed(1)}s).`
        )
      );
    },
    [commitProject, notifyStatus, seekTimelineTo, selectedClip, tr]
  );

  const resolveMiniRailHit = useCallback(
    (
      clientX: number,
      clientY: number
    ): {timeSec: number | null; clipId: string | null; snapped: boolean} => {
      const rail = miniTimelineRailRef.current;
      if (!rail) return {timeSec: null, clipId: null, snapped: false};
      const rect = rail.getBoundingClientRect();
      if (clientY < rect.top - 64 || clientY > rect.bottom + 64) {
        return {timeSec: null, clipId: null, snapped: false};
      }
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
      const safeDur = Math.max(0.5, totalTimelineDur);
      const rawTime = ratio * safeDur;
      const mainClips = projectRef.current.videoClips.filter((c) => getClipTrackIndex(c) === 0);

      // Magnetic snap to playhead, clip boundaries & rail edges
      const snapTargets = [0, safeDur, playheadRef.current];
      for (const c of mainClips) {
        snapTargets.push(c.timelineStart, c.timelineStart + clipTimelineDuration(c));
      }
      const snapThreshold = Math.min(1.5, Math.max(0.12, safeDur * 0.024));
      let bestTime = rawTime;
      let bestDist = snapThreshold;
      let snapped = false;
      for (const pt of snapTargets) {
        const d = Math.abs(rawTime - pt);
        if (d < bestDist) {
          bestDist = d;
          bestTime = pt;
          snapped = true;
        }
      }

      const timeSec = Math.round(bestTime * 20) / 20;
      const hitClip =
        mainClips.find(
          (c) => timeSec >= c.timelineStart && timeSec <= c.timelineStart + clipTimelineDuration(c)
        ) ?? mainClips[mainClips.length - 1];
      return {timeSec, clipId: hitClip?.id ?? null, snapped};
    },
    [totalTimelineDur]
  );

  const handleStartStyleFxCardDrag = useCallback(
    (payload: StyleFxCardDragPayload, clientX: number, clientY: number) => {
      lastCardDragScrubRef.current = -1;
      lastCardDragSnapRef.current = null;
      const hit = resolveMiniRailHit(clientX, clientY);
      setStyleFxCardDrag({
        payload,
        x: clientX,
        y: clientY,
        hoverTimeSec: hit.timeSec,
        hoverClipId: hit.clipId,
        snapped: hit.snapped,
      });
    },
    [resolveMiniRailHit]
  );

  useEffect(() => {
    if (!styleFxCardDrag) return;
    const payload = styleFxCardDrag.payload;

    // Prevent mobile WebView/browser vertical scroll from hijacking upward card drag
    const preventTouchScroll = (ev: TouchEvent) => {
      if (ev.cancelable) ev.preventDefault();
    };

    const onMove = (ev: PointerEvent) => {
      const hit = resolveMiniRailHit(ev.clientX, ev.clientY);
      if (hit.snapped && hit.timeSec !== null) {
        if (
          lastCardDragSnapRef.current === null ||
          Math.abs(lastCardDragSnapRef.current - hit.timeSec) > 0.02
        ) {
          lastCardDragSnapRef.current = hit.timeSec;
          try {
            if (document.documentElement.dataset.haptics !== 'off') navigator.vibrate?.(6);
          } catch {
            // Ignore vibrate restrictions
          }
        }
      } else {
        lastCardDragSnapRef.current = null;
      }

      // Live scrub preview monitor to exact frame while hovering the mini timeline rail
      if (
        hit.timeSec !== null &&
        Math.abs(hit.timeSec - lastCardDragScrubRef.current) >= 0.08
      ) {
        lastCardDragScrubRef.current = hit.timeSec;
        seekTimelineTo(hit.timeSec);
      }

      setStyleFxCardDrag((prev) =>
        prev
          ? {
              ...prev,
              x: ev.clientX,
              y: ev.clientY,
              hoverTimeSec: hit.timeSec,
              hoverClipId: hit.clipId,
              snapped: hit.snapped,
            }
          : null
      );
    };

    const onUp = (ev: PointerEvent) => {
      const hit = resolveMiniRailHit(ev.clientX, ev.clientY);
      setStyleFxCardDrag(null);
      lastCardDragScrubRef.current = -1;
      lastCardDragSnapRef.current = null;
      if (hit.timeSec === null) return;

      try {
        if (document.documentElement.dataset.haptics !== 'off') navigator.vibrate?.(14);
      } catch {
        // Ignore vibrate restrictions
      }

      if (payload.kind === 'fx') {
        const safeDur = Math.max(0.5, totalTimelineDur);
        const startSec = Math.max(0, Math.min(safeDur - 0.35, hit.timeSec));
        const dur = Math.max(0.35, Math.min(3.0, safeDur - startSec));
        let createdId: string | null = null;
        setLastPickedFxForPaint(payload.fxId);
        commitProject((prev) => {
          const res = addFxClipToTimeline(
            prev.fxClips ?? [],
            payload.fxId,
            payload.label,
            startSec,
            dur,
            prev.fps,
            prev.vfx.visualFxIntensity ?? 75
          );
          createdId = res.newClip.id;
          return {
            ...prev,
            vfx: {...prev.vfx, visualFx: 'none'},
            fxClips: res.fxClips,
          };
        });
        if (createdId) setSelectedFxClipId(createdId);
        seekTimelineTo(startSec);
        notifyStatus(
          tr(
            `"${payload.label}" ${startSec.toFixed(1)}s konumuna bırakıldı.`,
            `Dropped "${payload.label}" at ${startSec.toFixed(1)}s.`
          )
        );
      } else {
        const targetClipId = hit.clipId ?? selectedClipId;
        if (!targetClipId) return;
        const targetClip = projectRef.current.videoClips.find((c) => c.id === targetClipId);
        if (!targetClip) return;
        setSelectedClipId(targetClipId);
        commitProject((prev) => ({
          ...prev,
          videoClips: prev.videoClips.map((c) => {
            if (c.id !== targetClipId) return c;
            if (payload.animGroup === 'in') {
              return {
                ...c,
                animIn: payload.animId as ClipAnimInPreset,
                animInDurationSec: c.animInDurationSec ?? 0.6,
              };
            }
            if (payload.animGroup === 'out') {
              return {
                ...c,
                animOut: payload.animId as ClipAnimOutPreset,
                animOutDurationSec: c.animOutDurationSec ?? 0.6,
              };
            }
            return {
              ...c,
              animCombo: payload.animId as ClipAnimComboPreset,
              animComboIntensity: c.animComboIntensity ?? 75,
            };
          }),
        }));
        notifyStatus(
          tr(
            `"${payload.label}" → ${targetClip.label} üzerine bırakıldı.`,
            `Dropped "${payload.label}" onto ${targetClip.label}.`
          )
        );
      }
    };

    const onCancel = () => {
      setStyleFxCardDrag(null);
      lastCardDragScrubRef.current = -1;
      lastCardDragSnapRef.current = null;
    };

    window.addEventListener('touchmove', preventTouchScroll, {passive: false});
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    return () => {
      window.removeEventListener('touchmove', preventTouchScroll);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
  }, [
    Boolean(styleFxCardDrag),
    commitProject,
    notifyStatus,
    resolveMiniRailHit,
    seekTimelineTo,
    selectedClipId,
    totalTimelineDur,
    tr,
  ]);

  // Real-time CapCut Clip Animation Evaluator (paused/scrubbing only — while playing, 60fps rAF drives animStageRef imperatively)
  // BUG 5a: At exact clip start (localOffset < 0.02) while paused, keep the first frame visible instead of blanking on fade/wipe-in p=0.
  const evaluatedClipAnim = useMemo(() => {
    if (isPlaying || !activeTimelineClip) return evaluateClipAnimation(null, 0);
    if (Math.abs(playhead - activeTimelineClip.timelineStart) < 0.02) {
      return evaluateClipAnimation(null, 0);
    }
    return evaluateClipAnimation(activeTimelineClip, playhead);
  }, [isPlaying, activeTimelineClip, playhead]);

  // Live CSS Preview Filter String (Per-clip + Project Grading + Motion Blur + Stacked Visual FX)
  const cssFilter = useMemo(() => {
    if (compareOriginal) return 'none';
    const parts: string[] = [];
    const effColor = resolveEffectiveClipColor(project, activeTimelineClip ?? selectedClip, playhead);
    const base = buildCssFilterFromGrading(effColor.grading, project.vfx.motionBlur);
    if (base && base !== 'none') parts.push(base);
    const fxStack = evaluateActiveFxStack(
      project.fxClips,
      playhead,
      project.vfx.visualFx,
      project.vfx.visualFxIntensity ?? 75
    );
    if (fxStack.cssFilter) parts.push(fxStack.cssFilter);
    const totalExtraBlur = evaluatedTransition.extraBlurPx + evaluatedClipAnim.extraBlurPx;
    if (totalExtraBlur > 0.15) {
      parts.push(`blur(${totalExtraBlur.toFixed(2)}px)`);
    }
    if (Math.abs(evaluatedClipAnim.extraBrightness - 1) > 0.02) {
      parts.push(`brightness(${evaluatedClipAnim.extraBrightness.toFixed(2)})`);
    }
    return parts.length > 0 ? parts.join(' ') : 'none';
  }, [
    project,
    activeTimelineClip,
    selectedClip,
    playhead,
    evaluatedTransition.extraBlurPx,
    evaluatedClipAnim.extraBlurPx,
    evaluatedClipAnim.extraBrightness,
    compareOriginal,
  ]);

  const previewTransform = useMemo(() => {
    if (compareOriginal) return 'none';
    const clipForXform = activeTimelineClip ?? selectedClip;
    const stabScale = project.vfx.stabilization ? 1.06 : 1;
    const effZoom =
      (interpolatedKeyframe.hasKeyframes ? interpolatedKeyframe.zoom : project.zoom) *
      evaluatedTransition.extraScale *
      evaluatedClipAnim.extraScale *
      stabScale;
    const clipRot = clipForXform?.rotateDeg ?? 0;
    const effRot =
      project.rotateDeg +
      clipRot +
      (interpolatedKeyframe.hasKeyframes ? interpolatedKeyframe.rotation : 0) +
      evaluatedClipAnim.extraRotateDeg;
    const tx =
      (project.canvasPosX ?? 0) +
      (interpolatedKeyframe.hasKeyframes ? interpolatedKeyframe.posX : 0) +
      evaluatedTransition.extraTranslateXPct +
      evaluatedClipAnim.extraTranslateXPct;
    const ty =
      (project.canvasPosY ?? 0) +
      (interpolatedKeyframe.hasKeyframes ? interpolatedKeyframe.posY : 0) +
      evaluatedClipAnim.extraTranslateYPct;
    const effFlipH = Boolean(project.flipH) !== Boolean(clipForXform?.flipH);
    const effFlipV = Boolean(project.flipV) !== Boolean(clipForXform?.flipV);
    const sx = (effFlipH ? -1 : 1) * effZoom;
    const sy = (effFlipV ? -1 : 1) * effZoom;
    return `translate(${tx.toFixed(2)}%, ${ty.toFixed(2)}%) rotate(${effRot.toFixed(1)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
  }, [
    project.rotateDeg,
    project.flipH,
    project.flipV,
    project.zoom,
    project.canvasPosX,
    project.canvasPosY,
    project.vfx.stabilization,
    activeTimelineClip,
    selectedClip,
    interpolatedKeyframe,
    evaluatedTransition,
    evaluatedClipAnim,
    compareOriginal,
  ]);

  const outgoingCssFilter = useMemo(() => {
    if (compareOriginal) return 'none';
    const parts: string[] = [];
    const base = buildCssFilterFromGrading(project.colorGrading, project.vfx.motionBlur);
    if (base && base !== 'none') parts.push(base);
    const fxStack = evaluateActiveFxStack(
      project.fxClips,
      playhead,
      project.vfx.visualFx,
      project.vfx.visualFxIntensity ?? 75
    );
    if (fxStack.cssFilter) parts.push(fxStack.cssFilter);
    return parts.length > 0 ? parts.join(' ') : 'none';
  }, [
    project.colorGrading,
    project.vfx.motionBlur,
    project.fxClips,
    playhead,
    project.vfx.visualFx,
    project.vfx.visualFxIntensity,
    compareOriginal,
  ]);

  const outgoingTransform = useMemo(() => {
    if (compareOriginal) return 'none';
    const sx = (project.flipH ? -1 : 1) * project.zoom;
    const sy = (project.flipV ? -1 : 1) * project.zoom;
    const tx = project.canvasPosX ?? 0;
    const ty = project.canvasPosY ?? 0;
    return `translate(${tx.toFixed(2)}%, ${ty.toFixed(2)}%) rotate(${project.rotateDeg.toFixed(1)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
  }, [
    project.rotateDeg,
    project.flipH,
    project.flipV,
    project.zoom,
    project.canvasPosX,
    project.canvasPosY,
    compareOriginal,
  ]);

  const showTransitionUnderlay = Boolean(
    underlayMeta.hasFrame &&
      activeTimelineClip &&
      underlayMeta.forClipId === activeTimelineClip.id &&
      !isInGap &&
      trackVisibility.v1 &&
      (underlayMeta.sourceSwapPending ||
        (evaluatedTransition.activeTransition !== 'none' &&
          evaluatedTransition.activeTransition !== 'fade'))
  );

  const targetDimensions = useMemo(() => {
    // Shared with the export pipeline (ffmpegOps) — same numbers, same guarantees.
    const dims = resolveOutputDimensions({
      sourceWidth: videoMeta.w,
      sourceHeight: videoMeta.h,
      rotateDeg: project.rotateDeg,
      cropBox: project.cropBox,
      aspectRatio: project.aspectRatio,
      maxShortEdge: EXPORT_RESOLUTION_SHORT_EDGE[project.exportSettings.resolution] ?? 0,
    });
    return {w: dims.w, h: dims.h};
  }, [videoMeta, project.rotateDeg, project.aspectRatio, project.cropBox, project.exportSettings.resolution]);

  const estimatedBytes = useMemo(
    () =>
      estimateOutputFileSizeBytes(
        totalTimelineDur,
        project.exportSettings,
        targetDimensions.w,
        targetDimensions.h
      ),
    [totalTimelineDur, project.exportSettings, targetDimensions]
  );

  // Draw a single timed Text/Caption clip onto target canvas (supports P5 EvaluatedTextAnimStyle)
  const drawTextClipToCanvas = useCallback(
    (
      canvas: HTMLCanvasElement,
      tItem: NleProjectState['textClips'][number],
      cw: number,
      ch: number,
      animOverride?: EvaluatedTextAnimStyle
    ): boolean => {
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext('2d');
      if (!ctx) return false;

      ctx.clearRect(0, 0, cw, ch);
      const rawText = animOverride ? animOverride.visibleText : tItem.text;
      if (!rawText || rawText.trim().length === 0) return false;
      if (animOverride && animOverride.opacity <= 0.01) return false;

      const shortEdge = Math.min(cw, ch);
      const sizeFactor =
        tItem.fontSize === 'sm'
          ? 0.038
          : tItem.fontSize === 'lg'
            ? 0.072
            : tItem.fontSize === 'xl'
              ? 0.092
              : 0.054;
      const fontPx = Math.max(18, Math.round(shortEdge * sizeFactor));
      const captionFont = resolveCaptionFont(tItem.fontFamily);
      ctx.font = `${captionFont.weight} ${fontPx}px ${captionFont.id}`;
      if (captionFont.tracking) {
        ctx.letterSpacing = `${(captionFont.tracking * fontPx).toFixed(2)}px`;
      }
      const displayText = captionFont.uppercase ? rawText.toUpperCase() : rawText;
      ctx.textAlign = tItem.align;
      ctx.textBaseline = 'middle';

      // Auto-wrap long lines so captions never clip off the left/right edges
      const maxLinePx = Math.max(160, cw * 0.86);
      const rawLines = displayText.trim().split('\n');
      const lines: string[] = [];
      for (const rl of rawLines) {
        const words = rl.trim().split(/\s+/).filter(Boolean);
        if (words.length === 0) continue;
        let cur = '';
        for (const w of words) {
          const test = cur ? `${cur} ${w}` : w;
          if (ctx.measureText(test).width <= maxLinePx || !cur) {
            cur = test;
          } else {
            lines.push(cur);
            cur = w;
          }
        }
        if (cur) lines.push(cur);
        if (lines.length >= 4) break;
      }
      const clampedLines = lines.slice(0, 4);
      if (clampedLines.length === 0) return false;

      const lineHeight = Math.round(fontPx * 1.26);
      const blockH = clampedLines.length * lineHeight;
      let maxW = 0;
      for (const l of clampedLines) {
        const m = ctx.measureText(l).width;
        if (m > maxW) maxW = m;
      }

      const hasMotionTrack = Boolean(tItem.motionKeyframes && tItem.motionKeyframes.length > 0);
      const hasCustomPos =
        hasMotionTrack ||
        (typeof tItem.customPosX === 'number' && typeof tItem.customPosY === 'number');
      if (hasCustomPos) {
        ctx.textAlign = 'center';
      }

      const centerY = hasMotionTrack
        ? ch * 0.5
        : hasCustomPos
          ? ch * (tItem.customPosY as number)
          : tItem.posY === 'top'
            ? Math.max(blockH / 2 + fontPx, ch * 0.14)
            : tItem.posY === 'center'
              ? ch * 0.5
              : Math.min(ch - blockH / 2 - fontPx, ch * 0.85);
      const anchorX = hasMotionTrack
        ? cw * 0.5
        : hasCustomPos
          ? cw * (tItem.customPosX as number)
          : tItem.align === 'left'
            ? cw * 0.1
            : tItem.align === 'right'
              ? cw * 0.9
              : cw * 0.5;

      ctx.save();
      if (animOverride) {
        ctx.globalAlpha = Math.max(0, Math.min(1, animOverride.opacity));
        const dxPx = (animOverride.translateX / 100) * Math.max(maxW, fontPx * 3);
        const dyPx = (animOverride.translateY / 100) * Math.max(blockH, fontPx * 1.5);
        ctx.translate(anchorX + dxPx, centerY + dyPx);
        if (Math.abs(animOverride.rotateDeg) > 0.05) {
          ctx.rotate((animOverride.rotateDeg * Math.PI) / 180);
        }
        if (
          Math.abs(animOverride.scaleX - 1) > 0.002 ||
          Math.abs(animOverride.scaleY - 1) > 0.002
        ) {
          ctx.scale(animOverride.scaleX, animOverride.scaleY);
        }
        if (animOverride.blurPx > 0.2) {
          ctx.filter = `blur(${animOverride.blurPx.toFixed(1)}px)`;
        }
        ctx.translate(-anchorX, -centerY);
      }

      if (tItem.bgEnabled) {
        const padX = Math.round(fontPx * 0.7);
        const padY = Math.round(fontPx * 0.42);
        const boxW = Math.min(cw - 24, maxW + padX * 2);
        const boxH = blockH + padY * 2;
        const boxX = hasCustomPos
          ? anchorX - boxW / 2
          : tItem.align === 'left'
            ? anchorX - padX
            : tItem.align === 'right'
              ? anchorX - boxW + padX
              : (cw - boxW) / 2;
        const boxY = centerY - boxH / 2;
        ctx.fillStyle = tItem.bgColor || 'rgba(16, 17, 20, 0.78)';
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, boxW, boxH, Math.round(fontPx * 0.4));
        ctx.fill();
      }

      clampedLines.forEach((line, idx) => {
        const ly = centerY - ((clampedLines.length - 1) * lineHeight) / 2 + idx * lineHeight;
        if (animOverride && animOverride.glowStrength > 0.05) {
          ctx.shadowColor = tItem.textColor || '#FFFFFF';
          ctx.shadowBlur = Math.max(6, Math.round(fontPx * 0.35 * animOverride.glowStrength));
          ctx.shadowOffsetY = 0;
        } else if (tItem.shadowEnabled) {
          ctx.shadowColor = 'rgba(0,0,0,0.85)';
          ctx.shadowBlur = Math.max(4, Math.round(fontPx * 0.18));
          ctx.shadowOffsetY = 2;
        }
        if (tItem.strokeWidth > 0) {
          ctx.lineWidth = Math.max(2, tItem.strokeWidth * 2);
          ctx.strokeStyle = tItem.strokeColor || '#000000';
          ctx.strokeText(line, anchorX, ly);
        }
        ctx.fillStyle = tItem.textColor || '#FFFFFF';
        ctx.fillText(line, anchorX, ly);
      });
      ctx.restore();
      return true;
    },
    []
  );

  // Render a tight-cropped PNG bounding box for massive FFmpeg overlay speedup (~15x fewer pixels)
  const renderCroppedTextClipPng = useCallback(
    (
      tItem: NleProjectState['textClips'][number],
      cw: number,
      ch: number,
      animOverride?: EvaluatedTextAnimStyle
    ): {
      pngDataUrl: string;
      cropX: number;
      cropY: number;
      cropW: number;
      cropH: number;
      canvasW: number;
      canvasH: number;
    } | null => {
      const canvas = document.createElement('canvas');
      if (!drawTextClipToCanvas(canvas, tItem, cw, ch, animOverride)) return null;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      try {
        const imgData = ctx.getImageData(0, 0, cw, ch);
        const data = imgData.data;
        let minX = cw;
        let minY = ch;
        let maxX = -1;
        let maxY = -1;
        // 2px stride scan cuts scanning overhead 4x while guaranteeing tight bounding box within 8px pad
        for (let y = 0; y < ch; y += 2) {
          const rowOff = y * cw * 4;
          for (let x = 0; x < cw; x += 2) {
            if (data[rowOff + x * 4 + 3] > 2) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        if (maxX < minX || maxY < minY) return null;
        const pad = 8;
        const rawX = Math.max(0, (minX - pad) & ~1);
        const rawY = Math.max(0, (minY - pad) & ~1);
        const rawRight = Math.min(cw, maxX + pad + 2);
        const rawBot = Math.min(ch, maxY + pad + 2);
        let cropW = Math.max(16, (rawRight - rawX + 1) & ~1);
        let cropH = Math.max(16, (rawBot - rawY + 1) & ~1);
        const cropX = Math.max(0, Math.min(cw - cropW, rawX));
        const cropY = Math.max(0, Math.min(ch - cropH, rawY));
        cropW = Math.min(cw - cropX, cropW) & ~1 || 16;
        cropH = Math.min(ch - cropY, cropH) & ~1 || 16;

        const cropCanvas = document.createElement('canvas');
        cropCanvas.width = cropW;
        cropCanvas.height = cropH;
        const cropCtx = cropCanvas.getContext('2d');
        if (!cropCtx) return null;
        cropCtx.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
        return {
          pngDataUrl: cropCanvas.toDataURL('image/png'),
          cropX,
          cropY,
          cropW,
          cropH,
          canvasW: cw,
          canvasH: ch,
        };
      } catch {
        try {
          return {
            pngDataUrl: canvas.toDataURL('image/png'),
            cropX: 0,
            cropY: 0,
            cropW: cw,
            cropH: ch,
            canvasW: cw,
            canvasH: ch,
          };
        } catch {
          return null;
        }
      }
    },
    [drawTextClipToCanvas]
  );

  const downsampleMotionKeyframes = useCallback(
    (
      pts: ReadonlyArray<{timeOffsetSec: number; x: number; y: number}> | undefined,
      maxPts = 24
    ): Array<{timeOffsetSec: number; x: number; y: number}> | undefined => {
      if (!pts || pts.length === 0) return undefined;
      const sorted = [...pts]
        .filter(
          (p) =>
            Number.isFinite(p.timeOffsetSec) && Number.isFinite(p.x) && Number.isFinite(p.y)
        )
        .sort((a, b) => a.timeOffsetSec - b.timeOffsetSec)
        .map((p) => ({
          timeOffsetSec: Number(Math.max(0, p.timeOffsetSec).toFixed(3)),
          x: Number(Math.max(0, Math.min(1, p.x)).toFixed(4)),
          y: Number(Math.max(0, Math.min(1, p.y)).toFixed(4)),
        }));
      if (sorted.length === 0) return undefined;
      if (sorted.length <= maxPts) return sorted;
      const out: Array<{timeOffsetSec: number; x: number; y: number}> = [];
      for (let i = 0; i < maxPts; i++) {
        const idx = Math.round((i * (sorted.length - 1)) / (maxPts - 1));
        out.push(sorted[idx]);
      }
      return out;
    },
    []
  );

  // Render ALL timed text/caption clips with exact timeline windows, tight PNGs & native FFmpeg anim priority
  const buildTimedTextOverlays = useCallback((): Array<{
    pngDataUrl: string;
    startSec: number;
    endSec: number;
    animation: string;
    animOut?: string;
    loopAnimation?: string;
    loopSpeed?: number;
    cropX?: number;
    cropY?: number;
    cropW?: number;
    cropH?: number;
    canvasW?: number;
    canvasH?: number;
    motionKeyframes?: Array<{timeOffsetSec: number; x: number; y: number}>;
    motionOriginSec?: number;
  }> => {
    const activeTexts = project.textClips
      .filter((tItem) => tItem.text.trim().length > 0 && tItem.durationSec > 0.05)
      .sort((a, b) => a.timelineStart - b.timelineStart);
    if (activeTexts.length === 0) return [];
    const cw = Math.min(1920, Math.max(320, targetDimensions.w));
    const ch = Math.min(1920, Math.max(320, targetDimensions.h));
    const list: Array<{
      pngDataUrl: string;
      startSec: number;
      endSec: number;
      animation: string;
      animOut?: string;
      loopAnimation?: string;
      loopSpeed?: number;
      cropX?: number;
      cropY?: number;
      cropW?: number;
      cropH?: number;
      canvasW?: number;
      canvasH?: number;
      motionKeyframes?: Array<{timeOffsetSec: number; x: number; y: number}>;
      motionOriginSec?: number;
    }> = [];

    const NATIVE_FFMPEG_TEXT_ANIMS = new Set([
      'none',
      'fade',
      'slide_up',
      'slide_down',
      'slide_left',
      'slide_right',
      'pop',
      'bounce',
    ]);
    const NATIVE_FFMPEG_OUT_ANIMS = new Set(['none', 'fade']);
    const NATIVE_FFMPEG_LOOP_ANIMS = new Set([
      'none',
      'pulse',
      'blink',
      'float',
      'shake',
      'wave',
      'loop_pulse',
      'loop_blink',
      'loop_float',
      'loop_shake',
      'loop_wave',
    ]);
    const MAX_GLOBAL_STEPPED_FRAMES = 24;
    let steppedFramesUsed = 0;

    const isSimpleNativeClip = (tItem: TimelineTextClip) => {
      const inAnim = tItem.animation || 'none';
      const outAnim = tItem.animOut || 'none';
      const loopAnim = tItem.loopAnimation || 'none';
      return (
        NATIVE_FFMPEG_TEXT_ANIMS.has(inAnim) &&
        NATIVE_FFMPEG_OUT_ANIMS.has(outAnim) &&
        NATIVE_FFMPEG_LOOP_ANIMS.has(loopAnim)
      );
    };

    const complexClipCount = activeTexts.reduce(
      (count, tItem) => count + (isSimpleNativeClip(tItem) ? 0 : 1),
      0
    );

    for (const tItem of activeTexts) {
      const startSec = Math.max(0, Number(tItem.timelineStart.toFixed(3)));
      const dur = Math.max(0.15, tItem.durationSec);
      const endSec = Number((startSec + dur).toFixed(3));
      const inAnim = tItem.animation || 'none';
      const outAnim = tItem.animOut || 'none';
      const loopAnim = tItem.loopAnimation || 'none';
      const hasIn = inAnim !== 'none';
      const hasOut = Boolean(outAnim && outAnim !== 'none');
      const hasLoop = Boolean(loopAnim && loopAnim !== 'none');
      const motionKfs = downsampleMotionKeyframes(tItem.motionKeyframes, 24);
      const motionFields = motionKfs
        ? {motionKeyframes: motionKfs, motionOriginSec: startSec}
        : {};

      // Native FFmpeg-supported In / Out(fade) / Loop(pulse|blink|float|shake|wave) clips emit 1 single tight-cropped PNG
      if (isSimpleNativeClip(tItem)) {
        const cropped = renderCroppedTextClipPng(tItem, cw, ch);
        if (cropped) {
          list.push({
            ...cropped,
            startSec,
            endSec,
            animation: inAnim,
            ...(hasOut ? {animOut: outAnim} : {}),
            ...(hasLoop ? {loopAnimation: loopAnim, loopSpeed: tItem.loopAnimationSpeed ?? 1} : {}),
            ...motionFields,
          });
        }
        continue;
      }

      const remainingGlobalBudget = MAX_GLOBAL_STEPPED_FRAMES - steppedFramesUsed;
      if (remainingGlobalBudget < 2) {
        const cropped = renderCroppedTextClipPng(tItem, cw, ch);
        if (cropped) {
          list.push({
            ...cropped,
            startSec,
            endSec,
            animation: NATIVE_FFMPEG_TEXT_ANIMS.has(inAnim) ? inAnim : 'none',
            ...(NATIVE_FFMPEG_OUT_ANIMS.has(outAnim) && hasOut ? {animOut: outAnim} : {}),
            ...(NATIVE_FFMPEG_LOOP_ANIMS.has(loopAnim) && hasLoop
              ? {loopAnimation: loopAnim, loopSpeed: tItem.loopAnimationSpeed ?? 1}
              : {}),
            ...motionFields,
          });
        }
        continue;
      }

      // Compute In, Middle/Loop, and Out windows
      const defaultInDur =
        tItem.animation === 'typewriter' || tItem.animation === 'karaoke'
          ? Math.min(dur * 0.85, 1.4)
          : 0.5;
      const inDur = hasIn
        ? Math.max(0.12, Math.min(dur * 0.9, tItem.animInDurationSec ?? defaultInDur))
        : 0;
      const outDur = hasOut
        ? Math.max(0.12, Math.min(dur * 0.85, tItem.animOutDurationSec ?? 0.45))
        : 0;
      const outStartLocal = Math.max(inDur, dur - outDur);

      const perClipBudget = Math.min(
        remainingGlobalBudget,
        Math.max(2, Math.floor(MAX_GLOBAL_STEPPED_FRAMES / Math.max(1, complexClipCount)))
      );

      let inSteps = hasIn && inDur > 0.04 ? Math.min(8, Math.max(4, Math.round(inDur * 9))) : 0;
      let loopSteps =
        outStartLocal > inDur + 0.02 && hasLoop
          ? Math.min(8, Math.max(4, Math.round((outStartLocal - inDur) * 5)))
          : 0;
      let outSteps =
        hasOut && dur - outStartLocal > 0.04
          ? Math.min(8, Math.max(4, Math.round((dur - outStartLocal) * 9)))
          : 0;

      const requestedSteps = inSteps + loopSteps + outSteps;
      if (requestedSteps > perClipBudget) {
        const scale = perClipBudget / requestedSteps;
        inSteps = inSteps > 0 ? Math.max(1, Math.floor(inSteps * scale)) : 0;
        loopSteps = loopSteps > 0 ? Math.max(1, Math.floor(loopSteps * scale)) : 0;
        outSteps = outSteps > 0 ? Math.max(1, Math.floor(outSteps * scale)) : 0;
        while (inSteps + loopSteps + outSteps > perClipBudget) {
          if (loopSteps >= inSteps && loopSteps >= outSteps && loopSteps > 1) {
            loopSteps--;
          } else if (inSteps >= outSteps && inSteps > 1) {
            inSteps--;
          } else if (outSteps > 1) {
            outSteps--;
          } else if (loopSteps > 0) {
            loopSteps--;
          } else if (outSteps > 0) {
            outSteps--;
          } else {
            break;
          }
        }
      }

      const emitSteppedWindow = (winStartLocal: number, winEndLocal: number, steps: number) => {
        const span = winEndLocal - winStartLocal;
        const allowedSteps = Math.min(steps, MAX_GLOBAL_STEPPED_FRAMES - steppedFramesUsed);
        if (span <= 0.02 || allowedSteps <= 0) return;
        const dt = span / allowedSteps;
        for (let i = 0; i < allowedSteps; i++) {
          const midLocal = winStartLocal + (i + 0.5) * dt;
          const fStart = Number((startSec + winStartLocal + i * dt).toFixed(3));
          const fEnd = Number((startSec + winStartLocal + (i + 1) * dt).toFixed(3));
          if (fEnd <= fStart + 0.005) continue;
          const animStyle = evaluateTextAnimation(tItem, midLocal, dur);
          const cropped = renderCroppedTextClipPng(tItem, cw, ch, animStyle);
          if (cropped) {
            list.push({...cropped, startSec: fStart, endSec: fEnd, animation: 'none', ...motionFields});
            steppedFramesUsed++;
          }
        }
      };

      if (inSteps > 0) {
        emitSteppedWindow(0, inDur, inSteps);
      }

      if (outStartLocal > inDur + 0.02) {
        if (loopSteps > 0) {
          emitSteppedWindow(inDur, outStartLocal, loopSteps);
        } else {
          const cropped = renderCroppedTextClipPng(tItem, cw, ch);
          if (cropped) {
            list.push({
              ...cropped,
              startSec: Number((startSec + inDur).toFixed(3)),
              endSec: Number((startSec + outStartLocal).toFixed(3)),
              animation: 'none',
              ...motionFields,
            });
          }
        }
      }

      if (outSteps > 0) {
        emitSteppedWindow(outStartLocal, dur, outSteps);
      }
    }
    return list;
  }, [downsampleMotionKeyframes, project.textClips, renderCroppedTextClipPng, targetDimensions]);

  // [S1-05/S1-06] Rasterize vector shapes (rect, circle, arrow + rotation) into tight RGBA PNGs for exact FFmpeg parity
  const buildVectorShapeOverlays = useCallback((): Array<{
    id: string;
    pngDataUrl: string;
    startSec: number;
    endSec: number;
    centerX: number;
    centerY: number;
    boxW: number;
    boxH: number;
    canvasW: number;
    canvasH: number;
    motionKeyframes?: Array<{timeOffsetSec: number; x: number; y: number}>;
  }> => {
    const shapes = (project.shapeClips ?? []).filter(
      (s) =>
        (s.shapeType === 'rect' || s.shapeType === 'circle' || s.shapeType === 'arrow') &&
        s.durationSec > 0.05
    );
    if (shapes.length === 0) return [];
    const cw = Math.min(1920, Math.max(320, targetDimensions.w));
    const ch = Math.min(1920, Math.max(320, targetDimensions.h));
    const out: Array<{
      id: string;
      pngDataUrl: string;
      startSec: number;
      endSec: number;
      centerX: number;
      centerY: number;
      boxW: number;
      boxH: number;
      canvasW: number;
      canvasH: number;
      motionKeyframes?: Array<{timeOffsetSec: number; x: number; y: number}>;
    }> = [];

    for (const shape of shapes) {
      const bw = Math.max(16, Math.round(shape.w * cw));
      const bh = Math.max(16, Math.round(shape.h * ch));
      const scaleFactor = Math.max(1, Math.min(cw, ch) / 480);
      const strokePx = Math.max(2, Math.round((shape.strokeWidth || 4) * scaleFactor));
      const rotDeg = Number(shape.rotation) || 0;
      const pad = strokePx * 2 + 8;
      let boxW = bw + pad * 2;
      let boxH = bh + pad * 2;
      if (Math.abs(rotDeg) > 0.5) {
        const rad = (rotDeg * Math.PI) / 180;
        const c = Math.abs(Math.cos(rad));
        const s = Math.abs(Math.sin(rad));
        boxW = Math.ceil(bw * c + bh * s) + pad * 2;
        boxH = Math.ceil(bw * s + bh * c) + pad * 2;
      }
      boxW = Math.max(16, Math.min(cw, (boxW + 1) & ~1));
      boxH = Math.max(16, Math.min(ch, (boxH + 1) & ~1));

      const canvas = document.createElement('canvas');
      canvas.width = boxW;
      canvas.height = boxH;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      ctx.save();
      ctx.globalAlpha = Math.max(0.05, Math.min(1, (shape.opacity ?? 90) / 100));
      ctx.translate(boxW / 2, boxH / 2);
      if (Math.abs(rotDeg) > 0.5) {
        ctx.rotate((rotDeg * Math.PI) / 180);
      }

      const color = shape.color || '#F43F5E';
      if (shape.shapeType === 'rect') {
        const radius = Math.min(Math.round(4 * scaleFactor), Math.floor(Math.min(bw, bh) / 4));
        ctx.beginPath();
        ctx.roundRect(-bw / 2, -bh / 2, bw, bh, radius);
        if (shape.filled) {
          ctx.fillStyle = color;
          ctx.fill();
        }
        ctx.lineWidth = strokePx;
        ctx.strokeStyle = color;
        ctx.stroke();
      } else if (shape.shapeType === 'circle') {
        ctx.beginPath();
        ctx.ellipse(0, 0, Math.max(2, bw / 2), Math.max(2, bh / 2), 0, 0, Math.PI * 2);
        if (shape.filled) {
          ctx.fillStyle = color;
          ctx.fill();
        }
        ctx.lineWidth = strokePx;
        ctx.strokeStyle = color;
        ctx.stroke();
      } else if (shape.shapeType === 'arrow') {
        // Mirror PreviewMonitor.tsx SVG arrow (viewBox 0 0 100 40)
        const sx = bw / 100;
        const sy = bh / 40;
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(2, (shape.strokeWidth || 4) * 1.4 * Math.min(sx, sy));
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-bw / 2 + 6 * sx, 0);
        ctx.lineTo(-bw / 2 + 82 * sx, 0);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-bw / 2 + 68 * sx, -bh / 2 + 8 * sy);
        ctx.lineTo(-bw / 2 + 88 * sx, 0);
        ctx.lineTo(-bw / 2 + 68 * sx, -bh / 2 + 32 * sy);
        ctx.stroke();
      }
      ctx.restore();

      try {
        const pngDataUrl = canvas.toDataURL('image/png');
        const startSec = Math.max(0, Number(shape.timelineStart.toFixed(3)));
        const endSec = Number((startSec + Math.max(0.1, shape.durationSec)).toFixed(3));
        const motionKfs = downsampleMotionKeyframes(shape.motionKeyframes, 24);
        out.push({
          id: shape.id,
          pngDataUrl,
          startSec,
          endSec,
          centerX: Number((shape.x + shape.w / 2).toFixed(4)),
          centerY: Number((shape.y + shape.h / 2).toFixed(4)),
          boxW,
          boxH,
          canvasW: cw,
          canvasH: ch,
          ...(motionKfs ? {motionKeyframes: motionKfs} : {}),
        });
      } catch {
        // Skip tainted/failed canvas
      }
    }
    return out;
  }, [downsampleMotionKeyframes, project.shapeClips, targetDimensions]);

  // Render pixel-accurate transparent-hole Mask Overlay PNG (circle / framed rect) for instant FFmpeg compositing
  const buildMaskOverlayPngDataUrl = useCallback((): string => {
    const shape = project.vfx.maskShape;
    if (shape !== 'circle' && shape !== 'rect') return '';
    const cw = Math.min(1920, Math.max(320, targetDimensions.w));
    const ch = Math.min(1920, Math.max(320, targetDimensions.h));
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, cw, ch);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    if (shape === 'circle') {
      const r = Math.min(cw, ch) * 0.42;
      ctx.arc(cw / 2, ch / 2, r, 0, Math.PI * 2);
    } else {
      const mx = cw * 0.12;
      const my = ch * 0.12;
      ctx.roundRect(mx, my, cw - mx * 2, ch - my * 2, Math.max(12, Math.round(Math.min(cw, ch) * 0.028)));
    }
    ctx.fill();
    try {
      return canvas.toDataURL('image/png');
    } catch {
      return '';
    }
  }, [project.vfx.maskShape, targetDimensions]);

  // Render High-Resolution Watermark Layer PNG (Text, Custom Logo, Morph Logo, or 3x3 Diagonal Tile)
  const buildWatermarkPngDataUrl = useCallback(async (): Promise<string> => {
    const wm = project.watermark ?? DEFAULT_WATERMARK;
    if (!trackVisibility.w1 || wm.mode === 'none') return '';
    if (wm.mode === 'text' && !wm.text.trim()) return '';
    const resolvedImgSrc =
      wm.mode === 'image'
        ? wm.imagePreset === 'morph'
          ? '/morph-mark.png'
          : wm.imageDataUrl
        : '';
    if (wm.mode === 'image' && !resolvedImgSrc) return '';

    const cw = Math.min(1920, Math.max(320, targetDimensions.w));
    const ch = Math.min(1920, Math.max(320, targetDimensions.h));
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    let loadedImg: HTMLImageElement | null = null;
    if (wm.mode === 'image' && resolvedImgSrc) {
      loadedImg = await new Promise<HTMLImageElement | null>((resolve) => {
        const img = new Image();
        let settled = false;
        const done = (value: HTMLImageElement | null) => {
          if (settled) return;
          settled = true;
          resolve(value);
        };
        img.crossOrigin = 'anonymous';
        img.onload = () => done(img);
        img.onerror = () => done(null);
        // An unreachable watermark asset must not hang the export forever.
        window.setTimeout(() => done(null), 4000);
        img.src = resolvedImgSrc;
      });
      if (!loadedImg) return '';
    }

    const shortEdge = Math.min(cw, ch);
    const wmScale = Math.min(2.5, Math.max(0.2, wm.scale || 1));
    const drawSingleStamp = (cx: number, cy: number, scaleMult: number) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(((wm.rotation || 0) * Math.PI) / 180);
      ctx.globalAlpha = Math.min(1, Math.max(0.05, wm.opacity / 100));

      if (wm.mode === 'image' && loadedImg) {
        const targetW = Math.max(24, shortEdge * 0.22 * wmScale * scaleMult);
        const aspect = loadedImg.naturalWidth / Math.max(1, loadedImg.naturalHeight);
        const targetH = targetW / Math.max(0.15, aspect);
        if (wm.shadowEnabled) {
          ctx.shadowColor = 'rgba(0,0,0,0.65)';
          ctx.shadowBlur = Math.max(4, Math.round(shortEdge * 0.015));
          ctx.shadowOffsetY = 2;
        }
        ctx.drawImage(loadedImg, -targetW / 2, -targetH / 2, targetW, targetH);
      } else {
        const fontPx = Math.max(12, Math.round(shortEdge * 0.048 * wmScale * scaleMult));
        ctx.font = `800 ${fontPx}px ${wm.fontFamily || 'Plus Jakarta Sans, system-ui, sans-serif'}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const label = wm.text.trim() || '@morph';
        const textW = ctx.measureText(label).width;

        if (wm.bgEnabled) {
          const padX = Math.round(fontPx * 0.65);
          const padY = Math.round(fontPx * 0.36);
          const boxW = Math.min(cw * 0.9, textW + padX * 2);
          const boxH = fontPx * 1.2 + padY * 2;
          ctx.fillStyle = wm.bgColor || 'rgba(10,12,18,0.68)';
          ctx.beginPath();
          ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, Math.round(fontPx * 0.35));
          ctx.fill();
        }
        if (wm.shadowEnabled) {
          ctx.shadowColor = 'rgba(0,0,0,0.8)';
          ctx.shadowBlur = Math.max(3, Math.round(fontPx * 0.16));
          ctx.shadowOffsetY = 2;
        }
        ctx.fillStyle = wm.textColor || '#FFFFFF';
        ctx.fillText(label, 0, 0);
      }
      ctx.restore();
    };

    ctx.clearRect(0, 0, cw, ch);
    if (wm.tiled) {
      const positions = [0.2, 0.5, 0.8];
      for (const py of positions) {
        for (const px of positions) {
          drawSingleStamp(cw * px, ch * py, 0.72);
        }
      }
    } else {
      drawSingleStamp(cw * wm.posX, ch * wm.posY, 1);
    }

    try {
      return canvas.toDataURL('image/png');
    } catch {
      return '';
    }
  }, [project.watermark, trackVisibility.w1, targetDimensions]);

  const buildPayload = (
    action: 'export' | 'snapshot' | 'extract_audio' | 'split',
    watermarkPngOverride?: string
  ): Record<string, string> => {
    const g = project.colorGrading;
    const vfx = project.vfx;
    const exp = project.exportSettings;
    const dsp = project.audioDsp ?? DEFAULT_AUDIO_DSP;
    const wm = project.watermark ?? DEFAULT_WATERMARK;
    const timedTextOverlays = trackVisibility.t1 ? buildTimedTextOverlays() : [];
    const maskPng = buildMaskOverlayPngDataUrl();
    const effectiveVideoClips = (
      trackVisibility.v2
        ? project.videoClips
        : project.videoClips.filter((c) => getClipTrackIndex(c) === 0)
    ).map((c) => {
      // Respect A1 vs A2 track visibility using the clip's real audio row (honoring Satır Sil compaction)
      const audioRow = getClipAudioTrackRow(c);
      if ((audioRow === 0 && !trackVisibility.a1) || (audioRow >= 1 && !trackVisibility.a2)) {
        return {...c, muted: true};
      }
      return c;
    });
    const sortedMainClips = effectiveVideoClips
      .filter((c) => !isClipPipOverlay(c))
      .sort((a, b) => a.timelineStart - b.timelineStart || getClipTrackIndex(b) - getClipTrackIndex(a));
    const firstClip = sortedMainClips[0] ?? effectiveVideoClips[0];
    const lastClip = sortedMainClips[sortedMainClips.length - 1] ?? effectiveVideoClips[effectiveVideoClips.length - 1];
    const soloAudioKeys = Object.entries(project.soloTracks || {})
      .filter(([k, v]) => v && k.startsWith('a'))
      .map(([k]) => k);
    const effectiveAudioClips = project.audioClips.map((a) => {
      const row = a.trackRow ?? 0;
      const isRowVisible = row === 0 ? trackVisibility.a1 : trackVisibility.a2;
      const soloBlocked = soloAudioKeys.length > 0 && !soloAudioKeys.includes(`a${row + 1}`);
      return !isRowVisible || soloBlocked ? {...a, muted: true} : a;
    });

    const payload: Record<string, string> = {
      action,
      startSec: String((firstClip?.sourceStart ?? 0).toFixed(3)),
      endSec: String((lastClip?.sourceEnd ?? duration).toFixed(3)),
      playheadSec: String(
        timelineToSourceTime(project.videoClips, playhead).sourceTime.toFixed(3)
      ),
      timelinePlayheadSec: String(playhead.toFixed(3)),
      splitSec: String(
        timelineToSourceTime(project.videoClips, playhead).sourceTime.toFixed(3)
      ),
      videoW: String(videoMeta.w),
      videoH: String(videoMeta.h),
      cropAspect: project.aspectRatio === 'free' ? 'orig' : project.aspectRatio,
      cropX: String(project.cropBox.x),
      cropY: String(project.cropBox.y),
      cropW: String(project.cropBox.w),
      cropH: String(project.cropBox.h),
      fitMode: project.fitMode,
      zoom: String(project.zoom),
      canvasPosX: String(project.canvasPosX ?? 0),
      canvasPosY: String(project.canvasPosY ?? 0),
      rotateMode: String(project.rotateDeg),
      flipH: project.flipH ? '1' : '0',
      flipV: project.flipV ? '1' : '0',
      colorPreset: project.colorFilter,
      brightness: String(g.brightness),
      contrast: String(g.contrast),
      saturation: String(g.saturation),
      exposure: String(g.exposure),
      highlights: String(g.highlights ?? 0),
      shadows: String(g.shadows ?? 0),
      temperature: String(g.temperature),
      tint: String(g.tint),
      sharpness: String(g.sharpness),
      vignette: String(g.vignette),
      lift: String(g.lift ?? 0),
      gamma: String(g.gamma ?? 0),
      gain: String(g.gain ?? 0),
      hslHueShift: String(g.hslHueShift ?? 0),
      hslSatBoost: String(g.hslSatBoost ?? 0),
      hslLumShift: String(g.hslLumShift ?? 0),
      curveShadow: String(g.curveShadow ?? 0),
      curveMid: String(g.curveMid ?? 0),
      curveHighlight: String(g.curveHighlight ?? 0),
      visualFx: vfx.visualFx ?? 'none',
      visualFxIntensity: String(vfx.visualFxIntensity ?? 75),
      motionBlur: String(vfx.motionBlur ?? 0),
      maskShape: vfx.maskShape ?? 'none',
      maskFeather: String(vfx.maskFeather ?? 0),
      maskInvert: vfx.maskInvert ? '1' : '0',
      stabilization: vfx.stabilization ? '1' : '0',
      chromaKeyEnabled: vfx.chromaKeyEnabled ? '1' : '0',
      chromaKeyColor: vfx.chromaKeyColor,
      chromaKeySimilarity: String(vfx.chromaKeySimilarity),
      noiseReduction:
        dsp.denoise || project.audioClips.some((a) => a.kind === 'original' && a.noiseReduction)
          ? '1'
          : '0',
      eqBass: String(dsp.eqBass),
      eqMid: String(dsp.eqMid),
      eqTreble: String(dsp.eqTreble),
      audioCompressor: dsp.compressor ? '1' : '0',
      audioLimiter: dsp.limiter ? '1' : '0',
      loudnormLufs14: dsp.loudnormLufs14 ? '1' : '0',
      speed: String(firstClip?.speed ?? 1),
      speedRamp: String(firstClip?.speedRamp ?? 'none'),
      animIn: String(firstClip?.animIn ?? 'none'),
      animInDurationSec: String(firstClip?.animInDurationSec ?? 0.6),
      animOut: String(firstClip?.animOut ?? 'none'),
      animOutDurationSec: String(firstClip?.animOutDurationSec ?? 0.6),
      animCombo: String(firstClip?.animCombo ?? 'none'),
      animComboIntensity: String(firstClip?.animComboIntensity ?? 75),
      effect: project.effectMode,
      loopCount: String(project.loopCount),
      videoFadeSec: String(firstClip?.fadeInSec ?? 0),
      videoFadeInSec: String(firstClip?.fadeInSec ?? 0),
      videoFadeOutSec: String(firstClip?.fadeOutSec ?? 0),
      mute: project.masterMuted ? '1' : '0',
      muteOriginalAudio: !trackVisibility.a1 ? '1' : '0',
      volume: String(project.masterVolume),
      audioFadeSec: String(firstClip?.fadeInSec ?? 0),
      audioFadeInSec: String(firstClip?.fadeInSec ?? 0),
      audioFadeOutSec: String(firstClip?.fadeOutSec ?? 0),
      resolution: exp.resolution,
      quality: exp.qualityCrf,
      format: exp.format,
      fps: String(exp.fps),
      codec: exp.codec,
      audioBitrate: exp.audioBitrate,
      bitrateMbps: String(exp.bitrateMbps ?? 0),
      encoderPreset: exp.encoderPreset ?? 'ultrafast',
      losslessFastCut: exp.losslessFastCut ? '1' : '0',
      useHwCodec: loadPrefs().veHardwareEncodeEnabled ? '1' : '0',
      audioDucking: project.audioDucking ? '1' : '0',
      allowVideoLayerOverlap: project.allowVideoLayerOverlap ? '1' : '0',
      clipsJson: JSON.stringify(effectiveVideoClips),
      audioClipsJson: JSON.stringify(effectiveAudioClips),
      fxClipsJson: JSON.stringify(project.fxClips ?? []),
    };
    if (project.customCubeLutText) {
      payload.customCubeLutText = project.customCubeLutText;
    }
    if (project.shapeClips && project.shapeClips.length > 0) {
      payload.shapeClipsJson = JSON.stringify(project.shapeClips);
      const vectorShapeOverlays = buildVectorShapeOverlays();
      if (vectorShapeOverlays.length > 0) {
        if (action === 'snapshot') {
          const activeShapesAtPlayhead = vectorShapeOverlays.filter(
            (ov) => playhead >= ov.startSec && playhead <= ov.endSec
          );
          if (activeShapesAtPlayhead.length > 0) {
            payload.shapeOverlayPngsJson = JSON.stringify(activeShapesAtPlayhead);
          }
        } else {
          payload.shapeOverlayPngsJson = JSON.stringify(vectorShapeOverlays);
        }
      }
    }
    if (project.inOutRange?.enabled && project.inOutRange.outSec > project.inOutRange.inSec + 0.1) {
      payload.inOutEnabled = '1';
      payload.inOutStartSec = String(project.inOutRange.inSec.toFixed(3));
      payload.inOutEndSec = String(project.inOutRange.outSec.toFixed(3));
    }
    if (timedTextOverlays.length > 0) {
      if (action === 'snapshot') {
        const activeAtPlayhead = timedTextOverlays.filter(
          (ov) => playhead >= ov.startSec && playhead <= ov.endSec
        );
        if (activeAtPlayhead.length > 0) {
          payload.textOverlaysJson = JSON.stringify(activeAtPlayhead);
          if (!activeAtPlayhead[0].cropW) {
            payload.overlayPng = activeAtPlayhead[0].pngDataUrl;
          }
        }
      } else {
        payload.textOverlaysJson = JSON.stringify(timedTextOverlays);
      }
    }
    if (maskPng) {
      payload.maskPng = maskPng;
    }
    if (watermarkPngOverride) {
      payload.watermarkPng = watermarkPngOverride;
      if (!wm.fullDuration) {
        payload.watermarkStart = String(Math.max(0, wm.startSec).toFixed(3));
        payload.watermarkEnd = String(Math.max(wm.startSec + 0.2, wm.endSec).toFixed(3));
      }
    }
    return payload;
  };

  const executeExport = async (action: 'export' | 'snapshot' | 'extract_audio' | 'split') => {
    if (isPreparingExport) return;
    setIsPreparingExport(true);
    try {
      // Captions are rasterised from <canvas>: if a bundled face has not been decoded yet the
      // canvas silently falls back to the system font and the burned-in text disagrees with the
      // preview. Wait for the font set before the first rasterise.
      const fontSet = (document as Document & {fonts?: FontFaceSet}).fonts;
      if (fontSet && typeof fontSet.ready?.then === 'function') {
        await Promise.race([fontSet.ready.catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
      }
      let wmPng = '';
      if (action === 'export' || action === 'snapshot') {
        try {
          wmPng = (await buildWatermarkPngDataUrl()) || '';
        } catch {
          // A failed watermark layer must never block the actual render.
          wmPng = '';
        }
      }
      const payload = buildPayload(action, wmPng || undefined);
      setShowExportConfirm(false);
      let exportFile: File | undefined = projectSourceFileRef.current ?? undefined;
      if (action === 'snapshot') {
        const mapped = timelineToSourceTime(project.videoClips, playhead, 0);
        const snapClip = mapped.clip ?? activeTimelineClip ?? selectedClip;
        if (snapClip) {
          const snapMediaId = getClipMediaId(snapClip);
          if (snapMediaId !== PRIMARY_MEDIA_ID) {
            const secAsset = getMediaAssetBlob(snapMediaId);
            if (secAsset?.blob) {
              exportFile =
                secAsset.blob instanceof File
                  ? secAsset.blob
                  : new File([secAsset.blob], secAsset.fileName || `${snapMediaId}.mp4`, {
                      type: secAsset.blob.type || 'video/mp4',
                    });
            }
          }
        }
        notifyStatus(tr('Kare yakalanıyor…', 'Capturing frame…'));
      }
      if (action === 'export') {
        exportedOnExitRef.current = true;
        setHasUnsavedChanges(false);
        clearCurrentRecoveryDrafts();
      }
      onExport(payload, exportFile);
    } finally {
      setIsPreparingExport(false);
    }
  };

  const hasKeyframeAtPlayhead = useMemo(() => {
    if (!selectedClip) return false;
    const rel = Math.max(0, playhead - selectedClip.timelineStart);
    return selectedClip.keyframes.some((kf) => Math.abs(kf.timeOffsetSec - rel) <= 0.15);
  }, [selectedClip, playhead]);

  const handleQuickToggleKeyframe = () => {
    if (!selectedClip) return;
    const rel = Math.max(0, Number((playhead - selectedClip.timelineStart).toFixed(2)));
    const existing = selectedClip.keyframes.find((kf) => Math.abs(kf.timeOffsetSec - rel) <= 0.15);
    if (existing) {
      commitProject((prev) => ({
        ...prev,
        videoClips: prev.videoClips.map((c) =>
          c.id === selectedClip.id
            ? {...c, keyframes: c.keyframes.filter((k) => k.id !== existing.id)}
            : c
        ),
      }));
      notifyStatus(
        tr(
          `${rel.toFixed(1)}s konumundaki Keyframe kaldırıldı.`,
          `Removed keyframe at ${rel.toFixed(1)}s.`
        )
      );
      return;
    }
    commitProject((prev) => ({
      ...prev,
      videoClips: prev.videoClips.map((c) =>
        c.id === selectedClip.id
          ? {
              ...c,
              keyframes: [
                ...c.keyframes,
                {
                  id: `kf-${Date.now().toString(36)}`,
                  timeOffsetSec: rel,
                  zoom: project.zoom,
                  opacity: c.opacity,
                  posX: kfPosX,
                  posY: kfPosY,
                  rotation: kfRotation,
                  easing: kfEasing,
                },
              ],
            }
          : c
      ),
    }));
    notifyStatus(
      tr(
        `${rel.toFixed(1)}s konumuna Keyframe (◆) eklendi.`,
        `Added Keyframe (◆) at ${rel.toFixed(1)}s.`
      )
    );
  };

  const activeTabTitle: Record<VideoEditorTab, string> = {
    trim: tr('Klip & Geçişler', 'Clip & Transitions'),
    audio: tr('Ses Stüdyosu', 'Audio Studio'),
    transform: tr('Kadraj & Dönüştür', 'Crop & Transform'),
    color: tr('Renk, RGB Scope & LUT', 'Color, RGB Scope & LUT'),
    text: tr('Metin & Altyazılar', 'Text & Subtitles'),
    watermark: tr('Filigran & Marka', 'Watermark & Brand'),
    fx: tr('Stil & FX Stüdyosu', 'Style & FX Studio'),
    speed: tr('Hız, Maske & Keyframe', 'Speed, Mask & Keyframes'),
    export: tr('Dışa Aktarma Ayarları', 'Export Settings'),
  };

  // ============================================================================
  // RENDER: TOOL INSPECTOR CONTENT (CLEAN, SPACIOUS, ZERO IN/OUT CLUTTER)
  // ============================================================================
  const renderInspectorPanel = () => {
    const resIdx = Math.max(
      0,
      EXPORT_RESOLUTION_STEPS.findIndex((r) => r.id === project.exportSettings.resolution)
    );
    const qualIdx = Math.max(
      0,
      EXPORT_QUALITY_STEPS.findIndex((q) => q.id === project.exportSettings.qualityCrf)
    );
    const audioBitIdx = Math.max(
      0,
      EXPORT_AUDIO_BITRATES.indexOf(project.exportSettings.audioBitrate)
    );

    return (
      <div
        className={`flex min-h-0 flex-1 flex-col overflow-hidden bg-[#0D0D10] ${
          isPortraitMode
            ? 'border-t border-white/[0.1] shadow-[0_-10px_30px_rgba(0,0,0,0.65)]'
            : ''
        }`}
      >
        {/* Sleek Top Grab Handle Bar in Portrait Mode: drag down to reveal Timeline Layers behind panel */}
        {isPortraitMode && !isExpandedWheelMode && (
          <div
            onPointerDown={startInspectorResize}
            onDoubleClick={cycleInspectorHeight}
            title={
              expVeUnlimitedPanelTop
                ? tr(
                    'Katmanları görmek için aşağı, paneli büyütmek için yukarı çekin',
                    'Drag down to reveal timeline layers, drag up to expand panel'
                  )
                : tr(
                    'Katmanları görmek için aşağı çekin, kapatmak için tamamen aşağı sürükleyin',
                    'Drag down to reveal timeline layers behind panel, drag further to close'
                  )
            }
            className={`group relative z-20 flex h-4 shrink-0 cursor-ns-resize touch-none select-none items-center justify-center border-b border-white/[0.06] transition-colors duration-150 after:absolute after:-top-3 after:-bottom-2 after:inset-x-4 after:content-[''] ${
              inspectorDismissArmed
                ? 'bg-[#F43F5E]/15'
                : isResizingInspector
                  ? 'bg-white/[0.05]'
                  : 'bg-[#121216] hover:bg-white/[0.04]'
            }`}
          >
            <span
              className={`h-[2.5px] rounded-full transition-all duration-150 ${
                inspectorDismissArmed
                  ? 'w-12 bg-[#F43F5E] shadow-[0_0_8px_rgba(244,63,94,0.6)]'
                  : isResizingInspector
                    ? 'w-11 bg-[#FB7185]'
                    : 'w-8 bg-[#FB7185]/45 group-hover:w-10 group-hover:bg-[#FB7185]'
              }`}
            />
          </div>
        )}

        {/* Clean Contextual Drawer Header (also draggable down on portrait blank area) */}
        <div
          onPointerDown={
            isPortraitMode && !isExpandedWheelMode
              ? (e) => {
                  const target = e.target as HTMLElement | null;
                  if (target?.closest('button, input, select, a')) return;
                  startInspectorResize(e);
                }
              : undefined
          }
          className={`flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.07] bg-[#121216] ${
            isPortraitMode && !isExpandedWheelMode ? 'cursor-ns-resize touch-none' : ''
          } ${isCompactLandscape ? 'h-7 px-2' : 'h-9 px-2.5 sm:px-3'}`}
        >
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-xs font-bold tracking-tight text-white">
              {activeTabTitle[activeTab]}
            </span>
            {selectedClip && (activeTab === 'trim' || activeTab === 'fx' || activeTab === 'speed') && (
              <span className="font-mono-num hidden shrink-0 text-[10px] font-medium text-white/45 min-[380px]:inline">
                {selectedClip.label} · {selectedClip.speed}×
              </span>
            )}
          </div>
          {isPortraitMode && (
            <div className="flex shrink-0 items-center gap-1.5">
              {!isExpandedWheelMode && (
                <button
                  type="button"
                  onClick={() => setIsInspectorOpen(false)}
                  className="relative flex h-[26px] items-center gap-1 rounded-md border border-white/[0.11] bg-white/[0.04] px-2 text-[10px] font-semibold leading-none text-white/80 transition-colors hover:bg-white/[0.1] hover:text-white active:scale-[0.97] after:absolute after:-inset-y-2 after:-inset-x-0.5 after:content-['']"
                >
                  <SlidersHorizontal className="h-2.5 w-2.5 shrink-0 text-[#38BDF8]" />
                  <span className="whitespace-nowrap break-normal">{tr('Katmanlar', 'Tracks')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsInspectorOpen(false)}
                className="relative flex h-[26px] items-center gap-1 rounded-md border border-[#FB7185]/40 bg-[#FB7185]/12 px-2.5 text-[10px] font-bold leading-none text-[#FB7185] transition-colors hover:bg-[#FB7185]/20 active:scale-[0.97] after:absolute after:-inset-y-2 after:-inset-x-0.5 after:content-['']"
              >
                <Check className="h-2.5 w-2.5 shrink-0" />
                <span className="whitespace-nowrap break-normal">{tr('Tamam', 'Done')}</span>
              </button>
            </div>
          )}
        </div>

        {/* PINNED MINI TIMELINE BAR INSIDE STİL & FX (Diğer 7 / 8 / 9) */}
        {activeTab === 'fx' &&
          (expFxMiniTimelineBar || expFxRangePainter || Boolean(styleFxCardDrag)) && (() => {
            const activeFxForPaintId =
              (selectedFxClipId
                ? (project.fxClips ?? []).find((f) => f.id === selectedFxClipId)?.effectId
                : null) || lastPickedFxForPaint;
            const paintMeta = VISUAL_FX_PRESETS.find((p) => p.id === activeFxForPaintId);
            const paintFxLabel = paintMeta
              ? isTr
                ? paintMeta.labelTr
                : paintMeta.labelEn
              : null;
            return (
              <StyleFxMiniTimeline
                isTr={isTr}
                totalDuration={totalTimelineDur}
                playhead={playhead}
                isPlaying={isPlaying}
                onTogglePlay={togglePlay}
                thumbnails={thumbnails}
                videoClips={project.videoClips}
                fxClips={project.fxClips ?? []}
                selectedClipId={selectedClipId}
                selectedFxClipId={selectedFxClipId}
                paintEnabled={expFxRangePainter}
                paintActive={styleFxPaintActive}
                onTogglePaintActive={() => setStyleFxPaintActive((p) => !p)}
                activePaintFxLabel={paintFxLabel}
                activePaintFxAccent={paintMeta?.accent ?? null}
                dragPayload={styleFxCardDrag?.payload ?? null}
                dragHoverTimeSec={styleFxCardDrag?.hoverTimeSec ?? null}
                dragHoverClipId={styleFxCardDrag?.hoverClipId ?? null}
                dragSnapped={Boolean(styleFxCardDrag?.snapped)}
                railRef={miniTimelineRailRef}
                onSeek={(sec) => seekTimelineTo(sec)}
                onSelectVideoClip={(id) => {
                  setSelectedClipId(id);
                  setSelectedLayerType('video');
                }}
                onSelectFxClip={(id) => setSelectedFxClipId(id)}
                onMoveFxClip={handleMiniTimelineMoveFx}
                onTrimFxClip={handleMiniTimelineTrimFx}
                onDuplicateFxClip={handleDuplicateFxClip}
                onFitFxClipToSelected={handleMiniTimelineFitFxToSelected}
                onDeleteFxClip={handleDeleteFxClip}
                onPaintRangeComplete={handleMiniTimelinePaintRange}
              />
            );
          })()}

        <div
          className={`morph-nle-scroll min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain ${
            isCompactLandscape
              ? 'p-2 pb-[max(1.25rem,calc(var(--morph-safe-bottom,0px)+1rem))]'
              : 'p-3 pb-[max(1.75rem,calc(var(--morph-safe-bottom,0px)+1.25rem))]'
          }`}
        >
        {/* UNIFIED STİL & FX TAP-TO-EXPAND ICON TAB BAR (Efektler | Animasyon | Renk | Filigran) */}
        {activeTab === 'fx' && (() => {
          const hasFxActive =
            (project.vfx.visualFx ?? 'none') !== 'none' ||
            (project.fxClips?.length ?? 0) > 0;
          const hasAnimActive = Boolean(
            (selectedClip &&
              ((selectedClip.animIn && selectedClip.animIn !== 'none') ||
                (selectedClip.animOut && selectedClip.animOut !== 'none') ||
                (selectedClip.animCombo && selectedClip.animCombo !== 'none'))) ||
              (selectedTextClip &&
                ((selectedTextClip.animation && selectedTextClip.animation !== 'none') ||
                  (selectedTextClip.animOut && selectedTextClip.animOut !== 'none') ||
                  (selectedTextClip.loopAnimation && selectedTextClip.loopAnimation !== 'none')))
          );
          const hasColorActive =
            project.colorFilter !== 'orig' ||
            activeCustomPresetId !== null ||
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

          const styleFxTabItems: MorphTabItem<StyleFxSubTab>[] = [
            {
              id: 'effects',
              label: tr('Efektler', 'Effects'),
              Icon: Sparkles,
              dotColor: hasFxActive ? '#F43F5E' : undefined,
            },
            {
              id: 'animation',
              label: tr('Animasyon', 'Animation'),
              Icon: Wand2,
              dotColor: hasAnimActive ? '#38BDF8' : undefined,
            },
            {
              id: 'color',
              label: tr('Renk', 'Color'),
              Icon: Palette,
              dotColor: hasColorActive ? '#A78BFA' : undefined,
            },
            {
              id: 'watermark',
              label: tr('Filigran', 'Watermark'),
              Icon: Stamp,
              dotColor: hasActiveWatermark ? '#34D399' : undefined,
            },
          ];

          return (
            <div className="mb-3 space-y-2">
              <MorphTabBar
                items={styleFxTabItems}
                activeId={fxPanelSection}
                onChange={(nextSub) => setFxPanelSection(nextSub)}
                ariaLabel={tr('Stil ve FX bölümleri', 'Style and FX sections')}
                dense
                expandAllOnWide
                fullWidthOnDesktop
                customTheme={{
                  trackBg: '#121216',
                  trackBorder: 'rgba(255,255,255,0.09)',
                  accent: '#C084FC',
                  accentGlow: 'rgba(168,85,247,0.22)',
                  muted: 'rgba(255,255,255,0.62)',
                }}
              />
              {expFxStyleRecipes && (
                <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#A855F7]/30 bg-[#120D1B]/80 px-2.5 py-2">
                  <span className="flex items-center gap-1 text-[10px] font-extrabold text-[#D8B4FE]">
                    <Wand2 className="h-3 w-3" />
                    <span>{tr('Stil Tarifleri:', 'Style Recipes:')}</span>
                  </span>
                  {(
                    [
                      {
                        id: 'cinema_night',
                        labelTr: 'Sinematik Gece',
                        labelEn: 'Cinematic Night',
                        colorFilter: 'cinema' as ColorFilterPreset,
                        fxId: 'cinema_grain' as VideoVisualFxPreset,
                        fxIntensity: 65,
                        animIn: 'fade_in' as ClipAnimInPreset,
                      },
                      {
                        id: 'dynamic_reels',
                        labelTr: 'Dinamik Reels',
                        labelEn: 'Dynamic Reels',
                        colorFilter: 'warm' as ColorFilterPreset,
                        fxId: 'zoom_pulse' as VideoVisualFxPreset,
                        fxIntensity: 55,
                        animIn: 'zoom_in' as ClipAnimInPreset,
                      },
                      {
                        id: 'retro_vhs',
                        labelTr: 'Retro VHS',
                        labelEn: 'Retro VHS',
                        colorFilter: 'vintage' as ColorFilterPreset,
                        fxId: 'vhs' as VideoVisualFxPreset,
                        fxIntensity: 70,
                        animIn: 'blur_in' as ClipAnimInPreset,
                      },
                      {
                        id: 'clean_vlog',
                        labelTr: 'Temiz Vlog',
                        labelEn: 'Clean Vlog',
                        colorFilter: 'film' as ColorFilterPreset,
                        fxId: 'vlog_fresh' as VideoVisualFxPreset,
                        fxIntensity: 55,
                        animIn: 'slide_up' as ClipAnimInPreset,
                      },
                      {
                        id: 'neon_stage',
                        labelTr: 'Neon Sahne',
                        labelEn: 'Neon Stage',
                        colorFilter: 'cold' as ColorFilterPreset,
                        fxId: 'neon_glow' as VideoVisualFxPreset,
                        fxIntensity: 75,
                        animIn: 'bounce_in' as ClipAnimInPreset,
                      },
                    ] as const
                  ).map((recipe) => (
                    <button
                      key={recipe.id}
                      type="button"
                      onClick={() => handleApplyStyleRecipe(recipe)}
                      className="min-h-[30px] shrink-0 whitespace-nowrap break-normal rounded-lg border border-white/15 bg-white/[0.05] px-2.5 text-[10.5px] font-bold text-white/90 transition-colors hover:border-[#C084FC] hover:bg-[#A855F7]/25 active:scale-95"
                    >
                      {tr(recipe.labelTr, recipe.labelEn)}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })()}
        {/* TAB 1: MULTI-SOURCE MEDIA BIN, V2 PIP, CLIP TRANSITIONS, OPACITY & SILENCE CUT */}
        {activeTab === 'trim' && (
          <div className="space-y-3">
            {/* Pro Slip / Roll Trim + Visual History Stack Jump */}
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--muted)]">
                  {tr('Slip / Roll & İşlem Geçmişi', 'Slip / Roll & History Stack')}
                </span>
                <span className="font-mono-num text-[10px] font-semibold text-white/50">
                  {historyIdx + 1}/{Math.max(1, history.length)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-1 rounded-lg border border-white/[0.08] bg-[#0E0E11] px-2 py-1.5">
                  <span className="text-[10.5px] font-bold text-white/75">Slip</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={!selectedClip}
                      onClick={() => handleSlipSelectedClip(-0.25)}
                      className="font-mono-num rounded-md border border-white/15 bg-white/[0.08] px-2 py-1 text-[10px] font-bold text-white transition-colors hover:border-white/30 hover:bg-white/[0.16] disabled:opacity-35"
                    >
                      -0.25s
                    </button>
                    <button
                      type="button"
                      disabled={!selectedClip}
                      onClick={() => handleSlipSelectedClip(0.25)}
                      className="font-mono-num rounded-md border border-white/15 bg-white/[0.08] px-2 py-1 text-[10px] font-bold text-white transition-colors hover:border-white/30 hover:bg-white/[0.16] disabled:opacity-35"
                    >
                      +0.25s
                    </button>
                  </div>
                </div>
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-1 rounded-lg border border-white/[0.08] bg-[#0E0E11] px-2 py-1.5">
                  <span className="text-[10.5px] font-bold text-white/75">Roll</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={!selectedClip}
                      onClick={() => handleRollSelectedClipSeam(-0.25)}
                      className="font-mono-num rounded-md border border-white/15 bg-white/[0.08] px-2 py-1 text-[10px] font-bold text-white transition-colors hover:border-white/30 hover:bg-white/[0.16] disabled:opacity-35"
                    >
                      -0.25s
                    </button>
                    <button
                      type="button"
                      disabled={!selectedClip}
                      onClick={() => handleRollSelectedClipSeam(0.25)}
                      className="font-mono-num rounded-md border border-white/15 bg-white/[0.08] px-2 py-1 text-[10px] font-bold text-white transition-colors hover:border-white/30 hover:bg-white/[0.16] disabled:opacity-35"
                    >
                      +0.25s
                    </button>
                  </div>
                </div>
              </div>
              {/* [VE-16] J-Cut / L-Cut Audio Offset without detaching audio */}
              {selectedClip && !selectedClip.isAdjustmentLayer && (
                <div className="rounded-lg border border-white/[0.08] bg-[#0E0E11] px-2.5 py-2">
                  <NleSlider
                    label={tr('J-Cut / L-Cut (Ses Kaydırma)', 'J-Cut / L-Cut (Audio Offset)')}
                    value={selectedClip.audioOffsetSec ?? 0}
                    min={-3}
                    max={3}
                    step={0.1}
                    defaultValue={0}
                    valueText={`${(selectedClip.audioOffsetSec ?? 0) > 0 ? '+' : ''}${(selectedClip.audioOffsetSec ?? 0).toFixed(1)}s`}
                    onChange={(val) =>
                      commitProject(
                        (prev) => ({
                          ...prev,
                          videoClips: prev.videoClips.map((c) =>
                            c.id === selectedClip.id ? {...c, audioOffsetSec: Number(val.toFixed(2))} : c
                          ),
                        }),
                        `jlcut:${selectedClip.id}`
                      )
                    }
                  />
                </div>
              )}
              {/* [VE-03, VE-08, VE-09, VE-15, VE-18] Pro Timeline Actions */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleAddAdjustmentLayer}
                  className="min-h-[34px] rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/12 px-2.5 py-1 text-[10.5px] font-bold text-[#38BDF8] hover:bg-[#38BDF8]/20"
                >
                  {tr('+ Ayar Katmanı', '+ Adjustment Layer')}
                </button>
                <button
                  type="button"
                  onClick={handleToggleCompoundGroup}
                  className="min-h-[34px] rounded-lg border border-amber-400/40 bg-amber-500/12 px-2.5 py-1 text-[10.5px] font-bold text-amber-300 hover:bg-amber-500/20"
                >
                  {selectedClip?.compoundGroupId
                    ? tr('Bileşik Grubu Çöz', 'Ungroup Compound')
                    : tr('Bileşik Klip Grupla', 'Compound Clip')}
                </button>
                {selectedClipIds.length > 1 && (
                  <button
                    type="button"
                    onClick={handleBulkDeleteSelectedClips}
                    className="min-h-[34px] rounded-lg border border-rose-500/45 bg-rose-500/15 px-2.5 py-1 text-[10.5px] font-bold text-rose-300 hover:bg-rose-500/25"
                  >
                    {tr(`Seçilileri Sil (${selectedClipIds.length})`, `Delete Selected (${selectedClipIds.length})`)}
                  </button>
                )}
                <button
                  type="button"
                  disabled={isDetectingScenes}
                  onClick={() => void handleDetectSceneOrBlack('scene')}
                  className="min-h-[34px] rounded-lg border border-[#A855F7]/40 bg-[#A855F7]/12 px-2.5 py-1 text-[10.5px] font-bold text-[#C084FC] hover:bg-[#A855F7]/20 disabled:opacity-50"
                >
                  {isDetectingScenes
                    ? tr('Taranıyor…', 'Scanning…')
                    : tr('Sahne Değişimi Böl', 'Auto Scene Split')}
                </button>
                <button
                  type="button"
                  disabled={isDetectingScenes}
                  onClick={() => void handleDetectSceneOrBlack('black')}
                  className="min-h-[34px] rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1 text-[10.5px] font-bold text-white/80 hover:border-white/30 disabled:opacity-50"
                >
                  {tr('Siyah Kare Böl', 'Black-Frame Split')}
                </button>
                <button
                  type="button"
                  onClick={handleAddMarkerAtPlayhead}
                  className="min-h-[34px] rounded-lg border border-[#34D399]/40 bg-[#34D399]/12 px-2.5 py-1 text-[10.5px] font-bold text-[#34D399] hover:bg-[#34D399]/20"
                >
                  {tr('+ Bölüm İşareti', '+ Chapter Marker')}
                </button>
                {(project.markers?.length ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleExportYouTubeChapters()}
                    className="min-h-[34px] rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-2.5 py-1 text-[10.5px] font-bold text-[#38BDF8] hover:bg-[#38BDF8]/20"
                  >
                    {tr('YouTube Chapters (.txt)', 'YouTube Chapters (.txt)')}
                  </button>
                )}
              </div>
              {history.length > 1 && (
                <div className="no-scrollbar flex items-center gap-1 overflow-x-auto pt-0.5">
                  {history.slice(-12).map((snap, relIdx) => {
                    const realIdx = Math.max(0, history.length - 12) + relIdx;
                    const active = realIdx === historyIdx;
                    return (
                      <button
                        key={realIdx}
                        type="button"
                        onClick={() => {
                          const nextHist = {entries: historyStateRef.current.entries, index: realIdx};
                          historyStateRef.current = nextHist;
                          lastHistoryMetaRef.current = {key: null, at: 0};
                          projectRef.current = snap;
                          setHistoryState(nextHist);
                          setProject(snap);
                          setExtraTrackRows(snap.extraTrackRows ?? {audio: 0, text: 0, pip: 0});
                          syncSelectionAfterSnapshot(snap);
                          notifyStatus(tr(`Geçmiş adım #${realIdx + 1} yüklendi.`, `Restored step #${realIdx + 1}.`));
                        }}
                        className={`font-mono-num shrink-0 rounded-md border px-2 py-1 text-[10px] font-bold transition-colors ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--accent)]'
                            : 'border-white/[0.08] bg-[#0E0E11] text-white/60 hover:text-white'
                        }`}
                      >
                        #{realIdx + 1}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Multi-Source Video Media Bin */}
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Film className="h-3.5 w-3.5 text-[#34D399]" />
                  <span className="text-xs font-extrabold text-[var(--ink)]">
                    {tr('Medya Havuzu (Çoklu Video)', 'Media Bin (Multi-Source)')}
                  </span>
                  <span className="font-mono-num rounded bg-white/[0.06] px-1.5 py-0.5 text-[9px] font-bold text-white/60">
                    {1 + (project.mediaAssets ?? []).filter((a) => !a.isPrimary && a.id !== PRIMARY_MEDIA_ID).length}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isImportingMedia}
                    onClick={() => triggerImportVideos(0)}
                    className="flex items-center gap-1 rounded-lg border border-[#34D399]/40 bg-[#34D399]/12 px-2.5 py-1 text-[11px] font-bold text-[#34D399] transition-colors hover:bg-[#34D399]/20 disabled:opacity-50"
                  >
                    <FilePlus2 className="h-3 w-3" />
                    <span>
                      {isImportingMedia ? tr('Ekleniyor…', 'Importing…') : tr('+ Video (V1)', '+ Video (V1)')}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={isImportingMedia}
                    onClick={() => triggerImportVideos(1)}
                    className="flex items-center gap-1 rounded-lg border border-[#A855F7]/40 bg-[#A855F7]/12 px-2.5 py-1 text-[11px] font-bold text-[#C084FC] transition-colors hover:bg-[#A855F7]/20 disabled:opacity-50"
                  >
                    <PictureInPicture2 className="h-3 w-3" />
                    <span>{tr('+ PiP (V2)', '+ PiP (V2)')}</span>
                  </button>
                </div>
              </div>

              <div className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
                {/* Primary Source Card */}
                <div className="flex w-[142px] shrink-0 items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--inset)] p-1.5">
                  <div className="h-9 w-12 shrink-0 overflow-hidden rounded bg-black">
                    {thumbnails[0] ? (
                      <img src={thumbnails[0]} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-white/30">
                        <Film className="h-3.5 w-3.5" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[10px] font-bold text-[var(--ink)]">
                      {project.sourceFileName || file.name}
                    </p>
                    <div className="mt-1 flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          const res = createAppendedVideoClip(
                            project.videoClips,
                            {
                              id: PRIMARY_MEDIA_ID,
                              name: project.sourceFileName || file.name,
                              durationSec: Math.max(0.5, duration),
                              width: videoMeta.w,
                              height: videoMeta.h,
                              size: file.size,
                              mime: file.file.type || 'video/mp4',
                              isPrimary: true,
                              thumbnailDataUrl: thumbnails[0],
                            },
                            0,
                            playhead,
                            project.fps
                          );
                          commitProject((prev) => ({...prev, videoClips: res.clips}));
                          setSelectedClipId(res.newClipId);
                        }}
                        className="rounded bg-[#34D399]/18 px-1.5 py-0.5 text-[9px] font-bold text-[#34D399] hover:bg-[#34D399]/30"
                      >
                        +V1
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const res = createAppendedVideoClip(
                            project.videoClips,
                            {
                              id: PRIMARY_MEDIA_ID,
                              name: project.sourceFileName || file.name,
                              durationSec: Math.max(0.5, duration),
                              width: videoMeta.w,
                              height: videoMeta.h,
                              size: file.size,
                              mime: file.file.type || 'video/mp4',
                              isPrimary: true,
                              thumbnailDataUrl: thumbnails[0],
                            },
                            1,
                            playhead,
                            project.fps
                          );
                          commitProject((prev) => ({...prev, videoClips: res.clips}));
                          setSelectedClipId(res.newClipId);
                        }}
                        className="rounded bg-[#A855F7]/20 px-1.5 py-0.5 text-[9px] font-bold text-[#C084FC] hover:bg-[#A855F7]/30"
                      >
                        +PiP
                      </button>
                    </div>
                  </div>
                </div>

                {/* Imported Secondary Media Cards */}
                {(project.mediaAssets ?? [])
                  .filter((asset) => !asset.isPrimary && asset.id !== PRIMARY_MEDIA_ID)
                  .map((asset) => (
                  <div
                    key={asset.id}
                    className="flex w-[148px] shrink-0 items-center gap-2 rounded-lg border border-[#34D399]/30 bg-[var(--inset)] p-1.5"
                  >
                    <div className="h-9 w-12 shrink-0 overflow-hidden rounded bg-black">
                      {asset.thumbnailDataUrl ? (
                        <img src={asset.thumbnailDataUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[#34D399]/60">
                          <Film className="h-3.5 w-3.5" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[10px] font-bold text-[var(--ink)]">
                        {asset.name}
                      </p>
                      <div className="mt-1 flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            const res = createAppendedVideoClip(
                              project.videoClips,
                              asset,
                              0,
                              playhead,
                              project.fps
                            );
                            commitProject((prev) => ({...prev, videoClips: res.clips}));
                            setSelectedClipId(res.newClipId);
                          }}
                          className="rounded bg-[#34D399]/18 px-1.5 py-0.5 text-[9px] font-bold text-[#34D399] hover:bg-[#34D399]/30"
                        >
                          +V1
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const res = createAppendedVideoClip(
                              project.videoClips,
                              asset,
                              1,
                              playhead,
                              project.fps
                            );
                            commitProject((prev) => ({...prev, videoClips: res.clips}));
                            setSelectedClipId(res.newClipId);
                          }}
                          className="rounded bg-[#A855F7]/20 px-1.5 py-0.5 text-[9px] font-bold text-[#C084FC] hover:bg-[#A855F7]/30"
                        >
                          +PiP
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {selectedClip && (
              <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 space-y-3">
                {/* Clip Transition Picker WITH VISUAL PREVIEW CARDS */}
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="min-w-0 whitespace-nowrap text-[11px] font-bold text-[var(--muted)]">
                      {tr('Klip Giriş Geçişi (xfade)', 'Clip In Transition (xfade)')}
                    </span>
                    <span className="font-mono-num shrink-0 whitespace-nowrap text-[10px] font-bold text-[var(--accent)]">
                      {selectedClip.transitionDurationSec.toFixed(1)}s
                    </span>
                  </div>
                  <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
                    {TRANSITION_OPTIONS.map((trOpt) => {
                      const active = selectedClip.transitionIn === trOpt.id;
                      return (
                        <button
                          key={trOpt.id}
                          type="button"
                          onClick={() =>
                            commitProject((prev) => ({
                              ...prev,
                              videoClips: prev.videoClips.map((c) =>
                                c.id === selectedClip.id ? {...c, transitionIn: trOpt.id} : c
                              ),
                            }))
                          }
                          className={`group flex w-[68px] shrink-0 flex-col overflow-hidden rounded-xl border transition-all ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--accent)]/15 ring-1 ring-[var(--accent)]'
                              : 'border-[var(--line)] bg-[var(--inset)] hover:border-[var(--accent)]/50'
                          }`}
                        >
                          <div className="relative h-10 w-full overflow-hidden bg-black">
                            {trOpt.id === 'none' && (
                              <img
                                src={previewThumbSrc}
                                alt=""
                                className="h-full w-full object-cover opacity-55 grayscale"
                              />
                            )}
                            {trOpt.id === 'fade' && (
                              <>
                                <img
                                  src={previewThumbSrc}
                                  alt=""
                                  className="h-full w-full object-cover"
                                />
                                <div className="absolute inset-0 bg-gradient-to-r from-black via-black/45 to-transparent" />
                              </>
                            )}
                            {trOpt.id === 'dissolve' && (
                              <>
                                <img
                                  src={previewThumbSrc}
                                  alt=""
                                  className="h-full w-full object-cover opacity-75"
                                />
                                <img
                                  src={previewThumbSrc}
                                  alt=""
                                  style={{filter: 'hue-rotate(90deg) saturate(1.4)'}}
                                  className="absolute inset-0 h-full w-full object-cover opacity-45 mix-blend-screen"
                                />
                              </>
                            )}
                            {trOpt.id === 'slide' && (
                              <div className="flex h-full w-full">
                                <div className="h-full w-1/2 overflow-hidden border-r border-[var(--accent)]">
                                  <img
                                    src={previewThumbSrc}
                                    alt=""
                                    style={{filter: 'brightness(0.65)'}}
                                    className="h-full w-full object-cover"
                                  />
                                </div>
                                <div className="h-full w-1/2 overflow-hidden">
                                  <img
                                    src={previewThumbSrc}
                                    alt=""
                                    className="h-full w-full object-cover"
                                  />
                                </div>
                              </div>
                            )}
                            {trOpt.id === 'zoom' && (
                              <img
                                src={previewThumbSrc}
                                alt=""
                                className="h-full w-full scale-135 object-cover"
                              />
                            )}
                            {trOpt.id === 'blur' && (
                              <img
                                src={previewThumbSrc}
                                alt=""
                                className="h-full w-full scale-110 object-cover blur-[2.5px]"
                              />
                            )}
                            {trOpt.id === 'wipe' && (
                              <>
                                <img
                                  src={previewThumbSrc}
                                  alt=""
                                  style={{filter: 'grayscale(1) brightness(0.6)'}}
                                  className="h-full w-full object-cover"
                                />
                                <div
                                  style={{clipPath: 'polygon(35% 0, 100% 0, 100% 100%, 60% 100%)'}}
                                  className="absolute inset-0"
                                >
                                  <img
                                    src={previewThumbSrc}
                                    alt=""
                                    className="h-full w-full object-cover"
                                  />
                                </div>
                              </>
                            )}
                            {active && (
                              <span className="morph-accent-solid absolute right-1 top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full">
                                <Check className="h-2.5 w-2.5" />
                              </span>
                            )}
                          </div>
                          <span
                            className={`w-full truncate px-1 py-1 text-center text-[10px] font-bold ${
                              active ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
                            }`}
                          >
                            {isTr ? trOpt.labelTr : trOpt.labelEn}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Precision Transition Duration & Clip Opacity Sliders */}
                <div className="grid grid-cols-1 gap-3 border-t border-[var(--line)] pt-2.5 sm:grid-cols-2">
                  <NleSlider
                    label={tr('Geçiş Süresi', 'Transition Duration')}
                    value={selectedClip.transitionDurationSec}
                    min={0.2}
                    max={2.0}
                    step={0.1}
                    defaultValue={0.5}
                    valueText={`${selectedClip.transitionDurationSec.toFixed(1)}s`}
                    onChange={(val) =>
                      commitProject((prev) => ({
                        ...prev,
                        videoClips: prev.videoClips.map((c) =>
                          c.id === selectedClip.id ? {...c, transitionDurationSec: val} : c
                        ),
                      }))
                    }
                  />
                  <NleSlider
                    label={tr('Klip Opaklığı', 'Clip Opacity')}
                    value={selectedClip.opacity}
                    min={0}
                    max={100}
                    step={5}
                    defaultValue={100}
                    valueText={`${selectedClip.opacity}%`}
                    onChange={(val) =>
                      commitProject((prev) => ({
                        ...prev,
                        videoClips: prev.videoClips.map((c) =>
                          c.id === selectedClip.id ? {...c, opacity: val} : c
                        ),
                      }))
                    }
                  />
                </div>

                {/* Video Row Mode (Normal Full Video vs PiP Overlay) & Cross-Row Overlap Setting */}
                <div className="space-y-2.5 rounded-lg border border-white/[0.09] bg-white/[0.03] p-2.5">
                  {getClipTrackIndex(selectedClip) >= 1 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-[11px] font-bold text-white/85">
                        <span className="flex items-center gap-1.5">
                          <PictureInPicture2 className="h-3.5 w-3.5 text-[#FB7185]" />
                          {tr(
                            `V${getClipTrackIndex(selectedClip) + 1} Klip Görünüm Modu`,
                            `V${getClipTrackIndex(selectedClip) + 1} Clip Display Mode`
                          )}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleSetClipLayerMode(selectedClip.id, 'video')}
                          className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-bold transition-colors ${
                            !isClipPipOverlay(selectedClip)
                              ? 'border-[#FB7185]/60 bg-[#F43F5E]/20 text-white'
                              : 'border-white/[0.08] bg-white/[0.03] text-white/60 hover:text-white'
                          }`}
                        >
                          <Film className="h-3.5 w-3.5" />
                          <span>{tr('Normal Video', 'Normal Video')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSetClipLayerMode(selectedClip.id, 'pip')}
                          className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-bold transition-colors ${
                            isClipPipOverlay(selectedClip)
                              ? 'border-[#C084FC]/65 bg-[#A855F7]/22 text-[#E9D5FF]'
                              : 'border-white/[0.08] bg-white/[0.03] text-white/60 hover:text-white'
                          }`}
                        >
                          <PictureInPicture2 className="h-3.5 w-3.5" />
                          <span>{tr('PiP (Küçük)', 'PiP Overlay')}</span>
                        </button>
                      </div>

                      {isClipPipOverlay(selectedClip) && (
                        <div className="space-y-1.5 rounded-lg border border-[#A855F7]/35 bg-[#A855F7]/10 p-2">
                          <div className="flex items-center justify-between text-[10px] font-semibold text-[#D8B4FE]">
                            <span>{tr('PiP Pencere Boyutu', 'PiP Window Size')}</span>
                            <span className="text-white/55">
                              {tr('Konumu ekrandan sürükle', 'Drag on preview to move')}
                            </span>
                          </div>
                          <NleSlider
                            label={tr('PiP Ölçeği', 'PiP Scale')}
                            value={Math.round((selectedClip.pipRect?.w ?? DEFAULT_PIP_RECT.w) * 100)}
                            min={18}
                            max={100}
                            step={2}
                            defaultValue={36}
                            valueText={`${Math.round((selectedClip.pipRect?.w ?? DEFAULT_PIP_RECT.w) * 100)}%`}
                            onChange={(pct) => {
                              const w = Number((pct / 100).toFixed(3));
                              const h = w;
                              commitProject((prev) => ({
                                ...prev,
                                videoClips: prev.videoClips.map((c) => {
                                  if (c.id !== selectedClip.id) return c;
                                  const cur = c.pipRect ?? DEFAULT_PIP_RECT;
                                  return {
                                    ...c,
                                    pipRect: {
                                      x: Math.min(cur.x, Math.max(0, 1 - w)),
                                      y: Math.min(cur.y, Math.max(0, 1 - h)),
                                      w,
                                      h,
                                    },
                                  };
                                }),
                              }));
                            }}
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* Cross-Row Non-Overlap Protection Setting (V1..V5 Normal Videos) */}
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-white/85">
                        {tr('Alt Satır Video Çakışma Engeli', 'Prevent Cross-Row Video Overlap')}
                      </p>
                      <p className="text-[10px] leading-snug text-white/50">
                        {project.allowVideoLayerOverlap
                          ? tr(
                              'Kapalı: Alt satıra alınan normal videolar üstteki videonun üstüne zaman olarak kayabilir.',
                              'Off: Lower-row normal videos can overlap upper videos in time.'
                            )
                          : tr(
                              'Açık: Alt satıra alınan normal videolar üsttekiyle çakışmaz (PiP her zaman üst üste binebilir).',
                              'On: Lower-row normal videos stay non-overlapping (PiP can always overlap).'
                            )}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleToggleAllowVideoLayerOverlap}
                      className={`shrink-0 rounded-lg border px-2.5 py-1 text-[10px] font-extrabold transition-colors ${
                        !project.allowVideoLayerOverlap
                          ? 'border-[#34D399]/55 bg-[#10B981]/20 text-[#6EE7B7]'
                          : 'border-white/15 bg-white/[0.05] text-white/65 hover:text-white'
                      }`}
                    >
                      {!project.allowVideoLayerOverlap
                        ? tr('Engel Açık', 'Protected')
                        : tr('Üst Üste Açık', 'Allow Overlap')}
                    </button>
                  </div>
                </div>

                {/* Quick Smart Clip Actions */}
                <div className="flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-2.5">
                  <button
                    type="button"
                    onClick={handleSplitAtPlayhead}
                    className="flex items-center gap-1.5 rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/14 px-2.5 py-1.5 text-[11px] font-bold text-[#FB7185] transition-colors hover:bg-[#F43F5E]/22"
                  >
                    <Scissors className="h-3.5 w-3.5" />
                    <span>{tr('İmleçten Böl', 'Split at Playhead')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleSelectedClipLayer}
                    className="flex items-center gap-1.5 rounded-lg border border-[#A855F7]/40 bg-[#A855F7]/12 px-2.5 py-1.5 text-[11px] font-bold text-[#C084FC] transition-colors hover:bg-[#A855F7]/20"
                  >
                    <ArrowUpDown className="h-3.5 w-3.5" />
                    <span>
                      {getClipTrackIndex(selectedClip) >= 1
                        ? tr('Ana Satıra (V1) Al', 'Move to V1')
                        : tr('Alt Satıra (V2) Al', 'Move to V2')}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={isCuttingSilence}
                    onClick={() => void handleAutoCutSilence()}
                    className="flex items-center gap-1.5 rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/12 px-2.5 py-1.5 text-[11px] font-bold text-[#38BDF8] transition-colors hover:bg-[#38BDF8]/20 disabled:opacity-50"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    <span>
                      {isCuttingSilence
                        ? tr('Analiz Ediliyor…', 'Scanning…')
                        : tr('Otomatik Sessizliği Kes', 'Auto Silence Cut')}
                    </span>
                  </button>
                </div>

                {/* [VE-04] Blend Mode Selector for upper / PiP clips */}
                {!selectedClip.isAdjustmentLayer && (
                  <div className="space-y-1.5 border-t border-[var(--line)] pt-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[var(--muted)]">
                        {tr('Karışım Modu (Blend Mode)', 'Blend Mode')}
                      </span>
                      <span className="font-mono-num text-[10px] font-bold uppercase text-[var(--accent)]">
                        {selectedClip.blendMode ?? 'normal'}
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1">
                      {(
                        [
                          {id: 'normal', label: 'Normal'},
                          {id: 'screen', label: 'Screen'},
                          {id: 'multiply', label: 'Multiply'},
                          {id: 'overlay', label: 'Overlay'},
                          {id: 'add', label: 'Add'},
                        ] as {id: ClipBlendMode; label: string}[]
                      ).map((bm) => {
                        const active = (selectedClip.blendMode ?? 'normal') === bm.id;
                        return (
                          <button
                            key={bm.id}
                            type="button"
                            onClick={() =>
                              commitProject((prev) => ({
                                ...prev,
                                videoClips: prev.videoClips.map((c) =>
                                  c.id === selectedClip.id ? {...c, blendMode: bm.id} : c
                                ),
                              }))
                            }
                            className={`min-h-[34px] rounded-lg border px-1 text-[10px] font-bold transition-colors ${
                              active
                                ? 'morph-accent-solid border-transparent'
                                : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]'
                            }`}
                          >
                            {bm.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* [VE-14] Vector Shape / Arrow / Regional Blur-Box Censor Layer */}
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[var(--ink)]">
                  {tr('Şekil, Ok & Bölgesel Sansür (Blur Box)', 'Shapes, Arrows & Regional Censor')}
                </span>
                <span className="font-mono-num text-[10px] font-bold text-[var(--muted)]">
                  {(project.shapeClips || []).length}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                {(
                  [
                    {id: 'blur_box', label: tr('Bulanık Sansür', 'Blur Box')},
                    {id: 'pixelate_box', label: tr('Mozaik Sansür', 'Pixelate')},
                    {id: 'arrow', label: tr('Ok İşareti', 'Arrow')},
                    {id: 'rect', label: tr('Kutu', 'Rect')},
                    {id: 'circle', label: tr('Daire', 'Circle')},
                  ] as {id: ShapeLayerType; label: string}[]
                ).map((sh) => (
                  <button
                    key={sh.id}
                    type="button"
                    onClick={() => handleAddShapeLayer(sh.id)}
                    className="min-h-[36px] rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2 py-1 text-[10.5px] font-bold text-[var(--ink)] hover:border-[var(--accent)]"
                  >
                    + {sh.label}
                  </button>
                ))}
              </div>
              {(() => {
                const activeShape = (project.shapeClips || []).find((s) => s.id === selectedShapeId) || (project.shapeClips || [])[0];
                if (!activeShape) return null;
                return (
                  <div className="space-y-2 rounded-lg border border-white/10 bg-[#0E0E11] p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[#38BDF8]">{activeShape.label}</span>
                      <button
                        type="button"
                        onClick={() => handleDeleteShapeClip(activeShape.id)}
                        className="rounded-md border border-rose-500/40 bg-rose-500/12 px-2 py-0.5 text-[10px] font-bold text-rose-300"
                      >
                        {tr('Sil', 'Delete')}
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <NleSlider
                        label={tr('Süre', 'Duration')}
                        value={activeShape.durationSec}
                        min={0.5}
                        max={Math.max(10, totalTimelineDur)}
                        step={0.2}
                        defaultValue={3}
                        valueText={`${activeShape.durationSec.toFixed(1)}s`}
                        onChange={(val) =>
                          commitProject((prev) => ({
                            ...prev,
                            shapeClips: (prev.shapeClips || []).map((s) =>
                              s.id === activeShape.id ? {...s, durationSec: Number(val.toFixed(2))} : s
                            ),
                          }))
                        }
                      />
                      {(activeShape.shapeType === 'blur_box' || activeShape.shapeType === 'pixelate_box') ? (
                        <NleSlider
                          label={tr('Sansür Gücü', 'Blur Strength')}
                          value={activeShape.blurStrength ?? 18}
                          min={4}
                          max={40}
                          step={2}
                          defaultValue={18}
                          valueText={`${activeShape.blurStrength ?? 18}px`}
                          onChange={(val) =>
                            commitProject((prev) => ({
                              ...prev,
                              shapeClips: (prev.shapeClips || []).map((s) =>
                                s.id === activeShape.id ? {...s, blurStrength: val} : s
                              ),
                            }))
                          }
                        />
                      ) : (
                        <NleSlider
                          label={tr('Opaklık', 'Opacity')}
                          value={activeShape.opacity}
                          min={10}
                          max={100}
                          step={5}
                          defaultValue={90}
                          valueText={`${activeShape.opacity}%`}
                          onChange={(val) =>
                            commitProject((prev) => ({
                              ...prev,
                              shapeClips: (prev.shapeClips || []).map((s) =>
                                s.id === activeShape.id ? {...s, opacity: val} : s
                              ),
                            }))
                          }
                        />
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* [VE-22] Local Macro Recipes (1-tap multi-step automation) */}
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 space-y-2">
              <span className="text-xs font-extrabold text-[var(--ink)]">
                {tr('Yerel Makro Reçeteleri (Tek Dokunuş)', 'Local Macro Recipes (One-Tap)')}
              </span>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => void handleApplyMacroRecipe('reels_pack')}
                  className="flex flex-col items-start rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-2.5 py-2 text-left hover:bg-[#F43F5E]/18"
                >
                  <span className="text-[11px] font-extrabold text-white">
                    {tr('Reels Hızlı Paket', 'Reels Quick Pack')}
                  </span>
                  <span className="text-[9.5px] text-white/60">
                    {tr('Sessizlik Kes + -14 LUFS + 9:16', 'Silence Cut + -14 LUFS + 9:16')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleApplyMacroRecipe('cinema_1080')}
                  className="flex flex-col items-start rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-2.5 py-2 text-left hover:bg-[#38BDF8]/18"
                >
                  <span className="text-[11px] font-extrabold text-white">
                    {tr('Sinematik 1080p', 'Cinema 1080p')}
                  </span>
                  <span className="text-[9.5px] text-white/60">
                    {tr('Sinema LUT + Fade + 24fps HQ', 'Cinema LUT + Fade + 24fps HQ')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleApplyMacroRecipe('podcast_clean')}
                  className="flex flex-col items-start rounded-lg border border-[#34D399]/40 bg-[#34D399]/10 px-2.5 py-2 text-left hover:bg-[#34D399]/18"
                >
                  <span className="text-[11px] font-extrabold text-white">
                    {tr('Podcast Temiz Ses', 'Clean Podcast Audio')}
                  </span>
                  <span className="text-[9.5px] text-white/60">
                    {tr('Denoise + Kompresör + -14 LUFS', 'Denoise + Compressor + -14 LUFS')}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: DEDICATED AUDIO STUDIO (MIXER, VOICEOVER, MUSIC, DUCKING, DENOISE) */}
        {activeTab === 'audio' && (
          <div className="space-y-3">
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[var(--ink)]">
                  {tr('Ses Mikseri, Müzik & Seslendirme', 'Audio Mixer, Music & Voiceover')}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    ref={audioInputRef}
                    type="file"
                    accept="audio/*,.mp3,.wav,.aac,.m4a"
                    onChange={handleImportExternalAudio}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => audioInputRef.current?.click()}
                    className="flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1 text-[11px] font-bold text-[var(--ink)] hover:border-[var(--accent)]"
                  >
                    <Plus className="h-3 w-3 text-[var(--accent)]" />
                    <span>{tr('Müzik Ekle', 'Add Music')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleToggleVoiceover()}
                    className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                      isRecordingVoice
                        ? 'animate-pulse border-rose-500 bg-rose-500/25 text-rose-200'
                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--ink)] hover:border-[var(--accent)]'
                    }`}
                  >
                    <Mic className="h-3 w-3 text-rose-400" />
                    <span>
                      {isRecordingVoice
                        ? tr('Kaydı Bitir', 'Stop Rec')
                        : tr('Seslendirme', 'Voiceover')}
                    </span>
                  </button>

                  {(() => {
                    const selectedDetachedAudio =
                      selectedLayerType === 'audio' && selectedAudioId?.startsWith('aud-detached-')
                        ? project.audioClips.find((a) => a.id === selectedAudioId)
                        : undefined;
                    const canReattachNow = Boolean(
                      selectedDetachedAudio || selectedClip?.audioDetached
                    );
                    return (
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedDetachedAudio) {
                            reattachOriginalAudioClip(
                              selectedDetachedAudio.detachedFromVideoClipId,
                              selectedDetachedAudio.id
                            );
                          } else if (selectedClip?.audioDetached) {
                            reattachOriginalAudioClip(selectedClip.id);
                          } else {
                            handleDetachAudio();
                          }
                        }}
                        className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                          canReattachNow
                            ? 'border-[#34D399]/50 bg-[#10B981]/15 text-[#A7F3D0] hover:bg-[#10B981]/25'
                            : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        <Music className="h-3 w-3 text-[var(--accent-end)]" />
                        <span>
                          {canReattachNow
                            ? tr('Sesi Geri Bağla', 'Reattach')
                            : tr('Sesi Ayır', 'Detach')}
                        </span>
                      </button>
                    );
                  })()}

                  <button
                    type="button"
                    onClick={() => void executeExport('extract_audio')}
                    className="flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1 text-[11px] font-bold text-[var(--accent)] hover:border-[var(--accent)]"
                  >
                    <Download className="h-3 w-3" />
                    <span>MP3</span>
                  </button>
                </div>
              </div>

              {(() => {
                const activeExtAudio =
                  selectedLayerType === 'audio' && selectedAudioId
                    ? project.audioClips.find(
                        (a) => a.id === selectedAudioId && a.kind !== 'original'
                      ) ?? null
                    : null;
                return (
                  <div className="space-y-2">
                    {activeExtAudio && (
                      <div className="flex items-center justify-between rounded-lg border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-2.5 py-1 text-[10.5px] font-bold text-[var(--accent)]">
                        <span className="truncate">
                          {tr('Düzenlenen Ses Kartı:', 'Editing Audio Clip:')} A
                          {(activeExtAudio.trackRow ?? 1) + 1} · {activeExtAudio.label}
                        </span>
                      </div>
                    )}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <NleSlider
                        label={
                          activeExtAudio
                            ? tr('Kart Ses Seviyesi', 'Clip Volume')
                            : tr('Ses Seviyesi', 'Volume')
                        }
                        value={activeExtAudio ? activeExtAudio.volume : project.masterVolume}
                        min={0}
                        max={200}
                        step={5}
                        defaultValue={100}
                        valueText={`${activeExtAudio ? activeExtAudio.volume : project.masterVolume}%`}
                        onChange={(val) => {
                          if (activeExtAudio) {
                            commitProject((prev) => ({
                              ...prev,
                              audioClips: prev.audioClips.map((a) =>
                                a.id === activeExtAudio.id
                                  ? {...a, volume: val, muted: val === 0}
                                  : a
                              ),
                            }));
                            return;
                          }
                          commitProject((prev) => ({
                            ...prev,
                            masterVolume: val,
                            masterMuted: val === 0,
                          }));
                        }}
                      />

                      <NleSlider
                        label="Fade In"
                        value={
                          activeExtAudio
                            ? activeExtAudio.fadeInSec ?? 0
                            : selectedClip?.fadeInSec ?? 0
                        }
                        min={0}
                        max={4}
                        step={0.2}
                        defaultValue={0}
                        valueText={`${(
                          activeExtAudio
                            ? activeExtAudio.fadeInSec ?? 0
                            : selectedClip?.fadeInSec ?? 0
                        ).toFixed(1)}s`}
                        onChange={(val) => {
                          if (activeExtAudio) {
                            commitProject((prev) => ({
                              ...prev,
                              audioClips: prev.audioClips.map((a) =>
                                a.id === activeExtAudio.id ? {...a, fadeInSec: val} : a
                              ),
                            }));
                            return;
                          }
                          if (!selectedClip) return;
                          commitProject((prev) => ({
                            ...prev,
                            videoClips: prev.videoClips.map((c) =>
                              c.id === selectedClip.id ? {...c, fadeInSec: val} : c
                            ),
                          }));
                        }}
                      />

                      <NleSlider
                        label="Fade Out"
                        value={
                          activeExtAudio
                            ? activeExtAudio.fadeOutSec ?? 0
                            : selectedClip?.fadeOutSec ?? 0
                        }
                        min={0}
                        max={4}
                        step={0.2}
                        defaultValue={0}
                        valueText={`${(
                          activeExtAudio
                            ? activeExtAudio.fadeOutSec ?? 0
                            : selectedClip?.fadeOutSec ?? 0
                        ).toFixed(1)}s`}
                        onChange={(val) => {
                          if (activeExtAudio) {
                            commitProject((prev) => ({
                              ...prev,
                              audioClips: prev.audioClips.map((a) =>
                                a.id === activeExtAudio.id ? {...a, fadeOutSec: val} : a
                              ),
                            }));
                            return;
                          }
                          if (!selectedClip) return;
                          commitProject((prev) => ({
                            ...prev,
                            videoClips: prev.videoClips.map((c) =>
                              c.id === selectedClip.id ? {...c, fadeOutSec: val} : c
                            ),
                          }));
                        }}
                      />
                    </div>
                  </div>
                );
              })()}

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() =>
                    commitProject((prev) => {
                      const nextDenoise = !prev.audioDsp?.denoise;
                      return {
                        ...prev,
                        audioDsp: {
                          ...(prev.audioDsp ?? DEFAULT_AUDIO_DSP),
                          denoise: nextDenoise,
                        },
                        audioClips: prev.audioClips.map((a) => ({
                          ...a,
                          noiseReduction: nextDenoise,
                        })),
                      };
                    })
                  }
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                    project.audioDsp?.denoise || project.audioClips.some((a) => a.noiseReduction)
                      ? 'border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--accent)]'
                      : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                  }`}
                >
                  {tr('Gürültü Azaltma (Denoise)', 'Noise Reduction')}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    commitProject((prev) => ({
                      ...prev,
                      audioDucking: !prev.audioDucking,
                    }))
                  }
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                    project.audioDucking
                      ? 'border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--accent)]'
                      : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                  }`}
                >
                  {tr('Audio Ducking (Konuşmada Müziği Kıs)', 'Audio Ducking')}
                </button>

                <button
                  type="button"
                  disabled={isCuttingSilence}
                  onClick={() => void handleAutoCutSilence()}
                  className="flex items-center gap-1 rounded-lg border border-[#45C5D7]/45 bg-[#45C5D7]/12 px-2.5 py-1 text-[11px] font-bold text-[#45C5D7] transition-colors hover:bg-[#45C5D7]/20 disabled:opacity-50"
                >
                  <Wand2 className="h-3 w-3" />
                  <span>
                    {isCuttingSilence
                      ? tr('Analiz Ediliyor…', 'Scanning…')
                      : tr('Otomatik Sessizliği Kes', 'Auto Silence Cut')}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isScanningBeats}
                  onClick={async () => {
                    setIsScanningBeats(true);
                    try {
                      // [VE-07] Analyze selected imported music audio clip if selected, otherwise primary source
                      const extAudioEntry =
                        selectedLayerType === 'audio' && selectedAudioId
                          ? getAudioClipBlob(selectedAudioId)
                          : undefined;
                      const extAudioClip =
                        selectedLayerType === 'audio' && selectedAudioId
                          ? project.audioClips.find((a) => a.id === selectedAudioId)
                          : undefined;
                      const blobToScan = extAudioEntry?.blob ?? getActiveSourceFile();
                      const offsetSec = extAudioClip ? extAudioClip.timelineStart : 0;
                      const decoded = await decodeAudioBlob(blobToScan);
                      const beats = detectAudioBeats(decoded, 0.58)
                        .map((b) => Number((b + offsetSec).toFixed(2)))
                        .slice(0, 64);
                      setBeatMarkers(beats);
                      commitProject((prev) => ({
                        ...prev,
                        beatMarkers: beats,
                      }));
                      notifyStatus(
                        beats.length > 0
                          ? tr(
                              `${beats.length} ritim işareti cetvele işlendi. Atlama veya otomatik bölme kullanın.`,
                              `Detected ${beats.length} beat markers on ruler. Jump or auto-split clips.`
                            )
                          : tr('Belirgin ritim vuruşu bulunamadı.', 'No prominent beats detected.')
                      );
                    } catch {
                      notifyStatus(tr('Ses akışı ritim analizi için çözümlenemedi.', 'Could not decode audio for beat sync.'));
                    } finally {
                      setIsScanningBeats(false);
                    }
                  }}
                  className="flex items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-500/12 px-2.5 py-1 text-[11px] font-bold text-amber-400 transition-colors hover:bg-amber-500/20 disabled:opacity-50"
                >
                  <Sparkles className="h-3 w-3" />
                  <span>
                    {isScanningBeats
                      ? tr('Ritim Taranıyor…', 'Scanning Beats…')
                      : tr(
                          `Ritim İşaretleri (Beat Sync${(project.beatMarkers?.length || beatMarkers.length) ? `: ${project.beatMarkers?.length || beatMarkers.length}` : ''})`,
                          `Beat Sync${(project.beatMarkers?.length || beatMarkers.length) ? ` (${project.beatMarkers?.length || beatMarkers.length})` : ''}`
                        )}
                  </span>
                </button>

                {((project.beatMarkers?.length ?? 0) > 0 || beatMarkers.length > 0) && (
                  <button
                    type="button"
                    onClick={handleSplitAtBeats}
                    className="flex items-center gap-1 rounded-lg border border-amber-400/60 bg-amber-500/20 px-2.5 py-1 text-[11px] font-bold text-amber-200 transition-colors hover:bg-amber-500/30"
                  >
                    <Scissors className="h-3 w-3" />
                    <span>{tr('Ritimlere Göre Otomatik Böl', 'Auto-Split at Beats')}</span>
                  </button>
                )}
              </div>

              {/* [VE-11] Audio Volume Keyframe Envelope + Stereo Pan (-100% L .. +100% R) */}
              {(() => {
                const activeExtAudio =
                  selectedLayerType === 'audio' && selectedAudioId
                    ? project.audioClips.find((a) => a.id === selectedAudioId && a.kind !== 'original') ?? null
                    : null;
                const currentPan = activeExtAudio ? (activeExtAudio.pan ?? 0) : (selectedClip?.audioPan ?? 0);
                const envKfs = activeExtAudio
                  ? (activeExtAudio.volumeKeyframes || [])
                  : (selectedClip?.audioVolumeKeyframes || []);
                const currentVolVal = activeExtAudio ? activeExtAudio.volume : (selectedClip?.volume ?? 100);
                return (
                  <div className="space-y-2 rounded-lg border border-white/[0.08] bg-[#0E0E11] p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-white/85">
                        {tr('Stereo Pan & Hacim Keyframe Eğrisi', 'Stereo Pan & Volume Envelope')}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (activeExtAudio) {
                              const rel = Math.max(0, Number((playhead - activeExtAudio.timelineStart).toFixed(2)));
                              commitProject((prev) => ({
                                ...prev,
                                audioClips: prev.audioClips.map((a) =>
                                  a.id === activeExtAudio.id
                                    ? {
                                        ...a,
                                        volumeKeyframes: [
                                          ...(a.volumeKeyframes || []).filter((k) => Math.abs(k.timeOffsetSec - rel) > 0.1),
                                          {id: `vkf-${Date.now().toString(36)}`, timeOffsetSec: rel, volume: currentVolVal},
                                        ].sort((x, y) => x.timeOffsetSec - y.timeOffsetSec),
                                      }
                                    : a
                                ),
                              }));
                            } else if (selectedClip) {
                              const rel = Math.max(0, Number((playhead - selectedClip.timelineStart).toFixed(2)));
                              commitProject((prev) => ({
                                ...prev,
                                videoClips: prev.videoClips.map((c) =>
                                  c.id === selectedClip.id
                                    ? {
                                        ...c,
                                        audioVolumeKeyframes: [
                                          ...(c.audioVolumeKeyframes || []).filter((k) => Math.abs(k.timeOffsetSec - rel) > 0.1),
                                          {id: `vkf-${Date.now().toString(36)}`, timeOffsetSec: rel, volume: currentVolVal},
                                        ].sort((x, y) => x.timeOffsetSec - y.timeOffsetSec),
                                      }
                                    : c
                                ),
                              }));
                            }
                            notifyStatus(tr(`Ses hacim noktası (${currentVolVal}%) eklendi.`, `Added volume keyframe (${currentVolVal}%).`));
                          }}
                          className="rounded-md border border-[#34D399]/50 bg-[#34D399]/15 px-2 py-0.5 text-[10px] font-bold text-[#34D399]"
                        >
                          + {tr('Hacim Noktası', 'Vol Point')} ({envKfs.length})
                        </button>
                        {envKfs.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              if (activeExtAudio) {
                                commitProject((prev) => ({
                                  ...prev,
                                  audioClips: prev.audioClips.map((a) =>
                                    a.id === activeExtAudio.id ? {...a, volumeKeyframes: []} : a
                                  ),
                                }));
                              } else if (selectedClip) {
                                commitProject((prev) => ({
                                  ...prev,
                                  videoClips: prev.videoClips.map((c) =>
                                    c.id === selectedClip.id ? {...c, audioVolumeKeyframes: []} : c
                                  ),
                                }));
                              }
                            }}
                            className="rounded-md border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-[10px] font-bold text-rose-300"
                          >
                            {tr('Temizle', 'Clear')}
                          </button>
                        )}
                      </div>
                    </div>
                    <NleSlider
                      label={tr('Stereo Pan (Sol / Sağ)', 'Stereo Pan (L / R)')}
                      value={Math.round(currentPan * 100)}
                      min={-100}
                      max={100}
                      step={5}
                      defaultValue={0}
                      valueText={
                        Math.abs(currentPan) < 0.03
                          ? tr('Orta (C)', 'Center')
                          : currentPan < 0
                            ? `${Math.abs(Math.round(currentPan * 100))}% L`
                            : `${Math.round(currentPan * 100)}% R`
                      }
                      onChange={(pct) => {
                        const panVal = Number((pct / 100).toFixed(2));
                        if (activeExtAudio) {
                          commitProject((prev) => ({
                            ...prev,
                            audioClips: prev.audioClips.map((a) =>
                              a.id === activeExtAudio.id ? {...a, pan: panVal} : a
                            ),
                          }));
                        } else if (selectedClip) {
                          commitProject((prev) => ({
                            ...prev,
                            videoClips: prev.videoClips.map((c) =>
                              c.id === selectedClip.id ? {...c, audioPan: panVal} : c
                            ),
                          }));
                        }
                      }}
                    />
                  </div>
                );
              })()}

              {(project.beatMarkers?.length || beatMarkers.length) > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/5 p-2">
                  <span className="mr-1 text-[10px] font-extrabold uppercase text-amber-400">
                    {tr('Ritimler:', 'Beats:')}
                  </span>
                  {(project.beatMarkers?.length ? project.beatMarkers : beatMarkers).slice(0, 24).map((bt, idx) => (
                    <button
                      key={`${bt}_${idx}`}
                      type="button"
                      onClick={() => seekTimelineTo(bt)}
                      className="font-mono-num rounded-md border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 hover:bg-amber-500/30"
                    >
                      ♪ {bt.toFixed(1)}s
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Pro Master Audio DSP: 3-Band EQ + Compressor + Limiter (FFmpeg equalizer/acompressor/alimiter) */}
            {(() => {
              const dsp = project.audioDsp ?? DEFAULT_AUDIO_DSP;
              const updateDsp = (patch: Partial<typeof DEFAULT_AUDIO_DSP>) =>
                commitProject((prev) => ({
                  ...prev,
                  audioDsp: {
                    ...(prev.audioDsp ?? DEFAULT_AUDIO_DSP),
                    ...patch,
                  },
                }));
              return (
                <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Sliders className="h-3.5 w-3.5 text-[#34D399]" />
                      <span className="text-xs font-extrabold text-[var(--ink)]">
                        {tr('3 Bant EQ, Compressor & Limiter (DSP)', '3-Band EQ, Compressor & Limiter')}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => updateDsp({...DEFAULT_AUDIO_DSP})}
                      className="text-[11px] font-bold text-[var(--muted)] hover:text-[var(--accent)]"
                    >
                      {tr('Sıfırla', 'Reset')}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <NleSlider
                      label={tr('Bas (100 Hz)', 'Bass (100 Hz)')}
                      value={dsp.eqBass}
                      min={-12}
                      max={12}
                      step={1}
                      defaultValue={0}
                      valueText={`${dsp.eqBass > 0 ? '+' : ''}${dsp.eqBass} dB`}
                      onChange={(val) => updateDsp({eqBass: val})}
                    />
                    <NleSlider
                      label={tr('Orta / Vokal (1 kHz)', 'Mid / Vocal (1 kHz)')}
                      value={dsp.eqMid}
                      min={-12}
                      max={12}
                      step={1}
                      defaultValue={0}
                      valueText={`${dsp.eqMid > 0 ? '+' : ''}${dsp.eqMid} dB`}
                      onChange={(val) => updateDsp({eqMid: val})}
                    />
                    <NleSlider
                      label={tr('Tiz / Netlik (8 kHz)', 'Treble (8 kHz)')}
                      value={dsp.eqTreble}
                      min={-12}
                      max={12}
                      step={1}
                      defaultValue={0}
                      valueText={`${dsp.eqTreble > 0 ? '+' : ''}${dsp.eqTreble} dB`}
                      onChange={(val) => updateDsp({eqTreble: val})}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-2.5">
                    <button
                      type="button"
                      onClick={() => updateDsp({compressor: !dsp.compressor})}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                        dsp.compressor
                          ? 'border-[#34D399] bg-[#34D399]/18 text-[#34D399]'
                          : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                      }`}
                    >
                      {tr('Dinamik Compressor (Ses Dengele)', 'Dynamic Compressor')}
                    </button>
                    <button
                      type="button"
                      onClick={() => updateDsp({limiter: !dsp.limiter})}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                        dsp.limiter
                          ? 'border-[#FB923C] bg-[#FB923C]/18 text-[#FB923C]'
                          : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                      }`}
                    >
                      {tr('Master Limiter (Patlama Önle)', 'Master Limiter')}
                    </button>
                    <button
                      type="button"
                      onClick={() => updateDsp({loudnormLufs14: !dsp.loudnormLufs14})}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                        dsp.loudnormLufs14
                          ? 'border-[#38BDF8] bg-[#38BDF8]/18 text-[#38BDF8]'
                          : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                      }`}
                    >
                      {tr('-14 LUFS Yayın Dengele', '-14 LUFS Loudnorm')}
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* TAB 2: CANVAS ASPECT RATIO, CROP, ROTATE, FLIP, ZOOM, OPACITY */}
        {activeTab === 'transform' && (
          <div className="space-y-3">
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 space-y-2.5">
              <span className="text-xs font-extrabold text-[var(--ink)]">
                {tr('Video En-Boy Oranı (Aspect Ratio)', 'Canvas Aspect Ratio')}
              </span>
              <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
                {(
                  [
                    {id: 'orig', label: tr('Orijinal', 'Original'), box: 'w-4 h-3'},
                    {id: '16:9', label: '16:9', box: 'w-5 h-3'},
                    {id: '9:16', label: '9:16', box: 'w-3 h-5'},
                    {id: '1:1', label: '1:1', box: 'w-3.5 h-3.5'},
                    {id: '4:5', label: '4:5', box: 'w-3.5 h-4'},
                    {id: '3:4', label: '3:4', box: 'w-3 h-4'},
                    {id: 'free', label: tr('Özel', 'Custom'), box: 'w-4 h-4 border-dashed'},
                  ] as {id: AspectRatioPreset; label: string; box: string}[]
                ).map((a) => {
                  const active = project.aspectRatio === a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() =>
                        commitProject((prev) => ({
                          ...prev,
                          aspectRatio: a.id,
                          cropBox: {x: 0, y: 0, w: 1, h: 1},
                        }))
                      }
                      className={`flex flex-col items-center justify-center gap-1 rounded-xl border py-2 text-[10px] font-bold transition-colors ${
                        active
                          ? 'morph-accent-solid border-transparent'
                          : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:border-[var(--accent)]/50'
                      }`}
                    >
                      <span
                        className={`rounded-[3px] border-[1.5px] ${a.box} ${
                          active ? 'border-current' : 'border-[var(--muted)]'
                        }`}
                      />
                      <span>{a.label}</span>
                    </button>
                  );
                })}
              </div>

              {project.aspectRatio !== 'orig' && project.aspectRatio !== 'free' && (
                <div className="grid grid-cols-3 gap-2 pt-1">
                  {(
                    [
                      {id: 'crop', label: tr('Doldur (Kırp)', 'Crop Fill')},
                      {id: 'blur', label: tr('Bulanık Arka Plan', 'Blur BG')},
                      {id: 'pad', label: tr('Siyah Bar', 'Black Pad')},
                    ] as {id: FitFillMode; label: string}[]
                  ).map((m) => {
                    const active = project.fitMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => commitProject((prev) => ({...prev, fitMode: m.id}))}
                        className={`flex flex-col overflow-hidden rounded-xl border transition-all ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--accent)]/15 ring-1 ring-[var(--accent)]'
                            : 'border-[var(--line)] bg-[var(--inset)]'
                        }`}
                      >
                        <div className="relative flex h-11 w-full items-center justify-center overflow-hidden bg-black">
                          {m.id === 'crop' && (
                            <img
                              src={previewThumbSrc}
                              alt=""
                              className="h-full w-full object-cover"
                            />
                          )}
                          {m.id === 'blur' && (
                            <>
                              <img
                                src={previewThumbSrc}
                                alt=""
                                className="absolute inset-0 h-full w-full scale-125 object-cover opacity-55 blur-xs"
                              />
                              <img
                                src={previewThumbSrc}
                                alt=""
                                className="relative z-10 h-full w-3/5 object-cover shadow"
                              />
                            </>
                          )}
                          {m.id === 'pad' && (
                            <img
                              src={previewThumbSrc}
                              alt=""
                              className="h-full w-3/5 object-cover"
                            />
                          )}
                        </div>
                        <span
                          className={`truncate px-1 py-1 text-center text-[10px] font-bold ${
                            active ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
                          }`}
                        >
                          {m.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 space-y-3">
              {/* [VE-02] Per-clip vs Project Transform scope */}
              {selectedClip && !selectedClip.isAdjustmentLayer && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-[#0E0E11] px-2.5 py-1.5">
                  <span className="text-[10.5px] font-bold text-white/75">
                    {tr('Dönüşüm Kapsamı', 'Transform Scope')}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setTransformEditScope('project')}
                      className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                        transformEditScope === 'project'
                          ? 'border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--accent)]'
                          : 'border-white/10 text-white/60'
                      }`}
                    >
                      {tr('Tüm Proje', 'Project')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTransformEditScope('clip')}
                      className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                        transformEditScope === 'clip'
                          ? 'border-[#38BDF8] bg-[#38BDF8]/18 text-[#38BDF8]'
                          : 'border-white/10 text-white/60'
                      }`}
                    >
                      {tr('Seçili Klip', 'Selected Clip')}
                    </button>
                  </div>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <button
                  type="button"
                  onClick={() => {
                    if (transformEditScope === 'clip' && selectedClip) {
                      commitProject((prev) => ({
                        ...prev,
                        videoClips: prev.videoClips.map((c) =>
                          c.id === selectedClip.id
                            ? {...c, rotateDeg: (((c.rotateDeg ?? 0) + 90) % 360) as 0 | 90 | 180 | 270}
                            : c
                        ),
                      }));
                      return;
                    }
                    commitProject((prev) => ({
                      ...prev,
                      rotateDeg: ((prev.rotateDeg + 90) % 360) as 0 | 90 | 180 | 270,
                    }));
                  }}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--inset)] py-2 text-xs font-bold text-[var(--ink)] hover:border-[var(--accent)]"
                >
                  <RotateCw className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span>
                    {transformEditScope === 'clip' && selectedClip
                      ? `${selectedClip.rotateDeg ?? 0}°`
                      : `${project.rotateDeg}°`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (transformEditScope === 'clip' && selectedClip) {
                      commitProject((prev) => ({
                        ...prev,
                        videoClips: prev.videoClips.map((c) =>
                          c.id === selectedClip.id ? {...c, flipH: !c.flipH} : c
                        ),
                      }));
                      return;
                    }
                    commitProject((prev) => ({...prev, flipH: !prev.flipH}));
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-bold ${
                    (transformEditScope === 'clip' && selectedClip ? selectedClip.flipH : project.flipH)
                      ? 'border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--accent)]'
                      : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                  }`}
                >
                  <FlipHorizontal className="h-3.5 w-3.5" />
                  <span>{tr('Yatay Çevir', 'Flip H')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (transformEditScope === 'clip' && selectedClip) {
                      commitProject((prev) => ({
                        ...prev,
                        videoClips: prev.videoClips.map((c) =>
                          c.id === selectedClip.id ? {...c, flipV: !c.flipV} : c
                        ),
                      }));
                      return;
                    }
                    commitProject((prev) => ({...prev, flipV: !prev.flipV}));
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-bold ${
                    (transformEditScope === 'clip' && selectedClip ? selectedClip.flipV : project.flipV)
                      ? 'border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--accent)]'
                      : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                  }`}
                >
                  <FlipVertical className="h-3.5 w-3.5" />
                  <span>{tr('Dikey Çevir', 'Flip V')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowGrid((g) => !g)}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-bold ${
                    showGrid
                      ? 'border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--accent)]'
                      : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                  }`}
                >
                  <Grid className="h-3.5 w-3.5" />
                  <span>{tr('Izgara (3×3)', 'Grid (3×3)')}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <NleSlider
                  label={tr('Yakınlaştırma (Zoom)', 'Zoom')}
                  value={project.zoom}
                  min={1}
                  max={2.5}
                  step={0.05}
                  defaultValue={1}
                  valueText={`${project.zoom.toFixed(2)}×`}
                  onChange={(val) => commitProject((prev) => ({...prev, zoom: val}))}
                />

                <NleSlider
                  label={tr('Opaklık (Opacity)', 'Opacity')}
                  value={selectedClip?.opacity ?? 100}
                  min={10}
                  max={100}
                  step={5}
                  defaultValue={100}
                  valueText={`${selectedClip?.opacity ?? 100}%`}
                  onChange={(val) => {
                    if (!selectedClip) return;
                    commitProject((prev) => ({
                      ...prev,
                      videoClips: prev.videoClips.map((c) =>
                        c.id === selectedClip.id ? {...c, opacity: val} : c
                      ),
                    }));
                  }}
                />
              </div>
            </div>

            {/* Toggleable Free Positioning Mode Card */}
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-lg border ${
                      freePositionMode
                        ? 'border-[#38BDF8]/50 bg-[#38BDF8]/15 text-[#38BDF8]'
                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                    }`}
                  >
                    <Move className="h-3.5 w-3.5" />
                  </span>
                  <div>
                    <p className="text-xs font-extrabold text-[var(--ink)]">
                      {tr('Serbest Yerleşim Modu', 'Free Positioning Mode')}
                    </p>
                    <p className="text-[10px] text-[var(--muted)]">
                      {freePositionMode
                        ? tr(
                            'Açık · Video, metin ve katmanları ekrandan sürükleyin.',
                            'ON · Drag video frame, text, and overlays on canvas.'
                          )
                        : tr(
                            'Kapalı · Konum seçerken açıp serbestçe sürükleyebilirsiniz.',
                            'OFF · Toggle on to freely drag elements on canvas.'
                          )}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleToggleFreePositionMode}
                  className={`shrink-0 rounded-lg border px-3 py-1.5 text-[11px] font-extrabold transition-colors ${
                    freePositionMode
                      ? 'border-[#38BDF8] bg-[#38BDF8]/20 text-[#38BDF8]'
                      : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:border-white/20 hover:text-[var(--ink)]'
                  }`}
                >
                  {freePositionMode ? tr('Açık', 'ON') : tr('Kapalı', 'OFF')}
                </button>
              </div>

              {(Math.abs(project.canvasPosX ?? 0) > 0.2 ||
                Math.abs(project.canvasPosY ?? 0) > 0.2 ||
                freePositionMode) && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[var(--inset)] px-2.5 py-1.5">
                  <span className="font-mono-num text-[10px] font-bold text-[var(--muted)]">
                    X: {(project.canvasPosX ?? 0) > 0 ? '+' : ''}
                    {(project.canvasPosX ?? 0).toFixed(1)}% · Y:{' '}
                    {(project.canvasPosY ?? 0) > 0 ? '+' : ''}
                    {(project.canvasPosY ?? 0).toFixed(1)}%
                  </span>
                  {(Math.abs(project.canvasPosX ?? 0) > 0.2 ||
                    Math.abs(project.canvasPosY ?? 0) > 0.2) && (
                    <button
                      type="button"
                      onClick={handleResetCanvasPosition}
                      className="flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-bold text-[var(--ink)] hover:border-[#38BDF8]/50 hover:text-[#38BDF8]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>{tr('Merkeze Sıfırla', 'Center Frame')}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* STİL & FX SUB-TAB: FILTERS WITH LIVE PHOTO PREVIEWS & FINE COLOR GRADING */}
        {activeTab === 'fx' && fxPanelSection === 'color' && (
          <div className="min-w-0 space-y-3">
            <div className="min-w-0 overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
              <div className="mb-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                    <span className="truncate text-xs font-extrabold text-[var(--ink)]">
                      {tr('Sinematik Filtreler (LUT)', 'Cinematic Filters')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveCustomPresetId(null);
                      const cur = projectRef.current;
                      const g = cur.colorGrading;
                      const isAlreadyDefault =
                        cur.colorFilter === 'orig' &&
                        g.brightness === 0 &&
                        g.contrast === 0 &&
                        g.saturation === 0 &&
                        g.exposure === 0 &&
                        g.temperature === 0 &&
                        g.tint === 0 &&
                        g.highlights === 0 &&
                        g.shadows === 0 &&
                        g.sharpness === 0 &&
                        g.vignette === 0 &&
                        (g.lift ?? 0) === 0 &&
                        (g.gamma ?? 0) === 0 &&
                        (g.gain ?? 0) === 0;
                      if (isAlreadyDefault) return;
                      commitProject((prev) => ({
                        ...prev,
                        colorFilter: 'orig',
                        colorGrading: {
                          ...prev.colorGrading,
                          ...COLOR_PRESET_VALUES.orig.grading,
                          lift: 0,
                          gamma: 0,
                          gain: 0,
                        },
                      }));
                      notifyStatus(tr('Renk ayarları sıfırlandı.', 'Color adjustments reset.'));
                    }}
                    className="min-h-[34px] shrink-0 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 text-[11px] font-bold text-[var(--muted)] transition-colors hover:border-rose-400/50 hover:bg-rose-500/10 hover:text-rose-300"
                  >
                    {tr('Sıfırla', 'Reset')}
                  </button>
                </div>
                {/* [VE-02 & VE-03] Project vs Selected Clip / Adjustment Layer Color Scope */}
                {selectedClip && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-[#0E0E11] px-2.5 py-1.5">
                    <span className="text-[10.5px] font-bold text-white/75">
                      {selectedClip.isAdjustmentLayer
                        ? tr('Ayar Katmanı (V2) Derecelendirme', 'Adjustment Layer Grading')
                        : tr('Renk Kapsamı', 'Color Scope')}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setColorEditScope('project')}
                        className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                          colorEditScope === 'project'
                            ? 'border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--accent)]'
                            : 'border-white/10 text-white/60'
                        }`}
                      >
                        {tr('Tüm Proje', 'Project')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setColorEditScope('clip')}
                        className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                          colorEditScope === 'clip'
                            ? 'border-[#38BDF8] bg-[#38BDF8]/18 text-[#38BDF8]'
                            : 'border-white/10 text-white/60'
                        }`}
                      >
                        {selectedClip.isAdjustmentLayer
                          ? tr('Ayar Katmanı', 'Adj. Layer')
                          : tr('Seçili Klip', 'Selected Clip')}
                      </button>
                    </div>
                  </div>
                )}
                {/* [VE-06] Active 3D .cube LUT badge */}
                {(colorEditScope === 'clip' ? selectedClip?.customCubeLutName : project.customCubeLutName) && (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-[#45C5D7]/40 bg-[#45C5D7]/10 px-2.5 py-1 text-[10.5px] font-bold text-[#45C5D7]">
                    <span className="truncate">
                      3D LUT: {colorEditScope === 'clip' ? selectedClip?.customCubeLutName : project.customCubeLutName}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (colorEditScope === 'clip' && selectedClip) {
                          commitProject((prev) => ({
                            ...prev,
                            videoClips: prev.videoClips.map((c) =>
                              c.id === selectedClip.id
                                ? {...c, customCubeLutText: undefined, customCubeLutName: undefined}
                                : c
                            ),
                          }));
                        } else {
                          commitProject((prev) => ({
                            ...prev,
                            customCubeLutText: undefined,
                            customCubeLutName: undefined,
                          }));
                        }
                      }}
                      className="rounded px-1.5 py-0.5 text-[10px] text-rose-300 hover:bg-rose-500/15"
                    >
                      {tr('Kaldır', 'Clear')}
                    </button>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    ref={cubeLutInputRef}
                    type="file"
                    accept=".cube,text/plain"
                    onChange={(e) => void handleImportCubeLut(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => cubeLutInputRef.current?.click()}
                    className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border border-[#45C5D7]/45 bg-[#45C5D7]/12 px-2.5 py-1 text-[10.5px] font-bold text-[#45C5D7] hover:bg-[#45C5D7]/20"
                  >
                    <Upload className="h-3 w-3 shrink-0" />
                    <span className="whitespace-nowrap">.CUBE LUT</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSplitCompareEnabled((s) => !s)}
                    className={`flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-[10.5px] font-bold transition-colors ${
                      splitCompareEnabled
                        ? 'border-[#38BDF8] bg-[#38BDF8]/18 text-[#38BDF8]'
                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:border-[#38BDF8]/60 hover:text-[var(--ink)]'
                    }`}
                  >
                    <Columns2 className="h-3 w-3 shrink-0" />
                    <span className="whitespace-nowrap">{tr('Önce/Sonra', 'Split Wipe')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setFilterPreviewMode((m) => {
                        const next = m === 'sample' ? 'video' : 'sample';
                        if (next === 'video') {
                          window.setTimeout(() => captureCurrentVideoFrameThumb(), 0);
                        }
                        return next;
                      })
                    }
                    className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1 text-[10.5px] font-bold text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--ink)]"
                  >
                    <ImageIcon className="h-3 w-3 shrink-0 text-[var(--accent)]" />
                    <span className="whitespace-nowrap">
                      {filterPreviewMode === 'sample'
                        ? tr('Örnek Görsel', 'Sample Photo')
                        : tr('Video Karesi', 'Video Frame')}
                    </span>
                  </button>
                </div>
                <div className="flex w-full min-w-0 items-center gap-1.5">
                  <div className="relative min-w-0 flex-1">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
                    <input
                      type="text"
                      value={customLookNameInput}
                      onChange={(e) => setCustomLookNameInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveCustomFilterPreset();
                        }
                      }}
                      placeholder={tr('Filtre ara', 'Search filters')}
                      aria-label={tr('Filtre ara veya özel stil adı yaz', 'Search filters or name custom look')}
                      className="min-h-[36px] w-full min-w-0 rounded-lg border border-[var(--line)] bg-[var(--inset)] pl-8 pr-7 py-1 text-[11px] font-semibold text-[var(--ink)] placeholder:text-[var(--muted)]/75 focus:border-[var(--accent)] focus:outline-none"
                    />
                    {customLookNameInput && (
                      <button
                        type="button"
                        onClick={() => setCustomLookNameInput('')}
                        aria-label={tr('Aramayı temizle', 'Clear search')}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--muted)] hover:text-[var(--ink)]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveCustomFilterPreset}
                    className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border border-[#61C995]/45 bg-[#61C995]/12 px-3 py-1 text-[10.5px] font-bold text-[#61C995] hover:bg-[#61C995]/20"
                  >
                    <Save className="h-3 w-3 shrink-0" />
                    <span>{tr('Kaydet', 'Save')}</span>
                  </button>
                </div>
              </div>

              {/* Visual LUT Thumbnail Grid */}
              {(() => {
                const q = customLookNameInput.trim().toLocaleLowerCase('tr');
                const allKeys = Object.keys(COLOR_PRESET_VALUES) as ColorFilterPreset[];
                const filteredKeys = q
                  ? allKeys.filter((key) => {
                      const item = COLOR_PRESET_VALUES[key];
                      const hay = `${key} ${item.labelTr} ${item.labelEn}`.toLocaleLowerCase('tr');
                      return hay.includes(q);
                    })
                  : allKeys;
                const filteredCustomPresets = q
                  ? customColorPresets.filter((cp) =>
                      cp.name.toLocaleLowerCase('tr').includes(q)
                    )
                  : customColorPresets;

                return (
                  <>
                    {filteredKeys.length > 0 ? (
                      <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                        {filteredKeys.map((key) => {
                          const item = COLOR_PRESET_VALUES[key];
                          const active = project.colorFilter === key && !activeCustomPresetId;
                          const presetCss = buildCssFilterFromGrading(item.grading);
                          const vig = item.grading.vignette ?? 0;
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() => {
                                setActiveCustomPresetId(null);
                                commitProject((prev) => ({
                                  ...prev,
                                  colorFilter: key,
                                  colorGrading: {
                                    ...prev.colorGrading,
                                    ...item.grading,
                                  },
                                }));
                              }}
                              className={`group flex min-w-0 flex-col overflow-hidden rounded-xl border transition-all ${
                                active
                                  ? 'border-[var(--accent)] bg-[var(--accent)]/15 ring-1 ring-[var(--accent)]'
                                  : 'border-[var(--line)] bg-[var(--inset)] hover:border-[var(--accent)]/55'
                              }`}
                            >
                              <div className="relative aspect-[4/3] w-full overflow-hidden bg-black">
                                <img
                                  src={previewThumbSrc}
                                  alt={isTr ? item.labelTr : item.labelEn}
                                  style={{filter: presetCss}}
                                  className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                                  draggable={false}
                                />
                                {vig > 5 && (
                                  <div
                                    className="pointer-events-none absolute inset-0"
                                    style={{
                                      background: `radial-gradient(circle, transparent 45%, rgba(0,0,0,${(
                                        vig / 100
                                      ).toFixed(2)}) 100%)`,
                                    }}
                                  />
                                )}
                                {active && (
                                  <span className="morph-accent-solid absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full shadow">
                                    <Check className="h-2.5 w-2.5" />
                                  </span>
                                )}
                              </div>
                              <span
                                className={`w-full whitespace-nowrap break-normal px-0.5 py-1 text-center text-[9.5px] font-bold leading-tight ${
                                  active ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
                                }`}
                              >
                                {isTr ? item.labelTr : item.labelEn}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="rounded-lg border border-dashed border-[var(--line)] bg-[var(--inset)]/60 px-3 py-2.5 text-center text-[11px] font-medium text-[var(--muted)]">
                        {tr(
                          'Eşleşen filtre yok — bu adla özel stil kaydetmek için Kaydet\'e basın.',
                          'No matching filter — tap Save to store this name as a custom look.'
                        )}
                      </p>
                    )}

                    {/* Saved Custom Filters & Imported .cube LUTs */}
                    {filteredCustomPresets.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[var(--line)] pt-2">
                        {filteredCustomPresets.map((cp) => {
                          const isAct = activeCustomPresetId === cp.id;
                          return (
                            <div
                              key={cp.id}
                              className={`flex items-center rounded-lg border text-[10px] font-bold ${
                                isAct
                                  ? 'border-[#45C5D7] bg-[#45C5D7]/18 text-[#45C5D7]'
                                  : 'border-[var(--line)] bg-[var(--inset)] text-[var(--ink)]'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveCustomPresetId(cp.id);
                                  commitProject((prev) => ({
                                    ...prev,
                                    colorFilter: 'orig',
                                    colorGrading: {...cp.grading},
                                  }));
                                }}
                                className="min-h-[36px] px-2.5 py-1"
                              >
                                {cp.source === 'cube' ? 'LUT · ' : ''}
                                {cp.name}
                              </button>
                              <button
                                type="button"
                                aria-label={tr('Özel stili sil', 'Delete custom preset')}
                                onClick={() => {
                                  setCustomColorPresets(deleteCustomColorPreset(cp.id));
                                  if (activeCustomPresetId === cp.id) setActiveCustomPresetId(null);
                                }}
                                className="relative flex min-h-[36px] min-w-[36px] items-center justify-center border-l border-[var(--line)] text-sm text-[var(--muted)] hover:text-rose-400"
                              >
                                ×
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                );
              })()}
            </div>

            {/* Live RGB Histogram & Luma Scope (Color Grading Visual Reference) */}
            <RgbScopeCanvas
              videoRef={videoRef}
              cssFilter={cssFilter}
              grading={project.colorGrading}
              playhead={playhead}
              label={tr('Canlı RGB Renk Histogramı (Scope)', 'Live RGB Color Scope')}
            />

            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 space-y-3">
              {/* Pro Color Wheels / Tonal Balance: Lift / Gamma / Gain */}
              <div className="grid grid-cols-1 gap-2.5 border-b border-[var(--line)] pb-3 sm:grid-cols-3 sm:gap-3">
                {(
                  [
                    {key: 'lift', label: tr('Lift (Siyahlar)', 'Lift (Shadows)')},
                    {key: 'gamma', label: tr('Gamma (Orta Ton)', 'Gamma (Midtones)')},
                    {key: 'gain', label: tr('Gain (Parlaklık)', 'Gain (Highlights)')},
                  ] as {key: 'lift' | 'gamma' | 'gain'; label: string}[]
                ).map((wheel) => {
                  const val = project.colorGrading[wheel.key] ?? 0;
                  return (
                    <NleSlider
                      key={wheel.key}
                      label={wheel.label}
                      value={val}
                      min={-40}
                      max={40}
                      step={2}
                      defaultValue={0}
                      valueText={val > 0 ? `+${val}` : String(val)}
                      onChange={(next) =>
                        commitProject(
                          (prev) => ({
                            ...prev,
                            colorGrading: {
                              ...prev.colorGrading,
                              [wheel.key]: next,
                            },
                          }),
                          `color:${wheel.key}`
                        )
                      }
                    />
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-5">
                {(
                  [
                    {key: 'brightness', label: tr('Parlaklık', 'Brightness'), min: -40, max: 40},
                    {key: 'contrast', label: tr('Kontrast', 'Contrast'), min: -40, max: 50},
                    {key: 'saturation', label: tr('Doygunluk', 'Saturation'), min: -100, max: 80},
                    {key: 'exposure', label: tr('Pozlama', 'Exposure'), min: -40, max: 40},
                    {key: 'temperature', label: tr('Sıcaklık', 'Temperature'), min: -40, max: 40},
                    {key: 'tint', label: tr('Ton (Tint)', 'Tint'), min: -40, max: 40},
                    {key: 'highlights', label: tr('Parlak Alan', 'Highlights'), min: -40, max: 40},
                    {key: 'shadows', label: tr('Gölgeler', 'Shadows'), min: -40, max: 40},
                    {key: 'sharpness', label: tr('Keskinlik', 'Sharpness'), min: 0, max: 80},
                    {key: 'vignette', label: tr('Vinyet', 'Vignette'), min: 0, max: 80},
                  ] as {
                    key: keyof ColorGradingSettings;
                    label: string;
                    min: number;
                    max: number;
                  }[]
                ).map((ctrl) => {
                  const isClipScope = colorEditScope === 'clip' && Boolean(selectedClip);
                  const val =
                    (isClipScope
                      ? selectedClip?.colorGrading?.[ctrl.key]
                      : project.colorGrading[ctrl.key]) ?? 0;
                  return (
                    <NleSlider
                      key={ctrl.key}
                      label={ctrl.label}
                      value={val}
                      min={ctrl.min}
                      max={ctrl.max}
                      step={2}
                      defaultValue={0}
                      valueText={val > 0 ? `+${val}` : String(val)}
                      onChange={(nextVal) => {
                        if (isClipScope && selectedClip) {
                          commitProject(
                            (prev) => ({
                              ...prev,
                              videoClips: prev.videoClips.map((c) =>
                                c.id === selectedClip.id
                                  ? {
                                      ...c,
                                      colorGrading: {
                                        ...(c.colorGrading || {}),
                                        [ctrl.key]: nextVal,
                                      },
                                    }
                                  : c
                              ),
                            }),
                            `clip-color:${selectedClip.id}:${ctrl.key}`
                          );
                          return;
                        }
                        commitProject(
                          (prev) => ({
                            ...prev,
                            colorGrading: {
                              ...prev.colorGrading,
                              [ctrl.key]: nextVal,
                            },
                          }),
                          `color:${ctrl.key}`
                        );
                      }}
                    />
                  );
                })}
              </div>

              {/* [VE-06] Selective HSL & RGB Tone Curves */}
              <div className="space-y-2.5 border-t border-[var(--line)] pt-3">
                <span className="text-[11px] font-extrabold text-[var(--ink)]">
                  {tr('Seçici HSL & RGB Ton Eğrileri', 'Selective HSL & RGB Tone Curves')}
                </span>
                <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3">
                  {(
                    [
                      {key: 'hslHueShift', label: tr('HSL Renk Özü (Hue)', 'HSL Hue Shift'), min: -180, max: 180, step: 5, suffix: '°'},
                      {key: 'hslSatBoost', label: tr('HSL Doygunluk', 'HSL Saturation'), min: -100, max: 100, step: 5, suffix: '%'},
                      {key: 'hslLumShift', label: tr('HSL Parlaklık', 'HSL Luminance'), min: -50, max: 50, step: 2, suffix: ''},
                      {key: 'curveShadow', label: tr('Eğri: Gölgeler', 'Curve: Shadows'), min: -40, max: 40, step: 2, suffix: ''},
                      {key: 'curveMid', label: tr('Eğri: Orta Ton', 'Curve: Midtones'), min: -40, max: 40, step: 2, suffix: ''},
                      {key: 'curveHighlight', label: tr('Eğri: Parlaklar', 'Curve: Highlights'), min: -40, max: 40, step: 2, suffix: ''},
                    ] as {
                      key: 'hslHueShift' | 'hslSatBoost' | 'hslLumShift' | 'curveShadow' | 'curveMid' | 'curveHighlight';
                      label: string;
                      min: number;
                      max: number;
                      step: number;
                      suffix: string;
                    }[]
                  ).map((item) => {
                    const isClipScope = colorEditScope === 'clip' && Boolean(selectedClip);
                    const val =
                      (isClipScope
                        ? selectedClip?.colorGrading?.[item.key]
                        : project.colorGrading[item.key]) ?? 0;
                    return (
                      <NleSlider
                        key={item.key}
                        label={item.label}
                        value={val}
                        min={item.min}
                        max={item.max}
                        step={item.step}
                        defaultValue={0}
                        valueText={`${val > 0 ? '+' : ''}${val}${item.suffix}`}
                        onChange={(nextVal) => {
                          if (isClipScope && selectedClip) {
                            commitProject(
                              (prev) => ({
                                ...prev,
                                videoClips: prev.videoClips.map((c) =>
                                  c.id === selectedClip.id
                                    ? {...c, colorGrading: {...(c.colorGrading || {}), [item.key]: nextVal}}
                                    : c
                                ),
                              }),
                              `clip-curve:${selectedClip.id}:${item.key}`
                            );
                            return;
                          }
                          commitProject(
                            (prev) => ({
                              ...prev,
                              colorGrading: {...prev.colorGrading, [item.key]: nextVal},
                            }),
                            `curve:${item.key}`
                          );
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: TEXT & AUTO-CAPTIONS / .SRT SUBTITLE STUDIO */}
        {activeTab === 'text' && (
          <div className="space-y-3">
            <input
              ref={assInputRef}
              type="file"
              accept=".ass,.ssa,text/plain"
              onChange={(e) => void handleImportAssFile(e)}
              className="hidden"
            />
            <AutoCaptionPanel
              isTr={isTr}
              captionCount={project.textClips.length}
              language={captionLang}
              onChangeLanguage={setCaptionLang}
              stylePreset={captionStyle}
              onChangeStylePreset={setCaptionStyle}
              density={captionDensity}
              onChangeDensity={setCaptionDensity}
              replaceExisting={captionReplaceExisting}
              onToggleReplaceExisting={() => setCaptionReplaceExisting((prev) => !prev)}
              translateLang={captionTranslateLang}
              onChangeTranslateLang={setCaptionTranslateLang}
              isGenerating={isGeneratingCaptions}
              progressLabel={captionProgressLabel}
              isTranslating={isTranslatingCaptions}
              errorText={captionError}
              onGenerate={() => void handleGenerateAutoCaptions()}
              onTranslate={() => void handleTranslateCaptions()}
              onApplyStyleAll={handleApplyCaptionStyleToAll}
              onExportSrt={handleExportSrtFile}
              onExportVtt={handleExportVttFile}
              onExportAss={() => void handleExportAssFile()}
              onImportAss={() => assInputRef.current?.click()}
              audioSourceOptions={[
                {id: 'primary', label: tr('Ana Video Sesi (A1)', 'Primary Video Audio (A1)')},
                ...project.audioClips
                  .filter((a) => a.kind !== 'original')
                  .map((a) => ({
                    id: a.id,
                    label: `A${(a.trackRow ?? 1) + 1} · ${a.label}`,
                  })),
              ]}
              selectedAudioSourceId={captionAudioSourceId}
              onChangeAudioSourceId={setCaptionAudioSourceId}
              karaokeEnabled={captionKaraokeEnabled}
              onToggleKaraoke={() => setCaptionKaraokeEnabled((k) => !k)}
              onClearAll={handleClearAllTextClips}
            />

            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[var(--ink)]">
                  {tr('Metin & Altyazı Katmanları (T1)', 'Text & Subtitle Layers (T1)')}
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    ref={srtInputRef}
                    type="file"
                    accept=".srt,text/plain"
                    onChange={(e) => void handleImportSrtFile(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => srtInputRef.current?.click()}
                    className="flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1 text-[11px] font-bold text-[var(--accent)] hover:border-[var(--accent)]"
                  >
                    <Upload className="h-3 w-3" />
                    <span>{tr('.SRT İçe Aktar', 'Import .SRT')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleAddTextClip}
                    className="morph-accent-btn flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold"
                  >
                    <Plus className="h-3 w-3" />
                    <span>{tr('Metin Ekle', 'Add Text')}</span>
                  </button>
                </div>
              </div>

              {selectedTextClip ? (
                <div className="space-y-2.5">
                  <div className="flex gap-2">
                    <textarea
                      rows={2}
                      value={selectedTextClip.text}
                      onChange={(e) => {
                        const val = e.target.value;
                        commitProject((prev) => ({
                          ...prev,
                          textClips: prev.textClips.map((tItem) =>
                            tItem.id === selectedTextClip.id ? {...tItem, text: val} : tItem
                          ),
                        }));
                      }}
                      placeholder={tr('Videoya eklenecek metni yazın...', 'Enter text overlay...')}
                      className="w-full rounded-lg border border-[var(--line)] bg-[var(--inset)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        commitProject((prev) => ({
                          ...prev,
                          textClips: prev.textClips.filter((t) => t.id !== selectedTextClip.id),
                        }));
                        setSelectedTextId(null);
                        setSelectedLayerType('video');
                      }}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-rose-500/30 bg-rose-500/15 text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <div className="relative min-w-0">
                      <select
                        value={selectedTextClip.fontFamily}
                        onChange={(e) =>
                          commitProject((prev) => ({
                            ...prev,
                            textClips: prev.textClips.map((tItem) =>
                              tItem.id === selectedTextClip.id
                                ? {...tItem, fontFamily: e.target.value}
                                : tItem
                            ),
                          }))
                        }
                        className="w-full appearance-none rounded-lg border border-[var(--line)] bg-[var(--inset)] pl-2 pr-7 py-1.5 text-xs font-bold text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                      >
                        {TEXT_FONTS.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.label}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
                    </div>

                    <div className="grid grid-cols-3 gap-1">
                      {(['top', 'center', 'bottom'] as const).map((pos) => {
                        const isPresetActive =
                          selectedTextClip.customPosX === undefined &&
                          selectedTextClip.customPosY === undefined &&
                          selectedTextClip.posY === pos;
                        return (
                          <button
                            key={pos}
                            type="button"
                            onClick={() =>
                              commitProject((prev) => ({
                                ...prev,
                                textClips: prev.textClips.map((tItem) =>
                                  tItem.id === selectedTextClip.id
                                    ? {
                                        ...tItem,
                                        posY: pos,
                                        customPosX: undefined,
                                        customPosY: undefined,
                                      }
                                    : tItem
                                ),
                              }))
                            }
                            className={`rounded-lg border py-1 text-[10px] font-bold uppercase ${
                              isPresetActive
                                ? 'morph-accent-solid border-transparent'
                                : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                            }`}
                          >
                            {pos === 'top'
                              ? tr('Üst', 'Top')
                              : pos === 'center'
                                ? tr('Orta', 'Mid')
                                : tr('Alt', 'Bot')}
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-4 gap-1">
                      {(['sm', 'md', 'lg', 'xl'] as const).map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() =>
                            commitProject((prev) => ({
                              ...prev,
                              textClips: prev.textClips.map((tItem) =>
                                tItem.id === selectedTextClip.id ? {...tItem, fontSize: sz} : tItem
                              ),
                            }))
                          }
                          className={`rounded-lg border py-1 text-[10px] font-bold uppercase ${
                            selectedTextClip.fontSize === sz
                              ? 'morph-accent-solid border-transparent'
                              : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                          }`}
                        >
                          {sz}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Text Alignment + Start/Duration Stepper Controls */}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <div className="flex items-center justify-between gap-1.5 rounded-lg border border-white/[0.06] bg-[var(--inset)] px-2 py-1">
                      <span className="text-[10px] font-bold text-[var(--muted)]">
                        {tr('Hizala', 'Align')}
                      </span>
                      <div className="grid grid-cols-3 gap-1">
                        {(['left', 'center', 'right'] as const).map((al) => (
                          <button
                            key={al}
                            type="button"
                            onClick={() =>
                              commitProject((prev) => ({
                                ...prev,
                                textClips: prev.textClips.map((tItem) =>
                                  tItem.id === selectedTextClip.id ? {...tItem, align: al} : tItem
                                ),
                              }))
                            }
                            className={`min-h-[36px] rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                              selectedTextClip.align === al
                                ? 'morph-accent-solid border-transparent'
                                : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
                            }`}
                          >
                            {al === 'left'
                              ? tr('Sol', 'Left')
                              : al === 'center'
                                ? tr('Orta', 'Mid')
                                : tr('Sağ', 'Right')}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-1.5 rounded-lg border border-white/[0.06] bg-[var(--inset)] px-2 py-1">
                      <span className="text-[10px] font-bold text-[var(--muted)]">
                        {tr('Başlangıç', 'Start')}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            commitProject((prev) => ({
                              ...prev,
                              textClips: prev.textClips.map((tItem) =>
                                tItem.id === selectedTextClip.id
                                  ? {
                                      ...tItem,
                                      timelineStart: Math.max(
                                        0,
                                        Number((tItem.timelineStart - 0.25).toFixed(2))
                                      ),
                                    }
                                  : tItem
                              ),
                            }))
                          }
                          className="font-mono-num min-h-[36px] rounded bg-white/[0.08] px-2 text-[10px] font-bold text-white hover:bg-white/[0.16]"
                        >
                          -0.25s
                        </button>
                        <span className="font-mono-num min-w-[38px] text-center text-[10.5px] font-bold text-white/90">
                          {selectedTextClip.timelineStart.toFixed(2)}s
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            commitProject((prev) => ({
                              ...prev,
                              textClips: prev.textClips.map((tItem) =>
                                tItem.id === selectedTextClip.id
                                  ? {
                                      ...tItem,
                                      timelineStart: Math.min(
                                        Math.max(0, totalTimelineDur - 0.25),
                                        Number((tItem.timelineStart + 0.25).toFixed(2))
                                      ),
                                    }
                                  : tItem
                              ),
                            }))
                          }
                          className="font-mono-num min-h-[36px] rounded bg-white/[0.08] px-2 text-[10px] font-bold text-white hover:bg-white/[0.16]"
                        >
                          +0.25s
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-1.5 rounded-lg border border-white/[0.06] bg-[var(--inset)] px-2 py-1">
                      <span className="text-[10px] font-bold text-[var(--muted)]">
                        {tr('Süre', 'Duration')}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            commitProject((prev) => ({
                              ...prev,
                              textClips: prev.textClips.map((tItem) =>
                                tItem.id === selectedTextClip.id
                                  ? {
                                      ...tItem,
                                      durationSec: Math.max(
                                        0.25,
                                        Number((tItem.durationSec - 0.25).toFixed(2))
                                      ),
                                    }
                                  : tItem
                              ),
                            }))
                          }
                          className="font-mono-num min-h-[36px] rounded bg-white/[0.08] px-2 text-[10px] font-bold text-white hover:bg-white/[0.16]"
                        >
                          -0.25s
                        </button>
                        <span className="font-mono-num min-w-[38px] text-center text-[10.5px] font-bold text-white/90">
                          {selectedTextClip.durationSec.toFixed(2)}s
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            commitProject((prev) => ({
                              ...prev,
                              textClips: prev.textClips.map((tItem) =>
                                tItem.id === selectedTextClip.id
                                  ? {
                                      ...tItem,
                                      durationSec: Math.min(
                                        Math.max(0.5, totalTimelineDur),
                                        Number((tItem.durationSec + 0.25).toFixed(2))
                                      ),
                                    }
                                  : tItem
                              ),
                            }))
                          }
                          className="font-mono-num min-h-[36px] rounded bg-white/[0.08] px-2 text-[10px] font-bold text-white hover:bg-white/[0.16]"
                        >
                          +0.25s
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Free Text Positioning Toggle & Coordinate Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[var(--inset)] px-2.5 py-1.5">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleToggleFreePositionMode}
                        className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[10px] font-extrabold transition-colors ${
                          freePositionMode
                            ? 'border-[#38BDF8] bg-[#38BDF8]/20 text-[#38BDF8]'
                            : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        <Move className="h-3 w-3" />
                        <span>
                          {freePositionMode
                            ? tr('Serbest Konum: Açık', 'Free Position: ON')
                            : tr('Serbest Konum: Kapalı', 'Free Position: OFF')}
                        </span>
                      </button>
                      {typeof selectedTextClip.customPosX === 'number' &&
                        typeof selectedTextClip.customPosY === 'number' && (
                          <span className="font-mono-num text-[10px] font-bold text-[#38BDF8]">
                            {Math.round(selectedTextClip.customPosX * 100)}% ·{' '}
                            {Math.round(selectedTextClip.customPosY * 100)}%
                          </span>
                        )}
                    </div>
                    {(typeof selectedTextClip.customPosX === 'number' ||
                      typeof selectedTextClip.customPosY === 'number') && (
                      <button
                        type="button"
                        onClick={() =>
                          commitProject((prev) => ({
                            ...prev,
                            textClips: prev.textClips.map((tItem) =>
                              tItem.id === selectedTextClip.id
                                ? {
                                    ...tItem,
                                    customPosX: undefined,
                                    customPosY: undefined,
                                    posY: 'center',
                                  }
                                : tItem
                            ),
                          }))
                        }
                        className="flex min-h-[36px] items-center gap-1 rounded-lg border border-white/10 px-2.5 text-[11px] font-bold text-[var(--muted)] hover:text-[var(--ink)]"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>{tr('Ortala', 'Center')}</span>
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1.5">
                      {TEXT_COLORS.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() =>
                            commitProject((prev) => ({
                              ...prev,
                              textClips: prev.textClips.map((tItem) =>
                                tItem.id === selectedTextClip.id
                                  ? {...tItem, textColor: hex}
                                  : tItem
                              ),
                            }))
                          }
                          style={{backgroundColor: hex}}
                          className={`h-[var(--ve-swatch-size,32px)] w-[var(--ve-swatch-size,32px)] rounded-full border-2 transition-transform ${
                            selectedTextClip.textColor === hex
                              ? 'scale-110 border-[var(--accent)]'
                              : 'border-white/30'
                          }`}
                        />
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          commitProject((prev) => ({
                            ...prev,
                            textClips: prev.textClips.map((tItem) =>
                              tItem.id === selectedTextClip.id
                                ? {...tItem, bgEnabled: !tItem.bgEnabled}
                                : tItem
                            ),
                          }))
                        }
                        className={`min-h-[36px] rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                          selectedTextClip.bgEnabled
                            ? 'border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--accent)]'
                            : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                        }`}
                      >
                        {tr('Arka Plan', 'Box BG')}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          commitProject((prev) => ({
                            ...prev,
                            textClips: prev.textClips.map((tItem) =>
                              tItem.id === selectedTextClip.id
                                ? {...tItem, strokeWidth: tItem.strokeWidth > 0 ? 0 : 2}
                                : tItem
                            ),
                          }))
                        }
                        className={`min-h-[36px] rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                          selectedTextClip.strokeWidth > 0
                            ? 'border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--accent)]'
                            : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                        }`}
                      >
                        {tr('Kontur', 'Stroke')}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          commitProject((prev) => ({
                            ...prev,
                            textClips: prev.textClips.map((tItem) =>
                              tItem.id === selectedTextClip.id
                                ? {...tItem, shadowEnabled: !tItem.shadowEnabled}
                                : tItem
                            ),
                          }))
                        }
                        className={`min-h-[36px] rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                          selectedTextClip.shadowEnabled
                            ? 'border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--accent)]'
                            : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                        }`}
                      >
                        {tr('Gölge', 'Shadow')}
                      </button>
                    </div>
                  </div>
                  {/* P5: Text In / Out / Loop Animation Studio */}
                  <ClipAnimationFxPanel
                    isTr={isTr}
                    section="text_animation"
                    selectedClip={selectedClip ?? null}
                    selectedTextClip={selectedTextClip}
                    previewThumbSrc={previewThumbSrc}
                    activeVisualFx={project.vfx.visualFx ?? 'none'}
                    visualFxIntensity={project.vfx.visualFxIntensity ?? 75}
                    onUpdateClipAnim={() => {}}
                    onPreviewClipAnimation={() => {}}
                    onUpdateTextAnim={(patch) => {
                      const keys = Object.keys(patch);
                      const isSlider =
                        keys.length === 1 &&
                        (keys[0] === 'animInDurationSec' ||
                          keys[0] === 'animOutDurationSec' ||
                          keys[0] === 'loopAnimationSpeed');
                      commitProject(
                        (prev) => ({
                          ...prev,
                          textClips: prev.textClips.map((tItem) =>
                            tItem.id === selectedTextClip.id ? {...tItem, ...patch} : tItem
                          ),
                        }),
                        isSlider ? `textAnim:${selectedTextClip.id}:${keys[0]}` : undefined
                      );
                    }}
                    onPreviewTextAnimation={(mode) => {
                      const tDur = Math.max(0.25, selectedTextClip.durationSec);
                      const targetSec =
                        mode === 'out'
                          ? Math.max(
                              selectedTextClip.timelineStart,
                              selectedTextClip.timelineStart +
                                tDur -
                                Math.min(tDur * 0.85, (selectedTextClip.animOutDurationSec ?? 0.45) + 0.2)
                            )
                          : selectedTextClip.timelineStart;
                      seekTimelineTo(targetSec);
                      window.setTimeout(() => {
                        const v = videoRef.current;
                        if (v && v.paused) v.play().catch(() => {});
                        setIsPlaying(true);
                      }, 40);
                    }}
                    onSelectVisualFx={() => {}}
                    onChangeVisualFxIntensity={() => {}}
                  />
                </div>
              ) : (
                <p className="text-xs text-[var(--muted)]">
                  {tr(
                    'Henüz metin katmanı yok. "+ Metin Ekle" veya ".SRT İçe Aktar" butonunu kullanın.',
                    'No text layers yet. Click "+ Add Text" or "Import .SRT".'
                  )}
                </p>
              )}
            </div>
          </div>
        )}

        {/* STİL & FX SUB-TAB: DEDICATED WATERMARK & BRANDING STUDIO */}
        {activeTab === 'fx' && fxPanelSection === 'watermark' && (
          <WatermarkPanel
            isTr={isTr}
            watermark={project.watermark ?? DEFAULT_WATERMARK}
            totalTimelineDur={totalTimelineDur}
            freePositionMode={freePositionMode}
            onToggleFreePositionMode={handleToggleFreePositionMode}
            onChange={updateWatermark}
            onReset={resetWatermark}
          />
        )}

        {/* STİL & FX SUB-TABS: EFFECTS & CLIP ANIMATIONS */}
        {activeTab === 'fx' && (fxPanelSection === 'animation' || fxPanelSection === 'effects') && (
          <div className="space-y-3">
            <ClipAnimationFxPanel
              isTr={isTr}
              section={fxPanelSection}
              selectedClip={selectedClip}
              selectedTextClip={selectedTextClip}
              previewThumbSrc={previewThumbSrc}
              activeVisualFx={project.vfx.visualFx ?? 'none'}
              visualFxIntensity={project.vfx.visualFxIntensity ?? 75}
              fxClipCount={project.fxClips?.length ?? 0}
              fxClips={project.fxClips ?? []}
              selectedFxClipId={selectedFxClipId}
              expFxStickySlider={expFxStickySlider}
              expFxFavRecent={expFxFavRecent}
              expFxApplyAllClips={expFxApplyAllClips}
              expFxDragToTimeline={expFxDragToTimeline}
              canApplyAnimToAll={project.videoClips.length > 1}
              onApplyAnimToAllClips={handleApplyClipAnimToAll}
              onStartCardDrag={handleStartStyleFxCardDrag}
              replacingFxClipLabel={
                replacingFxClipId
                  ? project.fxClips?.find((f) => f.id === replacingFxClipId)?.label ?? null
                  : null
              }
              onUpdateClipAnim={(patch) => {
                if (!selectedClip) return;
                const keys = Object.keys(patch);
                const isSlider =
                  keys.length === 1 &&
                  (keys[0] === 'animInDurationSec' ||
                    keys[0] === 'animOutDurationSec' ||
                    keys[0] === 'animComboIntensity');
                commitProject(
                  (prev) => ({
                    ...prev,
                    videoClips: prev.videoClips.map((c) =>
                      c.id === selectedClip.id ? {...c, ...patch} : c
                    ),
                  }),
                  isSlider ? `clipAnim:${selectedClip.id}:${keys[0]}` : undefined
                );
              }}
              onPreviewClipAnimation={(mode) => {
                if (!selectedClip) return;
                const cDur = Math.max(0.25, clipTimelineDuration(selectedClip));
                const targetSec =
                  mode === 'out'
                    ? Math.max(
                        selectedClip.timelineStart,
                        selectedClip.timelineStart +
                          cDur -
                          Math.min(cDur * 0.9, (selectedClip.animOutDurationSec ?? 0.6) + 0.25)
                      )
                    : selectedClip.timelineStart;
                seekTimelineTo(targetSec);
                window.setTimeout(() => {
                  const v = videoRef.current;
                  if (v && v.paused) {
                    v.play().catch(() => {});
                  }
                  setIsPlaying(true);
                }, 40);
              }}
              onUpdateTextAnim={(patch) => {
                if (!selectedTextClip) return;
                const keys = Object.keys(patch);
                const isSlider =
                  keys.length === 1 &&
                  (keys[0] === 'animInDurationSec' ||
                    keys[0] === 'animOutDurationSec' ||
                    keys[0] === 'loopAnimationSpeed');
                commitProject(
                  (prev) => ({
                    ...prev,
                    textClips: prev.textClips.map((tItem) =>
                      tItem.id === selectedTextClip.id ? {...tItem, ...patch} : tItem
                    ),
                  }),
                  isSlider ? `textAnim:${selectedTextClip.id}:${keys[0]}` : undefined
                );
              }}
              onPreviewTextAnimation={(mode) => {
                if (!selectedTextClip) return;
                const tDur = Math.max(0.25, selectedTextClip.durationSec);
                const targetSec =
                  mode === 'out'
                    ? Math.max(
                        selectedTextClip.timelineStart,
                        selectedTextClip.timelineStart +
                          tDur -
                          Math.min(tDur * 0.85, (selectedTextClip.animOutDurationSec ?? 0.45) + 0.2)
                      )
                    : selectedTextClip.timelineStart;
                seekTimelineTo(targetSec);
                window.setTimeout(() => {
                  const v = videoRef.current;
                  if (v && v.paused) v.play().catch(() => {});
                  setIsPlaying(true);
                }, 40);
              }}
              onAddFxClip={handleAddFxClip}
              onAddFxClipWithDuration={handleAddFxClipWithDuration}
              onSelectFxClip={(id) => {
                setSelectedFxClipId(id);
                setIsInspectorOpen(false);
              }}
              onDeleteFxClip={handleDeleteFxClip}
              onClearAllFx={handleClearAllFx}
              onCancelReplaceFx={() => setReplacingFxClipId(null)}
              onSelectVisualFx={(fxId, insertMode = 'clip') => {
                const meta = VISUAL_FX_PRESETS.find((p) => p.id === fxId);
                const nextLabel = meta
                  ? isTr
                    ? meta.labelTr
                    : meta.labelEn
                  : fxId.replace(/_/g, ' ');
                if (replacingFxClipId) {
                  if (fxId === 'none') {
                    handleDeleteFxClip(replacingFxClipId);
                    setReplacingFxClipId(null);
                    setIsInspectorOpen(false);
                    return;
                  }
                  handleUpdateFxClip(replacingFxClipId, {effectId: fxId, label: nextLabel});
                  setReplacingFxClipId(null);
                  setIsInspectorOpen(false);
                  notifyStatus(
                    tr(`Efekt "${nextLabel}" olarak değiştirildi.`, `Swapped FX to "${nextLabel}".`)
                  );
                  return;
                }
                if (fxId === 'none') {
                  handleClearAllFx();
                  return;
                }
                setLastPickedFxForPaint(fxId);
                // Place or update a real draggable/trimmable FX bar directly above V1
                const existingClips = projectRef.current.fxClips ?? [];
                const targetFx =
                  (selectedFxClipId
                    ? existingClips.find((f) => f.id === selectedFxClipId)
                    : null) ?? existingClips[existingClips.length - 1];
                if (targetFx) {
                  if (targetFx.effectId === fxId) {
                    setSelectedFxClipId(targetFx.id);
                    return;
                  }
                  commitProject((prev) => ({
                    ...prev,
                    vfx: {...prev.vfx, visualFx: 'none'},
                    fxClips: updateFxClipProps(prev.fxClips ?? [], targetFx.id, {
                      effectId: fxId,
                      label: nextLabel,
                    }),
                  }));
                  setSelectedFxClipId(targetFx.id);
                  return;
                }
                handleAddFxClipWithDuration(fxId, insertMode);
              }}
              onChangeFxClipIntensity={(fxId, val) =>
                handleUpdateFxClip(fxId, {intensity: val}, `fxClip:intensity:${fxId}`)
              }
              onChangeVisualFxIntensity={(val) =>
                commitProject(
                  (prev) => ({
                    ...prev,
                    vfx: {...prev.vfx, visualFxIntensity: val},
                  }),
                  'fx:intensity'
                )
              }
            />
          </div>
        )}

        {/* TAB 6: SPEED (0.25x - 4x), SPEED RAMP, REVERSE/BOOMERANG/LOOP, MASK/CHROMA & KEYFRAME STUDIO */}
        {activeTab === 'speed' && (
          <div className="space-y-3">
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-extrabold text-[var(--ink)]">
                  {tr('Klip Oynatma Hızı (Speed)', 'Clip Playback Speed')}
                </span>
                <span className="font-mono-num text-xs font-bold text-[var(--accent)]">
                  {selectedClip?.speed ?? 1}×
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-8">
                {SPEED_OPTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      if (!selectedClip) return;
                      if (selectedClip.isFreezeFrame) {
                        notifyStatus(
                          tr(
                            'Dondurulmuş kare hızı değiştirilemez; süresini tutamaçtan uzatabilirsiniz.',
                            'Freeze frames have constant duration; drag trim handles to adjust.'
                          )
                        );
                        return;
                      }
                      commitProject((prev) => {
                        const target = prev.videoClips.find((c) => c.id === selectedClip.id);
                        if (!target || target.isFreezeFrame) return prev;
                        const oldDur = clipTimelineDuration(target);
                        const newDur = Math.max(
                          0.15,
                          (target.sourceEnd - target.sourceStart) / Math.max(0.25, s)
                        );
                        const deltaDur = newDur - oldDur;
                        const targetTrack = getClipTrackIndex(target);
                        const targetEnd = target.timelineStart + oldDur;
                        const isTargetPip = isClipPipOverlay(target);
                        return {
                          ...prev,
                          videoClips: prev.videoClips.map((c) => {
                            if (c.id === target.id) return {...c, speed: s};
                            if (Math.abs(deltaDur) <= 0.001) return c;
                            const sameLaneOrSharedMain = isTargetPip
                              ? getClipTrackIndex(c) === targetTrack
                              : !isClipPipOverlay(c) &&
                                (!prev.allowVideoLayerOverlap || getClipTrackIndex(c) === targetTrack);
                            if (sameLaneOrSharedMain && c.timelineStart >= targetEnd - 0.05) {
                              return {
                                ...c,
                                timelineStart: Math.max(
                                  0,
                                  snapToFrame(c.timelineStart + deltaDur, prev.fps)
                                ),
                              };
                            }
                            return c;
                          }),
                        };
                      });
                    }}
                    className={`font-mono-num rounded-lg border py-1.5 text-xs font-bold transition-colors ${
                      (selectedClip?.speed ?? 1) === s
                        ? 'morph-accent-solid border-transparent'
                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                    }`}
                  >
                    {s}×
                  </button>
                ))}
              </div>
              {/* [VE-12] Preserve Audio Pitch on Speed Change */}
              {selectedClip && !selectedClip.isAdjustmentLayer && (
                <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-[#0E0E11] px-2.5 py-1.5">
                  <span className="text-[11px] font-bold text-white/80">
                    {tr('Hız Değişiminde Ses Perdesini Koru (Pitch)', 'Preserve Audio Pitch on Speed Change')}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      commitProject((prev) => ({
                        ...prev,
                        videoClips: prev.videoClips.map((c) =>
                          c.id === selectedClip.id
                            ? {...c, preservePitch: c.preservePitch === false}
                            : c
                        ),
                      }))
                    }
                    className={`rounded-md border px-2.5 py-1 text-[10px] font-extrabold transition-colors ${
                      selectedClip.preservePitch !== false
                        ? 'border-[#34D399]/55 bg-[#10B981]/20 text-[#6EE7B7]'
                        : 'border-white/15 bg-white/[0.05] text-white/60'
                    }`}
                  >
                    {selectedClip.preservePitch !== false ? tr('Açık', 'ON') : tr('Kapalı', 'OFF')}
                  </button>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[var(--ink)]">
                  {tr('Hız Eğrisi (Speed Ramp)', 'Speed Ramp Curve')}
                </span>
                <span className="font-mono-num text-[11px] font-semibold text-[var(--muted)]">
                  {selectedClip?.speedRamp && selectedClip.speedRamp !== 'none'
                    ? tr('Aktif', 'Active')
                    : tr('Sabit', 'Linear')}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    {id: 'none', label: tr('Sabit', 'Linear')},
                    {id: 'ease_in_out', label: tr('Yumuşak', 'Ease In/Out')},
                    {id: 'fast_middle', label: tr('Orta Hızlı', 'Fast Mid')},
                    {id: 'slow_middle', label: tr('Orta Yavaş', 'Slow Mid')},
                    {id: 'ramp_up', label: tr('Hızlan', 'Ramp Up')},
                    {id: 'ramp_down', label: tr('Yavaşla', 'Ramp Down')},
                  ] as {id: VideoSpeedRampPreset; label: string}[]
                ).map((preset) => {
                  const active = (selectedClip?.speedRamp ?? 'none') === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        if (!selectedClip) return;
                        if (selectedClip.isFreezeFrame) {
                          notifyStatus(
                            tr(
                              'Dondurulmuş kareye hız eğrisi uygulanamaz.',
                              'Speed ramp cannot be applied to freeze frames.'
                            )
                          );
                          return;
                        }
                        commitProject((prev) => {
                          const target = prev.videoClips.find((c) => c.id === selectedClip.id);
                          if (!target || target.isFreezeFrame) return prev;
                          const oldDur = clipTimelineDuration(target);
                          const updatedTarget = {...target, speedRamp: preset.id};
                          const newDur = clipTimelineDuration(updatedTarget);
                          const deltaDur = newDur - oldDur;
                          const targetTrack = getClipTrackIndex(target);
                          const targetEnd = target.timelineStart + oldDur;
                          const isTargetPip = isClipPipOverlay(target);
                          return {
                            ...prev,
                            videoClips: prev.videoClips.map((c) => {
                              if (c.id === target.id) return updatedTarget;
                              if (Math.abs(deltaDur) <= 0.001) return c;
                              const sameLaneOrSharedMain = isTargetPip
                                ? getClipTrackIndex(c) === targetTrack
                                : !isClipPipOverlay(c) &&
                                  (!prev.allowVideoLayerOverlap || getClipTrackIndex(c) === targetTrack);
                              if (sameLaneOrSharedMain && c.timelineStart >= targetEnd - 0.05) {
                                return {
                                  ...c,
                                  timelineStart: Math.max(
                                    0,
                                    snapToFrame(c.timelineStart + deltaDur, prev.fps)
                                  ),
                                };
                              }
                              return c;
                            }),
                          };
                        });
                      }}
                      className={`min-h-[42px] rounded-lg border px-2 py-1.5 text-[11px] font-bold transition-colors break-normal ${
                        active
                          ? 'morph-accent-solid border-transparent'
                          : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 space-y-2.5">
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {(
                  [
                    {id: 'none', label: tr('Normal Akış', 'Normal')},
                    {id: 'reverse', label: tr('Ters Sar (Reverse)', 'Reverse')},
                    {id: 'boomerang', label: 'Boomerang'},
                    {id: 'loop', label: tr('Döngü (Loop)', 'Loop')},
                  ] as {id: VideoEffect; label: string}[]
                ).map((ef) => (
                  <button
                    key={ef.id}
                    type="button"
                    onClick={() =>
                      commitProject((prev) => ({
                        ...prev,
                        effectMode: ef.id,
                        ...(ef.id === 'reverse'
                          ? {videoClips: prev.videoClips.map((c) => ({...c, reversed: true}))}
                          : prev.effectMode === 'reverse'
                            ? {videoClips: prev.videoClips.map((c) => ({...c, reversed: false}))}
                            : {}),
                      }))
                    }
                    className={`rounded-lg border py-2 text-xs font-bold transition-colors ${
                      project.effectMode === ef.id
                        ? 'morph-accent-solid border-transparent'
                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                    }`}
                  >
                    {ef.label}
                  </button>
                ))}
              </div>

              {project.effectMode === 'loop' && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[var(--inset)] px-2.5 py-1.5">
                  <span className="text-[11px] font-bold text-[var(--muted)]">
                    {tr('Döngü Tekrar Sayısı', 'Loop Repeat Count')}
                  </span>
                  <div className="flex items-center gap-1">
                    {([2, 3, 4] as const).map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() =>
                          commitProject((prev) => ({
                            ...prev,
                            loopCount: cnt,
                          }))
                        }
                        className={`font-mono-num min-h-[30px] rounded-md border px-2.5 text-[11px] font-bold transition-colors ${
                          project.loopCount === cnt
                            ? 'morph-accent-solid border-transparent'
                            : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
                        }`}
                      >
                        {cnt}×
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* [VE-05] Parametric Soft / Feather / Linear / Radial / Inverted Masks & Chroma Key */}
              <div className="space-y-2.5 pt-1">
                <p className="text-[11px] font-bold text-[var(--muted)]">
                  {tr('Yumuşak (Feather) & Ters Maskeler', 'Parametric Soft & Inverted Masks')}
                </p>
                {(() => {
                  const activeMaskShape: ClipMaskShape =
                    selectedClip?.mask?.shape ?? project.vfx.maskShape ?? 'none';
                  const activeFeather =
                    selectedClip?.mask?.feather ?? project.vfx.maskFeather ?? 0;
                  const activeInvert = Boolean(
                    selectedClip?.mask?.invert ?? project.vfx.maskInvert
                  );
                  const activeScale = selectedClip?.mask?.scale ?? 0.7;
                  const activeAngle = selectedClip?.mask?.angle ?? 0;
                  const updateMaskPatch = (
                    patch: Partial<{
                      shape: ClipMaskShape;
                      feather: number;
                      invert: boolean;
                      scale: number;
                      angle: number;
                    }>
                  ) => {
                    commitProject((prev) => {
                      const nextShape = patch.shape ?? activeMaskShape;
                      const nextFeather = patch.feather ?? activeFeather;
                      const nextInvert = patch.invert ?? activeInvert;
                      const nextScale = patch.scale ?? activeScale;
                      const nextAngle = patch.angle ?? activeAngle;
                      const isV1 = !selectedClip || getClipTrackIndex(selectedClip) === 0;
                      return {
                        ...prev,
                        vfx: isV1
                          ? {
                              ...prev.vfx,
                              maskShape: nextShape,
                              maskFeather: nextFeather,
                              maskInvert: nextInvert,
                            }
                          : prev.vfx,
                        videoClips: selectedClip
                          ? prev.videoClips.map((c) =>
                              c.id === selectedClip.id
                                ? {
                                    ...c,
                                    mask: {
                                      shape: nextShape,
                                      feather: nextFeather,
                                      invert: nextInvert,
                                      posX: c.mask?.posX ?? 0.5,
                                      posY: c.mask?.posY ?? 0.5,
                                      scale: nextScale,
                                      angle: nextAngle,
                                    },
                                  }
                                : c
                            )
                          : prev.videoClips,
                      };
                    });
                  };
                  return (
                    <div className="space-y-2">
                      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                        {(
                          [
                            {id: 'none', label: tr('Maskesiz', 'None')},
                            {id: 'circle', label: tr('Daire', 'Circle')},
                            {id: 'rect', label: tr('Kutu', 'Rect')},
                            {id: 'linear', label: tr('Doğrusal', 'Linear')},
                            {id: 'radial', label: tr('Radyal', 'Radial')},
                          ] as {id: ClipMaskShape; label: string}[]
                        ).map((mk) => (
                          <button
                            key={mk.id}
                            type="button"
                            onClick={() => updateMaskPatch({shape: mk.id})}
                            className={`min-h-[36px] rounded-lg border px-2 py-1 text-[10.5px] font-bold transition-colors ${
                              activeMaskShape === mk.id
                                ? 'morph-accent-solid border-transparent'
                                : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                            }`}
                          >
                            {mk.label}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() =>
                            commitProject((prev) => ({
                              ...prev,
                              vfx: {
                                ...prev.vfx,
                                chromaKeyEnabled: !prev.vfx.chromaKeyEnabled,
                              },
                            }))
                          }
                          className={`min-h-[36px] rounded-lg border px-2 py-1 text-[10.5px] font-bold transition-colors ${
                            project.vfx.chromaKeyEnabled
                              ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                              : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                          }`}
                        >
                          Chroma Key
                        </button>
                      </div>
                      {activeMaskShape !== 'none' && (
                        <div className="space-y-2 rounded-lg border border-white/[0.08] bg-[#0E0E11] p-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10.5px] font-bold text-white/80">
                              {tr('Maske İnce Ayarı', 'Mask Fine Controls')}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateMaskPatch({invert: !activeInvert})}
                              className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                                activeInvert
                                  ? 'border-[#38BDF8] bg-[#38BDF8]/18 text-[#38BDF8]'
                                  : 'border-white/15 text-white/65'
                              }`}
                            >
                              {activeInvert ? tr('Ters Maske: Açık', 'Invert: ON') : tr('Ters Çevir', 'Invert Mask')}
                            </button>
                          </div>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                            <NleSlider
                              label={tr('Yumuşaklık (Feather)', 'Feather')}
                              value={activeFeather}
                              min={0}
                              max={100}
                              step={5}
                              defaultValue={0}
                              valueText={`${activeFeather}%`}
                              onChange={(val) => updateMaskPatch({feather: val})}
                            />
                            <NleSlider
                              label={tr('Maske Ölçeği', 'Mask Scale')}
                              value={Math.round(activeScale * 100)}
                              min={15}
                              max={140}
                              step={5}
                              defaultValue={70}
                              valueText={`${Math.round(activeScale * 100)}%`}
                              onChange={(pct) => updateMaskPatch({scale: Number((pct / 100).toFixed(2))})}
                            />
                            {activeMaskShape === 'linear' && (
                              <NleSlider
                                label={tr('Doğrusal Açı', 'Linear Angle')}
                                value={activeAngle}
                                min={-180}
                                max={180}
                                step={15}
                                defaultValue={0}
                                valueText={`${activeAngle}°`}
                                onChange={(deg) => updateMaskPatch({angle: deg})}
                              />
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* 5-Channel Keyframe Animation Studio (Position X/Y, Rotation, Zoom, Opacity + Cubic Bezier) */}
              <div className="space-y-2.5 border-t border-[var(--line)] pt-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Bookmark className="h-3.5 w-3.5 text-[#FF8A3D]" />
                    <span className="text-xs font-extrabold text-[var(--ink)]">
                      {tr('Keyframe Hareket & Kübik Bezier', 'Keyframe Motion & Cubic Bezier')}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <div className="relative shrink-0">
                      <select
                        value={kfEasing}
                        onChange={(e) => setKfEasing(e.target.value as KeyframeEasingType)}
                        className="min-h-[36px] appearance-none rounded-lg border border-[var(--line)] bg-[var(--inset)] pl-2.5 pr-7 py-1 text-[11px] font-bold text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                      >
                        <option value="easeInOut">Ease In/Out</option>
                        <option value="linear">Linear</option>
                        <option value="easeIn">Ease In</option>
                        <option value="easeOut">Ease Out</option>
                        <option value="bezier">{tr('Kübik Bezier', 'Cubic Bezier')}</option>
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (!selectedClip) return;
                        const offset = Math.max(0, playhead - selectedClip.timelineStart);
                        const bezierPreset =
                          KEYFRAME_BEZIER_PRESETS[
                            kfBezierPresetId as keyof typeof KEYFRAME_BEZIER_PRESETS
                          ] ?? KEYFRAME_BEZIER_PRESETS.smooth;
                        commitProject((prev) => ({
                          ...prev,
                          videoClips: prev.videoClips.map((c) =>
                            c.id === selectedClip.id
                              ? {
                                  ...c,
                                  keyframes: [
                                    ...c.keyframes.filter(
                                      (k) => Math.abs(k.timeOffsetSec - offset) > 0.08
                                    ),
                                    {
                                      id: `kf-${Date.now()}`,
                                      timeOffsetSec: Number(offset.toFixed(2)),
                                      zoom: Number(interpolatedKeyframe.zoom.toFixed(2)),
                                      opacity: Math.round(interpolatedKeyframe.opacity),
                                      posX: kfPosX,
                                      posY: kfPosY,
                                      rotation: kfRotation,
                                      easing: kfEasing,
                                      ...(kfEasing === 'bezier'
                                        ? {bezierPoints: [...bezierPreset.points] as [number, number, number, number]}
                                        : {}),
                                    },
                                  ],
                                }
                              : c
                          ),
                        }));
                        notifyStatus(
                          tr(
                            `Keyframe (${formatSmpteTimecode(playhead, project.fps)}) eklendi.`,
                            'Keyframe added at playhead.'
                          )
                        );
                      }}
                      className="flex min-h-[36px] items-center gap-1 rounded-lg border border-[#FF8A3D]/55 bg-[#FF8A3D]/18 px-3 py-1 text-[11px] font-extrabold text-[#FF8A3D] hover:bg-[#FF8A3D]/25"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Keyframe ({selectedClip?.keyframes.length ?? 0})</span>
                    </button>
                  </div>
                </div>
                {/* [VE-21] Cubic Bezier Curve Presets */}
                {kfEasing === 'bezier' && (
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {(
                      Object.entries(KEYFRAME_BEZIER_PRESETS) as Array<
                        [
                          keyof typeof KEYFRAME_BEZIER_PRESETS,
                          {
                            labelTr: string;
                            labelEn: string;
                            points: [number, number, number, number];
                          },
                        ]
                      >
                    ).map(([bpId, bp]) => (
                      <button
                        key={bpId}
                        type="button"
                        onClick={() => setKfBezierPresetId(bpId)}
                        className={`min-h-[32px] rounded-lg border px-2 py-1 text-[10px] font-bold transition-colors ${
                          kfBezierPresetId === bpId
                            ? 'border-[#FF8A3D] bg-[#FF8A3D]/20 text-[#FF8A3D]'
                            : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                        }`}
                      >
                        {isTr ? bp.labelTr : bp.labelEn}
                      </button>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <NleSlider
                    label={tr('Konum X', 'Pos X')}
                    value={kfPosX}
                    min={-40}
                    max={40}
                    step={2}
                    defaultValue={0}
                    valueText={`${kfPosX > 0 ? '+' : ''}${kfPosX}%`}
                    onChange={(val) => {
                      setKfPosX(val);
                      if (!selectedClip) return;
                      const rel = Math.max(0, playhead - selectedClip.timelineStart);
                      const existing = selectedClip.keyframes.find(
                        (kf) => Math.abs(kf.timeOffsetSec - rel) <= 0.15
                      );
                      if (existing) {
                        commitProject((prev) => ({
                          ...prev,
                          videoClips: prev.videoClips.map((c) =>
                            c.id === selectedClip.id
                              ? {
                                  ...c,
                                  keyframes: c.keyframes.map((k) =>
                                    k.id === existing.id ? {...k, posX: val} : k
                                  ),
                                }
                              : c
                          ),
                        }));
                      }
                    }}
                  />
                  <NleSlider
                    label={tr('Konum Y', 'Pos Y')}
                    value={kfPosY}
                    min={-40}
                    max={40}
                    step={2}
                    defaultValue={0}
                    valueText={`${kfPosY > 0 ? '+' : ''}${kfPosY}%`}
                    onChange={(val) => {
                      setKfPosY(val);
                      if (!selectedClip) return;
                      const rel = Math.max(0, playhead - selectedClip.timelineStart);
                      const existing = selectedClip.keyframes.find(
                        (kf) => Math.abs(kf.timeOffsetSec - rel) <= 0.15
                      );
                      if (existing) {
                        commitProject((prev) => ({
                          ...prev,
                          videoClips: prev.videoClips.map((c) =>
                            c.id === selectedClip.id
                              ? {
                                  ...c,
                                  keyframes: c.keyframes.map((k) =>
                                    k.id === existing.id ? {...k, posY: val} : k
                                  ),
                                }
                              : c
                          ),
                        }));
                      }
                    }}
                  />
                  <NleSlider
                    label={tr('Eğim / Döndür', 'Tilt / Rot')}
                    value={kfRotation}
                    min={-180}
                    max={180}
                    step={5}
                    defaultValue={0}
                    valueText={`${kfRotation}°`}
                    onChange={(val) => {
                      setKfRotation(val);
                      if (!selectedClip) return;
                      const rel = Math.max(0, playhead - selectedClip.timelineStart);
                      const existing = selectedClip.keyframes.find(
                        (kf) => Math.abs(kf.timeOffsetSec - rel) <= 0.15
                      );
                      if (existing) {
                        commitProject((prev) => ({
                          ...prev,
                          videoClips: prev.videoClips.map((c) =>
                            c.id === selectedClip.id
                              ? {
                                  ...c,
                                  keyframes: c.keyframes.map((k) =>
                                    k.id === existing.id ? {...k, rotation: val} : k
                                  ),
                                }
                              : c
                          ),
                        }));
                      }
                    }}
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <NleSlider
                    label={tr('Yakınlaştır (Zoom)', 'Zoom')}
                    value={Number(interpolatedKeyframe.zoom.toFixed(2))}
                    min={0.5}
                    max={3}
                    step={0.05}
                    defaultValue={1}
                    valueText={`${interpolatedKeyframe.zoom.toFixed(2)}×`}
                    onChange={(val) => {
                      const nextZoom = Number(val.toFixed(2));
                      commitProject((prev) => {
                        if (!selectedClip) return {...prev, zoom: nextZoom};
                        const rel = Math.max(0, playhead - selectedClip.timelineStart);
                        const existing = selectedClip.keyframes.find(
                          (kf) => Math.abs(kf.timeOffsetSec - rel) <= 0.15
                        );
                        if (!existing) return {...prev, zoom: nextZoom};
                        return {
                          ...prev,
                          zoom: nextZoom,
                          videoClips: prev.videoClips.map((c) =>
                            c.id === selectedClip.id
                              ? {
                                  ...c,
                                  keyframes: c.keyframes.map((k) =>
                                    k.id === existing.id ? {...k, zoom: nextZoom} : k
                                  ),
                                }
                              : c
                          ),
                        };
                      });
                    }}
                  />
                  <NleSlider
                    label={tr('Opaklık', 'Opacity')}
                    value={Math.round(interpolatedKeyframe.opacity)}
                    min={0}
                    max={100}
                    step={2}
                    defaultValue={100}
                    valueText={`${Math.round(interpolatedKeyframe.opacity)}%`}
                    onChange={(val) => {
                      if (!selectedClip) return;
                      const nextOpacity = Math.round(val);
                      const rel = Math.max(0, playhead - selectedClip.timelineStart);
                      const existing = selectedClip.keyframes.find(
                        (kf) => Math.abs(kf.timeOffsetSec - rel) <= 0.15
                      );
                      commitProject((prev) => ({
                        ...prev,
                        videoClips: prev.videoClips.map((c) =>
                          c.id === selectedClip.id
                            ? {
                                ...c,
                                opacity: nextOpacity,
                                keyframes: existing
                                  ? c.keyframes.map((k) =>
                                      k.id === existing.id ? {...k, opacity: nextOpacity} : k
                                    )
                                  : c.keyframes,
                              }
                            : c
                        ),
                      }));
                    }}
                  />
                </div>

                {/* 1-Tap Keyframe Motion Presets */}
                {selectedClip && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[10px] font-bold uppercase text-[var(--muted)]">
                      {tr('Hazır Hareket:', 'Motion Preset:')}
                    </span>
                    {(
                      [
                        {
                          id: 'kenburns',
                          tr: 'Ken Burns Zoom',
                          en: 'Ken Burns Zoom',
                          build: (dur: number) => [
                            {id: `kf_${Date.now()}_a`, timeOffsetSec: 0, zoom: 1, opacity: 100, posX: 0, posY: 0, rotation: 0, easing: 'easeInOut' as KeyframeEasingType},
                            {id: `kf_${Date.now()}_b`, timeOffsetSec: Math.max(0.5, dur), zoom: 1.24, opacity: 100, posX: 4, posY: -3, rotation: 0, easing: 'easeInOut' as KeyframeEasingType},
                          ],
                        },
                        {
                          id: 'slidein',
                          tr: 'Yandan Kayış',
                          en: 'Slide In',
                          build: (dur: number) => [
                            {id: `kf_${Date.now()}_a`, timeOffsetSec: 0, zoom: 1.05, opacity: 10, posX: -35, posY: 0, rotation: 0, easing: 'easeOut' as KeyframeEasingType},
                            {id: `kf_${Date.now()}_b`, timeOffsetSec: Math.min(1.0, Math.max(0.3, dur * 0.35)), zoom: 1, opacity: 100, posX: 0, posY: 0, rotation: 0, easing: 'easeOut' as KeyframeEasingType},
                          ],
                        },
                        {
                          id: 'pulse',
                          tr: 'Nabız / Vurgu',
                          en: 'Pulse Zoom',
                          build: (dur: number) => [
                            {id: `kf_${Date.now()}_a`, timeOffsetSec: 0, zoom: 1, opacity: 100, posX: 0, posY: 0, rotation: 0, easing: 'easeInOut' as KeyframeEasingType},
                            {id: `kf_${Date.now()}_b`, timeOffsetSec: Math.max(0.4, dur * 0.5), zoom: 1.18, opacity: 100, posX: 0, posY: 0, rotation: 3, easing: 'easeInOut' as KeyframeEasingType},
                            {id: `kf_${Date.now()}_c`, timeOffsetSec: Math.max(0.8, dur), zoom: 1, opacity: 100, posX: 0, posY: 0, rotation: 0, easing: 'easeInOut' as KeyframeEasingType},
                          ],
                        },
                        {
                          id: 'fadeinout',
                          tr: 'Yumuşak Geçiş',
                          en: 'Fade In/Out',
                          build: (dur: number) => [
                            {id: `kf_${Date.now()}_a`, timeOffsetSec: 0, zoom: 1, opacity: 0, posX: 0, posY: 0, rotation: 0, easing: 'easeInOut' as KeyframeEasingType},
                            {id: `kf_${Date.now()}_b`, timeOffsetSec: Math.min(0.8, dur * 0.25), zoom: 1, opacity: 100, posX: 0, posY: 0, rotation: 0, easing: 'easeInOut' as KeyframeEasingType},
                            {id: `kf_${Date.now()}_c`, timeOffsetSec: Math.max(0.9, dur - Math.min(0.8, dur * 0.25)), zoom: 1, opacity: 100, posX: 0, posY: 0, rotation: 0, easing: 'easeInOut' as KeyframeEasingType},
                            {id: `kf_${Date.now()}_d`, timeOffsetSec: Math.max(1.0, dur), zoom: 1, opacity: 0, posX: 0, posY: 0, rotation: 0, easing: 'easeInOut' as KeyframeEasingType},
                          ],
                        },
                      ] as const
                    ).map((mp) => (
                      <button
                        key={mp.id}
                        type="button"
                        onClick={() => {
                          const clipDur = Math.max(0.8, clipTimelineDuration(selectedClip));
                          const kfs = mp.build(clipDur);
                          commitProject((prev) => ({
                            ...prev,
                            videoClips: prev.videoClips.map((c) =>
                              c.id === selectedClip.id ? {...c, keyframes: kfs} : c
                            ),
                          }));
                          notifyStatus(tr(`${mp.tr} animasyonu uygulandı.`, `Applied ${mp.en} keyframes.`));
                        }}
                        className="min-h-[36px] rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1 text-[11px] font-bold text-[var(--ink)] hover:border-[#FF8A3D]"
                      >
                        {isTr ? mp.tr : mp.en}
                      </button>
                    ))}
                  </div>
                )}

                {selectedClip && selectedClip.keyframes.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {[...selectedClip.keyframes]
                      .sort((a, b) => a.timeOffsetSec - b.timeOffsetSec)
                      .map((kf) => (
                        <div
                          key={kf.id}
                          className="font-mono-num flex items-center overflow-hidden rounded-lg border border-[#FF8A3D]/40 bg-[#FF8A3D]/10 text-[11px] font-bold text-[#FF8A3D]"
                        >
                          <button
                            type="button"
                            onClick={() => seekTimelineTo(selectedClip.timelineStart + kf.timeOffsetSec)}
                            className="min-h-[36px] px-2.5 py-1 hover:bg-[#FF8A3D]/20"
                          >
                            ◆ {kf.timeOffsetSec.toFixed(1)}s · {kf.zoom.toFixed(1)}×
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              commitProject((prev) => ({
                                ...prev,
                                videoClips: prev.videoClips.map((c) =>
                                  c.id === selectedClip.id
                                    ? {...c, keyframes: c.keyframes.filter((k) => k.id !== kf.id)}
                                    : c
                                ),
                              }))
                            }
                            className="flex min-h-[36px] min-w-[32px] items-center justify-center border-l border-[#FF8A3D]/30 px-2 py-1 hover:text-rose-400"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      commitProject((prev) => ({
                        ...prev,
                        vfx: {...prev.vfx, stabilization: !prev.vfx.stabilization},
                      }))
                    }
                    className={`min-h-[36px] rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${
                      project.vfx.stabilization
                        ? 'border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--accent)]'
                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                    }`}
                  >
                    {tr('Titreşim Sabitleme', 'Stabilization')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: EXPORT SETTINGS (1-TAP PLATFORM PRESETS + NUMERIC SLIDERS + CODEC & FORMAT) */}
        {activeTab === 'export' && (
          <div className="space-y-3">
            {/* Strict Export Preflight Check + PNG Sequence ZIP */}
            {(() => {
              const warnings: string[] = [];
              if (project.videoClips.length === 0) {
                warnings.push(tr('Zaman çizelgesinde video klibi yok.', 'No video clips on timeline.'));
              }
              if (project.masterVolume > 100 && !project.masterMuted) {
                warnings.push(tr('Ana ses %100 üzerinde — kırpılma (clipping) oluşabilir.', 'Master volume > 100% — audio may clip.'));
              }
              if (project.exportSettings.resolution === '2160' && totalTimelineDur > 90) {
                warnings.push(tr('4K + uzun video mobil belleği zorlayabilir.', '4K + long duration may use high mobile RAM.'));
              }
              return (
                <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--muted)]">
                      {tr('Dışa Aktarım Ön Denetimi', 'Export Preflight Check')}
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                        warnings.length === 0
                          ? 'bg-[#34D399]/15 text-[#34D399]'
                          : 'bg-amber-500/15 text-amber-300'
                      }`}
                    >
                      {warnings.length === 0
                        ? tr('Sorun Yok', 'All Clear')
                        : tr(`${warnings.length} Uyarı`, `${warnings.length} Warning(s)`)}
                    </span>
                  </div>
                  {warnings.length > 0 && (
                    <ul className="space-y-1 text-[11px] text-amber-200/90">
                      {warnings.map((w) => (
                        <li key={w}>• {w}</li>
                      ))}
                    </ul>
                  )}
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                    <button
                      type="button"
                      onClick={() => void handleExportPngSequenceZip()}
                      className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#0E0E11] px-2.5 text-[10.5px] font-bold text-white/85 transition-colors hover:border-[var(--accent)]/50 hover:text-white"
                    >
                      <Download className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>{tr('PNG Dizisi (.ZIP)', 'PNG Seq (.ZIP)')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const edl = exportProjectToEdl(project);
                        const base = (project.projectName || 'morph-project').replace(/[^a-zA-Z0-9_-]/g, '_');
                        await saveOrDownloadBlob(new Blob([edl], {type: 'text/plain;charset=utf-8'}), `${base}.edl`);
                        notifyStatus(tr('CMX 3600 EDL dosyası indirildi.', 'Exported CMX 3600 EDL file.'));
                      }}
                      className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#0E0E11] px-2.5 text-[10.5px] font-bold text-white/85 transition-colors hover:border-[#38BDF8]/60 hover:text-[#38BDF8]"
                    >
                      <Download className="h-3.5 w-3.5 text-[#38BDF8]" />
                      <span>{tr('EDL Dışa Aktar (.edl)', 'Export EDL (.edl)')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const otio = exportProjectToOtioJson(project);
                        const base = (project.projectName || 'morph-project').replace(/[^a-zA-Z0-9_-]/g, '_');
                        await saveOrDownloadBlob(new Blob([otio], {type: 'application/json;charset=utf-8'}), `${base}.otio.json`);
                        notifyStatus(tr('OpenTimelineIO (.otio.json) indirildi.', 'Exported OpenTimelineIO (.otio.json).'));
                      }}
                      className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#0E0E11] px-2.5 text-[10.5px] font-bold text-white/85 transition-colors hover:border-[#34D399]/60 hover:text-[#34D399]"
                    >
                      <Download className="h-3.5 w-3.5 text-[#34D399]" />
                      <span>{tr('OTIO JSON (.otio)', 'OTIO JSON (.otio)')}</span>
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* [VE-17] In/Out Range Export Selector */}
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold text-[var(--ink)]">
                  {tr('In / Out Aralık Dışa Aktarma', 'In / Out Range Export')}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    commitProject((prev) => ({
                      ...prev,
                      inOutRange: {
                        inSec: prev.inOutRange?.inSec ?? 0,
                        outSec: prev.inOutRange?.outSec ?? totalTimelineDur,
                        enabled: !prev.inOutRange?.enabled,
                      },
                    }))
                  }
                  className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                    project.inOutRange?.enabled
                      ? 'border-[#34D399] bg-[#34D399]/18 text-[#34D399]'
                      : 'border-white/15 text-white/60'
                  }`}
                >
                  {project.inOutRange?.enabled ? tr('Aralık Aktif', 'Range ON') : tr('Tüm Zaman Çizelgesi', 'Full Timeline')}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    commitProject((prev) => {
                      const inSec = snapToFrame(playhead, prev.fps);
                      const curOut = prev.inOutRange?.outSec ?? totalTimelineDur;
                      return {
                        ...prev,
                        inOutRange: {
                          inSec,
                          outSec: curOut > inSec + 0.2 ? curOut : totalTimelineDur,
                          enabled: true,
                        },
                      };
                    })
                  }
                  className="font-mono-num min-h-[34px] rounded-lg border border-[#34D399]/45 bg-[#34D399]/12 px-2.5 text-[10.5px] font-bold text-[#34D399]"
                >
                  In: {formatSecondsShort(project.inOutRange?.inSec ?? 0)}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    commitProject((prev) => {
                      const outSec = Math.max(0.2, snapToFrame(playhead, prev.fps));
                      const curIn = prev.inOutRange?.inSec ?? 0;
                      return {
                        ...prev,
                        inOutRange: {
                          inSec: curIn < outSec - 0.2 ? curIn : 0,
                          outSec,
                          enabled: true,
                        },
                      };
                    })
                  }
                  className="font-mono-num min-h-[34px] rounded-lg border border-[#34D399]/45 bg-[#34D399]/12 px-2.5 text-[10.5px] font-bold text-[#34D399]"
                >
                  Out: {formatSecondsShort(project.inOutRange?.outSec ?? totalTimelineDur)}
                </button>
                {project.inOutRange?.enabled && (
                  <button
                    type="button"
                    onClick={() =>
                      commitProject((prev) => ({
                        ...prev,
                        inOutRange: {inSec: 0, outSec: totalTimelineDur, enabled: false},
                      }))
                    }
                    className="min-h-[34px] rounded-lg border border-white/15 bg-white/[0.05] px-2.5 text-[10.5px] font-bold text-white/70"
                  >
                    {tr('Sıfırla', 'Clear')}
                  </button>
                )}
              </div>
            </div>

            {/* [VE-20] Saved Export / Style / Watermark Templates */}
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 space-y-2">
              <span className="text-[11px] font-extrabold text-[var(--ink)]">
                {tr('Kayıtlı Export & Stil Şablonları', 'Saved Export & Style Templates')}
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={exportTemplateNameInput}
                  onChange={(e) => setExportTemplateNameInput(e.target.value)}
                  placeholder={tr('Şablon adı', 'Template name')}
                  className="min-h-[36px] min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleSaveExportTemplate}
                  className="min-h-[36px] shrink-0 rounded-lg border border-[#34D399]/45 bg-[#34D399]/15 px-3 text-[11px] font-bold text-[#34D399]"
                >
                  {tr('Şablon Kaydet', 'Save Template')}
                </button>
              </div>
              {savedExportTemplates.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {savedExportTemplates.map((tpl) => (
                    <div
                      key={tpl.id}
                      className="flex items-center gap-1 rounded-lg border border-white/12 bg-[#0E0E11] px-2 py-1"
                    >
                      <button
                        type="button"
                        onClick={() => handleApplyExportTemplate(tpl.id)}
                        className="text-[10.5px] font-bold text-white/90 hover:text-[var(--accent)]"
                      >
                        {tpl.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteExportTemplate(tpl.id)}
                        aria-label={tr('Şablonu sil', 'Delete template')}
                        className="text-white/45 hover:text-rose-400"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 1-Tap Platform Export Presets */}
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 space-y-2">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--muted)]">
                {tr('Hazır Platform Profilleri', 'One-Tap Platform Presets')}
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {(
                  [
                    {
                      id: 'reels',
                      labelTr: 'Instagram Reels',
                      labelEn: 'Instagram Reels',
                      sub: '9:16 · 1080p · 30',
                      aspect: '9:16' as AspectRatioPreset,
                      res: '1080' as ExportResolution,
                      fps: 30,
                      crf: '23' as ExportQualityCrf,
                      bitrate: '192k' as const,
                      fmt: 'mp4' as const,
                    },
                    {
                      id: 'tiktok60',
                      labelTr: 'TikTok 60fps',
                      labelEn: 'TikTok 60fps',
                      sub: '9:16 · 1080p · 60',
                      aspect: '9:16' as AspectRatioPreset,
                      res: '1080' as ExportResolution,
                      fps: 60,
                      crf: '23' as ExportQualityCrf,
                      bitrate: '192k' as const,
                      fmt: 'mp4' as const,
                    },
                    {
                      id: 'youtube',
                      labelTr: 'YouTube HD',
                      labelEn: 'YouTube HD',
                      sub: '16:9 · 1080p · 30',
                      aspect: '16:9' as AspectRatioPreset,
                      res: '1080' as ExportResolution,
                      fps: 30,
                      crf: '18' as ExportQualityCrf,
                      bitrate: '256k' as const,
                      fmt: 'mp4' as const,
                    },
                    {
                      id: 'whatsapp',
                      labelTr: 'WhatsApp (<16MB)',
                      labelEn: 'WhatsApp (<16MB)',
                      sub: '720p · 24 · Hafif',
                      aspect: null,
                      res: '720' as ExportResolution,
                      fps: 24,
                      crf: '28' as ExportQualityCrf,
                      bitrate: '128k' as const,
                      fmt: 'mp4' as const,
                    },
                    {
                      id: '4k',
                      labelTr: 'YouTube 4K',
                      labelEn: 'YouTube 4K',
                      sub: '2160p · 30 · HQ',
                      aspect: '16:9' as AspectRatioPreset,
                      res: '2160' as ExportResolution,
                      fps: 30,
                      crf: '18' as ExportQualityCrf,
                      bitrate: '320k' as const,
                      fmt: 'mp4' as const,
                    },
                    {
                      id: 'gif',
                      labelTr: 'GIF Döngüsü',
                      labelEn: 'GIF Loop',
                      sub: '480p · 15fps · GIF',
                      aspect: null,
                      res: '480' as ExportResolution,
                      fps: 15,
                      crf: '28' as ExportQualityCrf,
                      bitrate: '128k' as const,
                      fmt: 'gif' as const,
                    },
                  ] as const
                ).map((preset) => {
                  const isActive =
                    project.exportSettings.format === preset.fmt &&
                    project.exportSettings.resolution === preset.res &&
                    project.exportSettings.fps === preset.fps &&
                    project.exportSettings.qualityCrf === preset.crf &&
                    (!preset.aspect || project.aspectRatio === preset.aspect);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        commitProject((prev) => ({
                          ...prev,
                          aspectRatio: preset.aspect ?? prev.aspectRatio,
                          fps: preset.fps,
                          exportSettings: {
                            ...prev.exportSettings,
                            resolution: preset.res,
                            fps: preset.fps,
                            qualityCrf: preset.crf,
                            audioBitrate: preset.bitrate,
                            format: preset.fmt,
                          },
                        }));
                        notifyStatus(
                          tr(
                            `${preset.labelTr} dışa aktarma profili uygulandı.`,
                            `Applied ${preset.labelEn} export preset.`
                          )
                        );
                      }}
                      className={`flex flex-col items-start rounded-lg border px-2.5 py-2 text-left transition-colors ${
                        isActive
                          ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--ink)]'
                          : 'border-[var(--line)] bg-[var(--inset)] text-[var(--ink)] hover:border-[var(--accent)]/50'
                      }`}
                    >
                      <span className="text-[11px] font-extrabold leading-tight">
                        {isTr ? preset.labelTr : preset.labelEn}
                      </span>
                      <span className="font-mono-num mt-0.5 text-[9.5px] font-semibold text-[var(--muted)]">
                        {preset.sub}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 space-y-4">
              {/* Numeric Export Sliders */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* Resolution Slider */}
                <div className="space-y-1">
                  <NleSlider
                    label={tr('Çözünürlük', 'Resolution')}
                    value={resIdx}
                    min={0}
                    max={EXPORT_RESOLUTION_STEPS.length - 1}
                    step={1}
                    defaultValue={EXPORT_RESOLUTION_STEPS.length - 1}
                    valueText={
                      isTr
                        ? EXPORT_RESOLUTION_STEPS[resIdx].labelTr
                        : EXPORT_RESOLUTION_STEPS[resIdx].labelEn
                    }
                    onChange={(idx) => {
                      const picked = EXPORT_RESOLUTION_STEPS[Math.round(idx)];
                      if (!picked) return;
                      commitProject((prev) => ({
                        ...prev,
                        exportSettings: {...prev.exportSettings, resolution: picked.id},
                      }));
                    }}
                  />
                  <div className="font-mono-num flex justify-between px-0.5 text-[9px] font-semibold text-[var(--muted)]">
                    {EXPORT_RESOLUTION_STEPS.map((r) => (
                      <span
                        key={r.id}
                        className={
                          project.exportSettings.resolution === r.id
                            ? 'font-extrabold text-[var(--accent)]'
                            : ''
                        }
                      >
                        {isTr ? r.labelTr : r.labelEn}
                      </span>
                    ))}
                  </div>
                </div>

                {/* 1-by-1 FPS Slider (12 to 60 FPS, step 1) + fine -1/+1 buttons */}
                <div className="space-y-1">
                  <div className="flex items-end gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        commitProject((prev) => {
                          const nextFps = Math.max(12, Math.round(prev.exportSettings.fps) - 1);
                          return {
                            ...prev,
                            fps: nextFps,
                            exportSettings: {...prev.exportSettings, fps: nextFps},
                          };
                        })
                      }
                      aria-label="-1 FPS"
                      className="mb-0.5 flex h-[var(--ve-btn-size,36px)] w-[var(--ve-btn-size,36px)] shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--ink)]"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <div className="min-w-0 flex-1">
                      <NleSlider
                        label={tr('Kare Hızı (FPS)', 'Frame Rate (FPS)')}
                        value={project.exportSettings.fps}
                        min={12}
                        max={60}
                        step={1}
                        defaultValue={30}
                        valueText={`${project.exportSettings.fps} FPS`}
                        onChange={(val) => {
                          const nextFps = Math.min(60, Math.max(12, Math.round(val)));
                          commitProject((prev) => ({
                            ...prev,
                            fps: nextFps,
                            exportSettings: {...prev.exportSettings, fps: nextFps},
                          }));
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        commitProject((prev) => {
                          const nextFps = Math.min(60, Math.round(prev.exportSettings.fps) + 1);
                          return {
                            ...prev,
                            fps: nextFps,
                            exportSettings: {...prev.exportSettings, fps: nextFps},
                          };
                        })
                      }
                      aria-label="+1 FPS"
                      className="mb-0.5 flex h-[var(--ve-btn-size,36px)] w-[var(--ve-btn-size,36px)] shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--ink)]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="font-mono-num flex justify-between px-7 text-[9px] font-semibold text-[var(--muted)]">
                    <span>12</span>
                    <span>24</span>
                    <span>30</span>
                    <span>48</span>
                    <span>60 FPS</span>
                  </div>
                </div>

                {/* Video Bitrate / Quality Slider */}
                <div className="space-y-1">
                  <NleSlider
                    label={tr('Video Bitrate / Kalite', 'Video Quality')}
                    value={qualIdx}
                    min={0}
                    max={EXPORT_QUALITY_STEPS.length - 1}
                    step={1}
                    defaultValue={1}
                    valueText={
                      isTr
                        ? EXPORT_QUALITY_STEPS[qualIdx].labelTr
                        : EXPORT_QUALITY_STEPS[qualIdx].labelEn
                    }
                    onChange={(idx) => {
                      const picked = EXPORT_QUALITY_STEPS[Math.round(idx)];
                      if (!picked) return;
                      commitProject((prev) => ({
                        ...prev,
                        exportSettings: {...prev.exportSettings, qualityCrf: picked.id},
                      }));
                    }}
                  />
                  <div className="flex justify-between px-0.5 text-[9px] font-semibold text-[var(--muted)]">
                    {EXPORT_QUALITY_STEPS.map((q) => (
                      <span
                        key={q.id}
                        className={
                          project.exportSettings.qualityCrf === q.id
                            ? 'font-extrabold text-[var(--accent)]'
                            : ''
                        }
                      >
                        {isTr ? q.labelTr : q.labelEn}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Audio Bitrate Slider */}
                <div className="space-y-1">
                  <NleSlider
                    label={tr('Ses Kalitesi (Bitrate)', 'Audio Bitrate')}
                    value={audioBitIdx}
                    min={0}
                    max={EXPORT_AUDIO_BITRATES.length - 1}
                    step={1}
                    defaultValue={1}
                    valueText={EXPORT_AUDIO_BITRATES[audioBitIdx]}
                    onChange={(idx) => {
                      const picked = EXPORT_AUDIO_BITRATES[Math.round(idx)];
                      if (!picked) return;
                      commitProject((prev) => ({
                        ...prev,
                        exportSettings: {...prev.exportSettings, audioBitrate: picked},
                      }));
                    }}
                  />
                  <div className="font-mono-num flex justify-between px-0.5 text-[9px] font-semibold text-[var(--muted)]">
                    {EXPORT_AUDIO_BITRATES.map((ab) => (
                      <span
                        key={ab}
                        className={
                          project.exportSettings.audioBitrate === ab
                            ? 'font-extrabold text-[var(--accent)]'
                            : ''
                        }
                      >
                        {ab}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Non-numeric Selectors: Format & Video Codec */}
              <div className="grid grid-cols-1 gap-3 border-t border-[var(--line)] pt-3 sm:grid-cols-2">
                <div>
                  <p className="mb-1.5 text-[11px] font-bold text-[var(--muted)]">
                    {tr('Format', 'Format')}
                  </p>
                  <div className="grid grid-cols-5 gap-1">
                    {(['mp4', 'mov', 'webm', 'mkv', 'gif'] as ExportFormat[]).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() =>
                          commitProject((prev) => ({
                            ...prev,
                            exportSettings: {...prev.exportSettings, format: fmt},
                          }))
                        }
                        className={`rounded-lg border py-1.5 text-[11px] font-bold uppercase ${
                          project.exportSettings.format === fmt
                            ? 'morph-accent-solid border-transparent'
                            : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                        }`}
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-[11px] font-bold text-[var(--muted)]">Video Codec</p>
                  {project.exportSettings.format === 'gif' ? (
                    <div className="rounded-lg border border-[var(--line)] bg-[var(--inset)] px-3 py-1.5 text-center text-[11px] font-bold text-[var(--muted)]">
                      GIF (Palette)
                    </div>
                  ) : project.exportSettings.format === 'webm' ? (
                    <div className="rounded-lg border border-[var(--line)] bg-[var(--inset)] px-3 py-1.5 text-center text-[11px] font-bold text-[var(--muted)]">
                      VP8 (WebM)
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          {id: 'h264', label: 'H.264 (AVC)'},
                          {id: 'h265', label: 'H.265 (HEVC)'},
                        ] as {id: ExportCodec; label: string}[]
                      ).map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() =>
                            commitProject((prev) => ({
                              ...prev,
                              exportSettings: {...prev.exportSettings, codec: c.id},
                            }))
                          }
                          className={`rounded-lg border py-1.5 text-[11px] font-bold ${
                            project.exportSettings.codec === c.id
                              ? 'morph-accent-solid border-transparent'
                              : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                          }`}
                        >
                          {c.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* [VE-12 & VE-19] Pro Encoding: Bitrate (Mbps), Encoder Speed Profile, -14 LUFS, Lossless Copy, HW Codec */}
              <div className="space-y-3 border-t border-[var(--line)] pt-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <NleSlider
                    label={tr('Özel Video Bitrate (Mbps)', 'Explicit Video Bitrate (Mbps)')}
                    value={project.exportSettings.bitrateMbps ?? 0}
                    min={0}
                    max={40}
                    step={2}
                    defaultValue={0}
                    valueText={
                      (project.exportSettings.bitrateMbps ?? 0) > 0
                        ? `${project.exportSettings.bitrateMbps} Mbps`
                        : tr('Otomatik (CRF)', 'Auto (CRF)')
                    }
                    onChange={(mbps) =>
                      commitProject((prev) => ({
                        ...prev,
                        exportSettings: {...prev.exportSettings, bitrateMbps: mbps},
                      }))
                    }
                  />
                  <div>
                    <p className="mb-1.5 text-[11px] font-bold text-[var(--muted)]">
                      {tr('Kodlayıcı Hız Profili', 'Encoder Speed Profile')}
                    </p>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          {id: 'ultrafast', label: tr('Çok Hızlı', 'Ultrafast')},
                          {id: 'veryfast', label: tr('Dengeli', 'Veryfast')},
                          {id: 'fast', label: tr('Yüksek Kalite', 'Fast HQ')},
                        ] as const
                      ).map((pr) => (
                        <button
                          key={pr.id}
                          type="button"
                          onClick={() =>
                            commitProject((prev) => ({
                              ...prev,
                              exportSettings: {...prev.exportSettings, encoderPreset: pr.id},
                            }))
                          }
                          className={`min-h-[34px] rounded-lg border px-1.5 text-[10.5px] font-bold ${
                            (project.exportSettings.encoderPreset ?? 'ultrafast') === pr.id
                              ? 'morph-accent-solid border-transparent'
                              : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                          }`}
                        >
                          {pr.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      commitProject((prev) => ({
                        ...prev,
                        audioDsp: {
                          ...(prev.audioDsp ?? DEFAULT_AUDIO_DSP),
                          loudnormLufs14: !prev.audioDsp?.loudnormLufs14,
                        },
                      }))
                    }
                    className={`min-h-[34px] rounded-lg border px-2.5 text-[10.5px] font-bold ${
                      project.audioDsp?.loudnormLufs14
                        ? 'border-[#38BDF8] bg-[#38BDF8]/18 text-[#38BDF8]'
                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                    }`}
                  >
                    {tr('-14 LUFS Loudnorm', '-14 LUFS Loudnorm')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      commitProject((prev) => ({
                        ...prev,
                        exportSettings: {
                          ...prev.exportSettings,
                          losslessFastCut: !prev.exportSettings.losslessFastCut,
                        },
                      }))
                    }
                    className={`min-h-[34px] rounded-lg border px-2.5 text-[10.5px] font-bold ${
                      project.exportSettings.losslessFastCut
                        ? 'border-[#34D399] bg-[#34D399]/18 text-[#34D399]'
                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                    }`}
                  >
                    {tr('Kayıpsız Hızlı Kesim (-c copy)', 'Lossless Smart Cut (-c copy)')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nextEnabled = !Boolean(loadPrefs().veHardwareEncodeEnabled);
                      savePrefs({...loadPrefs(), veHardwareEncodeEnabled: nextEnabled});
                      window.dispatchEvent(
                        new CustomEvent('morph:prefs-sync', {
                          detail: {veHardwareEncodeEnabled: nextEnabled},
                        })
                      );
                      commitProject((prev) => ({
                        ...prev,
                        exportSettings: {
                          ...prev.exportSettings,
                          useHwCodec: nextEnabled,
                        },
                      }));
                    }}
                    className={`min-h-[34px] rounded-lg border px-2.5 text-[10.5px] font-bold ${
                      loadPrefs().veHardwareEncodeEnabled
                        ? 'border-amber-400 bg-amber-500/18 text-amber-300'
                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                    }`}
                  >
                    {tr('Donanım Hızlandırma (MediaCodec)', 'Hardware Acceleration (MediaCodec)')}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-3 py-2">
                <div className="text-xs">
                  <span className="text-[var(--muted)]">
                    {tr('Tahmini Boyut:', 'Estimated Size:')}{' '}
                  </span>
                  <span className="font-mono-num font-extrabold text-[var(--accent)]">
                    ~{formatBytes(estimatedBytes)}
                  </span>
                  <span className="font-mono-num ml-2 text-[11px] text-[var(--muted)]">
                    ({formatSecondsShort(totalTimelineDur)} · {project.exportSettings.fps} FPS ·{' '}
                    {project.exportSettings.format.toUpperCase()})
                  </span>
                </div>

                <button
                  type="button"
                  disabled={isPreparingExport || project.videoClips.length === 0}
                  onClick={() => void executeExport('export')}
                  className="morph-accent-btn flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-extrabold shadow-md transition-transform active:scale-[0.98] disabled:opacity-60"
                >
                  <Check className="h-4 w-4" />
                  <span>
                    {isPreparingExport
                      ? tr('Hazırlanıyor…', 'Preparing…')
                      : tr('Videoyu Dışa Aktar', 'Render & Export Video')}
                  </span>
                </button>
              </div>
            </div>

            {/* Live Safe-Bounded Studio Control Sizing Card */}
            {onChangeVideoEditorSizing && (() => {
              const detectedVeDevice = computeDeviceOptimalVeSizing();
              const isDeviceOptimized =
                veSizing.dockTabHeight === detectedVeDevice.sizing.dockTabHeight &&
                veSizing.controlBtnSize === detectedVeDevice.sizing.controlBtnSize &&
                veSizing.colorSwatchSize === detectedVeDevice.sizing.colorSwatchSize &&
                veSizing.watermarkGridHeight === detectedVeDevice.sizing.watermarkGridHeight &&
                veSizing.utilityBarHeight === detectedVeDevice.sizing.utilityBarHeight &&
                veSizing.timelineSidePadding === detectedVeDevice.sizing.timelineSidePadding;
              const isManualCustom =
                veSizing.dockTabHeight !== DEFAULT_VE_SIZING.dockTabHeight ||
                veSizing.controlBtnSize !== DEFAULT_VE_SIZING.controlBtnSize ||
                veSizing.colorSwatchSize !== DEFAULT_VE_SIZING.colorSwatchSize ||
                veSizing.watermarkGridHeight !== DEFAULT_VE_SIZING.watermarkGridHeight ||
                veSizing.utilityBarHeight !== DEFAULT_VE_SIZING.utilityBarHeight ||
                veSizing.timelineSidePadding !== DEFAULT_VE_SIZING.timelineSidePadding;
              const veFields = [
                {key: 'dockTabHeight', label: tr('Alt Stüdyo Simgeleri', 'Bottom Dock Icons')},
                {key: 'controlBtnSize', label: tr('Editör & Pencere Butonları', 'Editor & Popup Buttons')},
                {key: 'colorSwatchSize', label: tr('Renk Seçim Noktaları', 'Color Swatch Dots')},
                {key: 'watermarkGridHeight', label: tr('Filigran Konum Izgarası', 'Watermark Position Grid')},
                {key: 'utilityBarHeight', label: tr('Alt Hızlı Araç Çubuğu', 'Bottom Quick Utility Bar')},
                {key: 'timelineSidePadding', label: tr('Zaman Çizelgesi Yan Boşluğu', 'Timeline Side Margin')},
              ] as const;
              return (
                <div className="space-y-2.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-[var(--ink)]">
                        {tr('Stüdyo Kontrol Boyutları', 'Studio Control Sizes')}
                      </p>
                      <p className="mt-0.5 text-[10.5px] leading-snug text-[var(--muted)]">
                        {tr(
                          'Kontrol ve dokunma alanlarını güvenli sınırlar içinde ayarlar.',
                          'Adjusts controls cleanly within layout-safe bounds.'
                        )}
                      </p>
                    </div>
                    {isManualCustom && (
                      <button
                        type="button"
                        onClick={() => onChangeVideoEditorSizing(DEFAULT_VE_SIZING)}
                        className="flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2 text-[10.5px] font-bold text-[var(--accent)] hover:border-[var(--accent)]"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>{tr('Sıfırla', 'Reset')}</span>
                      </button>
                    )}
                  </div>

                  {/* 1-Tap Device Optimization Button */}
                  <button
                    type="button"
                    onClick={() => {
                      const res = onOptimizeVideoEditorSizing
                        ? onOptimizeVideoEditorSizing()
                        : (() => {
                            const opt = computeDeviceOptimalVeSizing();
                            onChangeVideoEditorSizing(opt.sizing);
                            return opt;
                          })();
                      notifyStatus(
                        tr(
                          `Cihaza optimize edildi: ${res.profileTr} (${res.viewportWidthPx}px)`,
                          `Optimized for device: ${res.profileEn} (${res.viewportWidthPx}px)`
                        )
                      );
                    }}
                    className={`flex min-h-[46px] w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors active:scale-[0.99] ${
                      isDeviceOptimized
                        ? 'border-[var(--accent)]/45 bg-[var(--accent-soft)]/35'
                        : 'border-[var(--line)] bg-[var(--inset)] hover:border-[var(--accent)]/50'
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                          isDeviceOptimized
                            ? 'bg-[var(--accent)]/20 text-[var(--accent)]'
                            : 'bg-[var(--surface)] text-[var(--accent)]'
                        }`}
                      >
                        <Smartphone className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0">
                        <p className="whitespace-nowrap text-[11px] font-bold leading-snug text-[var(--ink)]">
                          {tr('Cihaza Göre Optimize Et', 'Optimize for This Device')}
                        </p>
                        <p className="whitespace-nowrap text-[10px] leading-snug text-[var(--muted)]">
                          {tr(detectedVeDevice.profileTr, detectedVeDevice.profileEn)}
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono-num">{detectedVeDevice.viewportWidthPx}px</span>
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1 text-[10.5px] font-bold text-[var(--accent)]">
                      {isDeviceOptimized ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>{tr('Uygulandı', 'Applied')}</span>
                        </>
                      ) : (
                        <>
                          <span>{tr('Uygula', 'Apply')}</span>
                          <ChevronRight className="h-3.5 w-3.5" />
                        </>
                      )}
                    </div>
                  </button>

                  <div className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] p-1">
                    {(
                      [
                        {label: tr('Kompakt', 'Compact'), vals: VE_SIZING_PRESETS.compact},
                        {label: tr('Varsayılan', 'Default'), vals: VE_SIZING_PRESETS.default},
                        {label: tr('Büyük', 'Large'), vals: VE_SIZING_PRESETS.large},
                      ] as const
                    ).map((p) => {
                      const isActive =
                        veSizing.dockTabHeight === p.vals.dockTabHeight &&
                        veSizing.controlBtnSize === p.vals.controlBtnSize &&
                        veSizing.colorSwatchSize === p.vals.colorSwatchSize &&
                        veSizing.watermarkGridHeight === p.vals.watermarkGridHeight &&
                        veSizing.utilityBarHeight === p.vals.utilityBarHeight &&
                        veSizing.timelineSidePadding === p.vals.timelineSidePadding;
                      return (
                        <button
                          key={p.label}
                          type="button"
                          aria-pressed={isActive}
                          onClick={() => onChangeVideoEditorSizing(p.vals)}
                          className={`min-h-[34px] rounded-lg border px-2 text-[11px] font-bold whitespace-nowrap transition-colors ${
                            isActive
                              ? 'border-[var(--accent)]/60 bg-[var(--surface)] text-[var(--accent)] shadow-xs'
                              : 'border-transparent bg-transparent text-[var(--muted)] hover:text-[var(--ink)]'
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--line)]/55 sm:grid-cols-2">
                    {veFields.map(({key, label}) => {
                      const b = VE_SIZING_BOUNDS[key];
                      const cur = veSizing[key];
                      return (
                        <div
                          key={key}
                          className="space-y-1.5 bg-[var(--inset)] px-3 py-2.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-[10.5px]">
                            <span className="truncate font-semibold text-[var(--ink)]">{label}</span>
                            <span className="font-mono-num shrink-0 font-bold text-[var(--accent)]">
                              {cur}px
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={cur <= b.min}
                              aria-label={`${label} -`}
                              onClick={() =>
                                onChangeVideoEditorSizing({[key]: Math.max(b.min, cur - b.step)})
                              }
                              className="flex h-[34px] w-[34px] min-h-[34px] min-w-[34px] shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] disabled:opacity-35"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <input
                              type="range"
                              aria-label={label}
                              min={b.min}
                              max={b.max}
                              step={b.step}
                              value={cur}
                              onChange={(e) =>
                                onChangeVideoEditorSizing({[key]: Number(e.target.value)})
                              }
                              style={{
                                '--nle-pct': `${Math.max(0, Math.min(100, ((cur - b.min) / Math.max(1, b.max - b.min)) * 100))}%`,
                              } as React.CSSProperties}
                              className="morph-nle-range flex-1"
                            />
                            <button
                              type="button"
                              disabled={cur >= b.max}
                              aria-label={`${label} +`}
                              onClick={() =>
                                onChangeVideoEditorSizing({[key]: Math.min(b.max, cur + b.step)})
                              }
                              className="flex h-[34px] w-[34px] min-h-[34px] min-w-[34px] shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] disabled:opacity-35"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {onChangeVeUtilityDockAlign && (
                    <div className="space-y-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] p-2.5">
                      <p className="text-[10.5px] font-bold text-[var(--ink)]">
                        {tr('Hızlı Araç Çubuğu Konumu', 'Quick Utility Bar Position')}
                      </p>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            {id: 'left', label: tr('Sol Yan (Sağa Açılır)', 'Left Side (Opens Right)'), Icon: PanelLeftOpen},
                            {id: 'center', label: tr('Alt Orta (Yukarı Açılır)', 'Bottom Center (Opens Up)'), Icon: PanelBottomOpen},
                            {id: 'right', label: tr('Sağ Yan (Sola Açılır)', 'Right Side (Opens Left)'), Icon: PanelRightOpen},
                          ] as const
                        ).map(({id, label, Icon}) => {
                          const active = veUtilityDockAlign === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              aria-pressed={active}
                              aria-label={label}
                              title={label}
                              onClick={() => onChangeVeUtilityDockAlign(id)}
                              className={`flex min-h-[34px] items-center justify-center rounded-lg border px-2 transition-colors ${
                                active
                                  ? 'border-[var(--accent)]/60 bg-[var(--surface)] text-[var(--accent)] shadow-xs'
                                  : 'border-transparent bg-transparent text-[var(--muted)] hover:text-[var(--ink)]'
                              }`}
                            >
                              <Icon className="h-4 w-4" />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        )}
        </div>
      </div>
    );
  };

  const hasActiveWatermark = Boolean(project.watermark && project.watermark.mode !== 'none');

  const studioHeaderNode = (
    <StudioHeader
      isTr={isTr}
      projectName={project.projectName}
      targetWidth={targetDimensions.w}
      targetHeight={targetDimensions.h}
      fps={project.fps}
      isProxyEnabled={isProxyEnabled}
      isGeneratingProxy={isGeneratingProxy}
      proxyProgress={proxyProgress}
      proxyRecommended={proxyRecommendation.recommended}
      proxyReason={tr(proxyRecommendation.reasonTr, proxyRecommendation.reasonEn)}
      compareOriginal={compareOriginal}
      splitCompareEnabled={splitCompareEnabled}
      hasUnsavedChanges={hasUnsavedChanges}
      showGrid={showGrid}
      showSafeArea={showSafeArea}
      showMobileGridBtn={expVideoMobileGridInHeader}
      isPortraitMode={isPortraitMode}
      isCompactLandscape={isCompactLandscape}
      onBack={handleRequestExit}
      onSaveProject={() => void handleSaveProject()}
      onOpenProjects={() => {
        setSavedProjects(loadSavedNleProjects());
        setShowProjectsModal(true);
      }}
      onToggleProxy={() => void handleToggleProxyPreview()}
      onSetCompareOriginal={setCompareOriginal}
      onToggleSplitCompare={() => setSplitCompareEnabled((s) => !s)}
      onToggleGrid={() => setShowGrid((g) => !g)}
      onToggleSafeArea={() => setShowSafeArea((s) => !s)}
      onToggleOrientation={toggleOrientationLock}
      onOpenShortcuts={isDesktopWeb ? () => setShowShortcutsModal(true) : undefined}
      onOpenCascadingLauncher={
        expAltLauncher && (!effectiveArmadilloReel || !isPortraitMode)
          ? () => setExpEditorLauncherOpen(true)
          : undefined
      }
      onOpenVideoExtras={() => setShowVideoExtras(true)}
      onExport={() => setShowExportConfirm(true)}
    />
  );

  const previewMonitorNode = (
    <PreviewMonitor
      isTr={isTr}
      project={project}
      videoMeta={videoMeta}
      videoRef={videoRef}
      v2VideoRef={v2VideoRef}
      compareVideoRef={compareVideoRef}
      previewStageRef={previewStageRef}
      animStageRef={animStageRef}
      fxClips={project.fxClips}
      activePreviewVideoSrc={activePreviewVideoSrc}
      activeV2VideoSrc={activeV2VideoSrc}
      blurBgVideoSrc={activePreviewVideoSrc}
      playhead={playhead}
      totalTimelineDur={totalTimelineDur}
      isPlaying={isPlaying}
      isInGap={isInGap}
      isPortraitMode={isPortraitMode}
      isCompactLandscape={isCompactLandscape}
      isInspectorOpen={isInspectorOpen}
      isExpandedWheelMode={isExpandedWheelMode}
      expArmadilloReel={effectiveArmadilloReel}
      armadilloFoldProgress={armadilloFold}
      isFullscreenPreview={isFullscreenPreview}
      previewHeightVh={previewHeightVh}
      isResizingPreview={isResizingPreview || isSnappingPreview}
      expVeUnlimitedPanelTop={expVeUnlimitedPanelTop}
      expVeSmartInspectorPreview={expVeSmartInspectorPreview}
      inspectorTopLiftVh={inspectorTopLiftVh}
      isResizingInspector={isResizingInspector}
      showFloorLock={
        isPortraitMode &&
        !isFullscreenPreview &&
        !isInspectorOpen &&
        (!effectiveArmadilloReel || isExpandedWheelMode) &&
        (floorLockVisible ||
          (previewHeightVh >= armadilloFoldRange.maxFitVh - 0.8 &&
            previewHeightVh <= armadilloFoldRange.maxFitVh + 0.8))
      }
      floorLockUnlocked={floorUnlockActive}
      floorLockBumpTick={floorLockBumpTick}
      onUnlockPreviewFloor={handleUnlockPreviewFloor}
      onLockPreviewFloor={handleLockPreviewFloor}
      onStartUnlockedResize={(clientY) => startPreviewResizeFromY(clientY, true)}
      compareOriginal={compareOriginal}
      splitCompareEnabled={splitCompareEnabled}
      splitComparePct={splitComparePct}
      showGrid={showGrid}
      showSafeArea={showSafeArea}
      showMobileMuteBtn={expVideoMobileMuteInTransport}
      isCropTabActive={activeTab === 'transform' && (!isPortraitMode || isInspectorOpen)}
      isWatermarkTabActive={activeTab === 'fx' && fxPanelSection === 'watermark'}
      freePositionMode={freePositionMode}
      snapCenterGuides={snapCenterGuides}
      trackVisibility={trackVisibility}
      selectedClip={selectedClip}
      selectedTextId={selectedTextId}
      activeTimelineClip={activeTimelineClip ?? undefined}
      activeV2Clip={activeV2Clip ?? undefined}
      activePipClips={activePipClips}
      resolveClipVideoSrc={resolveClipVideoSrc}
      activeTextOverlays={activeTextOverlays}
      interpolatedKeyframe={interpolatedKeyframe}
      evaluatedTransition={evaluatedTransition}
      evaluatedClipAnim={evaluatedClipAnim}
      cssFilter={cssFilter}
      previewTransform={previewTransform}
      transitionUnderlayCanvasRef={transitionUnderlayCanvasRef}
      showTransitionUnderlay={showTransitionUnderlay}
      outgoingCssFilter={outgoingCssFilter}
      outgoingTransform={outgoingTransform}
      statusBanner={statusBanner}
      canUndo={canUndo}
      canRedo={canRedo}
      hasKeyframeAtPlayhead={hasKeyframeAtPlayhead}
      onTogglePlay={togglePlay}
      onLoadedMetadata={handleLoadedMetadata}
      onVideoFrameReady={handleVideoFrameReady}
      onTimeUpdate={() => handleTimeUpdate(false)}
      onEnded={handleVideoEnded}
      onSetPlaying={(playing) => {
        if (
          !playing &&
          (suppressVideoPauseRef.current ||
            isSpecialClockActiveRef.current ||
            seamHopLockRef.current ||
            Boolean(pendingSourceSeekRef.current?.autoplay) ||
            Boolean(videoRef.current?.ended && isPlaying))
        ) {
          return;
        }
        if (!playing) {
          syncPlayheadFromLiveVideo();
        }
        setIsPlaying(playing);
      }}
      isLargeVideo={isLargeSourceVideo && !isProxyEnabled}
      playbackError={videoPlaybackError}
      isGeneratingProxy={isGeneratingProxy}
      proxyProgress={proxyProgress}
      onVideoError={(msg) => {
        setIsPlaying(false);
        setVideoPlaybackError(msg);
      }}
      onGenerateProxy={() => void handleToggleProxyPreview()}
      onToggleFreePositionMode={handleToggleFreePositionMode}
      onResetCanvasPosition={handleResetCanvasPosition}
      onStartVideoCanvasDrag={startVideoCanvasDrag}
      onStartTextDrag={startTextDrag}
      onStartCropDrag={startCropDrag}
      onStartPipDrag={startPipDrag}
      onStartWatermarkDrag={startWatermarkDrag}
      onStartWatermarkScale={startWatermarkScale}
      onChangeWatermarkScale={handleWatermarkScaleChange}
      onResetWatermarkTransform={handleResetWatermarkTransform}
      expFxHoldCompare={expFxHoldCompare}
      expFxWatermarkSafeZone={expFxWatermarkSafeZone}
      onChangeSplitComparePct={setSplitComparePct}
      onStartPreviewResize={startPreviewResize}
      onCyclePreviewHeight={cyclePreviewHeight}
      onToggleFullscreen={() => setIsFullscreenPreview((f) => !f)}
      onSeekTimelineTo={seekTimelineTo}
      onStepFrame={stepFrame}
      onUndo={handleUndo}
      onRedo={handleRedo}
      onQuickToggleKeyframe={handleQuickToggleKeyframe}
      onToggleMute={() => commitProject((prev) => ({...prev, masterMuted: !prev.masterMuted}))}
      onCaptureSnapshot={() => void executeExport('snapshot')}
      selectedShapeId={selectedShapeId}
      onSelectShape={setSelectedShapeId}
      onStartShapeDrag={startShapeDrag}
    />
  );

  const multiTrackTimelineNode = (
    <MultiTrackTimeline
      isTr={isTr}
      project={project}
      playhead={playhead}
      totalTimelineDur={totalTimelineDur}
      canvasDuration={canvasDuration}
      sourceDuration={duration || totalTimelineDur}
      timelineZoom={timelineZoom}
      selectedLayerType={selectedLayerType}
      activeDragLaneHint={activeDragLaneHint}
      selectedClip={selectedClip}
      selectedTextId={selectedTextId}
      selectedAudioId={selectedAudioId}
      fxClips={project.fxClips}
      selectedFxClipId={selectedFxClipId}
      onSelectFxClip={(fxId) => {
        setSelectedFxClipId(fxId);
        setReplacingFxClipId(null);
      }}
      onMoveFxClip={handleMoveFxClip}
      onTrimFxClip={handleTrimFxClip}
      onCommitFxDrag={commitDragSnapshot}
      onDeleteFxClip={handleDeleteFxClip}
      onResizeClipAnimDuration={handleResizeClipAnimDuration}
      onOpenClipAnimation={(clipId) => {
        setSelectedClipId(clipId);
        setSelectedLayerType('video');
        openEditorTab('fx', 'animation', true);
      }}
      thumbnails={thumbnails}
      mediaSources={filmstripSources}
      waveformBars={waveformBars}
      waveformStatus={waveformStatus}
      isPortraitMode={isPortraitMode}
      isCompactLandscape={isCompactLandscape}
      landscapeTimelineState={landscapeTimelineState}
      onSetLandscapeTimelineState={setLandscapeTimelineState}
      isInspectorOpen={isInspectorOpen}
      isExpandedWheelMode={isExpandedWheelMode}
      freeTimelineMode={freeTimelineMode}
      expTimelineAudioLayoutEnabled={expTimelineAudioLayoutEnabled}
      expTimelineAudioLayoutMode={expTimelineAudioLayoutMode}
      onChangeTimelineAudioLayoutMode={onChangeTimelineAudioLayoutMode}
      expTimelineWaveformStyleEnabled={expTimelineWaveformStyleEnabled}
      expTimelineWaveformStyle={expTimelineWaveformStyle}
      onChangeTimelineWaveformStyle={onChangeTimelineWaveformStyle}
      compactTimeline={compactTimeline}
      sideHandleTrimMode={sideHandleTrimMode}
      onToggleSideHandleTrimMode={() => {
        setSideHandleTrimMode((prev) => {
          const next = !prev;
          notifyStatus(
            next
              ? tr(
                  'Kenar kırpma modu açık — yan tutamaçlar artık kırpar.',
                  'Edge trim mode ON — side handles now trim clips.'
                )
              : tr(
                  'Yakınlaştırma modu — yan tutamaçlar zaman çizelgesini ölçekler.',
                  'Zoom mode — side handles now zoom timeline.'
                )
          );
          return next;
        });
      }}
      snapGuideTime={snapGuideTime}
      trackVisibility={trackVisibility}
      timelineScrollRef={timelineScrollRef}
      timelineTrackRef={timelineTrackRef}
      onSelectClip={(id) => {
        setSelectedFxClipId(null);
        setReplacingFxClipId(null);
        setSelectedShapeId(null);
        setSelectedClipId(id);
        setSelectedLayerType('video');
      }}
      onSelectTextClip={(id, openInspector = false) => {
        setSelectedFxClipId(null);
        setReplacingFxClipId(null);
        setSelectedShapeId(null);
        setSelectedTextId(id);
        setSelectedLayerType('text');
        if (openInspector) {
          setActiveTab('text');
          if (isPortraitMode) setIsInspectorOpen(true);
        }
      }}
      onSelectAudioClip={(id) => {
        setSelectedFxClipId(null);
        setReplacingFxClipId(null);
        setSelectedShapeId(null);
        setSelectedAudioId(id);
        setSelectedLayerType('audio');
      }}
      onSelectWatermark={() => {
        setSelectedFxClipId(null);
        setReplacingFxClipId(null);
        setSelectedShapeId(null);
        setSelectedLayerType('watermark');
      }}
      onOpenItemPopup={(type, id) => {
        setSelectedShapeId(null);
        if (type === 'video') {
          setSelectedClipId(id);
          setSelectedLayerType('video');
          setItemPopup({type: 'video', id});
        } else if (type === 'text') {
          setSelectedTextId(id);
          setSelectedLayerType('text');
          setItemPopup({type: 'text', id});
        } else {
          if (id.startsWith('orig:')) {
            const linkedVideoId = id.slice(5);
            setSelectedClipId(linkedVideoId);
            setSelectedLayerType('video');
            setItemPopup({type: 'video', id: linkedVideoId});
            return;
          }
          setSelectedAudioId(id);
          setSelectedLayerType('audio');
          setItemPopup({type: 'audio', id});
        }
      }}
      onOpenSeamTransition={(type, id) => {
        setSelectedShapeId(null);
        if (type === 'video') {
          setSelectedClipId(id);
          setSelectedLayerType('video');
        } else if (type === 'audio') {
          setSelectedAudioId(id);
          setSelectedLayerType('audio');
        } else {
          setSelectedTextId(id);
          setSelectedLayerType('text');
        }
        setSeamTransition({type, id});
      }}
      onQuickAddText={(targetRow) => {
        setSelectedShapeId(null);
        handleAddTextClip(targetRow);
        setSelectedLayerType('text');
        setActiveTab('text');
        if (isPortraitMode) setIsInspectorOpen(true);
      }}
      onQuickAddAudio={(targetRow) => {
        setSelectedShapeId(null);
        preferredAudioRowRef.current = targetRow ?? null;
        setSelectedLayerType('audio');
        setActiveTab('audio');
        if (isPortraitMode) setIsInspectorOpen(true);
      }}
      onOpenWatermarkTab={() => {
        setSelectedShapeId(null);
        setSelectedLayerType('watermark');
        openEditorTab('watermark');
      }}
      onImportVideos={triggerImportVideos}
      extraTrackRows={extraTrackRows}
      onAddTrackRow={handleAddTrackRow}
      onRemoveEmptyTrackRow={handleRemoveEmptyTrackRow}
      onToggleSelectedLayerRow={handleToggleSelectedClipLayer}
      onOpenFxOrColor={(tab) => {
        openEditorTab(tab);
      }}
      skipLookDeleteConfirm={expVeSkipLookDeleteConfirm}
      onClearActiveLookOrFx={() => {
        setActiveCustomPresetId(null);
        commitProject((prev) => ({
          ...prev,
          colorFilter: 'orig',
          effectMode: 'none',
          colorGrading: {
            ...prev.colorGrading,
            ...COLOR_PRESET_VALUES.orig.grading,
            lift: 0,
            gamma: 0,
            gain: 0,
          },
          vfx: {
            ...prev.vfx,
            visualFx: 'none',
            chromaKeyEnabled: false,
            maskShape: 'none',
          },
        }));
        notifyStatus(tr('Filtre ve efekt katmanı silindi.', 'Filter & FX layer removed.'));
      }}
      onStartTimelineDrag={startTimelineDrag}
      onTouchStart={handleTimelineTouchStart}
      onTouchMove={handleTimelineTouchMove}
      onTouchEnd={handleTimelineTouchEnd}
      onSplit={handleSplitAtPlayhead}
      onCutSide={handleCutAtPlayhead}
      onDeleteKeepGap={handleNormalDelete}
      onRippleDelete={handleRippleDelete}
      onDuplicate={handleDuplicateClip}
      onFreezeFrame={handleFreezeFrame}
      onToggleFreeTimelineMode={handleToggleFreeTimelineMode}
      onToggleSnap={() => {
        if (freeTimelineMode) {
          setFreeTimelineMode(false);
          commitProject((prev) => ({...prev, snapEnabled: true}));
          notifyStatus(
            tr(
              'Mıknatıs hizalama açıldı (Serbest yerleşim kapatıldı).',
              'Magnetic snap ON (Free placement turned off).'
            )
          );
          return;
        }
        const nextSnap = !project.snapEnabled;
        commitProject((prev) => ({...prev, snapEnabled: nextSnap}));
        notifyStatus(
          nextSnap
            ? tr(
                'Mıknatıs hizalama açık: Klip ve sesler imleç ile kenarlara otomatik yapışır.',
                'Magnetic snap ON: Clips & audio snap to playhead and edges.'
              )
            : tr('Mıknatıs hizalama kapatıldı.', 'Magnetic snap OFF.')
        );
      }}
      onZoomIn={() =>
        setTimelineZoom((z) => {
          const steps = [0.25, 0.5, 1, 2, 4, 8];
          const next = steps.find((s) => s > z + 0.03);
          return next ?? 8;
        })
      }
      onZoomOut={() =>
        setTimelineZoom((z) => {
          const steps = [0.25, 0.5, 1, 2, 4, 8];
          const prev = [...steps].reverse().find((s) => s < z - 0.03);
          return prev ?? 0.25;
        })
      }
      onResetZoom={() => setTimelineZoom(1)}
      onZoomToFit={handleZoomToFit}
      onLocatePlayhead={() => locatePlayheadInTimeline(true)}
      selectedClipIds={selectedClipIds}
      multiSelectMode={multiSelectMode}
      onToggleMultiSelectMode={() => {
        setMultiSelectMode((prev) => {
          const next = !prev;
          if (!next) setSelectedClipIds([]);
          else if (selectedClip) setSelectedClipIds([selectedClip.id]);
          return next;
        });
      }}
      onToggleClipMultiSelect={handleToggleClipMultiSelect}
      onToggleTrackLock={handleToggleTrackLock}
      onToggleTrackSolo={handleToggleTrackSolo}
      onMoveKeyframe={handleMoveKeyframe}
      onJumpKeyframe={(dir) => handleJumpKeyframe(dir < 0 ? 'prev' : 'next')}
      onSeekToTime={seekTimelineTo}
      onAddMarkerAtPlayhead={handleAddMarkerAtPlayhead}
      selectedShapeId={selectedShapeId}
      onSelectShape={setSelectedShapeId}
      onMoveShapeClip={handleMoveShapeClip}
      onDeleteShapeClip={handleDeleteShapeClip}
      inOutRange={
        project.inOutRange
          ? {
              enabled: project.inOutRange.enabled,
              startSec: project.inOutRange.inSec,
              endSec: project.inOutRange.outSec,
            }
          : undefined
      }
      detachPromptClipId={detachPromptClipId}
      onDetachPromptAudio={(clipId) => {
        setDetachPromptClipId(null);
        detachOriginalAudioClip(clipId, false);
      }}
      onReattachDetachedAudio={(audioId) => {
        const aud = project.audioClips.find((a) => a.id === audioId);
        reattachOriginalAudioClip(aud?.detachedFromVideoClipId, audioId);
      }}
    />
  );

  const selectedContextLabel =
    selectedLayerType === 'video'
      ? selectedClip?.label || tr('Video', 'Video')
      : selectedLayerType === 'audio'
        ? project.audioClips.find((a) => a.id === selectedAudioId)?.label || tr('Ses', 'Audio')
        : selectedLayerType === 'text'
          ? project.textClips.find((t) => t.id === selectedTextId)?.text || tr('Metin', 'Text')
          : null;

  const selectedFxClip = useMemo(
    () => (selectedFxClipId ? (project.fxClips ?? []).find((f) => f.id === selectedFxClipId) ?? null : null),
    [project.fxClips, selectedFxClipId]
  );

  const selectedFxMeta = useMemo(
    () => (selectedFxClip ? VISUAL_FX_PRESETS.find((p) => p.id === selectedFxClip.effectId) ?? null : null),
    [selectedFxClip]
  );

  const studioDockNode = (
    <StudioDock
      isTr={isTr}
      activeTab={activeTab}
      isInspectorOpen={isInspectorOpen}
      isPortraitMode={isPortraitMode}
      isCompactLandscape={isCompactLandscape}
      hasActiveWatermark={hasActiveWatermark}
      selectedContextLabel={selectedContextLabel}
      onQuickSplit={handleSplitAtPlayhead}
      onQuickDelete={handleNormalDelete}
      onSelectTab={handleSelectDockTab}
    />
  );

  // Popup state resolution for Video, Audio, and Text items
  const popupVideoClip =
    itemPopup?.type === 'video'
      ? project.videoClips.find((c) => c.id === itemPopup.id)
      : undefined;
  const popupVideoCanSplit = Boolean(
    popupVideoClip &&
      playhead > popupVideoClip.timelineStart + 0.14 &&
      playhead < clipTimelineEnd(popupVideoClip) - 0.14
  );
  const popupVideoCanDelete = Boolean(
    popupVideoClip &&
      (getClipTrackIndex(popupVideoClip) >= 1 ||
        project.videoClips.filter((c) => getClipTrackIndex(c) === 0).length > 1)
  );

  const popupAudioClip =
    itemPopup?.type === 'audio'
      ? project.audioClips.find((a) => a.id === itemPopup.id)
      : undefined;
  const popupTextClip =
    itemPopup?.type === 'text'
      ? project.textClips.find((t) => t.id === itemPopup.id)
      : undefined;
  const popupMediaCanSplit =
    itemPopup?.type === 'audio' && popupAudioClip
      ? playhead > popupAudioClip.timelineStart + 0.25 &&
        playhead <
          popupAudioClip.timelineStart +
            audioClipTimelineDuration(popupAudioClip) -
            0.25
      : itemPopup?.type === 'text' && popupTextClip
        ? playhead > popupTextClip.timelineStart + 0.25 &&
          playhead < popupTextClip.timelineStart + popupTextClip.durationSec - 0.25
        : false;

  // Seam Transition Picker resolution for Video, Audio, and Text
  const seamTarget = useMemo(() => {
    if (!seamTransition) return null;
    if (seamTransition.type === 'video') {
      const vc = project.videoClips.find((c) => c.id === seamTransition.id);
      if (!vc) return null;
      return {
        type: 'video' as const,
        id: vc.id,
        label: vc.label,
        startSec: vc.timelineStart,
        transition: vc.transitionIn,
        durationSec: vc.transitionDurationSec || 0.5,
      };
    }
    if (seamTransition.type === 'audio') {
      const ac = project.audioClips.find((a) => a.id === seamTransition.id);
      if (!ac) return null;
      return {
        type: 'audio' as const,
        id: ac.id,
        label: ac.label,
        startSec: ac.timelineStart,
        transition: ac.transitionIn || (ac.fadeInSec > 0.05 ? 'dissolve' : 'none'),
        durationSec: ac.transitionDurationSec || Math.max(0.3, ac.fadeInSec || 0.5),
      };
    }
    const tc = project.textClips.find((t) => t.id === seamTransition.id);
    if (!tc) return null;
    return {
      type: 'text' as const,
      id: tc.id,
      label: tc.text,
      startSec: tc.timelineStart,
      transition: tc.transitionIn || (tc.animation === 'none' ? 'none' : 'fade'),
      durationSec: tc.transitionDurationSec || 0.4,
    };
  }, [seamTransition, project.videoClips, project.audioClips, project.textClips]);

  const handlePreviewTransitionSeam = () => {
    if (!seamTarget) return;
    const previewStart = Math.max(0, seamTarget.startSec - 0.55);
    setSeamTransition(null);
    const curMid = activeTimelineClip ? getClipMediaId(activeTimelineClip) : PRIMARY_MEDIA_ID;
    const mapped = timelineToSourceTime(project.videoClips, previewStart, 0);
    const nextMid = mapped.clip ? getClipMediaId(mapped.clip) : curMid;
    seekTimelineTo(previewStart);
    const v = videoRef.current;
    if (v) {
      if (mapped.clip && !mapped.isInGap) {
        if (curMid !== nextMid) {
          lockSeamHop(900);
          pendingSourceSeekRef.current = {
            time: mapped.sourceTime,
            autoplay: true,
            playbackRate: Math.min(4, Math.max(0.25, mapped.clip.speed)),
          };
        } else {
          v.currentTime = mapped.sourceTime;
          void v.play().catch(() => {});
        }
      } else {
        void v.play().catch(() => {});
      }
    }
    setIsPlaying(true);
  };

  const fullPreviewHideThresholdVh = Math.min(
    83.5,
    Math.max(78.5, armadilloFoldRange.maxFitVh + 4)
  );

  const hideEditorWheelFab =
    wheelMenuOpen ||
    expEditorLauncherOpen ||
    isInspectorOpen ||
    showProjectsModal ||
    showExportConfirm ||
    showUnsavedExitDialog ||
    Boolean(itemPopup) ||
    Boolean(seamTransition) ||
    Boolean(selectedFxClip) ||
    (!isFullscreenPreview && expArmadilloHideOnFullPreview && previewHeightVh >= fullPreviewHideThresholdVh) ||
    (expArmadilloHideOnPlay && isPlaying);

  const isPreviewEnlargedForUtilityDock =
    isFullscreenPreview ||
    isExpandedWheelMode ||
    armadilloFold > 0.05 ||
    previewHeightVh > 56;

  const hideTimelineUtilityDock =
    !isPortraitMode ||
    isInspectorOpen ||
    isFullscreenPreview ||
    isExpandedWheelMode ||
    armadilloFold >= 0.45 ||
    previewHeightVh >= fullPreviewHideThresholdVh ||
    Boolean(selectedFxClip) ||
    Boolean(itemPopup) ||
    Boolean(seamTransition) ||
    wheelMenuOpen ||
    expEditorLauncherOpen;

  useEffect(() => {
    if (
      timelineUtilityDockOpen &&
      (isResizingPreview || isSnappingPreview || isPreviewEnlargedForUtilityDock || hideTimelineUtilityDock)
    ) {
      setTimelineUtilityDockOpen(false);
    }
  }, [
    timelineUtilityDockOpen,
    isResizingPreview,
    isSnappingPreview,
    isPreviewEnlargedForUtilityDock,
    hideTimelineUtilityDock,
  ]);

  const utilityZoomPercent = Math.round(timelineZoom * 100);
  const utilityZoomStepIdx =
    timelineZoom >= 4 ? 3 : timelineZoom >= 2 ? 2 : timelineZoom >= 1 ? 1 : 0;
  const hasUtilityDockActiveState =
    multiSelectMode ||
    selectedClipIds.length > 1 ||
    Math.abs(timelineZoom - 1) > 0.05 ||
    (project.markers?.length ?? 0) > 0;

  return (
    <div className="morph-studio-dark fixed inset-0 z-50 flex h-full w-full max-w-full flex-col overflow-hidden bg-[#08080A] pl-[var(--morph-safe-left)] pr-[var(--morph-safe-right)] text-[var(--ink)] select-none">
      {studioHeaderNode}

      {isPortraitMode ? (
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          {previewMonitorNode}
          {/* Workspace below PreviewMonitor: Timeline Layers stay isolated underneath (z-0) so sticky ruler/playhead can NEVER bleed over docked Inspector */}
          <div
            ref={portraitWorkspaceRef}
            className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            <div
              className={`relative z-0 isolate flex min-h-0 flex-1 flex-col overflow-hidden ${
                !isExpandedWheelMode && isInspectorOpen && inspectorRevealPx === 0 && !isResizingInspector
                  ? 'invisible pointer-events-none'
                  : 'visible'
              }`}
            >
              {multiTrackTimelineNode}
            </div>

            {/* Slim Flush Timeline Utility Bar: Sağ Yan (right edge -> opens leftward), Sol Yan (left edge -> opens rightward), Orta (original bottom-center -> opens upward) */}
            {!hideTimelineUtilityDock && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[28]">
                {/* Expanded Utility Bar (slides horizontally from right->left, left->right, or upward from center) */}
                <div
                  aria-hidden={!timelineUtilityDockOpen}
                  className={`flex h-[var(--ve-util-h,34px)] w-full items-center gap-1.5 border-t border-white/[0.12] bg-[#0B0B0F]/95 px-1.5 backdrop-blur-xl shadow-[0_-8px_22px_rgba(0,0,0,0.65)] transition-all duration-200 ease-out ${
                    timelineUtilityDockOpen
                      ? 'pointer-events-auto translate-x-0 translate-y-0 opacity-100'
                      : veUtilityDockAlign === 'right'
                        ? 'pointer-events-none translate-x-full opacity-0'
                        : veUtilityDockAlign === 'left'
                          ? 'pointer-events-none -translate-x-full opacity-0'
                          : 'pointer-events-none translate-y-full opacity-0'
                  }`}
                >
                  {veUtilityDockAlign === 'left' && (
                    <button
                      type="button"
                      tabIndex={timelineUtilityDockOpen ? 0 : -1}
                      onClick={() => setTimelineUtilityDockOpen(false)}
                      title={tr('Sola Kapat', 'Fold Back Left')}
                      aria-label={tr('Hızlı çubuğu sola kapat', 'Fold quick utility strip left')}
                      className="flex h-[var(--ve-util-btn,24px)] w-[var(--ve-util-btn,24px)] shrink-0 items-center justify-center rounded-md border border-white/[0.1] bg-white/[0.05] text-white/80 transition-colors hover:bg-white/[0.12] hover:text-white active:scale-95"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                  )}

                  <div className="no-scrollbar flex min-w-0 flex-1 items-center justify-between gap-1.5 overflow-x-auto">
                    {/* Cluster 1: Zoom & Fit */}
                    <div className="flex shrink-0 items-center gap-0.5 rounded-md border border-white/[0.08] bg-white/[0.03] p-[1.5px]">
                      <button
                        type="button"
                        tabIndex={timelineUtilityDockOpen ? 0 : -1}
                        disabled={timelineZoom <= 0.25}
                        onClick={() =>
                          setTimelineZoom((z) => {
                            const steps = [0.25, 0.5, 1, 2, 4, 8];
                            const prev = [...steps].reverse().find((s) => s < z - 0.03);
                            return prev ?? 0.25;
                          })
                        }
                        title={tr(`Uzaklaştır (%${utilityZoomPercent})`, `Zoom Out (${utilityZoomPercent}%)`)}
                        aria-label={tr('Zaman çizelgesini uzaklaştır', 'Zoom out timeline')}
                        className="flex h-[var(--ve-util-btn,24px)] w-[var(--ve-util-btn,24px)] items-center justify-center rounded-[5px] text-white/75 transition-colors hover:bg-white/[0.08] hover:text-white disabled:opacity-25"
                      >
                        <ZoomOut className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        tabIndex={timelineUtilityDockOpen ? 0 : -1}
                        onClick={() => setTimelineZoom(1)}
                        title={tr(`Yakınlaştırma %${utilityZoomPercent} · Sıfırla`, `Zoom ${utilityZoomPercent}% · Reset`)}
                        aria-label={tr('Yakınlaştırmayı sıfırla', 'Reset timeline zoom')}
                        className="flex h-[var(--ve-util-btn,24px)] items-center justify-center gap-[2px] rounded-[5px] px-1.5 transition-colors hover:bg-white/[0.08]"
                      >
                        {[0, 1, 2, 3].map((idx) => (
                          <span
                            key={idx}
                            className={`h-2.5 w-[2px] rounded-full transition-colors ${
                              idx <= utilityZoomStepIdx ? 'bg-[#FB7185]' : 'bg-white/25'
                            }`}
                          />
                        ))}
                      </button>
                      <button
                        type="button"
                        tabIndex={timelineUtilityDockOpen ? 0 : -1}
                        disabled={timelineZoom >= 8}
                        onClick={() =>
                          setTimelineZoom((z) => {
                            const steps = [0.25, 0.5, 1, 2, 4, 8];
                            const next = steps.find((s) => s > z + 0.03);
                            return next ?? 8;
                          })
                        }
                        title={tr(`Yakınlaştır (%${utilityZoomPercent})`, `Zoom In (${utilityZoomPercent}%)`)}
                        aria-label={tr('Zaman çizelgesini yakınlaştır', 'Zoom in timeline')}
                        className="flex h-[var(--ve-util-btn,24px)] w-[var(--ve-util-btn,24px)] items-center justify-center rounded-[5px] text-white/75 transition-colors hover:bg-white/[0.08] hover:text-white disabled:opacity-25"
                      >
                        <ZoomIn className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        tabIndex={timelineUtilityDockOpen ? 0 : -1}
                        onClick={handleZoomToFit}
                        title={tr('Tümüne Sığdır (Zoom-to-Fit)', 'Zoom to Fit')}
                        aria-label={tr('Tümüne sığdır', 'Zoom to fit')}
                        className="flex h-[var(--ve-util-btn,24px)] w-[var(--ve-util-btn,24px)] items-center justify-center rounded-[5px] text-white/75 transition-colors hover:bg-white/[0.08] hover:text-white"
                      >
                        <Maximize2 className="h-3 w-3" />
                      </button>
                    </div>

                    {/* Cluster 2: Quick Clip Actions from Gizli Öğeler (Duplicate, Row Swap, Freeze, Ripple Delete) */}
                    <div className="flex shrink-0 items-center gap-0.5 rounded-md border border-white/[0.08] bg-white/[0.03] p-[1.5px]">
                      <button
                        type="button"
                        tabIndex={timelineUtilityDockOpen ? 0 : -1}
                        disabled={!selectedFxClipId && selectedLayerType === 'watermark'}
                        onClick={handleDuplicateClip}
                        title={tr('Seçili Öğeyi Çoğalt', 'Duplicate Selected')}
                        aria-label={tr('Seçili öğeyi çoğalt', 'Duplicate selected')}
                        className="flex h-[var(--ve-util-btn,24px)] w-[var(--ve-util-btn,24px)] items-center justify-center rounded-[5px] text-white/80 transition-colors hover:bg-white/[0.08] hover:text-white disabled:opacity-25"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        tabIndex={timelineUtilityDockOpen ? 0 : -1}
                        disabled={selectedLayerType === 'watermark'}
                        onClick={handleToggleSelectedClipLayer}
                        title={tr('Üst / Alt Satıra Taşı', 'Switch Upper / Lower Row')}
                        aria-label={tr('Satır taşı', 'Switch row')}
                        className="flex h-[var(--ve-util-btn,24px)] w-[var(--ve-util-btn,24px)] items-center justify-center rounded-[5px] text-[#C084FC] transition-colors hover:bg-[#C084FC]/15 hover:text-[#D8B4FE] disabled:opacity-25"
                      >
                        <ArrowUpDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        tabIndex={timelineUtilityDockOpen ? 0 : -1}
                        disabled={selectedLayerType !== 'video'}
                        onClick={handleFreezeFrame}
                        title={tr('2 sn Kare Dondur', '2s Freeze Frame')}
                        aria-label={tr('Kare dondur', 'Freeze frame')}
                        className="flex h-[var(--ve-util-btn,24px)] w-[var(--ve-util-btn,24px)] items-center justify-center rounded-[5px] text-[#38BDF8] transition-colors hover:bg-[#38BDF8]/15 hover:text-[#7DD3FC] disabled:opacity-25"
                      >
                        <Snowflake className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        tabIndex={timelineUtilityDockOpen ? 0 : -1}
                        disabled={selectedLayerType !== 'video' || project.videoClips.length <= 1}
                        onClick={handleRippleDelete}
                        title={tr('Boşluksuz Sil (Ripple)', 'Ripple Delete')}
                        aria-label={tr('Boşluksuz sil', 'Ripple delete')}
                        className="flex h-[var(--ve-util-btn,24px)] w-[var(--ve-util-btn,24px)] items-center justify-center rounded-[5px] text-white/80 transition-colors hover:bg-rose-500/20 hover:text-rose-300 disabled:opacity-25"
                      >
                        <Layers className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {/* Cluster 3: Playhead Locate, Chapter Marker, Multi-Select & Keyframe Jump */}
                    <div className="flex shrink-0 items-center gap-0.5 rounded-md border border-white/[0.08] bg-white/[0.03] p-[1.5px]">
                      <button
                        type="button"
                        tabIndex={timelineUtilityDockOpen ? 0 : -1}
                        onClick={() => locatePlayheadInTimeline(true)}
                        title={tr('İmleci Ortala', 'Locate Playhead')}
                        aria-label={tr('İmleci ortala', 'Locate playhead')}
                        className="flex h-[var(--ve-util-btn,24px)] w-[var(--ve-util-btn,24px)] items-center justify-center rounded-[5px] text-[#FB7185] transition-colors hover:bg-[#F43F5E]/15 hover:text-[#FDA4AF]"
                      >
                        <Crosshair className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        tabIndex={timelineUtilityDockOpen ? 0 : -1}
                        onClick={handleAddMarkerAtPlayhead}
                        title={tr('İmlece Bölüm İşaretçisi Ekle', 'Add Chapter Marker at Playhead')}
                        aria-label={tr('Bölüm işaretçisi ekle', 'Add chapter marker')}
                        className="flex h-[var(--ve-util-btn,24px)] w-[var(--ve-util-btn,24px)] items-center justify-center rounded-[5px] text-amber-300/90 transition-colors hover:bg-amber-400/15 hover:text-amber-200"
                      >
                        <BookmarkPlus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        tabIndex={timelineUtilityDockOpen ? 0 : -1}
                        onClick={() => {
                          setMultiSelectMode((prev) => {
                            const next = !prev;
                            if (!next) setSelectedClipIds([]);
                            else if (selectedClip) setSelectedClipIds([selectedClip.id]);
                            return next;
                          });
                        }}
                        title={
                          multiSelectMode
                            ? tr(`Çoklu Seçim Açık (${selectedClipIds.length})`, `Multi-Select ON (${selectedClipIds.length})`)
                            : tr('Çoklu Klip Seçimi', 'Multi-Clip Select')
                        }
                        aria-label={tr('Çoklu klip seçimi', 'Multi-clip select')}
                        className={`relative flex h-[var(--ve-util-btn,24px)] w-[var(--ve-util-btn,24px)] items-center justify-center rounded-[5px] transition-colors ${
                          multiSelectMode || selectedClipIds.length > 1
                            ? 'bg-[#38BDF8]/25 text-[#7DD3FC]'
                            : 'text-white/75 hover:bg-white/[0.08] hover:text-white'
                        }`}
                      >
                        <CheckSquare className="h-3.5 w-3.5" />
                        {selectedClipIds.length > 1 && (
                          <span className="font-mono-num absolute -right-0.5 -top-0.5 flex h-3 min-w-3 items-center justify-center rounded-full bg-[#38BDF8] px-0.5 text-[7.5px] font-black text-slate-950">
                            {selectedClipIds.length}
                          </span>
                        )}
                      </button>
                      {selectedClip && selectedClip.keyframes.length > 0 && (
                        <>
                          <button
                            type="button"
                            tabIndex={timelineUtilityDockOpen ? 0 : -1}
                            onClick={() => handleJumpKeyframe('prev')}
                            title={tr('Önceki Anahtar Kare', 'Previous Keyframe')}
                            aria-label={tr('Önceki anahtar kare', 'Previous keyframe')}
                            className="flex h-[var(--ve-util-btn,24px)] w-[20px] items-center justify-center rounded-[5px] text-[#FB7185] transition-colors hover:bg-[#F43F5E]/20"
                          >
                            <ChevronLeft className="h-3 w-3" />
                          </button>
                          <Diamond className="h-2.5 w-2.5 shrink-0 text-[#FB7185]" />
                          <button
                            type="button"
                            tabIndex={timelineUtilityDockOpen ? 0 : -1}
                            onClick={() => handleJumpKeyframe('next')}
                            title={tr('Sonraki Anahtar Kare', 'Next Keyframe')}
                            aria-label={tr('Sonraki anahtar kare', 'Next keyframe')}
                            className="flex h-[var(--ve-util-btn,24px)] w-[20px] items-center justify-center rounded-[5px] text-[#FB7185] transition-colors hover:bg-[#F43F5E]/20"
                          >
                            <ChevronRight className="h-3 w-3" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {veUtilityDockAlign !== 'left' && (
                    <button
                      type="button"
                      tabIndex={timelineUtilityDockOpen ? 0 : -1}
                      onClick={() => setTimelineUtilityDockOpen(false)}
                      title={
                        veUtilityDockAlign === 'right'
                          ? tr('Sağa Kapat', 'Fold Back Right')
                          : tr('Hızlı Çubuğu Gizle', 'Hide Quick Utility Strip')
                      }
                      aria-label={
                        veUtilityDockAlign === 'right'
                          ? tr('Hızlı çubuğu sağa kapat', 'Fold quick utility strip right')
                          : tr('Hızlı çubuğu gizle', 'Hide quick utility strip')
                      }
                      className="flex h-[var(--ve-util-btn,24px)] w-[var(--ve-util-btn,24px)] shrink-0 items-center justify-center rounded-md border border-white/[0.1] bg-white/[0.05] text-white/80 transition-colors hover:bg-white/[0.12] hover:text-white active:scale-95"
                    >
                      {veUtilityDockAlign === 'right' ? (
                        <ChevronRight className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                </div>

                {/* Collapsed Handle: Right Side (< opens left), Left Side (> opens right), or Original Center (^ opens up) */}
                {!timelineUtilityDockOpen &&
                  (veUtilityDockAlign === 'right' ? (
                    <button
                      type="button"
                      onClick={() => setTimelineUtilityDockOpen(true)}
                      title={tr('Sağ Yandan Hızlı Çubuğu Aç (Sola Doğru)', 'Open Quick Utility Bar (Leftward)')}
                      aria-label={tr('Zaman çizelgesi araç çubuğunu aç', 'Open timeline utility bar')}
                      className={`pointer-events-auto absolute bottom-0 right-0 flex flex-col items-center justify-center gap-0.5 transition-all duration-150 active:scale-95 ${
                        isPreviewEnlargedForUtilityDock || isResizingPreview
                          ? 'h-7 w-[13px] rounded-l-full border-y border-l border-white/[0.14] bg-[#0B0B0F]/85 text-white/60 hover:text-white/95'
                          : 'h-[var(--ve-util-h,34px)] w-[var(--ve-util-tab-h,18px)] rounded-l-lg border-y border-l border-white/[0.14] bg-[#0D0D11]/94 text-white/70 backdrop-blur-md hover:border-white/[0.22] hover:bg-[#15151C] hover:text-white'
                      }`}
                    >
                      {isPreviewEnlargedForUtilityDock || isResizingPreview ? (
                        <span
                          aria-hidden="true"
                          className="h-0 w-0 border-y-[4px] border-r-[5px] border-y-transparent border-r-current"
                        />
                      ) : (
                        <ChevronLeft className="h-3 w-3" />
                      )}
                      {hasUtilityDockActiveState && (
                        <span className="h-1.5 w-1.5 rounded-full bg-[#38BDF8] shadow-[0_0_6px_#38BDF8]" />
                      )}
                    </button>
                  ) : veUtilityDockAlign === 'left' ? (
                    <button
                      type="button"
                      onClick={() => setTimelineUtilityDockOpen(true)}
                      title={tr('Sol Yandan Hızlı Çubuğu Aç (Sağa Doğru)', 'Open Quick Utility Bar (Rightward)')}
                      aria-label={tr('Zaman çizelgesi araç çubuğunu aç', 'Open timeline utility bar')}
                      className={`pointer-events-auto absolute bottom-0 left-0 flex flex-col items-center justify-center gap-0.5 transition-all duration-150 active:scale-95 ${
                        isPreviewEnlargedForUtilityDock || isResizingPreview
                          ? 'h-7 w-[13px] rounded-r-full border-y border-r border-white/[0.14] bg-[#0B0B0F]/85 text-white/60 hover:text-white/95'
                          : 'h-[var(--ve-util-h,34px)] w-[var(--ve-util-tab-h,18px)] rounded-r-lg border-y border-r border-white/[0.14] bg-[#0D0D11]/94 text-white/70 backdrop-blur-md hover:border-white/[0.22] hover:bg-[#15151C] hover:text-white'
                      }`}
                    >
                      {isPreviewEnlargedForUtilityDock || isResizingPreview ? (
                        <span
                          aria-hidden="true"
                          className="h-0 w-0 border-y-[4px] border-l-[5px] border-y-transparent border-l-current"
                        />
                      ) : (
                        <ChevronRight className="h-3 w-3" />
                      )}
                      {hasUtilityDockActiveState && (
                        <span className="h-1.5 w-1.5 rounded-full bg-[#38BDF8] shadow-[0_0_6px_#38BDF8]" />
                      )}
                    </button>
                  ) : (
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center">
                      <button
                        type="button"
                        onClick={() => setTimelineUtilityDockOpen(true)}
                        title={tr('Hızlı Zaman Çizelgesi Çubuğunu Aç', 'Open Quick Timeline Utility Bar')}
                        aria-label={tr('Zaman çizelgesi araç çubuğunu aç', 'Open timeline utility bar')}
                        className={`pointer-events-auto relative flex items-center justify-center transition-all duration-150 active:scale-95 ${
                          isPreviewEnlargedForUtilityDock || isResizingPreview
                            ? 'h-[12px] w-7 rounded-t-full border-x border-t border-white/[0.12] bg-[#0B0B0F]/80 text-white/55 hover:text-white/90'
                            : 'h-[var(--ve-util-tab-h,16px)] gap-1 rounded-t-lg border-x border-t border-white/[0.12] bg-[#0D0D11]/92 px-3 text-white/65 backdrop-blur-md hover:border-white/[0.2] hover:bg-[#15151C] hover:text-white'
                        }`}
                      >
                        {isPreviewEnlargedForUtilityDock || isResizingPreview ? (
                          <span
                            aria-hidden="true"
                            className="h-0 w-0 border-x-[4px] border-b-[5px] border-x-transparent border-b-current"
                          />
                        ) : (
                          <ChevronUp className="h-3 w-3" />
                        )}
                        {hasUtilityDockActiveState && (
                          <span className="h-1.5 w-1.5 rounded-full bg-[#38BDF8] shadow-[0_0_6px_#38BDF8]" />
                        )}
                      </button>
                    </div>
                  ))}
              </div>
            )}

            {/* P2: Selected Timeline FxClip Settings Sheet */}
            {selectedFxClip && !isInspectorOpen && (
              <FxClipSettingsSheet
                id={selectedFxClip.id}
                effectLabel={selectedFxClip.label}
                effectTag={selectedFxMeta?.tag}
                accent={selectedFxMeta?.accent ?? '#A855F7'}
                intensity={selectedFxClip.intensity}
                timelineStart={selectedFxClip.timelineStart}
                durationSec={selectedFxClip.durationSec}
                isTr={isTr}
                onChangeIntensity={(val) =>
                  handleUpdateFxClip(
                    selectedFxClip.id,
                    {intensity: val},
                    `fxClip:intensity:${selectedFxClip.id}`
                  )
                }
                onDuplicate={() => handleDuplicateFxClip(selectedFxClip.id)}
                onDelete={() => handleDeleteFxClip(selectedFxClip.id)}
                onChangeEffect={() => {
                  setReplacingFxClipId(selectedFxClip.id);
                  setActiveTab('fx');
                  setFxPanelSection('effects');
                  setIsInspectorOpen(true);
                }}
                onClose={() => setSelectedFxClipId(null)}
              />
            )}

            {/* Normal Mode: docked inspector overlays Timeline Layers — pulling its top handle down reveals Timeline Layers without stretching Video Preview */}
            {!isExpandedWheelMode && isInspectorOpen && (
              <div
                style={{
                  top:
                    inspectorRevealPx > 0
                      ? `min(${inspectorRevealPx}px, calc(100% - 64px))`
                      : '0px',
                }}
                className={`absolute inset-x-0 bottom-0 z-[35] isolate flex flex-col overflow-hidden bg-[#0D0D10] ${
                  inspectorRevealPx > 0
                    ? 'rounded-t-2xl shadow-[0_-12px_32px_rgba(0,0,0,0.82)]'
                    : ''
                } ${isResizingInspector ? '' : 'transition-[top] duration-200 ease-out'}`}
              >
                {renderInspectorPanel()}
              </div>
            )}
          </div>

          {/* Expanded Near-Fullscreen Mode (Experimental Armadillo Reel): Inspector pops up as a floating bottom sheet */}
          {isExpandedWheelMode && isInspectorOpen && (
            <>
              <div
                onClick={() => setIsInspectorOpen(false)}
                className="fixed inset-0 z-[76] bg-black/45 backdrop-blur-[1px]"
              />
              <div
                className={`fixed inset-x-0 bottom-0 z-[78] flex flex-col overflow-hidden rounded-t-2xl border-t border-white/[0.14] bg-[#0D0D10] pb-[calc(var(--morph-safe-bottom)+0.35rem)] shadow-[0_-16px_48px_rgba(0,0,0,0.85)] ${
                  expVeUnlimitedPanelTop ? 'max-h-[82dvh]' : 'max-h-[60dvh]'
                }`}
              >
                {renderInspectorPanel()}
              </div>
            </>
          )}

          {/* Default ergonomic StudioDock or ArmadilloReelDock (exact v1.3.73 layout) */}
          {effectiveArmadilloReel ? (
            <ArmadilloReelDock
              isTr={isTr}
              lang={lang}
              activeTab={activeTab}
              isInspectorOpen={isInspectorOpen}
              previewHeightVh={previewHeightVh}
              foldProgress={armadilloFold}
              isResizingPreview={isResizingPreview || isSnappingPreview}
              hasActiveWatermark={hasActiveWatermark}
              timecodeText={formatSmpteTimecode(playhead, project.fps)}
              showExtraTimecodes={expVideoExtraTimecodes}
              wheelOpen={expAltLauncher ? false : wheelMenuOpen}
              wheelSide={editorWheelSide}
              hideFab={hideEditorWheelFab}
              extraBottomOffsetPx={isFullscreenPreview ? 66 : 0}
              onSetWheelOpen={(open) => {
                if (expAltLauncher) {
                  setExpEditorLauncherOpen(open);
                } else {
                  setWheelMenuOpen(open);
                }
              }}
              onChangeWheelSide={setEditorWheelSide}
              onSelectTab={(tab) => {
                if (isExpandedWheelMode) {
                  openEditorTab(tab, undefined, true);
                } else {
                  handleSelectDockTab(tab);
                }
              }}
            />
          ) : (
            studioDockNode
          )}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="grid min-h-0 flex-1 grid-cols-12 overflow-hidden border-b border-white/[0.07]">
            <div className="col-span-6 flex min-h-0 flex-col border-r border-white/[0.07] lg:col-span-7">
              {previewMonitorNode}
            </div>
            <div className="col-span-6 flex min-h-0 flex-col overflow-hidden lg:col-span-5">
              {selectedFxClip ? (
                <div className="flex min-h-0 flex-1 flex-col justify-end bg-[#0D0D10] p-2">
                  <FxClipSettingsSheet
                    id={selectedFxClip.id}
                    effectLabel={selectedFxClip.label}
                    effectTag={selectedFxMeta?.tag}
                    accent={selectedFxMeta?.accent ?? '#A855F7'}
                    intensity={selectedFxClip.intensity}
                    timelineStart={selectedFxClip.timelineStart}
                    durationSec={selectedFxClip.durationSec}
                    isTr={isTr}
                    onChangeIntensity={(val) =>
                      handleUpdateFxClip(
                        selectedFxClip.id,
                        {intensity: val},
                        `fxClip:intensity:${selectedFxClip.id}`
                      )
                    }
                    onDuplicate={() => handleDuplicateFxClip(selectedFxClip.id)}
                    onDelete={() => handleDeleteFxClip(selectedFxClip.id)}
                    onChangeEffect={() => {
                      setReplacingFxClipId(selectedFxClip.id);
                      setSelectedFxClipId(null);
                      setActiveTab('fx');
                      setFxPanelSection('effects');
                    }}
                    onClose={() => setSelectedFxClipId(null)}
                  />
                </div>
              ) : (
                renderInspectorPanel()
              )}
              {studioDockNode}
            </div>
          </div>

          <div
            className={`flex shrink-0 flex-col transition-[height] duration-150 ${
              isCompactLandscape
                ? landscapeTimelineState === 'collapsed'
                  ? 'h-[34px]'
                  : landscapeTimelineState === 'expanded'
                    ? 'h-[clamp(176px,50dvh,224px)]'
                    : 'h-[clamp(118px,34dvh,144px)]'
                : 'h-[212px]'
            }`}
          >
            {multiTrackTimelineNode}
          </div>
        </div>
      )}

      {/* Experimental Cascading Tool Launcher inside Video Editor (Studio Dark Tone) */}
      {expAltLauncher && (() => {
        const veLabelPrefs = resolveLauncherLabelPrefs({
          expAltLauncherLabelsEnabled,
          expAltLauncherLabelMode,
          expAltLauncherShowDesc,
          expAltLauncherTextSize,
        });
        return (
        <ExperimentalToolLauncher
          open={expEditorLauncherOpen}
          title={tr('Video Düzenleyici Araçları', 'Video Editor Tools')}
          subtitle={
            (EXP_LAUNCHER_STYLES.find((s) => s.id === expAltLauncherStyle)?.[
              isTr ? 'titleTr' : 'titleEn'
            ] ?? '') +
            (expVideoExtraTimecodes ? ` · ${formatSmpteTimecode(playhead, project.fps)}` : '')
          }
          styleMode={expAltLauncherStyle}
          labelsEnabled={veLabelPrefs.labelsEnabled}
          labelMode={veLabelPrefs.labelMode}
          showDesc={veLabelPrefs.showDesc}
          textSize={veLabelPrefs.textSize}
          lang={lang}
          surfaceTone="studio"
          categories={
            [
              {
                id: 've-cut',
                label: tr('Kurgu & Zaman', 'Edit & Timeline'),
                subtitle: tr('Klip kırp, böl ve hızlandır', 'Trim, split & speed FX'),
                icon: Scissors,
                accent: '#F43F5E',
                items: [
                  {
                    id: 'tab:trim',
                    label: tr('Klip & Kırpma', 'Clip & Trim'),
                    desc: tr('Başlangıç / bitiş düzenle', 'Adjust in/out bounds'),
                    icon: Scissors,
                    active: activeTab === 'trim',
                  },
                  {
                    id: 'act:split',
                    label: tr('Oynatma Noktasından Böl', 'Split at Playhead'),
                    desc: tr('Klibi bu saniyede ikiye böl', 'Cut clip right here'),
                    icon: Scissors,
                    accent: '#FB7185',
                  },
                  {
                    id: 'tab:speed',
                    label: tr('Hız, Ters & Keyframe', 'Speed, Reverse & Keyframe'),
                    desc: tr('Yavaşlat, hızlandır, keyframe', 'Slow-mo, speed, keyframes'),
                    icon: Gauge,
                    accent: '#F472B6',
                    active: activeTab === 'speed',
                  },
                  {
                    id: 'tab:fx',
                    label: tr('Stil & FX', 'Style & FX'),
                    desc: tr('Efektler, animasyon, renk, filigran', 'Effects, animation, color, mark'),
                    icon: Sparkles,
                    accent: '#A78BFA',
                    active: activeTab === 'fx',
                  },
                ],
              },
              {
                id: 've-audio',
                label: tr('Ses Stüdyosu', 'Audio Studio'),
                subtitle: tr('Ses düzeyi, müzik, susturma', 'Volume, music & mute'),
                icon: AudioLines,
                accent: '#34D399',
                items: [
                  {
                    id: 'tab:audio',
                    label: tr('Ses & Miks Paneli', 'Audio & Mix Panel'),
                    desc: tr('Düzey, EQ, dış ses ekle', 'Levels, EQ, add voice/music'),
                    icon: AudioLines,
                    active: activeTab === 'audio',
                  },
                  {
                    id: 'act:mute',
                    label: project.masterMuted
                      ? tr('Sesi Tekrar Aç', 'Unmute Master Audio')
                      : tr('Videoyu Sessize Al', 'Mute Master Audio'),
                    desc: project.masterMuted
                      ? tr('Şu an sessiz', 'Currently muted')
                      : tr('Ana sesi anında kapat', 'Instantly mute main audio'),
                    icon: Music,
                    accent: '#10B981',
                    active: project.masterMuted,
                  },
                ],
              },
              {
                id: 've-look',
                label: tr('Kadraj & Renk', 'Frame & Color'),
                subtitle: tr('Oran, döndürme ve filtreler', 'Aspect, rotate & grading'),
                icon: Palette,
                accent: '#A78BFA',
                items: [
                  {
                    id: 'tab:transform',
                    label: tr('Kadraj & Döndür', 'Crop & Transform'),
                    desc: tr('9:16, 1:1, çevir, ölçekle', '9:16, 1:1, flip, scale'),
                    icon: Crop,
                    accent: '#2DD4BF',
                    active: activeTab === 'transform',
                  },
                  {
                    id: 'tab:color',
                    label: tr('Renk & Filtreler', 'Color & Filters'),
                    desc: tr('Sinematik presetler & ton', 'Cinematic presets & grading'),
                    icon: Palette,
                    accent: '#A78BFA',
                    active: activeTab === 'color',
                  },
                  {
                    id: 'act:compare',
                    label: compareOriginal
                      ? tr('Karşılaştırmayı Kapat', 'Exit Compare View')
                      : tr('Önce / Sonra Karşılaştır', 'Compare Before / After'),
                    desc: tr('Orijinal kare ile kıyasla', 'Inspect raw vs edited'),
                    icon: Columns2,
                    accent: '#38BDF8',
                    active: compareOriginal,
                  },
                ],
              },
              {
                id: 've-overlay',
                label: tr('Metin & Damga', 'Text & Watermark'),
                subtitle: tr('Başlık, altyazı ve logo', 'Titles, captions & mark'),
                icon: Type,
                accent: '#C084FC',
                items: [
                  {
                    id: 'tab:text',
                    label: tr('Metin & Altyazı', 'Text & Captions'),
                    desc: tr('Yazı katmanı ekle/düzenle', 'Add or style text layers'),
                    icon: Type,
                    active: activeTab === 'text',
                  },
                  {
                    id: 'tab:watermark',
                    label: tr('Filigran & Logo', 'Watermark & Logo'),
                    desc: tr('Konum ve şeffaflık ayarı', 'Position & opacity control'),
                    icon: Stamp,
                    accent: '#FB923C',
                    active: activeTab === 'watermark',
                  },
                ],
              },
              {
                id: 've-export',
                label: tr('Dışa Aktar', 'Export'),
                subtitle: tr('Çözünürlük, FPS ve çıktı', 'Resolution, FPS & render'),
                icon: SlidersHorizontal,
                accent: '#FB7185',
                items: [
                  {
                    id: 'tab:export',
                    label: tr('Format & Kalite', 'Format & Quality'),
                    desc: tr('4K / 1080p, MP4 / WebM', '4K / 1080p, MP4 / WebM'),
                    icon: SlidersHorizontal,
                    active: activeTab === 'export',
                  },
                  {
                    id: 'act:export_now',
                    label: tr('Hemen Dışa Aktar', 'Export Now'),
                    desc: tr('Çıktı onay penceresini aç', 'Open export confirmation'),
                    icon: Download,
                    accent: '#F43F5E',
                  },
                ],
              },
            ] as LauncherCategoryNode[]
          }
          onSelect={(actionId) => {
            setExpEditorLauncherOpen(false);
            if (actionId.startsWith('tab:')) {
              const nextTab = actionId.slice(4) as VideoEditorTab;
              openEditorTab(nextTab, undefined, true);
              return;
            }
            if (actionId === 'act:split') {
              handleSplitAtPlayhead();
              return;
            }
            if (actionId === 'act:mute') {
              commitProject((prev) => ({...prev, masterMuted: !prev.masterMuted}));
              setActiveTab('audio');
              setIsInspectorOpen(true);
              return;
            }
            if (actionId === 'act:compare') {
              setCompareOriginal((v) => !v);
              return;
            }
            if (actionId === 'act:export_now') {
              setShowExportConfirm(true);
            }
          }}
          onDismiss={() => setExpEditorLauncherOpen(false)}
        />
        );
      })()}

      {/* Hidden Multi-Video Import, .morph Package & Source Relink Inputs */}
      <input
        ref={mediaImportInputRef}
        type="file"
        accept="video/*"
        multiple
        className="hidden"
        onChange={(e) => void handleImportMultiVideos(e)}
      />
      <input
        ref={morphImportInputRef}
        type="file"
        accept=".morph,.json"
        className="hidden"
        onChange={handleImportMorphPackage}
      />
      <input
        ref={relinkVideoInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={handleRelinkVideoFile}
      />

      {/* MODULAR PROJECTS, TEMPLATES, RELINK & .MORPH PACKAGE MODAL */}
      <ProjectsModal
        open={showProjectsModal}
        isTr={isTr}
        isBusyPackage={isBusyPackage}
        savedProjects={savedProjects}
        onClose={() => setShowProjectsModal(false)}
        onExportMorph={() => void handleExportMorphPackage()}
        onTriggerImportMorph={() => morphImportInputRef.current?.click()}
        onTriggerRelinkVideo={() => relinkVideoInputRef.current?.click()}
        onApplyTemplate={handleApplySocialTemplate}
        onLoadProject={(p) => void handleLoadProject(p)}
        onDuplicateProject={(id) =>
          void duplicateNleProjectIdb(id)
            .then(setSavedProjects)
            .catch(() => notifyStatus(tr('Proje kopyalanamadı.', 'Failed to duplicate project.')))
        }
        onDeleteProject={(id) =>
          void deleteNleProjectIdb(id)
            .then(setSavedProjects)
            .catch(() => notifyStatus(tr('Proje silinemedi.', 'Failed to delete project.')))
        }
      />

      {/* FLOATING VIDEO CLIP QUICK-ACTION POPUP */}
      <ClipQuickActionPopup
        open={Boolean(popupVideoClip)}
        isTr={isTr}
        clip={popupVideoClip}
        canDelete={popupVideoCanDelete}
        canSplit={popupVideoCanSplit}
        onClose={() => setItemPopup(null)}
        onSplit={handleSplitAtPlayhead}
        onDuplicate={handleDuplicateClip}
        onToggleMute={() => {
          if (!popupVideoClip) return;
          commitProject((prev) => ({
            ...prev,
            videoClips: prev.videoClips.map((c) =>
              c.id === popupVideoClip.id ? {...c, muted: !c.muted} : c
            ),
          }));
        }}
        onToggleLayer={handleToggleSelectedClipLayer}
        onDetachAudio={
          popupVideoClip && !popupVideoClip.audioDetached
            ? () => {
                detachOriginalAudioClip(popupVideoClip.id, false);
              }
            : undefined
        }
        onReattachAudio={
          popupVideoClip && popupVideoClip.audioDetached
            ? () => {
                reattachOriginalAudioClip(popupVideoClip.id);
              }
            : undefined
        }
        onTogglePipMode={
          popupVideoClip && getClipTrackIndex(popupVideoClip) >= 1
            ? () =>
                handleSetClipLayerMode(
                  popupVideoClip.id,
                  isClipPipOverlay(popupVideoClip) ? 'video' : 'pip'
                )
            : undefined
        }
        onOpenFx={() => {
          setActiveTab('fx');
          if (isPortraitMode) setIsInspectorOpen(true);
        }}
        onOpenTransition={() => {
          if (popupVideoClip) setSeamTransition({type: 'video', id: popupVideoClip.id});
        }}
        onReorderLeft={
          popupVideoClip
            ? () => {
                commitProject((prev) => ({
                  ...prev,
                  videoClips: reorderClipByStep(
                    prev.videoClips,
                    popupVideoClip.id,
                    -1,
                    prev.fps,
                    Boolean(prev.allowVideoLayerOverlap)
                  ),
                }));
              }
            : undefined
        }
        onReorderRight={
          popupVideoClip
            ? () => {
                commitProject((prev) => ({
                  ...prev,
                  videoClips: reorderClipByStep(
                    prev.videoClips,
                    popupVideoClip.id,
                    1,
                    prev.fps,
                    Boolean(prev.allowVideoLayerOverlap)
                  ),
                }));
              }
            : undefined
        }
        onDeleteKeepGap={handleNormalDelete}
        onRippleDelete={handleRippleDelete}
      />

      {/* FLOATING AUDIO & TEXT QUICK-ACTION POPUP */}
      <MediaLayerQuickPopup
        open={Boolean(popupAudioClip || popupTextClip)}
        isTr={isTr}
        layerType={itemPopup?.type === 'audio' ? 'audio' : 'text'}
        audioClip={popupAudioClip}
        textClip={popupTextClip}
        canSplit={popupMediaCanSplit}
        onClose={() => setItemPopup(null)}
        onSplit={handleSplitAtPlayhead}
        onDuplicate={handleDuplicateClip}
        onSwitchRow={handleToggleSelectedClipLayer}
        onToggleMute={
          popupAudioClip
            ? () => {
                commitProject((prev) => ({
                  ...prev,
                  audioClips: prev.audioClips.map((a) =>
                    a.id === popupAudioClip.id ? {...a, muted: !a.muted} : a
                  ),
                }));
              }
            : undefined
        }
        onReattachAudio={
          popupAudioClip && popupAudioClip.id.startsWith('aud-detached-')
            ? () => {
                reattachOriginalAudioClip(
                  popupAudioClip.detachedFromVideoClipId,
                  popupAudioClip.id
                );
              }
            : undefined
        }
        onOpenInspector={() => {
          setActiveTab(itemPopup?.type === 'audio' ? 'audio' : 'text');
          if (isPortraitMode) setIsInspectorOpen(true);
        }}
        onOpenTransition={() => {
          if (itemPopup && (itemPopup.type === 'audio' || itemPopup.type === 'text')) {
            setSeamTransition({type: itemPopup.type, id: itemPopup.id});
          }
        }}
        onDelete={handleNormalDelete}
      />

      {/* INTERACTIVE CUT-SEAM TRANSITION PICKER POPUP (Video, Audio, & Text) */}
      <TransitionPickerPopup
        open={Boolean(seamTarget)}
        isTr={isTr}
        targetType={seamTarget?.type ?? 'video'}
        targetId={seamTarget?.id ?? ''}
        targetLabel={seamTarget?.label ?? ''}
        currentTransition={seamTarget?.transition ?? 'none'}
        currentDurationSec={seamTarget?.durationSec ?? 0.5}
        onClose={() => setSeamTransition(null)}
        onUpdateTransition={handleUpdateSeamTransition}
        onPreviewTransition={handlePreviewTransitionSeam}
      />

      {/* EXPORT CONFIRMATION & SUMMARY POPUP */}
      <ExportConfirmPopup
        open={showExportConfirm}
        isTr={isTr}
        project={project}
        targetWidth={targetDimensions.w}
        targetHeight={targetDimensions.h}
        totalTimelineDur={totalTimelineDur}
        estimatedBytes={estimatedBytes}
        isPreparingExport={isPreparingExport}
        onClose={() => setShowExportConfirm(false)}
        onOpenSettings={() => {
          setActiveTab('export');
          if (isPortraitMode) setIsInspectorOpen(true);
        }}
        onCapTo1080p={() => {
          setProject((prev) => ({
            ...prev,
            exportSettings: {...prev.exportSettings, resolution: '1080'},
          }));
        }}
        onConfirmExport={() => void executeExport('export')}
      />

      {showVideoExtras && (
        <Suspense fallback={null}>
          <LazyVideoExtrasDrawer
            open={showVideoExtras}
            lang={lang}
            videoWidth={targetDimensions.w}
            videoHeight={targetDimensions.h}
            durationSec={totalTimelineDur}
            targetLayerLabel={(() => {
              const target = resolveMotionTrackTargetLayer({
                selectedLayerType,
                selectedTextId,
                selectedClipId,
                selectedShapeId,
                textClips: project.textClips,
                videoClips: project.videoClips.map((c) => ({
                  id: c.id,
                  label: c.label,
                  isPip: isClipPipOverlay(c),
                })),
                shapeClips: project.shapeClips ?? [],
                priority: loadPrefs().expMotionTrackPriority ?? 'pip_first',
              });
              if (!target) return null;
              return lang === 'tr' ? target.labelTr : target.labelEn;
            })()}
            onToast={notifyStatus}
            onApplyMotionTrackToLayer={(trackKfs) => {
              if (!trackKfs || trackKfs.length === 0) return;
              const target = resolveMotionTrackTargetLayer({
                selectedLayerType,
                selectedTextId,
                selectedClipId,
                selectedShapeId,
                textClips: project.textClips,
                videoClips: project.videoClips.map((c) => ({
                  id: c.id,
                  label: c.label,
                  isPip: isClipPipOverlay(c),
                })),
                shapeClips: project.shapeClips ?? [],
                priority: loadPrefs().expMotionTrackPriority ?? 'pip_first',
              });
              if (!target) {
                notifyStatus(
                  tr(
                    'Lütfen önce bir PiP video/görsel, metin veya şekil katmanı seçin.',
                    'Please select a PiP video/image, text, or shape layer first.'
                  )
                );
                return;
              }
              const normalizedPoints = trackKfs.map((pt) => ({
                timeOffsetSec: Number(Math.max(0, pt.timeSec - trackKfs[0].timeSec).toFixed(3)),
                x: Math.max(0, Math.min(1, pt.x + (typeof pt.w === 'number' ? pt.w / 2 : 0))),
                y: Math.max(0, Math.min(1, pt.y + (typeof pt.h === 'number' ? pt.h / 2 : 0))),
              }));
              if (target.kind === 'text') {
                commitProject((prev) => ({
                  ...prev,
                  textClips: prev.textClips.map((t) =>
                    t.id === target.id
                      ? {...t, motionKeyframes: normalizedPoints}
                      : t
                  ),
                }));
                notifyStatus(
                  tr(
                    `Hareket takibi seçili metin katmanına uygulandı (${trackKfs.length} kare).`,
                    `Applied motion tracking to selected text layer (${trackKfs.length} frames).`
                  )
                );
                return;
              }
              if (target.kind === 'shape') {
                commitProject((prev) => ({
                  ...prev,
                  shapeClips: (prev.shapeClips ?? []).map((s) =>
                    s.id === target.id
                      ? {...s, motionKeyframes: normalizedPoints}
                      : s
                  ),
                }));
                notifyStatus(
                  tr(
                    `Hareket takibi seçili şekil katmanına uygulandı (${trackKfs.length} kare).`,
                    `Applied motion tracking to selected shape layer (${trackKfs.length} frames).`
                  )
                );
                return;
              }
              const targetPip = project.videoClips.find((c) => c.id === target.id && isClipPipOverlay(c));
              if (targetPip) {
                const dur = clipTimelineDuration(targetPip);
                const baseZoom = targetPip.keyframes?.[0]?.zoom ?? 1;
                const baseOpacity = targetPip.keyframes?.[0]?.opacity ?? 100;
                const pipKfs = buildPipKeyframesFromTrack(
                  trackKfs,
                  dur,
                  baseZoom,
                  baseOpacity,
                  targetPip.keyframes
                );
                commitProject((prev) => ({
                  ...prev,
                  videoClips: prev.videoClips.map((c) =>
                    c.id === targetPip.id ? {...c, keyframes: pipKfs} : c
                  ),
                }));
                notifyStatus(
                  tr(
                    `Hareket takibi seçili PiP katmanına uygulandı (${pipKfs.length} kare).`,
                    `Applied motion tracking to selected PiP layer (${pipKfs.length} frames).`
                  )
                );
              }
            }}
            onClose={() => setShowVideoExtras(false)}
          />
        </Suspense>
      )}

      {/* Safe Unsaved-Changes Exit Confirmation Dialog */}
      {showUnsavedExitDialog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ve-unsaved-exit-title"
          className="fixed inset-0 z-[130] flex items-center justify-center overflow-hidden overscroll-contain bg-black/75 p-4 pb-[calc(var(--morph-safe-bottom)+1rem)] backdrop-blur-sm"
        >
          <div className="max-h-[90%] w-full max-w-sm overflow-y-auto overscroll-contain rounded-2xl border border-white/[0.12] bg-[#141418] p-4 shadow-2xl">
            <h3 id="ve-unsaved-exit-title" className="text-sm font-extrabold text-white">
              {tr('Kaydedilmemiş Değişiklikler Var', 'Unsaved Changes')}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-white/65">
              {tr(
                'Editörden çıkmadan önce projenizi cihazınıza kaydetmek ister misiniz? Tüm klipler, V2 PiP katmanları ve ses miksajınız korunur.',
                'Save your project on this device before leaving the editor? All video clips, V2 PiP overlays, and audio mixes will be preserved.'
              )}
            </p>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowUnsavedExitDialog(false)}
                className="min-h-[40px] rounded-lg border border-white/[0.12] bg-white/[0.05] px-3.5 py-2 text-xs font-bold text-white/80 hover:bg-white/[0.1]"
              >
                {tr('İptal', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  // [VE-01] Guard unmount flushNleDraft so discarded draft is NEVER rewritten
                  discardedOnExitRef.current = true;
                  setShowUnsavedExitDialog(false);
                  setHasUnsavedChanges(false);
                  try {
                    window.localStorage.removeItem(syncDraftStorageKey);
                  } catch {
                    // Ignore storage removal errors
                  }
                  void clearActiveNleDraft();
                  onBack();
                }}
                className="min-h-[40px] rounded-lg border border-rose-500/40 bg-rose-500/15 px-3.5 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/25"
              >
                {tr('Kaydetmeden Çık', 'Discard & Exit')}
              </button>
              <button
                type="button"
                onClick={() => {
                  void handleSaveProject()
                    .then(() => {
                      discardedOnExitRef.current = true;
                      try {
                        window.localStorage.removeItem(syncDraftStorageKey);
                      } catch {
                        // Ignore storage removal errors
                      }
                      void clearActiveNleDraft();
                      setShowUnsavedExitDialog(false);
                      onBack();
                    })
                    .catch((err) => {
                      notifyStatus(
                        err instanceof Error
                          ? err.message
                          : tr('Proje kaydedilemedi.', 'Failed to save project.')
                      );
                    });
                }}
                className="min-h-[40px] rounded-lg bg-[#F43F5E] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#FB7185]"
              >
                {tr('Kaydet & Çık', 'Save & Exit')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* [VE-20] Timestamped Crash / Session Recovery Dialog */}
      {pendingRecoveryDraft && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ve-recovery-title"
          className="fixed inset-0 z-[135] flex items-center justify-center overflow-hidden overscroll-contain bg-black/75 p-4 pb-[calc(var(--morph-safe-bottom)+1rem)] backdrop-blur-sm"
        >
          <div className="max-h-[90%] w-full max-w-sm overflow-y-auto overscroll-contain rounded-2xl border border-white/[0.12] bg-[#141418] p-4 shadow-2xl">
            <h3 id="ve-recovery-title" className="text-sm font-extrabold text-white">
              {tr('Önceki Oturum Bulundu', 'Previous Session Found')}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-white/70">
              {tr(
                `${new Date(pendingRecoveryDraft.savedAt).toLocaleString('tr-TR')} tarihli taslak kaydı bulundu (${pendingRecoveryDraft.state.videoClips.length} klip). Kaldığınız yerden devam etmek ister misiniz?`,
                `Found a saved draft from ${new Date(pendingRecoveryDraft.savedAt).toLocaleString('en-US')} (${pendingRecoveryDraft.state.videoClips.length} clip(s)). Restore where you left off?`
              )}
            </p>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingRecoveryDraft(null);
                  try {
                    window.localStorage.removeItem(syncDraftStorageKey);
                  } catch {
                    // Ignore storage removal errors
                  }
                  void clearActiveNleDraft();
                  notifyStatus(tr('Sıfırdan yeni oturum başlatıldı.', 'Started a fresh session.'));
                }}
                className="min-h-[40px] rounded-lg border border-white/[0.14] bg-white/[0.06] px-3.5 py-2 text-xs font-bold text-white/80 hover:bg-white/[0.12]"
              >
                {tr('Sıfırdan Başla', 'Start Fresh')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const migratedDraft = pendingRecoveryDraft.state;
                  setPendingRecoveryDraft(null);
                  draftRestoredRef.current = true;
                  projectRef.current = migratedDraft;
                  setProject(migratedDraft);
                  setExtraTrackRows(migratedDraft.extraTrackRows ?? {audio: 0, text: 0, pip: 0});
                  resetHistoryState(migratedDraft);
                  setSelectedClipId(migratedDraft.videoClips[0]?.id || 'clip-main-1');
                  setHasUnsavedChanges(false);
                  notifyStatus(
                    tr(
                      'Önceki zaman çizelgesi oturumu kurtarıldı.',
                      'Previous timeline session recovered.'
                    )
                  );
                }}
                className="min-h-[40px] rounded-lg bg-[#F43F5E] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#FB7185]"
              >
                {tr('Önceki Oturumu Kurtar', 'Restore Previous Session')}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Desktop-Web-Only Keyboard Shortcuts Reference Modal (NEVER shown on mobile/touch or native APK) */}
      {isDesktopWeb && !isPortraitMode && showShortcutsModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={tr('Klavye Kısayolları', 'Keyboard Shortcuts')}
          onClick={() => setShowShortcutsModal(false)}
          className="fixed inset-0 z-[95] hidden items-center justify-center bg-black/75 p-4 backdrop-blur-sm lg:flex"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90%] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl border border-white/[0.12] bg-[#141418] p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <div>
                <h3 className="text-sm font-extrabold text-white">
                  {tr('Masaüstü Klavye Kısayolları', 'Desktop Keyboard Shortcuts')}
                </h3>
                <p className="mt-0.5 text-[11px] text-white/55">
                  {tr('Sadece masaüstü web tarayıcıda etkindir.', 'Available on desktop web browsers.')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowShortcutsModal(false)}
                aria-label={tr('Kapat', 'Close')}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/[0.06] text-white/75 hover:bg-white/[0.12] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 space-y-2 text-xs">
              {[
                {keys: 'Space', label: tr('Oynat / Duraklat', 'Play / Pause')},
                {keys: '← / →', label: tr('1 Kare Geri / İleri', 'Step Back / Forward 1 Frame')},
                {keys: 'Ctrl + Z', label: tr('Geri Al', 'Undo')},
                {keys: 'Ctrl + Y', label: tr('İleri Al', 'Redo')},
                {keys: 'Esc', label: tr('Açık Pencereyi / Tam Ekranı Kapat', 'Close Modal / Exit Fullscreen')},
                {keys: '?', label: tr('Bu Kısayol Rehberini Aç / Kapat', 'Toggle Shortcuts Guide')},
              ].map((row) => (
                <div
                  key={row.keys}
                  className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-2"
                >
                  <span className="text-white/80">{row.label}</span>
                  <kbd className="font-mono-num rounded-md border border-white/15 bg-black/50 px-2 py-0.5 text-[11px] font-bold text-white">
                    {row.keys}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
      {/* Mobile Landscape Lock & Portrait Recommendation Overlay */}
      {(isMobileLandscapeBlocked || landscapeLockNoticeOpen) && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ve-portrait-lock-title"
          className="fixed inset-0 z-[120] flex items-center justify-center overflow-hidden overscroll-contain bg-[#07080B]/96 px-4 py-4 pt-safe pb-safe px-safe backdrop-blur-xl"
          onClick={() => {
            if (!isMobileLandscapeBlocked) setLandscapeLockNoticeOpen(false);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-[90%] w-full max-w-md flex-col items-center gap-4 overflow-y-auto overscroll-contain rounded-3xl border border-white/[0.12] bg-[#12131A] p-5 text-center shadow-[0_24px_80px_rgba(0,0,0,0.75)] [@media(max-height:500px)]:max-w-lg [@media(max-height:500px)]:flex-row [@media(max-height:500px)]:items-center [@media(max-height:500px)]:gap-5 [@media(max-height:500px)]:p-4 [@media(max-height:500px)]:text-left"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-12 left-1/2 h-28 w-48 -translate-x-1/2 rounded-full bg-[var(--accent)]/18 blur-2xl"
            />
            <div className="relative flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-[var(--accent)]/35 bg-[var(--accent)]/12 text-[var(--accent)] [@media(max-height:500px)]:h-16 [@media(max-height:500px)]:w-16">
              <svg
                viewBox="0 0 48 48"
                fill="none"
                aria-hidden="true"
                className="morph-rotate-portrait-icon h-11 w-11 [@media(max-height:500px)]:h-9 [@media(max-height:500px)]:w-9"
              >
                <rect
                  x="13"
                  y="6"
                  width="22"
                  height="36"
                  rx="4.5"
                  stroke="currentColor"
                  strokeWidth="2.5"
                />
                <line
                  x1="20"
                  y1="37"
                  x2="28"
                  y2="37"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <path
                  d="M21 19 L28 24 L21 29 Z"
                  fill="currentColor"
                  fillOpacity="0.9"
                />
              </svg>
            </div>

            <div className="relative min-w-0 flex-1">
              <p className="text-[10.5px] font-extrabold uppercase tracking-[0.16em] text-[var(--accent)]">
                {tr('Video Düzenleyici · Dikey Kilit', 'Video Editor · Portrait Lock')}
              </p>
              <h2
                id="ve-portrait-lock-title"
                className="mt-1 text-base font-extrabold tracking-tight text-white sm:text-lg"
              >
                {tr('Dikey Kullanım Önerilir', 'Portrait Mode Recommended')}
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-white/70">
                {tr(
                  'En akıcı kurgu, önizleme ve zaman çizelgesi deneyimi için dikey kullanım öneriyoruz. Video düzenleyici mobil cihazlarda dikey moda kilitlenmiştir.',
                  'For the smoothest timeline, preview, and touch editing experience, we recommend portrait mode. The video editor is locked to portrait on mobile devices.'
                )}
              </p>

              {orientationLockHint && isMobileLandscapeBlocked && (
                <p className="mt-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-200">
                  {tr(
                    'Tarayıcı otomatik döndürmeyi sınırlıyorsa lütfen telefonunuzu dikey konuma çevirin.',
                    'If your browser restricts auto-rotation, please rotate your phone upright.'
                  )}
                </p>
              )}

              <div className="mt-4 flex flex-wrap items-center justify-center gap-2 [@media(max-height:500px)]:justify-start">
                {isMobileLandscapeBlocked ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void requestPortraitRelock()}
                      className="morph-accent-btn flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 text-xs font-extrabold shadow-md whitespace-nowrap"
                    >
                      <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                      <span>{tr('Dikey Moda Kilitle', 'Lock to Portrait')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleRequestExit}
                      className="flex min-h-[44px] items-center justify-center rounded-xl border border-white/15 bg-white/[0.06] px-4 text-xs font-bold text-white/85 transition-colors hover:bg-white/[0.12] whitespace-nowrap"
                    >
                      {tr('Editörden Çık', 'Exit Editor')}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setLandscapeLockNoticeOpen(false)}
                    className="morph-accent-btn flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-5 text-xs font-extrabold shadow-md sm:w-auto"
                  >
                    <Check className="h-4 w-4 shrink-0" />
                    <span>{tr('Tamam, Dikeyde Devam Et', 'Got it, Stay in Portrait')}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Floating Glass Studio Drag Token (Diğer 8: Tut-Sürükle Bara Bırak) */}
      {styleFxCardDrag && (() => {
        const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
        const clampedX = Math.min(vw - 84, Math.max(84, styleFxCardDrag.x));
        const isOverRail = styleFxCardDrag.hoverTimeSec !== null;
        const hoverClip = styleFxCardDrag.hoverClipId
          ? project.videoClips.find((c) => c.id === styleFxCardDrag.hoverClipId) ?? null
          : null;
        const animGroupLabel =
          styleFxCardDrag.payload.kind === 'anim'
            ? styleFxCardDrag.payload.animGroup === 'in'
              ? tr('Giriş', 'In')
              : styleFxCardDrag.payload.animGroup === 'out'
                ? tr('Çıkış', 'Out')
                : tr('Kombo', 'Combo')
            : null;
        return (
          <div
            style={{
              left: `${clampedX}px`,
              top: `${Math.max(36, styleFxCardDrag.y - 54)}px`,
              borderColor: isOverRail ? styleFxCardDrag.payload.accent : 'rgba(255,255,255,0.22)',
              boxShadow: isOverRail
                ? `0 12px 32px rgba(0,0,0,0.75), 0 0 18px ${styleFxCardDrag.payload.accent}55`
                : '0 10px 28px rgba(0,0,0,0.7)',
            }}
            className="pointer-events-none fixed z-[140] -translate-x-1/2 -translate-y-1/2 flex items-center gap-2 rounded-2xl border bg-[#0E0D16]/95 px-2.5 py-2 text-white backdrop-blur-xl transition-[border-color,box-shadow] duration-150"
          >
            <span
              style={{
                backgroundColor: `${styleFxCardDrag.payload.accent}28`,
                borderColor: `${styleFxCardDrag.payload.accent}80`,
              }}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border"
            >
              {styleFxCardDrag.payload.kind === 'fx' ? (
                <Sparkles className="h-3.5 w-3.5" style={{color: styleFxCardDrag.payload.accent}} />
              ) : (
                <Wand2 className="h-3.5 w-3.5" style={{color: styleFxCardDrag.payload.accent}} />
              )}
            </span>
            <div className="flex min-w-0 flex-col leading-tight">
              <span className="max-w-[140px] truncate text-[11px] font-extrabold text-white">
                {styleFxCardDrag.payload.label}
              </span>
              <span className="font-mono-num mt-0.5 flex items-center gap-1 whitespace-nowrap text-[9.5px] font-semibold">
                {isOverRail ? (
                  styleFxCardDrag.payload.kind === 'fx' ? (
                    <>
                      <span style={{color: styleFxCardDrag.payload.accent}}>
                        {tr('Bırak', 'Drop')} · {styleFxCardDrag.hoverTimeSec!.toFixed(1)}s
                      </span>
                      {styleFxCardDrag.snapped && (
                        <Magnet className="h-2.5 w-2.5 shrink-0 text-[#38BDF8]" />
                      )}
                    </>
                  ) : (
                    <span className="text-[#7DD3FC]">
                      {hoverClip ? hoverClip.label : tr('Klip', 'Clip')} · {animGroupLabel}
                    </span>
                  )
                ) : (
                  <span className="flex items-center gap-0.5 text-white/60">
                    <ArrowUp className="h-2.5 w-2.5 shrink-0" />
                    <span>{tr('Yukarı bara bırak', 'Drag up to rail')}</span>
                  </span>
                )}
              </span>
            </div>
            {/* Subtle directional anchor dot pointing toward drop target */}
            <span
              style={{
                backgroundColor: isOverRail ? styleFxCardDrag.payload.accent : 'rgba(255,255,255,0.45)',
              }}
              className="absolute -bottom-[4px] left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 rounded-[1px]"
            />
          </div>
        );
      })()}
    </div>
  );
};
