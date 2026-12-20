import assert from 'node:assert/strict';
import test from 'node:test';
import JSZip from 'jszip';
import {tsImport} from 'tsx/esm/api';

const {validateResumeTarget} = await tsImport('../src/engine/resumeValidator.ts', import.meta.url);
const {
  buildCookieHeaderForUrl,
  cookiesForHost,
  cookiesToNetscape,
  parseNetscapeCookies,
  removeCookiesForDomain,
  summarizeCookieDomains,
} = await tsImport('../src/engine/cookieVault.ts', import.meta.url);
const {
  expandUrlPattern,
  isWithinScheduleWindow,
  matchSiteHeaders,
  sanitizeCustomSiteHeaders,
} = await tsImport('../src/engine/urlBatchGenerator.ts', import.meta.url);
const {convertSubtitles, parseSubtitles, shiftCues, splitCuesByMaxChars} = await tsImport(
  '../src/engine/subtitleToolkit.ts',
  import.meta.url
);
const {convertStructuredData} = await tsImport('../src/engine/dataConvert.ts', import.meta.url);
const {
  applyCloneStamp,
  applyLocalAutoEnhance,
  applySpotHealBrush,
  upscaleAndSharpenBuffer,
} = await tsImport('../src/engine/imageEnhanceOps.ts', import.meta.url);
const {
  KINETIC_CAPTION_PRESETS,
  PROCEDURAL_SFX_LIBRARY,
  buildAvSyncShiftArgs,
  buildBeatCutPoints,
  buildBgFillFilter,
  buildDuckingVolumeFilter,
  buildKineticAssScript,
  buildLosslessTrimArgs,
  buildSlideshowTimelineSpec,
  buildSmoothedReframeKeyframes,
  computeDuckingEnvelope,
  encodeMonoPcmToWav,
  synthesizeSfxPcm,
} = await tsImport('../src/engine/videoMediaExtras.ts', import.meta.url);
const {
  buildAudioConvertArgs,
  buildLoudnormPass2Args,
  computeSpectrumBands,
  detectAudioClipping,
  parseLoudnormStats,
} = await tsImport('../src/engine/audioExtras.ts', import.meta.url);
const {
  countDocumentStats,
  estimatePasswordStrength,
  extractOrderedPptxSlides,
  findReplaceText,
  generateBatchQrZip,
  packMultiFileMorphLock,
  scanPrivacyMetadata,
  unpackMultiFileMorphLock,
} = await tsImport('../src/engine/docOfficeExtras.ts', import.meta.url);

function makeMockResp(status, headersObj = {}, bodyBytes = new Uint8Array()) {
  const map = new Map(Object.entries(headersObj).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: {get: (k) => map.get(k.toLowerCase()) ?? null},
    arrayBuffer: async () => bodyBytes.buffer.slice(bodyBytes.byteOffset, bodyBytes.byteOffset + bodyBytes.byteLength),
  };
}

test('DL-07: validateResumeTarget enforces Range, size, strong ETag, weak ETag + 64KB byte match, and 410 expiry', async () => {
  const sample = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
  const meta = {
    url: 'https://old.example/file.bin',
    fileName: 'file.bin',
    totalBytes: 1000,
    downloadedBytes: 500,
    etag: '"abc123"',
    first64kBytes: sample,
  };

  // 1. Expired 410
  const expired = await validateResumeTarget('https://new.example/file.bin', meta, {
    fetchImpl: async () => makeMockResp(410),
  });
  assert.equal(expired.canResume, false);
  assert.equal(expired.code, 'EXPIRED_LINK');

  // 2. Size mismatch blocked
  const badSize = await validateResumeTarget('https://new.example/file.bin', meta, {
    fetchImpl: async () => makeMockResp(200, {'accept-ranges': 'bytes', 'content-length': '999', etag: '"abc123"'}),
  });
  assert.equal(badSize.canResume, false);
  assert.equal(badSize.code, 'SIZE_MISMATCH');

  // 3. Strong ETag mismatch blocked
  const badEtag = await validateResumeTarget('https://new.example/file.bin', meta, {
    fetchImpl: async () => makeMockResp(200, {'accept-ranges': 'bytes', 'content-length': '1000', etag: '"different"'}),
  });
  assert.equal(badEtag.canResume, false);
  assert.equal(badEtag.code, 'ETAG_MISMATCH');

  // 4. Byte mismatch blocked even if size matches
  const badBytes = await validateResumeTarget('https://new.example/file.bin', meta, {
    fetchImpl: async (_u, init) => {
      if (init?.method === 'HEAD') {
        return makeMockResp(200, {'accept-ranges': 'bytes', 'content-length': '1000', etag: 'W/"weak"'});
      }
      return makeMockResp(206, {'content-range': 'bytes 0-7/1000'}, new Uint8Array([9, 9, 9, 9, 9, 9, 9, 9]));
    },
  });
  assert.equal(badBytes.canResume, false);
  assert.equal(badBytes.code, 'BYTE_MISMATCH');

  // 5. Full valid match passes
  const good = await validateResumeTarget('https://new.example/file.bin', meta, {
    fetchImpl: async (_u, init) => {
      if (init?.method === 'HEAD') {
        return makeMockResp(200, {'accept-ranges': 'bytes', 'content-length': '1000', etag: 'W/"weak"'});
      }
      return makeMockResp(206, {'content-range': 'bytes 0-7/1000'}, sample);
    },
  });
  assert.equal(good.canResume, true);
  assert.equal(good.byteVerified, true);
});

