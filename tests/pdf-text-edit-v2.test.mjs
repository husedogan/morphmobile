import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  StandardFonts,
  degrees,
  rgb,
} from 'pdf-lib';
import {tsImport} from 'tsx/esm/api';

const {
  bytesToLatin1,
  decodePageContent,
  encodeTextWithPdfFont,
  latin1ToBytes,
  redactTextInRects,
  removeTextOpsInRectDetailed,
  scanContentTextOps,
  scanPageTextOpsRecursive,
} = await tsImport('../src/engine/pdfContentEdit.ts', import.meta.url);

const {
  PdfEncryptedError,
  applyPdfTextAndOverlayEdits,
  applyPdfTextAndOverlayEditsWithReport,
  commitTextEditWithHistory,
  undoLastTextEditSnapshot,
} = await tsImport('../src/engine/pdfTextEdit.ts', import.meta.url);

const {burnRedactionsSafely} = await tsImport('../src/engine/pdfPostProcess.ts', import.meta.url);

const ROOT = process.cwd();
const readNormalized = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

function decodeStreamHexStrings(stream) {
  return stream.replace(/<([0-9A-Fa-f]+)>/g, (full, hex) => {
    if (hex.length % 2 !== 0) return full;
    let out = '';
    for (let i = 0; i < hex.length; i += 2) {
      out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
    }
    return `(${out})`;
  });
}

test('v2 #1: embedded Unicode TTF (Type0) surgical edit preserves baseline/x within 0.5pt with zero opaque cover rect', async () => {
  const {default: fontkit} = await import('@pdf-lib/fontkit');
  const ttfBytes = fs.readFileSync(path.join(ROOT, 'public/fonts/DejaVuSans.ttf'));

  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const dejavu = await doc.embedFont(ttfBytes, {subset: true});
  const page = doc.addPage([595, 842]);
  page.drawText('Merhaba Dünya', {x: 72, y: 740, size: 16, font: dejavu, color: rgb(0.1, 0.2, 0.4)});
  page.drawText('Alt Satır Sabit', {x: 72, y: 660, size: 16, font: dejavu});

  const srcBytes = new Uint8Array(await doc.save());

  // Verify A6 original Type0 font encoder works on a saved PDF with flushed /ToUnicode CMap
  const loadedDoc = await PDFDocument.load(srcBytes);
  const res = loadedDoc.getPage(0).node.Resources();
  const origOps = scanContentTextOps(decodePageContent(loadedDoc, 0) || '') || [];
  assert.ok(origOps.length >= 2);
  const subsetEncoded = encodeTextWithPdfFont(loadedDoc, res, origOps[0].fontKey, 'Merhaba');
  assert.ok(subsetEncoded && subsetEncoded.startsWith('<') && subsetEncoded.endsWith('>'), 'Type0 /ToUnicode reverse encoding should encode subset glyphs');
  const missingGlyph = encodeTextWithPdfFont(loadedDoc, res, origOps[0].fontKey, 'Merhaba Ğ');
  assert.equal(missingGlyph, null, 'missing subset glyph must return null so caller falls back cleanly');

  // Target rect around "Merhaba Dünya" at x=72, y=740 (page 595x842)
  const report = await applyPdfTextAndOverlayEditsWithReport(srcBytes, {
    textEdits: [
      {
        id: 'uni-1',
        pageNumber: 1,
        rect: {x: 70 / 595, y: (842 - 758) / 842, w: 320 / 595, h: 24 / 842},
        originalText: 'Merhaba Dünya',
        newText: 'Merhaba Güzel Dünya',
        bgColor: '#FFFFFF',
        textColor: '#111827',
        fontSize: 16,
        userModifiedFontSize: false,
        userModifiedColor: false,
      },
    ],
  });

  assert.equal(report.surgicalCount, 1);
  assert.equal(report.fallbackOverlayCount, 0);
  assert.deepEqual(report.fallbackEditIds, []);

  const outDoc = await PDFDocument.load(report.bytes);
  const outContent = decodePageContent(outDoc, 0) || '';
  const outOps = scanContentTextOps(outContent) || [];

  // Exactly 2 text ops: untouched "Alt Satır Sabit" + newly placed "Merhaba Güzel Dünya" (old op stripped)
  assert.equal(outOps.length, 2, 'old text op must be removed and replaced by single new text op');
  const editedOp = outOps.find((o) => Math.abs(o.y - 740) < 2);
  assert.ok(editedOp, 'edited text op must exist near original baseline y=740');
  assert.ok(Math.abs(editedOp.x - 72) <= 0.5, `x diff must be <= 0.5pt, got ${Math.abs(editedOp.x - 72)}`);
  assert.ok(Math.abs(editedOp.y - 740) <= 0.5, `baseline y diff must be <= 0.5pt, got ${Math.abs(editedOp.y - 740)}`);
  assert.ok(Math.abs(editedOp.fillColor[2] - 0.4) < 0.02, 'original PDF ink color must be preserved');

  // Strict B5: zero opaque cover rectangle (`re` followed by fill `f`) in normal surgical edit
  assert.equal(/\bre\s+f\b/.test(outContent), false, 'normal text edit must NEVER draw opaque cover rectangle');
});

