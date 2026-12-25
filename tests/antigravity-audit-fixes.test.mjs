import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  PDFArray,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFString,
  StandardFonts,
  degrees,
} from 'pdf-lib';
import {tsImport} from 'tsx/esm/api';

const root = process.cwd();
const readNormalized = (relPath) =>
  fs.readFileSync(path.join(root, relPath), 'utf8').replace(/\r\n/g, '\n');

const {
  parseToUnicodeReverseMap,
  inspectPdfFontResource,
  removeTextOpsInRectDetailed,
  appendInvisibleTextLayer,
  decodePageContent,
  scanPageTextOpsRecursive,
} = await tsImport('../src/engine/pdfContentEdit.ts', import.meta.url);

const {applyPdfTextAndOverlayEditsWithReport} = await tsImport(
  '../src/engine/pdfTextEdit.ts',
  import.meta.url
);

const {
  generateSelfSignedPkcs12,
  signPdfWithPkcs12,
  verifyPdfSignatures,
} = await tsImport('../src/engine/pdfDigitalSign.ts', import.meta.url);

const {compressPdfBytes} = await tsImport('../src/engine/pdfCompress.ts', import.meta.url);

const {
  applyPdfAnnotationsBatch,
  listAnnotations,
} = await tsImport('../src/engine/pdfAnnotations.ts', import.meta.url);

const {
  readPdfOutlines,
  writePdfOutlines,
} = await tsImport('../src/engine/pdfOutline.ts', import.meta.url);

const {
  burnRedactionsSafely,
  removeBlankPdfPages,
  comparePdfTextPages,
  addBatesNumbers,
  addPdfHeaderFooter,
  attachFilesToPdf,
  listPdfAttachments,
  stripPdfMetadataBytes,
} = await tsImport('../src/engine/pdfPostProcess.ts', import.meta.url);

const {
  addFormFields,
  readPdfFormFields,
  encryptPdfWithPassword,
  unlockPdfWithPassword,
} = await tsImport('../src/engine/pdfProExtras.ts', import.meta.url);

const {formatSevenZipError} = await tsImport('../src/engine/archiveExtras.ts', import.meta.url);

// Minimal valid 1x1 3-channel RGB JPEG (SOF0 with Nf=3)
const TINY_RGB_JPEG = Uint8Array.from(
  Buffer.from(
    '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
    'base64'
  )
);

// Minimal valid 1x1 1-channel Grayscale JPEG (SOF0 0xFF 0xC0 with Nf=1)
const TINY_GRAY_JPEG = Uint8Array.from([
  0xff, 0xd8, // SOI
  0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00, // SOF0 Nf=1
  0xff, 0xd9, // EOI
]);

async function makeSimplePdf(text = 'Hello Antigravity QA') {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  page.drawText(text, {x: 60, y: 760, size: 14, font});
  return new Uint8Array(await doc.save());
}

test('K-1: parseToUnicodeReverseMap strips array-form beginbfrange before scalar parsing', () => {
  const cmap = `
    1 beginbfrange
    <0001> <0004> [<0041> <0042> <0043> <0044>]
    endbfrange
  `;
  const rev = parseToUnicodeReverseMap(cmap);
  assert.equal(rev.get('A'), '0001');
  assert.equal(rev.get('B'), '0002');
  assert.equal(rev.get('C'), '0003');
  assert.equal(rev.get('D'), '0004');
  assert.equal(rev.size, 4, 'array bfrange must not be double-parsed into bogus scalar mappings');
});

test('K-2: inspectPdfFontResource uses MacRomanEncoding and StandardEncoding tables instead of WinAnsi', async () => {
  const doc = await PDFDocument.create();
  const macDict = doc.context.obj({
    Type: PDFName.of('Font'),
    Subtype: PDFName.of('Type1'),
    BaseFont: PDFName.of('Helvetica'),
    Encoding: PDFName.of('MacRomanEncoding'),
  });
  const macRef = doc.context.register(macDict);
  const stdDict = doc.context.obj({
    Type: PDFName.of('Font'),
    Subtype: PDFName.of('Type1'),
    BaseFont: PDFName.of('Helvetica'),
    Encoding: PDFName.of('StandardEncoding'),
  });
  const stdRef = doc.context.register(stdDict);

  const page = doc.addPage([595, 842]);
  page.node.set(
    PDFName.of('Resources'),
    doc.context.obj({Font: {FMac: macRef, FStd: stdRef}})
  );
  const res = page.node.lookup(PDFName.of('Resources'));

  const macInfo = inspectPdfFontResource(doc, res, 'FMac');
  assert.ok(macInfo, 'MacRoman font info must be resolved');
  // In MacRoman, 'ö' is 0x9A (<9A>), 'ç' is 0x8D (<8D>), whereas WinAnsi 'ö' is 0xF6 (<F6>)
  assert.equal(macInfo.encode('ö'), '<9A>', 'MacRoman ö must encode as <9A> (0x9A), not WinAnsi <F6>');
  assert.equal(macInfo.encode('ç'), '<8D>', 'MacRoman ç must encode as <8D> (0x8D)');

  const stdInfo = inspectPdfFontResource(doc, res, 'FStd');
  assert.ok(stdInfo, 'StandardEncoding font info must be resolved');
  // In StandardEncoding, en-dash '–' is 0xB1 (<B1>), em-dash '—' is 0xD0 (<D0>); WinAnsi-only 'ö' is absent
  assert.equal(stdInfo.encode('–'), '<B1>', 'StandardEncoding en-dash must encode as <B1> (0xB1)');
  assert.equal(stdInfo.encode('—'), '<D0>', 'StandardEncoding em-dash must encode as <D0> (0xD0)');
  assert.equal(stdInfo.encode('ö'), null, 'StandardEncoding does not include WinAnsi-only ö');
});

