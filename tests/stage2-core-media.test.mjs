import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import JSZip from 'jszip';
import {tsImport} from 'tsx/esm/api';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');

const {buildLoudnormPass2Args} = await tsImport('../src/engine/audioExtras.ts', import.meta.url);
const {extractZipArchive, isSafeZipEntryPath} = await tsImport('../src/engine/archiveOps.ts', import.meta.url);
const {createSevenZipArchive, extractSevenZipArchive} = await tsImport(
  '../src/engine/archiveExtras.ts',
  import.meta.url
);
const {readImageExif} = await tsImport('../src/engine/exifReader.ts', import.meta.url);

// 1. S1-11: buildLoudnormPass2Args honors codec (ALAC/Opus/FLAC/MP3) and sampleRateHz
test('S1-11: buildLoudnormPass2Args emits codec flags and custom sample rate', () => {
  const measured = {
    input_i: '-18.2',
    input_tp: '-1.5',
    input_lra: '6.4',
    input_thresh: '-28.9',
    target_offset: '0.2',
  };

  const alacArgs = buildLoudnormPass2Args('in.wav', 'out.m4a', 'youtube_spotify', measured, {
    codec: 'alac',
    sampleRateHz: 96000,
  });
  assert.ok(alacArgs.includes('-c:a'));
  assert.equal(alacArgs[alacArgs.indexOf('-c:a') + 1], 'alac');
  assert.equal(alacArgs[alacArgs.indexOf('-ar') + 1], '96000');

  const opusArgs = buildLoudnormPass2Args('in.wav', 'out.ogg', 'podcast', measured, {
    codec: 'opus',
    sampleRateHz: 48000,
  });
  assert.equal(opusArgs[opusArgs.indexOf('-c:a') + 1], 'libopus');
  assert.ok(opusArgs.includes('-vbr'));

  const flacArgs = buildLoudnormPass2Args('in.wav', 'out.flac', 'broadcast_ebu', measured, {
    codec: 'flac',
    sampleRateHz: 44100,
  });
  assert.equal(flacArgs[flacArgs.indexOf('-c:a') + 1], 'flac');
  assert.equal(flacArgs[flacArgs.indexOf('-ar') + 1], '44100');
});

// 2. S1-58: extractZipArchive allows filenames containing ".." while blocking "../" traversal
test('S1-58: extractZipArchive keeps photo..1.jpg and blocks ../traversal', async () => {
  assert.equal(isSafeZipEntryPath('photo..1.jpg'), true);
  assert.equal(isSafeZipEntryPath('folder/v1..2.txt'), true);
  assert.equal(isSafeZipEntryPath('../evil.txt'), false);
  assert.equal(isSafeZipEntryPath('nested/../../escape.txt'), false);
  assert.equal(isSafeZipEntryPath('/abs.txt'), false);
  assert.equal(isSafeZipEntryPath('C:/win.txt'), false);
  assert.equal(isSafeZipEntryPath('..\\win-traversal.txt'), false);

  const zip = new JSZip();
  zip.file('photo..1.jpg', 'valid-dots');
  const blob = await zip.generateAsync({type: 'blob'});
  const file = new File([blob], 'test.zip', {type: 'application/zip'});

  const extracted = await extractZipArchive(file);
  assert.equal(extracted.length, 1);
  assert.equal(extracted[0].name, 'photo..1.jpg');
  assert.equal(await extracted[0].blob.text(), 'valid-dots');
});

// 3. S1-12: createSevenZipArchive deduplicates colliding filenames instead of overwriting
test('S1-12: createSevenZipArchive preserves duplicate filenames without overwrite', async () => {
  const enc = new TextEncoder();
  const archiveBytes = await createSevenZipArchive([
    {name: 'report.txt', bytes: enc.encode('first-copy')},
    {name: 'report.txt', bytes: enc.encode('second-copy')},
    {name: 'sub/report.txt', bytes: enc.encode('third-copy')},
  ]);
  const extracted = await extractSevenZipArchive(archiveBytes);
  assert.equal(extracted.entries.length, 3);
  const texts = extracted.entries.map((e) => new TextDecoder().decode(e.bytes)).sort();
  assert.deepEqual(texts, ['first-copy', 'second-copy', 'third-copy']);
});

