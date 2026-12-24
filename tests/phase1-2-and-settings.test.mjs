import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {PDFDocument} from 'pdf-lib';

import {
  createSevenZipArchive,
  detectArchiveFormat,
  extractSevenZipArchive,
  sanitizeArchiveEntryPath,
} from '../src/engine/archiveExtras.ts';
import {
  buildTrackedOverlayFilter,
  computeAudioSyncOffset,
  syncMulticamTracks,
  trackTemplateInFrames,
} from '../src/engine/videoTrackSync.ts';
import {
  generateSelfSignedPkcs12,
  inspectPkcs12Certificate,
  signPdfWithPkcs12,
} from '../src/engine/pdfDigitalSign.ts';
import {
  LOCAL_AI_MODEL_CATALOG,
  validateModelDownloadUrl,
} from '../src/engine/localAiManager.ts';

test('CV-10: detectArchiveFormat identifies ZIP, RAR, and 7z by magic bytes and extension', () => {
  assert.equal(detectArchiveFormat('x.bin', new Uint8Array([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])), '7z');
  assert.equal(detectArchiveFormat('x.bin', new Uint8Array([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07])), 'rar');
  assert.equal(detectArchiveFormat('x.bin', new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00])), 'zip');
  assert.equal(detectArchiveFormat('backup.RAR'), 'rar');
  assert.equal(detectArchiveFormat('docs.7z'), '7z');
  assert.equal(detectArchiveFormat('archive.zip'), 'zip');
});

test('CV-10: sanitizeArchiveEntryPath blocks zip-slip traversal, absolute paths, drive letters, and null bytes', () => {
  assert.equal(sanitizeArchiveEntryPath('docs/report.pdf'), 'docs/report.pdf');
  assert.equal(sanitizeArchiveEntryPath('./nested\\photo.jpg'), 'nested/photo.jpg');
  assert.equal(sanitizeArchiveEntryPath('../etc/passwd'), null);
  assert.equal(sanitizeArchiveEntryPath('foo/../../bar.txt'), null);
  assert.equal(sanitizeArchiveEntryPath('/etc/passwd'), null);
  assert.equal(sanitizeArchiveEntryPath('C:\\Windows\\System32\\cmd.exe'), null);
  assert.equal(sanitizeArchiveEntryPath('safe\0evil.txt'), null);
});

test('CV-10: 7z-wasm creates and extracts a real .7z archive round-trip', async () => {
  const payload = new TextEncoder().encode('MorphMobile 7z round-trip verification payload!');
  const archive = await createSevenZipArchive([
    {name: 'notes/readme.txt', bytes: payload},
  ]);
  assert.equal(detectArchiveFormat('test.7z', archive), '7z');
  assert.ok(archive.byteLength > 32);

  const extracted = await extractSevenZipArchive(archive);
  assert.equal(extracted.format, '7z');
  assert.equal(extracted.entries.length, 1);
  assert.equal(new TextDecoder().decode(extracted.entries[0].bytes), 'MorphMobile 7z round-trip verification payload!');
});

test('VE-11: computeAudioSyncOffset and syncMulticamTracks recover exact synthetic camera delay', () => {
  const sr = 8000;
  const durSec = 4;
  const len = sr * durSec;
  const ref = new Float32Array(len);
  const delayed = new Float32Array(len);

  // Place distinct acoustic clap bursts in ref at 0.8s, 1.5s, 2.3s
  const writeBurst = (arr, centerSec, amp) => {
    const start = Math.round(centerSec * sr);
    const width = Math.round(0.06 * sr);
    for (let i = 0; i < width && start + i < arr.length; i++) {
      arr[start + i] = amp * Math.sin(i * 0.45) * Math.exp(-i / (width * 0.4));
    }
  };

  writeBurst(ref, 0.8, 0.9);
  writeBurst(ref, 1.5, 0.7);
  writeBurst(ref, 2.3, 1.0);

  // Target camera hears the exact same claps +0.50s later
  writeBurst(delayed, 1.3, 0.9);
  writeBurst(delayed, 2.0, 0.7);
  writeBurst(delayed, 2.8, 1.0);

  const sync = computeAudioSyncOffset(ref, delayed, sr, {maxLagSec: 2, envelopeHz: 100});
  assert.ok(Math.abs(sync.offsetSec - 0.5) <= 0.02, `Expected ~+0.50s, got ${sync.offsetSec}`);
  assert.equal(sync.direction, 'target_delayed');
  assert.ok(sync.confidence > 0.85, `Expected high correlation, got ${sync.confidence}`);

  const multi = syncMulticamTracks([
    {id: 'a', label: 'Cam A', pcm: ref, sampleRate: sr},
    {id: 'b', label: 'Cam B', pcm: delayed, sampleRate: sr},
  ]);
  assert.equal(multi.length, 2);
  assert.equal(multi[0].isReference, true);
  assert.ok(Math.abs(multi[1].offsetSec - 0.5) <= 0.02);
});

