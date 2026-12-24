import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {tsImport} from 'tsx/esm/api';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function readRepo(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8').replace(/\r\n/g, '\n');
}

const {
  clearQueue,
  setQueueItems,
  getDownloadQueueSnapshot,
  startPersistentQueue,
  pauseQueue,
  resumeQueue,
  cancelQueueItem,
  registerQueueItemAbort,
  reportQueueItemEngineProgress,
  retryQueueItem,
  clearCompletedQueueItems,
  computeQueueSummary,
  isTransientQueueError,
} = await tsImport('../src/engine/downloadQueueStore.ts', import.meta.url);

test('1. isTransientQueueError classifies transient vs permanent download errors accurately', () => {
  assert.equal(isTransientQueueError('HTTP 429 Too Many Requests'), true);
  assert.equal(isTransientQueueError('HTTP 503 Service Unavailable'), true);
  assert.equal(isTransientQueueError('Failed to fetch (network timeout)'), true);
  assert.equal(isTransientQueueError('Bağlantı zaman aşımı'), true);

  assert.equal(isTransientQueueError('HTTP 403 Forbidden'), false);
  assert.equal(isTransientQueueError('HTTP 404 Not Found'), false);
  assert.equal(isTransientQueueError('Cancelled'), false);
  assert.equal(isTransientQueueError('MEGA için Debrid API anahtarı gerekli'), false);
  assert.equal(isTransientQueueError('Cloudflare koruması'), false);
});

test('2. Graceful pause lets active download finish while holding next pending item until resumed', async () => {
  clearQueue();
  setQueueItems([
    {
      id: 'q1',
      url: 'https://example.com/v1.mp4',
      title: 'Video 1',
      format: 'video',
      quality: '720p',
      selected: true,
      status: 'pending',
    },
    {
      id: 'q2',
      url: 'https://example.com/v2.mp4',
      title: 'Video 2',
      format: 'video',
      quality: '720p',
      selected: true,
      status: 'pending',
    },
  ]);

  let releaseFirst;
  const firstStarted = new Promise((res) => {
    releaseFirst = res;
  });
  let finishFirst;
  const firstGate = new Promise((res) => {
    finishFirst = res;
  });
  const startedOrder = [];

  const runPromise = startPersistentQueue({
    concurrency: 1,
    lang: 'tr',
    maxTransientRetries: 0,
    runner: async (item) => {
      startedOrder.push(item.id);
      if (item.id === 'q1') {
        releaseFirst();
        await firstGate;
      }
    },
  });

  await firstStarted;
  // Pause while q1 is active -> q1 must NOT be aborted, q2 must wait
  pauseQueue();
  assert.equal(getDownloadQueueSnapshot().paused, true);
  finishFirst();

  // Give worker a moment to finish q1 and park on pausedFlag
  await new Promise((r) => setTimeout(r, 40));
  const midSnap = getDownloadQueueSnapshot();
  assert.equal(midSnap.items.find((i) => i.id === 'q1')?.status, 'done');
  assert.equal(midSnap.items.find((i) => i.id === 'q2')?.status, 'pending');
  assert.deepEqual(startedOrder, ['q1']);

  // Resume -> q2 runs and completes
  resumeQueue();
  await runPromise;
  const endSnap = getDownloadQueueSnapshot();
  assert.equal(endSnap.running, false);
  assert.equal(endSnap.items.find((i) => i.id === 'q2')?.status, 'done');
  assert.deepEqual(startedOrder, ['q1', 'q2']);
  clearQueue();
});

test('3. Transient errors auto-retry with backoff while permanent errors fail immediately', async () => {
  clearQueue();
  setQueueItems([
    {
      id: 't1',
      url: 'https://example.com/flaky.mp4',
      title: 'Flaky',
      format: 'video',
      quality: '720p',
      selected: true,
      status: 'pending',
    },
    {
      id: 'p1',
      url: 'https://example.com/forbidden.mp4',
      title: 'Forbidden',
      format: 'video',
      quality: '720p',
      selected: true,
      status: 'pending',
    },
  ]);

  const attempts = {t1: 0, p1: 0};
  await startPersistentQueue({
    concurrency: 1,
    lang: 'tr',
    maxTransientRetries: 2,
    retryDelaysMs: [15, 15],
    runner: async (item) => {
      attempts[item.id] += 1;
      if (item.id === 't1' && attempts.t1 === 1) {
        throw new Error('HTTP 503 Service Unavailable');
      }
      if (item.id === 'p1') {
        throw new Error('HTTP 403 Forbidden');
      }
    },
  });

  const snap = getDownloadQueueSnapshot();
  assert.equal(attempts.t1, 2, 'Transient error should retry once and succeed');
  assert.equal(attempts.p1, 1, 'Permanent 403 error should not retry');
  assert.equal(snap.items.find((i) => i.id === 't1')?.status, 'done');
  assert.equal(snap.items.find((i) => i.id === 'p1')?.status, 'error');

  // Clear done leaves only failed item, and retryQueueItem resets it cleanly
  clearCompletedQueueItems();
  assert.equal(getDownloadQueueSnapshot().items.length, 1);
  retryQueueItem('p1');
  assert.equal(getDownloadQueueSnapshot().items[0].status, 'pending');
  clearQueue();
});

