/**
 * [Roadmap CV-10] Lazy-loaded RAR & 7z archive extraction (and 7z creation) engine.
 * - Dynamically imports `node-unrar-js` (RAR4/RAR5, read-only) and `7z-wasm` (7z extract & create)
 *   only on demand so initial app bundle & HTML preloads stay untouched.
 * - Enforces strict zip-slip path sanitization, entry count limits, and total decompressed byte caps.
 */

export type ArchiveFormat = 'zip' | 'rar' | '7z' | 'unknown';

export interface ExtractedArchiveEntry {
  path: string;
  size: number;
  bytes: Uint8Array;
  encrypted?: boolean;
}

export interface ExtractedArchiveResult {
  format: 'rar' | '7z';
  entries: ExtractedArchiveEntry[];
  skippedUnsafeCount: number;
  truncatedByLimit: boolean;
  readOnly: boolean;
}

export const MAX_ARCHIVE_ENTRIES = 1000;
export const MAX_ARCHIVE_TOTAL_BYTES = 250 * 1024 * 1024; // 250 MB safety cap

/**
 * Detects archive container format from magic header bytes (preferred) or file name.
 */
export function detectArchiveFormat(fileName: string, bytes?: Uint8Array): ArchiveFormat {
  if (bytes && bytes.length >= 6) {
    // 7z magic: 37 7A BC AF 27 1C
    if (
      bytes[0] === 0x37 &&
      bytes[1] === 0x7a &&
      bytes[2] === 0xbc &&
      bytes[3] === 0xaf &&
      bytes[4] === 0x27 &&
      bytes[5] === 0x1c
    ) {
      return '7z';
    }
    // RAR4 / RAR5 magic: "Rar!\x1A\x07"
    if (
      bytes[0] === 0x52 &&
      bytes[1] === 0x61 &&
      bytes[2] === 0x72 &&
      bytes[3] === 0x21 &&
      bytes[4] === 0x1a &&
      bytes[5] === 0x07
    ) {
      return 'rar';
    }
    // ZIP magic: PK\x03\x04 or PK\x05\x06 or PK\x07\x08
    if (
      bytes[0] === 0x50 &&
      bytes[1] === 0x4b &&
      ((bytes[2] === 0x03 && bytes[3] === 0x04) ||
        (bytes[2] === 0x05 && bytes[3] === 0x06) ||
        (bytes[2] === 0x07 && bytes[3] === 0x08))
    ) {
      return 'zip';
    }
  }

  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith('.rar')) return 'rar';
  if (lower.endsWith('.7z')) return '7z';
  if (lower.endsWith('.zip') || lower.endsWith('.cbz') || lower.endsWith('.epub')) return 'zip';
  return 'unknown';
}

/**
 * Sanitizes an archive entry path against zip-slip / path traversal attacks.
 * Rejects absolute paths, Windows drive letters, null/control bytes, and `..` segments.
 * Returns normalized POSIX relative path, or `null` if unsafe.
 */
export function sanitizeArchiveEntryPath(rawPath: string): string | null {
  if (typeof rawPath !== 'string') return null;
  if (rawPath.length === 0 || rawPath.length > 512) return null;

  // Reject null bytes or ASCII control chars
  for (let i = 0; i < rawPath.length; i++) {
    const code = rawPath.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return null;
  }

  // Reject UNC or absolute paths before normalization
  if (rawPath.startsWith('/') || rawPath.startsWith('\\')) return null;
  if (/^[a-zA-Z]:/.test(rawPath)) return null;

  const normalized = rawPath.replace(/\\/g, '/');
  const rawParts = normalized.split('/');
  const safeParts: string[] = [];

  for (const part of rawParts) {
    if (part === '' || part === '.') continue;
    if (part === '..') return null;
    if (part.includes(':')) return null;
    safeParts.push(part);
  }

  if (safeParts.length === 0) return null;
  return safeParts.join('/');
}

