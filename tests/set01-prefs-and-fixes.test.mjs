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

const {
  BACKUP_SECRET_PREF_KEYS,
  exportSafePrefsForBackup,
  maskProxyUrlForBackup,
  validateImportedPrefsPatch,
} = await tsImport('../src/engine/prefsBackup.ts', import.meta.url);

const {selectExpiredTrashIds} = await tsImport('../src/engine/libraryDb.ts', import.meta.url);
const {normalizeUrlForDuplicateCheck} = await tsImport('../src/engine/downloadQueueStore.ts', import.meta.url);

test('SET-01 & Security: exportSafePrefsForBackup / validateImportedPrefsPatch round-trip and secret masking', () => {
  // Secret keys include dlProxyUrl and dlPoToken
  assert.ok(BACKUP_SECRET_PREF_KEYS.has('dlProxyUrl'));
  assert.ok(BACKUP_SECRET_PREF_KEYS.has('dlPoToken'));
  assert.ok(BACKUP_SECRET_PREF_KEYS.has('serverToken'));
  assert.ok(BACKUP_SECRET_PREF_KEYS.has('cobaltApiKey'));
  assert.ok(BACKUP_SECRET_PREF_KEYS.has('proDlDebridApiKey'));
  assert.ok(BACKUP_SECRET_PREF_KEYS.has('dlSiteHeaders'));

  // Proxy credential stripping
  assert.equal(maskProxyUrlForBackup('http://user:s3cr3t@proxy.example.com:8080/path'), 'http://proxy.example.com:8080');
  assert.equal(maskProxyUrlForBackup('socks5://admin:pw@1.2.3.4:1080'), 'socks5://1.2.3.4:1080');
  assert.equal(maskProxyUrlForBackup(''), '');

  // Round-trip all 17 previously dropped keys + secret exclusion + admin-only exclusion
  const samplePrefs = {
    theme: 'dark',
    preset: 'sunset',
    lang: 'tr',
    veUtilityDockAlign: 'center',
    proSuitesOrder: ['pdf_organize', 'audio_studio', 'image_pro'],
    proHiddenSuites: ['qr_studio'],
    proDlDefaultQuality: '1080p',
    proDlDefaultAudioQuality: 'mp3_320',
    proDlSponsorBlockCats: ['sponsor', 'intro'],
    proDlDefaultSubtitles: 'tr',
    proDlRangeConnections: 6,
    proDlQueueConcurrency: 3,
    proAudioDefaultEq: 'vocal_boost',
    proAudioEffectQueue: ['warm_tape', 'vocal_enhancer'],
    proAudioSilenceThresholdDb: -42,
    proImageDefaultFormat: 'webp',
    proImageDefaultQuality: 88,
    proImageDefaultTargetKb: 250,
    proImageBgTolerance: 18,
    proDlDebridProvider: 'realdebrid',
    // Existing SettingsScreen keys that AdminPanel previously lacked
    dlRateLimitKbps: 2048,
    ytDlpUpdateChannel: 'nightly',
    dlFilenameTemplate: '{title}-{id}',
    defaultFilenameTemplate: '{name}_morph',
    libraryAutoCleanDays: 14,
    trashRetentionDays: 21,
    dlScheduleStart: '01:00',
    dlScheduleEnd: '06:00',
    defaultOcrLang: 'tur+eng',
    qrDefaultEcc: 'H',
    veDefaultBitrateMbps: 12.5,
    veEncoderPreset: 'veryfast',
    // Secrets & dev/exp keys
    serverToken: 'tok_secret_123',
    cobaltApiKey: 'cob_secret_456',
    proDlDebridApiKey: 'deb_secret_789',
    dlSiteHeaders: 'example.com|Referer=https://x.test',
    dlPoToken: 'po_secret_abc',
    dlProxyUrl: 'http://alice:hunter2@proxy.internal:3128',
    devGlobalFontScale: 120,
    expGlobalSearch: true,
  };

  const exported = exportSafePrefsForBackup(samplePrefs);
  assert.equal(exported.serverToken, undefined);
  assert.equal(exported.cobaltApiKey, undefined);
  assert.equal(exported.proDlDebridApiKey, undefined);
  assert.equal(exported.dlSiteHeaders, undefined);
  assert.equal(exported.dlPoToken, undefined);
  assert.equal(exported.devGlobalFontScale, undefined);
  assert.equal(exported.expGlobalSearch, undefined);
  assert.equal(exported.dlProxyUrl, 'http://proxy.internal:3128');
  assert.ok(!String(exported.dlProxyUrl).includes('hunter2'));

  const restored = validateImportedPrefsPatch(exported, {includeAdminOnly: false});
  assert.ok(restored);
  assert.equal(restored.dlProxyUrl, undefined, 'user restore must not import dlProxyUrl');
  assert.equal(restored.dlPoToken, undefined);
  assert.equal(restored.veUtilityDockAlign, 'center');
  assert.deepEqual(restored.proSuitesOrder, ['pdf_organize', 'audio_studio', 'image_pro']);
  assert.deepEqual(restored.proHiddenSuites, ['qr_studio']);
  assert.equal(restored.proDlDefaultQuality, '1080p');
  assert.equal(restored.proDlDefaultAudioQuality, 'mp3_320');
  assert.deepEqual(restored.proDlSponsorBlockCats, ['sponsor', 'intro']);
  assert.equal(restored.proDlDefaultSubtitles, 'tr');
  assert.equal(restored.proDlRangeConnections, 6);
  assert.equal(restored.proDlQueueConcurrency, 3);
  assert.equal(restored.proAudioDefaultEq, 'vocal_boost');
  assert.deepEqual(restored.proAudioEffectQueue, ['warm_tape', 'vocal_enhancer']);
  assert.equal(restored.proAudioSilenceThresholdDb, -42);
  assert.equal(restored.proImageDefaultFormat, 'webp');
  assert.equal(restored.proImageDefaultQuality, 88);
  assert.equal(restored.proImageDefaultTargetKb, 250);
  assert.equal(restored.proImageBgTolerance, 18);
  assert.equal(restored.proDlDebridProvider, 'realdebrid');
  assert.equal(restored.dlRateLimitKbps, 2048);
  assert.equal(restored.ytDlpUpdateChannel, 'nightly');
  assert.equal(restored.trashRetentionDays, 21);
  assert.equal(restored.veEncoderPreset, 'veryfast');

  // Admin restore still allows admin-only fields via the single shared validator
  const adminRestored = validateImportedPrefsPatch(samplePrefs, {includeAdminOnly: true});
  assert.ok(adminRestored);
  assert.equal(adminRestored.devGlobalFontScale, 120);
  assert.equal(adminRestored.serverToken, 'tok_secret_123');
});

