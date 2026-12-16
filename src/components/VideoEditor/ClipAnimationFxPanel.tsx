import React, {useMemo, useState} from 'react';
import {
  Activity,
  AlignJustify,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  Ban,
  Box,
  Check,
  ChevronDown,
  ChevronUp,
  Columns2,
  Droplets,
  Gauge,
  HeartPulse,
  Keyboard,
  Layers,
  PanelLeftOpen,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  Sparkles,
  Star,
  StretchHorizontal,
  Sun,
  Trash2,
  Type,
  Wand2,
  Waves,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  ClipAnimComboPreset,
  ClipAnimInPreset,
  ClipAnimOutPreset,
  TextAnimInPreset,
  TextAnimLoopPreset,
  TextAnimOutPreset,
  TimelineFxClip,
  TimelineTextClip,
  TimelineVideoClip,
  VideoVisualFxPreset,
  clipTimelineDuration,
} from '../../engine/videoTimelineEngine';
import {
  CLIP_ANIM_COMBO_PRESETS,
  CLIP_ANIM_IN_PRESETS,
  CLIP_ANIM_OUT_PRESETS,
  VISUAL_FX_CATEGORIES,
  VISUAL_FX_PRESETS,
  VisualFxCategory,
  VisualFxPresetMeta,
} from '../../engine/previewEngine';
import {
  TEXT_ANIM_IN_PRESETS,
  TEXT_ANIM_LOOP_PRESETS,
  TEXT_ANIM_OUT_PRESETS,
} from '../../engine/textAnimationEngine';
import type {StyleFxCardDragPayload} from './StyleFxMiniTimeline';

export type FxPanelSection = 'animation' | 'effects' | 'speed' | 'text_animation';
export type FxInsertDurationMode = 'clip' | '3s' | '5s' | 'all';

export interface ClipAnimationFxPanelProps {
  isTr: boolean;
  section: FxPanelSection;
  selectedClip: TimelineVideoClip | null;
  selectedTextClip?: TimelineTextClip | null;
  previewThumbSrc: string;
  activeVisualFx: VideoVisualFxPreset;
  visualFxIntensity: number;
  fxClipCount?: number;
  fxClips?: TimelineFxClip[];
  selectedFxClipId?: string | null;
  replacingFxClipLabel?: string | null;
  expFxStickySlider?: boolean;
  expFxFavRecent?: boolean;
  expFxApplyAllClips?: boolean;
  expFxDragToTimeline?: boolean;
  canApplyAnimToAll?: boolean;
  onApplyAnimToAllClips?: () => void;
  onStartCardDrag?: (payload: StyleFxCardDragPayload, clientX: number, clientY: number) => void;
  onUpdateClipAnim: (
    patch: Partial<
      Pick<
        TimelineVideoClip,
        | 'animIn'
        | 'animInDurationSec'
        | 'animOut'
        | 'animOutDurationSec'
        | 'animCombo'
        | 'animComboIntensity'
      >
    >
  ) => void;
  onPreviewClipAnimation: (mode: 'in' | 'out' | 'combo') => void;
  onUpdateTextAnim?: (
    patch: Partial<
      Pick<
        TimelineTextClip,
        | 'animation'
        | 'animInDurationSec'
        | 'animOut'
        | 'animOutDurationSec'
        | 'loopAnimation'
        | 'loopAnimationSpeed'
      >
    >
  ) => void;
  onPreviewTextAnimation?: (mode: 'in' | 'out' | 'loop') => void;
  onSelectVisualFx: (fx: VideoVisualFxPreset, insertMode?: FxInsertDurationMode) => void;
  onAddFxClip?: (fx: VideoVisualFxPreset) => void;
  onAddFxClipWithDuration?: (fx: VideoVisualFxPreset, mode: FxInsertDurationMode) => void;
  onSelectFxClip?: (id: string) => void;
  onDeleteFxClip?: (id: string) => void;
  onClearAllFx?: () => void;
  onCancelReplaceFx?: () => void;
  onChangeVisualFxIntensity: (intensity: number) => void;
  onChangeFxClipIntensity?: (fxId: string, intensity: number) => void;
}

const FX_FAV_STORAGE_KEY = 'morph_fx_favorites_v1';
const FX_RECENT_STORAGE_KEY = 'morph_fx_recents_v1';
const ANIM_FAV_STORAGE_KEY = 'morph_anim_favorites_v1';
const ANIM_RECENT_STORAGE_KEY = 'morph_anim_recents_v1';

function readStoredStringList(key: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeStoredStringList(key: string, items: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Ignore storage quota restrictions
  }
}

type AnimFilterGroup =
  | 'all'
  | 'slide'
  | 'zoom'
  | 'spin'
  | 'bounce'
  | '3d_split'
  | 'shake'
  | 'fade_wipe';

type MotionFamily =
  | 'none'
  | 'fade'
  | 'zoom_in'
  | 'zoom_out'
  | 'slide_left'
  | 'slide_right'
  | 'slide_up'
  | 'slide_down'
  | 'spin'
  | 'roll'
  | 'bounce'
  | 'elastic'
  | 'flip_3d'
  | 'wipe'
  | 'blind'
  | 'split'
  | 'shake'
  | 'glitch'
  | 'wave'
  | 'swing'
  | 'pulse'
  | 'flash'
  | 'blur'
  | 'typewriter';

const CLIP_ANIM_FILTER_CHIPS: {id: AnimFilterGroup; labelTr: string; labelEn: string}[] = [
  {id: 'all', labelTr: 'Tümü', labelEn: 'All'},
  {id: 'slide', labelTr: 'Kaydır', labelEn: 'Slide'},
  {id: 'zoom', labelTr: 'Yakınlaş', labelEn: 'Zoom'},
  {id: 'spin', labelTr: 'Dön', labelEn: 'Spin'},
  {id: 'bounce', labelTr: 'Sekme', labelEn: 'Bounce'},
  {id: '3d_split', labelTr: '3D/Böl', labelEn: '3D/Split'},
  {id: 'shake', labelTr: 'Sallan', labelEn: 'Shake'},
  {id: 'fade_wipe', labelTr: 'Sil/Sol', labelEn: 'Fade/Wipe'},
];

const TEXT_ANIM_FILTER_CHIPS: {id: AnimFilterGroup; labelTr: string; labelEn: string}[] = [
  {id: 'all', labelTr: 'Tümü', labelEn: 'All'},
  {id: 'fade_wipe', labelTr: 'Belir/Yaz', labelEn: 'Fade/Type'},
  {id: 'slide', labelTr: 'Kaydır', labelEn: 'Slide'},
  {id: 'zoom', labelTr: 'Büyü/Pop', labelEn: 'Pop/Zoom'},
  {id: 'bounce', labelTr: 'Sekme', labelEn: 'Bounce'},
  {id: 'spin', labelTr: 'Dön/3D', labelEn: 'Spin/3D'},
  {id: 'shake', labelTr: 'Sallan', labelEn: 'Shake'},
];

const FX_INSERT_MODES: {id: FxInsertDurationMode; labelTr: string; labelEn: string}[] = [
  {id: 'clip', labelTr: 'Seçili Klip', labelEn: 'Selected Clip'},
  {id: '3s', labelTr: '3 sn', labelEn: '3s'},
  {id: '5s', labelTr: '5 sn', labelEn: '5s'},
  {id: 'all', labelTr: 'Tüm Video', labelEn: 'Full Video'},
];

const VISUAL_FX_META_LOOKUP = new Map<VideoVisualFxPreset, VisualFxPresetMeta>(
  VISUAL_FX_PRESETS.map((m) => [m.id, m])
);

function classifyMotionFamily(id: string): MotionFamily {
  if (id === 'none') return 'none';
  if (id.includes('typewriter') || id.includes('karaoke') || id.includes('ink_print')) {
    return 'typewriter';
  }
  if (id.includes('glitch') || id.includes('error')) return 'glitch';
  if (id.includes('blind')) return 'blind';
  if (
    id.includes('split') ||
    id.includes('puzzle') ||
    id.includes('checker') ||
    id.includes('sliding_door') ||
    id.includes('sandwich') ||
    id.includes('center_open') ||
    id.includes('center_close') ||
    id.includes('open') ||
    id.includes('close_side')
  ) {
    return 'split';
  }
  if (
    id.includes('flip') ||
    id.includes('3d') ||
    id.includes('cube') ||
    id.includes('domino') ||
    id.includes('fold') ||
    id.includes('unfold') ||
    id.includes('skew') ||
    id.includes('angle_tilt')
  ) {
    return 'flip_3d';
  }
  if (id.includes('wipe') || id.includes('wiper')) return 'wipe';
  if (id.includes('blur') || id.includes('dissolve')) return 'blur';
  if (id.includes('flash') || id.includes('flicker') || id.includes('blink') || id.includes('neon') || id.includes('glow')) {
    return 'flash';
  }
  if (id.includes('heartbeat') || id.includes('pulse')) return 'pulse';
  if (id.includes('shake') || id.includes('scream')) return 'shake';
  if (id.includes('wave') || id.includes('float') || id.includes('drift') || id.includes('flutter') || id.includes('roller_coaster')) {
    return 'wave';
  }
  if (id.includes('swing') || id.includes('pendulum') || id.includes('rock') || id.includes('teeter') || id.includes('wobble') || id.includes('pirate_ship') || id.includes('sway')) {
    return 'swing';
  }
  if (id.includes('roll') || id.includes('orbit') || id.includes('vortex') || id.includes('spiral')) {
    return 'roll';
  }
  if (id.includes('spin') || id.includes('rotate') || id.includes('twist') || id.includes('quarter_turn')) {
    return 'spin';
  }
  if (id.includes('elastic') || id.includes('stretch') || id.includes('rubber') || id.includes('squash') || id.includes('jelly') || id.includes('compress') || id.includes('funhouse')) {
    return 'elastic';
  }
  if (id.includes('bounce') || id.includes('boing') || id.includes('spring') || id.includes('pop') || id.includes('tada')) {
    return 'bounce';
  }
  if (id.includes('zoom_out') || id.includes('shrink') || id.includes('collapse') || id.includes('mini_zoom_out')) {
    return 'zoom_out';
  }
  if (id.includes('zoom') || id.includes('grow') || id.includes('blow') || id.includes('approach') || id.includes('kaleidoscope')) {
    return 'zoom_in';
  }
  if (id.includes('left') || id.includes('train') || id.includes('slip') || id.includes('trail') || id.includes('side_fade')) {
    return 'slide_left';
  }
  if (id.includes('right') || id.includes('switch_snap')) return 'slide_right';
  if (id.includes('up') || id.includes('rise') || id.includes('fly') || id.includes('sunrise')) {
    return 'slide_up';
  }
  if (id.includes('down') || id.includes('drop') || id.includes('fall') || id.includes('dive') || id.includes('stack')) {
    return 'slide_down';
  }
  if (id.includes('fade')) return 'fade';
  return 'fade';
}

function matchesAnimFilterGroup(id: string, group: AnimFilterGroup): boolean {
  if (group === 'all') return true;
  if (id === 'none') return false;
  const fam = classifyMotionFamily(id);
  switch (group) {
    case 'slide':
      return fam === 'slide_left' || fam === 'slide_right' || fam === 'slide_up' || fam === 'slide_down';
    case 'zoom':
      return fam === 'zoom_in' || fam === 'zoom_out' || fam === 'pulse';
    case 'spin':
      return fam === 'spin' || fam === 'roll';
    case 'bounce':
      return fam === 'bounce' || fam === 'elastic';
    case '3d_split':
      return fam === 'flip_3d' || fam === 'split' || fam === 'blind';
    case 'shake':
      return fam === 'shake' || fam === 'glitch' || fam === 'swing' || fam === 'wave';
    case 'fade_wipe':
      return fam === 'fade' || fam === 'wipe' || fam === 'blur' || fam === 'flash' || fam === 'typewriter';
    default:
      return true;
  }
}

function renderMotionIcon(family: MotionFamily, accent: string): React.ReactNode {
  const cls = 'h-3 w-3 shrink-0';
  const style = {color: accent};
  switch (family) {
    case 'none':
      return <Ban className={cls} style={{color: '#9A9AA6'}} />;
    case 'zoom_in':
      return <ZoomIn className={cls} style={style} />;
    case 'zoom_out':
      return <ZoomOut className={cls} style={style} />;
    case 'slide_left':
      return <ArrowLeft className={cls} style={style} />;
    case 'slide_right':
      return <ArrowRight className={cls} style={style} />;
    case 'slide_up':
      return <ArrowUp className={cls} style={style} />;
    case 'slide_down':
      return <ArrowDown className={cls} style={style} />;
    case 'spin':
      return <RotateCw className={cls} style={style} />;
    case 'roll':
      return <RefreshCw className={cls} style={style} />;
    case 'bounce':
      return <ArrowUpDown className={cls} style={style} />;
    case 'elastic':
      return <StretchHorizontal className={cls} style={style} />;
    case 'flip_3d':
      return <Box className={cls} style={style} />;
    case 'wipe':
      return <PanelLeftOpen className={cls} style={style} />;
    case 'blind':
      return <AlignJustify className={cls} style={style} />;
    case 'split':
      return <Columns2 className={cls} style={style} />;
    case 'shake':
      return <Activity className={cls} style={style} />;
    case 'glitch':
      return <Zap className={cls} style={style} />;
    case 'wave':
      return <Waves className={cls} style={style} />;
    case 'swing':
      return <Gauge className={cls} style={style} />;
    case 'pulse':
      return <HeartPulse className={cls} style={style} />;
    case 'flash':
      return <Sun className={cls} style={style} />;
    case 'blur':
      return <Droplets className={cls} style={style} />;
    case 'typewriter':
      return <Keyboard className={cls} style={style} />;
    case 'fade':
    default:
      return <Sparkles className={cls} style={style} />;
  }
}

function getClipStageTransform(family: MotionFamily): React.CSSProperties {
  switch (family) {
    case 'zoom_in':
      return {transform: 'scale(1.16)'};
    case 'zoom_out':
      return {transform: 'scale(0.76)'};
    case 'slide_left':
      return {transform: 'translateX(-12%)'};
    case 'slide_right':
      return {transform: 'translateX(12%)'};
    case 'slide_up':
      return {transform: 'translateY(-12%)'};
    case 'slide_down':
      return {transform: 'translateY(12%)'};
    case 'spin':
      return {transform: 'rotate(14deg) scale(0.86)'};
    case 'roll':
      return {transform: 'rotate(-18deg) translateX(-6%) scale(0.84)'};
    case 'bounce':
      return {transform: 'translateY(-8%) scale(0.88)'};
    case 'elastic':
      return {transform: 'scaleX(1.14) scaleY(0.84)'};
    case 'flip_3d':
      return {transform: 'perspective(120px) rotateY(-28deg) scale(0.9)'};
    case 'swing':
      return {transform: 'rotate(-9deg) scale(0.88)'};
    case 'wave':
      return {transform: 'skewX(-7deg) translateY(-4%) scale(0.9)'};
    case 'shake':
      return {transform: 'translateX(6%) rotate(3deg) scale(0.92)'};
    case 'blur':
      return {filter: 'blur(1.5px)', opacity: 0.85};
    case 'fade':
      return {opacity: 0.62};
    case 'flash':
      return {filter: 'brightness(1.38) contrast(1.15)'};
    default:
      return {};
  }
}

