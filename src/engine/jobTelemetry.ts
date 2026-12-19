import {formatBytes} from '../data/models';
import type {JobTelemetryMeta} from '../data/models';
import {redactAdminErrorText} from './adminErrorLog';

export const JOB_TELEMETRY_KEY = 'morph_job_telemetry_last_v1';
export const MAX_JOB_TRACE_ENTRIES = 40;

export interface JobTraceEntry {
  phaseKey: string;
  tsSec: number;
  tag: string;
  code: string;
  pct: number;
  msg: string;
}

export type JobTraceStatus = 'running' | 'done' | 'failed' | 'cancelled';

export interface JobTraceSnapshot {
  id: string;
  startedAt: number;
  endedAt?: number;
  status: JobTraceStatus;
  title: string;
  reportCode?: string;
  error?: string;
  meta?: JobTelemetryMeta;
  trace: JobTraceEntry[];
}

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Ignore storage access restriction
  }
  return null;
}

function sanitizeTraceEntry(raw: unknown): JobTraceEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.phaseKey !== 'string' || typeof obj.code !== 'string' || typeof obj.msg !== 'string') {
    return null;
  }
  const tsSec = typeof obj.tsSec === 'number' && Number.isFinite(obj.tsSec) ? Math.max(0, obj.tsSec) : 0;
  const pct =
    typeof obj.pct === 'number' && Number.isFinite(obj.pct) ? Math.min(100, Math.max(0, Math.round(obj.pct))) : 0;
  const tag = typeof obj.tag === 'string' && obj.tag.trim() ? obj.tag.trim() : obj.code;
  return {
    phaseKey: obj.phaseKey,
    tsSec,
    tag,
    code: obj.code,
    pct,
    msg: obj.msg,
  };
}

export function appendJobTrace(prev: JobTraceEntry[], entry: JobTraceEntry): JobTraceEntry[] {
  const lastIdx = prev.length - 1;
  if (lastIdx >= 0 && prev[lastIdx].phaseKey === entry.phaseKey) {
    return [...prev.slice(0, lastIdx), entry];
  }
  return [...prev, entry].slice(-MAX_JOB_TRACE_ENTRIES);
}

export function loadLastJobTelemetry(): JobTraceSnapshot | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(JOB_TELEMETRY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.id !== 'string' ||
      !parsed.id.trim() ||
      typeof parsed.startedAt !== 'number' ||
      !Number.isFinite(parsed.startedAt) ||
      typeof parsed.title !== 'string' ||
      (parsed.status !== 'running' &&
        parsed.status !== 'done' &&
        parsed.status !== 'failed' &&
        parsed.status !== 'cancelled') ||
      !Array.isArray(parsed.trace)
    ) {
      return null;
    }
    const cleanTrace = parsed.trace
      .map(sanitizeTraceEntry)
      .filter((entry): entry is JobTraceEntry => entry !== null)
      .slice(-MAX_JOB_TRACE_ENTRIES);

    return {
      id: parsed.id,
      startedAt: parsed.startedAt,
      ...(typeof parsed.endedAt === 'number' && Number.isFinite(parsed.endedAt) ? {endedAt: parsed.endedAt} : {}),
      status: parsed.status,
      title: parsed.title,
      ...(typeof parsed.reportCode === 'string' && parsed.reportCode.trim()
        ? {reportCode: parsed.reportCode.trim()}
        : {}),
      ...(typeof parsed.error === 'string' && parsed.error.trim() ? {error: parsed.error.trim()} : {}),
      ...(parsed.meta && typeof parsed.meta === 'object' ? {meta: parsed.meta as JobTelemetryMeta} : {}),
      trace: cleanTrace,
    };
  } catch {
    return null;
  }
}

export function saveLastJobTelemetry(snapshot: JobTraceSnapshot): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    const bounded: JobTraceSnapshot = {
      ...snapshot,
      trace: Array.isArray(snapshot.trace) ? snapshot.trace.slice(-MAX_JOB_TRACE_ENTRIES) : [],
    };
    storage.setItem(JOB_TELEMETRY_KEY, JSON.stringify(bounded));
  } catch {
    // Ignore storage quota / security failures gracefully
  }
}

export function clearLastJobTelemetry(): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(JOB_TELEMETRY_KEY);
  } catch {
    // Ignore storage failures
  }
}

function formatReportSpeed(bps?: number): string {
  if (typeof bps !== 'number' || !Number.isFinite(bps) || bps <= 0) return '';
  if (bps >= 1024 * 1024) return `${(bps / (1024 * 1024)).toFixed(1)} MB/s`;
  if (bps >= 1024) return `${Math.round(bps / 1024)} KB/s`;
  return `${Math.round(bps)} B/s`;
}

