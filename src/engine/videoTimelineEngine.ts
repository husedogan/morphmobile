import {PRIMARY_MEDIA_ID, ProjectMediaAssetMeta} from './mediaLibraryEngine';
import type {
  ClipAnimComboPreset,
  ClipAnimInPreset,
  ClipAnimOutPreset,
  VideoVisualFxPreset,
} from './capcutCatalog';
import type {
  TextAnimInPreset,
  TextAnimLoopPreset,
  TextAnimOutPreset,
} from './textAnimationEngine';

export type {
  ClipAnimComboPreset,
  ClipAnimInPreset,
  ClipAnimOutPreset,
  VideoVisualFxPreset,
} from './capcutCatalog';
export type {
  TextAnimInPreset,
  TextAnimLoopPreset,
  TextAnimOutPreset,
} from './textAnimationEngine';

export const TIMELINE_TIMEBASE_TICKS = 90000;

export function secToTimelineTicks(sec: number): number {
  if (!Number.isFinite(sec)) return 0;
  return Math.round(sec * TIMELINE_TIMEBASE_TICKS);
}

export function timelineTicksToSec(ticks: number): number {
  if (!Number.isFinite(ticks)) return 0;
  return ticks / TIMELINE_TIMEBASE_TICKS;
}

export function snapSecToTimelineTick(sec: number): number {
  return timelineTicksToSec(secToTimelineTicks(sec));
}

export type ProjectFps = number;
export type AspectRatioPreset = 'orig' | 'free' | '16:9' | '9:16' | '1:1' | '4:5' | '3:4';
export type FitFillMode = 'crop' | 'blur' | 'pad';

export const ASPECT_RATIO_VALUES: Record<string, number> = {
  '16:9': 16 / 9,
  '9:16': 9 / 16,
  '1:1': 1,
  '4:5': 4 / 5,
  '3:4': 3 / 4,
};

export type ColorFilterPreset =
  | 'orig'
  | 'cinema'
  | 'vintage'
  | 'warm'
  | 'cold'
  | 'bw'
  | 'film'
  | 'retro';

export type ClipTransitionType =
  | 'none'
  | 'fade'
  | 'dissolve'
  | 'slide'
  | 'zoom'
  | 'blur'
  | 'wipe';

export type TextAnimationPreset = TextAnimInPreset;

export type ExportResolution = 'orig' | '2160' | '1440' | '1080' | '720' | '480';
export type ExportQualityCrf = '18' | '23' | '28';
export type ExportCodec = 'h264' | 'h265';
export type ExportFormat = 'mp4' | 'mov' | 'webm' | 'mkv' | 'gif';

export interface CropBoxRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const toEven = (n: number): number => {
  const v = Math.max(2, Math.round(n));
  return v % 2 === 0 ? v : v + 1;
};

/**
 * Single source of truth for project output geometry.
 *
 * Both the live preview (CSS) and the FFmpeg export pipeline MUST derive their
 * canvas size from this function. Keeping the calculation in one place is what
 * prevents the "trimmed clip stretches when lengthened" class of bugs: clip
 * duration / speed / timeline math never feed into it, and neither side may
 * scale X and Y independently.
 *
 * Invariants:
 *  - The source pixel aspect ratio is never altered.
 *  - A preset frame is reached by trimming (crop) or letterboxing (pad/blur),
 *    never by stretching.
 *  - Output dimensions are always even (H.264 yuv420p requirement).
 *  - A custom crop box is honoured before the preset is applied.
 */
export function resolveOutputDimensions(params: {
  sourceWidth: number;
  sourceHeight: number;
  rotateDeg?: number;
  cropBox?: CropBoxRect | null;
  aspectRatio?: AspectRatioPreset;
  /** Export resolution cap: limits the short edge (720 → 1280×720 etc). */
  maxShortEdge?: number;
}): {w: number; h: number; sourceW: number; sourceH: number} {
  const rot = params.rotateDeg ?? 0;
  const rot90 = rot === 90 || rot === 270;
  const rawW = params.sourceWidth > 0 ? params.sourceWidth : 1280;
  const rawH = params.sourceHeight > 0 ? params.sourceHeight : 720;
  const srcW = rot90 ? rawH : rawW;
  const srcH = rot90 ? rawW : rawH;

  const crop = params.cropBox ?? {x: 0, y: 0, w: 1, h: 1};
  const cropW = Math.min(1, Math.max(0.01, crop.w));
  const cropH = Math.min(1, Math.max(0.01, crop.h));

  // Start from the cropped source, preserving its aspect ratio exactly.
  let w = srcW * cropW;
  let h = srcH * cropH;

  const preset = params.aspectRatio ?? 'orig';
  const ratio = ASPECT_RATIO_VALUES[preset];
  if (ratio) {
    // Fit the cropped source inside the preset frame (letterbox / pillarbox),
    // which keeps every pixel square. No independent X/Y scaling.
    const srcRatio = w / Math.max(1e-6, h);
    if (srcRatio > ratio) {
      w = h * ratio;
    } else if (srcRatio < ratio) {
      h = w / ratio;
    }
  }

  const capped = applyResolutionCap(toEven(w), toEven(h), params.maxShortEdge);
  return {
    w: capped.w,
    h: capped.h,
    sourceW: toEven(srcW * cropW),
    sourceH: toEven(srcH * cropH),
  };
}

/** Export resolution presets → short-edge cap (mirrors ffmpegOps `resolution`). */
export const EXPORT_RESOLUTION_SHORT_EDGE: Record<string, number> = {
  '2160': 2160,
  '1440': 1440,
  '1080': 1080,
  '720': 720,
  '480': 480,
};

/**
 * Applies the export resolution cap while keeping the aspect ratio intact.
 * Both preview and export must run this so the on-screen frame matches the file.
 */
export function applyResolutionCap(
  w: number,
  h: number,
  maxShortEdge: number | undefined
): {w: number; h: number} {
  if (!maxShortEdge || maxShortEdge <= 0) return {w, h};
  const minEdge = Math.min(w, h);
  if (minEdge <= maxShortEdge) return {w, h};
  const k = maxShortEdge / minEdge;
  return {w: toEven(w * k), h: toEven(h * k)};
}

export type KeyframeEasingType = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'bezier';

// [Roadmap Stage 4] Cubic Bezier curve presets for keyframe easing
export const KEYFRAME_BEZIER_PRESETS: Record<
  'smooth' | 'snappy' | 'elastic' | 'dramatic',
  {labelTr: string; labelEn: string; points: [number, number, number, number]}
> = {
  smooth: {labelTr: 'Akıcı', labelEn: 'Smooth', points: [0.42, 0, 0.58, 1]},
  snappy: {labelTr: 'Hızlı Vuruş', labelEn: 'Snappy', points: [0.16, 1, 0.3, 1]},
  elastic: {labelTr: 'Esnek', labelEn: 'Elastic', points: [0.34, 1.56, 0.64, 1]},
  dramatic: {labelTr: 'Dramatik', labelEn: 'Dramatic', points: [0.85, 0, 0.15, 1]},
};

export interface MotionTrackPoint {
  timeOffsetSec: number;
  x: number; // 0..1 normalized center X
  y: number; // 0..1 normalized center Y
}

export interface ClipKeyframe {
  id: string;
  timeOffsetSec: number;
  zoom: number;
  opacity: number;
  posX?: number;
  posY?: number;
  rotation?: number;
  easing?: KeyframeEasingType;
  /** Optional cubic-bezier control points [x1, y1, x2, y2] when easing === 'bezier' */
  bezierPoints?: [number, number, number, number];
}

// [Roadmap Stage 2 #5] Blend Modes & Soft/Feather Masking
export type ClipBlendMode = 'normal' | 'screen' | 'multiply' | 'overlay' | 'add';
export type ClipMaskShape = 'none' | 'linear' | 'radial' | 'circle' | 'rect';

export interface ClipMaskSettings {
  shape: ClipMaskShape;
  feather: number; // 0..100 softness
  invert?: boolean;
  posX?: number; // 0..1 center X (default 0.5)
  posY?: number; // 0..1 center Y (default 0.5)
  scale?: number; // 0.1..1.5 (default 0.7)
  angle?: number; // -180..180 deg for linear wipe/gradient mask
}

// [Roadmap Stage 2 #7] Audio Volume Keyframe (Envelope)
export interface AudioVolumeKeyframe {
  id: string;
  timeOffsetSec: number;
  volume: number; // 0..200
}

// [Roadmap Stage 2 #4] Timeline Marker / Chapter
export interface TimelineMarker {
  id: string;
  timeSec: number;
  label: string;
  color?: string;
  kind?: 'chapter' | 'marker' | 'beat';
}

// [Roadmap Stage 3B] Shape / Arrow / Regional Blur-Box Censor Layer
export type ShapeLayerType = 'rect' | 'circle' | 'arrow' | 'blur_box' | 'pixelate_box';

export interface TimelineShapeClip {
  id: string;
  shapeType: ShapeLayerType;
  label: string;
  timelineStart: number;
  durationSec: number;
  x: number; // 0..1 normalized left
  y: number; // 0..1 normalized top
  w: number; // 0.05..1 normalized width
  h: number; // 0.05..1 normalized height
  color: string;
  strokeWidth: number;
  opacity: number; // 10..100
  blurStrength?: number; // 4..40 for blur_box / pixelate_box
  rotation?: number; // degrees
  filled?: boolean;
  trackRow?: number;
  motionKeyframes?: MotionTrackPoint[];
}

export interface PipOverlayRect {
  x: number; // normalized 0..1 left
  y: number; // normalized 0..1 top
  w: number; // normalized 0.1..1 width
  h: number; // normalized 0.1..1 height
}

export const DEFAULT_PIP_RECT: PipOverlayRect = {
  x: 0.62,
  y: 0.06,
  w: 0.34,
  h: 0.34,
};

export type VideoSpeedRampPreset =
  | 'none'
  | 'ease_in_out'
  | 'fast_middle'
  | 'slow_middle'
  | 'ramp_up'
  | 'ramp_down';

// ClipAnimInPreset, ClipAnimOutPreset, ClipAnimComboPreset are defined in
// ./capcutCatalog.ts and re-exported at the top of this module.

export interface TimelineVideoClip {
  id: string;
  label: string;
  mediaId?: string; // defaults to PRIMARY_MEDIA_ID ('media-primary')
  trackIndex?: number; // 0 = V1 Main Track, 1..4 = V2..V5 Video / PiP Tracks
  audioTrackRow?: number; // Optional override for attached audio display row (0..5 = A1..A6) when compacting empty audio rows
  layerMode?: 'video' | 'pip'; // 'video' (default) = full-frame clip; 'pip' = floating PiP overlay
  pipRect?: PipOverlayRect;
  sourceStart: number;
  sourceEnd: number;
  /** Hard-cut source floor/ceiling locked after split or trim so dragging outward never brings back cut scenes. */
  lockedSourceStart?: number;
  lockedSourceEnd?: number;
  timelineStart: number;
  speed: number;
  speedRamp?: VideoSpeedRampPreset;
  reversed: boolean;
  isFreezeFrame: boolean;
  volume: number;
  muted: boolean;
  audioDetached: boolean;
  fadeInSec: number;
  fadeOutSec: number;
  opacity: number;
  transitionIn: ClipTransitionType;
  transitionDurationSec: number;
  animIn?: ClipAnimInPreset;
  animInDurationSec?: number;
  animOut?: ClipAnimOutPreset;
  animOutDurationSec?: number;
  animCombo?: ClipAnimComboPreset;
  animComboIntensity?: number; // 20..100
  keyframes: ClipKeyframe[];
  // [Roadmap Stage 2 #1-#7 & Stage 3B] Per-Clip Color / Transform / VFX / Blend / Mask / Adjustment / J-L Cut / Compound
  colorGrading?: Partial<ColorGradingSettings>;
  colorFilter?: ColorFilterPreset;
  cropBox?: CropBoxRect;
  rotateDeg?: 0 | 90 | 180 | 270;
  flipH?: boolean;
  flipV?: boolean;
  vfx?: Partial<VisualEffectsSettings>;
  blendMode?: ClipBlendMode;
  mask?: ClipMaskSettings;
  preservePitch?: boolean;
  customCubeLutText?: string;
  customCubeLutName?: string;
  isAdjustmentLayer?: boolean;
  /** J-Cut / L-Cut independent attached audio offset in seconds (-5..+5) */
  audioOffsetSec?: number;
  /** Attached audio stereo pan (-1 left .. 0 center .. +1 right) */
  audioPan?: number;
  /** Attached audio volume envelope keyframes */
  audioVolumeKeyframes?: AudioVolumeKeyframe[];
  /** Compound Clip / Group Block shared group ID */
  compoundGroupId?: string;
  compoundLabel?: string;
}

export interface TimelineAudioClip {
  id: string;
  label: string;
  kind: 'original' | 'music' | 'voiceover';
  trackRow?: number; // 0 = A1, 1 = A2, 2 = A3, ...
  sourceStart: number;
  sourceEnd: number;
  sourceDurationSec?: number; // Real source audio file length (prevents infinite right-trim)
  timelineStart: number;
  playbackRate?: number;
  volume: number;
  muted: boolean;
  fadeInSec: number;
  fadeOutSec: number;
  transitionIn?: ClipTransitionType;
  transitionDurationSec?: number;
  noiseReduction: boolean;
  ducking: boolean;
  blobUrl?: string;
  /** Original video clip id when created by Detach Audio, enabling 1-tap Reattach */
  detachedFromVideoClipId?: string;
  // [Roadmap Stage 2 #7] Audio Volume Keyframes, Stereo Pan & Pitch Preserve
  volumeKeyframes?: AudioVolumeKeyframe[];
  pan?: number; // -1..+1
  preservePitch?: boolean;
}

export interface TimelineTextClip {
  id: string;
  text: string;
  trackRow?: number; // 0 = T1, 1 = T2, 2 = T3, ...
  timelineStart: number;
  durationSec: number;
  fontFamily: string;
  fontSize: 'sm' | 'md' | 'lg' | 'xl';
  textColor: string;
  bgEnabled: boolean;
  bgColor: string;
  strokeColor: string;
  strokeWidth: number;
  shadowEnabled: boolean;
  align: 'left' | 'center' | 'right';
  posY: 'top' | 'center' | 'bottom';
  customPosX?: number; // 0.06..0.94 normalized free X position on preview canvas
  customPosY?: number; // 0.06..0.94 normalized free Y position on preview canvas
  animation: TextAnimationPreset;
  animInDurationSec?: number;
  animOut?: TextAnimOutPreset;
  animOutDurationSec?: number;
  loopAnimation?: TextAnimLoopPreset;
  loopAnimationSpeed?: number; // 0.4..3.0 (default 1)
  transitionIn?: ClipTransitionType;
  transitionDurationSec?: number;
  // [Roadmap Stage 3B] Word-level karaoke highlight & styled ASS caption metadata
  karaokeEnabled?: boolean;
  karaokeHighlightColor?: string;
  wordTimings?: Array<{word: string; startOffsetSec: number; endOffsetSec: number}>;
  motionKeyframes?: MotionTrackPoint[];
}

export interface TimelineFxClip {
  id: string;
  effectId: VideoVisualFxPreset;
  label: string;
  timelineStart: number;
  durationSec: number;
  intensity: number; // 10..100
  trackRow?: number; // 0 = FX1, 1 = FX2, ...
  params?: Record<string, number | string | boolean>;
}

export interface ColorGradingSettings {
  brightness: number;
  contrast: number;
  saturation: number;
  exposure: number;
  temperature: number;
  tint: number;
  highlights: number;
  shadows: number;
  sharpness: number;
  vignette: number;
  lift?: number; // -40..+40 shadow lift
  gamma?: number; // -40..+40 midtone gamma
  gain?: number; // -40..+40 highlight gain
  // [Roadmap Stage 2 #3] Selective HSL & RGB Tone Curves
  hslHueShift?: number; // -180..+180 deg
  hslSatBoost?: number; // -100..+100
  hslLumShift?: number; // -50..+50
  curveShadow?: number; // -40..+40
  curveMid?: number; // -40..+40
  curveHighlight?: number; // -40..+40
}

export interface AudioMasterDspSettings {
  eqBass: number; // -12..+12 dB (100Hz)
  eqMid: number; // -12..+12 dB (1000Hz)
  eqTreble: number; // -12..+12 dB (8000Hz)
  compressor: boolean;
  limiter: boolean;
  denoise?: boolean;
  // [Roadmap Stage 2 #7] Video Editor -14 LUFS Loudnorm toggle
  loudnormLufs14?: boolean;
}

export const DEFAULT_AUDIO_DSP: AudioMasterDspSettings = {
  eqBass: 0,
  eqMid: 0,
  eqTreble: 0,
  compressor: false,
  limiter: true,
  denoise: false,
  loudnormLufs14: false,
};

// VideoVisualFxPreset is defined in ./capcutCatalog.ts and re-exported above.

export interface VisualEffectsSettings {
  stabilization: boolean;
  motionBlur: number;
  chromaKeyEnabled: boolean;
  chromaKeyColor: string;
  chromaKeySimilarity: number;
  maskShape: 'none' | 'circle' | 'rect' | 'linear' | 'radial';
  maskFeather?: number; // 0..100
  maskInvert?: boolean;
  visualFx?: VideoVisualFxPreset;
  visualFxIntensity?: number; // 10..100
}

export interface ExportProjectSettings {
  resolution: ExportResolution;
  fps: ProjectFps;
  qualityCrf: ExportQualityCrf;
  codec: ExportCodec;
  format: ExportFormat;
  audioBitrate: '128k' | '192k' | '256k' | '320k';
  // [Roadmap Stage 1 #1 & Stage 3A/4] Bitrate, Encoder Preset, Lossless Smart Cut & HW Codec
  bitrateMbps?: number; // 0 = auto CRF, >0 = explicit video bitrate (Mbps)
  encoderPreset?: 'ultrafast' | 'veryfast' | 'fast';
  losslessFastCut?: boolean;
  useHwCodec?: boolean;
}

export type WatermarkMode = 'none' | 'text' | 'image';

export type WatermarkPositionPreset =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'mid-left'
  | 'center'
  | 'mid-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right'
  | 'custom';

export interface WatermarkSettings {
  mode: WatermarkMode;
  text: string;
  imageDataUrl: string;
  imagePreset: 'custom' | 'morph';
  positionPreset: WatermarkPositionPreset;
  posX: number; // 0.05..0.95 normalized center X
  posY: number; // 0.05..0.95 normalized center Y
  opacity: number; // 10..100
  scale: number; // 0.35..2.4
  rotation: number; // -45..45 degrees
  tiled: boolean;
  fontFamily: string;
  textColor: string;
  bgEnabled: boolean;
  bgColor: string;
  shadowEnabled: boolean;
  fullDuration: boolean;
  startSec: number;
  endSec: number;
}

export const WATERMARK_PRESET_COORDS: Record<
  Exclude<WatermarkPositionPreset, 'custom'>,
  {x: number; y: number}
> = {
  'top-left': {x: 0.14, y: 0.11},
  'top-center': {x: 0.5, y: 0.11},
  'top-right': {x: 0.86, y: 0.11},
  'mid-left': {x: 0.14, y: 0.5},
  center: {x: 0.5, y: 0.5},
  'mid-right': {x: 0.86, y: 0.5},
  'bottom-left': {x: 0.14, y: 0.89},
  'bottom-center': {x: 0.5, y: 0.89},
  'bottom-right': {x: 0.86, y: 0.89},
};

export const DEFAULT_WATERMARK: WatermarkSettings = {
  mode: 'none',
  text: '@morph',
  imageDataUrl: '',
  imagePreset: 'morph',
  positionPreset: 'bottom-right',
  posX: 0.86,
  posY: 0.89,
  opacity: 65,
  scale: 1,
  rotation: 0,
  tiled: false,
  fontFamily: 'Plus Jakarta Sans, system-ui, sans-serif',
  textColor: '#FFFFFF',
  bgEnabled: false,
  bgColor: 'rgba(10, 12, 18, 0.62)',
  shadowEnabled: true,
  fullDuration: true,
  startSec: 0,
  endSec: 10,
};

