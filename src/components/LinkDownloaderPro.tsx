import React, {useEffect, useMemo, useRef, useState} from 'react';
import {LongPressTruncatedText} from './LongPressFullName';
import {MorphTabBar} from './MorphTabBar';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clapperboard,
  Clipboard,
  Cloud,
  Copy,
  Download,
  Eye,
  FileText,
  Film,
  FolderDown,
  FolderOpen,
  Globe,
  History,
  Image as ImageIcon,
  KeyRound,
  Link2,
  ListVideo,
  Loader2,
  Music,
  Pause,
  Play,
  Plus,
  Radar,
  Radio,
  RefreshCw,
  Scissors,
  Settings,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Square,
  Subtitles,
  Trash2,
  Volume2,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import {Lang, t} from '../data/i18n';
import {DownloadEngineId, Prefs, formatBytes} from '../data/models';

const LazyDownloaderExtrasDrawer = React.lazy(() =>
  import('./DownloaderExtrasDrawer').then((m) => ({default: m.DownloaderExtrasDrawer}))
);
import {
  DownloadHistoryEntry,
  DownloadQueueItem,
  LinkMediaMeta,
  SmartContentKind,
  SmartPlatformId,
  SniffedMediaItem,
  SponsorBlockSegment,
  VideoQualityChoice,
  analyzeSmartLink,
  buildVideoQualityChoices,
  clearDownloadHistory,
  cleanMediaPageTitle,
  detectPlatformFromUrl,
  DL_HISTORY_UPDATED_EVENT,
  estimateSizeByQuality,
  extractAllUrlsFromPastedText,
  fetchLinkMediaMeta,
  fetchSponsorBlockSegments,
  isGenericMediaLabel,
  loadDownloadHistory,
  loadSavedCookieProfile,
  probeSniffedStreamInfo,
  recommendDownloadEngine,
  resolveBestFitVideoQuality,
  resolveSniffedMediaTitle,
  saveCookieProfile,
  saveDownloadHistoryEntry,
  saveDownloadQueue,
  sniffMediaStreams,
  validateLinkInput,
} from '../engine/linkMetadata';
import {
  CarouselMediaItem,
  expandPlaylistLinks,
  extractCarouselMediaItems,
} from '../engine/linkDownloader';
import {
  BlobChecksumVerificationResult,
  detectHashAlgorithm,
  verifyBlobOrFileChecksum,
} from '../engine/downloadIntegrity';
import {MorphEnginesNative, PartialDownloadEntry} from '../engine/morphEnginesBridge';
import {isNativeApp} from '../engine/nativeBridge';
import {WebIdmBrowserModal} from './WebIdmBrowserModal';
import {resolveAutoCategoryForFile} from '../engine/workspaceProStore';
import {
  getDownloadQueueSnapshot,
  setQueueConcurrencyPref,
  setQueueItems,
  startPersistentQueue,
  subscribeDownloadQueue,
} from '../engine/downloadQueueStore';
import {DownloadQueueBanner, DownloadQueuePanel} from './DownloadQueuePanel';
import {expandUrlPattern} from '../engine/urlBatchGenerator';
import {loadCookieVaultRaw, saveCookieVaultRaw} from '../engine/cookieVault';
import {setPendingDownloadRuntimeHints} from '../engine/linkDownloader';

export interface LinkDownloadFailureState {
  url: string;
  format: 'video' | 'audio' | 'thumbnail' | 'file';
  quality: string;
  message: string;
  triedEngines: DownloadEngineId[];
  triedLabels: string[];
  isInstagram: boolean;
  isSocial: boolean;
  referer?: string;
  frameUrl?: string;
  origin?: string;
  cookie?: string;
  userAgent?: string;
  audioUrl?: string;
  pairedAudioUrl?: string;
  isHls?: boolean;
  fromSniffer?: boolean;
}

export interface LinkDownloaderProProps {
  lang: Lang;
  prefs?: Prefs;
  initialUrl?: string;
  linkError?: LinkDownloadFailureState | null;
  onClearLinkError?: () => void;
  onChangePrefs?: (updater: (prev: Prefs) => Prefs) => void;
  onOpenSettings?: () => void;
  onOpenDownloads?: () => void;
  onBack: () => void;
  onRun: (url: string, options: Record<string, string>) => void | Promise<void>;
  onCancelQueue?: () => void;
}

type DownloaderTab = 'single' | 'queue' | 'sniffer';

const AUDIO_QUALITIES = [
  {id: 'mp3_320', label: 'MP3 · 320 kbps', shortLabel: 'MP3 320k', codec: 'En Yüksek'},
  {id: 'm4a_256', label: 'M4A · 256 kbps', shortLabel: 'M4A 256k', codec: 'AAC'},
  {id: 'opus_160', label: 'Opus · 160 kbps', shortLabel: 'Opus 160k', codec: 'Verimli'},
  {id: 'mp3_192', label: 'MP3 · 192 kbps', shortLabel: 'MP3 192k', codec: 'Standart'},
];

const SB_CATEGORIES = [
  {id: 'sponsor', labelTr: 'Sponsor', labelEn: 'Sponsor'},
  {id: 'intro', labelTr: 'Giriş (Intro)', labelEn: 'Intro'},
  {id: 'outro', labelTr: 'Çıkış (Outro)', labelEn: 'Outro'},
  {id: 'interaction', labelTr: 'Abone/Beğen', labelEn: 'Interaction'},
  {id: 'selfpromo', labelTr: 'Öz Tanıtım', labelEn: 'Self-Promo'},
];

const SUPPORTED_PREVIEW_PLATFORMS: Array<{id: SmartPlatformId; label: string}> = [
  {id: 'youtube', label: 'YouTube'},
  {id: 'instagram', label: 'Instagram'},
  {id: 'tiktok', label: 'TikTok'},
  {id: 'twitter', label: 'X'},
  {id: 'spotify', label: 'Spotify'},
  {id: 'soundcloud', label: 'SoundCloud'},
  {id: 'reddit', label: 'Reddit'},
];

function fmtSec(s: number): string {
  const sec = Math.max(0, Math.floor(s));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const r = sec % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function fmtTrimField(s: number, forceHours = false): string {
  const sec = Math.max(0, Math.floor(s));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const r = sec % 60;
  if (h > 0 || forceHours) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function parseTrimTimeToSec(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Support shorthand separators like "1.30", "1,30", "1 30", "1.05.30" in addition to "1:30"
  let clean = trimmed.replace(/\s+/g, ':');
  if (!clean.includes(':')) {
    if (/^\d{1,2}[.,]\d{1,2}[.,]\d{2}$/.test(clean)) {
      clean = clean.replace(/[.,]/g, ':');
    } else if (/^\d{1,2}[.,]\d{2}$/.test(clean)) {
      const [a, b] = clean.split(/[.,]/).map(Number);
      if (Number.isFinite(a) && Number.isFinite(b) && b < 60) {
        return a * 60 + b;
      }
    }
  }
  clean = clean.replace(/,/g, '.');
  if (!clean.includes(':')) {
    // Pure integer digits:
    // 1-2 digits -> seconds (e.g. "12" -> 00:12, "90" -> 01:30)
    // 3-4 digits -> MMSS when last 2 digits < 60 (e.g. "130" -> 01:30, "1012" -> 10:12), else total seconds
    // 5-6 digits -> HHMMSS when mm < 60 and ss < 60 (e.g. "10530" -> 01:05:30), else total seconds
    if (/^\d+$/.test(clean)) {
      if (clean.length >= 5 && clean.length <= 6) {
        const ss = Number(clean.slice(-2));
        const mm = Number(clean.slice(-4, -2));
        const hh = Number(clean.slice(0, -4));
        if (mm < 60 && ss < 60) return hh * 3600 + mm * 60 + ss;
      } else if (clean.length >= 3 && clean.length <= 4) {
        const ss = Number(clean.slice(-2));
        const mm = Number(clean.slice(0, -2));
        if (ss < 60) return mm * 60 + ss;
      }
      const n = Number(clean);
      return Number.isFinite(n) && n >= 0 ? n : null;
    }
    if (!/^\d+(?:\.\d{1,3})?$/.test(clean)) return null;
    const n = Number(clean);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
  const parts = clean.split(':').filter((p) => p.length > 0);
  if (parts.length !== 2 && parts.length !== 3) return null;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) {
    return nums[0] * 60 + nums[1];
  }
  return nums[0] * 3600 + nums[1] * 60 + nums[2];
}

function formatTrimOptionSec(sec: number): string {
  const safe = Math.max(0, sec);
  const frac = safe - Math.floor(safe);
  const base = fmtSec(safe);
  if (frac >= 0.05) {
    return `${base}.${String(Math.round(frac * 1000)).padStart(3, '0').replace(/0+$/, '')}`;
  }
  return base;
}

function normalizeUrlForDuplicateCheck(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    parsed.hash = '';
    const protocol = parsed.protocol.toLowerCase();
    const host = parsed.host.toLowerCase();
    let pathname = parsed.pathname;
    if (pathname.length > 1 && pathname.endsWith('/')) {
      pathname = pathname.replace(/\/+$/, '');
    } else if (pathname === '/') {
      pathname = '';
    }
    return `${protocol}//${host}${pathname}${parsed.search}`;
  } catch {
    return trimmed
      .replace(/#.*$/, '')
      .replace(/\/+$/, '')
      .toLowerCase();
  }
}

function formatShortHistoryDate(ts: number, isTr: boolean): string {
  if (!Number.isFinite(ts) || ts <= 0) return '';
  try {
    return new Date(ts).toLocaleDateString(isTr ? 'tr-TR' : 'en-US', {
      day: '2-digit',
      month: 'short',
    });
  } catch {
    return '';
  }
}

function formatEngineDisplayName(id: DownloadEngineId): string {
  return id === 'builtin'
    ? 'Morph'
    : id === 'newpipe'
      ? 'NewPipe'
      : id === 'ytdlp_native'
        ? 'yt-dlp'
        : 'Cobalt';
}

const SmartPlatformIcon: React.FC<{platformId: SmartPlatformId; className?: string}> = ({
  platformId,
  className = 'h-5 w-5',
}) => {
  switch (platformId) {
    case 'youtube':
    case 'youtube_music':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <rect x="2.5" y="5" width="19" height="14" rx="4.2" stroke="currentColor" strokeWidth="1.9" />
          <path d="M10 9.2L15.4 12L10 14.8V9.2Z" fill="currentColor" />
        </svg>
      );
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <rect x="3.2" y="3.2" width="17.6" height="17.6" rx="5.2" stroke="currentColor" strokeWidth="1.9" />
          <circle cx="12" cy="12" r="4.1" stroke="currentColor" strokeWidth="1.9" />
          <circle cx="17.2" cy="6.9" r="1.2" fill="currentColor" />
        </svg>
      );
    case 'tiktok':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M14.5 4.2v10.1a3.7 3.7 0 1 1-2.6-3.54"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M14.5 5.2c1.1 2.2 2.9 3.4 5 3.6"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'twitter':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M4.5 4.5l15 15M19.5 4.5l-15 15"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'spotify':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
          <path d="M7.8 9.6c2.9-.8 6.1-.5 8.5.9" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          <path d="M8.5 12.6c2.3-.6 4.9-.4 6.9.7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M9.3 15.4c1.8-.4 3.7-.2 5.2.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'soundcloud':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M6.5 16.5h11a3 3 0 0 0 .4-5.97A4.6 4.6 0 0 0 9 9.7"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          <path d="M4 13v3.5M6.5 11.5v5M9 10v6.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'reddit':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="13.5" r="6.2" stroke="currentColor" strokeWidth="1.8" />
          <path d="M12 7.3L13.8 4l3 .8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          <circle cx="9.8" cy="13" r="1" fill="currentColor" />
          <circle cx="14.2" cy="13" r="1" fill="currentColor" />
          <path d="M9.8 16c1.2.8 3.2.8 4.4 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'pinterest':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
          <path
            d="M10.2 17.8l1.6-6.2m-1.8 2.2c.8.8 2.4.9 3.6-.1 1.3-1 1.4-3.1.2-4.2-1.3-1.2-3.7-1.1-4.8.4-.7 1-.7 2.2-.2 3"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'facebook':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
          <path d="M13.2 20.8v-7.6h2.4l.4-2.8h-2.8V8.8c0-.8.3-1.4 1.4-1.4H16V5h-2.2c-2.2 0-3.4 1.3-3.4 3.5v1.9H8.2v2.8h2.2v7.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'twitch':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path d="M5 4h14v10.5L15.5 18H12l-3 2.5V18H5V4Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M11 8.5v4M15 8.5v4" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        </svg>
      );
    case 'vimeo':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M4.5 9.2c1.2-1 2.4-1.9 3.2-1.7.8.2 1.2 1.6 1.7 3.8.5 2.1 1 3.7 1.7 3.7.7 0 2.5-2.1 3.5-4 .5-1 .1-1.9-.9-1.7 1-2.5 3.4-3.7 5-2.7 1.2.8.8 3.6-1.3 6.7-2.2 3.3-4.6 5.5-6.4 5.5-1.4 0-2.4-1.7-3.4-5.3-.6-2.1-1-3.1-1.8-2.9l-1.3.7Z"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'cloud':
      return <Cloud className={className} />;
    case 'direct_video':
      return <Film className={className} />;
    case 'direct_audio':
      return <Music className={className} />;
    case 'direct_image':
      return <ImageIcon className={className} />;
    case 'direct_file':
      return <FileText className={className} />;
    default:
      return <Globe className={className} />;
  }
};

function renderContentKindIcon(kind: SmartContentKind, className = 'h-3.5 w-3.5') {
  switch (kind) {
    case 'short':
    case 'story':
      return <Smartphone className={className} />;
    case 'audio':
      return <Music className={className} />;
    case 'image':
      return <ImageIcon className={className} />;
    case 'live':
      return <Radio className={className} />;
    case 'playlist':
      return <ListVideo className={className} />;
    case 'file':
      return <FileText className={className} />;
    case 'video':
    case 'post':
    default:
      return <Clapperboard className={className} />;
  }
}

function sortSniffedStreams(list: SniffedMediaItem[]): SniffedMediaItem[] {
  const coveredUrls = new Set<string>();
  for (const s of list) {
    if (s.isMasterHls || (s.variants && s.variants.length > 0)) {
      if (s.audioUrl) coveredUrls.add(s.audioUrl);
      for (const v of s.variants ?? []) {
        if (v.url) coveredUrls.add(v.url);
        if (v.audioUrl) coveredUrls.add(v.audioUrl);
      }
    }
  }
  const deduped = list.filter((s) => !coveredUrls.has(s.url));
  const rank = (s: SniffedMediaItem): number => {
    if (s.isMasterHls || (s.variants && s.variants.length > 0)) return 0;
    if (s.isHls || s.ext === 'M3U8' || s.kind === 'stream') return 1;
    if (s.kind === 'video') return 2;
    if (s.kind === 'file') return 3;
    if (s.kind === 'audio') return 4;
    return 5;
  };
  return [...deduped].sort((a, b) => {
    const diff = rank(a) - rank(b);
    if (diff !== 0) return diff;
    return (b.sizeBytes || 0) - (a.sizeBytes || 0);
  });
}

