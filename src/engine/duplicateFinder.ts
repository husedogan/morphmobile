// [UX-04] Duplicate File Finder (fast byte-size bucketing -> SHA-256 verification)

import {computeBytesHash} from './downloadIntegrity';

export interface DuplicateCandidateItem {
  id: string;
  name: string;
  size: number;
  createdAt: number;
  readBytes?: () => Promise<Uint8Array>;
  computeHash?: () => Promise<string | null>;
}

export interface DuplicateGroup {
  sha256: string;
  size: number;
  items: Array<{id: string; name: string; createdAt: number}>;
  reclaimableBytes: number;
}

export interface DuplicateScanResult {
  groups: DuplicateGroup[];
  totalDuplicateFiles: number;
  totalReclaimableBytes: number;
}

export async function findDuplicateFiles(
  candidates: DuplicateCandidateItem[]
): Promise<DuplicateScanResult> {
  // Phase 1: Bucket strictly by exact byte size (skip empty/unique sizes immediately)
  const bySize = new Map<number, DuplicateCandidateItem[]>();
  for (const item of candidates) {
    if (item.size <= 0) continue;
    const bucket = bySize.get(item.size) ?? [];
    bucket.push(item);
    bySize.set(item.size, bucket);
  }

  // Phase 2: Hash only size-colliding buckets with SHA-256 (unified across IDB blobs & native disk files)
  const byHash = new Map<string, {size: number; items: Array<{id: string; name: string; createdAt: number}>}>();
  for (const [size, bucket] of bySize.entries()) {
    if (bucket.length < 2) continue;
    for (const item of bucket) {
      try {
        let sha: string | null = null;
        if (item.computeHash) {
          sha = await item.computeHash();
        } else if (item.readBytes) {
          const bytes = await item.readBytes();
          sha = await computeBytesHash(bytes, 'SHA-256');
        }
        if (!sha) continue;
        const normalizedSha = sha.trim().toLowerCase();
        const existing = byHash.get(normalizedSha) ?? {size, items: []};
        existing.items.push({id: item.id, name: item.name, createdAt: item.createdAt});
        byHash.set(normalizedSha, existing);
      } catch {
        // Skip unreadable item without crashing the whole scan
      }
    }
  }

  const groups: DuplicateGroup[] = [];
  let totalDuplicateFiles = 0;
  let totalReclaimableBytes = 0;

  for (const [sha256, entry] of byHash.entries()) {
    if (entry.items.length < 2) continue;
    // Keep oldest/newest sorted deterministically (oldest first)
    const sorted = [...entry.items].sort((a, b) => a.createdAt - b.createdAt);
    const dupCount = sorted.length - 1;
    const reclaimableBytes = dupCount * entry.size;
    totalDuplicateFiles += dupCount;
    totalReclaimableBytes += reclaimableBytes;
    groups.push({sha256, size: entry.size, items: sorted, reclaimableBytes});
  }

  groups.sort((a, b) => b.reclaimableBytes - a.reclaimableBytes);
  return {groups, totalDuplicateFiles, totalReclaimableBytes};
}
