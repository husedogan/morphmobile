import {Capacitor} from '@capacitor/core';
import {Directory, Filesystem} from '@capacitor/filesystem';
import {Share} from '@capacitor/share';
import type {ExportItem} from '../data/models';

export type AppPermissionState = 'granted' | 'prompt' | 'denied' | 'ready';

export interface AppPermissionsSummary {
  storage: AppPermissionState;
  media: AppPermissionState;
  notifications: AppPermissionState;
  clipboard: AppPermissionState;
}

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function normalizeCapPerm(state: string | undefined): AppPermissionState {
  if (state === 'granted') return 'granted';
  if (state === 'denied') return 'denied';
  return 'prompt';
}

export async function ensureStoragePermission(interactive = true): Promise<AppPermissionState> {
  if (isNativeApp()) {
    try {
      const current = await Filesystem.checkPermissions();
      if (current.publicStorage === 'granted') {
        return 'granted';
      }
      if (!interactive) {
        return normalizeCapPerm(current.publicStorage);
      }
      const requested = await Filesystem.requestPermissions();
      return normalizeCapPerm(requested.publicStorage);
    } catch {
      return 'ready';
    }
  }

  if (typeof navigator !== 'undefined' && navigator.storage) {
    try {
      const persisted = await navigator.storage.persisted?.();
      if (persisted) return 'granted';
      if (interactive && navigator.storage.persist) {
        const ok = await navigator.storage.persist();
        return ok ? 'granted' : 'ready';
      }
      return 'ready';
    } catch {
      return 'ready';
    }
  }

  return 'ready';
}

export async function checkAppPermissions(): Promise<AppPermissionsSummary> {
  let storage: AppPermissionState = 'ready';
  if (isNativeApp()) {
    try {
      const st = await Filesystem.checkPermissions();
      storage = normalizeCapPerm(st.publicStorage);
    } catch {
      storage = 'ready';
    }
  } else if (typeof navigator !== 'undefined' && navigator.storage?.persisted) {
    try {
      storage = (await navigator.storage.persisted()) ? 'granted' : 'ready';
    } catch {
      storage = 'ready';
    }
  }

  const media: AppPermissionState = storage === 'granted' ? 'granted' : 'ready';

  let notifications: AppPermissionState = 'ready';
  if (typeof Notification !== 'undefined') {
    if (Notification.permission === 'granted') notifications = 'granted';
    else if (Notification.permission === 'denied') notifications = 'denied';
    else notifications = 'prompt';
  }

  let clipboard: AppPermissionState = 'prompt';
  if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
    try {
      const res = await navigator.permissions.query({
        name: 'clipboard-read' as PermissionName,
      });
      if (res.state === 'granted') clipboard = 'granted';
      else if (res.state === 'denied') clipboard = 'denied';
      else clipboard = 'prompt';
    } catch {
      clipboard = 'ready';
    }
  } else {
    clipboard = 'ready';
  }

  return {storage, media, notifications, clipboard};
}

export async function requestAllAppPermissions(): Promise<AppPermissionsSummary> {
  await ensureStoragePermission(true);

  if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
    try {
      await Notification.requestPermission();
    } catch {
      // Ignore browser/webview blocks
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
    try {
      // Triggers clipboard permission prompt if currently in 'prompt' state under user gesture
      const cur = await checkAppPermissions();
      if (cur.clipboard === 'prompt') {
        await navigator.clipboard.readText();
      }
    } catch {
      // User dismissed or browser requires explicit paste action
    }
  }

  return checkAppPermissions();
}

export async function acquireJobWakeLock(): Promise<(() => void) | null> {
  if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) {
    return null;
  }
  try {
    const sentinel = await (
      navigator as Navigator & {
        wakeLock?: {request: (type: 'screen') => Promise<{release: () => Promise<void>}>};
      }
    ).wakeLock?.request('screen');
    if (!sentinel) return null;
    return () => {
      sentinel.release().catch(() => {});
    };
  } catch {
    return null;
  }
}

