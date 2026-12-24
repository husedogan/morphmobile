import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {tsImport} from 'tsx/esm/api';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const {
  createSevenZipArchive,
  listSevenZipEntries,
  gunzipBytes,
  gzipBytes,
} = await tsImport('../src/engine/archiveExtras.ts', import.meta.url);
const {inspectPickedFile} = await tsImport('../src/engine/fileInspector.ts', import.meta.url);

test('beta.18 #1: listSevenZipEntries lists .7z headers via 7z l -slt without extracting payloads', async () => {
  const archiveBytes = await createSevenZipArchive([
    {name: 'alpha.txt', bytes: new TextEncoder().encode('hello seven zip')},
    {name: 'nested/beta.json', bytes: new TextEncoder().encode('{"beta":18}')},
  ]);

  const listed = await listSevenZipEntries(archiveBytes);
  const files = listed.filter((e) => !e.isDir);
  assert.equal(files.length, 2, `Expected 2 files in 7z header list, got ${files.length}`);

  const fileObj = new File([archiveBytes], 'sample.7z', {type: 'application/x-7z-compressed'});
  const inspected = await inspectPickedFile({
    id: '7z-1',
    file: fileObj,
    name: 'sample.7z',
    baseName: 'sample',
    ext: '7z',
    mime: 'application/x-7z-compressed',
    size: fileObj.size,
    kind: 'archive',
  });
  assert.equal(inspected.details, '2 arşiv içi dosya (7Z)');

  // Verify fileInspector.ts no longer calls extractSevenZipArchive and enforces 8MB / 24MB TGZ caps
  const inspectorSrc = fs.readFileSync(path.join(ROOT, 'src/engine/fileInspector.ts'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(!inspectorSrc.includes('extractSevenZipArchive'), 'fileInspector must not fully extract 7z archives');
  assert.ok(inspectorSrc.includes('listSevenZipEntries(bytes)'));
  assert.ok(inspectorSrc.includes('MAX_TGZ_INSPECT_COMPRESSED = 8 * 1024 * 1024'));
  assert.ok(inspectorSrc.includes('MAX_TGZ_INSPECT_DECOMPRESSED = 24 * 1024 * 1024'));
});

test('beta.18 #1b: gunzipBytes enforces custom maxDecompressedBytes cap for zip-bomb safety', async () => {
  const payload = new Uint8Array(64 * 1024);
  payload.fill(0x41);
  const gz = await gzipBytes(payload);
  await assert.rejects(() => gunzipBytes(gz, 8 * 1024), /safety limit/i);

  const ok = await gunzipBytes(gz, 128 * 1024);
  assert.equal(ok.byteLength, payload.byteLength);
});

test('beta.18 #2: SettingsScreen masks dlProxyUrl by default with show/hide eye buttons and resets on lock', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/SettingsScreen.tsx'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(src.includes('const [showDlPoToken, setShowDlPoToken] = useState(false);'));
  assert.ok(src.includes('const [showDlProxyUrl, setShowDlProxyUrl] = useState(false);'));
  assert.ok(src.includes("type={showDlProxyUrl ? 'url' : 'password'}"));
  assert.ok(src.includes("type={showDlPoToken ? 'text' : 'password'}"));
  assert.ok(src.includes('setShowDlProxyUrl(false);'));
  assert.ok(src.includes('setShowDlPoToken(false);'));
});

test('beta.18 #3: resolveMotionTrackTargetLayer shape_first branch has no redundant selectedLayerType check', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/engine/videoTimelineEngine.ts'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(
    src.includes("if (priority === 'shape_first') {\n    return resolveShape() ?? resolvePip();\n  }"),
    'Expected simplified single-line shape_first return branch'
  );
});
