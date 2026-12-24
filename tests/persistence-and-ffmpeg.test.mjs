import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const root = process.cwd();

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
}

test('libraryDb.ts handles tx.onabort, uses shared openVersionedDb with oldVersion migration, and does not silently swallow saveExportItems errors', () => {
  const src = read('src/engine/libraryDb.ts');
  const helperSrc = read('src/engine/openVersionedDb.ts');
  assert.ok(src.includes('tx.onabort'), 'libraryDb.ts must handle tx.onabort on IndexedDB transactions');
  assert.ok(
    src.includes('openVersionedDb'),
    'libraryDb.ts must use shared openVersionedDb helper for versioned migrations'
  );
  assert.ok(
    helperSrc.includes('oldVersion'),
    'openVersionedDb.ts onupgradeneeded must inspect oldVersion for migrations'
  );
  assert.ok(
    !src.includes('// Ignore storage quota errors'),
    'libraryDb.ts saveExportItems must not silently swallow storage quota errors'
  );
});

test('ffmpegOps.ts uses sample-rate independent aresample=44100, areverse fade fallback, and DEV-guarded [QA-DIAG] logs', () => {
  const src = read('src/engine/ffmpegOps.ts');
  assert.ok(
    src.includes('aresample=44100,asetrate=44100*'),
    'audio_speed must use aresample=44100,asetrate=44100* for sample-rate independence'
  );
  assert.ok(
    src.includes('areverse,afade=t=in:st=0:d='),
    'audio_fade must include areverse fade-out fallback when duration is short or unknown'
  );

  const lines = src.split(/\r?\n/);
  const diagLineIndices = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].includes('[QA-DIAG]') && /console\.(info|warn|log)\(/.test(lines[i])) {
      diagLineIndices.push(i);
    }
  }
  assert.ok(diagLineIndices.length > 0, 'Expected [QA-DIAG] console calls in ffmpegOps.ts');
  for (const idx of diagLineIndices) {
    const windowText = lines.slice(Math.max(0, idx - 3), idx + 1).join('\n');
    assert.ok(
      windowText.includes('import.meta.env.DEV'),
      `[QA-DIAG] log at src/engine/ffmpegOps.ts:${idx + 1} must be guarded by import.meta.env.DEV`
    );
  }
});

test('CropEditor.tsx enforces 12 MB and 16 MP fallback threshold to fallbackCanvasDecode()', () => {
  const src = read('src/components/CropEditor.tsx');
  const has12Mb =
    src.includes('12 * 1024 * 1024') ||
    src.includes('12_582_912') ||
    src.includes('12582912');
  const has16Mp =
    src.includes('16_000_000') ||
    src.includes('16000000') ||
    src.includes('16 * 1000 * 1000');
  assert.ok(has12Mb, 'CropEditor.tsx must guard against images > 12 MB');
  assert.ok(has16Mp, 'CropEditor.tsx must guard against images > 16 MP');
  assert.ok(src.includes('fallbackCanvasDecode()'), 'CropEditor.tsx must fall back to fallbackCanvasDecode()');
});
