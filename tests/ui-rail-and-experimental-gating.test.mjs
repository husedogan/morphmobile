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

const {PREF_BOOL_KEYS} = await tsImport('../src/data/models.ts', import.meta.url);
const {DEFAULT_PREFS} = await tsImport('../src/engine/libraryDb.ts', import.meta.url);

test('UI Modernization: OptionPills uses Hizlandirici-style single-row segmented or horizontal scroll rail', () => {
  const tf = readRepo('src/components/ToolFlow.tsx');
  assert.match(tf, /const OptionPills:/);
  assert.match(tf, /fitsEqualGrid/);
  assert.match(tf, /no-scrollbar flex flex-nowrap items-center gap-1 overflow-x-auto scroll-smooth/);
  // Video compress uses 5-segment target MB rail with collapsible custom MB input
  assert.match(tf, /customTargetMbOpen/);
  assert.match(tf, /value: 'custom', label: lang === 'tr' \? 'Özel' : 'Custom'/);
});

test('Experimental Gating: Checksum Verifier & Grup 1 features default to false and live in PREF_BOOL_KEYS + SettingsScreen', () => {
  const newKeys = [
    'expDlChecksumVerifier',
    'expSnifferPrivacyDrawer',
    'expDualSubtitleMerger',
    'expDeepMetadataInspector',
    'expSecurityShieldBadges',
  ];

  for (const key of newKeys) {
    assert.ok(PREF_BOOL_KEYS.includes(key), `Expected ${key} in PREF_BOOL_KEYS`);
    assert.equal(DEFAULT_PREFS[key], false, `Expected DEFAULT_PREFS.${key} to default to false`);
  }

  const settings = readRepo('src/components/SettingsScreen.tsx');
  assert.match(settings, /slot:\s*16[\s\S]*?key:\s*'expDlChecksumVerifier'/);
  assert.match(settings, /slot:\s*17[\s\S]*?key:\s*'expDualSubtitleMerger'/);
  assert.match(settings, /slot:\s*18[\s\S]*?key:\s*'expDeepMetadataInspector'/);
  assert.match(settings, /slot:\s*19[\s\S]*?key:\s*'expSecurityShieldBadges'/);
  assert.match(settings, /key:\s*'expSnifferPrivacyDrawer'/);

  const dlPro = readRepo('src/components/LinkDownloaderPro.tsx');
  assert.match(dlPro, /Boolean\(prefs\?\.expDlChecksumVerifier\)\s*&&/);
  assert.match(dlPro, /showPrivacyDrawer=\{Boolean\(prefs\?\.expSnifferPrivacyDrawer\)\}/);

  const webIdm = readRepo('src/components/WebIdmBrowserModal.tsx');
  assert.match(webIdm, /showPrivacyDrawer\s*&&\s*shieldPanelOpen/);
  assert.match(webIdm, /\{\s*showCurlTool\s*&&\s*\(\s*<div className="mt-2 border-t/);

  const mediaDrawer = readRepo('src/components/MediaConvertersDrawer.tsx');
  assert.match(mediaDrawer, /showDualSubtitleMerger\s*&&/);
  assert.doesNotMatch(mediaDrawer, /M-09 ·|M-11 ·/);

  const smartDrawer = readRepo('src/components/LibrarySmartDrawer.tsx');
  assert.match(smartDrawer, /showDeepMetadata\s*&&\s*deep\.hasC2pa/);

  const qrModal = readRepo('src/components/QrStudioModal.tsx');
  assert.match(qrModal, /showSecurityShield\s*&&\s*scanSecurityAudit/);

  const fileActions = readRepo('src/components/FileActionsModal.tsx');
  assert.match(fileActions, /showSecurityShield\s*&&\s*extensionAudit/);
});
