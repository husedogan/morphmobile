import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  createSevenZipArchive,
  extractSevenZipArchive,
  listSevenZipEntries,
} from '../src/engine/archiveExtras.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

test('beta.20 #1: listSevenZipEntries rejects corrupt 7z archives instead of returning empty array', async () => {
  const corruptBytes = new Uint8Array([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c, 0, 0, 0, 0]);
  await assert.rejects(
    () => listSevenZipEntries(corruptBytes),
    /cannot open|is not archive|failed to list 7z/i
  );
});

test('beta.20 #2: listSevenZipEntries translates encrypted-header (-mhe=on) numeric C++ exception into readable error', async () => {
  const sevenZipMod = await import('7z-wasm');
  const factory = sevenZipMod.default ?? sevenZipMod;
  const mod = await factory({print: () => {}, printErr: () => {}});
  mod.FS.writeFile('/secret.txt', new TextEncoder().encode('morph-secret-payload'));
  mod.callMain(['a', '-t7z', '-psecret123', '-mhe=on', '/enc_hdr.7z', '/secret.txt']);
  const encBytes = new Uint8Array(mod.FS.readFile('/enc_hdr.7z'));

  await assert.rejects(
    () => listSevenZipEntries(encBytes),
    /password-protected/i
  );

  // Verify valid password still lists entries cleanly
  const listed = await listSevenZipEntries(encBytes, 'secret123');
  assert.equal(listed.length, 1);
  assert.equal(listed[0].path, 'secret.txt');
});

test('beta.20 #3: createSevenZipArchive + listSevenZipEntries + extractSevenZipArchive round-trip cleanly', async () => {
  const archiveBytes = await createSevenZipArchive([
    {name: 'notes.txt', bytes: new TextEncoder().encode('beta20-ok')},
  ]);
  const listed = await listSevenZipEntries(archiveBytes);
  assert.equal(listed.length, 1);
  assert.equal(listed[0].path, 'notes.txt');

  const extracted = await extractSevenZipArchive(archiveBytes);
  assert.equal(extracted.entries.length, 1);
  assert.equal(new TextDecoder().decode(extracted.entries[0].bytes), 'beta20-ok');
});

test('beta.20 #4: server.ts enforces stream backpressure, bounded postJson reading, and body cancellation on rejects', () => {
  const src = fs.readFileSync(path.join(ROOT, 'server.ts'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(!src.includes('text: await r.text(),'), 'postJson must use readTextWithLimit(r) instead of unbounded r.text()');
  assert.ok(src.includes('const writeWithBackpressure = async (chunk: Uint8Array): Promise<boolean> => {'));
  assert.ok(src.includes("res.once('drain', onDone);"));
  assert.ok(src.includes('child.stdout.pause();'));
  assert.ok(src.includes("res.once('drain', resumeStdout);"));
  assert.ok(src.includes('if (!upstream.ok) {\n        await upstream.body?.cancel().catch(() => {});'));
});
