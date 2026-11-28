import React, {useCallback, useEffect, useState} from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  Copy,
  Cpu,
  Database,
  Download,
  Eraser,
  Eye,
  Film,
  Gauge,
  Globe,
  HardDrive,
  Layers,
  Lock,
  MousePointerClick,
  Palette,
  RefreshCw,
  RotateCcw,
  Scan,
  Server,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Terminal,
  Trash2,
  Type,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import {Lang} from '../data/i18n';
import {Prefs} from '../data/models';
import {clearFilmstripCache, getFilmstripCacheStats} from '../engine/filmstripEngine';
import {isNativeApp} from '../engine/nativeBridge';
import {deleteNleProjectIdb, listNleProjectsIdb} from '../engine/projectStorage';
import {ServerHealth, checkServerHealth} from '../engine/serverApi';

type ProjectItem = Awaited<ReturnType<typeof listNleProjectsIdb>>[number];

interface DevGodModePanelProps {
  prefs: Prefs;
  lang: Lang;
  appVersion: string;
  onShowToast?: (msg: string) => void;
}

type GodModeTabId = 'overview' | 'design' | 'network' | 'storage' | 'system';
type GodModeThemeId = 'obsidian' | 'cyber' | 'minimal' | 'holographic' | 'terminal' | 'crimson';
type GodModeBrandMode = 'god_mode' | 'administrator';

interface GodModeThemeDef {
  id: GodModeThemeId;
  name: string;
  bg: string;
  card: string;
  inset: string;
  border: string;
  accent: string;
  accentEnd: string;
  accentSoft: string;
  accentGlow: string;
  accentText: string;
  ink: string;
  muted: string;
  mono?: boolean;
}

const GOD_MODE_THEMES: ReadonlyArray<GodModeThemeDef> = [
  {
    id: 'obsidian',
    name: 'Obsidian Violet',
    bg: '#08080E',
    card: '#12121E',
    inset: '#0C0C15',
    border: 'rgba(139, 92, 246, 0.30)',
    accent: '#8B5CF6',
    accentEnd: '#38BDF8',
    accentSoft: 'rgba(139, 92, 246, 0.16)',
    accentGlow: 'rgba(139, 92, 246, 0.28)',
    accentText: '#C4B5FD',
    ink: '#F4F4F8',
    muted: '#9D9DB8',
  },
  {
    id: 'cyber',
    name: 'Cyber Command',
    bg: '#050912',
    card: '#0C1424',
    inset: '#080D1A',
    border: 'rgba(6, 182, 212, 0.32)',
    accent: '#06B6D4',
    accentEnd: '#A855F7',
    accentSoft: 'rgba(6, 182, 212, 0.16)',
    accentGlow: 'rgba(6, 182, 212, 0.28)',
    accentText: '#67E8F9',
    ink: '#ECFEFF',
    muted: '#94A3B8',
  },
  {
    id: 'minimal',
    name: 'Minimal Ops',
    bg: '#09090B',
    card: '#131316',
    inset: '#0D0D10',
    border: 'rgba(228, 228, 231, 0.22)',
    accent: '#E4E4E7',
    accentEnd: '#71717A',
    accentSoft: 'rgba(228, 228, 231, 0.13)',
    accentGlow: 'rgba(228, 228, 231, 0.18)',
    accentText: '#FAFAFA',
    ink: '#FAFAFA',
    muted: '#A1A1AA',
  },
  {
    id: 'holographic',
    name: 'Holographic',
    bg: '#070614',
    card: '#13112A',
    inset: '#0B091B',
    border: 'rgba(99, 102, 241, 0.36)',
    accent: '#22D3EE',
    accentEnd: '#818CF8',
    accentSoft: 'rgba(34, 211, 238, 0.15)',
    accentGlow: 'rgba(99, 102, 241, 0.30)',
    accentText: '#67E8F9',
    ink: '#EEF2FF',
    muted: '#A5B4FC',
  },
  {
    id: 'terminal',
    name: 'Terminal',
    bg: '#040705',
    card: '#0A110C',
    inset: '#060B07',
    border: 'rgba(34, 197, 94, 0.34)',
    accent: '#22C55E',
    accentEnd: '#10B981',
    accentSoft: 'rgba(34, 197, 94, 0.15)',
    accentGlow: 'rgba(34, 197, 94, 0.25)',
    accentText: '#86EFAC',
    ink: '#DCFCE7',
    muted: '#86EFAC',
    mono: true,
  },
  {
    id: 'crimson',
    name: 'Crimson Forge',
    bg: '#0C0508',
    card: '#180B10',
    inset: '#11070B',
    border: 'rgba(244, 63, 94, 0.34)',
    accent: '#F43F5E',
    accentEnd: '#FB923C',
    accentSoft: 'rgba(244, 63, 94, 0.16)',
    accentGlow: 'rgba(244, 63, 94, 0.28)',
    accentText: '#FDA4AF',
    ink: '#FFF1F2',
    muted: '#FCA5A5',
  },
];

const DESIGN_KEY = 'morph_godmode_design_v1';
const BRAND_KEY = 'morph_godmode_brand_v1';
const PROTECTED_LS_PREFIXES = ['morph_studio_prefs_v1', 'morph_library_', DESIGN_KEY, BRAND_KEY];

