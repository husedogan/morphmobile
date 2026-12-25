import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Film,
  FolderDown,
  Globe,
  Layers,
  Lock,
  Monitor,
  Music,
  Radar,
  Radio,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Star,
  Terminal,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  cleanMediaPageTitle,
  extractMediaUrlsFromText,
  isGenericMediaLabel,
  parseCurlSniffInput,
  probeSniffedStreamInfo,
  sniffMediaStreams,
  type SniffedMediaItem,
} from '../engine/linkMetadata';
import {formatBytes} from '../data/models';
import type {Lang} from '../data/i18n';

interface WebIdmBrowserModalProps {
  initialUrl: string;
  lang: Lang;
  customReferer?: string;
  customUserAgent?: string;
  showUaToggle?: boolean;
  showCurlTool?: boolean;
  showPrivacyDrawer?: boolean;
  showStatusBar?: boolean;
  defaultBrowserMode?: 'mobile' | 'desktop';
  onClose: () => void;
  onExportAll: (streams: SniffedMediaItem[]) => void;
  onQuickDownload: (
    stream: SniffedMediaItem,
    overrideUrl?: string,
    forceHls?: boolean,
    variantAudioUrl?: string
  ) => void;
}

function sortBrowserStreams(list: SniffedMediaItem[]): SniffedMediaItem[] {
  const rank = (s: SniffedMediaItem): number => {
    if (s.isMasterHls || (s.variants && s.variants.length > 0)) return 0;
    if (s.isHls || s.ext === 'M3U8' || s.kind === 'stream') return 1;
    if (s.kind === 'video') return 2;
    if (s.kind === 'file') return 3;
    if (s.kind === 'audio') return 4;
    return 5;
  };
  return [...list].sort((a, b) => {
    const rDiff = rank(a) - rank(b);
    if (rDiff !== 0) return rDiff;
    return (b.sizeBytes || 0) - (a.sizeBytes || 0);
  });
}

// [D-10] Persisted allowlist & ephemeral cookie toggle keys + built-in tracker patterns
const SNIFFER_ALLOWLIST_KEY = 'morph_sniffer_allowlist_v1';
const SNIFFER_EPHEMERAL_KEY = 'morph_sniffer_ephemeral_v1';
const TRACKER_HOST_PATTERNS: readonly string[] = [
  'doubleclick.net',
  'googlesyndication.com',
  'google-analytics.com',
  'googletagmanager.com',
  'adservice.google.',
  'taboola.com',
  'outbrain.com',
  'criteo.com',
  'scorecardresearch.com',
  'hotjar.com',
  'mixpanel.com',
  'pixel.facebook.com',
  'ads.twitter.com',
  'adnxs.com',
  'pubmatic.com',
  'rubiconproject.com',
];

function loadSnifferAllowlist(): string[] {
  try {
    const raw = localStorage.getItem(SNIFFER_ALLOWLIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((x) => String(x || '').trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0])
      .filter(Boolean)
      .slice(0, 64);
  } catch {
    return [];
  }
}

function loadSnifferEphemeral(): boolean {
  try {
    return localStorage.getItem(SNIFFER_EPHEMERAL_KEY) === '1';
  } catch {
    return false;
  }
}

function isBlockedTrackerUrl(rawUrl: string, allowlist: string[]): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    if (allowlist.some((d) => host === d || host.endsWith(`.${d}`))) {
      return false;
    }
    return TRACKER_HOST_PATTERNS.some((pat) => host === pat || host.endsWith(`.${pat}`) || host.includes(pat));
  } catch {
    return false;
  }
}

// [D-04] Sanitize sensitive URL query params & build redacted cURL command
function redactSensitiveQueryParams(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    const sensitive = /^(token|access_token|auth|authorization|sig|signature|cookie|key|api_key)$/i;
    let changed = false;
    for (const [k] of u.searchParams.entries()) {
      if (sensitive.test(k)) {
        u.searchParams.set(k, 'REDACTED');
        changed = true;
      }
    }
    return changed ? u.toString() : rawUrl;
  } catch {
    return rawUrl;
  }
}

function escapeShellSingleQuote(val: string): string {
  return val.replace(/'/g, `'\\''`);
}

function buildSanitizedCurl(item: SniffedMediaItem, overrideReferer?: string): string {
  const safeUrl = redactSensitiveQueryParams(item.url);
  const parts: string[] = [`curl '${escapeShellSingleQuote(safeUrl)}'`];
  const ref = (overrideReferer ?? item.referer ?? '').trim();
  if (ref) parts.push(`-H 'Referer: ${escapeShellSingleQuote(ref)}'`);
  if (item.origin) parts.push(`-H 'Origin: ${escapeShellSingleQuote(item.origin)}'`);
  if (item.userAgent) parts.push(`-H 'User-Agent: ${escapeShellSingleQuote(item.userAgent)}'`);
  if (item.mimeType) parts.push(`-H 'Accept: ${escapeShellSingleQuote(item.mimeType)}'`);
  if (item.cookie) parts.push(`-H 'Cookie: <REDACTED>'`);
  return parts.join(' \\\n  ');
}

function clearAccessibleSessionCookies(): void {
  try {
    if (typeof document === 'undefined' || !document.cookie) return;
    const cookies = document.cookie.split(';');
    for (const c of cookies) {
      const eq = c.indexOf('=');
      const name = (eq > -1 ? c.slice(0, eq) : c).trim();
      if (name) {
        document.cookie = `${name}=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/`;
      }
    }
  } catch {
    // ignore cookie clearing errors
  }
}

// [Roadmap 4] Quick Bookmarks presets & storage for WebView/Browser Sniffer
const SNIFFER_BOOKMARKS_KEY = 'morph_sniffer_bookmarks_v1';
interface SnifferBookmark {
  label: string;
  url: string;
  custom?: boolean;
}
const DEFAULT_SNIFFER_BOOKMARKS: SnifferBookmark[] = [
  {label: 'YouTube', url: 'https://m.youtube.com'},
  {label: 'Instagram', url: 'https://www.instagram.com'},
  {label: 'TikTok', url: 'https://www.tiktok.com'},
  {label: 'X', url: 'https://x.com'},
  {label: 'Reddit', url: 'https://www.reddit.com'},
  {label: 'Vimeo', url: 'https://vimeo.com'},
  {label: 'SoundCloud', url: 'https://soundcloud.com'},
];

function loadCustomSnifferBookmarks(): SnifferBookmark[] {
  try {
    const raw = localStorage.getItem(SNIFFER_BOOKMARKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x) => x && typeof x.url === 'string' && typeof x.label === 'string')
      .slice(0, 16)
      .map((x) => ({label: String(x.label).slice(0, 28), url: String(x.url), custom: true}));
  } catch {
    return [];
  }
}

function normalizeNavUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.includes('.') && !trimmed.includes(' ')) return `https://${trimmed}`;
  return `https://html.duckduckgo.com/html/?q=${encodeURIComponent(trimmed)}`;
}

function formatCompactDisplayUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const u = new URL(trimmed);
    const host = u.hostname.replace(/^www\./i, '');
    const path = u.pathname === '/' ? '' : u.pathname;
    return `${host}${path}`;
  } catch {
    return trimmed;
  }
}