function renderClipAnimStage(
  presetId: string,
  accent: string,
  previewThumbSrc: string
): React.ReactNode {
  const family = classifyMotionFamily(presetId);
  const frameStyle = getClipStageTransform(family);

  return (
    <div className="relative aspect-[16/10] w-full overflow-hidden rounded-lg border border-white/10 bg-[#07070B]">
      {/* Subtle colored ambient glow */}
      {family !== 'none' && (
        <div
          className="pointer-events-none absolute inset-0 opacity-25"
          style={{
            background: `radial-gradient(circle at 50% 50%, ${accent}, transparent 75%)`,
          }}
        />
      )}

      {/* Motion trail / ghost frame behind main mini-frame */}
      {(family === 'slide_left' ||
        family === 'slide_right' ||
        family === 'slide_up' ||
        family === 'slide_down' ||
        family === 'shake' ||
        family === 'glitch') && (
        <div
          className="pointer-events-none absolute inset-[16%] rounded-[4px] border opacity-55"
          style={{
            borderColor: family === 'glitch' ? '#F43F5E' : accent,
            transform:
              family === 'slide_left'
                ? 'translateX(14%)'
                : family === 'slide_right'
                  ? 'translateX(-14%)'
                  : family === 'slide_up'
                    ? 'translateY(14%)'
                    : family === 'slide_down'
                      ? 'translateY(-14%)'
                      : 'translateX(-9%)',
          }}
        />
      )}

      {/* Main miniature video frame */}
      <div
        className="absolute inset-[14%] overflow-hidden rounded-[4px] border border-white/25 bg-[#161622] shadow-sm transition-transform duration-200 group-hover:scale-105"
        style={frameStyle}
      >
        {previewThumbSrc ? (
          <img
            src={previewThumbSrc}
            alt=""
            className="h-full w-full object-cover opacity-80"
            draggable={false}
          />
        ) : (
          <div
            className="h-full w-full"
            style={{
              background: `linear-gradient(135deg, ${accent}44 0%, #151520 65%, #09090D 100%)`,
            }}
          />
        )}

        {/* Family-specific miniature visual overlays */}
        {family === 'blind' && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage:
                'repeating-linear-gradient(0deg, rgba(0,0,0,0.68) 0px, rgba(0,0,0,0.68) 2px, transparent 2px, transparent 5px)',
            }}
          />
        )}
        {family === 'split' && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="h-full w-[1.5px]" style={{backgroundColor: accent}} />
          </div>
        )}
        {family === 'wipe' && (
          <div
            className="pointer-events-none absolute inset-y-0 right-0 w-1/2 bg-black/70"
            style={{borderLeft: `1.5px solid ${accent}`}}
          />
        )}
        {family === 'glitch' && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(90deg, rgba(244,63,94,0.42), transparent 35%, transparent 65%, rgba(56,189,248,0.42))',
              mixBlendMode: 'screen',
            }}
          />
        )}
      </div>

      {/* Concentric ring for zoom/pulse/spin */}
      {(family === 'zoom_in' || family === 'zoom_out' || family === 'pulse') && (
        <div
          className="pointer-events-none absolute inset-[8%] rounded-md border border-dashed opacity-55"
          style={{borderColor: accent}}
        />
      )}

      {/* Bounce ground shadow */}
      {family === 'bounce' && (
        <div
          className="pointer-events-none absolute bottom-1 left-1/2 h-1 w-8 -translate-x-1/2 rounded-full opacity-60 blur-[1px]"
          style={{backgroundColor: accent}}
        />
      )}

      {/* Motion Icon Pill */}
      <span className="pointer-events-none absolute bottom-1 right-1 flex h-5 w-5 items-center justify-center rounded-md border border-white/15 bg-black/80 shadow-sm backdrop-blur-sm">
        {renderMotionIcon(family, accent)}
      </span>
    </div>
  );
}

function renderTextAnimStage(presetId: string, accent: string): React.ReactNode {
  const family = classifyMotionFamily(presetId);
  const textStyle = getClipStageTransform(family);

  return (
    <div className="relative flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-[#08080D]">
      {family !== 'none' && (
        <div
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            background: `radial-gradient(circle at 50% 50%, ${accent}, transparent 75%)`,
          }}
        />
      )}

      {/* Ghost text for glitch / slide / shake */}
      {(family === 'glitch' || family === 'shake' || family === 'slide_left' || family === 'slide_right') && (
        <span
          className="pointer-events-none absolute select-none text-sm font-black tracking-tight opacity-40"
          style={{
            color: family === 'glitch' ? '#F43F5E' : accent,
            transform:
              family === 'slide_left'
                ? 'translateX(6px)'
                : family === 'slide_right'
                  ? 'translateX(-6px)'
                  : 'translateX(-3px)',
          }}
        >
          Aa
        </span>
      )}

      {/* Stylized Aa glyph */}
      <span
        className="relative select-none text-sm font-black tracking-tight text-white drop-shadow-sm transition-transform duration-200 group-hover:scale-110"
        style={{
          ...textStyle,
          color: family === 'none' ? '#9A9AA6' : '#FFFFFF',
          textShadow:
            family === 'flash' || family === 'pulse'
              ? `0 0 8px ${accent}`
              : family === 'glitch'
                ? '1.5px 0 #38BDF8, -1.5px 0 #F43F5E'
                : undefined,
        }}
      >
        {family === 'typewriter' ? (
          <span>
            Aa<span style={{color: accent}}>|</span>
          </span>
        ) : (
          'Aa'
        )}
      </span>

      {/* Wipe bar */}
      {family === 'wipe' && (
        <div
          className="pointer-events-none absolute inset-y-2 right-2 w-[2px] rounded-full opacity-80"
          style={{backgroundColor: accent}}
        />
      )}

      {/* Pulse / zoom ring */}
      {(family === 'pulse' || family === 'zoom_in' || family === 'zoom_out') && (
        <div
          className="pointer-events-none absolute inset-[16%] rounded-md border border-dashed opacity-45"
          style={{borderColor: accent}}
        />
      )}

      {/* Motion Icon Pill */}
      <span className="pointer-events-none absolute bottom-1 right-1 flex h-5 w-5 items-center justify-center rounded-md border border-white/15 bg-black/80 shadow-sm backdrop-blur-sm">
        {renderMotionIcon(family, accent)}
      </span>
    </div>
  );
}

/**
 * Renders a distinct miniature visual overlay for every single Visual FX preset
 * so cards never look identical even on small static thumbnails.
 */
