import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Check, Clock, Hourglass, Layers, Loader2, Minimize2, X} from 'lucide-react';
import {Lang, t} from '../data/i18n';
import {ExpJobDetailLevel, JobState} from '../data/models';

interface JobOverlayProps {
  job: JobState;
  lang: Lang;
  floatingDefault?: boolean;
  detailedMetrics?: boolean;
  detailLevel?: ExpJobDetailLevel;
  bottomRaised?: boolean;
  onChangeDetailLevel?: (level: ExpJobDetailLevel) => void;
  onExpandedChange?: (expanded: boolean) => void;
  onCancel: () => void;
}

const CAPSULE_FALLBACK_W = 148;
const CAPSULE_FALLBACK_H = 54;
const MODAL_RING_RADIUS = 17;
const MODAL_RING_CIRCUMFERENCE = 2 * Math.PI * MODAL_RING_RADIUS;
const CAPSULE_RING_RADIUS = 8.5;
const CAPSULE_RING_CIRCUMFERENCE = 2 * Math.PI * CAPSULE_RING_RADIUS;
const CAPSULE_POS_STORAGE_KEY = 'morph_job_capsule_pos_v2';
const DRAG_THRESHOLD_PX = 6;

type JobPhaseKind = 'prep' | 'transfer' | 'merge';

function detectJobPhase(step: string | undefined, progress: number): JobPhaseKind {
  const s = (step || '').toLowerCase();
  if (/birleştir|sonlandır|paket|hazır|zamanlama|analiz|mux|remux|merge|finaliz|ctts/.test(s)) {
    return 'merge';
  }
  if (/hazırlan|yüklen|bağlan|doğrula|taran|kuyruk|prepar|upload|connect/.test(s) && progress < 0.2) {
    return 'prep';
  }
  return progress < 0.08 ? 'prep' : 'transfer';
}

function getCapsuleActionLabel(step: string | undefined, title: string, lang: Lang): string {
  const s = (step || '').trim();
  const low = s.toLowerCase();
  if (/zaman damga|analiz/.test(low)) return lang === 'tr' ? 'Analiz ediliyor' : 'Analyzing';
  if (/sonlandır|zamanlama/.test(low)) return lang === 'tr' ? 'Sonlandırılıyor' : 'Finalizing';
  if (/birleştir|mux|remux|merge/.test(low)) return lang === 'tr' ? 'Birleştiriliyor' : 'Merging';
  if (/dönüştür|convert|kodlan|encode/.test(low)) return lang === 'tr' ? 'Dönüştürülüyor' : 'Converting';
  if (/sıkıştır|compress/.test(low)) return lang === 'tr' ? 'Sıkıştırılıyor' : 'Compressing';
  if (/yüklen|upload/.test(low)) return lang === 'tr' ? 'Hazırlanıyor' : 'Preparing';
  if (/hls\s+\d+\/\d+/i.test(s)) {
    const m = s.match(/HLS\s+\d+\/\d+/i);
    return m ? m[0] : s;
  }
  if (/^(?:video|ses|audio)\s*:/i.test(s)) return s;
  if (/indiriliyor|downloading/i.test(low)) return lang === 'tr' ? 'İndiriliyor' : 'Downloading';
  if (s.length > 0 && s.length <= 22) return s.replace(/[….]+$/, '');
  if (s.length > 22) return s.slice(0, 22).trim();
  return /indir|download/i.test(title)
    ? lang === 'tr'
      ? 'İndiriliyor'
      : 'Downloading'
    : lang === 'tr'
      ? 'İşleniyor'
      : 'Processing';
}

