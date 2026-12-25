// [Roadmap 1.8 & 3C] Persistent background download queue store that survives LinkDownloaderPro unmount
import {Prefs} from '../data/models';
import {
  DownloadQueueItem,
  loadDownloadHistory,
  loadDownloadQueue,
  saveDownloadQueue,
} from './linkMetadata';
import {checkQueueChargeWifiSchedule} from './linkDownloader';
import {isWithinScheduleWindow} from './urlBatchGenerator';

export interface QueueItemLiveProgress {
  percent: number;
  speedBps?: number;
  phase?: string;
  stepText?: string;
  bytesLoaded?: number;
  bytesTotal?: number;
  retryCount?: number;
  maxRetries?: number;
  retryInSec?: number;
}

export interface PersistentQueueItem extends DownloadQueueItem {
  percent?: number;
  speedBps?: number;
  phase?: string;
  stepText?: string;
  bytesLoaded?: number;
  bytesTotal?: number;
  retryCount?: number;
  maxRetries?: number;
  retryInSec?: number;
  thumbnail?: string;
  durationSec?: number;
  skippedDuplicate?: boolean;
  mirrorUrls?: string[];
}

export interface DownloadQueueSnapshot {
  items: PersistentQueueItem[];
  running: boolean;
  paused: boolean;
  concurrency: 1 | 2 | 3;
  scheduleNotice: string | null;
  activeItemIds: string[];
}

export interface QueueSummaryStats {
  total: number;
  selected: number;
  pending: number;
  active: number;
  done: number;
  failed: number;
  overallPct: number;
  totalSpeedBps: number;
}

export type QueueTaskRunner = (
  item: PersistentQueueItem,
  reportProgress: (patch: Partial<QueueItemLiveProgress>) => void
) => Promise<void>;

type QueueListener = () => void;

const listeners = new Set<QueueListener>();

const MAX_TRANSIENT_RETRIES = 2;
const TRANSIENT_RETRY_DELAYS_MS = [2000, 5000];

let state: DownloadQueueSnapshot = {
  items: loadDownloadQueue().map((item) =>
    item.status === 'downloading'
      ? {...item, status: 'pending' as const}
      : {...item}
  ),
  running: false,
  paused: false,
  concurrency: 2,
  scheduleNotice: null,
  activeItemIds: [],
};

let stoppedFlag = false;
let pausedFlag = false;
let activeCancelCallback: (() => void) | null = null;
let activeAttemptedIds: Set<string> | null = null;
const itemAbortControllers = new Map<string, AbortController>();
const cancelledItemIds = new Set<string>();
const inFlightItemTokens = new Map<string, number>();
const inFlightItemPromises = new Map<string, Promise<void>>();
const cancelledRunTokens = new Set<number>();
let nextItemRunToken = 1;

function emit(): void {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // Never let a subscriber break the background worker loop
    }
  }
}

function persistItems(items: PersistentQueueItem[]): void {
  // K-3: Never persist raw session cookies in plaintext localStorage queue storage.
  // Cookies remain strictly in-memory on active queue items for the current session.
  const clean: DownloadQueueItem[] = items.map((it) => ({
    id: it.id,
    url: it.url,
    title: it.title,
    format: it.format,
    quality: it.quality,
    selected: it.selected,
    status: it.status,
    error: it.error,
    referer: it.referer,
    origin: it.origin,
    userAgent: it.userAgent,
    isHls: it.isHls,
    audioUrl: it.audioUrl,
    pairedAudioUrl: it.pairedAudioUrl,
    mirrorUrls: it.mirrorUrls,
  }));
  saveDownloadQueue(clean);
}

function updateState(patch: Partial<DownloadQueueSnapshot>, shouldPersist = false): void {
  state = {...state, ...patch};
  if (shouldPersist && patch.items) {
    persistItems(patch.items);
  }
  emit();
}

export function getDownloadQueueSnapshot(): DownloadQueueSnapshot {
  return state;
}

