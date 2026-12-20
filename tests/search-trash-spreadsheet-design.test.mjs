import assert from 'node:assert/strict';
import test from 'node:test';
import {PDFDocument} from 'pdf-lib';
import {tsImport} from 'tsx/esm/api';

const {normalizeTurkishSearch, searchGlobalEntries} = await tsImport(
  '../src/engine/globalSearch.ts',
  import.meta.url
);
const {
  buildReaderDocKey,
  filterItemsBySmartAlbum,
  normalizeTagList,
  selectExpiredTrashIds,
} = await tsImport('../src/engine/libraryDb.ts', import.meta.url);
const {findDuplicateFiles} = await tsImport('../src/engine/duplicateFinder.ts', import.meta.url);
const {
  createEmptySheet,
  evaluateSheetCell,
  exportSheetToXlsxBytes,
  importSheetFromXlsxBytes,
  sheetFromCsv,
  sheetToCsv,
} = await tsImport('../src/engine/spreadsheetEngine.ts', import.meta.url);
const {
  DEFAULT_BRAND_KIT,
  applyBrandKitToDocument,
  computeSnapPosition,
  exportDesignDocToPdfBytes,
  magicResizeDocument,
  parseDesignTemplateJson,
  serializeDesignTemplateJson,
} = await tsImport('../src/engine/designEngine.ts', import.meta.url);
const {OFFLINE_DESIGN_TEMPLATES} = await tsImport('../src/data/designTemplates.ts', import.meta.url);

test('UX-01: Turkish İ/ı normalization & global search ranking', () => {
  assert.equal(normalizeTurkishSearch('İNDİRME ŞİFRESİ'), 'indirme sifresi');
  const entries = [
    {id: '1', kind: 'tool', title: 'Link İndirici Pro', keywords: 'download youtube'},
    {id: '2', kind: 'tool', title: 'PDF Şifrele', keywords: 'lock encrypt'},
    {id: '3', kind: 'library', title: 'Fatura_Isik.pdf', keywords: 'pdf'},
  ];
  const hits1 = searchGlobalEntries(entries, 'indir');
  assert.equal(hits1[0].id, '1');
  const hits2 = searchGlobalEntries(entries, 'ŞİFRE');
  assert.equal(hits2[0].id, '2');
  const hits3 = searchGlobalEntries(entries, 'ışık');
  assert.equal(hits3[0].id, '3');
});

test('UX-02/03 & PDF-08: tags, smart albums, trash expiry, and reader doc key', () => {
  assert.deepEqual(normalizeTagList([' Fatura ', 'fatura', 'İş', 'iş', '']), ['Fatura', 'İş']);
  const items = [
    {id: 'a', mime: 'application/pdf', tool: 'pdf_edit', size: 2048, createdAt: 1000, tags: ['Fatura']},
    {id: 'b', mime: 'video/mp4', tool: 'video_cut', size: 500, createdAt: 1000, tags: ['Video']},
  ];
  const filtered = filterItemsBySmartAlbum(items, {
    mimePrefixes: ['application/pdf'],
    tag: 'fatura',
    minBytes: 1024,
  });
  assert.deepEqual(filtered.map((x) => x.id), ['a']);

  const now = 1_750_000_000_000;
  const expired = selectExpiredTrashIds(
    [
      {id: 'old_trash', deletedAt: now - 20 * 86_400_000},
      {id: 'new_trash', deletedAt: now - 2 * 86_400_000},
      {id: 'live', deletedAt: undefined},
    ],
    14,
    now
  );
  assert.deepEqual(expired, ['old_trash']);
  assert.ok(buildReaderDocKey('test.pdf', 12345, 5).includes('test.pdf'));
});

test('UX-04: findDuplicateFiles groups identical files by size+SHA-256 and calculates reclaimable bytes', async () => {
  const dupBytes = new TextEncoder().encode('same file content');
  const diffBytes = new TextEncoder().encode('other content1234'); // same length 17!
  const res = await findDuplicateFiles([
    {id: '1', name: 'a.txt', size: dupBytes.length, createdAt: 100, readBytes: async () => dupBytes},
    {id: '2', name: 'a_copy.txt', size: dupBytes.length, createdAt: 200, readBytes: async () => dupBytes},
    {id: '3', name: 'other.txt', size: diffBytes.length, createdAt: 300, readBytes: async () => diffBytes},
  ]);
  assert.equal(res.groups.length, 1);
  assert.equal(res.totalDuplicateFiles, 1);
  assert.equal(res.totalReclaimableBytes, dupBytes.length);
});

test('OF-02: spreadsheet formula engine, cycle guard, CSV & XLSX round-trip', async () => {
  const sheet = createEmptySheet(10, 6, 'Budget');
  sheet.cells.A1 = '10';
  sheet.cells.A2 = '20';
  sheet.cells.A3 = '30';
  sheet.cells.B1 = '=SUM(A1:A3)';
  sheet.cells.B2 = '=AVG(A1:A3)';
  sheet.cells.B3 = '=IF(B1>50,"OK","LOW")';
  sheet.cells.C1 = '=ROUND(B2/3,2)';
  sheet.cells.D1 = '=D2+1';
  sheet.cells.D2 = '=D1+1';

  assert.equal(evaluateSheetCell(sheet, 'B1'), '60');
  assert.equal(evaluateSheetCell(sheet, 'B2'), '20');
  assert.equal(evaluateSheetCell(sheet, 'B3'), 'OK');
  assert.equal(evaluateSheetCell(sheet, 'C1'), '6.67');
  assert.equal(evaluateSheetCell(sheet, 'D1'), '#CYCLE!');

  const csv = sheetToCsv(sheet, true);
  const fromCsv = sheetFromCsv(csv);
  assert.equal(fromCsv.cells.B1, '60');

  const xlsxBytes = await exportSheetToXlsxBytes(sheet);
  const reloaded = await importSheetFromXlsxBytes(xlsxBytes);
  assert.equal(reloaded.cells.B1, '=SUM(A1:A3)');
  assert.equal(evaluateSheetCell(reloaded, 'B1'), '60');
});

test('DS-01..07 & EX-02: 20 offline templates, snap guides, Brand Kit, Magic Resize, PDF & JSON export', async () => {
  assert.equal(OFFLINE_DESIGN_TEMPLATES.length, 20);

  const snap = computeSnapPosition(
    {x: 495, y: 100, width: 100, height: 100},
    [],
    1080,
    1080,
    10
  );
  assert.equal(snap.x, 490); // snapped center (540) -> left 490

  const baseDoc = OFFLINE_DESIGN_TEMPLATES[0].doc;
  const branded = applyBrandKitToDocument(baseDoc, DEFAULT_BRAND_KIT);
  assert.equal(branded.pages[0].background, DEFAULT_BRAND_KIT.surfaceColor);

  const storyDoc = magicResizeDocument(branded, 1080, 1920, 'reflow');
  assert.equal(storyDoc.width, 1080);
  assert.equal(storyDoc.height, 1920);

  const pdfBytes = await exportDesignDocToPdfBytes(storyDoc);
  const pdf = await PDFDocument.load(pdfBytes);
  assert.equal(pdf.getPageCount(), 1);

  const json = serializeDesignTemplateJson(storyDoc);
  const reparsed = parseDesignTemplateJson(json);
  assert.equal(reparsed?.width, 1080);
  assert.equal(reparsed?.height, 1920);
});
