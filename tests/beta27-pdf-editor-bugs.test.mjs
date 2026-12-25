import test from 'node:test';
import assert from 'node:assert/strict';
import {PDFDocument, StandardFonts} from 'pdf-lib';
import {tsImport} from 'tsx/esm/api';

const {extractEditableTextLines, applyPdfTextAndOverlayEditsWithReport} = await tsImport(
  '../src/engine/pdfTextEdit.ts',
  import.meta.url
);
const {loadBundledStyledUnicodeTtf} = await tsImport(
  '../src/engine/pdfProExtras.ts',
  import.meta.url
);
const {decodePageContent, scanContentTextOps} = await tsImport(
  '../src/engine/pdfContentEdit.ts',
  import.meta.url
);

test('BUG-01 & BUG-10: invoice-like 3-column table row extracts as 3 separate serif blocks', () => {
  const items = [
    {str: 'KDV Matrahı', transform: [8, 0, 0, 8, 100, 300], width: 48, height: 8, fontName: 'f_serif'},
    {str: 'KDV Oranı', transform: [8, 0, 0, 8, 158, 300], width: 42, height: 8, fontName: 'f_serif'},
    {str: 'KDV Tutarı', transform: [8, 0, 0, 8, 210, 300], width: 44, height: 8, fontName: 'f_serif'},
  ];
  const styles = {
    f_serif: {fontFamily: 'Times New Roman, sans-serif'},
  };

  const blocks = extractEditableTextLines(items, 595, 842, 1, styles);
  assert.equal(
    blocks.length,
    3,
    `Expected 3 separate table cell blocks, got ${blocks.length}: ${blocks.map((b) => b.text).join(' | ')}`
  );
  assert.equal(blocks[0].text, 'KDV Matrahı');
  assert.equal(blocks[1].text, 'KDV Oranı');
  assert.equal(blocks[2].text, 'KDV Tutarı');
  assert.equal(blocks[0].fontFamily, 'serif');
  assert.equal(blocks[1].fontFamily, 'serif');
  assert.equal(blocks[2].fontFamily, 'serif');
});

test('BUG-09: loadBundledStyledUnicodeTtf reports exactBold/exactItalic strictly per requested axis', async () => {
  const sReg = await loadBundledStyledUnicodeTtf('serif', false, false);
  assert.equal(sReg?.fileName, 'DejaVuSerif.ttf');
  assert.equal(sReg?.exactBold, false);
  assert.equal(sReg?.exactItalic, false);

  const sBold = await loadBundledStyledUnicodeTtf('serif', true, false);
  assert.equal(sBold?.fileName, 'DejaVuSerif-Bold.ttf');
  assert.equal(sBold?.exactBold, true);
  assert.equal(sBold?.exactItalic, false);

  const sItal = await loadBundledStyledUnicodeTtf('serif', false, true);
  assert.equal(sItal?.fileName, 'DejaVuSerif-Italic.ttf');
  assert.equal(sItal?.exactBold, false);
  assert.equal(sItal?.exactItalic, true);

  const sBI = await loadBundledStyledUnicodeTtf('serif', true, true);
  assert.equal(sBI?.fileName, 'DejaVuSerif-BoldItalic.ttf');
  assert.equal(sBI?.exactBold, true);
  assert.equal(sBI?.exactItalic, true);

  const mItal = await loadBundledStyledUnicodeTtf('mono', false, true);
  assert.equal(mItal?.fileName, 'DejaVuSansMono.ttf');
  assert.equal(mItal?.exactItalic, false);
});

test('BUG-02: single-line edit in narrow box stays on 1 line and preserves exact font size without silent auto-shrink', async () => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  page.drawText('20', {x: 300, y: 500, size: 10, font});
  const srcBytes = new Uint8Array(await doc.save());

  const report = await applyPdfTextAndOverlayEditsWithReport(srcBytes, {
    textEdits: [
      {
        id: 'narrow-cell',
        pageNumber: 1,
        rect: {x: 298 / 595, y: (842 - 512) / 842, w: 32 / 595, h: 14 / 842},
        originalText: '20',
        newText: '7.899,65 TL',
        bgColor: '#FFFFFF',
        textColor: '#000000',
        fontSize: 10,
      },
    ],
  });

  assert.equal(report.surgicalCount, 1);
  const outDoc = await PDFDocument.load(report.bytes);
  const decoded = decodePageContent(outDoc, 0) || '';
  const ops = scanContentTextOps(decoded) || [];
  assert.equal(ops.length, 1, `Expected 1 single-line op (no stacked wrap), got ${ops.length}`);
  assert.equal(ops[0].fontSize, 10, `Expected exact preserved fontSize 10 without auto-shrink, got ${ops[0].fontSize}`);
});

test('Android WebView font floor & sub-6pt invoice preservation + transform:scale overlay shield', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const root = process.cwd();

  // 1) Sub-6pt (5pt) invoice text preserves exact 5pt instead of clamping to 6pt
  const tinyBlocks = extractEditableTextLines(
    [{str: 'e-Arşiv', transform: [5, 0, 0, 5, 40, 200], width: 22, height: 5, fontName: 'f_serif'}],
    595,
    842,
    1,
    {f_serif: {fontFamily: 'Times New Roman, sans-serif'}}
  );
  assert.equal(tinyBlocks.length, 1);
  assert.equal(tinyBlocks[0].fontSize, 5);

  // 2) prepare-android.mjs (and generated MainActivity.java when present) disable WebView 8px font floor & system textZoom
  const targets = ['scripts/prepare-android.mjs'];
  const genMainActivity = 'android/app/src/main/java/com/morphstudio/app/MainActivity.java';
  if (fs.existsSync(path.join(root, genMainActivity))) {
    targets.push(genMainActivity);
  }
  for (const rel of targets) {
    const src = fs.readFileSync(path.join(root, rel), 'utf8');
    assert.ok(src.includes('setMinimumFontSize(1)'), `${rel} must setMinimumFontSize(1)`);
    assert.ok(src.includes('setMinimumLogicalFontSize(1)'), `${rel} must setMinimumLogicalFontSize(1)`);
    assert.ok(src.includes('setTextZoom(100)'), `${rel} must setTextZoom(100)`);
  }

  // 3) PdfDirectEditModal uses transform:scale unscaled PDF pt overlay + single-row rail + 400% zoom
  const modalSrc = fs.readFileSync(path.join(root, 'src/components/PdfDirectEditModal.tsx'), 'utf8');
  assert.ok(modalSrc.includes('transform: `scale(${scaleRatio})`'), 'overlay must use transform: scale(scaleRatio)');
  assert.ok(modalSrc.includes("transformOrigin: 'top left'"), 'overlay must anchor transformOrigin top left');
  assert.ok(modalSrc.includes('Math.min(400, z + 25)'), 'zoom max must be 400%');
});