export function subscribeDownloadQueue(listener: QueueListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function computeQueueSummary(snap: DownloadQueueSnapshot): QueueSummaryStats {
  const items = snap.items;
  let selected = 0;
  let pending = 0;
  let active = 0;
  let done = 0;
  let failed = 0;
  let totalSpeedBps = 0;
  let pctSum = 0;
  let pctTargetCount = 0;

  for (const it of items) {
    if (it.selected) selected += 1;
    if (it.status === 'done') {
      done += 1;
      if (it.selected || snap.running) {
        pctSum += 100;
        pctTargetCount += 1;
      }
    } else if (it.status === 'downloading') {
      active += 1;
      pctSum += Math.max(0, Math.min(99, it.percent ?? 0));
      pctTargetCount += 1;
      if (it.speedBps && it.speedBps > 0) totalSpeedBps += it.speedBps;
    } else if (it.status === 'error') {
      failed += 1;
      if (it.selected) {
        pctTargetCount += 1;
      }
    } else {
      pending += 1;
      if (it.selected) {
        pctTargetCount += 1;
      }
    }
  }

  const overallPct = pctTargetCount > 0 ? Math.min(100, Math.round(pctSum / pctTargetCount)) : 0;
  return {
    total: items.length,
    selected,
    pending,
    active,
    done,
    failed,
    overallPct,
    totalSpeedBps,
  };
}

export function isTransientQueueError(message: string | undefined): boolean {
  const s = (message || '').toLowerCase();
  if (!s) return false;
  if (
    /cancelled|iptal|\b401\b|\b403\b|\b404\b|\b410\b|forbidden|not found|debrid|drm|cloudflare|desteklenmiyor|unsupported|geçersiz|invalid url|sessiz video/.test(
      s
    )
  ) {
    return false;
  }
  return /\b429\b|\b502\b|\b503\b|\b504\b|\b500\b|too many requests|rate[- ]?limit|hız sınırı|timeout|timed out|zaman aşımı|network|bağlantı|failed to fetch|econnreset|etimedout|eai_again|socket|offline|geçici|temporarily|reset by peer/.test(
    s
  );
}

export function setQueueConcurrencyPref(n: 1 | 2 | 3): void {
  if (state.concurrency === n) return;
  updateState({concurrency: n});
}

export function dismissQueueScheduleNotice(): void {
  if (!state.scheduleNotice) return;
  updateState({scheduleNotice: null});
}

export function setQueueItems(
  updater: PersistentQueueItem[] | ((prev: PersistentQueueItem[]) => PersistentQueueItem[])
): void {
  const next = typeof updater === 'function' ? updater(state.items) : updater;
  updateState({items: next}, true);
}

export function addQueueItems(newItems: PersistentQueueItem[]): number {
  if (newItems.length === 0) return 0;
  const existingKeys = new Set(state.items.map((q) => normalizeUrlForDuplicateCheck(q.url)));
  const filtered = newItems.filter((it) => {
    const key = normalizeUrlForDuplicateCheck(it.url);
    if (!key || existingKeys.has(key)) return false;
    existingKeys.add(key);
    return true;
  });
  if (filtered.length === 0) return 0;
  updateState({items: [...state.items, ...filtered]}, true);
  return filtered.length;
}

export function registerQueueItemAbort(id: string, ctrl: AbortController): () => void {
  itemAbortControllers.set(id, ctrl);
  return () => {
    if (itemAbortControllers.get(id) === ctrl) {
      itemAbortControllers.delete(id);
    }
  };
}

export function cancelQueueItem(id: string): void {
  cancelledItemIds.add(id);
  const activeRunToken = inFlightItemTokens.get(id);
  if (activeRunToken !== undefined) {
    cancelledRunTokens.add(activeRunToken);
  }
  const ctrl = itemAbortControllers.get(id);
  if (ctrl) {
    try {
      ctrl.abort();
    } catch {
      // ignore
    }
    itemAbortControllers.delete(id);
  }
  updateState(
    {
      items: state.items.map((q) =>
        q.id === id && q.status === 'downloading'
          ? {
              ...q,
              status: 'pending' as const,
              percent: undefined,
              speedBps: undefined,
              phase: undefined,
              stepText: undefined,
              bytesLoaded: undefined,
              bytesTotal: undefined,
              retryCount: undefined,
              maxRetries: undefined,
              retryInSec: undefined,
              error: undefined,
            }
          : q
      ),
      activeItemIds: state.activeItemIds.filter((x) => x !== id),
    },
    true
  );
}

export function removeQueueItem(id: string): void {
  if (itemAbortControllers.has(id) || state.activeItemIds.includes(id)) {
    cancelQueueItem(id);
  }
  activeAttemptedIds?.delete(id);
  updateState(
    {
      items: state.items.filter((q) => q.id !== id),
      activeItemIds: state.activeItemIds.filter((x) => x !== id),
    },
    true
  );
}

export function clearCompletedQueueItems(): void {
  const remaining = state.items.filter((q) => q.status !== 'done');
  if (remaining.length === state.items.length) return;
  updateState({items: remaining}, true);
}

export function toggleQueueItemSelected(id: string): void {
  updateState(
    {
      items: state.items.map((q) => (q.id === id ? {...q, selected: !q.selected} : q)),
    },
    true
  );
}

export function setAllQueueItemsSelected(selected: boolean): void {
  updateState(
    {
      items: state.items.map((q) => ({...q, selected})),
    },
    true
  );
}

export function moveQueueItem(id: string, direction: 'up' | 'down'): void {
  const idx = state.items.findIndex((q) => q.id === id);
  if (idx < 0) return;
  const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= state.items.length) return;
  const next = [...state.items];
  const [moved] = next.splice(idx, 1);
  next.splice(targetIdx, 0, moved);
  updateState({items: next}, true);
}