test('K-3: reflowDownstreamTextInStream does not collapse inline continuation runs to X=0', async () => {
  const doc = await PDFDocument.create();
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  const helvBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([595, 842]);
  page.drawText('a', {x: 60, y: 780, size: 12, font: helv});
  page.drawText('b', {x: 60, y: 760, size: 12, font: helvBold});
  const saved = await doc.save({useObjectStreams: false});
  const doc2 = await PDFDocument.load(saved);
  const p0 = doc2.getPages()[0];
  const fontKeys = p0.node
    .lookup(PDFName.of('Resources'))
    .lookup(PDFName.of('Font'))
    .keys()
    .map((k) => k.decodeText());
  const f1 = fontKeys[0];
  const f2 = fontKeys[1] || fontKeys[0];
  const customStream = [
    'BT',
    `/${f1} 12 Tf`,
    '1 0 0 1 60 760 Tm',
    '(Header line here) Tj',
    '0 -20 Td',
    '(Normal ) Tj',
    `/${f2} 12 Tf`,
    '(BoldInline) Tj',
    'ET',
  ].join('\n');
  const streamRef = doc2.context.register(doc2.context.flateStream(customStream));
  p0.node.set(PDFName.of('Contents'), streamRef);
  const bytes = new Uint8Array(await doc2.save());

  const report = await applyPdfTextAndOverlayEditsWithReport(bytes, {
    textEdits: [
      {
        id: 'k3-edit',
        pageNumber: 1,
        rect: {x: 60 / 595, y: (842 - 774) / 842, w: 120 / 595, h: 16 / 842},
        originalText: 'Header line here',
        newText: 'Header line expanded\nSecond wrapped line\nThird wrapped line',
        bgColor: 'transparent',
        textColor: '#000000',
        fontSize: 12,
        bold: false,
        italic: false,
        userModifiedStyle: false,
      },
    ],
    shapes: [],
    stamps: [],
  });

  const outDoc = await PDFDocument.load(report.bytes);
  const decoded = decodePageContent(outDoc, 0) || '';
  assert.ok(decoded.includes('Header line expanded'), 'K-3: edit must actually be applied to stream');
  assert.equal(
    /\(Normal \)\s*Tj[\s\S]{0,60}0\s+-[\d.]+\s+Td[\s\S]{0,60}\(BoldInline\)/.test(decoded),
    false,
    'inline continuation run must never receive a 0 -delta Td that resets X to 0'
  );
});

