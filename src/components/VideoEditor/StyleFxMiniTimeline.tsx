import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Copy,
  Magnet,
  Maximize2,
  Paintbrush,
  Pause,
  Play,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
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
  isPlaying?: boolean;
  onTogglePlay?: () => void;
  thumbnails?: string[];
  videoClips: TimelineVideoClip[];
  fxClips: TimelineFxClip[];
  selectedClipId: string | null;
  selectedFxClipId: string | null;
  paintEnabled: boolean;
  paintActive: boolean;
  onTogglePaintActive: () => void;
  activePaintFxLabel: string | null;
  activePaintFxAccent?: string | null;
  dragPayload: StyleFxCardDragPayload | null;
  dragHoverTimeSec: number | null;
  dragHoverClipId: string | null;
  dragSnapped?: boolean;
  railRef: React.RefObject<HTMLDivElement | null>;
  onSeek: (sec: number) => void;
  onSelectVideoClip: (id: string) => void;
  onSelectFxClip: (id: string | null) => void;
  onMoveFxClip: (id: string, nextStartSec: number, commit: boolean) => void;
  onTrimFxClip: (id: string, edge: 'left' | 'right', nextSec: number, commit: boolean) => void;
  onDuplicateFxClip?: (id: string) => void;
  onFitFxClipToSelected?: (id: string) => void;
  onDeleteFxClip: (id: string) => void;
  onPaintRangeComplete: (startSec: number, endSec: number) => void;
}

interface ActiveGestureHud {
  label: string;
  accent: string;
  startSec: number;
  endSec: number;
  snapped: boolean;
  canceling?: boolean;
  mode: 'move' | 'trim' | 'paint';
}

