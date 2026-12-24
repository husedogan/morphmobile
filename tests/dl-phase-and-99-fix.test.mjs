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
  inferPhaseFromLine,
  preventBackwardPhase,
  createYtDlpProgressState,
  advanceYtDlpProgressState,
} = await tsImport(
  '../src/engine/linkDownloader.ts',
  import.meta.url
);
const {summarizeImportedPrefsPatch} = await tsImport(
  '../src/engine/prefsBackup.ts',
  import.meta.url
);

test('Link Downloader phase priority: merging/finalizing beat analyzing and never bounce backwards', () => {
  const dl = readRepo('src/engine/linkDownloader.ts');
  const finIdx = dl.indexOf('finaliz|ctts');
  const mergeIdx = dl.indexOf('uyarlanıp birleştir|mux|remux|merge');
  const analyzeIdx = dl.indexOf('zaman damga|izleri analiz|analiz|inspect|probe|scan');
  assert.ok(finIdx > 0 && mergeIdx > finIdx && analyzeIdx > mergeIdx, 'finalizing > merging > analyzing order required');
  assert.match(dl, /lastHlsPhase = phase;/);
  assert.match(dl, /lastMuxPhase = phase;/);
  assert.match(dl, /lastYtPhase = nextPhase;/);
  assert.match(dl, /lastDashPhase = phase;/);
  assert.match(dl, /lastNpPhase = phase;/);

  const jobOverlay = readRepo('src/components/JobOverlay.tsx');
  const joMergeIdx = jobOverlay.indexOf('if (/birleştir|uyarlanıp birleştir|mux|remux|merge/.test(s))');
  const joAnalyzeIdx = jobOverlay.indexOf('if (/zaman damga|izleri analiz|analiz|çözümlen|taran|yoklan|analyz|inspect|probe|scan/.test(s))');
  assert.ok(joMergeIdx > 0 && joAnalyzeIdx > joMergeIdx, 'JobOverlay must prioritize merge over analyze');
  assert.match(jobOverlay, /dosya doğrulanıyor/);
  assert.match(
    jobOverlay,
    /const pipeOrder: PipelineStepKey\[\] = \['prep',\s*'transfer',\s*'merge'\];/,
    'JobOverlay download pipeline order must be 3-step Prep -> Transfer -> Dynamic Merge'
  );
  assert.match(jobOverlay, /TS_PTS_SCAN/);
  assert.match(jobOverlay, /BMFF_MUX_IO/);
  assert.match(jobOverlay, /FINAL_COMMIT/);
});

test('Behavioral: inferPhaseFromLine and preventBackwardPhase enforce Prep -> Transfer -> Analyze -> Merge -> Finalize', () => {
  assert.equal(inferPhaseFromLine('yt-dlp başlatılıyor…', 'resolving'), 'resolving');
  assert.equal(inferPhaseFromLine('NewPipe akışı hazırlanıyor…', 'resolving'), 'resolving');
  assert.equal(inferPhaseFromLine('Ses dosyası kontrol ediliyor…', 'downloading'), 'downloading');
  assert.equal(inferPhaseFromLine('MP4 izleri analiz ediliyor (%2)…', 'downloading'), 'analyzing');
  assert.equal(inferPhaseFromLine('Zaman damgaları analiz ediliyor (%42)…', 'downloading'), 'analyzing');
  assert.equal(inferPhaseFromLine('MP4 video ve ses birleştiriliyor…', 'downloading'), 'merging');
  assert.equal(inferPhaseFromLine('Dosya doğrulanıyor…', 'downloading'), 'finalizing');
  assert.equal(inferPhaseFromLine('Kaydediliyor…', 'downloading'), 'finalizing');

  // Cannot bounce backwards from downloading/analyzing/merging/finalizing to earlier phases
  assert.equal(preventBackwardPhase('downloading', 'resolving'), 'downloading');
  assert.equal(preventBackwardPhase('analyzing', 'resolving'), 'analyzing');
  assert.equal(preventBackwardPhase('analyzing', 'downloading'), 'analyzing');
  assert.equal(preventBackwardPhase('merging', 'downloading'), 'merging');
  assert.equal(preventBackwardPhase('merging', 'analyzing'), 'merging');
  assert.equal(preventBackwardPhase('finalizing', 'downloading'), 'finalizing');
  assert.equal(preventBackwardPhase('finalizing', 'merging'), 'finalizing');

  // Forward transitions and intentional wait exceptions remain allowed
  assert.equal(preventBackwardPhase('resolving', 'downloading'), 'downloading');
  assert.equal(preventBackwardPhase('downloading', 'analyzing'), 'analyzing');
  assert.equal(preventBackwardPhase('analyzing', 'merging'), 'merging');
  assert.equal(preventBackwardPhase('downloading', 'merging'), 'merging');
  assert.equal(preventBackwardPhase('merging', 'finalizing'), 'finalizing');
  assert.equal(preventBackwardPhase('merging', 'offline_wait'), 'offline_wait');
  assert.equal(preventBackwardPhase('merging', 'rate_limited'), 'rate_limited');
});