export function notifyJobCompleted(title: string, body: string): void {
  if (typeof document === 'undefined' || document.visibilityState === 'visible') {
    return;
  }
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      new Notification(title, {
        body,
        icon: '/pwa-192x192.png',
      });
    } catch {
      // Ignore if WebView requires ServiceWorker registration
    }
  }
}

function sanitizeFileName(name: string): string {
  return name.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim() || `morph-${Date.now()}`;
}

// ~2 MB chunk size divisible by 3 so Base64 chunks stay small and never trigger Android OOM on 1GB+ videos
const NATIVE_WRITE_CHUNK_BYTES = 2_097_150;

function blobChunkToBase64(chunk: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const comma = res.indexOf(',');
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to encode file chunk'));
    reader.readAsDataURL(chunk);
  });
}

export async function writeBlobToNativeChunked(
  blob: Blob,
  path: string,
  directory: Directory
): Promise<string> {
  if (blob.size <= NATIVE_WRITE_CHUNK_BYTES) {
    const data = await blobChunkToBase64(blob);
    const res = await Filesystem.writeFile({
      path,
      data,
      directory,
      recursive: true,
    });
    return res.uri;
  }

  let uri = '';
  for (let offset = 0; offset < blob.size; offset += NATIVE_WRITE_CHUNK_BYTES) {
    const slice = blob.slice(offset, Math.min(blob.size, offset + NATIVE_WRITE_CHUNK_BYTES));
    const data = await blobChunkToBase64(slice);
    if (offset === 0) {
      const first = await Filesystem.writeFile({
        path,
        data,
        directory,
        recursive: true,
      });
      uri = first.uri;
    } else {
      await Filesystem.appendFile({
        path,
        data,
        directory,
      });
    }
  }
  return uri;
}

export function triggerWebDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Keep ObjectURL alive for 60s so browser download manager handles multi-hundred-MB streams cleanly
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function saveOrDownloadBlob(
  blob: Blob,
  filename: string,
  allowShareFallback = true
): Promise<'saved' | 'downloaded'> {
  if (isNativeApp()) {
    await ensureStoragePermission(true);

    const safeName = sanitizeFileName(filename);
    const uniquePath = `Morph/${Date.now().toString(36).slice(-4)}-${safeName}`;

    // 1. Try public Download/Morph first, then Documents/Morph using chunked writer
    try {
      await writeBlobToNativeChunked(blob, `Download/Morph/${safeName}`, Directory.ExternalStorage);
      return 'saved';
    } catch {
      try {
        await writeBlobToNativeChunked(blob, `Download/${uniquePath}`, Directory.ExternalStorage);
        return 'saved';
      } catch {
        // Fall through to Documents/Morph
      }
    }

    try {
      await writeBlobToNativeChunked(blob, `Morph/${safeName}`, Directory.Documents);
      return 'saved';
    } catch {
      try {
        await writeBlobToNativeChunked(blob, uniquePath, Directory.Documents);
        return 'saved';
      } catch {
        // Continue to app-accessible External storage fallback
      }
    }

    // 2. Fallback to Android app External folder (never requires permissions on Android 11-16)
    try {
      await writeBlobToNativeChunked(blob, `Morph/${safeName}`, Directory.External);
      if (!allowShareFallback) {
        return 'saved';
      }
    } catch {
      // Continue to Cache + Share sheet if single-file save requested
    }

    if (allowShareFallback) {
      const cachedUri = await writeBlobToNativeChunked(blob, safeName, Directory.Cache);
      await Share.share({
        title: safeName,
        files: [cachedUri],
      });
      return 'saved';
    }
    throw new Error('Failed to save file to native storage.');
  }

  triggerWebDownload(blob, filename);
  return 'downloaded';
}

