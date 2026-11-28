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
  RefreshCw,
  RotateCcw,
  Scan,
  Server,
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

interface RuntimeTelemetry {
  fps: number;
  domNodes: number;
  heapUsedMb: number | null;
  heapLimitMb: number | null;
  viewport: string;
  dpr: number;
  online: boolean;
  storageUsedMb: number | null;
  storageQuotaMb: number | null;
  projectCount: number;
  filmstripCached: number;
  filmstripPending: number;
  filmstripRunners: number;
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

  const [telemetry, setTelemetry] = useState<RuntimeTelemetry>(() => {
    const fs = getFilmstripCacheStats();
    return {
      fps: 60,
      domNodes: typeof document !== 'undefined' ? document.querySelectorAll('*').length : 0,
      heapUsedMb: null,
      heapLimitMb: null,
      viewport: typeof window !== 'undefined' ? `${window.innerWidth}×${window.innerHeight}` : '—',
      dpr: typeof window !== 'undefined' ? Number((window.devicePixelRatio || 1).toFixed(2)) : 1,
      online: typeof navigator !== 'undefined' ? navigator.onLine : true,
      storageUsedMb: null,
      storageQuotaMb: null,
      projectCount: 0,
      filmstripCached: fs.cachedFrames,
      filmstripPending: fs.pendingJobs,
      filmstripRunners: fs.activeRunners,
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
  const [overflowList, setOverflowList] = useState<string[] | null>(null);
  const [serverProbe, setServerProbe] = useState<{
    loading: boolean;
    latencyMs: number | null;
    health: ServerHealth | null;
    error: string | null;
  }>({loading: false, latencyMs: null, health: null, error: null});
  const [copiedPrefs, setCopiedPrefs] = useState(false);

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
      filmstripPending: fs.pendingJobs,
      filmstripRunners: fs.activeRunners,
    }));
  }, []);

  useEffect(() => {
    void refreshAsyncStats();
  }, [refreshAsyncStats]);

  // Lightweight live FPS & heap sampler (runs ONLY while God Mode panel is mounted & tab is visible)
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

          setTelemetry((prev) => ({
            ...prev,
            fps,
            domNodes: document.querySelectorAll('*').length,
            heapUsedMb: perfMem ? formatMb(perfMem.usedJSHeapSize) : null,
            heapLimitMb: perfMem ? formatMb(perfMem.jsHeapSizeLimit) : null,
            viewport: `${window.innerWidth}×${window.innerHeight}`,
            dpr: Number((window.devicePixelRatio || 1).toFixed(2)),
            online: navigator.onLine,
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

  const resetVisualFlags = () => {
    setWireframe(false);
    setHitboxes(false);
    setInstantAnim(false);
    setOverflowList(null);
    delete document.documentElement.dataset.devWireframe;
    delete document.documentElement.dataset.devHitboxes;
    delete document.documentElement.dataset.devAnim;
    onShowToast?.(tr('Görsel hata ayıklama işaretleri sıfırlandı.', 'Visual debug flags reset.'));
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
    const protectedPrefixes = ['morph_studio_prefs_v1', 'morph_library_'];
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
      const safePrefs = {...prefs, serverToken: prefs.serverToken ? '***' : '', cobaltApiKey: prefs.cobaltApiKey ? '***' : ''};
      await navigator.clipboard.writeText(JSON.stringify(safePrefs, null, 2));
      setCopiedPrefs(true);
      window.setTimeout(() => setCopiedPrefs(false), 1800);
      onShowToast?.(tr('Ayarlar JSON panoya kopyalandı.', 'Settings JSON copied to clipboard.'));
    } catch {
      onShowToast?.(tr('Panoya kopyalanamadı.', 'Failed to copy to clipboard.'));
    }
  };

  return (
    <div className="mt-4 space-y-4">
      {/* Header Card */}
      <section className="rounded-3xl border border-[var(--accent)]/35 bg-[var(--surface)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent)]/15 text-[var(--accent)]">
              <Gauge className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[var(--ink)] sm:text-base">
                {tr('God Mode — Geliştirici Tanılama', 'God Mode — Developer Diagnostics')}
              </h2>
              <p className="text-xs text-[var(--muted)]">
                v{appVersion} · {isNativeApp() ? 'Capacitor Android' : 'PWA / Web'} ·{' '}
                {telemetry.online ? tr('Çevrimiçi', 'Online') : tr('Çevrimdışı', 'Offline')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void refreshAsyncStats()}
            className="flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] transition hover:border-[var(--accent)]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {tr('Yenile', 'Refresh')}
          </button>
        </div>

        {/* Live Telemetry Grid */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--muted)]">
              <Activity className="h-3.5 w-3.5 text-emerald-400" />
              FPS
            </div>
            <div className="mt-1 text-base font-bold text-[var(--ink)]">{telemetry.fps}</div>
          </div>

          <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--muted)]">
              <Smartphone className="h-3.5 w-3.5 text-sky-400" />
              {tr('Ekran / DPR', 'Viewport / DPR')}
            </div>
            <div className="mt-1 text-sm font-bold text-[var(--ink)]">
              {telemetry.viewport} · {telemetry.dpr}x
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--muted)]">
              <Database className="h-3.5 w-3.5 text-violet-400" />
              {tr('JS Heap / DOM', 'JS Heap / DOM')}
            </div>
            <div className="mt-1 text-sm font-bold text-[var(--ink)]">
              {telemetry.heapUsedMb !== null ? `${telemetry.heapUsedMb} MB` : `${telemetry.domNodes} DOM`}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--muted)]">
              <Film className="h-3.5 w-3.5 text-amber-400" />
              {tr('Filmstrip / Proje', 'Filmstrip / Projects')}
            </div>
            <div className="mt-1 text-sm font-bold text-[var(--ink)]">
              {telemetry.filmstripCached} {tr('kare', 'frames')} · {telemetry.projectCount}{' '}
              {tr('proje', 'proj')}
            </div>
          </div>
        </div>
      </section>

      {/* Visual UI Debugger */}
      <section className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Eye className="h-4 w-4 text-[var(--accent)]" />
            <h3 className="text-sm font-bold text-[var(--ink)]">
              {tr('Arayüz & Taşma Denetimi', 'UI & Overflow Inspector')}
            </h3>
          </div>
          <button
            type="button"
            onClick={resetVisualFlags}
            className="flex items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1 text-[11px] font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
          >
            <RotateCcw className="h-3 w-3" />
            {tr('Sıfırla', 'Reset')}
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={toggleWireframe}
            className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
              wireframe
                ? 'border-rose-500/60 bg-rose-500/15 text-rose-300'
                : 'border-[var(--line)] bg-[var(--inset)] text-[var(--ink)]'
            }`}
          >
            {tr('Kutu Sınırları (Wireframe)', 'Wireframe Outlines')}
          </button>
          <button
            type="button"
            onClick={toggleHitboxes}
            className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
              hitboxes
                ? 'border-sky-500/60 bg-sky-500/15 text-sky-300'
                : 'border-[var(--line)] bg-[var(--inset)] text-[var(--ink)]'
            }`}
          >
            {tr('Dokunma Alanları (Hitboxes)', 'Touch Hitboxes')}
          </button>
          <button
            type="button"
            onClick={toggleInstantAnim}
            className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
              instantAnim
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                : 'border-[var(--line)] bg-[var(--inset)] text-[var(--ink)]'
            }`}
          >
            {tr('Anlık Animasyon', 'Instant Animations')}
          </button>
          <button
            type="button"
            onClick={scanHorizontalOverflow}
            className="flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)]"
          >
            <Scan className="h-3.5 w-3.5 text-[var(--accent)]" />
            {tr('Yatay Taşma Tara', 'Scan Horizontal Overflow')}
          </button>
        </div>

        {overflowList !== null && (
          <div className="mt-3 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3 text-xs">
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
      <section className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5">
        <div className="flex items-center gap-2">
          <Server className="h-4 w-4 text-[var(--accent)]" />
          <h3 className="text-sm font-bold text-[var(--ink)]">
            {tr('Sunucu & Önbellek Araçları', 'Server & Cache Tools')}
          </h3>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={serverProbe.loading}
            onClick={() => void runServerProbe()}
            className="flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)] disabled:opacity-50"
          >
            <Server className="h-3.5 w-3.5 text-[var(--accent)]" />
            {serverProbe.loading
              ? tr('Ölçülüyor…', 'Probing…')
              : tr('Sunucu Sağlık & Ping Testi', 'Server Health & Ping')}
          </button>

          <button
            type="button"
            onClick={handleClearFilmstrip}
            className="flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2 text-xs font-semibold text-[var(--ink)] hover:border-amber-500/60"
          >
            <Eraser className="h-3.5 w-3.5 text-amber-400" />
            {tr('Filmstrip Önbelleğini Temizle', 'Clear Filmstrip Cache')}
          </button>

          <button
            type="button"
            onClick={handleClearTempStorage}
            className="flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2 text-xs font-semibold text-[var(--ink)] hover:border-rose-500/60"
          >
            <Trash2 className="h-3.5 w-3.5 text-rose-400" />
            {tr('Geçici Depolamayı Temizle', 'Clear Temp Storage')}
          </button>

          <button
            type="button"
            onClick={() => void handleCopyPrefs()}
            className="flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)]"
          >
            {copiedPrefs ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-[var(--muted)]" />
            )}
            {tr('Ayarlar JSON Kopyala', 'Copy Prefs JSON')}
          </button>
        </div>

        {(serverProbe.health || serverProbe.error) && (
          <div className="mt-3 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3 text-xs">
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
          <p className="mt-3 text-[11px] text-[var(--muted)]">
            {tr('Tarayıcı Depolama:', 'Browser Storage:')} {telemetry.storageUsedMb} MB /{' '}
            {telemetry.storageQuotaMb ?? '—'} MB
          </p>
        )}
      </section>
    </div>
  );
};
