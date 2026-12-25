import {CapacitorHttp, PluginListenerHandle} from '@capacitor/core';
import {Directory, Encoding, Filesystem} from '@capacitor/filesystem';
import {
  DownloadEngineId,
  ExportItem,
  JobPhase,
  JobTelemetryMeta,
  Prefs,
  VideoQualityPref,
  buildPickedFile,
  createId,
  extFromMime,
  formatBytes,
  mimeFromExt,
} from '../data/models';
import {DiagnosticSession} from './downloadDiagnostics';
import {muxVideoAndAudioBlobs, runLocalFfmpegTool} from './ffmpegOps';
import {sniffMediaStreams} from './linkMetadata';
import {
  BROWSER_USER_AGENT,
  DebridAccountStatus,
  DebridConfig,
  DebridProviderId,
  HttpJsonFetcher,
  ResolvedMediaTarget,
  extractYouTubeId,
  isInstagramUrl,
  isSocialPlatformUrl,
  looksLikeCloudflareChallenge,
  resolveMediaFromHtml,
  resolveMediaFromHtmlWithIframes,
  resolvePlatformMedia,
  rewriteCloudDirectUrl,
  verifyDebridAccount,
} from './mediaUrlResolver';
import {
  MorphEnginesNative,
  MorphNetworkStatus,
  NativePlaylistExpandResult,
  NetworkPolicyBlockedError,
  checkNetworkPolicyAgainstStatus,
  getLiveNetworkStatus,
  resolveViaCobaltEngine,
} from './morphEnginesBridge';
import {ensureStoragePermission, isNativeApp, writeBlobToNativeChunked} from './nativeBridge';
import {MAX_WEB_MEMORY_BYTES, downloadWithParallelRange} from './rangeChunkDownloader';
import {SiteHeaderRule, matchSiteHeaders} from './urlBatchGenerator';

function resolveCustomSiteHeaders(prefs: Prefs | undefined, targetUrl: string): Record<string, string> {
  const raw = prefs?.dlSiteHeaders;
  if (!raw || typeof raw !== 'string' || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return {};
    return matchSiteHeaders(parsed as SiteHeaderRule[], targetUrl);
  } catch {
    return {};
  }
}
import {getOwnApiHeaders} from './serverApi';

// Thresholds to prevent 32-bit WASM / mobile WebView Out-Of-Memory crashes on 2-hour videos
const MAX_FFMPEG_WASM_INPUT_BYTES = 150 * 1024 * 1024; // 150 MB max for in-browser FFmpeg.wasm transcode
const MAX_NATIVE_IMAGE_PREVIEW_BYTES = 25 * 1024 * 1024; // Read into Blob on Android only for <=25 MB image previews
const MAX_HTML_SNIFF_BYTES = 512 * 1024; // Pages larger than 512 KB without HTML header are binary streams

function isGoogleDriveUrl(url: string): boolean {
  try {
    const h = new URL(url).hostname.toLowerCase();
    return h === 'drive.google.com' || h === 'drive.usercontent.google.com';
  } catch {
    return /drive(?:\.usercontent)?\.google\.com/i.test(url);
  }
}

export function getDebridOnlyHostName(rawUrl: string): string | null {
  try {
    const h = new URL(rawUrl.trim()).hostname.replace(/^www\./, '').toLowerCase();
    if (h === 'mega.nz' || h === 'mega.co.nz') return 'MEGA';
    if (h === 'rapidgator.net' || h.endsWith('.rapidgator.net') || h === 'rg.to') return 'Rapidgator';
    if (h === 'turbobit.net' || h.endsWith('.turbobit.net')) return 'Turbobit';
    if (h === 'nitroflare.com' || h.endsWith('.nitroflare.com')) return 'Nitroflare';
    return null;
  } catch {
    return null;
  }
}

function createMeteredGuard(
  net: MorphNetworkStatus,
  prefs: Prefs,
  lang: 'tr' | 'en',
  onExceeded?: (msg: string) => void
): (bytesLoaded: number) => void {
  const limitMb = typeof prefs.cellularLimitMb === 'number' ? prefs.cellularLimitMb : 150;
  const limitBytes = limitMb > 0 ? limitMb * 1024 * 1024 : 0;
  const isMetered = net.connectionType === 'cellular' || Boolean(net.metered);
  let exceeded = false;
  return (bytesLoaded: number) => {
    if (exceeded || limitBytes <= 0 || !isMetered || bytesLoaded <= limitBytes) return;
    exceeded = true;
    const msg =
      lang === 'tr'
        ? `Mobil veri sınırı (${limitMb} MB) aşıldı; indirme durduruldu.`
        : `Cellular data limit (${limitMb} MB) exceeded; download stopped.`;
    onExceeded?.(msg);
    throw new NetworkPolicyBlockedError(msg);
  };
}

export type LinkProgressCallback = (ratio: number, step: string, meta?: JobTelemetryMeta) => void;

