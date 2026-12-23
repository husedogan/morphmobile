import React, {useEffect, useRef, useState} from 'react';
import {MorphTabBar} from './MorphTabBar';
import {
  CheckCircle2,
  Copy,
  FolderPlus,
  Loader2,
  MapPin,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {Lang} from '../data/i18n';
import {ExportItem, formatBytes} from '../data/models';
import {DuplicateGroup, DuplicateScanResult, findDuplicateFiles} from '../engine/duplicateFinder';
import {
  DeepMetadataReport,
  ExifSummary,
  inspectDeepMetadata,
  readImageExif,
  stripJpegMetadataLossless,
} from '../engine/exifReader';
import {Directory} from '@capacitor/filesystem';
import {
  SmartAlbum,
  deleteExportItem,
  deleteSmartAlbum,
  filterItemsBySmartAlbum,
  listSmartAlbums,
  listTrashedItems,
  purgeExpiredTrash,
  restoreAllTrashedItems,
  restoreExportItem,
  saveSmartAlbum,
  setItemTags,
  updateExportItemBlob,
} from '../engine/libraryDb';
import {isNativeApp, writeBlobToNativeChunked} from '../engine/nativeBridge';
import {Capacitor} from '@capacitor/core';
import {hashNativeFileStreaming} from '../engine/morphEnginesBridge';
import {useModalFocusTrap} from '../utils/focusTrap';

export interface LibrarySmartDrawerProps {
  open: boolean;
  lang: Lang;
  items: ExportItem[];
  trashRetentionDays?: number;
  showDeepMetadata?: boolean;
  onChanged: () => void;
  onApplySmartAlbumFilter?: (itemIds: string[] | null, albumName?: string) => void;
  onToast?: (msg: string) => void;
  onClose: () => void;
}

type SmartTab = 'trash' | 'duplicates' | 'tags' | 'privacy';

interface ExifAuditLeak {
  item: ExportItem;
  exif: ExifSummary;
  deep: DeepMetadataReport;
}

interface ExifAuditResult {
  scannedCount: number;
  leaks: ExifAuditLeak[];
  gpsCount: number;
  c2paCount: number;
  aiCount: number;
}

/** D-07: Re-encodes an image blob through an offscreen canvas to strip all EXIF/GPS/IPTC metadata. */
async function stripImageMetadataViaCanvas(blob: Blob, preferredMime?: string): Promise<Blob | null> {
  const outputMime =
    preferredMime && /^image\/(jpeg|png|webp)$/i.test(preferredMime)
      ? preferredMime.toLowerCase()
      : 'image/jpeg';
  const quality = outputMime === 'image/png' ? undefined : 0.92;

  if (typeof createImageBitmap === 'function') {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(blob);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(bitmap, 0, 0);
      return await new Promise<Blob | null>((resolve) => {
        canvas.toBlob((out) => resolve(out), outputMime, quality);
      });
    } catch {
      // Fallback to HTMLImageElement below
    } finally {
      try {
        bitmap?.close();
      } catch {
        // Ignore close error
      }
    }
  }

  return await new Promise<Blob | null>((resolve) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx || canvas.width <= 0 || canvas.height <= 0) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        canvas.toBlob((out) => resolve(out), outputMime, quality);
      } catch {
        resolve(null);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };
    img.src = objectUrl;
  });
}

