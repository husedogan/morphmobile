import React from 'react';
import {Copy, RefreshCw, SlidersHorizontal, Sparkles, Trash2, X} from 'lucide-react';

export interface FxClipSettingsSheetProps {
  id: string;
  effectLabel: string;
  effectTag?: string;
  accent?: string;
  intensity: number;
  timelineStart: number;
  durationSec: number;
  isTr: boolean;
  onChangeIntensity: (intensity: number) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onChangeEffect: () => void;
  onClose: () => void;
  className?: string;
}

function formatFxTime(sec: number): string {
  const safe = Number.isFinite(sec) ? Math.max(0, sec) : 0;
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  if (mins > 0) {
    return `${mins}:${rem.toFixed(1).padStart(4, '0')}`;
  }
  return `${safe.toFixed(1)}s`;
}

/**
 * Compact dark glass inspector sheet/card for a selected timeline FxClip.
 * Decoupled via generic props so it has zero circular dependency on catalog/engine modules.
 */
export const FxClipSettingsSheet: React.FC<FxClipSettingsSheetProps> = React.memo(
  ({
    id,
    effectLabel,
    effectTag,
    accent = '#A855F7',
    intensity,
    timelineStart,
    durationSec,
    isTr,
    onChangeIntensity,
    onDuplicate,
    onDelete,
    onChangeEffect,
    onClose,
    className = '',
  }) => {
    const tr = (trText: string, enText: string) => (isTr ? trText : enText);
    const clampedIntensity = Math.round(Math.max(0, Math.min(100, intensity)));
    const safeStart = Math.max(0, Number.isFinite(timelineStart) ? timelineStart : 0);
    const safeDur = Math.max(0.1, Number.isFinite(durationSec) ? durationSec : 0.1);
    const endSec = safeStart + safeDur;

    return (
      <div
        data-fx-clip-id={id}
        role="region"
        aria-label={tr('Efekt Ayarları', 'Effect Settings')}
        className={`w-full rounded-t-3xl border border-white/10 bg-[#121216]/92 px-3.5 py-3 shadow-[0_-10px_28px_rgba(0,0,0,0.62)] backdrop-blur-xl ${className}`}
      >
        {/* Header: Effect Title + Tag + Close */}
        <div className="flex items-center justify-between gap-2 pb-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span
              style={{
                backgroundColor: `${accent}22`,
                borderColor: `${accent}55`,
                color: accent,
              }}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border"
            >
              <Sparkles className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h4 className="truncate text-[13px] font-extrabold text-white">
                  {effectLabel}
                </h4>
                {effectTag && (
                  <span
                    style={{
                      borderColor: `${accent}45`,
                      backgroundColor: `${accent}18`,
                      color: accent,
                    }}
                    className="shrink-0 rounded-md border px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide"
                  >
                    {effectTag}
                  </span>
                )}
              </div>
              {/* Start / Duration / End readout */}
              <div className="font-mono-num mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] font-semibold text-white/60">
                <span>
                  {tr('Başlangıç', 'Start')}:{' '}
                  <strong className="text-white/85">{formatFxTime(safeStart)}</strong>
                </span>
                <span aria-hidden="true" className="text-white/25">
                  ·
                </span>
                <span>
                  {tr('Süre', 'Dur')}:{' '}
                  <strong className="text-white/85">{formatFxTime(safeDur)}</strong>
                </span>
                <span aria-hidden="true" className="text-white/25">
                  ·
                </span>
                <span>
                  {tr('Bitiş', 'End')}:{' '}
                  <strong className="text-white/85">{formatFxTime(endSec)}</strong>
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={tr('Kapat', 'Close')}
            title={tr('Kapat', 'Close')}
            className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-white/75 transition-colors hover:border-white/20 hover:bg-white/[0.1] hover:text-white active:scale-95"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Intensity Slider (0-100%) */}
        <div className="rounded-2xl border border-white/10 bg-[#08080A]/75 px-3 py-2.5">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label
              htmlFor={`fx-intensity-${id}`}
              className="flex items-center gap-1.5 text-[11px] font-bold text-white/85"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#A855F7]" />
              <span>{tr('Efekt Yoğunluğu', 'Effect Intensity')}</span>
            </label>
            <span className="font-mono-num rounded-md border border-[#A855F7]/35 bg-[#A855F7]/15 px-2 py-0.5 text-[11px] font-extrabold text-[#C084FC]">
              {clampedIntensity}%
            </span>
          </div>

          <div className="flex items-center py-1">
            <input
              id={`fx-intensity-${id}`}
              type="range"
              min={0}
              max={100}
              step={1}
              value={clampedIntensity}
              onChange={(e) => onChangeIntensity(Number(e.target.value))}
              style={{'--nle-pct': `${clampedIntensity}%`} as React.CSSProperties}
              className="morph-nle-range"
            />
          </div>
        </div>

        {/* Action Buttons (>=40px touch targets) */}
        <div className="mt-2.5 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={onChangeEffect}
            className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#A855F7]/45 bg-[#A855F7]/16 px-2.5 text-[11.5px] font-bold text-[#D8B4FE] transition-colors hover:bg-[#A855F7]/26 active:scale-95"
          >
            <RefreshCw className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{tr('Efekti Değiştir', 'Change FX')}</span>
          </button>

          <button
            type="button"
            onClick={onDuplicate}
            className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.06] px-2.5 text-[11.5px] font-bold text-white/90 transition-colors hover:border-white/25 hover:bg-white/[0.11] active:scale-95"
          >
            <Copy className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{tr('Çoğalt', 'Duplicate')}</span>
          </button>

          <button
            type="button"
            onClick={onDelete}
            className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#F43F5E]/35 bg-[#F43F5E]/14 px-2.5 text-[11.5px] font-bold text-[#FB7185] transition-colors hover:bg-[#F43F5E]/24 active:scale-95"
          >
            <Trash2 className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{tr('Sil', 'Delete')}</span>
          </button>
        </div>
      </div>
    );
  }
);

FxClipSettingsSheet.displayName = 'FxClipSettingsSheet';
