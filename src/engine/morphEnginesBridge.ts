import {CapacitorHttp, PluginListenerHandle, registerPlugin} from '@capacitor/core';
import {Lang} from '../data/i18n';
import {
  DownloadEngineId,
  Prefs,
  ScreenOrientationPref,
  VideoQualityPref,
  formatBytes,
} from '../data/models';
import {DiagnosticSession} from './downloadDiagnostics';
import {BROWSER_USER_AGENT, ResolvedMediaTarget, sanitizeSuggestedBase} from './mediaUrlResolver';
import {isNativeApp} from './nativeBridge';
import {getOwnApiHeaders} from './serverApi';

export type NetworkConnectionKind = 'wifi' | 'cellular' | 'ethernet' | 'none' | 'unknown';

export interface MorphNetworkStatus {
  connected: boolean;
  connectionType: NetworkConnectionKind;
  metered: boolean;
}

export interface NativeEnginesStatusResult {
  ytdlpInstalled: boolean;
  ytdlpVersion: string;
  newpipeReady: boolean;
  newpipeVersion: string;
}

export interface NativeYtDlpDownloadResult {
  filePath: string;
  fileName: string;
  mimeType: string;
  size: number;
  uri: string;
  ytdlpVersion: string;
  actualWidth?: number;
  actualHeight?: number;
  requestedHeight?: number;
  resolution?: string;
  durationSec?: number;
  extraFiles?: Array<{
    fileName: string;
    filePath: string;
    uri: string;
    size: number;
    mimeType: string;
  }>;
}

// [Roadmap 1.9] Real Playlist Expander types
export interface NativePlaylistItem {
  url: string;
  title: string;
  durationSec: number;
  thumbnail?: string;
}

export interface NativePlaylistExpandResult {
  title: string;
  count: number;
  items: NativePlaylistItem[];
  engine?: 'newpipe' | 'ytdlp' | string;
}

export interface NativeProbedVideoFormat {
  id: string;
  height: number;
  fps: number;
  codec: string;
  container: 'mp4' | 'webm' | string;
  bitrate: number;
  estimatedBytes: number;
  isAdaptive: boolean;
  itag?: number;
}

export interface NativeProbedAudioFormat {
  id: string;
  codec: string;
  container: string;
  bitrate: number;
  estimatedBytes: number;
}

export interface NativeNewPipeProbeResult {
  title: string;
  uploader?: string;
  durationSec: number;
  thumbnailUrl?: string;
  videoFormats: NativeProbedVideoFormat[];
  audioFormats: NativeProbedAudioFormat[];
}

export interface NativeMorphDiskFile {
  name: string;
  filePath: string;
  uri: string;
  size: number;
  lastModified: number;
  mimeType: string;
}

export interface NativeMorphDiskListResult {
  directoryPath: string;
  totalBytes: number;
  files: NativeMorphDiskFile[];
}

export interface NativeNewPipeExtractResult {
  url: string;
  audioUrl?: string;
  title: string;
  suggestedName: string;
  mimeType: string;
  durationSec: number;
  adaptiveMuxRequired?: boolean;
  resolution?: string;
  thumbnailUrl?: string;
}

export interface NativeNewPipeDownloadResult {
  filePath: string;
  fileName: string;
  mimeType: string;
  size: number;
  uri: string;
  title: string;
  actualWidth?: number;
  actualHeight?: number;
  requestedHeight?: number;
  resolution?: string;
  durationSec?: number;
}

export interface PartialDownloadEntry {
  hashKey: string;
  url: string;
  fileName: string;
  referer?: string;
  mimeType?: string;
  totalBytes: number;
  downloadedBytes: number;
  updatedAt: number;
  resumable: boolean;
}

export interface NativeSharedFileEntry {
  name: string;
  mimeType: string;
  size: number;
  uri: string;
  filePath?: string;
}

export interface NativeIncomingSharePayload {
  text?: string;
  urls?: string[];
  files?: NativeSharedFileEntry[];
}

