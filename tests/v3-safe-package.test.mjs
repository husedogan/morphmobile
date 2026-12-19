import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {tsImport} from 'tsx/esm/api';

const {mimeFromExt} = await tsImport('../src/data/models.ts', import.meta.url);
const {estimateSizeByQuality, isSupportedMediaUrl} = await tsImport(
  '../src/engine/linkMetadata.ts',
  import.meta.url
);
const {getDebridOnlyHostName} = await tsImport(
  '../src/engine/linkDownloader.ts',
  import.meta.url
);

const root = process.cwd();
const readSrc = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('P1-1: mimeFromExt resolves avif, heic, heif, m4v, aac, m3u8, mpd, tsv, and archive/office extensions', () => {
  assert.equal(mimeFromExt('avif'), 'image/avif');
  assert.equal(mimeFromExt('heic'), 'image/heic');
  assert.equal(mimeFromExt('heif'), 'image/heic');
  assert.equal(mimeFromExt('m4v'), 'video/x-m4v');
  assert.equal(mimeFromExt('aac'), 'audio/aac');
  assert.equal(mimeFromExt('m3u8'), 'application/vnd.apple.mpegurl');
  assert.equal(mimeFromExt('mpd'), 'application/dash+xml');
  assert.equal(mimeFromExt('tsv'), 'text/tab-separated-values;charset=utf-8');
  assert.equal(mimeFromExt('rar'), 'application/vnd.rar');
  assert.equal(mimeFromExt('7z'), 'application/x-7z-compressed');
  assert.equal(mimeFromExt('epub'), 'application/epub+zip');
  assert.equal(mimeFromExt('unknown_xyz'), 'application/octet-stream');
});

test('P1-2: isSupportedMediaUrl recognizes cloud hosts alongside social/direct links and rejects generic pages', () => {
  assert.equal(isSupportedMediaUrl('https://pixeldrain.com/u/abc12345'), true);
  assert.equal(isSupportedMediaUrl('https://gofile.io/d/xyz987'), true);
  assert.equal(isSupportedMediaUrl('https://drive.google.com/file/d/123/view'), true);
  assert.equal(isSupportedMediaUrl('https://www.dropbox.com/s/abc/file.zip'), true);
  assert.equal(isSupportedMediaUrl('https://www.mediafire.com/file/abc/test.pdf/file'), true);
  assert.equal(isSupportedMediaUrl('https://disk.yandex.ru/d/abcdef'), true);
  assert.equal(isSupportedMediaUrl('https://buzzheavier.com/f/abc123'), true);
  assert.equal(isSupportedMediaUrl('https://mega.nz/file/abc#key'), true);
  assert.equal(isSupportedMediaUrl('https://rapidgator.net/file/123/a.zip.html'), true);
  assert.equal(isSupportedMediaUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), true);
  assert.equal(isSupportedMediaUrl('https://cdn.example.com/clip.mp4'), true);

  assert.equal(isSupportedMediaUrl('https://example.com/about'), false);
  assert.equal(isSupportedMediaUrl('not a url'), false);
});

test('P2: estimateSizeByQuality ranks best above 1080p instead of falling back to 3200 kbps', () => {
  const s1080 = estimateSizeByQuality('1080p', 60);
  const sBest = estimateSizeByQuality('best', 60);
  assert.ok(sBest > s1080, `Expected best (${sBest}) > 1080p (${s1080})`);
});

