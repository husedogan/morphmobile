import React, {useRef, useState} from 'react';
import {Sparkles, Wand2, X, Zap} from 'lucide-react';
import {
  ClipAnimComboPreset,
  ClipAnimInPreset,
  ClipAnimOutPreset,
  TimelineFxClip,
  TimelineVideoClip,
  VideoVisualFxPreset,
  clipTimelineDuration,
  getClipTrackIndex,
} from '../../engine/videoTimelineEngine';
import {VISUAL_FX_PRESETS} from '../../engine/previewEngine';

export type StyleFxCardDragPayload =
  | {
      kind: 'fx';
      fxId: VideoVisualFxPreset;
      label: string;
      accent: string;
    }
  | {
      kind: 'anim';
      animGroup: 'in' | 'out' | 'combo';
      animId: ClipAnimInPreset | ClipAnimOutPreset | ClipAnimComboPreset;
      label: string;
      accent: string;
    };

interface StyleFxMiniTimelineProps {
  isTr: boolean;
  totalDuration: number;
  playhead: number;
  videoClips: TimelineVideoClip[];
  fxClips: TimelineFxClip[];
  selectedClipId: string | null;
  selectedFxClipId: string | null;
  paintEnabled: boolean;
  paintActive: boolean;
  onTogglePaintActive: () => void;
  activePaintFxLabel: string | null;
  dragPayload: StyleFxCardDragPayload | null;
  dragHoverTimeSec: number | null;
  dragHoverClipId: string | null;
  railRef: React.RefObject<HTMLDivElement | null>;
  onSeek: (sec: number) => void;
  onSelectVideoClip: (id: string) => void;
  onSelectFxClip: (id: string | null) => void;
  onMoveFxClip: (id: string, nextStartSec: number, commit: boolean) => void;
  onTrimFxClip: (id: string, edge: 'left' | 'right', nextSec: number, commit: boolean) => void;
  onDeleteFxClip: (id: string) => void;
  onPaintRangeComplete: (startSec: number, endSec: number) => void;
}