test('4. Per-item progress and per-item cancel isolate parallel queue workers cleanly', async () => {
  clearQueue();
  setQueueItems([
    {
      id: 'par1',
      url: 'https://example.com/par1.mp4',
      title: 'Parallel 1',
      format: 'video',
      quality: '1080p',
      selected: true,
      status: 'pending',
    },
    {
      id: 'par2',
      url: 'https://example.com/par2.mp4',
      title: 'Parallel 2',
      format: 'audio',
      quality: 'mp3_320',
      selected: true,
      status: 'pending',
    },
  ]);

  let bothStartedResolve;
  let startedCount = 0;
  const bothStarted = new Promise((res) => {
    bothStartedResolve = res;
  });
  let finishPar2;
  const par2Gate = new Promise((res) => {
    finishPar2 = res;
  });

  const runPromise = startPersistentQueue({
    concurrency: 2,
    lang: 'tr',
    maxTransientRetries: 0,
    runner: async (item) => {
      const ctrl = new AbortController();
      const unreg = registerQueueItemAbort(item.id, ctrl);
      try {
        startedCount += 1;
        if (startedCount === 2) bothStartedResolve();
        if (item.id === 'par1') {
          reportQueueItemEngineProgress('par1', 0.42, 'Video indiriliyor…', {
            phase: 'downloading',
            speedBps: 2_000_000,
            bytesLoaded: 4_200_000,
            bytesTotal: 10_000_000,
          });
          await new Promise((_, reject) => {
            ctrl.signal.addEventListener('abort', () => reject(new Error('Cancelled')), {once: true});
          });
        } else {
          reportQueueItemEngineProgress('par2', 0.65, 'Ses indiriliyor…', {
            phase: 'downloading',
            speedBps: 1_500_000,
          });
          await par2Gate;
        }
      } finally {
        unreg();
      }
    },
  });

  await bothStarted;
  await new Promise((r) => setTimeout(r, 20));

  const mid = getDownloadQueueSnapshot();
  assert.equal(mid.items.find((i) => i.id === 'par1')?.percent, 42);
  assert.equal(mid.items.find((i) => i.id === 'par2')?.percent, 65);
  const summary = computeQueueSummary(mid);
  assert.equal(summary.active, 2);
  assert.equal(summary.totalSpeedBps, 3_500_000);

  // Cancel ONLY par1 -> par2 must keep running and finish cleanly
  cancelQueueItem('par1');
  finishPar2();
  await runPromise;

  const end = getDownloadQueueSnapshot();
  assert.equal(end.items.find((i) => i.id === 'par1')?.status, 'pending');
  assert.equal(end.items.find((i) => i.id === 'par2')?.status, 'done');
  clearQueue();
});

test('5. DownloadQueuePanel and LinkDownloaderPro wire live summary banner, schedule notice, and inline clear confirm without window.confirm', () => {
  const panel = readRepo('src/components/DownloadQueuePanel.tsx');
  const dlPro = readRepo('src/components/LinkDownloaderPro.tsx');
  const app = readRepo('src/App.tsx');

  assert.doesNotMatch(panel, /window\.confirm\s*\(/);
  assert.match(panel, /confirmClearOpen/);
  assert.match(panel, /queueSnap\.scheduleNotice/);
  assert.match(panel, /cancelQueueItem\(item\.id\)/);
  assert.match(panel, /handleRetrySingleItem/);
  assert.match(dlPro, /<DownloadQueueBanner/);
  assert.match(dlPro, /<DownloadQueuePanel/);
  assert.match(dlPro, /queueItemId:\s*item\.id/);
  assert.match(app, /reportQueueItemEngineProgress/);
  assert.match(panel, /disabled=\{!queue\.some\(\(q\) => q\.selected && q\.status === 'pending'\)\}/);
});

test('6. computeQueueSummary counts selected failed items in overall percentage denominator', () => {
  const summary = computeQueueSummary({
    items: [
      {
        id: 'done-1',
        url: 'https://example.com/ok.mp4',
        title: 'OK',
        format: 'video',
        quality: '720p',
        selected: true,
        status: 'done',
        percent: 100,
      },
      {
        id: 'err-1',
        url: 'https://example.com/fail.mp4',
        title: 'Fail',
        format: 'video',
        quality: '720p',
        selected: true,
        status: 'error',
        error: 'HTTP 403 Forbidden',
      },
    ],
    running: false,
    paused: false,
    concurrency: 2,
    scheduleNotice: null,
    activeItemIds: [],
  });

  assert.equal(summary.done, 1);
  assert.equal(summary.failed, 1);
  assert.equal(summary.selected, 2);
  assert.equal(summary.overallPct, 50, '1 done + 1 failed selected item must report 50%, not 100%');
});
