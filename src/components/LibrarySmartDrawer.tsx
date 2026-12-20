import React, {useEffect, useState} from 'react';
import {MorphTabBar} from './MorphTabBar';
import {
  Copy,
  FolderPlus,
  Loader2,
  RotateCcw,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {Lang} from '../data/i18n';
import {ExportItem, formatBytes} from '../data/models';
import {DuplicateScanResult, findDuplicateFiles} from '../engine/duplicateFinder';
import {
  SmartAlbum,
  deleteExportItem,
  deleteSmartAlbum,
  filterItemsBySmartAlbum,
  listSmartAlbums,
  listTrashedItems,
  purgeExpiredTrash,
  restoreExportItem,
  saveSmartAlbum,
  setItemTags,
} from '../engine/libraryDb';

export interface LibrarySmartDrawerProps {
  open: boolean;
  lang: Lang;
  items: ExportItem[];
  onChanged: () => void;
  onApplySmartAlbumFilter?: (itemIds: string[] | null, albumName?: string) => void;
  onToast?: (msg: string) => void;
  onClose: () => void;
}

type SmartTab = 'trash' | 'duplicates' | 'tags';

export const LibrarySmartDrawer: React.FC<LibrarySmartDrawerProps> = ({
  open,
  lang,
  items,
  onChanged,
  onApplySmartAlbumFilter,
  onToast,
  onClose,
}) => {
  const isTr = lang === 'tr';
  const [tab, setTab] = useState<SmartTab>('trash');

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

  if (!open) return null;

  const runDuplicateScan = async () => {
    setScanningDups(true);
    try {
      const res = await findDuplicateFiles(
        items
          .filter((it) => it.blob && it.size > 0)
          .map((it) => ({
            id: it.id,
            name: it.name,
            size: it.size,
            createdAt: it.createdAt,
            readBytes: async () => new Uint8Array(await it.blob.arrayBuffer()),
          }))
      );
      setDupResult(res);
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-2 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isTr ? 'Kitaplık Akıllı Araçları' : 'Library Smart Tools'}
    >
      <div className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
          <div>
            <h2 className="text-sm font-extrabold text-[var(--ink)]">
              {isTr ? 'Çöp Kutusu, Yinelenenler & Etiketler' : 'Trash, Duplicates & Tags'}
            </h2>
            <p className="text-[11px] text-[var(--muted)]">
              {isTr
                ? '30 günlük geri dönüşüm, SHA-256 yinelenen bulucu ve akıllı albümler'
                : '30-day trash recovery, SHA-256 duplicate finder & smart albums'}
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
            ]}
          />
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {tab === 'trash' && (
            <>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-[var(--muted)]">
                  {isTr
                    ? 'Silinen öğeler 30 gün boyunca burada saklanır.'
                    : 'Trashed items are kept for 30 days before auto-purge.'}
                </p>
                {trashed.length > 0 && (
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
                      className="rounded-lg p-1.5 text-[var(--danger)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
