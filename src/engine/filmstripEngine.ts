/**
 * Real Multi-Frame Filmstrip / Video Thumbnail Engine for Morph Mobile NLE.
 *
 * Renders aspect-preserving, fixed-tile-width, zoom-responsive video frame strips
 * sampled across each clip's `[sourceStart, sourceEnd]` interval with horizontal
 * viewport virtualization and sub-second ("saliselik") frame granularity when zoomed in.
 */

export interface FilmstripSourceDescriptor {
  mediaId: string;
  url: string;
  versionKey: string;
  durationSec: number;
  width: number;
  height: number;
}

export interface FilmstripFrameSlot {
  slotIndex: number;
  leftPx: number;
  widthPx: number;
  targetTimeSec: number;
  quantizedMs: number;
  cacheKey: string;
}

export interface FilmstripLayoutMetrics {
  slotCount: number;
  slotWidthPx: number;
  aspectRatio: number;
}

export interface FilmstripVisiblePlan {
  totalSlots: number;
  slotWidthPx: number;
  slotDurationSec: number;
  visibleSlots: FilmstripFrameSlot[];
}

export interface FilmstripClipSpan {
  id: string;
  sourceStart: number;
  sourceEnd: number;
  isFreezeFrame?: boolean;
  reversed?: boolean;
}

const MAX_CACHE_ENTRIES = 120;
const THUMB_BASE_HEIGHT_PX = 56;
const NOTIFY_DEBOUNCE_MS = 65;
const MAX_RETRY_ATTEMPTS = 3;
const FAILED_RETRY_COOLDOWN_MS = 8000;

let cachedEncodeMime: 'image/webp' | 'image/jpeg' | null = null;

function getBestThumbMime(): 'image/webp' | 'image/jpeg' {
  if (cachedEncodeMime) return cachedEncodeMime;
  try {
    const test = document.createElement('canvas');
    test.width = 4;
    test.height = 4;
    const url = test.toDataURL('image/webp', 0.82);
    cachedEncodeMime = url.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
  } catch {
    cachedEncodeMime = 'image/jpeg';
  }
  return cachedEncodeMime;
}

function getTargetThumbHeightPx(): number {
  const dpr = typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio)
    ? window.devicePixelRatio
    : 2;
  const scale = Math.min(1.75, Math.max(1.25, dpr));
  return Math.round(THUMB_BASE_HEIGHT_PX * scale);
}

/**
 * Draws the current video frame into the thumbnail canvas with center-cover
 * aspect preservation so vertical (9:16) or ultrawide (21:9) videos never stretch.
 */
function drawVideoCoverSharp(
  ctx: CanvasRenderingContext2D,
  vid: HTMLVideoElement,
  dstW: number,
  dstH: number
): void {
  const srcW = vid.videoWidth || dstW;
  const srcH = vid.videoHeight || dstH;
  const srcRatio = srcW / Math.max(1, srcH);
  const dstRatio = dstW / Math.max(1, dstH);

  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;

  if (srcRatio > dstRatio) {
    sw = srcH * dstRatio;
    sx = (srcW - sw) * 0.5;
  } else if (srcRatio < dstRatio) {
    sh = srcW / dstRatio;
    sy = (srcH - sh) * 0.5;
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, dstW, dstH);
  ctx.drawImage(vid, sx, sy, sw, sh, 0, 0, dstW, dstH);
}

const frameCache = new Map<string, string>(); // cacheKey -> JPEG dataUrl (LRU order)
const pendingKeys = new Set<string>();
const failedAttempts = new Map<string, number>();
const failedAt = new Map<string, number>();
const listeners = new Set<() => void>();

interface DecodeJob {
  cacheKey: string;
  mediaId: string;
  url: string;
  versionKey: string;
  timeSec: number;
  aspectRatio: number;
  priority: number; // higher = decoded first
}

const jobQueue: DecodeJob[] = [];
const activeAssetRunners = new Set<string>();
let notifyTimer: ReturnType<typeof setTimeout> | null = null;
let sessionGeneration = 1;

function scheduleNotify(): void {
  if (notifyTimer !== null) return;
  notifyTimer = setTimeout(() => {
    notifyTimer = null;
    for (const cb of Array.from(listeners)) {
      try {
        cb();
      } catch {
        // Ignore subscriber error
      }
    }
  }, NOTIFY_DEBOUNCE_MS);
}