function renderFxCardOverlay(fxItem: VisualFxPresetMeta): React.ReactNode {
  switch (fxItem.id) {
    case 'none':
      return null;

    // ── Weather & Particles ──────────────────────────────────────────────────
    case 'rain':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'repeating-linear-gradient(112deg, transparent 0px, transparent 5px, rgba(147,197,253,0.62) 5px, rgba(147,197,253,0.62) 6.5px, transparent 6.5px, transparent 12px)',
            boxShadow: 'inset 0 0 14px rgba(59,130,246,0.35)',
          }}
        />
      );
    case 'snow':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'radial-gradient(circle, rgba(255,255,255,0.92) 1.5px, transparent 1.8px), radial-gradient(circle, rgba(224,242,254,0.8) 1px, transparent 1.4px)',
            backgroundSize: '14px 14px, 9px 9px',
            backgroundPosition: '0 0, 5px 7px',
          }}
        />
      );
    case 'weather_lightning':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(135deg, rgba(56,189,248,0.28), transparent 55%, rgba(255,255,255,0.35))',
          }}
        >
          <svg viewBox="0 0 64 48" className="h-full w-full opacity-90">
            <polyline
              points="38,2 28,20 35,20 22,44"
              fill="none"
              stroke="#E0F2FE"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      );
    case 'weather_leaves':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'radial-gradient(ellipse 3px 2px at 20% 25%, rgba(245,158,11,0.92) 70%, transparent 100%), radial-gradient(ellipse 3.5px 2px at 72% 35%, rgba(234,88,12,0.9) 70%, transparent 100%), radial-gradient(ellipse 3px 2px at 45% 68%, rgba(251,191,36,0.9) 70%, transparent 100%), radial-gradient(ellipse 3px 2px at 80% 78%, rgba(245,158,11,0.85) 70%, transparent 100%)',
          }}
        />
      );
    case 'weather_petals':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'radial-gradient(ellipse 3.5px 2px at 24% 26%, rgba(249,168,212,0.95) 70%, transparent 100%), radial-gradient(ellipse 3px 2px at 74% 30%, rgba(244,114,182,0.9) 70%, transparent 100%), radial-gradient(ellipse 3.5px 2px at 56% 68%, rgba(251,207,232,0.92) 70%, transparent 100%), radial-gradient(ellipse 2.5px 1.8px at 18% 72%, rgba(249,168,212,0.85) 70%, transparent 100%)',
          }}
        />
      );
    case 'weather_butterflies':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'radial-gradient(circle at 28% 30%, rgba(192,132,252,0.85) 2px, transparent 3.5px), radial-gradient(circle at 33% 30%, rgba(232,121,249,0.85) 2px, transparent 3.5px), radial-gradient(circle at 70% 56%, rgba(168,85,247,0.85) 2.2px, transparent 3.8px), radial-gradient(circle at 75% 56%, rgba(192,132,252,0.85) 2.2px, transparent 3.8px)',
          }}
        />
      );
    case 'weather_hearts':
    case 'love_pink_glow':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              fxItem.id === 'love_pink_glow'
                ? 'radial-gradient(circle at 50% 50%, rgba(244,114,182,0.34), rgba(244,63,94,0.22) 85%)'
                : 'radial-gradient(circle at 25% 28%, rgba(251,113,133,0.9) 2.2px, transparent 3.5px), radial-gradient(circle at 74% 34%, rgba(244,63,94,0.9) 2.5px, transparent 4px), radial-gradient(circle at 52% 65%, rgba(244,114,182,0.88) 2px, transparent 3.5px)',
          }}
        />
      );

    // ── Fire & Smoke ─────────────────────────────────────────────────────────
    case 'fire_glow':
    case 'fire_flame':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              fxItem.id === 'fire_flame'
                ? 'linear-gradient(0deg, rgba(239,68,68,0.85) 0%, rgba(249,115,22,0.58) 38%, rgba(250,204,21,0.22) 64%, transparent 88%)'
                : 'radial-gradient(ellipse at 50% 100%, rgba(249,115,22,0.82) 0%, rgba(239,68,68,0.42) 45%, transparent 80%)',
            mixBlendMode: 'screen',
          }}
        />
      );
    case 'fire_smoke':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 25% 82%, rgba(203,213,225,0.62) 0%, transparent 48%), radial-gradient(circle at 72% 68%, rgba(148,163,184,0.58) 0%, transparent 52%)',
          }}
        />
      );
    case 'fire_fog':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(0deg, rgba(226,232,240,0.72) 0%, rgba(203,213,225,0.34) 48%, transparent 85%)',
          }}
        />
      );
    case 'fire_spark':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 76%, #FACC15 1.5px, transparent 2.5px), radial-gradient(circle at 46% 52%, #FB923C 1.5px, transparent 2.5px), radial-gradient(circle at 75% 66%, #FDE047 1.8px, transparent 3px), radial-gradient(circle at 62% 30%, #F97316 1.2px, transparent 2.2px), linear-gradient(0deg, rgba(249,115,22,0.35), transparent 55%)',
          }}
        />
      );

    // ── Lens & Opening/Closing ───────────────────────────────────────────────
    case 'bokeh':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'radial-gradient(circle at 22% 30%, rgba(250,204,21,0.68) 0%, rgba(250,204,21,0.2) 5px, transparent 7px), radial-gradient(circle at 74% 26%, rgba(56,189,248,0.65) 0%, rgba(56,189,248,0.18) 6px, transparent 8px), radial-gradient(circle at 62% 70%, rgba(244,114,182,0.65) 0%, rgba(244,114,182,0.18) 5.5px, transparent 7.5px), radial-gradient(circle at 30% 72%, rgba(253,224,71,0.55) 0%, transparent 6px)',
            mixBlendMode: 'screen',
          }}
        />
      );
    case 'lens_flare':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 78% 22%, rgba(254,240,138,0.88) 0%, rgba(250,204,21,0.32) 22%, transparent 52%), linear-gradient(140deg, transparent 42%, rgba(56,189,248,0.45) 50%, transparent 58%)',
            mixBlendMode: 'screen',
          }}
        />
      );
    case 'tilt_shift':
      return (
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
          <div className="h-[26%] bg-white/15 backdrop-blur-[2px]" />
          <div className="h-[26%] bg-white/15 backdrop-blur-[2px]" />
        </div>
      );
    case 'zoom_burst':
      return (
        <div
          className="pointer-events-none absolute inset-0 opacity-65"
          style={{
            background:
              'repeating-conic-gradient(from 0deg, rgba(244,63,94,0.42) 0deg 8deg, transparent 8deg 22deg)',
            maskImage: 'radial-gradient(circle, transparent 28%, black 85%)',
          }}
        />
      );
    case 'anamorphic':
      return (
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
          <div className="h-[11%] bg-black/90" />
          <div
            className="h-[2px] w-full opacity-90"
            style={{
              background:
                'linear-gradient(90deg, transparent 5%, rgba(96,165,250,0.9) 50%, transparent 95%)',
              boxShadow: '0 0 8px rgba(56,189,248,0.9)',
            }}
          />
          <div className="h-[11%] bg-black/90" />
        </div>
      );
    case 'fisheye':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at center, transparent 44%, rgba(0,0,0,0.88) 100%)',
            boxShadow: 'inset 0 0 0 1.5px rgba(96,165,250,0.45)',
          }}
        />
      );
    case 'open_fade_bars':
      return (
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
          <div className="h-[22%] bg-gradient-to-b from-black/90 to-transparent" />
          <div className="h-[22%] bg-gradient-to-t from-black/90 to-transparent" />
        </div>
      );
    case 'open_cinema_bars':
      return (
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
          <div className="h-[17%] bg-black" />
          <div className="h-[17%] bg-black" />
        </div>
      );
    case 'open_iris':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at center, transparent 36%, rgba(0,0,0,0.92) 64%)',
          }}
        />
      );
    case 'close_curtain':
      return (
        <div className="pointer-events-none absolute inset-0 flex justify-between">
          <div className="h-full w-[26%] bg-gradient-to-r from-black/95 to-black/55" />
          <div className="h-full w-[26%] bg-gradient-to-l from-black/95 to-black/55" />
        </div>
      );

    // ── Light ────────────────────────────────────────────────────────────────
    case 'strobe_flash':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 42%, rgba(255,255,255,0.72), transparent 68%)',
          }}
        />
      );
    case 'light_leak':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(125deg, rgba(251,146,60,0.75) 0%, rgba(244,63,94,0.4) 38%, transparent 72%)',
            mixBlendMode: 'screen',
          }}
        />
      );
    case 'neon_glow':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 45%, rgba(192,132,252,0.45), transparent 72%)',
            boxShadow: 'inset 0 0 12px rgba(192,132,252,0.85)',
            mixBlendMode: 'screen',
          }}
        />
      );
    case 'dreamy':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 40%, rgba(224,242,254,0.45), rgba(192,132,252,0.18) 70%)',
          }}
        />
      );
    case 'warm_glow':
    case 'golden_hour':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              fxItem.id === 'golden_hour'
                ? 'radial-gradient(circle at 82% 18%, rgba(251,191,36,0.75), rgba(245,158,11,0.28) 45%, transparent 78%)'
                : 'radial-gradient(circle at 50% 50%, rgba(251,146,60,0.42), rgba(245,158,11,0.18) 80%)',
            mixBlendMode: 'screen',
          }}
        />
      );
    case 'sparkle':
    case 'star_sparkle':
      return (
        <div className="pointer-events-none absolute inset-0">
          <svg viewBox="0 0 64 48" className="h-full w-full">
            <path
              d="M18 10 L19.5 14.5 L24 16 L19.5 17.5 L18 22 L16.5 17.5 L12 16 L16.5 14.5 Z"
              fill="#FEF08A"
            />
            <path
              d="M48 22 L49.2 25.8 L53 27 L49.2 28.2 L48 32 L46.8 28.2 L43 27 L46.8 25.8 Z"
              fill="#FFFFFF"
            />
            <circle cx="34" cy="14" r="1.4" fill="#FDE68A" />
          </svg>
        </div>
      );
    case 'prism_light':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(125deg, rgba(244,63,94,0.38) 0%, rgba(250,204,21,0.34) 32%, rgba(56,189,248,0.38) 64%, rgba(168,85,247,0.42) 100%)',
            mixBlendMode: 'screen',
          }}
        />
      );

    // ── Glitch / Distortion / Screens ────────────────────────────────────────
    case 'glitch':
    case 'chromatic_aberration':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              fxItem.id === 'glitch'
                ? 'linear-gradient(90deg, rgba(244,63,94,0.52) 0%, transparent 22%, transparent 78%, rgba(56,189,248,0.52) 100%)'
                : 'linear-gradient(90deg, rgba(239,68,68,0.6) 0%, transparent 14%, transparent 86%, rgba(34,211,238,0.6) 100%)',
            mixBlendMode: 'screen',
          }}
        />
      );
    case 'rgb_wave':
      return (
        <div
          className="pointer-events-none absolute inset-0 opacity-75"
          style={{
            backgroundImage:
              'repeating-linear-gradient(180deg, rgba(244,63,94,0.38) 0px, rgba(56,189,248,0.38) 4px, rgba(52,211,153,0.35) 8px)',
            mixBlendMode: 'screen',
          }}
        />
      );
    case 'pixelate':
    case 'mosaic':
      return (
        <div
          className="pointer-events-none absolute inset-0 opacity-55"
          style={{
            backgroundImage:
              'linear-gradient(90deg, rgba(0,0,0,0.4) 1px, transparent 1px), linear-gradient(0deg, rgba(0,0,0,0.4) 1px, transparent 1px)',
            backgroundSize: fxItem.id === 'mosaic' ? '8px 8px' : '5px 5px',
          }}
        />
      );
    case 'kaleidoscope':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'linear-gradient(45deg, transparent 48%, rgba(232,121,249,0.7) 50%, transparent 52%), linear-gradient(-45deg, transparent 48%, rgba(56,189,248,0.7) 50%, transparent 52%)',
          }}
        />
      );
    case 'invert':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            boxShadow: 'inset 0 0 0 1.5px rgba(250,204,21,0.75)',
          }}
        />
      );
    case 'vhs':
      return (
        <div
          className="pointer-events-none absolute inset-0 opacity-75"
          style={{
            backgroundImage:
              'repeating-linear-gradient(0deg, rgba(0,0,0,0.42) 0px, rgba(0,0,0,0.42) 1px, transparent 1px, transparent 3px), linear-gradient(90deg, rgba(251,146,60,0.22), transparent 35%, rgba(56,189,248,0.2))',
          }}
        />
      );
    case 'crt':
      return (
        <div
          className="pointer-events-none absolute inset-0 opacity-80"
          style={{
            backgroundImage:
              'repeating-linear-gradient(0deg, rgba(0,0,0,0.55) 0px, rgba(0,0,0,0.55) 1px, transparent 1px, transparent 3px)',
            boxShadow: 'inset 0 0 12px rgba(45,212,191,0.55)',
          }}
        />
      );
    case 'screen_cctv':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'repeating-linear-gradient(0deg, rgba(34,197,94,0.22) 0px, rgba(34,197,94,0.22) 1px, transparent 1px, transparent 3px)',
            boxShadow: 'inset 0 0 0 1.5px rgba(34,197,94,0.65)',
          }}
        >
          <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-rose-500 shadow-[0_0_5px_#F43F5E]" />
        </div>
      );
    case 'screen_tv_static':
      return (
        <div
          className="pointer-events-none absolute inset-0 opacity-65"
          style={{
            backgroundImage:
              'radial-gradient(rgba(255,255,255,0.65) 0.7px, transparent 0.7px), radial-gradient(rgba(0,0,0,0.65) 0.7px, transparent 0.7px)',
            backgroundSize: '3px 3px',
            backgroundPosition: '0 0, 1.5px 1.5px',
          }}
        />
      );
    case 'screen_phone_frame':
      return (
        <div className="pointer-events-none absolute inset-1.5 rounded-md border border-[#38BDF8]/80">
          <div className="mx-auto mt-0.5 h-1 w-5 rounded-full bg-black/80" />
        </div>
      );

    // ── Retro / Film / Cinema / Color ────────────────────────────────────────
    case 'gothic_dark':
    case 'vignette':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              fxItem.id === 'gothic_dark'
                ? 'radial-gradient(circle at center, transparent 30%, rgba(0,0,0,0.88) 100%)'
                : 'radial-gradient(circle at center, transparent 42%, rgba(0,0,0,0.82) 100%)',
          }}
        />
      );
    case 'cinema_grain':
      return (
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
          <div className="h-[14%] bg-black" />
          <div className="h-[14%] bg-black" />
        </div>
      );
    case 'vintage_film':
    case 'retro_8mm':
      return (
        <div
          className="pointer-events-none absolute inset-0 opacity-75"
          style={{
            backgroundImage:
              'radial-gradient(rgba(255,236,196,0.34) 1px, transparent 0), linear-gradient(180deg, rgba(245,158,11,0.22), rgba(0,0,0,0.4))',
            backgroundSize: '4px 4px, 100% 100%',
            boxShadow: 'inset 0 0 0 2px rgba(217,119,6,0.35)',
          }}
        />
      );
    case 'film_noir':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(135deg, rgba(0,0,0,0.62) 0%, transparent 52%, rgba(0,0,0,0.75) 100%)',
          }}
        />
      );
    case 'polaroid':
      return (
        <div className="pointer-events-none absolute inset-0 border-[3px] border-b-[9px] border-white/85" />
      );
    case 'kodak_warm':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            boxShadow: 'inset 0 0 12px rgba(251,146,60,0.55)',
          }}
        />
      );
    case 'bw':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(135deg, rgba(255,255,255,0.16) 0%, transparent 50%, rgba(0,0,0,0.35) 100%)',
          }}
        />
      );
    case 'sepia':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: 'rgba(180,83,9,0.22)',
            boxShadow: 'inset 0 0 10px rgba(120,53,15,0.65)',
          }}
        />
      );
    case 'duotone':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(135deg, rgba(244,63,94,0.55), rgba(56,189,248,0.55))',
            mixBlendMode: 'color',
          }}
        />
      );
    case 'cool_mint':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(135deg, rgba(45,212,191,0.36), rgba(56,189,248,0.22))',
            mixBlendMode: 'screen',
          }}
        />
      );
    case 'sunset':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(249,115,22,0.45) 0%, rgba(244,63,94,0.35) 60%, rgba(88,28,135,0.35) 100%)',
            mixBlendMode: 'screen',
          }}
        />
      );
    case 'color_shift':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(120deg, rgba(168,85,247,0.42), rgba(34,211,238,0.38))',
            mixBlendMode: 'color',
          }}
        />
      );

    // ── Party / Night / Gaming / Dance / Funny / Seasonal ────────────────────
    case 'party_disco':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 25% 25%, rgba(232,121,249,0.65), transparent 45%), radial-gradient(circle at 75% 70%, rgba(56,189,248,0.65), transparent 45%)',
            mixBlendMode: 'screen',
          }}
        />
      );
    case 'party_strobe_rgb':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, rgba(244,63,94,0.45) 0%, rgba(34,197,94,0.35) 50%, rgba(59,130,246,0.45) 100%)',
            mixBlendMode: 'screen',
          }}
        />
      );
    case 'night_vision':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at center, rgba(34,197,94,0.22) 35%, rgba(0,0,0,0.72) 100%)',
            boxShadow: 'inset 0 0 0 1.5px rgba(34,197,94,0.7)',
          }}
        />
      );
    case 'night_cyber':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(135deg, rgba(168,85,247,0.45) 0%, transparent 50%, rgba(34,211,238,0.45) 100%)',
            boxShadow: 'inset 0 0 10px rgba(168,85,247,0.65)',
          }}
        />
      );
    case 'dance_speed_lines':
      return (
        <div
          className="pointer-events-none absolute inset-0 opacity-70"
          style={{
            background:
              'repeating-conic-gradient(from 0deg, rgba(255,255,255,0.6) 0deg 3deg, transparent 3deg 15deg)',
            maskImage: 'radial-gradient(circle, transparent 42%, black 75%)',
          }}
        />
      );
    case 'funny_big_stretch':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'repeating-linear-gradient(90deg, transparent 0px, transparent 10px, rgba(250,204,21,0.32) 10px, rgba(250,204,21,0.32) 12px)',
          }}
        />
      );
    case 'gaming_hud_glow':
      return (
        <div className="pointer-events-none absolute inset-1.5 rounded border border-[#22D3EE]/75 shadow-[inset_0_0_8px_rgba(34,211,238,0.5)]">
          <div className="absolute left-1/2 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#22D3EE]/90" />
        </div>
      );
    case 'seasonal_christmas':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 22%, #EF4444 2.5px, transparent 4.5px), radial-gradient(circle at 50% 18%, #22C55E 2.5px, transparent 4.5px), radial-gradient(circle at 80% 24%, #FACC15 2.5px, transparent 4.5px), radial-gradient(circle at 35% 74%, #22C55E 2px, transparent 4px), radial-gradient(circle at 72% 72%, #EF4444 2px, transparent 4px)',
          }}
        />
      );
    case 'seasonal_halloween':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(0deg, rgba(249,115,22,0.55) 0%, rgba(126,34,206,0.32) 55%, rgba(0,0,0,0.45) 100%)',
          }}
        />
      );

    // ── Vlog / Travel / Food / Anime / Clone / Blur / Trend / Body / Photo ───
    case 'hdr_4k':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{boxShadow: 'inset 0 0 14px rgba(56,189,248,0.6)'}}
        />
      );
    case 'shake':
      return (
        <div className="pointer-events-none absolute inset-1 rounded border border-dashed border-[#FB7185]/75 translate-x-[2px]" />
      );
    case 'zoom_pulse':
      return (
        <div className="pointer-events-none absolute inset-2 rounded-full border border-[#34D399]/75 shadow-[0_0_8px_rgba(52,211,153,0.45)]" />
      );
    case 'sharpen':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(135deg, transparent 49%, rgba(56,189,248,0.8) 50%, transparent 51%)',
          }}
        />
      );
    case 'vlog_fresh':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(52,211,153,0.28) 0%, transparent 60%)',
          }}
        />
      );
    case 'vlog_pastel':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(135deg, rgba(249,168,212,0.35), rgba(253,230,138,0.24))',
          }}
        />
      );
    case 'travel_teal_orange':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(135deg, rgba(6,182,212,0.42) 0%, transparent 50%, rgba(249,115,22,0.42) 100%)',
            mixBlendMode: 'color',
          }}
        />
      );
    case 'travel_tropical':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(135deg, rgba(45,212,191,0.38) 0%, rgba(250,204,21,0.28) 100%)',
            mixBlendMode: 'screen',
          }}
        />
      );
    case 'anime_vivid':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            boxShadow: 'inset 0 0 0 2px rgba(244,114,182,0.75)',
          }}
        />
      );
    case 'comic_ink':
      return (
        <div
          className="pointer-events-none absolute inset-0 opacity-65"
          style={{
            backgroundImage: 'radial-gradient(rgba(0,0,0,0.65) 1px, transparent 1px)',
            backgroundSize: '4px 4px',
            boxShadow: 'inset 0 0 0 2px rgba(250,204,21,0.7)',
          }}
        />
      );
    case 'mirror':
    case 'clone_split_2':
      return (
        <div className="pointer-events-none absolute inset-y-0 left-1/2 w-[2px] -translate-x-1/2 bg-[#A78BFA] shadow-[0_0_6px_#A78BFA]" />
      );
    case 'clone_grid_4':
      return (
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute inset-y-0 left-1/2 w-[1.5px] -translate-x-1/2 bg-[#818CF8]/90" />
          <div className="absolute inset-x-0 top-1/2 h-[1.5px] -translate-y-1/2 bg-[#818CF8]/90" />
        </div>
      );
    case 'clone_mirror_v':
      return (
        <div className="pointer-events-none absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2 bg-[#C084FC] shadow-[0_0_6px_#C084FC]" />
      );
    case 'radial_blur':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at center, transparent 40%, rgba(8,8,14,0.68) 100%)',
          }}
        />
      );
    case 'bg_soft_blur':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{background: 'rgba(147,197,253,0.18)'}}
        />
      );
    case 'motion_blur_fx':
      return (
        <div
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            backgroundImage:
              'repeating-linear-gradient(180deg, transparent 0px, transparent 4px, rgba(96,165,250,0.45) 4px, rgba(96,165,250,0.45) 5.5px)',
          }}
        />
      );
    case 'spin_blur':
      return (
        <div
          className="pointer-events-none absolute inset-2 rounded-full border-2 border-dashed border-[#818CF8]/75"
        />
      );
    case 'food_vivid':
    case 'food_warm_crispy':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 28% 28%, rgba(251,146,60,0.45), transparent 65%)',
            mixBlendMode: 'screen',
          }}
        />
      );
    case 'body_glow_outline':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            boxShadow: 'inset 0 0 0 2px #A855F7, inset 0 0 12px rgba(168,85,247,0.85)',
          }}
        />
      );
    case 'body_motion_trail':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, rgba(192,132,252,0.52) 0%, rgba(192,132,252,0.22) 38%, transparent 72%)',
            mixBlendMode: 'screen',
          }}
        />
      );
    case 'photo_oil_paint':
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(135deg, rgba(245,158,11,0.34), rgba(168,85,247,0.24), rgba(56,189,248,0.28))',
            mixBlendMode: 'overlay',
          }}
        />
      );
    case 'photo_sketch':
      return (
        <div
          className="pointer-events-none absolute inset-0 opacity-55"
          style={{
            backgroundImage:
              'repeating-linear-gradient(45deg, rgba(0,0,0,0.45) 0px, rgba(0,0,0,0.45) 1px, transparent 1px, transparent 4px)',
          }}
        />
      );
    default:
      return (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            boxShadow: `inset 0 0 10px ${fxItem.accent}55`,
          }}
        />
      );
  }
}

