import assert from 'node:assert/strict';
import test from 'node:test';
import {PDFDocument, PDFName, PDFNumber, StandardFonts} from 'pdf-lib';
import {tsImport} from 'tsx/esm/api';

const {
  addFreeTextAnnotation,
  addInkAnnotation,
  addMarkupAnnotation,
  addStickyNote,
  listAnnotations,
  removeAnnotation,
} = await tsImport('../src/engine/pdfAnnotations.ts', import.meta.url);
const {
  generateSelfSignedPkcs12,
  signPdfWithPkcs12,
  verifyPdfSignatures,
} = await tsImport('../src/engine/pdfDigitalSign.ts', import.meta.url);
const {
  appendInvisibleTextLayer,
  decodePageContent,
} = await tsImport('../src/engine/pdfContentEdit.ts', import.meta.url);
const {
  readPdfOutlines,
  writePdfOutlines,
} = await tsImport('../src/engine/pdfOutline.ts', import.meta.url);
const {
  addFormFields,
  readPdfFormFields,
} = await tsImport('../src/engine/pdfProExtras.ts', import.meta.url);
const {compressPdfBytes} = await tsImport('../src/engine/pdfCompress.ts', import.meta.url);

// Minimal valid 1x1 JPEG bytes for mock compression encoder in Node
const TINY_VALID_JPEG = Uint8Array.from(
  Buffer.from(
    '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
    'base64'
  )
);

// Minimal 1x1 transparent PNG (produces SMask in pdf-lib)
const TINY_ALPHA_PNG = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64'
  )
);

async function makeBasicPdf(pages = 2) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pages; i++) {
    const p = doc.addPage([595, 842]);
    p.drawText(`Document Page ${i + 1}`, {x: 60, y: 760, size: 14, font});
  }
  return new Uint8Array(await doc.save());
}

test('P3: native /Annots markup, sticky note, freetext, ink, list and remove round-trip', async () => {
  let bytes = await makeBasicPdf(1);
  bytes = await addMarkupAnnotation(bytes, {
    page: 1,
    kind: 'Highlight',
    quad: [60, 750, 220, 775],
    color: [1, 0.9, 0.2],
    author: 'Tester',
    note: 'Important clause',
  });
  bytes = await addMarkupAnnotation(bytes, {
    page: 1,
    kind: 'Underline',
    quad: [60, 720, 200, 738],
    color: [0.1, 0.6, 0.9],
    author: 'Tester',
  });
  bytes = await addMarkupAnnotation(bytes, {
    page: 1,
    kind: 'StrikeOut',
    quad: [60, 690, 200, 708],
    color: [0.9, 0.2, 0.2],
    author: 'Tester',
  });
  bytes = await addStickyNote(bytes, {
    page: 1,
    point: [300, 740],
    text: 'Check figures',
    author: 'Reviewer',
  });
  bytes = await addFreeTextAnnotation(bytes, {
    page: 1,
    rect: [60, 620, 260, 660],
    text: 'Approved note',
    author: 'Reviewer',
  });
  bytes = await addInkAnnotation(bytes, {
    page: 1,
    paths: [
      [
        [100, 500],
        [140, 520],
        [180, 510],
      ],
    ],
    color: [0.8, 0.1, 0.1],
    author: 'Reviewer',
    strokeWidth: 2,
  });

  const listed = await listAnnotations(bytes);
  assert.equal(listed.length, 6);
  const subtypes = listed.map((a) => a.subtype);
  assert.deepEqual(subtypes, ['Highlight', 'Underline', 'StrikeOut', 'Text', 'FreeText', 'Ink']);
  assert.equal(listed[0].author, 'Tester');
  assert.equal(listed[3].contents, 'Check figures');

  const afterRemove = await removeAnnotation(bytes, 1, 0);
  const listedAfter = await listAnnotations(afterRemove);
  assert.equal(listedAfter.length, 5);
  assert.equal(listedAfter[0].subtype, 'Underline');
});

