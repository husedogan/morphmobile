import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {isSupportedNodeVersion} from '../scripts/check-node.mjs';

const root = process.cwd();

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
}

test('F-39: isSupportedNodeVersion enforces Node >= 22.12.0 (rejects 20.x and 22.0-22.11)', () => {
  assert.equal(isSupportedNodeVersion('20.11.1'), false);
  assert.equal(isSupportedNodeVersion('22.11.9'), false);
  assert.equal(isSupportedNodeVersion('22.12.0'), true);
  assert.equal(isSupportedNodeVersion('24.0.0'), true);
});

test('F-38: .env.example contains zero legacy unused env references', () => {
  const envExample = read('.env.example');
  const forbiddenPattern = new RegExp(['god', 'mode'].join(''), 'i');
  assert.equal(forbiddenPattern.test(envExample), false);
});

test('#6: public/reports is removed and docs/reports contains both PDF reports', () => {
  assert.equal(fs.existsSync(path.join(root, 'public/reports')), false);
  assert.equal(
    fs.existsSync(path.join(root, 'docs/reports/morphmobile-v1.4.5-rapor-1-mimari-ve-analiz.pdf')),
    true
  );
  assert.equal(
    fs.existsSync(path.join(root, 'docs/reports/morphmobile-v1.4.5-rapor-2-uygulama-oncesi-sonrasi.pdf')),
    true
  );
});

test('F-40: MultiTrackTimeline.tsx uses MAX_FX_TRACK_ROW without Math.min(4, clamp on maxFxRowTarget', () => {
  const source = read('src/components/VideoEditor/MultiTrackTimeline.tsx');
  assert.ok(source.includes('MAX_FX_TRACK_ROW'), 'Expected MAX_FX_TRACK_ROW in MultiTrackTimeline.tsx');
  assert.equal(
    /maxFxRowTarget\s*=\s*Math\.min\(\s*4\s*,/.test(source),
    false,
    'maxFxRowTarget must not be clamped to 4'
  );
});

test('F-36: libraryFolderIcons.tsx exports LEGACY_FOLDER_ICON_ALIASES and resolveFolderIconId', () => {
  const source = read('src/data/libraryFolderIcons.tsx');
  assert.ok(
    /export\s+const\s+LEGACY_FOLDER_ICON_ALIASES\b/.test(source),
    'Expected exported LEGACY_FOLDER_ICON_ALIASES in src/data/libraryFolderIcons.tsx'
  );
  assert.ok(
    /export\s+function\s+resolveFolderIconId\b/.test(source),
    'Expected exported resolveFolderIconId in src/data/libraryFolderIcons.tsx'
  );
});

test('F-37: AdminPanel.tsx uses shared PREF_BOOL_KEYS from models.ts', () => {
  const adminSource = read('src/components/AdminPanel.tsx');
  const modelsSource = read('src/data/models.ts');
  assert.ok(
    /export\s+const\s+PREF_BOOL_KEYS\b/.test(modelsSource),
    'Expected exported PREF_BOOL_KEYS in src/data/models.ts'
  );
  assert.ok(adminSource.includes('PREF_BOOL_KEYS'), 'Expected AdminPanel.tsx to use PREF_BOOL_KEYS');
});
