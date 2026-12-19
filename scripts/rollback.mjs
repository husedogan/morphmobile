// scripts/rollback.mjs
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const baseline = path.join(root, '.morph-baseline');
const listPath = path.join(baseline, 'files.json');
const files = fs.existsSync(listPath)
  ? JSON.parse(fs.readFileSync(listPath, 'utf8'))
  : [];

for (const rel of files) {
  const src = path.join(baseline, rel);
  const dst = path.join(root, rel);
  if (fs.existsSync(src)) {
    fs.mkdirSync(path.dirname(dst), {recursive: true});
    fs.copyFileSync(src, dst);
    console.log('Geri alındı:', rel);
  }
}
console.log('MORPH-GERI-DON tamamlandı.');