test('UX-03: selectExpiredTrashIds never purges starred trash items', () => {
  const now = 1_700_000_000_000;
  const old = now - 40 * 86_400_000;
  const fresh = now - 2 * 86_400_000;

  const items = [
    {id: 'expired_plain', deletedAt: old, starred: false},
    {id: 'expired_starred_flag', deletedAt: old, starred: true},
    {id: 'expired_starred_set', deletedAt: old, starred: false},
    {id: 'fresh_plain', deletedAt: fresh, starred: false},
  ];

  const expired = selectExpiredTrashIds(items, 14, now, new Set(['expired_starred_set']));
  assert.deepEqual(expired, ['expired_plain']);
});

test('DL-01 & Perf: dynamic queue consumption, normalized URL dedupe, and lazy App.tsx import', () => {
  assert.equal(
    normalizeUrlForDuplicateCheck('https://www.Example.com/file/?b=2&a=1#frag'),
    normalizeUrlForDuplicateCheck('https://example.com/file?a=1&b=2')
  );
  assert.equal(
    normalizeUrlForDuplicateCheck('https://youtu.be/dQw4w9WgXcQ?t=10'),
    normalizeUrlForDuplicateCheck('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=abc')
  );

  const dqs = readRepo('src/engine/downloadQueueStore.ts');
  assert.match(dqs, /const existingKeys = new Set\(state\.items\.map\(\(q\) => normalizeUrlForDuplicateCheck\(q\.url\)\)\)/);
  assert.match(dqs, /const claimNextItem = \(\): PersistentQueueItem \| null =>/);
  assert.doesNotMatch(dqs, /let cursor = 0;/);

  const app = readRepo('src/App.tsx');
  assert.doesNotMatch(app, /^import \{addQueueItems\} from '\.\/engine\/downloadQueueStore';/m);
  assert.match(app, /await import\('\.\/engine\/downloadQueueStore'\)/);
  assert.match(app, /Yıldızlı öğe korunur/);
});