test('v2 #2: multi-run line (two fonts/colors on same baseline) strips all target runs, preserves neighbor line, and supports partial TJ split', async () => {
  const doc = await PDFDocument.create();
  const fBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fReg = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  const kBold = page.node.newFontDictionary('F1', fBold.ref);
  const kReg = page.node.newFontDictionary('F2', fReg.ref);

  const rawStream = [
    'q',
    'BT',
    `/${kBold} 14 Tf`,
    '1 0 0 1 72 720 Tm',
    '0.85 0.1 0.1 rg',
    '(RED_RUN ) Tj',
    `/${kReg} 14 Tf`,
    '0 0 0 rg',
    '(BLACK_RUN) Tj',
    'ET',
    'BT',
    `/${kReg} 14 Tf`,
    '0 0 0 rg',
    '1 0 0 1 72 680 Tm',
    '(NEIGHBOR_LINE_KEEP) Tj',
    'ET',
    'Q',
  ].join('\n');

  const st = doc.context.flateStream(latin1ToBytes(rawStream));
  page.node.set(PDFName.of('Contents'), doc.context.register(st));
  const srcBytes = new Uint8Array(await doc.save());

  const report = await applyPdfTextAndOverlayEditsWithReport(srcBytes, {
    textEdits: [
      {
        id: 'multi-1',
        pageNumber: 1,
        rect: {x: 68 / 595, y: (842 - 738) / 842, w: 260 / 595, h: 24 / 842},
        originalText: 'RED_RUN BLACK_RUN',
        newText: 'CLEAN_SINGLE_LINE',
        bgColor: '#FFFFFF',
        textColor: '#000000',
        fontSize: 14,
      },
    ],
  });

  assert.equal(report.surgicalCount, 1);
  assert.equal(report.fallbackOverlayCount, 0);

  const outDoc = await PDFDocument.load(report.bytes);
  const decoded = decodeStreamHexStrings(decodePageContent(outDoc, 0) || '');
  assert.equal(decoded.includes('RED_RUN'), false, 'first run must be stripped');
  assert.equal(decoded.includes('BLACK_RUN'), false, 'second run on same baseline must be stripped');
  assert.equal(decoded.includes('NEIGHBOR_LINE_KEEP'), true, 'neighbor line must stay intact');
  assert.equal(decoded.includes('CLEAN_SINGLE_LINE'), true, 'replacement text must be present');

  // Verify A5 partial TJ splitting keeps untouched elements & kerning intact
  const tjStream = 'BT /F1 12 Tf 1 0 0 1 50 700 Tm [(LEFT_KEEP) -300 (MID_STRIP) -300 (RIGHT_KEEP)] TJ ET';
  const splitRes = removeTextOpsInRectDetailed(tjStream, {x0: 105, y0: 692, x1: 185, y1: 712});
  assert.equal(splitRes.removed.length, 1);
  assert.equal(splitRes.content.includes('LEFT_KEEP'), true, 'left TJ segment outside rect must remain');
  assert.equal(splitRes.content.includes('MID_STRIP'), false, 'targeted TJ segment inside rect must be removed');
  assert.equal(splitRes.content.includes('RIGHT_KEEP'), true, 'right TJ segment outside rect must remain');
});

