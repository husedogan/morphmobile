// [Roadmap 1.8 & 3C] Persistent background download queue store that survives LinkDownloaderPro unmount
import {PluginListenerHandle} from '@capacitor/core';
import {Prefs} from '../data/models';
import {
  DownloadQueueItem,
  loadDownloadHistory,
  loadDownloadQueue,
  saveDownloadQueue,
} from './linkMetadata';
import {MorphEnginesNative} from './morphEnginesBridge';
import {isNativeApp} from './nativeBridge';
import {checkQueueChargeWifiSchedule} from './linkDownloader';
import {isWithinScheduleWindow} from './urlBatchGenerator';

export interface QueueItemLiveProgress {
  percent: number;
  speedBps?: number;
  phase?: string;
  bytesLoaded?: number;
  bytesTotal?: number;
}

export interface PersistentQueueItem extends DownloadQueueItem {
  percent?: number;
  speedBps?: number;
  phase?: string;
  bytesLoaded?: number;
  bytesTotal?: number;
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

export type QueueTaskRunner = (
  item: PersistentQueueItem,
  reportProgress: (patch: Partial<QueueItemLiveProgress>) => void
) => Promise<void>;

type QueueListener = () => void;

const listeners = new Set<QueueListener>();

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
let nativeProgressHandles: PluginListenerHandle[] = [];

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
    cookie: it.cookie,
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

export function setQueueConcurrencyPref(n: 1 | 2 | 3): void {
  if (state.concurrency === n) return;
  updateState({concurrency: n});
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

export function removeQueueItem(id: string): void {
  updateState(
    {
      items: state.items.filter((q) => q.id !== id),
      activeItemIds: state.activeItemIds.filter((x) => x !== id),
    },
    true
  );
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

export function retryFailedQueueItems(): void {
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
      bytesLoaded: patch.bytesLoaded !== undefined ? patch.bytesLoaded : q.bytesLoaded,
      bytesTotal: patch.bytesTotal !== undefined ? patch.bytesTotal : q.bytesTotal,
    };
  });
  if (changed) {
    updateState({items: next}, false);
  }
}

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
  updateState({items: [], activeItemIds: [], scheduleNotice: null}, true);
}

async function attachNativeQueueProgressListeners(): Promise<void> {
  await detachNativeQueueProgressListeners();
  if (!isNativeApp()) return;
  const applyToActive = (pct: number, speedBps?: number, phase?: string, bytesLoaded?: number, bytesTotal?: number) => {
    const activeIds = state.activeItemIds;
    if (activeIds.length === 0) return;
    // When running 1 active job, map exact native telemetry directly; when parallel, update the primary active item smoothly
    const targetId = activeIds[0];
    if (!targetId) return;
    updateQueueItemProgress(targetId, {
      percent: pct >= 0 ? pct : undefined,
      speedBps: speedBps && speedBps > 0 ? speedBps : undefined,
      phase,
      bytesLoaded: bytesLoaded && bytesLoaded > 0 ? bytesLoaded : undefined,
      bytesTotal: bytesTotal && bytesTotal > 0 ? bytesTotal : undefined,
    });
  };
  try {
    const h1 = await MorphEnginesNative.addListener('diskProgress', (ev) => {
      const pct = ev.total > 0 ? Math.min(99, Math.round((ev.bytes / ev.total) * 100)) : -1;
      applyToActive(pct, ev.speedBps, ev.state, ev.bytes, ev.total);
    });
    const h2 = await MorphEnginesNative.addListener('ytdlpProgress', (ev) => {
      const pct = Number.isFinite(ev.progress) ? Math.min(99, Math.max(0, Math.round(ev.progress))) : -1;
      applyToActive(pct, undefined, 'downloading');
    });
    const h3 = await MorphEnginesNative.addListener('newpipeProgress', (ev) => {
      const pct = Number.isFinite(ev.progress) ? Math.min(99, Math.max(0, Math.round(ev.progress))) : -1;
      applyToActive(pct, ev.speedBps, 'downloading', ev.bytes, ev.total);
    });
    nativeProgressHandles = [h1, h2, h3];
  } catch {
    // Listener attachment optional
  }
}