export function subscribeFilmstripUpdates(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/**
 * Quantizes a timestamp to a zoom-responsive millisecond grid.
 * When zoomed in (small `slotDurationSec`), granularity drops to 15–40ms
 * ("saliselik" sub-second frames) so every adjacent tile decodes a distinct frame.
 */
export function quantizeFilmstripTimeMs(
  timeSec: number,
  durationSec = 60,
  slotDurationSec?: number
): number {
  const safeTime = Math.max(0, Number.isFinite(timeSec) ? timeSec : 0);
  const clampedTime =
    Number.isFinite(durationSec) && durationSec > 0.04
      ? Math.min(Math.max(0.015, durationSec - 0.02), safeTime)
      : safeTime;

  let stepMs: number;
  if (Number.isFinite(slotDurationSec) && (slotDurationSec as number) > 0) {
    const sd = slotDurationSec as number;
    if (sd <= 0.045) stepMs = 15;
    else if (sd <= 0.09) stepMs = 25;
    else if (sd <= 0.18) stepMs = 40;
    else if (sd <= 0.4) stepMs = 80;
    else if (sd <= 1.0) stepMs = 120;
    else stepMs = 200;
  } else {
    stepMs = durationSec > 180 ? 200 : durationSec > 60 ? 120 : 80;
  }

  return Math.max(15, Math.round((clampedTime * 1000) / stepMs) * stepMs);
}

export function buildFilmstripCacheKey(versionKey: string, quantizedMs: number): string {
  return `${versionKey}::${quantizedMs}`;
}

export function computeFilmstripLayout(
  clipWidthPx: number,
  laneHeightPx: number,
  aspectRatio = 16 / 9
): FilmstripLayoutMetrics {
  const safeAspect = Number.isFinite(aspectRatio)
    ? Math.max(0.5, Math.min(1.85, aspectRatio))
    : 16 / 9;
  const safeHeight = Math.max(26, laneHeightPx || 48);
  const safeWidth = Math.max(24, clipWidthPx || 64);

  // Fixed aspect-preserving tile width — never stretches horizontally as timeline zooms in
  const slotWidthPx = Math.max(28, Math.min(72, Math.round(safeHeight * safeAspect)));
  const slotCount = Math.max(1, Math.ceil(safeWidth / slotWidthPx));

  return {
    slotCount,
    slotWidthPx,
    aspectRatio: safeAspect,
  };
}

/**
 * Computes ONLY the fixed-width filmstrip slots intersecting the visible horizontal
 * viewport `[visibleStartPx, visibleEndPx]` (plus overscan). Because `slotWidthPx` stays
 * constant as `clipWidthPx` grows on zoom, thumbnails never stretch — instead, additional
 * sub-second ("saliselik") sequential frames pack side-by-side cleanly.
 */
export function computeVisibleClipFilmstripPlan(
  clip: FilmstripClipSpan,
  clipWidthPx: number,
  laneHeightPx: number,
  source: Pick<FilmstripSourceDescriptor, 'versionKey' | 'durationSec' | 'width' | 'height'>,
  visibleStartPx = 0,
  visibleEndPx = clipWidthPx,
  overscanPx = 220
): FilmstripVisiblePlan {
  const aspectRatio =
    source.width > 0 && source.height > 0 ? source.width / source.height : 16 / 9;
  const {slotCount: totalSlots, slotWidthPx} = computeFilmstripLayout(
    clipWidthPx,
    laneHeightPx,
    aspectRatio
  );

  const rawStart = Math.max(0, Number.isFinite(clip.sourceStart) ? clip.sourceStart : 0);
  const rawEnd = Math.max(
    rawStart + 0.06,
    Number.isFinite(clip.sourceEnd) ? clip.sourceEnd : rawStart + 1
  );
  const span = rawEnd - rawStart;
  const slotDurationSec = span / Math.max(1, totalSlots);

  const safeStartPx = Math.max(0, visibleStartPx - overscanPx);
  const safeEndPx = Math.min(clipWidthPx, visibleEndPx + overscanPx);

  if (safeEndPx <= 0 || safeStartPx >= clipWidthPx) {
    return {
      totalSlots,
      slotWidthPx,
      slotDurationSec,
      visibleSlots: [],
    };
  }

  const firstIdx = Math.max(0, Math.floor(safeStartPx / slotWidthPx));
  const lastIdx = Math.min(totalSlots - 1, Math.ceil(safeEndPx / slotWidthPx));
  const visibleSlots: FilmstripFrameSlot[] = [];

  for (let i = firstIdx; i <= lastIdx; i++) {
    const leftPx = i * slotWidthPx;
    const frac = totalSlots === 1 ? 0.5 : (i + 0.5) / totalSlots;
    const targetTimeSec = clip.isFreezeFrame
      ? rawStart
      : clip.reversed
        ? rawEnd - frac * span
        : rawStart + frac * span;
    const quantizedMs = quantizeFilmstripTimeMs(
      targetTimeSec,
      source.durationSec || rawEnd,
      slotDurationSec
    );
    visibleSlots.push({
      slotIndex: i,
      leftPx,
      widthPx: slotWidthPx,
      targetTimeSec,
      quantizedMs,
      cacheKey: buildFilmstripCacheKey(source.versionKey, quantizedMs),
    });
  }

  return {
    totalSlots,
    slotWidthPx,
    slotDurationSec,
    visibleSlots,
  };
}

/**
 * Legacy helper returning all slots (capped safely if called without viewport bounds).
 */
export function computeClipFilmstripPlan(
  clip: FilmstripClipSpan,
  clipWidthPx: number,
  laneHeightPx: number,
  source: Pick<FilmstripSourceDescriptor, 'versionKey' | 'durationSec' | 'width' | 'height'>
): FilmstripFrameSlot[] {
  return computeVisibleClipFilmstripPlan(
    clip,
    clipWidthPx,
    laneHeightPx,
    source,
    0,
    Math.min(clipWidthPx, 4000),
    0
  ).visibleSlots;
}

export function getCachedFilmstripFrame(cacheKey: string): string | undefined {
  const hit = frameCache.get(cacheKey);
  if (!hit) return undefined;
  // Refresh LRU position
  frameCache.delete(cacheKey);
  frameCache.set(cacheKey, hit);
  return hit;
}

/**
 * Returns the closest cached frame for the same asset version within `maxDeltaMs`
 * ONLY as a temporary placeholder while the exact frame timestamp is still decoding.
 */
export function getNearestCachedFilmstripFrame(
  versionKey: string,
  quantizedMs: number,
  maxDeltaMs = 1500,
  minMs?: number,
  maxMs?: number
): string | undefined {
  const prefix = `${versionKey}::`;
  let bestDist = Infinity;
  let bestUrl: string | undefined;
  for (const [k, url] of frameCache.entries()) {
    if (!k.startsWith(prefix)) continue;
    const ts = parseInt(k.slice(prefix.length), 10);
    if (!Number.isFinite(ts)) continue;
    if (minMs !== undefined && ts < minMs) continue;
    if (maxMs !== undefined && ts > maxMs) continue;
    const dist = Math.abs(ts - quantizedMs);
    if (dist < bestDist && dist <= maxDeltaMs) {
      bestDist = dist;
      bestUrl = url;
    }
  }
  return bestUrl;
}

function setCachedFrame(cacheKey: string, dataUrl: string): void {
  if (frameCache.has(cacheKey)) {
    frameCache.delete(cacheKey);
  }
  frameCache.set(cacheKey, dataUrl);
  while (frameCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = frameCache.keys().next().value;
    if (!oldestKey) break;
    frameCache.delete(oldestKey);
  }
}

export function requestFilmstripFrames(
  source: FilmstripSourceDescriptor,
  slots: ReadonlyArray<FilmstripFrameSlot>,
  priorityBase = 10,
  viewportCenterPx?: number
): void {
  if (typeof document === 'undefined' || !source.url || slots.length === 0) return;
  const aspectRatio =
    source.width > 0 && source.height > 0
      ? Math.max(0.5, Math.min(1.85, source.width / source.height))
      : 16 / 9;

  const now = Date.now();
  const activeKeySet = new Set(slots.map((s) => s.cacheKey));
  const centerIdx = (slots.length - 1) / 2;

  const computeSlotPriority = (slot: FilmstripFrameSlot, idx: number): number => {
    const distSlots =
      viewportCenterPx !== undefined && Number.isFinite(viewportCenterPx)
        ? Math.abs(slot.leftPx + slot.widthPx * 0.5 - viewportCenterPx) / Math.max(1, slot.widthPx)
        : Math.abs(idx - centerIdx);
    const centerBoost = Math.max(0, 20 - Math.round(distSlots * 2));
    return priorityBase + centerBoost + (idx === 0 || idx === slots.length - 1 ? 2 : 0);
  };

  const slotPriorityByKey = new Map<string, number>();
  for (let i = 0; i < slots.length; i++) {
    slotPriorityByKey.set(slots[i].cacheKey, computeSlotPriority(slots[i], i));
  }

  // Re-prioritize already-queued jobs for this asset so viewport-center slots always decode first,
  // and prune stale off-screen jobs when the queue grows.
  const shouldPruneStale = jobQueue.length > 48;
  for (let i = jobQueue.length - 1; i >= 0; i--) {
    const qJob = jobQueue[i];
    if (qJob.versionKey !== source.versionKey) continue;
    const nextPrio = slotPriorityByKey.get(qJob.cacheKey);
    if (nextPrio !== undefined) {
      qJob.priority = Math.max(qJob.priority, nextPrio);
    } else if (shouldPruneStale && !activeKeySet.has(qJob.cacheKey)) {
      pendingKeys.delete(qJob.cacheKey);
      jobQueue.splice(i, 1);
    } else {
      // Demote off-screen queued jobs so newly visible center tiles never wait behind them
      qJob.priority = Math.min(qJob.priority, Math.max(1, priorityBase - 4));
    }
  }

  let added = false;
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    if (frameCache.has(slot.cacheKey) || pendingKeys.has(slot.cacheKey)) {
      continue;
    }
    const attempts = failedAttempts.get(slot.cacheKey) || 0;
    if (attempts >= MAX_RETRY_ATTEMPTS) {
      const lastFail = failedAt.get(slot.cacheKey) || 0;
      if (now - lastFail < FAILED_RETRY_COOLDOWN_MS) {
        continue;
      }
      // Cooldown elapsed for a still-visible slot: allow fresh retry so tiles never stay permanently black
      failedAttempts.set(slot.cacheKey, Math.max(0, MAX_RETRY_ATTEMPTS - 1));
    }
    pendingKeys.add(slot.cacheKey);
    jobQueue.push({
      cacheKey: slot.cacheKey,
      mediaId: source.mediaId,
      url: source.url,
      versionKey: source.versionKey,
      timeSec: slot.quantizedMs / 1000,
      aspectRatio,
      priority: slotPriorityByKey.get(slot.cacheKey) ?? priorityBase,
    });
    added = true;
  }

  if (added) {
    void processAssetQueue(source.versionKey);
  }
}