function readViewportSafeBounds(el?: HTMLElement | null) {
  if (typeof window === 'undefined') {
    return {minX: 10, maxX: 230, minY: 16, maxY: 750, w: 390, h: 844, safeBottom: 0, cw: CAPSULE_FALLBACK_W, ch: CAPSULE_FALLBACK_H};
  }
  const w = window.innerWidth;
  const h = window.innerHeight;
  const rect = el?.getBoundingClientRect();
  const cw = rect && rect.width > 40 ? rect.width : CAPSULE_FALLBACK_W;
  const ch = rect && rect.height > 28 ? rect.height : CAPSULE_FALLBACK_H;
  const cs = typeof document !== 'undefined' ? getComputedStyle(document.documentElement) : null;
  const safeTop = cs ? parseFloat(cs.getPropertyValue('--morph-safe-top')) || 0 : 0;
  const safeBottom = cs ? parseFloat(cs.getPropertyValue('--morph-safe-bottom')) || 0 : 0;
  return {
    minX: 10,
    maxX: Math.max(10, w - cw - 10),
    minY: Math.max(10, safeTop + 8),
    maxY: Math.max(10, h - ch - Math.max(12, safeBottom + 8)),
    w,
    h,
    safeBottom,
    cw,
    ch,
  };
}

function clampCapsulePos(x: number, y: number, el?: HTMLElement | null): {x: number; y: number} {
  const b = readViewportSafeBounds(el);
  return {
    x: Math.round(Math.max(b.minX, Math.min(b.maxX, x))),
    y: Math.round(Math.max(b.minY, Math.min(b.maxY, y))),
  };
}

function getInitialCapsulePos(bottomRaised: boolean): {x: number; y: number} {
  if (typeof window !== 'undefined') {
    try {
      const raw = window.sessionStorage.getItem(CAPSULE_POS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {x?: unknown; y?: unknown};
        if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
          return clampCapsulePos(parsed.x, parsed.y);
        }
      }
    } catch {
      // Ignore storage read errors
    }
  }
  const b = readViewportSafeBounds();
  const defaultX = b.maxX - 4;
  const defaultY = b.h - b.ch - (bottomRaised ? 162 : 90) - b.safeBottom;
  return clampCapsulePos(defaultX, defaultY);
}

function formatDurationShort(sec: number, lang: Lang): string {
  const s = Math.max(0, Math.round(sec));
  if (lang === 'tr') {
    if (s < 60) return `${s}sn`;
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m}dk ${String(rem).padStart(2, '0')}sn`;
  }
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${String(rem).padStart(2, '0')}s`;
}

