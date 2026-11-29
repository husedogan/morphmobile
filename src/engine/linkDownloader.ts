import {CapacitorHttp, PluginListenerHandle} from '@capacitor/core';
import {Directory, Encoding, Filesystem} from '@capacitor/filesystem';
import {
  DownloadEngineId,
  ExportItem,
  Prefs,
  VideoQualityPref,
  buildPickedFile,
  createId,
  extFromMime,
  formatBytes,
  mimeFromExt,
} from '../data/models';
import {DiagnosticSession} from './downloadDiagnostics';
import {runLocalFfmpegTool} from './ffmpegOps';
import {
  BROWSER_USER_AGENT,
  HttpJsonFetcher,
  ResolvedMediaTarget,
  extractYouTubeId,
  isInstagramUrl,
  isSocialPlatformUrl,
  resolveMediaFromHtml,
  resolvePlatformMedia,
  rewriteCloudDirectUrl,
} from './mediaUrlResolver';
import {
  MorphEnginesNative,
  MorphNetworkStatus,
  NetworkPolicyBlockedError,
  checkNetworkPolicyAgainstStatus,
  getLiveNetworkStatus,
  resolveViaCobaltEngine,
} from './morphEnginesBridge';
import {ensureStoragePermission, isNativeApp, writeBlobToNativeChunked} from './nativeBridge';
import {downloadWithParallelRange} from './rangeChunkDownloader';
import {sniffMediaStreams} from './linkMetadata';

// Thresholds to prevent 32-bit WASM / mobile WebView Out-Of-Memory crashes on 2-hour videos
const MAX_FFMPEG_WASM_INPUT_BYTES = 150 * 1024 * 1024; // 150 MB max for in-browser FFmpeg.wasm transcode
const MAX_NATIVE_IMAGE_PREVIEW_BYTES = 25 * 1024 * 1024; // Read into Blob on Android only for <=25 MB image previews
const MAX_HTML_SNIFF_BYTES = 512 * 1024; // Pages larger than 512 KB without HTML header are binary streams

export interface LinkDownloadErrorMeta {
  triedEngines: DownloadEngineId[];
  usedAutoFallback: boolean;
  isInstagram: boolean;
  isSocial: boolean;
  reportId?: string;
}

export class LinkDownloadError extends Error {
  meta: LinkDownloadErrorMeta;
  constructor(message: string, meta: LinkDownloadErrorMeta) {
    super(message);
    this.name = 'LinkDownloadError';
    this.meta = meta;
  }
}

export function getDownloadEngineLabel(id: DownloadEngineId, lang: 'tr' | 'en' = 'tr'): string {
  switch (id) {
    case 'cobalt':
      return 'Cobalt';
    case 'newpipe':
      return 'NewPipe';
    case 'ytdlp_native':
      return 'yt-dlp';
    case 'builtin':
    default:
      return lang === 'tr' ? 'Morph Dahili' : 'Morph Core';
  }
}

async function validateDownloadedMediaBlob(
  blob: Blob,
  mime: string,
  mode: string,
  url: string,
  lang: 'tr' | 'en'
): Promise<void> {
  const isSocial = isSocialPlatformUrl(url);
  const isIg = isInstagramUrl(url);
  const lowerMime = (mime || blob.type || '').toLowerCase();

  if (!blob || blob.size === 0) {
    throw new Error(
      isIg
        ? lang === 'tr'
          ? 'Instagram boş (0 B) bir belge döndürdü; medya akışı engellendi. Yedek indirici (Cobalt / yt-dlp) veya çerez profili ile tekrar dene.'
          : 'Instagram returned an empty (0 B) document; media stream was blocked. Try a backup engine (Cobalt / yt-dlp) or cookie profile.'
        : lang === 'tr'
          ? 'Sunucu boş (0 B) dosya döndürdü. Bağlantı geçersiz veya erişime kapalı olabilir.'
          : 'Server returned an empty (0 B) file. The link may be invalid or protected.'
    );
  }

  const isNonMediaMime =
    lowerMime.includes('text/html') ||
    lowerMime.includes('application/xhtml') ||
    lowerMime.includes('application/json') ||
    lowerMime.includes('text/plain') ||
    lowerMime.includes('text/xml') ||
    lowerMime.includes('application/xml');

  if ((isSocial || mode === 'video' || mode === 'audio' || mode === 'thumbnail') && isNonMediaMime) {
    throw new Error(
      isIg
        ? lang === 'tr'
          ? 'Instagram medya yerine metin/sayfa belgesi döndürdü. Yedek indirici (Cobalt / yt-dlp) veya Ayarlar > İndirme Motorları bölümünden çerez kullanabilirsin.'
          : 'Instagram returned a webpage/document instead of media. Try Cobalt / yt-dlp or add cookies in Settings.'
        : lang === 'tr'
          ? 'Bağlantı doğrudan medya yerine HTML/metin belgesi döndürdü.'
          : 'The link returned an HTML/text document instead of direct media.'
    );
  }

  // Sniff the first 256 bytes of small blobs (< 256 KB) to catch disguised HTML/JSON error stubs
  if (blob.size <= 256 * 1024 && (isSocial || mode === 'video' || mode === 'audio' || mode === 'thumbnail')) {
    try {
      const headText = (await blob.slice(0, 256).text()).trimStart().toLowerCase();
      if (
        headText.startsWith('<!doctype') ||
        headText.startsWith('<html') ||
        headText.startsWith('<head') ||
        headText.startsWith('<body') ||
        headText.startsWith('<?xml') ||
        headText.startsWith('{"message"') ||
        headText.startsWith('{"status":"fail"') ||
        headText.startsWith('{"require_login"') ||
        headText.startsWith('{"error"')
      ) {
        throw new Error(
          isIg
            ? lang === 'tr'
              ? 'Instagram giriş/doğrulama sayfası döndürdü; boş veya geçersiz dosya kaydedilmedi. Yedek indirici (Cobalt / yt-dlp) deneyebilirsin.'
              : 'Instagram returned a login/verification stub; prevented saving an invalid document. Try Cobalt or yt-dlp.'
            : lang === 'tr'
              ? 'İndirilen içerik geçerli bir medya dosyası değil (HTML/JSON yanıtı tespit edildi).'
              : 'Downloaded content is not a valid media file (HTML/JSON stub detected).'
        );
      }
    } catch (e) {
      if (e instanceof Error && (e.message.includes('Instagram') || e.message.includes('medya') || e.message.includes('media'))) {
        throw e;
      }
    }
  }

  if (isSocial && (mode === 'video' || mode === 'audio') && blob.size < 1024) {
    throw new Error(
      lang === 'tr'
        ? 'İndirilen dosya medya olamayacak kadar küçük (boş/engelli akış). Yedek indirici kullanmayı dene.'
        : 'Downloaded file is too small to be valid media (blocked stream). Try a backup engine.'
    );
  }
}