export function toggleQueueItemMode(
  id: string,
  defaultVideoQuality = '720p',
  defaultAudioQuality = 'mp3_320'
): void {
  updateState(
    {
      items: state.items.map((q) => {
        if (q.id !== id || q.status === 'downloading') return q;
        const nextFormat: 'video' | 'audio' = q.format === 'audio' ? 'video' : 'audio';
        const nextQuality = nextFormat === 'audio' ? defaultAudioQuality : defaultVideoQuality;
        return {...q, format: nextFormat, quality: nextQuality};
      }),
    },
    true
  );
}

export function retryQueueItem(id: string): void {
  cancelledItemIds.delete(id);
  activeAttemptedIds?.delete(id);
  updateState(
    {
      items: state.items.map((q) =>
        q.id === id && q.status !== 'downloading'
          ? {
              ...q,
              status: 'pending' as const,
              error: undefined,
              percent: undefined,
              speedBps: undefined,
              phase: undefined,
              stepText: undefined,
              bytesLoaded: undefined,
              bytesTotal: undefined,
              retryCount: undefined,
              maxRetries: undefined,
              retryInSec: undefined,
              selected: true,
            }
          : q
      ),
    },
    true
  );
}

export function retryFailedQueueItems(): void {
  const failedIds = state.items.filter((q) => q.status === 'error').map((q) => q.id);
  for (const id of failedIds) {
    cancelledItemIds.delete(id);
    activeAttemptedIds?.delete(id);
  }
  updateState(
    {
      items: state.items.map((q) =>
        q.status === 'error'
          ? {
              ...q,
              status: 'pending' as const,
              error: undefined,
              percent: undefined,
              speedBps: undefined,
              phase: undefined,
              stepText: undefined,
              bytesLoaded: undefined,
              bytesTotal: undefined,
              retryCount: undefined,
              maxRetries: undefined,
              retryInSec: undefined,
              selected: true,
            }
          : q
      ),
    },
    true
  );
}