export const JobOverlay: React.FC<JobOverlayProps> = ({
  job,
  lang,
  floatingDefault = true,
  detailedMetrics = false,
  detailLevel,
  bottomRaised = false,
  onChangeDetailLevel,
  onExpandedChange,
  onCancel,
}) => {
  const isRunning = job.status === 'running';
  const jobStep = job.status === 'running' ? job.step : undefined;
  const jobProgress = job.status === 'running' ? job.progress : 0;
  const effectiveDetailLevel: ExpJobDetailLevel =
    detailLevel ?? (detailedMetrics ? 'detailed' : 'standard');

  const [startedAt, setStartedAt] = useState<number>(() => Date.now());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [expanded, setExpanded] = useState<boolean>(() => !floatingDefault);
  const [capsulePos, setCapsulePos] = useState<{x: number; y: number}>(() =>
    getInitialCapsulePos(bottomRaised)
  );
  const [isDragging, setIsDragging] = useState(false);

  const wasRunningRef = useRef(false);
  const capsuleRef = useRef<HTMLButtonElement | null>(null);
  const capsuleSpinnerRef = useRef<SVGGElement | null>(null);
  const modalSpinnerRef = useRef<SVGGElement | null>(null);
  const modalIconRef = useRef<HTMLSpanElement | null>(null);
  const suppressClickRef = useRef(false);
  const cleanupDragRef = useRef<(() => void) | null>(null);
  const stageTrackerRef = useRef<{
    phase: JobPhaseKind;
    stageStartAt: number;
    stageStartPct: number;
    lastMovedPct: number;
    lastMovedAt: number;
  }>({
    phase: 'prep',
    stageStartAt: Date.now(),
    stageStartPct: 0,
    lastMovedPct: 0,
    lastMovedAt: Date.now(),
  });

  useEffect(() => {
    if (!isRunning) {
      wasRunningRef.current = false;
      setExpanded(!floatingDefault);
      setIsDragging(false);
      cleanupDragRef.current?.();
      return;
    }
    if (!wasRunningRef.current) {
      wasRunningRef.current = true;
      setExpanded(!floatingDefault);
      setCapsulePos(getInitialCapsulePos(bottomRaised));
      const start = Date.now();
      setStartedAt(start);
      setNowMs(start);
      stageTrackerRef.current = {
        phase: detectJobPhase(jobStep, jobProgress),
        stageStartAt: start,
        stageStartPct: jobProgress,
        lastMovedPct: jobProgress,
        lastMovedAt: start,
      };
    }
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [isRunning, floatingDefault, bottomRaised]);

  // Track active stage & real progress movement so ETA stays accurate during merging
  useEffect(() => {
    if (!isRunning) return;
    const now = Date.now();
    const nextPhase = detectJobPhase(jobStep, jobProgress);
    const tr = stageTrackerRef.current;
    if (nextPhase !== tr.phase) {
      tr.phase = nextPhase;
      tr.stageStartAt = now;
      tr.stageStartPct = jobProgress;
      tr.lastMovedPct = jobProgress;
      tr.lastMovedAt = now;
    } else if (Math.abs(jobProgress - tr.lastMovedPct) >= 0.004) {
      tr.lastMovedPct = jobProgress;
      tr.lastMovedAt = now;
    }
  }, [isRunning, jobStep, jobProgress]);

  useEffect(() => {
    onExpandedChange?.(isRunning && expanded);
  }, [isRunning, expanded, onExpandedChange]);

  useEffect(() => {
    const syncBounds = () => {
      setCapsulePos((prev) => clampCapsulePos(prev.x, prev.y, capsuleRef.current));
    };
    window.addEventListener('resize', syncBounds);
    window.addEventListener('orientationchange', syncBounds);
    return () => {
      window.removeEventListener('resize', syncBounds);
      window.removeEventListener('orientationchange', syncBounds);
      cleanupDragRef.current?.();
    };
  }, []);

  // Re-clamp if capsule text width changes while collapsed
  useEffect(() => {
    if (!isRunning || expanded || isDragging) return;
    setCapsulePos((prev) => {
      const clamped = clampCapsulePos(prev.x, prev.y, capsuleRef.current);
      if (clamped.x === prev.x && clamped.y === prev.y) return prev;
      return clamped;
    });
  }, [isRunning, expanded, isDragging, jobStep]);

  // JS requestAnimationFrame rotation ensures smooth 60fps spin even when Android/MIUI
  // battery saver or system ANIMATOR_DURATION_SCALE=0 freezes CSS keyframes.
  useEffect(() => {
    if (!isRunning) return;
    if (
      typeof document !== 'undefined' &&
      document.documentElement.classList.contains('reduce-motion')
    ) {
      return;
    }
    let rafId = 0;
    let lastTs = performance.now();
    let angle = 0;
    const tick = (now: number) => {
      const dt = Math.min(80, Math.max(0, now - lastTs));
      lastTs = now;
      angle = (angle + dt * 0.34) % 360;
      if (capsuleSpinnerRef.current) {
        capsuleSpinnerRef.current.setAttribute('transform', `rotate(${angle.toFixed(1)} 12 12)`);
      }
      if (modalSpinnerRef.current) {
        modalSpinnerRef.current.setAttribute('transform', `rotate(${angle.toFixed(1)} 22 22)`);
      }
      if (modalIconRef.current) {
        modalIconRef.current.style.transform = `rotate(${angle.toFixed(1)}deg)`;
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isRunning, expanded]);

  const handleCapsulePointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (e.pointerType === 'touch') {
        e.preventDefault();
      }
      e.stopPropagation();

      const pointerId = e.pointerId;
      const target = e.currentTarget;
      const startX = e.clientX;
      const startY = e.clientY;
      const originX = capsulePos.x;
      const originY = capsulePos.y;
      let dragged = false;
      let latestPos = {x: originX, y: originY};

      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!dragged && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
          dragged = true;
          setIsDragging(true);
          try {
            target.setPointerCapture(pointerId);
          } catch {
            // Ignore pointer capture errors
          }
        }
        if (!dragged) return;
        latestPos = clampCapsulePos(originX + dx, originY + dy, capsuleRef.current);
        setCapsulePos(latestPos);
      };

      const finish = (ev: PointerEvent, cancelled: boolean) => {
        if (ev.pointerId !== pointerId) return;
        cleanupDragRef.current?.();
        try {
          if (target.hasPointerCapture?.(pointerId)) {
            target.releasePointerCapture(pointerId);
          }
        } catch {
          // Ignore release errors
        }
        setIsDragging(false);

        if (dragged) {
          suppressClickRef.current = true;
          window.setTimeout(() => {
            suppressClickRef.current = false;
          }, 220);
          try {
            window.sessionStorage.setItem(CAPSULE_POS_STORAGE_KEY, JSON.stringify(latestPos));
          } catch {
            // Ignore storage write errors
          }
          return;
        }

        if (!cancelled) {
          suppressClickRef.current = true;
          window.setTimeout(() => {
            suppressClickRef.current = false;
          }, 220);
          setExpanded(true);
        }
      };

      const onUp = (ev: PointerEvent) => finish(ev, false);
      const onCancel = (ev: PointerEvent) => finish(ev, true);

      const detach = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        if (cleanupDragRef.current === detach) {
          cleanupDragRef.current = null;
        }
      };

      cleanupDragRef.current?.();
      cleanupDragRef.current = detach;

      window.addEventListener('pointermove', onMove, {passive: true});
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
    },
    [capsulePos.x, capsulePos.y]
  );

  if (!isRunning) return null;

  const pct = Math.min(100, Math.max(0, Math.round(job.progress * 100)));
  const elapsedSec = Math.max(0, (nowMs - startedAt) / 1000);
  const trState = stageTrackerRef.current;
  const activePhase = detectJobPhase(job.step, job.progress);
  const stalledSec = Math.max(0, (nowMs - trState.lastMovedAt) / 1000);

  let etaSec: number | null = null;
  if (stalledSec <= 3.5 && job.progress >= 0.08 && job.progress < 0.99 && elapsedSec >= 1.5) {
    if (activePhase === 'merge' && job.progress > trState.stageStartPct + 0.015) {
      const stageElapsed = Math.max(0.5, (nowMs - trState.stageStartAt) / 1000);
      const stageDelta = job.progress - trState.stageStartPct;
      const rate = stageDelta / stageElapsed;
      if (rate > 0.0005) {
        etaSec = (1 - job.progress) / rate;
      }
    } else if (activePhase !== 'merge') {
      etaSec = (elapsedSec * (1 - job.progress)) / job.progress;
    }
  }
  if (etaSec !== null && (etaSec < 1 || etaSec > 36000 || !Number.isFinite(etaSec))) {
    etaSec = null;
  }

  const capsuleAction = getCapsuleActionLabel(job.step, job.title, lang);
  const capsuleRingOffset = CAPSULE_RING_CIRCUMFERENCE * (1 - Math.max(6, pct) / 100);
  const modalRingOffset = MODAL_RING_CIRCUMFERENCE * (1 - Math.max(6, pct) / 100);

  if (!expanded) {
    return (
      <button
        ref={capsuleRef}
        type="button"
        onPointerDown={handleCapsulePointerDown}
        onClick={() => {
          if (suppressClickRef.current) return;
          setExpanded(true);
        }}
        onContextMenu={(e) => e.preventDefault()}
        aria-label={`${job.title} (%${pct}) · ${capsuleAction} — ${
          lang === 'tr' ? 'Detayları açmak için dokun, taşımak için sürükle' : 'Tap to expand, drag to move'
        }`}
        title={`${job.title} (%${pct}) · ${capsuleAction}`}
        style={{
          left: `${capsulePos.x}px`,
          top: `${capsulePos.y}px`,
        }}
        className={`fixed z-[75] flex min-h-[50px] min-w-[108px] max-w-[168px] touch-none select-none flex-col items-center justify-center rounded-full border bg-[var(--surface)]/95 px-3.5 py-1.5 backdrop-blur-xl ${
          isDragging
            ? 'scale-[1.03] border-[var(--accent)] shadow-[0_12px_30px_rgba(0,0,0,0.48)]'
            : 'border-[var(--accent)]/65 shadow-[0_8px_22px_rgba(0,0,0,0.36)] active:scale-95'
        }`}
      >
        <div className="flex items-center justify-center gap-1.5">
          <svg className="h-[20px] w-[20px] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <circle
              cx="12"
              cy="12"
              r={CAPSULE_RING_RADIUS}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              className="text-[var(--line)] opacity-55"
            />
            <circle
              cx="12"
              cy="12"
              r={CAPSULE_RING_RADIUS}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray={CAPSULE_RING_CIRCUMFERENCE}
              strokeDashoffset={capsuleRingOffset}
              transform="rotate(-90 12 12)"
              className="text-[var(--accent)] transition-[stroke-dashoffset] duration-200"
            />
            <g ref={capsuleSpinnerRef} transform="rotate(0 12 12)">
              <circle
                cx="12"
                cy="12"
                r={CAPSULE_RING_RADIUS}
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeDasharray={`10 ${(CAPSULE_RING_CIRCUMFERENCE - 10).toFixed(2)}`}
                className="text-[var(--accent-text)] opacity-95"
              />
            </g>
          </svg>
          <span className="font-mono-num text-[13px] font-extrabold leading-none tracking-tight text-[var(--ink)]">
            %{pct}
          </span>
        </div>
        <span className="mt-0.5 max-w-[140px] truncate text-[10px] font-semibold leading-tight text-[var(--accent-text)]">
          {capsuleAction}
        </span>
      </button>
    );
  }

  const nextDetailLevel: ExpJobDetailLevel =
    effectiveDetailLevel === 'basic'
      ? 'standard'
      : effectiveDetailLevel === 'standard'
        ? 'detailed'
        : 'basic';
  const detailLevelLabel =
    effectiveDetailLevel === 'basic'
      ? lang === 'tr'
        ? 'Temel'
        : 'Basic'
      : effectiveDetailLevel === 'detailed'
        ? lang === 'tr'
          ? 'Ayrıntılı'
          : 'Detailed'
        : lang === 'tr'
          ? 'Standart'
          : 'Standard';

  const phaseIndex = activePhase === 'prep' ? 0 : activePhase === 'transfer' ? 1 : 2;
  const stageSteps = [
    {id: 'prep', label: lang === 'tr' ? 'Hazırlık' : 'Prepare'},
    {id: 'transfer', label: lang === 'tr' ? 'Aktarım' : 'Transfer'},
    {id: 'merge', label: lang === 'tr' ? 'Birleştirme' : 'Finalize'},
  ];

  const pacePctPerSec =
    elapsedSec >= 2 && job.progress > 0.02
      ? ((job.progress * 100) / elapsedSec).toFixed(1)
      : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={job.title}
      onClick={() => setExpanded(false)}
      className="fixed inset-0 z-[98] flex items-start justify-center bg-black/68 px-3 pt-[calc(var(--morph-safe-top)+0.75rem)] backdrop-blur-sm sm:pt-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[82dvh] w-full max-w-sm overflow-y-auto rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5 text-[var(--ink)] shadow-2xl"
      >
        <div className="flex items-start gap-3">
          <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[var(--accent)]/35 bg-[var(--accent)]/12">
            <svg className="h-11 w-11" viewBox="0 0 44 44" aria-hidden="true">
              <circle
                cx="22"
                cy="22"
                r={MODAL_RING_RADIUS}
                fill="none"
                stroke="currentColor"
                strokeWidth="2.75"
                className="text-[var(--line)] opacity-55"
              />
              <circle
                cx="22"
                cy="22"
                r={MODAL_RING_RADIUS}
                fill="none"
                stroke="currentColor"
                strokeWidth="2.75"
                strokeLinecap="round"
                strokeDasharray={MODAL_RING_CIRCUMFERENCE}
                strokeDashoffset={modalRingOffset}
                transform="rotate(-90 22 22)"
                className="text-[var(--accent)] transition-[stroke-dashoffset] duration-200"
              />
              <g ref={modalSpinnerRef} transform="rotate(0 22 22)">
                <circle
                  cx="22"
                  cy="22"
                  r={MODAL_RING_RADIUS}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.75"
                  strokeLinecap="round"
                  strokeDasharray={`16 ${(MODAL_RING_CIRCUMFERENCE - 16).toFixed(2)}`}
                  className="text-[var(--accent-text)] opacity-90"
                />
              </g>
            </svg>
            <span
              ref={modalIconRef}
              aria-hidden="true"
              style={{willChange: 'transform'}}
              className="pointer-events-none absolute inset-0 flex items-center justify-center text-[var(--accent-text)]"
            >
              <Loader2 className="h-4 w-4" />
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent-text)]">
                {t('Working', lang)}
              </p>
              {onChangeDetailLevel && (
                <button
                  type="button"
                  onClick={() => onChangeDetailLevel(nextDetailLevel)}
                  aria-label={
                    lang === 'tr'
                      ? `Detay seviyesi: ${detailLevelLabel}`
                      : `Detail level: ${detailLevelLabel}`
                  }
                  title={lang === 'tr' ? 'Detay kademesini değiştir' : 'Switch detail level'}
                  className="flex min-h-[30px] shrink-0 items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2 text-[10.5px] font-bold text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)]"
                >
                  <Layers className="h-3 w-3 text-[var(--accent-text)]" />
                  <span>{detailLevelLabel}</span>
                </button>
              )}
            </div>
            <h3 className="mt-0.5 truncate text-base font-extrabold leading-tight">{job.title}</h3>
            <p className="mt-1 truncate text-xs leading-snug text-[var(--muted)]">
              {job.step || t('PrivacyFootnote', lang)}
            </p>
          </div>
        </div>

        <div
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-[var(--inset)]"
        >
          <div
            className="morph-progress-fill relative h-full overflow-hidden rounded-full transition-[width] duration-150"
            style={{width: `${Math.max(4, pct)}%`}}
          >
            <div className="morph-progress-sheen pointer-events-none absolute inset-0" />
          </div>
        </div>

        <div className="mt-3.5 flex items-center justify-between gap-2">
          <div className="font-mono-num flex min-w-0 items-center gap-2.5 overflow-hidden whitespace-nowrap">
            <span className="shrink-0 text-sm font-extrabold text-[var(--accent-text)]">%{pct}</span>
            {effectiveDetailLevel !== 'basic' && elapsedSec >= 1 && (
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[var(--muted)]">
                <Clock className="h-3.5 w-3.5 shrink-0" />
                {formatDurationShort(elapsedSec, lang)}
              </span>
            )}
            {effectiveDetailLevel !== 'basic' && etaSec !== null && (
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[var(--muted)]">
                <Hourglass className="h-3.5 w-3.5 shrink-0" />
                {formatDurationShort(etaSec, lang)}
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setExpanded(false);
              }}
              aria-label={lang === 'tr' ? 'Yüzen kapsüle küçült' : 'Collapse to floating capsule'}
              title={lang === 'tr' ? 'Yüzen kapsüle küçült' : 'Collapse to floating capsule'}
              className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--accent-text)] transition-colors hover:border-[var(--accent)] active:scale-95"
            >
              <Minimize2 className="h-4 w-4" />
            </button>
            {job.canCancel && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCancel();
                }}
                aria-label={t('Cancel', lang)}
                title={t('Cancel', lang)}
                className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border border-rose-500/35 bg-rose-500/10 text-rose-400 transition-colors hover:border-rose-400/70 hover:bg-rose-500/20 active:scale-95"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {effectiveDetailLevel === 'detailed' && (
          <div className="mt-3.5 space-y-2.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
            <div className="grid grid-cols-3 gap-1.5">
              {stageSteps.map((st, idx) => {
                const done = idx < phaseIndex;
                const active = idx === phaseIndex;
                return (
                  <div
                    key={st.id}
                    className={`flex items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-center text-[10.5px] font-bold leading-tight break-normal ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : done
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                          : 'border-[var(--line)] bg-[var(--surface)]/60 text-[var(--muted)]'
                    }`}
                  >
                    {done && <Check className="h-3 w-3 shrink-0" />}
                    <span>{st.label}</span>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
              <span className="min-w-0 flex-1 break-normal leading-snug text-[var(--ink)]">
                {job.step || capsuleAction}
              </span>
              {pacePctPerSec && (
                <span className="font-mono-num shrink-0 font-bold text-[var(--accent-text)]">
                  %{pacePctPerSec}/{lang === 'tr' ? 'sn' : 's'}
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