test('DL-07 Cookie Vault: Netscape parse/serialize round-trip and host/expiry filtering', () => {
  const future = Math.floor(Date.now() / 1000) + 7200;
  const past = Math.floor(Date.now() / 1000) - 7200;
  const raw = [
    '# Netscape HTTP Cookie File',
    `.youtube.com\tTRUE\t/\tTRUE\t${future}\tSID\tabc123`,
    `.youtube.com\tTRUE\t/\tTRUE\t${past}\tEXPIRED\told`,
    `#HttpOnly_.vimeo.com\tTRUE\t/\tTRUE\t${future}\tVUID\txyz`,
  ].join('\n');

  const parsed = parseNetscapeCookies(raw);
  assert.equal(parsed.length, 3);
  const yt = cookiesForHost(parsed, 'https://www.youtube.com/watch?v=1');
  assert.equal(yt.length, 1);
  assert.equal(buildCookieHeaderForUrl(parsed, 'https://m.youtube.com'), 'SID=abc123');
  assert.equal(summarizeCookieDomains(parsed).length, 2);

  const removed = removeCookiesForDomain(parsed, 'youtube.com');
  assert.equal(removed.length, 1);
  const roundTrip = parseNetscapeCookies(cookiesToNetscape(removed));
  assert.equal(roundTrip[0].name, 'VUID');
  assert.equal(roundTrip[0].httpOnly, true);
});

test('DL-02/03/06: schedule window, URL pattern expansion, and custom site header sanitization', () => {
  assert.equal(isWithinScheduleWindow('01:00', '07:00', new Date('2026-01-01T03:30:00')), true);
  assert.equal(isWithinScheduleWindow('01:00', '07:00', new Date('2026-01-01T14:00:00')), false);
  assert.equal(isWithinScheduleWindow('23:00', '06:00', new Date('2026-01-01T02:00:00')), true);

  const urls = expandUrlPattern('https://cdn.site/ep_[001-003]_{720p,1080p}.mp4');
  assert.equal(urls.length, 6);
  assert.equal(urls[0], 'https://cdn.site/ep_001_720p.mp4');
  assert.equal(urls[5], 'https://cdn.site/ep_003_1080p.mp4');

  const clean = sanitizeCustomSiteHeaders({
    Host: 'evil.com',
    Cookie: 'secret=1',
    Authorization: 'Bearer xxx',
    Referer: 'https://good.example',
    'Accept-Language': 'tr-TR',
  });
  assert.deepEqual(clean, {Referer: 'https://good.example', 'Accept-Language': 'tr-TR'});
  const matched = matchSiteHeaders([{domain: 'good.example', headers: clean}], 'https://sub.good.example/x');
  assert.equal(matched.Referer, 'https://good.example');
});

test('CV-01: subtitle toolkit converts SRT -> VTT -> ASS -> SBV and shifts timestamps', () => {
  const srt = `1\n00:00:01,000 --> 00:00:03,500\nMerhaba Morph\n\n2\n00:00:04,000 --> 00:00:06,000\nİkinci satır test metni`;
  const vtt = convertSubtitles(srt, 'vtt', {shiftMs: 500});
  assert.ok(vtt.output.startsWith('WEBVTT'));
  assert.ok(vtt.output.includes('00:00:01.500 --> 00:00:04.000'));

  const ass = convertSubtitles(vtt.output, 'ass');
  assert.ok(ass.output.includes('[Events]'));
  const sbv = convertSubtitles(ass.output, 'sbv');
  const reparsed = parseSubtitles(sbv.output, 'sbv');
  assert.equal(reparsed.length, 2);
  assert.equal(shiftCues(reparsed, -2000)[0].startMs, 0);
  assert.ok(splitCuesByMaxChars(reparsed, 14)[1].text.includes('\n'));
});