async function detachNativeQueueProgressListeners(): Promise<void> {
  const handles = nativeProgressHandles;
  nativeProgressHandles = [];
  await Promise.all(handles.map((h) => h.remove().catch(() => {})));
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

export async function startPersistentQueue(options: {
  runner: QueueTaskRunner;
  concurrency?: 1 | 2 | 3;
  prefs?: Prefs;
  lang?: 'tr' | 'en';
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

  const hasInitialTargets = state.items.some((q) => q.selected && q.status !== 'done' && q.status !== 'downloading');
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
  stoppedFlag = false;
  pausedFlag = false;
  activeCancelCallback = options.onCancel ?? null;

  updateState({
    running: true,
    paused: false,
    concurrency: effConcurrency,
    scheduleNotice: null,
    activeItemIds: [],
  });

  await attachNativeQueueProgressListeners();

  // DL-01: Dynamic queue consumption — claim next eligible item from live state.items each iteration
  // so items added via addQueueItems() while running are picked up automatically.
  const attemptedIds = new Set<string>();
  const workerCount = Math.max(1, effConcurrency);

  const claimNextItem = (): PersistentQueueItem | null => {
    const next = state.items.find(
      (q) => q.selected && q.status === 'pending' && !attemptedIds.has(q.id) && !state.activeItemIds.includes(q.id)
    );
    if (!next) return null;
    attemptedIds.add(next.id);
    return next;
  };

  const runWorker = async () => {
    while (!stoppedFlag) {
      while (pausedFlag && !stoppedFlag) {
        await new Promise((r) => setTimeout(r, 250));
      }
      if (stoppedFlag) break;

      const item = claimNextItem();
      if (!item) break;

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
        for (const candidateUrl of candidates) {
          if (stoppedFlag) break;
          try {
            const runItem = candidateUrl === item.url ? item : {...item, url: candidateUrl};
            await options.runner(runItem, (patch) => {
              updateQueueItemProgress(item.id, patch);
            });
            succeeded = true;
            break;
          } catch (err) {
            lastErr = err;
            const msg = err instanceof Error ? err.message : '';
            if (stoppedFlag || msg === 'Cancelled') break;
          }
        }
        if (!succeeded) throw lastErr ?? new Error('Failed');
        updateState(
          {
            items: state.items.map((q) =>
              q.id === item.id
                ? {
                    ...q,
                    status: 'done' as const,
                    percent: 100,
                    phase: 'done',
                    error: undefined,
                  }
                : q
            ),
            activeItemIds: state.activeItemIds.filter((x) => x !== item.id),
          },
          true
        );
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Failed';
        const wasStopped = stoppedFlag || msg === 'Cancelled';
        updateState(
          {
            items: state.items.map((q) =>
              q.id === item.id
                ? wasStopped
                  ? {
                      ...q,
                      status: 'pending' as const,
                      percent: undefined,
                      speedBps: undefined,
                      phase: undefined,
                      error: undefined,
                    }
                  : {
                      ...q,
                      status: 'error' as const,
                      phase: 'error',
                      error: msg,
                    }
                : q
            ),
            activeItemIds: state.activeItemIds.filter((x) => x !== item.id),
          },
          true
        );
      }
    }
  };

  try {
    await Promise.all(Array.from({length: workerCount}, () => runWorker()));
  } finally {
    await detachNativeQueueProgressListeners();
    stoppedFlag = false;
    pausedFlag = false;
    activeCancelCallback = null;
    updateState({running: false, paused: false, activeItemIds: []});
    try {
      options.onFinished?.();
    } catch {
      // ignore
    }
  }
}
