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
  inspectPdfFontResource,
  latin1ToBytes,
  parseToUnicodeReverseMap,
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
  executePdfDirectSaveFlow,
  extractEditableTextLines,
  formatStampDisplayText,
  probePdfBlockTrueStyle,
  shouldKeepPdfTextEdit,
  undoLastTextEditSnapshot,
  wrapTextToWidth,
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

test('v2 #7: runtime single-pass save flow returns needs_fallback_confirm, skips fallbacks cleanly, or draws confirmed fallback overlay', async () => {
  // Page 1 has real surgical text + a second unmatchable OCR-like edit on blank region -> tests single-pass surgical caching + 3-option flow
  const doc = await PDFDocument.create();
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  const p1 = doc.addPage([595, 842]);
  p1.drawText('Surgical Header', {x: 72, y: 760, size: 16, font: helv});
  doc.addPage([595, 842]); // blank scanned-like page 2
  const srcBytes = new Uint8Array(await doc.save());

  const payload = {
    textEdits: [
      {
        id: 'surg-1',
        pageNumber: 1,
        rect: {x: 68 / 595, y: (842 - 778) / 842, w: 200 / 595, h: 24 / 842},
        originalText: 'Surgical Header',
        newText: 'Updated Header',
        bgColor: '#FFFFFF',
        textColor: '#111827',
        fontSize: 16,
      },
      {
        id: 'scan-line-1',
        pageNumber: 2,
        rect: {x: 0.1, y: 0.1, w: 0.4, h: 0.04},
        originalText: 'Scanned OCR Text',
        newText: 'Edited OCR Text',
        bgColor: '#FFFFFF',
        textColor: '#111827',
        fontSize: 14,
      },
    ],
  };

  // Step 1: Strict trial stops with `needs_fallback_confirm` & cached post-surgical bytes (zero cover rect)
  const strictOutcome = await executePdfDirectSaveFlow(srcBytes, payload, 'strict');
  assert.equal(strictOutcome.status, 'needs_fallback_confirm');
  assert.deepEqual(strictOutcome.session.fallbackEditIds, ['scan-line-1']);
  assert.deepEqual(strictOutcome.session.pages, [2]);
  assert.equal(strictOutcome.session.count, 1);
  assert.ok(strictOutcome.session.surgicalBytes.byteLength > 0);
  const strictDoc = await PDFDocument.load(strictOutcome.session.surgicalBytes);
  assert.equal(/\bre\s+f\b/.test(decodePageContent(strictDoc, 1) || ''), false, 'strict pass must not draw silent cover rect on page 2');

  // Step 2a: User chooses "Yedekleri atla" (`skip_fallback`) reusing cached session -> page 1 surgical saved, page 2 untouched
  const skipOutcome = await executePdfDirectSaveFlow(srcBytes, payload, 'skip_fallback', strictOutcome.session);
  assert.equal(skipOutcome.status, 'ready');
  assert.equal(skipOutcome.surgicalCount, 1);
  assert.equal(skipOutcome.fallbackOverlayCount, 0);
  const skipDoc = await PDFDocument.load(skipOutcome.bytes);
  assert.ok(decodeStreamHexStrings(decodePageContent(skipDoc, 0) || '').includes('Updated Header'));
  assert.equal((scanContentTextOps(decodePageContent(skipDoc, 1) || '') || []).length, 0, 'skip_fallback must leave fallback page untouched');

  // Step 2b: User chooses "Yine de kaydet" (`allow_fallback`) reusing cached session -> page 1 surgical + page 2 fallback drawn
  const allowOutcome = await executePdfDirectSaveFlow(srcBytes, payload, 'allow_fallback', strictOutcome.session);
  assert.equal(allowOutcome.status, 'ready');
  assert.equal(allowOutcome.surgicalCount, 1);
  assert.equal(allowOutcome.fallbackOverlayCount, 1);
  const allowDoc = await PDFDocument.load(allowOutcome.bytes);
  assert.ok(decodeStreamHexStrings(decodePageContent(allowDoc, 0) || '').includes('Updated Header'));
  assert.ok((scanContentTextOps(decodePageContent(allowDoc, 1) || '') || []).length >= 1, 'confirmed fallback must draw replacement text on page 2');
});

