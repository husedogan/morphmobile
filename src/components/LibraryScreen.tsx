import React, {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {Capacitor} from '@capacitor/core';
import JSZip from 'jszip';
import {MorphTabBar} from './MorphTabBar';
import {StorageBreakdownReport, collectStorageBreakdown} from '../engine/storageMetrics';

const LazyLibrarySmartDrawer = React.lazy(() =>
  import('./LibrarySmartDrawer').then((m) => ({default: m.LibrarySmartDrawer}))
);
import {
  Archive,
  Award,
  BookOpen,
  Bookmark,
  Briefcase,
  Camera,
  Check,
  CheckSquare,
  ChevronDown,
  Cloud,
  Code,
  Coffee,
  Compass,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  FileArchive,
  FileText,
  Film,
  Flame,
  FolderDown,
  FolderOpen,
  FolderPlus,
  Gamepad2,
  Gift,
  Globe,
  HardDrive,
  Headphones,
  Heart,
  Image as ImageIcon,
  Key,
  LayoutGrid,
  Loader2,
  Lock,
  MapPin,
  Minus,
  MoreVertical,
  Music,
  Package,
  Palette,
  PenLine,
  Plus,
  RotateCcw,
  Search,
  Send,
  Share2,
  Shield,
  ShieldCheck,
  Sparkles,
  ShoppingBag,
  Star,
  Tag,
  Terminal,
  Trash2,
  Video,
  X,
  Zap,
} from 'lucide-react';
import {Lang, t} from '../data/i18n';
import {ExportItem, detectFileKind, formatBytes, formatDate} from '../data/models';
import {MorphEnginesNative} from '../engine/morphEnginesBridge';
import {
  isNativeApp,
  saveOrDownloadBlob,
  shareExportItem,
  shareNativeOrWebBlob,
} from '../engine/nativeBridge';
import {fileExtLower, isRichDocumentExt} from '../engine/previewParsers';
import {
  LibraryFolder,
  computeLibraryStorage,
  loadLibraryFolders,
  loadLibraryItemTags,
  saveLibraryFolders,
  saveLibraryItemTags,
  setLibraryItemFolder,
} from '../engine/workspaceProStore';
import {FileThumb} from './FileThumb';
import {LongPressTruncatedText} from './LongPressFullName';
import {PdfCanvasViewer} from './PdfCanvasViewer';
import {
  FOLDER_ICON_OPTIONS,
  resolveFolderIconId as resolveCatalogFolderIconId,
} from '../data/libraryFolderIcons';
import {UserFeedback} from '../engine/toastPolicy';
import {normalizeTurkishSearch} from '../engine/globalSearch';

interface LibraryScreenProps {
  items: ExportItem[];
  lang: Lang;
  simpleMode?: boolean;
  showStorageSummary?: boolean;
  showFoldersBar?: boolean;
  showFolderLabels?: boolean;
  showDeepMetadata?: boolean;
  trashRetentionDays?: number;
  onDownload: (item: ExportItem) => void;
  onShare: (item: ExportItem) => void;
  onDelete: (id: string) => void;
  onDeleteBatch?: (ids: string[]) => void;
  onRenameItem?: (id: string, newName: string) => void | Promise<void>;
  onSendToStudio?: (items: ExportItem[]) => void | Promise<void>;
  onClearAll: () => void;
  onShowToast?: (msg: string) => void;
  onOpenArchivePreview?: (item: ExportItem) => void;
  onOpenDocumentPreview?: (item: ExportItem) => void;
  onModalCountChange?: (count: number) => void;
  // [Roadmap Stage 1 #15] Optional Studio navigation CTA for true empty library state
  onGoStudio?: () => void;
  closeSignal?: number;
}

// [Roadmap Stage 3D] Expanded media/document categories & A-Z sort
type FilterKind = 'all' | 'image' | 'video' | 'audio' | 'pdf' | 'document' | 'archive' | 'other';
type SortKind = 'newest' | 'oldest' | 'largest' | 'smallest' | 'name_asc';
type FolderPickerTarget =
  | {mode: 'single'; itemId: string; title: string}
  | {mode: 'batch'; itemIds: string[]};

const ALL_FOLDER_ICON_KEY = 'morph_lib_all_icon_v1';
const FOLDER_ICON_SIZE_KEY = 'morph_lib_folder_icon_px_v1';
// [Roadmap Stage 3D] Persisted favorites/starred map merged with item.starred
const LIBRARY_STARRED_KEY = 'morph_library_starred_v1';
const CLEANUP_OLD_MS = 30 * 24 * 60 * 60 * 1000;
const CLEANUP_LARGE_BYTES = 100 * 1024 * 1024;
const MIN_FOLDER_ICON_PX = 28;
const MAX_FOLDER_ICON_PX = 52;
const DEFAULT_FOLDER_ICON_PX = 36;
const FOLDER_HOLD_MS = 850;

function loadLibraryStarredMap(): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(LIBRARY_STARRED_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

function saveLibraryStarredMap(map: Record<string, boolean>): void {
  try {
    window.localStorage.setItem(LIBRARY_STARRED_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

// [Roadmap Stage 3D] Classify video, audio & document files cleanly by mime & extension
function classifyLibraryKind(item: ExportItem): Exclude<FilterKind, 'all'> {
  const base = detectFileKind(item.name, item.mime);
  if (base !== 'other') return base;
  const ext = fileExtLower(item.name);
  const mime = (item.mime || '').split(';')[0].trim().toLowerCase();
  if (
    mime.startsWith('video/') ||
    ['mp4', 'mkv', 'mov', 'webm', 'avi', 'm4v', '3gp', 'ts', 'flv', 'wmv', 'mpeg', 'mpg'].includes(ext)
  ) {
    return 'video';
  }
  if (
    mime.startsWith('audio/') ||
    ['mp3', 'wav', 'aac', 'flac', 'ogg', 'm4a', 'opus', 'aiff', 'wma', 'amr', 'mid', 'midi'].includes(ext)
  ) {
    return 'audio';
  }
  if (mime === 'application/pdf' || ext === 'pdf') {
    return 'pdf';
  }
  if (
    isRichDocumentExt(ext) ||
    mime.startsWith('text/') ||
    mime.includes('document') ||
    mime.includes('spreadsheet') ||
    mime.includes('presentation') ||
    [
      'doc',
      'docx',
      'xls',
      'xlsx',
      'ppt',
      'pptx',
      'odt',
      'ods',
      'odp',
      'rtf',
      'txt',
      'md',
      'csv',
      'tsv',
      'json',
      'xml',
      'html',
      'htm',
      'epub',
      'yaml',
      'yml',
      'log',
    ].includes(ext)
  ) {
    return 'document';
  }
  if (
    mime.includes('zip') ||
    mime.includes('tar') ||
    mime.includes('rar') ||
    mime.includes('7z') ||
    mime.includes('gzip') ||
    ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz'].includes(ext)
  ) {
    return 'archive';
  }
  if (mime.startsWith('image/')) {
    return 'image';
  }
  return 'other';
}

function clampFolderIconPx(raw: number): number {
  if (!Number.isFinite(raw)) return DEFAULT_FOLDER_ICON_PX;
  return Math.max(MIN_FOLDER_ICON_PX, Math.min(MAX_FOLDER_ICON_PX, Math.round(raw / 2) * 2));
}

function resolveFolderIconId(f: LibraryFolder): string {
  const resolved = resolveCatalogFolderIconId(f.icon);
  if (resolved) {
    return resolved;
  }
  const norm = `${f.id} ${f.name}`.toLowerCase();
  if (norm.includes('sosyal') || norm.includes('social')) return 'share';
  if (norm.includes('müzik') || norm.includes('music') || norm.includes('ses') || norm.includes('audio')) return 'music';
  if (norm.includes('belge') || norm.includes('doc')) return 'doc';
  if (norm.includes('iş') || norm.includes('work')) return 'work';
  if (norm.includes('video')) return 'video';
  if (norm.includes('görsel') || norm.includes('image')) return 'image';
  if (norm.includes('arşiv') || norm.includes('archive')) return 'archive';
  return 'folder';
}

const FOLDER_COLORS = ['#EC4899', '#3B82F6', '#10B981', '#F59E0B', '#8B5CF6', '#EF4444', '#06B6D4', '#84CC16'];

interface LibraryActionIconBtnProps {
  label: string;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
}

const LibraryActionIconBtn: React.FC<LibraryActionIconBtnProps> = ({
  label,
  onClick,
  disabled = false,
  className = '',
  children,
}) => {
  const [showHint, setShowHint] = useState(false);
  const timerRef = useRef<number | null>(null);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => clearTimer, []);

  return (
    <div className="relative flex w-full min-w-0 items-center justify-center sm:w-auto">
      {showHint && (
        <span
          role="tooltip"
          className="pointer-events-none absolute -top-9 left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 py-1 text-[10px] font-bold text-[var(--ink)] shadow-lg"
        >
          {label}
        </span>
      )}
      <button
        type="button"
        disabled={disabled}
        onClick={(e) => {
          setShowHint(false);
          onClick(e);
        }}
        onPointerDown={() => {
          if (disabled) return;
          clearTimer();
          timerRef.current = window.setTimeout(() => {
            setShowHint(true);
            window.setTimeout(() => setShowHint(false), 1600);
          }, 420);
        }}
        onPointerUp={clearTimer}
        onPointerCancel={clearTimer}
        onPointerLeave={clearTimer}
        aria-label={label}
        title={label}
        className={`flex min-h-[44px] w-full items-center justify-center rounded-xl transition-colors disabled:cursor-not-allowed disabled:opacity-30 sm:h-12 sm:w-12 ${className}`}
      >
        {children}
      </button>
    </div>
  );
};

export const LibraryScreen: React.FC<LibraryScreenProps> = ({
  items,
  lang,
  simpleMode = false,
  showStorageSummary = true,
  showFoldersBar = true,
  showFolderLabels = false,
  showDeepMetadata = false,
  trashRetentionDays = 14,
  onDownload,
  onShare,
  onDelete,
  onDeleteBatch,
  onRenameItem,
  onSendToStudio,
  onClearAll,
  onShowToast,
  onOpenArchivePreview,
  onOpenDocumentPreview,
  onModalCountChange,
  onGoStudio,
  closeSignal = 0,
}) => {
  const [filter, setFilter] = useState<FilterKind>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKind>('newest');
  const [onlyStarred, setOnlyStarred] = useState(false);
  const [starredMap, setStarredMap] = useState<Record<string, boolean>>(() => loadLibraryStarredMap());
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [zipping, setZipping] = useState(false);
  const [sharingBatch, setSharingBatch] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmCleanOld, setConfirmCleanOld] = useState(false);
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false);
  const [folderPickerTarget, setFolderPickerTarget] = useState<FolderPickerTarget | null>(null);
  const [previewItem, setPreviewItem] = useState<{item: ExportItem; url: string} | null>(null);
  const [showSmartDrawer, setShowSmartDrawer] = useState(false);
  const [storageEstimate, setStorageEstimate] = useState<StorageBreakdownReport | null>(null);

  useEffect(() => {
    if (!showStorageSummary || simpleMode) return;
    let active = true;
    void collectStorageBreakdown().then((rep) => {
      if (active) setStorageEstimate(rep);
    });
    return () => {
      active = false;
    };
  }, [showStorageSummary, simpleMode, items.length]);
  const [previewVideoError, setPreviewVideoError] = useState(false);
  const ownedPreviewUrlRef = useRef<string | null>(null);
  const prevCloseSignalRef = useRef<number>(closeSignal);
  const [folders, setFolders] = useState<LibraryFolder[]>(() => loadLibraryFolders());
  const [itemTags, setItemTags] = useState<Record<string, string>>(() => loadLibraryItemTags());
  const [activeFolder, setActiveFolder] = useState<string>('all');
  const [addingFolder, setAddingFolder] = useState(false);
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [moreMenuItem, setMoreMenuItem] = useState<ExportItem | null>(null);
  const [renamingItem, setRenamingItem] = useState<ExportItem | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [allFolderIconId, setAllFolderIconId] = useState<string>(() => {
    try {
      const saved = window.localStorage.getItem(ALL_FOLDER_ICON_KEY);
      return resolveCatalogFolderIconId(saved) ?? 'grid';
    } catch {
      return 'grid';
    }
  });
  const [folderIconPx, setFolderIconPx] = useState<number>(() => {
    try {
      const raw = Number(window.localStorage.getItem(FOLDER_ICON_SIZE_KEY));
      return Number.isFinite(raw) && raw >= MIN_FOLDER_ICON_PX
        ? clampFolderIconPx(raw)
        : DEFAULT_FOLDER_ICON_PX;
    } catch {
      return DEFAULT_FOLDER_ICON_PX;
    }
  });
  const updateFolderIconPx = (nextRaw: number) => {
    const clamped = clampFolderIconPx(nextRaw);
    setFolderIconPx(clamped);
    try {
      window.localStorage.setItem(FOLDER_ICON_SIZE_KEY, String(clamped));
    } catch {
      // ignore storage errors
    }
  };
  const innerFolderIconPx = Math.max(12, Math.round(folderIconPx * 0.44));
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderIcon, setNewFolderIcon] = useState('folder');
  const [newFolderColor, setNewFolderColor] = useState(FOLDER_COLORS[0]);
  const [holdingFolderId, setHoldingFolderId] = useState<string | null>(null);
  const [holdProgressActive, setHoldProgressActive] = useState(false);
  const folderHoldTimerRef = useRef<number | null>(null);
  const folderHoldVisualTimerRef = useRef<number | null>(null);
  const folderHoldOriginRef = useRef<{x: number; y: number} | null>(null);
  const suppressFolderClickRef = useRef<string | null>(null);
  const folderNameInputRef = useRef<HTMLInputElement | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);

  useLayoutEffect(() => {
    if (!addingFolder || editingFolderId) return;
    try {
      folderNameInputRef.current?.focus({preventScroll: true});
    } catch {
      folderNameInputRef.current?.focus();
    }
  }, [addingFolder, editingFolderId]);

  useLayoutEffect(() => {
    if (!renamingItem) return;
    try {
      renameInputRef.current?.focus({preventScroll: true});
    } catch {
      renameInputRef.current?.focus();
    }
  }, [renamingItem]);

  useEffect(() => {
    setFolders(loadLibraryFolders());
    setItemTags(loadLibraryItemTags());
    if (!showFoldersBar || simpleMode) {
      setActiveFolder('all');
      setAddingFolder(false);
      setEditingFolderId(null);
    }
    if (simpleMode) {
      setFilter('all');
      setSearchQuery('');
      setSortBy('newest');
      setOnlyStarred(false);
      setSelectMode(false);
      setSelectedIds([]);
    }
  }, [showFoldersBar, simpleMode, items.length]);

  const storage = useMemo(() => computeLibraryStorage(items), [items]);

  // [Roadmap Stage 3D] Multi-hue per-category storage breakdown & Old/100MB+ cleanup candidates
  const storageSegments = useMemo(() => {
    let imageBytes = 0;
    let videoBytes = 0;
    let audioBytes = 0;
    let docPdfBytes = 0;
    let archiveOtherBytes = 0;
    let totalBytes = 0;
    const now = Date.now();
    const cleanupItems: ExportItem[] = [];
    let cleanupTotalBytes = 0;

    for (const item of items) {
      const sz = Math.max(0, item.size || 0);
      totalBytes += sz;
      const kind = classifyLibraryKind(item);
      if (kind === 'image') imageBytes += sz;
      else if (kind === 'video') videoBytes += sz;
      else if (kind === 'audio') audioBytes += sz;
      else if (kind === 'pdf' || kind === 'document') docPdfBytes += sz;
      else archiveOtherBytes += sz;

      if (now - item.createdAt >= CLEANUP_OLD_MS || sz >= CLEANUP_LARGE_BYTES) {
        cleanupItems.push(item);
        cleanupTotalBytes += sz;
      }
    }

    return {
      totalBytes: totalBytes || storage.totalBytes,
      imageBytes,
      videoBytes,
      audioBytes,
      docPdfBytes,
      archiveOtherBytes,
      cleanupIds: cleanupItems.map((i) => i.id),
      cleanupTotalBytes,
    };
  }, [items, storage.totalBytes]);

  const isItemStarred = (item: ExportItem): boolean =>
    Object.prototype.hasOwnProperty.call(starredMap, item.id)
      ? Boolean(starredMap[item.id])
      : Boolean(item.starred);

  const toggleStarItem = (item: ExportItem) => {
    const nextVal = !isItemStarred(item);
    setStarredMap((prev) => {
      const next = {...prev, [item.id]: nextVal};
      saveLibraryStarredMap(next);
      return next;
    });
  };

  const starredCount = useMemo(
    () => items.filter((item) => isItemStarred(item)).length,
    [items, starredMap]
  );

  const isExpiredItem = (item: ExportItem) =>
    !item.nativeUri && item.size > 0 && (!item.blob || item.blob.size === 0);

  const clearAllFilters = () => {
    setFilter('all');
    setActiveFolder('all');
    setOnlyStarred(false);
    setSearchQuery('');
  };

  const filtered = useMemo(() => {
    const q = normalizeTurkishSearch(searchQuery);
    const tokens = q ? q.split(' ').filter(Boolean) : [];
    const folderNameById = new Map<string, string>();
    for (const f of folders) folderNameById.set(f.id, f.name);

    const list = items.filter((item) => {
      if (filter !== 'all') {
        const kind = classifyLibraryKind(item);
        if (kind !== filter) {
          return false;
        }
      }
      if (onlyStarred && !isItemStarred(item)) {
        return false;
      }
      if (activeFolder !== 'all' && itemTags[item.id] !== activeFolder) {
        return false;
      }
      if (tokens.length > 0) {
        const folderName = itemTags[item.id] ? folderNameById.get(itemTags[item.id]) || '' : '';
        const tagsStr = Array.isArray(item.tags) ? item.tags.join(' ') : '';
        const extra = item as ExportItem & {notes?: string; summary?: string};
        const haystack = normalizeTurkishSearch(
          `${item.name} ${item.tool || ''} ${folderName} ${tagsStr} ${extra.notes || ''} ${extra.summary || ''} ${item.qualityNotice || ''}`
        );
        if (!tokens.every((tok) => haystack.includes(tok))) {
          return false;
        }
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'oldest') return a.createdAt - b.createdAt;
      if (sortBy === 'largest') return b.size - a.size;
      if (sortBy === 'smallest') return a.size - b.size;
      if (sortBy === 'name_asc') {
        return a.name.localeCompare(b.name, lang === 'tr' ? 'tr' : 'en', {
          numeric: true,
          sensitivity: 'base',
        });
      }
      return b.createdAt - a.createdAt;
    });
    return sorted;
  }, [items, filter, onlyStarred, starredMap, searchQuery, sortBy, activeFolder, itemTags, folders, lang]);

  useEffect(() => {
    // Prune deleted IDs from selection
    setSelectedIds((prev) => prev.filter((id) => items.some((i) => i.id === id)));
  }, [items]);

  const openPreview = (item: ExportItem) => {
    const hasBlob = Boolean(item.blob && item.blob.size > 0);
    const nativePreviewUrl = item.nativeUri && isNativeApp() ? Capacitor.convertFileSrc(item.nativeUri) : '';
    if (!item.previewUrl && !hasBlob && !nativePreviewUrl) {
      onShowToast?.(
        lang === 'tr'
          ? 'Bu dosya için tarayıcı önizlemesi mevcut değil.'
          : 'In-browser preview is unavailable for this file.'
      );
      return;
    }
    const kind = detectFileKind(item.name, item.mime);
    const ext = fileExtLower(item.name);
    const hasReadable = hasBlob || Boolean(nativePreviewUrl);
    if (kind === 'archive' && hasReadable && onOpenArchivePreview) {
      onOpenArchivePreview(item);
      return;
    }
    if ((kind === 'document' || isRichDocumentExt(ext)) && hasReadable && onOpenDocumentPreview) {
      onOpenDocumentPreview(item);
      return;
    }
    if (ownedPreviewUrlRef.current) {
      URL.revokeObjectURL(ownedPreviewUrlRef.current);
      ownedPreviewUrlRef.current = null;
    }
    const isContentUri = Boolean(item.nativeUri && item.nativeUri.startsWith('content://'));
    // For video on native Android: prefer file:// Capacitor Range stream over huge blob URLs,
    // but prefer blob URL over content:// URIs (WebViewLocalServer lacks Range support for content://).
    let url = '';
    if (kind === 'video' && nativePreviewUrl && !isContentUri) {
      url = nativePreviewUrl;
    } else if (kind === 'video' && hasBlob) {
      url = URL.createObjectURL(item.blob);
    } else {
      url = item.previewUrl || nativePreviewUrl || URL.createObjectURL(item.blob);
    }
    if (url !== item.previewUrl && url !== nativePreviewUrl) {
      ownedPreviewUrlRef.current = url;
    }
    setPreviewVideoError(false);
    setPreviewItem({item, url});
  };

  const closePreview = () => {
    if (ownedPreviewUrlRef.current) {
      URL.revokeObjectURL(ownedPreviewUrlRef.current);
      ownedPreviewUrlRef.current = null;
    }
    setPreviewItem(null);
  };

  const clearFolderHoldTimers = () => {
    if (folderHoldTimerRef.current !== null) {
      window.clearTimeout(folderHoldTimerRef.current);
      folderHoldTimerRef.current = null;
    }
    if (folderHoldVisualTimerRef.current !== null) {
      window.clearTimeout(folderHoldVisualTimerRef.current);
      folderHoldVisualTimerRef.current = null;
    }
    folderHoldOriginRef.current = null;
    setHoldingFolderId(null);
    setHoldProgressActive(false);
  };

  // Ensure any created Blob URL and hold timers are always revoked on unmount
  useEffect(() => {
    return () => {
      clearFolderHoldTimers();
      if (ownedPreviewUrlRef.current) {
        URL.revokeObjectURL(ownedPreviewUrlRef.current);
        ownedPreviewUrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    onModalCountChange?.(
      (previewItem ? 1 : 0) +
        (confirmClear ? 1 : 0) +
        (confirmCleanOld ? 1 : 0) +
        (confirmBatchDelete ? 1 : 0) +
        (folderPickerTarget ? 1 : 0) +
        (moreMenuItem ? 1 : 0) +
        (renamingItem ? 1 : 0)
    );
  }, [
    previewItem,
    confirmClear,
    confirmCleanOld,
    confirmBatchDelete,
    folderPickerTarget,
    moreMenuItem,
    renamingItem,
    onModalCountChange,
  ]);

  useEffect(() => {
    if (closeSignal === prevCloseSignalRef.current) return;
    prevCloseSignalRef.current = closeSignal;
    if (previewItem) {
      closePreview();
    } else if (folderPickerTarget) {
      setFolderPickerTarget(null);
    } else if (renamingItem) {
      setRenamingItem(null);
    } else if (moreMenuItem) {
      setMoreMenuItem(null);
    } else if (confirmBatchDelete) {
      setConfirmBatchDelete(false);
    } else if (confirmCleanOld) {
      setConfirmCleanOld(false);
    } else if (confirmClear) {
      setConfirmClear(false);
    }
  }, [
    closeSignal,
    previewItem,
    confirmClear,
    confirmCleanOld,
    confirmBatchDelete,
    folderPickerTarget,
    moreMenuItem,
    renamingItem,
  ]);

  useEffect(() => {
    if (
      !confirmClear &&
      !confirmCleanOld &&
      !confirmBatchDelete &&
      !folderPickerTarget &&
      !previewItem &&
      !moreMenuItem &&
      !renamingItem
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewItem) {
          closePreview();
        } else if (folderPickerTarget) {
          setFolderPickerTarget(null);
        } else if (renamingItem) {
          setRenamingItem(null);
        } else if (moreMenuItem) {
          setMoreMenuItem(null);
        } else if (confirmBatchDelete) {
          setConfirmBatchDelete(false);
        } else if (confirmCleanOld) {
          setConfirmCleanOld(false);
        } else if (confirmClear) {
          setConfirmClear(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    confirmClear,
    confirmCleanOld,
    confirmBatchDelete,
    folderPickerTarget,
    previewItem,
    moreMenuItem,
    renamingItem,
  ]);

  const toggleSelectItem = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const hasReadableContent = (item: ExportItem) =>
    Boolean((item.blob && item.blob.size > 0) || (item.nativeUri && isNativeApp()));

  // [Roadmap Stage 2 #18] Allow selecting any filtered item so expired items can also be batch-deleted or moved
  const selectableFiltered = useMemo(() => filtered, [filtered]);

  // [Roadmap Stage 1 #15 & Stage 2 #18] Apply chosen folder from Folder Picker (single or batch)
  const applyFolderSelection = (folderId: string | null) => {
    if (!folderPickerTarget) return;
    const chosenFolder = folderId ? folders.find((f) => f.id === folderId) : null;
    if (folderPickerTarget.mode === 'single') {
      setItemTags(setLibraryItemFolder(folderPickerTarget.itemId, folderId));
      onShowToast?.(
        chosenFolder
          ? lang === 'tr'
            ? `"${chosenFolder.name}" klasörüne taşındı.`
            : `Moved to "${chosenFolder.name}".`
          : lang === 'tr'
            ? 'Klasörden çıkarıldı.'
            : 'Removed from folder.'
      );
    } else {
      const nextTags: Record<string, string> = {...itemTags};
      for (const id of folderPickerTarget.itemIds) {
        if (folderId) nextTags[id] = folderId;
        else delete nextTags[id];
      }
      saveLibraryItemTags(nextTags);
      setItemTags(nextTags);
      const count = folderPickerTarget.itemIds.length;
      onShowToast?.(
        chosenFolder
          ? lang === 'tr'
            ? `${count} dosya "${chosenFolder.name}" klasörüne taşındı.`
            : `Moved ${count} files to "${chosenFolder.name}".`
          : lang === 'tr'
            ? `${count} dosya klasörsüz olarak işaretlendi.`
            : `Cleared folder for ${count} files.`
      );
      setSelectMode(false);
      setSelectedIds([]);
    }
    setFolderPickerTarget(null);
  };

  const openFolderEditor = (targetId: string) => {
    setAddingFolder(false);
    setEditingFolderId(targetId);
    if (targetId === 'all') {
      setNewFolderName(lang === 'tr' ? 'Tümü' : 'All');
      setNewFolderIcon(allFolderIconId);
      setNewFolderColor('var(--accent)');
      return;
    }
    const target = folders.find((f) => f.id === targetId);
    if (!target) return;
    setNewFolderName(target.name);
    setNewFolderIcon(resolveFolderIconId(target));
    setNewFolderColor(target.color || FOLDER_COLORS[0]);
  };

  const startFolderHold = (targetId: string, e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    clearFolderHoldTimers();
    folderHoldOriginRef.current = {x: e.clientX, y: e.clientY};
    setHoldingFolderId(targetId);
    folderHoldVisualTimerRef.current = window.setTimeout(() => {
      setHoldProgressActive(true);
    }, 180);
    folderHoldTimerRef.current = window.setTimeout(() => {
      suppressFolderClickRef.current = targetId;
      clearFolderHoldTimers();
      try {
        navigator.vibrate?.(20);
      } catch {
        // ignore vibration restrictions
      }
      openFolderEditor(targetId);
    }, FOLDER_HOLD_MS);
  };

  const handleFolderHoldMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = folderHoldOriginRef.current;
    if (!origin) return;
    if (Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > 22) {
      clearFolderHoldTimers();
    }
  };

  const commitFolderForm = () => {
    if (editingFolderId === 'all') {
      const nextIcon = resolveCatalogFolderIconId(newFolderIcon) ?? 'grid';
      setAllFolderIconId(nextIcon);
      try {
        window.localStorage.setItem(ALL_FOLDER_ICON_KEY, nextIcon);
      } catch {
        // ignore storage errors
      }
      setEditingFolderId(null);
      setNewFolderName('');
      UserFeedback.silent(lang === 'tr' ? 'Simge güncellendi.' : 'Icon updated.');
      return;
    }

    if (editingFolderId) {
      const next = folders.map((f) =>
        f.id === editingFolderId
          ? {
              ...f,
              name: newFolderName.trim() || f.name,
              color: newFolderColor.startsWith('#') ? newFolderColor : f.color,
              icon: newFolderIcon,
            }
          : f
      );
      setFolders(next);
      saveLibraryFolders(next);
      setEditingFolderId(null);
      setNewFolderName('');
      UserFeedback.silent(lang === 'tr' ? 'Klasör simgesi güncellendi.' : 'Folder icon updated.');
      return;
    }

    const trimmed = newFolderName.trim() || newFolderIcon.toUpperCase();
    if (folders.length >= 60) {
      onShowToast?.(lang === 'tr' ? 'En fazla 60 klasör eklenebilir.' : 'Maximum 60 folders reached.');
      return;
    }
    const created: LibraryFolder = {
      id: `fld_${Date.now()}`,
      name: trimmed,
      color: newFolderColor.startsWith('#') ? newFolderColor : FOLDER_COLORS[0],
      icon: newFolderIcon,
    };
    const next = [...folders, created];
    setFolders(next);
    saveLibraryFolders(next);
    setNewFolderName('');
    setAddingFolder(false);
  };

  const deleteEditingFolder = () => {
    if (!editingFolderId || editingFolderId === 'all' || !editingFolderId.startsWith('fld_')) return;
    const removedId = editingFolderId;
    const next = folders.filter((f) => f.id !== removedId);
    setFolders(next);
    saveLibraryFolders(next);
    setItemTags((prev) => {
      let changed = false;
      const cleaned: Record<string, string> = {};
      for (const [itemId, folderId] of Object.entries(prev)) {
        if (folderId === removedId) {
          changed = true;
        } else {
          cleaned[itemId] = folderId;
        }
      }
      if (changed) saveLibraryItemTags(cleaned);
      return changed ? cleaned : prev;
    });
    if (activeFolder === removedId) setActiveFolder('all');
    setEditingFolderId(null);
    setNewFolderName('');
    UserFeedback.silent(lang === 'tr' ? 'Klasör kaldırıldı.' : 'Folder removed.');
  };

  const handleBatchZipDownload = async () => {
    const picked = items.filter(
      (i) => selectedIds.includes(i.id) && !isExpiredItem(i) && hasReadableContent(i)
    );
    if (picked.length === 0) {
      onShowToast?.(
        lang === 'tr' ? 'ZIP için geçerli dosya seçilmedi.' : 'No valid files selected for ZIP.'
      );
      return;
    }
    setZipping(true);
    try {
      const zip = new JSZip();
      const usedNames = new Set<string>();
      let addedCount = 0;
      for (const item of picked) {
        let blob: Blob | null = item.blob && item.blob.size > 0 ? item.blob : null;
        if (!blob && item.nativeUri && isNativeApp()) {
          try {
            const resp = await fetch(Capacitor.convertFileSrc(item.nativeUri));
            if (resp.ok) blob = await resp.blob();
          } catch {
            blob = null;
          }
        }
        if (!blob || blob.size === 0) continue;
        let safeName = item.name || 'file';
        if (usedNames.has(safeName.toLowerCase())) {
          const dot = safeName.lastIndexOf('.');
          const base = dot > 0 ? safeName.slice(0, dot) : safeName;
          const ext = dot > 0 ? safeName.slice(dot) : '';
          let n = 2;
          while (usedNames.has(`${base}-${n}${ext}`.toLowerCase())) n++;
          safeName = `${base}-${n}${ext}`;
        }
        usedNames.add(safeName.toLowerCase());
        zip.file(safeName, blob);
        addedCount += 1;
      }
      if (addedCount === 0) {
        onShowToast?.(
          lang === 'tr' ? 'ZIP için okunabilir dosya bulunamadı.' : 'No readable files found for ZIP.'
        );
        return;
      }
      const zipBlob = await zip.generateAsync({type: 'blob'});
      const now = new Date();
      const pad = (v: number) => String(v).padStart(2, '0');
      const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
      await saveOrDownloadBlob(zipBlob, `morph-library-${stamp}.zip`, true);
      const skipped = picked.length - addedCount;
      onShowToast?.(
        skipped > 0
          ? lang === 'tr'
            ? `${addedCount} dosya ZIP olarak kaydedildi (${skipped} okunamayan dosya atlandı).`
            : `Saved ${addedCount} files as ZIP (${skipped} unreadable skipped).`
          : lang === 'tr'
            ? `${addedCount} dosya ZIP olarak kaydedildi.`
            : `Saved ${addedCount} files as ZIP.`
      );
      setSelectMode(false);
      setSelectedIds([]);
    } catch {
      onShowToast?.(t('ProcessFailed', lang));
    } finally {
      setZipping(false);
    }
  };

  // [Roadmap Stage 2 #18] Batch Share selected items via shareExportItem / Web Share API / native ZIP bundle
  const handleBatchShare = async () => {
    const picked = items.filter(
      (i) => selectedIds.includes(i.id) && !isExpiredItem(i) && hasReadableContent(i)
    );
    if (picked.length === 0) {
      onShowToast?.(
        lang === 'tr' ? 'Paylaşım için geçerli dosya seçilmedi.' : 'No valid files selected to share.'
      );
      return;
    }
    setSharingBatch(true);
    try {
      if (picked.length === 1) {
        await shareExportItem(picked[0]);
        setSelectMode(false);
        setSelectedIds([]);
        return;
      }

      // On web, try native multi-file navigator.share first
      if (!isNativeApp() && typeof navigator !== 'undefined' && navigator.canShare) {
        const webFiles = picked
          .filter((it) => it.blob && it.blob.size > 0)
          .map((it) => new File([it.blob], it.name || 'file', {type: it.mime || 'application/octet-stream'}));
        if (webFiles.length === picked.length && navigator.canShare({files: webFiles})) {
          await navigator.share({
            files: webFiles,
            title: lang === 'tr' ? `${webFiles.length} Morph dosyası` : `${webFiles.length} Morph files`,
          });
          setSelectMode(false);
          setSelectedIds([]);
          return;
        }
      }

      // Bundle multiple items into a single shareable ZIP so Android & desktop get one clean share sheet
      const zip = new JSZip();
      const usedNames = new Set<string>();
      let addedCount = 0;
      for (const item of picked) {
        let blob: Blob | null = item.blob && item.blob.size > 0 ? item.blob : null;
        if (!blob && item.nativeUri && isNativeApp()) {
          try {
            const resp = await fetch(Capacitor.convertFileSrc(item.nativeUri));
            if (resp.ok) blob = await resp.blob();
          } catch {
            blob = null;
          }
        }
        if (!blob || blob.size === 0) continue;
        let safeName = item.name || 'file';
        if (usedNames.has(safeName.toLowerCase())) {
          const dot = safeName.lastIndexOf('.');
          const base = dot > 0 ? safeName.slice(0, dot) : safeName;
          const ext = dot > 0 ? safeName.slice(dot) : '';
          let n = 2;
          while (usedNames.has(`${base}-${n}${ext}`.toLowerCase())) n++;
          safeName = `${base}-${n}${ext}`;
        }
        usedNames.add(safeName.toLowerCase());
        zip.file(safeName, blob);
        addedCount += 1;
      }

      if (addedCount === 0) {
        onShowToast?.(
          lang === 'tr' ? 'Paylaşılacak okunabilir dosya bulunamadı.' : 'No readable files found to share.'
        );
        return;
      }
      const zipBlob = await zip.generateAsync({type: 'blob'});
      const now = new Date();
      const pad = (v: number) => String(v).padStart(2, '0');
      const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
      await shareNativeOrWebBlob(zipBlob, `morph-share-${stamp}.zip`, 'application/zip');
      setSelectMode(false);
      setSelectedIds([]);
    } catch {
      onShowToast?.(t('ProcessFailed', lang));
    } finally {
      setSharingBatch(false);
    }
  };

  // [Roadmap Stage 3D] Expanded Filter Tabs including Video, Audio & Document
  const filterTabs: Array<{
    id: FilterKind;
    label: string;
    Icon: React.ComponentType<{className?: string}>;
  }> = [
    {id: 'all', label: t('FilterAll', lang), Icon: LayoutGrid},
    {id: 'image', label: t('FilterImages', lang), Icon: ImageIcon},
    {id: 'video', label: 'Video', Icon: Video},
    {id: 'audio', label: lang === 'tr' ? 'Ses' : 'Audio', Icon: Music},
    {id: 'pdf', label: t('FilterPdf', lang), Icon: FileText},
    {id: 'document', label: lang === 'tr' ? 'Belge' : 'Docs', Icon: BookOpen},
    {id: 'archive', label: t('FilterZip', lang), Icon: Archive},
    {id: 'other', label: t('FilterOther', lang), Icon: Package},
  ];

  const previewKind = previewItem
    ? detectFileKind(previewItem.item.name, previewItem.item.mime)
    : null;

  return (
    <div className={`mx-auto w-full px-4 pb-28 pt-5 sm:px-6 lg:pb-12 lg:pt-8 [@media(max-height:500px)]:pb-[calc(5.5rem+var(--morph-safe-bottom,0px))] [@media(max-height:500px)]:pt-3 ${simpleMode ? 'max-w-2xl' : 'max-w-5xl'}`}>
      <div className="flex items-center justify-between gap-2.5 [@media(orientation:landscape)_and_(max-height:639px)]:pr-20 [@media(orientation:landscape)_and_(max-width:1023px)]:pr-20">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-extrabold tracking-tight text-[var(--ink)] sm:text-3xl">
            {t('Library', lang)}
          </h1>
          {!simpleMode && items.length > 0 && (
            <p className="mt-0.5 truncate text-xs text-[var(--muted)] sm:text-sm">
              <span className="sm:hidden">{`${items.length} ${t('HistoryRecords', lang)}`}</span>
              <span className="hidden sm:inline">{`${t('HistoryLabel', lang)} · ${items.length} ${t('HistoryRecords', lang)}`}</span>
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {!simpleMode && (
            <button
              type="button"
              onClick={() => setShowSmartDrawer(true)}
              aria-label={lang === 'tr' ? 'Çöp, Yinelenenler, Etiketler & EXIF' : 'Trash, Duplicates, Tags & EXIF'}
              title={lang === 'tr' ? 'Çöp, Yinelenenler, Etiketler & EXIF' : 'Trash, Duplicates, Tags & EXIF'}
              className="flex min-h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
            >
              <Sparkles className="h-4 w-4 text-[var(--accent-text)]" />
            </button>
          )}
        {items.length > 0 && (
          <>
            {!simpleMode && (
              <button
                type="button"
                onClick={() => {
                  setSelectMode((v) => {
                    if (v) setSelectedIds([]);
                    return !v;
                  });
                }}
                aria-label={selectMode ? t('Cancel', lang) : lang === 'tr' ? 'Seç' : 'Select'}
                title={selectMode ? t('Cancel', lang) : lang === 'tr' ? 'Seç' : 'Select'}
                className={`flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold whitespace-nowrap transition-colors sm:px-3.5 ${
                  selectMode
                    ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
                    : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]'
                }`}
              >
                <CheckSquare className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">{selectMode ? t('Cancel', lang) : lang === 'tr' ? 'Seç' : 'Select'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              aria-label={t('ClearLibrary', lang)}
              title={t('ClearLibrary', lang)}
              className="flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-semibold whitespace-nowrap text-[var(--danger)] hover:border-[var(--danger)] sm:px-3.5"
            >
              <Trash2 className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">{t('ClearLibrary', lang)}</span>
            </button>
          </>
        )}
        </div>
      </div>

      {/* [Roadmap Stage 3D] Visual Storage Breakdown (Multi-Hue) & Old/100MB+ 1-Tap Cleanup + Project Folders Strip */}
      {!simpleMode && items.length > 0 && (showStorageSummary || showFoldersBar) && (
        <div className="mt-4 space-y-2.5">
          {showStorageSummary && (
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <HardDrive className="h-4 w-4 text-[var(--accent-text)]" />
                <span className="text-xs font-extrabold text-[var(--ink)]">
                  {lang === 'tr' ? 'Depolama Özeti:' : 'Storage Summary:'}{' '}
                  <span className="font-mono-num text-[var(--accent-text)]">
                    {formatBytes(storageSegments.totalBytes)}
                  </span>
                </span>
              </div>
              {storageSegments.cleanupIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setConfirmCleanOld(true)}
                  className="min-h-[36px] rounded-xl border border-amber-500/45 bg-amber-500/12 px-3 py-1 text-[11px] font-bold text-amber-700 dark:text-amber-400 transition-colors hover:bg-amber-500/20"
                >
                  {lang === 'tr'
                    ? `Eski / 100 MB+ Kayıtları Temizle (${storageSegments.cleanupIds.length})`
                    : `Clean Old / 100 MB+ Items (${storageSegments.cleanupIds.length})`}
                </button>
              )}
            </div>
            {storageSegments.totalBytes > 0 && (
              <>
                <div className="mt-2.5 flex h-2 w-full gap-px overflow-hidden rounded-full bg-[var(--inset)]">
                  {storageSegments.imageBytes > 0 && (
                    <div
                      title={`${lang === 'tr' ? 'Görsel' : 'Images'}: ${formatBytes(storageSegments.imageBytes)}`}
                      className="h-full bg-blue-600 dark:bg-blue-400"
                      style={{
                        width: `${Math.max(2, (storageSegments.imageBytes / storageSegments.totalBytes) * 100)}%`,
                      }}
                    />
                  )}
                  {storageSegments.videoBytes > 0 && (
                    <div
                      title={`Video: ${formatBytes(storageSegments.videoBytes)}`}
                      className="h-full bg-violet-600 dark:bg-violet-400"
                      style={{
                        width: `${Math.max(2, (storageSegments.videoBytes / storageSegments.totalBytes) * 100)}%`,
                      }}
                    />
                  )}
                  {storageSegments.audioBytes > 0 && (
                    <div
                      title={`${lang === 'tr' ? 'Ses' : 'Audio'}: ${formatBytes(storageSegments.audioBytes)}`}
                      className="h-full bg-emerald-600 dark:bg-emerald-400"
                      style={{
                        width: `${Math.max(2, (storageSegments.audioBytes / storageSegments.totalBytes) * 100)}%`,
                      }}
                    />
                  )}
                  {storageSegments.docPdfBytes > 0 && (
                    <div
                      title={`${lang === 'tr' ? 'PDF / Belge' : 'PDF / Docs'}: ${formatBytes(storageSegments.docPdfBytes)}`}
                      className="h-full bg-amber-600 dark:bg-amber-400"
                      style={{
                        width: `${Math.max(2, (storageSegments.docPdfBytes / storageSegments.totalBytes) * 100)}%`,
                      }}
                    />
                  )}
                  {storageSegments.archiveOtherBytes > 0 && (
                    <div
                      title={`${lang === 'tr' ? 'Arşiv / Diğer' : 'Archive / Other'}: ${formatBytes(storageSegments.archiveOtherBytes)}`}
                      className="h-full bg-slate-500 dark:bg-slate-400"
                      style={{
                        width: `${Math.max(2, (storageSegments.archiveOtherBytes / storageSegments.totalBytes) * 100)}%`,
                      }}
                    />
                  )}
                </div>
                <div className="font-mono-num mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] font-semibold text-[var(--muted)]">
                  {storageSegments.imageBytes > 0 && (
                    <span className="inline-flex items-center gap-1 text-[var(--ink)]">
                      <span className="h-2 w-2 rounded-full bg-blue-600 dark:bg-blue-400" />
                      {lang === 'tr' ? 'Görsel' : 'Image'} {formatBytes(storageSegments.imageBytes)}
                    </span>
                  )}
                  {storageSegments.videoBytes > 0 && (
                    <span className="inline-flex items-center gap-1 text-[var(--ink)]">
                      <span className="h-2 w-2 rounded-full bg-violet-600 dark:bg-violet-400" />
                      Video {formatBytes(storageSegments.videoBytes)}
                    </span>
                  )}
                  {storageSegments.audioBytes > 0 && (
                    <span className="inline-flex items-center gap-1 text-[var(--ink)]">
                      <span className="h-2 w-2 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                      {lang === 'tr' ? 'Ses' : 'Audio'} {formatBytes(storageSegments.audioBytes)}
                    </span>
                  )}
                  {storageSegments.docPdfBytes > 0 && (
                    <span className="inline-flex items-center gap-1 text-[var(--ink)]">
                      <span className="h-2 w-2 rounded-full bg-amber-600 dark:bg-amber-400" />
                      {lang === 'tr' ? 'PDF / Belge' : 'PDF / Docs'} {formatBytes(storageSegments.docPdfBytes)}
                    </span>
                  )}
                  {storageSegments.archiveOtherBytes > 0 && (
                    <span className="inline-flex items-center gap-1 text-[var(--muted)]">
                      <span className="h-2 w-2 rounded-full bg-slate-500 dark:bg-slate-400" />
                      {lang === 'tr' ? 'Arşiv / Diğer' : 'Archive / Other'}{' '}
                      {formatBytes(storageSegments.archiveOtherBytes)}
                    </span>
                  )}
                </div>
                {storageEstimate && (
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--line)]/60 pt-1.5 text-[10px] font-semibold text-[var(--muted)]">
                    {storageEstimate.estimatedSupported && storageEstimate.quotaBytes > 0 && (
                      <span>
                        {lang === 'tr' ? 'Kota:' : 'Quota:'}{' '}
                        {formatBytes(storageEstimate.usageBytes)} / {formatBytes(storageEstimate.quotaBytes)} ({storageEstimate.usedPercent}%)
                      </span>
                    )}
                    <span>
                      {lang === 'tr' ? 'SW Önbellek:' : 'SW Caches:'} {storageEstimate.cacheNames.length}
                    </span>
                    <span>
                      {lang === 'tr' ? 'Ayar/Yerel:' : 'Prefs/Local:'} {formatBytes(storageEstimate.localStorageBytes)}
                    </span>
                  </div>
                )}
              </>
            )}
          </div>
          )}

          {/* Folder / Tag Filter Bar (Wrapped icon-first; long-press 3s to edit icon) */}
          {showFoldersBar && (
          <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
            {(() => {
              const AllIcon = FOLDER_ICON_OPTIONS.find((o) => o.id === allFolderIconId)?.Icon ?? LayoutGrid;
              const isHoldingAll = holdingFolderId === 'all';
              const isEditingAll = editingFolderId === 'all';
              return (
                <button
                  type="button"
                  onPointerDown={(e) => startFolderHold('all', e)}
                  onPointerMove={handleFolderHoldMove}
                  onPointerUp={clearFolderHoldTimers}
                  onPointerCancel={clearFolderHoldTimers}
                  onPointerLeave={(e) => {
                    if (e.pointerType === 'mouse') clearFolderHoldTimers();
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onClick={() => {
                    if (suppressFolderClickRef.current === 'all') {
                      suppressFolderClickRef.current = null;
                      return;
                    }
                    setActiveFolder('all');
                  }}
                  title={
                    lang === 'tr'
                      ? 'Tüm Klasörler (Simgeyi değiştirmek için 1 sn basılı tut)'
                      : 'All Folders (Hold 1s to change icon)'
                  }
                  aria-label={lang === 'tr' ? 'Tüm Klasörler' : 'All Folders'}
                  className={`relative flex min-h-[36px] min-w-[36px] shrink-0 select-none touch-manipulation items-center justify-center gap-1.5 overflow-hidden rounded-xl border text-[11px] font-bold transition-colors ${
                    showFolderLabels ? 'px-2.5' : ''
                  } ${
                    isEditingAll || activeFolder === 'all'
                      ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
                      : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                  style={{
                    height: `${folderIconPx}px`,
                    width: showFolderLabels ? undefined : `${folderIconPx}px`,
                    minWidth: showFolderLabels ? `${folderIconPx}px` : undefined,
                  }}
                >
                  <AllIcon
                    className="shrink-0"
                    style={{width: `${innerFolderIconPx}px`, height: `${innerFolderIconPx}px`}}
                  />
                  {showFolderLabels && <span>{lang === 'tr' ? 'Tümü' : 'All'}</span>}
                  {isHoldingAll && (
                    <span
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 origin-left bg-[var(--accent)]"
                      style={{
                        transform: holdProgressActive ? 'scaleX(1)' : 'scaleX(0)',
                        transition: holdProgressActive ? `transform ${FOLDER_HOLD_MS - 180}ms linear` : 'none',
                      }}
                    />
                  )}
                </button>
              );
            })()}
            {folders.map((f) => {
              const iconId = resolveFolderIconId(f);
              const FolderIcon = FOLDER_ICON_OPTIONS.find((o) => o.id === iconId)?.Icon ?? FolderOpen;
              const isActive = activeFolder === f.id;
              const isHolding = holdingFolderId === f.id;
              const isEditing = editingFolderId === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  title={
                    lang === 'tr'
                      ? `${f.name} (Simgeyi değiştirmek için 1 sn basılı tut)`
                      : `${f.name} (Hold 1s to change icon)`
                  }
                  aria-label={f.name}
                  onPointerDown={(e) => startFolderHold(f.id, e)}
                  onPointerMove={handleFolderHoldMove}
                  onPointerUp={clearFolderHoldTimers}
                  onPointerCancel={clearFolderHoldTimers}
                  onPointerLeave={(e) => {
                    if (e.pointerType === 'mouse') clearFolderHoldTimers();
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onClick={() => {
                    if (suppressFolderClickRef.current === f.id) {
                      suppressFolderClickRef.current = null;
                      return;
                    }
                    setActiveFolder(isActive ? 'all' : f.id);
                  }}
                  className={`relative flex min-h-[36px] min-w-[36px] shrink-0 select-none touch-manipulation items-center justify-center gap-1.5 overflow-hidden rounded-xl border text-[11px] font-bold transition-colors ${
                    showFolderLabels ? 'px-2.5' : ''
                  } ${
                    isEditing || isActive
                      ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--ink)]'
                      : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                  style={{
                    height: `${folderIconPx}px`,
                    width: showFolderLabels ? undefined : `${folderIconPx}px`,
                    minWidth: showFolderLabels ? `${folderIconPx}px` : undefined,
                  }}
                >
                  <FolderIcon
                    className="shrink-0"
                    style={{
                      color: f.color,
                      width: `${innerFolderIconPx}px`,
                      height: `${innerFolderIconPx}px`,
                    }}
                  />
                  {showFolderLabels && <span>{f.name}</span>}
                  {isHolding && (
                    <span
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 origin-left"
                      style={{
                        backgroundColor: f.color || 'var(--accent)',
                        transform: holdProgressActive ? 'scaleX(1)' : 'scaleX(0)',
                        transition: holdProgressActive ? `transform ${FOLDER_HOLD_MS - 180}ms linear` : 'none',
                      }}
                    />
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                if (editingFolderId) {
                  setEditingFolderId(null);
                  setAddingFolder(false);
                } else {
                  setAddingFolder((v) => {
                    if (!v) {
                      setNewFolderName('');
                      setNewFolderIcon('folder');
                      setNewFolderColor(FOLDER_COLORS[0]);
                    }
                    return !v;
                  });
                }
              }}
              title={lang === 'tr' ? 'Klasör Ekle' : 'Add Folder'}
              aria-label={lang === 'tr' ? 'Klasör Ekle' : 'Add Folder'}
              className={`flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-xl border transition-colors ${
                addingFolder || editingFolderId
                  ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
                  : 'border-dashed border-[var(--line)] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--ink)]'
              }`}
              style={{
                height: `${folderIconPx}px`,
                width: `${folderIconPx}px`,
              }}
            >
              {addingFolder || editingFolderId ? (
                <X style={{width: `${innerFolderIconPx}px`, height: `${innerFolderIconPx}px`}} />
              ) : (
                <FolderPlus style={{width: `${innerFolderIconPx}px`, height: `${innerFolderIconPx}px`}} />
              )}
            </button>
          </div>
          )}

          {/* Clean Icon + Color Folder Creator / 3s Long-Press Editor Card */}
          {showFoldersBar && (addingFolder || editingFolderId !== null) && (
            <div className="mt-2 rounded-2xl border border-[var(--accent)]/40 bg-[var(--surface)] p-3 shadow-lg">
              {editingFolderId !== null && (
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[var(--ink)]">
                    {editingFolderId === 'all'
                      ? lang === 'tr'
                        ? 'Tümü Simgesini Değiştir'
                        : 'Change All Icon'
                      : lang === 'tr'
                        ? 'Klasör Simgesi & Rengini Düzenle'
                        : 'Edit Folder Icon & Color'}
                  </span>
                  {editingFolderId.startsWith('fld_') && (
                    <button
                      type="button"
                      onClick={deleteEditingFolder}
                      aria-label={lang === 'tr' ? 'Klasörü Sil' : 'Delete Folder'}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2.5 text-[11px] font-bold text-[var(--danger)] hover:border-[var(--danger)]"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>{lang === 'tr' ? 'Sil' : 'Delete'}</span>
                    </button>
                  )}
                </div>
              )}
              <div className="flex items-center gap-2">
                {editingFolderId !== 'all' ? (
                  <input
                    ref={folderNameInputRef}
                    type="text"
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitFolderForm();
                    }}
                    placeholder={lang === 'tr' ? 'Ad (isteğe bağlı)…' : 'Name (optional)…'}
                    className="min-w-0 flex-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2 text-base text-[var(--ink)] placeholder:text-xs focus:border-[var(--accent)] focus:outline-none"
                  />
                ) : (
                  <p className="min-w-0 flex-1 text-xs text-[var(--muted)]">
                    {lang === 'tr'
                      ? 'Yeni simgeyi seçip onaylayın.'
                      : 'Choose a new icon and confirm.'}
                  </p>
                )}
                <button
                  type="button"
                  onClick={commitFolderForm}
                  aria-label={lang === 'tr' ? 'Onayla' : 'Confirm'}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl morph-accent-btn"
                >
                  <Check className="h-4 w-4" />
                </button>
              </div>
              {editingFolderId !== 'all' && (
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  {FOLDER_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={c}
                      aria-pressed={newFolderColor === c}
                      onClick={() => setNewFolderColor(c)}
                      className={`h-9 w-9 rounded-full transition-transform ${
                        newFolderColor === c
                          ? 'scale-105 ring-2 ring-[var(--ink)] ring-offset-2 ring-offset-[var(--surface)]'
                          : 'opacity-80 hover:opacity-100'
                      }`}
                      style={{backgroundColor: c}}
                    />
                  ))}
                </div>
              )}
              <div className="mt-2.5 grid max-h-52 grid-cols-6 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-12">
                {FOLDER_ICON_OPTIONS.map(({id, Icon}) => {
                  const sel = newFolderIcon === id;
                  const activeCol = editingFolderId === 'all' ? 'var(--accent)' : newFolderColor;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setNewFolderIcon(id)}
                      aria-label={id}
                      className={`flex h-10 items-center justify-center rounded-xl border transition-colors ${
                        sel
                          ? 'border-[var(--accent)] bg-[var(--accent)]/15'
                          : 'border-[var(--line)] bg-[var(--inset)] hover:border-[var(--accent)]/40'
                      }`}
                    >
                      <Icon className="h-4 w-4" style={{color: sel ? activeCol : 'var(--muted)'}} />
                    </button>
                  );
                })}
              </div>
              {editingFolderId !== null && (
                <div className="mt-3 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[var(--ink)]">
                      {lang === 'tr' ? 'Simge Boyutu' : 'Icon Size'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono-num text-[11px] font-extrabold text-[var(--accent-text)]">
                        {folderIconPx}px
                      </span>
                      {folderIconPx !== DEFAULT_FOLDER_ICON_PX && (
                        <button
                          type="button"
                          onClick={() => updateFolderIconPx(DEFAULT_FOLDER_ICON_PX)}
                          title={lang === 'tr' ? 'Varsayılana Sıfırla (36px)' : 'Reset to Default (36px)'}
                          aria-label={lang === 'tr' ? 'Simge boyutunu sıfırla' : 'Reset icon size'}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[10px] font-bold text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)]"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>{lang === 'tr' ? 'Sıfırla' : 'Reset'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="mt-2 flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => updateFolderIconPx(folderIconPx - 2)}
                      disabled={folderIconPx <= MIN_FOLDER_ICON_PX}
                      aria-label={lang === 'tr' ? 'Simgeleri Küçült' : 'Shrink Icons'}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] transition-colors hover:border-[var(--accent)] disabled:opacity-40"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <input
                      type="range"
                      min={MIN_FOLDER_ICON_PX}
                      max={MAX_FOLDER_ICON_PX}
                      step={2}
                      value={folderIconPx}
                      onChange={(e) => updateFolderIconPx(Number(e.target.value))}
                      aria-label={lang === 'tr' ? 'Kitaplık Simge Boyutu' : 'Library Icon Size'}
                      style={
                        {
                          '--slider-pct': `${Math.round(
                            ((folderIconPx - MIN_FOLDER_ICON_PX) / (MAX_FOLDER_ICON_PX - MIN_FOLDER_ICON_PX)) * 100
                          )}%`,
                        } as React.CSSProperties
                      }
                      className="morph-slider flex-1"
                    />
                    <button
                      type="button"
                      onClick={() => updateFolderIconPx(folderIconPx + 2)}
                      disabled={folderIconPx >= MAX_FOLDER_ICON_PX}
                      aria-label={lang === 'tr' ? 'Simgeleri Büyüt' : 'Enlarge Icons'}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] transition-colors hover:border-[var(--accent)] disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Filter Tabs + Search + Sort Bar */}
      {!simpleMode && items.length > 0 && (
        <div className="mt-3 space-y-2.5">
          {/* Expanding Icon Tab Bar — matches Settings so active filter label smoothly expands */}
          <MorphTabBar<FilterKind>
            ariaLabel={t('Library', lang)}
            items={filterTabs}
            activeId={filter}
            onChange={setFilter}
            className="md:inline-flex md:w-auto md:gap-1.5"
          />

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[160px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={lang === 'tr' ? 'Dosya, etiket veya klasör ara…' : 'Search files, tags, or folders…'}
                aria-label={lang === 'tr' ? 'Dosya, etiket veya klasör ara…' : 'Search files, tags, or folders…'}
                className="morph-search-clean min-h-[44px] w-full rounded-2xl border border-[var(--line)] bg-[var(--surface)] pl-9 pr-11 text-xs text-[var(--ink)] outline-none placeholder:text-[var(--muted)] focus:border-[var(--accent)]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={t('Clear', lang)}
                  className="absolute right-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-[var(--muted)] hover:text-[var(--ink)]"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* [Roadmap Stage 3D] Starred / Favorites filter chip */}
            <button
              type="button"
              onClick={() => setOnlyStarred((v) => !v)}
              aria-pressed={onlyStarred}
              className={`flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-2xl border px-3 text-xs font-bold transition-colors ${
                onlyStarred
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-700 dark:text-amber-400'
                  : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]'
              }`}
            >
              <Star
                className={`h-3.5 w-3.5 shrink-0 ${
                  onlyStarred ? 'text-amber-700 dark:text-amber-400' : 'text-[var(--muted)]'
                }`}
                fill={onlyStarred ? 'currentColor' : 'none'}
              />
              <span>{lang === 'tr' ? 'Yıldızlılar' : 'Starred'}</span>
              {starredCount > 0 && (
                <span className="font-mono-num rounded-full bg-[var(--inset)] px-1.5 py-0.5 text-[10px] font-extrabold text-[var(--ink)]">
                  {starredCount}
                </span>
              )}
            </button>

            <div className="relative shrink-0">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKind)}
                aria-label={lang === 'tr' ? 'Sırala' : 'Sort'}
                className="min-h-[44px] appearance-none rounded-2xl border border-[var(--line)] bg-[var(--surface)] pl-3 pr-8 text-xs font-semibold text-[var(--ink)] outline-none focus:border-[var(--accent)]"
              >
                <option value="newest">{lang === 'tr' ? 'En Yeni' : 'Newest'}</option>
                <option value="oldest">{lang === 'tr' ? 'En Eski' : 'Oldest'}</option>
                <option value="largest">{lang === 'tr' ? 'En Büyük' : 'Largest'}</option>
                <option value="smallest">{lang === 'tr' ? 'En Küçük' : 'Smallest'}</option>
                <option value="name_asc">{lang === 'tr' ? 'Ad (A-Z)' : 'Name (A-Z)'}</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
            </div>
            {isNativeApp() && (
              <button
                type="button"
                onClick={() => void MorphEnginesNative.openDownloadsFolder()}
                title={lang === 'tr' ? 'İndirilenler Klasörünü Aç' : 'Open Downloads Folder'}
                aria-label={lang === 'tr' ? 'Klasörü Aç' : 'Open Folder'}
                className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
              >
                <FolderOpen className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                <span className="hidden sm:inline">{lang === 'tr' ? 'Klasör' : 'Folder'}</span>
              </button>
            )}
          </div>

          {/* [Roadmap Stage 2 #18] Multi-Select Batch Actions Bar (Move to Folder, Share, Send to Studio, ZIP, Delete) */}
          {selectMode && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--accent)]/40 bg-[var(--surface)] px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (selectedIds.length === selectableFiltered.length) {
                      setSelectedIds([]);
                    } else {
                      setSelectedIds(selectableFiltered.map((i) => i.id));
                    }
                  }}
                  className="min-h-[36px] rounded-full border border-[var(--line)] bg-[var(--inset)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)]"
                >
                  {selectedIds.length === selectableFiltered.length && selectableFiltered.length > 0
                    ? lang === 'tr'
                      ? 'Seçimi Kaldır'
                      : 'Deselect All'
                    : lang === 'tr'
                      ? `Tümünü Seç (${selectableFiltered.length})`
                      : `Select All (${selectableFiltered.length})`}
                </button>
                <span className="font-mono-num text-xs font-semibold text-[var(--muted)]">
                  {selectedIds.length} {lang === 'tr' ? 'seçili' : 'selected'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {showFoldersBar && (
                  <button
                    type="button"
                    disabled={selectedIds.length === 0}
                    onClick={() => setFolderPickerTarget({mode: 'batch', itemIds: selectedIds})}
                    className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)] disabled:opacity-45"
                  >
                    <Tag className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                    <span className="break-normal">
                      {lang === 'tr' ? 'Klasöre Taşı' : 'Move Folder'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={selectedIds.length === 0 || sharingBatch}
                  onClick={() => void handleBatchShare()}
                  className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)] disabled:opacity-45"
                >
                  {sharingBatch ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent-text)]" />
                  ) : (
                    <Share2 className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                  )}
                  <span className="break-normal">
                    {lang === 'tr'
                      ? `Paylaş (${selectedIds.length})`
                      : `Share (${selectedIds.length})`}
                  </span>
                </button>
                {onSendToStudio && (
                  <button
                    type="button"
                    disabled={selectedIds.length === 0}
                    onClick={() => {
                      const picked = items.filter(
                        (i) => selectedIds.includes(i.id) && !isExpiredItem(i) && hasReadableContent(i)
                      );
                      if (picked.length === 0) {
                        onShowToast?.(
                          lang === 'tr'
                            ? 'Stüdyoya gönderilecek okunabilir dosya yok.'
                            : 'No readable files to send to Studio.'
                        );
                        return;
                      }
                      setSelectMode(false);
                      setSelectedIds([]);
                      void onSendToStudio(picked);
                    }}
                    className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)] disabled:opacity-45"
                  >
                    <Send className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                    <span className="break-normal">
                      {lang === 'tr'
                        ? `Stüdyoya Gönder (${selectedIds.length})`
                        : `Send to Studio (${selectedIds.length})`}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={selectedIds.length === 0 || zipping}
                  onClick={() => void handleBatchZipDownload()}
                  className="morph-accent-btn flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--accent)]/60 px-3.5 text-xs font-bold disabled:opacity-45"
                >
                  {zipping ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileArchive className="h-3.5 w-3.5" />
                  )}
                  <span className="break-normal">
                    {zipping
                      ? lang === 'tr'
                        ? 'Hazırlanıyor…'
                        : 'Zipping…'
                      : lang === 'tr'
                        ? isNativeApp()
                          ? `ZIP Kaydet (${selectedIds.length})`
                          : `ZIP İndir (${selectedIds.length})`
                        : isNativeApp()
                          ? `Save ZIP (${selectedIds.length})`
                          : `Download ZIP (${selectedIds.length})`}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={selectedIds.length === 0}
                  onClick={() => setConfirmBatchDelete(true)}
                  className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--danger)]/45 bg-[var(--danger)]/10 px-3 text-xs font-bold text-[var(--danger)] transition-colors hover:bg-[var(--danger)]/20 disabled:opacity-45"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span className="break-normal">
                    {lang === 'tr'
                      ? `Sil (${selectedIds.length})`
                      : `Delete (${selectedIds.length})`}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* [Roadmap Stage 1 #15] Items List with True Empty vs Filtered Empty Distinction */}
      <div className="mt-4">
        {items.length === 0 ? (
          <div className="flex flex-col items-start justify-between gap-4 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-6 sm:flex-row sm:items-center">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--inset)] text-[var(--accent-text)]">
                <FolderOpen className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-[var(--ink)]">{t('NoExportsYet', lang)}</p>
                <p className="mt-0.5 text-xs text-[var(--muted)]">{t('LibrarySubtitleEmpty', lang)}</p>
              </div>
            </div>
            {onGoStudio && (
              <button
                type="button"
                onClick={onGoStudio}
                className="morph-accent-btn flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl px-4 text-xs font-bold"
              >
                <Send className="h-3.5 w-3.5 shrink-0" />
                <span>{lang === 'tr' ? 'Stüdyoya Git' : 'Go to Studio'}</span>
              </button>
            )}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-start justify-between gap-4 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-6 sm:flex-row sm:items-center">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--inset)] text-[var(--accent-text)]">
                <Search className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-[var(--ink)]">
                  {lang === 'tr' ? 'Bu filtrede dosya yok' : 'No files match this filter'}
                </p>
                <p className="mt-0.5 text-xs text-[var(--muted)]">
                  {lang === 'tr'
                    ? 'Aktif klasör, kategori, yıldızlı veya arama filtresini temizleyip tüm dosyaları görebilirsin.'
                    : 'Clear active folder, category, starred, or search filters to view all files.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={clearAllFilters}
              className="flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--accent)]/50 bg-[var(--accent)]/12 px-4 text-xs font-bold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent)]/20"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" />
              <span>{lang === 'tr' ? 'Filtreyi Temizle' : 'Clear Filters'}</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {filtered.map((item) => {
              const kind = detectFileKind(item.name, item.mime);
              const ext = fileExtLower(item.name);
              const isBlobExpired = isExpiredItem(item);
              const hasInMemoryBlob = Boolean(item.blob && item.blob.size > 0);
              const hasNativeFile = Boolean(item.nativeUri && isNativeApp());
              const hasReadable = hasInMemoryBlob || hasNativeFile;
              const canPreview =
                !isBlobExpired &&
                (Boolean(item.previewUrl) || hasReadable) &&
                (kind === 'image' ||
                  kind === 'pdf' ||
                  kind === 'video' ||
                  kind === 'audio' ||
                  (kind === 'archive' && hasReadable && Boolean(onOpenArchivePreview)) ||
                  ((kind === 'document' || isRichDocumentExt(ext)) &&
                    hasReadable &&
                    Boolean(onOpenDocumentPreview)));
              const isSelected = selectedIds.includes(item.id);
              const starred = isItemStarred(item);
              return (
                <div
                  key={item.id}
                  onClick={selectMode ? () => toggleSelectItem(item.id) : undefined}
                  className={`flex flex-wrap items-center gap-2.5 rounded-2xl border p-2.5 transition-colors sm:flex-nowrap sm:gap-3 sm:p-3 ${
                    selectMode ? 'cursor-pointer' : ''
                  } ${
                    isSelected
                      ? 'border-[var(--accent)] bg-[var(--accent)]/10'
                      : 'border-[var(--line)] bg-[var(--surface)]'
                  }`}
                >
                  {selectMode && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSelectItem(item.id);
                      }}
                      aria-label={item.name}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors hover:bg-[var(--inset)]"
                    >
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded-md border transition-colors ${
                          isSelected
                            ? 'border-[var(--accent-btn-start,var(--accent))] bg-[var(--accent-btn-start,var(--accent))] text-[var(--accent-ink)]'
                            : 'border-[var(--line)] bg-[var(--inset)] text-transparent'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </span>
                    </button>
                  )}
                  <FileThumb previewUrl={item.previewUrl} kind={kind} alt={item.name} sizeClass="h-11 w-11 sm:h-12 sm:w-12" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <LongPressTruncatedText
                        text={item.name}
                        lang={lang}
                        as="p"
                        className="truncate text-sm font-semibold text-[var(--ink)]"
                      />
                      {/* [Roadmap Stage 3D] 1-tap Favorites / Star toggle */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleStarItem(item);
                        }}
                        aria-label={
                          starred
                            ? lang === 'tr'
                              ? 'Yıldızı kaldır'
                              : 'Remove star'
                            : lang === 'tr'
                              ? 'Yıldızla'
                              : 'Star item'
                        }
                        title={
                          starred
                            ? lang === 'tr'
                              ? 'Yıldızı kaldır'
                              : 'Remove star'
                            : lang === 'tr'
                              ? 'Yıldızla'
                              : 'Star item'
                        }
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition-colors ${
                          starred
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-[var(--muted)] hover:text-amber-700 dark:hover:text-amber-400'
                        }`}
                      >
                        <Star className="h-3.5 w-3.5" fill={starred ? 'currentColor' : 'none'} />
                      </button>
                      {showFoldersBar && itemTags[item.id] && (() => {
                        const fld = folders.find((f) => f.id === itemTags[item.id]);
                        if (!fld) return null;
                        return (
                          <span
                            className="inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[9px] font-bold text-[var(--ink)]"
                            style={{
                              backgroundColor: `${fld.color}20`,
                              borderColor: `${fld.color}55`,
                            }}
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{backgroundColor: fld.color}}
                            />
                            {fld.name}
                          </span>
                        );
                      })()}
                    </div>
                    <p className="font-mono-num mt-0.5 flex items-center gap-1 truncate text-[11px] whitespace-nowrap text-[var(--muted)] sm:text-xs">
                      <span>{formatBytes(item.size)}</span>
                    {(() => {
                      const nq = normalizeTurkishSearch(searchQuery);
                      if (!nq) return null;
                      const toks = nq.split(' ').filter(Boolean);
                      const normName = normalizeTurkishSearch(item.name);
                      if (toks.every((tok) => normName.includes(tok))) return null;
                      const fldName = itemTags[item.id]
                        ? folders.find((f) => f.id === itemTags[item.id])?.name || ''
                        : '';
                      if (fldName && toks.some((tok) => normalizeTurkishSearch(fldName).includes(tok))) {
                        return (
                          <span className="ml-1 rounded bg-[var(--accent)]/15 px-1.5 py-0.5 font-sans text-[9.5px] font-bold text-[var(--accent-text)]">
                            {lang === 'tr' ? `Klasör: ${fldName}` : `Folder: ${fldName}`}
                          </span>
                        );
                      }
                      const matchedTag = (item.tags || []).find((tg) =>
                        toks.some((tok) => normalizeTurkishSearch(tg).includes(tok))
                      );
                      if (matchedTag) {
                        return (
                          <span className="ml-1 rounded bg-[var(--accent)]/15 px-1.5 py-0.5 font-sans text-[9.5px] font-bold text-[var(--accent-text)]">
                            #{matchedTag}
                          </span>
                        );
                      }
                      return null;
                    })()}
                      <span>·</span>
                      {isBlobExpired ? (
                        <span className="font-sans text-[11px] font-semibold text-[var(--warn-text)]">
                          {lang === 'tr' ? 'Oturum süresi doldu (100 MB+)' : 'Session expired (100 MB+)'}
                        </span>
                      ) : (
                        <span className="truncate">{formatDate(item.createdAt, lang)}</span>
                      )}
                    </p>
                  </div>
                  {!selectMode && (
                    <div className="grid w-full min-w-0 shrink-0 grid-cols-6 items-center justify-items-stretch gap-0.5 border-t border-[var(--line)]/50 pt-1.5 sm:flex sm:w-auto sm:justify-end sm:gap-1 sm:border-t-0 sm:pt-0">
                      <LibraryActionIconBtn
                        label={canPreview ? t('Preview', lang) : lang === 'tr' ? 'Dosyayı Aç' : 'Open File'}
                        disabled={!canPreview && !(hasNativeFile && item.nativeUri)}
                        onClick={() => {
                          if (canPreview) {
                            openPreview(item);
                          } else if (hasNativeFile && item.nativeUri) {
                            void MorphEnginesNative.openDownloadedFile({
                              uriOrPath: item.nativeUri,
                              mimeType: item.mime,
                            });
                          }
                        }}
                        className="text-[var(--muted)] hover:bg-[var(--inset)] hover:text-[var(--ink)]"
                      >
                        <Eye className="h-4 w-4" />
                      </LibraryActionIconBtn>

                      <LibraryActionIconBtn
                        label={
                          isNativeApp()
                            ? lang === 'tr'
                              ? 'Klasöre Kaydet'
                              : 'Save to Folder'
                            : t('Download', lang)
                        }
                        disabled={isBlobExpired && !hasNativeFile}
                        onClick={() => onDownload(item)}
                        className="text-[var(--accent-text)] hover:bg-[var(--inset)]"
                      >
                        {isNativeApp() ? (
                          <FolderDown className="h-4 w-4" />
                        ) : (
                          <Download className="h-4 w-4" />
                        )}
                      </LibraryActionIconBtn>

                      <LibraryActionIconBtn
                        label={t('Share', lang)}
                        disabled={isBlobExpired && !hasNativeFile}
                        onClick={() => onShare(item)}
                        className="text-[var(--muted)] hover:bg-[var(--inset)] hover:text-[var(--ink)]"
                      >
                        <Share2 className="h-4 w-4" />
                      </LibraryActionIconBtn>

                      <LibraryActionIconBtn
                        label={lang === 'tr' ? 'Kopyala' : 'Copy'}
                        onClick={() => {
                          void navigator.clipboard?.writeText(item.name).then(() => {
                            onShowToast?.(lang === 'tr' ? 'Kopyalandı' : 'Copied');
                          }).catch(() => {});
                        }}
                        className="text-[var(--muted)] hover:bg-[var(--inset)] hover:text-[var(--ink)]"
                      >
                        <Copy className="h-4 w-4" />
                      </LibraryActionIconBtn>

                      <LibraryActionIconBtn
                        label={lang === 'tr' ? 'Diğer' : 'More'}
                        onClick={() => setMoreMenuItem(item)}
                        className="text-[var(--muted)] hover:bg-[var(--inset)] hover:text-[var(--ink)]"
                      >
                        <MoreVertical className="h-4 w-4" />
                      </LibraryActionIconBtn>

                      <LibraryActionIconBtn
                        label={t('Remove', lang)}
                        onClick={() => onDelete(item.id)}
                        className="text-[var(--muted)] hover:bg-[var(--danger)]/12 hover:text-[var(--danger)]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </LibraryActionIconBtn>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Per-item More actions bottom sheet (Klasör/Etiket, Sistemde Aç, ZIP Dışa Aktar) */}
      {moreMenuItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={moreMenuItem.name}
          onClick={() => setMoreMenuItem(null)}
          className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 px-safe backdrop-blur-sm sm:items-center sm:pt-[max(1rem,var(--morph-safe-top))] sm:pb-[max(1rem,var(--morph-safe-bottom))] sm:pl-[max(1rem,var(--morph-safe-left))] sm:pr-[max(1rem,var(--morph-safe-right))]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85dvh] w-full max-w-sm overflow-y-auto rounded-t-3xl border-t border-[var(--line)] bg-[var(--surface)] p-4 pb-[calc(var(--morph-safe-bottom)+1rem)] text-[var(--ink)] shadow-2xl sm:rounded-3xl sm:border sm:px-5 sm:pt-5 sm:pb-[max(1.25rem,var(--morph-safe-bottom))]"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--line)] sm:hidden" />
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-[var(--line)]">
              <div className="min-w-0 flex-1">
                <p className="select-all break-words text-sm font-bold text-[var(--ink)]">{moreMenuItem.name}</p>
                <p className="font-mono-num mt-0.5 text-xs text-[var(--muted)]">{formatBytes(moreMenuItem.size)}</p>
              </div>
              <button
                type="button"
                onClick={() => setMoreMenuItem(null)}
                aria-label={t('Close', lang)}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 space-y-2">
              {onRenameItem && (
                <button
                  type="button"
                  onClick={() => {
                    const target = moreMenuItem;
                    setMoreMenuItem(null);
                    setRenamingItem(target);
                    setRenameDraft(target.name);
                  }}
                  className="flex min-h-[48px] w-full items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)]"
                >
                  <PenLine className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                  <span>{lang === 'tr' ? 'Yeniden Adlandır' : 'Rename'}</span>
                </button>
              )}
              {onSendToStudio && hasReadableContent(moreMenuItem) && !isExpiredItem(moreMenuItem) && (
                <button
                  type="button"
                  onClick={() => {
                    const target = moreMenuItem;
                    setMoreMenuItem(null);
                    void onSendToStudio([target]);
                  }}
                  className="flex min-h-[48px] w-full items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)]"
                >
                  <Send className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                  <span>{lang === 'tr' ? 'Stüdyoya Gönder' : 'Send to Studio'}</span>
                </button>
              )}
              {Boolean(moreMenuItem.nativeUri && isNativeApp()) && (
                <button
                  type="button"
                  onClick={() => {
                    const uri = moreMenuItem.nativeUri!;
                    const mime = moreMenuItem.mime;
                    setMoreMenuItem(null);
                    void MorphEnginesNative.openDownloadedFile({uriOrPath: uri, mimeType: mime});
                  }}
                  className="flex min-h-[48px] w-full items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)]"
                >
                  <FolderOpen className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                  <span>{lang === 'tr' ? 'Dosyayı Sistemde Aç' : 'Open File'}</span>
                </button>
              )}
              {/* [Roadmap Stage 3D] Star / Unstar action inside More sheet */}
              <button
                type="button"
                onClick={() => {
                  toggleStarItem(moreMenuItem);
                  setMoreMenuItem(null);
                }}
                className="flex min-h-[48px] w-full items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)]"
              >
                <Star
                  className={`h-4 w-4 shrink-0 ${
                    isItemStarred(moreMenuItem)
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-[var(--accent-text)]'
                  }`}
                  fill={isItemStarred(moreMenuItem) ? 'currentColor' : 'none'}
                />
                <span>
                  {isItemStarred(moreMenuItem)
                    ? lang === 'tr'
                      ? 'Yıldızdan Çıkar'
                      : 'Remove from Starred'
                    : lang === 'tr'
                      ? 'Yıldızlılara Ekle'
                      : 'Add to Starred'}
                </span>
              </button>
              {/* [Roadmap Stage 1 #15] Real Folder Picker trigger replacing blind idx+1 cycle */}
              {showFoldersBar && (
                <button
                  type="button"
                  onClick={() => {
                    const target = moreMenuItem;
                    setMoreMenuItem(null);
                    setFolderPickerTarget({mode: 'single', itemId: target.id, title: target.name});
                  }}
                  className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)]"
                >
                  <span className="flex items-center gap-3">
                    <Tag className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                    <span>{lang === 'tr' ? 'Klasör Seç' : 'Choose Folder'}</span>
                  </span>
                  <span className="truncate text-[11px] font-bold text-[var(--muted)]">
                    {folders.find((f) => f.id === itemTags[moreMenuItem.id])?.name ||
                      (lang === 'tr' ? 'Klasörsüz' : 'No Folder')}
                  </span>
                </button>
              )}
              {Boolean(moreMenuItem.blob && moreMenuItem.blob.size > 0) && (
                <button
                  type="button"
                  onClick={async () => {
                    const target = moreMenuItem;
                    setMoreMenuItem(null);
                    try {
                      const z = new JSZip();
                      z.file(target.name || 'file', target.blob);
                      const zBlob = await z.generateAsync({type: 'blob'});
                      await saveOrDownloadBlob(zBlob, `${(target.name || 'export').replace(/\.[^.]+$/, '')}.zip`, true);
                      onShowToast?.(lang === 'tr' ? 'ZIP olarak dışa aktarıldı' : 'Exported as ZIP');
                    } catch {
                      onShowToast?.(t('ProcessFailed', lang));
                    }
                  }}
                  className="flex min-h-[48px] w-full items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)]"
                >
                  <FileArchive className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                  <span>{lang === 'tr' ? 'ZIP Olarak Dışa Aktar' : 'Export as ZIP'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const id = moreMenuItem.id;
                  setMoreMenuItem(null);
                  onDelete(id);
                }}
                className="flex min-h-[48px] w-full items-center gap-3 rounded-2xl border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3.5 text-xs font-bold text-[var(--danger)]"
              >
                <Trash2 className="h-4 w-4 shrink-0" />
                <span>{t('Remove', lang)}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rename Library Item Dialog */}
      {renamingItem && onRenameItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'tr' ? 'Yeniden Adlandır' : 'Rename'}
          onClick={() => setRenamingItem(null)}
          className="fixed inset-0 z-[82] flex items-end justify-center overflow-hidden overscroll-contain bg-black/60 px-safe backdrop-blur-sm sm:items-center sm:p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              const clean = renameDraft.trim();
              if (!clean) return;
              const targetId = renamingItem.id;
              setRenamingItem(null);
              void onRenameItem(targetId, clean);
            }}
            className="w-full max-w-sm rounded-t-3xl border-t border-[var(--line)] bg-[var(--surface)] p-5 pb-[calc(var(--morph-safe-bottom)+1.25rem)] text-[var(--ink)] shadow-2xl sm:rounded-3xl sm:border"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <PenLine className="h-4 w-4 text-[var(--accent-text)]" />
                <h3 className="text-sm font-bold text-[var(--ink)]">
                  {lang === 'tr' ? 'Dosyayı Yeniden Adlandır' : 'Rename File'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRenamingItem(null)}
                aria-label={t('Close', lang)}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              ref={renameInputRef}
              type="text"
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              placeholder={lang === 'tr' ? 'Yeni dosya adı…' : 'New file name…'}
              className="mt-3.5 w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2.5 text-base font-medium text-[var(--ink)] placeholder:text-sm outline-none focus:border-[var(--accent)]"
            />
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setRenamingItem(null)}
                className="min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs font-bold text-[var(--ink)] hover:border-[var(--accent)]"
              >
                {t('Cancel', lang)}
              </button>
              <button
                type="submit"
                disabled={!renameDraft.trim()}
                className="morph-accent-btn min-h-[44px] rounded-xl border border-[var(--accent)]/60 px-3 text-xs font-bold disabled:opacity-45"
              >
                {lang === 'tr' ? 'Kaydet' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* [Roadmap Stage 1 #15 & Stage 2 #18] Real 1-Tap Folder Picker Sheet (Single & Batch) */}
      {folderPickerTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'tr' ? 'Klasör Seç' : 'Choose Folder'}
          onClick={() => setFolderPickerTarget(null)}
          className="fixed inset-0 z-[84] flex items-end justify-center bg-black/60 px-safe backdrop-blur-sm sm:items-center sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[82dvh] w-full max-w-sm overflow-y-auto rounded-t-3xl border-t border-[var(--line)] bg-[var(--surface)] p-4 pb-[calc(var(--morph-safe-bottom)+1rem)] text-[var(--ink)] shadow-2xl sm:rounded-3xl sm:border sm:p-5"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--line)] sm:hidden" />
            <div className="flex items-start justify-between gap-2 border-b border-[var(--line)] pb-3">
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-extrabold text-[var(--ink)]">
                  {lang === 'tr' ? 'Klasör Seç' : 'Choose Folder'}
                </h3>
                <p className="mt-0.5 truncate text-xs text-[var(--muted)]">
                  {folderPickerTarget.mode === 'single'
                    ? folderPickerTarget.title
                    : lang === 'tr'
                      ? `${folderPickerTarget.itemIds.length} seçili dosya taşınacak`
                      : `Move ${folderPickerTarget.itemIds.length} selected files`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFolderPickerTarget(null)}
                aria-label={t('Close', lang)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 space-y-1.5">
              {(() => {
                const isNoneActive =
                  folderPickerTarget.mode === 'single'
                    ? !itemTags[folderPickerTarget.itemId]
                    : folderPickerTarget.itemIds.length > 0 &&
                      folderPickerTarget.itemIds.every((id) => !itemTags[id]);
                return (
                  <button
                    type="button"
                    onClick={() => applyFolderSelection(null)}
                    className={`flex min-h-[46px] w-full items-center justify-between gap-3 rounded-2xl border px-3.5 text-xs font-semibold transition-colors ${
                      isNoneActive
                        ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent-text)]'
                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--ink)] hover:border-[var(--accent)]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <FolderOpen className="h-4 w-4 shrink-0 text-[var(--muted)]" />
                      <span>{lang === 'tr' ? 'Klasörsüz' : 'No Folder'}</span>
                    </span>
                    {isNoneActive && <Check className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />}
                  </button>
                );
              })()}
              {folders.map((f) => {
                const iconId = resolveFolderIconId(f);
                const FolderIcon = FOLDER_ICON_OPTIONS.find((o) => o.id === iconId)?.Icon ?? FolderOpen;
                const isActive =
                  folderPickerTarget.mode === 'single'
                    ? itemTags[folderPickerTarget.itemId] === f.id
                    : folderPickerTarget.itemIds.length > 0 &&
                      folderPickerTarget.itemIds.every((id) => itemTags[id] === f.id);
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => applyFolderSelection(f.id)}
                    className={`flex min-h-[46px] w-full items-center justify-between gap-3 rounded-2xl border px-3.5 text-xs font-semibold transition-colors ${
                      isActive
                        ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--ink)]'
                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--ink)] hover:border-[var(--accent)]'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                        style={{backgroundColor: `${f.color}20`}}
                      >
                        <FolderIcon className="h-3.5 w-3.5" style={{color: f.color}} />
                      </span>
                      <span className="truncate">{f.name}</span>
                    </span>
                    {isActive && <Check className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* [Roadmap Stage 2 #18] Confirm Batch Delete Dialog */}
      {confirmBatchDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'tr' ? 'Seçili dosyaları sil' : 'Delete selected files'}
          className="fixed inset-0 z-[84] flex items-end justify-center bg-black/60 px-safe backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setConfirmBatchDelete(false)}
        >
          <div
            className="max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-t-3xl border-t border-[var(--line)] bg-[var(--surface)] px-5 pt-3 pb-[calc(var(--morph-safe-bottom)+1.25rem)] text-[var(--ink)] shadow-2xl sm:rounded-3xl sm:border sm:px-6 sm:pt-6 sm:pb-[max(1.5rem,var(--morph-safe-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3.5 h-1.5 w-11 rounded-full bg-[var(--line)] sm:hidden" />
            <h3 className="text-lg font-bold">
              {lang === 'tr'
                ? `${selectedIds.length} seçili dosya silinsin mi?`
                : `Delete ${selectedIds.length} selected files?`}
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
              {(() => {
                const totalSelBytes = items
                  .filter((i) => selectedIds.includes(i.id))
                  .reduce((acc, it) => acc + Math.max(0, it.size || 0), 0);
                return lang === 'tr'
                  ? `Toplam ${formatBytes(totalSelBytes)} boyutundaki seçili kayıtlar kitaplıktan kalıcı olarak kaldırılacak.`
                  : `Selected items totaling ${formatBytes(totalSelBytes)} will be permanently removed from the library.`;
              })()}
            </p>
            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmBatchDelete(false)}
                className="min-h-[46px] flex-1 rounded-2xl border border-[var(--line)] bg-[var(--inset)] text-sm font-semibold text-[var(--ink)]"
              >
                {t('Cancel', lang)}
              </button>
              <button
                type="button"
                onClick={() => {
                  const ids = [...selectedIds];
                  if (onDeleteBatch) {
                    onDeleteBatch(ids);
                  } else {
                    ids.forEach((id) => onDelete(id));
                  }
                  setConfirmBatchDelete(false);
                  setSelectMode(false);
                  setSelectedIds([]);
                  onShowToast?.(
                    lang === 'tr'
                      ? `${ids.length} dosya silindi.`
                      : `Deleted ${ids.length} files.`
                  );
                }}
                className="min-h-[46px] flex-1 rounded-2xl border border-[var(--danger-btn,var(--danger))] bg-[var(--danger-btn,var(--danger))] text-sm font-bold text-[var(--danger-ink,#ffffff)] shadow-sm transition-transform active:scale-[0.98]"
              >
                {lang === 'tr' ? 'Sil' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {!simpleMode && (
        <p className="mt-4 flex items-start gap-1.5 text-[11px] leading-snug text-[var(--muted)] sm:text-xs">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
          <span>{t('OriginalSafeNote', lang)}</span>
        </p>
      )}

      {/* Confirm Clear Bottom Sheet on Mobile / Dialog on Desktop */}
      {confirmClear && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('ConfirmClearLibrary', lang)}
          className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 px-safe backdrop-blur-sm sm:items-center sm:pt-[max(1rem,var(--morph-safe-top))] sm:pb-[max(1rem,var(--morph-safe-bottom))] sm:pl-[max(1rem,var(--morph-safe-left))] sm:pr-[max(1rem,var(--morph-safe-right))]"
          onClick={() => setConfirmClear(false)}
        >
          <div
            className="max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-t-3xl border-t border-[var(--line)] bg-[var(--surface)] px-5 pt-3 pb-[calc(var(--morph-safe-bottom)+1.25rem)] text-[var(--ink)] shadow-2xl sm:rounded-3xl sm:border sm:px-6 sm:pt-6 sm:pb-[max(1.5rem,var(--morph-safe-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3.5 h-1.5 w-11 rounded-full bg-[var(--line)] sm:hidden" />
            <h3 className="text-lg font-bold">{t('ConfirmClearLibrary', lang)}</h3>
            <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">{t('OriginalSafeNote', lang)}</p>
            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="min-h-[46px] flex-1 rounded-2xl border border-[var(--line)] bg-[var(--inset)] text-sm font-semibold text-[var(--ink)]"
              >
                {t('Cancel', lang)}
              </button>
              <button
                type="button"
                onClick={() => {
                  onClearAll();
                  setConfirmClear(false);
                }}
                className="min-h-[46px] flex-1 rounded-2xl border border-[var(--danger-btn,var(--danger))] bg-[var(--danger-btn,var(--danger))] text-sm font-bold text-[var(--danger-ink,#ffffff)] shadow-sm transition-transform active:scale-[0.98]"
              >
                {t('Clear', lang)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* [Roadmap Stage 3D] Confirm Clean Old (30d+) / 100 MB+ Files Dialog */}
      {confirmCleanOld && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'tr' ? 'Eski / 100 MB+ kayıtları temizle' : 'Clean old / 100 MB+ items'}
          className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 px-safe backdrop-blur-sm sm:items-center sm:pt-[max(1rem,var(--morph-safe-top))] sm:pb-[max(1rem,var(--morph-safe-bottom))] sm:pl-[max(1rem,var(--morph-safe-left))] sm:pr-[max(1rem,var(--morph-safe-right))]"
          onClick={() => setConfirmCleanOld(false)}
        >
          <div
            className="max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-t-3xl border-t border-[var(--line)] bg-[var(--surface)] px-5 pt-3 pb-[calc(var(--morph-safe-bottom)+1.25rem)] text-[var(--ink)] shadow-2xl sm:rounded-3xl sm:border sm:px-6 sm:pt-6 sm:pb-[max(1.5rem,var(--morph-safe-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3.5 h-1.5 w-11 rounded-full bg-[var(--line)] sm:hidden" />
            <h3 className="text-lg font-bold">
              {lang === 'tr'
                ? `${storageSegments.cleanupIds.length} eski / 100 MB+ kayıt silinsin mi?`
                : `Clean ${storageSegments.cleanupIds.length} old / 100 MB+ items?`}
            </h3>
            <p className="font-mono-num mt-2 inline-flex rounded-xl border border-amber-500/35 bg-amber-500/12 px-2.5 py-1 text-xs font-bold text-amber-700 dark:text-amber-400">
              {`${storageSegments.cleanupIds.length} ${lang === 'tr' ? 'dosya' : 'files'} · ${(storageSegments.cleanupTotalBytes / (1024 * 1024)).toFixed(1)} MB (${formatBytes(storageSegments.cleanupTotalBytes)})`}
            </p>
            <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
              {lang === 'tr'
                ? '30 günden eski veya 100 MB ve üzeri boyutundaki kitaplık kayıtları kalıcı olarak kaldırılır. Cihazına indirdiğin kopyalar etkilenmez.'
                : 'Removes library items older than 30 days or 100 MB and larger. Copies already saved to your device are not affected.'}
            </p>
            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmCleanOld(false)}
                className="min-h-[46px] flex-1 rounded-2xl border border-[var(--line)] bg-[var(--inset)] text-sm font-semibold text-[var(--ink)]"
              >
                {t('Cancel', lang)}
              </button>
              <button
                type="button"
                onClick={() => {
                  const ids = storageSegments.cleanupIds;
                  if (onDeleteBatch) {
                    onDeleteBatch(ids);
                  } else {
                    ids.forEach((id) => onDelete(id));
                  }
                  setConfirmCleanOld(false);
                  onShowToast?.(
                    lang === 'tr'
                      ? `${ids.length} eski / 100 MB+ kayıt temizlendi.`
                      : `Cleaned ${ids.length} old / 100 MB+ items.`
                  );
                }}
                className="min-h-[46px] flex-1 rounded-2xl border border-[var(--danger-btn,var(--danger))] bg-[var(--danger-btn,var(--danger))] text-sm font-bold text-[var(--danger-ink,#ffffff)] shadow-sm transition-transform active:scale-[0.98]"
              >
                {lang === 'tr' ? 'Temizle' : 'Clean'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* In-App Preview Modal (Image, Video, Audio & PDF) */}
      {previewItem && previewKind === 'pdf' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={previewItem.item.name}
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/85 px-safe pt-safe pb-safe backdrop-blur-sm sm:pt-[max(1rem,var(--morph-safe-top))] sm:pb-[max(1rem,var(--morph-safe-bottom))] sm:pl-[max(1rem,var(--morph-safe-left))] sm:pr-[max(1rem,var(--morph-safe-right))]"
          onClick={closePreview}
        >
          <div
            className="flex h-full w-full max-w-4xl flex-col overflow-hidden bg-[var(--surface)] shadow-2xl sm:h-[92dvh] sm:rounded-3xl sm:border sm:border-[var(--line)]"
            onClick={(e) => e.stopPropagation()}
          >
            <PdfCanvasViewer
              file={previewItem.item.blob}
              url={previewItem.url}
              fileName={previewItem.item.name}
              lang={lang}
              fullScreen={true}
              onClose={closePreview}
            />
          </div>
        </div>
      )}

      {previewItem && previewKind !== 'pdf' && (() => {
        const isVideoFallbackPopup = previewKind === 'video' && previewVideoError;
        return (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={previewItem.item.name}
          className={`fixed inset-0 z-[80] flex flex-col pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[calc(var(--morph-safe-top)+0.75rem)] pb-[calc(var(--morph-safe-bottom)+1rem)] ${
            isVideoFallbackPopup
              ? 'items-center justify-center bg-black/72 backdrop-blur-sm'
              : 'bg-black/92 backdrop-blur-md'
          }`}
          onClick={closePreview}
        >
          {!isVideoFallbackPopup && (
            <div className="flex shrink-0 items-center justify-between gap-3 pb-3 text-white" onClick={(e) => e.stopPropagation()}>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{previewItem.item.name}</p>
                <p className="font-mono-num text-[11px] text-white/55">
                  {formatBytes(previewItem.item.size)}
                </p>
              </div>
              <button
                type="button"
                onClick={closePreview}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white transition hover:bg-white/18 active:scale-95"
                aria-label={t('Close', lang)}
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          )}
          <div
            className={
              isVideoFallbackPopup
                ? 'flex w-full items-center justify-center'
                : 'flex min-h-0 flex-1 items-center justify-center overflow-hidden'
            }
            onClick={isVideoFallbackPopup ? undefined : (e) => e.stopPropagation()}
          >
            {previewKind === 'image' ? (
              <img
                src={previewItem.url}
                alt={previewItem.item.name}
                className="max-h-full max-w-full rounded-xl object-contain"
              />
            ) : previewKind === 'video' ? (
              previewVideoError ? (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="relative w-full max-w-sm rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-6 text-[var(--ink)] shadow-2xl"
                >
                  <button
                    type="button"
                    onClick={closePreview}
                    aria-label={t('Close', lang)}
                    className="absolute top-4 right-4 flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/12 text-[var(--accent-text)] transition hover:bg-[var(--accent)]/20 active:scale-95"
                  >
                    <X className="h-5 w-5" />
                  </button>
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--inset)] text-[var(--ink)]">
                    <Film className="h-6 w-6" />
                  </div>
                  <div className="mt-4 text-center">
                    <p className="line-clamp-2 break-words text-sm font-semibold leading-snug text-[var(--ink)]">
                      {previewItem.item.name}
                    </p>
                    <p className="font-mono-num mt-1.5 text-xs text-[var(--muted)]">
                      {(previewItem.item.name.split('.').pop() || 'MP4').toUpperCase()} · {formatBytes(previewItem.item.size)}
                    </p>
                  </div>
                  <div className="my-5 h-px w-full bg-[var(--line)]" />
                  <p className="text-balance break-normal text-center text-xs leading-relaxed text-[var(--muted)]">
                    {lang === 'tr'
                      ? 'Büyük boyutlu veya yüksek çözünürlüklü medya dosyaları uygulama içinde oynatılamaz; sistem medya oynatıcısı ile açılmalıdır.'
                      : 'Large or high-resolution media files cannot be played inside the app; open with the system media player.'}
                  </p>
                  <div className="mt-5">
                    {isNativeApp() && previewItem.item.nativeUri ? (
                      <button
                        type="button"
                        onClick={() =>
                          void MorphEnginesNative.openDownloadedFile({
                            uriOrPath: previewItem.item.nativeUri!,
                            mimeType: previewItem.item.mime,
                          })
                        }
                        className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-white/20 bg-[var(--accent-btn-start,var(--accent))] px-4 py-2.5 text-xs font-bold whitespace-nowrap text-[var(--accent-single-ink)] transition active:scale-[0.98]"
                      >
                        <ExternalLink className="h-4 w-4 shrink-0" />
                        <span>{lang === 'tr' ? 'Sistem Oynatıcısında Aç' : 'Open in System Player'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onDownload(previewItem.item)}
                        className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-white/20 bg-[var(--accent-btn-start,var(--accent))] px-4 py-2.5 text-xs font-bold whitespace-nowrap text-[var(--accent-single-ink)] transition active:scale-[0.98]"
                      >
                        <Download className="h-4 w-4 shrink-0" />
                        <span>{lang === 'tr' ? 'Dosyayı İndir' : 'Download File'}</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <video
                  src={previewItem.url}
                  controls
                  playsInline
                  preload="metadata"
                  autoPlay
                  onError={() => setPreviewVideoError(true)}
                  className="max-h-full max-w-full rounded-xl bg-black"
                />
              )
            ) : (
              /* [Roadmap Stage 3D] Theme-aware audio preview card replacing hardcoded dark surface */
              <div className="flex w-full max-w-md flex-col items-center gap-5 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-6 text-[var(--ink)] shadow-2xl">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--inset)] text-[var(--accent-text)]">
                  <Music className="h-8 w-8" />
                </div>
                <div className="w-full text-center">
                  <p className="break-words text-sm font-bold text-[var(--ink)]">{previewItem.item.name}</p>
                  <p className="font-mono-num mt-1 text-xs text-[var(--muted)]">
                    {formatBytes(previewItem.item.size)}
                  </p>
                </div>
                <audio src={previewItem.url} controls autoPlay className="w-full" />
              </div>
            )}
          </div>
        </div>
        );
      })()}
      {showSmartDrawer && (
        <React.Suspense fallback={null}>
          <LazyLibrarySmartDrawer
            open={showSmartDrawer}
            lang={lang}
            items={items}
            trashRetentionDays={trashRetentionDays}
            showDeepMetadata={showDeepMetadata}
            onChanged={() => {
              // libraryDb notifyLibraryChanged triggers App refresh automatically
            }}
            onToast={onShowToast}
            onClose={() => setShowSmartDrawer(false)}
          />
        </React.Suspense>
      )}
    </div>
  );
};
