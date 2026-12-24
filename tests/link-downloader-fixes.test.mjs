import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {tsImport} from 'tsx/esm/api';

const root = process.cwd();

function readFile(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
}

function withMockLocalStorage(storage, fn) {
  const original = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  });
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      if (original === undefined) {
        delete globalThis.localStorage;
      } else {
        Object.defineProperty(globalThis, 'localStorage', {
          value: original,
          configurable: true,
          writable: true,
        });
      }
    });
}

function withMockFetch(mockFetch, fn) {
  const original = globalThis.fetch;
  Object.defineProperty(globalThis, 'fetch', {
    value: mockFetch,
    configurable: true,
    writable: true,
  });
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      Object.defineProperty(globalThis, 'fetch', {
        value: original,
        configurable: true,
        writable: true,
      });
    });
}

function withMockNavigator(mockNav, fn) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {
    value: mockNav,
    configurable: true,
    writable: true,
  });
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      if (original) {
        Object.defineProperty(globalThis, 'navigator', original);
      } else {
        delete globalThis.navigator;
      }
    });
}

function withMockIndexedDb(mockIndexedDb, fn) {
  const original = globalThis.indexedDB;
  Object.defineProperty(globalThis, 'indexedDB', {
    value: mockIndexedDb,
    configurable: true,
    writable: true,
  });
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      if (original === undefined) {
        delete globalThis.indexedDB;
      } else {
        Object.defineProperty(globalThis, 'indexedDB', {
          value: original,
          configurable: true,
          writable: true,
        });
      }
    });
}

const {
  resolvePreferredFileName,
  convertVideoBlobToMp3IfRequested,
  convertNativeExportItemToAudioIfNeeded,
  readResponseWithProgress,
} = await tsImport('../src/engine/linkDownloader.ts', import.meta.url);

const {validateLinkInput, loadDownloadQueue, saveDownloadQueue} = await tsImport(
  '../src/engine/linkMetadata.ts',
  import.meta.url
);

const {
  downloadWithParallelRange,
  stableResumeUrl,
  listResumeCheckpoints,
  MAX_WEB_MEMORY_BYTES,
} = await tsImport('../src/engine/rangeChunkDownloader.ts', import.meta.url);

const {getOwnApiHeaders} = await tsImport('../src/engine/serverApi.ts', import.meta.url);
const {getLiveNetworkStatus} = await tsImport('../src/engine/morphEnginesBridge.ts', import.meta.url);

// 1. A2: Audio mode + MP4 never fakes .mp3 without real conversion; returns .mp3 + audio/mpeg on success
test('1. Audio mode + MP4 preserves .mp4 when conversion fails and returns .mp3 + audio/mpeg on success', async () => {
  const resolved = resolvePreferredFileName(
    'My Sample Clip',
    'https://cdn.example.com/media/clip.mp4',
    'video/mp4',
    null,
    'audio'
  );
  assert.equal(resolved, 'My Sample Clip.mp4');

  const mp4Blob = new Blob([new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])], {type: 'video/mp4'});

  // Failed/empty transcode must NEVER return .mp3
  const fallback = await convertVideoBlobToMp3IfRequested(
    mp4Blob,
    'My Sample Clip.mp3',
    'video/mp4',
    'audio',
    () => {},
    undefined,
    async () => {
      throw new Error('WASM transcode unavailable');
    }
  );
  assert.equal(fallback.filename, 'My Sample Clip.mp4');
  assert.equal(fallback.mime, 'video/mp4');
  assert.equal(fallback.blob.size, mp4Blob.size);

  // Successful transcode returns .mp3 + audio/mpeg
  const fakeMp3 = new Blob([new Uint8Array([73, 68, 51, 3, 0, 0, 0, 0])], {type: 'audio/mpeg'});
  const converted = await convertVideoBlobToMp3IfRequested(
    mp4Blob,
    'My Sample Clip.mp4',
    'application/octet-stream',
    'audio',
    () => {},
    undefined,
    async () => [
      {
        id: 'mp3_1',
        name: 'My Sample Clip.mp3',
        mime: 'audio/mpeg',
        size: fakeMp3.size,
        createdAt: Date.now(),
        tool: 'audio_convert',
        blob: fakeMp3,
      },
    ]
  );
  assert.equal(converted.filename, 'My Sample Clip.mp3');
  assert.equal(converted.mime, 'audio/mpeg');
  assert.equal(converted.blob.size, fakeMp3.size);
});

