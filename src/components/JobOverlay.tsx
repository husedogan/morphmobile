import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Clock, Hourglass, Loader2, Minimize2, X} from 'lucide-react';
import {Lang, t} from '../data/i18n';
import {JobState} from '../data/models';

interface JobOverlayProps {
  job: JobState;
  lang: Lang;
  floatingDefault?: boolean;
  detailedMetrics?: boolean;
  bottomRaised?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  onCancel: () => void;
}

const ORB_SIZE = 58;
const ORB_RADIUS = 23.5;
const ORB_CIRCUMFERENCE = 2 * Math.PI * ORB_RADIUS;
const MODAL_RING_RADIUS = 17;
const MODAL_RING_CIRCUMFERENCE = 2 * Math.PI * MODAL_RING_RADIUS;
const ORB_POS_STORAGE_KEY = 'morph_job_orb_pos_v1';
const DRAG_THRESHOLD_PX = 6;

function readOrbBounds() {
  if (typeof window === 'undefined') {
    return {minX: 10, maxX: 320, minY: 16, maxY: 740, w: 390, h: 844, safeBottom: 0};
  }
  const w = window.innerWidth;
  const h = window.innerHeight;
  const cs = typeof document !== 'undefined' ? getComputedStyle(document.documentElement) : null;
  const safeTop = cs ? parseFloat(cs.getPropertyValue('--morph-safe-top')) || 0 : 0;
  const safeBottom = cs ? parseFloat(cs.getPropertyValue('--morph-safe-bottom')) || 0 : 0;
  return {
    minX: 10,
    maxX: Math.max(10, w - ORB_SIZE - 10),
    minY: Math.max(10, safeTop + 8),
    maxY: Math.max(10, h - ORB_SIZE - Math.max(12, safeBottom + 8)),
    w,
    h,
    safeBottom,
  };
}

function clampOrbPos(x: number, y: number): {x: number; y: number} {
  const b = readOrbBounds();
  return {
    x: Math.round(Math.max(b.minX, Math.min(b.maxX, x))),
    y: Math.round(Math.max(b.minY, Math.min(b.maxY, y))),
  };
}

