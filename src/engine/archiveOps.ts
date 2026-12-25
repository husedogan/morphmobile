import JSZip from 'jszip';
import {PickedFile} from '../data/models';
import {isNativeApp} from './nativeBridge';

const MAX_ENTRIES = 4_000;
const DESKTOP_MAX_TOTAL_BYTES = 1024 * 1024 * 1024; // 1 GB safety cap on desktop
const MOBILE_MAX_TOTAL_BYTES = 250 * 1024 * 1024; // 250 MB safety cap on Android WebView / mobile

function getMaxTotalBytes(): number {
  const isMobileUa =
    typeof navigator !== 'undefined' &&
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  return isNativeApp() || isMobileUa ? MOBILE_MAX_TOTAL_BYTES : DESKTOP_MAX_TOTAL_BYTES;
}

function uniqueEntryName(name: string, used: Set<string>): string {
  const clean = (name || 'file').replace(/[/\\]/g, '-');
  if (!used.has(clean)) {
    used.add(clean);
    return clean;
  }
  const dot = clean.lastIndexOf('.');
  const base = dot > 0 ? clean.slice(0, dot) : clean;
  const ext = dot > 0 ? clean.slice(dot) : '';
  let index = 2;
  while (true) {
    const candidate = `${base}-${index}${ext}`;
    if (!used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
    index++;
  }
}

export async function createZipArchive(
  files: PickedFile[],
  onProgress?: (ratio: number, step: string) => void
): Promise<Blob> {
  if (files.length === 0) throw new Error('Nothing to export.');
  const maxBytes = getMaxTotalBytes();
  const totalInputBytes = files.reduce(
    (sum, picked) => sum + (picked.file?.size || picked.size || 0),
    0
  );
  if (totalInputBytes > maxBytes) {
    const limitMb = Math.round(maxBytes / (1024 * 1024));
    throw new Error(
      `Toplam dosya boyutu ZIP bellek sınırını (${limitMb} MB) aşıyor / Total input size exceeds the ${limitMb} MB ZIP memory limit.`
    );
  }
  const zip = new JSZip();
  const used = new Set<string>();

  files.forEach((picked, index) => {
    const entryName = uniqueEntryName(picked.name, used);
    zip.file(entryName, picked.file);
    onProgress?.(((index + 1) / files.length) * 0.4, picked.name);
  });

  return await zip.generateAsync(
    {type: 'blob', compression: 'DEFLATE', compressionOptions: {level: 6}},
    (meta) => {
      onProgress?.(0.4 + (meta.percent / 100) * 0.6, meta.currentFile || 'ZIP');
    }
  );
}

export interface ExtractedEntry {
  name: string;
  blob: Blob;
}

export function isSafeZipEntryPath(entryName: string): boolean {
  if (!entryName || entryName.includes('\0')) {
    return false;
  }
  const normalized = entryName.replace(/\\/g, '/');
  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) {
    return false;
  }
  return !normalized.split('/').some((seg) => seg === '..');
}

/**
 * D-7: Normalizes backslashes to forward slashes and rejects traversal/absolute/NUL archive paths
 * consistently across ZIP, RAR, and 7z extractors.
 */
export function sanitizeArchiveEntryPath(entryPath: string, fallbackName: string): string | null {
  if (!isSafeZipEntryPath(entryPath)) return null;
  const normalized = entryPath.replace(/\\/g, '/');
  const safeParts = normalized
    .split('/')
    .map((seg) => seg.trim())
    .filter((seg) => seg.length > 0 && seg !== '.');
  if (safeParts.length === 0) return fallbackName;
  return safeParts.join('_');
}

export async function extractZipArchive(
  archive: File,
  onProgress?: (ratio: number, step: string) => void
): Promise<ExtractedEntry[]> {
  const zip = await JSZip.loadAsync(archive);
  const entries = Object.values(zip.files).filter((entry) => !entry.dir);

  if (entries.length === 0) throw new Error('Archive is empty.');
  if (entries.length > MAX_ENTRIES) throw new Error('Archive exceeds maximum entry limit.');

  const outputs: ExtractedEntry[] = [];
  const maxBytes = getMaxTotalBytes();
  const limitMb = Math.round(maxBytes / (1024 * 1024));
  let totalBytes = 0;

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const normalized = entry.name.replace(/\\/g, '/');
    if (!isSafeZipEntryPath(normalized)) {
      continue;
    }

    const declaredSize = Number(
      (entry as unknown as {_data?: {uncompressedSize?: number}})._data?.uncompressedSize
    );
    if (Number.isFinite(declaredSize) && declaredSize > 0) {
      if (declaredSize > maxBytes || totalBytes + declaredSize > maxBytes) {
        throw new Error(
          `Arşiv içeriği bellek sınırını (${limitMb} MB) aşıyor / Archive uncompressed size exceeds the ${limitMb} MB memory limit.`
        );
      }
    }

    const blob = await entry.async('blob');
    totalBytes += blob.size;
    if (totalBytes > maxBytes) {
      throw new Error(
        `Arşiv içeriği bellek sınırını (${limitMb} MB) aşıyor / Archive exceeds the ${limitMb} MB memory limit.`
      );
    }

    const cleanName = normalized.split('/').filter(Boolean).join('_') || `file-${i + 1}`;
    outputs.push({name: cleanName, blob});
    onProgress?.((i + 1) / entries.length, cleanName);
  }

  if (outputs.length === 0) throw new Error('No valid files found in archive.');
  return outputs;
}