export const LinkDownloaderPro: React.FC<LinkDownloaderProProps> = ({
  lang,
  prefs,
  initialUrl = '',
  linkError = null,
  onClearLinkError,
  onChangePrefs,
  onOpenSettings,
  onOpenDownloads,
  onBack,
  onRun,
  onCancelQueue,
}) => {
  const isTr = lang === 'tr';
  const simpleMode = Boolean(prefs?.simpleMode);
  const smartDetectEnabled = prefs?.expDlSmartDetect !== false;
  const qualitySheetEnabled = prefs?.expDlQualitySheet !== false;
  const errorAdvisorEnabled = prefs?.expDlErrorAdvisor !== false;
  const isProDownloader = Boolean(prefs?.expProDownloader) && !simpleMode;

  const showQueueTab = !simpleMode && (prefs?.expDlShowQueueTab ?? isProDownloader);
  const showSnifferTab = !simpleMode && (prefs?.expDlShowSnifferTab ?? isProDownloader);
  const showStudioHandoff = !simpleMode && (prefs?.expDlShowStudioHandoff ?? isProDownloader);
  const showEngineBar = !simpleMode && (prefs?.expDlShowEngineBar ?? isProDownloader);
  const showSpeedAndFolder = !simpleMode && (prefs?.expDlShowSpeedAndFolder ?? isProDownloader);
  const showTrimTool = !simpleMode && (prefs?.expDlShowTrimTool ?? isProDownloader);
  const showSponsorBlock = !simpleMode && (prefs?.expDlShowSponsorBlock ?? isProDownloader);
  const showSubtitlesAndCookie = !simpleMode && (prefs?.expDlShowSubtitlesAndCookie ?? isProDownloader);
  const showSupportedIcons = prefs?.expDlShowSupportedIcons !== false;
  const showHistoryBtn = prefs?.expDlShowHistoryBtn !== false;
  const anyCustomProActive =
    showQueueTab ||
    showSnifferTab ||
    showStudioHandoff ||
    showEngineBar ||
    showSpeedAndFolder ||
    showTrimTool ||
    showSponsorBlock ||
    showSubtitlesAndCookie;

  const [advisorSnifferActive, setAdvisorSnifferActive] = useState(false);
  const [activeTab, setActiveTab] = useState<DownloaderTab>('single');
  const [qualitySheetOpen, setQualitySheetOpen] = useState(false);
  const [showExtrasDrawer, setShowExtrasDrawer] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);

  useEffect(() => {
    if (activeTab === 'queue' && !showQueueTab) {
      setActiveTab('single');
    } else if (activeTab === 'sniffer' && !showSnifferTab && !advisorSnifferActive) {
      setActiveTab('single');
    }
  }, [activeTab, showQueueTab, showSnifferTab, advisorSnifferActive]);

  useEffect(() => {
    if (!qualitySheetOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setQualitySheetOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [qualitySheetOpen]);

  // Single Download State
  const [url, setUrl] = useState(initialUrl);
  const [format, setFormat] = useState<'video' | 'audio' | 'thumbnail' | 'file'>('video');
  const [quality, setQuality] = useState<string>(() => {
    try {
      const remembered = window.sessionStorage.getItem('morph_dl_last_quality_v1');
      if (remembered && remembered.trim()) return remembered.trim();
    } catch {
      // ignore
    }
    return prefs?.proDlDefaultQuality
      ? prefs.proDlDefaultQuality
      : prefs?.preferredVideoQuality && prefs.preferredVideoQuality !== 'best'
        ? prefs.preferredVideoQuality
        : '1080p';
  });
  useEffect(() => {
    try {
      if (quality) window.sessionStorage.setItem('morph_dl_last_quality_v1', quality);
    } catch {
      // ignore
    }
  }, [quality]);
  const [meta, setMeta] = useState<LinkMediaMeta | null>(null);
  const [metaLoading, setMetaLoading] = useState(false);
  const [partialDownloads, setPartialDownloads] = useState<PartialDownloadEntry[]>([]);
  const [loadingPartials, setLoadingPartials] = useState(false);

  useEffect(() => {
    setThumbFailed(false);
  }, [meta?.thumbnailUrl]);

  const refreshPartialDownloads = async () => {
    if (!isNativeApp()) return;
    setLoadingPartials(true);
    try {
      const res = await MorphEnginesNative.listPartialDownloads();
      setPartialDownloads(Array.isArray(res?.items) ? res.items : []);
    } catch {
      setPartialDownloads([]);
    } finally {
      setLoadingPartials(false);
    }
  };

  useEffect(() => {
    if (isNativeApp()) {
      void refreshPartialDownloads();
    }
  }, [activeTab]);

  // Trim before download
  const [trimEnabled, setTrimEnabled] = useState(false);
  const [trimStart, setTrimStart] = useState('00:00');
  const [trimEnd, setTrimEnd] = useState('01:00');
  const trimUserEditedRef = useRef(false);

  // SponsorBlock
  const [sbEnabled, setSbEnabled] = useState<boolean>(() => Boolean(prefs?.proDlSponsorBlockDefault));
  const [sbCats, setSbCats] = useState<string[]>(() =>
    Array.isArray(prefs?.proDlSponsorBlockCats)
      ? prefs.proDlSponsorBlockCats
      : ['sponsor', 'intro', 'outro']
  );
  const [sbSegments, setSbSegments] = useState<SponsorBlockSegment[]>([]);

  // Pro Options (Subtitles, Chapters, ID3, Cookies, Post-Action)
  const [focusedProTool, setFocusedProTool] = useState<'trim' | 'sponsorblock' | 'meta'>('trim');
  const [showProOptions, setShowProOptions] = useState(false);
  const [embedSubtitles, setEmbedSubtitles] = useState<'off' | 'tr' | 'en' | 'auto'>(
    () => prefs?.proDlDefaultSubtitles ?? 'off'
  );
  const [embedChapters, setEmbedChapters] = useState<boolean>(() => prefs?.proDlEmbedMetadata !== false);
  const [embedMetadata, setEmbedMetadata] = useState<boolean>(() => prefs?.proDlEmbedMetadata !== false);
  const [cookieText, setCookieText] = useState(() => loadSavedCookieProfile());

  useEffect(() => {
    let alive = true;
    void loadCookieVaultRaw().then((val) => {
      if (alive) setCookieText(val);
    });
    return () => {
      alive = false;
    };
  }, [showExtrasDrawer]);

  // History
  const [history, setHistory] = useState<DownloadHistoryEntry[]>(() => loadDownloadHistory());
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    const syncHistory = () => setHistory(loadDownloadHistory());
    syncHistory();
    window.addEventListener(DL_HISTORY_UPDATED_EVENT, syncHistory);
    return () => window.removeEventListener(DL_HISTORY_UPDATED_EVENT, syncHistory);
  }, []);

  const recordHistoryEntry = (entry: {
    url: string;
    title?: string;
    platform?: string;
    format: 'video' | 'audio' | 'thumbnail' | 'file';
    quality: string;
    thumbnailUrl?: string;
  }) => {
    if (prefs?.proDlSaveHistory === false) return;
    const clean = entry.url.trim();
    if (!clean) return;
    const platformInfo = detectPlatformFromUrl(clean);
    const updated = saveDownloadHistoryEntry({
      url: clean,
      title:
        entry.title?.trim() ||
        clean.replace(/^https?:\/\/(www\.)?/, '').slice(0, 64),
      platform: entry.platform || platformInfo.platform,
      format: entry.format,
      quality: entry.quality,
      thumbnailUrl: entry.thumbnailUrl,
      status: 'downloading',
    });
    setHistory(updated);
  };

  const [pasteFeedback, setPasteFeedback] = useState<string | null>(null);
  const [playlistNotice, setPlaylistNotice] = useState<string | null>(null);
  const [playlistExpanding, setPlaylistExpanding] = useState(false);

  // D-01: Optional Download Checksum Verification (SHA-256 / MD5 / SHA-512)
  const [checksumOpen, setChecksumOpen] = useState(false);
  const [expectedHashInput, setExpectedHashInput] = useState('');
  const [checksumFileName, setChecksumFileName] = useState('');
  const [checksumBusy, setChecksumBusy] = useState(false);
  const [checksumResult, setChecksumResult] = useState<BlobChecksumVerificationResult | null>(null);
  const checksumFileInputRef = useRef<HTMLInputElement | null>(null);
  const checksumLastFileRef = useRef<File | null>(null);
  const detectedHashAlgo = useMemo(() => detectHashAlgorithm(expectedHashInput), [expectedHashInput]);

  // D-05: Multi-Image Gallery / Carousel Batch Picker + ZIP & Caption Export
  const [carouselItems, setCarouselItems] = useState<CarouselMediaItem[]>([]);
  const [carouselSelectedUrls, setCarouselSelectedUrls] = useState<Set<string>>(() => new Set());
  const [carouselScanning, setCarouselScanning] = useState(false);
  const [carouselZipping, setCarouselZipping] = useState(false);
  const [carouselNotice, setCarouselNotice] = useState<string | null>(null);
  const carouselAbortRef = useRef<AbortController | null>(null);
  const pasteFeedbackTimerRef = useRef<number | null>(null);
  const flashPasteFeedback = (msg: string) => {
    setPasteFeedback(msg);
    if (pasteFeedbackTimerRef.current !== null) {
      window.clearTimeout(pasteFeedbackTimerRef.current);
    }
    pasteFeedbackTimerRef.current = window.setTimeout(() => {
      setPasteFeedback(null);
      pasteFeedbackTimerRef.current = null;
    }, 2400);
  };

  // Queue State (DL-01: backed by persistent downloadQueueStore so background queue survives unmount)
  const [queueSnap, setQueueSnap] = useState(() => getDownloadQueueSnapshot());
  useEffect(() => subscribeDownloadQueue(() => setQueueSnap(getDownloadQueueSnapshot())), []);
  const queue = queueSnap.items;
  const queueRunning = queueSnap.running;
  const queuePaused = queueSnap.paused;
  const queueConcurrency = queueSnap.concurrency;
  const setQueue = (
    updater: DownloadQueueItem[] | ((prev: DownloadQueueItem[]) => DownloadQueueItem[])
  ) => {
    setQueueItems((prev) => (typeof updater === 'function' ? updater(prev) : updater));
  };
  const setQueueConcurrency = (n: 1 | 2 | 3) => {
    setQueueConcurrencyPref(n);
  };
  const [queuePasteText, setQueuePasteText] = useState('');
  const onCancelQueueRef = useRef(onCancelQueue);
  onCancelQueueRef.current = onCancelQueue;

  useEffect(() => {
    if (prefs?.proDlQueueConcurrency) {
      setQueueConcurrencyPref(prefs.proDlQueueConcurrency);
    }
  }, [prefs?.proDlQueueConcurrency]);

  // Sniffer State (optionally persisted when expSnifferKeepResults is enabled)
  const SNIFFER_CACHE_KEY = 'morph_sniffer_cache_v1';
  const [snifferInput, setSnifferInput] = useState(() => {
    if (!prefs?.expSnifferKeepResults) return '';
    try {
      const raw = window.sessionStorage.getItem(SNIFFER_CACHE_KEY);
      return raw ? JSON.parse(raw).input || '' : '';
    } catch {
      return '';
    }
  });
  const [snifferReferer, setSnifferReferer] = useState('');
  const [snifferUserAgent, setSnifferUserAgent] = useState('');
  const [showSnifferHeaders, setShowSnifferHeaders] = useState(false);
  const [showSnifferHelp, setShowSnifferHelp] = useState(false);
  const [snifferStatus, setSnifferStatus] = useState('');
  const [sniffing, setSniffing] = useState(false);
  const [quickSniffing, setQuickSniffing] = useState(false);
  const sniffAbortRef = useRef<AbortController | null>(null);
  const [sniffedItems, setSniffedItems] = useState<SniffedMediaItem[]>(() => {
    if (!prefs?.expSnifferKeepResults) return [];
    try {
      const raw = window.sessionStorage.getItem(SNIFFER_CACHE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return Array.isArray(parsed?.items) ? parsed.items : [];
    } catch {
      return [];
    }
  });
  const [snifferNote, setSnifferNote] = useState('');
  const [snifferFilter, setSnifferFilter] = useState<'all' | 'hls' | 'video' | 'audio' | 'file'>('all');
  const [selectedSniffUrls, setSelectedSniffUrls] = useState<Set<string>>(() => new Set());
  const [previewStreamUrl, setPreviewStreamUrl] = useState<string | null>(null);
  const [probingSizeUrls, setProbingSizeUrls] = useState<Record<string, boolean>>({});
  const [fullUrlModalItem, setFullUrlModalItem] = useState<SniffedMediaItem | null>(null);
  const [copiedFullUrl, setCopiedFullUrl] = useState(false);
  const [webIdmBrowserUrl, setWebIdmBrowserUrl] = useState<string | null>(null);
  const urlHoldTimerRef = useRef<number | null>(null);
  const probeAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      sniffAbortRef.current?.abort();
      probeAbortRef.current?.abort();
      carouselAbortRef.current?.abort();
      // [Roadmap DL-01] Keep active background queue running when leaving LinkDownloaderPro
    };
  }, []);

  useEffect(() => {
    if (!prefs?.expSnifferKeepResults) return;
    try {
      window.sessionStorage.setItem(
        SNIFFER_CACHE_KEY,
        JSON.stringify({input: snifferInput, items: sniffedItems})
      );
    } catch {
      // ignore storage errors
    }
  }, [prefs?.expSnifferKeepResults, snifferInput, sniffedItems]);

  useEffect(() => {
    if (initialUrl && initialUrl !== url) {
      setUrl(initialUrl);
      setActiveTab('single');
    }
  }, [initialUrl]);

  const qualityChoices = useMemo<VideoQualityChoice[]>(() => {
    if (format === 'audio') return AUDIO_QUALITIES;
    return buildVideoQualityChoices(meta?.videoFormats, url, lang);
  }, [format, meta?.videoFormats, url, lang]);

  useEffect(() => {
    if (format === 'audio' && !AUDIO_QUALITIES.some((q) => q.id === quality)) {
      setQuality(prefs?.proDlDefaultAudioQuality ?? 'mp3_320');
    } else if (format === 'video' && !qualityChoices.some((q) => q.id === quality)) {
      const nextQuality = resolveBestFitVideoQuality(
        qualityChoices,
        quality,
        prefs?.proDlDefaultQuality ?? 'best'
      );
      if (nextQuality !== quality) {
        setQuality(nextQuality);
      }
    }
  }, [format, quality, qualityChoices, prefs?.proDlDefaultAudioQuality, prefs?.proDlDefaultQuality]);

  // Live Metadata + SponsorBlock preview debounce
  // Y2: Always clear stale meta/direct-file detection synchronously whenever URL changes
  useEffect(() => {
    setMeta(null);
    setSbSegments([]);
    carouselAbortRef.current?.abort();
    setCarouselItems([]);
    setCarouselSelectedUrls(new Set());
    setCarouselNotice(null);
    setCarouselScanning(false);
    trimUserEditedRef.current = false;
    if (prefs?.proDlLivePreview === false) {
      setMetaLoading(false);
      return;
    }
    const trimmed = url.trim();
    if (!/^https?:\/\/\S+\.\S+/i.test(trimmed)) {
      setMetaLoading(false);
      return;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(async () => {
      setMetaLoading(true);
      try {
        const fetched = await fetchLinkMediaMeta(trimmed, ctrl.signal);
        if (!ctrl.signal.aborted) {
          setMeta(fetched);
          if (fetched?.durationSec && fetched.durationSec > 0 && !trimUserEditedRef.current) {
            const forceHours = fetched.durationSec >= 3600;
            setTrimStart(fmtTrimField(0, forceHours));
            setTrimEnd(fmtTrimField(fetched.durationSec, forceHours));
          }
          if (fetched?.videoId) {
            const segs = await fetchSponsorBlockSegments(fetched.videoId, sbCats, ctrl.signal);
            if (!ctrl.signal.aborted) setSbSegments(segs);
          } else {
            setSbSegments([]);
          }
        }
      } finally {
        if (!ctrl.signal.aborted) setMetaLoading(false);
      }
    }, 350);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [url, sbCats.join(','), prefs?.proDlLivePreview]);

  const activeEngine: DownloadEngineId = prefs?.downloadEngine ?? 'builtin';
  const inputValidation = useMemo(() => validateLinkInput(url), [url]);
  const smartAnalysis = useMemo(
    () => (smartDetectEnabled ? analyzeSmartLink(url) : null),
    [url, smartDetectEnabled]
  );

  // D-05: Detect gallery/carousel candidate URLs (Instagram / Reddit / X / Pinterest / gallery)
  const isGalleryCandidateUrl = useMemo(() => {
    const trimmed = url.trim();
    if (!inputValidation.valid || !trimmed) return false;
    const pid = smartAnalysis?.platformId;
    if (
      pid === 'instagram' ||
      pid === 'reddit' ||
      pid === 'twitter' ||
      pid === 'pinterest' ||
      pid === 'facebook'
    ) {
      return true;
    }
    return /\/(gallery|carousel|album|photos?|p|status)\b|imgur\.com\/(a|gallery)\//i.test(trimmed);
  }, [url, inputValidation.valid, smartAnalysis?.platformId]);

  const handleRunChecksumVerify = async (file: File, hashStr: string) => {
    setChecksumBusy(true);
    setChecksumFileName(file.name);
    checksumLastFileRef.current = file;
    try {
      const res = await verifyBlobOrFileChecksum(file, hashStr);
      setChecksumResult(res);
    } catch {
      setChecksumResult({
        ok: false,
        algorithm: detectHashAlgorithm(hashStr),
        expected: hashStr.trim().toLowerCase(),
        actual: '',
      });
    } finally {
      setChecksumBusy(false);
    }
  };

  const handleScanCarousel = async () => {
    const target = url.trim();
    if (!target || !inputValidation.valid) return;
    carouselAbortRef.current?.abort();
    const ctrl = new AbortController();
    carouselAbortRef.current = ctrl;
    setCarouselScanning(true);
    setCarouselNotice(null);
    try {
      const found = await extractCarouselMediaItems(target, ctrl.signal);
      if (ctrl.signal.aborted) return;
      setCarouselItems(found);
      setCarouselSelectedUrls(new Set(found.map((it) => it.url)));
      if (found.length === 0) {
        setCarouselNotice(
          isTr
            ? 'Bu bağlantıda indirilebilir galeri veya karusel medyası bulunamadı.'
            : 'No downloadable gallery or carousel media found at this URL.'
        );
      }
    } catch {
      if (!ctrl.signal.aborted) {
        setCarouselNotice(
          isTr
            ? 'Galeri taraması tamamlanamadı. Bağlantıyı veya çerezleri kontrol edin.'
            : 'Gallery scan failed. Check the link or cookies and try again.'
        );
      }
    } finally {
      if (!ctrl.signal.aborted) setCarouselScanning(false);
    }
  };

  const handleAddCarouselToQueue = async () => {
    const picked = carouselItems.filter((it) => carouselSelectedUrls.has(it.url));
    if (picked.length === 0) return;
    const {addQueueItems} = await import('../engine/downloadQueueStore');
    const platform = detectPlatformFromUrl(url.trim()).platform;
    const now = Date.now();
    const added = addQueueItems(
      picked.map((item, idx) => ({
        id: `carousel-${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        url: item.url,
        title: item.label || `${meta?.title || platform} #${idx + 1}`,
        platform,
        format: item.kind === 'video' ? 'video' : 'file',
        quality: item.kind === 'video' ? quality || '1080p' : 'original',
        status: 'pending' as const,
        selected: true,
        thumbnail: item.thumbnail,
      }))
    );
    setCarouselNotice(
      added > 0
        ? isTr
          ? `${added} medya kuyruğa eklendi.`
          : `Added ${added} item(s) to queue.`
        : isTr
          ? 'Seçilen öğeler zaten kuyrukta.'
          : 'Selected items are already in the queue.'
    );
  };

  const handleDownloadCarouselZip = async () => {
    const picked = carouselItems.filter((it) => carouselSelectedUrls.has(it.url));
    if (picked.length === 0) return;
    setCarouselZipping(true);
    setCarouselNotice(null);
    try {
      const {default: JSZip} = await import('jszip');
      const zip = new JSZip();
      let fetchedCount = 0;
      let skippedCount = 0;

      for (let i = 0; i < picked.length; i++) {
        const item = picked[i];
        const pad = String(i + 1).padStart(2, '0');
        try {
          const resp = await fetch(item.url);
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          const blob = await resp.blob();
          const mime = (blob.type || '').toLowerCase();
          const extFromMime = mime.includes('png')
            ? 'png'
            : mime.includes('webp')
              ? 'webp'
              : mime.includes('gif')
                ? 'gif'
                : mime.includes('mp4')
                  ? 'mp4'
                  : mime.includes('webm')
                    ? 'webm'
                    : '';
          const urlExtMatch = item.url.split('?')[0].match(/\.([a-z0-9]{2,5})$/i);
          const ext = extFromMime || urlExtMatch?.[1]?.toLowerCase() || (item.kind === 'video' ? 'mp4' : 'jpg');
          zip.file(`${pad}_${item.kind}.${ext}`, blob);
          fetchedCount += 1;
        } catch {
          skippedCount += 1;
        }
      }

      const captionLines = [
        meta?.title ? `${isTr ? 'Başlık' : 'Title'}: ${meta.title}` : '',
        meta?.author ? `${isTr ? 'Yazar' : 'Author'}: ${meta.author}` : '',
        `${isTr ? 'Kaynak' : 'Source'}: ${url.trim()}`,
        `${isTr ? 'Tarih' : 'Date'}: ${new Date().toISOString()}`,
        '',
        `${isTr ? 'Seçilen Medya Bağlantıları' : 'Selected Media URLs'} (${picked.length}):`,
        ...picked.map((it, idx) => `${idx + 1}. [${it.kind.toUpperCase()}] ${it.url}`),
      ].filter((line, idx, arr) => line !== '' || (idx > 0 && arr[idx - 1] !== ''));
      zip.file('caption.txt', captionLines.join('\n'));

      const zipBlob = await zip.generateAsync({type: 'blob'});
      const slug = (meta?.title || smartAnalysis?.platformName || 'gallery')
        .replace(/[^a-z0-9-_]+/gi, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 36) || 'gallery';
      const objUrl = URL.createObjectURL(zipBlob);
      const anchor = document.createElement('a');
      anchor.href = objUrl;
      anchor.download = `morph_${slug}_${picked.length}.zip`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.setTimeout(() => URL.revokeObjectURL(objUrl), 4000);

      setCarouselNotice(
        skippedCount > 0
          ? isTr
            ? `ZIP indirildi (${fetchedCount} medya + caption.txt). ${skippedCount} öğe CORS nedeniyle atlandı — Kuyruğa Ekle ile indirebilirsiniz.`
            : `ZIP downloaded (${fetchedCount} media + caption.txt). ${skippedCount} item(s) blocked by CORS — use Add to Queue instead.`
          : isTr
            ? `ZIP indirildi (${fetchedCount} medya + caption.txt).`
            : `ZIP downloaded (${fetchedCount} media + caption.txt).`
      );
    } catch {
      setCarouselNotice(
        isTr ? 'ZIP paketi oluşturulamadı.' : 'Failed to create ZIP archive.'
      );
    } finally {
      setCarouselZipping(false);
    }
  };

  // Duplicate URL check against completed download history (normalized: strip hash, lowercase host, normalize trailing slash)
  const duplicateHistoryEntry = useMemo<DownloadHistoryEntry | null>(() => {
    const target = normalizeUrlForDuplicateCheck(
      inputValidation.normalizedUrl || smartAnalysis?.normalizedUrl || url
    );
    if (!target) return null;
    const entries = loadDownloadHistory();
    return (
      entries.find(
        (entry) =>
          entry.status === 'completed' &&
          normalizeUrlForDuplicateCheck(entry.url) === target
      ) ?? null
    );
  }, [url, history, inputValidation.normalizedUrl, smartAnalysis?.normalizedUrl]);

  const [duplicateConfirmPending, setDuplicateConfirmPending] = useState<{
    postAction?: 'none' | 'video_editor' | 'audio_studio';
    format?: 'video' | 'audio' | 'thumbnail' | 'file';
    quality?: string;
    engine?: DownloadEngineId;
  } | null>(null);
  const [duplicateConfirmedUrl, setDuplicateConfirmedUrl] = useState<string | null>(null);

  useEffect(() => {
    setDuplicateConfirmPending(null);
    setDuplicateConfirmedUrl(null);
  }, [url]);
  const recommendedEngineGlowOn =
    typeof prefs?.dlRecommendedEngineGlow === 'boolean'
      ? prefs.dlRecommendedEngineGlow
      : typeof prefs?.expDlRecommendedEngineGlow === 'boolean'
        ? prefs.expDlRecommendedEngineGlow
        : true;
  const suggestedEngineId = useMemo<DownloadEngineId | null>(
    () =>
      recommendDownloadEngine({
        url,
        smartAnalysis,
        isNative: isNativeApp(),
        cobaltUrl: prefs?.cobaltUrl,
        format,
        showSponsorBlock,
        sbEnabled,
        sbCatsCount: sbCats.length,
        showSubtitlesAndCookie,
        embedSubtitles,
        cookieText,
        showTrimTool,
        trimEnabled,
      }),
    [
      smartAnalysis,
      url,
      prefs?.cobaltUrl,
      showSponsorBlock,
      sbEnabled,
      sbCats.length,
      showSubtitlesAndCookie,
      embedSubtitles,
      cookieText,
      showTrimTool,
      trimEnabled,
      format,
    ]
  );
  const recommendedEngineId: DownloadEngineId | null = recommendedEngineGlowOn
    ? suggestedEngineId
    : null;
  const userPinnedEngineForUrlRef = useRef<string | null>(null);
  const lastAutoEngineKeyRef = useRef<string>('');
  const normalizedEngineUrl = smartAnalysis?.normalizedUrl || url.trim();

  // Auto-switch active engine to suggestedEngineId for each new valid URL unless user manually pinned an engine for this URL
  useEffect(() => {
    if (!suggestedEngineId || !normalizedEngineUrl) {
      userPinnedEngineForUrlRef.current = null;
      lastAutoEngineKeyRef.current = '';
      return;
    }
    if (
      userPinnedEngineForUrlRef.current &&
      userPinnedEngineForUrlRef.current !== normalizedEngineUrl
    ) {
      userPinnedEngineForUrlRef.current = null;
    }
    if (userPinnedEngineForUrlRef.current === normalizedEngineUrl) {
      return;
    }
    const autoKey = `${normalizedEngineUrl}|${suggestedEngineId}`;
    if (lastAutoEngineKeyRef.current === autoKey) return;
    lastAutoEngineKeyRef.current = autoKey;
    if (onChangePrefs && activeEngine !== suggestedEngineId) {
      onChangePrefs((p) =>
        p.downloadEngine === suggestedEngineId ? p : {...p, downloadEngine: suggestedEngineId}
      );
    }
  }, [suggestedEngineId, normalizedEngineUrl, activeEngine, onChangePrefs]);
  const lastAutoFormatUrlRef = useRef<string>('');

  // Auto-select suggested format once per distinct URL & enforce allowedFormats (e.g. YouTube Post -> thumbnail only)
  useEffect(() => {
    if (!smartDetectEnabled || !smartAnalysis) {
      lastAutoFormatUrlRef.current = '';
      return;
    }
    if (smartAnalysis.allowedFormats && !smartAnalysis.allowedFormats.includes(format)) {
      setFormat(smartAnalysis.suggestedFormat);
      lastAutoFormatUrlRef.current = smartAnalysis.normalizedUrl;
      return;
    }
    if (lastAutoFormatUrlRef.current === smartAnalysis.normalizedUrl) return;
    lastAutoFormatUrlRef.current = smartAnalysis.normalizedUrl;
    if (smartAnalysis.suggestedFormat !== format) {
      setFormat(smartAnalysis.suggestedFormat);
    }
  }, [smartDetectEnabled, smartAnalysis, format]);

  const selectedQualityInfo = useMemo(
    () => qualityChoices.find((q) => q.id === quality) ?? qualityChoices[0],
    [qualityChoices, quality]
  );

  const hasExactSize = Boolean(meta?.directBytes && meta.directBytes > 0);

  const computeTrimBounds = (startRaw: string, endRaw: string, totalSecVal: number) => {
    const startSec = parseTrimTimeToSec(startRaw);
    const endRawTrimmed = endRaw.trim();
    const endSec = parseTrimTimeToSec(endRaw);
    const totalSec = totalSecVal > 0 ? totalSecVal : 0;
    const clampedStartSec =
      startSec !== null && totalSec > 0 ? Math.min(startSec, Math.max(0, totalSec - 1)) : startSec;
    const clampedEndSec =
      endSec !== null && totalSec > 0 ? Math.min(endSec, totalSec) : endSec;
    const openEnded =
      endRawTrimmed === '' && clampedStartSec !== null && clampedStartSec > 0;
    const valid = openEnded
      ? totalSec <= 0 || totalSec > clampedStartSec! + 0.1
      : clampedStartSec !== null &&
        clampedEndSec !== null &&
        clampedEndSec > clampedStartSec + 0.1;
    const invalid =
      endRawTrimmed !== '' &&
      (clampedStartSec === null ||
        clampedEndSec === null ||
        clampedEndSec <= clampedStartSec + 0.1);
    const clipDurationSec = valid
      ? openEnded
        ? totalSec > 0
          ? Math.max(0, totalSec - clampedStartSec!)
          : 0
        : clampedEndSec! - clampedStartSec!
      : 0;
    const clampedToTotal = Boolean(totalSec > 0 && endSec !== null && endSec > totalSec);
    const forceHours = totalSec >= 3600;
    const normalizedStart =
      clampedStartSec !== null ? fmtTrimField(clampedStartSec, forceHours) : null;
    const normalizedEnd =
      clampedEndSec !== null ? fmtTrimField(clampedEndSec, forceHours) : null;
    return {
      startSec: clampedStartSec,
      endSec,
      clampedEndSec,
      totalSec,
      valid,
      invalid,
      openEnded,
      clipDurationSec,
      clampedToTotal,
      forceHours,
      normalizedStart,
      normalizedEnd,
    };
  };

  const trimAnalysis = useMemo(
    () => computeTrimBounds(trimStart, trimEnd, meta?.durationSec || 0),
    [trimStart, trimEnd, meta?.durationSec]
  );

  const commitTrimField = (field: 'start' | 'end'): string => {
    const raw = field === 'start' ? trimStart : trimEnd;
    const parsed = parseTrimTimeToSec(raw);
    const totalSec = trimAnalysis.totalSec;
    const forceHours = trimAnalysis.forceHours;
    if (parsed === null) {
      if (field === 'start') {
        const nextVal = fmtTrimField(0, forceHours);
        setTrimStart(nextVal);
        return nextVal;
      }
      // Keep empty end field intact to allow open-ended trim (start -> end of media)
      if (raw.trim() === '') {
        setTrimEnd('');
        return '';
      }
      const nextVal = totalSec > 0 ? fmtTrimField(totalSec, forceHours) : fmtTrimField(60, forceHours);
      setTrimEnd(nextVal);
      return nextVal;
    }
    if (field === 'start') {
      const clamped = totalSec > 0 ? Math.min(parsed, Math.max(0, totalSec - 1)) : parsed;
      const nextVal = fmtTrimField(clamped, forceHours);
      setTrimStart(nextVal);
      return nextVal;
    }
    const clamped = totalSec > 0 ? Math.min(parsed, totalSec) : parsed;
    const nextVal = fmtTrimField(clamped, forceHours);
    setTrimEnd(nextVal);
    return nextVal;
  };

  const hasDurationEstimate =
    !hasExactSize &&
    Boolean(
      (selectedQualityInfo?.estimatedBytes && selectedQualityInfo.estimatedBytes > 0) ||
        (meta?.durationSec && meta.durationSec > 0) ||
        (showTrimTool && trimEnabled && trimAnalysis.valid)
    );

  const estimatedBytes = useMemo(() => {
    if (meta?.directBytes && meta.directBytes > 0) return meta.directBytes;
    if (format === 'thumbnail') return 180 * 1024;
    const activeTrimClipSec =
      showTrimTool && trimEnabled && trimAnalysis.valid ? trimAnalysis.clipDurationSec : 0;
    if (selectedQualityInfo?.estimatedBytes && selectedQualityInfo.estimatedBytes > 0) {
      if (activeTrimClipSec > 0 && meta?.durationSec && meta.durationSec > 0) {
        return Math.max(
          32 * 1024,
          Math.round(selectedQualityInfo.estimatedBytes * Math.min(1, activeTrimClipSec / meta.durationSec))
        );
      }
      return selectedQualityInfo.estimatedBytes;
    }
    if (activeTrimClipSec > 0) {
      return estimateSizeByQuality(quality, activeTrimClipSec);
    }
    if (meta?.durationSec && meta.durationSec > 0) {
      return estimateSizeByQuality(quality, meta.durationSec);
    }
    return 0;
  }, [meta, format, quality, selectedQualityInfo, showTrimTool, trimEnabled, trimAnalysis]);

  const predictedCategory = useMemo(() => {
    if (prefs?.proDlAutoCategorize === false) return null;
    const clean = url.trim();
    if (!clean) return null;
    const fallbackMime =
      format === 'thumbnail'
        ? 'image/jpeg'
        : format === 'audio'
          ? 'audio/mpeg'
          : format === 'file'
            ? 'application/octet-stream'
            : 'video/mp4';
    return resolveAutoCategoryForFile(clean, fallbackMime);
  }, [url, format, prefs?.proDlAutoCategorize]);

  const handlePasteSingle = async () => {
    try {
      if (!navigator.clipboard?.readText) {
        flashPasteFeedback(isTr ? 'Pano erişimi bu tarayıcıda desteklenmiyor.' : 'Clipboard access not supported.');
        return;
      }
      const text = await navigator.clipboard.readText();
      const cleaned = (text || '').trim();
      if (cleaned) {
        const found = extractAllUrlsFromPastedText(cleaned);
        setUrl(found.length === 1 ? found[0] : cleaned);
        onClearLinkError?.();
        setPasteFeedback(null);
        setPlaylistNotice(null);
      } else {
        flashPasteFeedback(isTr ? 'Pano boş — önce bir bağlantı kopyalayın.' : 'Clipboard is empty — copy a link first.');
      }
    } catch {
      flashPasteFeedback(isTr ? 'Pano izni reddedildi — alana uzun basıp yapıştırın.' : 'Clipboard permission denied — long-press to paste.');
    }
  };

  const buildDownloadOptions = (
    overrideFormat?: 'video' | 'audio' | 'thumbnail' | 'file',
    overrideQuality?: string,
    overrideEngine?: DownloadEngineId,
    overrideTrimStart?: string,
    overrideTrimEnd?: string
  ) => {
    const fmt = overrideFormat ?? format;
    const q = overrideQuality ?? quality;
    const opts: Record<string, string> = {
      format: fmt,
      quality: q,
      engine: overrideEngine ?? activeEngine,
    };
    const effectiveTrim =
      overrideTrimStart !== undefined || overrideTrimEnd !== undefined
        ? computeTrimBounds(overrideTrimStart ?? trimStart, overrideTrimEnd ?? trimEnd, meta?.durationSec || 0)
        : trimAnalysis;
    if (
      showTrimTool &&
      trimEnabled &&
      fmt !== 'thumbnail' &&
      fmt !== 'file' &&
      effectiveTrim.valid &&
      effectiveTrim.startSec !== null
    ) {
      opts.trimStart = formatTrimOptionSec(effectiveTrim.startSec);
      opts.trimEnd =
        effectiveTrim.openEnded || effectiveTrim.clampedEndSec === null
          ? ''
          : formatTrimOptionSec(effectiveTrim.clampedEndSec);
    }
    if (showSponsorBlock && sbEnabled && sbCats.length > 0) {
      opts.sponsorBlock = sbCats.join(',');
    }
    if (showSubtitlesAndCookie && embedSubtitles !== 'off') opts.subtitles = embedSubtitles;
    if (showSubtitlesAndCookie && embedChapters) opts.embedChapters = '1';
    if (showSubtitlesAndCookie && embedMetadata) opts.embedMetadata = '1';
    if (cookieText.trim()) opts.cookies = cookieText.trim();
    opts.tokenRefresh = prefs?.dlTokenRefresh !== false ? '1' : '0';
    return opts;
  };

  const triggerSingleDownload = (
    overridePostAction?: 'none' | 'video_editor' | 'audio_studio',
    overrideFormat?: 'video' | 'audio' | 'thumbnail' | 'file',
    overrideQuality?: string,
    overrideEngine?: DownloadEngineId,
    bypassDuplicateConfirm = false
  ) => {
    if (!inputValidation.valid) return;
    const fmtCheck = overrideFormat ?? format;
    if (showTrimTool && trimEnabled && fmtCheck !== 'thumbnail' && fmtCheck !== 'file' && trimAnalysis.invalid) {
      return;
    }
    const clean = (inputValidation.normalizedUrl || smartAnalysis?.normalizedUrl || url).trim();
    if (!clean) return;

    const normalizedForDup = normalizeUrlForDuplicateCheck(clean);
    if (
      !bypassDuplicateConfirm &&
      duplicateHistoryEntry &&
      duplicateConfirmedUrl !== normalizedForDup
    ) {
      setDuplicateConfirmPending({
        postAction: overridePostAction,
        format: overrideFormat,
        quality: overrideQuality,
        engine: overrideEngine,
      });
      return;
    }
    setDuplicateConfirmPending(null);

    const executeDirectSingle = () => {
      let committedStart: string | undefined;
      let committedEnd: string | undefined;
      if (showTrimTool && trimEnabled) {
        committedStart = commitTrimField('start');
        committedEnd = commitTrimField('end');
      }
      onClearLinkError?.();
      const fmt = overrideFormat ?? format;
      const q = overrideQuality ?? quality;
      recordHistoryEntry({
        url: clean,
        title: meta?.title || smartAnalysis?.platformName || clean.replace(/^https?:\/\/(www\.)?/, '').slice(0, 64),
        platform: smartAnalysis?.platformName || meta?.platform,
        format: fmt,
        quality: q,
        thumbnailUrl: meta?.thumbnailUrl,
      });
      void saveCookieVaultRaw(cookieText);
      const opts = buildDownloadOptions(fmt, q, overrideEngine, committedStart, committedEnd);
      const metaTitleClean = meta?.title ? cleanMediaPageTitle(meta.title) : '';
      if (metaTitleClean && !isGenericMediaLabel(metaTitleClean)) {
        opts.title = metaTitleClean;
        opts.filename = metaTitleClean;
      }
      if (overridePostAction && overridePostAction !== 'none') {
        opts.postAction = overridePostAction;
      }
      void Promise.resolve(onRun(clean, opts)).finally(() => {
        if (isNativeApp()) void refreshPartialDownloads();
      });
    };

    if (!simpleMode && smartAnalysis?.contentKind === 'playlist' && !overridePostAction && !playlistExpanding) {
      setPlaylistExpanding(true);
      setPlaylistNotice(isTr ? 'Oynatma listesi açılıyor…' : 'Expanding playlist…');
      void expandPlaylistLinks(clean, isTr ? 'tr' : 'en', 50)
        .then((res) => {
          const urls = (res.items || []).map((it) => it.url).filter(Boolean);
          if (urls.length > 1) {
            moveMultiPastedUrlsToQueue(urls);
            setPlaylistNotice(
              isTr
                ? `${urls.length} öğe oynatma listesinden kuyruğa aktarıldı.`
                : `${urls.length} items added from playlist to queue.`
            );
          } else {
            setPlaylistNotice(
              isTr
                ? 'Liste genişletilemedi; tek bağlantı olarak indiriliyor.'
                : 'Could not expand playlist; downloading as single link.'
            );
            executeDirectSingle();
          }
        })
        .catch(() => {
          setPlaylistNotice(
            isTr
              ? 'Liste genişletilemedi; tek bağlantı olarak indiriliyor.'
              : 'Could not expand playlist; downloading as single link.'
          );
          executeDirectSingle();
        })
        .finally(() => {
          setPlaylistExpanding(false);
        });
      return;
    }

    setPlaylistNotice(null);
    executeDirectSingle();
  };

  const queueDedupKey = (itemUrl: string, itemFormat: string, itemQuality: string) =>
    `${itemUrl}|${itemFormat}|${itemQuality}`;

  const moveMultiPastedUrlsToQueue = (urls: string[]) => {
    if (urls.length === 0) return;
    setQueue((prev) => {
      const existing = new Set(prev.map((q) => queueDedupKey(q.url, q.format, q.quality)));
      const added: DownloadQueueItem[] = [];
      for (const u of urls) {
        const analysis = analyzeSmartLink(u);
        const itemFormat: DownloadQueueItem['format'] =
          analysis?.suggestedFormat ?? (format === 'audio' ? 'audio' : format === 'file' ? 'file' : 'video');
        const itemQuality =
          itemFormat === 'audio'
            ? (prefs?.proDlDefaultAudioQuality ?? 'mp3_320')
            : (prefs?.proDlDefaultQuality || quality || '1080p');
        const key = queueDedupKey(u, itemFormat, itemQuality);
        if (existing.has(key)) continue;
        existing.add(key);
        const platformLabel = analysis?.platformName ?? detectPlatformFromUrl(u).platform;
        added.push({
          id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          url: u,
          title: `${platformLabel} · ${u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 42)}`,
          format: itemFormat,
          quality: itemQuality,
          selected: true,
          status: 'pending',
        });
      }
      const next = [...prev, ...added];
      saveDownloadQueue(next);
      return next;
    });
    setUrl('');
    onClearLinkError?.();
    if (!showQueueTab && onChangePrefs) {
      onChangePrefs((p) => ({...p, expDlShowQueueTab: true}));
    }
    setActiveTab('queue');
  };

  // Queue helpers (supports DL-03 batch pattern expansion like [001-020], [a-z], {720p,1080p})
  const handleAddQueueUrls = () => {
    const rawLines = queuePasteText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const expandedFromPatterns: string[] = [];
    for (const line of rawLines) {
      if (/^https?:\/\//i.test(line) && (/\[\d+-\d+\]|\[[a-z]-[a-z]\]|\[[A-Z]-[A-Z]\]|\{[^{}]+\}/.test(line))) {
        expandedFromPatterns.push(...expandUrlPattern(line));
      } else {
        expandedFromPatterns.push(...extractAllUrlsFromPastedText(line));
      }
    }
    const extractedUrls = Array.from(new Set(expandedFromPatterns));
    if (extractedUrls.length === 0) return;
    setQueue((prev) => {
      const existing = new Set(prev.map((q) => queueDedupKey(q.url, q.format, q.quality)));
      const added: DownloadQueueItem[] = [];
      for (const u of extractedUrls) {
        const analysis = analyzeSmartLink(u);
        const itemFormat: DownloadQueueItem['format'] =
          analysis?.suggestedFormat ?? (format === 'audio' ? 'audio' : format === 'file' ? 'file' : 'video');
        const itemQuality =
          itemFormat === 'audio'
            ? (prefs?.proDlDefaultAudioQuality ?? 'mp3_320')
            : (prefs?.proDlDefaultQuality || quality || '1080p');
        const key = queueDedupKey(u, itemFormat, itemQuality);
        if (existing.has(key)) continue;
        existing.add(key);
        const platformLabel = analysis?.platformName ?? detectPlatformFromUrl(u).platform;
        added.push({
          id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          url: u,
          title: `${platformLabel} · ${u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 42)}`,
          format: itemFormat,
          quality: itemQuality,
          selected: true,
          status: 'pending',
        });
      }
      const next = [...prev, ...added];
      saveDownloadQueue(next);
      return next;
    });
    setQueuePasteText('');
  };

  const handleRunQueue = async () => {
    await startPersistentQueue({
      concurrency: queueConcurrency,
      prefs,
      lang,
      onCancel: () => onCancelQueueRef.current?.(),
      onFinished: () => {
        if (isNativeApp()) void refreshPartialDownloads();
      },
      runner: async (item) => {
        recordHistoryEntry({
          url: item.url,
          title: item.title,
          platform: detectPlatformFromUrl(item.referer || item.url).platform,
          format: item.format,
          quality: item.quality,
        });
        const cleanQueueTitle = item.title ? cleanMediaPageTitle(item.title) : '';
        const passQueueTitle =
          cleanQueueTitle && !isGenericMediaLabel(cleanQueueTitle) ? cleanQueueTitle : '';
        await Promise.resolve(
          onRun(item.url, {
            ...buildDownloadOptions(item.format, item.quality),
            ...(passQueueTitle ? {title: passQueueTitle, filename: passQueueTitle} : {}),
            ...(item.referer || item.isHls || item.audioUrl || item.pairedAudioUrl ? {engine: 'builtin'} : {}),
            ...(item.referer ? {referer: item.referer} : {}),
            ...(item.origin ? {origin: item.origin} : {}),
            ...(item.cookie ? {cookie: item.cookie} : {}),
            ...(item.userAgent ? {userAgent: item.userAgent} : {}),
            ...(item.audioUrl ? {audioUrl: item.audioUrl} : {}),
            ...(item.pairedAudioUrl ? {pairedAudioUrl: item.pairedAudioUrl} : {}),
            ...(item.isHls ? {hlsMux: '1', forceHls: '1'} : {}),
            queueMode: '1',
            queueItemId: item.id,
          })
        );
      },
    });
  };

  const resolvePairedAudioForStream = (s: SniffedMediaItem, list: SniffedMediaItem[]): string => {
    if (s.pairedAudioUrl?.trim()) return s.pairedAudioUrl.trim();
    const isHlsStream = Boolean(s.isHls || s.ext === 'M3U8');
    if (isHlsStream || s.kind !== 'video') return '';
    const sameFrame = list.find(
      (x) => x.url !== s.url && x.kind === 'audio' && !x.isHls && x.ext !== 'M3U8' && x.sourceFrame === s.sourceFrame
    );
    if (sameFrame?.url) return sameFrame.url;
    const anyStandalone = list.find(
      (x) => x.url !== s.url && x.kind === 'audio' && !x.isHls && x.ext !== 'M3U8'
    );
    return anyStandalone?.url || '';
  };

  const runSniffedStreamDownload = (
    s: SniffedMediaItem,
    overrideUrl?: string,
    forceHlsOverride?: boolean,
    variantAudioUrl?: string
  ) => {
    const targetUrl = (overrideUrl || s.url).trim();
    if (!targetUrl) return;
    const isHlsStream =
      typeof forceHlsOverride === 'boolean'
        ? forceHlsOverride
        : Boolean(s.isHls || s.ext === 'M3U8' || /\.m3u8(?:[?#&]|$)/i.test(targetUrl));
    const sniffFormat: 'video' | 'audio' | 'thumbnail' | 'file' =
      s.kind === 'audio' ? 'audio' : s.kind === 'file' || s.kind === 'image' ? 'file' : 'video';
    const explicitAudioUrl =
      sniffFormat === 'video' ? (variantAudioUrl ?? s.audioUrl ?? '').trim() : '';
    const pairedAudioUrl =
      sniffFormat === 'video' && !explicitAudioUrl && !isHlsStream
        ? resolvePairedAudioForStream(s, sniffedItems)
        : '';
    const refOriginUrl = snifferReferer.trim() || s.referer || s.frameUrl || snifferInput.trim();
    const resolvedVideoTitle = resolveSniffedMediaTitle(s);
    recordHistoryEntry({
      url: targetUrl,
      title:
        resolvedVideoTitle ||
        s.label ||
        (refOriginUrl
          ? `${detectPlatformFromUrl(refOriginUrl).platform} · ${s.ext || (isHlsStream ? 'HLS' : sniffFormat.toUpperCase())}`
          : targetUrl.replace(/^https?:\/\/(www\.)?/, '').slice(0, 64)),
      platform: refOriginUrl ? detectPlatformFromUrl(refOriginUrl).platform : detectPlatformFromUrl(targetUrl).platform,
      format: sniffFormat,
      quality: s.resolution || (isHlsStream ? 'HLS' : s.ext || ''),
    });
    const streamExtraHeaders = (s as SniffedMediaItem & {extraHeaders?: Record<string, string>}).extraHeaders;
    const serializedExtraHeaders =
      streamExtraHeaders && typeof streamExtraHeaders === 'object' && Object.keys(streamExtraHeaders).length > 0
        ? JSON.stringify(streamExtraHeaders)
        : '';
    onRun(targetUrl, {
      format: sniffFormat,
      // Always route captured direct/HLS streams through builtin IDM disk/HLS engine first
      engine: 'builtin',
      ...(resolvedVideoTitle ? {title: resolvedVideoTitle, filename: resolvedVideoTitle} : {}),
      referer: snifferReferer.trim() || s.referer || s.frameUrl || '',
      origin: s.origin || '',
      cookie: s.cookie || '',
      userAgent: snifferUserAgent.trim() || s.userAgent || '',
      ...(serializedExtraHeaders ? {extraHeaders: serializedExtraHeaders} : {}),
      ...(explicitAudioUrl ? {audioUrl: explicitAudioUrl} : {}),
      ...(pairedAudioUrl ? {pairedAudioUrl} : {}),
      hlsMux: (
        prefs?.expSnifferHlsMux === false
          ? false
          : isHlsStream || (sniffFormat !== 'file' && Boolean(prefs?.expSnifferHlsMux))
      )
        ? '1'
        : '0',
      forceHls: isHlsStream ? '1' : '0',
      skipHtmlSniff: '1',
      tokenRefresh: prefs?.dlTokenRefresh !== false ? '1' : '0',
    });
  };

  const probeDetectedSizes = async (items: SniffedMediaItem[]) => {
    if (!prefs?.expSnifferSizeProbe || items.length === 0) return;
    const targets = items
      .filter((t) => !t.sizeBytes && !(t.variants && t.variants.length > 0))
      .slice(0, 10);
    if (targets.length === 0) return;

    probeAbortRef.current?.abort();
    const ctrl = new AbortController();
    probeAbortRef.current = ctrl;

    const initialFlags: Record<string, boolean> = {};
    targets.forEach((t) => {
      initialFlags[t.url] = true;
    });
    setProbingSizeUrls(initialFlags);

    await Promise.all(
      targets.map(async (item) => {
        try {
          const metaInfo = await probeSniffedStreamInfo(item, {
            userAgent: snifferUserAgent.trim() || item.userAgent || undefined,
            useNativeFetch:
              prefs?.expSnifferNativeFetch !== undefined
                ? Boolean(prefs.expSnifferNativeFetch)
                : isNativeApp(),
            signal: ctrl.signal,
          });
          if (ctrl.signal.aborted) return;
          if (metaInfo.isHtmlJunk) {
            setSniffedItems((prev) => prev.filter((p) => p.url !== item.url));
            return;
          }
          if (
            metaInfo.sizeBytes ||
            metaInfo.durationSec ||
            metaInfo.resolution ||
            metaInfo.isHls ||
            metaInfo.isMasterHls ||
            metaInfo.audioUrl ||
            (metaInfo.variants && metaInfo.variants.length > 0)
          ) {
            setSniffedItems((prev) => {
              const updated = prev.map((p) => (p.url === item.url ? {...p, ...metaInfo} : p));
              // Remove duplicate standalone HLS child variant/audio entries covered by a probed Master HLS item
              const childUrls = new Set<string>();
              for (const entry of updated) {
                if (entry.isMasterHls || (entry.variants && entry.variants.length > 0)) {
                  if (entry.audioUrl) childUrls.add(entry.audioUrl);
                  for (const v of entry.variants ?? []) {
                    if (v.url && v.url !== entry.url) childUrls.add(v.url);
                    if (v.audioUrl && v.audioUrl !== entry.url) childUrls.add(v.audioUrl);
                  }
                }
              }
              return childUrls.size > 0
                ? sortSniffedStreams(updated.filter((p) => !childUrls.has(p.url)))
                : updated;
            });
          }
        } finally {
          setProbingSizeUrls((prev) => ({...prev, [item.url]: false}));
        }
      })
    );
    if (probeAbortRef.current === ctrl) {
      probeAbortRef.current = null;
    }
  };

  const cancelQuickSniff = () => {
    if (sniffAbortRef.current && !sniffAbortRef.current.signal.aborted) {
      sniffAbortRef.current.abort();
    }
  };

  const handleSniff = async (overrideUrl?: string, overrideReferer?: string) => {
    if (quickSniffing) {
      cancelQuickSniff();
      return;
    }
    const target = (overrideUrl ?? snifferInput).trim();
    if (!target) return;
    sniffAbortRef.current?.abort();
    const ctrl = new AbortController();
    sniffAbortRef.current = ctrl;
    let timedOut = false;
    const watchdog = window.setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, 28_000);

    setSniffing(true);
    setQuickSniffing(true);
    setSnifferNote('');
    setSnifferStatus('');
    setSnifferFilter('all');
    setSelectedSniffUrls(new Set());
    setPreviewStreamUrl(null);
    let lastStatus = '';
    try {
      const effectiveReferer = (overrideReferer ?? snifferReferer).trim() || undefined;
      const results = sortSniffedStreams(
        await sniffMediaStreams(target, ctrl.signal, {
          followIframes: Boolean(prefs?.expSnifferIframeFollow),
          useNativeFetch:
            prefs?.expSnifferNativeFetch !== undefined
              ? Boolean(prefs.expSnifferNativeFetch)
              : isNativeApp(),
          grabAllFiles: true,
          referer: effectiveReferer,
          userAgent: snifferUserAgent.trim() || undefined,
          onStatus: (msg) => {
            lastStatus = msg;
            setSnifferStatus(msg);
          },
        })
      );
      if (ctrl.signal.aborted) {
        setSnifferNote(
          timedOut
            ? isTr
              ? 'Tarama zaman aşımına uğradı veya sayfa yanıt vermedi. Videoyu oynatarak yakalamak için "Tarayıcıda Aç & Yakala"yı kullan.'
              : 'Scan timed out or page stopped responding. Use "Open Browser & Capture" and play the video to grab streams live.'
            : isTr
              ? 'Tarama iptal edildi. Canlı oynatıcılar için "Tarayıcıda Aç & Yakala"yı kullanabilirsin.'
              : 'Scan cancelled. You can use "Open Browser & Capture" for live players.'
        );
        return;
      }
      setSniffedItems(results);
      if (results.length === 0) {
        if (/cloudflare/i.test(lastStatus)) {
          setSnifferNote(lastStatus);
        } else {
          setSnifferNote(
            isTr
              ? 'Doğrudan HTML/iframe taramasında akış bulunamadı (oynatıcı JS veya koruma kullanıyor olabilir). "Tarayıcıda Aç & Yakala" ile videoyu oynatarak canlı yakala.'
              : 'No direct streams found in HTML/iframe scan (player may use JS/protection). Use "Open Browser & Capture" and play the video to grab streams live.'
          );
        }
      } else {
        void probeDetectedSizes(results);
      }
    } finally {
      window.clearTimeout(watchdog);
      if (sniffAbortRef.current === ctrl) {
        sniffAbortRef.current = null;
      }
      setSniffing(false);
      setQuickSniffing(false);
      setSnifferStatus('');
    }
  };

  const handleInAppBrowserSniff = async (overrideUrl?: string) => {
    const target = (overrideUrl ?? snifferInput).trim();
    if (!isNativeApp()) {
      // Web/Desktop/PWA: open the full-screen Live Capture Browser modal
      setSnifferNote('');
      setWebIdmBrowserUrl(target);
      return;
    }
    if (!target) return;
    setSniffing(true);
    setSnifferNote('');
    setSnifferFilter('all');
    setPreviewStreamUrl(null);
    try {
      let snifferAllowlist: string[] = [];
      let snifferEphemeral = false;
      let snifferBookmarks: Array<{label: string; url: string}> = [];
      try {
        const rawAl = localStorage.getItem('morph_sniffer_allowlist_v1');
        if (rawAl) {
          const parsedAl = JSON.parse(rawAl);
          if (Array.isArray(parsedAl)) {
            snifferAllowlist = parsedAl.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
          }
        }
        snifferEphemeral = localStorage.getItem('morph_sniffer_ephemeral_v1') === '1';
        const rawBm = localStorage.getItem('morph_sniffer_bookmarks_v1');
        if (rawBm) {
          const parsedBm = JSON.parse(rawBm);
          if (Array.isArray(parsedBm)) {
            snifferBookmarks = parsedBm.filter(
              (b): b is {label: string; url: string} =>
                Boolean(b && typeof b.url === 'string' && b.url.trim().length > 0 && typeof b.label === 'string')
            );
          }
        }
      } catch {
        // ignore storage read errors
      }
      const res = await MorphEnginesNative.openMediaSnifferBrowser({
        url: target,
        userAgent: snifferUserAgent.trim() || undefined,
        showUaToggle: Boolean(prefs?.expSnifferShowUaToggle),
        showStatusBar: prefs?.expSnifferShowStatusBar !== false,
        defaultDesktop: prefs?.expSnifferBrowserMode === 'desktop',
        fullHeaders: prefs?.dlFullHeaders !== false,
        dualCookies: prefs?.dlDualCookies !== false,
        adBlockShield: prefs?.dlAdBlockShield !== false,
        domGrabber: prefs?.dlDomGrabber !== false,
        smartRanker: prefs?.dlSmartRanker !== false,
        manifestCache: prefs?.dlManifestCache !== false,
        allowlist: snifferAllowlist,
        ephemeral: snifferEphemeral,
        bookmarks: snifferBookmarks,
      });
      const captured: SniffedMediaItem[] = sortSniffedStreams(
        Array.isArray(res?.streams) ? res.streams : []
      );
      const nativeBlocked = typeof res?.blockedCount === 'number' ? res.blockedCount : 0;
      setSniffedItems(captured);
      if (res?.autoDownloadStream?.url) {
        const autoItem = res.autoDownloadStream;
        const autoPair = autoItem.pairedAudioUrl || resolvePairedAudioForStream(autoItem, captured);
        runSniffedStreamDownload(
          autoPair ? {...autoItem, pairedAudioUrl: autoPair} : autoItem
        );
        return;
      }
      if (captured.length === 0) {
        setSnifferNote(
          isTr
            ? `Tarayıcıda medya akışı yakalanmadı.${nativeBlocked > 0 ? ` (Kalkan: ${nativeBlocked} izleyici engellendi.)` : ''} Sayfadaki videoyu oynatıp sağ alttaki yeşil "⬇ Medya" düğmesine dokunabilirsin.`
            : `No media captured in browser.${nativeBlocked > 0 ? ` (Shield blocked ${nativeBlocked} trackers.)` : ''} Play the video on the page, then tap the green "⬇ Media" button at bottom-right.`
        );
      } else {
        if (nativeBlocked > 0) {
          setSnifferNote(
            isTr
              ? `Kalkan oturum boyunca ${nativeBlocked} reklam/izleyici isteğini engelledi.`
              : `Shield blocked ${nativeBlocked} ad/tracker requests during the session.`
          );
        }
        void probeDetectedSizes(captured);
      }
    } catch (err) {
      setSnifferNote(err instanceof Error ? err.message : 'WebView capture failed');
    } finally {
      setSniffing(false);
    }
  };

  const openSnifferFromError = (targetUrl: string, initialReferer?: string) => {
    const trimmed = targetUrl.trim();
    if (!trimmed) return;
    setSnifferInput(trimmed);
    if (initialReferer) setSnifferReferer(initialReferer);
    setAdvisorSnifferActive(true);
    setActiveTab('sniffer');
    void handleInAppBrowserSniff(trimmed);
  };

  const retryFailedLink = (
    overrideEngine?: DownloadEngineId,
    gentleRateLimit = false,
    overrideFormat?: 'video' | 'audio' | 'thumbnail' | 'file'
  ) => {
    if (!linkError?.url.trim()) return;
    const tokenRefreshEnabled = prefs?.dlTokenRefresh !== false;
    const resolvedEngine = overrideEngine ?? (linkError.fromSniffer ? 'builtin' : activeEngine);
    // Download Shield #10: when handing off an expired sniffer stream to yt-dlp, use the source page referer so yt-dlp can refresh the signed token with browser cookies
    const shouldHandoffRefererToYtDlp =
      tokenRefreshEnabled &&
      resolvedEngine === 'ytdlp_native' &&
      Boolean(linkError.fromSniffer) &&
      Boolean(linkError.referer?.trim());
    const targetUrl = shouldHandoffRefererToYtDlp
      ? linkError.referer!.trim()
      : linkError.url.trim();
    const fmt = overrideFormat ?? linkError.format;
    const q = linkError.quality || quality;
    const mergedCookie = (linkError.cookie || cookieText || '').trim();
    onClearLinkError?.();
    const opts: Record<string, string> = {
      ...buildDownloadOptions(fmt, q, resolvedEngine),
      ...(linkError.referer ? {referer: linkError.referer} : {}),
      ...(linkError.origin ? {origin: linkError.origin} : {}),
      ...(linkError.cookie ? {cookie: linkError.cookie} : {}),
      ...(tokenRefreshEnabled && mergedCookie ? {cookies: mergedCookie} : {}),
      ...(linkError.userAgent ? {userAgent: linkError.userAgent} : {}),
      ...(linkError.audioUrl ? {audioUrl: linkError.audioUrl} : {}),
      ...(linkError.pairedAudioUrl ? {pairedAudioUrl: linkError.pairedAudioUrl} : {}),
      ...(linkError.isHls && !shouldHandoffRefererToYtDlp
        ? {
            hlsMux: prefs?.expSnifferHlsMux === false ? '0' : '1',
            forceHls: '1',
          }
        : {}),
      ...(linkError.fromSniffer && !shouldHandoffRefererToYtDlp ? {skipHtmlSniff: '1'} : {}),
      ...(gentleRateLimit ? {connections: '1', rateLimited: '1'} : {}),
      tokenRefresh: tokenRefreshEnabled ? '1' : '0',
    };
    recordHistoryEntry({
      url: targetUrl,
      title: targetUrl.replace(/^https?:\/\/(www\.)?/, '').slice(0, 64),
      platform: detectPlatformFromUrl(linkError.referer || targetUrl).platform,
      format: fmt,
      quality: q,
    });
    void Promise.resolve(onRun(targetUrl, opts)).finally(() => {
      if (isNativeApp()) void refreshPartialDownloads();
    });
  };

  const renderLinkErrorCard = () => {
    if (!linkError) return null;
    const isRateLimitErr = /429|Too Many Requests|hız sınırı/i.test(linkError.message);
    const tokenRefreshEnabled = prefs?.dlTokenRefresh !== false;
    const isTokenExpiredErr = /\b(403|410)\b|expired|forbidden|gone|süresi dol|token/i.test(
      linkError.message
    );
    if (!errorAdvisorEnabled) {
      return (
        <div className="space-y-2.5 rounded-2xl border border-amber-500/35 bg-amber-500/8 p-3.5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-[var(--ink)]">
                {isRateLimitErr
                  ? isTr
                    ? 'Sunucu hız sınırı aşıldı (HTTP 429)'
                    : 'Server rate limit exceeded (HTTP 429)'
                  : isTr
                    ? 'İndirme tamamlanamadı'
                    : 'Download could not complete'}
              </p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--muted)]">
                {linkError.message}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => retryFailedLink(undefined, isRateLimitErr)}
                className="flex min-h-[38px] items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-bold text-[var(--ink)]"
              >
                <RefreshCw className="h-3 w-3" />
                <span>
                  {isRateLimitErr
                    ? isTr
                      ? '1× Tekrar'
                      : 'Retry 1×'
                    : isTr
                      ? 'Tekrar'
                      : 'Retry'}
                </span>
              </button>
              {onClearLinkError && (
                <button
                  type="button"
                  onClick={onClearLinkError}
                  aria-label={isTr ? 'Kapat' : 'Dismiss'}
                  className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--muted)] hover:text-[var(--ink)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    const isYouTubeErr =
      smartAnalysis?.platformId === 'youtube' ||
      smartAnalysis?.platformId === 'youtube_music' ||
      /(?:youtube\.com|youtu\.be)/i.test(linkError.url);
    const isClipTrimErr = /kesiti?\s*kırpılamadı|clip.*trim|trim.*fail|kırpma/i.test(linkError.message);
    const hasCobaltUrl = Boolean((prefs?.cobaltUrl || '').trim());
    const headline = linkError.isInstagram
      ? isTr
        ? 'Instagram erişim doğrulaması istedi'
        : 'Instagram requested access verification'
      : isClipTrimErr
        ? isTr
          ? 'Video kesiti kırpılamadı'
          : 'Could not trim media clip'
        : isRateLimitErr
          ? isTr
            ? 'Sunucu hız sınırı aşıldı (HTTP 429)'
            : 'Server rate limit exceeded (HTTP 429)'
          : isYouTubeErr
            ? isTr
              ? 'YouTube sunucu doğrulamasına takıldı'
              : 'YouTube blocked server fetch'
            : isTr
              ? 'İndirme tamamlanamadı'
              : 'Download could not complete';

    const nativeOrder: Array<{id: DownloadEngineId; tr: string; en: string}> = isYouTubeErr
      ? [
          {id: 'newpipe', tr: 'NewPipe ile Dene', en: 'Try with NewPipe'},
          {id: 'ytdlp_native', tr: 'yt-dlp ile Dene', en: 'Try with yt-dlp'},
        ]
      : [
          {id: 'ytdlp_native', tr: 'yt-dlp ile Dene', en: 'Try with yt-dlp'},
          {id: 'newpipe', tr: 'NewPipe ile Dene', en: 'Try with NewPipe'},
        ];
    const candidateEngines = [
      ...(isNativeApp() ? nativeOrder : []),
      ...(hasCobaltUrl
        ? [{id: 'cobalt' as DownloadEngineId, tr: 'Cobalt ile Dene', en: 'Try with Cobalt'}]
        : []),
    ].filter((e) => !linkError.triedEngines.includes(e.id));

    const snifferTargetUrl =
      (linkError.fromSniffer && linkError.referer ? linkError.referer : linkError.url).trim();

    return (
      <div
        id="morph-link-error-card"
        className="space-y-3 rounded-3xl border border-amber-500/35 bg-amber-500/8 p-4"
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex min-w-0 items-start gap-2.5">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-amber-500/18 text-amber-700 dark:text-amber-300">
              <AlertTriangle className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-[var(--ink)]">{headline}</p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--muted)] break-words">
                {linkError.message}
              </p>
            </div>
          </div>
          {onClearLinkError && (
            <button
              type="button"
              onClick={onClearLinkError}
              aria-label={isTr ? 'Kapat' : 'Dismiss'}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--ink)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {linkError.triedLabels.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-amber-500/20 pt-2.5 text-xs">
            <RefreshCw className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
            <span className="text-[var(--muted)]">
              {linkError.triedLabels.length > 1
                ? isTr
                  ? 'Otomatik yedek denendi:'
                  : 'Auto-fallback tried:'
                : isTr
                  ? 'Denenen motor:'
                  : 'Engine tried:'}
            </span>
            <span className="font-bold text-[var(--ink)]">
              {linkError.triedLabels.join(' → ')}
            </span>
          </div>
        )}

        <div className="space-y-2.5">
          <p className="text-xs font-semibold text-[var(--ink)]">
            {isTr ? 'Önerilen adımlar:' : 'Recommended actions:'}
          </p>
          <div className="flex flex-wrap gap-2">
            {tokenRefreshEnabled &&
              isTokenExpiredErr &&
              isNativeApp() &&
              !linkError.triedEngines.includes('ytdlp_native') && (
                <button
                  type="button"
                  onClick={() => retryFailedLink('ytdlp_native', false)}
                  className="inline-flex min-h-[42px] max-w-full min-w-0 items-center gap-1.5 rounded-2xl border border-emerald-500/50 bg-emerald-500/14 px-3.5 py-2 text-left text-xs font-extrabold leading-snug break-normal text-emerald-700 dark:text-emerald-300 transition-colors hover:bg-emerald-500/20"
                >
                  <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {isTr
                      ? 'Token Yenile & Çerezli yt-dlp Devri'
                      : 'Refresh Token & Cookie yt-dlp Handoff'}
                  </span>
                </button>
              )}
            {isRateLimitErr && (
              <button
                type="button"
                disabled={!linkError.url.trim()}
                onClick={() =>
                  retryFailedLink(linkError.fromSniffer ? 'builtin' : undefined, true)
                }
                className="inline-flex min-h-[42px] max-w-full min-w-0 items-center gap-1.5 rounded-2xl border border-amber-500/55 bg-amber-500/16 px-3.5 py-2 text-left text-xs font-extrabold leading-snug break-normal text-amber-800 dark:text-amber-200 transition-colors hover:bg-amber-500/24 disabled:opacity-45"
              >
                <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {isTr ? '1× Yavaş Modda Tekrar Dene' : 'Retry in 1× Slow Mode'}
                </span>
              </button>
            )}
            {(isNativeApp() || !isYouTubeErr) && (
              <button
                type="button"
                disabled={!snifferTargetUrl}
                title={
                  !snifferTargetUrl
                    ? isTr
                      ? 'Önce geçerli bir bağlantı girin'
                      : 'Enter a valid URL first'
                    : undefined
                }
                onClick={() => openSnifferFromError(snifferTargetUrl, linkError.referer)}
                className="inline-flex min-h-[42px] max-w-full min-w-0 items-center gap-1.5 rounded-2xl border border-[var(--accent)]/50 bg-[var(--accent)]/14 px-3.5 py-2 text-left text-xs font-bold leading-snug break-normal text-[var(--accent-text)] transition-colors hover:bg-[var(--accent)]/20 disabled:opacity-45"
              >
                <Radar className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {activeTab === 'sniffer'
                    ? isTr
                      ? 'Tarayıcıyı Tekrar Aç & Yakala'
                      : 'Re-open Browser & Capture'
                    : isTr
                      ? 'Akış Avcısı (Tarayıcıda Aç & Yakala)'
                      : 'Stream Sniffer (Open & Capture)'}
                </span>
              </button>
            )}
            {candidateEngines.slice(0, 2).map((eng) => (
              <button
                key={eng.id}
                type="button"
                onClick={() => retryFailedLink(eng.id, isRateLimitErr)}
                className="inline-flex min-h-[42px] max-w-full min-w-0 items-center gap-1.5 rounded-2xl border border-[var(--accent)]/50 bg-[var(--accent)]/14 px-3.5 py-2 text-left text-xs font-bold leading-snug break-normal text-[var(--accent-text)] transition-colors hover:bg-[var(--accent)]/20"
              >
                <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                <span>{isTr ? eng.tr : eng.en}</span>
              </button>
            ))}
            {candidateEngines.length === 0 && !isRateLimitErr && (
              <button
                type="button"
                onClick={() => retryFailedLink(undefined, false)}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3.5 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
              >
                <RefreshCw className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                <span>{isTr ? 'Tekrar Dene' : 'Try Again'}</span>
              </button>
            )}
            {linkError.isInstagram && !showSubtitlesAndCookie && onChangePrefs && (
              <button
                type="button"
                onClick={() => {
                  onChangePrefs((p) => ({...p, expDlShowSubtitlesAndCookie: true}));
                  setFocusedProTool('meta');
                  setShowProOptions(true);
                }}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3.5 text-xs font-bold text-[var(--ink)] hover:border-[var(--accent)]"
              >
                <KeyRound className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                <span>{isTr ? 'Çerez Profilini Aç' : 'Open Cookie Profile'}</span>
              </button>
            )}
            {linkError.format !== 'thumbnail' && !linkError.fromSniffer && (
              <button
                type="button"
                onClick={() => {
                  setFormat('thumbnail');
                  retryFailedLink(undefined, false, 'thumbnail');
                }}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3.5 text-xs font-bold text-[var(--ink)] hover:border-[var(--accent)]"
              >
                <ImageIcon className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                <span>{isTr ? 'Kapak Görseli İndir' : 'Download Cover'}</span>
              </button>
            )}
            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3.5 text-xs font-bold text-[var(--ink)] hover:border-[var(--accent)]"
              >
                <Settings className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                <span>
                  {!hasCobaltUrl
                    ? isTr
                      ? 'Cobalt / Motor Ekle'
                      : 'Add Cobalt / Engine'
                    : isTr
                      ? 'İndirme Motorları'
                      : 'Download Engines'}
                </span>
              </button>
            )}
          </div>
          <p className="text-[11px] leading-relaxed text-[var(--muted)]">
            {isRateLimitErr
              ? isTr
                ? 'Yayın sunucusu ardışık istekleri geçici olarak sınırladı (429). 5-10 saniye bekleyip "1× Yavaş Modda Tekrar Dene"yi kullanabilir ya da oynatıcı sekmesinde süreli bağlantıyı yeniden yakalayabilirsin.'
                : 'The streaming host temporarily rate-limited requests (429). Wait 5-10 seconds and tap "Retry in 1× Slow Mode", or re-capture a fresh stream token in the browser.'
              : linkError.isInstagram
                ? isTr
                  ? 'Instagram bağlantıları bazen giriş doğrulaması ister. Ayarlar → İndirme Motorları üzerinden Cobalt sunucusu tanımlayabilir ya da çerez profiliyle tekrar deneyebilirsin.'
                  : 'Instagram often enforces login checks. Configure a Cobalt server in Settings → Download Engines, or retry with a cookie profile.'
                : isYouTubeErr
                  ? isNativeApp()
                    ? isTr
                      ? 'YouTube doğrulamalarında Android üzerinde NewPipe veya yt-dlp motorları en yüksek başarı oranını verir.'
                      : 'For YouTube bot checks on Android, NewPipe or yt-dlp provides the highest reliability.'
                    : isTr
                      ? 'Web önizlemesinde YouTube sunucu IP’sine bot doğrulaması uygulayabilir. Ayarlar → İndirme Motorları’ndan Cobalt sunucusu ekleyebilir, Kapak Görseli indirebilir ya da telefon ağından çalışan Android APK’yı (NewPipe / yt-dlp) kullanabilirsin.'
                      : 'In web preview, YouTube may challenge cloud server IPs. Add a Cobalt server in Settings → Download Engines, download Cover art, or use the Android APK (NewPipe / yt-dlp) on your phone network.'
                  : isTr
                    ? 'Ayarlar → İndirme Motorları bölümünden Cobalt, NewPipe veya yt-dlp ekleyerek engelli bağlantılarda otomatik yedekleme kullanabilirsin.'
                    : 'Configure Cobalt, NewPipe, or yt-dlp in Settings → Download Engines for automatic backup downloads.'}
          </p>
        </div>
      </div>
    );
  };

  if (simpleMode && !(advisorSnifferActive && activeTab === 'sniffer')) {
    const simpleFmt: 'video' | 'audio' | 'file' =
      format === 'file' ? 'file' : format === 'audio' ? 'audio' : 'video';
    return (
      <div className="mx-auto w-full max-w-lg overflow-x-hidden px-4 pb-36 pt-5 sm:px-6 lg:pb-12">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]"
            aria-label={t('Back', lang)}
          >
            <ArrowLeft className="h-4.5 w-4.5" />
          </button>
          <h2 className="truncate text-lg font-extrabold text-[var(--ink)]">
            {isTr ? 'Bağlantıdan İndir' : 'Download from Link'}
          </h2>
        </div>

        <MorphTabBar
          ariaLabel={isTr ? 'İndirici modları' : 'Downloader modes'}
          activeId="single"
          onChange={() => {}}
          alwaysShowLabels
          fullWidthOnDesktop
          className="mt-3.5"
          items={[
            {
              id: 'single',
              label: isTr ? 'Hızlı İndir' : 'Quick Download',
              Icon: Download,
            },
          ]}
        />

        <div className="mt-4 space-y-4 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5">
          <div>
            <label className="text-xs font-bold text-[var(--muted)]">
              {isTr ? 'Bağlantı' : 'Link'}
            </label>
            <div className="mt-2 flex min-h-[52px] items-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--inset)] pl-3.5 pr-1.5 transition-colors focus-within:border-[var(--accent)]">
              <Link2 className="h-4 w-4 shrink-0 text-[var(--muted)]" />
              <input
                type="url"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  if (linkError) onClearLinkError?.();
                }}
                placeholder={isTr ? 'Bağlantı adresi' : 'Media URL'}
                className="min-w-0 flex-1 bg-transparent text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none"
              />
              <button
                type="button"
                onClick={handlePasteSingle}
                className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
              >
                <Clipboard className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                <span>{isTr ? 'Yapıştır' : 'Paste'}</span>
              </button>
            </div>

            {pasteFeedback && (
              <p className="mt-2 px-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                {pasteFeedback}
              </p>
            )}

            {url.trim().length > 0 && !inputValidation.valid && (
              <div className="mt-2.5 flex items-center justify-between gap-2 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs">
                <p className="text-[11px] font-medium text-amber-800 dark:text-amber-200">
                  {inputValidation.reason === 'multi_url'
                    ? isTr
                      ? `${inputValidation.urls?.length || 2} bağlantı algılandı.`
                      : `${inputValidation.urls?.length || 2} links detected.`
                    : inputValidation.reason === 'unsupported_scheme'
                      ? isTr
                        ? 'Yalnızca http:// veya https:// bağlantıları desteklenir.'
                        : 'Only http:// and https:// links are supported.'
                      : isTr
                        ? 'Geçerli bir bağlantı adresi (ör. https://...) girin.'
                        : 'Enter a valid URL (e.g. https://...).'}
                </p>
              </div>
            )}

            {smartAnalysis && (
              <div className="mt-2.5 flex items-center gap-2.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                  style={{
                    backgroundColor: `${smartAnalysis.accentHex}1A`,
                    color: smartAnalysis.accentHex,
                  }}
                >
                  <SmartPlatformIcon platformId={smartAnalysis.platformId} className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-[var(--ink)]">
                    {smartAnalysis.platformName}
                    <span className="ml-1.5 font-normal text-[var(--muted)]">
                      · {isTr ? smartAnalysis.contentTypeTr : smartAnalysis.contentTypeEn}
                    </span>
                  </p>
                  {meta?.title && (
                    <p className="truncate text-[11px] text-[var(--muted)]">{meta.title}</p>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setFormat('video')}
              className={`flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl border px-2 text-xs font-bold transition-colors ${
                simpleFmt === 'video'
                  ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--ink)]'
                  : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
              }`}
            >
              <Film className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
              <span className="break-normal">Video</span>
            </button>
            <button
              type="button"
              onClick={() => setFormat('audio')}
              className={`flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl border px-2 text-xs font-bold transition-colors ${
                simpleFmt === 'audio'
                  ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--ink)]'
                  : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
              }`}
            >
              <Music className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
              <span className="break-normal">{isTr ? 'Ses' : 'Audio'}</span>
            </button>
            <button
              type="button"
              onClick={() => setFormat('file')}
              className={`flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl border px-2 text-xs font-bold transition-colors ${
                simpleFmt === 'file'
                  ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--ink)]'
                  : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
              }`}
            >
              <FileText className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
              <span className="break-normal">{isTr ? 'Dosya' : 'File'}</span>
            </button>
          </div>

          {linkError && (() => {
            const isSimpleRateLimit = /429|Too Many Requests|hız sınırı/i.test(linkError.message);
            return (
              <div
                id="morph-link-error-card"
                className="space-y-2.5 rounded-2xl border border-amber-500/35 bg-amber-500/8 p-3 text-xs"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-[var(--ink)]">
                      {isSimpleRateLimit
                        ? isTr
                          ? 'Sunucu hız sınırı aşıldı (HTTP 429)'
                          : 'Server rate limit exceeded (HTTP 429)'
                        : isTr
                          ? 'İndirme tamamlanamadı'
                          : 'Download could not complete'}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--muted)] break-words">
                      {linkError.message}
                    </p>
                  </div>
                  {onClearLinkError && (
                    <button
                      type="button"
                      onClick={onClearLinkError}
                      aria-label={isTr ? 'Kapat' : 'Dismiss'}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] hover:text-[var(--ink)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {isSimpleRateLimit && (
                    <button
                      type="button"
                      disabled={!linkError.url.trim()}
                      onClick={() =>
                        retryFailedLink(linkError.fromSniffer ? 'builtin' : undefined, true)
                      }
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-amber-500/55 bg-amber-500/16 px-3 text-xs font-extrabold text-amber-800 dark:text-amber-200 transition-colors hover:bg-amber-500/24 disabled:opacity-45"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>{isTr ? '1× Yavaş Modda Tekrar Dene' : 'Retry 1× Slow Mode'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!linkError.url.trim()}
                    title={
                      !linkError.url.trim()
                        ? isTr
                          ? 'Önce geçerli bir bağlantı girin'
                          : 'Enter a valid URL first'
                        : undefined
                    }
                    onClick={() =>
                      openSnifferFromError(
                        linkError.fromSniffer && linkError.referer ? linkError.referer : linkError.url,
                        linkError.referer
                      )
                    }
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--accent)]/50 bg-[var(--accent)]/14 px-3 text-xs font-bold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent)]/20 disabled:opacity-45"
                  >
                    <Radar className="h-3.5 w-3.5" />
                    <span>
                      {isTr ? 'Akış Avcısı (Tarayıcıda Aç & Yakala)' : 'Stream Sniffer (Open & Capture)'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={!isNativeApp() || !linkError.url.trim()}
                    title={
                      !isNativeApp()
                        ? isTr
                          ? 'yt-dlp Yerel Motor yalnızca Android APK içinde çalışır'
                          : 'yt-dlp Local Engine requires the Android APK'
                        : undefined
                    }
                    onClick={() => retryFailedLink('ytdlp_native', isSimpleRateLimit)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)] disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                    <span>
                      {isNativeApp()
                        ? isTr
                          ? 'yt-dlp Yerel Motor ile Dene'
                          : 'Try with yt-dlp Local Engine'
                        : isTr
                          ? 'yt-dlp Yerel Motor (Android APK gerektirir)'
                          : 'yt-dlp Local Engine (Android APK required)'}
                    </span>
                  </button>
                </div>
              </div>
            );
          })()}

          <button
            type="button"
            disabled={!inputValidation.valid}
            onClick={() =>
              triggerSingleDownload(
                'none',
                simpleFmt,
                simpleFmt === 'audio' ? 'mp3_320' : '1080p'
              )
            }
            className="morph-accent-btn flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl text-sm font-extrabold shadow-sm disabled:opacity-45"
          >
            <Download className="h-4.5 w-4.5" />
            <span>{isTr ? 'İndir' : 'Download'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const target = url.trim();
              if (target) setSnifferInput(target);
              setAdvisorSnifferActive(true);
              setActiveTab('sniffer');
              if (target || !isNativeApp()) {
                void handleInAppBrowserSniff(target);
              }
            }}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-4 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-text)]"
          >
            <Radar className="h-4 w-4 text-[var(--accent-text)]" />
            <span className="break-normal">
              {isTr ? 'Tarayıcıda Aç & Video Yakala' : 'Open Browser & Grab Video'}
            </span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-2xl overflow-x-hidden px-4 pb-36 pt-4 sm:px-6 lg:pb-12">
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
          aria-label={t('Back', lang)}
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="break-normal text-[15px] font-extrabold leading-tight tracking-tight text-[var(--ink)] sm:text-[17px]">
            {isTr ? 'Bağlantı İndirici' : 'Link Downloader'}
          </h2>
          <p className="truncate text-[11px] font-medium text-[var(--muted)]">
            {isProDownloader
              ? isTr
                ? 'Gelişmiş mod'
                : 'Advanced mode'
              : anyCustomProActive
                ? isTr
                  ? 'Özelleştirilmiş mod'
                  : 'Custom mode'
                : isTr
                  ? 'Video, ses ve kapak'
                  : 'Video, audio & cover'}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {!simpleMode && (
            <button
              type="button"
              onClick={() => setShowExtrasDrawer(true)}
              className="flex h-[42px] w-[42px] items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
              aria-label={isTr ? 'Kurtarma, Çerez & Kurallar' : 'Recovery, Cookies & Rules'}
              title={isTr ? 'Kurtarma, Çerez & Kurallar' : 'Recovery, Cookies & Rules'}
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>
          )}
          {!simpleMode && showHistoryBtn && (
            <button
              type="button"
              onClick={() => {
                setHistory(loadDownloadHistory());
                setShowHistory((v) => !v);
              }}
              className={`flex h-[42px] items-center gap-1 rounded-xl border px-2.5 text-xs font-bold transition-colors sm:gap-1.5 sm:px-3 ${
                showHistory
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)]'
                  : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]'
              }`}
              aria-label={isTr ? 'Geçmiş' : 'History'}
            >
              <History className={`h-4 w-4 ${showHistory ? 'text-[var(--accent)]' : ''}`} />
              <span className="hidden sm:inline">{isTr ? 'Geçmiş' : 'History'}</span>
              {history.length > 0 && (
                <span className="font-mono-num text-[11px] opacity-80">{history.length}</span>
              )}
            </button>
          )}
          {onOpenDownloads && (
            <button
              type="button"
              onClick={onOpenDownloads}
              aria-label={isTr ? 'İndirilenler' : 'Downloads'}
              title={isTr ? 'İndirilenler' : 'Downloads'}
              className="flex h-[42px] w-[42px] items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
            >
              <FolderDown className="h-4 w-4 text-[var(--accent-text)]" />
            </button>
          )}
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label={t('Settings', lang)}
              title={isTr ? 'İndirme Ayarları' : 'Download Settings'}
              className="flex h-[42px] w-[42px] items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)]"
            >
              <Settings className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Expanding Mode Rail — Renders dynamically based on enabled tabs (Queue / Stream Sniffer) */}
      {(() => {
        const modeTabs = [
          {
            id: 'single' as const,
            icon: Download,
            fullTr: 'Hızlı İndir',
            fullEn: 'Quick Download',
            count: 0,
          },
          ...(showQueueTab
            ? [
                {
                  id: 'queue' as const,
                  icon: ListVideo,
                  fullTr: 'Kuyruk',
                  fullEn: 'Queue',
                  count: queue.length,
                },
              ]
            : []),
          ...(showSnifferTab || advisorSnifferActive
            ? [
                {
                  id: 'sniffer' as const,
                  icon: Radar,
                  fullTr: 'Akış Avcısı',
                  fullEn: 'Stream Sniffer',
                  count: 0,
                },
              ]
            : []),
        ];
        return (
          <MorphTabBar<DownloaderTab>
            ariaLabel={isTr ? 'İndirici modları' : 'Downloader modes'}
            activeId={activeTab}
            onChange={setActiveTab}
            alwaysShowLabels
            fullWidthOnDesktop
            className="mt-3.5"
            items={modeTabs.map((tab) => ({
              id: tab.id,
              label: isTr ? tab.fullTr : tab.fullEn,
              Icon: tab.icon,
              badge: tab.count > 0 ? tab.count : undefined,
            }))}
          />
        );
      })()}

      {/* Live Background Queue Summary Strip (visible across Quick Download, Queue, and Sniffer tabs) */}
      {showQueueTab && (
        <DownloadQueueBanner
          queueSnap={queueSnap}
          lang={lang}
          isOnQueueTab={activeTab === 'queue'}
          onOpenQueueTab={() => setActiveTab('queue')}
          onCancelAll={() => onCancelQueue?.()}
        />
      )}

      {/* Collapsible History Drawer */}
      {showHistory && (
        <div className="mt-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3.5">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-bold text-[var(--ink)]">
              {isTr ? 'Son İndirilen Bağlantılar' : 'Recent Download History'}
            </span>
            {history.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  clearDownloadHistory();
                  setHistory([]);
                }}
                className="inline-flex min-h-[36px] items-center rounded-lg px-2 text-[11px] font-semibold text-[var(--danger)] hover:underline"
              >
                {isTr ? 'Temizle' : 'Clear'}
              </button>
            )}
          </div>
          {history.length === 0 ? (
            <p className="py-2 text-xs text-[var(--muted)]">
              {isTr ? 'Henüz indirme geçmişi yok.' : 'No download history yet.'}
            </p>
          ) : (
            <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
              {history.map((h) => (
                <div
                  key={h.id}
                  className="flex items-center gap-2.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 py-2"
                >
                  {h.thumbnailUrl ? (
                    <img
                      src={h.thumbnailUrl}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="h-9 w-14 shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <div className="flex h-9 w-14 shrink-0 items-center justify-center rounded-lg bg-[var(--surface)] text-[var(--muted)]">
                      <Globe className="h-4 w-4" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-xs font-semibold text-[var(--ink)]">{h.title}</p>
                      {h.status === 'downloading' ? (
                        <span className="shrink-0 text-[10px] font-bold text-[var(--accent-text)]">
                          {isTr ? '· İndiriliyor…' : '· Downloading…'}
                        </span>
                      ) : h.status === 'failed' ? (
                        <span className="shrink-0 text-[10px] font-bold text-amber-700 dark:text-amber-400">
                          {isTr ? '· Başarısız' : '· Failed'}
                        </span>
                      ) : h.status === 'cancelled' ? (
                        <span className="shrink-0 text-[10px] font-semibold text-[var(--muted)]">
                          {isTr ? '· İptal' : '· Cancelled'}
                        </span>
                      ) : (
                        <span className="shrink-0 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">✓</span>
                      )}
                    </div>
                    <p className="truncate text-[10px] text-[var(--muted)]">
                      {h.platform} ·{' '}
                      {h.format === 'thumbnail'
                        ? isTr
                          ? 'GÖRSEL'
                          : 'IMAGE'
                        : h.format === 'file'
                          ? isTr
                            ? 'DOSYA'
                            : 'FILE'
                          : h.format.toUpperCase()}
                      {h.format !== 'thumbnail' && h.format !== 'file' && h.quality ? ` (${h.quality})` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setUrl(h.url);
                      setActiveTab('single');
                      setShowHistory(false);
                    }}
                    className="min-h-[36px] rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2.5 text-[11px] font-bold text-[var(--accent-text)]"
                  >
                    {isTr ? 'Yükle' : 'Load'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 1: SINGLE DOWNLOADER ==================== */}
      {activeTab === 'single' && (
        <div className="mt-3.5 space-y-3.5">
          {/* Primary Hero Download Deck — Input + Format + Quality + CTA all above the fold */}
          <div className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4">
            {/* Unified Address Input Bar */}
            <label htmlFor="morph-link-input" className="sr-only">
              {isTr ? 'Medya bağlantısı' : 'Media link'}
            </label>
            <div className="flex min-h-[52px] items-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--inset)] pl-3.5 pr-1.5 transition-colors focus-within:border-[var(--accent)]">
              <Link2 className="h-4 w-4 shrink-0 text-[var(--muted)]" />
              <input
                id="morph-link-input"
                type="url"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  if (linkError) onClearLinkError?.();
                }}
                placeholder={isTr ? 'Bağlantı adresi' : 'Media URL'}
                className="min-w-0 flex-1 bg-transparent text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none"
              />
              {url.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setUrl('');
                    onClearLinkError?.();
                  }}
                  aria-label={isTr ? 'Temizle' : 'Clear'}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--ink)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={handlePasteSingle}
                className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)] active:scale-[0.98]"
                title={isTr ? 'Panodan Yapıştır' : 'Paste'}
              >
                <Clipboard className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                <span>{isTr ? 'Yapıştır' : 'Paste'}</span>
              </button>
            </div>

            {pasteFeedback && (
              <p className="mt-2 px-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                {pasteFeedback}
              </p>
            )}

            {playlistNotice && (
              <p className="mt-2 px-1 text-[11px] font-medium text-[var(--accent-text)]">
                {playlistNotice}
              </p>
            )}

            {/* Inline Single-URL Validation & Multi-URL Queue Redirect */}
            {url.trim().length > 0 && !inputValidation.valid && (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-500/35 bg-amber-500/8 px-3 py-2 text-xs">
                <div className="flex min-w-0 items-center gap-2">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
                  <span className="text-[11px] font-medium text-amber-800 dark:text-amber-200">
                    {inputValidation.reason === 'multi_url'
                      ? isTr
                        ? `${inputValidation.urls?.length || 2} bağlantı algılandı — tekli alanda birden fazla link var.`
                        : `${inputValidation.urls?.length || 2} links pasted in single URL field.`
                      : inputValidation.reason === 'unsupported_scheme'
                        ? isTr
                          ? 'Desteklenmeyen bağlantı şeması. Yalnızca http:// veya https:// desteklenir.'
                          : 'Unsupported URL scheme. Only http:// or https:// links are supported.'
                        : isTr
                          ? 'Geçersiz bağlantı biçimi. Tam bir web adresi (ör. https://...) yapıştır.'
                          : 'Malformed URL. Paste a valid web link (e.g. https://...).'}
                  </span>
                </div>
                {inputValidation.reason === 'multi_url' && inputValidation.urls && (
                  <button
                    type="button"
                    onClick={() => moveMultiPastedUrlsToQueue(inputValidation.urls || [])}
                    className="min-h-[34px] shrink-0 rounded-xl border border-[var(--accent)]/60 bg-[var(--accent-soft)] px-3 text-[11px] font-bold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent)]/25"
                  >
                    {isTr
                      ? `Kuyruğa Aktar (${inputValidation.urls.length})`
                      : `Move to Queue (${inputValidation.urls.length})`}
                  </button>
                )}
              </div>
            )}

            {/* Quiet monochrome platform icons when input is empty */}
            {!url.trim() && smartDetectEnabled && showSupportedIcons && (
              <div className="mt-2.5 flex items-center justify-around px-2 text-[var(--muted)] opacity-55">
                {SUPPORTED_PREVIEW_PLATFORMS.map((p) => (
                  <span key={p.id} title={p.label} className="inline-flex items-center">
                    <SmartPlatformIcon platformId={p.id} className="h-3.5 w-3.5" />
                  </span>
                ))}
              </div>
            )}

            {/* Smart Platform & Content Preview (clean unboxed metadata, zero pills) */}
            {smartAnalysis && (
              <div
                className="mt-3 rounded-2xl border bg-[var(--inset)] p-3 transition-colors"
                style={{borderColor: `${smartAnalysis.accentHex}38`}}
              >
                <div className="flex items-center gap-3">
                  {meta?.thumbnailUrl && !thumbFailed ? (
                    <div className="relative h-14 w-20 shrink-0 overflow-hidden rounded-xl bg-black/25">
                      <img
                        src={meta.thumbnailUrl}
                        alt={meta.title}
                        referrerPolicy="no-referrer"
                        onError={() => setThumbFailed(true)}
                        className="h-full w-full object-cover"
                      />
                      <span
                        className="absolute bottom-1 right-1 flex h-6 w-6 items-center justify-center rounded-lg shadow-sm"
                        style={{
                          backgroundColor: `${smartAnalysis.accentHex}EB`,
                          color: smartAnalysis.platformId === 'tiktok' ? '#09090B' : '#FFFFFF',
                        }}
                      >
                        <SmartPlatformIcon platformId={smartAnalysis.platformId} className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  ) : (
                    <div
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
                      style={{
                        backgroundColor: `${smartAnalysis.accentHex}1C`,
                        color: smartAnalysis.accentHex,
                      }}
                    >
                      {metaLoading ? (
                        <Loader2 className="h-5 w-5 animate-spin" />
                      ) : (
                        <SmartPlatformIcon platformId={smartAnalysis.platformId} className="h-5 w-5" />
                      )}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="font-extrabold text-[var(--ink)]">{smartAnalysis.platformName}</span>
                      <span className="text-[var(--muted)]" aria-hidden="true">·</span>
                      <span
                        className="inline-flex items-center gap-1 font-semibold"
                        style={{color: smartAnalysis.accentHex}}
                      >
                        {renderContentKindIcon(smartAnalysis.contentKind, 'h-3.5 w-3.5')}
                        <span>{isTr ? smartAnalysis.contentTypeTr : smartAnalysis.contentTypeEn}</span>
                      </span>
                    </div>

                    {meta?.title ? (
                      <LongPressTruncatedText
                        as="p"
                        lang={lang}
                        text={meta.title}
                        className="mt-0.5 line-clamp-1 text-xs font-medium text-[var(--ink)]"
                      />
                    ) : (
                      <p className="mt-0.5 text-xs font-medium text-[var(--ink)]">
                        {metaLoading
                          ? isTr
                            ? 'Bilgi alınıyor…'
                            : 'Loading info…'
                          : isTr
                            ? 'İçerik bilgisi alınamadı'
                            : 'Metadata unavailable'}
                      </p>
                    )}

                    {(meta?.author || meta?.durationSec) && (
                      <p className="mt-0.5 truncate text-[11px] text-[var(--muted)]">
                        {meta?.author ? meta.author : ''}
                        {meta?.author && meta?.durationSec ? ' · ' : ''}
                        {meta?.durationSec ? (
                          <span className="font-mono-num">{fmtSec(meta.durationSec)}</span>
                        ) : null}
                      </p>
                    )}
                  </div>
                </div>

                {(smartAnalysis.hintTr || smartAnalysis.hintEn) && (
                  <p className="mt-2.5 border-t border-[var(--line)]/60 pt-2 text-[11px] leading-snug text-[var(--muted)]">
                    {isTr ? smartAnalysis.hintTr : smartAnalysis.hintEn}
                  </p>
                )}
              </div>
            )}

            {/* D-05: Multi-Image Gallery / Carousel Batch Picker + ZIP & Caption Export */}
            {isGalleryCandidateUrl && (
              <div className="mt-2.5 space-y-2.5">
                <button
                  type="button"
                  disabled={carouselScanning}
                  onClick={() => void handleScanCarousel()}
                  className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)] disabled:opacity-50"
                >
                  {carouselScanning ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-text)]" />
                  ) : (
                    <ImageIcon className="h-4 w-4 text-[var(--accent-text)]" />
                  )}
                  <span>
                    {carouselScanning
                      ? isTr
                        ? 'Galeri / Karusel taranıyor…'
                        : 'Scanning Gallery / Carousel…'
                      : carouselItems.length > 0
                        ? isTr
                          ? `Galeri / Karusel Yeniden Tara (${carouselItems.length})`
                          : `Rescan Gallery / Carousel (${carouselItems.length})`
                        : isTr
                          ? 'Galeri / Karusel Tara'
                          : 'Scan Gallery / Carousel'}
                  </span>
                </button>

                {carouselNotice && (
                  <p className="px-1 text-[11px] font-medium text-[var(--accent-text)]">
                    {carouselNotice}
                  </p>
                )}

                {carouselItems.length > 0 && (
                  <div className="space-y-2.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[var(--ink)]">
                        {isTr
                          ? `Galeri Seçici · ${carouselSelectedUrls.size}/${carouselItems.length}`
                          : `Gallery Picker · ${carouselSelectedUrls.size}/${carouselItems.length}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (carouselSelectedUrls.size === carouselItems.length) {
                            setCarouselSelectedUrls(new Set());
                          } else {
                            setCarouselSelectedUrls(new Set(carouselItems.map((it) => it.url)));
                          }
                        }}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-bold text-[var(--ink)] hover:border-[var(--accent)]"
                      >
                        {carouselSelectedUrls.size === carouselItems.length ? (
                          <CheckSquare className="h-3.5 w-3.5 text-[var(--accent)]" />
                        ) : (
                          <Square className="h-3.5 w-3.5 text-[var(--muted)]" />
                        )}
                        <span>
                          {carouselSelectedUrls.size === carouselItems.length
                            ? isTr
                              ? 'Seçimi Temizle'
                              : 'Clear All'
                            : isTr
                              ? 'Tümünü Seç'
                              : 'Select All'}
                        </span>
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
                      {carouselItems.map((item, idx) => {
                        const selected = carouselSelectedUrls.has(item.url);
                        return (
                          <button
                            key={item.url}
                            type="button"
                            aria-pressed={selected}
                            onClick={() =>
                              setCarouselSelectedUrls((prev) => {
                                const next = new Set(prev);
                                if (next.has(item.url)) next.delete(item.url);
                                else next.add(item.url);
                                return next;
                              })
                            }
                            className={`group relative aspect-square overflow-hidden rounded-xl border text-left transition-all ${
                              selected
                                ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/35'
                                : 'border-[var(--line)] opacity-70 hover:opacity-100'
                            }`}
                          >
                            {item.thumbnail ? (
                              <img
                                src={item.thumbnail}
                                alt={item.label}
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full flex-col items-center justify-center bg-[var(--surface)] text-[var(--muted)]">
                                {item.kind === 'video' ? (
                                  <Film className="h-5 w-5" />
                                ) : (
                                  <ImageIcon className="h-5 w-5" />
                                )}
                                <span className="mt-1 text-[10px] font-bold">#{idx + 1}</span>
                              </div>
                            )}
                            <span
                              className={`absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-md border text-[10px] font-bold shadow-sm ${
                                selected
                                  ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                                  : 'border-white/50 bg-black/55 text-white'
                              }`}
                            >
                              {selected ? <Check className="h-3 w-3" /> : idx + 1}
                            </span>
                            <span className="absolute bottom-1 left-1 rounded bg-black/65 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                              {item.kind === 'video' ? 'VID' : 'IMG'}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <button
                        type="button"
                        disabled={carouselSelectedUrls.size === 0}
                        onClick={() => void handleAddCarouselToQueue()}
                        className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)] disabled:opacity-45"
                      >
                        <ListVideo className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                        <span className="break-normal">
                          {isTr ? 'Seçilenleri Kuyruğa Ekle' : 'Add Selected to Queue'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={carouselSelectedUrls.size === 0 || carouselZipping}
                        onClick={() => void handleDownloadCarouselZip()}
                        className="morph-accent-btn flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold disabled:opacity-45"
                      >
                        {carouselZipping ? (
                          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                        ) : (
                          <Archive className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span className="break-normal">
                          {carouselZipping
                            ? isTr
                              ? 'ZIP Hazırlanıyor…'
                              : 'Building ZIP…'
                            : isTr
                              ? 'ZIP + Açıklama (.txt) İndir'
                              : 'Download ZIP + Caption (.txt)'}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Fixed Format Selector Grid — Uniform button sizes with always-visible labels */}
            <div className="mt-3 grid w-full grid-cols-2 gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)]/75 p-1 sm:grid-cols-4">
              {(
                [
                  {id: 'video' as const, icon: Film, fullTr: 'Video', fullEn: 'Video'},
                  {id: 'audio' as const, icon: Music, fullTr: 'Ses / MP3', fullEn: 'Audio / MP3'},
                  {id: 'thumbnail' as const, icon: ImageIcon, fullTr: 'Kapak Görseli', fullEn: 'Cover Art'},
                  {id: 'file' as const, icon: FileText, fullTr: 'Dosya', fullEn: 'File'},
                ] as const
              ).map((f) => {
                const Icon = f.icon;
                const isAllowed = !smartAnalysis?.allowedFormats || smartAnalysis.allowedFormats.includes(f.id);
                const active = isAllowed && format === f.id;
                const fullLabel = isTr ? f.fullTr : f.fullEn;
                return (
                  <button
                    key={f.id}
                    type="button"
                    disabled={!isAllowed}
                    aria-pressed={active}
                    aria-disabled={!isAllowed}
                    aria-label={fullLabel}
                    title={fullLabel}
                    onClick={() => {
                      if (isAllowed) setFormat(f.id);
                    }}
                    className={`flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border px-2.5 text-xs font-bold transition-colors ${
                      !isAllowed
                        ? 'cursor-not-allowed border-transparent bg-transparent text-[var(--muted)]/40 opacity-45'
                        : active
                          ? 'border-[var(--accent)]/70 bg-[var(--accent-soft)] text-[var(--ink)] shadow-sm active:scale-[0.98]'
                          : 'border-transparent bg-transparent text-[var(--muted)] hover:bg-[var(--surface)]/50 hover:text-[var(--ink)] active:scale-[0.98]'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${active ? 'text-[var(--accent)]' : ''}`}
                    />
                    <span className="whitespace-nowrap break-normal">{fullLabel}</span>
                  </button>
                );
              })}
            </div>

            {/* Quality & Size Selector (honest source/duration breakdown) */}
            {(() => {
              const emptyQualityStyle = prefs?.expDlEmptyQualityStyle ?? 'change';
              const isEmptyLink = !inputValidation.valid;
              if (format === 'thumbnail' || format === 'file') return null;
              if (isEmptyLink && emptyQualityStyle === 'hide_until_link') return null;

              if (smartAnalysis?.fixedSourceQuality) {
                return (
                  <div className="mt-2.5 flex min-h-[50px] items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-[var(--muted)]">
                        {isTr ? 'Kaynak kalitesi' : 'Source quality'}
                      </p>
                      <p className="mt-0.5 whitespace-nowrap text-xs font-bold text-[var(--ink)]">
                        {isTr
                          ? 'Doğrudan dosya · özgün kalite'
                          : 'Direct media · original quality'}
                      </p>
                    </div>
                    <span className="font-mono-num shrink-0 text-xs font-bold text-[var(--accent-text)]">
                      {hasExactSize && meta?.directBytes
                        ? formatBytes(meta.directBytes)
                        : isTr
                          ? 'Özgün'
                          : 'Original'}
                    </span>
                  </div>
                );
              }

              if (qualitySheetEnabled) {
                const emptyLeftTitle =
                  emptyQualityStyle === 'default_badge'
                    ? isTr
                      ? 'Kalite seçimi'
                      : 'Quality selection'
                    : isTr
                      ? 'Varsayılan kalite'
                      : 'Default quality';
                const emptyRightLabel =
                  emptyQualityStyle === 'minimal'
                    ? null
                    : emptyQualityStyle === 'default_badge'
                      ? isTr
                        ? 'Varsayılan'
                        : 'Default'
                      : isTr
                        ? 'Değiştir'
                        : 'Change';

                return (
                  <button
                    type="button"
                    disabled={format === 'video' && metaLoading && !(meta?.videoFormats && meta.videoFormats.length > 0)}
                    onClick={() => setQualitySheetOpen(true)}
                    className="mt-2.5 flex min-h-[52px] w-full items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2 text-left transition-colors hover:border-[var(--accent)]/60 active:scale-[0.99] disabled:opacity-80"
                  >
                    {format === 'video' && metaLoading && !(meta?.videoFormats && meta.videoFormats.length > 0) ? (
                      <>
                        <div className="min-w-0">
                          <p className="text-[11px] font-medium text-[var(--muted)]">
                            {isTr ? 'Kalite seçenekleri' : 'Quality options'}
                          </p>
                          <p className="mt-0.5 truncate text-xs font-bold text-[var(--ink)]">
                            {isTr ? 'Kaliteler taranıyor…' : 'Scanning qualities…'}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-text)]" />
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="min-w-0">
                          <p className="text-[11px] font-medium text-[var(--muted)]">
                            {isEmptyLink
                              ? emptyLeftTitle
                              : hasExactSize
                                ? isTr
                                  ? 'Dosya boyutu (sunucu)'
                                  : 'File size (server)'
                                : hasDurationEstimate
                                  ? isTr
                                    ? 'Kalite ve tahmini boyut'
                                    : 'Quality & estimated size'
                                  : metaLoading
                                    ? isTr
                                      ? 'Kalite seçimi (süre bekleniyor)'
                                      : 'Quality (checking duration…)'
                                    : isTr
                                      ? 'Kalite seçimi'
                                      : 'Quality selection'}
                          </p>
                          <p className="mt-0.5 truncate text-xs font-bold text-[var(--ink)]">
                            {selectedQualityInfo.label}
                            <span className="ml-1.5 font-normal text-[var(--muted)]">
                              · {selectedQualityInfo.codec}
                            </span>
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {isEmptyLink ? (
                            emptyRightLabel ? (
                              <span
                                className={`text-xs font-semibold ${
                                  emptyQualityStyle === 'change'
                                    ? 'text-[var(--accent-text)]'
                                    : 'text-[var(--muted)]'
                                }`}
                              >
                                {emptyRightLabel}
                              </span>
                            ) : null
                          ) : (
                            <span className="font-mono-num text-xs font-bold text-[var(--accent-text)]">
                              {hasExactSize && meta?.directBytes
                                ? formatBytes(meta.directBytes)
                                : hasDurationEstimate && estimatedBytes > 0
                                  ? `~${formatBytes(estimatedBytes)}`
                                  : isTr
                                    ? 'Boyut belirsiz'
                                    : 'Size unknown'}
                            </span>
                          )}
                          <ChevronRight className="h-4 w-4 text-[var(--muted)]" />
                        </div>
                      </>
                    )}
                  </button>
                );
              }

              return (
                <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                  {qualityChoices.map((q) => {
                    const active = quality === q.id;
                    const est =
                      meta?.durationSec && meta.durationSec > 0
                        ? estimateSizeByQuality(q.id, meta.durationSec)
                        : 0;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => setQuality(q.id)}
                        className={`flex min-h-[46px] flex-col justify-center rounded-xl border px-3 py-1.5 text-left transition-colors ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)]'
                            : 'border-[var(--line)] bg-[var(--inset)] text-[var(--ink)] hover:border-[var(--accent)]/40'
                        }`}
                      >
                        <span className="truncate text-xs font-bold">{q.label}</span>
                        <span className="font-mono-num truncate text-[10.5px] text-[var(--muted)]">
                          {est > 0 ? `${q.codec} · ~${formatBytes(est)}` : q.codec}
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })()}

            {/* Primary Focal CTA — Always Visible Above the Fold */}
            <div className="mt-3.5 space-y-2">
              {duplicateHistoryEntry && (
                <div className="flex items-center gap-2 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11.5px] text-amber-900 dark:border-amber-400/30 dark:bg-amber-500/12 dark:text-amber-200">
                  <History className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <span className="font-bold">
                      {isTr ? 'Bu bağlantı daha önce indirildi' : 'This link was already downloaded'}
                    </span>
                    {(duplicateHistoryEntry.title || duplicateHistoryEntry.createdAt) && (
                      <p className="mt-0.5 truncate text-[10.5px] opacity-85">
                        {duplicateHistoryEntry.title}
                        {duplicateHistoryEntry.createdAt
                          ? ` · ${formatShortHistoryDate(duplicateHistoryEntry.createdAt, isTr)}`
                          : ''}
                      </p>
                    )}
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={!inputValidation.valid || (showTrimTool && trimEnabled && format !== 'thumbnail' && format !== 'file' && trimAnalysis.invalid)}
                onClick={() => triggerSingleDownload('none')}
                className="morph-accent-btn flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl text-sm font-extrabold shadow-md transition-transform active:scale-[0.99] disabled:opacity-45"
              >
                <Download className="h-4.5 w-4.5" />
                <span className="break-normal">
                  {!inputValidation.valid
                    ? isTr
                      ? 'İndir'
                      : 'Download'
                    : format === 'thumbnail'
                      ? isTr
                        ? 'Kapak İndir'
                        : 'Download Cover'
                      : format === 'file'
                        ? isTr
                          ? 'Dosyayı İndir'
                          : 'Download File'
                        : smartAnalysis?.fixedSourceQuality
                          ? isTr
                            ? 'İndir · Kaynak Kalite'
                            : 'Download · Source'
                          : format === 'video' && metaLoading && !(meta?.videoFormats && meta.videoFormats.length > 0)
                            ? isTr
                              ? 'İndir'
                              : 'Download'
                            : isTr
                              ? `İndir · ${selectedQualityInfo.shortLabel}`
                              : `Download · ${selectedQualityInfo.shortLabel}`}
                </span>
              </button>

              {duplicateConfirmPending && duplicateHistoryEntry && (
                <div
                  role="alert"
                  className="space-y-2 rounded-2xl border border-amber-500/45 bg-[var(--inset)] p-3 text-xs text-[var(--ink)]"
                >
                  <p className="break-normal font-semibold leading-snug">
                    {isTr
                      ? 'Bu dosya zaten indirildi. Yeni kopya (2) olarak indirilsin mi?'
                      : 'This file was already downloaded. Download again as a new copy (2)?'}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const pending = duplicateConfirmPending;
                        const normalizedForDup = normalizeUrlForDuplicateCheck(
                          inputValidation.normalizedUrl || smartAnalysis?.normalizedUrl || url
                        );
                        setDuplicateConfirmedUrl(normalizedForDup);
                        setDuplicateConfirmPending(null);
                        triggerSingleDownload(
                          pending.postAction ?? 'none',
                          pending.format,
                          pending.quality,
                          pending.engine,
                          true
                        );
                      }}
                      className="morph-accent-btn flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold"
                    >
                      <Download className="h-3.5 w-3.5 shrink-0" />
                      <span>{isTr ? 'Yine de İndir' : 'Download Anyway'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDuplicateConfirmPending(null)}
                      className="flex min-h-[42px] items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 text-xs font-bold text-[var(--muted)] transition-colors hover:border-[var(--accent)]/50 hover:text-[var(--ink)]"
                    >
                      {isTr ? 'İptal' : 'Cancel'}
                    </button>
                  </div>
                </div>
              )}

              {showStudioHandoff && (
                <div className="grid grid-cols-1 gap-2 min-[340px]:grid-cols-2">
                  <button
                    type="button"
                    disabled={!inputValidation.valid || (showTrimTool && trimEnabled && format !== 'thumbnail' && format !== 'file' && trimAnalysis.invalid)}
                    onClick={() => triggerSingleDownload('video_editor')}
                    className="flex min-h-[42px] min-w-0 items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 py-2 text-center text-[11.5px] font-bold leading-tight break-normal text-[var(--ink)] transition-colors hover:border-[var(--accent)] disabled:opacity-40"
                  >
                    <Wand2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                    <span>{isTr ? 'Video Editöre' : 'To Video Editor'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!inputValidation.valid || (showTrimTool && trimEnabled && format !== 'thumbnail' && format !== 'file' && trimAnalysis.invalid)}
                    onClick={() => triggerSingleDownload('audio_studio')}
                    className="flex min-h-[42px] min-w-0 items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 py-2 text-center text-[11.5px] font-bold leading-tight break-normal text-[var(--ink)] transition-colors hover:border-[var(--accent)] disabled:opacity-40"
                  >
                    <Music className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                    <span>{isTr ? 'Ses Stüdyosuna' : 'To Audio Studio'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Resumable Partial Downloads (.morphpart) Manager on Android APK */}
          {isNativeApp() && partialDownloads.length > 0 && (
            <div className="space-y-3 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-xs font-extrabold text-[var(--ink)]">
                    {isTr ? 'Yarım Kalan İndirmeler' : 'Partial Downloads'}{' '}
                    <span className="font-mono-num text-[var(--accent-text)]">
                      ({partialDownloads.length})
                    </span>
                  </h3>
                  <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                    {isTr
                      ? 'Kesilen indirmeleri kaldığı bayttan sürdür veya sil.'
                      : 'Resume interrupted disk transfers from their saved checkpoint or delete them.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void refreshPartialDownloads()}
                  disabled={loadingPartials}
                  aria-label={isTr ? 'Yenile' : 'Refresh'}
                  className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--ink)] disabled:opacity-50"
                >
                  <RefreshCw className={`h-4 w-4 ${loadingPartials ? 'animate-spin' : ''}`} />
                </button>
              </div>

              <div className="space-y-2.5">
                {partialDownloads.map((p) => {
                  const pct =
                    p.totalBytes > 0
                      ? Math.min(99, Math.max(1, Math.round((p.downloadedBytes / p.totalBytes) * 100)))
                      : 0;
                  const resumeFmt: 'video' | 'audio' | 'file' = p.mimeType?.startsWith('audio/')
                    ? 'audio'
                    : p.mimeType?.startsWith('video/')
                      ? 'video'
                      : 'file';
                  return (
                    <div
                      key={p.hashKey}
                      className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <LongPressTruncatedText
                            as="p"
                            lang={lang}
                            text={p.fileName}
                            className="truncate text-xs font-bold text-[var(--ink)]"
                          />
                          <p className="mt-0.5 truncate font-mono text-[10px] text-[var(--muted)]">
                            {p.url}
                          </p>
                        </div>
                        <span className="font-mono-num shrink-0 text-[11px] font-bold text-[var(--accent-text)]">
                          {p.totalBytes > 0
                            ? `${formatBytes(p.downloadedBytes)} / ${formatBytes(p.totalBytes)} · %${pct}`
                            : formatBytes(p.downloadedBytes)}
                        </span>
                      </div>

                      {p.totalBytes > 0 && (
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface)]">
                          <div
                            className="h-full rounded-full bg-[var(--accent)] transition-all"
                            style={{width: `${pct}%`}}
                          />
                        </div>
                      )}

                      <div className="mt-2.5 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setUrl(p.url);
                            setFormat(resumeFmt);
                            recordHistoryEntry({
                              url: p.url,
                              title: p.fileName || p.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 64),
                              platform: detectPlatformFromUrl(p.referer || p.url).platform,
                              format: resumeFmt,
                              quality: '',
                            });
                            void Promise.resolve(
                              onRun(p.url, {
                                format: resumeFmt,
                                engine: 'builtin',
                                ...(p.referer ? {referer: p.referer} : {}),
                              })
                            ).finally(() => {
                              void refreshPartialDownloads();
                            });
                          }}
                          className="morph-accent-btn flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold"
                        >
                          <Play className="h-3.5 w-3.5" />
                          <span className="break-normal">
                            {isTr ? 'Devam Et' : 'Resume'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await MorphEnginesNative.deletePartialDownload({hashKey: p.hashKey}).catch(
                              () => {}
                            );
                            setPartialDownloads((prev) =>
                              prev.filter((item) => item.hashKey !== p.hashKey)
                            );
                            void refreshPartialDownloads();
                          }}
                          className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 text-xs font-bold text-[var(--danger)] transition-colors hover:border-[var(--danger)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span className="break-normal">{isTr ? 'Sil' : 'Delete'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Smart Error & Backup Engine Suggestion Card (shown ONLY when a download fails) */}
          {renderLinkErrorCard()}

          {/* Modular Advanced Controls Dock — Each sub-section renders independently per Experimental picks */}
          {(() => {
            const enabledProTools = [
              ...(showTrimTool
                ? [
                    {
                      id: 'trim' as const,
                      Icon: Scissors,
                      titleTr: 'Kesit Seç',
                      titleEn: 'Trim Range',
                      isOn: trimEnabled,
                      toggle: () => setTrimEnabled((v) => !v),
                      isSwitch: true,
                    },
                  ]
                : []),
              ...(showSponsorBlock
                ? [
                    {
                      id: 'sponsorblock' as const,
                      Icon: Shield,
                      titleTr: 'SponsorBlock',
                      titleEn: 'SponsorBlock',
                      isOn: sbEnabled,
                      toggle: () => setSbEnabled((v) => !v),
                      isSwitch: true,
                    },
                  ]
                : []),
              ...(showSubtitlesAndCookie
                ? [
                    {
                      id: 'meta' as const,
                      Icon: SlidersHorizontal,
                      titleTr: 'Altyazı & Çerez',
                      titleEn: 'Subtitles & Cookie',
                      isOn: showProOptions || embedSubtitles !== 'off' || Boolean(cookieText.trim()),
                      toggle: () => setShowProOptions((v) => !v),
                      isSwitch: false,
                    },
                  ]
                : []),
            ];

            const showTopEngineOrSpeed = Boolean(onChangePrefs && (showEngineBar || showSpeedAndFolder));
            if (!showTopEngineOrSpeed && enabledProTools.length === 0) return null;

            const effectiveFocusedTool = enabledProTools.some((t) => t.id === focusedProTool)
              ? focusedProTool
              : enabledProTools[0]?.id;

            return (
              <div className="space-y-3.5 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4">
                {/* 1 & 2. Engine Selector + Speed & Auto-Folder Controls */}
                {showTopEngineOrSpeed && onChangePrefs && (
                  <div>
                    {showEngineBar && (
                      <>
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-[var(--muted)]">
                            {isTr ? 'İndirme motoru' : 'Download engine'}
                          </span>
                          <span className="font-mono-num min-w-0 truncate text-right text-[11px] font-semibold text-[var(--ink)]">
                            {formatEngineDisplayName(activeEngine)}
                            {suggestedEngineId && activeEngine === suggestedEngineId && (
                              <span className="ml-1 font-bold text-[var(--accent-text)]">
                                {isTr ? '· Önerilen' : '· Recommended'}
                              </span>
                            )}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                          {(
                            [
                              {id: 'builtin' as const, label: 'Morph'},
                              {id: 'newpipe' as const, label: 'NewPipe'},
                              {id: 'ytdlp_native' as const, label: 'yt-dlp'},
                              {id: 'cobalt' as const, label: 'Cobalt'},
                            ] as const
                          ).map((eng) => {
                            const active = activeEngine === eng.id;
                            const isRecommended = recommendedEngineId === eng.id;
                            return (
                              <button
                                key={eng.id}
                                type="button"
                                aria-pressed={active}
                                title={
                                  isRecommended
                                    ? isTr
                                      ? `${eng.label} · Bu bağlantı için önerilen motor`
                                      : `${eng.label} · Recommended for this link`
                                    : eng.label
                                }
                                onClick={() => {
                                  if (normalizedEngineUrl) {
                                    userPinnedEngineForUrlRef.current = normalizedEngineUrl;
                                  }
                                  onChangePrefs((p) => ({...p, downloadEngine: eng.id}));
                                }}
                                className={`min-h-[42px] min-w-0 rounded-xl border px-2 text-xs font-bold whitespace-nowrap transition-colors active:scale-[0.98] ${
                                  active && isRecommended
                                    ? 'border-[var(--line)]/60 morph-orbit-fill text-[var(--ink)]'
                                    : active
                                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)]'
                                      : isRecommended
                                        ? 'border-[var(--line)]/60 bg-[var(--inset)] text-[var(--ink)] hover:text-[var(--ink)]'
                                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:border-[var(--accent)]/40 hover:text-[var(--ink)]'
                                } ${isRecommended ? 'morph-orbit-border' : ''}`}
                              >
                                {eng.label}
                              </button>
                            );
                          })}
                        </div>
                        {!isNativeApp() && (activeEngine === 'newpipe' || activeEngine === 'ytdlp_native') && (
                          <p className="mt-1.5 text-[10.5px] leading-snug text-amber-700 dark:text-amber-300/90">
                            {isTr
                              ? `${activeEngine === 'newpipe' ? 'NewPipe' : 'yt-dlp'} yalnızca Android APK içinde çalışır; Web modunda otomatik yedek motor devralır.`
                              : `${activeEngine === 'newpipe' ? 'NewPipe' : 'yt-dlp'} runs natively inside the Android APK; web mode falls back automatically.`}
                          </p>
                        )}
                      </>
                    )}

                    {showSpeedAndFolder && (() => {
                      const accelOn = prefs?.proDlRangeAccel !== false;
                      const accelConns = prefs?.proDlRangeConnections ?? 4;
                      const autoFolderOn = prefs?.proDlAutoCategorize !== false;
                      const autoFolderStatusText = autoFolderOn
                        ? predictedCategory
                          ? `${isTr ? 'Oto-Klasör Açık' : 'Auto-Folder On'} · ${predictedCategory.folderName}`
                          : isTr
                            ? 'Oto-Klasör Açık'
                            : 'Auto-Folder On'
                        : isTr
                          ? 'Oto-Klasör Kapalı'
                          : 'Auto-Folder Off';

                      const accelSegments: Array<{
                        id: 'off' | 2 | 4 | 6 | 8;
                        label: string;
                      }> = [
                        {id: 'off', label: isTr ? 'Kapalı' : 'Off'},
                        {id: 2, label: '2×'},
                        {id: 4, label: '4×'},
                        {id: 6, label: '6×'},
                        {id: 8, label: '8×'},
                      ];

                      return (
                        <div className={showEngineBar ? 'mt-3 border-t border-[var(--line)]/65 pt-2.5' : ''}>
                          <div className="mb-1.5 flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <Zap
                                className={`h-3.5 w-3.5 shrink-0 ${
                                  accelOn ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
                                }`}
                              />
                              <span className="break-normal text-[11px] font-bold text-[var(--muted)]">
                                {isTr ? 'Hızlandırıcı' : 'Accelerator'}
                              </span>
                            </div>
                            <span className="font-mono-num shrink-0 text-[10.5px] font-semibold text-[var(--ink)]">
                              {accelOn
                                ? isTr
                                  ? `${accelConns}× Çoklu Parça`
                                  : `${accelConns}× Multi-Part`
                                : isTr
                                  ? 'Kapalı'
                                  : 'Off'}
                            </span>
                          </div>

                          <div
                            role="group"
                            aria-label={isTr ? 'Hızlandırıcı seviyesi' : 'Accelerator level'}
                            className="grid w-full grid-cols-5 gap-1 rounded-2xl border border-[var(--line)] bg-[var(--inset)]/75 p-1"
                          >
                            {accelSegments.map((seg) => {
                              const active =
                                seg.id === 'off'
                                  ? !accelOn
                                  : accelOn && accelConns === seg.id;
                              return (
                                <button
                                  key={String(seg.id)}
                                  type="button"
                                  aria-pressed={active}
                                  onClick={() => {
                                    if (seg.id === 'off') {
                                      onChangePrefs((p) => ({
                                        ...p,
                                        proDlRangeAccel: false,
                                        concurrentFragments: 1,
                                      }));
                                    } else {
                                      const conns = seg.id;
                                      onChangePrefs((p) => ({
                                        ...p,
                                        proDlRangeAccel: true,
                                        proDlRangeConnections: conns,
                                        concurrentFragments: conns,
                                      }));
                                    }
                                  }}
                                  className={`flex min-h-[38px] min-w-0 items-center justify-center rounded-xl border px-1 text-[11px] font-bold whitespace-nowrap transition-colors active:scale-[0.97] ${
                                    seg.id !== 'off' ? 'font-mono-num' : ''
                                  } ${
                                    active
                                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)] shadow-sm'
                                      : 'border-transparent bg-transparent text-[var(--muted)] hover:bg-[var(--surface)]/55 hover:text-[var(--ink)]'
                                  }`}
                                >
                                  {seg.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}

                {/* 3. Fixed Modular Pro Tools Grid — Equal fixed buttons with always-visible labels */}
                {enabledProTools.length > 0 && (
                  <div className={showTopEngineOrSpeed ? 'border-t border-[var(--line)]/70 pt-3' : ''}>
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[var(--muted)]">
                        {isTr ? 'İndirme araçları' : 'Download tools'}
                      </span>
                      <span className="text-[10px] font-medium text-[var(--muted)]">
                        {isTr ? 'Aracı seç' : 'Select tool'}
                      </span>
                    </div>

                    {(() => {
                      const renderToolPanel = (toolId: 'trim' | 'sponsorblock' | 'meta') => {
                        if (toolId === 'trim') {
                          return trimEnabled ? (
                            <div className="space-y-2">
                              <div className="flex items-center justify-between gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1.5 text-[10.5px]">
                                <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap">
                                  <span className="truncate text-[var(--muted)]">
                                    {isTr ? 'Süre' : 'Length'}{' '}
                                    <strong className="font-mono-num text-[var(--ink)]">
                                      {trimAnalysis.totalSec > 0
                                        ? fmtSec(trimAnalysis.totalSec)
                                        : metaLoading
                                          ? '…'
                                          : '—'}
                                    </strong>
                                  </span>
                                  {trimAnalysis.valid && (
                                    <>
                                      <span className="text-[var(--muted)]/60">·</span>
                                      <span className="font-mono-num truncate font-bold text-emerald-700 dark:text-emerald-400">
                                        {isTr ? 'Kesit' : 'Clip'}{' '}
                                        {trimAnalysis.openEnded && trimAnalysis.clipDurationSec <= 0
                                          ? `${trimAnalysis.normalizedStart || trimStart}–∞`
                                          : fmtSec(trimAnalysis.clipDurationSec)}
                                      </span>
                                    </>
                                  )}
                                </div>
                                {trimAnalysis.totalSec > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      trimUserEditedRef.current = false;
                                      setTrimStart(fmtTrimField(0, trimAnalysis.forceHours));
                                      setTrimEnd(fmtTrimField(trimAnalysis.totalSec, trimAnalysis.forceHours));
                                    }}
                                    className="min-h-[28px] shrink-0 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-[10px] font-bold whitespace-nowrap text-[var(--ink)] hover:border-[var(--accent)]"
                                  >
                                    {isTr ? 'Tamamı' : 'Full'}
                                  </button>
                                )}
                              </div>
                              {trimAnalysis.invalid && (
                                <p className="break-normal text-[10.5px] font-semibold text-[var(--danger)]">
                                  {isTr ? 'Bitiş, başlangıçtan büyük olmalı' : 'End must be after start'}
                                </p>
                              )}
                              <div className="grid grid-cols-2 gap-2">
                                <div className="min-w-0">
                                  <div className="flex items-center justify-between gap-1">
                                    <label className="truncate text-[10.5px] font-semibold text-[var(--muted)]">
                                      {trimAnalysis.forceHours
                                        ? isTr
                                          ? 'Başlangıç (sa:dk:sn)'
                                          : 'Start (hh:mm:ss)'
                                        : isTr
                                          ? 'Başlangıç (dk:sn)'
                                          : 'Start (mm:ss)'}
                                    </label>
                                    {trimAnalysis.normalizedStart && trimStart.trim() !== trimAnalysis.normalizedStart && (
                                      <span className="font-mono-num shrink-0 text-[10px] font-semibold text-[var(--accent-text)]">
                                        → {trimAnalysis.normalizedStart}
                                      </span>
                                    )}
                                  </div>
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    value={trimStart}
                                    onChange={(e) => {
                                      trimUserEditedRef.current = true;
                                      setTrimStart(e.target.value.replace(/[^\d:.,\s]/g, '').slice(0, 10));
                                    }}
                                    onBlur={() => commitTrimField('start')}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        commitTrimField('start');
                                        e.currentTarget.blur();
                                      }
                                    }}
                                    placeholder={trimAnalysis.forceHours ? '00:00:00' : '00:00'}
                                    className="font-mono-num mt-1 min-h-[42px] w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                                  />
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center justify-between gap-1">
                                    <label className="truncate text-[10.5px] font-semibold text-[var(--muted)]">
                                      {trimAnalysis.forceHours
                                        ? isTr
                                          ? 'Bitiş (sa:dk:sn)'
                                          : 'End (hh:mm:ss)'
                                        : isTr
                                          ? 'Bitiş (dk:sn)'
                                          : 'End (mm:ss)'}
                                    </label>
                                    {trimAnalysis.normalizedEnd && trimEnd.trim() !== trimAnalysis.normalizedEnd && (
                                      <span className="font-mono-num shrink-0 text-[10px] font-semibold text-[var(--accent-text)]">
                                        → {trimAnalysis.normalizedEnd}
                                      </span>
                                    )}
                                  </div>
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    value={trimEnd}
                                    onChange={(e) => {
                                      trimUserEditedRef.current = true;
                                      setTrimEnd(e.target.value.replace(/[^\d:.,\s]/g, '').slice(0, 10));
                                    }}
                                    onBlur={() => commitTrimField('end')}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        commitTrimField('end');
                                        e.currentTarget.blur();
                                      }
                                    }}
                                    placeholder={
                                      trimAnalysis.totalSec > 0
                                        ? fmtTrimField(trimAnalysis.totalSec, trimAnalysis.forceHours)
                                        : '01:00'
                                    }
                                    className="font-mono-num mt-1 min-h-[42px] w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                                  />
                                </div>
                              </div>
                              {trimAnalysis.clampedToTotal && (
                                <p className="break-normal text-[10.5px] font-medium text-amber-600 dark:text-amber-400">
                                  {isTr
                                    ? `Bitiş süresi video uzunluğunu (${fmtSec(trimAnalysis.totalSec)}) aşıyor; otomatik olarak sona sabitlenecek.`
                                    : `End time exceeds video length (${fmtSec(trimAnalysis.totalSec)}); it will automatically clamp to the end.`}
                                </p>
                              )}
                            </div>
                          ) : (
                            <p className="break-normal text-[11px] text-[var(--muted)]">
                              {isTr
                                ? 'Sadece belirli saniye aralığını indirmek için Kesit Seç düğmesine tekrar dokun.'
                                : 'Tap Trim Range again to download only a specific time slice.'}
                            </p>
                          );
                        }

                        if (toolId === 'sponsorblock') {
                          return sbEnabled ? (
                            <div className="space-y-2">
                              <div className="flex flex-wrap gap-1.5">
                                {SB_CATEGORIES.map((c) => {
                                  const on = sbCats.includes(c.id);
                                  return (
                                    <button
                                      key={c.id}
                                      type="button"
                                      onClick={() =>
                                        setSbCats((prev) =>
                                          prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]
                                        )
                                      }
                                      className={`min-h-[38px] rounded-xl border px-3 text-[11px] font-bold transition-colors ${
                                        on
                                          ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                                          : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]'
                                      }`}
                                    >
                                      {isTr ? c.labelTr : c.labelEn}
                                    </button>
                                  );
                                })}
                              </div>
                              {sbSegments.length > 0 && (
                                <p className="font-mono-num text-[11px] text-emerald-700 dark:text-emerald-400">
                                  {sbSegments
                                    .slice(0, 4)
                                    .map((seg) => `${seg.category} ${fmtSec(seg.startSec)}–${fmtSec(seg.endSec)}`)
                                    .join(' · ')}
                                </p>
                              )}
                            </div>
                          ) : (
                            <p className="text-[11px] text-[var(--muted)]">
                              {isTr
                                ? 'Sponsor, giriş ve çıkış bölümlerini otomatik atlamak için tekrar dokun.'
                                : 'Tap SponsorBlock again to auto-skip sponsor, intro & outro segments.'}
                            </p>
                          );
                        }

                        if (toolId === 'meta' && showProOptions) {
                          return (
                            <div className="space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--muted)]">
                                  <Subtitles className="h-3.5 w-3.5" />
                                  {isTr ? 'Altyazı Göm' : 'Embed Subtitles'}
                                </span>
                                <div className="flex flex-wrap gap-1">
                                  {(['off', 'tr', 'en', 'auto'] as const).map((s) => (
                                    <button
                                      key={s}
                                      type="button"
                                      onClick={() => setEmbedSubtitles(s)}
                                      className={`min-h-[36px] rounded-xl border px-2.5 text-[11px] font-bold transition-colors ${
                                        embedSubtitles === s
                                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)]'
                                          : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]'
                                      }`}
                                    >
                                      {s === 'off' ? (isTr ? 'Kapalı' : 'Off') : s.toUpperCase()}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <div className="grid grid-cols-2 gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setEmbedChapters((v) => !v)}
                                  className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors ${
                                    embedChapters
                                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)]'
                                      : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                                  }`}
                                >
                                  <Check className={`h-3.5 w-3.5 shrink-0 ${embedChapters ? 'text-[var(--accent)]' : 'opacity-25'}`} />
                                  <span className="break-normal leading-tight">{isTr ? 'Bölümler' : 'Chapters'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEmbedMetadata((v) => !v)}
                                  className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors ${
                                    embedMetadata
                                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)]'
                                      : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                                  }`}
                                >
                                  <Check className={`h-3.5 w-3.5 shrink-0 ${embedMetadata ? 'text-[var(--accent)]' : 'opacity-25'}`} />
                                  <span className="break-normal leading-tight">{isTr ? 'Kapak & ID3' : 'Cover & ID3'}</span>
                                </button>
                              </div>

                              <div>
                                <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--muted)]">
                                  <KeyRound className="h-3.5 w-3.5" />
                                  {isTr
                                    ? 'Çerez (Cookie) Profili (isteğe bağlı)'
                                    : 'Cookie Profile (optional)'}
                                </label>
                                  <textarea
                                    rows={2}
                                    value={cookieText}
                                    onChange={(e) => {
                                      const nextVal = e.target.value;
                                      setCookieText(nextVal);
                                      if (!nextVal.trim()) {
                                        void saveCookieVaultRaw('');
                                      }
                                    }}
                                    onBlur={(e) => {
                                      void saveCookieVaultRaw(e.currentTarget.value);
                                    }}
                                    placeholder="sessionid=...; csrftoken=..."
                                    className="mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] p-2.5 font-mono text-[11px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
                                  />
                                </div>
                              </div>
                            );
                          }

                          return null;
                        };

                        const isToolPanelExpanded = (toolId: 'trim' | 'sponsorblock' | 'meta') =>
                          toolId === 'trim'
                            ? trimEnabled
                            : toolId === 'sponsorblock'
                              ? sbEnabled
                              : showProOptions;

                        const desktopPanel = effectiveFocusedTool ? renderToolPanel(effectiveFocusedTool) : null;

                        return (
                          <>
                            <div
                              className={`grid gap-2 ${
                                enabledProTools.length === 1
                                  ? 'grid-cols-1'
                                  : enabledProTools.length === 2
                                    ? 'grid-cols-1 sm:grid-cols-2'
                                    : 'grid-cols-1 sm:grid-cols-3'
                              }`}
                            >
                              {enabledProTools.map((tool) => {
                                const ToolIcon = tool.Icon;
                                const expanded = isToolPanelExpanded(tool.id);
                                const mobilePanel = expanded ? renderToolPanel(tool.id) : null;
                                return (
                                  <div key={tool.id} className="min-w-0">
                                    <button
                                      type="button"
                                      role={tool.isSwitch ? 'switch' : 'button'}
                                      aria-checked={tool.isSwitch ? tool.isOn : undefined}
                                      aria-expanded={expanded}
                                      onClick={() => {
                                        setFocusedProTool(tool.id);
                                        tool.toggle();
                                      }}
                                      className={`flex min-h-[46px] w-full items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-left transition-colors active:scale-[0.99] ${
                                        tool.isOn
                                          ? 'border-[var(--accent)]/60 bg-[var(--accent-soft)]/55 text-[var(--ink)]'
                                          : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:border-[var(--accent)]/40 hover:text-[var(--ink)]'
                                      }`}
                                    >
                                      <span className="flex min-w-0 items-center gap-2">
                                        <ToolIcon
                                          className={`h-4 w-4 shrink-0 ${
                                            tool.isOn ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
                                          }`}
                                        />
                                        <span className="break-normal text-xs font-bold leading-tight text-[var(--ink)]">
                                          {isTr ? tool.titleTr : tool.titleEn}
                                        </span>
                                      </span>
                                      {tool.isSwitch ? (
                                        <span className="inline-flex shrink-0 items-center justify-end">
                                          <span
                                            className="morph-switch origin-right scale-[0.78]"
                                            data-checked={tool.isOn ? 'true' : 'false'}
                                          >
                                            <span className="morph-switch-thumb" />
                                          </span>
                                        </span>
                                      ) : (
                                        <ChevronDown
                                          className={`h-4 w-4 shrink-0 text-[var(--muted)] transition-transform ${
                                            expanded ? 'rotate-180 text-[var(--accent)]' : ''
                                          }`}
                                        />
                                      )}
                                    </button>
                                    {mobilePanel && (
                                      <div className="mt-2 rounded-2xl border border-[var(--line)] bg-[var(--inset)]/65 p-2.5 sm:hidden">
                                        {mobilePanel}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                            {desktopPanel && (
                              <div className="mt-2.5 hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]/65 p-3 sm:block">
                                {desktopPanel}
                              </div>
                            )}
                          </>
                        );
                      })()}
                    </div>
                  )}
                </div>
              );
            })()}

          {/* Separate Standalone Auto Folder Card — completely independent from Accelerator */}
          {showSpeedAndFolder && onChangePrefs && (() => {
            const autoFolderOn = prefs?.proDlAutoCategorize !== false;
            const autoFolderStatusText = autoFolderOn
              ? predictedCategory
                ? `${isTr ? 'Oto Klasör Açık' : 'Auto Folder On'} · ${predictedCategory.folderName}`
                : isTr
                  ? 'Oto Klasör Açık'
                  : 'Auto Folder On'
              : isTr
                ? 'Oto Klasör Kapalı'
                : 'Auto Folder Off';

            return (
              <button
                type="button"
                role="switch"
                aria-checked={autoFolderOn}
                aria-label={autoFolderStatusText}
                onClick={() =>
                  onChangePrefs((p) => ({
                    ...p,
                    proDlAutoCategorize: p.proDlAutoCategorize === false,
                  }))
                }
                className={`flex min-h-[60px] w-full items-center justify-between gap-3 rounded-3xl border bg-[var(--surface)] px-4 py-3 text-left transition-colors active:scale-[0.99] ${
                  autoFolderOn
                    ? 'border-[var(--accent)]/55'
                    : 'border-[var(--line)] hover:border-[var(--accent)]/40'
                }`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border ${
                      autoFolderOn
                        ? 'border-[var(--accent)]/45 bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                    }`}
                  >
                    <FolderOpen className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <span className="break-normal text-xs font-extrabold text-[var(--ink)]">
                        {isTr ? 'Oto Klasör' : 'Auto Folder'}
                      </span>
                      {autoFolderOn && predictedCategory && (
                        <span className="break-normal text-[11px] font-semibold text-[var(--accent-text)]">
                          · {predictedCategory.folderName}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 break-normal text-[11px] leading-snug text-[var(--muted)]">
                      {autoFolderOn
                        ? isTr
                          ? 'İndirilenleri dosya türüne göre ilgili klasöre kaydeder.'
                          : 'Saves downloads into matching category folders automatically.'
                        : isTr
                          ? 'Tüm dosyalar tek ana indirme klasörüne kaydedilir.'
                          : 'Saves all files into the main Downloads folder.'}
                    </p>
                  </div>
                </div>
                <span className="inline-flex min-h-[40px] shrink-0 items-center justify-end">
                  <span
                    className="morph-switch origin-right scale-[0.84]"
                    data-checked={autoFolderOn ? 'true' : 'false'}
                  >
                    <span className="morph-switch-thumb" />
                  </span>
                </span>
              </button>
            );
          })()}

          {/* D-01: Optional Collapsible Download Checksum Verifier (SHA-256 / MD5 / SHA-512) — Experimental -> Other (Slot 16, default off) */}
          {Boolean(prefs?.expDlChecksumVerifier) && (
          <div className="rounded-3xl border border-[var(--line)] bg-[var(--surface)]">
            <button
              type="button"
              aria-expanded={checksumOpen}
              onClick={() => setChecksumOpen((v) => !v)}
              className="flex min-h-[54px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                    checksumResult?.ok
                      ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                      : checksumResult && !checksumResult.ok
                        ? 'border-rose-500/45 bg-rose-500/12 text-rose-700 dark:text-rose-300'
                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--accent-text)]'
                  }`}
                >
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="break-normal text-xs font-extrabold text-[var(--ink)]">
                      {isTr ? 'Doğrulama Hash (SHA-256 / MD5)' : 'Checksum Verifier (SHA-256 / MD5)'}
                    </span>
                    {checksumResult && (
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold ${
                          checksumResult.ok
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {checksumResult.ok
                          ? isTr
                            ? `${checksumResult.algorithm || 'Hash'} Eşleşti`
                            : `${checksumResult.algorithm || 'Hash'} Match`
                          : isTr
                            ? 'Uyuşmuyor'
                            : 'Mismatch'}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-[var(--muted)]">
                    {isTr
                      ? 'İndirilen dosyanın SHA-256, MD5 veya SHA-512 bütünlüğünü doğrula'
                      : 'Verify downloaded file integrity against SHA-256, MD5 or SHA-512'}
                  </p>
                </div>
              </div>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-[var(--muted)] transition-transform ${
                  checksumOpen ? 'rotate-180 text-[var(--accent)]' : ''
                }`}
              />
            </button>

            {checksumOpen && (
              <div className="space-y-2.5 border-t border-[var(--line)] px-4 pb-4 pt-3">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={expectedHashInput}
                    onChange={(e) => {
                      setExpectedHashInput(e.target.value);
                      setChecksumResult(null);
                    }}
                    placeholder={
                      isTr
                        ? 'Beklenen SHA-256, MD5 veya SHA-512 hash yapıştır…'
                        : 'Paste expected SHA-256, MD5 or SHA-512 hash…'
                    }
                    className="min-h-[42px] min-w-0 flex-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 font-mono text-[11.5px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  {expectedHashInput.trim().length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setExpectedHashInput('');
                        setChecksumResult(null);
                      }}
                      aria-label={isTr ? 'Hash temizle' : 'Clear hash'}
                      className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {expectedHashInput.trim().length > 0 && (
                  <p className="text-[11px] font-medium text-[var(--muted)]">
                    {detectedHashAlgo ? (
                      <span className="font-bold text-emerald-700 dark:text-emerald-300">
                        {isTr
                          ? `Algılanan algoritma: ${detectedHashAlgo}`
                          : `Detected algorithm: ${detectedHashAlgo}`}
                      </span>
                    ) : (
                      <span className="text-amber-700 dark:text-amber-300">
                        {isTr
                          ? 'Geçersiz uzunluk — 32 (MD5), 64 (SHA-256) veya 128 (SHA-512) hex karakter girin.'
                          : 'Unrecognized digest — enter 32 (MD5), 64 (SHA-256), or 128 (SHA-512) hex chars.'}
                      </span>
                    )}
                  </p>
                )}

                <input
                  ref={checksumFileInputRef}
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const picked = e.target.files?.[0];
                    if (picked && detectedHashAlgo) {
                      void handleRunChecksumVerify(picked, expectedHashInput);
                    }
                    e.currentTarget.value = '';
                  }}
                />

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!detectedHashAlgo || checksumBusy}
                    onClick={() => checksumFileInputRef.current?.click()}
                    className="morph-accent-btn flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold disabled:opacity-45"
                  >
                    {checksumBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ShieldCheck className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {checksumBusy
                        ? isTr
                          ? 'Hesaplanıyor…'
                          : 'Computing…'
                        : isTr
                          ? 'Dosya Seç & Doğrula'
                          : 'Pick File & Verify'}
                    </span>
                  </button>
                  {checksumLastFileRef.current && detectedHashAlgo && (
                    <button
                      type="button"
                      disabled={checksumBusy}
                      onClick={() => {
                        if (checksumLastFileRef.current) {
                          void handleRunChecksumVerify(checksumLastFileRef.current, expectedHashInput);
                        }
                      }}
                      className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs font-bold text-[var(--ink)] hover:border-[var(--accent)] disabled:opacity-45"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>{isTr ? 'Tekrar Doğrula' : 'Re-verify'}</span>
                    </button>
                  )}
                </div>

                {checksumResult && (
                  <div
                    role="status"
                    className={`rounded-2xl border p-3 text-xs ${
                      checksumResult.ok
                        ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-900 dark:text-emerald-200'
                        : 'border-rose-500/45 bg-rose-500/12 text-rose-900 dark:text-rose-200'
                    }`}
                  >
                    <p className="font-extrabold">
                      {checksumResult.ok
                        ? isTr
                          ? `✓ ${checksumResult.algorithm} eşleşti — dosya sağlam.`
                          : `✓ ${checksumResult.algorithm} matched — file integrity verified.`
                        : isTr
                          ? `✕ ${checksumResult.algorithm || 'Hash'} uyuşmuyor — dosya bozuk veya farklı olabilir!`
                          : `✕ ${checksumResult.algorithm || 'Hash'} mismatch — file may be corrupted or altered!`}
                    </p>
                    {checksumFileName && (
                      <p className="mt-1 truncate text-[11px] font-semibold opacity-90">
                        {checksumFileName}
                      </p>
                    )}
                    {checksumResult.actual && (
                      <p className="mt-1 break-all font-mono text-[10px] opacity-85">
                        {isTr ? 'Hesaplanan' : 'Actual'}: {checksumResult.actual}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2: MULTI-LINK QUEUE ==================== */}
      {activeTab === 'queue' && showQueueTab && (
        <DownloadQueuePanel
          queueSnap={queueSnap}
          queuePasteText={queuePasteText}
          onChangeQueuePasteText={setQueuePasteText}
          onAddQueueUrls={handleAddQueueUrls}
          onStartQueue={handleRunQueue}
          onCancelAll={() => onCancelQueue?.()}
          onChangeConcurrency={(n) => {
            setQueueConcurrency(n);
            onChangePrefs?.((p) => ({...p, proDlQueueConcurrency: n}));
          }}
          defaultVideoQuality={prefs?.proDlDefaultQuality || quality || '1080p'}
          defaultAudioQuality={prefs?.proDlDefaultAudioQuality || 'mp3_320'}
          lang={lang}
          errorCard={renderLinkErrorCard()}
        />
      )}

      {/* ==================== TAB 3: STREAM SNIFFER ==================== */}
      {activeTab === 'sniffer' && (showSnifferTab || advisorSnifferActive) && (
        <div className="mt-4 space-y-4">
          {!showSnifferTab && advisorSnifferActive && (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5">
              <span className="text-xs font-bold text-[var(--ink)]">
                {isTr ? 'Kurtarma Modu: Akış Avcısı' : 'Recovery Mode: Stream Sniffer'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setAdvisorSnifferActive(false);
                  setActiveTab('single');
                }}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs font-bold text-[var(--ink)] hover:border-[var(--accent)]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>{isTr ? 'Hızlı İndire Dön' : 'Back to Quick Download'}</span>
              </button>
            </div>
          )}
          {renderLinkErrorCard()}
          <div className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4">
            <div className="flex items-center gap-2">
              <Radar className="h-4.5 w-4.5 text-[var(--accent-text)]" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-[var(--ink)]">
                    {isTr ? 'Akış Avcısı' : 'Stream Sniffer'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowSnifferHelp((v) => !v)}
                    className="flex min-h-[36px] items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2.5 text-[10.5px] font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
                  >
                    <span>{isTr ? 'Detaylı Açıklama' : 'Details'}</span>
                    {showSnifferHelp ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                  </button>
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                  {isTr
                    ? 'Sayfa içindeki gömülü veya JavaScript ile yüklenen .m3u8, .mp4 ve ses akışlarını yakalar.'
                    : 'Captures embedded or JS-loaded .m3u8, .mp4, and audio streams from webpages.'}
                </p>
              </div>
            </div>

            {showSnifferHelp && (
              <div className="mt-2.5 space-y-1.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3 text-[11px] leading-relaxed text-[var(--muted)]">
                <p>
                  <strong className="text-[var(--ink)]">
                    {isTr ? '1. Sayfa & iframe Tara:' : '1. Scan Page & iframe:'}
                  </strong>{' '}
                  {isTr
                    ? 'Sayfa HTML kaynağını ve iç içe <iframe> oynatıcılarını okuyarak doğrudan gömülü medya linklerini çıkarır.'
                    : 'Scans page HTML and nested <iframe> players to extract directly embedded media URLs.'}
                </p>
                <p>
                  <strong className="text-[var(--ink)]">
                    {isTr ? '2. Tarayıcıda Aç & Yakala:' : '2. Open Browser & Capture:'}
                  </strong>{' '}
                  {isTr
                    ? 'Tokenlı veya JavaScript ile çalışan dizi/film oynatıcıları için sayfayı dahili tarayıcıda açar. Videoyu başlattığında ağ isteklerini (WebView) ve uzantısız #EXTM3U akışlarını (JS-Spy) canlı yakalar; ardından "Akışları Al" tuşuna bas.'
                    : 'Opens protected/JS players in an in-app browser. Start playback so WebView & JS-Spy capture live streams and extensionless #EXTM3U playlists, then tap "Capture".'}
                </p>
                <p>
                  <strong className="text-[var(--ink)]">
                    {isTr ? '3. İndirme, Önizleme & Tam Link:' : '3. Download, Preview & Full URL:'}
                  </strong>{' '}
                  {isTr
                    ? 'Bulunan .m3u8 akışları uygun Referer başlığıyla FFmpeg üzerinden tek MP4 dosyasına birleştirilir. Tam adresi görmek için linkin üstüne basılı tutabilirsin.'
                    : 'Detected .m3u8 streams are muxed into a single MP4 via FFmpeg using the matching Referer. Long-press any link to inspect or copy the full URL.'}
                </p>
              </div>
            )}

            <textarea
              rows={3}
              value={snifferInput}
              onChange={(e) => setSnifferInput(e.target.value)}
              placeholder="https://ornek-site.com/video-sayfasi"
              className="mt-2.5 w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] p-3 font-mono text-xs text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
            />

            {Boolean(prefs?.expSnifferCustomHeaders) && (
              <div className="mt-2.5">
                <button
                  type="button"
                  onClick={() => setShowSnifferHeaders((v) => !v)}
                  className="flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-[11px] font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
                >
                  {showSnifferHeaders ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  <span>{isTr ? 'Özel Başlıklar (Referer / User-Agent)' : 'Custom Headers (Referer / User-Agent)'}</span>
                </button>
                {showSnifferHeaders && (
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="url"
                      value={snifferReferer}
                      onChange={(e) => setSnifferReferer(e.target.value)}
                      placeholder={isTr ? 'Özel Referer (isteğe bağlı)' : 'Custom Referer (optional)'}
                      className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2 font-mono text-[11px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={snifferUserAgent}
                      onChange={(e) => setSnifferUserAgent(e.target.value)}
                      placeholder={isTr ? 'Özel User-Agent (isteğe bağlı)' : 'Custom User-Agent (optional)'}
                      className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2 font-mono text-[11px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                )}
              </div>
            )}

            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={sniffing}
                onClick={() => void handleInAppBrowserSniff()}
                className="morph-accent-btn flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-3 text-xs font-extrabold disabled:opacity-45"
              >
                <Globe className="h-4 w-4" />
                <span className="break-normal">
                  {isTr ? 'Tarayıcıda Aç & Yakala' : 'Open Browser & Capture'}
                </span>
              </button>
              <button
                type="button"
                disabled={(!quickSniffing && (sniffing || !snifferInput.trim()))}
                onClick={() => void handleSniff()}
                className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-extrabold transition-colors disabled:opacity-45 ${
                  quickSniffing
                    ? 'border-rose-500/55 bg-rose-500/12 text-rose-700 dark:text-rose-400 hover:bg-rose-500/20'
                    : 'border-[var(--accent)]/50 bg-[var(--accent)]/12 text-[var(--accent-text)] hover:bg-[var(--accent)]/20'
                }`}
              >
                {quickSniffing ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                ) : (
                  <Radar className="h-4 w-4 shrink-0" />
                )}
                <span className="flex min-w-0 flex-col items-center text-center leading-tight break-normal">
                  {quickSniffing ? (
                    <>
                      <span className="max-w-full truncate">
                        {snifferStatus || (isTr ? 'Taranıyor…' : 'Scanning…')}
                      </span>
                      <span className="mt-0.5 text-[10.5px] font-bold text-rose-700 dark:text-rose-300">
                        {isTr ? 'İptal etmek için dokunun' : 'Tap to cancel'}
                      </span>
                    </>
                  ) : (
                    <span>{isTr ? 'Hızlı Sayfa & iframe Tara' : 'Quick Page & iframe Scan'}</span>
                  )}
                </span>
              </button>
            </div>

            {snifferNote && (
              <p className="mt-2.5 rounded-xl bg-[var(--inset)] p-2.5 text-xs text-[var(--muted)]">
                {snifferNote}
              </p>
            )}
          </div>

          {sniffedItems.length > 0 && (() => {
            const hlsCount = sniffedItems.filter((i) => i.isHls || i.ext === 'M3U8' || i.kind === 'stream').length;
            const videoCount = sniffedItems.filter((i) => i.kind === 'video').length;
            const audioCount = sniffedItems.filter((i) => i.kind === 'audio').length;
            const fileCount = sniffedItems.filter((i) => i.kind === 'file').length;
            const filteredStreams = sniffedItems.filter((item) => {
              if (snifferFilter === 'all') return true;
              if (snifferFilter === 'hls') return Boolean(item.isHls || item.ext === 'M3U8' || item.kind === 'stream');
              if (snifferFilter === 'video') return item.kind === 'video';
              if (snifferFilter === 'audio') return item.kind === 'audio';
              if (snifferFilter === 'file') return item.kind === 'file';
              return true;
            });
            const dlConns = prefs?.proDlRangeConnections ?? prefs?.concurrentFragments ?? 4;
            const isMultiPartActive = prefs?.proDlRangeAccel !== false && dlConns > 1;
            const allFilteredSelected =
              filteredStreams.length > 0 && filteredStreams.every((item) => selectedSniffUrls.has(item.url));
            const selectedStreams = sniffedItems.filter((item) => selectedSniffUrls.has(item.url));

            return (
              <div className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-extrabold text-[var(--ink)]">
                      {isTr
                        ? `Yakalanan Öğeler (${filteredStreams.length}/${sniffedItems.length})`
                        : `Captured Items (${filteredStreams.length}/${sniffedItems.length})`}
                    </p>
                    <p className="whitespace-nowrap text-[10px] text-[var(--muted)]">
                      {isTr
                        ? isMultiPartActive
                          ? `Çoklu (${dlConns}×) · Oturum korumalı`
                          : 'Tekli akış (1×) · Oturum korumalı'
                        : isMultiPartActive
                          ? `Multi-Part (${dlConns}×) · Session kept`
                          : 'Single stream (1×) · Session kept'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      probeAbortRef.current?.abort();
                      setProbingSizeUrls({});
                      setSniffedItems([]);
                      setSelectedSniffUrls(new Set());
                      setPreviewStreamUrl(null);
                      setSnifferFilter('all');
                      try {
                        window.sessionStorage.removeItem(SNIFFER_CACHE_KEY);
                      } catch {
                        // ignore
                      }
                    }}
                    className="min-h-[38px] rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-1 text-[11px] font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
                  >
                    {isTr ? 'Temizle' : 'Clear'}
                  </button>
                </div>

                {/* Responsive flex-wrap filter bar (never clipped) */}
                <div className="mb-2.5 flex flex-wrap gap-1.5">
                  {(
                    [
                      {id: 'all', label: isTr ? `Tümü (${sniffedItems.length})` : `All (${sniffedItems.length})`},
                      ...(hlsCount > 0 ? [{id: 'hls', label: `HLS (${hlsCount})`}] : []),
                      ...(videoCount > 0 ? [{id: 'video', label: `Video (${videoCount})`}] : []),
                      ...(audioCount > 0 ? [{id: 'audio', label: isTr ? `Ses (${audioCount})` : `Audio (${audioCount})`}] : []),
                      ...(fileCount > 0 ? [{id: 'file', label: isTr ? `Dosya (${fileCount})` : `File (${fileCount})`}] : []),
                    ] as Array<{id: 'all' | 'hls' | 'video' | 'audio' | 'file'; label: string}>
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setSnifferFilter(f.id)}
                      className={`font-mono-num min-h-[36px] rounded-xl border px-3 text-[11px] font-bold transition-colors ${
                        snifferFilter === f.id
                          ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
                          : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {/* Multi-select & Batch Queue Bar */}
                {filteredStreams.length > 0 && (
                  <div className="mb-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSniffUrls((prev) => {
                          const next = new Set(prev);
                          if (allFilteredSelected) {
                            filteredStreams.forEach((item) => next.delete(item.url));
                          } else {
                            filteredStreams.forEach((item) => next.add(item.url));
                          }
                          return next;
                        });
                      }}
                      className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs font-bold text-[var(--ink)] hover:border-[var(--accent)]"
                    >
                      {allFilteredSelected ? (
                        <Square className="h-3.5 w-3.5 text-[var(--muted)]" />
                      ) : (
                        <CheckSquare className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                      )}
                      <span className="break-normal">
                        {allFilteredSelected
                          ? isTr
                            ? 'Seçimi Kaldır'
                            : 'Clear Selection'
                          : isTr
                            ? 'Tümünü Seç'
                            : 'Select All'}
                      </span>
                    </button>

                    {selectedStreams.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setQueue((prev) => {
                            const existing = new Set(prev.map((q) => queueDedupKey(q.url, q.format, q.quality)));
                            const added: DownloadQueueItem[] = [];
                            selectedStreams.forEach((item, sIdx) => {
                              const itemIsHls = Boolean(item.isHls || item.ext === 'M3U8');
                              const itemFormat: DownloadQueueItem['format'] =
                                item.kind === 'audio'
                                  ? 'audio'
                                  : item.kind === 'file'
                                    ? 'file'
                                    : item.kind === 'image'
                                      ? 'thumbnail'
                                      : 'video';
                              const itemQuality =
                                itemFormat === 'audio'
                                  ? (prefs?.proDlDefaultAudioQuality ?? 'mp3_320')
                                  : (item.variants?.[0]?.resolution ||
                                      item.resolution ||
                                      prefs?.proDlDefaultQuality ||
                                      quality ||
                                      '1080p');
                              const key = queueDedupKey(item.url, itemFormat, itemQuality);
                              if (existing.has(key)) return;
                              existing.add(key);
                              added.push({
                                id: `q_${Date.now()}_${sIdx}_${Math.random().toString(36).slice(2, 5)}`,
                                url: item.url,
                                title: resolveSniffedMediaTitle(item) || item.label,
                                format: itemFormat,
                                quality: itemQuality,
                                selected: true,
                                status: 'pending',
                                referer: snifferReferer.trim() || item.referer || item.frameUrl || undefined,
                                origin: item.origin || undefined,
                                cookie: item.cookie || undefined,
                                userAgent: snifferUserAgent.trim() || item.userAgent || undefined,
                                isHls: itemIsHls || undefined,
                                audioUrl: item.audioUrl || undefined,
                                pairedAudioUrl:
                                  itemFormat === 'video' && !item.audioUrl && !itemIsHls
                                    ? resolvePairedAudioForStream(item, sniffedItems) || undefined
                                    : undefined,
                              });
                            });
                            const next = [...prev, ...added];
                            saveDownloadQueue(next);
                            return next;
                          });
                          setSelectedSniffUrls(new Set());
                          if (!showQueueTab && onChangePrefs) {
                            onChangePrefs((p) => ({...p, expDlShowQueueTab: true}));
                          }
                          setActiveTab('queue');
                        }}
                        className="morph-accent-btn flex min-h-[42px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span className="break-normal">
                          {isTr
                            ? `Seçilenleri Kuyruğa Ekle (${selectedStreams.length})`
                            : `Add Selected to Queue (${selectedStreams.length})`}
                        </span>
                      </button>
                    )}
                  </div>
                )}

                <div className="space-y-2.5">
                  {filteredStreams.map((s, idx) => {
                    const isPreviewOpen = previewStreamUrl === s.url;
                    const isHlsStream = Boolean(s.isHls || s.ext === 'M3U8');
                    const isAudioOnly = s.kind === 'audio';
                    const isFileOnly = s.kind === 'file';
                    const isSniffSelected = selectedSniffUrls.has(s.url);
                    const pairedAudioUrl = !isHlsStream && s.kind === 'video'
                      ? resolvePairedAudioForStream(s, sniffedItems)
                      : '';
                    const hasMediaWithAudio =
                      !isAudioOnly &&
                      !isFileOnly &&
                      s.kind !== 'image' &&
                      (isHlsStream ||
                        Boolean(pairedAudioUrl || s.audioUrl || s.isMasterHls) ||
                        !/videoplayback.*mime=video|dash.*video|init-v|videoonly/i.test(s.url));
                    const durLabel =
                      s.durationSec && s.durationSec > 0
                        ? s.durationSec >= 60
                          ? `${Math.floor(s.durationSec / 60)}:${String(s.durationSec % 60).padStart(2, '0')}`
                          : `${s.durationSec} sn`
                        : null;
                    return (
                      <div
                        key={`${s.url}-${idx}`}
                        className={`rounded-2xl border bg-[var(--inset)] p-3 transition-colors ${
                          isSniffSelected ? 'border-[var(--accent)]/60' : 'border-[var(--line)]'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSniffUrls((prev) => {
                                const next = new Set(prev);
                                if (next.has(s.url)) next.delete(s.url);
                                else next.add(s.url);
                                return next;
                              });
                            }}
                            aria-label={isTr ? 'Öğeyi seç' : 'Select item'}
                            className="flex min-h-[42px] min-w-[36px] shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)]/80 text-[var(--accent-text)] transition-colors hover:border-[var(--accent)]/50"
                          >
                            {isSniffSelected ? (
                              <CheckSquare className="h-4 w-4" />
                            ) : (
                              <Square className="h-4 w-4 text-[var(--muted)]" />
                            )}
                          </button>
                          <div
                            title={
                              isAudioOnly
                                ? isTr
                                  ? 'Yalnızca Ses'
                                  : 'Audio only'
                                : isFileOnly
                                  ? isTr
                                    ? 'Dosya'
                                    : 'File'
                                  : hasMediaWithAudio
                                    ? isTr
                                      ? 'Medya + Ses'
                                      : 'Media + Audio'
                                    : isTr
                                      ? 'Yalnızca Video'
                                      : 'Video only'
                            }
                            className={`mt-1.5 flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[10px] font-extrabold ${
                              isHlsStream
                                ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                                : isAudioOnly
                                  ? 'border-[var(--accent)]/45 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                                  : 'border-[var(--accent)]/35 bg-[var(--accent)]/12 text-[var(--accent-text)]'
                            }`}
                          >
                            {isAudioOnly ? (
                              <Volume2 className="h-3.5 w-3.5 shrink-0" />
                            ) : isFileOnly ? (
                              <FileText className="h-3.5 w-3.5 shrink-0" />
                            ) : hasMediaWithAudio ? (
                              <>
                                <Film className="h-3.5 w-3.5 shrink-0" />
                                <Volume2 className="h-3.5 w-3.5 shrink-0" />
                              </>
                            ) : (
                              <Film className="h-3.5 w-3.5 shrink-0" />
                            )}
                            <span>{isHlsStream ? 'HLS' : s.ext}</span>
                          </div>
                          <div className="min-w-0 flex-1">
                            <LongPressTruncatedText
                              as="p"
                              lang={lang}
                              text={s.label}
                              className="truncate text-xs font-bold text-[var(--ink)]"
                            />
                            <div className="font-mono-num mt-1 flex flex-wrap items-center gap-1.5 text-[10px] font-semibold text-[var(--muted)]">
                              {s.sourceFrame && (
                                <span className="rounded-md bg-[var(--surface)] px-1.5 py-0.5">{s.sourceFrame}</span>
                              )}
                              {s.resolution && (
                                <span className="rounded-md bg-[var(--accent)]/12 px-1.5 py-0.5 text-[var(--accent-text)]">
                                  {s.resolution}
                                </span>
                              )}
                              {s.sizeBytes && s.sizeBytes > 0 ? (
                                <span className="whitespace-nowrap rounded-md bg-[var(--surface)] px-1.5 py-0.5 text-[var(--ink)]">
                                  {formatBytes(s.sizeBytes)}
                                </span>
                              ) : probingSizeUrls[s.url] ? (
                                <span className="whitespace-nowrap rounded-md bg-[var(--surface)] px-1.5 py-0.5 text-[var(--muted)]">
                                  {isTr ? 'Ölçülüyor' : 'Probing'}
                                </span>
                              ) : isHlsStream ? (
                                <span className="whitespace-nowrap rounded-md bg-[var(--surface)] px-1.5 py-0.5 text-emerald-700 dark:text-emerald-400/90">
                                  HLS→MP4
                                </span>
                              ) : (
                                <span className="whitespace-nowrap rounded-md bg-[var(--surface)] px-1.5 py-0.5 text-[var(--muted)]">
                                  {isTr ? 'Akış hazır' : 'Stream ready'}
                                </span>
                              )}
                              {durLabel && (
                                <span className="whitespace-nowrap rounded-md bg-[var(--surface)] px-1.5 py-0.5">
                                  {durLabel}
                                </span>
                              )}
                            </div>
                            <p
                              onPointerDown={() => {
                                if (urlHoldTimerRef.current) window.clearTimeout(urlHoldTimerRef.current);
                                urlHoldTimerRef.current = window.setTimeout(() => {
                                  setFullUrlModalItem(s);
                                  setCopiedFullUrl(false);
                                }, 420);
                              }}
                              onPointerUp={() => {
                                if (urlHoldTimerRef.current) {
                                  window.clearTimeout(urlHoldTimerRef.current);
                                  urlHoldTimerRef.current = null;
                                }
                              }}
                              onPointerLeave={() => {
                                if (urlHoldTimerRef.current) {
                                  window.clearTimeout(urlHoldTimerRef.current);
                                  urlHoldTimerRef.current = null;
                                }
                              }}
                              onPointerCancel={() => {
                                if (urlHoldTimerRef.current) {
                                  window.clearTimeout(urlHoldTimerRef.current);
                                  urlHoldTimerRef.current = null;
                                }
                              }}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                setFullUrlModalItem(s);
                                setCopiedFullUrl(false);
                              }}
                              title={isTr ? 'Tam bağlantıyı görmek için basılı tut' : 'Long press to view full URL'}
                              className="mt-1.5 cursor-pointer select-none truncate rounded-lg bg-[var(--surface)]/70 px-2 py-1 font-mono text-[10px] text-[var(--muted)] touch-manipulation"
                            >
                              {s.url}
                            </p>
                          </div>
                        </div>

                        {/* IDM HLS Quality Variant Picker (if master playlist exposed multiple resolutions) */}
                        {s.variants && s.variants.length > 0 && (
                          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-bold text-[var(--muted)]">
                              {isTr ? 'Kalite seç:' : 'Quality:'}
                            </span>
                            {s.variants.slice(0, 6).map((v, vIdx) => (
                              <button
                                key={`${v.url}-${vIdx}`}
                                type="button"
                                onClick={() => runSniffedStreamDownload(s, v.url, true, v.audioUrl)}
                                className="font-mono-num flex min-h-[42px] items-center gap-1 rounded-xl border border-emerald-500/40 bg-emerald-500/12 px-2.5 text-[11px] font-bold break-normal text-emerald-700 dark:text-emerald-300 transition-colors hover:bg-emerald-500/20"
                              >
                                <Download className="h-3 w-3 shrink-0" />
                                <span>{v.label}</span>
                              </button>
                            ))}
                          </div>
                        )}

                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              if (isNativeApp() && (s.kind === 'video' || s.kind === 'stream')) {
                                void MorphEnginesNative.previewMediaStream({
                                  url: s.url,
                                  title: s.label,
                                  referer: snifferReferer.trim() || s.referer || s.frameUrl || undefined,
                                  userAgent: snifferUserAgent.trim() || s.userAgent || undefined,
                                }).catch(() => {
                                  setPreviewStreamUrl(isPreviewOpen ? null : s.url);
                                });
                              } else {
                                setPreviewStreamUrl(isPreviewOpen ? null : s.url);
                              }
                            }}
                            className={`flex min-h-[42px] min-w-[88px] flex-1 items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] font-semibold break-normal transition-colors ${
                              isPreviewOpen
                                ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
                                : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]'
                            }`}
                          >
                            <Eye className="h-3.5 w-3.5 shrink-0" />
                            <span>{isTr ? 'Önizle' : 'Preview'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const itemFmt: DownloadQueueItem['format'] =
                                s.kind === 'audio'
                                  ? 'audio'
                                  : s.kind === 'file'
                                    ? 'file'
                                    : s.kind === 'image'
                                      ? 'thumbnail'
                                      : 'video';
                              const itemQuality =
                                itemFmt === 'audio'
                                  ? (prefs?.proDlDefaultAudioQuality ?? 'mp3_320')
                                  : (s.variants?.[0]?.resolution ||
                                      s.resolution ||
                                      prefs?.proDlDefaultQuality ||
                                      quality ||
                                      '1080p');
                              setQueue((prev) => {
                                const key = queueDedupKey(s.url, itemFmt, itemQuality);
                                if (prev.some((q) => queueDedupKey(q.url, q.format, q.quality) === key)) {
                                  return prev;
                                }
                                const next: DownloadQueueItem[] = [
                                  ...prev,
                                  {
                                    id: `q_${Date.now()}_${idx}`,
                                    url: s.url,
                                    title: resolveSniffedMediaTitle(s) || s.label,
                                    format: itemFmt,
                                    quality: itemQuality,
                                    selected: true,
                                    status: 'pending',
                                    referer: snifferReferer.trim() || s.referer || s.frameUrl || undefined,
                                    origin: s.origin || undefined,
                                    cookie: s.cookie || undefined,
                                    userAgent: snifferUserAgent.trim() || s.userAgent || undefined,
                                    isHls: isHlsStream,
                                    audioUrl: s.audioUrl || undefined,
                                    pairedAudioUrl: pairedAudioUrl || undefined,
                                  },
                                ];
                                saveDownloadQueue(next);
                                return next;
                              });
                            }}
                            className="flex min-h-[42px] min-w-[88px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 py-2 text-[11px] font-semibold break-normal text-[var(--ink)] hover:border-[var(--accent)]"
                          >
                            <Plus className="h-3.5 w-3.5 shrink-0" />
                            <span>{isTr ? 'Kuyruk' : 'Queue'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => runSniffedStreamDownload(s)}
                            className="morph-accent-btn flex min-h-[42px] min-w-[128px] flex-[1.4] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-center text-[11px] font-bold leading-tight break-normal"
                          >
                            <Download className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              {isAudioOnly
                                ? isTr
                                  ? 'Sesi İndir'
                                  : 'Download Audio'
                                : isHlsStream
                                  ? isTr
                                    ? 'Akışı İndir (MP4)'
                                    : 'Download Stream (MP4)'
                                  : hasMediaWithAudio
                                    ? isTr
                                      ? `Akışı İndir (${dlConns}×)`
                                      : `Download Stream (${dlConns}×)`
                                    : isTr
                                      ? `İndir (${dlConns}×)`
                                      : `Download (${dlConns}×)`}
                            </span>
                          </button>
                        </div>

                        {isPreviewOpen && (
                          <div className="mt-2.5 overflow-hidden rounded-xl border border-[var(--line)] bg-black/80 p-1.5">
                            {s.kind === 'image' ? (
                              <img src={s.url} alt={s.label} className="mx-auto max-h-40 rounded-lg object-contain" />
                            ) : s.kind === 'audio' ? (
                              <audio src={s.url} controls className="w-full" />
                            ) : (
                              <video
                                src={s.url}
                                controls
                                playsInline
                                muted
                                className="max-h-44 w-full rounded-lg bg-black"
                              />
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
          {fullUrlModalItem && (
            <div
              className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 px-3 pt-[calc(var(--morph-safe-top,0px)+0.75rem)] pb-[calc(var(--morph-safe-bottom,0px)+0.75rem)] backdrop-blur-[2px] sm:items-center"
              role="dialog"
              aria-modal="true"
              aria-label={isTr ? 'Tam Bağlantı' : 'Full Stream URL'}
              onClick={() => setFullUrlModalItem(null)}
            >
              <div
                className="w-full max-w-lg rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="shrink-0 rounded-lg bg-[var(--accent)]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--accent-text)]">
                      {fullUrlModalItem.ext}
                    </span>
                    <span className="truncate text-xs font-bold text-[var(--ink)]">
                      {isTr ? 'Tam Bağlantı' : 'Full Stream URL'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFullUrlModalItem(null)}
                    aria-label={isTr ? 'Kapat' : 'Close'}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="max-h-48 overflow-y-auto rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3 font-mono text-[11px] leading-relaxed text-[var(--ink)] select-all break-words">
                  {fullUrlModalItem.url}
                </div>
                {fullUrlModalItem.referer && (
                  <p className="mt-2 truncate font-mono text-[10px] text-[var(--muted)]">
                    Referer: {fullUrlModalItem.referer}
                  </p>
                )}
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(fullUrlModalItem.url);
                      setCopiedFullUrl(true);
                    }}
                    className="morph-accent-btn flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold"
                  >
                    {copiedFullUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedFullUrl ? (isTr ? 'Kopyalandı' : 'Copied') : isTr ? 'Kopyala' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Quality & Estimated Size Bottom Sheet ("Alt Kutucuk") */}
      {qualitySheetOpen && qualitySheetEnabled && format !== 'thumbnail' && format !== 'file' && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[2px] sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={isTr ? 'Kalite ve Boyut Seç' : 'Select Quality & Size'}
          onClick={() => setQualitySheetOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl border border-[var(--line)] bg-[var(--surface)] px-4 pb-[calc(var(--morph-safe-bottom,0px)+1.25rem)] pt-3 shadow-2xl sm:rounded-3xl sm:pb-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3.5 h-1.5 w-10 rounded-full bg-[var(--line)] sm:hidden" />
            <div className="mb-3.5 flex items-center justify-between gap-2 px-0.5">
              <div>
                <h3 className="text-base font-extrabold text-[var(--ink)]">
                  {format === 'audio'
                    ? isTr
                      ? 'Ses kalitesi ve boyut'
                      : 'Audio quality & size'
                    : isTr
                      ? 'Video kalitesi ve boyut'
                      : 'Video quality & size'}
                </h3>
                <p className="text-xs text-[var(--muted)]">
                  {showTrimTool && trimEnabled && trimAnalysis.valid
                    ? isTr
                      ? `Kesit süresi ${fmtSec(trimAnalysis.clipDurationSec)}${meta?.durationSec ? ` / ${fmtSec(meta.durationSec)}` : ''} · Çözünürlük ve tahmini boyut`
                      : `Clip ${fmtSec(trimAnalysis.clipDurationSec)}${meta?.durationSec ? ` / ${fmtSec(meta.durationSec)}` : ''} · Resolution & estimated size`
                    : meta?.durationSec && meta.durationSec > 0
                      ? isTr
                        ? `Kaynak süre ${fmtSec(meta.durationSec)} · Çözünürlük ve tahmini boyut`
                        : `Duration ${fmtSec(meta.durationSec)} · Resolution & estimated size`
                      : metaLoading
                        ? isTr
                          ? 'Kaynak akışları taranıyor…'
                          : 'Probing available streams…'
                        : isTr
                          ? 'Çözünürlük ve tahmini dosya boyutunu seç'
                          : 'Pick target quality and estimated file size'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQualitySheetOpen(false)}
                aria-label={isTr ? 'Kapat' : 'Close'}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[60vh] divide-y divide-[var(--line)]/60 overflow-y-auto rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
              {qualityChoices.map((q) => {
                const active = quality === q.id;
                const activeClipSec =
                  showTrimTool && trimEnabled && trimAnalysis.valid ? trimAnalysis.clipDurationSec : 0;
                const est =
                  q.estimatedBytes && q.estimatedBytes > 0
                    ? activeClipSec > 0 && meta?.durationSec && meta.durationSec > 0
                      ? Math.max(32 * 1024, Math.round(q.estimatedBytes * Math.min(1, activeClipSec / meta.durationSec)))
                      : q.estimatedBytes
                    : activeClipSec > 0
                      ? estimateSizeByQuality(q.id, activeClipSec)
                      : meta?.durationSec && meta.durationSec > 0
                        ? estimateSizeByQuality(q.id, meta.durationSec)
                        : 0;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => {
                      setQuality(q.id);
                      setQualitySheetOpen(false);
                    }}
                    className={`flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors active:bg-[var(--accent)]/12 ${
                      active
                        ? 'bg-[var(--accent)]/12 text-[var(--ink)]'
                        : 'text-[var(--ink)] hover:bg-[var(--surface)]/70'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[var(--ink)]">{q.label}</p>
                      <p className="text-xs text-[var(--muted)]">{q.codec}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span
                        className={`font-mono-num text-xs font-bold ${
                          active ? 'text-[var(--accent-text)]' : 'text-[var(--muted)]'
                        }`}
                      >
                        {est > 0
                          ? `~${formatBytes(est)}`
                          : metaLoading
                            ? isTr
                              ? 'Ölçülüyor…'
                              : 'Probing…'
                            : isTr
                              ? 'Süre yok'
                              : 'No duration'}
                      </span>
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                          active
                            ? 'border-[var(--accent-btn-start,var(--accent))] bg-[var(--accent-btn-start,var(--accent))] text-[var(--accent-single-ink)]'
                            : 'border-[var(--line)] bg-transparent text-transparent'
                        }`}
                      >
                        <Check className="h-3 w-3" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
      {/* Web/Desktop Full-Screen Live Capture Browser */}
      {webIdmBrowserUrl !== null && (
        <WebIdmBrowserModal
          initialUrl={webIdmBrowserUrl}
          lang={lang}
          customReferer={snifferReferer.trim() || undefined}
          customUserAgent={snifferUserAgent.trim() || undefined}
          showUaToggle={Boolean(prefs?.expSnifferShowUaToggle)}
          showCurlTool={Boolean(prefs?.expSnifferShowCurlTool)}
          showPrivacyDrawer={Boolean(prefs?.expSnifferPrivacyDrawer)}
          showStatusBar={prefs?.expSnifferShowStatusBar !== false}
          defaultBrowserMode={prefs?.expSnifferBrowserMode || 'mobile'}
          onClose={() => setWebIdmBrowserUrl(null)}
          onExportAll={(captured) => {
            if (captured.length > 0) {
              setSniffedItems((prev) => {
                const map = new Map<string, SniffedMediaItem>();
                for (const item of [...captured, ...prev]) {
                  if (!map.has(item.url)) map.set(item.url, item);
                }
                return sortSniffedStreams(Array.from(map.values()));
              });
              setSnifferNote('');
            }
          }}
          onQuickDownload={(stream, overrideUrl, forceHls, variantAudioUrl) => {
            runSniffedStreamDownload(stream, overrideUrl, forceHls, variantAudioUrl);
          }}
        />
      )}
      {showExtrasDrawer && prefs && (
        <React.Suspense fallback={null}>
          <LazyDownloaderExtrasDrawer
            open={showExtrasDrawer}
            lang={lang}
            prefs={prefs}
            onUpdatePrefs={(patch) => onChangePrefs?.((prev) => ({...prev, ...patch}))}
            partialDownloads={partialDownloads}
            onApplyVerifiedResumeUrl={(part, freshUrl) => {
              const mimeLow = (part.mimeType || '').toLowerCase();
              const resumeFmt: 'video' | 'audio' | 'file' = mimeLow.startsWith('audio/')
                ? 'audio'
                : mimeLow.startsWith('video/')
                  ? 'video'
                  : 'file';
              setUrl(freshUrl);
              setFormat(resumeFmt);
              setActiveTab('single');
              if (part.hashKey) {
                setPendingDownloadRuntimeHints(freshUrl, {resumeHashKey: part.hashKey});
              }
              void Promise.resolve(
                onRun(freshUrl, {
                  format: resumeFmt,
                  engine: 'builtin',
                  ...(part.referer ? {referer: part.referer} : {}),
                })
              ).finally(() => {
                if (isNativeApp()) void refreshPartialDownloads();
              });
            }}
            onClose={() => setShowExtrasDrawer(false)}
          />
        </React.Suspense>
      )}
    </div>
  );
};