export function updateQueueItemProgress(id: string, patch: Partial<QueueItemLiveProgress>): void {
  let changed = false;
  const next = state.items.map((q) => {
    if (q.id !== id) return q;
    changed = true;
    return {
      ...q,
      percent: patch.percent !== undefined ? Math.max(0, Math.min(100, Math.round(patch.percent))) : q.percent,
      speedBps: patch.speedBps !== undefined ? patch.speedBps : q.speedBps,
      phase: patch.phase !== undefined ? patch.phase : q.phase,
      stepText: patch.stepText !== undefined ? patch.stepText : q.stepText,
      bytesLoaded: patch.bytesLoaded !== undefined ? patch.bytesLoaded : q.bytesLoaded,
      bytesTotal: patch.bytesTotal !== undefined ? patch.bytesTotal : q.bytesTotal,
      retryCount: patch.retryCount !== undefined ? patch.retryCount : q.retryCount,
      maxRetries: patch.maxRetries !== undefined ? patch.maxRetries : q.maxRetries,
      retryInSec: patch.retryInSec !== undefined ? patch.retryInSec : q.retryInSec,
    };
  });
  if (changed) {
    updateState({items: next}, false);
  }
}

export function reportQueueItemEngineProgress(
  id: string,
  progress: number,
  step?: string,
  meta?: {
    phase?: string;
    speedBps?: number;
    bytesLoaded?: number;
    bytesTotal?: number;
  }
): void {
  const current = state.items.find((q) => q.id === id);
  if (!current || current.status !== 'downloading') return;
  const incomingPct =
    Number.isFinite(progress) && progress >= 0 ? Math.min(99, Math.max(1, Math.round(progress * 100))) : undefined;
  const nextPct =
    incomingPct !== undefined
      ? Math.max(current.percent ?? 0, incomingPct)
      : current.percent;
  updateQueueItemProgress(id, {
    percent: nextPct,
    phase: meta?.phase ?? current.phase,
    stepText: step?.trim() || current.stepText,
    speedBps: meta?.speedBps && meta.speedBps > 0 ? meta.speedBps : current.speedBps,
    bytesLoaded: meta?.bytesLoaded && meta.bytesLoaded > 0 ? meta.bytesLoaded : current.bytesLoaded,
    bytesTotal: meta?.bytesTotal && meta.bytesTotal > 0 ? meta.bytesTotal : current.bytesTotal,
    retryInSec: undefined,
  });
}

// Graceful pause: active downloads finish cleanly while pending items wait until resumed.
export function pauseQueue(): void {
  if (!state.running) return;
  pausedFlag = true;
  updateState({paused: true});
}

export function resumeQueue(): void {
  if (!state.running) return;
  pausedFlag = false;
  updateState({paused: false});
}

export function toggleQueuePause(): void {
  if (pausedFlag) {
    resumeQueue();
  } else {
    pauseQueue();
  }
}

export function stopQueue(onCancel?: () => void): void {
  stoppedFlag = true;
  pausedFlag = false;
  updateState({paused: false, scheduleNotice: null});
  for (const ctrl of itemAbortControllers.values()) {
    try {
      ctrl.abort();
    } catch {
      // ignore
    }
  }
  itemAbortControllers.clear();
  try {
    onCancel?.();
  } catch {
    // ignore
  }
  try {
    activeCancelCallback?.();
  } catch {
    // ignore
  }
}

export function clearQueue(onCancel?: () => void): void {
  if (state.running) {
    stopQueue(onCancel);
  }
  activeAttemptedIds?.clear();
  cancelledItemIds.clear();
  updateState({items: [], activeItemIds: [], scheduleNotice: null}, true);
}

export function normalizeUrlForDuplicateCheck(raw: string): string {
  try {
    const u = new URL(raw.trim());
    u.hash = '';
    const protocol = u.protocol.toLowerCase();
    const host = u.hostname.replace(/^www\./i, '').toLowerCase();
    // Normalize YouTube watch / youtu.be video IDs
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\/+/, '').split('/')[0];
      if (id) return `yt:${id}`;
    }
    if (host.includes('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v) return `yt:${v}`;
    }
    const sortedParams = [...u.searchParams.entries()]
      .sort(([ak, av], [bk, bv]) => ak.localeCompare(bk) || av.localeCompare(bv))
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join('&');
    const path = u.pathname.replace(/\/+$/, '');
    const query = sortedParams ? `?${sortedParams}` : '';
    return `${protocol}//${host}${path}${query}`.toLowerCase();
  } catch {
    return raw.trim().toLowerCase();
  }
}