test('v2 #3: Form XObject (/Subtype /Form) text is edited & vector-redacted directly inside XObject stream without page cover rect', async () => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.TimesRoman);
  const page = doc.addPage([595, 842]);

  const formContent = [
    'BT',
    '/F1 16 Tf',
    '0 0 0 rg',
    '1 0 0 1 20 40 Tm',
    '(XOBJ_OLD_TEXT) Tj',
    '1 0 0 1 20 10 Tm',
    '(XOBJ_KEEP_TEXT) Tj',
    'ET',
  ].join('\n');

  const fontDict = doc.context.obj({F1: font.ref});
  const formRes = doc.context.obj({Font: fontDict});
  const formDict = doc.context.obj({
    Type: PDFName.of('XObject'),
    Subtype: PDFName.of('Form'),
    BBox: [0, 0, 300, 120],
    Matrix: [1, 0, 0, 1, 50, 660], // translates (20,40) -> page (70, 700)
    Resources: formRes,
  });
  const compressedForm = doc.context.flateStream(latin1ToBytes(formContent));
  formDict.set(PDFName.of('Filter'), compressedForm.dict.get(PDFName.of('Filter')));
  formDict.set(PDFName.of('Length'), compressedForm.dict.get(PDFName.of('Length')));
  const formStream = PDFRawStream.of(formDict, compressedForm.contents);
  const formRef = doc.context.register(formStream);

  // Attach Form XObject to page resources and invoke via `Do` only
  const xobjMap = doc.context.obj({Fm1: formRef});
  const pageRes = doc.context.obj({XObject: xobjMap});
  page.node.set(PDFName.of('Resources'), pageRes);
  const pageSt = doc.context.flateStream(latin1ToBytes('q\n/Fm1 Do\nQ\n'));
  page.node.set(PDFName.of('Contents'), doc.context.register(pageSt));

  const srcBytes = new Uint8Array(await doc.save());

  // Target XOBJ_OLD_TEXT at page user-space (70, 700)
  const report = await applyPdfTextAndOverlayEditsWithReport(srcBytes, {
    textEdits: [
      {
        id: 'xobj-1',
        pageNumber: 1,
        rect: {x: 65 / 595, y: (842 - 718) / 842, w: 220 / 595, h: 24 / 842},
        originalText: 'XOBJ_OLD_TEXT',
        newText: 'XOBJ_UPDATED',
        bgColor: '#FFFFFF',
        textColor: '#000000',
        fontSize: 16,
      },
    ],
  });

  assert.equal(report.surgicalCount, 1, 'Form XObject text edit must succeed surgically');
  assert.equal(report.fallbackOverlayCount, 0);

  const outDoc = await PDFDocument.load(report.bytes);
  const pageStream = decodePageContent(outDoc, 0) || '';
  assert.equal(/\bre\s+f\b/.test(pageStream), false, 'must NOT draw cover rectangle on page');

  const scannedOut = scanPageTextOpsRecursive(outDoc, 0);
  const formUnit = scannedOut.streams.find((s) => s.isFormXObject);
  assert.ok(formUnit, 'Form XObject stream must remain intact');
  const formDecoded = decodeStreamHexStrings(formUnit.content);
  assert.equal(formDecoded.includes('XOBJ_OLD_TEXT'), false, 'old text must be stripped from XObject stream');
  assert.equal(formDecoded.includes('XOBJ_UPDATED'), true, 'new text must be written inside XObject stream');
  assert.equal(formDecoded.includes('XOBJ_KEEP_TEXT'), true, 'untouched text inside XObject must remain');

  // D: Verify Form XObject vector redaction works with 0 raster calls
  let rasterCalls = 0;
  const redactedBytes = await burnRedactionsSafely(
    srcBytes,
    {1: [{x: 65 / 595, y: (842 - 718) / 842, w: 220 / 595, h: 24 / 842}]},
    {
      mode: 'vector',
      renderPageToPng: async () => {
        rasterCalls++;
        return new Uint8Array();
      },
    }
  );
  assert.equal(rasterCalls, 0, 'vector redaction should handle Form XObjects without rasterizing');
  const redDoc = await PDFDocument.load(redactedBytes);
  const redScan = scanPageTextOpsRecursive(redDoc, 0);
  const redForm = redScan.streams.find((s) => s.isFormXObject);
  assert.equal(redForm.content.includes('XOBJ_OLD_TEXT'), false, 'redacted XObject text must be stripped');
  assert.equal(redForm.content.includes('XOBJ_KEEP_TEXT'), true, 'non-redacted XObject text must stay');
});

