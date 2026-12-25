/**
 * [Roadmap CV-10] Lazy-loaded RAR & 7z archive extraction (and 7z creation) engine.
 * - Dynamically imports `node-unrar-js` (RAR4/RAR5, read-only) and `7z-wasm` (7z extract & create)
 *   only on demand so initial app bundle & HTML preloads stay untouched.
 * - Enforces strict zip-slip path sanitization, entry count limits, and total decompressed byte caps.
 */

export type ArchiveFormat = 'zip' | 'rar' | '7z' | 'tar' | 'tgz' | 'gz' | 'unknown';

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
    // GZIP magic: 1F 8B
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
      const lower = fileName.trim().toLowerCase();
      if (lower.endsWith('.tar.gz') || lower.endsWith('.tgz')) return 'tgz';
      return 'gz';
    }
    // TAR USTAR magic: "ustar" at offset 257
    if (
      bytes.length >= 262 &&
      bytes[257] === 0x75 &&
      bytes[258] === 0x73 &&
      bytes[259] === 0x74 &&
      bytes[260] === 0x61 &&
      bytes[261] === 0x72
    ) {
      return 'tar';
    }
  }

  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith('.tar.gz') || lower.endsWith('.tgz')) return 'tgz';
  if (lower.endsWith('.gz')) return 'gz';
  if (lower.endsWith('.tar')) return 'tar';
  if (lower.endsWith('.rar')) return 'rar';
  if (lower.endsWith('.7z')) return '7z';
  if (lower.endsWith('.zip') || lower.endsWith('.cbz') || lower.endsWith('.epub')) return 'zip';
  return 'unknown';
}

export function isTarOrGzipName(name: string): boolean {
  return /\.(tar|tar\.gz|tgz|gz)$/i.test(name.trim());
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
 * Lists file headers inside a `.rar` archive without decompressing file payloads.
 */
export async function listRarEntries(
  bytes: Uint8Array
): Promise<Array<{path: string; size: number; isDir: boolean; encrypted: boolean}>> {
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
  });

  const list = extractor.getFileList();
  const out: Array<{path: string; size: number; isDir: boolean; encrypted: boolean}> = [];
  for (const hdr of list.fileHeaders) {
    out.push({
      path: hdr.name,
      size: hdr.unpSize || 0,
      isDir: Boolean(hdr.flags.directory),
      encrypted: Boolean(hdr.flags.encrypted),
    });
    if (out.length >= MAX_ARCHIVE_ENTRIES) break;
  }
  return out;
}

/**
 * Lazily initializes a fresh `7z-wasm` instance with in-memory Emscripten FS.
 */
async function createSevenZipInstance(onStdoutLine?: (line: string) => void) {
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
    print: (line: string) => {
      if (onStdoutLine && typeof line === 'string') onStdoutLine(line);
    },
    printErr: (line: string) => {
      if (line && stderrLines.length < 32) stderrLines.push(line);
    },
  });
  return {mod, stderrLines};
}

export function formatSevenZipError(
  err: unknown,
  stderrLines: string[],
  fallbackMessage: string,
  hadPassword = false
): Error {
  const stderrText = stderrLines.join(' ').trim();
  const rawErrText = err instanceof Error ? err.message : err != null ? String(err).trim() : '';
  const combined = stderrText || rawErrText;

  if (
    /wrong password|encrypted|can not open encrypted/i.test(combined) ||
    (hadPassword && /data error/i.test(combined))
  ) {
    return new Error('Archive is password-protected or wrong password provided.');
  }
  if (/data error|crc failed|headers error|unexpected end of archive/i.test(combined)) {
    return new Error(combined || 'Archive data is corrupted or unreadable.');
  }
  // 7z-wasm throws a raw numeric C++ exception pointer (with empty stderr) on encrypted headers (-mhe=on)
  if (!stderrText && (typeof err === 'number' || /^\d+$/.test(rawErrText))) {
    return new Error('Archive is password-protected or unreadable.');
  }
  return new Error(combined || fallbackMessage);
}

/**
 * Lists file headers inside a `.7z` archive using `7z l -slt` without extracting payloads into RAM.
 * Uses a streaming line state machine so archives with 50k+ files never accumulate huge stdout arrays.
 */