export interface NleProjectState {
  projectId: string;
  projectName: string;
  sourceFileName?: string;
  updatedAt: number;
  fps: ProjectFps;
  snapEnabled: boolean;
  allowVideoLayerOverlap?: boolean; // default false: normal video clips on V1..V5 cannot overlap in time (PiP always can)
  aspectRatio: AspectRatioPreset;
  fitMode: FitFillMode;
  cropBox: CropBoxRect;
  rotateDeg: 0 | 90 | 180 | 270;
  flipH: boolean;
  flipV: boolean;
  zoom: number;
  canvasPosX?: number; // -55..+55 free drag offset % for main video canvas
  canvasPosY?: number; // -55..+55 free drag offset % for main video canvas
  colorFilter: ColorFilterPreset;
  colorGrading: ColorGradingSettings;
  vfx: VisualEffectsSettings;
  mediaAssets?: ProjectMediaAssetMeta[];
  videoClips: TimelineVideoClip[];
  audioClips: TimelineAudioClip[];
  textClips: TimelineTextClip[];
  fxClips?: TimelineFxClip[];
  // [Roadmap Stage 2 #3-#5 & Stage 3B] Shape/Blur layers, Markers/Beats, Custom 3D LUT, Track Locks/Solo & In/Out Export Range
  shapeClips?: TimelineShapeClip[];
  markers?: TimelineMarker[];
  beatMarkers?: number[];
  customCubeLutText?: string;
  customCubeLutName?: string;
  lockedTracks?: Record<string, boolean>;
  soloTracks?: Record<string, boolean>;
  inOutRange?: {inSec: number; outSec: number; enabled: boolean};
  watermark?: WatermarkSettings;
  masterVolume: number;
  masterMuted: boolean;
  audioDucking: boolean;
  audioDsp?: AudioMasterDspSettings;
  effectMode: 'none' | 'reverse' | 'boomerang' | 'loop';
  loopCount: 2 | 3 | 4;
  extraTrackRows?: {audio: number; text: number; pip: number};
  exportSettings: ExportProjectSettings;
}

export type VideoTimelineProject = NleProjectState;

let _uidSeq = 0;
function nextUidSuffix(): string {
  _uidSeq = (_uidSeq + 1) % 46656;
  return `${Date.now().toString(36).slice(-4)}${_uidSeq.toString(36).padStart(2, '0')}`;
}

export function secToFrames(sec: number, fps: ProjectFps): number {
  return Math.max(0, Math.round(sec * fps));
}

export function framesToSec(frames: number, fps: ProjectFps): number {
  return Number((Math.max(0, frames) / fps).toFixed(4));
}

export function snapToFrame(sec: number, fps: ProjectFps): number {
  return framesToSec(secToFrames(sec, fps), fps);
}

export function formatSmpteTimecode(sec: number, fps: ProjectFps): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const totalFrames = Math.round(safe * fps);
  const frame = totalFrames % fps;
  const totalSeconds = Math.floor(totalFrames / fps);
  const s = totalSeconds % 60;
  const m = Math.floor(totalSeconds / 60) % 60;
  const h = Math.floor(totalSeconds / 3600);
  const pad = (n: number) => String(n).padStart(2, '0');
  if (h > 0) {
    return `${pad(h)}:${pad(m)}:${pad(s)}:${pad(frame)}`;
  }
  return `${pad(m)}:${pad(s)}:${pad(frame)}`;
}

