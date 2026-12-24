import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');

test('S1-05 [F-43]: Text & Shape motionKeyframes flow from VideoEditor to FFmpeg video & snapshot export', () => {
  const veSrc = readSrc('src/components/VideoEditor.tsx');
  const ffSrc = readSrc('src/engine/ffmpegOps.ts');

  // VideoEditor centers text on canvas when motionKeyframes exist and downsamples/attaches them
  assert.ok(veSrc.includes('const hasMotionTrack = Boolean(tItem.motionKeyframes && tItem.motionKeyframes.length > 0)'));
  assert.ok(veSrc.includes('downsampleMotionKeyframes'));
  assert.ok(veSrc.includes('motionOriginSec: startSec'));
  assert.ok(veSrc.includes('payload.shapeOverlayPngsJson = JSON.stringify('));

  // ffmpegOps parses motionKeyframes on shapes, text overlays, and shapeOverlayPngs
  assert.ok(ffSrc.includes('const parseMotionTrackPoints ='));
  assert.ok(ffSrc.includes('const buildMotionAxisExpr ='));
  assert.ok(ffSrc.includes('const evalMotionPointAt ='));
  assert.ok(ffSrc.includes('options.shapeOverlayPngsJson'));

  // Text overlay video & snapshot both evaluate motionKeyframes
  assert.ok(ffSrc.includes('const mxExpr = buildMotionAxisExpr(item.motionKeyframes!, \'x\', motionTimeVar)'));
  assert.ok(ffSrc.includes('const pt = evalMotionPointAt(txt.motionKeyframes, Math.max(0, timelinePlayheadSec - originSec))'));

  // Shape blur_box/pixelate_box use dynamic crop/overlay expressions when motionKeyframes exist
  assert.ok(ffSrc.includes('const hasShpMotion = Boolean(shp.motionKeyframes && shp.motionKeyframes.length > 0)'));
  assert.ok(ffSrc.includes('crop=${bw}:${bh}:${bxExpr}:${byExpr}'));
});

test('S1-06: Vector shapes (rect, circle, arrow + rotation) rasterized to RGBA PNG overlays', () => {
  const veSrc = readSrc('src/components/VideoEditor.tsx');
  const ffSrc = readSrc('src/engine/ffmpegOps.ts');

  assert.ok(veSrc.includes('const buildVectorShapeOverlays = useCallback'));
  assert.ok(veSrc.includes("shape.shapeType === 'circle'"));
  assert.ok(veSrc.includes("shape.shapeType === 'arrow'"));
  assert.ok(veSrc.includes('ctx.rotate((rotDeg * Math.PI) / 180)'));

  // ffmpegOps composites shapeOverlayPngs and skips duplicate drawbox for rasterized rects
  assert.ok(ffSrc.includes('shapeOverlayPngs.forEach((sov, pIdx) =>'));
  assert.ok(ffSrc.includes("shp.shapeType === 'rect' && !shapeOverlayPngIds.has(shp.id)"));
  assert.ok(ffSrc.includes('const activeSnapShapes = shapeOverlayPngs.filter'));
});

test('S1-07: PiP export supports rotateDeg/flipH/flipV, centered zoom, animated opacity, and blendMode', () => {
  const ffSrc = readSrc('src/engine/ffmpegOps.ts');

  // Per-clip rotate/flip in pipPreOps
  assert.ok(ffSrc.includes("if (ov.rotateDeg === 90) pipPreOps.push('transpose=1')"));
  assert.ok(ffSrc.includes("if (ov.flipH) pipPreOps.push('hflip')"));
  assert.ok(ffSrc.includes("if (ov.flipV) pipPreOps.push('vflip')"));

  // Animated PiP opacity via geq alpha expression
  assert.ok(ffSrc.includes('const hasAnimPipOpacity ='));
  assert.ok(ffSrc.includes("geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*(${pipAlphaExpr})'"));

  // Center-origin dynamic PiP zoom compensation
  assert.ok(ffSrc.includes('const zoomCenterX = hasPipKfZoom ? `+(${pipW}-w)/2` : \'\''));
  assert.ok(ffSrc.includes('const zoomCenterY = hasPipKfZoom ? `+(${pipH}-h)/2` : \'\''));

  // Non-full-frame PiP blendMode compositing via full-frame pad + blend + alphamerge
  assert.ok(ffSrc.includes('if (ovBlend && !isFullFrame)'));
  assert.ok(ffSrc.includes('alphaextract[bpmask${ovIdx}]'));
  assert.ok(ffSrc.includes('alphamerge[bpmasked${ovIdx}]'));
});

