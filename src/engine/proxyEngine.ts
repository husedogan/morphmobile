import {PickedFile} from '../data/models';
import {runLocalFfmpegTool} from './ffmpegOps';
import {openVersionedDb} from './openVersionedDb';

// [Roadmap Stage 4] Multi-Clip Persistent IndexedDB Proxy Cache + Fix '540' -> '480'
export type ProxyTargetResolution = '480' | '720';

export interface ProxyRecommendation {
  recommended: boolean;
  reasonTr: string;
  reasonEn: string;
  targetResolution: '480' | '720';
}

export interface ProxyCacheEntry {
  url: string;
  sizeBytes: number;
  resolution: string;
  persisted?: boolean;
}

interface StoredProxyRecord {
  cacheKey: string;
  resolution: string;
  sizeBytes: number;
  updatedAt: number;
  blob: Blob;
}

const PROXY_IDB_NAME = 'morph_nle_proxy_cache_v1';
const PROXY_IDB_VERSION = 1;
const STORE_PROXIES = 'proxies';
const MAX_RAM_PROXY_CACHE_ENTRIES = 6;
const MAX_IDB_PROXY_ENTRIES = 8;
const MAX_IDB_PROXY_TOTAL_BYTES = 220 * 1024 * 1024; // 220 MB cap across persistent proxies

const proxyUrlCache = new Map<string, ProxyCacheEntry>();

function normalizeProxyResolution(targetRes: ProxyTargetResolution | string): '480' | '720' {
  return targetRes === '720' ? '720' : '480';
}

function getFileCacheKey(file: PickedFile, targetRes: ProxyTargetResolution | string): string {
  const normRes = normalizeProxyResolution(targetRes);
  return `${file.name}::${file.size}::${file.file.lastModified}::${normRes}`;
}

function openProxyDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return openVersionedDb(
    PROXY_IDB_NAME,
    PROXY_IDB_VERSION,
    {
      0: (db) => {
        if (!db.objectStoreNames.contains(STORE_PROXIES)) {
          const store = db.createObjectStore(STORE_PROXIES, {keyPath: 'cacheKey'});
          store.createIndex('updatedAt', 'updatedAt', {unique: false});
        }
      },
    },
    2500
  ).catch(() => null);
}

async function readProxyFromIdb(cacheKey: string): Promise<StoredProxyRecord | null> {
  const db = await openProxyDb();
  if (!db) return null;
  try {
    return await new Promise<StoredProxyRecord | null>((resolve) => {
      const tx = db.transaction(STORE_PROXIES, 'readonly');
      const req = tx.objectStore(STORE_PROXIES).get(cacheKey);
      req.onsuccess = () => resolve((req.result as StoredProxyRecord | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
  } finally {
    db.close();
  }
}

async function writeProxyToIdb(record: StoredProxyRecord): Promise<boolean> {
  if (record.sizeBytes <= 0 || record.sizeBytes > MAX_IDB_PROXY_TOTAL_BYTES) return false;
  const db = await openProxyDb();
  if (!db) return false;
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PROXIES, 'readwrite');
      tx.objectStore(STORE_PROXIES).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Proxy IDB write failed'));
    });

    // Enforce LRU count & total byte cap in IndexedDB
    const all = await new Promise<StoredProxyRecord[]>((resolve) => {
      const tx = db.transaction(STORE_PROXIES, 'readonly');
      const req = tx.objectStore(STORE_PROXIES).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => resolve([]);
    });

    all.sort((a, b) => b.updatedAt - a.updatedAt);
    let keptBytes = 0;
    const keysToEvict: string[] = [];
    all.forEach((item, idx) => {
      if (idx >= MAX_IDB_PROXY_ENTRIES || keptBytes + item.sizeBytes > MAX_IDB_PROXY_TOTAL_BYTES) {
        if (item.cacheKey !== record.cacheKey) {
          keysToEvict.push(item.cacheKey);
        }
      } else {
        keptBytes += item.sizeBytes;
      }
    });

    if (keysToEvict.length > 0) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_PROXIES, 'readwrite');
        const store = tx.objectStore(STORE_PROXIES);
        for (const k of keysToEvict) store.delete(k);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }
    return true;
  } catch {
    return false;
  } finally {
    db.close();
  }
}

function setProxyCacheEntry(key: string, entry: ProxyCacheEntry): void {
  if (proxyUrlCache.has(key)) {
    proxyUrlCache.delete(key);
  }
  while (proxyUrlCache.size >= MAX_RAM_PROXY_CACHE_ENTRIES) {
    const oldestKey = proxyUrlCache.keys().next().value;
    if (oldestKey === undefined) break;
    const oldest = proxyUrlCache.get(oldestKey);
    proxyUrlCache.delete(oldestKey);
    if (oldest?.url) {
      try {
        URL.revokeObjectURL(oldest.url);
      } catch {
        // Ignore revoke errors
      }
    }
  }
  proxyUrlCache.set(key, entry);
}

export function clearProxyCache(): void {
  for (const entry of proxyUrlCache.values()) {
    if (entry?.url) {
      try {
        URL.revokeObjectURL(entry.url);
      } catch {
        // Ignore revoke errors
      }
    }
  }
  proxyUrlCache.clear();
}

export async function clearPersistentProxyCache(): Promise<void> {
  clearProxyCache();
  const db = await openProxyDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_PROXIES, 'readwrite');
      tx.objectStore(STORE_PROXIES).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } finally {
    db.close();
  }
}

