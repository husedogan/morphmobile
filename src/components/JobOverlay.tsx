import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Gauge,
  Hourglass,
  Layers,
  Minimize2,
  Pause,
  Play,
  Square,
  Terminal,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import {Lang} from '../data/i18n';
import {ExpJobDetailLevel, ExportResult, JobState, JobTelemetryMeta, formatBytes} from '../data/models';
import {
  JobTraceEntry,
  JobTraceSnapshot,
  appendJobTrace,
  formatJobTelemetryReport,
  loadLastJobTelemetry,
  saveLastJobTelemetry,
} from '../engine/jobTelemetry';
import {sanitizeTelemetryStep} from '../engine/linkDownloader';
import {isNativeApp} from '../engine/nativeBridge';
import {LongPressTruncatedText} from './LongPressFullName';

export interface JobDownloadReadyNotice {
  id: string;
  result: ExportResult;
  folderName?: string | null;
  subtitle?: string;
  wasExpanded?: boolean;
}

export interface JobLinkFailedNotice {
  id: string;
  title: string;
  message: string;
  reportCode?: string;
  nextStep?: string;
  meta?: JobTelemetryMeta;
}

interface JobOverlayProps {
  job: JobState;
  lang: Lang;
  floatingDefault?: boolean;
  detailedMetrics?: boolean;
  detailLevel?: ExpJobDetailLevel;
  technicalUnlocked?: boolean;
  collapseSignal?: number;
  expandSignal?: number;
  bottomRaised?: boolean;
  paused?: boolean;
  downloadReadyNotice?: JobDownloadReadyNotice | null;
  linkFailedNotice?: JobLinkFailedNotice | null;
  hideLinkFailNotice?: boolean;
  onChangeDetailLevel?: (level: ExpJobDetailLevel) => void;
  onExpandedChange?: (expanded: boolean) => void;
  onCancel: () => void;
  onTogglePause?: () => void;
  canSwitchToCapsule?: boolean;
  onSwitchToCapsule?: () => void;
  canSwitchToBottomBar?: boolean;
  onSwitchToBottomBar?: () => void;
  onOpenDownloadResult?: () => void;
  onNavigateToErrorDetails?: () => void;
  onDismissTerminal?: () => void;
}

export const CapsuleMorphIcon: React.FC<{className?: string}> = ({className}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <rect x="2.5" y="11" width="15" height="9" rx="4.5" />
    <circle cx="7" cy="15.5" r="1.9" fill="currentColor" stroke="none" />
    <path d="M10.8 15.5h3.6" />
    <path d="M14.2 9.8 20.5 3.5" />
    <path d="M16 3.5h4.5V8" />
  </svg>
);

export interface BottomProgressBarCardProps {
  pct: number;
  elapsedSec: number;
  lang: Lang;
  indeterminate?: boolean;
  stepLabel?: string;
  sourceDomain?: string;
  accelMultiplier?: number | null;
  onExpand: () => void;
  onCancel: () => void;
  onSwitchToCapsule?: () => void;
}

export const BottomProgressBarCard: React.FC<BottomProgressBarCardProps> = ({
  pct,
  elapsedSec,
  lang,
  indeterminate,
  stepLabel,
  sourceDomain,
  accelMultiplier,
  onExpand,
  onCancel,
  onSwitchToCapsule,
}) => {
  const safePct = Math.min(100, Math.max(0, Math.round(pct)));
  const cleanStep = sanitizeTelemetryStep(stepLabel).trim();
  const validAccel =
    typeof accelMultiplier === 'number' && accelMultiplier >= 2 && accelMultiplier <= 8
      ? Math.round(accelMultiplier)
      : null;
  const elapsedText = `${Math.max(0, Math.floor(elapsedSec))} ${lang === 'tr' ? 'sn' : 's'}`;
  const pctLabel = indeterminate ? (lang === 'tr' ? 'Ölçülüyor' : 'Measuring') : `%${safePct}`;

  return (
    <div className="flex w-full items-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 shadow-[0_8px_24px_-8px_rgba(15,23,42,0.16)] dark:border-[var(--accent)]/40 dark:shadow-[0_10px_28px_-8px_rgba(0,0,0,0.55)]">
      <button
        type="button"
        onClick={onExpand}
        aria-label={lang === 'tr' ? 'İlerleme ayrıntılarını aç' : 'Open progress details'}
        className="flex min-w-0 flex-1 flex-col rounded-xl text-left transition-opacity active:opacity-90"
      >
        {sourceDomain && (
          <div className="mb-1 flex items-center justify-end px-2.5">
            <span className="truncate text-right text-[10px] font-medium leading-none text-[var(--muted)]">
              {sourceDomain}
            </span>
          </div>
        )}

        {/* Thick rounded-full pill progress bar matching top primary bar with Day/Night contrast-safe clipped Inside-Right % */}
        <div
          role="progressbar"
          aria-valuenow={indeterminate ? undefined : safePct}
          aria-valuemin={0}
          aria-valuemax={100}
          className="relative flex h-[26px] w-full items-center overflow-hidden rounded-full border border-[var(--line)]/75 bg-[var(--inset)]"
        >
          {indeterminate ? (
            <div className="morph-indeterminate-bar absolute inset-y-0 left-0 rounded-full bg-[var(--accent)]" />
          ) : (
            <div
              className="morph-progress-fill absolute inset-y-0 left-0 overflow-hidden rounded-full transition-[width] duration-200"
              style={{width: `${safePct}%`}}
            >
              <div className="morph-progress-sheen pointer-events-none absolute inset-0" />
            </div>
          )}
          <span className="font-mono-num relative z-10 ml-auto pr-2.5 pl-2 text-[11px] font-extrabold leading-none tracking-tight text-[var(--ink)]">
            {pctLabel}
          </span>
          {!indeterminate && safePct > 0 && (
            <span
              aria-hidden="true"
              style={{clipPath: `inset(0 ${Math.max(0, 100 - safePct)}% 0 0)`}}
              className="font-mono-num pointer-events-none absolute inset-0 z-20 flex items-center justify-end pr-2.5 pl-2 text-[11px] font-extrabold leading-none tracking-tight text-[var(--accent-ink)] transition-[clip-path] duration-200"
            >
              {pctLabel}
            </span>
          )}
        </div>

        {/* Inner-aligned sub-row: concise step left + elapsed & Day/Night WCAG-safe amber accelerator right */}
        <div className="mt-1 flex items-center justify-between gap-2 px-2.5">
          <span className="min-w-0 flex-1 truncate text-left text-[10.5px] font-medium leading-none text-[var(--muted)]">
            {cleanStep || (lang === 'tr' ? 'İşleniyor' : 'Processing')}
          </span>
          <span className="font-mono-num inline-flex shrink-0 items-center gap-1.5 leading-none">
            <span className="text-[10.5px] font-medium text-[var(--muted)]">{elapsedText}</span>
            {validAccel && (
              <span
                className="inline-flex items-center gap-0.5 text-[11px] font-extrabold tracking-tight text-amber-700 dark:text-amber-400"
                title={lang === 'tr' ? `Hızlandırıcı: ${validAccel}×` : `Accelerator: ${validAccel}×`}
              >
                <Zap className="h-3 w-3 shrink-0 fill-current" aria-hidden="true" />
                <span>{validAccel}×</span>
              </span>
            )}
          </span>
        </div>
      </button>

      <div className="flex shrink-0 items-center gap-1.5">
        {onSwitchToCapsule && (
          <button
            type="button"
            onClick={onSwitchToCapsule}
            aria-label={lang === 'tr' ? 'Kapsüle çevir' : 'Switch to capsule'}
            title={lang === 'tr' ? 'Yüzen kapsüle çevir' : 'Switch to floating capsule'}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent-text)] transition-all hover:border-[var(--accent)] hover:bg-[var(--accent)]/22 active:scale-95"
          >
            <CapsuleMorphIcon className="h-[18px] w-[18px]" />
          </button>
        )}
        <button
          type="button"
          onClick={onCancel}
          aria-label={lang === 'tr' ? 'İptal' : 'Cancel'}
          title={lang === 'tr' ? 'İptal' : 'Cancel'}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--danger)]/45 bg-[var(--danger)]/12 text-[var(--danger)] transition-colors hover:bg-[var(--danger)]/20 active:scale-95"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};

const FooterIconButton: React.FC<{
  label: string;
  longPressLabel?: string;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  className: string;
  children: React.ReactNode;
}> = ({label, longPressLabel, onClick, className, children}) => {
  const [hintOpen, setHintOpen] = useState(false);
  const timerRef = useRef<number | null>(null);
  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };
  useEffect(() => clearTimer, []);
  return (
    <div className="relative flex flex-1 items-center justify-center">
      {hintOpen && (
        <span
          role="tooltip"
          className="pointer-events-none absolute -top-9 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-bold text-[var(--ink)] shadow-lg"
        >
          {longPressLabel || label}
        </span>
      )}
      <button
        type="button"
        onClick={(e) => {
          setHintOpen(false);
          onClick(e);
        }}
        onPointerDown={() => {
          clearTimer();
          timerRef.current = window.setTimeout(() => {
            setHintOpen(true);
            window.setTimeout(() => setHintOpen(false), 1600);
          }, 420);
        }}
        onPointerUp={clearTimer}
        onPointerCancel={clearTimer}
        onPointerLeave={clearTimer}
        aria-label={label}
        title={longPressLabel || label}
        className={`flex min-h-[48px] min-w-[48px] w-full items-center justify-center rounded-2xl border transition-colors active:scale-95 ${className}`}
      >
        {children}
      </button>
    </div>
  );
};

const CAPSULE_FALLBACK_W = 248;
const CAPSULE_FALLBACK_H = 56;
const MODAL_RING_RADIUS = 17;
const MODAL_RING_CIRCUMFERENCE = 2 * Math.PI * MODAL_RING_RADIUS;
const CAPSULE_RING_RADIUS = 12.5;
const CAPSULE_RING_CIRCUMFERENCE = 2 * Math.PI * CAPSULE_RING_RADIUS;
const CAPSULE_POS_STORAGE_KEY = 'morph_job_capsule_pos_v2';
const DRAG_THRESHOLD_PX = 14;

interface StageIconProps {
  className?: string;
}

const StageIconPrepare: React.FC<StageIconProps> = ({className}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M4 7.5h3.2" />
    <path d="M13.2 7.5H20" />
    <circle cx="10.2" cy="7.5" r="2.4" />
    <path d="M4 16.5h7.2" />
    <path d="M17.2 16.5H20" />
    <circle cx="14.2" cy="16.5" r="2.4" />
  </svg>
);

const StageIconDownload: React.FC<StageIconProps> = ({className}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.1"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M12 4v10.2" />
    <path d="M7.5 10 12 14.6 16.5 10" />
    <path d="M4.5 15.8v1.4A2.3 2.3 0 0 0 6.8 19.5h10.4a2.3 2.3 0 0 0 2.3-2.3v-1.4" />
  </svg>
);

const StageIconProcess: React.FC<StageIconProps> = ({className}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M19.5 11.5a7.5 7.5 0 0 0-13.2-4.8" />
    <path d="M5.5 4.2v3.3h3.3" />
    <path d="M4.5 12.5a7.5 7.5 0 0 0 13.2 4.8" />
    <path d="M18.5 19.8v-3.3h-3.3" />
    <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
  </svg>
);

const StageIconAnalyze: React.FC<StageIconProps> = ({className}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M4.5 8.5V6A1.5 1.5 0 0 1 6 4.5h2.5" />
    <path d="M15.5 4.5H18A1.5 1.5 0 0 1 19.5 6v2.5" />
    <path d="M4.5 15.5V18A1.5 1.5 0 0 0 6 19.5h2.5" />
    <path d="M15.5 19.5H18a1.5 1.5 0 0 0 1.5-1.5v-2.5" />
    <path d="M8.5 14v-3.5" />
    <path d="M12 15.5v-7" />
    <path d="M15.5 13.5V10" />
  </svg>
);

const StageIconMerge: React.FC<StageIconProps> = ({className}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.1"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <circle cx="5.5" cy="7" r="2" fill="currentColor" stroke="none" />
    <circle cx="5.5" cy="17" r="2" fill="currentColor" stroke="none" />
    <path d="M7.2 7c2.8 0 3.3 5 6.3 5h5.5" />
    <path d="M7.2 17c2.8 0 3.3-5 6.3-5" />
    <path d="M16 9l3.2 3-3.2 3" />
  </svg>
);

const StageIconFinalize: React.FC<StageIconProps> = ({className}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.1"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <rect x="4" y="4" width="16" height="16" rx="4.5" />
    <path d="M8.5 12.3l2.4 2.4 4.8-5" />
  </svg>
);

type JobStageKind = 'prepare' | 'download' | 'process' | 'analyze' | 'merge' | 'finalize';
type PipelineStepKey = 'prep' | 'transfer' | 'merge';

interface ParsedStepTelemetry {
  subPct: number | null;
  segDone: number | null;
  segTotal: number | null;
  bytesSummary: string | null;
  bytesRatioPct: number | null;
  speedText: string | null;
}

function prefersReducedMotion(): boolean {
  if (typeof document !== 'undefined' && document.documentElement.classList.contains('reduce-motion')) {
    return true;
  }
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return true;
  }
  return false;
}

function parseReadableSizeToBytes(valStr: string, unit: string): number {
  const num = parseFloat(valStr.replace(',', '.'));
  if (!Number.isFinite(num) || num < 0) return 0;
  const u = unit.toUpperCase();
  if (u === 'GB') return num * 1024 * 1024 * 1024;
  if (u === 'MB') return num * 1024 * 1024;
  if (u === 'KB') return num * 1024;
  return num;
}

function formatSpeedBps(bps: number, lang: Lang): string {
  if (!Number.isFinite(bps) || bps <= 0) return '';
  const suffix = lang === 'tr' ? '/sn' : '/s';
  if (bps >= 1024 * 1024) return `${(bps / (1024 * 1024)).toFixed(1)} MB${suffix}`;
  if (bps >= 1024) return `${Math.round(bps / 1024)} KB${suffix}`;
  return `${Math.round(bps)} B${suffix}`;
}

