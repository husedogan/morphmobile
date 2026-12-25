import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

const EXPECTED_TTFS = [
  'DejaVuSans.ttf',
  'DejaVuSans-Bold.ttf',
  'DejaVuSans-Oblique.ttf',
  'DejaVuSans-BoldOblique.ttf',
  'DejaVuSerif.ttf',
  'DejaVuSerif-Bold.ttf',
  'DejaVuSerif-Italic.ttf',
  'DejaVuSerif-BoldItalic.ttf',
  'DejaVuSansMono.ttf',
  'DejaVuSansMono-Bold.ttf',
];

test('beta.26 bundles all 10 lazy-loaded DejaVu Serif/Sans/Mono TTF files', () => {
  for (const name of EXPECTED_TTFS) {
    const abs = path.join(ROOT, 'public', 'fonts', name);
    assert.ok(fs.existsSync(abs), `Missing bundled font: ${name}`);
    const stat = fs.statSync(abs);
    assert.ok(stat.size > 100_000, `Font too small (${stat.size} bytes): ${name}`);
  }
});

test('pdfProExtras exports styled Unicode font loader mapping serif/sans/mono variants', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'engine', 'pdfProExtras.ts'), 'utf8');
  assert.match(src, /export async function loadBundledStyledUnicodeTtf/);
  for (const name of EXPECTED_TTFS) {
    assert.ok(src.includes(`'${name}'`), `Missing mapping for ${name}`);
  }
});

test('pdfTextEdit uses styled Unicode TTFs with rare-glyph fallback and expanded serif detection', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'engine', 'pdfTextEdit.ts'), 'utf8');
  assert.match(src, /loadBundledStyledUnicodeTtf\(family,\s*bold,\s*italic\)/);
  assert.match(src, /syntheticBoldTr:\s*bold\s*&&\s*!chosen\.exactBold/);
  assert.match(src, /syntheticItalicShear:\s*italic\s*&&\s*!chosen\.exactItalic/);
  assert.match(src, /chosen\.font\.encodeText\(text\)/);
  assert.match(src, /cambria/);
  assert.match(src, /garamond/);
  assert.match(src, /consolas/);
});
