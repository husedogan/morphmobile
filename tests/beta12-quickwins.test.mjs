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

const {computeTargetMbVideoPlan} = await tsImport('../src/engine/ffmpegOps.ts', import.meta.url);
const {detectHashAlgorithm, verifyBlobOrFileChecksum} = await tsImport(
  '../src/engine/downloadIntegrity.ts',
  import.meta.url
);
const {toolsForSelection} = await tsImport('../src/data/models.ts', import.meta.url);

test('Beta 12 M-01: computeTargetMbVideoPlan budgets bitrate and auto-downscales for WhatsApp/Discord targets', () => {
  const plan16 = computeTargetMbVideoPlan(16, 120);
  assert.ok(plan16.videoKbps > 0 && plan16.audioKbps > 0);
  assert.ok(plan16.maxrateKbps >= plan16.videoKbps);
  assert.ok(plan16.bufsizeKbps >= plan16.maxrateKbps);

  const tightPlan = computeTargetMbVideoPlan(5, 300);
  assert.ok(
    tightPlan.autoScaleHeight && tightPlan.autoScaleHeight <= 720,
    `Tight 5MB/5min budget should auto-downscale height, got ${tightPlan.autoScaleHeight}`
  );
});

test('Beta 12 M-07, M-09, M-11: STITCH_IMAGES, Animated WebP, Storyboard & WhatsApp Compat Fix are wired', () => {
  const img1 = {id: '1', name: 'a.png', ext: 'png', mime: 'image/png', size: 1000, kind: 'image', file: new Blob(['a'])};
  const img2 = {id: '2', name: 'b.png', ext: 'png', mime: 'image/png', size: 1000, kind: 'image', file: new Blob(['b'])};
  const tools = toolsForSelection([img1, img2]);
  assert.ok(tools.some((t) => t.id === 'STITCH_IMAGES'), 'STITCH_IMAGES must appear for >=2 images');

  const ff = readRepo('src/engine/ffmpegOps.ts');
  assert.match(ff, /libwebp/);
  assert.match(ff, /case 'video_storyboard'/);
  assert.match(ff, /case 'video_compat_fix'/);
  assert.match(ff, /tile=4x4/);

  const drawer = readRepo('src/components/MediaConvertersDrawer.tsx');
  assert.match(drawer, /video_storyboard/);
  assert.match(drawer, /video_compat_fix/);
});

test('Beta 12 P-02, P-04, P-05: Universal Doc->Markdown and PDF size-split/blank-remove/A4/auto-crop are wired', () => {
  const officeOps = readRepo('src/engine/officeOps.ts');
  assert.match(officeOps, /export async function convertDocumentToMarkdown/);
  assert.match(officeOps, /extractPdfTextPages/);

  const docViewer = readRepo('src/components/DocumentViewerModal.tsx');
  assert.match(docViewer, /convertDocumentToMarkdown/);

  const pdfOps = readRepo('src/engine/pdfOps.ts');
  assert.match(pdfOps, /export async function splitPdfByTargetSizeMb/);
  const pdfPost = readRepo('src/engine/pdfPostProcess.ts');
  assert.match(pdfPost, /export async function removeBlankPdfPages/);
  assert.match(pdfPost, /export async function normalizePdfPageSize/);
  assert.match(pdfPost, /export async function autoCropPdfWhitespace/);
});

test('Beta 12 D-01, D-05, D-07: Checksum auto-detection/verify, Carousel picker, and Batch EXIF Audit are wired cleanly', async () => {
  assert.equal(detectHashAlgorithm('d41d8cd98f00b204e9800998ecf8427e'), 'MD5');
  assert.equal(
    detectHashAlgorithm('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'),
    'SHA-256'
  );
  assert.equal(detectHashAlgorithm('not-a-hash'), null);

  const emptySha256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
  const check = await verifyBlobOrFileChecksum(new Blob([]), emptySha256);
  assert.equal(check.ok, true);
  assert.equal(check.algorithm, 'SHA-256');

  const dlPro = readRepo('src/components/LinkDownloaderPro.tsx');
  assert.match(dlPro, /extractCarouselMediaItems/);
  assert.match(dlPro, /verifyBlobOrFileChecksum/);

  const smartDrawer = readRepo('src/components/LibrarySmartDrawer.tsx');
  assert.match(smartDrawer, /readImageExif/);
  assert.match(smartDrawer, /updateExportItemBlob/);
});