export function formatSecondsShort(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${tenths}`;
}

export function clipSourceDuration(clip: TimelineVideoClip): number {
  return Math.max(0.05, Number((clip.sourceEnd - clip.sourceStart).toFixed(4)));
}

const SPEED_RAMP_MULTIPLIERS: Record<VideoSpeedRampPreset, [number, number, number]> = {
  none: [1, 1, 1],
  ease_in_out: [0.65, 1.35, 0.65],
  fast_middle: [0.75, 2.0, 0.75],
  slow_middle: [1.5, 0.5, 1.5],
  ramp_up: [0.55, 1.0, 1.85],
  ramp_down: [1.85, 1.0, 0.55],
};

export function getSpeedRampProfile(
  preset: VideoSpeedRampPreset | undefined,
  baseSpeed: number
): {s1: number; s2: number; s3: number; avgSpeed: number} {
  const base = Math.min(4, Math.max(0.25, Number(baseSpeed) || 1));
  const key: VideoSpeedRampPreset =
    preset && preset in SPEED_RAMP_MULTIPLIERS ? preset : 'none';
  const [m1, m2, m3] = SPEED_RAMP_MULTIPLIERS[key];
  const s1 = Math.min(4, Math.max(0.25, base * m1));
  const s2 = Math.min(4, Math.max(0.25, base * m2));
  const s3 = Math.min(4, Math.max(0.25, base * m3));
  const avgSpeed = 3 / (1 / s1 + 1 / s2 + 1 / s3);
  return {s1, s2, s3, avgSpeed};
}

export function sampleClipSpeedAtProgress(
  clip: Pick<TimelineVideoClip, 'speed' | 'speedRamp'>,
  progress01: number
): number {
  const base = Math.min(4, Math.max(0.25, clip.speed || 1));
  if (!clip.speedRamp || clip.speedRamp === 'none') return base;
  // Match the FFmpeg export model (ffmpegOps speed-ramp pass): the SOURCE is
  // split into 3 equal thirds, each played at a constant speed s1/s2/s3.
  // Timeline-progress boundaries are therefore proportional to 1/s1 : 1/s2 : 1/s3,
  // NOT at 1/3 and 2/3. (Previously this used 2 linear segments, so preview
  // playback rate, scrub mapping and export all disagreed with each other.)
  const {s1, s2, s3} = getSpeedRampProfile(clip.speedRamp, base);
  const p = Math.min(1, Math.max(0, Number.isFinite(progress01) ? progress01 : 0));
  const invSum = 1 / s1 + 1 / s2 + 1 / s3;
  const b1 = (1 / s1) / invSum;
  const b2 = b1 + (1 / s2) / invSum;
  if (p < b1) return s1;
  if (p < b2) return s2;
  return s3;
}

/**
 * Maps a TIMELINE offset (seconds from clip start on the timeline) to the
 * corresponding SOURCE offset, honouring speed ramps. This is the exact
 * inverse of the export's 3-equal-source-thirds model, so scrubbing and
 * playback show the same frame the export will render.
 */
export function timelineOffsetToSourceOffset(
  clip: Pick<TimelineVideoClip, 'speed' | 'speedRamp' | 'sourceStart' | 'sourceEnd'>,
  timelineOffsetSec: number
): number {
  const srcDur = Math.max(0.05, clip.sourceEnd - clip.sourceStart);
  const tl = Math.max(0, Number.isFinite(timelineOffsetSec) ? timelineOffsetSec : 0);
  const base = Math.min(4, Math.max(0.25, Number(clip.speed) || 1));
  if (!clip.speedRamp || clip.speedRamp === 'none') {
    return Math.min(srcDur, tl * base);
  }
  const {s1, s2, s3} = getSpeedRampProfile(clip.speedRamp, base);
  const third = srcDur / 3;
  const t1 = third / s1;
  const t2 = t1 + third / s2;
  if (tl <= t1) return Math.min(srcDur, tl * s1);
  if (tl <= t2) return Math.min(srcDur, third + (tl - t1) * s2);
  return Math.min(srcDur, 2 * third + (tl - t2) * s3);
}

/**
 * Inverse of timelineOffsetToSourceOffset: SOURCE offset -> TIMELINE offset.
 * Used to derive the playhead from the playing <video> element's currentTime
 * (previously divided by base speed only, which broke ramp clips).
 */
export function sourceOffsetToTimelineOffset(
  clip: Pick<TimelineVideoClip, 'speed' | 'speedRamp' | 'sourceStart' | 'sourceEnd'>,
  sourceOffsetSec: number
): number {
  const srcDur = Math.max(0.05, clip.sourceEnd - clip.sourceStart);
  const so = Math.min(srcDur, Math.max(0, Number.isFinite(sourceOffsetSec) ? sourceOffsetSec : 0));
  const base = Math.min(4, Math.max(0.25, Number(clip.speed) || 1));
  if (!clip.speedRamp || clip.speedRamp === 'none') {
    return so / base;
  }
  const {s1, s2, s3} = getSpeedRampProfile(clip.speedRamp, base);
  const third = srcDur / 3;
  if (so <= third) return so / s1;
  if (so <= 2 * third) return third / s1 + (so - third) / s2;
  return third / s1 + third / s2 + (so - 2 * third) / s3;
}

export function clipTimelineDuration(clip: TimelineVideoClip): number {
  const base = Math.min(4, Math.max(0.25, clip.speed || 1));
  const spd =
    clip.speedRamp && clip.speedRamp !== 'none'
      ? getSpeedRampProfile(clip.speedRamp, base).avgSpeed
      : base;
  return Math.max(0.05, Number((clipSourceDuration(clip) / spd).toFixed(4)));
}

export function clipTimelineEnd(clip: TimelineVideoClip): number {
  return Number((clip.timelineStart + clipTimelineDuration(clip)).toFixed(4));
}

export function audioClipTimelineDuration(clip: TimelineAudioClip): number {
  const rate = Math.min(4, Math.max(0.25, clip.playbackRate ?? 1));
  const rawDur = Math.max(0.05, clip.sourceEnd - clip.sourceStart);
  return Math.max(0.2, Number((rawDur / rate).toFixed(4)));
}

export function computeTotalTimelineDuration(
  videoClips: TimelineVideoClip[],
  fallbackDuration: number
): number {
  if (!videoClips.length) return Math.max(0.1, fallbackDuration);
  let maxEnd = 0;
  for (const c of videoClips) {
    const end = clipTimelineEnd(c);
    if (end > maxEnd) maxEnd = end;
  }
  return Math.max(0.1, Number(maxEnd.toFixed(4)));
}

export function getClipTrackIndex(clip: TimelineVideoClip): number {
  return typeof clip.trackIndex === 'number' && clip.trackIndex >= 1
    ? Math.min(4, Math.floor(clip.trackIndex))
    : 0;
}

export function getClipAudioTrackRow(clip: TimelineVideoClip): number {
  if (typeof clip.audioTrackRow === 'number' && Number.isFinite(clip.audioTrackRow)) {
    return Math.max(0, Math.min(5, Math.floor(clip.audioTrackRow)));
  }
  return Math.max(0, Math.min(5, getClipTrackIndex(clip)));
}

export function computeAttachedAudioRowMap(
  videoClips: TimelineVideoClip[],
  independentAudios: TimelineAudioClip[]
): {
  attachedOrigClips: TimelineVideoClip[];
  byRow: Record<number, TimelineVideoClip[]>;
  rowByClipId: Record<string, number>;
} {
  const attachedOrigClips = [...videoClips]
    .filter((c) => !c.audioDetached && !c.isFreezeFrame && !c.isAdjustmentLayer)
    .sort((a, b) => {
      const rowDiff = getClipAudioTrackRow(a) - getClipAudioTrackRow(b);
      if (rowDiff !== 0) return rowDiff;
      return a.timelineStart - b.timelineStart;
    });

  const byRow: Record<number, TimelineVideoClip[]> = {};
  const rowByClipId: Record<string, number> = {};
  const occupiedByRow: Record<number, Array<{start: number; end: number}>> = {};

  for (const a of independentAudios) {
    const r = Math.max(0, Math.min(5, a.trackRow ?? 0));
    const dur = audioClipTimelineDuration(a);
    (occupiedByRow[r] ??= []).push({start: a.timelineStart, end: a.timelineStart + dur});
  }

  for (const clip of attachedOrigClips) {
    const cStart = clip.timelineStart;
    const cEnd = clipTimelineEnd(clip);
    const preferredRow = getClipAudioTrackRow(clip);
    let targetRow = preferredRow;
    let found = -1;
    for (let r = preferredRow; r < 6; r += 1) {
      const spans = occupiedByRow[r] ?? [];
      const overlaps = spans.some((s) => s.start < cEnd - 0.04 && s.end > cStart + 0.04);
      if (!overlaps) {
        found = r;
        break;
      }
    }
    targetRow = found >= 0 ? found : preferredRow;
    (byRow[targetRow] ??= []).push(clip);
    rowByClipId[clip.id] = targetRow;
    (occupiedByRow[targetRow] ??= []).push({start: cStart, end: cEnd});
  }

  return {attachedOrigClips, byRow, rowByClipId};
}

export function getClipMediaId(clip: TimelineVideoClip): string {
  return clip.mediaId && clip.mediaId.trim() ? clip.mediaId : PRIMARY_MEDIA_ID;
}

export function isClipPipOverlay(clip: TimelineVideoClip): boolean {
  return getClipTrackIndex(clip) >= 1 && clip.layerMode === 'pip';
}

export function findMainVideoClipAtTime(
  videoClips: TimelineVideoClip[],
  timelineSec: number
): TimelineVideoClip | null {
  const candidates = videoClips
    .filter((c) => !isClipPipOverlay(c) && !c.isAdjustmentLayer)
    .sort(
      (a, b) =>
        getClipTrackIndex(b) - getClipTrackIndex(a) || a.timelineStart - b.timelineStart
    );
  // Half-open [start, end) pass: at any exact seam T where Clip A ends and Clip B starts,
  // T belongs to the incoming Clip B rather than trapping playback on the finished Clip A.
  for (const c of candidates) {
    const start = c.timelineStart;
    const end = clipTimelineEnd(c);
    if (timelineSec >= start - 0.001 && timelineSec < end - 0.001) {
      return c;
    }
  }
  // Boundary fallback (e.g. playhead parked at exact end of last clip)
  let boundaryMatch: TimelineVideoClip | null = null;
  for (const c of candidates) {
    const start = c.timelineStart;
    const end = clipTimelineEnd(c);
    if (timelineSec >= start - 0.002 && timelineSec <= end + 0.002) {
      if (
        !boundaryMatch ||
        (getClipTrackIndex(c) === getClipTrackIndex(boundaryMatch) &&
          c.timelineStart >= boundaryMatch.timelineStart)
      ) {
        boundaryMatch = c;
      }
    }
  }
  return boundaryMatch;
}

export function findVideoClipAtTime(
  videoClips: TimelineVideoClip[],
  timelineSec: number,
  trackIndex = 0
): TimelineVideoClip | null {
  if (trackIndex === 0) {
    return findMainVideoClipAtTime(videoClips, timelineSec);
  }
  const sorted = videoClips
    .filter((c) => getClipTrackIndex(c) === trackIndex)
    .sort((a, b) => a.timelineStart - b.timelineStart);
  for (const c of sorted) {
    const start = c.timelineStart;
    const end = clipTimelineEnd(c);
    if (timelineSec >= start - 0.001 && timelineSec < end - 0.001) {
      return c;
    }
  }
  let boundaryMatch: TimelineVideoClip | null = null;
  for (const c of sorted) {
    const start = c.timelineStart;
    const end = clipTimelineEnd(c);
    if (timelineSec >= start - 0.002 && timelineSec <= end + 0.002) {
      boundaryMatch = c;
    }
  }
  return boundaryMatch;
}

export function findOverlayVideoClipAtTime(
  videoClips: TimelineVideoClip[],
  timelineSec: number
): TimelineVideoClip | null {
  const overlays = videoClips
    .filter((c) => isClipPipOverlay(c))
    .sort(
      (a, b) =>
        getClipTrackIndex(b) - getClipTrackIndex(a) || a.timelineStart - b.timelineStart
    );
  for (const c of overlays) {
    const start = c.timelineStart;
    const end = clipTimelineEnd(c);
    if (timelineSec >= start - 0.001 && timelineSec < end - 0.001) {
      return c;
    }
  }
  let boundaryMatch: TimelineVideoClip | null = null;
  for (const c of overlays) {
    const start = c.timelineStart;
    const end = clipTimelineEnd(c);
    if (timelineSec >= start - 0.002 && timelineSec <= end + 0.002) {
      if (
        !boundaryMatch ||
        (getClipTrackIndex(c) === getClipTrackIndex(boundaryMatch) &&
          c.timelineStart >= boundaryMatch.timelineStart)
      ) {
        boundaryMatch = c;
      }
    }
  }
  return boundaryMatch;
}

export function findAllOverlayVideoClipsAtTime(
  videoClips: TimelineVideoClip[],
  timelineSec: number
): TimelineVideoClip[] {
  return videoClips
    .filter((c) => {
      if (!isClipPipOverlay(c)) return false;
      const start = c.timelineStart;
      const end = clipTimelineEnd(c);
      return timelineSec >= start - 0.002 && timelineSec <= end + 0.002;
    })
    .sort(
      (a, b) =>
        getClipTrackIndex(a) - getClipTrackIndex(b) || a.timelineStart - b.timelineStart
    );
}

export function timelineToSourceTime(
  videoClips: TimelineVideoClip[],
  timelineSec: number,
  trackIndex = 0
): {
  clip: TimelineVideoClip | null;
  nextClip?: TimelineVideoClip | null;
  sourceTime: number;
  isInGap: boolean;
} {
  const active =
    trackIndex === 0
      ? findMainVideoClipAtTime(videoClips, timelineSec)
      : findOverlayVideoClipAtTime(videoClips, timelineSec);
  if (active) {
    if (active.isFreezeFrame) {
      return {clip: active, sourceTime: active.sourceStart, isInGap: false};
    }
    const localOffset = Math.max(0, timelineSec - active.timelineStart);
    // Ramp-aware mapping (export splits source into 3 equal thirds).
    const scaledOffset = timelineOffsetToSourceOffset(active, localOffset);
    const rawSource = active.reversed
      ? active.sourceEnd - scaledOffset
      : active.sourceStart + scaledOffset;
    const clamped = Math.min(active.sourceEnd, Math.max(active.sourceStart, rawSource));
    return {clip: active, sourceTime: Number(clamped.toFixed(4)), isInGap: false};
  }
  const sorted = videoClips
    .filter((c) => (trackIndex === 0 ? !isClipPipOverlay(c) : isClipPipOverlay(c)))
    .sort((a, b) => a.timelineStart - b.timelineStart);
  const nextClip = sorted.find((c) => c.timelineStart > timelineSec) ?? null;
  return {
    clip: null,
    nextClip,
    sourceTime: nextClip ? nextClip.sourceStart : 0,
    isInGap: true,
  };
}

export function createInitialNleProject(
  fileName: string,
  durationSec: number,
  fps: ProjectFps = 30,
  isTr = true
): NleProjectState {
  const safeDur = Math.max(0.2, Number(durationSec.toFixed(4)));
  const cleanTitle = fileName.replace(/\.[^.]+$/, '') || (isTr ? 'Yeni Proje' : 'New Project');
  return {
    projectId: `proj-${Date.now()}`,
    projectName: cleanTitle,
    updatedAt: Date.now(),
    fps,
    snapEnabled: true,
    aspectRatio: 'orig',
    fitMode: 'pad',
    cropBox: {x: 0, y: 0, w: 1, h: 1},
    rotateDeg: 0,
    flipH: false,
    flipV: false,
    zoom: 1,
    canvasPosX: 0,
    canvasPosY: 0,
    colorFilter: 'orig',
    colorGrading: {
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
    vfx: {
      stabilization: false,
      motionBlur: 0,
      chromaKeyEnabled: false,
      chromaKeyColor: '#00FF00',
      chromaKeySimilarity: 25,
      maskShape: 'none',
      maskFeather: 0,
      maskInvert: false,
      visualFx: 'none',
      visualFxIntensity: 75,
    },
    mediaAssets: [
      {
        id: PRIMARY_MEDIA_ID,
        name: fileName,
        size: 0,
        durationSec: safeDur,
        width: 1280,
        height: 720,
        mime: 'video/mp4',
        isPrimary: true,
      },
    ],
    videoClips: [
      {
        id: 'clip-main-1',
        label: isTr ? 'Klip 1' : 'Clip 1',
        mediaId: PRIMARY_MEDIA_ID,
        trackIndex: 0,
        sourceStart: 0,
        sourceEnd: safeDur,
        timelineStart: 0,
        speed: 1,
        reversed: false,
        isFreezeFrame: false,
        volume: 100,
        muted: false,
        audioDetached: false,
        fadeInSec: 0,
        fadeOutSec: 0,
        opacity: 100,
        transitionIn: 'none',
        transitionDurationSec: 0.4,
        keyframes: [],
      },
    ],
    audioClips: [
      {
        id: 'aud-orig-1',
        label: isTr ? 'Orijinal Ses' : 'Original Audio',
        kind: 'original',
        sourceStart: 0,
        sourceEnd: safeDur,
        timelineStart: 0,
        volume: 100,
        muted: false,
        fadeInSec: 0,
        fadeOutSec: 0,
        noiseReduction: false,
        ducking: false,
      },
    ],
    textClips: [],
    shapeClips: [],
    markers: [],
    beatMarkers: [],
    lockedTracks: {},
    soloTracks: {},
    watermark: {
      ...DEFAULT_WATERMARK,
      startSec: 0,
      endSec: safeDur,
    },
    masterVolume: 100,
    masterMuted: false,
    audioDucking: false,
    audioDsp: {...DEFAULT_AUDIO_DSP},
    effectMode: 'none',
    loopCount: 2,
    exportSettings: {
      resolution: 'orig',
      fps,
      qualityCrf: '23',
      codec: 'h264',
      format: 'mp4',
      audioBitrate: '192k',
      bitrateMbps: 0,
      encoderPreset: 'ultrafast',
      losslessFastCut: false,
      useHwCodec: false,
    },
  };
}

/**
 * Rebases a clip's keyframes after a split at `splitOffsetSec` (timeline-local
 * seconds from the original clip start). Previously both halves inherited the
 * FULL keyframe list unshifted, so the second half replayed motion from the
 * beginning of the clip. A boundary keyframe (linearly interpolated between
 * the surrounding pair) is inserted on both sides so motion stays continuous.
 */
export function rebaseKeyframesForSplit(
  keyframes: ClipKeyframe[],
  splitOffsetSec: number,
  fps: ProjectFps
): {first: ClipKeyframe[]; second: ClipKeyframe[]} {
  if (!Array.isArray(keyframes) || keyframes.length === 0) {
    return {first: [], second: []};
  }
  const sorted = [...keyframes].sort((a, b) => a.timeOffsetSec - b.timeOffsetSec);
  const first: ClipKeyframe[] = sorted
    .filter((k) => k.timeOffsetSec <= splitOffsetSec)
    .map((k) => ({...k}));
  const second: ClipKeyframe[] = sorted
    .filter((k) => k.timeOffsetSec >= splitOffsetSec)
    .map((k) => ({...k, timeOffsetSec: snapToFrame(k.timeOffsetSec - splitOffsetSec, fps)}));

  const hasAtSplit = sorted.some((k) => Math.abs(k.timeOffsetSec - splitOffsetSec) < 0.0001);
  if (!hasAtSplit) {
    const before = [...sorted].reverse().find((k) => k.timeOffsetSec < splitOffsetSec);
    const after = sorted.find((k) => k.timeOffsetSec > splitOffsetSec);
    if (before && after) {
      const span = Math.max(0.0001, after.timeOffsetSec - before.timeOffsetSec);
      const t = (splitOffsetSec - before.timeOffsetSec) / span;
      const lerp = (a: number | undefined, b: number | undefined, dflt: number) =>
        Number((((a ?? dflt) + ((b ?? dflt) - (a ?? dflt)) * t)).toFixed(4));
      const boundary: ClipKeyframe = {
        id: `${before.id}-split`,
        timeOffsetSec: snapToFrame(splitOffsetSec, fps),
        zoom: lerp(before.zoom, after.zoom, 1),
        opacity: Math.round(lerp(before.opacity, after.opacity, 100)),
        posX: lerp(before.posX, after.posX, 0),
        posY: lerp(before.posY, after.posY, 0),
        rotation: lerp(before.rotation, after.rotation, 0),
        easing: after.easing ?? before.easing,
      };
      first.push(boundary);
      second.unshift({...boundary, id: `${before.id}-split-b`, timeOffsetSec: 0});
    }
  }
  return {first, second};
}

export function splitVideoClipAtPlayhead(
  videoClips: TimelineVideoClip[],
  selectedClipId: string | null,
  playheadSec: number,
  fps: ProjectFps
): {
  clips: TimelineVideoClip[];
  firstClipId: string | null;
  secondClipId: string | null;
  didSplit: boolean;
  reason?: string;
} {
  const minFrames = 3;
  const minDur = framesToSec(minFrames, fps);
  const snappedPlayhead = snapToFrame(playheadSec, fps);

  let target =
    (selectedClipId ? videoClips.find((c) => c.id === selectedClipId) : null) ||
    findVideoClipAtTime(videoClips, snappedPlayhead);

  if (
    target &&
    (snappedPlayhead <= target.timelineStart + minDur ||
      snappedPlayhead >= clipTimelineEnd(target) - minDur)
  ) {
    const underPlayhead = findVideoClipAtTime(videoClips, snappedPlayhead);
    if (
      underPlayhead &&
      snappedPlayhead > underPlayhead.timelineStart + minDur &&
      snappedPlayhead < clipTimelineEnd(underPlayhead) - minDur
    ) {
      target = underPlayhead;
    }
  }

  if (!target) {
    return {
      clips: videoClips,
      firstClipId: null,
      secondClipId: null,
      didSplit: false,
      reason: 'İmleç (playhead) üzerinde bölünebilecek bir klip bulunamadı.',
    };
  }

  const clipStart = target.timelineStart;
  const clipEnd = clipTimelineEnd(target);
  if (snappedPlayhead <= clipStart + minDur || snappedPlayhead >= clipEnd - minDur) {
    return {
      clips: videoClips,
      firstClipId: null,
      secondClipId: null,
      didSplit: false,
      reason: 'Bölme noktası klibin başlangıç veya bitiş kenarına çok yakın.',
    };
  }

  const timelineOffset = snapToFrame(snappedPlayhead - clipStart, fps);
  const sourceSplitOffset = snapToFrame(
    timelineOffsetToSourceOffset(target, timelineOffset),
    fps
  );
  const sourceSplitPoint = target.reversed
    ? snapToFrame(target.sourceEnd - sourceSplitOffset, fps)
    : snapToFrame(target.sourceStart + sourceSplitOffset, fps);

  if (
    sourceSplitPoint <= target.sourceStart + minDur ||
    sourceSplitPoint >= target.sourceEnd - minDur
  ) {
    return {
      clips: videoClips,
      firstClipId: null,
      secondClipId: null,
      didSplit: false,
      reason: 'Klip bu noktadan bölünemeyecek kadar kısa.',
    };
  }

  const stamp = nextUidSuffix();
  const idA = `${target.id}-a-${stamp}`;
  const idB = `${target.id}-b-${stamp}`;

  const firstStart = target.reversed ? sourceSplitPoint : target.sourceStart;
  const firstEnd = target.reversed ? target.sourceEnd : sourceSplitPoint;
  const rebasedKfs = rebaseKeyframesForSplit(target.keyframes ?? [], timelineOffset, fps);
  const firstPart: TimelineVideoClip = {
    ...target,
    id: idA,
    sourceStart: firstStart,
    sourceEnd: firstEnd,
    lockedSourceStart: firstStart,
    lockedSourceEnd: firstEnd,
    timelineStart: clipStart,
    fadeOutSec: 0,
    keyframes: rebasedKfs.first,
  };

  const secondStart = target.reversed ? target.sourceStart : sourceSplitPoint;
  const secondEnd = target.reversed ? sourceSplitPoint : target.sourceEnd;
  const secondPart: TimelineVideoClip = {
    ...target,
    id: idB,
    sourceStart: secondStart,
    sourceEnd: secondEnd,
    lockedSourceStart: secondStart,
    lockedSourceEnd: secondEnd,
    timelineStart: snapToFrame(clipStart + clipTimelineDuration(firstPart), fps),
    fadeInSec: 0,
    transitionIn: 'none',
    keyframes: rebasedKfs.second,
  };

  const nextClips: TimelineVideoClip[] = [];
  for (const c of videoClips) {
    if (c.id === target.id) {
      nextClips.push(firstPart, secondPart);
    } else {
      nextClips.push(c);
    }
  }

  const relabeled = relabelTrackClips(nextClips);

  return {
    clips: relabeled,
    firstClipId: idA,
    secondClipId: idB,
    didSplit: true,
  };
}

export function relabelTrackClips(videoClips: TimelineVideoClip[]): TimelineVideoClip[] {
  const mainVideos = videoClips
    .filter((c) => !isClipPipOverlay(c))
    .sort((a, b) => a.timelineStart - b.timelineStart || getClipTrackIndex(a) - getClipTrackIndex(b))
    .map((c, idx) => ({
      ...c,
      trackIndex: getClipTrackIndex(c),
      layerMode: 'video' as const,
      label: c.isAdjustmentLayer
        ? c.label || `Ayar Katmanı ${idx + 1}`
        : c.isFreezeFrame
          ? `Donuk Kare ${idx + 1}`
          : `Klip ${idx + 1}`,
    }));
  const pipOverlays = videoClips
    .filter((c) => isClipPipOverlay(c))
    .sort((a, b) => a.timelineStart - b.timelineStart || getClipTrackIndex(a) - getClipTrackIndex(b))
    .map((c, idx) => ({
      ...c,
      trackIndex: Math.max(1, getClipTrackIndex(c)),
      layerMode: 'pip' as const,
      pipRect: c.pipRect ?? {...DEFAULT_PIP_RECT},
      label: c.isFreezeFrame ? `PiP Donuk ${idx + 1}` : `PiP ${idx + 1}`,
    }));
  return [...mainVideos, ...pipOverlays];
}

export function trimVideoClipHandle(
  videoClips: TimelineVideoClip[],
  clipId: string,
  side: 'left' | 'right',
  newSourceTimeSec: number,
  maxSourceDuration: number,
  fps: ProjectFps,
  lockAfterTrim = false,
  allowVideoLayerOverlap = false
): TimelineVideoClip[] {
  const minDur = Math.max(0.15, framesToSec(4, fps));
  const target = videoClips.find((c) => c.id === clipId);
  if (!target) return videoClips;
  const targetTrack = getClipTrackIndex(target);
  const targetIsPip = isClipPipOverlay(target);

  let updated = videoClips.map((c) => {
    if (c.id !== clipId) return c;
    const speed = Math.max(0.25, c.speed || 1);
    if (side === 'left') {
      if (c.reversed) {
        const safeMax = c.isFreezeFrame ? Math.max(maxSourceDuration, c.sourceStart + 30) : maxSourceDuration;
        const ceilEnd = c.isFreezeFrame ? safeMax : Math.min(safeMax, c.lockedSourceEnd ?? safeMax);
        const clampedEnd = snapToFrame(
          Math.min(ceilEnd, Math.max(c.sourceStart + minDur, newSourceTimeSec)),
          fps
        );
        const deltaSrc = c.sourceEnd - clampedEnd;
        // Reversed: trimming sourceEnd removes the HEAD of the timeline clip.
        // Timeline seconds removed = total timeline dur minus the timeline
        // offset of the remaining source span (ramp-aware).
        const removedTlSec = Math.max(
          0,
          clipTimelineDuration(c) -
            sourceOffsetToTimelineOffset(c, Math.max(0.05, clipSourceDuration(c) - deltaSrc))
        );
        const nextTimelineStart =
          targetTrack === 0 && c.timelineStart <= 0.001
            ? 0
            : Math.max(0, snapToFrame(c.timelineStart + removedTlSec, fps));
        return {
          ...c,
          sourceEnd: clampedEnd,
          ...(lockAfterTrim ? {lockedSourceEnd: clampedEnd} : {}),
          timelineStart: nextTimelineStart,
          keyframes: rebaseKeyframesForSplit(c.keyframes ?? [], removedTlSec, fps).second,
        };
      }
      // Never extend left past lockedSourceStart (cut/split scenes stay permanently removed)
      const floorStart = Math.max(0, c.lockedSourceStart ?? 0);
      const clampedStart = snapToFrame(
        Math.max(floorStart, Math.min(c.sourceEnd - minDur, newSourceTimeSec)),
        fps
      );
      const deltaSrc = clampedStart - c.sourceStart;
      const removedTlSec = sourceOffsetToTimelineOffset(c, deltaSrc);
      // On V1's leading clip (timelineStart === 0), left-trimming must keep the clip anchored at 00:00
      // so trimming 10s off the start of a 60s video genuinely produces a 50s timeline (not a 10s black gap + 50s = 60s).
      const nextTimelineStart =
        targetTrack === 0 && c.timelineStart <= 0.001
          ? 0
          : Math.max(0, snapToFrame(c.timelineStart + removedTlSec, fps));
      return {
        ...c,
        sourceStart: clampedStart,
        ...(lockAfterTrim ? {lockedSourceStart: clampedStart} : {}),
        timelineStart: nextTimelineStart,
        keyframes: rebaseKeyframesForSplit(c.keyframes ?? [], removedTlSec, fps).second,
      };
    } else {
      if (c.reversed) {
        const floorStart = Math.max(0, c.lockedSourceStart ?? 0);
        const clampedStart = snapToFrame(
          Math.max(floorStart, Math.min(c.sourceEnd - minDur, newSourceTimeSec)),
          fps
        );
        return {
          ...c,
          sourceStart: clampedStart,
          ...(lockAfterTrim ? {lockedSourceStart: clampedStart} : {}),
        };
      }
      const safeMax = c.isFreezeFrame ? Math.max(maxSourceDuration, c.sourceStart + 30) : maxSourceDuration;
      // Never extend right past lockedSourceEnd (split/trimmed clips cannot recover deleted scenes or grow duration)
      const ceilEnd = c.isFreezeFrame ? safeMax : Math.min(safeMax, c.lockedSourceEnd ?? safeMax);
      const clampedEnd = snapToFrame(
        Math.min(ceilEnd, Math.max(c.sourceStart + minDur, newSourceTimeSec)),
        fps
      );
      return {
        ...c,
        sourceEnd: clampedEnd,
        ...(lockAfterTrim ? {lockedSourceEnd: clampedEnd} : {}),
      };
    }
  });

  if (targetIsPip) {
    // Explicit PiP overlays keep their independent timelineStart positions across V2..V5
    return relabelTrackClips(updated);
  }

  // Non-PiP normal clips (V1..V5) must respect neighboring blockers so right/left trim stops cleanly at adjacent clips.
  const blockers = updated
    .filter((c) => {
      if (c.id === clipId) return false;
      if (allowVideoLayerOverlap) {
        return getClipTrackIndex(c) === targetTrack && !isClipPipOverlay(c);
      }
      return !isClipPipOverlay(c);
    })
    .sort((a, b) => a.timelineStart - b.timelineStart);

  const movedClip = updated.find((c) => c.id === clipId);
  if (movedClip) {
    const speed = Math.max(0.25, movedClip.speed || 1);
    let clampedMoved = movedClip;

    if (side === 'right') {
      const nextBlocker = blockers.find((b) => b.timelineStart >= target.timelineStart + clipTimelineDuration(target) - 0.05 || b.timelineStart >= movedClip.timelineStart - 0.001);
      if (nextBlocker && nextBlocker.timelineStart >= movedClip.timelineStart + minDur - 0.001) {
        const maxEnd = nextBlocker.timelineStart;
        if (movedClip.timelineStart + clipTimelineDuration(movedClip) > maxEnd + 0.001) {
          const allowedSourceSpan = Math.max(
            minDur,
            timelineOffsetToSourceOffset(movedClip, Math.max(0, maxEnd - movedClip.timelineStart))
          );
          if (movedClip.reversed) {
            const cappedStart = snapToFrame(
              Math.min(movedClip.sourceEnd - minDur, movedClip.sourceEnd - allowedSourceSpan),
              fps
            );
            const nextStart = Math.max(movedClip.sourceStart, cappedStart);
            clampedMoved = {
              ...movedClip,
              sourceStart: nextStart,
              ...(lockAfterTrim ? {lockedSourceStart: nextStart} : {}),
            };
          } else {
            const cappedEnd = snapToFrame(
              Math.max(movedClip.sourceStart + minDur, movedClip.sourceStart + allowedSourceSpan),
              fps
            );
            const nextEnd = Math.min(movedClip.sourceEnd, cappedEnd);
            clampedMoved = {
              ...movedClip,
              sourceEnd: nextEnd,
              ...(lockAfterTrim ? {lockedSourceEnd: nextEnd} : {}),
            };
          }
        }
      }
    } else if (side === 'left') {
      const prevBlocker = [...blockers]
        .reverse()
        .find((b) => clipTimelineEnd(b) <= target.timelineStart + 0.05);
      if (prevBlocker) {
        const prevEnd = clipTimelineEnd(prevBlocker);
        if (movedClip.timelineStart < prevEnd - 0.001) {
          const backTlSec = prevEnd - movedClip.timelineStart;
          const backSec = timelineOffsetToSourceOffset(movedClip, backTlSec);
          if (movedClip.reversed) {
            const cappedEnd = snapToFrame(
              Math.max(movedClip.sourceStart + minDur, movedClip.sourceEnd - backSec),
              fps
            );
            const nextEnd = Math.min(movedClip.sourceEnd, cappedEnd);
            clampedMoved = {
              ...movedClip,
              sourceEnd: nextEnd,
              ...(lockAfterTrim ? {lockedSourceEnd: nextEnd} : {}),
              timelineStart: prevEnd,
              keyframes: rebaseKeyframesForSplit(movedClip.keyframes ?? [], backTlSec, fps).second,
            };
          } else {
            const cappedStart = snapToFrame(
              Math.min(movedClip.sourceEnd - minDur, movedClip.sourceStart + backSec),
              fps
            );
            const nextStart = Math.max(movedClip.sourceStart, cappedStart);
            clampedMoved = {
              ...movedClip,
              sourceStart: nextStart,
              ...(lockAfterTrim ? {lockedSourceStart: nextStart} : {}),
              timelineStart: prevEnd,
              keyframes: rebaseKeyframesForSplit(movedClip.keyframes ?? [], backTlSec, fps).second,
            };
          }
        }
      }
    }

    updated = updated.map((c) => (c.id === clipId ? clampedMoved : c));
  }

  if (targetTrack >= 1) {
    return relabelTrackClips(updated);
  }

  const v1Sorted = updated
    .filter((c) => getClipTrackIndex(c) === 0)
    .sort((a, b) => a.timelineStart - b.timelineStart);
  const v2Clips = updated.filter((c) => getClipTrackIndex(c) >= 1);

  let prevEnd = 0;
  const resolvedV1 = v1Sorted.map((c, idx) => {
    const start =
      idx === 0
        ? Math.max(0, snapToFrame(c.timelineStart, fps))
        : Math.max(prevEnd, snapToFrame(c.timelineStart, fps));
    prevEnd = snapToFrame(start + clipTimelineDuration(c), fps);
    return {...c, timelineStart: start};
  });
  return relabelTrackClips([...resolvedV1, ...v2Clips]);
}

export function canDeleteVideoClip(clips: TimelineVideoClip[], clipId: string): boolean {
  const target = clips.find((c) => c.id === clipId);
  if (!target) return false;
  if (isClipPipOverlay(target)) return true;
  const mainNonPipCount = clips.filter((c) => !isClipPipOverlay(c)).length;
  return mainNonPipCount > 1;
}

export function deleteClipKeepGap(
  videoClips: TimelineVideoClip[],
  clipId: string
): {clips: TimelineVideoClip[]; nextSelectedId: string | null; didDelete: boolean; reason?: string} {
  const target = videoClips.find((c) => c.id === clipId);
  if (!target) {
    return {clips: videoClips, nextSelectedId: videoClips[0]?.id ?? null, didDelete: false};
  }
  if (!canDeleteVideoClip(videoClips, clipId)) {
    return {
      clips: videoClips,
      nextSelectedId: target.id,
      didDelete: false,
      reason: 'Ana video katmanındaki tek klip silinemez. Önce klibi bölün veya yeni klip ekleyin.',
    };
  }
  const filtered = relabelTrackClips(videoClips.filter((c) => c.id !== clipId));
  return {
    clips: filtered,
    nextSelectedId: filtered[0]?.id ?? null,
    didDelete: true,
  };
}

export function deleteClipRipple(
  videoClips: TimelineVideoClip[],
  textClips: TimelineTextClip[],
  audioClips: TimelineAudioClip[],
  clipId: string,
  syncOtherLayers: boolean,
  fps: ProjectFps
): {
  videoClips: TimelineVideoClip[];
  textClips: TimelineTextClip[];
  audioClips: TimelineAudioClip[];
  nextSelectedId: string | null;
  didDelete: boolean;
  reason?: string;
} {
  const target = videoClips.find((c) => c.id === clipId);
  if (!target) {
    return {
      videoClips,
      textClips,
      audioClips,
      nextSelectedId: videoClips[0]?.id ?? null,
      didDelete: false,
    };
  }
  const targetTrack = getClipTrackIndex(target);
  const targetIsPip = isClipPipOverlay(target);

  if (!canDeleteVideoClip(videoClips, clipId)) {
    return {
      videoClips,
      textClips,
      audioClips,
      nextSelectedId: target.id,
      didDelete: false,
      reason: 'Ana video katmanındaki tek klip silinemez. Önce klibi bölün veya yeni klip ekleyin.',
    };
  }

  if (targetIsPip) {
    // Deleting a PiP overlay removes it without shifting main timeline clips
    const remaining = relabelTrackClips(videoClips.filter((c) => c.id !== clipId));
    return {
      videoClips: remaining,
      textClips,
      audioClips,
      nextSelectedId: remaining[0]?.id ?? null,
      didDelete: true,
    };
  }

  const sameTrackSorted = videoClips
    .filter((c) => getClipTrackIndex(c) === targetTrack && !isClipPipOverlay(c))
    .sort((a, b) => a.timelineStart - b.timelineStart);
  const otherClips = videoClips.filter(
    (c) => getClipTrackIndex(c) !== targetTrack || isClipPipOverlay(c)
  );

  const targetIdx = sameTrackSorted.findIndex((c) => c.id === clipId);
  const removedStart = target.timelineStart;
  const removedDur = clipTimelineDuration(target);
  const nextSameTrackClip = sameTrackSorted[targetIdx + 1];
  const shiftAmount = nextSameTrackClip
    ? Math.max(removedDur, snapToFrame(nextSameTrackClip.timelineStart - removedStart, fps))
    : removedDur;

  // Preserve intentional earlier gaps before removedStart; only ripple clips strictly after the deleted clip
  let prevEnd = 0;
  const shiftedSameTrack = sameTrackSorted
    .filter((c) => c.id !== clipId)
    .map((c) => {
      let nextStart = c.timelineStart;
      if (c.timelineStart > removedStart + 0.002) {
        nextStart = Math.max(prevEnd, snapToFrame(c.timelineStart - shiftAmount, fps));
      } else {
        nextStart = Math.max(prevEnd, snapToFrame(c.timelineStart, fps));
      }
      prevEnd = snapToFrame(nextStart + clipTimelineDuration(c), fps);
      return {...c, timelineStart: nextStart};
    });

  // Also shift later non-PiP clips on other rows when syncing layers on main timeline
  const adjustedOtherClips =
    syncOtherLayers && targetTrack === 0 && shiftAmount > 0
      ? otherClips.map((c) =>
          c.timelineStart > removedStart + 0.002
            ? {...c, timelineStart: Math.max(0, snapToFrame(c.timelineStart - shiftAmount, fps))}
            : c
        )
      : otherClips;

  let nextTexts = textClips;
  let nextAudios = audioClips;
  if (syncOtherLayers && targetTrack === 0 && shiftAmount > 0) {
    nextTexts = textClips.map((t) =>
      t.timelineStart >= removedStart
        ? {...t, timelineStart: Math.max(0, snapToFrame(t.timelineStart - shiftAmount, fps))}
        : t
    );
    nextAudios = audioClips.map((a) =>
      a.timelineStart >= removedStart
        ? {...a, timelineStart: Math.max(0, snapToFrame(a.timelineStart - shiftAmount, fps))}
        : a
    );
  }

  const finalClips = relabelTrackClips([...shiftedSameTrack, ...adjustedOtherClips]);
  const nextSel =
    shiftedSameTrack[Math.min(targetIdx, Math.max(0, shiftedSameTrack.length - 1))]?.id ??
    finalClips[0]?.id ??
    null;
  return {
    videoClips: finalClips,
    textClips: nextTexts,
    audioClips: nextAudios,
    nextSelectedId: nextSel,
    didDelete: true,
  };
}

export function reorderClipByStep(
  videoClips: TimelineVideoClip[],
  clipId: string,
  direction: -1 | 1,
  fps: ProjectFps,
  allowVideoLayerOverlap = false
): TimelineVideoClip[] {
  const target = videoClips.find((c) => c.id === clipId);
  if (!target) return videoClips;
  const targetTrack = getClipTrackIndex(target);
  const targetIsPip = isClipPipOverlay(target);

  if (targetTrack >= 1) {
    const desiredStart = Math.max(0, snapToFrame(target.timelineStart + direction * 0.5, fps));
    if (targetIsPip) {
      return relabelTrackClips(
        videoClips.map((c) => (c.id === clipId ? {...c, timelineStart: desiredStart} : c))
      );
    }
    const dur = clipTimelineDuration(target);
    const blockers: TrackTimeInterval[] = videoClips
      .filter((c) => {
        if (c.id === clipId) return false;
        if (allowVideoLayerOverlap) {
          return getClipTrackIndex(c) === targetTrack && !isClipPipOverlay(c);
        }
        return !isClipPipOverlay(c);
      })
      .map((c) => ({id: c.id, start: c.timelineStart, end: clipTimelineEnd(c)}));
    const safeStart = resolveNonOverlappingStart(desiredStart, dur, blockers, fps);
    return relabelTrackClips(
      videoClips.map((c) => (c.id === clipId ? {...c, timelineStart: safeStart} : c))
    );
  }

  const v1Sorted = videoClips
    .filter((c) => getClipTrackIndex(c) === 0)
    .sort((a, b) => a.timelineStart - b.timelineStart);
  const idx = v1Sorted.findIndex((c) => c.id === clipId);
  const swapIdx = idx + direction;
  if (idx === -1 || swapIdx < 0 || swapIdx >= v1Sorted.length) return videoClips;

  const swapClip = v1Sorted[swapIdx];
  const lowerNormal = videoClips.filter((c) => getClipTrackIndex(c) >= 1 && !isClipPipOverlay(c));
  const pipClips = videoClips.filter((c) => isClipPipOverlay(c));

  if (!allowVideoLayerOverlap && lowerNormal.length > 0) {
    const mainSeq = [...v1Sorted, ...lowerNormal].sort(
      (a, b) => a.timelineStart - b.timelineStart || getClipTrackIndex(a) - getClipTrackIndex(b)
    );
    const seqA = mainSeq.findIndex((c) => c.id === clipId);
    const seqB = mainSeq.findIndex((c) => c.id === swapClip.id);
    if (seqA >= 0 && seqB >= 0) {
      const swapped = [...mainSeq];
      const tmp = swapped[seqA];
      swapped[seqA] = swapped[seqB];
      swapped[seqB] = tmp;
      let cursor = 0;
      const packedMain = swapped.map((c) => {
        const start = snapToFrame(cursor, fps);
        cursor = start + clipTimelineDuration(c);
        return {...c, timelineStart: start};
      });
      return relabelTrackClips([...packedMain, ...pipClips]);
    }
  }

  const v2Clips = videoClips.filter((c) => getClipTrackIndex(c) >= 1);
  const temp = v1Sorted[idx];
  v1Sorted[idx] = v1Sorted[swapIdx];
  v1Sorted[swapIdx] = temp;

  let cursor = 0;
  const packedV1 = v1Sorted.map((c) => {
    const start = snapToFrame(cursor, fps);
    cursor = start + clipTimelineDuration(c);
    return {...c, timelineStart: start};
  });
  return relabelTrackClips([...packedV1, ...v2Clips]);
}

export function duplicateVideoClip(
  videoClips: TimelineVideoClip[],
  clipId: string,
  fps: ProjectFps,
  allowVideoLayerOverlap = false
): {clips: TimelineVideoClip[]; newClipId: string | null} {
  const orig = videoClips.find((c) => c.id === clipId);
  if (!orig) return {clips: videoClips, newClipId: null};
  const newId = `${orig.id}-copy-${nextUidSuffix()}`;
  const targetTrack = getClipTrackIndex(orig);

  if (isClipPipOverlay(orig)) {
    const copyV2: TimelineVideoClip = {
      ...orig,
      id: newId,
      timelineStart: snapToFrame(clipTimelineEnd(orig) + 0.1, fps),
    };
    return {clips: relabelTrackClips([...videoClips, copyV2]), newClipId: newId};
  }

  const origEnd = snapToFrame(clipTimelineEnd(orig), fps);
  const copyDur = clipTimelineDuration(orig);
  const copyClip: TimelineVideoClip = {
    ...orig,
    id: newId,
    timelineStart: origEnd,
    fadeInSec: 0,
    transitionIn: 'none',
  };

  const nextClips: TimelineVideoClip[] = [];
  for (const c of videoClips) {
    if (c.id === orig.id) {
      nextClips.push(c, copyClip);
    } else if (
      !isClipPipOverlay(c) &&
      (allowVideoLayerOverlap ? getClipTrackIndex(c) === targetTrack : true) &&
      c.timelineStart >= origEnd - 0.05
    ) {
      nextClips.push({
        ...c,
        timelineStart: snapToFrame(c.timelineStart + copyDur, fps),
      });
    } else {
      nextClips.push(c);
    }
  }

  return {clips: relabelTrackClips(nextClips), newClipId: newId};
}

export function insertFreezeFrameAtPlayhead(
  videoClips: TimelineVideoClip[],
  selectedClipId: string | null,
  playheadSec: number,
  freezeDurationSec: number,
  fps: ProjectFps
): {clips: TimelineVideoClip[]; freezeClipId: string | null; didInsert: boolean} {
  const mainClips = videoClips.filter((c) => !isClipPipOverlay(c));
  const target =
    findMainVideoClipAtTime(videoClips, playheadSec) ||
    mainClips.find((c) => c.id === selectedClipId) ||
    mainClips[0];
  if (!target) return {clips: videoClips, freezeClipId: null, didInsert: false};

  const targetTrack = getClipTrackIndex(target);
  const clipStart = target.timelineStart;
  const clipEnd = clipTimelineEnd(target);
  const safeFreezeDur = Math.max(0.25, snapToFrame(freezeDurationSec, fps));
  const minEdge = Math.max(0.08, framesToSec(2, fps));
  const stamp = nextUidSuffix();
  const freezeId = `freeze-${stamp}`;

  const mapped = timelineToSourceTime(videoClips, playheadSec, 0);
  const freezeSourceTime = snapToFrame(
    mapped.clip && mapped.clip.id === target.id
      ? mapped.sourceTime
      : playheadSec <= clipStart + minEdge
        ? target.reversed
          ? target.sourceEnd
          : target.sourceStart
        : target.reversed
          ? target.sourceStart
          : target.sourceEnd,
    fps
  );

  const isInsideClip =
    playheadSec > clipStart + minEdge && playheadSec < clipEnd - minEdge && !target.isFreezeFrame;

  const insertAtSec = isInsideClip
    ? snapToFrame(playheadSec, fps)
    : playheadSec <= clipStart + minEdge
      ? clipStart
      : clipEnd;

  const freezeClip: TimelineVideoClip = {
    ...target,
    id: freezeId,
    label: 'Donuk Kare',
    trackIndex: targetTrack,
    layerMode: 'video',
    sourceStart: freezeSourceTime,
    sourceEnd: snapToFrame(freezeSourceTime + safeFreezeDur, fps),
    timelineStart: insertAtSec,
    speed: 1,
    reversed: false,
    isFreezeFrame: true,
    muted: true,
    volume: 0,
    fadeInSec: 0,
    fadeOutSec: 0,
    transitionIn: 'none',
  };

  const nextClips: TimelineVideoClip[] = [];
  for (const c of videoClips) {
    if (c.id === target.id) {
      if (isInsideClip) {
        const localOffset = Math.max(0, insertAtSec - clipStart);
        const rawSourceSplit = target.reversed
          ? target.sourceEnd - localOffset * target.speed
          : target.sourceStart + localOffset * target.speed;
        const sourceSplit = snapToFrame(
          Math.min(target.sourceEnd - 0.04, Math.max(target.sourceStart + 0.04, rawSourceSplit)),
          fps
        );
        const fStart = target.reversed ? sourceSplit : target.sourceStart;
        const fEnd = target.reversed ? target.sourceEnd : sourceSplit;
        const sStart = target.reversed ? target.sourceStart : sourceSplit;
        const sEnd = target.reversed ? sourceSplit : target.sourceEnd;
        const firstPart: TimelineVideoClip = {
          ...target,
          id: `${target.id}-fa-${stamp}`,
          sourceStart: fStart,
          sourceEnd: fEnd,
          lockedSourceStart: fStart,
          lockedSourceEnd: fEnd,
          timelineStart: clipStart,
          fadeOutSec: 0,
        };
        const secondPart: TimelineVideoClip = {
          ...target,
          id: `${target.id}-fb-${stamp}`,
          sourceStart: sStart,
          sourceEnd: sEnd,
          lockedSourceStart: sStart,
          lockedSourceEnd: sEnd,
          timelineStart: snapToFrame(insertAtSec + safeFreezeDur, fps),
          fadeInSec: 0,
          transitionIn: 'none',
        };
        nextClips.push(firstPart, freezeClip, secondPart);
      } else if (insertAtSec <= clipStart + 0.002) {
        nextClips.push(freezeClip, {
          ...target,
          timelineStart: snapToFrame(target.timelineStart + safeFreezeDur, fps),
        });
      } else {
        nextClips.push(target, freezeClip);
      }
    } else if (!isClipPipOverlay(c) && c.timelineStart >= insertAtSec - 0.002) {
      // Shift subsequent main video clips forward so freeze frame never collides with them, while preserving earlier gaps
      nextClips.push({
        ...c,
        timelineStart: snapToFrame(c.timelineStart + safeFreezeDur, fps),
      });
    } else {
      nextClips.push(c);
    }
  }

  return {clips: relabelTrackClips(nextClips), freezeClipId: freezeId, didInsert: true};
}

export interface TrackTimeInterval {
  id?: string;
  start: number;
  end: number;
  trackRow?: number;
}

const OVERLAP_EPS = 0.015;

export function intervalsOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number
): boolean {
  return aStart < bEnd - OVERLAP_EPS && aEnd > bStart + OVERLAP_EPS;
}

export function getAttachedV1AudioIntervals(
  videoClips: TimelineVideoClip[],
  independentAudios: TimelineAudioClip[] = []
): TrackTimeInterval[] {
  const {attachedOrigClips, rowByClipId} = computeAttachedAudioRowMap(
    videoClips,
    independentAudios
  );
  return attachedOrigClips.map((c) => ({
    id: `orig:${c.id}`,
    start: c.timelineStart,
    end: clipTimelineEnd(c),
    trackRow: rowByClipId[c.id] ?? getClipAudioTrackRow(c),
  }));
}

/**
 * Resolves a desired start timestamp on a single row so the clip NEVER overlaps any
 * existing neighbor on the same row. Slides smoothly when space is open, stops flush
 * against neighbor edges, and cleanly hops past a neighbor when dragged across it.
 */
export function resolveNonOverlappingStart(
  desiredStart: number,
  duration: number,
  blockers: TrackTimeInterval[],
  fps: ProjectFps
): number {
  const safeDesired = Math.max(0, snapToFrame(desiredStart, fps));
  const safeDur = Math.max(0.1, duration);
  if (blockers.length === 0) return safeDesired;

  const sorted = [...blockers]
    .filter((b) => b.end > b.start + OVERLAP_EPS)
    .sort((a, b) => a.start - b.start);

  const hitsAny = (s: number) =>
    sorted.some((b) => intervalsOverlap(s, s + safeDur, b.start, b.end));

  if (!hitsAny(safeDesired)) return safeDesired;

  const candidates: number[] = [];
  if (!hitsAny(0)) candidates.push(0);

  for (const b of sorted) {
    const before = snapToFrame(Math.max(0, b.start - safeDur), fps);
    if (before >= 0 && !hitsAny(before)) candidates.push(before);

    const after = snapToFrame(b.end, fps);
    if (!hitsAny(after)) candidates.push(after);
  }

  if (candidates.length === 0) {
    const lastEnd = sorted[sorted.length - 1]?.end ?? safeDesired;
    return snapToFrame(lastEnd, fps);
  }

  let best = candidates[0];
  let bestDist = Math.abs(best - safeDesired);
  for (let i = 1; i < candidates.length; i++) {
    const d = Math.abs(candidates[i] - safeDesired);
    if (d < bestDist) {
      best = candidates[i];
      bestDist = d;
    }
  }
  return Math.max(0, best);
}

/**
 * Finds the first track row index (between minRow..maxRow) where [startSec, endSec]
 * does not collide with any existing interval on that row.
 */
export function findAvailableTrackRow(
  startSec: number,
  endSec: number,
  intervalsForRow: (row: number) => TrackTimeInterval[],
  preferredRow: number,
  minRow = 0,
  maxRow = 5
): number {
  const isRowFree = (row: number) =>
    !intervalsForRow(row).some((iv) => intervalsOverlap(startSec, endSec, iv.start, iv.end));

  const clampedPref = Math.max(minRow, Math.min(maxRow, Math.floor(preferredRow)));
  if (isRowFree(clampedPref)) return clampedPref;

  for (let r = clampedPref + 1; r <= maxRow; r++) {
    if (isRowFree(r)) return r;
  }
  for (let r = minRow; r < clampedPref; r++) {
    if (isRowFree(r)) return r;
  }
  return maxRow;
}

export function findAvailableAudioRow(
  audioClips: TimelineAudioClip[],
  videoClips: TimelineVideoClip[],
  startSec: number,
  endSec: number,
  preferredRow = 1,
  excludeAudioId?: string,
  maxRow = 5
): number {
  const otherIndAudios = audioClips.filter(
    (a) => a.kind !== 'original' && a.id !== excludeAudioId
  );
  const attachedOrig = getAttachedV1AudioIntervals(videoClips, otherIndAudios);
  return findAvailableTrackRow(
    startSec,
    endSec,
    (row) => {
      const ind = otherIndAudios
        .filter((a) => (a.trackRow ?? 0) === row)
        .map((a) => ({
          id: a.id,
          start: a.timelineStart,
          end: a.timelineStart + audioClipTimelineDuration(a),
        }));
      const attachedOnRow = attachedOrig.filter((b) => (b.trackRow ?? 0) === row);
      return attachedOnRow.length > 0 ? [...attachedOnRow, ...ind] : ind;
    },
    preferredRow,
    0,
    maxRow
  );
}

export function findAvailableTextRow(
  textClips: TimelineTextClip[],
  startSec: number,
  endSec: number,
  preferredRow = 0,
  excludeTextId?: string,
  maxRow = 5
): number {
  return findAvailableTrackRow(
    startSec,
    endSec,
    (row) =>
      textClips
        .filter((t) => t.id !== excludeTextId && (t.trackRow ?? 0) === row)
        .map((t) => ({id: t.id, start: t.timelineStart, end: t.timelineStart + t.durationSec})),
    preferredRow,
    0,
    maxRow
  );
}

/**
 * Appends a clip from any imported ProjectMediaAssetMeta onto V1 (end of timeline)
 * or V2+ Overlay/PiP (at current playhead, auto-picking a non-overlapping PiP row).
 */
export function createAppendedVideoClip(
  existingClips: TimelineVideoClip[],
  asset: ProjectMediaAssetMeta,
  targetTrackIndex: number,
  playheadSec: number,
  fps: ProjectFps
): {clips: TimelineVideoClip[]; newClipId: string} {
  const mainClips = existingClips.filter((c) => !isClipPipOverlay(c));
  const mainEnd = mainClips.reduce((acc, c) => Math.max(acc, clipTimelineEnd(c)), 0);
  const isPip = targetTrackIndex >= 1;
  const clipId = `clip-${isPip ? 'pip' : 'src'}-${nextUidSuffix()}`;
  const safeDur = Math.max(0.4, Number(asset.durationSec.toFixed(3)));
  const startSec = isPip
    ? snapToFrame(Math.max(0, playheadSec), fps)
    : snapToFrame(mainEnd, fps);

  const resolvedTrackIndex = isPip
    ? findAvailableTrackRow(
        startSec,
        startSec + safeDur,
        (row) =>
          existingClips
            .filter((c) => getClipTrackIndex(c) === row)
            .map((c) => ({id: c.id, start: c.timelineStart, end: clipTimelineEnd(c)})),
        Math.max(1, targetTrackIndex),
        1,
        4
      )
    : 0;

  const newClip: TimelineVideoClip = {
    id: clipId,
    label: isPip ? 'PiP' : 'Klip',
    mediaId: asset.id,
    trackIndex: resolvedTrackIndex,
    layerMode: isPip ? 'pip' : 'video',
    pipRect: isPip ? {...DEFAULT_PIP_RECT} : undefined,
    sourceStart: 0,
    sourceEnd: safeDur,
    timelineStart: startSec,
    speed: 1,
    reversed: false,
    isFreezeFrame: false,
    volume: isPip ? 60 : 100,
    muted: isPip,
    audioDetached: false,
    fadeInSec: 0,
    fadeOutSec: 0,
    opacity: 100,
    transitionIn: !isPip && mainClips.length > 0 ? 'dissolve' : 'none',
    transitionDurationSec: 0.4,
    keyframes: [],
  };

  return {
    clips: relabelTrackClips([...existingClips, newClip]),
    newClipId: clipId,
  };
}

/**
 * Switches a V2..V5 video clip between normal full-frame 'video' mode and floating 'pip' overlay mode.
 */
export function setVideoClipLayerMode(
  videoClips: TimelineVideoClip[],
  clipId: string,
  mode: 'video' | 'pip',
  fps: ProjectFps,
  allowVideoLayerOverlap = false
): TimelineVideoClip[] {
  const target = videoClips.find((c) => c.id === clipId);
  if (!target) return videoClips;
  const curTrack = getClipTrackIndex(target);
  const nextTrack = mode === 'pip' ? Math.max(1, curTrack) : curTrack;
  const targetDur = clipTimelineDuration(target);

  let nextStart = target.timelineStart;
  if (mode === 'video' && !allowVideoLayerOverlap) {
    const blockers: TrackTimeInterval[] = videoClips
      .filter((c) => c.id !== clipId && !isClipPipOverlay(c))
      .map((c) => ({id: c.id, start: c.timelineStart, end: clipTimelineEnd(c)}));
    nextStart = resolveNonOverlappingStart(target.timelineStart, targetDur, blockers, fps);
  }

  return relabelTrackClips(
    videoClips.map((c) =>
      c.id === clipId
        ? {
            ...c,
            trackIndex: nextTrack,
            layerMode: mode,
            timelineStart: nextStart,
            pipRect: mode === 'pip' ? c.pipRect ?? {...DEFAULT_PIP_RECT} : c.pipRect,
          }
        : c
    )
  );
}

/**
 * Moves a selected clip between V1 (Main Track) and V2 (Lower Video Track — keeping normal video mode unless already PiP).
 */
export function toggleClipTrackLayer(
  videoClips: TimelineVideoClip[],
  clipId: string,
  fps: ProjectFps,
  allowVideoLayerOverlap = false
): {clips: TimelineVideoClip[]; movedToTrack: 0 | 1; didMove: boolean; reason?: string} {
  const target = videoClips.find((c) => c.id === clipId);
  if (!target) return {clips: videoClips, movedToTrack: 0, didMove: false};
  const currentTrack = getClipTrackIndex(target);
  const v1Clips = videoClips.filter((c) => getClipTrackIndex(c) === 0);

  if (currentTrack === 0) {
    if (v1Clips.length <= 1) {
      return {
        clips: videoClips,
        movedToTrack: 0,
        didMove: false,
        reason: 'Ana katmanda en az 1 klip kalmalıdır. Önce klibi bölün veya başka video ekleyin.',
      };
    }
    const nextV1 = v1Clips
      .filter((c) => c.id !== clipId)
      .sort((a, b) => a.timelineStart - b.timelineStart);
    const otherLower = videoClips.filter((c) => getClipTrackIndex(c) >= 1);
    const targetDur = clipTimelineDuration(target);
    const blockers: TrackTimeInterval[] = (
      allowVideoLayerOverlap
        ? otherLower.filter((c) => getClipTrackIndex(c) === 1)
        : [...nextV1, ...otherLower.filter((c) => !isClipPipOverlay(c))]
    ).map((c) => ({id: c.id, start: c.timelineStart, end: clipTimelineEnd(c)}));
    const safeStart = resolveNonOverlappingStart(target.timelineStart, targetDur, blockers, fps);
    const movedClip: TimelineVideoClip = {
      ...target,
      trackIndex: 1,
      audioTrackRow: undefined,
      layerMode: 'video',
      timelineStart: safeStart,
    };
    return {
      clips: relabelTrackClips([...nextV1, ...otherLower, movedClip]),
      movedToTrack: 1,
      didMove: true,
    };
  } else {
    // Move V2+ clip back to V1
    const v1End = v1Clips.reduce((acc, c) => Math.max(acc, clipTimelineEnd(c)), 0);
    const targetDur = clipTimelineDuration(target);
    const blockers: TrackTimeInterval[] = (
      allowVideoLayerOverlap
        ? v1Clips
        : videoClips.filter((c) => c.id !== clipId && !isClipPipOverlay(c))
    ).map((c) => ({id: c.id, start: c.timelineStart, end: clipTimelineEnd(c)}));
    const safeStart = resolveNonOverlappingStart(
      target.timelineStart || v1End,
      targetDur,
      blockers,
      fps
    );
    const movedClip: TimelineVideoClip = {
      ...target,
      trackIndex: 0,
      audioTrackRow: undefined,
      layerMode: 'video',
      timelineStart: safeStart,
    };
    const nextClips = videoClips.map((c) => (c.id === clipId ? movedClip : c));
    return {
      clips: relabelTrackClips(nextClips),
      movedToTrack: 0,
      didMove: true,
    };
  }
}

/**
 * Directly moves a video clip along the timeline (drag-to-reposition & drag-to-reorder).
 * - PiP overlay clips slide freely across V1 time (only blocking same-row neighbors).
 * - Normal video clips on V2..V5 NEVER overlap V1 or other normal video clips in time unless allowVideoLayerOverlap is enabled.
 * - V1 main clips swap order automatically when dragged past another V1 clip's center,
 *   or slide into open space / gaps without overlapping neighboring clips.
 */
export function moveVideoClipOnTimeline(
  videoClips: TimelineVideoClip[],
  clipId: string,
  targetTimelineStart: number,
  fps: ProjectFps,
  freeMode = false,
  allowVideoLayerOverlap = false
): TimelineVideoClip[] {
  const target = videoClips.find((c) => c.id === clipId);
  if (!target) return videoClips;
  const clampedStart = Math.max(0, snapToFrame(targetTimelineStart, fps));
  const targetTrack = getClipTrackIndex(target);
  const targetDur = clipTimelineDuration(target);

  if (targetTrack >= 1) {
    const isPip = isClipPipOverlay(target);
    const blockers: TrackTimeInterval[] = videoClips
      .filter((c) => {
        if (c.id === clipId) return false;
        if (isPip || allowVideoLayerOverlap) {
          return getClipTrackIndex(c) === targetTrack;
        }
        // Normal lower-row video clip with overlap protection ON: block against same row AND all other normal videos (V1..V5)
        return getClipTrackIndex(c) === targetTrack || !isClipPipOverlay(c);
      })
      .map((c) => ({id: c.id, start: c.timelineStart, end: clipTimelineEnd(c)}));
    const safeStart = resolveNonOverlappingStart(clampedStart, targetDur, blockers, fps);
    return relabelTrackClips(
      videoClips.map((c) => (c.id === clipId ? {...c, timelineStart: safeStart} : c))
    );
  }

  if (freeMode) {
    const v1Blockers: TrackTimeInterval[] = videoClips
      .filter((c) => {
        if (c.id === clipId) return false;
        return allowVideoLayerOverlap ? getClipTrackIndex(c) === 0 : !isClipPipOverlay(c);
      })
      .map((c) => ({id: c.id, start: c.timelineStart, end: clipTimelineEnd(c)}));
    const safeStart = resolveNonOverlappingStart(clampedStart, targetDur, v1Blockers, fps);
    return relabelTrackClips(
      videoClips.map((c) => (c.id === clipId ? {...c, timelineStart: safeStart} : c))
    );
  }

  const v1Sorted = videoClips
    .filter((c) => getClipTrackIndex(c) === 0)
    .sort((a, b) => a.timelineStart - b.timelineStart);
  const v2Clips = videoClips.filter((c) => getClipTrackIndex(c) >= 1);

  if (v1Sorted.length <= 1) {
    const blockers: TrackTimeInterval[] = allowVideoLayerOverlap
      ? []
      : v2Clips
          .filter((c) => !isClipPipOverlay(c))
          .map((c) => ({id: c.id, start: c.timelineStart, end: clipTimelineEnd(c)}));
    const safeStart =
      blockers.length > 0
        ? resolveNonOverlappingStart(clampedStart, targetDur, blockers, fps)
        : clampedStart;
    return relabelTrackClips([{...target, timelineStart: safeStart}, ...v2Clips]);
  }

  const targetCenter = clampedStart + targetDur / 2;
  const others = v1Sorted.filter((c) => c.id !== clipId);

  // Check if dragging across another clip's midpoint triggers clean reorder
  const origIdx = v1Sorted.findIndex((c) => c.id === clipId);
  let insertIdx = others.length;
  for (let i = 0; i < others.length; i++) {
    const otherCenter = others[i].timelineStart + clipTimelineDuration(others[i]) / 2;
    if (targetCenter < otherCenter) {
      insertIdx = i;
      break;
    }
  }

  if (insertIdx !== origIdx) {
    const reordered = [...others];
    reordered.splice(insertIdx, 0, target);
    const lowerNormal = v2Clips.filter((c) => !isClipPipOverlay(c));
    if (!allowVideoLayerOverlap && lowerNormal.length > 0) {
      const swappedTarget = reordered[insertIdx];
      const neighborClip = v1Sorted[insertIdx];
      const mainSeq = [...v1Sorted, ...lowerNormal].sort(
        (a, b) => a.timelineStart - b.timelineStart || getClipTrackIndex(a) - getClipTrackIndex(b)
      );
      const idxA = mainSeq.findIndex((c) => c.id === swappedTarget.id);
      const idxB = neighborClip ? mainSeq.findIndex((c) => c.id === neighborClip.id) : -1;
      if (idxA >= 0 && idxB >= 0 && idxA !== idxB) {
        const nextMainSeq = mainSeq.filter((c) => c.id !== swappedTarget.id);
        const newTargetIdx = nextMainSeq.findIndex((c) => c.id === neighborClip.id);
        const destIdx = idxA < idxB ? newTargetIdx + 1 : newTargetIdx;
        nextMainSeq.splice(Math.max(0, destIdx), 0, swappedTarget);
        let cursor = 0;
        const packedMain = nextMainSeq.map((c) => {
          const start = snapToFrame(cursor, fps);
          cursor = start + clipTimelineDuration(c);
          return {...c, timelineStart: start};
        });
        return relabelTrackClips([...packedMain, ...v2Clips.filter((c) => isClipPipOverlay(c))]);
      }
    }
    let cursor = 0;
    const packedV1 = reordered.map((c) => {
      const start = snapToFrame(cursor, fps);
      cursor = start + clipTimelineDuration(c);
      return {...c, timelineStart: start};
    });
    return relabelTrackClips([...packedV1, ...v2Clips]);
  }

  // Otherwise slide freely between previous clip end and next clip start (preserving gaps & lower-row normal videos)
  const prevClip = origIdx > 0 ? v1Sorted[origIdx - 1] : null;
  const nextClip = origIdx < v1Sorted.length - 1 ? v1Sorted[origIdx + 1] : null;
  const minStart = prevClip ? clipTimelineEnd(prevClip) : 0;
  const maxStart = nextClip ? Math.max(minStart, nextClip.timelineStart - targetDur) : Number.MAX_SAFE_INTEGER;
  let safeStart = snapToFrame(Math.min(maxStart, Math.max(minStart, clampedStart)), fps);

  if (!allowVideoLayerOverlap) {
    const lowerNormalBlockers: TrackTimeInterval[] = v2Clips
      .filter((c) => !isClipPipOverlay(c))
      .map((c) => ({id: c.id, start: c.timelineStart, end: clipTimelineEnd(c)}));
    if (lowerNormalBlockers.length > 0) {
      const resolved = resolveNonOverlappingStart(
        safeStart,
        targetDur,
        [
          ...others.map((c) => ({id: c.id, start: c.timelineStart, end: clipTimelineEnd(c)})),
          ...lowerNormalBlockers,
        ],
        fps
      );
      if (resolved >= minStart - OVERLAP_EPS && resolved <= maxStart + OVERLAP_EPS) {
        safeStart = resolved;
      }
    }
  }

  return relabelTrackClips([
    ...v1Sorted.map((c) => (c.id === clipId ? {...c, timelineStart: safeStart} : c)),
    ...v2Clips,
  ]);
}

export function moveVideoClip2D(
  videoClips: TimelineVideoClip[],
  clipId: string,
  targetTimelineStart: number,
  targetTrackIndex: number,
  fps: ProjectFps,
  freeMode = false,
  allowVideoLayerOverlap = false
): TimelineVideoClip[] {
  const target = videoClips.find((c) => c.id === clipId);
  if (!target) return videoClips;
  const curTrack = getClipTrackIndex(target);
  const clampedTrack = Math.max(0, Math.min(4, Math.floor(targetTrackIndex)));
  const clampedStart = Math.max(0, snapToFrame(targetTimelineStart, fps));

  if (clampedTrack !== curTrack) {
    const v1Count = videoClips.filter((c) => getClipTrackIndex(c) === 0).length;
    if (clampedTrack >= 1 && curTrack === 0 && v1Count <= 1) {
      // Keep at least one clip on V1 main track — still allow free horizontal slide!
      return moveVideoClipOnTimeline(
        videoClips,
        clipId,
        clampedStart,
        fps,
        freeMode,
        allowVideoLayerOverlap
      );
    }
    const nextLayerMode: 'video' | 'pip' =
      clampedTrack === 0 ? 'video' : target.layerMode === 'pip' ? 'pip' : 'video';
    const switched = videoClips.map((c) =>
      c.id === clipId
        ? {
            ...c,
            trackIndex: clampedTrack,
            audioTrackRow: undefined,
            layerMode: nextLayerMode,
            timelineStart: clampedStart,
            pipRect: nextLayerMode === 'pip' ? c.pipRect ?? {...DEFAULT_PIP_RECT} : c.pipRect,
          }
        : c
    );
    return moveVideoClipOnTimeline(
      relabelTrackClips(switched),
      clipId,
      clampedStart,
      fps,
      freeMode,
      allowVideoLayerOverlap
    );
  }

  return moveVideoClipOnTimeline(
    videoClips,
    clipId,
    clampedStart,
    fps,
    freeMode,
    allowVideoLayerOverlap
  );
}

/**
 * Isolated contact-chain push helper for horizontal same-row video clip drags.
 * Kept strictly separate from `moveVideoClip2D` / `moveVideoClipOnTimeline` so existing
 * single-clip drag, 2D row switching, and overlap logic remain 100% untouched and easily reversible.
 *
 * Computes deterministically from the drag-start snapshot (`initVideoClips`):
 * - Pushing right into a touching neighbor slides the contacted right chain together.
 * - Pushing left into a touching neighbor slides the contacted left chain together down to 00:00.
 * - Pulling away from a neighbor leaves neighbors anchored and opens a gap normally.
 * Returns `null` when fewer than 2 clips exist on the row or when cross-row overlap protection
 * requires delegating back to untouched `moveVideoClip2D`.
 */
export function slideTouchingRowVideoClips(
  initVideoClips: TimelineVideoClip[],
  clipId: string,
  targetTimelineStart: number,
  fps: ProjectFps,
  allowVideoLayerOverlap = false
): TimelineVideoClip[] | null {
  const target = initVideoClips.find((c) => c.id === clipId);
  if (!target) return null;
  const targetTrack = getClipTrackIndex(target);
  const rowClips = initVideoClips
    .filter((c) => getClipTrackIndex(c) === targetTrack)
    .sort((a, b) => a.timelineStart - b.timelineStart);

  if (rowClips.length <= 1) return null;

  const idx = rowClips.findIndex((c) => c.id === clipId);
  if (idx < 0) return null;

  const desiredStart = Math.max(0, snapToFrame(targetTimelineStart, fps));
  const origStart = rowClips[idx].timelineStart;
  const durs = rowClips.map((c) => clipTimelineDuration(c));
  const starts = rowClips.map((c) => c.timelineStart);

  if (desiredStart > origStart + 1e-6) {
    // Pushing RIGHT: slide target and any contacted right neighbors as a flush chain
    starts[idx] = desiredStart;
    for (let i = idx + 1; i < rowClips.length; i++) {
      const prevEnd = snapToFrame(starts[i - 1] + durs[i - 1], fps);
      if (starts[i] < prevEnd - 1e-6) {
        starts[i] = prevEnd;
      } else {
        break;
      }
    }
  } else if (desiredStart < origStart - 1e-6) {
    // Pushing LEFT: clamp target so the left chain stops cleanly at 00:00 without squishing or overlap
    let packedLeftEdge = 0;
    for (let i = 0; i < idx; i++) {
      packedLeftEdge = snapToFrame(packedLeftEdge + durs[i], fps);
    }
    starts[idx] = Math.max(packedLeftEdge, desiredStart);
    for (let i = idx - 1; i >= 0; i--) {
      const nextStart = starts[i + 1];
      const curEnd = starts[i] + durs[i];
      if (curEnd > nextStart + 1e-6) {
        starts[i] = Math.max(0, snapToFrame(nextStart - durs[i], fps));
      } else {
        break;
      }
    }
    // Frame-snap monotonicity guard: prevent any sub-frame micro-overlap in the left chain
    for (let i = 1; i <= idx; i++) {
      const minNext = snapToFrame(starts[i - 1] + durs[i - 1], fps);
      if (starts[i] < minNext) {
        starts[i] = minNext;
      }
    }
  } else {
    return relabelTrackClips(initVideoClips);
  }

  // Respect cross-row normal-video overlap protection when enabled
  if (!allowVideoLayerOverlap && !isClipPipOverlay(target)) {
    const otherNormalBlockers = initVideoClips.filter(
      (c) => getClipTrackIndex(c) !== targetTrack && !isClipPipOverlay(c)
    );
    if (otherNormalBlockers.length > 0) {
      for (let i = 0; i < rowClips.length; i++) {
        const s = starts[i];
        const e = s + durs[i];
        for (const blk of otherNormalBlockers) {
          const bs = blk.timelineStart;
          const be = clipTimelineEnd(blk);
          if (s < be - OVERLAP_EPS && e > bs + OVERLAP_EPS) {
            return null;
          }
        }
      }
    }
  }

  const nextStartMap = new Map<string, number>();
  for (let i = 0; i < rowClips.length; i++) {
    nextStartMap.set(rowClips[i].id, Math.max(0, starts[i]));
  }

  return relabelTrackClips(
    initVideoClips.map((c) => {
      const ns = nextStartMap.get(c.id);
      return ns !== undefined ? {...c, timelineStart: ns} : c;
    })
  );
}

export function moveTextClipOnTimeline(
  textClips: TimelineTextClip[],
  textId: string,
  targetStartSec: number,
  fps: ProjectFps,
  targetRow?: number
): TimelineTextClip[] {
  const target = textClips.find((t) => t.id === textId);
  if (!target) return textClips;
  const row = Math.max(
    0,
    Math.min(MAX_FX_TRACK_ROW, Math.floor(targetRow !== undefined ? targetRow : target.trackRow ?? 0))
  );
  const sameRowBlockers: TrackTimeInterval[] = textClips
    .filter((t) => t.id !== textId && (t.trackRow ?? 0) === row)
    .map((t) => ({id: t.id, start: t.timelineStart, end: t.timelineStart + t.durationSec}));
  const safeStart = resolveNonOverlappingStart(
    targetStartSec,
    target.durationSec,
    sameRowBlockers,
    fps
  );
  return textClips.map((t) =>
    t.id === textId
      ? {
          ...t,
          timelineStart: safeStart,
          trackRow: row,
        }
      : t
  );
}

export function duplicateTextClip(
  textClips: TimelineTextClip[],
  textId: string,
  fps: ProjectFps
): {textClips: TimelineTextClip[]; newId: string | null} {
  const orig = textClips.find((t) => t.id === textId);
  if (!orig) return {textClips, newId: null};
  const newId = `txt-${nextUidSuffix()}`;
  const desiredStart = snapToFrame(orig.timelineStart + orig.durationSec + 0.1, fps);
  const prefRow = orig.trackRow ?? 0;
  const row = findAvailableTextRow(
    textClips,
    desiredStart,
    desiredStart + orig.durationSec,
    prefRow
  );
  const sameRowBlockers = textClips
    .filter((t) => (t.trackRow ?? 0) === row)
    .map((t) => ({id: t.id, start: t.timelineStart, end: t.timelineStart + t.durationSec}));
  const safeStart = resolveNonOverlappingStart(desiredStart, orig.durationSec, sameRowBlockers, fps);
  const copy: TimelineTextClip = {
    ...orig,
    id: newId,
    trackRow: row,
    timelineStart: safeStart,
  };
  return {textClips: [...textClips, copy], newId};
}

export function trimTextClipHandle(
  textClips: TimelineTextClip[],
  textId: string,
  side: 'left' | 'right',
  targetSec: number,
  maxTimelineDur: number,
  fps: ProjectFps
): TimelineTextClip[] {
  const minDur = Math.max(0.25, framesToSec(6, fps));
  const target = textClips.find((t) => t.id === textId);
  if (!target) return textClips;
  const row = target.trackRow ?? 0;
  const sameRowOthers = textClips
    .filter((t) => t.id !== textId && (t.trackRow ?? 0) === row)
    .sort((a, b) => a.timelineStart - b.timelineStart);
  const prevNeighbor = [...sameRowOthers]
    .reverse()
    .find((t) => t.timelineStart + t.durationSec <= target.timelineStart + 0.05);
  const nextNeighbor = sameRowOthers.find(
    (t) => t.timelineStart >= target.timelineStart + target.durationSec - 0.05
  );

  return textClips.map((t) => {
    if (t.id !== textId) return t;
    const endSec = t.timelineStart + t.durationSec;
    if (side === 'left') {
      const minAllowedStart = prevNeighbor ? prevNeighbor.timelineStart + prevNeighbor.durationSec : 0;
      const nextStart = Math.max(
        minAllowedStart,
        Math.min(endSec - minDur, snapToFrame(targetSec, fps))
      );
      const nextDur = Math.max(minDur, snapToFrame(endSec - nextStart, fps));
      return {...t, timelineStart: nextStart, durationSec: nextDur};
    }
    const maxAllowedEnd = nextNeighbor
      ? nextNeighbor.timelineStart
      : Math.max(maxTimelineDur, endSec + 5);
    const clampedEnd = Math.min(
      maxAllowedEnd,
      Math.max(t.timelineStart + minDur, snapToFrame(targetSec, fps))
    );
    return {...t, durationSec: Math.max(minDur, snapToFrame(clampedEnd - t.timelineStart, fps))};
  });
}

export function interpolateMotionKeyframes(
  keyframes: ReadonlyArray<MotionTrackPoint> | undefined,
  timeOffsetSec: number
): {x: number; y: number} | null {
  if (!keyframes || keyframes.length === 0) return null;
  const sorted = [...keyframes].sort((a, b) => a.timeOffsetSec - b.timeOffsetSec);
  if (timeOffsetSec <= sorted[0].timeOffsetSec) {
    return {x: sorted[0].x, y: sorted[0].y};
  }
  const last = sorted[sorted.length - 1];
  if (timeOffsetSec >= last.timeOffsetSec) {
    return {x: last.x, y: last.y};
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (timeOffsetSec >= a.timeOffsetSec && timeOffsetSec <= b.timeOffsetSec) {
      const span = b.timeOffsetSec - a.timeOffsetSec;
      const t = span > 1e-6 ? (timeOffsetSec - a.timeOffsetSec) / span : 0;
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
      };
    }
  }
  return {x: last.x, y: last.y};
}

export function rebaseMotionKeyframes(
  keyframes: ReadonlyArray<MotionTrackPoint> | undefined,
  splitOffsetSec: number
): {first: MotionTrackPoint[] | undefined; second: MotionTrackPoint[] | undefined} {
  if (!keyframes || keyframes.length === 0) {
    return {first: undefined, second: undefined};
  }
  const sorted = [...keyframes].sort((a, b) => a.timeOffsetSec - b.timeOffsetSec);
  const boundary = interpolateMotionKeyframes(sorted, splitOffsetSec);
  const first = sorted
    .filter((k) => k.timeOffsetSec < splitOffsetSec - 1e-4)
    .map((k) => ({...k}));
  const second = sorted
    .filter((k) => k.timeOffsetSec > splitOffsetSec + 1e-4)
    .map((k) => ({...k, timeOffsetSec: Number((k.timeOffsetSec - splitOffsetSec).toFixed(4))}));

  if (boundary) {
    first.push({timeOffsetSec: Number(splitOffsetSec.toFixed(4)), x: boundary.x, y: boundary.y});
    second.unshift({timeOffsetSec: 0, x: boundary.x, y: boundary.y});
  }
  return {
    first: first.length > 0 ? first : undefined,
    second: second.length > 0 ? second : undefined,
  };
}

/**
 * Shifts all motion keyframes by a shared group-clamped delta so relative motion is preserved inside 0..1.
 */
export function shiftMotionKeyframes(
  keyframes: ReadonlyArray<MotionTrackPoint> | undefined,
  dx: number,
  dy: number
): MotionTrackPoint[] | undefined {
  if (!keyframes || keyframes.length === 0) return undefined;
  let minAllowedDx = -Infinity;
  let maxAllowedDx = Infinity;
  let minAllowedDy = -Infinity;
  let maxAllowedDy = Infinity;
  for (const k of keyframes) {
    minAllowedDx = Math.max(minAllowedDx, -k.x);
    maxAllowedDx = Math.min(maxAllowedDx, 1 - k.x);
    minAllowedDy = Math.max(minAllowedDy, -k.y);
    maxAllowedDy = Math.min(maxAllowedDy, 1 - k.y);
  }
  const safeDx = Math.max(minAllowedDx, Math.min(maxAllowedDx, dx));
  const safeDy = Math.max(minAllowedDy, Math.min(maxAllowedDy, dy));
  return keyframes.map((k) => ({
    timeOffsetSec: k.timeOffsetSec,
    x: Number((k.x + safeDx).toFixed(4)),
    y: Number((k.y + safeDy).toFixed(4)),
  }));
}

/**
 * Interpolates a single numeric channel from existing ClipKeyframes.
 */
function interpolateExistingChannel(
  existing: ReadonlyArray<ClipKeyframe> | undefined,
  timeOffsetSec: number,
  selector: (k: ClipKeyframe) => number | undefined
): number | undefined {
  if (!existing || existing.length === 0) return undefined;
  const pts = [...existing]
    .map((k) => ({t: k.timeOffsetSec, v: selector(k)}))
    .filter((p): p is {t: number; v: number} => typeof p.v === 'number' && Number.isFinite(p.v))
    .sort((a, b) => a.t - b.t);
  if (pts.length === 0) return undefined;
  if (timeOffsetSec <= pts[0].t) return pts[0].v;
  const last = pts[pts.length - 1];
  if (timeOffsetSec >= last.t) return last.v;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (timeOffsetSec >= a.t && timeOffsetSec <= b.t) {
      const span = b.t - a.t;
      const u = span > 1e-6 ? (timeOffsetSec - a.t) / span : 0;
      return Number((a.v + (b.v - a.v) * u).toFixed(2));
    }
  }
  return last.v;
}

/**
 * Converts normalized 2D tracking points (ROI top-left + optional w/h) into relative PiP ClipKeyframe
 * percent offsets (0,0 at frame 0 to prevent initial jump), preserving existing zoom/opacity/rotation curves.
 */
export function buildPipKeyframesFromTrack(
  track: ReadonlyArray<{timeSec: number; x: number; y: number; w?: number; h?: number}>,
  clipDurationSec: number,
  baseZoom = 1,
  baseOpacity = 100,
  existingKeyframes?: ReadonlyArray<ClipKeyframe>
): ClipKeyframe[] {
  if (!track || track.length === 0) return [];
  const safeDur = Math.max(0.1, clipDurationSec);
  const firstTime = track[0].timeSec;
  const firstCx = track[0].x + (typeof track[0].w === 'number' ? track[0].w / 2 : 0);
  const firstCy = track[0].y + (typeof track[0].h === 'number' ? track[0].h / 2 : 0);
  const firstEasing = existingKeyframes?.[0]?.easing;
  return track.map((pt, idx) => {
    const localSec = Math.max(0, Math.min(safeDur, pt.timeSec - firstTime));
    const cx = pt.x + (typeof pt.w === 'number' ? pt.w / 2 : 0);
    const cy = pt.y + (typeof pt.h === 'number' ? pt.h / 2 : 0);
    const zoom = interpolateExistingChannel(existingKeyframes, localSec, (k) => k.zoom) ?? baseZoom;
    const opacity =
      interpolateExistingChannel(existingKeyframes, localSec, (k) => k.opacity) ?? baseOpacity;
    const rotation = interpolateExistingChannel(existingKeyframes, localSec, (k) => k.rotation);
    return {
      id: `kf-track-${idx}-${Math.round(localSec * 1000)}`,
      timeOffsetSec: Number(localSec.toFixed(3)),
      zoom,
      opacity,
      posX: Number(((cx - firstCx) * 100).toFixed(2)),
      posY: Number(((cy - firstCy) * 100).toFixed(2)),
      ...(typeof rotation === 'number' ? {rotation} : {}),
      easing: firstEasing ?? 'linear',
    };
  });
}

export function splitTextClipAtPlayhead(
  textClips: TimelineTextClip[],
  textId: string | null,
  playheadSec: number,
  fps: ProjectFps
): {textClips: TimelineTextClip[]; secondId: string | null; didSplit: boolean} {
  const minDur = 0.25;
  const snapped = snapToFrame(playheadSec, fps);
  const target =
    (textId ? textClips.find((t) => t.id === textId) : null) ||
    textClips.find((t) => snapped > t.timelineStart + minDur && snapped < t.timelineStart + t.durationSec - minDur);
  if (!target) return {textClips, secondId: null, didSplit: false};
  const end = target.timelineStart + target.durationSec;
  if (snapped <= target.timelineStart + minDur || snapped >= end - minDur) {
    return {textClips, secondId: null, didSplit: false};
  }
  const splitOffset = snapped - target.timelineStart;
  const splitMotion = rebaseMotionKeyframes(target.motionKeyframes, splitOffset);
  const stamp = nextUidSuffix();
  const first: TimelineTextClip = {
    ...target,
    durationSec: snapToFrame(splitOffset, fps),
    motionKeyframes: splitMotion.first,
  };
  const secondId = `${target.id}-b-${stamp}`;
  const second: TimelineTextClip = {
    ...target,
    id: secondId,
    timelineStart: snapped,
    durationSec: snapToFrame(end - snapped, fps),
    motionKeyframes: splitMotion.second,
  };
  const next: TimelineTextClip[] = [];
  for (const t of textClips) {
    if (t.id === target.id) next.push(first, second);
    else next.push(t);
  }
  return {textClips: next, secondId, didSplit: true};
}

export function moveAudioClipOnTimeline(
  audioClips: TimelineAudioClip[],
  audioId: string,
  targetStartSec: number,
  fps: ProjectFps,
  targetRow?: number,
  attachedV1Intervals: TrackTimeInterval[] = []
): TimelineAudioClip[] {
  const target = audioClips.find((a) => a.id === audioId);
  if (!target) return audioClips;
  const dur = audioClipTimelineDuration(target);
  const row = Math.max(
    0,
    Math.min(MAX_FX_TRACK_ROW, Math.floor(targetRow !== undefined ? targetRow : target.trackRow ?? 0))
  );
  const sameRowBlockers: TrackTimeInterval[] = [
    ...attachedV1Intervals.filter((b) => (b.trackRow ?? 0) === row),
    ...audioClips
      .filter((a) => a.kind !== 'original' && a.id !== audioId && (a.trackRow ?? 0) === row)
      .map((a) => ({
        id: a.id,
        start: a.timelineStart,
        end: a.timelineStart + audioClipTimelineDuration(a),
      })),
  ];
  const safeStart = resolveNonOverlappingStart(targetStartSec, dur, sameRowBlockers, fps);
  return audioClips.map((a) =>
    a.id === audioId
      ? {
          ...a,
          timelineStart: safeStart,
          trackRow: row,
        }
      : a
  );
}

export function duplicateAudioClip(
  audioClips: TimelineAudioClip[],
  audioId: string,
  fps: ProjectFps,
  videoClips: TimelineVideoClip[] = []
): {audioClips: TimelineAudioClip[]; newId: string | null} {
  const orig = audioClips.find((a) => a.id === audioId);
  if (!orig) return {audioClips, newId: null};
  const dur = audioClipTimelineDuration(orig);
  const newId = `aud-${nextUidSuffix()}`;
  const desiredStart = snapToFrame(orig.timelineStart + dur + 0.1, fps);
  const prefRow = orig.trackRow ?? 0;
  const row = findAvailableAudioRow(
    audioClips,
    videoClips,
    desiredStart,
    desiredStart + dur,
    prefRow
  );
  const blockers: TrackTimeInterval[] = [
    ...getAttachedV1AudioIntervals(
      videoClips,
      audioClips.filter((a) => a.kind !== 'original')
    ).filter((b) => (b.trackRow ?? 0) === row),
    ...audioClips
      .filter((a) => a.kind !== 'original' && (a.trackRow ?? 0) === row)
      .map((a) => ({
        id: a.id,
        start: a.timelineStart,
        end: a.timelineStart + audioClipTimelineDuration(a),
      })),
  ];
  const safeStart = resolveNonOverlappingStart(desiredStart, dur, blockers, fps);
  const copy: TimelineAudioClip = {
    ...orig,
    id: newId,
    trackRow: row,
    timelineStart: safeStart,
  };
  return {audioClips: [...audioClips, copy], newId};
}

export function trimAudioClipHandle(
  audioClips: TimelineAudioClip[],
  audioId: string,
  side: 'left' | 'right',
  targetTimelineSec: number,
  fps: ProjectFps,
  attachedV1Intervals: TrackTimeInterval[] = []
): TimelineAudioClip[] {
  const minDur = 0.25;
  const target = audioClips.find((a) => a.id === audioId);
  if (!target) return audioClips;
  const row = target.trackRow ?? 0;
  const targetCurDur = Math.max(minDur, audioClipTimelineDuration(target));
  const targetCurEnd = target.timelineStart + targetCurDur;
  const sameRowBlockers: TrackTimeInterval[] = [
    ...attachedV1Intervals.filter((b) => (b.trackRow ?? 0) === row),
    ...audioClips
      .filter((a) => a.kind !== 'original' && a.id !== audioId && (a.trackRow ?? 0) === row)
      .map((a) => ({
        id: a.id,
        start: a.timelineStart,
        end: a.timelineStart + audioClipTimelineDuration(a),
      })),
  ].sort((a, b) => a.start - b.start);

  const prevBlocker = [...sameRowBlockers]
    .reverse()
    .find((b) => b.end <= target.timelineStart + 0.05);
  const nextBlocker = sameRowBlockers.find((b) => b.start >= targetCurEnd - 0.05);

  return audioClips.map((a) => {
    if (a.id !== audioId) return a;
    const rate = Math.min(4, Math.max(0.25, a.playbackRate ?? 1));
    const curDur = Math.max(minDur, audioClipTimelineDuration(a));
    const curEnd = a.timelineStart + curDur;
    if (side === 'left') {
      const minAllowedStart = prevBlocker ? prevBlocker.end : 0;
      const clampedStart = Math.max(
        minAllowedStart,
        Math.min(curEnd - minDur, snapToFrame(targetTimelineSec, fps))
      );
      const deltaTimeline = clampedStart - a.timelineStart;
      const maxSourceStart = Math.max(0, a.sourceEnd - minDur * rate);
      const nextSourceStart = Math.max(
        0,
        Math.min(maxSourceStart, snapToFrame(a.sourceStart + deltaTimeline * rate, fps))
      );
      const actualTimelineDelta = (nextSourceStart - a.sourceStart) / rate;
      return {
        ...a,
        sourceStart: nextSourceStart,
        timelineStart: Math.max(
          minAllowedStart,
          snapToFrame(a.timelineStart + actualTimelineDelta, fps)
        ),
      };
    }
    const maxNeighborEnd = nextBlocker ? nextBlocker.start : Number.MAX_SAFE_INTEGER;
    const maxSourceEnd =
      typeof a.sourceDurationSec === 'number' && a.sourceDurationSec > minDur * rate
        ? a.sourceDurationSec
        : Math.max(a.sourceEnd, a.sourceStart + minDur * rate);
    const maxDurBySource = Math.max(minDur, (maxSourceEnd - a.sourceStart) / rate);
    const maxDurByNeighbor = Math.max(minDur, maxNeighborEnd - a.timelineStart);
    const nextDur = Math.min(
      maxDurBySource,
      maxDurByNeighbor,
      Math.max(minDur, snapToFrame(targetTimelineSec - a.timelineStart, fps))
    );
    return {
      ...a,
      sourceEnd: snapToFrame(a.sourceStart + nextDur * rate, fps),
    };
  });
}

export function splitAudioClipAtPlayhead(
  audioClips: TimelineAudioClip[],
  audioId: string | null,
  playheadSec: number,
  fps: ProjectFps
): {audioClips: TimelineAudioClip[]; secondId: string | null; didSplit: boolean} {
  const minDur = 0.25;
  const snapped = snapToFrame(playheadSec, fps);
  const external = audioClips.filter((a) => a.kind !== 'original');
  const target =
    (audioId ? external.find((a) => a.id === audioId) : null) ||
    external.find((a) => {
      const end = a.timelineStart + audioClipTimelineDuration(a);
      return snapped > a.timelineStart + minDur && snapped < end - minDur;
    });
  if (!target) return {audioClips, secondId: null, didSplit: false};
  const rate = Math.min(4, Math.max(0.25, target.playbackRate ?? 1));
  const dur = audioClipTimelineDuration(target);
  const end = target.timelineStart + dur;
  if (snapped <= target.timelineStart + minDur || snapped >= end - minDur) {
    return {audioClips, secondId: null, didSplit: false};
  }
  const offsetTimeline = snapToFrame(snapped - target.timelineStart, fps);
  const srcSplit = Math.min(
    target.sourceEnd - 0.05,
    Math.max(target.sourceStart + 0.05, snapToFrame(target.sourceStart + offsetTimeline * rate, fps))
  );
  const secondId = `${target.id}-b-${nextUidSuffix()}`;
  const first: TimelineAudioClip = {
    ...target,
    sourceEnd: srcSplit,
    fadeOutSec: 0,
  };
  const second: TimelineAudioClip = {
    ...target,
    id: secondId,
    sourceStart: srcSplit,
    timelineStart: snapped,
    fadeInSec: 0,
  };
  const next: TimelineAudioClip[] = [];
  for (const a of audioClips) {
    if (a.id === target.id) next.push(first, second);
    else next.push(a);
  }
  return {audioClips: next, secondId, didSplit: true};
}

/**
 * Removes detected silent source intervals from the timeline clips and packs
 * the remaining speaking/active segments cleanly (Auto Silence Cut).
 */
export interface RemovedTimelineRange {
  startSec: number;
  endSec: number;
}

/**
 * Maps an old-timeline position to its position after the given timeline
 * ranges were removed (silence cuts + gap packing). Positions inside a
 * removed range clamp to the range's mapped start (the junction point).
 * Used to keep text/audio/PiP clips in sync after Auto Cut Silence.
 */
export function mapTimelineAfterRemovals(
  timelineSec: number,
  ranges: RemovedTimelineRange[]
): number {
  if (!ranges.length) return Math.max(0, timelineSec);
  const sorted = [...ranges]
    .filter((r) => r.endSec > r.startSec)
    .sort((a, b) => a.startSec - b.startSec);
  const merged: RemovedTimelineRange[] = [];
  for (const r of sorted) {
    const last = merged[merged.length - 1];
    if (last && r.startSec <= last.endSec) {
      last.endSec = Math.max(last.endSec, r.endSec);
    } else {
      merged.push({...r});
    }
  }
  let removed = 0;
  for (const r of merged) {
    if (timelineSec <= r.startSec) break;
    removed += Math.min(timelineSec, r.endSec) - r.startSec;
  }
  return Math.max(0, timelineSec - removed);
}

// ─────────────────────────────────────────────────────────────────────────────
// FX TIMELINE CLIP HELPERS (Pack06 — P2)
// ─────────────────────────────────────────────────────────────────────────────

export const MAX_FX_TRACK_ROW = 5;

function findAvailableFxRow(
  fxClips: TimelineFxClip[],
  startSec: number,
  endSec: number,
  preferredRow = 0
): number {
  const startRow = Math.max(0, Math.min(MAX_FX_TRACK_ROW, Math.floor(preferredRow)));
  for (let r = startRow; r <= MAX_FX_TRACK_ROW; r += 1) {
    const overlaps = fxClips.some(
      (f) =>
        (f.trackRow ?? 0) === r &&
        f.timelineStart < endSec - 0.04 &&
        f.timelineStart + f.durationSec > startSec + 0.04
    );
    if (!overlaps) return r;
  }
  return startRow;
}

export function addFxClipToTimeline(
  fxClips: TimelineFxClip[],
  effectId: VideoVisualFxPreset,
  label: string,
  timelineStart: number,
  durationSec: number,
  fps: ProjectFps,
  intensity = 75,
  params?: Record<string, number | string | boolean>
): {fxClips: TimelineFxClip[]; newClip: TimelineFxClip} {
  const safeStart = Math.max(0, snapToFrame(timelineStart, fps));
  const safeDur = Math.max(0.25, snapToFrame(Math.max(0.25, durationSec), fps));
  const row = findAvailableFxRow(fxClips, safeStart, safeStart + safeDur, 0);
  const newClip: TimelineFxClip = {
    id: `fx-${nextUidSuffix()}`,
    effectId,
    label,
    timelineStart: safeStart,
    durationSec: safeDur,
    intensity: Math.max(10, Math.min(100, Math.round(intensity))),
    trackRow: row,
    ...(params ? {params: {...params}} : {}),
  };
  return {
    fxClips: [...fxClips, newClip],
    newClip,
  };
}

export function moveFxClipOnTimeline(
  fxClips: TimelineFxClip[],
  fxId: string,
  targetStartSec: number,
  fps: ProjectFps,
  targetRow?: number
): TimelineFxClip[] {
  const target = fxClips.find((f) => f.id === fxId);
  if (!target) return fxClips;
  const row = Math.max(
    0,
    Math.min(MAX_FX_TRACK_ROW, Math.floor(targetRow !== undefined ? targetRow : target.trackRow ?? 0))
  );
  const sameRowBlockers: TrackTimeInterval[] = fxClips
    .filter((f) => f.id !== fxId && (f.trackRow ?? 0) === row)
    .map((f) => ({id: f.id, start: f.timelineStart, end: f.timelineStart + f.durationSec}));
  const safeStart = resolveNonOverlappingStart(
    Math.max(0, targetStartSec),
    target.durationSec,
    sameRowBlockers,
    fps
  );
  return fxClips.map((f) =>
    f.id === fxId
      ? {
          ...f,
          timelineStart: safeStart,
          trackRow: row,
        }
      : f
  );
}

export function trimFxClipHandle(
  fxClips: TimelineFxClip[],
  fxId: string,
  side: 'left' | 'right',
  targetSec: number,
  maxTimelineDur: number,
  fps: ProjectFps
): TimelineFxClip[] {
  const minDur = Math.max(0.25, framesToSec(6, fps));
  const target = fxClips.find((f) => f.id === fxId);
  if (!target) return fxClips;
  const row = target.trackRow ?? 0;
  const sameRowOthers = fxClips
    .filter((f) => f.id !== fxId && (f.trackRow ?? 0) === row)
    .sort((a, b) => a.timelineStart - b.timelineStart);
  const prevNeighbor = [...sameRowOthers]
    .reverse()
    .find((f) => f.timelineStart + f.durationSec <= target.timelineStart + 0.05);
  const nextNeighbor = sameRowOthers.find(
    (f) => f.timelineStart >= target.timelineStart + target.durationSec - 0.05
  );

  return fxClips.map((f) => {
    if (f.id !== fxId) return f;
    const endSec = f.timelineStart + f.durationSec;
    if (side === 'left') {
      const minAllowedStart = prevNeighbor ? prevNeighbor.timelineStart + prevNeighbor.durationSec : 0;
      const nextStart = Math.max(
        minAllowedStart,
        Math.min(endSec - minDur, snapToFrame(targetSec, fps))
      );
      const nextDur = Math.max(minDur, snapToFrame(endSec - nextStart, fps));
      return {...f, timelineStart: nextStart, durationSec: nextDur};
    }
    const maxAllowedEnd = nextNeighbor
      ? nextNeighbor.timelineStart
      : Math.max(maxTimelineDur, endSec + 5);
    const clampedEnd = Math.min(
      maxAllowedEnd,
      Math.max(f.timelineStart + minDur, snapToFrame(targetSec, fps))
    );
    return {...f, durationSec: Math.max(minDur, snapToFrame(clampedEnd - f.timelineStart, fps))};
  });
}

export function deleteFxClipFromTimeline(
  fxClips: TimelineFxClip[],
  fxId: string
): TimelineFxClip[] {
  return fxClips.filter((f) => f.id !== fxId);
}

export function duplicateFxClipOnTimeline(
  fxClips: TimelineFxClip[],
  fxId: string,
  fps: ProjectFps
): {fxClips: TimelineFxClip[]; newId: string | null} {
  const orig = fxClips.find((f) => f.id === fxId);
  if (!orig) return {fxClips, newId: null};
  const newId = `fx-${nextUidSuffix()}`;
  const desiredStart = snapToFrame(orig.timelineStart + orig.durationSec + 0.1, fps);
  const prefRow = orig.trackRow ?? 0;
  const row = findAvailableFxRow(fxClips, desiredStart, desiredStart + orig.durationSec, prefRow);
  const sameRowBlockers = fxClips
    .filter((f) => (f.trackRow ?? 0) === row)
    .map((f) => ({id: f.id, start: f.timelineStart, end: f.timelineStart + f.durationSec}));
  const safeStart = resolveNonOverlappingStart(desiredStart, orig.durationSec, sameRowBlockers, fps);
  const copy: TimelineFxClip = {
    ...orig,
    id: newId,
    trackRow: row,
    timelineStart: safeStart,
    ...(orig.params ? {params: {...orig.params}} : {}),
  };
  return {fxClips: [...fxClips, copy], newId};
}

export function updateFxClipProps(
  fxClips: TimelineFxClip[],
  fxId: string,
  patch: Partial<Omit<TimelineFxClip, 'id'>>
): TimelineFxClip[] {
  return fxClips.map((f) => {
    if (f.id !== fxId) return f;
    const nextIntensity =
      patch.intensity !== undefined
        ? Math.max(10, Math.min(100, Math.round(patch.intensity)))
        : f.intensity;
    return {
      ...f,
      ...patch,
      intensity: nextIntensity,
      ...(patch.params !== undefined ? {params: {...(f.params ?? {}), ...patch.params}} : {}),
    };
  });
}

/**
 * Returns all FX clips active at `playheadSec`, ordered by track row ascending
 * (so higher rows composite on top of lower rows deterministically).
 */
export function getActiveFxClipsAtTime(
  fxClips: TimelineFxClip[] | undefined,
  playheadSec: number
): TimelineFxClip[] {
  if (!fxClips || fxClips.length === 0) return [];
  const t = Number.isFinite(playheadSec) ? playheadSec : 0;
  return fxClips
    .filter(
      (f) =>
        f.effectId !== 'none' &&
        t >= f.timelineStart - 0.001 &&
        t < f.timelineStart + f.durationSec - 0.001
    )
    .sort((a, b) => (a.trackRow ?? 0) - (b.trackRow ?? 0) || a.timelineStart - b.timelineStart);
}

/**
 * Backward-compatible migration: if an old saved project has a project-global
 * `vfx.visualFx !== 'none'` and no `fxClips` yet, synthesizes one `TimelineFxClip`
 * spanning the entire timeline duration so old projects load identically.
 */
export function migrateLegacyVisualFxToClips(
  project: NleProjectState,
  fallbackDurationSec = 10
): NleProjectState {
  const existing = project.fxClips;
  if (existing && existing.length > 0) return project;
  const legacyFx = project.vfx?.visualFx;
  if (!legacyFx || legacyFx === 'none') {
    return existing ? project : {...project, fxClips: []};
  }
  const totalDur = Math.max(
    0.5,
    computeTotalTimelineDuration(project.videoClips ?? [], fallbackDurationSec)
  );
  const migrated: TimelineFxClip = {
    id: `fx-legacy-${legacyFx}`,
    effectId: legacyFx,
    label: legacyFx.replace(/_/g, ' '),
    timelineStart: 0,
    durationSec: snapToFrame(totalDur, project.fps || 30),
    intensity: Math.max(10, Math.min(100, Math.round(project.vfx.visualFxIntensity ?? 75))),
    trackRow: 0,
  };
  return {
    ...project,
    fxClips: [migrated],
  };
}

/**
 * Shifts and trims FX clips to stay in sync after Auto Cut Silence removes ranges.
 */
export function shiftFxClipsAfterRemovals(
  fxClips: TimelineFxClip[] | undefined,
  ranges: RemovedTimelineRange[],
  fps: ProjectFps
): TimelineFxClip[] {
  if (!fxClips || fxClips.length === 0 || !ranges.length) return fxClips ?? [];
  const minDur = Math.max(0.2, framesToSec(4, fps));
  const next: TimelineFxClip[] = [];
  for (const fx of fxClips) {
    const newStart = snapToFrame(mapTimelineAfterRemovals(fx.timelineStart, ranges), fps);
    const newEnd = snapToFrame(
      mapTimelineAfterRemovals(fx.timelineStart + fx.durationSec, ranges),
      fps
    );
    const newDur = newEnd - newStart;
    if (newDur >= minDur) {
      next.push({
        ...fx,
        timelineStart: newStart,
        durationSec: snapToFrame(newDur, fps),
      });
    }
  }
  return next;
}

export function autoCutSilenceIntervals(
  videoClips: TimelineVideoClip[],
  silences: Array<{startSec: number; endSec: number}>,
  fps: ProjectFps
): {
  clips: TimelineVideoClip[];
  removedCount: number;
  removedSec: number;
  removedTimelineRanges: RemovedTimelineRange[];
} {
  const emptyRanges: RemovedTimelineRange[] = [];
  if (!videoClips.length || !silences.length) {
    return {clips: videoClips, removedCount: 0, removedSec: 0, removedTimelineRanges: emptyRanges};
  }

  const sortedSilences = [...silences]
    .filter((s) => s.endSec - s.startSec >= 0.35)
    .sort((a, b) => a.startSec - b.startSec);
  if (sortedSilences.length === 0) {
    return {clips: videoClips, removedCount: 0, removedSec: 0, removedTimelineRanges: emptyRanges};
  }

  const result: TimelineVideoClip[] = [];
  let removedCount = 0;
  let removedSec = 0;
  const removedTimelineRanges: RemovedTimelineRange[] = [];

  const mainClips = videoClips
    .filter((c) => !isClipPipOverlay(c))
    .sort((a, b) => a.timelineStart - b.timelineStart || getClipTrackIndex(a) - getClipTrackIndex(b));
  const pipClips = videoClips.filter((c) => isClipPipOverlay(c));

  // Packing (below) also removes inter-clip gaps, so record those as removed
  // ranges too; text/audio/PiP shifted through this map stay in sync.
  let gapCursor = 0;
  for (const clip of mainClips) {
    if (clip.timelineStart > gapCursor + 0.001) {
      removedTimelineRanges.push({startSec: gapCursor, endSec: clip.timelineStart});
    }
    gapCursor = Math.max(gapCursor, clipTimelineEnd(clip));
  }

  for (const clip of mainClips) {
    if (getClipMediaId(clip) !== PRIMARY_MEDIA_ID || clip.isFreezeFrame) {
      result.push(clip);
      continue;
    }
    let segStart = clip.sourceStart;
    const clipEnd = clip.sourceEnd;
    const totalTl = clipTimelineDuration(clip);
    const clipPieces: TimelineVideoClip[] = [];
    let pieceIdx = 0;

    // Timeline-local interval [start,end] covered by a source sub-range.
    const pieceTlInterval = (srcA: number, srcB: number): [number, number] => {
      const a = sourceOffsetToTimelineOffset(clip, srcA - clip.sourceStart);
      const b = sourceOffsetToTimelineOffset(clip, srcB - clip.sourceStart);
      return clip.reversed ? [totalTl - b, totalTl - a] : [a, b];
    };
    const pieceKfs = (srcA: number, srcB: number): ClipKeyframe[] => {
      const [tlA, tlB] = pieceTlInterval(srcA, srcB);
      const first = rebaseKeyframesForSplit(clip.keyframes ?? [], tlB, fps).first;
      return rebaseKeyframesForSplit(first, tlA, fps).second;
    };

    for (const sil of sortedSilences) {
      const ovStart = Math.max(segStart, sil.startSec + 0.08);
      const ovEnd = Math.min(clipEnd, sil.endSec - 0.08);
      if (ovEnd - ovStart < 0.25) continue;

      if (ovStart - segStart >= 0.2) {
        clipPieces.push({
          ...clip,
          id: pieceIdx === 0 ? clip.id : `${clip.id}-sc${pieceIdx}`,
          sourceStart: snapToFrame(segStart, fps),
          sourceEnd: snapToFrame(ovStart, fps),
          keyframes: pieceKfs(segStart, ovStart),
        });
        pieceIdx++;
      }
      const [remTlStart, remTlEnd] = pieceTlInterval(ovStart, ovEnd);
      removedTimelineRanges.push({
        startSec: clip.timelineStart + remTlStart,
        endSec: clip.timelineStart + remTlEnd,
      });
      removedCount++;
      removedSec += remTlEnd - remTlStart;
      segStart = ovEnd;
    }

    if (clipEnd - segStart >= 0.2) {
      clipPieces.push({
        ...clip,
        id: pieceIdx === 0 ? clip.id : `${clip.id}-sc${pieceIdx}`,
        sourceStart: snapToFrame(segStart, fps),
        sourceEnd: snapToFrame(clipEnd, fps),
        keyframes: pieceKfs(segStart, clipEnd),
      });
    }

    if (clip.reversed && clipPieces.length > 1) {
      clipPieces.reverse();
    }
    result.push(...clipPieces);
  }

  if (result.length === 0 || removedCount === 0) {
    return {clips: videoClips, removedCount: 0, removedSec: 0, removedTimelineRanges: emptyRanges};
  }

  let cursor = 0;
  const packedMain = result.map((c) => {
    const start = snapToFrame(cursor, fps);
    cursor = start + clipTimelineDuration(c);
    return {
      ...c,
      timelineStart: start,
    };
  });

  const shiftedPips = pipClips.map((c) => ({
    ...c,
    timelineStart: snapToFrame(
      mapTimelineAfterRemovals(c.timelineStart, removedTimelineRanges),
      fps
    ),
  }));

  return {
    clips: relabelTrackClips([...packedMain, ...shiftedPips]),
    removedCount,
    removedSec: Number(removedSec.toFixed(2)),
    removedTimelineRanges,
  };
}

export function parseSrtSubtitles(srtContent: string): TimelineTextClip[] {
  const normalized = srtContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = normalized.split(/\n\s*\n/);
  const results: TimelineTextClip[] = [];

  const parseTime = (tStr: string): number => {
    const m = tStr.trim().match(/(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/);
    if (!m) return 0;
    const h = Number(m[1]) || 0;
    const min = Number(m[2]) || 0;
    const sec = Number(m[3]) || 0;
    const ms = Number(m[4].padEnd(3, '0')) || 0;
    return Number((h * 3600 + min * 60 + sec + ms / 1000).toFixed(3));
  };

  blocks.forEach((blk, idx) => {
    const lines = blk
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) return;
    const timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx === -1) return;
    const [startRaw, endRaw] = lines[timeLineIdx].split('-->');
    const startSec = parseTime(startRaw);
    const endSec = parseTime(endRaw);
    const dur = Math.max(0.4, Number((endSec - startSec).toFixed(3)));
    const textBody = lines
      .slice(timeLineIdx + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .trim();
    if (!textBody) return;

    const assignedRow = findAvailableTextRow(results, startSec, startSec + dur, 0);
    results.push({
      id: `srt-${idx + 1}-${nextUidSuffix()}`,
      text: textBody,
      trackRow: assignedRow,
      timelineStart: startSec,
      durationSec: dur,
      fontFamily: 'Inter, system-ui, sans-serif',
      fontSize: 'md',
      textColor: '#FFFFFF',
      bgEnabled: true,
      bgColor: 'rgba(16,17,20,0.75)',
      strokeColor: '#000000',
      strokeWidth: 1,
      shadowEnabled: true,
      align: 'center',
      posY: 'bottom',
      animation: 'fade',
    });
  });

  return results;
}

export function estimateOutputFileSizeBytes(
  totalDurationSec: number,
  exportSettings: ExportProjectSettings,
  sourceWidth: number,
  sourceHeight: number
): number {
  const dur = Math.max(0.5, totalDurationSec);
  const fps = Math.max(1, Number(exportSettings.fps) || 30);

  // The export pipeline encodes with libx264 `-preset ultrafast -crf N`
  // (see ffmpegOps). Ultrafast spends far more bits than the `medium` preset
  // that fixed per-resolution tables usually assume, so estimate from the
  // actual pixel throughput instead of a short-edge lookup. This also makes
  // portrait 9:16 clips (e.g. 1080x1920) estimate correctly.
  const resCap =
    exportSettings.resolution === '2160'
      ? 2160
      : exportSettings.resolution === '1440'
        ? 1440
        : exportSettings.resolution === '1080'
          ? 1080
          : exportSettings.resolution === '720'
            ? 720
            : exportSettings.resolution === '480'
              ? 480
              : Math.min(sourceWidth || 1080, sourceHeight || 1080);
  const rawW = Math.max(1, sourceWidth || 1080);
  const rawH = Math.max(1, sourceHeight || 1920);
  const shortEdge = Math.min(rawW, rawH);
  const scale = resCap > 0 && shortEdge > resCap ? resCap / shortEdge : 1;
  const width = Math.max(2, Math.round((rawW * scale) / 2) * 2);
  const height = Math.max(2, Math.round((rawH * scale) / 2) * 2);

  // Bits per pixel per frame measured from real ultrafast CRF 23 output.
  const bitsPerPixel =
    exportSettings.qualityCrf === '18' ? 0.30 : exportSettings.qualityCrf === '28' ? 0.11 : 0.20;
  const codecFactor = exportSettings.codec === 'h265' ? 0.72 : 1.0;

  const videoBitsPerSec = width * height * fps * bitsPerPixel * codecFactor;
  const audioKbps = Number(exportSettings.audioBitrate.replace('k', '')) || 192;
  const totalBytes = ((videoBitsPerSec + audioKbps * 1000) / 8) * dur;
  return Math.max(32_000, Math.round(totalBytes));
}

const STORAGE_KEY_PROJECTS = 'morph_nle_saved_projects_v1';

export interface SavedNleProjectSummary {
  projectId: string;
  projectName: string;
  updatedAt: number;
  durationSec: number;
  clipCount: number;
  state: NleProjectState;
}

export function loadSavedNleProjects(): SavedNleProjectSummary[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PROJECTS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveNleProjectToStorage(project: NleProjectState): SavedNleProjectSummary[] {
  const existing = loadSavedNleProjects();
  const dur = computeTotalTimelineDuration(project.videoClips, 10);
  const summary: SavedNleProjectSummary = {
    projectId: project.projectId,
    projectName: project.projectName,
    updatedAt: Date.now(),
    durationSec: dur,
    clipCount: project.videoClips.length,
    state: {...project, updatedAt: Date.now()},
  };
  const filtered = existing.filter((p) => p.projectId !== project.projectId);
  const updated = [summary, ...filtered].slice(0, 15);
  try {
    localStorage.setItem(STORAGE_KEY_PROJECTS, JSON.stringify(updated));
  } catch {
    // Ignore localStorage quota warnings
  }
  return updated;
}

export function duplicateSavedNleProject(projectId: string): SavedNleProjectSummary[] {
  const existing = loadSavedNleProjects();
  const target = existing.find((p) => p.projectId === projectId);
  if (!target) return existing;
  const copyId = `proj-${Date.now()}`;
  const copyName = `${target.projectName} (Kopya)`;
  const copySummary: SavedNleProjectSummary = {
    ...target,
    projectId: copyId,
    projectName: copyName,
    updatedAt: Date.now(),
    state: {
      ...target.state,
      projectId: copyId,
      projectName: copyName,
      updatedAt: Date.now(),
    },
  };
  const updated = [copySummary, ...existing].slice(0, 15);
  try {
    localStorage.setItem(STORAGE_KEY_PROJECTS, JSON.stringify(updated));
  } catch {
    // Ignore
  }
  return updated;
}

export function deleteSavedNleProject(projectId: string): SavedNleProjectSummary[] {
  const existing = loadSavedNleProjects();
  const updated = existing.filter((p) => p.projectId !== projectId);
  try {
    localStorage.setItem(STORAGE_KEY_PROJECTS, JSON.stringify(updated));
  } catch {
    // Ignore
  }
  return updated;
}

// =============================================================================
// [Roadmap Stage 2 #1-#7 & Stage 3B/4] Pro NLE Helpers
// =============================================================================

/**
 * Evaluates an audio clip's volume envelope keyframes at a clip-local timestamp.
 */
export function interpolateAudioVolume(
  keyframes: AudioVolumeKeyframe[] | undefined,
  localTimeSec: number,
  baseVolume: number
): number {
  if (!Array.isArray(keyframes) || keyframes.length === 0) {
    return baseVolume;
  }
  const sorted = [...keyframes].sort((a, b) => a.timeOffsetSec - b.timeOffsetSec);
  const t = Math.max(0, localTimeSec);
  if (sorted.length === 1 || t <= sorted[0].timeOffsetSec) {
    return sorted[0].volume;
  }
  const last = sorted[sorted.length - 1];
  if (t >= last.timeOffsetSec) {
    return last.volume;
  }
  for (let i = 0; i < sorted.length - 1; i += 1) {
    const k0 = sorted[i];
    const k1 = sorted[i + 1];
    if (t >= k0.timeOffsetSec && t <= k1.timeOffsetSec) {
      const span = Math.max(0.0001, k1.timeOffsetSec - k0.timeOffsetSec);
      const frac = (t - k0.timeOffsetSec) / span;
      return Math.round(k0.volume + (k1.volume - k0.volume) * frac);
    }
  }
  return last.volume;
}

/**
 * [Roadmap Stage 2 #1] Resolves effective color grading for a clip at `playheadSec`,
 * layering global project grading -> active Adjustment Layer clips -> clip-level overrides.
 */
export function resolveEffectiveClipColor(
  project: NleProjectState,
  clip: TimelineVideoClip | undefined,
  playheadSec: number
): {grading: ColorGradingSettings; filter: ColorFilterPreset; customCubeLutText?: string} {
  const base: ColorGradingSettings = {...project.colorGrading};
  let filter: ColorFilterPreset = project.colorFilter;
  let customCubeLutText = project.customCubeLutText;

  const mergePartial = (
    target: ColorGradingSettings,
    patch: Partial<ColorGradingSettings> | undefined
  ) => {
    if (!patch) return;
    const keys: Array<keyof ColorGradingSettings> = [
      'brightness',
      'contrast',
      'saturation',
      'exposure',
      'temperature',
      'tint',
      'highlights',
      'shadows',
      'sharpness',
      'vignette',
      'lift',
      'gamma',
      'gain',
      'hslHueShift',
      'hslSatBoost',
      'hslLumShift',
      'curveShadow',
      'curveMid',
      'curveHighlight',
    ];
    for (const k of keys) {
      const v = patch[k];
      if (typeof v === 'number' && Number.isFinite(v) && v !== 0) {
        const cur = typeof target[k] === 'number' ? (target[k] as number) : 0;
        target[k] = cur + v;
      }
    }
  };

  // Apply clip-level overrides first
  if (clip && !clip.isAdjustmentLayer) {
    if (clip.colorFilter && clip.colorFilter !== 'orig') {
      filter = clip.colorFilter;
    }
    if (clip.colorGrading) {
      mergePartial(base, clip.colorGrading);
    }
    if (clip.customCubeLutText) {
      customCubeLutText = clip.customCubeLutText;
    }
  }

  // Layer any active Adjustment Layer clip at current playhead (sorted bottom->top trackIndex)
  const activeAdj = project.videoClips
    .filter(
      (c) =>
        Boolean(c.isAdjustmentLayer) &&
        playheadSec >= c.timelineStart - 0.002 &&
        playheadSec <= clipTimelineEnd(c) + 0.002
    )
    .sort((a, b) => getClipTrackIndex(a) - getClipTrackIndex(b));

  for (const adj of activeAdj) {
    if (adj.colorFilter && adj.colorFilter !== 'orig') {
      filter = adj.colorFilter;
    }
    if (adj.colorGrading) {
      mergePartial(base, adj.colorGrading);
    }
    if (adj.customCubeLutText) {
      customCubeLutText = adj.customCubeLutText;
    }
  }

  return {grading: base, filter, customCubeLutText};
}

/**
 * [Roadmap Stage 2 #1] Creates an Adjustment Layer clip that applies color/LUT/VFX
 * to all underlying tracks across its timeline span.
 */
export function createAdjustmentLayerClip(
  timelineStart: number,
  durationSec: number,
  trackIndex = 1,
  label = 'Ayar Katmanı'
): TimelineVideoClip {
  const safeDur = Math.max(0.5, Number(durationSec.toFixed(3)));
  return {
    id: `adj-${nextUidSuffix()}`,
    label,
    mediaId: PRIMARY_MEDIA_ID,
    trackIndex: Math.max(1, Math.min(4, Math.floor(trackIndex))),
    layerMode: 'video',
    isAdjustmentLayer: true,
    sourceStart: 0,
    sourceEnd: safeDur,
    timelineStart: Math.max(0, Number(timelineStart.toFixed(4))),
    speed: 1,
    reversed: false,
    isFreezeFrame: false,
    volume: 0,
    muted: true,
    audioDetached: true,
    fadeInSec: 0,
    fadeOutSec: 0,
    opacity: 100,
    transitionIn: 'none',
    transitionDurationSec: 0.3,
    keyframes: [],
    colorFilter: 'orig',
    colorGrading: {
      brightness: 0,
      contrast: 10,
      saturation: 12,
      exposure: 0,
      temperature: 0,
      tint: 0,
      highlights: 0,
      shadows: 0,
      sharpness: 0,
      vignette: 0,
    },
  };
}

/**
 * [Roadmap Stage 3B] Slip Trim: shifts a clip's in/out window inside its source media
 * while keeping `timelineStart` and timeline duration completely unchanged.
 */
export function slipVideoClipSource(
  clips: TimelineVideoClip[],
  clipId: string,
  deltaSec: number,
  maxSourceDurSec: number,
  fps: ProjectFps
): TimelineVideoClip[] {
  return clips.map((c) => {
    if (c.id !== clipId || c.isFreezeFrame || c.isAdjustmentLayer) return c;
    const len = Math.max(0.05, c.sourceEnd - c.sourceStart);
    const maxStart = Math.max(0, maxSourceDurSec - len);
    const nextStart = snapToFrame(
      Math.max(0, Math.min(maxStart, c.sourceStart + deltaSec)),
      fps
    );
    const nextEnd = snapToFrame(nextStart + len, fps);
    return {
      ...c,
      sourceStart: nextStart,
      sourceEnd: nextEnd,
      lockedSourceStart: undefined,
      lockedSourceEnd: undefined,
    };
  });
}

/**
 * [Roadmap Stage 2 #4 & Stage 3B] Batch splits video clips at an array of timeline timestamps
 * (used for Split-at-Beats, Scene Detection, and Black-Frame Auto-Split).
 */
export function splitVideoClipsAtTimestamps(
  clips: TimelineVideoClip[],
  timestampsSec: number[],
  fps: ProjectFps,
  targetTrackIndex?: number
): {clips: TimelineVideoClip[]; splitCount: number} {
  const uniqueTimes = Array.from(
    new Set(
      timestampsSec
        .filter((t) => Number.isFinite(t) && t > 0.1)
        .map((t) => snapToFrame(t, fps))
    )
  ).sort((a, b) => a - b);

  let current = [...clips];
  let splitCount = 0;

  for (const ts of uniqueTimes) {
    const candidate = current.find((c) => {
      if (targetTrackIndex !== undefined && getClipTrackIndex(c) !== targetTrackIndex) {
        return false;
      }
      const end = clipTimelineEnd(c);
      return ts > c.timelineStart + 0.18 && ts < end - 0.18;
    });
    if (!candidate) continue;
    const res = splitVideoClipAtPlayhead(current, candidate.id, ts, fps);
    if (res.didSplit) {
      current = res.clips;
      splitCount += 1;
    }
  }

  return {clips: current, splitCount};
}

/**
 * [Roadmap Stage 2 #4] Formats timeline markers as YouTube Chapters (`00:00 Intro`).
 */
export function formatYouTubeChapters(
  markers: TimelineMarker[],
  defaultIntroLabel = 'Giriş'
): string {
  const sorted = [...markers]
    .filter((m) => Number.isFinite(m.timeSec) && m.timeSec >= 0)
    .sort((a, b) => a.timeSec - b.timeSec);
  if (sorted.length === 0) return '';

  const formatTs = (sec: number): string => {
    const total = Math.max(0, Math.floor(sec));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  };

  const lines: string[] = [];
  if (sorted[0].timeSec >= 1) {
    lines.push(`00:00 ${defaultIntroLabel}`);
  }
  for (const m of sorted) {
    lines.push(`${formatTs(m.timeSec)} ${(m.label || 'Bölüm').trim()}`);
  }
  return lines.join('\n');
}

/**
 * [Roadmap Stage 4] Exports timeline edits as a standard CMX 3600 EDL file
 * compatible with DaVinci Resolve, Premiere Pro, Shotcut, and Kdenlive.
 */
export function exportProjectToEdl(project: NleProjectState): string {
  const fps = Math.max(1, Math.round(project.fps || 30));
  const tc = (sec: number): string => {
    const totalFrames = Math.max(0, Math.round(sec * fps));
    const ff = totalFrames % fps;
    const totalSec = Math.floor(totalFrames / fps);
    const ss = totalSec % 60;
    const mm = Math.floor(totalSec / 60) % 60;
    const hh = Math.floor(totalSec / 3600);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${p(hh)}:${p(mm)}:${p(ss)}:${p(ff)}`;
  };

  const lines: string[] = [
    `TITLE: ${(project.projectName || 'MORPH_PROJECT').toUpperCase()}`,
    'FCM: NON-DROP FRAME',
    '',
  ];

  const mainClips = [...project.videoClips]
    .filter((c) => !c.isAdjustmentLayer)
    .sort((a, b) => a.timelineStart - b.timelineStart);

  mainClips.forEach((clip, idx) => {
    const num = String(idx + 1).padStart(3, '0');
    const reel = (clip.mediaId || 'AX').replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase() || 'AX';
    const trackCode = clip.muted ? 'V   ' : 'AA/V';
    const srcIn = tc(clip.sourceStart);
    const srcOut = tc(clip.sourceEnd);
    const recIn = tc(clip.timelineStart);
    const recOut = tc(clipTimelineEnd(clip));
    lines.push(`${num}  ${reel.padEnd(8, ' ')} ${trackCode}  C        ${srcIn} ${srcOut} ${recIn} ${recOut}`);
    lines.push(`* FROM CLIP NAME: ${clip.label || `Clip_${idx + 1}`}`);
    if (Math.abs((clip.speed || 1) - 1) > 0.01) {
      lines.push(`M2   ${reel.padEnd(8, ' ')} ${(fps * clip.speed).toFixed(1)} ${srcIn}`);
    }
    lines.push('');
  });

  if (project.markers && project.markers.length > 0) {
    project.markers.forEach((m, idx) => {
      const num = String(mainClips.length + idx + 1).padStart(3, '0');
      lines.push(`* LOC: ${tc(m.timeSec)} ${m.color || 'CYAN'} ${m.label} (${num})`);
    });
  }

  return lines.join('\n');
}

