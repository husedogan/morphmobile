import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {tsImport} from 'tsx/esm/api';

const {slideTouchingRowVideoClips} = await tsImport(
  '../src/engine/videoTimelineEngine.ts',
  import.meta.url
);

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');

function makeClip(id, timelineStart, durSec, overrides = {}) {
  return {
    id,
    label: id,
    sourceStart: 0,
    sourceEnd: durSec,
    timelineStart,
    speed: 1,
    reversed: false,
    volume: 1,
    muted: false,
    transitionIn: 'none',
    transitionDurationSec: 0.5,
    trackIndex: 0,
    layerMode: 'video',
    ...overrides,
  };
}

test('slideTouchingRowVideoClips pushes a touching 3-clip chain rightward in lockstep', () => {
  const init = [makeClip('a', 0, 5), makeClip('b', 5, 5), makeClip('c', 10, 5)];
  const next = slideTouchingRowVideoClips(init, 'a', 2, 30, false);
  assert.ok(next);
  assert.equal(next.find((c) => c.id === 'a').timelineStart, 2);
  assert.equal(next.find((c) => c.id === 'b').timelineStart, 7);
  assert.equal(next.find((c) => c.id === 'c').timelineStart, 12);
});

test('slideTouchingRowVideoClips slides across a gap, pushes on contact, and cleanly un-pushes on rollback', () => {
  const init = [makeClip('a', 0, 4), makeClip('b', 6, 4), makeClip('c', 10, 4)];

  // Within gap: only A moves
  const inGap = slideTouchingRowVideoClips(init, 'a', 1, 30, false);
  assert.equal(inGap.find((c) => c.id === 'a').timelineStart, 1);
  assert.equal(inGap.find((c) => c.id === 'b').timelineStart, 6);
  assert.equal(inGap.find((c) => c.id === 'c').timelineStart, 10);

  // Past contact: A pushes B and C together
  const pushed = slideTouchingRowVideoClips(init, 'a', 3.5, 30, false);
  assert.equal(pushed.find((c) => c.id === 'a').timelineStart, 3.5);
  assert.equal(pushed.find((c) => c.id === 'b').timelineStart, 7.5);
  assert.equal(pushed.find((c) => c.id === 'c').timelineStart, 11.5);

  // Pulling back in same gesture from init snapshot restores B & C
  const pulledBack = slideTouchingRowVideoClips(init, 'a', 1.5, 30, false);
  assert.equal(pulledBack.find((c) => c.id === 'a').timelineStart, 1.5);
  assert.equal(pulledBack.find((c) => c.id === 'b').timelineStart, 6);
  assert.equal(pulledBack.find((c) => c.id === 'c').timelineStart, 10);
});

test('slideTouchingRowVideoClips pushes a touching chain leftward and stops solidly at 00:00 with zero overlap', () => {
  const init = [makeClip('a', 2, 3), makeClip('b', 5, 4), makeClip('c', 9, 4)];

  // Push C left by 1s -> chain shifts left by 1s
  const shift1 = slideTouchingRowVideoClips(init, 'c', 8, 30, false);
  assert.equal(shift1.find((c) => c.id === 'a').timelineStart, 1);
  assert.equal(shift1.find((c) => c.id === 'b').timelineStart, 4);
  assert.equal(shift1.find((c) => c.id === 'c').timelineStart, 8);

  // Push C hard left past 00:00 floor -> packs cleanly at [0..3][3..7][7..11]
  const clamped = slideTouchingRowVideoClips(init, 'c', 4, 30, false);
  assert.equal(clamped.find((c) => c.id === 'a').timelineStart, 0);
  assert.equal(clamped.find((c) => c.id === 'b').timelineStart, 3);
  assert.equal(clamped.find((c) => c.id === 'c').timelineStart, 7);
});

test('slideTouchingRowVideoClips allows pulling away to open a gap without dragging neighbor', () => {
  const init = [makeClip('a', 2, 3), makeClip('b', 5, 4)];

  const pullLeft = slideTouchingRowVideoClips(init, 'a', 0.5, 30, false);
  assert.equal(pullLeft.find((c) => c.id === 'a').timelineStart, 0.5);
  assert.equal(pullLeft.find((c) => c.id === 'b').timelineStart, 5);

  const pullRight = slideTouchingRowVideoClips(init, 'b', 7, 30, false);
  assert.equal(pullRight.find((c) => c.id === 'a').timelineStart, 2);
  assert.equal(pullRight.find((c) => c.id === 'b').timelineStart, 7);
});

test('slideTouchingRowVideoClips isolates rows (V2 PiP clips push each other without shifting V1) and returns null for single-clip rows', () => {
  const singleRow = [makeClip('only', 1, 4)];
  assert.equal(slideTouchingRowVideoClips(singleRow, 'only', 3, 30, false), null);

  const mixed = [
    makeClip('v1', 0, 12, {trackIndex: 0, layerMode: 'video'}),
    makeClip('p1', 1, 3, {trackIndex: 1, layerMode: 'pip'}),
    makeClip('p2', 4, 3, {trackIndex: 1, layerMode: 'pip'}),
  ];
  const next = slideTouchingRowVideoClips(mixed, 'p1', 3, 30, false);
  assert.ok(next);
  assert.equal(next.find((c) => c.id === 'v1').timelineStart, 0);
  assert.equal(next.find((c) => c.id === 'p1').timelineStart, 3);
  assert.equal(next.find((c) => c.id === 'p2').timelineStart, 6);
});

test('Centered playhead cap without inner overflow-x-clip, unified chrome padding, and A1/V1 z-index layering remain intact', () => {
  const timelineSrc = read('src/components/VideoEditor/MultiTrackTimeline.tsx');
  const previewSrc = read('src/components/VideoEditor/PreviewMonitor.tsx');
  const headerSrc = read('src/components/VideoEditor/StudioHeader.tsx');
  const dockSrc = read('src/components/VideoEditor/StudioDock.tsx');

  assert.ok(timelineSrc.includes("timelineZoom <= 1.001 ? 'overflow-y-auto overflow-x-hidden' : 'overflow-auto'"));
  assert.equal(timelineSrc.includes('relative flex flex-col overflow-x-clip'), false);
  assert.ok(timelineSrc.includes('clamp(12px, ${playheadPct}%, calc(100% - 12px))'));
  assert.ok(previewSrc.includes('clamp(1px, ${playheadPct.toFixed(4)}%, calc(100% - 1px))'));
  assert.ok(headerSrc.includes('min-h-11 px-1 py-1 sm:min-h-12 sm:px-2'));
  assert.ok(dockSrc.includes('bg-[#08080A] px-1 sm:px-2'));
});
