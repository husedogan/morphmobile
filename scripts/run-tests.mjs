import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const testsDir = path.join(root, 'tests');

if (!fs.existsSync(testsDir)) {
  console.error(`[run-tests] Tests directory not found: ${testsDir}`);
  process.exit(1);
}

const files = fs
  .readdirSync(testsDir)
  .filter((name) => name.endsWith('.test.mjs'))
  .sort()
  .map((name) => path.join('tests', name));

if (files.length === 0) {
  console.error('[run-tests] No *.test.mjs files found in tests/.');
  process.exit(1);
}

const result = spawnSync(process.execPath, ['--test', ...files], {
  cwd: root,
  stdio: 'inherit',
});

if (result.error) {
  console.error(`[run-tests] Failed to run tests: ${result.error.message}`);
  process.exit(1);
}

process.exit(result.status ?? 1);
