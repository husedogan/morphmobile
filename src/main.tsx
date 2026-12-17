import React from 'react';
import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import {isDynamicImportFetchError, tryReloadOnceForStaleChunk} from './engine/lazyRetry';
import {isNativeApp} from './engine/nativeBridge';
import {preloadCaptionFonts} from './engine/textFonts';
import {installGlobalAdminErrorListeners, recordAdminError} from './engine/adminErrorLog';
import './fonts.css';
import './index.css';

installGlobalAdminErrorListeners();

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    tryReloadOnceForStaleChunk();
  });
}

// The caption/title faces ship inside the bundle; decode them early so the preview and the
// first canvas-based export never fall back to the Android system font.
preloadCaptionFonts();

if (isNativeApp()) {
  // Never trap bundled Capacitor Android WebView assets behind a Web Service Worker cache.
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .catch(() => {});
  }
  if ('caches' in window) {
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith('workbox-')).map((k) => caches.delete(k)))
      )
      .catch(() => {});
  }
} else {
  const UPDATE_THROTTLE_MS = 5 * 60 * 1000;
  const PERIODIC_UPDATE_MS = 60 * 60 * 1000;
  let lastUpdateCheck = 0;

  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      const checkUpdate = () => {
        const now = Date.now();
        if (now - lastUpdateCheck < UPDATE_THROTTLE_MS) return;
        lastUpdateCheck = now;
        registration.update().catch(() => {});
      };
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') checkUpdate();
      });
      window.setInterval(() => {
        registration.update().catch(() => {});
      }, PERIODIC_UPDATE_MS);
    },
  });
}

/* Roadmap Stage 3D: Theme-aware bilingual (TR/EN) AppErrorBoundary with CSS variable fallbacks */
function resolveErrorBoundaryLang(): 'tr' | 'en' {
  try {
    const raw = window.localStorage.getItem('morph_studio_prefs_v1');
    if (raw) {
      const parsed = JSON.parse(raw) as {lang?: string};
      if (parsed?.lang === 'en') return 'en';
      if (parsed?.lang === 'tr') return 'tr';
    }
  } catch {
    // Ignore storage read failures during crash recovery
  }
  if (typeof document !== 'undefined' && document.documentElement.lang === 'en') return 'en';
  if (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('en')) return 'en';
  return 'tr';
}

class AppErrorBoundary extends React.Component<
  {children: React.ReactNode},
  {hasError: boolean; message: string}
> {
  constructor(props: {children: React.ReactNode}) {
    super(props);
    this.state = {hasError: false, message: ''};
  }
  static getDerivedStateFromError(error: Error) {
    return {hasError: true, message: error?.message || ''};
  }
  componentDidCatch(error: Error, info: React.ErrorInfo) {
    recordAdminError({
      level: 'error',
      source: 'runtime',
      code: 'REACT_BOUNDARY_CRASH',
      engine: 'browser',
      message: error?.message || 'React UI error boundary triggered',
      stack: error?.stack || info?.componentStack || undefined,
    });
    if (isDynamicImportFetchError(error)) {
      tryReloadOnceForStaleChunk();
    }
  }
  render() {
    if (this.state.hasError) {
      const lang = resolveErrorBoundaryLang();
      const fallbackMsg =
        lang === 'tr' ? 'Beklenmeyen bir hata oluştu.' : 'An unexpected error occurred.';
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--paper,#0D1320)] p-6 text-center text-[var(--ink,#F4F7FC)]">
          <div className="w-full max-w-sm rounded-2xl border border-[var(--line,#2A3A52)] bg-[var(--surface,#162033)] p-6 shadow-xl">
            <h1 className="break-normal text-base font-bold text-[var(--ink,#F4F7FC)]">
              {lang === 'tr'
                ? 'Morph bir arayüz hatasıyla karşılaştı'
                : 'Morph encountered a UI error'}
            </h1>
            <p className="mt-2 break-words text-xs leading-relaxed text-[var(--muted,#A6B7CE)]">
              {this.state.message || fallbackMsg}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="morph-accent-btn mt-4 min-h-[42px] rounded-xl bg-[var(--accent-btn-start,#C93059)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink,#FFFFFF)] transition-transform active:scale-[0.98]"
            >
              {lang === 'tr' ? 'Yeniden Yükle' : 'Reload'}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
