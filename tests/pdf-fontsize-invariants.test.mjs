import test from 'node:test';
import assert from 'node:assert/strict';
import {PDFDocument, PDFName, PDFNumber, PDFRawStream, StandardFonts, degrees} from 'pdf-lib';
import {tsImport} from 'tsx/esm/api';

const {applyPdfTextAndOverlayEditsWithReport} = await tsImport(
  '../src/engine/pdfTextEdit.ts',
  import.meta.url
);
const {decodePageContent, scanContentTextOps} = await tsImport(
  '../src/engine/pdfContentEdit.ts',
  import.meta.url
);

function snapshotPageGeometry(doc, pageIdx = 0) {
  const page = doc.getPage(pageIdx);
  return {
    size: page.getSize(),
    mediaBox: page.getMediaBox(),
    cropBox: page.getCropBox(),
    rotation: page.getRotation().angle,
  };
}

function assertGeometryUnchanged(before, after, label) {
  assert.deepEqual(after.size, before.size, `${label}: page size must not change`);
  assert.deepEqual(after.mediaBox, before.mediaBox, `${label}: MediaBox must not change`);
  assert.deepEqual(after.cropBox, before.cropBox, `${label}: CropBox must not change`);
  assert.equal(after.rotation, before.rotation, `${label}: Rotation must not change`);
}

test('Invariant 1-3: font-size-only 12pt -> 18pt -> 18pt (idempotent) -> 12pt preserves exact origin & page boxes', async () => {
  const doc = await PDFDocument.create();
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  page.drawText('Hello World', {x: 72, y: 700, size: 12, font: helv});
  page.drawText('Untouched Neighbor', {x: 72, y: 620, size: 12, font: helv});
  const srcBytes = new Uint8Array(await doc.save());

  const beforeGeom = snapshotPageGeometry(await PDFDocument.load(srcBytes));

  // Step 1: 12pt -> 18pt (text unchanged, only fontSize changed!)
  const r1 = await applyPdfTextAndOverlayEditsWithReport(srcBytes, {
    textEdits: [
      {
        id: 'fs-1',
        pageNumber: 1,
        rect: {x: 70 / 595, y: (842 - 714) / 842, w: 68 / 595, h: 16 / 842},
        originalText: 'Hello World',
        newText: 'Hello World',
        bgColor: '#FFFFFF',
        textColor: '#000000',
        fontSize: 18,
        userModifiedFontSize: true,
      },
    ],
  });
  assert.equal(r1.surgicalCount, 1, 'font-size-only edit must not be dropped');
  const d1 = await PDFDocument.load(r1.bytes);
  assertGeometryUnchanged(beforeGeom, snapshotPageGeometry(d1), '12->18');
  const ops1 = scanContentTextOps(decodePageContent(d1, 0) || '') || [];
  const target1 = ops1.find((o) => Math.abs(o.y - 700) < 1);
  const neighbor1 = ops1.find((o) => Math.abs(o.y - 620) < 1);
  assert.ok(target1 && neighbor1, 'both text ops must exist');
  assert.ok(Math.abs(target1.fontSize - 18) < 0.05, `expected 18pt, got ${target1.fontSize}`);
  assert.ok(Math.abs(target1.x - 72) < 0.1 && Math.abs(target1.y - 700) < 0.1, 'origin must stay (72, 700)');
  assert.ok(Math.abs(neighbor1.fontSize - 12) < 0.05, `neighbor must remain 12pt, got ${neighbor1.fontSize}`);

  // Step 2: 18pt -> 18pt (idempotent after save -> reload)
  const r2 = await applyPdfTextAndOverlayEditsWithReport(r1.bytes, {
    textEdits: [
      {
        id: 'fs-2',
        pageNumber: 1,
        rect: {x: 70 / 595, y: (842 - 720) / 842, w: 110 / 595, h: 24 / 842},
        originalText: 'Hello World',
        newText: 'Hello World',
        bgColor: '#FFFFFF',
        textColor: '#000000',
        fontSize: 18,
        userModifiedFontSize: true,
      },
    ],
  });
  const d2 = await PDFDocument.load(r2.bytes);
  assertGeometryUnchanged(beforeGeom, snapshotPageGeometry(d2), '18->18');
  const ops2 = scanContentTextOps(decodePageContent(d2, 0) || '') || [];
  const target2 = ops2.find((o) => Math.abs(o.y - 700) < 1);
  assert.ok(target2, 'target op must exist after idempotent edit');
  assert.ok(Math.abs(target2.fontSize - 18) < 0.05, `idempotent 18->18 drifted to ${target2.fontSize}`);
  assert.ok(Math.abs(target2.x - 72) < 0.1 && Math.abs(target2.y - 700) < 0.1, 'origin drifted on 18->18');

  // Step 3: 18pt -> 12pt (round-trip back down)
  const r3 = await applyPdfTextAndOverlayEditsWithReport(r2.bytes, {
    textEdits: [
      {
        id: 'fs-3',
        pageNumber: 1,
        rect: {x: 70 / 595, y: (842 - 720) / 842, w: 110 / 595, h: 24 / 842},
        originalText: 'Hello World',
        newText: 'Hello World',
        bgColor: '#FFFFFF',
        textColor: '#000000',
        fontSize: 12,
        userModifiedFontSize: true,
      },
    ],
  });
  const d3 = await PDFDocument.load(r3.bytes);
  assertGeometryUnchanged(beforeGeom, snapshotPageGeometry(d3), '18->12');
  const ops3 = scanContentTextOps(decodePageContent(d3, 0) || '') || [];
  const target3 = ops3.find((o) => Math.abs(o.y - 700) < 1);
  assert.ok(target3, 'target op must exist after 18->12');
  assert.ok(Math.abs(target3.fontSize - 12) < 0.05, `expected return to 12pt, got ${target3.fontSize}`);
  assert.ok(Math.abs(target3.x - 72) < 0.1 && Math.abs(target3.y - 700) < 0.1, 'origin drifted on 18->12');
});

