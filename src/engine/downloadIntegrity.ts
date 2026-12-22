/**
 * DL-04 / I-08 / EX-03 / N-04:
 * Local SHA-256, SHA-512, and MD5 digest computation, HTTP integrity header parsing,
 * GitHub release asset digest extraction, and honest unverified-file badge status.
 * Zero external dependencies.
 */

export type HashAlgo = 'SHA-256' | 'SHA-512' | 'MD5';

export interface ParsedHeaderChecksums {
  sha256?: string;
  md5?: string;
}

export interface IntegrityVerificationResult {
  status: 'verified' | 'mismatch' | 'unverified';
  algorithm?: HashAlgo;
  actualHash?: string;
  expectedHash?: string;
  sizeMatch?: boolean;
  reason?: string;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function base64ToHex(b64: string): string | null {
  try {
    const clean = b64.trim();
    if (!clean) return null;
    const bin =
      typeof atob === 'function'
        ? atob(clean)
        : Buffer.from(clean, 'base64').toString('binary');
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytesToHex(bytes);
  } catch {
    return null;
  }
}

/** Pure-JS RFC 1321 MD5 for N-04 hash comparison & Content-MD5 verification (zero deps). */
export function computeMd5Hex(input: Uint8Array): string {
  const s = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) {
    K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }

  const origLen = input.length;
  const bitLen = origLen * 8;
  const paddedLen = (((origLen + 8) >> 6) + 1) << 6;
  const msg = new Uint8Array(paddedLen);
  msg.set(input);
  msg[origLen] = 0x80;

  const dv = new DataView(msg.buffer);
  dv.setUint32(paddedLen - 8, bitLen >>> 0, true);
  dv.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000) >>> 0, true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let offset = 0; offset < paddedLen; offset += 64) {
    const M = new Uint32Array(16);
    for (let j = 0; j < 16; j++) M[j] = dv.getUint32(offset + j * 4, true);

    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;

    for (let i = 0; i < 64; i++) {
      let F: number;
      let g: number;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      const tmp = (F + A + K[i] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      const shift = s[i];
      B = (B + (((tmp << shift) | (tmp >>> (32 - shift))) >>> 0)) >>> 0;
    }

    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const outDv = new DataView(out.buffer);
  outDv.setUint32(0, a0, true);
  outDv.setUint32(4, b0, true);
  outDv.setUint32(8, c0, true);
  outDv.setUint32(12, d0, true);
  return bytesToHex(out);
}

export async function computeBytesHash(bytes: Uint8Array, algo: HashAlgo = 'SHA-256'): Promise<string> {
  if (algo === 'MD5') return computeMd5Hex(bytes);
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const digest = await globalThis.crypto.subtle.digest(algo, buf);
  return bytesToHex(new Uint8Array(digest));
}

export async function computeBlobHash(blob: Blob, algo: HashAlgo = 'SHA-256'): Promise<string> {
  const arr = new Uint8Array(await blob.arrayBuffer());
  return computeBytesHash(arr, algo);
}

export function normalizeHexDigest(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/^(sha-?256|sha-?512|md5)\s*[:=]\s*/i, '')
    .replace(/\s+/g, '')
    .toLowerCase();
}

export function detectHashAlgoFromHex(hex: string): HashAlgo | null {
  const clean = normalizeHexDigest(hex);
  if (/^[0-9a-f]{64}$/.test(clean)) return 'SHA-256';
  if (/^[0-9a-f]{128}$/.test(clean)) return 'SHA-512';
  if (/^[0-9a-f]{32}$/.test(clean)) return 'MD5';
  return null;
}

/** D-01: Pure helper detecting hash algorithm from expected hex string length (32 -> MD5, 64 -> SHA-256, 128 -> SHA-512). */
export function detectHashAlgorithm(expectedHash: string): 'SHA-256' | 'SHA-512' | 'MD5' | null {
  return detectHashAlgoFromHex(expectedHash);
}

export interface BlobChecksumVerificationResult {
  ok: boolean;
  algorithm: HashAlgo | null;
  expected: string;
  actual: string;
}

/** D-01: Verifies a downloaded Blob or File against an expected hex digest (MD5 / SHA-256 / SHA-512). */
export async function verifyBlobOrFileChecksum(
  blob: Blob,
  expectedHash: string
): Promise<BlobChecksumVerificationResult> {
  const expected = normalizeHexDigest(expectedHash);
  const algorithm = detectHashAlgorithm(expected);
  if (!algorithm) {
    return {
      ok: false,
      algorithm: null,
      expected,
      actual: '',
    };
  }
  const actual = await computeBlobHash(blob, algorithm);
  return {
    ok: actual === expected,
    algorithm,
    expected,
    actual,
  };
}