function fmtShort(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem < 10 ? '0' : ''}${rem.toFixed(1)}`;
}

export const StyleFxMiniTimeline: React.FC<StyleFxMiniTimelineProps> = ({
  isTr,
  totalDuration,
  playhead,
  videoClips,
  fxClips,
  selectedClipId,
  selectedFxClipId,
  paintEnabled,
  paintActive,
  onTogglePaintActive,
  activePaintFxLabel,
  dragPayload,
  dragHoverTimeSec,
  dragHoverClipId,
  railRef,
  onSeek,
  onSelectVideoClip,
  onSelectFxClip,
  onMoveFxClip,
  onTrimFxClip,
  onDeleteFxClip,
  onPaintRangeComplete,
}) => {
  const tr = (t: string, e: string) => (isTr ? t : e);
  const safeDur = Math.max(0.5, totalDuration);
  const mainClips = videoClips.filter((c) => getClipTrackIndex(c) === 0);

  const [paintDraft, setPaintDraft] = useState<{startSec: number; endSec: number} | null>(null);
  const paintAnchorRef = useRef<number | null>(null);

  const clientXToTime = (clientX: number): number => {
    const el = railRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return Math.round(ratio * safeDur * 20) / 20;
  };

  const resolveFxLabel = (fx: TimelineFxClip): string => {
    const meta = VISUAL_FX_PRESETS.find((p) => p.id === fx.effectId);
    if (meta) return isTr ? meta.labelTr : meta.labelEn;
    return fx.label;
  };

  const startFxBarDrag = (
    e: React.PointerEvent,
    fx: TimelineFxClip,
    mode: 'move' | 'trim-left' | 'trim-right'
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    e.preventDefault();
    onSelectFxClip(fx.id);

    const startClientX = e.clientX;
    const initStart = fx.timelineStart;
    const initEnd = fx.timelineStart + fx.durationSec;
    const railRect = railRef.current?.getBoundingClientRect();
    const railW = Math.max(60, railRect?.width ?? 280);
    let latestVal = mode === 'trim-right' ? initEnd : initStart;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startClientX;
      if (Math.abs(dx) > 2) moved = true;
      if (!moved) return;
      const dt = (dx / railW) * safeDur;
      if (mode === 'move') {
        const clampedStart = Math.max(
          0,
          Math.min(Math.max(0, safeDur - fx.durationSec), initStart + dt)
        );
        latestVal = Math.round(clampedStart * 20) / 20;
        onMoveFxClip(fx.id, latestVal, false);
      } else if (mode === 'trim-left') {
        const clampedLeft = Math.max(0, Math.min(initEnd - 0.25, initStart + dt));
        latestVal = Math.round(clampedLeft * 20) / 20;
        onTrimFxClip(fx.id, 'left', latestVal, false);
      } else {
        const clampedRight = Math.min(safeDur, Math.max(initStart + 0.25, initEnd + dt));
        latestVal = Math.round(clampedRight * 20) / 20;
        onTrimFxClip(fx.id, 'right', latestVal, false);
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (!moved) return;
      if (mode === 'move') {
        onMoveFxClip(fx.id, latestVal, true);
      } else if (mode === 'trim-left') {
        onTrimFxClip(fx.id, 'left', latestVal, true);
      } else {
        onTrimFxClip(fx.id, 'right', latestVal, true);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleVideoLanePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    const t0 = clientXToTime(e.clientX);

    if (paintEnabled && paintActive) {
      e.preventDefault();
      paintAnchorRef.current = t0;
      const initialEnd = Math.min(safeDur, t0 + Math.min(2.0, safeDur * 0.25));
      setPaintDraft({startSec: t0, endSec: initialEnd});
      let latestStart = t0;
      let latestEnd = initialEnd;

      const onMove = (ev: PointerEvent) => {
        const cur = clientXToTime(ev.clientX);
        const a = paintAnchorRef.current ?? t0;
        latestStart = Math.min(a, cur);
        latestEnd = Math.max(a, cur);
        if (latestEnd - latestStart < 0.3) {
          latestEnd = Math.min(safeDur, latestStart + Math.min(1.5, safeDur * 0.2));
        }
        setPaintDraft({startSec: latestStart, endSec: latestEnd});
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        paintAnchorRef.current = null;
        setPaintDraft(null);
        const s = Math.max(0, Math.min(safeDur - 0.25, latestStart));
        const end = Math.max(s + 0.25, Math.min(safeDur, latestEnd));
        onPaintRangeComplete(s, end);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
      return;
    }

    // Normal scrub + clip pick
    onSeek(t0);
    const hitClip = mainClips.find(
      (c) => t0 >= c.timelineStart && t0 <= c.timelineStart + clipTimelineDuration(c)
    );
    if (hitClip) onSelectVideoClip(hitClip.id);

    const onMove = (ev: PointerEvent) => {
      onSeek(clientXToTime(ev.clientX));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const playheadPct = Math.min(100, Math.max(0, (playhead / safeDur) * 100));
  const showFxLane =
    fxClips.length > 0 || dragPayload?.kind === 'fx' || (paintEnabled && paintActive);

  const hoveredClip = dragHoverClipId
    ? mainClips.find((c) => c.id === dragHoverClipId) ?? null
    : null;

  return (
    <div className="shrink-0 border-b border-white/[0.08] bg-[#101016] px-2.5 py-1.5 select-none">
      {/* Compact Header Row */}
      <div className="mb-1 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="font-mono-num shrink-0 text-[10px] font-bold text-white/85">
            {fmtShort(playhead)} / {fmtShort(safeDur)}
          </span>
          {fxClips.length > 0 && (
            <span className="font-mono-num shrink-0 rounded border border-[#A855F7]/40 bg-[#A855F7]/15 px-1.5 py-[1px] text-[9px] font-extrabold text-[#D8B4FE]">
              {fxClips.length} FX
            </span>
          )}
        </div>

        <div className="flex min-w-0 items-center gap-1.5">
          {dragPayload ? (
            <span className="flex items-center gap-1 truncate rounded-md border border-[#C084FC]/70 bg-[#A855F7]/25 px-2 py-0.5 text-[10px] font-extrabold text-white">
              {dragPayload.kind === 'fx' ? (
                <Sparkles className="h-2.5 w-2.5 shrink-0 text-[#E9D5FF]" />
              ) : (
                <Wand2 className="h-2.5 w-2.5 shrink-0 text-[#7DD3FC]" />
              )}
              <span className="truncate">
                {dragPayload.kind === 'fx'
                  ? dragHoverTimeSec !== null
                    ? `${tr('Bırak', 'Drop')}: ${fmtShort(dragHoverTimeSec)}`
                    : tr('Buraya sürükleyip bırak', 'Drag & drop onto bar')
                  : hoveredClip
                    ? `${hoveredClip.label} → ${dragPayload.label}`
                    : tr('Bir klibin üstüne bırak', 'Drop onto a clip')}
              </span>
            </span>
          ) : paintEnabled ? (
            <button
              type="button"
              onClick={onTogglePaintActive}
              className={`flex h-6 shrink-0 items-center gap-1 rounded-md border px-2 text-[10px] font-bold transition-colors active:scale-95 ${
                paintActive
                  ? 'border-[#C084FC] bg-[#A855F7]/28 text-white'
                  : 'border-white/15 bg-white/[0.05] text-white/75 hover:border-[#A855F7]/60 hover:text-white'
              }`}
            >
              <Zap className="h-2.5 w-2.5 shrink-0 text-[#D8B4FE]" />
              <span className="whitespace-nowrap break-normal">
                {paintActive
                  ? activePaintFxLabel
                    ? `${tr('Çiz', 'Paint')}: ${activePaintFxLabel}`
                    : tr('Aralık Çiz: Açık', 'Paint: ON')
                  : tr('Aralık Çiz', 'Paint Range')}
              </span>
            </button>
          ) : (
            <span className="truncate text-[9.5px] font-medium text-white/45">
              {tr('Bara dokun · FX’i sürükle', 'Scrub bar · Drag FX')}
            </span>
          )}
        </div>
      </div>

      {/* Interactive Rail (FX Lane + Video Clip Lane + Playhead Needle) */}
      <div
        ref={railRef}
        className={`relative w-full overflow-hidden rounded-lg border bg-[#09090D] transition-all ${
          dragPayload
            ? 'border-[#C084FC] ring-2 ring-[#A855F7]/45'
            : paintEnabled && paintActive
              ? 'border-[#A855F7]/75 ring-1 ring-[#A855F7]/35'
              : 'border-white/[0.11]'
        }`}
      >
        {/* Top FX Lane */}
        {showFxLane && (
          <div className="relative h-[24px] w-full border-b border-white/[0.08] bg-[#160F24]/75">
            {fxClips.map((fx) => {
              const leftPct = Math.max(0, Math.min(100, (fx.timelineStart / safeDur) * 100));
              const widthPct = Math.max(4, Math.min(100 - leftPct, (fx.durationSec / safeDur) * 100));
              const isSel = selectedFxClipId === fx.id;
              return (
                <div
                  key={fx.id}
                  style={{left: `${leftPct}%`, width: `${widthPct}%`}}
                  onPointerDown={(e) => startFxBarDrag(e, fx, 'move')}
                  className={`absolute bottom-[2px] top-[2px] flex touch-none items-center overflow-hidden rounded-[5px] border transition-colors ${
                    isSel
                      ? 'z-20 border-white bg-[#A855F7]/90 text-white shadow-[0_0_8px_rgba(168,85,247,0.65)]'
                      : 'z-10 border-[#C084FC]/60 bg-[#7E22CE]/75 text-white/95'
                  }`}
                >
                  {/* Left trim handle */}
                  <div
                    onPointerDown={(e) => startFxBarDrag(e, fx, 'trim-left')}
                    className="flex h-full w-2.5 shrink-0 cursor-ew-resize items-center justify-center bg-white/15 hover:bg-white/35"
                  >
                    <span className="h-2.5 w-[2px] rounded-full bg-white/85" />
                  </div>
                  <span className="min-w-0 flex-1 truncate px-1 text-[9px] font-bold leading-none">
                    {resolveFxLabel(fx)}
                  </span>
                  {isSel && (
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteFxClip(fx.id);
                      }}
                      aria-label={tr('Efekti sil', 'Delete effect')}
                      className="flex h-4 w-4 shrink-0 items-center justify-center rounded bg-black/45 text-white hover:bg-rose-500"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  )}
                  {/* Right trim handle */}
                  <div
                    onPointerDown={(e) => startFxBarDrag(e, fx, 'trim-right')}
                    className="flex h-full w-2.5 shrink-0 cursor-ew-resize items-center justify-center bg-white/15 hover:bg-white/35"
                  >
                    <span className="h-2.5 w-[2px] rounded-full bg-white/85" />
                  </div>
                </div>
              );
            })}

            {/* Live Drop Ghost Preview when dragging an FX card onto the rail */}
            {dragPayload?.kind === 'fx' && dragHoverTimeSec !== null && (() => {
              const ghostDur = Math.min(3.0, Math.max(0.5, safeDur - dragHoverTimeSec));
              const leftPct = Math.max(0, Math.min(96, (dragHoverTimeSec / safeDur) * 100));
              const widthPct = Math.max(6, Math.min(100 - leftPct, (ghostDur / safeDur) * 100));
              return (
                <div
                  style={{left: `${leftPct}%`, width: `${widthPct}%`}}
                  className="pointer-events-none absolute bottom-[2px] top-[2px] z-30 flex items-center justify-center rounded-[5px] border border-dashed border-white bg-[#C084FC]/55 px-1 text-[9px] font-extrabold text-white shadow"
                >
                  <span className="truncate">{dragPayload.label}</span>
                </div>
              );
            })()}
          </div>
        )}

        {/* Main Video Clip & Animation Strip */}
        <div
          onPointerDown={handleVideoLanePointerDown}
          className={`relative h-[30px] w-full touch-none ${
            paintEnabled && paintActive ? 'cursor-crosshair' : 'cursor-pointer'
          }`}
        >
          {mainClips.map((clip) => {
            const cDur = clipTimelineDuration(clip);
            const leftPct = Math.max(0, Math.min(100, (clip.timelineStart / safeDur) * 100));
            const widthPct = Math.max(3, Math.min(100 - leftPct, (cDur / safeDur) * 100));
            const isSel = selectedClipId === clip.id;
            const isAnimDropTarget = dragPayload?.kind === 'anim' && dragHoverClipId === clip.id;
            const hasIn = Boolean(clip.animIn && clip.animIn !== 'none');
            const hasOut = Boolean(clip.animOut && clip.animOut !== 'none');
            const hasCombo = Boolean(clip.animCombo && clip.animCombo !== 'none');
            const inPct = hasIn
              ? Math.min(85, Math.max(12, ((clip.animInDurationSec ?? 0.6) / Math.max(0.2, cDur)) * 100))
              : 0;
            const outPct = hasOut
              ? Math.min(85, Math.max(12, ((clip.animOutDurationSec ?? 0.6) / Math.max(0.2, cDur)) * 100))
              : 0;

            return (
              <div
                key={clip.id}
                style={{left: `${leftPct}%`, width: `${widthPct}%`}}
                className={`absolute bottom-[2px] top-[2px] overflow-hidden rounded-[5px] border transition-colors ${
                  isAnimDropTarget
                    ? 'z-20 border-[#38BDF8] bg-[#0EA5E9]/35 ring-1 ring-[#38BDF8]'
                    : isSel
                      ? 'z-10 border-[var(--accent)]/85 bg-[#1D1B2A]'
                      : 'border-white/15 bg-[#15151C]'
                }`}
              >
                {/* Clip animation duration bars pinned to top edge */}
                {hasCombo ? (
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-[4px] bg-amber-400/90" />
                ) : (
                  <>
                    {hasIn && (
                      <div
                        style={{width: `${inPct}%`}}
                        className="pointer-events-none absolute left-0 top-0 h-[4px] rounded-r-full bg-sky-400/95"
                      />
                    )}
                    {hasOut && (
                      <div
                        style={{width: `${outPct}%`}}
                        className="pointer-events-none absolute right-0 top-0 h-[4px] rounded-l-full bg-violet-400/95"
                      />
                    )}
                  </>
                )}

                <div className="flex h-full items-center px-1.5 pt-0.5">
                  <span className="truncate text-[9.5px] font-bold text-white/80">
                    {clip.label}
                  </span>
                </div>
              </div>
            );
          })}

          {/* Active Range-Paint Draft Bracket (Diğer 9) */}
          {paintDraft && (() => {
            const leftPct = Math.max(0, Math.min(100, (paintDraft.startSec / safeDur) * 100));
            const widthPct = Math.max(
              3,
              Math.min(100 - leftPct, ((paintDraft.endSec - paintDraft.startSec) / safeDur) * 100)
            );
            return (
              <div
                style={{left: `${leftPct}%`, width: `${widthPct}%`}}
                className="pointer-events-none absolute inset-y-[1px] z-30 flex items-center justify-center rounded-[5px] border border-[#E9D5FF] bg-[#A855F7]/45 px-1"
              >
                <span className="font-mono-num truncate text-[8.5px] font-extrabold text-white drop-shadow">
                  {fmtShort(paintDraft.startSec)}–{fmtShort(paintDraft.endSec)}
                </span>
              </div>
            );
          })()}
        </div>

        {/* Live Playhead Needle */}
        <div
          style={{left: `${playheadPct}%`}}
          className="pointer-events-none absolute inset-y-0 z-30 w-[2px] -translate-x-1/2 bg-[var(--accent)] shadow-[0_0_6px_var(--accent)]"
        >
          <span className="absolute -top-[1px] left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 rounded-[1px] bg-[var(--accent)]" />
        </div>
      </div>
    </div>
  );
};