// 2. B10: Single URL with surrounding text validates and normalizes; 2+ URLs still return multi_url
test('2. validateLinkInput extracts single URL from text and keeps multi_url for 2+ URLs', () => {
  const single = validateLinkInput('şuna bak: https://example.com/a.mp4');
  assert.equal(single.valid, true);
  assert.equal(single.normalizedUrl, 'https://example.com/a.mp4');

  const multi = validateLinkInput('linkler: https://example.com/a.mp4 ve https://example.com/b.mp4');
  assert.equal(multi.valid, false);
  assert.equal(multi.reason, 'multi_url');
  assert.deepEqual(multi.urls, ['https://example.com/a.mp4', 'https://example.com/b.mp4']);
});

// 3. A4: loadDownloadQueue recovers stuck downloading items & filters invalid rows; saveDownloadQueue handles quota error
test('3. loadDownloadQueue resets downloading->pending and saveDownloadQueue shrinks on QuotaExceededError', async () => {
  const store = new Map();
  store.set(
    'morph_dl_queue_v1',
    JSON.stringify([
      {
        id: 'q1',
        url: 'https://example.com/v1.mp4',
        title: 'Video 1',
        format: 'video',
        quality: '1080p',
        selected: true,
        status: 'downloading',
        error: 'old-error',
      },
      {id: '', url: 'https://example.com/bad.mp4'},
      null,
      'corrupt-entry',
      {
        id: 'q2',
        url: 'https://example.com/v2.mp4',
        title: 'Video 2',
        format: 'audio',
        quality: 'mp3_320',
        selected: true,
        status: 'done',
      },
    ])
  );

  let writeAttempts = 0;
  let lastSavedCount = 0;
  const mockStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => {
      writeAttempts += 1;
      const parsed = JSON.parse(v);
      if (parsed.length > 150) {
        const err = new DOMException('Quota exceeded', 'QuotaExceededError');
        throw err;
      }
      lastSavedCount = parsed.length;
      store.set(k, v);
    },
    removeItem: (k) => store.delete(k),
  };

  await withMockLocalStorage(mockStorage, () => {
    const loaded = loadDownloadQueue();
    assert.equal(loaded.length, 2);
    assert.equal(loaded[0].id, 'q1');
    assert.equal(loaded[0].status, 'pending');
    assert.equal(loaded[0].error, undefined);
    assert.equal(loaded[1].id, 'q2');
    assert.equal(loaded[1].status, 'done');

    const bigQueue = Array.from({length: 420}, (_, i) => ({
      id: `item_${i}`,
      url: `https://example.com/f_${i}.mp4`,
      title: `Item ${i}`,
      format: 'video',
      quality: '1080p',
      selected: true,
      status: 'pending',
    }));

    assert.doesNotThrow(() => saveDownloadQueue(bigQueue));
    assert.ok(writeAttempts >= 2, 'Expected retry with smaller slice after quota error');
    assert.equal(lastSavedCount, 150);
  });
});

// 4. B7 & B3: readResponseWithProgress detects truncated downloads and enforces maxBytes memory cap
test('4. readResponseWithProgress rejects truncated stream and maxBytes overflow', async () => {
  const makeStreamResponse = (chunks, contentType = 'video/mp4') => {
    const stream = new ReadableStream({
      start(controller) {
        for (const c of chunks) controller.enqueue(c);
        controller.close();
      },
    });
    return new Response(stream, {headers: {'content-type': contentType}});
  };

  // Truncated: expected 100 bytes, stream ends after 40 bytes
  const truncatedRes = makeStreamResponse([new Uint8Array(20), new Uint8Array(20)]);
  await assert.rejects(
    () => readResponseWithProgress(truncatedRes, 100, 'Downloading', () => {}),
    /Eksik\/kesik indirme/
  );

  // Max memory overflow: limit 50 bytes, stream sends 60 bytes
  const oversizedRes = makeStreamResponse([new Uint8Array(30), new Uint8Array(30)]);
  await assert.rejects(
    () => readResponseWithProgress(oversizedRes, 60, 'Downloading', () => {}, undefined, 50),
    /PWA belleği sınırından büyük/
  );

  // Exact match within limit succeeds
  const okRes = makeStreamResponse([new Uint8Array(25), new Uint8Array(25)]);
  const okBlob = await readResponseWithProgress(okRes, 50, 'Downloading', () => {}, undefined, 100);
  assert.equal(okBlob.size, 50);
  assert.equal(MAX_WEB_MEMORY_BYTES, 350 * 1024 * 1024);
});

