export type AdminErrorLevel = 'error' | 'warn';
export type AdminErrorSource =
  | 'ffmpeg'
  | 'video_studio'
  | 'native'
  | 'job'
  | 'downloader'
  | 'runtime';

export interface AdminErrorLogEntry {
  id: string;
  ts: string;
  level: AdminErrorLevel;
  source: AdminErrorSource;
  code: string;
  engine?: 'native' | 'wasm' | 'server' | 'browser';
  stage?: string;
  rc?: number;
  message: string;
  command?: string;
  logTail?: string[];
  stack?: string;
  context?: string;
}

export interface RecordAdminErrorInput {
  level?: AdminErrorLevel;
  source: AdminErrorSource;
  code: string;
  engine?: 'native' | 'wasm' | 'server' | 'browser';
  stage?: string;
  rc?: number;
  message: string;
  command?: string;
  logTail?: string[];
  stack?: string;
  context?: string;
}

const STORAGE_KEY = 'morph_admin_error_logs_v1';
const MAX_ENTRIES = 50;

const subscribers = new Set<() => void>();
let globalListenersInstalled = false;

export function redactAdminErrorText(raw: string): string {
  return String(raw || '')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer ***')
    .replace(/([?&](?:token|key|secret|password|pass|auth|sig|signature|cookie|sid)=)[^&\s]+/gi, '$1***')
    .replace(/(token|key|secret|password|auth|cookie)["']?\s*[:=]\s*["']?[^"'\s,}]+/gi, '$1: "***"');
}

function sanitizeCode(raw: string): string {
  const clean = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_:-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return clean || 'ERR_UNKNOWN';
}

function sanitizeCommand(cmd?: string): string | undefined {
  if (!cmd || !cmd.trim()) return undefined;
  return redactAdminErrorText(cmd.trim()).slice(0, 600);
}

function sanitizeLogTail(lines?: string[]): string[] | undefined {
  if (!Array.isArray(lines) || lines.length === 0) return undefined;
  const cleaned = lines
    .map((line) => redactAdminErrorText(String(line || '').trim()).slice(0, 280))
    .filter(Boolean)
    .slice(-24);
  return cleaned.length > 0 ? cleaned : undefined;
}

function sanitizeStack(stack?: string): string | undefined {
  if (!stack || !stack.trim()) return undefined;
  return redactAdminErrorText(stack.trim()).slice(0, 1000);
}

function readStoredLogs(): AdminErrorLogEntry[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is AdminErrorLogEntry =>
        Boolean(item && typeof item === 'object' && typeof item.code === 'string' && typeof item.message === 'string')
    );
  } catch {
    return [];
  }
}

function writeStoredLogs(entries: AdminErrorLogEntry[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  const bounded = entries.slice(0, MAX_ENTRIES);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(bounded));
  } catch {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(bounded.slice(0, Math.max(10, Math.floor(MAX_ENTRIES / 2)))));
    } catch {
      // Ignore quota exhaustion gracefully
    }
  }
}

function notifySubscribers(): void {
  subscribers.forEach((cb) => {
    try {
      cb();
    } catch {
      // Ignore subscriber errors
    }
  });
}

export function getAdminErrorLogs(): AdminErrorLogEntry[] {
  return readStoredLogs();
}

export function clearAdminErrorLogs(): void {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
      window.localStorage.removeItem('morph.logs');
    } catch {
      // Ignore storage error
    }
  }
  notifySubscribers();
}

export function subscribeAdminErrorLogs(cb: () => void): () => void {
  subscribers.add(cb);
  if (typeof window !== 'undefined') {
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === STORAGE_KEY || ev.key === null) {
        cb();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      subscribers.delete(cb);
      window.removeEventListener('storage', onStorage);
    };
  }
  return () => {
    subscribers.delete(cb);
  };
}

