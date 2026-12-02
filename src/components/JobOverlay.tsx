import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Activity,
  Check,
  ChevronDown,
  Clock,
  Gauge,
  Hourglass,
  Layers,
  Minimize2,
  Square,
  Terminal,
} from 'lucide-react';
import {Lang} from '../data/i18n';
import {ExpJobDetailLevel, JobState} from '../data/models';
import {isNativeApp} from '../engine/nativeBridge';

interface JobOverlayProps {
  job: JobState;
  lang: Lang;
  floatingDefault?: boolean;
  detailedMetrics?: boolean;
  detailLevel?: ExpJobDetailLevel;
  technicalUnlocked?: boolean;
  bottomRaised?: boolean;
  onChangeDetailLevel?: (level: ExpJobDetailLevel) => void;
  onExpandedChange?: (expanded: boolean) => void;
  onCancel: () => void;
}

const CAPSULE_FALLBACK_W = 204;
const CAPSULE_FALLBACK_H = 54;
const MODAL_RING_RADIUS = 17;
const MODAL_RING_CIRCUMFERENCE = 2 * Math.PI * MODAL_RING_RADIUS;
const CAPSULE_RING_RADIUS = 12.5;
const CAPSULE_RING_CIRCUMFERENCE = 2 * Math.PI * CAPSULE_RING_RADIUS;
const CAPSULE_POS_STORAGE_KEY = 'morph_job_capsule_pos_v2';
const DRAG_THRESHOLD_PX = 6;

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
type PipelineStepKey = 'prep' | 'transfer' | 'analyze' | 'merge';

interface ParsedStepTelemetry {
  subPct: number | null;
  segDone: number | null;
  segTotal: number | null;
  bytesSummary: string | null;
  bytesRatioPct: number | null;
  speedText: string | null;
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

function detectIsDownloadJob(title: string, step: string | undefined): boolean {
  const combined = `${title} ${step || ''}`.toLowerCase();
  return /indir|download|hls|akış|stream|bağlantı|link|m3u8|newpipe|yt-dlp|cobalt/.test(combined);
}

function detectStageKind(step: string | undefined, title: string, progress: number): JobStageKind {
  const s = (step || '').toLowerCase();
  const isDl = detectIsDownloadJob(title, step);

  if (/sonlandır|kare zamanlama|mp4 hazır|kaydediliyor|saving|finaliz|ctts/.test(s)) {
    return 'finalize';
  }
  if (/zaman damga|izleri analiz|analiz|çözümlen|taran|yoklan|analyz|inspect|probe|scan/.test(s)) {
    return 'analyze';
  }
  if (/birleştir|mux|remux|merge/.test(s)) {
    return 'merge';
  }
  if (/dönüştür|convert|sıkıştır|compress|kodlan|encode|filtre|filter|işlen|karıştır/.test(s)) {
    return 'process';
  }
  if (/hazırlan|yüklen|bağlan|kuyruk|okunuyor|prepar|upload|connect|reading/.test(s) && progress < 0.22) {
    return 'prepare';
  }
  if (progress < 0.08) return 'prepare';
  return isDl ? 'download' : 'process';
}

function stageKindToPipelineKey(kind: JobStageKind): PipelineStepKey {
  if (kind === 'prepare') return 'prep';
  if (kind === 'download' || kind === 'process') return 'transfer';
  if (kind === 'analyze') return 'analyze';
  return 'merge';
}

function getStageCodeTag(kind: JobStageKind, step: string | undefined): string {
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
      if (/yt-dlp/.test(s)) return 'YTDLP_EXEC';
      if (/newpipe/.test(s)) return 'NEWPIPE_IO';
      return 'HTTP_RANGE_IO';
    case 'prepare':
    default:
      return 'PREP_RESOLVE';
  }
}