// 5. B8, B5, B6: Fake 200+Accept-Ranges never marks acceptRanges=true; stableResumeUrl strips ephemeral params; expired IDB checkpoints get deleted
test('5. Fake HTTP 200 Accept-Ranges is rejected, stableResumeUrl normalizes signed URLs, and expired IDB checkpoints are deleted', async () => {
  // Verify server.ts /api/probe-link enforces strict HTTP 206 + Content-Range total
  const serverSource = readFile('server.ts');
  const probeStart = serverSource.indexOf("app.post('/api/probe-link'");
  assert.ok(probeStart > 0, 'Expected /api/probe-link handler in server.ts');
  const probeSnippet = serverSource.slice(probeStart, probeStart + 4200);
  assert.ok(
    probeSnippet.includes('probeRes.status === 206'),
    'probe-link must require HTTP 206 before setting acceptRanges = true'
  );
  assert.equal(
    /probeRes\.status === 200[\s\S]{0,180}acceptRanges\s*=\s*true/.test(probeSnippet),
    false,
    'probe-link must NOT treat HTTP 200 + Accept-Ranges: bytes as acceptRanges = true'
  );

  // Verify stableResumeUrl strips ephemeral signing params while preserving identity
  const signedA =
    'https://cdn.example.com/video.mp4?id=42&expires=1700000000&sig=abc123&X-Amz-Signature=deadbeef&quality=1080p';
  const signedB =
    'https://cdn.example.com/video.mp4?quality=1080p&token=xyz999&id=42&X-Goog-Signature=cafebabe';
  assert.equal(stableResumeUrl(signedA), 'https://cdn.example.com/video.mp4?id=42&quality=1080p');
  assert.equal(stableResumeUrl(signedA), stableResumeUrl(signedB));

  // Verify listResumeCheckpoints deletes expired rows from IndexedDB
  const deletedKeys = [];
  const now = Date.now();
  const rows = [
    {
      key: 'expired_key',
      url: 'https://cdn.example.com/old.mp4',
      filename: 'old.mp4',
      mime: 'video/mp4',
      totalBytes: 1024,
      chunkSize: 512,
      totalChunks: 2,
      completedChunks: 1,
      updatedAt: now - 48 * 60 * 60 * 1000, // 48h old (> 24h TTL)
    },
    {
      key: 'fresh_key',
      url: 'https://cdn.example.com/fresh.mp4',
      filename: 'fresh.mp4',
      mime: 'video/mp4',
      totalBytes: 1024,
      chunkSize: 512,
      totalChunks: 2,
      completedChunks: 1,
      updatedAt: now - 1000,
    },
  ];

  const mockDb = {
    objectStoreNames: {contains: () => true},
    close: () => {},
    transaction: (_stores, mode) => {
      const tx = {
        mode,
        oncomplete: null,
        onerror: null,
        objectStore: (storeName) => {
          if (mode === 'readonly') {
            return {
              getAll: () => {
                const req = {result: rows, onsuccess: null, onerror: null};
                queueMicrotask(() => req.onsuccess?.());
                return req;
              },
            };
          }
          return {
            delete: (k) => {
              deletedKeys.push(`${storeName}:${k}`);
            },
          };
        },
      };
      if (mode === 'readwrite') {
        queueMicrotask(() => tx.oncomplete?.());
      }
      return tx;
    },
  };

  const mockIndexedDb = {
    open: () => {
      const req = {result: mockDb, onsuccess: null, onerror: null, onupgradeneeded: null};
      queueMicrotask(() => req.onsuccess?.());
      return req;
    },
  };

  await withMockIndexedDb(mockIndexedDb, async () => {
    const active = await listResumeCheckpoints();
    assert.equal(active.length, 1);
    assert.equal(active[0].key, 'fresh_key');
    assert.ok(deletedKeys.includes('meta:expired_key'), 'Expired metadata row must be deleted');
    assert.ok(deletedKeys.includes('chunks:expired_key#0'), 'Expired chunk 0 must be deleted');
    assert.ok(deletedKeys.includes('chunks:expired_key#1'), 'Expired chunk 1 must be deleted');
  });
});

// 6. B9: downloadWithParallelRange with connections: 1 uses strictly 1 worker
test('6. downloadWithParallelRange with connections: 1 runs with single worker concurrency', async () => {
  const totalBytes = 3 * 1024 * 1024; // 3 MB (>= MIN_PARALLEL_BYTES 2.5 MB)
  let inFlight = 0;
  let maxInFlight = 0;
  let chunkCalls = 0;

  const mockFetch = async (input, init) => {
    const urlStr = String(input);
    if (urlStr.includes('/api/probe-link')) {
      return new Response(
        JSON.stringify({
          ok: true,
          status: 206,
          finalUrl: 'https://cdn.example.com/movie.mp4',
          acceptRanges: true,
          contentLength: totalBytes,
          contentType: 'video/mp4',
          isHtml: false,
          etag: '"v1"',
        }),
        {status: 200, headers: {'content-type': 'application/json'}}
      );
    }
    if (urlStr.includes('/api/download-range')) {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      chunkCalls += 1;
      const body = JSON.parse(String(init?.body || '{}'));
      const len = Number(body.end) - Number(body.start) + 1;
      await new Promise((r) => setTimeout(r, 8));
      inFlight -= 1;
      return new Response(new Uint8Array(len), {
        status: 206,
        headers: {'content-type': 'application/octet-stream'},
      });
    }
    throw new Error(`Unexpected fetch URL: ${urlStr}`);
  };

  await withMockFetch(mockFetch, async () => {
    const res = await downloadWithParallelRange({
      url: 'https://cdn.example.com/movie.mp4',
      connections: 1,
      enableResumeCache: false,
      lang: 'tr',
    });
    assert.ok(res, 'Expected RangeDownloadResult');
    assert.equal(res.connectionsUsed, 1);
    assert.equal(maxInFlight, 1);
    assert.ok(chunkCalls >= 1);
    assert.equal(res.blob.size, totalBytes);
  });
});