// 4. S1-56: exifReader reads BYTE type (1) GPSAltitudeRef for below-sea-level altitude
test('S1-56: readImageExif handles BYTE type GPSAltitudeRef=1 as negative altitude', async () => {
  // Build minimal valid JPEG with APP1 Exif (Little-Endian) containing IFD0 -> GPS IFD
  const buf = new ArrayBuffer(256);
  const view = new DataView(buf);
  const u8 = new Uint8Array(buf);
  // SOI + APP1 marker
  view.setUint16(0, 0xffd8, false);
  view.setUint16(2, 0xffe1, false);
  view.setUint16(4, 240, false); // segLen
  // "Exif\0\0"
  u8.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], 6);
  const tiff = 12;
  // "II" + 42 + first IFD offset (8)
  view.setUint16(tiff, 0x4949, false);
  view.setUint16(tiff + 2, 42, true);
  view.setUint32(tiff + 4, 8, true);

  // IFD0 at tiff + 8: 1 entry (GPSInfoIFDPointer 0x8825 -> offset 26)
  const ifd0 = tiff + 8;
  view.setUint16(ifd0, 1, true);
  view.setUint16(ifd0 + 2, 0x8825, true); // tag GPS pointer
  view.setUint16(ifd0 + 4, 4, true); // LONG
  view.setUint32(ifd0 + 6, 1, true); // count
  view.setUint32(ifd0 + 10, 26, true); // relative offset to GPS IFD

  // GPS IFD at tiff + 26: 6 entries (LatRef, Lat, LonRef, Lon, AltRef BYTE=1, Alt RATIONAL=430)
  const gpsIfd = tiff + 26;
  view.setUint16(gpsIfd, 6, true);
  const writeEntry = (idx, tag, type, count, val) => {
    const p = gpsIfd + 2 + idx * 12;
    view.setUint16(p, tag, true);
    view.setUint16(p + 2, type, true);
    view.setUint32(p + 4, count, true);
    view.setUint32(p + 8, val, true);
  };
  const latOff = 120;
  const lonOff = 144;
  const altOff = 168;
  // LatRef = 'N' (inline ASCII)
  writeEntry(0, 0x0001, 2, 2, 0x4e);
  // Lat = 31 deg 30 min 0 sec
  writeEntry(1, 0x0002, 5, 3, latOff);
  // LonRef = 'E'
  writeEntry(2, 0x0003, 2, 2, 0x45);
  // Lon = 35 deg 30 min 0 sec
  writeEntry(3, 0x0004, 5, 3, lonOff);
  // AltRef = 1 (BYTE type=1 -> below sea level)
  writeEntry(4, 0x0005, 1, 1, 1);
  // Alt = 430 / 1
  writeEntry(5, 0x0006, 5, 1, altOff);

  const writeRat = (relOff, num, den) => {
    view.setUint32(tiff + relOff, num, true);
    view.setUint32(tiff + relOff + 4, den, true);
  };
  writeRat(latOff, 31, 1);
  writeRat(latOff + 8, 30, 1);
  writeRat(latOff + 16, 0, 1);
  writeRat(lonOff, 35, 1);
  writeRat(lonOff + 8, 30, 1);
  writeRat(lonOff + 16, 0, 1);
  writeRat(altOff, 430, 1);

  const summary = await readImageExif(new Blob([u8], {type: 'image/jpeg'}));
  assert.equal(summary.hasExif, true);
  assert.ok(summary.gps);
  assert.equal(summary.gps.altitudeM, -430);
});

