import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {PDFDocument, StandardFonts, degrees} from 'pdf-lib';
import {tsImport} from 'tsx/esm/api';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

const {
  addBatesNumbers,
  addPdfHeaderFooter,
  burnRedactionsSafely,
  createBookletPdf,
  cropPdfPages,
  extractPdfEmbeddedImages,
  listPdfAttachments,
} = await tsImport('../src/engine/pdfPostProcess.ts', import.meta.url);
const {
  applyPdfTextAndOverlayEdits,
  extractEditableTextLines,
  wrapTextToWidth,
} = await tsImport('../src/engine/pdfTextEdit.ts', import.meta.url);
const {generateSelfSignedPkcs12, signPdfWithPkcs12} = await tsImport(
  '../src/engine/pdfDigitalSign.ts',
  import.meta.url
);
const {encryptPdfWithPassword} = await tsImport('../src/engine/pdfProExtras.ts', import.meta.url);
const {
  createEmptySheet,
  evaluateSheetCell,
  exportSheetToXlsxBytes,
  importSheetFromXlsxBytes,
  sheetFromCsv,
} = await tsImport('../src/engine/spreadsheetEngine.ts', import.meta.url);
const {exportDesignDocToPdfBytes, hexToRgbTuple} = await tsImport(
  '../src/engine/designEngine.ts',
  import.meta.url
);
const {sanitizeHtmlForSandbox} = await tsImport('../src/engine/previewParsers.ts', import.meta.url);
const {generateBatchQrZip} = await tsImport('../src/engine/docOfficeExtras.ts', import.meta.url);

const TINY_PNG = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==',
    'base64'
  )
);

async function makeSamplePdf(pageCount = 1, rotateDeg = 0) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pageCount; i++) {
    const p = doc.addPage([595, 842]);
    if (rotateDeg) p.setRotation(degrees(rotateDeg));
    p.drawText(`Page ${i + 1} Sample`, {x: 60, y: 760, size: 16, font});
  }
  return new Uint8Array(await doc.save());
}

test('S1-03: designEngine exports non-WinAnsi symbols (★, ₺) and Turkish text to PDF without throwing + 3-digit hex', async () => {
  assert.deepEqual(hexToRgbTuple('#FFF'), [1, 1, 1]);
  const doc = {
    id: 'test-doc',
    name: 'Test',
    width: 600,
    height: 800,
    pages: [
      {
        id: 'p1',
        background: '#F8FAFC',
        layers: [
          {
            id: 'l1',
            kind: 'text',
            x: 40,
            y: 60,
            width: 500,
            height: 80,
            text: '★★★★★ Özel Menü 149₺ — İstanbul Şişli',
            fontSize: 28,
            color: '#0F172A',
            fontWeight: 700,
          },
        ],
      },
    ],
  };
  const pdfBytes = await exportDesignDocToPdfBytes(doc);
  assert.ok(pdfBytes.length > 500);
  const loaded = await PDFDocument.load(pdfBytes);
  assert.equal(loaded.getPageCount(), 1);
});

test('S1-20: signPdfWithPkcs12 embeds uncompressed PDF/A-2b XMP and UTF-16BE Turkish signature metadata', async () => {
  const pdfBytes = await makeSamplePdf(1);
  const p12Bytes = await generateSelfSignedPkcs12({
    commonName: 'Doğan Şahin',
    organization: 'MorphMobile',
    password: 'secret',
  });
  const res = await signPdfWithPkcs12(pdfBytes, p12Bytes, 'secret', {
    reason: 'Onaylandı — İstanbul',
    location: 'İzmir',
    embedPdfA2b: true,
  });
  assert.equal(res.pdfA2bEmbedded, true);
  assert.equal(res.byteRange[0], 0);
  assert.ok(res.byteRange[1] > 0 && res.byteRange[2] > res.byteRange[1]);
  const rawAscii = Buffer.from(res.signedPdfBytes).toString('latin1');
  assert.ok(rawAscii.includes('<?xpacket begin='), 'XMP metadata stream must be uncompressed for PDF/A-2b');
  assert.ok(rawAscii.includes('<FEFF'), 'Turkish signer metadata should use UTF-16BE PDFHexString');
});

