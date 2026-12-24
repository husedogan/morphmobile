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

const {convertTargetsForSelection, smartConvertTargetsForSelection} = await tsImport(
  '../src/data/models.ts',
  import.meta.url
);

test('Beta 11 #2: GIF -> MP4 / WEBM targets are prioritized in convert wheel and wired in ToolFlow + ffmpegOps', () => {
  const gifItem = {
    id: 'gif-1',
    name: 'anim.gif',
    ext: 'gif',
    mime: 'image/gif',
    size: 2_000_000,
    kind: 'image',
    file: new Blob(['GIF89a'], {type: 'image/gif'}),
  };

  const targets = convertTargetsForSelection([gifItem]);
  assert.equal(targets[0], 'mp4', 'MP4 must be first target for GIF selection');
  assert.ok(targets.includes('webm'), 'WEBM must be available for GIF selection');

  const smartTargets = smartConvertTargetsForSelection([gifItem]);
  assert.equal(smartTargets[0], 'mp4', 'Smart wheel must place MP4 first for GIF');

  const tf = readRepo('src/components/ToolFlow.tsx');
  assert.match(tf, /format === 'mp4' \|\| format === 'webm'|convertFormat === 'mp4' \|\| convertFormat === 'webm'/);
  const ff = readRepo('src/engine/ffmpegOps.ts');
  assert.match(ff, /curExt === 'gif'/);
  assert.match(ff, /'-an'/);
});

test('Beta 11 #3: Video Compress exposes resolution + size range and bare tools show info strips', () => {
  const tf = readRepo('src/components/ToolFlow.tsx');
  assert.match(tf, /function estimateVideoSizeRange/);
  assert.match(tf, /function audioFormatSummary/);
  assert.match(tf, /resolution/);
  assert.match(tf, /-14 LUFS/);
  assert.doesNotMatch(tf, /window\.(?:alert|confirm|prompt)\s*\(/);
});

test('Beta 11 #1: JobOverlay finalize state is calm (no 98% sub-bar pop-in, smooth transitions)', () => {
  const jo = readRepo('src/components/JobOverlay.tsx');
  assert.match(jo, /activeStageKind === 'finalize'\s*\?\s*telemetry\.subPct !== null/);
  assert.match(jo, /Kaydediliyor…/);
  assert.match(jo, /transition-colors duration-300|transition-all duration-300/);
});

test('Beta 11 #4: Ghost .morphpart entries are cleaned on fatal errors, sparse 0-byte files are hidden, and fallback cleans partials', () => {
  const java = readRepo('scripts/android-plugin/MorphEnginesPlugin.java');
  assert.match(java, /isFatalNonResumableDownloadError/);
  assert.match(java, /downloadedBytes <= 0L/);
  const dl = readRepo('src/engine/linkDownloader.ts');
  assert.match(dl, /builtinFailed/);
  assert.match(dl, /deletePartialDownload/);
});

test('Beta 11 #5 & #6: Duplicate URL inline confirm (no window.confirm), (2)/(3) filename dedupe, and header Recommended badge', () => {
  const dlPro = readRepo('src/components/LinkDownloaderPro.tsx');
  assert.doesNotMatch(dlPro, /window\.confirm\s*\(/);
  assert.match(dlPro, /duplicateHistoryEntry/);
  assert.match(dlPro, /duplicateConfirmPending/);
  assert.match(dlPro, /· Önerilen/);
  assert.match(dlPro, /· Recommended/);

  const java = readRepo('scripts/android-plugin/MorphEnginesPlugin.java');
  assert.match(java, /while\s*\(dest\.exists\(\)/);
  assert.match(java, /" \(" \+ n \+ "\)"/);

  const dl = readRepo('src/engine/linkDownloader.ts');
  assert.match(dl, /function resolveUniqueNativePath/);
});