export function formatSafeHostLabel(rawUrl: string): string {
  try {
    const parsed = new URL(/^https?:\/\//i.test(rawUrl.trim()) ? rawUrl.trim() : `https://${rawUrl.trim()}`);
    return parsed.hostname.replace(/^www\./i, '') || 'medya';
  } catch {
    return 'medya';
  }
}

export function sanitizeTelemetryStep(raw: string | undefined): string {
  const input = (raw || '').replace(/[\r\n\t]+/g, ' ').trim();
  if (!input) return '';
  let cleaned = input
    .replace(/https?:\/\/[^\s"'<>]+/gi, (match) => {
      try {
        const u = new URL(match);
        const host = u.hostname.replace(/^www\./i, '');
        const lastSeg = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
        const safeSeg =
          lastSeg && lastSeg.length <= 36 && !/(token|sig|auth|key|exp|hash|pass|secret)/i.test(lastSeg)
            ? `/${lastSeg}`
            : u.pathname && u.pathname !== '/'
              ? '/…'
              : '';
        return `${host}${safeSeg}`;
      } catch {
        return '[bağlantı]';
      }
    })
    .replace(/\bAuthorization\s*[:=]\s*(?:Bearer|Basic|Token)?\s*[^\s,;]+/gi, 'Authorization=[gizli]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{4,}/gi, 'Bearer [gizli]')
    .replace(
      /\b(cookie|set-cookie|x-amz-[a-z0-9-]+|token|signature|sig|auth|apikey|api_key|password|secret)\s*[:=]\s*[^\s,;]+(?:\s*;\s*[A-Za-z0-9_.-]+=[^\s,;]+)*/gi,
      '$1=[gizli]'
    )
    .replace(/([?&](?:t|token|sig|signature|expires|exp|auth|key|hash|sid|session|hdnea|hmac)=)[^&\s]+/gi, '$1[gizli]');
  if (cleaned.length > 140) {
    cleaned = `${cleaned.slice(0, 137)}…`;
  }
  return cleaned;
}

export function inferPhaseFromLine(line: string | undefined, fallback: JobPhase = 'downloading'): JobPhase {
  const s = (line || '').toLowerCase();
  if (!s) return fallback;
  if (/\bhttp\s*(?:error\s*)?429\b|too many requests|hız sınırı|rate[- ]?limit/.test(s)) return 'rate_limited';
  if (/sonlandır|kare zamanlama|mp4 hazır|dosya doğrulanıyor|kaydediliyor|finaliz|ctts/.test(s)) return 'finalizing';
  if (/birleştir|uyarlanıp birleştir|mux|remux|merge/.test(s)) return 'merging';
  if (/zaman damga|izleri analiz|analiz|inspect|probe|scan/.test(s)) return 'analyzing';
  if (/başlatıl|çözümlen|çözül|hazırlan|bağlan|okunuyor|kuyruk|starting|resolving|extracting|connecting|reading|prepar/.test(s)) return 'resolving';
  return fallback;
}

const PHASE_ORDER: Record<JobPhase, number> = {
  resolving: 0,
  downloading: 1,
  processing: 1,
  rate_limited: 1,
  paused: 1,
  offline_wait: 1,
  analyzing: 2,
  merging: 3,
  finalizing: 4,
};

export function preventBackwardPhase(prev: JobPhase | null, next: JobPhase): JobPhase {
  if (!prev) return next;
  if (next === 'rate_limited' || next === 'paused' || next === 'offline_wait') return next;
  // Once downloading, analyzing, merging, or finalizing has begun, never bounce backwards.
  if (PHASE_ORDER[prev] >= PHASE_ORDER.downloading && PHASE_ORDER[next] < PHASE_ORDER[prev]) {
    return prev;
  }
  return next;
}

export interface YtDlpProgressState {
  streamIndex: number;
  lastRawPct: number;
  maxRatio: number;
  downloadStarted: boolean;
  lastPhase: JobPhase | null;
}

export function createYtDlpProgressState(): YtDlpProgressState {
  return {
    streamIndex: 1,
    lastRawPct: -1,
    maxRatio: 0.1,
    downloadStarted: false,
    lastPhase: 'resolving',
  };
}

export function advanceYtDlpProgressState(
  state: YtDlpProgressState,
  ev: {progress: number; etaSec?: number; line?: string},
  mode: string
): {
  ratio: number;
  phase: JobPhase;
  stepText: string;
  indeterminate: boolean;
  lineMeta: Partial<JobTelemetryMeta>;
} {
  const rawLine = (ev.line || '').trim();
  const lowLine = rawLine.toLowerCase();
  const rawProgress = Number(ev.progress);
  const hasValidPct = Number.isFinite(rawProgress) && rawProgress >= 0;
  const pct = hasValidPct ? Math.max(0, Math.min(100, rawProgress)) : 0;
  const lineMeta = parseLineTelemetry(rawLine);

  const isCompanionAudioLine =
    /ses kanalı indiriliyor|video kanalı indiriliyor|companion/i.test(lowLine);
  const isDestinationLine = /\[download\]\s+destination:/i.test(rawLine);
  const rawPhase =
    lineMeta.phase ||
    (isCompanionAudioLine
      ? 'downloading'
      : inferPhaseFromLine(
          rawLine,
          state.downloadStarted || (hasValidPct && rawProgress > 0) ? 'downloading' : 'resolving'
        ));

  // Detect second stream download pass (e.g. yt-dlp video pass 100% -> audio pass 0%, or companion audio)
  if (isCompanionAudioLine) {
    state.streamIndex = Math.max(2, state.streamIndex);
  } else if (
    rawPhase === 'downloading' &&
    state.downloadStarted &&
    ((isDestinationLine && state.lastRawPct >= 50) ||
      (hasValidPct && state.lastRawPct >= 90 && pct <= 15))
  ) {
    state.streamIndex = Math.max(2, state.streamIndex + 1);
  }

  if (hasValidPct && rawProgress > 0 && rawPhase !== 'resolving') {
    state.downloadStarted = true;
  }

  let nextPhase: JobPhase = rawPhase;
  if (state.downloadStarted && nextPhase === 'resolving') {
    nextPhase = 'downloading';
  }
  nextPhase = preventBackwardPhase(state.lastPhase, nextPhase);
  state.lastPhase = nextPhase;

  let computedRatio = state.maxRatio;
  if (nextPhase === 'finalizing') {
    computedRatio = hasValidPct && pct >= 97 ? Math.min(0.99, pct / 100) : Math.max(0.97, state.maxRatio);
  } else if (nextPhase === 'merging') {
    if (hasValidPct && pct >= 88 && pct <= 97) {
      computedRatio = pct / 100;
    } else if (hasValidPct) {
      computedRatio = 0.88 + (pct / 100) * 0.09;
    } else {
      computedRatio = Math.max(0.88, state.maxRatio);
    }
  } else if (nextPhase === 'analyzing') {
    computedRatio = hasValidPct && pct >= 76 && pct <= 92 ? pct / 100 : Math.max(0.84, state.maxRatio);
  } else if (isCompanionAudioLine) {
    if (hasValidPct && pct >= 76 && pct <= 88) {
      computedRatio = pct / 100;
    } else {
      computedRatio = 0.76 + (pct / 100) * 0.12;
    }
  } else if (hasValidPct) {
    if (mode === 'video') {
      if (state.streamIndex <= 1) {
        computedRatio = 0.1 + (pct / 100) * 0.66;
      } else {
        computedRatio = 0.76 + (pct / 100) * 0.12;
      }
    } else {
      if (state.streamIndex <= 1) {
        computedRatio = 0.1 + (pct / 100) * 0.84;
      } else {
        computedRatio = 0.94 + (pct / 100) * 0.03;
      }
    }
  }

  if (hasValidPct && rawPhase === 'downloading' && !isCompanionAudioLine) {
    state.lastRawPct = pct;
  }

  const ratio = state.downloadStarted || nextPhase === 'merging' || nextPhase === 'finalizing'
    ? Math.max(state.maxRatio, Math.min(0.99, computedRatio))
    : Math.min(0.99, computedRatio);
  state.maxRatio = Math.max(state.maxRatio, ratio);

  const etaLabel = ev.etaSec && ev.etaSec > 0 ? ` · ~${ev.etaSec} sn` : '';
  let stepText: string;
  if (nextPhase === 'finalizing') {
    stepText =
      rawLine && !rawLine.startsWith('[')
        ? sanitizeTelemetryStep(rawLine)
        : 'Dosya doğrulanıyor…';
  } else if (nextPhase === 'merging') {
    stepText =
      rawLine && !rawLine.startsWith('[')
        ? sanitizeTelemetryStep(rawLine)
        : 'Video ve ses birleştiriliyor…';
  } else if (isCompanionAudioLine) {
    stepText = sanitizeTelemetryStep(rawLine);
  } else if (nextPhase === 'rate_limited') {
    stepText = sanitizeTelemetryStep(rawLine) || 'Hız sınırı bekleniyor…';
  } else {
    const streamPrefix = mode === 'video' && state.streamIndex >= 2 ? 'Ses kanalı' : 'yt-dlp';
    const shownPct = hasValidPct
      ? Math.round(pct)
      : Math.max(0, Math.min(100, Math.round(((ratio - 0.1) / 0.88) * 100)));
    stepText = `${streamPrefix} %${shownPct}${etaLabel}`;
  }

  return {
    ratio,
    phase: nextPhase,
    stepText,
    indeterminate: !state.downloadStarted && !hasValidPct && nextPhase !== 'merging' && nextPhase !== 'finalizing',
    lineMeta,
  };
}

function parseLineTelemetry(line: string | undefined): Partial<JobTelemetryMeta> {
  const s = (line || '').trim();
  if (!s) return {};
  const out: Partial<JobTelemetryMeta> = {};
  const segMatch = s.match(/\bHLS\s+(\d+)\s*\/\s*(\d+)\b/i);
  if (segMatch) {
    out.segmentsDone = Number(segMatch[1]);
    out.segmentsTotal = Number(segMatch[2]);
  }
  const attemptMatch = s.match(/(?:deneme|attempt)\s*(\d+)\s*\/\s*(\d+)/i);
  if (attemptMatch) {
    const cur = Number(attemptMatch[1]);
    const max = Number(attemptMatch[2]);
    if (Number.isFinite(cur) && cur > 0) out.attempt = cur;
    if (Number.isFinite(max) && max > 0) out.maxAttempts = max;
  }
  const waitMatch = s.match(/(\d+)\s*(?:sn|s)\s*(?:bekleniyor|wait)/i);
  if (waitMatch) {
    const sec = Number(waitMatch[1]);
    if (Number.isFinite(sec) && sec > 0) {
      out.retryAfterSec = sec;
      out.rateLimitUntilMs = Date.now() + sec * 1000;
    }
  }
  if (/\bhttp\s*(?:error\s*)?429\b|too many requests|hız sınırı|rate[- ]?limit/i.test(s)) {
    out.httpStatus = 429;
    out.phase = 'rate_limited';
  }
  const speedMatch = s.match(/(\d+(?:[.,]\d+)?)\s*(B|Ki?B|Mi?B|Gi?B|KB|MB|GB)\/(?:sn|s)\b/i);
  if (speedMatch) {
    const num = parseFloat(speedMatch[1].replace(',', '.'));
    const u = speedMatch[2].toUpperCase();
    if (Number.isFinite(num) && num > 0) {
      const mul = u.startsWith('G') ? 1024 ** 3 : u.startsWith('M') ? 1024 ** 2 : u.startsWith('K') ? 1024 : 1;
      out.speedBps = num * mul;
    }
  }
  const sizeParenMatch = s.match(/\((\d+(?:[.,]\d+)?)\s*(B|KB|MB|GB)\)/i);
  if (sizeParenMatch) {
    const num = parseFloat(sizeParenMatch[1].replace(',', '.'));
    const u = sizeParenMatch[2].toUpperCase();
    if (Number.isFinite(num) && num > 0) {
      const mul = u === 'GB' ? 1024 ** 3 : u === 'MB' ? 1024 ** 2 : u === 'KB' ? 1024 : 1;
      out.bytesLoaded = Math.round(num * mul);
    }
  }
  return out;
}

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

export function sanitizeEngineErrorMessage(raw: string, lang: 'tr' | 'en' = 'tr'): string {
  const input = (raw || '').trim();
  if (!input) {
    return lang === 'tr' ? 'Bilinmeyen indirme hatası.' : 'Unknown download error.';
  }
  if (/^(cancelled|aborted|iptal edildi)$/i.test(input)) {
    return 'Cancelled';
  }

  // Strip verbose yt-dlp / Python warnings that clutter mobile error cards
  let cleaned = input
    .replace(/Deprecated Feature:[\s\S]*?(?=WARNING:|ERROR:|Unable to download|HTTP Error|$)/gi, '')
    .replace(/WARNING:\s*ffmpeg-location[\s\S]*?(?=ERROR:|Unable to download|HTTP Error|$)/gi, '')
    .replace(/\(caused by <[^>]+>\)\)?/gi, '')
    .replace(/ERROR:\s*\[[^\]]+\]\s*\S+?:\s*/gi, '')
    .replace(/Unable to download webpage:\s*/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (/HTTP\s*(?:Error\s*)?429|Too Many Requests|hız sınırı/i.test(cleaned)) {
    return lang === 'tr'
      ? 'Sunucu/CDN hız sınırı algılandı (HTTP 429: Çok fazla istek). Kısa süre bekleyip 1× hızda tekrar dene.'
      : 'Server/CDN rate limit reached (HTTP 429: Too Many Requests). Wait a moment and retry at 1× speed.';
  }
  if (/HTTP\s*(?:Error\s*)?403|Forbidden/i.test(cleaned)) {
    return lang === 'tr'
      ? 'Erişim reddedildi (HTTP 403). Bağlantı süresi dolmuş olabilir veya Referer/Çerez gerekiyor.'
      : 'Access forbidden (HTTP 403). The link may have expired or requires Referer/Cookies.';
  }
  if (/HTTP\s*(?:Error\s*)?401|Unauthorized|Sign in to confirm|login required/i.test(cleaned)) {
    return lang === 'tr'
      ? 'Oturum veya doğrulama gerekiyor (HTTP 401). Hesap çerezi veya farklı motor gerekebilir.'
      : 'Authentication required (HTTP 401). Account cookies or another engine may be required.';
  }
  if (/HTTP\s*(?:Error\s*)?4(?:04|10)|Not Found|Gone/i.test(cleaned)) {
    return lang === 'tr'
      ? 'Medya kaynağı bulunamadı veya bağlantının süresi doldu (HTTP 404/410).'
      : 'Media source not found or link expired (HTTP 404/410).';
  }
  if (/Unsupported URL/i.test(cleaned)) {
    return lang === 'tr'
      ? 'Bu sayfa adresi doğrudan motor tarafından çözümlenemedi. Akış Avcısı (Tarayıcıda Aç & Yakala) ile medyayı yakalayabilirsin.'
      : 'This page URL could not be extracted directly. Try Stream Sniffer (Open Browser & Capture).';
  }
  if (/DRM|Widevine|FairPlay|encrypted/i.test(cleaned) && !cleaned.includes('Şifreli')) {
    return lang === 'tr'
      ? 'İçerik DRM veya şifreleme ile korunuyor; doğrudan indirilemez.'
      : 'Content is DRM-protected or encrypted and cannot be downloaded directly.';
  }
  if (cleaned.length > 220) {
    cleaned = `${cleaned.slice(0, 217)}…`;
  }
  return cleaned || (lang === 'tr' ? 'İndirme tamamlanamadı.' : 'Download failed.');
}

export async function validateDownloadedMediaBlob(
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

  const isHtmlMime = lowerMime.includes('text/html') || lowerMime.includes('application/xhtml');
  const isDocOrXmlMime =
    lowerMime.includes('application/json') ||
    lowerMime.includes('text/plain') ||
    lowerMime.includes('text/xml') ||
    lowerMime.includes('application/xml');

  if (
    isIg &&
    (mode === 'video' || mode === 'audio') &&
    /\/(?:reel|reels)\//i.test(url) &&
    lowerMime.startsWith('image/')
  ) {
    throw new Error(
      lang === 'tr'
        ? 'Instagram Reels video yerine yalnızca kapak görseli döndürdü; yedek motor deneniyor.'
        : 'Instagram Reels returned only a cover image instead of video; trying backup engine.'
    );
  }

  if (isHtmlMime || ((isSocial || mode === 'video' || mode === 'audio' || mode === 'thumbnail') && isDocOrXmlMime)) {
    throw new Error(
      isIg
        ? lang === 'tr'
          ? 'Instagram medya yerine metin/sayfa belgesi döndürdü. Yedek indirici (Cobalt / yt-dlp) veya Ayarlar > İndirme Motorları bölümünden çerez kullanabilirsin.'
          : 'Instagram returned a webpage/document instead of media. Try Cobalt / yt-dlp or add cookies in Settings.'
        : lang === 'tr'
          ? 'Bağlantı doğrudan dosya/medya yerine HTML veya geçersiz metin belgesi döndürdü.'
          : 'The link returned an HTML or invalid text document instead of direct media/file.'
    );
  }

  // Sniff the first 512 bytes of blobs (or < 1 MB payloads) to catch disguised HTML/Cloudflare/JSON error stubs
  if (blob.size <= 1024 * 1024) {
    try {
      const headText = (await blob.slice(0, 512).text())
        .replace(/^\uFEFF/, '')
        .trimStart()
        .toLowerCase();
      const isHtmlOrChallengeStub =
        headText.startsWith('<!doctype') ||
        headText.startsWith('<html') ||
        headText.startsWith('<head') ||
        headText.startsWith('<body') ||
        headText.includes('cf-browser-verification') ||
        headText.includes('just a moment') ||
        headText.includes('attention required! | cloudflare');
      const isApiErrorStub =
        (isSocial || mode === 'video' || mode === 'audio' || mode === 'thumbnail' || mode === 'file') &&
        (headText.startsWith('<?xml') ||
          headText.startsWith('{"message"') ||
          headText.startsWith('{"detail"') ||
          headText.startsWith('{"code"') ||
          headText.startsWith('{"ok":false') ||
          headText.startsWith('{"status":"fail"') ||
          headText.startsWith('{"require_login"') ||
          headText.startsWith('{"error"'));
      if (isHtmlOrChallengeStub || isApiErrorStub) {
        throw new Error(
          isIg
            ? lang === 'tr'
              ? 'Instagram giriş/doğrulama sayfası döndürdü; boş veya geçersiz dosya kaydedilmedi. Yedek indirici (Cobalt / yt-dlp) deneyebilirsin.'
              : 'Instagram returned a login/verification stub; prevented saving an invalid document. Try Cobalt or yt-dlp.'
            : lang === 'tr'
              ? 'İndirilen içerik geçerli bir dosya/medya değil (HTML/koruma sayfası tespit edildi).'
              : 'Downloaded content is not a valid file/media (HTML/challenge stub detected).'
        );
      }
    } catch (e) {
      if (
        e instanceof Error &&
        (e.message.includes('Instagram') ||
          e.message.includes('medya') ||
          e.message.includes('dosya') ||
          e.message.includes('media') ||
          e.message.includes('file'))
      ) {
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

function normalizeNativeHeaders(
  headers: Record<string, string | string[] | undefined> | undefined
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers || {})) {
    const val = Array.isArray(v) ? v[0] : v;
    if (typeof val === 'string' && val.trim()) {
      out[k.toLowerCase()] = val;
    }
  }
  return out;
}

const MAX_NATIVE_TEXT_PROBE_BYTES = 4 * 1024 * 1024;
const BINARY_MIME_RE = /^(?:video|audio|image)\/|application\/(?:octet-stream|zip|x-rar|x-7z|pdf|vnd\.android\.package-archive|x-tar|gzip)/i;

const nativeHttpFetcher: HttpJsonFetcher = {
  async fetchText(url: string, headers?: Record<string, string>) {
    const mergedHeaders = {
      'User-Agent': BROWSER_USER_AGENT,
      Accept: 'text/html,application/json,*/*;q=0.8',
      'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
      ...(headers || {}),
    };
    try {
      const headRes = await CapacitorHttp.request({
        method: 'HEAD',
        url,
        headers: mergedHeaders,
        connectTimeout: 5_000,
        readTimeout: 5_000,
      });
      if (headRes.status >= 200 && headRes.status < 400) {
        const ct = headerLookup(headRes.headers, 'content-type').toLowerCase();
        const cl = Number(headerLookup(headRes.headers, 'content-length') || '0');
        if (BINARY_MIME_RE.test(ct) || (Number.isFinite(cl) && cl > MAX_NATIVE_TEXT_PROBE_BYTES)) {
          return {
            status: headRes.status,
            text: '',
            finalUrl: headRes.url || url,
            contentType: ct,
            headers: normalizeNativeHeaders(headRes.headers),
          };
        }
      }
    } catch {
      // Proceed if HEAD is unsupported
    }
    const res = await CapacitorHttp.get({
      url,
      headers: mergedHeaders,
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
      headers: normalizeNativeHeaders(res.headers),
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
    return {
      status: res.status,
      text,
      headers: normalizeNativeHeaders(res.headers),
    };
  },
  async postForm(url: string, fields: Record<string, string>, headers?: Record<string, string>) {
    const encodedBody = new URLSearchParams(fields).toString();
    const res = await CapacitorHttp.post({
      url,
      data: encodedBody,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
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
      headers: normalizeNativeHeaders(res.headers),
    };
  },
};

export async function testDebridConnection(
  provider: DebridProviderId,
  apiKey: string
): Promise<DebridAccountStatus> {
  const cleanedKey = apiKey.replace(/[\r\n\t\0\s]+/g, '').trim().slice(0, 256);
  if (!cleanedKey) {
    return {
      ok: false,
      provider,
      error: 'Debrid API anahtarı boş olamaz.',
    };
  }
  if (isNativeApp()) {
    return verifyDebridAccount({provider, apiKey: cleanedKey}, nativeHttpFetcher);
  }
  try {
    const res = await fetch('/api/debrid-check', {
      method: 'POST',
      headers: getOwnApiHeaders({'Content-Type': 'application/json'}),
      body: JSON.stringify({provider, apiKey: cleanedKey}),
    });
    const data = (await res.json().catch(() => null)) as DebridAccountStatus | null;
    if (data && typeof data.ok === 'boolean') {
      return data;
    }
    return {
      ok: false,
      provider,
      error: `Doğrulama yanıtı alınamadı (HTTP ${res.status}).`,
    };
  } catch (err) {
    return {
      ok: false,
      provider,
      error: err instanceof Error ? err.message : 'Debrid bağlantı hatası.',
    };
  }
}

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

export function resolvePreferredFileName(
  preferred: string | undefined,
  urlStr: string,
  mime: string,
  headerName?: string | null,
  mode?: string
): string {
  const guessed = guessFilename(urlStr, mime, headerName);
  const raw = (preferred || '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!raw) return guessed;
  const stem = raw
    .replace(/\.(?:m3u8|mpd|ts|m4s|mp4|webm|mkv|mov|mp3|m4a|aac|wav|flac|jpg|jpeg|png|webp|pdf|zip)$/i, '')
    .replace(/[<>:"/\\|?*\x00-\x1F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 96);
  const lowerStem = stem.toLowerCase();
  if (
    !stem ||
    stem.length < 3 ||
    /^(?:bağlantıdan indir|download link|morph-(?:download|hls|media)|play|index|master|playlist|manifest|videoplayback|\d{1,5})(?:\s*\([^)]+\))?$/i.test(
      lowerStem
    )
  ) {
    return guessed;
  }
  const guessedExt = guessed.includes('.') ? guessed.split('.').pop()!.toLowerCase() : '';
  const cleanMime = (mime || '').split(';')[0].trim().toLowerCase();
  const effectiveMime =
    cleanMime && cleanMime !== 'application/octet-stream'
      ? cleanMime
      : guessedExt
        ? mimeFromExt(guessedExt)
        : '';
  const targetExt =
    mode === 'thumbnail'
      ? guessedExt && /^(?:jpg|jpeg|png|webp|gif|avif)$/.test(guessedExt)
        ? guessedExt
        : 'jpg'
      : guessedExt && !/^(?:m3u8|mpd|php|aspx|jsp|html|htm|txt)$/.test(guessedExt)
        ? guessedExt
        : extFromMime(effectiveMime) || (mode === 'file' ? 'bin' : mode === 'audio' ? 'm4a' : 'mp4');
  return `${stem}.${targetExt}`;
}

async function resolveUniqueNativePath(
  directory: Directory,
  prefix: string,
  filename: string,
  maxAttempts = 99
): Promise<{path: string; filename: string}> {
  const safeName = sanitizeNativeFilename(filename);
  const dotIdx = safeName.lastIndexOf('.');
  const stem = dotIdx > 0 ? safeName.slice(0, dotIdx) : safeName;
  const ext = dotIdx > 0 ? safeName.slice(dotIdx) : '';
  const joinPath = (name: string) => (prefix ? `${prefix}/${name}` : name);

  const fileExists = async (candidatePath: string): Promise<boolean> => {
    try {
      await Filesystem.stat({path: candidatePath, directory});
      return true;
    } catch {
      return false;
    }
  };

  const initialPath = joinPath(safeName);
  if (!(await fileExists(initialPath))) {
    return {path: initialPath, filename: safeName};
  }

  for (let n = 2; n <= maxAttempts; n++) {
    const nextName = `${stem} (${n})${ext}`;
    const nextPath = joinPath(nextName);
    if (!(await fileExists(nextPath))) {
      return {path: nextPath, filename: nextName};
    }
  }

  const fallbackName = `${stem}-${Date.now().toString(36).slice(-5)}${ext}`;
  return {path: joinPath(fallbackName), filename: fallbackName};
}

async function streamNativeUrlToDisk(
  targetUrl: string,
  destFilename: string,
  extraHeaders: Record<string, string> | undefined,
  expectedBytes: number | undefined,
  onProgress: LinkProgressCallback,
  signal?: AbortSignal,
  onBytesLoaded?: (bytes: number) => void
): Promise<{directory: Directory; relPath: string; uri: string; size: number}> {
  await ensureStoragePermission(true);

  const safeName = sanitizeNativeFilename(destFilename);
  const dotIdx = safeName.lastIndexOf('.');
  const nameStem = dotIdx > 0 ? safeName.slice(0, dotIdx) : safeName;
  const nameExt = dotIdx > 0 ? safeName.slice(dotIdx) : '';
  const uniqueExternal = await resolveUniqueNativePath(Directory.ExternalStorage, 'Download/Morph', safeName);
  const uniqueFallbackName = `${nameStem}-${Date.now().toString(36).slice(-4)}${nameExt}`;
  const targetCandidates: Array<{dir: Directory; path: string}> = [
    {dir: Directory.ExternalStorage, path: uniqueExternal.path},
    {dir: Directory.ExternalStorage, path: `Download/Morph/${uniqueFallbackName}`},
    {dir: Directory.Documents, path: `Morph/${safeName}`},
    {dir: Directory.External, path: `Morph/${safeName}`},
    {dir: Directory.Cache, path: safeName},
  ];

  let progressListener: PluginListenerHandle | null = null;
  let meteredErr: NetworkPolicyBlockedError | null = null;
  const startMs = Date.now();
  try {
    progressListener = await Filesystem.addListener('progress', (ev) => {
      if (signal?.aborted || meteredErr) return;
      if (ev.bytes > 0 && onBytesLoaded) {
        try {
          onBytesLoaded(ev.bytes);
        } catch (err) {
          if (err instanceof NetworkPolicyBlockedError) {
            meteredErr = err;
            return;
          }
        }
      }
      const total = ev.contentLength > 0 ? ev.contentLength : expectedBytes || 0;
      const elapsedSec = Math.max(0.25, (Date.now() - startMs) / 1000);
      const speedBps = ev.bytes > 0 ? ev.bytes / elapsedSec : undefined;
      if (total > 0) {
        const ratio = Math.min(0.94, 0.25 + (ev.bytes / total) * 0.69);
        onProgress(ratio, `${formatBytes(ev.bytes)} / ${formatBytes(total)}`, {
          isDownload: true,
          phase: 'downloading',
          filename: safeName,
          bytesLoaded: ev.bytes,
          bytesTotal: total,
          speedBps,
          indeterminate: false,
        });
      } else if (ev.bytes > 0) {
        onProgress(-1, `${formatBytes(ev.bytes)}`, {
          isDownload: true,
          phase: 'downloading',
          filename: safeName,
          bytesLoaded: ev.bytes,
          bytesTotal: 0,
          speedBps,
          indeterminate: true,
        });
      }
    });
  } catch {
    // Listener optional
  }

  let lastErr: unknown = null;
  try {
    for (const candidate of targetCandidates) {
      if (meteredErr) throw meteredErr;
      if (signal?.aborted) throw new Error('Cancelled');
      try {
        if (candidate.path.includes('/')) {
          const parentDir = candidate.path.slice(0, candidate.path.lastIndexOf('/'));
          await Filesystem.mkdir({
            path: parentDir,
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

        if (meteredErr) {
          await Filesystem.deleteFile({path: candidate.path, directory: candidate.dir}).catch(() => {});
          throw meteredErr;
        }

        const stat = await Filesystem.stat({
          path: candidate.path,
          directory: candidate.dir,
        });
        if (stat.size > 0 && onBytesLoaded) {
          try {
            onBytesLoaded(stat.size);
          } catch (err) {
            if (err instanceof NetworkPolicyBlockedError) {
              await Filesystem.deleteFile({path: candidate.path, directory: candidate.dir}).catch(() => {});
              throw err;
            }
          }
        }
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
        if (err instanceof NetworkPolicyBlockedError) throw err;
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

export async function extractAudioFromNativeDiskFile(opts: {
  sourcePath: string;
  sourceDirectory: Directory;
  sourceExt: string;
  targetPath: string;
  targetDirectory: Directory;
  onProgress?: (ratio: number) => void;
  signal?: AbortSignal;
}): Promise<{size: number; uri: string; path?: string; filename?: string} | null> {
  if (!isNativeApp() || typeof MorphEnginesNative?.ffmpegRun !== 'function') {
    return null;
  }
  if (opts.signal?.aborted) throw new Error('Cancelled');

  const cacheDir = Directory.Cache;
  const stamp = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const jobId = `morph-audio-${stamp}`;
  const workDirRel = `morph-ff-audio-${stamp}`;
  const safeExt = (opts.sourceExt || 'mp4').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'mp4';
  const srcName = `src.${safeExt}`;
  const outName = 'out.mp3';
  const srcCachePath = `${workDirRel}/${srcName}`;
  const outCachePath = `${workDirRel}/${outName}`;

  const onAbort = () => {
    void MorphEnginesNative.ffmpegCancel?.({jobId}).catch(() => {});
  };
  opts.signal?.addEventListener('abort', onAbort, {once: true});

  try {
    await Filesystem.mkdir({
      path: workDirRel,
      directory: cacheDir,
      recursive: true,
    }).catch(() => {});

    await Filesystem.copy({
      from: opts.sourcePath,
      directory: opts.sourceDirectory,
      to: srcCachePath,
      toDirectory: cacheDir,
    });

    if (opts.signal?.aborted) throw new Error('Cancelled');
    opts.onProgress?.(0.2);

    const runRes = await MorphEnginesNative.ffmpegRun({
      jobId,
      workDirRel,
      args: ['-y', '-i', srcName, '-vn', '-map', '0:a:0', '-c:a', 'libmp3lame', '-b:a', '192k', outName],
    });

    if (opts.signal?.aborted) throw new Error('Cancelled');
    if (!runRes || runRes.rc !== 0) {
      return null;
    }

    const outStat = await Filesystem.stat({path: outCachePath, directory: cacheDir});
    if (!outStat || outStat.size <= 0) {
      return null;
    }

    if (opts.targetPath.includes('/')) {
      const parentDir = opts.targetPath.slice(0, opts.targetPath.lastIndexOf('/'));
      await Filesystem.mkdir({
        path: parentDir,
        directory: opts.targetDirectory,
        recursive: true,
      }).catch(() => {});
    }

    const lastSlash = opts.targetPath.lastIndexOf('/');
    const targetPrefix = lastSlash >= 0 ? opts.targetPath.slice(0, lastSlash) : '';
    const targetBaseName = lastSlash >= 0 ? opts.targetPath.slice(lastSlash + 1) : opts.targetPath;
    const uniqueTarget = await resolveUniqueNativePath(opts.targetDirectory, targetPrefix, targetBaseName);
    const finalTargetPath = uniqueTarget.path;

    await Filesystem.copy({
      from: outCachePath,
      directory: cacheDir,
      to: finalTargetPath,
      toDirectory: opts.targetDirectory,
    });

    const stat = await Filesystem.stat({path: finalTargetPath, directory: opts.targetDirectory});
    const uri = await Filesystem.getUri({path: finalTargetPath, directory: opts.targetDirectory});
    opts.onProgress?.(1);
    return {size: stat.size, uri: uri.uri || stat.uri, path: finalTargetPath, filename: uniqueTarget.filename};
  } catch (err) {
    if (opts.signal?.aborted || (err instanceof Error && /cancel|abort|iptal/i.test(err.message))) {
      throw new Error('Cancelled');
    }
    return null;
  } finally {
    opts.signal?.removeEventListener('abort', onAbort);
    await Filesystem.rmdir({path: workDirRel, directory: cacheDir, recursive: true}).catch(async () => {
      await Filesystem.deleteFile({path: srcCachePath, directory: cacheDir}).catch(() => {});
      await Filesystem.deleteFile({path: outCachePath, directory: cacheDir}).catch(() => {});
    });
  }
}

export async function convertNativeExportItemToAudioIfNeeded(
  item: ExportItem,
  mode: string,
  onProgress: LinkProgressCallback,
  signal: AbortSignal | undefined,
  lang: 'tr' | 'en',
  strictOnFailure = true,
  extractFn: typeof extractAudioFromNativeDiskFile = extractAudioFromNativeDiskFile
): Promise<ExportItem> {
  if (mode !== 'audio') return item;

  const ext = item.name.includes('.') ? item.name.split('.').pop()!.toLowerCase() : '';
  const cleanMime = (item.mime || '').split(';')[0].trim().toLowerCase();
  const mime =
    cleanMime && cleanMime !== 'application/octet-stream' ? cleanMime : mimeFromExt(ext || 'mp4');
  if (!mime.startsWith('video/') || !item.nativePath) return item;

  const dir = (item.nativeDirectory ?? Directory.ExternalStorage) as Directory;
  const baseStem = `${sanitizeNativeFilename(item.name.replace(/\.[^.]+$/, '')) || 'morph-audio'}.mp3`;
  const prefix = dir === Directory.ExternalStorage ? 'Download/Morph' : 'Morph';
  const uniqueTarget = await resolveUniqueNativePath(dir, prefix, baseStem);
  const stem = uniqueTarget.filename;
  const targetPath = uniqueTarget.path;

  onProgress(0.95, lang === 'tr' ? `Ses çıkarılıyor (${stem})…` : `Extracting audio (${stem})…`, {
    isDownload: true,
    phase: 'merging',
    filename: stem,
    indeterminate: true,
  });

  const out = await extractFn({
    sourcePath: item.nativePath,
    sourceDirectory: dir,
    sourceExt: ext || 'mp4',
    targetPath,
    targetDirectory: dir,
    signal,
  }).catch((err) => {
    if (err instanceof Error && err.message === 'Cancelled') throw err;
    return null;
  });

  if (!out) {
    if (strictOnFailure) {
      await Filesystem.deleteFile({path: item.nativePath, directory: dir}).catch(() => {});
      throw new Error(
        lang === 'tr'
          ? 'Ses çıkarma (MP3 dönüşümü) başarısız oldu; video dosyası sessizce kaydedilmedi.'
          : 'Audio extraction (MP3 conversion) failed; video file was not silently saved.'
      );
    }
    const safeExt = extFromMime(mime) || 'mp4';
    const safeName = item.name.toLowerCase().endsWith('.mp3')
      ? `${item.name.slice(0, -4)}.${safeExt}`
      : item.name;
    return {...item, name: safeName, mime};
  }

  const finalPath = out.path || targetPath;
  const finalName = out.filename || stem;
  await Filesystem.deleteFile({path: item.nativePath, directory: dir}).catch(() => {});
  return {
    ...item,
    id: createId(),
    name: finalName,
    mime: 'audio/mpeg',
    size: out.size,
    blob: new Blob([], {type: 'audio/mpeg'}),
    nativeUri: out.uri,
    nativePath: finalPath,
    nativeDirectory: dir,
    previewUrl: undefined,
  };
}

export async function convertVideoBlobToMp3IfRequested(
  blob: Blob,
  filename: string,
  mime: string,
  mode: string,
  onProgress: LinkProgressCallback,
  signal?: AbortSignal,
  transcodeFn?: typeof runLocalFfmpegTool
): Promise<{blob: Blob; filename: string; mime: string}> {
  const ext = filename.includes('.') ? filename.split('.').pop()!.toLowerCase() : '';
  const cleanMime = (mime || '').split(';')[0].trim().toLowerCase();
  const effectiveMime =
    cleanMime && cleanMime !== 'application/octet-stream'
      ? cleanMime
      : (blob.type && blob.type !== 'application/octet-stream' ? blob.type.split(';')[0].trim().toLowerCase() : '') ||
        (ext ? mimeFromExt(ext) : 'application/octet-stream');

  const safeFallbackName =
    effectiveMime.startsWith('video/') && filename.toLowerCase().endsWith('.mp3')
      ? `${filename.slice(0, -4)}.${extFromMime(effectiveMime) || 'mp4'}`
      : filename;

  if (mode !== 'audio' || !effectiveMime.startsWith('video/')) {
    return {blob, filename: safeFallbackName, mime: effectiveMime};
  }
  if (blob.size === 0 || blob.size > MAX_FFMPEG_WASM_INPUT_BYTES) {
    return {blob, filename: safeFallbackName, mime: effectiveMime};
  }
  const base = safeFallbackName.includes('.')
    ? safeFallbackName.slice(0, safeFallbackName.lastIndexOf('.'))
    : safeFallbackName;
  const picked = buildPickedFile(new File([blob], safeFallbackName, {type: effectiveMime}));
  onProgress(0.84, `${base}.mp3`, {phase: 'merging', filename: `${base}.mp3`, indeterminate: false});
  const runner = transcodeFn ?? runLocalFfmpegTool;
  try {
    const converted = await runner(
      'audio_convert',
      [picked],
      {format: 'mp3'},
      (r) =>
        onProgress(0.84 + r * 0.13, `${base}.mp3`, {
          phase: 'merging',
          filename: `${base}.mp3`,
          indeterminate: false,
        }),
      signal
    );
    if (converted[0] && converted[0].blob.size > 0) {
      return {
        blob: converted[0].blob,
        filename: `${base}.mp3`,
        mime: 'audio/mpeg',
      };
    }
  } catch (err) {
    if (signal?.aborted || (err instanceof Error && err.message === 'Cancelled')) {
      throw new Error('Cancelled');
    }
  }
  return {blob, filename: safeFallbackName, mime: effectiveMime};
}

export async function readResponseWithProgress(
  res: Response,
  expectedBytes: number,
  fallbackStep: string,
  onProgress: LinkProgressCallback,
  signal?: AbortSignal,
  maxBytes?: number,
  onBytesLoaded?: (bytes: number) => void
): Promise<Blob> {
  const contentType = res.headers.get('content-type') || 'application/octet-stream';
  if (!res.body) {
    const blob = await res.blob();
    if (maxBytes && blob.size > maxBytes) {
      throw new Error(`Dosya PWA belleği sınırından büyük (${formatBytes(maxBytes)}).`);
    }
    onBytesLoaded?.(blob.size);
    if (expectedBytes > 0 && blob.size !== expectedBytes) {
      throw new Error(
        `Eksik/kesik indirme: ${formatBytes(blob.size)} / beklenen ${formatBytes(expectedBytes)}`
      );
    }
    return blob;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let received = 0;
  const startMs = Date.now();
  let lastEmitMs = 0;

  try {
    while (true) {
      if (signal?.aborted) {
        await reader.cancel().catch(() => {});
        throw new Error('Cancelled');
      }
      const {done, value} = await reader.read();
      if (done) break;
      if (value) {
        if (maxBytes && received + value.byteLength > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new Error(`Dosya PWA belleği sınırından büyük (${formatBytes(maxBytes)}).`);
        }
        chunks.push(value as Uint8Array<ArrayBuffer>);
        received += value.byteLength;
        try {
          onBytesLoaded?.(received);
        } catch (err) {
          await reader.cancel().catch(() => {});
          throw err;
        }
        const now = Date.now();
        if (now - lastEmitMs >= 140) {
          lastEmitMs = now;
          const elapsedSec = Math.max(0.25, (now - startMs) / 1000);
          const speedBps = received / elapsedSec;
          if (expectedBytes > 0) {
            const ratio = Math.min(0.92, 0.25 + (received / expectedBytes) * 0.67);
            onProgress(ratio, `${formatBytes(received)} / ${formatBytes(expectedBytes)}`, {
              isDownload: true,
              phase: 'downloading',
              filename: fallbackStep,
              bytesLoaded: received,
              bytesTotal: expectedBytes,
              speedBps,
              concurrency: 1,
              indeterminate: false,
            });
          } else {
            onProgress(-1, `${formatBytes(received)} · ${fallbackStep}`, {
              isDownload: true,
              phase: 'downloading',
              filename: fallbackStep,
              bytesLoaded: received,
              bytesTotal: 0,
              speedBps,
              concurrency: 1,
              indeterminate: true,
            });
          }
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  if (expectedBytes > 0 && received !== expectedBytes) {
    throw new Error(
      `Eksik/kesik indirme: ${formatBytes(received)} / beklenen ${formatBytes(expectedBytes)}`
    );
  }

  return new Blob(chunks, {type: contentType.split(';')[0].trim() || 'application/octet-stream'});
}

export interface LinkDownloadExtraOptions {
  referer?: string;
  origin?: string;
  cookie?: string;
  userAgent?: string;
  extraHeaders?: Record<string, string>;
  audioUrl?: string;
  pairedAudioUrl?: string;
  strictAudio?: boolean;
  hlsMux?: boolean;
  forceHls?: boolean;
  skipHtmlSniff?: boolean;
  rateLimited?: boolean;
  requestedQuality?: string;
  trimStart?: string;
  trimEnd?: string;
  sponsorBlock?: string | boolean;
  subtitles?: string | boolean;
  embedChapters?: boolean;
  embedMetadata?: boolean;
  preferredFilename?: string;
  // [Roadmap 2.10-4] Pro downloader options
  resumeHashKey?: string;
  separateSrt?: boolean;
  splitChapters?: boolean;
  filenameTemplate?: string;
  poToken?: string;
  proxyUrl?: string;
  forceH264?: boolean;
  rateLimitKbps?: number;
  autoSubFolder?: boolean;
}

async function downloadNativeHlsStream(
  playlistUrl: string,
  title: string,
  prefs: Prefs,
  extraOptions: LinkDownloadExtraOptions | undefined,
  onProgress: LinkProgressCallback,
  signal?: AbortSignal
): Promise<ExportItem> {
  await ensureStoragePermission(true);
  const procId = `morph-hls-${Date.now().toString(36)}`;
  const isRateLimited = Boolean(extraOptions?.rateLimited);
  const concurrency = isRateLimited
    ? 1
    : prefs.proDlRangeAccel === false
      ? 1
      : (prefs.proDlRangeConnections ?? prefs.concurrentFragments ?? 4);
  const cleanFileStem = resolvePreferredFileName(
    extraOptions?.preferredFilename || title,
    playlistUrl,
    'video/mp4',
    undefined,
    'video'
  ).replace(/\.[^.]+$/, '');
  const displayFileName = `${cleanFileStem}.mp4`;
  const hlsStartMs = Date.now();
  onProgress(0.08, 'HLS akışı hazırlanıyor…', {
    isDownload: true,
    phase: 'resolving',
    activeEngine: 'builtin',
    concurrency,
    platform: 'android',
    filename: displayFileName,
  });

  let listener: PluginListenerHandle | null = null;
  let lastHlsPhase: JobPhase | null = 'resolving';
  const onAbort = () => {
    MorphEnginesNative.cancelNewPipe({processId: procId}).catch(() => {});
  };
  signal?.addEventListener('abort', onAbort, {once: true});

  try {
    listener = await MorphEnginesNative.addListener('newpipeProgress', (ev) => {
      if (ev.processId !== procId || signal?.aborted) return;
      const pct = Math.max(0, Math.min(100, Number(ev.progress) || 0));
      const ratio = pct > 0 ? Math.min(0.99, 0.08 + (pct / 100) * 0.91) : -1;
      const parsedMeta = parseLineTelemetry(ev.line);
      const rawPhase = parsedMeta.phase || inferPhaseFromLine(ev.line, 'downloading');
      const phase = preventBackwardPhase(lastHlsPhase, rawPhase);
      lastHlsPhase = phase;
      const liveBytes =
        typeof ev.bytes === 'number' && ev.bytes > 0 ? ev.bytes : parsedMeta.bytesLoaded;
      const elapsedSec = Math.max(0.5, (Date.now() - hlsStartMs) / 1000);
      const liveSpeedBps =
        typeof ev.speedBps === 'number' && ev.speedBps > 0
          ? ev.speedBps
          : parsedMeta.speedBps && parsedMeta.speedBps > 0
            ? parsedMeta.speedBps
            : phase !== 'rate_limited' && liveBytes && liveBytes > 0
              ? liveBytes / elapsedSec
              : undefined;
      onProgress(ratio, ev.line || `HLS %${Math.round(pct)}`, {
        isDownload: true,
        activeEngine: 'builtin',
        concurrency,
        platform: 'android',
        filename: displayFileName,
        phase,
        indeterminate: pct <= 0 && !parsedMeta.segmentsTotal && !liveBytes,
        ...(phase !== 'rate_limited'
          ? {
              httpStatus: undefined,
              retryAfterSec: undefined,
              rateLimitUntilMs: undefined,
              attempt: undefined,
              maxAttempts: undefined,
            }
          : {}),
        ...parsedMeta,
        ...(liveBytes !== undefined ? {bytesLoaded: liveBytes} : {}),
        ...(liveSpeedBps !== undefined ? {speedBps: liveSpeedBps} : {}),
      });
    });

    const res = await MorphEnginesNative.downloadHlsToMp4({
      url: playlistUrl,
      audioUrl: extraOptions?.audioUrl?.trim() || undefined,
      title: cleanFileStem,
      referer: extraOptions?.referer?.trim() || undefined,
      origin: extraOptions?.origin?.trim() || undefined,
      cookie: extraOptions?.cookie?.trim() || undefined,
      userAgent: extraOptions?.userAgent?.trim() || undefined,
      extraHeaders: prefs.dlFullHeaders !== false ? extraOptions?.extraHeaders : undefined,
      hlsFmp4Aes: prefs.dlHlsFmp4Aes !== false,
      hlsResume: prefs.dlHlsResume !== false,
      manifestCache: prefs.dlManifestCache !== false,
      integrityGuard: prefs.dlIntegrityGuard !== false,
      autoNetworkResume: prefs.dlAutoNetworkResume !== false,
      tokenRefresh: prefs.dlTokenRefresh !== false,
      concurrentFragments: concurrency,
      rateLimited: isRateLimited,
      rateLimitKbps: extraOptions?.rateLimitKbps ?? prefs.dlRateLimitKbps ?? 0,
      autoSubFolder: extraOptions?.autoSubFolder ?? Boolean(prefs.dlAutoSubFolder),
      processId: procId,
    });

    const finalMime = res.mimeType || mimeFromExt(res.fileName.split('.').pop() || 'mp4');
    onProgress(0.98, res.fileName, {
      isDownload: true,
      phase: 'finalizing',
      filename: res.fileName,
      bytesLoaded: res.size,
      bytesTotal: res.size,
      activeEngine: 'builtin',
    });
    return {
      id: createId(),
      name: res.fileName,
      mime: finalMime,
      size: res.size,
      createdAt: Date.now(),
      tool: title,
      blob: new Blob([], {type: finalMime}),
      nativeUri: res.uri,
      nativePath: `Download/Morph/${res.fileName}`,
      nativeDirectory: Directory.ExternalStorage,
    };
  } finally {
    signal?.removeEventListener('abort', onAbort);
    if (listener) await listener.remove().catch(() => {});
  }
}

async function downloadNativeMuxedStreams(
  videoUrl: string,
  audioUrl: string,
  title: string,
  extraOptions: LinkDownloadExtraOptions | undefined,
  onProgress: LinkProgressCallback,
  signal?: AbortSignal
): Promise<ExportItem> {
  await ensureStoragePermission(true);
  const procId = `morph-mux-${Date.now().toString(36)}`;
  onProgress(0.08, 'Video ve ses akışları hazırlanıyor…', {
    isDownload: true,
    phase: 'resolving',
    activeEngine: 'builtin',
    platform: 'android',
  });

  let listener: PluginListenerHandle | null = null;
  let lastMuxPhase: JobPhase | null = 'resolving';
  const onAbort = () => {
    MorphEnginesNative.cancelNewPipe({processId: procId}).catch(() => {});
  };
  signal?.addEventListener('abort', onAbort, {once: true});

  try {
    listener = await MorphEnginesNative.addListener('newpipeProgress', (ev) => {
      if (ev.processId !== procId || signal?.aborted) return;
      const pct = Math.max(0, Math.min(100, Number(ev.progress) || 0));
      const ratio = Math.min(0.99, 0.08 + (pct / 100) * 0.91);
      const parsedMeta = parseLineTelemetry(ev.line);
      const rawPhase = parsedMeta.phase || inferPhaseFromLine(ev.line, 'downloading');
      const phase = preventBackwardPhase(lastMuxPhase, rawPhase);
      lastMuxPhase = phase;
      onProgress(ratio, ev.line || `Birleştiriliyor %${Math.round(pct)}`, {
        isDownload: true,
        activeEngine: 'builtin',
        platform: 'android',
        phase,
        indeterminate: false,
        ...parsedMeta,
      });
    });

    const res = await MorphEnginesNative.downloadMuxedStreamsToMp4({
      videoUrl,
      audioUrl,
      title,
      referer: extraOptions?.referer?.trim() || undefined,
      origin: extraOptions?.origin?.trim() || undefined,
      cookie: extraOptions?.cookie?.trim() || undefined,
      userAgent: extraOptions?.userAgent?.trim() || undefined,
      extraHeaders: extraOptions?.extraHeaders,
      strictAudio: extraOptions?.strictAudio === true,
      processId: procId,
    });

    const finalMime = res.mimeType || mimeFromExt(res.fileName.split('.').pop() || 'mp4');
    onProgress(0.98, res.fileName, {
      isDownload: true,
      phase: 'finalizing',
      filename: res.fileName,
      bytesLoaded: res.size,
      bytesTotal: res.size,
      activeEngine: 'builtin',
    });
    return {
      id: createId(),
      name: res.fileName,
      mime: finalMime,
      size: res.size,
      createdAt: Date.now(),
      tool: title,
      blob: new Blob([], {type: finalMime}),
      nativeUri: res.uri,
      nativePath: `Download/Morph/${res.fileName}`,
      nativeDirectory: Directory.ExternalStorage,
    };
  } finally {
    signal?.removeEventListener('abort', onAbort);
    if (listener) await listener.remove().catch(() => {});
  }
}

function parseTrimSecondsSimple(raw?: string): number {
  const s = (raw || '').trim();
  if (!s) return -1;
  const parts = s.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return -1;
  if (parts.length === 1) return parts[0];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return -1;
}

function hasActiveTrimRange(extraOptions: LinkDownloadExtraOptions | undefined, mode: string): boolean {
  if (mode === 'thumbnail' || mode === 'file') return false;
  const start = extraOptions?.trimStart?.trim() || '';
  const end = extraOptions?.trimEnd?.trim() || '';
  if (!start) return false;
  if (end) return true;
  return parseTrimSecondsSimple(start) > 0;
}

async function applyNativePostDownloadTrim(
  item: ExportItem,
  mode: string,
  extraOptions: LinkDownloadExtraOptions | undefined,
  lang: 'tr' | 'en',
  onProgress: LinkProgressCallback,
  signal?: AbortSignal
): Promise<ExportItem> {
  const trimStart = extraOptions?.trimStart?.trim() || '';
  const trimEnd = extraOptions?.trimEnd?.trim() || '';
  if (!isNativeApp() || !hasActiveTrimRange(extraOptions, mode)) {
    return item;
  }
  const sourceRef =
    item.nativeUri && !item.nativeUri.startsWith('content://')
      ? item.nativeUri
      : item.nativePath || item.nativeUri || '';
  if (!sourceRef) return item;
  if (signal?.aborted) throw new Error('Cancelled');

  const procId = `morph-trim-${Date.now().toString(36)}`;
  const onAbort = () => {
    MorphEnginesNative.cancelNewPipe({processId: procId}).catch(() => {});
  };
  signal?.addEventListener('abort', onAbort, {once: true});
  try {
    const rangeLabel = trimEnd ? `${trimStart}–${trimEnd}` : `${trimStart}–∞`;
    onProgress(
      0.95,
      lang === 'tr' ? `Kesit kırpılıyor (${rangeLabel})…` : `Trimming clip (${rangeLabel})…`,
      {
        isDownload: true,
        phase: 'finalizing',
        filename: item.name,
        indeterminate: true,
      }
    );
    const trimmed = await MorphEnginesNative.trimDownloadedMedia({
      filePath: sourceRef,
      trimStart,
      trimEnd,
      audioOnly: mode === 'audio',
      deleteSource: true,
      processId: procId,
    });
    if (signal?.aborted) throw new Error('Cancelled');
    const finalMime = trimmed.mimeType || item.mime;
    onProgress(0.99, trimmed.fileName, {
      isDownload: true,
      phase: 'finalizing',
      filename: trimmed.fileName,
      bytesLoaded: trimmed.size,
      bytesTotal: trimmed.size,
      indeterminate: false,
    });
    return {
      ...item,
      name: trimmed.fileName,
      mime: finalMime,
      size: trimmed.size,
      blob: new Blob([], {type: finalMime}),
      nativeUri: trimmed.uri,
      nativePath: `Download/Morph/${trimmed.fileName}`,
      nativeDirectory: Directory.ExternalStorage,
    };
  } catch (err) {
    if (signal?.aborted || (err instanceof Error && /cancelled|iptal/i.test(err.message))) {
      throw new Error('Cancelled');
    }
    const msg = err instanceof Error ? err.message : String(err);
    if (/not implemented|unimplemented|does not exist/i.test(msg)) {
      onProgress(
        0.99,
        lang === 'tr'
          ? 'Kırpma bu cihaz sürümünde desteklenmiyor; tam dosya kaydedildi.'
          : 'Trimming is not supported on this build; the full file was saved.',
        {
          isDownload: true,
          phase: 'finalizing',
          filename: item.name,
          bytesLoaded: item.size,
          bytesTotal: item.size,
        }
      );
      return item;
    }
    throw err;
  } finally {
    signal?.removeEventListener('abort', onAbort);
  }
}

async function finalizeNativeDiskDownload(
  resolved: ResolvedMediaTarget | null,
  fallbackUrl: string,
  mode: string,
  title: string,
  net: MorphNetworkStatus,
  prefs: Prefs,
  onProgress: LinkProgressCallback,
  signal?: AbortSignal,
  extraOptions?: LinkDownloadExtraOptions
): Promise<ExportItem> {
  const lang = prefs.lang || 'tr';
  if (resolved?.isCloudflareBlocked) {
    throw new Error(
      lang === 'tr'
        ? 'Site Cloudflare doğrulama koruması döndürdü. Akış Avcısı (Tarayıcıda Aç & Yakala) ile doğrulamayı geçip yakalayabilirsiniz.'
        : 'Site returned a Cloudflare challenge. Use Stream Sniffer (Open Browser & Capture) to pass verification and grab the file.'
    );
  }
  if (resolved?.expectedBytes) {
    checkNetworkPolicyAgainstStatus(net, prefs, resolved.expectedBytes, lang);
  }

  const targetUrl = resolved?.url || fallbackUrl;
  const initialGuessMime =
    mode === 'thumbnail'
      ? 'image/jpeg'
      : mode === 'audio'
        ? 'audio/mp4'
        : mode === 'file'
          ? 'application/octet-stream'
          : 'video/mp4';
  const initialName = resolvePreferredFileName(
    extraOptions?.preferredFilename || title,
    targetUrl,
    initialGuessMime,
    resolved?.suggestedName,
    mode
  );
  onProgress(0.1, initialName, {
    isDownload: true,
    phase: 'downloading',
    filename: initialName,
    platform: 'android',
  });

  const effectiveReferer = resolved?.headers?.Referer || resolved?.headers?.referer || extraOptions?.referer || '';
  const effectiveOrigin = resolved?.headers?.Origin || resolved?.headers?.origin || extraOptions?.origin || '';
  const effectiveCookie = resolved?.headers?.Cookie || resolved?.headers?.cookie || extraOptions?.cookie || '';
  const effectiveUa = resolved?.headers?.['User-Agent'] || resolved?.headers?.['user-agent'] || extraOptions?.userAgent || '';

  const nativeExtraHeaders: Record<string, string> = {};
  const mergedHeaderSource: Record<string, string> = {
    ...(prefs.dlFullHeaders !== false && extraOptions?.extraHeaders ? extraOptions.extraHeaders : {}),
    ...(resolved?.headers || {}),
  };
  for (const [k, v] of Object.entries(mergedHeaderSource)) {
    const lk = k.toLowerCase();
    if (
      lk === 'referer' ||
      lk === 'origin' ||
      lk === 'cookie' ||
      lk === 'user-agent' ||
      lk === 'host' ||
      lk === 'content-length' ||
      lk === 'range'
    ) {
      continue;
    }
    if (typeof v === 'string' && v.trim()) {
      nativeExtraHeaders[k] = v;
    }
  }

  const meteredGuard = createMeteredGuard(net, prefs, lang);

  // Primary Android native disk downloader (multi-connection Range + pause/resume .morphpart, zero RAM limit)
  const runNativeDiskJob = async (
    urlToFetch: string,
    fileNameHint: string,
    refererHdr: string,
    uaHdr: string
  ): Promise<ExportItem> => {
    await ensureStoragePermission(true);
    const procId = `morph-disk-${Date.now().toString(36)}`;
    const conns =
      prefs.concurrentFragments === 1
        ? 1
        : (prefs.proDlRangeConnections ?? prefs.concurrentFragments ?? 4);
    let listener: PluginListenerHandle | null = null;
    let meteredExceededErr: NetworkPolicyBlockedError | null = null;
    const onAbort = () => {
      MorphEnginesNative.cancelDiskDownload({processId: procId}).catch(() => {});
    };
    signal?.addEventListener('abort', onAbort, {once: true});
    try {
      listener = await MorphEnginesNative.addListener('diskProgress', (ev) => {
        if (ev.processId !== procId || signal?.aborted || meteredExceededErr) return;
        const observedBytes = ev.total > 0 ? Math.max(ev.bytes || 0, ev.total) : ev.bytes || 0;
        if (observedBytes > 0) {
          try {
            meteredGuard(observedBytes);
          } catch (err) {
            if (err instanceof NetworkPolicyBlockedError) {
              meteredExceededErr = err;
              MorphEnginesNative.cancelDiskDownload({processId: procId}).catch(() => {});
              return;
            }
          }
        }
        if (ev.state === 'offline_wait') {
          const ratio = ev.total > 0 ? Math.min(0.96, 0.1 + (ev.bytes / ev.total) * 0.86) : -1;
          onProgress(
            ratio,
            lang === 'tr'
              ? 'İnternet bağlantısı bekleniyor (otomatik devam)…'
              : 'Waiting for network reconnection (auto-resume)…',
            {
              isDownload: true,
              phase: 'offline_wait',
              filename: fileNameHint,
              bytesLoaded: ev.bytes > 0 ? ev.bytes : undefined,
              bytesTotal: ev.total > 0 ? ev.total : undefined,
              concurrency: conns,
              indeterminate: true,
            }
          );
          return;
        }
        if (ev.state === 'rate_limited') {
          const sec = Math.max(1, Number(ev.retryAfterSec) || 1);
          const ratio = ev.total > 0 ? Math.min(0.96, 0.1 + (ev.bytes / ev.total) * 0.86) : -1;
          onProgress(
            ratio,
            lang === 'tr'
              ? `HTTP 429 hız sınırı · ${sec} sn bekleniyor`
              : `HTTP 429 rate limit · waiting ${sec}s`,
            {
              isDownload: true,
              phase: 'rate_limited',
              filename: fileNameHint,
              bytesLoaded: ev.bytes > 0 ? ev.bytes : undefined,
              bytesTotal: ev.total > 0 ? ev.total : undefined,
              concurrency: conns,
              httpStatus: ev.httpStatus || 429,
              retryAfterSec: sec,
              rateLimitUntilMs: Date.now() + sec * 1000,
              attempt: ev.attempt,
              maxAttempts: 4,
              indeterminate: ev.total <= 0 && !(ev.bytes > 0),
            }
          );
          return;
        }
        const speedStr = ev.speedBps > 0 ? ` · ${formatBytes(ev.speedBps)}/${lang === 'tr' ? 'sn' : 's'}` : '';
        if (ev.total > 0) {
          const ratio = Math.min(0.96, 0.1 + (ev.bytes / ev.total) * 0.86);
          onProgress(ratio, `${formatBytes(ev.bytes)} / ${formatBytes(ev.total)}${speedStr}`, {
            isDownload: true,
            phase: 'downloading',
            filename: fileNameHint,
            bytesLoaded: ev.bytes,
            bytesTotal: ev.total,
            speedBps: ev.speedBps > 0 ? ev.speedBps : undefined,
            concurrency: conns,
            httpStatus: undefined,
            retryAfterSec: undefined,
            rateLimitUntilMs: undefined,
            indeterminate: false,
          });
        } else if (ev.bytes > 0) {
          onProgress(-1, `${formatBytes(ev.bytes)}${speedStr}`, {
            isDownload: true,
            phase: 'downloading',
            filename: fileNameHint,
            bytesLoaded: ev.bytes,
            bytesTotal: 0,
            speedBps: ev.speedBps > 0 ? ev.speedBps : undefined,
            concurrency: conns,
            httpStatus: undefined,
            retryAfterSec: undefined,
            rateLimitUntilMs: undefined,
            indeterminate: true,
          });
        }
      });

      const res = await MorphEnginesNative.downloadUrlToDisk({
        url: urlToFetch,
        fileName: fileNameHint,
        referer: refererHdr || undefined,
        origin: effectiveOrigin || undefined,
        cookie: effectiveCookie || undefined,
        userAgent: uaHdr || undefined,
        extraHeaders: Object.keys(nativeExtraHeaders).length > 0 ? nativeExtraHeaders : undefined,
        autoNetworkResume: prefs.dlAutoNetworkResume !== false,
        integrityGuard: prefs.dlIntegrityGuard !== false,
        tokenRefresh: prefs.dlTokenRefresh !== false,
        connections: conns,
        rateLimitKbps: extraOptions?.rateLimitKbps ?? prefs.dlRateLimitKbps ?? 0,
        resumeHashKey: extraOptions?.resumeHashKey?.trim() || undefined,
        autoSubFolder: extraOptions?.autoSubFolder ?? Boolean(prefs.dlAutoSubFolder),
        processId: procId,
      });

      if (meteredExceededErr) {
        await Filesystem.deleteFile({
          path: `Download/Morph/${res.fileName}`,
          directory: Directory.ExternalStorage,
        }).catch(() => {});
        throw meteredExceededErr;
      }

      const diskExt = res.fileName.includes('.') ? res.fileName.split('.').pop()!.toLowerCase() : '';
      const rawResMime = (res.mimeType || '').split(';')[0].trim().toLowerCase();
      const finalMime =
        rawResMime && rawResMime !== 'application/octet-stream'
          ? rawResMime
          : mimeFromExt(diskExt || 'mp4') || initialGuessMime;
      onProgress(0.98, res.fileName, {
        isDownload: true,
        phase: 'finalizing',
        filename: res.fileName,
        bytesLoaded: res.size,
        bytesTotal: res.size,
        indeterminate: false,
      });
      const baseItem: ExportItem = {
        id: createId(),
        name: res.fileName,
        mime: finalMime,
        size: res.size,
        createdAt: Date.now(),
        tool: title,
        blob: new Blob([], {type: finalMime}),
        nativeUri: res.uri,
        nativePath: `Download/Morph/${res.fileName}`,
        nativeDirectory: Directory.ExternalStorage,
      };
      const audioChecked = await convertNativeExportItemToAudioIfNeeded(
        baseItem,
        mode,
        onProgress,
        signal,
        lang
      );
      return await applyNativePostDownloadTrim(audioChecked, mode, extraOptions, lang, onProgress, signal);
    } catch (jobErr) {
      if (meteredExceededErr) throw meteredExceededErr;
      throw jobErr;
    } finally {
      signal?.removeEventListener('abort', onAbort);
      if (listener) await listener.remove().catch(() => {});
    }
  };

  try {
    return await runNativeDiskJob(targetUrl, initialName, effectiveReferer, effectiveUa);
  } catch (nativeDiskErr) {
    if (nativeDiskErr instanceof NetworkPolicyBlockedError) {
      throw nativeDiskErr;
    }
    if (signal?.aborted || (nativeDiskErr instanceof Error && /cancelled|iptal/i.test(nativeDiskErr.message))) {
      throw new Error('Cancelled');
    }
    const errMsg = nativeDiskErr instanceof Error ? nativeDiskErr.message : String(nativeDiskErr);
    if (errMsg.includes('HLS_MANIFEST_DETECTED')) {
      const rawHls = await downloadNativeHlsStream(
        targetUrl,
        title,
        prefs,
        {
          ...extraOptions,
          referer: effectiveReferer || extraOptions?.referer,
          origin: effectiveOrigin || extraOptions?.origin,
          cookie: effectiveCookie || extraOptions?.cookie,
          userAgent: effectiveUa || extraOptions?.userAgent,
        },
        onProgress,
        signal
      );
      const trimmedHls = await applyNativePostDownloadTrim(rawHls, mode, extraOptions, lang, onProgress, signal);
      return await convertNativeExportItemToAudioIfNeeded(trimmedHls, mode, onProgress, signal, lang, true);
    }
    if (/HTML|koruma sayfası|web sayfası/i.test(errMsg)) {
      if (isGoogleDriveUrl(targetUrl)) {
        throw new Error(
          lang === 'tr'
            ? 'Google Drive onay sayfası döndürdü; dosya indirilemedi. Bağlantıyı tarayıcıda açıp onaylayın veya doğrudan indirme linkini kullanın.'
            : 'Google Drive returned a confirmation page; open in browser and confirm, or use a direct download link.'
        );
      }
      // Attempt one-shot HTML/iframe extraction before giving up
      try {
        const htmlRes = await nativeHttpFetcher.fetchText(
          targetUrl,
          effectiveReferer ? {Referer: effectiveReferer} : undefined
        );
        if (looksLikeCloudflareChallenge(htmlRes.text)) {
          throw new Error(
            'Site Cloudflare koruması döndürdü. Akış Avcısı (Tarayıcıda Aç & Yakala) ile doğrulamayı geçip yakalayabilirsiniz.'
          );
        }
        const nested = await resolveMediaFromHtmlWithIframes(
          htmlRes.text,
          mode,
          htmlRes.finalUrl || targetUrl,
          nativeHttpFetcher
        );
        if (nested?.url) {
          if (/\.m3u8(?:[?#&]|$)|\/hls2?\//i.test(nested.url) && extraOptions?.hlsMux !== false) {
            const rawNestedHls = await downloadNativeHlsStream(
              nested.url,
              title,
              prefs,
              {...extraOptions, referer: nested.referer || effectiveReferer},
              onProgress,
              signal
            );
            const trimmedNestedHls = await applyNativePostDownloadTrim(
              rawNestedHls,
              mode,
              extraOptions,
              lang,
              onProgress,
              signal
            );
            return await convertNativeExportItemToAudioIfNeeded(
              trimmedNestedHls,
              mode,
              onProgress,
              signal,
              lang,
              true
            );
          }
          const nestedName = resolvePreferredFileName(
            extraOptions?.preferredFilename || title,
            nested.url,
            initialGuessMime,
            resolved?.suggestedName,
            mode
          );
          return await runNativeDiskJob(nested.url, nestedName, nested.referer || effectiveReferer, effectiveUa);
        }
      } catch (nestedErr) {
        if (nestedErr instanceof NetworkPolicyBlockedError) throw nestedErr;
        if (nestedErr instanceof Error && /Cloudflare|Cancelled/i.test(nestedErr.message)) {
          throw nestedErr;
        }
      }
      throw nativeDiskErr;
    }
    // Only fall back to Capacitor Filesystem.downloadFile if downloadUrlToDisk method itself is unavailable
    if (!/not implemented|unimplemented|does not exist/i.test(errMsg)) {
      throw nativeDiskErr;
    }
  }

  let diskFile = await streamNativeUrlToDisk(
    targetUrl,
    initialName,
    resolved?.headers,
    resolved?.expectedBytes,
    onProgress,
    signal,
    meteredGuard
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
    if (isGoogleDriveUrl(targetUrl) && !htmlContent.trimStart().toUpperCase().startsWith('#EXTM3U')) {
      throw new Error(
        lang === 'tr'
          ? 'Google Drive onay sayfası döndürdü; dosya indirilemedi. Bağlantıyı tarayıcıda açıp onaylayın veya doğrudan indirme linkini kullanın.'
          : 'Google Drive returned a confirmation page; open in browser and confirm, or use a direct download link.'
      );
    }
    if (htmlContent.trimStart().toUpperCase().startsWith('#EXTM3U')) {
      if (isNativeApp()) {
        const rawFallbackHls = await downloadNativeHlsStream(
          targetUrl,
          title,
          prefs,
          extraOptions,
          onProgress,
          signal
        );
        const trimmedFallbackHls = await applyNativePostDownloadTrim(
          rawFallbackHls,
          mode,
          extraOptions,
          lang,
          onProgress,
          signal
        );
        return await convertNativeExportItemToAudioIfNeeded(
          trimmedFallbackHls,
          mode,
          onProgress,
          signal,
          lang,
          true
        );
      }
      return await downloadAndMuxHlsStream(targetUrl, mode, title, extraOptions, lang, onProgress, signal);
    }
    const nested = await resolveMediaFromHtmlWithIframes(htmlContent, mode, targetUrl, nativeHttpFetcher);
    const extractedUrl = nested?.url || resolveMediaFromHtml(htmlContent, mode, targetUrl);
    if (!extractedUrl) {
      throw new Error(
        isInstagramUrl(targetUrl)
          ? 'Instagram medya akışı doğrulamaya takıldı. Yedek indirici (Cobalt / yt-dlp) veya çerez profili ile deneyebilirsin.'
          : 'Bu bağlantıdan doğrudan medya akışı çıkarılamadı. Akış Avcısı (Tarayıcıda Aç & Yakala) veya farklı bir motor deneyebilirsin.'
      );
    }
    finalName = resolvePreferredFileName(
      extraOptions?.preferredFilename || title,
      extractedUrl,
      initialGuessMime,
      resolved?.suggestedName,
      mode
    );
    onProgress(0.35, finalName);
    diskFile = await streamNativeUrlToDisk(
      extractedUrl,
      finalName,
      nested?.referer ? {Referer: nested.referer} : undefined,
      undefined,
      onProgress,
      signal,
      meteredGuard
    );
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
  const derivedMime = finalExt ? mimeFromExt(finalExt) : '';
  const finalMime =
    derivedMime && derivedMime !== 'application/octet-stream' ? derivedMime : initialGuessMime;

  if (mode === 'audio' && finalMime.startsWith('video/')) {
    const mp3Stem = sanitizeNativeFilename(finalName.replace(/\.[^.]+$/, '')) || 'morph-audio';
    const mp3BaseName = `${mp3Stem}.mp3`;
    const mp3Prefix = diskFile.directory === Directory.ExternalStorage ? 'Download/Morph' : 'Morph';
    const uniqueMp3 = await resolveUniqueNativePath(diskFile.directory, mp3Prefix, mp3BaseName);
    const mp3Name = uniqueMp3.filename;
    const mp3Path = uniqueMp3.path;

    const nativeMp3 = await extractAudioFromNativeDiskFile({
      sourcePath: diskFile.relPath,
      sourceDirectory: diskFile.directory,
      sourceExt: finalExt || 'mp4',
      targetPath: mp3Path,
      targetDirectory: diskFile.directory,
      signal,
    }).catch((err) => {
      if (err instanceof Error && err.message === 'Cancelled') throw err;
      return null;
    });

    if (nativeMp3) {
      const finalMp3Name = nativeMp3.filename || mp3Name;
      const finalMp3Path = nativeMp3.path || mp3Path;
      await Filesystem.deleteFile({path: diskFile.relPath, directory: diskFile.directory}).catch(() => {});
      onProgress(0.98, finalMp3Name);
      return await applyNativePostDownloadTrim(
        {
          id: createId(),
          name: finalMp3Name,
          mime: 'audio/mpeg',
          size: nativeMp3.size,
          createdAt: Date.now(),
          tool: title,
          blob: new Blob([], {type: 'audio/mpeg'}),
          nativeUri: nativeMp3.uri,
          nativePath: finalMp3Path,
          nativeDirectory: diskFile.directory,
        },
        mode,
        extraOptions,
        lang,
        onProgress,
        signal
      );
    }

    if (diskFile.size <= MAX_FFMPEG_WASM_INPUT_BYTES) {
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
            const wasmMp3Path = `${mp3Prefix}/${sanitizeNativeFilename(mp3Media.filename)}`;
            const mp3Uri = await writeBlobToNativeChunked(mp3Media.blob, wasmMp3Path, diskFile.directory);
            onProgress(0.98, mp3Media.filename);
            const mp3Item: ExportItem = {
              id: createId(),
              name: mp3Media.filename,
              mime: mp3Media.mime,
              size: mp3Media.blob.size,
              createdAt: Date.now(),
              tool: title,
              blob: mp3Media.blob,
              nativeUri: mp3Uri,
              nativePath: wasmMp3Path,
              nativeDirectory: diskFile.directory,
            };
            return await applyNativePostDownloadTrim(mp3Item, mode, extraOptions, lang, onProgress, signal);
          }
        }
      } catch (convErr) {
        if (convErr instanceof Error && convErr.message === 'Cancelled') throw convErr;
        // Keep original file if transcode is skipped
      }
    } else {
      onProgress(
        0.99,
        lang === 'tr'
          ? 'Ses dönüştürme atlandı; video dosyası olduğu gibi kaydedildi.'
          : 'Audio conversion skipped; video file saved as-is.',
        {
          isDownload: true,
          phase: 'finalizing',
          filename: finalName,
          bytesLoaded: diskFile.size,
          bytesTotal: diskFile.size,
        }
      );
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
  const diskItem: ExportItem = {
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
  return await applyNativePostDownloadTrim(diskItem, mode, extraOptions, lang, onProgress, signal);
}

async function runSingleEngineAttempt(
  engineId: DownloadEngineId,
  normalized: string,
  mode: string,
  title: string,
  prefs: Prefs,
  net: MorphNetworkStatus,
  diag: DiagnosticSession,
  rawOnProgress: LinkProgressCallback,
  signal?: AbortSignal,
  extraOptions?: LinkDownloadExtraOptions
): Promise<ExportItem> {
  const onProgress: LinkProgressCallback = (ratio, step, meta) => {
    rawOnProgress(ratio, step, {
      activeEngine: engineId,
      ...meta,
    });
  };
  const quality: VideoQualityPref = prefs.preferredVideoQuality || '720p';
  const effectiveQuality = extraOptions?.requestedQuality?.trim() || quality;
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
    const isRateLimited = Boolean(extraOptions?.rateLimited);
    const effectiveFragments = isRateLimited ? 1 : (prefs.concurrentFragments ?? 4);
    diag.step('ytdlp_native', `Yerel Python/yt-dlp işlemi başlatılıyor (${effectiveQuality}, ${effectiveFragments}× parça${isRateLimited ? ', yavaş mod' : ''})`);
    onProgress(0.08, 'yt-dlp akışları hazırlanıyor…', {
      phase: 'resolving',
      concurrency: effectiveFragments,
      platform: 'android',
      indeterminate: true,
    });

    let listener: PluginListenerHandle | null = null;
    const onAbort = () => {
      MorphEnginesNative.cancelYtDlp({processId: procId}).catch(() => {});
    };
    signal?.addEventListener('abort', onAbort, {once: true});

    try {
      const ytProgressState = createYtDlpProgressState();
      let lastYtPhase: JobPhase | null = 'resolving';
      listener = await MorphEnginesNative.addListener('ytdlpProgress', (ev) => {
        if (ev.processId !== procId || signal?.aborted) return;
        const step = advanceYtDlpProgressState(ytProgressState, ev, mode);
        const nextPhase = preventBackwardPhase(lastYtPhase, step.phase);
        lastYtPhase = nextPhase;
        onProgress(step.ratio, step.stepText, {
          ...step.lineMeta,
          phase: nextPhase,
          concurrency: effectiveFragments,
          platform: 'android',
          indeterminate: step.indeterminate,
        });
      });

      let effectiveYtDlpCookie = extraOptions?.cookie?.trim() || '';
      if (!effectiveYtDlpCookie && isNativeApp() && isInstagramUrl(normalized)) {
        try {
          const cookieRes = await MorphEnginesNative.getWebViewCookie({url: normalized});
          if (cookieRes?.cookie?.trim()) {
            effectiveYtDlpCookie = cookieRes.cookie.trim();
          }
        } catch {
          // Ignore cookie lookup failure; never log cookie values
        }
      }

      const res = await MorphEnginesNative.downloadWithYtDlp({
        url: normalized,
        mode,
        quality: effectiveQuality,
        concurrentFragments: effectiveFragments,
        processId: procId,
        referer: extraOptions?.referer?.trim() || undefined,
        origin: extraOptions?.origin?.trim() || undefined,
        cookie: effectiveYtDlpCookie || undefined,
        userAgent: extraOptions?.userAgent?.trim() || undefined,
        extraHeaders: prefs.dlFullHeaders !== false ? extraOptions?.extraHeaders : undefined,
        integrityGuard: prefs.dlIntegrityGuard !== false,
        rateLimited: isRateLimited,
        trimStart: extraOptions?.trimStart?.trim() || undefined,
        trimEnd: extraOptions?.trimEnd?.trim() || undefined,
        sponsorBlock: extraOptions?.sponsorBlock,
        subtitles: extraOptions?.subtitles,
        embedChapters: extraOptions?.embedChapters,
        embedMetadata: extraOptions?.embedMetadata,
        rateLimitKbps: extraOptions?.rateLimitKbps ?? prefs.dlRateLimitKbps ?? 0,
        poToken: (extraOptions?.poToken ?? prefs.dlPoToken ?? '').trim() || undefined,
        proxyUrl: (extraOptions?.proxyUrl ?? prefs.dlProxyUrl ?? '').trim() || undefined,
        forceH264: extraOptions?.forceH264 ?? Boolean(prefs.dlForceH264),
        filenameTemplate: (extraOptions?.filenameTemplate ?? prefs.dlFilenameTemplate ?? '').trim() || undefined,
        autoSubFolder: extraOptions?.autoSubFolder ?? Boolean(prefs.dlAutoSubFolder),
        separateSrt: Boolean(extraOptions?.separateSrt),
        splitChapters: Boolean(extraOptions?.splitChapters),
      });

      diag.setEffectiveEngine('ytdlp_native', res.ytdlpVersion || '0.18.1');
      const resTag =
        res.actualWidth && res.actualHeight ? ` · ${res.actualWidth}×${res.actualHeight}` : '';
      diag.step('ytdlp_native', `İndirildi: ${res.fileName} (${formatBytes(res.size)}${resTag})`);

      let qualityNotice: string | undefined;
      if (
        mode === 'video' &&
        res.requestedHeight &&
        res.requestedHeight > 0 &&
        res.actualHeight &&
        res.actualHeight > 0 &&
        res.actualHeight < res.requestedHeight
      ) {
        qualityNotice =
          lang === 'tr'
            ? `İstenen ${res.requestedHeight}p bu kaynakta yok; ${res.actualHeight}p olarak indirildi.`
            : `Requested ${res.requestedHeight}p unavailable; downloaded as ${res.actualHeight}p.`;
        diag.step('ytdlp_native', qualityNotice);
      }

      const finalMime = res.mimeType || mimeFromExt(res.fileName.split('.').pop() || 'mp4');
      onProgress(0.98, res.fileName, {
        phase: 'finalizing',
        filename: res.fileName,
        bytesLoaded: res.size,
        bytesTotal: res.size,
      });
      return {
        id: createId(),
        name: res.fileName,
        mime: finalMime,
        size: res.size,
        createdAt: Date.now(),
        tool: title,
        blob: new Blob([], {type: finalMime}),
        nativeUri: res.uri,
        nativePath: `Download/Morph/${res.fileName}`,
        nativeDirectory: Directory.ExternalStorage,
        qualityNotice,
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
    diag.step('newpipe', `NewPipe Extractor başlatılıyor (${effectiveQuality})`);
    onProgress(0.08, 'NewPipe akışı hazırlanıyor…', {
      phase: 'resolving',
      platform: 'android',
      indeterminate: true,
    });

    let listener: PluginListenerHandle | null = null;
    const onAbort = () => {
      MorphEnginesNative.cancelNewPipe({processId: procId}).catch(() => {});
    };
    signal?.addEventListener('abort', onAbort, {once: true});

    try {
      let lastNpPhase: JobPhase | null = 'resolving';
      listener = await MorphEnginesNative.addListener('newpipeProgress', (ev) => {
        if (ev.processId !== procId || signal?.aborted) return;
        const pct = Math.max(0, Math.min(100, Number(ev.progress) || 0));
        const ratio = Math.min(0.97, 0.08 + (pct / 100) * 0.89);
        const lineMeta = parseLineTelemetry(ev.line);
        const rawPhase = lineMeta.phase || inferPhaseFromLine(ev.line, pct > 0 ? 'downloading' : 'resolving');
        const phase = preventBackwardPhase(lastNpPhase, rawPhase);
        lastNpPhase = phase;
        const liveBytes = typeof ev.bytes === 'number' && ev.bytes > 0 ? ev.bytes : lineMeta.bytesLoaded;
        const liveTotal = typeof ev.total === 'number' && ev.total > 0 ? ev.total : lineMeta.bytesTotal;
        const liveSpeed = typeof ev.speedBps === 'number' && ev.speedBps > 0 ? ev.speedBps : lineMeta.speedBps;
        onProgress(ratio, ev.line || `NewPipe %${Math.round(pct)}`, {
          phase,
          platform: 'android',
          indeterminate: false,
          ...lineMeta,
          ...(liveBytes ? {bytesLoaded: liveBytes} : {}),
          ...(liveTotal ? {bytesTotal: liveTotal} : {}),
          ...(liveSpeed ? {speedBps: liveSpeed} : {}),
        });
      });

      const res = await MorphEnginesNative.downloadWithNewPipe({
        url: normalized,
        mode,
        quality: effectiveQuality,
        processId: procId,
        trimStart: extraOptions?.trimStart?.trim() || undefined,
        trimEnd: extraOptions?.trimEnd?.trim() || undefined,
        autoSubFolder: extraOptions?.autoSubFolder ?? Boolean(prefs.dlAutoSubFolder),
      });

      diag.setEffectiveEngine('newpipe', 'v0.27.1');
      const resTag =
        res.actualWidth && res.actualHeight ? ` · ${res.actualWidth}×${res.actualHeight}` : '';
      diag.step('newpipe', `İndirildi: ${res.fileName} (${formatBytes(res.size)}${resTag})`);

      let qualityNotice: string | undefined;
      if (
        mode === 'video' &&
        res.requestedHeight &&
        res.requestedHeight > 0 &&
        res.actualHeight &&
        res.actualHeight > 0 &&
        res.actualHeight < res.requestedHeight
      ) {
        qualityNotice =
          lang === 'tr'
            ? `İstenen ${res.requestedHeight}p bu kaynakta yok; ${res.actualHeight}p olarak indirildi.`
            : `Requested ${res.requestedHeight}p unavailable; downloaded as ${res.actualHeight}p.`;
        diag.step('newpipe', qualityNotice);
      }

      const finalMime = res.mimeType || mimeFromExt(res.fileName.split('.').pop() || 'mp4');
      onProgress(0.98, res.fileName, {
        phase: 'finalizing',
        filename: res.fileName,
        bytesLoaded: res.size,
        bytesTotal: res.size,
      });
      return {
        id: createId(),
        name: res.fileName,
        mime: finalMime,
        size: res.size,
        createdAt: Date.now(),
        tool: title,
        blob: new Blob([], {type: finalMime}),
        nativeUri: res.uri,
        nativePath: `Download/Morph/${res.fileName}`,
        nativeDirectory: Directory.ExternalStorage,
        qualityNotice,
      };
    } finally {
      signal?.removeEventListener('abort', onAbort);
      if (listener) await listener.remove().catch(() => {});
    }
  }

  // 3. Cobalt API Engine (works on both Android APK & Web)
  if (engineId === 'cobalt') {
    diag.step('cobalt', 'Cobalt API üzerinden medya bağlantısı isteniyor');
    onProgress(0.18, 'Cobalt API çözümlüyor…', {
      phase: 'resolving',
      indeterminate: true,
    });
    const cobaltTarget = await resolveViaCobaltEngine(
      normalized,
      mode,
      effectiveQuality,
      prefs.cobaltUrl || '',
      prefs.cobaltApiKey,
      signal
    );
    diag.setEffectiveEngine('cobalt', 'API v10/v7');
    diag.step('cobalt', `Cobalt doğrudan akış döndürdü (${cobaltTarget.suggestedName || 'medya'})`);

    if (isNativeApp()) {
      return finalizeNativeDiskDownload(cobaltTarget, normalized, mode, title, net, prefs, onProgress, signal, extraOptions);
    }

    const cobaltMeteredGuard = createMeteredGuard(net, prefs, lang);
    const hasCobaltTrim = hasActiveTrimRange(extraOptions, mode);
    if (hasCobaltTrim) {
      const trimRes = await fetch('/api/download-link', {
        method: 'POST',
        headers: getOwnApiHeaders({'Content-Type': 'application/json'}),
        body: JSON.stringify({
          url: cobaltTarget.url,
          format: mode,
          quality: effectiveQuality,
          trimStart: extraOptions?.trimStart?.trim(),
          trimEnd: extraOptions?.trimEnd?.trim() || '',
          referer: cobaltTarget.headers?.Referer || cobaltTarget.headers?.referer || extraOptions?.referer?.trim() || undefined,
          origin: cobaltTarget.headers?.Origin || cobaltTarget.headers?.origin || extraOptions?.origin?.trim() || undefined,
          cookie: cobaltTarget.headers?.Cookie || cobaltTarget.headers?.cookie || extraOptions?.cookie?.trim() || undefined,
          userAgent: cobaltTarget.headers?.['User-Agent'] || extraOptions?.userAgent?.trim() || undefined,
        }),
        signal,
      });
      if (trimRes.ok) {
        const len =
          Number(trimRes.headers.get('x-morph-expected-bytes') || trimRes.headers.get('content-length') || 0) || 0;
        if (len > 0) checkNetworkPolicyAgainstStatus(net, prefs, len, lang);
        if (len > MAX_WEB_MEMORY_BYTES) {
          await trimRes.body?.cancel().catch(() => {});
          throw new Error(
            lang === 'tr'
              ? `Bu dosya (${formatBytes(len)}) PWA belleği sınırından büyük. Android APK veya Node sunucusu kullan.`
              : `File (${formatBytes(len)}) exceeds the PWA memory limit. Use Android APK or Node server.`
          );
        }
        const ct = trimRes.headers.get('content-type') || 'video/mp4';
        const hdrName = trimRes.headers.get('x-morph-filename');
        const decodedHdrName = hdrName ? decodeURIComponent(hdrName) : '';
        const fname = guessFilename(cobaltTarget.url, ct, decodedHdrName || cobaltTarget.suggestedName);
        const rawBlob = await readResponseWithProgress(
          trimRes,
          len,
          fname,
          onProgress,
          signal,
          MAX_WEB_MEMORY_BYTES,
          cobaltMeteredGuard
        );
        await validateDownloadedMediaBlob(rawBlob, ct, mode, cobaltTarget.url, lang);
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
      const trimErr = await trimRes.json().catch(() => null) as {detail?: string} | null;
      throw new Error(
        trimErr?.detail ||
          (lang === 'tr'
            ? `Cobalt kesit indirilemedi (HTTP ${trimRes.status}).`
            : `Cobalt clip download failed (HTTP ${trimRes.status}).`)
      );
    }

    // Try parallel HTTP Range chunked accelerator first when enabled
    if (prefs.proDlRangeAccel !== false) {
      const rangeConns = prefs.proDlRangeConnections ?? prefs.concurrentFragments ?? 4;
      let cobaltRangeTooLargeBytes = 0;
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
            if (probe.contentLength > MAX_WEB_MEMORY_BYTES) {
              cobaltRangeTooLargeBytes = probe.contentLength;
            }
          }
        },
        onProgress,
      });
      if (!rangeRes && cobaltRangeTooLargeBytes > MAX_WEB_MEMORY_BYTES) {
        throw new Error(
          lang === 'tr'
            ? `Bu dosya (${formatBytes(cobaltRangeTooLargeBytes)}) PWA belleği sınırından büyük. Android APK veya Node sunucusu kullan.`
            : `File (${formatBytes(cobaltRangeTooLargeBytes)}) exceeds the PWA memory limit. Use Android APK or Node server.`
        );
      }
      if (rangeRes) {
        const fname = guessFilename(cobaltTarget.url, rangeRes.contentType, cobaltTarget.suggestedName || rangeRes.filename);
        await validateDownloadedMediaBlob(rangeRes.blob, rangeRes.contentType || 'video/mp4', mode, cobaltTarget.url, lang);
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
    if (len > MAX_WEB_MEMORY_BYTES) {
      await r.body?.cancel().catch(() => {});
      throw new Error(
        lang === 'tr'
          ? `Bu dosya (${formatBytes(len)}) PWA belleği sınırından büyük. Android APK veya Node sunucusu kullan.`
          : `File (${formatBytes(len)}) exceeds the PWA memory limit. Use Android APK or Node server.`
      );
    }
    const ct = r.headers.get('content-type') || 'video/mp4';
    const fname = guessFilename(cobaltTarget.url, ct, cobaltTarget.suggestedName);
    const rawBlob = await readResponseWithProgress(
      r,
      len,
      fname,
      onProgress,
      signal,
      MAX_WEB_MEMORY_BYTES,
      cobaltMeteredGuard
    );
    await validateDownloadedMediaBlob(rawBlob, ct, mode, cobaltTarget.url, lang);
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

  const enableExtraCloudResolvers = prefs.expDlExtraCloudResolvers !== false;
  const trimmedDebridKey = (prefs.proDlDebridApiKey || '').replace(/[\r\n\t\0\s]+/g, '').trim().slice(0, 256);
  const debridConfig: DebridConfig | undefined =
    prefs.expDlDebridBridge &&
    (prefs.proDlDebridProvider === 'realdebrid' || prefs.proDlDebridProvider === 'alldebrid') &&
    trimmedDebridKey
      ? {provider: prefs.proDlDebridProvider, apiKey: trimmedDebridKey}
      : undefined;

  if (!debridConfig) {
    const debridOnlyHost = getDebridOnlyHostName(normalized);
    if (debridOnlyHost) {
      throw new Error(
        lang === 'tr'
          ? `${debridOnlyHost} bağlantıları doğrudan çözülemez; yalnızca Real-Debrid veya AllDebrid API anahtarı ile indirilebilir. Ayarlar > İndirme bölümünden Debrid anahtarı ekleyebilirsiniz.`
          : `${debridOnlyHost} links cannot be resolved directly and require a Real-Debrid or AllDebrid API key. Add a Debrid key under Settings > Downloads.`
      );
    }
  }

  if (isNativeApp()) {
    if (signal?.aborted) throw new Error('Cancelled');
    let nativeSessionCookie = extraOptions?.cookie?.trim() || '';
    if (!nativeSessionCookie && (isInstagramUrl(normalized) || prefs.dlDualCookies !== false)) {
      try {
        const ckRes = await MorphEnginesNative.getWebViewCookie({
          url: normalized,
          referer: extraOptions?.referer?.trim() || undefined,
        });
        if (ckRes?.cookie?.trim()) {
          nativeSessionCookie = ckRes.cookie.trim();
        }
      } catch {
        // Optional WebView cookie lookup
      }
    }
    let resolvedPlatform: ResolvedMediaTarget | null = extraOptions?.skipHtmlSniff
      ? null
      : await resolvePlatformMedia(normalized, mode, nativeHttpFetcher, effectiveQuality, {
          enableExtraCloudResolvers,
          debrid: debridConfig,
          cookie: nativeSessionCookie || undefined,
        });
    if (signal?.aborted) throw new Error('Cancelled');

    // Reels are video-only. If the built-in resolver only managed to find the cover
    // image (display_url) while the user asked for video/audio, do NOT save a .jpg. Throwing
    // here makes the engine chain fall through to native yt-dlp, which resolves the real video stream.
    if (
      resolvedPlatform &&
      (mode === 'video' || mode === 'audio') &&
      isInstagramUrl(normalized) &&
      /\/(?:reel|reels)\//i.test(normalized)
    ) {
      const looksLikeCoverImage =
        /\.(?:jpe?g|webp|png|gif)(?:[?#\s]|$)/i.test(resolvedPlatform.url) ||
        /\.(?:jpe?g|webp|png|gif)(?:[?#\s]|$)/i.test(resolvedPlatform.suggestedName || '');
      if (looksLikeCoverImage) {
        diag.step(
          'builtin',
          'Reels için yalnızca kapak görseli bulundu; yedek motora (yt-dlp) geçiliyor'
        );
        throw new Error(
          lang === 'tr'
            ? 'Instagram Reels medyası video olarak çözülemedi (yalnızca kapak görseli). Yedek motor (yt-dlp) deneniyor.'
            : 'Instagram Reels could not be resolved as video (cover image only). Trying backup engine (yt-dlp).'
        );
      }
    }

    if (resolvedPlatform?.debridError) {
      throw new Error(resolvedPlatform.debridError);
    }

    if (resolvedPlatform?.isCloudflareBlocked) {
      throw new Error(
        lang === 'tr'
          ? 'Site Cloudflare doğrulama koruması döndürdü. Akış Avcısı (Tarayıcıda Aç & Yakala) ile doğrulamayı geçip yakalayabilirsiniz.'
          : 'Site returned a Cloudflare challenge. Use Stream Sniffer (Open Browser & Capture) to pass verification and grab the file.'
      );
    }

    if (ytId && (!resolvedPlatform || resolvedPlatform.isBotBlocked)) {
      throw new Error(
        'Dahili motor bu YouTube videosunda doğrulama engeline takıldı. Ayarlar veya üst çubuktan NewPipe ya da yt-dlp Yerel Motoru seçip tekrar deneyebilirsin.'
      );
    }

    if (
      resolvedPlatform?.audioUrl &&
      mode !== 'audio' &&
      mode !== 'thumbnail' &&
      mode !== 'file'
    ) {
      try {
        const rawMuxedItem = await downloadNativeMuxedStreams(
          resolvedPlatform.url,
          resolvedPlatform.audioUrl,
          resolvedPlatform.suggestedName || title,
          {
            ...extraOptions,
            userAgent: extraOptions?.userAgent || resolvedPlatform.headers?.['User-Agent'],
            strictAudio: true,
          },
          onProgress,
          signal
        );
        const muxedItem = await applyNativePostDownloadTrim(
          rawMuxedItem,
          mode,
          extraOptions,
          lang,
          onProgress,
          signal
        );
        diag.step('builtin', `YouTube video + ses birleştirildi (${formatBytes(muxedItem.size)})`);
        return muxedItem;
      } catch (ytMuxErr) {
        if (signal?.aborted || (ytMuxErr instanceof Error && ytMuxErr.message === 'Cancelled')) {
          throw ytMuxErr;
        }
        diag.step(
          'builtin',
          `YouTube adaptif mux yedeğe düştü: ${ytMuxErr instanceof Error ? ytMuxErr.message : 'Hata'}`
        );
      }
    }

    const looksDirectBinary =
      Boolean(extraOptions?.skipHtmlSniff) ||
      /\.(?:mp4|m4v|webm|mov|mkv|mp3|m4a|aac|ogg|wav|flac|jpg|jpeg|png|webp|gif|pdf|zip|rar|7z|tar|gz|bz2|xz|apk|docx|xlsx|pptx|epub|iso|exe|msi|dmg|csv|txt|json|m3u8)(?:[?#]|$)/i.test(
        normalized
      );
    if (!resolvedPlatform && !looksDirectBinary && mode !== 'thumbnail' && mode !== 'file') {
      try {
        const sniffed = await sniffMediaStreams(normalized, signal, {
          followIframes: true,
          useNativeFetch: true,
          referer: extraOptions?.referer,
          userAgent: extraOptions?.userAgent,
        });
        const best = sniffed.find((s) => s.kind === 'stream' || s.kind === 'video') || sniffed[0];
        if (best?.url) {
          if (best.ext === 'M3U8' && extraOptions?.hlsMux !== false) {
            const rawSniffHls = await downloadNativeHlsStream(
              best.url,
              title,
              prefs,
              {
                ...extraOptions,
                referer: extraOptions?.referer || best.referer || best.frameUrl,
              },
              onProgress,
              signal
            );
            const trimmedSniffHls = await applyNativePostDownloadTrim(
              rawSniffHls,
              mode,
              extraOptions,
              lang,
              onProgress,
              signal
            );
            return await convertNativeExportItemToAudioIfNeeded(
              trimmedSniffHls,
              mode,
              onProgress,
              signal,
              lang,
              true
            );
          }
          resolvedPlatform = {
            url: best.url,
            frameUrl: best.frameUrl,
            headers: best.referer || best.frameUrl ? {Referer: best.referer || best.frameUrl || ''} : undefined,
          };
        }
      } catch {
        // Proceed cleanly to disk probe
      }
    }

    diag.step(
      'builtin',
      resolvedPlatform
        ? `Platform akışı hazır (${resolvedPlatform.suggestedName || 'stream'}${resolvedPlatform.expectedBytes ? `, ~${formatBytes(resolvedPlatform.expectedBytes)}` : ''})`
        : 'Doğrudan bağlantı akışı başlatılıyor'
    );
    const nativeSiteRuleHeaders = resolveCustomSiteHeaders(prefs, normalized);
    const extraHeaders: Record<string, string> = {
      ...nativeSiteRuleHeaders,
      ...(prefs.dlFullHeaders !== false && extraOptions?.extraHeaders ? extraOptions.extraHeaders : {}),
    };
    if (extraOptions?.referer?.trim()) extraHeaders['Referer'] = extraOptions.referer.trim();
    if (extraOptions?.userAgent?.trim()) extraHeaders['User-Agent'] = extraOptions.userAgent.trim();
    if (extraOptions?.origin?.trim()) extraHeaders['Origin'] = extraOptions.origin.trim();
    if (extraOptions?.cookie?.trim()) extraHeaders['Cookie'] = extraOptions.cookie.trim();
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

  // Built-in Web mode: try Parallel HTTP Range Chunked Accelerator ONLY for direct non-social, non-cloud/debrid files
  const isCloudOrHostPage =
    /(?:drive\.google\.com|dropbox\.com|mediafire\.com|gofile\.io|pixeldrain\.|buzzheavier\.com|bzzhr\.co|disk\.yandex\.|yadi\.sk|krakenfiles\.com|1fichier\.com|qiwi\.gg|workupload\.com|mega\.nz|mega\.co\.nz|rapidgator\.net|turbobit\.net|nitroflare\.com)/i.test(
      normalized
    );
  const webSiteRuleHeaders = resolveCustomSiteHeaders(prefs, normalized);
  const webExtraHeaders: Record<string, string> = {...webSiteRuleHeaders};
  if (extraOptions?.referer?.trim()) webExtraHeaders.Referer = extraOptions.referer.trim();
  if (extraOptions?.origin?.trim()) webExtraHeaders.Origin = extraOptions.origin.trim();
  if (extraOptions?.userAgent?.trim()) webExtraHeaders['User-Agent'] = extraOptions.userAgent.trim();
  const hasSplitAudioPair = Boolean(extraOptions?.audioUrl?.trim() || extraOptions?.pairedAudioUrl?.trim());
  const hasWebTrimRange = hasActiveTrimRange(extraOptions, mode);
  const webMeteredGuard = createMeteredGuard(net, prefs, lang);
  if (
    prefs.proDlRangeAccel !== false &&
    !ytId &&
    !isSocialPlatformUrl(normalized) &&
    !debridConfig &&
    !isCloudOrHostPage &&
    !extraOptions?.forceHls &&
    !hasSplitAudioPair &&
    !hasWebTrimRange
  ) {
    const rangeConns =
      extraOptions?.rateLimited || prefs.concurrentFragments === 1
        ? 1
        : (prefs.proDlRangeConnections ?? prefs.concurrentFragments ?? 4);
    let rangeTooLargeBytes = 0;
    const rangeRes = await downloadWithParallelRange({
      url: normalized,
      headers: Object.keys(webExtraHeaders).length > 0 ? webExtraHeaders : undefined,
      connections: rangeConns,
      enableResumeCache: prefs.proDlRangeResumeCache !== false,
      lang,
      signal,
      onProbeReady: (probe) => {
        if (probe.contentLength > 0) {
          checkNetworkPolicyAgainstStatus(net, prefs, probe.contentLength, lang);
          if (probe.contentLength > MAX_WEB_MEMORY_BYTES) {
            rangeTooLargeBytes = probe.contentLength;
          }
        }
      },
      onProgress,
    });
    if (!rangeRes && rangeTooLargeBytes > MAX_WEB_MEMORY_BYTES) {
      throw new Error(
        lang === 'tr'
          ? `Bu dosya (${formatBytes(rangeTooLargeBytes)}) PWA belleği sınırından büyük. Android APK veya Node sunucusu kullan.`
          : `File (${formatBytes(rangeTooLargeBytes)}) exceeds the PWA memory limit. Use Android APK or Node server.`
      );
    }
    if (rangeRes) {
      const rawFilename = resolvePreferredFileName(
        extraOptions?.preferredFilename || title,
        normalized,
        rangeRes.contentType,
        rangeRes.filename,
        mode
      );
      const rawExt = rawFilename.includes('.') ? rawFilename.split('.').pop()! : '';
      const cleanRangeCt = (rangeRes.contentType || '').split(';')[0].trim().toLowerCase();
      const rawMime =
        cleanRangeCt && cleanRangeCt !== 'application/octet-stream' ? cleanRangeCt : mimeFromExt(rawExt);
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

  // Built-in Web mode fallback via Express /api/download-link (handles HTML social/cloud extraction, Debrid, HLS/split muxing & protected headers)
  const effectiveAudioUrl = extraOptions?.audioUrl?.trim() || extraOptions?.pairedAudioUrl?.trim() || undefined;
  const pickRuleHeader = (targetLower: string): string | undefined => {
    for (const [k, v] of Object.entries(webSiteRuleHeaders)) {
      if (k.toLowerCase() === targetLower && typeof v === 'string' && v.trim()) {
        return v.trim();
      }
    }
    return undefined;
  };
  const res = await fetch('/api/download-link', {
    method: 'POST',
    headers: getOwnApiHeaders({'Content-Type': 'application/json'}),
    body: JSON.stringify({
      url: normalized,
      format: mode,
      quality: effectiveQuality,
      referer: extraOptions?.referer?.trim() || pickRuleHeader('referer') || undefined,
      origin: extraOptions?.origin?.trim() || pickRuleHeader('origin') || undefined,
      cookie: extraOptions?.cookie?.trim() || pickRuleHeader('cookie') || undefined,
      userAgent: extraOptions?.userAgent?.trim() || pickRuleHeader('user-agent') || undefined,
      audioUrl: effectiveAudioUrl,
      forceHls: extraOptions?.forceHls === true ? true : undefined,
      trimStart: extraOptions?.trimStart?.trim() || undefined,
      trimEnd: extraOptions?.trimEnd?.trim() || undefined,
      sponsorBlock: extraOptions?.sponsorBlock,
      subtitles: extraOptions?.subtitles,
      embedChapters: extraOptions?.embedChapters,
      embedMetadata: extraOptions?.embedMetadata,
      enableExtraCloudResolvers,
      debrid: debridConfig,
    }),
    signal,
  });
  const resCtLower = (res.headers.get('content-type') || '').toLowerCase();
  if ((res.status === 404 || res.status === 405) && resCtLower.includes('text/html')) {
    throw new Error(
      lang === 'tr'
        ? 'Bu statik web (PWA) ortamında sunucu indirme rotası (/api/download-link) çalışmıyor. Doğrudan medya/CORS uyumlu bağlantılar kullanın, Node sunucusu ile açın veya Android APK sürümünü kullanın.'
        : 'Server download route (/api/download-link) is unavailable in static web PWA mode. Use CORS-enabled direct links, run the Node server, or use the Android APK.'
    );
  }
  if (!res.ok) {
    const errJson = (await res.json().catch(() => ({}))) as {detail?: string};
    if (res.status === 429) {
      const ra = res.headers.get('retry-after');
      throw new Error(
        errJson.detail ||
          (lang === 'tr'
            ? `Sunucu hız sınırı algılandı (HTTP 429${ra ? ` · ${ra} sn sonra tekrar dene` : ''}).`
            : `Rate limit reached (HTTP 429${ra ? ` · retry after ${ra}s` : ''}).`)
      );
    }
    throw new Error(errJson.detail || `Bağlantı indirilemedi (HTTP ${res.status}).`);
  }

  const contentType = res.headers.get('content-type') || 'application/octet-stream';
  if (contentType.includes('text/html') || contentType.includes('application/xhtml')) {
    if (isGoogleDriveUrl(normalized)) {
      throw new Error(
        lang === 'tr'
          ? 'Google Drive onay sayfası döndürdü; dosya indirilemedi. Bağlantıyı tarayıcıda açıp onaylayın veya doğrudan indirme linkini kullanın.'
          : 'Google Drive returned a confirmation page; open in browser and confirm, or use a direct download link.'
      );
    }
    throw new Error(
      lang === 'tr'
        ? 'Bu bağlantı doğrudan dosya yerine HTML sayfası döndürdü. Herkese açık bir medya/dosya bağlantısı yapıştır.'
        : 'This link returned an HTML webpage instead of direct media.'
    );
  }

  const totalHeader =
    Number(res.headers.get('x-morph-expected-bytes') || res.headers.get('content-length') || 0) || 0;
  if (totalHeader > 0) {
    checkNetworkPolicyAgainstStatus(net, prefs, totalHeader, lang);
  }
  if (totalHeader > MAX_WEB_MEMORY_BYTES) {
    await res.body?.cancel().catch(() => {});
    throw new Error(
      lang === 'tr'
        ? `Bu dosya (${formatBytes(totalHeader)}) PWA belleği sınırından büyük. Android APK veya Node sunucusu kullan.`
        : `File (${formatBytes(totalHeader)}) exceeds the PWA memory limit. Use Android APK or Node server.`
    );
  }

  const rawFilename = resolvePreferredFileName(
    extraOptions?.preferredFilename || title,
    normalized,
    contentType,
    res.headers.get('x-morph-filename'),
    mode
  );
  const blob = await readResponseWithProgress(
    res,
    totalHeader,
    rawFilename,
    onProgress,
    signal,
    MAX_WEB_MEMORY_BYTES,
    webMeteredGuard
  );

  const rawExt = rawFilename.includes('.') ? rawFilename.split('.').pop()! : '';
  const cleanCt = contentType.split(';')[0].trim().toLowerCase();
  const rawMime =
    cleanCt && cleanCt !== 'application/octet-stream' ? cleanCt : mimeFromExt(rawExt);
  const initialBlob = blob.type && blob.type !== 'application/octet-stream' ? blob : new Blob([blob], {type: rawMime});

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

class HlsHttpStatusError extends Error {
  readonly status: number;
  readonly nonRetryable: boolean;
  readonly retryAfterMs: number;
  constructor(status: number, retryAfterMs = 0) {
    super(`HTTP ${status}`);
    this.status = status;
    this.nonRetryable = status === 401 || status === 403 || status === 404 || status === 410;
    this.retryAfterMs = retryAfterMs;
  }
}

function parseHlsRetryAfterMs(hdr: string | null | undefined): number {
  if (!hdr) return 0;
  const trimmed = hdr.trim();
  if (!trimmed) return 0;
  const sec = Number(trimmed);
  if (Number.isFinite(sec) && sec > 0) return Math.min(120_000, Math.round(sec * 1000));
  const parsedDate = Date.parse(trimmed);
  if (!Number.isNaN(parsedDate)) {
    return Math.max(0, Math.min(120_000, parsedDate - Date.now()));
  }
  return 0;
}

function abortableSleep(
  ms: number,
  signal?: AbortSignal,
  onTick?: (remainingMs: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Cancelled'));
      return;
    }
    const targetEnd = Date.now() + ms;
    if (onTick && ms >= 900) {
      onTick(ms);
    }
    const tickTimer =
      onTick && ms >= 900
        ? globalThis.setInterval(() => {
            const rem = Math.max(0, targetEnd - Date.now());
            if (rem > 0) onTick(rem);
          }, 1000)
        : undefined;
    const cleanup = () => {
      globalThis.clearTimeout(timer);
      if (tickTimer !== undefined) globalThis.clearInterval(tickTimer);
      signal?.removeEventListener('abort', onAbort);
    };
    const timer = globalThis.setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = () => {
      cleanup();
      reject(new Error('Cancelled'));
    };
    signal?.addEventListener('abort', onAbort, {once: true});
  });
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
      throw new HlsHttpStatusError(res.status);
    }
    return res.data;
  }
  const res = await fetch(targetUrl, {signal, headers});
  if (!res.ok) {
    throw new HlsHttpStatusError(res.status, parseHlsRetryAfterMs(res.headers.get('retry-after')));
  }
  return await res.text();
}

function isDisguisedTextSegment(bytes: Uint8Array): boolean {
  if (bytes.byteLength === 0) return true;
  if (bytes[0] === 0x47) return false; // MPEG-TS sync byte
  const sliceLen = Math.min(bytes.byteLength, 256);
  const head = new TextDecoder('utf-8', {fatal: false})
    .decode(bytes.subarray(0, sliceLen))
    .replace(/^\uFEFF/, '')
    .trimStart()
    .toLowerCase();
  return (
    head.startsWith('<!doctype') ||
    head.startsWith('<html') ||
    head.startsWith('<head') ||
    head.startsWith('<body') ||
    head.startsWith('{"error"') ||
    head.startsWith('{"detail"') ||
    head.startsWith('{"message"')
  );
}

async function fetchBinaryWithHeaders(
  targetUrl: string,
  headers: Record<string, string>,
  signal?: AbortSignal,
  onWaitTick?: (info: {status?: number; remainingMs: number; attempt: number; maxAttempts: number}) => void
): Promise<Uint8Array> {
  let lastErr: unknown;
  const maxAttempts = 3;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    if (signal?.aborted) throw new Error('Cancelled');
    try {
      let bytes: Uint8Array;
      if (isNativeApp()) {
        const res = await CapacitorHttp.get({
          url: targetUrl,
          headers,
          connectTimeout: 15_000,
          readTimeout: 25_000,
          responseType: 'arraybuffer',
        });
        if (res.status < 200 || res.status >= 400) {
          const ra = parseHlsRetryAfterMs(headerLookup(res.headers, 'retry-after'));
          throw new HlsHttpStatusError(res.status, ra);
        }
        if (typeof res.data === 'string') {
          const bin = atob(res.data);
          bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
        } else if (res.data instanceof ArrayBuffer) {
          bytes = new Uint8Array(res.data);
        } else {
          bytes = new Uint8Array(res.data as ArrayLike<number>);
        }
      } else {
        const res = await fetch(targetUrl, {signal, headers});
        if (!res.ok) {
          throw new HlsHttpStatusError(res.status, parseHlsRetryAfterMs(res.headers.get('retry-after')));
        }
        bytes = new Uint8Array(await res.arrayBuffer());
      }
      if (isDisguisedTextSegment(bytes)) {
        throw new Error(bytes.byteLength === 0 ? 'Segment boş (0 B) döndü.' : 'Segment yerine HTML/hata sayfası döndü.');
      }
      return bytes;
    } catch (err) {
      if (signal?.aborted || (err instanceof Error && err.message === 'Cancelled')) throw err;
      if (err instanceof HlsHttpStatusError && err.nonRetryable) throw err;
      lastErr = err;
      if (attempt < maxAttempts - 1) {
        const status = err instanceof HlsHttpStatusError ? err.status : undefined;
        const retryWait =
          err instanceof HlsHttpStatusError && err.retryAfterMs > 0
            ? err.retryAfterMs
            : status === 429
              ? 1800 * (attempt + 1)
              : 600 * (attempt + 1);
        await abortableSleep(retryWait, signal, (remainingMs) => {
          onWaitTick?.({status, remainingMs, attempt: attempt + 1, maxAttempts});
        });
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Segment indirilemedi');
}

async function downloadAndMuxHlsStream(
  playlistUrl: string,
  mode: string,
  title: string,
  extraOptions: LinkDownloadExtraOptions | undefined,
  lang: 'tr' | 'en',
  onProgress: LinkProgressCallback,
  signal?: AbortSignal
): Promise<ExportItem> {
  const headers: Record<string, string> = {
    'User-Agent': extraOptions?.userAgent?.trim() || BROWSER_USER_AGENT,
  };
  if (extraOptions?.referer?.trim()) {
    headers['Referer'] = extraOptions.referer.trim();
  }
  if (extraOptions?.origin?.trim()) {
    headers['Origin'] = extraOptions.origin.trim();
  }
  if (extraOptions?.cookie?.trim()) {
    headers['Cookie'] = extraOptions.cookie.trim();
  }

  onProgress(0.14, lang === 'tr' ? 'HLS (.m3u8) listesi okunuyor…' : 'Reading HLS (.m3u8) playlist…', {
    isDownload: true,
    phase: 'resolving',
    activeEngine: 'builtin',
    platform: 'pwa',
    indeterminate: true,
  });
  let activeUrl = playlistUrl;
  let manifest = await fetchTextWithHeaders(activeUrl, headers, signal);
  if (!manifest.replace(/^\uFEFF/, '').trimStart().toUpperCase().startsWith('#EXTM3U')) {
    throw new Error(
      lang === 'tr'
        ? 'HLS listesi yerine HTML/koruma sayfası döndü. Referer veya Tarayıcıda Aç & Yakala gerekebilir.'
        : 'Received HTML/challenge page instead of a valid HLS (#EXTM3U) playlist.'
    );
  }

  if (/#EXT-X-KEY:[^\r\n]*METHOD=(?!NONE)/i.test(manifest)) {
    throw new Error(
      lang === 'tr'
        ? 'Şifreli veya DRM korumalı HLS akışı (.m3u8) doğrudan birleştirilemez.'
        : 'Encrypted or DRM-protected HLS (.m3u8) streams cannot be muxed.'
    );
  }

  // If Master Playlist, resolve matching #EXT-X-MEDIA:TYPE=AUDIO group AND pick highest bandwidth stream
  let activeAudioPlaylistUrl = extraOptions?.audioUrl?.trim() || '';
  if (/#EXT-X-STREAM-INF:/i.test(manifest)) {
    const lines = manifest.split(/\r?\n/);
    const audioGroups = new Map<string, string>();
    let defaultAudioUri = '';
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith('#EXT-X-MEDIA') || !/TYPE=AUDIO/i.test(line)) continue;
      const uriMatch = line.match(/URI="([^"]+)"/i);
      const grpMatch = line.match(/GROUP-ID="([^"]+)"/i);
      if (!uriMatch?.[1]) continue;
      const isDef = /DEFAULT=YES/i.test(line) || /AUTOSELECT=YES/i.test(line);
      if (grpMatch?.[1] && (!audioGroups.has(grpMatch[1]) || isDef)) {
        audioGroups.set(grpMatch[1], uriMatch[1]);
      }
      if (!defaultAudioUri || isDef) defaultAudioUri = uriMatch[1];
    }

    let bestBw = -1;
    let bestUri = '';
    let bestAudGrp = '';
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i].trim();
      if (line.startsWith('#EXT-X-STREAM-INF:')) {
        const bwMatch = line.match(/(?:AVERAGE-)?BANDWIDTH=(\d+)/i);
        const audGrpMatch = line.match(/AUDIO="([^"]+)"/i);
        const bw = bwMatch ? Number(bwMatch[1]) : 0;
        let nextUri = '';
        for (let j = i + 1; j < lines.length; j += 1) {
          const candidate = lines[j].trim();
          if (!candidate) continue;
          if (candidate.startsWith('#EXT-X-STREAM-INF')) break;
          if (!candidate.startsWith('#')) {
            nextUri = candidate;
            break;
          }
        }
        if (nextUri && bw >= bestBw) {
          bestBw = bw;
          bestUri = nextUri;
          bestAudGrp = audGrpMatch?.[1] || '';
        }
      }
    }
    if (!activeAudioPlaylistUrl) {
      const matchedRel = (bestAudGrp && audioGroups.get(bestAudGrp)) || defaultAudioUri;
      if (matchedRel) {
        activeAudioPlaylistUrl = new URL(matchedRel, activeUrl).href;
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

  const parseMediaPlaylist = (text: string, base: string): {initUrl: string; segs: string[]} => {
    let initUrl = '';
    const segs: string[] = [];
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      if (line.startsWith('#EXT-X-MAP')) {
        const um = line.match(/URI="([^"]+)"/i);
        if (um?.[1]) initUrl = new URL(um[1], base).href;
        continue;
      }
      if (line.startsWith('#')) continue;
      segs.push(new URL(line, base).href);
    }
    return {initUrl, segs};
  };

  const detectExt = (urls: string[], fallback: string): string => {
    const sample = urls.find((u) => !u.startsWith('blob:')) || '';
    const m = sample.split('?')[0].toLowerCase().match(/\.([a-z0-9]{2,5})$/);
    if (m?.[1] && ['ts', 'aac', 'mp3', 'm4a', 'm4s', 'mp4'].includes(m[1])) {
      return m[1] === 'm4s' ? 'mp4' : m[1];
    }
    return fallback;
  };

  const targetFmt: 'mp4' | 'mp3' = mode === 'audio' ? 'mp3' : 'mp4';

  const hlsStartMs = Date.now();
  const makeWaitTick =
    (ratioHint: number, segsDone: number, segsTotal: number, bytesLoaded: number) =>
    (info: {status?: number; remainingMs: number; attempt: number; maxAttempts: number}) => {
      if (info.status !== 429) return;
      const secLeft = Math.max(1, Math.ceil(info.remainingMs / 1000));
      onProgress(
        ratioHint,
        lang === 'tr'
          ? `HTTP 429 hız sınırı · ${secLeft} sn bekleniyor (${info.attempt}/${info.maxAttempts})`
          : `HTTP 429 rate limit · waiting ${secLeft}s (${info.attempt}/${info.maxAttempts})`,
        {
          isDownload: true,
          phase: 'rate_limited',
          httpStatus: 429,
          retryAfterSec: secLeft,
          rateLimitUntilMs: Date.now() + info.remainingMs,
          attempt: info.attempt,
          maxAttempts: info.maxAttempts,
          segmentsDone: segsDone,
          segmentsTotal: segsTotal,
          bytesLoaded,
          concurrency: 1,
        }
      );
    };

  const downloadSegments = async (
    plUrl: string,
    labelPrefix: string,
    progressBase: number,
    progressSpan: number
  ): Promise<{blob: Blob; ext: string; byteLength: number}> => {
    const plText = await fetchTextWithHeaders(plUrl, headers, signal);
    const {initUrl, segs} = parseMediaPlaylist(plText, plUrl);
    if (segs.length === 0) throw new Error('No media segments in audio HLS playlist.');
    const parts: Uint8Array[] = [];
    let bytesSum = 0;
    if (initUrl) {
      const initBytes = await fetchBinaryWithHeaders(initUrl, headers, signal);
      bytesSum += initBytes.byteLength;
      parts.push(initBytes);
    }
    for (let i = 0; i < segs.length; i += 1) {
      if (signal?.aborted) throw new Error('Cancelled');
      const curRatio = progressBase + (i / segs.length) * progressSpan;
      const b = await fetchBinaryWithHeaders(
        segs[i],
        headers,
        signal,
        makeWaitTick(curRatio, i, segs.length, bytesSum)
      );
      bytesSum += b.byteLength;
      if (bytesSum > MAX_FFMPEG_WASM_INPUT_BYTES) {
        throw new Error(
          lang === 'tr'
            ? 'HLS akışı tarayıcı içi FFmpeg.wasm 150 MB sınırını aştı; büyük akışlar için Android uygulamasını, yt-dlp veya sunucu ffmpeg motorunu kullanın.'
            : 'HLS stream exceeds the 150 MB browser FFmpeg.wasm limit; use the Android app, yt-dlp, or server ffmpeg for large streams.'
        );
      }
      parts.push(b);
      const elapsedSec = Math.max(0.25, (Date.now() - hlsStartMs) / 1000);
      const speedBps = bytesSum / elapsedSec;
      onProgress(progressBase + ((i + 1) / segs.length) * progressSpan, `${labelPrefix} ${i + 1}/${segs.length}`, {
        isDownload: true,
        phase: 'downloading',
        bytesLoaded: bytesSum,
        speedBps,
        segmentsDone: i + 1,
        segmentsTotal: segs.length,
        concurrency: 1,
        indeterminate: false,
      });
    }
    const ext = initUrl ? 'mp4' : detectExt(segs, 'ts');
    const mime = ext === 'mp4' ? 'video/mp4' : ext === 'aac' ? 'audio/aac' : 'video/mp2t';
    return {blob: new Blob(parts as unknown as BlobPart[], {type: mime}), ext, byteLength: bytesSum};
  };

  if (mode === 'audio' && activeAudioPlaylistUrl) {
    const audioData = await downloadSegments(activeAudioPlaylistUrl, 'HLS Ses', 0.18, 0.56);
    onProgress(0.78, lang === 'tr' ? 'Ses dönüştürülüyor…' : 'Converting audio…', {
      isDownload: true,
      phase: 'merging',
      indeterminate: false,
    });
    const audioFile = new File([audioData.blob], `hls-audio.${audioData.ext}`, {type: audioData.blob.type});
    const outputs = await runLocalFfmpegTool(
      'convert',
      [buildPickedFile(audioFile)],
      {format: 'mp3', targetFormat: 'mp3'},
      (r, s) => onProgress(0.78 + r * 0.2, s, {isDownload: true, phase: 'merging'}),
      signal
    );
    const out = outputs[0];
    if (!out) throw new Error('FFmpeg HLS audio conversion produced no output');
    const mime = out.blob.type || 'audio/mpeg';
    const webHlsAudioName = resolvePreferredFileName(
      extraOptions?.preferredFilename || title,
      playlistUrl,
      mime,
      out.name,
      'audio'
    );
    return {
      id: createId(),
      name: webHlsAudioName,
      mime,
      size: out.blob.size,
      createdAt: Date.now(),
      tool: title,
      blob: out.blob,
      previewUrl: undefined,
    };
  }

  const videoParsed = parseMediaPlaylist(manifest, activeUrl);
  if (videoParsed.segs.length === 0) {
    throw new Error(lang === 'tr' ? 'HLS listesinde indirilebilir segment bulunamadı.' : 'No media segments in HLS playlist.');
  }

  const hasSeparateAudio = Boolean(activeAudioPlaylistUrl && activeAudioPlaylistUrl !== activeUrl);
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  if (videoParsed.initUrl) {
    const initBytes = await fetchBinaryWithHeaders(videoParsed.initUrl, headers, signal);
    totalBytes += initBytes.byteLength;
    chunks.push(initBytes);
  }
  const vProgressSpan = hasSeparateAudio ? 0.36 : 0.56;
  for (let i = 0; i < videoParsed.segs.length; i += 1) {
    if (signal?.aborted) throw new Error('Cancelled');
    const curRatio = 0.18 + (i / videoParsed.segs.length) * vProgressSpan;
    const bytes = await fetchBinaryWithHeaders(
      videoParsed.segs[i],
      headers,
      signal,
      makeWaitTick(curRatio, i, videoParsed.segs.length, totalBytes)
    );
    totalBytes += bytes.byteLength;
    if (totalBytes > MAX_FFMPEG_WASM_INPUT_BYTES) {
      throw new Error(
        lang === 'tr'
          ? 'HLS akışı tarayıcı içi FFmpeg.wasm 150 MB sınırını aştı; büyük akışlar için Android uygulamasını, yt-dlp veya sunucu ffmpeg motorunu kullanın.'
          : 'HLS stream exceeds the 150 MB browser FFmpeg.wasm limit; use the Android app, yt-dlp, or server ffmpeg for large streams.'
      );
    }
    chunks.push(bytes);
    const ratio = 0.18 + ((i + 1) / videoParsed.segs.length) * vProgressSpan;
    const elapsedSec = Math.max(0.25, (Date.now() - hlsStartMs) / 1000);
    onProgress(ratio, `HLS ${i + 1}/${videoParsed.segs.length} (${formatBytes(totalBytes)})`, {
      isDownload: true,
      phase: 'downloading',
      bytesLoaded: totalBytes,
      speedBps: totalBytes / elapsedSec,
      segmentsDone: i + 1,
      segmentsTotal: videoParsed.segs.length,
      concurrency: 1,
      indeterminate: false,
    });
  }

  const vExt = videoParsed.initUrl ? 'mp4' : detectExt(videoParsed.segs, 'ts');
  const vMime = vExt === 'mp4' ? 'video/mp4' : 'video/mp2t';
  const vBlob = new Blob(chunks as unknown as BlobPart[], {type: vMime});

  if (hasSeparateAudio && activeAudioPlaylistUrl) {
    try {
      const audioData = await downloadSegments(activeAudioPlaylistUrl, 'HLS Ses', 0.54, 0.22);
      if (totalBytes + audioData.byteLength > MAX_FFMPEG_WASM_INPUT_BYTES) {
        throw new Error(
          lang === 'tr'
            ? 'HLS akışı tarayıcı içi FFmpeg.wasm 150 MB sınırını aştı.'
            : 'HLS stream exceeds the 150 MB browser FFmpeg.wasm limit.'
        );
      }
      onProgress(0.78, lang === 'tr' ? 'Video ve ses FFmpeg ile birleştiriliyor…' : 'Muxing video + audio via FFmpeg…');
      const muxedBlob = await muxVideoAndAudioBlobs(
        vBlob,
        vExt,
        audioData.blob,
        audioData.ext,
        targetFmt,
        (r, s) => onProgress(0.78 + r * 0.2, s),
        signal
      );
      const webHlsMuxedName = resolvePreferredFileName(
        extraOptions?.preferredFilename || title,
        playlistUrl,
        muxedBlob.type || mimeFromExt(targetFmt),
        undefined,
        mode
      );
      return {
        id: createId(),
        name: webHlsMuxedName,
        mime: muxedBlob.type || mimeFromExt(targetFmt),
        size: muxedBlob.size,
        createdAt: Date.now(),
        tool: title,
        blob: muxedBlob,
        previewUrl: undefined,
      };
    } catch (err) {
      if (signal?.aborted || (err instanceof Error && (err.message === 'Cancelled' || err.message.includes('150 MB')))) {
        throw err;
      }
      // If separate audio track failed (e.g. non-existent optional track), continue with main video stream muxing
    }
  }

  const tsFile = new File([vBlob], `hls-stream.${vExt}`, {type: vMime});
  const picked = buildPickedFile(tsFile);

  onProgress(0.78, lang === 'tr' ? `FFmpeg ile .${targetFmt} birleştiriliyor…` : `Muxing .${targetFmt} via FFmpeg…`);
  const outputs = await runLocalFfmpegTool(
    'convert',
    [picked],
    {format: targetFmt, targetFormat: targetFmt},
    (r, s) => onProgress(0.78 + r * 0.2, s),
    signal
  );
  const out = outputs[0];
  if (!out) throw new Error('FFmpeg HLS mux produced no output');

  const mime = out.blob.type || mimeFromExt(targetFmt);
  const webHlsOutName = resolvePreferredFileName(
    extraOptions?.preferredFilename || title,
    playlistUrl,
    mime,
    undefined,
    mode
  );
  return {
    id: createId(),
    name: webHlsOutName,
    mime,
    size: out.blob.size,
    createdAt: Date.now(),
    tool: title,
    blob: out.blob,
    previewUrl: undefined,
  };
}

// [Roadmap 2.11 & 3C] Runtime per-request hints bridge (for resumeHashKey, separateSrt, splitChapters across App.tsx onRun boundary)
interface PendingDownloadHints {
  resumeHashKey?: string;
  separateSrt?: boolean;
  splitChapters?: boolean;
  expiresAt: number;
}
const pendingDownloadHintsMap = new Map<string, PendingDownloadHints>();

export function setPendingDownloadRuntimeHints(
  rawUrl: string,
  hints: {resumeHashKey?: string; separateSrt?: boolean; splitChapters?: boolean}
): void {
  const key = rawUrl.trim();
  if (!key) return;
  pendingDownloadHintsMap.set(key, {...hints, expiresAt: Date.now() + 20_000});
}

function consumePendingDownloadRuntimeHints(rawUrl: string): Partial<LinkDownloadExtraOptions> {
  const key = rawUrl.trim();
  const entry = pendingDownloadHintsMap.get(key);
  if (!entry) return {};
  pendingDownloadHintsMap.delete(key);
  if (Date.now() > entry.expiresAt) return {};
  return {
    resumeHashKey: entry.resumeHashKey,
    separateSrt: entry.separateSrt,
    splitChapters: entry.splitChapters,
  };
}

export async function downloadBuiltInLink(
  rawUrl: string,
  format: string,
  title: string,
  rawOnProgress: LinkProgressCallback,
  signal?: AbortSignal,
  prefs?: Prefs,
  rawExtraOptions?: LinkDownloadExtraOptions
): Promise<ExportItem> {
  const runtimeHints = consumePendingDownloadRuntimeHints(rawUrl);
  const extraOptions: LinkDownloadExtraOptions | undefined =
    rawExtraOptions || Object.keys(runtimeHints).length > 0
      ? {...runtimeHints, ...(rawExtraOptions || {})}
      : undefined;
  const effectivePrefs: Prefs = prefs ?? {
    theme: 'dark',
    preset: 'crimson',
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

  const trimmedRaw = rawUrl.trim();
  const isYtSearch = /^ytsearch\d?:/i.test(trimmedRaw);
  const withProto = isYtSearch || /^https?:\/\//i.test(trimmedRaw) ? trimmedRaw : `https://${trimmedRaw}`;
  const normalized =
    !isYtSearch && effectivePrefs.expDlExtraCloudResolvers !== false ? rewriteCloudDirectUrl(withProto) : withProto;

  const platformKind: 'android' | 'pwa' = isNativeApp() ? 'android' : 'pwa';
  const sourceDomain = formatSafeHostLabel(normalized);
  let highWaterRatio = 0.08;
  let trackedEngine: string = selectedEngine;
  let trackedAttempt = 1;
  let trackedMaxAttempts = 1;
  let trackedFilename: string | undefined;
  let trackedConcurrency: number =
    extraOptions?.rateLimited || effectivePrefs.proDlRangeAccel === false
      ? 1
      : Math.min(8, Math.max(1, Math.round(effectivePrefs.proDlRangeConnections ?? effectivePrefs.concurrentFragments ?? 4)));

  const onProgress: LinkProgressCallback = (ratio, step, meta) => {
    if (meta?.activeEngine) trackedEngine = meta.activeEngine;
    if (meta?.attempt) trackedAttempt = meta.attempt;
    if (meta?.maxAttempts) trackedMaxAttempts = meta.maxAttempts;
    if (meta?.filename) trackedFilename = meta.filename;
    if (typeof meta?.concurrency === 'number' && Number.isFinite(meta.concurrency) && meta.concurrency >= 1) {
      trackedConcurrency = Math.min(8, Math.max(1, Math.round(meta.concurrency)));
    }

    const cleanStep = sanitizeTelemetryStep(step);
    let nextRatio = highWaterRatio;
    if (ratio >= 0 && Number.isFinite(ratio)) {
      const clamped = Math.max(0.05, Math.min(0.99, ratio));
      nextRatio = Math.max(highWaterRatio, clamped);
      highWaterRatio = nextRatio;
    }
    rawOnProgress(nextRatio, cleanStep, {
      isDownload: true,
      platform: platformKind,
      selectedEngine,
      activeEngine: trackedEngine,
      attempt: trackedAttempt,
      maxAttempts: trackedMaxAttempts,
      concurrency: trackedConcurrency,
      sourceDomain,
      filename: trackedFilename,
      ...meta,
    });
  };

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

  onProgress(
    0.08,
    lang === 'tr' ? `Bağlantı hazırlanıyor (${sourceDomain})…` : `Preparing link (${sourceDomain})…`,
    {phase: 'resolving', indeterminate: true}
  );

  // Fast direct YouTube cover download works everywhere
  const ytId = extractYouTubeId(normalized);
  if (mode === 'thumbnail' && ytId) {
    try {
      const maxRes = `https://i.ytimg.com/vi/${ytId}/maxresdefault.jpg`;
      const hqRes = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
      const r = await fetch(maxRes, {signal}).then((res) => (res.ok ? res : fetch(hqRes, {signal})));
      if (r.ok) {
        const imgCt = r.headers.get('content-type') || 'image/jpeg';
        const blob = await r.blob();
        await validateDownloadedMediaBlob(blob, imgCt, 'thumbnail', normalized, lang);
        diag.step('builtin', `YouTube kapak görseli indirildi (${formatBytes(blob.size)})`);
        diag.finish('success', {outputBytes: blob.size});
        onProgress(0.96, `youtube-${ytId}-cover.jpg`);
        return {
          id: createId(),
          name: `youtube-${ytId}-cover.jpg`,
          mime: blob.type || imgCt || 'image/jpeg',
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

  // Direct static files (images, PDFs, archives, documents) or explicit 'file' mode:
  // Always bypass NewPipe/yt-dlp (which only support video portals and would fail or dump cookies.txt).
  const DIRECT_STATIC_FILE_RE =
    /\.(?:jpe?g|png|gif|webp|avif|svg|heic|bmp|ico|pdf|zip|rar|7z|tar|gz|txt|csv|json|xml|epub|docx?|xlsx?|pptx?|apk)(?:[?#&]|$)/i;
  const isDirectStaticFileUrl = DIRECT_STATIC_FILE_RE.test(normalized);
  if (isDirectStaticFileUrl || mode === 'file') {
    const rawPathPart = normalized.split('?')[0].split('#')[0];
    const urlTail = decodeURIComponent(rawPathPart.split('/').pop() || '');
    const guessedExt = (urlTail.match(/\.([a-z0-9]{2,5})$/i)?.[1] || '').toLowerCase();
    const safeFileName = resolvePreferredFileName(
      extraOptions?.preferredFilename || title,
      normalized,
      guessedExt ? mimeFromExt(guessedExt) : 'application/octet-stream',
      urlTail || undefined,
      mode
    );
    if (isNativeApp()) {
      diag.step('builtin', `Doğrudan dosya URL algılandı (${guessedExt ? guessedExt.toUpperCase() : 'FILE'}), yerel HTTP disk motoruna yönlendiriliyor`);
      onProgress(0.14, lang === 'tr' ? 'Dosya doğrudan indiriliyor…' : 'Downloading file directly…', {
        isDownload: true,
        phase: 'downloading',
        activeEngine: 'builtin',
        platform: 'android',
        filename: safeFileName,
      });
      const directDiskItem = await finalizeNativeDiskDownload(
        null,
        normalized,
        mode === 'thumbnail' ? 'thumbnail' : 'file',
        safeFileName,
        net,
        effectivePrefs,
        onProgress,
        signal,
        extraOptions
      );
      diag.finish('success', {outputBytes: directDiskItem.size});
      return directDiskItem;
    }
    try {
      const directStaticMeteredGuard = createMeteredGuard(net, effectivePrefs, lang);
      const directRes = await fetch(normalized, {signal});
      if (directRes.ok) {
        const directCt = (directRes.headers.get('content-type') || '').toLowerCase();
        if (isGoogleDriveUrl(normalized) && directCt.includes('text/html')) {
          await directRes.body?.cancel().catch(() => {});
          throw new Error(
            lang === 'tr'
              ? 'Google Drive onay sayfası döndürdü; dosya indirilemedi. Bağlantıyı tarayıcıda açıp onaylayın veya doğrudan indirme linkini kullanın.'
              : 'Google Drive returned a confirmation page; open in browser and confirm, or use a direct download link.'
          );
        }
        const directLen = Number(directRes.headers.get('content-length') || 0) || 0;
        if (directLen > 0) checkNetworkPolicyAgainstStatus(net, effectivePrefs, directLen, lang);
        if (directLen > MAX_WEB_MEMORY_BYTES) {
          await directRes.body?.cancel().catch(() => {});
          throw new Error(
            lang === 'tr'
              ? `Bu dosya (${formatBytes(directLen)}) PWA belleği sınırından büyük. Android APK veya Node sunucusu kullan.`
              : `File (${formatBytes(directLen)}) exceeds the PWA memory limit. Use Android APK or Node server.`
          );
        }
        if (!directCt.includes('text/html')) {
          const directBlob = await readResponseWithProgress(
            directRes,
            directLen,
            safeFileName,
            onProgress,
            signal,
            MAX_WEB_MEMORY_BYTES,
            directStaticMeteredGuard
          );
          if (directBlob.size > 0) {
            await validateDownloadedMediaBlob(
              directBlob,
              directCt,
              mode === 'thumbnail' ? 'thumbnail' : 'file',
              normalized,
              lang
            );
            const cleanDirectCt = directCt.split(';')[0].trim();
            const resolvedMime =
              (cleanDirectCt && cleanDirectCt !== 'application/octet-stream' ? cleanDirectCt : '') ||
              (directBlob.type && directBlob.type !== 'application/octet-stream' ? directBlob.type : '') ||
              (guessedExt ? mimeFromExt(guessedExt) : 'application/octet-stream');
            diag.step('builtin', `Doğrudan dosya indirmesi tamamlandı (${formatBytes(directBlob.size)})`);
            diag.finish('success', {outputBytes: directBlob.size});
            onProgress(0.98, safeFileName);
            return {
              id: createId(),
              name: safeFileName,
              mime: resolvedMime,
              size: directBlob.size,
              createdAt: Date.now(),
              tool: title,
              blob: directBlob,
              previewUrl: resolvedMime.toLowerCase().startsWith('image/')
                ? URL.createObjectURL(directBlob)
                : undefined,
            };
          }
        }
      }
    } catch (err) {
      if (signal?.aborted || (err instanceof Error && err.message === 'Cancelled')) throw new Error('Cancelled');
      if (err instanceof NetworkPolicyBlockedError) throw err;
      if (
        err instanceof Error &&
        /PWA belleği|PWA memory limit|Eksik\/kesik indirme|Google Drive onay|Google Drive returned a confirmation/.test(
          err.message
        )
      ) {
        throw err;
      }
      // Fall through to /api/download-link proxy if CORS blocks or payload fails validation
    }
  }

  const hasTrimRange = hasActiveTrimRange(extraOptions, mode);

  // Direct CORS-accessible media files on Web/PWA: download directly in browser before hitting /api/download-link
  const isDirectMediaFileUrl =
    /\.(?:mp4|webm|m4v|mov|mp3|m4a|aac|wav|ogg|oga|opus|flac|m4b|weba)(?:[?#&]|$)/i.test(normalized);
  if (!isNativeApp() && isDirectMediaFileUrl && mode !== 'thumbnail' && !hasTrimRange) {
    try {
      const directMeteredGuard = createMeteredGuard(net, effectivePrefs, lang);
      const directRes = await fetch(normalized, {signal});
      if (directRes.ok) {
        const directCtHeader = directRes.headers.get('content-type') || '';
        const directCtLower = directCtHeader.toLowerCase();
        if (isGoogleDriveUrl(normalized) && directCtLower.includes('text/html')) {
          await directRes.body?.cancel().catch(() => {});
          throw new Error(
            lang === 'tr'
              ? 'Google Drive onay sayfası döndürdü; dosya indirilemedi. Bağlantıyı tarayıcıda açıp onaylayın veya doğrudan indirme linkini kullanın.'
              : 'Google Drive returned a confirmation page; open in browser and confirm, or use a direct download link.'
          );
        }
        const directLen = Number(directRes.headers.get('content-length') || 0) || 0;
        if (directLen > 0) checkNetworkPolicyAgainstStatus(net, effectivePrefs, directLen, lang);
        if (directLen > MAX_WEB_MEMORY_BYTES) {
          await directRes.body?.cancel().catch(() => {});
          throw new Error(
            lang === 'tr'
              ? `Bu dosya (${formatBytes(directLen)}) PWA belleği sınırından büyük. Android APK veya Node sunucusu kullan.`
              : `File (${formatBytes(directLen)}) exceeds the PWA memory limit. Use Android APK or Node server.`
          );
        }
        if (!directCtLower.includes('text/html')) {
          const urlPathPart = normalized.split('?')[0].split('#')[0];
          const urlExt = (urlPathPart.match(/\.([a-z0-9]{2,5})$/i)?.[1] || '').toLowerCase();
          const cleanHeaderMime = directCtHeader.split(';')[0].trim().toLowerCase();
          const initialDirectMime =
            (cleanHeaderMime && cleanHeaderMime !== 'application/octet-stream' ? cleanHeaderMime : '') ||
            (urlExt ? mimeFromExt(urlExt) : '') ||
            'video/mp4';
          const progressName = resolvePreferredFileName(
            extraOptions?.preferredFilename || title,
            normalized,
            initialDirectMime,
            undefined,
            mode
          );
          const rawBlob = await readResponseWithProgress(
            directRes,
            directLen,
            progressName,
            onProgress,
            signal,
            MAX_WEB_MEMORY_BYTES,
            directMeteredGuard
          );
          if (rawBlob.size > 512) {
            const rawMime =
              (cleanHeaderMime && cleanHeaderMime !== 'application/octet-stream' ? cleanHeaderMime : '') ||
              (rawBlob.type && rawBlob.type !== 'application/octet-stream' ? rawBlob.type : '') ||
              (urlExt ? mimeFromExt(urlExt) : '') ||
              'video/mp4';
            await validateDownloadedMediaBlob(rawBlob, rawMime, mode || 'video', normalized, lang);
            const converted = await convertVideoBlobToMp3IfRequested(
              rawBlob,
              progressName,
              rawMime,
              mode || 'video',
              onProgress,
              signal
            );
            diag.step('builtin', `Doğrudan tarayıcı indirmesi tamamlandı (${formatBytes(converted.blob.size)})`);
            diag.finish('success', {outputBytes: converted.blob.size});
            onProgress(0.98, converted.filename);
            return {
              id: createId(),
              name: converted.filename,
              mime: converted.mime,
              size: converted.blob.size,
              createdAt: Date.now(),
              tool: title,
              blob: converted.blob,
              previewUrl: converted.mime.toLowerCase().startsWith('image/')
                ? URL.createObjectURL(converted.blob)
                : undefined,
            };
          }
        }
      }
    } catch (err) {
      if (signal?.aborted || (err instanceof Error && err.message === 'Cancelled')) throw new Error('Cancelled');
      if (err instanceof NetworkPolicyBlockedError) throw err;
      if (
        err instanceof Error &&
        /PWA belleği|PWA memory limit|Eksik\/kesik indirme|Google Drive onay|Google Drive returned a confirmation/.test(
          err.message
        )
      ) {
        throw err;
      }
      // Fall through to server/engine chain if CORS blocks or payload fails validation
    }
  }

  // DASH (.mpd) manifests captured by sniffer: try Native DASH engine first (when enabled), then fall back to yt-dlp
  const looksLikeMpd = /\.(?:mpd)(?:[?#&]|$)/i.test(normalized);
  if (looksLikeMpd && mode !== 'thumbnail' && mode !== 'file' && isNativeApp()) {
    await ensureStoragePermission(true);
    if (signal?.aborted) throw new Error('Cancelled');
    if (effectivePrefs.dlNativeDash !== false) {
      const dashProcId = `morph-dash-${Date.now().toString(36)}`;
      let dashListener: PluginListenerHandle | null = null;
      const onDashAbort = () => {
        MorphEnginesNative.cancelNewPipe({processId: dashProcId}).catch(() => {});
      };
      signal?.addEventListener('abort', onDashAbort, {once: true});
      try {
        onProgress(0.08, 'DASH (.mpd) akışı hazırlanıyor…', {
          isDownload: true,
          phase: 'resolving',
          activeEngine: 'builtin',
          platform: 'android',
        });
        let lastDashPhase: JobPhase | null = 'resolving';
        dashListener = await MorphEnginesNative.addListener('newpipeProgress', (ev) => {
          if (ev.processId !== dashProcId || signal?.aborted) return;
          const pct = Math.max(0, Math.min(100, Number(ev.progress) || 0));
          const ratio = Math.min(0.99, 0.08 + (pct / 100) * 0.91);
          const parsedMeta = parseLineTelemetry(ev.line);
          const rawPhase = parsedMeta.phase || inferPhaseFromLine(ev.line, pct > 0 ? 'downloading' : 'resolving');
          const phase = preventBackwardPhase(lastDashPhase, rawPhase);
          lastDashPhase = phase;
          onProgress(ratio, ev.line || `DASH %${Math.round(pct)}`, {
            isDownload: true,
            activeEngine: 'builtin',
            platform: 'android',
            phase,
            indeterminate: false,
            ...parsedMeta,
          });
        });
        const dashRes = await MorphEnginesNative.downloadDashToMp4({
          url: normalized,
          title,
          referer: extraOptions?.referer?.trim() || undefined,
          origin: extraOptions?.origin?.trim() || undefined,
          cookie: extraOptions?.cookie?.trim() || undefined,
          userAgent: extraOptions?.userAgent?.trim() || undefined,
          extraHeaders: effectivePrefs.dlFullHeaders !== false ? extraOptions?.extraHeaders : undefined,
          manifestCache: effectivePrefs.dlManifestCache !== false,
          integrityGuard: effectivePrefs.dlIntegrityGuard !== false,
          autoNetworkResume: effectivePrefs.dlAutoNetworkResume !== false,
          tokenRefresh: effectivePrefs.dlTokenRefresh !== false,
          processId: dashProcId,
        });
        if (signal?.aborted) throw new Error('Cancelled');
        const finalMime = dashRes.mimeType || mimeFromExt(dashRes.fileName.split('.').pop() || 'mp4');
        onProgress(0.98, dashRes.fileName, {
          isDownload: true,
          phase: 'finalizing',
          filename: dashRes.fileName,
          bytesLoaded: dashRes.size,
          bytesTotal: dashRes.size,
          activeEngine: 'builtin',
        });
        const dashItem = await applyNativePostDownloadTrim(
          {
            id: createId(),
            name: dashRes.fileName,
            mime: finalMime,
            size: dashRes.size,
            createdAt: Date.now(),
            tool: title,
            blob: new Blob([], {type: finalMime}),
            nativePath: `Download/Morph/${dashRes.fileName}`,
            nativeDirectory: Directory.ExternalStorage,
            nativeUri: dashRes.uri,
          },
          mode,
          extraOptions,
          lang,
          onProgress,
          signal
        );
        const dashAudio = await convertNativeExportItemToAudioIfNeeded(
          dashItem,
          mode,
          onProgress,
          signal,
          lang,
          true
        );
        diag.finish('success', {outputBytes: dashAudio.size});
        return dashAudio;
      } catch (dashErr) {
        if (signal?.aborted || (dashErr instanceof Error && dashErr.message === 'Cancelled')) {
          throw new Error('Cancelled');
        }
        if (effectivePrefs.dlAutoFallbackChain === false) throw dashErr;
        diag.step('builtin', `Yerel DASH yedeğe devredildi: ${dashErr instanceof Error ? dashErr.message : 'Hata'}`);
      } finally {
        signal?.removeEventListener('abort', onDashAbort);
        if (dashListener) await dashListener.remove().catch(() => {});
      }
    }
    if (signal?.aborted) throw new Error('Cancelled');
    const dashItem = await runSingleEngineAttempt(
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
    diag.finish('success', {outputBytes: dashItem.size});
    return dashItem;
  }

  // HLS (.m3u8 or extensionless manifest flagged by IDM sniffer) -> Single MP4/MP3 Muxer
  const looksLikeHls =
    Boolean(extraOptions?.forceHls) ||
    /\.m3u8(?:[?#&]|$)|\/hls2?\//i.test(normalized);

  // Split video + standalone audio stream (DASH / MSE MP4+M4A) on Android APK
  const nativeSplitAudio = extraOptions?.audioUrl?.trim() || extraOptions?.pairedAudioUrl?.trim() || '';
  if (
    isNativeApp() &&
    !looksLikeHls &&
    nativeSplitAudio &&
    mode !== 'audio' &&
    mode !== 'thumbnail' &&
    mode !== 'file'
  ) {
    try {
      const rawMuxedItem = await downloadNativeMuxedStreams(
        normalized,
        nativeSplitAudio,
        title,
        {...extraOptions, strictAudio: Boolean(nativeSplitAudio)},
        onProgress,
        signal
      );
      const muxedItem = await applyNativePostDownloadTrim(
        rawMuxedItem,
        mode,
        extraOptions,
        lang,
        onProgress,
        signal
      );
      diag.step('builtin', `Video + Ses birleştirildi (${formatBytes(muxedItem.size)})`);
      diag.finish('success', {outputBytes: muxedItem.size});
      return muxedItem;
    } catch (muxErr) {
      if (signal?.aborted || (muxErr instanceof Error && muxErr.message === 'Cancelled')) {
        throw muxErr;
      }
      const msg = muxErr instanceof Error ? muxErr.message : String(muxErr);
      diag.step('builtin', `Native Mux uyarısı: ${msg}`);
    }
  }

  if (
    looksLikeHls &&
    (Boolean(extraOptions?.forceHls) || Boolean(effectivePrefs.expSnifferHlsMux) || extraOptions?.hlsMux === true) &&
    extraOptions?.hlsMux !== false
  ) {
    // On Android APK, use native parallel HLS -> MediaMuxer first (zero 150 MB limit)
    if (isNativeApp()) {
      let nativeErrMsg = '';
      try {
        const rawNativeHls = await downloadNativeHlsStream(
          normalized,
          title,
          effectivePrefs,
          extraOptions,
          onProgress,
          signal
        );
        const nativeHls = await applyNativePostDownloadTrim(
          rawNativeHls,
          mode,
          extraOptions,
          lang,
          onProgress,
          signal
        );
        const nativeHlsAudio = await convertNativeExportItemToAudioIfNeeded(
          nativeHls,
          mode,
          onProgress,
          signal,
          lang,
          true
        );
        diag.step(
          'builtin',
          mode === 'audio'
            ? `Native HLS -> MP3 dönüştürüldü (${formatBytes(nativeHlsAudio.size)})`
            : `Native HLS -> MP4 birleştirildi (${formatBytes(nativeHlsAudio.size)})`
        );
        diag.finish('success', {outputBytes: nativeHlsAudio.size});
        return nativeHlsAudio;
      } catch (nativeMuxErr) {
        if (signal?.aborted || (nativeMuxErr instanceof Error && nativeMuxErr.message === 'Cancelled')) {
          throw nativeMuxErr;
        }
        nativeErrMsg = nativeMuxErr instanceof Error ? nativeMuxErr.message : String(nativeMuxErr);
        diag.step('builtin', `Native HLS uyarısı: ${nativeErrMsg}`);
        if (/şifreli|DRM/i.test(nativeErrMsg)) {
          const rep = diag.finish('failed', {error: nativeErrMsg});
          throw new LinkDownloadError(`${nativeErrMsg} (Rapor Kodu: ${rep.id})`, {
            triedEngines: ['builtin'],
            usedAutoFallback: false,
            isInstagram: isInstagramUrl(normalized),
            isSocial: isSocialPlatformUrl(normalized),
            reportId: rep.id,
          });
        }
      }

      const hitRateLimit = /429|Too Many Requests|hız sınırı/i.test(nativeErrMsg);
      if (hitRateLimit) {
        const waitMs = 2500;
        const waitUntil = Date.now() + waitMs;
        await abortableSleep(waitMs, signal, (remainingMs) => {
          const secLeft = Math.max(1, Math.ceil(remainingMs / 1000));
          onProgress(
            -1,
            lang === 'tr'
              ? `HTTP 429 hız sınırı · ${secLeft} sn sonra yt-dlp (1×) deneniyor`
              : `HTTP 429 rate limit · retrying with yt-dlp (1×) in ${secLeft}s`,
            {
              phase: 'rate_limited',
              httpStatus: 429,
              retryAfterSec: secLeft,
              rateLimitUntilMs: waitUntil,
              attempt: 1,
              maxAttempts: 2,
              concurrency: 1,
              indeterminate: false,
            }
          );
        });
      }

      const ytdlpFallbackOptions: LinkDownloadExtraOptions | undefined = hitRateLimit
        ? {...extraOptions, rateLimited: true}
        : extraOptions;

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
          ytdlpFallbackOptions
        );
        diag.finish('success', {outputBytes: ytdlpHls.size});
        return ytdlpHls;
      } catch (nativeHlsErr) {
        if (signal?.aborted || (nativeHlsErr instanceof Error && nativeHlsErr.message === 'Cancelled')) {
          throw nativeHlsErr;
        }
        const rawMsg = nativeHlsErr instanceof Error ? nativeHlsErr.message : String(nativeHlsErr);
        const nMsg = sanitizeEngineErrorMessage(rawMsg, lang);
        const cleanNativeErr = nativeErrMsg ? sanitizeEngineErrorMessage(nativeErrMsg, lang) : '';
        diag.step('ytdlp_native', `Native yt-dlp HLS uyarısı: ${nMsg}`);
        const combinedIs429 = hitRateLimit || /429|Too Many Requests|hız sınırı/i.test(rawMsg);
        const combinedMsg = combinedIs429
          ? `Sunucu/CDN hız sınırı algıladı (HTTP 429). Kısa süre bekleyip 1× hızda tekrar dene.`
          : cleanNativeErr && cleanNativeErr !== nMsg
            ? `${cleanNativeErr} (${nMsg})`
            : nMsg;
        const rep = diag.finish('failed', {error: combinedMsg});
        throw new LinkDownloadError(`${combinedMsg} (Rapor Kodu: ${rep.id})`, {
          triedEngines: ['builtin', 'ytdlp_native'],
          usedAutoFallback: true,
          isInstagram: isInstagramUrl(normalized),
          isSocial: isSocialPlatformUrl(normalized),
          reportId: rep.id,
        });
      }
    }

    if (!hasTrimRange) {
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
        if (
          signal?.aborted ||
          msg === 'Cancelled' ||
          (hlsErr instanceof Error && hlsErr.name === 'AbortError')
        ) {
          diag.finish('failed', {error: 'Cancelled'});
          throw new Error('Cancelled');
        }
        diag.step('builtin', `HLS muxer uyarısı: ${msg}`);
        if (/DRM|şifreli|150 MB/i.test(msg)) {
          diag.finish('failed', {error: msg});
          throw hlsErr;
        }
      }
    }
  }

  // Build ordered engine chain (primary engine first, then smart fallbacks if autoFallback is enabled)
  const isIgTarget = isInstagramUrl(normalized);
  const isYtTarget = Boolean(extractYouTubeId(normalized));
  const isSoundCloudTarget = (() => {
    try {
      const host = new URL(normalized).hostname.toLowerCase();
      return host === 'soundcloud.com' || host.endsWith('.soundcloud.com') || host === 'snd.sc';
    } catch {
      return false;
    }
  })();
  const isNewPipeTrimTarget = isYtTarget || isSoundCloudTarget;
  const hasSponsorBlock = Boolean(
    extraOptions?.sponsorBlock &&
      String(extraOptions.sponsorBlock).trim() !== '' &&
      String(extraOptions.sponsorBlock).trim() !== '0' &&
      String(extraOptions.sponsorBlock).trim() !== 'false'
  );
  const hasSubtitles = Boolean(
    extraOptions?.subtitles &&
      String(extraOptions.subtitles).trim() !== '' &&
      String(extraOptions.subtitles).trim() !== 'off' &&
      String(extraOptions.subtitles).trim() !== '0' &&
      String(extraOptions.subtitles).trim() !== 'false'
  );
  // Sniffer / WebView captured session cookies are passed directly to builtin Native HLS / IDM engine;
  // only user-entered manual cookies (non-sniffer) should force yt-dlp as primary engine.
  const hasManualCookie = !extraOptions?.skipHtmlSniff && Boolean(extraOptions?.cookie?.trim());
  const isMediaMode = mode !== 'thumbnail' && mode !== 'file';
  const requiresYtDlpPro = isMediaMode && (hasSponsorBlock || hasSubtitles || hasManualCookie);

  const chain: DownloadEngineId[] =
    isNativeApp() &&
    requiresYtDlpPro &&
    (selectedEngine === 'builtin' ||
      (autoFallback && (selectedEngine === 'newpipe' || selectedEngine === 'cobalt')))
      ? ['ytdlp_native']
      : isNativeApp() && isIgTarget && autoFallback && selectedEngine === 'builtin'
        ? ['ytdlp_native', 'builtin']
        : isNativeApp() && hasTrimRange && selectedEngine === 'builtin'
          ? isNewPipeTrimTarget
            ? ['newpipe', 'ytdlp_native', 'builtin']
            : ['ytdlp_native', 'newpipe', 'builtin']
          : [selectedEngine];
  if (autoFallback) {
    if (isNativeApp()) {
      const candidates: DownloadEngineId[] = requiresYtDlpPro
        ? isYtTarget
          ? ['ytdlp_native', 'newpipe', 'builtin']
          : ['ytdlp_native', 'builtin']
        : isIgTarget
          ? ['ytdlp_native', 'builtin']
          : isYtTarget
            ? ['ytdlp_native', 'newpipe', 'builtin']
            : ['newpipe', 'builtin', 'ytdlp_native'];
      for (const candidate of candidates) {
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
  let builtinFailed = false;
  const triedEngines: DownloadEngineId[] = [];
  trackedMaxAttempts = chain.length;

  for (let i = 0; i < chain.length; i++) {
    const engine = chain[i];
    trackedAttempt = i + 1;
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
          -1,
          lang === 'tr'
            ? `${prevLabel} yanıt vermedi — ${nextLabel} yedek motoruna geçiliyor…`
            : `${prevLabel} failed — switching to ${nextLabel} backup engine…`,
          {
            phase: 'resolving',
            activeEngine: engine,
            attempt: i + 1,
            maxAttempts: chain.length,
            indeterminate: true,
          }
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
        if (
          builtinFailed &&
          engine !== 'builtin' &&
          isNativeApp() &&
          typeof MorphEnginesNative?.listPartialDownloads === 'function' &&
          typeof MorphEnginesNative?.deletePartialDownload === 'function'
        ) {
          try {
            const partials = await MorphEnginesNative.listPartialDownloads();
            const normTrimmed = normalized.trim();
            const normNoSlash = normTrimmed.replace(/\/+$/, '');
            for (const entry of partials?.items || []) {
              if (!entry?.hashKey) continue;
              const entryUrl = (entry.url || '').trim();
              if (entryUrl && (entryUrl === normTrimmed || entryUrl.replace(/\/+$/, '') === normNoSlash)) {
                await MorphEnginesNative.deletePartialDownload({hashKey: entry.hashKey}).catch(() => {});
              }
            }
          } catch {
            // Best-effort cleanup of stale partial download from earlier failed builtin attempt
          }
        }
        const nextLabel = getDownloadEngineLabel(engine, lang);
        onProgress(
          0.99,
          lang === 'tr' ? `Yedek motor (${nextLabel}) ile indirildi` : `Downloaded via backup engine (${nextLabel})`
        );
      }
      diag.finish('success', {outputBytes: item.size});
      return item;
    } catch (err) {
      if (engine === 'builtin') {
        builtinFailed = true;
      }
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

      const rawMsg = err instanceof Error ? err.message : String(err);
      const msg = sanitizeEngineErrorMessage(rawMsg, lang);
      diag.step(engine, `Hata: ${msg}`);
      if (primaryError === null) primaryError = msg;
      lastError = msg;
    }
  }

  const finalError =
    triedEngines.length > 1 && lastError && primaryError && lastError !== primaryError
      ? `${lastError} [${getDownloadEngineLabel(triedEngines[0], lang)}: ${primaryError}]`
      : primaryError || lastError || (lang === 'tr' ? 'Bağlantı indirilemedi.' : 'Download failed.');
  const rep = diag.finish('failed', {error: finalError});
  throw new LinkDownloadError(`${finalError} (Rapor Kodu: ${rep.id})`, {
    triedEngines,
    usedAutoFallback: triedEngines.length > 1,
    isInstagram: isInstagramUrl(normalized),
    isSocial: isSocialPlatformUrl(normalized),
    reportId: rep.id,
  });
}

// [Roadmap 1.9] Real Playlist Expander helper (Android Native NewPipe/yt-dlp + Web YouTube/fallback)
export async function expandPlaylistLinks(
  rawUrl: string,
  lang: 'tr' | 'en' = 'tr',
  maxItems = 100
): Promise<NativePlaylistExpandResult> {
  const clean = rawUrl.trim();
  if (!/^https?:\/\/.+/i.test(clean)) {
    throw new Error(
      lang === 'tr' ? 'Geçerli bir oynatma listesi bağlantısı girin.' : 'Enter a valid playlist URL.'
    );
  }
  if (isNativeApp()) {
    return await MorphEnginesNative.expandPlaylist({url: clean, maxItems});
  }
  // Web fallback: attempt YouTube RSS feed for channel/playlist IDs (`list=PL...`)
  const listMatch = clean.match(/[?&]list=([a-zA-Z0-9_-]{8,})/);
  if (listMatch?.[1]) {
    try {
      const rssUrl = `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(listMatch[1])}`;
      const res = await fetch(rssUrl, {signal: AbortSignal.timeout(12_000)});
      if (res.ok) {
        const xml = await res.text();
        const titleMatch = xml.match(/<title>([^<]+)<\/title>/i);
        const plTitle = titleMatch?.[1]?.trim() || 'YouTube Playlist';
        const items: NativePlaylistExpandResult['items'] = [];
        const entryRe = /<entry>([\s\S]*?)<\/entry>/gi;
        let m: RegExpExecArray | null;
        while ((m = entryRe.exec(xml)) !== null && items.length < maxItems) {
          const block = m[1];
          const vidId = block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/i)?.[1]?.trim();
          const vTitle = block.match(/<title>([^<]+)<\/title>/i)?.[1]?.trim() || vidId || '';
          const thumb = block.match(/<media:thumbnail[^>]+url="([^"]+)"/i)?.[1] || '';
          if (vidId) {
            items.push({
              url: `https://www.youtube.com/watch?v=${vidId}`,
              title: vTitle,
              durationSec: 0,
              thumbnail: thumb || `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg`,
            });
          }
        }
        if (items.length > 0) {
          return {title: plTitle, count: items.length, items, engine: 'rss'};
        }
      }
    } catch {
      // Fall through to informative message below
    }
  }
  throw new Error(
    lang === 'tr'
      ? 'Oynatma listesi açıcı Android uygulamasında NewPipe ve yt-dlp ile tam desteklenir; web modunda tarayıcı CORS kısıtı nedeniyle liste okunamadı.'
      : 'Playlist expansion runs natively via NewPipe & yt-dlp in the Android app; browser CORS blocked direct playlist reading.'
  );
}

// [Roadmap 4] Spotify -> YouTube smart audio search bridge (uses official Spotify oEmbed metadata)
export async function resolveSpotifyToYouTubeBridge(
  spotifyUrl: string,
  lang: 'tr' | 'en' = 'tr'
): Promise<{searchQuery: string; ytDlpSearchUrl: string; youtubeSearchPageUrl: string; title: string; artist: string; thumbnailUrl?: string} | null> {
  const clean = spotifyUrl.trim();
  if (!/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:track|episode)\//i.test(clean)) {
    return null;
  }
  try {
    const oembedUrl = `https://open.spotify.com/oembed?url=${encodeURIComponent(clean)}`;
    let rawJson = '';
    if (isNativeApp()) {
      const res = await CapacitorHttp.get({
        url: oembedUrl,
        responseType: 'text',
        connectTimeout: 10_000,
        readTimeout: 10_000,
      });
      if (res.status >= 200 && res.status < 300) {
        rawJson = typeof res.data === 'string' ? res.data : JSON.stringify(res.data ?? {});
      }
    } else {
      const res = await fetch(oembedUrl, {signal: AbortSignal.timeout(10_000)});
      if (res.ok) rawJson = await res.text();
    }
    if (!rawJson) return null;
    const data = JSON.parse(rawJson) as {title?: string; author_name?: string; thumbnail_url?: string};
    const title = String(data.title || '').trim();
    if (!title) return null;
    const artist = String(data.author_name || '').trim();
    const query = artist && !title.toLowerCase().includes(artist.toLowerCase())
      ? `${artist} - ${title} audio`
      : `${title} official audio`;
    return {
      searchQuery: query,
      ytDlpSearchUrl: `ytsearch1:${query}`,
      youtubeSearchPageUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
      title,
      artist: artist || (lang === 'tr' ? 'Spotify Parçası' : 'Spotify Track'),
      thumbnailUrl: data.thumbnail_url || undefined,
    };
  } catch {
    return null;
  }
}

// [Roadmap 3A] Live preview generator for custom download filename templates
export function previewFilenameTemplate(
  template: string,
  sample?: {title?: string; uploader?: string; ext?: string; date?: string; resolution?: string}
): string {
  const t = (template || '').trim() || '%(title)s';
  const title = (sample?.title || 'Morph Studio Demo').replace(/[<>:"/\\|?*]/g, '_');
  const uploader = (sample?.uploader || 'MorphCreator').replace(/[<>:"/\\|?*]/g, '_');
  const ext = (sample?.ext || 'mp4').replace(/^\./, '');
  const now = new Date();
  const dateStr =
    sample?.date ||
    `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const res = sample?.resolution || '1080p';

  let out = t
    .replace(/%\(title\)(?:\.\d+B)?s/gi, title)
    .replace(/%\(uploader\)(?:\.\d+B)?s/gi, uploader)
    .replace(/%\(channel\)(?:\.\d+B)?s/gi, uploader)
    .replace(/%\(upload_date\)s/gi, dateStr)
    .replace(/%\(resolution\)s/gi, res)
    .replace(/%\(ext\)s/gi, ext)
    .replace(/\{title\}/gi, title)
    .replace(/\{name\}/gi, title)
    .replace(/\{uploader\}/gi, uploader)
    .replace(/\{date\}/gi, dateStr)
    .replace(/\{res\}/gi, res)
    .replace(/\{ext\}/gi, ext);

  out = out.replace(/[<>:"/\\|?*\x00-\x1F]+/g, '_').trim();
  if (!out) out = `${title}.${ext}`;
  if (!/\.[a-z0-9]{2,5}$/i.test(out)) out = `${out}.${ext}`;
  return out;
}

// [Roadmap 4] Queue Charge + Wi-Fi scheduler check
export async function checkQueueChargeWifiSchedule(
  prefs: Prefs | undefined,
  lang: 'tr' | 'en' = 'tr'
): Promise<{allowed: boolean; reason?: string}> {
  if (!prefs?.dlScheduleChargeWifiOnly) return {allowed: true};
  const net = await getLiveNetworkStatus();
  if (!net.connected || (net.connectionType !== 'wifi' && net.connectionType !== 'ethernet')) {
    return {
      allowed: false,
      reason:
        lang === 'tr'
          ? 'Kuyruk zamanlayıcı aktif: Yalnızca Wi-Fi + Şarj durumunda başlatılır (Wi-Fi bekleniyor).'
          : 'Queue scheduler active: Requires Wi-Fi + Charging (waiting for Wi-Fi).',
    };
  }
  try {
    const nav = navigator as Navigator & {
      getBattery?: () => Promise<{charging: boolean; level: number}>;
    };
    if (typeof nav.getBattery === 'function') {
      const bat = await nav.getBattery();
      if (bat && bat.charging === false) {
        return {
          allowed: false,
          reason:
            lang === 'tr'
              ? 'Kuyruk zamanlayıcı aktif: Cihaz şarja takılı değil (Şarj + Wi-Fi bekleniyor).'
              : 'Queue scheduler active: Device is not charging (waiting for Charging + Wi-Fi).',
        };
      }
    }
  } catch {
    // Battery API unavailable on some browsers — allow if Wi-Fi is connected
  }
  return {allowed: true};
}

// [Roadmap 3C] Multi-media / Carousel item picker (Instagram / X / Reddit / gallery pages)
export interface CarouselMediaItem {
  url: string;
  kind: 'video' | 'image';
  label: string;
  thumbnail?: string;
}

export async function extractCarouselMediaItems(
  rawUrl: string,
  signal?: AbortSignal
): Promise<CarouselMediaItem[]> {
  const clean = rawUrl.trim();
  if (!/^https?:\/\/.+/i.test(clean)) return [];
  try {
    const sniffed = await sniffMediaStreams(clean, signal, {
      followIframes: false,
      useNativeFetch: isNativeApp(),
      grabAllFiles: false,
    });
    const seen = new Set<string>();
    const out: CarouselMediaItem[] = [];
    for (const s of sniffed) {
      if (!s.url || seen.has(s.url)) continue;
      if (s.kind !== 'video' && s.kind !== 'image') continue;
      if (/avatar|profile_pic|favicon|sprite|logo|1x1/i.test(s.url)) continue;
      seen.add(s.url);
      out.push({
        url: s.url,
        kind: s.kind === 'video' ? 'video' : 'image',
        label: s.label || `${s.kind === 'video' ? 'Video' : 'Görsel'} #${out.length + 1}`,
        thumbnail: s.kind === 'image' ? s.url : undefined,
      });
      if (out.length >= 20) break;
    }
    return out;
  } catch {
    return [];
  }
}
