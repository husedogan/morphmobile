import React, {useCallback, useEffect, useState} from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  Copy,
  Database,
  Download,
  Eraser,
  Eye,
  Film,
  Gauge,
  Globe,
  HardDrive,
  Palette,
  RefreshCw,
  RotateCcw,
  Scan,
  Server,
  SlidersHorizontal,
  Smartphone,
  Terminal,
  Trash2,
} from 'lucide-react';
import {Lang} from '../data/i18n';
import {Prefs} from '../data/models';
import {clearFilmstripCache, getFilmstripCacheStats} from '../engine/filmstripEngine';
import {isNativeApp} from '../engine/nativeBridge';
import {deleteNleProjectIdb, listNleProjectsIdb} from '../engine/projectStorage';

type ProjectItem = Awaited<ReturnType<typeof listNleProjectsIdb>>[number];
import {ServerHealth, checkServerHealth} from '../engine/serverApi';

interface DevGodModePanelProps {
  prefs: Prefs;
  lang: Lang;
  appVersion: string;
  onShowToast?: (msg: string) => void;
}

type GodModeTabId = 'overview' | 'design' | 'network' | 'storage' | 'system';
type GodModeThemeId = 'obsidian' | 'cyber' | 'minimal' | 'holographic' | 'terminal';
type GodModeBrandMode = 'god_mode' | 'administrator';

interface GodModeThemeDef {
  id: GodModeThemeId;
  name: string;
  descTr: string;
  descEn: string;
  bg: string;
  card: string;
  inset: string;
  border: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  ink: string;
  muted: string;
  mono?: boolean;
}

const GOD_MODE_THEMES: ReadonlyArray<GodModeThemeDef> = [
  {
    id: 'obsidian',
    name: 'Obsidian Violet',
    descTr: 'Koyu kömür · Mor neon',
    descEn: 'Deep charcoal · Violet neon',
    bg: '#09090F',
    card: '#131320',
    inset: '#0D0D16',
    border: 'rgba(139, 92, 246, 0.30)',
    accent: '#8B5CF6',
    accentSoft: 'rgba(139, 92, 246, 0.16)',
    accentText: '#C4B5FD',
    ink: '#F4F4F8',
    muted: '#A1A1BA',
  },
  {
    id: 'cyber',
    name: 'Cyber Command',
    descTr: 'Gece mavisi · Camgöbeği',
    descEn: 'Night canvas · Cyan neon',
    bg: '#060913',
    card: '#0D1526',
    inset: '#080E1B',
    border: 'rgba(6, 182, 212, 0.32)',
    accent: '#06B6D4',
    accentSoft: 'rgba(6, 182, 212, 0.16)',
    accentText: '#67E8F9',
    ink: '#ECFEFF',
    muted: '#94A3B8',
  },
  {
    id: 'minimal',
    name: 'Minimal Ops',
    descTr: 'Nötr grafit · Yüksek kontrast',
    descEn: 'Neutral graphite · High clarity',
    bg: '#0A0A0B',
    card: '#141416',
    inset: '#0E0E10',
    border: 'rgba(228, 228, 231, 0.22)',
    accent: '#E4E4E7',
    accentSoft: 'rgba(228, 228, 231, 0.14)',
    accentText: '#FAFAFA',
    ink: '#FAFAFA',
    muted: '#A1A1AA',
  },
  {
    id: 'holographic',
    name: 'Holographic Lab',
    descTr: 'Katmanlı cam · İndigo',
    descEn: 'Layered glass · Indigo',
    bg: '#070614',
    card: '#14122B',
    inset: '#0C0A1C',
    border: 'rgba(99, 102, 241, 0.35)',
    accent: '#22D3EE',
    accentSoft: 'rgba(34, 211, 238, 0.15)',
    accentText: '#67E8F9',
    ink: '#EEF2FF',
    muted: '#A5B4FC',
  },
  {
    id: 'terminal',
    name: 'Command Terminal',
    descTr: 'Saf siyah · Monospace',
    descEn: 'Pure black · Monospace',
    bg: '#050705',
    card: '#0B110D',
    inset: '#060B07',
    border: 'rgba(34, 197, 94, 0.32)',
    accent: '#22C55E',
    accentSoft: 'rgba(34, 197, 94, 0.15)',
    accentText: '#86EFAC',
    ink: '#DCFCE7',
    muted: '#86EFAC',
    mono: true,
  },
];

