import React, {useEffect, useMemo, useState} from 'react';
import {
  AlertCircle,
  ArrowDownAZ,
  ArrowDownWideNarrow,
  ArrowUpDown,
  ArrowUpNarrowWide,
  CheckCircle2,
  ClipboardPaste,
  Code2,
  Copy,
  CopyMinus,
  Download,
  ExternalLink,
  FileArchive,
  FileCheck2,
  Hash,
  Layers,
  PenLine,
  Share2,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {Lang, t} from '../data/i18n';
import {PickedFile} from '../data/models';
import {
  InspectedFileInfo,
  auditFileExtensionSafety,
  blobToDataUrl,
  inspectPickedFile,
} from '../engine/fileInspector';

// [Roadmap 3C] Pure-TS RFC 1321 MD5 implementation (Web Crypto omits MD5)
function computeMd5Hex(input: Uint8Array): string {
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
  const padLen = ((origLen + 8) >>> 6 << 4) + 16;
  const words = new Uint32Array(padLen);
  for (let i = 0; i < origLen; i++) {
    words[i >>> 2] |= input[i] << ((i & 3) << 3);
  }
  words[origLen >>> 2] |= 0x80 << ((origLen & 3) << 3);
  const bitLenLo = (origLen << 3) >>> 0;
  const bitLenHi = Math.floor(origLen / 0x20000000) >>> 0;
  words[padLen - 2] = bitLenLo;
  words[padLen - 1] = bitLenHi;

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let i = 0; i < padLen; i += 16) {
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;
    for (let j = 0; j < 64; j++) {
      let F = 0;
      let g = 0;
      if (j < 16) {
        F = (B & C) | (~B & D);
        g = j;
      } else if (j < 32) {
        F = (D & B) | (~D & C);
        g = (5 * j + 1) & 15;
      } else if (j < 48) {
        F = B ^ C ^ D;
        g = (3 * j + 5) & 15;
      } else {
        F = C ^ (B | ~D);
        g = (7 * j) & 15;
      }
      const sum = (F + A + K[j] + words[i + g]) >>> 0;
      A = D;
      D = C;
      C = B;
      const rot = ((sum << s[j]) | (sum >>> (32 - s[j]))) >>> 0;
      B = (B + rot) >>> 0;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const toHexLE = (n: number) => {
    let out = '';
    for (let b = 0; b < 4; b++) {
      out += ((n >>> (b * 8)) & 0xff).toString(16).padStart(2, '0');
    }
    return out;
  };
  return toHexLE(a0) + toHexLE(b0) + toHexLE(c0) + toHexLE(d0);
}

// [Roadmap 3C] Compute MD5 + SHA-512 alongside fileInspector's SHA-256 & SHA-1
async function computeExtraHashes(blob: Blob): Promise<{md5: string; sha512: string}> {
  const MAX_HASH_BYTES = 260 * 1024 * 1024;
  if (blob.size > MAX_HASH_BYTES) {
    return {md5: '— (>250 MB)', sha512: '— (>250 MB)'};
  }
  const buf = await blob.arrayBuffer();
  const md5 = computeMd5Hex(new Uint8Array(buf));
  let sha512 = '—';
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const digest = await crypto.subtle.digest('SHA-512', buf);
      const bytes = new Uint8Array(digest);
      let out = '';
      for (let i = 0; i < bytes.length; i++) {
        out += bytes[i].toString(16).padStart(2, '0');
      }
      sha512 = out;
    } catch {
      sha512 = '—';
    }
  }
  return {md5, sha512};
}

interface FileActionsModalProps {
  open: boolean;
  files: PickedFile[];
  lang: Lang;
  onClose: () => void;
  onPreviewFile: (file: PickedFile) => void;
  onShareSources: () => void;
  onSaveSources: () => void;
  onOpenBatchRename: () => void;
  onCreateZip: () => void;
  onOpenHashReport: () => void;
  onClearFiles: () => void;
  onSortQueue: (mode: 'az' | 'sizeAsc' | 'sizeDesc' | 'reverse') => void;
  onAutoNumberQueue: () => void;
  onShowToast: (msg: string) => void;
  // [Roadmap 3C] Optional queue deduplication & type-sort callbacks (backward-compatible)
  onRemoveDuplicates?: () => void;
  onSortByType?: () => void;
  onReplaceFiles?: (nextFiles: PickedFile[]) => void;
  showSecurityShield?: boolean;
}