export interface MorphEnginesPlugin {
  getNetworkStatus(): Promise<MorphNetworkStatus>;
  getEnginesStatus(): Promise<NativeEnginesStatusResult>;
  installOrUpdateYtDlp(options?: {channel?: 'stable' | 'nightly'}): Promise<{
    installed: boolean;
    status: string;
    version: string;
  }>;
  initNewPipe(): Promise<{
    ready: boolean;
    version: string;
  }>;
  probeNewPipeFormats(options: {url: string}): Promise<NativeNewPipeProbeResult>;
  listPublicMorphFiles(): Promise<NativeMorphDiskListResult>;
  minimizeApp(): Promise<{minimized: boolean}>;
  extractWithNewPipe(options: {
    url: string;
    mode: string;
    quality: string;
  }): Promise<NativeNewPipeExtractResult>;
  downloadWithNewPipe(options: {
    url: string;
    mode: string;
    quality: string;
    processId: string;
    trimStart?: string;
    trimEnd?: string;
    autoSubFolder?: boolean;
  }): Promise<NativeNewPipeDownloadResult>;
  expandPlaylist(options: {
    url: string;
    maxItems?: number;
  }): Promise<NativePlaylistExpandResult>;
  cancelNewPipe(options: {processId: string}): Promise<{cancelled: boolean}>;
  downloadWithYtDlp(options: {
    url: string;
    mode: string;
    quality: string;
    concurrentFragments: number;
    processId: string;
    referer?: string;
    origin?: string;
    cookie?: string;
    userAgent?: string;
    extraHeaders?: Record<string, string>;
    integrityGuard?: boolean;
    rateLimited?: boolean;
    trimStart?: string;
    trimEnd?: string;
    sponsorBlock?: string | boolean;
    subtitles?: string | boolean;
    embedChapters?: boolean;
    embedMetadata?: boolean;
    rateLimitKbps?: number;
    poToken?: string;
    proxyUrl?: string;
    forceH264?: boolean;
    filenameTemplate?: string;
    autoSubFolder?: boolean;
    separateSrt?: boolean;
    splitChapters?: boolean;
  }): Promise<NativeYtDlpDownloadResult>;
  downloadHlsToMp4(options: {
    url: string;
    audioUrl?: string;
    title?: string;
    referer?: string;
    origin?: string;
    cookie?: string;
    userAgent?: string;
    extraHeaders?: Record<string, string>;
    hlsFmp4Aes?: boolean;
    hlsResume?: boolean;
    manifestCache?: boolean;
    integrityGuard?: boolean;
    autoNetworkResume?: boolean;
    tokenRefresh?: boolean;
    concurrentFragments?: number;
    rateLimited?: boolean;
    rateLimitKbps?: number;
    autoSubFolder?: boolean;
    processId: string;
  }): Promise<NativeNewPipeDownloadResult>;
  downloadDashToMp4(options: {
    url: string;
    title?: string;
    referer?: string;
    origin?: string;
    cookie?: string;
    userAgent?: string;
    extraHeaders?: Record<string, string>;
    manifestCache?: boolean;
    integrityGuard?: boolean;
    autoNetworkResume?: boolean;
    tokenRefresh?: boolean;
    processId: string;
  }): Promise<NativeNewPipeDownloadResult>;
  downloadMuxedStreamsToMp4(options: {
    videoUrl: string;
    audioUrl?: string;
    title?: string;
    referer?: string;
    origin?: string;
    cookie?: string;
    userAgent?: string;
    extraHeaders?: Record<string, string>;
    strictAudio?: boolean;
    processId: string;
  }): Promise<NativeNewPipeDownloadResult>;
  cancelYtDlp(options: {processId: string}): Promise<{cancelled: boolean}>;
  getNativeFfmpegStatus(): Promise<{available: boolean; binaryPath: string; error?: string}>;
  ffmpegRun(options: {
    jobId: string;
    workDirRel: string;
    args: string[];
  }): Promise<{rc: number; logTail?: string}>;
  ffmpegCancel(options: {jobId: string}): Promise<{cancelled: boolean}>;
  downloadUrlToDisk(options: {
    url: string;
    fileName?: string;
    referer?: string;
    origin?: string;
    cookie?: string;
    userAgent?: string;
    extraHeaders?: Record<string, string>;
    integrityGuard?: boolean;
    autoNetworkResume?: boolean;
    tokenRefresh?: boolean;
    connections?: number;
    rateLimitKbps?: number;
    resumeHashKey?: string;
    autoSubFolder?: boolean;
    processId: string;
  }): Promise<{
    filePath: string;
    fileName: string;
    mimeType: string;
    size: number;
    uri: string;
    finalUrl?: string;
  }>;
  cancelDiskDownload(options: {processId: string}): Promise<{cancelled: boolean}>;
  trimDownloadedMedia(options: {
    filePath: string;
    trimStart: string;
    trimEnd: string;
    audioOnly?: boolean;
    deleteSource?: boolean;
    processId?: string;
  }): Promise<{
    filePath: string;
    fileName: string;
    mimeType: string;
    size: number;
    uri: string;
    durationSec?: number;
    skippedFullSpan?: boolean;
  }>;
  getWebViewCookie(options: {url: string; referer?: string}): Promise<{cookie: string}>;
  listPartialDownloads(): Promise<{items: PartialDownloadEntry[]}>;
  deletePartialDownload(options: {hashKey: string}): Promise<{deleted: boolean}>;
  cleanupOrphanPartialDownloads(): Promise<{removed: number}>;
  checkDownloadedApk(options: {
    fileName: string;
    expectedSize?: number;
    filePath?: string;
  }): Promise<{
    exists: boolean;
    filePath?: string;
    fileName: string;
    size?: number;
    uri?: string;
  }>;
  installCachedApk(options: {
    fileName: string;
    expectedSize?: number;
    filePath?: string;
  }): Promise<{
    found: boolean;
    filePath?: string;
    fileName: string;
    size?: number;
    uri?: string;
    installerLaunched: boolean;
  }>;
  downloadAndInstallApk(options: {
    url: string;
    fileName: string;
    expectedSize?: number;
    filePath?: string;
    forceRedownload?: boolean;
  }): Promise<{
    filePath: string;
    fileName: string;
    size: number;
    uri: string;
    installerLaunched: boolean;
    alreadyDownloaded?: boolean;
  }>;
  setScreenOrientation(options: {
    orientation: ScreenOrientationPref;
  }): Promise<{applied: boolean; orientation: string}>;
  openMediaSnifferBrowser(options: {
    url: string;
    userAgent?: string;
    showUaToggle?: boolean;
    showStatusBar?: boolean;
    defaultDesktop?: boolean;
    fullHeaders?: boolean;
    dualCookies?: boolean;
    adBlockShield?: boolean;
    domGrabber?: boolean;
    smartRanker?: boolean;
    manifestCache?: boolean;
    allowlist?: string[];
    ephemeral?: boolean;
    bookmarks?: Array<{label: string; url: string}>;
  }): Promise<{
    blockedCount?: number;
    streams: Array<{
      url: string;
      kind: 'video' | 'audio' | 'stream' | 'image' | 'file';
      ext: string;
      label: string;
      pageTitle?: string;
      referer?: string;
      origin?: string;
      cookie?: string;
      userAgent?: string;
      extraHeaders?: Record<string, string>;
      mimeType?: string;
      isHls?: boolean;
      isMasterHls?: boolean;
      audioUrl?: string;
      pairedAudioUrl?: string;
      sizeBytes?: number;
      durationSec?: number;
      frameUrl?: string;
      sourceFrame?: string;
      variants?: Array<{label: string; url: string; audioUrl?: string; bandwidth?: number; resolution?: string}>;
    }>;
    autoDownloadStream?: {
      url: string;
      kind: 'video' | 'audio' | 'stream' | 'image' | 'file';
      ext: string;
      label: string;
      pageTitle?: string;
      referer?: string;
      origin?: string;
      cookie?: string;
      userAgent?: string;
      mimeType?: string;
      isHls?: boolean;
      isMasterHls?: boolean;
      audioUrl?: string;
      pairedAudioUrl?: string;
      sizeBytes?: number;
      durationSec?: number;
      frameUrl?: string;
      sourceFrame?: string;
    };
  }>;
  previewMediaStream(options: {
    url: string;
    title?: string;
    referer?: string;
    userAgent?: string;
  }): Promise<{opened: boolean}>;
  openDownloadedFile(options: {uriOrPath: string; mimeType?: string}): Promise<{opened: boolean}>;
  openDownloadsFolder(): Promise<{opened: boolean}>;
  consumePendingShare(): Promise<NativeIncomingSharePayload>;
  addListener(
    eventName: 'ytdlpProgress',
    listenerFunc: (event: {processId: string; progress: number; etaSec: number; line: string}) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'newpipeProgress',
    listenerFunc: (event: {
      processId: string;
      progress: number;
      line: string;
      bytes?: number;
      total?: number;
      speedBps?: number;
    }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'diskProgress',
    listenerFunc: (event: {
      processId: string;
      bytes: number;
      total: number;
      speedBps: number;
      etaSec: number;
      state: string;
      httpStatus?: number;
      retryAfterSec?: number;
      attempt?: number;
    }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'apkProgress',
    listenerFunc: (event: {progress: number; downloadedBytes: number; totalBytes: number}) => void
  ): Promise<PluginListenerHandle>;
  hashFile?(options: {
    filePath: string;
    algorithm?: 'SHA-256' | 'SHA-512' | 'MD5';
  }): Promise<{hex: string; size: number}>;
  saveVaultSecret?(options: {key: string; value: string}): Promise<{saved: boolean}>;
  loadVaultSecret?(options: {key: string}): Promise<{value: string | null}>;
  deleteVaultSecret?(options: {key: string}): Promise<{deleted: boolean}>;
  addListener(
    eventName: 'incomingShare',
    listenerFunc: (event: NativeIncomingSharePayload) => void
  ): Promise<PluginListenerHandle>;
}

export const MorphEnginesNative = registerPlugin<MorphEnginesPlugin>('MorphEngines');

/**
 * DL-04 / I-08: Streams a local file hash on Android native background thread (1 MB buffer)
 * when available, returning null on web so caller falls back to WebCrypto cleanly.
 */
export async function hashNativeFileStreaming(
  filePath: string,
  algorithm: 'SHA-256' | 'SHA-512' | 'MD5' = 'SHA-256'
): Promise<{hex: string; size: number} | null> {
  if (!isNativeApp() || typeof MorphEnginesNative.hashFile !== 'function') return null;
  try {
    const res = await MorphEnginesNative.hashFile({filePath, algorithm});
    if (res?.hex) return res;
  } catch {
    // Caller falls back to WebCrypto
  }
  return null;
}

/**
 * DL-07: AndroidKeyStore + AES/GCM/NoPadding secret storage bridge (no deprecated EncryptedSharedPreferences).
 */
export async function saveNativeVaultSecret(key: string, value: string): Promise<boolean> {
  if (!isNativeApp() || typeof MorphEnginesNative.saveVaultSecret !== 'function') return false;
  try {
    const res = await MorphEnginesNative.saveVaultSecret({key, value});
    return Boolean(res?.saved);
  } catch {
    return false;
  }
}

export async function loadNativeVaultSecret(key: string): Promise<string | null> {
  if (!isNativeApp() || typeof MorphEnginesNative.loadVaultSecret !== 'function') return null;
  try {
    const res = await MorphEnginesNative.loadVaultSecret({key});
    return typeof res?.value === 'string' ? res.value : null;
  } catch {
    return null;
  }
}

export async function deleteNativeVaultSecret(key: string): Promise<boolean> {
  if (!isNativeApp() || typeof MorphEnginesNative.deleteVaultSecret !== 'function') return false;
  try {
    const res = await MorphEnginesNative.deleteVaultSecret({key});
    return Boolean(res?.deleted);
  } catch {
    return false;
  }
}

export async function applyScreenOrientationPref(
  orientation: ScreenOrientationPref = 'auto'
): Promise<boolean> {
  if (isNativeApp()) {
    try {
      const res = await MorphEnginesNative.setScreenOrientation({orientation});
      if (res?.applied) return true;
    } catch {
      // Fallback to Web Screen Orientation API below
    }
  }

  if (typeof window !== 'undefined' && window.screen?.orientation) {
    const ori = window.screen.orientation as ScreenOrientation & {
      lock?: (mode: string) => Promise<void>;
      unlock?: () => void;
    };
    try {
      if (orientation === 'auto') {
        ori.unlock?.();
        return true;
      }
      if (ori.lock) {
        await ori.lock(orientation === 'portrait' ? 'portrait' : 'landscape');
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

const ENGINE_META_STORAGE_KEY = 'morph_engine_install_state_v1';

interface StoredEngineInstallState {
  ytdlpReady?: boolean;
  ytdlpVersion?: string;
  newpipeReady?: boolean;
}

function loadStoredEngineState(): StoredEngineInstallState {
  try {
    const raw = localStorage.getItem(ENGINE_META_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveStoredEngineState(patch: Partial<StoredEngineInstallState>): void {
  try {
    const next = {...loadStoredEngineState(), ...patch};
    localStorage.setItem(ENGINE_META_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
}

export interface EngineCardInfo {
  id: DownloadEngineId;
  installed: boolean;
  canInstallOrUpdate: boolean;
  supportedOnCurrentPlatform: boolean;
  version: string;
  ready: boolean;
  needsUpdate: boolean;
  latestVersion?: string;
}

const YTDLP_LATEST_CACHE_KEY = 'morph_ytdlp_latest_cache_v1';

// [Roadmap 2.13] Respect ytDlpUpdateChannel ('stable' | 'nightly') when checking latest release tag
async function getCachedLatestYtDlpTag(channel: 'stable' | 'nightly' = 'stable'): Promise<string | null> {
  const cacheKey = `${YTDLP_LATEST_CACHE_KEY}_${channel}`;
  try {
    const raw = localStorage.getItem(cacheKey);
    if (raw) {
      const parsed = JSON.parse(raw) as {tag?: string; ts?: number};
      if (parsed.tag && parsed.ts && Date.now() - parsed.ts < 30 * 60 * 1000) {
        return parsed.tag;
      }
    }
  } catch {
    // Ignore storage read errors
  }

  const repo = channel === 'nightly' ? 'yt-dlp/yt-dlp-nightly-builds' : 'yt-dlp/yt-dlp';
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: {Accept: 'application/vnd.github+json'},
      signal: AbortSignal.timeout(3500),
    });
    if (res.ok) {
      const data = (await res.json()) as {tag_name?: string};
      if (typeof data.tag_name === 'string' && data.tag_name.trim()) {
        const tag = data.tag_name.trim();
        try {
          localStorage.setItem(cacheKey, JSON.stringify({tag, ts: Date.now()}));
        } catch {
          // Ignore
        }
        return tag;
      }
    }
  } catch {
    // Offline or rate-limited
  }
  return null;
}

export async function getLiveNetworkStatus(): Promise<MorphNetworkStatus> {
  if (isNativeApp()) {
    try {
      const nativeNet = await MorphEnginesNative.getNetworkStatus();
      if (nativeNet && typeof nativeNet.connected === 'boolean') {
        return nativeNet;
      }
    } catch {
      // Fall back to navigator API below
    }
  }

  if (typeof navigator !== 'undefined') {
    const online = navigator.onLine !== false;
    const navConn = (
      navigator as Navigator & {
        connection?: {type?: string; effectiveType?: string; saveData?: boolean};
      }
    ).connection;
    const rawType = String(navConn?.type || '').toLowerCase();
    const effective = String(navConn?.effectiveType || '').toLowerCase();
    let connectionType: NetworkConnectionKind = 'unknown';
    if (!online) {
      connectionType = 'none';
    } else if (rawType === 'wifi') {
      connectionType = 'wifi';
    } else if (rawType === 'ethernet') {
      connectionType = 'ethernet';
    } else if (rawType === 'cellular' || rawType === 'wimax') {
      connectionType = 'cellular';
    } else if ((!rawType && ['slow-2g', '2g', '3g'].includes(effective)) || Boolean(navConn?.saveData)) {
      connectionType = 'cellular';
    }
    const metered = connectionType === 'cellular' || Boolean(navConn?.saveData);
    return {connected: online, connectionType, metered};
  }

  return {connected: true, connectionType: 'unknown', metered: false};
}

export class NetworkPolicyBlockedError extends Error {
  readonly isPolicyBlock = true;
  constructor(message: string) {
    super(message);
    this.name = 'NetworkPolicyBlockedError';
  }
}

export function checkNetworkPolicyAgainstStatus(
  net: MorphNetworkStatus,
  prefs: Prefs,
  expectedBytes: number | undefined,
  lang: Lang
): void {
  if (!net.connected || net.connectionType === 'none') {
    throw new NetworkPolicyBlockedError(
      lang === 'tr'
        ? 'İnternet bağlantısı yok. Bağlantını kontrol edip tekrar dene.'
        : 'No internet connection detected.'
    );
  }

  if (prefs.downloadWifiOnly) {
    // Block when clearly on cellular or metered network
    if (net.connectionType === 'cellular' || net.metered) {
      throw new NetworkPolicyBlockedError(
        lang === 'tr'
          ? '“Sadece Wi-Fi’da İndir” ayarı açık ve şu an mobil/tarifeli veri algılandı. Wi-Fi ağına bağlan veya Ayarlar’dan bu kısıtlamayı kapat.'
          : '“Wi-Fi Only Download” is enabled and mobile/metered data was detected. Connect to Wi-Fi or disable the toggle in Settings.'
      );
    }
  }

  const limitMb = typeof prefs.cellularLimitMb === 'number' ? prefs.cellularLimitMb : 150;
  if (
    limitMb > 0 &&
    (net.connectionType === 'cellular' || net.metered) &&
    expectedBytes &&
    expectedBytes > limitMb * 1024 * 1024
  ) {
    throw new NetworkPolicyBlockedError(
      lang === 'tr'
        ? `Mobil veri boyut sınırı (${limitMb} MB) aşıldı: İndirilecek dosya yaklaşık ${formatBytes(expectedBytes)}. Wi-Fi’a geç veya Ayarlar’dan mobil veri sınırını büyüt.`
        : `Mobile data size limit (${limitMb} MB) exceeded: Target file is ~${formatBytes(expectedBytes)}. Connect to Wi-Fi or raise the limit in Settings.`
    );
  }
}

export function getCachedEnginesStatusSync(prefs: Prefs): Record<DownloadEngineId, EngineCardInfo> {
  const native = isNativeApp();
  const stored = loadStoredEngineState();
  const ytdlpInstalled = Boolean(stored.ytdlpReady);
  const ytdlpVersion = stored.ytdlpVersion || '0.18.1';
  const newpipeReady = stored.newpipeReady !== false;
  const cobaltConfigured = Boolean((prefs.cobaltUrl || '').trim());
  return {
    builtin: {
      id: 'builtin',
      installed: true,
      canInstallOrUpdate: false,
      supportedOnCurrentPlatform: true,
      version: 'Morph Core',
      ready: true,
      needsUpdate: false,
    },
    newpipe: {
      id: 'newpipe',
      installed: native ? newpipeReady : false,
      canInstallOrUpdate: true,
      supportedOnCurrentPlatform: native,
      version: 'v0.27.1',
      ready: native ? newpipeReady : false,
      needsUpdate: native ? !newpipeReady : false,
    },
    ytdlp_native: {
      id: 'ytdlp_native',
      installed: native ? ytdlpInstalled : false,
      canInstallOrUpdate: true,
      supportedOnCurrentPlatform: native,
      version: ytdlpVersion,
      ready: native ? ytdlpInstalled : false,
      needsUpdate: false,
    },
    cobalt: {
      id: 'cobalt',
      installed: cobaltConfigured,
      canInstallOrUpdate: false,
      supportedOnCurrentPlatform: true,
      version: cobaltConfigured ? 'API v10/v7' : 'Sunucu Gerekli',
      ready: cobaltConfigured,
      needsUpdate: false,
    },
  };
}

export async function getAllEnginesStatus(prefs: Prefs): Promise<Record<DownloadEngineId, EngineCardInfo>> {
  const native = isNativeApp();
  const stored = loadStoredEngineState();
  let ytdlpInstalled = Boolean(stored.ytdlpReady);
  let ytdlpVersion = stored.ytdlpVersion || '0.18.1';
  let newpipeReady = stored.newpipeReady !== false;
  let newpipeVersion = 'v0.27.1';

  if (native) {
    try {
      const st = await MorphEnginesNative.getEnginesStatus();
      ytdlpInstalled = Boolean(st.ytdlpInstalled);
      if (st.ytdlpVersion) ytdlpVersion = st.ytdlpVersion;
      newpipeReady = Boolean(st.newpipeReady);
      if (st.newpipeVersion) newpipeVersion = st.newpipeVersion;
      saveStoredEngineState({ytdlpReady: ytdlpInstalled, ytdlpVersion, newpipeReady});
    } catch {
      // Keep cached state
    }
  }

  const cobaltConfigured = Boolean((prefs.cobaltUrl || '').trim());
  const ytdlpChannel: 'stable' | 'nightly' = prefs.ytDlpUpdateChannel === 'nightly' ? 'nightly' : 'stable';
  const latestYtDlp = native ? await getCachedLatestYtDlpTag(ytdlpChannel) : null;
  const ytdlpIsBundledOrStale =
    !ytdlpInstalled ||
    ytdlpVersion === '0.18.1' ||
    ytdlpVersion.startsWith('bundled') ||
    Boolean(latestYtDlp && ytdlpVersion !== latestYtDlp);

  return {
    builtin: {
      id: 'builtin',
      installed: true,
      canInstallOrUpdate: false,
      supportedOnCurrentPlatform: true,
      version: 'Morph Core',
      ready: true,
      needsUpdate: false,
    },
    newpipe: {
      id: 'newpipe',
      installed: native && newpipeReady,
      canInstallOrUpdate: true,
      supportedOnCurrentPlatform: native,
      version: newpipeVersion,
      ready: native && newpipeReady,
      needsUpdate: native && !newpipeReady,
    },
    ytdlp_native: {
      id: 'ytdlp_native',
      installed: native && ytdlpInstalled,
      canInstallOrUpdate: true,
      supportedOnCurrentPlatform: native,
      version: ytdlpVersion,
      ready: native && ytdlpInstalled,
      needsUpdate: native && ytdlpIsBundledOrStale,
      latestVersion: latestYtDlp ?? undefined,
    },
    cobalt: {
      id: 'cobalt',
      installed: cobaltConfigured,
      canInstallOrUpdate: false,
      supportedOnCurrentPlatform: true,
      version: cobaltConfigured ? 'API v10/v7' : 'Sunucu Gerekli',
      ready: cobaltConfigured,
      needsUpdate: false,
    },
  };
}

export async function installOrUpdateEngineModule(
  engineId: DownloadEngineId,
  prefs: Prefs,
  lang: Lang
): Promise<{ok: boolean; version: string; message: string}> {
  const net = await getLiveNetworkStatus();
  const diag = new DiagnosticSession({
    networkType: net.connectionType,
    metered: net.metered,
    wifiOnly: Boolean(prefs.downloadWifiOnly),
    cellularLimitMb: prefs.cellularLimitMb ?? 150,
    selectedEngine: engineId,
    mode: 'install',
    quality: prefs.preferredVideoQuality || '720p',
    autoFallback: prefs.autoFallbackEngine !== false,
    concurrentFragments: prefs.concurrentFragments ?? 4,
    rawUrl: `morph://engine-install/${engineId}`,
  });

  try {
    const prevStored = loadStoredEngineState();
    const native = isNativeApp();
    if (engineId === 'ytdlp_native') {
      diag.step('ytdlp_native', 'Python çalışma ortamı + yt-dlp sürüm kontrolü başlatıldı');
      if (!native) {
        const msg =
          lang === 'tr'
            ? 'yt-dlp yerel motoru yalnızca Android uygulamasında kurulabilir (Web/PWA desteklenmez).'
            : 'Native yt-dlp engine can only be installed in the Android app (unsupported on Web/PWA).';
        diag.step('ytdlp_native', 'Web/PWA ortamında yerel yt-dlp kurulumu desteklenmiyor');
        diag.finish('failed', {error: msg});
        return {ok: false, version: prevStored.ytdlpVersion || '—', message: msg};
      }
      // [Roadmap 2.13] Honor user-selected yt-dlp channel (stable vs nightly)
      const updateChannel: 'stable' | 'nightly' = prefs.ytDlpUpdateChannel === 'nightly' ? 'nightly' : 'stable';
      const res = await MorphEnginesNative.installOrUpdateYtDlp({channel: updateChannel});
      const ver = res.version || 'güncel';
      const statusUpper = String(res.status || '').toUpperCase();
      saveStoredEngineState({ytdlpReady: true, ytdlpVersion: ver});
      try {
        localStorage.setItem(`${YTDLP_LATEST_CACHE_KEY}_${updateChannel}`, JSON.stringify({tag: ver, ts: Date.now()}));
      } catch {
        // Ignore storage write error
      }
      diag.setEffectiveEngine('ytdlp_native', ver);
      diag.step('ytdlp_native', `Durum: ${statusUpper}, sürüm: ${ver}`);
      diag.finish('success');

      let msg: string;
      if (!prevStored.ytdlpReady) {
        msg =
          lang === 'tr'
            ? `yt-dlp yerel motoru kuruldu ve etkinleştirildi (${ver}).`
            : `Native yt-dlp engine installed and ready (${ver}).`;
      } else if (statusUpper.includes('ALREADY_UP_TO_DATE')) {
        msg =
          lang === 'tr'
            ? `yt-dlp motoru zaten en güncel sürümde (${ver}).`
            : `Native yt-dlp engine is already up to date (${ver}).`;
      } else if (statusUpper === 'DONE') {
        msg =
          lang === 'tr'
            ? `yt-dlp motoru en yeni sürüme güncellendi (${ver}).`
            : `Native yt-dlp engine updated to latest version (${ver}).`;
      } else {
        msg =
          lang === 'tr'
            ? `yt-dlp motoru doğrulandı ve güncel (${ver}).`
            : `Native yt-dlp engine verified and ready (${ver}).`;
      }
      return {ok: true, version: ver, message: msg};
    }

    if (engineId === 'newpipe') {
      const wasReady = prevStored.newpipeReady === true;
      diag.step('newpipe', 'NewPipe Extractor Java/Rhino servisi doğrulanıyor');
      let ver = 'v0.27.1';
      let ready = true;
      if (native) {
        const res = await MorphEnginesNative.initNewPipe();
        ver = res.version || 'v0.27.1';
        ready = res.ready;
      }
      saveStoredEngineState({newpipeReady: ready});
      diag.setEffectiveEngine('newpipe', ver);
      diag.step('newpipe', `NewPipe hazır (${ver})`);
      diag.finish('success');
      const msg = wasReady
        ? lang === 'tr'
          ? `NewPipe Extractor (${ver}) zaten kurulu ve aktif.`
          : `NewPipe Extractor (${ver}) is already installed and active.`
        : lang === 'tr'
          ? `NewPipe Extractor etkinleştirildi (${ver}).`
          : `NewPipe Extractor initialized (${ver}).`;
      return {ok: true, version: ver, message: msg};
    }

    diag.finish('success');
    return {
      ok: true,
      version: 'Morph Core',
      message: lang === 'tr' ? 'Motor kullanıma hazır.' : 'Engine is ready.',
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    diag.step(engineId, `Kurulum/güncelleme hatası: ${errMsg}`);
    diag.finish('failed', {error: errMsg});
    throw new Error(
      lang === 'tr'
        ? `Motor hazırlanamadı (${errMsg}). Tanılama raporunu kopyalayıp paylaşabilirsin.`
        : `Could not prepare engine (${errMsg}).`
    );
  }
}

export async function resolveViaCobaltEngine(
  targetMediaUrl: string,
  mode: string,
  quality: VideoQualityPref | string,
  cobaltBaseUrl: string,
  cobaltApiKey?: string,
  signal?: AbortSignal
): Promise<ResolvedMediaTarget> {
  const rawBase = cobaltBaseUrl.trim();
  if (!rawBase) {
    throw new Error(
      'Cobalt kullanmak için bir Cobalt sunucu adresi girmeniz gerekir. Ayarlar > İndirme Motorları bölümünden sunucu adresi girin.'
    );
  }
  const normalizedBase = (/^https?:\/\//i.test(rawBase) ? rawBase : `https://${rawBase}`).replace(/\/+$/, '');
  const vQuality =
    quality === 'best'
      ? 'max'
      : quality.match(/(\d{3,4})p/i)?.[1] || quality.replace(/\D+/g, '') || '720';

  const v10Payload = {
    url: targetMediaUrl,
    downloadMode: mode === 'audio' ? 'audio' : 'auto',
    videoQuality: vQuality,
    audioFormat: 'mp3',
    filenameStyle: 'basic',
  };

  const v7Payload = {
    url: targetMediaUrl,
    vQuality,
    isAudioOnly: mode === 'audio',
    aFormat: 'mp3',
  };

  const parseCobaltJson = (rawText: string): ResolvedMediaTarget | null => {
    const j = JSON.parse(rawText);
    if (j?.status === 'error') {
      const code = j?.error?.code || j?.text || 'cobalt_error';
      throw new Error(`Cobalt yanıt hatası: ${code}`);
    }
    const directUrl = j?.url || (Array.isArray(j?.picker) ? j.picker[0]?.url : null);
    if (typeof directUrl === 'string' && /^https?:\/\//i.test(directUrl)) {
      const suggested = j?.filename
        ? sanitizeSuggestedBase(String(j.filename).replace(/\.[^.]+$/, '')) +
          (String(j.filename).match(/\.[^.]+$/)?.[0] || '.mp4')
        : undefined;
      return {
        url: directUrl,
        suggestedName: suggested,
      };
    }
    return null;
  };

  if (isNativeApp()) {
    const authHeaders: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'User-Agent': BROWSER_USER_AGENT,
    };
    if (cobaltApiKey?.trim()) {
      authHeaders.Authorization = cobaltApiKey.trim().startsWith('Api-Key ')
        ? cobaltApiKey.trim()
        : `Api-Key ${cobaltApiKey.trim()}`;
    }

    // Try Cobalt v10 (POST /) then Cobalt v7 (POST /api/json)
    const v10Res = await CapacitorHttp.post({
      url: `${normalizedBase}/`,
      data: v10Payload,
      headers: authHeaders,
      connectTimeout: 15_000,
      readTimeout: 25_000,
      responseType: 'text',
    });
    const v10Text = typeof v10Res.data === 'string' ? v10Res.data : JSON.stringify(v10Res.data ?? {});
    if (v10Res.status >= 200 && v10Res.status < 300) {
      const parsed = parseCobaltJson(v10Text);
      if (parsed) return parsed;
    }

    const v7Res = await CapacitorHttp.post({
      url: `${normalizedBase}/api/json`,
      data: v7Payload,
      headers: authHeaders,
      connectTimeout: 15_000,
      readTimeout: 25_000,
      responseType: 'text',
    });
    const v7Text = typeof v7Res.data === 'string' ? v7Res.data : JSON.stringify(v7Res.data ?? {});
    if (v7Res.status >= 200 && v7Res.status < 300) {
      const parsed = parseCobaltJson(v7Text);
      if (parsed) return parsed;
    }
    if (v10Res.status === 429 || v7Res.status === 429) {
      throw new Error('Cobalt sunucusu çok fazla istek döndürdü (HTTP 429). Kısa süre sonra tekrar dene.');
    }
    throw new Error(`Cobalt sunucusu geçerli akış döndürmedi (HTTP ${v10Res.status}/${v7Res.status}).`);
  }

  // Web mode: route via server-side /api/cobalt-proxy so custom Cobalt instances never fail CORS
  const proxyRes = await fetch('/api/cobalt-proxy', {
    method: 'POST',
    headers: getOwnApiHeaders({'Content-Type': 'application/json'}),
    body: JSON.stringify({
      cobaltUrl: normalizedBase,
      apiKey: cobaltApiKey?.trim() || '',
      v10Payload,
      v7Payload,
    }),
    signal,
  });
  const proxyCt = (proxyRes.headers.get('content-type') || '').toLowerCase();
  const text = await proxyRes.text();
  if (proxyCt.includes('text/html') || (!proxyRes.ok && text.trimStart().toLowerCase().startsWith('<'))) {
    throw new Error(
      'Bu statik PWA ortamında /api/cobalt-proxy sunucusu yok. Node sunucusu ile çalıştırın veya Android APK kullanın.'
    );
  }
  if (!proxyRes.ok) {
    let detail = `Cobalt HTTP ${proxyRes.status}`;
    if (proxyRes.status === 429) {
      const ra = proxyRes.headers.get('retry-after');
      detail = ra
        ? `Cobalt hız sınırı (HTTP 429 · ${ra} sn sonra tekrar dene).`
        : 'Cobalt sunucusu hız sınırı döndürdü (HTTP 429).';
    }
    try {
      const errObj = JSON.parse(text);
      if (errObj?.detail) detail = errObj.detail;
    } catch {
      // Keep default detail
    }
    throw new Error(detail);
  }
  const parsed = parseCobaltJson(text);
  if (!parsed) {
    throw new Error('Cobalt yanıtında indirilebilir medya bağlantısı bulunamadı.');
  }
  return parsed;
}

export async function runEngineSelfTest(
  engineId: DownloadEngineId,
  prefs: Prefs,
  lang: Lang
): Promise<{ok: boolean; tone: 'success' | 'warning' | 'error'; reportCode: string; summary: string}> {
  const net = await getLiveNetworkStatus();
  const sampleUrl = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ'; // Blender Foundation Big Buck Bunny Official
  const diag = new DiagnosticSession({
    networkType: net.connectionType,
    metered: net.metered,
    wifiOnly: Boolean(prefs.downloadWifiOnly),
    cellularLimitMb: prefs.cellularLimitMb ?? 150,
    selectedEngine: engineId,
    mode: 'self-test',
    quality: prefs.preferredVideoQuality || '720p',
    autoFallback: false,
    concurrentFragments: prefs.concurrentFragments ?? 4,
    rawUrl: sampleUrl,
  });

  diag.step(engineId, `Canlı motor tanı testi başlatıldı (ağ: ${net.connectionType})`);

  try {
    if (engineId === 'builtin') {
      if (isNativeApp()) {
        const res = await CapacitorHttp.get({
          url: 'https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg',
          responseType: 'text',
          connectTimeout: 10_000,
          readTimeout: 10_000,
        });
        diag.step('builtin', `YouTube CDN erişim kontrolü HTTP ${res.status}`);
        if (res.status < 200 || res.status >= 400) throw new Error(`HTTP ${res.status}`);
      } else {
        const ping = await fetch('/api/ping').catch(() => null);
        if (ping && ping.ok && (ping.headers.get('content-type') || '').includes('application/json')) {
          diag.step('builtin', `/api/ping yanıtı HTTP ${ping.status}`);
        } else {
          await fetch('https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg', {mode: 'no-cors'});
          diag.step('builtin', 'Web/PWA ağ ve YouTube CDN erişimi doğrulandı');
        }
      }
      const rep = diag.finish('success');
      return {
        ok: true,
        tone: 'success',
        reportCode: rep.id,
        summary:
          lang === 'tr'
            ? `Morph Motoru sağlıklı · ${rep.elapsedMs} ms`
            : `Morph Built-in healthy · ${rep.elapsedMs} ms`,
      };
    }

    if (engineId === 'cobalt') {
      if (!(prefs.cobaltUrl || '').trim()) {
        const msg =
          lang === 'tr'
            ? 'Cobalt sunucu URL’si girilmedi'
            : 'Cobalt server URL not set';
        diag.step('cobalt', msg);
        const rep = diag.finish('blocked', {error: msg});
        return {
          ok: false,
          tone: 'warning',
          reportCode: rep.id,
          summary: msg,
        };
      }
      const target = await resolveViaCobaltEngine(
        sampleUrl,
        'video',
        prefs.preferredVideoQuality || '720p',
        prefs.cobaltUrl || '',
        prefs.cobaltApiKey
      );
      diag.step('cobalt', `Akış çözümlendi: ${target.suggestedName || 'ok'}`);
      const rep = diag.finish('success');
      return {
        ok: true,
        tone: 'success',
        reportCode: rep.id,
        summary:
          lang === 'tr'
            ? `Cobalt API sağlıklı · ${rep.elapsedMs} ms`
            : `Cobalt API verified · ${rep.elapsedMs} ms`,
      };
    }

    if (!isNativeApp()) {
      const engLabel = engineId === 'ytdlp_native' ? 'yt-dlp' : 'NewPipe';
      const msg =
        lang === 'tr'
          ? `${engLabel} yalnızca Android APK’da çalışır`
          : `${engLabel} requires Android APK`;
      diag.step(engineId, msg);
      const rep = diag.finish('blocked', {error: msg});
      return {ok: false, tone: 'warning', reportCode: rep.id, summary: msg};
    }

    if (engineId === 'newpipe') {
      const st = await MorphEnginesNative.getEnginesStatus().catch(() => null);
      if (st && st.newpipeReady === false) {
        const msg =
          lang === 'tr'
            ? 'NewPipe henüz kurulu değil'
            : 'NewPipe not installed yet';
        diag.step('newpipe', msg);
        const rep = diag.finish('blocked', {error: msg});
        return {ok: false, tone: 'warning', reportCode: rep.id, summary: msg};
      }
      const initRes = await MorphEnginesNative.initNewPipe();
      diag.setEffectiveEngine('newpipe', initRes.version);
      const extracted = await MorphEnginesNative.extractWithNewPipe({
        url: sampleUrl,
        mode: 'video',
        quality: prefs.preferredVideoQuality || '720p',
      });
      const muxTag = extracted.adaptiveMuxRequired ? 'DASH' : 'MP4';
      const resTag = extracted.resolution ? `${extracted.resolution} ` : '';
      diag.step('newpipe', `Çözümlendi: ${extracted.title} (${resTag}${muxTag})`);
      const rep = diag.finish('success');
      return {
        ok: true,
        tone: 'success',
        reportCode: rep.id,
        summary:
          lang === 'tr'
            ? `NewPipe hazır (${resTag}${muxTag}) · ${rep.elapsedMs} ms`
            : `NewPipe ready (${resTag}${muxTag}) · ${rep.elapsedMs} ms`,
      };
    }

    // ytdlp_native
    const st = await MorphEnginesNative.getEnginesStatus();
    if (!st.ytdlpInstalled) {
      const msg =
        lang === 'tr'
          ? 'yt-dlp henüz kurulu değil'
          : 'yt-dlp not installed yet';
      diag.step('ytdlp_native', msg);
      const rep = diag.finish('blocked', {error: msg});
      return {ok: false, tone: 'warning', reportCode: rep.id, summary: msg};
    }
    diag.setEffectiveEngine('ytdlp_native', st.ytdlpVersion);
    diag.step('ytdlp_native', 'Python ve yt-dlp ikilisi doğrulandı');
    const rep = diag.finish('success');
    return {
      ok: true,
      tone: 'success',
      reportCode: rep.id,
      summary:
        lang === 'tr'
          ? `yt-dlp hazır (${rep.engineVersion || 'ok'}) · ${rep.elapsedMs} ms`
          : `yt-dlp ready (${rep.engineVersion || 'ok'}) · ${rep.elapsedMs} ms`,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    diag.step(engineId, `Test hatası: ${errMsg}`);
    const rep = diag.finish('failed', {error: errMsg});
    const isNotInstalled = /kurulu değil|not installed|missing|yapılandırılmadı|not configured/i.test(errMsg);
    return {
      ok: false,
      tone: isNotInstalled ? 'warning' : 'error',
      reportCode: rep.id,
      summary:
        lang === 'tr'
          ? `Test başarısız · ${errMsg}`
          : `Test failed · ${errMsg}`,
    };
  }
}