test('Behavioral: advanceYtDlpProgressState stays monotonic across 2-stream download, companion audio, mux, and finalize without 96% premature jump', () => {
  const st = createYtDlpProgressState();
  const s1 = advanceYtDlpProgressState(st, {progress: 0, line: '[download] Destination: video.mp4'}, 'video');
  const s2 = advanceYtDlpProgressState(st, {progress: 50, etaSec: 12, line: '[download] 50.0% of 20MiB'}, 'video');
  const s3 = advanceYtDlpProgressState(st, {progress: 100, line: '[download] 100% of 20MiB'}, 'video');
  // Video stream finishing must leave headroom for audio + mux (never slam to 0.96)
  assert.ok(s2.ratio > s1.ratio && s3.ratio > s2.ratio);
  assert.ok(s3.ratio <= 0.77, `Expected video stream end <= 0.77, got ${s3.ratio}`);
  assert.equal(s3.phase, 'downloading');

  // Second stream / companion audio download smoothly advances 0.76 -> 0.88
  const s4 = advanceYtDlpProgressState(st, {progress: 82, line: 'Ses kanalı indiriliyor (%40)…'}, 'video');
  assert.ok(s4.ratio >= s3.ratio && s4.ratio <= 0.88);
  assert.equal(s4.phase, 'downloading');
  assert.match(s4.stepText, /Ses kanalı indiriliyor/);

  // Mux stage advances 0.88 -> 0.97 with honest merge label
  const s5 = advanceYtDlpProgressState(st, {progress: 92, line: 'MP4 video ve ses birleştiriliyor…'}, 'video');
  assert.ok(s5.ratio > s4.ratio && s5.ratio <= 0.97);
  assert.equal(s5.phase, 'merging');
  assert.match(s5.stepText, /birleştiriliyor/);

  // Verify/save advances 0.97 -> 0.99 with finalizing phase
  const s6 = advanceYtDlpProgressState(st, {progress: 98, line: 'Dosya doğrulanıyor…'}, 'video');
  const s7 = advanceYtDlpProgressState(st, {progress: 99, line: 'Kaydediliyor…'}, 'video');
  assert.ok(s6.ratio > s5.ratio && s7.ratio >= s6.ratio && s7.ratio <= 0.99);
  assert.equal(s6.phase, 'finalizing');
  assert.equal(s7.phase, 'finalizing');
  assert.equal(s7.stepText, 'Kaydediliyor…');
});

test('Behavioral: partial wheelConfig backup preserves existing fields when defaultWheelConfig is provided', () => {
  const currentWheelConfig = {
    mode: 'pinned',
    modeConvert: 'smart',
    modeTools: 'all',
    modeActions: 'pinned',
    styleMain: 'minimal_orbit',
    pinnedConvert: ['mp4', 'mp3'],
    pinnedTools: ['ZIP_CREATE'],
    pinnedActions: ['copy'],
  };
  const summary = summarizeImportedPrefsPatch(
    {wheelConfig: {modeConvert: 'pinned'}},
    {includeAdminOnly: false, defaultWheelConfig: currentWheelConfig}
  );
  assert.equal(summary.appliedCount, 1);
  assert.equal(summary.patch.wheelConfig?.modeConvert, 'pinned');
  assert.equal(summary.patch.wheelConfig?.mode, 'pinned');
  assert.equal(summary.patch.wheelConfig?.modeTools, 'all');
  assert.deepEqual(summary.patch.wheelConfig?.pinnedConvert, ['mp4', 'mp3']);
});

