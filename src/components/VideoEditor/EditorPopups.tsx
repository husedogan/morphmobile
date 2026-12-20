import React from 'react';
import {createPortal} from 'react-dom';
import {
  ArrowUpDown,
  AudioLines,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Film,
  Gauge,
  Layers,
  Scissors,
  Share,
  SlidersHorizontal,
  Sparkles,
  Stamp,
  Trash2,
  Type,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  ClipTransitionType,
  NleProjectState,
  TimelineAudioClip,
  TimelineTextClip,
  TimelineVideoClip,
  audioClipTimelineDuration,
  clipTimelineDuration,
  formatSecondsShort,
  getClipTrackIndex,
  isClipPipOverlay,
} from '../../engine/videoTimelineEngine';
import {formatBytes} from '../../data/models';
import {checkExportMemoryRisk} from '../../engine/deviceGuard';
import {hasNativeFfmpeg, isNativeApp} from '../../engine/nativeBridge';

export const VIDEO_TRANSITION_OPTIONS: Array<{
  id: ClipTransitionType;
  labelTr: string;
  labelEn: string;
}> = [
  {id: 'none', labelTr: 'Geçiş Yok', labelEn: 'No Transition'},
  {id: 'fade', labelTr: 'Kararma (Fade)', labelEn: 'Fade Black'},
  {id: 'dissolve', labelTr: 'Erime (Dissolve)', labelEn: 'Cross Dissolve'},
  {id: 'slide', labelTr: 'Kaydırma (Slide)', labelEn: 'Slide Left'},
  {id: 'wipe', labelTr: 'Silme (Wipe)', labelEn: 'Wipe'},
  {id: 'zoom', labelTr: 'Yakınlaşma', labelEn: 'Zoom In'},
  {id: 'blur', labelTr: 'Yumuşak Geçiş', labelEn: 'Smooth Blur'},
];

export const AUDIO_TRANSITION_OPTIONS: Array<{
  id: ClipTransitionType;
  labelTr: string;
  labelEn: string;
}> = [
  {id: 'none', labelTr: 'Geçiş Yok', labelEn: 'No Transition'},
  {id: 'dissolve', labelTr: 'Yumuşak Crossfade', labelEn: 'Smooth Crossfade'},
  {id: 'fade', labelTr: 'Fade In / Out', labelEn: 'Fade In / Out'},
  {id: 'blur', labelTr: 'Uzun Yumuşak Erime', labelEn: 'Long Soft Blend'},
];

export const TEXT_TRANSITION_OPTIONS: Array<{
  id: ClipTransitionType;
  labelTr: string;
  labelEn: string;
}> = [
  {id: 'none', labelTr: 'Geçiş Yok', labelEn: 'No Transition'},
  {id: 'fade', labelTr: 'Belirerek (Fade)', labelEn: 'Fade In'},
  {id: 'slide', labelTr: 'Yukarı Kaydır (Slide)', labelEn: 'Slide Up'},
  {id: 'zoom', labelTr: 'Pop / Yakınlaş', labelEn: 'Pop / Zoom'},
  {id: 'dissolve', labelTr: 'Yumuşak Geçiş', labelEn: 'Soft Dissolve'},
];

interface ClipQuickActionPopupProps {
  open: boolean;
  isTr: boolean;
  clip: TimelineVideoClip | undefined;
  canDelete: boolean;
  canSplit: boolean;
  onClose: () => void;
  onSplit: () => void;
  onDuplicate: () => void;
  onToggleMute: () => void;
  onDetachAudio?: () => void;
  onReattachAudio?: () => void;
  onToggleLayer: () => void;
  onTogglePipMode?: () => void;
  onOpenFx: () => void;
  onOpenTransition: () => void;
  onReorderLeft?: () => void;
  onReorderRight?: () => void;
  onDeleteKeepGap: () => void;
  onRippleDelete: () => void;
}

/**
 * Floating Quick Action Popup for Video Clips (V1 / V2).
 */
