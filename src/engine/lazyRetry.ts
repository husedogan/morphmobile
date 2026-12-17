import React, {lazy} from 'react';

const RELOAD_GUARD_KEY = 'morph_lazy_chunk_reload_ts_v1';
const RELOAD_COOLDOWN_MS = 15_000;

export function isDynamicImportFetchError(err: unknown): boolean {
  const msg = String(err instanceof Error ? err.message : err || '').toLowerCase();
  return (
    msg.includes('failed to fetch dynamically imported module') ||
    msg.includes('importing a module script failed') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('loading chunk') ||
    msg.includes('chunkloaderror')
  );
}

export function tryReloadOnceForStaleChunk(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const now = Date.now();
    const prev = Number(window.sessionStorage.getItem(RELOAD_GUARD_KEY) || '0');
    if (Number.isFinite(prev) && now - prev < RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(now));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

export function lazyWithRetry<T extends React.ComponentType<any>>(
  loader: () => Promise<{default: T}>
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    const delays = [0, 350, 900];
    let lastError: unknown;
    for (let i = 0; i < delays.length; i++) {
      if (delays[i] > 0) {
        await new Promise((resolve) => setTimeout(resolve, delays[i]));
      }
      try {
        return await loader();
      } catch (err) {
        lastError = err;
        if (!isDynamicImportFetchError(err)) {
          throw err;
        }
      }
    }
    if (isDynamicImportFetchError(lastError) && tryReloadOnceForStaleChunk()) {
      return await new Promise<{default: T}>(() => {});
    }
    throw lastError;
  });
}