test('v2 #4: inline image (BI..ID..EI) and normal text on same page edits surgically without corrupting inline image payload', async () => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  const fKey = page.node.newFontDictionary('F1', font.ref);

  const inlineImgBlock = 'BI /W 2 /H 2 /BPC 8 /CS /RGB /L 12 ID ABCDEFGHIJKL EI';
  const rawStream = [
    'q',
    '20 0 0 20 400 700 cm',
    inlineImgBlock,
    'Q',
    'BT',
    `/${fKey} 14 Tf`,
    '1 0 0 1 72 720 Tm',
    '(INLINE_PAGE_OLD) Tj',
    'ET',
  ].join('\n');

  const scannedRaw = scanContentTextOps(rawStream);
  assert.ok(scannedRaw !== null && scannedRaw.length === 1, 'scanContentTextOps must NOT return null for valid inline image');

  page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.flateStream(latin1ToBytes(rawStream))));
  const srcBytes = new Uint8Array(await doc.save());

  const report = await applyPdfTextAndOverlayEditsWithReport(srcBytes, {
    textEdits: [
      {
        id: 'bi-1',
        pageNumber: 1,
        rect: {x: 68 / 595, y: (842 - 738) / 842, w: 220 / 595, h: 24 / 842},
        originalText: 'INLINE_PAGE_OLD',
        newText: 'INLINE_PAGE_NEW',
        bgColor: '#FFFFFF',
        textColor: '#000000',
        fontSize: 14,
      },
    ],
  });

  assert.equal(report.surgicalCount, 1);
  assert.equal(report.fallbackOverlayCount, 0);

  const outDoc = await PDFDocument.load(report.bytes);
  const outContent = decodeStreamHexStrings(decodePageContent(outDoc, 0) || '');
  assert.equal(outContent.includes('INLINE_PAGE_OLD'), false);
  assert.equal(outContent.includes('INLINE_PAGE_NEW'), true);
  assert.equal(outContent.includes(inlineImgBlock), true, 'inline image binary block must remain byte-for-byte intact');
});

test('v2 #5: 90-degree rotated page AND rotated Tm preserve exact rotation orientation and baseline <= 0.5pt', async () => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  page.setRotation(degrees(90));
  const fKey = page.node.newFontDictionary('F1', font.ref);

  // Rotated text matrix (90deg CCW in PDF user space): [0, 1, -1, 0, 200, 300]
  const rawStream = [
    'BT',
    `/${fKey} 15 Tf`,
    '0 1 -1 0 200 300 Tm',
    '(ROTATED_TM_OLD) Tj',
    'ET',
  ].join('\n');
  page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.flateStream(latin1ToBytes(rawStream))));
  const srcBytes = new Uint8Array(await doc.save());

  // With page rot=90: visual (nx, ny) -> pdfX = ny * 595, pdfY = nx * 842
  // Target pdfX=200 -> ny≈200/595≈0.336, pdfY=300..440 -> nx≈300/842≈0.356..0.52
  const report = await applyPdfTextAndOverlayEditsWithReport(srcBytes, {
    textEdits: [
      {
        id: 'rot-tm-1',
        pageNumber: 1,
        rect: {x: 290 / 842, y: 185 / 595, w: 180 / 842, h: 35 / 595},
        originalText: 'ROTATED_TM_OLD',
        newText: 'ROTATED_TM_NEW',
        bgColor: '#FFFFFF',
        textColor: '#000000',
        fontSize: 15,
      },
    ],
  });

  assert.equal(report.surgicalCount, 1);
  const outDoc = await PDFDocument.load(report.bytes);
  const outContent = decodePageContent(outDoc, 0) || '';
  const ops = scanContentTextOps(outContent) || [];
  assert.equal(ops.length, 1);
  assert.ok(Math.abs(ops[0].x - 200) <= 0.5, `rotated x diff <= 0.5pt, got ${Math.abs(ops[0].x - 200)}`);
  assert.ok(Math.abs(ops[0].y - 300) <= 0.5, `rotated y diff <= 0.5pt, got ${Math.abs(ops[0].y - 300)}`);
  // Orientation vector (a=0, b=1, c=-1, d=0) preserved
  assert.ok(Math.abs(ops[0].tm[0]) < 0.01 && Math.abs(ops[0].tm[1] - 1) < 0.01, 'text matrix 90deg rotation must be preserved');
});