function fmtShort(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem < 10 ? '0' : ''}${rem.toFixed(1)}`;
}

function fmtTick(sec: number): string {
  if (sec < 60) {
    return Number.isInteger(sec) ? `${sec}s` : `${sec.toFixed(1)}s`;
  }
  const mins = Math.floor(sec / 60);
  const rem = Math.round(sec - mins * 60);
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

function triggerMicroHaptic(ms = 7) {
  if (typeof document !== 'undefined' && document.documentElement.dataset.haptics === 'off') return;
  try {
    navigator.vibrate?.(ms);
  } catch {
    // Ignore vibrate restrictions
  }
}

/**
 * Greedy lane packer (max 2 sub-lanes) so overlapping FX bars stay readable
 * and individually draggable without burying each other.
 */
function packFxLanes(clips: TimelineFxClip[]): {
  laneCount: number;
  items: {fx: TimelineFxClip; lane: number}[];
} {
  if (clips.length <= 1) {
    return {laneCount: 1, items: clips.map((fx) => ({fx, lane: 0}))};
  }
  const sorted = [...clips].sort((a, b) => a.timelineStart - b.timelineStart);
  const laneEnds: number[] = [-1, -1];
  const assigned = new Map<string, number>();

  for (const fx of sorted) {
    const start = fx.timelineStart;
    const end = fx.timelineStart + fx.durationSec;
    if (start >= laneEnds[0] - 0.02) {
      assigned.set(fx.id, 0);
      laneEnds[0] = end;
    } else if (start >= laneEnds[1] - 0.02) {
      assigned.set(fx.id, 1);
      laneEnds[1] = end;
    } else {
      // Fall back to whichever lane finishes sooner
      const pick = laneEnds[0] <= laneEnds[1] ? 0 : 1;
      assigned.set(fx.id, pick);
      laneEnds[pick] = Math.max(laneEnds[pick], end);
    }
  }

  const usedLane1 = Array.from(assigned.values()).some((l) => l === 1);
  return {
    laneCount: usedLane1 ? 2 : 1,
    items: clips.map((fx) => ({fx, lane: assigned.get(fx.id) ?? 0})),
  };
}

export const StyleFxMiniTimeline: React.FC<StyleFxMiniTimelineProps> = ({
  isTr,
  totalDuration,
  playhead,
  isPlaying = false,
  onTogglePlay,
  thumbnails = [],
  videoClips,
  fxClips,
  selectedClipId,
  selectedFxClipId,
  paintEnabled,
  paintActive,
  onTogglePaintActive,
  activePaintFxLabel,
  activePaintFxAccent,
  dragPayload,
  dragHoverTimeSec,
  dragHoverClipId,
  dragSnapped = false,
  railRef,
  onSeek,
  onSelectVideoClip,
  onSelectFxClip,
  onMoveFxClip,
  onTrimFxClip,
  onDuplicateFxClip,
  onFitFxClipToSelected,
  onDeleteFxClip,
  onPaintRangeComplete,
}) => {
  const tr = (t: string, e: string) => (isTr ? t : e);
  const safeDur = Math.max(0.5, totalDuration);
  const mainClips = useMemo(
    () => videoClips.filter((c) => getClipTrackIndex(c) === 0),
    [videoClips]
  );

  const [snapEnabled, setSnapEnabled] = useState(true);
  const [snapGuideSec, setSnapGuideSec] = useState<number | null>(null);
  const [gestureHud, setGestureHud] = useState<ActiveGestureHud | null>(null);
  const [paintDraft, setPaintDraft] = useState<{
    startSec: number;
    endSec: number;
    canceling: boolean;
  } | null>(null);
  const paintAnchorRef = useRef<number | null>(null);
  const lastSnapHitRef = useRef<number | null>(null);
  const activeDragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      activeDragCleanupRef.current?.();
      activeDragCleanupRef.current = null;
    };
  }, []);

  const paintAccent = activePaintFxAccent || '#A855F7';

  // Compute crisp ruler ticks adapted to total video duration
  const rulerTicks = useMemo(() => {
    const candidates = [0.5, 1, 2, 5, 10, 15, 30, 60, 120];
    const targetCount = 5;
    const step =
      candidates.find((c) => safeDur / c <= targetCount + 1.5) ?? Math.ceil(safeDur / targetCount);
    const ticks: {sec: number; pct: number; major: boolean}[] = [];
    const subStep = step / 2;
    const maxTicks = 40;
    for (let i = 0; i <= maxTicks; i++) {
      const sec = Number((i * subStep).toFixed(2));
      if (sec > safeDur + 0.01) break;
      const pct = Math.min(100, (sec / safeDur) * 100);
      ticks.push({sec, pct, major: i % 2 === 0});
    }
    return ticks;
  }, [safeDur]);

  // Snap target points: timeline edges, playhead, clip boundaries, and other FX boundaries
  const buildSnapPoints = (excludeFxId?: string): number[] => {
    const pts = [0, safeDur, playhead];
    for (const c of mainClips) {
      pts.push(c.timelineStart, c.timelineStart + clipTimelineDuration(c));
    }
    for (const f of fxClips) {
      if (f.id === excludeFxId) continue;
      pts.push(f.timelineStart, f.timelineStart + f.durationSec);
    }
    return pts;
  };

  const snapTime = (rawSec: number, excludeFxId?: string): {sec: number; snapped: boolean} => {
    if (!snapEnabled) return {sec: Math.round(rawSec * 20) / 20, snapped: false};
    const threshold = Math.min(1.5, Math.max(0.12, safeDur * 0.024));
    let best = rawSec;
    let bestDist = threshold;
    let snapped = false;
    for (const pt of buildSnapPoints(excludeFxId)) {
      const d = Math.abs(rawSec - pt);
      if (d < bestDist) {
        bestDist = d;
        best = pt;
        snapped = true;
      }
    }
    if (snapped) {
      if (lastSnapHitRef.current === null || Math.abs(lastSnapHitRef.current - best) > 0.02) {
        triggerMicroHaptic(6);
        lastSnapHitRef.current = best;
      }
      return {sec: Math.round(best * 20) / 20, snapped: true};
    }
    lastSnapHitRef.current = null;
    return {sec: Math.round(rawSec * 20) / 20, snapped: false};
  };

  const clientXToTime = (clientX: number): number => {
    const el = railRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return Math.round(ratio * safeDur * 20) / 20;
  };

  const resolveFxMeta = (fx: TimelineFxClip) => {
    const meta = VISUAL_FX_PRESETS.find((p) => p.id === fx.effectId);
    return {
      label: meta ? (isTr ? meta.labelTr : meta.labelEn) : fx.label,
      accent: meta?.accent || '#A855F7',
    };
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
    activeDragCleanupRef.current?.();
    const pointerId = e.pointerId;

    const meta = resolveFxMeta(fx);
    const startClientX = e.clientX;
    const initStart = fx.timelineStart;
    const initEnd = fx.timelineStart + fx.durationSec;
    const railRect = railRef.current?.getBoundingClientRect();
    const railW = Math.max(60, railRect?.width ?? 280);
    let latestVal = mode === 'trim-right' ? initEnd : initStart;
    let moved = false;
    lastSnapHitRef.current = null;

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const dx = ev.clientX - startClientX;
      if (Math.abs(dx) > 2) moved = true;
      if (!moved) return;
      const dt = (dx / railW) * safeDur;
      if (mode === 'move') {
        const rawStart = Math.max(0, Math.min(Math.max(0, safeDur - fx.durationSec), initStart + dt));
        const snappedStart = snapTime(rawStart, fx.id);
        let finalStart = snappedStart.sec;
        let snapped = snappedStart.snapped;
        let guidePt: number | null = snapped ? finalStart : null;
        if (!snapped) {
          const snappedEnd = snapTime(rawStart + fx.durationSec, fx.id);
          if (snappedEnd.snapped) {
            finalStart = Math.max(0, Math.min(safeDur - fx.durationSec, snappedEnd.sec - fx.durationSec));
            snapped = true;
            guidePt = snappedEnd.sec;
          }
        }
        latestVal = Math.max(0, Math.min(Math.max(0, safeDur - fx.durationSec), Math.round(finalStart * 20) / 20));
        setSnapGuideSec(guidePt);
        setGestureHud({
          label: meta.label,
          accent: meta.accent,
          startSec: latestVal,
          endSec: latestVal + fx.durationSec,
          snapped,
          mode: 'move',
        });
        onMoveFxClip(fx.id, latestVal, false);
        onSeek(latestVal);
      } else if (mode === 'trim-left') {
        const rawLeft = Math.max(0, Math.min(initEnd - 0.25, initStart + dt));
        const res = snapTime(rawLeft, fx.id);
        latestVal = Math.max(0, Math.min(initEnd - 0.25, res.sec));
        setSnapGuideSec(res.snapped ? latestVal : null);
        setGestureHud({
          label: meta.label,
          accent: meta.accent,
          startSec: latestVal,
          endSec: initEnd,
          snapped: res.snapped,
          mode: 'trim',
        });
        onTrimFxClip(fx.id, 'left', latestVal, false);
        onSeek(latestVal);
      } else {
        const rawRight = Math.min(safeDur, Math.max(initStart + 0.25, initEnd + dt));
        const res = snapTime(rawRight, fx.id);
        latestVal = Math.min(safeDur, Math.max(initStart + 0.25, res.sec));
        setSnapGuideSec(res.snapped ? latestVal : null);
        setGestureHud({
          label: meta.label,
          accent: meta.accent,
          startSec: initStart,
          endSec: latestVal,
          snapped: res.snapped,
          mode: 'trim',
        });
        onTrimFxClip(fx.id, 'right', latestVal, false);
        onSeek(latestVal);
      }
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (activeDragCleanupRef.current === cleanup) {
        activeDragCleanupRef.current = null;
      }
    };

    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      cleanup();
      setSnapGuideSec(null);
      setGestureHud(null);
      lastSnapHitRef.current = null;
      if (!moved) return;
      triggerMicroHaptic(8);
      if (mode === 'move') {
        onMoveFxClip(fx.id, latestVal, true);
      } else if (mode === 'trim-left') {
        onTrimFxClip(fx.id, 'left', latestVal, true);
      } else {
        onTrimFxClip(fx.id, 'right', latestVal, true);
      }
    };

    activeDragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const beginPaintGesture = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    activeDragCleanupRef.current?.();
    const pointerId = e.pointerId;
    const rawT0 = clientXToTime(e.clientX);
    const snappedT0 = snapTime(rawT0);
    const t0 = snappedT0.sec;
    paintAnchorRef.current = t0;
    const initialEnd = Math.min(safeDur, t0 + Math.min(2.0, safeDur * 0.25));
    setPaintDraft({startSec: t0, endSec: initialEnd, canceling: false});
    setSnapGuideSec(snappedT0.snapped ? t0 : null);
    setGestureHud({
      label: activePaintFxLabel || tr('Efekt Aralığı', 'FX Range'),
      accent: paintAccent,
      startSec: t0,
      endSec: initialEnd,
      snapped: snappedT0.snapped,
      canceling: false,
      mode: 'paint',
    });
    onSeek(t0);
    triggerMicroHaptic(8);

    let latestStart = t0;
    let latestEnd = initialEnd;
    let isCanceling = false;

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const railRect = railRef.current?.getBoundingClientRect();
      isCanceling = Boolean(
        railRect && (ev.clientY < railRect.top - 72 || ev.clientY > railRect.bottom + 72)
      );
      const rawCur = clientXToTime(ev.clientX);
      const snappedCur = snapTime(rawCur);
      const cur = snappedCur.sec;
      const a = paintAnchorRef.current ?? t0;
      latestStart = Math.min(a, cur);
      latestEnd = Math.max(a, cur);
      if (latestEnd - latestStart < 0.25) {
        latestEnd = Math.min(safeDur, latestStart + Math.min(1.5, safeDur * 0.2));
      }
      setPaintDraft({startSec: latestStart, endSec: latestEnd, canceling: isCanceling});
      setSnapGuideSec(snappedCur.snapped && !isCanceling ? cur : null);
      setGestureHud({
        label: activePaintFxLabel || tr('Efekt Aralığı', 'FX Range'),
        accent: paintAccent,
        startSec: latestStart,
        endSec: latestEnd,
        snapped: snappedCur.snapped,
        canceling: isCanceling,
        mode: 'paint',
      });
      if (!isCanceling) {
        onSeek(cur);
      }
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (activeDragCleanupRef.current === cleanup) {
        activeDragCleanupRef.current = null;
      }
    };

    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      cleanup();
      paintAnchorRef.current = null;
      setPaintDraft(null);
      setSnapGuideSec(null);
      setGestureHud(null);
      lastSnapHitRef.current = null;
      if (isCanceling) return;
      triggerMicroHaptic(12);
      const s = Math.max(0, Math.min(safeDur - 0.25, latestStart));
      const end = Math.max(s + 0.25, Math.min(safeDur, latestEnd));
      onPaintRangeComplete(s, end);
    };

    activeDragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleVideoLanePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (paintEnabled && paintActive) {
      beginPaintGesture(e);
      return;
    }

    e.stopPropagation();
    activeDragCleanupRef.current?.();
    const pointerId = e.pointerId;
    const t0 = clientXToTime(e.clientX);
    onSeek(t0);
    const hitClip = mainClips.find(
      (c) => t0 >= c.timelineStart && t0 <= c.timelineStart + clipTimelineDuration(c)
    );
    if (hitClip) onSelectVideoClip(hitClip.id);

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      onSeek(clientXToTime(ev.clientX));
    };
    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (activeDragCleanupRef.current === cleanup) {
        activeDragCleanupRef.current = null;
      }
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      cleanup();
    };
    activeDragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const playheadPct = Math.min(100, Math.max(0, (playhead / safeDur) * 100));
  const showFxLane =
    fxClips.length > 0 || dragPayload?.kind === 'fx' || (paintEnabled && paintActive);

  const packedFx = useMemo(() => packFxLanes(fxClips), [fxClips]);
  const fxLaneHeightPx = packedFx.laneCount > 1 ? 44 : 26;

  const hoveredClip = dragHoverClipId
    ? mainClips.find((c) => c.id === dragHoverClipId) ?? null
    : null;

  const selectedFxClip = selectedFxClipId
    ? fxClips.find((f) => f.id === selectedFxClipId) ?? null
    : null;
  const selectedFxMeta = selectedFxClip ? resolveFxMeta(selectedFxClip) : null;

  const activeSnapGuidePct =
    snapGuideSec !== null
      ? Math.min(100, Math.max(0, (snapGuideSec / safeDur) * 100))
      : dragSnapped && dragHoverTimeSec !== null
        ? Math.min(100, Math.max(0, (dragHoverTimeSec / safeDur) * 100))
        : null;

  return (
    <div className="relative shrink-0 border-b border-white/[0.08] bg-gradient-to-b from-[#13131A] to-[#0D0D13] px-2.5 py-1.5 select-none">
      {/* Live Floating Precision HUD during Move / Trim / Paint (never hidden under thumb) */}
      {gestureHud && (
        <div
          style={{
            borderColor: gestureHud.canceling ? 'rgba(244,63,94,0.7)' : `${gestureHud.accent}B3`,
          }}
          className="pointer-events-none absolute -top-9 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-xl border bg-[#0E0E15]/95 px-2.5 py-1 shadow-[0_10px_28px_rgba(0,0,0,0.75)] backdrop-blur-md"
        >
          <span
            style={{backgroundColor: gestureHud.canceling ? '#F43F5E' : gestureHud.accent}}
            className="h-2 w-2 shrink-0 rounded-full"
          />
          <span className="whitespace-nowrap text-[10px] font-bold text-white">
            {gestureHud.canceling ? tr('İptal için bırak', 'Release to cancel') : gestureHud.label}
          </span>
          {!gestureHud.canceling && (
            <>
              <span className="font-mono-num whitespace-nowrap text-[10px] font-semibold text-white/85">
                {fmtShort(gestureHud.startSec)}–{fmtShort(gestureHud.endSec)}
              </span>
              <span className="font-mono-num whitespace-nowrap text-[9.5px] font-bold text-white/55">
                ({Math.max(0.1, gestureHud.endSec - gestureHud.startSec).toFixed(1)}s)
              </span>
              {gestureHud.snapped && (
                <Magnet className="h-3 w-3 shrink-0 text-[#38BDF8]" />
              )}
            </>
          )}
        </div>
      )}

      {/* Sleek 1-Row Studio Control Bar */}
      <div className="mb-1.5 flex items-center justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          {onTogglePlay && (
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? tr('Duraklat', 'Pause') : tr('Oynat', 'Play')}
              title={isPlaying ? tr('Duraklat', 'Pause') : tr('Oynat', 'Play')}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-white/[0.12] bg-white/[0.06] text-white transition-colors hover:border-[var(--accent)]/60 hover:bg-white/[0.12] active:scale-95"
            >
              {isPlaying ? (
                <Pause className="h-3 w-3 fill-current" />
              ) : (
                <Play className="h-3 w-3 translate-x-[0.5px] fill-current" />
              )}
            </button>
          )}
          <div className="font-mono-num flex items-baseline gap-1 whitespace-nowrap text-[10.5px] font-bold leading-none">
            <span className="text-white">{fmtShort(playhead)}</span>
            <span className="text-white/30">/</span>
            <span className="text-white/55">{fmtShort(safeDur)}</span>
          </div>
          {fxClips.length > 0 && (
            <span className="font-mono-num whitespace-nowrap text-[10px] font-semibold text-[#D8B4FE]/90">
              · {fxClips.length} FX
            </span>
          )}
        </div>

        <div className="flex min-w-0 items-center gap-1">
          {dragPayload ? (
            <div
              style={{borderColor: `${dragPayload.accent}AA`}}
              className="flex min-w-0 items-center gap-1.5 rounded-md border bg-[#1A1328]/95 px-2 py-0.5 text-[10px] font-bold text-white"
            >
              {dragPayload.kind === 'fx' ? (
                <Sparkles className="h-3 w-3 shrink-0" style={{color: dragPayload.accent}} />
              ) : (
                <Wand2 className="h-3 w-3 shrink-0" style={{color: dragPayload.accent}} />
              )}
              <span className="font-mono-num truncate whitespace-nowrap">
                {dragPayload.kind === 'fx'
                  ? dragHoverTimeSec !== null
                    ? `${tr('Bırak', 'Drop')} · ${fmtShort(dragHoverTimeSec)}`
                    : tr('Bara sürükleyip bırak', 'Drop onto rail')
                  : hoveredClip
                    ? `${hoveredClip.label} · ${dragPayload.label}`
                    : tr('Klibin üstüne bırak', 'Drop onto a clip')}
              </span>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setSnapEnabled((prev) => !prev);
                  triggerMicroHaptic(5);
                }}
                aria-pressed={snapEnabled}
                title={tr('Manyetik Hizalama', 'Magnetic Snap')}
                aria-label={tr('Manyetik Hizalama', 'Magnetic Snap')}
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-colors active:scale-95 ${
                  snapEnabled
                    ? 'border-[#38BDF8]/45 bg-[#38BDF8]/15 text-[#7DD3FC]'
                    : 'border-white/[0.1] bg-white/[0.03] text-white/40 hover:text-white/75'
                }`}
              >
                <Magnet className="h-3 w-3" />
              </button>

              {paintEnabled && (
                <button
                  type="button"
                  onClick={() => {
                    onTogglePaintActive();
                    triggerMicroHaptic(7);
                  }}
                  aria-pressed={paintActive}
                  style={
                    paintActive
                      ? {
                          borderColor: paintAccent,
                          backgroundColor: `${paintAccent}2E`,
                        }
                      : undefined
                  }
                  className={`flex h-6 shrink-0 items-center gap-1.5 rounded-md border px-2 text-[10px] font-bold transition-colors active:scale-95 ${
                    paintActive
                      ? 'text-white shadow-[0_0_12px_rgba(168,85,247,0.28)]'
                      : 'border-white/[0.13] bg-white/[0.04] text-white/75 hover:border-white/25 hover:text-white'
                  }`}
                >
                  <Paintbrush
                    className="h-3 w-3 shrink-0"
                    style={{color: paintActive ? paintAccent : '#D8B4FE'}}
                  />
                  <span className="whitespace-nowrap break-normal">
                    {paintActive
                      ? activePaintFxLabel
                        ? activePaintFxLabel
                        : tr('Çizim Açık', 'Paint ON')
                      : tr('Aralık Çiz', 'Paint Range')}
                  </span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Interactive Studio Rail (Ruler + Multi-Lane FX + Filmstrip Video Track + Playhead) */}
      <div
        style={
          dragPayload
            ? {borderColor: dragPayload.accent, boxShadow: `0 0 0 1px ${dragPayload.accent}66`}
            : paintEnabled && paintActive
              ? {borderColor: `${paintAccent}CC`, boxShadow: `0 0 0 1px ${paintAccent}40`}
              : undefined
        }
        className={`relative w-full overflow-hidden rounded-xl border bg-[#07070B] px-1.5 py-1 transition-colors ${
          !dragPayload && !(paintEnabled && paintActive) ? 'border-white/[0.11]' : ''
        }`}
      >
        <div ref={railRef} className="relative w-full overflow-hidden rounded-lg bg-[#08080E]">
        {/* Micro Time Ruler */}
        <div
          onPointerDown={handleVideoLanePointerDown}
          className="relative h-[15px] w-full cursor-pointer border-b border-white/[0.06] bg-[#0B0B11] touch-none"
        >
          {rulerTicks.map((tick, idx) => (
            <div
              key={`${tick.sec}-${idx}`}
              style={{left: `${tick.pct}%`}}
              className="pointer-events-none absolute bottom-0 flex flex-col items-start"
            >
              {tick.major && tick.pct < 93 && (
                <span className="font-mono-num -translate-y-[1px] pl-[2px] text-[7.5px] font-semibold leading-none text-white/38">
                  {fmtTick(tick.sec)}
                </span>
              )}
              <span
                className={`w-[1px] ${
                  tick.major ? 'h-[4px] bg-white/30' : 'h-[2.5px] bg-white/14'
                }`}
              />
            </div>
          ))}
        </div>

        {/* Multi-Lane FX Track */}
        {showFxLane && (
          <div
            style={{height: `${fxLaneHeightPx}px`}}
            onPointerDown={(e) => {
              if (paintEnabled && paintActive) {
                beginPaintGesture(e);
              }
            }}
            className={`relative w-full border-b border-white/[0.07] bg-[#120D1E]/70 transition-[height] duration-150 ${
              paintEnabled && paintActive ? 'cursor-crosshair touch-none' : ''
            }`}
          >
            {/* Empty paint/drop lane guide */}
            {fxClips.length === 0 && !dragPayload && paintEnabled && paintActive && (
              <div className="pointer-events-none flex h-full items-center justify-center px-2">
                <span className="whitespace-nowrap text-[9.5px] font-semibold text-white/50">
                  {tr(
                    'Efekt aralığı çizmek için sürükle',
                    'Drag across rail to paint FX range'
                  )}
                </span>
              </div>
            )}

            {packedFx.items.map(({fx, lane}) => {
              const leftPct = Math.max(0, Math.min(100, (fx.timelineStart / safeDur) * 100));
              const widthPct = Math.max(4.5, Math.min(100 - leftPct, (fx.durationSec / safeDur) * 100));
              const isSel = selectedFxClipId === fx.id;
              const meta = resolveFxMeta(fx);
              const topPx = packedFx.laneCount > 1 ? (lane === 0 ? 2 : 22) : 2;
              const barHeightPx = packedFx.laneCount > 1 ? 18 : 22;

              return (
                <div
                  key={fx.id}
                  style={{
                    left: `${leftPct}%`,
                    width: `${widthPct}%`,
                    top: `${topPx}px`,
                    height: `${barHeightPx}px`,
                    backgroundColor: isSel ? `${meta.accent}52` : `${meta.accent}33`,
                    borderColor: isSel ? '#FFFFFF' : `${meta.accent}AA`,
                    boxShadow: isSel ? `0 0 10px ${meta.accent}55` : undefined,
                  }}
                  onPointerDown={(e) => startFxBarDrag(e, fx, 'move')}
                  className={`absolute flex touch-none items-center overflow-visible rounded-[6px] border transition-colors ${
                    isSel ? 'z-20 text-white' : 'z-10 text-white/95'
                  }`}
                >
                  {/* Left ergonomic trim handle (expanded touch hitbox) */}
                  <div
                    onPointerDown={(e) => startFxBarDrag(e, fx, 'trim-left')}
                    className="relative flex h-full w-3 shrink-0 cursor-ew-resize items-center justify-center rounded-l-[5px] bg-white/15 hover:bg-white/35 after:absolute after:-inset-x-2 after:-inset-y-1 after:content-['']"
                  >
                    <span className="h-2.5 w-[2px] rounded-full bg-white/90" />
                  </div>

                  <span className="min-w-0 flex-1 truncate px-1 text-[9px] font-bold leading-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                    {meta.label}
                  </span>

                  {/* Right ergonomic trim handle (expanded touch hitbox) */}
                  <div
                    onPointerDown={(e) => startFxBarDrag(e, fx, 'trim-right')}
                    className="relative flex h-full w-3 shrink-0 cursor-ew-resize items-center justify-center rounded-r-[5px] bg-white/15 hover:bg-white/35 after:absolute after:-inset-x-2 after:-inset-y-1 after:content-['']"
                  >
                    <span className="h-2.5 w-[2px] rounded-full bg-white/90" />
                  </div>
                </div>
              );
            })}

            {/* Live FX Card Drop Ghost Preview (Feature 8) */}
            {dragPayload?.kind === 'fx' && dragHoverTimeSec !== null && (() => {
              const ghostDur = Math.min(3.0, Math.max(0.5, safeDur - dragHoverTimeSec));
              const leftPct = Math.max(0, Math.min(95, (dragHoverTimeSec / safeDur) * 100));
              const widthPct = Math.max(6, Math.min(100 - leftPct, (ghostDur / safeDur) * 100));
              return (
                <div
                  style={{
                    left: `${leftPct}%`,
                    width: `${widthPct}%`,
                    borderColor: dragPayload.accent,
                    backgroundColor: `${dragPayload.accent}48`,
                    boxShadow: `0 0 14px ${dragPayload.accent}66`,
                  }}
                  className="pointer-events-none absolute inset-y-[2px] z-30 flex items-center justify-center rounded-[6px] border border-dashed px-1.5 text-[9.5px] font-extrabold text-white"
                >
                  <span className="truncate drop-shadow">{dragPayload.label}</span>
                </div>
              );
            })()}
          </div>
        )}

        {/* Main Filmstrip Video Clip & Animation Lane */}
        <div
          onPointerDown={handleVideoLanePointerDown}
          className={`relative h-[32px] w-full touch-none ${
            paintEnabled && paintActive ? 'cursor-crosshair' : 'cursor-pointer'
          }`}
        >
          {mainClips.map((clip, clipIdx) => {
            const cDur = clipTimelineDuration(clip);
            const leftPct = Math.max(0, Math.min(100, (clip.timelineStart / safeDur) * 100));
            const widthPct = Math.max(3, Math.min(100 - leftPct, (cDur / safeDur) * 100));
            const isSel = selectedClipId === clip.id;
            const isAnimDropTarget = dragPayload?.kind === 'anim' && dragHoverClipId === clip.id;
            const hasIn = Boolean(clip.animIn && clip.animIn !== 'none');
            const hasOut = Boolean(clip.animOut && clip.animOut !== 'none');
            const hasCombo = Boolean(clip.animCombo && clip.animCombo !== 'none');
            const inPct = hasIn
              ? Math.min(82, Math.max(14, ((clip.animInDurationSec ?? 0.6) / Math.max(0.2, cDur)) * 100))
              : 0;
            const outPct = hasOut
              ? Math.min(82, Math.max(14, ((clip.animOutDurationSec ?? 0.6) / Math.max(0.2, cDur)) * 100))
              : 0;
            const clipThumb =
              thumbnails.length > 0
                ? thumbnails[Math.min(thumbnails.length - 1, Math.floor((clipIdx / Math.max(1, mainClips.length)) * thumbnails.length))]
                : null;

            return (
              <div
                key={clip.id}
                style={{left: `${leftPct}%`, width: `${widthPct}%`}}
                className={`absolute bottom-[2px] top-[2px] overflow-hidden rounded-[6px] border transition-colors ${
                  isAnimDropTarget
                    ? 'z-20 border-[#38BDF8] bg-[#0C2738] ring-1 ring-[#38BDF8]/80'
                    : isSel
                      ? 'z-10 border-[var(--accent)]/85 bg-[#1B1926]'
                      : 'border-white/14 bg-[#14141B]'
                }`}
              >
                {/* Miniature real filmstrip background */}
                {clipThumb && (
                  <img
                    src={clipThumb}
                    alt=""
                    draggable={false}
                    className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-30"
                  />
                )}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/65 via-black/35 to-black/60" />

                {/* Active Animation Drop Zone Preview on Target Clip (Feature 8) */}
                {isAnimDropTarget && dragPayload?.kind === 'anim' && (
                  <div
                    style={{
                      backgroundColor: `${dragPayload.accent}55`,
                      borderColor: dragPayload.accent,
                    }}
                    className={`pointer-events-none absolute inset-y-0 z-20 border ${
                      dragPayload.animGroup === 'in'
                        ? 'left-0 w-[38%] rounded-r-md'
                        : dragPayload.animGroup === 'out'
                          ? 'right-0 w-[38%] rounded-l-md'
                          : 'inset-x-0'
                    }`}
                  />
                )}

                {/* Clip animation duration bars pinned to top edge */}
                {hasCombo ? (
                  <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[3.5px] bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400" />
                ) : (
                  <>
                    {hasIn && (
                      <div
                        style={{width: `${inPct}%`}}
                        className="pointer-events-none absolute left-0 top-0 z-10 h-[3.5px] rounded-r-full bg-gradient-to-r from-sky-400 to-cyan-300"
                      />
                    )}
                    {hasOut && (
                      <div
                        style={{width: `${outPct}%`}}
                        className="pointer-events-none absolute right-0 top-0 z-10 h-[3.5px] rounded-l-full bg-gradient-to-l from-violet-400 to-fuchsia-300"
                      />
                    )}
                  </>
                )}

                <div className="relative z-10 flex h-full items-center justify-between gap-1 px-1.5 pt-[2px]">
                  <span className="truncate text-[9.5px] font-bold text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                    {clip.label}
                  </span>
                  {widthPct >= 22 && (
                    <span className="font-mono-num shrink-0 text-[8.5px] font-semibold text-white/55">
                      {cDur.toFixed(1)}s
                    </span>
                  )}
                </div>
              </div>
            );
          })}

          {/* Active Range-Paint Draft Selection (Feature 9) */}
          {paintDraft && (() => {
            const leftPct = Math.max(0, Math.min(100, (paintDraft.startSec / safeDur) * 100));
            const widthPct = Math.max(
              3,
              Math.min(100 - leftPct, ((paintDraft.endSec - paintDraft.startSec) / safeDur) * 100)
            );
            const activeCol = paintDraft.canceling ? '#F43F5E' : paintAccent;
            return (
              <div
                style={{
                  left: `${leftPct}%`,
                  width: `${widthPct}%`,
                  borderColor: activeCol,
                  backgroundColor: `${activeCol}45`,
                  boxShadow: `0 0 14px ${activeCol}55`,
                }}
                className="pointer-events-none absolute inset-y-[1px] z-30 flex items-center justify-center rounded-[6px] border-2 px-1"
              >
                <span className="font-mono-num truncate text-[9px] font-extrabold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                  {(paintDraft.endSec - paintDraft.startSec).toFixed(1)}s
                </span>
              </div>
            );
          })()}
        </div>

        {/* Magnetic Snap Vertical Guide Line */}
        {activeSnapGuidePct !== null && (
          <div
            style={{left: `${activeSnapGuidePct}%`}}
            className="pointer-events-none absolute inset-y-0 z-30 w-[1.5px] -translate-x-1/2 bg-[#38BDF8] shadow-[0_0_8px_#38BDF8]"
          />
        )}

        {/* Live Drop Position Beacon when dragging an FX card */}
        {dragPayload?.kind === 'fx' && dragHoverTimeSec !== null && (
          <div
            style={{
              left: `${Math.min(100, Math.max(0, (dragHoverTimeSec / safeDur) * 100))}%`,
              backgroundColor: dragPayload.accent,
              boxShadow: `0 0 8px ${dragPayload.accent}`,
            }}
            className="pointer-events-none absolute inset-y-0 z-30 w-[2px] -translate-x-1/2"
          />
        )}

        {/* Live Playhead Needle */}
        <div
          style={{left: `${playheadPct}%`}}
          className="pointer-events-none absolute inset-y-0 z-30 w-[2px] -translate-x-1/2 bg-[var(--accent)] shadow-[0_0_8px_var(--accent)]"
        >
          <span className="absolute top-[1px] left-1/2 h-[6px] w-[6px] -translate-x-1/2 rotate-45 rounded-[1px] bg-[var(--accent)] shadow-sm" />
        </div>
        </div>
      </div>

      {/* Selected FX Quick Action Bar (only visible when an FX clip is tapped — zero clutter) */}
      {selectedFxClip && selectedFxMeta && !dragPayload && (
        <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-[#161520] px-2 py-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              style={{backgroundColor: selectedFxMeta.accent}}
              className="h-2 w-2 shrink-0 rounded-full"
            />
            <span className="truncate text-[10px] font-bold text-white">
              {selectedFxMeta.label}
            </span>
            <span className="font-mono-num shrink-0 text-[9.5px] font-medium text-white/55">
              {fmtShort(selectedFxClip.timelineStart)}–{fmtShort(selectedFxClip.timelineStart + selectedFxClip.durationSec)}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {onFitFxClipToSelected && selectedClipId && (
              <button
                type="button"
                onClick={() => {
                  onFitFxClipToSelected(selectedFxClip.id);
                  triggerMicroHaptic(7);
                }}
                title={tr('Seçili Klibe Sığdır', 'Fit to Selected Clip')}
                aria-label={tr('Seçili Klibe Sığdır', 'Fit to Selected Clip')}
                className="flex h-6 items-center gap-1 rounded-md border border-white/[0.1] bg-white/[0.05] px-1.5 text-[9.5px] font-bold text-white/80 transition-colors hover:border-white/25 hover:text-white active:scale-95"
              >
                <Maximize2 className="h-2.5 w-2.5 shrink-0" />
                <span className="hidden whitespace-nowrap min-[390px]:inline">
                  {tr('Klibe Sığdır', 'Fit Clip')}
                </span>
              </button>
            )}
            {onDuplicateFxClip && (
              <button
                type="button"
                onClick={() => {
                  onDuplicateFxClip(selectedFxClip.id);
                  triggerMicroHaptic(7);
                }}
                title={tr('Efekti Çoğalt', 'Duplicate FX')}
                aria-label={tr('Efekti Çoğalt', 'Duplicate FX')}
                className="flex h-6 w-6 items-center justify-center rounded-md border border-white/[0.1] bg-white/[0.05] text-white/80 transition-colors hover:border-white/25 hover:text-white active:scale-95"
              >
                <Copy className="h-2.5 w-2.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onDeleteFxClip(selectedFxClip.id);
                triggerMicroHaptic(9);
              }}
              title={tr('Efekti Sil', 'Delete FX')}
              aria-label={tr('Efekti Sil', 'Delete FX')}
              className="flex h-6 w-6 items-center justify-center rounded-md border border-rose-500/30 bg-rose-500/12 text-rose-300 transition-colors hover:bg-rose-500/25 hover:text-white active:scale-95"
            >
              <Trash2 className="h-2.5 w-2.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