test('VE-12: trackTemplateInFrames tracks a moving textured patch and builds FFmpeg overlay filter', () => {
  const w = 80;
  const h = 60;
  const frames = [];
  for (let f = 0; f < 5; f++) {
    const luma = new Uint8Array(w * h).fill(25);
    const bx = 12 + f * 5;
    const by = 14 + f * 3;
    for (let py = 0; py < 12; py++) {
      for (let px = 0; px < 12; px++) {
        // Textured high-contrast target block
        luma[(by + py) * w + (bx + px)] = (px + py) % 2 === 0 ? 235 : 90;
      }
    }
    frames.push({timeSec: f * 0.5, width: w, height: h, luma});
  }

  const kfs = trackTemplateInFrames(
    frames,
    {x: 12 / w, y: 14 / h, w: 12 / w, h: 12 / h},
    {searchRadiusPx: 12}
  );
  assert.equal(kfs.length, 5);
  const last = kfs[4];
  assert.ok(Math.abs(last.x * w - 32) <= 1.5, `Expected x≈32, got ${last.x * w}`);
  assert.ok(Math.abs(last.y * h - 26) <= 1.5, `Expected y≈26, got ${last.y * h}`);
  assert.ok(last.confidence > 0.9);

  const filter = buildTrackedOverlayFilter(kfs, 1920, 1080);
  assert.ok(filter.startsWith("overlay=x='"));
  assert.ok(filter.includes("':y='"));
});

test('PDF-10 + PDF-03: PKCS#12 self-signed cert inspection, detached PKCS#7 PDF signing, and PDF/A-2b metadata', async () => {
  const p12Bytes = await generateSelfSignedPkcs12({
    commonName: 'Morph Test Signer',
    organization: 'Morph QA',
    password: 'test-password-123',
    validDays: 30,
  });
  assert.ok(p12Bytes.byteLength > 500);

  const info = await inspectPkcs12Certificate(p12Bytes, 'test-password-123');
  assert.equal(info.commonName, 'Morph Test Signer');
  assert.equal(info.hasPrivateKey, true);
  assert.ok(info.sha256Fingerprint.includes(':'));

  const doc = await PDFDocument.create();
  doc.addPage([400, 400]).drawText('Morph PKCS#7 Signature Test');
  const rawPdf = new Uint8Array(await doc.save());

  const signed = await signPdfWithPkcs12(rawPdf, p12Bytes, 'test-password-123', {
    reason: 'QA Verification',
    location: 'Istanbul',
    embedPdfA2b: true,
  });

  assert.equal(signed.pdfA2bEmbedded, true);
  assert.equal(signed.byteRange.length, 4);
  assert.ok(signed.signatureHexLength > 400);

  const ascii = new TextDecoder('latin1').decode(signed.signedPdfBytes);
  assert.ok(ascii.includes('/SubFilter /adbe.pkcs7.detached'));
  assert.match(ascii, new RegExp(`/ByteRange\\s*\\[\\s*${signed.byteRange.join('\\s+')}`));
  assert.ok(!ascii.includes('/**********'));
});

test('AI-01..05: Local AI model URL allowlist blocks insecure protocols, credentials, and untrusted hosts', () => {
  assert.equal(LOCAL_AI_MODEL_CATALOG.length, 4);
  for (const model of LOCAL_AI_MODEL_CATALOG) {
    assert.equal(validateModelDownloadUrl(model.downloadUrl).ok, true);
  }
  assert.equal(validateModelDownloadUrl('http://huggingface.co/model.onnx').ok, false);
  assert.equal(validateModelDownloadUrl('javascript:alert(1)').ok, false);
  assert.equal(validateModelDownloadUrl('https://evil.example.com/model.onnx').ok, false);
  assert.equal(validateModelDownloadUrl('https://user:pass@huggingface.co/model.onnx').ok, false);
});

test('Settings UI polish, System Guide/FAQ, and Global Search Experimental gating + Morph glyphs', () => {
  const settingsSrc = fs.readFileSync(path.resolve('src/components/SettingsScreen.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const guideSrc = fs.readFileSync(path.resolve('src/components/SystemGuideFaqPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const searchSrc = fs.readFileSync(path.resolve('src/components/GlobalSearchOverlay.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const cssSrc = fs.readFileSync(path.resolve('src/index.css'), 'utf8').replace(/\r\n/g, '\n');

  assert.ok(settingsSrc.includes("key: 'expSystemGuideFaq'"));
  assert.ok(settingsSrc.includes("key: 'expLocalAiModels'"));
  assert.ok(settingsSrc.includes("key: 'expGlobalSearch'"));
  assert.ok(settingsSrc.includes('settingId="experimental-quick-defaults"'));
  assert.ok(settingsSrc.includes('<SystemGuideFaqPanel lang={lang} />'));
  assert.ok(settingsSrc.includes('<LocalAiModelsPanel lang={lang} onShowToast={onShowToast} />'));
  assert.ok(guideSrc.includes('Özellikler'));
  assert.ok(guideSrc.includes('Sınırlar'));
  assert.ok(guideSrc.includes('FAQ_ROWS'));
  assert.ok(searchSrc.includes('MorphSearchGlyph'));
  assert.ok(!searchSrc.includes('Wrench'));
  assert.ok(appSrc.includes('prefs.expGlobalSearch'));
  assert.ok(!appSrc.includes("title: isTrLang ? 'Link İndirici Pro'"));
  assert.ok(!cssSrc.includes(':where(button, a, input, select, textarea, [tabindex]):focus-visible'));
});
