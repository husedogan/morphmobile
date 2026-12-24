import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {tsImport} from 'tsx/esm/api';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const {resolveMotionTrackTargetLayer} = await tsImport('../src/engine/videoTimelineEngine.ts', import.meta.url);
const {inspectPickedFile} = await tsImport('../src/engine/fileInspector.ts', import.meta.url);
const {createTarBytes, gzipBytes} = await tsImport('../src/engine/archiveExtras.ts', import.meta.url);
const {DEFAULT_PREFS} = await tsImport('../src/engine/libraryDb.ts', import.meta.url);
const {validateImportedPrefsPatch} = await tsImport('../src/engine/prefsBackup.ts', import.meta.url);

test('beta.17 O-3 & O-16: Settings -> Experimental -> Diğer exposes dlPoToken/dlProxyUrl/dlForceH264 (Slot 21) and expMotionTrackPriority (Slot 22)', () => {
  const settingsSrc = fs.readFileSync(path.join(ROOT, 'src/components/SettingsScreen.tsx'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(settingsSrc.includes('21 · İndirici Gelişmiş (PO Token · Proxy · H.264)'));
  assert.ok(settingsSrc.includes('prefs.dlPoToken'));
  assert.ok(settingsSrc.includes('prefs.dlProxyUrl'));
  assert.ok(settingsSrc.includes('prefs.dlForceH264'));
  assert.ok(settingsSrc.includes('22 · Hareket Takibi Hedef Önceliği'));
  assert.ok(settingsSrc.includes('expMotionTrackPriority'));

  assert.equal(DEFAULT_PREFS.expMotionTrackPriority, 'pip_first');
  const validPatch = validateImportedPrefsPatch({expMotionTrackPriority: 'shape_first'}, {includeExperimental: true});
  assert.equal(validPatch?.expMotionTrackPriority, 'shape_first');
  const invalidPatch = validateImportedPrefsPatch({expMotionTrackPriority: 'bogus'}, {includeExperimental: true});
  assert.equal(invalidPatch, null);
});

test('beta.17 O-16: resolveMotionTrackTargetLayer keeps label and apply strictly identical across pip_first and shape_first', () => {
  const baseParams = {
    selectedLayerType: 'video',
    selectedTextId: 't1',
    selectedClipId: 'pip1',
    selectedShapeId: 's1',
    textClips: [{id: 't1', text: 'Merhaba'}],
    videoClips: [
      {id: 'main1', label: 'Ana Video', isPip: false},
      {id: 'pip1', label: 'Sticker PiP', isPip: true},
    ],
    shapeClips: [{id: 's1', label: 'Ok Şekli'}],
  };

  // Default pip_first: when video PiP and shape are both selected, targets PiP consistently
  const pipRes = resolveMotionTrackTargetLayer({...baseParams, priority: 'pip_first'});
  assert.equal(pipRes?.kind, 'pip');
  assert.equal(pipRes?.id, 'pip1');
  assert.equal(pipRes?.labelTr, 'PiP: Sticker PiP');

  // shape_first: targets Shape consistently for both label and apply
  const shapeRes = resolveMotionTrackTargetLayer({...baseParams, priority: 'shape_first'});
  assert.equal(shapeRes?.kind, 'shape');
  assert.equal(shapeRes?.id, 's1');
  assert.equal(shapeRes?.labelTr, 'Şekil: Ok Şekli');

  // Text always wins when selectedLayerType === 'text'
  const textRes = resolveMotionTrackTargetLayer({...baseParams, selectedLayerType: 'text', priority: 'shape_first'});
  assert.equal(textRes?.kind, 'text');
  assert.equal(textRes?.id, 't1');

  // VideoEditor.tsx uses resolveMotionTrackTargetLayer in both targetLayerLabel and onApplyMotionTrackToLayer
  const veSrc = fs.readFileSync(path.join(ROOT, 'src/components/VideoEditor.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const calls = veSrc.match(/resolveMotionTrackTargetLayer\(\{/g) || [];
  assert.ok(calls.length >= 2, 'VideoEditor must use resolveMotionTrackTargetLayer for both label and apply');
});

test('beta.17 O-10: fileInspector inspects TAR and TAR.GZ archives accurately and reports RAR/7Z cleanly', async () => {
  const tarBytes = createTarBytes([
    {name: 'docs/readme.txt', bytes: new TextEncoder().encode('hello tar')},
    {name: 'data/item.json', bytes: new TextEncoder().encode('{"ok":true}')},
  ]);

  const tarFile = new File([tarBytes], 'bundle.tar', {type: 'application/x-tar'});
  const tarInfo = await inspectPickedFile({
    id: 'tar-1',
    file: tarFile,
    name: 'bundle.tar',
    baseName: 'bundle',
    ext: 'tar',
    mime: 'application/x-tar',
    size: tarFile.size,
    kind: 'archive',
  });
  assert.equal(tarInfo.details, '2 arşiv içi dosya (TAR)');

  const tgzBytes = await gzipBytes(tarBytes);
  const tgzFile = new File([tgzBytes], 'bundle.tar.gz', {type: 'application/gzip'});
  const tgzInfo = await inspectPickedFile({
    id: 'tgz-1',
    file: tgzFile,
    name: 'bundle.tar.gz',
    baseName: 'bundle.tar',
    ext: 'gz',
    mime: 'application/gzip',
    size: tgzFile.size,
    kind: 'archive',
  });
  assert.equal(tgzInfo.details, '2 arşiv içi dosya (TAR.GZ)');

  // Malformed .rar should report explicit RAR fallback rather than silently dropping to raw MIME
  const fakeRar = new File([new Uint8Array([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x00, 0x00])], 'locked.rar', {
    type: 'application/vnd.rar',
  });
  const rarInfo = await inspectPickedFile({
    id: 'rar-1',
    file: fakeRar,
    name: 'locked.rar',
    baseName: 'locked',
    ext: 'rar',
    mime: 'application/vnd.rar',
    size: fakeRar.size,
    kind: 'archive',
  });
  assert.ok(rarInfo.details.includes('RAR'), `Expected explicit RAR detail, got: ${rarInfo.details}`);
});

test('beta.17 O-13 & O-14: Boomerang and Video->GIF/WebP surface duration and mute caps in filenames and UI', () => {
  const ffSrc = fs.readFileSync(path.join(ROOT, 'src/engine/ffmpegOps.ts'), 'utf8').replace(/\r\n/g, '\n');
  const tfSrc = fs.readFileSync(path.join(ROOT, 'src/components/ToolFlow.tsx'), 'utf8').replace(/\r\n/g, '\n');

  assert.ok(ffSrc.includes('outName = `${curFile.baseName}-${gifDur}s.gif`;'));
  assert.ok(ffSrc.includes('outName = `${curFile.baseName}-${webpDur}s.webp`;'));
  assert.ok(ffSrc.includes('outName = `${curFile.baseName}-boomerang-${boomSec}s-muted.mp4`;'));

  assert.ok(tfSrc.includes('const isVideoToWebp = firstKind === \'video\' && fmtLower === \'webp\';'));
  assert.ok(tfSrc.includes('GIF çıktısı ilk 5 sn ile sınırlandı'));
  assert.ok(tfSrc.includes('Animasyonlu WebP ilk 8 sn ile sınırlandı'));
  assert.ok(tfSrc.includes('maks. 20 sn sınır'));
});

test('beta.17 O-15: AudioProStudio live Web Audio preview wires targetLufs gain and autoDucking envelope follower', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/AudioProStudio.tsx'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(src.includes('lufsGain: GainNode;'));
  assert.ok(src.includes('duckAnalyser: AnalyserNode;'));
  assert.ok(src.includes('duckGain: GainNode;'));
  assert.ok(src.includes('computeLiveLufsGain'));
  assert.ok(src.includes('autoDuckingRef.current'));
  assert.ok(src.includes('nodes.lufsGain.gain.setTargetAtTime(computeLiveLufsGain()'));
  assert.ok(src.includes('curNodes.duckGain.gain.setTargetAtTime(targetDuckG'));
});