export const ClipQuickActionPopup: React.FC<ClipQuickActionPopupProps> = ({
  open,
  isTr,
  clip,
  canDelete,
  canSplit,
  onClose,
  onSplit,
  onDuplicate,
  onToggleMute,
  onDetachAudio,
  onReattachAudio,
  onToggleLayer,
  onTogglePipMode,
  onOpenFx,
  onOpenTransition,
  onReorderLeft,
  onReorderRight,
  onDeleteKeepGap,
  onRippleDelete,
}) => {
  if (!open || !clip || typeof document === 'undefined') return null;
  const tr = (t: string, e: string) => (isTr ? t : e);
  const trackIdx = getClipTrackIndex(clip);
  const isV2 = trackIdx >= 1;
  const isPip = isClipPipOverlay(clip);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="clip-quick-action-title"
      onClick={onClose}
      className="morph-studio-dark fixed inset-0 z-[90] flex items-end justify-center bg-black/65 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-full max-w-sm flex-col overflow-hidden rounded-t-3xl border border-white/[0.12] bg-[#121216] shadow-2xl sm:rounded-2xl"
      >
        <div className="flex shrink-0 flex-col border-b border-white/[0.08] bg-[#18181E] px-3.5 pt-2 pb-2.5 sm:py-2.5">
          <div
            aria-hidden="true"
            className="mx-auto mb-2 h-1 w-10 rounded-full bg-white/15 sm:hidden"
          />
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 id="clip-quick-action-title" className="truncate text-xs font-extrabold text-white">
                {clip.label} {isV2 ? `· V${trackIdx + 1}${isPip ? ' PiP' : ''}` : '· V1'}
              </h3>
              <p className="font-mono-num text-[10.5px] text-white/65">
                {formatSecondsShort(clip.timelineStart)} →{' '}
                {formatSecondsShort(clip.timelineStart + clipTimelineDuration(clip))} ·{' '}
                {clip.speed}×
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr('Kapat', 'Close')}
              className="flex h-[var(--ve-btn-size,34px)] w-[var(--ve-btn-size,34px)] shrink-0 items-center justify-center rounded-xl text-white/60 hover:bg-white/[0.08] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="morph-nle-scroll grid min-h-0 flex-1 grid-cols-2 gap-2 overflow-y-auto overscroll-contain p-3 pb-[calc(var(--morph-safe-bottom)+0.75rem)] sm:pb-3">
          <button
            type="button"
            disabled={!canSplit}
            onClick={() => {
              onSplit();
              onClose();
            }}
            className="flex min-h-[42px] items-center gap-2 rounded-xl border border-[#F43F5E]/40 bg-[#F43F5E]/14 px-3 py-2 text-left text-xs font-bold text-[#FB7185] transition-colors hover:bg-[#F43F5E]/22 disabled:opacity-35"
          >
            <Scissors className="h-4 w-4 shrink-0" />
            <span>{tr('İmleçten Böl', 'Split Here')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onDuplicate();
              onClose();
            }}
            className="flex min-h-[42px] items-center gap-2 rounded-xl border border-white/[0.09] bg-white/[0.04] px-3 py-2 text-left text-xs font-bold text-white/90 hover:bg-white/[0.09]"
          >
            <Copy className="h-4 w-4 shrink-0 text-[#38BDF8]" />
            <span>{tr('Çoğalt', 'Duplicate')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onToggleMute();
              onClose();
            }}
            className="flex min-h-[42px] items-center gap-2 rounded-xl border border-white/[0.09] bg-white/[0.04] px-3 py-2 text-left text-xs font-bold text-white/90 hover:bg-white/[0.09]"
          >
            {clip.muted ? (
              <Volume2 className="h-4 w-4 shrink-0 text-[#34D399]" />
            ) : (
              <VolumeX className="h-4 w-4 shrink-0 text-rose-400" />
            )}
            <span>{clip.muted ? tr('Sesi Aç', 'Unmute Clip') : tr('Klibi Sustur', 'Mute Clip')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onToggleLayer();
              onClose();
            }}
            className="flex min-h-[42px] items-center gap-2 rounded-xl border border-white/[0.09] bg-white/[0.04] px-3 py-2 text-left text-xs font-bold text-white/90 hover:bg-white/[0.09]"
          >
            <ArrowUpDown className="h-4 w-4 shrink-0 text-[#FB7185]" />
            <span>{isV2 ? tr('V1 Ana Satıra Al', 'Move to V1') : tr('V2 Alt Satıra Al', 'Move to V2')}</span>
          </button>

          {isV2 && onTogglePipMode && (
            <button
              type="button"
              onClick={() => {
                onTogglePipMode();
                onClose();
              }}
              className="col-span-2 flex min-h-[40px] items-center justify-center gap-2 rounded-xl border border-[#A855F7]/35 bg-[#A855F7]/12 px-3 py-2 text-xs font-bold text-[#D8B4FE] hover:bg-[#A855F7]/20"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span>
                {isPip
                  ? tr('Normal Tam Ekran Videoya Çevir', 'Switch to Normal Full Video')
                  : tr('PiP (Küçük Pencere) Moduna Çevir', 'Switch to PiP Overlay Mode')}
              </span>
            </button>
          )}

          {onDetachAudio && !clip.audioDetached && (
            <button
              type="button"
              onClick={() => {
                onDetachAudio();
                onClose();
              }}
              className="col-span-2 flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-[#34D399]/35 bg-[#34D399]/12 px-3 py-2 text-xs font-bold text-[#6EE7B7] hover:bg-[#34D399]/20"
            >
              <AudioLines className="h-4 w-4 shrink-0 text-[#34D399]" />
              <span>{tr('Sesi Ayır (Bağımsız Ses Kartı)', 'Detach Audio (Independent Track)')}</span>
            </button>
          )}

          {onReattachAudio && clip.audioDetached && (
            <button
              type="button"
              onClick={() => {
                onReattachAudio();
                onClose();
              }}
              className="col-span-2 flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-[#34D399]/45 bg-[#10B981]/16 px-3 py-2 text-xs font-bold text-[#A7F3D0] hover:bg-[#10B981]/24"
            >
              <AudioLines className="h-4 w-4 shrink-0 text-[#34D399]" />
              <span>{tr('Sesi Klibe Geri Bağla', 'Reattach Audio to Clip')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenFx();
            }}
            className="flex min-h-[42px] items-center gap-2 rounded-xl border border-white/[0.09] bg-white/[0.04] px-3 py-2 text-left text-xs font-bold text-white/90 hover:bg-white/[0.09]"
          >
            <Gauge className="h-4 w-4 shrink-0 text-[#FB7185]" />
            <span>{tr('Hız & Efekt', 'Speed & FX')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenTransition();
            }}
            className="flex min-h-[42px] items-center gap-2 rounded-xl border border-white/[0.09] bg-white/[0.04] px-3 py-2 text-left text-xs font-bold text-white/90 hover:bg-white/[0.09]"
          >
            <Sparkles className="h-4 w-4 shrink-0 text-[#A78BFA]" />
            <span>{tr('Geçiş Ekle', 'Transition')}</span>
          </button>

          {onReorderLeft && (
            <button
              type="button"
              onClick={() => {
                onReorderLeft();
                onClose();
              }}
              className="flex min-h-[42px] items-center gap-2 rounded-xl border border-white/[0.09] bg-white/[0.04] px-3 py-2 text-left text-xs font-bold text-white/90 hover:bg-white/[0.09]"
            >
              <ChevronLeft className="h-4 w-4 shrink-0 text-[#38BDF8]" />
              <span>{tr('Önceye Al', 'Move Earlier')}</span>
            </button>
          )}

          {onReorderRight && (
            <button
              type="button"
              onClick={() => {
                onReorderRight();
                onClose();
              }}
              className="flex min-h-[42px] items-center gap-2 rounded-xl border border-white/[0.09] bg-white/[0.04] px-3 py-2 text-left text-xs font-bold text-white/90 hover:bg-white/[0.09]"
            >
              <ChevronRight className="h-4 w-4 shrink-0 text-[#38BDF8]" />
              <span>{tr('Sonraya Al', 'Move Later')}</span>
            </button>
          )}

          <button
            type="button"
            disabled={!canDelete}
            onClick={() => {
              onDeleteKeepGap();
              onClose();
            }}
            className="flex min-h-[42px] items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-left text-xs font-bold text-rose-300 hover:bg-rose-500/20 disabled:opacity-30"
          >
            <Trash2 className="h-4 w-4 shrink-0" />
            <span>{tr('Sil (Boşluklu)', 'Delete Gap')}</span>
          </button>

          <button
            type="button"
            disabled={!canDelete}
            onClick={() => {
              onRippleDelete();
              onClose();
            }}
            className="flex min-h-[42px] items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/15 px-3 py-2 text-left text-xs font-bold text-rose-200 hover:bg-rose-500/25 disabled:opacity-30"
          >
            <Layers className="h-4 w-4 shrink-0" />
            <span>{tr('Boşluksuz Sil', 'Ripple Del')}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

