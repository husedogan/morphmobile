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

const {auditUrlSecurity, auditFileExtensionSafety} = await tsImport(
  '../src/engine/fileInspector.ts',
  import.meta.url
);
const {filterOcrLinesByMargins} = await tsImport('../src/engine/pdfTextEdit.ts', import.meta.url);
const {isTarOrGzipName, createTarBytes, listTarEntries, extractTarEntries} = await tsImport(
  '../src/engine/archiveExtras.ts',
  import.meta.url
);
const {inspectDeepMetadata, stripJpegMetadataLossless} = await tsImport(
  '../src/engine/exifReader.ts',
  import.meta.url
);
const {auditSubtitleTiming, mergeDualSubtitles} = await tsImport(
  '../src/engine/subtitleToolkit.ts',
  import.meta.url
);

test('Beta 13 U-02: auditUrlSecurity & auditFileExtensionSafety flag dangerous links and double extensions', () => {
  const jsUri = auditUrlSecurity('javascript:alert(1)');
  assert.equal(jsUri.safe, false);
  assert.equal(jsUri.severity, 'danger');

  const puny = auditUrlSecurity('https://xn--pple-43d.com/login');
  assert.equal(puny.safe, false);
  assert.ok(puny.warnings.length > 0);

  const okUrl = auditUrlSecurity('https://example.com/docs');
  assert.equal(okUrl.safe, true);
  assert.equal(okUrl.severity, 'ok');

  const dblExt = auditFileExtensionSafety('fatura.pdf.exe', 'application/pdf');
  assert.equal(dblExt.safe, false);
  assert.equal(dblExt.severity, 'danger');

  const okFile = auditFileExtensionSafety('rapor.pdf', 'application/pdf');
  assert.equal(okFile.safe, true);
});

test('Beta 13 P-10: filterOcrLinesByMargins excludes running headers and footers', () => {
  const lines = [
    {text: 'Header Title', bbox: {x0: 0, y0: 10, x1: 200, y1: 30}},
    {text: 'Body Paragraph 1', bbox: {x0: 0, y0: 290, x1: 200, y1: 310}},
    {text: 'Body Paragraph 2', bbox: {x0: 0, y0: 590, x1: 200, y1: 610}},
    {text: 'Page 12', bbox: {x0: 0, y0: 960, x1: 200, y1: 980}},
  ];
  const kept = filterOcrLinesByMargins(lines, 10, 10, 1000);
  assert.equal(kept.length, 2);
  assert.equal(kept[0].text, 'Body Paragraph 1');
  assert.equal(kept[1].text, 'Body Paragraph 2');
});

test('Beta 13 P-11: Pure-JS TAR create/list/extract round-trip and zip-slip guard', () => {
  assert.equal(isTarOrGzipName('backup.tar'), true);
  assert.equal(isTarOrGzipName('archive.tar.gz'), true);
  assert.equal(isTarOrGzipName('archive.tgz'), true);
  assert.equal(isTarOrGzipName('notes.txt.gz'), true);
  assert.equal(isTarOrGzipName('photo.jpg'), false);

  const enc = new TextEncoder();
  const tar = createTarBytes([
    {name: 'docs/hello.txt', bytes: enc.encode('Merhaba Morph!')},
    {name: '../evil.sh', bytes: enc.encode('rm -rf /')},
  ]);
  const entries = listTarEntries(tar);
  assert.ok(entries.some((e) => e.path.includes('hello.txt')));
  const extracted = extractTarEntries(tar);
  assert.ok(extracted.entries.every((e) => !e.path.startsWith('..') && !e.path.includes('../')));
  const hello = extracted.entries.find((e) => e.path.includes('hello.txt'));
  assert.ok(hello);
  assert.equal(new TextDecoder().decode(hello.bytes), 'Merhaba Morph!');
});