test('v2 #6: 3-line single-column paragraph reflow shifts downstream lines without overlap and leaves neighbor column untouched', async () => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);

  // Column 1 (x=72, width ~180pt): 3 lines spaced by 18pt
  page.drawText('Short line one', {x: 72, y: 700, size: 12, font});
  page.drawText('Paragraph line two', {x: 72, y: 682, size: 12, font});
  page.drawText('Paragraph line three', {x: 72, y: 664, size: 12, font});

  // Header above & right column (x=380) that MUST NOT shift
  page.drawText('HEADER_STATIC', {x: 72, y: 780, size: 14, font});
  page.drawText('RIGHT_COLUMN_KEEP', {x: 380, y: 682, size: 12, font});

  const srcBytes = new Uint8Array(await doc.save());

  // Edit line 1 in a 150pt-wide column so the replacement wraps onto 2 lines
  const report = await applyPdfTextAndOverlayEditsWithReport(srcBytes, {
    textEdits: [
      {
        id: 'reflow-1',
        pageNumber: 1,
        rect: {x: 68 / 595, y: (842 - 714) / 842, w: 150 / 595, h: 18 / 842},
        originalText: 'Short line one',
        newText: 'This extended first line will definitely wrap onto two lines now',
        bgColor: '#FFFFFF',
        textColor: '#000000',
        fontSize: 12,
      },
    ],
  });

  assert.equal(report.surgicalCount, 1);
  assert.ok(report.reflowedCount >= 2, `expected >= 2 reflowed downstream lines, got ${report.reflowedCount}`);

  const outDoc = await PDFDocument.load(report.bytes);
  const outContent = decodePageContent(outDoc, 0) || '';
  const ops = scanContentTextOps(outContent) || [];

  const leftColOps = ops.filter((o) => o.x < 250 && o.y < 750).sort((a, b) => b.y - a.y);
  assert.ok(leftColOps.length >= 4, 'wrapped line 1 (2+ lines) + shifted lines 2 & 3 must all exist');

  // Verify no vertical overlap between consecutive lines in the column (>= fontSize * 1.05)
  for (let i = 1; i < leftColOps.length; i++) {
    const gap = leftColOps[i - 1].y - leftColOps[i].y;
    assert.ok(
      gap >= 12 * 1.05,
      `lines ${i - 1} and ${i} must not overlap (gap=${gap.toFixed(2)}pt)`
    );
  }

  // Verify right column and header stayed at exact original Y
  const rightCol = ops.find((o) => o.x > 350);
  const header = ops.find((o) => o.y > 760);
  assert.ok(rightCol && Math.abs(rightCol.y - 682) < 0.5, 'neighbor column must NOT shift');
  assert.ok(header && Math.abs(header.y - 780) < 0.5, 'header above paragraph must NOT shift');
});

test('v2 #7: strict fallback report lists fallbackEditIds, refuses silent cover rect, and modal shows persistent 3-option warning before closing', async () => {
  // Blank/scanned-like page with zero text operators
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]);
  const blankBytes = new Uint8Array(await doc.save());

  const payload = {
    textEdits: [
      {
        id: 'scan-line-1',
        pageNumber: 1,
        rect: {x: 0.1, y: 0.1, w: 0.4, h: 0.04},
        originalText: 'Scanned OCR Text',
        newText: 'Edited OCR Text',
        bgColor: '#FFFFFF',
        textColor: '#111827',
        fontSize: 14,
      },
    ],
  };

  // Default strict mode: reports fallbackEditIds and does NOT silently draw an opaque cover rect
  const strictReport = await applyPdfTextAndOverlayEditsWithReport(blankBytes, payload);
  assert.equal(strictReport.surgicalCount, 0);
  assert.equal(strictReport.fallbackOverlayCount, 1);
  assert.deepEqual(strictReport.fallbackEditIds, ['scan-line-1']);
  const strictDoc = await PDFDocument.load(strictReport.bytes);
  assert.equal(/\bre\s+f\b/.test(decodePageContent(strictDoc, 0) || ''), false, 'strict mode must not draw silent cover rect');

  // Confirmed allowFallbackOverlay: draws fallback overlay cleanly
  const confirmedReport = await applyPdfTextAndOverlayEditsWithReport(blankBytes, {
    ...payload,
    allowFallbackOverlay: true,
  });
  assert.equal(confirmedReport.fallbackOverlayCount, 1);
  const confDoc = await PDFDocument.load(confirmedReport.bytes);
  const confOps = scanContentTextOps(decodePageContent(confDoc, 0) || '') || [];
  assert.ok(confOps.length >= 1, 'confirmed fallback must draw replacement text');

  // Verify PdfDirectEditModal.tsx implements persistent 3-option warning + transparent preview + in-place editor (CRLF-normalized)
  const modalSrc = readNormalized('src/components/PdfDirectEditModal.tsx');
  assert.ok(modalSrc.includes('pendingFallbackConfirm'), 'modal must hold persistent fallback confirmation state');
  assert.ok(modalSrc.includes('Yine de kaydet') && modalSrc.includes('Yedekleri atla') && modalSrc.includes('Vazgeç'), 'modal must render all 3 fallback confirmation options');
  assert.ok(modalSrc.includes("ed.whiteoutOnly ? ed.bgColor : 'transparent'"), 'committed text edit previews must be transparent (opaque only for whiteoutOnly)');
  assert.ok(modalSrc.includes('inPlaceTextareaRef'), 'modal must render in-place on-page textarea');
});

