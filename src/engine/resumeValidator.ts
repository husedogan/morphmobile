// [DL-07] Safe .morphpart new-link resume verification (ETag, Range, size, first/last 64KB byte check)

export interface PartFileMeta {
  url: string;
  fileName: string;
  totalBytes: number;
  downloadedBytes: number;
  etag?: string;
  lastModified?: string;
  first64kBytes?: Uint8Array;
  last64kBytes?: Uint8Array;
}

export type ResumeValidationFailureCode =
  | 'EXPIRED_LINK'
  | 'HTTP_ERROR'
  | 'NO_RANGE_SUPPORT'
  | 'SIZE_MISMATCH'
  | 'ETAG_MISMATCH'
  | 'LAST_MODIFIED_MISMATCH'
  | 'BYTE_MISMATCH'
  | 'NETWORK_ERROR';

export interface ResumeValidationResult {
  canResume: boolean;
  code?: ResumeValidationFailureCode;
  messageTr: string;
  messageEn: string;
  remoteSize?: number;
  remoteEtag?: string;
  remoteLastModified?: string;
  supportsRange?: boolean;
  byteVerified?: boolean;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const SAMPLE_WINDOW = 65536; // 64 KB

export function isStrongEtag(etag?: string | null): boolean {
  if (!etag) return false;
  const trimmed = etag.trim();
  if (!trimmed) return false;
  return !trimmed.startsWith('W/') && !trimmed.startsWith('w/');
}

export function normalizeEtag(etag?: string | null): string {
  return (etag || '').trim();
}

export function parseContentRangeTotal(header?: string | null): number | null {
  if (!header) return null;
  const m = /bytes\s+\d+-\d+\/(\d+|\*)/i.exec(header.trim());
  if (!m || m[1] === '*') return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function diagnoseExpiredDownloadStatus(status: number): {
  expired: boolean;
  hintTr: string;
  hintEn: string;
} {
  if (status === 401 || status === 403 || status === 410) {
    return {
      expired: true,
      hintTr:
        status === 410
          ? 'İndirme bağlantısının süresi dolmuş (HTTP 410). Tarayıcıdan yeni bağlantıyı yapıştırıp kaldığınız yerden devam edebilirsiniz.'
          : 'Bağlantı yetkisi/süresi dolmuş (HTTP ' + status + '). Yeni bağlantı yapıştırarak kaldığınız yerden devam edebilirsiniz.',
      hintEn:
        status === 410
          ? 'Download link expired (HTTP 410). Paste a fresh link to safely resume from your partial file.'
          : 'Link authorization expired (HTTP ' + status + '). Paste a fresh link to safely resume.',
    };
  }
  return {
    expired: false,
    hintTr: `Sunucu yanıtı: HTTP ${status}`,
    hintEn: `Server responded: HTTP ${status}`,
  };
}

/**
 * Validates whether a new URL points to the EXACT same binary resource as a local .morphpart file.
 * Rules:
 * - Never allows silent merge if server lacks byte-range support, size mismatches, strong ETag mismatches,
 *   or sampled first/last 64KB bytes mismatch.
 * - Weak ETag (W/"...") does NOT auto-approve; forces byte-level verification when local sample bytes exist.
 */
export async function validateResumeTarget(
  newUrl: string,
  partMeta: PartFileMeta,
  options?: {
    fetchImpl?: FetchLike;
    headers?: Record<string, string>;
  }
): Promise<ResumeValidationResult> {
  const doFetch: FetchLike = options?.fetchImpl ?? ((u, init) => fetch(u, init));
  const extraHeaders = options?.headers ?? {};

  try {
    const headResp = await doFetch(newUrl, {
      method: 'HEAD',
      headers: extraHeaders,
    });

    if (headResp.status === 401 || headResp.status === 403 || headResp.status === 410) {
      const diag = diagnoseExpiredDownloadStatus(headResp.status);
      return {
        canResume: false,
        code: 'EXPIRED_LINK',
        messageTr: diag.hintTr,
        messageEn: diag.hintEn,
      };
    }
    if (!headResp.ok) {
      return {
        canResume: false,
        code: 'HTTP_ERROR',
        messageTr: `Yeni bağlantı doğrulanamadı (HTTP ${headResp.status}).`,
        messageEn: `Could not verify new link (HTTP ${headResp.status}).`,
      };
    }

    const acceptRanges = (headResp.headers.get('accept-ranges') || '').toLowerCase();
    const contentLengthRaw = headResp.headers.get('content-length');
    const remoteSize = contentLengthRaw ? Number(contentLengthRaw) : undefined;
    const remoteEtag = normalizeEtag(headResp.headers.get('etag')) || undefined;
    const remoteLastModified = (headResp.headers.get('last-modified') || '').trim() || undefined;

    // 1. Check Range support explicitly via HEAD or fallback 0-0 probe
    let supportsRange = acceptRanges.includes('bytes');
    let resolvedSize = Number.isFinite(remoteSize) && (remoteSize as number) > 0 ? remoteSize : undefined;

    if (!supportsRange) {
      const probe = await doFetch(newUrl, {
        method: 'GET',
        headers: {...extraHeaders, Range: 'bytes=0-0'},
      });
      if (probe.status === 206) {
        supportsRange = true;
        const fromRange = parseContentRangeTotal(probe.headers.get('content-range'));
        if (fromRange) resolvedSize = fromRange;
      } else {
        return {
          canResume: false,
          code: 'NO_RANGE_SUPPORT',
          supportsRange: false,
          messageTr: 'Sunucu kısmi indirme (Range: bytes) desteklemiyor. Güvenli devam ettirme yapılamaz.',
          messageEn: 'Server does not support byte-range requests. Safe resume is not possible.',
        };
      }
    }

    // 2. Check exact total size if known on both sides
    if (partMeta.totalBytes > 0 && resolvedSize !== undefined && resolvedSize !== partMeta.totalBytes) {
      return {
        canResume: false,
        code: 'SIZE_MISMATCH',
        remoteSize: resolvedSize,
        supportsRange,
        messageTr: `Dosya boyutu uyuşmuyor (yerel: ${partMeta.totalBytes} B, yeni link: ${resolvedSize} B). Dosya bozulmaması için devam engellendi.`,
        messageEn: `File size mismatch (local: ${partMeta.totalBytes} B, new link: ${resolvedSize} B). Resume blocked to prevent corruption.`,
      };
    }

    // 3. Strong ETag comparison
    const localStrong = isStrongEtag(partMeta.etag);
    const remoteStrong = isStrongEtag(remoteEtag);
    if (localStrong && remoteStrong && normalizeEtag(partMeta.etag) !== normalizeEtag(remoteEtag)) {
      return {
        canResume: false,
        code: 'ETAG_MISMATCH',
        remoteSize: resolvedSize,
        remoteEtag,
        supportsRange,
        messageTr: 'Yeni bağlantının ETag imzası farklı; bu dosya farklı bir sürüm olabilir.',
        messageEn: 'New link ETag differs; this may be a different file version.',
      };
    }

    // 4. Last-Modified mismatch check (only blocks when no strong ETag match and no byte sample to prove identity)
    const hasByteSample = Boolean(partMeta.first64kBytes && partMeta.first64kBytes.byteLength > 0);
    if (
      !localStrong &&
      partMeta.lastModified &&
      remoteLastModified &&
      partMeta.lastModified !== remoteLastModified &&
      !hasByteSample
    ) {
      return {
        canResume: false,
        code: 'LAST_MODIFIED_MISMATCH',
        remoteSize: resolvedSize,
        remoteLastModified,
        supportsRange,
        messageTr: 'Dosyanın değişiklik tarihi (Last-Modified) uyuşmuyor; sıfırdan indirme önerilir.',
        messageEn: 'File Last-Modified header differs; fresh download recommended.',
      };
    }

    // 5. Byte-for-byte first/last 64KB verification (mandatory when sample exists, especially for weak/missing ETag)
    let byteVerified = false;
    if (partMeta.first64kBytes && partMeta.first64kBytes.byteLength > 0) {
      const sampleLen = Math.min(SAMPLE_WINDOW, partMeta.first64kBytes.byteLength);
      const r1 = await doFetch(newUrl, {
        method: 'GET',
        headers: {...extraHeaders, Range: `bytes=0-${sampleLen - 1}`},
      });
      if (r1.status !== 206) {
        return {
          canResume: false,
          code: 'NO_RANGE_SUPPORT',
          supportsRange: false,
          messageTr: 'Sunucu 64KB doğrulama aralığını HTTP 206 ile döndürmedi.',
          messageEn: 'Server did not honor 64KB verification range with HTTP 206.',
        };
      }
      const remoteFirst = new Uint8Array(await r1.arrayBuffer());
      const localSlice = partMeta.first64kBytes.subarray(0, sampleLen);
      if (!bytesEqual(remoteFirst, localSlice)) {
        return {
          canResume: false,
          code: 'BYTE_MISMATCH',
          remoteSize: resolvedSize,
          remoteEtag,
          supportsRange: true,
          byteVerified: false,
          messageTr: 'İlk 64 KB bayt doğrulaması uyuşmadı! Dosya içeriği farklı, birleştirme iptal edildi.',
          messageEn: 'First 64 KB byte check failed! Content differs, resume aborted.',
        };
      }
      byteVerified = true;
    }

    if (
      partMeta.last64kBytes &&
      partMeta.last64kBytes.byteLength > 0 &&
      partMeta.downloadedBytes >= partMeta.last64kBytes.byteLength
    ) {
      const tailLen = Math.min(SAMPLE_WINDOW, partMeta.last64kBytes.byteLength);
      const startOffset = partMeta.downloadedBytes - tailLen;
      const endOffset = partMeta.downloadedBytes - 1;
      const r2 = await doFetch(newUrl, {
        method: 'GET',
        headers: {...extraHeaders, Range: `bytes=${startOffset}-${endOffset}`},
      });
      if (r2.status !== 206) {
        return {
          canResume: false,
          code: 'NO_RANGE_SUPPORT',
          supportsRange: false,
          messageTr: 'Sunucu son 64 KB doğrulama aralığını desteklemedi.',
          messageEn: 'Server did not support tail 64 KB verification range.',
        };
      }
      const remoteTail = new Uint8Array(await r2.arrayBuffer());
      const localTail = partMeta.last64kBytes.subarray(partMeta.last64kBytes.byteLength - tailLen);
      if (!bytesEqual(remoteTail, localTail)) {
        return {
          canResume: false,
          code: 'BYTE_MISMATCH',
          remoteSize: resolvedSize,
          remoteEtag,
          supportsRange: true,
          byteVerified: false,
          messageTr: 'Kaldığınız noktadaki son 64 KB bayt doğrulaması uyuşmadı! Birleştirme iptal edildi.',
          messageEn: 'Tail 64 KB byte check at resume offset failed! Merge aborted.',
        };
      }
      byteVerified = true;
    }

    return {
      canResume: true,
      remoteSize: resolvedSize,
      remoteEtag,
      remoteLastModified,
      supportsRange: true,
      byteVerified,
      messageTr: byteVerified
        ? 'Yeni bağlantı doğrulandı (Range + 64 KB bayt eşleşti). Kaldığınız yerden devam edebilirsiniz.'
        : 'Yeni bağlantı doğrulandı (Range + boyut/ETag eşleşti). Kaldığınız yerden devam edebilirsiniz.',
      messageEn: byteVerified
        ? 'New link verified (Range + 64 KB byte match). Ready to resume.'
        : 'New link verified (Range + size/ETag match). Ready to resume.',
    };
  } catch (err) {
    return {
      canResume: false,
      code: 'NETWORK_ERROR',
      messageTr: `Doğrulama sırasında ağ hatası: ${err instanceof Error ? err.message : 'Bilinmeyen hata'}`,
      messageEn: `Network error during verification: ${err instanceof Error ? err.message : 'Unknown error'}`,
    };
  }
}
