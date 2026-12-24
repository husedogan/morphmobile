import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {tsImport} from 'tsx/esm/api';

const {
  buildPipKeyframesFromTrack,
  interpolateMotionKeyframes,
  rebaseMotionKeyframes,
  shiftMotionKeyframes,
  splitTextClipAtPlayhead,
} = await tsImport('../src/engine/videoTimelineEngine.ts', import.meta.url);

test('MorphEnginesPlugin.java implements AndroidKeyStore AES-GCM vault and streaming hashFile with path guard', () => {
  const javaSrc = fs.readFileSync(
    path.resolve('scripts/android-plugin/MorphEnginesPlugin.java'),
    'utf8'
  );

  // Zero deprecated EncryptedSharedPreferences
  assert.ok(!javaSrc.includes('EncryptedSharedPreferences'));
  assert.ok(!javaSrc.includes('androidx.security'));

  // AndroidKeyStore AES/GCM/NoPadding vault
  assert.ok(javaSrc.includes('AndroidKeyStore'));
  assert.ok(javaSrc.includes('AES/GCM/NoPadding'));
  assert.ok(javaSrc.includes('morph_vault_aes_v1'));
  assert.ok(javaSrc.includes('morph_secure_vault'));
  assert.ok(javaSrc.includes('public void saveVaultSecret(PluginCall call)'));
  assert.ok(javaSrc.includes('public void loadVaultSecret(PluginCall call)'));
  assert.ok(javaSrc.includes('public void deleteVaultSecret(PluginCall call)'));
  assert.ok(javaSrc.includes('AEADBadTagException'));
  assert.ok(javaSrc.includes('KeyPermanentlyInvalidatedException'));

  // Streaming hashFile with content:// and getCanonicalPath guard
  assert.ok(javaSrc.includes('public void hashFile(PluginCall call)'));
  assert.ok(javaSrc.includes('1024 * 1024'));
  assert.ok(javaSrc.includes('BufferedInputStream'));
  assert.ok(javaSrc.includes('content://'));
  assert.ok(javaSrc.includes('getCanonicalPath()'));
  assert.ok(javaSrc.includes('isAllowedHashFilePath'));
});