function base64ToUint8(b64: string): Uint8Array<ArrayBuffer> {
  const comma = b64.indexOf(',');
  const stripped = (comma >= 0 ? b64.slice(comma + 1) : b64).replace(/\s+/g, '');
  const normalized = stripped.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(normalized);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function headerLookup(headers: Record<string, string | string[] | undefined>, key: string): string {
  const lower = key.toLowerCase();
  for (const [k, v] of Object.entries(headers || {})) {
    if (k.toLowerCase() === lower) {
      return Array.isArray(v) ? v[0] || '' : v || '';
    }
  }
  return '';
}

function sanitizeNativeFilename(name: string): string {
  return name.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim() || `morph-${Date.now()}.mp4`;
}

const nativeHttpFetcher: HttpJsonFetcher = {
  async fetchText(url: string, headers?: Record<string, string>) {
    const res = await CapacitorHttp.get({
      url,
      headers: {
        'User-Agent': BROWSER_USER_AGENT,
        Accept: 'text/html,application/json,*/*;q=0.8',
        'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
        ...(headers || {}),
      },
      connectTimeout: 20_000,
      readTimeout: 30_000,
      responseType: 'text',
    });
    const text =
      typeof res.data === 'string'
        ? res.data
        : res.data !== undefined && res.data !== null
          ? JSON.stringify(res.data)
          : '';
    return {
      status: res.status,
      text,
      finalUrl: res.url || url,
      contentType: headerLookup(res.headers, 'content-type').toLowerCase(),
    };
  },
  async postJson(url: string, body: unknown, headers?: Record<string, string>) {
    const res = await CapacitorHttp.post({
      url,
      data: body as Record<string, unknown>,
      headers: {
        'Content-Type': 'application/json',
        ...(headers || {}),
      },
      connectTimeout: 20_000,
      readTimeout: 30_000,
      responseType: 'text',
    });
    const text =
      typeof res.data === 'string'
        ? res.data
        : res.data !== undefined && res.data !== null
          ? JSON.stringify(res.data)
          : '';
    return {status: res.status, text};
  },
};

function guessFilename(urlStr: string, mime: string, headerName?: string | null): string {
  if (headerName) {
    try {
      const decoded = decodeURIComponent(headerName).trim();
      if (decoded) {
        if (!decoded.includes('.')) {
          const ext = extFromMime(mime);
          return ext ? `${decoded}.${ext}` : decoded;
        }
        return decoded;
      }
    } catch {
      return headerName.trim();
    }
  }
  try {
    const u = new URL(urlStr);
    const base = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
    if (base && base.includes('.') && !/\.(?:php|aspx|jsp|json)$/i.test(base)) {
      return base;
    }
  } catch {
    // Fallback below
  }
  const ext = extFromMime(mime) || 'mp4';
  return `morph-download.${ext}`;
}

async function streamNativeUrlToDisk(
  targetUrl: string,
  destFilename: string,
  extraHeaders: Record<string, string> | undefined,
  expectedBytes: number | undefined,
  onProgress: (ratio: number, step: string) => void,
  signal?: AbortSignal
): Promise<{directory: Directory; relPath: string; uri: string; size: number}> {
  await ensureStoragePermission(true);

  const safeName = sanitizeNativeFilename(destFilename);
  const targetCandidates: Array<{dir: Directory; path: string}> = [
    {dir: Directory.Documents, path: `Morph/${safeName}`},
    {dir: Directory.Documents, path: `Morph/${Date.now().toString(36).slice(-4)}-${safeName}`},
    {dir: Directory.External, path: `Morph/${safeName}`},
    {dir: Directory.Cache, path: safeName},
  ];

  let progressListener: PluginListenerHandle | null = null;
  try {
    progressListener = await Filesystem.addListener('progress', (ev) => {
      if (signal?.aborted) return;
      const total = ev.contentLength > 0 ? ev.contentLength : expectedBytes || 0;
      if (total > 0) {
        const ratio = Math.min(0.94, 0.25 + (ev.bytes / total) * 0.69);
        onProgress(ratio, `${formatBytes(ev.bytes)} / ${formatBytes(total)}`);
      } else if (ev.bytes > 0) {
        onProgress(0.6, `${formatBytes(ev.bytes)}`);
      }
    });
  } catch {
    // Listener optional
  }

  let lastErr: unknown = null;
  try {
    for (const candidate of targetCandidates) {
      if (signal?.aborted) throw new Error('Cancelled');
      try {
        if (candidate.path.includes('/')) {
          await Filesystem.mkdir({
            path: 'Morph',
            directory: candidate.dir,
            recursive: true,
          }).catch(() => {});
        }

        await Filesystem.downloadFile({
          url: targetUrl,
          path: candidate.path,
          directory: candidate.dir,
          recursive: true,
          progress: true,
          connectTimeout: 30_000,
          readTimeout: 180_000,
          headers: {
            'User-Agent': BROWSER_USER_AGENT,
            Accept: '*/*',
            'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
            ...(extraHeaders || {}),
          },
        });

        const stat = await Filesystem.stat({
          path: candidate.path,
          directory: candidate.dir,
        });
        const uriRes = await Filesystem.getUri({
          path: candidate.path,
          directory: candidate.dir,
        });
        if (stat.size > 0) {
          return {
            directory: candidate.dir,
            relPath: candidate.path,
            uri: uriRes.uri || stat.uri,
            size: stat.size,
          };
        }
      } catch (err) {
        lastErr = err;
      }
    }
  } finally {
    if (progressListener) {
      await progressListener.remove().catch(() => {});
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error('Bağlantı cihaza indirilemedi.');
}

async function sniffSmallHtmlOnDisk(directory: Directory, relPath: string, size: number): Promise<string | null> {
  if (size <= 0 || size > MAX_HTML_SNIFF_BYTES) return null;
  try {
    const read = await Filesystem.readFile({
      path: relPath,
      directory,
      encoding: Encoding.UTF8,
    });
    const text = typeof read.data === 'string' ? read.data : '';
    const head = text.slice(0, 512).trimStart().toLowerCase();
    if (
      head.startsWith('<!doctype html') ||
      head.startsWith('<html') ||
      head.includes('<meta property="og:') ||
      head.startsWith('#extm3u')
    ) {
      return text;
    }
  } catch {
    // Binary file (invalid UTF-8) — definitely not HTML
  }
  return null;
}

async function convertVideoBlobToMp3IfRequested(
  blob: Blob,
  filename: string,
  mime: string,
  mode: string,
  onProgress: (ratio: number, step: string) => void,
  signal?: AbortSignal
): Promise<{blob: Blob; filename: string; mime: string}> {
  if (mode !== 'audio' || !mime.startsWith('video/')) {
    return {blob, filename, mime};
  }
  if (blob.size === 0 || blob.size > MAX_FFMPEG_WASM_INPUT_BYTES) {
    return {blob, filename, mime};
  }
  const base = filename.includes('.') ? filename.slice(0, filename.lastIndexOf('.')) : filename;
  const picked = buildPickedFile(new File([blob], filename, {type: mime}));
  onProgress(0.84, `${base}.mp3`);
  const converted = await runLocalFfmpegTool(
    'audio_convert',
    [picked],
    {format: 'mp3'},
    (r) => onProgress(0.84 + r * 0.13, `${base}.mp3`),
    signal
  );
  if (converted[0]) {
    return {
      blob: converted[0].blob,
      filename: `${base}.mp3`,
      mime: 'audio/mpeg',
    };
  }
  return {blob, filename, mime};
}

async function readResponseWithProgress(
  res: Response,
  expectedBytes: number,
  fallbackStep: string,
  onProgress: (ratio: number, step: string) => void,
  signal?: AbortSignal
): Promise<Blob> {
  const contentType = res.headers.get('content-type') || 'application/octet-stream';
  if (!res.body) {
    return await res.blob();
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let received = 0;

  try {
    while (true) {
      if (signal?.aborted) {
        await reader.cancel().catch(() => {});
        throw new Error('Cancelled');
      }
      const {done, value} = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value as Uint8Array<ArrayBuffer>);
        received += value.byteLength;
        if (expectedBytes > 0) {
          const ratio = Math.min(0.92, 0.25 + (received / expectedBytes) * 0.67);
          onProgress(ratio, `${formatBytes(received)} / ${formatBytes(expectedBytes)}`);
        } else {
          onProgress(0.62, `${formatBytes(received)} · ${fallbackStep}`);
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  return new Blob(chunks, {type: contentType.split(';')[0].trim() || 'application/octet-stream'});
}

async function downloadNativeHlsStream(
  playlistUrl: string,
  title: string,
  prefs: Prefs,
  extraOptions: {referer?: string; userAgent?: string} | undefined,
  onProgress: (ratio: number, step: string) => void,
  signal?: AbortSignal
): Promise<ExportItem> {
  await ensureStoragePermission(true);
  const procId = `morph-hls-${Date.now().toString(36)}`;
  onProgress(0.14, 'HLS akışı indiriliyor…');

  let listener: PluginListenerHandle | null = null;
  const onAbort = () => {
    MorphEnginesNative.cancelNewPipe({processId: procId}).catch(() => {});
  };
  signal?.addEventListener('abort', onAbort, {once: true});

  try {
    listener = await MorphEnginesNative.addListener('newpipeProgress', (ev) => {
      if (ev.processId !== procId || signal?.aborted) return;
      const pct = Math.max(0, Math.min(100, Number(ev.progress) || 0));
      const ratio = Math.min(0.97, 0.16 + (pct / 100) * 0.81);
      onProgress(ratio, ev.line || `HLS %${Math.round(pct)}`);
    });

    const res = await MorphEnginesNative.downloadHlsToMp4({
      url: playlistUrl,
      title,
      referer: extraOptions?.referer?.trim() || undefined,
      userAgent: extraOptions?.userAgent?.trim() || undefined,
      concurrentFragments: prefs.concurrentFragments ?? 4,
      processId: procId,
    });

    const finalMime = res.mimeType || mimeFromExt(res.fileName.split('.').pop() || 'mp4');
    onProgress(0.98, res.fileName);
    return {
      id: createId(),
      name: res.fileName,
      mime: finalMime,
      size: res.size,
      createdAt: Date.now(),
      tool: title,
      blob: new Blob([], {type: finalMime}),
      nativeUri: res.uri,
      nativePath: `Morph/${res.fileName}`,
      nativeDirectory: Directory.Documents,
    };
  } finally {
    signal?.removeEventListener('abort', onAbort);
    if (listener) await listener.remove().catch(() => {});
  }
}

async function downloadNativeDiskWithRanges(
  fileUrl: string,
  title: string,
  prefs: Prefs,
  extraOptions: {referer?: string; userAgent?: string} | undefined,
  onProgress: (ratio: number, step: string) => void,
  signal?: AbortSignal
): Promise<ExportItem> {
  await ensureStoragePermission(true);
  const procId = `morph-range-${Date.now().toString(36)}`;
  onProgress(0.12, 'Disk indirici hazırlanıyor…');

  let listener: PluginListenerHandle | null = null;
  const onAbort = () => {
    MorphEnginesNative.cancelNewPipe({processId: procId}).catch(() => {});
  };
  signal?.addEventListener('abort', onAbort, {once: true});

  try {
    listener = await MorphEnginesNative.addListener('newpipeProgress', (ev) => {
      if (ev.processId !== procId || signal?.aborted) return;
      const pct = Math.max(0, Math.min(100, Number(ev.progress) || 0));
      onProgress(Math.min(0.97, 0.14 + (pct / 100) * 0.83), ev.line || `Disk %${Math.round(pct)}`);
    });

    const res = await MorphEnginesNative.downloadFileWithRanges({
      url: fileUrl,
      title,
      referer: extraOptions?.referer?.trim() || undefined,
      userAgent: extraOptions?.userAgent?.trim() || undefined,
      connections: prefs.proDlRangeConnections ?? prefs.concurrentFragments ?? 4,
      processId: procId,
    });

    const finalMime = res.mimeType || mimeFromExt(res.fileName.split('.').pop() || 'mp4');
    onProgress(0.98, res.fileName);
    return {
      id: createId(),
      name: res.fileName,
      mime: finalMime,
      size: res.size,
      createdAt: Date.now(),
      tool: title,
      blob: new Blob([], {type: finalMime}),
      nativeUri: res.uri,
      nativePath: `Morph/${res.fileName}`,
      nativeDirectory: Directory.Documents,
    };
  } finally {
    signal?.removeEventListener('abort', onAbort);
    if (listener) await listener.remove().catch(() => {});
  }
}

async function finalizeNativeDiskDownload(
  resolved: ResolvedMediaTarget | null,
  fallbackUrl: string,
  mode: string,
  title: string,
  net: MorphNetworkStatus,
  prefs: Prefs,
  onProgress: (ratio: number, step: string) => void,
  signal?: AbortSignal,
  extraOptions?: {referer?: string; userAgent?: string; hlsMux?: boolean}
): Promise<ExportItem> {
  const lang = prefs.lang || 'tr';
  if (resolved?.expectedBytes) {
    checkNetworkPolicyAgainstStatus(net, prefs, resolved.expectedBytes, lang);
  }

  const targetUrl = resolved?.url || fallbackUrl;
  const initialGuessMime = mode === 'thumbnail' ? 'image/jpeg' : mode === 'audio' ? 'audio/mp4' : 'video/mp4';
  const initialName = guessFilename(targetUrl, initialGuessMime, resolved?.suggestedName);
  onProgress(0.24, initialName);

  // IDM/1DM+-style direct-to-disk multi-connection downloader on the Android APK.
  // It writes straight to Documents/Morph with `.part.json` resume, so there is no 80 MB Blob ceiling.
  if (isNativeApp() && prefs.proDlRangeAccel !== false && !extractYouTubeId(targetUrl)) {
    try {
      return await downloadNativeDiskWithRanges(targetUrl, title, prefs, extraOptions, onProgress, signal);
    } catch (err) {
      if (signal?.aborted || (err instanceof Error && err.message === 'Cancelled')) throw err;
      // Range/file download failed (no Content-Length, HTML page, etc.) — continue with the streaming path.
    }
  }

  // Try parallel HTTP Range chunked accelerator on native Android for direct files <= 80 MB
  if (prefs.proDlRangeAccel !== false && !extractYouTubeId(targetUrl)) {
    try {
      const rangeConns = prefs.proDlRangeConnections ?? prefs.concurrentFragments ?? 4;
      const rangeRes = await downloadWithParallelRange({
        url: targetUrl,
        headers: resolved?.headers,
        connections: rangeConns,
        enableResumeCache: prefs.proDlRangeResumeCache !== false,
        maxBytes: 80 * 1024 * 1024,
        lang,
        signal,
        onProbeReady: (probe) => {
          if (probe.contentLength > 0) {
            checkNetworkPolicyAgainstStatus(net, prefs, probe.contentLength, lang);
          }
        },
        onProgress,
      });
      if (rangeRes) {
        const finalName = guessFilename(targetUrl, rangeRes.contentType, resolved?.suggestedName || rangeRes.filename);
        const finalExt = finalName.includes('.') ? finalName.split('.').pop()!.toLowerCase() : '';
        const finalMime = rangeRes.contentType || mimeFromExt(finalExt) || initialGuessMime;
        const finalMedia = await convertVideoBlobToMp3IfRequested(
          rangeRes.blob,
          finalName,
          finalMime,
          mode,
          onProgress,
          signal
        );
        await ensureStoragePermission(true);
        const relPath = `Morph/${sanitizeNativeFilename(finalMedia.filename)}`;
        const nativeUri = await writeBlobToNativeChunked(finalMedia.blob, relPath, Directory.Documents);
        onProgress(0.98, finalMedia.filename);
        return {
          id: createId(),
          name: finalMedia.filename,
          mime: finalMedia.mime,
          size: finalMedia.blob.size,
          createdAt: Date.now(),
          tool: title,
          blob: finalMedia.mime.startsWith('image/') && finalMedia.blob.size <= MAX_NATIVE_IMAGE_PREVIEW_BYTES
            ? finalMedia.blob
            : new Blob([], {type: finalMedia.mime}),
          previewUrl:
            finalMedia.mime.startsWith('image/') && finalMedia.blob.size <= MAX_NATIVE_IMAGE_PREVIEW_BYTES
              ? URL.createObjectURL(finalMedia.blob)
              : undefined,
          nativeUri,
          nativePath: relPath,
          nativeDirectory: Directory.Documents,
        };
      }
    } catch (err) {
      if (err instanceof NetworkPolicyBlockedError || (err instanceof Error && err.message === 'Cancelled')) {
        throw err;
      }
      // Fall back cleanly to native disk streaming
    }
  }

  let diskFile = await streamNativeUrlToDisk(
    targetUrl,
    initialName,
    resolved?.headers,
    resolved?.expectedBytes,
    onProgress,
    signal
  );

  if (signal?.aborted) {
    await Filesystem.deleteFile({path: diskFile.relPath, directory: diskFile.directory}).catch(() => {});
    throw new Error('Cancelled');
  }

  if (diskFile.size === 0) {
    await Filesystem.deleteFile({path: diskFile.relPath, directory: diskFile.directory}).catch(() => {});
    throw new Error(
      isInstagramUrl(targetUrl)
        ? 'Instagram boş (0 B) bir belge döndürdü. Yedek indirici (Cobalt / yt-dlp) ile tekrar dene.'
        : 'Sunucu boş (0 B) dosya döndürdü; geçerli medya alınamadı.'
    );
  }

  const htmlContent = await sniffSmallHtmlOnDisk(diskFile.directory, diskFile.relPath, diskFile.size);
  let finalName = initialName;
  if (htmlContent !== null) {
    await Filesystem.deleteFile({path: diskFile.relPath, directory: diskFile.directory}).catch(() => {});
    if (htmlContent.trimStart().toUpperCase().startsWith('#EXTM3U')) {
      if (isNativeApp()) {
        return await downloadNativeHlsStream(targetUrl, title, prefs, extraOptions, onProgress, signal);
      }
      return await downloadAndMuxHlsStream(targetUrl, mode, title, extraOptions, lang, onProgress, signal);
    }
    let extractedUrl = resolveMediaFromHtml(htmlContent, mode, targetUrl);
    if (!extractedUrl) {
      // Level 2: the page builds its <iframe> player with JavaScript, so a static parse sees nothing.
      // Re-parse with the full sniffing pipeline (meta tags, JSON-LD, data-src iframes, escaped URLs).
      onProgress(0.3, 'Oynatıcı aranıyor (2. seviye tarama)…');
      try {
        const sniffed = await sniffMediaStreams(htmlContent, signal, {
          followIframes: false,
          referer: targetUrl,
        });
        const wanted =
          mode === 'audio'
            ? sniffed.find((i) => i.kind === 'audio' || i.kind === 'stream')
            : mode === 'thumbnail'
              ? sniffed.find((i) => i.kind === 'image')
              : sniffed.find((i) => i.kind === 'stream' || i.kind === 'video');
        if (wanted?.url) extractedUrl = wanted.url;
      } catch {
        // fall through to the honest error below
      }
    }
    if (!extractedUrl) {
      throw new Error(
        isInstagramUrl(targetUrl)
          ? 'Instagram medya akışı doğrulamaya takıldı. Yedek indirici (Cobalt / yt-dlp) veya çerez profili ile deneyebilirsin.'
          : 'Bu sayfa oynatıcısını JavaScript ile kuruyor ya da bot koruması (Cloudflare) kullanıyor; bağlantı doğrudan çıkarılamadı. "Akış Avcısı" ile sayfayı tarayıcıda açıp akışı yakalayabilirsin.'
      );
    }
    finalName = guessFilename(extractedUrl, initialGuessMime, resolved?.suggestedName);
    onProgress(0.35, finalName);
    diskFile = await streamNativeUrlToDisk(extractedUrl, finalName, undefined, undefined, onProgress, signal);
    if (diskFile.size === 0) {
      await Filesystem.deleteFile({path: diskFile.relPath, directory: diskFile.directory}).catch(() => {});
      throw new Error('Çözümlenen medya akışı boş (0 B) döndü.');
    }
  }

  if (isSocialPlatformUrl(targetUrl) && (mode === 'video' || mode === 'audio') && diskFile.size < 1024) {
    await Filesystem.deleteFile({path: diskFile.relPath, directory: diskFile.directory}).catch(() => {});
    throw new Error(
      'Platform geçerli medya yerine çok küçük/boş bir yanıt döndürdü. Yedek indirici (Cobalt / yt-dlp / NewPipe) deneyebilirsin.'
    );
  }

  const finalExt = finalName.includes('.') ? finalName.split('.').pop()!.toLowerCase() : '';
  const finalMime = mimeFromExt(finalExt) || initialGuessMime;

  if (mode === 'audio' && finalMime.startsWith('video/') && diskFile.size <= MAX_FFMPEG_WASM_INPUT_BYTES) {
    try {
      const readBin = await Filesystem.readFile({path: diskFile.relPath, directory: diskFile.directory});
      if (typeof readBin.data === 'string' && readBin.data.length > 0) {
        const srcBlob = new Blob([base64ToUint8(readBin.data)], {type: finalMime});
        const mp3Media = await convertVideoBlobToMp3IfRequested(
          srcBlob,
          finalName,
          finalMime,
          mode,
          onProgress,
          signal
        );
        if (mp3Media.mime === 'audio/mpeg') {
          await Filesystem.deleteFile({path: diskFile.relPath, directory: diskFile.directory}).catch(() => {});
          const mp3Path = `Morph/${sanitizeNativeFilename(mp3Media.filename)}`;
          const mp3Uri = await writeBlobToNativeChunked(mp3Media.blob, mp3Path, diskFile.directory);
          onProgress(0.98, mp3Media.filename);
          return {
            id: createId(),
            name: mp3Media.filename,
            mime: mp3Media.mime,
            size: mp3Media.blob.size,
            createdAt: Date.now(),
            tool: title,
            blob: mp3Media.blob,
            nativeUri: mp3Uri,
            nativePath: mp3Path,
            nativeDirectory: diskFile.directory,
          };
        }
      }
    } catch {
      // Keep original file if transcode is skipped
    }
  }

  let previewBlob = new Blob([], {type: finalMime});
  let previewUrl: string | undefined;
  if (finalMime.startsWith('image/') && diskFile.size <= MAX_NATIVE_IMAGE_PREVIEW_BYTES) {
    try {
      const readImg = await Filesystem.readFile({path: diskFile.relPath, directory: diskFile.directory});
      if (typeof readImg.data === 'string' && readImg.data.length > 0) {
        previewBlob = new Blob([base64ToUint8(readImg.data)], {type: finalMime});
        previewUrl = URL.createObjectURL(previewBlob);
      }
    } catch {
      // Thumbnail optional
    }
  }

  onProgress(0.98, finalName);
  return {
    id: createId(),
    name: finalName,
    mime: finalMime,
    size: diskFile.size,
    createdAt: Date.now(),
    tool: title,
    blob: previewBlob,
    previewUrl,
    nativeUri: diskFile.uri,
    nativePath: diskFile.relPath,
    nativeDirectory: diskFile.directory,
  };
}

async function runSingleEngineAttempt(
  engineId: DownloadEngineId,
  normalized: string,
  mode: string,
  title: string,
  prefs: Prefs,
  net: MorphNetworkStatus,
  diag: DiagnosticSession,
  onProgress: (ratio: number, step: string) => void,
  signal?: AbortSignal,
  extraOptions?: {referer?: string; userAgent?: string; hlsMux?: boolean}
): Promise<ExportItem> {
  const quality: VideoQualityPref = prefs.preferredVideoQuality || '720p';
  const lang = prefs.lang || 'tr';
  const ytId = extractYouTubeId(normalized);

  // 1. Native Android yt-dlp engine (`youtubedl-android`)
  if (engineId === 'ytdlp_native') {
    if (!isNativeApp()) {
      throw new Error(
        lang === 'tr'
          ? 'yt-dlp Yerel Motor yalnızca Android APK sürümünde çalışır.'
          : 'Native yt-dlp engine requires the Android APK.'
      );
    }
    await ensureStoragePermission(true);
    const procId = `morph-ytdlp-${Date.now().toString(36)}`;
    diag.step('ytdlp_native', `Yerel Python/yt-dlp işlemi başlatılıyor (${quality}, ${prefs.concurrentFragments ?? 4}x parça)`);
    onProgress(0.18, 'yt-dlp hazırlanıyor…');

    let listener: PluginListenerHandle | null = null;
    const onAbort = () => {
      MorphEnginesNative.cancelYtDlp({processId: procId}).catch(() => {});
    };
    signal?.addEventListener('abort', onAbort, {once: true});

    try {
      listener = await MorphEnginesNative.addListener('ytdlpProgress', (ev) => {
        if (ev.processId !== procId || signal?.aborted) return;
        const pct = Math.max(0, Math.min(100, Number(ev.progress) || 0));
        const ratio = Math.min(0.96, 0.2 + (pct / 100) * 0.76);
        const etaLabel = ev.etaSec > 0 ? ` · ~${ev.etaSec} sn` : '';
        onProgress(ratio, `yt-dlp %${Math.round(pct)}${etaLabel}`);
      });

      const res = await MorphEnginesNative.downloadWithYtDlp({
        url: normalized,
        mode,
        quality,
        concurrentFragments: prefs.concurrentFragments ?? 4,
        processId: procId,
        referer: extraOptions?.referer?.trim() || undefined,
        userAgent: extraOptions?.userAgent?.trim() || undefined,
      });

      diag.setEffectiveEngine('ytdlp_native', res.ytdlpVersion || '0.18.1');
      diag.step('ytdlp_native', `İndirildi: ${res.fileName} (${formatBytes(res.size)})`);

      const finalMime = res.mimeType || mimeFromExt(res.fileName.split('.').pop() || 'mp4');
      onProgress(0.98, res.fileName);
      return {
        id: createId(),
        name: res.fileName,
        mime: finalMime,
        size: res.size,
        createdAt: Date.now(),
        tool: title,
        blob: new Blob([], {type: finalMime}),
        nativeUri: res.uri,
        nativePath: `Morph/${res.fileName}`,
        nativeDirectory: Directory.Documents,
      };
    } finally {
      signal?.removeEventListener('abort', onAbort);
      if (listener) await listener.remove().catch(() => {});
    }
  }

  // 2. Native Android NewPipe Extractor engine (Progressive + DASH Adaptive MediaMuxer)
  if (engineId === 'newpipe') {
    if (!isNativeApp()) {
      throw new Error(
        lang === 'tr'
          ? 'NewPipe Extractor yalnızca Android APK sürümünde çalışır.'
          : 'NewPipe Extractor requires the Android APK.'
      );
    }
    await ensureStoragePermission(true);
    const procId = `morph-np-${Date.now().toString(36)}`;
    diag.step('newpipe', `NewPipe Extractor başlatılıyor (${quality})`);
    onProgress(0.14, 'NewPipe akış çözümlüyor…');

    let listener: PluginListenerHandle | null = null;
    const onAbort = () => {
      MorphEnginesNative.cancelNewPipe({processId: procId}).catch(() => {});
    };
    signal?.addEventListener('abort', onAbort, {once: true});

    try {
      listener = await MorphEnginesNative.addListener('newpipeProgress', (ev) => {
        if (ev.processId !== procId || signal?.aborted) return;
        const pct = Math.max(0, Math.min(100, Number(ev.progress) || 0));
        const ratio = Math.min(0.97, 0.14 + (pct / 100) * 0.83);
        onProgress(ratio, ev.line || `NewPipe %${Math.round(pct)}`);
      });

      const res = await MorphEnginesNative.downloadWithNewPipe({
        url: normalized,
        mode,
        quality,
        processId: procId,
      });

      diag.setEffectiveEngine('newpipe', 'v0.27.1');
      diag.step('newpipe', `İndirildi: ${res.fileName} (${formatBytes(res.size)})`);

      const finalMime = res.mimeType || mimeFromExt(res.fileName.split('.').pop() || 'mp4');
      onProgress(0.98, res.fileName);
      return {
        id: createId(),
        name: res.fileName,
        mime: finalMime,
        size: res.size,
        createdAt: Date.now(),
        tool: title,
        blob: new Blob([], {type: finalMime}),
        nativeUri: res.uri,
        nativePath: `Morph/${res.fileName}`,
        nativeDirectory: Directory.Documents,
      };
    } finally {
      signal?.removeEventListener('abort', onAbort);
      if (listener) await listener.remove().catch(() => {});
    }
  }

  // 3. Cobalt API Engine (works on both Android APK & Web)
  if (engineId === 'cobalt') {
    diag.step('cobalt', 'Cobalt API üzerinden medya bağlantısı isteniyor');
    onProgress(0.18, 'Cobalt API çözümlüyor…');
    const cobaltTarget = await resolveViaCobaltEngine(
      normalized,
      mode,
      quality,
      prefs.cobaltUrl || '',
      prefs.cobaltApiKey,
      signal
    );
    diag.setEffectiveEngine('cobalt', 'API v10/v7');
    diag.step('cobalt', `Cobalt doğrudan akış döndürdü (${cobaltTarget.suggestedName || 'medya'})`);

    if (isNativeApp()) {
      return finalizeNativeDiskDownload(cobaltTarget, normalized, mode, title, net, prefs, onProgress, signal);
    }

    // Try parallel HTTP Range chunked accelerator first when enabled
    if (prefs.proDlRangeAccel !== false) {
      const rangeConns = prefs.proDlRangeConnections ?? prefs.concurrentFragments ?? 4;
      const rangeRes = await downloadWithParallelRange({
        url: cobaltTarget.url,
        headers: cobaltTarget.headers,
        connections: rangeConns,
        enableResumeCache: prefs.proDlRangeResumeCache !== false,
        lang,
        signal,
        onProbeReady: (probe) => {
          if (probe.contentLength > 0) {
            checkNetworkPolicyAgainstStatus(net, prefs, probe.contentLength, lang);
          }
        },
        onProgress,
      });
      if (rangeRes) {
        const fname = guessFilename(cobaltTarget.url, rangeRes.contentType, cobaltTarget.suggestedName || rangeRes.filename);
        diag.step(
          'cobalt',
          `Paralel Range hızlandırıcı (${rangeRes.connectionsUsed}×, ${rangeRes.totalChunks} parça${rangeRes.resumedChunks > 0 ? `, ${rangeRes.resumedChunks} devam` : ''})`
        );
        const finalMedia = await convertVideoBlobToMp3IfRequested(
          rangeRes.blob,
          fname,
          rangeRes.contentType,
          mode,
          onProgress,
          signal
        );
        onProgress(0.98, finalMedia.filename);
        return {
          id: createId(),
          name: finalMedia.filename,
          mime: finalMedia.mime,
          size: finalMedia.blob.size,
          createdAt: Date.now(),
          tool: title,
          blob: finalMedia.blob,
          previewUrl: finalMedia.mime.startsWith('image/') ? URL.createObjectURL(finalMedia.blob) : undefined,
        };
      }
    }

    const r = await fetch(cobaltTarget.url, {signal});
    if (!r.ok) {
      throw new Error(`Cobalt medya akışı indirilemedi (HTTP ${r.status}).`);
    }
    const len = Number(r.headers.get('content-length') || 0) || 0;
    if (len > 0) checkNetworkPolicyAgainstStatus(net, prefs, len, lang);
    const ct = r.headers.get('content-type') || 'video/mp4';
    const fname = guessFilename(cobaltTarget.url, ct, cobaltTarget.suggestedName);
    const rawBlob = await readResponseWithProgress(r, len, fname, onProgress, signal);
    const finalMedia = await convertVideoBlobToMp3IfRequested(rawBlob, fname, ct, mode, onProgress, signal);
    onProgress(0.98, finalMedia.filename);
    return {
      id: createId(),
      name: finalMedia.filename,
      mime: finalMedia.mime,
      size: finalMedia.blob.size,
      createdAt: Date.now(),
      tool: title,
      blob: finalMedia.blob,
      previewUrl: finalMedia.mime.startsWith('image/') ? URL.createObjectURL(finalMedia.blob) : undefined,
    };
  }

  // 4. Morph Built-in Engine (`builtin` — Web & Android APK)
  diag.setEffectiveEngine('builtin', 'Morph Core');
  diag.step('builtin', `Dahili çözücü çalıştırılıyor (${quality})`);

  if (isNativeApp()) {
    if (signal?.aborted) throw new Error('Cancelled');
    const resolvedPlatform = await resolvePlatformMedia(normalized, mode, nativeHttpFetcher, quality);
    if (signal?.aborted) throw new Error('Cancelled');

    if (ytId && !resolvedPlatform) {
      throw new Error(
        'Dahili motor bu YouTube videosunda doğrulama engeline takıldı. Ayarlar veya üst çubuktan NewPipe ya da yt-dlp Yerel Motoru seçip tekrar deneyebilirsin.'
      );
    }

    diag.step(
      'builtin',
      resolvedPlatform
        ? `Platform akışı hazır (${resolvedPlatform.suggestedName || 'stream'}${resolvedPlatform.expectedBytes ? `, ~${formatBytes(resolvedPlatform.expectedBytes)}` : ''})`
        : 'Doğrudan bağlantı akışı başlatılıyor'
    );
    const extraHeaders: Record<string, string> = {};
    if (extraOptions?.referer?.trim()) extraHeaders['Referer'] = extraOptions.referer.trim();
    if (extraOptions?.userAgent?.trim()) extraHeaders['User-Agent'] = extraOptions.userAgent.trim();
    const mergedTarget: ResolvedMediaTarget | null =
      resolvedPlatform
        ? {
            ...resolvedPlatform,
            headers: {...extraHeaders, ...(resolvedPlatform.headers || {})},
          }
        : Object.keys(extraHeaders).length > 0
          ? {url: normalized, headers: extraHeaders}
          : null;

    return finalizeNativeDiskDownload(mergedTarget, normalized, mode, title, net, prefs, onProgress, signal, extraOptions);
  }

  // Built-in Web mode: try Parallel HTTP Range Chunked Accelerator ONLY for direct non-social files (>= 1.5 MB)
  if (prefs.proDlRangeAccel !== false && !ytId && !isSocialPlatformUrl(normalized)) {
    const rangeConns = prefs.proDlRangeConnections ?? prefs.concurrentFragments ?? 4;
    const rangeRes = await downloadWithParallelRange({
      url: normalized,
      connections: rangeConns,
      enableResumeCache: prefs.proDlRangeResumeCache !== false,
      lang,
      signal,
      onProbeReady: (probe) => {
        if (probe.contentLength > 0) {
          checkNetworkPolicyAgainstStatus(net, prefs, probe.contentLength, lang);
        }
      },
      onProgress,
    });
    if (rangeRes) {
      const rawFilename = guessFilename(normalized, rangeRes.contentType, rangeRes.filename);
      const rawExt = rawFilename.includes('.') ? rawFilename.split('.').pop()! : '';
      const rawMime = rangeRes.contentType || mimeFromExt(rawExt);
      await validateDownloadedMediaBlob(rangeRes.blob, rawMime, mode, normalized, lang);
      const speedMb = (rangeRes.avgSpeedBps / (1024 * 1024)).toFixed(1);
      diag.step(
        'builtin',
        `Paralel Range hızlandırıcı tamamlandı (${rangeRes.connectionsUsed}×, ${rangeRes.totalChunks} parça, ~${speedMb} MB/s${rangeRes.resumedChunks > 0 ? `, ${rangeRes.resumedChunks} parça devam` : ''})`
      );
      const finalMedia = await convertVideoBlobToMp3IfRequested(
        rangeRes.blob,
        rawFilename,
        rawMime,
        mode,
        onProgress,
        signal
      );
      onProgress(0.97, finalMedia.filename);
      return {
        id: createId(),
        name: finalMedia.filename,
        mime: finalMedia.mime,
        size: finalMedia.blob.size,
        createdAt: Date.now(),
        tool: title,
        blob: finalMedia.blob,
        previewUrl: finalMedia.mime.startsWith('image/') ? URL.createObjectURL(finalMedia.blob) : undefined,
      };
    }
  }

  // Built-in Web mode fallback via Express /api/download-link (handles HTML social extraction & non-Range servers)
  const res = await fetch('/api/download-link', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({url: normalized, format: mode, quality}),
    signal,
  });
  if (!res.ok) {
    const errJson = await res.json().catch(() => ({}));
    throw new Error(errJson.detail || `Bağlantı indirilemedi (${res.status}).`);
  }

  const contentType = res.headers.get('content-type') || 'application/octet-stream';
  if (contentType.includes('text/html') || contentType.includes('application/xhtml')) {
    throw new Error(
      'Bu bağlantı doğrudan dosya yerine HTML sayfası döndürdü. Herkese açık bir medya/dosya bağlantısı yapıştır.'
    );
  }

  const totalHeader =
    Number(res.headers.get('content-length') || res.headers.get('x-morph-expected-bytes') || 0) || 0;
  if (totalHeader > 0) {
    checkNetworkPolicyAgainstStatus(net, prefs, totalHeader, lang);
  }

  const rawFilename = guessFilename(normalized, contentType, res.headers.get('x-morph-filename'));
  const blob = await readResponseWithProgress(res, totalHeader, rawFilename, onProgress, signal);

  const rawExt = rawFilename.includes('.') ? rawFilename.split('.').pop()! : '';
  const rawMime = contentType.split(';')[0].trim() || mimeFromExt(rawExt);
  const initialBlob = blob.type ? blob : new Blob([blob], {type: rawMime});

  // Strict anti-empty / anti-document validation gate before returning
  await validateDownloadedMediaBlob(initialBlob, rawMime, mode, normalized, lang);

  const finalMedia = await convertVideoBlobToMp3IfRequested(
    initialBlob,
    rawFilename,
    rawMime,
    mode,
    onProgress,
    signal
  );

  onProgress(0.97, finalMedia.filename);
  return {
    id: createId(),
    name: finalMedia.filename,
    mime: finalMedia.mime,
    size: finalMedia.blob.size,
    createdAt: Date.now(),
    tool: title,
    blob: finalMedia.blob,
    previewUrl: finalMedia.mime.startsWith('image/') ? URL.createObjectURL(finalMedia.blob) : undefined,
  };
}

async function fetchTextWithHeaders(
  targetUrl: string,
  headers: Record<string, string>,
  signal?: AbortSignal
): Promise<string> {
  if (isNativeApp()) {
    const res = await CapacitorHttp.get({
      url: targetUrl,
      headers,
      connectTimeout: 12_000,
      readTimeout: 15_000,
      responseType: 'text',
    });
    if (res.status < 200 || res.status >= 400 || typeof res.data !== 'string') {
      throw new Error(`HTTP ${res.status}`);
    }
    return res.data;
  }
  const res = await fetch(targetUrl, {signal, headers});
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.text();
}

async function fetchBinaryWithHeaders(
  targetUrl: string,
  headers: Record<string, string>,
  signal?: AbortSignal
): Promise<Uint8Array> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (signal?.aborted) throw new Error('Cancelled');
    try {
      if (isNativeApp()) {
        const res = await CapacitorHttp.get({
          url: targetUrl,
          headers,
          connectTimeout: 15_000,
          readTimeout: 25_000,
          responseType: 'arraybuffer',
        });
        if (res.status < 200 || res.status >= 400) {
          throw new Error(`HTTP ${res.status}`);
        }
        if (typeof res.data === 'string') {
          const bin = atob(res.data);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
          return bytes;
        }
        if (res.data instanceof ArrayBuffer) return new Uint8Array(res.data);
        return new Uint8Array(res.data as ArrayLike<number>);
      }
      const res = await fetch(targetUrl, {signal, headers});
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return new Uint8Array(await res.arrayBuffer());
    } catch (err) {
      if (signal?.aborted || (err instanceof Error && err.message === 'Cancelled')) throw err;
      lastErr = err;
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Segment indirilemedi');
}

async function downloadAndMuxHlsStream(
  playlistUrl: string,
  mode: string,
  title: string,
  extraOptions: {referer?: string; userAgent?: string} | undefined,
  lang: 'tr' | 'en',
  onProgress: (ratio: number, step: string) => void,
  signal?: AbortSignal
): Promise<ExportItem> {
  const headers: Record<string, string> = {
    'User-Agent': extraOptions?.userAgent?.trim() || BROWSER_USER_AGENT,
  };
  if (extraOptions?.referer?.trim()) {
    headers['Referer'] = extraOptions.referer.trim();
  }

  onProgress(0.14, lang === 'tr' ? 'HLS (.m3u8) listesi okunuyor…' : 'Reading HLS (.m3u8) playlist…');
  let activeUrl = playlistUrl;
  let manifest = await fetchTextWithHeaders(activeUrl, headers, signal);

  if (/#EXT-X-KEY:[^\r\n]*METHOD=(?!NONE)/i.test(manifest)) {
    throw new Error(
      lang === 'tr'
        ? 'Şifreli veya DRM korumalı HLS akışı (.m3u8) doğrudan birleştirilemez.'
        : 'Encrypted or DRM-protected HLS (.m3u8) streams cannot be muxed.'
    );
  }

  // If Master Playlist, pick highest bandwidth stream
  if (/#EXT-X-STREAM-INF:/i.test(manifest)) {
    const lines = manifest.split(/\r?\n/);
    let bestBw = -1;
    let bestUri = '';
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i].trim();
      if (line.startsWith('#EXT-X-STREAM-INF:')) {
        const bwMatch = line.match(/BANDWIDTH=(\d+)/i);
        const bw = bwMatch ? Number(bwMatch[1]) : 0;
        const nextUri = (lines[i + 1] || '').trim();
        if (nextUri && !nextUri.startsWith('#') && bw >= bestBw) {
          bestBw = bw;
          bestUri = nextUri;
        }
      }
    }
    if (bestUri) {
      activeUrl = new URL(bestUri, activeUrl).href;
      manifest = await fetchTextWithHeaders(activeUrl, headers, signal);
      if (/#EXT-X-KEY:[^\r\n]*METHOD=(?!NONE)/i.test(manifest)) {
        throw new Error(
          lang === 'tr'
            ? 'Şifreli veya DRM korumalı HLS akışı (.m3u8) doğrudan birleştirilemez.'
            : 'Encrypted or DRM-protected HLS (.m3u8) streams cannot be muxed.'
        );
      }
    }
  }

  const segUrls: string[] = [];
  for (const rawLine of manifest.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    segUrls.push(new URL(line, activeUrl).href);
  }
  if (segUrls.length === 0) {
    throw new Error(lang === 'tr' ? 'HLS listesinde indirilebilir segment bulunamadı.' : 'No media segments in HLS playlist.');
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  for (let i = 0; i < segUrls.length; i += 1) {
    if (signal?.aborted) throw new Error('Cancelled');
    const bytes = await fetchBinaryWithHeaders(segUrls[i], headers, signal);
    totalBytes += bytes.byteLength;
    if (totalBytes > MAX_FFMPEG_WASM_INPUT_BYTES) {
      throw new Error(
        lang === 'tr'
          ? 'HLS akışı 150 MB cihaz içi FFmpeg sınırını aştı; büyük akışlar için yt-dlp veya sunucu kullanın.'
          : 'HLS stream exceeds 150 MB on-device FFmpeg limit; use yt-dlp or server for large streams.'
      );
    }
    chunks.push(bytes);
    const ratio = 0.18 + ((i + 1) / segUrls.length) * 0.56;
    onProgress(ratio, `HLS ${i + 1}/${segUrls.length} (${formatBytes(totalBytes)})`);
  }

  const tsBlob = new Blob(chunks as unknown as BlobPart[], {type: 'video/mp2t'});
  const tsFile = new File([tsBlob], 'hls-stream.ts', {type: 'video/mp2t'});
  const picked = buildPickedFile(tsFile);
  const targetFmt = mode === 'audio' ? 'mp3' : 'mp4';

  onProgress(0.78, lang === 'tr' ? `FFmpeg ile .${targetFmt} birleştiriliyor…` : `Muxing .${targetFmt} via FFmpeg…`);
  const outputs = await runLocalFfmpegTool(
    'convert',
    [picked],
    {targetFormat: targetFmt},
    (r, s) => onProgress(0.78 + r * 0.2, s),
    signal
  );
  const out = outputs[0];
  if (!out) throw new Error('FFmpeg HLS mux produced no output');

  const mime = out.blob.type || mimeFromExt(targetFmt);
  return {
    id: createId(),
    name: out.name || `morph-hls-${Date.now()}.${targetFmt}`,
    mime,
    size: out.blob.size,
    createdAt: Date.now(),
    tool: title,
    blob: out.blob,
    previewUrl: undefined,
  };
}

export async function downloadBuiltInLink(
  rawUrl: string,
  format: string,
  title: string,
  onProgress: (ratio: number, step: string) => void,
  signal?: AbortSignal,
  prefs?: Prefs,
  extraOptions?: {referer?: string; userAgent?: string; hlsMux?: boolean}
): Promise<ExportItem> {
  const effectivePrefs: Prefs = prefs ?? {
    theme: 'dark',
    preset: 'midnight',
    lang: 'tr',
    serverUrl: '',
    serverToken: '',
    downloadEngine: 'builtin',
    downloadWifiOnly: false,
    cellularLimitMb: 150,
    preferredVideoQuality: '720p',
    autoFallbackEngine: true,
    concurrentFragments: 4,
  };

  const lang = effectivePrefs.lang || 'tr';
  const selectedEngine: DownloadEngineId = effectivePrefs.downloadEngine || 'builtin';
  const quality: VideoQualityPref = effectivePrefs.preferredVideoQuality || '720p';
  const autoFallback = effectivePrefs.autoFallbackEngine !== false;
  const mode = (format || 'video').toLowerCase();

  const withProto = /^https?:\/\//i.test(rawUrl.trim()) ? rawUrl.trim() : `https://${rawUrl.trim()}`;
  const normalized = rewriteCloudDirectUrl(withProto);

  const net = await getLiveNetworkStatus();
  const diag = new DiagnosticSession({
    networkType: net.connectionType,
    metered: net.metered,
    wifiOnly: Boolean(effectivePrefs.downloadWifiOnly),
    cellularLimitMb: effectivePrefs.cellularLimitMb ?? 150,
    selectedEngine,
    mode,
    quality,
    autoFallback,
    concurrentFragments: effectivePrefs.concurrentFragments ?? 4,
    rawUrl: normalized,
  });

  // 1. Enforce Wi-Fi-only / offline policy immediately before touching the network
  try {
    checkNetworkPolicyAgainstStatus(net, effectivePrefs, undefined, lang);
  } catch (policyErr) {
    const msg = policyErr instanceof Error ? policyErr.message : String(policyErr);
    diag.step(selectedEngine, `Ağ politikası engelledi: ${msg}`);
    diag.finish('blocked', {error: msg});
    throw policyErr;
  }

  onProgress(0.12, normalized);

  // Fast direct YouTube cover download works everywhere
  const ytId = extractYouTubeId(normalized);
  if (mode === 'thumbnail' && ytId) {
    try {
      const maxRes = `https://i.ytimg.com/vi/${ytId}/maxresdefault.jpg`;
      const hqRes = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
      const r = await fetch(maxRes, {signal}).then((res) => (res.ok ? res : fetch(hqRes, {signal})));
      if (r.ok) {
        const blob = await r.blob();
        diag.step('builtin', `YouTube kapak görseli indirildi (${formatBytes(blob.size)})`);
        diag.finish('success', {outputBytes: blob.size});
        onProgress(0.96, `youtube-${ytId}-cover.jpg`);
        return {
          id: createId(),
          name: `youtube-${ytId}-cover.jpg`,
          mime: blob.type || 'image/jpeg',
          size: blob.size,
          createdAt: Date.now(),
          tool: title,
          blob,
          previewUrl: URL.createObjectURL(blob),
        };
      }
    } catch {
      // Continue into engine chain if direct fetch fails
    }
  }

  // Set when the HLS muxer failed but the engine chain still gets a chance (see the catch below).
  let hlsMuxError: string | null = null;

  // HLS (.m3u8) -> Single MP4/MP3 Muxer when enabled
  const looksLikeHls = /\.m3u8(?:[?#&]|$)|\/hls2?\//i.test(normalized);
  if (
    looksLikeHls &&
    (Boolean(effectivePrefs.expSnifferHlsMux) || extraOptions?.hlsMux === true) &&
    extraOptions?.hlsMux !== false
  ) {
    // On Android APK, use native parallel HLS -> MediaMuxer first (zero 150 MB limit, handles .m3u8 & #EXTM3U cleanly)
    if (isNativeApp()) {
      try {
        const nativeHls = await downloadNativeHlsStream(
          normalized,
          title,
          effectivePrefs,
          extraOptions,
          onProgress,
          signal
        );
        diag.step('builtin', `Native HLS -> MP4 birleştirildi (${formatBytes(nativeHls.size)})`);
        diag.finish('success', {outputBytes: nativeHls.size});
        return nativeHls;
      } catch (nativeMuxErr) {
        if (signal?.aborted || (nativeMuxErr instanceof Error && nativeMuxErr.message === 'Cancelled')) {
          throw nativeMuxErr;
        }
        const mMsg = nativeMuxErr instanceof Error ? nativeMuxErr.message : String(nativeMuxErr);
        diag.step('builtin', `Native HLS uyarısı: ${mMsg}`);
        if (/şifreli|DRM/i.test(mMsg)) {
          diag.finish('failed', {error: mMsg});
          throw nativeMuxErr;
        }
      }

      try {
        await ensureStoragePermission(true);
        const ytdlpHls = await runSingleEngineAttempt(
          'ytdlp_native',
          normalized,
          mode,
          title,
          effectivePrefs,
          net,
          diag,
          onProgress,
          signal,
          extraOptions
        );
        diag.finish('success', {outputBytes: ytdlpHls.size});
        return ytdlpHls;
      } catch (nativeHlsErr) {
        if (signal?.aborted || (nativeHlsErr instanceof Error && nativeHlsErr.message === 'Cancelled')) {
          throw nativeHlsErr;
        }
        const nMsg = nativeHlsErr instanceof Error ? nativeHlsErr.message : String(nativeHlsErr);
        diag.step('ytdlp_native', `Native yt-dlp HLS uyarısı: ${nMsg}`);
      }
    }

    try {
      const hlsItem = await downloadAndMuxHlsStream(
        normalized,
        mode,
        title,
        extraOptions,
        lang,
        onProgress,
        signal
      );
      diag.step('builtin', `HLS -> MP4 birleştirildi (${formatBytes(hlsItem.size)})`);
      diag.finish('success', {outputBytes: hlsItem.size});
      return hlsItem;
    } catch (hlsErr) {
      const msg = hlsErr instanceof Error ? hlsErr.message : String(hlsErr);
      diag.step('builtin', `HLS muxer uyarısı: ${msg}`);
      if (/DRM|şifreli|150 MB/i.test(msg)) {
        diag.finish('failed', {error: msg});
        throw hlsErr;
      }
      // Keep the real HLS cause; if every later engine fails, the user must see why — not a generic chain error.
      hlsMuxError = msg;
      // Fall through to engine chain (yt-dlp / server) if segment mux failed
    }
  }

  // Build ordered engine chain (primary engine first, then smart fallbacks if autoFallback is enabled)
  const chain: DownloadEngineId[] = [selectedEngine];
  if (autoFallback) {
    if (isNativeApp()) {
      for (const candidate of ['newpipe', 'builtin', 'ytdlp_native'] as DownloadEngineId[]) {
        if (!chain.includes(candidate)) chain.push(candidate);
      }
      if ((effectivePrefs.cobaltUrl || '').trim() && !chain.includes('cobalt')) {
        chain.push('cobalt');
      }
    } else {
      if ((effectivePrefs.cobaltUrl || '').trim() && !chain.includes('cobalt')) {
        chain.push('cobalt');
      }
      if (!chain.includes('builtin')) {
        chain.push('builtin');
      }
    }
  }

  let primaryError: string | null = null;
  let lastError: string | null = null;
  const triedEngines: DownloadEngineId[] = [];

  for (let i = 0; i < chain.length; i++) {
    const engine = chain[i];
    triedEngines.push(engine);
    if (signal?.aborted) {
      diag.step(engine, 'Kullanıcı işlemi iptal etti');
      diag.finish('failed', {error: 'Cancelled'});
      throw new Error('Cancelled');
    }

    try {
      if (i > 0) {
        const prevLabel = getDownloadEngineLabel(chain[i - 1], lang);
        const nextLabel = getDownloadEngineLabel(engine, lang);
        diag.step(engine, `Yedek motor devreye alındı (${nextLabel})`);
        onProgress(
          0.18,
          lang === 'tr'
            ? `${prevLabel} yanıt vermedi — otomatik olarak ${nextLabel} yedek indiricisine geçiliyor…`
            : `${prevLabel} failed — switching automatically to ${nextLabel} backup engine…`
        );
      }
      const item = await runSingleEngineAttempt(
        engine,
        normalized,
        mode,
        title,
        effectivePrefs,
        net,
        diag,
        onProgress,
        signal,
        extraOptions
      );
      if (i > 0) {
        const nextLabel = getDownloadEngineLabel(engine, lang);
        onProgress(
          0.99,
          lang === 'tr' ? `Yedek motor (${nextLabel}) ile indirildi` : `Downloaded via backup engine (${nextLabel})`
        );
      }
      diag.finish('success', {outputBytes: item.size});
      return item;
    } catch (err) {
      if (signal?.aborted || (err instanceof Error && err.message === 'Cancelled')) {
        diag.step(engine, 'İndirme iptal edildi');
        diag.finish('failed', {error: 'Cancelled'});
        throw new Error('Cancelled');
      }
      if (err instanceof NetworkPolicyBlockedError) {
        diag.step(engine, `Ağ sınırı nedeniyle durduruldu: ${err.message}`);
        diag.finish('blocked', {error: err.message});
        throw err;
      }

      const msg = err instanceof Error ? err.message : String(err);
      diag.step(engine, `Hata: ${msg}`);
      if (primaryError === null) primaryError = msg;
      lastError = msg;
    }
  }

  let finalError = primaryError || lastError || (lang === 'tr' ? 'Bağlantı indirilemedi.' : 'Download failed.');
  if (hlsMuxError) {
    // The HLS stream itself is fine — only muxing failed — so point the user at something that actually works.
    const suggestion =
      lang === 'tr'
        ? 'Akış sağlam, birleştirme (mux) başarısız oldu. Motoru "yt-dlp" veya "NewPipe" olarak seçip tekrar dene; Android\'de yt-dlp birleştirmeyi cihazda tamamlar.'
        : 'The stream is fine but muxing failed. Switch the engine to "yt-dlp" or "NewPipe" and retry; on Android, yt-dlp finishes the mux on-device.';
    finalError = `${hlsMuxError}\n${suggestion}`;
  }
  const rep = diag.finish('failed', {error: finalError});
  throw new LinkDownloadError(`${finalError} (Rapor Kodu: ${rep.id})`, {
    triedEngines,
    usedAutoFallback: triedEngines.length > 1,
    isInstagram: isInstagramUrl(normalized),
    isSocial: isSocialPlatformUrl(normalized),
    reportId: rep.id,
  });
}