export const WebIdmBrowserModal: React.FC<WebIdmBrowserModalProps> = ({
  initialUrl,
  lang,
  customReferer,
  customUserAgent,
  showUaToggle = false,
  showCurlTool = false,
  showPrivacyDrawer = false,
  showStatusBar = true,
  defaultBrowserMode = 'mobile',
  onClose,
  onExportAll,
  onQuickDownload,
}) => {
  const isTr = lang === 'tr';
  const startUrl = normalizeNavUrl(initialUrl);

  const [urlInput, setUrlInput] = useState(startUrl);
  const [addressFocused, setAddressFocused] = useState(false);
  const [activeUrl, setActiveUrl] = useState(startUrl);
  const [historyStack, setHistoryStack] = useState<string[]>(startUrl ? [startUrl] : []);
  const [uaMode, setUaMode] = useState<'desktop' | 'mobile'>(defaultBrowserMode);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [loadingPage, setLoadingPage] = useState(Boolean(startUrl));
  const [challengeWarning, setChallengeWarning] = useState(false);
  const [proxyUnavailable, setProxyUnavailable] = useState(false);
  const [proxyAuthBlocked, setProxyAuthBlocked] = useState(false);
  const [dismissChallengeOverlay, setDismissChallengeOverlay] = useState(false);

  const [streams, setStreams] = useState<SniffedMediaItem[]>([]);
  const [probingUrls, setProbingUrls] = useState<Record<string, boolean>>({});
  const [sheetOpen, setSheetOpen] = useState(false);
  const [filterKind, setFilterKind] = useState<'all' | 'hls' | 'video' | 'audio'>('all');
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [pageTitle, setPageTitle] = useState('');

  // cURL / direct stream import drawer (works even on protected sites)
  const [curlPanelOpen, setCurlPanelOpen] = useState(false);
  const [curlInput, setCurlInput] = useState('');
  const [curlError, setCurlError] = useState('');

  // [D-04] Per-stream HTTP Inspector / sanitized cURL export state
  const [expandedInspectorUrl, setExpandedInspectorUrl] = useState<string | null>(null);
  const [refererDrafts, setRefererDrafts] = useState<Record<string, string>>({});
  const [copiedCurlUrl, setCopiedCurlUrl] = useState<string | null>(null);

  // [D-10] Ad/Tracker allowlist, blocked counter & ephemeral cookie mode
  const [shieldPanelOpen, setShieldPanelOpen] = useState(false);
  const [allowlist, setAllowlist] = useState<string[]>(() => loadSnifferAllowlist());
  const [allowlistDraft, setAllowlistDraft] = useState('');
  const [blockedCount, setBlockedCount] = useState(0);
  const [ephemeralMode, setEphemeralMode] = useState<boolean>(() => loadSnifferEphemeral());

  const saveAllowlist = (next: string[]) => {
    const cleaned = Array.from(new Set(next.map((d) => d.trim().toLowerCase()).filter(Boolean))).slice(0, 64);
    setAllowlist(cleaned);
    try {
      localStorage.setItem(SNIFFER_ALLOWLIST_KEY, JSON.stringify(cleaned));
    } catch {
      // ignore
    }
  };

  const toggleEphemeralMode = () => {
    setEphemeralMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SNIFFER_EPHEMERAL_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleCloseWithPrivacy = useCallback(() => {
    if (ephemeralMode) {
      clearAccessibleSessionCookies();
      seenUrlsRef.current.clear();
      setStreams([]);
      setBlockedCount(0);
    }
    onClose();
  }, [ephemeralMode, onClose]);
  // [Roadmap 4] Quick Bookmarks state
  const [customBookmarks, setCustomBookmarks] = useState<SnifferBookmark[]>(() => loadCustomSnifferBookmarks());
  const allBookmarks = useMemo<SnifferBookmark[]>(() => {
    const seen = new Set<string>();
    const out: SnifferBookmark[] = [];
    for (const bm of [...customBookmarks, ...DEFAULT_SNIFFER_BOOKMARKS]) {
      const key = bm.url.replace(/\/+$/, '').toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(bm);
    }
    return out;
  }, [customBookmarks]);
  const isCurrentUrlBookmarked = useMemo(() => {
    if (!activeUrl) return false;
    const key = activeUrl.replace(/\/+$/, '').toLowerCase();
    return customBookmarks.some((b) => b.url.replace(/\/+$/, '').toLowerCase() === key);
  }, [activeUrl, customBookmarks]);
  const toggleCurrentBookmark = () => {
    if (!activeUrl) return;
    const key = activeUrl.replace(/\/+$/, '').toLowerCase();
    setCustomBookmarks((prev) => {
      const exists = prev.some((b) => b.url.replace(/\/+$/, '').toLowerCase() === key);
      let next: SnifferBookmark[];
      if (exists) {
        next = prev.filter((b) => b.url.replace(/\/+$/, '').toLowerCase() !== key);
      } else {
        let hostLabel = pageTitle.trim();
        if (!hostLabel) {
          try {
            hostLabel = new URL(activeUrl).hostname.replace(/^www\./i, '');
          } catch {
            hostLabel = activeUrl.slice(0, 20);
          }
        }
        next = [{label: hostLabel.slice(0, 24), url: activeUrl, custom: true}, ...prev].slice(0, 16);
      }
      try {
        localStorage.setItem(SNIFFER_BOOKMARKS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const seenUrlsRef = useRef<Set<string>>(new Set());
  const pageTitleRef = useRef<string>('');
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const addressInputRef = useRef<HTMLInputElement | null>(null);
  const probeAbortRef = useRef<AbortController>(new AbortController());

  useEffect(() => {
    const ctrl = probeAbortRef.current;
    return () => {
      ctrl.abort();
    };
  }, []);

  const probeOne = useCallback(
    async (item: SniffedMediaItem) => {
      if (item.sizeBytes || (item.variants && item.variants.length > 0)) return;
      setProbingUrls((prev) => ({...prev, [item.url]: true}));
      try {
        const info = await probeSniffedStreamInfo(item, {
          userAgent: customUserAgent?.trim() || item.userAgent,
          useNativeFetch: false,
          signal: probeAbortRef.current.signal,
        });
        if (info.isHtmlJunk) {
          setStreams((prev) => prev.filter((p) => p.url !== item.url));
          return;
        }
        if (
          info.sizeBytes ||
          info.durationSec ||
          info.resolution ||
          info.isHls ||
          info.isMasterHls ||
          info.audioUrl ||
          (info.variants && info.variants.length > 0)
        ) {
          setStreams((prev) => sortBrowserStreams(prev.map((p) => (p.url === item.url ? {...p, ...info} : p))));
        }
      } finally {
        setProbingUrls((prev) => ({...prev, [item.url]: false}));
      }
    },
    [customUserAgent]
  );

  const addCapturedStream = useCallback(
    (incoming: SniffedMediaItem) => {
      const cleanUrl = incoming.url?.trim();
      if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) return;
      if (isBlockedTrackerUrl(cleanUrl, allowlist)) {
        setBlockedCount((c) => c + 1);
        return;
      }
      if (seenUrlsRef.current.has(cleanUrl)) return;
      seenUrlsRef.current.add(cleanUrl);
      const effectivePageTitle =
        cleanMediaPageTitle(incoming.pageTitle) || cleanMediaPageTitle(pageTitleRef.current) || undefined;
      const effectiveLabel =
        effectivePageTitle && isGenericMediaLabel(incoming.label) ? effectivePageTitle : incoming.label;
      const normalized: SniffedMediaItem = {
        ...incoming,
        url: cleanUrl,
        label: effectiveLabel,
        ...(effectivePageTitle ? {pageTitle: effectivePageTitle} : {}),
        referer: customReferer?.trim() || incoming.referer || activeUrl || undefined,
        userAgent: customUserAgent?.trim() || incoming.userAgent || undefined,
      };
      setStreams((prev) => sortBrowserStreams([normalized, ...prev]));
      void probeOne(normalized);
    },
    [activeUrl, allowlist, customReferer, customUserAgent, probeOne]
  );

  const navigateTo = useCallback((raw: string) => {
    const nextUrl = normalizeNavUrl(raw);
    if (!nextUrl) return;
    pageTitleRef.current = '';
    setPageTitle('');
    setUrlInput(nextUrl);
    setActiveUrl(nextUrl);
    setDismissChallengeOverlay(false);
    setChallengeWarning(false);
    setHistoryStack((prev) => (prev[prev.length - 1] === nextUrl ? prev : [...prev, nextUrl]));
    setReloadNonce((n) => n + 1);
    addressInputRef.current?.blur();
  }, []);

  // Run background deep server scan whenever activeUrl changes
  useEffect(() => {
    if (!activeUrl) return;
    let cancelled = false;
    const controller = new AbortController();
    setChallengeWarning(false);
    setProxyUnavailable(false);
    setProxyAuthBlocked(false);
    setDismissChallengeOverlay(false);
    setLoadingPage(true);

    fetch('/api/ping', {signal: controller.signal})
      .then(async (r) => {
        const ct = (r.headers.get('content-type') || '').toLowerCase();
        if (cancelled) return;
        if (!r.ok || !ct.includes('application/json')) {
          setProxyUnavailable(true);
          setLoadingPage(false);
          return;
        }
        const data = (await r.json().catch(() => null)) as {authRequired?: boolean} | null;
        if (!cancelled && data?.authRequired === true) {
          setProxyAuthBlocked(true);
          setLoadingPage(false);
        }
      })
      .catch(() => {
        // Offline or network block; background scan continues
      });

    void sniffMediaStreams(activeUrl, controller.signal, {
      followIframes: true,
      useNativeFetch: false,
      referer: customReferer?.trim() || undefined,
      userAgent: customUserAgent?.trim() || undefined,
      onStatus: (msg) => {
        if (!cancelled && /cloudflare|doğrulama|challenge|human/i.test(msg)) {
          setChallengeWarning(true);
        }
      },
    })
      .then((found) => {
        if (cancelled) return;
        for (const item of found) {
          if (item.kind === 'image') continue;
          addCapturedStream(item);
        }
      })
      .catch(() => {
        // ignore background scan errors
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [activeUrl, reloadNonce, customReferer, customUserAgent, addCapturedStream]);

  // Listen for live postMessage events from our proxy script (top frame + nested player iframes)
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev.source === window) return;
      const iframeWin = iframeRef.current?.contentWindow;
      if (!iframeWin || !ev.source) return;
      let fromOurIframe = ev.source === iframeWin;
      if (!fromOurIframe) {
        try {
          let cursor = ev.source as Window | null;
          for (let depth = 0; depth < 8 && cursor && cursor !== window; depth += 1) {
            if (cursor === iframeWin) {
              fromOurIframe = true;
              break;
            }
            const parentWin = cursor.parent;
            if (!parentWin || parentWin === cursor) break;
            cursor = parentWin;
          }
        } catch {
          fromOurIframe = false;
        }
      }
      if (!fromOurIframe) return;
      const data = ev.data as Record<string, unknown> | null;
      if (!data || typeof data !== 'object' || data.__morphIdm !== 1) return;

      if (data.type === 'nav') {
        if (typeof data.title === 'string' && data.title.trim()) {
          const cleaned = cleanMediaPageTitle(data.title);
          if (cleaned) {
            pageTitleRef.current = cleaned;
            setPageTitle(cleaned);
            setStreams((prev) =>
              prev.map((s) =>
                s.pageTitle
                  ? s
                  : {
                      ...s,
                      pageTitle: cleaned,
                      label: isGenericMediaLabel(s.label) ? cleaned : s.label,
                    }
              )
            );
          }
        }
        if (data.challenge === true) {
          setChallengeWarning(true);
        }
        setLoadingPage(false);
        return;
      }

      if (data.type === 'navigate' && typeof data.url === 'string') {
        try {
          const parsed = new URL(data.url);
          if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            navigateTo(parsed.toString());
          }
        } catch {
          // ignore invalid navigation URLs
        }
        return;
      }

      if (data.type === 'stream' && typeof data.url === 'string') {
        let parsed: URL;
        try {
          parsed = new URL(data.url);
          if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
        } catch {
          return;
        }
        const ext = typeof data.ext === 'string' && data.ext.trim() ? data.ext.trim().toUpperCase() : 'MP4';
        const isHls = data.isHls === true || ext === 'M3U8';
        const kind: SniffedMediaItem['kind'] = isHls
          ? 'stream'
          : data.kind === 'audio'
            ? 'audio'
            : 'video';
        const lastPart = decodeURIComponent(parsed.pathname.split('/').pop() || `${ext} Stream`);
        addCapturedStream({
          url: parsed.toString(),
          kind,
          ext,
          isHls,
          label:
            pageTitleRef.current && isGenericMediaLabel(lastPart)
              ? pageTitleRef.current
              : lastPart.slice(0, 64) || pageTitleRef.current || `${ext} Stream`,
          ...(pageTitleRef.current || pageTitle ? {pageTitle: pageTitleRef.current || pageTitle} : {}),
          referer: typeof data.referer === 'string' ? data.referer : activeUrl,
          origin: typeof data.origin === 'string' ? data.origin : undefined,
          userAgent: typeof data.userAgent === 'string' ? data.userAgent : undefined,
          sourceFrame: typeof data.sourceFrame === 'string' ? data.sourceFrame : 'Canlı-Web',
        });
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [activeUrl, addCapturedStream, navigateTo]);

  // Close on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (sheetOpen) setSheetOpen(false);
        else if (shieldPanelOpen) setShieldPanelOpen(false);
        else if (curlPanelOpen) setCurlPanelOpen(false);
        else handleCloseWithPrivacy();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheetOpen, shieldPanelOpen, curlPanelOpen, handleCloseWithPrivacy]);

  const handleBack = () => {
    if (sheetOpen) {
      setSheetOpen(false);
      return;
    }
    if (historyStack.length > 1) {
      const nextStack = historyStack.slice(0, -1);
      const prevUrl = nextStack[nextStack.length - 1];
      setHistoryStack(nextStack);
      setUrlInput(prevUrl);
      setActiveUrl(prevUrl);
      setDismissChallengeOverlay(false);
      setReloadNonce((n) => n + 1);
    }
  };

  const handleReload = () => {
    if (!activeUrl) return;
    setLoadingPage(true);
    setChallengeWarning(false);
    setDismissChallengeOverlay(false);
    setReloadNonce((n) => n + 1);
  };

  const handleImportCurlOrStream = () => {
    const raw = curlInput.trim();
    if (!raw) return;
    setCurlError('');

    const curlItem = parseCurlSniffInput(raw);
    if (curlItem) {
      addCapturedStream(curlItem);
      setCurlInput('');
      setCurlPanelOpen(false);
      setSheetOpen(true);
      return;
    }

    const extracted = extractMediaUrlsFromText(raw, activeUrl || undefined).filter((i) => i.kind !== 'image');
    if (extracted.length > 0) {
      for (const item of extracted) {
        addCapturedStream({...item, sourceFrame: 'Yapıştır'});
      }
      setCurlInput('');
      setCurlPanelOpen(false);
      setSheetOpen(true);
      return;
    }

    setCurlError(
      isTr
        ? 'Geçerli bir cURL komutu veya .m3u8/.mp4 akış bağlantısı bulunamadı.'
        : 'No valid cURL command or .m3u8/.mp4 stream URL found.'
    );
  };

  const proxyIframeSrc = useMemo(() => {
    if (!activeUrl) return '';
    const refParam = customReferer?.trim() ? `&ref=${encodeURIComponent(customReferer.trim())}` : '';
    return `/api/idm-proxy?url=${encodeURIComponent(activeUrl)}${refParam}&mode=${uaMode}&_r=${reloadNonce}`;
  }, [activeUrl, customReferer, uaMode, reloadNonce]);

  const displayStreams = useMemo(() => {
    const childCoveredUrls = new Set<string>();
    for (const item of streams) {
      if (item.isMasterHls || (item.variants && item.variants.length > 0)) {
        if (item.audioUrl) childCoveredUrls.add(item.audioUrl);
        for (const v of item.variants ?? []) {
          if (v.url) childCoveredUrls.add(v.url);
          if (v.audioUrl) childCoveredUrls.add(v.audioUrl);
        }
      }
    }
    return streams.filter((item) => !childCoveredUrls.has(item.url));
  }, [streams]);

  const hlsCount = displayStreams.filter((s) => s.isHls || s.ext === 'M3U8' || s.kind === 'stream').length;
  const videoCount = displayStreams.filter((s) => s.kind === 'video').length;
  const audioCount = displayStreams.filter((s) => s.kind === 'audio').length;

  const filteredStreams = displayStreams.filter((s) => {
    if (filterKind === 'all') return true;
    if (filterKind === 'hls') return Boolean(s.isHls || s.ext === 'M3U8' || s.kind === 'stream');
    if (filterKind === 'video') return s.kind === 'video';
    if (filterKind === 'audio') return s.kind === 'audio';
    return true;
  });

  const showUtilityStrip = showUaToggle || showCurlTool;
  const isDirtyInput = addressFocused || urlInput.trim() !== activeUrl.trim();
  const isSecureUrl = /^https:\/\//i.test(activeUrl);
  const displayAddressValue = addressFocused ? urlInput : formatCompactDisplayUrl(urlInput);

  const compactStatusLabel =
    displayStreams.length > 0
      ? isTr
        ? `${displayStreams.length} akış hazır`
        : `${displayStreams.length} streams ready`
      : challengeWarning
        ? isTr
          ? 'Doğrulama algılandı'
          : 'Verification detected'
        : loadingPage && activeUrl
          ? isTr
            ? 'Sayfa yükleniyor'
            : 'Loading page'
          : isTr
            ? 'Canlı yakalama hazır'
            : 'Live capture ready';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col overflow-x-hidden bg-[var(--paper)] text-[var(--ink)]"
      role="dialog"
      aria-modal="true"
      aria-label={isTr ? 'Canlı Yakalama Tarayıcısı' : 'Live Capture Browser'}
    >
      {/* Ultra-Modern Frosted Browser Chrome */}
      <div className="relative border-b border-[var(--line)]/80 bg-[var(--surface)]/95 backdrop-blur-2xl">
        <div className="flex items-center gap-2 px-2.5 py-2 sm:px-3.5">
          <button
            type="button"
            onClick={handleBack}
            disabled={historyStack.length <= 1 && !sheetOpen}
            aria-label={isTr ? 'Geri' : 'Back'}
            className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--inset)]/90 text-[var(--ink)] transition-colors hover:border-[var(--accent)] active:scale-95 disabled:opacity-30"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          {/* Unified Floating Address Bar (inline reload / submit saves an entire button slot) */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              navigateTo(urlInput);
            }}
            className={`flex h-[42px] min-w-0 flex-1 items-center gap-2 rounded-2xl border bg-[var(--inset)] pl-3 pr-1 transition-all ${
              addressFocused
                ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/15'
                : 'border-[var(--line)] hover:border-[var(--line)]'
            }`}
          >
            {addressFocused ? (
              <Search className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
            ) : isSecureUrl ? (
              <Lock className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
            ) : activeUrl ? (
              <Globe className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
            ) : (
              <Search className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
            )}

            <input
              ref={addressInputRef}
              type="text"
              value={displayAddressValue}
              onFocus={(e) => {
                setAddressFocused(true);
                const el = e.currentTarget;
                window.setTimeout(() => el.select(), 0);
              }}
              onBlur={() => setAddressFocused(false)}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder={isTr ? 'Adres yaz veya ara' : 'Search or enter URL'}
              className="min-w-0 flex-1 bg-transparent text-[13px] font-medium text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none"
            />

            {addressFocused && urlInput.length > 0 && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setUrlInput('')}
                aria-label={isTr ? 'Temizle' : 'Clear'}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--ink)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}

            {isDirtyInput || !activeUrl ? (
              <button
                type="submit"
                aria-label={isTr ? 'Git' : 'Go'}
                className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-xl border border-[var(--accent)]/50 bg-[var(--accent)]/15 text-[var(--accent-text)] transition-colors hover:bg-[var(--accent)]/25 active:scale-95"
              >
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleReload}
                aria-label={isTr ? 'Yenile' : 'Reload'}
                className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)]/80 text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)] active:scale-95"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingPage ? 'animate-spin text-[var(--accent)]' : ''}`} />
              </button>
            )}
          </form>

          <button
            type="button"
            onClick={() => {
              if (streams.length > 0) onExportAll(streams);
              handleCloseWithPrivacy();
            }}
            aria-label={isTr ? 'Kapat' : 'Close'}
            className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--inset)]/90 text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)] active:scale-95"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Optional Experimental Utility Strip (Mobil/PC and/or cURL/M3U8) */}
        {showUtilityStrip && (
          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--line)]/60 bg-[var(--inset)]/40 px-2.5 py-1.5 sm:px-3.5">
            {showUaToggle && (
              <div className="flex items-stretch gap-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] p-0.5">
                {(
                  [
                    {id: 'mobile' as const, Icon: Smartphone, label: isTr ? 'Mobil' : 'Mobile'},
                    {id: 'desktop' as const, Icon: Monitor, label: isTr ? 'Masaüstü' : 'Desktop'},
                  ] as const
                ).map((m) => {
                  const active = uaMode === m.id;
                  const ModeIcon = m.Icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={active}
                      aria-label={m.label}
                      title={m.label}
                      onClick={() => {
                        if (uaMode === m.id) return;
                        setUaMode(m.id);
                        if (activeUrl) {
                          setLoadingPage(true);
                          setReloadNonce((n) => n + 1);
                        }
                      }}
                      className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-bold transition-all active:scale-95 ${
                        active
                          ? 'border-[var(--accent)]/60 bg-[var(--accent-soft)] text-[var(--ink)]'
                          : 'border-transparent bg-transparent text-[var(--muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      <ModeIcon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-[var(--accent)]' : ''}`} />
                      {active && <span className="whitespace-nowrap break-normal">{m.label}</span>}
                    </button>
                  );
                })}
              </div>
            )}

            {showCurlTool && (
              <button
                type="button"
                onClick={() => setCurlPanelOpen((v) => !v)}
                className={`flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors active:scale-95 ${
                  curlPanelOpen
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)]'
                    : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]'
                }`}
              >
                <Terminal className={`h-3.5 w-3.5 ${curlPanelOpen ? 'text-[var(--accent)]' : 'text-[var(--muted)]'}`} />
                <span className="whitespace-nowrap break-normal">cURL / M3U8</span>
              </button>
            )}
          </div>
        )}

        {/* [Roadmap 4] Quick Bookmarks Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-t border-[var(--line)]/50 bg-[var(--inset)]/35 px-2.5 py-1.5 sm:px-3.5">
          {activeUrl && (
            <button
              type="button"
              onClick={toggleCurrentBookmark}
              aria-label={isCurrentUrlBookmarked ? (isTr ? 'Yer iminden çıkar' : 'Remove bookmark') : (isTr ? 'Yer imlerine ekle' : 'Bookmark page')}
              title={isCurrentUrlBookmarked ? (isTr ? 'Yer iminden çıkar' : 'Remove bookmark') : (isTr ? 'Yer imlerine ekle' : 'Bookmark page')}
              className={`flex h-7 shrink-0 items-center gap-1 rounded-lg border px-2 text-[10.5px] font-bold transition-colors ${
                isCurrentUrlBookmarked
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--ink)]'
              }`}
            >
              <Star className={`h-3 w-3 shrink-0 ${isCurrentUrlBookmarked ? 'fill-current' : ''}`} />
              <span className="whitespace-nowrap break-normal">
                {isCurrentUrlBookmarked ? (isTr ? 'Kayıtlı' : 'Saved') : (isTr ? 'Kaydet' : 'Save')}
              </span>
            </button>
          )}
          {allBookmarks.map((bm) => {
            const activeBm = activeUrl && activeUrl.toLowerCase().startsWith(bm.url.toLowerCase());
            return (
              <button
                key={bm.url}
                type="button"
                onClick={() => navigateTo(bm.url)}
                className={`flex h-7 shrink-0 items-center gap-1 rounded-lg border px-2.5 text-[10.5px] font-semibold whitespace-nowrap transition-colors ${
                  activeBm
                    ? 'border-[var(--accent)]/60 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'border-[var(--line)] bg-[var(--surface)]/80 text-[var(--ink)] hover:border-[var(--accent)]/50'
                }`}
              >
                {bm.custom && <Star className="h-2.5 w-2.5 shrink-0 fill-current text-amber-700 dark:text-amber-400" />}
                <span className="break-normal">{bm.label}</span>
              </button>
            );
          })}
        </div>

        {/* Slim Modern Progress Track */}
        {loadingPage && activeUrl && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden bg-[var(--line)]/40">
            <div className="h-full w-2/5 animate-pulse rounded-full bg-gradient-to-r from-transparent via-[var(--accent)] to-transparent" />
          </div>
        )}
      </div>

      {/* [D-10] Compact Ad/Tracker Allowlist & Ephemeral Cookie Privacy Drawer */}
      {showPrivacyDrawer && shieldPanelOpen && (
        <div className="border-b border-[var(--line)] bg-[var(--surface)] p-3.5 shadow-xl">
          <div className="mx-auto max-w-2xl space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                <p className="text-xs font-extrabold text-[var(--ink)]">
                  {isTr ? 'Kalkan, İzin Listesi & Oturum Gizliliği' : 'Shield, Allowlist & Session Privacy'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShieldPanelOpen(false)}
                aria-label={isTr ? 'Kapat' : 'Close'}
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="text"
                value={allowlistDraft}
                onChange={(e) => setAllowlistDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && allowlistDraft.trim()) {
                    e.preventDefault();
                    const domain = allowlistDraft
                      .trim()
                      .toLowerCase()
                      .replace(/^https?:\/\//, '')
                      .split('/')[0];
                    if (domain) saveAllowlist([...allowlist, domain]);
                    setAllowlistDraft('');
                  }
                }}
                placeholder={isTr ? 'İzin verilen alan adı (örn. example.com)' : 'Allowed domain (e.g. example.com)'}
                className="min-h-[38px] min-w-[180px] flex-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
              />
              <button
                type="button"
                disabled={!allowlistDraft.trim()}
                onClick={() => {
                  const domain = allowlistDraft
                    .trim()
                    .toLowerCase()
                    .replace(/^https?:\/\//, '')
                    .split('/')[0];
                  if (domain) saveAllowlist([...allowlist, domain]);
                  setAllowlistDraft('');
                }}
                className="morph-accent-btn min-h-[38px] rounded-xl px-3 text-xs font-bold disabled:opacity-40"
              >
                {isTr ? 'Ekle' : 'Add'}
              </button>
            </div>

            {allowlist.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {allowlist.map((dom) => (
                  <button
                    key={dom}
                    type="button"
                    onClick={() => saveAllowlist(allowlist.filter((x) => x !== dom))}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2 py-1 text-[10.5px] font-semibold text-[var(--ink)] hover:border-rose-500/50"
                  >
                    <span>{dom}</span>
                    <X className="h-3 w-3 text-[var(--muted)]" />
                  </button>
                ))}
              </div>
            )}

            <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2 text-xs">
              <span className="font-semibold text-[var(--ink)]">
                {isTr ? 'Oturum Çerezlerini Kapatınca Temizle' : 'Clear Session Cookies on Close'}
              </span>
              <input
                type="checkbox"
                checked={ephemeralMode}
                onChange={toggleEphemeralMode}
                className="h-4 w-4 accent-[var(--accent)]"
              />
            </label>

            <p className="rounded-xl border border-[var(--line)]/70 bg-[var(--inset)]/70 px-3 py-2 text-[10.5px] leading-relaxed text-[var(--muted)]">
              {isTr
                ? 'Web/PWA tarayıcı koruması nedeniyle bu pencere yalnızca yakalanan medya akışlarını süzer ve uygulama alanındaki çerezleri temizler. Tam ağ isteği engelleme, izin listesi ve üçüncü taraf WebView çerez temizliği Android APK yerel tarayıcısında otomatik uygulanır.'
                : 'Due to browser sandbox rules in Web/PWA mode, this drawer filters captured stream URLs and clears app-origin cookies only. Full network tracker blocking, allowlist bypass, and WebView third-party cookie clearing run natively in the Android APK.'}
            </p>
          </div>
        </div>
      )}

      {/* Optional cURL / M3U8 / Direct Stream Import Drawer */}
      {curlPanelOpen && (
        <div className="border-b border-[var(--line)] bg-[var(--surface)] p-3.5 shadow-xl">
          <div className="mx-auto max-w-2xl space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-[var(--accent)]" />
                <p className="text-xs font-extrabold text-[var(--ink)]">
                  {isTr ? 'Akış veya cURL İçe Aktar' : 'Import Stream or cURL'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCurlPanelOpen(false)}
                aria-label={isTr ? 'Kapat' : 'Close'}
                className="flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="text-[11px] leading-relaxed text-[var(--muted)]">
              {isTr
                ? 'Kendi tarayıcında videoyu başlatıp F12 → Ağ (Network) sekmesinden .m3u8 veya .mp4 isteğini "Copy as cURL" ile kopyalayıp buraya yapıştır. Çerez ve Referer otomatik korunur.'
                : 'Play the video in your own browser, open DevTools (F12) → Network, right-click the .m3u8 or .mp4 request → Copy as cURL, and paste it here. Cookies and Referer are preserved.'}
            </p>
            <textarea
              rows={3}
              value={curlInput}
              onChange={(e) => {
                setCurlInput(e.target.value);
                if (curlError) setCurlError('');
              }}
              placeholder={
                isTr
                  ? 'cURL komutu veya .m3u8 / .mp4 bağlantısı yapıştır'
                  : 'Paste a cURL command or .m3u8 / .mp4 stream URL'
              }
              className="w-full rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3 font-mono text-xs text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
            />
            {curlError && <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">{curlError}</p>}
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleImportCurlOrStream}
                disabled={!curlInput.trim()}
                className="morph-accent-btn flex min-h-[44px] items-center gap-2 rounded-2xl px-4 text-xs font-extrabold disabled:opacity-45"
              >
                <Radar className="h-4 w-4" />
                <span className="break-normal">{isTr ? 'Akışı Yakala & Ekle' : 'Extract & Capture'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Browser Viewport */}
      <div className="relative flex-1 overflow-hidden bg-[var(--paper)]">
        {activeUrl ? (
          proxyUnavailable || proxyAuthBlocked ? (
            <div className="flex h-full items-center justify-center p-4">
              <div className="w-full max-w-md rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-2xl">
                <div className="flex items-start gap-3.5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-400">
                    <ShieldAlert className="h-6 w-6" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-[15px] font-extrabold tracking-tight text-[var(--ink)]">
                      {proxyAuthBlocked
                        ? isTr
                          ? 'Sunucu token koruması etkin'
                          : 'Server token protection is enabled'
                        : isTr
                          ? 'Canlı tarayıcı vekili bu PWA ortamında kapalı'
                          : 'Live browser proxy unavailable in static PWA'}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
                      {proxyAuthBlocked
                        ? isTr
                          ? 'Tarayıcı <iframe> bileşeni X-Morph-Token güvenlik başlığını ekleyemediği için canlı tarayıcı vekili (/api/idm-proxy) token korumalı sunucularda çalışmaz. Sayfayı yeni sekmede açıp .m3u8/.mp4 veya "Copy as cURL" yapıştırabilir ya da Android APK sürümünü kullanabilirsin.'
                          : 'The browser <iframe> cannot attach X-Morph-Token headers, so the live capture proxy (/api/idm-proxy) cannot load when server token protection is enabled. Open the site in a browser tab and paste the .m3u8/.mp4 URL or "Copy as cURL" below, or use the Android APK.'
                        : isTr
                          ? 'Statik web (PWA) barındırmasında sunucu tabanlı /api/idm-proxy rotası çalışmaz. Sayfayı kendi tarayıcında açıp F12 → Ağ sekmesinden .m3u8/.mp4 veya "Copy as cURL" kopyalayarak buraya yapıştırabilir ya da Android APK sürümünü kullanabilirsin.'
                          : 'Static web (PWA) hosting does not run the /api/idm-proxy backend route. Open the site in your browser, copy the .m3u8/.mp4 URL or "Copy as cURL", and paste it below — or use the Android APK.'}
                    </p>
                  </div>
                </div>
                <div className="mt-4 space-y-2.5">
                  <button
                    type="button"
                    onClick={() => setCurlPanelOpen(true)}
                    className="morph-accent-btn flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl text-xs font-extrabold shadow-md active:scale-[0.99]"
                  >
                    <Terminal className="h-4 w-4" />
                    <span className="break-normal">
                      {isTr ? 'Akış / cURL Yapıştır' : 'Paste Stream / cURL'}
                    </span>
                  </button>
                  <a
                    href={activeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                    <span>{isTr ? 'Yeni Sekmede Aç' : 'Open in Browser Tab'}</span>
                  </a>
                </div>
              </div>
            </div>
          ) : (
            <iframe
              ref={iframeRef}
              key={proxyIframeSrc}
              src={proxyIframeSrc}
              title={isTr ? 'Canlı Yakalama Tarayıcısı' : 'Live Capture Browser'}
              sandbox="allow-scripts allow-forms allow-presentation allow-popups-to-escape-sandbox"
              allow="autoplay; fullscreen; encrypted-media"
              onLoad={() => setLoadingPage(false)}
              className="h-full w-full border-0 bg-white"
            />
          )
        ) : (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-3xl border border-[var(--line)] bg-[var(--surface)] text-[var(--accent)] shadow-xl">
              <Radar className="h-7 w-7" />
            </div>
            <p className="mt-4 text-base font-extrabold tracking-tight text-[var(--ink)]">
              {isTr ? 'Akış Tarayıcısı Hazır' : 'Stream Browser Ready'}
            </p>
            <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-[var(--muted)]">
              {isTr
                ? 'Yukarıya bir adres yaz veya arama yap. Videoyu oynattığında medya akışları otomatik yakalanır.'
                : 'Enter a URL or search above. Media streams are captured automatically as soon as playback starts.'}
            </p>
          </div>
        )}

        {/* Modern Human-Verification Challenge Overlay (replaces stuck infinite verification spinners) */}
        {challengeWarning && !proxyUnavailable && !dismissChallengeOverlay && activeUrl && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[var(--paper)]/92 p-4 backdrop-blur-md">
            <div className="w-full max-w-md rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-2xl">
              <div className="flex items-start gap-3.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-400">
                  <ShieldAlert className="h-6 w-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-[15px] font-extrabold tracking-tight text-[var(--ink)]">
                    {isTr ? 'Site insan doğrulaması istedi' : 'Site requested human verification'}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
                    {isTr
                      ? 'Web önizleme tarayıcısında site doğrulamaları tamamlanamaz. Siteyi kendi tarayıcında açıp videoyu oynatarak akış veya cURL adresini buraya yapıştırabilirsin; Android uygulamasında doğrulama otomatik geçer.'
                      : 'Site bot checks cannot complete inside a web preview frame. Open the page in your own browser and paste the stream or cURL here; the Android app handles verification natively.'}
                  </p>
                </div>
              </div>

              <div className="mt-4 space-y-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setDismissChallengeOverlay(true);
                    setCurlPanelOpen(true);
                  }}
                  className="morph-accent-btn flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl text-xs font-extrabold shadow-md active:scale-[0.99]"
                >
                  <Terminal className="h-4 w-4" />
                  <span className="break-normal">
                    {isTr ? 'Akış / cURL Yapıştır' : 'Paste Stream / cURL'}
                  </span>
                </button>

                <div className="grid grid-cols-1 gap-2 min-[340px]:grid-cols-2">
                  <a
                    href={activeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3 text-center text-xs font-bold leading-tight break-normal text-[var(--ink)] transition-colors hover:border-[var(--accent)] active:scale-[0.98]"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                    <span>{isTr ? 'Tarayıcıda Aç' : 'Open Browser'}</span>
                  </a>
                  <button
                    type="button"
                    onClick={handleReload}
                    className="flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3 text-center text-xs font-bold leading-tight break-normal text-[var(--ink)] transition-colors hover:border-[var(--accent)] active:scale-[0.98]"
                  >
                    <RefreshCw className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
                    <span>{isTr ? 'Tekrar Dene' : 'Try Again'}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setDismissChallengeOverlay(true)}
                  className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-2xl border border-[var(--line)]/70 bg-transparent px-3 text-[11px] font-semibold text-[var(--muted)] transition-colors hover:border-[var(--line)] hover:text-[var(--ink)]"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span className="break-normal">
                    {isTr ? 'Sayfayı yine de göster' : 'Show page anyway'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modern Floating Stream Capture Dock (zero decorative status dots) */}
        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          className={`absolute bottom-4 right-4 z-20 flex min-h-[46px] items-center gap-2 rounded-2xl border px-3.5 text-xs font-extrabold shadow-2xl backdrop-blur-xl transition-all active:scale-95 ${
            displayStreams.length > 0
              ? 'morph-accent-btn border-white/20 shadow-[var(--accent)]/25'
              : 'border-[var(--line)] bg-[var(--surface)]/92 text-[var(--ink)] hover:border-[var(--accent)]'
          }`}
        >
          {displayStreams.length > 0 ? (
            <Download className="h-4 w-4 shrink-0" />
          ) : (
            <Radar className="h-4 w-4 shrink-0 text-[var(--accent)]" />
          )}
          <span className="font-mono-num whitespace-nowrap break-normal">
            {displayStreams.length > 0
              ? isTr
                ? `${displayStreams.length} Akış`
                : `${displayStreams.length} Streams`
              : isTr
                ? '0 Akış'
                : '0 Streams'}
          </span>
          <ChevronUp className="h-3.5 w-3.5 shrink-0 opacity-75" />
        </button>

        {/* Modern Slide-Up / Centered Captured Media Sheet */}
        {sheetOpen && (
          <div
            className="absolute inset-0 z-30 flex items-end justify-center bg-black/70 p-2.5 backdrop-blur-sm sm:items-center sm:p-4"
            onClick={() => setSheetOpen(false)}
          >
            <div
              className="flex max-h-[85vh] w-full max-w-xl flex-col rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--line)] sm:hidden" />

              {/* Single-Row Modern Sheet Header — Title + Crisp Aligned Icon Actions */}
              <div className="flex items-center justify-between gap-2 pb-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <h3 className="truncate text-[15px] font-extrabold tracking-tight text-[var(--ink)]">
                      {isTr ? 'Yakalanan Medya' : 'Captured Media'}
                    </h3>
                    <span className="font-mono-num shrink-0 text-xs font-bold text-[var(--accent-text)]">
                      · {displayStreams.length}
                    </span>
                  </div>
                  <p className="mt-0.5 whitespace-nowrap text-[11px] font-medium text-[var(--muted)]">
                    {displayStreams.length > 0
                      ? isTr
                        ? `${displayStreams.length} akış hazır`
                        : `${displayStreams.length} streams ready`
                      : isTr
                        ? 'Kalite seç veya indir'
                        : 'Pick quality or download'}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {displayStreams.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          onExportAll(displayStreams);
                          onClose();
                        }}
                        aria-label={isTr ? 'Tümünü Listeye Aktar' : 'Export All to List'}
                        title={isTr ? 'Tümünü Aktar' : 'Export All'}
                        className="flex h-[42px] w-[42px] items-center justify-center rounded-2xl border border-[var(--accent)]/45 bg-[var(--accent-soft)] text-[var(--accent-text)] transition-colors hover:border-[var(--accent)] active:scale-95"
                      >
                        <FolderDown className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          seenUrlsRef.current.clear();
                          setStreams([]);
                          setFilterKind('all');
                        }}
                        aria-label={isTr ? 'Listeyi Temizle' : 'Clear List'}
                        title={isTr ? 'Temizle' : 'Clear'}
                        className="flex h-[42px] w-[42px] items-center justify-center rounded-2xl border border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-400 transition-colors hover:border-rose-400/60 hover:bg-rose-500/20 active:scale-95"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setSheetOpen(false)}
                    aria-label={isTr ? 'Kapat' : 'Close'}
                    title={isTr ? 'Kapat' : 'Close'}
                    className="flex h-[42px] w-[42px] items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)] active:scale-95"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Single-Row Icon-First Expanding Filter Rail (only shown when multiple media types exist) */}
              {(() => {
                const distinctTypes = [hlsCount > 0, videoCount > 0, audioCount > 0].filter(Boolean).length;
                if (displayStreams.length === 0 || distinctTypes <= 1) return null;
                const filterTabs = [
                  {id: 'all' as const, Icon: Layers, label: isTr ? 'Tümü' : 'All', count: displayStreams.length},
                  ...(hlsCount > 0 ? [{id: 'hls' as const, Icon: Radio, label: 'HLS', count: hlsCount}] : []),
                  ...(videoCount > 0 ? [{id: 'video' as const, Icon: Film, label: 'Video', count: videoCount}] : []),
                  ...(audioCount > 0
                    ? [{id: 'audio' as const, Icon: Music, label: isTr ? 'Ses' : 'Audio', count: audioCount}]
                    : []),
                ];
                return (
                  <div className="mb-3 flex w-full items-stretch gap-1 rounded-2xl border border-[var(--line)] bg-[var(--inset)]/75 p-1">
                    {filterTabs.map((f) => {
                      const active = filterKind === f.id;
                      const TabIcon = f.Icon;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          aria-pressed={active}
                          aria-label={`${f.label} (${f.count})`}
                          title={`${f.label} (${f.count})`}
                          onClick={() => setFilterKind(f.id)}
                          className={`flex min-h-[42px] min-w-[46px] basis-0 items-center justify-center overflow-hidden rounded-xl border text-xs font-bold transition-[flex-grow,background-color,border-color,color] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-[flex-grow] active:scale-[0.98] ${
                            active
                              ? 'grow-[2.8] gap-1.5 border-[var(--accent)]/65 bg-[var(--accent-soft)] px-3 text-[var(--ink)] shadow-sm'
                              : 'grow-[0.9] gap-1 border-transparent bg-transparent px-1.5 text-[var(--muted)] hover:bg-[var(--surface)]/50 hover:text-[var(--ink)]'
                          }`}
                        >
                          <TabIcon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-[var(--accent)]' : ''}`} />
                          {active ? (
                            <span className="font-mono-num whitespace-nowrap break-normal">
                              {f.label} · {f.count}
                            </span>
                          ) : (
                            <span className="font-mono-num text-[11px]">{f.count}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })()}

              {/* Captured Streams List */}
              <div className="flex-1 space-y-2.5 overflow-y-auto pr-1">
                {filteredStreams.length === 0 ? (
                  <div className="space-y-3 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-5 text-center">
                    <p className="text-xs font-extrabold text-[var(--ink)]">
                      {isTr ? 'Henüz medya yakalanmadı' : 'No media captured yet'}
                    </p>
                    <p className="text-xs leading-relaxed text-[var(--muted)]">
                      {isTr
                        ? 'Sayfadaki videoyu oynat tuşuna bas. Doğrulama isteyen sitelerde akış veya cURL adresini doğrudan yapıştırabilirsin.'
                        : 'Press play on the video. For verification-protected sites, paste a stream URL or cURL command directly.'}
                    </p>
                    <div className="flex justify-center">
                      <button
                        type="button"
                        onClick={() => {
                          setSheetOpen(false);
                          setCurlPanelOpen(true);
                        }}
                        className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 text-xs font-bold text-[var(--ink)] hover:border-[var(--accent)]"
                      >
                        <Terminal className="h-3.5 w-3.5 text-[var(--accent)]" />
                        <span className="break-normal">
                          {isTr ? 'cURL / Akış Yapıştır' : 'Paste cURL / Stream'}
                        </span>
                      </button>
                    </div>
                  </div>
                ) : (
                  filteredStreams.map((item, idx) => {
                    const isHls = Boolean(item.isHls || item.ext === 'M3U8');
                    const isAudio = item.kind === 'audio';
                    const isFile = item.kind === 'file';
                    const standaloneAudio =
                      item.kind === 'video' && !isHls
                        ? item.pairedAudioUrl ||
                          streams.find((x) => x.kind === 'audio' && !x.isHls && x.sourceFrame === item.sourceFrame)
                            ?.url ||
                          streams.find((x) => x.kind === 'audio' && !x.isHls)?.url
                        : undefined;
                    const hasMediaWithAudio =
                      !isAudio &&
                      !isFile &&
                      item.kind !== 'image' &&
                      (isHls ||
                        Boolean(standaloneAudio || item.audioUrl || item.isMasterHls) ||
                        !/videoplayback.*mime=video|dash.*video|init-v|videoonly/i.test(item.url));
                    const durLabel =
                      item.durationSec && item.durationSec > 0
                        ? `${Math.floor(item.durationSec / 60)}:${String(item.durationSec % 60).padStart(2, '0')}`
                        : null;
                    const metaParts: string[] = [isHls ? 'HLS' : item.ext];
                    if (item.sizeBytes && item.sizeBytes > 0) metaParts.push(formatBytes(item.sizeBytes));
                    else if (probingUrls[item.url]) metaParts.push(isTr ? 'Ölçülüyor' : 'Probing');
                    else if (isHls) metaParts.push('MP4');
                    if (durLabel) metaParts.push(durLabel);
                    if (item.sourceFrame) metaParts.push(item.sourceFrame);

                    return (
                      <div
                        key={`${item.url}-${idx}`}
                        className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3.5"
                      >
                        <div className="flex items-center gap-3">
                          <div
                            title={
                              isAudio
                                ? isTr
                                  ? 'Yalnızca Ses'
                                  : 'Audio only'
                                : isFile
                                  ? isTr
                                    ? 'Dosya'
                                    : 'File'
                                  : hasMediaWithAudio
                                    ? isTr
                                      ? 'Medya + Ses Akışı'
                                      : 'Media + Audio Stream'
                                    : isTr
                                      ? 'Yalnızca Video'
                                      : 'Video only'
                            }
                            className={`flex h-10 shrink-0 items-center justify-center gap-1 rounded-xl border px-2.5 ${
                              isHls
                                ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                                : isAudio
                                  ? 'border-[var(--accent)]/45 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                                  : 'border-[var(--accent)]/35 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                            }`}
                          >
                            {isAudio ? (
                              <Volume2 className="h-4 w-4" />
                            ) : isFile ? (
                              <FileText className="h-4 w-4" />
                            ) : hasMediaWithAudio ? (
                              <>
                                <Film className="h-4 w-4" />
                                <Volume2 className="h-4 w-4" />
                              </>
                            ) : (
                              <Film className="h-4 w-4" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-bold text-[var(--ink)]">{item.label}</p>
                            <p className="font-mono-num mt-0.5 truncate text-[11px] font-medium text-[var(--muted)]">
                              {metaParts.join(' · ')}
                            </p>
                          </div>
                        </div>
                        <p className="mt-2 truncate font-mono text-[10px] text-[var(--muted)]/75">{item.url}</p>

                        {item.variants && item.variants.length > 0 && (
                          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-bold text-[var(--muted)]">
                              {isTr ? 'Kalite:' : 'Quality:'}
                            </span>
                            {item.variants.slice(0, 6).map((v, vi) => (
                              <button
                                key={`${v.url}-${vi}`}
                                type="button"
                                onClick={() => {
                                  onExportAll(displayStreams);
                                  onClose();
                                  onQuickDownload(item, v.url, true, v.audioUrl);
                                }}
                                className="font-mono-num flex min-h-[42px] items-center gap-1 rounded-xl border border-emerald-500/40 bg-emerald-500/12 px-2.5 text-[11px] font-bold break-normal text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
                              >
                                <Download className="h-3 w-3 shrink-0" />
                                <span>{v.label}</span>
                              </button>
                            ))}
                          </div>
                        )}

                        <div className="mt-3 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onExportAll(displayStreams);
                              onClose();
                              const enriched = standaloneAudio
                                ? {...item, pairedAudioUrl: standaloneAudio}
                                : item;
                              onQuickDownload(enriched);
                            }}
                            className="morph-accent-btn flex min-h-[42px] min-w-[150px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-center text-xs font-extrabold leading-tight break-normal"
                          >
                            <Download className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              {isAudio
                                ? isTr
                                  ? 'Sesi İndir'
                                  : 'Download Audio'
                                : isHls
                                  ? isTr
                                    ? 'Akışı İndir (HLS→MP4)'
                                    : 'Download Stream (HLS→MP4)'
                                  : hasMediaWithAudio
                                    ? isTr
                                      ? 'Akışı İndir'
                                      : 'Download Stream'
                                    : isTr
                                      ? 'Hızlı İndir'
                                      : 'Quick Download'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(item.url);
                              setCopiedUrl(item.url);
                              window.setTimeout(() => setCopiedUrl((c) => (c === item.url ? null : c)), 1500);
                            }}
                            className="flex min-h-[42px] min-w-[96px] items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs font-bold break-normal text-[var(--ink)] hover:border-[var(--accent)]"
                          >
                            {copiedUrl === item.url ? (
                              <Check className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                            ) : (
                              <Copy className="h-3.5 w-3.5 shrink-0" />
                            )}
                            <span>{copiedUrl === item.url ? (isTr ? 'Kopyalandı' : 'Copied') : isTr ? 'Kopyala' : 'Copy'}</span>
                          </button>
                        </div>

                        {/* [D-04] Collapsible Stream HTTP Inspector & Sanitized cURL Export */}
                        {showCurlTool && (
                        <div className="mt-2 border-t border-[var(--line)]/60 pt-2">
                          <button
                            type="button"
                            onClick={() => {
                              const nextOpen = expandedInspectorUrl === item.url ? null : item.url;
                              setExpandedInspectorUrl(nextOpen);
                              if (nextOpen && refererDrafts[item.url] === undefined) {
                                setRefererDrafts((prev) => ({...prev, [item.url]: item.referer || ''}));
                              }
                            }}
                            className="flex w-full items-center justify-between rounded-xl px-1.5 py-1 text-[11px] font-bold text-[var(--muted)] transition-colors hover:text-[var(--ink)]"
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <Terminal className="h-3 w-3 text-[var(--accent-text)]" />
                              <span>{isTr ? 'Başlıklar / cURL' : 'Headers / cURL'}</span>
                            </span>
                            {expandedInspectorUrl === item.url ? (
                              <ChevronUp className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                          </button>

                          {expandedInspectorUrl === item.url && (
                            <div className="mt-2 space-y-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2.5 text-[10.5px]">
                              <div className="grid grid-cols-[64px_1fr] gap-x-2 gap-y-1">
                                <span className="font-bold text-[var(--muted)]">MIME</span>
                                <span className="font-mono truncate text-[var(--ink)]">{item.mimeType || '—'}</span>
                                <span className="font-bold text-[var(--muted)]">Origin</span>
                                <span className="font-mono truncate text-[var(--ink)]">{item.origin || '—'}</span>
                                <span className="font-bold text-[var(--muted)]">Cookie</span>
                                <span className="font-mono truncate text-[var(--ink)]">
                                  {item.cookie ? '<REDACTED>' : '—'}
                                </span>
                              </div>

                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={refererDrafts[item.url] ?? item.referer ?? ''}
                                  onChange={(e) =>
                                    setRefererDrafts((prev) => ({...prev, [item.url]: e.target.value}))
                                  }
                                  placeholder="Referer URL..."
                                  className="min-h-[34px] min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2 font-mono text-[10.5px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextRef = (refererDrafts[item.url] ?? '').trim() || undefined;
                                    const updated = {...item, referer: nextRef};
                                    setStreams((prev) =>
                                      prev.map((s) => (s.url === item.url ? updated : s))
                                    );
                                    void probeOne({...updated, sizeBytes: undefined, variants: undefined});
                                  }}
                                  className="flex h-[34px] shrink-0 items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2 text-[10.5px] font-bold text-[var(--ink)] hover:border-[var(--accent)]"
                                >
                                  <RefreshCw className="h-3 w-3 text-[var(--accent-text)]" />
                                  <span>{isTr ? 'Dene' : 'Retry'}</span>
                                </button>
                              </div>

                              <button
                                type="button"
                                onClick={() => {
                                  const cmd = buildSanitizedCurl(item, refererDrafts[item.url]);
                                  void navigator.clipboard?.writeText(cmd);
                                  setCopiedCurlUrl(item.url);
                                  window.setTimeout(
                                    () => setCopiedCurlUrl((c) => (c === item.url ? null : c)),
                                    1600
                                  );
                                }}
                                className="flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--accent)]/45 bg-[var(--accent-soft)] px-2.5 text-[11px] font-bold text-[var(--accent-text)] hover:border-[var(--accent)]"
                              >
                                {copiedCurlUrl === item.url ? (
                                  <Check className="h-3.5 w-3.5" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                                <span>
                                  {copiedCurlUrl === item.url
                                    ? isTr
                                      ? 'Maskeli cURL Kopyalandı'
                                      : 'Sanitized cURL Copied'
                                    : isTr
                                      ? 'Maskeli cURL Kopyala'
                                      : 'Copy Sanitized cURL'}
                                </span>
                              </button>
                            </div>
                          )}
                        </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Sleek Bottom Status Bar (zero decorative dots, zero ellipsis truncation) */}
      {showStatusBar && (
        <div className="flex items-center justify-between gap-2 border-t border-[var(--line)]/80 bg-[var(--surface)]/95 px-3 py-2 text-[11px] backdrop-blur-xl">
          <div className="flex min-w-0 items-center gap-1.5">
            <Radar
              className={`h-3.5 w-3.5 shrink-0 ${
                streams.length > 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : challengeWarning
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-[var(--accent-text)]'
              }`}
            />
            <span
              className={`whitespace-nowrap break-normal font-semibold ${
                streams.length > 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : challengeWarning
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-[var(--muted)]'
              }`}
            >
              {compactStatusLabel}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2 text-[11px] font-bold text-[var(--muted)]">
            {showPrivacyDrawer && (
            <button
              type="button"
              onClick={() => setShieldPanelOpen((v) => !v)}
              aria-pressed={shieldPanelOpen}
              className={`font-mono-num inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10.5px] font-bold transition-colors ${
                shieldPanelOpen || ephemeralMode || blockedCount > 0
                  ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                  : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--ink)]'
              }`}
              title={isTr ? 'İzin listesi & oturum gizliliği' : 'Allowlist & session privacy'}
            >
              <ShieldCheck className="h-3 w-3 shrink-0" />
              <span>
                {isTr ? `${blockedCount} engellendi` : `${blockedCount} blocked`}
                {ephemeralMode ? (isTr ? ' · Geçici' : ' · Ephemeral') : ''}
              </span>
            </button>
            )}
            <div className="flex shrink-0 items-center gap-1">
              {uaMode === 'desktop' ? (
                <Monitor className="h-3.5 w-3.5" />
              ) : (
                <Smartphone className="h-3.5 w-3.5" />
              )}
              <span className="whitespace-nowrap break-normal">
                {uaMode === 'desktop' ? 'PC' : isTr ? 'Mobil' : 'Mobile'}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