test('Bridge, cookieVault, and archiveExtras contracts for v1.4.9-beta.3', () => {
  const bridgeSrc = fs.readFileSync(path.resolve('src/engine/morphEnginesBridge.ts'), 'utf8').replace(/\r\n/g, '\n');
  const cookieSrc = fs.readFileSync(path.resolve('src/engine/cookieVault.ts'), 'utf8').replace(/\r\n/g, '\n');
  const drawerSrc = fs.readFileSync(path.resolve('src/components/DownloaderExtrasDrawer.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const archiveSrc = fs.readFileSync(path.resolve('src/engine/archiveExtras.ts'), 'utf8').replace(/\r\n/g, '\n');
  const extrasDrawerSrc = fs.readFileSync(path.resolve('src/components/VideoExtrasDrawer.tsx'), 'utf8').replace(/\r\n/g, '\n');

  assert.ok(bridgeSrc.includes('export async function deleteNativeVaultSecret('));
  assert.ok(cookieSrc.includes('clearCookieVaultStorage'));
  assert.ok(cookieSrc.includes('deleteNativeVaultSecret'));
  assert.ok(drawerSrc.includes('clearCookieVaultStorage'));
  assert.ok(archiveSrc.includes('locateFile: (p: string) => p'));
  assert.ok(extrasDrawerSrc.includes('onApplyMotionTrackToLayer'));
  assert.ok(extrasDrawerSrc.includes('Seçili Katmana Uygula'));
});

test('2D motion tracking: PiP ClipKeyframe mapping, interpolation, rebase, and splitTextClip compatibility', () => {
  const track = [
    {timeSec: 1.0, x: 0.5, y: 0.5},
    {timeSec: 3.0, x: 0.7, y: 0.3},
  ];
  const pipKfs = buildPipKeyframesFromTrack(track, 5, 1.2, 95);
  assert.equal(pipKfs.length, 2);
  assert.equal(pipKfs[0].timeOffsetSec, 0);
  assert.equal(pipKfs[0].posX, 0);
  assert.equal(pipKfs[0].posY, 0);
  assert.equal(pipKfs[0].zoom, 1.2);
  assert.equal(pipKfs[0].opacity, 95);
  assert.equal(pipKfs[1].timeOffsetSec, 2);
  assert.equal(pipKfs[1].posX, 20);
  assert.equal(pipKfs[1].posY, -20);

  const points = [
    {timeOffsetSec: 0, x: 0.2, y: 0.4},
    {timeOffsetSec: 4, x: 0.6, y: 0.8},
  ];
  const mid = interpolateMotionKeyframes(points, 2);
  assert.ok(mid);
  assert.ok(Math.abs(mid.x - 0.4) < 1e-6);
  assert.ok(Math.abs(mid.y - 0.6) < 1e-6);
  assert.equal(interpolateMotionKeyframes(undefined, 1), null);

  const rebased = rebaseMotionKeyframes(points, 2);
  assert.ok(rebased.first && rebased.second);
  assert.equal(rebased.first.length, 2);
  assert.equal(rebased.second.length, 2);
  assert.equal(rebased.first[1].timeOffsetSec, 2);
  assert.equal(rebased.second[0].timeOffsetSec, 0);
  assert.equal(rebased.second[1].timeOffsetSec, 2);

  // Split text clip with motionKeyframes preserves both halves cleanly
  const textClip = {
    id: 'txt-1',
    text: 'Test',
    timelineStart: 0,
    durationSec: 4,
    fontFamily: 'Inter',
    fontSize: 'md',
    textColor: '#fff',
    bgEnabled: false,
    bgColor: '#000',
    strokeColor: '#000',
    strokeWidth: 0,
    shadowEnabled: true,
    align: 'center',
    posY: 'bottom',
    animation: 'none',
    motionKeyframes: points,
  };
  const split = splitTextClipAtPlayhead([textClip], 'txt-1', 2, 30);
  assert.equal(split.didSplit, true);
  assert.equal(split.textClips.length, 2);
  assert.ok(split.textClips[0].motionKeyframes);
  assert.ok(split.textClips[1].motionKeyframes);
  assert.ok(Math.abs(split.textClips[1].motionKeyframes[0].x - 0.4) < 1e-6);
});

test('Round 9.3 fixes: focusTrap tabIndex>=0, relative PiP offset + zoom/opacity/rotation curves, group clamp, PDF editor', () => {
  // F-45 & F-56: relative PiP offset (0,0 at frame 0) + preserve zoom/opacity/rotation curves
  const existing = [
    {id: 'r0', timeOffsetSec: 0, zoom: 1.0, opacity: 80, rotation: 10},
    {id: 'r1', timeOffsetSec: 4, zoom: 1.4, opacity: 100, rotation: 50},
  ];
  const pipKfs = buildPipKeyframesFromTrack(
    [
      {timeSec: 0, x: 0.4, y: 0.4, w: 0.2, h: 0.2}, // first center = 0.5, 0.5
      {timeSec: 2, x: 0.6, y: 0.2, w: 0.2, h: 0.2}, // delta = +0.2, -0.2 => +20, -20
    ],
    5,
    1.1,
    90,
    existing
  );
  assert.equal(pipKfs[0].posX, 0);
  assert.equal(pipKfs[0].posY, 0);
  assert.equal(pipKfs[0].zoom, 1);
  assert.equal(pipKfs[0].opacity, 80);
  assert.equal(pipKfs[0].rotation, 10);
  assert.equal(pipKfs[1].posX, 20);
  assert.equal(pipKfs[1].posY, -20);
  assert.equal(pipKfs[1].zoom, 1.2);
  assert.equal(pipKfs[1].opacity, 90);
  assert.equal(pipKfs[1].rotation, 30);

  // F-55: shiftMotionKeyframes uses shared group clamp so relative distance stays identical
  const shifted = shiftMotionKeyframes(
    [
      {timeOffsetSec: 0, x: 0.2, y: 0.3},
      {timeOffsetSec: 1, x: 0.95, y: 0.05},
    ],
    0.1,
    -0.1
  );
  assert.ok(shifted);
  assert.ok(Math.abs(shifted[1].x - shifted[0].x - 0.75) < 1e-6);
  assert.ok(Math.abs(shifted[0].y - shifted[1].y - 0.25) < 1e-6);

  // F-42, F-52, F-48, F-54, F-67..F-71 source contracts
  const trapSrc = fs.readFileSync(path.resolve('src/utils/focusTrap.ts'), 'utf8').replace(/\r\n/g, '\n');
  const guideSrc = fs.readFileSync(path.resolve('src/components/SystemGuideFaqPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const searchSrc = fs.readFileSync(path.resolve('src/components/GlobalSearchOverlay.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const tabBarSrc = fs.readFileSync(path.resolve('src/components/MorphTabBar.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const dlDrawerSrc = fs.readFileSync(path.resolve('src/components/DownloaderExtrasDrawer.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const pdfEditSrc = fs.readFileSync(path.resolve('src/components/PdfDirectEditModal.tsx'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(trapSrc.includes('el.tabIndex >= 0'));
  assert.ok(guideSrc.includes('useModalFocusTrap'));
  assert.ok(guideSrc.includes('queryCollapsedIds'));
  assert.ok(searchSrc.includes('role="combobox"'));
  assert.ok(searchSrc.includes('role="listbox"'));
  assert.ok(searchSrc.includes('aria-activedescendant'));
  assert.ok(tabBarSrc.includes('idPrefix'));
  assert.ok(tabBarSrc.includes('ArrowRight'));
  assert.ok(dlDrawerSrc.includes('One-time migration'));
  assert.ok(pdfEditSrc.includes('zoomPct'));
  assert.ok(pdfEditSrc.includes('draggingOverlay'));
  assert.ok(pdfEditSrc.includes('distToSegment'));
  assert.ok(pdfEditSrc.includes('includeDate'));
});
