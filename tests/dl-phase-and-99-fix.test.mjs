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
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

const {inferPhaseFromLine, preventBackwardPhase} = await tsImport(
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
  const analyzeIdx = dl.indexOf('zaman damga|analiz|inspect|probe|scan');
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
});

test('Behavioral: inferPhaseFromLine and preventBackwardPhase prevent 83% lock and 99% DASH bounce', () => {
  assert.equal(inferPhaseFromLine('Ses dosyası kontrol ediliyor…', 'downloading'), 'downloading');
  assert.equal(inferPhaseFromLine('MP4 video ve ses birleştiriliyor…', 'downloading'), 'merging');
  assert.equal(inferPhaseFromLine('Dosya doğrulanıyor…', 'downloading'), 'finalizing');
  assert.equal(inferPhaseFromLine('Kaydediliyor…', 'downloading'), 'finalizing');

  // Cannot bounce backwards from merging/finalizing to downloading/analyzing/resolving
  assert.equal(preventBackwardPhase('merging', 'downloading'), 'merging');
  assert.equal(preventBackwardPhase('merging', 'analyzing'), 'merging');
  assert.equal(preventBackwardPhase('finalizing', 'downloading'), 'finalizing');
  assert.equal(preventBackwardPhase('finalizing', 'merging'), 'finalizing');

  // Forward transitions and intentional wait exceptions remain allowed
  assert.equal(preventBackwardPhase('downloading', 'merging'), 'merging');
  assert.equal(preventBackwardPhase('merging', 'finalizing'), 'finalizing');
  assert.equal(preventBackwardPhase('merging', 'offline_wait'), 'offline_wait');
  assert.equal(preventBackwardPhase('merging', 'rate_limited'), 'rate_limited');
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

test('MorphEnginesPlugin.java reports honest merge/verify/save labels and waits briefly for HLS checkpoint release', () => {
  const java = readRepo('scripts/android-plugin/MorphEnginesPlugin.java');
  assert.doesNotMatch(java, /MP4 izleri analiz ediliyor…/);
  assert.doesNotMatch(java, /WebM izleri analiz ediliyor…/);
  assert.match(java, /MP4 video ve ses birleştiriliyor…/);
  assert.match(java, /Ses dosyası kontrol ediliyor…/);
  assert.match(java, /Dosya doğrulanıyor…/);
  assert.match(java, /Kaydediliyor…/);
  assert.match(java, /long waitDeadlineMs = System\.currentTimeMillis\(\) \+ 2000L;/);
});
