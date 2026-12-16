import {pathToFileURL} from 'node:url';

export function isSupportedNodeVersion(versionString) {
  if (typeof versionString !== 'string') return false;
  const match = versionString.trim().match(/^v?(\d+)\.(\d+)(?:\.\d+)?/i);
  if (!match) return false;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  if (!Number.isFinite(major) || !Number.isFinite(minor)) return false;
  return major > 22 || (major === 22 && minor >= 12);
}

const isDirectRun =
  typeof process.argv[1] === 'string' &&
  process.argv[1].length > 0 &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  if (!isSupportedNodeVersion(process.versions.node)) {
    console.error(`[check-node] Node.js >= 22.12.0 required, found v${process.versions.node}`);
    process.exit(1);
  }
  console.log(`[check-node] Node.js v${process.versions.node} satisfies >=22.12.0.`);
}
