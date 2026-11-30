import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clapperboard,
  Clipboard,
  Cloud,
  Cookie,
  Copy,
  Download,
  Eye,
  FileText,
  Film,
  FolderOpen,
  Globe,
  History,
  Image as ImageIcon,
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
  SlidersHorizontal,
  Smartphone,
  Square,
  Subtitles,
  Trash2,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import {Lang, t} from '../data/i18n';
import {DownloadEngineId, Prefs, formatBytes} from '../data/models';
import {
  DownloadHistoryEntry,
  DownloadQueueItem,
  LinkMediaMeta,
  SmartContentKind,
  SmartPlatformId,
  SniffedMediaItem,
  SponsorBlockSegment,
  analyzeSmartLink,
  clearDownloadHistory,
  detectPlatformFromUrl,
  estimateSizeByQuality,
  fetchLinkMediaMeta,
  fetchSponsorBlockSegments,
  loadDownloadHistory,
  loadDownloadQueue,
  loadSavedCookieProfile,
  probeSniffedStreamInfo,
  saveCookieProfile,
  saveDownloadHistoryEntry,
  saveDownloadQueue,
  sniffMediaStreams,
} from '../engine/linkMetadata';
import {MorphEnginesNative} from '../engine/morphEnginesBridge';
import {isNativeApp} from '../engine/nativeBridge';
import {resolveAutoCategoryForFile} from '../engine/workspaceProStore';

export interface LinkDownloadFailureState {
  url: string;
  format: 'video' | 'audio' | 'thumbnail';
  quality: string;
  message: string;
  triedEngines: DownloadEngineId[];
  triedLabels: string[];
  isInstagram: boolean;
  isSocial: boolean;
  referer?: string;
  frameUrl?: string;
}

export interface LinkDownloaderProProps {
  lang: Lang;
  prefs?: Prefs;
  initialUrl?: string;
  linkError?: LinkDownloadFailureState | null;
  onClearLinkError?: () => void;
  onChangePrefs?: (updater: (prev: Prefs) => Prefs) => void;
  onOpenSettings?: () => void;
  onBack: () => void;
  onRun: (url: string, options: Record<string, string>) => void | Promise<void>;
}

type DownloaderTab = 'single' | 'queue' | 'sniffer';

const VIDEO_QUALITIES = [
  {id: '2160p', label: '4K · 2160p', shortLabel: '4K', codec: 'VP9 / AV1'},
  {id: '1080p60', label: '1080p 60fps', shortLabel: '1080p60', codec: 'H.264 / MP4'},
  {id: '1080p', label: '1080p HD', shortLabel: '1080p', codec: 'MP4'},
  {id: '720p', label: '720p', shortLabel: '720p', codec: 'MP4'},
  {id: '480p', label: '480p', shortLabel: '480p', codec: 'MP4'},
];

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
  const m = Math.floor(sec / 60);
  const r = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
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

