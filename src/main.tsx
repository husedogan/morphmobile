import React from 'react';
import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import {isNativeApp} from './engine/nativeBridge';
import {preloadCaptionFonts} from './engine/textFonts';
import './fonts.css';
import './index.css';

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

class AppErrorBoundary extends React.Component<
  {children: React.ReactNode},
  {hasError: boolean; message: string}
> {
  constructor(props: {children: React.ReactNode}) {
    super(props);
    this.state = {hasError: false, message: ''};
  }
  static getDerivedStateFromError(error: Error) {
    return {hasError: true, message: error?.message || 'Beklenmeyen bir hata oluştu.'};
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-[#09090D] p-6 text-center text-[#F4F4F5]">
          <h1 className="text-base font-bold">Morph bir arayüz hatasıyla karşılaştı</h1>
          <p className="mt-2 max-w-sm text-xs text-[#A1A1AA]">{this.state.message}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded-xl bg-[#8B5CF6] px-4 py-2 text-xs font-semibold text-white"
          >
            Yeniden Yükle
          </button>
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