test('K-4, K-5, O-4, O-5, O-6: strict certChainOk, PDF/A-2b /OutputIntents ICC, incremental re-signing & UTF-8 Turkish CN', async () => {
  const srcBytes = await makeSimplePdf('Multi-signature QA document');
  const p12A = await generateSelfSignedPkcs12({
    commonName: 'Şirket Özel İmza ĞÜİÖÇ',
    password: 'pw-a',
  });
  const p12B = await generateSelfSignedPkcs12({
    commonName: 'İkinci Onaylayıcı',
    password: 'pw-b',
  });

  // First signature with PDF/A-2b enabled
  const sig1 = await signPdfWithPkcs12(srcBytes, p12A, 'pw-a', {
    reason: 'İlk Onay',
    location: 'İstanbul',
    embedPdfA2b: true,
  });

  // K-5: Verify /OutputIntents + ICC profile with 'acsp' signature
  const doc1 = await PDFDocument.load(sig1.signedPdfBytes, {ignoreEncryption: true});
  const outputIntents = doc1.catalog.lookup(PDFName.of('OutputIntents'));
  assert.ok(outputIntents instanceof PDFArray && outputIntents.size() >= 1, 'K-5: /OutputIntents must be present');
  const intentDict = doc1.context.lookup(outputIntents.get(0));
  assert.equal(intentDict.lookup(PDFName.of('S')).toString(), '/GTS_PDFA1');
  const iccStream = doc1.context.lookup(intentDict.lookup(PDFName.of('DestOutputProfile')));
  assert.ok(iccStream, 'K-5: /DestOutputProfile ICC stream must exist');

  // K-4 & O-5: Strict verification -> self-signed returns certChainOk: false, Turkish CN preserved
  const verify1Strict = await verifyPdfSignatures(sig1.signedPdfBytes);
  assert.equal(verify1Strict.length, 1);
  assert.equal(verify1Strict[0].digestOk, true);
  assert.equal(verify1Strict[0].signatureOk, true);
  assert.equal(verify1Strict[0].certChainOk, false, 'K-4: self-signed cert must return certChainOk: false without trustedRootPems');
  assert.equal(verify1Strict[0].signerCN, 'Şirket Özel İmza ĞÜİÖÇ', 'O-5: UTF-8 Turkish CN must survive without mojibake');

  // K-4: With explicit trustedRootPems containing signer cert PEM, certChainOk must be true
  const forgeMod = await import('node-forge');
  const forge = forgeMod.default || forgeMod;
  const p12Asn1 = forge.asn1.fromDer(forge.util.createBuffer(Buffer.from(p12A).toString('binary')));
  const p12Parsed = forge.pkcs12.pkcs12FromAsn1(p12Asn1, false, 'pw-a');
  const certBags = p12Parsed.getBags({bagType: forge.pki.oids.certBag})[forge.pki.oids.certBag] || [];
  const certPem = forge.pki.certificateToPem(certBags[0].cert);
  const verify1Trusted = await verifyPdfSignatures(sig1.signedPdfBytes, {trustedRootPems: [certPem]});
  assert.equal(verify1Trusted[0].certChainOk, true, 'K-4: cert verified against trustedRootPems must return certChainOk: true');

  // O-4: Incremental second signature must NOT invalidate the first signature
  const sig2 = await signPdfWithPkcs12(sig1.signedPdfBytes, p12B, 'pw-b', {
    reason: 'İkinci Onay',
    location: 'Ankara',
    embedPdfA2b: false,
  });
  const verifyBoth = await verifyPdfSignatures(sig2.signedPdfBytes);
  assert.equal(verifyBoth.length, 2, 'O-4: incremental re-sign must preserve both signatures');
  assert.equal(verifyBoth[0].digestOk, true, 'O-4: first signature digest must stay valid after second sign');
  assert.equal(verifyBoth[0].signatureOk, true, 'O-4: first signature RSA must stay valid after second sign');
  assert.equal(verifyBoth[1].digestOk, true, 'O-4: second signature digest must be valid');
  assert.equal(verifyBoth[1].signatureOk, true, 'O-4: second signature RSA must be valid');
  assert.equal(verifyBoth[1].signerCN, 'İkinci Onaylayıcı');
});

test('K-6 & O-7: compressPdfBytes skips CMYK/non-standard Decode JPEGs, keeps Grayscale, and guards output bloat', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([200, 200]);
  const cmykStream = doc.context.stream(new Uint8Array(6000).fill(0xff), {
    Type: PDFName.of('XObject'),
    Subtype: PDFName.of('Image'),
    Width: 100,
    Height: 100,
    BitsPerComponent: 8,
    ColorSpace: PDFName.of('DeviceCMYK'),
    Filter: PDFName.of('DCTDecode'),
  });
  const invDecodeStream = doc.context.stream(new Uint8Array(6000).fill(0xee), {
    Type: PDFName.of('XObject'),
    Subtype: PDFName.of('Image'),
    Width: 100,
    Height: 100,
    BitsPerComponent: 8,
    ColorSpace: PDFName.of('DeviceRGB'),
    Decode: [1, 0, 1, 0, 1, 0],
    Filter: PDFName.of('DCTDecode'),
  });
  const cmykRef = doc.context.register(cmykStream);
  const invRef = doc.context.register(invDecodeStream);
  page.node.set(
    PDFName.of('Resources'),
    doc.context.obj({XObject: {ImCmyk: cmykRef, ImInv: invRef}})
  );
  const protectedPdf = new Uint8Array(await doc.save());

  const resProtected = await compressPdfBytes(protectedPdf, {
    maxDim: 1600,
    quality: 0.6,
    minStreamBytes: 1024,
    encodeToJpeg: async () => TINY_RGB_JPEG,
  });
  assert.equal(resProtected.imagesProcessed, 0, 'K-6: CMYK and non-standard /Decode JPEGs must be skipped');

  // DeviceGray JPEG -> stays /DeviceGray when encoder returns 1-channel grayscale JPEG
  const grayDoc = await PDFDocument.create();
  const grayPage = grayDoc.addPage([200, 200]);
  const bigGrayPayload = new Uint8Array(8000);
  bigGrayPayload.set(TINY_GRAY_JPEG, 0);
  const grayStream = grayDoc.context.stream(bigGrayPayload, {
    Type: PDFName.of('XObject'),
    Subtype: PDFName.of('Image'),
    Width: 100,
    Height: 100,
    BitsPerComponent: 8,
    ColorSpace: PDFName.of('DeviceGray'),
    Filter: PDFName.of('DCTDecode'),
  });
  grayPage.node.set(
    PDFName.of('Resources'),
    grayDoc.context.obj({XObject: {ImGray: grayDoc.context.register(grayStream)}})
  );
  const grayPdf = new Uint8Array(await grayDoc.save());
  const resGray = await compressPdfBytes(grayPdf, {
    maxDim: 1600,
    quality: 0.6,
    minStreamBytes: 1024,
    encodeToJpeg: async () => TINY_GRAY_JPEG,
  });
  assert.equal(resGray.imagesProcessed, 1, 'K-6: DeviceGray JPEG with 1-channel output must be compressed');
  const reloadedGray = await PDFDocument.load(resGray.bytes);
  let foundGrayCs = false;
  for (const [, obj] of reloadedGray.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFRawStream && obj.dict.lookup(PDFName.of('Subtype'))?.toString() === '/Image') {
      assert.equal(
        obj.dict.lookup(PDFName.of('ColorSpace'))?.toString(),
        '/DeviceGray',
        'K-6: 1-channel JPEG must stay /DeviceGray'
      );
      foundGrayCs = true;
    }
  }
  assert.equal(foundGrayCs, true);

  // O-7: Bloat guard — when encoder produces bigger bytes than original, original PDF is returned unchanged
  const bloatDoc = await PDFDocument.create();
  const bloatPage = bloatDoc.addPage([200, 200]);
  const smallRgb = new Uint8Array(3000);
  smallRgb.set(TINY_RGB_JPEG, 0);
  const smallStream = bloatDoc.context.stream(smallRgb, {
    Type: PDFName.of('XObject'),
    Subtype: PDFName.of('Image'),
    Width: 100,
    Height: 100,
    BitsPerComponent: 8,
    ColorSpace: PDFName.of('DeviceRGB'),
    Filter: PDFName.of('DCTDecode'),
  });
  bloatPage.node.set(
    PDFName.of('Resources'),
    bloatDoc.context.obj({XObject: {ImRgb: bloatDoc.context.register(smallStream)}})
  );
  const smallPdf = new Uint8Array(await bloatDoc.save());
  const bloatedJpeg = new Uint8Array(9000);
  bloatedJpeg.set(TINY_RGB_JPEG, 0);
  const resBloat = await compressPdfBytes(smallPdf, {
    maxDim: 1600,
    quality: 0.6,
    minStreamBytes: 1024,
    encodeToJpeg: async () => bloatedJpeg,
  });
  assert.equal(resBloat.bytes.byteLength, smallPdf.byteLength, 'O-7: output must never exceed input size');
  assert.equal(resBloat.imagesProcessed, 0);
});

