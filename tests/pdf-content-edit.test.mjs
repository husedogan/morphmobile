import assert from 'node:assert/strict';
import test from 'node:test';
import {PDFDocument, StandardFonts, degrees} from 'pdf-lib';
import {tsImport} from 'tsx/esm/api';

const {
  decodePageContent,
  removeTextOpsInRect,
  scanContentTextOps,
} = await tsImport('../src/engine/pdfContentEdit.ts', import.meta.url);
const {
  applyPdfTextAndOverlayEdits,
  applyPdfTextAndOverlayEditsWithReport,
} = await tsImport('../src/engine/pdfTextEdit.ts', import.meta.url);
const {burnRedactionsSafely} = await tsImport('../src/engine/pdfPostProcess.ts', import.meta.url);

async function buildTwoLinePdf(rotateDeg = 0) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const p1 = doc.addPage([595, 842]);
  if (rotateDeg !== 0) {
    p1.setRotation(degrees(rotateDeg));
  }
  p1.drawText('SECRET_LINE_ALPHA', {x: 60, y: 740, size: 16, font});
  p1.drawText('KEEP_LINE_BETA', {x: 60, y: 660, size: 16, font});

  const p2 = doc.addPage([595, 842]);
  p2.drawText('PAGE_TWO_UNTOUCHED', {x: 60, y: 740, size: 16, font});

  return new Uint8Array(await doc.save());
}

test('P1: scanContentTextOps parses text positions and removeTextOpsInRect strips only targeted line', () => {
  const stream = [
    'q',
    'BT',
    '/F1 14 Tf',
    '1 0 0 1 72 720 Tm',
    '(OLD_HEADING) Tj',
    '1 0 0 1 72 640 Tm',
    '(PRESERVED_BODY) Tj',
    'ET',
    'Q',
  ].join('\n');

  const ops = scanContentTextOps(stream);
  assert.ok(ops && ops.length === 2, 'should detect 2 text draw ops');
  assert.equal(Math.round(ops[0].x), 72);
  assert.equal(Math.round(ops[0].y), 720);

  const res = removeTextOpsInRect(stream, {x0: 65, y0: 710, x1: 260, y1: 745});
  assert.equal(res.removed, 1);
  assert.equal(res.content.includes('OLD_HEADING'), false);
  assert.equal(res.content.includes('PRESERVED_BODY'), true);
});

test('P1: quote operators (\' and ") preserve leading via T* when removed', () => {
  const stream = [
    'BT',
    '/F1 12 Tf',
    '16 TL',
    '1 0 0 1 50 700 Tm',
    '(Line1) Tj',
    '(Line2_Remove) \'',
    '(Line3_Keep) \'',
    'ET',
  ].join('\n');

  // Line1 is at y=700, Line2 is at y=684 (700 - 16), Line3 is at y=668
  const res = removeTextOpsInRect(stream, {x0: 45, y0: 678, x1: 200, y1: 694});
  assert.equal(res.removed, 1);
  assert.equal(res.content.includes('Line2_Remove'), false);
  assert.equal(res.content.includes('T*'), true, 'must preserve line advance with T*');
  assert.equal(res.content.includes('Line3_Keep'), true);
});

test('P1: scanContentTextOps skips valid inline images (BI..ID..EI) and returns null on corrupt streams', () => {
  const validStream = 'BT /F1 12 Tf 1 0 0 1 50 700 Tm (Hello) Tj ET BI /W 1 /H 1 ID x EI';
  const ops = scanContentTextOps(validStream);
  assert.ok(ops && ops.length === 1, 'valid inline image must not abort page text scanning');
  assert.equal(Math.round(ops[0].x), 50);
  assert.equal(Math.round(ops[0].y), 700);

  const corruptStream = 'BT /F1 12 Tf 1 0 0 1 50 700 Tm (Hello) Tj ET BI /W 1 /H 1 ID unterminated_payload';
  assert.equal(scanContentTextOps(corruptStream), null, 'corrupt inline image must return null for safe fallback');
});

function decodeStreamText(stream) {
  // Decode <HEX> PDF strings to ASCII alongside literal text so assertions check actual content
  return stream.replace(/<([0-9A-Fa-f]+)>/g, (full, hex) => {
    if (hex.length % 2 !== 0) return full;
    let out = '';
    for (let i = 0; i < hex.length; i += 2) {
      out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
    }
    return `(${out})`;
  });
}