interface RuntimeTelemetry {
  fps: number;
  fpsHistory: number[];
  domNodes: number;
  heapUsedMb: number | null;
  heapLimitMb: number | null;
  viewport: string;
  dpr: number;
  online: boolean;
  netType: string;
  storageUsedMb: number | null;
  storageQuotaMb: number | null;
  filmstripCached: number;
  filmstripPending: number;
  filmstripRunners: number;
}

interface StorageKeyInfo {
  key: string;
  bytes: number;
  protected: boolean;
}

interface RuntimeLogEntry {
  ts: string;
  kind: 'error' | 'rejection';
  message: string;
}

function formatMb(bytes: number | undefined | null): number | null {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return null;
  return Number((bytes / (1024 * 1024)).toFixed(1));
}

const RadialGauge: React.FC<{
  pct: number;
  label: string;
  value: string;
  accent: string;
  accentEnd: string;
  muted: string;
}> = ({pct, label, value, accent, accentEnd, muted}) => {
  const r = 24;
  const circ = 2 * Math.PI * r;
  const clamped = Math.min(100, Math.max(0, pct));
  const offset = circ - (clamped / 100) * circ;
  const gradId = React.useId();

  return (
    <div className="flex items-center gap-2.5">
      <svg width="60" height="60" viewBox="0 0 60 60" className="shrink-0">
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={accent} />
            <stop offset="100%" stopColor={accentEnd} />
          </linearGradient>
        </defs>
        <circle cx="30" cy="30" r={r} fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth="5.5" />
        <circle
          cx="30"
          cy="30"
          r={r}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth="5.5"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          transform="rotate(-90 30 30)"
          style={{transition: 'stroke-dashoffset 280ms ease'}}
        />
        <text
          x="30"
          y="33"
          textAnchor="middle"
          fill="currentColor"
          fontSize="12"
          fontWeight="700"
        >
          {value}
        </text>
      </svg>
      <div className="min-w-0">
        <div className="truncate text-[11px] font-semibold" style={{color: muted}}>
          {label}
        </div>
        <div className="text-xs font-bold">{clamped}%</div>
      </div>
    </div>
  );
};