/**
 * [Roadmap Stage 4] Exports timeline state as OpenTimelineIO (OTIO v0.16) JSON
 * for interoperability with OpenCut, Kdenlive, Resolve, and Shotcut.
 */
export function exportProjectToOtioJson(project: NleProjectState): string {
  const rate = Math.max(1, project.fps || 30);
  const rt = (sec: number) => ({
    OTIO_SCHEMA: 'RationalTime.1',
    rate,
    value: Math.round(Math.max(0, sec) * rate),
  });
  const trRange = (startSec: number, durSec: number) => ({
    OTIO_SCHEMA: 'TimeRange.1',
    start_time: rt(startSec),
    duration: rt(Math.max(0.04, durSec)),
  });

  const videoTrackItems = [...project.videoClips]
    .filter((c) => !c.isAdjustmentLayer)
    .sort((a, b) => a.timelineStart - b.timelineStart)
    .map((clip) => ({
      OTIO_SCHEMA: 'Clip.2',
      name: clip.label,
      metadata: {
        morph: {
          trackIndex: getClipTrackIndex(clip),
          speed: clip.speed,
          opacity: clip.opacity,
          blendMode: clip.blendMode || 'normal',
          layerMode: clip.layerMode || 'video',
        },
      },
      source_range: trRange(clip.sourceStart, clipSourceDuration(clip)),
      media_reference: {
        OTIO_SCHEMA: 'ExternalReference.1',
        target_url: clip.mediaId || project.sourceFileName || 'source.mp4',
      },
      effects: clip.speed !== 1 ? [{OTIO_SCHEMA: 'LinearTimeWarp.1', time_scalar: clip.speed}] : [],
    }));

  const audioTrackItems = [...project.audioClips]
    .filter((a) => a.kind !== 'original')
    .sort((a, b) => a.timelineStart - b.timelineStart)
    .map((clip) => ({
      OTIO_SCHEMA: 'Clip.2',
      name: clip.label,
      source_range: trRange(clip.sourceStart, Math.max(0.1, clip.sourceEnd - clip.sourceStart)),
      media_reference: {
        OTIO_SCHEMA: 'ExternalReference.1',
        target_url: clip.label,
      },
    }));

  const otio = {
    OTIO_SCHEMA: 'Timeline.1',
    name: project.projectName || 'Morph Project',
    global_start_time: rt(0),
    metadata: {
      morphVersion: '1.4.9-beta.17',
      aspectRatio: project.aspectRatio,
      fps: rate,
    },
    tracks: {
      OTIO_SCHEMA: 'Stack.1',
      name: 'tracks',
      markers: (project.markers || []).map((m) => ({
        OTIO_SCHEMA: 'Marker.2',
        name: m.label,
        color: m.color || 'CYAN',
        marked_range: trRange(m.timeSec, 0.04),
      })),
      children: [
        {
          OTIO_SCHEMA: 'Track.1',
          name: 'V1',
          kind: 'Video',
          children: videoTrackItems,
        },
        {
          OTIO_SCHEMA: 'Track.1',
          name: 'A1',
          kind: 'Audio',
          children: audioTrackItems,
        },
      ],
    },
  };

  return JSON.stringify(otio, null, 2);
}