test('K-7, K-8 & O-9: annotations emit /AP /N streams, Turkish FreeText Unicode font, whole-annot coord detection, single-pass batch', async () => {
  const base = await makeSimplePdf('Annotation target text');
  const batched = await applyPdfAnnotationsBatch(base, [
    {
      kind: 'Highlight',
      pageNumber: 1,
      rect: {x: 0.1, y: 0.1, w: 0.4, h: 0.04},
      color: [1, 0.92, 0.2],
      author: 'QA',
    },
    {
      kind: 'Text',
      pageNumber: 1,
      point: {x: 0.6, y: 0.2},
      note: 'Sticky note',
      author: 'QA',
    },
    {
      kind: 'FreeText',
      pageNumber: 1,
      rect: {x: 0.1, y: 0.3, w: 0.4, h: 0.1},
      note: 'Türkçe not: Şğüİöç',
      author: 'QA',
    },
    {
      // K-8: slight touch overshoot (-0.02 and 1.03) must still be treated as normalized (clamped to [0,1]), NOT raw PDF points!
      kind: 'Ink',
      pageNumber: 1,
      paths: [[[-0.02, 0.5], [0.5, 0.5], [1.03, 0.52]]],
      color: [0.9, 0.1, 0.1],
      strokeWidth: 2,
    },
  ]);

  const listed = await listAnnotations(batched);
  assert.equal(listed.length, 4);

  const doc = await PDFDocument.load(batched);
  const annots = doc.getPages()[0].node.lookup(PDFName.of('Annots'));
  assert.ok(annots instanceof PDFArray && annots.size() === 4);
  for (let i = 0; i < 4; i++) {
    const dict = doc.context.lookup(annots.get(i));
    const ap = dict.lookup(PDFName.of('AP'));
    assert.ok(ap, `K-7: annotation ${i} must have /AP dictionary`);
    const apN = ap.lookup(PDFName.of('N'));
    assert.ok(apN, `K-7: annotation ${i} must have /AP /N appearance stream`);
  }

  // K-8: Ink rect should span full page width (0..595) rather than collapsing near x=0..1
  const inkDict = doc.context.lookup(annots.get(3));
  const inkRect = inkDict.lookup(PDFName.of('Rect'));
  const x0 = inkRect.get(0).asNumber();
  const x1 = inkRect.get(2).asNumber();
  assert.ok(x1 - x0 > 500, `K-8: normalized Ink with -0.02..1.03 overshoot must span page width, got ${x0}..${x1}`);

  // K-7: FreeText must register font in /AcroForm /DR /Font
  const acro = doc.catalog.lookup(PDFName.of('AcroForm'));
  assert.ok(acro && acro.lookup(PDFName.of('DR'))?.lookup(PDFName.of('Font')), 'K-7: /AcroForm /DR /Font must be populated');
});