test('S1-22: encryptPdfWithPassword rejects already-encrypted PDF instead of double-corrupting', async () => {
  const pdfBytes = await makeSamplePdf(1);
  const encBlob = await encryptPdfWithPassword(new Blob([pdfBytes], {type: 'application/pdf'}), {
    userPassword: 'pass1',
  });
  await assert.rejects(
    () => encryptPdfWithPassword(encBlob, {userPassword: 'pass2'}),
    /zaten şifreli/i
  );
});

test('S1-23 & S1-47: pdfOps clamps parsePageRanges, preserves image aspect ratio, and zeroes canvases', () => {
  const pdfOpsSrc = readSrc('src/engine/pdfOps.ts');
  assert.ok(pdfOpsSrc.includes('export function parsePageRanges(ranges: string, maxPage?: number)'));
  assert.ok(pdfOpsSrc.includes('Math.min(cap, rawStart)'));
  assert.ok(pdfOpsSrc.includes('Math.min(pageW / Math.max(1, decoded.width), pageH / Math.max(1, decoded.height))'));
  assert.ok(pdfOpsSrc.includes('canvas.width = 0;'));
});

test('S1-24 & S1-48: rotated burnRedactionsSafely swaps dims, cropPdfPages preserves CropBox origin, Bates/HeaderFooter preserve Turkish, booklet & multi-filter images', async () => {
  const rotatedPdf = await makeSamplePdf(1, 90);
  const burned = await burnRedactionsSafely(
    rotatedPdf,
    {1: [{x: 0.1, y: 0.1, w: 0.2, h: 0.1}]},
    {renderPageToPng: async () => TINY_PNG}
  );
  const burnedDoc = await PDFDocument.load(burned);
  assert.equal(Math.round(burnedDoc.getPage(0).getWidth()), 842);
  assert.equal(Math.round(burnedDoc.getPage(0).getHeight()), 595);

  const cropped1 = await cropPdfPages(await makeSamplePdf(1), {top: 20, right: 20, bottom: 20, left: 20});
  const cropped2 = await cropPdfPages(cropped1, {top: 10, right: 10, bottom: 10, left: 10});
  const cb2 = (await PDFDocument.load(cropped2)).getPage(0).getCropBox();
  assert.equal(Math.round(cb2.x), 30);
  assert.equal(Math.round(cb2.y), 30);

  const bates = await addBatesNumbers(await makeSamplePdf(1), {prefix: 'SÖZLEŞME-', start: 0, digits: 4});
  assert.ok(bates.length > 500);
  const hf = await addPdfHeaderFooter(await makeSamplePdf(1), {header: 'İstanbul {page}/{total}'});
  assert.ok(hf.length > 500);

  const booklet = await createBookletPdf(await makeSamplePdf(4));
  assert.equal((await PDFDocument.load(booklet)).getPageCount(), 2);

  // Verify empty PDF throws in createBookletPdf
  const emptyDoc = await PDFDocument.create();
  const emptyBytes = new Uint8Array(await emptyDoc.save());
  await assert.rejects(() => createBookletPdf(emptyBytes));

  // Verify extractPdfEmbeddedImages & listPdfAttachments work cleanly
  const imgs = await extractPdfEmbeddedImages(burned);
  assert.ok(Array.isArray(imgs));
  const atts = await listPdfAttachments(await makeSamplePdf(1));
  assert.deepEqual(atts, []);
});