export type MotionTrackTargetPriority = 'pip_first' | 'shape_first';

export interface MotionTrackTargetResolution {
  kind: 'text' | 'pip' | 'shape';
  id: string;
  labelTr: string;
  labelEn: string;
}

/**
 * Single source of truth for resolving which timeline layer receives motion tracking.
 * Used by both targetLayerLabel and onApplyMotionTrackToLayer so displayed target
 * and applied target never diverge.
 */
export function resolveMotionTrackTargetLayer(params: {
  selectedLayerType: string | null | undefined;
  selectedTextId: string | null | undefined;
  selectedClipId: string | null | undefined;
  selectedShapeId: string | null | undefined;
  textClips: Array<{id: string; text: string}>;
  videoClips: Array<{id: string; label?: string; isPip: boolean}>;
  shapeClips: Array<{id: string; label: string}>;
  priority?: MotionTrackTargetPriority;
}): MotionTrackTargetResolution | null {
  const {
    selectedLayerType,
    selectedTextId,
    selectedClipId,
    selectedShapeId,
    textClips,
    videoClips,
    shapeClips,
    priority = 'pip_first',
  } = params;

  if (selectedLayerType === 'text' && selectedTextId) {
    const tClip = textClips.find((t) => t.id === selectedTextId);
    if (tClip) {
      const snippet = (tClip.text || '').slice(0, 16);
      return {
        kind: 'text',
        id: tClip.id,
        labelTr: `Metin: ${snippet}`,
        labelEn: `Text: ${snippet}`,
      };
    }
  }

  const resolvePip = (): MotionTrackTargetResolution | null => {
    if (!selectedClipId) return null;
    const pip = videoClips.find((c) => c.id === selectedClipId && c.isPip);
    if (!pip) return null;
    const pipLabel = pip.label ? pip.label.slice(0, 16) : pip.id.slice(0, 12);
    return {
      kind: 'pip',
      id: pip.id,
      labelTr: `PiP: ${pipLabel}`,
      labelEn: `PiP: ${pipLabel}`,
    };
  };

  const resolveShape = (): MotionTrackTargetResolution | null => {
    if (!selectedShapeId) return null;
    const sClip = shapeClips.find((s) => s.id === selectedShapeId);
    if (!sClip) return null;
    return {
      kind: 'shape',
      id: sClip.id,
      labelTr: `Şekil: ${sClip.label}`,
      labelEn: `Shape: ${sClip.label}`,
    };
  };

  if (priority === 'shape_first') {
    if (selectedLayerType === 'video') {
      return resolveShape() ?? resolvePip();
    }
    return resolveShape() ?? resolvePip();
  }

  // Default ('pip_first'): respect active video PiP selection before shape, and still allow PiP fallback if no shape
  if (selectedLayerType === 'video') {
    return resolvePip() ?? resolveShape();
  }
  return resolveShape() ?? resolvePip();
}

