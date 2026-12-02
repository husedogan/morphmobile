#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const i18nPath = path.join(root, 'src', 'data', 'i18n.ts');
const src = fs.readFileSync(i18nPath, 'utf8');

const startIdx = src.indexOf('const DICT:');
const endIdx = src.indexOf('\n};', startIdx);
if (startIdx < 0 || endIdx < 0) {
  console.error('❌ Could not locate DICT object in src/data/i18n.ts');
  process.exit(1);
}

const dictBlock = src.slice(startIdx, endIdx);
const entryRe = /^\s{2}([A-Za-z0-9_]+)\s*:\s*\{([\s\S]*?)\},/gm;

const missingTr = [];
const missingEn = [];
const emptyValues = [];
const seenKeys = new Set();
const duplicateKeys = [];

let match;
let total = 0;
while ((match = entryRe.exec(dictBlock)) !== null) {
  total++;
  const key = match[1];
  const body = match[2];
  if (seenKeys.has(key)) duplicateKeys.push(key);
  seenKeys.add(key);

  const trMatch = body.match(/\btr\s*:\s*(['"`])([\s\S]*?)\1/);
  const enMatch = body.match(/\ben\s*:\s*(['"`])([\s\S]*?)\1/);

  if (!trMatch) missingTr.push(key);
  else if (!trMatch[2].trim()) emptyValues.push(`${key}.tr`);

  if (!enMatch) missingEn.push(key);
  else if (!enMatch[2].trim()) emptyValues.push(`${key}.en`);
}

if (total === 0) {
  console.error('❌ No i18n keys parsed from src/data/i18n.ts');
  process.exit(1);
}

let failed = false;
if (duplicateKeys.length > 0) {
  console.error(`❌ Duplicate i18n keys (${duplicateKeys.length}): ${duplicateKeys.join(', ')}`);
  failed = true;
}
if (missingTr.length > 0) {
  console.error(`❌ Missing TR entries (${missingTr.length}): ${missingTr.join(', ')}`);
  failed = true;
}
if (missingEn.length > 0) {
  console.error(`❌ Missing EN entries (${missingEn.length}): ${missingEn.join(', ')}`);
  failed = true;
}
if (emptyValues.length > 0) {
  console.error(`❌ Empty i18n strings (${emptyValues.length}): ${emptyValues.join(', ')}`);
  failed = true;
}

if (failed) {
  process.exit(1);
}

console.log(`✅ i18n parity check passed: ${total} keys have non-empty TR & EN entries.`);