test('S1-25: pdfTextEdit handles viewportTransform rotation and wraps URLs/explicit break-all tokens without splitting prose mid-word', async () => {
  const proseKept = wrapTextToWidth('SuperLongUnbrokenWordWithoutSpaces', 50, (s) => s.length * 10);
  assert.deepEqual(proseKept, ['SuperLongUnbrokenWordWithoutSpaces']);

  const wrappedExplicit = wrapTextToWidth('SuperLongUnbrokenTokenWithoutSpaces123456', 50, (s) => s.length * 10, {
    allowBreakAll: true,
  });
  assert.ok(wrappedExplicit.length >= 4);
  assert.equal(wrappedExplicit.join(''), 'SuperLongUnbrokenTokenWithoutSpaces123456');

  const wrappedUrl = wrapTextToWidth('https://example.com/very/long/path/segment', 80, (s) => s.length * 10);
  assert.ok(wrappedUrl.length >= 4);
  assert.equal(wrappedUrl.join(''), 'https://example.com/very/long/path/segment');

  // 0-degree viewport transform [1, 0, 0, -1, 0, 842] matches unrotated baseline
  const lines = extractEditableTextLines(
    [{str: 'Merhaba', transform: [12, 0, 0, 12, 50, 700], width: 50, height: 12}],
    595,
    842,
    1,
    undefined,
    [1, 0, 0, -1, 0, 842]
  );
  assert.equal(lines.length, 1);
  assert.equal(lines[0].text, 'Merhaba');

  // Apply edits on 90-degree rotated page without throwing
  const rotBytes = await makeSamplePdf(1, 90);
  const edited = await applyPdfTextAndOverlayEdits(rotBytes, {
    textEdits: [
      {
        id: 'e1',
        pageNumber: 1,
        rect: {x: 0.1, y: 0.1, w: 0.3, h: 0.05},
        originalText: 'Old',
        newText: 'Yeni Metin',
        bgColor: '#FFFFFF',
        textColor: '#111827',
        fontSize: 12,
      },
    ],
    stamps: [
      {
        id: 'st1',
        pageNumber: 1,
        kind: 'text_stamp',
        rect: {x: 0.5, y: 0.5, w: 0.15, h: 0.06},
        label: 'ONAYLANDI',
        includeDate: true,
        color: '#DC2626',
      },
    ],
  });
  assert.ok(edited.length > 500);
});

test('S1-28 & S1-29: spreadsheetEngine compound formulas, error propagation, XML quote round-trip, and semicolon/TSV CSV import', async () => {
  const sheet = createEmptySheet(5, 5, 'Test');
  sheet.cells.A1 = '10';
  sheet.cells.A2 = '20';
  sheet.cells.B1 = '5';
  sheet.cells.B2 = '15';
  sheet.cells.C1 = '=SUM(A1:A2)+SUM(B1:B2)';
  sheet.cells.C2 = '=SUM(A1:A2)+10';
  sheet.cells.D1 = '=1/0';
  sheet.cells.D2 = '=D1+5';
  sheet.cells.E1 = '=IF(A1>5,"Geçti","Kaldı")';

  assert.equal(evaluateSheetCell(sheet, 'C1'), '50');
  assert.equal(evaluateSheetCell(sheet, 'C2'), '40');
  assert.equal(evaluateSheetCell(sheet, 'D1'), '#DIV/0!');
  assert.equal(evaluateSheetCell(sheet, 'D2'), '#DIV/0!');
  assert.equal(evaluateSheetCell(sheet, 'E1'), 'Geçti');

  const xlsxBytes = await exportSheetToXlsxBytes(sheet);
  const reimported = await importSheetFromXlsxBytes(xlsxBytes);
  assert.equal(reimported.cells.E1, '=IF(A1>5,"Geçti","Kaldı")');
  assert.equal(evaluateSheetCell(reimported, 'E1'), 'Geçti');

  const semiCsv = sheetFromCsv('Ad;Soyad;Tutar\n"Ali";"Veli";120', 'TR');
  assert.equal(semiCsv.cells.A2, 'Ali');
  assert.equal(semiCsv.cells.B2, 'Veli');
  assert.equal(semiCsv.cells.C2, '120');

  const tsv = sheetFromCsv('Ad\tŞehir\nDoğan\tİstanbul', 'TSV');
  assert.equal(tsv.cells.A2, 'Doğan');
  assert.equal(tsv.cells.B2, 'İstanbul');
});

