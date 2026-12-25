import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {tsImport} from 'tsx/esm/api';

const root = process.cwd();
const readNormalized = (relPath) =>
  fs.readFileSync(path.join(root, relPath), 'utf8').replace(/\r\n/g, '\n');

// Minimal localStorage polyfill for Node unit tests
if (typeof globalThis.localStorage === 'undefined') {
  const map = new Map();
  globalThis.localStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(String(k), String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
    key: (i) => Array.from(map.keys())[i] ?? null,
    get length() {
      return map.size;
    },
  };
}

const {
  maskAdminPrefsForExport,
  validateImportedPrefsPatch,
  validateImportedPipelines,
  validateImportedLibraryFolders,
  validateImportedAutoCategoryRules,
  validateImportedPinnedTools,
} = await tsImport('../src/engine/prefsBackup.ts', import.meta.url);

const {cookiesForHost, cookiePathMatches, buildCookieHeaderForUrl} = await tsImport(
  '../src/engine/cookieVault.ts',
  import.meta.url
);

const {saveDownloadQueue, loadDownloadQueue, DL_QUEUE_KEY} = await tsImport(
  '../src/engine/linkMetadata.ts',
  import.meta.url
);

const {
  addQueueItems,
  clearQueue,
  cancelQueueItem,
  retryQueueItem,
  startPersistentQueue,
  getDownloadQueueSnapshot,
} = await tsImport('../src/engine/downloadQueueStore.ts', import.meta.url);

const {buildSlideshowTimelineSpec, buildSlideshowFilterGraph, KINETIC_CAPTION_PRESETS} =
  await tsImport('../src/engine/videoMediaExtras.ts', import.meta.url);

const {
  computeUpscaledDimensions,
  upscaleAndSharpenBuffer,
  upscaleAndSharpenBufferAsync,
} = await tsImport('../src/engine/imageEnhanceOps.ts', import.meta.url);

const {findDuplicateFiles} = await tsImport('../src/engine/duplicateFinder.ts', import.meta.url);

const {selectExpiredTrashIds} = await tsImport('../src/engine/libraryDb.ts', import.meta.url);

const {isSafeZipEntryPath, sanitizeArchiveEntryPath} = await tsImport(
  '../src/engine/archiveOps.ts',
  import.meta.url
);

const {encryptFileToMorphLock, decryptMorphLockArchive, MORPHLOCK_MIN_PASSWORD_LENGTH} =
  await tsImport('../src/engine/fileCrypto.ts', import.meta.url);

const {packMultiFileMorphLock, unpackMultiFileMorphLock} = await tsImport(
  '../src/engine/docOfficeExtras.ts',
  import.meta.url
);

const {buildColorFilterPresetStr} = await tsImport('../src/engine/ffmpegOps.ts', import.meta.url);

// ============================================================================
// CRITICAL FIXES (K-1 .. K-6)
// ============================================================================