test('P4: verifyPdfSignatures validates valid PKCS#7 signature and detects 1-byte tampering', async () => {
  const srcBytes = await makeBasicPdf(1);
  const p12 = await generateSelfSignedPkcs12({
    commonName: 'Morph QA Signer',
    password: 'test-password',
  });
  const signed = await signPdfWithPkcs12(srcBytes, p12, 'test-password', {
    reason: 'QA Verification',
    location: 'Istanbul',
    embedPdfA2b: false,
  });

  const validRes = await verifyPdfSignatures(signed.signedPdfBytes);
  assert.equal(validRes.length, 1);
  assert.equal(validRes[0].digestOk, true, 'untampered PDF digest must match');
  assert.equal(validRes[0].signatureOk, true, 'RSA signature must verify');
  assert.equal(validRes[0].signerCN, 'Morph QA Signer');
  assert.equal(validRes[0].expired, false);
  assert.equal(validRes[0].reason, 'QA Verification');

  // Flip 1 byte inside the first signed ByteRange segment (after PDF header, safely inside body)
  const tampered = new Uint8Array(signed.signedPdfBytes);
  const tamperIdx = Math.min(signed.byteRange[1] - 5, 40);
  tampered[tamperIdx] = tampered[tamperIdx] ^ 0x01;

  const tamperedRes = await verifyPdfSignatures(tampered);
  assert.equal(tamperedRes.length, 1);
  assert.equal(tamperedRes[0].digestOk, false, '1-byte tamper must break digest verification');
});

test('P5: appendInvisibleTextLayer embeds 3 Tr invisible searchable OCR text layer with Turkish chars', async () => {
  const srcBytes = await makeBasicPdf(1);
  const outBytes = await appendInvisibleTextLayer(srcBytes, {
    1: [
      {text: 'Fatura Özeti Şirket', x: 0.1, y: 0.2, w: 0.35, h: 0.03, fontSize: 12},
      {text: 'Toplam 1.250 TL', x: 0.1, y: 0.25, w: 0.25, h: 0.03, fontSize: 12},
    ],
  });

  const doc = await PDFDocument.load(outBytes);
  assert.equal(doc.getPageCount(), 1);
  const content = decodePageContent(doc, 0) || '';
  assert.equal(content.includes('3 Tr'), true, 'must emit 3 Tr invisible text render mode');
  assert.equal(content.includes('Tj'), true, 'must emit Tj text drawing ops');
});

test('P6: writePdfOutlines and readPdfOutlines round-trip 2-level hierarchy and set UseOutlines', async () => {
  const srcBytes = await makeBasicPdf(3);
  const tree = [
    {
      id: 'c1',
      title: 'Bölüm 1: Giriş',
      page: 1,
      children: [
        {id: 'c1-1', title: '1.1 Özet', page: 1, children: []},
        {id: 'c1-2', title: '1.2 Kapsam', page: 2, children: []},
      ],
    },
    {
      id: 'c2',
      title: 'Bölüm 2: Sonuç',
      page: 3,
      children: [],
    },
  ];

  const withOutlines = await writePdfOutlines(srcBytes, tree);
  const loadedDoc = await PDFDocument.load(withOutlines);
  const pageMode = loadedDoc.catalog.lookup(PDFName.of('PageMode'));
  assert.equal(pageMode, PDFName.of('UseOutlines'));

  const readBack = await readPdfOutlines(withOutlines);
  assert.equal(readBack.length, 2);
  assert.equal(readBack[0].title, 'Bölüm 1: Giriş');
  assert.equal(readBack[0].page, 1);
  assert.equal(readBack[0].children.length, 2);
  assert.equal(readBack[0].children[1].title, '1.2 Kapsam');
  assert.equal(readBack[0].children[1].page, 2);
  assert.equal(readBack[1].title, 'Bölüm 2: Sonuç');
  assert.equal(readBack[1].page, 3);
});