const ClipAnimationFxPanelInner: React.FC<ClipAnimationFxPanelProps> = ({
  isTr,
  section,
  selectedClip,
  selectedTextClip = null,
  previewThumbSrc,
  activeVisualFx,
  visualFxIntensity,
  fxClipCount = 0,
  fxClips,
  selectedFxClipId = null,
  replacingFxClipLabel = null,
  expFxStickySlider = false,
  expFxFavRecent = false,
  expFxApplyAllClips = false,
  expFxDragToTimeline = false,
  canApplyAnimToAll = false,
  onApplyAnimToAllClips,
  onStartCardDrag,
  onUpdateClipAnim,
  onPreviewClipAnimation,
  onUpdateTextAnim,
  onPreviewTextAnimation,
  onSelectVisualFx,
  onAddFxClip,
  onAddFxClipWithDuration,
  onSelectFxClip,
  onDeleteFxClip,
  onClearAllFx,
  onCancelReplaceFx,
  onChangeVisualFxIntensity,
  onChangeFxClipIntensity,
}) => {
  const tr = (trText: string, enText: string) => (isTr ? trText : enText);
  const [animTarget, setAnimTarget] = useState<'clip' | 'text'>('clip');
  const [animMode, setAnimMode] = useState<'in' | 'out' | 'combo'>('in');
  const [textAnimMode, setTextAnimMode] = useState<'in' | 'out' | 'loop'>('in');
  const [clipAnimFilter, setClipAnimFilter] = useState<AnimFilterGroup>('all');
  const [clipAnimQuery, setClipAnimQuery] = useState('');
  const [textAnimFilter, setTextAnimFilter] = useState<AnimFilterGroup>('all');
  const [textAnimQuery, setTextAnimQuery] = useState('');
  const [fxCategory, setFxCategory] = useState<VisualFxCategory>('all');
  const [fxQuery, setFxQuery] = useState('');
  const [fxInsertMode, setFxInsertMode] = useState<FxInsertDurationMode>('clip');
  const [showFxStack, setShowFxStack] = useState(false);
  const [showAllFxCategories, setShowAllFxCategories] = useState(false);
  const [fxFavs, setFxFavs] = useState<string[]>(() => readStoredStringList(FX_FAV_STORAGE_KEY));
  const [fxRecents, setFxRecents] = useState<string[]>(() => readStoredStringList(FX_RECENT_STORAGE_KEY));
  const [animFavs, setAnimFavs] = useState<string[]>(() => readStoredStringList(ANIM_FAV_STORAGE_KEY));
  const [animRecents, setAnimRecents] = useState<string[]>(() => readStoredStringList(ANIM_RECENT_STORAGE_KEY));
  const [holdingCardKey, setHoldingCardKey] = useState<string | null>(null);
  const suppressCardClickRef = React.useRef(false);

  const beginCardHoldDrag = (
    e: React.PointerEvent,
    payload: StyleFxCardDragPayload,
    cardKey: string
  ) => {
    if (!expFxDragToTimeline || !onStartCardDrag) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const startX = e.clientX;
    const startY = e.clientY;
    let curX = startX;
    let curY = startY;
    let settled = false;
    setHoldingCardKey(cardKey);

    const cleanup = () => {
      if (settled) return;
      settled = true;
      setHoldingCardKey((prev) => (prev === cardKey ? null : prev));
      window.clearTimeout(timer);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
    };

    const onMove = (ev: PointerEvent) => {
      curX = ev.clientX;
      curY = ev.clientY;
      if (Math.hypot(curX - startX, curY - startY) > 10) {
        cleanup();
      }
    };

    const timer = window.setTimeout(() => {
      if (settled) return;
      cleanup();
      suppressCardClickRef.current = true;
      try {
        if (document.documentElement.dataset.haptics !== 'off') {
          navigator.vibrate?.(12);
        }
      } catch {
        // Ignore vibrate restrictions
      }
      onStartCardDrag(payload, curX, curY);
      window.setTimeout(() => {
        suppressCardClickRef.current = false;
      }, 450);
    }, 165);

    window.addEventListener('pointermove', onMove, {passive: true});
    window.addEventListener('pointerup', cleanup, {passive: true});
    window.addEventListener('pointercancel', cleanup, {passive: true});
  };

  const toggleFxFav = (id: string) => {
    setFxFavs((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev].slice(0, 16);
      writeStoredStringList(FX_FAV_STORAGE_KEY, next);
      return next;
    });
  };
  const pushFxRecent = (id: string) => {
    if (id === 'none') return;
    setFxRecents((prev) => {
      const next = [id, ...prev.filter((x) => x !== id)].slice(0, 8);
      writeStoredStringList(FX_RECENT_STORAGE_KEY, next);
      return next;
    });
  };
  const toggleAnimFav = (key: string) => {
    setAnimFavs((prev) => {
      const next = prev.includes(key) ? prev.filter((x) => x !== key) : [key, ...prev].slice(0, 16);
      writeStoredStringList(ANIM_FAV_STORAGE_KEY, next);
      return next;
    });
  };
  const pushAnimRecent = (key: string) => {
    if (key.endsWith(':none')) return;
    setAnimRecents((prev) => {
      const next = [key, ...prev.filter((x) => x !== key)].slice(0, 8);
      writeStoredStringList(ANIM_RECENT_STORAGE_KEY, next);
      return next;
    });
  };

  const activeTimelineFxClip = useMemo(() => {
    if (!fxClips || fxClips.length === 0) return null;
    if (selectedFxClipId) {
      const exact = fxClips.find((f) => f.id === selectedFxClipId);
      if (exact) return exact;
    }
    return fxClips[fxClips.length - 1] ?? null;
  }, [fxClips, selectedFxClipId]);

  const activeFxEffectIds = useMemo(
    () => new Set((fxClips ?? []).map((f) => f.effectId)),
    [fxClips]
  );

  const normalizedFxQuery = fxQuery.trim().toLowerCase();
  const filteredVisualFx = useMemo(() => {
    return VISUAL_FX_PRESETS.filter((item) => {
      const catMatch =
        fxCategory === 'all' || item.id === 'none' || item.category === fxCategory;
      if (!catMatch) return false;
      if (!normalizedFxQuery) return true;
      if (item.id === 'none') return false;
      return (
        item.labelTr.toLowerCase().includes(normalizedFxQuery) ||
        item.labelEn.toLowerCase().includes(normalizedFxQuery) ||
        item.tag.toLowerCase().includes(normalizedFxQuery) ||
        item.category.toLowerCase().includes(normalizedFxQuery)
      );
    });
  }, [fxCategory, normalizedFxQuery]);

  const normalizedClipQuery = clipAnimQuery.trim().toLowerCase();
  const filteredClipIn = useMemo(
    () =>
      CLIP_ANIM_IN_PRESETS.filter((p) => {
        if (!matchesAnimFilterGroup(p.id, clipAnimFilter)) return false;
        if (!normalizedClipQuery) return true;
        return (
          p.labelTr.toLowerCase().includes(normalizedClipQuery) ||
          p.labelEn.toLowerCase().includes(normalizedClipQuery) ||
          p.tag.toLowerCase().includes(normalizedClipQuery)
        );
      }),
    [clipAnimFilter, normalizedClipQuery]
  );

  const filteredClipOut = useMemo(
    () =>
      CLIP_ANIM_OUT_PRESETS.filter((p) => {
        if (!matchesAnimFilterGroup(p.id, clipAnimFilter)) return false;
        if (!normalizedClipQuery) return true;
        return (
          p.labelTr.toLowerCase().includes(normalizedClipQuery) ||
          p.labelEn.toLowerCase().includes(normalizedClipQuery) ||
          p.tag.toLowerCase().includes(normalizedClipQuery)
        );
      }),
    [clipAnimFilter, normalizedClipQuery]
  );

  const filteredClipCombo = useMemo(
    () =>
      CLIP_ANIM_COMBO_PRESETS.filter((p) => {
        if (!matchesAnimFilterGroup(p.id, clipAnimFilter)) return false;
        if (!normalizedClipQuery) return true;
        return (
          p.labelTr.toLowerCase().includes(normalizedClipQuery) ||
          p.labelEn.toLowerCase().includes(normalizedClipQuery) ||
          p.tag.toLowerCase().includes(normalizedClipQuery)
        );
      }),
    [clipAnimFilter, normalizedClipQuery]
  );

  const normalizedTextQuery = textAnimQuery.trim().toLowerCase();
  const filteredTextIn = useMemo(
    () =>
      TEXT_ANIM_IN_PRESETS.filter((p) => {
        if (!matchesAnimFilterGroup(p.id, textAnimFilter)) return false;
        if (!normalizedTextQuery) return true;
        return (
          p.labelTr.toLowerCase().includes(normalizedTextQuery) ||
          p.labelEn.toLowerCase().includes(normalizedTextQuery) ||
          p.tag.toLowerCase().includes(normalizedTextQuery)
        );
      }),
    [textAnimFilter, normalizedTextQuery]
  );

  const filteredTextOut = useMemo(
    () =>
      TEXT_ANIM_OUT_PRESETS.filter((p) => {
        if (!matchesAnimFilterGroup(p.id, textAnimFilter)) return false;
        if (!normalizedTextQuery) return true;
        return (
          p.labelTr.toLowerCase().includes(normalizedTextQuery) ||
          p.labelEn.toLowerCase().includes(normalizedTextQuery) ||
          p.tag.toLowerCase().includes(normalizedTextQuery)
        );
      }),
    [textAnimFilter, normalizedTextQuery]
  );

  const filteredTextLoop = useMemo(
    () =>
      TEXT_ANIM_LOOP_PRESETS.filter((p) => {
        if (!matchesAnimFilterGroup(p.id, textAnimFilter)) return false;
        if (!normalizedTextQuery) return true;
        return (
          p.labelTr.toLowerCase().includes(normalizedTextQuery) ||
          p.labelEn.toLowerCase().includes(normalizedTextQuery) ||
          p.tag.toLowerCase().includes(normalizedTextQuery)
        );
      }),
    [textAnimFilter, normalizedTextQuery]
  );

  const handleInsertFx = (fx: VideoVisualFxPreset) => {
    if (onAddFxClipWithDuration) {
      onAddFxClipWithDuration(fx, fxInsertMode);
      return;
    }
    onAddFxClip?.(fx);
  };

  const canInsertFx = Boolean(onAddFxClipWithDuration || onAddFxClip);
  const resolvedFxCount = fxClips ? fxClips.length : fxClipCount;

  const clipDur = selectedClip ? Math.max(0.3, clipTimelineDuration(selectedClip)) : 2;
  const maxAnimDur = Number(Math.min(2.5, Math.max(0.4, clipDur * 0.85)).toFixed(1));

  const currentAnimIn: ClipAnimInPreset = selectedClip?.animIn ?? 'none';
  const currentAnimOut: ClipAnimOutPreset = selectedClip?.animOut ?? 'none';
  const currentAnimCombo: ClipAnimComboPreset = selectedClip?.animCombo ?? 'none';
  const currentInDur = Math.min(maxAnimDur, Math.max(0.2, selectedClip?.animInDurationSec ?? 0.6));
  const currentOutDur = Math.min(maxAnimDur, Math.max(0.2, selectedClip?.animOutDurationSec ?? 0.6));
  const currentComboIntensity = Math.min(
    100,
    Math.max(20, selectedClip?.animComboIntensity ?? 75)
  );

  const hasAnyClipAnim =
    currentAnimIn !== 'none' || currentAnimOut !== 'none' || currentAnimCombo !== 'none';

  // Text Animation state
  const textDur = selectedTextClip ? Math.max(0.3, selectedTextClip.durationSec) : 2;
  const maxTextAnimDur = Number(Math.min(2.0, Math.max(0.3, textDur * 0.85)).toFixed(1));
  const currentTextIn: TextAnimInPreset = (selectedTextClip?.animation ?? 'none') as TextAnimInPreset;
  const currentTextOut: TextAnimOutPreset = (selectedTextClip?.animOut ?? 'none') as TextAnimOutPreset;
  const currentTextLoop: TextAnimLoopPreset = (selectedTextClip?.loopAnimation ?? 'none') as TextAnimLoopPreset;
  const currentTextInDur = Math.min(
    maxTextAnimDur,
    Math.max(0.15, selectedTextClip?.animInDurationSec ?? 0.5)
  );
  const currentTextOutDur = Math.min(
    maxTextAnimDur,
    Math.max(0.15, selectedTextClip?.animOutDurationSec ?? 0.45)
  );
  const currentTextLoopSpeed = Math.min(
    2.5,
    Math.max(0.5, selectedTextClip?.loopAnimationSpeed ?? 1)
  );
  const hasAnyTextAnim =
    currentTextIn !== 'none' || currentTextOut !== 'none' || currentTextLoop !== 'none';

  const effectiveAnimTarget: 'clip' | 'text' =
    section === 'text_animation'
      ? 'text'
      : animTarget === 'text' && Boolean(onUpdateTextAnim)
        ? 'text'
        : 'clip';

  if (section === 'animation' || section === 'text_animation') {
    const isTextMode = effectiveAnimTarget === 'text';

    const activeClipListCount =
      animMode === 'in'
        ? filteredClipIn.length
        : animMode === 'out'
          ? filteredClipOut.length
          : filteredClipCombo.length;

    const activeTextListCount =
      textAnimMode === 'in'
        ? filteredTextIn.length
        : textAnimMode === 'out'
          ? filteredTextOut.length
          : filteredTextLoop.length;

    return (
      <div className="space-y-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
        {/* Target Switcher (Clip vs Text) when both are available */}
        {section === 'animation' && onUpdateTextAnim && (
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-white/10 bg-[#08080A]/75 p-1">
            <button
              type="button"
              onClick={() => setAnimTarget('clip')}
              className={`flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg text-[11px] font-extrabold transition-colors ${
                !isTextMode
                  ? 'bg-[#A855F7]/22 text-white ring-1 ring-[#A855F7]/50'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              <Wand2 className="h-3.5 w-3.5 text-[#38BDF8]" />
              <span>{tr('Klip Animasyonu', 'Clip Anim')}</span>
            </button>
            <button
              type="button"
              onClick={() => setAnimTarget('text')}
              className={`flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg text-[11px] font-extrabold transition-colors ${
                isTextMode
                  ? 'bg-[#A855F7]/22 text-white ring-1 ring-[#A855F7]/50'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              <Type className="h-3.5 w-3.5 text-[#C084FC]" />
              <span>{tr('Metin Animasyonu', 'Text Anim')}</span>
              {hasAnyTextAnim && (
                <span className="h-1.5 w-1.5 rounded-full bg-[#C084FC]" />
              )}
            </button>
          </div>
        )}

        {isTextMode ? (
          <>
            {/* Text Animation Header */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <Type className="h-3.5 w-3.5 shrink-0 text-[#C084FC]" />
                <span className="break-normal text-xs font-extrabold text-[var(--ink)]">
                  {tr('Metin Animasyonları', 'Text Animations')}
                </span>
                {selectedTextClip && (
                  <span className="max-w-[120px] truncate rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--muted)]">
                    {selectedTextClip.text}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                {selectedTextClip && hasAnyTextAnim && onPreviewTextAnimation && (
                  <button
                    type="button"
                    onClick={() => onPreviewTextAnimation(textAnimMode)}
                    className="flex min-h-[36px] items-center gap-1 rounded-lg border border-[#C084FC]/50 bg-[#A855F7]/18 px-2.5 text-[11px] font-bold text-[#E9D5FF] hover:bg-[#A855F7]/28"
                  >
                    <Play className="h-3 w-3 fill-current" />
                    <span>{tr('Önizle', 'Preview')}</span>
                  </button>
                )}
                {selectedTextClip && hasAnyTextAnim && onUpdateTextAnim && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateTextAnim({
                        animation: 'none',
                        animOut: 'none',
                        loopAnimation: 'none',
                      })
                    }
                    className="flex min-h-[36px] items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-[11px] font-bold text-[var(--muted)] hover:border-rose-400/50 hover:text-rose-300"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>{tr('Sıfırla', 'Reset')}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Text In / Out / Loop Switcher */}
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  {
                    id: 'in' as const,
                    labelTr: `İç (${TEXT_ANIM_IN_PRESETS.length - 1})`,
                    labelEn: `In (${TEXT_ANIM_IN_PRESETS.length - 1})`,
                    activeDot: currentTextIn !== 'none',
                  },
                  {
                    id: 'out' as const,
                    labelTr: `Dış (${TEXT_ANIM_OUT_PRESETS.length - 1})`,
                    labelEn: `Out (${TEXT_ANIM_OUT_PRESETS.length - 1})`,
                    activeDot: currentTextOut !== 'none',
                  },
                  {
                    id: 'loop' as const,
                    labelTr: `Döngü (${TEXT_ANIM_LOOP_PRESETS.length - 1})`,
                    labelEn: `Loop (${TEXT_ANIM_LOOP_PRESETS.length - 1})`,
                    activeDot: currentTextLoop !== 'none',
                  },
                ] as const
              ).map((tab) => {
                const isActive = textAnimMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTextAnimMode(tab.id)}
                    className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-extrabold transition-colors ${
                      isActive
                        ? 'border-[#A855F7] bg-[#A855F7]/18 text-white'
                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:border-white/20 hover:text-[var(--ink)]'
                    }`}
                  >
                    <span className="break-normal whitespace-nowrap">
                      {tr(tab.labelTr, tab.labelEn)}
                    </span>
                    {tab.activeDot && (
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#C084FC]" />
                    )}
                  </button>
                );
              })}
            </div>

            {!selectedTextClip || !onUpdateTextAnim ? (
              <p className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs text-[var(--muted)]">
                {tr(
                  'Metin animasyonu uygulamak için zaman çizelgesinden bir metin katmanı seçin.',
                  'Select a text clip on the timeline to apply text animations.'
                )}
              </p>
            ) : (
              <>
                {/* Search & Quick Filter Bar for Text Animations */}
                <div className="space-y-1.5">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
                    <input
                      type="text"
                      value={textAnimQuery}
                      onChange={(e) => setTextAnimQuery(e.target.value)}
                      placeholder={tr('Metin animasyonu ara', 'Search text animation')}
                      className="min-h-[34px] w-full rounded-lg border border-[var(--line)] bg-[var(--inset)] pl-8 pr-8 text-[11px] font-semibold text-[var(--ink)] placeholder:text-[var(--muted)]/70 focus:border-[#A855F7] focus:outline-none"
                    />
                    {textAnimQuery && (
                      <button
                        type="button"
                        onClick={() => setTextAnimQuery('')}
                        aria-label={tr('Aramayı temizle', 'Clear search')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--muted)] hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {TEXT_ANIM_FILTER_CHIPS.map((chip) => {
                      const active = textAnimFilter === chip.id;
                      return (
                        <button
                          key={chip.id}
                          type="button"
                          onClick={() => setTextAnimFilter(chip.id)}
                          className={`min-h-[30px] shrink-0 whitespace-nowrap break-normal rounded-lg border px-2.5 text-[10.5px] font-bold transition-colors ${
                            active
                              ? 'border-[#A855F7] bg-[#A855F7]/22 text-white'
                              : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:border-white/20 hover:text-[var(--ink)]'
                          }`}
                        >
                          {tr(chip.labelTr, chip.labelEn)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {activeTextListCount === 0 ? (
                  <div className="flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs text-[var(--muted)]">
                    <span>{tr('Eşleşen metin animasyonu yok.', 'No matching text animations.')}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setTextAnimFilter('all');
                        setTextAnimQuery('');
                      }}
                      className="rounded-md border border-[#A855F7]/40 bg-[#A855F7]/15 px-2 py-1 text-[10.5px] font-bold text-[#E9D5FF]"
                    >
                      {tr('Temizle', 'Reset')}
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
                    {textAnimMode === 'in' &&
                      filteredTextIn.map((preset) => {
                        const active = currentTextIn === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              onUpdateTextAnim({
                                animation: preset.id,
                                animInDurationSec: currentTextInDur,
                              });
                              if (preset.id !== 'none') onPreviewTextAnimation?.('in');
                            }}
                            className={`group flex flex-col gap-1.5 rounded-xl border p-1.5 text-center transition-all ${
                              active
                                ? 'border-[#A855F7] bg-[#A855F7]/18 ring-1 ring-[#A855F7]'
                                : 'border-[var(--line)] bg-[var(--inset)] hover:border-white/20'
                            }`}
                          >
                            <div className="relative w-full">
                              {renderTextAnimStage(preset.id, preset.accent)}
                              <span
                                style={{color: preset.accent}}
                                className="font-mono-num absolute left-1 top-1 rounded bg-black/75 px-1 py-0.5 text-[7.5px] font-black tracking-wider backdrop-blur-sm"
                              >
                                {preset.tag}
                              </span>
                              {active && (
                                <span className="absolute right-1 top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#A855F7] text-white shadow">
                                  <Check className="h-2.5 w-2.5 stroke-[3]" />
                                </span>
                              )}
                            </div>
                            <span
                              className={`w-full text-balance break-normal px-0.5 text-[9.5px] font-bold leading-[1.2] sm:text-[10.5px] ${
                                active ? 'text-white' : 'text-[var(--muted)]'
                              }`}
                            >
                              {tr(preset.labelTr, preset.labelEn)}
                            </span>
                          </button>
                        );
                      })}

                    {textAnimMode === 'out' &&
                      filteredTextOut.map((preset) => {
                        const active = currentTextOut === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              onUpdateTextAnim({
                                animOut: preset.id,
                                animOutDurationSec: currentTextOutDur,
                              });
                              if (preset.id !== 'none') onPreviewTextAnimation?.('out');
                            }}
                            className={`group flex flex-col gap-1.5 rounded-xl border p-1.5 text-center transition-all ${
                              active
                                ? 'border-[#A855F7] bg-[#A855F7]/18 ring-1 ring-[#A855F7]'
                                : 'border-[var(--line)] bg-[var(--inset)] hover:border-white/20'
                            }`}
                          >
                            <div className="relative w-full">
                              {renderTextAnimStage(preset.id, preset.accent)}
                              <span
                                style={{color: preset.accent}}
                                className="font-mono-num absolute left-1 top-1 rounded bg-black/75 px-1 py-0.5 text-[7.5px] font-black tracking-wider backdrop-blur-sm"
                              >
                                {preset.tag}
                              </span>
                              {active && (
                                <span className="absolute right-1 top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#A855F7] text-white shadow">
                                  <Check className="h-2.5 w-2.5 stroke-[3]" />
                                </span>
                              )}
                            </div>
                            <span
                              className={`w-full text-balance break-normal px-0.5 text-[9.5px] font-bold leading-[1.2] sm:text-[10.5px] ${
                                active ? 'text-white' : 'text-[var(--muted)]'
                              }`}
                            >
                              {tr(preset.labelTr, preset.labelEn)}
                            </span>
                          </button>
                        );
                      })}

                    {textAnimMode === 'loop' &&
                      filteredTextLoop.map((preset) => {
                        const active = currentTextLoop === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              onUpdateTextAnim({
                                loopAnimation: preset.id,
                                loopAnimationSpeed: currentTextLoopSpeed,
                              });
                              if (preset.id !== 'none') onPreviewTextAnimation?.('loop');
                            }}
                            className={`group flex flex-col gap-1.5 rounded-xl border p-1.5 text-center transition-all ${
                              active
                                ? 'border-[#A855F7] bg-[#A855F7]/18 ring-1 ring-[#A855F7]'
                                : 'border-[var(--line)] bg-[var(--inset)] hover:border-white/20'
                            }`}
                          >
                            <div className="relative w-full">
                              {renderTextAnimStage(preset.id, preset.accent)}
                              <span
                                style={{color: preset.accent}}
                                className="font-mono-num absolute left-1 top-1 rounded bg-black/75 px-1 py-0.5 text-[7.5px] font-black tracking-wider backdrop-blur-sm"
                              >
                                {preset.tag}
                              </span>
                              {active && (
                                <span className="absolute right-1 top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#A855F7] text-white shadow">
                                  <Check className="h-2.5 w-2.5 stroke-[3]" />
                                </span>
                              )}
                            </div>
                            <span
                              className={`w-full text-balance break-normal px-0.5 text-[9.5px] font-bold leading-[1.2] sm:text-[10.5px] ${
                                active ? 'text-white' : 'text-[var(--muted)]'
                              }`}
                            >
                              {tr(preset.labelTr, preset.labelEn)}
                            </span>
                          </button>
                        );
                      })}
                  </div>
                )}

                {textAnimMode === 'in' && currentTextIn !== 'none' && (
                  <div className="space-y-1.5 rounded-xl border border-white/10 bg-black/25 px-3 py-2.5">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="text-[var(--muted)]">
                        {tr('Metin Giriş Süresi', 'Text In Duration')}
                      </span>
                      <span className="font-mono-num text-[#C084FC]">
                        {currentTextInDur.toFixed(1)}s
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label={tr('Metin Giriş Süresi', 'Text In Duration')}
                      min={0.15}
                      max={maxTextAnimDur}
                      step={0.05}
                      value={currentTextInDur}
                      onChange={(e) =>
                        onUpdateTextAnim({animInDurationSec: Number(e.target.value)})
                      }
                      style={{
                        '--nle-pct': `${Math.max(0, Math.min(100, ((currentTextInDur - 0.15) / Math.max(0.1, maxTextAnimDur - 0.15)) * 100))}%`,
                      } as React.CSSProperties}
                      className="morph-nle-range w-full"
                    />
                  </div>
                )}

                {textAnimMode === 'out' && currentTextOut !== 'none' && (
                  <div className="space-y-1.5 rounded-xl border border-white/10 bg-black/25 px-3 py-2.5">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="text-[var(--muted)]">
                        {tr('Metin Çıkış Süresi', 'Text Out Duration')}
                      </span>
                      <span className="font-mono-num text-[#C084FC]">
                        {currentTextOutDur.toFixed(1)}s
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label={tr('Metin Çıkış Süresi', 'Text Out Duration')}
                      min={0.15}
                      max={maxTextAnimDur}
                      step={0.05}
                      value={currentTextOutDur}
                      onChange={(e) =>
                        onUpdateTextAnim({animOutDurationSec: Number(e.target.value)})
                      }
                      style={{
                        '--nle-pct': `${Math.max(0, Math.min(100, ((currentTextOutDur - 0.15) / Math.max(0.1, maxTextAnimDur - 0.15)) * 100))}%`,
                      } as React.CSSProperties}
                      className="morph-nle-range w-full"
                    />
                  </div>
                )}

                {textAnimMode === 'loop' && currentTextLoop !== 'none' && (
                  <div className="space-y-1.5 rounded-xl border border-white/10 bg-black/25 px-3 py-2.5">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="text-[var(--muted)]">
                        {tr('Döngü Hızı', 'Loop Speed')}
                      </span>
                      <span className="font-mono-num text-[#C084FC]">
                        {currentTextLoopSpeed.toFixed(1)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label={tr('Döngü Hızı', 'Loop Speed')}
                      min={0.5}
                      max={2.5}
                      step={0.1}
                      value={currentTextLoopSpeed}
                      onChange={(e) =>
                        onUpdateTextAnim({loopAnimationSpeed: Number(e.target.value)})
                      }
                      style={{
                        '--nle-pct': `${Math.max(0, Math.min(100, ((currentTextLoopSpeed - 0.5) / 2.0) * 100))}%`,
                      } as React.CSSProperties}
                      className="morph-nle-range w-full"
                    />
                  </div>
                )}
              </>
            )}
          </>
        ) : (
          <>
            {/* Clip Animation Header + Preview + Reset */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <Wand2 className="h-3.5 w-3.5 shrink-0 text-[#38BDF8]" />
                <span className="break-normal text-xs font-extrabold text-[var(--ink)]">
                  {tr('Klip Animasyonları', 'Clip Animations')}
                </span>
                {selectedClip && (
                  <span className="truncate rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--muted)]">
                    {selectedClip.label}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {expFxApplyAllClips &&
                  canApplyAnimToAll &&
                  selectedClip &&
                  hasAnyClipAnim &&
                  onApplyAnimToAllClips && (
                    <button
                      type="button"
                      onClick={onApplyAnimToAllClips}
                      className="flex min-h-[36px] items-center gap-1 rounded-lg border border-emerald-400/45 bg-emerald-500/15 px-2.5 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25 active:scale-95"
                    >
                      <Layers className="h-3 w-3" />
                      <span>{tr('Tüm Kliplere Uygula', 'Apply All Clips')}</span>
                    </button>
                  )}
                {selectedClip && hasAnyClipAnim && (
                  <button
                    type="button"
                    onClick={() => onPreviewClipAnimation(animMode)}
                    className="flex min-h-[36px] items-center gap-1 rounded-lg border border-[#38BDF8]/50 bg-[#38BDF8]/15 px-2.5 text-[11px] font-bold text-[#7DD3FC] hover:bg-[#38BDF8]/25"
                  >
                    <Play className="h-3 w-3 fill-current" />
                    <span>{tr('Önizle', 'Preview')}</span>
                  </button>
                )}
                {selectedClip && hasAnyClipAnim && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClipAnim({
                        animIn: 'none',
                        animOut: 'none',
                        animCombo: 'none',
                      })
                    }
                    className="flex min-h-[36px] items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-[11px] font-bold text-[var(--muted)] hover:border-rose-400/50 hover:text-rose-300"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>{tr('Sıfırla', 'Reset')}</span>
                  </button>
                )}
              </div>
            </div>

            {/* CapCut-style 3-column In (56) / Out (55) / Combo (53) Switcher */}
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  {
                    id: 'in' as const,
                    labelTr: `İç (${CLIP_ANIM_IN_PRESETS.length - 1})`,
                    labelEn: `In (${CLIP_ANIM_IN_PRESETS.length - 1})`,
                    activeDot: currentAnimIn !== 'none',
                  },
                  {
                    id: 'out' as const,
                    labelTr: `Dış (${CLIP_ANIM_OUT_PRESETS.length - 1})`,
                    labelEn: `Out (${CLIP_ANIM_OUT_PRESETS.length - 1})`,
                    activeDot: currentAnimOut !== 'none',
                  },
                  {
                    id: 'combo' as const,
                    labelTr: `Karma (${CLIP_ANIM_COMBO_PRESETS.length - 1})`,
                    labelEn: `Combo (${CLIP_ANIM_COMBO_PRESETS.length - 1})`,
                    activeDot: currentAnimCombo !== 'none',
                  },
                ] as const
              ).map((tab) => {
                const isActive = animMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setAnimMode(tab.id)}
                    className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-extrabold transition-colors ${
                      isActive
                        ? 'border-[#38BDF8] bg-[#38BDF8]/18 text-white'
                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:border-white/20 hover:text-[var(--ink)]'
                    }`}
                  >
                    <span className="break-normal whitespace-nowrap">
                      {tr(tab.labelTr, tab.labelEn)}
                    </span>
                    {tab.activeDot && (
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#38BDF8]" />
                    )}
                  </button>
                );
              })}
            </div>

            {!selectedClip ? (
              <p className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs text-[var(--muted)]">
                {tr(
                  'Animasyon eklemek için zaman çizelgesinden bir video klibi seçin.',
                  'Select a video clip on the timeline to apply an animation.'
                )}
              </p>
            ) : (
              <>
                {/* Compact Search & Quick Filter Bar for 56+ Clip Animations */}
                <div className="space-y-1.5">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
                    <input
                      type="text"
                      value={clipAnimQuery}
                      onChange={(e) => setClipAnimQuery(e.target.value)}
                      placeholder={tr('Animasyon ara', 'Search animations')}
                      className="min-h-[34px] w-full rounded-lg border border-[var(--line)] bg-[var(--inset)] pl-8 pr-8 text-[11px] font-semibold text-[var(--ink)] placeholder:text-[var(--muted)]/70 focus:border-[#38BDF8] focus:outline-none"
                    />
                    {clipAnimQuery && (
                      <button
                        type="button"
                        onClick={() => setClipAnimQuery('')}
                        aria-label={tr('Aramayı temizle', 'Clear search')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--muted)] hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {CLIP_ANIM_FILTER_CHIPS.map((chip) => {
                      const active = clipAnimFilter === chip.id;
                      return (
                        <button
                          key={chip.id}
                          type="button"
                          onClick={() => setClipAnimFilter(chip.id)}
                          className={`min-h-[30px] shrink-0 whitespace-nowrap break-normal rounded-lg border px-2.5 text-[10.5px] font-bold transition-colors ${
                            active
                              ? 'border-[#38BDF8] bg-[#38BDF8]/20 text-white'
                              : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:border-white/20 hover:text-[var(--ink)]'
                          }`}
                        >
                          {tr(chip.labelTr, chip.labelEn)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Diğer 1: Sticky Top Duration / Intensity Bar for Clip Animations */}
                {expFxStickySlider &&
                  ((animMode === 'in' && currentAnimIn !== 'none') ||
                    (animMode === 'out' && currentAnimOut !== 'none') ||
                    (animMode === 'combo' && currentAnimCombo !== 'none')) && (
                    <div className="sticky top-0 z-20 flex min-h-[34px] items-center gap-2.5 rounded-lg border border-[#38BDF8]/40 bg-[var(--surface)]/95 px-2.5 py-1.5 shadow-sm backdrop-blur-md">
                      {animMode === 'in' && currentAnimIn !== 'none' && (
                        <>
                          <span className="shrink-0 whitespace-nowrap text-[10.5px] font-bold text-[var(--ink)]">
                            {tr('Giriş Süresi', 'In Duration')}
                          </span>
                          <input
                            type="range"
                            aria-label={tr('Giriş Süresi', 'In Duration')}
                            min={0.2}
                            max={maxAnimDur}
                            step={0.1}
                            value={currentInDur}
                            onChange={(e) =>
                              onUpdateClipAnim({animInDurationSec: Number(e.target.value)})
                            }
                            style={{
                              '--nle-pct': `${Math.max(0, Math.min(100, ((currentInDur - 0.2) / Math.max(0.1, maxAnimDur - 0.2)) * 100))}%`,
                            } as React.CSSProperties}
                            className="morph-nle-range min-w-0 flex-1"
                          />
                          <span className="font-mono-num min-w-[2.2rem] shrink-0 text-right text-[10.5px] font-bold text-[#38BDF8]">
                            {currentInDur.toFixed(1)}s
                          </span>
                        </>
                      )}
                      {animMode === 'out' && currentAnimOut !== 'none' && (
                        <>
                          <span className="shrink-0 whitespace-nowrap text-[10.5px] font-bold text-[var(--ink)]">
                            {tr('Çıkış Süresi', 'Out Duration')}
                          </span>
                          <input
                            type="range"
                            aria-label={tr('Çıkış Süresi', 'Out Duration')}
                            min={0.2}
                            max={maxAnimDur}
                            step={0.1}
                            value={currentOutDur}
                            onChange={(e) =>
                              onUpdateClipAnim({animOutDurationSec: Number(e.target.value)})
                            }
                            style={{
                              '--nle-pct': `${Math.max(0, Math.min(100, ((currentOutDur - 0.2) / Math.max(0.1, maxAnimDur - 0.2)) * 100))}%`,
                            } as React.CSSProperties}
                            className="morph-nle-range min-w-0 flex-1"
                          />
                          <span className="font-mono-num min-w-[2.2rem] shrink-0 text-right text-[10.5px] font-bold text-[#38BDF8]">
                            {currentOutDur.toFixed(1)}s
                          </span>
                        </>
                      )}
                      {animMode === 'combo' && currentAnimCombo !== 'none' && (
                        <>
                          <span className="shrink-0 whitespace-nowrap text-[10.5px] font-bold text-[var(--ink)]">
                            {tr('Yoğunluk', 'Intensity')}
                          </span>
                          <input
                            type="range"
                            aria-label={tr('Karma Yoğunluğu', 'Combo Intensity')}
                            min={20}
                            max={100}
                            step={5}
                            value={currentComboIntensity}
                            onChange={(e) =>
                              onUpdateClipAnim({animComboIntensity: Number(e.target.value)})
                            }
                            style={{
                              '--nle-pct': `${Math.max(0, Math.min(100, ((currentComboIntensity - 20) / 80) * 100))}%`,
                            } as React.CSSProperties}
                            className="morph-nle-range min-w-0 flex-1"
                          />
                          <span className="font-mono-num min-w-[2.2rem] shrink-0 text-right text-[10.5px] font-bold text-[#38BDF8]">
                            {currentComboIntensity}%
                          </span>
                        </>
                      )}
                    </div>
                  )}

                {/* Diğer 2: Favorite & Recent Clip Animations Quick Strip */}
                {expFxFavRecent && (() => {
                  const prefix = `${animMode}:`;
                  const modeFavIds = animFavs
                    .filter((k) => k.startsWith(prefix))
                    .map((k) => k.slice(prefix.length));
                  const modeRecIds = animRecents
                    .filter((k) => k.startsWith(prefix))
                    .map((k) => k.slice(prefix.length))
                    .filter((id) => !modeFavIds.includes(id));
                  const combinedIds = [...modeFavIds, ...modeRecIds].slice(0, 8);
                  if (combinedIds.length === 0) return null;
                  const catalog =
                    animMode === 'in'
                      ? CLIP_ANIM_IN_PRESETS
                      : animMode === 'out'
                        ? CLIP_ANIM_OUT_PRESETS
                        : CLIP_ANIM_COMBO_PRESETS;
                  return (
                    <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-400/25 bg-amber-500/[0.06] px-2.5 py-2">
                      <span className="flex items-center gap-1 text-[10px] font-extrabold text-amber-300">
                        <Star className="h-3 w-3 fill-amber-300" />
                        <span>{tr('Hızlı Seçim:', 'Quick:')}</span>
                      </span>
                      {combinedIds.map((pid) => {
                        const preset = catalog.find((p) => p.id === pid);
                        if (!preset) return null;
                        const isFav = modeFavIds.includes(pid);
                        const isCurrent =
                          (animMode === 'in' && currentAnimIn === pid) ||
                          (animMode === 'out' && currentAnimOut === pid) ||
                          (animMode === 'combo' && currentAnimCombo === pid);
                        return (
                          <button
                            key={pid}
                            type="button"
                            onClick={() => {
                              if (animMode === 'in') {
                                onUpdateClipAnim({
                                  animIn: pid as ClipAnimInPreset,
                                  animInDurationSec: currentInDur,
                                });
                                onPreviewClipAnimation('in');
                              } else if (animMode === 'out') {
                                onUpdateClipAnim({
                                  animOut: pid as ClipAnimOutPreset,
                                  animOutDurationSec: currentOutDur,
                                });
                                onPreviewClipAnimation('out');
                              } else {
                                onUpdateClipAnim({
                                  animCombo: pid as ClipAnimComboPreset,
                                  animComboIntensity: currentComboIntensity,
                                });
                                onPreviewClipAnimation('combo');
                              }
                            }}
                            className={`flex min-h-[28px] items-center gap-1 rounded-lg border px-2 text-[10.5px] font-bold transition-colors ${
                              isCurrent
                                ? 'border-[#38BDF8] bg-[#38BDF8]/25 text-white'
                                : 'border-white/15 bg-black/35 text-white/85 hover:border-amber-300/60'
                            }`}
                          >
                            {isFav && <Star className="h-2.5 w-2.5 fill-amber-300 text-amber-300" />}
                            <span>{tr(preset.labelTr, preset.labelEn)}</span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })()}

                {/* Visual Preset Cards Grid */}
                {activeClipListCount === 0 ? (
                  <div className="flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs text-[var(--muted)]">
                    <span>{tr('Eşleşen animasyon bulunamadı.', 'No matching animations found.')}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setClipAnimFilter('all');
                        setClipAnimQuery('');
                      }}
                      className="rounded-md border border-[#38BDF8]/40 bg-[#38BDF8]/15 px-2 py-1 text-[10.5px] font-bold text-[#7DD3FC]"
                    >
                      {tr('Temizle', 'Reset')}
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
                    {animMode === 'in' &&
                      filteredClipIn.map((preset) => {
                        const active = currentAnimIn === preset.id;
                        const favKey = `in:${preset.id}`;
                        const isFav = animFavs.includes(favKey);
                        return (
                          <div
                            key={preset.id}
                            className={`group relative flex flex-col rounded-xl border p-1.5 text-center transition-all ${
                              holdingCardKey === favKey
                                ? 'scale-[0.96] border-[#7DD3FC] bg-[#38BDF8]/22 ring-2 ring-[#38BDF8]/70'
                                : active
                                  ? 'border-[#38BDF8] bg-[#38BDF8]/16 ring-1 ring-[#38BDF8]'
                                  : 'border-[var(--line)] bg-[var(--inset)] hover:border-white/20'
                            }`}
                          >
                            <button
                              type="button"
                              onPointerDown={(e) => {
                                if (preset.id === 'none') return;
                                beginCardHoldDrag(
                                  e,
                                  {
                                    kind: 'anim',
                                    animGroup: 'in',
                                    animId: preset.id,
                                    label: tr(preset.labelTr, preset.labelEn),
                                    accent: preset.accent,
                                  },
                                  favKey
                                );
                              }}
                              onClick={() => {
                                if (suppressCardClickRef.current) return;
                                onUpdateClipAnim({
                                  animIn: preset.id,
                                  animInDurationSec: currentInDur,
                                });
                                pushAnimRecent(favKey);
                                if (preset.id !== 'none') onPreviewClipAnimation('in');
                              }}
                              className="flex flex-1 flex-col gap-1.5 text-center"
                            >
                              <div className="relative w-full">
                                {renderClipAnimStage(preset.id, preset.accent, previewThumbSrc)}
                                <span
                                  style={{color: preset.accent}}
                                  className="font-mono-num absolute left-1 top-1 rounded bg-black/75 px-1 py-0.5 text-[7.5px] font-black tracking-wider backdrop-blur-sm"
                                >
                                  {preset.tag}
                                </span>
                                {active && (
                                  <span className="absolute right-1 top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#38BDF8] text-[#08080A] shadow">
                                    <Check className="h-2.5 w-2.5 stroke-[3]" />
                                  </span>
                                )}
                              </div>
                              <span
                                className={`w-full text-balance break-normal px-0.5 text-[9.5px] font-bold leading-[1.2] sm:text-[10.5px] ${
                                  active ? 'text-white' : 'text-[var(--muted)]'
                                }`}
                              >
                                {tr(preset.labelTr, preset.labelEn)}
                              </span>
                            </button>
                            {expFxFavRecent && preset.id !== 'none' && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleAnimFav(favKey);
                                }}
                                aria-label={tr('Favoriye ekle', 'Toggle favorite')}
                                className="absolute bottom-6 left-2 flex h-5 w-5 items-center justify-center rounded-full border border-white/15 bg-black/75 text-white/75 hover:text-amber-300"
                              >
                                <Star
                                  className={`h-2.5 w-2.5 ${isFav ? 'fill-amber-300 text-amber-300' : ''}`}
                                />
                              </button>
                            )}
                          </div>
                        );
                      })}

                    {animMode === 'out' &&
                      filteredClipOut.map((preset) => {
                        const active = currentAnimOut === preset.id;
                        const favKey = `out:${preset.id}`;
                        const isFav = animFavs.includes(favKey);
                        return (
                          <div
                            key={preset.id}
                            className={`group relative flex flex-col rounded-xl border p-1.5 text-center transition-all ${
                              holdingCardKey === favKey
                                ? 'scale-[0.96] border-[#7DD3FC] bg-[#38BDF8]/22 ring-2 ring-[#38BDF8]/70'
                                : active
                                  ? 'border-[#38BDF8] bg-[#38BDF8]/16 ring-1 ring-[#38BDF8]'
                                  : 'border-[var(--line)] bg-[var(--inset)] hover:border-white/20'
                            }`}
                          >
                            <button
                              type="button"
                              onPointerDown={(e) => {
                                if (preset.id === 'none') return;
                                beginCardHoldDrag(
                                  e,
                                  {
                                    kind: 'anim',
                                    animGroup: 'out',
                                    animId: preset.id,
                                    label: tr(preset.labelTr, preset.labelEn),
                                    accent: preset.accent,
                                  },
                                  favKey
                                );
                              }}
                              onClick={() => {
                                if (suppressCardClickRef.current) return;
                                onUpdateClipAnim({
                                  animOut: preset.id,
                                  animOutDurationSec: currentOutDur,
                                });
                                pushAnimRecent(favKey);
                                if (preset.id !== 'none') onPreviewClipAnimation('out');
                              }}
                              className="flex flex-1 flex-col gap-1.5 text-center"
                            >
                              <div className="relative w-full">
                                {renderClipAnimStage(preset.id, preset.accent, previewThumbSrc)}
                                <span
                                  style={{color: preset.accent}}
                                  className="font-mono-num absolute left-1 top-1 rounded bg-black/75 px-1 py-0.5 text-[7.5px] font-black tracking-wider backdrop-blur-sm"
                                >
                                  {preset.tag}
                                </span>
                                {active && (
                                  <span className="absolute right-1 top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#38BDF8] text-[#08080A] shadow">
                                    <Check className="h-2.5 w-2.5 stroke-[3]" />
                                  </span>
                                )}
                              </div>
                              <span
                                className={`w-full text-balance break-normal px-0.5 text-[9.5px] font-bold leading-[1.2] sm:text-[10.5px] ${
                                  active ? 'text-white' : 'text-[var(--muted)]'
                                }`}
                              >
                                {tr(preset.labelTr, preset.labelEn)}
                              </span>
                            </button>
                            {expFxFavRecent && preset.id !== 'none' && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleAnimFav(favKey);
                                }}
                                aria-label={tr('Favoriye ekle', 'Toggle favorite')}
                                className="absolute bottom-6 left-2 flex h-5 w-5 items-center justify-center rounded-full border border-white/15 bg-black/75 text-white/75 hover:text-amber-300"
                              >
                                <Star
                                  className={`h-2.5 w-2.5 ${isFav ? 'fill-amber-300 text-amber-300' : ''}`}
                                />
                              </button>
                            )}
                          </div>
                        );
                      })}

                    {animMode === 'combo' &&
                      filteredClipCombo.map((preset) => {
                        const active = currentAnimCombo === preset.id;
                        const favKey = `combo:${preset.id}`;
                        const isFav = animFavs.includes(favKey);
                        return (
                          <div
                            key={preset.id}
                            className={`group relative flex flex-col rounded-xl border p-1.5 text-center transition-all ${
                              holdingCardKey === favKey
                                ? 'scale-[0.96] border-[#7DD3FC] bg-[#38BDF8]/22 ring-2 ring-[#38BDF8]/70'
                                : active
                                  ? 'border-[#38BDF8] bg-[#38BDF8]/16 ring-1 ring-[#38BDF8]'
                                  : 'border-[var(--line)] bg-[var(--inset)] hover:border-white/20'
                            }`}
                          >
                            <button
                              type="button"
                              onPointerDown={(e) => {
                                if (preset.id === 'none') return;
                                beginCardHoldDrag(
                                  e,
                                  {
                                    kind: 'anim',
                                    animGroup: 'combo',
                                    animId: preset.id,
                                    label: tr(preset.labelTr, preset.labelEn),
                                    accent: preset.accent,
                                  },
                                  favKey
                                );
                              }}
                              onClick={() => {
                                if (suppressCardClickRef.current) return;
                                onUpdateClipAnim({
                                  animCombo: preset.id,
                                  animComboIntensity: currentComboIntensity,
                                });
                                pushAnimRecent(favKey);
                                if (preset.id !== 'none') onPreviewClipAnimation('combo');
                              }}
                              className="flex flex-1 flex-col gap-1.5 text-center"
                            >
                              <div className="relative w-full">
                                {renderClipAnimStage(preset.id, preset.accent, previewThumbSrc)}
                                <span
                                  style={{color: preset.accent}}
                                  className="font-mono-num absolute left-1 top-1 rounded bg-black/75 px-1 py-0.5 text-[7.5px] font-black tracking-wider backdrop-blur-sm"
                                >
                                  {preset.tag}
                                </span>
                                {active && (
                                  <span className="absolute right-1 top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#38BDF8] text-[#08080A] shadow">
                                    <Check className="h-2.5 w-2.5 stroke-[3]" />
                                  </span>
                                )}
                              </div>
                              <span
                                className={`w-full text-balance break-normal px-0.5 text-[9.5px] font-bold leading-[1.2] sm:text-[10.5px] ${
                                  active ? 'text-white' : 'text-[var(--muted)]'
                                }`}
                              >
                                {tr(preset.labelTr, preset.labelEn)}
                              </span>
                            </button>
                            {expFxFavRecent && preset.id !== 'none' && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleAnimFav(favKey);
                                }}
                                aria-label={tr('Favoriye ekle', 'Toggle favorite')}
                                className="absolute bottom-6 left-2 flex h-5 w-5 items-center justify-center rounded-full border border-white/15 bg-black/75 text-white/75 hover:text-amber-300"
                              >
                                <Star
                                  className={`h-2.5 w-2.5 ${isFav ? 'fill-amber-300 text-amber-300' : ''}`}
                                />
                              </button>
                            )}
                          </div>
                        );
                      })}
                  </div>
                )}

                {/* Duration / Intensity Control (shown inline when sticky top slider is off) */}
                {!expFxStickySlider && animMode === 'in' && currentAnimIn !== 'none' && (
                  <div className="flex min-h-[34px] items-center gap-2.5 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1.5">
                    <span className="shrink-0 whitespace-nowrap text-[10.5px] font-bold text-[var(--muted)]">
                      {tr('Giriş Süresi', 'In Duration')}
                    </span>
                    <input
                      type="range"
                      aria-label={tr('Giriş Süresi', 'In Duration')}
                      min={0.2}
                      max={maxAnimDur}
                      step={0.1}
                      value={currentInDur}
                      onChange={(e) =>
                        onUpdateClipAnim({animInDurationSec: Number(e.target.value)})
                      }
                      style={{
                        '--nle-pct': `${Math.max(0, Math.min(100, ((currentInDur - 0.2) / Math.max(0.1, maxAnimDur - 0.2)) * 100))}%`,
                      } as React.CSSProperties}
                      className="morph-nle-range min-w-0 flex-1"
                    />
                    <span className="font-mono-num min-w-[2.2rem] shrink-0 text-right text-[10.5px] font-bold text-[#38BDF8]">
                      {currentInDur.toFixed(1)}s
                    </span>
                  </div>
                )}

                {!expFxStickySlider && animMode === 'out' && currentAnimOut !== 'none' && (
                  <div className="flex min-h-[34px] items-center gap-2.5 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1.5">
                    <span className="shrink-0 whitespace-nowrap text-[10.5px] font-bold text-[var(--muted)]">
                      {tr('Çıkış Süresi', 'Out Duration')}
                    </span>
                    <input
                      type="range"
                      aria-label={tr('Çıkış Süresi', 'Out Duration')}
                      min={0.2}
                      max={maxAnimDur}
                      step={0.1}
                      value={currentOutDur}
                      onChange={(e) =>
                        onUpdateClipAnim({animOutDurationSec: Number(e.target.value)})
                      }
                      style={{
                        '--nle-pct': `${Math.max(0, Math.min(100, ((currentOutDur - 0.2) / Math.max(0.1, maxAnimDur - 0.2)) * 100))}%`,
                      } as React.CSSProperties}
                      className="morph-nle-range min-w-0 flex-1"
                    />
                    <span className="font-mono-num min-w-[2.2rem] shrink-0 text-right text-[10.5px] font-bold text-[#38BDF8]">
                      {currentOutDur.toFixed(1)}s
                    </span>
                  </div>
                )}

                {!expFxStickySlider && animMode === 'combo' && currentAnimCombo !== 'none' && (
                  <div className="flex min-h-[34px] items-center gap-2.5 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1.5">
                    <span className="shrink-0 whitespace-nowrap text-[10.5px] font-bold text-[var(--muted)]">
                      {tr('Yoğunluk', 'Intensity')}
                    </span>
                    <input
                      type="range"
                      aria-label={tr('Karma Yoğunluğu', 'Combo Intensity')}
                      min={20}
                      max={100}
                      step={5}
                      value={currentComboIntensity}
                      onChange={(e) =>
                        onUpdateClipAnim({animComboIntensity: Number(e.target.value)})
                      }
                      style={{
                        '--nle-pct': `${Math.max(0, Math.min(100, ((currentComboIntensity - 20) / 80) * 100))}%`,
                      } as React.CSSProperties}
                      className="morph-nle-range min-w-0 flex-1"
                    />
                    <span className="font-mono-num min-w-[2.2rem] shrink-0 text-right text-[10.5px] font-bold text-[#38BDF8]">
                      {currentComboIntensity}%
                    </span>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    );
  }

  // section === 'effects'
  return (
    <div className="space-y-2.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#A855F7]" />
          <span className="break-normal text-xs font-extrabold text-[var(--ink)]">
            {replacingFxClipLabel
              ? tr(`Efekti Değiştir: ${replacingFxClipLabel}`, `Swap FX: ${replacingFxClipLabel}`)
              : tr('Video Efektleri', 'Video Effects')}
          </span>
          <span className="font-mono-num rounded-md border border-[#A855F7]/30 bg-[#A855F7]/12 px-1.5 py-0.5 text-[9.5px] font-bold text-[#D8B4FE]">
            {VISUAL_FX_PRESETS.length - 1}
          </span>
          {resolvedFxCount > 0 && (
            <button
              type="button"
              onClick={() => setShowFxStack((prev) => !prev)}
              aria-expanded={showFxStack}
              className={`font-mono-num flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[9.5px] font-bold transition-colors ${
                showFxStack
                  ? 'border-[#A855F7] bg-[#A855F7]/25 text-white'
                  : 'border-white/15 bg-white/[0.06] text-white/80 hover:border-[#A855F7]/60 hover:text-white'
              }`}
              title={tr('Aktif FX katmanlarını göster/gizle', 'Show/hide active FX layers')}
            >
              <Layers className="h-2.5 w-2.5 text-[#C084FC]" />
              <span>{resolvedFxCount} FX</span>
              {showFxStack ? (
                <ChevronUp className="h-2.5 w-2.5" />
              ) : (
                <ChevronDown className="h-2.5 w-2.5" />
              )}
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {replacingFxClipLabel && onCancelReplaceFx && (
            <button
              type="button"
              onClick={onCancelReplaceFx}
              className="flex min-h-[32px] items-center gap-1 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 text-[11px] font-bold text-white/80 transition-colors hover:border-white/30 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
              <span>{tr('İptal', 'Cancel')}</span>
            </button>
          )}
          {canInsertFx && activeVisualFx !== 'none' && !replacingFxClipLabel && (
            <button
              type="button"
              onClick={() => handleInsertFx(activeVisualFx)}
              className="flex min-h-[32px] items-center gap-1 rounded-lg border border-[#A855F7]/55 bg-[#A855F7]/20 px-2.5 text-[11px] font-extrabold text-[#E9D5FF] transition-colors hover:bg-[#A855F7]/30 active:scale-95"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{tr('Efekt Ekle', 'Add FX')}</span>
            </button>
          )}
          {(activeVisualFx !== 'none' || resolvedFxCount > 0) && !replacingFxClipLabel && (
            <button
              type="button"
              onClick={() => {
                if (onClearAllFx) {
                  onClearAllFx();
                } else {
                  onSelectVisualFx('none');
                }
              }}
              className="flex min-h-[32px] items-center gap-1 rounded-lg border border-rose-400/35 bg-rose-500/10 px-2.5 text-[11px] font-bold text-rose-300 transition-colors hover:border-rose-400/60 hover:bg-rose-500/20"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>
                {resolvedFxCount > 1 || (resolvedFxCount > 0 && activeVisualFx !== 'none')
                  ? tr('Tümünü Kaldır', 'Clear All')
                  : tr('Kaldır', 'Clear')}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Inline Quick Active FX Strip so added FX clips are immediately editable & deletable in 1 tap */}
      {fxClips && fxClips.length > 0 && !showFxStack && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#A855F7]/25 bg-[#0B0A12]/80 px-2 py-1.5">
          {fxClips.map((clip) => {
            const meta = VISUAL_FX_META_LOOKUP.get(clip.effectId);
            const displayLabel =
              clip.label || (meta ? tr(meta.labelTr, meta.labelEn) : clip.effectId);
            return (
              <div
                key={clip.id}
                className="flex items-center overflow-hidden rounded-lg border border-[#A855F7]/35 bg-[#A855F7]/12 text-[10.5px] font-bold text-[#F3E8FF]"
              >
                <button
                  type="button"
                  onClick={() => onSelectFxClip?.(clip.id)}
                  title={tr('Efekti düzenle', 'Edit FX')}
                  className="flex min-h-[28px] items-center gap-1.5 px-2 py-0.5 hover:bg-[#A855F7]/20"
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{backgroundColor: meta?.accent ?? '#A855F7'}}
                  />
                  <span className="max-w-[110px] truncate">{displayLabel}</span>
                  <span className="font-mono-num text-[9.5px] text-[#D8B4FE]">
                    {Math.round(clip.intensity)}%
                  </span>
                </button>
                {onDeleteFxClip && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteFxClip(clip.id);
                    }}
                    aria-label={tr(`${displayLabel} efektini sil`, `Delete ${displayLabel} FX`)}
                    title={tr('Efekti sil', 'Delete FX')}
                    className="flex min-h-[28px] min-w-[28px] items-center justify-center border-l border-[#A855F7]/30 text-white/70 transition-colors hover:bg-rose-500/20 hover:text-rose-300"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Expandable Active FX Stack Manager */}
      {showFxStack && resolvedFxCount > 0 && (
        <div className="space-y-1.5 rounded-xl border border-[#A855F7]/30 bg-[#0B0A12]/90 p-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-[#E9D5FF]">
              <Layers className="h-3.5 w-3.5 text-[#A855F7]" />
              <span>{tr('Aktif FX Katmanları', 'Active FX Layers')}</span>
            </div>
            <span className="text-[10px] font-semibold text-[var(--muted)]">
              {tr('Düzenlemek için dokunun', 'Tap to edit')}
            </span>
          </div>
          {fxClips && fxClips.length > 0 ? (
            <div className="max-h-40 space-y-1 overflow-y-auto pr-0.5">
              {fxClips.map((clip) => {
                const meta = VISUAL_FX_META_LOOKUP.get(clip.effectId);
                const endSec = clip.timelineStart + clip.durationSec;
                const displayLabel =
                  clip.label ||
                  (meta ? tr(meta.labelTr, meta.labelEn) : clip.effectId);
                return (
                  <div
                    key={clip.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1.5 transition-colors hover:border-[#A855F7]/50 hover:bg-[#A855F7]/10"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectFxClip?.(clip.id)}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-white/15"
                        style={{backgroundColor: meta?.accent ?? '#A855F7'}}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[11px] font-bold text-white">
                          {displayLabel}
                        </div>
                        <div className="font-mono-num text-[9.5px] font-semibold text-[var(--muted)]">
                          {clip.timelineStart.toFixed(1)}s – {endSec.toFixed(1)}s
                        </div>
                      </div>
                      <span className="font-mono-num shrink-0 rounded border border-[#A855F7]/30 bg-[#A855F7]/15 px-1.5 py-0.5 text-[9.5px] font-bold text-[#D8B4FE]">
                        {Math.round(clip.intensity)}%
                      </span>
                    </button>
                    {onDeleteFxClip && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteFxClip(clip.id);
                        }}
                        aria-label={tr(`${displayLabel} efektini sil`, `Delete ${displayLabel} FX`)}
                        title={tr('Efekti sil', 'Delete FX')}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/10 bg-white/[0.04] text-[var(--muted)] transition-colors hover:border-rose-400/60 hover:bg-rose-500/15 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-[11px] text-[var(--muted)]">
              {tr(
                `Zaman çizelgesinde ${resolvedFxCount} aktif efekt katmanı bulunuyor.`,
                `${resolvedFxCount} active FX layers on the timeline.`
              )}
            </p>
          )}
        </div>
      )}

      {/* Wrapped FX Insertion Mode Selector (Zero Right-Edge Clipping) */}
      {canInsertFx && !replacingFxClipLabel && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-black/25 px-2 py-1.5">
          <span className="shrink-0 text-[10.5px] font-extrabold text-[var(--muted)]">
            {tr('Ekleme:', 'Insert:')}
          </span>
          <div className="flex flex-1 flex-wrap items-center gap-1">
            {FX_INSERT_MODES.map((m) => {
              const active = fxInsertMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setFxInsertMode(m.id)}
                  className={`min-h-[28px] shrink-0 whitespace-nowrap break-normal rounded-md border px-2 text-[10.5px] font-bold transition-colors ${
                    active
                      ? 'border-[#A855F7] bg-[#A855F7]/25 text-white'
                      : 'border-white/10 bg-white/[0.03] text-[var(--muted)] hover:border-white/20 hover:text-white'
                  }`}
                >
                  {tr(m.labelTr, m.labelEn)}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Compact Search Input + Clean Wrapped Category Chips (Zero Left/Right Clipping) */}
      <div className="space-y-1.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
          <input
            type="text"
            value={fxQuery}
            onChange={(e) => setFxQuery(e.target.value)}
            placeholder={tr('Efekt ara', 'Search effects')}
            className="min-h-[34px] w-full rounded-lg border border-[var(--line)] bg-[var(--inset)] pl-8 pr-8 text-[11px] font-semibold text-[var(--ink)] placeholder:text-[var(--muted)]/70 focus:border-[#A855F7] focus:outline-none"
          />
          {fxQuery && (
            <button
              type="button"
              onClick={() => setFxQuery('')}
              aria-label={tr('Aramayı temizle', 'Clear search')}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--muted)] hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {(() => {
          const COMPACT_CAT_COUNT = 8;
          const visibleCategories = showAllFxCategories
            ? VISUAL_FX_CATEGORIES
            : VISUAL_FX_CATEGORIES.filter(
                (cat, idx) => idx < COMPACT_CAT_COUNT || cat.id === fxCategory
              );
          const hiddenCount = Math.max(0, VISUAL_FX_CATEGORIES.length - visibleCategories.length);
          return (
            <div className="flex flex-wrap items-center gap-1.5">
              {visibleCategories.map((cat) => {
                const active = fxCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setFxCategory(cat.id)}
                    className={`min-h-[32px] shrink-0 whitespace-nowrap break-normal rounded-lg border px-2.5 text-[11px] font-bold transition-colors ${
                      active
                        ? 'border-[#A855F7] bg-[#A855F7]/20 text-white'
                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:border-white/20 hover:text-[var(--ink)]'
                    }`}
                  >
                    {tr(cat.labelTr, cat.labelEn)}
                  </button>
                );
              })}
              {VISUAL_FX_CATEGORIES.length > COMPACT_CAT_COUNT && (
                <button
                  type="button"
                  onClick={() => setShowAllFxCategories((prev) => !prev)}
                  aria-expanded={showAllFxCategories}
                  className="flex min-h-[32px] shrink-0 items-center gap-1 whitespace-nowrap break-normal rounded-lg border border-[#A855F7]/40 bg-[#A855F7]/12 px-2.5 text-[11px] font-bold text-[#E9D5FF] transition-colors hover:bg-[#A855F7]/22"
                >
                  <span>
                    {showAllFxCategories
                      ? tr('Daha Az', 'Less')
                      : `+${hiddenCount} ${tr('Kategori', 'More')}`}
                  </span>
                  {showAllFxCategories ? (
                    <ChevronUp className="h-3 w-3" />
                  ) : (
                    <ChevronDown className="h-3 w-3" />
                  )}
                </button>
              )}
            </div>
          );
        })()}
      </div>

      {/* Diğer 1: Sticky Top FX Intensity Control Bar */}
      {expFxStickySlider && (activeVisualFx !== 'none' || Boolean(activeTimelineFxClip)) && (
        <div className="sticky top-0 z-20 flex min-h-[34px] items-center gap-2.5 rounded-lg border border-[#A855F7]/45 bg-[var(--surface)]/95 px-2.5 py-1.5 shadow-sm backdrop-blur-md">
          <span className="shrink-0 whitespace-nowrap text-[10.5px] font-bold text-[var(--ink)]">
            {activeTimelineFxClip ? activeTimelineFxClip.label : tr('Yoğunluk', 'Intensity')}
          </span>
          <input
            type="range"
            aria-label={tr('Efekt Yoğunluğu', 'FX Intensity')}
            min={10}
            max={100}
            step={5}
            value={activeTimelineFxClip ? activeTimelineFxClip.intensity : visualFxIntensity}
            onChange={(e) => {
              const val = Number(e.target.value);
              if (activeTimelineFxClip && onChangeFxClipIntensity) {
                onChangeFxClipIntensity(activeTimelineFxClip.id, val);
              } else {
                onChangeVisualFxIntensity(val);
              }
            }}
            style={{
              '--nle-pct': `${Math.max(
                0,
                Math.min(
                  100,
                  (((activeTimelineFxClip ? activeTimelineFxClip.intensity : visualFxIntensity) - 10) /
                    90) *
                    100
                )
              )}%`,
            } as React.CSSProperties}
            className="morph-nle-range min-w-0 flex-1"
          />
          <span className="font-mono-num min-w-[2.2rem] shrink-0 text-right text-[10.5px] font-bold text-[#C084FC]">
            {Math.round(activeTimelineFxClip ? activeTimelineFxClip.intensity : visualFxIntensity)}%
          </span>
        </div>
      )}

      {/* Diğer 2: Favorite & Recent Video Effects Quick Strip */}
      {expFxFavRecent && (() => {
        const combined = [...fxFavs, ...fxRecents.filter((id) => !fxFavs.includes(id))].slice(0, 8);
        if (combined.length === 0) return null;
        return (
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-400/25 bg-amber-500/[0.06] px-2.5 py-2">
            <span className="flex items-center gap-1 text-[10px] font-extrabold text-amber-300">
              <Star className="h-3 w-3 fill-amber-300" />
              <span>{tr('Favori / Son:', 'Fav / Recent:')}</span>
            </span>
            {combined.map((fid) => {
              const meta = VISUAL_FX_META_LOOKUP.get(fid as VideoVisualFxPreset);
              if (!meta || meta.id === 'none') return null;
              const isFav = fxFavs.includes(fid);
              const isActive =
                activeVisualFx === meta.id || activeFxEffectIds.has(meta.id);
              return (
                <button
                  key={meta.id}
                  type="button"
                  onClick={() => {
                    pushFxRecent(meta.id);
                    onSelectVisualFx(meta.id, fxInsertMode);
                  }}
                  className={`flex min-h-[28px] items-center gap-1 rounded-lg border px-2 text-[10.5px] font-bold transition-colors ${
                    isActive
                      ? 'border-[#A855F7] bg-[#A855F7]/28 text-white'
                      : 'border-white/15 bg-black/35 text-white/85 hover:border-amber-300/60'
                  }`}
                >
                  {isFav && <Star className="h-2.5 w-2.5 fill-amber-300 text-amber-300" />}
                  <span>{tr(meta.labelTr, meta.labelEn)}</span>
                </button>
              );
            })}
          </div>
        );
      })()}

      {/* 89 Visual FX Live Preview Cards with Distinct Overlays */}
      {filteredVisualFx.length === 0 ? (
        <div className="flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs text-[var(--muted)]">
          <span>{tr('Eşleşen efekt bulunamadı.', 'No matching effects found.')}</span>
          <button
            type="button"
            onClick={() => {
              setFxCategory('all');
              setFxQuery('');
            }}
            className="rounded-md border border-[#A855F7]/40 bg-[#A855F7]/15 px-2 py-1 text-[10.5px] font-bold text-[#E9D5FF]"
          >
            {tr('Temizle', 'Reset')}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
          {filteredVisualFx.map((fxItem) => {
            const active =
              fxItem.id === 'none'
                ? activeVisualFx === 'none' && resolvedFxCount === 0
                : activeVisualFx === fxItem.id || activeFxEffectIds.has(fxItem.id);
            const isFav = fxFavs.includes(fxItem.id);
            const approxTooltip = fxItem.approximationNote
              ? fxItem.approximationNote
              : fxItem.requiresSegmentation
                ? tr('Stilize yaklaşım (segmentasyonsuz)', 'Stylized approximation')
                : undefined;
            return (
              <div
                key={fxItem.id}
                className={`group relative flex flex-col overflow-hidden rounded-xl border transition-all ${
                  holdingCardKey === `fx:${fxItem.id}`
                    ? 'scale-[0.96] border-[#D8B4FE] bg-[#A855F7]/24 ring-2 ring-[#C084FC]/80'
                    : active
                      ? 'border-[#A855F7] bg-[#A855F7]/15 ring-1 ring-[#A855F7]'
                      : 'border-[var(--line)] bg-[var(--inset)] hover:border-white/20'
                }`}
              >
                <button
                  type="button"
                  title={approxTooltip}
                  onPointerDown={(e) => {
                    if (fxItem.id === 'none' || replacingFxClipLabel) return;
                    beginCardHoldDrag(
                      e,
                      {
                        kind: 'fx',
                        fxId: fxItem.id,
                        label: tr(fxItem.labelTr, fxItem.labelEn),
                        accent: fxItem.accent,
                      },
                      `fx:${fxItem.id}`
                    );
                  }}
                  onClick={() => {
                    if (suppressCardClickRef.current) return;
                    if (fxItem.id === 'none' && !replacingFxClipLabel && onClearAllFx) {
                      onClearAllFx();
                    } else {
                      pushFxRecent(fxItem.id);
                      onSelectVisualFx(fxItem.id, fxInsertMode);
                    }
                  }}
                  className="flex flex-1 flex-col text-left"
                >
                  <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-black">
                    <img
                      src={previewThumbSrc}
                      alt={tr(fxItem.labelTr, fxItem.labelEn)}
                      style={{filter: fxItem.previewFilter}}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      draggable={false}
                    />
                    {renderFxCardOverlay(fxItem)}
                    <span
                      style={{color: fxItem.accent}}
                      className="font-mono-num absolute bottom-1 left-1 rounded bg-black/75 px-1 py-0.5 text-[7.5px] font-black tracking-wider backdrop-blur-sm"
                    >
                      {fxItem.tag}
                    </span>
                    {(fxItem.requiresSegmentation || fxItem.approximationNote) && (
                      <span
                        title={approxTooltip}
                        className="absolute left-1 top-1 rounded bg-black/75 px-1 py-0.5 text-[7px] font-bold uppercase tracking-wider text-amber-300/90 backdrop-blur-sm"
                      >
                        FX~
                      </span>
                    )}
                    {active && (
                      <span className="absolute right-1 top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#A855F7] text-white shadow">
                        <Check className="h-2.5 w-2.5" />
                      </span>
                    )}
                  </div>
                  <span
                    className={`w-full text-balance break-normal px-1 py-1 text-center text-[9.5px] font-bold leading-[1.2] sm:text-[10px] ${
                      active ? 'text-[#D8B4FE]' : 'text-[var(--muted)]'
                    }`}
                  >
                    {tr(fxItem.labelTr, fxItem.labelEn)}
                  </span>
                </button>

                {/* Diğer 2: Favorite Star Button */}
                {expFxFavRecent && fxItem.id !== 'none' && !replacingFxClipLabel && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFxFav(fxItem.id);
                    }}
                    aria-label={tr('Favoriye ekle', 'Toggle favorite')}
                    title={tr('Favoriye ekle', 'Toggle favorite')}
                    className="absolute left-1 top-1 flex h-5.5 w-5.5 items-center justify-center rounded-full border border-white/15 bg-black/75 text-white/75 backdrop-blur-sm hover:text-amber-300"
                  >
                    <Star className={`h-3 w-3 ${isFav ? 'fill-amber-300 text-amber-300' : ''}`} />
                  </button>
                )}

                {/* 1-tap Stack Additional FX Clip onto Timeline Lane */}
                {canInsertFx && fxItem.id !== 'none' && !replacingFxClipLabel && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      pushFxRecent(fxItem.id);
                      handleInsertFx(fxItem.id);
                    }}
                    title={tr('Zaman çizelgesine katman olarak ekle', 'Stack FX layer on timeline')}
                    aria-label={tr(
                      `${fxItem.labelTr} efektini zaman çizelgesine ekle`,
                      `Add ${fxItem.labelEn} to FX timeline`
                    )}
                    className="absolute bottom-6 right-1 flex h-6 w-6 items-center justify-center rounded-full border border-[#A855F7]/70 bg-[#121216]/90 text-[#D8B4FE] shadow-md backdrop-blur-sm transition-transform hover:bg-[#A855F7] hover:text-white active:scale-90"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {!expFxStickySlider && (activeVisualFx !== 'none' || Boolean(activeTimelineFxClip)) && (
        <div className="flex min-h-[34px] items-center gap-2.5 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1.5">
          <span className="shrink-0 whitespace-nowrap text-[10.5px] font-bold text-[var(--muted)]">
            {activeTimelineFxClip ? activeTimelineFxClip.label : tr('Yoğunluk', 'Intensity')}
          </span>
          <input
            type="range"
            aria-label={tr('Efekt Yoğunluğu', 'FX Intensity')}
            min={10}
            max={100}
            step={5}
            value={activeTimelineFxClip ? activeTimelineFxClip.intensity : visualFxIntensity}
            onChange={(e) => {
              const val = Number(e.target.value);
              if (activeTimelineFxClip && onChangeFxClipIntensity) {
                onChangeFxClipIntensity(activeTimelineFxClip.id, val);
              } else {
                onChangeVisualFxIntensity(val);
              }
            }}
            style={{
              '--nle-pct': `${Math.max(
                0,
                Math.min(
                  100,
                  (((activeTimelineFxClip ? activeTimelineFxClip.intensity : visualFxIntensity) - 10) /
                    90) *
                    100
                )
              )}%`,
            } as React.CSSProperties}
            className="morph-nle-range min-w-0 flex-1"
          />
          <span className="font-mono-num min-w-[2.2rem] shrink-0 text-right text-[10.5px] font-bold text-[#C084FC]">
            {Math.round(activeTimelineFxClip ? activeTimelineFxClip.intensity : visualFxIntensity)}%
          </span>
        </div>
      )}
    </div>
  );
};

export const ClipAnimationFxPanel = React.memo(ClipAnimationFxPanelInner);
ClipAnimationFxPanel.displayName = 'ClipAnimationFxPanel';