test('P1: applyPdfTextAndOverlayEdits surgically strips original text and writes Turkish Unicode replacement', async () => {
  const srcBytes = await buildTwoLinePdf(0);
  // SECRET_LINE_ALPHA is at x=60, y=740 (page 595x842 => top-left norm x=60/595≈0.10, y=(842-756)/842≈0.102)
  const report = await applyPdfTextAndOverlayEditsWithReport(srcBytes, {
    textEdits: [
      {
        id: 'e1',
        pageNumber: 1,
        rect: {x: 0.08, y: 0.09, w: 0.45, h: 0.045},
        originalText: 'SECRET_LINE_ALPHA',
        newText: 'Güncellenmiş Başlık ŞİĞÜÖÇ',
        fontSize: 15,
        bgColor: '#FFFFFF',
        textColor: '#111827',
      },
    ],
  });

  assert.equal(report.surgicalCount, 1, 'should surgically strip target text op');
  assert.equal(report.fallbackOverlayCount, 0);

  const outDoc = await PDFDocument.load(report.bytes);
  const p1Decoded = decodeStreamText(decodePageContent(outDoc, 0) || '');
  assert.equal(p1Decoded.includes('SECRET_LINE_ALPHA'), false, 'old text must be stripped from content stream');
  assert.equal(p1Decoded.includes('KEEP_LINE_BETA'), true, 'untouched neighbor line must remain');

  // Also verify public backward-compatible signature returns Uint8Array directly
  const directBytes = await applyPdfTextAndOverlayEdits(srcBytes, {
    textEdits: [
      {
        id: 'e2',
        pageNumber: 1,
        rect: {x: 0.08, y: 0.09, w: 0.45, h: 0.045},
        originalText: 'SECRET_LINE_ALPHA',
        newText: 'Yeni Metin',
        fontSize: 14,
        bgColor: '#FFFFFF',
        textColor: '#000000',
      },
    ],
  });
  assert.ok(directBytes instanceof Uint8Array && directBytes.byteLength > 200);
});

test('P1: rotated 90-degree page surgical text edit maps visual box to PDF coordinates cleanly', async () => {
  const srcBytes = await buildTwoLinePdf(90);
  // With rot=90: visual (nx, ny) -> pdfX = ny * width, pdfY = nx * height
  // Text is at pdfX=60, pdfY=740 => ny ≈ 60/595 ≈ 0.10, nx ≈ 740/842 ≈ 0.88
  const report = await applyPdfTextAndOverlayEditsWithReport(srcBytes, {
    textEdits: [
      {
        id: 'rot1',
        pageNumber: 1,
        rect: {x: 0.84, y: 0.08, w: 0.08, h: 0.35},
        originalText: 'SECRET_LINE_ALPHA',
        newText: 'Döndürülmüş Metin',
        fontSize: 14,
        bgColor: '#FFFFFF',
        textColor: '#000000',
      },
    ],
  });
  assert.equal(report.surgicalCount, 1);
  const outDoc = await PDFDocument.load(report.bytes);
  const p1Decoded = decodeStreamText(decodePageContent(outDoc, 0) || '');
  assert.equal(p1Decoded.includes('SECRET_LINE_ALPHA'), false);
  assert.equal(p1Decoded.includes('KEEP_LINE_BETA'), true);
});

test('P2: burnRedactionsSafely vector mode strips target text ops with zero raster calls and preserves page 2', async () => {
  const srcBytes = await buildTwoLinePdf(0);
  let rasterCalls = 0;

  const redacted = await burnRedactionsSafely(
    srcBytes,
    {
      1: [{x: 0.08, y: 0.09, w: 0.45, h: 0.045}],
    },
    {
      mode: 'vector',
      renderPageToPng: async () => {
        rasterCalls += 1;
        return new Uint8Array();
      },
    }
  );

  assert.equal(rasterCalls, 0, 'vector redaction must not rasterize standard text streams');
  const outDoc = await PDFDocument.load(redacted);
  assert.equal(outDoc.getPageCount(), 2);
  const p1Decoded = decodeStreamText(decodePageContent(outDoc, 0) || '');
  const p2Decoded = decodeStreamText(decodePageContent(outDoc, 1) || '');
  assert.equal(p1Decoded.includes('SECRET_LINE_ALPHA'), false, 'redacted text operator must be stripped');
  assert.equal(p1Decoded.includes('KEEP_LINE_BETA'), true, 'non-redacted text on same page must stay vector');
  assert.equal(p2Decoded.includes('PAGE_TWO_UNTOUCHED'), true, 'untouched page 2 must stay intact');
});