test('K-9: burnRedactionsSafely fails closed when vector redaction is unsupported and no renderPageToPng callback is given', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const badStream = doc.context.stream(new Uint8Array([1, 2, 3, 4]), {
    Filter: PDFName.of('JBIG2Decode'),
  });
  page.node.set(PDFName.of('Contents'), doc.context.register(badStream));
  const bytes = new Uint8Array(await doc.save());

  await assert.rejects(
    () =>
      burnRedactionsSafely(bytes, {
        1: [{x: 0.1, y: 0.1, w: 0.3, h: 0.1}],
      }),
    /fail-closed|raster|redaction|desteklenmiyor/i,
    'K-9: must reject instead of drawing black box over unremoved text'
  );
});

test('K-10: removeBlankPdfPages decompresses Flate content streams and preserves non-blank text pages', async () => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const p1 = doc.addPage([595, 842]);
  p1.drawText('Keep this Flate-compressed text page!', {x: 60, y: 760, size: 14, font});
  doc.addPage([595, 842]); // Truly blank page 2
  const bytes = new Uint8Array(await doc.save({useObjectStreams: false}));

  const res = await removeBlankPdfPages(new Blob([bytes], {type: 'application/pdf'}));
  assert.equal(res.removedPages.length, 1, 'K-10: only the truly blank page should be removed');
  assert.deepEqual(res.removedPages, [2], 'K-10: Flate-compressed page 1 must NOT be mistaken for blank');
});

test('O-1: appendInvisibleTextLayer respects /CropBox origin and /Rotate 90', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  page.setCropBox(50, 60, 495, 722);
  page.setRotation(degrees(90));
  const bytes = new Uint8Array(await doc.save());

  const out = await appendInvisibleTextLayer(bytes, {
    1: [{text: 'Rotated OCR', x: 0.2, y: 0.3, w: 0.3, h: 0.04, fontSize: 12}],
  });
  const outDoc = await PDFDocument.load(out);
  const content = decodePageContent(outDoc, 0) || '';
  assert.ok(content.includes('3 Tr'), 'invisible rendering mode 3 Tr must be present');
  assert.ok(/0\s+1\s+-1\s+0\s+[\d.]+\s+[\d.]+\s+Tm/.test(content), 'O-1: 90-degree rotated Tm matrix must be emitted');
});

test('O-2: editing one instance of a shared Form XObject copy-on-write clones it so the second instance stays intact', async () => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  page.drawText(' ', {x: 10, y: 10, size: 10, font});
  const saved = await doc.save({useObjectStreams: false});
  const doc2 = await PDFDocument.load(saved);
  const p0 = doc2.getPages()[0];
  const resDict = p0.node.lookup(PDFName.of('Resources'));
  const fontDict = resDict.lookup(PDFName.of('Font'));
  const fontKey = fontDict.keys()[0].decodeText();

  const formStream = doc2.context.flateStream(
    `BT /${fontKey} 12 Tf 1 0 0 1 0 0 Tm (SharedLabel) Tj ET`,
    {
      Type: PDFName.of('XObject'),
      Subtype: PDFName.of('Form'),
      BBox: [0, -4, 120, 16],
      Resources: doc2.context.obj({Font: fontDict}),
    }
  );
  const formRef = doc2.context.register(formStream);
  resDict.set(PDFName.of('XObject'), doc2.context.obj({Fm1: formRef}));

  const pageStream = doc2.context.flateStream(
    'q 1 0 0 1 80 700 cm /Fm1 Do Q\nq 1 0 0 1 80 500 cm /Fm1 Do Q\n'
  );
  p0.node.set(PDFName.of('Contents'), doc2.context.register(pageStream));
  const bytes = new Uint8Array(await doc2.save());

  // Edit ONLY the first instance (y=700)
  const report = await applyPdfTextAndOverlayEditsWithReport(bytes, {
    textEdits: [
      {
        id: 'o2-edit',
        pageNumber: 1,
        rect: {x: 78 / 595, y: (842 - 716) / 842, w: 90 / 595, h: 18 / 842},
        originalText: 'SharedLabel',
        newText: 'EditedFirst',
        bgColor: 'transparent',
        textColor: '#000000',
        fontSize: 12,
        bold: false,
        italic: false,
        userModifiedStyle: false,
      },
    ],
    shapes: [],
    stamps: [],
  });

  const outDoc = await PDFDocument.load(report.bytes);
  const scan = scanPageTextOpsRecursive(outDoc, 0);
  const formStreams = scan.streams.filter((s) => s.isFormXObject);
  const allContent = scan.streams.map((s) => s.content).join('\n');
  assert.ok(
    formStreams.length === 2 && formStreams[0].streamRef?.toString() !== formStreams[1].streamRef?.toString(),
    'O-2: editing one invocation of shared Form XObject must copy-on-write clone it into a distinct indirect stream'
  );
  assert.ok(
    allContent.includes('SharedLabel'),
    'O-2: second untouched instance of shared Form XObject must keep original text SharedLabel'
  );
  assert.ok(
    allContent.includes('EditedFirst'),
    'O-2: edited first instance must contain EditedFirst'
  );
});

