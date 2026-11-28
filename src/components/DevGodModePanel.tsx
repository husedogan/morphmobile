import React, {useCallback, useEffect, useState} from 'react';
import {
  Activity,
  Check,
  Copy,
  Database,
  Eraser,
  Eye,
  Film,
  Gauge,
  Palette,
  RefreshCw,
  RotateCcw,
  Scan,
  Server,
  SlidersHorizontal,
  Smartphone,
  Trash2,
} from 'lucide-react';
import {Lang} from '../data/i18n';
import {Prefs} from '../data/models';
import {clearFilmstripCache, getFilmstripCacheStats} from '../engine/filmstripEngine';
import {isNativeApp} from '../engine/nativeBridge';
import {listNleProjectsIdb} from '../engine/projectStorage';
import {ServerHealth, checkServerHealth} from '../engine/serverApi';

interface DevGodModePanelProps {
  prefs: Prefs;
  lang: Lang;
  appVersion: string;
  onShowToast?: (msg: string) => void;
}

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
    border: 'rgba(228, 228, 231, 0.20)',
    accent: '#E4E4E7',
    ink: '#FAFAFA',
    muted: '#A1A1AA',
  },
  {
    id: 'holographic',
    name: 'Holographic Lab',
    descTr: 'Katmanlı cam · İndigo',
    descEn: 'Layered glass · Indigo',
    bg: '#070614',
    card: 'rgba(20, 18, 43, 0.85)',
    inset: 'rgba(12, 10, 28, 0.85)',
    border: 'rgba(99, 102, 241, 0.35)',
    accent: '#22D3EE',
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
    ink: '#DCFCE7',
    muted: '#86EFAC',
    mono: true,
  },
];

const DESIGN_KEY = 'morph_godmode_design_v1';
const BRAND_KEY = 'morph_godmode_brand_v1';