export async function saveOrDownloadExportItem(
  item: ExportItem,
  allowShareFallback = true
): Promise<'saved' | 'downloaded'> {
  if (isNativeApp() && item.nativePath && item.nativeDirectory) {
    await ensureStoragePermission(true);
    const srcDir = item.nativeDirectory as Directory;
    const safeName = sanitizeFileName(item.name);

    // Already streamed directly into Download/Morph or Documents/Morph — verify on disk with zero RAM usage
    const isAlreadyInPublicMorph =
      (srcDir === Directory.ExternalStorage && item.nativePath.startsWith('Download/Morph/')) ||
      srcDir === Directory.Documents;
    if (isAlreadyInPublicMorph) {
      try {
        await Filesystem.stat({path: item.nativePath, directory: srcDir});
        return 'saved';
      } catch {
        // File may still exist via nativeUri on Android 13+ scoped storage; fall through cleanly
        if (item.nativeUri && item.blob.size === 0) {
          return 'saved';
        }
      }
    } else {
      try {
        await Filesystem.mkdir({path: 'Morph', directory: Directory.Documents, recursive: true}).catch(
          () => {}
        );
        await Filesystem.copy({
          from: item.nativePath,
          directory: srcDir,
          to: `Morph/${safeName}`,
          toDirectory: Directory.Documents,
        });
        return 'saved';
      } catch {
        try {
          const uniqueTo = `Morph/${Date.now().toString(36).slice(-4)}-${safeName}`;
          await Filesystem.copy({
            from: item.nativePath,
            directory: srcDir,
            to: uniqueTo,
            toDirectory: Directory.Documents,
          });
          return 'saved';
        } catch {
          if (allowShareFallback && item.nativeUri) {
            await Share.share({title: safeName, files: [item.nativeUri]});
            return 'saved';
          }
        }
      }
    }
  }

  if (item.blob.size === 0) {
    throw new Error(
      isNativeApp()
        ? 'Bu büyük video zaten cihazın Download/Morph klasörüne kaydedildi.'
        : 'Büyük video oturumu kapandığı için tarayıcı önbelleğinde tutulamadı; bağlantıyı yeniden indirebilirsin.'
    );
  }

  return saveOrDownloadBlob(item.blob, item.name, allowShareFallback);
}

export async function shareNativeOrWebBlob(
  blob: Blob,
  filename: string,
  mime: string
): Promise<'shared' | 'saved' | 'downloaded'> {
  if (isNativeApp()) {
    const safeName = sanitizeFileName(filename);
    const writtenUri = await writeBlobToNativeChunked(blob, safeName, Directory.Cache);
    await Share.share({
      title: safeName,
      files: [writtenUri],
    });
    return 'shared';
  }

  const fileObj = new File([blob], filename, {type: mime});
  if (navigator.canShare && navigator.canShare({files: [fileObj]})) {
    try {
      await navigator.share({files: [fileObj], title: filename});
      return 'shared';
    } catch {
      // Fallback to download
    }
  }
  triggerWebDownload(blob, filename);
  return 'downloaded';
}

export async function shareExportItem(
  item: ExportItem
): Promise<'shared' | 'saved' | 'downloaded'> {
  if (isNativeApp() && item.nativeUri) {
    try {
      if (item.nativePath && item.nativeDirectory) {
        await Filesystem.stat({
          path: item.nativePath,
          directory: item.nativeDirectory as Directory,
        }).catch(() => {});
      }
      await Share.share({
        title: sanitizeFileName(item.name),
        files: [item.nativeUri],
      });
      return 'shared';
    } catch {
      // Fall through to blob share if native file was removed or unreadable
    }
  }
  if (item.blob.size === 0) {
    throw new Error('Paylaşılacak dosya verisi bulunamadı.');
  }
  return shareNativeOrWebBlob(item.blob, item.name, item.mime);
}

interface NativeFfmpegPluginLike {
  getNativeFfmpegStatus?: () => Promise<{available: boolean; binaryPath: string; error?: string}>;
  ffmpegRun?: (options: {
    jobId: string;
    workDirRel: string;
    args: string[];
  }) => Promise<{rc: number; logTail?: string}>;
  ffmpegCancel?: (options: {jobId: string}) => Promise<{cancelled: boolean}>;
  bgJobNotificationStart?: (options: {title?: string; label?: string}) => Promise<void>;
  bgJobNotificationProgress?: (options: {
    title?: string;
    label?: string;
    progress?: number;
    speedText?: string;
    etaText?: string;
  }) => Promise<void>;
  bgJobNotificationComplete?: (options: {
    completeTitle?: string;
    label?: string;
    filePath?: string;
    mimeType?: string;
  }) => Promise<void>;
  bgJobNotificationStop?: () => Promise<void>;
  addListener?: (
    eventName: 'ffmpegProgress' | 'bgJobCancelled',
    cb: (ev: {jobId?: string; line?: string}) => void
  ) => Promise<{remove: () => Promise<void>}>;
}