test('O-3: literal line continuations and NBSP preservation during partial word removal', () => {
  const src = 'BT /F1 12 Tf 1 0 0 1 60 760 Tm (Alpha Beta\\\nGamma\u00A0Delta Epsilon) Tj ET';
  const res = removeTextOpsInRectDetailed(src, {x0: 55, y0: 750, x1: 105, y1: 778});
  assert.equal(res.removed.length >= 1, true, 'O-3: target word must be matched and split');
  assert.equal(res.content.includes('\\\n'), false, 'O-3: backslash line continuation must be stripped when rewriting literal');
  assert.ok(res.content.includes('BetaGamma\u00A0Delta'), 'O-3: line continuation must join BetaGamma and NBSP must keep Gamma\\u00A0Delta unsplit');
  assert.ok(res.content.includes('Epsilon'), 'O-3: untouched trailing word must remain');
});

test('O-10, O-11 & D-1: outlines write /Dest only, resolve named /Dests & /Names /Dests, and clear /PageMode /UseOutlines', async () => {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]);
  doc.addPage([595, 842]);
  const baseBytes = new Uint8Array(await doc.save());

  // O-10: writePdfOutlines emits /Dest without /A
  const withOutlines = await writePdfOutlines(baseBytes, [
    {id: 'b1', title: 'Bölüm 1', page: 1, children: []},
    {id: 'b2', title: 'Bölüm 2', page: 2, children: []},
  ]);
  const dOut = await PDFDocument.load(withOutlines);
  const outlinesDict = dOut.catalog.lookup(PDFName.of('Outlines'));
  const firstItem = dOut.context.lookup(outlinesDict.lookup(PDFName.of('First')));
  assert.ok(firstItem.lookup(PDFName.of('Dest')), 'O-10: outline item must have /Dest');
  assert.equal(firstItem.lookup(PDFName.of('A')), undefined, 'O-10: outline item must NOT have conflicting /A alongside /Dest');
  assert.equal(dOut.catalog.lookup(PDFName.of('PageMode'))?.toString(), '/UseOutlines');

  // D-1: clearing outlines removes /PageMode /UseOutlines
  const cleared = await writePdfOutlines(withOutlines, []);
  const dCleared = await PDFDocument.load(cleared);
  assert.equal(dCleared.catalog.lookup(PDFName.of('PageMode')), undefined, 'D-1: /PageMode /UseOutlines must be removed when clearing outlines');

  // O-11: Named destination in /Names /Dests name tree pointing to page 2
  const namedDoc = await PDFDocument.create();
  namedDoc.addPage([595, 842]);
  const namedP2 = namedDoc.addPage([595, 842]);
  const destArray = namedDoc.context.obj([namedP2.ref, PDFName.of('Fit')]);
  const destsTree = namedDoc.context.obj({
    Names: [PDFString.of('chapter-two'), destArray],
  });
  namedDoc.catalog.set(PDFName.of('Names'), namedDoc.context.obj({Dests: destsTree}));
  const itemRef = namedDoc.context.nextRef();
  const rootRef = namedDoc.context.nextRef();
  namedDoc.context.assign(
    itemRef,
    namedDoc.context.obj({
      Title: PDFString.of('Chapter Two'),
      Parent: rootRef,
      Dest: PDFString.of('chapter-two'),
    })
  );
  namedDoc.context.assign(
    rootRef,
    namedDoc.context.obj({
      Type: PDFName.of('Outlines'),
      First: itemRef,
      Last: itemRef,
      Count: PDFNumber.of(1),
    })
  );
  namedDoc.catalog.set(PDFName.of('Outlines'), rootRef);
  const namedBytes = new Uint8Array(await namedDoc.save());
  const readNamed = await readPdfOutlines(namedBytes);
  assert.equal(readNamed.length, 1);
  assert.equal(readNamed[0].page, 2, 'O-11: named destination in /Names /Dests must resolve to page 2');
});

test('O-12: comparePdfTextPages detects reordered lines and duplicate-count changes', () => {
  const reordered = comparePdfTextPages(['Alpha\nBeta'], ['Beta\nAlpha']);
  assert.equal(reordered.diffs[0].equal, false, 'O-12: reordered lines must not report equal: true');

  const dupChanged = comparePdfTextPages(['Alpha\nAlpha\nBeta'], ['Alpha\nBeta\nBeta']);
  assert.equal(dupChanged.diffs[0].equal, false, 'O-12: duplicate count change must not report equal: true');
  assert.ok(dupChanged.diffs[0].addedLines.includes('Beta'));
  assert.ok(dupChanged.diffs[0].removedLines.includes('Alpha'));

  const identical = comparePdfTextPages(['Alpha\nBeta'], ['Alpha\nBeta']);
  assert.equal(identical.diffs[0].equal, true);
});