async function loadWasmBinary(browserUrlLoader: () => Promise<{default: string}>, nodeRelPath: string): Promise<ArrayBuffer> {
  if (typeof window !== 'undefined' && typeof fetch === 'function') {
    const mod = await browserUrlLoader();
    const res = await fetch(mod.default);
    if (!res.ok) {
      throw new Error(`Failed to fetch archive WASM (${res.status})`);
    }
    return await res.arrayBuffer();
  }
  // Node.js test/runtime fallback (dynamically resolved without static bundler imports)
  const fs = await import(/* @vite-ignore */ 'node:fs/promises');
  const path = await import(/* @vite-ignore */ 'node:path');
  const abs = path.resolve(process.cwd(), nodeRelPath);
  const buf = await fs.readFile(abs);
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

/**
 * Lazily extracts a `.rar` (RAR4 / RAR5) archive in-memory using `node-unrar-js` WASM.
 * Note: RAR creation is proprietary; extraction is read-only.
 */
export async function extractRarArchive(
  bytes: Uint8Array,
  password?: string
): Promise<ExtractedArchiveResult> {
  const [unrarMod, wasmBinary] = await Promise.all([
    import('node-unrar-js'),
    loadWasmBinary(
      () => import('node-unrar-js/esm/js/unrar.wasm?url'),
      'node_modules/node-unrar-js/esm/js/unrar.wasm'
    ),
  ]);

  const dataBuffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;

  const extractor = await unrarMod.createExtractorFromData({
    wasmBinary,
    data: dataBuffer,
    password: password || undefined,
  });

  const extracted = extractor.extract();
  const entries: ExtractedArchiveEntry[] = [];
  let skippedUnsafeCount = 0;
  let totalBytes = 0;
  let truncatedByLimit = false;

  for (const file of extracted.files) {
    if (file.fileHeader.flags.directory) continue;
    const safePath = sanitizeArchiveEntryPath(file.fileHeader.name);
    if (!safePath) {
      skippedUnsafeCount++;
      continue;
    }
    if (entries.length >= MAX_ARCHIVE_ENTRIES) {
      truncatedByLimit = true;
      break;
    }
    const content = file.extraction ? new Uint8Array(file.extraction) : new Uint8Array(0);
    if (totalBytes + content.byteLength > MAX_ARCHIVE_TOTAL_BYTES) {
      truncatedByLimit = true;
      break;
    }
    totalBytes += content.byteLength;
    entries.push({
      path: safePath,
      size: content.byteLength,
      bytes: content,
      encrypted: Boolean(file.fileHeader.flags.encrypted),
    });
  }

  return {
    format: 'rar',
    entries: entries.sort((a, b) => a.path.localeCompare(b.path)),
    skippedUnsafeCount,
    truncatedByLimit,
    readOnly: true,
  };
}

/**
 * Lazily initializes a fresh `7z-wasm` instance with in-memory Emscripten FS.
 */
async function createSevenZipInstance() {
  const [sevenZipMod, wasmBinary] = await Promise.all([
    import('7z-wasm'),
    loadWasmBinary(
      () => import('7z-wasm/7zz.wasm?url'),
      'node_modules/7z-wasm/7zz.wasm'
    ),
  ]);
  const factory = (sevenZipMod.default ?? sevenZipMod) as unknown as (opts: {
    wasmBinary: ArrayBuffer;
    locateFile?: (path: string) => string;
    print?: (line: string) => void;
    printErr?: (line: string) => void;
  }) => Promise<import('7z-wasm').SevenZipModule>;

  const stderrLines: string[] = [];
  const mod = await factory({
    wasmBinary,
    locateFile: (p: string) => p,
    print: () => {},
    printErr: (line: string) => {
      if (line) stderrLines.push(line);
    },
  });
  return {mod, stderrLines};
}

/**
 * Lazily extracts a `.7z` archive in-memory using `7z-wasm`.
 */
export async function extractSevenZipArchive(
  bytes: Uint8Array,
  password?: string
): Promise<ExtractedArchiveResult> {
  const {mod, stderrLines} = await createSevenZipInstance();
  const inPath = '/morph_in.7z';
  const outRoot = '/morph_out';

  try {
    mod.FS.writeFile(inPath, bytes);
    try {
      mod.FS.mkdir(outRoot);
    } catch {
      // already exists
    }

    const args = ['x', inPath, `-o${outRoot}`, '-y', password ? `-p${password}` : '-p'];
    try {
      mod.callMain(args);
    } catch (err) {
      const errText = stderrLines.join(' ') || (err instanceof Error ? err.message : String(err));
      if (/wrong password|encrypted|data error/i.test(errText)) {
        throw new Error('Archive is password-protected or wrong password provided.');
      }
      throw new Error(errText || 'Failed to extract 7z archive.');
    }

    const entries: ExtractedArchiveEntry[] = [];
    let skippedUnsafeCount = 0;
    let totalBytes = 0;
    let truncatedByLimit = false;

    const walk = (dirPath: string, relPrefix: string) => {
      if (truncatedByLimit) return;
      const names = mod.FS.readdir(dirPath);
      for (const name of names) {
        if (name === '.' || name === '..') continue;
        const full = `${dirPath}/${name}`;
        const rel = relPrefix ? `${relPrefix}/${name}` : name;
        const stat = mod.FS.stat(full);
        if (mod.FS.isDir(stat.mode)) {
          walk(full, rel);
        } else if (mod.FS.isFile(stat.mode)) {
          const safePath = sanitizeArchiveEntryPath(rel);
          if (!safePath) {
            skippedUnsafeCount++;
            continue;
          }
          if (entries.length >= MAX_ARCHIVE_ENTRIES) {
            truncatedByLimit = true;
            return;
          }
          const content = mod.FS.readFile(full);
          if (totalBytes + content.byteLength > MAX_ARCHIVE_TOTAL_BYTES) {
            truncatedByLimit = true;
            return;
          }
          totalBytes += content.byteLength;
          entries.push({
            path: safePath,
            size: content.byteLength,
            bytes: new Uint8Array(content),
          });
        }
      }
    };

    walk(outRoot, '');

    if (entries.length === 0 && stderrLines.some((l) => /wrong password|can not open encrypted/i.test(l))) {
      throw new Error('Archive is password-protected or wrong password provided.');
    }

    return {
      format: '7z',
      entries: entries.sort((a, b) => a.path.localeCompare(b.path)),
      skippedUnsafeCount,
      truncatedByLimit,
      readOnly: false,
    };
  } finally {
    try {
      mod.FS.unlink(inPath);
    } catch {
      // ignore cleanup
    }
  }
}

/**
 * Creates a `.7z` archive from an array of in-memory files using `7z-wasm`.
 */
export async function createSevenZipArchive(
  files: Array<{name: string; bytes: Uint8Array}>
): Promise<Uint8Array> {
  if (files.length === 0) {
    throw new Error('No files provided for 7z archive.');
  }
  const {mod} = await createSevenZipInstance();
  const workDir = '/morph_pack';
  const outArchive = '/morph_pack_out.7z';
  try {
    mod.FS.mkdir(workDir);
  } catch {
    // ignore
  }

  const inputPaths: string[] = [];
  const usedNames = new Set<string>();
  const uniqueFlatName = (rawFlat: string): string => {
    const key = rawFlat.toLowerCase();
    if (!usedNames.has(key)) {
      usedNames.add(key);
      return rawFlat;
    }
    const dot = rawFlat.lastIndexOf('.');
    const base = dot > 0 ? rawFlat.slice(0, dot) : rawFlat;
    const ext = dot > 0 ? rawFlat.slice(dot) : '';
    let idx = 2;
    while (true) {
      const candidate = `${base} (${idx})${ext}`;
      if (!usedNames.has(candidate.toLowerCase())) {
        usedNames.add(candidate.toLowerCase());
        return candidate;
      }
      idx++;
    }
  };
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const safeName = sanitizeArchiveEntryPath(f.name) ?? `file_${i + 1}.bin`;
    const flatName = uniqueFlatName(safeName.replace(/\//g, '_'));
    const target = `${workDir}/${flatName}`;
    mod.FS.writeFile(target, f.bytes);
    inputPaths.push(target);
  }

  mod.callMain(['a', '-t7z', outArchive, ...inputPaths]);
  const archiveBytes = new Uint8Array(mod.FS.readFile(outArchive));
  return archiveBytes;
}