export function isUrlInDownloadHistory(url: string): boolean {
  const norm = normalizeUrlForDuplicateCheck(url);
  if (!norm) return false;
  const hist = loadDownloadHistory();
  return hist.some((h) => h.status === 'completed' && normalizeUrlForDuplicateCheck(h.url) === norm);
}

async function waitInterruptibleRetry(
  itemId: string,
  delayMs: number,
  retryIndex: number,
  maxRetries: number,
  lang: 'tr' | 'en'
): Promise<boolean> {
  const totalSec = Math.max(1, Math.ceil(delayMs / 1000));
  for (let sec = totalSec; sec > 0; sec -= 1) {
    if (stoppedFlag || cancelledItemIds.has(itemId)) return false;
    updateQueueItemProgress(itemId, {
      phase: 'retrying',
      retryCount: retryIndex,
      maxRetries,
      retryInSec: sec,
      speedBps: undefined,
      stepText:
        lang === 'tr'
          ? `Geçici hata · ${sec} sn sonra tekrar (${retryIndex}/${maxRetries})`
          : `Transient error · retrying in ${sec}s (${retryIndex}/${maxRetries})`,
    });
    const chunkEnd = Date.now() + Math.min(1000, delayMs);
    while (Date.now() < chunkEnd) {
      if (stoppedFlag || cancelledItemIds.has(itemId)) return false;
      await new Promise((r) => setTimeout(r, Math.min(150, Math.max(20, chunkEnd - Date.now()))));
    }
  }
  return !stoppedFlag && !cancelledItemIds.has(itemId);
}