test('v2 #8: encrypted PDF (owner & user password) is blocked at runtime across engine, wrapper, and annotation-only save flow', async () => {
  const {PDFDocument: CantooPDFDocument} = await import('@cantoo/pdf-lib');

  // Fixture A: owner-password encrypted
  const encDoc = await CantooPDFDocument.create();
  encDoc.addPage([595, 842]).drawText('CONFIDENTIAL', {x: 72, y: 720, size: 14});
  encDoc.encrypt({userPassword: '', ownerPassword: 'owner-secret-password'});
  const ownerEncBytes = new Uint8Array(await encDoc.save());

  // Fixture B: user-password encrypted
  const userEncDoc = await CantooPDFDocument.create();
  userEncDoc.addPage([595, 842]).drawText('TOP SECRET', {x: 72, y: 720, size: 14});
  userEncDoc.encrypt({userPassword: 'open-password-123', ownerPassword: 'owner-password-456'});
  const userEncBytes = new Uint8Array(await userEncDoc.save());

  for (const encBytes of [ownerEncBytes, userEncBytes]) {
    const probe = await PDFDocument.load(encBytes, {ignoreEncryption: true});
    assert.equal(probe.isEncrypted, true, 'fixture must be recognized as encrypted');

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
    assert.equal(report.encryptedBlocked, true);
    assert.equal(report.bytes.byteLength, 0);

    await assert.rejects(
      () => applyPdfTextAndOverlayEdits(encBytes, {textEdits: []}),
      (err) => err instanceof PdfEncryptedError && err.encryptedBlocked === true
    );

    // P3.2: executePdfDirectSaveFlow blocks even when textEdits/shapes/stamps are empty (annotation/OCR/form-only path)
    const emptyFlow = await executePdfDirectSaveFlow(encBytes, {textEdits: [], shapes: [], stamps: [], blankPages: []}, 'strict');
    assert.equal(emptyFlow.status, 'encrypted_blocked');
  }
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

  // Check Unicode bold+italic edit on Serif line uses real bundled DejaVuSerif-BoldItalic.ttf (zero fake 2 Tr / shear!)
  const uniOp = ops.find((o) => Math.abs(o.y - 680) < 2);
  assert.ok(uniOp, 'Unicode styled op must be at y=680');
  const uniFonts = outDoc.getPage(0).node.Resources()?.lookup(PDFName.of('Font'));
  const uniFontObj = uniFonts?.lookup(PDFName.of(uniOp.fontKey.replace(/^\//, '')));
  const uniBaseFont = uniFontObj?.lookup(PDFName.of('BaseFont'))?.toString() || '';
  assert.ok(
    uniBaseFont.includes('DejaVuSerif-BoldItalic'),
    `expected real bundled DejaVuSerif-BoldItalic TTF for Turkish Serif Bold+Italic, got ${uniBaseFont}`
  );
  assert.equal(uniOp.tr, 0, 'real Bold TTF must NOT apply synthetic 2 Tr stroke');
  assert.equal(uniOp.tm[2], 0, 'real Italic TTF must NOT apply synthetic Tm shear');

  // Verify serif WinAnsi edit chose Times-BoldItalic resource
  const serifOp = ops.find((o) => Math.abs(o.y - 740) < 2);
  assert.ok(serifOp, 'Serif styled op must be at y=740');
  const fonts = outDoc.getPage(0).node.Resources()?.lookup(PDFName.of('Font'));
  const fontObj = fonts?.lookup(PDFName.of(serifOp.fontKey.replace(/^\//, '')));
  const baseFont = fontObj?.lookup(PDFName.of('BaseFont'))?.toString() || '';
  assert.ok(baseFont.includes('Times-BoldItalic'), `expected Times-BoldItalic Standard 14 variant, got ${baseFont}`);
});

/* ---------------- beta.23 P1 / P2 / P3 Hardening Tests ---------------- */

test('v2.3 #11 (P1.1): Times-Bold line edited with bold:false & userModifiedStyle:false preserves Times-Bold and probes true style/color', async () => {
  const doc = await PDFDocument.create();
  const timesBold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const page = doc.addPage([595, 842]);
  page.drawText('Bold Title', {x: 72, y: 740, size: 18, font: timesBold, color: rgb(0.1, 0.2, 0.4)});
  const srcBytes = new Uint8Array(await doc.save());

  const rect = {x: 68 / 595, y: (842 - 760) / 842, w: 180 / 595, h: 26 / 842};

  // Probe true style & ink color directly from PDF stream
  const probed = await probePdfBlockTrueStyle(srcBytes, 1, rect);
  assert.ok(probed, 'probePdfBlockTrueStyle must detect PDF block style');
  assert.equal(probed.fontFamily, 'serif');
  assert.equal(probed.bold, true);
  assert.equal(probed.italic, false);
  assert.equal(probed.textColor.toLowerCase(), '#1a3366');

  // Edit with PDF.js-like heuristic bold:false, userModifiedStyle:false -> must NOT downgrade to regular Times-Roman!
  const report = await applyPdfTextAndOverlayEditsWithReport(srcBytes, {
    textEdits: [
      {
        id: 'p1-bold',
        pageNumber: 1,
        rect,
        originalText: 'Bold Title',
        newText: 'Updated Bold Title',
        bgColor: '#FFFFFF',
        textColor: '#000000',
        fontSize: 18,
        bold: false,
        italic: false,
        userModifiedStyle: false,
        userModifiedColor: false,
      },
    ],
  });

  assert.equal(report.surgicalCount, 1);
  const outDoc = await PDFDocument.load(report.bytes);
  const ops = scanContentTextOps(decodePageContent(outDoc, 0) || '') || [];
  assert.equal(ops.length, 1);
  const fonts = outDoc.getPage(0).node.Resources()?.lookup(PDFName.of('Font'));
  const fontObj = fonts?.lookup(PDFName.of(ops[0].fontKey.replace(/^\//, '')));
  const baseFont = fontObj?.lookup(PDFName.of('BaseFont'))?.toString() || '';
  assert.ok(baseFont.includes('Times-Bold'), `expected original Times-Bold preserved, got ${baseFont}`);
});

test('v2.3 #12 (P1.2): multi-stream page + Form XObject selects anchor from its OWN stream (resources, CTM, and writeback)', async () => {
  const doc = await PDFDocument.create();
  const fPage = await doc.embedFont(StandardFonts.Helvetica);
  const fFormBold = await doc.embedFont(StandardFonts.CourierBold);
  const page = doc.addPage([595, 842]);

  // Form XObject at x=60, y=700 (LEFT side of line) using Courier-Bold
  const formBody = 'BT /FF1 14 Tf 1 0 0 1 10 20 Tm (LeftForm) Tj ET\n';
  const formStream = doc.context.flateStream(latin1ToBytes(formBody));
  formStream.dict.set(PDFName.of('Type'), PDFName.of('XObject'));
  formStream.dict.set(PDFName.of('Subtype'), PDFName.of('Form'));
  formStream.dict.set(PDFName.of('BBox'), doc.context.obj([0, 0, 200, 60]));
  formStream.dict.set(PDFName.of('Matrix'), doc.context.obj([1, 0, 0, 1, 50, 680]));
  formStream.dict.set(
    PDFName.of('Resources'),
    doc.context.obj({Font: {FF1: fFormBold.ref}})
  );
  const formRef = doc.context.register(formStream);

  // Page stream draws right suffix at x=160, y=700 AND invokes /Fm1 (so page stream is scanned FIRST, Form XObject SECOND!)
  const pageFontKey = page.node.newFontDictionary('F1', fPage.ref);
  page.node.setXObject(PDFName.of('Fm1'), formRef);
  const pageBody = [
    `BT ${pageFontKey.toString()} 14 Tf 1 0 0 1 160 700 Tm (RightPage) Tj ET`,
    'q /Fm1 Do Q',
  ].join('\n');
  const pStream = doc.context.flateStream(latin1ToBytes(pageBody));
  page.node.set(PDFName.of('Contents'), doc.context.obj([doc.context.register(pStream)]));

  const srcBytes = new Uint8Array(await doc.save());

  // Target rect spans both Form XObject (x=60, y=700) and page text (x=160, y=700)
  const report = await applyPdfTextAndOverlayEditsWithReport(srcBytes, {
    textEdits: [
      {
        id: 'multi-stream-1',
        pageNumber: 1,
        rect: {x: 55 / 595, y: (842 - 716) / 842, w: 220 / 595, h: 24 / 842},
        originalText: 'LeftForm RightPage',
        newText: 'UnifiedAnchor',
        bgColor: '#FFFFFF',
        textColor: '#000000',
        fontSize: 14,
        bold: false,
        userModifiedStyle: false,
      },
    ],
  });

  assert.equal(report.surgicalCount, 1);
  const outDoc = await PDFDocument.load(report.bytes);
  const scanned = scanPageTextOpsRecursive(outDoc, 0);
  const formUnit = scanned.streams.find((s) => s.isFormXObject);
  const pageUnit = scanned.streams.find((s) => !s.isFormXObject);
  assert.ok(formUnit && pageUnit);
  // New text must be written into anchor's OWN Form XObject stream at page x=60, y=700 using Courier-Bold (/FF1)!
  assert.equal(pageUnit.ops.length, 0, 'page stream op must be stripped without misplacing new block onto page stream');
  assert.equal(formUnit.ops.length, 1, 'new text block must be emitted into anchor Form XObject stream');
  assert.ok(Math.abs(formUnit.ops[0].x - 60) <= 0.5, `expected page x=60, got ${formUnit.ops[0].x}`);
  assert.ok(Math.abs(formUnit.ops[0].y - 700) <= 0.5, `expected page y=700, got ${formUnit.ops[0].y}`);
  assert.equal(formUnit.ops[0].fontKey, '/FF1', 'must reuse anchor Form XObject font /FF1 (Courier-Bold)');
});

test('v2.3 #13 (P1.3): simple subset TrueType/Type1 validates /FirstChar-/LastChar-/Widths and rejects missing glyphs instead of emitting .notdef', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);

  // Synthetic subset TrueType font covering ONLY A(65), B(66), C(67); D(68) is outside /LastChar and zero-width
  const fontDict = doc.context.obj({
    Type: PDFName.of('Font'),
    Subtype: PDFName.of('TrueType'),
    BaseFont: PDFName.of('ABCDEE+CustomSubset'),
    Encoding: PDFName.of('WinAnsiEncoding'),
    FirstChar: 65,
    LastChar: 67,
    Widths: [650, 620, 680],
  });
  const fRef = doc.context.register(fontDict);
  const fKey = page.node.newFontDictionary('FSub', fRef);
  const res = page.node.Resources();

  const info = inspectPdfFontResource(doc, res, fKey.toString());
  assert.ok(info, 'must inspect subset TrueType font');
  assert.equal(info.isSubset, true);
  assert.equal(info.encode('ABC'), '(ABC)', 'covered subset glyphs must encode');
  assert.equal(info.encode('ABD'), null, 'out-of-range glyph D must return null to prevent .notdef box');
  assert.ok(info.measureWidth, 'must expose native /Widths measurement');
  // Width of "AB" at 10pt = (650 + 620) * 10 / 1000 = 12.7pt
  assert.ok(Math.abs((info.measureWidth('AB', 10) || 0) - 12.7) < 0.01);
});

test('v2.3 #14 (P2.1/P2.2/P2.5/P2.6): word-level Tj split, no mid-word prose break (URL/hash exception only), UTF-16BE CMap, and strict /L inline image', () => {
  // P2.1: Multi-word Tj partial selection preserves outer words as TJ with kerning
  const stream = 'BT /F1 12 Tf 1 0 0 1 72 700 Tm (KeepLeft TargetWord KeepRight) Tj ET';
  const stripped = removeTextOpsInRectDetailed(stream, {x0: 122, y0: 694, x1: 190, y1: 714});
  assert.equal(stripped.removed.length, 1);
  assert.equal(stripped.partialWarnings.length, 1);
  assert.ok(stripped.content.includes('(KeepLeft)'), 'left outer word must be preserved');
  assert.ok(stripped.content.includes('(KeepRight)'), 'right outer word must be preserved');
  assert.ok(!stripped.content.includes('TargetWord'), 'targeted middle word must be removed');

  // P2.2 + Rubik #3: wrapTextToWidth NEVER splits normal prose word mid-word, ONLY URLs and SHA-256 hashes
  const measure = (s) => s.length * 8;
  const proseLines = wrapTextToWidth('Merhaba Supercalifragilistic', 80, measure);
  assert.deepEqual(proseLines, ['Merhaba', 'Supercalifragilistic'], 'normal words must never split mid-word');
  const urlLines = wrapTextToWidth('https://example.com/very/long/download/path', 120, measure);
  assert.ok(urlLines.length >= 2, 'long URLs may wrap via break-all exception');
  const hashLines = wrapTextToWidth('4c5555e7a7bcdbce9e738b21b724e123456789abcdef', 120, measure);
  assert.ok(hashLines.length >= 2, 'long hex hashes may wrap via break-all exception');

  // P2.5: UTF-16BE surrogate pair in ToUnicode CMap + ligature exclusion
  const cmap = [
    'beginbfchar',
    '<0001> <D83DDE00>', // 😀 (U+1F600)
    '<0002> <00660069>', // "fi" ligature (2 codepoints -> excluded from single-scalar reverse map)
    'endbfchar',
    'beginbfrange',
    '<0010> <0011> <D83DDE01>', // 😁, 😂
    'endbfrange',
  ].join('\n');
  const rev = parseToUnicodeReverseMap(cmap);
  assert.equal(rev.get('😀'), '0001');
  assert.equal(rev.get('😁'), '0010');
  assert.equal(rev.get('😂'), '0011');
  assert.equal(rev.has('fi'), false, 'multi-codepoint ligature must not pollute single-codepoint reverse map');

  // P2.6: Inline image with mismatched /L MUST fail closed (null), NOT fall back to binary EI scan
  const badInline = 'BI /W 2 /H 2 /L 20 ID abc EI defg EI BT /F1 12 Tf 1 0 0 1 72 700 Tm (After) Tj ET';
  assert.equal(scanContentTextOps(badInline), null, 'mismatched /L must reject stream rather than early-matching EI');
});

test('v2.3 #15 (P2.3): reflow safely skips rotated pages and vector-underlined bands (populates reflowSkippedIds)', async () => {
  // Case A: 90-degree rotated page expanding from 1 line -> 3 lines must skip reflow and record reflowSkippedIds
  const rotDoc = await PDFDocument.create();
  const helv = await rotDoc.embedFont(StandardFonts.Helvetica);
  const rPage = rotDoc.addPage([595, 842]);
  rPage.setRotation(degrees(90));
  rPage.drawText('Line 1', {x: 100, y: 100, size: 12, font: helv, rotate: degrees(90)});
  rPage.drawText('Line 2', {x: 120, y: 100, size: 12, font: helv, rotate: degrees(90)});
  const rotBytes = new Uint8Array(await rotDoc.save());

  const rotReport = await applyPdfTextAndOverlayEditsWithReport(rotBytes, {
    textEdits: [
      {
        id: 'rot-reflow-1',
        pageNumber: 1,
        rect: {x: 95 / 842, y: (100 - 10) / 595, w: 60 / 842, h: 18 / 595},
        originalText: 'Line 1',
        newText: 'Long rotated text that wraps across multiple lines cleanly',
        bgColor: '#FFFFFF',
        textColor: '#000000',
        fontSize: 12,
      },
    ],
  });
  assert.ok(rotReport.reflowSkippedIds?.includes('rot-reflow-1'), 'rotated reflow must be skipped safely');

  // Case B: Vector horizontal rule inside downstream band must abort reflow cleanly
  const vecDoc = await PDFDocument.create();
  const f = await vecDoc.embedFont(StandardFonts.Helvetica);
  const vPage = vecDoc.addPage([595, 842]);
  vPage.drawText('First line', {x: 72, y: 740, size: 12, font: f});
  vPage.drawLine({start: {x: 72, y: 730}, end: {x: 240, y: 730}, thickness: 1});
  vPage.drawText('Second line', {x: 72, y: 720, size: 12, font: f});
  const vecBytes = new Uint8Array(await vecDoc.save());

  const vecReport = await applyPdfTextAndOverlayEditsWithReport(vecBytes, {
    textEdits: [
      {
        id: 'vec-reflow-1',
        pageNumber: 1,
        rect: {x: 70 / 595, y: (842 - 754) / 842, w: 120 / 595, h: 18 / 842},
        originalText: 'First line',
        newText: 'First line expanded across multiple lines here',
        bgColor: '#FFFFFF',
        textColor: '#000000',
        fontSize: 12,
      },
    ],
  });
  assert.equal(vecReport.reflowedCount, 0);
  assert.ok(vecReport.reflowSkippedIds?.includes('vec-reflow-1'), 'vector divider in band must skip reflow safely');
});

test('v2.3 #16 (P3.1): multi-stream /Contents array and nested depth-2 Form XObject both edit surgically', async () => {
  const doc = await PDFDocument.create();
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);

  // Nested Form XObject: page -> FormOuter -> FormInner
  const innerStream = doc.context.flateStream(
    latin1ToBytes('BT /FI 12 Tf 1 0 0 1 10 10 Tm (NestedInner) Tj ET\n')
  );
  innerStream.dict.set(PDFName.of('Type'), PDFName.of('XObject'));
  innerStream.dict.set(PDFName.of('Subtype'), PDFName.of('Form'));
  innerStream.dict.set(PDFName.of('BBox'), doc.context.obj([0, 0, 200, 40]));
  innerStream.dict.set(PDFName.of('Matrix'), doc.context.obj([1, 0, 0, 1, 20, 30]));
  innerStream.dict.set(PDFName.of('Resources'), doc.context.obj({Font: {FI: helv.ref}}));
  const innerRef = doc.context.register(innerStream);

  const outerStream = doc.context.flateStream(latin1ToBytes('q /FmInner Do Q\n'));
  outerStream.dict.set(PDFName.of('Type'), PDFName.of('XObject'));
  outerStream.dict.set(PDFName.of('Subtype'), PDFName.of('Form'));
  outerStream.dict.set(PDFName.of('BBox'), doc.context.obj([0, 0, 300, 100]));
  outerStream.dict.set(PDFName.of('Matrix'), doc.context.obj([1, 0, 0, 1, 42, 600]));
  outerStream.dict.set(PDFName.of('Resources'), doc.context.obj({XObject: {FmInner: innerRef}}));
  const outerRef = doc.context.register(outerStream);

  const fk = page.node.newFontDictionary('F1', helv.ref);
  page.node.setXObject(PDFName.of('FmOuter'), outerRef);

  // Page /Contents as a 2-element PDFArray!
  const s1 = doc.context.register(
    doc.context.flateStream(latin1ToBytes(`BT ${fk.toString()} 12 Tf 1 0 0 1 72 760 Tm (ArrayPartOne) Tj ET\n`))
  );
  const s2 = doc.context.register(doc.context.flateStream(latin1ToBytes('q /FmOuter Do Q\n')));
  page.node.set(PDFName.of('Contents'), doc.context.obj([s1, s2]));

  const srcBytes = new Uint8Array(await doc.save());

  // Nested inner op sits at page x = 42 + 20 + 10 = 72, y = 600 + 30 + 10 = 640
  const report = await applyPdfTextAndOverlayEditsWithReport(srcBytes, {
    textEdits: [
      {
        id: 'arr-1',
        pageNumber: 1,
        rect: {x: 68 / 595, y: (842 - 774) / 842, w: 160 / 595, h: 20 / 842},
        originalText: 'ArrayPartOne',
        newText: 'ArrayEdited',
        bgColor: '#FFFFFF',
        textColor: '#000000',
        fontSize: 12,
      },
      {
        id: 'nest-2',
        pageNumber: 1,
        rect: {x: 68 / 595, y: (842 - 654) / 842, w: 160 / 595, h: 20 / 842},
        originalText: 'NestedInner',
        newText: 'NestedEdited',
        bgColor: '#FFFFFF',
        textColor: '#000000',
        fontSize: 12,
      },
    ],
  });

  assert.equal(report.surgicalCount, 2);
  const outDoc = await PDFDocument.load(report.bytes);
  const scanned = scanPageTextOpsRecursive(outDoc, 0);
  const innerUnit = scanned.streams.find((s) => s.owner.includes('FmInner'));
  assert.ok(innerUnit, 'depth-2 Form XObject must remain valid');
  assert.ok(decodeStreamHexStrings(innerUnit.content).includes('NestedEdited'));
  assert.ok(decodeStreamHexStrings(decodePageContent(outDoc, 0) || '').includes('ArrayEdited'));
});

test('v2.3 #17 (P3.2): formatStampDisplayText uses local calendar date and extractEditableTextLines keeps adjacent columns separate', () => {
  // Local date at 2026-05-15 23:45 local time must always format as 2026-05-15 (independent of UTC rollover)
  const localLateNight = new Date(2026, 4, 15, 23, 45, 0);
  const stamp = formatStampDisplayText('ONAYLANDI', true, localLateNight);
  assert.equal(stamp, 'ONAYLANDI · 2026-05-15');

  // Two columns separated by 1.8 * fontSize (21.6pt for 12pt font) must stay 2 distinct blocks (threshold is 1.45x)
  const lines = extractEditableTextLines(
    [
      {str: 'LeftCol', transform: [12, 0, 0, 12, 50, 700], width: 48, height: 12, fontName: 'F1'},
      {str: 'RightCol', transform: [12, 0, 0, 12, 120, 700], width: 52, height: 12, fontName: 'F1'},
    ],
    595,
    842,
    1
  );
  assert.equal(lines.length, 2, 'closely spaced adjacent columns must not merge into a single line');
});

test('v2.3 #18 (P2.4): DejaVu Sans @font-face is registered in fonts.css and preview avoids break-words & artificial 7/8px clamps', () => {
  const fontsCss = readNormalized('src/fonts.css');
  assert.match(fontsCss, /font-family:\s*['"]DejaVu Sans['"]/, 'src/fonts.css must register DejaVu Sans @font-face');
  assert.ok(fontsCss.includes('/fonts/DejaVuSans.ttf'), 'DejaVu Sans @font-face must point to bundled /fonts/DejaVuSans.ttf');

  const modalSrc = readNormalized('src/components/PdfDirectEditModal.tsx');
  assert.equal(modalSrc.includes('whitespace-pre-wrap break-words'), false, 'committed PDF preview must not use break-words');
  assert.equal(modalSrc.includes('Math.max(7, ed.fontSize * scaleRatio)'), false, 'preview must not artificially clamp small font sizes at 7px');
  assert.ok(modalSrc.includes('overflow-visible break-normal'), 'in-place textarea must auto-grow without clipping or mid-word breaks');
});

/* ---------------- beta.24 P3, Loupe/UI & Android Installer Stability Tests ---------------- */

test('v2.4 #19 (P3.3): probePageBlockStyle uses majority vote across mixed-style runs (short regular prefix + long bold body -> bold)', async () => {
  const doc = await PDFDocument.create();
  const timesReg = await doc.embedFont(StandardFonts.TimesRoman);
  const timesBold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const page = doc.addPage([595, 842]);
  // Short regular prefix ("No:") followed by much longer bold body ("Important Official Heading")
  page.drawText('No:', {x: 72, y: 740, size: 14, font: timesReg, color: rgb(0.2, 0.2, 0.2)});
  page.drawText('Important Official Heading', {x: 98, y: 740, size: 14, font: timesBold, color: rgb(0.1, 0.2, 0.4)});
  const srcBytes = new Uint8Array(await doc.save());

  const rect = {x: 68 / 595, y: (842 - 756) / 842, w: 280 / 595, h: 24 / 842};
  const probed = await probePdfBlockTrueStyle(srcBytes, 1, rect);
  assert.ok(probed, 'probePdfBlockTrueStyle must inspect mixed-style line');
  assert.equal(probed.fontFamily, 'serif');
  assert.equal(probed.bold, true, 'majority bold run must win over short regular prefix');
  assert.equal(probed.textColor.toLowerCase(), '#1a3366', 'majority run fill color must win');
});

test('v2.4 #20 (P3.1/P3.2): subset simple font without /Widths, /ToUnicode, or /CharSet is rejected safely instead of risking .notdef', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);

  // Embedded subset font with /FirstChar../LastChar ONLY (no /Widths, no /ToUnicode, no /CharSet)
  const unverifiableSubset = doc.context.obj({
    Type: PDFName.of('Font'),
    Subtype: PDFName.of('TrueType'),
    BaseFont: PDFName.of('XYZABC+SparseSubset'),
    Encoding: PDFName.of('WinAnsiEncoding'),
    FirstChar: 32,
    LastChar: 122,
  });
  const fRef1 = doc.context.register(unverifiableSubset);
  const fKey1 = page.node.newFontDictionary('FSparse', fRef1);

  // Embedded subset font with explicit /MissingWidth=500 where byte 68 ('D') has width===MissingWidth and no /ToUnicode
  const missingDesc = doc.context.obj({
    Type: PDFName.of('FontDescriptor'),
    FontName: PDFName.of('XYZABC+MissingWidthSubset'),
    MissingWidth: 500,
  });
  const missingDescRef = doc.context.register(missingDesc);
  const missingWidthSubset = doc.context.obj({
    Type: PDFName.of('Font'),
    Subtype: PDFName.of('TrueType'),
    BaseFont: PDFName.of('XYZABC+MissingWidthSubset'),
    Encoding: PDFName.of('WinAnsiEncoding'),
    FontDescriptor: missingDescRef,
    FirstChar: 65,
    LastChar: 68,
    Widths: [650, 620, 680, 500],
  });
  const fRef2 = doc.context.register(missingWidthSubset);
  const fKey2 = page.node.newFontDictionary('FMiss', fRef2);
  const res = page.node.Resources();

  const info1 = inspectPdfFontResource(doc, res, fKey1.toString());
  assert.ok(info1);
  assert.equal(info1.encode('Hello'), null, 'unverifiable subset without /Widths, /ToUnicode, or /CharSet must return null');

  const info2 = inspectPdfFontResource(doc, res, fKey2.toString());
  assert.ok(info2);
  assert.equal(info2.encode('ABC'), '(ABC)', 'covered glyphs with distinct widths must encode');
  assert.equal(info2.encode('ABD'), null, 'glyph matching MissingWidth without /ToUnicode must return null');
});

test('v2.4 #21 (P3.4/P3.6 + Ek): PdfDirectEditModal uses static pdfTextEdit imports, combines reflow+partial notices, removes permanent/hover red rings, and uses imperative 2.2x loupe', () => {
  const modalSrc = readNormalized('src/components/PdfDirectEditModal.tsx');
  assert.equal(
    modalSrc.includes("import('../engine/pdfTextEdit')"),
    false,
    'PdfDirectEditModal must not contain ineffective dynamic imports of pdfTextEdit'
  );
  assert.ok(
    modalSrc.includes('saveNotices.join('),
    'PdfDirectEditModal must combine reflowSkipped and partialWarning notices instead of dropping one via else-if'
  );
  assert.equal(
    modalSrc.includes("? 'cursor-pointer ring-2 ring-rose-500'"),
    false,
    'eraser mode must not force permanent ring-2 ring-rose-500 on committed items'
  );
  assert.equal(
    modalSrc.includes(": 'cursor-pointer ring-1 ring-[var(--accent)]'"),
    false,
    'committed text previews must not force permanent accent rings'
  );
  assert.ok(
    modalSrc.includes('data-testid="pdf-loupe-bubble"') && modalSrc.includes('LOUPE_ZOOM = 2.2'),
    'PdfDirectEditModal must render 2.2x live raster loupe bubble'
  );
  assert.equal(
    modalSrc.includes('setLoupe') || modalSrc.includes('const [loupe'),
    false,
    'loupe must be imperative without useState/setLoupe re-renders'
  );
  assert.ok(
    modalSrc.includes('requestAnimationFrame') && modalSrc.includes('loupePosRef'),
    'imperative loupe must coalesce canvas paints via requestAnimationFrame and loupePosRef'
  );
  assert.equal(
    modalSrc.includes('hover:ring-'),
    false,
    'PdfDirectEditModal must not use sticky touch hover:ring- classes'
  );
  assert.ok(
    modalSrc.includes('[@media(hover:hover)_and_(pointer:fine)]'),
    'block hover highlights must be gated to fine-pointer desktop devices only'
  );
  assert.equal(
    fs.existsSync(path.join(process.cwd(), 'src/assets/images/rubik_exp_flags_comparison_1798101852611.jpg')),
    false,
    'unreferenced Rubik comparison JPGs must be removed from src/assets/images'
  );
});

test('v2.4 #22 (Android Installer Stability): APK installer launches on UI thread without FLAG_ACTIVITY_CLEAR_TOP, MainActivity refreshes surface/insets on resume, and SettingsScreen isolates category layers', () => {
  const pluginSrc = readNormalized('scripts/android-plugin/MorphEnginesPlugin.java');
  const launchIdx = pluginSrc.indexOf('private boolean launchApkInstaller(');
  assert.ok(launchIdx > 0, 'launchApkInstaller must exist in MorphEnginesPlugin.java');
  const launchBlock = pluginSrc.slice(launchIdx, launchIdx + 3600);
  assert.ok(launchBlock.includes('activity.runOnUiThread('), 'launchApkInstaller must startActivity on the Android UI thread');
  assert.equal(
    launchBlock.includes('FLAG_ACTIVITY_CLEAR_TOP'),
    false,
    'launchApkInstaller must not attach FLAG_ACTIVITY_CLEAR_TOP on ACTION_VIEW installer intent'
  );

  const prepSrc = readNormalized('scripts/prepare-android.mjs');
  assert.ok(prepSrc.includes('refreshWebViewSurfaceAndInsets()'), 'MainActivity must refresh WebView surface and insets');
  assert.ok(prepSrc.includes('public void onResume()'), 'MainActivity must override onResume');
  assert.ok(prepSrc.includes('public void onWindowFocusChanged(boolean hasFocus)'), 'MainActivity must override onWindowFocusChanged');
  assert.ok(prepSrc.includes('morphNativeResume'), 'MainActivity must dispatch morphNativeResume event');

  const appSrc = readNormalized('src/App.tsx');
  assert.ok(appSrc.includes("window.addEventListener('morphNativeResume'"), 'App.tsx must listen to morphNativeResume');

  const settingsSrc = readNormalized('src/components/SettingsScreen.tsx');
  assert.ok(
    settingsSrc.includes('<div key={category} className="relative isolate">'),
    'SettingsScreen must isolate active category subtree to prevent stale GPU swatch bleed across tabs'
  );
});

/* ---------------- beta.25 Imperative Loupe, Touch Hover, Opaque Preview, Zero Data Loss & Probe Cache Tests ---------------- */

test('v2.5 #23 (Imperative Loupe): loupe uses refs + rAF with module-level constants and unconditional neutral-ring DOM bubble', () => {
  const modalSrc = readNormalized('src/components/PdfDirectEditModal.tsx');
  const compIdx = modalSrc.indexOf('export const PdfDirectEditModal');
  assert.ok(compIdx > 0, 'PdfDirectEditModal export must exist');
  const moduleHeader = modalSrc.slice(0, compIdx);

  assert.equal(modalSrc.includes('const [loupe'), false, 'must not declare React loupe state');
  assert.equal(modalSrc.includes('setLoupe('), false, 'must not call setLoupe');
  assert.ok(moduleHeader.includes('const LOUPE_SIZE = 112;'), 'LOUPE_SIZE must be defined at module scope');
  assert.ok(moduleHeader.includes('const LOUPE_ZOOM = 2.2;'), 'LOUPE_ZOOM must be defined at module scope');
  assert.ok(moduleHeader.includes('const LOUPE_OFFSET_Y = 56;'), 'LOUPE_OFFSET_Y must be defined at module scope');
  assert.ok(
    modalSrc.includes('const paintLoupe = () =>') &&
      modalSrc.includes('const updateLoupe = (clientX: number, clientY: number) =>') &&
      modalSrc.includes('const hideLoupe = () =>'),
    'paintLoupe, updateLoupe, and hideLoupe imperative helpers must be defined'
  );

  const bubbleIdx = modalSrc.indexOf('data-testid="pdf-loupe-bubble"');
  assert.ok(bubbleIdx > 0, 'pdf-loupe-bubble element must exist');
  const bubbleSlice = modalSrc.slice(Math.max(0, bubbleIdx - 140), bubbleIdx + 420);
  assert.ok(bubbleSlice.includes('ref={loupeBubbleRef}'), 'loupe bubble must bind ref={loupeBubbleRef}');
  assert.ok(bubbleSlice.includes("display: 'none'"), 'loupe bubble must start hidden via inline display:none');
  const classMatch = bubbleSlice.match(/className="([^"]+)"/);
  assert.ok(classMatch, 'loupe bubble must declare static className');
  const bubbleClasses = classMatch[1].split(/\s+/);
  assert.equal(bubbleClasses.includes('hidden'), false, 'loupe bubble must not conflict with standalone Tailwind hidden class');
  assert.ok(
    bubbleSlice.includes('border-2 border-white bg-white shadow-2xl ring-1 ring-black/30'),
    'loupe bubble must use neutral white ring without red/accent border'
  );
  assert.equal(
    modalSrc.includes('{loupe && !activeEdit'),
    false,
    'loupe bubble must be rendered unconditionally in DOM'
  );
});

test('v2.5 #24 (No Sticky Touch Hover & Exact PDF Mold Sizing): zero hover:ring-/ring-rose-500, pointer:fine hover only, active textarea ring retained, and no artificial box/height bloat', () => {
  const modalSrc = readNormalized('src/components/PdfDirectEditModal.tsx');
  assert.equal(modalSrc.includes('hover:ring-'), false, 'zero hover:ring- classes allowed in PdfDirectEditModal');
  assert.equal(modalSrc.includes('ring-rose-500'), false, 'zero ring-rose-500 classes allowed in PdfDirectEditModal');
  assert.ok(
    modalSrc.includes(
      '[@media(hover:hover)_and_(pointer:fine)]:hover:border-dashed [@media(hover:hover)_and_(pointer:fine)]:hover:border-sky-500/70 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-sky-400/10'
    ),
    'detected block hover outline must be restricted to fine-pointer hover-capable devices'
  );
  assert.ok(
    modalSrc.includes('ring-2 ring-[var(--accent)]'),
    'active editing textarea must preserve ring-2 ring-[var(--accent)] indicator'
  );
  assert.equal(
    modalSrc.includes('Math.max(ta.scrollHeight, 16)'),
    false,
    'in-place textarea must not inflate small PDF lines to an artificial 16px minimum height'
  );
  assert.equal(
    modalSrc.includes('Math.max(activeEdit.rect.w * 100, 12)'),
    false,
    'active veil must not widen narrow existing PDF words beyond their PDF bounding mold'
  );
  assert.ok(
    modalSrc.includes('activeEdit.isNewBox\n                ? Math.max(activeEdit.rect.w * 100, 16)\n                : activeEdit.rect.w * 100'),
    'existing PDF text edits must match exact block rect width while only new boxes enforce minimum width'
  );
  assert.ok(
    modalSrc.includes("WebkitTextSizeAdjust: 'none'") && modalSrc.includes("textSizeAdjust: 'none'"),
    'in-place editor and committed preview must disable mobile WebView font boosting'
  );
});

test('v2.5 #25 (Opaque Preview & Active Veil): committed preview covers canvas text opaquely and active veil has no 0.78 translucency', () => {
  const modalSrc = readNormalized('src/components/PdfDirectEditModal.tsx');
  assert.equal(
    modalSrc.includes("backgroundColor: ed.whiteoutOnly ? ed.bgColor : 'transparent'"),
    false,
    'committed preview background must not be gated behind ed.whiteoutOnly'
  );
  assert.ok(
    modalSrc.includes("backgroundColor: ed.bgColor && ed.bgColor !== 'transparent' ? ed.bgColor : 'transparent'"),
    'committed preview must paint sampled opaque background whenever bgColor is present'
  );
  assert.equal(
    modalSrc.includes('opacity: 0.78'),
    false,
    'active edit veil must be fully opaque without 0.78 bleed-through'
  );
});

test('v2.5 #26 (Explicit Draft & Save Flow): no silent auto-commit on switch/mode/page, committed-only save, and shouldKeepPdfTextEdit runtime verification', () => {
  const modalSrc = readNormalized('src/components/PdfDirectEditModal.tsx');
  assert.ok(modalSrc.includes('hasUnsavedDraftChanges('), 'hasUnsavedDraftChanges guard must be defined');
  assert.ok(
    modalSrc.includes('{textEdits, shapes, stamps, blankPages}'),
    'handleSave must strictly pass committed textEdits (never uncommitted drafts)'
  );
  assert.ok(modalSrc.includes('shouldKeepEdit('), 'shouldKeepEdit helper must be defined and used');
  assert.ok(modalSrc.includes('const commitEditNow ='), 'commitEditNow helper must be defined');

  const openIdx = modalSrc.indexOf('const openBlockEditor =');
  assert.ok(openIdx > 0, 'openBlockEditor must exist');
  const openSlice = modalSrc.slice(openIdx, openIdx + 460);
  assert.ok(
    openSlice.includes('hasUnsavedDraftChanges(activeEdit)'),
    'openBlockEditor must guard unsaved draft instead of silently auto-committing'
  );

  assert.ok(modalSrc.includes('const selectToolMode ='), 'selectToolMode helper must be defined');
  assert.ok(modalSrc.includes('const changePage ='), 'changePage helper must be defined');
  assert.equal(
    modalSrc.includes('onClick={() => setToolMode(item.id)}'),
    false,
    'toolbar mode buttons must route through selectToolMode instead of raw setToolMode'
  );
  assert.equal(
    modalSrc.includes('onClick={() => setPageNumber('),
    false,
    'page navigation buttons must route through changePage instead of raw setPageNumber'
  );

  // Pure runtime checks for shouldKeepPdfTextEdit
  const baseRect = {x: 0.1, y: 0.1, w: 0.2, h: 0.03};
  assert.equal(
    shouldKeepPdfTextEdit({
      id: 'new-empty',
      pageNumber: 1,
      rect: baseRect,
      originalText: '',
      newText: '   ',
      bgColor: '#ffffff',
      textColor: '#000000',
      fontSize: 12,
      isNewBox: true,
    }),
    false,
    'whitespace-only new box must not be kept'
  );
  assert.equal(
    shouldKeepPdfTextEdit({
      id: 'new-filled',
      pageNumber: 1,
      rect: baseRect,
      originalText: '',
      newText: 'Added Note',
      bgColor: '#ffffff',
      textColor: '#000000',
      fontSize: 12,
      isNewBox: true,
    }),
    true,
    'non-empty new box must be kept'
  );
  assert.equal(
    shouldKeepPdfTextEdit({
      id: 'existing-unchanged',
      pageNumber: 1,
      rect: baseRect,
      originalText: 'Original',
      newText: 'Original',
      bgColor: '#ffffff',
      textColor: '#000000',
      fontSize: 12,
      isNewBox: false,
      userModifiedFontSize: false,
      userModifiedColor: false,
      userModifiedStyle: false,
    }),
    false,
    'untouched existing block must not be kept'
  );
  assert.equal(
    shouldKeepPdfTextEdit({
      id: 'existing-text-changed',
      pageNumber: 1,
      rect: baseRect,
      originalText: 'Original',
      newText: 'Updated',
      bgColor: '#ffffff',
      textColor: '#000000',
      fontSize: 12,
      isNewBox: false,
    }),
    true,
    'existing block with modified text must be kept'
  );
  assert.equal(
    shouldKeepPdfTextEdit({
      id: 'existing-deleted',
      pageNumber: 1,
      rect: baseRect,
      originalText: 'Original',
      newText: '',
      bgColor: '#ffffff',
      textColor: '#000000',
      fontSize: 12,
      isNewBox: false,
    }),
    true,
    'existing block cleared to empty string (deletion) must be kept'
  );
  assert.equal(
    shouldKeepPdfTextEdit({
      id: 'existing-style-only',
      pageNumber: 1,
      rect: baseRect,
      originalText: 'Original',
      newText: 'Original',
      bgColor: '#ffffff',
      textColor: '#000000',
      fontSize: 12,
      bold: true,
      isNewBox: false,
      userModifiedStyle: true,
    }),
    true,
    'existing block with style-only change must be kept'
  );
});

test('v2.5 #27 (Single-Parse Probe Cache & Non-Blocking Open): probePdfBlockTrueStyle accepts preloadedDoc and openBlockEditor opens synchronously before async probe', async () => {
  const engineSrc = readNormalized('src/engine/pdfTextEdit.ts');
  const modalSrc = readNormalized('src/components/PdfDirectEditModal.tsx');

  assert.ok(
    engineSrc.includes('preloadedDoc?: PDFDocument') &&
      engineSrc.includes('preloadedDoc ?? (await PDFDocument.load(pdfBytes, {ignoreEncryption: true}))'),
    'probePdfBlockTrueStyle must accept optional preloadedDoc parameter'
  );
  assert.ok(
    modalSrc.includes('probeDocCacheRef') &&
      modalSrc.includes('const getProbeDoc =') &&
      modalSrc.includes('probePdfBlockTrueStyle(sourceBytes, pageNumber, block.rect, doc)'),
    'PdfDirectEditModal must cache parsed PDFDocument via getProbeDoc/probeDocCacheRef and pass doc to probePdfBlockTrueStyle'
  );
  assert.equal(
    modalSrc.includes('const openBlockEditor = async (block: PdfTextBlock)'),
    false,
    'openBlockEditor must open synchronously without awaiting PDFDocument parse'
  );
  assert.equal(
    modalSrc.includes("import('pdf-lib')"),
    false,
    'PdfDirectEditModal must not retain dynamic import(pdf-lib) alongside static PDFDocument import'
  );

  // Runtime check: probePdfBlockTrueStyle with preloadedDoc matches 3-arg probe identically
  const doc = await PDFDocument.create();
  const timesBold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const page = doc.addPage([595, 842]);
  page.drawText('Cached Probe Title', {x: 72, y: 740, size: 16, font: timesBold, color: rgb(0.2, 0.1, 0.5)});
  const srcBytes = new Uint8Array(await doc.save());
  const preloaded = await PDFDocument.load(srcBytes, {ignoreEncryption: true});

  const rect = {x: 68 / 595, y: (842 - 758) / 842, w: 220 / 595, h: 24 / 842};
  const probedCached = await probePdfBlockTrueStyle(srcBytes, 1, rect, preloaded);
  assert.ok(probedCached, 'preloadedDoc probe must succeed');
  assert.equal(probedCached.fontFamily, 'serif');
  assert.equal(probedCached.bold, true);
  assert.equal(probedCached.italic, false);
  assert.equal(probedCached.textColor.toLowerCase(), '#331a80');
});