interface RuntimeTelemetry {
  fps: number;
  domNodes: number;
  heapUsedMb: number | null;
  viewport: string;
  dpr: number;
  online: boolean;
  storageUsedMb: number | null;
  storageQuotaMb: number | null;
  projectCount: number;
  filmstripCached: number;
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
    return {
      fps: 60,
      domNodes: typeof document !== 'undefined' ? document.querySelectorAll('*').length : 0,
      heapUsedMb: null,
      viewport: typeof window !== 'undefined' ? `${window.innerWidth}×${window.innerHeight}` : '—',
      dpr: typeof window !== 'undefined' ? Number((window.devicePixelRatio || 1).toFixed(2)) : 1,
      online: typeof navigator !== 'undefined' ? navigator.onLine : true,
      storageUsedMb: null,
      storageQuotaMb: null,
      projectCount: 0,
      filmstripCached: fs.cachedFrames,
    };
  });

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
    let projectCount = 0;
    try {
      const list = await listNleProjectsIdb();
      projectCount = list.length;
    } catch {
      // Ignore IDB errors
    }
    const fs = getFilmstripCacheStats();
    setTelemetry((prev) => ({
      ...prev,
      storageUsedMb,
      storageQuotaMb,
      projectCount,
      filmstripCached: fs.cachedFrames,
    }));
  }, []);

  useEffect(() => {
    void refreshAsyncStats();
  }, [refreshAsyncStats]);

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
              memory?: {usedJSHeapSize: number};
            }
          ).memory;
          const fs = getFilmstripCacheStats();

          setTelemetry((prev) => ({
            ...prev,
            fps,
            domNodes: document.querySelectorAll('*').length,
            heapUsedMb: perfMem ? formatMb(perfMem.usedJSHeapSize) : null,
            viewport: `${window.innerWidth}×${window.innerHeight}`,
            dpr: Number((window.devicePixelRatio || 1).toFixed(2)),
            online: navigator.onLine,
            filmstripCached: fs.cachedFrames,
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
    const protectedPrefixes = ['morph_studio_prefs_v1', 'morph_library_', DESIGN_KEY, BRAND_KEY];
    let removed = 0;
    try {
      const keys: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const k = window.localStorage.key(i);
        if (k) keys.push(k);
      }
      for (const k of keys) {
        if (protectedPrefixes.some((p) => k.startsWith(p))) continue;
        window.localStorage.removeItem(k);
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

  return (
    <div
      className={`mt-4 space-y-4 rounded-3xl p-3 sm:p-4 ${activeTheme.mono ? 'font-mono' : ''}`}
      style={{
        backgroundColor: activeTheme.bg,
        border: `1px solid ${activeTheme.border}`,
        color: activeTheme.ink,
      }}
    >
      {/* Header + Live Telemetry */}
      <section
        className="rounded-2xl p-4 sm:p-5"
        style={{backgroundColor: activeTheme.card, border: `1px solid ${activeTheme.border}`}}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
              style={{backgroundColor: activeTheme.inset, color: activeTheme.accent}}
            >
              <Gauge className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold sm:text-base">
                  {brandMode === 'god_mode' ? 'GOD MODE' : 'ADMINISTRATOR'}
                </h2>
                <button
                  type="button"
                  onClick={toggleBrandMode}
                  className="rounded-lg px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider transition opacity-80 hover:opacity-100"
                  style={{backgroundColor: activeTheme.inset, color: activeTheme.accent}}
                >
                  {tr('Değiştir', 'Switch')}
                </button>
              </div>
              <p className="text-xs" style={{color: activeTheme.muted}}>
                v{appVersion} · {isNativeApp() ? 'Capacitor Android' : 'PWA / Web'} ·{' '}
                {telemetry.online ? tr('Çevrimiçi', 'Online') : tr('Çevrimdışı', 'Offline')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void refreshAsyncStats()}
            className="flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition"
            style={{
              backgroundColor: activeTheme.inset,
              border: `1px solid ${activeTheme.border}`,
              color: activeTheme.ink,
            }}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {tr('Yenile', 'Refresh')}
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div
            className="rounded-xl p-3"
            style={{backgroundColor: activeTheme.inset, border: `1px solid ${activeTheme.border}`}}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-medium" style={{color: activeTheme.muted}}>
              <Activity className="h-3.5 w-3.5 text-emerald-400" />
              FPS
            </div>
            <div className="mt-1 text-base font-bold">{telemetry.fps}</div>
          </div>

          <div
            className="rounded-xl p-3"
            style={{backgroundColor: activeTheme.inset, border: `1px solid ${activeTheme.border}`}}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-medium" style={{color: activeTheme.muted}}>
              <Smartphone className="h-3.5 w-3.5 text-sky-400" />
              {tr('Ekran / DPR', 'Viewport / DPR')}
            </div>
            <div className="mt-1 text-sm font-bold">
              {telemetry.viewport} · {telemetry.dpr}x
            </div>
          </div>

          <div
            className="rounded-xl p-3"
            style={{backgroundColor: activeTheme.inset, border: `1px solid ${activeTheme.border}`}}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-medium" style={{color: activeTheme.muted}}>
              <Database className="h-3.5 w-3.5 text-violet-400" />
              {tr('JS Heap / DOM', 'JS Heap / DOM')}
            </div>
            <div className="mt-1 text-sm font-bold">
              {telemetry.heapUsedMb !== null ? `${telemetry.heapUsedMb} MB` : `${telemetry.domNodes} DOM`}
            </div>
          </div>

          <div
            className="rounded-xl p-3"
            style={{backgroundColor: activeTheme.inset, border: `1px solid ${activeTheme.border}`}}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-medium" style={{color: activeTheme.muted}}>
              <Film className="h-3.5 w-3.5 text-amber-400" />
              {tr('Filmstrip / Proje', 'Filmstrip / Projects')}
            </div>
            <div className="mt-1 text-sm font-bold">
              {telemetry.filmstripCached} {tr('kare', 'frames')} · {telemetry.projectCount}{' '}
              {tr('proje', 'proj')}
            </div>
          </div>
        </div>
      </section>

      {/* Isolated 5-Theme God Mode Selector */}
      <section
        className="rounded-2xl p-4 sm:p-5"
        style={{backgroundColor: activeTheme.card, border: `1px solid ${activeTheme.border}`}}
      >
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
                  backgroundColor: activeTheme.inset,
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
                  className="h-5 w-5 shrink-0 rounded-full border border-white/20"
                  style={{backgroundColor: item.accent}}
                />
              </button>
            );
          })}
        </div>
      </section>

      {/* Runtime UI Customizer & Visual Debugger */}
      <section
        className="rounded-2xl p-4 sm:p-5"
        style={{backgroundColor: activeTheme.card, border: `1px solid ${activeTheme.border}`}}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4" style={{color: activeTheme.accent}} />
            <h3 className="text-sm font-bold">
              {tr('Özel Arayüz Ayarları & Hata Ayıklama', 'Custom UI Settings & Inspector')}
            </h3>
          </div>
          <button
            type="button"
            onClick={resetVisualFlags}
            className="flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-semibold"
            style={{
              backgroundColor: activeTheme.inset,
              border: `1px solid ${activeTheme.border}`,
              color: activeTheme.muted,
            }}
          >
            <RotateCcw className="h-3 w-3" />
            {tr('Sıfırla', 'Reset')}
          </button>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label
            className="block rounded-xl p-3"
            style={{backgroundColor: activeTheme.inset, border: `1px solid ${activeTheme.border}`}}
          >
            <div className="flex items-center justify-between text-xs font-semibold">
              <span>{tr('Köşe Yuvarlaklığı', 'Corner Radius')}</span>
              <span style={{color: activeTheme.accent}}>{radiusPx}px</span>
            </div>
            <input
              type="range"
              min={4}
              max={32}
              value={radiusPx}
              onChange={(e) => handleRadiusChange(Number(e.target.value))}
              className="mt-2 w-full accent-violet-500"
            />
          </label>

          <label
            className="block rounded-xl p-3"
            style={{backgroundColor: activeTheme.inset, border: `1px solid ${activeTheme.border}`}}
          >
            <div className="flex items-center justify-between text-xs font-semibold">
              <span>{tr('Cam Bulanıklığı', 'Glass Blur')}</span>
              <span style={{color: activeTheme.accent}}>{blurPx}px</span>
            </div>
            <input
              type="range"
              min={0}
              max={28}
              value={blurPx}
              onChange={(e) => handleBlurChange(Number(e.target.value))}
              className="mt-2 w-full accent-violet-500"
            />
          </label>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={toggleWireframe}
            className="rounded-xl px-3 py-2 text-xs font-semibold transition"
            style={{
              backgroundColor: wireframe ? 'rgba(244, 63, 94, 0.18)' : activeTheme.inset,
              border: `1px solid ${wireframe ? '#F43F5E' : activeTheme.border}`,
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
              backgroundColor: hitboxes ? 'rgba(56, 189, 248, 0.18)' : activeTheme.inset,
              border: `1px solid ${hitboxes ? '#38BDF8' : activeTheme.border}`,
            }}
          >
            {tr('Dokunma Alanları', 'Touch Hitboxes')}
          </button>
          <button
            type="button"
            onClick={toggleMonoFont}
            className="rounded-xl px-3 py-2 text-xs font-semibold transition"
            style={{
              backgroundColor: monoFont ? 'rgba(34, 197, 94, 0.18)' : activeTheme.inset,
              border: `1px solid ${monoFont ? '#22C55E' : activeTheme.border}`,
            }}
          >
            {tr('Monospace Yazı', 'Monospace Font')}
          </button>
          <button
            type="button"
            onClick={toggleInstantAnim}
            className="rounded-xl px-3 py-2 text-xs font-semibold transition"
            style={{
              backgroundColor: instantAnim ? 'rgba(245, 158, 11, 0.18)' : activeTheme.inset,
              border: `1px solid ${instantAnim ? '#F59E0B' : activeTheme.border}`,
            }}
          >
            {tr('Anlık Animasyon', 'Instant Anim')}
          </button>
          <button
            type="button"
            onClick={scanHorizontalOverflow}
            className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition"
            style={{
              backgroundColor: activeTheme.inset,
              border: `1px solid ${activeTheme.border}`,
            }}
          >
            <Scan className="h-3.5 w-3.5" style={{color: activeTheme.accent}} />
            {tr('Yatay Taşma Tara', 'Scan Overflow')}
          </button>
        </div>

        {overflowList !== null && (
          <div
            className="mt-3 rounded-xl p-3 text-xs"
            style={{backgroundColor: activeTheme.inset, border: `1px solid ${activeTheme.border}`}}
          >
            {overflowList.length === 0 ? (
              <p className="font-semibold text-emerald-400">
                {tr('Ekran dışına taşan öğe bulunamadı.', 'No horizontal overflow detected.')}
              </p>
            ) : (
              <ul className="space-y-1 font-mono text-[11px] text-rose-300">
                {overflowList.map((item, idx) => (
                  <li key={idx}>• {item}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* Server & Cache Actions */}
      <section
        className="rounded-2xl p-4 sm:p-5"
        style={{backgroundColor: activeTheme.card, border: `1px solid ${activeTheme.border}`}}
      >
        <div className="flex items-center gap-2">
          <Server className="h-4 w-4" style={{color: activeTheme.accent}} />
          <h3 className="text-sm font-bold">
            {tr('Sunucu & Önbellek Araçları', 'Server & Cache Tools')}
          </h3>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={serverProbe.loading}
            onClick={() => void runServerProbe()}
            className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50"
            style={{backgroundColor: activeTheme.inset, border: `1px solid ${activeTheme.border}`}}
          >
            <Server className="h-3.5 w-3.5" style={{color: activeTheme.accent}} />
            {serverProbe.loading
              ? tr('Ölçülüyor…', 'Probing…')
              : tr('Sunucu Sağlık & Ping Testi', 'Server Health & Ping')}
          </button>

          <button
            type="button"
            onClick={handleClearFilmstrip}
            className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold"
            style={{backgroundColor: activeTheme.inset, border: `1px solid ${activeTheme.border}`}}
          >
            <Eraser className="h-3.5 w-3.5 text-amber-400" />
            {tr('Filmstrip Önbelleğini Temizle', 'Clear Filmstrip Cache')}
          </button>

          <button
            type="button"
            onClick={handleClearTempStorage}
            className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold"
            style={{backgroundColor: activeTheme.inset, border: `1px solid ${activeTheme.border}`}}
          >
            <Trash2 className="h-3.5 w-3.5 text-rose-400" />
            {tr('Geçici Depolamayı Temizle', 'Clear Temp Storage')}
          </button>

          <button
            type="button"
            onClick={() => void handleCopyPrefs()}
            className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold"
            style={{backgroundColor: activeTheme.inset, border: `1px solid ${activeTheme.border}`}}
          >
            {copiedPrefs ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" style={{color: activeTheme.muted}} />
            )}
            {tr('Ayarlar JSON Kopyala', 'Copy Prefs JSON')}
          </button>
        </div>

        {(serverProbe.health || serverProbe.error) && (
          <div
            className="mt-3 rounded-xl p-3 text-xs"
            style={{backgroundColor: activeTheme.inset, border: `1px solid ${activeTheme.border}`}}
          >
            {serverProbe.error ? (
              <p className="font-semibold text-rose-400">
                {serverProbe.error} ({serverProbe.latencyMs} ms)
              </p>
            ) : (
              <p className="font-semibold text-emerald-400">
                HTTP OK · {serverProbe.latencyMs} ms · FFmpeg:{' '}
                {serverProbe.health?.ffmpeg ? '✓' : '—'} · Ofis:{' '}
                {serverProbe.health?.libreoffice ? '✓' : '—'} · yt-dlp:{' '}
                {serverProbe.health?.ytdlp ? '✓' : '—'}
              </p>
            )}
          </div>
        )}

        {telemetry.storageUsedMb !== null && (
          <p className="mt-3 text-[11px]" style={{color: activeTheme.muted}}>
            {tr('Tarayıcı Depolama:', 'Browser Storage:')} {telemetry.storageUsedMb} MB /{' '}
            {telemetry.storageQuotaMb ?? '—'} MB
          </p>
        )}
      </section>
    </div>
  );
};
