import React, {useEffect, useRef, useState} from 'react';
import {Clock, Hourglass, Loader2, Maximize2, Minimize2, X} from 'lucide-react';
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
  const wasRunningRef = useRef(false);
  const spinnerRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!isRunning) {
      wasRunningRef.current = false;
      setExpanded(!floatingDefault);
      return;
    }
    if (!wasRunningRef.current) {
      wasRunningRef.current = true;
      setExpanded(!floatingDefault);
      const start = Date.now();
      setStartedAt(start);
      setNowMs(start);
    }
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [isRunning, floatingDefault]);

  useEffect(() => {
    onExpandedChange?.(isRunning && expanded);
  }, [isRunning, expanded, onExpandedChange]);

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
      angle = (angle + dt * 0.36) % 360;
      if (spinnerRef.current) {
        spinnerRef.current.style.transform = `rotate(${angle.toFixed(1)}deg)`;
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isRunning, expanded]);

  if (!isRunning) return null;

  const pct = Math.min(100, Math.max(0, Math.round(job.progress * 100)));
  const elapsedSec = Math.max(0, (nowMs - startedAt) / 1000);
  const etaSec =
    job.progress >= 0.08 && job.progress < 0.99 && elapsedSec >= 1.5
      ? (elapsedSec * (1 - job.progress)) / job.progress
      : null;

  const ringCircumference = 94.25;
  const ringOffset = ringCircumference * (1 - Math.max(6, pct) / 100);
  const floatingBottomClass = bottomRaised
    ? 'bottom-[calc(var(--morph-safe-bottom)+5.15rem)]'
    : 'bottom-[calc(var(--morph-safe-bottom)+1rem)]';

  if (!expanded) {
    return (
      <div
        role="status"
        aria-label={job.title}
        className={`fixed right-3 ${floatingBottomClass} left-3 z-[72] mx-auto flex max-w-md items-center gap-2.5 rounded-2xl border border-[var(--accent)]/50 bg-[var(--surface)]/96 px-3 py-2.5 text-[var(--ink)] shadow-2xl backdrop-blur-xl transition-[bottom] duration-200`}
      >
        <div
          role="button"
          tabIndex={0}
          onClick={() => setExpanded(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setExpanded(true);
            }
          }}
          aria-label={lang === 'tr' ? 'İşlem detaylarını aç' : 'Expand job details'}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 select-none"
        >
          <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--accent)]/35 bg-[var(--accent)]/12">
            <svg className="h-9 w-9 -rotate-90" viewBox="0 0 36 36" aria-hidden="true">
              <circle
                cx="18"
                cy="18"
                r="15"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                className="text-[var(--line)] opacity-55"
              />
              <circle
                cx="18"
                cy="18"
                r="15"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="text-[var(--accent)] transition-[stroke-dashoffset] duration-200"
              />
            </svg>
            <span
              ref={spinnerRef}
              aria-hidden="true"
              style={{willChange: 'transform'}}
              className="absolute flex h-5 w-5 items-center justify-center text-[var(--accent-text)]"
            >
              <Loader2 className="h-4 w-4" />
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[13px] font-extrabold leading-tight text-[var(--ink)]">
                {job.title}
              </span>
              <span className="font-mono-num shrink-0 text-xs font-extrabold text-[var(--accent-text)]">
                %{pct}
              </span>
            </div>

            {(detailedMetrics || Boolean(job.step)) && (
              <div className="mt-0.5 flex items-center gap-2 overflow-hidden whitespace-nowrap text-[10.5px] text-[var(--muted)]">
                {job.step ? (
                  <span className="min-w-0 flex-1 truncate">{job.step}</span>
                ) : (
                  <span className="min-w-0 flex-1 truncate">{t('Working', lang)}</span>
                )}
                {detailedMetrics && elapsedSec >= 1 && (
                  <span className="font-mono-num inline-flex shrink-0 items-center gap-1">
                    <Clock className="h-3 w-3 shrink-0" />
                    {formatDurationShort(elapsedSec, lang)}
                  </span>
                )}
                {detailedMetrics && etaSec !== null && (
                  <span className="font-mono-num inline-flex shrink-0 items-center gap-1">
                    <Hourglass className="h-3 w-3 shrink-0" />~{formatDurationShort(etaSec, lang)}
                  </span>
                )}
              </div>
            )}

            <div
              role="progressbar"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
              className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[var(--inset)]"
            >
              <div
                className="morph-progress-fill relative h-full overflow-hidden rounded-full transition-[width] duration-150"
                style={{width: `${Math.max(4, pct)}%`}}
              >
                <div className="morph-progress-sheen pointer-events-none absolute inset-0" />
              </div>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setExpanded(true);
            }}
            aria-label={lang === 'tr' ? 'Detayları aç' : 'Expand details'}
            title={lang === 'tr' ? 'Detayları aç' : 'Expand details'}
            className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--accent-text)] transition-colors hover:border-[var(--accent)] active:scale-95"
          >
            <Maximize2 className="h-4 w-4" />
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
          aria-label={lang === 'tr' ? 'Yüzen çubuğa küçült' : 'Collapse to floating bar'}
          className="mx-auto mb-3.5 block h-1.5 w-11 rounded-full bg-[var(--line)] sm:hidden"
        />

        <div className="flex items-start gap-3">
          <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[var(--accent)]/35 bg-[var(--accent)]/12">
            <svg className="h-10 w-10 -rotate-90" viewBox="0 0 36 36" aria-hidden="true">
              <circle
                cx="18"
                cy="18"
                r="15"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                className="text-[var(--line)] opacity-55"
              />
              <circle
                cx="18"
                cy="18"
                r="15"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="text-[var(--accent)] transition-[stroke-dashoffset] duration-200"
              />
            </svg>
            <span
              ref={spinnerRef}
              aria-hidden="true"
              style={{willChange: 'transform'}}
              className="absolute flex h-5 w-5 items-center justify-center text-[var(--accent-text)]"
            >
              <Loader2 className="h-4.5 w-4.5" />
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
              aria-label={lang === 'tr' ? 'Yüzen çubuğa küçült' : 'Collapse to floating bar'}
              title={lang === 'tr' ? 'Yüzen çubuğa küçült' : 'Collapse to floating bar'}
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