function normalizeTracePhaseKey(kind: JobStageKind, step: string): string {
  const stripped = step
    .replace(/\(\s*%?\s*\d{1,3}\s*%?\s*\)/g, '')
    .replace(/%\s*\d{1,3}\b|\b\d{1,3}\s*%/g, '')
    .replace(/\bHLS\s+\d+\s*\/\s*\d+\b/gi, 'HLS')
    .replace(/\d+(?:[.,]\d+)?\s*(?:B|KB|MB|GB)(?:\s*\/\s*\d+(?:[.,]\d+)?\s*(?:B|KB|MB|GB))?/gi, '#')
    .replace(/\d+(?:[.,]\d+)?\s*(?:B|KB|MB|GB)\/(?:sn|s)\b/gi, '#')
    .replace(/[….]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return `${kind}|${stripped || kind}`;
}

function cleanTraceMessage(step: string): string {
  const cleaned = step
    .replace(/\(\s*%?\s*\d{1,3}\s*%?\s*\)\s*[….·]*$/g, '')
    .replace(/\s*[….]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || step.trim();
}

function getStageVisualMeta(kind: JobStageKind, lang: Lang) {
  switch (kind) {
    case 'analyze':
      return {
        label: lang === 'tr' ? 'Analiz' : 'Analyzing',
        capsuleLabel: lang === 'tr' ? 'Analiz ediliyor' : 'Analyzing',
        shortCode: 'SCAN',
        accentHex: '#FBBF24',
        textClass: 'text-amber-400',
        borderClass: 'border-amber-400/60',
        softClass: 'border-amber-400/45 bg-amber-500/15 text-amber-300',
        tintOverlayClass: 'from-amber-400/14 via-transparent to-transparent',
        barClass: 'bg-gradient-to-r from-amber-400 via-amber-300 to-orange-400',
        nodeHalo: 'shadow-[0_0_0_2px_rgba(251,191,36,0.22),0_0_14px_rgba(251,191,36,0.32)]',
        Icon: StageIconAnalyze,
        pulseIcon: true,
        spinIcon: false,
      };
    case 'merge':
      return {
        label: lang === 'tr' ? 'Birleştirme' : 'Merging',
        capsuleLabel: lang === 'tr' ? 'Birleştiriliyor' : 'Merging',
        shortCode: 'MUX',
        accentHex: '#22D3EE',
        textClass: 'text-cyan-400',
        borderClass: 'border-cyan-400/60',
        softClass: 'border-cyan-400/45 bg-cyan-500/15 text-cyan-300',
        tintOverlayClass: 'from-cyan-400/14 via-transparent to-transparent',
        barClass: 'bg-gradient-to-r from-cyan-400 via-sky-400 to-indigo-400',
        nodeHalo: 'shadow-[0_0_0_2px_rgba(34,211,238,0.22),0_0_14px_rgba(34,211,238,0.32)]',
        Icon: StageIconMerge,
        pulseIcon: true,
        spinIcon: false,
      };
    case 'finalize':
      return {
        label: lang === 'tr' ? 'Sonlandırma' : 'Finalizing',
        capsuleLabel: lang === 'tr' ? 'Tamamlanıyor' : 'Finalizing',
        shortCode: 'DONE',
        accentHex: '#34D399',
        textClass: 'text-emerald-400',
        borderClass: 'border-emerald-400/60',
        softClass: 'border-emerald-400/45 bg-emerald-500/15 text-emerald-300',
        tintOverlayClass: 'from-emerald-400/14 via-transparent to-transparent',
        barClass: 'bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400',
        nodeHalo: 'shadow-[0_0_0_2px_rgba(52,211,153,0.24),0_0_14px_rgba(52,211,153,0.34)]',
        Icon: StageIconFinalize,
        pulseIcon: true,
        spinIcon: false,
      };
    case 'process':
      return {
        label: lang === 'tr' ? 'İşleme' : 'Processing',
        capsuleLabel: lang === 'tr' ? 'İşleniyor' : 'Processing',
        shortCode: 'DSP',
        accentHex: '#A78BFA',
        textClass: 'text-[var(--accent-text)]',
        borderClass: 'border-[var(--accent)]/60',
        softClass: 'border-[var(--accent)]/45 bg-[var(--accent)]/15 text-[var(--accent-text)]',
        tintOverlayClass: 'from-[var(--accent)]/15 via-transparent to-transparent',
        barClass: 'bg-gradient-to-r from-[var(--accent)] via-fuchsia-400 to-cyan-400',
        nodeHalo: 'shadow-[0_0_0_2px_rgba(139,92,246,0.24),0_0_14px_rgba(139,92,246,0.32)]',
        Icon: StageIconProcess,
        pulseIcon: false,
        spinIcon: true,
      };
    case 'download':
      return {
        label: lang === 'tr' ? 'Aktarım' : 'Downloading',
        capsuleLabel: lang === 'tr' ? 'İndiriliyor' : 'Downloading',
        shortCode: 'XFER',
        accentHex: '#22D3EE',
        textClass: 'text-cyan-400',
        borderClass: 'border-cyan-400/60',
        softClass: 'border-cyan-400/45 bg-cyan-500/15 text-cyan-300',
        tintOverlayClass: 'from-cyan-400/14 via-transparent to-transparent',
        barClass: 'bg-gradient-to-r from-cyan-400 via-sky-400 to-blue-500',
        nodeHalo: 'shadow-[0_0_0_2px_rgba(34,211,238,0.22),0_0_14px_rgba(34,211,238,0.32)]',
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
        accentHex: '#A78BFA',
        textClass: 'text-[var(--accent-text)]',
        borderClass: 'border-[var(--accent)]/60',
        softClass: 'border-[var(--accent)]/45 bg-[var(--accent)]/15 text-[var(--accent-text)]',
        tintOverlayClass: 'from-[var(--accent)]/15 via-transparent to-transparent',
        barClass: 'bg-gradient-to-r from-[var(--accent)] to-cyan-400',
        nodeHalo: 'shadow-[0_0_0_2px_rgba(139,92,246,0.22),0_0_14px_rgba(139,92,246,0.3)]',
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
  lang: Lang
): string {
  const s = (step || '').trim();
  const hlsMatch = s.match(/HLS\s+\d+\/\d+/i);
  if (hlsMatch && kind === 'download') {
    return hlsMatch[0];
  }
  if (/^(?:video|ses|audio)\s*:/i.test(s) && s.length <= 22) {
    return s;
  }
  const meta = getStageVisualMeta(kind, lang);
  if (kind !== 'process' && kind !== 'download') {
    return meta.capsuleLabel;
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

function computeActiveStagePct(
  kind: JobStageKind,
  progress: number,
  telemetry: ParsedStepTelemetry
): number {
  if (telemetry.subPct !== null) {
    return Math.min(100, Math.max(2, telemetry.subPct));
  }
  if (telemetry.segDone !== null && telemetry.segTotal !== null && telemetry.segTotal > 0) {
    return Math.min(100, Math.max(2, Math.round((telemetry.segDone / telemetry.segTotal) * 100)));
  }
  if (telemetry.bytesRatioPct !== null) {
    return Math.min(100, Math.max(2, telemetry.bytesRatioPct));
  }
  if (kind === 'prepare') {
    return Math.min(100, Math.max(8, Math.round((progress / 0.14) * 100)));
  }
  if (kind === 'analyze') {
    // Timestamp scanning happens inside 80%..84% of native HLS/mux pipelines
    const norm = Math.max(0.05, Math.min(1, (progress - 0.8) / 0.04));
    return Math.min(99, Math.max(5, Math.round(norm * 100)));
  }
  if (kind === 'merge') {
    // Muxing typically spans 83%..96%
    const norm = Math.max(0.04, Math.min(1, (progress - 0.83) / 0.13));
    return Math.min(99, Math.max(4, Math.round(norm * 100)));
  }
  if (kind === 'finalize') {
    const norm = Math.max(0.2, Math.min(1, (progress - 0.95) / 0.05));
    return Math.min(100, Math.max(20, Math.round(norm * 100)));
  }
  return Math.min(100, Math.max(2, Math.round(progress * 100)));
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
  technicalUnlocked = false,
  bottomRaised = false,
  onChangeDetailLevel,
  onExpandedChange,
  onCancel,
}) => {
  const isRunning = job.status === 'running';
  const jobStep = job.status === 'running' ? job.step : undefined;
  const jobTitle = job.status === 'running' ? job.title : '';
  const jobProgress = job.status === 'running' ? job.progress : 0;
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
    kind: JobStageKind;
    pipelineKey: PipelineStepKey;
    stageStartAt: number;
    stageStartPct: number;
    lastMovedPct: number;
    lastMovedAt: number;
    completedDurations: Partial<Record<PipelineStepKey, number>>;
  }>({
    kind: 'prepare',
    pipelineKey: 'prep',
    stageStartAt: Date.now(),
    stageStartPct: 0,
    lastMovedPct: 0,
    lastMovedAt: Date.now(),
    completedDurations: {},
  });
  const traceLogsRef = useRef<
    Array<{phaseKey: string; tsSec: number; tag: string; code: string; pct: number; msg: string}>
  >([]);
  const lastLoggedSignatureRef = useRef('');

  useEffect(() => {
    if (!isRunning) {
      wasRunningRef.current = false;
      setExpanded(!floatingDefault);
      setIsDragging(false);
      cleanupDragRef.current?.();
      traceLogsRef.current = [];
      lastLoggedSignatureRef.current = '';
      return;
    }
    if (!wasRunningRef.current) {
      wasRunningRef.current = true;
      setExpanded(!floatingDefault);
      setCapsulePos(getInitialCapsulePos(bottomRaised));
      const start = Date.now();
      const initKind = detectStageKind(jobStep, jobTitle, jobProgress);
      const initMeta = getStageVisualMeta(initKind, lang);
      setStartedAt(start);
      setNowMs(start);
      stageTrackerRef.current = {
        kind: initKind,
        pipelineKey: stageKindToPipelineKey(initKind),
        stageStartAt: start,
        stageStartPct: jobProgress,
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
          tag: initMeta.shortCode,
          code: getStageCodeTag(initKind, jobStep),
          pct: Math.round(jobProgress * 100),
          msg: initMsg,
        },
      ];
      lastLoggedSignatureRef.current = `${initKind}|${(jobStep || initMsg).trim()}`;
    }
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [isRunning, floatingDefault, bottomRaised]);

  // Track stage transitions, per-stage elapsed times, progress velocity & phase-deduplicated trace log
  useEffect(() => {
    if (!isRunning) return;
    const now = Date.now();
    const nextKind = detectStageKind(jobStep, jobTitle, jobProgress);
    const nextPipeKey = stageKindToPipelineKey(nextKind);
    const tr = stageTrackerRef.current;

    if (nextKind !== tr.kind) {
      if (nextPipeKey !== tr.pipelineKey) {
        const spentSec = Math.max(0.5, (now - tr.stageStartAt) / 1000);
        tr.completedDurations[tr.pipelineKey] = spentSec;
      }
      tr.kind = nextKind;
      tr.pipelineKey = nextPipeKey;
      tr.stageStartAt = now;
      tr.stageStartPct = jobProgress;
      tr.lastMovedPct = jobProgress;
      tr.lastMovedAt = now;
    } else if (Math.abs(jobProgress - tr.lastMovedPct) >= 0.004) {
      tr.lastMovedPct = jobProgress;
      tr.lastMovedAt = now;
    }

    const cleanStep = (jobStep || '').trim();
    const sig = `${nextKind}|${cleanStep}|${Math.round(jobProgress * 100)}`;
    if (sig !== lastLoggedSignatureRef.current && cleanStep.length > 0) {
      lastLoggedSignatureRef.current = sig;
      const meta = getStageVisualMeta(nextKind, lang);
      const phaseKey = normalizeTracePhaseKey(nextKind, cleanStep);
      const nextEntry = {
        phaseKey,
        tsSec: Math.max(0, (now - startedAt) / 1000),
        tag: meta.shortCode,
        code: getStageCodeTag(nextKind, cleanStep),
        pct: Math.min(100, Math.max(0, Math.round(jobProgress * 100))),
        msg: cleanTraceMessage(cleanStep),
      };
      const logs = traceLogsRef.current;
      const lastIdx = logs.length - 1;
      if (lastIdx >= 0 && logs[lastIdx].phaseKey === phaseKey) {
        traceLogsRef.current = [...logs.slice(0, lastIdx), nextEntry];
      } else {
        traceLogsRef.current = [...logs.slice(-3), nextEntry];
      }
    }
  }, [isRunning, jobStep, jobTitle, jobProgress, lang, startedAt]);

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

  const activeStageKind: JobStageKind = isRunning
    ? detectStageKind(jobStep, jobTitle, jobProgress)
    : 'prepare';
  const activeStageVisual = getStageVisualMeta(activeStageKind, lang);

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
  }, [isRunning, expanded, activeStageVisual.spinIcon]);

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

  const pct = Math.min(100, Math.max(0, Math.round(jobProgress * 100)));
  const elapsedSec = Math.max(0, (nowMs - startedAt) / 1000);
  const trState = stageTrackerRef.current;
  const stageElapsedSec = Math.max(0, (nowMs - trState.stageStartAt) / 1000);
  const stalledSec = Math.max(0, (nowMs - trState.lastMovedAt) / 1000);
  const isPostTransferStage =
    activeStageKind === 'analyze' || activeStageKind === 'merge' || activeStageKind === 'finalize';

  const isRateLimitedStep = /429|hız sınırı|dengelen|rate[- ]?limit/i.test(jobStep || '');
  const maxEtaStallSec = isRateLimitedStep ? 24 : 10;

  let etaSec: number | null = null;
  if (stalledSec <= maxEtaStallSec && jobProgress >= 0.06 && jobProgress < 0.99 && elapsedSec >= 2) {
    if (isPostTransferStage && jobProgress > trState.stageStartPct + 0.015) {
      const stageElapsed = Math.max(0.5, stageElapsedSec);
      const stageDelta = jobProgress - trState.stageStartPct;
      const rate = stageDelta / stageElapsed;
      if (rate > 0.0005) {
        etaSec = (1 - jobProgress) / rate;
      }
    } else if (!isPostTransferStage) {
      etaSec = (elapsedSec * (1 - jobProgress)) / jobProgress;
    }
  }
  if (etaSec !== null && (etaSec < 1 || etaSec > 36000 || !Number.isFinite(etaSec))) {
    etaSec = null;
  }

  const telemetry = parseStepTelemetry(jobStep);
  const activeStagePct = computeActiveStagePct(activeStageKind, jobProgress, telemetry);
  const capsuleAction = getCapsuleActionLabel(jobStep, jobTitle, activeStageKind, lang);
  const capsuleRingOffset = CAPSULE_RING_CIRCUMFERENCE * (1 - Math.max(6, pct) / 100);
  const modalRingOffset = MODAL_RING_CIRCUMFERENCE * (1 - Math.max(6, pct) / 100);
  const ActiveStageIcon = activeStageVisual.Icon;

  const capsuleSubtitle =
    telemetry.bytesSummary ||
    (telemetry.segDone !== null && telemetry.segTotal !== null
      ? `HLS ${telemetry.segDone}/${telemetry.segTotal}`
      : telemetry.speedText ||
        (elapsedSec >= 1 ? formatDurationShort(elapsedSec, lang) : activeStageVisual.label));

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
        aria-label={`${jobTitle} (%${pct}) · ${capsuleAction} — ${
          lang === 'tr' ? 'Detayları açmak için dokun, taşımak için sürükle' : 'Tap to expand, drag to move'
        }`}
        title={`${jobTitle} (%${pct}) · ${capsuleAction}`}
        style={{
          left: `${capsulePos.x}px`,
          top: `${capsulePos.y}px`,
        }}
        className={`fixed z-[75] flex min-h-[54px] w-[204px] max-w-[calc(100vw-20px)] touch-none select-none items-center gap-2 overflow-hidden rounded-full border bg-[var(--surface)]/95 px-2 py-1.5 pr-2.5 backdrop-blur-2xl transition-transform duration-150 ${
          isDragging
            ? `scale-[1.03] ${activeStageVisual.borderClass} shadow-[0_16px_34px_rgba(0,0,0,0.58),inset_0_1px_0_rgba(255,255,255,0.16)]`
            : `${activeStageVisual.borderClass} shadow-[0_12px_28px_rgba(0,0,0,0.46),inset_0_1px_0_rgba(255,255,255,0.1)] active:scale-95`
        }`}
      >
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 bg-gradient-to-r ${activeStageVisual.tintOverlayClass}`}
        />
        {/* Left glowing circular ring + centered custom stage icon */}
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
              className="text-[var(--line)] opacity-35"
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
                className="text-[var(--ink)] opacity-85"
              />
            </g>
          </svg>
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 flex items-center justify-center ${activeStageVisual.textClass} ${
              activeStageVisual.pulseIcon ? 'animate-pulse' : ''
            }`}
          >
            <ActiveStageIcon className="h-[15px] w-[15px]" />
          </span>
        </span>

        {/* Center live action, concise metric & glowing gradient linear progress bar */}
        <div className="relative z-10 flex min-w-0 flex-1 flex-col justify-center text-left">
          <span className="truncate text-[11px] font-extrabold leading-tight tracking-tight text-[var(--ink)]">
            {capsuleAction}
          </span>
          <span className="font-mono-num mt-[1px] truncate text-[9.5px] font-semibold leading-tight text-[var(--muted)]">
            {capsuleSubtitle}
          </span>
          <div className="mt-1 h-[3.5px] w-full overflow-hidden rounded-full bg-[var(--line)]/55">
            <div
              className={`relative h-full overflow-hidden rounded-full transition-[width] duration-200 ${activeStageVisual.barClass}`}
              style={{width: `${Math.max(8, pct)}%`}}
            >
              <div className="morph-progress-sheen pointer-events-none absolute inset-0" />
            </div>
          </div>
        </div>

        {/* Right percentage & circular expand affordance */}
        <div className="relative z-10 flex shrink-0 items-center gap-1 pl-0.5">
          <span className="font-mono-num text-[13.5px] font-extrabold leading-none tracking-tight text-[var(--ink)]">
            %{pct}
          </span>
          <span className="flex h-[18px] w-[18px] items-center justify-center rounded-full border border-[var(--line)]/80 bg-[var(--inset)]/90 text-[var(--muted)]">
            <ChevronDown className="h-3 w-3" aria-hidden="true" />
          </span>
        </div>
      </button>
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

  const isDlJob = detectIsDownloadJob(jobTitle, jobStep);
  const activePipeKey = stageKindToPipelineKey(activeStageKind);
  const pipeOrder: PipelineStepKey[] = ['prep', 'transfer', 'analyze', 'merge'];
  const activePipeIdx = pipeOrder.indexOf(activePipeKey);

  const stageSteps: Array<{
    id: PipelineStepKey;
    label: string;
    Icon: React.ComponentType<{className?: string}>;
  }> = [
    {
      id: 'prep',
      label: lang === 'tr' ? 'Hazırlık' : 'Prep',
      Icon: StageIconPrepare,
    },
    {
      id: 'transfer',
      label: isDlJob ? (lang === 'tr' ? 'Aktarım' : 'Transfer') : lang === 'tr' ? 'İşleme' : 'Process',
      Icon: isDlJob ? StageIconDownload : StageIconProcess,
    },
    {
      id: 'analyze',
      label: lang === 'tr' ? 'Analiz' : 'Analyze',
      Icon: StageIconAnalyze,
    },
    {
      id: 'merge',
      label:
        activeStageKind === 'finalize'
          ? lang === 'tr'
            ? 'Sonlandır'
            : 'Finalize'
          : lang === 'tr'
            ? 'Birleştir'
            : 'Merge',
      Icon: activeStageKind === 'finalize' ? StageIconFinalize : StageIconMerge,
    },
  ];

  const pacePctPerSec =
    elapsedSec >= 2 && jobProgress > 0.02
      ? ((jobProgress * 100) / elapsedSec).toFixed(1)
      : null;

  const speedDisplay =
    telemetry.speedText ||
    (pacePctPerSec ? `%${pacePctPerSec}/${lang === 'tr' ? 'sn' : 's'}` : lang === 'tr' ? 'Ölçülüyor' : 'Measuring');

  const dataOrSegmentDisplay =
    telemetry.segDone !== null && telemetry.segTotal !== null
      ? `${telemetry.segDone}/${telemetry.segTotal}${telemetry.bytesSummary ? ` · ${telemetry.bytesSummary}` : ''}`
      : telemetry.bytesSummary
        ? telemetry.bytesSummary
        : formatDurationShort(stageElapsedSec, lang);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={jobTitle}
      onClick={() => setExpanded(false)}
      className="fixed inset-0 z-[98] flex items-start justify-center bg-black/68 px-3 pt-[calc(var(--morph-safe-top)+0.75rem)] backdrop-blur-sm sm:pt-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[86dvh] w-full max-w-sm overflow-y-auto rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 text-[var(--ink)] shadow-2xl"
      >
        <div className="flex items-start gap-3">
          <div
            className={`relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border ${activeStageVisual.softClass}`}
          >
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
                className={`${activeStageVisual.textClass} transition-[stroke-dashoffset] duration-200`}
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
                  className="text-[var(--ink)] opacity-85"
                />
              </g>
            </svg>
            <span
              ref={modalIconRef}
              aria-hidden="true"
              style={{willChange: 'transform'}}
              className={`pointer-events-none absolute inset-0 flex items-center justify-center ${activeStageVisual.textClass} ${
                activeStageVisual.pulseIcon ? 'animate-pulse' : ''
              }`}
            >
              <ActiveStageIcon className="h-4.5 w-4.5" />
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex min-w-0 items-center gap-1.5">
                <ActiveStageIcon className={`h-3.5 w-3.5 shrink-0 ${activeStageVisual.textClass}`} />
                <p className={`truncate text-[11px] font-extrabold uppercase tracking-wider ${activeStageVisual.textClass}`}>
                  {activeStageVisual.label}
                </p>
              </div>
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
                  className="flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2.5 text-[10.5px] font-bold text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)]"
                >
                  <Layers className="h-3 w-3 text-[var(--accent-text)]" />
                  <span>{detailLevelLabel}</span>
                </button>
              )}
            </div>
            <h3 className="mt-0.5 truncate text-base font-extrabold leading-tight">{jobTitle}</h3>
            {effectiveDetailLevel !== 'standard' && (
              <p className="mt-1 truncate text-xs leading-snug text-[var(--muted)]">
                {effectiveDetailLevel === 'technical'
                  ? `[${getStageCodeTag(activeStageKind, jobStep)}] · ${activeStageVisual.label} (${activePipeIdx + 1}/${stageSteps.length})`
                  : lang === 'tr'
                    ? `Aşama ${activePipeIdx + 1}/${stageSteps.length} · ${activeStageVisual.label}`
                    : `Stage ${activePipeIdx + 1}/${stageSteps.length} · ${activeStageVisual.label}`}
              </p>
            )}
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
            {effectiveDetailLevel !== 'standard' && elapsedSec >= 1 && (
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[var(--muted)]">
                <Clock className="h-3.5 w-3.5 shrink-0" />
                {formatDurationShort(elapsedSec, lang)}
              </span>
            )}
            {effectiveDetailLevel !== 'standard' && etaSec !== null && (
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[var(--muted)]">
                <Hourglass className="h-3.5 w-3.5 shrink-0" />
                {formatDurationShort(etaSec, lang)}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setExpanded(false);
            }}
            aria-label={lang === 'tr' ? 'Yüzen kapsüle küçült' : 'Collapse to floating capsule'}
            title={lang === 'tr' ? 'Yüzen kapsüle küçült' : 'Collapse to floating capsule'}
            className="flex h-[36px] shrink-0 items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-[11px] font-bold text-[var(--accent-text)] transition-colors hover:border-[var(--accent)] active:scale-95"
          >
            <Minimize2 className="h-3.5 w-3.5" />
            <span>{lang === 'tr' ? 'Küçült' : 'Minimize'}</span>
          </button>
        </div>

        {(effectiveDetailLevel === 'detailed' || effectiveDetailLevel === 'technical') && (
          <div className="mt-3 space-y-2.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
            {/* Connected 4-Node Horizontal Stepper (opaque node masks + multi-stop gradient rail) */}
            <div className="relative px-1 pt-0.5">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-[12.5%] right-[12.5%] top-[16px] h-[2.5px] overflow-hidden rounded-full bg-[var(--line)]/65"
              >
                <div
                  className="h-full rounded-full transition-[width] duration-300"
                  style={{
                    width: `${Math.min(100, Math.max(0, (activePipeIdx / Math.max(1, stageSteps.length - 1)) * 100))}%`,
                    background: `linear-gradient(90deg, #10b981 0%, #22d3ee 55%, ${activeStageVisual.accentHex} 100%)`,
                    boxShadow: `0 0 8px ${activeStageVisual.accentHex}66`,
                  }}
                />
              </div>
              <div className="relative z-10 grid grid-cols-4 gap-1">
                {stageSteps.map((st, idx) => {
                  const done = idx < activePipeIdx;
                  const active = idx === activePipeIdx;
                  const stagePct = done ? 100 : active ? activeStagePct : 0;
                  const doneDur = trState.completedDurations[st.id];
                  const StepIcon = st.Icon;
                  return (
                    <div key={st.id} className="flex flex-col items-center text-center">
                      {/* Solid surface mask prevents connector rail from bleeding through icons */}
                      <span className="relative flex h-[32px] w-[32px] items-center justify-center rounded-full bg-[var(--surface)] ring-[3px] ring-[var(--inset)]">
                        <span
                          className={`flex h-full w-full items-center justify-center rounded-full border-2 transition-all ${
                            active
                              ? `${activeStageVisual.softClass} ${activeStageVisual.nodeHalo} scale-105`
                              : done
                                ? 'border-emerald-400/80 bg-emerald-500/20 text-emerald-400'
                                : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
                          }`}
                        >
                          {done ? (
                            <Check className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <StepIcon
                              className={`h-3.5 w-3.5 shrink-0 ${
                                active && activeStageVisual.pulseIcon ? 'animate-pulse' : ''
                              }`}
                            />
                          )}
                        </span>
                      </span>
                      <span
                        className={`mt-1.5 break-normal text-[10px] font-bold leading-tight ${
                          active
                            ? activeStageVisual.textClass
                            : done
                              ? 'text-emerald-400'
                              : 'text-[var(--muted)]'
                        }`}
                      >
                        {st.label}
                      </span>
                      <span className="font-mono-num mt-0.5 text-[9.5px] font-bold leading-none text-[var(--muted)]">
                        {done
                          ? doneDur !== undefined
                            ? formatDurationShort(doneDur, lang)
                            : '%100'
                          : active
                            ? `%${stagePct}`
                            : '—'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Active Sub-Stage Independent Progress Bar */}
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)]/85 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <ActiveStageIcon
                    className={`h-3.5 w-3.5 shrink-0 ${activeStageVisual.textClass} ${
                      activeStageVisual.pulseIcon ? 'animate-pulse' : ''
                    }`}
                  />
                  <span className="truncate text-[11px] font-bold text-[var(--ink)]">
                    {lang === 'tr' ? `${activeStageVisual.label} İlerlemesi` : `${activeStageVisual.label} Progress`}
                  </span>
                </div>
                <span className={`font-mono-num shrink-0 text-[11.5px] font-extrabold ${activeStageVisual.textClass}`}>
                  %{activeStagePct}
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[var(--inset)]">
                <div
                  className={`relative h-full overflow-hidden rounded-full transition-[width] duration-200 ${activeStageVisual.barClass}`}
                  style={{width: `${Math.max(4, activeStagePct)}%`}}
                >
                  <div className="morph-progress-sheen pointer-events-none absolute inset-0" />
                </div>
              </div>
              <p className="mt-1.5 truncate text-[10.5px] leading-snug text-[var(--muted)]">
                {jobStep || capsuleAction}
              </p>
            </div>

            {/* 2x2 Real Telemetry Readout */}
            <div className="grid grid-cols-2 gap-1.5">
              <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)]/65 px-2.5 py-2">
                <div className="flex items-center gap-1 text-[9.5px] font-semibold text-[var(--muted)]">
                  <Gauge className="h-3 w-3 shrink-0 text-[var(--accent-text)]" />
                  <span>{lang === 'tr' ? 'Hız / Tempo' : 'Speed / Pace'}</span>
                </div>
                <p className="font-mono-num mt-0.5 truncate text-[11px] font-bold text-[var(--ink)]">
                  {speedDisplay}
                </p>
              </div>

              <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)]/65 px-2.5 py-2">
                <div className="flex items-center gap-1 text-[9.5px] font-semibold text-[var(--muted)]">
                  <Activity className="h-3 w-3 shrink-0 text-[var(--accent-text)]" />
                  <span>
                    {telemetry.segTotal !== null
                      ? lang === 'tr'
                        ? 'Parça / Veri'
                        : 'Segments'
                      : telemetry.bytesSummary
                        ? lang === 'tr'
                          ? 'Aktarılan'
                          : 'Transferred'
                        : lang === 'tr'
                          ? 'Aktif Aşama'
                          : 'Active Stage'}
                  </span>
                </div>
                <p className="font-mono-num mt-0.5 truncate text-[11px] font-bold text-[var(--ink)]">
                  {dataOrSegmentDisplay}
                </p>
              </div>

              <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)]/65 px-2.5 py-2">
                <div className="flex items-center gap-1 text-[9.5px] font-semibold text-[var(--muted)]">
                  <Clock className="h-3 w-3 shrink-0 text-[var(--accent-text)]" />
                  <span>{lang === 'tr' ? 'Toplam Geçen' : 'Total Elapsed'}</span>
                </div>
                <p className="font-mono-num mt-0.5 truncate text-[11px] font-bold text-[var(--ink)]">
                  {formatDurationShort(elapsedSec, lang)}
                </p>
              </div>

              <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)]/65 px-2.5 py-2">
                <div className="flex items-center gap-1 text-[9.5px] font-semibold text-[var(--muted)]">
                  <Hourglass className="h-3 w-3 shrink-0 text-[var(--accent-text)]" />
                  <span>{lang === 'tr' ? 'Kalan Süre' : 'Remaining'}</span>
                </div>
                <p className="font-mono-num mt-0.5 truncate text-[11px] font-bold text-[var(--ink)]">
                  {etaSec !== null
                    ? formatDurationShort(etaSec, lang)
                    : isRateLimitedStep
                      ? lang === 'tr'
                        ? 'Hız dengeleniyor…'
                        : 'Balancing rate…'
                      : isPostTransferStage
                        ? lang === 'tr'
                          ? 'Hesaplanıyor…'
                          : 'Calculating…'
                        : lang === 'tr'
                          ? 'Ölçülüyor…'
                          : 'Measuring…'}
                </p>
              </div>
            </div>

            {/* Technical / Code-Level Inspector (Tier 3: Teknik — 070420 Admin-only unlock) */}
            {effectiveDetailLevel === 'technical' && (() => {
              const stageCode = getStageCodeTag(activeStageKind, jobStep);
              const stageDeltaPct = Math.max(0, (jobProgress - trState.stageStartPct) * 100);
              const stageRate = stageDeltaPct / Math.max(0.5, stageElapsedSec);
              const cpuCores =
                typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
                  ? navigator.hardwareConcurrency
                  : 0;
              const runtimeLabel = isNativeApp()
                ? `Android${cpuCores > 0 ? ` · ${cpuCores}C` : ''}`
                : `Web/PWA${cpuCores > 0 ? ` · ${cpuCores}C` : ''}`;
              return (
                <div className="space-y-2 rounded-xl border border-[var(--line)] bg-[var(--surface)]/95 p-2.5 font-mono text-[10px]">
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--line)]/75 pb-1.5">
                    <span className="inline-flex min-w-0 items-center gap-1.5 whitespace-nowrap text-[10.5px] font-extrabold uppercase tracking-wider text-[var(--accent-text)]">
                      <Terminal className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        {lang === 'tr' ? 'TEKNİK TELEMETRİ' : 'ENGINE TRACE'}
                      </span>
                    </span>
                    <span className="font-mono-num shrink-0 whitespace-nowrap rounded-md border border-[var(--line)] bg-[var(--inset)] px-2 py-0.5 text-[9.5px] font-bold text-[var(--muted)]">
                      {runtimeLabel}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="rounded-lg border border-[var(--line)]/75 bg-[var(--inset)]/80 px-2.5 py-1.5">
                      <span className="block text-[8.5px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                        STAGE_CODE
                      </span>
                      <span className={`font-mono-num mt-0.5 block truncate text-[10.5px] font-bold ${activeStageVisual.textClass}`}>
                        {stageCode}
                      </span>
                    </div>
                    <div className="rounded-lg border border-[var(--line)]/75 bg-[var(--inset)]/80 px-2.5 py-1.5">
                      <span className="block text-[8.5px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                        RAW_RATIO
                      </span>
                      <span className="font-mono-num mt-0.5 block truncate text-[10.5px] font-bold text-[var(--ink)]">
                        {jobProgress.toFixed(4)} · %{pct}
                      </span>
                    </div>
                    <div className="rounded-lg border border-[var(--line)]/75 bg-[var(--inset)]/80 px-2.5 py-1.5">
                      <span className="block text-[8.5px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                        STAGE_DELTA
                      </span>
                      <span className="font-mono-num mt-0.5 block truncate text-[10.5px] font-bold text-[var(--ink)]">
                        +{stageDeltaPct.toFixed(1)}% / {stageElapsedSec.toFixed(1)}s
                      </span>
                    </div>
                    <div className="rounded-lg border border-[var(--line)]/75 bg-[var(--inset)]/80 px-2.5 py-1.5">
                      <span className="block text-[8.5px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                        VELOCITY
                      </span>
                      <span className="font-mono-num mt-0.5 block truncate text-[10.5px] font-bold text-[var(--ink)]">
                        {stageRate.toFixed(2)}%/s
                      </span>
                    </div>
                  </div>

                  {traceLogsRef.current.length > 0 && (
                    <div className="space-y-1 border-t border-[var(--line)]/75 pt-1.5">
                      <div className="flex items-center justify-between text-[8.5px] font-bold uppercase tracking-wider text-[var(--muted)]">
                        <span>{lang === 'tr' ? 'ADIM İZİ' : 'STEP TRACE'}</span>
                        <span className="font-mono-num opacity-75">
                          {traceLogsRef.current.length} {lang === 'tr' ? 'AŞAMA' : 'STEPS'}
                        </span>
                      </div>
                      <div className="divide-y divide-[var(--line)]/45 rounded-lg border border-[var(--line)]/65 bg-[var(--inset)]/65">
                        {traceLogsRef.current.map((entry, idx) => {
                          const isLatest = idx === traceLogsRef.current.length - 1;
                          return (
                            <div
                              key={`${entry.phaseKey}-${idx}`}
                              className={`grid grid-cols-[40px_44px_minmax(0,1fr)_32px] items-center gap-1.5 px-2 py-1 ${
                                isLatest ? 'text-[var(--ink)]' : 'text-[var(--muted)]'
                              }`}
                            >
                              <span className="font-mono-num whitespace-nowrap text-[9px] text-[var(--accent-text)]">
                                +{entry.tsSec.toFixed(1)}s
                              </span>
                              <span className="whitespace-nowrap text-[9px] font-bold text-amber-500">
                                [{entry.tag}]
                              </span>
                              <span className="truncate text-[9.5px]">
                                {entry.msg}
                              </span>
                              <span className="font-mono-num text-right text-[9px] font-bold opacity-85">
                                %{entry.pct}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        )}

        {/* Unmistakable bottom action bar: Minimize to capsule + Stop / Cancel */}
        <div className="mt-3 flex items-center gap-2 border-t border-[var(--line)]/65 pt-3">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setExpanded(false);
            }}
            className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)] active:scale-95"
          >
            <Minimize2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
            <span>{lang === 'tr' ? 'Kapsüle Küçült' : 'Minimize'}</span>
          </button>
          {job.canCancel !== false && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCancel();
              }}
              className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-2xl border border-rose-500/45 bg-rose-500/14 px-3 text-xs font-extrabold text-rose-300 transition-colors hover:border-rose-400 hover:bg-rose-500/24 active:scale-95"
            >
              <Square className="h-3 w-3 shrink-0 fill-current" />
              <span>
                {isDlJob
                  ? lang === 'tr'
                    ? 'İndirmeyi İptal Et'
                    : 'Stop Download'
                  : lang === 'tr'
                    ? 'İşlemi Durdur'
                    : 'Cancel Process'}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