function getInitialOrbPos(bottomRaised: boolean): {x: number; y: number} {
  if (typeof window !== 'undefined') {
    try {
      const raw = window.sessionStorage.getItem(ORB_POS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {x?: unknown; y?: unknown};
        if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
          return clampOrbPos(parsed.x, parsed.y);
        }
      }
    } catch {
      // Ignore storage read errors
    }
  }
  const b = readOrbBounds();
  const defaultX = b.maxX - 8;
  const defaultY = b.h - ORB_SIZE - (bottomRaised ? 164 : 92) - b.safeBottom;
  return clampOrbPos(defaultX, defaultY);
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
  bottomRaised = false,
  onExpandedChange,
  onCancel,
}) => {
  const isRunning = job.status === 'running';
  const [startedAt, setStartedAt] = useState<number>(() => Date.now());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [expanded, setExpanded] = useState<boolean>(() => !floatingDefault);
  const [orbPos, setOrbPos] = useState<{x: number; y: number}>(() => getInitialOrbPos(bottomRaised));
  const [isDragging, setIsDragging] = useState(false);

  const wasRunningRef = useRef(false);
  const orbSpinnerRef = useRef<SVGGElement | null>(null);
  const modalSpinnerRef = useRef<SVGGElement | null>(null);
  const modalIconRef = useRef<HTMLSpanElement | null>(null);
  const suppressClickRef = useRef(false);
  const cleanupDragRef = useRef<(() => void) | null>(null);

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
      setOrbPos(getInitialOrbPos(bottomRaised));
      const start = Date.now();
      setStartedAt(start);
      setNowMs(start);
    }
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [isRunning, floatingDefault, bottomRaised]);

  useEffect(() => {
    onExpandedChange?.(isRunning && expanded);
  }, [isRunning, expanded, onExpandedChange]);

  useEffect(() => {
    const syncBounds = () => {
      setOrbPos((prev) => clampOrbPos(prev.x, prev.y));
    };
    window.addEventListener('resize', syncBounds);
    window.addEventListener('orientationchange', syncBounds);
    return () => {
      window.removeEventListener('resize', syncBounds);
      window.removeEventListener('orientationchange', syncBounds);
      cleanupDragRef.current?.();
    };
  }, []);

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
      angle = (angle + dt * 0.32) % 360;
      if (orbSpinnerRef.current) {
        orbSpinnerRef.current.setAttribute('transform', `rotate(${angle.toFixed(1)} 29 29)`);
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

  const handleOrbPointerDown = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (e.pointerType === 'touch') {
      e.preventDefault();
    }
    e.stopPropagation();

    const pointerId = e.pointerId;
    const target = e.currentTarget;
    const startX = e.clientX;
    const startY = e.clientY;
    const originX = orbPos.x;
    const originY = orbPos.y;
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
      latestPos = clampOrbPos(originX + dx, originY + dy);
      setOrbPos(latestPos);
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
          window.sessionStorage.setItem(ORB_POS_STORAGE_KEY, JSON.stringify(latestPos));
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
  }, [orbPos.x, orbPos.y]);

  if (!isRunning) return null;

  const pct = Math.min(100, Math.max(0, Math.round(job.progress * 100)));
  const elapsedSec = Math.max(0, (nowMs - startedAt) / 1000);
  const etaSec =
    job.progress >= 0.08 && job.progress < 0.99 && elapsedSec >= 1.5
      ? (elapsedSec * (1 - job.progress)) / job.progress
      : null;

  const orbOffset = ORB_CIRCUMFERENCE * (1 - Math.max(6, pct) / 100);
  const modalRingOffset = MODAL_RING_CIRCUMFERENCE * (1 - Math.max(6, pct) / 100);
  const orbTitle =
    detailedMetrics && elapsedSec >= 1
      ? `${job.title} (%${pct}) · ${formatDurationShort(elapsedSec, lang)}`
      : `${job.title} (%${pct})`;

  if (!expanded) {
    return (
      <button
        type="button"
        onPointerDown={handleOrbPointerDown}
        onClick={() => {
          if (suppressClickRef.current) return;
          setExpanded(true);
        }}
        onContextMenu={(e) => e.preventDefault()}
        aria-label={`${orbTitle} — ${lang === 'tr' ? 'Detayları açmak için dokun, taşımak için sürükle' : 'Tap to expand, drag to move'}`}
        title={orbTitle}
        style={{
          left: `${orbPos.x}px`,
          top: `${orbPos.y}px`,
          width: `${ORB_SIZE}px`,
          height: `${ORB_SIZE}px`,
        }}
        className={`fixed z-[75] flex touch-none select-none items-center justify-center rounded-full border bg-[var(--surface)]/95 backdrop-blur-xl ${
          isDragging
            ? 'scale-105 border-[var(--accent)] shadow-[0_12px_30px_rgba(0,0,0,0.48)]'
            : 'border-[var(--accent)]/65 shadow-[0_8px_22px_rgba(0,0,0,0.36)] active:scale-95'
        }`}
      >
        <svg className="pointer-events-none h-full w-full" viewBox="0 0 58 58" aria-hidden="true">
          <circle
            cx="29"
            cy="29"
            r={ORB_RADIUS}
            fill="none"
            stroke="currentColor"
            strokeWidth="3.25"
            className="text-[var(--line)] opacity-55"
          />
          <circle
            cx="29"
            cy="29"
            r={ORB_RADIUS}
            fill="none"
            stroke="currentColor"
            strokeWidth="3.25"
            strokeLinecap="round"
            strokeDasharray={ORB_CIRCUMFERENCE}
            strokeDashoffset={orbOffset}
            transform="rotate(-90 29 29)"
            className="text-[var(--accent)] transition-[stroke-dashoffset] duration-200"
          />
          <g ref={orbSpinnerRef} transform="rotate(0 29 29)">
            <circle
              cx="29"
              cy="29"
              r={ORB_RADIUS}
              fill="none"
              stroke="currentColor"
              strokeWidth="3.25"
              strokeLinecap="round"
              strokeDasharray={`20 ${(ORB_CIRCUMFERENCE - 20).toFixed(2)}`}
              className="text-[var(--accent-text)] opacity-90"
            />
          </g>
        </svg>
        <span
          className={`font-mono-num pointer-events-none absolute inset-0 flex items-center justify-center font-extrabold leading-none tracking-tight text-[var(--ink)] ${
            pct >= 100 ? 'text-[10.5px]' : 'text-[12px]'
          }`}
        >
          %{pct}
        </span>
      </button>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={job.title}
      onClick={() => setExpanded(false)}
      className="fixed inset-0 z-[98] flex items-end justify-center bg-black/68 backdrop-blur-sm sm:items-center sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-t-3xl border-t border-[var(--line)] bg-[var(--surface)] px-5 pt-4 pb-[calc(var(--morph-safe-bottom)+1.25rem)] text-[var(--ink)] shadow-2xl sm:rounded-3xl sm:border sm:p-6"
      >
        <button
          type="button"
          onClick={() => setExpanded(false)}
          aria-label={lang === 'tr' ? 'Yüzen simgeye küçült' : 'Collapse to floating orb'}
          className="mx-auto mb-3.5 block h-1.5 w-11 rounded-full bg-[var(--line)] sm:hidden"
        />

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
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent-text)]">
              {t('Working', lang)}
            </p>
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
            {elapsedSec >= 1 && (
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[var(--muted)]">
                <Clock className="h-3.5 w-3.5 shrink-0" />
                {formatDurationShort(elapsedSec, lang)}
              </span>
            )}
            {etaSec !== null && (
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[var(--muted)]">
                <Hourglass className="h-3.5 w-3.5 shrink-0" />~{formatDurationShort(etaSec, lang)}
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
              aria-label={lang === 'tr' ? 'Yüzen simgeye küçült' : 'Collapse to floating orb'}
              title={lang === 'tr' ? 'Yüzen simgeye küçült' : 'Collapse to floating orb'}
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
      </div>
    </div>
  );
};