test('v2 #8: encrypted PDF is blocked from saving (encryptedBlocked === true and throws in wrapper)', async () => {
  // Create a real encrypted PDF via @cantoo/pdf-lib (already installed in workspace)
  const {PDFDocument: CantooPDFDocument} = await import('@cantoo/pdf-lib');
  const encDoc = await CantooPDFDocument.create();
  const page = encDoc.addPage([595, 842]);
  page.drawText('CONFIDENTIAL', {x: 72, y: 720, size: 14});
  encDoc.encrypt({userPassword: '', ownerPassword: 'owner-secret-password'});
  const encBytes = new Uint8Array(await encDoc.save());

  const probe = await PDFDocument.load(encBytes, {ignoreEncryption: true});
  assert.equal(probe.isEncrypted, true, 'fixture must be recognized as encrypted by pdf-lib');

  const report = await applyPdfTextAndOverlayEditsWithReport(encBytes, {
    textEdits: [
      {
        id: 'enc-1',
        pageNumber: 1,
        rect: {x: 0.1, y: 0.1, w: 0.3, h: 0.04},
        originalText: 'CONFIDENTIAL',
        newText: 'MODIFIED',
        bgColor: '#FFFFFF',
        textColor: '#000000',
        fontSize: 14,
      },
    ],
  });

  assert.equal(report.encryptedBlocked, true, 'report must flag encryptedBlocked === true');
  assert.equal(report.bytes.byteLength, 0, 'encrypted PDF must NOT produce saved output bytes');

  await assert.rejects(
    () =>
      applyPdfTextAndOverlayEdits(encBytes, {
        textEdits: [],
      }),
    (err) => err instanceof PdfEncryptedError && err.encryptedBlocked === true,
    'wrapper applyPdfTextAndOverlayEdits must throw PdfEncryptedError on encrypted PDFs'
  );

  // Verify modal has persistent encrypted banner & disables save
  const modalSrc = readNormalized('src/components/PdfDirectEditModal.tsx');
  assert.ok(modalSrc.includes('Şifreli PDF — metin düzenlemek için önce şifresini kaldırın'), 'modal must show persistent TR encrypted banner');
  assert.ok(modalSrc.includes('isEncryptedPdf'), 'modal must track and guard encrypted state');
});

test('v2 #9: snapshot-based Undo restores previous edit on second-edit undo and removes on first-edit undo', () => {
  const baseEdit = {
    id: 'p1-line-0',
    pageNumber: 1,
    rect: {x: 0.1, y: 0.1, w: 0.4, h: 0.04},
    originalText: 'A',
    newText: 'B',
    bgColor: '#FFFFFF',
    textColor: '#111827',
    fontSize: 14,
  };

  // Edit 1: A -> B
  const s1 = commitTextEditWithHistory([], [], baseEdit);
  assert.equal(s1.edits.length, 1);
  assert.equal(s1.edits[0].newText, 'B');
  assert.equal(s1.undoStack.length, 1);

  // Edit 2 on same line: B -> C
  const s2 = commitTextEditWithHistory(s1.edits, s1.undoStack, {...baseEdit, newText: 'C', fontSize: 16});
  assert.equal(s2.edits.length, 1);
  assert.equal(s2.edits[0].newText, 'C');
  assert.equal(s2.undoStack.length, 2);

  // Undo #1: C -> B restored (NOT deleted!)
  const u1 = undoLastTextEditSnapshot(s2.edits, s2.undoStack);
  assert.equal(u1.edits.length, 1, 'first undo after double edit must restore previous edit, not delete it');
  assert.equal(u1.edits[0].newText, 'B');
  assert.equal(u1.edits[0].fontSize, 14);
  assert.equal(u1.undoStack.length, 1);

  // Undo #2: B -> removed (original PDF text A remains)
  const u2 = undoLastTextEditSnapshot(u1.edits, u1.undoStack);
  assert.equal(u2.edits.length, 0, 'second undo must remove initial edit entry');
  assert.equal(u2.undoStack.length, 0);
});

