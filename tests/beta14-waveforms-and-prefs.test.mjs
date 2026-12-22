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
  EXP_TIMELINE_WAVEFORM_STYLES,
  normalizeExpTimelineWaveformStyle,
  getTimelineWaveformStyleMeta,
  DEFAULT_PREFS,
} = await tsImport('../src/data/models.ts', import.meta.url);

const {loadPrefs, savePrefs} = await tsImport('../src/engine/libraryDb.ts', import.meta.url);
const {validateImportedPrefsPatch} = await tsImport('../src/engine/prefsBackup.ts', import.meta.url);

function installMockLocalStorage() {
  const store = new Map();
  const prev = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => {
      store.set(String(k), String(v));
    },
    removeItem: (k) => {
      store.delete(String(k));
    },
    clear: () => store.clear(),
  };
  return () => {
    globalThis.localStorage = prev;
  };
}

test('Beta 14 Waveform Lineup: 9 signature styles with Nabız, Kristal, İpek, Sis, Hale and Aurora last', () => {
  assert.equal(EXP_TIMELINE_WAVEFORM_STYLES.length, 9);
  assert.deepEqual(
    EXP_TIMELINE_WAVEFORM_STYLES.map((s) => s.id),
    ['bars', 'mountain', 'mirror', 'pulse', 'blocks', 'silk', 'mist', 'halo', 'ribbon']
  );
  assert.deepEqual(
    EXP_TIMELINE_WAVEFORM_STYLES.map((s) => s.labelTr),
    ['Çubuk', 'Tepe', 'Ayna', 'Nabız', 'Kristal', 'İpek', 'Sis', 'Hale', 'Aurora']
  );
  assert.equal(EXP_TIMELINE_WAVEFORM_STYLES[EXP_TIMELINE_WAVEFORM_STYLES.length - 1].id, 'ribbon');

  for (const item of EXP_TIMELINE_WAVEFORM_STYLES) {
    assert.equal(normalizeExpTimelineWaveformStyle(item.id), item.id);
    const meta = getTimelineWaveformStyleMeta(item.id);
    assert.equal(meta.id, item.id);
    assert.ok(meta.accentHex.startsWith('#'));
    assert.ok(meta.previewSurfaceCls.length > 0);
  }

  // Unknown/legacy values fall back safely to 'mountain'
  assert.equal(normalizeExpTimelineWaveformStyle('unknown_style'), 'mountain');
  assert.equal(normalizeExpTimelineWaveformStyle(undefined), 'mountain');
});

test('Beta 14 Persistence: savePrefs -> loadPrefs preserves exp* & canonical paired settings across restarts/updates', () => {
  const restoreStorage = installMockLocalStorage();
  try {
    // Simulate a user whose canonical legacy keys are still stale defaults while active exp* keys were toggled
    const dirtyPrefs = {
      ...DEFAULT_PREFS,
      timelineWaveformStyleEnabled: false,
      timelineWaveformStyle: 'bars',
      expTimelineWaveformStyleEnabled: true,
      expTimelineWaveformStyle: 'silk',
      timelineAudioLayoutEnabled: false,
      timelineAudioLayoutMode: 'classic',
      expTimelineAudioLayoutEnabled: true,
      expTimelineAudioLayoutMode: 'paired',
      veSmartInspectorPreview: false,
      expVeSmartInspectorPreview: true,
      jobFloatingDefault: false,
      expJobFloatingDefault: true,
      jobDetailLevel: 'standard',
      expJobDetailLevel: 'detailed',
      dlRecommendedEngineGlow: true,
      expDlRecommendedEngineGlow: false,
    };

    savePrefs(dirtyPrefs);
    const reloaded = loadPrefs();

    assert.equal(reloaded.timelineWaveformStyleEnabled, true);
    assert.equal(reloaded.expTimelineWaveformStyleEnabled, true);
    assert.equal(reloaded.timelineWaveformStyle, 'silk');
    assert.equal(reloaded.expTimelineWaveformStyle, 'silk');

    assert.equal(reloaded.timelineAudioLayoutEnabled, true);
    assert.equal(reloaded.expTimelineAudioLayoutEnabled, true);
    assert.equal(reloaded.timelineAudioLayoutMode, 'paired');
    assert.equal(reloaded.expTimelineAudioLayoutMode, 'paired');

    assert.equal(reloaded.veSmartInspectorPreview, true);
    assert.equal(reloaded.expVeSmartInspectorPreview, true);

    assert.equal(reloaded.jobFloatingDefault, true);
    assert.equal(reloaded.expJobFloatingDefault, true);
    assert.equal(reloaded.jobDetailLevel, 'detailed');
    assert.equal(reloaded.expJobDetailLevel, 'detailed');
    assert.equal(reloaded.dlRecommendedEngineGlow, false);
    assert.equal(reloaded.expDlRecommendedEngineGlow, false);

    // Cycle through every newly added style to confirm persistence
    for (const nextStyle of ['pulse', 'blocks', 'mist', 'halo', 'ribbon']) {
      savePrefs({
        ...reloaded,
        timelineWaveformStyle: nextStyle,
        expTimelineWaveformStyle: nextStyle,
      });
      const after = loadPrefs();
      assert.equal(after.timelineWaveformStyle, nextStyle);
      assert.equal(after.expTimelineWaveformStyle, nextStyle);
    }
  } finally {
    restoreStorage();
  }
});

test('Beta 14 Backup Restore: validateImportedPrefsPatch accepts new waveform styles and mirrors exp* aliases', () => {
  const restored = validateImportedPrefsPatch(
    {
      timelineWaveformStyleEnabled: true,
      timelineWaveformStyle: 'halo',
      timelineAudioLayoutEnabled: true,
      timelineAudioLayoutMode: 'paired',
      jobDetailLevel: 'detailed',
    },
    {includeAdminOnly: false}
  );
  assert.ok(restored);
  assert.equal(restored.timelineWaveformStyle, 'halo');
  assert.equal(restored.expTimelineWaveformStyle, 'halo');
  assert.equal(restored.timelineWaveformStyleEnabled, true);
  assert.equal(restored.expTimelineWaveformStyleEnabled, true);
  assert.equal(restored.timelineAudioLayoutMode, 'paired');
  assert.equal(restored.expTimelineAudioLayoutMode, 'paired');
  assert.equal(restored.jobDetailLevel, 'detailed');
  assert.equal(restored.expJobDetailLevel, 'detailed');
});

test('Beta 14 Bundle Hygiene: temporary waveform candidate preview images are removed from src/assets/images', () => {
  const imagesDir = path.join(ROOT, 'src', 'assets', 'images');
  const entries = fs.readdirSync(imagesDir);
  const leftover = entries.filter((name) => name.startsWith('waveform_candidates_'));
  assert.deepEqual(leftover, []);
});