const MAX_CONCURRENT_RUNNERS = 1;
let filmstripDecodingPaused = false;

export function setFilmstripDecodingPaused(paused: boolean): void {
  const prev = filmstripDecodingPaused;
  filmstripDecodingPaused = paused;
  if (prev && !paused && jobQueue.length > 0 && activeAssetRunners.size < MAX_CONCURRENT_RUNNERS) {
    const nextJob = jobQueue.find((j) => !activeAssetRunners.has(j.versionKey));
    if (nextJob) {
      void processAssetQueue(nextJob.versionKey);
    }
  }
}

async function processAssetQueue(versionKey: string): Promise<void> {
  if (typeof document === 'undefined' || filmstripDecodingPaused || activeAssetRunners.has(versionKey)) return;
  if (activeAssetRunners.size >= MAX_CONCURRENT_RUNNERS) return;
  activeAssetRunners.add(versionKey);
  const myGen = sessionGeneration;

  let vid: HTMLVideoElement | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let loadedUrl = '';

  const disposeVideo = () => {
    if (vid) {
      try {
        vid.pause();
        vid.removeAttribute('src');
        vid.load();
      } catch {
        // Ignore cleanup errors
      }
      vid = null;
    }
    canvas = null;
  };

  try {
    while (sessionGeneration === myGen && !filmstripDecodingPaused) {
      // Find highest-priority queued job for this asset version
      let bestIdx = -1;
      let bestPrio = -Infinity;
      for (let i = 0; i < jobQueue.length; i++) {
        if (jobQueue[i].versionKey === versionKey && jobQueue[i].priority > bestPrio) {
          bestPrio = jobQueue[i].priority;
          bestIdx = i;
        }
      }
      if (bestIdx === -1) break;

      const [job] = jobQueue.splice(bestIdx, 1);
      if (frameCache.has(job.cacheKey)) {
        pendingKeys.delete(job.cacheKey);
        continue;
      }

      if (!vid || loadedUrl !== job.url) {
        disposeVideo();
        vid = document.createElement('video');
        vid.src = job.url;
        vid.muted = true;
        vid.playsInline = true;
        vid.preload = 'metadata';
        loadedUrl = job.url;

        await new Promise<void>((resolve) => {
          if (!vid) {
            resolve();
            return;
          }
          const v = vid;
          let settled = false;
          const cleanup = () => {
            v.removeEventListener('loadedmetadata', done);
            v.removeEventListener('loadeddata', done);
            v.removeEventListener('error', done);
            clearTimeout(timer);
          };
          const done = () => {
            if (settled) return;
            settled = true;
            cleanup();
            resolve();
          };
          const timer = setTimeout(done, 2600);
          v.addEventListener('loadedmetadata', done, {once: true});
          v.addEventListener('loadeddata', done, {once: true});
          v.addEventListener('error', done, {once: true});
        });
      }

      if (sessionGeneration !== myGen) break;

      if (!vid || !Number.isFinite(vid.duration) || vid.duration <= 0 || vid.videoWidth <= 0) {
        pendingKeys.delete(job.cacheKey);
        failedAttempts.set(job.cacheKey, (failedAttempts.get(job.cacheKey) || 0) + 1);
        continue;
      }

      if (!canvas) {
        const naturalAspect =
          vid.videoWidth > 0 && vid.videoHeight > 0
            ? Math.max(0.5, Math.min(1.85, vid.videoWidth / vid.videoHeight))
            : job.aspectRatio;
        const targetH = getTargetThumbHeightPx();
        canvas = document.createElement('canvas');
        canvas.height = targetH;
        canvas.width = Math.max(72, Math.min(280, Math.round(targetH * naturalAspect)));
      }

      const safeTarget = Math.min(
        Math.max(0.015, vid.duration - 0.02),
        Math.max(0.015, job.timeSec)
      );
      const attemptCount = failedAttempts.get(job.cacheKey) || 0;
      // Long (1h+) videos take significantly longer to seek on mobile WebView decoders
      const seekTimeoutMs =
        vid.duration > 1800 ? 2200 : vid.duration > 600 ? 1850 : vid.duration > 120 ? 1100 : 650;
      let requeued = false;

      try {
        vid.currentTime = attemptCount > 0 ? Math.min(vid.duration - 0.02, safeTarget + 0.12 * attemptCount) : safeTarget;
        let didSeek = false;
        await new Promise<void>((resolve) => {
          if (!vid) {
            resolve();
            return;
          }
          const onSeeked = () => {
            didSeek = true;
            resolve();
          };
          vid.addEventListener('seeked', onSeeked, {once: true});
          setTimeout(() => {
            vid?.removeEventListener('seeked', onSeeked);
            resolve();
          }, seekTimeoutMs);
        });

        // Wait one decoded video/render frame after seeked so Android WebView/Chrome
        // does not capture a stale or partially decoded intermediate frame.
        if (vid && typeof (vid as HTMLVideoElement & {requestVideoFrameCallback?: (cb: () => void) => number}).requestVideoFrameCallback === 'function') {
          await new Promise<void>((resolve) => {
            let done = false;
            const finish = () => {
              if (done) return;
              done = true;
              resolve();
            };
            try {
              (vid as HTMLVideoElement & {requestVideoFrameCallback: (cb: () => void) => number}).requestVideoFrameCallback(finish);
            } catch {
              finish();
            }
            setTimeout(finish, 120);
          });
        } else if (typeof requestAnimationFrame === 'function') {
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        }

        if (sessionGeneration !== myGen) break;
        const ctx = canvas.getContext('2d', {willReadFrequently: true});
        if (ctx && didSeek && !vid.seeking && vid.readyState >= 2) {
          drawVideoCoverSharp(ctx, vid, canvas.width, canvas.height);
          // BUG 7: Guard against committing a pure-black decoder glitch frame on long files
          let isPureBlack = false;
          if (job.timeSec > 0.5 && attemptCount < MAX_RETRY_ATTEMPTS - 1) {
            try {
              const sample = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
              const step = Math.max(4, Math.floor(sample.length / 64)) * 4;
              let maxLuma = 0;
              for (let p = 0; p < sample.length; p += step) {
                const luma = sample[p] + sample[p + 1] + sample[p + 2];
                if (luma > maxLuma) maxLuma = luma;
                if (maxLuma > 18) break;
              }
              isPureBlack = maxLuma <= 12;
            } catch {
              isPureBlack = false;
            }
          }
          if (isPureBlack) {
            const nextAttempts = attemptCount + 1;
            failedAttempts.set(job.cacheKey, nextAttempts);
            failedAt.set(job.cacheKey, Date.now());
            // Re-queue with modest penalty so retries don't starve behind off-screen tiles
            if (nextAttempts < MAX_RETRY_ATTEMPTS) {
              jobQueue.push({...job, priority: Math.max(1, job.priority - 3)});
              requeued = true;
            }
          } else {
            const dataUrl = canvas.toDataURL(getBestThumbMime(), 0.82);
            setCachedFrame(job.cacheKey, dataUrl);
            failedAttempts.delete(job.cacheKey);
            failedAt.delete(job.cacheKey);
            scheduleNotify();
          }
        } else {
          const nextAttempts = attemptCount + 1;
          failedAttempts.set(job.cacheKey, nextAttempts);
          failedAt.set(job.cacheKey, Date.now());
          if (nextAttempts < MAX_RETRY_ATTEMPTS) {
            jobQueue.push({...job, priority: Math.max(1, job.priority - 3)});
            requeued = true;
          }
        }
      } catch {
        const nextAttempts = (failedAttempts.get(job.cacheKey) || 0) + 1;
        failedAttempts.set(job.cacheKey, nextAttempts);
        failedAt.set(job.cacheKey, Date.now());
      } finally {
        if (!requeued) {
          pendingKeys.delete(job.cacheKey);
        }
      }

      // Yield cleanly back to browser main thread between frame seeks
      await new Promise<void>((resolve) => setTimeout(resolve, 4));
    }
  } finally {
    disposeVideo();
    activeAssetRunners.delete(versionKey);
    const nextJob = jobQueue.find((j) => !activeAssetRunners.has(j.versionKey));
    if (nextJob && activeAssetRunners.size < MAX_CONCURRENT_RUNNERS) {
      void processAssetQueue(nextJob.versionKey);
    }
  }
}