test('P0-2: getDebridOnlyHostName identifies MEGA, Rapidgator, Turbobit, and Nitroflare cleanly', () => {
  assert.equal(getDebridOnlyHostName('https://mega.nz/file/abc#xyz'), 'MEGA');
  assert.equal(getDebridOnlyHostName('https://rapidgator.net/file/12345/archive.zip.html'), 'Rapidgator');
  assert.equal(getDebridOnlyHostName('https://rg.to/file/12345/archive.zip.html'), 'Rapidgator');
  assert.equal(getDebridOnlyHostName('https://turbobit.net/abc123.html'), 'Turbobit');
  assert.equal(getDebridOnlyHostName('https://nitroflare.com/view/ABC123/file.rar'), 'Nitroflare');

  assert.equal(getDebridOnlyHostName('https://pixeldrain.com/u/abc123'), null);
  assert.equal(getDebridOnlyHostName('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), null);
});

test('P0-1 safe middle ground & dead-code cleanup: handleRunServer runs strictly on-device, submitServerJob & Uploading removed', async () => {
  const appSrc = readSrc('src/App.tsx');
  const serverApi = await tsImport('../src/engine/serverApi.ts', import.meta.url);
  const i18nSrc = readSrc('src/data/i18n.ts');

  const runServerStart = appSrc.indexOf('const handleRunServer = useCallback(');
  const runLinkStart = appSrc.indexOf('const handleRunLink = useCallback(', runServerStart);
  assert.ok(runServerStart > 0 && runLinkStart > runServerStart, 'handleRunServer block should be locatable');
  const handleRunServerBody = appSrc.slice(runServerStart, runLinkStart);

  // Structural & runtime proof that handleRunServer never branches to an external server
  assert.equal(handleRunServerBody.includes('serverReady'), false, 'handleRunServer must not branch on serverReady');
  assert.equal(handleRunServerBody.includes('submitServerJob'), false, 'handleRunServer must not call submitServerJob');
  assert.equal(
    handleRunServerBody.includes('pollAndFinishServerJob'),
    false,
    'handleRunServer must not poll server jobs'
  );
  assert.equal(
    handleRunServerBody.includes('activeServerJobIdRef'),
    false,
    'handleRunServer must not touch activeServerJobIdRef'
  );
  assert.ok(
    handleRunServerBody.includes('runEmbeddedMediaTool('),
    'handleRunServer must unconditionally execute runEmbeddedMediaTool on-device'
  );

  // Optional external yt-dlp link server remains preserved in handleRunLink
  assert.equal(appSrc.includes('submitServerJob('), false, 'App.tsx must not reference submitServerJob');
  assert.equal(
    appSrc.includes('submitServerUrl('),
    true,
    'handleRunLink must preserve optional external yt-dlp server support'
  );

  // Dead export & dead i18n key stay removed
  assert.equal('submitServerJob' in serverApi, false, 'dead submitServerJob export must stay removed');
  assert.equal(typeof serverApi.submitServerUrl, 'function', 'submitServerUrl export must stay active');
  assert.equal(/^\s*Uploading:\s*\{/m.test(i18nSrc), false, 'dead Uploading i18n key must stay removed');
});

test('P1-4 & safety contracts: audio_fade/reverse/bleep preserve audio ext without altering risky video codec/snapshot flags', () => {
  const ffSrc = readSrc('src/engine/ffmpegOps.ts');

  const fadeIdx = ffSrc.indexOf("case 'audio_fade':");
  const reverseIdx = ffSrc.indexOf("case 'audio_reverse':");
  const bleepIdx = ffSrc.indexOf("case 'audio_bleep':");
  assert.ok(fadeIdx > 0 && reverseIdx > fadeIdx && bleepIdx > reverseIdx);

  const fadeBlock = ffSrc.slice(fadeIdx, reverseIdx);
  const reverseBlock = ffSrc.slice(reverseIdx, ffSrc.indexOf("case 'audio_channels':", reverseIdx));
  const bleepBlock = ffSrc.slice(bleepIdx, ffSrc.indexOf("case 'convert':", bleepIdx));

  for (const [name, block] of [
    ['audio_fade', fadeBlock],
    ['audio_reverse', reverseBlock],
    ['audio_bleep', bleepBlock],
  ]) {
    assert.ok(block.includes('resolveAudioOutExt(curExt)'), `${name} should use resolveAudioOutExt`);
    assert.ok(block.includes('buildAudioEncodeArgs('), `${name} should use buildAudioEncodeArgs`);
  }

  // P1-3: audio_bleep stays mute-range (no forced sine tone)
  assert.equal(bleepBlock.includes('sine='), false);
  // P1-6: video_snapshots keeps multi-file WASM listDir flow (must not be routed through fixed-output execSingle)
  const snapIdx = ffSrc.indexOf("if (toolId === 'video_snapshots')");
  assert.ok(snapIdx > 0);
  const snapBlock = ffSrc.slice(snapIdx, snapIdx + 1600);
  assert.ok(snapBlock.includes('frame_%03d.') && snapBlock.includes("ffmpeg.listDir('/')"));
  // P1-7: libvpx (VP8) keeps safe -b:v 1M (must not break VP8 with -b:v 0)
  const ffNorm = ffSrc.replace(/\r\n/g, '\n');
  assert.ok(ffNorm.includes("'libvpx',\n            '-b:v',\n            '1M',"));
  // P1-8: default convert/compress video preset stays ultrafast
  assert.ok(ffSrc.includes("const preset = options.preset || 'ultrafast';"));
});