test('v2 #10: real Bold/Italic uses Standard 14 variants for WinAnsi and PDF 2 Tr / Tm shear for Unicode TTF (zero faux double-draw)', async () => {
  const doc = await PDFDocument.create();
  const serif = await doc.embedFont(StandardFonts.TimesRoman);
  const page = doc.addPage([595, 842]);
  page.drawText('Original Serif Title', {x: 72, y: 740, size: 16, font: serif});
  page.drawText('Original Second Line', {x: 72, y: 680, size: 16, font: serif});
  const srcBytes = new Uint8Array(await doc.save());

  // 1) WinAnsi bold+italic edit on Serif line -> uses TimesRomanBoldItalic (1 Tj op, no 2 Tr, no double-draw)
  // 2) Turkish Unicode bold+italic edit -> uses DejaVuSans.ttf with `2 Tr` + shear `Tm` (1 Tj op, NO double-draw)
  const report = await applyPdfTextAndOverlayEditsWithReport(srcBytes, {
    textEdits: [
      {
        id: 'style-winansi',
        pageNumber: 1,
        rect: {x: 68 / 595, y: (842 - 758) / 842, w: 260 / 595, h: 24 / 842},
        originalText: 'Original Serif Title',
        newText: 'Updated Serif Bold Italic',
        bgColor: '#FFFFFF',
        textColor: '#000000',
        fontSize: 16,
        bold: true,
        italic: true,
        userModifiedStyle: true,
      },
      {
        id: 'style-unicode',
        pageNumber: 1,
        rect: {x: 68 / 595, y: (842 - 698) / 842, w: 260 / 595, h: 24 / 842},
        originalText: 'Original Second Line',
        newText: 'Çağdaş Türkçe Başlık',
        bgColor: '#FFFFFF',
        textColor: '#000000',
        fontSize: 16,
        bold: true,
        italic: true,
        userModifiedStyle: true,
      },
    ],
  });

  assert.equal(report.surgicalCount, 2);
  const outDoc = await PDFDocument.load(report.bytes);
  const outContent = decodePageContent(outDoc, 0) || '';
  const ops = scanContentTextOps(outContent) || [];

  // Strictly 2 text-showing ops (zero faux double-draw!)
  assert.equal(ops.length, 2, 'must emit exactly 1 Tj op per edited line (no faux double-draw bold)');

  // Check Unicode bold+italic op uses `2 Tr` and sheared `Tm` (c != 0)
  const uniOp = ops.find((o) => Math.abs(o.y - 680) < 2);
  assert.ok(uniOp, 'Unicode styled op must be at y=680');
  assert.equal(uniOp.tr, 2, 'single-weight Unicode TTF bold must use PDF render mode 2 Tr');
  assert.ok(Math.abs(uniOp.tm[2]) > 0.15, 'single-weight Unicode TTF italic must apply Tm shear');

  // Verify serif WinAnsi edit chose Times-BoldItalic resource
  const serifOp = ops.find((o) => Math.abs(o.y - 740) < 2);
  assert.ok(serifOp, 'Serif styled op must be at y=740');
  const fonts = outDoc.getPage(0).node.Resources()?.lookup(PDFName.of('Font'));
  const fontObj = fonts?.lookup(PDFName.of(serifOp.fontKey.replace(/^\//, '')));
  const baseFont = fontObj?.lookup(PDFName.of('BaseFont'))?.toString() || '';
  assert.ok(baseFont.includes('Times-BoldItalic'), `expected Times-BoldItalic Standard 14 variant, got ${baseFont}`);
});