function parseStepTelemetry(step: string | undefined): ParsedStepTelemetry {
  const s = (step || '').trim();
  if (!s) {
    return {
      subPct: null,
      segDone: null,
      segTotal: null,
      bytesSummary: null,
      bytesRatioPct: null,
      speedText: null,
    };
  }

  let subPct: number | null = null;
  const pctMatch = s.match(/\(%\s*(\d{1,3})\)|%\s*(\d{1,3})\b/);
  if (pctMatch) {
    const raw = parseInt(pctMatch[1] ?? pctMatch[2], 10);
    if (Number.isFinite(raw) && raw >= 0 && raw <= 100) {
      subPct = raw;
    }
  }

  let segDone: number | null = null;
  let segTotal: number | null = null;
  const segMatch = s.match(/\bHLS\s+(\d+)\s*\/\s*(\d+)\b/i);
  if (segMatch) {
    segDone = parseInt(segMatch[1], 10);
    segTotal = parseInt(segMatch[2], 10);
  }

  let speedText: string | null = null;
  const speedMatch = s.match(/(\d+(?:[.,]\d+)?\s*(?:B|KB|MB|GB)\/(?:sn|s))\b/i);
  if (speedMatch) {
    speedText = speedMatch[1].replace(/\s+/g, ' ');
  } else {
    const ffSpeedMatch = s.match(/(?:^|\s|·)(\d+(?:[.,]\d+)?x)(?:\s|·|$)/i);
    if (ffSpeedMatch) {
      speedText = ffSpeedMatch[1];
    } else {
      const fpsMatch = s.match(/\b(\d+(?:[.,]\d+)?\s*fps)\b/i);
      if (fpsMatch) {
        speedText = fpsMatch[1].replace(/\s+/g, ' ');
      }
    }
  }

  let bytesSummary: string | null = null;
  let bytesRatioPct: number | null = null;
  const pairMatch = s.match(
    /(\d+(?:[.,]\d+)?)\s*(B|KB|MB|GB)\s*\/\s*(\d+(?:[.,]\d+)?)\s*(B|KB|MB|GB)/i
  );
  if (pairMatch) {
    bytesSummary = `${pairMatch[1]} ${pairMatch[2].toUpperCase()} / ${pairMatch[3]} ${pairMatch[4].toUpperCase()}`;
    const loaded = parseReadableSizeToBytes(pairMatch[1], pairMatch[2]);
    const total = parseReadableSizeToBytes(pairMatch[3], pairMatch[4]);
    if (total > 0) {
      bytesRatioPct = Math.min(100, Math.max(0, Math.round((loaded / total) * 100)));
    }
  } else {
    const singleMatch = s.match(/(?:^|\(|·|\s)(\d+(?:[.,]\d+)?\s*(?:KB|MB|GB))(?:\)|·|\s|$)/i);
    if (singleMatch) {
      bytesSummary = singleMatch[1].replace(/\s+/g, ' ');
    }
  }

  return {
    subPct,
    segDone,
    segTotal,
    bytesSummary,
    bytesRatioPct,
    speedText,
  };
}

function detectIsDownloadJob(title: string, step: string | undefined, meta?: JobTelemetryMeta): boolean {
  if (meta?.isDownload !== undefined) return meta.isDownload;
  const combined = `${title} ${step || ''}`.toLowerCase();
  return /indir|download|hls|akış|stream|bağlantı|link|m3u8|newpipe|yt-dlp|cobalt/.test(combined);
}

function detectStageKind(
  step: string | undefined,
  title: string,
  progress: number,
  meta?: JobTelemetryMeta
): JobStageKind {
  if (meta?.phase) {
    switch (meta.phase) {
      case 'resolving':
        return 'prepare';
      case 'analyzing':
        return 'analyze';
      case 'merging':
        return 'merge';
      case 'finalizing':
        return 'finalize';
      case 'downloading':
      case 'paused':
      case 'rate_limited':
      case 'offline_wait':
        return 'download';
      case 'processing':
        return 'process';
    }
  }

  const s = (step || '').toLowerCase();
  const isDl = detectIsDownloadJob(title, step, meta);

  if (/sonlandır|kare zamanlama|mp4 hazır|dosya doğrulanıyor|kaydediliyor|saving|finaliz|ctts/.test(s)) {
    return 'finalize';
  }
  if (!isDl) {
    if (progress >= 0.94) return 'finalize';
    if (progress < 0.08) return 'prepare';
    return 'process';
  }
  if (/birleştir|uyarlanıp birleştir|mux|remux|merge/.test(s)) {
    return 'merge';
  }
  if (/zaman damga|izleri analiz|analiz|çözümlen|taran|yoklan|analyz|inspect|probe|scan/.test(s)) {
    return 'analyze';
  }
  if (/dönüştür|convert|sıkıştır|compress|kodlan|encode|filtre|filter|işlen|karıştır/.test(s)) {
    return 'process';
  }
  if (/hazırlan|yüklen|bağlan|kuyruk|okunuyor|prepar|upload|connect|reading|çözülüyor|resolving/.test(s) && progress < 0.22) {
    return 'prepare';
  }
  if (progress < 0.08) return 'prepare';
  return 'download';
}

export function stageKindToPipelineKey(
  kind: JobStageKind,
  isDl = true,
  progress = 0
): PipelineStepKey {
  if (kind === 'prepare') return 'prep';
  if (kind === 'download' || kind === 'process') return 'transfer';
  if (kind === 'analyze') {
    if (!isDl) return 'transfer';
    return progress < 0.25 ? 'prep' : 'merge';
  }
  return 'merge';
}

function getStageCodeTag(kind: JobStageKind, step: string | undefined, meta?: JobTelemetryMeta): string {
  if (meta?.phase === 'rate_limited' || meta?.httpStatus === 429) return 'HTTP_429_WAIT';
  if (meta?.phase === 'offline_wait') return 'NET_OFFLINE_WAIT';
  const s = (step || '').toLowerCase();
  switch (kind) {
    case 'analyze':
      if (/zaman damga|sample|pts|dts/.test(s)) return 'TS_PTS_SCAN';
      return 'STREAM_PROBE';
    case 'merge':
      if (/mux|mp4/.test(s)) return 'BMFF_MUX_IO';
      if (/remux/.test(s)) return 'TS_REMUX_IO';
      return 'TRACK_MERGE';
    case 'finalize':
      if (/ctts|kare/.test(s)) return 'CTTS_INJECT';
      return 'FINAL_COMMIT';
    case 'process':
      return 'CODEC_DSP';
    case 'download':
      if (/hls|m3u8/.test(s)) return 'HLS_SEG_DL';
      if (meta?.activeEngine === 'ytdlp_native' || /yt-dlp/.test(s)) return 'YTDLP_EXEC';
      if (meta?.activeEngine === 'newpipe' || /newpipe/.test(s)) return 'NEWPIPE_IO';
      if (meta?.activeEngine === 'cobalt' || /cobalt/.test(s)) return 'COBALT_PROXY';
      return 'HTTP_RANGE_IO';
    case 'prepare':
    default:
      return 'PREP_RESOLVE';
  }
}

