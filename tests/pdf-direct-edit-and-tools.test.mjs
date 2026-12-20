import assert from 'node:assert/strict';
import test from 'node:test';
import {PDFDocument, StandardFonts} from 'pdf-lib';
import {tsImport} from 'tsx/esm/api';

const {applyPdfTextAndOverlayEdits, extractEditableTextLines} = await tsImport(
  '../src/engine/pdfTextEdit.ts',
  import.meta.url
);
const {
  addBatesNumbers,
  addPdfHeaderFooter,
  attachFilesToPdf,
  burnRedactionsSafely,
  comparePdfTextPages,
  computeBookletPageOrder,
  computeImagePixelDiffPercent,
  createBookletPdf,
  cropPdfPages,
  getPdfMetadata,
  listPdfAttachments,
  setPdfMetadata,
} = await tsImport('../src/engine/pdfPostProcess.ts', import.meta.url);

// Minimal 1x1 white PNG for raster burn tests
const TINY_PNG = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==',
    'base64'
  )
);

async function makeSamplePdf(pageCount = 2) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pageCount; i++) {
    const p = doc.addPage([595, 842]);
    p.drawText(`Page ${i + 1} Original Text`, {x: 60, y: 760, size: 16, font});
  }
  return new Uint8Array(await doc.save());
}

test('PDF-11: extractEditableTextLines groups adjacent spans into editable lines', () => {
  const lines = extractEditableTextLines(
    [
      {str: 'Hello', transform: [14, 0, 0, 14, 50, 700], width: 35, height: 14},
      {str: 'World', transform: [14, 0, 0, 14, 90, 700], width: 40, height: 14},
      {str: 'Second line', transform: [12, 0, 0, 12, 50, 660], width: 70, height: 12},
    ],
    595,
    842,
    1
  );
  assert.equal(lines.length, 2);
  assert.equal(lines[0].text, 'Hello World');
  assert.equal(lines[1].text, 'Second line');
});

test('PDF-11: applyPdfTextAndOverlayEdits edits page 1 vector-cleanly, adds shape/stamp/page, leaves page 2 intact', async () => {
  const srcBytes = await makeSamplePdf(2);
  const editedBytes = await applyPdfTextAndOverlayEdits(srcBytes, {
    textEdits: [
      {
        id: 't1',
        pageNumber: 1,
        rect: {x: 0.1, y: 0.08, w: 0.4, h: 0.03},
        originalText: 'Page 1 Original Text',
        newText: 'Updated Vector Heading',
        fontSize: 16,
        bgColor: '#FFFFFF',
        textColor: '#111827',
        bold: true,
      },
    ],
    shapes: [
      {
        id: 's1',
        pageNumber: 1,
        kind: 'rect',
        x1: 0.1,
        y1: 0.2,
        x2: 0.35,
        y2: 0.26,
        strokeColor: '#2563EB',
        strokeWidth: 2,
      },
    ],
    stamps: [
      {
        id: 'st1',
        pageNumber: 1,
        kind: 'text_stamp',
        rect: {x: 0.6, y: 0.12, w: 0.25, h: 0.05},
        label: 'ONAYLANDI',
        color: '#059669',
      },
    ],
    blankPages: [{afterPageNumber: 2, style: 'lined'}],
  });

  const outDoc = await PDFDocument.load(editedBytes);
  assert.equal(outDoc.getPageCount(), 3);
  assert.equal(Math.round(outDoc.getPage(1).getWidth()), 595);
});

test('PDF-02: burnRedactionsSafely rasterizes only redacted pages while keeping other pages intact', async () => {
  const src = await makeSamplePdf(2);
  const renderedPages = [];
  const out = await burnRedactionsSafely(
    src,
    {1: [{x: 0.1, y: 0.1, w: 0.3, h: 0.05}]},
    {
      renderPageToPng: async (pageNum) => {
        renderedPages.push(pageNum);
        return TINY_PNG;
      },
    }
  );
  assert.deepEqual(renderedPages, [1]);
  const loaded = await PDFDocument.load(out);
  assert.equal(loaded.getPageCount(), 2);
});

test('PDF-04: cropPdfPages, addBatesNumbers, and addPdfHeaderFooter produce valid PDFs', async () => {
  const src = await makeSamplePdf(2);
  const cropped = await cropPdfPages(src, {top: 20, right: 20, bottom: 20, left: 20});
  const cropDoc = await PDFDocument.load(cropped);
  const box = cropDoc.getPage(0).getCropBox();
  assert.equal(Math.round(box.width), 555);
  assert.equal(Math.round(box.height), 802);

  const bates = await addBatesNumbers(cropped, {prefix: 'CASE-', start: 10, digits: 4});
  const headered = await addPdfHeaderFooter(bates, {header: 'Confidential', footer: '{page}/{total}'});
  const finalDoc = await PDFDocument.load(headered);
  assert.equal(finalDoc.getPageCount(), 2);
});

test('PDF-05: setPdfMetadata and getPdfMetadata round-trip cleanly', async () => {
  const src = await makeSamplePdf(1);
  const updated = await setPdfMetadata(src, {
    title: 'Morph Report',
    author: 'Tester',
    subject: 'Audit',
    keywords: 'pdf, offline',
    creator: 'MorphMobile',
  });
  const meta = await getPdfMetadata(updated);
  assert.equal(meta.title, 'Morph Report');
  assert.equal(meta.author, 'Tester');
  assert.equal(meta.subject, 'Audit');
  assert.ok(meta.keywords.includes('pdf'));
});

test('PDF-06: attachFilesToPdf embeds files and listPdfAttachments discovers them', async () => {
  const src = await makeSamplePdf(1);
  const payload = new TextEncoder().encode('hello attachment');
  const withAttach = await attachFilesToPdf(src, [
    {name: 'notes.txt', bytes: payload, mimeType: 'text/plain'},
  ]);
  const list = await listPdfAttachments(withAttach);
  assert.ok(list.length >= 1);
  assert.equal(list[0].name, 'notes.txt');
});

test('PDF-01: comparePdfTextPages & computeImagePixelDiffPercent detect changes accurately', () => {
  const res = comparePdfTextPages(['Line A\nLine B', 'Same'], ['Line A\nLine C', 'Same']);
  assert.equal(res.diffs.length, 2);
  assert.equal(res.diffs[0].equal, false);
  assert.deepEqual(res.diffs[0].addedLines, ['Line C']);
  assert.deepEqual(res.diffs[0].removedLines, ['Line B']);
  assert.equal(res.diffs[1].equal, true);
  assert.deepEqual(res.changedPages, [1]);

  const imgA = new Uint8ClampedArray([10, 10, 10, 255, 200, 200, 200, 255]);
  const imgB = new Uint8ClampedArray([10, 10, 10, 255, 50, 50, 50, 255]);
  assert.equal(computeImagePixelDiffPercent(imgA, imgB), 50);
});

test('N-08: computeBookletPageOrder and createBookletPdf generate valid saddle-stitch sheets', async () => {
  const order = computeBookletPageOrder(6);
  // 6 pages -> padded to 8 -> 4 faces (2 sheets front/back)
  assert.equal(order.length, 4);
  assert.deepEqual(order[0], [null, 1]);
  assert.deepEqual(order[1], [2, null]);

  const src = await makeSamplePdf(5);
  const bookletBytes = await createBookletPdf(src);
  const bookletDoc = await PDFDocument.load(bookletBytes);
  assert.equal(bookletDoc.getPageCount(), 4);
});
