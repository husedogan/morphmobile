import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {tsImport} from 'tsx/esm/api';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const {
  encryptFileToMorphLock,
  decryptMorphLockFile,
  decryptMorphLockArchive,
} = await tsImport('../src/engine/fileCrypto.ts', import.meta.url);

const {packMultiFileMorphLock} = await tsImport('../src/engine/docOfficeExtras.ts', import.meta.url);

const {
  normalizeExpTimelineWaveformStyle,
  getTimelineWaveformStyleMeta,
} = await tsImport('../src/data/models.ts', import.meta.url);

const {DEFAULT_PREFS} = await tsImport('../src/engine/libraryDb.ts', import.meta.url);
const {validateImportedPrefsPatch} = await tsImport('../src/engine/prefsBackup.ts', import.meta.url);
const {renderStylizedQrSvg} = await tsImport('../src/engine/qrStylizer.ts', import.meta.url);

test('K-1: MLK2 multi-file .morphlock round-trip encrypt -> decryptMorphLockArchive & decryptMorphLockFile', async () => {
  const encText = new TextEncoder().encode('hello morph beta 15');
  const rawBin = new Uint8Array([1, 2, 3, 4, 5, 6]);

  const packedBytes = await packMultiFileMorphLock(
    [
      {name: 'note.txt', bytes: encText},
      {name: '../../evil/secret.bin', bytes: rawBin},
    ],
    'StrongPass!15'
  );
  assert.ok(packedBytes.byteLength > 32);
  const magic = new TextDecoder().decode(packedBytes.slice(0, 4));
  assert.equal(magic, 'MLK2');

  const lockFile = new File([packedBytes], 'vault.morphlock', {type: 'application/octet-stream'});
  const unpacked = await decryptMorphLockArchive(lockFile, 'vault.morphlock', 'StrongPass!15');
  assert.equal(unpacked.length, 2);
  assert.equal(unpacked[0].name, 'note.txt');
  assert.equal(await unpacked[0].blob.text(), 'hello morph beta 15');
  // Path traversal must be stripped safely (no .. or path separators)
  assert.equal(unpacked[1].name, 'evil_secret.bin');
  assert.ok(!unpacked[1].name.includes('..') && !unpacked[1].name.includes('/'));
  assert.deepEqual(new Uint8Array(await unpacked[1].blob.arrayBuffer()), rawBin);

  // Wrong password must reject cleanly
  await assert.rejects(() => decryptMorphLockArchive(lockFile, 'vault.morphlock', 'WrongPass!99'));

  // Single-file decryptMorphLockFile compatibility on multi-file MLK2 returns a valid .zip bundle
  const compatZip = await decryptMorphLockFile(lockFile, 'vault.morphlock', 'StrongPass!15');
  assert.ok(compatZip.name.endsWith('.zip'));
  const zipSig = new Uint8Array(await compatZip.blob.slice(0, 2).arrayBuffer());
  assert.deepEqual(Array.from(zipSig), [0x50, 0x4b]);

  // Single-file MLK2 returns the original file directly via decryptMorphLockFile
  const singlePacked = await packMultiFileMorphLock([{name: 'note.txt', bytes: encText}], 'SinglePass!15');
  const singleLock = new File([singlePacked], 'single.morphlock', {type: 'application/octet-stream'});
  const singleOut = await decryptMorphLockFile(singleLock, 'single.morphlock', 'SinglePass!15');
  assert.equal(singleOut.name, 'note.txt');
  assert.equal(await singleOut.blob.text(), 'hello morph beta 15');
});

test('K-1: Legacy MRPHL01 v1 .morphlock remains backward-compatible via decryptMorphLockArchive', async () => {
  const f = new Blob(['legacy payload'], {type: 'text/plain'});
  const enc = await encryptFileToMorphLock(f, 'legacy.txt', 'text/plain', 'LegacyPass!1');
  const lockFile = new File([enc.blob], enc.name, {type: 'application/octet-stream'});
  const out = await decryptMorphLockArchive(lockFile, enc.name, 'LegacyPass!1');
  assert.equal(out.length, 1);
  assert.equal(out[0].name, 'legacy.txt');
  assert.equal(await out[0].blob.text(), 'legacy payload');
});