test('MorphEnginesPlugin.java reports honest analyze/merge/verify/save labels, wires yt-dlp companion/mux callbacks, and waits briefly for HLS checkpoint release', () => {
  const java = readRepo('scripts/android-plugin/MorphEnginesPlugin.java');
  assert.match(java, /izleri analiz ediliyor \(%2\)…/);
  assert.match(java, /Zaman damgaları analiz ediliyor/);
  assert.doesNotMatch(java, /downloadStreamRangeChunked\(companionUrl,\s*companionFile,\s*ytCancelFlag,\s*null\)/);
  assert.match(java, /MP4 video ve ses birleştiriliyor…/);
  assert.match(java, /Ses dosyası kontrol ediliyor…/);
  assert.match(java, /Ses kanalı indiriliyor/);
  assert.match(java, /Dosya doğrulanıyor…/);
  assert.match(java, /Kaydediliyor…/);
  assert.match(java, /long waitDeadlineMs = System\.currentTimeMillis\(\) \+ 2000L;/);
});

test('Behavioral: recommendDownloadEngine picks optimal engine per URL/options independently of glow setting', async () => {
  const {recommendDownloadEngine} = await tsImport('../src/engine/linkMetadata.ts', import.meta.url);
  const dlPro = readRepo('src/components/LinkDownloaderPro.tsx');

  // YouTube: native -> newpipe, web -> builtin, web + cobaltUrl -> cobalt
  assert.equal(
    recommendDownloadEngine({
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      isNative: true,
      format: 'video',
    }),
    'newpipe'
  );
  assert.equal(
    recommendDownloadEngine({
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      isNative: false,
      format: 'video',
    }),
    'builtin'
  );
  assert.equal(
    recommendDownloadEngine({
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      isNative: false,
      cobaltUrl: 'https://cobalt.example.com',
      format: 'video',
    }),
    'cobalt'
  );

  // Direct file -> builtin even on native
  assert.equal(
    recommendDownloadEngine({
      url: 'https://cdn.example.com/archive/clip.mp4',
      isNative: true,
      format: 'video',
    }),
    'builtin'
  );

  // SponsorBlock or subtitles on native -> ytdlp_native
  assert.equal(
    recommendDownloadEngine({
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      isNative: true,
      format: 'video',
      showSponsorBlock: true,
      sbEnabled: true,
      sbCatsCount: 2,
    }),
    'ytdlp_native'
  );
  assert.equal(
    recommendDownloadEngine({
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      isNative: true,
      format: 'video',
      showSubtitlesAndCookie: true,
      embedSubtitles: 'tr',
    }),
    'ytdlp_native'
  );

  // LinkDownloaderPro decouples suggestedEngineId from glow and pins manual selection per URL
  assert.match(dlPro, /const suggestedEngineId = useMemo/);
  assert.match(dlPro, /const recommendedEngineId: DownloadEngineId \| null = recommendedEngineGlowOn\s*\?\s*suggestedEngineId\s*:\s*null/);
  assert.match(dlPro, /userPinnedEngineForUrlRef/);
});

test('Behavioral: buildVideoQualityChoices and resolveBestFitVideoQuality prevent fake 4K and sort descending', async () => {
  const {buildVideoQualityChoices, resolveBestFitVideoQuality} = await tsImport(
    '../src/engine/linkMetadata.ts',
    import.meta.url
  );

  // Ascending + duplicate probed formats capped at 720p
  const probed720 = [
    {id: '360p', height: 360, fps: 30, codec: 'avc1', container: 'mp4', bitrate: 500_000, estimatedBytes: 5_000_000, isAdaptive: false},
    {id: '480p', height: 480, fps: 30, codec: 'avc1', container: 'mp4', bitrate: 900_000, estimatedBytes: 9_000_000, isAdaptive: false},
    {id: '720p', height: 720, fps: 30, codec: 'avc1', container: 'mp4', bitrate: 2_000_000, estimatedBytes: 20_000_000, isAdaptive: false},
    {id: '720p', height: 720, fps: 30, codec: 'vp9', container: 'webm', bitrate: 1_800_000, estimatedBytes: 18_000_000, isAdaptive: true},
  ];
  const choices720 = buildVideoQualityChoices(probed720, 'https://www.youtube.com/watch?v=test1234567', 'tr');
  assert.deepEqual(
    choices720.map((c) => c.id),
    ['720p', '480p', '360p'],
    'Probed formats must be sorted descending and deduplicated without fake 1080p/2K/4K'
  );
  assert.equal(choices720.some((c) => (c.height ?? 0) > 720), false);

  // Requested 4K (2160p) or 'best' must drop cleanly to 720p (highest available <= requested)
  assert.equal(resolveBestFitVideoQuality(choices720, '2160p', '1080p'), '720p');
  assert.equal(resolveBestFitVideoQuality(choices720, 'best', '1080p'), '720p');
  assert.equal(resolveBestFitVideoQuality(choices720, '480p', '1080p'), '480p');

  // Unprobed fallback must NEVER advertise fake 4K/2K/1080p60 and must include honest 'best'
  const fallbackTr = buildVideoQualityChoices(undefined, 'https://www.youtube.com/watch?v=test1234567', 'tr');
  assert.equal(fallbackTr[0].id, 'best');
  assert.equal(fallbackTr[0].label, 'En İyi (Mevcut)');
  assert.equal(fallbackTr.some((c) => c.id === '2160p' || c.id === '1440p' || c.id === '1080p60'), false);

  const fallbackEn = buildVideoQualityChoices([], 'https://vimeo.com/123456', 'en');
  assert.equal(fallbackEn[0].id, 'best');
  assert.equal(fallbackEn[0].label, 'Best (Available)');
});