// 7. B1 & B4: Authenticated /api/* requests include X-Morph-Token & cellular metered fallback works
test('7. Own-server API calls include X-Morph-Token via getOwnApiHeaders and getLiveNetworkStatus detects metered 3g/saveData', async () => {
  const store = new Map();
  const mockStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k),
  };

  await withMockLocalStorage(mockStorage, () => {
    // Without token
    const noToken = getOwnApiHeaders({'Content-Type': 'application/json'});
    assert.equal(noToken['Content-Type'], 'application/json');
    assert.equal(noToken['X-Morph-Token'], undefined);

    // With token configured in prefs
    store.set('morph_studio_prefs_v1', JSON.stringify({serverToken: 'morph-secret-tok'}));
    const withToken = getOwnApiHeaders({'Content-Type': 'application/json'});
    assert.equal(withToken['X-Morph-Token'], 'morph-secret-tok');
  });

  // Verify /api/download-link, /api/debrid-check, /api/download-stream all wire getOwnApiHeaders
  const downloaderSource = readFile('src/engine/linkDownloader.ts');
  const updaterSource = readFile('src/engine/githubUpdater.ts');
  assert.ok(
    /\/api\/debrid-check[\s\S]{0,200}getOwnApiHeaders/.test(downloaderSource),
    '/api/debrid-check must use getOwnApiHeaders'
  );
  assert.ok(
    /\/api\/download-link[\s\S]{0,200}getOwnApiHeaders/.test(downloaderSource),
    '/api/download-link must use getOwnApiHeaders'
  );
  assert.ok(
    /download-stream[\s\S]{0,200}getOwnApiHeaders/.test(updaterSource),
    '/api/download-stream in githubUpdater must use getOwnApiHeaders'
  );

  // B4: Web connection without `type` but `effectiveType: '3g'` or `saveData: true` -> cellular + metered
  await withMockNavigator(
    {onLine: true, connection: {effectiveType: '3g', saveData: false}},
    async () => {
      const status = await getLiveNetworkStatus();
      assert.equal(status.connectionType, 'cellular');
      assert.equal(status.metered, true);
    }
  );
  await withMockNavigator(
    {onLine: true, connection: {effectiveType: '4g', saveData: true}},
    async () => {
      const status = await getLiveNetworkStatus();
      assert.equal(status.connectionType, 'cellular');
      assert.equal(status.metered, true);
    }
  );
});

// 8. A1: mode === 'audio' + native HLS/DASH converts to MP3 or throws explicit error (never silently returns video)
test('8. convertNativeExportItemToAudioIfNeeded with strictOnFailure converts to MP3 or throws explicit error', async () => {
  const baseVideoItem = {
    id: 'hls_1',
    name: 'Live Clip.mp4',
    mime: 'video/mp4',
    size: 4096,
    createdAt: Date.now(),
    tool: 'link_download',
    blob: new Blob([], {type: 'video/mp4'}),
    nativePath: 'Download/Morph/Live Clip.mp4',
    nativeUri: 'file:///storage/emulated/0/Download/Morph/Live Clip.mp4',
  };

  // Failure with strictOnFailure=true must throw (never silently return video)
  await assert.rejects(
    () =>
      convertNativeExportItemToAudioIfNeeded(
        baseVideoItem,
        'audio',
        () => {},
        undefined,
        'tr',
        true,
        async () => null
      ),
    /MP3 dönüşümü.*başarısız/i
  );

  // Success returns .mp3 with audio/mpeg
  const okAudio = await convertNativeExportItemToAudioIfNeeded(
    baseVideoItem,
    'audio',
    () => {},
    undefined,
    'tr',
    true,
    async () => ({
      uri: 'file:///storage/emulated/0/Download/Morph/Live_Clip.mp3',
      size: 2048,
    })
  );
  assert.ok(okAudio.name.endsWith('.mp3'), `Expected .mp3 filename, got ${okAudio.name}`);
  assert.equal(okAudio.mime, 'audio/mpeg');
  assert.equal(okAudio.size, 2048);
});