test('S1-08: Audio volume keyframe envelope runs AFTER atempo/areverse and inside buildRampAudioGraph', () => {
  const ffSrc = readSrc('src/engine/ffmpegOps.ts');

  // In buildAudioChain, volume envelope appears after areverse
  const buildAudioStart = ffSrc.indexOf('const buildAudioChain =');
  const buildRampStart = ffSrc.indexOf('const buildRampAudioGraph =');
  assert.ok(buildAudioStart > 0 && buildRampStart > buildAudioStart);
  const buildAudioBody = ffSrc.slice(buildAudioStart, buildRampStart);
  const idxAtempo = buildAudioBody.indexOf('buildAtempoChain(effSpeed');
  const idxAreverse = buildAudioBody.indexOf("af.push('areverse')");
  const idxVolEnv = buildAudioBody.indexOf('const volEnvExpr = buildVolumeEnvelopeExpr(');
  assert.ok(idxAtempo > 0 && idxAreverse > idxAtempo && idxVolEnv > idxAreverse);

  // buildRampAudioGraph includes volumeKeyframes, pan, preservePitch, and loudnormLufs14
  const attachAudioStart = ffSrc.indexOf('const attachAudioComplex =', buildRampStart);
  const rampBody = ffSrc.slice(buildRampStart, attachAudioStart);
  assert.ok(rampBody.includes('volumeKeyframes?: AudioVolumeKeyframe[]'));
  assert.ok(rampBody.includes('const rampVolEnvExpr = buildVolumeEnvelopeExpr('));
  assert.ok(rampBody.includes('const rampPan = buildStereoPanFilter(p.pan)'));
  assert.ok(rampBody.includes('p.preservePitch !== false'));
  assert.ok(rampBody.includes("loudnorm=I=-14:TP=-1.5:LRA=11"));

  // PiP audio also applies volume envelope after atempo/areverse
  const pipAudioStart = ffSrc.indexOf('const ovPan = buildStereoPanFilter(ov.audioPan)');
  assert.ok(pipAudioStart > 0);
  const pipAudioSlice = ffSrc.slice(pipAudioStart, pipAudioStart + 650);
  assert.ok(pipAudioSlice.indexOf("aChain.push('areverse')") < pipAudioSlice.indexOf('const ovVolExpr = buildVolumeEnvelopeExpr('));
});

test('S1-31: Timeline keyframe & shape drags commit undo snapshots and guard pointerId', () => {
  const veSrc = readSrc('src/components/VideoEditor.tsx');
  const tlSrc = readSrc('src/components/VideoEditor/MultiTrackTimeline.tsx');

  assert.ok(veSrc.includes('const handleMoveShapeClip = (shapeId: string, nextStartSec: number, commit = false)'));
  assert.ok(/handleMoveKeyframe\s*=\s*\([\s\S]{0,120}nextOffsetSec:\s*number,\s*commit\s*=\s*false/.test(veSrc));
  assert.ok(veSrc.includes('if (commit) commitDragSnapshot();'));

  // MultiTrackTimeline filters pointerId in both startKeyframeDiamondDrag and startShapeClipDrag
  const kfStart = tlSrc.indexOf('const startKeyframeDiamondDrag =');
  const shpStart = tlSrc.indexOf('const startShapeClipDrag =');
  assert.ok(kfStart > 0 && shpStart > kfStart);
  const kfBody = tlSrc.slice(kfStart, shpStart);
  const shpBody = tlSrc.slice(shpStart, shpStart + 1600);
  assert.ok(kfBody.includes('const pointerId = e.pointerId;'));
  assert.ok((kfBody.match(/if \(ev\.pointerId !== pointerId\) return;/g) || []).length >= 3);
  assert.ok(shpBody.includes('const pointerId = e.pointerId;'));
  assert.ok((shpBody.match(/if \(ev\.pointerId !== pointerId\) return;/g) || []).length >= 3);
});

test('S1-32: Opacity keyframes allow 0% without clamping to 5%', () => {
  const ffSrc = readSrc('src/engine/ffmpegOps.ts');

  assert.ok(ffSrc.includes('opacity: Math.min(100, Math.max(0, Number.isFinite(normOp) ? normOp : 100))'));
  assert.ok(ffSrc.includes('(k) => Math.max(0, Math.min(1, (Number.isFinite(k.opacity) ? k.opacity : 100) / 100))'));
});

test('S1-33 & S1-34: AudioContext closed in VideoExtrasDrawer; real native check passed to deviceGuard', () => {
  const extrasSrc = readSrc('src/components/VideoExtrasDrawer.tsx');
  const popupsSrc = readSrc('src/components/VideoEditor/EditorPopups.tsx');

  // AudioContext cleanup in playSfx and analyzeAudioForBeats
  const playSfxSlice = extrasSrc.slice(extrasSrc.indexOf('const playSfx ='), extrasSrc.indexOf('const downloadSfx ='));
  assert.ok(playSfxSlice.includes('src.onended = () =>'));
  assert.ok(playSfxSlice.includes('ctx.close()'));

  const beatSlice = extrasSrc.slice(
    extrasSrc.indexOf('const analyzeAudioForBeats ='),
    extrasSrc.indexOf('const ratioDims:')
  );
  assert.ok(beatSlice.includes('finally {'));
  assert.ok(beatSlice.includes('ctx.close()'));

  // Real isWasm check in both VideoExtrasDrawer and EditorPopups
  assert.ok(extrasSrc.includes('isWasm: !(isNativeApp() && hasNativeFfmpeg())'));
  assert.ok(popupsSrc.includes('isWasm: !(isNativeApp() && hasNativeFfmpeg())'));
  assert.ok(!popupsSrc.includes('isWasm: true'));
  assert.ok(!extrasSrc.includes('isWasm: true'));
});

test('S1-55: Plain .json project import persists to IndexedDB', () => {
  const storageSrc = readSrc('src/engine/projectStorage.ts');
  const jsonBranchStart = storageSrc.indexOf("if (file.name.toLowerCase().endsWith('.json'))");
  const jsonBranchEnd = storageSrc.indexOf('const zip = await JSZip.loadAsync(file);');
  assert.ok(jsonBranchStart > 0 && jsonBranchEnd > jsonBranchStart);
  const jsonBranch = storageSrc.slice(jsonBranchStart, jsonBranchEnd);
  assert.ok(jsonBranch.includes('await saveNleProjectIdb(hydratedJsonProject, null);'));
});

test('Red lines preserved: aresample=44100, libvpx -b:v 1.8M, split_cut intact', () => {
  const ffSrc = readSrc('src/engine/ffmpegOps.ts');
  assert.ok(ffSrc.includes('aresample=44100'));
  assert.ok(!ffSrc.includes("'-b:v', '0'"));
  assert.ok(ffSrc.includes("'-c:v', 'libvpx', '-b:v', '1.8M'"));
});