test('CV-04: JSON <-> CSV <-> XML <-> YAML round-trips cleanly', () => {
  const json = JSON.stringify([
    {name: 'Alice', score: 95},
    {name: 'Bob', score: 88},
  ]);
  const csv = convertStructuredData(json, 'json', 'csv');
  assert.ok(csv.includes('name,score'));
  const backFromCsv = JSON.parse(convertStructuredData(csv, 'csv', 'json'));
  assert.equal(backFromCsv[0].name, 'Alice');

  const xml = convertStructuredData(json, 'json', 'xml');
  const backFromXml = JSON.parse(convertStructuredData(xml, 'xml', 'json'));
  assert.equal(backFromXml[1].score, 88);

  const yaml = convertStructuredData(json, 'json', 'yaml');
  const backFromYaml = JSON.parse(convertStructuredData(yaml, 'yaml', 'json'));
  assert.equal(backFromYaml.length, 2);
  assert.equal(backFromYaml[0].name, 'Alice');
});

test('AI-04/05/06: local auto-enhance, clone stamp, spot heal, and 2x upscale with 4096px cap', () => {
  const w = 16;
  const h = 16;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = 80 + (i % 40);
    data[i * 4 + 1] = 70 + (i % 30);
    data[i * 4 + 2] = 60 + (i % 20);
    data[i * 4 + 3] = 255;
  }
  const enhanced = applyLocalAutoEnhance({width: w, height: h, data});
  assert.equal(enhanced.buffer.data.length, data.length);
  assert.ok(enhanced.highClip > enhanced.lowClip);

  const cloned = applyCloneStamp({width: w, height: h, data}, 4, 4, 10, 10, 3);
  assert.equal(cloned.width, w);

  const healed = applySpotHealBrush({width: w, height: h, data}, 8, 8, 3, 6);
  assert.equal(healed.height, h);

  const up = upscaleAndSharpenBuffer({width: w, height: h, data}, {scale: 2, maxEdge: 24});
  assert.equal(up.buffer.width, 24);
  assert.equal(up.clamped, true);
});

test('VE-01/02/04/06/07/13/14 & N-01/02: video/audio creation helpers', () => {
  assert.equal(KINETIC_CAPTION_PRESETS.length, 12);
  assert.equal(PROCEDURAL_SFX_LIBRARY.length, 15);

  const ass = buildKineticAssScript([{id: 1, startMs: 0, endMs: 1200, text: 'Hello'}], 'hormozi_pop');
  assert.ok(ass.includes('Style: Kinetic'));

  const pcm = synthesizeSfxPcm('pop', 8000);
  const wav = encodeMonoPcmToWav(pcm, 8000);
  assert.equal(new TextDecoder().decode(wav.subarray(0, 4)), 'RIFF');

  const kf = buildSmoothedReframeKeyframes([
    {timeSec: 0, width: 4, height: 4, luma: new Uint8Array(16).fill(10)},
    {timeSec: 1, width: 4, height: 4, luma: new Uint8Array([10, 10, 10, 200, 10, 10, 10, 200, 10, 10, 10, 200, 10, 10, 10, 200])},
  ]);
  assert.equal(kf.length, 2);

  // Beat + ducking
  const sr = 4000;
  const voice = new Float32Array(sr * 2);
  for (let i = 0; i < sr; i++) voice[i] = Math.sin((2 * Math.PI * 200 * i) / sr) * 0.5;
  const duck = computeDuckingEnvelope(voice, sr);
  assert.ok(duck.length >= 1);
  assert.ok(buildDuckingVolumeFilter(duck).includes('between(t,'));
  assert.ok(Array.isArray(buildBeatCutPoints(voice, sr)));

  assert.equal(buildSlideshowTimelineSpec(3, {perPhotoSec: 3, transitionSec: 0.5}).clips.length, 3);
  assert.ok(buildBgFillFilter(1080, 1920, 'blur').includes('boxblur'));
  assert.ok(buildLosslessTrimArgs('in.mp4', 'out.mp4', 2, 10).includes('copy'));
  assert.ok(buildAvSyncShiftArgs('in.mp4', 'out.mp4', 250).includes('-itsoffset'));
});

