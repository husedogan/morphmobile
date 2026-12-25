import {FFmpeg} from '@ffmpeg/ffmpeg';
import {fetchFile, toBlobURL} from '@ffmpeg/util';
import {PickedFile, mimeFromExt} from '../data/models';
import {getAudioClipBlob} from './audioEngine';
import {PRIMARY_MEDIA_ID, getMediaAssetBlob} from './mediaLibraryEngine';
import {
  NativeFfmpegError,
  hasNativeFfmpeg,
  isNativeApp,
  isNativeFfmpegLinkerErrorText,
  probeNativeFfmpegAvailable,
  runNativeFfmpeg,
} from './nativeBridge';
import {extractErrorDiagnostics, recordAdminError} from './adminErrorLog';
import {
  ClipAnimComboPreset,
  ClipAnimInPreset,
  ClipAnimOutPreset,
  VideoVisualFxPreset,
  getAnimComboParamSpec,
  getAnimInParamSpec,
  getAnimOutParamSpec,
} from './capcutCatalog';
import {
  ASPECT_RATIO_VALUES,
  AudioVolumeKeyframe,
  ClipBlendMode,
  ClipMaskSettings,
  ColorGradingSettings,
  EXPORT_RESOLUTION_SHORT_EDGE,
  TimelineFxClip,
  TimelineShapeClip,
  VideoSpeedRampPreset,
  VisualEffectsSettings,
  applyResolutionCap,
  getSpeedRampProfile,
  resolveOutputDimensions,
} from './videoTimelineEngine';

let ffmpegInstance: FFmpeg | null = null;
let ffmpegLoading: Promise<FFmpeg> | null = null;
let ffmpegJobQueue: Promise<unknown> = Promise.resolve();
let ffmpegActiveJobs = 0;
let ffmpegIdleTimer: ReturnType<typeof setTimeout> | null = null;
const FFMPEG_IDLE_RELEASE_MS = 45_000;

function scheduleFfmpegIdleRelease(): void {
  if (ffmpegIdleTimer !== null) {
    clearTimeout(ffmpegIdleTimer);
    ffmpegIdleTimer = null;
  }
  if (ffmpegActiveJobs > 0) return;
  ffmpegIdleTimer = setTimeout(() => {
    ffmpegIdleTimer = null;
    if (ffmpegActiveJobs === 0 && ffmpegInstance) {
      terminateFFmpegInstance();
    }
  }, FFMPEG_IDLE_RELEASE_MS);
}

export function enqueueFfmpegJob<T>(task: () => Promise<T>): Promise<T> {
  if (ffmpegIdleTimer !== null) {
    clearTimeout(ffmpegIdleTimer);
    ffmpegIdleTimer = null;
  }
  const wrapped = async (): Promise<T> => {
    ffmpegActiveJobs += 1;
    try {
      return await task();
    } finally {
      ffmpegActiveJobs = Math.max(0, ffmpegActiveJobs - 1);
      scheduleFfmpegIdleRelease();
    }
  };
  const next = ffmpegJobQueue.then(wrapped, wrapped);
  ffmpegJobQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

interface LastFfmpegExecMeta {
  code?: string;
  rc?: number;
  message?: string;
  logTail?: string[];
  command?: string;
  timedOut?: boolean;
}

// [Roadmap Stage 1 #1] Unified FFmpeg Studio runner interface supporting both Android Native FFmpeg and Web WASM
interface StudioFfmpegLike {
  loaded: boolean;
  isNative?: boolean;
  writeFile(path: string, data: Uint8Array | string): Promise<unknown>;
  writeBlobDirect?(path: string, blob: Blob): Promise<void>;
  readFile(path: string): Promise<Uint8Array | string>;
  readBlobDirect?(path: string): Promise<Blob | null>;
  deleteFile(path: string): Promise<unknown>;
  exec(args: string[], timeout?: number, options?: {signal?: AbortSignal}): Promise<number>;
  getLastExecError?: () => LastFfmpegExecMeta | null;
  on(event: 'log', cb: (ev: {message: string}) => void): void;
  on(event: 'progress', cb: (ev: {progress: number}) => void): void;
  off(event: 'log', cb: (ev: {message: string}) => void): void;
  off(event: 'progress', cb: (ev: {progress: number}) => void): void;
}

function summarizeFfmpegCommand(args: string[]): string {
  const joined = args.join(' ');
  return joined.length > 520 ? `${joined.slice(0, 517)}...` : joined;
}

export class FfmpegCodedError extends Error {
  code: string;
  rc?: number;
  engine?: 'native' | 'wasm';
  stage?: string;
  command?: string;
  logTail?: string[];
  recordedInAdminLog?: boolean;

  constructor(
    message: string,
    opts: {
      code: string;
      rc?: number;
      engine?: 'native' | 'wasm';
      stage?: string;
      command?: string;
      logTail?: string[];
      recordedInAdminLog?: boolean;
    }
  ) {
    super(message);
    this.name = 'FfmpegCodedError';
    this.code = opts.code;
    this.rc = opts.rc;
    this.engine = opts.engine;
    this.stage = opts.stage;
    this.command = opts.command;
    this.logTail = opts.logTail;
    this.recordedInAdminLog = opts.recordedInAdminLog;
  }
}

export function classifyFfmpegFailureCode(
  logs: string[],
  message?: string,
  rc?: number
): string {
  const combined = `${logs.slice(-30).join('\n')}\n${message || ''}`;
  if (/stall.*timeout|timed out.*stall|etimedout/i.test(combined)) return 'FFMPEG_STALL_TIMEOUT';
  if (/zaman aşımına|timed out/i.test(combined)) return 'FFMPEG_TIMEOUT';
  if (isNativeFfmpegLinkerErrorText(combined)) return 'FFMPEG_NATIVE_LINK_ERR';
  if (/out of memory|cannot allocate memory|memory access out of bounds|abort\(/i.test(combined)) {
    return 'FFMPEG_OOM';
  }
  if (/no space left on device|disk full|enospc/i.test(combined)) return 'FFMPEG_DISK_FULL';
  if (/permission denied|eacces|eperm|read-only file system/i.test(combined)) {
    return 'FFMPEG_PERMISSION';
  }
  if (/moov atom not found|invalid data found when processing input|end of file/i.test(combined)) {
    return 'FFMPEG_CORRUPT_INPUT';
  }
  if (/unknown decoder|unknown encoder|unsupported codec|could not find codec|decoder .* not found|encoder .* not found/i.test(combined)) {
    return 'FFMPEG_UNSUPPORTED_CODEC';
  }
  if (
    /no such filter|error initializing complex filters|unable to parse option|failed to configure output pad|matches no streams|does not contain any stream|invalid argument|unconnected/i.test(
      combined
    )
  ) {
    return 'FFMPEG_FILTER_INVALID';
  }
  if (/no such file or directory|enoent/i.test(combined)) return 'FFMPEG_MISSING_FILE';
  if (/h264_mediacodec|mediacodec|AMediaCodec/i.test(combined)) return 'FFMPEG_MEDIACODEC_ERR';
  if (/conversion failed|error while opening encoder|error initializing output stream/i.test(combined)) {
    return 'FFMPEG_CONVERSION_FAILED';
  }
  if (typeof rc === 'number' && Number.isFinite(rc) && rc !== 0) {
    return `FFMPEG_RC_${rc}`;
  }
  return 'FFMPEG_EXEC_ERROR';
}

function createNativeStudioFfmpegAdapter(
  signal?: AbortSignal,
  ensureWasmFallback?: () => Promise<FFmpeg>
): StudioFfmpegLike {
  const vfs = new Map<string, Blob>();
  const logListeners = new Set<(ev: {message: string}) => void>();
  const progressListeners = new Set<(ev: {progress: number}) => void>();
  let lastExecError: LastFfmpegExecMeta | null = null;

  const emitLog = (message: string) => {
    logListeners.forEach((cb) => {
      try {
        cb({message});
      } catch {
        // Ignore listener errors
      }
    });
  };
  const emitProgress = (progress: number) => {
    progressListeners.forEach((cb) => {
      try {
        cb({progress});
      } catch {
        // Ignore listener errors
      }
    });
  };

  let nativeUnavailableForSession = false;

  return {
    loaded: true,
    isNative: true,
    async writeFile(path: string, data: Uint8Array | string) {
      if (typeof data === 'string') {
        vfs.set(path, new Blob([data], {type: 'text/plain;charset=utf-8'}));
      } else {
        const copy = new Uint8Array(data.byteLength);
        copy.set(data);
        vfs.set(path, new Blob([copy]));
      }
    },
    async writeBlobDirect(path: string, blob: Blob) {
      vfs.set(path, blob);
    },
    async readFile(path: string) {
      const b = vfs.get(path);
      if (!b) return new Uint8Array();
      return new Uint8Array(await b.arrayBuffer());
    },
    async readBlobDirect(path: string) {
      return vfs.get(path) ?? null;
    },
    async deleteFile(path: string) {
      vfs.delete(path);
    },
    getLastExecError() {
      return lastExecError;
    },
    on(event: 'log' | 'progress', cb: ((ev: {message: string}) => void) | ((ev: {progress: number}) => void)) {
      if (event === 'log') logListeners.add(cb as (ev: {message: string}) => void);
      else progressListeners.add(cb as (ev: {progress: number}) => void);
    },
    off(event: 'log' | 'progress', cb: ((ev: {message: string}) => void) | ((ev: {progress: number}) => void)) {
      if (event === 'log') logListeners.delete(cb as (ev: {message: string}) => void);
      else progressListeners.delete(cb as (ev: {progress: number}) => void);
    },
    async exec(args: string[], _timeout?: number, options?: {signal?: AbortSignal}) {
      const execSignal = options?.signal;
      lastExecError = null;
      if (signal?.aborted) throw new Error('Cancelled');
      if (execSignal?.aborted) {
        throw new FfmpegCodedError(
          ffMsg('FFmpeg işlemi zaman aşımına uğradı.', 'FFmpeg operation timed out.'),
          {code: 'FFMPEG_STALL_TIMEOUT', engine: 'native', command: summarizeFfmpegCommand(args)}
        );
      }
      const isProbeOnly =
        (args.length === 2 && args[0] === '-i') ||
        (args.length >= 2 && args[args.length - 1] === '-' && args.includes('null'));
      const outName = isProbeOnly ? null : args[args.length - 1];

      // [BUG-01] Stage ALL VFS files referenced via -i OR inside filter graphs (fontfile=, ass=, subtitles=, movie=, lut3d=, concat .txt)
      const referencedNames = new Set<string>();
      const vfsKeys = Array.from(vfs.keys());
      for (let i = 0; i < args.length; i += 1) {
        const token = args[i];
        if (token === '-i' && i + 1 < args.length) {
          const cand = args[i + 1];
          if (vfs.has(cand)) referencedNames.add(cand);
          continue;
        }
        if (outName && i === args.length - 1 && token === outName) continue;
        // Match any VFS asset embedded in filter expressions (fontfile=, ass=, subtitles=, movie=, lut3d=, etc.)
        if (
          token.includes('=') ||
          token.includes('fontfile') ||
          token.includes('ass=') ||
          token.includes('subtitles=') ||
          token.includes('movie=') ||
          token.includes('lut3d=') ||
          vfs.has(token)
        ) {
          for (const key of vfsKeys) {
            if (key !== outName && token.includes(key)) {
              referencedNames.add(key);
            }
          }
        }
      }
      // Expand concat list `.txt` entries so all referenced segment files are staged into native workDir
      for (const refName of Array.from(referencedNames)) {
        if (refName.endsWith('.txt')) {
          const listBlob = vfs.get(refName);
          if (listBlob) {
            const text = await listBlob.text().catch(() => '');
            const matches = text.matchAll(/file\s+['"]([^'"]+)['"]/g);
            for (const m of matches) {
              if (m[1] && vfs.has(m[1])) referencedNames.add(m[1]);
            }
          }
        }
      }

      const inputFiles: Array<{name: string; blob: Blob}> = [];
      for (const name of referencedNames) {
        const blob = vfs.get(name);
        if (blob) inputFiles.push({name, blob});
      }

      const cmdSummary = summarizeFfmpegCommand(args);
      const runWasmFallback = async (): Promise<number> => {
        if (!ensureWasmFallback || isProbeOnly) return 1;
        // Let caller retry native libx264 first before dropping all the way to WASM when h264_mediacodec fails
        if (args.includes('h264_mediacodec')) return 1;
        try {
          emitLog('[Morph] Native FFmpeg unavailable/incompatible — falling back to WASM FFmpeg...');
          const wasm = await ensureWasmFallback();
          if (signal?.aborted) throw new Error('Cancelled');
          if (execSignal?.aborted) return 1;
          const stagedWasmFiles: string[] = [];
          for (const item of inputFiles) {
            const buf = new Uint8Array(await item.blob.arrayBuffer());
            await wasm.writeFile(item.name, buf);
            stagedWasmFiles.push(item.name);
          }
          const wasmLogs: string[] = [];
          const onWasmLog = (ev: {message: string}) => {
            if (ev.message) {
              wasmLogs.push(ev.message);
              if (wasmLogs.length > 40) wasmLogs.shift();
            }
            emitLog(ev.message);
          };
          const onWasmProg = (ev: {progress: number}) => emitProgress(ev.progress);
          wasm.on('log', onWasmLog);
          wasm.on('progress', onWasmProg);
          try {
            const rcWasm = await execFfmpegWithWatchdog(wasm as unknown as StudioFfmpegLike, args, {
              signal,
              stage: 'wasm_fallback',
              recentLogs: wasmLogs,
            });
            if (signal?.aborted) throw new Error('Cancelled');
            if (rcWasm === 0 && outName) {
              const rawOut = await wasm.readFile(outName);
              const bytes =
                typeof rawOut === 'string'
                  ? new TextEncoder().encode(rawOut)
                  : new Uint8Array(rawOut);
              if (bytes.byteLength > 0) {
                vfs.set(outName, new Blob([bytes]));
                stagedWasmFiles.push(outName);
                return 0;
              }
              lastExecError = {
                code: 'FFMPEG_EMPTY_OUTPUT',
                rc: 1,
                message: `WASM fallback produced empty output: ${outName}`,
                logTail: wasmLogs.slice(-24),
                command: cmdSummary,
              };
              return 1;
            }
            if (rcWasm !== 0) {
              lastExecError = {
                code: classifyFfmpegFailureCode(wasmLogs, undefined, rcWasm),
                rc: rcWasm,
                logTail: wasmLogs.slice(-24),
                command: cmdSummary,
              };
            }
            return rcWasm;
          } finally {
            wasm.off('log', onWasmLog);
            wasm.off('progress', onWasmProg);
            for (const f of stagedWasmFiles) {
              await wasm.deleteFile(f).catch(() => {});
            }
          }
        } catch (wasmErr) {
          if (signal?.aborted || (wasmErr instanceof Error && wasmErr.message === 'Cancelled')) {
            throw new Error('Cancelled');
          }
          if (wasmErr instanceof FfmpegCodedError) {
            lastExecError = {
              code: wasmErr.code,
              rc: wasmErr.rc,
              message: wasmErr.message,
              logTail: wasmErr.logTail,
              command: wasmErr.command,
              timedOut: /TIMEOUT/i.test(wasmErr.code),
            };
            throw wasmErr;
          }
          const wMsg = wasmErr instanceof Error ? wasmErr.message : String(wasmErr ?? '');
          if (wMsg) emitLog(`[WASM Fallback Error] ${wMsg}`);
          lastExecError = {
            code: classifyFfmpegFailureCode(wMsg ? [wMsg] : [], wMsg, 1),
            rc: 1,
            message: wMsg || 'WASM fallback failed',
            command: cmdSummary,
          };
          return 1;
        }
      };

      if (nativeUnavailableForSession || !hasNativeFfmpeg()) {
        if (!isProbeOnly && !args.includes('h264_mediacodec')) {
          return await runWasmFallback();
        }
        if (args.includes('h264_mediacodec')) {
          lastExecError = {
            code: 'FFMPEG_NATIVE_LINK_ERR',
            rc: 1,
            message: 'Native FFmpeg unavailable — routing encode to local WASM engine',
            command: cmdSummary,
          };
          return 1;
        }
      }

      const linkedCtrl = new AbortController();
      const onParentAbort = () => linkedCtrl.abort();
      const onExecAbort = () => linkedCtrl.abort();
      if (signal?.aborted || execSignal?.aborted) {
        linkedCtrl.abort();
      } else {
        signal?.addEventListener('abort', onParentAbort, {once: true});
        execSignal?.addEventListener('abort', onExecAbort, {once: true});
      }

      try {
        const outputs = await runNativeFfmpeg({
          args,
          inputFiles,
          outputNames: outName ? [outName] : [],
          onProgress: (ratio) => emitProgress(ratio),
          onLine: (line) => emitLog(line),
          signal: linkedCtrl.signal,
        });
        for (const out of outputs) {
          vfs.set(out.name, out.blob);
        }
        if (outName && !vfs.has(outName)) {
          lastExecError = {
            code: 'NATIVE_FFMPEG_EMPTY_OUTPUT',
            rc: 1,
            message: `Missing output ${outName}`,
            command: cmdSummary,
          };
          return await runWasmFallback();
        }
        return 0;
      } catch (err) {
        if (signal?.aborted) {
          throw new Error('Cancelled');
        }
        if (execSignal?.aborted) {
          lastExecError = {
            code: 'FFMPEG_STALL_TIMEOUT',
            message: ffMsg('FFmpeg işlemi zaman aşımına uğradı.', 'FFmpeg operation timed out.'),
            command: cmdSummary,
            timedOut: true,
          };
          throw new FfmpegCodedError(lastExecError.message || 'FFmpeg timeout', {
            code: 'FFMPEG_STALL_TIMEOUT',
            engine: 'native',
            command: cmdSummary,
          });
        }
        if (err instanceof Error && err.message === 'Cancelled') {
          throw new Error('Cancelled');
        }
        const nativeErr = err instanceof NativeFfmpegError ? err : null;
        const msg = err instanceof Error ? err.message : String(err ?? '');
        if (nativeErr?.logTail?.length) {
          for (const line of nativeErr.logTail) {
            emitLog(line);
          }
        } else if (msg) {
          emitLog(msg);
        }

        const tailLines = nativeErr?.logTail ?? (msg ? [msg] : []);
        const tailJoined = tailLines.join('\n');
        const isLinkerError =
          Boolean(nativeErr?.isLinkerError) ||
          isNativeFfmpegLinkerErrorText(`${msg}\n${tailJoined}`);

        if (isLinkerError || nativeErr?.isBinaryMissing) {
          nativeUnavailableForSession = true;
        }

        // Probe-only `-i file` exits non-zero by design after printing stream info to stderr
        // (unless the binary itself failed to link/launch, in which case probe has no stream info)
        if (isProbeOnly) {
          if (isLinkerError) {
            recordAdminError({
              level: 'warn',
              source: 'native',
              code: 'FFMPEG_NATIVE_LINK_ERR',
              engine: 'native',
              stage: 'probe',
              rc: nativeErr?.rc ?? 1,
              message: msg || 'Native FFmpeg dynamic linker error during probe',
              command: cmdSummary,
              logTail: tailLines.slice(-16),
            });
          }
          return 0;
        }

        const classifiedCode = isLinkerError
          ? 'FFMPEG_NATIVE_LINK_ERR'
          : nativeErr?.isBinaryMissing
            ? 'NATIVE_FFMPEG_UNAVAILABLE'
            : classifyFfmpegFailureCode(tailLines, msg, nativeErr?.rc);
        lastExecError = {
          code: classifiedCode,
          rc: nativeErr?.rc ?? 1,
          message: msg,
          logTail: tailLines,
          command: cmdSummary,
        };

        // Never drop into WebView WASM when h264_mediacodec failed (let caller try libx264,
        // or skip directly to WASM if classifiedCode is FFMPEG_NATIVE_LINK_ERR / NATIVE_FFMPEG_UNAVAILABLE).
        if (args.includes('h264_mediacodec')) {
          return nativeErr?.rc || 1;
        }
        const canRecoverViaWasm =
          isLinkerError ||
          Boolean(nativeErr?.isBinaryMissing) ||
          /unknown encoder|unknown decoder|decoder .* not found|encoder .* not found|no such filter|protocol not found/i.test(
            `${msg}\n${tailJoined}`
          );
        if (canRecoverViaWasm) {
          if (isLinkerError) {
            recordAdminError({
              level: 'warn',
              source: 'native',
              code: 'FFMPEG_NATIVE_LINK_ERR',
              engine: 'native',
              stage: 'native_to_wasm_fallback',
              rc: nativeErr?.rc ?? 1,
              message: msg || 'Native FFmpeg dynamic linker error — falling back to WASM',
              command: cmdSummary,
              logTail: tailLines.slice(-16),
            });
          }
          return await runWasmFallback();
        }
        return nativeErr?.rc || 1;
      } finally {
        signal?.removeEventListener('abort', onParentAbort);
        execSignal?.removeEventListener('abort', onExecAbort);
      }
    },
  };
}

async function cleanupVfsFiles(ffmpeg: StudioFfmpegLike, names: string[]): Promise<void> {
  if (!ffmpeg.isNative && (ffmpegInstance !== (ffmpeg as unknown as FFmpeg) || !ffmpeg.loaded)) return;
  for (const name of names) {
    await ffmpeg.deleteFile(name).catch(() => {});
  }
}

function terminateFFmpegInstance(): void {
  if (ffmpegInstance) {
    try {
      ffmpegInstance.terminate();
    } catch {
      // Ignore termination errors
    }
    ffmpegInstance = null;
  }
  ffmpegLoading = null;
}

async function fetchLocalAssetAsBlobUrl(url: string, mime: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Asset HTTP ${res.status}`);
  }
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('text/html')) {
    throw new Error('Fallback HTML returned instead of asset');
  }
  const buf = await res.arrayBuffer();
  if (buf.byteLength < 1024) {
    throw new Error('Asset payload too small');
  }
  return URL.createObjectURL(new Blob([buf], {type: mime}));
}

const MAX_LOCAL_FFMPEG_FILE_BYTES = 350 * 1024 * 1024;

function isEnglishUi(): boolean {
  try {
    const stored = typeof localStorage !== 'undefined' ? localStorage.getItem('morph_lang') : null;
    if (stored === 'en') return true;
    if (stored === 'tr') return false;
    const htmlLang = typeof document !== 'undefined' ? document.documentElement?.lang : '';
    return htmlLang.toLowerCase().startsWith('en');
  } catch {
    return false;
  }
}

function ffMsg(tr: string, en: string): string {
  return isEnglishUi() ? en : tr;
}

function assertLocalFfmpegFileSize(blob: Blob, label?: string, forVideoStudio = false): void {
  if (blob.size > MAX_LOCAL_FFMPEG_FILE_BYTES) {
    const sizeMb = Math.round(blob.size / (1024 * 1024));
    const maxMb = Math.round(MAX_LOCAL_FFMPEG_FILE_BYTES / (1024 * 1024));
    const namePart = label ? ` (${label})` : '';
    if (forVideoStudio) {
      throw new Error(
        ffMsg(
          `Dosya cihaz içi FFmpeg bellek sınırını aşıyor${namePart}: ${sizeMb} MB (üst sınır ${maxMb} MB). Daha küçük/kırpılmış bir video kullanın veya önce Video Sıkıştır aracıyla boyutu düşürün.`,
          `File exceeds on-device FFmpeg memory limit${namePart}: ${sizeMb} MB (max ${maxMb} MB). Use a smaller/trimmed video or reduce its size first with the Video Compress tool.`
        )
      );
    }
    throw new Error(
      ffMsg(
        `Dosya cihaz içi FFmpeg bellek sınırını aşıyor${namePart}: ${sizeMb} MB (üst sınır ${maxMb} MB). Daha küçük bir klip veya harici sunucu modu kullanın.`,
        `File exceeds on-device FFmpeg memory limit${namePart}: ${sizeMb} MB (max ${maxMb} MB). Try a smaller clip or external server mode.`
      )
    );
  }
}

export interface FfmpegWatchdogOptions {
  stallTimeoutMs?: number;
  maxTotalTimeoutMs?: number;
  signal?: AbortSignal;
  stage?: string;
  recentLogs?: string[];
  silentTimeoutLog?: boolean;
}

export async function execFfmpegWithWatchdog(
  ffmpeg: StudioFfmpegLike,
  args: string[],
  timeoutOrOpts: number | FfmpegWatchdogOptions = {}
): Promise<number> {
  const opts: FfmpegWatchdogOptions =
    typeof timeoutOrOpts === 'number' ? {stallTimeoutMs: timeoutOrOpts} : timeoutOrOpts;
  const stallTimeoutMs = Math.max(10_000, opts.stallTimeoutMs ?? 180_000);
  const maxTotalTimeoutMs = Math.max(stallTimeoutMs, opts.maxTotalTimeoutMs ?? 45 * 60 * 1000);
  const execAbortCtrl = new AbortController();
  const cmdSummary = summarizeFfmpegCommand(args);
  const localLogs: string[] = [];

  let stallTimer: ReturnType<typeof setTimeout> | null = null;
  let maxTimer: ReturnType<typeof setTimeout> | null = null;
  let settled = false;

  const snapshotTail = (): string[] => {
    const merged = [...(opts.recentLogs ?? []), ...localLogs];
    return merged.slice(-24);
  };

  let rejectRace: (err: Error) => void = () => {};

  const triggerTimeout = (reason: 'stall' | 'max') => {
    if (settled) return;
    settled = true;
    execAbortCtrl.abort();
    if (!ffmpeg.isNative) {
      terminateFFmpegInstance();
    }
    const code = reason === 'max' ? 'FFMPEG_MAX_TIMEOUT' : 'FFMPEG_STALL_TIMEOUT';
    const tail = snapshotTail();
    const message =
      reason === 'max'
        ? ffMsg(
            `FFmpeg toplam süre sınırını aştı (${Math.round(maxTotalTimeoutMs / 60000)} dk).`,
            `FFmpeg exceeded maximum runtime (${Math.round(maxTotalTimeoutMs / 60000)} min).`
          )
        : ffMsg(
            `FFmpeg işlemi ilerleme durduğu için zaman aşımına uğradı (${Math.round(stallTimeoutMs / 1000)} sn).`,
            `FFmpeg operation stalled and timed out (${Math.round(stallTimeoutMs / 1000)}s).`
          );

    if (!opts.silentTimeoutLog) {
      recordAdminError({
        level: 'error',
        source: opts.stage ? 'video_studio' : 'ffmpeg',
        code,
        engine: ffmpeg.isNative ? 'native' : 'wasm',
        stage: opts.stage,
        message,
        command: cmdSummary,
        logTail: tail,
      });
    }
    rejectRace(
      new FfmpegCodedError(message, {
        code,
        engine: ffmpeg.isNative ? 'native' : 'wasm',
        stage: opts.stage,
        command: cmdSummary,
        logTail: tail,
        recordedInAdminLog: !opts.silentTimeoutLog,
      })
    );
  };

  const resetStallTimer = () => {
    if (settled) return;
    if (stallTimer !== null) clearTimeout(stallTimer);
    stallTimer = setTimeout(() => triggerTimeout('stall'), stallTimeoutMs);
  };

  const onLogActivity = ({message}: {message: string}) => {
    if (message) {
      localLogs.push(message);
      if (localLogs.length > 30) localLogs.shift();
    }
    resetStallTimer();
  };
  const onProgressActivity = () => {
    resetStallTimer();
  };
  const onParentAbort = () => {
    if (settled) return;
    settled = true;
    execAbortCtrl.abort();
    if (!ffmpeg.isNative) {
      terminateFFmpegInstance();
    }
    rejectRace(new Error('Cancelled'));
  };

  ffmpeg.on('log', onLogActivity);
  ffmpeg.on('progress', onProgressActivity);
  opts.signal?.addEventListener('abort', onParentAbort, {once: true});

  resetStallTimer();
  maxTimer = setTimeout(() => triggerTimeout('max'), maxTotalTimeoutMs);

  const racePromise = new Promise<number>((_, reject) => {
    rejectRace = reject;
  });

  if (opts.signal?.aborted) {
    onParentAbort();
  }

  return Promise.race([
    ffmpeg.exec(args, -1, {signal: execAbortCtrl.signal}).then((rc) => {
      settled = true;
      return rc;
    }),
    racePromise,
  ]).finally(() => {
    settled = true;
    if (stallTimer !== null) clearTimeout(stallTimer);
    if (maxTimer !== null) clearTimeout(maxTimer);
    ffmpeg.off('log', onLogActivity);
    ffmpeg.off('progress', onProgressActivity);
    opts.signal?.removeEventListener('abort', onParentAbort);
  });
}

function describeFfmpegFailure(logs: string[], fallback: string, rc?: number): string {
  const tail = logs.slice(-30);
  const joined = tail.join('\n');
  const code = classifyFfmpegFailureCode(tail, fallback, rc);
  const tag = `[${code}]`;

  if (/out of memory|cannot allocate memory|memory access out of bounds|abort\(/i.test(joined)) {
    return `${ffMsg(
      'FFmpeg bellek sınırına ulaştı. Çözünürlüğü düşürün veya daha kısa bir video parçası deneyin.',
      'FFmpeg hit its memory limit. Lower the resolution or try a shorter video segment.'
    )} (${tag})`;
  }
  if (/no space left on device|disk full|enospc/i.test(joined)) {
    return `${ffMsg(
      'Cihaz depolama alanı dolu olduğu için video yazılamadı. Yer açıp yeniden deneyin.',
      'Could not write video because device storage is full. Free up space and retry.'
    )} (${tag})`;
  }
  if (/permission denied|eacces|eperm|read-only file system/i.test(joined)) {
    return `${ffMsg(
      'FFmpeg çıktı dosyasına yazma izni alamadı.',
      'FFmpeg did not have permission to write the output file.'
    )} (${tag})`;
  }
  if (/moov atom not found|invalid data found when processing input|end of file/i.test(joined)) {
    return `${ffMsg(
      'Medya dosyası bozuk veya eksik görünüyor (başlık/moov verisi okunamadı).',
      'Media file appears corrupted or incomplete (header/moov atom could not be read).'
    )} (${tag})`;
  }
  if (/unknown decoder|unknown encoder|unsupported codec|could not find codec|decoder .* not found|encoder .* not found/i.test(joined)) {
    return `${ffMsg(
      'Dosyadaki video veya ses kodeği cihaz içi FFmpeg motoru tarafından desteklenmiyor.',
      'The video or audio codec in this file is not supported by the on-device FFmpeg engine.'
    )} (${tag})`;
  }
  if (/no such filter|error initializing complex filters|unable to parse option|failed to configure output pad|matches no streams|does not contain any stream/i.test(joined)) {
    const filterErrLine = [...tail]
      .reverse()
      .find((l) => /no such filter|complex filters|unable to parse|output pad|matches no streams|error|invalid/i.test(l));
    const hint = filterErrLine ? ` · ${filterErrLine.trim().slice(0, 110)}` : '';
    return `${ffMsg(
      'Video efekt/filtre zinciri bu klip akışıyla uyuşmadı',
      'Video effect/filter graph did not match this clip stream'
    )}${hint} (${tag})`;
  }
  if (/no such file or directory/i.test(joined)) {
    return `${ffMsg(
      'İşlem sırasında geçici medya dosyasına erişilemedi. Lütfen yeniden deneyin.',
      'Temporary media file could not be accessed during processing. Please try again.'
    )} (${tag})`;
  }
  const detailLine = [...tail]
    .reverse()
    .find(
      (l) =>
        !/^\s*(frame|fps|q|size|time|bitrate|speed)=/i.test(l) &&
        /(error|failed|invalid|unable|cannot|unsupported|missing|denied|corrupt)/i.test(l)
    );
  if (detailLine) {
    return `${fallback} · ${detailLine.trim().slice(0, 120)} (${tag})`;
  }
  return rc && rc !== 0 ? `${fallback} (${tag})` : fallback;
}

const FFMPEG_LOCAL_BASE = typeof window !== 'undefined' ? `${window.location.origin}/ffmpeg` : '/ffmpeg';
const FFMPEG_CDN_SINGLE = 'https://unpkg.com/@ffmpeg/core@0.12.10/dist/esm';
const FFMPEG_CDN_MT = 'https://unpkg.com/@ffmpeg/core-mt@0.12.10/dist/esm';

export function ffmpegCanUseMt(): boolean {
  return (
    typeof SharedArrayBuffer !== 'undefined' &&
    typeof self !== 'undefined' &&
    Boolean((self as unknown as {crossOriginIsolated?: boolean}).crossOriginIsolated)
  );
}

export interface CoreUrls {
  coreURL: string;
  wasmURL: string;
  workerURL?: string;
  isMt: boolean;
}

export function revokeCoreUrls(urls: Partial<CoreUrls>): void {
  for (const key of ['coreURL', 'wasmURL', 'workerURL'] as const) {
    const value = urls[key];
    if (typeof value === 'string' && value.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(value);
      } catch {
        /* ignore */
      }
    }
  }
}

export async function acquireCoreUrls(mt: boolean): Promise<CoreUrls> {
  const localNames = mt
    ? ['mt-ffmpeg-core.js', 'mt-ffmpeg-core.wasm', 'mt-ffmpeg-core.worker.js']
    : ['ffmpeg-core.js', 'ffmpeg-core.wasm'];
  const mimes = ['text/javascript', 'application/wasm', 'text/javascript'];
  try {
    const urls = await Promise.all(
      localNames.map((name, i) => fetchLocalAssetAsBlobUrl(`${FFMPEG_LOCAL_BASE}/${name}`, mimes[i]))
    );
    return {
      coreURL: urls[0],
      wasmURL: urls[1],
      ...(mt ? {workerURL: urls[2]} : {}),
      isMt: mt,
    };
  } catch {
    /* fall through to CDN */
  }
  const base = mt ? FFMPEG_CDN_MT : FFMPEG_CDN_SINGLE;
  const cdnNames = mt
    ? ['ffmpeg-core.js', 'ffmpeg-core.wasm', 'ffmpeg-core.worker.js']
    : ['ffmpeg-core.js', 'ffmpeg-core.wasm'];
  const urls = await Promise.all(
    cdnNames.map((name, i) => toBlobURL(`${base}/${name}`, mimes[i]))
  );
  return {
    coreURL: urls[0],
    wasmURL: urls[1],
    ...(mt ? {workerURL: urls[2]} : {}),
    isMt: mt,
  };
}

export async function loadInto(ffmpeg: FFmpeg, urls: CoreUrls): Promise<void> {
  await ffmpeg.load({
    coreURL: urls.coreURL,
    wasmURL: urls.wasmURL,
    ...(urls.workerURL ? {workerURL: urls.workerURL} : {}),
  });
}

async function getFFmpeg(onStatus?: (msg: string) => void): Promise<FFmpeg> {
  if (ffmpegInstance && ffmpegInstance.loaded) return ffmpegInstance;
  if (ffmpegLoading) return ffmpegLoading;

  ffmpegLoading = (async () => {
    let ffmpeg = new FFmpeg();
    onStatus?.(ffMsg('FFmpeg motoru yükleniyor…', 'Loading FFmpeg engine…'));

    if (ffmpegCanUseMt()) {
      let mtUrls: CoreUrls | null = null;
      try {
        mtUrls = await acquireCoreUrls(true);
        await loadInto(ffmpeg, mtUrls);
        ffmpegInstance = ffmpeg;
        if (import.meta.env.DEV) console.info('[QA-DIAG] ffmpeg-mt loaded (crossOriginIsolated=true)');
        return ffmpeg;
      } catch (err) {
        if (mtUrls) revokeCoreUrls(mtUrls);
        try {
          ffmpeg.terminate();
        } catch {
          /* ignore */
        }
        ffmpeg = new FFmpeg();
        if (import.meta.env.DEV) console.warn('[QA-DIAG] ffmpeg-mt load failed, using single-thread:', err);
      }
    }

    let stUrls: CoreUrls | null = null;
    try {
      stUrls = await acquireCoreUrls(false);
      await loadInto(ffmpeg, stUrls);
      ffmpegInstance = ffmpeg;
      return ffmpeg;
    } catch (err) {
      if (stUrls) revokeCoreUrls(stUrls);
      const detail = err instanceof Error ? err.message : String(err);
      throw new Error(
        ffMsg(
          `FFmpeg çekirdeği yüklenemedi (eksik codec / ağ engeli): ${detail}. Uygulamayı yeniden kurun veya internet bağlantısını kontrol edin.`,
          `Failed to load FFmpeg core (missing codec / network blocked): ${detail}. Reinstall the app or check your connection.`
        )
      );
    }
  })();

  try {
    return await ffmpegLoading;
  } catch (err) {
    ffmpegLoading = null;
    throw err;
  }
}

/**
 * K-6: Serializes all auxiliary WASM FFmpeg jobs (VideoExtras, MediaConverters, AudioPro)
 * through the shared singleton queue so concurrent `new FFmpeg()` instances never OOM mobile WebView.
 */
export function runQueuedWasmFfmpeg<T>(
  task: (ffmpeg: FFmpeg) => Promise<T>,
  onStatus?: (msg: string) => void
): Promise<T> {
  return enqueueFfmpegJob(async () => {
    const ff = await getFFmpeg(onStatus);
    return await task(ff);
  });
}

export function buildColorFilterPresetStr(preset: string | undefined): string | null {
  if (!preset || preset === 'orig' || preset === 'none') return null;
  switch (preset) {
    case 'cinema':
    case 'cinematic':
      return 'eq=contrast=1.14:saturation=0.88:brightness=-0.02,colorbalance=rs=-0.04:bs=0.06:rh=0.05:bh=-0.04';
    case 'vintage':
      return 'eq=contrast=0.94:saturation=0.72:brightness=0.03,colorbalance=rs=0.08:gs=0.03:bs=-0.08';
    case 'warm':
      return 'colorbalance=rs=0.09:rm=0.06:rh=0.04:bs=-0.07:bm=-0.05';
    case 'cold':
    case 'cool':
      return 'colorbalance=bs=0.10:bm=0.06:bh=0.05:rs=-0.06:rm=-0.04';
    case 'bw':
    case 'noir':
      return 'hue=s=0,eq=contrast=1.15';
    case 'film':
      return 'eq=contrast=1.10:saturation=0.92:gamma=1.05,colorbalance=gs=0.03:bh=-0.03';
    case 'retro':
      return 'eq=contrast=1.08:saturation=1.18,colorbalance=rs=0.06:gm=-0.04:bs=0.05';
    case 'vivid':
      return 'eq=contrast=1.14:saturation=1.38';
    default:
      return null;
  }
}

function parseTimestampToSeconds(raw: string): number {
  const s = raw.trim();
  if (!s) return 0;
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  const parts = s.split(':').map((p) => Number(p.trim()));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function safeExt(file: PickedFile, fallback: string): string {
  const clean = (file.ext || fallback).replace(/[^a-z0-9]/gi, '').toLowerCase();
  return clean || fallback;
}

async function execSingle(
  ffmpegOrLoader: FFmpeg | (() => Promise<FFmpeg>),
  args: string[],
  inputFiles: Array<{name: string; blob: Blob}>,
  outputNames: string[],
  onProgress?: (ratio: number) => void,
  signal?: AbortSignal
): Promise<Array<{name: string; blob: Blob}>> {
  if (signal?.aborted) throw new Error('Cancelled');
  const cmdSummary = summarizeFfmpegCommand(args);

  // Prefer native multi-core Android FFmpeg process when available; fall back only when binary/codec unavailable
  if (hasNativeFfmpeg()) {
    const nativeCtrl = new AbortController();
    const nativeLines: string[] = [];
    let stallTimer: ReturnType<typeof setTimeout> | null = null;
    let maxTimer: ReturnType<typeof setTimeout> | null = null;
    let timedOutReason: 'stall' | 'max' | null = null;
    const resetNativeStall = () => {
      if (stallTimer !== null) clearTimeout(stallTimer);
      stallTimer = setTimeout(() => {
        timedOutReason = 'stall';
        nativeCtrl.abort();
      }, 120_000);
    };
    const onParentAbort = () => nativeCtrl.abort();
    signal?.addEventListener('abort', onParentAbort, {once: true});
    resetNativeStall();
    maxTimer = setTimeout(() => {
      timedOutReason = 'max';
      nativeCtrl.abort();
    }, 15 * 60 * 1000);

    try {
      const nativeOutputs = await runNativeFfmpeg({
        args,
        inputFiles,
        outputNames,
        onProgress: (r) => {
          resetNativeStall();
          onProgress?.(r);
        },
        onLine: (line) => {
          if (line) {
            nativeLines.push(line);
            if (nativeLines.length > 40) nativeLines.shift();
          }
          resetNativeStall();
        },
        signal: nativeCtrl.signal,
      });
      if (import.meta.env.DEV) console.info(`[QA-DIAG] native ffmpeg rc=0 outs=${nativeOutputs.length}`);
      return nativeOutputs;
    } catch (nativeErr) {
      if (signal?.aborted) {
        throw new Error('Cancelled');
      }
      if (timedOutReason) {
        const msg = ffMsg(
          'FFmpeg işlemi ilerleme durduğu için zaman aşımına uğradı.',
          'FFmpeg operation stalled and timed out.'
        );
        const code = timedOutReason === 'max' ? 'FFMPEG_MAX_TIMEOUT' : 'FFMPEG_STALL_TIMEOUT';
        recordAdminError({
          level: 'error',
          source: 'ffmpeg',
          code,
          engine: 'native',
          stage: 'execSingle',
          message: msg,
          command: cmdSummary,
          logTail: nativeLines.slice(-24),
        });
        throw new FfmpegCodedError(msg, {
          code,
          engine: 'native',
          stage: 'execSingle',
          command: cmdSummary,
          logTail: nativeLines.slice(-24),
          recordedInAdminLog: true,
        });
      }
      if (nativeErr instanceof Error && nativeErr.message === 'Cancelled') {
        throw new Error('Cancelled');
      }
      const nErr = nativeErr instanceof NativeFfmpegError ? nativeErr : null;
      const combinedTail = nErr?.logTail?.length ? nErr.logTail : nativeLines;
      const errMsg = nativeErr instanceof Error ? nativeErr.message : String(nativeErr ?? '');
      const isLinkerErr =
        Boolean(nErr?.isLinkerError) ||
        isNativeFfmpegLinkerErrorText(`${errMsg}\n${combinedTail.join('\n')}`);
      const canFallbackWasm =
        isLinkerErr ||
        Boolean(nErr?.isBinaryMissing) ||
        /unknown encoder|unknown decoder|decoder .* not found|encoder .* not found|no such filter|protocol not found/i.test(
          `${errMsg}\n${combinedTail.join('\n')}`
        );
      if (!canFallbackWasm) {
        const msg = describeFfmpegFailure(combinedTail, 'FFmpeg işlemi tamamlanamadı.', nErr?.rc);
        const code = classifyFfmpegFailureCode(combinedTail, errMsg, nErr?.rc);
        recordAdminError({
          level: 'error',
          source: 'ffmpeg',
          code,
          engine: 'native',
          stage: 'execSingle',
          rc: nErr?.rc,
          message: msg,
          command: cmdSummary,
          logTail: combinedTail.slice(-24),
        });
        throw new FfmpegCodedError(msg, {
          code,
          rc: nErr?.rc,
          engine: 'native',
          stage: 'execSingle',
          command: cmdSummary,
          logTail: combinedTail.slice(-24),
          recordedInAdminLog: true,
        });
      }
      if (isLinkerErr) {
        recordAdminError({
          level: 'warn',
          source: 'native',
          code: 'FFMPEG_NATIVE_LINK_ERR',
          engine: 'native',
          stage: 'execSingle:native_to_wasm_fallback',
          rc: nErr?.rc ?? 1,
          message: errMsg || 'Native FFmpeg dynamic linker error — falling back to WASM',
          command: cmdSummary,
          logTail: combinedTail.slice(-16),
        });
      }
      if (import.meta.env.DEV) console.warn('[QA-DIAG] native ffmpeg fallback to WASM:', nativeErr);
    } finally {
      if (stallTimer !== null) clearTimeout(stallTimer);
      if (maxTimer !== null) clearTimeout(maxTimer);
      signal?.removeEventListener('abort', onParentAbort);
    }
  }

  const ffmpeg = typeof ffmpegOrLoader === 'function' ? await ffmpegOrLoader() : ffmpegOrLoader;
  if (signal?.aborted) throw new Error('Cancelled');

  const logTail: string[] = [];
  const logHandler = ({message}: {message: string}) => {
    if (message) {
      logTail.push(message);
      if (logTail.length > 40) logTail.shift();
    }
  };
  const progressHandler = ({progress}: {progress: number}) => {
    if (Number.isFinite(progress)) {
      onProgress?.(Math.min(0.98, Math.max(0.05, progress)));
    }
  };
  const onAbort = () => {
    terminateFFmpegInstance();
  };

  ffmpeg.on('log', logHandler);
  ffmpeg.on('progress', progressHandler);
  signal?.addEventListener('abort', onAbort, {once: true});

  try {
    for (const f of inputFiles) {
      if (signal?.aborted) throw new Error('Cancelled');
      assertLocalFfmpegFileSize(f.blob, f.name);
      await ffmpeg.writeFile(f.name, await fetchFile(f.blob));
    }
    if (signal?.aborted) throw new Error('Cancelled');

    const exitCode = await execFfmpegWithWatchdog(ffmpeg as unknown as StudioFfmpegLike, args, {
      stallTimeoutMs: 180_000,
      maxTotalTimeoutMs: 45 * 60 * 1000,
      signal,
      stage: 'execSingle',
      recentLogs: logTail,
    });
    if (signal?.aborted) throw new Error('Cancelled');
    if (exitCode !== 0) {
      const msg = describeFfmpegFailure(logTail, 'FFmpeg işlemi tamamlanamadı.', exitCode);
      const code = classifyFfmpegFailureCode(logTail, msg, exitCode);
      recordAdminError({
        level: 'error',
        source: 'ffmpeg',
        code,
        engine: 'wasm',
        stage: 'execSingle',
        rc: exitCode,
        message: msg,
        command: cmdSummary,
        logTail: logTail.slice(-24),
      });
      throw new FfmpegCodedError(msg, {
        code,
        rc: exitCode,
        engine: 'wasm',
        stage: 'execSingle',
        command: cmdSummary,
        logTail: logTail.slice(-24),
        recordedInAdminLog: true,
      });
    }

    const outputs: Array<{name: string; blob: Blob}> = [];
    for (const outName of outputNames) {
      const data = await ffmpeg.readFile(outName);
      const uint8 =
        data instanceof Uint8Array ? new Uint8Array(data) : new TextEncoder().encode(String(data));
      if (uint8.byteLength === 0) {
        const msg = describeFfmpegFailure(logTail, 'FFmpeg boş çıktı üretti (0 bayt).');
        recordAdminError({
          level: 'error',
          source: 'ffmpeg',
          code: 'FFMPEG_EMPTY_OUTPUT',
          engine: 'wasm',
          stage: 'execSingle',
          message: msg,
          command: cmdSummary,
          logTail: logTail.slice(-24),
        });
        throw new FfmpegCodedError(msg, {
          code: 'FFMPEG_EMPTY_OUTPUT',
          engine: 'wasm',
          stage: 'execSingle',
          command: cmdSummary,
          logTail: logTail.slice(-24),
          recordedInAdminLog: true,
        });
      }
      const ext = outName.includes('.') ? outName.split('.').pop()! : '';
      outputs.push({
        name: outName,
        blob: new Blob([uint8], {type: mimeFromExt(ext)}),
      });
    }
    return outputs;
  } finally {
    signal?.removeEventListener('abort', onAbort);
    if (ffmpegInstance === ffmpeg && ffmpeg.loaded) {
      ffmpeg.off('log', logHandler);
      ffmpeg.off('progress', progressHandler);
      for (const f of inputFiles) {
        await ffmpeg.deleteFile(f.name).catch(() => {});
      }
      for (const outName of outputNames) {
        await ffmpeg.deleteFile(outName).catch(() => {});
      }
    }
  }
}

async function probeStreamInfo(
  ffmpeg: StudioFfmpegLike | null,
  inputName: string
): Promise<{durationSec: number; hasAudio: boolean; width: number; height: number; sampleRate: number}> {
  if (!ffmpeg || !ffmpeg.loaded) {
    return {durationSec: 0, hasAudio: false, width: 0, height: 0, sampleRate: 44100};
  }
  let durationSec = 0;
  let hasAudio = false;
  let width = 0;
  let height = 0;
  let sampleRate = 44100;
  const logHandler = ({message}: {message: string}) => {
    const m = message.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
    if (m) {
      durationSec = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
    }
    if (/Stream\s+#\d+:\d+.*Audio:/i.test(message)) {
      hasAudio = true;
      const srMatch = message.match(/,\s*(\d{4,6})\s*Hz\b/i);
      if (srMatch) {
        const parsed = Number(srMatch[1]);
        if (Number.isFinite(parsed) && parsed >= 8000 && parsed <= 192000) {
          sampleRate = parsed;
        }
      }
    }
    if (/Stream\s+#\d+:\d+.*Video:/i.test(message)) {
      const dm = message.match(/,\s*(\d{2,5})x(\d{2,5})\b/);
      if (dm) {
        width = Number(dm[1]);
        height = Number(dm[2]);
      }
    }
  };
  ffmpeg.on('log', logHandler);
  try {
    await ffmpeg.exec(['-i', inputName]).catch(() => {});
  } finally {
    ffmpeg.off('log', logHandler);
  }
  return {durationSec, hasAudio, width, height, sampleRate};
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array | null {
  const idx = dataUrl.indexOf(',');
  if (idx < 0) return null;
  try {
    const bstr = atob(dataUrl.slice(idx + 1));
    const arr = new Uint8Array(bstr.length);
    for (let i = 0; i < bstr.length; i++) arr[i] = bstr.charCodeAt(i);
    return arr;
  } catch {
    return null;
  }
}

function makeEven(n: number): number {
  return Math.max(2, Math.round(n / 2) * 2);
}

async function probeVideoDimensionsLite(blob: Blob): Promise<{width: number; height: number}> {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    return {width: 1280, height: 720};
  }
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const video = document.createElement('video');
    let settled = false;
    const finish = (w: number, h: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      resolve({width: makeEven(w || 1280), height: makeEven(h || 720)});
    };
    const timer = setTimeout(() => finish(1280, 720), 3500);
    video.preload = 'metadata';
    video.muted = true;
    video.onloadedmetadata = () => finish(video.videoWidth, video.videoHeight);
    video.onerror = () => finish(1280, 720);
    video.src = url;
  });
}

async function probeVideoDurationLite(blob: Blob): Promise<number> {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    return 0;
  }
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const video = document.createElement('video');
    let settled = false;
    const finish = (dur: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(dur) && dur > 0 ? dur : 0);
    };
    const timer = setTimeout(() => finish(video.duration || 0), 2500);
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.onloadedmetadata = () => finish(video.duration);
    video.onerror = () => finish(0);
    video.src = url;
  });
}

export interface TargetMbVideoPlan {
  targetMb: number;
  durationSec: number;
  totalKbps: number;
  audioKbps: number;
  videoKbps: number;
  maxrateKbps: number;
  bufsizeKbps: number;
  autoScaleHeight: 720 | 480 | null;
}

export function computeTargetMbVideoPlan(
  targetMb: number,
  durationSec?: number
): TargetMbVideoPlan {
  const safeTargetMb = Math.max(0.5, Number.isFinite(targetMb) ? targetMb : 10);
  const safeDuration =
    typeof durationSec === 'number' && Number.isFinite(durationSec) && durationSec > 0.5
      ? durationSec
      : 60;
  // Reserve ~6% muxing/container overhead so output stays safely within targetMb
  const usableKilobits = safeTargetMb * 8192 * 0.94;
  const totalKbps = Math.max(200, Math.floor(usableKilobits / safeDuration));
  const audioKbps = totalKbps >= 900 ? 128 : 96;
  const videoKbps = Math.max(150, Math.min(25000, Math.floor(totalKbps - audioKbps)));
  const maxrateKbps = Math.max(videoKbps, Math.round(videoKbps * 1.15));
  const bufsizeKbps = Math.max(videoKbps * 2, Math.round(videoKbps * 2));
  let autoScaleHeight: 720 | 480 | null = null;
  if (videoKbps < 450) {
    autoScaleHeight = 480;
  } else if (videoKbps < 900) {
    autoScaleHeight = 720;
  }
  return {
    targetMb: safeTargetMb,
    durationSec: safeDuration,
    totalKbps,
    audioKbps,
    videoKbps,
    maxrateKbps,
    bufsizeKbps,
    autoScaleHeight,
  };
}

async function probeVideoHasAudioLite(blob: Blob): Promise<{hasAudio: boolean; durationSec: number}> {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    return {hasAudio: true, durationSec: 0};
  }
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const video = document.createElement('video') as HTMLVideoElement & {
      mozHasAudio?: boolean;
      audioTracks?: {length: number};
      webkitAudioDecodedByteCount?: number;
    };
    let settled = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    const finish = (hasAudio: boolean, durationSec: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (pollTimer) clearInterval(pollTimer);
      video.onloadedmetadata = null;
      video.onended = null;
      video.onerror = null;
      try {
        video.pause();
      } catch {
        // ignore
      }
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      resolve({
        hasAudio,
        durationSec: Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0,
      });
    };
    const timer = setTimeout(() => finish(true, video.duration || 0), 3500);
    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;
    video.onloadedmetadata = () => {
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
      if (typeof video.mozHasAudio === 'boolean') {
        finish(video.mozHasAudio, dur);
        return;
      }
      if (video.audioTracks && typeof video.audioTracks.length === 'number') {
        finish(video.audioTracks.length > 0, dur);
        return;
      }
      if ('webkitAudioDecodedByteCount' in video) {
        if ((video.webkitAudioDecodedByteCount ?? 0) > 0) {
          finish(true, dur);
          return;
        }
        const startedAt = Date.now();
        video.onended = () => {
          finish((video.webkitAudioDecodedByteCount ?? 0) > 0, dur);
        };
        const playPromise = video.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => finish(true, dur));
        }
        pollTimer = setInterval(() => {
          if ((video.webkitAudioDecodedByteCount ?? 0) > 0) {
            finish(true, dur);
          } else if ((video.currentTime > 0 && Date.now() - startedAt >= 250) || Date.now() - startedAt >= 900) {
            finish(false, dur);
          }
        }, 60);
        return;
      }
      finish(true, dur);
    };
    video.onerror = () => finish(true, 0);
    video.src = url;
  });
}

async function probeAudioDurationLite(blob: Blob): Promise<number> {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    return 0;
  }
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const audio = document.createElement('audio');
    let settled = false;
    const finish = (dur: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      audio.onloadedmetadata = null;
      audio.onerror = null;
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(dur) && dur > 0 ? dur : 0);
    };
    const timer = setTimeout(() => finish(0), 1500);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => finish(audio.duration);
    audio.onerror = () => finish(0);
    audio.src = url;
  });
}

/**
 * Optional typed export options accepted by `runLocalFfmpegTool` in addition to
 * legacy `Record<string, string>` payloads. Supports passing `fxClips` directly
 * or serialized as `fxClipsJson`.
 */
export interface VideoEditOptions {
  fxClips?: TimelineFxClip[];
  fxClipsJson?: string;
  [key: string]: string | TimelineFxClip[] | undefined;
}

/**
 * Appends `:enable='...'` to timeline-compatible FFmpeg filters when `enableExpr` is set.
 */
function withEnable(filter: string, enableExpr?: string): string {
  if (!enableExpr) return filter;
  return `${filter}:enable='${enableExpr}'`;
}

/**
 * Reusable Visual FX pre-filter builder for all 89 active CapCut/Morph presets.
 *
 * When `enableExpr` is provided (timeline FX clip mode), only timeline-editing
 * compatible filters (`eq`, `colorbalance`, `hue`, `unsharp`, `gblur`, `noise`,
 * `drawbox`, `drawgrid`, `vignette`, `rgbashift`, `tblend`) are emitted here;
 * geometry/scaling presets (`shake`, `zoom_pulse`, `zoom_burst`, `fisheye`,
 * `pixelate`, `mosaic`, `funny_big_stretch`) are deferred to
 * `appendVisualFxPostPasses` so they compose cleanly via timed `overlay`.
 */
export function buildVisualFxPreFilters(
  preset: VideoVisualFxPreset,
  intensity: number,
  enableExpr?: string
): string[] {
  if (!preset || preset === 'none') return [];
  const k = Math.max(0.1, Math.min(1, (Number(intensity) || 75) / 100));
  const f: string[] = [];
  const en = (flt: string) => withEnable(flt, enableExpr);

  switch (preset) {
    // ── Legacy v1.3.77 Presets (31 active) ───────────────────────────────────
    case 'vhs':
      f.push(
        en(`eq=contrast=${(1 + 0.18 * k).toFixed(2)}:saturation=${(1 + 0.3 * k).toFixed(2)}`),
        en(`colorbalance=rs=${(0.14 * k).toFixed(2)}:bs=${(-0.1 * k).toFixed(2)}`),
        en(`noise=alls=${Math.round(8 + 14 * k)}:allf=t+u`)
      );
      break;
    case 'glitch': {
      const pxShift = Math.max(2, Math.round(7 * k));
      f.push(
        en(`eq=contrast=${(1 + 0.25 * k).toFixed(2)}:saturation=${(1 + 0.42 * k).toFixed(2)}`),
        en(`rgbashift=rh=${pxShift}:bh=${-pxShift}`)
      );
      break;
    }
    case 'cinema_grain':
      f.push(
        en(`eq=contrast=${(1 + 0.14 * k).toFixed(2)}:saturation=${(1 - 0.14 * k).toFixed(2)}`),
        en(`noise=alls=${Math.round(6 + 12 * k)}:allf=t`),
        en(`drawbox=x=0:y=0:w=iw:h=trunc(ih*${(0.085 * k).toFixed(3)}):color=black@0.95:t=fill`),
        en(`drawbox=x=0:y=ih-trunc(ih*${(0.085 * k).toFixed(3)}):w=iw:h=trunc(ih*${(0.085 * k).toFixed(3)}):color=black@0.95:t=fill`)
      );
      break;
    case 'neon_glow':
      f.push(
        en(`eq=brightness=${(0.06 * k).toFixed(2)}:contrast=${(1 + 0.22 * k).toFixed(2)}:saturation=${(1 + 0.65 * k).toFixed(2)}`)
      );
      break;
    case 'dreamy':
      f.push(
        en(`eq=brightness=${(0.1 * k).toFixed(2)}:contrast=${(1 - 0.08 * k).toFixed(2)}:saturation=${(1 + 0.2 * k).toFixed(2)}`),
        en(`gblur=sigma=${(0.8 + 1.8 * k).toFixed(2)}`)
      );
      break;
    case 'shake':
      if (!enableExpr) {
        f.push(
          `crop='trunc(iw*0.92/2)*2':'trunc(ih*0.92/2)*2':'(iw-ow)/2+sin(t*22)*iw*${(0.018 * k).toFixed(3)}':'(ih-oh)/2+cos(t*19)*ih*${(0.018 * k).toFixed(3)}'`
        );
      }
      break;
    case 'zoom_pulse':
      f.push(en(`eq=contrast=${(1 + 0.12 * k).toFixed(2)}:saturation=${(1 + 0.18 * k).toFixed(2)}`));
      if (!enableExpr) {
        f.push(`crop='trunc(iw/${(1 + 0.12 * k).toFixed(2)}/2)*2':'trunc(ih/${(1 + 0.12 * k).toFixed(2)}/2)*2'`);
      }
      break;
    case 'fisheye':
      f.push(en(`eq=contrast=${(1 + 0.14 * k).toFixed(2)}:saturation=${(1 + 0.1 * k).toFixed(2)}`));
      if (!enableExpr) {
        f.push(`lenscorrection=k1=${(-0.22 * k).toFixed(3)}:k2=${(-0.08 * k).toFixed(3)}`);
      }
      break;
    case 'crt':
      f.push(
        en(`eq=contrast=${(1 + 0.2 * k).toFixed(2)}:saturation=${(1 + 0.15 * k).toFixed(2)}:brightness=${(-0.04 * k).toFixed(2)}`),
        en(`drawgrid=w=0:h=4:t=1:c=black@${(0.32 * k).toFixed(2)}`)
      );
      break;
    case 'duotone':
      f.push(
        en(`hue=s=${Math.max(0.05, 1 - 0.85 * k).toFixed(2)}`),
        en(`colorbalance=rs=${(0.35 * k).toFixed(2)}:gs=${(-0.1 * k).toFixed(2)}:bs=${(0.28 * k).toFixed(2)}:rh=${(0.25 * k).toFixed(2)}:bh=${(0.3 * k).toFixed(2)}`),
        en(`eq=contrast=${(1 + 0.28 * k).toFixed(2)}`)
      );
      break;
    case 'hdr_4k':
      f.push(
        en(`unsharp=5:5:${(0.85 * k).toFixed(2)}:5:5:0.0`),
        en(`eq=contrast=${(1 + 0.24 * k).toFixed(2)}:saturation=${(1 + 0.34 * k).toFixed(2)}:brightness=${(0.04 * k).toFixed(2)}`)
      );
      break;
    case 'strobe_flash':
      f.push(
        en(`eq=contrast=${(1 + 0.16 * k).toFixed(2)}:brightness='if(lt(mod(t,0.52),0.09),${(0.38 * k).toFixed(2)},0)':eval=frame`)
      );
      break;
    case 'light_leak':
      f.push(
        en(`eq=brightness=${(0.06 * k).toFixed(2)}:saturation=${(1 + 0.24 * k).toFixed(2)}`),
        en(`colorbalance=rs=${(0.28 * k).toFixed(2)}:gs=${(0.08 * k).toFixed(2)}:bs=${(-0.14 * k).toFixed(2)}:rh=${(0.32 * k).toFixed(2)}:gh=${(0.1 * k).toFixed(2)}`)
      );
      break;
    case 'radial_blur':
      f.push(
        en(`eq=contrast=${(1 + 0.12 * k).toFixed(2)}:saturation=${(1 + 0.14 * k).toFixed(2)}`),
        en(`vignette=PI/${(3.2 - 0.8 * k).toFixed(2)}`),
        en(`unsharp=5:5:${(0.55 * k).toFixed(2)}:3:3:0`)
      );
      break;
    case 'gothic_dark':
      f.push(
        en(`eq=brightness=${(-0.14 * k).toFixed(2)}:contrast=${(1 + 0.36 * k).toFixed(2)}:saturation=${Math.max(0.2, 1 - 0.52 * k).toFixed(2)}`),
        en(`colorbalance=bs=${(0.14 * k).toFixed(2)}:rs=${(-0.08 * k).toFixed(2)}`),
        en(`vignette=PI/${(2.6 - 0.5 * k).toFixed(2)}`)
      );
      break;
    case 'vintage_film':
      f.push(
        en(`colorbalance=rs=${(0.24 * k).toFixed(2)}:gs=${(0.12 * k).toFixed(2)}:bs=${(-0.22 * k).toFixed(2)}:rm=${(0.14 * k).toFixed(2)}:bm=${(-0.16 * k).toFixed(2)}`),
        en(`eq=contrast=${(1 + 0.18 * k).toFixed(2)}:brightness=${(-0.04 * k).toFixed(2)}:saturation=${Math.max(0.35, 1 - 0.38 * k).toFixed(2)}`),
        en(`noise=alls=${Math.round(7 + 12 * k)}:allf=t`),
        en('vignette=PI/3.0')
      );
      break;
    case 'bw':
      f.push(
        en('hue=s=0'),
        en(`eq=contrast=${(1 + 0.12 * k).toFixed(2)}:brightness=${(0.02 * k).toFixed(2)}`)
      );
      break;
    case 'sepia':
      f.push(
        en(`colorbalance=rs=${(0.3 * k).toFixed(2)}:gs=${(0.14 * k).toFixed(2)}:bs=${(-0.26 * k).toFixed(2)}:rm=${(0.18 * k).toFixed(2)}:gm=${(0.06 * k).toFixed(2)}:bm=${(-0.18 * k).toFixed(2)}`),
        en(`eq=contrast=${(1 + 0.08 * k).toFixed(2)}:brightness=${(-0.04 * k).toFixed(2)}:saturation=${Math.max(0.3, 1 - 0.22 * k).toFixed(2)}`)
      );
      break;
    case 'warm_glow':
      f.push(
        en(`eq=brightness=${(0.06 * k).toFixed(2)}:contrast=${(1 + 0.08 * k).toFixed(2)}:saturation=${(1 + 0.35 * k).toFixed(2)}`),
        en(`colorbalance=rs=${(0.22 * k).toFixed(2)}:gs=${(0.08 * k).toFixed(2)}:bs=${(-0.18 * k).toFixed(2)}:rh=${(0.16 * k).toFixed(2)}:gh=${(0.06 * k).toFixed(2)}:bh=${(-0.12 * k).toFixed(2)}`),
        en(`unsharp=5:5:${(0.7 * k).toFixed(2)}:5:5:0.0`)
      );
      break;
    case 'cool_mint':
      f.push(
        en(`eq=contrast=${(1 + 0.1 * k).toFixed(2)}:saturation=${(1 + 0.3 * k).toFixed(2)}:brightness=${(0.03 * k).toFixed(2)}`),
        en(`colorbalance=rs=${(-0.16 * k).toFixed(2)}:gs=${(0.18 * k).toFixed(2)}:bs=${(0.24 * k).toFixed(2)}:rh=${(-0.1 * k).toFixed(2)}:gh=${(0.12 * k).toFixed(2)}:bh=${(0.2 * k).toFixed(2)}`)
      );
      break;
    case 'sunset':
      f.push(
        en(`eq=brightness=${(0.05 * k).toFixed(2)}:contrast=${(1 + 0.12 * k).toFixed(2)}:saturation=${(1 + 0.4 * k).toFixed(2)}`),
        en(`colorbalance=rs=${(0.34 * k).toFixed(2)}:gs=${(0.12 * k).toFixed(2)}:bs=${(-0.3 * k).toFixed(2)}:rm=${(0.2 * k).toFixed(2)}:gm=${(0.04 * k).toFixed(2)}:bm=${(-0.2 * k).toFixed(2)}:rh=${(0.26 * k).toFixed(2)}:gh=${(0.08 * k).toFixed(2)}:bh=${(-0.18 * k).toFixed(2)}`),
        en(`vignette=PI/${(3.4 - 0.7 * k).toFixed(2)}`)
      );
      break;
    case 'pixelate': {
      if (!enableExpr) {
        const div = Math.max(3, Math.round(3 + 9 * k));
        f.push(
          `scale=w='trunc(iw/${div}/2)*2':h='trunc(ih/${div}/2)*2':flags=neighbor`,
          `scale=w='iw*${div}':h='ih*${div}':flags=neighbor`
        );
      }
      break;
    }
    case 'vignette':
      f.push(
        en(`eq=contrast=${(1 + 0.06 * k).toFixed(2)}`),
        en(`vignette=PI/${(3.4 - 1.4 * k).toFixed(2)}`)
      );
      break;
    case 'sharpen':
      f.push(
        en(`unsharp=5:5:${(0.5 + 1.6 * k).toFixed(2)}:5:5:0.0`),
        en(`eq=contrast=${(1 + 0.08 * k).toFixed(2)}`)
      );
      break;
    case 'fire_glow':
      f.push(
        en(`eq=brightness='(${(0.04 * k).toFixed(3)}+${(0.05 * k).toFixed(3)}*sin(t*9))':contrast=${(1 + 0.12 * k).toFixed(2)}:saturation=${(1 + 0.5 * k).toFixed(2)}:eval=frame`),
        en(`colorbalance=rs=${(0.3 * k).toFixed(2)}:gs=${(0.1 * k).toFixed(2)}:bs=${(-0.24 * k).toFixed(2)}:rm=${(0.2 * k).toFixed(2)}:gm=${(0.06 * k).toFixed(2)}:bm=${(-0.2 * k).toFixed(2)}:rh=${(0.24 * k).toFixed(2)}:bh=${(-0.18 * k).toFixed(2)}`)
      );
      break;

    // ── Pack06 Opening & Closing (4) ─────────────────────────────────────────
    case 'open_fade_bars':
      f.push(
        en(`eq=contrast=${(1 + 0.08 * k).toFixed(2)}`),
        en(`drawbox=x=0:y=0:w=iw:h=trunc(ih*${(0.14 * k).toFixed(3)}):color=black@0.92:t=fill`),
        en(`drawbox=x=0:y=ih-trunc(ih*${(0.14 * k).toFixed(3)}):w=iw:h=trunc(ih*${(0.14 * k).toFixed(3)}):color=black@0.92:t=fill`)
      );
      break;
    case 'open_cinema_bars':
      f.push(
        en(`eq=contrast=${(1 + 0.12 * k).toFixed(2)}:saturation=${(1 - 0.06 * k).toFixed(2)}`),
        en(`drawbox=x=0:y=0:w=iw:h=trunc(ih*${(0.12 * k).toFixed(3)}):color=black@1.0:t=fill`),
        en(`drawbox=x=0:y=ih-trunc(ih*${(0.12 * k).toFixed(3)}):w=iw:h=trunc(ih*${(0.12 * k).toFixed(3)}):color=black@1.0:t=fill`)
      );
      break;
    case 'open_iris':
      f.push(
        en(`eq=contrast=${(1 + 0.08 * k).toFixed(2)}`),
        en(`vignette=angle=PI/${(2.4 - 0.9 * k).toFixed(2)}`)
      );
      break;
    case 'close_curtain':
      f.push(
        en(`eq=brightness=${(-0.08 * k).toFixed(2)}:contrast=${(1 + 0.1 * k).toFixed(2)}`),
        en(`drawbox=x=0:y=0:w=trunc(iw*${(0.16 * k).toFixed(3)}):h=ih:color=black@0.95:t=fill`),
        en(`drawbox=x=iw-trunc(iw*${(0.16 * k).toFixed(3)}):y=0:w=trunc(iw*${(0.16 * k).toFixed(3)}):h=ih:color=black@0.95:t=fill`)
      );
      break;

    // ── Pack06 Lens (4) ──────────────────────────────────────────────────────
    case 'lens_flare':
      f.push(
        en(`eq=brightness=${(0.08 * k).toFixed(2)}:contrast=${(1 + 0.06 * k).toFixed(2)}:saturation=${(1 + 0.22 * k).toFixed(2)}`),
        en(`colorbalance=rh=${(0.24 * k).toFixed(2)}:gh=${(0.16 * k).toFixed(2)}:bh=${(-0.08 * k).toFixed(2)}`)
      );
      break;
    case 'tilt_shift':
      f.push(
        en(`eq=saturation=${(1 + 0.3 * k).toFixed(2)}:contrast=${(1 + 0.16 * k).toFixed(2)}`)
      );
      break;
    case 'zoom_burst':
      f.push(
        en(`eq=contrast=${(1 + 0.18 * k).toFixed(2)}:saturation=${(1 + 0.18 * k).toFixed(2)}`),
        en(`vignette=PI/${(3.3 - 0.8 * k).toFixed(2)}`)
      );
      if (!enableExpr) {
        f.push(`crop='trunc(iw/${(1 + 0.16 * k).toFixed(2)}/2)*2':'trunc(ih/${(1 + 0.16 * k).toFixed(2)}/2)*2'`);
      }
      break;
    case 'anamorphic':
      f.push(
        en(`eq=contrast=${(1 + 0.16 * k).toFixed(2)}:saturation=${(1 + 0.12 * k).toFixed(2)}`),
        en(`colorbalance=bs=${(0.16 * k).toFixed(2)}:bm=${(0.12 * k).toFixed(2)}:rh=${(0.1 * k).toFixed(2)}`),
        en(`drawbox=x=0:y=0:w=iw:h=trunc(ih*${(0.11 * k).toFixed(3)}):color=black@1.0:t=fill`),
        en(`drawbox=x=0:y=ih-trunc(ih*${(0.11 * k).toFixed(3)}):w=iw:h=trunc(ih*${(0.11 * k).toFixed(3)}):color=black@1.0:t=fill`)
      );
      break;

    // ── Pack06 Light (3) ─────────────────────────────────────────────────────
    case 'star_sparkle':
      f.push(
        en(`eq=brightness=${(0.08 * k).toFixed(2)}:contrast=${(1 + 0.12 * k).toFixed(2)}:saturation=${(1 + 0.18 * k).toFixed(2)}`)
      );
      break;
    case 'prism_light': {
      const shift = Math.max(2, Math.round(6 * k));
      f.push(
        en(`eq=saturation=${(1 + 0.38 * k).toFixed(2)}:contrast=${(1 + 0.12 * k).toFixed(2)}`),
        en(`rgbashift=rh=${shift}:rv=${Math.round(shift * 0.5)}:bh=${-shift}:bv=${-Math.round(shift * 0.5)}`)
      );
      break;
    }
    case 'golden_hour':
      f.push(
        en(`eq=brightness=${(0.06 * k).toFixed(2)}:contrast=${(1 + 0.08 * k).toFixed(2)}:saturation=${(1 + 0.36 * k).toFixed(2)}`),
        en(`colorbalance=rs=${(0.28 * k).toFixed(2)}:gs=${(0.14 * k).toFixed(2)}:bs=${(-0.22 * k).toFixed(2)}:rm=${(0.2 * k).toFixed(2)}:gm=${(0.1 * k).toFixed(2)}:bm=${(-0.18 * k).toFixed(2)}:rh=${(0.22 * k).toFixed(2)}:gh=${(0.12 * k).toFixed(2)}:bh=${(-0.14 * k).toFixed(2)}`)
      );
      break;

    // ── Pack06 Retro & Film (4) ──────────────────────────────────────────────
    case 'retro_8mm':
      f.push(
        en(`colorbalance=rs=${(0.28 * k).toFixed(2)}:gs=${(0.12 * k).toFixed(2)}:bs=${(-0.26 * k).toFixed(2)}:rm=${(0.16 * k).toFixed(2)}:bm=${(-0.18 * k).toFixed(2)}`),
        en(`eq=contrast=${(1 + 0.22 * k).toFixed(2)}:brightness='(${(-0.05 * k).toFixed(3)}+${(0.03 * k).toFixed(3)}*sin(t*18))':saturation=${Math.max(0.3, 1 - 0.32 * k).toFixed(2)}:eval=frame`),
        en(`noise=alls=${Math.round(10 + 16 * k)}:allf=t+u`),
        en(`vignette=PI/${(2.8 - 0.5 * k).toFixed(2)}`)
      );
      break;
    case 'film_noir':
      f.push(
        en('hue=s=0'),
        en(`eq=contrast=${(1 + 0.45 * k).toFixed(2)}:brightness=${(-0.07 * k).toFixed(2)}`),
        en(`vignette=PI/${(2.5 - 0.5 * k).toFixed(2)}`)
      );
      break;
    case 'polaroid':
      f.push(
        en(`colorbalance=rs=${(0.18 * k).toFixed(2)}:gs=${(0.1 * k).toFixed(2)}:bs=${(-0.14 * k).toFixed(2)}:rh=${(0.12 * k).toFixed(2)}`),
        en(`eq=contrast=${(1 + 0.08 * k).toFixed(2)}:brightness=${(0.05 * k).toFixed(2)}:saturation=${(1 + 0.12 * k).toFixed(2)}`),
        en(`drawbox=x=0:y=0:w=iw:h=ih:color=white@0.85:t=${Math.max(4, Math.round(10 * k))}`)
      );
      break;
    case 'kodak_warm':
      f.push(
        en(`colorbalance=rs=${(0.2 * k).toFixed(2)}:gs=${(0.08 * k).toFixed(2)}:bs=${(-0.14 * k).toFixed(2)}:rm=${(0.14 * k).toFixed(2)}:bm=${(-0.1 * k).toFixed(2)}`),
        en(`eq=contrast=${(1 + 0.15 * k).toFixed(2)}:saturation=${(1 + 0.22 * k).toFixed(2)}:brightness=${(0.03 * k).toFixed(2)}`),
        en(`noise=alls=${Math.round(4 + 7 * k)}:allf=t`)
      );
      break;

    // ── Pack06 Party & Night (4) ─────────────────────────────────────────────
    case 'party_disco':
      f.push(
        en(`hue=h='t*${Math.round(70 + 60 * k)}':s=${(1 + 0.45 * k).toFixed(2)}`),
        en(`eq=contrast=${(1 + 0.18 * k).toFixed(2)}`)
      );
      break;
    case 'party_strobe_rgb':
      f.push(
        en(`hue=h='t*${Math.round(140 + 90 * k)}':s=${(1 + 0.52 * k).toFixed(2)}`),
        en(`eq=contrast=${(1 + 0.22 * k).toFixed(2)}:brightness='if(lt(mod(t,0.42),0.08),${(0.32 * k).toFixed(2)},0)':eval=frame`)
      );
      break;
    case 'night_vision':
      f.push(
        en('hue=s=0.15'),
        en(`colorbalance=rs=${(-0.35 * k).toFixed(2)}:gs=${(0.55 * k).toFixed(2)}:bs=${(-0.35 * k).toFixed(2)}:rm=${(-0.3 * k).toFixed(2)}:gm=${(0.45 * k).toFixed(2)}:bm=${(-0.3 * k).toFixed(2)}`),
        en(`eq=contrast=${(1 + 0.24 * k).toFixed(2)}:brightness=${(-0.04 * k).toFixed(2)}`),
        en(`noise=alls=${Math.round(10 + 18 * k)}:allf=t+u`),
        en(`drawgrid=w=0:h=4:t=1:c=black@${(0.25 * k).toFixed(2)}`),
        en(`vignette=PI/${(2.6 - 0.5 * k).toFixed(2)}`)
      );
      break;
    case 'night_cyber':
      f.push(
        en(`eq=brightness=${(-0.07 * k).toFixed(2)}:contrast=${(1 + 0.28 * k).toFixed(2)}:saturation=${(1 + 0.55 * k).toFixed(2)}`),
        en(`colorbalance=rs=${(0.18 * k).toFixed(2)}:gs=${(-0.14 * k).toFixed(2)}:bs=${(0.34 * k).toFixed(2)}:rh=${(0.22 * k).toFixed(2)}:bh=${(0.28 * k).toFixed(2)}`)
      );
      break;

    // ── Pack06 Vlog & Travel (4) ─────────────────────────────────────────────
    case 'vlog_fresh':
      f.push(
        en(`eq=brightness=${(0.06 * k).toFixed(2)}:contrast=${(1 + 0.07 * k).toFixed(2)}:saturation=${(1 + 0.2 * k).toFixed(2)}`),
        en(`unsharp=5:5:${(0.45 * k).toFixed(2)}:5:5:0.0`)
      );
      break;
    case 'vlog_pastel':
      f.push(
        en(`eq=brightness=${(0.09 * k).toFixed(2)}:contrast=${(1 - 0.08 * k).toFixed(2)}:saturation=${(1 + 0.16 * k).toFixed(2)}`),
        en(`colorbalance=rs=${(0.12 * k).toFixed(2)}:gs=${(0.04 * k).toFixed(2)}:bs=${(0.08 * k).toFixed(2)}`)
      );
      break;
    case 'travel_teal_orange':
      f.push(
        en(`eq=contrast=${(1 + 0.18 * k).toFixed(2)}:saturation=${(1 + 0.34 * k).toFixed(2)}`),
        en(`colorbalance=rs=${(-0.22 * k).toFixed(2)}:gs=${(0.08 * k).toFixed(2)}:bs=${(0.24 * k).toFixed(2)}:rh=${(0.28 * k).toFixed(2)}:gh=${(0.1 * k).toFixed(2)}:bh=${(-0.22 * k).toFixed(2)}`)
      );
      break;
    case 'travel_tropical':
      f.push(
        en(`eq=brightness=${(0.05 * k).toFixed(2)}:contrast=${(1 + 0.12 * k).toFixed(2)}:saturation=${(1 + 0.44 * k).toFixed(2)}`),
        en(`colorbalance=rs=${(-0.08 * k).toFixed(2)}:gs=${(0.16 * k).toFixed(2)}:bs=${(0.18 * k).toFixed(2)}:rh=${(0.14 * k).toFixed(2)}`)
      );
      break;

    // ── Pack06 Anime & Cartoon (2) ───────────────────────────────────────────
    case 'anime_vivid':
      f.push(
        en(`eq=contrast=${(1 + 0.24 * k).toFixed(2)}:saturation=${(1 + 0.65 * k).toFixed(2)}:brightness=${(0.05 * k).toFixed(2)}`),
        en(`unsharp=5:5:${(1.1 * k).toFixed(2)}:5:5:0.0`)
      );
      break;
    case 'comic_ink':
      f.push(
        en(`eq=contrast=${(1 + 0.42 * k).toFixed(2)}:saturation=${(1 + 0.32 * k).toFixed(2)}:brightness=${(0.04 * k).toFixed(2)}`),
        en(`unsharp=5:5:${(1.3 * k).toFixed(2)}:5:5:0.0`)
      );
      break;

    // ── Pack06 Blur (3) ──────────────────────────────────────────────────────
    case 'bg_soft_blur':
      // Approximation: full-frame soft blur (true background-only blur requires person segmentation)
      f.push(
        en(`gblur=sigma=${(1.5 + 4.5 * k).toFixed(2)}`),
        en(`eq=brightness=${(0.03 * k).toFixed(2)}`)
      );
      break;
    case 'motion_blur_fx':
      f.push(
        en('tblend=all_mode=average'),
        en(`gblur=sigma=${(0.6 + 1.4 * k).toFixed(2)}`),
        en(`eq=contrast=${(1 + 0.06 * k).toFixed(2)}`)
      );
      break;
    case 'spin_blur':
      f.push(
        en(`gblur=sigma=${(1.0 + 2.5 * k).toFixed(2)}`),
        en(`vignette=PI/${(3.0 - 0.7 * k).toFixed(2)}`),
        en(`eq=contrast=${(1 + 0.08 * k).toFixed(2)}`)
      );
      break;

    // ── Pack06 Glitch / Distortion (4) ───────────────────────────────────────
    case 'mosaic': {
      if (!enableExpr) {
        const div = Math.max(4, Math.round(5 + 12 * k));
        f.push(
          `scale=w='trunc(iw/${div}/2)*2':h='trunc(ih/${div}/2)*2':flags=neighbor`,
          `scale=w='iw*${div}':h='ih*${div}':flags=neighbor`
        );
      }
      break;
    }
    case 'chromatic_aberration': {
      const sh = Math.max(2, Math.round(9 * k));
      f.push(
        en(`rgbashift=rh=${sh}:rv=${Math.round(sh * 0.35)}:bh=${-sh}:bv=${-Math.round(sh * 0.35)}`),
        en(`eq=contrast=${(1 + 0.16 * k).toFixed(2)}:saturation=${(1 + 0.32 * k).toFixed(2)}`)
      );
      break;
    }
    case 'rgb_wave': {
      const sh = Math.max(2, Math.round(7 * k));
      f.push(
        en(`hue=h='sin(t*4.5)*${Math.round(28 * k)}':s=${(1 + 0.42 * k).toFixed(2)}`),
        en(`rgbashift=rh=${sh}:bh=${-sh}`),
        en(`eq=contrast=${(1 + 0.18 * k).toFixed(2)}`)
      );
      break;
    }

    // ── Pack06 Color & Food (3) ──────────────────────────────────────────────
    case 'color_shift':
      f.push(
        en(`hue=h=${(48 * k).toFixed(1)}:s=${(1 + 0.35 * k).toFixed(2)}`),
        en(`eq=contrast=${(1 + 0.1 * k).toFixed(2)}`)
      );
      break;
    case 'food_vivid':
      f.push(
        en(`eq=saturation=${(1 + 0.48 * k).toFixed(2)}:contrast=${(1 + 0.14 * k).toFixed(2)}:brightness=${(0.05 * k).toFixed(2)}`),
        en(`colorbalance=rs=${(0.12 * k).toFixed(2)}:gs=${(0.05 * k).toFixed(2)}:bs=${(-0.1 * k).toFixed(2)}`),
        en(`unsharp=5:5:${(0.75 * k).toFixed(2)}:5:5:0.0`)
      );
      break;
    case 'food_warm_crispy':
      f.push(
        en(`colorbalance=rs=${(0.2 * k).toFixed(2)}:gs=${(0.1 * k).toFixed(2)}:bs=${(-0.18 * k).toFixed(2)}:rh=${(0.16 * k).toFixed(2)}`),
        en(`eq=saturation=${(1 + 0.42 * k).toFixed(2)}:contrast=${(1 + 0.16 * k).toFixed(2)}:brightness=${(0.04 * k).toFixed(2)}`),
        en(`unsharp=5:5:${(0.95 * k).toFixed(2)}:5:5:0.0`)
      );
      break;

    // ── Pack06 Screens (3) ───────────────────────────────────────────────────
    case 'screen_cctv':
      f.push(
        en(`hue=s=${Math.max(0.15, 1 - 0.72 * k).toFixed(2)}`),
        en(`colorbalance=rs=${(-0.14 * k).toFixed(2)}:gs=${(0.24 * k).toFixed(2)}:bs=${(-0.12 * k).toFixed(2)}`),
        en(`eq=contrast=${(1 + 0.28 * k).toFixed(2)}:brightness=${(-0.05 * k).toFixed(2)}`),
        en(`noise=alls=${Math.round(12 + 20 * k)}:allf=t+u`),
        en(`drawgrid=w=0:h=4:t=1:c=black@${(0.3 * k).toFixed(2)}`),
        en(`vignette=PI/${(2.7 - 0.5 * k).toFixed(2)}`)
      );
      break;
    case 'screen_tv_static':
      f.push(
        en(`hue=s=${Math.max(0.25, 1 - 0.5 * k).toFixed(2)}`),
        en(`eq=contrast=${(1 + 0.3 * k).toFixed(2)}:brightness=${(-0.04 * k).toFixed(2)}`),
        en(`noise=alls=${Math.round(22 + 38 * k)}:allf=t+u`),
        en(`drawgrid=w=0:h=3:t=1:c=white@${(0.18 * k).toFixed(2)}`)
      );
      break;
    case 'screen_phone_frame':
      f.push(
        en(`eq=contrast=${(1 + 0.08 * k).toFixed(2)}:saturation=${(1 + 0.08 * k).toFixed(2)}`),
        en(`drawbox=x=0:y=0:w=iw:h=ih:color=black@0.95:t=${Math.max(6, Math.round(14 * k))}`),
        en(`drawbox=x=trunc(iw*0.36):y=0:w=trunc(iw*0.28):h=${Math.max(12, Math.round(24 * k))}:color=black@0.98:t=fill`)
      );
      break;

    // ── Pack06 Fire & Smoke (4) ──────────────────────────────────────────────
    case 'fire_flame':
      f.push(
        en(`eq=brightness='(${(0.05 * k).toFixed(3)}+${(0.06 * k).toFixed(3)}*sin(t*13))':contrast=${(1 + 0.16 * k).toFixed(2)}:saturation=${(1 + 0.58 * k).toFixed(2)}:eval=frame`),
        en(`colorbalance=rs=${(0.38 * k).toFixed(2)}:gs=${(0.12 * k).toFixed(2)}:bs=${(-0.32 * k).toFixed(2)}:rh=${(0.3 * k).toFixed(2)}:gh=${(0.08 * k).toFixed(2)}:bh=${(-0.24 * k).toFixed(2)}`)
      );
      break;
    case 'fire_smoke':
      f.push(
        en(`eq=brightness=${(-0.04 * k).toFixed(2)}:contrast=${(1 - 0.08 * k).toFixed(2)}:saturation=${Math.max(0.45, 1 - 0.22 * k).toFixed(2)}`)
      );
      break;
    case 'fire_fog':
      f.push(
        en(`eq=brightness=${(0.09 * k).toFixed(2)}:contrast=${(1 - 0.14 * k).toFixed(2)}:saturation=${Math.max(0.45, 1 - 0.24 * k).toFixed(2)}`)
      );
      break;
    case 'fire_spark':
      f.push(
        en(`eq=contrast=${(1 + 0.16 * k).toFixed(2)}:saturation=${(1 + 0.32 * k).toFixed(2)}:brightness=${(0.05 * k).toFixed(2)}`),
        en(`colorbalance=rs=${(0.18 * k).toFixed(2)}:gs=${(0.08 * k).toFixed(2)}:bs=${(-0.14 * k).toFixed(2)}`)
      );
      break;

    // ── Pack06 Weather & Particles (5) ───────────────────────────────────────
    case 'weather_lightning':
      f.push(
        en(`eq=contrast=${(1 + 0.24 * k).toFixed(2)}:saturation=${Math.max(0.55, 1 - 0.15 * k).toFixed(2)}:brightness='if(lt(mod(t,1.9),0.07),${(0.55 * k).toFixed(2)},if(between(mod(t,1.9),0.12,0.17),${(0.38 * k).toFixed(2)},${(-0.05 * k).toFixed(2)}))':eval=frame`),
        en(`colorbalance=bs=${(0.16 * k).toFixed(2)}:rs=${(-0.08 * k).toFixed(2)}`)
      );
      break;
    case 'weather_leaves':
      // Approximation: warm autumn color grade + subtle warm bokeh/particle bloom in post pass
      f.push(
        en(`colorbalance=rs=${(0.24 * k).toFixed(2)}:gs=${(0.1 * k).toFixed(2)}:bs=${(-0.2 * k).toFixed(2)}`),
        en(`eq=saturation=${(1 + 0.22 * k).toFixed(2)}:contrast=${(1 + 0.06 * k).toFixed(2)}`)
      );
      break;
    case 'weather_petals':
      // Approximation: soft rose tint + subtle bright petal speckle in post pass
      f.push(
        en(`colorbalance=rs=${(0.16 * k).toFixed(2)}:gs=${(-0.04 * k).toFixed(2)}:bs=${(0.1 * k).toFixed(2)}`),
        en(`eq=brightness=${(0.05 * k).toFixed(2)}:saturation=${(1 + 0.18 * k).toFixed(2)}`)
      );
      break;
    case 'weather_butterflies':
      // Approximation: vibrant lavender-warm grade + subtle sparkle speckle in post pass
      f.push(
        en(`colorbalance=rs=${(0.12 * k).toFixed(2)}:bs=${(0.18 * k).toFixed(2)}`),
        en(`eq=brightness=${(0.05 * k).toFixed(2)}:saturation=${(1 + 0.22 * k).toFixed(2)}`)
      );
      break;
    case 'weather_hearts':
      // Approximation: warm pink-rose grade + soft bloom/speckle in post pass
      f.push(
        en(`colorbalance=rs=${(0.22 * k).toFixed(2)}:gs=${(-0.06 * k).toFixed(2)}:bs=${(0.12 * k).toFixed(2)}`),
        en(`eq=brightness=${(0.05 * k).toFixed(2)}:saturation=${(1 + 0.24 * k).toFixed(2)}`)
      );
      break;

    // ── Pack06 Dance / Love / Funny / Gaming / Seasonal (6) ──────────────────
    case 'dance_speed_lines':
      f.push(
        en(`eq=contrast=${(1 + 0.2 * k).toFixed(2)}:saturation=${(1 + 0.28 * k).toFixed(2)}:brightness='(${(0.02 * k).toFixed(3)}+${(0.08 * k).toFixed(3)}*pow(max(0,sin(t*10)),4))':eval=frame`),
        en(`vignette=PI/${(2.7 - 0.6 * k).toFixed(2)}`),
        en(`unsharp=5:5:${(0.8 * k).toFixed(2)}:5:5:0.0`)
      );
      break;
    case 'love_pink_glow':
      f.push(
        en(`eq=brightness=${(0.07 * k).toFixed(2)}:saturation=${(1 + 0.32 * k).toFixed(2)}`),
        en(`colorbalance=rs=${(0.26 * k).toFixed(2)}:gs=${(-0.08 * k).toFixed(2)}:bs=${(0.18 * k).toFixed(2)}:rh=${(0.22 * k).toFixed(2)}:bh=${(0.14 * k).toFixed(2)}`)
      );
      break;
    case 'funny_big_stretch':
      f.push(en(`eq=contrast=${(1 + 0.1 * k).toFixed(2)}:saturation=${(1 + 0.22 * k).toFixed(2)}`));
      if (!enableExpr) {
        // Approximation: comical barrel distortion in global pre-filter mode
        f.push(`lenscorrection=k1=${(-0.34 * k).toFixed(3)}:k2=${(0.14 * k).toFixed(3)}`);
      }
      break;
    case 'gaming_hud_glow':
      f.push(
        en(`eq=contrast=${(1 + 0.24 * k).toFixed(2)}:saturation=${(1 + 0.48 * k).toFixed(2)}:brightness=${(0.04 * k).toFixed(2)}`),
        en(`colorbalance=rs=${(-0.14 * k).toFixed(2)}:gs=${(0.16 * k).toFixed(2)}:bs=${(0.28 * k).toFixed(2)}`),
        en(`unsharp=5:5:${(0.85 * k).toFixed(2)}:5:5:0.0`),
        en(`drawbox=x=12:y=12:w=iw-24:h=ih-24:color=0x22D3EE@${(0.55 * k).toFixed(2)}:t=3`)
      );
      break;
    case 'seasonal_christmas':
      f.push(
        en(`eq=contrast=${(1 + 0.14 * k).toFixed(2)}:saturation=${(1 + 0.28 * k).toFixed(2)}:brightness=${(0.05 * k).toFixed(2)}`),
        en(`colorbalance=rs=${(0.18 * k).toFixed(2)}:gs=${(0.06 * k).toFixed(2)}:bs=${(-0.08 * k).toFixed(2)}`)
      );
      break;
    case 'seasonal_halloween':
      f.push(
        en(`eq=brightness=${(-0.12 * k).toFixed(2)}:contrast=${(1 + 0.36 * k).toFixed(2)}:saturation=${(1 + 0.18 * k).toFixed(2)}`),
        en(`colorbalance=rs=${(0.32 * k).toFixed(2)}:gs=${(-0.06 * k).toFixed(2)}:bs=${(-0.22 * k).toFixed(2)}:rh=${(0.24 * k).toFixed(2)}`),
        en(`vignette=PI/${(2.4 - 0.5 * k).toFixed(2)}`)
      );
      break;

    // ── Pack06 Body & Photo Effects (4 — honest approximations) ──────────────
    case 'body_glow_outline':
      // Approximation (requiresSegmentation): high-sat cyber boost + full-frame edgedetect neon glow in post pass
      f.push(
        en(`eq=contrast=${(1 + 0.2 * k).toFixed(2)}:saturation=${(1 + 0.45 * k).toFixed(2)}:brightness=${(0.04 * k).toFixed(2)}`)
      );
      break;
    case 'body_motion_trail':
      // Approximation (requiresSegmentation): full-frame temporal average ghost trail
      f.push(
        en('tblend=all_mode=average'),
        en(`eq=contrast=${(1 + 0.12 * k).toFixed(2)}:saturation=${(1 + 0.2 * k).toFixed(2)}`)
      );
      break;
    case 'photo_oil_paint':
      // Approximation (no on-device AI diffusion): smooth blur + painterly high-saturation contrast + crisp edges
      f.push(
        en(`gblur=sigma=${(0.9 + 1.4 * k).toFixed(2)}`),
        en(`eq=contrast=${(1 + 0.3 * k).toFixed(2)}:saturation=${(1 + 0.55 * k).toFixed(2)}`),
        en(`unsharp=5:5:${(1.1 * k).toFixed(2)}:5:5:0.0`)
      );
      break;
    case 'photo_sketch':
      // Approximation: high-contrast monochrome base + inverted edge-sketch blend in post pass
      f.push(
        en('hue=s=0'),
        en(`eq=contrast=${(1 + 0.55 * k).toFixed(2)}:brightness=${(0.1 * k).toFixed(2)}`)
      );
      break;

    default:
      break;
  }
  return f;
}

/**
 * Reusable Visual FX post-frame complex filter pass builder (multi-input blends,
 * clones, splits, tilt-shift, particle/bloom overlays, and timed geometry passes).
 *
 * When `enableExpr` is provided, every pass blends/overlays with `:enable='${enableExpr}'`
 * so multiple stacked FX clips compose cleanly in order at their exact timeline windows.
 */
export function appendVisualFxPostPasses(
  lines: string[],
  curPad: string,
  preset: VideoVisualFxPreset,
  intensity: number,
  padPrefix: string,
  enableExpr?: string,
  dims?: {outW: number; outH: number}
): string {
  if (!preset || preset === 'none') return curPad;
  const k = Math.max(0.1, Math.min(1, (Number(intensity) || 75) / 100));
  const p = padPrefix;
  const enOpt = enableExpr ? `:enable='${enableExpr}'` : '';
  const outW = dims ? makeEven(dims.outW) : 0;
  const outH = dims ? makeEven(dims.outH) : 0;
  const halfW = outW > 0 ? makeEven(Math.max(2, Math.floor(outW / 2))) : 0;
  const halfH = outH > 0 ? makeEven(Math.max(2, Math.floor(outH / 2))) : 0;

  // Helper to wrap a geometry/split sub-chain with timed overlay when enableExpr is active
  const wrapGeometryPass = (buildFxBranch: (srcPad: string, dstPad: string) => void): string => {
    if (!enableExpr) {
      const dst = `${p}out`;
      buildFxBranch(curPad, dst);
      return dst;
    }
    lines.push(`[${curPad}]split=2[${p}gbase][${p}gsrc]`);
    buildFxBranch(`${p}gsrc`, `${p}gfx`);
    lines.push(`[${p}gbase][${p}gfx]overlay=0:0:enable='${enableExpr}'[${p}gout]`);
    return `${p}gout`;
  };

  switch (preset) {
    // ── Legacy Special Post-Passes ───────────────────────────────────────────
    case 'neon_glow':
    case 'night_cyber': {
      const nk = Math.max(0.15, k);
      const useHalf = halfW >= 160 && halfH >= 160;
      const blurChain = useHalf
        ? `scale=${halfW}:${halfH},gblur=sigma=${((4 + 8 * nk) * 0.55).toFixed(1)},eq=brightness=${(0.1 * nk).toFixed(2)}:saturation=${(1.35 + 0.45 * nk).toFixed(2)},scale=${outW}:${outH}`
        : `gblur=sigma=${(4 + 8 * nk).toFixed(1)},eq=brightness=${(0.1 * nk).toFixed(2)}:saturation=${(1.35 + 0.45 * nk).toFixed(2)}`;
      lines.push(`[${curPad}]split=2[${p}ngbase][${p}ngsrc]`);
      lines.push(`[${p}ngsrc]${blurChain}[${p}ngbloom]`);
      lines.push(
        `[${p}ngbase][${p}ngbloom]blend=all_mode=screen:all_opacity=${(0.32 + 0.36 * nk).toFixed(2)}${enOpt}[${p}neon]`
      );
      return `${p}neon`;
    }
    case 'invert': {
      lines.push(`[${curPad}]split=2[${p}ivbase][${p}ivsrc]`);
      lines.push(`[${p}ivsrc]negate[${p}ivneg]`);
      lines.push(
        `[${p}ivbase][${p}ivneg]blend=all_mode=normal:all_opacity=${k.toFixed(2)}${enOpt}[${p}inv]`
      );
      return `${p}inv`;
    }
    case 'sparkle':
    case 'star_sparkle': {
      const sk = Math.max(0.15, k);
      const useHalf = halfW >= 160 && halfH >= 160;
      const sparkleChain = useHalf
        ? `scale=${halfW}:${halfH},gblur=sigma=${((2 + 4 * sk) * 0.55).toFixed(1)},eq=brightness=${(0.22 * sk).toFixed(2)}:saturation=${Math.max(0.25, 1 - 0.6 * sk).toFixed(2)}:contrast=${(1 + 0.15 * sk).toFixed(2)},scale=${outW}:${outH}`
        : `gblur=sigma=${(2 + 4 * sk).toFixed(1)},eq=brightness=${(0.22 * sk).toFixed(2)}:saturation=${Math.max(0.25, 1 - 0.6 * sk).toFixed(2)}:contrast=${(1 + 0.15 * sk).toFixed(2)}`;
      lines.push(`[${curPad}]split=2[${p}spbase][${p}spsrc]`);
      lines.push(`[${p}spsrc]${sparkleChain}[${p}spbloom]`);
      lines.push(
        `[${p}spbase][${p}spbloom]blend=all_mode=screen:all_opacity=${(0.22 + 0.38 * sk).toFixed(2)}${enOpt}[${p}spark]`
      );
      return `${p}spark`;
    }
    case 'rain': {
      const rk = Math.max(0.15, k);
      const useHalf = halfW >= 160 && halfH >= 160;
      const rainChain = useHalf
        ? `scale=${halfW}:${halfH},noise=alls=${Math.round(20 + 28 * rk)}:allf=t+u,eq=brightness=${(0.14 * rk).toFixed(2)}:saturation=0.55,gblur=sigma=0.5,scale=${outW}:${outH}`
        : `noise=alls=${Math.round(20 + 28 * rk)}:allf=t+u,eq=brightness=${(0.14 * rk).toFixed(2)}:saturation=0.55,gblur=sigma=0.6`;
      lines.push(`[${curPad}]split=2[${p}rnbase][${p}rnsrc]`);
      lines.push(`[${p}rnsrc]${rainChain}[${p}rnrain]`);
      lines.push(
        `[${p}rnbase][${p}rnrain]blend=all_mode=screen:all_opacity=${(0.16 + 0.2 * rk).toFixed(2)}${enOpt}[${p}rain]`
      );
      return `${p}rain`;
    }
    case 'snow':
    case 'seasonal_christmas': {
      const snk = Math.max(0.15, k);
      const useHalf = halfW >= 160 && halfH >= 160;
      const snowChain = useHalf
        ? `scale=${halfW}:${halfH},noise=alls=100:allf=t,lutrgb=r='if(gt(val,185),255,0)':g='if(gt(val,185),255,0)':b='if(gt(val,185),255,0)',gblur=sigma=0.5,scale=${outW}:${outH}`
        : `noise=alls=100:allf=t,lutrgb=r='if(gt(val,185),255,0)':g='if(gt(val,185),255,0)':b='if(gt(val,185),255,0)',gblur=sigma=0.8`;
      lines.push(`[${curPad}]split=2[${p}snbase][${p}snsrc]`);
      lines.push(`[${p}snsrc]${snowChain}[${p}snsnow]`);
      lines.push(
        `[${p}snbase][${p}snsnow]blend=all_mode=screen:all_opacity=${(0.26 + 0.38 * snk).toFixed(2)}${enOpt}[${p}snow]`
      );
      return `${p}snow`;
    }
    case 'bokeh':
    case 'lens_flare':
    case 'love_pink_glow': {
      const bk = Math.max(0.15, k);
      const useHalf = halfW >= 160 && halfH >= 160;
      const bokehChain = useHalf
        ? `scale=${halfW}:${halfH},gblur=sigma=${((8 + 10 * bk) * 0.55).toFixed(1)},eq=brightness=${(0.26 * bk).toFixed(2)}:contrast=${(1 + 0.22 * bk).toFixed(2)}:saturation=${(1 + 0.22 * bk).toFixed(2)},scale=${outW}:${outH}`
        : `gblur=sigma=${(8 + 10 * bk).toFixed(1)},eq=brightness=${(0.26 * bk).toFixed(2)}:contrast=${(1 + 0.22 * bk).toFixed(2)}:saturation=${(1 + 0.22 * bk).toFixed(2)}`;
      lines.push(`[${curPad}]split=2[${p}bkbase][${p}bksrc]`);
      lines.push(`[${p}bksrc]${bokehChain}[${p}bkbloom]`);
      lines.push(
        `[${p}bkbase][${p}bkbloom]blend=all_mode=screen:all_opacity=${(0.24 + 0.34 * bk).toFixed(2)}${enOpt}[${p}bokeh]`
      );
      return `${p}bokeh`;
    }
    case 'mirror': {
      return wrapGeometryPass((src, dst) => {
        const cropW = halfW > 0 ? String(halfW) : `'trunc(iw/2/2)*2'`;
        const cropH = outH > 0 ? String(outH) : 'ih';
        const scaleTail = outW > 0 ? `,scale=${outW}:${outH}` : '';
        lines.push(`[${src}]split=2[${p}ml][${p}mr]`);
        lines.push(`[${p}ml]crop=${cropW}:${cropH}:0:0[${p}mlc]`);
        lines.push(`[${p}mr]crop=${cropW}:${cropH}:0:0,hflip[${p}mrc]`);
        lines.push(`[${p}mlc][${p}mrc]hstack=inputs=2${scaleTail}[${dst}]`);
      });
    }

    // ── Pack06 Clone / Split-Screen / Kaleidoscope Passes ────────────────────
    case 'clone_split_2': {
      return wrapGeometryPass((src, dst) => {
        const sw = halfW > 0 ? String(halfW) : `'trunc(iw/2/2)*2'`;
        const sh = outH > 0 ? String(outH) : 'ih';
        const scaleTail = outW > 0 ? `,scale=${outW}:${outH}` : '';
        lines.push(`[${src}]split=2[${p}c2a][${p}c2b]`);
        lines.push(`[${p}c2a]scale=${sw}:${sh}[${p}c2as]`);
        lines.push(`[${p}c2b]scale=${sw}:${sh}[${p}c2bs]`);
        lines.push(`[${p}c2as][${p}c2bs]hstack=inputs=2${scaleTail}[${dst}]`);
      });
    }
    case 'clone_grid_4': {
      return wrapGeometryPass((src, dst) => {
        const sw = halfW > 0 ? String(halfW) : `'trunc(iw/2/2)*2'`;
        const sh = halfH > 0 ? String(halfH) : `'trunc(ih/2/2)*2'`;
        const scaleTail = outW > 0 ? `,scale=${outW}:${outH}` : '';
        lines.push(`[${src}]scale=${sw}:${sh},split=4[${p}q1][${p}q2][${p}q3][${p}q4]`);
        lines.push(`[${p}q1][${p}q2]hstack=inputs=2[${p}qtop]`);
        lines.push(`[${p}q3][${p}q4]hstack=inputs=2[${p}qbot]`);
        lines.push(`[${p}qtop][${p}qbot]vstack=inputs=2${scaleTail}[${dst}]`);
      });
    }
    case 'clone_mirror_v': {
      return wrapGeometryPass((src, dst) => {
        const cw = outW > 0 ? String(outW) : 'iw';
        const ch = halfH > 0 ? String(halfH) : `'trunc(ih/2/2)*2'`;
        const scaleTail = outW > 0 ? `,scale=${outW}:${outH}` : '';
        lines.push(`[${src}]split=2[${p}mt][${p}mb]`);
        lines.push(`[${p}mt]crop=${cw}:${ch}:0:0[${p}mtc]`);
        lines.push(`[${p}mb]crop=${cw}:${ch}:0:0,vflip[${p}mbc]`);
        lines.push(`[${p}mtc][${p}mbc]vstack=inputs=2${scaleTail}[${dst}]`);
      });
    }
    case 'kaleidoscope': {
      // Approximation: 4-way mirrored quad symmetry (hflip + vflip) for kaleidoscope
      return wrapGeometryPass((src, dst) => {
        const sw = halfW > 0 ? String(halfW) : `'trunc(iw/2/2)*2'`;
        const sh = halfH > 0 ? String(halfH) : `'trunc(ih/2/2)*2'`;
        const scaleTail = outW > 0 ? `,scale=${outW}:${outH}` : '';
        lines.push(`[${src}]scale=${sw}:${sh},split=4[${p}k1][${p}k2][${p}k3][${p}k4]`);
        lines.push(`[${p}k2]hflip[${p}k2f]`);
        lines.push(`[${p}k3]vflip[${p}k3f]`);
        lines.push(`[${p}k4]hflip,vflip[${p}k4f]`);
        lines.push(`[${p}k1][${p}k2f]hstack=inputs=2[${p}ktop]`);
        lines.push(`[${p}k3f][${p}k4f]hstack=inputs=2[${p}kbot]`);
        lines.push(`[${p}ktop][${p}kbot]vstack=inputs=2${scaleTail}[${dst}]`);
      });
    }

    // ── Pack06 Tilt-Shift (blurred top/bottom bands over sharp center) ───────
    case 'tilt_shift': {
      return wrapGeometryPass((src, dst) => {
        const bandH = outH > 0 ? makeEven(Math.max(4, Math.round(outH * (0.24 + 0.08 * k)))) : 0;
        const cw = outW > 0 ? String(outW) : 'iw';
        const ch = bandH > 0 ? String(bandH) : `'trunc(ih*${(0.24 + 0.08 * k).toFixed(2)}/2)*2'`;
        const blurRad = Math.max(4, Math.round(6 + 10 * k));
        lines.push(`[${src}]split=3[${p}tsbase][${p}tstop][${p}tsbot]`);
        lines.push(`[${p}tstop]crop=${cw}:${ch}:0:0,boxblur=${blurRad}:2[${p}tstopb]`);
        lines.push(`[${p}tsbot]crop=${cw}:${ch}:0:ih-${ch},boxblur=${blurRad}:2[${p}tsbotb]`);
        lines.push(`[${p}tsbase][${p}tstopb]overlay=0:0[${p}tsm]`);
        lines.push(`[${p}tsm][${p}tsbotb]overlay=0:H-h[${dst}]`);
      });
    }

    // ── Pack06 Smoke / Fog / Sparks / Particle Approximations ────────────────
    case 'fire_smoke':
    case 'fire_fog': {
      const isFog = preset === 'fire_fog';
      const useHalf = halfW >= 160 && halfH >= 160;
      const sigma = isFog ? 9 + 8 * k : 6 + 6 * k;
      const smokeChain = useHalf
        ? `scale=${halfW}:${halfH},noise=alls=${Math.round(14 + 18 * k)}:allf=t,gblur=sigma=${(sigma * 0.55).toFixed(1)},eq=brightness=${((isFog ? 0.28 : 0.14) * k).toFixed(2)}:saturation=0.15,scale=${outW}:${outH}`
        : `noise=alls=${Math.round(14 + 18 * k)}:allf=t,gblur=sigma=${sigma.toFixed(1)},eq=brightness=${((isFog ? 0.28 : 0.14) * k).toFixed(2)}:saturation=0.15`;
      lines.push(`[${curPad}]split=2[${p}smbase][${p}smsrc]`);
      lines.push(`[${p}smsrc]${smokeChain}[${p}smhaze]`);
      lines.push(
        `[${p}smbase][${p}smhaze]blend=all_mode=screen:all_opacity=${((isFog ? 0.34 : 0.24) * k).toFixed(2)}${enOpt}[${p}smout]`
      );
      return `${p}smout`;
    }
    case 'fire_spark':
    case 'weather_leaves':
    case 'weather_petals':
    case 'weather_butterflies':
    case 'weather_hearts': {
      // Approximation: thresholded warm/tinted animated speckle particles screened over frame
      const pk = Math.max(0.15, k);
      const rScale = preset === 'weather_butterflies' ? 190 : 255;
      const gScale = preset === 'fire_spark' || preset === 'weather_leaves' ? 175 : 150;
      const bScale = preset === 'weather_petals' || preset === 'weather_hearts' || preset === 'weather_butterflies' ? 210 : 60;
      const useHalf = halfW >= 160 && halfH >= 160;
      const partChain = useHalf
        ? `scale=${halfW}:${halfH},noise=alls=100:allf=t,lutrgb=r='if(gt(val,205),${rScale},0)':g='if(gt(val,205),${gScale},0)':b='if(gt(val,205),${bScale},0)',gblur=sigma=0.7,scale=${outW}:${outH}`
        : `noise=alls=100:allf=t,lutrgb=r='if(gt(val,205),${rScale},0)':g='if(gt(val,205),${gScale},0)':b='if(gt(val,205),${bScale},0)',gblur=sigma=1.1`;
      lines.push(`[${curPad}]split=2[${p}ptbase][${p}ptsrc]`);
      lines.push(`[${p}ptsrc]${partChain}[${p}ptfx]`);
      lines.push(
        `[${p}ptbase][${p}ptfx]blend=all_mode=screen:all_opacity=${(0.24 + 0.36 * pk).toFixed(2)}${enOpt}[${p}ptout]`
      );
      return `${p}ptout`;
    }

    // ── Pack06 Comic / Body Outline / Photo Sketch Edge Passes ───────────────
    case 'comic_ink': {
      lines.push(`[${curPad}]split=2[${p}cmbase][${p}cmsrc]`);
      lines.push(`[${p}cmsrc]edgedetect=low=0.12:high=0.32:mode=wires,negate[${p}cmedge]`);
      lines.push(
        `[${p}cmbase][${p}cmedge]blend=all_mode=multiply:all_opacity=${(0.32 + 0.4 * k).toFixed(2)}${enOpt}[${p}cmout]`
      );
      return `${p}cmout`;
    }
    case 'body_glow_outline': {
      // Approximation (requiresSegmentation): full-frame edgedetect neon-purple glow screened over video
      lines.push(`[${curPad}]split=2[${p}bgbase][${p}bgsrc]`);
      lines.push(
        `[${p}bgsrc]edgedetect=low=0.1:high=0.28:mode=wires,colorbalance=rs=0.55:gs=-0.25:bs=0.75,gblur=sigma=${(1.2 + 2.2 * k).toFixed(1)}[${p}bgedge]`
      );
      lines.push(
        `[${p}bgbase][${p}bgedge]blend=all_mode=screen:all_opacity=${(0.38 + 0.42 * k).toFixed(2)}${enOpt}[${p}bgout]`
      );
      return `${p}bgout`;
    }
    case 'photo_sketch': {
      // Approximation: monochrome inverted Sobel/Canny wires blended over high-contrast B&W
      lines.push(`[${curPad}]split=2[${p}skbase][${p}sksrc]`);
      lines.push(`[${p}sksrc]edgedetect=low=0.08:high=0.24:mode=wires,negate[${p}skedge]`);
      lines.push(
        `[${p}skbase][${p}skedge]blend=all_mode=multiply:all_opacity=${(0.45 + 0.45 * k).toFixed(2)}${enOpt}[${p}skout]`
      );
      return `${p}skout`;
    }

    // ── Timed Geometry Passes (only needed here when enableExpr is set) ──────
    case 'pixelate':
    case 'mosaic': {
      if (!enableExpr) return curPad;
      const div = preset === 'mosaic' ? Math.max(4, Math.round(5 + 12 * k)) : Math.max(3, Math.round(3 + 9 * k));
      return wrapGeometryPass((src, dst) => {
        const restore = outW > 0 ? `scale=${outW}:${outH}:flags=neighbor` : `scale=w='iw*${div}':h='ih*${div}':flags=neighbor`;
        lines.push(
          `[${src}]scale=w='max(4,trunc(iw/${div}/2)*2)':h='max(4,trunc(ih/${div}/2)*2)':flags=neighbor,${restore}[${dst}]`
        );
      });
    }
    case 'shake': {
      if (!enableExpr) return curPad;
      return wrapGeometryPass((src, dst) => {
        const restore = outW > 0 ? `,scale=${outW}:${outH}` : '';
        lines.push(
          `[${src}]crop='trunc(iw*0.92/2)*2':'trunc(ih*0.92/2)*2':'(iw-ow)/2+sin(t*22)*iw*${(0.018 * k).toFixed(3)}':'(ih-oh)/2+cos(t*19)*ih*${(0.018 * k).toFixed(3)}'${restore}[${dst}]`
        );
      });
    }
    case 'zoom_pulse':
    case 'zoom_burst': {
      if (!enableExpr) return curPad;
      const amt = preset === 'zoom_burst' ? 0.16 * k : 0.12 * k;
      return wrapGeometryPass((src, dst) => {
        const restore = outW > 0 ? `,scale=${outW}:${outH}` : '';
        lines.push(
          `[${src}]crop='trunc(iw/${(1 + amt).toFixed(2)}/2)*2':'trunc(ih/${(1 + amt).toFixed(2)}/2)*2'${restore}[${dst}]`
        );
      });
    }
    case 'fisheye':
    case 'funny_big_stretch': {
      if (!enableExpr) return curPad;
      const k1 = preset === 'funny_big_stretch' ? -0.34 * k : -0.22 * k;
      const k2 = preset === 'funny_big_stretch' ? 0.14 * k : -0.08 * k;
      return wrapGeometryPass((src, dst) => {
        lines.push(`[${src}]lenscorrection=k1=${k1.toFixed(3)}:k2=${k2.toFixed(3)}[${dst}]`);
      });
    }

    default:
      return curPad;
  }
}

const PRESERVABLE_AUDIO_EXTS = ['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'opus'] as const;

function resolveAudioOutExt(curExt: string): string {
  return (PRESERVABLE_AUDIO_EXTS as readonly string[]).includes(curExt) ? curExt : 'mp3';
}

function buildAudioEncodeArgs(
  inName: string,
  targetFmt: string,
  outName: string,
  extraArgs: string[] = []
): string[] {
  const pre = ['-discard:v', 'all', '-i', inName, '-vn', ...extraArgs];
  switch (targetFmt) {
    case 'mp3':
      return [...pre, '-c:a', 'libmp3lame', '-q:a', '2', '-y', outName];
    case 'm4a':
      return [...pre, '-c:a', 'aac', '-b:a', '192k', '-y', outName];
    case 'aac':
      return [...pre, '-c:a', 'aac', '-b:a', '192k', '-y', outName];
    case 'wav':
      return [...pre, '-c:a', 'pcm_s16le', '-y', outName];
    case 'flac':
      return [...pre, '-c:a', 'flac', '-y', outName];
    case 'ogg':
      return [...pre, '-c:a', 'libvorbis', '-q:a', '4', '-y', outName];
    case 'opus':
      return [...pre, '-c:a', 'libopus', '-b:a', '128k', '-y', outName];
    default:
      return [...pre, '-y', outName];
  }
}

export async function transcodeAudioBlob(
  wavBlob: Blob,
  targetFmt: 'mp3' | 'm4a' | 'ogg' | 'flac',
  onStatus?: (msg: string) => void,
  signal?: AbortSignal
): Promise<Blob> {
  return enqueueFfmpegJob(async () => {
    if (signal?.aborted) throw new Error('Cancelled');
    const inName = `studio_in_${Date.now()}.wav`;
    const outName = `studio_out_${Date.now()}.${targetFmt}`;
    const args = buildAudioEncodeArgs(inName, targetFmt, outName);
    const results = await execSingle(
      () => getFFmpeg(onStatus),
      args,
      [{name: inName, blob: wavBlob}],
      [outName],
      undefined,
      signal
    );
    const out = results[0]?.blob;
    if (!out) throw new Error('Audio transcoding failed');
    return out;
  });
}

export async function muxVideoAndAudioBlobs(
  videoBlob: Blob,
  videoExt: string,
  audioBlob: Blob,
  audioExt: string,
  targetFmt: 'mp4' | 'mp3' = 'mp4',
  onProgress?: (ratio: number, step: string) => void,
  signal?: AbortSignal
): Promise<Blob> {
  return enqueueFfmpegJob(async () => {
    if (signal?.aborted) throw new Error('Cancelled');
    const getWasm = () => getFFmpeg((msg) => onProgress?.(0.05, msg));
    const cleanV = (videoExt || 'ts').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'ts';
    const cleanA = (audioExt || 'ts').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'ts';
    const ts = Date.now();
    const vName = `mux_v_${ts}.${cleanV}`;
    const aName = `mux_a_${ts}.${cleanA}`;
    const outName = `mux_out_${ts}.${targetFmt}`;

    if (targetFmt === 'mp3') {
      const results = await execSingle(
        getWasm,
        ['-i', aName, '-vn', '-c:a', 'libmp3lame', '-q:a', '2', '-y', outName],
        [{name: aName, blob: audioBlob}],
        [outName],
        (r) => onProgress?.(r, 'MP3…'),
        signal
      );
      const out = results[0]?.blob;
      if (!out || out.size === 0) throw new Error('Audio conversion failed');
      return out;
    }

    const argsCopy = [
      '-fflags',
      '+genpts',
      '-i',
      vName,
      '-fflags',
      '+genpts',
      '-i',
      aName,
      '-map',
      '0:v:0',
      '-map',
      '1:a:0',
      '-c',
      'copy',
      '-avoid_negative_ts',
      'make_zero',
      '-shortest',
      '-movflags',
      '+faststart',
      '-y',
      outName,
    ];
    try {
      const results = await execSingle(
        getWasm,
        argsCopy,
        [
          {name: vName, blob: videoBlob},
          {name: aName, blob: audioBlob},
        ],
        [outName],
        (r) => onProgress?.(r, 'Mux MP4…'),
        signal
      );
      if (results[0]?.blob && results[0].blob.size > 0) return results[0].blob;
    } catch (err) {
      if (signal?.aborted || (err instanceof Error && err.message === 'Cancelled')) throw err;
    }

    // Fallback: copy video, re-encode audio to AAC in case container/codec needs MP4 normalization
    const resultsFallback = await execSingle(
      getWasm,
      [
        '-fflags',
        '+genpts',
        '-i',
        vName,
        '-fflags',
        '+genpts',
        '-i',
        aName,
        '-map',
        '0:v:0',
        '-map',
        '1:a:0',
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-avoid_negative_ts',
        'make_zero',
        '-shortest',
        '-movflags',
        '+faststart',
        '-y',
        outName,
      ],
      [
        {name: vName, blob: videoBlob},
        {name: aName, blob: audioBlob},
      ],
      [outName],
      (r) => onProgress?.(r, 'Mux AAC→MP4…'),
      signal
    );
    const out = resultsFallback[0]?.blob;
    if (!out || out.size === 0) throw new Error('Video + Audio muxing failed');
    return out;
  });
}

export async function runLocalFfmpegTool(
  toolId: string,
  files: PickedFile[],
  options: Record<string, string> | VideoEditOptions,
  onProgress: (ratio: number, step: string, meta?: {processSpeedText?: string}) => void,
  signal?: AbortSignal
): Promise<Array<{name: string; blob: Blob; qualityNotice?: string}>> {
  const rawFxClips = (options as VideoEditOptions)?.fxClips;
  const fxClipsOverride = Array.isArray(rawFxClips) ? rawFxClips : undefined;
  return enqueueFfmpegJob(async () => {
    try {
      return await runLocalFfmpegToolInternal(
        toolId,
        files,
        options as Record<string, string>,
        onProgress,
        signal,
        fxClipsOverride
      );
    } catch (err) {
      if (signal?.aborted || (err instanceof Error && err.message === 'Cancelled')) {
        throw new Error('Cancelled');
      }
      const alreadyRecorded =
        Boolean(err && typeof err === 'object' && (err as FfmpegCodedError).recordedInAdminLog);
      if (!alreadyRecorded) {
        const diag = extractErrorDiagnostics(err);
        recordAdminError({
          level: 'error',
          source: toolId === 'video_studio' ? 'video_studio' : 'ffmpeg',
          code: diag.code,
          engine: diag.engine ?? (isNativeApp() && hasNativeFfmpeg() ? 'native' : 'wasm'),
          stage: diag.stage || toolId,
          rc: diag.rc,
          message: diag.message,
          command: diag.command,
          logTail: diag.logTail,
          stack: diag.stack,
        });
      }
      throw err;
    }
  });
}

async function runLocalFfmpegToolInternal(
  toolId: string,
  files: PickedFile[],
  options: Record<string, string>,
  onProgress: (ratio: number, step: string, meta?: {processSpeedText?: string}) => void,
  signal?: AbortSignal,
  fxClipsOverride?: TimelineFxClip[]
): Promise<Array<{name: string; blob: Blob; qualityNotice?: string}>> {
  if (signal?.aborted) throw new Error('Cancelled');

  let wasmFfmpeg: FFmpeg | null = null;
  const ensureWasmFfmpeg = async (): Promise<FFmpeg> => {
    if (wasmFfmpeg && wasmFfmpeg.loaded) return wasmFfmpeg;
    wasmFfmpeg = await getFFmpeg((msg) => onProgress(0.03, msg));
    if (signal?.aborted) throw new Error('Cancelled');
    return wasmFfmpeg;
  };

  const first = files[0];
  const inExt = safeExt(first, first.kind === 'audio' ? 'mp3' : 'mp4');
  const inName = `input_0.${inExt}`;

  const onAbortSpecial = () => {
    terminateFFmpegInstance();
  };

  const resolveOrderedFiles = (): PickedFile[] => {
    if (!options.order) return files;
    const indices = options.order
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n >= 0 && n < files.length);
    if (indices.length !== files.length) return files;
    const unique = new Set(indices);
    if (unique.size !== files.length) return files;
    return indices.map((i) => files[i]);
  };

  if (toolId === 'video_join') {
    const orderedFiles = resolveOrderedFiles();
    const outName = `${orderedFiles[0].baseName}-joined.mp4`;
    const joinFps = Number(options.fps) === 60 ? 60 : 30;

    if (hasNativeFfmpeg()) {
      try {
        onProgress(0.05, outName);
        const {width: targetW, height: targetH} = await probeVideoDimensionsLite(orderedFiles[0].file);
        if (signal?.aborted) throw new Error('Cancelled');
        const nativeInputs: Array<{name: string; blob: Blob}> = [];
        const inputArgs: string[] = [];
        const vfChains: string[] = [];
        const afChains: string[] = [];
        const concatPads: string[] = [];
        for (let i = 0; i < orderedFiles.length; i++) {
          if (signal?.aborted) throw new Error('Cancelled');
          const fExt = safeExt(orderedFiles[i], 'mp4');
          const src = `join_in_${i}.${fExt}`;
          const audioMeta = await probeVideoHasAudioLite(orderedFiles[i].file);
          if (signal?.aborted) throw new Error('Cancelled');
          nativeInputs.push({name: src, blob: orderedFiles[i].file});
          inputArgs.push('-i', src);
          vfChains.push(
            `[${i}:v]scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=${joinFps},format=yuv420p[v${i}]`
          );
          if (audioMeta.hasAudio) {
            afChains.push(`[${i}:a]aformat=sample_rates=44100:channel_layouts=stereo[a${i}]`);
          } else if (audioMeta.durationSec > 0) {
            const dur = Number(audioMeta.durationSec.toFixed(3));
            afChains.push(`anullsrc=r=44100:cl=stereo,atrim=0:${dur},asetpts=PTS-STARTPTS[a${i}]`);
          } else {
            throw new Error('Silent input duration unavailable for native video_join');
          }
          concatPads.push(`[v${i}][a${i}]`);
        }
        const filterComplex = `${vfChains.join(';')};${afChains.join(';')};${concatPads.join('')}concat=n=${orderedFiles.length}:v=1:a=1[outv][outa]`;
        const nativeOutputs = await runNativeFfmpeg({
          args: [
            ...inputArgs,
            '-filter_complex',
            filterComplex,
            '-map',
            '[outv]',
            '-map',
            '[outa]',
            '-fps_mode',
            'cfr',
            '-pix_fmt',
            'yuv420p',
            '-c:v',
            'libx264',
            '-preset',
            'ultrafast',
            '-c:a',
            'aac',
            '-ar',
            '44100',
            '-ac',
            '2',
            '-movflags',
            '+faststart',
            '-y',
            outName,
          ],
          inputFiles: nativeInputs,
          outputNames: [outName],
          onProgress: (r) => onProgress(r, outName),
          signal,
        });
        const joinedBlob = nativeOutputs?.[0]?.blob;
        if (joinedBlob && joinedBlob.size > 0) {
          if (import.meta.env.DEV) console.info(`[QA-DIAG] native video_join rc=0 bytes=${joinedBlob.size}`);
          return [
            {
              name: outName,
              blob: joinedBlob.type ? joinedBlob : new Blob([joinedBlob], {type: 'video/mp4'}),
            },
          ];
        }
      } catch (nativeErr) {
        if (signal?.aborted || (nativeErr instanceof Error && nativeErr.message === 'Cancelled')) {
          throw new Error('Cancelled');
        }
        if (import.meta.env.DEV) console.warn('[QA-DIAG] native video_join fallback to WASM:', nativeErr);
      }
    }

    const ffmpeg = await ensureWasmFfmpeg();
    const inputs: Array<{name: string; blob: Blob}> = [];
    const normalizedNames: string[] = [];
    signal?.addEventListener('abort', onAbortSpecial, {once: true});
    try {
      let targetW = 0;
      let targetH = 0;
      for (let i = 0; i < orderedFiles.length; i++) {
        if (signal?.aborted) throw new Error('Cancelled');
        onProgress((i / orderedFiles.length) * 0.5, orderedFiles[i].name);
        const fExt = safeExt(orderedFiles[i], 'mp4');
        const src = `join_in_${i}.${fExt}`;
        const ts = `join_part_${i}.ts`;
        assertLocalFfmpegFileSize(orderedFiles[i].file, orderedFiles[i].name);
        inputs.push({name: src, blob: orderedFiles[i].file});
        await ffmpeg.writeFile(src, await fetchFile(orderedFiles[i].file));
        const info = await probeStreamInfo(ffmpeg, src);
        if (targetW === 0 || targetH === 0) {
          targetW = makeEven(info.width || 1280);
          targetH = makeEven(info.height || 720);
        }
        const vf = `scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=${joinFps}`;
        const normArgs = info.hasAudio
          ? [
              '-i',
              src,
              '-vf',
              vf,
              '-pix_fmt',
              'yuv420p',
              '-c:v',
              'libx264',
              '-preset',
              'ultrafast',
              '-c:a',
              'aac',
              '-ar',
              '44100',
              '-ac',
              '2',
              '-f',
              'mpegts',
              '-y',
              ts,
            ]
          : [
              '-i',
              src,
              '-f',
              'lavfi',
              '-i',
              'anullsrc=channel_layout=stereo:sample_rate=44100',
              '-map',
              '0:v:0',
              '-map',
              '1:a:0',
              '-vf',
              vf,
              '-pix_fmt',
              'yuv420p',
              '-c:v',
              'libx264',
              '-preset',
              'ultrafast',
              '-c:a',
              'aac',
              '-ar',
              '44100',
              '-ac',
              '2',
              '-shortest',
              '-f',
              'mpegts',
              '-y',
              ts,
            ];
        const rc = await ffmpeg.exec(normArgs);
        if (signal?.aborted) throw new Error('Cancelled');
        if (rc !== 0) {
          throw new Error(ffMsg('Video birleştirme başarısız.', 'Video join failed.'));
        }
        normalizedNames.push(ts);
      }
      const concatArg = `concat:${normalizedNames.join('|')}`;
      onProgress(0.7, outName);
      const rc = await ffmpeg.exec(['-i', concatArg, '-c', 'copy', '-movflags', '+faststart', '-y', outName]);
      if (signal?.aborted) throw new Error('Cancelled');
      if (rc !== 0) {
        throw new Error(ffMsg('Video birleştirme başarısız.', 'Video join failed.'));
      }
      const data = await ffmpeg.readFile(outName);
      const uint8 = data instanceof Uint8Array ? new Uint8Array(data) : new Uint8Array();
      await ffmpeg.deleteFile(outName).catch(() => {});
      if (uint8.byteLength === 0) {
        throw new Error(
          ffMsg(
            'Birleştirilen video dosyası boş (0 bayt) oluşturuldu.',
            'Joined video file is empty (0 bytes).'
          )
        );
      }
      return [{name: outName, blob: new Blob([uint8], {type: 'video/mp4'})}];
    } finally {
      signal?.removeEventListener('abort', onAbortSpecial);
      if (ffmpegInstance === ffmpeg && ffmpeg.loaded) {
        for (const f of inputs) await ffmpeg.deleteFile(f.name).catch(() => {});
        for (const n of normalizedNames) await ffmpeg.deleteFile(n).catch(() => {});
      }
    }
  }

  if (toolId === 'audio_join') {
    const orderedFiles = resolveOrderedFiles();
    const targetFmt = (options.format || 'mp3').toLowerCase();
    const outName = `${orderedFiles[0].baseName}-joined.${targetFmt}`;
    const codecArgs =
      targetFmt === 'wav'
        ? ['-c:a', 'pcm_s16le']
        : targetFmt === 'm4a'
          ? ['-c:a', 'aac', '-b:a', '192k']
          : ['-c:a', 'libmp3lame', '-q:a', '2'];

    if (hasNativeFfmpeg()) {
      try {
        onProgress(0.05, outName);
        const nativeInputs: Array<{name: string; blob: Blob}> = [];
        const nativeInputArgs: string[] = [];
        const nativeNormChains: string[] = [];
        const nativeConcatPads: string[] = [];
        for (let i = 0; i < orderedFiles.length; i++) {
          const fExt = safeExt(orderedFiles[i], 'mp3');
          const src = `ajoin_${i}.${fExt}`;
          nativeInputs.push({name: src, blob: orderedFiles[i].file});
          nativeInputArgs.push('-i', src);
          nativeNormChains.push(`[${i}:a]aformat=sample_rates=44100:channel_layouts=stereo[a${i}]`);
          nativeConcatPads.push(`[a${i}]`);
        }
        const nativeOutputs = await runNativeFfmpeg({
          args: [
            ...nativeInputArgs,
            '-filter_complex',
            `${nativeNormChains.join(';')};${nativeConcatPads.join('')}concat=n=${orderedFiles.length}:v=0:a=1[outa]`,
            '-map',
            '[outa]',
            ...codecArgs,
            '-y',
            outName,
          ],
          inputFiles: nativeInputs,
          outputNames: [outName],
          onProgress: (r) => onProgress(r, outName),
          signal,
        });
        const joinedBlob = nativeOutputs?.[0]?.blob;
        if (joinedBlob && joinedBlob.size > 0) {
          if (import.meta.env.DEV) console.info(`[QA-DIAG] native audio_join rc=0 bytes=${joinedBlob.size}`);
          return [
            {
              name: outName,
              blob: joinedBlob.type ? joinedBlob : new Blob([joinedBlob], {type: mimeFromExt(targetFmt)}),
            },
          ];
        }
      } catch (nativeErr) {
        if (signal?.aborted || (nativeErr instanceof Error && nativeErr.message === 'Cancelled')) {
          throw new Error('Cancelled');
        }
        if (import.meta.env.DEV) console.warn('[QA-DIAG] native audio_join fallback to WASM:', nativeErr);
      }
    }

    const ffmpeg = await ensureWasmFfmpeg();
    const inputArgs: string[] = [];
    const normChains: string[] = [];
    const concatPads: string[] = [];
    const writtenNames: string[] = [];
    signal?.addEventListener('abort', onAbortSpecial, {once: true});

    try {
      for (let i = 0; i < orderedFiles.length; i++) {
        if (signal?.aborted) throw new Error('Cancelled');
        onProgress((i / orderedFiles.length) * 0.35, orderedFiles[i].name);
        const fExt = safeExt(orderedFiles[i], 'mp3');
        const src = `ajoin_${i}.${fExt}`;
        assertLocalFfmpegFileSize(orderedFiles[i].file, orderedFiles[i].name);
        writtenNames.push(src);
        await ffmpeg.writeFile(src, await fetchFile(orderedFiles[i].file));
        inputArgs.push('-i', src);
        normChains.push(`[${i}:a]aformat=sample_rates=44100:channel_layouts=stereo[a${i}]`);
        concatPads.push(`[a${i}]`);
      }

      onProgress(0.55, outName);
      const rc = await ffmpeg.exec([
        ...inputArgs,
        '-filter_complex',
        `${normChains.join(';')};${concatPads.join('')}concat=n=${orderedFiles.length}:v=0:a=1[outa]`,
        '-map',
        '[outa]',
        ...codecArgs,
        '-y',
        outName,
      ]);
      if (signal?.aborted) throw new Error('Cancelled');
      if (rc !== 0) {
        throw new Error(ffMsg('Ses birleştirme tamamlanamadı.', 'Audio join could not be completed.'));
      }
      const data = await ffmpeg.readFile(outName);
      const uint8 = data instanceof Uint8Array ? new Uint8Array(data) : new Uint8Array();
      await ffmpeg.deleteFile(outName).catch(() => {});
      if (uint8.byteLength === 0) {
        throw new Error(
          ffMsg(
            'Birleştirilen ses dosyası boş (0 bayt) oluşturuldu.',
            'Joined audio file is empty (0 bytes).'
          )
        );
      }
      return [{name: outName, blob: new Blob([uint8], {type: mimeFromExt(targetFmt)})}];
    } finally {
      signal?.removeEventListener('abort', onAbortSpecial);
      if (ffmpegInstance === ffmpeg && ffmpeg.loaded) {
        for (const n of writtenNames) await ffmpeg.deleteFile(n).catch(() => {});
      }
    }
  }

  if (toolId === 'video_snapshots') {
    const ffmpeg = await ensureWasmFfmpeg();
    const fmt = options.format === 'png' ? 'png' : 'jpg';
    const interval = Math.max(1, Number(options.interval) || 5);
    signal?.addEventListener('abort', onAbortSpecial, {once: true});
    await ffmpeg.writeFile(inName, await fetchFile(first.file));
    try {
      onProgress(0.2, first.name);
      const rc = await ffmpeg.exec(['-i', inName, '-vf', `fps=1/${interval}`, '-y', `frame_%03d.${fmt}`]);
      if (signal?.aborted) throw new Error('Cancelled');
      if (rc !== 0) throw new Error('Kare çıkarılamadı.');
      const dir = await ffmpeg.listDir('/');
      const frameFiles = dir
        .map((e) => e.name)
        .filter((n) => n.startsWith('frame_') && n.endsWith(`.${fmt}`))
        .sort((a, b) => a.localeCompare(b, undefined, {numeric: true}));
      const outputs: Array<{name: string; blob: Blob}> = [];
      for (let i = 0; i < frameFiles.length; i++) {
        const fName = frameFiles[i];
        const data = await ffmpeg.readFile(fName);
        const uint8 = data instanceof Uint8Array ? new Uint8Array(data) : new Uint8Array();
        outputs.push({
          name: `${first.baseName}-frame-${i + 1}.${fmt}`,
          blob: new Blob([uint8], {type: mimeFromExt(fmt)}),
        });
        await ffmpeg.deleteFile(fName).catch(() => {});
      }
      if (outputs.length === 0) throw new Error('Hiç kare çıkarılamadı.');
      return outputs;
    } finally {
      signal?.removeEventListener('abort', onAbortSpecial);
      if (ffmpegInstance === ffmpeg && ffmpeg.loaded) {
        await ffmpeg.deleteFile(inName).catch(() => {});
      }
    }
  }

  if (toolId === 'video_split') {
    const ffmpeg = await ensureWasmFfmpeg();
    signal?.addEventListener('abort', onAbortSpecial, {once: true});
    await ffmpeg.writeFile(inName, await fetchFile(first.file));
    const p1 = `${first.baseName}-part1.mp4`;
    const p2 = `${first.baseName}-part2.mp4`;
    try {
      let splitSec = parseTimestampToSeconds(options.start || '');
      if (splitSec <= 0) {
        const {durationSec: dur} = await probeStreamInfo(ffmpeg, inName);
        splitSec = dur > 2 ? Math.round((dur / 2) * 10) / 10 : 5;
      }
      onProgress(0.3, p1);
      const r1 = await ffmpeg.exec([
        '-i',
        inName,
        '-t',
        String(splitSec),
        '-vf',
        'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-pix_fmt',
        'yuv420p',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-c:a',
        'aac',
        '-y',
        p1,
      ]);
      if (signal?.aborted) throw new Error('Cancelled');
      if (r1 !== 0) throw new Error('İlk parça kesilemedi.');
      onProgress(0.65, p2);
      const r2 = await ffmpeg.exec([
        '-ss',
        String(splitSec),
        '-i',
        inName,
        '-vf',
        'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-pix_fmt',
        'yuv420p',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-c:a',
        'aac',
        '-y',
        p2,
      ]);
      if (signal?.aborted) throw new Error('Cancelled');
      if (r2 !== 0) throw new Error('İkinci parça kesilemedi.');

      const d1 = await ffmpeg.readFile(p1);
      const d2 = await ffmpeg.readFile(p2);
      const b1 = d1 instanceof Uint8Array ? new Uint8Array(d1) : new Uint8Array();
      const b2 = d2 instanceof Uint8Array ? new Uint8Array(d2) : new Uint8Array();
      if (b1.byteLength === 0 || b2.byteLength === 0) {
        throw new Error('Bölünen video parçalarından biri boş (0 bayt) oluşturuldu.');
      }
      return [
        {
          name: p1,
          blob: new Blob([b1], {
            type: 'video/mp4',
          }),
        },
        {
          name: p2,
          blob: new Blob([b2], {
            type: 'video/mp4',
          }),
        },
      ];
    } finally {
      signal?.removeEventListener('abort', onAbortSpecial);
      if (ffmpegInstance === ffmpeg && ffmpeg.loaded) {
        await ffmpeg.deleteFile(inName).catch(() => {});
        await ffmpeg.deleteFile(p1).catch(() => {});
        await ffmpeg.deleteFile(p2).catch(() => {});
      }
    }
  }

  if (toolId === 'video_studio') {
    const action = options.action || 'export';
    const cropAspect = options.cropAspect || 'orig';
    const fitMode = options.fitMode || 'pad';
    const zoom = Math.min(3, Math.max(0.5, Number(options.zoom) || 1));
    const rotateMode = options.rotateMode || '0';
    const flipH = options.flipH === '1';
    const flipV = options.flipV === '1';
    const speed = Math.min(4, Math.max(0.25, Number(options.speed) || 1));
    const effect = options.effect || 'none';
    const loopCount = Math.min(4, Math.max(2, Number(options.loopCount) || 2));
    const mute = options.mute === '1';
    const muteOriginalAudio = options.muteOriginalAudio === '1';
    const volumePct = Math.min(200, Math.max(0, Number(options.volume ?? '100') || 0));
    const audioFadeSec = Math.min(5, Math.max(0, Number(options.audioFadeSec) || 0));
    const audioFadeInSec =
      options.audioFadeInSec !== undefined
        ? Math.min(5, Math.max(0, Number(options.audioFadeInSec) || 0))
        : audioFadeSec;
    const audioFadeOutSec =
      options.audioFadeOutSec !== undefined
        ? Math.min(5, Math.max(0, Number(options.audioFadeOutSec) || 0))
        : audioFadeSec;
    const videoFadeSec = Math.min(3, Math.max(0, Number(options.videoFadeSec) || 0));
    const brightnessPct = Math.min(50, Math.max(-50, Number(options.brightness) || 0));
    const contrastPct = Math.min(60, Math.max(-50, Number(options.contrast) || 0));
    const saturationPct = Math.min(100, Math.max(-100, Number(options.saturation) || 0));
    const exposurePct = Math.min(50, Math.max(-50, Number(options.exposure) || 0));
    const highlightsPct = Math.min(50, Math.max(-50, Number(options.highlights) || 0));
    const shadowsPct = Math.min(50, Math.max(-50, Number(options.shadows) || 0));
    const tempPct = Math.min(40, Math.max(-40, Number(options.temperature) || 0));
    const tintPct = Math.min(40, Math.max(-40, Number(options.tint) || 0));
    const sharpnessPct = Math.min(100, Math.max(0, Number(options.sharpness) || 0));
    const vignettePct = Math.min(100, Math.max(0, Number(options.vignette) || 0));
    const liftPct = Math.min(40, Math.max(-40, Number(options.lift) || 0));
    const gammaPct = Math.min(40, Math.max(-40, Number(options.gamma) || 0));
    const gainPct = Math.min(40, Math.max(-40, Number(options.gain) || 0));
    // [Roadmap Stage 2 #3] Selective HSL, RGB Tone Curves & Real 3D .cube LUT
    const hslHueShift = Math.min(180, Math.max(-180, Number(options.hslHueShift) || 0));
    const hslSatBoost = Math.min(100, Math.max(-100, Number(options.hslSatBoost) || 0));
    const hslLumShift = Math.min(50, Math.max(-50, Number(options.hslLumShift) || 0));
    const curveShadow = Math.min(40, Math.max(-40, Number(options.curveShadow) || 0));
    const curveMid = Math.min(40, Math.max(-40, Number(options.curveMid) || 0));
    const curveHighlight = Math.min(40, Math.max(-40, Number(options.curveHighlight) || 0));
    const globalCubeLutText = typeof options.customCubeLutText === 'string' ? options.customCubeLutText.trim() : '';
    const canvasPosX = Math.min(55, Math.max(-55, Number(options.canvasPosX) || 0));
    const canvasPosY = Math.min(55, Math.max(-55, Number(options.canvasPosY) || 0));
    const visualFx = (options.visualFx || 'none').toLowerCase() as VideoVisualFxPreset;
    const visualFxIntensity = Math.min(100, Math.max(10, Number(options.visualFxIntensity) || 75));
    const parsedFxClips: TimelineFxClip[] = [];
    {
      const pushNormalizedFxClip = (raw: unknown, idx: number) => {
        if (!raw || typeof raw !== 'object') return;
        const r = raw as Record<string, unknown>;
        const effectId = String(r.effectId || 'none').toLowerCase() as VideoVisualFxPreset;
        if (!effectId || effectId === 'none') return;
        const timelineStart = Math.max(0, Number(r.timelineStart) || 0);
        const durationSec = Math.max(0.08, Number(r.durationSec) || 0);
        const intensity = Math.min(100, Math.max(10, Number(r.intensity) || 75));
        const trackRow = Math.max(0, Math.floor(Number(r.trackRow) || 0));
        parsedFxClips.push({
          id: typeof r.id === 'string' ? r.id : `fx_${idx}`,
          effectId,
          label: typeof r.label === 'string' ? r.label : effectId,
          timelineStart,
          durationSec,
          intensity,
          trackRow,
        });
      };
      if (fxClipsOverride && fxClipsOverride.length > 0) {
        fxClipsOverride.forEach((c, idx) => pushNormalizedFxClip(c, idx));
      } else {
        const fxRaw = options.fxClipsJson || (typeof options.fxClips === 'string' ? options.fxClips : '');
        if (fxRaw) {
          try {
            const arr = JSON.parse(fxRaw);
            if (Array.isArray(arr)) {
              arr.forEach((c, idx) => pushNormalizedFxClip(c, idx));
            }
          } catch {
            // Ignore malformed fxClipsJson
          }
        }
      }
      parsedFxClips.sort((a, b) => {
        const rowDiff = (a.trackRow ?? 0) - (b.trackRow ?? 0);
        return rowDiff !== 0 ? rowDiff : a.timelineStart - b.timelineStart;
      });
    }
    const hasTimelineFxClips = parsedFxClips.length > 0;
    const motionBlurPct = Math.min(100, Math.max(0, Number(options.motionBlur) || 0));
    const validRampPresets = new Set<VideoSpeedRampPreset>([
      'none',
      'ease_in_out',
      'fast_middle',
      'slow_middle',
      'ramp_up',
      'ramp_down',
    ]);
    const parseSpeedRamp = (raw: unknown): VideoSpeedRampPreset => {
      const s = String(raw || 'none').toLowerCase() as VideoSpeedRampPreset;
      return validRampPresets.has(s) ? s : 'none';
    };
    const defaultSpeedRamp = parseSpeedRamp(options.speedRamp);
    const stabilization = options.stabilization === '1';
    const preferredCodec = (options.codec || 'h264').toLowerCase();
    const eqBassDb = Math.min(12, Math.max(-12, Number(options.eqBass) || 0));
    const eqMidDb = Math.min(12, Math.max(-12, Number(options.eqMid) || 0));
    const eqTrebleDb = Math.min(12, Math.max(-12, Number(options.eqTreble) || 0));
    const audioCompressor = options.audioCompressor === '1';
    const audioLimiter = options.audioLimiter !== '0';
    const chromaKeyEnabled = options.chromaKeyEnabled === '1';
    const chromaKeyColor = (options.chromaKeyColor || '#00FF00').replace('#', '0x');
    const chromaKeySim = Math.min(0.6, Math.max(0.05, (Number(options.chromaKeySimilarity) || 25) / 100));
    const noiseReduction = options.noiseReduction === '1';
    const cropX = Math.max(0, Math.min(0.9, Number(options.cropX ?? '0') || 0));
    const cropY = Math.max(0, Math.min(0.9, Number(options.cropY ?? '0') || 0));
    const cropW = Math.max(0.1, Math.min(1 - cropX, Number(options.cropW ?? '1') || 1));
    const cropH = Math.max(0.1, Math.min(1 - cropY, Number(options.cropH ?? '1') || 1));
    const hasCustomCropBox = cropW < 0.992 || cropH < 0.992 || cropX > 0.008 || cropY > 0.008;
    const overlayPngData = options.overlayPng || '';
    const maskPngData = options.maskPng || '';
    const textOverlaysRaw = options.textOverlaysJson || '';
    const watermarkPngData = options.watermarkPng || '';
    const wmStartNum = Number(options.watermarkStart);
    const wmEndNum = Number(options.watermarkEnd);
    const hasWmRange =
      options.watermarkStart !== undefined &&
      options.watermarkEnd !== undefined &&
      Number.isFinite(wmStartNum) &&
      Number.isFinite(wmEndNum) &&
      wmEndNum > wmStartNum + 0.05;
    const resolution = options.resolution || 'orig';
    const crf = options.quality || '23';
    const targetFmt = (options.format || 'mp4').toLowerCase();
    const targetFps = Math.min(60, Math.max(0, Number(options.fps) || 0));
    const audioBitrate = ['128k', '192k', '256k', '320k'].includes(options.audioBitrate || '')
      ? options.audioBitrate
      : '192k';
    // [Roadmap Stage 1 #1, #3 & Stage 2 #7 & Stage 3A/3B] Loudnorm, Bitrate, Encoder Preset, Lossless Smart Cut, HW Codec, In/Out, Shape Layers
    const loudnormLufs14 = options.loudnormLufs14 === '1';
    const explicitBitrateMbps = Math.min(60, Math.max(0, Number(options.bitrateMbps) || 0));
    const encoderPreset: 'ultrafast' | 'veryfast' | 'fast' =
      options.encoderPreset === 'fast'
        ? 'fast'
        : options.encoderPreset === 'veryfast'
          ? 'veryfast'
          : 'ultrafast';
    const losslessFastCutRequested = options.losslessFastCut === '1';
    const useHwCodec = options.useHwCodec === '1';
    const inOutEnabled = options.inOutEnabled === '1';
    const inOutStartSec = Math.max(0, Number(options.inOutStartSec) || 0);
    const inOutEndSec = Math.max(0, Number(options.inOutEndSec) || 0);
    const parseMotionTrackPoints = (
      raw: unknown
    ): Array<{timeOffsetSec: number; x: number; y: number}> | undefined => {
      if (!Array.isArray(raw) || raw.length === 0) return undefined;
      const pts = raw
        .map((p: unknown) => {
          if (!p || typeof p !== 'object') return null;
          const r = p as Record<string, unknown>;
          const t = Number(r.timeOffsetSec);
          const x = Number(r.x);
          const y = Number(r.y);
          if (!Number.isFinite(t) || !Number.isFinite(x) || !Number.isFinite(y)) return null;
          return {
            timeOffsetSec: Number(Math.max(0, t).toFixed(3)),
            x: Number(Math.max(0, Math.min(1, x)).toFixed(4)),
            y: Number(Math.max(0, Math.min(1, y)).toFixed(4)),
          };
        })
        .filter((p): p is {timeOffsetSec: number; x: number; y: number} => p !== null)
        .sort((a, b) => a.timeOffsetSec - b.timeOffsetSec);
      if (pts.length === 0) return undefined;
      if (pts.length <= 24) return pts;
      const sampled: Array<{timeOffsetSec: number; x: number; y: number}> = [];
      for (let i = 0; i < 24; i++) {
        sampled.push(pts[Math.round((i * (pts.length - 1)) / 23)]);
      }
      return sampled;
    };
    const parsedShapeClips: TimelineShapeClip[] = [];
    if (options.shapeClipsJson) {
      try {
        const arr = JSON.parse(options.shapeClipsJson);
        if (Array.isArray(arr)) {
          for (const raw of arr) {
            if (!raw || typeof raw !== 'object') continue;
            const r = raw as Record<string, unknown>;
            const shapeType = String(r.shapeType || 'rect') as TimelineShapeClip['shapeType'];
            if (!['rect', 'circle', 'arrow', 'blur_box', 'pixelate_box'].includes(shapeType)) continue;
            const motionKfs = parseMotionTrackPoints(r.motionKeyframes);
            parsedShapeClips.push({
              id: String(r.id || `shp_${parsedShapeClips.length}`),
              shapeType,
              label: String(r.label || shapeType),
              timelineStart: Math.max(0, Number(r.timelineStart) || 0),
              durationSec: Math.max(0.1, Number(r.durationSec) || 2),
              x: Math.max(0, Math.min(0.95, Number(r.x) || 0.2)),
              y: Math.max(0, Math.min(0.95, Number(r.y) || 0.2)),
              w: Math.max(0.04, Math.min(1, Number(r.w) || 0.25)),
              h: Math.max(0.04, Math.min(1, Number(r.h) || 0.2)),
              color: String(r.color || '#F43F5E'),
              strokeWidth: Math.max(1, Math.min(20, Number(r.strokeWidth) || 4)),
              opacity: Math.max(10, Math.min(100, Number(r.opacity) || 90)),
              blurStrength: Math.max(4, Math.min(40, Number(r.blurStrength) || 16)),
              rotation: Number(r.rotation) || 0,
              filled: Boolean(r.filled),
              trackRow: Number(r.trackRow) || 0,
              ...(motionKfs ? {motionKeyframes: motionKfs} : {}),
            });
          }
        }
      } catch {
        // Ignore malformed shapeClipsJson
      }
    }

    // [Roadmap Stage 1 #1] Prefer native multi-core Android FFmpeg when running inside Capacitor Android;
    // verify binary link health via probeNativeFfmpegAvailable so linker issues (e.g. missing libexpat.so.1)
    // immediately route to local multi-threaded WASM instead of failing mid-export.
    let useNativeStudio = isNativeApp() && hasNativeFfmpeg();
    if (useNativeStudio) {
      const probe = await probeNativeFfmpegAvailable();
      if (!probe.available) {
        useNativeStudio = false;
        if (probe.error) {
          recordAdminError({
            level: 'warn',
            source: 'native',
            code: isNativeFfmpegLinkerErrorText(probe.error)
              ? 'FFMPEG_NATIVE_LINK_ERR'
              : 'NATIVE_FFMPEG_UNAVAILABLE',
            engine: 'native',
            stage: 'video_studio:probe',
            message: probe.error,
          });
        }
      }
    }
    const ffmpeg: StudioFfmpegLike = useNativeStudio
      ? createNativeStudioFfmpegAdapter(signal, ensureWasmFfmpeg)
      : await ensureWasmFfmpeg();
    if (!useNativeStudio) {
      signal?.addEventListener('abort', onAbortSpecial, {once: true});
      assertLocalFfmpegFileSize(first.file, first.name, true);
      await ffmpeg.writeFile(inName, await fetchFile(first.file));
    } else if (ffmpeg.writeBlobDirect) {
      await ffmpeg.writeBlobDirect(inName, first.file);
    }
    onProgress(0.03, ffMsg('Medya hazırlanıyor…', 'Preparing media…'));

    // [Roadmap Stage 1 #3] Intermediate near-lossless quality (-crf 14) prevents compounding quality loss across multi-stage passes
    const buildH264VideoEncodeArgs = (isIntermediate: boolean): string[] => {
      if (isIntermediate) {
        return ['-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '14'];
      }
      if (explicitBitrateMbps > 0) {
        const br = `${explicitBitrateMbps.toFixed(1)}M`;
        const maxr = `${(explicitBitrateMbps * 1.25).toFixed(1)}M`;
        const bufs = `${(explicitBitrateMbps * 2).toFixed(1)}M`;
        return [
          '-pix_fmt',
          'yuv420p',
          '-c:v',
          'libx264',
          '-preset',
          encoderPreset,
          '-b:v',
          br,
          '-maxrate',
          maxr,
          '-bufsize',
          bufs,
        ];
      }
      return ['-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', encoderPreset, '-crf', crf];
    };

    let lastStudioCommand = '';
    const studioStageLogs: string[] = [];

    // [Roadmap Stage 1 #1] Optional Android MediaCodec hardware H.264 encoder with fast 25s stall probe & automatic safe fallback to libx264
    const execStudioFfmpeg = async (
      args: string[],
      allowHwCodec = false,
      stage = 'studio_encode'
    ): Promise<number> => {
      if (allowHwCodec && useNativeStudio && useHwCodec) {
        const codecIdx = args.indexOf('libx264');
        if (codecIdx > 0 && args[codecIdx - 1] === '-c:v') {
          const hwArgs = [...args];
          hwArgs[codecIdx] = 'h264_mediacodec';
          // Strip x264-only flags (-preset / -crf) and ensure target bitrate for MediaCodec
          const filtered: string[] = [];
          let hasBitrate = false;
          for (let i = 0; i < hwArgs.length; i += 1) {
            if (hwArgs[i] === '-preset' || hwArgs[i] === '-crf') {
              i += 1;
              continue;
            }
            if (hwArgs[i] === '-b:v') hasBitrate = true;
            filtered.push(hwArgs[i]);
          }
            const cvIdx = filtered.indexOf('h264_mediacodec');
            if (!hasBitrate) {
              const targetMbps =
                explicitBitrateMbps > 0
                  ? explicitBitrateMbps
                  : crf === '18'
                    ? 14
                    : crf === '28'
                      ? 4
                      : 8;
              if (cvIdx >= 0) {
                filtered.splice(cvIdx + 1, 0, '-b:v', `${targetMbps.toFixed(1)}M`);
              }
            }
            if (!filtered.includes('-bf') && cvIdx >= 0) {
              filtered.splice(cvIdx + 1, 0, '-bf', '0');
            }
            lastStudioCommand = summarizeFfmpegCommand(filtered);
            try {
              const rcHw = await execFfmpegWithWatchdog(ffmpeg, filtered, {
                stallTimeoutMs: 45_000,
                maxTotalTimeoutMs: 8 * 60 * 1000,
                signal,
                stage: `${stage}:hw_mediacodec`,
                recentLogs: studioStageLogs,
                silentTimeoutLog: true,
              });
            if (signal?.aborted) throw new Error('Cancelled');
            if (rcHw === 0) return 0;
            const hwMeta = ffmpeg.getLastExecError?.();
            const isNativeLinkFailure =
              hwMeta?.code === 'FFMPEG_NATIVE_LINK_ERR' ||
              hwMeta?.code === 'NATIVE_FFMPEG_UNAVAILABLE' ||
              isNativeFfmpegLinkerErrorText(
                `${hwMeta?.message || ''}\n${(hwMeta?.logTail || studioStageLogs.slice(-16)).join('\n')}`
              );
            recordAdminError({
              level: 'warn',
              source: isNativeLinkFailure ? 'native' : 'video_studio',
              code: isNativeLinkFailure
                ? hwMeta?.code === 'NATIVE_FFMPEG_UNAVAILABLE'
                  ? 'NATIVE_FFMPEG_UNAVAILABLE'
                  : 'FFMPEG_NATIVE_LINK_ERR'
                : 'HW_CODEC_FALLBACK',
              engine: 'native',
              stage: `${stage}:hw_mediacodec`,
              rc: rcHw,
              message:
                hwMeta?.message ||
                (isNativeLinkFailure
                  ? `Native FFmpeg dynamic linker error (rc=${rcHw}), falling back to WASM`
                  : `h264_mediacodec failed (rc=${rcHw}), falling back to libx264`),
              command: lastStudioCommand,
              logTail: hwMeta?.logTail || studioStageLogs.slice(-16),
            });
            onProgress(
              0.12,
              ffMsg(
                'Video kodlama başarısız (codec/donanım). Yazılım kodlayıcıya geçiliyor...',
                'Video encoding failed (codec/hardware). Switching to software encoder...'
              )
            );
          } catch (hwErr) {
            if (signal?.aborted || (hwErr instanceof Error && hwErr.message === 'Cancelled')) {
              throw new Error('Cancelled');
            }
            const hwMsg = hwErr instanceof Error ? hwErr.message : String(hwErr ?? 'HW codec stall');
            const isNativeLinkFailure = isNativeFfmpegLinkerErrorText(
              `${hwMsg}\n${studioStageLogs.slice(-16).join('\n')}`
            );
            recordAdminError({
              level: 'warn',
              source: isNativeLinkFailure ? 'native' : 'video_studio',
              code: isNativeLinkFailure ? 'FFMPEG_NATIVE_LINK_ERR' : 'HW_CODEC_FALLBACK',
              engine: 'native',
              stage: `${stage}:hw_mediacodec`,
              message: isNativeLinkFailure
                ? `Native FFmpeg dynamic linker error: ${hwMsg}`
                : `h264_mediacodec fallback to libx264: ${hwMsg}`,
              command: lastStudioCommand,
              logTail: studioStageLogs.slice(-16),
            });
            onProgress(
              0.12,
              ffMsg(
                'Video kodlama başarısız (codec/donanım). Yazılım kodlayıcıya geçiliyor...',
                'Video encoding failed (codec/hardware). Switching to software encoder...'
              )
            );
          }
        }
      }
      lastStudioCommand = summarizeFfmpegCommand(args);
      return execFfmpegWithWatchdog(ffmpeg, args, {
        stallTimeoutMs: 180_000,
        maxTotalTimeoutMs: 45 * 60 * 1000,
        signal,
        stage,
        recentLogs: studioStageLogs,
      });
    };

    const tempFilesToClean: string[] = [inName];
    let globalCubeLutVfs: string | null = null;
    if (globalCubeLutText && globalCubeLutText.length >= 24) {
      globalCubeLutVfs = 'nle_global_lut.cube';
      await ffmpeg.writeFile(globalCubeLutVfs, new TextEncoder().encode(globalCubeLutText));
      tempFilesToClean.push(globalCubeLutVfs);
    }
    try {
      const info = await probeStreamInfo(ffmpeg, inName);
      if (signal?.aborted) throw new Error('Cancelled');
      const totalDur = info.durationSec > 0 ? info.durationSec : 0;
      const startSec = Math.max(0, Number(options.startSec) || 0);
      const rawEnd = Number(options.endSec) || 0;
      const endSec = rawEnd > startSec + 0.1 ? (totalDur > 0 ? Math.min(totalDur, rawEnd) : rawEnd) : totalDur;
      const hasTrimStart = startSec > 0.05;
      const hasTrimEnd = endSec > startSec + 0.1 && (totalDur === 0 || endSec < totalDur - 0.15);
      const trimDur = endSec > startSec + 0.1 ? Number((endSec - startSec).toFixed(3)) : 0;

      // Resolve exact target dimensions for framing/blur/pad/overlay compositing.
      // Uses the shared geometry helper so preview and export can never drift apart.
      const rawW = info.width > 0 ? info.width : Number(options.videoW) || 1280;
      const rawH = info.height > 0 ? info.height : Number(options.videoH) || 720;
      const targetRatio = ASPECT_RATIO_VALUES[cropAspect] ?? null;

      // Single source of truth: the same helper the preview uses for
      // targetDimensions. The previous pad/blur branch derived the canvas
      // from the UNCROPPED short side, so cropBox + aspect preset produced
      // different export dimensions than preview (and stretched the
      // text/mask/watermark PNGs, which are built at preview dimensions).
      const resolvedDims = resolveOutputDimensions({
        sourceWidth: rawW,
        sourceHeight: rawH,
        rotateDeg: Number(rotateMode) || 0,
        cropBox: hasCustomCropBox ? {x: cropX, y: cropY, w: cropW, h: cropH} : null,
        aspectRatio: cropAspect as Parameters<typeof resolveOutputDimensions>[0]['aspectRatio'],
        maxShortEdge: 0,
      });
      let outW = resolvedDims.w;
      let outH = resolvedDims.h;

      const resCap = EXPORT_RESOLUTION_SHORT_EDGE[resolution] ?? 0;
      if (resCap > 0) {
        const capped = applyResolutionCap(outW, outH, resCap);
        outW = capped.w;
        outH = capped.h;
      }
      const isGifTarget = action === 'export' && targetFmt === 'gif';
      if (isGifTarget) {
        const maxEdge = Math.max(outW, outH);
        if (maxEdge > 480) {
          const k = 480 / maxEdge;
          outW = Math.round(outW * k);
          outH = Math.round(outH * k);
        }
      }
      outW = makeEven(outW);
      outH = makeEven(outH);
      const gifFps = Math.min(30, Math.max(8, targetFps > 0 ? targetFps : 12));

      let hasOverlayPng = false;
      if (overlayPngData) {
        const bytes = dataUrlToUint8Array(overlayPngData);
        if (bytes && bytes.length > 64) {
          await ffmpeg.writeFile('overlay.png', bytes);
          tempFilesToClean.push('overlay.png');
          hasOverlayPng = true;
        }
      }

      let hasMaskPng = false;
      if (maskPngData) {
        const maskBytes = dataUrlToUint8Array(maskPngData);
        if (maskBytes && maskBytes.length > 64) {
          await ffmpeg.writeFile('mask.png', maskBytes);
          tempFilesToClean.push('mask.png');
          hasMaskPng = true;
        }
      }

      interface ParsedTimedTextOverlay {
        vfsName: string;
        startSec: number;
        endSec: number;
        animation: string;
        animOut?: string;
        loopAnimation?: string;
        loopSpeed?: number;
        cropX?: number;
        cropY?: number;
        cropW?: number;
        cropH?: number;
        canvasW?: number;
        canvasH?: number;
        motionKeyframes?: Array<{timeOffsetSec: number; x: number; y: number}>;
        motionOriginSec?: number;
      }
      const timedTextOverlays: ParsedTimedTextOverlay[] = [];
      if (textOverlaysRaw && (action === 'export' || action === 'snapshot')) {
        try {
          const parsedArr = JSON.parse(textOverlaysRaw);
          if (Array.isArray(parsedArr)) {
            for (let ti = 0; ti < parsedArr.length; ti++) {
              const entry = parsedArr[ti] as Record<string, unknown>;
              const dataUrl = typeof entry?.pngDataUrl === 'string' ? entry.pngDataUrl : '';
              const startT = Math.max(0, Number(entry?.startSec) || 0);
              // Allow short stepped PNG frames (down to 16ms / 60fps) without overlap/ghosting
              const endT = Math.max(startT + 0.016, Number(entry?.endSec) || startT + 2);
              const anim = typeof entry?.animation === 'string' ? entry.animation : 'none';
              const animOut =
                typeof entry?.animOut === 'string' && entry.animOut !== 'none'
                  ? entry.animOut
                  : undefined;
              const loopAnim =
                typeof entry?.loopAnimation === 'string' && entry.loopAnimation !== 'none'
                  ? entry.loopAnimation
                  : undefined;
              const loopSpd = Number.isFinite(Number(entry?.loopSpeed ?? entry?.loopAnimationSpeed))
                ? Math.max(0.3, Math.min(3.5, Number(entry?.loopSpeed ?? entry?.loopAnimationSpeed)))
                : 1;
              const cW = Number(entry?.cropW);
              const cH = Number(entry?.cropH);
              const cvW = Number(entry?.canvasW);
              const cvH = Number(entry?.canvasH);
              const hasCropBox =
                Number.isFinite(cW) &&
                Number.isFinite(cH) &&
                Number.isFinite(cvW) &&
                Number.isFinite(cvH) &&
                cW > 0 &&
                cH > 0 &&
                cvW > 0 &&
                cvH > 0;
              const motionKfs = parseMotionTrackPoints(entry?.motionKeyframes);
              const motionOriginNum = Number(entry?.motionOriginSec);
              const pngBytes = dataUrl ? dataUrlToUint8Array(dataUrl) : null;
              if (pngBytes && pngBytes.length > 64) {
                const vfsName = `nle_txt_${ti}.png`;
                await ffmpeg.writeFile(vfsName, pngBytes);
                tempFilesToClean.push(vfsName);
                timedTextOverlays.push({
                  vfsName,
                  startSec: Number(startT.toFixed(3)),
                  endSec: Number(endT.toFixed(3)),
                  animation: anim,
                  animOut,
                  loopAnimation: loopAnim,
                  loopSpeed: loopSpd,
                  ...(hasCropBox
                    ? {
                        cropX: Math.max(0, Number(entry?.cropX) || 0),
                        cropY: Math.max(0, Number(entry?.cropY) || 0),
                        cropW: cW,
                        cropH: cH,
                        canvasW: cvW,
                        canvasH: cvH,
                      }
                    : {}),
                  ...(motionKfs ? {motionKeyframes: motionKfs} : {}),
                  ...(Number.isFinite(motionOriginNum) ? {motionOriginSec: Math.max(0, motionOriginNum)} : {}),
                });
              }
            }
          }
        } catch {
          // Ignore malformed text overlay JSON
        }
      }

      interface ParsedShapeOverlayPng {
        id: string;
        vfsName: string;
        startSec: number;
        endSec: number;
        centerX: number;
        centerY: number;
        boxW: number;
        boxH: number;
        canvasW: number;
        canvasH: number;
        motionKeyframes?: Array<{timeOffsetSec: number; x: number; y: number}>;
      }
      const shapeOverlayPngs: ParsedShapeOverlayPng[] = [];
      const shapeOverlayPngIds = new Set<string>();
      if (options.shapeOverlayPngsJson && (action === 'export' || action === 'snapshot')) {
        try {
          const parsedArr = JSON.parse(options.shapeOverlayPngsJson);
          if (Array.isArray(parsedArr)) {
            for (let si = 0; si < parsedArr.length; si++) {
              const entry = parsedArr[si] as Record<string, unknown>;
              const dataUrl = typeof entry?.pngDataUrl === 'string' ? entry.pngDataUrl : '';
              const pngBytes = dataUrl ? dataUrlToUint8Array(dataUrl) : null;
              const boxW = Number(entry?.boxW);
              const boxH = Number(entry?.boxH);
              const canvasW = Number(entry?.canvasW);
              const canvasH = Number(entry?.canvasH);
              if (
                !pngBytes ||
                pngBytes.length <= 64 ||
                !Number.isFinite(boxW) ||
                !Number.isFinite(boxH) ||
                !Number.isFinite(canvasW) ||
                !Number.isFinite(canvasH) ||
                boxW <= 0 ||
                boxH <= 0 ||
                canvasW <= 0 ||
                canvasH <= 0
              ) {
                continue;
              }
              const vfsName = `nle_shp_png_${si}.png`;
              await ffmpeg.writeFile(vfsName, pngBytes);
              tempFilesToClean.push(vfsName);
              const id = String(entry?.id || `shppng_${si}`);
              const startT = Math.max(0, Number(entry?.startSec) || 0);
              const endT = Math.max(startT + 0.08, Number(entry?.endSec) || startT + 2);
              const motionKfs = parseMotionTrackPoints(entry?.motionKeyframes);
              shapeOverlayPngIds.add(id);
              shapeOverlayPngs.push({
                id,
                vfsName,
                startSec: Number(startT.toFixed(3)),
                endSec: Number(endT.toFixed(3)),
                centerX: Math.max(0, Math.min(1, Number(entry?.centerX) || 0.5)),
                centerY: Math.max(0, Math.min(1, Number(entry?.centerY) || 0.5)),
                boxW,
                boxH,
                canvasW,
                canvasH,
                ...(motionKfs ? {motionKeyframes: motionKfs} : {}),
              });
            }
          }
        } catch {
          // Ignore malformed shapeOverlayPngsJson
        }
      }

      let hasWatermarkPng = false;
      if (watermarkPngData) {
        const wmBytes = dataUrlToUint8Array(watermarkPngData);
        if (wmBytes && wmBytes.length > 64) {
          await ffmpeg.writeFile('watermark.png', wmBytes);
          tempFilesToClean.push('watermark.png');
          hasWatermarkPng = true;
        }
      }

      interface ParsedClipKeyframe {
        timeOffsetSec: number;
        zoom: number;
        opacity: number;
        posX: number;
        posY: number;
        rotation: number;
        easing?: string;
      }

      const buildPiecewiseLerpExpr = (
        kfs: ParsedClipKeyframe[],
        getter: (k: ParsedClipKeyframe) => number,
        timeVar = 't'
      ): string => {
        if (kfs.length === 0) return '0';
        if (kfs.length === 1) return getter(kfs[0]).toFixed(4);
        const sorted = [...kfs].sort((a, b) => a.timeOffsetSec - b.timeOffsetSec);
        let expr = getter(sorted[sorted.length - 1]).toFixed(4);
        for (let i = sorted.length - 2; i >= 0; i--) {
          const a = sorted[i];
          const b = sorted[i + 1];
          const va = getter(a);
          const vb = getter(b);
          const dt = Math.max(0.01, b.timeOffsetSec - a.timeOffsetSec);
          // Mirror preview easing (keyframeEngine.applyEasing): the NEXT
          // keyframe's easing wins, default easeInOut.
          const frac = `min(1,max(0,(${timeVar}-${a.timeOffsetSec.toFixed(3)})/${dt.toFixed(3)}))`;
          const easingMode = b.easing ?? a.easing ?? 'easeInOut';
          const easedFrac =
            easingMode === 'linear'
              ? frac
              : easingMode === 'easeIn'
                ? `pow(${frac},3)`
                : easingMode === 'easeOut'
                  ? `(1-pow(1-${frac},3))`
                  : `if(lt(${frac},0.5),4*pow(${frac},3),1-pow(-2*${frac}+2,3)/2)`;
          const segExpr =
            Math.abs(vb - va) < 0.0001
              ? va.toFixed(4)
              : `(${va.toFixed(4)}+(${(vb - va).toFixed(4)})*${easedFrac})`;
          expr = `if(lte(${timeVar},${b.timeOffsetSec.toFixed(3)}),${segExpr},${expr})`;
        }
        return `if(lte(${timeVar},${sorted[0].timeOffsetSec.toFixed(3)}),${getter(sorted[0]).toFixed(4)},${expr})`;
      };

      const buildMotionAxisExpr = (
        pts: ReadonlyArray<{timeOffsetSec: number; x: number; y: number}>,
        axis: 'x' | 'y',
        timeVar = 't'
      ): string => {
        if (pts.length === 0) return '0.5';
        if (pts.length === 1) return pts[0][axis].toFixed(4);
        const sorted = [...pts].sort((a, b) => a.timeOffsetSec - b.timeOffsetSec);
        let expr = sorted[sorted.length - 1][axis].toFixed(4);
        for (let i = sorted.length - 2; i >= 0; i--) {
          const a = sorted[i];
          const b = sorted[i + 1];
          const va = a[axis];
          const vb = b[axis];
          const dt = Math.max(0.01, b.timeOffsetSec - a.timeOffsetSec);
          const frac = `min(1,max(0,(${timeVar}-${a.timeOffsetSec.toFixed(3)})/${dt.toFixed(3)}))`;
          const segExpr =
            Math.abs(vb - va) < 0.0001
              ? va.toFixed(4)
              : `(${va.toFixed(4)}+(${(vb - va).toFixed(4)})*${frac})`;
          expr = `if(lte(${timeVar},${b.timeOffsetSec.toFixed(3)}),${segExpr},${expr})`;
        }
        return `if(lte(${timeVar},${sorted[0].timeOffsetSec.toFixed(3)}),${sorted[0][axis].toFixed(4)},${expr})`;
      };

      const evalMotionPointAt = (
        pts: ReadonlyArray<{timeOffsetSec: number; x: number; y: number}>,
        localSec: number
      ): {x: number; y: number} => {
        const sorted = [...pts].sort((a, b) => a.timeOffsetSec - b.timeOffsetSec);
        if (localSec <= sorted[0].timeOffsetSec) return {x: sorted[0].x, y: sorted[0].y};
        const last = sorted[sorted.length - 1];
        if (localSec >= last.timeOffsetSec) return {x: last.x, y: last.y};
        for (let i = 0; i < sorted.length - 1; i++) {
          const a = sorted[i];
          const b = sorted[i + 1];
          if (localSec >= a.timeOffsetSec && localSec <= b.timeOffsetSec) {
            const span = Math.max(1e-6, b.timeOffsetSec - a.timeOffsetSec);
            const u = (localSec - a.timeOffsetSec) / span;
            return {x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u};
          }
        }
        return {x: last.x, y: last.y};
      };

      // Maps the export graph's segment-local SOURCE time `t` to TIMELINE-local
      // seconds (the domain keyframe offsets live in). Keyframe filters run
      // BEFORE the speed setpts pass, so without this mapping a keyframe at
      // timeline 1s on a 2x clip fired at source 1s (timeline 0.5s) in export.
      const buildSourceToTimelineExpr = (
        sourceDurSec: number,
        baseSpeed: number,
        ramp: VideoSpeedRampPreset,
        reversed: boolean
      ): string => {
        const srcDur = Math.max(0.05, sourceDurSec);
        const base = Math.min(4, Math.max(0.25, Number(baseSpeed) || 1));
        const forwardTl = (v: string): string => {
          if (!ramp || ramp === 'none') return `(${v}/${base.toFixed(4)})`;
          const {s1, s2, s3} = getSpeedRampProfile(ramp, base);
          const third = srcDur / 3;
          const t1 = third / s1;
          const t2 = t1 + third / s2;
          return `if(lte(${v},${third.toFixed(4)}),(${v}/${s1.toFixed(4)}),if(lte(${v},${(2 * third).toFixed(4)}),${t1.toFixed(4)}+(${v}-${third.toFixed(4)})/${s2.toFixed(4)},${t2.toFixed(4)}+(${v}-${(2 * third).toFixed(4)})/${s3.toFixed(4)}))`;
        };
        if (!reversed) return forwardTl('t');
        const totalTl =
          srcDur /
          (ramp && ramp !== 'none' ? getSpeedRampProfile(ramp, base).avgSpeed : base);
        return `(${totalTl.toFixed(4)}-${forwardTl(`(${srcDur.toFixed(4)}-t)`)})`;
      };

      interface ClipFilterOverride {
        colorGrading?: Partial<ColorGradingSettings>;
        colorFilter?: string;
        cropBox?: {x: number; y: number; w: number; h: number};
        rotateDeg?: number;
        flipH?: boolean;
        flipV?: boolean;
        vfx?: Partial<VisualEffectsSettings>;
        blendMode?: ClipBlendMode;
        mask?: ClipMaskSettings;
        cubeLutVfs?: string | null;
      }

      // [VE-05] Parametric Feather / Linear / Radial / Circle / Rect / Invert Alpha Mask for FFmpeg
      const buildClipMaskAlphaFilter = (mask: ClipMaskSettings | undefined): string | null => {
        if (!mask || !mask.shape || mask.shape === 'none') return null;
        const cx = Math.max(0, Math.min(1, Number(mask.posX ?? 0.5))).toFixed(3);
        const cy = Math.max(0, Math.min(1, Number(mask.posY ?? 0.5))).toFixed(3);
        const scale = Math.max(0.1, Math.min(1.5, Number(mask.scale ?? 0.7)));
        const featherNorm = Math.max(0.005, Math.min(0.45, (Number(mask.feather ?? 15) / 100) * 0.42));
        const inv = Boolean(mask.invert);
        const wrapInv = (expr01: string) =>
          inv ? `255*(1-clip(${expr01},0,1))` : `255*clip(${expr01},0,1)`;

        let alphaExpr = '255';
        if (mask.shape === 'circle' || mask.shape === 'radial') {
          const rad = Math.max(0.05, scale * 0.5);
          const fSpan = Math.max(0.008, featherNorm);
          const distExpr = `hypot((X/W-${cx}),(Y/H-${cy})*(H/W))`;
          const inner = Math.max(0, rad - fSpan).toFixed(4);
          const outer = (rad + fSpan).toFixed(4);
          alphaExpr = wrapInv(`(${outer}-${distExpr})/(${outer}-${inner})`);
        } else if (mask.shape === 'rect') {
          const half = Math.max(0.05, scale * 0.48);
          const fSpan = Math.max(0.008, featherNorm);
          const dRect = `max(abs(X/W-${cx}),abs(Y/H-${cy}))`;
          const inner = Math.max(0, half - fSpan).toFixed(4);
          const outer = (half + fSpan).toFixed(4);
          alphaExpr = wrapInv(`(${outer}-${dRect})/(${outer}-${inner})`);
        } else if (mask.shape === 'linear') {
          const angRad = ((Number(mask.angle ?? 0) * Math.PI) / 180);
          const ca = Math.cos(angRad).toFixed(4);
          const sa = Math.sin(angRad).toFixed(4);
          const fSpan = Math.max(0.008, featherNorm);
          const proj = `((X/W-${cx})*(${ca})+(Y/H-${cy})*(${sa}))`;
          alphaExpr = wrapInv(`(${fSpan.toFixed(4)}-${proj})/(${(fSpan * 2).toFixed(4)})`);
        } else {
          return null;
        }
        return `format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='${alphaExpr}'`;
      };

      // O-1: Reuse exported buildColorFilterPresetStr so Preview and Export presets stay synchronized.

      // [Roadmap Stage 2 #1, #3] Supports global + per-clip Color Grading, Color Filter Preset, Selective HSL, RGB Tone Curves & Real 3D .cube LUT (`lut3d`)
      const buildColorGradeFilters = (
        override?: Partial<ColorGradingSettings>,
        overrideLutVfs?: string | null,
        overrideColorFilter?: string
      ): string[] => {
        const g: string[] = [];
        const clipFilterF = buildColorFilterPresetStr(overrideColorFilter);
        if (clipFilterF) g.push(clipFilterF);
        const addVal = (base: number, delta: number | undefined, min: number, max: number) =>
          Math.min(max, Math.max(min, base + (typeof delta === 'number' && Number.isFinite(delta) ? delta : 0)));

        const brPct = addVal(brightnessPct, override?.brightness, -50, 50);
        const ctPct = addVal(contrastPct, override?.contrast, -50, 60);
        const satPct = addVal(saturationPct, override?.saturation, -100, 100);
        const expPct = addVal(exposurePct, override?.exposure, -50, 50);
        const hiPct = addVal(highlightsPct, override?.highlights, -50, 50);
        const shPct = addVal(shadowsPct, override?.shadows, -50, 50);
        const tmpPct = addVal(tempPct, override?.temperature, -40, 40);
        const tntPct = addVal(tintPct, override?.tint, -40, 40);
        const shpPct = addVal(sharpnessPct, override?.sharpness, 0, 100);
        const vigPct = addVal(vignettePct, override?.vignette, 0, 100);
        const lftPct = addVal(liftPct, override?.lift, -40, 40);
        const gmaPct = addVal(gammaPct, override?.gamma, -40, 40);
        const gnPct = addVal(gainPct, override?.gain, -40, 40);
        const effHue = addVal(hslHueShift, override?.hslHueShift, -180, 180);
        const effHslSat = addVal(hslSatBoost, override?.hslSatBoost, -100, 100);
        const effHslLum = addVal(hslLumShift, override?.hslLumShift, -50, 50);
        const effCurveSh = addVal(curveShadow, override?.curveShadow, -40, 40);
        const effCurveMid = addVal(curveMid, override?.curveMid, -40, 40);
        const effCurveHi = addVal(curveHighlight, override?.curveHighlight, -40, 40);

        const effBright = brPct + expPct * 0.65 + effHslLum * 0.45;
        const hasEq =
          Math.abs(effBright) > 0.5 ||
          Math.abs(ctPct) > 0.5 ||
          Math.abs(satPct) > 0.5 ||
          Math.abs(gmaPct) > 0.5;
        if (hasEq) {
          const b = (effBright / 150).toFixed(3);
          const c = (1 + ctPct / 100).toFixed(3);
          const s = Math.max(0, 1 + satPct / 100).toFixed(3);
          const gm = Math.max(0.4, Math.min(2.2, 1 + gmaPct / 65)).toFixed(3);
          g.push(`eq=brightness=${b}:contrast=${c}:saturation=${s}:gamma=${gm}`);
        }
        if (Math.abs(effHue) > 1 || Math.abs(effHslSat) > 1) {
          const sFactor = Math.max(0, Math.min(3, 1 + effHslSat / 100)).toFixed(3);
          g.push(`hue=h=${effHue.toFixed(1)}:s=${sFactor}`);
        }
        if (
          Math.abs(effCurveSh) > 1 ||
          Math.abs(effCurveMid) > 1 ||
          Math.abs(effCurveHi) > 1
        ) {
          const clampC = (v: number) => Math.max(0.02, Math.min(0.98, v)).toFixed(3);
          const p25 = clampC(0.25 + (effCurveSh / 40) * 0.14);
          const p50 = clampC(0.5 + (effCurveMid / 40) * 0.16);
          const p75 = clampC(0.75 + (effCurveHi / 40) * 0.14);
          g.push(`curves=all='0/0 0.25/${p25} 0.5/${p50} 0.75/${p75} 1/1'`);
        }
        if (
          Math.abs(tmpPct) > 0.5 ||
          Math.abs(tntPct) > 0.5 ||
          Math.abs(lftPct) > 0.5 ||
          Math.abs(gnPct) > 0.5 ||
          Math.abs(shPct) > 0.5 ||
          Math.abs(hiPct) > 0.5
        ) {
          const shift = tmpPct / 240;
          const negShift = -tmpPct / 240;
          const gShift = -tntPct / 260;
          const liftShift = lftPct / 180 + shPct / 220;
          const gainShift = gnPct / 180 + hiPct / 220;
          const clampCb = (v: number) => Math.max(-0.85, Math.min(0.85, v)).toFixed(3);
          g.push(
            `colorbalance=rs=${clampCb(shift + liftShift)}:gs=${clampCb(gShift + liftShift)}:bs=${clampCb(negShift + liftShift)}:rm=${clampCb(shift)}:gm=${clampCb(gShift)}:bm=${clampCb(negShift)}:rh=${clampCb(gainShift)}:gh=${clampCb(gainShift)}:bh=${clampCb(gainShift)}`
          );
        }
        const lutFile = overrideLutVfs || globalCubeLutVfs;
        if (lutFile) {
          g.push(`lut3d=file='${lutFile}'`);
        }
        if (shpPct > 2) {
          const amount = Math.min(2.5, Number((shpPct / 50).toFixed(2)) || 0.8);
          g.push(`unsharp=5:5:${amount}:5:5:0.0`);
        }
        if (vigPct > 1) {
          const angleRad = Math.PI / 7 + (vigPct / 100) * (Math.PI / 2.6);
          g.push(`vignette=angle=${angleRad.toFixed(3)}`);
        }
        return g;
      };

      // Build pre-framing filters: Rotate, Flip, On-Screen CropBox, Zoom, Color Grading, 3D LUT, Visual FX, Sharpness, Vignette, Stabilization, ChromaKey
      const buildPreFilters = (
        clipZoomOverride?: number,
        skipChromaKey = false,
        clipOverride?: ClipFilterOverride
      ): string[] => {
        const f: string[] = [];
        const effRotate =
          clipOverride?.rotateDeg !== undefined ? String(clipOverride.rotateDeg) : rotateMode;
        const effFlipH = clipOverride?.flipH !== undefined ? Boolean(clipOverride.flipH) : flipH;
        const effFlipV = clipOverride?.flipV !== undefined ? Boolean(clipOverride.flipV) : flipV;
        if (effRotate === '90') f.push('transpose=1');
        else if (effRotate === '180') f.push('transpose=1,transpose=1');
        else if (effRotate === '270') f.push('transpose=2');
        if (effFlipH) f.push('hflip');
        if (effFlipV) f.push('vflip');
        if (stabilization || clipOverride?.vfx?.stabilization) {
          f.push('deshake=edge=mirror');
        }
        const cb = clipOverride?.cropBox;
        const effCropX = cb ? Math.max(0, Math.min(0.9, cb.x)) : cropX;
        const effCropY = cb ? Math.max(0, Math.min(0.9, cb.y)) : cropY;
        const effCropW = cb ? Math.max(0.1, Math.min(1 - effCropX, cb.w)) : cropW;
        const effCropH = cb ? Math.max(0.1, Math.min(1 - effCropY, cb.h)) : cropH;
        const effHasCrop =
          effCropW < 0.992 || effCropH < 0.992 || effCropX > 0.008 || effCropY > 0.008;
        if (effHasCrop) {
          f.push(
            `crop='max(2,trunc(iw*${effCropW.toFixed(4)}/2)*2)':'max(2,trunc(ih*${effCropH.toFixed(4)}/2)*2)':'trunc(iw*${effCropX.toFixed(4)}/2)*2':'trunc(ih*${effCropY.toFixed(4)}/2)*2'`
          );
        }
        const effZoom = Math.min(3, Math.max(0.5, clipZoomOverride ?? zoom));
        if (effZoom > 1.01) {
          f.push(`crop='trunc(iw/${effZoom.toFixed(2)}/2)*2':'trunc(ih/${effZoom.toFixed(2)}/2)*2'`);
        }
        f.push(
          ...buildColorGradeFilters(
            clipOverride?.colorGrading,
            clipOverride?.cubeLutVfs,
            clipOverride?.colorFilter
          )
        );
        if (clipOverride?.vfx?.visualFx && clipOverride.vfx.visualFx !== 'none') {
          f.push(
            ...buildVisualFxPreFilters(
              clipOverride.vfx.visualFx,
              clipOverride.vfx.visualFxIntensity ?? 75
            )
          );
        } else if (!hasTimelineFxClips && visualFx && visualFx !== 'none') {
          f.push(...buildVisualFxPreFilters(visualFx, visualFxIntensity));
        }
        const effChromaOn =
          clipOverride?.vfx?.chromaKeyEnabled !== undefined
            ? Boolean(clipOverride.vfx.chromaKeyEnabled)
            : chromaKeyEnabled;
        if (effChromaOn && !skipChromaKey) {
          const ckCol = (clipOverride?.vfx?.chromaKeyColor || options.chromaKeyColor || '#00FF00').replace('#', '0x');
          const ckSim = Math.min(
            0.6,
            Math.max(0.05, (Number(clipOverride?.vfx?.chromaKeySimilarity ?? options.chromaKeySimilarity) || 25) / 100)
          );
          f.push(`colorkey=${ckCol}:${ckSim.toFixed(2)}:0.1`);
        }
        return f;
      };

      interface ClipAnimExportSpec {
        animIn?: string;
        animInDurationSec?: number;
        animOut?: string;
        animOutDurationSec?: number;
        animCombo?: string;
        animComboIntensity?: number;
      }

      const appendClipAnimationPasses = (
        graphLines: string[],
        inPad: string,
        anim: ClipAnimExportSpec | undefined,
        effDur: number
      ): string => {
        if (!anim) return inPad;
        const aIn = anim.animIn && anim.animIn !== 'none' ? anim.animIn : 'none';
        const aOut = anim.animOut && anim.animOut !== 'none' ? anim.animOut : 'none';
        const aCombo = anim.animCombo && anim.animCombo !== 'none' ? anim.animCombo : 'none';
        if (aIn === 'none' && aOut === 'none' && aCombo === 'none') return inPad;

        let pad = inPad;
        let stepIdx = 0;
        const nextPad = (tag: string) => `canim_${tag}_${++stepIdx}`;
        const safeDur = Math.max(0.2, effDur);

        // 1. IN Animation
        if (aIn !== 'none') {
          const dIn = Number(Math.max(0.15, Math.min(safeDur * 0.85, anim.animInDurationSec || 0.6)).toFixed(2));
          if (aIn === 'fade_in') {
            const outP = nextPad('in');
            graphLines.push(`[${pad}]fade=t=in:st=0:d=${dIn}[${outP}]`);
            pad = outP;
          } else if (aIn === 'zoom_in') {
            const bgP = nextPad('inbg');
            const fgP = nextPad('infg');
            const outP = nextPad('in');
            graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
            graphLines.push(
              `[${pad}]scale=w='max(16,trunc(${outW}*(0.58+0.42*min(1,t/${dIn}))/2)*2)':h='max(16,trunc(${outH}*(0.58+0.42*min(1,t/${dIn}))/2)*2)':eval=frame[${fgP}]`
            );
            graphLines.push(`[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2':shortest=1,fade=t=in:st=0:d=${(dIn * 0.55).toFixed(2)}[${outP}]`);
            pad = outP;
          } else if (aIn === 'zoom_out') {
            const outP = nextPad('in');
            graphLines.push(
              `[${pad}]scale=w='trunc(${outW}*(1.0+0.52*max(0,1-t/${dIn}))/2)*2':h='trunc(${outH}*(1.0+0.52*max(0,1-t/${dIn}))/2)*2':eval=frame,crop=${outW}:${outH}:(iw-ow)/2:(ih-oh)/2,fade=t=in:st=0:d=${(dIn * 0.45).toFixed(2)}[${outP}]`
            );
            pad = outP;
          } else if (aIn === 'slide_left' || aIn === 'slide_right' || aIn === 'slide_up' || aIn === 'slide_down') {
            const bgP = nextPad('inbg');
            const outP = nextPad('in');
            const xExpr =
              aIn === 'slide_left'
                ? `if(lt(t,${dIn}),${outW}*(1-t/${dIn})*(1-t/${dIn}),0)`
                : aIn === 'slide_right'
                  ? `if(lt(t,${dIn}),-${outW}*(1-t/${dIn})*(1-t/${dIn}),0)`
                  : '0';
            const yExpr =
              aIn === 'slide_up'
                ? `if(lt(t,${dIn}),${outH}*(1-t/${dIn})*(1-t/${dIn}),0)`
                : aIn === 'slide_down'
                  ? `if(lt(t,${dIn}),-${outH}*(1-t/${dIn})*(1-t/${dIn}),0)`
                  : '0';
            graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
            graphLines.push(`[${bgP}][${pad}]overlay=x='${xExpr}':y='${yExpr}':shortest=1[${outP}]`);
            pad = outP;
          } else if (aIn === 'spin_in') {
            const outP = nextPad('in');
            graphLines.push(
              `[${pad}]rotate='if(lt(t,${dIn}),-2.44*(1-t/${dIn})*(1-t/${dIn}),0)':fillcolor=black,fade=t=in:st=0:d=${(dIn * 0.55).toFixed(2)}[${outP}]`
            );
            pad = outP;
          } else if (aIn === 'shake_in') {
            const outP = nextPad('in');
            const sw = makeEven(Math.round(outW * 1.12));
            const sh = makeEven(Math.round(outH * 1.12));
            graphLines.push(
              `[${pad}]scale=${sw}:${sh},crop=${outW}:${outH}:'(iw-ow)/2+if(lt(t,${dIn}),sin(t*36)*${Math.round(outW * 0.045)}*(1-t/${dIn}),0)':'(ih-oh)/2+if(lt(t,${dIn}),cos(t*28)*${Math.round(outH * 0.035)}*(1-t/${dIn}),0)'[${outP}]`
            );
            pad = outP;
          } else if (aIn === 'flash_in') {
            const outP = nextPad('in');
            graphLines.push(
              `[${pad}]eq=brightness='if(lt(t,${dIn}),0.72*(1-t/${dIn})*(1-t/${dIn}),0)':eval=frame[${outP}]`
            );
            pad = outP;
          } else if (aIn === 'blur_in') {
            const outP = nextPad('in');
            const midT = (dIn * 0.55).toFixed(2);
            graphLines.push(
              `[${pad}]gblur=sigma=8:enable='lt(t,${midT})',gblur=sigma=3:enable='between(t,${midT},${dIn})',fade=t=in:st=0:d=${(dIn * 0.4).toFixed(2)}[${outP}]`
            );
            pad = outP;
          } else if (aIn === 'glitch_in') {
            const outP = nextPad('in');
            graphLines.push(
              `[${pad}]rgbashift=rh=9:bh=-9:enable='lt(t,${dIn})',eq=contrast=1.24:enable='lt(t,${dIn})',fade=t=in:st=0:d=${(dIn * 0.38).toFixed(2)}[${outP}]`
            );
            pad = outP;
          } else if (aIn === 'pop_in') {
            const bgP = nextPad('inbg');
            const fgP = nextPad('infg');
            const outP = nextPad('in');
            graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
            graphLines.push(
              `[${pad}]scale=w='max(16,trunc(${outW}*(0.55+0.45*min(1,t/${dIn})+0.12*sin(min(1,t/${dIn})*PI))/2)*2)':h='max(16,trunc(${outH}*(0.55+0.45*min(1,t/${dIn})+0.12*sin(min(1,t/${dIn})*PI))/2)*2)':eval=frame[${fgP}]`
            );
            graphLines.push(`[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2':shortest=1,fade=t=in:st=0:d=${(dIn * 0.4).toFixed(2)}[${outP}]`);
            pad = outP;
          } else if (aIn === 'bounce_in') {
            const bgP = nextPad('inbg');
            const fgP = nextPad('infg');
            const outP = nextPad('in');
            const hopFreq = ((3 * Math.PI) / dIn).toFixed(2);
            graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
            graphLines.push(
              `[${pad}]scale=w='max(16,trunc(${outW}*(0.82+0.18*min(1,t/${dIn}))/2)*2)':h='max(16,trunc(${outH}*(0.82+0.18*min(1,t/${dIn}))/2)*2)':eval=frame[${fgP}]`
            );
            graphLines.push(
              `[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2-if(lt(t,${dIn}),abs(sin(t*${hopFreq}))*(1-t/${dIn})*${outH}*0.1,0)':shortest=1,fade=t=in:st=0:d=${(dIn * 0.4).toFixed(2)}[${outP}]`
            );
            pad = outP;
          } else if (aIn === 'roll_in') {
            const bgP = nextPad('inbg');
            const fgP = nextPad('infg');
            const outP = nextPad('in');
            graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
            graphLines.push(
              `[${pad}]scale=w='max(16,trunc(${outW}*(0.78+0.22*min(1,t/${dIn}))/2)*2)':h='max(16,trunc(${outH}*(0.78+0.22*min(1,t/${dIn}))/2)*2)':eval=frame,rotate='if(lt(t,${dIn}),-2.09*pow(1-t/${dIn},3),0)':fillcolor=black[${fgP}]`
            );
            graphLines.push(
              `[${bgP}][${fgP}]overlay=x='(W-w)/2+if(lt(t,${dIn}),${outW}*0.35*pow(1-t/${dIn},3),0)':y='(H-h)/2+if(lt(t,${dIn}),${outH}*0.18*pow(1-t/${dIn},3),0)':shortest=1,fade=t=in:st=0:d=${(dIn * 0.45).toFixed(2)}[${outP}]`
            );
            pad = outP;
          } else if (aIn === 'swing_in') {
            const outP = nextPad('in');
            const sw = makeEven(Math.round(outW * 1.12));
            const sh = makeEven(Math.round(outH * 1.12));
            const swingFreq = ((4 * Math.PI) / dIn).toFixed(2);
            graphLines.push(
              `[${pad}]scale=${sw}:${sh},rotate='if(lt(t,${dIn}),sin(t*${swingFreq})*(1-t/${dIn})*0.21-(1-t/${dIn})*0.14,0)':fillcolor=black,crop=${outW}:${outH}:(iw-ow)/2:(ih-oh)/2,fade=t=in:st=0:d=${(dIn * 0.4).toFixed(2)}[${outP}]`
            );
            pad = outP;
          } else if (aIn === 'elastic_in') {
            const bgP = nextPad('inbg');
            const fgP = nextPad('infg');
            const outP = nextPad('in');
            graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
            graphLines.push(
              `[${pad}]scale=w='max(16,trunc(${outW}*max(0.25,0.5+0.5*min(1,t/${dIn})+0.22*sin(min(1,t/${dIn})*3*PI)*(1-min(1,t/${dIn})))/2)*2)':h='max(16,trunc(${outH}*max(0.25,0.5+0.5*min(1,t/${dIn})+0.22*sin(min(1,t/${dIn})*3*PI)*(1-min(1,t/${dIn})))/2)*2)':eval=frame[${fgP}]`
            );
            graphLines.push(`[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2':shortest=1,fade=t=in:st=0:d=${(dIn * 0.4).toFixed(2)}[${outP}]`);
            pad = outP;
          } else if (aIn === 'tada_in') {
            const outP = nextPad('in');
            const sw = makeEven(Math.round(outW * 1.12));
            const sh = makeEven(Math.round(outH * 1.12));
            const tadaFreq = ((4 * Math.PI) / dIn).toFixed(2);
            graphLines.push(
              `[${pad}]scale=${sw}:${sh},rotate='if(lt(t,${dIn}),sin(t*${tadaFreq})*(1-t/${dIn})*0.16,0)':fillcolor=black,crop=${outW}:${outH}:(iw-ow)/2:(ih-oh)/2,fade=t=in:st=0:d=${(dIn * 0.4).toFixed(2)}[${outP}]`
            );
            pad = outP;
          } else if (aIn === 'rubber_in') {
            const bgP = nextPad('inbg');
            const fgP = nextPad('infg');
            const outP = nextPad('in');
            graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
            graphLines.push(
              `[${pad}]scale=w='max(16,trunc(${outW}*max(0.35,0.65+0.35*min(1,t/${dIn})+0.15*sin(min(1,t/${dIn})*3*PI)*(1-min(1,t/${dIn})))/2)*2)':h='max(16,trunc(${outH}*max(0.35,0.65+0.35*min(1,t/${dIn})+0.15*sin(min(1,t/${dIn})*3*PI)*(1-min(1,t/${dIn})))/2)*2)':eval=frame[${fgP}]`
            );
            graphLines.push(
              `[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2-if(lt(t,${dIn}),sin(min(1,t/${dIn})*3*PI)*(1-t/${dIn})*${outH}*0.04,0)':shortest=1,fade=t=in:st=0:d=${(dIn * 0.4).toFixed(2)}[${outP}]`
            );
            pad = outP;
          } else if (aIn === 'drop_in') {
            const bgP = nextPad('inbg');
            const fgP = nextPad('infg');
            const outP = nextPad('in');
            const hopFreq = ((3 * Math.PI) / dIn).toFixed(2);
            graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
            graphLines.push(
              `[${pad}]scale=w='max(16,trunc(${outW}*(0.85+0.15*min(1,t/${dIn}))/2)*2)':h='max(16,trunc(${outH}*(0.85+0.15*min(1,t/${dIn}))/2)*2)':eval=frame[${fgP}]`
            );
            graphLines.push(
              `[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2-if(lt(t,${dIn}),pow(1-t/${dIn},1.5)*${outH}*0.42+abs(sin(t*${hopFreq}))*(1-t/${dIn})*${outH}*0.05,0)':shortest=1,fade=t=in:st=0:d=${(dIn * 0.45).toFixed(2)}[${outP}]`
            );
            pad = outP;
          } else if (aIn === 'rise_in') {
            const bgP = nextPad('inbg');
            const fgP = nextPad('infg');
            const outP = nextPad('in');
            graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
            graphLines.push(
              `[${pad}]scale=w='max(16,trunc(${outW}*(0.9+0.1*min(1,t/${dIn}))/2)*2)':h='max(16,trunc(${outH}*(0.9+0.1*min(1,t/${dIn}))/2)*2)':eval=frame[${fgP}]`
            );
            graphLines.push(
              `[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2+if(lt(t,${dIn}),pow(1-t/${dIn},3)*${outH}*0.38,0)':shortest=1,fade=t=in:st=0:d=${(dIn * 0.45).toFixed(2)}[${outP}]`
            );
            pad = outP;
          } else if (aIn === 'twist_in') {
            const bgP = nextPad('inbg');
            const fgP = nextPad('infg');
            const outP = nextPad('in');
            graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
            graphLines.push(
              `[${pad}]scale=w='max(16,trunc(${outW}*(0.55+0.45*min(1,t/${dIn})+0.1*sin(min(1,t/${dIn})*PI))/2)*2)':h='max(16,trunc(${outH}*(0.55+0.45*min(1,t/${dIn})+0.1*sin(min(1,t/${dIn})*PI))/2)*2)':eval=frame,rotate='if(lt(t,${dIn}),2.79*pow(1-t/${dIn},3),0)':fillcolor=black[${fgP}]`
            );
            graphLines.push(`[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2':shortest=1,fade=t=in:st=0:d=${(dIn * 0.45).toFixed(2)}[${outP}]`);
            pad = outP;
          } else {
            // Pack06 Parametric IN fallback (34 new CapCut presets via AnimParamSpec)
            const spec = getAnimInParamSpec(aIn as ClipAnimInPreset);
            if (spec) {
              const dir = spec.dir ?? 1;
              const pExpr = `min(1,t/${dIn})`;
              const decExpr = `max(0,1-t/${dIn})`;
              const easeOutExpr = `(1-pow(${decExpr},3))`;
              switch (spec.family) {
                case 'zoom': {
                  const amt = spec.amount ?? 0.35;
                  const bgP = nextPad('inbg');
                  const fgP = nextPad('infg');
                  const outP = nextPad('in');
                  const blurTail =
                    amt > 0.5 ? `,gblur=sigma=5:enable='lt(t,${(dIn * 0.5).toFixed(2)})'` : '';
                  graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                  graphLines.push(
                    `[${pad}]scale=w='max(16,trunc(${outW}*(${(1 - amt).toFixed(2)}+${amt.toFixed(2)}*${easeOutExpr})/2)*2)':h='max(16,trunc(${outH}*(${(1 - amt).toFixed(2)}+${amt.toFixed(2)}*${easeOutExpr})/2)*2)':eval=frame${blurTail}[${fgP}]`
                  );
                  graphLines.push(
                    `[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2':shortest=1,fade=t=in:st=0:d=${(dIn * 0.45).toFixed(2)}[${outP}]`
                  );
                  pad = outP;
                  break;
                }
                case 'flip': {
                  // Approximation: 3D flip simulated via non-uniform scaleX/scaleY foreshortening on black bg
                  const bgP = nextPad('inbg');
                  const fgP = nextPad('infg');
                  const outP = nextPad('in');
                  graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                  const wExpr =
                    spec.axis === 'x'
                      ? `max(8,trunc(${outW}*max(0.06,${easeOutExpr})/2)*2)`
                      : String(outW);
                  const hExpr =
                    spec.axis === 'x'
                      ? String(outH)
                      : `max(8,trunc(${outH}*max(0.06,${easeOutExpr})/2)*2)`;
                  graphLines.push(`[${pad}]scale=w='${wExpr}':h='${hExpr}':eval=frame[${fgP}]`);
                  graphLines.push(
                    `[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2':shortest=1,fade=t=in:st=0:d=${(dIn * 0.4).toFixed(2)}[${outP}]`
                  );
                  pad = outP;
                  break;
                }
                case 'stretch':
                case 'elastic': {
                  const isElastic = spec.family === 'elastic';
                  const bgP = nextPad('inbg');
                  const fgP = nextPad('infg');
                  const outP = nextPad('in');
                  const osc = isElastic
                    ? `0.26*sin(${pExpr}*3.5*PI)*${decExpr}`
                    : `0.34*sin(${pExpr}*PI)*${decExpr}`;
                  const prim = isElastic
                    ? `max(0.25,0.55+0.45*${easeOutExpr}+${osc})`
                    : `max(0.18,0.22+0.78*${easeOutExpr}+${osc})`;
                  const sec = isElastic
                    ? `max(0.5,1.2-0.2*${easeOutExpr}-0.6*(${osc}))`
                    : `max(0.55,1.35-0.35*${easeOutExpr}-0.5*(${osc}))`;
                  const wExpr = `max(16,trunc(${outW}*(${spec.axis === 'x' ? prim : sec})/2)*2)`;
                  const hExpr = `max(16,trunc(${outH}*(${spec.axis === 'x' ? sec : prim})/2)*2)`;
                  graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                  graphLines.push(`[${pad}]scale=w='${wExpr}':h='${hExpr}':eval=frame[${fgP}]`);
                  graphLines.push(
                    `[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2':shortest=1,fade=t=in:st=0:d=${(dIn * 0.35).toFixed(2)}[${outP}]`
                  );
                  pad = outP;
                  break;
                }
                case 'wipe': {
                  const bgP = nextPad('inbg');
                  const fgP = nextPad('infg');
                  const outP = nextPad('in');
                  graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                  if (spec.axis === 'x') {
                    const cw = `max(2,trunc(iw*max(0.02,${easeOutExpr})/2)*2)`;
                    const cx = dir < 0 ? 'iw-ow' : '0';
                    const ox = dir < 0 ? 'W-w' : '0';
                    graphLines.push(`[${pad}]crop=w='${cw}':h=ih:x='${cx}':y=0[${fgP}]`);
                    graphLines.push(`[${bgP}][${fgP}]overlay=x='${ox}':y=0:shortest=1[${outP}]`);
                  } else {
                    const ch = `max(2,trunc(ih*max(0.02,${easeOutExpr})/2)*2)`;
                    const cy = dir < 0 ? 'ih-oh' : '0';
                    const oy = dir < 0 ? 'H-h' : '0';
                    graphLines.push(`[${pad}]crop=w=iw:h='${ch}':x=0:y='${cy}'[${fgP}]`);
                    graphLines.push(`[${bgP}][${fgP}]overlay=x=0:y='${oy}':shortest=1[${outP}]`);
                  }
                  pad = outP;
                  break;
                }
                case 'center_reveal': {
                  const bgP = nextPad('inbg');
                  const fgP = nextPad('infg');
                  const outP = nextPad('in');
                  graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                  if (spec.axis === 'x') {
                    graphLines.push(
                      `[${pad}]crop=w='max(2,trunc(iw*max(0.02,${easeOutExpr})/2)*2)':h=ih:x='(iw-ow)/2':y=0[${fgP}]`
                    );
                    graphLines.push(`[${bgP}][${fgP}]overlay=x='(W-w)/2':y=0:shortest=1[${outP}]`);
                  } else {
                    graphLines.push(
                      `[${pad}]crop=w=iw:h='max(2,trunc(ih*max(0.02,${easeOutExpr})/2)*2)':x=0:y='(ih-oh)/2'[${fgP}]`
                    );
                    graphLines.push(`[${bgP}][${fgP}]overlay=x=0:y='(H-h)/2':shortest=1[${outP}]`);
                  }
                  pad = outP;
                  break;
                }
                case 'blind': {
                  // Approximation: venetian blind slats via 3-stage stepped drawgrid bars + fade-in
                  const outP = nextPad('in');
                  const t1 = (dIn * 0.33).toFixed(2);
                  const t2 = (dIn * 0.66).toFixed(2);
                  const cell = spec.axis === 'x' ? Math.max(16, Math.round(outH / 8)) : Math.max(16, Math.round(outW / 8));
                  const gridArgs = (thick: number) =>
                    spec.axis === 'x' ? `w=0:h=${cell}:t=${thick}` : `w=${cell}:h=0:t=${thick}`;
                  graphLines.push(
                    `[${pad}]drawgrid=${gridArgs(Math.round(cell * 0.65))}:c=black@0.95:enable='lt(t,${t1})',drawgrid=${gridArgs(Math.round(cell * 0.35))}:c=black@0.92:enable='between(t,${t1},${t2})',drawgrid=${gridArgs(Math.max(2, Math.round(cell * 0.14)))}:c=black@0.85:enable='between(t,${t2},${dIn})',fade=t=in:st=0:d=${(dIn * 0.45).toFixed(2)}[${outP}]`
                  );
                  pad = outP;
                  break;
                }
                case 'puzzle': {
                  // Approximation: puzzle tile reveal approximated via dynamic inset crop + scale-in on black bg
                  const bgP = nextPad('inbg');
                  const fgP = nextPad('infg');
                  const outP = nextPad('in');
                  graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                  graphLines.push(
                    `[${pad}]crop=w='max(16,trunc(iw*(0.44+0.56*${easeOutExpr})/2)*2)':h='max(16,trunc(ih*(0.66+0.34*${easeOutExpr})/2)*2)':x='(iw-ow)/2':y='(ih-oh)/2'[${fgP}]`
                  );
                  graphLines.push(
                    `[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2':shortest=1,fade=t=in:st=0:d=${(dIn * 0.45).toFixed(2)}[${outP}]`
                  );
                  pad = outP;
                  break;
                }
                case 'vortex': {
                  const bgP = nextPad('inbg');
                  const fgP = nextPad('infg');
                  const outP = nextPad('in');
                  graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                  graphLines.push(
                    `[${pad}]scale=w='max(16,trunc(${outW}*(0.2+0.8*${easeOutExpr})/2)*2)':h='max(16,trunc(${outH}*(0.2+0.8*${easeOutExpr})/2)*2)':eval=frame,rotate='if(lt(t,${dIn}),${(5.58 * dir).toFixed(2)}*pow(${decExpr},2),0)':fillcolor=black,gblur=sigma=4:enable='lt(t,${(dIn * 0.55).toFixed(2)})'[${fgP}]`
                  );
                  graphLines.push(
                    `[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2':shortest=1,fade=t=in:st=0:d=${(dIn * 0.45).toFixed(2)}[${outP}]`
                  );
                  pad = outP;
                  break;
                }
                case 'wiper': {
                  const bgP = nextPad('inbg');
                  const fgP = nextPad('infg');
                  const outP = nextPad('in');
                  graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                  graphLines.push(
                    `[${pad}]rotate='if(lt(t,${dIn}),${(-0.73 * dir).toFixed(2)}*pow(${decExpr},2),0)':fillcolor=black,crop=w='max(8,trunc(iw*(0.15+0.85*${easeOutExpr})/2)*2)':h=ih:x=0:y=0[${fgP}]`
                  );
                  graphLines.push(
                    `[${bgP}][${fgP}]overlay=x=0:y=0:shortest=1,fade=t=in:st=0:d=${(dIn * 0.4).toFixed(2)}[${outP}]`
                  );
                  pad = outP;
                  break;
                }
                case 'rock': {
                  const outP = nextPad('in');
                  const sw = makeEven(Math.round(outW * 1.14));
                  const sh = makeEven(Math.round(outH * 1.14));
                  const freq = ((3 * Math.PI) / dIn).toFixed(2);
                  graphLines.push(
                    `[${pad}]scale=${sw}:${sh},rotate='if(lt(t,${dIn}),sin(t*${freq})*${decExpr}*0.24+(${(-0.31 * dir).toFixed(2)})*${decExpr},0)':fillcolor=black,crop=${outW}:${outH}:(iw-ow)/2:(ih-oh)/2,fade=t=in:st=0:d=${(dIn * 0.4).toFixed(2)}[${outP}]`
                  );
                  pad = outP;
                  break;
                }
                case 'shake': {
                  const bgP = nextPad('inbg');
                  const outP = nextPad('in');
                  const freq = ((9 * Math.PI) / dIn).toFixed(2);
                  graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                  graphLines.push(
                    `[${bgP}][${pad}]overlay=x='if(lt(t,${dIn}),cos(t*${freq})*${Math.round(outW * 0.025)}*${decExpr},0)':y='if(lt(t,${dIn}),${dir}*${Math.round(outH * 0.32)}*pow(${decExpr},3)+sin(t*${freq})*${Math.round(outH * 0.055)}*${decExpr},0)':shortest=1,fade=t=in:st=0:d=${(dIn * 0.35).toFixed(2)}[${outP}]`
                  );
                  pad = outP;
                  break;
                }
                case 'swing': {
                  const bgP = nextPad('inbg');
                  const fgP = nextPad('infg');
                  const outP = nextPad('in');
                  const freq = ((2.5 * Math.PI) / dIn).toFixed(2);
                  const rotRad = spec.axis === 'x' ? (0.28 * dir).toFixed(2) : '0.21';
                  const xOff = spec.axis === 'x' ? `if(lt(t,${dIn}),${dir}*${Math.round(outW * 0.45)}*pow(${decExpr},3),0)` : '0';
                  const yOff = spec.axis === 'y' ? `if(lt(t,${dIn}),${dir}*${Math.round(outH * 0.45)}*pow(${decExpr},3),0)` : '0';
                  graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                  graphLines.push(
                    `[${pad}]rotate='if(lt(t,${dIn}),sin(t*${freq})*${decExpr}*${rotRad},0)':fillcolor=black[${fgP}]`
                  );
                  graphLines.push(
                    `[${bgP}][${fgP}]overlay=x='${xOff}':y='${yOff}':shortest=1,fade=t=in:st=0:d=${(dIn * 0.4).toFixed(2)}[${outP}]`
                  );
                  pad = outP;
                  break;
                }
                case 'roll': {
                  const bgP = nextPad('inbg');
                  const fgP = nextPad('infg');
                  const outP = nextPad('in');
                  graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                  graphLines.push(
                    `[${pad}]scale=w='max(16,trunc(${outW}*(0.75+0.25*${easeOutExpr})/2)*2)':h='max(16,trunc(${outH}*(0.75+0.25*${easeOutExpr})/2)*2)':eval=frame,rotate='if(lt(t,${dIn}),${(2.79 * dir).toFixed(2)}*pow(${decExpr},3),0)':fillcolor=black[${fgP}]`
                  );
                  graphLines.push(
                    `[${bgP}][${fgP}]overlay=x='(W-w)/2+if(lt(t,${dIn}),${dir}*${Math.round(outW * 0.65)}*pow(${decExpr},3),0)':y='(H-h)/2':shortest=1,fade=t=in:st=0:d=${(dIn * 0.4).toFixed(2)}[${outP}]`
                  );
                  pad = outP;
                  break;
                }
                case 'spin': {
                  const bgP = nextPad('inbg');
                  const fgP = nextPad('infg');
                  const outP = nextPad('in');
                  graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                  graphLines.push(
                    `[${pad}]scale=w='max(16,trunc(${outW}*(0.45+0.55*${easeOutExpr})/2)*2)':h='max(16,trunc(${outH}*(0.45+0.55*${easeOutExpr})/2)*2)':eval=frame,rotate='if(lt(t,${dIn}),${(3.66 * dir).toFixed(2)}*pow(${decExpr},3),0)':fillcolor=black[${fgP}]`
                  );
                  graphLines.push(
                    `[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2':shortest=1,fade=t=in:st=0:d=${(dIn * 0.4).toFixed(2)}[${outP}]`
                  );
                  pad = outP;
                  break;
                }
                case 'rotate_3d': {
                  // Approximation: 3D rotateY approximated via horizontal scale foreshortening + subtle tilt
                  const bgP = nextPad('inbg');
                  const fgP = nextPad('infg');
                  const outP = nextPad('in');
                  graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                  graphLines.push(
                    `[${pad}]scale=w='max(16,trunc(${outW}*max(0.12,cos(pow(${decExpr},2)*1.42))/2)*2)':h='max(16,trunc(${outH}*(0.78+0.22*${easeOutExpr})/2)*2)':eval=frame,rotate='if(lt(t,${dIn}),0.14*${decExpr},0)':fillcolor=black[${fgP}]`
                  );
                  graphLines.push(
                    `[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2':shortest=1,fade=t=in:st=0:d=${(dIn * 0.45).toFixed(2)}[${outP}]`
                  );
                  pad = outP;
                  break;
                }
                case 'skew': {
                  // Approximation: CSS skewX approximated via tilt rotate + directional horizontal slide on black bg
                  const bgP = nextPad('inbg');
                  const fgP = nextPad('infg');
                  const outP = nextPad('in');
                  graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                  graphLines.push(
                    `[${pad}]rotate='if(lt(t,${dIn}),${(0.32 * dir).toFixed(2)}*pow(${decExpr},3),0)':fillcolor=black[${fgP}]`
                  );
                  graphLines.push(
                    `[${bgP}][${fgP}]overlay=x='if(lt(t,${dIn}),${dir}*${Math.round(outW * 0.48)}*pow(${decExpr},3),0)':y=0:shortest=1,fade=t=in:st=0:d=${(dIn * 0.4).toFixed(2)}[${outP}]`
                  );
                  pad = outP;
                  break;
                }
                default:
                  break;
              }
            }
          }
        }

        // 2. COMBO Animation
        if (aCombo !== 'none') {
          const k = Math.max(0.2, Math.min(1, (anim.animComboIntensity ?? 75) / 100));
          const outP = nextPad('cmb');
          if (aCombo === 'pendulum') {
            const sw = makeEven(Math.round(outW * (1.08 + 0.04 * k)));
            const sh = makeEven(Math.round(outH * (1.08 + 0.04 * k)));
            graphLines.push(
              `[${pad}]scale=${sw}:${sh},rotate='sin(t*6.6)*${(0.15 * k).toFixed(3)}':fillcolor=black,crop=${outW}:${outH}:(iw-ow)/2:(ih-oh)/2[${outP}]`
            );
            pad = outP;
          } else if (aCombo === 'bounce') {
            const sw = makeEven(Math.round(outW * (1.08 + 0.05 * k)));
            const sh = makeEven(Math.round(outH * (1.08 + 0.05 * k)));
            graphLines.push(
              `[${pad}]scale=${sw}:${sh},crop=${outW}:${outH}:(iw-ow)/2:'(ih-oh)/2+abs(sin(t*8.1))*${Math.round(outH * 0.035 * k)}'[${outP}]`
            );
            pad = outP;
          } else if (aCombo === 'zoom_bounce') {
            graphLines.push(
              `[${pad}]scale=w='trunc(${outW}*(1.0+${(0.16 * k).toFixed(3)}*pow(abs(sin(t*6.9)),3))/2)*2':h='trunc(${outH}*(1.0+${(0.16 * k).toFixed(3)}*pow(abs(sin(t*6.9)),3))/2)*2':eval=frame,crop=${outW}:${outH}:(iw-ow)/2:(ih-oh)/2[${outP}]`
            );
            pad = outP;
          } else if (aCombo === 'pulse_beat') {
            graphLines.push(
              `[${pad}]scale=w='trunc(${outW}*(1.0+${(0.13 * k).toFixed(3)}*pow(max(0,sin(t*9.4)),4))/2)*2':h='trunc(${outH}*(1.0+${(0.13 * k).toFixed(3)}*pow(max(0,sin(t*9.4)),4))/2)*2':eval=frame,crop=${outW}:${outH}:(iw-ow)/2:(ih-oh)/2,eq=brightness='${(0.18 * k).toFixed(3)}*pow(max(0,sin(t*9.4)),4)':eval=frame[${outP}]`
            );
            pad = outP;
          } else if (aCombo === 'wobble') {
            const sw = makeEven(Math.round(outW * (1.12 + 0.04 * k)));
            const sh = makeEven(Math.round(outH * (1.12 + 0.04 * k)));
            graphLines.push(
              `[${pad}]scale=${sw}:${sh},rotate='sin(t*5.3)*${(0.06 * k).toFixed(3)}':fillcolor=black,crop=${outW}:${outH}:'(iw-ow)/2+sin(t*7.5)*${Math.round(outW * 0.024 * k)}':'(ih-oh)/2+cos(t*6.0)*${Math.round(outH * 0.02 * k)}'[${outP}]`
            );
            pad = outP;
          } else if (aCombo === 'spin_pop') {
            const dStr = safeDur.toFixed(2);
            graphLines.push(
              `[${pad}]scale=w='trunc(${outW}*(1.0+${(0.14 * k).toFixed(3)}*sin(min(1,t/${dStr})*PI))/2)*2':h='trunc(${outH}*(1.0+${(0.14 * k).toFixed(3)}*sin(min(1,t/${dStr})*PI))/2)*2':eval=frame,rotate='sin(min(1,t/${dStr})*2*PI)*${(0.18 * k).toFixed(3)}':fillcolor=black,crop=${outW}:${outH}:(iw-ow)/2:(ih-oh)/2[${outP}]`
            );
            pad = outP;
          } else if (aCombo === 'cinematic_drift') {
            const dStr = safeDur.toFixed(2);
            graphLines.push(
              `[${pad}]scale=w='trunc(${outW}*(1.04+${(0.16 * k).toFixed(3)}*min(1,t/${dStr}))/2)*2':h='trunc(${outH}*(1.04+${(0.16 * k).toFixed(3)}*min(1,t/${dStr}))/2)*2':eval=frame,crop=${outW}:${outH}:'(iw-ow)*min(1,t/${dStr})':(ih-oh)/2[${outP}]`
            );
            pad = outP;
          } else if (aCombo === 'wave') {
            const sw = makeEven(Math.round(outW * 1.12));
            const sh = makeEven(Math.round(outH * 1.12));
            graphLines.push(
              `[${pad}]scale=${sw}:${sh},crop=${outW}:${outH}:'(iw-ow)/2+sin(t*8.2-PI/2)*${Math.round(outW * 0.03 * k)}':'(ih-oh)/2+sin(t*8.2)*${Math.round(outH * 0.04 * k)}'[${outP}]`
            );
            pad = outP;
          } else if (aCombo === 'squash') {
            // Overlay on black bg: factor dips below 1.0, a plain crop would fail.
            const bgP = nextPad('cmbbg');
            const fgP = nextPad('cmbfg');
            graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
            graphLines.push(
              `[${pad}]scale=w='max(16,trunc(${outW}*(1+${(0.09 * k).toFixed(3)}*sin(t*10))/2)*2)':h='max(16,trunc(${outH}*(1+${(0.09 * k).toFixed(3)}*sin(t*10))/2)*2)':eval=frame[${fgP}]`
            );
            graphLines.push(
              `[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2-sin(t*10)*${Math.round(outH * 0.02 * k)}':shortest=1[${outP}]`
            );
            pad = outP;
          } else if (aCombo === 'tada') {
            const sw = makeEven(Math.round(outW * 1.12));
            const sh = makeEven(Math.round(outH * 1.12));
            graphLines.push(
              `[${pad}]scale=${sw}:${sh},rotate='sin(t*8.8)*${(0.105 * k).toFixed(3)}':fillcolor=black,crop=${outW}:${outH}:(iw-ow)/2:(ih-oh)/2[${outP}]`
            );
            pad = outP;
          } else if (aCombo === 'rubber_band') {
            const bgP = nextPad('cmbbg');
            const fgP = nextPad('cmbfg');
            graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
            graphLines.push(
              `[${pad}]scale=w='max(16,trunc(${outW}*(1+${(0.1 * k).toFixed(3)}*sin(t*9.4))/2)*2)':h='max(16,trunc(${outH}*(1+${(0.1 * k).toFixed(3)}*sin(t*9.4))/2)*2)':eval=frame[${fgP}]`
            );
            graphLines.push(
              `[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2-sin(t*9.4)*${Math.round(outH * 0.02 * k)}':shortest=1[${outP}]`
            );
            pad = outP;
          } else if (aCombo === 'jelly') {
            const sw = makeEven(Math.round(outW * 1.1));
            const sh = makeEven(Math.round(outH * 1.1));
            graphLines.push(
              `[${pad}]scale=${sw}:${sh},crop=${outW}:${outH}:'(iw-ow)/2+sin(t*6.9)*${Math.round(outW * 0.02 * k)}':'(ih-oh)/2+cos(t*6.9)*${Math.round(outH * 0.015 * k)}'[${outP}]`
            );
            pad = outP;
          } else if (aCombo === 'teeter') {
            const sw = makeEven(Math.round(outW * 1.12));
            const sh = makeEven(Math.round(outH * 1.12));
            graphLines.push(
              `[${pad}]scale=${sw}:${sh},rotate='sin(t*7.5)*${(0.14 * k).toFixed(3)}':fillcolor=black,crop=${outW}:${outH}:(iw-ow)/2:(ih-oh)/2[${outP}]`
            );
            pad = outP;
          } else if (aCombo === 'float') {
            const sw = makeEven(Math.round(outW * 1.08));
            const sh = makeEven(Math.round(outH * 1.08));
            graphLines.push(
              `[${pad}]scale=${sw}:${sh},crop=${outW}:${outH}:'(iw-ow)/2+cos(t*3.5)*${Math.round(outW * 0.015 * k)}':'(ih-oh)/2+sin(t*4.4)*${Math.round(outH * 0.035 * k)}'[${outP}]`
            );
            pad = outP;
          } else if (aCombo === 'rotate_loop') {
            const sw = makeEven(Math.round(outW * 1.3));
            const sh = makeEven(Math.round(outH * 1.3));
            graphLines.push(
              `[${pad}]scale=${sw}:${sh},rotate='t*${(1.047 * k).toFixed(3)}':fillcolor=black,crop=${outW}:${outH}:(iw-ow)/2:(ih-oh)/2[${outP}]`
            );
            pad = outP;
          } else {
            // Pack06 Parametric COMBO fallback (38 new CapCut presets via AnimParamSpec)
            const spec = getAnimComboParamSpec(aCombo as ClipAnimComboPreset);
            if (spec) {
              const dStr = safeDur.toFixed(2);
              const uExpr = `min(1,t/${dStr})`;
              const dir = spec.dir ?? 1;
              if (aCombo === 'pendulum_1' || aCombo === 'pendulum_2') {
                const freq = ((spec.freq ?? 1.8) * Math.PI).toFixed(2);
                const rad = (((spec.amount ?? 13) * Math.PI) / 180 * k).toFixed(3);
                const sw = makeEven(Math.round(outW * (1.14 + 0.04 * k)));
                const sh = makeEven(Math.round(outH * (1.14 + 0.04 * k)));
                const xPan = aCombo === 'pendulum_2' ? `+sin(t*${freq})*${Math.round(outW * 0.04 * k)}` : '';
                graphLines.push(
                  `[${pad}]scale=${sw}:${sh},rotate='sin(t*${freq})*${rad}':fillcolor=black,crop=${outW}:${outH}:'(iw-ow)/2${xPan}':(ih-oh)/2[${outP}]`
                );
                pad = outP;
              } else if (
                aCombo === 'split2_rotate' ||
                aCombo === 'split3_rotate' ||
                aCombo === 'split4_rotate'
              ) {
                // Approximation: multi-pane split rotate uses scaled rotate + zoom pulse (matches preview transform)
                const n = spec.splitCount ?? 2;
                const rad = (((10 + n * 3) * Math.PI) / 180 * k).toFixed(3);
                const sw = makeEven(Math.round(outW * (1.18 + 0.06 * k)));
                const sh = makeEven(Math.round(outH * (1.18 + 0.06 * k)));
                graphLines.push(
                  `[${pad}]scale=${sw}:${sh},rotate='sin(${uExpr}*2*PI)*${rad}':fillcolor=black,crop=${outW}:${outH}:(iw-ow)/2:(ih-oh)/2[${outP}]`
                );
                pad = outP;
              } else if (
                aCombo === 'domino' ||
                aCombo === 'phone_flip' ||
                aCombo === 'card_3d' ||
                aCombo === 'cube_3d' ||
                aCombo === 'magic_cube'
              ) {
                // Approximation: 3D perspective/card/cube/domino flip via non-uniform scaleX/scaleY foreshortening + tilt on black bg
                const bgP = nextPad('cmbbg');
                const fgP = nextPad('cmbfg');
                const freq = aCombo === 'domino' ? `(${uExpr}*3*PI)` : `(t*5.6)`;
                const scaleX =
                  aCombo === 'cube_3d'
                    ? `max(0.55,1-abs(${uExpr}-0.5)*${(0.65 * k).toFixed(2)})`
                    : `max(0.45,1-abs(sin(${freq}))*${(0.42 * k).toFixed(2)})`;
                const scaleY =
                  aCombo === 'magic_cube'
                    ? `max(0.55,1-abs(sin(t*4.7))*${(0.32 * k).toFixed(2)})`
                    : `max(0.85,0.94+abs(cos(${freq}))*0.06)`;
                graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                graphLines.push(
                  `[${pad}]scale=w='max(16,trunc(${outW}*${scaleX}/2)*2)':h='max(16,trunc(${outH}*${scaleY}/2)*2)':eval=frame,rotate='sin(${freq})*${(0.12 * k).toFixed(3)}':fillcolor=black[${fgP}]`
                );
                graphLines.push(`[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2':shortest=1[${outP}]`);
                pad = outP;
              } else if (aCombo === 'sliding_door' || aCombo === 'center_split') {
                const bgP = nextPad('cmbbg');
                const fgP = nextPad('cmbfg');
                const frac = aCombo === 'sliding_door' ? `(1-(1-abs(sin(${uExpr}*PI)))*${(0.48 * k).toFixed(2)})` : `(1-abs(sin(${uExpr}*PI))*${(0.4 * k).toFixed(2)})`;
                graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                graphLines.push(
                  `[${pad}]crop=w='max(16,trunc(iw*${frac}/2)*2)':h=ih:x='(iw-ow)/2':y=0[${fgP}]`
                );
                graphLines.push(`[${bgP}][${fgP}]overlay=x='(W-w)/2':y=0:shortest=1[${outP}]`);
                pad = outP;
              } else if (aCombo === 'sandwich_split') {
                const bgP = nextPad('cmbbg');
                const fgP = nextPad('cmbfg');
                graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                graphLines.push(
                  `[${pad}]crop=w=iw:h='max(16,trunc(ih*(1-abs(sin(${uExpr}*2*PI))*${(0.28 * k).toFixed(2)})/2)*2)':x=0:y='(ih-oh)/2'[${fgP}]`
                );
                graphLines.push(`[${bgP}][${fgP}]overlay=x=0:y='(H-h)/2':shortest=1[${outP}]`);
                pad = outP;
              } else if (aCombo === 'checker_slide' || aCombo === 'slip_and_slide' || aCombo === 'switch_snap') {
                const sw = makeEven(Math.round(outW * 1.16));
                const sh = makeEven(Math.round(outH * 1.16));
                const amp = Math.round(outW * 0.06 * k);
                const xExpr =
                  aCombo === 'switch_snap'
                    ? `(iw-ow)/2+if(gt(sin(t*12.5),0),${Math.round(outW * 0.045 * k)},-${Math.round(outW * 0.045 * k)})`
                    : `(iw-ow)/2+sin(t*6.9)*${amp}`;
                graphLines.push(`[${pad}]scale=${sw}:${sh},crop=${outW}:${outH}:'${xExpr}':(ih-oh)/2[${outP}]`);
                pad = outP;
              } else if (aCombo === 'train_slide') {
                const sw = makeEven(Math.round(outW * 1.24));
                const sh = makeEven(Math.round(outH * 1.24));
                const amp = Math.round(outW * 0.1 * k);
                graphLines.push(
                  `[${pad}]scale=${sw}:${sh},crop=${outW}:${outH}:'(iw-ow)/2+(0.5-mod(${uExpr}*2,1))*${amp}':(ih-oh)/2[${outP}]`
                );
                pad = outP;
              } else if (aCombo === 'up_down_split') {
                const sw = makeEven(Math.round(outW * 1.14));
                const sh = makeEven(Math.round(outH * 1.14));
                graphLines.push(
                  `[${pad}]scale=${sw}:${sh},crop=${outW}:${outH}:(iw-ow)/2:'(ih-oh)/2+sin(${uExpr}*2*PI)*${Math.round(outH * 0.055 * k)}'[${outP}]`
                );
                pad = outP;
              } else if (aCombo === 'top_spin' || aCombo === 'quarter_turn' || aCombo === 'zoom_roll') {
                const sw = makeEven(Math.round(outW * 1.32));
                const sh = makeEven(Math.round(outH * 1.32));
                const rotExpr =
                  aCombo === 'top_spin'
                    ? `${uExpr}*6.283*${k.toFixed(2)}`
                    : aCombo === 'quarter_turn'
                      ? `sin(${uExpr}*PI)*1.571*${k.toFixed(2)}`
                      : `sin(${uExpr}*2*PI)*0.49*${k.toFixed(2)}`;
                graphLines.push(
                  `[${pad}]scale=${sw}:${sh},rotate='${rotExpr}':fillcolor=black,crop=${outW}:${outH}:(iw-ow)/2:(ih-oh)/2[${outP}]`
                );
                pad = outP;
              } else if (aCombo === 'angle_tilt' || aCombo === 'skew_left' || aCombo === 'skew_right') {
                // Approximation: skewX simulated via scaled oscillation rotate
                const sw = makeEven(Math.round(outW * 1.16));
                const sh = makeEven(Math.round(outH * 1.16));
                const rotExpr =
                  aCombo === 'angle_tilt'
                    ? `(${uExpr}-0.5)*${(0.38 * k).toFixed(3)}`
                    : `${dir}*sin(t*6.9)*${(0.22 * k).toFixed(3)}`;
                graphLines.push(
                  `[${pad}]scale=${sw}:${sh},rotate='${rotExpr}':fillcolor=black,crop=${outW}:${outH}:(iw-ow)/2:(ih-oh)/2[${outP}]`
                );
                pad = outP;
              } else if (aCombo === 'funhouse_mirror') {
                const bgP = nextPad('cmbbg');
                const fgP = nextPad('cmbfg');
                graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                graphLines.push(
                  `[${pad}]scale=w='max(16,trunc(${outW}*(1+${(0.2 * k).toFixed(3)}*sin(t*8.16))/2)*2)':h='max(16,trunc(${outH}*(1-${(0.16 * k).toFixed(3)}*sin(t*8.16))/2)*2)':eval=frame[${fgP}]`
                );
                graphLines.push(`[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2':shortest=1[${outP}]`);
                pad = outP;
              } else if (aCombo === 'kaleidoscope_zoom') {
                // Approximation: horizontal mirror symmetry + zoom/rotate pulse
                const halfW = makeEven(Math.max(2, Math.floor(outW / 2)));
                const ml = nextPad('kml');
                const mr = nextPad('kmr');
                const mlc = nextPad('kmlc');
                const mrc = nextPad('kmrc');
                const kmir = nextPad('kmir');
                graphLines.push(`[${pad}]split=2[${ml}][${mr}]`);
                graphLines.push(`[${ml}]crop=${halfW}:${outH}:0:0[${mlc}]`);
                graphLines.push(`[${mr}]crop=${halfW}:${outH}:0:0,hflip[${mrc}]`);
                graphLines.push(`[${mlc}][${mrc}]hstack=inputs=2,scale=${outW}:${outH}[${kmir}]`);
                graphLines.push(
                  `[${kmir}]scale=w='trunc(${outW}*(1.06+${(0.18 * k).toFixed(3)}*abs(sin(${uExpr}*2*PI)))/2)*2':h='trunc(${outH}*(1.06+${(0.18 * k).toFixed(3)}*abs(sin(${uExpr}*2*PI)))/2)*2':eval=frame,crop=${outW}:${outH}:(iw-ow)/2:(ih-oh)/2[${outP}]`
                );
                pad = outP;
              } else if (aCombo === 'puzzle_combo') {
                const bgP = nextPad('cmbbg');
                const fgP = nextPad('cmbfg');
                graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                graphLines.push(
                  `[${pad}]crop=w='max(16,trunc(iw*(1-abs(sin(${uExpr}*2*PI))*${(0.2 * k).toFixed(2)})/2)*2)':h='max(16,trunc(ih*(1-abs(sin(${uExpr}*2*PI))*${(0.16 * k).toFixed(2)})/2)*2)':x='(iw-ow)/2':y='(ih-oh)/2'[${fgP}]`
                );
                graphLines.push(`[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2':shortest=1[${outP}]`);
                pad = outP;
              } else if (aCombo === 'blind_combo') {
                // Approximation: periodic venetian blind slats via drawgrid
                const cell = Math.max(16, Math.round(outH / 8));
                graphLines.push(
                  `[${pad}]drawgrid=w=0:h=${cell}:t=${Math.max(4, Math.round(cell * 0.32 * k))}:c=black@0.88:enable='gt(abs(sin(${uExpr}*2*PI)),0.35)'[${outP}]`
                );
                pad = outP;
              } else if (aCombo === 'approach') {
                graphLines.push(
                  `[${pad}]scale=w='trunc(${outW}*(1.0+${(0.34 * k).toFixed(3)}*${uExpr})/2)*2':h='trunc(${outH}*(1.0+${(0.34 * k).toFixed(3)}*${uExpr})/2)*2':eval=frame,crop=${outW}:${outH}:(iw-ow)/2:(ih-oh)/2[${outP}]`
                );
                pad = outP;
              } else if (aCombo === 'heartbeat') {
                const beatExpr = `(pow(max(0,sin(t*8.8)),6)+0.65*pow(max(0,sin(t*8.8-0.9)),6))`;
                graphLines.push(
                  `[${pad}]scale=w='trunc(${outW}*(1.0+${(0.16 * k).toFixed(3)}*${beatExpr})/2)*2':h='trunc(${outH}*(1.0+${(0.16 * k).toFixed(3)}*${beatExpr})/2)*2':eval=frame,crop=${outW}:${outH}:(iw-ow)/2:(ih-oh)/2,eq=brightness='${(0.12 * k).toFixed(3)}*${beatExpr}':eval=frame[${outP}]`
                );
                pad = outP;
              } else if (aCombo === 'pan_zoom_left' || aCombo === 'pan_zoom_right') {
                const xExpr =
                  aCombo === 'pan_zoom_left' ? `(iw-ow)*${uExpr}` : `(iw-ow)*(1-${uExpr})`;
                graphLines.push(
                  `[${pad}]scale=w='trunc(${outW}*(1.08+${(0.22 * k).toFixed(3)}*${uExpr})/2)*2':h='trunc(${outH}*(1.08+${(0.22 * k).toFixed(3)}*${uExpr})/2)*2':eval=frame,crop=${outW}:${outH}:'${xExpr}':(ih-oh)/2[${outP}]`
                );
                pad = outP;
              } else {
                // roller_coaster, round_orbit, pirate_ship, sway_zoom, fall_left, fall_right
                const sw = makeEven(Math.round(outW * 1.2));
                const sh = makeEven(Math.round(outH * 1.2));
                const freq = ((spec.freq ?? 2.0) * Math.PI).toFixed(2);
                const rotExpr =
                  aCombo === 'pirate_ship'
                    ? `sin(t*${freq})*${(0.31 * k).toFixed(3)}`
                    : aCombo === 'fall_left' || aCombo === 'fall_right'
                      ? `${dir}*${uExpr}*${(0.28 * k).toFixed(3)}`
                      : aCombo === 'round_orbit'
                        ? '0'
                        : `sin(t*${freq})*${(0.16 * k).toFixed(3)}`;
                const xPan =
                  aCombo === 'fall_left' || aCombo === 'fall_right'
                    ? `${dir}*${uExpr}*${Math.round(outW * 0.05 * k)}`
                    : `cos(t*${freq})*${Math.round(outW * 0.045 * k)}`;
                const yPan =
                  aCombo === 'fall_left' || aCombo === 'fall_right'
                    ? `${uExpr}*${Math.round(outH * 0.045 * k)}`
                    : `sin(t*${freq})*${Math.round(outH * 0.045 * k)}`;
                graphLines.push(
                  `[${pad}]scale=${sw}:${sh},rotate='${rotExpr}':fillcolor=black,crop=${outW}:${outH}:'(iw-ow)/2+${xPan}':'(ih-oh)/2+${yPan}'[${outP}]`
                );
                pad = outP;
              }
            }
          }
        }

        // 3. OUT Animation
        if (aOut !== 'none' && safeDur > 0.25) {
          const dOut = Number(Math.max(0.15, Math.min(safeDur * 0.85, anim.animOutDurationSec || 0.6)).toFixed(2));
          const outSt = Number(Math.max(0, safeDur - dOut).toFixed(2));
          if (aOut === 'fade_out') {
            const outP = nextPad('out');
            graphLines.push(`[${pad}]fade=t=out:st=${outSt}:d=${dOut}[${outP}]`);
            pad = outP;
          } else if (aOut === 'zoom_in_out') {
            const outP = nextPad('out');
            graphLines.push(
              `[${pad}]scale=w='trunc(${outW}*(1.0+0.52*max(0,(t-${outSt})/${dOut}))/2)*2':h='trunc(${outH}*(1.0+0.52*max(0,(t-${outSt})/${dOut}))/2)*2':eval=frame,crop=${outW}:${outH}:(iw-ow)/2:(ih-oh)/2,fade=t=out:st=${outSt}:d=${dOut}[${outP}]`
            );
            pad = outP;
          } else if (aOut === 'zoom_out_out') {
            const bgP = nextPad('outbg');
            const fgP = nextPad('outfg');
            const outP = nextPad('out');
            graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
            graphLines.push(
              `[${pad}]scale=w='max(16,trunc(${outW}*max(0.35,1.0-0.62*max(0,(t-${outSt})/${dOut}))/2)*2)':h='max(16,trunc(${outH}*max(0.35,1.0-0.62*max(0,(t-${outSt})/${dOut}))/2)*2)':eval=frame[${fgP}]`
            );
            graphLines.push(`[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2':shortest=1,fade=t=out:st=${outSt}:d=${dOut}[${outP}]`);
            pad = outP;
          } else if (
            aOut === 'slide_left_out' ||
            aOut === 'slide_right_out' ||
            aOut === 'slide_up_out' ||
            aOut === 'slide_down_out'
          ) {
            const bgP = nextPad('outbg');
            const outP = nextPad('out');
            const xExpr =
              aOut === 'slide_left_out'
                ? `if(gt(t,${outSt}),-${outW}*((t-${outSt})/${dOut})*((t-${outSt})/${dOut}),0)`
                : aOut === 'slide_right_out'
                  ? `if(gt(t,${outSt}),${outW}*((t-${outSt})/${dOut})*((t-${outSt})/${dOut}),0)`
                  : '0';
            const yExpr =
              aOut === 'slide_up_out'
                ? `if(gt(t,${outSt}),-${outH}*((t-${outSt})/${dOut})*((t-${outSt})/${dOut}),0)`
                : aOut === 'slide_down_out'
                  ? `if(gt(t,${outSt}),${outH}*((t-${outSt})/${dOut})*((t-${outSt})/${dOut}),0)`
                  : '0';
            graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
            graphLines.push(`[${bgP}][${pad}]overlay=x='${xExpr}':y='${yExpr}':shortest=1[${outP}]`);
            pad = outP;
          } else if (aOut === 'spin_out') {
            const outP = nextPad('out');
            graphLines.push(
              `[${pad}]rotate='if(gt(t,${outSt}),2.44*((t-${outSt})/${dOut})*((t-${outSt})/${dOut}),0)':fillcolor=black,fade=t=out:st=${outSt}:d=${dOut}[${outP}]`
            );
            pad = outP;
          } else if (aOut === 'blur_out') {
            const outP = nextPad('out');
            const midT = (outSt + dOut * 0.5).toFixed(2);
            graphLines.push(
              `[${pad}]gblur=sigma=3:enable='between(t,${outSt},${midT})',gblur=sigma=8:enable='gt(t,${midT})',fade=t=out:st=${outSt}:d=${dOut}[${outP}]`
            );
            pad = outP;
          } else if (aOut === 'flash_out') {
            const outP = nextPad('out');
            const fadeSt = (outSt + dOut * 0.45).toFixed(2);
            const fadeD = (dOut * 0.55).toFixed(2);
            graphLines.push(
              `[${pad}]eq=brightness='if(gt(t,${outSt}),0.78*((t-${outSt})/${dOut})*((t-${outSt})/${dOut}),0)':eval=frame,fade=t=out:st=${fadeSt}:d=${fadeD}[${outP}]`
            );
            pad = outP;
          } else if (aOut === 'shake_out') {
            const outP = nextPad('out');
            const sw = makeEven(Math.round(outW * 1.12));
            const sh = makeEven(Math.round(outH * 1.12));
            graphLines.push(
              `[${pad}]scale=${sw}:${sh},crop=${outW}:${outH}:'(iw-ow)/2+if(gt(t,${outSt}),sin(t*36)*${Math.round(outW * 0.045)}*min(1,(t-${outSt})/${dOut}),0)':'(ih-oh)/2+if(gt(t,${outSt}),cos(t*28)*${Math.round(outH * 0.035)}*min(1,(t-${outSt})/${dOut}),0)',fade=t=out:st=${outSt}:d=${dOut}[${outP}]`
            );
            pad = outP;
          } else if (aOut === 'glitch_out') {
            const outP = nextPad('out');
            graphLines.push(
              `[${pad}]rgbashift=rh=9:bh=-9:enable='gt(t,${outSt})',eq=contrast=1.24:enable='gt(t,${outSt})',fade=t=out:st=${outSt}:d=${dOut}[${outP}]`
            );
            pad = outP;
          } else if (aOut === 'pop_out') {
            const bgP = nextPad('outbg');
            const fgP = nextPad('outfg');
            const outP = nextPad('out');
            graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
            graphLines.push(
              `[${pad}]scale=w='max(16,trunc(${outW}*max(0.45,1+0.14*sin(min(1,max(0,(t-${outSt})/${dOut}))*PI)-0.45*pow(max(0,(t-${outSt})/${dOut}),3))/2)*2)':h='max(16,trunc(${outH}*max(0.45,1+0.14*sin(min(1,max(0,(t-${outSt})/${dOut}))*PI)-0.45*pow(max(0,(t-${outSt})/${dOut}),3))/2)*2)':eval=frame[${fgP}]`
            );
            graphLines.push(`[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2':shortest=1,fade=t=out:st=${outSt}:d=${dOut}[${outP}]`);
            pad = outP;
          } else if (aOut === 'bounce_out') {
            const bgP = nextPad('outbg');
            const fgP = nextPad('outfg');
            const outP = nextPad('out');
            const hopFreq = ((3 * Math.PI) / dOut).toFixed(2);
            const relT = `(t-${outSt})`;
            graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
            graphLines.push(
              `[${pad}]scale=w='max(16,trunc(${outW}*max(0.6,1-0.35*pow(max(0,(t-${outSt})/${dOut}),3))/2)*2)':h='max(16,trunc(${outH}*max(0.6,1-0.35*pow(max(0,(t-${outSt})/${dOut}),3))/2)*2)':eval=frame[${fgP}]`
            );
            graphLines.push(
              `[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2+if(gt(t,${outSt}),pow(max(0,(${relT})/${dOut}),3)*${outH}*0.55+abs(sin((${relT})*${hopFreq}))*(1-min(1,(${relT})/${dOut}))*${outH}*0.1,0)':shortest=1,fade=t=out:st=${outSt}:d=${dOut}[${outP}]`
            );
            pad = outP;
          } else if (aOut === 'roll_out') {
            const bgP = nextPad('outbg');
            const fgP = nextPad('outfg');
            const outP = nextPad('out');
            graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
            graphLines.push(
              `[${pad}]scale=w='max(16,trunc(${outW}*max(0.55,1-0.4*pow(max(0,(t-${outSt})/${dOut}),3))/2)*2)':h='max(16,trunc(${outH}*max(0.55,1-0.4*pow(max(0,(t-${outSt})/${dOut}),3))/2)*2)':eval=frame,rotate='if(gt(t,${outSt}),2.09*pow(min(1,(t-${outSt})/${dOut}),3),0)':fillcolor=black[${fgP}]`
            );
            graphLines.push(
              `[${bgP}][${fgP}]overlay=x='(W-w)/2+if(gt(t,${outSt}),${outW}*0.4*pow(min(1,(t-${outSt})/${dOut}),3),0)':y='(H-h)/2+if(gt(t,${outSt}),${outH}*0.22*pow(min(1,(t-${outSt})/${dOut}),3),0)':shortest=1,fade=t=out:st=${outSt}:d=${dOut}[${outP}]`
            );
            pad = outP;
          } else if (aOut === 'swing_out') {
            const outP = nextPad('out');
            const sw = makeEven(Math.round(outW * 1.12));
            const sh = makeEven(Math.round(outH * 1.12));
            const swingFreq = ((4 * Math.PI) / dOut).toFixed(2);
            graphLines.push(
              `[${pad}]scale=${sw}:${sh},rotate='if(gt(t,${outSt}),sin((t-${outSt})*${swingFreq})*min(1,(t-${outSt})/${dOut})*0.21-pow(min(1,(t-${outSt})/${dOut}),3)*0.17,0)':fillcolor=black,crop=${outW}:${outH}:(iw-ow)/2:(ih-oh)/2,fade=t=out:st=${outSt}:d=${dOut}[${outP}]`
            );
            pad = outP;
          } else if (aOut === 'elastic_out') {
            const bgP = nextPad('outbg');
            const fgP = nextPad('outfg');
            const outP = nextPad('out');
            graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
            graphLines.push(
              `[${pad}]scale=w='max(16,trunc(${outW}*max(0.5,1-0.5*pow(max(0,(t-${outSt})/${dOut}),3)+0.15*sin(min(1,max(0,(t-${outSt})/${dOut}))*3*PI)*min(1,max(0,(t-${outSt})/${dOut})))/2)*2)':h='max(16,trunc(${outH}*max(0.5,1-0.5*pow(max(0,(t-${outSt})/${dOut}),3)+0.15*sin(min(1,max(0,(t-${outSt})/${dOut}))*3*PI)*min(1,max(0,(t-${outSt})/${dOut})))/2)*2)':eval=frame[${fgP}]`
            );
            graphLines.push(`[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2':shortest=1,fade=t=out:st=${outSt}:d=${dOut}[${outP}]`);
            pad = outP;
          } else if (aOut === 'tada_out') {
            const outP = nextPad('out');
            const sw = makeEven(Math.round(outW * 1.12));
            const sh = makeEven(Math.round(outH * 1.12));
            const tadaFreq = ((4 * Math.PI) / dOut).toFixed(2);
            graphLines.push(
              `[${pad}]scale=${sw}:${sh},rotate='if(gt(t,${outSt}),sin((t-${outSt})*${tadaFreq})*min(1,(t-${outSt})/${dOut})*0.16,0)':fillcolor=black,crop=${outW}:${outH}:(iw-ow)/2:(ih-oh)/2,fade=t=out:st=${outSt}:d=${dOut}[${outP}]`
            );
            pad = outP;
          } else if (aOut === 'rubber_out') {
            const bgP = nextPad('outbg');
            const fgP = nextPad('outfg');
            const outP = nextPad('out');
            graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
            graphLines.push(
              `[${pad}]scale=w='max(16,trunc(${outW}*max(0.5,1+0.12*sin(min(1,max(0,(t-${outSt})/${dOut}))*3*PI)*min(1,max(0,(t-${outSt})/${dOut}))-0.4*pow(max(0,(t-${outSt})/${dOut}),3))/2)*2)':h='max(16,trunc(${outH}*max(0.5,1+0.12*sin(min(1,max(0,(t-${outSt})/${dOut}))*3*PI)*min(1,max(0,(t-${outSt})/${dOut}))-0.4*pow(max(0,(t-${outSt})/${dOut}),3))/2)*2)':eval=frame[${fgP}]`
            );
            graphLines.push(
              `[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2-if(gt(t,${outSt}),sin(min(1,(t-${outSt})/${dOut})*3*PI)*min(1,(t-${outSt})/${dOut})*${outH}*0.03,0)':shortest=1,fade=t=out:st=${outSt}:d=${dOut}[${outP}]`
            );
            pad = outP;
          } else if (aOut === 'fall_out') {
            const bgP = nextPad('outbg');
            const fgP = nextPad('outfg');
            const outP = nextPad('out');
            graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
            graphLines.push(
              `[${pad}]scale=w='max(16,trunc(${outW}*max(0.55,1-0.4*pow(max(0,(t-${outSt})/${dOut}),3))/2)*2)':h='max(16,trunc(${outH}*max(0.55,1-0.4*pow(max(0,(t-${outSt})/${dOut}),3))/2)*2)':eval=frame,rotate='if(gt(t,${outSt}),0.42*pow(min(1,(t-${outSt})/${dOut}),3),0)':fillcolor=black[${fgP}]`
            );
            graphLines.push(
              `[${bgP}][${fgP}]overlay=x='(W-w)/2+if(gt(t,${outSt}),${outW}*0.28*pow(min(1,(t-${outSt})/${dOut}),3),0)':y='(H-h)/2+if(gt(t,${outSt}),${outH}*0.65*pow(min(1,(t-${outSt})/${dOut}),3),0)':shortest=1,fade=t=out:st=${outSt}:d=${dOut}[${outP}]`
            );
            pad = outP;
          } else if (aOut === 'fly_out') {
            const bgP = nextPad('outbg');
            const fgP = nextPad('outfg');
            const outP = nextPad('out');
            graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
            graphLines.push(`[${pad}]scale=${outW}:${outH}[${fgP}]`);
            graphLines.push(
              `[${bgP}][${fgP}]overlay=x='(W-w)/2+if(gt(t,${outSt}),${outW}*1.3*pow(min(1,(t-${outSt})/${dOut}),3),0)':y='(H-h)/2':shortest=1,fade=t=out:st=${outSt}:d=${dOut}[${outP}]`
            );
            pad = outP;
          } else if (aOut === 'shrink_out') {
            const bgP = nextPad('outbg');
            const fgP = nextPad('outfg');
            const outP = nextPad('out');
            graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
            graphLines.push(
              `[${pad}]scale=w='max(16,trunc(${outW}*max(0.25,1-0.72*pow(max(0,(t-${outSt})/${dOut}),3))/2)*2)':h='max(16,trunc(${outH}*max(0.25,1-0.72*pow(max(0,(t-${outSt})/${dOut}),3))/2)*2)':eval=frame[${fgP}]`
            );
            graphLines.push(`[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2':shortest=1,fade=t=out:st=${outSt}:d=${dOut}[${outP}]`);
            pad = outP;
          } else if (aOut === 'drop_out') {
            const bgP = nextPad('outbg');
            const fgP = nextPad('outfg');
            const outP = nextPad('out');
            graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
            graphLines.push(
              `[${pad}]scale=w='max(16,trunc(${outW}*max(0.7,1-0.25*pow(max(0,(t-${outSt})/${dOut}),3))/2)*2)':h='max(16,trunc(${outH}*max(0.7,1-0.25*pow(max(0,(t-${outSt})/${dOut}),3))/2)*2)':eval=frame[${fgP}]`
            );
            graphLines.push(
              `[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2+if(gt(t,${outSt}),${outH}*0.85*pow(min(1,(t-${outSt})/${dOut}),3),0)':shortest=1,fade=t=out:st=${outSt}:d=${dOut}[${outP}]`
            );
            pad = outP;
          } else {
            // Pack06 Parametric OUT fallback (32 new CapCut presets via AnimParamSpec)
            const spec = getAnimOutParamSpec(aOut as ClipAnimOutPreset);
            if (spec) {
              const dir = spec.dir ?? 1;
              const pExpr = `min(1,max(0,(t-${outSt})/${dOut}))`;
              const easeInExpr = `pow(${pExpr},3)`;
              switch (spec.family) {
                case 'zoom': {
                  const amt = spec.amount ?? 0.35;
                  const blurTail =
                    amt > 0.5 ? `,gblur=sigma=5:enable='gt(t,${(outSt + dOut * 0.45).toFixed(2)})'` : '';
                  if (dir > 0) {
                    const outP = nextPad('out');
                    graphLines.push(
                      `[${pad}]scale=w='trunc(${outW}*(1.0+${amt.toFixed(2)}*${easeInExpr})/2)*2':h='trunc(${outH}*(1.0+${amt.toFixed(2)}*${easeInExpr})/2)*2':eval=frame,crop=${outW}:${outH}:(iw-ow)/2:(ih-oh)/2${blurTail},fade=t=out:st=${outSt}:d=${dOut}[${outP}]`
                    );
                    pad = outP;
                  } else {
                    const bgP = nextPad('outbg');
                    const fgP = nextPad('outfg');
                    const outP = nextPad('out');
                    graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                    graphLines.push(
                      `[${pad}]scale=w='max(16,trunc(${outW}*max(0.25,1.0-${amt.toFixed(2)}*${easeInExpr})/2)*2)':h='max(16,trunc(${outH}*max(0.25,1.0-${amt.toFixed(2)}*${easeInExpr})/2)*2)':eval=frame${blurTail}[${fgP}]`
                    );
                    graphLines.push(
                      `[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2':shortest=1,fade=t=out:st=${outSt}:d=${dOut}[${outP}]`
                    );
                    pad = outP;
                  }
                  break;
                }
                case 'flip': {
                  // Approximation: 3D flip-out via non-uniform scaleX/scaleY collapse on black bg
                  const bgP = nextPad('outbg');
                  const fgP = nextPad('outfg');
                  const outP = nextPad('out');
                  graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                  const wExpr =
                    spec.axis === 'x'
                      ? `max(8,trunc(${outW}*max(0.06,1-${easeInExpr})/2)*2)`
                      : String(outW);
                  const hExpr =
                    spec.axis === 'x'
                      ? String(outH)
                      : `max(8,trunc(${outH}*max(0.06,1-${easeInExpr})/2)*2)`;
                  graphLines.push(`[${pad}]scale=w='${wExpr}':h='${hExpr}':eval=frame[${fgP}]`);
                  graphLines.push(
                    `[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2':shortest=1,fade=t=out:st=${outSt}:d=${dOut}[${outP}]`
                  );
                  pad = outP;
                  break;
                }
                case 'stretch':
                case 'elastic': {
                  const isElastic = spec.family === 'elastic';
                  const bgP = nextPad('outbg');
                  const fgP = nextPad('outfg');
                  const outP = nextPad('out');
                  const osc = isElastic ? `0.22*sin(${pExpr}*3.5*PI)*${pExpr}` : '0';
                  const prim = isElastic
                    ? `max(0.2,1-0.55*${easeInExpr}+${osc})`
                    : `(1+0.85*${easeInExpr})`;
                  const sec = isElastic
                    ? `max(0.5,1+0.2*${easeInExpr}-0.5*(${osc}))`
                    : `max(0.14,1-0.82*${easeInExpr})`;
                  const wExpr = `max(16,trunc(${outW}*(${spec.axis === 'x' ? prim : sec})/2)*2)`;
                  const hExpr = `max(16,trunc(${outH}*(${spec.axis === 'x' ? sec : prim})/2)*2)`;
                  graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                  graphLines.push(`[${pad}]scale=w='${wExpr}':h='${hExpr}':eval=frame[${fgP}]`);
                  graphLines.push(
                    `[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2':shortest=1,fade=t=out:st=${outSt}:d=${dOut}[${outP}]`
                  );
                  pad = outP;
                  break;
                }
                case 'wipe': {
                  const bgP = nextPad('outbg');
                  const fgP = nextPad('outfg');
                  const outP = nextPad('out');
                  graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                  if (spec.axis === 'x') {
                    const cw = `max(2,trunc(iw*max(0.02,1-${easeInExpr})/2)*2)`;
                    const cx = dir < 0 ? '0' : 'iw-ow';
                    const ox = dir < 0 ? '0' : 'W-w';
                    graphLines.push(`[${pad}]crop=w='${cw}':h=ih:x='${cx}':y=0[${fgP}]`);
                    graphLines.push(`[${bgP}][${fgP}]overlay=x='${ox}':y=0:shortest=1[${outP}]`);
                  } else {
                    const ch = `max(2,trunc(ih*max(0.02,1-${easeInExpr})/2)*2)`;
                    const cy = dir < 0 ? '0' : 'ih-oh';
                    const oy = dir < 0 ? '0' : 'H-h';
                    graphLines.push(`[${pad}]crop=w=iw:h='${ch}':x=0:y='${cy}'[${fgP}]`);
                    graphLines.push(`[${bgP}][${fgP}]overlay=x=0:y='${oy}':shortest=1[${outP}]`);
                  }
                  pad = outP;
                  break;
                }
                case 'center_reveal': {
                  const bgP = nextPad('outbg');
                  const fgP = nextPad('outfg');
                  const outP = nextPad('out');
                  graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                  if (spec.axis === 'x') {
                    graphLines.push(
                      `[${pad}]crop=w='max(2,trunc(iw*max(0.02,1-${easeInExpr})/2)*2)':h=ih:x='(iw-ow)/2':y=0[${fgP}]`
                    );
                    graphLines.push(`[${bgP}][${fgP}]overlay=x='(W-w)/2':y=0:shortest=1[${outP}]`);
                  } else {
                    graphLines.push(
                      `[${pad}]crop=w=iw:h='max(2,trunc(ih*max(0.02,1-${easeInExpr})/2)*2)':x=0:y='(ih-oh)/2'[${fgP}]`
                    );
                    graphLines.push(`[${bgP}][${fgP}]overlay=x=0:y='(H-h)/2':shortest=1[${outP}]`);
                  }
                  pad = outP;
                  break;
                }
                case 'blind': {
                  // Approximation: venetian blind slats closing via 3-stage stepped drawgrid bars + fade-out
                  const outP = nextPad('out');
                  const t1 = (outSt + dOut * 0.33).toFixed(2);
                  const t2 = (outSt + dOut * 0.66).toFixed(2);
                  const cell = spec.axis === 'x' ? Math.max(16, Math.round(outH / 8)) : Math.max(16, Math.round(outW / 8));
                  const gridArgs = (thick: number) =>
                    spec.axis === 'x' ? `w=0:h=${cell}:t=${thick}` : `w=${cell}:h=0:t=${thick}`;
                  graphLines.push(
                    `[${pad}]drawgrid=${gridArgs(Math.max(2, Math.round(cell * 0.14)))}:c=black@0.85:enable='between(t,${outSt},${t1})',drawgrid=${gridArgs(Math.round(cell * 0.35))}:c=black@0.92:enable='between(t,${t1},${t2})',drawgrid=${gridArgs(Math.round(cell * 0.65))}:c=black@0.95:enable='gt(t,${t2})',fade=t=out:st=${outSt}:d=${dOut}[${outP}]`
                  );
                  pad = outP;
                  break;
                }
                case 'puzzle': {
                  // Approximation: puzzle tile collapse via dynamic inset crop + black bg overlay
                  const bgP = nextPad('outbg');
                  const fgP = nextPad('outfg');
                  const outP = nextPad('out');
                  graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                  graphLines.push(
                    `[${pad}]crop=w='max(16,trunc(iw*(1-0.68*${easeInExpr})/2)*2)':h='max(16,trunc(ih*(1-0.48*${easeInExpr})/2)*2)':x='(iw-ow)/2':y='(ih-oh)/2'[${fgP}]`
                  );
                  graphLines.push(
                    `[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2':shortest=1,fade=t=out:st=${outSt}:d=${dOut}[${outP}]`
                  );
                  pad = outP;
                  break;
                }
                case 'vortex': {
                  const bgP = nextPad('outbg');
                  const fgP = nextPad('outfg');
                  const outP = nextPad('out');
                  graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                  graphLines.push(
                    `[${pad}]scale=w='max(16,trunc(${outW}*max(0.16,1-0.84*${easeInExpr})/2)*2)':h='max(16,trunc(${outH}*max(0.16,1-0.84*${easeInExpr})/2)*2)':eval=frame,rotate='if(gt(t,${outSt}),${(5.58 * dir).toFixed(2)}*${easeInExpr},0)':fillcolor=black,gblur=sigma=5:enable='gt(t,${(outSt + dOut * 0.45).toFixed(2)})'[${fgP}]`
                  );
                  graphLines.push(
                    `[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2':shortest=1,fade=t=out:st=${outSt}:d=${dOut}[${outP}]`
                  );
                  pad = outP;
                  break;
                }
                case 'wiper': {
                  const bgP = nextPad('outbg');
                  const fgP = nextPad('outfg');
                  const outP = nextPad('out');
                  graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                  graphLines.push(
                    `[${pad}]rotate='if(gt(t,${outSt}),${(0.73 * dir).toFixed(2)}*${easeInExpr},0)':fillcolor=black,crop=w='max(8,trunc(iw*max(0.12,1-0.88*${easeInExpr})/2)*2)':h=ih:x='iw-ow':y=0[${fgP}]`
                  );
                  graphLines.push(
                    `[${bgP}][${fgP}]overlay=x='W-w':y=0:shortest=1,fade=t=out:st=${outSt}:d=${dOut}[${outP}]`
                  );
                  pad = outP;
                  break;
                }
                case 'rock': {
                  const outP = nextPad('out');
                  const sw = makeEven(Math.round(outW * 1.14));
                  const sh = makeEven(Math.round(outH * 1.14));
                  const freq = ((3 * Math.PI) / dOut).toFixed(2);
                  graphLines.push(
                    `[${pad}]scale=${sw}:${sh},rotate='if(gt(t,${outSt}),sin((t-${outSt})*${freq})*${pExpr}*0.24+(${(0.35 * dir).toFixed(2)})*${easeInExpr},0)':fillcolor=black,crop=${outW}:${outH}:(iw-ow)/2:(ih-oh)/2,fade=t=out:st=${outSt}:d=${dOut}[${outP}]`
                  );
                  pad = outP;
                  break;
                }
                case 'shake': {
                  const bgP = nextPad('outbg');
                  const outP = nextPad('out');
                  const freq = ((9 * Math.PI) / dOut).toFixed(2);
                  graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                  graphLines.push(
                    `[${bgP}][${pad}]overlay=x='if(gt(t,${outSt}),cos((t-${outSt})*${freq})*${Math.round(outW * 0.025)}*${pExpr},0)':y='if(gt(t,${outSt}),${dir}*${Math.round(outH * 0.38)}*${easeInExpr}+sin((t-${outSt})*${freq})*${Math.round(outH * 0.055)}*${pExpr},0)':shortest=1,fade=t=out:st=${outSt}:d=${dOut}[${outP}]`
                  );
                  pad = outP;
                  break;
                }
                case 'swing': {
                  const bgP = nextPad('outbg');
                  const fgP = nextPad('outfg');
                  const outP = nextPad('out');
                  const freq = ((2.5 * Math.PI) / dOut).toFixed(2);
                  graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                  graphLines.push(
                    `[${pad}]rotate='if(gt(t,${outSt}),${(0.42 * dir).toFixed(2)}*${easeInExpr}+sin((t-${outSt})*${freq})*0.17*${pExpr},0)':fillcolor=black[${fgP}]`
                  );
                  graphLines.push(
                    `[${bgP}][${fgP}]overlay=x='if(gt(t,${outSt}),${dir}*${Math.round(outW * 0.55)}*${easeInExpr},0)':y=0:shortest=1,fade=t=out:st=${outSt}:d=${dOut}[${outP}]`
                  );
                  pad = outP;
                  break;
                }
                case 'roll': {
                  const bgP = nextPad('outbg');
                  const fgP = nextPad('outfg');
                  const outP = nextPad('out');
                  graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                  graphLines.push(
                    `[${pad}]scale=w='max(16,trunc(${outW}*max(0.5,1-0.35*${easeInExpr})/2)*2)':h='max(16,trunc(${outH}*max(0.5,1-0.35*${easeInExpr})/2)*2)':eval=frame,rotate='if(gt(t,${outSt}),${(2.96 * dir).toFixed(2)}*${easeInExpr},0)':fillcolor=black[${fgP}]`
                  );
                  graphLines.push(
                    `[${bgP}][${fgP}]overlay=x='(W-w)/2+if(gt(t,${outSt}),${dir}*${Math.round(outW * 0.7)}*${easeInExpr},0)':y='(H-h)/2':shortest=1,fade=t=out:st=${outSt}:d=${dOut}[${outP}]`
                  );
                  pad = outP;
                  break;
                }
                case 'spin': {
                  const bgP = nextPad('outbg');
                  const fgP = nextPad('outfg');
                  const outP = nextPad('out');
                  graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                  graphLines.push(
                    `[${pad}]scale=w='max(16,trunc(${outW}*max(0.35,1-0.6*${easeInExpr})/2)*2)':h='max(16,trunc(${outH}*max(0.35,1-0.6*${easeInExpr})/2)*2)':eval=frame,rotate='if(gt(t,${outSt}),${(3.84 * dir).toFixed(2)}*${easeInExpr},0)':fillcolor=black[${fgP}]`
                  );
                  graphLines.push(
                    `[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2':shortest=1,fade=t=out:st=${outSt}:d=${dOut}[${outP}]`
                  );
                  pad = outP;
                  break;
                }
                case 'rotate_3d': {
                  // Approximation: 3D rotateY out via horizontal scale foreshortening + tilt
                  const bgP = nextPad('outbg');
                  const fgP = nextPad('outfg');
                  const outP = nextPad('out');
                  graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                  graphLines.push(
                    `[${pad}]scale=w='max(16,trunc(${outW}*max(0.12,cos(${easeInExpr}*1.45))/2)*2)':h='max(16,trunc(${outH}*max(0.65,1-0.25*${easeInExpr})/2)*2)':eval=frame,rotate='if(gt(t,${outSt}),-0.14*${pExpr},0)':fillcolor=black[${fgP}]`
                  );
                  graphLines.push(
                    `[${bgP}][${fgP}]overlay=x='(W-w)/2':y='(H-h)/2':shortest=1,fade=t=out:st=${outSt}:d=${dOut}[${outP}]`
                  );
                  pad = outP;
                  break;
                }
                case 'skew': {
                  // Approximation: CSS skewX out via tilt rotate + directional slide on black bg
                  const bgP = nextPad('outbg');
                  const fgP = nextPad('outfg');
                  const outP = nextPad('out');
                  graphLines.push(`color=c=black:s=${outW}x${outH}[${bgP}]`);
                  graphLines.push(
                    `[${pad}]rotate='if(gt(t,${outSt}),${(0.35 * dir).toFixed(2)}*${easeInExpr},0)':fillcolor=black[${fgP}]`
                  );
                  graphLines.push(
                    `[${bgP}][${fgP}]overlay=x='if(gt(t,${outSt}),${dir}*${Math.round(outW * 0.55)}*${easeInExpr},0)':y=0:shortest=1,fade=t=out:st=${outSt}:d=${dOut}[${outP}]`
                  );
                  pad = outP;
                  break;
                }
                default:
                  break;
              }
            }
          }
        }

        return pad;
      };

      // Build complete video filter graph outputting labeled [vout]
      const buildVideoComplexGraph = (
        clipDurationSec: number,
        mode: 'normal' | 'reverse' | 'boomerang' | 'snapshot',
        forGif: boolean,
        clipSpeedOverride?: number,
        clipFadeInOverride?: number,
        clipFadeOutOverride?: number,
        clipOpacityOverride?: number,
        clipKeyframes?: ParsedClipKeyframe[],
        forceFps?: number,
        skipChromaKey = false,
        clipSpeedRamp: VideoSpeedRampPreset = 'none',
        clipAnim?: ClipAnimExportSpec,
        clipOverride?: ClipFilterOverride
      ): {complex: string; outPad: string} => {
        const effSpeed = clipSpeedOverride ?? speed;
        const effFadeIn = clipFadeInOverride ?? videoFadeSec;
        const effFadeOut = clipFadeOutOverride ?? videoFadeSec;
        const kfs = clipKeyframes ?? [];
        // [Roadmap Stage 2 #2] Allow keyframe zoom-out down to 0.5x instead of clamping at 1.0x
        const kfZoomVals = kfs.map((item) => Math.min(3, Math.max(0.5, item.zoom || 1)));
        const hasAnimKfZoom =
          kfs.length >= 2 && Math.max(...kfZoomVals) - Math.min(...kfZoomVals) > 0.03;
        const staticZoom =
          hasAnimKfZoom
            ? 1
            : kfs.length > 0
              ? kfZoomVals.reduce((s, v) => s + v, 0) / kfZoomVals.length
              : zoom;
        const kfTimeVar = buildSourceToTimelineExpr(
          Math.max(0.05, clipDurationSec),
          effSpeed,
          clipSpeedRamp,
          mode === 'reverse'
        );
        const lines: string[] = [];
        const pre = buildPreFilters(staticZoom >= 1 ? staticZoom : 1, skipChromaKey, clipOverride);
        let curPad = '0:v';
        if (pre.length > 0) {
          lines.push(`[0:v]${pre.join(',')}[vpre]`);
          curPad = 'vpre';
        }

        // Aspect framing + resolution scale
        if (targetRatio && fitMode === 'blur') {
          lines.push(`[${curPad}]split=2[fgsrc][bgsrc]`);
          lines.push(
            `[bgsrc]scale=${outW}:${outH}:force_original_aspect_ratio=increase,crop=${outW}:${outH},setsar=1,boxblur=14:2[bgblur]`
          );
          lines.push(
            `[fgsrc]scale=${outW}:${outH}:force_original_aspect_ratio=decrease,pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:black,setsar=1[fgfit]`
          );
          lines.push('[bgblur][fgfit]overlay=(W-w)/2:(H-h)/2[vframed]');
          curPad = 'vframed';
        } else if (targetRatio && fitMode === 'pad') {
          lines.push(
            `[${curPad}]scale=${outW}:${outH}:force_original_aspect_ratio=decrease,pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:black,setsar=1[vframed]`
          );
          curPad = 'vframed';
        } else {
          const cropSteps: string[] = [];
          if (targetRatio && !hasCustomCropBox) {
            if (cropAspect === '1:1') cropSteps.push("crop='trunc(min(iw,ih)/2)*2':'trunc(min(ih,iw)/2)*2'");
            else if (cropAspect === '16:9')
              cropSteps.push("crop='trunc(min(iw,ih*16/9)/2)*2':'trunc(min(ih,iw*9/16)/2)*2'");
            else if (cropAspect === '9:16')
              cropSteps.push("crop='trunc(min(iw,ih*9/16)/2)*2':'trunc(min(ih,iw*16/9)/2)*2'");
            else if (cropAspect === '4:5')
              cropSteps.push("crop='trunc(min(iw,ih*4/5)/2)*2':'trunc(min(ih,iw*5/4)/2)*2'");
            else if (cropAspect === '3:4')
              cropSteps.push("crop='trunc(min(iw,ih*3/4)/2)*2':'trunc(min(ih,iw*4/3)/2)*2'");
          }
          cropSteps.push(`scale=${outW}:${outH}:force_original_aspect_ratio=decrease`);
          cropSteps.push(`pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:black`);
          cropSteps.push('setsar=1');
          lines.push(`[${curPad}]${cropSteps.join(',')}[vframed]`);
          curPad = 'vframed';
        }

        // Legacy global Visual FX post-frame passes (skipped when timeline fxClips are active)
        if (!hasTimelineFxClips && visualFx && visualFx !== 'none') {
          curPad = appendVisualFxPostPasses(
            lines,
            curPad,
            visualFx,
            visualFxIntensity,
            'vfx_',
            undefined,
            {outW, outH}
          );
        }

        // [Roadmap Stage 2 #2] Static zoom-out (0.5x..0.99x) via scale + pad
        if (!hasAnimKfZoom && staticZoom < 0.99) {
          const zW = makeEven(Math.max(32, Math.round(outW * staticZoom)));
          const zH = makeEven(Math.max(32, Math.round(outH * staticZoom)));
          lines.push(
            `[${curPad}]scale=${zW}:${zH},pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:black[vzoomout]`
          );
          curPad = 'vzoomout';
        }

        // Animated Keyframe Zoom (Ken Burns / Pulse — supports BOTH zoom-out 0.5x..0.99x and zoom-in 1.0x..3.0x!)
        if (hasAnimKfZoom && mode !== 'snapshot') {
          const minZ = Math.min(...kfZoomVals);
          const zoomExpr = buildPiecewiseLerpExpr(
            kfs,
            (k) => Math.min(3, Math.max(0.5, k.zoom || 1)),
            kfTimeVar
          );
          if (minZ < 0.995) {
            // Scale frame dynamically and center onto a black outW x outH canvas so zoom-out pads cleanly and zoom-in crops cleanly
            lines.push(
              `[${curPad}]scale=w='max(32,trunc(${outW}*(${zoomExpr})/2)*2)':h='max(32,trunc(${outH}*(${zoomExpr})/2)*2)':eval=frame[vkfscaled]`
            );
            lines.push(`color=c=black:s=${outW}x${outH}[vkfbg]`);
            lines.push(
              `[vkfbg][vkfscaled]overlay=x='(W-w)/2':y='(H-h)/2':shortest=1[vkfzoom]`
            );
          } else {
            lines.push(
              `[${curPad}]scale=w='trunc(${outW}*(${zoomExpr})/2)*2':h='trunc(${outH}*(${zoomExpr})/2)*2':eval=frame,crop=${outW}:${outH}:(iw-ow)/2:(ih-oh)/2[vkfzoom]`
            );
          }
          curPad = 'vkfzoom';
        }

        // Keyframe rotation & opacity on clip
        const hasKfRot = kfs.some((k) => Math.abs(k.rotation) > 0.5);
        if (hasKfRot) {
          const rotDegExpr = buildPiecewiseLerpExpr(kfs, (k) => k.rotation, kfTimeVar);
          lines.push(`[${curPad}]rotate='(${rotDegExpr})*PI/180':fillcolor=black[vkfrot]`);
          curPad = 'vkfrot';
        }

        const maskAlphaFilter = buildClipMaskAlphaFilter(clipOverride?.mask);
        if (maskAlphaFilter && mode !== 'snapshot') {
          lines.push(`color=c=black:s=${outW}x${outH}[vmaskbg]`);
          lines.push(`[${curPad}]${maskAlphaFilter}[vmaskfg]`);
          lines.push(`[vmaskbg][vmaskfg]overlay=0:0:shortest=1,format=yuv420p[vmaskout]`);
          curPad = 'vmaskout';
        }

        // [Roadmap Stage 2 #2] Exact Keyframe Opacity Interpolation (supports intermediate opacity like 100% -> 40% without crushing to 0% black!)
        const sortedOpKfs = [...kfs].sort((a, b) => a.timeOffsetSec - b.timeOffsetSec);
        const kfOpVals = sortedOpKfs.map((k) => (Number.isFinite(k.opacity) ? k.opacity : 100));
        const kfOpacityFades: string[] = [];
        const hasAnimKfOpacity =
          sortedOpKfs.length >= 2 && Math.max(...kfOpVals) - Math.min(...kfOpVals) > 5;
        if (hasAnimKfOpacity && mode !== 'snapshot') {
          const alphaExpr = buildPiecewiseLerpExpr(
            sortedOpKfs,
            (k) => Math.max(0, Math.min(1, (Number.isFinite(k.opacity) ? k.opacity : 100) / 100)),
            kfTimeVar
          );
          lines.push(`color=c=black:s=${outW}x${outH},format=yuv420p[vopanimbg]`);
          lines.push(`[${curPad}]format=yuv420p[vopanimfg]`);
          lines.push(
            `[vopanimbg][vopanimfg]blend=c0_expr='A*(1-(${alphaExpr}))+B*(${alphaExpr})':c1_expr='128+(B-128)*(${alphaExpr})':c2_expr='128+(B-128)*(${alphaExpr})':shortest=1[vopanimout]`
          );
          curPad = 'vopanimout';
        } else {
          const avgOpacity =
            sortedOpKfs.length > 0
              ? kfOpVals.reduce((s, v) => s + v, 0) / kfOpVals.length
              : clipOpacityOverride ?? 100;
          if (avgOpacity < 99) {
            const alpha = Math.max(0.05, Math.min(1, avgOpacity / 100)).toFixed(2);
            lines.push(`color=c=black:s=${outW}x${outH}[vopbg]`);
            lines.push(`[${curPad}]format=rgba,colorchannelmixer=aa=${alpha}[vopfg]`);
            lines.push('[vopbg][vopfg]overlay=0:0:shortest=1[vopout]');
            curPad = 'vopout';
          }
        }

        // Free Canvas Pan (canvasPosX/Y) + Animated Keyframe Position X/Y
        const hasKfPos = kfs.some((k) => Math.abs(k.posX) > 0.05 || Math.abs(k.posY) > 0.05);
        const hasCanvasPan = Math.abs(canvasPosX) > 0.3 || Math.abs(canvasPosY) > 0.3;
        if (hasCanvasPan || hasKfPos) {
          const basePxX = Math.round((canvasPosX / 100) * outW);
          const basePxY = Math.round((canvasPosY / 100) * outH);
          const xExpr = hasKfPos
            ? `${basePxX}+(${buildPiecewiseLerpExpr(kfs, (k) => (k.posX / 100) * outW, kfTimeVar)})`
            : String(basePxX);
          const yExpr = hasKfPos
            ? `${basePxY}+(${buildPiecewiseLerpExpr(kfs, (k) => (k.posY / 100) * outH, kfTimeVar)})`
            : String(basePxY);
          lines.push(`color=c=black:s=${outW}x${outH}[vpanbg]`);
          lines.push(`[vpanbg][${curPad}]overlay=x='${xExpr}':y='${yExpr}':shortest=1[vpanout]`);
          curPad = 'vpanout';
        }

        // Overlay static text PNG for snapshot / legacy single-overlay mode
        if (hasOverlayPng) {
          lines.push(`[1:v]scale=${outW}:${outH},format=rgba[vovr]`);
          lines.push(`[${curPad}][vovr]overlay=0:0[vovred]`);
          curPad = 'vovred';
        }

        if (mode !== 'snapshot') {
          const post: string[] = [];
          const useRamp = clipSpeedRamp !== 'none' && clipDurationSec >= 0.45;
          let effDurSpeed = effSpeed;
          if (useRamp) {
            const {s1, s2, s3, avgSpeed} = getSpeedRampProfile(clipSpeedRamp, effSpeed);
            effDurSpeed = avgSpeed;
            const t1 = Number((clipDurationSec / 3).toFixed(3));
            const t2 = Number(((clipDurationSec * 2) / 3).toFixed(3));
            lines.push(`[${curPad}]split=3[sr1][sr2][sr3]`);
            lines.push(
              `[sr1]trim=start=0:end=${t1},setpts=(PTS-STARTPTS)*${(1 / s1).toFixed(4)}[sro1]`
            );
            lines.push(
              `[sr2]trim=start=${t1}:end=${t2},setpts=(PTS-STARTPTS)*${(1 / s2).toFixed(4)}[sro2]`
            );
            lines.push(
              `[sr3]trim=start=${t2},setpts=(PTS-STARTPTS)*${(1 / s3).toFixed(4)}[sro3]`
            );
            lines.push('[sro1][sro2][sro3]concat=n=3:v=1:a=0[srcomp]');
            curPad = 'srcomp';
          } else if (Math.abs(effSpeed - 1) > 0.01) {
            post.push(`setpts=${(1 / effSpeed).toFixed(3)}*PTS`);
          }
          if (mode === 'reverse') {
            post.push('reverse');
          }
          if (motionBlurPct >= 8) {
            const mbFrames =
              motionBlurPct >= 75 ? 5 : motionBlurPct >= 45 ? 4 : motionBlurPct >= 20 ? 3 : 2;
            const mbWeights =
              mbFrames === 5
                ? '1 0.75 0.5 0.3 0.15'
                : mbFrames === 4
                  ? '1 0.7 0.45 0.2'
                  : mbFrames === 3
                    ? '1 0.65 0.35'
                    : '1 0.6';
            post.push(`tmix=frames=${mbFrames}:weights='${mbWeights}'`);
          }
          const effDur = (clipDurationSec > 0 ? clipDurationSec : 5) / effDurSpeed;
          if (effFadeIn > 0.05) {
            const dIn = Math.min(effFadeIn, Math.max(0.15, effDur * 0.45));
            post.push(`fade=t=in:st=0:d=${dIn.toFixed(2)}`);
          }
          if (effFadeOut > 0.05) {
            const dOut = Math.min(effFadeOut, Math.max(0.15, effDur * 0.45));
            if (effDur > dOut * 1.4) {
              post.push(`fade=t=out:st=${Math.max(0, effDur - dOut).toFixed(2)}:d=${dOut.toFixed(2)}`);
            }
          }
          if (kfOpacityFades.length > 0) {
            post.push(...kfOpacityFades);
          }
          if (forGif) {
            post.push(`fps=${gifFps}`);
          } else if (forceFps && forceFps > 0) {
            post.push(`fps=${forceFps}`);
          } else if (targetFps > 0) {
            post.push(`fps=${targetFps}`);
          }
          post.push('scale=trunc(iw/2)*2:trunc(ih/2)*2');

          const hasClipAnim = Boolean(
            clipAnim &&
              ((clipAnim.animIn && clipAnim.animIn !== 'none') ||
                (clipAnim.animOut && clipAnim.animOut !== 'none') ||
                (clipAnim.animCombo && clipAnim.animCombo !== 'none'))
          );

          if (hasClipAnim) {
            lines.push(`[${curPad}]${post.join(',')}[vpreanim]`);
            const animatedPad = appendClipAnimationPasses(lines, 'vpreanim', clipAnim, effDur);
            if (mode === 'boomerang') {
              lines.push(`[${animatedPad}]split[bf][br]`);
              lines.push('[br]reverse[brv]');
              if (forGif) {
                lines.push(
                  '[bf][brv]concat=n=2:v=1:a=0,split[ga][gb];[ga]palettegen[gp];[gb][gp]paletteuse[vout]'
                );
              } else {
                lines.push('[bf][brv]concat=n=2:v=1:a=0[vout]');
              }
              curPad = 'vout';
            } else if (forGif) {
              lines.push(
                `[${animatedPad}]split[ga][gb];[ga]palettegen[gp];[gb][gp]paletteuse[vout]`
              );
              curPad = 'vout';
            } else {
              lines.push(`[${animatedPad}]scale=trunc(iw/2)*2:trunc(ih/2)*2[vout]`);
              curPad = 'vout';
            }
          } else if (mode === 'boomerang') {
            lines.push(`[${curPad}]${post.join(',')},split[bf][br]`);
            lines.push('[br]reverse[brv]');
            if (forGif) {
              lines.push(
                '[bf][brv]concat=n=2:v=1:a=0,split[ga][gb];[ga]palettegen[gp];[gb][gp]paletteuse[vout]'
              );
            } else {
              lines.push('[bf][brv]concat=n=2:v=1:a=0[vout]');
            }
            curPad = 'vout';
          } else if (forGif) {
            lines.push(
              `[${curPad}]${post.join(',')},split[ga][gb];[ga]palettegen[gp];[gb][gp]paletteuse[vout]`
            );
            curPad = 'vout';
          } else {
            lines.push(`[${curPad}]${post.join(',')}[vout]`);
            curPad = 'vout';
          }
        } else {
          lines.push(`[${curPad}]scale=trunc(iw/2)*2:trunc(ih/2)*2[vout]`);
          curPad = 'vout';
        }

        return {complex: lines.join(';'), outPad: curPad};
      };

      // [Roadmap Stage 2 #7] Build audio speed chain with optional Pitch-Preserve toggle
      const buildAtempoChain = (spd: number, preservePitch = true): string[] => {
        if (Math.abs(spd - 1) <= 0.01) return [];
        if (!preservePitch) {
          // Varispeed (tape/chipmunk pitch shift) preserving Rule 12 aresample=44100 pattern
          return [`aresample=44100`, `asetrate=44100*${spd.toFixed(4)}`, `aresample=44100`];
        }
        if (spd < 0.5) {
          return ['atempo=0.5', `atempo=${Math.max(0.5, spd / 0.5).toFixed(3)}`];
        }
        if (spd > 2.0) {
          return ['atempo=2.0', `atempo=${Math.min(2.0, spd / 2.0).toFixed(3)}`];
        }
        return [`atempo=${spd.toFixed(3)}`];
      };

      // [Roadmap Stage 2 #7] Piecewise linear audio volume envelope expression for FFmpeg `volume='...':eval=frame`
      const buildVolumeEnvelopeExpr = (
        kfs: AudioVolumeKeyframe[] | undefined,
        masterScale: number
      ): string | null => {
        if (!Array.isArray(kfs) || kfs.length === 0) return null;
        const sorted = [...kfs].sort((a, b) => a.timeOffsetSec - b.timeOffsetSec);
        const gainOf = (v: number) => Math.max(0, Math.min(2.5, (v / 100) * masterScale));
        if (sorted.length === 1) return gainOf(sorted[0].volume).toFixed(3);
        let expr = gainOf(sorted[sorted.length - 1].volume).toFixed(3);
        for (let i = sorted.length - 2; i >= 0; i -= 1) {
          const a = sorted[i];
          const b = sorted[i + 1];
          const ga = gainOf(a.volume);
          const gb = gainOf(b.volume);
          const dt = Math.max(0.01, b.timeOffsetSec - a.timeOffsetSec);
          const frac = `min(1,max(0,(t-${a.timeOffsetSec.toFixed(3)})/${dt.toFixed(3)}))`;
          const seg =
            Math.abs(gb - ga) < 0.001
              ? ga.toFixed(3)
              : `(${ga.toFixed(3)}+(${(gb - ga).toFixed(3)})*${frac})`;
          expr = `if(lte(t,${b.timeOffsetSec.toFixed(3)}),${seg},${expr})`;
        }
        return `if(lte(t,${sorted[0].timeOffsetSec.toFixed(3)}),${gainOf(sorted[0].volume).toFixed(3)},${expr})`;
      };

      const buildStereoPanFilter = (panVal: number | undefined): string | null => {
        if (typeof panVal !== 'number' || !Number.isFinite(panVal) || Math.abs(panVal) < 0.03) {
          return null;
        }
        const p = Math.max(-1, Math.min(1, panVal));
        const leftG = Math.min(1, 1 - Math.max(0, p)).toFixed(3);
        const rightG = Math.min(1, 1 + Math.min(0, p)).toFixed(3);
        return `pan=stereo|c0=${leftG}*c0|c1=${rightG}*c1`;
      };

      const buildMasterDspFilters = (): string[] => {
        const dsp: string[] = [];
        if (Math.abs(eqBassDb) >= 0.5) {
          dsp.push(`equalizer=f=100:t=q:w=1.1:g=${eqBassDb.toFixed(1)}`);
        }
        if (Math.abs(eqMidDb) >= 0.5) {
          dsp.push(`equalizer=f=1000:t=q:w=1.2:g=${eqMidDb.toFixed(1)}`);
        }
        if (Math.abs(eqTrebleDb) >= 0.5) {
          dsp.push(`equalizer=f=8000:t=q:w=1.0:g=${eqTrebleDb.toFixed(1)}`);
        }
        if (audioCompressor) {
          dsp.push('acompressor=threshold=-18dB:ratio=3.5:attack=15:release=180:makeup=1');
        }
        // [Roadmap Stage 2 #7] Video Editor -14 LUFS Broadcast/YouTube Loudness Normalization
        if (loudnormLufs14) {
          dsp.push('loudnorm=I=-14:TP=-1.5:LRA=11');
        }
        if (audioLimiter) {
          dsp.push('alimiter=limit=0.95');
        }
        return dsp;
      };

      const buildAudioChain = (
        clipDurationSec: number,
        reversed: boolean,
        clipVolOverride?: number,
        clipSpeedOverride?: number,
        clipFadeInOverride?: number,
        clipFadeOutOverride?: number,
        deferMasterDsp = false,
        extraAudioOpts?: {
          preservePitch?: boolean;
          pan?: number;
          volumeKeyframes?: AudioVolumeKeyframe[];
        }
      ): string[] => {
        const effVol = clipVolOverride ?? volumePct;
        const effSpeed = clipSpeedOverride ?? speed;
        const effFadeIn = clipFadeInOverride ?? audioFadeInSec;
        const effFadeOut = clipFadeOutOverride ?? audioFadeOutSec;
        const af: string[] = [];
        if (noiseReduction) {
          af.push('highpass=f=85,lowpass=f=11500');
        }
        if (!deferMasterDsp) {
          if (Math.abs(eqBassDb) >= 0.5) {
            af.push(`equalizer=f=100:t=q:w=1.1:g=${eqBassDb.toFixed(1)}`);
          }
          if (Math.abs(eqMidDb) >= 0.5) {
            af.push(`equalizer=f=1000:t=q:w=1.2:g=${eqMidDb.toFixed(1)}`);
          }
          if (Math.abs(eqTrebleDb) >= 0.5) {
            af.push(`equalizer=f=8000:t=q:w=1.0:g=${eqTrebleDb.toFixed(1)}`);
          }
          if (audioCompressor) {
            af.push('acompressor=threshold=-18dB:ratio=3.5:attack=15:release=180:makeup=1');
          }
        }
        const panFilter = buildStereoPanFilter(extraAudioOpts?.pan);
        if (panFilter) af.push(panFilter);
        af.push(...buildAtempoChain(effSpeed, extraAudioOpts?.preservePitch !== false));
        if (reversed) {
          af.push('areverse');
        }
        // Apply volume envelope AFTER atempo/areverse so keyframe timestamps match post-speed timeline-local seconds
        const volEnvExpr = buildVolumeEnvelopeExpr(
          extraAudioOpts?.volumeKeyframes,
          Math.max(0, volumePct / 100)
        );
        if (volEnvExpr) {
          af.push(`volume='${volEnvExpr}':eval=frame`);
        } else if (Math.abs(effVol - 100) > 1) {
          af.push(`volume=${(effVol / 100).toFixed(2)}`);
        }
        const effDur = (clipDurationSec > 0 ? clipDurationSec : 5) / effSpeed;
        if (effFadeIn > 0.05) {
          const dIn = Math.min(effFadeIn, Math.max(0.15, effDur * 0.45));
          af.push(`afade=t=in:st=0:d=${dIn.toFixed(2)}`);
        }
        if (effFadeOut > 0.05) {
          const dOut = Math.min(effFadeOut, Math.max(0.15, effDur * 0.45));
          if (effDur > dOut * 1.4) {
            af.push(`afade=t=out:st=${Math.max(0, effDur - dOut).toFixed(2)}:d=${dOut.toFixed(2)}`);
          }
        }
        if (!deferMasterDsp && loudnormLufs14) {
          af.push('loudnorm=I=-14:TP=-1.5:LRA=11');
        }
        if (!deferMasterDsp && audioLimiter) {
          af.push('alimiter=limit=0.95');
        }
        return af;
      };

      // Segmented ramp audio: mirror the video's 3-equal-source-thirds model
      // with per-third atempo + concat. Previously buildAudioChain used a
      // single constant atempo at the harmonic-mean speed, so audio drifted
      // against the ramped video inside the clip (up to ~0.8s on a 9s clip).
      // Returns a full graph snippet producing [aout], or null when no ramp.
      const buildRampAudioGraph = (p: {
        sourceDur: number;
        ramp: VideoSpeedRampPreset;
        baseSpeed: number;
        reversed: boolean;
        volumePctOverride?: number;
        fadeInSec?: number;
        fadeOutSec?: number;
        deferMasterDsp?: boolean;
        volumeKeyframes?: AudioVolumeKeyframe[];
        pan?: number;
        preservePitch?: boolean;
      }): string | null => {
        if (!p.ramp || p.ramp === 'none' || p.sourceDur < 0.45) return null;
        const prof = getSpeedRampProfile(p.ramp, p.baseSpeed);
        const third = p.sourceDur / 3;
        const pre: string[] = [];
        if (noiseReduction) {
          pre.push('highpass=f=85', 'lowpass=f=11500');
        }
        if (!p.deferMasterDsp) {
          if (Math.abs(eqBassDb) >= 0.5) pre.push(`equalizer=f=100:t=q:w=1.1:g=${eqBassDb.toFixed(1)}`);
          if (Math.abs(eqMidDb) >= 0.5) pre.push(`equalizer=f=1000:t=q:w=1.2:g=${eqMidDb.toFixed(1)}`);
          if (Math.abs(eqTrebleDb) >= 0.5) pre.push(`equalizer=f=8000:t=q:w=1.0:g=${eqTrebleDb.toFixed(1)}`);
          if (audioCompressor) {
            pre.push('acompressor=threshold=-18dB:ratio=3.5:attack=15:release=180:makeup=2');
          }
        }
        const segLine = (idx: number, spd: number, start: string, end: string | null) =>
          `[ra${idx}]atrim=start=${start}${end ? `:end=${end}` : ''},asetpts=PTS-STARTPTS${buildAtempoChain(
            spd,
            p.preservePitch !== false
          )
            .map((f) => `,${f}`)
            .join('')}[ro${idx}]`;
        const tail: string[] = [];
        const rampPan = buildStereoPanFilter(p.pan);
        if (rampPan) tail.push(rampPan);
        const rampVolEnvExpr = buildVolumeEnvelopeExpr(
          p.volumeKeyframes,
          Math.max(0, volumePct / 100)
        );
        const effVol = p.volumePctOverride ?? volumePct;
        if (rampVolEnvExpr) {
          tail.push(`volume='${rampVolEnvExpr}':eval=frame`);
        } else if (Math.abs(effVol - 100) > 1) {
          tail.push(`volume=${(effVol / 100).toFixed(2)}`);
        }
        const effDur = p.sourceDur / prof.avgSpeed;
        const effFadeIn = p.fadeInSec ?? audioFadeInSec;
        const effFadeOut = p.fadeOutSec ?? audioFadeOutSec;
        if (effFadeIn > 0.05) {
          tail.push(`afade=t=in:st=0:d=${Math.min(effFadeIn, Math.max(0.15, effDur * 0.45)).toFixed(2)}`);
        }
        if (effFadeOut > 0.05) {
          const dOut = Math.min(effFadeOut, Math.max(0.15, effDur * 0.45));
          if (effDur > dOut * 1.4) {
            tail.push(`afade=t=out:st=${Math.max(0, effDur - dOut).toFixed(2)}:d=${dOut.toFixed(2)}`);
          }
        }
        if (!p.deferMasterDsp && loudnormLufs14) tail.push('loudnorm=I=-14:TP=-1.5:LRA=11');
        if (!p.deferMasterDsp && audioLimiter) tail.push('alimiter=limit=0.95');
        const rev = p.reversed ? ',areverse' : '';
        const tailStr = tail.length > 0 ? `,${tail.join(',')}` : '';
        return [
          `[0:a:0]${pre.length > 0 ? `${pre.join(',')},` : ''}asplit=3[ra1][ra2][ra3]`,
          segLine(1, prof.s1, '0', third.toFixed(3)),
          segLine(2, prof.s2, third.toFixed(3), (2 * third).toFixed(3)),
          segLine(3, prof.s3, (2 * third).toFixed(3), null),
          `[ro1][ro2][ro3]concat=n=3:v=0:a=1${rev}${tailStr}[aout]`,
        ].join(';');
      };

      const attachAudioComplex = (
        complex: string,
        afList: string[],
        keepAudio: boolean,
        audioGraphOverride?: string | null
      ): {fullComplex: string; audioMapArgs: string[]} => {
        if (!keepAudio) return {fullComplex: complex, audioMapArgs: ['-an']};
        if (audioGraphOverride) {
          return {
            fullComplex: `${complex};${audioGraphOverride}`,
            audioMapArgs: ['-map', '[aout]'],
          };
        }
        if (afList.length === 0) return {fullComplex: complex, audioMapArgs: ['-map', '0:a:0']};
        return {
          fullComplex: `${complex};[0:a:0]${afList.join(',')}[aout]`,
          audioMapArgs: ['-map', '[aout]'],
        };
      };

      const extraInputs = hasOverlayPng ? ['-i', 'overlay.png'] : [];

      // Action 1: Capture current frame snapshot (lightweight geometry-only graph + canvas fallback to avoid wasm OOM on 1080x1920+)
      if (action === 'snapshot') {
        const frameSec = Math.max(0, Number(options.playheadSec) || startSec);
        const outFrame = `${first.baseName}-frame.jpg`;
        tempFilesToClean.push(outFrame);

        const captureViaCanvasFallback = async (): Promise<Blob | null> => {
          if (typeof document === 'undefined' || !first.file) return null;
          const objUrl = URL.createObjectURL(first.file);
          try {
            const vid = document.createElement('video');
            vid.muted = true;
            vid.playsInline = true;
            vid.preload = 'auto';
            vid.src = objUrl;
            await new Promise<void>((resolve, reject) => {
              const t = window.setTimeout(() => reject(new Error('timeout')), 12000);
              vid.onloadeddata = () => {
                window.clearTimeout(t);
                resolve();
              };
              vid.onerror = () => {
                window.clearTimeout(t);
                reject(new Error('video load failed'));
              };
            });
            const dur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 0;
            const targetSec = dur > 0 ? Math.min(Math.max(0, frameSec), Math.max(0, dur - 0.05)) : 0;
            if (targetSec > 0.01) {
              await new Promise<void>((resolve) => {
                const t = window.setTimeout(() => resolve(), 5000);
                vid.onseeked = () => {
                  window.clearTimeout(t);
                  resolve();
                };
                try {
                  vid.currentTime = targetSec;
                } catch {
                  window.clearTimeout(t);
                  resolve();
                }
              });
            }
            const vw = vid.videoWidth || outW || 1080;
            const vh = vid.videoHeight || outH || 1920;
            const cw = outW > 0 ? outW : vw;
            const ch = outH > 0 ? outH : vh;
            const canvas = document.createElement('canvas');
            canvas.width = cw;
            canvas.height = ch;
            const ctx = canvas.getContext('2d');
            if (!ctx) return null;
            ctx.fillStyle = '#000000';
            ctx.fillRect(0, 0, cw, ch);
            const scale = Math.min(cw / vw, ch / vh);
            const dw = Math.round(vw * scale);
            const dh = Math.round(vh * scale);
            const dx = Math.round((cw - dw) / 2);
            const dy = Math.round((ch - dh) / 2);
            ctx.drawImage(vid, dx, dy, dw, dh);
            return await new Promise<Blob | null>((resolve) =>
              canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9)
            );
          } catch {
            return null;
          } finally {
            URL.revokeObjectURL(objUrl);
          }
        };

        // Cap snapshot dimensions to max 1080 short edge / 1920 long edge (even) for wasm heap safety
        let snapW = outW;
        let snapH = outH;
        const maxLong = Math.max(snapW, snapH);
        if (maxLong > 1920) {
          const ratio = 1920 / maxLong;
          snapW = makeEven(Math.round(snapW * ratio));
          snapH = makeEven(Math.round(snapH * ratio));
        }

        const timelinePlayheadSec =
          options.timelinePlayheadSec !== undefined
            ? Math.max(0, Number(options.timelinePlayheadSec) || frameSec)
            : frameSec;
        const activeSnapTexts = timedTextOverlays.filter(
          (t) => timelinePlayheadSec >= t.startSec - 0.05 && timelinePlayheadSec <= t.endSec + 0.05
        );
        const snapIncludeWm =
          hasWatermarkPng &&
          (!hasWmRange || (timelinePlayheadSec >= wmStartNum && timelinePlayheadSec <= wmEndNum));

        const snapChains: string[] = [];
        const preSnap = buildPreFilters(zoom);
        let curPad = '0:v';
        if (preSnap.length > 0) {
          snapChains.push(`[0:v]${preSnap.join(',')}[spre]`);
          curPad = 'spre';
        }

        if (targetRatio && fitMode === 'blur') {
          snapChains.push(`[${curPad}]split=2[sfgsrc][sbgsrc]`);
          snapChains.push(
            `[sbgsrc]scale=${snapW}:${snapH}:force_original_aspect_ratio=increase,crop=${snapW}:${snapH},setsar=1,boxblur=14:2[sbgblur]`
          );
          snapChains.push(
            `[sfgsrc]scale=${snapW}:${snapH}:force_original_aspect_ratio=decrease,pad=${snapW}:${snapH}:(ow-iw)/2:(oh-ih)/2:black,setsar=1[sfgfit]`
          );
          snapChains.push('[sbgblur][sfgfit]overlay=(W-w)/2:(H-h)/2[sbase]');
          curPad = 'sbase';
        } else if (targetRatio && fitMode === 'pad') {
          snapChains.push(
            `[${curPad}]scale=${snapW}:${snapH}:force_original_aspect_ratio=decrease,pad=${snapW}:${snapH}:(ow-iw)/2:(oh-ih)/2:black,setsar=1[sbase]`
          );
          curPad = 'sbase';
        } else {
          const snapCropSteps: string[] = [];
          if (targetRatio && !hasCustomCropBox) {
            if (cropAspect === '1:1')
              snapCropSteps.push("crop='trunc(min(iw,ih)/2)*2':'trunc(min(ih,iw)/2)*2'");
            else if (cropAspect === '16:9')
              snapCropSteps.push("crop='trunc(min(iw,ih*16/9)/2)*2':'trunc(min(ih,iw*9/16)/2)*2'");
            else if (cropAspect === '9:16')
              snapCropSteps.push("crop='trunc(min(iw,ih*9/16)/2)*2':'trunc(min(ih,iw*16/9)/2)*2'");
            else if (cropAspect === '4:5')
              snapCropSteps.push("crop='trunc(min(iw,ih*4/5)/2)*2':'trunc(min(ih,iw*5/4)/2)*2'");
            else if (cropAspect === '3:4')
              snapCropSteps.push("crop='trunc(min(iw,ih*3/4)/2)*2':'trunc(min(ih,iw*4/3)/2)*2'");
          }
          snapCropSteps.push(`scale=${snapW}:${snapH}:force_original_aspect_ratio=decrease`);
          snapCropSteps.push(`pad=${snapW}:${snapH}:(ow-iw)/2:(oh-ih)/2:black`);
          snapCropSteps.push('setsar=1');
          snapChains.push(`[${curPad}]${snapCropSteps.join(',')}[sbase]`);
          curPad = 'sbase';
        }

        if (hasTimelineFxClips) {
          const activeSnapFx = parsedFxClips.filter(
            (fx) =>
              timelinePlayheadSec >= fx.timelineStart - 0.05 &&
              timelinePlayheadSec <= fx.timelineStart + fx.durationSec + 0.05
          );
          activeSnapFx.forEach((fx, fxIdx) => {
            const preFx = buildVisualFxPreFilters(fx.effectId, fx.intensity);
            if (preFx.length > 0) {
              const pPad = `sfxpre_${fxIdx}`;
              snapChains.push(`[${curPad}]${preFx.join(',')}[${pPad}]`);
              curPad = pPad;
            }
            curPad = appendVisualFxPostPasses(
              snapChains,
              curPad,
              fx.effectId,
              fx.intensity,
              `sfxp${fxIdx}_`,
              undefined,
              {outW: snapW, outH: snapH}
            );
          });
        } else if (visualFx && visualFx !== 'none') {
          curPad = appendVisualFxPostPasses(
            snapChains,
            curPad,
            visualFx,
            visualFxIntensity,
            'svfx_',
            undefined,
            {outW: snapW, outH: snapH}
          );
        }

        const snapInputs: string[] = [];
        let nextIdx = 1;
        if (hasMaskPng) {
          snapInputs.push('-i', 'mask.png');
          snapChains.push(
            `[${nextIdx}:v]scale=${snapW}:${snapH},format=rgba[smask];[${curPad}][smask]overlay=0:0[smasked]`
          );
          curPad = 'smasked';
          nextIdx += 1;
        }
        const activeSnapShapes = shapeOverlayPngs.filter(
          (s) => timelinePlayheadSec >= s.startSec - 0.05 && timelinePlayheadSec <= s.endSec + 0.05
        );
        if (activeSnapShapes.length > 0) {
          activeSnapShapes.forEach((sov, sIdx) => {
            snapInputs.push('-i', sov.vfsName);
            const sPad = `sshp${sIdx}`;
            const outPad = `sshpo${sIdx}`;
            const ovW = Math.max(2, makeEven(Math.round((sov.boxW / sov.canvasW) * snapW)));
            const ovH = Math.max(2, makeEven(Math.round((sov.boxH / sov.canvasH) * snapH)));
            const pt =
              sov.motionKeyframes && sov.motionKeyframes.length > 0
                ? evalMotionPointAt(sov.motionKeyframes, Math.max(0, timelinePlayheadSec - sov.startSec))
                : {x: sov.centerX, y: sov.centerY};
            const baseX = Math.round(pt.x * snapW - ovW / 2);
            const baseY = Math.round(pt.y * snapH - ovH / 2);
            snapChains.push(
              `[${nextIdx}:v]scale=${ovW}:${ovH},format=rgba[${sPad}];[${curPad}][${sPad}]overlay=${baseX}:${baseY}[${outPad}]`
            );
            curPad = outPad;
            nextIdx += 1;
          });
        }
        if (activeSnapTexts.length > 0) {
          activeSnapTexts.forEach((txt, tIdx) => {
            snapInputs.push('-i', txt.vfsName);
            const tPad = `stxt${tIdx}`;
            const outPad = `stxto${tIdx}`;
            const hasCropBox =
              txt.cropW && txt.cropH && txt.canvasW && txt.canvasH && txt.canvasW > 0 && txt.canvasH > 0;
            const ovW = hasCropBox
              ? Math.max(2, makeEven(Math.round((txt.cropW! / txt.canvasW!) * snapW)))
              : snapW;
            const ovH = hasCropBox
              ? Math.max(2, makeEven(Math.round((txt.cropH! / txt.canvasH!) * snapH)))
              : snapH;
            let baseX = hasCropBox ? Math.round((txt.cropX! / txt.canvasW!) * snapW) : 0;
            let baseY = hasCropBox ? Math.round((txt.cropY! / txt.canvasH!) * snapH) : 0;
            if (txt.motionKeyframes && txt.motionKeyframes.length > 0) {
              const originSec = txt.motionOriginSec ?? txt.startSec;
              const pt = evalMotionPointAt(txt.motionKeyframes, Math.max(0, timelinePlayheadSec - originSec));
              baseX = Math.round(pt.x * snapW - ovW / 2);
              baseY = Math.round(pt.y * snapH - ovH / 2);
            }
            snapChains.push(
              `[${nextIdx}:v]scale=${ovW}:${ovH},format=rgba[${tPad}];[${curPad}][${tPad}]overlay=${baseX}:${baseY}[${outPad}]`
            );
            curPad = outPad;
            nextIdx += 1;
          });
        } else if (hasOverlayPng) {
          snapInputs.push('-i', 'overlay.png');
          snapChains.push(
            `[${nextIdx}:v]scale=${snapW}:${snapH},format=rgba[sov];[${curPad}][sov]overlay=0:0[sv1]`
          );
          curPad = 'sv1';
          nextIdx += 1;
        }
        if (snapIncludeWm) {
          snapInputs.push('-i', 'watermark.png');
          snapChains.push(
            `[${nextIdx}:v]scale=${snapW}:${snapH},format=rgba[swm];[${curPad}][swm]overlay=0:0[sv2]`
          );
          curPad = 'sv2';
        }
        snapChains.push(`[${curPad}]format=yuvj420p[vsnap]`);
        const snapFilterArgs = ['-filter_complex', snapChains.join(';'), '-map', '[vsnap]'];

        onProgress(0.35, outFrame);
        try {
          const rc = await execFfmpegWithWatchdog(ffmpeg, [
            '-ss',
            String(frameSec),
            '-i',
            inName,
            ...snapInputs,
            ...snapFilterArgs,
            '-frames:v',
            '1',
            '-q:v',
            '4',
            '-y',
            outFrame,
          ]);
          if (signal?.aborted) throw new Error('Cancelled');
          if (rc === 0) {
            const data = await ffmpeg.readFile(outFrame);
            const uint8 = data instanceof Uint8Array ? new Uint8Array(data) : new Uint8Array();
            if (uint8.byteLength > 0) {
              return [{name: outFrame, blob: new Blob([uint8], {type: 'image/jpeg'})}];
            }
          }
        } catch (snapErr) {
          if (signal?.aborted || (snapErr instanceof Error && snapErr.message === 'Cancelled')) {
            throw snapErr;
          }
          // Fall through to zero-wasm hardware <video> -> <canvas> fallback below
        }

        const fallbackBlob = await captureViaCanvasFallback();
        if (fallbackBlob && fallbackBlob.size > 0) {
          return [{name: outFrame, blob: fallbackBlob}];
        }
        throw new Error('Kare yakalanamadı.');
      }

      // Action 2: Extract MP3 audio (honors edited timeline clipsJson, audioClipsJson & separate fadeIn/fadeOut)
      if (action === 'extract_audio') {
        const outAudio = `${first.baseName}-audio.mp3`;
        tempFilesToClean.push(outAudio);

        interface ExtractClipSeg {
          mediaId: string;
          sourceStart: number;
          sourceEnd: number;
          timelineStart: number;
          speed: number;
          reversed: boolean;
          isFreezeFrame: boolean;
          muted: boolean;
          volume: number;
          fadeInSec: number;
          fadeOutSec: number;
        }
        interface ExtractExtAudio {
          id: string;
          kind: 'original' | 'music' | 'voiceover';
          sourceStart: number;
          sourceEnd: number;
          timelineStart: number;
          playbackRate: number;
          volume: number;
          muted: boolean;
          fadeInSec: number;
          fadeOutSec: number;
          noiseReduction: boolean;
          ducking: boolean;
          blobUrl?: string;
        }

        let extractClipSegs: ExtractClipSeg[] = [];
        if (options.clipsJson) {
          try {
            const rawClips = JSON.parse(options.clipsJson);
            if (Array.isArray(rawClips)) {
              extractClipSegs = rawClips
                .map((c: Record<string, unknown>) => ({
                  mediaId:
                    typeof c.mediaId === 'string' && c.mediaId.trim()
                      ? c.mediaId
                      : PRIMARY_MEDIA_ID,
                  sourceStart: Math.max(0, Number(c.sourceStart) || 0),
                  sourceEnd: Math.max(0.1, Number(c.sourceEnd) || totalDur),
                  timelineStart: Math.max(0, Number(c.timelineStart) || 0),
                  speed: Math.min(4, Math.max(0.25, Number(c.speed) || speed)),
                  reversed: Boolean(c.reversed) || effect === 'reverse',
                  isFreezeFrame: Boolean(c.isFreezeFrame),
                  muted: Boolean(c.muted) || Boolean(c.audioDetached) || mute,
                  volume: Number.isFinite(Number(c.volume)) ? Number(c.volume) : volumePct,
                  fadeInSec: Math.max(0, Number(c.fadeInSec) || 0),
                  fadeOutSec: Math.max(0, Number(c.fadeOutSec) || 0),
                }))
                .filter((c) => c.sourceEnd - c.sourceStart >= 0.08);
            }
          } catch {
            extractClipSegs = [];
          }
        }

        let extractExtClips: ExtractExtAudio[] = [];
        if (options.audioClipsJson) {
          try {
            const rawAud = JSON.parse(options.audioClipsJson);
            if (Array.isArray(rawAud)) {
              extractExtClips = rawAud
                .map((a: Record<string, unknown>) => ({
                  id: String(a.id || ''),
                  kind: (a.kind === 'voiceover'
                    ? 'voiceover'
                    : a.kind === 'music'
                      ? 'music'
                      : 'original') as 'original' | 'music' | 'voiceover',
                  sourceStart: Math.max(0, Number(a.sourceStart) || 0),
                  sourceEnd: Math.max(0.1, Number(a.sourceEnd) || 10),
                  timelineStart: Math.max(0, Number(a.timelineStart) || 0),
                  playbackRate: Math.min(4, Math.max(0.25, Number(a.playbackRate) || 1)),
                  volume: Number.isFinite(Number(a.volume)) ? Number(a.volume) : 100,
                  muted: Boolean(a.muted),
                  fadeInSec: Math.max(0, Number(a.fadeInSec) || 0),
                  fadeOutSec: Math.max(0, Number(a.fadeOutSec) || 0),
                  noiseReduction: Boolean(a.noiseReduction),
                  ducking: Boolean(a.ducking),
                  blobUrl: typeof a.blobUrl === 'string' ? a.blobUrl : undefined,
                }))
                .filter((a) => a.id && a.kind !== 'original' && !a.muted && a.volume > 0);
            }
          } catch {
            extractExtClips = [];
          }
        }

        const useTimelineMix = extractClipSegs.length > 0 || extractExtClips.length > 0;
        if (useTimelineMix) {
          const extractMediaMap = new Map<string, {vfsName: string; hasAudio: boolean}>();
          extractMediaMap.set(PRIMARY_MEDIA_ID, {vfsName: inName, hasAudio: info.hasAudio});

          let secCounter = 0;
          for (const seg of extractClipSegs) {
            if (seg.mediaId === PRIMARY_MEDIA_ID || extractMediaMap.has(seg.mediaId)) continue;
            const entry = getMediaAssetBlob(seg.mediaId);
            if (!entry?.blob || entry.blob.size < 64) continue;
            const extGuess = entry.fileName.match(/\.([a-z0-9]{2,5})$/i)?.[1]?.toLowerCase() || 'mp4';
            const vfsName = `nle_ex_src_${secCounter++}.${extGuess}`;
            assertLocalFfmpegFileSize(entry.blob, entry.fileName, true);
            await ffmpeg.writeFile(vfsName, await fetchFile(entry.blob));
            tempFilesToClean.push(vfsName);
            const secInfo = await probeStreamInfo(ffmpeg, vfsName);
            extractMediaMap.set(seg.mediaId, {vfsName, hasAudio: secInfo.hasAudio});
          }

          const resolvedExt: Array<{clip: ExtractExtAudio; vfsName: string}> = [];
          if (!mute) {
            for (let i = 0; i < extractExtClips.length; i++) {
              const aClip = extractExtClips[i];
              let aBlob: Blob | null = getAudioClipBlob(aClip.id)?.blob ?? null;
              if (!aBlob && aClip.blobUrl && aClip.blobUrl.startsWith('blob:')) {
                try {
                  const res = await fetch(aClip.blobUrl);
                  if (res.ok) aBlob = await res.blob();
                } catch {
                  aBlob = null;
                }
              }
              if (!aBlob || aBlob.size < 64) continue;
              const extGuess = (aBlob.type || '').includes('mpeg')
                ? 'mp3'
                : (aBlob.type || '').includes('wav')
                  ? 'wav'
                  : (aBlob.type || '').includes('mp4')
                    ? 'm4a'
                    : 'webm';
              const vfsName = `nle_ex_aud_${i}.${extGuess}`;
              assertLocalFfmpegFileSize(aBlob, vfsName, true);
              await ffmpeg.writeFile(vfsName, await fetchFile(aBlob));
              tempFilesToClean.push(vfsName);
              resolvedExt.push({clip: aClip, vfsName});
            }
          }

          const exInputs: string[] = [];
          const exChains: string[] = [];
          const exPads: string[] = [];
          let exInputIdx = 0;

          if (!mute) {
            extractClipSegs.forEach((seg, sIdx) => {
              const meta = extractMediaMap.get(seg.mediaId);
              if (!meta?.hasAudio || seg.isFreezeFrame || seg.muted || seg.volume <= 0) return;
              const segDur = Math.max(0.08, Number((seg.sourceEnd - seg.sourceStart).toFixed(3)));
              const effVol = Math.round((volumePct / 100) * seg.volume);
              if (effVol <= 0) return;
              exInputs.push(
                ...(seg.sourceStart > 0.03 ? ['-ss', String(seg.sourceStart)] : []),
                '-t',
                String(segDur),
                '-discard:v',
                'all',
                '-i',
                meta.vfsName
              );
              const chain: string[] = [
                'asetpts=PTS-STARTPTS',
                'aformat=sample_rates=48000:channel_layouts=stereo',
                ...buildAudioChain(
                  segDur,
                  seg.reversed,
                  effVol,
                  seg.speed,
                  seg.fadeInSec,
                  seg.fadeOutSec,
                  true
                ),
              ];
              const delayMs = Math.max(0, Math.round(seg.timelineStart * 1000));
              if (delayMs > 0) chain.push(`adelay=${delayMs}|${delayMs}`);
              const pad = `axv${sIdx}`;
              exChains.push(`[${exInputIdx}:a]${chain.join(',')}[${pad}]`);
              exPads.push(`[${pad}]`);
              exInputIdx += 1;
            });

            const extractDucking = options.audioDucking === '1';
            const voWins = resolvedExt
              .filter((t) => t.clip.kind === 'voiceover')
              .map(({clip}) => {
                const dur = Math.max(
                  0.2,
                  Number(((clip.sourceEnd - clip.sourceStart) / clip.playbackRate).toFixed(3))
                );
                return {start: clip.timelineStart, end: Number((clip.timelineStart + dur).toFixed(3))};
              });
            const hasVo = voWins.length > 0;
            const voExpr = voWins
              .map((w) => `between(t,${w.start.toFixed(2)},${w.end.toFixed(2)})`)
              .join('+');

            resolvedExt.forEach(({clip, vfsName}, aIdx) => {
              exInputs.push('-i', vfsName);
              const rawDur = Math.max(0.2, Number((clip.sourceEnd - clip.sourceStart).toFixed(3)));
              const effDur = rawDur / clip.playbackRate;
              const delayMs = Math.max(0, Math.round(clip.timelineStart * 1000));
              const masterFactor = Math.max(0, volumePct / 100);
              const baseGain = Math.min(2.5, Math.max(0.02, (clip.volume / 100) * masterFactor));
              const shouldDuck = clip.kind === 'music' && (extractDucking || clip.ducking);
              const chain: string[] = [
                `atrim=start=${clip.sourceStart.toFixed(3)}:duration=${rawDur.toFixed(3)}`,
                'asetpts=PTS-STARTPTS',
                'aformat=sample_rates=48000:channel_layouts=stereo',
              ];
              if (clip.noiseReduction) chain.push('highpass=f=85,lowpass=f=11500');
              if (Math.abs(clip.playbackRate - 1) > 0.01) {
                chain.push(...buildAtempoChain(clip.playbackRate));
              }
              if (clip.fadeInSec > 0.05) {
                const dIn = Math.min(clip.fadeInSec, effDur * 0.45);
                chain.push(`afade=t=in:st=0:d=${dIn.toFixed(2)}`);
              }
              if (clip.fadeOutSec > 0.05 && effDur > clip.fadeOutSec * 1.2) {
                const dOut = Math.min(clip.fadeOutSec, effDur * 0.45);
                chain.push(`afade=t=out:st=${Math.max(0, effDur - dOut).toFixed(2)}:d=${dOut.toFixed(2)}`);
              }
              if (delayMs > 0) chain.push(`adelay=${delayMs}|${delayMs}`);
              if (shouldDuck && hasVo && voExpr) {
                chain.push(
                  `volume='if(${voExpr},${(baseGain * 0.38).toFixed(3)},${baseGain.toFixed(3)})':eval=frame`
                );
              } else {
                chain.push(`volume=${baseGain.toFixed(3)}`);
              }
              const pad = `axe${aIdx}`;
              exChains.push(`[${exInputIdx}:a]${chain.join(',')}[${pad}]`);
              exPads.push(`[${pad}]`);
              exInputIdx += 1;
            });
          }

          if (exPads.length === 0) {
            throw new Error('Bu videoda çıkarılacak ses kanalı bulunamadı.');
          }

          const masterDsp = buildMasterDspFilters();
          if (!masterDsp.some((f) => f.startsWith('alimiter'))) {
            masterDsp.push('alimiter=limit=0.95');
          }
          const dspSuffix = masterDsp.join(',');
          if (exPads.length === 1) {
            exChains.push(`${exPads[0]}${dspSuffix}[amixout]`);
          } else {
            exChains.push(
              `${exPads.join('')}amix=inputs=${exPads.length}:duration=longest:dropout_transition=0:normalize=0,${dspSuffix}[amixout]`
            );
          }

          onProgress(0.3, outAudio);
          const rc = await execFfmpegWithWatchdog(ffmpeg, [
            ...exInputs,
            '-filter_complex',
            exChains.join(';'),
            '-map',
            '[amixout]',
            '-vn',
            '-c:a',
            'libmp3lame',
            '-b:a',
            audioBitrate,
            '-y',
            outAudio,
          ]);
          if (signal?.aborted) throw new Error('Cancelled');
          if (rc !== 0) throw new Error('Ses ayıklanamadı.');
          const data = await ffmpeg.readFile(outAudio);
          const uint8 = data instanceof Uint8Array ? new Uint8Array(data) : new Uint8Array();
          return [{name: outAudio, blob: new Blob([uint8], {type: 'audio/mpeg'})}];
        }

        if (!info.hasAudio) {
          throw new Error('Bu videoda çıkarılacak ses kanalı bulunamadı.');
        }
        const seekArgs = [
          ...(hasTrimStart ? ['-ss', String(startSec)] : []),
          ...(hasTrimEnd && trimDur > 0 ? ['-t', String(trimDur)] : []),
          '-discard:v',
          'all',
          '-i',
          inName,
        ];
        const af = buildAudioChain(
          trimDur || totalDur,
          effect === 'reverse',
          undefined,
          undefined,
          audioFadeInSec,
          audioFadeOutSec
        );
        onProgress(0.3, outAudio);
        const rc = await execFfmpegWithWatchdog(ffmpeg, [
          ...seekArgs,
          '-vn',
          ...(af.length > 0 ? ['-af', af.join(',')] : []),
          '-c:a',
          'libmp3lame',
          '-b:a',
          audioBitrate,
          '-y',
          outAudio,
        ]);
        if (signal?.aborted) throw new Error('Cancelled');
        if (rc !== 0) throw new Error('Ses ayıklanamadı.');
        const data = await ffmpeg.readFile(outAudio);
        const uint8 = data instanceof Uint8Array ? new Uint8Array(data) : new Uint8Array();
        return [{name: outAudio, blob: new Blob([uint8], {type: 'audio/mpeg'})}];
      }

      // Action 3: Export 2 physical split files (optional direct split export)
      if (action === 'split') {
        const splitSec = Number(options.splitSec) || (trimDur > 0 ? startSec + trimDur / 2 : 5);
        const d1 = Math.max(0.2, Number((splitSec - startSec).toFixed(3)));
        const d2 = endSec > splitSec + 0.15 ? Number((endSec - splitSec).toFixed(3)) : 0;
        const p1 = `${first.baseName}-part1.mp4`;
        const p2 = `${first.baseName}-part2.mp4`;
        tempFilesToClean.push(p1, p2);

        const keepAudio = info.hasAudio && !mute && volumePct > 0;
        const {complex: c1, outPad: p1Pad} = buildVideoComplexGraph(d1, 'normal', false);
        const af1 = keepAudio ? buildAudioChain(d1, false) : [];
        const g1 = attachAudioComplex(c1, af1, keepAudio);

        onProgress(0.25, p1);
        const rc1 = await execFfmpegWithWatchdog(ffmpeg, [
          ...(hasTrimStart ? ['-ss', String(startSec)] : []),
          '-t',
          String(d1),
          '-i',
          inName,
          ...extraInputs,
          '-filter_complex',
          g1.fullComplex,
          '-map',
          `[${p1Pad}]`,
          ...g1.audioMapArgs,
          ...(keepAudio ? ['-c:a', 'aac', '-b:a', audioBitrate] : []),
          '-pix_fmt',
          'yuv420p',
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-crf',
          crf,
          '-movflags',
          '+faststart',
          '-y',
          p1,
        ]);
        if (signal?.aborted) throw new Error('Cancelled');
        if (rc1 !== 0) throw new Error('İlk video parçası kesilemedi.');

        const remDur = d2 > 0 ? d2 : Math.max(1, totalDur - splitSec);
        const {complex: c2, outPad: p2Pad} = buildVideoComplexGraph(remDur, 'normal', false);
        const af2 = keepAudio ? buildAudioChain(remDur, false) : [];
        const g2 = attachAudioComplex(c2, af2, keepAudio);

        onProgress(0.62, p2);
        const rc2 = await execFfmpegWithWatchdog(ffmpeg, [
          '-ss',
          String(splitSec),
          ...(hasTrimEnd && d2 > 0 ? ['-t', String(d2)] : []),
          '-i',
          inName,
          ...extraInputs,
          '-filter_complex',
          g2.fullComplex,
          '-map',
          `[${p2Pad}]`,
          ...g2.audioMapArgs,
          ...(keepAudio ? ['-c:a', 'aac', '-b:a', audioBitrate] : []),
          '-pix_fmt',
          'yuv420p',
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-crf',
          crf,
          '-movflags',
          '+faststart',
          '-y',
          p2,
        ]);
        if (signal?.aborted) throw new Error('Cancelled');
        if (rc2 !== 0) throw new Error('İkinci video parçası kesilemedi.');

        const b1 = await ffmpeg.readFile(p1);
        const b2 = await ffmpeg.readFile(p2);
        return [
          {
            name: p1,
            blob: new Blob([b1 instanceof Uint8Array ? new Uint8Array(b1) : new Uint8Array()], {
              type: 'video/mp4',
            }),
          },
          {
            name: p2,
            blob: new Blob([b2 instanceof Uint8Array ? new Uint8Array(b2) : new Uint8Array()], {
              type: 'video/mp4',
            }),
          },
        ];
      }

      // Action 4: Combined Pro Video Studio Export (Supports Multi-Clip Timeline via clipsJson!)
      const outFmt = ['mp4', 'mov', 'webm', 'mkv', 'gif'].includes(targetFmt) ? targetFmt : 'mp4';
      const outFile = `${first.baseName}-edited.${outFmt}`;
      tempFilesToClean.push(outFile);

      const isGif = outFmt === 'gif';
      const isReverse = effect === 'reverse';
      const isBoomerang = effect === 'boomerang';
      const isLoop = effect === 'loop' && !isGif;

      interface ParsedSeg {
        mediaId: string;
        trackIndex: number;
        audioTrackRow: number;
        layerMode: 'video' | 'pip';
        fullFrameOverlay?: boolean;
        isFreezeFrame: boolean;
        pipRect?: {x: number; y: number; w: number; h: number};
        opacity: number;
        sourceStart: number;
        sourceEnd: number;
        timelineStart: number;
        speed: number;
        speedRamp: VideoSpeedRampPreset;
        reversed: boolean;
        muted: boolean;
        volume: number;
        fadeInSec: number;
        fadeOutSec: number;
        transitionIn: string;
        transitionDurationSec: number;
        animIn?: string;
        animInDurationSec?: number;
        animOut?: string;
        animOutDurationSec?: number;
        animCombo?: string;
        animComboIntensity?: number;
        keyframes: ParsedClipKeyframe[];
        // [Roadmap Stage 2 #1-#7] Per-clip overrides & adjustment layer metadata
        colorGrading?: Partial<ColorGradingSettings>;
        colorFilter?: string;
        cropBox?: {x: number; y: number; w: number; h: number};
        rotateDeg?: number;
        flipH?: boolean;
        flipV?: boolean;
        vfx?: Partial<VisualEffectsSettings>;
        blendMode?: ClipBlendMode;
        mask?: ClipMaskSettings;
        preservePitch?: boolean;
        customCubeLutText?: string;
        isAdjustmentLayer?: boolean;
        audioOffsetSec?: number;
        audioPan?: number;
        audioVolumeKeyframes?: AudioVolumeKeyframe[];
      }

      interface ParsedExternalAudio {
        id: string;
        kind: 'original' | 'music' | 'voiceover';
        sourceStart: number;
        sourceEnd: number;
        timelineStart: number;
        playbackRate: number;
        volume: number;
        muted: boolean;
        fadeInSec: number;
        fadeOutSec: number;
        noiseReduction: boolean;
        ducking: boolean;
        blobUrl?: string;
        pan?: number;
        preservePitch?: boolean;
        volumeKeyframes?: AudioVolumeKeyframe[];
      }

      let multiSegments: ParsedSeg[] = [];
      let v2OverlaySegments: ParsedSeg[] = [];
      let adjustmentLayerSegments: ParsedSeg[] = [];
      let primaryClipMeta: ParsedSeg | null = null;
      if (options.clipsJson) {
        try {
          const rawArr = JSON.parse(options.clipsJson);
          if (Array.isArray(rawArr) && rawArr.length > 0) {
            const parsedAll: ParsedSeg[] = rawArr
              .map((c: Record<string, unknown>) => {
                const rawPip = c.pipRect as Record<string, unknown> | undefined;
                const rawKfs = Array.isArray(c.keyframes) ? c.keyframes : [];
                const keyframes: ParsedClipKeyframe[] = rawKfs
                  .map((k: Record<string, unknown>) => {
                    const rawOp = Number(k?.opacity ?? 100);
                    // Normalize legacy 0..1 keyframe opacities cleanly into 0..100
                    const normOp = rawOp > 0 && rawOp <= 1.05 ? rawOp * 100 : rawOp;
                    return {
                      timeOffsetSec: Math.max(0, Number(k?.timeOffsetSec) || 0),
                      // [Roadmap Stage 2 #2] Allow zoom-out down to 0.5x; [S1-32] allow opacity down to 0%
                      zoom: Math.min(3, Math.max(0.5, Number(k?.zoom) || 1)),
                      opacity: Math.min(100, Math.max(0, Number.isFinite(normOp) ? normOp : 100)),
                      posX: Math.min(100, Math.max(-100, Number(k?.posX) || 0)),
                      posY: Math.min(100, Math.max(-100, Number(k?.posY) || 0)),
                      rotation: Math.min(180, Math.max(-180, Number(k?.rotation) || 0)),
                      easing: typeof k?.easing === 'string' ? k.easing : undefined,
                    };
                  })
                  .sort((a, b) => a.timeOffsetSec - b.timeOffsetSec);
                const parsedTrackIdx = Math.max(0, Math.min(4, Math.floor(Number(c.trackIndex) || 0)));
                const parsedAudioRow =
                  typeof c.audioTrackRow === 'number' && Number.isFinite(c.audioTrackRow)
                    ? Math.max(0, Math.min(5, Math.floor(c.audioTrackRow)))
                    : parsedTrackIdx;
                const parsedLayerMode: 'video' | 'pip' =
                  parsedTrackIdx >= 1 && c.layerMode === 'pip' ? 'pip' : 'video';
                const rawBlend = typeof c.blendMode === 'string' ? c.blendMode : 'normal';
                const blendMode: ClipBlendMode = ['normal', 'screen', 'multiply', 'overlay', 'add'].includes(rawBlend)
                  ? (rawBlend as ClipBlendMode)
                  : 'normal';
                const rawMask =
                  c.mask && typeof c.mask === 'object' ? (c.mask as ClipMaskSettings) : undefined;
                const rawCrop =
                  c.cropBox && typeof c.cropBox === 'object'
                    ? (c.cropBox as {x: number; y: number; w: number; h: number})
                    : undefined;
                const rawVolKfs = Array.isArray(c.audioVolumeKeyframes)
                  ? (c.audioVolumeKeyframes as AudioVolumeKeyframe[])
                  : undefined;
                return {
                  mediaId:
                    typeof c.mediaId === 'string' && c.mediaId.trim()
                      ? c.mediaId
                      : PRIMARY_MEDIA_ID,
                  trackIndex: parsedTrackIdx,
                  audioTrackRow: parsedAudioRow,
                  layerMode: parsedLayerMode,
                  isFreezeFrame: Boolean(c.isFreezeFrame),
                  pipRect: rawPip
                    ? {
                        x: Math.max(0, Math.min(0.9, Number(rawPip.x) || 0.62)),
                        y: Math.max(0, Math.min(0.9, Number(rawPip.y) || 0.06)),
                        w: Math.max(0.12, Math.min(1, Number(rawPip.w) || 0.34)),
                        h: Math.max(0.12, Math.min(1, Number(rawPip.h) || 0.34)),
                      }
                    : undefined,
                  opacity: Number.isFinite(Number(c.opacity))
                    ? Math.min(100, Math.max(5, Number(c.opacity)))
                    : 100,
                  sourceStart: Math.max(0, Number(c.sourceStart) || 0),
                  sourceEnd: Math.max(0.1, Number(c.sourceEnd) || totalDur),
                  timelineStart: Math.max(0, Number(c.timelineStart) || 0),
                  speed: Math.min(4, Math.max(0.25, Number(c.speed) || speed)),
                  speedRamp: parseSpeedRamp(c.speedRamp),
                  reversed: Boolean(c.reversed) || isReverse,
                  muted: Boolean(c.muted) || Boolean(c.audioDetached) || mute,
                  volume: Number.isFinite(Number(c.volume)) ? Number(c.volume) : volumePct,
                  fadeInSec: Math.max(0, Number(c.fadeInSec) || 0),
                  fadeOutSec: Math.max(0, Number(c.fadeOutSec) || 0),
                  transitionIn: String(c.transitionIn || 'none'),
                  transitionDurationSec: Math.max(0, Number(c.transitionDurationSec) || 0.4),
                  animIn: typeof c.animIn === 'string' ? c.animIn : 'none',
                  animInDurationSec: Number.isFinite(Number(c.animInDurationSec))
                    ? Number(c.animInDurationSec)
                    : 0.6,
                  animOut: typeof c.animOut === 'string' ? c.animOut : 'none',
                  animOutDurationSec: Number.isFinite(Number(c.animOutDurationSec))
                    ? Number(c.animOutDurationSec)
                    : 0.6,
                  animCombo: typeof c.animCombo === 'string' ? c.animCombo : 'none',
                  animComboIntensity: Number.isFinite(Number(c.animComboIntensity))
                    ? Number(c.animComboIntensity)
                    : 75,
                  keyframes,
                  colorGrading:
                    c.colorGrading && typeof c.colorGrading === 'object'
                      ? (c.colorGrading as Partial<ColorGradingSettings>)
                      : undefined,
                  colorFilter:
                    typeof c.colorFilter === 'string' && c.colorFilter !== 'orig'
                      ? c.colorFilter
                      : undefined,
                  cropBox: rawCrop,
                  rotateDeg:
                    typeof c.rotateDeg === 'number' && Number.isFinite(c.rotateDeg)
                      ? c.rotateDeg
                      : undefined,
                  flipH: typeof c.flipH === 'boolean' ? c.flipH : undefined,
                  flipV: typeof c.flipV === 'boolean' ? c.flipV : undefined,
                  vfx:
                    c.vfx && typeof c.vfx === 'object'
                      ? (c.vfx as Partial<VisualEffectsSettings>)
                      : undefined,
                  blendMode,
                  mask: rawMask,
                  preservePitch: typeof c.preservePitch === 'boolean' ? c.preservePitch : true,
                  customCubeLutText:
                    typeof c.customCubeLutText === 'string' && c.customCubeLutText.trim().length >= 24
                      ? c.customCubeLutText.trim()
                      : undefined,
                  isAdjustmentLayer: Boolean(c.isAdjustmentLayer),
                  audioOffsetSec:
                    typeof c.audioOffsetSec === 'number' && Number.isFinite(c.audioOffsetSec)
                      ? Math.max(-5, Math.min(5, c.audioOffsetSec))
                      : 0,
                  audioPan:
                    typeof c.audioPan === 'number' && Number.isFinite(c.audioPan)
                      ? Math.max(-1, Math.min(1, c.audioPan))
                      : 0,
                  audioVolumeKeyframes: rawVolKfs,
                };
              })
              .filter((c) => c.sourceEnd - c.sourceStart >= 0.08);

            const allowVideoLayerOverlap = options.allowVideoLayerOverlap === '1';
            const expExportOverlapNormalVideo = options.expExportOverlapNormalVideo !== '0';

            adjustmentLayerSegments = parsedAll.filter((c) => Boolean(c.isAdjustmentLayer));
            const visualClipsOnly = parsedAll.filter((c) => !c.isAdjustmentLayer);
            const explicitPipSegs = visualClipsOnly.filter((c) => c.trackIndex >= 1 && c.layerMode === 'pip');
            const normalSegs = visualClipsOnly.filter((c) => !(c.trackIndex >= 1 && c.layerMode === 'pip'));

            let mainSegs: ParsedSeg[] = [];
            const overlapNormalOverlaySegs: ParsedSeg[] = [];

            if (expExportOverlapNormalVideo && (allowVideoLayerOverlap || normalSegs.some((c) => c.trackIndex >= 1))) {
              // Place V1 clips on the base timeline first, then place non-overlapping V2–V5 normal clips on base
              // and route time-overlapping upper-track normal clips to full-frame overlay pass (higher track wins on top)
              const byTrackThenTime = [...normalSegs].sort(
                (a, b) => a.trackIndex - b.trackIndex || a.timelineStart - b.timelineStart
              );
              const segSpan = (s: ParsedSeg) => {
                const dur = Math.max(0.08, s.sourceEnd - s.sourceStart);
                const effSpd =
                  s.speedRamp !== 'none'
                    ? getSpeedRampProfile(s.speedRamp, s.speed).avgSpeed
                    : s.speed;
                const tDur = s.isFreezeFrame ? dur : dur / effSpd;
                return {start: s.timelineStart, end: s.timelineStart + tDur};
              };
              for (const seg of byTrackThenTime) {
                if (seg.trackIndex === 0) {
                  mainSegs.push(seg);
                  continue;
                }
                const span = segSpan(seg);
                const overlapsBase = mainSegs.some((base) => {
                  const bSpan = segSpan(base);
                  return Math.min(span.end, bSpan.end) - Math.max(span.start, bSpan.start) > 0.04;
                });
                if (overlapsBase) {
                  overlapNormalOverlaySegs.push({...seg, fullFrameOverlay: true});
                } else {
                  mainSegs.push(seg);
                }
              }
              mainSegs.sort((a, b) => a.timelineStart - b.timelineStart || b.trackIndex - a.trackIndex);
            } else {
              // Legacy sequential timeline behavior when expExportOverlapNormalVideo is disabled
              mainSegs = normalSegs.sort(
                (a, b) => a.timelineStart - b.timelineStart || b.trackIndex - a.trackIndex
              );
            }

            v2OverlaySegments = [...overlapNormalOverlaySegs, ...explicitPipSegs].sort(
              (a, b) => a.trackIndex - b.trackIndex || a.timelineStart - b.timelineStart
            );
            primaryClipMeta = mainSegs[0] ?? null;

            const hasSecondarySource = mainSegs.some((c) => c.mediaId !== PRIMARY_MEDIA_ID);
            const hasFreeze = mainSegs.some((c) => c.isFreezeFrame);
            if (
              mainSegs.length > 1 ||
              hasSecondarySource ||
              hasFreeze ||
              v2OverlaySegments.length > 0 ||
              (mainSegs.length === 1 && mainSegs[0].timelineStart > 0.05)
            ) {
              multiSegments = mainSegs;
            }
          }
        } catch {
          multiSegments = [];
          v2OverlaySegments = [];
        }
      }

      const audioDuckingEnabled = options.audioDucking === '1';
      let externalAudioClips: ParsedExternalAudio[] = [];
      if (options.audioClipsJson && !isGif) {
        try {
          const rawAudio = JSON.parse(options.audioClipsJson);
          if (Array.isArray(rawAudio)) {
            externalAudioClips = rawAudio
              .map((a: Record<string, unknown>) => ({
                id: String(a.id || ''),
                kind: (a.kind === 'voiceover' ? 'voiceover' : a.kind === 'music' ? 'music' : 'original') as
                  | 'original'
                  | 'music'
                  | 'voiceover',
                sourceStart: Math.max(0, Number(a.sourceStart) || 0),
                sourceEnd: Math.max(0.1, Number(a.sourceEnd) || 10),
                timelineStart: Math.max(0, Number(a.timelineStart) || 0),
                playbackRate: Math.min(4, Math.max(0.25, Number(a.playbackRate) || 1)),
                volume: Number.isFinite(Number(a.volume)) ? Number(a.volume) : 100,
                muted: Boolean(a.muted),
                fadeInSec: Math.max(0, Number(a.fadeInSec) || 0),
                fadeOutSec: Math.max(0, Number(a.fadeOutSec) || 0),
                noiseReduction: Boolean(a.noiseReduction),
                ducking: Boolean(a.ducking),
                blobUrl: typeof a.blobUrl === 'string' ? a.blobUrl : undefined,
                pan: typeof a.pan === 'number' && Number.isFinite(a.pan) ? Math.max(-1, Math.min(1, a.pan)) : 0,
                preservePitch: typeof a.preservePitch === 'boolean' ? a.preservePitch : true,
                volumeKeyframes: Array.isArray(a.volumeKeyframes)
                  ? (a.volumeKeyframes as AudioVolumeKeyframe[])
                  : undefined,
              }))
              .filter((a) => a.id && a.kind !== 'original' && !a.muted && a.volume > 0);
          }
        } catch {
          externalAudioClips = [];
        }
      }

      const studioLogTail = studioStageLogs;
      const failStudioStage = (stage: string, fallbackMsg: string, rc?: number): never => {
        const meta = ffmpeg.getLastExecError?.();
        const combinedLogs =
          meta?.logTail && meta.logTail.length > 0 ? [...studioLogTail, ...meta.logTail] : studioLogTail;
        const effectiveRc = typeof rc === 'number' ? rc : meta?.rc;
        const msg = describeFfmpegFailure(combinedLogs, fallbackMsg, effectiveRc);
        const code = classifyFfmpegFailureCode(combinedLogs, msg, effectiveRc);
        const engine: 'native' | 'wasm' = useNativeStudio ? 'native' : 'wasm';
        recordAdminError({
          level: 'error',
          source: 'video_studio',
          code,
          engine,
          stage,
          rc: effectiveRc,
          message: msg,
          command: meta?.command || lastStudioCommand || undefined,
          logTail: combinedLogs.slice(-24),
        });
        throw new FfmpegCodedError(msg, {
          code,
          rc: effectiveRc,
          engine,
          stage,
          command: meta?.command || lastStudioCommand || undefined,
          logTail: combinedLogs.slice(-24),
          recordedInAdminLog: true,
        });
      };
      let studioMaxRatio = 0.03;
      let passStartRatio = 0.03;
      let passEndRatio = 0.075;
      let passStageLabel = ffMsg('Medya katmanları hazırlanıyor…', 'Preparing media layers…');
      let passExpectedDurSec = Math.max(0.5, trimDur > 0 ? trimDur : totalDur || 10);
      let passActive = false;
      let liveSizeBadge = '';
      let liveProcessSpeed = '';
      let lastLogProgressEmitAt = 0;

      const formatStudioStepText = (label: string): string =>
        liveSizeBadge ? `${label} · ${liveSizeBadge}` : label;

      const emitStudioProgress = (ratio: number, label = passStageLabel, force = false) => {
        const safe = Number.isFinite(ratio) ? Math.min(0.99, Math.max(0.01, ratio)) : studioMaxRatio;
        if (safe > studioMaxRatio) {
          studioMaxRatio = safe;
        } else if (!force && safe < studioMaxRatio) {
          return;
        }
        onProgress(
          studioMaxRatio,
          formatStudioStepText(label),
          liveProcessSpeed ? {processSpeedText: liveProcessSpeed} : undefined
        );
      };

      const beginStudioPass = (
        startRatio: number,
        endRatio: number,
        label: string,
        expectedDurSec?: number
      ) => {
        passActive = true;
        passStartRatio = Math.max(studioMaxRatio, Math.min(0.97, startRatio));
        passEndRatio = Math.max(passStartRatio + 0.01, Math.min(0.99, endRatio));
        passStageLabel = label;
        if (expectedDurSec && Number.isFinite(expectedDurSec) && expectedDurSec > 0.1) {
          passExpectedDurSec = expectedDurSec;
        }
        emitStudioProgress(passStartRatio, label, true);
      };

      const studioLogHandler = ({message}: {message: string}) => {
        if (!message) return;
        studioLogTail.push(message);
        if (studioLogTail.length > 60) studioLogTail.shift();
        if (!passActive) return;

        // Extract live FFmpeg size=, speed=, fps=, and time= telemetry for honest progress & output metrics
        let telemetryUpdated = false;
        const speedM = message.match(/\bspeed=\s*([0-9]+(?:\.[0-9]+)?)\s*x\b/i);
        if (speedM) {
          const spdVal = Number(speedM[1]);
          if (Number.isFinite(spdVal) && spdVal > 0 && spdVal < 999) {
            liveProcessSpeed = `${spdVal >= 10 ? spdVal.toFixed(1) : spdVal.toFixed(2)}×`;
            telemetryUpdated = true;
          }
        } else {
          const fpsM = message.match(/\bfps=\s*([0-9]+(?:\.[0-9]+)?)\b/i);
          if (fpsM && !liveProcessSpeed.endsWith('×')) {
            const fpsVal = Number(fpsM[1]);
            if (Number.isFinite(fpsVal) && fpsVal >= 1) {
              liveProcessSpeed = `${Math.round(fpsVal)} fps`;
              telemetryUpdated = true;
            }
          }
        }
        const sizeM = message.match(/\bsize=\s*([0-9]+)\s*(kB|KiB|MB|MiB|B)\b/i);
        if (sizeM) {
          const val = Number(sizeM[1]);
          const unit = sizeM[2].toLowerCase();
          if (Number.isFinite(val) && val > 0) {
            if (unit === 'kb' || unit === 'kib') {
              liveSizeBadge = val >= 1024 ? `${(val / 1024).toFixed(1)} MB` : `${Math.round(val)} KB`;
            } else if (unit === 'mb' || unit === 'mib') {
              liveSizeBadge = `${val.toFixed(1)} MB`;
            } else {
              liveSizeBadge = `${Math.round(val)} B`;
            }
            telemetryUpdated = true;
          }
        }
        const timeM = message.match(/\btime=\s*(\d{2}:\d{2}:\d{2}(?:\.\d+)?)\b/);
        const now = Date.now();
        if (timeM && passExpectedDurSec > 0.1 && now - lastLogProgressEmitAt >= 260) {
          const sec = parseTimestampToSeconds(timeM[1]);
          if (sec > 0) {
            const p = Math.min(0.98, Math.max(0, sec / passExpectedDurSec));
            const mapped = passStartRatio + p * (passEndRatio - passStartRatio);
            lastLogProgressEmitAt = now;
            emitStudioProgress(mapped, passStageLabel, telemetryUpdated);
            return;
          }
        }
        if (telemetryUpdated && now - lastLogProgressEmitAt >= 450) {
          lastLogProgressEmitAt = now;
          emitStudioProgress(studioMaxRatio, passStageLabel, true);
        }
      };
      const progressHandler = ({progress}: {progress: number}) => {
        if (!passActive || !Number.isFinite(progress)) return;
        // Guard against WASM/Native FFmpeg EOF spikes (>1.2) that caused 21% -> 95% -> 16% jumps
        if (progress < 0 || progress > 1.2) return;
        const clamped = Math.min(1, Math.max(0, progress));
        const mapped = passStartRatio + clamped * (passEndRatio - passStartRatio);
        emitStudioProgress(mapped);
      };
      ffmpeg.on('log', studioLogHandler);
      ffmpeg.on('progress', progressHandler);

      try {
        emitStudioProgress(0.05, ffMsg('Medya katmanları hazırlanıyor…', 'Preparing media layers…'), true);
        const hasV2Overlays = v2OverlaySegments.length > 0;
        let renderedHasAudio =
          info.hasAudio && !mute && !muteOriginalAudio && volumePct > 0 && !isGif && !isBoomerang;

        // Resolve & write any additional multi-source video Blobs into FFmpeg VFS once
        const mediaVfsMap = new Map<string, {vfsName: string; hasAudio: boolean}>();
        mediaVfsMap.set(PRIMARY_MEDIA_ID, {vfsName: inName, hasAudio: info.hasAudio});

        const neededSecondaryIds = new Set<string>();
        for (const s of [...multiSegments, ...v2OverlaySegments]) {
          if (s.mediaId && s.mediaId !== PRIMARY_MEDIA_ID) neededSecondaryIds.add(s.mediaId);
        }
        let secMediaCounter = 0;
        for (const mid of neededSecondaryIds) {
          const entry = getMediaAssetBlob(mid);
          if (!entry?.blob || entry.blob.size < 64) continue;
          const extGuess = entry.fileName.match(/\.([a-z0-9]{2,5})$/i)?.[1]?.toLowerCase() || 'mp4';
          const vfsName = `nle_src_${secMediaCounter++}.${extGuess}`;
          if (!useNativeStudio) {
            assertLocalFfmpegFileSize(entry.blob, entry.fileName, true);
            await ffmpeg.writeFile(vfsName, await fetchFile(entry.blob));
          } else if (ffmpeg.writeBlobDirect) {
            await ffmpeg.writeBlobDirect(vfsName, entry.blob);
          }
          tempFilesToClean.push(vfsName);
          const secInfo = await probeStreamInfo(ffmpeg, vfsName);
          mediaVfsMap.set(mid, {vfsName, hasAudio: secInfo.hasAudio});
        }

        // Write any per-clip custom 3D .cube LUT files into VFS once
        const clipLutVfsMap = new Map<ParsedSeg, string>();
        let clipLutSeq = 0;
        for (const seg of [...multiSegments, ...v2OverlaySegments, ...adjustmentLayerSegments]) {
          if (seg.customCubeLutText) {
            const lutName = `nle_clip_lut_${clipLutSeq++}.cube`;
            await ffmpeg.writeFile(lutName, new TextEncoder().encode(seg.customCubeLutText));
            tempFilesToClean.push(lutName);
            clipLutVfsMap.set(seg, lutName);
          }
        }
        if (primaryClipMeta?.customCubeLutText && !clipLutVfsMap.has(primaryClipMeta)) {
          const lutName = `nle_clip_lut_${clipLutSeq++}.cube`;
          await ffmpeg.writeFile(lutName, new TextEncoder().encode(primaryClipMeta.customCubeLutText));
          tempFilesToClean.push(lutName);
          clipLutVfsMap.set(primaryClipMeta, lutName);
        }
        emitStudioProgress(0.072, ffMsg('Katmanlar hazırlandı…', 'Layers prepared…'), true);

        const mapXfadeTransition = (t: string): string | null => {
          switch (t) {
            case 'fade':
              return 'fade';
            case 'dissolve':
              return 'dissolve';
            case 'slide':
              return 'slideleft';
            case 'wipe':
              return 'wipeleft';
            case 'zoom':
              return 'zoomin';
            case 'blur':
              return 'hblur';
            default:
              return null;
          }
        };

        // Track timeline shortening caused by cross-clip xfade overlaps so overlays & external audio stay in exact sync
        const xfadeShifts: Array<{origTimelineSec: number; deltaSec: number}> = [];
        const mapTimelineSecToExportSec = (origSec: number): number => {
          let shift = 0;
          for (const item of xfadeShifts) {
            if (origSec >= item.origTimelineSec - 0.005) {
              shift += item.deltaSec;
            }
          }
          return Math.max(0, Number((origSec - shift).toFixed(3)));
        };
        const willMixExternalAudio = !isGif && externalAudioClips.length > 0 && !mute;
        const faststartArgs =
          outFmt === 'mp4' || outFmt === 'mov' ? ['-movflags', '+faststart'] : [];
        let exportQualityNotice: string | undefined;

        // Single-Pass Graph Fusion: fuse timeline FX + mask/text/watermark into single_main_encode to eliminate multi-pass re-encodes
        const canFuseSinglePass =
          multiSegments.length === 0 &&
          !isLoop &&
          !isBoomerang &&
          !isGif &&
          outFmt !== 'webm' &&
          preferredCodec !== 'h265' &&
          v2OverlaySegments.length === 0 &&
          adjustmentLayerSegments.length === 0 &&
          parsedShapeClips.length === 0 &&
          shapeOverlayPngs.length === 0 &&
          !hasOverlayPng &&
          (!inOutEnabled || inOutEndSec <= inOutStartSec + 0.15) &&
          (hasMaskPng ? 1 : 0) + (hasWatermarkPng ? 1 : 0) + timedTextOverlays.length <= 24;

        // Track whether later video passes will re-encode currentFile so earlier passes use near-lossless CRF 14
        const hasDownstreamVideoPass =
          !canFuseSinglePass &&
          ((!isGif && v2OverlaySegments.length > 0) ||
            adjustmentLayerSegments.length > 0 ||
            parsedShapeClips.length > 0 ||
            shapeOverlayPngs.length > 0 ||
            hasTimelineFxClips ||
            hasMaskPng ||
            timedTextOverlays.length > 0 ||
            hasWatermarkPng ||
            (!isGif && outFmt !== 'webm' && preferredCodec === 'h265'));

        // Precompute contiguous pass ranges [0.08..0.94] across active stages so passes never jump over skipped ones
        const activeDownstreamPasses: string[] = [];
        if (!isGif && v2OverlaySegments.length > 0) activeDownstreamPasses.push('pip');
        if (!isGif && adjustmentLayerSegments.length > 0) activeDownstreamPasses.push('adj');
        if (!isGif && (parsedShapeClips.length > 0 || shapeOverlayPngs.length > 0)) {
          activeDownstreamPasses.push('shape');
        }
        if (!canFuseSinglePass && hasTimelineFxClips) activeDownstreamPasses.push('fx');
        if (!canFuseSinglePass && (hasMaskPng || timedTextOverlays.length > 0 || hasWatermarkPng)) {
          activeDownstreamPasses.push('text');
        }
        if (willMixExternalAudio) activeDownstreamPasses.push('audio');
        if (inOutEnabled && inOutEndSec > inOutStartSec + 0.15) activeDownstreamPasses.push('inout');
        if (!isGif && outFmt !== 'webm' && preferredCodec === 'h265') activeDownstreamPasses.push('hevc');

        const appendMaskTextWatermarkChain = (opts: {
          basePad: string;
          startInputIdx: number;
          inputsOut: string[];
          chainsOut: string[];
          applyMask: boolean;
          applyWatermark: boolean;
          batch: ParsedTimedTextOverlay[];
          tag: string;
          animFps: number;
        }): string => {
          let curVidPad = opts.basePad;
          let nextInputIdx = opts.startInputIdx;
          if (opts.applyMask) {
            opts.inputsOut.push('-i', 'mask.png');
            opts.chainsOut.push(`[${nextInputIdx}:v]scale=${outW}:${outH},format=rgba[vmask_${opts.tag}]`);
            opts.chainsOut.push(`[${curVidPad}][vmask_${opts.tag}]overlay=0:0[vmasked_${opts.tag}]`);
            curVidPad = `vmasked_${opts.tag}`;
            nextInputIdx++;
          }

          opts.batch.forEach((item, idxInBatch) => {
            const adjStart = mapTimelineSecToExportSec(item.startSec);
            const adjEnd = Math.max(adjStart + 0.016, mapTimelineSecToExportSec(item.endSec));
            const itemDur = Math.max(0.016, adjEnd - adjStart);
            const scaledPad = `vt_${opts.tag}_${idxInBatch}`;
            const outPadLabel = `vto_${opts.tag}_${idxInBatch}`;
            const anim = item.animation || 'none';
            const outAnim = item.animOut || 'none';
            const loopAnim = item.loopAnimation || 'none';
            const spd = item.loopSpeed ?? 1;
            const stStr = adjStart.toFixed(3);
            const endStr = adjEnd.toFixed(3);
            const localT = `(t-${stStr})`;

            const hasCropBox =
              item.cropW && item.cropH && item.canvasW && item.canvasH && item.canvasW > 0 && item.canvasH > 0;
            const ovW = hasCropBox
              ? Math.max(2, makeEven(Math.round((item.cropW! / item.canvasW!) * outW)))
              : outW;
            const ovH = hasCropBox
              ? Math.max(2, makeEven(Math.round((item.cropH! / item.canvasH!) * outH)))
              : outH;
            const baseX = hasCropBox ? Math.round((item.cropX! / item.canvasW!) * outW) : 0;
            const baseY = hasCropBox ? Math.round((item.cropY! / item.canvasH!) * outH) : 0;

            const wantsFadeLoop = (anim === 'fade' || outAnim === 'fade') && itemDur >= 0.25;
            if (wantsFadeLoop) {
              const fadeInD = anim === 'fade' ? Math.min(0.45, Math.max(0.14, itemDur * 0.28)) : 0;
              const fadeOutD =
                outAnim === 'fade'
                  ? Math.min(0.38, Math.max(0.14, itemDur * 0.25))
                  : anim === 'fade'
                    ? Math.min(0.28, Math.max(0.1, itemDur * 0.2))
                    : 0;
              const fadeOutSt = Math.max(fadeInD, itemDur - fadeOutD);
              opts.inputsOut.push(
                '-framerate',
                String(opts.animFps),
                '-loop',
                '1',
                '-t',
                itemDur.toFixed(3),
                '-i',
                item.vfsName
              );
              const inIdx = nextInputIdx++;
              const fadeFilters: string[] = [`scale=${ovW}:${ovH}`, 'format=rgba'];
              if (fadeInD > 0) {
                fadeFilters.push(`fade=t=in:st=0:d=${fadeInD.toFixed(3)}:alpha=1`);
              }
              if (fadeOutD > 0) {
                fadeFilters.push(`fade=t=out:st=${fadeOutSt.toFixed(3)}:d=${fadeOutD.toFixed(3)}:alpha=1`);
              }
              fadeFilters.push(`setpts=PTS+${stStr}/TB`);
              opts.chainsOut.push(`[${inIdx}:v]${fadeFilters.join(',')}[${scaledPad}]`);
            } else {
              opts.inputsOut.push('-i', item.vfsName);
              const inIdx = nextInputIdx++;
              opts.chainsOut.push(`[${inIdx}:v]scale=${ovW}:${ovH},format=rgba[${scaledPad}]`);
            }

            const hasMotionTrack = Boolean(item.motionKeyframes && item.motionKeyframes.length > 0);
            const xTerms: string[] = [];
            const yTerms: string[] = [];
            if (hasMotionTrack) {
              const adjMotionOrigin =
                item.motionOriginSec !== undefined
                  ? mapTimelineSecToExportSec(item.motionOriginSec)
                  : adjStart;
              const motionTimeVar = `max(0,t-${adjMotionOrigin.toFixed(3)})`;
              const mxExpr = buildMotionAxisExpr(item.motionKeyframes!, 'x', motionTimeVar);
              const myExpr = buildMotionAxisExpr(item.motionKeyframes!, 'y', motionTimeVar);
              xTerms.push(`round((${mxExpr})*${outW}-${Math.round(ovW / 2)})`);
              yTerms.push(`round((${myExpr})*${outH}-${Math.round(ovH / 2)})`);
            } else {
              if (baseX !== 0) xTerms.push(String(baseX));
              if (baseY !== 0) yTerms.push(String(baseY));
            }
            let enableExpr = `between(t,${stStr},${endStr})`;

            if (anim === 'slide_up') {
              const slidePx = Math.max(12, Math.round(outH * 0.032));
              yTerms.push(`if(lt(${localT},0.38),round(${slidePx}*pow(1-${localT}/0.38,3)),0)`);
            } else if (anim === 'slide_down') {
              const slidePx = Math.max(12, Math.round(outH * 0.032));
              yTerms.push(`if(lt(${localT},0.38),round(-${slidePx}*pow(1-${localT}/0.38,3)),0)`);
            } else if (anim === 'slide_left') {
              const slidePx = Math.max(16, Math.round(outW * 0.05));
              xTerms.push(`if(lt(${localT},0.38),round(${slidePx}*pow(1-${localT}/0.38,3)),0)`);
            } else if (anim === 'slide_right') {
              const slidePx = Math.max(16, Math.round(outW * 0.05));
              xTerms.push(`if(lt(${localT},0.38),round(-${slidePx}*pow(1-${localT}/0.38,3)),0)`);
            } else if (anim === 'pop' || anim === 'bounce') {
              const popPx = Math.max(8, Math.round(outH * 0.018));
              yTerms.push(`if(lt(${localT},0.28),round(-${popPx}*sin((${localT}/0.28)*PI)),0)`);
            }

            const effectiveLoop =
              loopAnim !== 'none'
                ? loopAnim
                : ['pulse', 'blink', 'float', 'shake', 'wave'].includes(anim)
                  ? anim
                  : 'none';
            if (effectiveLoop === 'float' || effectiveLoop === 'loop_float') {
              const ampY = Math.max(4, Math.round(outH * 0.012));
              yTerms.push(`round(sin(${localT}*${(3.2 * spd).toFixed(2)})*${ampY})`);
            } else if (effectiveLoop === 'shake' || effectiveLoop === 'loop_shake') {
              const ampX = Math.max(3, Math.round(outW * 0.008));
              const ampY = Math.max(2, Math.round(outH * 0.006));
              xTerms.push(`round(sin(${localT}*${(28 * spd).toFixed(2)})*${ampX})`);
              yTerms.push(`round(cos(${localT}*${(23 * spd).toFixed(2)})*${ampY})`);
            } else if (effectiveLoop === 'wave' || effectiveLoop === 'loop_wave') {
              const ampY = Math.max(5, Math.round(outH * 0.014));
              const ampX = Math.max(3, Math.round(outW * 0.006));
              xTerms.push(`round(cos(${localT}*${(2.8 * spd).toFixed(2)})*${ampX})`);
              yTerms.push(`round(sin(${localT}*${(5.2 * spd).toFixed(2)})*${ampY})`);
            } else if (effectiveLoop === 'pulse' || effectiveLoop === 'loop_pulse') {
              const ampY = Math.max(3, Math.round(outH * 0.008));
              yTerms.push(`round(-abs(sin(${localT}*${(4.2 * spd).toFixed(2)}))*${ampY})`);
            } else if (effectiveLoop === 'blink' || effectiveLoop === 'loop_blink') {
              enableExpr = `between(t,${stStr},${endStr})*gt(sin(${localT}*${(7.5 * spd).toFixed(2)}),-0.25)`;
            }

            const xExpr = xTerms.length > 0 ? `'${xTerms.join('+')}'` : '0';
            const yExpr = yTerms.length > 0 ? `'${yTerms.join('+')}'` : '0';
            const eofSuffix = wantsFadeLoop ? ':eof_action=pass' : '';
            opts.chainsOut.push(
              `[${curVidPad}][${scaledPad}]overlay=x=${xExpr}:y=${yExpr}:enable='${enableExpr}'${eofSuffix}[${outPadLabel}]`
            );
            curVidPad = outPadLabel;
          });

          if (opts.applyWatermark) {
            opts.inputsOut.push('-i', 'watermark.png');
            const wmInIdx = nextInputIdx++;
            const adjWmStart = mapTimelineSecToExportSec(Math.max(0, wmStartNum));
            const adjWmEnd = Math.max(adjWmStart + 0.05, mapTimelineSecToExportSec(wmEndNum));
            const wmEnable = hasWmRange
              ? `:enable='between(t,${adjWmStart.toFixed(3)},${adjWmEnd.toFixed(3)})'`
              : '';
            opts.chainsOut.push(`[${wmInIdx}:v]scale=${outW}:${outH},format=rgba[vwm_img_${opts.tag}]`);
            opts.chainsOut.push(
              `[${curVidPad}][vwm_img_${opts.tag}]overlay=0:0${wmEnable}[vwm_out_${opts.tag}]`
            );
            curVidPad = `vwm_out_${opts.tag}`;
          }
          return curVidPad;
        };
        let fusedFxAndOverlaysInMain = false;

        const postPassRanges = new Map<string, [number, number]>();
        let plannedMainEnd = 0.92;
        if (activeDownstreamPasses.length > 0) {
          const mainWeight = 2.4;
          const totalWeight = mainWeight + activeDownstreamPasses.length;
          const totalSpan = 0.86;
          plannedMainEnd = Number((0.08 + (mainWeight / totalWeight) * totalSpan).toFixed(3));
          let cursor = plannedMainEnd;
          for (const pKey of activeDownstreamPasses) {
            const nextCursor = Number((cursor + (1 / totalWeight) * totalSpan).toFixed(3));
            postPassRanges.set(pKey, [cursor, Math.min(0.94, nextCursor)]);
            cursor = nextCursor;
          }
        }
        const getPostPassRange = (pKey: string): [number, number] => {
          const planned = postPassRanges.get(pKey);
          if (planned) {
            const start = Math.max(studioMaxRatio, planned[0]);
            const end = Math.max(start + 0.02, Math.min(0.94, planned[1]));
            return [start, end];
          }
          const start = studioMaxRatio;
          return [start, Math.max(start + 0.02, 0.94)];
        };

        // [Roadmap Stage 1 #1] Lossless Smart Cut (`-c copy`) Fast Path when user only trimmed/cut/concatenated
        // without color, LUT, transform, speed, reverse, fades, VFX, or overlay re-encoding.
        const hasAnyGlobalTransformOrGrade =
          buildPreFilters(zoom, false).length > 0 ||
          Boolean(targetRatio) ||
          resolution !== 'orig' ||
          targetFps > 0 ||
          Math.abs(canvasPosX) > 0.3 ||
          Math.abs(canvasPosY) > 0.3 ||
          Math.abs(speed - 1) > 0.01 ||
          defaultSpeedRamp !== 'none' ||
          effect !== 'none' ||
          videoFadeSec > 0.05 ||
          audioFadeInSec > 0.05 ||
          audioFadeOutSec > 0.05 ||
          Math.abs(volumePct - 100) > 1 ||
          Math.abs(eqBassDb) >= 0.5 ||
          Math.abs(eqMidDb) >= 0.5 ||
          Math.abs(eqTrebleDb) >= 0.5 ||
          audioCompressor ||
          loudnormLufs14 ||
          noiseReduction ||
          hasOverlayPng ||
          hasMaskPng ||
          hasWatermarkPng ||
          timedTextOverlays.length > 0 ||
          hasTimelineFxClips ||
          parsedShapeClips.length > 0 ||
          adjustmentLayerSegments.length > 0 ||
          v2OverlaySegments.length > 0 ||
          externalAudioClips.length > 0 ||
          preferredCodec === 'h265' ||
          explicitBitrateMbps > 0;

        const isCompatibleCopyContainer =
          (outFmt === 'mp4' || outFmt === 'mov' || outFmt === 'mkv') &&
          ['mp4', 'mov', 'm4v', 'mkv'].includes(inExt);

        const segsEligibleForLosslessCopy = (segs: ParsedSeg[]): boolean =>
          segs.every(
            (s) =>
              s.mediaId === PRIMARY_MEDIA_ID &&
              !s.isFreezeFrame &&
              !s.reversed &&
              Math.abs(s.speed - 1) <= 0.01 &&
              s.speedRamp === 'none' &&
              s.opacity >= 99 &&
              s.fadeInSec <= 0.05 &&
              s.fadeOutSec <= 0.05 &&
              (!s.transitionIn || s.transitionIn === 'none') &&
              (!s.animIn || s.animIn === 'none') &&
              (!s.animOut || s.animOut === 'none') &&
              (!s.animCombo || s.animCombo === 'none') &&
              s.keyframes.length === 0 &&
              !s.colorGrading &&
              !s.cropBox &&
              !s.rotateDeg &&
              !s.flipH &&
              !s.flipV &&
              !s.vfx &&
              !s.customCubeLutText &&
              (!s.audioPan || Math.abs(s.audioPan) < 0.03) &&
              (!s.audioVolumeKeyframes || s.audioVolumeKeyframes.length === 0) &&
              (!s.muted || mute) &&
              Math.abs(s.volume - 100) <= 1
          );

        const canUseLosslessSmartCut =
          losslessFastCutRequested &&
          isCompatibleCopyContainer &&
          !hasAnyGlobalTransformOrGrade &&
          (multiSegments.length === 0
            ? !primaryClipMeta || segsEligibleForLosslessCopy([primaryClipMeta])
            : segsEligibleForLosslessCopy(multiSegments));

        if (canUseLosslessSmartCut) {
          beginStudioPass(
            0.12,
            0.84,
            ffMsg('Kayıpsız hızlı kesim işleniyor', 'Lossless smart cut processing'),
            trimDur > 0 ? trimDur : totalDur
          );
          let losslessOk = false;
          if (multiSegments.length <= 1) {
            const cutStart =
              multiSegments.length === 1
                ? multiSegments[0].sourceStart
                : inOutEnabled && inOutEndSec > inOutStartSec + 0.1
                  ? inOutStartSec
                  : startSec;
            const cutDur =
              multiSegments.length === 1
                ? Math.max(0.1, multiSegments[0].sourceEnd - multiSegments[0].sourceStart)
                : inOutEnabled && inOutEndSec > inOutStartSec + 0.1
                  ? inOutEndSec - inOutStartSec
                  : trimDur;
            const rcCopy = await execStudioFfmpeg([
              ...(cutStart > 0.03 ? ['-ss', cutStart.toFixed(3)] : []),
              '-i',
              inName,
              ...(cutDur > 0.05 ? ['-t', cutDur.toFixed(3)] : []),
              '-c:v',
              'copy',
              ...(mute || muteOriginalAudio ? ['-an'] : ['-c:a', 'copy']),
              '-avoid_negative_ts',
              'make_zero',
              ...faststartArgs,
              '-y',
              outFile,
            ]);
            if (signal?.aborted) throw new Error('Cancelled');
            losslessOk = rcCopy === 0;
          } else {
            const copyParts: string[] = [];
            let allPartsOk = true;
            for (let ci = 0; ci < multiSegments.length; ci += 1) {
              const seg = multiSegments[ci];
              const pName = `nle_copy_${ci}.${outFmt === 'mkv' ? 'mkv' : 'mp4'}`;
              tempFilesToClean.push(pName);
              copyParts.push(pName);
              const segLen = Math.max(0.1, seg.sourceEnd - seg.sourceStart);
              const partStart = 0.14 + (ci / multiSegments.length) * 0.56;
              const partEnd = 0.14 + ((ci + 1) / multiSegments.length) * 0.56;
              beginStudioPass(
                partStart,
                partEnd,
                ffMsg(
                  `Klip ${ci + 1}/${multiSegments.length} kesiliyor`,
                  `Cutting clip ${ci + 1}/${multiSegments.length}`
                ),
                segLen
              );
              const rcPart = await execStudioFfmpeg([
                ...(seg.sourceStart > 0.03 ? ['-ss', seg.sourceStart.toFixed(3)] : []),
                '-i',
                inName,
                '-t',
                segLen.toFixed(3),
                '-c:v',
                'copy',
                ...(mute || muteOriginalAudio ? ['-an'] : ['-c:a', 'copy']),
                '-avoid_negative_ts',
                'make_zero',
                '-y',
                pName,
              ]);
              if (signal?.aborted) throw new Error('Cancelled');
              if (rcPart !== 0) {
                allPartsOk = false;
                break;
              }
            }
            if (allPartsOk && copyParts.length > 0) {
              const listFile = 'nle_copy_concat.txt';
              tempFilesToClean.push(listFile);
              await ffmpeg.writeFile(
                listFile,
                new TextEncoder().encode(copyParts.map((f) => `file '${f}'`).join('\n'))
              );
              const rcJoin = await execStudioFfmpeg([
                '-f',
                'concat',
                '-safe',
                '0',
                '-i',
                listFile,
                '-c',
                'copy',
                ...faststartArgs,
                '-y',
                outFile,
              ]);
              if (signal?.aborted) throw new Error('Cancelled');
              losslessOk = rcJoin === 0;
            }
          }

          if (losslessOk) {
            emitStudioProgress(0.96, ffMsg('MP4 hazırlanıyor ve kaydediliyor…', 'Finalizing & saving MP4…'), true);
            const directBlob = ffmpeg.readBlobDirect ? await ffmpeg.readBlobDirect(outFile) : null;
            if (directBlob && directBlob.size > 0) {
              return [
                {
                  name: outFile,
                  blob: directBlob,
                  qualityNotice: ffMsg(
                    'Kayıpsız Hızlı Kesim (-c copy) kullanıldı: yeniden kodlama yapılmadan orijinal kalite korundu.',
                    'Lossless Smart Cut (-c copy) applied: original quality preserved with zero re-encoding.'
                  ),
                },
              ];
            }
            const outBytes = await ffmpeg.readFile(outFile);
            const u8 = outBytes instanceof Uint8Array ? new Uint8Array(outBytes) : new Uint8Array();
            if (u8.byteLength > 0) {
              return [
                {
                  name: outFile,
                  blob: new Blob([u8], {type: mimeFromExt(outFmt)}),
                  qualityNotice: ffMsg(
                    'Kayıpsız Hızlı Kesim (-c copy) kullanıldı: yeniden kodlama yapılmadan orijinal kalite korundu.',
                    'Lossless Smart Cut (-c copy) applied: original quality preserved with zero re-encoding.'
                  ),
                },
              ];
            }
          }
        }

        // Multi-clip NLE timeline rendering, real cross-clip xfade transitions & gap-preserving concatenation
        // Also supports Boomerang, Loop & GIF post-pass on top of multi-clip timelines so cut clips are never skipped!
        if (multiSegments.length > 0) {
          interface RenderedPiece {
            fileName: string;
            origTimelineStart: number;
            durationSec: number;
            isGap: boolean;
            transitionIn: string;
            transitionDurationSec: number;
          }
          const pieces: RenderedPiece[] = [];
          const anyAudio =
            !mute &&
            !isGif &&
            !isBoomerang &&
            multiSegments.some(
              (s) =>
                !(muteOriginalAudio && s.audioTrackRow === 0) &&
                !s.muted &&
                s.volume > 0 &&
                (mediaVfsMap.get(s.mediaId)?.hasAudio ?? info.hasAudio)
            );
          renderedHasAudio = anyAudio;
          const effFps = targetFps > 0 ? targetFps : 30;
          let timelineCursor = 0;

          for (let idx = 0; idx < multiSegments.length; idx++) {
            const seg = multiSegments[idx];
            const srcMeta = mediaVfsMap.get(seg.mediaId) ?? {
              vfsName: inName,
              hasAudio: info.hasAudio,
            };
            const segDur = Math.max(0.08, Number((seg.sourceEnd - seg.sourceStart).toFixed(3)));
            const segEffSpeed =
              !seg.isFreezeFrame && seg.speedRamp !== 'none'
                ? getSpeedRampProfile(seg.speedRamp, seg.speed).avgSpeed
                : seg.speed;
            const segTimelineDur = seg.isFreezeFrame ? segDur : segDur / segEffSpeed;

            // Preserve real timeline gaps with matching black video (+ silent audio when needed)
            const gapDur = Number((seg.timelineStart - timelineCursor).toFixed(3));
            const hasGapBefore = gapDur > 0.04;
            if (hasGapBefore) {
              const gapName = `nle_gap_${idx}.mp4`;
              tempFilesToClean.push(gapName);
              pieces.push({
                fileName: gapName,
                origTimelineStart: timelineCursor,
                durationSec: gapDur,
                isGap: true,
                transitionIn: 'none',
                transitionDurationSec: 0,
              });
              const gapArgs = anyAudio
                ? [
                    '-f',
                    'lavfi',
                    '-i',
                    `color=c=black:s=${outW}x${outH}:r=${effFps}:d=${gapDur}`,
                    '-f',
                    'lavfi',
                    '-i',
                    `anullsrc=r=48000:cl=stereo`,
                    '-t',
                    String(gapDur),
                    '-pix_fmt',
                    'yuv420p',
                    '-c:v',
                    'libx264',
                    '-preset',
                    'ultrafast',
                    '-crf',
                    crf,
                    '-c:a',
                    'aac',
                    '-ar',
                    '48000',
                    '-ac',
                    '2',
                    '-b:a',
                    audioBitrate,
                    '-shortest',
                    '-y',
                    gapName,
                  ]
                : [
                    '-f',
                    'lavfi',
                    '-i',
                    `color=c=black:s=${outW}x${outH}:r=${effFps}:d=${gapDur}`,
                    '-t',
                    String(gapDur),
                    '-pix_fmt',
                    'yuv420p',
                    '-c:v',
                    'libx264',
                    '-preset',
                    'ultrafast',
                    '-crf',
                    crf,
                    '-an',
                    '-y',
                    gapName,
                  ];
              const rcGap = await execFfmpegWithWatchdog(ffmpeg, gapArgs, {
                signal,
                stage: 'timeline_gap',
                recentLogs: studioLogTail,
              });
              if (signal?.aborted) throw new Error('Cancelled');
              if (rcGap !== 0) {
                failStudioStage('timeline_gap', 'Timeline boşluk segmenti oluşturulamadı.', rcGap);
              }
            }

            const segName = `nle_seg_${idx}.mp4`;
            tempFilesToClean.push(segName);
            const canUseXfadeLater =
              idx > 0 &&
              !hasGapBefore &&
              Boolean(mapXfadeTransition(seg.transitionIn)) &&
              seg.transitionDurationSec >= 0.15;

            pieces.push({
              fileName: segName,
              origTimelineStart: seg.timelineStart,
              durationSec: segTimelineDur,
              isGap: false,
              transitionIn: canUseXfadeLater ? seg.transitionIn : 'none',
              transitionDurationSec: seg.transitionDurationSec,
            });

            const multiHasPost = isBoomerang || isGif || isLoop;
            const multiSegEndCap = multiHasPost
              ? Math.max(0.24, plannedMainEnd - 0.14)
              : Math.max(0.28, plannedMainEnd - 0.07);
            const multiSegSpan = Math.max(0.12, multiSegEndCap - 0.08);
            const segStartP = 0.08 + (idx / Math.max(1, multiSegments.length)) * multiSegSpan;
            const segEndP = 0.08 + ((idx + 1) / Math.max(1, multiSegments.length)) * multiSegSpan;
            beginStudioPass(
              segStartP,
              segEndP,
              ffMsg(
                `Klip ${idx + 1}/${multiSegments.length} kodlanıyor`,
                `Encoding clip ${idx + 1}/${multiSegments.length}`
              ),
              Math.max(0.5, segTimelineDur)
            );
            const effFadeIn =
              !canUseXfadeLater && seg.transitionIn !== 'none'
                ? Math.max(seg.fadeInSec, seg.transitionDurationSec)
                : seg.fadeInSec;
            const {complex: baseComplex, outPad: baseOutPad} = buildVideoComplexGraph(
              segDur,
              seg.isFreezeFrame ? 'normal' : seg.reversed ? 'reverse' : 'normal',
              false,
              seg.isFreezeFrame ? 1 : seg.speed,
              effFadeIn,
              seg.fadeOutSec,
              seg.opacity,
              seg.keyframes,
              effFps,
              hasV2Overlays,
              seg.isFreezeFrame ? 'none' : seg.speedRamp,
              {
                animIn: seg.animIn,
                animInDurationSec: seg.animInDurationSec,
                animOut: seg.animOut,
                animOutDurationSec: seg.animOutDurationSec,
                animCombo: seg.animCombo,
                animComboIntensity: seg.animComboIntensity,
              },
              {
                colorGrading: seg.colorGrading,
                colorFilter: seg.colorFilter,
                cropBox: seg.cropBox,
                rotateDeg: seg.rotateDeg,
                flipH: seg.flipH,
                flipV: seg.flipV,
                vfx: seg.vfx,
                blendMode: seg.blendMode,
                mask: seg.mask,
                cubeLutVfs: clipLutVfsMap.get(seg) ?? null,
              }
            );
            const complex = seg.isFreezeFrame
              ? `${baseComplex};[${baseOutPad}]trim=duration=0.1,setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=${segTimelineDur.toFixed(3)},trim=duration=${segTimelineDur.toFixed(3)},fps=${effFps}[vfrz]`
              : baseComplex;
            const outPad = seg.isFreezeFrame ? 'vfrz' : baseOutPad;

            const segKeepAudio =
              !seg.isFreezeFrame &&
              anyAudio &&
              srcMeta.hasAudio &&
              !(muteOriginalAudio && seg.audioTrackRow === 0) &&
              !seg.muted &&
              seg.volume > 0;
            const afList = segKeepAudio
              ? buildAudioChain(
                  segDur,
                  seg.reversed,
                  seg.volume,
                  segEffSpeed,
                  effFadeIn,
                  seg.fadeOutSec,
                  willMixExternalAudio,
                  {
                    preservePitch: seg.preservePitch !== false,
                    pan: seg.audioPan,
                    volumeKeyframes: seg.audioVolumeKeyframes,
                  }
                )
              : [];
            // [VE-16] J-Cut / L-Cut attached audio offset shift
            if (segKeepAudio && seg.audioOffsetSec && Math.abs(seg.audioOffsetSec) > 0.03) {
              if (seg.audioOffsetSec > 0) {
                const lagMs = Math.round(seg.audioOffsetSec * 1000);
                afList.push(`adelay=${lagMs}|${lagMs}`, `atrim=0:${segTimelineDur.toFixed(3)}`, 'asetpts=PTS-STARTPTS');
              } else {
                const leadSec = Math.min(Math.max(0.03, segTimelineDur - 0.1), Math.abs(seg.audioOffsetSec));
                afList.unshift(`atrim=start=${leadSec.toFixed(3)}`, 'asetpts=PTS-STARTPTS');
              }
            }
            const rampAudioGraph = segKeepAudio
              ? buildRampAudioGraph({
                  sourceDur: segDur,
                  ramp: seg.speedRamp,
                  baseSpeed: seg.speed,
                  reversed: seg.reversed,
                  volumePctOverride: seg.volume,
                  fadeInSec: effFadeIn,
                  fadeOutSec: seg.fadeOutSec,
                  deferMasterDsp: willMixExternalAudio,
                  volumeKeyframes: seg.audioVolumeKeyframes,
                  pan: seg.audioPan,
                  preservePitch: seg.preservePitch !== false,
                })
              : null;

            // [Roadmap Stage 1 #3] Use near-lossless CRF 14 for intermediate segment renders when downstream passes follow
            const segIsIntermediate =
              hasDownstreamVideoPass ||
              isGif ||
              isBoomerang ||
              isLoop ||
              multiSegments.some((s, si) => si > 0 && Boolean(mapXfadeTransition(s.transitionIn)));
            const segH264Args = buildH264VideoEncodeArgs(segIsIntermediate);

            // Ensure every piece has matching audio format when project has audio so concat & xfade never desync
            let segExecArgs: string[];
            const segSeekDuration = seg.isFreezeFrame ? '0.25' : String(segDur);
            if (anyAudio && !segKeepAudio) {
              segExecArgs = [
                ...(seg.sourceStart > 0.03 ? ['-ss', String(seg.sourceStart)] : []),
                '-t',
                segSeekDuration,
                '-i',
                srcMeta.vfsName,
                ...extraInputs,
                '-f',
                'lavfi',
                '-i',
                'anullsrc=r=48000:cl=stereo',
                '-filter_complex',
                complex,
                '-map',
                `[${outPad}]`,
                '-map',
                `${hasOverlayPng ? 2 : 1}:a:0`,
                '-t',
                String(segTimelineDur),
                '-c:a',
                'aac',
                '-ar',
                '48000',
                '-ac',
                '2',
                '-b:a',
                audioBitrate,
                '-shortest',
                ...segH264Args,
                '-y',
                segName,
              ];
            } else {
              const gSeg = attachAudioComplex(complex, afList, segKeepAudio, rampAudioGraph);
              segExecArgs = [
                ...(seg.sourceStart > 0.03 ? ['-ss', String(seg.sourceStart)] : []),
                '-t',
                segSeekDuration,
                '-i',
                srcMeta.vfsName,
                ...extraInputs,
                '-filter_complex',
                gSeg.fullComplex,
                '-map',
                `[${outPad}]`,
                ...gSeg.audioMapArgs,
                ...(seg.isFreezeFrame ? ['-t', String(segTimelineDur)] : []),
                ...(segKeepAudio ? ['-c:a', 'aac', '-ar', '48000', '-ac', '2', '-b:a', audioBitrate] : ['-an']),
                ...segH264Args,
                '-y',
                segName,
              ];
            }

            const rcSeg = await execStudioFfmpeg(
              segExecArgs,
              !segIsIntermediate,
              `timeline_seg_${idx + 1}`
            );
            if (signal?.aborted) throw new Error('Cancelled');
            if (rcSeg !== 0) {
              failStudioStage(`timeline_seg_${idx + 1}`, `Klip #${idx + 1} işlenemedi.`, rcSeg);
            }
            timelineCursor = Math.max(timelineCursor, seg.timelineStart + segTimelineDur);
          }

          // Single-Pass Chained Cross-Clip xfade Pass (avoids compounding H.264 re-encodes across consecutive transitions!)
          const finalConcatFiles: string[] = [];
          const xfadeTempFiles: string[] = [];
          const MAX_XFADE_CHAIN = 6;
          let pCursor = 0;

          while (pCursor < pieces.length) {
            // Collect a contiguous run of pieces linked by valid xfade transitions
            const run: Array<{
              piece: RenderedPiece;
              xfadeName: string | null;
              xDur: number;
            }> = [{piece: pieces[pCursor], xfadeName: null, xDur: 0}];
            let runTotalDur = pieces[pCursor].durationSec;
            let nextIdx = pCursor + 1;

            while (nextIdx < pieces.length && run.length < MAX_XFADE_CHAIN) {
              const prevPiece = run[run.length - 1].piece;
              const cand = pieces[nextIdx];
              const xfName =
                !prevPiece.isGap && !cand.isGap ? mapXfadeTransition(cand.transitionIn) : null;
              const maxAllowedDur = Math.min(runTotalDur, cand.durationSec) * 0.45;
              const xDur = Math.min(cand.transitionDurationSec, maxAllowedDur);
              if (xfName && xDur >= 0.14 && runTotalDur > xDur + 0.05) {
                run.push({piece: cand, xfadeName: xfName, xDur});
                runTotalDur = Math.max(0.1, runTotalDur + cand.durationSec - xDur);
                nextIdx++;
              } else {
                break;
              }
            }

            if (run.length === 1) {
              finalConcatFiles.push(run[0].piece.fileName);
              pCursor = nextIdx;
              continue;
            }

            const mergedFile = `nle_xfade_chain_${pCursor}.mp4`;
            tempFilesToClean.push(mergedFile);
            xfadeTempFiles.push(mergedFile);

            const xfInputs: string[] = [];
            const xfFilters: string[] = [];
            run.forEach((item) => {
              xfInputs.push('-i', item.piece.fileName);
            });

            let curVPad = '0:v';
            let curAPad = '0:a';
            let accumDur = run[0].piece.durationSec;
            const pendingShifts: Array<{origTimelineSec: number; deltaSec: number}> = [];

            for (let ri = 1; ri < run.length; ri++) {
              const step = run[ri];
              const outV = ri === run.length - 1 ? 'vx' : `vx${ri}`;
              const outA = ri === run.length - 1 ? 'ax' : `ax${ri}`;
              const offsetSec = Math.max(0.05, Number((accumDur - step.xDur).toFixed(3)));
              xfFilters.push(
                `[${curVPad}][${ri}:v]xfade=transition=${step.xfadeName}:duration=${step.xDur.toFixed(3)}:offset=${offsetSec}[${outV}]`
              );
              if (anyAudio) {
                xfFilters.push(
                  `[${curAPad}][${ri}:a]acrossfade=d=${step.xDur.toFixed(3)}:c1=tri:c2=tri[${outA}]`
                );
              }
              curVPad = outV;
              curAPad = outA;
              accumDur = Math.max(0.1, accumDur + step.piece.durationSec - step.xDur);
              pendingShifts.push({
                origTimelineSec: step.piece.origTimelineStart,
                deltaSec: step.xDur,
              });
            }

            const rcXf = await execStudioFfmpeg(
              [
                ...xfInputs,
                '-filter_complex',
                xfFilters.join(';'),
                '-map',
                '[vx]',
                ...(anyAudio
                  ? ['-map', '[ax]', '-c:a', 'aac', '-ar', '48000', '-ac', '2', '-b:a', audioBitrate]
                  : ['-an']),
                ...buildH264VideoEncodeArgs(hasDownstreamVideoPass || isGif || isBoomerang || isLoop),
                '-y',
                mergedFile,
              ],
              !(hasDownstreamVideoPass || isGif || isBoomerang || isLoop),
              'xfade_chain'
            );
            if (signal?.aborted) throw new Error('Cancelled');
            if (rcXf === 0) {
              xfadeShifts.push(...pendingShifts);
              finalConcatFiles.push(mergedFile);
            } else {
              recordAdminError({
                level: 'warn',
                source: 'video_studio',
                code: 'XFADE_FALLBACK_CONCAT',
                engine: useNativeStudio ? 'native' : 'wasm',
                stage: 'xfade_chain',
                rc: rcXf,
                message: 'Crossfade chain failed, falling back to direct concat',
                logTail: studioLogTail.slice(-12),
              });
              // Fallback: concatenate raw pieces cleanly if xfade filter graph fails
              run.forEach((item) => finalConcatFiles.push(item.piece.fileName));
            }
            pCursor = nextIdx;
          }

          const needsMultiPostPass = isGif || isBoomerang || isLoop;
          const mergeStart = studioMaxRatio;
          const mergeEnd = needsMultiPostPass
            ? Math.max(mergeStart + 0.03, plannedMainEnd - 0.07)
            : Math.max(mergeStart + 0.03, plannedMainEnd);
          beginStudioPass(
            mergeStart,
            mergeEnd,
            ffMsg('Klipler birleştiriliyor', 'Merging timeline clips'),
            Math.max(0.5, totalDur)
          );
          const timelineBaseFile = needsMultiPostPass ? 'nle_timeline_base.mp4' : outFile;
          if (timelineBaseFile !== outFile) tempFilesToClean.push(timelineBaseFile);
          if (finalConcatFiles.length === 1 && (timelineBaseFile !== outFile || outFmt !== 'webm')) {
            const rcSingle = await execFfmpegWithWatchdog(
              ffmpeg,
              [
                '-i',
                finalConcatFiles[0],
                '-c',
                'copy',
                ...(timelineBaseFile === outFile ? faststartArgs : []),
                '-y',
                timelineBaseFile,
              ],
              {signal, stage: 'timeline_copy_out', recentLogs: studioLogTail}
            );
            if (signal?.aborted) throw new Error('Cancelled');
            if (rcSingle !== 0) {
              failStudioStage('timeline_copy_out', 'Timeline çıktısı yazılamadı.', rcSingle);
            }
          } else {
            const listFile = 'nle_concat.txt';
            tempFilesToClean.push(listFile);
            const listBody = finalConcatFiles.map((f) => `file '${f}'`).join('\n');
            await ffmpeg.writeFile(listFile, new TextEncoder().encode(listBody));

            const rcConcat = await execFfmpegWithWatchdog(
              ffmpeg,
              [
                '-f',
                'concat',
                '-safe',
                '0',
                '-i',
                listFile,
                ...(timelineBaseFile === outFile && outFmt === 'webm'
                  ? ['-c:v', 'libvpx', '-b:v', '1.8M', ...(anyAudio ? ['-c:a', 'libvorbis'] : ['-an'])]
                  : ['-c', 'copy']),
                ...(timelineBaseFile === outFile ? faststartArgs : []),
                '-y',
                timelineBaseFile,
              ],
              {signal, stage: 'timeline_concat', recentLogs: studioLogTail}
            );
            if (signal?.aborted) throw new Error('Cancelled');
            if (rcConcat !== 0) {
              failStudioStage('timeline_concat', 'Timeline klipleri birleştirilemedi.', rcConcat);
            }
            await cleanupVfsFiles(ffmpeg, [listFile]);
          }

          // Immediately free segment temp files from WASM memory before post-pass, PiP & audio mix
          await cleanupVfsFiles(ffmpeg, [...pieces.map((p) => p.fileName), ...xfadeTempFiles]);

          if (isBoomerang || isGif) {
            beginStudioPass(
              studioMaxRatio,
              Math.max(studioMaxRatio + 0.03, plannedMainEnd),
              ffMsg('Efekt çıktısı kodlanıyor', 'Encoding effect output'),
              Math.max(0.5, totalDur)
            );
            const postGraph = isBoomerang
              ? isGif
                ? `[0:v]fps=${gifFps},split[bf][br];[br]reverse[brv];[bf][brv]concat=n=2:v=1:a=0,split[ga][gb];[ga]palettegen[gp];[gb][gp]paletteuse[vout]`
                : '[0:v]split[bf][br];[br]reverse[brv];[bf][brv]concat=n=2:v=1:a=0[vout]'
              : `[0:v]fps=${gifFps},split[ga][gb];[ga]palettegen[gp];[gb][gp]paletteuse[vout]`;
            const postCodec = isGif
              ? ['-an']
              : outFmt === 'webm'
                ? ['-c:v', 'libvpx', '-b:v', '1.8M', '-an']
                : ['-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', crf, '-an'];
            const rcPost = await execFfmpegWithWatchdog(
              ffmpeg,
              [
                ...(isBoomerang ? ['-t', '9'] : []),
                '-i',
                timelineBaseFile,
                '-filter_complex',
                postGraph,
                '-map',
                '[vout]',
                ...postCodec,
                ...faststartArgs,
                '-y',
                outFile,
              ],
              {signal, stage: 'timeline_post_effect', recentLogs: studioLogTail}
            );
            if (signal?.aborted) throw new Error('Cancelled');
            if (rcPost !== 0) {
              failStudioStage('timeline_post_effect', 'Çoklu klip efekt çıktısı oluşturulamadı.', rcPost);
            }
            await cleanupVfsFiles(ffmpeg, [timelineBaseFile]);
          } else if (isLoop) {
            beginStudioPass(
              studioMaxRatio,
              Math.max(studioMaxRatio + 0.03, plannedMainEnd),
              ffMsg('Video döngüsü birleştiriliyor', 'Merging video loop'),
              Math.max(0.5, totalDur)
            );
            const rcLoopMulti = await execFfmpegWithWatchdog(
              ffmpeg,
              [
                '-stream_loop',
                String(Math.max(1, loopCount - 1)),
                '-i',
                timelineBaseFile,
                ...(outFmt === 'webm'
                  ? ['-c:v', 'libvpx', '-b:v', '1.8M', ...(anyAudio ? ['-c:a', 'libvorbis'] : ['-an'])]
                  : ['-c', 'copy']),
                ...faststartArgs,
                '-y',
                outFile,
              ],
              {signal, stage: 'timeline_loop', recentLogs: studioLogTail}
            );
            if (signal?.aborted) throw new Error('Cancelled');
            if (rcLoopMulti !== 0) {
              failStudioStage('timeline_loop', 'Çoklu klip döngüsü oluşturulamadı.', rcLoopMulti);
            }
            await cleanupVfsFiles(ffmpeg, [timelineBaseFile]);
          }
        } else {
          const seekArgs = [
            ...(hasTrimStart ? ['-ss', String(startSec)] : []),
            ...(isBoomerang
              ? ['-t', String(trimDur > 0 ? Math.min(trimDur, 9) : 8)]
              : hasTrimEnd && trimDur > 0
                ? ['-t', String(trimDur)]
                : []),
            '-i',
            inName,
            ...extraInputs,
          ];

          const effectiveClipDur = trimDur > 0 ? trimDur : totalDur;
          const singleClipMuted = Boolean(primaryClipMeta?.muted);
          const singleClipReversed = Boolean(primaryClipMeta?.reversed) || isReverse;
          const singleClipVol = primaryClipMeta ? primaryClipMeta.volume : volumePct;
          const effectiveSingleVol = primaryClipMeta
            ? Math.round((volumePct / 100) * singleClipVol)
            : volumePct;
          const singleClipSpeed = primaryClipMeta?.speed;
          const singleClipSpeedRamp: VideoSpeedRampPreset =
            primaryClipMeta?.speedRamp ?? defaultSpeedRamp;
          const singleClipAudioSpeed =
            singleClipSpeedRamp !== 'none'
              ? getSpeedRampProfile(singleClipSpeedRamp, singleClipSpeed ?? speed).avgSpeed
              : singleClipSpeed;
          const singleClipFadeIn = primaryClipMeta?.fadeInSec;
          const singleClipFadeOut = primaryClipMeta?.fadeOutSec;
          const keepAudio =
            info.hasAudio &&
            !mute &&
            !(muteOriginalAudio && (primaryClipMeta ? primaryClipMeta.audioTrackRow === 0 : true)) &&
            !singleClipMuted &&
            effectiveSingleVol > 0 &&
            !isGif &&
            !isBoomerang;
          renderedHasAudio = keepAudio;

          if (isLoop) {
            const segName = 'studio_seg.mp4';
            tempFilesToClean.push(segName);
            const singleLoopSegEnd = Math.max(0.24, plannedMainEnd - 0.1);
            beginStudioPass(
              0.08,
              singleLoopSegEnd,
              ffMsg('Video segmenti kodlanıyor', 'Encoding video segment'),
              Math.max(0.5, effectiveClipDur / Math.max(0.25, singleClipSpeed ?? speed ?? 1))
            );
            const {complex, outPad} = buildVideoComplexGraph(
              effectiveClipDur,
              singleClipReversed ? 'reverse' : 'normal',
              false,
              singleClipSpeed,
              singleClipFadeIn,
              singleClipFadeOut,
              primaryClipMeta?.opacity,
              primaryClipMeta?.keyframes,
              undefined,
              false,
              singleClipSpeedRamp,
              {
                animIn: primaryClipMeta?.animIn ?? options.animIn,
                animInDurationSec:
                  primaryClipMeta?.animInDurationSec ?? Number(options.animInDurationSec || 0.6),
                animOut: primaryClipMeta?.animOut ?? options.animOut,
                animOutDurationSec:
                  primaryClipMeta?.animOutDurationSec ?? Number(options.animOutDurationSec || 0.6),
                animCombo: primaryClipMeta?.animCombo ?? options.animCombo,
                animComboIntensity:
                  primaryClipMeta?.animComboIntensity ?? Number(options.animComboIntensity || 75),
              }
            );
            const segAf = keepAudio
              ? buildAudioChain(
                  effectiveClipDur,
                  singleClipReversed,
                  effectiveSingleVol,
                  singleClipAudioSpeed,
                  singleClipFadeIn,
                  singleClipFadeOut,
                  willMixExternalAudio
                )
              : [];
            const segRampAudio = keepAudio
              ? buildRampAudioGraph({
                  sourceDur: effectiveClipDur,
                  ramp: singleClipSpeedRamp,
                  baseSpeed: singleClipSpeed ?? speed,
                  reversed: singleClipReversed,
                  volumePctOverride: effectiveSingleVol,
                  fadeInSec: singleClipFadeIn,
                  fadeOutSec: singleClipFadeOut,
                  deferMasterDsp: willMixExternalAudio,
                  volumeKeyframes: primaryClipMeta?.audioVolumeKeyframes,
                  pan: primaryClipMeta?.audioPan,
                  preservePitch: primaryClipMeta?.preservePitch !== false,
                })
              : null;
            const gSeg = attachAudioComplex(complex, segAf, keepAudio, segRampAudio);
            const rcSeg = await execFfmpegWithWatchdog(
              ffmpeg,
              [
                ...seekArgs,
                '-filter_complex',
                gSeg.fullComplex,
                '-map',
                `[${outPad}]`,
                ...gSeg.audioMapArgs,
                ...(keepAudio ? ['-c:a', 'aac', '-b:a', audioBitrate] : []),
                '-pix_fmt',
                'yuv420p',
                '-c:v',
                'libx264',
                '-preset',
                'ultrafast',
                '-crf',
                crf,
                '-y',
                segName,
              ],
              {signal, stage: 'single_loop_seg', recentLogs: studioLogTail}
            );
            if (signal?.aborted) throw new Error('Cancelled');
            if (rcSeg !== 0) {
              failStudioStage('single_loop_seg', 'Video segmenti hazırlanamadı.', rcSeg);
            }

            beginStudioPass(
              studioMaxRatio,
              plannedMainEnd,
              ffMsg('Video döngüsü birleştiriliyor', 'Merging video loop'),
              Math.max(0.5, effectiveClipDur * loopCount)
            );
            const rcLoop = await execFfmpegWithWatchdog(
              ffmpeg,
              [
                '-stream_loop',
                String(loopCount - 1),
                '-i',
                segName,
                ...(outFmt === 'webm'
                  ? ['-c:v', 'libvpx', '-b:v', '1.5M', ...(keepAudio ? ['-c:a', 'libvorbis'] : ['-an'])]
                  : ['-c', 'copy']),
                ...faststartArgs,
                '-y',
                outFile,
              ],
              {signal, stage: 'single_loop_concat', recentLogs: studioLogTail}
            );
            if (signal?.aborted) throw new Error('Cancelled');
            if (rcLoop !== 0) {
              failStudioStage('single_loop_concat', 'Video döngüsü oluşturulamadı.', rcLoop);
            }
          } else {
            const mode = isBoomerang ? 'boomerang' : singleClipReversed ? 'reverse' : 'normal';
            const {complex, outPad} = buildVideoComplexGraph(
              effectiveClipDur,
              mode,
              isGif,
              singleClipSpeed,
              singleClipFadeIn,
              singleClipFadeOut,
              primaryClipMeta?.opacity,
              primaryClipMeta?.keyframes,
              undefined,
              false,
              singleClipSpeedRamp,
              {
                animIn: primaryClipMeta?.animIn ?? options.animIn,
                animInDurationSec:
                  primaryClipMeta?.animInDurationSec ?? Number(options.animInDurationSec || 0.6),
                animOut: primaryClipMeta?.animOut ?? options.animOut,
                animOutDurationSec:
                  primaryClipMeta?.animOutDurationSec ?? Number(options.animOutDurationSec || 0.6),
                animCombo: primaryClipMeta?.animCombo ?? options.animCombo,
                animComboIntensity:
                  primaryClipMeta?.animComboIntensity ?? Number(options.animComboIntensity || 75),
              },
              primaryClipMeta
                ? {
                    colorGrading: primaryClipMeta.colorGrading,
                    cropBox: primaryClipMeta.cropBox,
                    rotateDeg: primaryClipMeta.rotateDeg,
                    flipH: primaryClipMeta.flipH,
                    flipV: primaryClipMeta.flipV,
                    vfx: primaryClipMeta.vfx,
                    blendMode: primaryClipMeta.blendMode,
                    mask: primaryClipMeta.mask,
                    cubeLutVfs: clipLutVfsMap.get(primaryClipMeta) ?? null,
                  }
                : undefined
            );
            const afList = keepAudio
              ? buildAudioChain(
                  effectiveClipDur,
                  singleClipReversed,
                  effectiveSingleVol,
                  singleClipAudioSpeed,
                  singleClipFadeIn,
                  singleClipFadeOut,
                  willMixExternalAudio,
                  {
                    preservePitch: primaryClipMeta ? primaryClipMeta.preservePitch !== false : true,
                    pan: primaryClipMeta?.audioPan,
                    volumeKeyframes: primaryClipMeta?.audioVolumeKeyframes,
                  }
                )
              : [];
            const mainRampAudio = keepAudio
              ? buildRampAudioGraph({
                  sourceDur: effectiveClipDur,
                  ramp: singleClipSpeedRamp,
                  baseSpeed: singleClipSpeed ?? speed,
                  reversed: singleClipReversed,
                  volumePctOverride: effectiveSingleVol,
                  fadeInSec: singleClipFadeIn,
                  fadeOutSec: singleClipFadeOut,
                  deferMasterDsp: willMixExternalAudio,
                  volumeKeyframes: primaryClipMeta?.audioVolumeKeyframes,
                  pan: primaryClipMeta?.audioPan,
                  preservePitch: primaryClipMeta?.preservePitch !== false,
                })
              : null;
            const gMain = attachAudioComplex(complex, afList, keepAudio, mainRampAudio);
            let mainComplex = gMain.fullComplex;
            let mainOutPad = outPad;
            const fusedExtraInputs: string[] = [];
            const needsFusedStage =
              canFuseSinglePass &&
              (hasTimelineFxClips || hasMaskPng || timedTextOverlays.length > 0 || hasWatermarkPng);
            if (needsFusedStage) {
              const fusedLines: string[] = [mainComplex];
              fusedLines.push(`[${mainOutPad}]setpts=PTS-STARTPTS[vfusedpts]`);
              mainOutPad = 'vfusedpts';

              if (hasTimelineFxClips) {
                parsedFxClips.forEach((fxClip, fxIdx) => {
                  const adjStart = mapTimelineSecToExportSec(fxClip.timelineStart);
                  const adjEnd = Math.max(
                    adjStart + 0.05,
                    mapTimelineSecToExportSec(fxClip.timelineStart + fxClip.durationSec)
                  );
                  const enableExpr = `between(t,${adjStart.toFixed(3)},${adjEnd.toFixed(3)})`;
                  const preFilters = buildVisualFxPreFilters(
                    fxClip.effectId,
                    fxClip.intensity,
                    enableExpr
                  );
                  if (preFilters.length > 0) {
                    const nextPad = `fused_fxc_pre_${fxIdx}`;
                    fusedLines.push(`[${mainOutPad}]${preFilters.join(',')}[${nextPad}]`);
                    mainOutPad = nextPad;
                  }
                  mainOutPad = appendVisualFxPostPasses(
                    fusedLines,
                    mainOutPad,
                    fxClip.effectId,
                    fxClip.intensity,
                    `fused_fxc${fxIdx}_`,
                    enableExpr,
                    {outW, outH}
                  );
                });
              }

              if (hasMaskPng || timedTextOverlays.length > 0 || hasWatermarkPng) {
                mainOutPad = appendMaskTextWatermarkChain({
                  basePad: mainOutPad,
                  startInputIdx: 1,
                  inputsOut: fusedExtraInputs,
                  chainsOut: fusedLines,
                  applyMask: hasMaskPng,
                  applyWatermark: hasWatermarkPng,
                  batch: timedTextOverlays,
                  tag: 'fused',
                  animFps: targetFps > 0 ? targetFps : 30,
                });
              }

              mainComplex = fusedLines.join(';');
              fusedFxAndOverlaysInMain = true;
            }
            beginStudioPass(
              0.08,
              plannedMainEnd,
              ffMsg('Video kodlanıyor', 'Encoding video'),
              Math.max(0.5, effectiveClipDur / Math.max(0.25, singleClipSpeed ?? speed ?? 1))
            );

            const codecArgs = isGif
              ? []
              : outFmt === 'webm'
                ? [
                    '-c:v',
                    'libvpx',
                    '-b:v',
                    '1.8M',
                    '-crf',
                    crf,
                    ...(keepAudio ? ['-c:a', 'libvorbis'] : []),
                  ]
                : [
                    ...buildH264VideoEncodeArgs(hasDownstreamVideoPass),
                    ...(keepAudio ? ['-c:a', 'aac', '-b:a', audioBitrate] : []),
                  ];

            const rc = await execStudioFfmpeg(
              [
                ...seekArgs,
                ...fusedExtraInputs,
                '-filter_complex',
                mainComplex,
                '-map',
                `[${mainOutPad}]`,
                ...gMain.audioMapArgs,
                ...codecArgs,
                ...faststartArgs,
                '-y',
                outFile,
              ],
              !hasDownstreamVideoPass && !isGif && outFmt !== 'webm',
              'single_main_encode'
            );
            if (signal?.aborted) throw new Error('Cancelled');
            if (rc !== 0) {
              failStudioStage('single_main_encode', 'Video düzenlemesi dışa aktarılamadı.', rc);
            }
          }
        }

        // Track active VFS output filename across multi-pass stages to avoid 3x RAM readFile+writeFile copies
        let currentFile = outFile;
        const advanceCurrentFile = async (nextFile: string) => {
          const prevFile = currentFile;
          currentFile = nextFile;
          if (prevFile !== nextFile) {
            await cleanupVfsFiles(ffmpeg, [prevFile]);
          }
        };

        // Real Multi-Layer V2–V5 Overlay / Picture-in-Picture & Overlapping Normal Layer Compositing Pass
        if (!isGif && v2OverlaySegments.length > 0) {
          const [pipStart, pipEnd] = getPostPassRange('pip');
          beginStudioPass(
            pipStart,
            pipEnd,
            ffMsg('Üst video / PiP katmanları analiz ediliyor', 'Analyzing overlay / PiP layers'),
            Math.max(0.5, totalDur)
          );
          const expExportPipAudio = options.expExportPipAudio !== '0';
          const pipInputs: string[] = ['-i', currentFile];
          const pipChains: string[] = [];
          const pipAudioPads: string[] = [];
          let curVidPad = '0:v';

          v2OverlaySegments.forEach((ov, ovIdx) => {
            const ovMeta = mediaVfsMap.get(ov.mediaId);
            const ovSrc = ovMeta?.vfsName ?? inName;
            const ovHasAudio = ovMeta?.hasAudio ?? info.hasAudio;
            const ovDur = Math.max(0.1, Number((ov.sourceEnd - ov.sourceStart).toFixed(3)));
            const ovTimelineDur = ov.isFreezeFrame
              ? ovDur
              : ovDur /
                (ov.speedRamp && ov.speedRamp !== 'none'
                  ? getSpeedRampProfile(ov.speedRamp, ov.speed).avgSpeed
                  : ov.speed);
            const isFullFrame = Boolean(ov.fullFrameOverlay);
            const rect = ov.pipRect ?? {x: 0.62, y: 0.06, w: 0.34, h: 0.34};
            const pipW = isFullFrame ? outW : makeEven(Math.max(48, Math.round(outW * rect.w)));
            const pipH = isFullFrame ? outH : makeEven(Math.max(48, Math.round(outH * rect.h)));
            const pipX = isFullFrame ? 0 : Math.max(0, Math.min(outW - pipW, Math.round(outW * rect.x)));
            const pipY = isFullFrame ? 0 : Math.max(0, Math.min(outH - pipH, Math.round(outH * rect.y)));
            const startT = mapTimelineSecToExportSec(ov.timelineStart);
            const endT = Number((startT + ovTimelineDur).toFixed(3));
            const alpha = Math.min(1, Math.max(0.05, ov.opacity / 100)).toFixed(2);
            const inpIdx = ovIdx + 1;

            pipInputs.push(
              ...(ov.sourceStart > 0.03 ? ['-ss', String(ov.sourceStart)] : []),
              '-t',
              ov.isFreezeFrame ? '0.25' : String(ovDur),
              '-i',
              ovSrc
            );
            const speedExpr =
              !ov.isFreezeFrame && Math.abs(ov.speed - 1) > 0.01
                ? `${(1 / ov.speed).toFixed(3)}*(PTS-STARTPTS)`
                : 'PTS-STARTPTS';

            if (isFullFrame) {
              const pfx = `ov${ovIdx}_`;
              const ovKfs = ov.keyframes ?? [];
              const ovKfZoomVals = ovKfs.map((item) => Math.max(1, item.zoom || 1));
              const hasOvAnimKfZoom =
                ovKfs.length >= 2 && Math.max(...ovKfZoomVals) - Math.min(...ovKfZoomVals) > 0.03;
              const ovStaticZoom = hasOvAnimKfZoom
                ? zoom
                : ovKfs.length > 0
                  ? Math.max(zoom, ovKfZoomVals.reduce((s, v) => s + v, 0) / ovKfZoomVals.length)
                  : zoom;
              const ovPre = buildPreFilters(ovStaticZoom, true);
              let ovCurPad = `${inpIdx}:v`;
              if (ovPre.length > 0) {
                pipChains.push(`[${ovCurPad}]${ovPre.join(',')}[${pfx}pre]`);
                ovCurPad = `${pfx}pre`;
              }

              if (targetRatio && fitMode === 'blur') {
                pipChains.push(`[${ovCurPad}]split=2[${pfx}fgsrc][${pfx}bgsrc]`);
                pipChains.push(
                  `[${pfx}bgsrc]scale=${outW}:${outH}:force_original_aspect_ratio=increase,crop=${outW}:${outH},setsar=1,boxblur=14:2[${pfx}bgblur]`
                );
                pipChains.push(
                  `[${pfx}fgsrc]scale=${outW}:${outH}:force_original_aspect_ratio=decrease,pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:black,setsar=1[${pfx}fgfit]`
                );
                pipChains.push(`[${pfx}bgblur][${pfx}fgfit]overlay=(W-w)/2:(H-h)/2[${pfx}framed]`);
                ovCurPad = `${pfx}framed`;
              } else if (targetRatio && fitMode === 'pad') {
                pipChains.push(
                  `[${ovCurPad}]scale=${outW}:${outH}:force_original_aspect_ratio=decrease,pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:black,setsar=1[${pfx}framed]`
                );
                ovCurPad = `${pfx}framed`;
              } else {
                const cropSteps: string[] = [];
                if (targetRatio && !hasCustomCropBox) {
                  if (cropAspect === '1:1') cropSteps.push("crop='trunc(min(iw,ih)/2)*2':'trunc(min(ih,iw)/2)*2'");
                  else if (cropAspect === '16:9')
                    cropSteps.push("crop='trunc(min(iw,ih*16/9)/2)*2':'trunc(min(ih,iw*9/16)/2)*2'");
                  else if (cropAspect === '9:16')
                    cropSteps.push("crop='trunc(min(iw,ih*9/16)/2)*2':'trunc(min(ih,iw*16/9)/2)*2'");
                  else if (cropAspect === '4:5')
                    cropSteps.push("crop='trunc(min(iw,ih*4/5)/2)*2':'trunc(min(ih,iw*5/4)/2)*2'");
                  else if (cropAspect === '3:4')
                    cropSteps.push("crop='trunc(min(iw,ih*3/4)/2)*2':'trunc(min(ih,iw*4/3)/2)*2'");
                }
                cropSteps.push(`scale=${outW}:${outH}:force_original_aspect_ratio=decrease`);
                cropSteps.push(`pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:black`);
                cropSteps.push('setsar=1');
                pipChains.push(`[${ovCurPad}]${cropSteps.join(',')}[${pfx}framed]`);
                ovCurPad = `${pfx}framed`;
              }

              if (!hasTimelineFxClips && visualFx && visualFx !== 'none') {
                ovCurPad = appendVisualFxPostPasses(
                  pipChains,
                  ovCurPad,
                  visualFx,
                  visualFxIntensity,
                  `${pfx}vfx_`,
                  undefined,
                  {outW, outH}
                );
              }

              const ovTimeVar = buildSourceToTimelineExpr(
                Math.max(0.05, ovDur),
                ov.speed,
                ov.speedRamp,
                ov.reversed
              );

              if (hasOvAnimKfZoom) {
                const zoomExpr = buildPiecewiseLerpExpr(ovKfs, (k) => Math.max(1, k.zoom || 1), ovTimeVar);
                pipChains.push(
                  `[${ovCurPad}]scale=w='trunc(${outW}*(${zoomExpr})/2)*2':h='trunc(${outH}*(${zoomExpr})/2)*2':eval=frame,crop=${outW}:${outH}:(iw-ow)/2:(ih-oh)/2[${pfx}kfzoom]`
                );
                ovCurPad = `${pfx}kfzoom`;
              }

              if (ovKfs.some((k) => Math.abs(k.rotation) > 0.5)) {
                const rotDegExpr = buildPiecewiseLerpExpr(ovKfs, (k) => k.rotation, ovTimeVar);
                pipChains.push(`[${ovCurPad}]rotate='(${rotDegExpr})*PI/180':fillcolor=black[${pfx}kfrot]`);
                ovCurPad = `${pfx}kfrot`;
              }

              const hasOvKfPos = ovKfs.some((k) => Math.abs(k.posX) > 0.05 || Math.abs(k.posY) > 0.05);
              const hasOvPan = Math.abs(canvasPosX) > 0.3 || Math.abs(canvasPosY) > 0.3;
              if (hasOvPan || hasOvKfPos) {
                const basePxX = Math.round((canvasPosX / 100) * outW);
                const basePxY = Math.round((canvasPosY / 100) * outH);
                const xExpr = hasOvKfPos
                  ? `${basePxX}+(${buildPiecewiseLerpExpr(ovKfs, (k) => (k.posX / 100) * outW, ovTimeVar)})`
                  : String(basePxX);
                const yExpr = hasOvKfPos
                  ? `${basePxY}+(${buildPiecewiseLerpExpr(ovKfs, (k) => (k.posY / 100) * outH, ovTimeVar)})`
                  : String(basePxY);
                pipChains.push(`color=c=black:s=${outW}x${outH}[${pfx}panbg]`);
                pipChains.push(`[${pfx}panbg][${ovCurPad}]overlay=x='${xExpr}':y='${yExpr}':shortest=1[${pfx}panout]`);
                ovCurPad = `${pfx}panout`;
              }

              const ovPostOps: string[] = [];
              if (ov.isFreezeFrame) {
                ovPostOps.push(
                  'trim=duration=0.1',
                  'setpts=PTS-STARTPTS',
                  `tpad=stop_mode=clone:stop_duration=${ovTimelineDur.toFixed(3)}`,
                  `trim=duration=${ovTimelineDur.toFixed(3)}`
                );
              } else {
                ovPostOps.push(`setpts=${speedExpr}`);
                if (ov.reversed) ovPostOps.push('reverse');
              }

              const ovSortedKfs = [...ovKfs].sort((a, b) => a.timeOffsetSec - b.timeOffsetSec);
              const ovKfOps = ovSortedKfs.map((k) => (Number.isFinite(k.opacity) ? k.opacity : 100));
              let effAlpha = alpha;
              if (ovSortedKfs.length >= 2 && Math.max(...ovKfOps) - Math.min(...ovKfOps) > 12) {
                for (let ki = 0; ki < ovSortedKfs.length - 1; ki++) {
                  const a = ovSortedKfs[ki];
                  const b = ovSortedKfs[ki + 1];
                  const opA = Number.isFinite(a.opacity) ? a.opacity : 100;
                  const opB = Number.isFinite(b.opacity) ? b.opacity : 100;
                  const dt = Math.max(0.12, b.timeOffsetSec - a.timeOffsetSec);
                  if (opB - opA >= 20) {
                    ovPostOps.push(`fade=t=in:st=${Math.max(0, a.timeOffsetSec).toFixed(3)}:d=${dt.toFixed(3)}`);
                  } else if (opA - opB >= 20) {
                    ovPostOps.push(`fade=t=out:st=${Math.max(0, a.timeOffsetSec).toFixed(3)}:d=${dt.toFixed(3)}`);
                  }
                }
              } else if (ovSortedKfs.length > 0) {
                const avgOp = ovKfOps.reduce((s, v) => s + v, 0) / ovKfOps.length;
                effAlpha = Math.min(1, Math.max(0.05, avgOp / 100)).toFixed(2);
              }
              if (ov.fadeInSec > 0.05) {
                const dIn = Math.min(ov.fadeInSec, Math.max(0.15, ovTimelineDur * 0.45));
                ovPostOps.push(`fade=t=in:st=0:d=${dIn.toFixed(2)}`);
              }
              if (ov.fadeOutSec > 0.05 && ovTimelineDur > 0.25) {
                const dOut = Math.min(ov.fadeOutSec, Math.max(0.15, ovTimelineDur * 0.45));
                if (ovTimelineDur > dOut * 1.4) {
                  ovPostOps.push(`fade=t=out:st=${Math.max(0, ovTimelineDur - dOut).toFixed(2)}:d=${dOut.toFixed(2)}`);
                }
              }
              const ovFilterStr = buildColorFilterPresetStr(ov.colorFilter);
              if (ovFilterStr) {
                ovPostOps.push(ovFilterStr);
              }
              if (chromaKeyEnabled) {
                ovPostOps.push(`colorkey=${chromaKeyColor}:${chromaKeySim.toFixed(2)}:0.1`);
              }
              ovPostOps.push(
                'format=rgba',
                `colorchannelmixer=aa=${effAlpha}`
              );
              const ovMaskFilter = buildClipMaskAlphaFilter(ov.mask);
              if (ovMaskFilter) {
                ovPostOps.push(ovMaskFilter);
              }
              ovPostOps.push(`setpts=PTS+${startT}/TB`);
              pipChains.push(`[${ovCurPad}]${ovPostOps.join(',')}[pip${ovIdx}]`);
            } else {
              // [Roadmap Stage 2 #1, #2, #5] Full PiP parity: per-clip rotate/flip, color/LUT/chromaKey, speedRamp, keyframes, clip animations & blend modes
              const pfx = `pip${ovIdx}_`;
              const pipPreOps: string[] = [];
              if (ov.rotateDeg === 90) pipPreOps.push('transpose=1');
              else if (ov.rotateDeg === 180) pipPreOps.push('transpose=2,transpose=2');
              else if (ov.rotateDeg === 270) pipPreOps.push('transpose=2');
              if (ov.flipH) pipPreOps.push('hflip');
              if (ov.flipV) pipPreOps.push('vflip');
              pipPreOps.push(
                `scale=${pipW}:${pipH}:force_original_aspect_ratio=increase`,
                `crop=${pipW}:${pipH}`,
                'setsar=1'
              );
              if (ov.colorGrading || clipLutVfsMap.has(ov)) {
                pipPreOps.push(...buildColorGradeFilters(ov.colorGrading, clipLutVfsMap.get(ov) ?? null));
              }
              const pipFilterStr = buildColorFilterPresetStr(ov.colorFilter);
              if (pipFilterStr) {
                pipPreOps.push(pipFilterStr);
              }
              let pipCurPad = `${pfx}base`;
              pipChains.push(`[${inpIdx}:v]${pipPreOps.join(',')}[${pipCurPad}]`);

              // SpeedRamp or constant speed / freeze frame
              if (ov.isFreezeFrame) {
                pipChains.push(
                  `[${pipCurPad}]trim=duration=0.1,setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=${ovTimelineDur.toFixed(3)},trim=duration=${ovTimelineDur.toFixed(3)}[${pfx}spd]`
                );
                pipCurPad = `${pfx}spd`;
              } else if (ov.speedRamp && ov.speedRamp !== 'none' && ovDur >= 0.45) {
                const {s1, s2, s3} = getSpeedRampProfile(ov.speedRamp, ov.speed);
                const t1 = Number((ovDur / 3).toFixed(3));
                const t2 = Number(((ovDur * 2) / 3).toFixed(3));
                pipChains.push(`[${pipCurPad}]split=3[${pfx}sr1][${pfx}sr2][${pfx}sr3]`);
                pipChains.push(
                  `[${pfx}sr1]trim=start=0:end=${t1},setpts=(PTS-STARTPTS)*${(1 / s1).toFixed(4)}[${pfx}sro1]`
                );
                pipChains.push(
                  `[${pfx}sr2]trim=start=${t1}:end=${t2},setpts=(PTS-STARTPTS)*${(1 / s2).toFixed(4)}[${pfx}sro2]`
                );
                pipChains.push(
                  `[${pfx}sr3]trim=start=${t2},setpts=(PTS-STARTPTS)*${(1 / s3).toFixed(4)}[${pfx}sro3]`
                );
                pipChains.push(
                  `[${pfx}sro1][${pfx}sro2][${pfx}sro3]concat=n=3:v=1:a=0${ov.reversed ? ',reverse' : ''}[${pfx}spd]`
                );
                pipCurPad = `${pfx}spd`;
              } else {
                pipChains.push(
                  `[${pipCurPad}]setpts=${speedExpr}${ov.reversed ? ',reverse' : ''}[${pfx}spd]`
                );
                pipCurPad = `${pfx}spd`;
              }

              // PiP Keyframes (zoom / rotation / opacity)
              const pipKfs = ov.keyframes ?? [];
              if (pipKfs.length > 0) {
                const pipZVals = pipKfs.map((k) => Math.min(3, Math.max(0.5, k.zoom || 1)));
                if (pipKfs.length >= 2 && Math.max(...pipZVals) - Math.min(...pipZVals) > 0.03) {
                  const zExpr = buildPiecewiseLerpExpr(
                    pipKfs,
                    (k) => Math.min(3, Math.max(0.5, k.zoom || 1)),
                    't'
                  );
                  pipChains.push(
                    `[${pipCurPad}]scale=w='max(32,trunc(${pipW}*(${zExpr})/2)*2)':h='max(32,trunc(${pipH}*(${zExpr})/2)*2)':eval=frame[${pfx}kfz]`
                  );
                  pipCurPad = `${pfx}kfz`;
                }
                if (pipKfs.some((k) => Math.abs(k.rotation) > 0.5)) {
                  const rExpr = buildPiecewiseLerpExpr(pipKfs, (k) => k.rotation, 't');
                  pipChains.push(
                    `[${pipCurPad}]format=rgba,rotate='(${rExpr})*PI/180':fillcolor=0x00000000[${pfx}kfr]`
                  );
                  pipCurPad = `${pfx}kfr`;
                }
              }

              // PiP Clip Animations (IN / OUT / COMBO)
              const hasPipAnim =
                (ov.animIn && ov.animIn !== 'none') ||
                (ov.animOut && ov.animOut !== 'none') ||
                (ov.animCombo && ov.animCombo !== 'none');
              if (hasPipAnim) {
                pipCurPad = appendClipAnimationPasses(
                  pipChains,
                  pipCurPad,
                  {
                    animIn: ov.animIn,
                    animInDurationSec: ov.animInDurationSec,
                    animOut: ov.animOut,
                    animOutDurationSec: ov.animOutDurationSec,
                    animCombo: ov.animCombo,
                    animComboIntensity: ov.animComboIntensity,
                  },
                  ovTimelineDur
                );
              }

              const pipPostOps: string[] = [];
              if (ov.fadeInSec > 0.05) {
                const dIn = Math.min(ov.fadeInSec, Math.max(0.15, ovTimelineDur * 0.45));
                pipPostOps.push(`fade=t=in:st=0:d=${dIn.toFixed(2)}:alpha=1`);
              }
              if (ov.fadeOutSec > 0.05 && ovTimelineDur > 0.25) {
                const dOut = Math.min(ov.fadeOutSec, Math.max(0.15, ovTimelineDur * 0.45));
                if (ovTimelineDur > dOut * 1.4) {
                  pipPostOps.push(`fade=t=out:st=${Math.max(0, ovTimelineDur - dOut).toFixed(2)}:d=${dOut.toFixed(2)}:alpha=1`);
                }
              }
              const pipChromaOn =
                ov.vfx?.chromaKeyEnabled !== undefined ? Boolean(ov.vfx.chromaKeyEnabled) : chromaKeyEnabled;
              if (pipChromaOn) {
                const ckCol = (ov.vfx?.chromaKeyColor || options.chromaKeyColor || '#00FF00').replace('#', '0x');
                const ckSim = Math.min(
                  0.6,
                  Math.max(0.05, (Number(ov.vfx?.chromaKeySimilarity ?? options.chromaKeySimilarity) || 25) / 100)
                );
                pipPostOps.push(`colorkey=${ckCol}:${ckSim.toFixed(2)}:0.1`);
              }
              const sortedPipOpKfs = [...pipKfs].sort((a, b) => a.timeOffsetSec - b.timeOffsetSec);
              const pipOpVals = sortedPipOpKfs.map((k) => (Number.isFinite(k.opacity) ? k.opacity : 100));
              const hasAnimPipOpacity =
                sortedPipOpKfs.length >= 2 && Math.max(...pipOpVals) - Math.min(...pipOpVals) > 5;
              if (hasAnimPipOpacity) {
                const pipAlphaExpr = buildPiecewiseLerpExpr(
                  sortedPipOpKfs,
                  (k) => Math.max(0, Math.min(1, (Number.isFinite(k.opacity) ? k.opacity : 100) / 100)),
                  't'
                );
                pipPostOps.push(
                  'format=rgba',
                  `geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*(${pipAlphaExpr})'`
                );
              } else {
                const pipAvgOp =
                  pipKfs.length > 0
                    ? pipOpVals.reduce((s, v) => s + v, 0) / pipOpVals.length
                    : ov.opacity;
                const pipAlpha = Math.min(1, Math.max(0, pipAvgOp / 100)).toFixed(2);
                pipPostOps.push('format=rgba', `colorchannelmixer=aa=${pipAlpha}`);
              }
              const pipMaskFilter = buildClipMaskAlphaFilter(ov.mask);
              if (pipMaskFilter) {
                pipPostOps.push(pipMaskFilter);
              }
              pipPostOps.push(`setpts=PTS+${startT}/TB`);
              pipChains.push(`[${pipCurPad}]${pipPostOps.join(',')}[pip${ovIdx}]`);
            }
            const nextPad = `vcomp${ovIdx}`;
            const ovBlend = ov.blendMode && ov.blendMode !== 'normal' ? ov.blendMode : null;
            if (ovBlend && isFullFrame) {
              const ffBlendMode =
                ovBlend === 'add' ? 'addition' : ovBlend;
              pipChains.push(
                `[${curVidPad}]format=yuv420p[bbase${ovIdx}]`
              );
              pipChains.push(
                `[pip${ovIdx}]format=yuv420p[btop${ovIdx}]`
              );
              pipChains.push(
                `[bbase${ovIdx}][btop${ovIdx}]blend=all_mode=${ffBlendMode}:all_opacity=${alpha}:enable='between(t,${startT},${endT})'[${nextPad}]`
              );
            } else {
              const pipKfsForPos = !isFullFrame ? ov.keyframes ?? [] : [];
              const hasPipKfPos = pipKfsForPos.some((k) => Math.abs(k.posX) > 0.05 || Math.abs(k.posY) > 0.05);
              const pipZValsForCenter = pipKfsForPos.map((k) => Math.min(3, Math.max(0.5, k.zoom || 1)));
              const hasPipKfZoom =
                pipKfsForPos.length >= 2 && Math.max(...pipZValsForCenter) - Math.min(...pipZValsForCenter) > 0.03;
              const zoomCenterX = hasPipKfZoom ? `+(${pipW}-w)/2` : '';
              const zoomCenterY = hasPipKfZoom ? `+(${pipH}-h)/2` : '';
              const xOverlayExpr =
                hasPipKfPos || hasPipKfZoom
                  ? `'${pipX}${zoomCenterX}${
                      hasPipKfPos
                        ? `+(${buildPiecewiseLerpExpr(pipKfsForPos, (k) => (k.posX / 100) * outW, `max(0,t-${startT.toFixed(3)})`)})`
                        : ''
                    }'`
                  : String(pipX);
              const yOverlayExpr =
                hasPipKfPos || hasPipKfZoom
                  ? `'${pipY}${zoomCenterY}${
                      hasPipKfPos
                        ? `+(${buildPiecewiseLerpExpr(pipKfsForPos, (k) => (k.posY / 100) * outH, `max(0,t-${startT.toFixed(3)})`)})`
                        : ''
                    }'`
                  : String(pipY);
              if (ovBlend && !isFullFrame) {
                const ffBlendMode = ovBlend === 'add' ? 'addition' : ovBlend;
                pipChains.push(`color=c=black@0.0:s=${outW}x${outH},format=rgba[bpzero${ovIdx}]`);
                pipChains.push(
                  `[bpzero${ovIdx}][pip${ovIdx}]overlay=x=${xOverlayExpr}:y=${yOverlayExpr}:enable='between(t,${startT},${endT})':eof_action=pass[bpplaced${ovIdx}]`
                );
                pipChains.push(`[bpplaced${ovIdx}]split=2[bprgb${ovIdx}][bpalpha_src${ovIdx}]`);
                pipChains.push(`[${curVidPad}]split=2[bporig${ovIdx}][bpforblend${ovIdx}]`);
                pipChains.push(`[bpforblend${ovIdx}]format=yuv420p[bpforblendy${ovIdx}]`);
                pipChains.push(`[bprgb${ovIdx}]format=yuv420p[bprgby${ovIdx}]`);
                pipChains.push(
                  `[bpforblendy${ovIdx}][bprgby${ovIdx}]blend=all_mode=${ffBlendMode}:all_opacity=1[bpblended${ovIdx}]`
                );
                pipChains.push(`[bpalpha_src${ovIdx}]alphaextract[bpmask${ovIdx}]`);
                pipChains.push(`[bpblended${ovIdx}]format=rgba[bpblendeda${ovIdx}]`);
                pipChains.push(`[bpblendeda${ovIdx}][bpmask${ovIdx}]alphamerge[bpmasked${ovIdx}]`);
                pipChains.push(
                  `[bporig${ovIdx}][bpmasked${ovIdx}]overlay=0:0:enable='between(t,${startT},${endT})'[${nextPad}]`
                );
              } else {
                pipChains.push(
                  `[${curVidPad}][pip${ovIdx}]overlay=x=${xOverlayExpr}:y=${yOverlayExpr}:enable='between(t,${startT},${endT})':eof_action=pass[${nextPad}]`
                );
              }
            }
            curVidPad = nextPad;

            // Experimental PiP / Upper-Layer Audio Mixing via adelay + amix (syncs speedRamp avgSpeed too!)
            if (
              expExportPipAudio &&
              !mute &&
              !(muteOriginalAudio && ov.audioTrackRow === 0) &&
              !isBoomerang &&
              !ov.isFreezeFrame &&
              !ov.muted &&
              ov.volume > 0 &&
              ovHasAudio
            ) {
              const masterFactor = Math.max(0, volumePct / 100);
              const effGain = Math.min(2.5, Math.max(0.02, (ov.volume / 100) * masterFactor));
              const delayMs = Math.max(0, Math.round(startT * 1000));
              const ovAudSpeed =
                ov.speedRamp && ov.speedRamp !== 'none'
                  ? getSpeedRampProfile(ov.speedRamp, ov.speed).avgSpeed
                  : ov.speed;
              const aChain: string[] = [
                'asetpts=PTS-STARTPTS',
                'aformat=sample_rates=48000:channel_layouts=stereo',
              ];
              const ovPan = buildStereoPanFilter(ov.audioPan);
              if (ovPan) aChain.push(ovPan);
              aChain.push(...buildAtempoChain(ovAudSpeed, ov.preservePitch !== false));
              if (ov.reversed) {
                aChain.push('areverse');
              }
              const ovVolExpr = buildVolumeEnvelopeExpr(ov.audioVolumeKeyframes, masterFactor);
              if (ovVolExpr) {
                aChain.push(`volume='${ovVolExpr}':eval=frame`);
              } else if (Math.abs(effGain - 1) > 0.01) {
                aChain.push(`volume=${effGain.toFixed(3)}`);
              }
              if (ov.fadeInSec > 0.05) {
                const dIn = Math.min(ov.fadeInSec, Math.max(0.15, ovTimelineDur * 0.45));
                aChain.push(`afade=t=in:st=0:d=${dIn.toFixed(2)}`);
              }
              if (ov.fadeOutSec > 0.05 && ovTimelineDur > ov.fadeOutSec * 1.4) {
                const dOut = Math.min(ov.fadeOutSec, Math.max(0.15, ovTimelineDur * 0.45));
                aChain.push(`afade=t=out:st=${Math.max(0, ovTimelineDur - dOut).toFixed(2)}:d=${dOut.toFixed(2)}`);
              }
              if (delayMs > 0) {
                aChain.push(`adelay=${delayMs}|${delayMs}`);
              }
              const aPad = `apip${ovIdx}`;
              pipChains.push(`[${inpIdx}:a]${aChain.join(',')}[${aPad}]`);
              pipAudioPads.push(`[${aPad}]`);
            }
          });

          const mixPipAudio = pipAudioPads.length > 0;
          if (mixPipAudio) {
            const allAudioPads: string[] = [];
            if (renderedHasAudio) {
              pipChains.push('[0:a:0]aformat=sample_rates=48000:channel_layouts=stereo[apipbase]');
              allAudioPads.push('[apipbase]');
            }
            allAudioPads.push(...pipAudioPads);
            if (allAudioPads.length === 1) {
              pipChains.push(`${allAudioPads[0]}alimiter=limit=0.95[apipmix]`);
            } else {
              const mixDurMode = renderedHasAudio ? 'first' : 'longest';
              pipChains.push(
                `${allAudioPads.join('')}amix=inputs=${allAudioPads.length}:duration=${mixDurMode}:dropout_transition=0:normalize=0,alimiter=limit=0.95[apipmix]`
              );
            }
          }

          const pipOut = `nle_pip_${outFile}`;
          tempFilesToClean.push(pipOut);
          const pipAudioCodecArgs = mixPipAudio
            ? outFmt === 'webm'
              ? ['-c:a', 'libvorbis']
              : ['-c:a', 'aac', '-ar', '48000', '-ac', '2', '-b:a', audioBitrate]
            : renderedHasAudio
              ? ['-c:a', 'copy']
              : ['-an'];
          const hasAfterPipPass =
            adjustmentLayerSegments.length > 0 ||
            parsedShapeClips.length > 0 ||
            hasTimelineFxClips ||
            hasMaskPng ||
            timedTextOverlays.length > 0 ||
            hasWatermarkPng ||
            (!isGif && outFmt !== 'webm' && preferredCodec === 'h265');
          const pipCodecArgs =
            outFmt === 'webm'
              ? ['-c:v', 'libvpx', '-b:v', '1.8M', ...pipAudioCodecArgs]
              : [...buildH264VideoEncodeArgs(hasAfterPipPass), ...pipAudioCodecArgs];

          const rcPip = await execStudioFfmpeg(
            [
              ...pipInputs,
              '-filter_complex',
              pipChains.join(';'),
              '-map',
              `[${curVidPad}]`,
              ...(mixPipAudio ? ['-map', '[apipmix]'] : renderedHasAudio ? ['-map', '0:a:0?'] : []),
              ...pipCodecArgs,
              ...faststartArgs,
              '-y',
              pipOut,
            ],
            !hasAfterPipPass && outFmt !== 'webm',
            'pip_overlay'
          );
          if (signal?.aborted) throw new Error('Cancelled');
          if (rcPip !== 0) {
            failStudioStage('pip_overlay', 'Üst video (PiP) katmanı dışa aktarma sırasında işlenemedi.', rcPip);
          }
          await advanceCurrentFile(pipOut);
          if (mixPipAudio) {
            renderedHasAudio = true;
          }
        }

        // [Roadmap Stage 2 #1] Adjustment Layer Composite Pass (applies color/LUT/VFX across timeline spans)
        if (!isGif && adjustmentLayerSegments.length > 0) {
          const [adjStart, adjEnd] = getPostPassRange('adj');
          beginStudioPass(
            adjStart,
            adjEnd,
            ffMsg('Ayar katmanı analiz ediliyor', 'Analyzing adjustment layer'),
            Math.max(0.5, totalDur)
          );
          const adjChains: string[] = [];
          let curAdjPad = '0:v';
          adjustmentLayerSegments.forEach((adj, adjIdx) => {
            const adjStart = mapTimelineSecToExportSec(adj.timelineStart);
            const adjDur = Math.max(0.1, adj.sourceEnd - adj.sourceStart);
            const adjEnd = Math.max(adjStart + 0.1, mapTimelineSecToExportSec(adj.timelineStart + adjDur));
            const enExpr = `between(t,${adjStart.toFixed(3)},${adjEnd.toFixed(3)})`;
            const adjFilters = buildColorGradeFilters(
              adj.colorGrading,
              clipLutVfsMap.get(adj) ?? null,
              adj.colorFilter
            );
            if (adjFilters.length > 0) {
              const splitA = `adja_${adjIdx}`;
              const splitB = `adjb_${adjIdx}`;
              const graded = `adjg_${adjIdx}`;
              const outP = `adjo_${adjIdx}`;
              adjChains.push(`[${curAdjPad}]split=2[${splitA}][${splitB}]`);
              adjChains.push(`[${splitB}]${adjFilters.join(',')}[${graded}]`);
              adjChains.push(`[${splitA}][${graded}]overlay=0:0:enable='${enExpr}'[${outP}]`);
              curAdjPad = outP;
            }
          });
          if (adjChains.length > 0) {
            const adjOut = `nle_adj_${outFile}`;
            tempFilesToClean.push(adjOut);
            const hasAfterAdj =
              parsedShapeClips.length > 0 ||
              hasTimelineFxClips ||
              hasMaskPng ||
              timedTextOverlays.length > 0 ||
              hasWatermarkPng ||
              (outFmt !== 'webm' && preferredCodec === 'h265');
            const adjCodec =
              outFmt === 'webm'
                ? ['-c:v', 'libvpx', '-b:v', '1.8M', ...(renderedHasAudio ? ['-c:a', 'copy'] : ['-an'])]
                : [...buildH264VideoEncodeArgs(hasAfterAdj), ...(renderedHasAudio ? ['-c:a', 'copy'] : ['-an'])];
            const rcAdj = await execStudioFfmpeg(
              [
                '-i',
                currentFile,
                '-filter_complex',
                adjChains.join(';'),
                '-map',
                `[${curAdjPad}]`,
                ...(renderedHasAudio ? ['-map', '0:a:0?'] : []),
                ...adjCodec,
                ...faststartArgs,
                '-y',
                adjOut,
              ],
              !hasAfterAdj && outFmt !== 'webm'
            );
            if (signal?.aborted) throw new Error('Cancelled');
            if (rcAdj === 0) await advanceCurrentFile(adjOut);
          }
        }

        // [Roadmap Stage 3B] Shape / Arrow / Regional Blur-Box & Pixelate-Box Censor Layer Pass
        if (!isGif && (parsedShapeClips.length > 0 || shapeOverlayPngs.length > 0)) {
          const [shpStart, shpEnd] = getPostPassRange('shape');
          beginStudioPass(
            shpStart,
            shpEnd,
            ffMsg('Şekil ve sansür katmanı analiz ediliyor', 'Analyzing shape & censor layer'),
            Math.max(0.5, totalDur)
          );
          const shpChains: string[] = [];
          const shpInputs: string[] = [];
          let nextShpInputIdx = 1;
          let curShpPad = '0:v';
          parsedShapeClips.forEach((shp, sIdx) => {
            const st = mapTimelineSecToExportSec(shp.timelineStart);
            const en = Math.max(st + 0.08, mapTimelineSecToExportSec(shp.timelineStart + shp.durationSec));
            const enExpr = `between(t,${st.toFixed(3)},${en.toFixed(3)})`;
            const bx = Math.max(0, Math.min(outW - 8, Math.round(shp.x * outW)));
            const by = Math.max(0, Math.min(outH - 8, Math.round(shp.y * outH)));
            const bw = makeEven(Math.max(16, Math.min(outW - bx, Math.round(shp.w * outW))));
            const bh = makeEven(Math.max(16, Math.min(outH - by, Math.round(shp.h * outH))));
            if (shp.shapeType === 'blur_box' || shp.shapeType === 'pixelate_box') {
              const sA = `shpa_${sIdx}`;
              const sB = `shpb_${sIdx}`;
              const sFx = `shpfx_${sIdx}`;
              const sOut = `shpo_${sIdx}`;
              const hasShpMotion = Boolean(shp.motionKeyframes && shp.motionKeyframes.length > 0);
              const shpLocalT = `max(0,t-${st.toFixed(3)})`;
              const bxExpr = hasShpMotion
                ? `'clip(round((${buildMotionAxisExpr(shp.motionKeyframes!, 'x', shpLocalT)})*${outW}-${Math.round(bw / 2)}),0,${Math.max(0, outW - bw)})'`
                : String(bx);
              const byExpr = hasShpMotion
                ? `'clip(round((${buildMotionAxisExpr(shp.motionKeyframes!, 'y', shpLocalT)})*${outH}-${Math.round(bh / 2)}),0,${Math.max(0, outH - bh)})'`
                : String(by);
              shpChains.push(`[${curShpPad}]split=2[${sA}][${sB}]`);
              if (shp.shapeType === 'blur_box') {
                const blurRadius = Math.max(4, Math.min(28, Math.round(shp.blurStrength || 14)));
                shpChains.push(
                  `[${sB}]crop=${bw}:${bh}:${bxExpr}:${byExpr},boxblur=${blurRadius}:2[${sFx}]`
                );
              } else {
                const div = Math.max(4, Math.min(24, Math.round((shp.blurStrength || 14) * 0.7)));
                const smW = makeEven(Math.max(4, Math.round(bw / div)));
                const smH = makeEven(Math.max(4, Math.round(bh / div)));
                shpChains.push(
                  `[${sB}]crop=${bw}:${bh}:${bxExpr}:${byExpr},scale=${smW}:${smH}:flags=neighbor,scale=${bw}:${bh}:flags=neighbor[${sFx}]`
                );
              }
              shpChains.push(
                `[${sA}][${sFx}]overlay=x=${bxExpr}:y=${byExpr}:enable='${enExpr}'[${sOut}]`
              );
              curShpPad = sOut;
            } else if (shp.shapeType === 'rect' && !shapeOverlayPngIds.has(shp.id)) {
              const hexCol = (shp.color || '#F43F5E').replace('#', '0x');
              const op = Math.max(0.1, Math.min(1, (shp.opacity || 90) / 100)).toFixed(2);
              const tParam = shp.filled ? 'fill' : String(Math.max(2, Math.round(shp.strokeWidth || 4)));
              const sOut = `shpo_${sIdx}`;
              shpChains.push(
                `[${curShpPad}]drawbox=x=${bx}:y=${by}:w=${bw}:h=${bh}:color=${hexCol}@${op}:t=${tParam}:enable='${enExpr}'[${sOut}]`
              );
              curShpPad = sOut;
            }
          });

          // [S1-05/S1-06] Composite rasterized vector shapes (rect, circle, arrow + rotation + motionKeyframes)
          shapeOverlayPngs.forEach((sov, pIdx) => {
            const st = mapTimelineSecToExportSec(sov.startSec);
            const en = Math.max(st + 0.08, mapTimelineSecToExportSec(sov.endSec));
            const enExpr = `between(t,${st.toFixed(3)},${en.toFixed(3)})`;
            const ovW = Math.max(2, makeEven(Math.round((sov.boxW / sov.canvasW) * outW)));
            const ovH = Math.max(2, makeEven(Math.round((sov.boxH / sov.canvasH) * outH)));
            shpInputs.push('-i', sov.vfsName);
            const inIdx = nextShpInputIdx++;
            const sScaled = `shppng_${pIdx}`;
            const sOut = `shppngo_${pIdx}`;
            shpChains.push(`[${inIdx}:v]scale=${ovW}:${ovH},format=rgba[${sScaled}]`);
            const hasMotion = Boolean(sov.motionKeyframes && sov.motionKeyframes.length > 0);
            const shpLocalT = `max(0,t-${st.toFixed(3)})`;
            const xExpr = hasMotion
              ? `'round((${buildMotionAxisExpr(sov.motionKeyframes!, 'x', shpLocalT)})*${outW}-${Math.round(ovW / 2)})'`
              : String(Math.round(sov.centerX * outW - ovW / 2));
            const yExpr = hasMotion
              ? `'round((${buildMotionAxisExpr(sov.motionKeyframes!, 'y', shpLocalT)})*${outH}-${Math.round(ovH / 2)})'`
              : String(Math.round(sov.centerY * outH - ovH / 2));
            shpChains.push(
              `[${curShpPad}][${sScaled}]overlay=x=${xExpr}:y=${yExpr}:enable='${enExpr}'[${sOut}]`
            );
            curShpPad = sOut;
          });

          if (shpChains.length > 0) {
            const shpOut = `nle_shp_${outFile}`;
            tempFilesToClean.push(shpOut);
            const hasAfterShp =
              hasTimelineFxClips ||
              hasMaskPng ||
              timedTextOverlays.length > 0 ||
              hasWatermarkPng ||
              (outFmt !== 'webm' && preferredCodec === 'h265');
            const shpCodec =
              outFmt === 'webm'
                ? ['-c:v', 'libvpx', '-b:v', '1.8M', ...(renderedHasAudio ? ['-c:a', 'copy'] : ['-an'])]
                : [...buildH264VideoEncodeArgs(hasAfterShp), ...(renderedHasAudio ? ['-c:a', 'copy'] : ['-an'])];
            const rcShp = await execStudioFfmpeg(
              [
                '-i',
                currentFile,
                ...shpInputs,
                '-filter_complex',
                shpChains.join(';'),
                '-map',
                `[${curShpPad}]`,
                ...(renderedHasAudio ? ['-map', '0:a:0?'] : []),
                ...shpCodec,
                ...faststartArgs,
                '-y',
                shpOut,
              ],
              !hasAfterShp && outFmt !== 'webm'
            );
            if (signal?.aborted) throw new Error('Cancelled');
            if (rcShp === 0) await advanceCurrentFile(shpOut);
          }
        }

        // Timeline FX Track Composite Pass (P2: stacked FxClips with exact timeline windows)
        // Real Timeline FX Channel Overlay Pass (only when not already fused into single_main_encode)
        if (!fusedFxAndOverlaysInMain && hasTimelineFxClips) {
          const [fxStart, fxEnd] = getPostPassRange('fx');
          beginStudioPass(
            fxStart,
            fxEnd,
            ffMsg('Görsel efekt katmanları analiz ediliyor', 'Analyzing visual FX layers'),
            Math.max(0.5, totalDur)
          );
          const fxChains: string[] = [];
          let curFxPad = '0:v';

          parsedFxClips.forEach((fxClip, fxIdx) => {
            const adjStart = mapTimelineSecToExportSec(fxClip.timelineStart);
            const adjEnd = Math.max(
              adjStart + 0.05,
              mapTimelineSecToExportSec(fxClip.timelineStart + fxClip.durationSec)
            );
            const enableExpr = `between(t,${adjStart.toFixed(3)},${adjEnd.toFixed(3)})`;
            const preFilters = buildVisualFxPreFilters(
              fxClip.effectId,
              fxClip.intensity,
              enableExpr
            );
            if (preFilters.length > 0) {
              const nextPad = `fxc_pre_${fxIdx}`;
              fxChains.push(`[${curFxPad}]${preFilters.join(',')}[${nextPad}]`);
              curFxPad = nextPad;
            }
            curFxPad = appendVisualFxPostPasses(
              fxChains,
              curFxPad,
              fxClip.effectId,
              fxClip.intensity,
              `fxc${fxIdx}_`,
              enableExpr,
              {outW, outH}
            );
          });

          if (fxChains.length > 0) {
            const fxOut = `nle_fx_${outFile}`;
            tempFilesToClean.push(fxOut);
            const hasAfterFx =
              hasMaskPng ||
              timedTextOverlays.length > 0 ||
              hasWatermarkPng ||
              (!isGif && outFmt !== 'webm' && preferredCodec === 'h265');
            const fxCodecArgs = isGif
              ? ['-an']
              : outFmt === 'webm'
                ? ['-c:v', 'libvpx', '-b:v', '1.8M', ...(renderedHasAudio ? ['-c:a', 'copy'] : ['-an'])]
                : [
                    ...buildH264VideoEncodeArgs(hasAfterFx),
                    ...(renderedHasAudio ? ['-c:a', 'copy'] : ['-an']),
                  ];
            const rcFx = await execStudioFfmpeg(
              [
                '-i',
                currentFile,
                '-filter_complex',
                fxChains.join(';'),
                '-map',
                `[${curFxPad}]`,
                ...(!isGif && renderedHasAudio ? ['-map', '0:a:0?'] : []),
                ...fxCodecArgs,
                ...faststartArgs,
                '-y',
                fxOut,
              ],
              !hasAfterFx && !isGif && outFmt !== 'webm',
              'timeline_fx'
            );
            if (signal?.aborted) throw new Error('Cancelled');
            if (rcFx !== 0) {
              failStudioStage('timeline_fx', 'Efekt kanalı dışa aktarma sırasında işlenemedi.', rcFx);
            }
            await advanceCurrentFile(fxOut);
          }
        }

        // Unified Mask + Animated Timed Captions/Text + Watermark Burn-in Pass (only when not already fused into single_main_encode)
        if (!fusedFxAndOverlaysInMain && (hasMaskPng || timedTextOverlays.length > 0 || hasWatermarkPng)) {
          const [txtStart, txtEnd] = getPostPassRange('text');
          beginStudioPass(
            txtStart,
            txtEnd,
            ffMsg('Metin, maske ve filigran birleştiriliyor', 'Merging text, mask & watermark'),
            Math.max(0.5, totalDur)
          );
          const batchSize = useNativeStudio ? 28 : 14;
          const batches: ParsedTimedTextOverlay[][] = [];
          for (let bi = 0; bi < timedTextOverlays.length; bi += batchSize) {
            batches.push(timedTextOverlays.slice(bi, bi + batchSize));
          }
          if (batches.length === 0) batches.push([]);
          const animFps = targetFps > 0 ? targetFps : 30;

          for (let bIdx = 0; bIdx < batches.length; bIdx++) {
            const batch = batches[bIdx];
            const applyMaskNow = hasMaskPng && bIdx === 0;
            const applyWatermarkNow = hasWatermarkPng && bIdx === batches.length - 1;
            const ovInputs: string[] = ['-i', currentFile];
            const ovChains: string[] = [];
            let curVidPad = appendMaskTextWatermarkChain({
              basePad: '0:v',
              startInputIdx: 1,
              inputsOut: ovInputs,
              chainsOut: ovChains,
              applyMask: applyMaskNow,
              applyWatermark: applyWatermarkNow,
              batch,
              tag: `b${bIdx}`,
              animFps,
            });

            if (isGif && bIdx === batches.length - 1) {
              ovChains.push(`[${curVidPad}]split[ga][gb];[ga]palettegen[gp];[gb][gp]paletteuse[vtxtout]`);
              curVidPad = 'vtxtout';
            }

            const txtOut = `nle_txtpass_${bIdx}_${outFile}`;
            tempFilesToClean.push(txtOut);
            const txtIsIntermediate =
              bIdx < batches.length - 1 || (!isGif && outFmt !== 'webm' && preferredCodec === 'h265');
            const txtCodecArgs = isGif
              ? ['-an']
              : outFmt === 'webm'
                ? ['-c:v', 'libvpx', '-b:v', '1.8M', ...(renderedHasAudio ? ['-c:a', 'copy'] : ['-an'])]
                : [
                    ...buildH264VideoEncodeArgs(txtIsIntermediate),
                    ...(renderedHasAudio ? ['-c:a', 'copy'] : ['-an']),
                  ];

            const rcTxt = await execStudioFfmpeg(
              [
                ...ovInputs,
                '-filter_complex',
                ovChains.join(';'),
                '-map',
                `[${curVidPad}]`,
                ...(!isGif && renderedHasAudio ? ['-map', '0:a:0?'] : []),
                ...txtCodecArgs,
                ...faststartArgs,
                '-y',
                txtOut,
              ],
              !txtIsIntermediate && !isGif && outFmt !== 'webm',
              `overlay_text_batch_${bIdx + 1}`
            );
            if (signal?.aborted) throw new Error('Cancelled');
            if (rcTxt !== 0) {
              failStudioStage(
                `overlay_text_batch_${bIdx + 1}`,
                'Metin, maske veya filigran katmanı dışa aktarma sırasında videoya işlenemedi.',
                rcTxt
              );
            }
            await advanceCurrentFile(txtOut);
          }
        }

        // Real Multi-Track External Audio Mixing Pass (Music + Voiceover + Ducking + Timeline Delay)
        if (!isGif && externalAudioClips.length > 0 && !mute) {
          const resolvedExtTracks: Array<{clip: ParsedExternalAudio; vfsName: string}> = [];
          for (let i = 0; i < externalAudioClips.length; i++) {
            const aClip = externalAudioClips[i];
            let aBlob: Blob | null = getAudioClipBlob(aClip.id)?.blob ?? null;
            if (!aBlob && aClip.blobUrl && aClip.blobUrl.startsWith('blob:')) {
              try {
                const res = await fetch(aClip.blobUrl);
                if (res.ok) aBlob = await res.blob();
              } catch {
                aBlob = null;
              }
            }
            if (!aBlob || aBlob.size < 64) continue;
            const extGuess = (aBlob.type || '').includes('mpeg')
              ? 'mp3'
              : (aBlob.type || '').includes('wav')
                ? 'wav'
                : (aBlob.type || '').includes('mp4')
                  ? 'm4a'
                  : 'webm';
            const vfsName = `nle_ext_aud_${i}.${extGuess}`;
            if (!useNativeStudio) {
              assertLocalFfmpegFileSize(aBlob, vfsName, true);
              await ffmpeg.writeFile(vfsName, await fetchFile(aBlob));
            } else if (ffmpeg.writeBlobDirect) {
              await ffmpeg.writeBlobDirect(vfsName, aBlob);
            }
            tempFilesToClean.push(vfsName);
            resolvedExtTracks.push({clip: aClip, vfsName});
          }

          if (resolvedExtTracks.length > 0) {
            const [audStart, audEnd] = getPostPassRange('audio');
            beginStudioPass(
              audStart,
              audEnd,
              ffMsg('Ses katmanları birleştiriliyor', 'Merging audio tracks'),
              Math.max(0.5, totalDur)
            );
            const mixedOut = `nle_mixed_${outFile}`;
            tempFilesToClean.push(mixedOut);

            const voWindows = resolvedExtTracks
              .filter((t) => t.clip.kind === 'voiceover')
              .map(({clip}) => {
                const st = mapTimelineSecToExportSec(clip.timelineStart);
                const rate = Math.min(4, Math.max(0.25, clip.playbackRate || 1));
                const dur = Math.max(0.2, Number(((clip.sourceEnd - clip.sourceStart) / rate).toFixed(3)));
                return {start: st, end: Number((st + dur).toFixed(3))};
              });
            const hasVoiceover = voWindows.length > 0;
            const voBetweenExpr = voWindows
              .map((w) => `between(t,${w.start.toFixed(2)},${w.end.toFixed(2)})`)
              .join('+');
            const mixInputs: string[] = ['-i', currentFile];
            const filterChains: string[] = [];
            const mixPadLabels: string[] = [];

            if (renderedHasAudio) {
              if (audioDuckingEnabled && hasVoiceover && voBetweenExpr) {
                filterChains.push(
                  `[0:a:0]aformat=sample_rates=48000:channel_layouts=stereo,volume='if(${voBetweenExpr},0.50,1.0)':eval=frame[amain]`
                );
              } else {
                filterChains.push(
                  `[0:a:0]aformat=sample_rates=48000:channel_layouts=stereo[amain]`
                );
              }
              mixPadLabels.push('[amain]');
            }

            resolvedExtTracks.forEach(({clip, vfsName}, idx) => {
              mixInputs.push('-i', vfsName);
              const inputIdx = idx + 1;
              const clipDur = Math.max(0.2, Number((clip.sourceEnd - clip.sourceStart).toFixed(3)));
              const adjStartSec = mapTimelineSecToExportSec(clip.timelineStart);
              const delayMs = Math.max(0, Math.round(adjStartSec * 1000));
              const masterFactor = Math.max(0, volumePct / 100);
              const baseGain = Math.min(2.5, Math.max(0.02, (clip.volume / 100) * masterFactor));
              const shouldDuckMusic =
                clip.kind === 'music' && (audioDuckingEnabled || clip.ducking);

              const chain: string[] = [
                `atrim=start=${clip.sourceStart.toFixed(3)}:duration=${clipDur.toFixed(3)}`,
                'asetpts=PTS-STARTPTS',
                'aformat=sample_rates=48000:channel_layouts=stereo',
              ];
              if (clip.noiseReduction) {
                chain.push('highpass=f=85,lowpass=f=11500');
              }
              if (Math.abs(clip.playbackRate - 1) > 0.01) {
                chain.push(...buildAtempoChain(clip.playbackRate, clip.preservePitch !== false));
              }
              const extPanFilter = buildStereoPanFilter(clip.pan);
              if (extPanFilter) chain.push(extPanFilter);
              const effClipDur = clipDur / clip.playbackRate;
              if (clip.fadeInSec > 0.05) {
                const dIn = Math.min(clip.fadeInSec, effClipDur * 0.45);
                chain.push(`afade=t=in:st=0:d=${dIn.toFixed(2)}`);
              }
              if (clip.fadeOutSec > 0.05 && effClipDur > clip.fadeOutSec * 1.2) {
                const dOut = Math.min(clip.fadeOutSec, effClipDur * 0.45);
                chain.push(`afade=t=out:st=${Math.max(0, effClipDur - dOut).toFixed(2)}:d=${dOut.toFixed(2)}`);
              }
              if (delayMs > 0) {
                chain.push(`adelay=${delayMs}|${delayMs}`);
              }
              // Apply volume (with volume envelope keyframes or dynamic time-windowed ducking during voiceover speech)
              const extVolEnv = buildVolumeEnvelopeExpr(clip.volumeKeyframes, masterFactor);
              if (extVolEnv) {
                chain.push(`volume='${extVolEnv}':eval=frame`);
              } else if (shouldDuckMusic && hasVoiceover && voBetweenExpr) {
                const duckedGain = (baseGain * 0.38).toFixed(3);
                chain.push(
                  `volume='if(${voBetweenExpr},${duckedGain},${baseGain.toFixed(3)})':eval=frame`
                );
              } else if (shouldDuckMusic && renderedHasAudio) {
                chain.push(`volume=${(baseGain * 0.55).toFixed(3)}`);
              } else {
                chain.push(`volume=${baseGain.toFixed(3)}`);
              }
              const pad = `aext${idx}`;
              filterChains.push(`[${inputIdx}:a]${chain.join(',')}[${pad}]`);
              mixPadLabels.push(`[${pad}]`);
            });

            // Apply Master Bus DSP (EQ, Compressor, Limiter) across the complete mixed audio bus
            const masterBusDsp = buildMasterDspFilters();
            if (!masterBusDsp.some((f) => f.startsWith('alimiter'))) {
              masterBusDsp.push('alimiter=limit=0.95');
            }
            const busDspSuffix = masterBusDsp.join(',');
            const padSuffix = renderedHasAudio ? '' : ',apad';
            if (mixPadLabels.length === 1) {
              filterChains.push(`${mixPadLabels[0]}${busDspSuffix}${padSuffix}[amixed]`);
            } else {
              const amixDuration = renderedHasAudio ? 'first' : 'longest';
              filterChains.push(
                `${mixPadLabels.join('')}amix=inputs=${mixPadLabels.length}:duration=${amixDuration}:dropout_transition=2:normalize=0,${busDspSuffix}${padSuffix}[amixed]`
              );
            }

            const mixAudioCodecArgs =
              outFmt === 'webm'
                ? ['-c:a', 'libvorbis']
                : ['-c:a', 'aac', '-ar', '48000', '-ac', '2', '-b:a', audioBitrate];

            const rcMix = await execFfmpegWithWatchdog(
              ffmpeg,
              [
                ...mixInputs,
                '-filter_complex',
                filterChains.join(';'),
                '-map',
                '0:v:0',
                '-map',
                '[amixed]',
                '-c:v',
                'copy',
                ...mixAudioCodecArgs,
                '-shortest',
                ...faststartArgs,
                '-y',
                mixedOut,
              ],
              {signal, stage: 'audio_mix', recentLogs: studioLogTail}
            );
            if (signal?.aborted) throw new Error('Cancelled');
            if (rcMix !== 0) {
              failStudioStage('audio_mix', 'Harici ses/müzik katmanı miksajı tamamlanamadı.', rcMix);
            }
            await advanceCurrentFile(mixedOut);
          }
        }

        // [Roadmap Stage 3B] In/Out Range Trim Pass when user marked an export sub-range
        if (inOutEnabled && inOutEndSec > inOutStartSec + 0.15) {
          const [ioStart, ioEnd] = getPostPassRange('inout');
          beginStudioPass(
            ioStart,
            ioEnd,
            ffMsg('Seçili aralık birleştiriliyor', 'Merging selected range'),
            Math.max(0.5, inOutEndSec - inOutStartSec)
          );
          const rangeOut = `nle_range_${outFile}`;
          tempFilesToClean.push(rangeOut);
          const adjIn = mapTimelineSecToExportSec(inOutStartSec);
          const adjOut = Math.max(adjIn + 0.1, mapTimelineSecToExportSec(inOutEndSec));
          const rangeDur = Number((adjOut - adjIn).toFixed(3));
          const rcRange = await execStudioFfmpeg(
            [
              '-ss',
              adjIn.toFixed(3),
              '-i',
              currentFile,
              '-t',
              rangeDur.toFixed(3),
              '-c',
              'copy',
              '-avoid_negative_ts',
              'make_zero',
              ...faststartArgs,
              '-y',
              rangeOut,
            ],
            false,
            'in_out_range'
          );
          if (signal?.aborted) throw new Error('Cancelled');
          if (rcRange === 0) {
            await advanceCurrentFile(rangeOut);
          } else {
            await cleanupVfsFiles(ffmpeg, [rangeOut]);
          }
        }

        // [Roadmap Stage 1 #3] Optional H.265 (HEVC) Final Codec Pass with explicit user notice on H.264 fallback
        if (!isGif && outFmt !== 'webm' && preferredCodec === 'h265') {
          const [hevcStart, hevcEnd] = getPostPassRange('hevc');
          beginStudioPass(
            hevcStart,
            hevcEnd,
            ffMsg('H.265 (HEVC) sonlandırılıyor', 'Finalizing H.265 (HEVC)'),
            Math.max(0.5, totalDur)
          );
          const hevcOut = `nle_hevc_${outFile}`;
          tempFilesToClean.push(hevcOut);
          const rcHevc = await execFfmpegWithWatchdog(
            ffmpeg,
            [
              '-i',
              currentFile,
              '-pix_fmt',
              'yuv420p',
              '-c:v',
              'libx265',
              '-preset',
              encoderPreset,
              '-crf',
              crf,
              ...(outFmt === 'mp4' || outFmt === 'mov' ? ['-tag:v', 'hvc1'] : []),
              '-c:a',
              'copy',
              ...faststartArgs,
              '-y',
              hevcOut,
            ],
            {signal, stage: 'h265_final', recentLogs: studioLogTail}
          );
          if (signal?.aborted) throw new Error('Cancelled');
          if (rcHevc === 0) {
            await advanceCurrentFile(hevcOut);
          } else {
            await cleanupVfsFiles(ffmpeg, [hevcOut]);
            exportQualityNotice = ffMsg(
              'H.265 (HEVC) kodlayıcı bu cihazda kullanılamadı; video yüksek uyumluluklu H.264 olarak dışa aktarıldı.',
              'H.265 (HEVC) encoder is unavailable on this device; exported as widely compatible H.264 instead.'
            );
          }
        }

        // Stage 3/3 (Kaydetme): emit saving step and yield one paint frame before reading output blob
        emitStudioProgress(
          Math.max(studioMaxRatio, 0.95),
          ffMsg('Video kaydediliyor…', 'Saving video…'),
          true
        );
        await new Promise((r) => setTimeout(r, 40));

        const directOutBlob = ffmpeg.readBlobDirect ? await ffmpeg.readBlobDirect(currentFile) : null;
        if (directOutBlob && directOutBlob.size > 0) {
          emitStudioProgress(
            0.99,
            ffMsg(
              `Kaydediliyor · ${(directOutBlob.size / (1024 * 1024)).toFixed(1)} MB`,
              `Saving · ${(directOutBlob.size / (1024 * 1024)).toFixed(1)} MB`
            ),
            true
          );
          return [{name: outFile, blob: directOutBlob, qualityNotice: exportQualityNotice}];
        }
        const outData = await ffmpeg.readFile(currentFile);
        const uint8 = outData instanceof Uint8Array ? new Uint8Array(outData) : new Uint8Array();
        if (uint8.byteLength === 0) {
          failStudioStage('final_output_read', 'Dışa aktarılan video dosyası boş (0 bayt) oluşturuldu.', 1);
        }
        emitStudioProgress(
          0.99,
          ffMsg(
            `Kaydediliyor · ${(uint8.byteLength / (1024 * 1024)).toFixed(1)} MB`,
            `Saving · ${(uint8.byteLength / (1024 * 1024)).toFixed(1)} MB`
          ),
          true
        );
        return [
          {
            name: outFile,
            blob: new Blob([uint8], {type: mimeFromExt(outFmt)}),
            qualityNotice: exportQualityNotice,
          },
        ];
      } finally {
        ffmpeg.off('log', studioLogHandler);
        ffmpeg.off('progress', progressHandler);
      }
    } finally {
      signal?.removeEventListener('abort', onAbortSpecial);
      await cleanupVfsFiles(ffmpeg, tempFilesToClean);
    }
  }

  const batchOutputs: Array<{name: string; blob: Blob}> = [];
  const usedOutNames = new Set<string>();

  for (let fileIdx = 0; fileIdx < files.length; fileIdx++) {
    if (signal?.aborted) throw new Error('Cancelled');
    const curFile = files[fileIdx];
    const curExt = safeExt(curFile, curFile.kind === 'audio' ? 'mp3' : 'mp4');
    const curInName = `input_${fileIdx}.${curExt}`;
    const stepPrefix = files.length > 1 ? `(${fileIdx + 1}/${files.length}) ${curFile.name}` : curFile.name;
    const baseProgress = 0.1 + (fileIdx / files.length) * 0.88;
    const progressSpan = 0.88 / files.length;

    let outName = `${curFile.baseName}-morph.${curExt}`;
    let args: string[] = [];

    switch (toolId) {
      case 'video_convert': {
        const targetFmt = (options.format || 'mp4').toLowerCase();
        const crf = options.quality || '24';
        const isGifInput = curExt === 'gif';
        outName = `${curFile.baseName}.${targetFmt}`;
        if (targetFmt === 'gif') {
          // E·Y12: Cap default Video->GIF to first 5s, 10fps, 400px width (configurable via options) to avoid 40MB bloat
          const gifDur = Math.max(1, Math.min(15, Number(options.duration || '5') || 5));
          const gifFps = Math.max(5, Math.min(20, Number(options.fps || '10') || 10));
          const gifWidth = Math.max(240, Math.min(640, Number(options.width || '400') || 400));
          outName = `${curFile.baseName}-${gifDur}s.gif`;
          args = [
            '-i',
            curInName,
            '-t',
            String(gifDur),
            '-vf',
            `fps=${gifFps},scale=${gifWidth}:-2:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128[p];[s1][p]paletteuse=dither=bayer`,
            '-loop',
            '0',
            '-y',
            outName,
          ];
        } else if (targetFmt === 'webp') {
          const webpDur = Math.max(1, Math.min(8, Number(options.duration || '8') || 8));
          outName = `${curFile.baseName}-${webpDur}s.webp`;
          args = [
            '-i',
            curInName,
            '-t',
            String(webpDur),
            '-vf',
            "fps=12,scale='min(480,iw)':-2:flags=lanczos",
            '-c:v',
            'libwebp',
            '-lossless',
            '0',
            '-q:v',
            '70',
            '-loop',
            '0',
            '-an',
            '-y',
            outName,
          ];
        } else if (['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'opus'].includes(targetFmt)) {
          args = buildAudioEncodeArgs(curInName, targetFmt, outName);
        } else if (targetFmt === 'webm') {
          args = isGifInput
            ? [
                '-i',
                curInName,
                '-vf',
                'scale=trunc(iw/2)*2:trunc(ih/2)*2',
                '-pix_fmt',
                'yuv420p',
                '-c:v',
                'libvpx',
                '-b:v',
                '1M',
                '-crf',
                crf,
                '-an',
                '-y',
                outName,
              ]
            : [
                '-i',
                curInName,
                '-map',
                '0:v:0',
                '-map',
                '0:a:0?',
                '-c:v',
                'libvpx',
                '-b:v',
                '1M',
                '-crf',
                crf,
                '-c:a',
                'libvorbis',
                '-y',
                outName,
              ];
        } else if (targetFmt === 'avi') {
          args = [
            '-i',
            curInName,
            '-map',
            '0:v:0',
            '-map',
            '0:a:0?',
            '-vf',
            'scale=trunc(iw/2)*2:trunc(ih/2)*2',
            '-c:v',
            'mpeg4',
            '-q:v',
            '5',
            '-c:a',
            'libmp3lame',
            '-y',
            outName,
          ];
        } else {
          args = [
            '-i',
            curInName,
            '-map',
            '0:v:0',
            ...(isGifInput ? [] : ['-map', '0:a:0?']),
            '-vf',
            'scale=trunc(iw/2)*2:trunc(ih/2)*2',
            '-pix_fmt',
            'yuv420p',
            '-c:v',
            'libx264',
            '-preset',
            'ultrafast',
            '-crf',
            crf,
            ...(isGifInput ? ['-an'] : ['-c:a', 'aac']),
            ...(targetFmt === 'mov' || targetFmt === 'mp4' ? ['-movflags', '+faststart'] : []),
            '-y',
            outName,
          ];
        }
        break;
      }
      case 'video_extract_audio': {
        const targetFmt = (options.format || 'mp3').toLowerCase();
        outName = `${curFile.baseName}.${targetFmt}`;
        args = buildAudioEncodeArgs(curInName, targetFmt, outName);
        break;
      }
      case 'video_compress': {
        const preset = options.preset || 'ultrafast';
        const resNum = Number(String(options.resolution || '').replace(/[^\d]/g, ''));
        const targetMbNum = Number(options.targetMb);
        if (Number.isFinite(targetMbNum) && targetMbNum > 0) {
          let probedDur = await probeVideoDurationLite(curFile.file);
          if (!(probedDur > 0) && ffmpegInstance && ffmpegInstance.loaded) {
            try {
              assertLocalFfmpegFileSize(curFile.file, curFile.file.name);
              await ffmpegInstance.writeFile(curInName, await fetchFile(curFile.file));
              const info = await probeStreamInfo(
                ffmpegInstance as unknown as StudioFfmpegLike,
                curInName
              );
              probedDur = info.durationSec;
            } catch {
              // fallback to 60s inside computeTargetMbVideoPlan
            } finally {
              await ffmpegInstance.deleteFile(curInName).catch(() => {});
            }
          }
          const plan = computeTargetMbVideoPlan(targetMbNum, probedDur);
          const explicitRes =
            Number.isFinite(resNum) && resNum >= 240 && resNum <= 2160 ? resNum : null;
          const effectiveRes =
            explicitRes && plan.autoScaleHeight
              ? Math.min(explicitRes, plan.autoScaleHeight)
              : (explicitRes ?? plan.autoScaleHeight ?? 0);
          const scaleFilter =
            effectiveRes >= 240 && effectiveRes <= 2160
              ? `scale='if(gte(iw,ih),-2,min(iw,${effectiveRes}))':'if(gte(iw,ih),min(ih,${effectiveRes}),-2)',scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1`
              : 'scale=trunc(iw/2)*2:trunc(ih/2)*2';
          outName = `${curFile.baseName}-${Math.round(plan.targetMb)}mb.mp4`;
          args = [
            '-i',
            curInName,
            '-vf',
            scaleFilter,
            '-pix_fmt',
            'yuv420p',
            '-c:v',
            'libx264',
            '-preset',
            preset,
            '-b:v',
            `${plan.videoKbps}k`,
            '-maxrate',
            `${plan.maxrateKbps}k`,
            '-bufsize',
            `${plan.bufsizeKbps}k`,
            '-c:a',
            'aac',
            '-b:a',
            `${plan.audioKbps}k`,
            '-movflags',
            '+faststart',
            '-y',
            outName,
          ];
          break;
        }
        const crf = options.crf || options.quality || '28';
        const scaleFilter =
          Number.isFinite(resNum) && resNum >= 240 && resNum <= 2160
            ? `scale='if(gte(iw,ih),-2,min(iw,${resNum}))':'if(gte(iw,ih),min(ih,${resNum}),-2)',scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1`
            : 'scale=trunc(iw/2)*2:trunc(ih/2)*2';
        outName = `${curFile.baseName}-compressed.mp4`;
        args = [
          '-i',
          curInName,
          '-vf',
          scaleFilter,
          '-pix_fmt',
          'yuv420p',
          '-c:v',
          'libx264',
          '-preset',
          preset,
          '-crf',
          crf,
          '-c:a',
          'aac',
          '-movflags',
          '+faststart',
          '-y',
          outName,
        ];
        break;
      }
      case 'video_storyboard': {
        const targetFmt = (options.format || 'jpg').toLowerCase() === 'png' ? 'png' : 'jpg';
        const probedDur = await probeVideoDurationLite(curFile.file);
        const sampleFps =
          probedDur > 0 ? Math.max(0.05, Math.min(16, 16 / probedDur)) : 1;
        outName = `${curFile.baseName}-storyboard.${targetFmt}`;
        args = [
          '-i',
          curInName,
          '-vf',
          `fps=${sampleFps.toFixed(4)},scale=320:-1:flags=lanczos,tile=4x4`,
          '-frames:v',
          '1',
          ...(targetFmt === 'jpg' ? ['-q:v', '3'] : []),
          '-y',
          outName,
        ];
        break;
      }
      case 'video_compat_fix': {
        outName = `${curFile.baseName}-whatsapp-compat.mp4`;
        args = [
          '-i',
          curInName,
          '-map',
          '0:v:0',
          '-map',
          '0:a:0?',
          '-vf',
          'scale=trunc(iw/2)*2:trunc(ih/2)*2',
          '-c:v',
          'libx264',
          '-profile:v',
          'high',
          '-level',
          '4.0',
          '-pix_fmt',
          'yuv420p',
          '-vsync',
          'cfr',
          '-r',
          '30',
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          '-ac',
          '2',
          '-movflags',
          '+faststart',
          '-y',
          outName,
        ];
        break;
      }
      case 'video_mute': {
        const canCopy = curExt === 'mp4' || curExt === 'mov' || curExt === 'm4v' || curExt === 'webm';
        outName = `${curFile.baseName}-muted.${curExt === 'webm' ? 'webm' : 'mp4'}`;
        args = canCopy
          ? ['-i', curInName, '-c:v', 'copy', '-an', '-y', outName]
          : [
              '-i',
              curInName,
              '-vf',
              'scale=trunc(iw/2)*2:trunc(ih/2)*2',
              '-pix_fmt',
              'yuv420p',
              '-c:v',
              'libx264',
              '-preset',
              'ultrafast',
              '-an',
              '-movflags',
              '+faststart',
              '-y',
              outName,
            ];
        break;
      }
      case 'video_trim': {
        outName = `${curFile.baseName}-trimmed.mp4`;
        const startRaw = options.start?.trim() || '0';
        const endRaw = options.end?.trim();
        const startSecNum = parseTimestampToSeconds(startRaw);
        const endSecNum = endRaw ? parseTimestampToSeconds(endRaw) : 0;
        const durationSec = endRaw && endSecNum > startSecNum ? Number((endSecNum - startSecNum).toFixed(3)) : 0;
        args = [
          '-ss',
          String(startSecNum),
          '-i',
          curInName,
          ...(durationSec > 0 ? ['-t', String(durationSec)] : []),
          '-vf',
          'scale=trunc(iw/2)*2:trunc(ih/2)*2',
          '-pix_fmt',
          'yuv420p',
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-c:a',
          'aac',
          '-y',
          outName,
        ];
        break;
      }
      case 'video_crop': {
        outName = `${curFile.baseName}-cropped.mp4`;
        const aspect = options.aspect || '1:1';
        let expr = "crop='trunc(min(iw,ih)/2)*2':'trunc(min(iw,ih)/2)*2'";
        if (aspect === '16:9') expr = "crop='trunc(min(iw,ih*16/9)/2)*2':'trunc(min(ih,iw*9/16)/2)*2'";
        if (aspect === '9:16') expr = "crop='trunc(min(iw,ih*9/16)/2)*2':'trunc(min(ih,iw*16/9)/2)*2'";
        if (aspect === '4:5') expr = "crop='trunc(min(iw,ih*4/5)/2)*2':'trunc(min(ih,iw*5/4)/2)*2'";
        args = [
          '-i',
          curInName,
          '-vf',
          expr,
          '-pix_fmt',
          'yuv420p',
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-c:a',
          'aac',
          '-y',
          outName,
        ];
        break;
      }
      case 'video_rotate': {
        outName = `${curFile.baseName}-rotated.mp4`;
        const mode = options.rotateMode || '90';
        let vf = 'transpose=1';
        if (mode === '180') vf = 'transpose=1,transpose=1';
        if (mode === '270') vf = 'transpose=2';
        if (mode === 'hflip') vf = 'hflip';
        if (mode === 'vflip') vf = 'vflip';
        args = [
          '-i',
          curInName,
          '-vf',
          `${vf},scale=trunc(iw/2)*2:trunc(ih/2)*2`,
          '-pix_fmt',
          'yuv420p',
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-c:a',
          'aac',
          '-y',
          outName,
        ];
        break;
      }
      case 'video_speed': {
        outName = `${curFile.baseName}-speed.mp4`;
        const speed = Math.min(2, Math.max(0.5, Number(options.speed) || 1.5));
        const setpts = (1 / speed).toFixed(3);
        let hasAudio = false;
        if (hasNativeFfmpeg() && !(ffmpegInstance && ffmpegInstance.loaded)) {
          const info = await probeVideoHasAudioLite(curFile.file);
          hasAudio = info.hasAudio;
        } else {
          const ffmpeg = await ensureWasmFfmpeg();
          assertLocalFfmpegFileSize(curFile.file, curFile.file.name);
          await ffmpeg.writeFile(curInName, await fetchFile(curFile.file));
          try {
            const info = await probeStreamInfo(ffmpeg, curInName);
            hasAudio = info.hasAudio;
          } finally {
            await ffmpeg.deleteFile(curInName).catch(() => {});
          }
        }
        args = [
          '-i',
          curInName,
          '-filter:v',
          `setpts=${setpts}*PTS,scale=trunc(iw/2)*2:trunc(ih/2)*2`,
          ...(hasAudio ? ['-filter:a', `atempo=${speed}`, '-c:a', 'aac'] : ['-an']),
          '-pix_fmt',
          'yuv420p',
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-y',
          outName,
        ];
        break;
      }
      case 'video_reverse': {
        outName = `${curFile.baseName}-reversed.mp4`;
        let hasAudio = false;
        let durationSec = 0;
        if (hasNativeFfmpeg() && !(ffmpegInstance && ffmpegInstance.loaded)) {
          const info = await probeVideoHasAudioLite(curFile.file);
          hasAudio = info.hasAudio;
          durationSec = info.durationSec;
        } else {
          const ffmpeg = await ensureWasmFfmpeg();
          assertLocalFfmpegFileSize(curFile.file, curFile.file.name);
          await ffmpeg.writeFile(curInName, await fetchFile(curFile.file));
          try {
            const info = await probeStreamInfo(ffmpeg, curInName);
            hasAudio = info.hasAudio;
            durationSec = info.durationSec;
          } finally {
            await ffmpeg.deleteFile(curInName).catch(() => {});
          }
        }
        // Guard against WASM OOM: ffmpeg's reverse filter buffers decoded frames in RAM
        const maxReverseSec = 20;
        const willTruncate = durationSec > maxReverseSec;
        if (willTruncate) {
          // Surface the safety cap in the output name instead of silently shortening the clip
          outName = `${curFile.baseName}-reversed-${maxReverseSec}s.mp4`;
        }
        const capArgs = willTruncate ? ['-t', String(maxReverseSec)] : [];
        args = [
          '-i',
          curInName,
          ...capArgs,
          '-vf',
          'reverse,scale=trunc(iw/2)*2:trunc(ih/2)*2',
          ...(hasAudio ? ['-af', 'areverse', '-c:a', 'aac'] : ['-an']),
          '-pix_fmt',
          'yuv420p',
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-y',
          outName,
        ];
        break;
      }
      case 'video_boomerang': {
        const boomSec = Math.min(20, Math.max(2, Number(options.duration) || 8));
        outName = `${curFile.baseName}-boomerang-${boomSec}s-muted.mp4`;
        args = [
          '-i',
          curInName,
          '-t',
          String(boomSec),
          '-filter_complex',
          '[0:v]scale=trunc(iw/2)*2:trunc(ih/2)*2,split[f][r];[r]reverse[rv];[f][rv]concat=n=2:v=1:a=0[outv]',
          '-map',
          '[outv]',
          '-an',
          '-pix_fmt',
          'yuv420p',
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-y',
          outName,
        ];
        break;
      }
      case 'video_loop': {
        const loops = Math.min(6, Math.max(2, Number(options.loopCount) || 2));
        outName = `${curFile.baseName}-loop-${loops}x.mp4`;
        args = [
          '-stream_loop',
          String(loops - 1),
          '-i',
          curInName,
          '-vf',
          'scale=trunc(iw/2)*2:trunc(ih/2)*2',
          '-pix_fmt',
          'yuv420p',
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-c:a',
          'aac',
          '-y',
          outName,
        ];
        break;
      }
      case 'audio_convert': {
        const targetFmt = (options.format || 'mp3').toLowerCase();
        if (targetFmt === 'mp4') {
          outName = `${curFile.baseName}-video.mp4`;
          args = [
            '-f',
            'lavfi',
            '-i',
            'color=c=0x101D31:s=1280x720:r=24',
            '-i',
            curInName,
            '-filter_complex',
            '[1:a]showwaves=s=1280x260:mode=cline:colors=0xF0788A[sw];[0:v][sw]overlay=0:230[v]',
            '-map',
            '[v]',
            '-map',
            '1:a',
            '-c:v',
            'libx264',
            '-preset',
            'ultrafast',
            '-c:a',
            'aac',
            '-shortest',
            '-y',
            outName,
          ];
        } else {
          outName = `${curFile.baseName}.${targetFmt}`;
          args = buildAudioEncodeArgs(curInName, targetFmt, outName);
        }
        break;
      }
      case 'audio_normalize': {
        const outExt = resolveAudioOutExt(curExt);
        outName = `${curFile.baseName}-normalized.${outExt}`;
        args = buildAudioEncodeArgs(curInName, outExt, outName, ['-af', 'loudnorm=I=-14:TP=-1.5:LRA=11']);
        break;
      }
      case 'audio_trim': {
        const outExt = resolveAudioOutExt(curExt);
        outName = `${curFile.baseName}-trimmed.${outExt}`;
        const startRaw = options.start?.trim() || '0';
        const endRaw = options.end?.trim();
        const startSecNum = parseTimestampToSeconds(startRaw);
        const endSecNum = endRaw ? parseTimestampToSeconds(endRaw) : 0;
        const durationSec = endRaw && endSecNum > startSecNum ? Number((endSecNum - startSecNum).toFixed(3)) : 0;
        const baseEncode = buildAudioEncodeArgs(
          curInName,
          outExt,
          outName,
          durationSec > 0 ? ['-t', String(durationSec)] : []
        );
        args = ['-ss', String(startSecNum), ...baseEncode];
        break;
      }
      case 'audio_speed': {
        const mode = options.audioSpeedMode || '1.25';
        const outExt = resolveAudioOutExt(curExt);
        outName = `${curFile.baseName}-${mode === 'slowed' ? 'slowed' : mode === 'nightcore' ? 'nightcore' : 'tempo'}.${outExt}`;
        let af = 'atempo=1.25';
        if (mode === '0.75') af = 'atempo=0.75';
        else if (mode === '1.5') af = 'atempo=1.5';
        else if (mode === '2') af = 'atempo=2.0';
        else if (mode === 'slowed' || mode === 'nightcore') {
          const factor = mode === 'slowed' ? 0.86 : 1.22;
          af = `aresample=44100,asetrate=44100*${factor},aresample=44100`;
        }
        args = buildAudioEncodeArgs(curInName, outExt, outName, ['-af', af]);
        break;
      }
      case 'audio_fade': {
        const fadeD = Math.min(15, Math.max(0.5, Number(options.fadeSec) || 2));
        const outExt = resolveAudioOutExt(curExt);
        outName = `${curFile.baseName}-fade.${outExt}`;
        let dur = 0;
        if (hasNativeFfmpeg() && !(ffmpegInstance && ffmpegInstance.loaded)) {
          dur = await probeAudioDurationLite(curFile.file);
        } else {
          const ffmpeg = await ensureWasmFfmpeg();
          assertLocalFfmpegFileSize(curFile.file, curFile.file.name);
          await ffmpeg.writeFile(curInName, await fetchFile(curFile.file));
          try {
            const info = await probeStreamInfo(ffmpeg, curInName);
            dur = info.durationSec;
          } finally {
            await ffmpeg.deleteFile(curInName).catch(() => {});
          }
        }
        const outStart = dur > fadeD * 2 ? Math.max(0.5, Number((dur - fadeD).toFixed(2))) : 0;
        const af =
          outStart > 0
            ? `afade=t=in:st=0:d=${fadeD},afade=t=out:st=${outStart}:d=${fadeD}`
            : `afade=t=in:st=0:d=${fadeD},areverse,afade=t=in:st=0:d=${fadeD},areverse`;
        args = buildAudioEncodeArgs(curInName, outExt, outName, ['-af', af]);
        break;
      }
      case 'audio_reverse': {
        const outExt = resolveAudioOutExt(curExt);
        outName = `${curFile.baseName}-reversed.${outExt}`;
        args = buildAudioEncodeArgs(curInName, outExt, outName, ['-af', 'areverse']);
        break;
      }
      case 'audio_channels': {
        const rawCh = (options.channels || 'mono').toString().trim().toLowerCase();
        let ch: '1' | '2';
        if (rawCh === 'stereo' || rawCh === '2') {
          ch = '2';
        } else if (rawCh === 'mono' || rawCh === '1') {
          ch = '1';
        } else {
          throw new Error(
            ffMsg(
              `Geçersiz kanal değeri: "${options.channels}". Yalnızca "mono" veya "stereo" desteklenir.`,
              `Invalid channel value: "${options.channels}". Only "mono" or "stereo" is supported.`
            )
          );
        }
        const outExt = resolveAudioOutExt(curExt);
        outName = `${curFile.baseName}-${ch === '1' ? 'mono' : 'stereo'}.${outExt}`;
        args = buildAudioEncodeArgs(curInName, outExt, outName, ['-ac', ch]);
        break;
      }
      case 'audio_to_video': {
        outName = `${curFile.baseName}-video.mp4`;
        args = [
          '-f',
          'lavfi',
          '-i',
          'color=c=0x101D31:s=1280x720:r=24',
          '-i',
          curInName,
          '-filter_complex',
          '[1:a]showwaves=s=1280x260:mode=cline:colors=0xF0788A[sw];[0:v][sw]overlay=0:230[v]',
          '-map',
          '[v]',
          '-map',
          '1:a',
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-c:a',
          'aac',
          '-shortest',
          '-y',
          outName,
        ];
        break;
      }
      case 'audio_bleep': {
        const outExt = resolveAudioOutExt(curExt);
        outName = `${curFile.baseName}-muted-range.${outExt}`;
        const sSec = parseTimestampToSeconds(options.start || '0');
        const eSec = Math.max(sSec + 0.2, parseTimestampToSeconds(options.end || String(sSec + 2)));
        args = buildAudioEncodeArgs(curInName, outExt, outName, [
          '-af',
          `volume=enable='between(t,${sSec},${eSec})':volume=0`,
        ]);
        break;
      }
      case 'convert': {
        const targetFmt = (options.format || options.targetFormat || 'mp4').toLowerCase();
        outName = `${curFile.baseName}.${targetFmt}`;
        if (['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac', 'opus'].includes(targetFmt)) {
          args = buildAudioEncodeArgs(curInName, targetFmt, outName);
        } else if (targetFmt === 'webm') {
          args = [
            '-i',
            curInName,
            '-map',
            '0:v:0',
            '-map',
            '0:a:0?',
            '-c:v',
            'libvpx',
            '-b:v',
            '1M',
            '-crf',
            options.crf || options.quality || '28',
            '-c:a',
            'libvorbis',
            '-y',
            outName,
          ];
        } else {
          args = [
            '-i',
            curInName,
            '-map',
            '0:v:0',
            '-map',
            '0:a:0?',
            '-vf',
            'scale=trunc(iw/2)*2:trunc(ih/2)*2',
            '-pix_fmt',
            'yuv420p',
            '-c:v',
            'libx264',
            '-preset',
            'ultrafast',
            '-crf',
            options.crf || options.quality || '26',
            '-c:a',
            'aac',
            ...(targetFmt === 'mov' || targetFmt === 'mp4' ? ['-movflags', '+faststart'] : []),
            '-y',
            outName,
          ];
        }
        break;
      }
      default:
        throw new Error(ffMsg(`Desteklenmeyen araç: ${toolId}`, `Unsupported tool: ${toolId}`));
    }

    // Deduplicate output filename when batching multiple files with identical basenames
    if (usedOutNames.has(outName)) {
      const dotIdx = outName.lastIndexOf('.');
      const stem = dotIdx > 0 ? outName.slice(0, dotIdx) : outName;
      const extPart = dotIdx > 0 ? outName.slice(dotIdx) : '';
      const uniqueName = `${stem}-${fileIdx + 1}${extPart}`;
      args = args.map((arg, idx) => (idx === args.length - 1 && arg === outName ? uniqueName : arg));
      outName = uniqueName;
    }
    usedOutNames.add(outName);

    onProgress(baseProgress, stepPrefix);
    const itemResults = await execSingle(
      ensureWasmFfmpeg,
      args,
      [{name: curInName, blob: curFile.file}],
      [outName],
      (r) => onProgress(baseProgress + r * progressSpan, stepPrefix),
      signal
    );
    batchOutputs.push(...itemResults);
  }

  return batchOutputs;
}

export {terminateFFmpegInstance};

export interface FfmpegRealCapabilities {
  loaded: boolean;
  versionLine: string;
  encoders: string[];
  decodersCount: number;
  measuredAt: string;
}

export async function inspectRealFfmpegCapabilities(
  signal?: AbortSignal
): Promise<FfmpegRealCapabilities> {
  if (signal?.aborted) throw new Error('Cancelled');
  return enqueueFfmpegJob(async () => {
    const ffmpeg = await getFFmpeg();
    const logs: string[] = [];
    const onLog = ({message}: {message: string}) => {
      if (logs.length < 400) logs.push(message);
    };
    ffmpeg.on('log', onLog);
    const onAbort = () => terminateFFmpegInstance();
    signal?.addEventListener('abort', onAbort, {once: true});
    try {
      await ffmpeg.exec(['-version']);
      const versionLine = logs.find((l) => /ffmpeg version/i.test(l)) || 'FFmpeg WASM Loaded';
      logs.length = 0;
      await ffmpeg.exec(['-encoders']);
      const encList: string[] = [];
      for (const line of logs) {
        const m = line.match(/^\s*[VAS\.][F\.][S\.][X\.][B\.][D\.]\s+([a-z0-9_]+)/i);
        if (m?.[1]) encList.push(m[1]);
      }
      logs.length = 0;
      await ffmpeg.exec(['-decoders']);
      let decodersCount = 0;
      for (const line of logs) {
        if (/^\s*[VAS\.][F\.][S\.][X\.][B\.][D\.]\s+[a-z0-9_]+/i.test(line)) {
          decodersCount += 1;
        }
      }
      return {
        loaded: Boolean(ffmpeg.loaded),
        versionLine: versionLine.trim(),
        encoders: encList.slice(0, 60),
        decodersCount,
        measuredAt: new Date().toISOString(),
      };
    } finally {
      ffmpeg.off('log', onLog);
      signal?.removeEventListener('abort', onAbort);
    }
  });
}

export interface FfmpegBenchResult {
  id: string;
  preset: 'x264_ultrafast' | 'x264_veryfast' | 'audio_mp3_sine' | 'gif_testsrc';
  ok: boolean;
  durationMs: number;
  outputBytes: number;
  codecUsed: string;
  cancelled?: boolean;
  error?: string;
  ts: string;
}

export async function runRealFfmpegBenchProbe(
  preset: 'x264_ultrafast' | 'x264_veryfast' | 'audio_mp3_sine' | 'gif_testsrc',
  onProgress?: (ratio: number) => void,
  signal?: AbortSignal
): Promise<FfmpegBenchResult> {
  const id = `ff_${Date.now().toString(36)}`;
  const started = performance.now();
  if (signal?.aborted) {
    return {
      id,
      preset,
      ok: false,
      durationMs: 0,
      outputBytes: 0,
      codecUsed: preset,
      cancelled: true,
      error: 'Cancelled',
      ts: new Date().toISOString(),
    };
  }

  return enqueueFfmpegJob(async () => {
    const ffmpeg = await getFFmpeg();
    const outName =
      preset === 'audio_mp3_sine'
        ? `bench_${id}.mp3`
        : preset === 'gif_testsrc'
          ? `bench_${id}.gif`
          : `bench_${id}.mp4`;

    const args =
      preset === 'audio_mp3_sine'
        ? ['-f', 'lavfi', '-i', 'sine=frequency=440:duration=1.2', '-c:a', 'libmp3lame', '-b:a', '128k', '-y', outName]
        : preset === 'gif_testsrc'
          ? ['-f', 'lavfi', '-i', 'testsrc=duration=0.8:size=240x180:rate=12', '-y', outName]
          : preset === 'x264_veryfast'
            ? [
                '-f',
                'lavfi',
                '-i',
                'testsrc=duration=1:size=320x240:rate=15',
                '-c:v',
                'libx264',
                '-preset',
                'veryfast',
                '-crf',
                '24',
                '-pix_fmt',
                'yuv420p',
                '-y',
                outName,
              ]
            : [
                '-f',
                'lavfi',
                '-i',
                'testsrc=duration=1:size=320x240:rate=15',
                '-c:v',
                'libx264',
                '-preset',
                'ultrafast',
                '-crf',
                '28',
                '-pix_fmt',
                'yuv420p',
                '-y',
                outName,
              ];

    const codecUsed =
      preset === 'audio_mp3_sine' ? 'libmp3lame' : preset === 'gif_testsrc' ? 'gif' : 'libx264';

    const progressHandler = ({progress}: {progress: number}) => {
      if (Number.isFinite(progress)) onProgress?.(Math.min(1, Math.max(0, progress)));
    };
    const onAbort = () => terminateFFmpegInstance();
    ffmpeg.on('progress', progressHandler);
    signal?.addEventListener('abort', onAbort, {once: true});

    try {
      await ffmpeg.exec(args);
      const outData = (await ffmpeg.readFile(outName)) as Uint8Array;
      const durationMs = Math.round(performance.now() - started);
      onProgress?.(1);
      return {
        id,
        preset,
        ok: true,
        durationMs,
        outputBytes: outData?.byteLength || 0,
        codecUsed,
        ts: new Date().toISOString(),
      };
    } catch (err) {
      const cancelled = Boolean(signal?.aborted);
      return {
        id,
        preset,
        ok: false,
        durationMs: Math.round(performance.now() - started),
        outputBytes: 0,
        codecUsed,
        cancelled,
        error: cancelled ? 'Cancelled' : err instanceof Error ? err.message : 'FFmpeg error',
        ts: new Date().toISOString(),
      };
    } finally {
      ffmpeg.off('progress', progressHandler);
      signal?.removeEventListener('abort', onAbort);
      await cleanupVfsFiles(ffmpeg, [outName]);
    }
  });
}

/**
 * [Roadmap Stage 3B] Automatic Scene Change (`scdet`) & Black Frame (`blackdetect`) detector.
 * Uses Android Native FFmpeg when available and falls back cleanly to WASM on Web.
 * Returns sorted split timestamps in seconds.
 */
export async function detectVideoSceneAndBlackFrames(
  file: PickedFile,
  mode: 'scene' | 'black',
  threshold = 12,
  onProgress?: (ratio: number) => void,
  signal?: AbortSignal
): Promise<number[]> {
  if (signal?.aborted) throw new Error('Cancelled');
  return enqueueFfmpegJob(async () => {
    const ext = safeExt(file, 'mp4');
    const inName = `detect_in.${ext}`;
    const filterExpr =
      mode === 'scene'
        ? `scdet=threshold=${Math.max(4, Math.min(40, Math.round(threshold)))},metadata=print:file=-`
        : `blackdetect=d=0.18:pix_th=${Math.max(0.05, Math.min(0.35, threshold / 100)).toFixed(2)}`;
    const args = ['-i', inName, '-vf', filterExpr, '-an', '-f', 'null', '-'];

    const timestamps: number[] = [];
    const parseLine = (line: string) => {
      if (mode === 'scene') {
        const m = line.match(/lavfi\.scd\.time[:=]\s*([0-9]+(?:\.[0-9]+)?)/i);
        if (m) {
          const t = Number(m[1]);
          if (Number.isFinite(t) && t > 0.25) timestamps.push(Number(t.toFixed(3)));
        }
      } else {
        const m = line.match(/black_start:([0-9]+(?:\.[0-9]+)?)\s+black_end:([0-9]+(?:\.[0-9]+)?)/i);
        if (m) {
          const s = Number(m[1]);
          const e = Number(m[2]);
          if (Number.isFinite(s) && Number.isFinite(e) && e > s) {
            const mid = Number(((s + e) / 2).toFixed(3));
            if (mid > 0.25) timestamps.push(mid);
          }
        }
      }
    };

    const useNative = isNativeApp() && hasNativeFfmpeg();
    if (useNative) {
      const adapter = createNativeStudioFfmpegAdapter(signal);
      if (adapter.writeBlobDirect) await adapter.writeBlobDirect(inName, file.file);
      const onLog = ({message}: {message: string}) => parseLine(message);
      const onProg = ({progress}: {progress: number}) => {
        if (Number.isFinite(progress)) onProgress?.(Math.min(0.98, Math.max(0.05, progress)));
      };
      adapter.on('log', onLog);
      adapter.on('progress', onProg);
      try {
        await adapter.exec(args);
      } finally {
        adapter.off('log', onLog);
        adapter.off('progress', onProg);
        await adapter.deleteFile(inName).catch(() => {});
      }
    } else {
      const ffmpeg = await getFFmpeg();
      assertLocalFfmpegFileSize(file.file, file.name, true);
      await ffmpeg.writeFile(inName, await fetchFile(file.file));
      const onLog = ({message}: {message: string}) => parseLine(message);
      const onProg = ({progress}: {progress: number}) => {
        if (Number.isFinite(progress)) onProgress?.(Math.min(0.98, Math.max(0.05, progress)));
      };
      ffmpeg.on('log', onLog);
      ffmpeg.on('progress', onProg);
      try {
        await execFfmpegWithWatchdog(ffmpeg, args);
      } finally {
        ffmpeg.off('log', onLog);
        ffmpeg.off('progress', onProg);
        await cleanupVfsFiles(ffmpeg, [inName]);
      }
    }

    onProgress?.(1);
    // Deduplicate timestamps within 0.45s of each other
    const sorted = [...timestamps].sort((a, b) => a - b);
    const deduped: number[] = [];
    for (const t of sorted) {
      if (deduped.length === 0 || t - deduped[deduped.length - 1] >= 0.45) {
        deduped.push(t);
      }
    }
    return deduped;
  });
}