export const FileActionsModal: React.FC<FileActionsModalProps> = ({
  open,
  files,
  lang,
  onClose,
  onPreviewFile,
  onShareSources,
  onSaveSources,
  onOpenBatchRename,
  onCreateZip,
  onOpenHashReport,
  onClearFiles,
  onSortQueue,
  onAutoNumberQueue,
  onShowToast,
  onRemoveDuplicates,
  onSortByType,
  onReplaceFiles,
  showSecurityShield = false,
}) => {
  const isTr = lang === 'tr';
  const [inspectIdx, setInspectIdx] = useState(0);
  const [info, setInfo] = useState<InspectedFileInfo | null>(null);
  const [extraHashes, setExtraHashes] = useState<{md5: string; sha512: string} | null>(null);
  const [loadingInfo, setLoadingInfo] = useState(false);
  const [compareInput, setCompareInput] = useState('');
  const [localFiles, setLocalFiles] = useState<PickedFile[]>(files);
  const [deduping, setDeduping] = useState(false);
  const [privacyReport, setPrivacyReport] = useState<{
    riskLevel: 'clean' | 'medium' | 'high';
    findings: Array<{labelTr: string; labelEn: string; detail: string; severity: 'high' | 'medium' | 'low'}>;
  } | null>(null);
  const [scanningPrivacy, setScanningPrivacy] = useState(false);
  const [lockPass, setLockPass] = useState('');
  const [packingLock, setPackingLock] = useState(false);

  useEffect(() => {
    setLocalFiles(files);
  }, [files]);

  useEffect(() => {
    if (open) {
      setInspectIdx(0);
      setCompareInput('');
    }
  }, [open, files.length]);

  const activeFile = localFiles[Math.min(inspectIdx, Math.max(0, localFiles.length - 1))] ?? null;

  useEffect(() => {
    if (!open || !activeFile) {
      setInfo(null);
      setExtraHashes(null);
      setPrivacyReport(null);
      return;
    }
    setPrivacyReport(null);
    let alive = true;
    setLoadingInfo(true);
    setExtraHashes(null);
    Promise.all([inspectPickedFile(activeFile), computeExtraHashes(activeFile.file)])
      .then(([res, extra]) => {
        if (alive) {
          setInfo(res);
          setExtraHashes(extra);
        }
      })
      .catch(() => {
        if (alive) {
          setInfo(null);
          setExtraHashes(null);
        }
      })
      .finally(() => {
        if (alive) setLoadingInfo(false);
      });
    return () => {
      alive = false;
    };
  }, [open, activeFile]);

  // [U-02] Extension / double-extension safety audit for active file
  const extensionAudit = useMemo(
    () => (activeFile ? auditFileExtensionSafety(activeFile.name, activeFile.mime) : null),
    [activeFile]
  );

  // [Roadmap 3C] Inline Hash Comparator matching against MD5, SHA-1, SHA-256, SHA-512
  const hashVerification = useMemo(() => {
    const cleaned = compareInput.trim().replace(/[\s:-]+/g, '').toLowerCase();
    if (!cleaned || !info) return null;
    const candidates: Array<{algo: string; val: string}> = [
      {algo: 'MD5', val: (extraHashes?.md5 || '').toLowerCase()},
      {algo: 'SHA-1', val: (info.sha1 || '').toLowerCase()},
      {algo: 'SHA-256', val: (info.sha256 || '').toLowerCase()},
      {algo: 'SHA-512', val: (extraHashes?.sha512 || '').toLowerCase()},
    ];
    for (const c of candidates) {
      if (c.val && /^[0-9a-f]{32,128}$/.test(c.val) && c.val === cleaned) {
        return {matched: true, algo: c.algo};
      }
    }
    return {matched: false, algo: null};
  }, [compareInput, info, extraHashes]);

  if (!open || files.length === 0) return null;

  const copyText = async (val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      onShowToast(t('CopiedToast', lang));
    } catch {
      const ta = document.createElement('textarea');
      ta.value = val;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      onShowToast(t('CopiedToast', lang));
    }
  };

  const handlePasteCompare = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip && clip.trim()) {
        setCompareInput(clip.trim());
      } else {
        onShowToast(isTr ? 'Pano boş.' : 'Clipboard is empty.');
      }
    } catch {
      onShowToast(
        isTr
          ? 'Pano okunamadı; özeti doğrudan kutuya yapıştırabilirsiniz.'
          : 'Could not read clipboard; paste the hash directly into the field.'
      );
    }
  };

  // [Roadmap 3C] Deduplicate queue by exact size + SHA-256 content hash (or name+size for >250MB)
  const handleDeduplicateQueue = async () => {
    if (deduping || localFiles.length <= 1) return;
    if (onRemoveDuplicates) {
      onRemoveDuplicates();
      return;
    }
    setDeduping(true);
    try {
      const sizeCounts = new Map<number, number>();
      for (const f of localFiles) {
        sizeCounts.set(f.size, (sizeCounts.get(f.size) ?? 0) + 1);
      }
      const seenKeys = new Set<string>();
      const unique: PickedFile[] = [];
      let removedCount = 0;

      for (const f of localFiles) {
        if ((sizeCounts.get(f.size) ?? 0) === 1) {
          unique.push(f);
          continue;
        }
        let key = `${f.size}:${f.name.toLowerCase()}`;
        if (f.size <= 260 * 1024 * 1024 && typeof crypto !== 'undefined' && crypto.subtle) {
          try {
            const buf = await f.file.arrayBuffer();
            const digest = await crypto.subtle.digest('SHA-256', buf);
            const hex = Array.from(new Uint8Array(digest))
              .map((b) => b.toString(16).padStart(2, '0'))
              .join('');
            key = `${f.size}:${hex}`;
          } catch {
            // Fall back to size+name key
          }
        }
        if (seenKeys.has(key)) {
          removedCount++;
        } else {
          seenKeys.add(key);
          unique.push(f);
        }
      }

      if (removedCount === 0) {
        onShowToast(isTr ? 'Kuyrukta yinelenen dosya bulunmadı.' : 'No duplicate files found in queue.');
      } else {
        setLocalFiles(unique);
        setInspectIdx(0);
        if (onReplaceFiles) {
          onReplaceFiles(unique);
        }
        onShowToast(
          isTr
            ? `${removedCount} yinelenen dosya temizlendi (${unique.length} benzersiz kaldı).`
            : `Removed ${removedCount} duplicate file(s) (${unique.length} unique remaining).`
        );
      }
    } finally {
      setDeduping(false);
    }
  };

  // [Roadmap 3C] Sort queue by file kind -> extension -> name
  const handleSortByType = () => {
    if (localFiles.length <= 1) return;
    if (onSortByType) {
      onSortByType();
      return;
    }
    const kindOrder: Record<string, number> = {
      image: 1,
      video: 2,
      audio: 3,
      pdf: 4,
      document: 5,
      archive: 6,
      other: 7,
    };
    const sorted = [...localFiles].sort((a, b) => {
      const ka = kindOrder[a.kind] ?? 99;
      const kb = kindOrder[b.kind] ?? 99;
      if (ka !== kb) return ka - kb;
      const extCmp = (a.ext || '').localeCompare(b.ext || '');
      if (extCmp !== 0) return extCmp;
      return a.name.localeCompare(b.name, undefined, {numeric: true});
    });
    setLocalFiles(sorted);
    setInspectIdx(0);
    if (onReplaceFiles) {
      onReplaceFiles(sorted);
    }
    onShowToast(isTr ? 'Kuyruk dosya türüne göre sıralandı.' : 'Queue sorted by file type.');
  };

  const handleCopyDataUrl = async () => {
    if (!activeFile) return;
    if (activeFile.size > 10 * 1024 * 1024) {
      onShowToast(t('DataUrlTooLarge', lang));
      return;
    }
    try {
      const dataUrl = await blobToDataUrl(activeFile.file);
      await copyText(dataUrl);
    } catch {
      onShowToast(t('ProcessFailed', lang));
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('FileActionsTitle', lang)}
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 px-safe backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[var(--line)] bg-[var(--surface)] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-[var(--line)] sm:hidden" />

        <div className="flex items-start justify-between gap-3 border-b border-[var(--line)] px-5 py-4">
          <div className="min-w-0">
            <h3 className="truncate text-lg font-extrabold text-[var(--ink)]">{t('FileActionsTitle', lang)}</h3>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              {files.length} {t('FilesCount', lang)} · {t('FileActionsSubtitle', lang)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Close', lang)}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-5 pb-[calc(var(--morph-safe-bottom)+1.25rem)] sm:pb-5">
          {/* 1. Quick Actions */}
          {(() => {
            type ActionBtn = {
              id: string;
              label: string;
              icon: React.ComponentType<{className?: string}>;
              onClick: () => void;
            };
            const quickActions: ActionBtn[] = [
              ...(activeFile
                ? [
                    {
                      id: 'open',
                      label: t('OpenFile', lang),
                      icon: ExternalLink,
                      onClick: () => {
                        onClose();
                        onPreviewFile(activeFile);
                      },
                    },
                  ]
                : []),
              {
                id: 'share',
                label: t('Share', lang),
                icon: Share2,
                onClick: () => {
                  onClose();
                  onShareSources();
                },
              },
              {
                id: 'save',
                label: t('SaveAllSourcesBtn', lang),
                icon: Download,
                onClick: () => {
                  onClose();
                  onSaveSources();
                },
              },
              {
                id: 'rename',
                label: t('ToolBatchRename', lang),
                icon: PenLine,
                onClick: () => {
                  onClose();
                  onOpenBatchRename();
                },
              },
              {
                id: 'zip',
                label: t('WheelZip', lang),
                icon: FileArchive,
                onClick: () => {
                  onClose();
                  onCreateZip();
                },
              },
              {
                id: 'hash',
                label: lang === 'tr' ? 'SHA-256 Raporu' : 'SHA-256 Report',
                icon: FileCheck2,
                onClick: () => {
                  onClose();
                  onOpenHashReport();
                },
              },
            ];

            const sortActions: ActionBtn[] = [
              {
                id: 'reverse',
                label: t('ReverseOrderBtn', lang),
                icon: ArrowUpDown,
                onClick: () => onSortQueue('reverse'),
              },
              {
                id: 'az',
                label: t('SortAZ', lang),
                icon: ArrowDownAZ,
                onClick: () => onSortQueue('az'),
              },
              {
                id: 'sizeAsc',
                label: t('SortSizeAsc', lang),
                icon: ArrowUpNarrowWide,
                onClick: () => onSortQueue('sizeAsc'),
              },
              {
                id: 'sizeDesc',
                label: t('SortSizeDesc', lang),
                icon: ArrowDownWideNarrow,
                onClick: () => onSortQueue('sizeDesc'),
              },
              // [Roadmap 3C] Sort queue by file type + Deduplicate queue
              {
                id: 'sortType',
                label: isTr ? 'Türe Göre Sırala' : 'Sort by Type',
                icon: Layers,
                onClick: handleSortByType,
              },
              {
                id: 'dedupe',
                label: deduping
                  ? isTr
                    ? 'Taranıyor...'
                    : 'Scanning...'
                  : isTr
                    ? 'Yinelenenleri Temizle'
                    : 'Remove Duplicates',
                icon: CopyMinus,
                onClick: () => {
                  void handleDeduplicateQueue();
                },
              },
              {
                id: 'autoNumber',
                label: t('ApplyRenameToQueue', lang),
                icon: Hash,
                onClick: onAutoNumberQueue,
              },
            ];

            const markFullRow = (items: ActionBtn[]): boolean[] => {
              const full = items.map((item) => item.label.length > 16);
              let runStart = -1;
              for (let i = 0; i <= full.length; i++) {
                const isShort = i < full.length && !full[i];
                if (isShort && runStart === -1) {
                  runStart = i;
                } else if (!isShort && runStart !== -1) {
                  const runLen = i - runStart;
                  if (runLen % 2 === 1) {
                    full[i - 1] = true;
                  }
                  runStart = -1;
                }
              }
              return full;
            };

            const quickFull = markFullRow(quickActions);
            const sortFull = markFullRow(sortActions);

            return (
              <>
                <div>
                  <p className="mb-2.5 text-xs font-semibold text-[var(--muted)]">
                    {t('QuickActionsGroup', lang)}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {quickActions.map((act, idx) => {
                      const Icon = act.icon;
                      return (
                        <button
                          key={act.id}
                          type="button"
                          onClick={act.onClick}
                          className={`${quickFull[idx] ? 'col-span-2' : ''} flex min-h-[48px] items-center gap-2.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2 text-left text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)]`}
                        >
                          <Icon className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                          <span className="break-normal leading-snug">{act.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. Queue Sort & Reorder (when 2+ files selected) */}
                {localFiles.length > 1 && (
                  <div>
                    <p className="mb-2.5 text-xs font-semibold text-[var(--muted)]">
                      {t('SortOrderGroup', lang)}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {sortActions.map((act, idx) => {
                        const Icon = act.icon;
                        return (
                          <button
                            key={act.id}
                            type="button"
                            onClick={act.onClick}
                            className={`${sortFull[idx] ? 'col-span-2' : ''} flex min-h-[44px] items-center gap-2.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2 text-left text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)]`}
                          >
                            <Icon className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                            <span className="break-normal leading-snug">{act.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            );
          })()}

          {/* 3. Live Cryptographic & Metadata Inspector */}
          <div>
            <p className="mb-2 text-xs font-semibold text-[var(--muted)]">{t('InspectorGroup', lang)}</p>
            {localFiles.length > 1 && (
              <div className="mb-2.5 flex gap-1.5 overflow-x-auto pb-1">
                {localFiles.map((f, idx) => {
                  const active = idx === inspectIdx;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setInspectIdx(idx)}
                      className={`min-h-[40px] max-w-[165px] shrink-0 truncate rounded-xl border px-3 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--ink)]'
                          : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {idx + 1}. {f.name}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-4">
              {showSecurityShield && extensionAudit && !extensionAudit.safe && (
                <div
                  role="alert"
                  className={`mb-3 flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] leading-snug ${
                    extensionAudit.severity === 'danger'
                      ? 'border-rose-500/45 bg-rose-500/12 text-rose-700 dark:text-rose-300'
                      : 'border-amber-500/45 bg-amber-500/12 text-amber-800 dark:text-amber-300'
                  }`}
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="font-bold">
                      {extensionAudit.severity === 'danger'
                        ? isTr
                          ? 'Güvenlik Uyarısı: Şüpheli Dosya Uzantısı'
                          : 'Security Warning: Suspicious File Extension'
                        : isTr
                          ? 'Dikkat: Çalıştırılabilir / Riskli Uzantı'
                          : 'Caution: Executable / Risky Extension'}
                    </p>
                    <p className="opacity-90">{extensionAudit.warnings.join(' · ')}</p>
                  </div>
                </div>
              )}
              {loadingInfo || !info ? (
                <p className="text-xs text-[var(--muted)]">{t('Working', lang)}</p>
              ) : (
                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[var(--muted)]">{t('DimensionsLabel', lang)}</span>
                    <span className="font-mono-num truncate font-semibold text-[var(--ink)]">{info.details}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[var(--muted)]">{t('ExactBytesLabel', lang)}</span>
                    <span className="font-mono-num font-semibold text-[var(--ink)]">
                      {info.sizeFormatted} · {info.exactBytes.toLocaleString('en-US')} B
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[var(--muted)]">MIME</span>
                    <span className="font-mono-num truncate font-semibold text-[var(--ink)]">{info.mime}</span>
                  </div>

                  {/* [Roadmap 3C] Full cryptographic digest list (MD5, SHA-1, SHA-256, SHA-512) without break-all */}
                  <div className="space-y-2 border-t border-[var(--line)] pt-2.5">
                    {(
                      [
                        {label: 'SHA-256', value: info.sha256},
                        {label: 'SHA-1', value: info.sha1},
                        {label: 'MD5', value: extraHashes?.md5 ?? '…'},
                        {label: 'SHA-512', value: extraHashes?.sha512 ?? '…'},
                      ] as const
                    ).map((row) => {
                      const canCopy = Boolean(row.value && !row.value.startsWith('—') && row.value !== '…');
                      const isMatched =
                        hashVerification?.matched && hashVerification.algo === row.label;
                      return (
                        <div
                          key={row.label}
                          className={`rounded-xl border px-2.5 py-2 ${
                            isMatched
                              ? 'border-emerald-600/50 bg-emerald-500/10'
                              : 'border-[var(--line)]/70 bg-[var(--surface)]/70'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-[var(--muted)]">{row.label}</span>
                            {canCopy && (
                              <button
                                type="button"
                                onClick={() => copyText(row.value)}
                                aria-label={`${row.label} ${t('Copy', lang)}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink)] hover:border-[var(--accent)]"
                              >
                                <Copy className="h-3 w-3 text-[var(--accent-text)]" />
                                <span>{isTr ? 'Kopyala' : 'Copy'}</span>
                              </button>
                            )}
                          </div>
                          <p className="font-mono-num mt-1 break-words [overflow-wrap:anywhere] text-[10.5px] leading-relaxed text-[var(--ink)]">
                            {row.value}
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  {/* [Roadmap 3C] Inline Hash Comparator (Paste & Verify) */}
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[var(--ink)]">
                        <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                        <span>{isTr ? 'Özet Doğrula (Karşılaştır)' : 'Verify Hash (Compare)'}</span>
                      </span>
                      <button
                        type="button"
                        onClick={handlePasteCompare}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2 py-1 text-[10px] font-semibold text-[var(--ink)] hover:border-[var(--accent)]"
                      >
                        <ClipboardPaste className="h-3 w-3 text-[var(--accent-text)]" />
                        <span>{isTr ? 'Yapıştır' : 'Paste'}</span>
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={compareInput}
                        onChange={(e) => setCompareInput(e.target.value)}
                        placeholder={
                          isTr
                            ? 'MD5, SHA-1, SHA-256 veya SHA-512 yapıştır...'
                            : 'Paste MD5, SHA-1, SHA-256 or SHA-512...'
                        }
                        className="font-mono-num min-w-0 flex-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 py-2 text-[11px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
                      />
                      {compareInput && (
                        <button
                          type="button"
                          onClick={() => setCompareInput('')}
                          aria-label={t('Clear', lang)}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    {hashVerification && (
                      <div
                        className={`mt-2 flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${
                          hashVerification.matched
                            ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                            : 'bg-rose-500/12 text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {hashVerification.matched ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              {isTr
                                ? `Eşleşti! (${hashVerification.algo} doğrulandı)`
                                : `Match verified! (${hashVerification.algo})`}
                            </span>
                          </>
                        ) : (
                          <>
                            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              {isTr
                                ? 'Eşleşmedi — hiçbir özet (MD5/SHA-1/256/512) uyuşmuyor.'
                                : 'Mismatch — does not match MD5, SHA-1, SHA-256, or SHA-512.'}
                            </span>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1.5">
                    <button
                      type="button"
                      onClick={() => copyText(info.sha256)}
                      className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--ink)] whitespace-nowrap transition-colors hover:border-[var(--accent)]"
                    >
                      <Copy className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                      <span>{t('CopySha256', lang)}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyDataUrl}
                      className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--ink)] whitespace-nowrap transition-colors hover:border-[var(--accent)]"
                    >
                      <Code2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                      <span>{t('CopyDataUrl', lang)}</span>
                    </button>
                  </div>

                  {/* N-03: Privacy Pre-Scan (GPS / EXIF / Author / Comments) */}
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[var(--ink)]">
                        {isTr ? 'Gizlilik Ön Taraması (GPS / Yazar / Üstveri)' : 'Privacy Pre-Scan (GPS / Author / Meta)'}
                      </span>
                      <button
                        type="button"
                        disabled={scanningPrivacy || !activeFile}
                        onClick={async () => {
                          if (!activeFile) return;
                          setScanningPrivacy(true);
                          try {
                            const {scanPrivacyMetadata} = await import('../engine/docOfficeExtras');
                            const bytes = new Uint8Array(await activeFile.file.arrayBuffer());
                            const rep = await scanPrivacyMetadata(bytes, activeFile.name);
                            setPrivacyReport({riskLevel: rep.riskLevel, findings: rep.findings});
                          } finally {
                            setScanningPrivacy(false);
                          }
                        }}
                        className="rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1 text-[10px] font-bold text-[var(--ink)]"
                      >
                        {scanningPrivacy ? (isTr ? 'Taranıyor...' : 'Scanning...') : isTr ? 'Tara' : 'Scan'}
                      </button>
                    </div>
                    {privacyReport && (
                      <div className="space-y-1 text-[11px]">
                        {privacyReport.findings.length === 0 ? (
                          <p className="font-semibold text-emerald-600 dark:text-emerald-400">
                            {isTr ? 'Temiz: hassas üstveri tespit edilmedi.' : 'Clean: no sensitive metadata detected.'}
                          </p>
                        ) : (
                          privacyReport.findings.map((f, idx) => (
                            <div
                              key={idx}
                              className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[10.5px] text-[var(--ink)]"
                            >
                              <span className="font-bold">{isTr ? f.labelTr : f.labelEn}: </span>
                              <span className="text-[var(--muted)]">{f.detail}</span>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>

                  {/* N-05: Multi-File Encrypted .morphlock Capsule (AES-256-GCM) */}
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 space-y-2">
                    <p className="text-[11px] font-bold text-[var(--ink)]">
                      {isTr
                        ? `Şifreli .morphlock Kapsül (${localFiles.length} dosya · AES-256-GCM)`
                        : `Encrypted .morphlock Capsule (${localFiles.length} file(s) · AES-256-GCM)`}
                    </p>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="password"
                        value={lockPass}
                        onChange={(e) => setLockPass(e.target.value)}
                        placeholder={isTr ? 'Kapsül parolası...' : 'Capsule password...'}
                        className="min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1.5 text-xs text-[var(--ink)]"
                      />
                      <button
                        type="button"
                        disabled={packingLock || lockPass.length < 4 || localFiles.length === 0}
                        onClick={async () => {
                          setPackingLock(true);
                          try {
                            const {packMultiFileMorphLock, estimatePasswordStrength} = await import(
                              '../engine/docOfficeExtras'
                            );
                            const strength = estimatePasswordStrength(lockPass);
                            const entries = await Promise.all(
                              localFiles.map(async (f) => ({
                                name: f.name,
                                bytes: new Uint8Array(await f.file.arrayBuffer()),
                              }))
                            );
                            const locked = await packMultiFileMorphLock(entries, lockPass);
                            const ab = locked.buffer.slice(
                              locked.byteOffset,
                              locked.byteOffset + locked.byteLength
                            ) as ArrayBuffer;
                            const {saveOrDownloadBlob} = await import('../engine/nativeBridge');
                            await saveOrDownloadBlob(
                              new Blob([ab], {type: 'application/octet-stream'}),
                              `morph-vault-${Date.now()}.morphlock`
                            );
                            setLockPass('');
                            onShowToast(
                              isTr
                                ? `.morphlock kapsülü oluşturuldu (Parola: ${strength.labelTr}).`
                                : `.morphlock capsule created (Strength: ${strength.labelEn}).`
                            );
                          } catch {
                            onShowToast(isTr ? 'Şifreli kapsül oluşturulamadı.' : 'Failed to create encrypted capsule.');
                          } finally {
                            setPackingLock(false);
                          }
                        }}
                        className="morph-accent-btn h-8 shrink-0 rounded-lg px-2.5 text-[11px] font-bold disabled:opacity-40"
                      >
                        {packingLock ? '...' : isTr ? 'Paketle' : 'Pack'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Clear Selection Button */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onClearFiles();
            }}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-4 text-xs font-bold text-[var(--danger)] transition-colors hover:border-[var(--danger)]"
          >
            <Trash2 className="h-4 w-4" />
            <span>{t('Clear', lang)}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
