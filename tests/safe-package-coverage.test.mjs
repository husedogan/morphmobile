import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {PDFDocument} from 'pdf-lib';
import {tsImport} from 'tsx/esm/api';

const {
  resolveOutputDimensions,
  splitVideoClipAtPlayhead,
  trimVideoClipHandle,
  clipTimelineDuration,
} = await tsImport('../src/engine/videoTimelineEngine.ts', import.meta.url);

const {
  cleanMediaPageTitle,
  detectPlatformFromUrl,
  estimateSizeByQuality,
  isGenericMediaLabel,
  validateLinkInput,
} = await tsImport('../src/engine/linkMetadata.ts', import.meta.url);

const {
  auditPdfSpace,
  fillAndFlattenPdfForm,
  readPdfFormFields,
  toAsciiSafePdfText,
} = await tsImport('../src/engine/pdfProExtras.ts', import.meta.url);

const root = process.cwd();
const readSrc = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');

function makeVideoClip(id, timelineStart, sourceStart, sourceEnd, overrides = {}) {
  return {
    id,
    label: id,
    sourceStart,
    sourceEnd,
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

// ---------------------------------------------------------------------------
// 1. VideoEditor timeline trim, split, and output dimension invariants
// ---------------------------------------------------------------------------

test('splitVideoClipAtPlayhead splits clip cleanly at interior playhead and preserves total span', () => {
  const initial = [makeVideoClip('clip-1', 0, 0, 10)];
  const res = splitVideoClipAtPlayhead(initial, 'clip-1', 4, 30);

  assert.equal(res.didSplit, true);
  assert.equal(res.clips.length, 2);
  assert.ok(res.firstClipId && res.secondClipId);

  const [first, second] = res.clips;
  assert.ok(Math.abs(first.sourceEnd - 4) < 0.05);
  assert.ok(Math.abs(second.sourceStart - 4) < 0.05);
  assert.ok(Math.abs(second.timelineStart - 4) < 0.05);
  const totalDur = clipTimelineDuration(first) + clipTimelineDuration(second);
  assert.ok(Math.abs(totalDur - 10) < 0.05);
});

test('splitVideoClipAtPlayhead refuses to split too close to clip start or end', () => {
  const initial = [makeVideoClip('clip-1', 0, 0, 10)];

  const nearStart = splitVideoClipAtPlayhead(initial, 'clip-1', 0.02, 30);
  assert.equal(nearStart.didSplit, false);
  assert.equal(nearStart.clips.length, 1);

  const nearEnd = splitVideoClipAtPlayhead(initial, 'clip-1', 9.98, 30);
  assert.equal(nearEnd.didSplit, false);
  assert.equal(nearEnd.clips.length, 1);
});

test('trimVideoClipHandle clamps left and right trim handles within source bounds and min duration', () => {
  const initial = [makeVideoClip('clip-1', 0, 0, 10)];

  // Trim right handle inward to 6s
  const rightTrimmed = trimVideoClipHandle(initial, 'clip-1', 'right', 6, 10, 30);
  assert.ok(Math.abs(rightTrimmed[0].sourceEnd - 6) < 0.05);

  // Trim left handle inward to 2s
  const leftTrimmed = trimVideoClipHandle(rightTrimmed, 'clip-1', 'left', 2, 10, 30);
  assert.ok(Math.abs(leftTrimmed[0].sourceStart - 2) < 0.05);
  assert.ok(Math.abs(clipTimelineDuration(leftTrimmed[0]) - 4) < 0.05);

  // Attempting to trim right handle past maxSourceDuration clamps to 10s
  const clampedMax = trimVideoClipHandle(initial, 'clip-1', 'right', 25, 10, 30);
  assert.ok(clampedMax[0].sourceEnd <= 10);

  // Attempting to collapse left handle past right handle preserves positive minimum duration (4 frames @ 30fps)
  const clampedMin = trimVideoClipHandle(initial, 'clip-1', 'left', 9.99, 10, 30);
  assert.ok(clampedMin[0].sourceEnd - clampedMin[0].sourceStart >= 4 / 30 - 0.001);
});

test('resolveOutputDimensions guarantees even H.264 dimensions, handles rotation, and respects resolution cap', () => {
  const landscape = resolveOutputDimensions({
    sourceWidth: 1920,
    sourceHeight: 1080,
    maxShortEdge: 720,
  });
  assert.equal(landscape.w % 2, 0);
  assert.equal(landscape.h % 2, 0);
  assert.equal(landscape.h, 720);
  assert.equal(landscape.w, 1280);

  const rotated = resolveOutputDimensions({
    sourceWidth: 1920,
    sourceHeight: 1080,
    rotateDeg: 90,
  });
  assert.equal(rotated.w, 1080);
  assert.equal(rotated.h, 1920);

  const oddInput = resolveOutputDimensions({
    sourceWidth: 853,
    sourceHeight: 479,
  });
  assert.equal(oddInput.w % 2, 0);
  assert.equal(oddInput.h % 2, 0);
});

// ---------------------------------------------------------------------------
// 2. LinkDownloader quality sizing, platform detection, and label cleaning
// ---------------------------------------------------------------------------

test('estimateSizeByQuality orders video & audio quality tiers monotonically and scales with duration', () => {
  const s360 = estimateSizeByQuality('360p', 120);
  const s480 = estimateSizeByQuality('480p', 120);
  const s720 = estimateSizeByQuality('720p', 120);
  const s1080 = estimateSizeByQuality('1080p', 120);
  const s2160 = estimateSizeByQuality('2160p', 120);

  assert.ok(s360 > 0);
  assert.ok(s360 < s480);
  assert.ok(s480 < s720);
  assert.ok(s720 < s1080);
  assert.ok(s1080 < s2160);

  assert.ok(estimateSizeByQuality('opus_160', 120) < estimateSizeByQuality('mp3_320', 120));
  assert.ok(estimateSizeByQuality('mp3_320', 120) < estimateSizeByQuality('flac', 120));

  const s720Double = estimateSizeByQuality('720p', 240);
  assert.ok(Math.abs(s720Double - s720 * 2) <= 2);
});

test('detectPlatformFromUrl and validateLinkInput classify valid media URLs and reject invalid input', () => {
  const yt = detectPlatformFromUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(yt.platform, 'YouTube');
  assert.equal(yt.videoId, 'dQw4w9WgXcQ');

  const tt = detectPlatformFromUrl('https://www.tiktok.com/@morph/video/1234567890');
  assert.equal(tt.platform, 'TikTok');

  const valid = validateLinkInput('https://example.com/media/sample.mp4');
  assert.equal(valid.valid, true);

  const empty = validateLinkInput('   ');
  assert.equal(empty.valid, false);

  const nonHttp = validateLinkInput('javascript:alert(1)');
  assert.equal(nonHttp.valid, false);
});

test('isGenericMediaLabel filters manifest placeholders while cleanMediaPageTitle normalizes titles', () => {
  assert.equal(isGenericMediaLabel('master.m3u8'), true);
  assert.equal(isGenericMediaLabel('index.m3u8'), true);
  assert.equal(isGenericMediaLabel('play'), true);
  assert.equal(isGenericMediaLabel('Morph Launch Trailer 4K'), false);

  const cleaned = cleanMediaPageTitle('  Morph   Demo\nVideo  ');
  assert.equal(cleaned, 'Morph Demo Video');
});

// ---------------------------------------------------------------------------
// 3. PDF Pro extras functional behavior & lazy-loading contract
// ---------------------------------------------------------------------------

test('toAsciiSafePdfText transliterates Turkish diacritics and strips unsafe non-ASCII characters', () => {
  assert.equal(toAsciiSafePdfText('Şifre Güncelleme — ÇĞİÖŞÜ çğıöşü'), 'Sifre Guncelleme   CGIOSU cgiosu');
  assert.equal(toAsciiSafePdfText('Morph PDF v1.4.9'), 'Morph PDF v1.4.9');
});

test('auditPdfSpace, readPdfFormFields, and fillAndFlattenPdfForm work end-to-end on a real PDF', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const form = doc.getForm();
  const nameField = form.createTextField('full_name');
  nameField.setText('Ada');
  nameField.addToPage(page, {x: 40, y: 740, width: 220, height: 24});
  const agreeBox = form.createCheckBox('agree_terms');
  agreeBox.addToPage(page, {x: 40, y: 700, width: 16, height: 16});

  const pdfBytes = await doc.save();
  const file = new File([pdfBytes], 'sample-form.pdf', {type: 'application/pdf'});

  const audit = await auditPdfSpace(file);
  assert.equal(audit.pageCount, 1);
  assert.equal(audit.totalBytes, pdfBytes.byteLength);
  assert.equal(audit.formFieldCount, 2);
  assert.ok(audit.estimatedSavingsPct > 0);

  const fields = await readPdfFormFields(file);
  assert.equal(fields.length, 2);
  assert.deepEqual(
    fields.find((f) => f.name === 'full_name'),
    {name: 'full_name', kind: 'text', value: 'Ada'}
  );
  assert.deepEqual(
    fields.find((f) => f.name === 'agree_terms'),
    {name: 'agree_terms', kind: 'checkbox', value: false}
  );

  const filledBlob = await fillAndFlattenPdfForm(
    file,
    {full_name: 'Morph User', agree_terms: true},
    true
  );
  assert.equal(filledBlob.type, 'application/pdf');
  assert.ok(filledBlob.size > 0);

  const flattenedFile = new File([await filledBlob.arrayBuffer()], 'filled.pdf', {
    type: 'application/pdf',
  });
  const afterFields = await readPdfFormFields(flattenedFile);
  assert.equal(afterFields.length, 0);
});

test('pdfProExtras and @pdf-lib/fontkit remain lazily imported in modals and engine', () => {
  const docViewer = readSrc('src/components/DocumentViewerModal.tsx');
  const pdfModal = readSrc('src/components/PdfAndArchiveProModal.tsx');
  const pdfExtras = readSrc('src/engine/pdfProExtras.ts');

  assert.equal(
    /^import\s+(?!type\b)[^;]*?from\s+['"]\.\.\/engine\/pdfProExtras['"]/m.test(docViewer),
    false,
    'DocumentViewerModal must not statically import runtime values from pdfProExtras'
  );
  assert.equal(
    /^import\s+(?!type\b)[^;]*?from\s+['"]\.\.\/engine\/pdfProExtras['"]/m.test(pdfModal),
    false,
    'PdfAndArchiveProModal must not statically import runtime values from pdfProExtras'
  );
  assert.equal(
    /^import\s+[^;]*?from\s+['"]@pdf-lib\/fontkit['"]/m.test(pdfModal),
    false,
    'PdfAndArchiveProModal must not statically import @pdf-lib/fontkit'
  );
  assert.equal(
    /^import\s+[^;]*?from\s+['"]@pdf-lib\/fontkit['"]/m.test(pdfExtras),
    false,
    'pdfProExtras must not statically import @pdf-lib/fontkit'
  );
});
