import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {PDFDocument} from 'pdf-lib';

const root = process.cwd();
const readText = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');

// ---------------------------------------------------------------------------
// 1. Server /api/download-range forbidden header guard contract (DL-06)
// ---------------------------------------------------------------------------
test('server.ts /api/download-range explicitly rejects forbidden headers with HTTP 400', () => {
  const srv = readText('server.ts');
  assert.match(srv, /FORBIDDEN_RANGE_HEADERS\s*=\s*new Set\(/);
  for (const forbidden of ['host', 'cookie', 'authorization', 'proxy-authorization', 'x-forwarded-for']) {
    assert.ok(srv.includes(`'${forbidden}'`), `Expected forbidden header "${forbidden}" in server.ts`);
  }
  assert.match(srv, /res\.status\(400\)\.json\(\{detail:\s*`Forbidden header:/);
});

// ---------------------------------------------------------------------------
// 2. PDF-06 Embedded Image Extraction behavioral test (pdf-lib JPEG XObject)
// ---------------------------------------------------------------------------
test('extractPdfEmbeddedImages extracts embedded JPEG XObject stream from a real PDF', async () => {
  const {extractPdfEmbeddedImages} = await import('../src/engine/pdfPostProcess.ts');
  // Minimal valid 1x1 JPEG bytes
  const tinyJpeg = new Uint8Array([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x48,
    0x00, 0x48, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43, 0x00, 0x03, 0x02, 0x02, 0x03, 0x02, 0x02, 0x03,
    0x03, 0x03, 0x03, 0x04, 0x03, 0x03, 0x04, 0x05, 0x08, 0x05, 0x05, 0x04, 0x04, 0x05, 0x0a, 0x07,
    0x07, 0x06, 0x08, 0x0c, 0x0a, 0x0c, 0x0c, 0x0b, 0x0a, 0x0b, 0x0b, 0x0d, 0x0e, 0x12, 0x10, 0x0d,
    0x0e, 0x11, 0x0e, 0x0b, 0x0b, 0x10, 0x16, 0x10, 0x11, 0x13, 0x14, 0x15, 0x15, 0x15, 0x0c, 0x0f,
    0x17, 0x18, 0x16, 0x14, 0x18, 0x12, 0x14, 0x15, 0x14, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01,
    0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xff, 0xc4, 0x00, 0x14, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x09, 0xff, 0xc4, 0x00, 0x14,
    0x10, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x7f, 0x00, 0xff, 0xd9,
  ]);

  const doc = await PDFDocument.create();
  const page = doc.addPage([200, 200]);
  const jpgImg = await doc.embedJpg(tinyJpeg);
  page.drawImage(jpgImg, {x: 10, y: 10, width: 100, height: 100});
  const pdfBytes = await doc.save();

  const extracted = await extractPdfEmbeddedImages(pdfBytes);
  assert.equal(extracted.length, 1);
  assert.equal(extracted[0].ext, 'jpg');
  assert.equal(extracted[0].mime, 'image/jpeg');
  assert.equal(extracted[0].width, 1);
  assert.equal(extracted[0].height, 1);
  assert.equal(extracted[0].bytes[0], 0xff);
  assert.equal(extracted[0].bytes[1], 0xd8);
});

// ---------------------------------------------------------------------------
// 3. N-10 Work Draft Recovery round-trip & TTL expiry
// ---------------------------------------------------------------------------
test('N-10 saveWorkDraft / loadLatestWorkDraft / clearWorkDraft round-trip and expire cleanly', async () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => {
      store.set(k, String(v));
    },
    removeItem: (k) => {
      store.delete(k);
    },
    clear: () => store.clear(),
    key: (i) => Array.from(store.keys())[i] ?? null,
    get length() {
      return store.size;
    },
  };

  const {saveWorkDraft, loadLatestWorkDraft, clearWorkDraft} = await import('../src/engine/workDraftStore.ts');
  const t0 = 1_700_000_000_000;
  assert.equal(
    saveWorkDraft({
      kind: 'document',
      title: 'notlar.md',
      fileName: 'notlar.md',
      content: 'Merhaba taslak icerigi',
      savedAt: t0,
    }),
    true
  );

  const loaded = loadLatestWorkDraft(t0 + 1000);
  assert.ok(loaded);
  assert.equal(loaded.title, 'notlar.md');
  assert.equal(loaded.content, 'Merhaba taslak icerigi');

  // Expired after >48 hours
  const expired = loadLatestWorkDraft(t0 + 49 * 60 * 60 * 1000);
  assert.equal(expired, null);

  // Save again and clear explicitly
  saveWorkDraft({kind: 'document', title: 'a.txt', content: 'abc', savedAt: t0});
  clearWorkDraft();
  assert.equal(loadLatestWorkDraft(t0 + 100), null);
});

// ---------------------------------------------------------------------------
// 4. UI Wiring & Rule #37 Lock Verification
// ---------------------------------------------------------------------------
test('All newly completed UI drawers and engines are wired without breaking Rule #37', () => {
  // PDF-06 & PDF-07
  assert.match(readText('src/components/PdfAdvancedToolsPanel.tsx'), /extractPdfEmbeddedImages/);
  assert.match(readText('src/components/PdfCanvasViewer.tsx'), /'eraser'\s*\|\s*'move'/);

  // DL-02/05/06/07/08
  assert.match(readText('src/components/LinkDownloaderPro.tsx'), /LazyDownloaderExtrasDrawer/);
  assert.match(readText('src/App.tsx'), /extractSharedUrls/);
  assert.match(readText('src/App.tsx'), /addQueueItems/);

  // UX-02/03/04/06
  assert.match(readText('src/components/LibraryScreen.tsx'), /LazyLibrarySmartDrawer/);
  assert.match(readText('src/components/LibraryScreen.tsx'), /collectStorageBreakdown/);

  // OF-01/03/04 + N-10
  assert.match(readText('src/engine/officeOps.ts'), /extractOrderedPptxSlides/);
  assert.match(readText('src/components/DocumentViewerModal.tsx'), /findReplaceText/);
  assert.match(readText('src/components/DocumentViewerModal.tsx'), /countDocumentStats/);
  assert.match(readText('src/components/DocumentViewerModal.tsx'), /saveWorkDraft/);

  // N-03, N-05, N-06
  assert.match(readText('src/components/QrStudioModal.tsx'), /generateBatchQrZip/);
  assert.match(readText('src/components/FileActionsModal.tsx'), /scanPrivacyMetadata/);
  assert.match(readText('src/components/FileActionsModal.tsx'), /packMultiFileMorphLock/);

  // AI-04, AI-05, AI-06
  assert.match(readText('src/components/ImageDevelopPanel.tsx'), /applyLocalAutoEnhance/);
  assert.match(readText('src/components/ImageDevelopPanel.tsx'), /applyCloneStamp/);
  assert.match(readText('src/components/ImageDevelopPanel.tsx'), /upscaleAndSharpenBuffer/);

  // N-07
  assert.match(readText('src/components/AudioProStudio.tsx'), /detectAudioClipping/);
  assert.match(readText('src/components/AudioProStudio.tsx'), /computeSpectrumBands/);

  // VE-01/02/04/06/07/13/14 + EX-01
  assert.match(readText('src/components/VideoEditor.tsx'), /LazyVideoExtrasDrawer/);
  assert.match(readText('src/components/VideoEditor/EditorPopups.tsx'), /checkExportMemoryRisk/);

  // CV-01/02/04/08 + N-01/02 + UX-01 mobile search + N-10 banner
  assert.match(readText('src/App.tsx'), /LazyMediaConvertersDrawer/);
  assert.match(readText('src/App.tsx'), /loadLatestWorkDraft/);
  assert.match(readText('src/App.tsx'), /setShowGlobalSearch\(true\)/);

  // Android native bridge hooks
  assert.match(readText('src/engine/morphEnginesBridge.ts'), /hashNativeFileStreaming/);
  assert.match(readText('src/engine/morphEnginesBridge.ts'), /saveNativeVaultSecret/);
});