export function recordAdminError(input: RecordAdminErrorInput): AdminErrorLogEntry {
  const entry: AdminErrorLogEntry = {
    id: `err_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    ts: new Date().toISOString(),
    level: input.level === 'warn' ? 'warn' : 'error',
    source: input.source,
    code: sanitizeCode(input.code),
    ...(input.engine ? {engine: input.engine} : {}),
    ...(input.stage ? {stage: redactAdminErrorText(input.stage).slice(0, 120)} : {}),
    ...(typeof input.rc === 'number' && Number.isFinite(input.rc) ? {rc: input.rc} : {}),
    message: redactAdminErrorText(input.message || 'Unknown error').slice(0, 500),
    ...(sanitizeCommand(input.command) ? {command: sanitizeCommand(input.command)} : {}),
    ...(sanitizeLogTail(input.logTail) ? {logTail: sanitizeLogTail(input.logTail)} : {}),
    ...(sanitizeStack(input.stack) ? {stack: sanitizeStack(input.stack)} : {}),
    ...(input.context ? {context: redactAdminErrorText(input.context).slice(0, 260)} : {}),
  };

  const existing = readStoredLogs();
  const next = [entry, ...existing].slice(0, MAX_ENTRIES);
  writeStoredLogs(next);
  notifySubscribers();
  return entry;
}

export function extractErrorDiagnostics(err: unknown): {
  code: string;
  rc?: number;
  engine?: 'native' | 'wasm' | 'server' | 'browser';
  stage?: string;
  command?: string;
  logTail?: string[];
  stack?: string;
  message: string;
} {
  if (err && typeof err === 'object') {
    const obj = err as Record<string, unknown>;
    const rawMsg =
      typeof obj.message === 'string' && obj.message.trim()
        ? obj.message
        : err instanceof Error
          ? err.message
          : String(err);
    const rawCode = typeof obj.code === 'string' && obj.code.trim() ? sanitizeCode(obj.code) : '';
    const rc = typeof obj.rc === 'number' && Number.isFinite(obj.rc) ? obj.rc : undefined;
    const engine =
      obj.engine === 'native' || obj.engine === 'wasm' || obj.engine === 'server' || obj.engine === 'browser'
        ? obj.engine
        : undefined;
    const stage = typeof obj.stage === 'string' && obj.stage.trim() ? obj.stage : undefined;
    const command = typeof obj.command === 'string' && obj.command.trim() ? obj.command : undefined;
    const logTail = Array.isArray(obj.logTail)
      ? obj.logTail.filter((x): x is string => typeof x === 'string')
      : undefined;
    const stack = typeof obj.stack === 'string' ? obj.stack : undefined;

    let derivedCode = rawCode;
    if (!derivedCode) {
      if (
        /cannot link executable|dlopen failed|cannot locate symbol|library\s+["']?[^"'\s]+\.so(?:\.\d+)*["']?\s+not found|libexpat\.so/i.test(
          rawMsg
        )
      ) {
        derivedCode = 'FFMPEG_NATIVE_LINK_ERR';
      } else if (/zaman aşımına|timed out/i.test(rawMsg)) derivedCode = 'FFMPEG_TIMEOUT';
      else if (/out of memory|bellek sınır/i.test(rawMsg)) derivedCode = 'FFMPEG_OOM';
      else if (/boş \(0 bayt\)|empty output/i.test(rawMsg)) derivedCode = 'FFMPEG_EMPTY_OUTPUT';
      else if (typeof rc === 'number') derivedCode = `ERR_RC_${rc}`;
      else if (typeof obj.name === 'string' && obj.name && obj.name !== 'Error') derivedCode = sanitizeCode(obj.name);
      else derivedCode = 'ERR_PROCESS';
    }
    return {code: derivedCode, rc, engine, stage, command, logTail, stack, message: rawMsg};
  }
  const msg = typeof err === 'string' && err.trim() ? err : 'Unknown error';
  return {
    code: /cannot link executable|dlopen failed|libexpat\.so/i.test(msg)
      ? 'FFMPEG_NATIVE_LINK_ERR'
      : /zaman aşımına|timed out/i.test(msg)
        ? 'FFMPEG_TIMEOUT'
        : 'ERR_PROCESS',
    message: msg,
  };
}

export function formatAdminErrorEntryText(entry: AdminErrorLogEntry): string {
  const parts: string[] = [
    `[${entry.ts}] [${entry.level.toUpperCase()}] [${entry.code}] source=${entry.source}`,
  ];
  const meta: string[] = [];
  if (entry.engine) meta.push(`engine=${entry.engine}`);
  if (entry.stage) meta.push(`stage=${entry.stage}`);
  if (typeof entry.rc === 'number') meta.push(`rc=${entry.rc}`);
  if (meta.length > 0) parts.push(`Meta: ${meta.join(' · ')}`);
  parts.push(`Message: ${entry.message}`);
  if (entry.context) parts.push(`Context: ${entry.context}`);
  if (entry.command) parts.push(`Command: ${entry.command}`);
  if (entry.logTail && entry.logTail.length > 0) {
    parts.push(`Log Tail:\n  ${entry.logTail.join('\n  ')}`);
  }
  if (entry.stack) parts.push(`Stack:\n${entry.stack}`);
  return parts.join('\n');
}

export function formatAdminErrorLogsReport(entries?: AdminErrorLogEntry[]): string {
  const list = entries ?? getAdminErrorLogs();
  if (list.length === 0) return 'Morph Admin Error Log: 0 entries';
  return list.map((entry) => formatAdminErrorEntryText(entry)).join('\n----------------------------------------\n');
}

export function buildAdminErrorLogsFilename(ext: 'txt' | 'json', now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
  ].join('-');
  return `morph-logs-${stamp}.${ext}`;
}

export function formatAdminErrorLogsJson(entries?: AdminErrorLogEntry[]): string {
  const list = entries ?? getAdminErrorLogs();
  return JSON.stringify(
    {
      app: 'MorphMobile',
      exportedAt: new Date().toISOString(),
      count: list.length,
      entries: list,
    },
    null,
    2
  );
}

function triggerWebTextDownload(content: string, filename: string, mimeType: string): boolean {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof Blob === 'undefined') {
    return false;
  }
  try {
    const blob = new Blob([content], {type: mimeType});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore revoke failure
      }
    }, 1500);
    return true;
  } catch {
    return false;
  }
}

export async function downloadAdminErrorLogsFile(
  format: 'txt' | 'json',
  entries?: AdminErrorLogEntry[]
): Promise<{ok: boolean; filename: string; method: 'native_save' | 'web_download' | 'failed'}> {
  const list = entries ?? getAdminErrorLogs();
  const filename = buildAdminErrorLogsFilename(format);
  const content = format === 'json' ? formatAdminErrorLogsJson(list) : formatAdminErrorLogsReport(list);
  const mimeType = format === 'json' ? 'application/json;charset=utf-8' : 'text/plain;charset=utf-8';

  try {
    const {Capacitor} = await import('@capacitor/core');
    if (Capacitor.isNativePlatform()) {
      const {saveOrDownloadBlob} = await import('./nativeBridge');
      const blob = new Blob([content], {type: mimeType});
      await saveOrDownloadBlob(blob, filename);
      return {ok: true, filename, method: 'native_save'};
    }
  } catch {
    // Fall through to web download
  }

  const ok = triggerWebTextDownload(content, filename, mimeType);
  return {ok, filename, method: ok ? 'web_download' : 'failed'};
}

export async function shareAdminErrorLogsFile(
  format: 'txt' | 'json' = 'txt',
  entries?: AdminErrorLogEntry[]
): Promise<{ok: boolean; filename: string; method: 'capacitor_share' | 'web_share' | 'download' | 'cancelled' | 'failed'}> {
  const list = entries ?? getAdminErrorLogs();
  const filename = buildAdminErrorLogsFilename(format);
  const content = format === 'json' ? formatAdminErrorLogsJson(list) : formatAdminErrorLogsReport(list);
  const mimeType = format === 'json' ? 'application/json;charset=utf-8' : 'text/plain;charset=utf-8';

  try {
    const {Capacitor} = await import('@capacitor/core');
    if (Capacitor.isNativePlatform()) {
      const [{Filesystem, Directory, Encoding}, {Share}] = await Promise.all([
        import('@capacitor/filesystem'),
        import('@capacitor/share'),
      ]);
      await Filesystem.writeFile({
        path: filename,
        data: content,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
      });
      const uriRes = await Filesystem.getUri({
        path: filename,
        directory: Directory.Cache,
      });
      await Share.share({
        title: 'Morph Hata Kayıtları',
        text: `Morph Hata Kayıtları (${list.length})`,
        url: uriRes.uri,
        files: [uriRes.uri],
        dialogTitle: 'Hata Kayıtlarını Paylaş',
      });
      return {ok: true, filename, method: 'capacitor_share'};
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err ?? '');
    if (/cancel|abort/i.test(msg)) {
      return {ok: false, filename, method: 'cancelled'};
    }
    // Fall through to web share / download
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof File !== 'undefined') {
    try {
      const file = new File([content], filename, {type: mimeType});
      if (!navigator.canShare || navigator.canShare({files: [file]})) {
        await navigator.share({
          title: 'Morph Hata Kayıtları',
          text: `Morph Hata Kayıtları (${list.length})`,
          files: [file],
        });
        return {ok: true, filename, method: 'web_share'};
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err ?? '');
      if (/cancel|abort/i.test(msg)) {
        return {ok: false, filename, method: 'cancelled'};
      }
    }
  }

  const dl = await downloadAdminErrorLogsFile(format, list);
  return {ok: dl.ok, filename: dl.filename, method: dl.ok ? 'download' : 'failed'};
}

export function installGlobalAdminErrorListeners(): void {
  if (globalListenersInstalled || typeof window === 'undefined') return;
  globalListenersInstalled = true;

  window.addEventListener('error', (event: ErrorEvent) => {
    const diag = extractErrorDiagnostics(event.error || event.message);
    const loc = event.filename
      ? `${event.filename.split('/').pop() || event.filename}:${event.lineno || 0}:${event.colno || 0}`
      : undefined;
    recordAdminError({
      level: 'error',
      source: 'runtime',
      code: diag.code === 'ERR_PROCESS' ? 'WINDOW_ERROR' : diag.code,
      engine: diag.engine ?? 'browser',
      stage: diag.stage,
      rc: diag.rc,
      message: event.message || diag.message || 'Unhandled window error',
      command: diag.command,
      logTail: diag.logTail,
      stack: diag.stack,
      context: loc,
    });
  });

  window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    const msg = reason instanceof Error ? reason.message : String(reason || '');
    if (msg === 'Cancelled') return;
    const diag = extractErrorDiagnostics(reason);
    recordAdminError({
      level: 'error',
      source: 'runtime',
      code: diag.code === 'ERR_PROCESS' ? 'UNHANDLED_REJECTION' : diag.code,
      engine: diag.engine ?? 'browser',
      stage: diag.stage,
      rc: diag.rc,
      message: diag.message || 'Unhandled promise rejection',
      command: diag.command,
      logTail: diag.logTail,
      stack: diag.stack,
    });
  });
}