test('O-13: addBatesNumbers and addPdfHeaderFooter respect /CropBox origin and /Rotate 90', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  page.setCropBox(40, 50, 500, 740);
  page.setRotation(degrees(90));
  const bytes = new Uint8Array(await doc.save());

  const rot90MatrixRe = /(?:0(?:\.0+\d+)?|\d+\.\d+e-1[67])\s+1(?:\.0+)?\s+-1(?:\.0+)?\s+(?:0(?:\.0+\d+)?|\d+\.\d+e-1[67])/;

  const batesOut = await addBatesNumbers(bytes, {prefix: 'DOC-', start: 1, digits: 4});
  const batesDoc = await PDFDocument.load(batesOut);
  const batesContent = decodePageContent(batesDoc, 0) || '';
  assert.ok(rot90MatrixRe.test(batesContent), `O-13: Bates drawText must rotate with page /Rotate 90, got: ${batesContent.slice(0, 300)}`);

  const hfOut = await addPdfHeaderFooter(bytes, {header: 'CONFIDENTIAL', footer: 'Page {page}'});
  const hfDoc = await PDFDocument.load(hfOut);
  const hfContent = decodePageContent(hfDoc, 0) || '';
  assert.ok(rot90MatrixRe.test(hfContent), `O-13: Header/Footer drawText must rotate with page /Rotate 90, got: ${hfContent.slice(0, 300)}`);
});

test('O-14: addFormFields preserves Turkish Unicode default values and dropdown options', async () => {
  const base = await makeSimplePdf('Form test');
  const out = await addFormFields(base, 1, [
    {
      name: 'sirket_adi',
      kind: 'text',
      x: 0.1,
      y: 0.2,
      width: 0.4,
      height: 0.06,
      normalized: true,
      defaultValue: 'Şirket Ödeme ĞÜİÖÇ',
    },
    {
      name: 'sehir',
      kind: 'dropdown',
      x: 0.1,
      y: 0.3,
      width: 0.4,
      height: 0.06,
      normalized: true,
      options: ['İstanbul', 'İzmir', 'Şanlıurfa'],
      defaultValue: 'İstanbul',
    },
  ]);

  const fields = await readPdfFormFields(new Blob([out], {type: 'application/pdf'}));
  const textField = fields.find((f) => f.name === 'sirket_adi');
  const dropField = fields.find((f) => f.name === 'sehir');
  assert.equal(textField?.value, 'Şirket Ödeme ĞÜİÖÇ', 'O-14: Turkish text defaultValue must not be degraded to ASCII');
  assert.deepEqual(dropField?.options, ['İstanbul', 'İzmir', 'Şanlıurfa'], 'O-14: Turkish dropdown options must be preserved');
  assert.equal(dropField?.value, 'İstanbul');
});

test('O-15 & O-16: unlockPdfWithPassword and stripPdfMetadataBytes preserve /Outlines, /AcroForm and /EmbeddedFiles', async () => {
  let bytes = await makeSimplePdf('Rich PDF structure');
  bytes = await writePdfOutlines(bytes, [{id: 'o1', title: 'Bölüm 1', page: 1, children: []}]);
  bytes = await addFormFields(bytes, 1, [
    {name: 'notes_field', kind: 'text', x: 0.1, y: 0.2, width: 0.3, height: 0.05, normalized: true, defaultValue: 'Saved'},
  ]);
  bytes = await attachFilesToPdf(bytes, [
    {name: 'evidence.txt', bytes: new TextEncoder().encode('attachment-data'), mimeType: 'text/plain'},
  ]);

  // O-15: Encrypt -> Unlock in-place
  const encryptedBlob = await encryptPdfWithPassword(new Blob([bytes], {type: 'application/pdf'}), {
    userPassword: 'secret-123',
  });
  const unlockedBlob = await unlockPdfWithPassword(encryptedBlob, 'secret-123');
  const unlocked = new Uint8Array(await unlockedBlob.arrayBuffer());
  const unlockedDoc = await PDFDocument.load(unlocked);
  assert.equal(unlockedDoc.isEncrypted, false);
  const unlockedOutlines = await readPdfOutlines(unlocked);
  assert.equal(unlockedOutlines.length, 1, 'O-15: /Outlines must survive unlock');
  const unlockedFields = await readPdfFormFields(unlockedBlob);
  assert.ok(unlockedFields.some((f) => f.name === 'notes_field'), 'O-15: /AcroForm fields must survive unlock');
  const unlockedAttachments = await listPdfAttachments(unlocked);
  assert.ok(unlockedAttachments.some((a) => a.name === 'evidence.txt'), 'O-15: /EmbeddedFiles must survive unlock');

  // O-16: Strip metadata in-place (shared helper used by optimizeOrStripPdfBlob)
  const strippedBytes = await stripPdfMetadataBytes(unlocked);
  const strippedDoc = await PDFDocument.load(strippedBytes);
  assert.equal(strippedDoc.getTitle() || '', '');
  assert.equal(strippedDoc.catalog.lookup(PDFName.of('Metadata')), undefined, 'O-16: /Metadata stream must be removed');
  const strippedOutlines = await readPdfOutlines(strippedBytes);
  assert.equal(strippedOutlines.length, 1, 'O-16: /Outlines must survive strip');
  const strippedFields = await readPdfFormFields(new Blob([strippedBytes], {type: 'application/pdf'}));
  assert.ok(strippedFields.some((f) => f.name === 'notes_field'), 'O-16: /AcroForm must survive strip');
  const strippedAttachments = await listPdfAttachments(strippedBytes);
  assert.ok(strippedAttachments.some((a) => a.name === 'evidence.txt'), 'O-16: /EmbeddedFiles must survive strip');
});