test('Sniffer WebView cookies keep builtin Native HLS primary (yt-dlp fallback only) and JobOverlay clears stale speed during merge', () => {
  const dl = readRepo('src/engine/linkDownloader.ts');
  const jo = readRepo('src/components/JobOverlay.tsx');
  assert.match(
    dl,
    /const hasManualCookie = !extraOptions\?\.skipHtmlSniff && Boolean\(extraOptions\?\.cookie\?\.trim\(\)\);/
  );
  assert.match(jo, /isPostTransferStage && isDlJob/);
  assert.match(jo, /'Aktarım bitti'/);
});

test('Behavioral: JobOverlay 3-step dynamic pipeline maps early analyze to prep, post-transfer analyze to merge, and keeps Step 3 percentage monotonic', async () => {
  const {stageKindToPipelineKey, computeActiveStagePct} = await tsImport(
    '../src/components/JobOverlay.tsx',
    import.meta.url
  );
  const jo = readRepo('src/components/JobOverlay.tsx');

  // Early analyze (< 0.25) stays on Step 1 ('prep') instead of jumping to Step 3
  assert.equal(stageKindToPipelineKey('analyze', true, 0.1), 'prep');
  assert.equal(stageKindToPipelineKey('prepare', true, 0.05), 'prep');
  assert.equal(stageKindToPipelineKey('download', true, 0.45), 'transfer');

  // Post-transfer TS_PTS_SCAN (>= 0.25), merge, and finalize all map to Step 3 ('merge')
  assert.equal(stageKindToPipelineKey('analyze', true, 0.78), 'merge');
  assert.equal(stageKindToPipelineKey('merge', true, 0.85), 'merge');
  assert.equal(stageKindToPipelineKey('finalize', true, 0.96), 'merge');

  // Continuous monotonic Step 3 progress across Analyze -> Merge -> Finalize (never rewinds)
  const emptyTelemetry = {
    subPct: null,
    segDone: null,
    segTotal: null,
    bytesSummary: null,
    bytesRatioPct: null,
    speedText: null,
  };
  const pipeStartPct = 0.78;
  const pctAnalyze = computeActiveStagePct('analyze', 0.80, emptyTelemetry, undefined, true, 0.78, pipeStartPct);
  const pctMerge1 = computeActiveStagePct('merge', 0.86, emptyTelemetry, undefined, true, 0.82, pipeStartPct);
  const pctMerge2 = computeActiveStagePct('merge', 0.94, emptyTelemetry, undefined, true, 0.82, pipeStartPct);
  const pctFinalize = computeActiveStagePct('finalize', 0.98, emptyTelemetry, undefined, true, 0.96, pipeStartPct);
  assert.ok(
    pctAnalyze !== null &&
      pctMerge1 !== null &&
      pctMerge2 !== null &&
      pctFinalize !== null &&
      pctAnalyze < pctMerge1 &&
      pctMerge1 < pctMerge2 &&
      pctMerge2 < pctFinalize,
    `Expected monotonic Step 3 pct across Analyze->Merge->Finalize, got ${pctAnalyze} -> ${pctMerge1} -> ${pctMerge2} -> ${pctFinalize}`
  );

  // Dynamic Step 3 label/icon switches cleanly for Analyze / Merge / Finalize
  assert.match(jo, /activeStageKind === 'analyze' && activePipeKey === 'merge'/);
  assert.match(jo, /StageIconAnalyze/);
  assert.match(jo, /StageIconFinalize/);
  assert.match(jo, /StageIconMerge/);
});
