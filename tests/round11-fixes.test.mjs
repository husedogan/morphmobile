import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {tsImport} from 'tsx/esm/api';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function readRepo(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8').replace(/\r\n/g, '\n');
}

const {summarizeImportedPrefsPatch} = await tsImport('../src/engine/prefsBackup.ts', import.meta.url);

test('F-87 / C-114: summarizeImportedPrefsPatch reports applied vs skipped counts without leaking secret names', () => {
  const summary = summarizeImportedPrefsPatch(
    {
      theme: 'dark',
      uiScale: 'large',
      serverToken: 'secret-tok',
      dlPoToken: 'secret-po',
      devGlobalFontScale: 120,
      expGlobalSearch: true,
      unknownGarbageField: 42,
    },
    {includeAdminOnly: false}
  );
  assert.equal(summary.appliedCount, 2);
  assert.equal(summary.skippedCount, 5);
  assert.deepEqual(summary.skippedByReason, {
    secret: 2,
    dev: 1,
    exp: 1,
    invalid: 1,
  });
  const settings = readRepo('src/components/SettingsScreen.tsx');
  assert.match(settings, /summarizeImportedPrefsPatch/);
  assert.match(settings, /Yedekte uygulanabilir ayar bulunamadı/);
});

test('F-83, F-84, F-85, F-86, F-88, F-89, F-91 & no visible Pro labels', () => {
  const imgModal = readRepo('src/components/ImageProStudioModal.tsx');
  assert.match(imgModal, /onExportBlobs\?: \(outputs: Array<\{blob: Blob; name: string\}>, toolLabel: string\) => void/);
  assert.match(imgModal, /onExportBlobs\(outputs, batchLabel\)/);

  const pdfModal = readRepo('src/components/PdfAndArchiveProModal.tsx');
  assert.match(pdfModal, /grid grid-cols-5 gap-1/);
  assert.match(pdfModal, /grid grid-cols-4 gap-1/);
  assert.match(pdfModal, /Henüz arşiv yüklenmedi/);
  assert.match(pdfModal, /Otomasyon Tarifleri \(\$\{pipelines\.length\}\)/);

  const pdfEdit = readRepo('src/components/PdfDirectEditModal.tsx');
  assert.match(pdfEdit, /flex flex-wrap items-center gap-1\.5 border-b/);

  const settings = readRepo('src/components/SettingsScreen.tsx');
  assert.match(settings, /grid w-full grid-cols-3/);
  assert.match(settings, /lang === 'tr' \? 'İndir' : 'Export'/);
  assert.match(settings, /lang === 'tr' \? 'Yükle' : 'Import'/);

  const lib = readRepo('src/components/LibraryScreen.tsx');
  assert.match(lib, /className="hidden sm:inline">\{t\('ClearLibrary', lang\)\}/);

  const app = readRepo('src/App.tsx');
  assert.match(app, /Dönüştür \(karışık\)/);
  assert.match(app, /subtitle=\{wheelSubtitle\}/);

  const studio = readRepo('src/components/StudioScreen.tsx');
  assert.doesNotMatch(studio, /Görsel Pro/);
  assert.doesNotMatch(studio, /Image Pro/);
});