export async function listSevenZipEntries(
  bytes: Uint8Array,
  password?: string
): Promise<Array<{path: string; size: number; isDir: boolean; encrypted: boolean}>> {
  const entries: Array<{path: string; size: number; isDir: boolean; encrypted: boolean}> = [];
  let inEntries = false;
  let curPath = '';
  let curSize = 0;
  let curIsDir = false;
  let curEncrypted = false;

  const flushCurrent = () => {
    if (!curPath) return;
    if (entries.length < MAX_ARCHIVE_ENTRIES) {
      entries.push({
        path: curPath,
        size: curIsDir ? 0 : curSize,
        isDir: curIsDir,
        encrypted: curEncrypted,
      });
    }
    curPath = '';
    curSize = 0;
    curIsDir = false;
    curEncrypted = false;
  };

  const handleStdoutLine = (rawLine: string) => {
    if (entries.length >= MAX_ARCHIVE_ENTRIES) return;
    const line = rawLine.trim();
    if (!inEntries) {
      if (line === '----------') {
        inEntries = true;
      }
      return;
    }
    if (!line) {
      flushCurrent();
      return;
    }
    if (line.startsWith('Path = ')) {
      flushCurrent();
      curPath = line.slice('Path = '.length).trim();
    } else if (line.startsWith('Size = ')) {
      const parsed = Number(line.slice('Size = '.length).trim());
      curSize = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    } else if (line.startsWith('Folder = ')) {
      curIsDir = line.slice('Folder = '.length).trim() === '+';
    } else if (line.startsWith('Attributes = ')) {
      const attrs = line.slice('Attributes = '.length).trim().toUpperCase();
      if (attrs.startsWith('D')) curIsDir = true;
    } else if (line.startsWith('Encrypted = ')) {
      curEncrypted = line.slice('Encrypted = '.length).trim() === '+';
    }
  };

  const {mod, stderrLines} = await createSevenZipInstance(handleStdoutLine);
  const inPath = '/morph_list_in.7z';

  try {
    mod.FS.writeFile(inPath, bytes);
    const args = ['l', '-slt', inPath, password ? `-p${password}` : '-p'];
    let exitCode: number | undefined;
    try {
      exitCode = mod.callMain(args) as unknown as number | undefined;
    } catch (err) {
      throw formatSevenZipError(err, stderrLines, 'Failed to list 7z archive.', Boolean(password));
    }

    flushCurrent();
    if (typeof exitCode === 'number' && exitCode !== 0) {
      throw formatSevenZipError(
        null,
        stderrLines,
        `Failed to list 7z archive (exit code ${exitCode}).`,
        Boolean(password)
      );
    }
    if (
      entries.length === 0 &&
      stderrLines.some((l) => /error|cannot open|is not archive|wrong password|encrypted/i.test(l))
    ) {
      throw formatSevenZipError(null, stderrLines, 'Failed to list 7z archive.', Boolean(password));
    }
    return entries;
  } finally {
    try {
      mod.FS.unlink(inPath);
    } catch {
      // ignore cleanup errors
    }
  }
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
    let exitCode: number | undefined;
    try {
      exitCode = mod.callMain(args) as unknown as number | undefined;
    } catch (err) {
      throw formatSevenZipError(err, stderrLines, 'Failed to extract 7z archive.', Boolean(password));
    }

    if (typeof exitCode === 'number' && exitCode !== 0) {
      throw formatSevenZipError(
        null,
        stderrLines,
        `Failed to extract 7z archive (exit code ${exitCode}).`,
        Boolean(password)
      );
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
  const {mod, stderrLines} = await createSevenZipInstance();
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

  let exitCode: number | undefined;
  try {
    exitCode = mod.callMain(['a', '-t7z', outArchive, ...inputPaths]) as unknown as number | undefined;
  } catch (err) {
    throw formatSevenZipError(err, stderrLines, 'Failed to create 7z archive.');
  }
  if (typeof exitCode === 'number' && exitCode !== 0) {
    throw formatSevenZipError(null, stderrLines, `Failed to create 7z archive (exit code ${exitCode}).`);
  }
  const archiveBytes = new Uint8Array(mod.FS.readFile(outArchive));
  return archiveBytes;
}

// ---------- Pure-JS USTAR TAR & Web-Standard GZIP Support (zero new packages) ----------

const TAR_BLOCK = 512;
const textDecoderUtf8 = new TextDecoder('utf-8', {fatal: false});
const textEncoderUtf8 = new TextEncoder();

function readTarString(block: Uint8Array, start: number, length: number): string {
  let end = start;
  const limit = Math.min(block.length, start + length);
  while (end < limit && block[end] !== 0) end++;
  return textDecoderUtf8.decode(block.subarray(start, end)).trim();
}

function readTarOctal(block: Uint8Array, start: number, length: number): number {
  const raw = readTarString(block, start, length).replace(/\s+/g, '');
  if (!raw) return 0;
  const parsed = parseInt(raw, 8);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

function isAllZeroBlock(block: Uint8Array, offset: number): boolean {
  const end = Math.min(block.length, offset + TAR_BLOCK);
  for (let i = offset; i < end; i++) {
    if (block[i] !== 0) return false;
  }
  return true;
}

function writeTarString(buf: Uint8Array, offset: number, length: number, value: string): void {
  const encoded = textEncoderUtf8.encode(value);
  const copyLen = Math.min(encoded.length, length);
  buf.set(encoded.subarray(0, copyLen), offset);
}

function writeTarOctal(buf: Uint8Array, offset: number, length: number, value: number): void {
  const oct = Math.max(0, Math.floor(value)).toString(8).padStart(length - 1, '0');
  writeTarString(buf, offset, length - 1, oct);
  buf[offset + length - 1] = 0;
}

export interface TarListEntry {
  path: string;
  size: number;
  isDir: boolean;
}

export interface TarExtractResult {
  entries: ExtractedArchiveEntry[];
  skippedUnsafeCount: number;
  truncatedByLimit: boolean;
}

/**
 * Lists entries inside a USTAR / POSIX `.tar` byte buffer without copying file payloads.
 */
export function listTarEntries(bytes: Uint8Array): TarListEntry[] {
  const out: TarListEntry[] = [];
  let offset = 0;
  while (offset + TAR_BLOCK <= bytes.length) {
    if (isAllZeroBlock(bytes, offset)) break;
    const rawName = readTarString(bytes, offset, 100);
    const size = readTarOctal(bytes, offset + 124, 12);
    const typeFlag = String.fromCharCode(bytes[offset + 156] || 0);
    const magic = readTarString(bytes, offset + 257, 6);
    const prefix = magic.startsWith('ustar') ? readTarString(bytes, offset + 345, 155) : '';
    const fullName = prefix ? `${prefix}/${rawName}` : rawName;
    const dataOffset = offset + TAR_BLOCK;
    const paddedSize = Math.ceil(size / TAR_BLOCK) * TAR_BLOCK;

    if (fullName && typeFlag !== 'x' && typeFlag !== 'g' && typeFlag !== 'L' && typeFlag !== 'K') {
      const isDir = typeFlag === '5' || fullName.endsWith('/');
      out.push({path: fullName, size: isDir ? 0 : size, isDir});
    }

    offset = dataOffset + paddedSize;
    if (out.length >= MAX_ARCHIVE_ENTRIES) break;
  }
  return out;
}

/**
 * Extracts files from a USTAR / POSIX `.tar` byte buffer with strict zip-slip path sanitization
 * and entry/byte safety caps.
 */
export function extractTarEntries(bytes: Uint8Array): TarExtractResult {
  const entries: ExtractedArchiveEntry[] = [];
  let skippedUnsafeCount = 0;
  let totalBytes = 0;
  let truncatedByLimit = false;
  let offset = 0;

  while (offset + TAR_BLOCK <= bytes.length) {
    if (isAllZeroBlock(bytes, offset)) break;
    const rawName = readTarString(bytes, offset, 100);
    const size = readTarOctal(bytes, offset + 124, 12);
    const typeFlag = String.fromCharCode(bytes[offset + 156] || 0);
    const magic = readTarString(bytes, offset + 257, 6);
    const prefix = magic.startsWith('ustar') ? readTarString(bytes, offset + 345, 155) : '';
    const fullName = prefix ? `${prefix}/${rawName}` : rawName;
    const dataOffset = offset + TAR_BLOCK;
    const paddedSize = Math.ceil(size / TAR_BLOCK) * TAR_BLOCK;

    const isMeta = typeFlag === 'x' || typeFlag === 'g' || typeFlag === 'L' || typeFlag === 'K';
    const isDir = typeFlag === '5' || fullName.endsWith('/');
    const isRegular = typeFlag === '0' || typeFlag === '\0' || typeFlag === '';

    if (fullName && !isMeta && !isDir && isRegular) {
      const safePath = sanitizeArchiveEntryPath(fullName);
      if (!safePath) {
        skippedUnsafeCount++;
      } else if (entries.length >= MAX_ARCHIVE_ENTRIES) {
        truncatedByLimit = true;
        break;
      } else if (totalBytes + size > MAX_ARCHIVE_TOTAL_BYTES) {
        truncatedByLimit = true;
        break;
      } else {
        const endOffset = Math.min(bytes.length, dataOffset + size);
        const content = bytes.slice(dataOffset, endOffset);
        totalBytes += content.byteLength;
        entries.push({
          path: safePath,
          size: content.byteLength,
          bytes: content,
        });
      }
    }

    offset = dataOffset + paddedSize;
  }

  return {
    entries: entries.sort((a, b) => a.path.localeCompare(b.path)),
    skippedUnsafeCount,
    truncatedByLimit,
  };
}

/**
 * Creates a standard USTAR `.tar` archive byte buffer from in-memory files.
 */
export function createTarBytes(
  files: Array<{name: string; bytes: Uint8Array}>
): Uint8Array {
  const chunks: Uint8Array[] = [];
  const nowOct = Math.floor(Date.now() / 1000);

  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const safeName = sanitizeArchiveEntryPath(f.name) ?? `file_${i + 1}.bin`;
    const header = new Uint8Array(TAR_BLOCK);

    let namePart = safeName;
    let prefixPart = '';
    if (textEncoderUtf8.encode(safeName).length > 100) {
      const slash = safeName.lastIndexOf('/');
      if (slash > 0) {
        prefixPart = safeName.slice(0, slash);
        namePart = safeName.slice(slash + 1);
      }
    }

    writeTarString(header, 0, 100, namePart);
    writeTarOctal(header, 100, 8, 0o644); // mode
    writeTarOctal(header, 108, 8, 0); // uid
    writeTarOctal(header, 116, 8, 0); // gid
    writeTarOctal(header, 124, 12, f.bytes.byteLength); // size
    writeTarOctal(header, 136, 12, nowOct); // mtime
    // checksum placeholder: 8 spaces (0x20)
    header.fill(0x20, 148, 156);
    header[156] = 0x30; // '0' regular file
    writeTarString(header, 257, 6, 'ustar');
    header[263] = 0x30; // '0'
    header[264] = 0x30; // '0'
    if (prefixPart) {
      writeTarString(header, 345, 155, prefixPart);
    }

    let checksum = 0;
    for (let b = 0; b < TAR_BLOCK; b++) checksum += header[b];
    const cksumStr = checksum.toString(8).padStart(6, '0');
    writeTarString(header, 148, 6, cksumStr);
    header[154] = 0;
    header[155] = 0x20;

    chunks.push(header);
    if (f.bytes.byteLength > 0) {
      chunks.push(f.bytes);
      const rem = f.bytes.byteLength % TAR_BLOCK;
      if (rem !== 0) {
        chunks.push(new Uint8Array(TAR_BLOCK - rem));
      }
    }
  }

  // Two 512-byte zero trailer blocks
  chunks.push(new Uint8Array(TAR_BLOCK * 2));

  const totalLen = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.byteLength;
  }
  return out;
}

async function readStreamToUint8Array(
  stream: ReadableStream<Uint8Array>,
  maxBytes?: number
): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    if (value && value.byteLength > 0) {
      total += value.byteLength;
      if (maxBytes !== undefined && total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error('Decompressed data exceeds safety limit.');
      }
      chunks.push(value);
    }
  }
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.byteLength;
  }
  return out;
}

/**
 * Compresses bytes to gzip using Web-standard `CompressionStream`.
 */
export async function gzipBytes(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream === 'undefined') {
    throw new Error('CompressionStream is not supported in this runtime.');
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const cs = new CompressionStream('gzip');
  const stream = new Blob([copy]).stream().pipeThrough(cs);
  return readStreamToUint8Array(stream);
}

/**
 * Decompresses gzip bytes using Web-standard `DecompressionStream` with safety byte cap.
 */
export async function gunzipBytes(
  bytes: Uint8Array,
  maxDecompressedBytes: number = MAX_ARCHIVE_TOTAL_BYTES
): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream is not supported in this runtime.');
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const ds = new DecompressionStream('gzip');
  const stream = new Blob([copy]).stream().pipeThrough(ds);
  return readStreamToUint8Array(stream, maxDecompressedBytes);
}