export async function startPersistentQueue(options: {
  runner: QueueTaskRunner;
  concurrency?: 1 | 2 | 3;
  prefs?: Prefs;
  lang?: 'tr' | 'en';
  maxTransientRetries?: number;
  retryDelaysMs?: number[];
  onCancel?: () => void;
  onFinished?: () => void;
}): Promise<void> {
  if (state.running) return;

  const lang = options.lang || 'tr';
  const schedule = await checkQueueChargeWifiSchedule(options.prefs, lang);
  if (!schedule.allowed) {
    updateState({scheduleNotice: schedule.reason || null});
    return;
  }
  if (!isWithinScheduleWindow(options.prefs?.dlScheduleStart, options.prefs?.dlScheduleEnd)) {
    const win = `${options.prefs?.dlScheduleStart}–${options.prefs?.dlScheduleEnd}`;
    updateState({
      scheduleNotice:
        lang === 'tr'
          ? `Zaman penceresi dışında (${win}). İndirme pencere açılınca başlayabilir.`
          : `Outside schedule window (${win}). Downloads are restricted to the scheduled hours.`,
    });
    return;
  }

  const hasInitialTargets = state.items.some((q) => q.selected && q.status === 'pending');
  if (!hasInitialTargets) return;

  const skipDupes = Boolean(options.prefs?.dlSkipDuplicates);
  const completedSet = skipDupes
    ? new Set(
        loadDownloadHistory()
          .filter((h) => h.status === 'completed')
          .map((h) => normalizeUrlForDuplicateCheck(h.url))
      )
    : null;

  const effConcurrency = options.concurrency ?? state.concurrency ?? 2;
  const maxRetries = Math.max(0, options.maxTransientRetries ?? MAX_TRANSIENT_RETRIES);
  const retryDelays = options.retryDelaysMs ?? TRANSIENT_RETRY_DELAYS_MS;

  stoppedFlag = false;
  pausedFlag = false;
  cancelledItemIds.clear();
  activeCancelCallback = options.onCancel ?? null;

  updateState({
    running: true,
    paused: false,
    concurrency: effConcurrency,
    scheduleNotice: null,
    activeItemIds: [],
  });

  // DL-01: Dynamic queue consumption — claim next eligible item from live state.items each iteration
  // so items added via addQueueItems() or retried via retryQueueItem() while running are picked up automatically.
  const attemptedIds = new Set<string>();
  activeAttemptedIds = attemptedIds;
  const workerCount = Math.max(1, effConcurrency);

  const claimNextItem = (): PersistentQueueItem | null => {
    const next = state.items.find(
      (q) =>
        q.selected &&
        q.status === 'pending' &&
        !attemptedIds.has(q.id) &&
        !state.activeItemIds.includes(q.id) &&
        !inFlightItemTokens.has(q.id)
    );
    if (!next) return null;
    attemptedIds.add(next.id);
    cancelledItemIds.delete(next.id);
    return next;
  };

  const findInFlightRetriedPromise = (): Promise<void> | null => {
    const waiting = state.items.find(
      (q) =>
        q.selected &&
        q.status === 'pending' &&
        !attemptedIds.has(q.id) &&
        inFlightItemPromises.has(q.id)
    );
    return waiting ? inFlightItemPromises.get(waiting.id) ?? null : null;
  };

  const runWorker = async () => {
    while (!stoppedFlag) {
      while (pausedFlag && !stoppedFlag) {
        await new Promise((r) => setTimeout(r, 200));
      }
      if (stoppedFlag) break;

      const item = claimNextItem();
      if (!item) {
        const pendingInFlight = findInFlightRetriedPromise();
        if (pendingInFlight) {
          await pendingInFlight;
          continue;
        }
        break;
      }

      // [Roadmap 3C] Duplicate archive guard: skip already downloaded items when enabled
      if (completedSet && completedSet.has(normalizeUrlForDuplicateCheck(item.url))) {
        updateState(
          {
            items: state.items.map((q) =>
              q.id === item.id
                ? {
                    ...q,
                    status: 'done' as const,
                    percent: 100,
                    phase: 'done',
                    skippedDuplicate: true,
                    error: undefined,
                  }
                : q
            ),
          },
          true
        );
        continue;
      }

      const runToken = nextItemRunToken++;
      let resolveInFlight: () => void = () => {};
      const inFlightPromise = new Promise<void>((resolve) => {
        resolveInFlight = resolve;
      });
      inFlightItemTokens.set(item.id, runToken);
      inFlightItemPromises.set(item.id, inFlightPromise);
      const isThisRunCancelled = (): boolean =>
        stoppedFlag || cancelledRunTokens.has(runToken) || cancelledItemIds.has(item.id);

      updateState(
        {
          items: state.items.map((q) =>
            q.id === item.id
              ? {
                  ...q,
                  status: 'downloading' as const,
                  error: undefined,
                  percent: 3,
                  speedBps: undefined,
                  phase: 'resolving',
                  stepText: lang === 'tr' ? 'Bağlantı hazırlanıyor…' : 'Preparing link…',
                  retryCount: 0,
                  maxRetries,
                  retryInSec: undefined,
                }
              : q
          ),
          activeItemIds: [...state.activeItemIds.filter((x) => x !== item.id), item.id],
        },
        true
      );

      try {
        const candidates = [item.url, ...(item.mirrorUrls ?? []).filter((m) => m && m !== item.url)];
        let lastErr: unknown = null;
        let succeeded = false;

        for (let attempt = 0; attempt <= maxRetries && !succeeded; attempt += 1) {
          if (isThisRunCancelled()) break;
          if (attempt > 0) {
            const delayMs = retryDelays[Math.min(attempt - 1, retryDelays.length - 1)] ?? 2000;
            const keepGoing = await waitInterruptibleRetry(item.id, delayMs, attempt, maxRetries, lang);
            if (!keepGoing || isThisRunCancelled()) break;
            updateQueueItemProgress(item.id, {
              percent: 5,
              phase: 'resolving',
              retryCount: attempt,
              maxRetries,
              retryInSec: undefined,
              stepText:
                lang === 'tr'
                  ? `Yeniden deneniyor (${attempt}/${maxRetries})…`
                  : `Retrying (${attempt}/${maxRetries})…`,
            });
          }

          let transientFailed = false;
          for (const candidateUrl of candidates) {
            if (isThisRunCancelled()) break;
            try {
              const runItem = candidateUrl === item.url ? item : {...item, url: candidateUrl};
              await options.runner(runItem, (patch) => {
                if (inFlightItemTokens.get(item.id) === runToken && !isThisRunCancelled()) {
                  updateQueueItemProgress(item.id, patch);
                }
              });
              succeeded = true;
              break;
            } catch (err) {
              lastErr = err;
              const msg = err instanceof Error ? err.message : String(err || '');
              if (isThisRunCancelled() || msg === 'Cancelled') {
                transientFailed = false;
                break;
              }
              // D-5: Reset transientFailed per mirror outcome so a subsequent permanent error
              // (403/404/DRM) does not inherit a prior mirror's transient retry flag.
              transientFailed = isTransientQueueError(msg);
            }
          }

          if (!succeeded && !transientFailed) {
            break;
          }
        }

        if (!succeeded) {
          if (isThisRunCancelled()) {
            throw new Error('Cancelled');
          }
          throw lastErr ?? new Error('Failed');
        }

        if (inFlightItemTokens.get(item.id) === runToken) {
          updateState(
            {
              items: state.items.map((q) =>
                q.id === item.id
                  ? {
                      ...q,
                      status: 'done' as const,
                      percent: 100,
                      phase: 'done',
                      stepText: undefined,
                      speedBps: undefined,
                      retryInSec: undefined,
                      error: undefined,
                    }
                  : q
              ),
              activeItemIds: state.activeItemIds.filter((x) => x !== item.id),
            },
            true
          );
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Failed';
        const wasSingleCancelled = cancelledRunTokens.has(runToken) || cancelledItemIds.has(item.id);
        const wasCancelled = stoppedFlag || wasSingleCancelled || msg === 'Cancelled';
        if (wasCancelled) {
          cancelledItemIds.delete(item.id);
          if (stoppedFlag) {
            attemptedIds.delete(item.id);
          }
        }
        if (inFlightItemTokens.get(item.id) === runToken) {
          updateState(
            {
              items: state.items.map((q) =>
                q.id === item.id
                  ? wasCancelled
                    ? {
                        ...q,
                        status: 'pending' as const,
                        percent: undefined,
                        speedBps: undefined,
                        phase: undefined,
                        stepText: undefined,
                        bytesLoaded: undefined,
                        bytesTotal: undefined,
                        retryCount: undefined,
                        maxRetries: undefined,
                        retryInSec: undefined,
                        error: undefined,
                      }
                    : {
                        ...q,
                        status: 'error' as const,
                        phase: 'error',
                        speedBps: undefined,
                        retryInSec: undefined,
                        error: msg,
                      }
                  : q
              ),
              activeItemIds: state.activeItemIds.filter((x) => x !== item.id),
            },
            true
          );
        }
      } finally {
        cancelledRunTokens.delete(runToken);
        if (inFlightItemTokens.get(item.id) === runToken) {
          inFlightItemTokens.delete(item.id);
          inFlightItemPromises.delete(item.id);
        }
        resolveInFlight();
      }
    }
  };

  try {
    await Promise.all(Array.from({length: workerCount}, () => runWorker()));
  } finally {
    activeAttemptedIds = null;
    stoppedFlag = false;
    pausedFlag = false;
    cancelledItemIds.clear();
    cancelledRunTokens.clear();
    inFlightItemTokens.clear();
    inFlightItemPromises.clear();
    itemAbortControllers.clear();
    activeCancelCallback = null;
    updateState({running: false, paused: false, activeItemIds: []});
    try {
      options.onFinished?.();
    } catch {
      // ignore
    }
  }
}