test('Beta 13 U-03: stripJpegMetadataLossless removes APP1/COM segments while preserving JPEG image markers', async () => {
  // Minimal synthetic JPEG: SOI + APP1 (Exif) + COM + SOF0-stub + SOS + EOI
  const soi = [0xff, 0xd8];
  const exifPayload = [...new TextEncoder().encode('Exif\0\0test')];
  const app1Len = exifPayload.length + 2;
  const app1 = [0xff, 0xe1, (app1Len >> 8) & 0xff, app1Len & 0xff, ...exifPayload];
  const comPayload = [...new TextEncoder().encode('comment')];
  const comLen = comPayload.length + 2;
  const com = [0xff, 0xfe, (comLen >> 8) & 0xff, comLen & 0xff, ...comPayload];
  const sos = [0xff, 0xda, 0x00, 0x04, 0x01, 0x02, 0x11, 0x22, 0xff, 0xd9];

  const jpegBytes = new Uint8Array([...soi, ...app1, ...com, ...sos]);
  const report = await inspectDeepMetadata(new Blob([jpegBytes], {type: 'image/jpeg'}));
  assert.equal(report.hasExif, true);

  const strippedBlob = await stripJpegMetadataLossless(new Blob([jpegBytes], {type: 'image/jpeg'}));
  const stripped = new Uint8Array(await strippedBlob.arrayBuffer());
  assert.equal(stripped[0], 0xff);
  assert.equal(stripped[1], 0xd8);
  assert.equal(stripped[2], 0xff);
  assert.equal(stripped[3], 0xda); // APP1 and COM dropped cleanly right before SOS!
  assert.ok(stripped.length < jpegBytes.length);
});

test('Beta 13 V-03: auditSubtitleTiming repairs overlaps and mergeDualSubtitles produces dual SRT & ASS', () => {
  const cues = [
    {index: 1, startMs: 0, endMs: 2500, text: 'First line is quite long for speed'},
    {index: 2, startMs: 2000, endMs: 4000, text: 'Second overlapping line'},
  ];
  const audit = auditSubtitleTiming(cues, 20);
  assert.equal(audit.overlapCount, 1);
  assert.ok(audit.repairedCues[0].endMs <= audit.repairedCues[1].startMs);

  const srt1 = '1\n00:00:01,000 --> 00:00:03,000\nHello world\n';
  const srt2 = '1\n00:00:01,000 --> 00:00:03,000\nMerhaba dünya\n';
  const dualSrt = mergeDualSubtitles(srt1, srt2, 'srt');
  assert.match(dualSrt.output, /Hello world/);
  assert.match(dualSrt.output, /Merhaba dünya/);

  const dualAss = mergeDualSubtitles(srt1, srt2, 'ass');
  assert.match(dualAss.output, /\[Script Info\]/);
  assert.match(dualAss.output, /Dialogue:/);
});

test('Beta 13 Grup A UI wiring sanity checks (D-08, V-01, D-04, D-10, P-03, V-04, V-06)', () => {
  assert.match(readRepo('src/engine/globalSearch.ts'), /folderName/);
  assert.match(readRepo('src/components/QrStudioModal.tsx'), /renderWifiGuestCardCanvas/);
  assert.match(readRepo('src/components/QrStudioModal.tsx'), /auditUrlSecurity/);
  assert.match(readRepo('src/components/WebIdmBrowserModal.tsx'), /buildSanitizedCurl/);
  assert.match(readRepo('src/components/WebIdmBrowserModal.tsx'), /morph_sniffer_allowlist_v1/);
  assert.match(readRepo('src/components/WebIdmBrowserModal.tsx'), /morph_sniffer_ephemeral_v1/);
  assert.match(readRepo('src/components/PdfAndArchiveProModal.tsx'), /classifyPdfContent/);
  assert.match(readRepo('src/components/ToolFlow.tsx'), /renderMockupFrameToBlob|exif_strip/);
  assert.match(readRepo('src/components/ToolFlow.tsx'), /ocrPreprocess/);
});