test('CV-02/08 & N-07: FLAC/Opus/ALAC args, two-pass LUFS parsing, clipping & spectrum analyzer', () => {
  assert.ok(buildAudioConvertArgs('in.wav', 'out.flac', 'flac').includes('flac'));
  assert.ok(buildAudioConvertArgs('in.wav', 'out.ogg', 'opus').includes('libopus'));
  assert.ok(buildAudioConvertArgs('in.wav', 'out.m4a', 'alac').includes('alac'));

  const stats = parseLoudnormStats(
    'stderr log\n{"input_i":"-18.2","input_tp":"-2.1","input_lra":"6.4","input_thresh":"-28.5","target_offset":"0.4"}'
  );
  assert.equal(stats?.input_i, '-18.2');
  const p2 = buildLoudnormPass2Args('in.wav', 'out.wav', 'youtube_spotify', stats);
  assert.ok(p2.join(' ').includes('linear=true'));

  const clipPcm = new Float32Array([0.1, 0.2, 0.995, 1.0, 0.999, 0.1]);
  const health = detectAudioClipping(clipPcm, 1000);
  assert.equal(health.hasClipping, true);
  assert.equal(health.clippedSampleCount, 3);
  assert.equal(computeSpectrumBands(new Float32Array(128).fill(0.5), 16).length, 16);
});

test('OF-01/03/04 & N-03/05/06: find/replace, ordered PPTX, privacy scan, MorphLock AES-256-GCM, batch QR ZIP', async () => {
  const rep = findReplaceText('Morph is fast. morph works offline.', 'morph', 'MORPH');
  assert.equal(rep.matchCount, 2);
  assert.equal(rep.output, 'MORPH is fast. MORPH works offline.');
  assert.equal(countDocumentStats('one two\nthree').words, 3);

  // Ordered PPTX test
  const pptxZip = new JSZip();
  pptxZip.file(
    'ppt/presentation.xml',
    `<p:presentation><p:sldIdLst><p:sldId id="256" r:id="rId2"/><p:sldId id="257" r:id="rId1"/></p:sldIdLst></p:presentation>`
  );
  pptxZip.file(
    'ppt/_rels/presentation.xml.rels',
    `<Relationships><Relationship Id="rId1" Target="slides/slide1.xml"/><Relationship Id="rId2" Target="slides/slide2.xml"/></Relationships>`
  );
  pptxZip.file('ppt/slides/slide1.xml', `<p:sld><a:p><a:t>Second Shown</a:t></a:p></p:sld>`);
  pptxZip.file('ppt/slides/slide2.xml', `<p:sld><a:p><a:t>First Shown</a:t></a:p></p:sld>`);
  const slides = await extractOrderedPptxSlides(await pptxZip.generateAsync({type: 'uint8array'}));
  assert.equal(slides.length, 2);
  assert.equal(slides[0].title, 'First Shown');
  assert.equal(slides[1].title, 'Second Shown');

  // Privacy scan on JPEG EXIF+GPS marker
  const fakeJpg = new Uint8Array([0xff, 0xd8, ...new TextEncoder().encode('Exif\0\0GPSInfo')]);
  const priv = await scanPrivacyMetadata(fakeJpg, 'photo.jpg');
  assert.equal(priv.riskLevel, 'high');

  // Password strength + MorphLock round-trip
  assert.equal(estimatePasswordStrength('123').score, 1);
  assert.equal(estimatePasswordStrength('Str0ng!Morph#2026').score, 4);
  const locked = await packMultiFileMorphLock(
    [{name: 'secret.txt', bytes: new TextEncoder().encode('top secret')}],
    'MorphPass#2026'
  );
  const unpacked = await unpackMultiFileMorphLock(locked, 'MorphPass#2026');
  assert.equal(unpacked.length, 1);
  assert.equal(new TextDecoder().decode(unpacked[0].bytes), 'top secret');

  // Batch QR ZIP
  const qr = await generateBatchQrZip([
    {label: 'Site', payload: 'https://example.com'},
    {label: 'Mail', payload: 'mailto:test@example.com'},
  ]);
  assert.equal(qr.count, 2);
  const qrZip = await JSZip.loadAsync(qr.zipBytes);
  assert.ok(qrZip.file('manifest.csv'));
});
