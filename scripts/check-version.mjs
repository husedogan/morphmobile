import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

const pkg = JSON.parse(read('package.json'));
const version = String(pkg.version || '').trim();
if (!/^\d+\.\d+\.\d+$/.test(version)) {
  console.error(`[check-version] Invalid semver in package.json: "${version}"`);
  process.exit(1);
}

const checks = [
  {
    file: 'src/engine/githubUpdater.ts',
    ok: read('src/engine/githubUpdater.ts').includes(`: '${version}'`),
    hint: `fallback APP_VERSION '${version}'`,
  },
  {
    file: 'src/engine/mediaUrlResolver.ts',
    ok: read('src/engine/mediaUrlResolver.ts').includes(`: '${version}'`),
    hint: `fallback MORPH_AGENT_VERSION '${version}'`,
  },
  {
    file: 'README.md',
    ok: read('README.md').includes(version),
    hint: `version ${version} badge/notes`,
  },
  {
    file: 'CHANGELOG.md',
    ok: read('CHANGELOG.md').includes(`[${version}]`),
    hint: `changelog section [${version}]`,
  },
  {
    file: 'vite.config.ts',
    ok: read('vite.config.ts').includes('__MORPH_VERSION__') && read('vite.config.ts').includes('pkg.version'),
    hint: '__MORPH_VERSION__ derived from package.json',
  },
];

const failed = checks.filter((c) => !c.ok);
if (failed.length > 0) {
  console.error(`[check-version] Mismatch for v${version}:`);
  for (const f of failed) {
    console.error(`  - ${f.file}: missing ${f.hint}`);
  }
  process.exit(1);
}

console.log(`[check-version] All version references synced cleanly at v${version}.`);