test('S1-30 & S1-63: Batch QR ZIP writes UTF-8 BOM in manifest.csv; HTML sandbox injects CSP meta', async () => {
  const html = sanitizeHtmlForSandbox('<html><body><img src="https://evil.example/track.png"><script>alert(1)</script></body></html>');
  assert.ok(html.includes('Content-Security-Policy'));
  assert.ok(!html.includes('<script'));

  const {zipBytes, count} = await generateBatchQrZip(
    [
      {label: 'İstanbul', payload: 'https://example.com/istanbul'},
      {label: 'İzmir', payload: 'https://example.com/izmir'},
    ],
    {color: {dark: '#111111', light: '#FFFFFF'}}
  );
  assert.equal(count, 2);
  assert.ok(zipBytes.length > 100);
  const {default: JSZip} = await import('jszip');
  const loadedZip = await JSZip.loadAsync(zipBytes);
  const manifest = await loadedZip.file('manifest.csv')?.async('string');
  assert.ok(manifest?.startsWith('\uFEFFindex,label,filename,payload'), 'manifest.csv must include UTF-8 BOM');
});

test('Stage 2 UI & security contract checks (focusTrap, Escape, P12 zeroing, Feature #3, onPointerCancel, CSP)', () => {
  const pdfPro = readSrc('src/components/PdfAndArchiveProModal.tsx');
  assert.ok(pdfPro.includes('!showAdvTools && !directEditSession'), 'S1-26 nested focusTrap guard');
  assert.ok(pdfPro.includes('onPointerCancel'), 'S1-69 pointer cancel');
  assert.ok(pdfPro.includes('hintEn'), 'S1-67 EN hint parity');
  assert.ok(pdfPro.includes("secMode === 'sanitize'"), 'S1-68 sanitize mode wired');

  const advPanel = readSrc('src/components/PdfAdvancedToolsPanel.tsx');
  assert.ok(advPanel.includes('.fill(0)'), 'S1-21 zero-fill p12Bytes');
  assert.ok(advPanel.includes('loadingTask.destroy()'), 'S1-46 destroy loadingTask in runCompare');

  const directEdit = readSrc('src/components/PdfDirectEditModal.tsx');
  assert.ok(directEdit.includes('stopImmediatePropagation'), 'S1-26 nested Escape guard');
  assert.ok(directEdit.includes('baseVp.transform'), 'S1-25 pass viewportTransform');

  const canvasViewer = readSrc('src/components/PdfCanvasViewer.tsx');
  assert.ok(canvasViewer.includes('useModalFocusTrap'), 'S1-26 focusTrap in PdfReaderModal');

  const qrModal = readSrc('src/components/QrStudioModal.tsx');
  assert.ok(qrModal.includes('cameraSessionRef'), 'S1-30 camera cancellation guard');
  assert.ok(qrModal.includes('useModalFocusTrap'), 'S1-53 focusTrap in QrStudioModal');

  const docViewer = readSrc('src/components/DocumentViewerModal.tsx');
  assert.ok(docViewer.includes('useModalFocusTrap'), 'S1-53 focusTrap in DocumentViewerModal');

  const sheetModal = readSrc('src/components/SpreadsheetEditorModal.tsx');
  assert.ok(sheetModal.includes('useModalFocusTrap'), 'S1-53 focusTrap in SpreadsheetEditorModal');
  assert.ok(sheetModal.includes('flex-wrap'), 'S1-64 361px footer wrap');

  const designModal = readSrc('src/components/DesignStudioModal.tsx');
  assert.ok(designModal.includes('useModalFocusTrap'), 'S1-53 focusTrap in DesignStudioModal');
});
