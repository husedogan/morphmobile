import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const root = process.cwd();

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
}

test('package.json pins Node >=22.12.0 and defines check:node, test, and qa:gate scripts', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.engines?.node, '>=22.12.0');
  assert.equal(pkg.scripts?.['check:node'], 'node scripts/check-node.mjs');
  assert.equal(pkg.scripts?.test, 'node scripts/run-tests.mjs');
  assert.equal(
    pkg.scripts?.['qa:gate'],
    'npm run check:node && npm run check:version && npm run check:i18n && npm run lint && npm test'
  );
});

test('.nvmrc pins Node 22 at repository root', () => {
  const nvmrc = read('.nvmrc').trim();
  assert.equal(nvmrc, '22');
});

test('scripts/check-version.mjs covers README.tr.md, android/app/build.gradle, and supports --require-tag', () => {
  const script = read('scripts/check-version.mjs');
  assert.ok(script.includes("file: 'README.tr.md'"), 'check-version.mjs must check README.tr.md');
  assert.ok(
    script.includes("file: 'android/app/build.gradle'"),
    'check-version.mjs must check android/app/build.gradle'
  );
  assert.ok(script.includes('--require-tag'), 'check-version.mjs must support --require-tag');
  assert.ok(script.includes('--points-at'), 'check-version.mjs must inspect git tags pointing at HEAD');
});

test('check-version.mjs passes cleanly for current version', () => {
  const pkg = JSON.parse(read('package.json'));
  const output = execFileSync(process.execPath, [path.join(root, 'scripts/check-version.mjs')], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.ok(output.includes(`v${pkg.version}`), `Expected v${pkg.version} in output: ${output}`);
});

test('check-i18n.mjs passes cleanly', () => {
  const output = execFileSync(process.execPath, [path.join(root, 'scripts/check-i18n.mjs')], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.ok(output.length > 0);
});

test('build-apk.yml runs check:node, version (with --require-tag), i18n, lint, test, build, and npm ci', () => {
  const workflow = read('.github/workflows/build-apk.yml');
  assert.ok(workflow.includes('npm ci --legacy-peer-deps'));
  assert.ok(workflow.includes('npm run check:node'));
  assert.ok(workflow.includes('--require-tag'));
  assert.ok(workflow.includes('npm run check:version'));
  assert.ok(workflow.includes('npm run check:i18n'));
  assert.ok(workflow.includes('npm run lint'));
  assert.ok(workflow.includes('npm test'));
  assert.ok(workflow.includes('npm run build'));
});
