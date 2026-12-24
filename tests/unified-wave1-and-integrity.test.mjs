import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {tsImport} from 'tsx/esm/api';

const {t} = await tsImport('../src/data/i18n.ts', import.meta.url);
const {selectAutoCleanCandidates} = await tsImport('../src/engine/libraryDb.ts', import.meta.url);
const {extractSharedUrls, sanitizeSharedUrl} = await tsImport('../src/engine/shareIntentParser.ts', import.meta.url);
const {
  computeBytesHash,
  computeMd5Hex,
  extractGithubAssetDigest,
  getIntegrityBadgeState,
  parseChecksumFromHeaders,
  verifyDownloadedBlob,
} = await tsImport('../src/engine/downloadIntegrity.ts', import.meta.url);
const {checkExportMemoryRisk} = await tsImport('../src/engine/deviceGuard.ts', import.meta.url);

const root = process.cwd();
const readFile = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');

test('I-01: selectAutoCleanCandidates skips starred items, respects 0=off, and selects expired non-starred items', () => {
  const now = 1_750_000_000_000;
  const day = 86_400_000;
  const items = [
    {id: 'old_normal', createdAt: now - 20 * day, starred: false},
    {id: 'old_starred', createdAt: now - 40 * day, starred: true},
    {id: 'fresh_normal', createdAt: now - 2 * day, starred: false},
    {id: 'already_trashed', createdAt: now - 25 * day, starred: false, deletedAt: now - day},
  ];
  assert.deepEqual(selectAutoCleanCandidates(items, 0, now), []);
  const selected = selectAutoCleanCandidates(items, 14, now);
  assert.deepEqual(selected.map((i) => i.id), ['old_normal']);
});

test('I-03: videoTimelineEngine morphVersion matches package.json version', () => {
  const pkg = JSON.parse(readFile('package.json'));
  const src = readFile('src/engine/videoTimelineEngine.ts');
  assert.ok(
    src.includes(`morphVersion: '${pkg.version}'`),
    `Expected videoTimelineEngine.ts to contain morphVersion: '${pkg.version}'`
  );
});

test('I-04: i18n includes Copy key and core new keys in both TR and EN', () => {
  assert.equal(t('Copy', 'tr'), 'Kopyala');
  assert.equal(t('Copy', 'en'), 'Copy');
  assert.notEqual(t('PdfEditTextTool', 'tr'), 'PdfEditTextTool');
  assert.notEqual(t('PdfEditTextTool', 'en'), 'PdfEditTextTool');
});

test('I-06: README.md and README.tr.md contain zero literal PowerShell `n> escapes', () => {
  assert.equal(readFile('README.md').includes('`n>'), false);
  assert.equal(readFile('README.tr.md').includes('`n>'), false);
});

test('DL-08: extractSharedUrls extracts all unique http/https URLs and blocks unsafe schemes', () => {
  const urls = extractSharedUrls([
    'Check https://example.com/video1.mp4, and (https://cdn.test.org/a?x=1).',
    'Duplicate https://example.com/video1.mp4 plus javascript:alert(1) and file:///etc/passwd',
    'https://site.org/doc.pdf!',
  ]);
  assert.deepEqual(urls, [
    'https://example.com/video1.mp4',
    'https://cdn.test.org/a?x=1',
    'https://site.org/doc.pdf',
  ]);
  assert.equal(sanitizeSharedUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeSharedUrl('file:///tmp/a'), null);
});

test('DL-04/I-08/N-04: SHA-256, SHA-512, MD5 RFC 1321 vectors, header digest parsing, and badge states', async () => {
  const abc = new TextEncoder().encode('abc');
  const abcSha256 = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
  assert.equal(computeMd5Hex(abc), '900150983cd24fb0d6963f7d28e17f72');
  assert.equal(await computeBytesHash(abc, 'SHA-256'), abcSha256);
  assert.equal((await computeBytesHash(abc, 'SHA-512')).slice(0, 16), 'ddaf35a193617aba');

  const parsedHeader = parseChecksumFromHeaders({
    digest: `sha-256=${abcSha256}`,
  });
  assert.equal(parsedHeader.sha256, abcSha256);

  assert.equal(
    extractGithubAssetDigest({digest: `sha256:${abcSha256}`}),
    abcSha256
  );

  const abcBlob = new Blob([abc]);
  const okCheck = await verifyDownloadedBlob(abcBlob, {sha256: abcSha256});
  assert.equal(okCheck.status, 'verified');

  const badCheck = await verifyDownloadedBlob(abcBlob, {sha256: '0'.repeat(64)});
  assert.equal(badCheck.status, 'mismatch');

  const unverified = await verifyDownloadedBlob(abcBlob, {});
  assert.equal(unverified.status, 'unverified');
  assert.equal(getIntegrityBadgeState(unverified, 'tr').tone, 'warn');
});

test('EX-01: checkExportMemoryRisk warns on low-RAM 4K WASM exports and stays quiet on 1080p high-RAM', () => {
  const highRisk = checkExportMemoryRisk({
    width: 3840,
    height: 2160,
    durationSec: 180,
    isWasm: true,
    deviceMemoryGb: 3,
  });
  assert.equal(highRisk.risk, 'high');
  assert.equal(highRisk.recommendedMaxHeight, 1080);
  assert.ok((highRisk.messageTr || '').includes('1080p'));

  const ok = checkExportMemoryRisk({
    width: 1920,
    height: 1080,
    durationSec: 30,
    isWasm: false,
    deviceMemoryGb: 8,
  });
  assert.equal(ok.risk, 'none');
});
