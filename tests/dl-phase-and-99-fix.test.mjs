import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function readRepo(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('Link Downloader phase priority: merging/finalizing beat analyzing and never bounce backwards', () => {
  const dl = readRepo('src/engine/linkDownloader.ts');
  const finIdx = dl.indexOf('finaliz|ctts');
  const mergeIdx = dl.indexOf('uyarlanıp birleştir|mux|remux|merge');
  const analyzeIdx = dl.indexOf('zaman damga|analiz|inspect|probe|scan');
  assert.ok(finIdx > 0 && mergeIdx > finIdx && analyzeIdx > mergeIdx, 'finalizing > merging > analyzing order required');
  assert.match(dl, /function preventBackwardPhase\(/);
  assert.match(dl, /lastHlsPhase = phase;/);
  assert.match(dl, /lastMuxPhase = phase;/);
  assert.match(dl, /lastYtPhase = nextPhase;/);

  const jobOverlay = readRepo('src/components/JobOverlay.tsx');
  const joMergeIdx = jobOverlay.indexOf('if (/birleştir|uyarlanıp birleştir|mux|remux|merge/.test(s))');
  const joAnalyzeIdx = jobOverlay.indexOf('if (/zaman damga|izleri analiz|analiz|çözümlen|taran|yoklan|analyz|inspect|probe|scan/.test(s))');
  assert.ok(joMergeIdx > 0 && joAnalyzeIdx > joMergeIdx, 'JobOverlay must prioritize merge over analyze');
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