// 5. Contract tests for UI/engine fixes & Feature #1 / Feature #2
test('Stage 2 contracts: Crop, ToolFlow, ResultView, Converters, ImagePro, Develop, AudioPro, Processor', async () => {
  const read = (rel) => fs.readFile(path.join(REPO_ROOT, rel), 'utf8');

  // S1-09 & S1-10: CropEditor transform order + targetFileId
  const cropSrc = await read('src/components/CropEditor.tsx');
  assert.match(
    cropSrc,
    /scale\(\$\{straightenScale\}\)\s+rotate\(\$\{straightenDeg\}deg\)\s+scale\(\$\{\s*flipH\s*\?\s*-1\s*:\s*1/
  );
  assert.ok(cropSrc.includes('targetFileId?: string'));
  assert.ok(cropSrc.includes('targetFileId: activeFile.id'));

  // S1-10 & S1-13: ToolFlow uses targetFileId & catches custom async errors
  const toolFlowSrc = await read('src/components/ToolFlow.tsx');
  assert.ok(toolFlowSrc.includes('rect.targetFileId'));
  assert.ok(toolFlowSrc.includes('activeTarget.id !== primaryImg.id'));
  assert.ok(toolFlowSrc.includes('const [customError, setCustomError]'));
  assert.ok(toolFlowSrc.includes('onCustomError={setCustomError}'));

  // S1-13: ResultView catches ZIP errors
  const resultViewSrc = await read('src/components/ResultView.tsx');
  assert.ok(resultViewSrc.includes('const [zipError, setZipError]'));
  assert.ok(resultViewSrc.includes('setZipError('));

  // S1-11 & S1-37: MediaConvertersDrawer checks rc !== 0, syncs initialTab, localizes Data/Sync strings
  const drawerSrc = await read('src/components/MediaConvertersDrawer.tsx');
  assert.ok(drawerSrc.includes('if (rc !== 0)'));
  assert.ok(drawerSrc.includes('if (rc1 !== 0)'));
  assert.ok(drawerSrc.includes('if (rc2 !== 0)'));
  assert.ok(drawerSrc.includes('codec: audioCodec'));
  assert.match(drawerSrc, /if\s*\(open\)\s*\{\s*setTab\(initialTab\);/);
  assert.ok(!drawerSrc.includes('>Kaynak: JSON<'));
  assert.ok(!drawerSrc.includes('placeholder="±ms (örn. -250)"'));

  // S1-35: imageProOps revokes URL on decode error
  const imgProOpsSrc = await read('src/engine/imageProOps.ts');
  assert.match(imgProOpsSrc, /catch\s*\(err\)\s*\{\s*URL\.revokeObjectURL\(url\);/);

  // S1-36 & Feature #2: ImageDevelopPanel loadError, white backdrop, batch recipe apply
  const devSrc = await read('src/components/ImageDevelopPanel.tsx');
  assert.ok(devSrc.includes('loadTokenRef'));
  assert.ok(devSrc.includes('img.onerror'));
  assert.ok(devSrc.includes('fillWhite = false'));
  assert.ok(devSrc.includes('handleBatchApplyRecipe'));
  assert.ok(devSrc.includes('Apply Recipe to All'));
  const imgModalSrc = await read('src/components/ImageProStudioModal.tsx');
  assert.ok(imgModalSrc.includes('batchFiles={batchFiles}'));

  // S1-57: audioProOps preserves secondaryGain = 0
  const audioProSrc = await read('src/engine/audioProOps.ts');
  assert.ok(audioProSrc.includes('Number.isFinite(parsedGain) ? parsedGain : 0.85'));

  // Feature #1: processor.ts dynamically imports archiveExtras for RAR/7z inside ZIP_EXTRACT (0 static preload)
  const procSrc = await read('src/engine/processor.ts');
  assert.ok(!procSrc.includes("from './archiveExtras'"));
  assert.ok(procSrc.includes("await import('./archiveExtras')"));
  assert.ok(procSrc.includes('extractRarArchive'));
  assert.ok(procSrc.includes('extractSevenZipArchive'));
});
