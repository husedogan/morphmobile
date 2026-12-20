import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

const pkg = JSON.parse(read('package.json'));
const version = String(pkg.version || '').trim();
if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?$/.test(version)) {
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
    file: 'src/engine/videoTimelineEngine.ts',
    ok: read('src/engine/videoTimelineEngine.ts').includes(`morphVersion: '${version}'`),
    hint: `OTIO morphVersion '${version}'`,
  },
  {
    file: 'README.md',
    ok:
      read('README.md').includes(version) &&
      read('README.md').includes(`badge/Morph-${version.replace('-', '--')}`),
    hint: `version ${version} badge/Morph-${version.replace('-', '--')}`,
  },
  {
    file: 'README.tr.md',
    ok:
      read('README.tr.md').includes(version) &&
      read('README.tr.md').includes(`badge/Morph-${version.replace('-', '--')}`),
    hint: `version ${version} badge/Morph-${version.replace('-', '--')}`,
  },
  {
    file: 'CHANGELOG.md',
    ok: read('CHANGELOG.md').includes(`[${version}]`),
    hint: `changelog section [${version}]`,
  },
  ...(fs.existsSync(path.join(root, 'android/app/build.gradle'))
    ? [
        {
          file: 'android/app/build.gradle',
          ok: read('android/app/build.gradle').includes(`versionName "${version.split('-')[0]}"`),
          hint: `versionName "${version.split('-')[0]}"`,
        },
      ]
    : []),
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

if (process.argv.includes('--require-tag')) {
  const expectedTag = `v${version}`;
  let tags = [];
  try {
    const out = execFileSync('git', ['tag', '--points-at', 'HEAD'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    tags = out
      .split(/\r?\n/)
      .map((t) => t.trim())
      .filter(Boolean);
  } catch (err) {
    console.error(`[check-version] Failed to inspect git tags: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
  if (!tags.includes(expectedTag)) {
    console.error(
      `[check-version] Expected git tag "${expectedTag}" on HEAD (found: ${tags.length > 0 ? tags.join(', ') : 'none'}).`
    );
    process.exit(1);
  }
}

console.log(`[check-version] All version references synced cleanly at v${version}.`);
