import fs from 'fs';
import path from 'path';

const root = path.resolve(import.meta.dirname, '..');
const dest = path.resolve(root, 'public', 'ffmpeg');

const CDN = {
  single: 'https://unpkg.com/@ffmpeg/core@0.12.10/dist/esm',
  mt: 'https://unpkg.com/@ffmpeg/core-mt@0.12.10/dist/esm',
};

const groups = [
  {
    name: '@ffmpeg/core',
    dir: path.resolve(root, 'node_modules', '@ffmpeg', 'core', 'dist', 'esm'),
    cdn: CDN.single,
    files: [
      ['ffmpeg-core.js', 'ffmpeg-core.js'],
      ['ffmpeg-core.wasm', 'ffmpeg-core.wasm'],
    ],
  },
  {
    name: '@ffmpeg/core-mt',
    dir: path.resolve(root, 'node_modules', '@ffmpeg', 'core-mt', 'dist', 'esm'),
    cdn: CDN.mt,
    files: [
      ['ffmpeg-core.js', 'mt-ffmpeg-core.js'],
      ['ffmpeg-core.wasm', 'mt-ffmpeg-core.wasm'],
      ['ffmpeg-core.worker.js', 'mt-ffmpeg-core.worker.js'],
    ],
  },
];

fs.mkdirSync(dest, {recursive: true});

let copied = 0;
for (const group of groups) {
  for (const [srcName, outName] of group.files) {
    const out = path.join(dest, outName);
    if (fs.existsSync(out) && fs.statSync(out).size > 1024) {
      copied += 1;
      continue;
    }
    const local = path.join(group.dir, srcName);
    let bytes = null;
    if (fs.existsSync(local) && fs.statSync(local).size > 1024) {
      bytes = fs.readFileSync(local);
    } else {
      try {
        const res = await fetch(`${group.cdn}/${srcName}`);
        if (res.ok) {
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.byteLength > 1024) bytes = buf;
        }
      } catch {
        /* network unavailable */
      }
    }
    if (bytes) {
      fs.writeFileSync(out, bytes);
      copied += 1;
    } else {
      console.warn(`[prepare-ffmpeg] Could not obtain ${srcName} (${group.name}) — runtime will use CDN fallback.`);
    }
  }
}

console.log(`[prepare-ffmpeg] ${copied} FFmpeg core asset(s) ready in ${dest}`);
