import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function readRepo(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8').replace(/\r\n/g, '\n');
}

test('S1-01/02/18/19/45: server.ts security & origin contracts', () => {
  const src = readRepo('server.ts');

  // S1-01: /api/idm-proxy sets CSP sandbox without allow-same-origin
  assert.match(
    src,
    /Content-Security-Policy['"],\s*['"]sandbox allow-scripts allow-forms allow-popups allow-presentation['"]/,
    'Missing CSP sandbox header on /api/idm-proxy'
  );
  assert.doesNotMatch(
    src,
    /sandbox[^'"]*allow-same-origin/,
    'CSP sandbox must never include allow-same-origin'
  );

  // S1-02: ffmpeg protocol_whitelist removes file & httpproxy, adds follow_redirects 0, pre-validates HLS playlist
  assert.match(
    src,
    /'-protocol_whitelist',\s*'http,https,tcp,tls,crypto'/,
    'ffmpeg protocol_whitelist must exclude file and httpproxy'
  );
  assert.match(src, /'-follow_redirects',\s*'0'/, 'ffmpeg must disable unchecked redirects');
  assert.match(src, /validateHlsPlaylistUris/, 'HLS playlist URIs must be pre-validated via assertSafeUrl');

  // S1-18: /api/sniff-page only forwards reqCookie to same-origin frames
  assert.match(
    src,
    /if\s*\(reqCookie\s*&&\s*targetParsed\.origin\s*===\s*parsed\.origin\)\s*hdrs\.Cookie\s*=\s*reqCookie/,
    'sniff-page must restrict reqCookie to same-origin'
  );

  // S1-19 (preserved per F-31 / Özel Talimat 17): isTrustedApiOrigin must NOT trust spoofable Host header; custom origins require APP_URL or MORPH_ALLOWED_ORIGINS
  assert.doesNotMatch(
    src,
    /originHost\s*===\s*requestHost/,
    'isTrustedApiOrigin must never trust spoofable req.get("host") header'
  );

  // S1-45: X-Forwarded-Host / Proto only trusted when trustProxyHops > 0
  assert.match(
    src,
    /trustProxyHops > 0\s*\?\s*String\(req\.headers\['x-forwarded-host'\]/,
    'x-forwarded-host must only be trusted when trustProxyHops > 0'
  );
});

test('S1-17/S1-61: build-apk.yml release guards and channel derivation', () => {
  const yml = readRepo('.github/workflows/build-apk.yml');

  // S1-17: release publish & public sync gated to main or v* tags
  assert.match(
    yml,
    /- name: Publish GitHub Release\s*\n\s*if:\s*github\.ref == 'refs\/heads\/main' \|\| startsWith\(github\.ref, 'refs\/tags\/v'\)/
  );
  assert.match(
    yml,
    /- name: Sync public showcase docs[^\n]*\n\s*if:\s*steps\.public_repo\.outputs\.enabled == 'true' && \(github\.ref == 'refs\/heads\/main' \|\| startsWith\(github\.ref, 'refs\/tags\/v'\)\)/
  );
  assert.match(
    yml,
    /- name: Publish Public GitHub Release[^\n]*\n\s*if:\s*steps\.public_repo\.outputs\.enabled == 'true' && \(github\.ref == 'refs\/heads\/main' \|\| startsWith\(github\.ref, 'refs\/tags\/v'\)\)/
  );

  // S1-61: CHANNEL derived from is_pre and no unused PRERELEASE output
  assert.match(yml, /IS_PRE=true[\s\S]*CHANNEL="Beta"/);
  assert.doesNotMatch(yml, /echo "prerelease=/);
});

test('S1-43/S1-62: MorphEnginesPlugin.java AndroidKeyStore v2 randomized IV & invalidation recovery', () => {
  const java = readRepo('scripts/android-plugin/MorphEnginesPlugin.java');

  assert.match(java, /VAULT_KEY_ALIAS_V2 = "morph_vault_aes_v2"/);
  assert.match(java, /\.setRandomizedEncryptionRequired\(true\)/);
  assert.match(java, /byte\[\] iv = cipher\.getIV\(\);/);
  assert.match(java, /getLegacyVaultSecretKeyV1\(\)/);
  assert.match(java, /keyStore\.deleteEntry\(alias\)/);
  assert.match(java, /catch \(KeyPermanentlyInvalidatedException err\)/);
});

test('S1-14/S1-38/S1-42/S1-44/S1-59 + Feature #4: Library, IDB, Trash & Simple Mode contracts', () => {
  const libDb = readRepo('src/engine/libraryDb.ts');
  const smartDrawer = readRepo('src/components/LibrarySmartDrawer.tsx');
  const app = readRepo('src/App.tsx');
  const rangeDl = readRepo('src/engine/rangeChunkDownloader.ts');
  const settings = readRepo('src/components/SettingsScreen.tsx');

  // S1-38: libraryDb closes connections via withDb, handles tx.onabort, supports skipPreviewUrl
  assert.match(libDb, /async function withDb<T>/);
  assert.match(libDb, /db\.close\(\)/);
  assert.match(libDb, /options\?: \{skipPreviewUrl\?: boolean\}/);
  assert.match(libDb, /export async function restoreAllTrashedItems\(\)/);
  assert.match(rangeDl, /tx\.onabort = \(\) => resolve\(\)/);
  assert.match(rangeDl, /tx\.onabort = finish/);

  // S1-14: Duplicate scan filters blob.size > 0 and uses native streaming hash for disk-backed items
  assert.match(smartDrawer, /it\.blob && it\.blob\.size > 0 && it\.size > 0/);
  assert.match(smartDrawer, /hashNativeFileStreaming/);

  // S1-44 + Feature #4: manual delete -> softDeleteExportItem, dynamic retentionDays, Restore All button
  assert.match(app, /softDeleteExportItem\(id\)/);
  assert.match(app, /trashRetentionDays=\{prefs\.trashRetentionDays \?\? 14\}/);
  assert.match(smartDrawer, /Tümünü Geri Yükle/);
  assert.match(smartDrawer, /Restore All/);
  assert.match(smartDrawer, /restoreAllTrashedItems/);

  // S1-59: LibrarySmartDrawer modal dismiss + focusTrap + aria-label
  assert.match(smartDrawer, /useModalFocusTrap\(dialogRef, open\)/);
  assert.match(smartDrawer, /e\.key === 'Escape'/);
  assert.match(smartDrawer, /aria-label=\{isTr \? `\$\{alb\.name\} albümünü sil` : `Delete album \$\{alb\.name\}`\}/);

  // S1-42: Simple Mode gates expGlobalSearch in all 3 places
  assert.match(app, /if \(!prefs\.expGlobalSearch \|\| prefs\.simpleMode\) return;/);
  assert.match(app, /\{prefs\.expGlobalSearch && !isSimpleMode && \(/);
  assert.match(app, /\{prefs\.expGlobalSearch && !isSimpleMode && showGlobalSearch && \(/);

  // S1-60: SettingsScreen experimental reset includes expSystemGuideFaq & expLocalAiModels
  assert.match(settings, /prefs\.expSystemGuideFaq \|\|\s*\n\s*prefs\.expLocalAiModels/);
  assert.match(settings, /expSystemGuideFaq: false,\s*\n\s*expLocalAiModels: false,/);
});

test('S1-15/S1-16/S1-39/S1-40/S1-41/S1-59: Downloader, Cookie Vault, Queue Store & APK SHA-256', () => {
  const vault = readRepo('src/engine/cookieVault.ts');
  const dlPro = readRepo('src/components/LinkDownloaderPro.tsx');
  const proTab = readRepo('src/components/SettingsProTab.tsx');
  const term = readRepo('src/components/MorphTerminalModal.tsx');
  const qStore = readRepo('src/engine/downloadQueueStore.ts');
  const dlEngine = readRepo('src/engine/linkDownloader.ts');
  const extras = readRepo('src/components/DownloaderExtrasDrawer.tsx');
  const updater = readRepo('src/engine/githubUpdater.ts');

  // S1-15: Unified async Cookie Vault bridge wired in LinkDownloaderPro & SettingsProTab
  assert.match(vault, /export async function loadCookieVaultRaw/);
  assert.match(vault, /export async function saveCookieVaultRaw/);
  assert.match(dlPro, /loadCookieVaultRaw/);
  assert.match(dlPro, /saveCookieVaultRaw\(cookieText\)/);
  assert.match(proTab, /loadCookieVaultRaw/);
  assert.match(proTab, /saveCookieVaultRaw\(cookieDraft\)/);

  // S1-16: APK updater verifies SHA-256 digest before marking verified/installing
  assert.match(updater, /export async function verifyApkDigest/);
  assert.match(updater, /apkIntegrityStatus: 'unverified'/);
  assert.match(updater, /APK SHA-256 bütünlük doğrulaması başarısız oldu/);

  // S1-39: matchSiteHeaders applied in linkDownloader.ts
  assert.match(dlEngine, /resolveCustomSiteHeaders/);
  assert.match(dlEngine, /matchSiteHeaders\(parsed as SiteHeaderRule\[\], targetUrl\)/);

  // S1-40: verified resume passes resumeHashKey via setPendingDownloadRuntimeHints
  assert.match(dlPro, /setPendingDownloadRuntimeHints\(freshUrl, \{resumeHashKey: part\.hashKey\}\)/);

  // S1-41: mirrorUrls persisted and SettingsProTab / MorphTerminalModal use downloadQueueStore
  assert.match(qStore, /mirrorUrls: it\.mirrorUrls/);
  assert.match(proTab, /clearPersistentQueue\(\)/);
  assert.match(proTab, /removePersistentQueueItem\(id\)/);
  assert.match(term, /addQueueItems\(/);
  assert.match(term, /clearPersistentQueue\(\)/);

  // S1-59: DownloaderExtrasDrawer modal dismiss, focusTrap, aria-labels & EN placeholder
  assert.match(extras, /useModalFocusTrap\(dialogRef, open\)/);
  assert.match(extras, /e\.key === 'Escape'/);
  assert.match(extras, /User-Agent \(optional\)/);
  assert.match(extras, /Remove mirror URL/);
  assert.match(extras, /Add mirror URL/);
});