function getNativeFfmpegPlugin(): NativeFfmpegPluginLike | null {
  if (!isNativeApp()) return null;
  try {
    const cap = (window as unknown as {Capacitor?: {Plugins?: {MorphEngines?: NativeFfmpegPluginLike}}})
      .Capacitor;
    const plugin = cap?.Plugins?.MorphEngines;
    if (plugin && typeof plugin.ffmpegRun === 'function') return plugin;
  } catch {
    // Ignore on web
  }
  return null;
}

let cachedNativeFfmpegProbe: boolean | null = null;

export function hasNativeFfmpeg(): boolean {
  if (cachedNativeFfmpegProbe === false) return false;
  return Boolean(getNativeFfmpegPlugin());
}

export function isNativeFfmpegLinkerErrorText(text?: string | null): boolean {
  if (!text) return false;
  return /cannot link executable|dlopen failed|cannot locate symbol|library\s+["']?[^"'\s]+\.so(?:\.\d+)*["']?\s+not found|libexpat\.so|undefined symbol/i.test(
    text
  );
}

export async function probeNativeFfmpegAvailable(): Promise<{
  available: boolean;
  binaryPath: string;
  error?: string;
}> {
  const plugin = getNativeFfmpegPlugin();
  if (!plugin || typeof plugin.getNativeFfmpegStatus !== 'function') {
    cachedNativeFfmpegProbe = false;
    return {available: false, binaryPath: ''};
  }
  try {
    const res = await plugin.getNativeFfmpegStatus();
    const ok = Boolean(res?.available);
    cachedNativeFfmpegProbe = ok;
    const errText =
      res && typeof (res as {error?: unknown}).error === 'string'
        ? ((res as {error?: string}).error || '').trim()
        : '';
    return {
      available: ok,
      binaryPath: res?.binaryPath || '',
      ...(errText ? {error: errText} : {}),
    };
  } catch (err) {
    cachedNativeFfmpegProbe = false;
    const errText = err instanceof Error ? err.message : String(err ?? '');
    return {available: false, binaryPath: '', ...(errText ? {error: errText} : {})};
  }
}

export class NativeFfmpegError extends Error {
  code: string;
  rc?: number;
  logTail: string[];
  command: string;
  engine: 'native' = 'native';
  isBinaryMissing: boolean;
  isLinkerError: boolean;

  constructor(
    message: string,
    opts: {
      code: string;
      rc?: number;
      logTail?: string[];
      command?: string;
      isBinaryMissing?: boolean;
      isLinkerError?: boolean;
    }
  ) {
    super(message);
    this.name = 'NativeFfmpegError';
    this.code = opts.code;
    this.rc = opts.rc;
    this.logTail = opts.logTail ?? [];
    this.command = opts.command ?? '';
    this.isBinaryMissing = Boolean(opts.isBinaryMissing);
    this.isLinkerError = Boolean(opts.isLinkerError);
  }
}

function summarizeNativeArgs(args: string[]): string {
  const joined = args.join(' ');
  return joined.length > 500 ? `${joined.slice(0, 497)}...` : joined;
}