export function parseChecksumFromHeaders(
  headers: Headers | Record<string, string | undefined>
): ParsedHeaderChecksums {
  const get = (name: string): string | null => {
    if (typeof (headers as Headers).get === 'function') {
      return (headers as Headers).get(name);
    }
    const lower = name.toLowerCase();
    for (const [k, v] of Object.entries(headers as Record<string, string | undefined>)) {
      if (k.toLowerCase() === lower && typeof v === 'string') return v;
    }
    return null;
  };

  const out: ParsedHeaderChecksums = {};
  const contentMd5 = get('content-md5');
  if (contentMd5) {
    const hex = /^[0-9a-f]{32}$/i.test(contentMd5.trim())
      ? contentMd5.trim().toLowerCase()
      : base64ToHex(contentMd5);
    if (hex && hex.length === 32) out.md5 = hex;
  }

  const digest = get('digest') || get('repr-digest');
  if (digest) {
    const shaMatch = digest.match(/sha-?256\s*=\s*:?([A-Za-z0-9+/=_-]+):?/i);
    if (shaMatch?.[1]) {
      const hex = /^[0-9a-f]{64}$/i.test(shaMatch[1])
        ? shaMatch[1].toLowerCase()
        : base64ToHex(shaMatch[1]);
      if (hex && hex.length === 64) out.sha256 = hex;
    }
  }

  const googHash = get('x-goog-hash');
  if (googHash && !out.md5) {
    const m = googHash.match(/md5=([A-Za-z0-9+/=]+)/i);
    if (m?.[1]) {
      const hex = base64ToHex(m[1]);
      if (hex && hex.length === 32) out.md5 = hex;
    }
  }

  return out;
}

/** Extracts normalized 64-char sha256 hex from GitHub Release asset.digest ("sha256:...") */
export function extractGithubAssetDigest(asset: {digest?: string | null} | null | undefined): string | undefined {
  const clean = normalizeHexDigest(asset?.digest);
  return /^[0-9a-f]{64}$/.test(clean) ? clean : undefined;
}

export async function verifyDownloadedBlob(
  blob: Blob,
  expected: {sha256?: string; sha512?: string; md5?: string; expectedSize?: number}
): Promise<IntegrityVerificationResult> {
  if (typeof expected.expectedSize === 'number' && expected.expectedSize > 0 && blob.size !== expected.expectedSize) {
    return {
      status: 'mismatch',
      sizeMatch: false,
      reason: `size-mismatch (${blob.size} != ${expected.expectedSize})`,
    };
  }

  const norm256 = normalizeHexDigest(expected.sha256);
  if (norm256) {
    const actual = await computeBlobHash(blob, 'SHA-256');
    return actual === norm256
      ? {status: 'verified', algorithm: 'SHA-256', actualHash: actual, expectedHash: norm256, sizeMatch: true}
      : {status: 'mismatch', algorithm: 'SHA-256', actualHash: actual, expectedHash: norm256, sizeMatch: true, reason: 'sha256-mismatch'};
  }

  const norm512 = normalizeHexDigest(expected.sha512);
  if (norm512) {
    const actual = await computeBlobHash(blob, 'SHA-512');
    return actual === norm512
      ? {status: 'verified', algorithm: 'SHA-512', actualHash: actual, expectedHash: norm512, sizeMatch: true}
      : {status: 'mismatch', algorithm: 'SHA-512', actualHash: actual, expectedHash: norm512, sizeMatch: true, reason: 'sha512-mismatch'};
  }

  const normMd5 = normalizeHexDigest(expected.md5);
  if (normMd5) {
    const actual = await computeBlobHash(blob, 'MD5');
    return actual === normMd5
      ? {status: 'verified', algorithm: 'MD5', actualHash: actual, expectedHash: normMd5, sizeMatch: true}
      : {status: 'mismatch', algorithm: 'MD5', actualHash: actual, expectedHash: normMd5, sizeMatch: true, reason: 'md5-mismatch'};
  }

  return {
    status: 'unverified',
    sizeMatch: true,
    reason: 'no-upstream-checksum',
  };
}

/** EX-03: Returns honest user-facing integrity badge state for large files and APK releases. */
export function getIntegrityBadgeState(
  result: IntegrityVerificationResult,
  lang: 'tr' | 'en'
): {tone: 'ok' | 'warn' | 'error'; label: string} {
  if (result.status === 'verified') {
    return {
      tone: 'ok',
      label: lang === 'tr' ? `${result.algorithm || 'SHA-256'} doğrulandı` : `${result.algorithm || 'SHA-256'} verified`,
    };
  }
  if (result.status === 'mismatch') {
    return {
      tone: 'error',
      label: lang === 'tr' ? 'Bütünlük uyuşmazlığı! Dosya bozuk olabilir' : 'Integrity mismatch! File may be corrupted',
    };
  }
  return {
    tone: 'warn',
    label: lang === 'tr' ? 'Hash doğrulanamadı (kaynak özet sunmadı)' : 'Hash unverified (no upstream digest)',
  };
}