interface MediaLayerQuickPopupProps {
  open: boolean;
  isTr: boolean;
  layerType: 'audio' | 'text';
  audioClip?: TimelineAudioClip;
  textClip?: TimelineTextClip;
  canSplit: boolean;
  onClose: () => void;
  onSplit: () => void;
  onDuplicate: () => void;
  onSwitchRow: () => void;
  onToggleMute?: () => void;
  onReattachAudio?: () => void;
  onOpenInspector: () => void;
  onOpenTransition: () => void;
  onDelete: () => void;
}

/**
 * Floating Quick Action Popup for Audio (A1/A2) and Text (T1/T2) items.
 */
export const MediaLayerQuickPopup: React.FC<MediaLayerQuickPopupProps> = ({
  open,
  isTr,
  layerType,
  audioClip,
  textClip,
  canSplit,
  onClose,
  onSplit,
  onDuplicate,
  onSwitchRow,
  onToggleMute,
  onReattachAudio,
  onOpenInspector,
  onOpenTransition,
  onDelete,
}) => {
  if (!open || typeof document === 'undefined') return null;
  if (layerType === 'audio' && !audioClip) return null;
  if (layerType === 'text' && !textClip) return null;

  const tr = (t: string, e: string) => (isTr ? t : e);
  const isAudio = layerType === 'audio';
  const title = isAudio ? audioClip!.label : textClip!.text;
  const row = isAudio ? (audioClip!.trackRow ?? 0) : (textClip!.trackRow ?? 0);
  const startSec = isAudio ? audioClip!.timelineStart : textClip!.timelineStart;
  const durSec = isAudio
    ? audioClipTimelineDuration(audioClip!)
    : textClip!.durationSec;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="media-layer-quick-title"
      onClick={onClose}
      className="morph-studio-dark fixed inset-0 z-[90] flex items-end justify-center bg-black/65 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-full max-w-sm flex-col overflow-hidden rounded-t-3xl border border-white/[0.12] bg-[#121216] shadow-2xl sm:rounded-2xl"
      >
        <div className="flex shrink-0 flex-col border-b border-white/[0.08] bg-[#18181E] px-3.5 pt-2 pb-2.5 sm:py-2.5">
          <div
            aria-hidden="true"
            className="mx-auto mb-2 h-1 w-10 rounded-full bg-white/15 sm:hidden"
          />
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              {isAudio ? (
                <AudioLines className="h-4 w-4 shrink-0 text-[#34D399]" />
              ) : (
                <Type className="h-4 w-4 shrink-0 text-[#A78BFA]" />
              )}
              <div className="min-w-0">
                <h3 id="media-layer-quick-title" className="truncate text-xs font-extrabold text-white">
                  {title} · {isAudio ? `A${row + 1}` : `T${row + 1}`}
                </h3>
                <p className="font-mono-num text-[10.5px] text-white/65">
                  {formatSecondsShort(startSec)} → {formatSecondsShort(startSec + durSec)} (
                  {formatSecondsShort(durSec)})
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr('Kapat', 'Close')}
              className="flex h-[var(--ve-btn-size,34px)] w-[var(--ve-btn-size,34px)] shrink-0 items-center justify-center rounded-xl text-white/60 hover:bg-white/[0.08] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="morph-nle-scroll grid min-h-0 flex-1 grid-cols-2 gap-2 overflow-y-auto overscroll-contain p-3 pb-[calc(var(--morph-safe-bottom)+0.75rem)] sm:pb-3">
          <button
            type="button"
            disabled={!canSplit}
            onClick={() => {
              onSplit();
              onClose();
            }}
            className="flex min-h-[42px] items-center gap-2 rounded-xl border border-[#F43F5E]/40 bg-[#F43F5E]/14 px-3 py-2 text-left text-xs font-bold text-[#FB7185] hover:bg-[#F43F5E]/22 disabled:opacity-35"
          >
            <Scissors className="h-4 w-4 shrink-0" />
            <span>{tr('İmleçten Böl', 'Split Here')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onDuplicate();
              onClose();
            }}
            className="flex min-h-[42px] items-center gap-2 rounded-xl border border-white/[0.09] bg-white/[0.04] px-3 py-2 text-left text-xs font-bold text-white/90 hover:bg-white/[0.09]"
          >
            <Copy className="h-4 w-4 shrink-0 text-[#38BDF8]" />
            <span>{tr('Çoğalt', 'Duplicate')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSwitchRow();
              onClose();
            }}
            className="flex min-h-[42px] items-center gap-2 rounded-xl border border-white/[0.09] bg-white/[0.04] px-3 py-2 text-left text-xs font-bold text-white/90 hover:bg-white/[0.09]"
          >
            <ArrowUpDown className="h-4 w-4 shrink-0 text-[#C084FC]" />
            <span>
              {isAudio
                ? row >= 1
                  ? tr('A1 Üst Satıra Al', 'Move to A1')
                  : tr('A2 Alt Satıra Al', 'Move to A2')
                : row >= 1
                  ? tr('T1 Satırına Al', 'Move to T1')
                  : tr('T2 Üst Satıra Al', 'Move to T2')}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenTransition();
            }}
            className="flex min-h-[42px] items-center gap-2 rounded-xl border border-white/[0.09] bg-white/[0.04] px-3 py-2 text-left text-xs font-bold text-white/90 hover:bg-white/[0.09]"
          >
            <Sparkles className="h-4 w-4 shrink-0 text-[#34D399]" />
            <span>{tr('Geçiş Efekti', 'Transition')}</span>
          </button>

          {isAudio && onToggleMute ? (
            <button
              type="button"
              onClick={() => {
                onToggleMute();
                onClose();
              }}
              className="flex min-h-[42px] items-center gap-2 rounded-xl border border-white/[0.09] bg-white/[0.04] px-3 py-2 text-left text-xs font-bold text-white/90 hover:bg-white/[0.09]"
            >
              {audioClip!.muted ? (
                <Volume2 className="h-4 w-4 shrink-0 text-[#34D399]" />
              ) : (
                <VolumeX className="h-4 w-4 shrink-0 text-rose-400" />
              )}
              <span>{audioClip!.muted ? tr('Sesi Aç', 'Unmute') : tr('Sustur', 'Mute')}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenInspector();
              }}
              className="flex min-h-[42px] items-center gap-2 rounded-xl border border-white/[0.09] bg-white/[0.04] px-3 py-2 text-left text-xs font-bold text-white/90 hover:bg-white/[0.09]"
            >
              <SlidersHorizontal className="h-4 w-4 shrink-0 text-[#38BDF8]" />
              <span>{tr('Metni Düzenle', 'Edit Text')}</span>
            </button>
          )}

          {isAudio && onReattachAudio && (
            <button
              type="button"
              onClick={() => {
                onReattachAudio();
                onClose();
              }}
              className="col-span-2 flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-[#34D399]/45 bg-[#10B981]/16 px-3 py-2 text-xs font-bold text-[#A7F3D0] hover:bg-[#10B981]/24"
            >
              <AudioLines className="h-4 w-4 shrink-0 text-[#34D399]" />
              <span>{tr('Sesi Klibe Geri Bağla', 'Reattach Audio to Clip')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onDelete();
              onClose();
            }}
            className="flex min-h-[42px] items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/12 px-3 py-2 text-left text-xs font-bold text-rose-300 hover:bg-rose-500/22"
          >
            <Trash2 className="h-4 w-4 shrink-0" />
            <span>{tr('Sil', 'Delete')}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

interface TransitionPickerPopupProps {
  open: boolean;
  isTr: boolean;
  targetType: 'video' | 'audio' | 'text';
  targetId: string;
  targetLabel: string;
  currentTransition: ClipTransitionType;
  currentDurationSec: number;
  onClose: () => void;
  onPreviewTransition?: () => void;
  onUpdateTransition: (
    type: 'video' | 'audio' | 'text',
    id: string,
    transitionIn: ClipTransitionType,
    durationSec: number
  ) => void;
}

const TransitionMiniPreview: React.FC<{id: ClipTransitionType; accent: string}> = ({id, accent}) => {
  const animClass =
    id === 'fade'
      ? 'tr-anim-fade'
      : id === 'dissolve'
        ? 'tr-anim-dissolve'
        : id === 'slide'
          ? 'tr-anim-slide'
          : id === 'wipe'
            ? 'tr-anim-wipe'
            : id === 'zoom'
              ? 'tr-anim-zoom'
              : id === 'blur'
                ? 'tr-anim-blur'
                : '';

  return (
    <span className="relative flex h-6 w-9 shrink-0 overflow-hidden rounded border border-white/15 bg-[#0A0A0D]">
      {/* Outgoing Frame A */}
      <span className="absolute inset-0 bg-gradient-to-br from-[#27272F] to-[#131318]" />
      {/* Incoming Frame B animated with transition */}
      {id === 'none' ? (
        <span className="absolute inset-y-0 right-0 w-1/2 border-l border-[#FB7185]/60 bg-[#F43F5E]/45" />
      ) : (
        <span
          style={{
            background: `linear-gradient(135deg, ${accent}CC 0%, #A78BFAAA 100%)`,
          }}
          className={`absolute inset-0 ${animClass}`}
        />
      )}
    </span>
  );
};

/**
 * Interactive Cut-Seam Transition Picker Popup for Video, Audio, AND Text
 * with live animated mini-previews and one-tap live seam playback!
 */
export const TransitionPickerPopup: React.FC<TransitionPickerPopupProps> = ({
  open,
  isTr,
  targetType,
  targetId,
  targetLabel,
  currentTransition,
  currentDurationSec,
  onClose,
  onPreviewTransition,
  onUpdateTransition,
}) => {
  if (!open || !targetId) return null;
  const tr = (t: string, e: string) => (isTr ? t : e);

  const options =
    targetType === 'audio'
      ? AUDIO_TRANSITION_OPTIONS
      : targetType === 'text'
        ? TEXT_TRANSITION_OPTIONS
        : VIDEO_TRANSITION_OPTIONS;

  const accentColor =
    targetType === 'audio' ? '#34D399' : targetType === 'text' ? '#A78BFA' : '#F43F5E';

  const heading =
    targetType === 'audio'
      ? tr('Ses Geçiş / Crossfade Efekti', 'Audio Transition / Crossfade')
      : targetType === 'text'
        ? tr('Metin Geçiş Efekti', 'Text Transition Effect')
        : tr('Video Kesim Geçiş Efekti', 'Video Cut Seam Transition');

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="transition-picker-title"
      onClick={onClose}
      className="morph-studio-dark fixed inset-0 z-[90] flex items-end justify-center bg-black/65 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-full max-w-sm flex-col overflow-hidden rounded-t-3xl border border-white/[0.12] bg-[#121216] shadow-2xl sm:rounded-2xl"
      >
        <div className="flex shrink-0 flex-col border-b border-white/[0.08] bg-[#18181E] px-3.5 pt-2 pb-2.5 sm:py-2.5">
          <div
            aria-hidden="true"
            className="mx-auto mb-2 h-1 w-10 rounded-full bg-white/15 sm:hidden"
          />
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <Sparkles className="h-4 w-4 shrink-0" style={{color: accentColor}} />
              <div className="min-w-0">
                <h3 id="transition-picker-title" className="text-xs font-extrabold text-white">{heading}</h3>
                <p className="max-w-[230px] truncate text-[10.5px] text-white/65">{targetLabel}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr('Kapat', 'Close')}
              className="flex h-[var(--ve-btn-size,34px)] w-[var(--ve-btn-size,34px)] shrink-0 items-center justify-center rounded-xl text-white/60 hover:bg-white/[0.08] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="morph-nle-scroll min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3.5 pb-[calc(var(--morph-safe-bottom)+0.85rem)] sm:pb-3.5">
          <div className="grid grid-cols-2 gap-2">
            {options.map((opt) => {
              const active = currentTransition === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    onUpdateTransition(
                      targetType,
                      targetId,
                      opt.id,
                      Math.max(0.2, currentDurationSec || 0.5)
                    )
                  }
                  className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-bold transition-colors ${
                    active
                      ? 'border-[#F43F5E] bg-[#F43F5E]/16 text-white'
                      : 'border-white/[0.08] bg-white/[0.03] text-white/75 hover:bg-white/[0.07]'
                  }`}
                >
                  <TransitionMiniPreview id={opt.id} accent={accentColor} />
                  <span className="min-w-0 flex-1 truncate">
                    {isTr ? opt.labelTr : opt.labelEn}
                  </span>
                  {active && <Check className="h-3.5 w-3.5 shrink-0 text-[#FB7185]" />}
                </button>
              );
            })}
          </div>

          {currentTransition !== 'none' && (
            <div className="space-y-1.5 rounded-xl border border-white/[0.07] bg-white/[0.03] p-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-white/65">{tr('Geçiş Süresi', 'Duration')}</span>
                <span className="font-mono-num font-bold text-[#FB7185]">
                  {currentDurationSec.toFixed(1)}s
                </span>
              </div>
              <input
                type="range"
                aria-label={tr('Geçiş Süresi', 'Duration')}
                min={0.2}
                max={2.0}
                step={0.1}
                value={currentDurationSec}
                onChange={(e) =>
                  onUpdateTransition(
                    targetType,
                    targetId,
                    currentTransition,
                    Number(e.target.value)
                  )
                }
                style={{'--nle-pct': `${((currentDurationSec - 0.2) / 1.8) * 100}%`} as React.CSSProperties}
                className="morph-nle-range"
              />
            </div>
          )}

          <div className="space-y-2">
            {currentTransition !== 'none' && (
              <button
                type="button"
                onClick={() => {
                  onUpdateTransition(targetType, targetId, 'none', 0.5);
                  onClose();
                }}
                className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/12 px-3 py-2 text-xs font-bold text-rose-300 transition-colors hover:bg-rose-500/22"
              >
                <Trash2 className="h-3.5 w-3.5 shrink-0" />
                <span>{tr('Geçişi Kaldır', 'Remove Transition')}</span>
              </button>
            )}
            <div className="flex items-center gap-2">
              {onPreviewTransition && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onPreviewTransition();
                  }}
                  className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-2 text-xs font-bold text-white/90 hover:bg-white/[0.1]"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#FB7185]" />
                  <span>{tr('Geçişi Oynat', 'Play Seam')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] flex-[1.3] rounded-xl border border-[#F43F5E] bg-[#F43F5E] px-3 py-2 text-xs font-extrabold text-white hover:bg-[#FB7185]"
              >
                {tr('Uygula & Kapat', 'Apply & Done')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

interface ExportConfirmPopupProps {
  open: boolean;
  isTr: boolean;
  project: NleProjectState;
  targetWidth: number;
  targetHeight: number;
  totalTimelineDur: number;
  estimatedBytes: number;
  isPreparingExport: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
  onCapTo1080p?: () => void;
  onConfirmExport: () => void;
}

/**
 * Clean Export Summary & Confirmation Popup before starting FFmpeg render.
 */
export const ExportConfirmPopup: React.FC<ExportConfirmPopupProps> = ({
  open,
  isTr,
  project,
  targetWidth,
  targetHeight,
  totalTimelineDur,
  estimatedBytes,
  isPreparingExport,
  onClose,
  onOpenSettings,
  onCapTo1080p,
  onConfirmExport,
}) => {
  if (!open || typeof document === 'undefined') return null;
  const tr = (t: string, e: string) => (isTr ? t : e);
  const exp = project.exportSettings;
  const isGif = exp.format === 'gif';
  const isWebm = exp.format === 'webm';
  const clipCount = project.videoClips.length;
  const wmActive = Boolean(project.watermark && project.watermark.mode !== 'none');
  const extAudioCount = project.audioClips.filter((a) => a.kind !== 'original' && !a.muted).length;
  const textCount = project.textClips.filter((t) => t.text.trim().length > 0).length;
  const memRisk = checkExportMemoryRisk({
    width: targetWidth,
    height: targetHeight,
    durationSec: totalTimelineDur,
    isWasm: !(isNativeApp() && hasNativeFfmpeg()),
  });

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-confirm-title"
      onClick={onClose}
      className="morph-studio-dark fixed inset-0 z-[110] flex items-end justify-center bg-black/72 p-0 backdrop-blur-sm sm:items-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-white/[0.12] bg-[#121216] shadow-2xl sm:rounded-2xl"
      >
        <div className="flex shrink-0 flex-col border-b border-white/[0.08] bg-[#18181E] px-4 pt-2 pb-3 sm:py-3">
          <div
            aria-hidden="true"
            className="mx-auto mb-2 h-1 w-10 rounded-full bg-white/15 sm:hidden"
          />
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <Share className="h-4 w-4 shrink-0 text-[#FB7185]" />
              <div className="min-w-0">
                <h3 id="export-confirm-title" className="text-sm font-extrabold text-white">
                  {tr('Dışa Aktarmaya Hazır', 'Ready to Export')}
                </h3>
                <p className="truncate text-[11px] text-white/65">{project.projectName}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr('Kapat', 'Close')}
              className="flex h-[var(--ve-btn-size,34px)] w-[var(--ve-btn-size,34px)] shrink-0 items-center justify-center rounded-xl text-white/60 hover:bg-white/[0.08] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="morph-nle-scroll min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4 pb-[calc(var(--morph-safe-bottom)+1rem)] sm:pb-4">
          <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/[0.07] bg-[#0A0A0D] p-3 text-xs">
            <div>
              <p className="text-[10.5px] font-medium text-white/65">{tr('Çözünürlük', 'Resolution')}</p>
              <p className="font-mono-num font-bold text-white">
                {isGif
                  ? '480px'
                  : `${targetWidth} × ${targetHeight} (${
                      exp.resolution === 'orig' ? tr('Orijinal', 'Orig') : `${exp.resolution}p`
                    })`}
              </p>
            </div>
            <div>
              <p className="text-[10.5px] font-medium text-white/65">
                {tr('Format & Codec', 'Format & Codec')}
              </p>
              <p className="font-mono-num font-bold text-white">
                {isGif
                  ? 'GIF (Palette)'
                  : isWebm
                    ? 'WEBM · VP8'
                    : `${exp.format.toUpperCase()} · ${exp.codec.toUpperCase()}`}
              </p>
            </div>
            <div>
              <p className="text-[10.5px] font-medium text-white/65">
                {tr('Süre & Kare Hızı', 'Duration & FPS')}
              </p>
              <p className="font-mono-num font-bold text-white">
                {formatSecondsShort(totalTimelineDur)} · {isGif ? 12 : exp.fps} FPS
              </p>
            </div>
            <div>
              <p className="text-[10.5px] font-medium text-white/65">
                {tr('Tahmini Boyut', 'Est. Size')}
              </p>
              <p className="font-mono-num font-bold text-[#FB7185]">
                ~{formatBytes(estimatedBytes)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-white/70">
            <span className="flex items-center gap-1">
              <Film className="h-3.5 w-3.5 text-[#FB7185]" />
              {project.videoClips.length} {tr('Klip', 'Clips')}
            </span>
            <span aria-hidden="true" className="text-white/25">
              ·
            </span>
            <span className="flex items-center gap-1">
              <Type className="h-3.5 w-3.5 text-[#A78BFA]" />
              {textCount} {tr('Metin', 'Text')}
            </span>
            <span aria-hidden="true" className="text-white/25">
              ·
            </span>
            <span className="flex items-center gap-1">
              <Stamp className={`h-3.5 w-3.5 ${wmActive ? 'text-[#34D399]' : 'text-white/35'}`} />
              {wmActive ? tr('Filigran Aktif', 'Watermark On') : tr('Filigran Yok', 'No Watermark')}
            </span>
            {extAudioCount > 0 && (
              <>
                <span aria-hidden="true" className="text-white/25">
                  ·
                </span>
                <span>
                  +{extAudioCount} {tr('Ses Katmanı', 'Audio Layers')}
                </span>
              </>
            )}
          </div>

          {memRisk.risk !== 'none' && (
            <div
              className={`rounded-xl border p-2.5 text-[11px] ${
                memRisk.risk === 'high'
                  ? 'border-rose-500/40 bg-rose-500/12 text-rose-200'
                  : 'border-amber-500/40 bg-amber-500/12 text-amber-200'
              }`}
            >
              <p className="font-bold">
                {isTr ? memRisk.messageTr : memRisk.messageEn}
              </p>
              {onCapTo1080p && Math.min(targetWidth, targetHeight) > 1080 && (
                <button
                  type="button"
                  onClick={onCapTo1080p}
                  className="mt-1.5 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1 text-[10.5px] font-bold text-white hover:bg-white/20"
                >
                  {tr('1080p Güvenli Moduna Al', 'Cap to Safe 1080p')}
                </button>
              )}
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.04] px-3 text-xs font-bold text-white/85 hover:bg-white/[0.09]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>{tr('Ayarlar', 'Settings')}</span>
            </button>
            <button
              type="button"
              disabled={isPreparingExport || clipCount === 0}
              onClick={onConfirmExport}
              className="morph-accent-btn flex min-h-[44px] flex-[1.6] items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-extrabold shadow-lg transition-transform active:scale-[0.98] disabled:opacity-50"
            >
              <Check className="h-4 w-4" />
              <span>
                {isPreparingExport
                  ? tr('Hazırlanıyor…', 'Preparing…')
                  : tr('Videoyu Dışa Aktar', 'Render & Export')}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