export async function runNativeFfmpeg(options: {
  args: string[];
  inputFiles: Array<{name: string; blob: Blob}>;
  outputNames: string[];
  onProgress?: (ratio: number) => void;
  onLine?: (line: string) => void;
  signal?: AbortSignal;
}): Promise<Array<{name: string; blob: Blob}>> {
  const plugin = getNativeFfmpegPlugin();
  const cmdSummary = summarizeNativeArgs(options.args);
  if (!plugin || typeof plugin.ffmpegRun !== 'function') {
    cachedNativeFfmpegProbe = false;
    throw new NativeFfmpegError('Native FFmpeg plugin unavailable', {
      code: 'NATIVE_FFMPEG_UNAVAILABLE',
      command: cmdSummary,
      isBinaryMissing: true,
    });
  }
  if (options.signal?.aborted) throw new Error('Cancelled');

  const jobId = `ff_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const workDirRel = `morph-ff-${jobId}`;
  let listenerHandle: {remove: () => Promise<void>} | null = null;
  const collectedLines: string[] = [];

  const onAbort = () => {
    void plugin.ffmpegCancel?.({jobId}).catch(() => {});
  };
  options.signal?.addEventListener('abort', onAbort, {once: true});

  try {
    await Filesystem.mkdir({
      path: workDirRel,
      directory: Directory.Cache,
      recursive: true,
    }).catch(() => {});

    for (const f of options.inputFiles) {
      if (options.signal?.aborted) throw new Error('Cancelled');
      await writeBlobToNativeChunked(f.blob, `${workDirRel}/${f.name}`, Directory.Cache);
    }
    if (options.signal?.aborted) throw new Error('Cancelled');

    let durationSec = 0;
    if (typeof plugin.addListener === 'function') {
      listenerHandle = await plugin
        .addListener('ffmpegProgress', (ev) => {
          if (ev.jobId && ev.jobId !== jobId) return;
          const line = ev.line || '';
          if (line) {
            collectedLines.push(line);
            if (collectedLines.length > 60) collectedLines.shift();
          }
          options.onLine?.(line);
          const dm = line.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
          if (dm) {
            durationSec = Number(dm[1]) * 3600 + Number(dm[2]) * 60 + Number(dm[3]);
          }
          const tm = line.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
          if (tm && durationSec > 0) {
            const cur = Number(tm[1]) * 3600 + Number(tm[2]) * 60 + Number(tm[3]);
            options.onProgress?.(Math.min(0.98, Math.max(0.05, cur / durationSec)));
          }
        })
        .catch(() => null);
    }

    let res: {rc: number; logTail?: string} | undefined;
    try {
      res = await plugin.ffmpegRun({
        jobId,
        workDirRel,
        args: options.args,
      });
    } catch (runErr) {
      const msg = runErr instanceof Error ? runErr.message : String(runErr ?? '');
      if (options.signal?.aborted || msg === 'Cancelled') {
        throw new Error('Cancelled');
      }
      const isLinkerError = isNativeFfmpegLinkerErrorText(msg);
      const missing =
        isLinkerError ||
        /enoent|not found|no such file|cannot run program|binary|unavailable|permission denied/i.test(
          msg
        );
      if (missing) {
        cachedNativeFfmpegProbe = false;
      }
      throw new NativeFfmpegError(msg || 'Native FFmpeg execution error', {
        code: isLinkerError
          ? 'FFMPEG_NATIVE_LINK_ERR'
          : missing
            ? 'NATIVE_FFMPEG_UNAVAILABLE'
            : 'NATIVE_FFMPEG_EXEC_ERR',
        logTail: collectedLines,
        command: cmdSummary,
        isBinaryMissing: missing,
        isLinkerError,
      });
    }
    if (options.signal?.aborted) throw new Error('Cancelled');
    if (!res || res.rc !== 0) {
      const tail = res?.logTail || collectedLines.join('\n');
      const tailLines = tail
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(-40);
      const isLinkerError = isNativeFfmpegLinkerErrorText(tail);
      const isBinaryMissing =
        isLinkerError ||
        res?.rc === 127 ||
        res?.rc === 126 ||
        /enoent|not found|no such file|cannot run program|binary.*missing|ffmpeg.*missing/i.test(
          tail
        );
      if (isBinaryMissing) {
        cachedNativeFfmpegProbe = false;
      }
      throw new NativeFfmpegError(
        tail
          ? `Native FFmpeg rc=${res?.rc}: ${tail.slice(-300)}`
          : `Native FFmpeg failed (rc=${res?.rc})`,
        {
          code: isLinkerError
            ? 'FFMPEG_NATIVE_LINK_ERR'
            : isBinaryMissing
              ? 'NATIVE_FFMPEG_UNAVAILABLE'
              : `NATIVE_FFMPEG_RC_${res?.rc ?? 'ERR'}`,
          rc: res?.rc,
          logTail: tailLines,
          command: cmdSummary,
          isBinaryMissing,
          isLinkerError,
        }
      );
    }

    const outputs: Array<{name: string; blob: Blob}> = [];
    for (const outName of options.outputNames) {
      const uriRes = await Filesystem.getUri({
        path: `${workDirRel}/${outName}`,
        directory: Directory.Cache,
      });
      const webUrl = Capacitor.convertFileSrc(uriRes.uri);
      const resp = await fetch(webUrl);
      if (!resp.ok) {
        throw new NativeFfmpegError(`Failed to read native FFmpeg output: ${outName} (HTTP ${resp.status})`, {
          code: 'NATIVE_FFMPEG_READ_ERR',
          logTail: collectedLines,
          command: cmdSummary,
        });
      }
      const blob = await resp.blob();
      if (blob.size === 0) {
        throw new NativeFfmpegError(`Native FFmpeg produced empty output: ${outName}`, {
          code: 'NATIVE_FFMPEG_EMPTY_OUTPUT',
          logTail: collectedLines,
          command: cmdSummary,
        });
      }
      outputs.push({name: outName, blob});
    }
    cachedNativeFfmpegProbe = true;
    return outputs;
  } finally {
    options.signal?.removeEventListener('abort', onAbort);
    if (listenerHandle) {
      await listenerHandle.remove().catch(() => {});
    }
    await Filesystem.rmdir({
      path: workDirRel,
      directory: Directory.Cache,
      recursive: true,
    }).catch(() => {});
  }
}

function getNativeBgPlugin(): NativeFfmpegPluginLike | null {
  if (!isNativeApp()) return null;
  try {
    const cap = (window as unknown as {Capacitor?: {Plugins?: {MorphEngines?: NativeFfmpegPluginLike}}})
      .Capacitor;
    return cap?.Plugins?.MorphEngines ?? null;
  } catch {
    return null;
  }
}

export async function startNativeBgJobNotification(opts: {title: string; label: string}): Promise<void> {
  const plugin = getNativeBgPlugin();
  if (!plugin || typeof plugin.bgJobNotificationStart !== 'function') return;
  try {
    await plugin.bgJobNotificationStart(opts);
  } catch {
    // Ignore foreground notification start errors on unsupported environments
  }
}

export async function updateNativeBgJobNotification(opts: {
  title?: string;
  label?: string;
  progress?: number;
  speedText?: string;
  etaText?: string;
}): Promise<void> {
  const plugin = getNativeBgPlugin();
  if (!plugin || typeof plugin.bgJobNotificationProgress !== 'function') return;
  try {
    await plugin.bgJobNotificationProgress(opts);
  } catch {
    // Ignore notification update errors
  }
}

export async function completeNativeBgJobNotification(opts: {
  completeTitle?: string;
  label: string;
  filePath?: string;
  mimeType?: string;
}): Promise<void> {
  const plugin = getNativeBgPlugin();
  if (!plugin || typeof plugin.bgJobNotificationComplete !== 'function') return;
  try {
    await plugin.bgJobNotificationComplete(opts);
  } catch {
    // Ignore notification complete errors
  }
}

export async function stopNativeBgJobNotification(): Promise<void> {
  const plugin = getNativeBgPlugin();
  if (!plugin || typeof plugin.bgJobNotificationStop !== 'function') return;
  try {
    await plugin.bgJobNotificationStop();
  } catch {
    // Ignore notification stop errors
  }
}

export async function onNativeBgJobCancelled(cb: () => void): Promise<() => void> {
  const plugin = getNativeBgPlugin();
  if (!plugin || typeof plugin.addListener !== 'function') return () => {};
  try {
    const handle = await plugin.addListener('bgJobCancelled', () => {
      cb();
    });
    return () => {
      void handle.remove().catch(() => {});
    };
  } catch {
    return () => {};
  }
}