test('O-5 / O-6 / O-7: DEFAULT_PREFS exp* aliases, strict waveform enum validation, and unified bars fallback', () => {
  assert.equal(normalizeExpTimelineWaveformStyle('unknown'), 'bars');
  assert.equal(normalizeExpTimelineWaveformStyle(undefined), 'bars');
  assert.equal(getTimelineWaveformStyleMeta('unknown').id, 'bars');

  const expectedExpKeys = [
    'expVeSmartInspectorPreview',
    'expTimelineAudioLayoutEnabled',
    'expTimelineAudioLayoutMode',
    'expTimelineWaveformStyleEnabled',
    'expTimelineWaveformStyle',
    'expDlRecommendedEngineGlow',
  ];
  for (const key of expectedExpKeys) {
    assert.ok(key in DEFAULT_PREFS, `DEFAULT_PREFS missing ${key}`);
  }

  const badPatch = validateImportedPrefsPatch({
    timelineWaveformStyle: 'not_a_real_style',
    expTimelineWaveformStyle: 'also_invalid',
  });
  assert.equal(badPatch, null);

  const goodPatch = validateImportedPrefsPatch({
    timelineWaveformStyle: 'halo',
  });
  assert.ok(goodPatch);
  assert.equal(goodPatch.timelineWaveformStyle, 'halo');
  assert.equal(goodPatch.expTimelineWaveformStyle, 'halo');
});

test('O-8: renderStylizedQrSvg honors dots/rounded modules, circular eyes, and gradients', () => {
  const svgDots = renderStylizedQrSvg('https://morphmobile.vercel.app', {
    moduleStyle: 'dots',
    circularEyes: true,
    fg: '#111827',
    gradientTo: '#7C3AED',
    bg: '#FFFFFF',
    size: 512,
  });
  assert.ok(svgDots.startsWith('<svg '));
  assert.ok(svgDots.includes('<linearGradient'));
  assert.ok(svgDots.includes('stop-color="#7C3AED"'));
  assert.ok(svgDots.includes('<circle '));

  const svgRounded = renderStylizedQrSvg('https://morphmobile.vercel.app', {
    moduleStyle: 'rounded',
    circularEyes: false,
    fg: '#0F172A',
    bg: '#F8FAFC',
    size: 512,
  });
  assert.ok(svgRounded.includes('rx="'));
  assert.ok(!svgRounded.includes('<linearGradient'));
});

test('K-2 / K-3 / K-4 / O-2: Android native plugin & TS bridge wire all downloader and sniffer flags', () => {
  const javaSrc = fs.readFileSync(path.join(ROOT, 'scripts/android-plugin/MorphEnginesPlugin.java'), 'utf8').replace(/\r\n/g, '\n');
  const bridgeSrc = fs.readFileSync(path.join(ROOT, 'src/engine/morphEnginesBridge.ts'), 'utf8').replace(/\r\n/g, '\n');
  const dlUiSrc = fs.readFileSync(path.join(ROOT, 'src/components/LinkDownloaderPro.tsx'), 'utf8').replace(/\r\n/g, '\n');

  // K-2: allowlist, ephemeral, blockedCount, bookmarks
  assert.ok(bridgeSrc.includes('allowlist?: string[]'));
  assert.ok(bridgeSrc.includes('ephemeral?: boolean'));
  assert.ok(bridgeSrc.includes('blockedCount?: number'));
  assert.ok(dlUiSrc.includes('morph_sniffer_allowlist_v1'));
  assert.ok(dlUiSrc.includes('morph_sniffer_ephemeral_v1'));
  assert.ok(dlUiSrc.includes('morph_sniffer_bookmarks_v1'));
  assert.ok(javaSrc.includes('isHostInAllowlist(reqUrl, allowlistHosts)'));
  assert.ok(javaSrc.includes('blockedTrackerCount.incrementAndGet()'));
  assert.ok(javaSrc.includes('res.put("blockedCount", blockedTrackerCount.get())'));
  assert.ok(javaSrc.includes('cm.removeAllCookies(null)'));

  // K-3: integrityGuard in downloadUrlToDisk, downloadWithYtDlp, downloadHlsToMp4 + tokenRefresh in downloadUrlToDisk
  assert.ok(javaSrc.includes('final boolean tokenRefresh = !Boolean.FALSE.equals(call.getBoolean("tokenRefresh", true))'));
  assert.ok(javaSrc.includes('verifyDownloadedMediaIntegrity(partFile)'));
  assert.ok(javaSrc.includes('verifyDownloadedMediaIntegrity(produced)'));
  const outFileChecks = javaSrc.match(/verifyDownloadedMediaIntegrity\(outFile\)/g) || [];
  assert.ok(outFileChecks.length >= 2, 'Expected verifyDownloadedMediaIntegrity(outFile) in both HLS and DASH');

  // K-4: dualCookies & smartRanker in openMediaSnifferBrowser
  assert.ok(javaSrc.includes('final boolean optDualCookies = !Boolean.FALSE.equals(call.getBoolean("dualCookies", true))'));
  assert.ok(javaSrc.includes('final boolean optSmartRanker = !Boolean.FALSE.equals(call.getBoolean("smartRanker", true))'));
  assert.ok(javaSrc.includes('if (optSmartRanker)'));

  // O-2: hlsFmp4Aes, manifestCache gating, autoNetworkResume in HLS & DASH
  assert.ok(javaSrc.includes('final boolean hlsFmp4Aes = !Boolean.FALSE.equals(call.getBoolean("hlsFmp4Aes", true))'));
  assert.ok(javaSrc.includes('manifestCache ? getCachedHlsManifest(activeUrl) : null'));
  assert.ok(javaSrc.includes('if (autoNetworkResume && !is429 && appCtx != null && !isDeviceNetworkAvailable(appCtx))'));
});

