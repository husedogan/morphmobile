import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {tsImport} from 'tsx/esm/api';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const {decryptMorphLockArchive} = await tsImport('../src/engine/fileCrypto.ts', import.meta.url);
const {packMultiFileMorphLock} = await tsImport('../src/engine/docOfficeExtras.ts', import.meta.url);

test('beta.16 Kritik #1: Slideshow FFmpeg passes single-frame inputs with framesPerSlide-normalized zoompan and guards empty plan export', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/VideoExtrasDrawer.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const engineSrc = fs.readFileSync(path.join(ROOT, 'src/engine/videoMediaExtras.ts'), 'utf8').replace(/\r\n/g, '\n');

  assert.ok(
    !src.includes("'-loop', '1', '-t', String(slideDuration)"),
    'Slideshow must not combine -loop 1 -t with zoompan (causes N^2 frame explosion)'
  );
  assert.ok(
    src.includes('buildSlideshowFilterGraph('),
    'VideoExtrasDrawer should delegate slideshow filter graph generation to buildSlideshowFilterGraph'
  );
  assert.ok(
    engineSrc.includes("min(1.0+0.12*on/${framesPerSlide},1.12)"),
    'Zoom-in expression must normalize by framesPerSlide'
  );
  assert.ok(
    engineSrc.includes("max(1.12-0.12*on/${framesPerSlide},1.0)"),
    'Zoom-out expression must normalize by framesPerSlide'
  );
  assert.ok(
    src.includes('if (slidePhotos.length === 0) return;'),
    'Plan download handler should guard against empty slidePhotos'
  );
  assert.ok(
    src.includes('disabled={slidePhotos.length === 0}'),
    'Plan download button must be disabled when slidePhotos is empty'
  );
});

test('beta.16 Orta #1: PdfDirectEditModal clears ocrBlocksByPageRef when document changes', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/PdfDirectEditModal.tsx'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(
    src.includes('ocrBlocksByPageRef.current.clear()'),
    'Expected ocrBlocksByPageRef.current.clear() on PDF switch'
  );
  assert.ok(
    src.includes('[pdfDoc, sourceBytes, fileName]'),
    'Expected effect dependency array [pdfDoc, sourceBytes, fileName]'
  );
});

test('beta.16 Orta #2: Android EXIF strip overwrites native disk file or clears nativeUri reference', () => {
  const dbSrc = fs.readFileSync(path.join(ROOT, 'src/engine/libraryDb.ts'), 'utf8').replace(/\r\n/g, '\n');
  const drawerSrc = fs.readFileSync(path.join(ROOT, 'src/components/LibrarySmartDrawer.tsx'), 'utf8').replace(/\r\n/g, '\n');

  assert.ok(dbSrc.includes('clearNativeRef?: boolean'));
  assert.ok(dbSrc.includes('delete nextRec.nativeUri;'));
  assert.ok(dbSrc.includes('delete nextRec.nativePath;'));
  assert.ok(dbSrc.includes('delete nextRec.nativeDirectory;'));

  assert.ok(drawerSrc.includes('writeBlobToNativeChunked'));
  assert.ok(drawerSrc.includes('clearNativeRef = true'));
  assert.ok(drawerSrc.includes('updateExportItemBlob(entry.item.id, cleanBlob, {'));
});

test('beta.16 Orta #3: package-lock.json root and packages[""] versions match package.json', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));

  assert.equal(lock.version, pkg.version, 'package-lock.json root version must match package.json');
  assert.equal(lock.packages?.['']?.version, pkg.version, 'package-lock.json packages[""].version must match package.json');
});