test('Invariant 4: unclosed top-level 0.1x cm stream does not shrink or shift appended 18pt text', async () => {
  const doc = await PDFDocument.create();
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  // Attach Helvetica resource then replace content stream with unclosed 0.1x cm
  page.drawText('x', {x: 0, y: 0, size: 1, font: helv});
  const fontKeys = page.node.Resources().lookup(PDFName.of('Font')).keys();
  const fKey = fontKeys[0].decodeText();
  const rawStream = `0.1 0 0 0.1 0 0 cm\nBT\n/${fKey} 120 Tf\n1 0 0 1 1000 7000 Tm\n(Invoice) Tj\nET\n`;
  const streamObj = PDFRawStream.of(
    doc.context.obj({Length: PDFNumber.of(rawStream.length)}),
    new TextEncoder().encode(rawStream)
  );
  const ref = doc.context.register(streamObj);
  page.node.set(PDFName.of('Contents'), ref);
  const srcBytes = new Uint8Array(await doc.save());

  const rep = await applyPdfTextAndOverlayEditsWithReport(srcBytes, {
    textEdits: [
      {
        id: 'cm-01',
        pageNumber: 1,
        rect: {x: 98 / 595, y: (842 - 715) / 842, w: 50 / 595, h: 16 / 842},
        originalText: 'Invoice',
        newText: 'Invoice',
        bgColor: '#FFFFFF',
        textColor: '#000000',
        fontSize: 18,
        userModifiedFontSize: true,
      },
    ],
  });
  assert.equal(rep.surgicalCount, 1);
  const outDoc = await PDFDocument.load(rep.bytes);
  const ops = scanContentTextOps(decodePageContent(outDoc, 0) || '') || [];
  assert.equal(ops.length, 1);
  assert.ok(Math.abs(ops[0].fontSize - 18) < 0.05, `expected 18pt under unclosed 0.1 cm, got ${ops[0].fontSize}`);
  assert.ok(Math.abs(ops[0].x - 100) < 0.2 && Math.abs(ops[0].y - 700) < 0.2, `expected (100,700), got (${ops[0].x},${ops[0].y})`);
});

test('Invariant 5: non-uniform condensed Tm preserves horizontal aspect ratio on font resize', async () => {
  const doc = await PDFDocument.create();
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  page.drawText('x', {x: 0, y: 0, size: 1, font: helv});
  const fKey = page.node.Resources().lookup(PDFName.of('Font')).keys()[0].decodeText();
  // Condensed 75% width (sx=9, sy=12, Tf=1 -> 12pt height, 0.75 aspect)
  const rawStream = `BT\n/${fKey} 1 Tf\n9 0 0 12 100 700 Tm\n(Compact) Tj\nET\n`;
  const ref = doc.context.register(
    PDFRawStream.of(doc.context.obj({Length: PDFNumber.of(rawStream.length)}), new TextEncoder().encode(rawStream))
  );
  page.node.set(PDFName.of('Contents'), ref);
  const srcBytes = new Uint8Array(await doc.save());

  const rep = await applyPdfTextAndOverlayEditsWithReport(srcBytes, {
    textEdits: [
      {
        id: 'condensed-1',
        pageNumber: 1,
        rect: {x: 98 / 595, y: (842 - 715) / 842, w: 60 / 595, h: 16 / 842},
        originalText: 'Compact',
        newText: 'Compact',
        bgColor: '#FFFFFF',
        textColor: '#000000',
        fontSize: 18,
        userModifiedFontSize: true,
      },
    ],
  });
  assert.equal(rep.surgicalCount, 1);
  const outDoc = await PDFDocument.load(rep.bytes);
  const ops = scanContentTextOps(decodePageContent(outDoc, 0) || '') || [];
  assert.equal(ops.length, 1);
  assert.ok(Math.abs(ops[0].fontSize - 18) < 0.05, `expected 18pt height, got ${ops[0].fontSize}`);
  const sx = Math.hypot(ops[0].tm[0], ops[0].tm[1]);
  const sy = Math.hypot(ops[0].tm[2], ops[0].tm[3]);
  assert.ok(Math.abs(sx / sy - 0.75) < 0.01, `expected condensed aspect 0.75, got ${sx / sy}`);
});

test('Invariant 6: 0/90/180/270 rotations & non-zero CropBox preserve exact MediaBox, CropBox, and Rotation', async () => {
  for (const rot of [0, 90, 180, 270]) {
    const doc = await PDFDocument.create();
    const helv = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([595, 842]);
    page.setCropBox(36, 48, 520, 740);
    page.setRotation(degrees(rot));
    page.drawText('Boxed', {x: 120, y: 400, size: 12, font: helv});
    const srcBytes = new Uint8Array(await doc.save());
    const before = snapshotPageGeometry(await PDFDocument.load(srcBytes));

    const rep = await applyPdfTextAndOverlayEditsWithReport(srcBytes, {
      textEdits: [
        {
          id: `rot-${rot}`,
          pageNumber: 1,
          rect: {x: 0.0, y: 0.0, w: 1.0, h: 1.0},
          originalText: 'Boxed',
          newText: 'Boxed',
          bgColor: '#FFFFFF',
          textColor: '#000000',
          fontSize: 18,
          userModifiedFontSize: true,
        },
      ],
    });
    const after = snapshotPageGeometry(await PDFDocument.load(rep.bytes));
    assertGeometryUnchanged(before, after, `rot=${rot}`);
  }
});