function normalizeTracePhaseKey(kind: JobStageKind, step: string): string {
  const stripped = sanitizeTelemetryStep(step)
    .replace(/\(\s*%?\s*\d{1,3}\s*%?\s*\)/g, '')
    .replace(/%\s*\d{1,3}\b|\b\d{1,3}\s*%/g, '')
    .replace(/\bHLS\s+\d+\s*\/\s*\d+\b/gi, 'HLS')
    .replace(/\d+(?:[.,]\d+)?\s*(?:B|KB|MB|GB)(?:\s*\/\s*\d+(?:[.,]\d+)?\s*(?:B|KB|MB|GB))?/gi, '#')
    .replace(/\d+(?:[.,]\d+)?\s*(?:B|KB|MB|GB)\/(?:sn|s)\b/gi, '#')
    .replace(/\b\d+\s*(?:sn|s)\s*(?:bekleniyor|kaldı|waiting)/gi, '#s')
    .replace(/[….]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return `${kind}|${stripped || kind}`;
}

function cleanTraceMessage(step: string): string {
  const sanitized = sanitizeTelemetryStep(step);
  const cleaned = sanitized
    .replace(/\(\s*%?\s*\d{1,3}\s*%?\s*\)/g, '')
    .replace(/\s*[·•-]\s*%\s*\d{1,3}\b|\b%\s*\d{1,3}\b\s*[·•-]?\s*/g, ' ')
    .replace(/\s*[….]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || sanitized.replace(/\s*[….]+$/g, '').trim();
}

function getStageVisualMeta(kind: JobStageKind, lang: Lang, isRateLimited = false) {
  if (isRateLimited) {
    return {
      label: lang === 'tr' ? 'Hız Sınırı Beklemesi' : 'Rate-Limit Wait',
      capsuleLabel: lang === 'tr' ? 'Bekleniyor (429)' : 'Waiting (429)',
      shortCode: '429',
      accentHex: '#F59E0B',
      textClass: 'text-amber-700 dark:text-amber-300',
      borderClass: 'border-amber-500/65',
      softClass: 'border-amber-500/45 bg-amber-500/14 text-amber-700 dark:text-amber-300',
      tintOverlayClass: 'from-amber-400/14 via-transparent to-transparent',
      barClass: 'bg-gradient-to-r from-amber-500 via-amber-400 to-orange-400',
      nodeHalo: 'shadow-[0_0_0_2px_rgba(245,158,11,0.22),0_0_12px_rgba(245,158,11,0.26)]',
      Icon: StageIconDownload,
      pulseIcon: true,
      spinIcon: false,
    };
  }
  switch (kind) {
    case 'analyze':
      return {
        label: lang === 'tr' ? 'Analiz' : 'Analyzing',
        capsuleLabel: lang === 'tr' ? 'Analiz ediliyor' : 'Analyzing',
        shortCode: 'SCAN',
        accentHex: '#F59E0B',
        textClass: 'text-amber-700 dark:text-amber-300',
        borderClass: 'border-amber-500/60',
        softClass: 'border-amber-500/45 bg-amber-500/14 text-amber-700 dark:text-amber-300',
        tintOverlayClass: 'from-amber-400/12 via-transparent to-transparent',
        barClass: 'bg-gradient-to-r from-amber-500 via-amber-400 to-orange-400',
        nodeHalo: 'shadow-[0_0_0_2px_rgba(245,158,11,0.2),0_0_12px_rgba(245,158,11,0.25)]',
        Icon: StageIconAnalyze,
        pulseIcon: true,
        spinIcon: false,
      };
    case 'merge':
      return {
        label: lang === 'tr' ? 'Birleştirme' : 'Merging',
        capsuleLabel: lang === 'tr' ? 'Birleştiriliyor' : 'Merging',
        shortCode: 'MUX',
        accentHex: '#06B6D4',
        textClass: 'text-cyan-700 dark:text-cyan-300',
        borderClass: 'border-cyan-500/60',
        softClass: 'border-cyan-500/45 bg-cyan-500/14 text-cyan-700 dark:text-cyan-300',
        tintOverlayClass: 'from-cyan-400/12 via-transparent to-transparent',
        barClass: 'bg-gradient-to-r from-cyan-500 via-sky-400 to-indigo-400',
        nodeHalo: 'shadow-[0_0_0_2px_rgba(6,182,212,0.2),0_0_12px_rgba(6,182,212,0.25)]',
        Icon: StageIconMerge,
        pulseIcon: true,
        spinIcon: false,
      };
    case 'finalize':
      return {
        label: lang === 'tr' ? 'Sonlandırma' : 'Finalizing',
        capsuleLabel: lang === 'tr' ? 'Tamamlanıyor' : 'Finalizing',
        shortCode: 'DONE',
        accentHex: '#10B981',
        textClass: 'text-emerald-700 dark:text-emerald-300',
        borderClass: 'border-emerald-500/60',
        softClass: 'border-emerald-500/45 bg-emerald-500/14 text-emerald-700 dark:text-emerald-300',
        tintOverlayClass: 'from-emerald-400/12 via-transparent to-transparent',
        barClass: 'bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-400',
        nodeHalo: 'shadow-[0_0_0_2px_rgba(16,185,129,0.22),0_0_12px_rgba(16,185,129,0.26)]',
        Icon: StageIconFinalize,
        pulseIcon: true,
        spinIcon: false,
      };
    case 'process':
      return {
        label: lang === 'tr' ? 'İşleme' : 'Processing',
        capsuleLabel: lang === 'tr' ? 'İşleniyor' : 'Processing',
        shortCode: 'DSP',
        accentHex: '#8B5CF6',
        textClass: 'text-[var(--accent-text)]',
        borderClass: 'border-[var(--accent)]/60',
        softClass: 'border-[var(--accent)]/45 bg-[var(--accent)]/14 text-[var(--accent-text)]',
        tintOverlayClass: 'from-[var(--accent)]/14 via-transparent to-transparent',
        barClass: 'bg-gradient-to-r from-[var(--accent)] via-fuchsia-400 to-cyan-400',
        nodeHalo: 'shadow-[0_0_0_2px_rgba(139,92,246,0.22),0_0_12px_rgba(139,92,246,0.28)]',
        Icon: StageIconProcess,
        pulseIcon: false,
        spinIcon: true,
      };
    case 'download':
      return {
        label: lang === 'tr' ? 'Aktarım' : 'Downloading',
        capsuleLabel: lang === 'tr' ? 'İndiriliyor' : 'Downloading',
        shortCode: 'XFER',
        accentHex: '#06B6D4',
        textClass: 'text-cyan-700 dark:text-cyan-300',
        borderClass: 'border-cyan-500/60',
        softClass: 'border-cyan-500/45 bg-cyan-500/14 text-cyan-700 dark:text-cyan-300',
        tintOverlayClass: 'from-cyan-400/12 via-transparent to-transparent',
        barClass: 'bg-gradient-to-r from-cyan-500 via-sky-400 to-blue-500',
        nodeHalo: 'shadow-[0_0_0_2px_rgba(6,182,212,0.2),0_0_12px_rgba(6,182,212,0.25)]',
        Icon: StageIconDownload,
        pulseIcon: false,
        spinIcon: false,
      };
    case 'prepare':
    default:
      return {
        label: lang === 'tr' ? 'Hazırlık' : 'Preparing',
        capsuleLabel: lang === 'tr' ? 'Hazırlanıyor' : 'Preparing',
        shortCode: 'PREP',
        accentHex: '#8B5CF6',
        textClass: 'text-[var(--accent-text)]',
        borderClass: 'border-[var(--accent)]/60',
        softClass: 'border-[var(--accent)]/45 bg-[var(--accent)]/14 text-[var(--accent-text)]',
        tintOverlayClass: 'from-[var(--accent)]/14 via-transparent to-transparent',
        barClass: 'bg-gradient-to-r from-[var(--accent)] to-cyan-400',
        nodeHalo: 'shadow-[0_0_0_2px_rgba(139,92,246,0.2),0_0_12px_rgba(139,92,246,0.25)]',
        Icon: StageIconPrepare,
        pulseIcon: true,
        spinIcon: false,
      };
  }
}

function getCapsuleActionLabel(
  step: string | undefined,
  title: string,
  kind: JobStageKind,
  lang: Lang,
  meta?: JobTelemetryMeta,
  rateLimitSecLeft?: number | null
): string {
  if (meta?.phase === 'rate_limited' || (rateLimitSecLeft && rateLimitSecLeft > 0)) {
    return rateLimitSecLeft && rateLimitSecLeft > 0
      ? lang === 'tr'
        ? `Bekleniyor · ${rateLimitSecLeft} sn`
        : `Waiting · ${rateLimitSecLeft}s`
      : lang === 'tr'
        ? 'Hız sınırı (429)'
        : 'Rate limit (429)';
  }
  if (meta?.phase === 'offline_wait') {
    return lang === 'tr' ? 'Ağ bekleniyor' : 'Waiting network';
  }
  if (meta?.segmentsDone !== undefined && meta?.segmentsTotal && kind === 'download') {
    return `HLS ${meta.segmentsDone}/${meta.segmentsTotal}`;
  }
  const s = sanitizeTelemetryStep(step).trim();
  const hlsMatch = s.match(/HLS\s+\d+\/\d+/i);
  if (hlsMatch && kind === 'download') {
    return hlsMatch[0];
  }
  if (/^(?:video|ses|audio)\s*:/i.test(s) && s.length <= 22) {
    return s;
  }
  const visual = getStageVisualMeta(kind, lang, false);
  if (kind !== 'process' && kind !== 'download') {
    return visual.capsuleLabel;
  }
  const low = s.toLowerCase();
  if (/dönüştür|convert/.test(low)) return lang === 'tr' ? 'Dönüştürülüyor' : 'Converting';
  if (/sıkıştır|compress/.test(low)) return lang === 'tr' ? 'Sıkıştırılıyor' : 'Compressing';
  if (kind === 'download') return lang === 'tr' ? 'İndiriliyor' : 'Downloading';
  if (s.length > 0 && s.length <= 20) return s.replace(/[….]+$/, '');
  return /indir|download/i.test(title)
    ? lang === 'tr'
      ? 'İndiriliyor'
      : 'Downloading'
    : lang === 'tr'
      ? 'İşleniyor'
      : 'Processing';
}

export function computeActiveStagePct(
  kind: JobStageKind,
  progress: number,
  telemetry: ParsedStepTelemetry,
  meta?: JobTelemetryMeta,
  isDl = true,
  stageStartPct = 0,
  pipeStartPct = 0
): number | null {
  if (meta?.indeterminate && progress <= 0.16 && telemetry.bytesRatioPct === null && !meta?.segmentsTotal) {
    return null;
  }
  if (telemetry.subPct !== null) {
    return Math.min(100, Math.max(0, telemetry.subPct));
  }
  if (kind === 'download' || kind === 'process') {
    const segDone = meta?.segmentsDone ?? telemetry.segDone;
    const segTotal = meta?.segmentsTotal ?? telemetry.segTotal;
    if (segDone !== null && segDone !== undefined && segTotal && segTotal > 0) {
      return Math.min(100, Math.max(0, Math.round((segDone / segTotal) * 100)));
    }
    if (meta?.bytesLoaded !== undefined && meta?.bytesTotal && meta.bytesTotal > 0) {
      return Math.min(100, Math.max(0, Math.round((meta.bytesLoaded / meta.bytesTotal) * 100)));
    }
    if (telemetry.bytesRatioPct !== null) {
      return Math.min(100, Math.max(0, telemetry.bytesRatioPct));
    }
  }
  if (kind === 'prepare' || (kind === 'analyze' && progress < 0.25)) {
    const prepSpan = isDl ? 0.14 : 0.08;
    return Math.min(100, Math.max(0, Math.round((progress / prepSpan) * 100)));
  }
  if ((kind === 'analyze' && progress >= 0.25) || kind === 'merge' || kind === 'finalize') {
    const anchor = pipeStartPct > 0.2 ? pipeStartPct : stageStartPct > 0.2 ? stageStartPct : 0.78;
    const start = Math.max(0.5, Math.min(0.95, anchor));
    const span = Math.max(0.04, 1 - start);
    const norm = Math.max(0, Math.min(1, (progress - start) / span));
    return kind === 'finalize'
      ? Math.min(100, Math.max(0, Math.round(norm * 100)))
      : Math.min(99, Math.max(0, Math.round(norm * 100)));
  }
  return Math.min(100, Math.max(0, Math.round(progress * 100)));
}

function readViewportSafeBounds(el?: HTMLElement | null) {
  if (typeof window === 'undefined') {
    return {
      minX: 10,
      maxX: 220,
      minY: 16,
      maxY: 750,
      w: 390,
      h: 844,
      safeBottom: 0,
      cw: CAPSULE_FALLBACK_W,
      ch: CAPSULE_FALLBACK_H,
    };
  }
  const vv = window.visualViewport;
  const w = vv ? vv.width : window.innerWidth;
  const h = vv ? vv.height : window.innerHeight;
  const rect = el?.getBoundingClientRect();
  const cw = rect && rect.width > 40 ? rect.width : CAPSULE_FALLBACK_W;
  const ch = rect && rect.height > 28 ? rect.height : CAPSULE_FALLBACK_H;
  const cs = typeof document !== 'undefined' ? getComputedStyle(document.documentElement) : null;
  const safeTop = cs ? parseFloat(cs.getPropertyValue('--morph-safe-top')) || 0 : 0;
  const safeBottom = cs ? parseFloat(cs.getPropertyValue('--morph-safe-bottom')) || 0 : 0;
  const safeLeft = cs ? parseFloat(cs.getPropertyValue('--morph-safe-left')) || 0 : 0;
  const safeRight = cs ? parseFloat(cs.getPropertyValue('--morph-safe-right')) || 0 : 0;
  const minX = Math.max(10, safeLeft + 8);
  const maxX = Math.max(minX, w - cw - Math.max(10, safeRight + 8));
  const minY = Math.max(10, safeTop + 8);
  const maxY = Math.max(minY, h - ch - Math.max(12, safeBottom + 8));
  return {
    minX,
    maxX,
    minY,
    maxY,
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

function hasStoredCapsulePos(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(window.sessionStorage.getItem(CAPSULE_POS_STORAGE_KEY));
  } catch {
    return false;
  }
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
  technicalUnlocked = false,
  collapseSignal = 0,
  expandSignal = 0,
  bottomRaised = false,
  paused = false,
  downloadReadyNotice = null,
  linkFailedNotice = null,
  hideLinkFailNotice = false,
  onChangeDetailLevel,
  onExpandedChange,
  onCancel,
  onTogglePause,
  canSwitchToCapsule = false,
  onSwitchToCapsule,
  canSwitchToBottomBar = false,
  onSwitchToBottomBar,
  onOpenDownloadResult,
  onNavigateToErrorDetails,
  onDismissTerminal,
}) => {
  const isRunning = job.status === 'running';
  const isCancelled = job.status === 'cancelled';
  const hasTerminalDone = !isRunning && Boolean(downloadReadyNotice?.wasExpanded);
  const hasTerminalFail = !isRunning && Boolean(linkFailedNotice) && !hideLinkFailNotice;
  const hasVisibleTerminal = isCancelled || hasTerminalDone || hasTerminalFail;

  const jobStep = job.status === 'running' ? job.step : undefined;
  const jobTitle = job.status === 'running' ? job.title : '';
  const jobProgress = job.status === 'running' ? job.progress : 0;
  const jobMeta = job.status === 'running' ? job.meta : undefined;

  const rawLevelStr = detailLevel as string | undefined;
  const effectiveDetailLevel: ExpJobDetailLevel =
    technicalUnlocked && rawLevelStr === 'technical'
      ? 'technical'
      : rawLevelStr === 'detailed' ||
          rawLevelStr === 'technical' ||
          (!rawLevelStr && detailedMetrics)
        ? 'detailed'
        : 'standard';

  const [startedAt, setStartedAt] = useState<number>(() => Date.now());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [expanded, setExpanded] = useState<boolean>(false);
  const [techDetailsOpen, setTechDetailsOpen] = useState<boolean>(false);
  const [failTechOpen, setFailTechOpen] = useState<boolean>(false);
  const [copiedTrace, setCopiedTrace] = useState<boolean>(false);
  const copiedTraceTimerRef = useRef<number | null>(null);
  const [lastJobSnapshot, setLastJobSnapshot] = useState<JobTraceSnapshot | null>(() => loadLastJobTelemetry());
  const jobSnapRef = useRef<JobTraceSnapshot | null>(lastJobSnapshot);
  const prevCollapseSignalRef = useRef(collapseSignal);
  const prevExpandSignalRef = useRef(expandSignal);
  const [capsulePos, setCapsulePos] = useState<{x: number; y: number}>(() =>
    getInitialCapsulePos(bottomRaised)
  );
  const [isDragging, setIsDragging] = useState(false);

  const wasRunningRef = useRef(false);
  const capsuleRef = useRef<HTMLElement | null>(null);
  const capsuleSpinnerRef = useRef<SVGGElement | null>(null);
  const modalSpinnerRef = useRef<SVGGElement | null>(null);
  const modalIconRef = useRef<HTMLSpanElement | null>(null);
  const suppressClickRef = useRef(false);
  const suppressClickTimerRef = useRef<number | null>(null);
  const openedAtRef = useRef<number>(0);
  const cleanupDragRef = useRef<(() => void) | null>(null);
  const smoothedEtaRef = useRef<{stageKey: string; val: number | null}>({
    stageKey: '',
    val: null,
  });

  const scheduleSuppressClick = useCallback((ms = 420) => {
    suppressClickRef.current = true;
    if (suppressClickTimerRef.current !== null) {
      window.clearTimeout(suppressClickTimerRef.current);
    }
    suppressClickTimerRef.current = window.setTimeout(() => {
      suppressClickRef.current = false;
      suppressClickTimerRef.current = null;
    }, ms);
  }, []);

  const openExpanded = useCallback(() => {
    openedAtRef.current = Date.now();
    setExpanded(true);
  }, []);
  const stageTrackerRef = useRef<{
    kind: JobStageKind;
    pipelineKey: PipelineStepKey;
    stageStartAt: number;
    stageStartPct: number;
    pipeStartAt: number;
    pipeStartPct: number;
    lastMovedPct: number;
    lastMovedAt: number;
    completedDurations: Partial<Record<PipelineStepKey, number>>;
  }>({
    kind: 'prepare',
    pipelineKey: 'prep',
    stageStartAt: Date.now(),
    stageStartPct: 0,
    pipeStartAt: Date.now(),
    pipeStartPct: 0,
    lastMovedPct: 0,
    lastMovedAt: Date.now(),
    completedDurations: {},
  });
  const traceLogsRef = useRef<JobTraceEntry[]>([]);
  const lastLoggedSignatureRef = useRef('');

  const copyJobTraceReport = useCallback(async (snapshot: JobTraceSnapshot | null) => {
    if (!snapshot) return;
    const text = formatJobTelemetryReport(snapshot);
    let copiedOk = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        copiedOk = true;
      }
    } catch {
      copiedOk = false;
    }
    if (!copiedOk) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        copiedOk = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copiedOk = false;
      }
    }
    if (copiedOk) {
      setCopiedTrace(true);
      if (copiedTraceTimerRef.current !== null) {
        window.clearTimeout(copiedTraceTimerRef.current);
      }
      copiedTraceTimerRef.current = window.setTimeout(() => {
        setCopiedTrace(false);
        copiedTraceTimerRef.current = null;
      }, 1500);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (copiedTraceTimerRef.current !== null) {
        window.clearTimeout(copiedTraceTimerRef.current);
      }
    };
  }, []);

  // Respond to external collapse signals (e.g., Android Back / popstate)
  useEffect(() => {
    if (collapseSignal !== prevCollapseSignalRef.current) {
      prevCollapseSignalRef.current = collapseSignal;
      if (hasTerminalDone) {
        setExpanded(false);
        onDismissTerminal?.();
      } else if ((isRunning || hasTerminalFail) && expanded) {
        setExpanded(false);
      }
    }
  }, [collapseSignal, isRunning, hasTerminalDone, hasTerminalFail, expanded, onDismissTerminal]);

  // Respond to external expand signal (tapping Alt bar)
  useEffect(() => {
    if (expandSignal !== prevExpandSignalRef.current) {
      prevExpandSignalRef.current = expandSignal;
      if (isRunning || hasVisibleTerminal) {
        openExpanded();
      }
    }
  }, [expandSignal, isRunning, hasVisibleTerminal, openExpanded]);

  // Escape collapses expanded modal or dismisses terminal done modal
  useEffect(() => {
    const modalOpen = hasTerminalDone || (expanded && (isRunning || hasTerminalFail));
    if (!modalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (hasTerminalDone) {
          setExpanded(false);
          onDismissTerminal?.();
        } else {
          setExpanded(false);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded, isRunning, hasTerminalDone, hasTerminalFail, onDismissTerminal]);

  useEffect(() => {
    if (!isRunning) {
      wasRunningRef.current = false;
      if (!hasVisibleTerminal) {
        setExpanded(false);
      }
      setIsDragging(false);
      cleanupDragRef.current?.();
      lastLoggedSignatureRef.current = '';
      smoothedEtaRef.current = {stageKey: '', val: null};
      return;
    }
    if (!wasRunningRef.current) {
      wasRunningRef.current = true;
      setExpanded(false);
      setFailTechOpen(false);
      if (!hasStoredCapsulePos()) {
        setCapsulePos(getInitialCapsulePos(bottomRaised));
      } else {
        setCapsulePos((prev) => clampCapsulePos(prev.x, prev.y, capsuleRef.current));
      }
      const start = Date.now();
      const initIsDl = detectIsDownloadJob(jobTitle, jobStep, jobMeta);
      const initKind = detectStageKind(jobStep, jobTitle, jobProgress, jobMeta);
      const initVisual = getStageVisualMeta(initKind, lang, false);
      setStartedAt(start);
      setNowMs(start);
      smoothedEtaRef.current = {stageKey: initKind, val: null};
      stageTrackerRef.current = {
        kind: initKind,
        pipelineKey: stageKindToPipelineKey(initKind, initIsDl, jobProgress),
        stageStartAt: start,
        stageStartPct: jobProgress,
        pipeStartAt: start,
        pipeStartPct: jobProgress,
        lastMovedPct: jobProgress,
        lastMovedAt: start,
        completedDurations: {},
      };
      const initMsg = cleanTraceMessage(jobStep || jobTitle || 'JOB_START');
      const initPhaseKey = normalizeTracePhaseKey(initKind, jobStep || jobTitle || 'JOB_START');
      traceLogsRef.current = [
        {
          phaseKey: initPhaseKey,
          tsSec: 0,
          tag: initVisual.shortCode,
          code: getStageCodeTag(initKind, jobStep, jobMeta),
          pct: Math.round(jobProgress * 100),
          msg: initMsg,
        },
      ];
      const initSnap: JobTraceSnapshot = {
        id: `JOB-${start.toString(36)}`,
        startedAt: start,
        status: 'running',
        title: jobTitle || initMsg,
        ...(jobMeta?.reportCode ? {reportCode: jobMeta.reportCode} : {}),
        ...(jobMeta ? {meta: jobMeta} : {}),
        trace: traceLogsRef.current,
      };
      jobSnapRef.current = initSnap;
      setLastJobSnapshot(initSnap);
      saveLastJobTelemetry(initSnap);
      lastLoggedSignatureRef.current = `${initKind}|${(jobStep || initMsg).trim()}`;
    }
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [isRunning, hasVisibleTerminal, floatingDefault, bottomRaised]);

  // Track stage transitions, per-stage elapsed times, progress velocity & sanitized trace log
  useEffect(() => {
    if (!isRunning) return;
    const now = Date.now();
    const nextIsDl = detectIsDownloadJob(jobTitle, jobStep, jobMeta);
    const nextKind = detectStageKind(jobStep, jobTitle, jobProgress, jobMeta);
    const nextPipeKey = stageKindToPipelineKey(nextKind, nextIsDl, jobProgress);
    const tr = stageTrackerRef.current;

    if (nextKind !== tr.kind || nextPipeKey !== tr.pipelineKey) {
      if (nextPipeKey !== tr.pipelineKey) {
        const spentSec = Math.max(0.5, (now - tr.pipeStartAt) / 1000);
        tr.completedDurations[tr.pipelineKey] = spentSec;
        tr.pipelineKey = nextPipeKey;
        tr.pipeStartAt = now;
        tr.pipeStartPct = jobProgress;
      }
      if (nextKind !== tr.kind) {
        tr.kind = nextKind;
        tr.stageStartAt = now;
        tr.stageStartPct = jobProgress;
        smoothedEtaRef.current = {stageKey: nextKind, val: null};
      }
      tr.lastMovedPct = jobProgress;
      tr.lastMovedAt = now;
    } else if (Math.abs(jobProgress - tr.lastMovedPct) >= 0.004 || (jobMeta?.bytesLoaded ?? 0) > 0) {
      if (Math.abs(jobProgress - tr.lastMovedPct) >= 0.004) {
        tr.lastMovedPct = jobProgress;
        tr.lastMovedAt = now;
      }
    }

    const cleanStep = sanitizeTelemetryStep(jobStep).trim();
    const sig = `${nextKind}|${cleanStep}|${Math.round(jobProgress * 100)}|${jobMeta?.httpStatus ?? ''}`;
    if (sig !== lastLoggedSignatureRef.current && cleanStep.length > 0) {
      lastLoggedSignatureRef.current = sig;
      const isRl = jobMeta?.phase === 'rate_limited' || jobMeta?.httpStatus === 429;
      const visual = getStageVisualMeta(nextKind, lang, isRl);
      const phaseKey = normalizeTracePhaseKey(nextKind, cleanStep);
      const nextEntry: JobTraceEntry = {
        phaseKey,
        tsSec: Math.max(0, (now - startedAt) / 1000),
        tag: visual.shortCode,
        code: getStageCodeTag(nextKind, cleanStep, jobMeta),
        pct: Math.min(100, Math.max(0, Math.round(jobProgress * 100))),
        msg: cleanTraceMessage(cleanStep),
      };
      traceLogsRef.current = appendJobTrace(traceLogsRef.current, nextEntry);
      const curSnap = jobSnapRef.current;
      const mergedMeta = jobMeta ? {...(curSnap?.meta || {}), ...jobMeta} : curSnap?.meta;
      const updatedSnap: JobTraceSnapshot = curSnap
        ? {
            ...curSnap,
            title: jobTitle || curSnap.title,
            ...(jobMeta?.reportCode ? {reportCode: jobMeta.reportCode} : {}),
            ...(mergedMeta ? {meta: mergedMeta} : {}),
            trace: traceLogsRef.current,
          }
        : {
            id: `JOB-${startedAt.toString(36)}`,
            startedAt,
            status: 'running',
            title: jobTitle || cleanStep,
            ...(jobMeta?.reportCode ? {reportCode: jobMeta.reportCode} : {}),
            ...(mergedMeta ? {meta: mergedMeta} : {}),
            trace: traceLogsRef.current,
          };
      jobSnapRef.current = updatedSnap;
      setLastJobSnapshot(updatedSnap);
      saveLastJobTelemetry(updatedSnap);
    }
  }, [isRunning, jobStep, jobTitle, jobProgress, jobMeta, lang, startedAt]);

  // Persist final snapshot when a job transitions out of running (done / cancelled / failed)
  useEffect(() => {
    if (job.status === 'running') return;
    const snap = jobSnapRef.current;
    if (!snap) return;

    if (job.status === 'done' || job.status === 'cancelled') {
      if (snap.status !== 'running' && snap.status === job.status) return;
      const finalSnap: JobTraceSnapshot = {
        ...snap,
        status: job.status,
        endedAt: snap.endedAt ?? Date.now(),
        trace: traceLogsRef.current.length > 0 ? traceLogsRef.current : snap.trace,
      };
      jobSnapRef.current = finalSnap;
      setLastJobSnapshot(finalSnap);
      saveLastJobTelemetry(finalSnap);
      return;
    }

    if (job.status === 'failed' || (job.status === 'idle' && linkFailedNotice && snap.status === 'running')) {
      const mergedMeta = linkFailedNotice?.meta
        ? {...(snap.meta || {}), ...linkFailedNotice.meta}
        : snap.meta;
      const resolvedReportCode =
        (job.status === 'failed' ? job.reportCode : undefined) ||
        linkFailedNotice?.reportCode ||
        mergedMeta?.reportCode ||
        snap.reportCode;
      const resolvedError =
        (job.status === 'failed' ? job.message : undefined) ||
        linkFailedNotice?.message ||
        snap.error;
      const alreadyFinalized =
        snap.status === 'failed' &&
        snap.reportCode === resolvedReportCode &&
        snap.error === resolvedError;
      if (alreadyFinalized) return;
      const finalSnap: JobTraceSnapshot = {
        ...snap,
        status: 'failed',
        endedAt: snap.endedAt ?? Date.now(),
        ...(resolvedReportCode ? {reportCode: resolvedReportCode} : {}),
        ...(resolvedError ? {error: resolvedError} : {}),
        ...(mergedMeta ? {meta: mergedMeta} : {}),
        trace: traceLogsRef.current.length > 0 ? traceLogsRef.current : snap.trace,
      };
      jobSnapRef.current = finalSnap;
      setLastJobSnapshot(finalSnap);
      saveLastJobTelemetry(finalSnap);
    }
  }, [job, linkFailedNotice]);

  useEffect(() => {
    onExpandedChange?.(hasTerminalDone || ((isRunning || hasTerminalFail) && expanded));
  }, [isRunning, hasTerminalDone, hasTerminalFail, expanded, onExpandedChange]);

  useEffect(() => {
    const syncBounds = () => {
      setCapsulePos((prev) => clampCapsulePos(prev.x, prev.y, capsuleRef.current));
    };
    window.addEventListener('resize', syncBounds);
    window.addEventListener('orientationchange', syncBounds);
    window.visualViewport?.addEventListener('resize', syncBounds);
    return () => {
      window.removeEventListener('resize', syncBounds);
      window.removeEventListener('orientationchange', syncBounds);
      window.visualViewport?.removeEventListener('resize', syncBounds);
      cleanupDragRef.current?.();
      if (suppressClickTimerRef.current !== null) {
        window.clearTimeout(suppressClickTimerRef.current);
        suppressClickTimerRef.current = null;
      }
    };
  }, []);

  // Re-clamp when capsule width or bottom offset changes while collapsed, and
  // re-anchor default (non-user-dragged) capsule cleanly above Home FAB/dock
  // when returning to Home while a background job is already running.
  useEffect(() => {
    if ((!isRunning && !hasVisibleTerminal) || expanded || isDragging) return;
    if (!hasStoredCapsulePos()) {
      const next = getInitialCapsulePos(bottomRaised);
      setCapsulePos((prev) => (prev.x === next.x && prev.y === next.y ? prev : next));
      return;
    }
    setCapsulePos((prev) => {
      const clamped = clampCapsulePos(prev.x, prev.y, capsuleRef.current);
      if (clamped.x === prev.x && clamped.y === prev.y) return prev;
      return clamped;
    });
  }, [isRunning, hasVisibleTerminal, expanded, isDragging, jobStep, bottomRaised, floatingDefault]);

  const activeStageKind: JobStageKind = isRunning
    ? detectStageKind(jobStep, jobTitle, jobProgress, jobMeta)
    : 'prepare';
  const isRateLimitedState =
    isRunning &&
    (jobMeta?.phase === 'rate_limited' ||
      jobMeta?.httpStatus === 429 ||
      /\bhttp\s*(?:error\s*)?429\b|too many requests|hız sınırı|rate[- ]?limit/i.test(jobStep || ''));
  const isOfflineWaitState = isRunning && jobMeta?.phase === 'offline_wait';
  const activeStageVisual = getStageVisualMeta(activeStageKind, lang, isRateLimitedState);
  const reducedMotion = prefersReducedMotion();

  // Smooth rAF ring spin (disabled if user prefers reduced motion)
  useEffect(() => {
    if (!isRunning || reducedMotion) return;
    let rafId = 0;
    let lastTs = performance.now();
    let angle = 0;
    const shouldSpinModalIcon = activeStageVisual.spinIcon;
    const tick = (now: number) => {
      const dt = Math.min(80, Math.max(0, now - lastTs));
      lastTs = now;
      angle = (angle + dt * 0.34) % 360;
      if (capsuleSpinnerRef.current) {
        capsuleSpinnerRef.current.setAttribute('transform', `rotate(${angle.toFixed(1)} 16 16)`);
      }
      if (modalSpinnerRef.current) {
        modalSpinnerRef.current.setAttribute('transform', `rotate(${angle.toFixed(1)} 22 22)`);
      }
      if (modalIconRef.current) {
        modalIconRef.current.style.transform = shouldSpinModalIcon
          ? `rotate(${angle.toFixed(1)}deg)`
          : 'none';
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isRunning, expanded, activeStageVisual.spinIcon, reducedMotion]);

  const handleCapsulePointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const hitTarget = e.target as HTMLElement | null;
      if (hitTarget?.closest('[data-capsule-cancel="true"]')) {
        return;
      }
      e.stopPropagation();

      const pointerId = e.pointerId;
      const pointerType = e.pointerType;
      const target = e.currentTarget;
      const startX = e.clientX;
      const startY = e.clientY;
      const downAt = Date.now();
      const originX = capsulePos.x;
      const originY = capsulePos.y;
      const baseThreshold = pointerType === 'touch' ? 26 : DRAG_THRESHOLD_PX;
      let dragged = false;
      let latestPos = {x: originX, y: originY};

      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        const dist = Math.hypot(dx, dy);
        const elapsed = Date.now() - downAt;
        const threshold = pointerType === 'touch' && elapsed < 160 ? 28 : baseThreshold;
        if (!dragged && dist > threshold) {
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
          scheduleSuppressClick(280);
          try {
            window.sessionStorage.setItem(CAPSULE_POS_STORAGE_KEY, JSON.stringify(latestPos));
          } catch {
            // Ignore storage write errors
          }
          return;
        }

        if (!cancelled) {
          scheduleSuppressClick(420);
          openExpanded();
        } else {
          suppressClickRef.current = false;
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
    [capsulePos.x, capsulePos.y, openExpanded, scheduleSuppressClick]
  );

  // Terminal views (Done while expanded / Failed / Cancelled)
  if (!isRunning) {
    if (!hasVisibleTerminal) return null;

    if (hasTerminalDone && downloadReadyNotice) {
      const firstItem = downloadReadyNotice.result.items[0];
      const fileName = firstItem?.name || (lang === 'tr' ? 'İndirilen dosya' : 'Downloaded file');
      const sizeLabel = firstItem && firstItem.size > 0 ? formatBytes(firstItem.size) : '';
      const subText = downloadReadyNotice.subtitle
        ? downloadReadyNotice.subtitle
        : downloadReadyNotice.folderName
          ? `${lang === 'tr' ? 'Klasör:' : 'Folder:'} ${downloadReadyNotice.folderName}`
          : lang === 'tr'
            ? 'Dosya kitaplığa eklendi.'
            : 'Saved to library.';

      return (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'tr' ? 'İndirme Tamamlandı' : 'Download Complete'}
          onClick={(e) => {
            if (e.target !== e.currentTarget) return;
            if (Date.now() - openedAtRef.current < 450) return;
            onDismissTerminal?.();
          }}
          className="fixed inset-0 z-[98] flex items-start justify-center bg-black/55 pl-[max(0.75rem,var(--morph-safe-left))] pr-[max(0.75rem,var(--morph-safe-right))] pt-[calc(var(--morph-safe-top)+0.75rem)] pb-[max(0.75rem,var(--morph-safe-bottom))] backdrop-blur-sm sm:pt-[max(1.25rem,calc(var(--morph-safe-top)+0.75rem))]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[20.5rem] rounded-2xl border border-emerald-500/45 bg-[var(--surface)] p-3.5 text-[var(--ink)] shadow-2xl"
          >
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-500/45 bg-emerald-500/14 text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0 flex-1 text-left">
                <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  {lang === 'tr' ? 'TAMAMLANDI' : 'COMPLETE'}
                </p>
                <p className="mt-0.5 break-normal text-[11px] text-[var(--muted)]">
                  {sizeLabel ? `${sizeLabel} · ${subText}` : subText}
                </p>
              </div>
            </div>
            <LongPressTruncatedText
              text={fileName}
              lang={lang}
              as="h3"
              className="mt-2.5 w-full break-normal py-[1px] text-left text-sm font-extrabold leading-snug text-[var(--ink)]"
            />
            <div className="mt-3 flex items-center gap-2 border-t border-[var(--line)]/65 pt-2.5">
              <button
                type="button"
                onClick={() => onDismissTerminal?.()}
                className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
              >
                <X className="h-3.5 w-3.5 shrink-0" />
                <span>{lang === 'tr' ? 'Kapat' : 'Close'}</span>
              </button>
              {onOpenDownloadResult && (
                <button
                  type="button"
                  onClick={() => onOpenDownloadResult()}
                  className="morph-accent-btn flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-extrabold shadow-md"
                >
                  <span>{lang === 'tr' ? 'Sonucu Aç' : 'Open Result'}</span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    if (hasTerminalFail && linkFailedNotice) {
      if (!expanded) {
        return (
          <button
            ref={(el) => {
              capsuleRef.current = el;
            }}
            type="button"
            onPointerDown={handleCapsulePointerDown}
            onClick={() => {
              if (suppressClickRef.current) return;
              openExpanded();
            }}
            onContextMenu={(e) => e.preventDefault()}
            aria-label={lang === 'tr' ? 'İndirme başarısız — ayrıntıları aç' : 'Download failed — open details'}
            style={{
              left: `${capsulePos.x}px`,
              top: `${capsulePos.y}px`,
            }}
            className="fixed z-[75] flex min-h-[54px] w-[212px] max-w-[calc(100vw-20px)] touch-none select-none items-center gap-2 overflow-hidden rounded-full border border-amber-500/60 bg-[var(--surface)]/95 px-2.5 py-1.5 backdrop-blur-2xl shadow-[0_12px_28px_rgba(0,0,0,0.42)] active:scale-95"
          >
            <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full border border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300">
              <AlertTriangle className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1 text-left">
              <span className="block truncate py-[1px] text-[11px] font-extrabold leading-snug text-[var(--ink)]">
                {lang === 'tr' ? 'İndirme Başarısız' : 'Download Failed'}
              </span>
              <span className="mt-0.5 block truncate text-[9.5px] font-semibold text-amber-700 dark:text-amber-300">
                {linkFailedNotice.reportCode || (lang === 'tr' ? 'Ayrıntıya dokun' : 'Tap for details')}
              </span>
            </div>
            <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]">
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </button>
        );
      }

      return (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={linkFailedNotice.title}
          onClick={(e) => {
            if (e.target !== e.currentTarget) return;
            if (Date.now() - openedAtRef.current < 450) return;
            onDismissTerminal?.();
          }}
          className="fixed inset-0 z-[98] flex items-start justify-center bg-black/60 pl-[max(0.75rem,var(--morph-safe-left))] pr-[max(0.75rem,var(--morph-safe-right))] pt-[calc(var(--morph-safe-top)+0.75rem)] pb-[max(0.75rem,var(--morph-safe-bottom))] backdrop-blur-sm sm:pt-[max(1.5rem,calc(var(--morph-safe-top)+0.75rem))]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-amber-500/45 bg-[var(--surface)] p-4 text-[var(--ink)] shadow-2xl"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-amber-500/45 bg-amber-500/14 text-amber-700 dark:text-amber-300">
                <AlertTriangle className="h-5.5 w-5.5" />
              </div>
              <div className="min-w-0 flex-1 text-left">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                    {lang === 'tr' ? 'İNDİRME BAŞARISIZ' : 'DOWNLOAD FAILED'}
                  </p>
                  {linkFailedNotice.reportCode && (
                    <span className="font-mono-num rounded-md border border-[var(--line)] bg-[var(--inset)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-text)]">
                      {linkFailedNotice.reportCode}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div className="mt-3 text-left">
              <LongPressTruncatedText
                text={linkFailedNotice.title}
                lang={lang}
                as="h3"
                className="w-full break-normal py-[1px] text-left text-base font-extrabold leading-snug text-[var(--ink)]"
              />
              <p className="mt-1.5 line-clamp-3 break-words text-xs leading-relaxed text-[var(--muted)]">
                {linkFailedNotice.message}
              </p>
              {linkFailedNotice.nextStep && (
                <p className="mt-2 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--ink)]">
                  {linkFailedNotice.nextStep}
                </p>
              )}
            </div>
            {effectiveDetailLevel === 'technical' && lastJobSnapshot && (() => {
              const snapMeta = lastJobSnapshot.meta;
              const failCode =
                lastJobSnapshot.reportCode || linkFailedNotice.reportCode || snapMeta?.reportCode || '—';
              const failSelEng = snapMeta?.selectedEngine || '';
              const failActEng = snapMeta?.activeEngine || '';
              const failEngineLabel =
                failSelEng && failActEng && failSelEng !== failActEng
                  ? `${failSelEng} → ${failActEng}`
                  : failActEng || failSelEng || '—';
              const failTrace = lastJobSnapshot.trace.slice(-40);
              const failLastCode = failTrace.length > 0 ? failTrace[failTrace.length - 1].code : '—';
              const failHttpPart = snapMeta?.httpStatus ? `HTTP ${snapMeta.httpStatus}` : '';
              const failAttemptPart =
                snapMeta?.attempt !== undefined
                  ? `${snapMeta.attempt}/${snapMeta.maxAttempts ?? snapMeta.attempt}`
                  : '';
              const failHttpLabel =
                [failHttpPart, failAttemptPart].filter(Boolean).join(' · ') || '—';

              return (
                <div className="mt-3 overflow-hidden rounded-xl border border-[var(--line)]/80 bg-[var(--inset)]/55 text-left">
                  <div className="flex items-center justify-between gap-2 px-3 py-2">
                    <button
                      type="button"
                      aria-expanded={failTechOpen}
                      onClick={(e) => {
                        e.stopPropagation();
                        setFailTechOpen((prev) => !prev);
                      }}
                      className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
                    >
                      <span className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-semibold text-[var(--ink)]">
                        <Terminal className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                        <span className="truncate">
                          {lang === 'tr' ? 'Teknik Ayrıntılar' : 'Technical Details'}
                        </span>
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1.5">
                        <span className="font-mono-num rounded-md bg-[var(--surface)] px-1.5 py-0.5 text-[9.5px] font-medium text-[var(--muted)]">
                          {failTrace.length > 0
                            ? lang === 'tr'
                              ? `${failTrace.length} kayıt`
                              : `${failTrace.length} logs`
                            : failLastCode}
                        </span>
                        <ChevronDown
                          className={`h-3.5 w-3.5 text-[var(--muted)] transition-transform duration-200 ${
                            failTechOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label="Teknik izi kopyala"
                      title={lang === 'tr' ? 'Teknik izi kopyala' : 'Copy technical trace'}
                      onClick={(e) => {
                        e.stopPropagation();
                        void copyJobTraceReport(lastJobSnapshot);
                      }}
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[var(--line)]/70 bg-[var(--surface)] text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)]"
                    >
                      {copiedTrace ? (
                        <Check className="h-3 w-3 text-emerald-500" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </button>
                  </div>

                  {failTechOpen && (
                    <div className="space-y-2 border-t border-[var(--line)]/60 px-3 py-2.5">
                      <dl className="divide-y divide-[var(--line)]/45 text-[11px]">
                        <div className="flex items-center justify-between gap-3 py-1 first:pt-0">
                          <dt className="text-[var(--muted)]">{lang === 'tr' ? 'Kod' : 'Code'}</dt>
                          <dd className="font-mono-num truncate font-semibold text-[var(--accent-text)]">
                            {failCode}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-3 py-1">
                          <dt className="text-[var(--muted)]">{lang === 'tr' ? 'Motor' : 'Engine'}</dt>
                          <dd className="font-mono-num truncate font-semibold text-[var(--ink)]">
                            {failEngineLabel}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-3 py-1">
                          <dt className="text-[var(--muted)]">{lang === 'tr' ? 'Aşama Kodu' : 'Stage Code'}</dt>
                          <dd className="font-mono-num truncate font-semibold text-[var(--ink)]">
                            {failLastCode}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-3 py-1 last:pb-0">
                          <dt className="text-[var(--muted)]">{lang === 'tr' ? 'HTTP Durumu' : 'HTTP Status'}</dt>
                          <dd className="font-mono-num truncate font-semibold text-[var(--ink)]">
                            {failHttpLabel}
                          </dd>
                        </div>
                      </dl>

                      {failTrace.length > 0 && (
                        <div className="max-h-36 overflow-y-auto divide-y divide-[var(--line)]/40 rounded-lg border border-[var(--line)]/55 bg-[var(--surface)]/75">
                          {failTrace.map((entry, idx) => {
                            const isLatest = idx === failTrace.length - 1;
                            return (
                              <div
                                key={`${entry.phaseKey}-${idx}`}
                                className={`grid grid-cols-[42px_auto_minmax(0,1fr)_34px] items-center gap-1.5 px-2 py-1.5 text-[10px] ${
                                  isLatest ? 'bg-[var(--inset)]/70 text-[var(--ink)]' : 'text-[var(--muted)]'
                                }`}
                              >
                                <span className="font-mono-num whitespace-nowrap text-[9.5px] text-[var(--accent-text)]">
                                  +{entry.tsSec.toFixed(1)}s
                                </span>
                                <span
                                  title={entry.tag}
                                  className="rounded bg-[var(--inset)] px-1 py-0.5 font-mono text-[8.5px] font-semibold text-[var(--muted)]"
                                >
                                  {entry.code}
                                </span>
                                <span className="min-w-0 break-normal leading-snug">{entry.msg}</span>
                                <span className="font-mono-num text-right text-[9.5px] font-semibold">
                                  %{entry.pct}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
            <div className="mt-4 flex items-center gap-2 border-t border-[var(--line)]/65 pt-3">
              <button
                type="button"
                onClick={() => onDismissTerminal?.()}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2 text-center text-xs font-bold leading-tight text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
              >
                <X className="h-3.5 w-3.5 shrink-0" />
                <span>{lang === 'tr' ? 'Kapat' : 'Close'}</span>
              </button>
              {onNavigateToErrorDetails && (
                <button
                  type="button"
                  onClick={() => onNavigateToErrorDetails()}
                  className="morph-accent-btn flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-2xl px-3 py-2 text-center text-xs font-extrabold leading-tight shadow-md"
                >
                  <span>{lang === 'tr' ? 'Hata Ayrıntılarına Geç' : 'Go to Error Details'}</span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    if (isCancelled) {
      return (
        <div
          ref={(el) => {
            capsuleRef.current = el;
          }}
          role="status"
          aria-live="polite"
          onPointerDown={handleCapsulePointerDown}
          onContextMenu={(e) => e.preventDefault()}
          style={{
            left: `${capsulePos.x}px`,
            top: `${capsulePos.y}px`,
          }}
          className="fixed z-[75] flex min-h-[52px] w-[210px] max-w-[calc(100vw-20px)] touch-none select-none items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface)]/95 px-2.5 py-1.5 text-[var(--ink)] shadow-xl backdrop-blur-2xl"
        >
          <span className="flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]">
            <Square className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0 flex-1 text-left">
            <span className="block truncate py-[1px] text-[11px] font-extrabold leading-snug text-[var(--ink)]">
              {lang === 'tr' ? 'İptal Edildi' : 'Cancelled'}
            </span>
            <span className="block truncate text-[9.5px] font-medium text-[var(--muted)]">
              {job.title || (job.isDownload ? (lang === 'tr' ? 'İndirme durduruldu' : 'Download stopped') : (lang === 'tr' ? 'İşlem durduruldu' : 'Stopped'))}
            </span>
          </div>
          <button
            type="button"
            data-capsule-cancel="true"
            onClick={() => onDismissTerminal?.()}
            aria-label={lang === 'tr' ? 'Kapat' : 'Close'}
            className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      );
    }

    return null;
  }

  // Live 429 countdown against nowMs
  const rateLimitSecLeft =
    jobMeta?.rateLimitUntilMs !== undefined
      ? jobMeta.rateLimitUntilMs > nowMs
        ? Math.max(1, Math.ceil((jobMeta.rateLimitUntilMs - nowMs) / 1000))
        : null
      : jobMeta?.retryAfterSec && isRateLimitedState
        ? jobMeta.retryAfterSec
        : null;

  const pct = Math.min(100, Math.max(0, Math.round(jobProgress * 100)));
  const elapsedSec = Math.max(0, (nowMs - startedAt) / 1000);
  const trState = stageTrackerRef.current;
  const stalledSec = Math.max(0, (nowMs - trState.lastMovedAt) / 1000);
  const telemetry = parseStepTelemetry(jobStep);

  const isIndeterminate =
    Boolean(jobMeta?.indeterminate) &&
    !(isRateLimitedState && jobProgress > 0.06) &&
    jobProgress <= 0.16 &&
    telemetry.bytesRatioPct === null &&
    !(jobMeta?.bytesTotal && jobMeta.bytesTotal > 0) &&
    !(jobMeta?.segmentsTotal && jobMeta.segmentsTotal > 0) &&
    telemetry.segTotal === null;

  const isDlJobForEta = detectIsDownloadJob(jobTitle, jobStep, jobMeta);
  const activePipeKeyForStage = stageKindToPipelineKey(activeStageKind, isDlJobForEta, jobProgress);
  const isPostTransferStage = activePipeKeyForStage === 'merge';
  const isWaitingPaused = isRateLimitedState || isOfflineWaitState;
  const pipeElapsedSec = Math.max(0, (nowMs - trState.pipeStartAt) / 1000);

  // Honest smoothed ETA computation (never guesses during waits or indeterminate probes;
  // local video encoding gets wider stall window so heavy frames never flicker ETA to N/A)
  const etaStallWindowSec = isDlJobForEta ? 14 : 48;
  let rawEtaSec: number | null = null;
  if (!isWaitingPaused && !isIndeterminate && stalledSec <= etaStallWindowSec && elapsedSec >= 3 && jobProgress < 0.99) {
    if (
      jobMeta?.speedBps &&
      jobMeta.speedBps > 0 &&
      jobMeta.bytesTotal &&
      jobMeta.bytesLoaded !== undefined &&
      jobMeta.bytesTotal > jobMeta.bytesLoaded
    ) {
      rawEtaSec = (jobMeta.bytesTotal - jobMeta.bytesLoaded) / jobMeta.speedBps;
    } else if (isPostTransferStage && jobProgress > trState.pipeStartPct + 0.015) {
      const stageRate = (jobProgress - trState.pipeStartPct) / Math.max(1, pipeElapsedSec);
      if (stageRate > 0.0005) {
        rawEtaSec = (1 - jobProgress) / stageRate;
      }
    } else if (!isPostTransferStage && jobProgress >= 0.06) {
      rawEtaSec = (elapsedSec * (1 - jobProgress)) / jobProgress;
    }
  }
  if (rawEtaSec !== null && (rawEtaSec < 1 || rawEtaSec > 36000 || !Number.isFinite(rawEtaSec))) {
    rawEtaSec = null;
  }
  let etaSec: number | null = null;
  if (rawEtaSec !== null) {
    if (smoothedEtaRef.current.stageKey === activeStageKind && smoothedEtaRef.current.val !== null) {
      const damped = smoothedEtaRef.current.val * 0.72 + rawEtaSec * 0.28;
      smoothedEtaRef.current.val = damped;
      etaSec = damped;
    } else {
      smoothedEtaRef.current = {stageKey: activeStageKind, val: rawEtaSec};
      etaSec = rawEtaSec;
    }
  } else if (
    !isWaitingPaused &&
    !isIndeterminate &&
    stalledSec <= etaStallWindowSec &&
    smoothedEtaRef.current.stageKey === activeStageKind &&
    smoothedEtaRef.current.val !== null
  ) {
    etaSec = Math.max(1, smoothedEtaRef.current.val - Math.min(stalledSec, smoothedEtaRef.current.val - 1));
  } else {
    smoothedEtaRef.current = {stageKey: activeStageKind, val: null};
  }

  const activeStagePct = computeActiveStagePct(
    activeStageKind,
    jobProgress,
    telemetry,
    jobMeta,
    isDlJobForEta,
    trState.stageStartPct,
    trState.pipeStartPct
  );
  const capsuleAction = getCapsuleActionLabel(
    jobStep,
    jobTitle,
    activeStageKind,
    lang,
    jobMeta,
    rateLimitSecLeft
  );

  // Truthful ring offset (no fake 6% boost when 0%)
  const visualPctForRing = isIndeterminate ? 26 : pct;
  const capsuleRingOffset = CAPSULE_RING_CIRCUMFERENCE * (1 - visualPctForRing / 100);
  const modalRingOffset = MODAL_RING_CIRCUMFERENCE * (1 - visualPctForRing / 100);
  const ActiveStageIcon = activeStageVisual.Icon;
  const safeDisplayStep = sanitizeTelemetryStep(jobStep).trim() || capsuleAction;
  const cleanStepText = cleanTraceMessage(safeDisplayStep) || capsuleAction;
  const standardStepDisplay =
    telemetry.subPct !== null ? `%${telemetry.subPct} · ${cleanStepText}` : cleanStepText;
  const primaryTitle = (jobMeta?.filename || '').trim() || jobTitle;

  const segDoneReal = jobMeta?.segmentsDone ?? telemetry.segDone;
  const segTotalReal = jobMeta?.segmentsTotal ?? telemetry.segTotal;
  const bytesSummaryReal =
    jobMeta?.bytesLoaded !== undefined && jobMeta?.bytesTotal && jobMeta.bytesTotal > 0
      ? `${formatBytes(jobMeta.bytesLoaded)} / ${formatBytes(jobMeta.bytesTotal)}`
      : jobMeta?.bytesLoaded && jobMeta.bytesLoaded > 0
        ? formatBytes(jobMeta.bytesLoaded)
        : telemetry.bytesSummary;
  const rawLocalSpeed = jobMeta?.processSpeedText || telemetry.speedText || null;
  const localProcessSpeed = rawLocalSpeed
    ? rawLocalSpeed.replace(/(\d+(?:[.,]\d+)?)\s*x\b/i, '$1×')
    : null;
  const speedReal = !isDlJobForEta
    ? null
    : jobMeta?.speedBps && jobMeta.speedBps > 0
      ? formatSpeedBps(jobMeta.speedBps, lang)
      : telemetry.speedText;

  const capsuleSubtitle = isRateLimitedState
    ? jobMeta?.attempt && jobMeta?.maxAttempts
      ? lang === 'tr'
        ? `Deneme ${jobMeta.attempt}/${jobMeta.maxAttempts}`
        : `Attempt ${jobMeta.attempt}/${jobMeta.maxAttempts}`
      : lang === 'tr'
        ? 'HTTP 429 Beklemesi'
        : 'HTTP 429 Wait'
    : bytesSummaryReal ||
      (segDoneReal !== null && segDoneReal !== undefined && segTotalReal
        ? `HLS ${segDoneReal}/${segTotalReal}`
        : speedReal ||
          (elapsedSec >= 1 ? formatDurationShort(elapsedSec, lang) : activeStageVisual.label));

  if (!expanded) {
    if (!floatingDefault) return null;
    const showDirectCancel = Boolean(job?.canCancel !== false && onCancel);
    return (
      <div
        ref={(el) => {
          capsuleRef.current = el;
        }}
        role="button"
        tabIndex={0}
        onPointerDown={handleCapsulePointerDown}
        onClick={(e) => {
          const hitTarget = e.target as HTMLElement | null;
          if (hitTarget?.closest('[data-capsule-cancel="true"]')) return;
          if (suppressClickRef.current) return;
          openExpanded();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openExpanded();
          }
        }}
        onContextMenu={(e) => e.preventDefault()}
        aria-label={`${primaryTitle} ${isIndeterminate ? '' : `(%${pct}) `}· ${capsuleAction} — ${
          lang === 'tr' ? 'Ayrıntıları açmak için dokun, taşımak için sürükle' : 'Tap to expand, drag to move'
        }`}
        title={`${primaryTitle} · ${capsuleAction}`}
        style={{
          left: `${capsulePos.x}px`,
          top: `${capsulePos.y}px`,
        }}
        className={`fixed z-[75] flex min-h-[56px] w-[248px] max-w-[calc(100vw-20px)] cursor-pointer touch-none select-none items-center gap-2 overflow-hidden rounded-full border bg-[var(--surface)]/95 px-2.5 py-1.5 backdrop-blur-2xl transition-transform duration-150 ${
          isDragging
            ? `scale-[1.03] ${activeStageVisual.borderClass} shadow-[0_14px_30px_rgba(15,23,42,0.24),inset_0_1px_0_rgba(255,255,255,0.5)] dark:shadow-[0_16px_34px_rgba(0,0,0,0.56),inset_0_1px_0_rgba(255,255,255,0.14)]`
            : `${activeStageVisual.borderClass} shadow-[0_10px_24px_rgba(15,23,42,0.16),inset_0_1px_0_rgba(255,255,255,0.42)] dark:shadow-[0_12px_28px_rgba(0,0,0,0.46),inset_0_1px_0_rgba(255,255,255,0.08)] active:scale-[0.98]`
        }`}
      >
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 bg-gradient-to-r ${activeStageVisual.tintOverlayClass}`}
        />
        {/* Left ring + stage icon */}
        <span
          className={`relative z-10 flex h-[36px] w-[36px] shrink-0 items-center justify-center rounded-full border bg-[var(--inset)] ${activeStageVisual.borderClass} ${activeStageVisual.nodeHalo}`}
        >
          <svg className="h-[32px] w-[32px]" viewBox="0 0 32 32" aria-hidden="true">
            <circle
              cx="16"
              cy="16"
              r={CAPSULE_RING_RADIUS}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
              className="text-[var(--line)] opacity-45"
            />
            <circle
              cx="16"
              cy="16"
              r={CAPSULE_RING_RADIUS}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeDasharray={CAPSULE_RING_CIRCUMFERENCE}
              strokeDashoffset={capsuleRingOffset}
              transform="rotate(-90 16 16)"
              className={`${activeStageVisual.textClass} transition-[stroke-dashoffset] duration-200`}
            />
            {!reducedMotion && (
              <g ref={capsuleSpinnerRef} transform="rotate(0 16 16)">
                <circle
                  cx="16"
                  cy="16"
                  r={CAPSULE_RING_RADIUS}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  strokeDasharray={`12 ${(CAPSULE_RING_CIRCUMFERENCE - 12).toFixed(2)}`}
                  className="text-[var(--ink)] opacity-80"
                />
              </g>
            )}
          </svg>
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 flex items-center justify-center ${activeStageVisual.textClass} ${
              activeStageVisual.pulseIcon && !reducedMotion ? 'animate-pulse' : ''
            }`}
          >
            <ActiveStageIcon className="h-[15px] w-[15px]" />
          </span>
        </span>

        {/* Center action, subtitle & honest bar */}
        <div className="relative z-10 flex min-w-0 flex-1 flex-col justify-center text-left">
          <span className="truncate py-[1px] text-[11px] font-extrabold leading-snug tracking-tight text-[var(--ink)]">
            {capsuleAction}
          </span>
          <span className="font-mono-num mt-[1px] truncate py-[1px] text-[9.5px] font-semibold leading-snug text-[var(--muted)]">
            {capsuleSubtitle}
          </span>
          <div className="mt-1 h-[3.5px] w-full overflow-hidden rounded-full bg-[var(--line)]/55">
            {isIndeterminate ? (
              <div className={`morph-indeterminate-bar h-full rounded-full ${activeStageVisual.barClass}`} />
            ) : (
              <div
                className={`relative h-full overflow-hidden rounded-full transition-[width] duration-200 ${activeStageVisual.barClass}`}
                style={{width: `${pct}%`}}
              >
                <div className="morph-progress-sheen pointer-events-none absolute inset-0" />
              </div>
            )}
          </div>
        </div>

        {/* Right percentage, expand cue & direct Cancel button */}
        <div className="relative z-10 flex shrink-0 items-center gap-1 pl-0.5">
          <span className="font-mono-num text-[12px] font-extrabold leading-none tracking-tight text-[var(--ink)]">
            {isIndeterminate ? '—' : `%${pct}`}
          </span>
          <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full border border-[var(--line)]/85 bg-[var(--inset)]/90 text-[var(--muted)]">
            <ChevronUp className="h-3 w-3" aria-hidden="true" />
          </span>
          {showDirectCancel && (
            <button
              type="button"
              data-capsule-cancel="true"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onCancel?.();
              }}
              aria-label={lang === 'tr' ? 'İptal' : 'Cancel'}
              title={lang === 'tr' ? 'İptal' : 'Cancel'}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--danger)]/45 bg-[var(--danger)]/14 text-[var(--danger)] transition-colors hover:bg-[var(--danger)]/22 active:scale-90"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    );
  }

  const nextDetailLevel: ExpJobDetailLevel = technicalUnlocked
    ? effectiveDetailLevel === 'standard'
      ? 'detailed'
      : effectiveDetailLevel === 'detailed'
        ? 'technical'
        : 'standard'
    : effectiveDetailLevel === 'standard'
      ? 'detailed'
      : 'standard';
  const detailLevelLabel =
    effectiveDetailLevel === 'standard'
      ? lang === 'tr'
        ? 'Standart'
        : 'Standard'
      : effectiveDetailLevel === 'detailed'
        ? lang === 'tr'
          ? 'Ayrıntılı'
          : 'Detailed'
        : lang === 'tr'
          ? 'Teknik'
          : 'Technical';

  const isDlJob = detectIsDownloadJob(jobTitle, jobStep, jobMeta);
  const activePipeKey = stageKindToPipelineKey(activeStageKind, isDlJob, jobProgress);
  const pipeOrder: PipelineStepKey[] = ['prep', 'transfer', 'merge'];
  const activePipeIdx = Math.max(0, pipeOrder.indexOf(activePipeKey));

  const stageSteps: Array<{
    id: PipelineStepKey;
    label: string;
    Icon: React.ComponentType<{className?: string}>;
  }> = isDlJob
    ? [
        {
          id: 'prep',
          label: lang === 'tr' ? 'Hazırlık' : 'Prep',
          Icon: StageIconPrepare,
        },
        {
          id: 'transfer',
          label: lang === 'tr' ? 'Aktarım' : 'Transfer',
          Icon: StageIconDownload,
        },
        {
          id: 'merge',
          label:
            activeStageKind === 'analyze' && activePipeKey === 'merge'
              ? lang === 'tr'
                ? 'Analiz'
                : 'Analyze'
              : activeStageKind === 'finalize'
                ? lang === 'tr'
                  ? 'Sonlandır'
                  : 'Finalize'
                : lang === 'tr'
                  ? 'Birleştir'
                  : 'Merge',
          Icon:
            activeStageKind === 'analyze' && activePipeKey === 'merge'
              ? StageIconAnalyze
              : activeStageKind === 'finalize'
                ? StageIconFinalize
                : StageIconMerge,
        },
      ]
    : [
        {
          id: 'prep',
          label: lang === 'tr' ? 'Hazırlık' : 'Prep',
          Icon: StageIconPrepare,
        },
        {
          id: 'transfer',
          label: lang === 'tr' ? 'İşleme' : 'Process',
          Icon: StageIconProcess,
        },
        {
          id: 'merge',
          label: lang === 'tr' ? 'Kaydetme' : 'Save',
          Icon: StageIconFinalize,
        },
      ];

  // Honest telemetry readouts — never invent speed, bytes, or segment counts when absent
  const naText = lang === 'tr' ? 'Mevcut değil' : 'N/A';
  const measuringText = lang === 'tr' ? 'Ölçülüyor' : 'Measuring';
  const speedDisplay = isRateLimitedState
    ? lang === 'tr'
      ? 'Bekleniyor · 429'
      : 'Waiting · 429'
    : isPostTransferStage && isDlJob
      ? lang === 'tr'
        ? 'Aktarım bitti'
        : 'Transfer done'
      : speedReal
        ? speedReal
        : isWaitingPaused
          ? lang === 'tr'
            ? 'Bekleniyor'
            : 'Paused'
          : isDlJob && activeStageKind === 'download'
            ? measuringText
            : naText;
  const localSpeedDisplay = localProcessSpeed
    ? localProcessSpeed
    : activeStageKind === 'prepare' || elapsedSec < 4
      ? measuringText
      : naText;
  const hasRealDataOrSegments =
    (segDoneReal !== null && segDoneReal !== undefined && Boolean(segTotalReal)) ||
    Boolean(bytesSummaryReal);
  const dataOrSegmentDisplay =
    segDoneReal !== null && segDoneReal !== undefined && segTotalReal
      ? `${segDoneReal}/${segTotalReal}${bytesSummaryReal ? ` · ${bytesSummaryReal}` : ''}`
      : bytesSummaryReal || naText;

  const remainingDisplay = isRateLimitedState
    ? rateLimitSecLeft
      ? lang === 'tr'
        ? `${rateLimitSecLeft}sn`
        : `${rateLimitSecLeft}s`
      : lang === 'tr'
        ? 'Yeniden deneniyor'
        : 'Retrying'
    : isOfflineWaitState
      ? lang === 'tr'
        ? 'Ağ bekleniyor'
        : 'Offline wait'
      : etaSec !== null
        ? formatDurationShort(etaSec, lang)
        : isIndeterminate || elapsedSec < 3
          ? measuringText
          : isPostTransferStage
            ? lang === 'tr'
              ? 'Hesaplanıyor'
              : 'Calculating'
            : naText;

  const showDistinctSubStageBar =
    activeStageKind === 'finalize'
      ? telemetry.subPct !== null
      : isPostTransferStage ||
        telemetry.subPct !== null ||
        (segTotalReal !== null && segTotalReal !== undefined && segTotalReal > 0);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={primaryTitle}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        if (Date.now() - openedAtRef.current < 450) return;
        setExpanded(false);
      }}
      className="fixed inset-0 z-[98] flex items-start justify-center bg-black/62 pl-[max(0.75rem,var(--morph-safe-left))] pr-[max(0.75rem,var(--morph-safe-right))] pt-[calc(var(--morph-safe-top)+0.75rem)] pb-[max(0.75rem,var(--morph-safe-bottom))] backdrop-blur-sm sm:pt-[max(1.5rem,calc(var(--morph-safe-top)+0.75rem))]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[86dvh] w-full max-w-sm overflow-y-auto rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 text-[var(--ink)] shadow-2xl"
      >
        {/* Header: stage icon + stage meta + >=42px Tier switcher, then full-width flush-left filename */}
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <div
              className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border transition-colors duration-300 ${activeStageVisual.softClass}`}
            >
              <svg className="h-10 w-10" viewBox="0 0 44 44" aria-hidden="true">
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
                  className={`${activeStageVisual.textClass} transition-[stroke-dashoffset] duration-200`}
                />
                {!reducedMotion && (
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
                      className="text-[var(--ink)] opacity-80"
                    />
                  </g>
                )}
              </svg>
              <span
                ref={modalIconRef}
                aria-hidden="true"
                style={{willChange: 'transform'}}
                className={`pointer-events-none absolute inset-0 flex items-center justify-center ${activeStageVisual.textClass} ${
                  activeStageVisual.pulseIcon && !reducedMotion ? 'animate-pulse' : ''
                }`}
              >
                <ActiveStageIcon className="h-4 w-4" />
              </span>
            </div>

            <div className="min-w-0 flex-1 text-left">
              <div className="inline-flex min-w-0 items-center gap-1.5">
                <ActiveStageIcon className={`h-3.5 w-3.5 shrink-0 transition-colors duration-300 ${activeStageVisual.textClass}`} />
                <p className={`break-normal text-[11px] font-extrabold uppercase leading-tight tracking-wide transition-colors duration-300 ${activeStageVisual.textClass}`}>
                  {activeStageVisual.label}
                </p>
              </div>
              {effectiveDetailLevel !== 'standard' && (
                <p className="mt-0.5 break-normal text-[11px] leading-tight text-[var(--muted)]">
                  {lang === 'tr'
                    ? `Aşama ${activePipeIdx + 1}/${stageSteps.length} · ${activeStageVisual.label}`
                    : `Stage ${activePipeIdx + 1}/${stageSteps.length} · ${activeStageVisual.label}`}
                </p>
              )}
            </div>
          </div>

          {onChangeDetailLevel && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChangeDetailLevel(nextDetailLevel);
              }}
              aria-label={
                lang === 'tr'
                  ? `Görünüm düzeyi: ${detailLevelLabel}`
                  : `View level: ${detailLevelLabel}`
              }
              title={lang === 'tr' ? 'Görünüm düzeyini değiştir' : 'Switch view level'}
              className="flex min-h-[42px] min-w-0 shrink-0 touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-[11px] font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)] active:scale-95"
            >
              <Layers className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
              <span>{detailLevelLabel}</span>
            </button>
          )}
        </div>

        <div className="mt-2.5 w-full text-left">
          <LongPressTruncatedText
            text={primaryTitle}
            lang={lang}
            as="h3"
            className="w-full break-normal py-[1px] text-left text-base font-extrabold leading-snug text-[var(--ink)]"
          />
          {effectiveDetailLevel === 'standard' && (
            <p className="font-mono-num mt-0.5 break-normal text-left text-xs leading-snug text-[var(--muted)]">
              {standardStepDisplay}
            </p>
          )}
        </div>

        {/* Single stable HTTP 429 or Offline wait line (Morph theme tokens) */}
        {(isRateLimitedState || isOfflineWaitState) && (
          <div className="mt-2.5 flex items-center gap-2 rounded-2xl border border-[var(--warn-border)] bg-[var(--warn-bg)] px-3 py-2 text-xs font-semibold text-[var(--warn-text)]">
            {isOfflineWaitState ? (
              <WifiOff className="h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            )}
            <span className="min-w-0 flex-1 break-normal leading-snug">
              {isOfflineWaitState
                ? lang === 'tr'
                  ? 'İnternet bağlantısı bekleniyor'
                  : 'Waiting for internet connection'
                : lang === 'tr'
                  ? `HTTP 429 hız sınırı${jobMeta?.attempt && jobMeta?.maxAttempts ? ` · Deneme ${jobMeta.attempt}/${jobMeta.maxAttempts}` : ''}${rateLimitSecLeft ? ` · ${rateLimitSecLeft} sn bekleniyor` : ' · Yeniden deneniyor'}`
                  : `HTTP 429 rate limit${jobMeta?.attempt && jobMeta?.maxAttempts ? ` · Attempt ${jobMeta.attempt}/${jobMeta.maxAttempts}` : ''}${rateLimitSecLeft ? ` · waiting ${rateLimitSecLeft}s` : ' · Retrying'}`}
            </span>
          </div>
        )}

        {/* Progress Bar Zone: Source Domain above, Inside-Right %, Transfer Status + Amber 2x-8x below */}
        {(() => {
          const rawAccel = jobMeta?.concurrency;
          const accelMultiplier =
            isDlJob && typeof rawAccel === 'number' && rawAccel >= 2 && rawAccel <= 8
              ? Math.round(rawAccel)
              : null;
          const hasBelowStandard =
            effectiveDetailLevel === 'standard' &&
            Boolean(bytesSummaryReal || (segDoneReal !== null && segDoneReal !== undefined && segTotalReal));
          const hasBelowDetailed =
            effectiveDetailLevel !== 'standard' && !isRateLimitedState && !isOfflineWaitState && Boolean(cleanStepText);
          const hasBelowRow = Boolean(hasBelowStandard || hasBelowDetailed || accelMultiplier);

          const pctLabel = isIndeterminate ? measuringText : `%${pct}`;

          return (
            <div className={jobMeta?.sourceDomain ? 'mt-1' : 'mt-2'}>
              {jobMeta?.sourceDomain && (
                <div className="mb-1 flex items-center justify-end px-3">
                  <span className="break-all text-right text-[10.5px] font-medium leading-none text-[var(--muted)] sm:break-normal">
                    {jobMeta.sourceDomain}
                  </span>
                </div>
              )}

              {/* Primary Progress Bar (taller 28px pill) with Day/Night contrast-safe clipped Inside-Right % */}
              <div
                role="progressbar"
                aria-valuenow={isIndeterminate ? undefined : pct}
                aria-valuemin={0}
                aria-valuemax={100}
                className="relative flex h-[28px] w-full items-center overflow-hidden rounded-full border border-[var(--line)]/75 bg-[var(--inset)]"
              >
                {isIndeterminate ? (
                  <div className={`morph-indeterminate-bar absolute inset-y-0 left-0 rounded-full ${activeStageVisual.barClass}`} />
                ) : (
                  <div
                    className="morph-progress-fill absolute inset-y-0 left-0 overflow-hidden rounded-full transition-[width] duration-150"
                    style={{width: `${pct}%`}}
                  >
                    <div className="morph-progress-sheen pointer-events-none absolute inset-0" />
                  </div>
                )}
                {/* Base track readout (high-contrast --ink on --inset) */}
                <span className="font-mono-num relative z-10 ml-auto pr-3 pl-2 text-[11.5px] font-extrabold leading-none tracking-tight text-[var(--ink)]">
                  {pctLabel}
                </span>
                {/* Fill-clipped readout (theme-guaranteed --accent-ink wherever fill covers digits) */}
                {!isIndeterminate && pct > 0 && (
                  <span
                    aria-hidden="true"
                    style={{clipPath: `inset(0 ${Math.max(0, 100 - pct)}% 0 0)`}}
                    className="font-mono-num pointer-events-none absolute inset-0 z-20 flex items-center justify-end pr-3 pl-2 text-[11.5px] font-extrabold leading-none tracking-tight text-[var(--accent-ink)] transition-[clip-path] duration-150"
                  >
                    {pctLabel}
                  </span>
                )}
              </div>

              {/* Inner-Aligned Below-Bar Status (Left) + Day/Night WCAG-Safe Amber Accelerator Multiplier (Right) */}
              {hasBelowRow && (
                <div className="mt-1.5 flex items-center justify-between gap-2 px-3">
                  {hasBelowStandard ? (
                    <p className="font-mono-num min-w-0 flex-1 break-normal text-left text-[11px] font-medium leading-snug text-[var(--muted)]">
                      {segDoneReal !== null && segDoneReal !== undefined && segTotalReal
                        ? `HLS ${segDoneReal}/${segTotalReal}${bytesSummaryReal ? ` (${bytesSummaryReal})` : ''}`
                        : bytesSummaryReal}
                    </p>
                  ) : hasBelowDetailed ? (
                    <p className="min-w-0 flex-1 break-normal text-left text-[11.5px] font-medium leading-snug text-[var(--muted)]">
                      {cleanStepText}
                    </p>
                  ) : (
                    <span className="flex-1" aria-hidden="true" />
                  )}

                  {accelMultiplier && (
                    <span
                      className="font-mono-num inline-flex shrink-0 items-center gap-1 text-[11.5px] font-extrabold leading-none tracking-tight text-amber-700 dark:text-amber-400"
                      title={lang === 'tr' ? `Hızlandırıcı: ${accelMultiplier}×` : `Accelerator: ${accelMultiplier}×`}
                    >
                      <Zap className="h-3 w-3 shrink-0 fill-current" aria-hidden="true" />
                      <span>{accelMultiplier}×</span>
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {/* Tier 2 & Tier 3: Ayrıntılı (+ Teknik if unlocked) */}
        {(effectiveDetailLevel === 'detailed' || effectiveDetailLevel === 'technical') && (
          <div className="mt-3 space-y-2.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
            {/* Pipeline Stepper (4 stages for downloads, 3 honest stages for local processing/video export) */}
            <div className="relative px-1 pt-0.5">
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute top-[16px] h-[2.5px] overflow-hidden rounded-full bg-[var(--line)]/65 ${
                  stageSteps.length === 3 ? 'left-[16.66%] right-[16.66%]' : 'left-[12.5%] right-[12.5%]'
                }`}
              >
                <div
                  className="h-full rounded-full transition-[width] duration-300"
                  style={{
                    width: `${Math.min(100, Math.max(0, (activePipeIdx / Math.max(1, stageSteps.length - 1)) * 100))}%`,
                    background: 'linear-gradient(90deg, var(--accent) 0%, var(--accent-end) 100%)',
                  }}
                />
              </div>
              <div
                className={`relative z-10 grid gap-1 ${
                  stageSteps.length === 3 ? 'grid-cols-3' : 'grid-cols-4'
                }`}
              >
                {stageSteps.map((st, idx) => {
                  const done = idx < activePipeIdx;
                  const active = idx === activePipeIdx;
                  const stagePct = done ? 100 : active ? activeStagePct : 0;
                  const doneDur = trState.completedDurations[st.id];
                  const StepIcon = st.Icon;
                  return (
                    <div key={st.id} className="flex min-w-0 flex-col items-center text-center">
                      <span className="relative flex h-[32px] w-[32px] items-center justify-center rounded-full bg-[var(--surface)] ring-[3px] ring-[var(--inset)]">
                        <span
                          className={`flex h-full w-full items-center justify-center rounded-full border-2 transition-all duration-300 ${
                            active
                              ? `${activeStageVisual.softClass} ${activeStageVisual.nodeHalo} scale-105`
                              : done
                                ? 'border-emerald-500/75 bg-emerald-500/18 text-emerald-700 dark:text-emerald-300'
                                : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
                          }`}
                        >
                          {done ? (
                            <Check className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <StepIcon
                              className={`h-3.5 w-3.5 shrink-0 ${
                                active && activeStageVisual.pulseIcon && !reducedMotion ? 'animate-pulse' : ''
                              }`}
                            />
                          )}
                        </span>
                      </span>
                      <span
                        className={`mt-1.5 max-w-full break-normal text-[9.5px] font-bold leading-tight transition-colors duration-300 sm:text-[10px] ${
                          active
                            ? activeStageVisual.textClass
                            : done
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-[var(--muted)]'
                        }`}
                      >
                        {st.label}
                      </span>
                      <span
                        className={`font-mono-num mt-0.5 text-[9.5px] font-bold leading-none transition-colors duration-300 ${
                          active && activeStageKind === 'finalize'
                            ? activeStageVisual.textClass
                            : 'text-[var(--muted)]'
                        }`}
                      >
                        {done
                          ? doneDur !== undefined
                            ? formatDurationShort(doneDur, lang)
                            : '%100'
                          : active
                            ? activeStageKind === 'finalize'
                              ? lang === 'tr'
                                ? 'Kaydediliyor…'
                                : 'Saving…'
                              : stagePct === null
                                ? '—'
                                : `%${stagePct}`
                            : '—'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Independent Sub-Stage Bar (rendered only when sub-stage has distinct progress from main bar) */}
            {showDistinctSubStageBar && (
              <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)]/85 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <ActiveStageIcon
                      className={`h-3.5 w-3.5 shrink-0 ${activeStageVisual.textClass} ${
                        activeStageVisual.pulseIcon && !reducedMotion ? 'animate-pulse' : ''
                      }`}
                    />
                    <span className="break-normal text-[11px] font-bold text-[var(--ink)]">
                      {lang === 'tr' ? `${activeStageVisual.label} İlerlemesi` : `${activeStageVisual.label} Progress`}
                    </span>
                  </div>
                  <span className={`font-mono-num shrink-0 text-[11.5px] font-extrabold ${activeStageVisual.textClass}`}>
                    {activeStagePct === null ? '—' : `%${activeStagePct}`}
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[var(--inset)]">
                  {activeStagePct === null ? (
                    <div className={`morph-indeterminate-bar h-full rounded-full ${activeStageVisual.barClass}`} />
                  ) : (
                    <div
                      className={`relative h-full overflow-hidden rounded-full transition-[width] duration-200 ${activeStageVisual.barClass}`}
                      style={{width: `${activeStagePct}%`}}
                    >
                      <div className="morph-progress-sheen pointer-events-none absolute inset-0" />
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Unified Clean 2x2 Metrics Summary */}
            <div className="overflow-hidden rounded-xl border border-[var(--line)]/80 bg-[var(--surface)]/80 divide-y divide-[var(--line)]/50">
              <div className="grid grid-cols-2 divide-x divide-[var(--line)]/50">
                <div className="min-w-0 px-3 py-2.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-medium text-[var(--muted)]">
                    <Gauge className="h-3 w-3 shrink-0 text-[var(--accent-text)]" />
                    <span className="break-normal">
                      {isDlJob
                        ? lang === 'tr'
                          ? 'Hız'
                          : 'Speed'
                        : lang === 'tr'
                          ? 'İşlem Hızı'
                          : 'Process Speed'}
                    </span>
                  </div>
                  <p className="font-mono-num mt-1 break-normal text-xs font-bold leading-tight text-[var(--ink)]">
                    {isDlJob ? speedDisplay : localSpeedDisplay}
                  </p>
                </div>

                <div className="min-w-0 px-3 py-2.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-medium text-[var(--muted)]">
                    <Activity className="h-3 w-3 shrink-0 text-[var(--accent-text)]" />
                    <span className="break-normal">
                      {segTotalReal
                        ? lang === 'tr'
                          ? 'Parça / Veri'
                          : 'Segments'
                        : hasRealDataOrSegments
                          ? lang === 'tr'
                            ? 'Aktarılan'
                            : 'Transferred'
                          : lang === 'tr'
                            ? 'Veri Boyutu'
                            : 'Data Size'}
                    </span>
                  </div>
                  {segDoneReal !== null && segDoneReal !== undefined && segTotalReal && bytesSummaryReal ? (
                    <div className="font-mono-num mt-1 space-y-0.5 leading-tight">
                      <p className="text-xs font-bold text-[var(--ink)]">
                        {segDoneReal}/{segTotalReal}
                      </p>
                      <p className="text-[11px] font-semibold text-[var(--muted)]">
                        {bytesSummaryReal}
                      </p>
                    </div>
                  ) : (
                    <p className="font-mono-num mt-1 break-normal text-xs font-bold leading-tight text-[var(--ink)]">
                      {dataOrSegmentDisplay}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 divide-x divide-[var(--line)]/50">
                <div className="min-w-0 px-3 py-2.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-medium text-[var(--muted)]">
                    <Clock className="h-3 w-3 shrink-0 text-[var(--accent-text)]" />
                    <span className="break-normal">{lang === 'tr' ? 'Geçen Süre' : 'Elapsed'}</span>
                  </div>
                  <p className="font-mono-num mt-1 break-normal text-xs font-bold leading-tight text-[var(--ink)]">
                    {formatDurationShort(elapsedSec, lang)}
                  </p>
                </div>

                <div className="min-w-0 px-3 py-2.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-medium text-[var(--muted)]">
                    <Hourglass className="h-3 w-3 shrink-0 text-[var(--accent-text)]" />
                    <span className="break-normal">{lang === 'tr' ? 'Kalan Süre' : 'Remaining'}</span>
                  </div>
                  <p className="font-mono-num mt-1 break-normal text-xs font-bold leading-tight text-[var(--ink)]">
                    {remainingDisplay}
                  </p>
                </div>
              </div>
            </div>

            {/* Tier 3: Optional Collapsible Technical Details (strictly gated behind Admin unlock) */}
            {effectiveDetailLevel === 'technical' && (() => {
              const stageCode = getStageCodeTag(activeStageKind, jobStep, jobMeta);
              const cpuCores =
                typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
                  ? navigator.hardwareConcurrency
                  : 0;
              const platformStr =
                jobMeta?.platform === 'android' || isNativeApp() ? 'Android APK' : 'Web / PWA';
              const runtimeLabel = `${platformStr}${cpuCores > 0 ? ` · ${cpuCores}C` : ''}`;
              const selectedEng = jobMeta?.selectedEngine || (isDlJob ? naText : 'local');
              const activeEng = jobMeta?.activeEngine || selectedEng;
              const engineLabel =
                selectedEng === activeEng ? activeEng : `${selectedEng} → ${activeEng}`;
              const httpPart = jobMeta?.httpStatus ? `HTTP ${jobMeta.httpStatus}` : naText;
              const attemptPart =
                jobMeta?.attempt !== undefined
                  ? `${jobMeta.attempt}/${jobMeta.maxAttempts ?? jobMeta.attempt}`
                  : null;
              const httpAttemptLabel = attemptPart
                ? `${httpPart} · ${attemptPart}${rateLimitSecLeft ? ` (${rateLimitSecLeft}s)` : ''}`
                : isDlJob
                  ? httpPart
                  : 'LOCAL';
              const workerSlotLabel = jobMeta?.concurrency
                ? `${jobMeta.concurrency}×${segTotalReal ? ` · ${segDoneReal ?? 0}/${segTotalReal}` : ''}`
                : segTotalReal
                  ? `${segDoneReal ?? 0}/${segTotalReal}`
                  : naText;
              const logCount = traceLogsRef.current.length;
              const hasByteTelemetry =
                (typeof jobMeta?.bytesLoaded === 'number' && jobMeta.bytesLoaded > 0) ||
                (typeof jobMeta?.bytesTotal === 'number' && jobMeta.bytesTotal > 0);
              const techDataLabel = hasByteTelemetry
                ? typeof jobMeta?.bytesTotal === 'number' && jobMeta.bytesTotal > 0
                  ? `${formatBytes(jobMeta?.bytesLoaded ?? 0)} / ${formatBytes(jobMeta.bytesTotal)}`
                  : formatBytes(jobMeta?.bytesLoaded ?? 0)
                : null;
              const techSpeedLabel =
                typeof jobMeta?.speedBps === 'number' && jobMeta.speedBps > 0
                  ? formatSpeedBps(jobMeta.speedBps, lang)
                  : null;
              const liveCopySnapshot: JobTraceSnapshot = jobSnapRef.current
                ? {
                    ...jobSnapRef.current,
                    title: jobTitle || jobSnapRef.current.title,
                    ...(jobMeta?.reportCode ? {reportCode: jobMeta.reportCode} : {}),
                    ...(jobMeta ? {meta: {...(jobSnapRef.current.meta || {}), ...jobMeta}} : {}),
                    trace: traceLogsRef.current,
                  }
                : {
                    id: `JOB-${startedAt.toString(36)}`,
                    startedAt,
                    status: 'running',
                    title: jobTitle || stageCode,
                    ...(jobMeta?.reportCode ? {reportCode: jobMeta.reportCode} : {}),
                    ...(jobMeta ? {meta: jobMeta} : {}),
                    trace: traceLogsRef.current,
                  };

              return (
                <div className="overflow-hidden rounded-xl border border-[var(--line)]/80 bg-[var(--surface)]/75">
                  <button
                    type="button"
                    aria-expanded={techDetailsOpen}
                    onClick={(e) => {
                      e.stopPropagation();
                      setTechDetailsOpen((prev) => !prev);
                    }}
                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-[var(--inset)]/60"
                  >
                    <span className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-semibold text-[var(--ink)]">
                      <Terminal className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                      <span className="truncate">
                        {lang === 'tr' ? 'Teknik Ayrıntılar' : 'Technical Details'}
                      </span>
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1.5">
                      <span className="font-mono-num rounded-md bg-[var(--inset)] px-1.5 py-0.5 text-[9.5px] font-medium text-[var(--muted)]">
                        {logCount > 0
                          ? lang === 'tr'
                            ? `${logCount} kayıt`
                            : `${logCount} logs`
                          : stageCode}
                      </span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 text-[var(--muted)] transition-transform duration-200 ${
                          techDetailsOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </span>
                  </button>

                  {techDetailsOpen && (
                    <div className="border-t border-[var(--line)]/60 px-3 py-2.5 space-y-2.5">
                      <dl className="divide-y divide-[var(--line)]/45 text-[11px]">
                        <div className="flex items-center justify-between gap-3 py-1.5 first:pt-0">
                          <dt className="text-[var(--muted)]">
                            {lang === 'tr' ? 'Motor' : 'Engine'}
                          </dt>
                          <dd className="font-mono-num truncate font-semibold text-[var(--ink)]">
                            {engineLabel}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-3 py-1.5">
                          <dt className="text-[var(--muted)]">
                            {lang === 'tr' ? 'Aşama Kodu' : 'Stage Code'}
                          </dt>
                          <dd className={`font-mono-num truncate font-semibold ${activeStageVisual.textClass}`}>
                            {stageCode}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-3 py-1.5">
                          <dt className="text-[var(--muted)]">
                            {lang === 'tr' ? 'HTTP Durumu' : 'HTTP Status'}
                          </dt>
                          <dd className="font-mono-num truncate font-semibold text-[var(--ink)]">
                            {httpAttemptLabel}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-3 py-1.5">
                          <dt className="text-[var(--muted)]">
                            {lang === 'tr' ? 'Eşzamanlılık' : 'Concurrency'}
                          </dt>
                          <dd className="font-mono-num truncate font-semibold text-[var(--ink)]">
                            {workerSlotLabel}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-3 py-1.5">
                          <dt className="text-[var(--muted)]">
                            {lang === 'tr' ? 'Ortam' : 'Runtime'}
                          </dt>
                          <dd className="font-mono-num truncate font-medium text-[var(--muted)]">
                            {runtimeLabel}
                          </dd>
                        </div>
                        {jobMeta?.reportCode && (
                          <div className="flex items-center justify-between gap-3 py-1.5">
                            <dt className="text-[var(--muted)]">{lang === 'tr' ? 'Kod' : 'Code'}</dt>
                            <dd className="font-mono-num truncate font-semibold text-[var(--accent-text)]">
                              {jobMeta.reportCode}
                            </dd>
                          </div>
                        )}
                        {jobMeta?.phase && (
                          <div className="flex items-center justify-between gap-3 py-1.5">
                            <dt className="text-[var(--muted)]">{lang === 'tr' ? 'Faz' : 'Phase'}</dt>
                            <dd className="font-mono-num truncate font-semibold text-[var(--ink)]">
                              {jobMeta.phase}
                            </dd>
                          </div>
                        )}
                        {techDataLabel && (
                          <div className="flex items-center justify-between gap-3 py-1.5">
                            <dt className="text-[var(--muted)]">{lang === 'tr' ? 'Veri' : 'Data'}</dt>
                            <dd className="font-mono-num truncate font-semibold text-[var(--ink)]">
                              {techDataLabel}
                            </dd>
                          </div>
                        )}
                        {techSpeedLabel && (
                          <div className="flex items-center justify-between gap-3 py-1.5">
                            <dt className="text-[var(--muted)]">{lang === 'tr' ? 'Hız' : 'Speed'}</dt>
                            <dd className="font-mono-num truncate font-semibold text-[var(--ink)]">
                              {techSpeedLabel}
                            </dd>
                          </div>
                        )}
                        {jobMeta?.sourceDomain && (
                          <div className="flex items-center justify-between gap-3 py-1.5 last:pb-0">
                            <dt className="text-[var(--muted)]">{lang === 'tr' ? 'Kaynak' : 'Source'}</dt>
                            <dd className="font-mono-num truncate font-medium text-[var(--muted)]">
                              {jobMeta.sourceDomain}
                            </dd>
                          </div>
                        )}
                      </dl>

                      {logCount > 0 && (
                        <div className="space-y-1.5 border-t border-[var(--line)]/55 pt-2">
                          <div className="flex items-center justify-between text-[10px] font-semibold text-[var(--muted)]">
                            <span>{lang === 'tr' ? 'İşlem Kayıtları' : 'Activity Logs'}</span>
                            <span className="inline-flex items-center gap-1.5">
                              <span className="font-mono-num">{logCount}</span>
                              <button
                                type="button"
                                aria-label="Teknik izi kopyala"
                                title={lang === 'tr' ? 'Teknik izi kopyala' : 'Copy technical trace'}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void copyJobTraceReport(liveCopySnapshot);
                                }}
                                className="flex h-5 w-5 items-center justify-center rounded border border-[var(--line)]/70 bg-[var(--inset)] text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)]"
                              >
                                {copiedTrace ? (
                                  <Check className="h-3 w-3 text-emerald-500" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                              </button>
                            </span>
                          </div>
                          <div className="max-h-36 overflow-y-auto divide-y divide-[var(--line)]/40 rounded-lg border border-[var(--line)]/55 bg-[var(--inset)]/60">
                            {traceLogsRef.current.map((entry, idx) => {
                              const isLatest = idx === logCount - 1;
                              return (
                                <div
                                  key={`${entry.phaseKey}-${idx}`}
                                  className={`grid grid-cols-[42px_auto_minmax(0,1fr)_34px] items-center gap-1.5 px-2 py-1.5 text-[10px] ${
                                    isLatest ? 'bg-[var(--surface)]/70 text-[var(--ink)]' : 'text-[var(--muted)]'
                                  }`}
                                >
                                  <span className="font-mono-num whitespace-nowrap text-[9.5px] text-[var(--accent-text)]">
                                    +{entry.tsSec.toFixed(1)}s
                                  </span>
                                  <span
                                    title={entry.tag}
                                    className="rounded bg-[var(--surface)] px-1 py-0.5 font-mono text-[8.5px] font-semibold text-[var(--muted)]"
                                  >
                                    {entry.code}
                                  </span>
                                  <span className="min-w-0 break-normal leading-snug">{entry.msg}</span>
                                  <span className="font-mono-num text-right text-[9.5px] font-semibold">
                                    %{entry.pct}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        )}

        {/* Ş10: Icon-only 48dp action footer with 8dp gap (Cancel, Pause/Resume, Minimize) */}
        <div className="mt-3 flex items-center gap-2 border-t border-[var(--line)]/65 pt-3">
          {job.canCancel !== false && (
            <FooterIconButton
              label={lang === 'tr' ? 'İptal' : 'Cancel'}
              longPressLabel={lang === 'tr' ? 'İptal et' : 'Cancel'}
              onClick={(e) => {
                e.stopPropagation();
                onCancel();
              }}
              className="border-[var(--danger)]/55 bg-[var(--danger)]/14 text-[var(--danger)] hover:border-[var(--danger)] hover:bg-[var(--danger)]/22"
            >
              <X className="h-5 w-5" />
            </FooterIconButton>
          )}
          {onTogglePause && (
            <FooterIconButton
              label={
                paused
                  ? lang === 'tr'
                    ? 'Devam'
                    : 'Resume'
                  : lang === 'tr'
                    ? 'Durdur'
                    : 'Pause'
              }
              onClick={(e) => {
                e.stopPropagation();
                onTogglePause();
              }}
              className="border-[var(--accent)]/55 bg-[var(--accent)]/16 text-[var(--accent-text)] hover:border-[var(--accent)] hover:bg-[var(--accent)]/24"
            >
              {paused ? <Play className="h-5 w-5" /> : <Pause className="h-5 w-5" />}
            </FooterIconButton>
          )}
          {canSwitchToCapsule && onSwitchToCapsule ? (
            <FooterIconButton
              label={lang === 'tr' ? 'Kapsüle çevir' : 'Switch to capsule'}
              longPressLabel={lang === 'tr' ? 'Yüzen kapsüle çevir' : 'Switch to floating capsule'}
              onClick={(e) => {
                e.stopPropagation();
                onSwitchToCapsule();
                setExpanded(false);
              }}
              className="border-[var(--accent)]/55 bg-[var(--accent-soft)] text-[var(--accent-text)] hover:border-[var(--accent)] hover:bg-[var(--accent)]/22"
            >
              <CapsuleMorphIcon className="h-[22px] w-[22px]" />
            </FooterIconButton>
          ) : (
            <FooterIconButton
              label={lang === 'tr' ? 'Kapsüle küçült' : 'Minimize to capsule'}
              onClick={(e) => {
                e.stopPropagation();
                setExpanded(false);
              }}
              className="border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent-text)] hover:border-[var(--accent)] hover:bg-[var(--accent)]/22"
            >
              <CapsuleMorphIcon className="h-[22px] w-[22px]" />
            </FooterIconButton>
          )}
          {(canSwitchToCapsule || (canSwitchToBottomBar && onSwitchToBottomBar)) && (
            <FooterIconButton
              label={
                canSwitchToCapsule
                  ? lang === 'tr'
                    ? 'Alt bara küçült'
                    : 'Minimize to bar'
                  : lang === 'tr'
                    ? 'Alt bara geç'
                    : 'Switch to bottom bar'
              }
              longPressLabel={
                canSwitchToCapsule
                  ? lang === 'tr'
                    ? 'Alt bara küçült'
                    : 'Minimize to bar'
                  : lang === 'tr'
                    ? 'Aşağı alanda ilerlemeyi göster'
                    : 'Show progress in bottom bar'
              }
              onClick={(e) => {
                e.stopPropagation();
                if (!canSwitchToCapsule && onSwitchToBottomBar) {
                  onSwitchToBottomBar();
                }
                setExpanded(false);
              }}
              className="border-[var(--line)] bg-[var(--inset)] text-[var(--ink)] hover:border-[var(--accent)]"
            >
              <ChevronDown className="h-5 w-5" />
            </FooterIconButton>
          )}
        </div>
      </div>
    </div>
  );
};