function redactTelemetryPaths(text: string): string {
  return text.replace(/(?:\/storage\/emulated\/0|\/data\/data|\/sdcard)(?:\/[^\s"'`,;)\]]*)?/gi, '<path>');
}

export function formatJobTelemetryReport(snapshot: JobTraceSnapshot): string {
  const meta = snapshot.meta;
  const trace = Array.isArray(snapshot.trace) ? snapshot.trace.slice(-MAX_JOB_TRACE_ENTRIES) : [];
  const endTs =
    typeof snapshot.endedAt === 'number' && Number.isFinite(snapshot.endedAt)
      ? snapshot.endedAt
      : snapshot.startedAt;
  const elapsedMs = Math.max(0, Math.round(endTs - snapshot.startedAt));
  const isoDate = new Date(endTs || snapshot.startedAt || Date.now()).toISOString();

  const reportCode = snapshot.reportCode?.trim() || meta?.reportCode?.trim() || '-';

  const selectedEngine = meta?.selectedEngine?.trim() || '';
  const activeEngine = meta?.activeEngine?.trim() || '';
  const engineLine =
    selectedEngine && activeEngine && selectedEngine !== activeEngine
      ? `${selectedEngine} -> ${activeEngine}`
      : activeEngine || selectedEngine || '-';

  const lastTraceCode = trace.length > 0 ? trace[trace.length - 1].code : '';
  const phaseParts = [meta?.phase, lastTraceCode].filter((v): v is string => Boolean(v && String(v).trim()));
  const stageLine = phaseParts.length > 0 ? phaseParts.join(' / ') : '-';

  const httpParts: string[] = [];
  if (typeof meta?.httpStatus === 'number' && meta.httpStatus > 0) {
    httpParts.push(`HTTP ${meta.httpStatus}`);
  }
  if (typeof meta?.attempt === 'number' && meta.attempt > 0) {
    const maxAttempts =
      typeof meta.maxAttempts === 'number' && meta.maxAttempts >= meta.attempt ? meta.maxAttempts : meta.attempt;
    httpParts.push(`deneme ${meta.attempt}/${maxAttempts}`);
  }
  if (typeof meta?.retryAfterSec === 'number' && meta.retryAfterSec > 0) {
    httpParts.push(`bekleme ${Math.round(meta.retryAfterSec)}s`);
  }
  const httpLine = httpParts.length > 0 ? httpParts.join(' · ') : '-';

  const dataParts: string[] = [];
  if (typeof meta?.bytesLoaded === 'number' && meta.bytesLoaded > 0) {
    if (typeof meta.bytesTotal === 'number' && meta.bytesTotal > 0) {
      dataParts.push(`${formatBytes(meta.bytesLoaded)} / ${formatBytes(meta.bytesTotal)}`);
    } else {
      dataParts.push(formatBytes(meta.bytesLoaded));
    }
  } else if (typeof meta?.bytesTotal === 'number' && meta.bytesTotal > 0) {
    dataParts.push(`0 B / ${formatBytes(meta.bytesTotal)}`);
  }
  const speedText = formatReportSpeed(meta?.speedBps);
  if (speedText) dataParts.push(speedText);
  const dataLine = dataParts.length > 0 ? dataParts.join(' · ') : '-';

  const slotParts: string[] = [];
  if (typeof meta?.concurrency === 'number' && meta.concurrency > 0) {
    slotParts.push(`${meta.concurrency}x`);
  }
  if (typeof meta?.segmentsTotal === 'number' && meta.segmentsTotal > 0) {
    const done = typeof meta.segmentsDone === 'number' && meta.segmentsDone >= 0 ? meta.segmentsDone : 0;
    slotParts.push(`${done}/${meta.segmentsTotal}`);
  }
  const slotLine = slotParts.length > 0 ? slotParts.join(' · ') : '-';

  const cpuCores =
    typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
      ? navigator.hardwareConcurrency
      : 0;
  const envParts: string[] = [];
  if (meta?.platform) envParts.push(meta.platform);
  if (cpuCores > 0) envParts.push(`${cpuCores}C`);
  const envLine = envParts.length > 0 ? envParts.join(' · ') : '-';

  const domainLine = meta?.sourceDomain?.trim() || '-';
  const errorLine = snapshot.error?.trim() || '-';

  const lines: string[] = [
    `=== MORPH TEKNİK İŞLEM İZİ (${snapshot.id}) ===`,
    `Başlık    : ${snapshot.title || '-'}`,
    `Durum     : ${snapshot.status.toUpperCase()} · ${elapsedMs} ms · ${isoDate}`,
    `Kod       : ${reportCode}`,
    `Motor     : ${engineLine}`,
    `Aşama     : ${stageLine}`,
    `HTTP      : ${httpLine}`,
    `Veri      : ${dataLine}`,
    `Parça     : ${slotLine}`,
    `Ortam     : ${envLine}`,
    `Kaynak    : ${domainLine}`,
    `Hata      : ${errorLine}`,
  ];

  if (trace.length > 0) {
    lines.push('İz        :');
    for (const entry of trace) {
      lines.push(`  +${entry.tsSec.toFixed(1)}s [${entry.code}] %${entry.pct}  ${entry.msg}`);
    }
  } else {
    lines.push('İz        : -');
  }
  lines.push('========================================');

  return redactTelemetryPaths(redactAdminErrorText(lines.join('\n')));
}
