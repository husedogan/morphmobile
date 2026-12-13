import React, {useMemo, useState} from 'react';
import {Check, Play, Plus, RotateCcw, Sparkles, Type, Wand2} from 'lucide-react';
import {
  ClipAnimComboPreset,
  ClipAnimInPreset,
  ClipAnimOutPreset,
  TextAnimInPreset,
  TextAnimLoopPreset,
  TextAnimOutPreset,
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
} from '../../engine/previewEngine';
import {
  TEXT_ANIM_IN_PRESETS,
  TEXT_ANIM_LOOP_PRESETS,
  TEXT_ANIM_OUT_PRESETS,
} from '../../engine/textAnimationEngine';

export type FxPanelSection = 'animation' | 'effects' | 'speed' | 'text_animation';

export interface ClipAnimationFxPanelProps {
  isTr: boolean;
  section: FxPanelSection;
  selectedClip: TimelineVideoClip | null;
  selectedTextClip?: TimelineTextClip | null;
  previewThumbSrc: string;
  activeVisualFx: VideoVisualFxPreset;
  visualFxIntensity: number;
  fxClipCount?: number;
  replacingFxClipLabel?: string | null;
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
  onSelectVisualFx: (fx: VideoVisualFxPreset) => void;
  onAddFxClip?: (fx: VideoVisualFxPreset) => void;
  onChangeVisualFxIntensity: (intensity: number) => void;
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
  replacingFxClipLabel = null,
  onUpdateClipAnim,
  onPreviewClipAnimation,
  onUpdateTextAnim,
  onPreviewTextAnimation,
  onSelectVisualFx,
  onAddFxClip,
  onChangeVisualFxIntensity,
}) => {
  const tr = (trText: string, enText: string) => (isTr ? trText : enText);
  const [animTarget, setAnimTarget] = useState<'clip' | 'text'>('clip');
  const [animMode, setAnimMode] = useState<'in' | 'out' | 'combo'>('in');
  const [textAnimMode, setTextAnimMode] = useState<'in' | 'out' | 'loop'>('in');
  const [fxCategory, setFxCategory] = useState<VisualFxCategory>('all');

  const filteredVisualFx = useMemo(() => {
    if (fxCategory === 'all') return VISUAL_FX_PRESETS;
    return VISUAL_FX_PRESETS.filter((item) => item.id === 'none' || item.category === fxCategory);
  }, [fxCategory]);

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
                    labelTr: 'İç (32)',
                    labelEn: 'In (32)',
                    activeDot: currentTextIn !== 'none',
                  },
                  {
                    id: 'out' as const,
                    labelTr: 'Dış (21)',
                    labelEn: 'Out (21)',
                    activeDot: currentTextOut !== 'none',
                  },
                  {
                    id: 'loop' as const,
                    labelTr: 'Döngü (15)',
                    labelEn: 'Loop (15)',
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
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
                  {textAnimMode === 'in' &&
                    TEXT_ANIM_IN_PRESETS.map((preset) => {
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
                          className={`flex min-h-[56px] flex-col items-center justify-between gap-1 rounded-xl border px-1.5 py-2 text-center transition-all ${
                            active
                              ? 'border-[#A855F7] bg-[#A855F7]/18 ring-1 ring-[#A855F7]'
                              : 'border-[var(--line)] bg-[var(--inset)] hover:border-white/20'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between">
                            <span
                              style={{color: preset.accent}}
                              className="font-mono-num rounded bg-black/55 px-1.5 py-0.5 text-[8px] font-black tracking-wider"
                            >
                              {preset.tag}
                            </span>
                            {active && (
                              <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#A855F7] text-white">
                                <Check className="h-2.5 w-2.5 stroke-[3]" />
                              </span>
                            )}
                          </div>
                          <span
                            className={`w-full truncate text-[10.5px] font-bold leading-tight ${
                              active ? 'text-white' : 'text-[var(--muted)]'
                            }`}
                          >
                            {tr(preset.labelTr, preset.labelEn)}
                          </span>
                        </button>
                      );
                    })}

                  {textAnimMode === 'out' &&
                    TEXT_ANIM_OUT_PRESETS.map((preset) => {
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
                          className={`flex min-h-[56px] flex-col items-center justify-between gap-1 rounded-xl border px-1.5 py-2 text-center transition-all ${
                            active
                              ? 'border-[#A855F7] bg-[#A855F7]/18 ring-1 ring-[#A855F7]'
                              : 'border-[var(--line)] bg-[var(--inset)] hover:border-white/20'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between">
                            <span
                              style={{color: preset.accent}}
                              className="font-mono-num rounded bg-black/55 px-1.5 py-0.5 text-[8px] font-black tracking-wider"
                            >
                              {preset.tag}
                            </span>
                            {active && (
                              <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#A855F7] text-white">
                                <Check className="h-2.5 w-2.5 stroke-[3]" />
                              </span>
                            )}
                          </div>
                          <span
                            className={`w-full truncate text-[10.5px] font-bold leading-tight ${
                              active ? 'text-white' : 'text-[var(--muted)]'
                            }`}
                          >
                            {tr(preset.labelTr, preset.labelEn)}
                          </span>
                        </button>
                      );
                    })}

                  {textAnimMode === 'loop' &&
                    TEXT_ANIM_LOOP_PRESETS.map((preset) => {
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
                          className={`flex min-h-[56px] flex-col items-center justify-between gap-1 rounded-xl border px-1.5 py-2 text-center transition-all ${
                            active
                              ? 'border-[#A855F7] bg-[#A855F7]/18 ring-1 ring-[#A855F7]'
                              : 'border-[var(--line)] bg-[var(--inset)] hover:border-white/20'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between">
                            <span
                              style={{color: preset.accent}}
                              className="font-mono-num rounded bg-black/55 px-1.5 py-0.5 text-[8px] font-black tracking-wider"
                            >
                              {preset.tag}
                            </span>
                            {active && (
                              <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#A855F7] text-white">
                                <Check className="h-2.5 w-2.5 stroke-[3]" />
                              </span>
                            )}
                          </div>
                          <span
                            className={`w-full truncate text-[10.5px] font-bold leading-tight ${
                              active ? 'text-white' : 'text-[var(--muted)]'
                            }`}
                          >
                            {tr(preset.labelTr, preset.labelEn)}
                          </span>
                        </button>
                      );
                    })}
                </div>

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
              <div className="flex items-center gap-1.5">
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
                {/* Preset Cards Grid */}
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
                  {animMode === 'in' &&
                    CLIP_ANIM_IN_PRESETS.map((preset) => {
                      const active = currentAnimIn === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            onUpdateClipAnim({
                              animIn: preset.id,
                              animInDurationSec: currentInDur,
                            });
                            if (preset.id !== 'none') onPreviewClipAnimation('in');
                          }}
                          className={`flex min-h-[58px] flex-col items-center justify-between gap-1 rounded-xl border px-1.5 py-2 text-center transition-all ${
                            active
                              ? 'border-[#38BDF8] bg-[#38BDF8]/16 ring-1 ring-[#38BDF8]'
                              : 'border-[var(--line)] bg-[var(--inset)] hover:border-white/20'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between">
                            <span
                              style={{color: preset.accent}}
                              className="font-mono-num rounded bg-black/55 px-1.5 py-0.5 text-[8px] font-black tracking-wider"
                            >
                              {preset.tag}
                            </span>
                            {active && (
                              <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#38BDF8] text-[#08080A]">
                                <Check className="h-2.5 w-2.5 stroke-[3]" />
                              </span>
                            )}
                          </div>
                          <span
                            className={`w-full truncate text-[10.5px] font-bold leading-tight ${
                              active ? 'text-white' : 'text-[var(--muted)]'
                            }`}
                          >
                            {tr(preset.labelTr, preset.labelEn)}
                          </span>
                        </button>
                      );
                    })}

                  {animMode === 'out' &&
                    CLIP_ANIM_OUT_PRESETS.map((preset) => {
                      const active = currentAnimOut === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            onUpdateClipAnim({
                              animOut: preset.id,
                              animOutDurationSec: currentOutDur,
                            });
                            if (preset.id !== 'none') onPreviewClipAnimation('out');
                          }}
                          className={`flex min-h-[58px] flex-col items-center justify-between gap-1 rounded-xl border px-1.5 py-2 text-center transition-all ${
                            active
                              ? 'border-[#38BDF8] bg-[#38BDF8]/16 ring-1 ring-[#38BDF8]'
                              : 'border-[var(--line)] bg-[var(--inset)] hover:border-white/20'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between">
                            <span
                              style={{color: preset.accent}}
                              className="font-mono-num rounded bg-black/55 px-1.5 py-0.5 text-[8px] font-black tracking-wider"
                            >
                              {preset.tag}
                            </span>
                            {active && (
                              <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#38BDF8] text-[#08080A]">
                                <Check className="h-2.5 w-2.5 stroke-[3]" />
                              </span>
                            )}
                          </div>
                          <span
                            className={`w-full truncate text-[10.5px] font-bold leading-tight ${
                              active ? 'text-white' : 'text-[var(--muted)]'
                            }`}
                          >
                            {tr(preset.labelTr, preset.labelEn)}
                          </span>
                        </button>
                      );
                    })}

                  {animMode === 'combo' &&
                    CLIP_ANIM_COMBO_PRESETS.map((preset) => {
                      const active = currentAnimCombo === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            onUpdateClipAnim({
                              animCombo: preset.id,
                              animComboIntensity: currentComboIntensity,
                            });
                            if (preset.id !== 'none') onPreviewClipAnimation('combo');
                          }}
                          className={`flex min-h-[58px] flex-col items-center justify-between gap-1 rounded-xl border px-1.5 py-2 text-center transition-all ${
                            active
                              ? 'border-[#38BDF8] bg-[#38BDF8]/16 ring-1 ring-[#38BDF8]'
                              : 'border-[var(--line)] bg-[var(--inset)] hover:border-white/20'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between">
                            <span
                              style={{color: preset.accent}}
                              className="font-mono-num rounded bg-black/55 px-1.5 py-0.5 text-[8px] font-black tracking-wider"
                            >
                              {preset.tag}
                            </span>
                            {active && (
                              <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#38BDF8] text-[#08080A]">
                                <Check className="h-2.5 w-2.5 stroke-[3]" />
                              </span>
                            )}
                          </div>
                          <span
                            className={`w-full truncate text-[10.5px] font-bold leading-tight ${
                              active ? 'text-white' : 'text-[var(--muted)]'
                            }`}
                          >
                            {tr(preset.labelTr, preset.labelEn)}
                          </span>
                        </button>
                      );
                    })}
                </div>

                {/* Duration / Intensity Control */}
                {animMode === 'in' && currentAnimIn !== 'none' && (
                  <div className="space-y-1.5 rounded-xl border border-white/10 bg-black/25 px-3 py-2.5">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="text-[var(--muted)]">
                        {tr('Giriş Süresi', 'In Duration')}
                      </span>
                      <span className="font-mono-num text-[#38BDF8]">
                        {currentInDur.toFixed(1)}s
                      </span>
                    </div>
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
                      className="morph-nle-range w-full"
                    />
                  </div>
                )}

                {animMode === 'out' && currentAnimOut !== 'none' && (
                  <div className="space-y-1.5 rounded-xl border border-white/10 bg-black/25 px-3 py-2.5">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="text-[var(--muted)]">
                        {tr('Çıkış Süresi', 'Out Duration')}
                      </span>
                      <span className="font-mono-num text-[#38BDF8]">
                        {currentOutDur.toFixed(1)}s
                      </span>
                    </div>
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
                      className="morph-nle-range w-full"
                    />
                  </div>
                )}

                {animMode === 'combo' && currentAnimCombo !== 'none' && (
                  <div className="space-y-1.5 rounded-xl border border-white/10 bg-black/25 px-3 py-2.5">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="text-[var(--muted)]">
                        {tr('Karma Yoğunluğu', 'Combo Intensity')}
                      </span>
                      <span className="font-mono-num text-[#38BDF8]">
                        {currentComboIntensity}%
                      </span>
                    </div>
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
                      className="morph-nle-range w-full"
                    />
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
          {fxClipCount > 0 && (
            <span className="font-mono-num rounded-md border border-white/10 bg-white/[0.05] px-1.5 py-0.5 text-[9.5px] font-bold text-white/75">
              {fxClipCount} FX
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {onAddFxClip && activeVisualFx !== 'none' && !replacingFxClipLabel && (
            <button
              type="button"
              onClick={() => onAddFxClip(activeVisualFx)}
              className="flex min-h-[36px] items-center gap-1 rounded-lg border border-[#A855F7]/55 bg-[#A855F7]/20 px-2.5 text-[11px] font-extrabold text-[#E9D5FF] transition-colors hover:bg-[#A855F7]/30 active:scale-95"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{tr('Efekt Ekle (+ Zaman Çizelgesi)', 'Add FX (+ Timeline)')}</span>
            </button>
          )}
          {activeVisualFx !== 'none' && (
            <button
              type="button"
              onClick={() => onSelectVisualFx('none')}
              className="flex min-h-[36px] items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-[11px] font-bold text-[var(--muted)] hover:border-rose-400/50 hover:text-rose-300"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{tr('Efekti Kaldır', 'Clear FX')}</span>
            </button>
          )}
        </div>
      </div>

      {/* 28 Scrollable Category Chips */}
      <div className="no-scrollbar morph-scroll-fade-x flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5">
        {VISUAL_FX_CATEGORIES.map((cat) => {
          const active = fxCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setFxCategory(cat.id)}
              className={`min-h-[34px] shrink-0 whitespace-nowrap rounded-lg border px-2.5 text-[11px] font-bold transition-colors ${
                active
                  ? 'border-[#A855F7] bg-[#A855F7]/20 text-white'
                  : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:border-white/20 hover:text-[var(--ink)]'
              }`}
            >
              {tr(cat.labelTr, cat.labelEn)}
            </button>
          );
        })}
      </div>

      {/* 89 Visual FX Live Preview Cards */}
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
        {filteredVisualFx.map((fxItem) => {
          const active = activeVisualFx === fxItem.id;
          const approxTooltip = fxItem.approximationNote
            ? fxItem.approximationNote
            : fxItem.requiresSegmentation
              ? tr('Stilize yaklaşım (segmentasyonsuz)', 'Stylized approximation')
              : undefined;
          return (
            <div
              key={fxItem.id}
              className={`group relative flex flex-col overflow-hidden rounded-xl border transition-all ${
                active
                  ? 'border-[#A855F7] bg-[#A855F7]/15 ring-1 ring-[#A855F7]'
                  : 'border-[var(--line)] bg-[var(--inset)] hover:border-white/20'
              }`}
            >
              <button
                type="button"
                title={approxTooltip}
                onClick={() => onSelectVisualFx(fxItem.id)}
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
                  {fxItem.id === 'hdr_4k' && (
                    <div
                      className="pointer-events-none absolute inset-0"
                      style={{
                        boxShadow: 'inset 0 0 14px rgba(56,189,248,0.45)',
                      }}
                    />
                  )}
                  {fxItem.id === 'strobe_flash' && (
                    <div
                      className="pointer-events-none absolute inset-0"
                      style={{
                        background:
                          'radial-gradient(circle at 50% 40%, rgba(255,255,255,0.52), transparent 68%)',
                      }}
                    />
                  )}
                  {fxItem.id === 'light_leak' && (
                    <div
                      className="pointer-events-none absolute inset-0"
                      style={{
                        background:
                          'linear-gradient(125deg, rgba(251,146,60,0.68) 0%, rgba(244,63,94,0.34) 38%, transparent 72%)',
                        mixBlendMode: 'screen',
                      }}
                    />
                  )}
                  {fxItem.id === 'radial_blur' && (
                    <div
                      className="pointer-events-none absolute inset-0"
                      style={{
                        background:
                          'radial-gradient(circle at center, transparent 42%, rgba(8,8,14,0.62) 100%)',
                      }}
                    />
                  )}
                  {fxItem.id === 'gothic_dark' && (
                    <div
                      className="pointer-events-none absolute inset-0"
                      style={{
                        background:
                          'radial-gradient(circle at center, transparent 35%, rgba(0,0,0,0.82) 100%)',
                      }}
                    />
                  )}
                  {fxItem.id === 'vintage_film' && (
                    <div
                      className="pointer-events-none absolute inset-0 opacity-65"
                      style={{
                        backgroundImage:
                          'radial-gradient(rgba(255,236,196,0.28) 1px, transparent 0), linear-gradient(180deg, rgba(245,158,11,0.18), rgba(0,0,0,0.35))',
                        backgroundSize: '4px 4px, 100% 100%',
                      }}
                    />
                  )}
                  {fxItem.id === 'vhs' && (
                    <div
                      className="pointer-events-none absolute inset-0 opacity-65"
                      style={{
                        backgroundImage:
                          'repeating-linear-gradient(0deg, rgba(0,0,0,0.35) 0px, rgba(0,0,0,0.35) 1px, transparent 1px, transparent 3px)',
                      }}
                    />
                  )}
                  {fxItem.id === 'glitch' && (
                    <div
                      className="pointer-events-none absolute inset-0"
                      style={{
                        background:
                          'linear-gradient(90deg, rgba(244,63,94,0.32), transparent 30%, transparent 70%, rgba(56,189,248,0.32))',
                        mixBlendMode: 'screen',
                      }}
                    />
                  )}
                  {fxItem.id === 'cinema_grain' && (
                    <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
                      <div className="h-[14%] bg-black" />
                      <div className="h-[14%] bg-black" />
                    </div>
                  )}
                  {fxItem.id === 'neon_glow' && (
                    <div
                      className="pointer-events-none absolute inset-0"
                      style={{
                        background:
                          'radial-gradient(circle at 50% 45%, rgba(192,132,252,0.4), transparent 72%)',
                        mixBlendMode: 'screen',
                      }}
                    />
                  )}
                  {fxItem.id === 'duotone' && (
                    <div
                      className="pointer-events-none absolute inset-0"
                      style={{
                        background:
                          'linear-gradient(135deg, rgba(244,63,94,0.48), rgba(56,189,248,0.48))',
                        mixBlendMode: 'color',
                      }}
                    />
                  )}
                  {fxItem.id === 'fisheye' && (
                    <div
                      className="pointer-events-none absolute inset-0"
                      style={{
                        background:
                          'radial-gradient(circle at center, transparent 48%, rgba(0,0,0,0.85) 100%)',
                      }}
                    />
                  )}
                  {fxItem.id === 'crt' && (
                    <div
                      className="pointer-events-none absolute inset-0 opacity-70"
                      style={{
                        backgroundImage:
                          'repeating-linear-gradient(0deg, rgba(0,0,0,0.5) 0px, rgba(0,0,0,0.5) 1px, transparent 1px, transparent 3px)',
                      }}
                    />
                  )}
                  {fxItem.id === 'mirror' && (
                    <div className="pointer-events-none absolute inset-y-0 left-1/2 w-[1.5px] -translate-x-1/2 bg-[#FB7185]/80" />
                  )}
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
                  className={`truncate px-1 py-1 text-center text-[10px] font-bold ${
                    active ? 'text-[#D8B4FE]' : 'text-[var(--muted)]'
                  }`}
                >
                  {tr(fxItem.labelTr, fxItem.labelEn)}
                </span>
              </button>

              {/* 1-tap Add to FX Timeline Lane pill */}
              {onAddFxClip && fxItem.id !== 'none' && !replacingFxClipLabel && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onAddFxClip(fxItem.id);
                  }}
                  title={tr('Zaman çizelgesine efekt ekle', 'Add FX clip to timeline')}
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

      {activeVisualFx !== 'none' && (
        <div className="space-y-1.5 rounded-xl border border-white/10 bg-black/25 px-3 py-2.5">
          <div className="flex items-center justify-between text-[11px] font-bold">
            <span className="text-[var(--muted)]">
              {tr('Efekt Yoğunluğu', 'FX Intensity')}
            </span>
            <span className="font-mono-num text-[#C084FC]">{visualFxIntensity}%</span>
          </div>
          <input
            type="range"
            aria-label={tr('Efekt Yoğunluğu', 'FX Intensity')}
            min={10}
            max={100}
            step={5}
            value={visualFxIntensity}
            onChange={(e) => onChangeVisualFxIntensity(Number(e.target.value))}
            style={{
              '--nle-pct': `${Math.max(0, Math.min(100, ((visualFxIntensity - 10) / 90) * 100))}%`,
            } as React.CSSProperties}
            className="morph-nle-range w-full"
          />
        </div>
      )}
    </div>
  );
};

export const ClipAnimationFxPanel = React.memo(ClipAnimationFxPanelInner);
ClipAnimationFxPanel.displayName = 'ClipAnimationFxPanel';