const DESIGN_KEY = 'morph_godmode_design_v1';
const BRAND_KEY = 'morph_godmode_brand_v1';
const PROTECTED_LS_PREFIXES = ['morph_studio_prefs_v1', 'morph_library_', DESIGN_KEY, BRAND_KEY];

interface RuntimeTelemetry {
  fps: number;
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
      const list = await listNleProjectsIdb();
      setProjects(list);
    } catch {
      setProjects([]);
    }
    try {
      if ('caches' in window) {
        setCacheNames(await caches.keys());
      }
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

  // Capture runtime errors & unhandled rejections while God Mode is open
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

  // Live FPS & heap sampler (active only while panel is mounted and visible)
  useEffect(() => {
    let rafId = 0;
    let frames = 0;
    let windowStart = performance.now();

    const tick = (now: number) => {
      if (!document.hidden) {
        frames += 1;
        const elapsed = now - windowStart;
        if (elapsed >= 800) {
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
    onShowToast?.(tr('Tüm geliştirici görsel ayarları sıfırlandı.', 'All developer visual overrides reset.'));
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
    onShowToast?.(tr('Filmstrip kare önbelleği temizlendi.', 'Filmstrip frame cache cleared.'));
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
    onShowToast?.(
      tr(
        `${removed} geçici anahtar temizlendi (ayarlar ve kitaplık korundu).`,
        `Cleared ${removed} temporary keys (prefs & library preserved).`
      )
    );
  };

  const handleDeleteProject = async (id: string) => {
    try {
      await deleteNleProjectIdb(id);
      await refreshAsyncStats();
      onShowToast?.(tr('Video projesi silindi.', 'Video project deleted.'));
    } catch {
      onShowToast?.(tr('Proje silinemedi.', 'Failed to delete project.'));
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
      onShowToast?.(tr('Ayarlar JSON panoya kopyalandı.', 'Settings JSON copied to clipboard.'));
    } catch {
      onShowToast?.(tr('Panoya kopyalanamadı.', 'Failed to copy to clipboard.'));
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
      : null;
  const storagePct =
    telemetry.storageUsedMb !== null && telemetry.storageQuotaMb
      ? Math.min(100, Math.max(2, Math.round((telemetry.storageUsedMb / telemetry.storageQuotaMb) * 100)))
      : null;

  const tabs: Array<{id: GodModeTabId; label: string; Icon: React.FC<{className?: string}>}> = [
    {id: 'overview', label: tr('Genel', 'Overview'), Icon: Gauge},
    {id: 'design', label: tr('Görünüm', 'Design'), Icon: Palette},
    {id: 'network', label: tr('Ağ', 'Network'), Icon: Globe},
    {id: 'storage', label: tr('Depolama', 'Storage'), Icon: HardDrive},
    {id: 'system', label: tr('Sistem', 'System'), Icon: Terminal},
  ];

  const cardStyle: React.CSSProperties = {
    backgroundColor: activeTheme.card,
    border: `1px solid ${activeTheme.border}`,
  };
  const insetStyle: React.CSSProperties = {
    backgroundColor: activeTheme.inset,
    border: `1px solid ${activeTheme.border}`,
  };

  return (
    <div
      className={`mt-4 space-y-3.5 rounded-3xl p-3 sm:p-4 ${activeTheme.mono ? 'font-mono' : ''}`}
      style={{
        backgroundColor: activeTheme.bg,
        border: `1px solid ${activeTheme.border}`,
        color: activeTheme.ink,
      }}
    >
      {/* Unified Header + Harmonized Tab Bar */}
      <section className="rounded-2xl p-3.5 sm:p-4" style={cardStyle}>
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
              style={{backgroundColor: activeTheme.accentSoft, color: activeTheme.accent}}
            >
              <Gauge className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-sm font-bold tracking-tight sm:text-base">
                  {brandMode === 'god_mode' ? 'GOD MODE' : 'ADMINISTRATOR'}
                </h2>
                <button
                  type="button"
                  onClick={toggleBrandMode}
                  className="shrink-0 rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider transition"
                  style={{backgroundColor: activeTheme.accentSoft, color: activeTheme.accentText}}
                >
                  {tr('Mod', 'Mode')}
                </button>
              </div>
              <p className="truncate text-[11px]" style={{color: activeTheme.muted}}>
                v{appVersion} · {isNativeApp() ? 'Capacitor Android' : 'PWA / Web'} ·{' '}
                {telemetry.online ? tr('Çevrimiçi', 'Online') : tr('Çevrimdışı', 'Offline')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void refreshAsyncStats()}
            className="flex shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition"
            style={insetStyle}
          >
            <RefreshCw className="h-3.5 w-3.5" style={{color: activeTheme.accent}} />
            {tr('Yenile', 'Refresh')}
          </button>
        </div>

        {/* Harmonized Pill Tab Bar */}
        <div
          className="mt-3 flex gap-1.5 overflow-x-auto rounded-xl p-1"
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
                className="flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition"
                style={{
                  backgroundColor: active ? activeTheme.accentSoft : 'transparent',
                  color: active ? activeTheme.accentText : activeTheme.muted,
                  border: `1px solid ${active ? activeTheme.accent : 'transparent'}`,
                }}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <section className="rounded-2xl p-4" style={cardStyle}>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl p-3" style={insetStyle}>
              <div className="flex items-center justify-between text-[11px]" style={{color: activeTheme.muted}}>
                <span className="flex items-center gap-1">
                  <Activity className="h-3.5 w-3.5" style={{color: activeTheme.accent}} />
                  FPS
                </span>
                <span style={{color: activeTheme.accentText}}>{fpsPct}%</span>
              </div>
              <div className="mt-1 text-base font-bold">{telemetry.fps}</div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full transition-all"
                  style={{width: `${fpsPct}%`, backgroundColor: activeTheme.accent}}
                />
              </div>
            </div>

            <div className="rounded-xl p-3" style={insetStyle}>
              <div className="flex items-center gap-1 text-[11px]" style={{color: activeTheme.muted}}>
                <Smartphone className="h-3.5 w-3.5" style={{color: activeTheme.accent}} />
                {tr('Ekran / DPR', 'Viewport / DPR')}
              </div>
              <div className="mt-1 text-sm font-bold">
                {telemetry.viewport} · {telemetry.dpr}x
              </div>
              <div className="mt-2 text-[10px]" style={{color: activeTheme.muted}}>
                {telemetry.domNodes} {tr('DOM düğümü', 'DOM nodes')}
              </div>
            </div>

            <div className="rounded-xl p-3" style={insetStyle}>
              <div className="flex items-center justify-between text-[11px]" style={{color: activeTheme.muted}}>
                <span className="flex items-center gap-1">
                  <Database className="h-3.5 w-3.5" style={{color: activeTheme.accent}} />
                  JS Heap
                </span>
                {heapPct !== null && <span style={{color: activeTheme.accentText}}>{heapPct}%</span>}
              </div>
              <div className="mt-1 text-sm font-bold">
                {telemetry.heapUsedMb !== null ? `${telemetry.heapUsedMb} MB` : '—'}
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full transition-all"
                  style={{width: `${heapPct ?? 12}%`, backgroundColor: activeTheme.accent}}
                />
              </div>
            </div>

            <div className="rounded-xl p-3" style={insetStyle}>
              <div className="flex items-center gap-1 text-[11px]" style={{color: activeTheme.muted}}>
                <Film className="h-3.5 w-3.5" style={{color: activeTheme.accent}} />
                {tr('Filmstrip / Proje', 'Filmstrip / Proj')}
              </div>
              <div className="mt-1 text-sm font-bold">
                {telemetry.filmstripCached} {tr('kare', 'frames')} · {projects.length}
              </div>
              <div className="mt-2 text-[10px]" style={{color: activeTheme.muted}}>
                {tr('Aktif çözücü:', 'Runners:')} {telemetry.filmstripRunners} ·{' '}
                {tr('Kuyruk:', 'Queue:')} {telemetry.filmstripPending}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* TAB 2: DESIGN & UI INSPECTOR */}
      {activeTab === 'design' && (
        <div className="space-y-3.5">
          <section className="rounded-2xl p-4" style={cardStyle}>
            <div className="flex items-center gap-2">
              <Palette className="h-4 w-4" style={{color: activeTheme.accent}} />
              <h3 className="text-sm font-bold">
                {tr('God Mode Temaları (İzole)', 'God Mode Themes (Isolated)')}
              </h3>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {GOD_MODE_THEMES.map((item) => {
                const selected = item.id === themeId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectTheme(item.id)}
                    className="flex items-center justify-between gap-2 rounded-xl p-3 text-left transition"
                    style={{
                      backgroundColor: selected ? item.accentSoft : activeTheme.inset,
                      border: `1px solid ${selected ? item.accent : activeTheme.border}`,
                    }}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold">{item.name}</div>
                      <div className="truncate text-[11px]" style={{color: activeTheme.muted}}>
                        {tr(item.descTr, item.descEn)}
                      </div>
                    </div>
                    <span
                      className="h-5 w-5 shrink-0 rounded-full border border-white/25"
                      style={{backgroundColor: item.accent}}
                    />
                  </button>
                );
              })}
            </div>
          </section>

          <section className="rounded-2xl p-4" style={cardStyle}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4" style={{color: activeTheme.accent}} />
                <h3 className="text-sm font-bold">
                  {tr('Özel Arayüz Ayarları & Denetim', 'Custom UI Settings & Inspector')}
                </h3>
              </div>
              <button
                type="button"
                onClick={resetVisualFlags}
                className="flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-semibold"
                style={insetStyle}
              >
                <RotateCcw className="h-3 w-3" style={{color: activeTheme.accent}} />
                {tr('Sıfırla', 'Reset')}
              </button>
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block rounded-xl p-3" style={insetStyle}>
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>{tr('Köşe Yuvarlaklığı', 'Corner Radius')}</span>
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
                  <span>{tr('Cam Bulanıklığı', 'Glass Blur')}</span>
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

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={toggleWireframe}
                className="rounded-xl px-3 py-2 text-xs font-semibold transition"
                style={{
                  backgroundColor: wireframe ? activeTheme.accentSoft : activeTheme.inset,
                  border: `1px solid ${wireframe ? activeTheme.accent : activeTheme.border}`,
                  color: wireframe ? activeTheme.accentText : activeTheme.ink,
                }}
              >
                <Eye className="mr-1.5 inline h-3.5 w-3.5" />
                {tr('Kutu Sınırları', 'Wireframe')}
              </button>
              <button
                type="button"
                onClick={toggleHitboxes}
                className="rounded-xl px-3 py-2 text-xs font-semibold transition"
                style={{
                  backgroundColor: hitboxes ? activeTheme.accentSoft : activeTheme.inset,
                  border: `1px solid ${hitboxes ? activeTheme.accent : activeTheme.border}`,
                  color: hitboxes ? activeTheme.accentText : activeTheme.ink,
                }}
              >
                {tr('Dokunma Alanları', 'Touch Hitboxes')}
              </button>
              <button
                type="button"
                onClick={toggleMonoFont}
                className="rounded-xl px-3 py-2 text-xs font-semibold transition"
                style={{
                  backgroundColor: monoFont ? activeTheme.accentSoft : activeTheme.inset,
                  border: `1px solid ${monoFont ? activeTheme.accent : activeTheme.border}`,
                  color: monoFont ? activeTheme.accentText : activeTheme.ink,
                }}
              >
                {tr('Monospace Yazı', 'Monospace Font')}
              </button>
              <button
                type="button"
                onClick={toggleInstantAnim}
                className="rounded-xl px-3 py-2 text-xs font-semibold transition"
                style={{
                  backgroundColor: instantAnim ? activeTheme.accentSoft : activeTheme.inset,
                  border: `1px solid ${instantAnim ? activeTheme.accent : activeTheme.border}`,
                  color: instantAnim ? activeTheme.accentText : activeTheme.ink,
                }}
              >
                {tr('Anlık Animasyon', 'Instant Anim')}
              </button>
              <button
                type="button"
                onClick={scanHorizontalOverflow}
                className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition"
                style={insetStyle}
              >
                <Scan className="h-3.5 w-3.5" style={{color: activeTheme.accent}} />
                {tr('Yatay Taşma Tara', 'Scan Overflow')}
              </button>
            </div>

            {overflowList !== null && (
              <div className="mt-3 rounded-xl p-3 text-xs" style={insetStyle}>
                {overflowList.length === 0 ? (
                  <p className="font-semibold" style={{color: activeTheme.accentText}}>
                    {tr('Ekran dışına taşan öğe bulunamadı.', 'No horizontal overflow detected.')}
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
        <section className="rounded-2xl p-4" style={cardStyle}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Server className="h-4 w-4" style={{color: activeTheme.accent}} />
              <h3 className="text-sm font-bold">
                {tr('Ağ & İndirme Motorları', 'Network & Download Engines')}
              </h3>
            </div>
            <button
              type="button"
              disabled={serverProbe.loading}
              onClick={() => void runServerProbe()}
              className="flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
              style={{backgroundColor: activeTheme.accentSoft, color: activeTheme.accentText}}
            >
              <Server className="h-3.5 w-3.5" />
              {serverProbe.loading
                ? tr('Ölçülüyor…', 'Probing…')
                : tr('Sunucu Sağlık & Ping', 'Server Health & Ping')}
            </button>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl p-3" style={insetStyle}>
              <div className="text-[11px]" style={{color: activeTheme.muted}}>
                {tr('Bağlantı', 'Connection')}
              </div>
              <div className="mt-1 text-xs font-bold">
                {telemetry.online ? tr('Çevrimiçi', 'Online') : tr('Çevrimdışı', 'Offline')} ·{' '}
                {telemetry.netType}
              </div>
            </div>
            <div className="rounded-xl p-3" style={insetStyle}>
              <div className="text-[11px]" style={{color: activeTheme.muted}}>
                {tr('Aktif Motor', 'Engine')}
              </div>
              <div className="mt-1 text-xs font-bold">{prefs.downloadEngine || 'auto'}</div>
            </div>
            <div className="rounded-xl p-3" style={insetStyle}>
              <div className="text-[11px]" style={{color: activeTheme.muted}}>
                {tr('Video Kalitesi', 'Quality')}
              </div>
              <div className="mt-1 text-xs font-bold">{prefs.preferredVideoQuality || 'best'}</div>
            </div>
            <div className="rounded-xl p-3" style={insetStyle}>
              <div className="text-[11px]" style={{color: activeTheme.muted}}>
                {tr('Parça / Wi-Fi', 'Fragments / Wi-Fi')}
              </div>
              <div className="mt-1 text-xs font-bold">
                {prefs.concurrentFragments ?? 4}x · {prefs.downloadWifiOnly ? 'Wi-Fi' : tr('Tümü', 'All')}
              </div>
            </div>
          </div>

          {(serverProbe.health || serverProbe.error) && (
            <div className="mt-3 rounded-xl p-3 text-xs" style={insetStyle}>
              {serverProbe.error ? (
                <p className="font-semibold text-rose-400">
                  {serverProbe.error} ({serverProbe.latencyMs} ms)
                </p>
              ) : (
                <p className="font-semibold" style={{color: activeTheme.accentText}}>
                  HTTP OK · {serverProbe.latencyMs} ms · FFmpeg:{' '}
                  {serverProbe.health?.ffmpeg ? '✓' : '—'} · Ofis:{' '}
                  {serverProbe.health?.libreoffice ? '✓' : '—'} · yt-dlp:{' '}
                  {serverProbe.health?.ytdlp ? '✓' : '—'}
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {/* TAB 4: STORAGE & PROJECTS */}
      {activeTab === 'storage' && (
        <div className="space-y-3.5">
          <section className="rounded-2xl p-4" style={cardStyle}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <HardDrive className="h-4 w-4" style={{color: activeTheme.accent}} />
                <h3 className="text-sm font-bold">
                  {tr('Depolama & Önbellek', 'Storage & Cache')}
                </h3>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleClearFilmstrip}
                  className="flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold"
                  style={insetStyle}
                >
                  <Eraser className="h-3.5 w-3.5" style={{color: activeTheme.accent}} />
                  {tr('Filmstrip Temizle', 'Clear Filmstrip')}
                </button>
                <button
                  type="button"
                  onClick={handleClearTempStorage}
                  className="flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold"
                  style={insetStyle}
                >
                  <Trash2 className="h-3.5 w-3.5" style={{color: activeTheme.accent}} />
                  {tr('Geçici LS Temizle', 'Clear Temp LS')}
                </button>
              </div>
            </div>

            {telemetry.storageUsedMb !== null && (
              <div className="mt-3 rounded-xl p-3" style={insetStyle}>
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>{tr('Tarayıcı Kotası', 'Browser Quota')}</span>
                  <span style={{color: activeTheme.accentText}}>
                    {telemetry.storageUsedMb} MB / {telemetry.storageQuotaMb ?? '—'} MB (
                    {storagePct ?? 0}%)
                  </span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{width: `${storagePct ?? 4}%`, backgroundColor: activeTheme.accent}}
                  />
                </div>
              </div>
            )}

            {/* Saved NLE Projects */}
            <div className="mt-3">
              <div className="text-xs font-semibold" style={{color: activeTheme.muted}}>
                {tr('IndexedDB Video Projeleri', 'IndexedDB Video Projects')} ({projects.length})
              </div>
              {projects.length === 0 ? (
                <p className="mt-1.5 text-xs" style={{color: activeTheme.muted}}>
                  {tr('Kayıtlı video projesi yok.', 'No saved video projects.')}
                </p>
              ) : (
                <div className="mt-2 space-y-1.5">
                  {projects.map((p) => (
                    <div
                      key={p.projectId}
                      className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs"
                      style={insetStyle}
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold">{p.projectName}</div>
                        <div className="text-[10px]" style={{color: activeTheme.muted}}>
                          {new Date(p.updatedAt).toLocaleString()}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteProject(p.projectId)}
                        className="shrink-0 rounded-lg px-2 py-1 text-[11px] font-semibold"
                        style={{backgroundColor: activeTheme.accentSoft, color: activeTheme.accentText}}
                      >
                        {tr('Sil', 'Delete')}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* LocalStorage Keys */}
            <div className="mt-3">
              <div className="text-xs font-semibold" style={{color: activeTheme.muted}}>
                LocalStorage ({lsKeys.length})
              </div>
              <div className="mt-2 max-h-40 space-y-1 overflow-y-auto pr-1">
                {lsKeys.map((k) => (
                  <div
                    key={k.key}
                    className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[11px]"
                    style={insetStyle}
                  >
                    <span className="truncate font-mono">{k.key}</span>
                    <span className="shrink-0" style={{color: activeTheme.muted}}>
                      {(k.bytes / 1024).toFixed(1)} KB {k.protected ? '· 🔒' : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 5: SYSTEM, LOGS & PREFS */}
      {activeTab === 'system' && (
        <div className="space-y-3.5">
          <section className="rounded-2xl p-4" style={cardStyle}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4" style={{color: activeTheme.accent}} />
                <h3 className="text-sm font-bold">
                  {tr('Sistem, SW & Ayarlar', 'System, SW & Prefs')}
                </h3>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyPrefs()}
                  className="flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold"
                  style={insetStyle}
                >
                  {copiedPrefs ? (
                    <Check className="h-3.5 w-3.5" style={{color: activeTheme.accent}} />
                  ) : (
                    <Copy className="h-3.5 w-3.5" style={{color: activeTheme.muted}} />
                  )}
                  {tr('JSON Kopyala', 'Copy JSON')}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPrefsJson}
                  className="flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold"
                  style={{backgroundColor: activeTheme.accentSoft, color: activeTheme.accentText}}
                >
                  <Download className="h-3.5 w-3.5" />
                  {tr('İndir', 'Export')}
                </button>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <div className="rounded-xl p-3 text-xs" style={insetStyle}>
                <div style={{color: activeTheme.muted}}>Service Workers</div>
                <div className="mt-1 font-bold">{swCount}</div>
              </div>
              <div className="rounded-xl p-3 text-xs" style={insetStyle}>
                <div style={{color: activeTheme.muted}}>{tr('Cache Kovaları', 'Cache Buckets')}</div>
                <div className="mt-1 font-bold">{cacheNames.length}</div>
              </div>
            </div>

            <div className="mt-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold" style={{color: activeTheme.muted}}>
                <AlertTriangle className="h-3.5 w-3.5" style={{color: activeTheme.accent}} />
                {tr('Canlı Çalışma Zamanı Günlüğü', 'Live Runtime Error Log')} ({runtimeLogs.length})
              </div>
              {runtimeLogs.length === 0 ? (
                <p className="mt-1.5 text-xs" style={{color: activeTheme.muted}}>
                  {tr('Henüz yakalanan hata yok.', 'No runtime errors captured.')}
                </p>
              ) : (
                <div className="mt-2 max-h-40 space-y-1 overflow-y-auto">
                  {runtimeLogs.map((log, i) => (
                    <div key={i} className="rounded-lg p-2 font-mono text-[11px]" style={insetStyle}>
                      <span style={{color: activeTheme.accentText}}>
                        [{log.ts}] {log.kind}:
                      </span>{' '}
                      {log.message}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