export async function getPersistentProxyCacheStats(): Promise<{count: number; totalBytes: number}> {
  const db = await openProxyDb();
  if (!db) return {count: proxyUrlCache.size, totalBytes: 0};
  try {
    const all = await new Promise<StoredProxyRecord[]>((resolve) => {
      const tx = db.transaction(STORE_PROXIES, 'readonly');
      const req = tx.objectStore(STORE_PROXIES).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => resolve([]);
    });
    return {
      count: all.length,
      totalBytes: all.reduce((sum, r) => sum + (r.sizeBytes || 0), 0),
    };
  } finally {
    db.close();
  }
}

/**
 * Evaluates video resolution, file size, and mobile device RAM hints
 * to recommend creating a lightweight 480p/720p proxy for smooth timeline scrubbing.
 */
export function evaluateProxyRecommendation(
  videoWidth: number,
  videoHeight: number,
  fileSizeBytes: number
): ProxyRecommendation {
  const maxEdge = Math.max(videoWidth || 0, videoHeight || 0);
  const deviceMemoryGb =
    typeof navigator !== 'undefined'
      ? Number((navigator as Navigator & {deviceMemory?: number}).deviceMemory || 4)
      : 4;

  const is4k = maxEdge >= 2160;
  const isLarge = fileSizeBytes >= 75 * 1024 * 1024;
  const isLowRamHd = deviceMemoryGb <= 4 && maxEdge >= 1920 && fileSizeBytes >= 35 * 1024 * 1024;

  if (is4k) {
    return {
      recommended: true,
      reasonTr: '4K kaynak algılandı — 480p Proxy akıcı kurgu sağlar (çıktı orijinal kalitede alınır).',
      reasonEn: '4K source detected — 480p Proxy improves scrubbing (final export uses original).',
      targetResolution: '480',
    };
  }
  if (isLarge || isLowRamHd) {
    return {
      recommended: true,
      reasonTr: 'Büyük dosya algılandı — 720p Proxy RAM kullanımını düşürür.',
      reasonEn: 'Large media detected — 720p Proxy lowers mobile memory pressure.',
      targetResolution: '720',
    };
  }
  return {
    recommended: false,
    reasonTr: 'Kaynak çözünürlük doğrudan akıcı önizleme için uygun.',
    reasonEn: 'Source resolution is suitable for direct smooth preview.',
    targetResolution: '480',
  };
}

export function getCachedProxyUrl(
  file: PickedFile,
  targetRes: ProxyTargetResolution = '480'
): ProxyCacheEntry | null {
  const key = getFileCacheKey(file, targetRes);
  const existing = proxyUrlCache.get(key);
  if (!existing) return null;
  // Refresh LRU recency
  proxyUrlCache.delete(key);
  proxyUrlCache.set(key, existing);
  return existing;
}

/**
 * [Roadmap Stage 4] Checks both RAM and persistent IndexedDB proxy cache.
 */
export async function getCachedProxyUrlAsync(
  file: PickedFile,
  targetRes: ProxyTargetResolution = '480'
): Promise<ProxyCacheEntry | null> {
  const mem = getCachedProxyUrl(file, targetRes);
  if (mem) return mem;
  const key = getFileCacheKey(file, targetRes);
  const stored = await readProxyFromIdb(key);
  if (!stored?.blob || stored.blob.size < 1024) return null;
  const entry: ProxyCacheEntry = {
    url: URL.createObjectURL(stored.blob),
    sizeBytes: stored.sizeBytes || stored.blob.size,
    resolution: stored.resolution,
    persisted: true,
  };
  setProxyCacheEntry(key, entry);
  return entry;
}

/**
 * Generates a lightweight 480p or 720p proxy preview video via FFmpeg (native on Android, WASM on Web)
 * and persists it in IndexedDB so multi-clip timelines stay smooth across sessions.
 * The original high-resolution PickedFile is NEVER overwritten and is always used for final export.
 */
export async function generateProxyPreviewUrl(
  file: PickedFile,
  targetRes: ProxyTargetResolution = '480',
  onProgress?: (ratio: number) => void,
  signal?: AbortSignal
): Promise<ProxyCacheEntry> {
  const normRes = normalizeProxyResolution(targetRes);
  const key = getFileCacheKey(file, normRes);
  const cached = await getCachedProxyUrlAsync(file, normRes);
  if (cached) {
    onProgress?.(1);
    return cached;
  }

  const outputs = await runLocalFfmpegTool(
    'video_compress',
    [file],
    {
      resolution: normRes,
      crf: '30',
      preset: 'ultrafast',
    },
    (ratio) => onProgress?.(ratio),
    signal
  );

  const first = outputs[0];
  if (!first?.blob || first.blob.size < 1024) {
    throw new Error('Proxy önizleme oluşturulamadı.');
  }

  const persisted = await writeProxyToIdb({
    cacheKey: key,
    resolution: `${normRes}p`,
    sizeBytes: first.blob.size,
    updatedAt: Date.now(),
    blob: first.blob,
  });

  const entry: ProxyCacheEntry = {
    url: URL.createObjectURL(first.blob),
    sizeBytes: first.blob.size,
    resolution: `${normRes}p`,
    persisted,
  };
  setProxyCacheEntry(key, entry);
  return entry;
}