export const LinkDownloaderPro: React.FC<LinkDownloaderProProps> = ({
  lang,
  prefs,
  initialUrl = '',
  linkError = null,
  onClearLinkError,
  onChangePrefs,
  onOpenSettings,
  onBack,
  onRun,
}) => {
  const isTr = lang === 'tr';
  const simpleMode = Boolean(prefs?.simpleMode);
  const smartDetectEnabled = prefs?.expDlSmartDetect !== false;
  const qualitySheetEnabled = prefs?.expDlQualitySheet !== false;
  const errorAdvisorEnabled = prefs?.expDlErrorAdvisor !== false;
  const isProDownloader = Boolean(prefs?.expProDownloader) && !simpleMode;
  const [advisorSnifferActive, setAdvisorSnifferActive] = useState(false);
  const [activeTab, setActiveTab] = useState<DownloaderTab>('single');
  const [qualitySheetOpen, setQualitySheetOpen] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);

  useEffect(() => {
    if (!isProDownloader && !advisorSnifferActive && activeTab !== 'single') {
      setActiveTab('single');
    }
  }, [isProDownloader, advisorSnifferActive, activeTab]);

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
  const [format, setFormat] = useState<'video' | 'audio' | 'thumbnail'>('video');
  const [quality, setQuality] = useState<string>(
    prefs?.proDlDefaultQuality
      ? prefs.proDlDefaultQuality
      : prefs?.preferredVideoQuality && prefs.preferredVideoQuality !== 'best'
        ? prefs.preferredVideoQuality
        : '1080p'
  );
  const [meta, setMeta] = useState<LinkMediaMeta | null>(null);
  const [metaLoading, setMetaLoading] = useState(false);

  useEffect(() => {
    setThumbFailed(false);
  }, [meta?.thumbnailUrl]);

  // Trim before download
  const [trimEnabled, setTrimEnabled] = useState(false);
  const [trimStart, setTrimStart] = useState('00:00');
  const [trimEnd, setTrimEnd] = useState('01:00');

  // SponsorBlock
  const [sbEnabled, setSbEnabled] = useState<boolean>(() => Boolean(prefs?.proDlSponsorBlockDefault));
  const [sbCats, setSbCats] = useState<string[]>(() =>
    prefs?.proDlSponsorBlockCats && prefs.proDlSponsorBlockCats.length > 0
      ? prefs.proDlSponsorBlockCats
      : ['sponsor', 'intro', 'outro']
  );
  const [sbSegments, setSbSegments] = useState<SponsorBlockSegment[]>([]);

  // Pro Options (Subtitles, Chapters, ID3, Cookies, Post-Action)
  const [showProOptions, setShowProOptions] = useState(false);
  const [embedSubtitles, setEmbedSubtitles] = useState<'off' | 'tr' | 'en' | 'auto'>(
    () => prefs?.proDlDefaultSubtitles ?? 'off'
  );
  const [embedChapters, setEmbedChapters] = useState<boolean>(() => prefs?.proDlEmbedMetadata !== false);
  const [embedMetadata, setEmbedMetadata] = useState<boolean>(() => prefs?.proDlEmbedMetadata !== false);
  const [cookieText, setCookieText] = useState(() => loadSavedCookieProfile());

  // History
  const [history, setHistory] = useState<DownloadHistoryEntry[]>(() => loadDownloadHistory());
  const [showHistory, setShowHistory] = useState(false);

  // Queue State
  const [queue, setQueue] = useState<DownloadQueueItem[]>(() => loadDownloadQueue());
  const [queuePasteText, setQueuePasteText] = useState('');
  const [queueRunning, setQueueRunning] = useState(false);
  const queuePausedRef = useRef(false);
  const [queuePaused, setQueuePaused] = useState(false);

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
  const [previewStreamUrl, setPreviewStreamUrl] = useState<string | null>(null);
  const [probingSizeUrls, setProbingSizeUrls] = useState<Record<string, boolean>>({});
  const [fullUrlModalItem, setFullUrlModalItem] = useState<SniffedMediaItem | null>(null);
  const [copiedFullUrl, setCopiedFullUrl] = useState(false);
  const urlHoldTimerRef = useRef<number | null>(null);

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

  useEffect(() => {
    if (format === 'audio' && !AUDIO_QUALITIES.some((q) => q.id === quality)) {
      setQuality(prefs?.proDlDefaultAudioQuality ?? 'mp3_320');
    } else if (format === 'video' && !VIDEO_QUALITIES.some((q) => q.id === quality)) {
      setQuality(prefs?.proDlDefaultQuality ?? '1080p');
    }
  }, [format, prefs?.proDlDefaultAudioQuality, prefs?.proDlDefaultQuality]);

  // Live Metadata + SponsorBlock preview debounce
  useEffect(() => {
    if (prefs?.proDlLivePreview === false) {
      setMeta(null);
      setSbSegments([]);
      return;
    }
    const trimmed = url.trim();
    if (!/^https?:\/\/\S+\.\S+/i.test(trimmed)) {
      setMeta(null);
      setSbSegments([]);
      return;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(async () => {
      setMetaLoading(true);
      try {
        const fetched = await fetchLinkMediaMeta(trimmed, ctrl.signal);
        if (!ctrl.signal.aborted) {
          setMeta(fetched);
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
  const smartAnalysis = useMemo(
    () => (smartDetectEnabled ? analyzeSmartLink(url) : null),
    [url, smartDetectEnabled]
  );
  const lastAutoFormatUrlRef = useRef<string>('');

  // Auto-select suggested format once per distinct URL (never fights manual user selection)
  useEffect(() => {
    if (!smartDetectEnabled || !smartAnalysis) return;
    if (lastAutoFormatUrlRef.current === smartAnalysis.normalizedUrl) return;
    lastAutoFormatUrlRef.current = smartAnalysis.normalizedUrl;
    if (smartAnalysis.suggestedFormat !== format) {
      setFormat(smartAnalysis.suggestedFormat);
    }
  }, [smartDetectEnabled, smartAnalysis]);

  const qualityChoices = useMemo(
    () => (format === 'audio' ? AUDIO_QUALITIES : VIDEO_QUALITIES),
    [format]
  );

  const selectedQualityInfo = useMemo(
    () => qualityChoices.find((q) => q.id === quality) ?? qualityChoices[0],
    [qualityChoices, quality]
  );

  const estimatedBytes = useMemo(() => {
    if (meta?.directBytes) return meta.directBytes;
    if (format === 'thumbnail') return 180 * 1024;
    return estimateSizeByQuality(quality, meta?.durationSec ?? 210);
  }, [meta, format, quality]);

  const predictedCategory = useMemo(() => {
    if (prefs?.proDlAutoCategorize === false) return null;
    const clean = url.trim();
    if (!clean) return null;
    const fallbackMime =
      format === 'thumbnail' ? 'image/jpeg' : format === 'audio' ? 'audio/mpeg' : 'video/mp4';
    return resolveAutoCategoryForFile(clean, fallbackMime);
  }, [url, format, prefs?.proDlAutoCategorize]);

  const handlePasteSingle = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setUrl(text.trim());
        onClearLinkError?.();
      }
    } catch {
      // clipboard permission denied
    }
  };

  const buildDownloadOptions = (
    overrideFormat?: 'video' | 'audio' | 'thumbnail',
    overrideQuality?: string,
    overrideEngine?: DownloadEngineId
  ) => {
    const fmt = overrideFormat ?? format;
    const q = overrideQuality ?? quality;
    const opts: Record<string, string> = {
      format: fmt,
      quality: q,
      engine: overrideEngine ?? activeEngine,
    };
    if (isProDownloader && trimEnabled && trimStart.trim() && trimEnd.trim()) {
      opts.trimStart = trimStart.trim();
      opts.trimEnd = trimEnd.trim();
    }
    if (isProDownloader && sbEnabled && sbCats.length > 0) {
      opts.sponsorBlock = sbCats.join(',');
    }
    if (isProDownloader && embedSubtitles !== 'off') opts.subtitles = embedSubtitles;
    if (isProDownloader && embedChapters) opts.embedChapters = '1';
    if (isProDownloader && embedMetadata) opts.embedMetadata = '1';
    if (cookieText.trim()) opts.cookies = cookieText.trim();
    return opts;
  };

  const triggerSingleDownload = (
    overridePostAction?: 'none' | 'video_editor' | 'audio_studio',
    overrideFormat?: 'video' | 'audio' | 'thumbnail',
    overrideQuality?: string,
    overrideEngine?: DownloadEngineId
  ) => {
    const clean = (smartAnalysis?.normalizedUrl || url).trim();
    if (!clean) return;
    onClearLinkError?.();
    const fmt = overrideFormat ?? format;
    const q = overrideQuality ?? quality;
    if (prefs?.proDlSaveHistory !== false) {
      const platformInfo = detectPlatformFromUrl(clean);
      const updatedHistory = saveDownloadHistoryEntry({
        url: clean,
        title: meta?.title || smartAnalysis?.platformName || clean.replace(/^https?:\/\/(www\.)?/, '').slice(0, 64),
        platform: smartAnalysis?.platformName || meta?.platform || platformInfo.platform,
        format: fmt,
        quality: q,
        thumbnailUrl: meta?.thumbnailUrl,
      });
      setHistory(updatedHistory);
    }
    if (cookieText.trim()) saveCookieProfile(cookieText);
    const opts = buildDownloadOptions(fmt, q, overrideEngine);
    if (overridePostAction && overridePostAction !== 'none') {
      opts.postAction = overridePostAction;
    }
    onRun(clean, opts);
  };

  // Queue helpers
  const handleAddQueueUrls = () => {
    const rawLines = queuePasteText
      .split(/[\n\r\s]+/)
      .map((s) => s.trim())
      .filter((s) => /^https?:\/\/\S+/i.test(s));
    if (rawLines.length === 0) return;
    const existing = new Set(queue.map((q) => q.url));
    const added: DownloadQueueItem[] = rawLines
      .filter((u) => !existing.has(u))
      .map((u) => ({
        id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        url: u,
        title: detectPlatformFromUrl(u).platform + ' · ' + u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 42),
        format,
        quality,
        selected: true,
        status: 'pending',
      }));
    const next = [...queue, ...added];
    setQueue(next);
    saveDownloadQueue(next);
    setQueuePasteText('');
  };

  const handleRunQueue = async () => {
    const targets = queue.filter((q) => q.selected && q.status !== 'done');
    if (targets.length === 0) return;
    setQueueRunning(true);
    setQueuePaused(false);
    queuePausedRef.current = false;

    let current = [...queue];
    for (const item of targets) {
      while (queuePausedRef.current) {
        await new Promise((r) => setTimeout(r, 250));
      }
      current = current.map((q) => (q.id === item.id ? {...q, status: 'downloading' as const} : q));
      setQueue(current);
      saveDownloadQueue(current);
      try {
        await Promise.resolve(
          onRun(item.url, {
            ...buildDownloadOptions(item.format, item.quality),
            queueMode: '1',
          })
        );
        current = current.map((q) => (q.id === item.id ? {...q, status: 'done' as const} : q));
      } catch (e) {
        current = current.map((q) =>
          q.id === item.id
            ? {...q, status: 'error' as const, error: e instanceof Error ? e.message : 'Failed'}
            : q
        );
      }
      setQueue(current);
      saveDownloadQueue(current);
    }
    setQueueRunning(false);
  };

  const probeDetectedSizes = async (items: SniffedMediaItem[]) => {
    if (!prefs?.expSnifferSizeProbe || items.length === 0) return;
    const targets = items.slice(0, 8);
    const initialFlags: Record<string, boolean> = {};
    targets.forEach((t) => {
      initialFlags[t.url] = true;
    });
    setProbingSizeUrls(initialFlags);
    await Promise.all(
      targets.map(async (item) => {
        try {
          const metaInfo = await probeSniffedStreamInfo(item, {
            userAgent: Boolean(prefs?.expSnifferCustomHeaders) ? snifferUserAgent.trim() || undefined : undefined,
            useNativeFetch: prefs?.expSnifferNativeFetch !== false,
          });
          if (metaInfo.sizeBytes || metaInfo.durationSec || metaInfo.resolution) {
            setSniffedItems((prev) =>
              prev.map((p) => (p.url === item.url ? {...p, ...metaInfo} : p))
            );
          }
        } finally {
          setProbingSizeUrls((prev) => ({...prev, [item.url]: false}));
        }
      })
    );
  };

  const handleSniff = async (overrideUrl?: string, overrideReferer?: string) => {
    const target = (overrideUrl ?? snifferInput).trim();
    if (!target) return;
    setSniffing(true);
    setSnifferNote('');
    setSnifferStatus('');
    setPreviewStreamUrl(null);
    let lastStatus = '';
    try {
      const effectiveReferer = (overrideReferer ?? snifferReferer).trim() || undefined;
      const results = await sniffMediaStreams(target, undefined, {
        followIframes: prefs?.expSnifferIframeFollow !== false,
        useNativeFetch: isNativeApp() || Boolean(prefs?.expSnifferNativeFetch),
        referer: effectiveReferer,
        userAgent: snifferUserAgent.trim() || undefined,
        onStatus: (msg) => {
          lastStatus = msg;
          setSnifferStatus(msg);
        },
      });
      setSniffedItems(results);
      if (results.length === 0) {
        if (/cloudflare/i.test(lastStatus)) {
          setSnifferNote(lastStatus);
        } else {
          setSnifferNote(
            isTr
              ? 'Doğrudan HTML/iframe taramasında akış bulunamadı (oynatıcı JS/Cloudflare kullanıyor olabilir). "Tarayıcıda Aç & Yakala" ile canlı yakalamayı dene.'
              : 'No direct streams found in HTML/iframe scan (player may use JS/Cloudflare). Try "Open Browser & Capture".'
          );
        }
      } else {
        void probeDetectedSizes(results);
      }
    } finally {
      setSniffing(false);
      setSnifferStatus('');
    }
  };

  const handleInAppBrowserSniff = async (overrideUrl?: string) => {
    const target = (overrideUrl ?? snifferInput).trim();
    if (!target) return;
    if (!isNativeApp()) {
      setSnifferNote(
        isTr
          ? 'Canlı Uygulama İçi Tarayıcı yakalayıcı Android APK içinde çalışır; Web/PWA ortamında ağ sekmesinden .m3u8/.mp4 linkini kopyalayıp yapıştırabilirsin.'
          : 'Live In-App Browser capture runs inside the Android APK; on Web/PWA, paste the .m3u8/.mp4 URL here.'
      );
      return;
    }
    setSniffing(true);
    setSnifferNote('');
    setPreviewStreamUrl(null);
    try {
      const res = await MorphEnginesNative.openMediaSnifferBrowser({
        url: target,
        userAgent: snifferUserAgent.trim() || undefined,
      });
      const captured: SniffedMediaItem[] = Array.isArray(res?.streams) ? res.streams : [];
      setSniffedItems(captured);
      if (captured.length === 0) {
        setSnifferNote(
          isTr
            ? 'Tarayıcıda hiçbir medya akışı yakalanamadı. Oynatıcıyı başlatıp videonun 2-3 saniye yüklenmesini bekledikten sonra "Akışları Al" düğmesine dokun.'
            : 'No streams captured in browser. Start playback for 2-3 seconds before tapping "Capture".'
        );
      } else {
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
    if (isNativeApp()) {
      void handleInAppBrowserSniff(trimmed);
    } else {
      void handleSniff(trimmed, initialReferer);
    }
  };

  if (simpleMode && !(advisorSnifferActive && activeTab === 'sniffer')) {
    const simpleFmt: 'video' | 'audio' = format === 'audio' ? 'audio' : 'video';
    return (
      <div className="mx-auto w-full max-w-lg px-4 pb-28 pt-5 sm:px-6 lg:pb-12">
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

        <div className="mt-5 space-y-4 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5">
          <div>
            <label className="text-xs font-bold text-[var(--muted)]">
              {isTr ? 'Bağlantı' : 'Link'}
            </label>
            <div className="mt-2 flex items-center gap-2">
              <input
                type="url"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  if (linkError) onClearLinkError?.();
                }}
                placeholder="https://..."
                className="min-h-[48px] min-w-0 flex-1 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
              />
              <button
                type="button"
                onClick={handlePasteSingle}
                className="flex h-[48px] shrink-0 items-center gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 text-xs font-bold text-[var(--ink)] hover:border-[var(--accent)]"
              >
                <Clipboard className="h-4 w-4 text-[var(--accent-text)]" />
                <span>{isTr ? 'Yapıştır' : 'Paste'}</span>
              </button>
            </div>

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

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setFormat('video')}
              className={`flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border text-sm font-bold transition-colors ${
                simpleFmt === 'video'
                  ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--ink)]'
                  : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
              }`}
            >
              <Film className="h-4 w-4 text-[var(--accent-text)]" />
              <span>{isTr ? 'Video' : 'Video'}</span>
            </button>
            <button
              type="button"
              onClick={() => setFormat('audio')}
              className={`flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border text-sm font-bold transition-colors ${
                simpleFmt === 'audio'
                  ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--ink)]'
                  : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
              }`}
            >
              <Music className="h-4 w-4 text-[var(--accent-text)]" />
              <span>{isTr ? 'Ses (MP3)' : 'Audio (MP3)'}</span>
            </button>
          </div>

          {linkError && (
            <div className="space-y-2.5 rounded-2xl border border-amber-500/35 bg-amber-500/8 p-3 text-xs">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-[var(--ink)]">
                    {isTr ? 'İndirme tamamlanamadı' : 'Download could not complete'}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--muted)]">
                    {linkError.message}
                  </p>
                </div>
                {onClearLinkError && (
                  <button
                    type="button"
                    onClick={onClearLinkError}
                    aria-label={isTr ? 'Kapat' : 'Dismiss'}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] hover:text-[var(--ink)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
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
                  onClick={() => openSnifferFromError(linkError.url, linkError.referer)}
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
                  onClick={() =>
                    triggerSingleDownload('none', linkError.format, linkError.quality, 'ytdlp_native')
                  }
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
          )}

          <button
            type="button"
            disabled={!url.trim()}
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
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-28 pt-5 sm:px-6 lg:pb-12">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]"
          aria-label={t('Back', lang)}
        >
          <ArrowLeft className="h-4.5 w-4.5" />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-extrabold text-[var(--ink)]">
            {isTr ? 'Bağlantı İndirici' : 'Link Downloader'}
          </h2>
          <p className="text-xs text-[var(--muted)]">
            {isProDownloader
              ? isTr
                ? 'Gelişmiş mod'
                : 'Advanced mode'
              : isTr
                ? 'Video, ses ve kapak indir'
                : 'Download video, audio & cover'}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {!simpleMode && (
            <button
              type="button"
              onClick={() => setShowHistory((v) => !v)}
              className={`flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors ${
                showHistory
                  ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
                  : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]'
              }`}
              aria-label={isTr ? 'Geçmiş' : 'History'}
            >
              <History className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{isTr ? 'Geçmiş' : 'History'}</span>
              {history.length > 0 && <span className="font-mono-num text-[10px] opacity-80">({history.length})</span>}
            </button>
          )}
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label={t('Settings', lang)}
              title={isTr ? 'İndirme Ayarları' : 'Download Settings'}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)]"
            >
              <Settings className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Mode Tabs — Only shown when Experimental Advanced Link Downloader is enabled */}
      {isProDownloader && (
        <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-1">
          {(
            [
              {id: 'single' as const, icon: Download, tr: 'Tekli İndir', en: 'Single'},
              {id: 'queue' as const, icon: ListVideo, tr: `Kuyruk (${queue.length})`, en: `Queue (${queue.length})`},
              {id: 'sniffer' as const, icon: Radar, tr: 'Akış Avcısı', en: 'Sniffer'},
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-bold transition-all ${
                  active
                    ? 'morph-accent-btn shadow-sm'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="truncate">{isTr ? tab.tr : tab.en}</span>
              </button>
            );
          })}
        </div>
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
                className="text-[11px] font-semibold text-[var(--danger)] hover:underline"
              >
                {isTr ? 'Geçmişi Temizle' : 'Clear'}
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
                    <img src={h.thumbnailUrl} alt="" className="h-9 w-14 shrink-0 rounded-lg object-cover" />
                  ) : (
                    <div className="flex h-9 w-14 shrink-0 items-center justify-center rounded-lg bg-[var(--surface)] text-[var(--muted)]">
                      <Globe className="h-4 w-4" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-[var(--ink)]">{h.title}</p>
                    <p className="truncate text-[10px] text-[var(--muted)]">
                      {h.platform} · {h.format.toUpperCase()} {h.quality ? `(${h.quality})` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setUrl(h.url);
                      setActiveTab('single');
                      setShowHistory(false);
                    }}
                    className="rounded-lg border border-[var(--accent)]/40 bg-[var(--accent)]/12 px-2.5 py-1.5 text-[11px] font-bold text-[var(--accent-text)]"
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
        <div className="mt-4 space-y-3.5">
          {/* Clean Everyday URL + Smart Detection Card */}
          <div className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4">
            <label htmlFor="morph-link-input" className="block text-xs font-bold text-[var(--muted)]">
              {isTr ? 'Medya bağlantısı' : 'Media link'}
            </label>

            <div className="mt-2 flex items-center gap-2">
              <div className="relative flex min-w-0 flex-1 items-center">
                <input
                  id="morph-link-input"
                  type="url"
                  value={url}
                  onChange={(e) => {
                    setUrl(e.target.value);
                    if (linkError) onClearLinkError?.();
                  }}
                  placeholder={isTr ? 'Bağlantı yapıştır (https://...)' : 'Paste a link (https://...)'}
                  className="min-h-[48px] w-full rounded-2xl border border-[var(--line)] bg-[var(--inset)] pl-3.5 pr-9 text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
                />
                {url.trim().length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setUrl('');
                      onClearLinkError?.();
                    }}
                    aria-label={isTr ? 'Temizle' : 'Clear'}
                    className="absolute right-2 flex h-7 w-7 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--ink)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={handlePasteSingle}
                className="flex h-[48px] shrink-0 items-center gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 text-xs font-bold text-[var(--ink)] hover:border-[var(--accent)]"
                title={isTr ? 'Panodan Yapıştır' : 'Paste'}
              >
                <Clipboard className="h-4 w-4 text-[var(--accent-text)]" />
                <span className="hidden sm:inline">{isTr ? 'Yapıştır' : 'Paste'}</span>
              </button>
            </div>

            {/* Quiet supported platform icon strip when input is empty */}
            {!url.trim() && smartDetectEnabled && (
              <div className="mt-3 flex items-center justify-around px-1 text-[var(--muted)] opacity-65">
                {SUPPORTED_PREVIEW_PLATFORMS.map((p) => (
                  <span key={p.id} title={p.label} className="inline-flex items-center">
                    <SmartPlatformIcon platformId={p.id} className="h-4 w-4" />
                  </span>
                ))}
              </div>
            )}

            {/* Smart Platform & Content Detection Strip (zero-pill, unified with live metadata) */}
            {smartAnalysis && (
              <div
                className="mt-3 rounded-2xl border bg-[var(--inset)] p-3 transition-colors"
                style={{
                  borderColor: `${smartAnalysis.accentHex}38`,
                }}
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
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl"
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
                      <span className="font-extrabold text-[var(--ink)]">
                        {smartAnalysis.platformName}
                      </span>
                      <span className="text-[var(--muted)]">·</span>
                      <span
                        className="inline-flex items-center gap-1 font-semibold"
                        style={{color: smartAnalysis.accentHex}}
                      >
                        {renderContentKindIcon(smartAnalysis.contentKind, 'h-3.5 w-3.5')}
                        <span>{isTr ? smartAnalysis.contentTypeTr : smartAnalysis.contentTypeEn}</span>
                      </span>
                    </div>

                    <p className="mt-0.5 line-clamp-1 text-xs font-medium text-[var(--ink)]">
                      {meta?.title
                        ? meta.title
                        : metaLoading
                          ? isTr
                            ? 'İçerik bilgisi kontrol ediliyor…'
                            : 'Inspecting link metadata…'
                          : smartAnalysis.host}
                    </p>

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

            {/* Format Picker */}
            <div className="mt-3.5 grid grid-cols-3 gap-2">
              {(
                [
                  {id: 'video' as const, icon: Film, tr: 'Video', en: 'Video'},
                  {id: 'audio' as const, icon: Music, tr: 'Ses / MP3', en: 'Audio'},
                  {id: 'thumbnail' as const, icon: ImageIcon, tr: 'Kapak', en: 'Cover'},
                ] as const
              ).map((f) => {
                const Icon = f.icon;
                const active = format === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFormat(f.id)}
                    className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border text-xs font-bold transition-all ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent)]/14 text-[var(--accent-text)]'
                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{isTr ? f.tr : f.en}</span>
                  </button>
                );
              })}
            </div>

            {/* Quality & Estimated Size: Bottom Sheet Trigger OR Classic Inline Grid */}
            {format !== 'thumbnail' &&
              (qualitySheetEnabled ? (
                <button
                  type="button"
                  onClick={() => setQualitySheetOpen(true)}
                  className="mt-3 flex min-h-[56px] w-full items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-4 py-2.5 text-left transition-colors hover:border-[var(--accent)]/60 active:scale-[0.99]"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-[var(--muted)]">
                      {isTr ? 'Kalite ve boyut' : 'Quality & size'}
                    </p>
                    <p className="mt-0.5 truncate text-sm font-bold text-[var(--ink)]">
                      {selectedQualityInfo.label}
                      <span className="ml-1.5 text-xs font-normal text-[var(--muted)]">
                        · {selectedQualityInfo.codec}
                      </span>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-mono-num text-xs font-bold text-[var(--accent-text)]">
                      ~{formatBytes(estimatedBytes)}
                    </span>
                    <ChevronRight className="h-4 w-4 text-[var(--muted)]" />
                  </div>
                </button>
              ) : (
                <div className="mt-3">
                  <p className="mb-2 text-xs font-semibold text-[var(--muted)]">
                    {isTr ? 'Kalite ve tahmini boyut' : 'Quality & estimated size'}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {qualityChoices.map((q) => {
                      const active = quality === q.id;
                      const est = estimateSizeByQuality(q.id, meta?.durationSec ?? 210);
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => setQuality(q.id)}
                          className={`flex min-h-[48px] flex-col justify-center rounded-2xl border px-3 py-2 text-left transition-colors ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--accent)]/14 text-[var(--ink)]'
                              : 'border-[var(--line)] bg-[var(--inset)] text-[var(--ink)] hover:border-[var(--accent)]/40'
                          }`}
                        >
                          <span className="truncate text-xs font-bold">{q.label}</span>
                          <span className="font-mono-num truncate text-[11px] text-[var(--muted)]">
                            {q.codec} · ~{formatBytes(est)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

            {/* Pro-Only Controls: Engine Bar, Range Boost & Auto-Category (hidden by default; unlock in Experimental) */}
            {isProDownloader && onChangePrefs && (
              <div className="mt-3.5 space-y-2 border-t border-[var(--line)]/70 pt-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-[11px] font-semibold text-[var(--muted)]">
                    {isTr ? 'Motor:' : 'Engine:'}
                  </span>
                  {(
                    [
                      {id: 'builtin' as const, label: 'Morph'},
                      {id: 'newpipe' as const, label: 'NewPipe'},
                      {id: 'ytdlp_native' as const, label: 'yt-dlp'},
                      {id: 'cobalt' as const, label: 'Cobalt'},
                    ] as const
                  ).map((eng) => (
                    <button
                      key={eng.id}
                      type="button"
                      onClick={() => onChangePrefs((p) => ({...p, downloadEngine: eng.id}))}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                        activeEngine === eng.id
                          ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
                          : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {eng.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const enabled = prefs?.proDlRangeAccel !== false;
                      if (!enabled) {
                        onChangePrefs((p) => ({
                          ...p,
                          proDlRangeAccel: true,
                          proDlRangeConnections: 4,
                          concurrentFragments: 4,
                        }));
                      } else {
                        const steps: Array<2 | 4 | 6 | 8> = [2, 4, 6, 8];
                        const cur = prefs?.proDlRangeConnections ?? 4;
                        const idx = steps.indexOf(cur);
                        if (idx === steps.length - 1) {
                          onChangePrefs((p) => ({...p, proDlRangeAccel: false}));
                        } else {
                          const nextConn = steps[idx + 1];
                          onChangePrefs((p) => ({
                            ...p,
                            proDlRangeConnections: nextConn,
                            concurrentFragments: nextConn,
                          }));
                        }
                      }
                    }}
                    className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                      prefs?.proDlRangeAccel !== false
                        ? 'border-amber-500/50 bg-amber-500/12 text-amber-400'
                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                    }`}
                  >
                    <Zap className="h-3 w-3" />
                    <span>
                      {prefs?.proDlRangeAccel !== false
                        ? isTr
                          ? `${prefs?.proDlRangeConnections ?? 4}× Hızlandırıcı`
                          : `${prefs?.proDlRangeConnections ?? 4}× Range Boost`
                        : isTr
                          ? 'Hızlandırıcı Kapalı'
                          : 'Range Boost Off'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onChangePrefs((p) => ({...p, proDlAutoCategorize: p.proDlAutoCategorize === false}))
                    }
                    className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                      prefs?.proDlAutoCategorize !== false
                        ? 'border-[var(--accent)]/45 bg-[var(--accent)]/12 text-[var(--accent-text)]'
                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                    }`}
                  >
                    <FolderOpen className="h-3 w-3" />
                    <span>
                      {prefs?.proDlAutoCategorize !== false
                        ? predictedCategory
                          ? `${isTr ? 'Oto-Klasör' : 'Auto-Folder'} → ${predictedCategory.folderName}`
                          : isTr
                            ? 'Oto-Kategori Açık'
                            : 'Auto-Category On'
                        : isTr
                          ? 'Oto-Kategori Kapalı'
                          : 'Auto-Category Off'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Smart Error & Backup Engine Suggestion Card (shown ONLY when a download fails) */}
          {linkError &&
            (errorAdvisorEnabled ? (
              (() => {
                const isYouTubeErr =
                  smartAnalysis?.platformId === 'youtube' ||
                  smartAnalysis?.platformId === 'youtube_music' ||
                  /(?:youtube\.com|youtu\.be)/i.test(linkError.url);
                const hasCobaltUrl = Boolean((prefs?.cobaltUrl || '').trim());
                const headline = linkError.isInstagram
                  ? isTr
                    ? 'Instagram erişim doğrulaması istedi'
                    : 'Instagram requested access verification'
                  : isYouTubeErr
                    ? isTr
                      ? 'YouTube sunucu doğrulamasına takıldı'
                      : 'YouTube blocked server fetch'
                    : isTr
                      ? 'İndirme tamamlanamadı'
                      : 'Download could not complete';

                // Platform-ranked untried engine order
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

                return (
                  <div className="space-y-3 rounded-3xl border border-amber-500/35 bg-amber-500/8 p-4">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-amber-500/18 text-amber-400">
                          <AlertTriangle className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-extrabold text-[var(--ink)]">{headline}</p>
                          <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
                            {linkError.message}
                          </p>
                        </div>
                      </div>
                      {onClearLinkError && (
                        <button
                          type="button"
                          onClick={onClearLinkError}
                          aria-label={isTr ? 'Kapat' : 'Dismiss'}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--ink)]"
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
                          onClick={() => openSnifferFromError(linkError.url, linkError.referer)}
                          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-2xl border border-[var(--accent)]/50 bg-[var(--accent)]/14 px-3.5 text-xs font-bold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent)]/20 disabled:opacity-45"
                        >
                          <Radar className="h-3.5 w-3.5" />
                          <span>
                            {isTr ? 'Akış Avcısı (Tarayıcıda Aç & Yakala)' : 'Stream Sniffer (Open & Capture)'}
                          </span>
                        </button>
                        {candidateEngines.map((eng) => (
                          <button
                            key={eng.id}
                            type="button"
                            onClick={() =>
                              triggerSingleDownload('none', linkError.format, linkError.quality, eng.id)
                            }
                            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-2xl border border-[var(--accent)]/50 bg-[var(--accent)]/14 px-3.5 text-xs font-bold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent)]/20"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            <span>{isTr ? eng.tr : eng.en}</span>
                          </button>
                        ))}
                        {!isNativeApp() && (
                          <button
                            type="button"
                            disabled
                            title={
                              isTr
                                ? 'yt-dlp Yerel Motor yalnızca Android APK içinde çalışır'
                                : 'yt-dlp Local Engine requires the Android APK'
                            }
                            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3.5 text-xs font-bold text-[var(--muted)] opacity-60"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            <span>
                              {isTr
                                ? 'yt-dlp Yerel Motor (Android APK gerektirir)'
                                : 'yt-dlp Local Engine (Android APK required)'}
                            </span>
                          </button>
                        )}
                        {candidateEngines.length === 0 && isNativeApp() && (
                          <button
                            type="button"
                            onClick={() =>
                              triggerSingleDownload('none', linkError.format, linkError.quality)
                            }
                            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-2xl border border-[var(--accent)]/50 bg-[var(--accent)]/14 px-3.5 text-xs font-bold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent)]/20"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            <span>{isTr ? 'Tekrar Dene' : 'Try Again'}</span>
                          </button>
                        )}
                        {linkError.isInstagram && !isProDownloader && onChangePrefs && (
                          <button
                            type="button"
                            onClick={() => {
                              onChangePrefs((p) => ({...p, expProDownloader: true}));
                              setShowProOptions(true);
                            }}
                            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3.5 text-xs font-bold text-[var(--ink)] hover:border-[var(--accent)]"
                          >
                            <Cookie className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                            <span>{isTr ? 'Çerez Profilini Aç' : 'Open Cookie Profile'}</span>
                          </button>
                        )}
                        {linkError.format !== 'thumbnail' && (
                          <button
                            type="button"
                            onClick={() => {
                              setFormat('thumbnail');
                              triggerSingleDownload('none', 'thumbnail', quality);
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
                        {linkError.isInstagram
                          ? isTr
                            ? 'Instagram bağlantıları bazen giriş doğrulaması ister. Ayarlar → İndirme Motorları üzerinden Cobalt veya yt-dlp sunucusu tanımlayabilir ya da çerez profiliyle tekrar deneyebilirsin.'
                            : 'Instagram often enforces login checks. Configure Cobalt or a yt-dlp server in Settings → Download Engines, or retry with a cookie profile.'
                          : isYouTubeErr
                            ? isTr
                              ? 'YouTube bot doğrulamalarında Android üzerinde NewPipe/yt-dlp, web üzerinde Cobalt sunucusu en yüksek başarı oranını verir.'
                              : 'For YouTube bot checks, NewPipe/yt-dlp on Android or a Cobalt server on web offers the highest reliability.'
                            : isTr
                              ? 'Ayarlar → İndirme Motorları bölümünden Cobalt, NewPipe veya yt-dlp ekleyerek engelli bağlantılarda otomatik yedekleme kullanabilirsin.'
                              : 'Configure Cobalt, NewPipe, or yt-dlp in Settings → Download Engines for automatic backup downloads.'}
                      </p>
                    </div>
                  </div>
                );
              })()
            ) : (
              <div className="flex items-start gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/8 p-3.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-[var(--ink)]">
                    {isTr ? 'İndirme tamamlanamadı' : 'Download could not complete'}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--muted)]">
                    {linkError.message}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => triggerSingleDownload('none', linkError.format, linkError.quality)}
                    className="flex h-8 items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-bold text-[var(--ink)]"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>{isTr ? 'Tekrar' : 'Retry'}</span>
                  </button>
                  {onClearLinkError && (
                    <button
                      type="button"
                      onClick={onClearLinkError}
                      aria-label={isTr ? 'Kapat' : 'Dismiss'}
                      className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--muted)] hover:text-[var(--ink)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}

          {/* Trim Before Download + SponsorBlock Card (Experimental Pro Mode only) */}
          {isProDownloader && (
          <div className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
            {/* Trim Range */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Scissors className="h-4 w-4 text-[var(--accent-text)]" />
                <div>
                  <p className="text-xs font-bold text-[var(--ink)]">
                    {isTr ? 'İndirmeden Önce Kesit Seç' : 'Trim Range Before Download'}
                  </p>
                  <p className="text-[11px] text-[var(--muted)]">
                    {isTr ? 'Sadece belirli saniye aralığını indir' : 'Download only a specific time range'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTrimEnabled((v) => !v)}
                className={`h-6 w-11 rounded-full transition-colors ${
                  trimEnabled ? 'bg-[var(--accent)]' : 'bg-[var(--line)]'
                }`}
                aria-pressed={trimEnabled}
              >
                <span
                  className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                    trimEnabled ? 'translate-x-5.5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>
            {trimEnabled && (
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <div>
                  <label className="text-[10px] font-bold uppercase text-[var(--muted)]">
                    {isTr ? 'Başlangıç (dk:sn)' : 'Start (mm:ss)'}
                  </label>
                  <input
                    type="text"
                    value={trimStart}
                    onChange={(e) => setTrimStart(e.target.value)}
                    placeholder="00:15"
                    className="font-mono-num mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2 text-xs text-[var(--ink)]"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-[var(--muted)]">
                    {isTr ? 'Bitiş (dk:sn)' : 'End (mm:ss)'}
                  </label>
                  <input
                    type="text"
                    value={trimEnd}
                    onChange={(e) => setTrimEnd(e.target.value)}
                    placeholder="01:45"
                    className="font-mono-num mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2 text-xs text-[var(--ink)]"
                  />
                </div>
              </div>
            )}

            <div className="border-t border-[var(--line)] pt-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Shield className="h-4 w-4 text-emerald-400" />
                  <div>
                    <p className="text-xs font-bold text-[var(--ink)]">SponsorBlock</p>
                    <p className="text-[11px] text-[var(--muted)]">
                      {sbSegments.length > 0
                        ? isTr
                          ? `${sbSegments.length} atlanabilir bölüm tespit edildi`
                          : `${sbSegments.length} skippable segments detected`
                        : isTr
                          ? 'Sponsor, giriş ve çıkış bölümlerini otomatik atla'
                          : 'Auto-skip sponsor, intro & outro segments'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSbEnabled((v) => !v)}
                  className={`h-6 w-11 rounded-full transition-colors ${
                    sbEnabled ? 'bg-emerald-500' : 'bg-[var(--line)]'
                  }`}
                  aria-pressed={sbEnabled}
                >
                  <span
                    className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                      sbEnabled ? 'translate-x-5.5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
              {sbEnabled && (
                <div className="mt-2.5 space-y-2">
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
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                            on
                              ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-400'
                              : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                          }`}
                        >
                          {isTr ? c.labelTr : c.labelEn}
                        </button>
                      );
                    })}
                  </div>
                  {sbSegments.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 rounded-xl bg-[var(--inset)] p-2">
                      {sbSegments.slice(0, 6).map((seg, i) => (
                        <span
                          key={i}
                          className="font-mono-num rounded-md bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-400"
                        >
                          {seg.category}: {fmtSec(seg.startSec)}–{fmtSec(seg.endSec)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Expandable Pro Metadata, Subtitles & Cookies */}
            <div className="border-t border-[var(--line)] pt-2">
              <button
                type="button"
                onClick={() => setShowProOptions((v) => !v)}
                className="flex w-full items-center justify-between py-1 text-xs font-bold text-[var(--ink)]"
              >
                <span className="flex items-center gap-2">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                  {isTr ? 'Altyazı, Bölüm, ID3 Etiketi & Çerezler' : 'Subtitles, Chapters, ID3 & Cookies'}
                </span>
                {showProOptions ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>

              {showProOptions && (
                <div className="mt-3 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--muted)]">
                      <Subtitles className="h-3.5 w-3.5" />
                      {isTr ? 'Altyazı Göm' : 'Embed Subtitles'}
                    </span>
                    <div className="flex gap-1">
                      {(['off', 'tr', 'en', 'auto'] as const).map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setEmbedSubtitles(s)}
                          className={`rounded-lg border px-2 py-1 text-[11px] font-bold uppercase ${
                            embedSubtitles === s
                              ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
                              : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                          }`}
                        >
                          {s === 'off' ? (isTr ? 'Kapalı' : 'Off') : s}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setEmbedChapters((v) => !v)}
                      className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                        embedChapters
                          ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--ink)]'
                          : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                      }`}
                    >
                      <Check className={`h-3.5 w-3.5 ${embedChapters ? 'opacity-100' : 'opacity-25'}`} />
                      {isTr ? 'Bölümleri (Chapters) Göm' : 'Embed Chapters'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEmbedMetadata((v) => !v)}
                      className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                        embedMetadata
                          ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--ink)]'
                          : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                      }`}
                    >
                      <Check className={`h-3.5 w-3.5 ${embedMetadata ? 'opacity-100' : 'opacity-25'}`} />
                      {isTr ? 'Kapak & ID3 Etiketi Göm' : 'Embed Cover & ID3 Tags'}
                    </button>
                  </div>

                  <div>
                    <label className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--muted)]">
                      <Cookie className="h-3.5 w-3.5" />
                      {isTr
                        ? 'Çerez (Cookie) Profili — Yaş sınırlı / özel bağlantılar için (isteğe bağlı)'
                        : 'Cookie Profile — For age-gated / private links (optional)'}
                    </label>
                    <textarea
                      rows={2}
                      value={cookieText}
                      onChange={(e) => setCookieText(e.target.value)}
                      placeholder="sessionid=...; csrftoken=... (veya Netscape cookies.txt satırı)"
                      className="mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] p-2.5 font-mono text-[11px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
          )}

          {/* Primary Download + Pro-only Chain Actions */}
          <div className="space-y-2">
            <button
              type="button"
              disabled={!url.trim()}
              onClick={() => triggerSingleDownload('none')}
              className="morph-accent-btn flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl text-sm font-extrabold shadow-md disabled:opacity-45"
            >
              <Download className="h-4.5 w-4.5" />
              <span>
                {format === 'thumbnail'
                  ? isTr
                    ? 'Kapak İndir'
                    : 'Download Cover'
                  : isTr
                    ? `İndir · ${selectedQualityInfo.shortLabel}`
                    : `Download · ${selectedQualityInfo.shortLabel}`}
              </span>
            </button>

            {isProDownloader && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!url.trim()}
                  onClick={() => triggerSingleDownload('video_editor')}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--ink)] hover:border-[var(--accent)] disabled:opacity-40"
                >
                  <Wand2 className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                  <span>{isTr ? 'İndir → Video Editör' : 'Download → Video Editor'}</span>
                </button>
                <button
                  type="button"
                  disabled={!url.trim()}
                  onClick={() => triggerSingleDownload('audio_studio')}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--ink)] hover:border-[var(--accent)] disabled:opacity-40"
                >
                  <Music className="h-3.5 w-3.5 text-emerald-400" />
                  <span>{isTr ? 'İndir → Ses Stüdyosu' : 'Download → Audio Studio'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 2: MULTI-LINK QUEUE ==================== */}
      {activeTab === 'queue' && (
        <div className="mt-4 space-y-4">
          <div className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4">
            <p className="text-xs font-bold text-[var(--ink)]">
              {isTr ? 'Çoklu Bağlantı / Oynatma Listesi Ekle' : 'Add Multiple Links / Playlist'}
            </p>
            <textarea
              rows={3}
              value={queuePasteText}
              onChange={(e) => setQueuePasteText(e.target.value)}
              placeholder={
                isTr
                  ? 'Her satıra bir bağlantı yapıştır:\nhttps://youtu.be/...\nhttps://instagram.com/reel/...'
                  : 'Paste one URL per line:\nhttps://youtu.be/...\nhttps://instagram.com/reel/...'
              }
              className="mt-2 w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] p-3 font-mono text-xs text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
            />
            <div className="mt-2.5 flex items-center gap-2">
              <button
                type="button"
                onClick={handleAddQueueUrls}
                className="morph-accent-btn flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl text-xs font-bold"
              >
                <Plus className="h-4 w-4" />
                <span>{isTr ? 'Kuyruğa Ekle' : 'Add to Queue'}</span>
              </button>
              {queue.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setQueue([]);
                    saveDownloadQueue([]);
                  }}
                  className="flex h-[42px] items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs font-bold text-[var(--danger)]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{isTr ? 'Temizle' : 'Clear'}</span>
                </button>
              )}
            </div>
          </div>

          {queue.length > 0 && (
            <div className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--ink)]">
                  {isTr
                    ? `Kuyruk (${queue.filter((q) => q.selected).length}/${queue.length} seçili)`
                    : `Queue (${queue.filter((q) => q.selected).length}/${queue.length} selected)`}
                </span>
                <div className="flex items-center gap-1.5">
                  {queueRunning ? (
                    <button
                      type="button"
                      onClick={() => {
                        queuePausedRef.current = !queuePausedRef.current;
                        setQueuePaused(queuePausedRef.current);
                      }}
                      className="flex items-center gap-1 rounded-xl border border-[var(--accent)] bg-[var(--accent)]/15 px-3 py-1.5 text-xs font-bold text-[var(--accent-text)]"
                    >
                      {queuePaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                      <span>{queuePaused ? (isTr ? 'Devam Et' : 'Resume') : isTr ? 'Duraklat' : 'Pause'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleRunQueue}
                      className="morph-accent-btn flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>{isTr ? 'Kuyruğu Başlat' : 'Start Queue'}</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                {queue.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-2.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        const next = queue.map((q) =>
                          q.id === item.id ? {...q, selected: !q.selected} : q
                        );
                        setQueue(next);
                        saveDownloadQueue(next);
                      }}
                      className="text-[var(--accent-text)]"
                    >
                      {item.selected ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4 text-[var(--muted)]" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-[var(--ink)]">{item.title || item.url}</p>
                      <p className="truncate font-mono text-[10px] text-[var(--muted)]">{item.url}</p>
                    </div>
                    <span
                      className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                        item.status === 'done'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : item.status === 'downloading'
                            ? 'bg-sky-500/15 text-sky-400'
                            : item.status === 'error'
                              ? 'bg-red-500/15 text-red-400'
                              : 'bg-[var(--surface)] text-[var(--muted)]'
                      }`}
                    >
                      {item.status === 'done'
                        ? isTr ? 'Tamam' : 'Done'
                        : item.status === 'downloading'
                          ? isTr ? 'İniyor...' : 'Running'
                          : item.status === 'error'
                            ? isTr ? 'Hata' : 'Error'
                            : isTr ? 'Bekliyor' : 'Pending'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = queue.filter((q) => q.id !== item.id);
                        setQueue(next);
                        saveDownloadQueue(next);
                      }}
                      className="text-[var(--muted)] hover:text-[var(--danger)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 3: STREAM SNIFFER ==================== */}
      {activeTab === 'sniffer' && (isProDownloader || advisorSnifferActive) && (
        <div className="mt-4 space-y-4">
          {!isProDownloader && advisorSnifferActive && (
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
                <span>{isTr ? 'Tekli İndirmeye Dön' : 'Back to Single Download'}</span>
              </button>
            </div>
          )}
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
                    className="flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2 py-0.5 text-[10px] font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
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

            {/* Active Experimental Capabilities Strip */}
            <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10px] font-bold">
              <span
                className={`rounded-lg px-2 py-0.5 ${
                  Boolean(prefs?.expSnifferIframeFollow)
                    ? 'bg-[var(--accent)]/15 text-[var(--accent-text)]'
                    : 'bg-[var(--inset)] text-[var(--muted)] opacity-60'
                }`}
              >
                iframe {Boolean(prefs?.expSnifferIframeFollow) ? 'ON' : 'OFF'}
              </span>
              <span
                className={`rounded-lg px-2 py-0.5 ${
                  Boolean(prefs?.expSnifferCustomHeaders)
                    ? 'bg-[var(--accent)]/15 text-[var(--accent-text)]'
                    : 'bg-[var(--inset)] text-[var(--muted)] opacity-60'
                }`}
              >
                Referer/UA {Boolean(prefs?.expSnifferCustomHeaders) ? 'ON' : 'OFF'}
              </span>
              <span
                className={`rounded-lg px-2 py-0.5 ${
                  Boolean(prefs?.expSnifferHlsMux)
                    ? 'bg-[var(--accent)]/15 text-[var(--accent-text)]'
                    : 'bg-[var(--inset)] text-[var(--muted)] opacity-60'
                }`}
              >
                HLS→MP4 {Boolean(prefs?.expSnifferHlsMux) ? 'ON' : 'OFF'}
              </span>
            </div>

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
                  className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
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

            <div className={`mt-2.5 grid gap-2 ${(Boolean(prefs?.expSnifferInAppBrowser) || isNativeApp() || advisorSnifferActive) ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
              <button
                type="button"
                disabled={sniffing || !snifferInput.trim()}
                onClick={() => void handleSniff()}
                className="morph-accent-btn flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-3 text-xs font-extrabold disabled:opacity-45"
              >
                {sniffing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Radar className="h-4 w-4" />}
                <span>
                  {sniffing
                    ? snifferStatus || (isTr ? 'Taranıyor...' : 'Scanning...')
                    : isTr
                      ? 'Sayfa & iframe Tara'
                      : 'Scan Page & iframe'}
                </span>
              </button>
              {(Boolean(prefs?.expSnifferInAppBrowser) || isNativeApp() || advisorSnifferActive) && (
                <button
                  type="button"
                  disabled={sniffing || !snifferInput.trim()}
                  onClick={() => void handleInAppBrowserSniff()}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--accent)]/50 bg-[var(--accent)]/12 px-3 text-xs font-extrabold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent)]/20 disabled:opacity-45"
                >
                  <Globe className="h-4 w-4" />
                  <span>{isTr ? 'Tarayıcıda Aç & Yakala' : 'Open Browser & Capture'}</span>
                </button>
              )}
            </div>

            {snifferNote && (
              <p className="mt-2.5 rounded-xl bg-[var(--inset)] p-2.5 text-xs text-[var(--muted)]">
                {snifferNote}
              </p>
            )}
          </div>

          {sniffedItems.length > 0 && (
            <div className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-extrabold text-[var(--ink)]">
                    {isTr ? `Bulunan Akışlar (${sniffedItems.length})` : `Detected Streams (${sniffedItems.length})`}
                  </p>
                  <p className="text-[10px] text-[var(--muted)]">
                    {isTr ? 'Tam bağlantı için linke basılı tut' : 'Long-press any link to view full URL'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSniffedItems([]);
                    setPreviewStreamUrl(null);
                    try {
                      window.sessionStorage.removeItem(SNIFFER_CACHE_KEY);
                    } catch {
                      // ignore
                    }
                  }}
                  className="rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1 text-[11px] font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
                >
                  {isTr ? 'Temizle' : 'Clear'}
                </button>
              </div>
              <div className="space-y-2.5">
                {sniffedItems.map((s, idx) => {
                  const isPreviewOpen = previewStreamUrl === s.url;
                  const canMiniPreview = Boolean(prefs?.expSnifferMiniPreview);
                  const durLabel =
                    s.durationSec && s.durationSec > 0
                      ? s.durationSec >= 60
                        ? `${Math.round(s.durationSec / 60)} dk`
                        : `${s.durationSec} sn`
                      : null;
                  return (
                    <div
                      key={idx}
                      className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3"
                    >
                      <div className="flex items-start gap-2.5">
                        <span className="mt-0.5 shrink-0 rounded-lg bg-[var(--accent)]/15 px-2 py-1 font-mono text-[10px] font-extrabold text-[var(--accent-text)]">
                          {s.ext}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-[var(--ink)]">{s.label}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] font-semibold text-[var(--muted)]">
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
                                {isTr ? 'Ölçülüyor…' : 'Probing…'}
                              </span>
                            ) : (
                              <span className="whitespace-nowrap rounded-md bg-[var(--surface)] px-1.5 py-0.5 text-[var(--muted)]">
                                {isTr ? 'Boyut tespit edilemedi' : 'Size unknown'}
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

                      <div className="mt-2.5 flex items-center gap-2">
                        {canMiniPreview && (
                          <button
                            type="button"
                            onClick={() => {
                              if (isNativeApp() && (s.kind === 'video' || s.kind === 'stream')) {
                                void MorphEnginesNative.previewMediaStream({
                                  url: s.url,
                                  title: s.label,
                                  referer: snifferReferer.trim() || s.referer || s.frameUrl || undefined,
                                  userAgent: snifferUserAgent.trim() || undefined,
                                }).catch(() => {
                                  setPreviewStreamUrl(isPreviewOpen ? null : s.url);
                                });
                              } else {
                                setPreviewStreamUrl(isPreviewOpen ? null : s.url);
                              }
                            }}
                            className={`flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-semibold transition-colors ${
                              isPreviewOpen
                                ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
                                : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]'
                            }`}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>{isTr ? 'Önizle' : 'Preview'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const next: DownloadQueueItem[] = [
                              ...queue,
                              {
                                id: `q_${Date.now()}_${idx}`,
                                url: s.url,
                                title: s.label,
                                format: s.kind === 'audio' ? 'audio' : 'video',
                                quality: s.kind === 'audio' ? 'mp3_320' : '1080p',
                                selected: true,
                                status: 'pending',
                              },
                            ];
                            setQueue(next);
                            saveDownloadQueue(next);
                          }}
                          className="flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-semibold text-[var(--ink)] hover:border-[var(--accent)]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>{isTr ? 'Kuyruk' : 'Queue'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onRun(s.url, {
                              format: s.kind === 'audio' ? 'audio' : 'video',
                              engine: activeEngine,
                              referer: snifferReferer.trim() || s.referer || s.frameUrl || '',
                              userAgent: snifferUserAgent.trim(),
                              hlsMux: s.ext === 'M3U8' || Boolean(prefs?.expSnifferHlsMux) ? '1' : '0',
                            })
                          }
                          className="morph-accent-btn flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-[11px] font-bold"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>
                            {s.ext === 'M3U8'
                              ? isTr
                                ? 'MP4 Al'
                                : 'Get MP4'
                              : isTr
                                ? 'İndir'
                                : 'Get'}
                          </span>
                        </button>
                      </div>

                      {canMiniPreview && isPreviewOpen && (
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
          )}
          {fullUrlModalItem && (
            <div
              className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 backdrop-blur-[2px] sm:items-center"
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
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="max-h-48 overflow-y-auto rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3 font-mono text-[11px] leading-relaxed text-[var(--ink)] select-all break-all">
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
      {qualitySheetOpen && qualitySheetEnabled && format !== 'thumbnail' && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[2px] sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={isTr ? 'Kalite ve Boyut Seç' : 'Select Quality & Size'}
          onClick={() => setQualitySheetOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl border border-[var(--line)] bg-[var(--surface)] px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-3 shadow-2xl sm:rounded-3xl sm:pb-5"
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
                  {isTr ? 'Çözünürlük ve tahmini dosya boyutunu seç' : 'Pick target quality and estimated file size'}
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

            <div className="divide-y divide-[var(--line)]/60 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
              {qualityChoices.map((q) => {
                const active = quality === q.id;
                const est = estimateSizeByQuality(q.id, meta?.durationSec ?? 210);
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
                        ~{formatBytes(est)}
                      </span>
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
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
    </div>
  );
};