export const LibrarySmartDrawer: React.FC<LibrarySmartDrawerProps> = ({
  open,
  lang,
  items,
  trashRetentionDays = 14,
  showDeepMetadata = false,
  onChanged,
  onApplySmartAlbumFilter,
  onToast,
  onClose,
}) => {
  const isTr = lang === 'tr';
  const retentionDays = Math.max(1, Math.floor(trashRetentionDays || 14));
  const [tab, setTab] = useState<SmartTab>('trash');
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useModalFocusTrap(dialogRef, open);

  // UX-03 Trash
  const [trashed, setTrashed] = useState<ExportItem[]>([]);
  const [loadingTrash, setLoadingTrash] = useState(false);

  // UX-04 Duplicates
  const [scanningDups, setScanningDups] = useState(false);
  const [dupResult, setDupResult] = useState<DuplicateScanResult | null>(null);

  // UX-02 Tags & Smart Albums
  const [albums, setAlbums] = useState<SmartAlbum[]>([]);
  const [albumName, setAlbumName] = useState('');
  const [albumTag, setAlbumTag] = useState('');
  const [albumMime, setAlbumMime] = useState('');
  const [tagTargetId, setTagTargetId] = useState('');
  const [tagInput, setTagInput] = useState('');

  // D-07 Privacy / EXIF Audit
  const [scanningExif, setScanningExif] = useState(false);
  const [strippingExif, setStrippingExif] = useState(false);
  const [exifAudit, setExifAudit] = useState<ExifAuditResult | null>(null);

  const reloadMeta = async () => {
    setLoadingTrash(true);
    try {
      const [tList, aList] = await Promise.all([listTrashedItems(), listSmartAlbums()]);
      setTrashed(tList);
      setAlbums(aList);
    } finally {
      setLoadingTrash(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    void reloadMeta();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const runDuplicateScan = async () => {
    setScanningDups(true);
    try {
      const blobItems = items.filter((it) => it.blob && it.blob.size > 0 && it.size > 0);
      const res = await findDuplicateFiles(
        blobItems.map((it) => ({
          id: it.id,
          name: it.name,
          size: it.size,
          createdAt: it.createdAt,
          readBytes: async () => new Uint8Array(await it.blob.arrayBuffer()),
        }))
      );

      // S1-14: On Android, stream-hash disk-backed files (blob.size === 0) via native SHA-256 instead of hashing 0 bytes
      const mergedGroups: DuplicateGroup[] = [...res.groups];
      let totalDuplicateFiles = res.totalDuplicateFiles;
      let totalReclaimableBytes = res.totalReclaimableBytes;

      if (isNativeApp()) {
        const diskItems = items.filter(
          (it) => (!it.blob || it.blob.size === 0) && it.size > 0 && Boolean(it.nativeUri || it.nativePath)
        );
        const bySize = new Map<number, ExportItem[]>();
        for (const it of diskItems) {
          const bucket = bySize.get(it.size) ?? [];
          bucket.push(it);
          bySize.set(it.size, bucket);
        }
        const byHash = new Map<string, {size: number; items: Array<{id: string; name: string; createdAt: number}>}>();
        for (const [size, bucket] of bySize.entries()) {
          if (bucket.length < 2) continue;
          for (const it of bucket) {
            const targetPath = it.nativeUri || it.nativePath || '';
            if (!targetPath) continue;
            const hashed = await hashNativeFileStreaming(targetPath, 'SHA-256');
            if (!hashed?.hex) continue;
            const entry = byHash.get(hashed.hex) ?? {size, items: []};
            entry.items.push({id: it.id, name: it.name, createdAt: it.createdAt});
            byHash.set(hashed.hex, entry);
          }
        }
        for (const [sha256, entry] of byHash.entries()) {
          if (entry.items.length < 2) continue;
          const sorted = [...entry.items].sort((a, b) => a.createdAt - b.createdAt);
          const dupCount = sorted.length - 1;
          const reclaimableBytes = dupCount * entry.size;
          totalDuplicateFiles += dupCount;
          totalReclaimableBytes += reclaimableBytes;
          mergedGroups.push({sha256, size: entry.size, items: sorted, reclaimableBytes});
        }
        mergedGroups.sort((a, b) => b.reclaimableBytes - a.reclaimableBytes);
      }

      setDupResult({groups: mergedGroups, totalDuplicateFiles, totalReclaimableBytes});
    } finally {
      setScanningDups(false);
    }
  };

  const handleCleanDuplicates = async () => {
    if (!dupResult || dupResult.groups.length === 0) return;
    let removed = 0;
    for (const g of dupResult.groups) {
      // Keep the newest copy (last item in sorted oldest-first list), remove older duplicates
      const toRemove = g.items.slice(0, -1);
      for (const dup of toRemove) {
        await deleteExportItem(dup.id);
        removed += 1;
      }
    }
    setDupResult(null);
    onChanged();
    onToast?.(
      isTr
        ? `${removed} yinelenen dosya temizlendi.`
        : `${removed} duplicate file(s) removed.`
    );
  };

  const handleSaveTag = async () => {
    const id = tagTargetId || items[0]?.id;
    if (!id) return;
    const list = tagInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const saved = await setItemTags(id, list);
    onChanged();
    setTagInput('');
    onToast?.(
      isTr
        ? `Etiketler güncellendi (${saved.length}).`
        : `Tags updated (${saved.length}).`
    );
  };

  const handleCreateAlbum = async () => {
    const name = albumName.trim();
    if (!name) return;
    const album: SmartAlbum = {
      id: `alb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      rule: {
        tag: albumTag.trim() || undefined,
        mimePrefixes: albumMime ? [albumMime] : undefined,
      },
      createdAt: Date.now(),
    };
    await saveSmartAlbum(album);
    setAlbumName('');
    setAlbumTag('');
    await reloadMeta();
  };

  const imageItemsWithBlob = items.filter(
    (it) =>
      it.mime.startsWith('image/') &&
      ((it.blob && it.blob.size > 0) || (isNativeApp() && Boolean(it.nativeUri)))
  );

  const resolveImageBlob = async (it: ExportItem): Promise<Blob | null> => {
    if (it.blob && it.blob.size > 0) return it.blob;
    if (isNativeApp() && it.nativeUri) {
      try {
        const resp = await fetch(Capacitor.convertFileSrc(it.nativeUri));
        if (resp.ok) {
          const b = await resp.blob();
          if (b && b.size > 0) return b;
        }
      } catch {
        // ignore unreadable native uri
      }
    }
    return null;
  };

  const runExifPrivacyAudit = async () => {
    setScanningExif(true);
    try {
      const leaks: ExifAuditLeak[] = [];
      let gpsCount = 0;
      let c2paCount = 0;
      let aiCount = 0;
      let scannedCount = 0;
      for (const it of imageItemsWithBlob) {
        const imgBlob = await resolveImageBlob(it);
        if (!imgBlob || imgBlob.size <= 0) continue;
        scannedCount += 1;
        const [exif, deep] = await Promise.all([
          readImageExif(imgBlob),
          inspectDeepMetadata(imgBlob),
        ]);
        const hasAny =
          exif.hasExif ||
          deep.hasExif ||
          deep.hasGps ||
          deep.hasXmp ||
          deep.hasIptc ||
          deep.hasC2pa ||
          deep.hasAiPrompt;
        if (hasAny) {
          leaks.push({item: {...it, blob: imgBlob}, exif, deep});
          if (exif.gps || deep.hasGps) gpsCount += 1;
          if (deep.hasC2pa) c2paCount += 1;
          if (deep.hasAiPrompt) aiCount += 1;
        }
      }
      setExifAudit({
        scannedCount,
        leaks,
        gpsCount,
        c2paCount,
        aiCount,
      });
    } finally {
      setScanningExif(false);
    }
  };

  const handleStripAllMetadata = async () => {
    if (!exifAudit || exifAudit.leaks.length === 0) return;
    setStrippingExif(true);
    try {
      let cleaned = 0;
      let losslessCount = 0;
      const remaining: ExifAuditLeak[] = [];
      for (const entry of exifAudit.leaks) {
        const sourceBlob = await resolveImageBlob(entry.item);
        if (!sourceBlob || sourceBlob.size <= 0) {
          remaining.push(entry);
          continue;
        }
        const isJpeg =
          entry.item.mime === 'image/jpeg' || /\.jpe?g$/i.test(entry.item.name);
        let cleanBlob: Blob | null = null;
        if (isJpeg) {
          try {
            const stripped = await stripJpegMetadataLossless(sourceBlob);
            if (stripped && stripped.size > 0 && stripped.size <= sourceBlob.size) {
              cleanBlob = stripped;
              losslessCount += 1;
            }
          } catch {
            cleanBlob = null;
          }
        }
        if (!cleanBlob) {
          cleanBlob = await stripImageMetadataViaCanvas(sourceBlob, entry.item.mime);
        }
        if (!cleanBlob || cleanBlob.size <= 0) {
          remaining.push(entry);
          continue;
        }
        let clearNativeRef = false;
        let updatedNativeUri: string | undefined;
        if (isNativeApp() && entry.item.nativeUri) {
          if (entry.item.nativePath) {
            try {
              const validDirs = Object.values(Directory) as string[];
              const targetDir: Directory =
                entry.item.nativeDirectory && validDirs.includes(entry.item.nativeDirectory)
                  ? (entry.item.nativeDirectory as Directory)
                  : Directory.ExternalStorage;
              const writtenUri = await writeBlobToNativeChunked(
                cleanBlob,
                entry.item.nativePath,
                targetDir
              );
              updatedNativeUri = writtenUri || entry.item.nativeUri;
            } catch (diskErr) {
              console.warn('[Morph] EXIF disk overwrite failed; detaching stale nativeUri:', diskErr);
              clearNativeRef = true;
            }
          } else {
            clearNativeRef = true;
          }
        }
        const ok = await updateExportItemBlob(entry.item.id, cleanBlob, {
          mime: cleanBlob.type || entry.item.mime,
          clearNativeRef,
          nativeUri: updatedNativeUri,
        });
        if (ok) {
          cleaned += 1;
        } else {
          remaining.push(entry);
        }
      }
      setExifAudit({
        scannedCount: exifAudit.scannedCount,
        leaks: remaining,
        gpsCount: remaining.filter((r) => Boolean(r.exif.gps || r.deep.hasGps)).length,
        c2paCount: remaining.filter((r) => r.deep.hasC2pa).length,
        aiCount: remaining.filter((r) => r.deep.hasAiPrompt).length,
      });
      if (cleaned > 0) {
        onChanged();
        onToast?.(
          isTr
            ? `${cleaned} görselden üstveri temizlendi${losslessCount > 0 ? ` (${losslessCount} kayıpsız JPEG)` : ''}.`
            : `Stripped metadata from ${cleaned} image(s)${losslessCount > 0 ? ` (${losslessCount} lossless JPEG)` : ''}.`
        );
      } else {
        onToast?.(
          isTr
            ? 'Görseller yeniden kodlanamadı.'
            : 'Could not re-encode the selected image(s).'
        );
      }
    } finally {
      setStrippingExif(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-2 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isTr ? 'Kitaplık Akıllı Araçları' : 'Library Smart Tools'}
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
          <div>
            <h2 className="text-sm font-extrabold text-[var(--ink)]">
              {isTr ? 'Çöp Kutusu, Yinelenenler & Etiketler' : 'Trash, Duplicates & Tags'}
            </h2>
            <p className="text-[11px] text-[var(--muted)]">
              {isTr
                ? `${retentionDays} günlük geri dönüşüm, SHA-256 yinelenen bulucu ve akıllı albümler`
                : `${retentionDays}-day trash recovery, SHA-256 duplicate finder & smart albums`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isTr ? 'Kapat' : 'Close'}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-[var(--line)] px-3 py-2">
          <MorphTabBar
            ariaLabel={isTr ? 'Kitaplık akıllı düzenleyici sekmeleri' : 'Library smart organizer tabs'}
            activeId={tab}
            onChange={(id) => setTab(id)}
            dense
            items={[
              {
                id: 'trash' as const,
                Icon: Trash2,
                label: isTr ? 'Çöp' : 'Trash',
                badge: trashed.length > 0 ? trashed.length : null,
              },
              {id: 'duplicates' as const, Icon: Copy, label: isTr ? 'Yinelenenler' : 'Duplicates'},
              {id: 'tags' as const, Icon: Tag, label: isTr ? 'Etiket / Albüm' : 'Tags / Albums'},
              {
                id: 'privacy' as const,
                Icon: ShieldAlert,
                label: isTr ? 'EXIF / Gizlilik' : 'EXIF / Privacy',
                badge: exifAudit && exifAudit.leaks.length > 0 ? exifAudit.leaks.length : null,
              },
            ]}
          />
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {tab === 'trash' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-[var(--muted)]">
                  {isTr
                    ? `Silinen öğeler ${retentionDays} gün boyunca burada saklanır.`
                    : `Trashed items are kept for ${retentionDays} days before auto-purge.`}
                </p>
                {trashed.length > 0 && (
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        const restored = await restoreAllTrashedItems();
                        await reloadMeta();
                        onChanged();
                        if (restored > 0) {
                          onToast?.(
                            isTr
                              ? `${restored} öğe geri yüklendi.`
                              : `${restored} item(s) restored.`
                          );
                        }
                      }}
                      className="flex shrink-0 items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-bold text-[var(--ink)]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>{isTr ? 'Tümünü Geri Yükle' : 'Restore All'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        for (const it of trashed) await deleteExportItem(it.id);
                        await purgeExpiredTrash(0);
                        await reloadMeta();
                        onChanged();
                      }}
                      className="shrink-0 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-2.5 py-1 text-[11px] font-bold text-[var(--danger)]"
                    >
                      {isTr ? 'Boşalt' : 'Empty'}
                    </button>
                  </div>
                )}
              </div>
              {loadingTrash ? (
                <div className="flex items-center justify-center py-8 text-[var(--muted)]">
                  <Loader2 className="h-5 w-5 animate-spin" />
                </div>
              ) : trashed.length === 0 ? (
                <p className="rounded-xl border border-[var(--line)] bg-[var(--inset)] p-4 text-center text-xs text-[var(--muted)]">
                  {isTr ? 'Çöp kutusu boş.' : 'Trash is empty.'}
                </p>
              ) : (
                trashed.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-[var(--ink)]">{item.name}</p>
                      <p className="text-[10px] text-[var(--muted)]">{formatBytes(item.size)}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={async () => {
                          await restoreExportItem(item.id);
                          await reloadMeta();
                          onChanged();
                          onToast?.(isTr ? 'Öğe geri yüklendi.' : 'Item restored.');
                        }}
                        className="flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 py-1 text-[11px] font-bold text-[var(--ink)]"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>{isTr ? 'Geri Al' : 'Restore'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteExportItem(item.id);
                          await reloadMeta();
                          onChanged();
                        }}
                        className="rounded-lg p-1.5 text-[var(--danger)]"
                        aria-label={isTr ? 'Kalıcı sil' : 'Delete permanently'}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </>
          )}

          {tab === 'duplicates' && (
            <>
              <button
                type="button"
                disabled={scanningDups || items.length < 2}
                onClick={() => void runDuplicateScan()}
                className="morph-accent-btn flex h-10 w-full items-center justify-center gap-2 rounded-xl text-xs font-bold disabled:opacity-40"
              >
                {scanningDups ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                <span>
                  {isTr
                    ? `Yinelenenleri Tara (SHA-256 · ${items.length} dosya)`
                    : `Scan Duplicates (SHA-256 · ${items.length} files)`}
                </span>
              </button>
              {dupResult && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between rounded-xl border border-[var(--line)] bg-[var(--inset)] p-3 text-xs">
                    <span className="font-bold text-[var(--ink)]">
                      {dupResult.totalDuplicateFiles === 0
                        ? isTr
                          ? 'Yinelenen dosya bulunamadı.'
                          : 'No duplicate files found.'
                        : isTr
                          ? `${dupResult.totalDuplicateFiles} fazlalık · ${formatBytes(dupResult.totalReclaimableBytes)} kazanılabilir`
                          : `${dupResult.totalDuplicateFiles} extra copy · ${formatBytes(dupResult.totalReclaimableBytes)} reclaimable`}
                    </span>
                    {dupResult.totalDuplicateFiles > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleCleanDuplicates()}
                        className="rounded-lg border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-2.5 py-1 text-[11px] font-bold text-[var(--danger)]"
                      >
                        {isTr ? 'Fazlalıkları Sil' : 'Remove Extras'}
                      </button>
                    )}
                  </div>
                  {dupResult.groups.map((g) => (
                    <div key={g.sha256} className="rounded-xl border border-[var(--line)] bg-[var(--inset)] p-2.5 text-[11px]">
                      <p className="font-mono text-[10px] text-[var(--muted)]">
                        SHA-256: {g.sha256.slice(0, 14)}… · {formatBytes(g.size)}
                      </p>
                      {g.items.map((it, idx) => (
                        <p key={it.id} className="truncate text-[var(--ink)]">
                          {idx === g.items.length - 1 ? '★ ' : '· '}
                          {it.name}
                        </p>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === 'tags' && (
            <>
              <div className="space-y-2 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
                <p className="text-[11px] font-bold text-[var(--ink)]">
                  {isTr ? 'Dosyaya Etiket Ekle' : 'Tag a Library File'}
                </p>
                <select
                  value={tagTargetId || items[0]?.id || ''}
                  onChange={(e) => setTagTargetId(e.target.value)}
                  className="h-8 w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-xs text-[var(--ink)]"
                >
                  {items.slice(0, 60).map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.name}
                    </option>
                  ))}
                </select>
                <div className="flex gap-1.5">
                  <input
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    placeholder={isTr ? 'Fatura, İş, Önemli...' : 'Invoice, Work, Important...'}
                    className="h-8 flex-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-xs text-[var(--ink)]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveTag()}
                    className="morph-accent-btn h-8 rounded-lg px-3 text-xs font-bold"
                  >
                    {isTr ? 'Kaydet' : 'Save'}
                  </button>
                </div>
              </div>

              <div className="space-y-2 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
                <p className="text-[11px] font-bold text-[var(--ink)]">
                  {isTr ? 'Akıllı Albüm Oluştur' : 'Create Smart Album'}
                </p>
                <input
                  value={albumName}
                  onChange={(e) => setAlbumName(e.target.value)}
                  placeholder={isTr ? 'Albüm adı (örn. Faturalar)' : 'Album name (e.g. Invoices)'}
                  className="h-8 w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-xs text-[var(--ink)]"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    value={albumTag}
                    onChange={(e) => setAlbumTag(e.target.value)}
                    placeholder={isTr ? 'Etiket filtresi' : 'Tag filter'}
                    className="h-8 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-xs text-[var(--ink)]"
                  />
                  <select
                    value={albumMime}
                    onChange={(e) => setAlbumMime(e.target.value)}
                    className="h-8 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-xs text-[var(--ink)]"
                  >
                    <option value="">{isTr ? 'Tüm türler' : 'All types'}</option>
                    <option value="application/pdf">PDF</option>
                    <option value="image/">{isTr ? 'Görseller' : 'Images'}</option>
                    <option value="video/">Video</option>
                    <option value="audio/">{isTr ? 'Ses' : 'Audio'}</option>
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCreateAlbum()}
                  className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] text-xs font-bold text-[var(--ink)]"
                >
                  <FolderPlus className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                  <span>{isTr ? 'Akıllı Albüm Ekle' : 'Add Smart Album'}</span>
                </button>
              </div>

              {albums.map((alb) => {
                const matched = filterItemsBySmartAlbum(
                  items.map((it) => ({
                    ...it,
                    tags: (it as ExportItem & {tags?: string[]}).tags,
                  })),
                  alb.rule
                );
                return (
                  <div
                    key={alb.id}
                    className="flex items-center justify-between rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onApplySmartAlbumFilter?.(
                          matched.map((m) => m.id),
                          alb.name
                        );
                        onClose();
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate font-bold text-[var(--ink)]">
                        {alb.name} ({matched.length})
                      </p>
                      <p className="truncate text-[10px] text-[var(--muted)]">
                        {[alb.rule?.tag && `#${alb.rule.tag}`, alb.rule?.mimePrefixes?.[0]]
                          .filter(Boolean)
                          .join(' · ') || (isTr ? 'Tüm dosyalar' : 'All files')}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteSmartAlbum(alb.id);
                        await reloadMeta();
                      }}
                      aria-label={isTr ? `${alb.name} albümünü sil` : `Delete album ${alb.name}`}
                      className="rounded-lg p-1.5 text-[var(--danger)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </>
          )}

          {tab === 'privacy' && (
            <>
              <div className="space-y-2 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-extrabold text-[var(--ink)]">
                      {isTr ? 'Gizlilik / EXIF Denetimi' : 'Privacy / EXIF Audit'}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-snug text-[var(--muted)]">
                      {isTr
                        ? 'Kitaplıktaki görsellerde GPS konumu, kamera ve EXIF üstverisi tarar; ad, klasör, etiket ve yıldızları koruyarak tek dokunuşla temizler.'
                        : 'Scans Library images for GPS coordinates, camera & EXIF metadata, and strips them in one tap while preserving name, folder, tags & starred state.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={scanningExif || strippingExif || imageItemsWithBlob.length === 0}
                  onClick={() => void runExifPrivacyAudit()}
                  className="morph-accent-btn flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl text-xs font-bold disabled:opacity-40"
                >
                  {scanningExif ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="h-4 w-4" />
                  )}
                  <span>
                    {isTr
                      ? `EXIF / GPS Denetimini Başlat (${imageItemsWithBlob.length} görsel)`
                      : `Run EXIF / GPS Audit (${imageItemsWithBlob.length} images)`}
                  </span>
                </button>
              </div>

              {imageItemsWithBlob.length === 0 && (
                <p className="rounded-xl border border-[var(--line)] bg-[var(--inset)] p-4 text-center text-xs text-[var(--muted)]">
                  {isTr
                    ? 'Kitaplıkta taranabilir görsel bulunamadı.'
                    : 'No scannable images found in Library.'}
                </p>
              )}

              {exifAudit && (
                <div className="space-y-2">
                  {exifAudit.leaks.length === 0 ? (
                    <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-200">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span className="font-bold">
                        {isTr
                          ? `${exifAudit.scannedCount} görsel tarandı — EXIF veya GPS sızıntısı bulunamadı.`
                          : `Scanned ${exifAudit.scannedCount} image(s) — no EXIF or GPS metadata leaks found.`}
                      </span>
                    </div>
                  ) : (
                    <>
                      <div className="space-y-2.5 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold text-amber-900 dark:text-amber-200">
                              {isTr
                                ? `${exifAudit.leaks.length} / ${exifAudit.scannedCount} görselde üstveri sızıntısı var`
                                : `${exifAudit.leaks.length} of ${exifAudit.scannedCount} image(s) contain metadata`}
                            </p>
                            {exifAudit.gpsCount > 0 && (
                              <p className="mt-0.5 flex items-center gap-1 text-[11px] font-bold text-rose-700 dark:text-rose-300">
                                <MapPin className="h-3.5 w-3.5 shrink-0" />
                                <span>
                                  {isTr
                                    ? `${exifAudit.gpsCount} görselde hassas GPS konumu tespit edildi!`
                                    : `Sensitive GPS coordinates found in ${exifAudit.gpsCount} image(s)!`}
                                </span>
                              </p>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={strippingExif || scanningExif}
                          onClick={() => void handleStripAllMetadata()}
                          className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-rose-500/45 bg-rose-500/15 px-3 text-xs font-extrabold text-rose-800 transition-colors hover:bg-rose-500/25 disabled:opacity-45 dark:text-rose-200"
                        >
                          {strippingExif ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <ShieldCheck className="h-4 w-4" />
                          )}
                          <span>
                            {strippingExif
                              ? isTr
                                ? 'Üstveriler temizleniyor…'
                                : 'Stripping metadata…'
                              : isTr
                                ? `Tüm Üstverileri Temizle (${exifAudit.leaks.length})`
                                : `Strip All Metadata (${exifAudit.leaks.length})`}
                          </span>
                        </button>
                      </div>

                      <div className="space-y-1.5">
                        {showDeepMetadata && (exifAudit.c2paCount > 0 || exifAudit.aiCount > 0) && (
                          <p className="rounded-xl border border-indigo-500/35 bg-indigo-500/10 px-3 py-1.5 text-[11px] font-bold text-indigo-900 dark:text-indigo-200">
                            {isTr
                              ? `${exifAudit.c2paCount > 0 ? `${exifAudit.c2paCount} C2PA` : ''}${exifAudit.c2paCount > 0 && exifAudit.aiCount > 0 ? ' · ' : ''}${exifAudit.aiCount > 0 ? `${exifAudit.aiCount} AI Prompt` : ''} tespit edildi.`
                              : `Detected ${exifAudit.c2paCount > 0 ? `${exifAudit.c2paCount} C2PA` : ''}${exifAudit.c2paCount > 0 && exifAudit.aiCount > 0 ? ' · ' : ''}${exifAudit.aiCount > 0 ? `${exifAudit.aiCount} AI Prompt` : ''}.`}
                          </p>
                        )}
                        {exifAudit.leaks.map(({item, exif, deep}) => (
                          <div
                            key={item.id}
                            className="flex items-start justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-bold text-[var(--ink)]">{item.name}</p>
                              <p className="truncate text-[10.5px] text-[var(--muted)]">
                                {[
                                  exif.camera,
                                  exif.dateTaken,
                                  exif.tagCount > 0 ? `${exif.tagCount} EXIF` : '',
                                  showDeepMetadata && deep.aiPrompts.length > 0
                                    ? isTr
                                      ? `${deep.aiPrompts.length} AI prompt`
                                      : `${deep.aiPrompts.length} AI prompt(s)`
                                    : '',
                                ]
                                  .filter(Boolean)
                                  .join(' · ') || (showDeepMetadata ? deep.summary : 'EXIF')}
                              </p>
                            </div>
                            <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                              {(exif.gps || deep.hasGps) && (
                                <span className="inline-flex items-center gap-0.5 rounded-lg border border-rose-500/40 bg-rose-500/12 px-1.5 py-0.5 text-[10px] font-extrabold text-rose-700 dark:text-rose-300">
                                  <MapPin className="h-2.5 w-2.5" />
                                  GPS
                                </span>
                              )}
                              {showDeepMetadata && deep.hasC2pa && (
                                <span className="rounded-lg border border-indigo-500/40 bg-indigo-500/12 px-1.5 py-0.5 text-[10px] font-extrabold text-indigo-800 dark:text-indigo-200">
                                  C2PA
                                </span>
                              )}
                              {showDeepMetadata && deep.hasAiPrompt && (
                                <span className="rounded-lg border border-fuchsia-500/40 bg-fuchsia-500/12 px-1.5 py-0.5 text-[10px] font-extrabold text-fuchsia-800 dark:text-fuchsia-200">
                                  AI
                                </span>
                              )}
                              {showDeepMetadata && deep.hasXmp && (
                                <span className="rounded-lg border border-sky-500/35 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-bold text-sky-800 dark:text-sky-200">
                                  XMP
                                </span>
                              )}
                              {showDeepMetadata && deep.hasIptc && (
                                <span className="rounded-lg border border-teal-500/35 bg-teal-500/10 px-1.5 py-0.5 text-[10px] font-bold text-teal-800 dark:text-teal-200">
                                  IPTC
                                </span>
                              )}
                              {exif.hasExif && !exif.gps && !deep.hasGps && (
                                <span className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                                  EXIF
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
