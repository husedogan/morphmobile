import {PickedFile} from '../data/models';
import {runLocalFfmpegTool} from './ffmpegOps';

export type ProxyTargetResolution = '480' | '540' | '720';

export interface ProxyRecommendation {
  recommended: boolean;
  reasonTr: string;
  reasonEn: string;
  targetResolution: '480' | '720';
}

const MAX_PROXY_CACHE_ENTRIES = 2;
const proxyUrlCache = new Map<string, {url: string; sizeBytes: number; resolution: string}>();

function normalizeProxyResolution(targetRes: ProxyTargetResolution): '480' | '720' {
  return targetRes === '720' ? '720' : '480';
}

function getFileCacheKey(file: PickedFile, targetRes: ProxyTargetResolution): string {
  const normRes = normalizeProxyResolution(targetRes);
  return `${file.name}::${file.size}::${file.file.lastModified}::${normRes}`;
}

function setProxyCacheEntry(
  key: string,
  entry: {url: string; sizeBytes: number; resolution: string}
): void {
  if (proxyUrlCache.has(key)) {
    proxyUrlCache.delete(key);
  }
  while (proxyUrlCache.size >= MAX_PROXY_CACHE_ENTRIES) {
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
): {url: string; sizeBytes: number; resolution: string} | null {
  const key = getFileCacheKey(file, targetRes);
  const existing = proxyUrlCache.get(key);
  if (!existing) return null;
  // Refresh LRU recency
  proxyUrlCache.delete(key);
  proxyUrlCache.set(key, existing);
  return existing;
}

/**
 * Generates a lightweight 480p or 720p proxy preview video via FFmpeg WASM.
 * The original high-resolution PickedFile is NEVER overwritten and is always used for final export.
 */
export async function generateProxyPreviewUrl(
  file: PickedFile,
  targetRes: ProxyTargetResolution = '480',
  onProgress?: (ratio: number) => void,
  signal?: AbortSignal
): Promise<{url: string; sizeBytes: number; resolution: string}> {
  const normRes = normalizeProxyResolution(targetRes);
  const key = getFileCacheKey(file, normRes);
  const existing = proxyUrlCache.get(key);
  if (existing) {
    proxyUrlCache.delete(key);
    proxyUrlCache.set(key, existing);
    return existing;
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

  const entry = {
    url: URL.createObjectURL(first.blob),
    sizeBytes: first.blob.size,
    resolution: `${normRes}p`,
  };
  setProxyCacheEntry(key, entry);
  return entry;
}
