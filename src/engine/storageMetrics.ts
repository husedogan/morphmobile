// [UX-06] Real Storage Usage Breakdown (navigator.storage.estimate + Cache API + localStorage)

export interface StorageBreakdownReport {
  usageBytes: number;
  quotaBytes: number;
  usedPercent: number;
  localStorageBytes: number;
  cacheNames: string[];
  estimatedSupported: boolean;
}

export function measureLocalStorageBytes(): number {
  if (typeof localStorage === 'undefined') return 0;
  let total = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      const v = localStorage.getItem(k) ?? '';
      total += (k.length + v.length) * 2;
    }
  } catch {
    return 0;
  }
  return total;
}

export async function collectStorageBreakdown(): Promise<StorageBreakdownReport> {
  const localStorageBytes = measureLocalStorageBytes();
  let usageBytes = localStorageBytes;
  let quotaBytes = 0;
  let estimatedSupported = false;

  try {
    if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.estimate === 'function') {
      const est = await navigator.storage.estimate();
      usageBytes = Math.max(localStorageBytes, est.usage ?? 0);
      quotaBytes = est.quota ?? 0;
      estimatedSupported = true;
    }
  } catch {
    // Fallback to localStorage estimate
  }

  let cacheNames: string[] = [];
  try {
    if (typeof caches !== 'undefined' && typeof caches.keys === 'function') {
      cacheNames = await caches.keys();
    }
  } catch {
    cacheNames = [];
  }

  const usedPercent =
    quotaBytes > 0 ? Math.min(100, Number(((usageBytes / quotaBytes) * 100).toFixed(2))) : 0;

  return {
    usageBytes,
    quotaBytes,
    usedPercent,
    localStorageBytes,
    cacheNames,
    estimatedSupported,
  };
}