const FpsSparkline: React.FC<{values: number[]; accent: string; accentSoft: string}> = ({
  values,
  accent,
  accentSoft,
}) => {
  const w = 140;
  const h = 34;
  const pts = values.length >= 2 ? values : [60, 60];
  const step = w / Math.max(1, pts.length - 1);
  const coords = pts.map((v, i) => {
    const x = i * step;
    const y = h - 4 - (Math.min(65, Math.max(0, v)) / 65) * (h - 8);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const line = `M ${coords.join(' L ')}`;
  const area = `${line} L ${w},${h} L 0,${h} Z`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-8 w-full overflow-visible">
      <path d={area} fill={accentSoft} />
      <path d={line} fill="none" stroke={accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};

export const DevGodModePanel: React.FC<DevGodModePanelProps> = ({
  prefs,
  lang,
  appVersion,
  onShowToast,
}) => {
  const tr = useCallback((tTr: string, tEn: string) => (lang === 'tr' ? tTr : tEn), [lang]);
  const [activeTab, setActiveTab] = useState<GodModeTabId>('overview');

  const [themeId, setThemeId] = useState<GodModeThemeId>(() => {
    try {
      const raw = window.localStorage.getItem(DESIGN_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {activeTheme?: GodModeThemeId};
        if (parsed.activeTheme && GOD_MODE_THEMES.some((t) => t.id === parsed.activeTheme)) {
          return parsed.activeTheme;
        }
      }
    } catch {
      // Ignore parse errors
    }
    return 'obsidian';
  });

  const [brandMode, setBrandMode] = useState<GodModeBrandMode>(() => {
    try {
      const val = window.localStorage.getItem(BRAND_KEY);
      if (val === 'administrator' || val === 'god_mode') return val;
    } catch {
      // Ignore storage errors
    }
    return 'god_mode';
  });

  const activeTheme = GOD_MODE_THEMES.find((t) => t.id === themeId) ?? GOD_MODE_THEMES[0];

  const [telemetry, setTelemetry] = useState<RuntimeTelemetry>(() => {
    const fs = getFilmstripCacheStats();
    const conn = (navigator as Navigator & {connection?: {effectiveType?: string}}).connection;
    return {
      fps: 60,
      fpsHistory: [60, 60, 60],
      domNodes: typeof document !== 'undefined' ? document.querySelectorAll('*').length : 0,
      heapUsedMb: null,
      heapLimitMb: null,
      viewport: typeof window !== 'undefined' ? `${window.innerWidth}×${window.innerHeight}` : '—',
      dpr: typeof window !== 'undefined' ? Number((window.devicePixelRatio || 1).toFixed(2)) : 1,
      online: typeof navigator !== 'undefined' ? navigator.onLine : true,
      netType: conn?.effectiveType ? conn.effectiveType.toUpperCase() : '—',
      storageUsedMb: null,
      storageQuotaMb: null,
      filmstripCached: fs.cachedFrames,
      filmstripPending: fs.pendingJobs,
      filmstripRunners: fs.activeRunners,
    };
  });

  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [lsKeys, setLsKeys] = useState<StorageKeyInfo[]>([]);
  const [cacheNames, setCacheNames] = useState<string[]>([]);
  const [swCount, setSwCount] = useState<number>(0);
  const [runtimeLogs, setRuntimeLogs] = useState<RuntimeLogEntry[]>([]);

  const [wireframe, setWireframe] = useState<boolean>(
    () => typeof document !== 'undefined' && document.documentElement.dataset.devWireframe === 'on'
  );
  const [hitboxes, setHitboxes] = useState<boolean>(
    () => typeof document !== 'undefined' && document.documentElement.dataset.devHitboxes === 'on'
  );
  const [instantAnim, setInstantAnim] = useState<boolean>(
    () => typeof document !== 'undefined' && document.documentElement.dataset.devAnim === 'instant'
  );
  const [monoFont, setMonoFont] = useState<boolean>(
    () => typeof document !== 'undefined' && document.documentElement.dataset.devFont === 'mono'
  );
  const [radiusPx, setRadiusPx] = useState<number>(() => {
    if (typeof document === 'undefined') return 24;
    return document.documentElement.dataset.devRadius === 'on'
      ? Number.parseInt(document.documentElement.style.getPropertyValue('--dev-radius-3xl') || '24', 10) || 24
      : 24;
  });
  const [blurPx, setBlurPx] = useState<number>(() => {
    if (typeof document === 'undefined') return 12;
    return document.documentElement.dataset.devBlur === 'on'
      ? Number.parseInt(document.documentElement.style.getPropertyValue('--dev-glass-blur') || '12', 10) || 12
      : 12;
  });

  const [overflowList, setOverflowList] = useState<string[] | null>(null);
  const [serverProbe, setServerProbe] = useState<{
    loading: boolean;
    latencyMs: number | null;
    health: ServerHealth | null;
    error: string | null;
  }>({loading: false, latencyMs: null, health: null, error: null});
  const [copiedPrefs, setCopiedPrefs] = useState(false);

  const selectTheme = (nextId: GodModeThemeId) => {
    setThemeId(nextId);
    try {
      window.localStorage.setItem(
        DESIGN_KEY,
        JSON.stringify({activeTheme: nextId, previousTheme: themeId, savedAt: new Date().toISOString()})
      );
    } catch {
      // Ignore storage errors
    }
  };

  const toggleBrandMode = () => {
    const next: GodModeBrandMode = brandMode === 'god_mode' ? 'administrator' : 'god_mode';
    setBrandMode(next);
    try {
      window.localStorage.setItem(BRAND_KEY, next);
    } catch {
      // Ignore storage errors
    }
  };

  const scanLocalStorage = useCallback(() => {
    const list: StorageKeyInfo[] = [];
    try {
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const key = window.localStorage.key(i);
        if (!key) continue;
        const val = window.localStorage.getItem(key) || '';
        list.push({
          key,
          bytes: (key.length + val.length) * 2,
          protected: PROTECTED_LS_PREFIXES.some((p) => key.startsWith(p)),
        });
      }
      list.sort((a, b) => b.bytes - a.bytes);
    } catch {
      // Ignore storage errors
    }
    setLsKeys(list);
  }, []);

  const refreshAsyncStats = useCallback(async () => {
    let storageUsedMb: number | null = null;
    let storageQuotaMb: number | null = null;
    try {
      if (navigator.storage?.estimate) {
        const est = await navigator.storage.estimate();
        storageUsedMb = formatMb(est.usage);
        storageQuotaMb = formatMb(est.quota);
      }
    } catch {
      // Ignore storage estimate unavailability
    }
    try {
      setProjects(await listNleProjectsIdb());
    } catch {
      setProjects([]);
    }
    try {
      if ('caches' in window) setCacheNames(await caches.keys());
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        setSwCount(regs.length);
      }
    } catch {
      // Ignore SW/Cache errors
    }
    scanLocalStorage();
    const fs = getFilmstripCacheStats();
    setTelemetry((prev) => ({
      ...prev,
      storageUsedMb,
      storageQuotaMb,
      filmstripCached: fs.cachedFrames,
      filmstripPending: fs.pendingJobs,
      filmstripRunners: fs.activeRunners,
    }));
  }, [scanLocalStorage]);

  useEffect(() => {
    void refreshAsyncStats();
  }, [refreshAsyncStats]);

  useEffect(() => {
    const pushLog = (kind: 'error' | 'rejection', message: string) => {
      const ts = new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit', second: '2-digit'});
      setRuntimeLogs((prev) => [{ts, kind, message: message.slice(0, 220)}, ...prev.slice(0, 24)]);
    };
    const onErr = (e: ErrorEvent) => pushLog('error', e.message || 'Script error');
    const onRej = (e: PromiseRejectionEvent) =>
      pushLog('rejection', e.reason instanceof Error ? e.reason.message : String(e.reason || 'Rejected'));
    window.addEventListener('error', onErr);
    window.addEventListener('unhandledrejection', onRej);
    return () => {
      window.removeEventListener('error', onErr);
      window.removeEventListener('unhandledrejection', onRej);
    };
  }, []);

  useEffect(() => {
    let rafId = 0;
    let frames = 0;
    let windowStart = performance.now();

    const tick = (now: number) => {
      if (!document.hidden) {
        frames += 1;
        const elapsed = now - windowStart;
        if (elapsed >= 750) {
          const fps = Math.max(1, Math.min(240, Math.round((frames * 1000) / elapsed)));
          frames = 0;
          windowStart = now;

          const perfMem = (
            performance as Performance & {
              memory?: {usedJSHeapSize: number; jsHeapSizeLimit: number};
            }
          ).memory;
          const fs = getFilmstripCacheStats();
          const conn = (navigator as Navigator & {connection?: {effectiveType?: string}}).connection;

          setTelemetry((prev) => ({
            ...prev,
            fps,
            fpsHistory: [...prev.fpsHistory.slice(-17), fps],
            domNodes: document.querySelectorAll('*').length,
            heapUsedMb: perfMem ? formatMb(perfMem.usedJSHeapSize) : null,
            heapLimitMb: perfMem ? formatMb(perfMem.jsHeapSizeLimit) : null,
            viewport: `${window.innerWidth}×${window.innerHeight}`,
            dpr: Number((window.devicePixelRatio || 1).toFixed(2)),
            online: navigator.onLine,
            netType: conn?.effectiveType ? conn.effectiveType.toUpperCase() : '—',
            filmstripCached: fs.cachedFrames,
            filmstripPending: fs.pendingJobs,
            filmstripRunners: fs.activeRunners,
          }));
        }
      } else {
        frames = 0;
        windowStart = now;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const toggleWireframe = () => {
    const next = !wireframe;
    setWireframe(next);
    document.documentElement.dataset.devWireframe = next ? 'on' : 'off';
  };

  const toggleHitboxes = () => {
    const next = !hitboxes;
    setHitboxes(next);
    document.documentElement.dataset.devHitboxes = next ? 'on' : 'off';
  };

  const toggleInstantAnim = () => {
    const next = !instantAnim;
    setInstantAnim(next);
    if (next) document.documentElement.dataset.devAnim = 'instant';
    else delete document.documentElement.dataset.devAnim;
  };

  const toggleMonoFont = () => {
    const next = !monoFont;
    setMonoFont(next);
    if (next) document.documentElement.dataset.devFont = 'mono';
    else delete document.documentElement.dataset.devFont;
  };

  const handleRadiusChange = (val: number) => {
    setRadiusPx(val);
    const root = document.documentElement;
    root.dataset.devRadius = 'on';
    root.style.setProperty('--dev-radius-3xl', `${val}px`);
    root.style.setProperty('--dev-radius-2xl', `${Math.max(4, Math.round(val * 0.66))}px`);
    root.style.setProperty('--dev-radius-xl', `${Math.max(4, Math.round(val * 0.5))}px`);
  };

  const handleBlurChange = (val: number) => {
    setBlurPx(val);
    const root = document.documentElement;
    root.dataset.devBlur = 'on';
    root.style.setProperty('--dev-glass-blur', `${val}px`);
  };

  const resetVisualFlags = () => {
    setWireframe(false);
    setHitboxes(false);
    setInstantAnim(false);
    setMonoFont(false);
    setRadiusPx(24);
    setBlurPx(12);
    setOverflowList(null);
    const root = document.documentElement;
    delete root.dataset.devWireframe;
    delete root.dataset.devHitboxes;
    delete root.dataset.devAnim;
    delete root.dataset.devFont;
    delete root.dataset.devRadius;
    delete root.dataset.devBlur;
    root.style.removeProperty('--dev-radius-3xl');
    root.style.removeProperty('--dev-radius-2xl');
    root.style.removeProperty('--dev-radius-xl');
    root.style.removeProperty('--dev-glass-blur');
    onShowToast?.(tr('Görsel ayarlar sıfırlandı.', 'Visual overrides reset.'));
  };

  const scanHorizontalOverflow = () => {
    const vw = window.innerWidth;
    const hits: string[] = [];
    const els = document.querySelectorAll('body *');
    for (let i = 0; i < els.length; i += 1) {
      const el = els[i] as HTMLElement;
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0 && rect.right > vw + 1.5) {
        const tag = el.tagName.toLowerCase();
        const cls = typeof el.className === 'string' ? el.className.split(/\s+/).slice(0, 2).join('.') : '';
        hits.push(`${tag}${cls ? `.${cls}` : ''} (+${Math.round(rect.right - vw)}px)`);
        if (hits.length >= 12) break;
      }
    }
    setOverflowList(hits);
  };

  const runServerProbe = async () => {
    setServerProbe({loading: true, latencyMs: null, health: null, error: null});
    const t0 = performance.now();
    try {
      const health = await checkServerHealth(prefs.serverUrl, prefs.serverToken);
      const latencyMs = Math.max(1, Math.round(performance.now() - t0));
      setServerProbe({loading: false, latencyMs, health, error: null});
    } catch (err) {
      setServerProbe({
        loading: false,
        latencyMs: Math.max(1, Math.round(performance.now() - t0)),
        health: null,
        error: err instanceof Error ? err.message : tr('Sunucuya ulaşılamadı.', 'Server unreachable.'),
      });
    }
  };

  const handleClearFilmstrip = () => {
    clearFilmstripCache();
    void refreshAsyncStats();
    onShowToast?.(tr('Filmstrip önbelleği temizlendi.', 'Filmstrip cache cleared.'));
  };

  const handleClearTempStorage = () => {
    let removed = 0;
    try {
      for (const item of lsKeys) {
        if (item.protected) continue;
        window.localStorage.removeItem(item.key);
        removed += 1;
      }
    } catch {
      // Ignore storage errors
    }
    void refreshAsyncStats();
    onShowToast?.(tr(`${removed} geçici anahtar silindi.`, `Cleared ${removed} temp keys.`));
  };

  const handleDeleteProject = async (id: string) => {
    try {
      await deleteNleProjectIdb(id);
      await refreshAsyncStats();
      onShowToast?.(tr('Proje silindi.', 'Project deleted.'));
    } catch {
      onShowToast?.(tr('Silinemedi.', 'Delete failed.'));
    }
  };

  const handleCopyPrefs = async () => {
    try {
      const safePrefs = {
        ...prefs,
        serverToken: prefs.serverToken ? '***' : '',
        cobaltApiKey: prefs.cobaltApiKey ? '***' : '',
      };
      await navigator.clipboard.writeText(JSON.stringify(safePrefs, null, 2));
      setCopiedPrefs(true);
      window.setTimeout(() => setCopiedPrefs(false), 1800);
      onShowToast?.(tr('JSON kopyalandı.', 'JSON copied.'));
    } catch {
      onShowToast?.(tr('Kopyalanamadı.', 'Copy failed.'));
    }
  };

  const handleDownloadPrefsJson = () => {
    const safePrefs = {
      ...prefs,
      serverToken: prefs.serverToken ? '***' : '',
      cobaltApiKey: prefs.cobaltApiKey ? '***' : '',
    };
    const blob = new Blob([JSON.stringify(safePrefs, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `morph-prefs-v${appVersion}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const fpsPct = Math.min(100, Math.max(8, Math.round((telemetry.fps / 60) * 100)));
  const heapPct =
    telemetry.heapUsedMb !== null && telemetry.heapLimitMb
      ? Math.min(100, Math.max(4, Math.round((telemetry.heapUsedMb / telemetry.heapLimitMb) * 100)))
      : 18;
  const storagePct =
    telemetry.storageUsedMb !== null && telemetry.storageQuotaMb
      ? Math.min(100, Math.max(2, Math.round((telemetry.storageUsedMb / telemetry.storageQuotaMb) * 100)))
      : 0;

  const tabs: Array<{id: GodModeTabId; label: string; Icon: React.FC<{className?: string}>}> = [
    {id: 'overview', label: tr('Genel', 'Core'), Icon: Gauge},
    {id: 'design', label: tr('Tema', 'Theme'), Icon: Palette},
    {id: 'network', label: tr('Ağ', 'Net'), Icon: Globe},
    {id: 'storage', label: tr('Disk', 'Disk'), Icon: HardDrive},
    {id: 'system', label: tr('Sistem', 'Sys'), Icon: Terminal},
  ];

  const cardStyle: React.CSSProperties = {
    backgroundColor: activeTheme.card,
    border: `1px solid ${activeTheme.border}`,
  };
  const insetStyle: React.CSSProperties = {
    backgroundColor: activeTheme.inset,
    border: `1px solid ${activeTheme.border}`,
  };
  const gradBar = `linear-gradient(90deg, ${activeTheme.accent}, ${activeTheme.accentEnd})`;

  return (
    <div
      className={`mt-4 space-y-3 rounded-3xl p-2.5 sm:p-4 ${activeTheme.mono ? 'font-mono' : ''}`}
      style={{
        backgroundColor: activeTheme.bg,
        border: `1px solid ${activeTheme.border}`,
        boxShadow: `0 18px 48px -22px ${activeTheme.accentGlow}`,
        color: activeTheme.ink,
      }}
    >
      {/* Top Bar + Segmented Icon Tabs */}
      <section className="rounded-2xl p-3 sm:p-4" style={cardStyle}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
              style={{
                background: `linear-gradient(135deg, ${activeTheme.accentSoft}, transparent)`,
                border: `1px solid ${activeTheme.accent}`,
                color: activeTheme.accent,
              }}
            >
              <Cpu className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="truncate text-sm font-extrabold tracking-wide">
                  {brandMode === 'god_mode' ? 'GOD MODE' : 'ADMIN'}
                </h2>
                <button
                  type="button"
                  onClick={toggleBrandMode}
                  aria-label="Toggle title"
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md transition"
                  style={{backgroundColor: activeTheme.accentSoft, color: activeTheme.accentText}}
                >
                  <Sparkles className="h-3 w-3" />
                </button>
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-[11px]" style={{color: activeTheme.muted}}>
                <span>v{appVersion}</span>
                <span>·</span>
                <span className="flex items-center gap-1">
                  {telemetry.online ? (
                    <Wifi className="h-3 w-3" style={{color: activeTheme.accent}} />
                  ) : (
                    <WifiOff className="h-3 w-3 text-rose-400" />
                  )}
                  {isNativeApp() ? 'Android' : 'PWA'}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void refreshAsyncStats()}
            aria-label={tr('Yenile', 'Refresh')}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition"
            style={insetStyle}
          >
            <RefreshCw className="h-4 w-4" style={{color: activeTheme.accent}} />
          </button>
        </div>

        {/* 5-Column Icon-First Tab Switcher */}
        <div
          className="mt-3 grid grid-cols-5 gap-1 rounded-xl p-1"
          style={insetStyle}
          role="tablist"
        >
          {tabs.map(({id, label, Icon}) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(id)}
                className="relative flex flex-col items-center justify-center gap-1 rounded-lg py-2 text-[10px] font-bold transition"
                style={{
                  backgroundColor: active ? activeTheme.accentSoft : 'transparent',
                  color: active ? activeTheme.accentText : activeTheme.muted,
                  border: `1px solid ${active ? activeTheme.accent : 'transparent'}`,
                }}
              >
                <Icon className="h-4 w-4" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* TAB 1: BENTO OVERVIEW (Gauges + Sparkline + Icon Quick Controls) */}
      {activeTab === 'overview' && (
        <div className="space-y-3">
          <section className="rounded-2xl p-3.5 sm:p-4" style={cardStyle}>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl p-3" style={insetStyle}>
                <RadialGauge
                  pct={fpsPct}
                  label="FPS"
                  value={String(telemetry.fps)}
                  accent={activeTheme.accent}
                  accentEnd={activeTheme.accentEnd}
                  muted={activeTheme.muted}
                />
                <div className="mt-2">
                  <FpsSparkline
                    values={telemetry.fpsHistory}
                    accent={activeTheme.accent}
                    accentSoft={activeTheme.accentSoft}
                  />
                </div>
              </div>

              <div className="rounded-xl p-3" style={insetStyle}>
                <RadialGauge
                  pct={heapPct}
                  label="JS Heap"
                  value={telemetry.heapUsedMb !== null ? `${Math.round(telemetry.heapUsedMb)}` : '—'}
                  accent={activeTheme.accentEnd}
                  accentEnd={activeTheme.accent}
                  muted={activeTheme.muted}
                />
                <div className="mt-3 grid grid-cols-2 gap-1.5 text-[10px]" style={{color: activeTheme.muted}}>
                  <div className="flex items-center gap-1 truncate">
                    <Smartphone className="h-3 w-3 shrink-0" style={{color: activeTheme.accent}} />
                    <span className="truncate">{telemetry.viewport}</span>
                  </div>
                  <div className="flex items-center gap-1 truncate">
                    <Layers className="h-3 w-3 shrink-0" style={{color: activeTheme.accent}} />
                    <span>{telemetry.domNodes}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Filmstrip & Projects Strip */}
            <div className="mt-2.5 grid grid-cols-3 gap-2">
              <div className="flex items-center gap-2 rounded-xl p-2.5" style={insetStyle}>
                <Film className="h-4 w-4 shrink-0" style={{color: activeTheme.accent}} />
                <div className="min-w-0">
                  <div className="text-xs font-bold">{telemetry.filmstripCached}</div>
                  <div className="truncate text-[10px]" style={{color: activeTheme.muted}}>
                    {tr('Kare', 'Frames')}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 rounded-xl p-2.5" style={insetStyle}>
                <Database className="h-4 w-4 shrink-0" style={{color: activeTheme.accent}} />
                <div className="min-w-0">
                  <div className="text-xs font-bold">{projects.length}</div>
                  <div className="truncate text-[10px]" style={{color: activeTheme.muted}}>
                    {tr('Proje', 'Proj')}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 rounded-xl p-2.5" style={insetStyle}>
                <Activity className="h-4 w-4 shrink-0" style={{color: activeTheme.accent}} />
                <div className="min-w-0">
                  <div className="text-xs font-bold">{telemetry.dpr}x</div>
                  <div className="truncate text-[10px]" style={{color: activeTheme.muted}}>
                    DPR
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Icon-First Quick Toggles */}
          <section className="rounded-2xl p-3.5" style={cardStyle}>
            <div className="grid grid-cols-4 gap-2">
              {[
                {active: wireframe, onClick: toggleWireframe, Icon: Eye, label: tr('Çizgi', 'Wire')},
                {active: hitboxes, onClick: toggleHitboxes, Icon: MousePointerClick, label: tr('Dokun', 'Hit')},
                {active: monoFont, onClick: toggleMonoFont, Icon: Type, label: 'Mono'},
                {active: instantAnim, onClick: toggleInstantAnim, Icon: Zap, label: tr('Hız', 'Fast')},
              ].map((btn) => (
                <button
                  key={btn.label}
                  type="button"
                  onClick={btn.onClick}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-xl py-2.5 text-[11px] font-semibold transition"
                  style={{
                    backgroundColor: btn.active ? activeTheme.accentSoft : activeTheme.inset,
                    border: `1px solid ${btn.active ? activeTheme.accent : activeTheme.border}`,
                    color: btn.active ? activeTheme.accentText : activeTheme.muted,
                    boxShadow: btn.active ? `0 0 14px ${activeTheme.accentGlow}` : 'none',
                  }}
                >
                  <btn.Icon className="h-4 w-4" />
                  <span>{btn.label}</span>
                </button>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: VISUAL THEMES (Mini UI Preview Cards + Sliders) */}
      {activeTab === 'design' && (
        <div className="space-y-3">
          <section className="rounded-2xl p-3.5 sm:p-4" style={cardStyle}>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {GOD_MODE_THEMES.map((item) => {
                const selected = item.id === themeId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectTheme(item.id)}
                    className="rounded-xl p-2.5 text-left transition"
                    style={{
                      backgroundColor: item.bg,
                      border: `1.5px solid ${selected ? item.accent : item.border}`,
                      boxShadow: selected ? `0 0 18px ${item.accentGlow}` : 'none',
                    }}
                  >
                    {/* Mini UI Preview */}
                    <div
                      className="rounded-lg p-2"
                      style={{backgroundColor: item.card, border: `1px solid ${item.border}`}}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className="h-2 w-8 rounded-full"
                          style={{background: `linear-gradient(90deg, ${item.accent}, ${item.accentEnd})`}}
                        />
                        <div className="flex gap-1">
                          <span className="h-2 w-2 rounded-full" style={{backgroundColor: item.accent}} />
                          <span className="h-2 w-2 rounded-full" style={{backgroundColor: item.accentEnd}} />
                        </div>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-1">
                        <span className="h-3 rounded" style={{backgroundColor: item.inset}} />
                        <span className="h-3 rounded" style={{backgroundColor: item.accentSoft}} />
                      </div>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-1">
                      <span className="truncate text-[11px] font-bold" style={{color: item.ink}}>
                        {item.name}
                      </span>
                      {selected && <Check className="h-3.5 w-3.5 shrink-0" style={{color: item.accent}} />}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="rounded-2xl p-3.5 sm:p-4" style={cardStyle}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4" style={{color: activeTheme.accent}} />
                <span className="text-xs font-bold">{tr('Arayüz Ölçüleri', 'UI Geometry')}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={scanHorizontalOverflow}
                  className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold"
                  style={{backgroundColor: activeTheme.accentSoft, color: activeTheme.accentText}}
                >
                  <Scan className="h-3 w-3" />
                  {tr('Taşma', 'Overflow')}
                </button>
                <button
                  type="button"
                  onClick={resetVisualFlags}
                  aria-label={tr('Sıfırla', 'Reset')}
                  className="flex h-7 w-7 items-center justify-center rounded-lg"
                  style={insetStyle}
                >
                  <RotateCcw className="h-3.5 w-3.5" style={{color: activeTheme.accent}} />
                </button>
              </div>
            </div>

            <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
              <label className="block rounded-xl p-3" style={insetStyle}>
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>{tr('Köşe', 'Radius')}</span>
                  <span style={{color: activeTheme.accentText}}>{radiusPx}px</span>
                </div>
                <input
                  type="range"
                  min={4}
                  max={32}
                  value={radiusPx}
                  onChange={(e) => handleRadiusChange(Number(e.target.value))}
                  className="mt-2 w-full"
                  style={{accentColor: activeTheme.accent}}
                />
              </label>

              <label className="block rounded-xl p-3" style={insetStyle}>
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>{tr('Bulanıklık', 'Blur')}</span>
                  <span style={{color: activeTheme.accentText}}>{blurPx}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={28}
                  value={blurPx}
                  onChange={(e) => handleBlurChange(Number(e.target.value))}
                  className="mt-2 w-full"
                  style={{accentColor: activeTheme.accent}}
                />
              </label>
            </div>

            {overflowList !== null && (
              <div className="mt-2.5 rounded-xl p-2.5 text-xs" style={insetStyle}>
                {overflowList.length === 0 ? (
                  <p className="font-semibold" style={{color: activeTheme.accentText}}>
                    {tr('✓ Taşma yok', '✓ No overflow')}
                  </p>
                ) : (
                  <ul className="space-y-1 font-mono text-[11px]" style={{color: activeTheme.accentText}}>
                    {overflowList.map((item, idx) => (
                      <li key={idx}>• {item}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: NETWORK & ENGINES */}
      {activeTab === 'network' && (
        <section className="rounded-2xl p-3.5 sm:p-4" style={cardStyle}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Server className="h-4 w-4" style={{color: activeTheme.accent}} />
              <span className="text-xs font-bold">{tr('Ağ & Motorlar', 'Network & Engines')}</span>
            </div>
            <button
              type="button"
              disabled={serverProbe.loading}
              onClick={() => void runServerProbe()}
              className="flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
              style={{background: gradBar, color: activeTheme.id === 'minimal' ? '#09090B' : '#FFFFFF'}}
            >
              <Activity className="h-3.5 w-3.5" />
              {serverProbe.loading ? '…' : 'Ping'}
            </button>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              {k: tr('Ağ', 'Net'), v: `${telemetry.online ? 'ON' : 'OFF'} · ${telemetry.netType}`},
              {k: tr('Motor', 'Engine'), v: prefs.downloadEngine || 'auto'},
              {k: tr('Kalite', 'Quality'), v: prefs.preferredVideoQuality || 'best'},
              {k: tr('Parça', 'Chunks'), v: `${prefs.concurrentFragments ?? 4}x`},
            ].map((item) => (
              <div key={item.k} className="rounded-xl p-2.5" style={insetStyle}>
                <div className="text-[10px]" style={{color: activeTheme.muted}}>
                  {item.k}
                </div>
                <div className="mt-0.5 truncate text-xs font-bold">{item.v}</div>
              </div>
            ))}
          </div>

          {(serverProbe.health || serverProbe.error) && (
            <div className="mt-3 rounded-xl p-3 text-xs" style={insetStyle}>
              {serverProbe.error ? (
                <p className="font-semibold text-rose-400">
                  {serverProbe.error} ({serverProbe.latencyMs} ms)
                </p>
              ) : (
                <div className="flex flex-wrap items-center gap-2 font-semibold" style={{color: activeTheme.accentText}}>
                  <span>{serverProbe.latencyMs} ms</span>
                  <span>· FFmpeg {serverProbe.health?.ffmpeg ? '✓' : '—'}</span>
                  <span>· Ofis {serverProbe.health?.libreoffice ? '✓' : '—'}</span>
                  <span>· yt-dlp {serverProbe.health?.ytdlp ? '✓' : '—'}</span>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* TAB 4: STORAGE */}
      {activeTab === 'storage' && (
        <section className="rounded-2xl p-3.5 sm:p-4" style={cardStyle}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <HardDrive className="h-4 w-4" style={{color: activeTheme.accent}} />
              <span className="text-xs font-bold">
                {telemetry.storageUsedMb !== null
                  ? `${telemetry.storageUsedMb} / ${telemetry.storageQuotaMb ?? '—'} MB`
                  : tr('Depolama', 'Storage')}
              </span>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={handleClearFilmstrip}
                className="flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold"
                style={insetStyle}
              >
                <Eraser className="h-3.5 w-3.5" style={{color: activeTheme.accent}} />
                Filmstrip
              </button>
              <button
                type="button"
                onClick={handleClearTempStorage}
                className="flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold"
                style={insetStyle}
              >
                <Trash2 className="h-3.5 w-3.5" style={{color: activeTheme.accent}} />
                {tr('Geçici', 'Temp')}
              </button>
            </div>
          </div>

          {telemetry.storageUsedMb !== null && (
            <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full transition-all" style={{width: `${Math.max(3, storagePct)}%`, background: gradBar}} />
            </div>
          )}

          {/* Projects */}
          <div className="mt-3 space-y-1.5">
            {projects.map((p) => (
              <div
                key={p.projectId}
                className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs"
                style={insetStyle}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <Film className="h-3.5 w-3.5 shrink-0" style={{color: activeTheme.accent}} />
                  <span className="truncate font-semibold">{p.projectName}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeleteProject(p.projectId)}
                  aria-label="Delete project"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                  style={{backgroundColor: activeTheme.accentSoft, color: activeTheme.accentText}}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          {/* LocalStorage Keys */}
          <div className="mt-3 max-h-36 space-y-1 overflow-y-auto pr-1">
            {lsKeys.map((k) => (
              <div
                key={k.key}
                className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[11px]"
                style={insetStyle}
              >
                <span className="flex min-w-0 items-center gap-1.5 font-mono">
                  {k.protected && <Lock className="h-3 w-3 shrink-0" style={{color: activeTheme.accent}} />}
                  <span className="truncate">{k.key}</span>
                </span>
                <span className="shrink-0" style={{color: activeTheme.muted}}>
                  {(k.bytes / 1024).toFixed(1)} KB
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 5: SYSTEM */}
      {activeTab === 'system' && (
        <section className="rounded-2xl p-3.5 sm:p-4" style={cardStyle}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4" style={{color: activeTheme.accent}} />
              <span className="text-xs font-bold">SW: {swCount} · Cache: {cacheNames.length}</span>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => void handleCopyPrefs()}
                className="flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold"
                style={insetStyle}
              >
                {copiedPrefs ? (
                  <Check className="h-3.5 w-3.5" style={{color: activeTheme.accent}} />
                ) : (
                  <Copy className="h-3.5 w-3.5" style={{color: activeTheme.accent}} />
                )}
                JSON
              </button>
              <button
                type="button"
                onClick={handleDownloadPrefsJson}
                aria-label="Export JSON"
                className="flex h-8 w-8 items-center justify-center rounded-xl"
                style={{background: gradBar, color: activeTheme.id === 'minimal' ? '#09090B' : '#FFFFFF'}}
              >
                <Download className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="mt-3">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold" style={{color: activeTheme.muted}}>
              <AlertTriangle className="h-3.5 w-3.5" style={{color: activeTheme.accent}} />
              <span>{runtimeLogs.length}</span>
            </div>
            {runtimeLogs.length > 0 && (
              <div className="mt-2 max-h-36 space-y-1 overflow-y-auto">
                {runtimeLogs.map((log, i) => (
                  <div key={i} className="rounded-lg p-2 font-mono text-[11px]" style={insetStyle}>
                    <span style={{color: activeTheme.accentText}}>
                      [{log.ts}]
                    </span>{' '}
                    {log.message}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