test('D-6: formatSevenZipError does not misclassify unencrypted corrupt 7z data error as password-protected', () => {
  const corruptErr = formatSevenZipError(null, ['ERROR: Data Error : payload.bin'], 'Failed', false);
  assert.equal(/password/i.test(corruptErr.message), false, 'D-6: unencrypted Data Error must not be reported as password-protected');
  assert.match(corruptErr.message, /Data Error/i);

  const wrongPwWithDataErr = formatSevenZipError(null, ['ERROR: Data Error : payload.bin'], 'Failed', true);
  assert.match(wrongPwWithDataErr.message, /password/i, 'D-6: Data Error with supplied password should report password issue');

  const explicitEncrypted = formatSevenZipError(null, ['Can not open encrypted archive. Wrong password?'], 'Failed', false);
  assert.match(explicitEncrypted.message, /password/i);
});

test('O-8, O-16, D-2, D-3, D-4, D-5, D-7: resource cleanup & lifecycle safety invariants', () => {
  // O-8: pdfCompress.ts releases temporary canvases in finally blocks
  const compressSrc = readNormalized('src/engine/pdfCompress.ts');
  assert.ok(compressSrc.includes('releaseCanvas'), 'O-8: pdfCompress must release temporary canvas buffers');

  // O-16: pdfOps.ts delegates strip mode to stripPdfMetadataBytes and releases temporary canvases in finally blocks
  const pdfOpsSrc = readNormalized('src/engine/pdfOps.ts');
  assert.ok(pdfOpsSrc.includes('stripPdfMetadataBytes'), 'O-16: optimizeOrStripPdfBlob must delegate strip to stripPdfMetadataBytes');
  assert.ok(pdfOpsSrc.includes('canvas.width = 0') && pdfOpsSrc.includes('canvas.height = 0'), 'O-16: pdfOps must release temporary canvas buffers');

  // D-2: pdfProExtras.ts avoids saved.buffer as ArrayBuffer subarray hazard
  const extrasSrc = readNormalized('src/engine/pdfProExtras.ts');
  assert.equal(extrasSrc.includes('saved.buffer as ArrayBuffer'), false, 'D-2: must use new Uint8Array(saved) instead of saved.buffer');

  // D-3 & D-4: server.ts cancels reader on empty first chunk & guards res.end() with res.headersSent on abort
  const serverSrc = readNormalized('server.ts');
  assert.ok(
    /if\s*\(firstRead\.done\s*\|\|\s*!firstRead\.value\s*\|\|\s*firstRead\.value\.byteLength\s*===\s*0\)\s*\{\s*await\s+reader\.cancel\(\)/.test(serverSrc),
    'D-3: server.ts must cancel upstream reader on empty first chunk'
  );
  assert.ok(
    /if\s*\(streamAbort\.signal\.aborted\)\s*\{\s*if\s*\(res\.headersSent\s*&&\s*!res\.writableEnded\)/.test(serverSrc),
    'D-4: server.ts must check res.headersSent before calling res.end() on HLS abort'
  );

  // D-5: MorphEnginesPlugin.java cancels timed-out UI-thread launchTask
  const javaSrc = readNormalized('scripts/android-plugin/MorphEnginesPlugin.java');
  assert.ok(
    javaSrc.includes('final java.util.concurrent.atomic.AtomicBoolean cancelled') &&
      javaSrc.includes('if (cancelled.get()) return;') &&
      javaSrc.includes('boolean completed = latch.await(3000L'),
    'D-5: MorphEnginesPlugin.java must cancel delayed launchTask when latch.await times out'
  );

  // D-7: App.tsx cancels nested rAF and resets documentElement.style.opacity on cleanup
  const appSrc = readNormalized('src/App.tsx');
  assert.ok(
    appSrc.includes('let nestedRafId: number | null = null;') &&
      appSrc.includes('if (nestedRafId !== null) window.cancelAnimationFrame(nestedRafId);') &&
      appSrc.includes("document.documentElement.style.opacity = '';"),
    'D-7: App.tsx must track/cancel nestedRafId and reset root opacity on cleanup'
  );
});