test('K-5..K-8 / O-9 / O-11 / O-12: Studio actions, native FFmpeg routing, PDF OCR cache, and EXIF native hydration', () => {
  const videoExtrasSrc = fs.readFileSync(path.join(ROOT, 'src/components/VideoExtrasDrawer.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const mediaConvSrc = fs.readFileSync(path.join(ROOT, 'src/components/MediaConvertersDrawer.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const ffmpegOpsSrc = fs.readFileSync(path.join(ROOT, 'src/engine/ffmpegOps.ts'), 'utf8').replace(/\r\n/g, '\n');
  const pdfEditSrc = fs.readFileSync(path.join(ROOT, 'src/components/PdfDirectEditModal.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const libDrawerSrc = fs.readFileSync(path.join(ROOT, 'src/components/LibrarySmartDrawer.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const videoEditorSrc = fs.readFileSync(path.join(ROOT, 'src/components/VideoEditor.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8').replace(/\r\n/g, '\n');

  // K-5 / K-6 / K-7: VideoExtrasDrawer actions
  assert.ok(videoExtrasSrc.includes('handleRenderReframe'));
  assert.ok(videoExtrasSrc.includes('handleRenderSlideshow'));
  assert.ok(videoExtrasSrc.includes("isTr ? 'JSON İndir' : 'Download JSON'"));
  assert.ok(videoExtrasSrc.includes('runNativeFfmpeg'));

  // K-8 & O-12: Native FFmpeg in MediaConvertersDrawer + lite probe in ffmpegOps
  assert.ok(mediaConvSrc.includes('hasNativeFfmpeg'));
  assert.ok(mediaConvSrc.includes('runNativeFfmpeg'));
  const liteProbeMatches = ffmpegOpsSrc.match(/probeVideoHasAudioLite\(curFile\.file\)/g) || [];
  assert.ok(liteProbeMatches.length >= 2, 'Expected probeVideoHasAudioLite in video_speed and video_reverse');

  // O-9: Per-page OCR block cache during Batch OCR
  assert.ok(pdfEditSrc.includes('ocrBlocksByPageRef'));
  assert.ok(pdfEditSrc.includes('ocrBlocksByPageRef.current.set(p,'));

  // O-11: Native disk image hydration via Capacitor.convertFileSrc
  assert.ok(libDrawerSrc.includes('Capacitor.convertFileSrc'));
  assert.ok(libDrawerSrc.includes('resolveImageBlob'));

  // MediaCodec prefs sync between VideoEditor and App
  assert.ok(videoEditorSrc.includes("new CustomEvent('morph:prefs-sync'"));
  assert.ok(appSrc.includes("window.addEventListener('morph:prefs-sync'"));
});