test('P7: addFormFields creates Text, CheckBox, Dropdown with collision-safe naming', async () => {
  const srcBytes = await makeBasicPdf(1);
  const withFields = await addFormFields(srcBytes, 0, [
    {kind: 'text', name: 'ad_soyad', x: 0.1, y: 0.2, width: 0.3, height: 0.04, normalized: true, defaultValue: 'Ali'},
    {kind: 'text', name: 'ad_soyad', x: 0.1, y: 0.28, width: 0.3, height: 0.04, normalized: true},
    {kind: 'checkbox', name: 'onay', x: 0.1, y: 0.36, width: 0.04, height: 0.03, normalized: true, defaultValue: true},
    {
      kind: 'dropdown',
      name: 'sehir',
      x: 0.1,
      y: 0.44,
      width: 0.3,
      height: 0.04,
      normalized: true,
      options: ['Ankara', 'Istanbul', 'Izmir'],
      defaultValue: 'Istanbul',
    },
  ]);

  const fileLike = new File([withFields], 'forms.pdf', {type: 'application/pdf'});
  const fields = await readPdfFormFields(fileLike);
  assert.equal(fields.length, 4);
  const names = fields.map((f) => f.name);
  assert.deepEqual(names, ['ad_soyad', 'ad_soyad_2', 'onay', 'sehir']);
  assert.equal(fields[0].value, 'Ali');
  assert.equal(fields[2].value, true);
  assert.equal(fields[3].value, 'Istanbul');
});

test('P8: compressPdfBytes shrinks large opaque XObject image and skips SMask transparent image', async () => {
  // Build a PDF with 1 large raw RGB XObject (120x120 = 43,200 bytes) + 1 alpha PNG (SMask)
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);

  // 1) Embed a large raw DeviceRGB image stream (simulating an uncompressed/large bitmap)
  const w = 120;
  const h = 120;
  const rawRgb = new Uint8Array(w * h * 3);
  for (let i = 0; i < rawRgb.length; i += 3) {
    rawRgb[i] = (i * 13) % 256;
    rawRgb[i + 1] = (i * 29) % 256;
    rawRgb[i + 2] = (i * 47) % 256;
  }
  const bigImgStream = doc.context.stream(rawRgb, {
    Type: PDFName.of('XObject'),
    Subtype: PDFName.of('Image'),
    Width: PDFNumber.of(w),
    Height: PDFNumber.of(h),
    ColorSpace: PDFName.of('DeviceRGB'),
    BitsPerComponent: PDFNumber.of(8),
  });
  const bigImgRef = doc.context.register(bigImgStream);
  page.node.setXObject(PDFName.of('BigPhoto'), bigImgRef);

  // 2) Embed an alpha PNG (creates /SMask on its XObject)
  const alphaPng = await doc.embedPng(TINY_ALPHA_PNG);
  page.drawImage(alphaPng, {x: 50, y: 50, width: 40, height: 40});

  const srcBytes = new Uint8Array(await doc.save({useObjectStreams: false}));

  const report = await compressPdfBytes(srcBytes, {
    maxDim: 100,
    quality: 0.65,
    minStreamBytes: 1024,
    encodeToJpeg: async ({targetWidth, targetHeight}) => {
      assert.equal(targetWidth, 100);
      assert.equal(targetHeight, 100);
      return TINY_VALID_JPEG;
    },
  });

  assert.equal(report.imagesProcessed, 1, 'should recompress the large opaque image');
  assert.ok(report.imagesSkipped >= 1, 'should skip the SMask transparent image');
  assert.ok(report.compressedBytes < report.originalBytes, 'output PDF must be smaller than input');

  // Ensure output PDF is structurally valid
  const reloaded = await PDFDocument.load(report.bytes);
  assert.equal(reloaded.getPageCount(), 1);
});