test('K-1: server.ts validates nested HLS playlists recursively and routes ffmpeg through DNS-pinned loopback relay', () => {
  const src = readNormalized('server.ts');
  assert.match(src, /MAX_HLS_DEPTH\s*=\s*3/);
  assert.match(src, /#EXT-X-STREAM-INF|#EXT-X-I-FRAME-STREAM-INF/);
  assert.match(src, /validateHlsPlaylistUris\(\s*nestedUrl,\s*depth\s*\+\s*1/);
  assert.match(src, /relayServer\.listen\(0,\s*'127\.0\.0\.1'/);
  assert.match(src, /const\s+wrapRelayUrl\s*=/);
  assert.match(src, /'-protocol_whitelist',\s*'http,https,tcp,tls,crypto'/);
  assert.match(src, /closeRelay\(\)/);
});

test('K-2: morphEnginesBridge.ts attaches getOwnApiHeaders (X-Morph-Token) on /api/cobalt-proxy requests', () => {
  const src = readNormalized('src/engine/morphEnginesBridge.ts');
  assert.match(src, /import\s+\{getOwnApiHeaders\}\s+from\s+'\.\/serverApi'/);
  assert.match(
    src,
    /fetch\('\/api\/cobalt-proxy',\s*\{[\s\S]*?headers:\s*getOwnApiHeaders\(\{'Content-Type':\s*'application\/json'\}\)/
  );
});

test('K-3: saveDownloadQueue and downloadQueueStore never persist plaintext cookies into localStorage', () => {
  localStorage.clear();
  saveDownloadQueue([
    {
      id: 'q-cookie-1',
      url: 'https://example.com/video.mp4',
      title: 'Secret Video',
      format: 'video',
      quality: '1080p',
      selected: true,
      status: 'pending',
      cookie: 'sessionid=SUPER_SECRET_COOKIE; csrftoken=XYZ',
    },
  ]);
  const rawStored = localStorage.getItem(DL_QUEUE_KEY) || '';
  assert.equal(rawStored.includes('SUPER_SECRET_COOKIE'), false);
  assert.equal(rawStored.includes('csrftoken'), false);
  const loaded = loadDownloadQueue();
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].cookie, undefined);

  // Also verify via downloadQueueStore.addQueueItems
  clearQueue();
  addQueueItems([
    {
      url: 'https://example.com/private.mp4',
      title: 'Private',
      format: 'video',
      quality: '720p',
      cookie: 'auth=TOP_SECRET_TOKEN_999',
    },
  ]);
  const rawAfterStore = localStorage.getItem(DL_QUEUE_KEY) || '';
  assert.equal(rawAfterStore.includes('TOP_SECRET_TOKEN_999'), false);
  // In-memory active session still retains cookie for current download run
  const snap = getDownloadQueueSnapshot();
  assert.equal(snap.items[0].cookie, 'auth=TOP_SECRET_TOKEN_999');
  clearQueue();
});

test('K-4: maskAdminPrefsForExport masks all 6 secret keys and validateImportedPrefsPatch ignores "***" placeholders', () => {
  const samplePrefs = {
    serverToken: 'tok-123',
    cobaltApiKey: 'cob-456',
    proDlDebridApiKey: 'deb-789',
    dlSiteHeaders: 'example.com | Cookie: a=b',
    dlProxyUrl: 'http://user:pass@proxy.example.com:8080',
    dlPoToken: 'po-secret-xyz',
    lang: 'tr',
  };
  const masked = maskAdminPrefsForExport(samplePrefs);
  for (const k of [
    'serverToken',
    'cobaltApiKey',
    'proDlDebridApiKey',
    'dlSiteHeaders',
    'dlProxyUrl',
    'dlPoToken',
  ]) {
    assert.equal(masked[k], '***', `Expected ${k} to be masked as ***`);
  }

  // Re-importing the masked export in AdminPanel mode MUST NOT clobber real keys with '***'
  const patch = validateImportedPrefsPatch(masked, {includeAdminOnly: true});
  assert.ok(patch);
  for (const k of [
    'serverToken',
    'cobaltApiKey',
    'proDlDebridApiKey',
    'dlSiteHeaders',
    'dlProxyUrl',
    'dlPoToken',
  ]) {
    assert.equal(patch[k], undefined, `Placeholder '***' for ${k} must be skipped on import`);
  }
  assert.equal(patch.lang, 'tr');

  // AdminPanel must delegate to maskAdminPrefsForExport
  const adminSrc = readNormalized('src/components/AdminPanel.tsx');
  assert.match(adminSrc, /maskAdminPrefsForExport\(prefs\)/);
});

test('K-5: libraryDb.ts skips IndexedDB persistence for >100 MB web-only blobs instead of writing 0-byte stubs', () => {
  const src = readNormalized('src/engine/libraryDb.ts');
  assert.match(
    src,
    /if\s*\(isTooLargeForIdb\s*&&\s*!item\.nativeUri\s*&&\s*!item\.nativePath\)\s*\{[\s\S]*?ephemeralTooLargeIds\.push\(item\.id\);\s*continue;\s*\}/
  );
  assert.match(src, /if\s*\(recordsToPut\.length\s*===\s*0\)\s*\{\s*return\s*\{persistedIds,\s*ephemeralTooLargeIds\};/);
});

test('K-6: VideoExtrasDrawer, MediaConvertersDrawer, and audioProOps route WASM FFmpeg through shared runQueuedWasmFfmpeg + execFfmpegWithWatchdog', () => {
  for (const rel of [
    'src/components/VideoExtrasDrawer.tsx',
    'src/components/MediaConvertersDrawer.tsx',
    'src/engine/audioProOps.ts',
  ]) {
    const src = readNormalized(rel);
    assert.equal(/\bnew\s+FFmpeg\s*\(/.test(src), false, `${rel} must not construct standalone new FFmpeg()`);
    assert.match(src, /runQueuedWasmFfmpeg/, `${rel} must use runQueuedWasmFfmpeg`);
    assert.match(src, /execFfmpegWithWatchdog/, `${rel} must use execFfmpegWithWatchdog`);
  }
});

// ============================================================================
// MEDIUM FIXES (O-1 .. O-14)
// ============================================================================

test('O-1: PreviewMonitor CSS and ffmpegOps buildColorFilterPresetStr both support every ColorFilterPreset including cold, film, retro', () => {
  const previewSrc = readNormalized('src/components/VideoEditor/PreviewMonitor.tsx');
  const presets = ['cinema', 'vintage', 'warm', 'cold', 'bw', 'film', 'retro'];
  for (const p of presets) {
    const ff = buildColorFilterPresetStr(p);
    assert.ok(ff && ff.length > 0, `ffmpegOps missing filter for preset ${p}`);
    assert.ok(
      previewSrc.includes(`'${p}'`),
      `PreviewMonitor.tsx missing CSS mapping for preset '${p}'`
    );
  }
  assert.equal(buildColorFilterPresetStr('orig'), null);
});

test('O-2: buildSlideshowFilterGraph matches buildSlideshowTimelineSpec duration and uses xfade transitions', () => {
  const spec = buildSlideshowTimelineSpec(5, {perPhotoSec: 3, transitionSec: 0.5});
  const graph = buildSlideshowFilterGraph(5, {perPhotoSec: 3, transitionSec: 0.5});
  assert.equal(spec.totalDurationSec, 13);
  assert.equal(graph.totalDurationSec, spec.totalDurationSec);
  assert.match(graph.filterComplex, /xfade=transition=fade:duration=0\.5:offset=2\.5/);
  assert.match(graph.filterComplex, /xfade=transition=fade:duration=0\.5:offset=10\[vout\]/);

  const drawerSrc = readNormalized('src/components/VideoExtrasDrawer.tsx');
  assert.match(drawerSrc, /const\s+effectiveSlideCount\s*=/);
  assert.match(drawerSrc, /buildSlideshowTimelineSpec\(effectiveSlideCount/);
  assert.match(drawerSrc, /slidePhotos\.slice\(0,\s*effectiveSlideCount\)/);
  assert.match(drawerSrc, /buildSlideshowFilterGraph\(selected\.length/);
});

test('O-3: imageEnhanceOps optimizes 2x upscale in-place with sliding rows, maxPixels clamp, and async yielding', async () => {
  const dims = computeUpscaledDimensions(2048, 2048, 2, 4096, 8_388_608);
  assert.equal(dims.clamped, true);
  assert.ok(dims.width * dims.height <= 8_388_608);

  const srcW = 16;
  const srcH = 12;
  const data = new Uint8ClampedArray(srcW * srcH * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = (i * 7) % 256;
    data[i + 1] = (i * 13) % 256;
    data[i + 2] = (i * 19) % 256;
    data[i + 3] = 255;
  }
  const syncRes = upscaleAndSharpenBuffer({width: srcW, height: srcH, data}, {scale: 2, sharpenAmount: 0.55});
  const asyncRes = await upscaleAndSharpenBufferAsync(
    {width: srcW, height: srcH, data},
    {scale: 2, sharpenAmount: 0.55, yieldEveryRows: 8}
  );
  assert.equal(syncRes.buffer.width, 32);
  assert.equal(syncRes.buffer.height, 24);
  assert.deepEqual(asyncRes.buffer.data, syncRes.buffer.data);

  const panelSrc = readNormalized('src/components/ImageDevelopPanel.tsx');
  assert.match(panelSrc, /upscaleAndSharpenBufferAsync/);
  assert.equal(panelSrc.includes('uCtx.createImageData('), false);
});

test('O-4: cancelQueueItem + immediate retryQueueItem never starts two concurrent runners for the same item', async () => {
  clearQueue();
  addQueueItems([
    {
      id: 'o4-race-item',
      url: 'https://example.com/race2.mp4',
      title: 'Race Test 2',
      format: 'video',
      quality: '720p',
      selected: true,
      status: 'pending',
    },
  ]);
  const itemId2 = getDownloadQueueSnapshot().items[0].id;
  let activeCount = 0;
  let maxConcurrent = 0;
  let runCalls = 0;
  let releaseRun1 = () => {};
  let signalRun1Started = () => {};
  const run1Gate = new Promise((r) => {
    signalRun1Started = r;
  });

  const qPromise = startPersistentQueue({
    lang: 'en',
    concurrency: 2,
    maxTransientRetries: 0,
    runner: async () => {
      runCalls += 1;
      activeCount += 1;
      maxConcurrent = Math.max(maxConcurrent, activeCount);
      try {
        if (runCalls === 1) {
          signalRun1Started();
          await new Promise((r) => {
            releaseRun1 = r;
          });
          throw new Error('Cancelled');
        }
      } finally {
        activeCount -= 1;
      }
    },
  });

  await run1Gate;
  cancelQueueItem(itemId2);
  retryQueueItem(itemId2);
  await new Promise((r) => setTimeout(r, 25));
  assert.equal(maxConcurrent, 1, 'Item must never execute concurrently on cancel+retry');
  releaseRun1();
  await qPromise;
  assert.equal(maxConcurrent, 1);
  assert.equal(runCalls, 2, 'Retried item should execute sequentially once prior run exits');
  assert.equal(getDownloadQueueSnapshot().items[0].status, 'done');
  clearQueue();
});

test('O-5: LinkDownloaderPro persists empty cookie clearing instead of skipping saveCookieVaultRaw', () => {
  const src = readNormalized('src/components/LinkDownloaderPro.tsx');
  assert.equal(src.includes('if (cookieText.trim()) void saveCookieVaultRaw(cookieText)'), false);
  assert.match(src, /void saveCookieVaultRaw\(cookieText\)/);
  assert.match(src, /if\s*\(!nextVal\.trim\(\)\)\s*\{\s*void saveCookieVaultRaw\(''\);/);
});

test('O-6: cookiesForHost enforces Secure flag on plain HTTP and RFC 6265 path matching', () => {
  assert.equal(cookiePathMatches('/app', '/app'), true);
  assert.equal(cookiePathMatches('/app', '/app/video'), true);
  assert.equal(cookiePathMatches('/app', '/application'), false);
  assert.equal(cookiePathMatches('/app/', '/app/video'), true);

  const records = [
    {
      domain: 'example.com',
      includeSubdomains: true,
      path: '/private',
      secure: true,
      expires: 0,
      name: 'sec_tok',
      value: '111',
    },
    {
      domain: 'example.com',
      includeSubdomains: true,
      path: '/',
      secure: false,
      expires: 0,
      name: 'pub_tok',
      value: '222',
    },
  ];

  // Plain HTTP must NOT receive secure cookie
  const httpMatched = cookiesForHost(records, 'http://example.com/private/doc');
  assert.deepEqual(
    httpMatched.map((c) => c.name),
    ['pub_tok']
  );

  // HTTPS with mismatched path must NOT receive /private cookie
  const wrongPath = cookiesForHost(records, 'https://example.com/private2/doc');
  assert.deepEqual(
    wrongPath.map((c) => c.name),
    ['pub_tok']
  );

  // HTTPS with matching path receives both
  const header = buildCookieHeaderForUrl(records, 'https://example.com/private/stream');
  assert.equal(header, 'sec_tok=111; pub_tok=222');
});

test('O-7: WebIdmBrowserModal validates ev.source against iframeRef.current.contentWindow before processing messages', () => {
  const src = readNormalized('src/components/WebIdmBrowserModal.tsx');
  assert.match(src, /const\s+iframeWin\s*=\s*iframeRef\.current\?\.contentWindow;/);
  assert.match(src, /if\s*\(!iframeWin\s*\|\|\s*!ev\.source\)\s*return;/);
  assert.match(src, /if\s*\(!fromOurIframe\)\s*return;/);
});

test('O-8: linkDownloader.ts Web HLS catch rethrows Cancelled/AbortError instead of falling through to fallback engines', () => {
  const src = readNormalized('src/engine/linkDownloader.ts');
  assert.match(
    src,
    /catch\s*\(hlsErr\)\s*\{[\s\S]*?signal\?\.aborted\s*\|\|\s*msg\s*===\s*'Cancelled'[\s\S]*?throw\s+new\s+Error\('Cancelled'\);/
  );
});

test('O-9: MorphEnginesPlugin.java runs vault KeyStore methods on executor and preserves secrets on transient Throwable', () => {
  const src = readNormalized('scripts/android-plugin/MorphEnginesPlugin.java');
  const vaultSection = src.slice(
    src.indexOf('public void saveVaultSecret('),
    src.indexOf('private boolean isAllowedHashFilePath(')
  );
  const execMatches = vaultSection.match(/executor\.execute\(\(\)\s*->/g) || [];
  assert.ok(execMatches.length >= 3, 'saveVaultSecret, loadVaultSecret, deleteVaultSecret must run on executor');

  const loadSection = vaultSection.slice(
    vaultSection.indexOf('public void loadVaultSecret('),
    vaultSection.indexOf('public void deleteVaultSecret(')
  );
  const throwableBranch = loadSection.slice(loadSection.lastIndexOf('catch (Throwable'));
  assert.equal(
    throwableBranch.includes('resetVaultKeyAndClearCorruptEntry'),
    false,
    'Generic Throwable catch in loadVaultSecret must NOT wipe stored cookies'
  );
});

test('O-10: Settings backup validators strictly reject malformed pipelines, folders, autoCategoryRules, and pinnedTools', () => {
  assert.equal(validateImportedPipelines([{id: 'bad', name: 'x', steps: [{type: 'evil_exec'}]}]), null);
  const okPipes = validateImportedPipelines([
    {
      id: 'p1',
      name: 'Valid',
      description: 'desc',
      createdAt: 100,
      steps: [{id: 's1', type: 'resize', param: '1080'}],
    },
    {id: '', name: 'broken', steps: []},
  ]);
  assert.equal(okPipes?.length, 1);
  assert.equal(okPipes?.[0].id, 'p1');

  assert.equal(validateImportedLibraryFolders([{id: 'f1', name: 'Bad', color: 'javascript:alert(1)'}]), null);
  const okFolders = validateImportedLibraryFolders([{id: 'f1', name: 'Work', color: '#3b82f6'}]);
  assert.equal(okFolders?.[0].color, '#3B82F6');

  assert.equal(
    validateImportedAutoCategoryRules([{bucket: 'unknown', enabled: true, extensions: ['mp4']}]),
    null
  );
  const okRules = validateImportedAutoCategoryRules([
    {
      bucket: 'video',
      enabled: true,
      labelTr: 'Videolar',
      labelEn: 'Videos',
      extensions: ['.MP4', '../evil'],
      folderId: 'cat_video',
      folderName: 'Video',
      folderColor: '#F43F5E',
    },
  ]);
  assert.deepEqual(okRules?.[0].extensions, ['mp4']);

  assert.equal(validateImportedPinnedTools('not-an-array'), null);
  assert.deepEqual(validateImportedPinnedTools([]), []);
  const okPinned = validateImportedPinnedTools([
    {id: 'nav:download', labelTr: 'İndirici', labelEn: 'Downloader'},
    {id: 'broken'},
  ]);
  assert.equal(okPinned?.length, 1);
});

test('O-11: Duplicate finder unifies IDB blob + native disk computeHash candidates and LibrarySmartDrawer routes cleanup via Trash', async () => {
  const payload = new TextEncoder().encode('identical-duplicate-content-123456');
  const res = await findDuplicateFiles([
    {
      id: 'idb-1',
      name: 'copy-idb.txt',
      size: payload.byteLength,
      createdAt: 100,
      readBytes: async () => payload,
    },
    {
      id: 'disk-1',
      name: 'copy-disk.txt',
      size: payload.byteLength,
      createdAt: 200,
      computeHash: async () => {
        const digest = await globalThis.crypto.subtle.digest('SHA-256', payload);
        return Array.from(new Uint8Array(digest))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
      },
    },
  ]);
  assert.equal(res.groups.length, 1);
  assert.equal(res.totalDuplicateFiles, 1);
  assert.deepEqual(
    res.groups[0].items.map((x) => x.id),
    ['idb-1', 'disk-1']
  );

  const drawerSrc = readNormalized('src/components/LibrarySmartDrawer.tsx');
  assert.match(drawerSrc, /softDeleteExportItem\(dup\.id/);
  const dbSrc = readNormalized('src/engine/libraryDb.ts');
  assert.match(dbSrc, /deleteNativeDiskFileIfPresent/);
  assert.match(dbSrc, /Filesystem\.deleteFile/);
});

test('O-12: libraryDb.ts lists Trash Bin items directly without truncating under the 200-item active cap', () => {
  const src = readNormalized('src/engine/libraryDb.ts');
  const listTrashBody = src.slice(
    src.indexOf('export async function listTrashedItems()'),
    src.indexOf('export function selectExpiredTrashIds')
  );
  assert.equal(listTrashBody.includes('loadLibraryItems('), false);
  assert.equal(listTrashBody.includes('.slice(0, 200)'), false);
  assert.match(listTrashBody, /store\.getAll\(\)/);
});

test('O-13: DocumentViewerModal slices large files to 200 KB before calling .text()', () => {
  const src = readNormalized('src/components/DocumentViewerModal.tsx');
  const previewEffect = src.slice(0, src.indexOf('const handleLoadFullText'));
  assert.match(previewEffect, /file\.slice\(0,\s*MAX_TEXT_PREVIEW_BYTES\)/);
  assert.match(previewEffect, /previewChunk\.text\(\)/);
  assert.equal(previewEffect.includes('await file.text()'), false);
});

test('O-14: FileActionsModal enforces 200 MB cap and sequential reads for .morphlock packing', () => {
  const src = readNormalized('src/components/FileActionsModal.tsx');
  assert.match(src, /MAX_MORPHLOCK_TOTAL_BYTES\s*=\s*200\s*\*\s*1024\s*\*\s*1024/);
  assert.match(src, /for\s*\(const\s+f\s+of\s+localFiles\)/);
  const packSection = src.slice(src.indexOf('packMultiFileMorphLock'), src.indexOf('setPackingLock(false)'));
  assert.equal(packSection.includes('Promise.all('), false);
});

// ============================================================================
// LOW FIXES (D-1 .. D-9)
// ============================================================================

test('D-1: VideoEditor.tsx closes voiceover AudioContext inside finally block', () => {
  const src = readNormalized('src/components/VideoEditor.tsx');
  assert.match(
    src,
    /const\s+ctx\s*=\s*new\s+AudioCtx\(\);\s*try\s*\{[\s\S]*?decodeAudioData[\s\S]*?\}\s*finally\s*\{\s*void\s+ctx\.close\(\)\.catch\(\(\)\s*=>\s*\{\}\);\s*\}/
  );
});

test('D-2: VideoExtrasDrawer.tsx default caption preset fallback exists in KINETIC_CAPTION_PRESETS', () => {
  const src = readNormalized('src/components/VideoExtrasDrawer.tsx');
  assert.equal(src.includes("'capcut_pop'"), false);
  assert.equal(src.includes("'capcut-pop'"), false);
  const m = src.match(/KINETIC_CAPTION_PRESETS\[0\]\?\.id\s*\|\|\s*'([^']+)'/);
  assert.ok(m);
  assert.ok(KINETIC_CAPTION_PRESETS.some((p) => p.id === m[1]));
});

test('D-3 & D-4: linkDownloader.ts defaults strictOnFailure=true and forwards Origin/Cookie from site rules', () => {
  const src = readNormalized('src/engine/linkDownloader.ts');
  assert.match(
    src,
    /export async function convertNativeExportItemToAudioIfNeeded\([\s\S]*?strictOnFailure\s*=\s*true/
  );
  assert.match(src, /origin:\s*extraOptions\?\.origin\?\.trim\(\)\s*\|\|\s*pickRuleHeader\('origin'\)/);
  assert.match(src, /cookie:\s*extraOptions\?\.cookie\?\.trim\(\)\s*\|\|\s*pickRuleHeader\('cookie'\)/);
});

test('D-5: downloadQueueStore stops retrying when a later mirror fails with a permanent 403/404/DRM error', async () => {
  clearQueue();
  addQueueItems([
    {
      id: 'd5-mirror-item',
      url: 'https://mirror1.example.com/v.mp4',
      mirrorUrls: ['https://mirror2.example.com/v.mp4'],
      title: 'Mirror Test',
      format: 'video',
      quality: '720p',
      selected: true,
      status: 'pending',
    },
  ]);

  let calls = 0;
  await startPersistentQueue({
    lang: 'en',
    concurrency: 1,
    maxTransientRetries: 2,
    retryDelaysMs: [1, 1],
    runner: async (item) => {
      calls += 1;
      if (item.url.includes('mirror1')) {
        throw new Error('Network timeout 503');
      }
      throw new Error('HTTP 403 Forbidden DRM');
    },
  });

  // Only 1 attempt (2 mirror calls), NOT 3 attempts (6 calls), because mirror2 returned permanent 403/DRM
  assert.equal(calls, 2);
  assert.equal(getDownloadQueueSnapshot().items[0].status, 'error');
  clearQueue();
});

test('D-6: selectExpiredTrashIds(items, 0) purges non-starred items trashed <1 day ago while protecting starred items', () => {
  const now = 1_700_000_000_000;
  const items = [
    {id: 'recent-1', deletedAt: now - 5_000, starred: false},
    {id: 'starred-1', deletedAt: now - 5_000, starred: true},
    {id: 'active-1'},
  ];
  assert.deepEqual(selectExpiredTrashIds(items, 0, now), ['recent-1']);
  assert.deepEqual(selectExpiredTrashIds(items, 1, now), []);
});

test('D-7: sanitizeArchiveEntryPath normalizes backslashes and rejects traversal/absolute/NUL paths for RAR/7z', () => {
  assert.equal(isSafeZipEntryPath('..\\evil.txt'), false);
  assert.equal(isSafeZipEntryPath('/etc/passwd'), false);
  assert.equal(isSafeZipEntryPath('C:\\Windows\\win.ini'), false);
  assert.equal(isSafeZipEntryPath('good\0evil.txt'), false);
  assert.equal(sanitizeArchiveEntryPath('..\\..\\secret.txt', 'fallback.bin'), null);
  assert.equal(sanitizeArchiveEntryPath('folder\\sub\\doc.txt', 'fallback.bin'), 'folder_sub_doc.txt');

  const procSrc = readNormalized('src/engine/processor.ts');
  assert.match(procSrc, /sanitizeArchiveEntryPath\(entry\.path/);
});

test('D-8: single-file and multi-file .morphlock both enforce unified minimum 4-character password length', async () => {
  assert.equal(MORPHLOCK_MIN_PASSWORD_LENGTH, 4);

  const sampleBlob = new Blob(['hello-morphlock'], {type: 'text/plain'});
  await assert.rejects(
    () => encryptFileToMorphLock(sampleBlob, 'a.txt', 'text/plain', '123'),
    /en az 4 karakter/i
  );
  const enc = await encryptFileToMorphLock(sampleBlob, 'a.txt', 'text/plain', '1234');
  const dec = await decryptMorphLockArchive(enc.blob, 'a.txt.morphlock', '1234');
  assert.equal(dec.length, 1);
  assert.equal(dec[0].name, 'a.txt');

  await assert.rejects(
    () => packMultiFileMorphLock([{name: 'b.txt', bytes: new Uint8Array([1, 2, 3])}], 'abc'),
    /en az 4 karakter/i
  );
  const packed = await packMultiFileMorphLock([{name: 'b.txt', bytes: new Uint8Array([1, 2, 3])}], 'abcd');
  const unpacked = await unpackMultiFileMorphLock(packed, 'abcd');
  assert.equal(unpacked.length, 1);
  assert.equal(unpacked[0].name, 'b.txt');
});

test('D-9: libraryDb.ts caches image preview object URLs and revokes stale URLs on reload/delete', () => {
  const src = readNormalized('src/engine/libraryDb.ts');
  assert.match(src, /const\s+previewUrlCache\s*=\s*new\s+Map/);
  assert.match(src, /getOrCreateCachedPreviewUrl/);
  assert.match(src, /revokeCachedPreviewUrl\(id\)/);
  assert.match(src, /URL\.revokeObjectURL/);
});