export function getFilmstripCacheStats(): {
  cachedFrames: number;
  pendingJobs: number;
  activeRunners: number;
} {
  return {
    cachedFrames: frameCache.size,
    pendingJobs: jobQueue.length,
    activeRunners: activeAssetRunners.size,
  };
}

export function invalidateFilmstripAsset(versionKey?: string): void {
  if (!versionKey) {
    clearFilmstripCache();
    return;
  }
  const prefix = `${versionKey}::`;
  for (const k of Array.from(frameCache.keys())) {
    if (k.startsWith(prefix)) frameCache.delete(k);
  }
  for (const k of Array.from(pendingKeys)) {
    if (k.startsWith(prefix)) pendingKeys.delete(k);
  }
  for (const k of Array.from(failedAttempts.keys())) {
    if (k.startsWith(prefix)) failedAttempts.delete(k);
  }
  for (const k of Array.from(failedAt.keys())) {
    if (k.startsWith(prefix)) failedAt.delete(k);
  }
  for (let i = jobQueue.length - 1; i >= 0; i--) {
    if (jobQueue[i].versionKey === versionKey) {
      jobQueue.splice(i, 1);
    }
  }
  scheduleNotify();
}

export function clearFilmstripCache(): void {
  sessionGeneration++;
  jobQueue.length = 0;
  pendingKeys.clear();
  failedAttempts.clear();
  failedAt.clear();
  frameCache.clear();
  if (notifyTimer !== null) {
    clearTimeout(notifyTimer);
    notifyTimer = null;
  }
}