test('beta.16 Orta #4 & Düşük #1: Android native tokenRefresh across multi/HLS/DASH and integrityGuard .txt/.xml exclusion', () => {
  const bridgeSrc = fs.readFileSync(path.join(ROOT, 'src/engine/morphEnginesBridge.ts'), 'utf8').replace(/\r\n/g, '\n');
  const dlSrc = fs.readFileSync(path.join(ROOT, 'src/engine/linkDownloader.ts'), 'utf8').replace(/\r\n/g, '\n');
  const javaSrc = fs.readFileSync(path.join(ROOT, 'scripts/android-plugin/MorphEnginesPlugin.java'), 'utf8').replace(/\r\n/g, '\n');

  // Bridge + TS forwarding for HLS and DASH tokenRefresh
  const bridgeTokenCount = (bridgeSrc.match(/tokenRefresh\?: boolean;/g) || []).length;
  assert.ok(bridgeTokenCount >= 3, 'Expected tokenRefresh?: boolean in downloadUrlToDisk, downloadHlsToMp4, and downloadDashToMp4');
  assert.ok(dlSrc.includes('tokenRefresh: prefs.dlTokenRefresh !== false'));
  assert.ok(dlSrc.includes('tokenRefresh: effectivePrefs.dlTokenRefresh !== false'));

  // Java multi-connection, HLS, DASH tokenRefresh + AtomicReference import
  assert.ok(javaSrc.includes('import java.util.concurrent.atomic.AtomicReference;'));
  assert.ok(javaSrc.includes('final AtomicReference<String> multiActiveCookie = new AtomicReference<>'));
  assert.ok(javaSrc.includes('final AtomicBoolean multiTokenRefreshed = new AtomicBoolean(false);'));
  assert.ok(javaSrc.includes('boolean tokenRefresh'));
  const tokenReadMatches = javaSrc.match(/final boolean tokenRefresh = !Boolean\.FALSE\.equals\(call\.getBoolean\("tokenRefresh", true\)\);/g) || [];
  assert.ok(tokenReadMatches.length >= 3, 'Expected tokenRefresh option read in downloadUrlToDisk, downloadHlsToMp4, and downloadDashToMp4');

  // Düşük #1: integrityGuard excludes .txt and .xml
  assert.ok(javaSrc.includes('!lowerResolved.endsWith(".txt") && !lowerResolved.endsWith(".xml")'));
});

test('beta.16 Düşük #2: MLK2 vault strips Windows-invalid chars including colon and deduplicates colliding flattened names', async () => {
  const b1 = new TextEncoder().encode('first');
  const b2 = new TextEncoder().encode('second');
  const b3 = new TextEncoder().encode('third');

  const packed = await packMultiFileMorphLock(
    [
      {name: 'C:drive/a/b.txt', bytes: b1},
      {name: 'a/b.txt', bytes: b2},
      {name: 'a_b.txt', bytes: b3},
    ],
    'Beta16Pass!'
  );

  const lockFile = new File([packed], 'collide.morphlock', {type: 'application/octet-stream'});
  const entries = await decryptMorphLockArchive(lockFile, 'collide.morphlock', 'Beta16Pass!');
  assert.equal(entries.length, 3);

  // Colon and Windows-invalid characters must never remain
  for (const entry of entries) {
    assert.ok(!/[<>:"|?*]/.test(entry.name), `Unexpected invalid filename char in ${entry.name}`);
  }

  // Colliding flattened names ('a/b.txt' and 'a_b.txt') must be deduplicated cleanly
  assert.equal(entries[0].name, 'C_drive_a_b.txt');
  assert.equal(entries[1].name, 'a_b.txt');
  assert.equal(entries[2].name, 'a_b (2).txt');
  assert.equal(await entries[1].blob.text(), 'second');
  assert.equal(await entries[2].blob.text(), 'third');
});

test('beta.16 Düşük #3: MediaConvertersDrawer logs console.warn on native FFmpeg fallback', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/MediaConvertersDrawer.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const warnMatches = src.match(/console\.warn\('\[Morph\] Native FFmpeg fallback to WASM/g) || [];
  assert.ok(warnMatches.length >= 2, 'Expected console.warn in both runCustomFfmpeg and runExtendedAudio fallback blocks');
});
