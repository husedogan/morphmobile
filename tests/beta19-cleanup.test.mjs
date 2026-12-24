import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

test('beta.19 #1: listSevenZipEntries streams stdout line-by-line without buffering stdoutLines', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/engine/archiveExtras.ts'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(!src.includes('const stdoutLines'), 'listSevenZipEntries must not buffer all stdout lines in an array');
  assert.ok(src.includes('const handleStdoutLine = (rawLine: string) => {'));
  assert.ok(src.includes('if (entries.length >= MAX_ARCHIVE_ENTRIES) return;'));
  assert.ok(src.includes('stderrLines.length < 32'));
});

test('beta.19 #2: FileActionsModal reuses shared computeMd5Hex from downloadIntegrity.ts', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/FileActionsModal.tsx'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(src.includes("import {computeMd5Hex} from '../engine/downloadIntegrity';"));
  assert.ok(!src.includes('function computeMd5Hex('), 'Duplicate local computeMd5Hex implementation should be removed');
});

test('beta.19 #3: AdminPanel removes unused DownloadShieldKey import and prefsBackup removes duplicate expJobDetailLevel block', () => {
  const adminSrc = fs.readFileSync(path.join(ROOT, 'src/components/AdminPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(!adminSrc.includes('DownloadShieldKey'), 'Unused DownloadShieldKey import should be removed from AdminPanel');

  const backupSrc = fs.readFileSync(path.join(ROOT, 'src/engine/prefsBackup.ts'), 'utf8').replace(/\r\n/g, '\n');
  const setDetailMatches = backupSrc.match(/setField\('expJobDetailLevel'/g) || [];
  assert.equal(setDetailMatches.length, 0, 'Duplicate includeAdminOnly expJobDetailLevel setField block should be removed');
  assert.ok(backupSrc.includes('patch.expJobDetailLevel = rawJobDetail;'), 'Canonical+exp sync block must remain intact');
});
