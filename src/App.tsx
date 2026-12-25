import React, {Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {Capacitor} from '@capacitor/core';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowUpDown,
  ArrowUpRight,
  AudioLines,
  Camera,
  Check,
  CheckCircle2,
  Clapperboard,
  Cloud,
  Contact,
  Contrast,
  Crop,
  Download,
  Droplets,
  ExternalLink,
  Eye,
  EyeOff,
  FileArchive,
  FileCheck2,
  FileImage,
  FileMinus,
  FileOutput,
  FileText,
  Film,
  FolderOpen,
  Gauge,
  Globe,
  Grid,
  Hash,
  Headphones,
  Image as ImageIcon,
  Info,
  Layers,
  LayoutGrid,
  Link2,
  Lock,
  Maximize2,
  Minimize2,
  Music,
  Package,
  PenLine,
  Plus,
  QrCode,
  RefreshCw,
  Repeat,
  RotateCw,
  ScanLine,
  ScanText,
  Scissors,
  Search,
  Settings,
  Share2,
  SlidersHorizontal,
  Sparkles,
  SquareSplitHorizontal,
  Table2,
  Tag,
  Terminal,
  Trash2,
  Undo2,
  Unlock,
  VolumeX,
  X,
} from 'lucide-react';
import type {AudioStudioTab} from './components/AudioProStudio';
import {ExperimentalFxLayer} from './components/ExperimentalFxLayer';
import type {ImageProTab} from './components/ImageProStudioModal';
import {BottomProgressBarCard, JobOverlay} from './components/JobOverlay';
import {OfflineBanner} from './components/PWAInstallButton';
import type {PdfArchiveTab} from './components/PdfAndArchiveProModal';
import {ErrorView, ResultView} from './components/ResultView';
import type {SettingsCategory} from './components/SettingsScreen';
import {StudioScreen} from './components/StudioScreen';
import type {ToolFlowBottomJobBar} from './components/ToolFlow';
import {UserFeedback} from './engine/toastPolicy';
import {
  detectPlatformFromUrl,
  isSupportedMediaUrl,
  loadDownloadHistory,
  reconcileInterruptedDownloads,
  saveDownloadHistoryEntry,
  updateDownloadHistoryStatus,
} from './engine/linkMetadata';
import {fileExtLower, isRichDocumentExt} from './engine/previewParsers';
import {importMorphPackage} from './engine/projectStorage';
import {
  WorkDraftSnapshot,
  clearWorkDraft,
  loadLatestWorkDraft,
  loadSessionDraft,
  saveSessionDraft,
} from './engine/sessionDraftDb';
import {extractSharedUrls} from './engine/shareIntentParser';
import {NleProjectState} from './engine/videoTimelineEngine';
import {
  QuickToolEntry,
  applyAutoCategorization,
  loadPinnedTools,
  loadRecentTools,
  pushRecentTool,
} from './engine/workspaceProStore';
import {
  ExperimentalToolLauncher,
  LauncherCategoryNode,
  LauncherToolItem,
  resolveLauncherLabelPrefs,
} from './components/ExperimentalToolLauncher';
import {AdminSunsetLockoutOverlay} from './components/AdminSunsetVault'; // [SUNSET]
import {setGlobalTabTransition} from './components/MorphTabBar';
import type {CustomizeWheelTab} from './components/WheelCustomizeModal';
import {WheelActionItem, WheelFab, WheelMenu, isLandscapeFixedWheelViewport} from './components/WheelMenu';

import {lazyWithRetry} from './engine/lazyRetry';

const AudioProStudio = lazyWithRetry(() =>
  import('./components/AudioProStudio').then((m) => ({default: m.AudioProStudio}))
);
const DocumentViewerModal = lazyWithRetry(() =>
  import('./components/DocumentViewerModal').then((m) => ({default: m.DocumentViewerModal}))
);
const FileActionsModal = lazyWithRetry(() =>
  import('./components/FileActionsModal').then((m) => ({default: m.FileActionsModal}))
);
const ImageProStudioModal = lazyWithRetry(() =>
  import('./components/ImageProStudioModal').then((m) => ({default: m.ImageProStudioModal}))
);
const LibraryScreen = lazyWithRetry(() =>
  import('./components/LibraryScreen').then((m) => ({default: m.LibraryScreen}))
);
const MainWheelCustomizeModal = lazyWithRetry(() =>
  import('./components/MainWheelCustomizeModal').then((m) => ({default: m.MainWheelCustomizeModal}))
);
const MorphTerminalModal = lazyWithRetry(() =>
  import('./components/MorphTerminalModal').then((m) => ({default: m.MorphTerminalModal}))
);
const PdfAndArchiveProModal = lazyWithRetry(() =>
  import('./components/PdfAndArchiveProModal').then((m) => ({default: m.PdfAndArchiveProModal}))
);
const PdfCanvasViewer = lazyWithRetry(() =>
  import('./components/PdfCanvasViewer').then((m) => ({default: m.PdfCanvasViewer}))
);
const QrStudioModal = lazyWithRetry(() =>
  import('./components/QrStudioModal').then((m) => ({default: m.QrStudioModal}))
);
const SettingsScreen = lazyWithRetry(() =>
  import('./components/SettingsScreen').then((m) => ({default: m.SettingsScreen}))
);
const ToolFlow = lazyWithRetry(() =>
  import('./components/ToolFlow').then((m) => ({default: m.ToolFlow}))
);
const WheelCustomizeModal = lazyWithRetry(() =>
  import('./components/WheelCustomizeModal').then((m) => ({default: m.WheelCustomizeModal}))
);

const LazyScreenFallback = (
  <div className="flex min-h-[42vh] items-center justify-center">
    <div className="h-6 w-6 animate-spin rounded-full border-2 border-[var(--accent)] border-t-transparent" />
  </div>
);
import {t} from './data/i18n';
import {
  ALL_CONVERT_FORMATS_CATALOG,
  ALL_MAIN_WHEEL_CATALOG,
  ALL_TOOLS,
  ALL_WHEEL_ACTIONS_CATALOG,
  DEFAULT_MAIN_WHEEL_ITEMS,
  DEFAULT_WHEEL_CONFIG,
  getWheelModeForKind,
  getWheelStyleForKind,
  ExportItem,
  ExportResult,
  JobState,
  JobTelemetryMeta,
  MIN_WHEEL_SLICES,
  getMaxWheelSlicesForStyle,
  PickedFile,
  Prefs,
  SERVER_TOOLS,
  ServerToolDef,
  ToolId,
  buildPickedFile,
  convertTargetsForSelection,
  formatBytes,
  serverToolsForSelection,
  shortWheelToolLabel,
  smartConvertTargetsForSelection,
  smartToolIdsForSelection,
  toolsForSelection,
} from './data/models';
import {applyThemeTokens, resolveIsDark} from './data/themes';
import {FloatingPerfHud} from './components/FloatingPerfHud';
import {extractErrorDiagnostics, recordAdminError} from './engine/adminErrorLog';
import {computeBatchRenamedNames} from './engine/fileInspector';
import {
  GithubUpdateInfo,
  UpdateDownloadProgress,
  applyPwaUpdateIfWaiting,
  checkGithubUpdates,
  downloadMorphApkInApp,
  isUpdateApkDownloaded,
  syncDownloadedApkStatus,
} from './engine/githubUpdater';
import {
  autoCleanLibrary,
  clearAllExports,
  deleteExportItem,
  loadLibraryItems,
  loadPrefs,
  purgeExpiredTrash,
  reconcileLibraryWithDisk,
  renameExportItem,
  saveExportItems,
  savePrefs,
  softDeleteExportItem,
  subscribeLibraryChanges,
} from './engine/libraryDb';
import type {SearchableEntry} from './engine/globalSearch';

const LazyGlobalSearchOverlay = lazy(() =>
  import('./components/GlobalSearchOverlay').then((m) => ({default: m.GlobalSearchOverlay}))
);
const LazyDesignStudioModal = lazy(() =>
  import('./components/DesignStudioModal').then((m) => ({default: m.DesignStudioModal}))
);
const LazySpreadsheetEditorModal = lazy(() =>
  import('./components/SpreadsheetEditorModal').then((m) => ({default: m.SpreadsheetEditorModal}))
);
const LazyMediaConvertersDrawer = lazy(() =>
  import('./components/MediaConvertersDrawer').then((m) => ({default: m.MediaConvertersDrawer}))
);
import type {ConverterTab} from './components/MediaConvertersDrawer';
import {
  LinkDownloadError,
  downloadBuiltInLink,
  formatSafeHostLabel,
  getDownloadEngineLabel,
  sanitizeEngineErrorMessage,
  sanitizeTelemetryStep,
} from './engine/linkDownloader';
import type {LinkDownloadFailureState} from './components/LinkDownloaderPro';
import {MorphEnginesNative, applyScreenOrientationPref} from './engine/morphEnginesBridge';
import {
  acquireJobWakeLock,
  completeNativeBgJobNotification,
  ensureStoragePermission,
  hasNativeFfmpeg,
  isNativeApp,
  notifyJobCompleted,
  onNativeBgJobCancelled,
  saveOrDownloadBlob,
  saveOrDownloadExportItem,
  shareExportItem,
  shareNativeOrWebBlob,
  startNativeBgJobNotification,
  stopNativeBgJobNotification,
  updateNativeBgJobNotification,
} from './engine/nativeBridge';
import {ToolOptions, runEmbeddedMediaTool, runLocalTool} from './engine/processor';
import {
  cancelServerJob,
  checkServerHealth,
  downloadServerOutput,
  fetchServerJobStatus,
  submitServerUrl,
} from './engine/serverApi';

type Tab = 'studio' | 'library' | 'settings';
type ToolMode = 'convert' | 'tools' | 'web' | null;
type WheelKind = 'main' | 'convert' | 'tools' | 'actions' | null;

/**
 * Extract a human-readable message from anything thrown.
 * FFmpeg runs inside a module worker, so a rejected `ffmpeg.exec()` can surface as a cross-realm
 * error object that fails `instanceof Error` in the main thread. Without this the user only saw the
 * generic "İşlem tamamlanamadı." instead of "Kare yakalanamadı." and the cause was lost.
 */
function errorText(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err.trim()) return err;
  if (err && typeof err === 'object') {
    const direct = (err as {message?: unknown}).message;
    if (typeof direct === 'string' && direct.trim()) return direct;
    const nested = (err as {data?: {message?: unknown}}).data?.message;
    if (typeof nested === 'string' && nested.trim()) return nested;
  }
  return fallback;
}

function wheelIconForLocalTool(id: ToolId) {
  switch (id) {
    case 'CONVERT':
      return ArrowLeftRight;
    case 'COMPRESS':
      return Minimize2;
    case 'METADATA':
      return Tag;
    case 'EDIT':
      return SlidersHorizontal;
    case 'CROP':
      return Crop;
    case 'FILTERS':
      return Sparkles;
    case 'WATERMARK':
    case 'PDF_WATERMARK':
      return Droplets;
    case 'FRAME':
      return FileImage;
    case 'COLLAGE':
      return Grid;
    case 'STITCH_IMAGES':
      return Layers;
    case 'SCAN_DOC':
      return ScanLine;
    case 'SOCIAL_FIT':
      return Maximize2;
    case 'REDACT':
      return EyeOff;
    case 'IMAGE_GRID_SPLIT':
      return LayoutGrid;
    case 'GIF_MAKE':
      return Film;
    case 'PASSPORT_GRID':
      return Contact;
    case 'DPI_CONVERT':
      return Gauge;
    case 'ICON_PACK':
      return Package;
    case 'PDF_VIEWER':
      return Eye;
    case 'PDF_CREATE':
    case 'PDF_MERGE':
    case 'PDF_TO_IMAGES':
      return FileText;
    case 'PDF_SPLIT':
      return Scissors;
    case 'PDF_REMOVE_PAGES':
      return FileMinus;
    case 'PDF_EXTRACT_PAGES':
      return FileOutput;
    case 'PDF_ROTATE':
      return RotateCw;
    case 'PDF_GRAYSCALE':
      return Contrast;
    case 'PDF_NUP':
      return Layers;
    case 'PDF_OPTIMIZE':
      return SlidersHorizontal;
    case 'PDF_STAMP':
      return Hash;
    case 'ZIP_CREATE':
    case 'ZIP_EXTRACT':
      return FileArchive;
    case 'BATCH_RENAME':
      return PenLine;
    case 'FILE_HASH_INFO':
      return FileCheck2;
    case 'OCR_TEXT':
      return ScanText;
    case 'FILE_ENCRYPT':
      return Lock;
    case 'FILE_DECRYPT':
      return Unlock;
  }
}

export default function App() {
  const [prefs, setPrefs] = useState<Prefs>(() => loadPrefs());
  const [isDark, setIsDark] = useState<boolean>(() => resolveIsDark(prefs.theme));
  const [tab, setTab] = useState<Tab>('studio');
  const [toolMode, setToolMode] = useState<ToolMode>(null);
  const toolModeRef = useRef<ToolMode>(toolMode);
  toolModeRef.current = toolMode;
  const [directTool, setDirectTool] = useState<ToolId | null>(null);
  const [directFormat, setDirectFormat] = useState<string | null>(null);
  const [directServerTool, setDirectServerTool] = useState<ServerToolDef | null>(null);
  const [files, setFiles] = useState<PickedFile[]>([]);
  const filesRef = useRef<PickedFile[]>(files);
  filesRef.current = files;
  const draftHydratedRef = useRef(false);
  const [library, setLibrary] = useState<ExportItem[]>([]);
  const [job, setJob] = useState<JobState>({status: 'idle'});
  const [activeVideoStudioJob, setActiveVideoStudioJob] = useState(false);
  const videoStudioAutoExpandRef = useRef(false);
  const [jobOverlayExpanded, setJobOverlayExpanded] = useState(false);
  const [collapseJobSignal, setCollapseJobSignal] = useState(0);
  const [expandJobSignal, setExpandJobSignal] = useState(0);
  const [jobPaused, setJobPaused] = useState(false);
  const jobPausedRef = useRef(false);
  const [jobElapsedSec, setJobElapsedSec] = useState(0);
  const jobStartedAtRef = useRef<number>(Date.now());
  const [altBarDoneResult, setAltBarDoneResult] = useState<ExportResult | null>(null);
  const activeLinkJobRequestRef = useRef<{url: string; options: Record<string, string>} | null>(null);
  const lastLinkMetaRef = useRef<JobTelemetryMeta | undefined>(undefined);
  const jobIdCounterRef = useRef(0);
  const [serverStatus, setServerStatus] = useState('');
  const [wheelKind, setWheelKind] = useState<WheelKind>(null);
  const [settingsCategory, setSettingsCategory] = useState<SettingsCategory>('appearance');
  const [customizeModal, setCustomizeModal] = useState<{open: boolean; tab: CustomizeWheelTab}>({
    open: false,
    tab: 'tools',
  });
  const [showGlobalSearch, setShowGlobalSearch] = useState(false);
  const [showDesignStudio, setShowDesignStudio] = useState(false);
  const [showSpreadsheetStudio, setShowSpreadsheetStudio] = useState(false);
  const [mediaConverterModal, setMediaConverterModal] = useState<{open: boolean; tab: ConverterTab}>({
    open: false,
    tab: 'subtitles',
  });
  const [pendingWorkDraft, setPendingWorkDraft] = useState<WorkDraftSnapshot | null>(() =>
    loadLatestWorkDraft()
  );

  useEffect(() => {
    if (!prefs.expGlobalSearch || prefs.simpleMode) return;
    const onGlobalKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowGlobalSearch((v) => !v);
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, [prefs.expGlobalSearch, prefs.simpleMode]);

  const globalSearchEntries = useMemo<SearchableEntry[]>(() => {
    const isTrLang = prefs.lang === 'tr';
    const baseEntries: SearchableEntry[] = [
      {id: 'nav:pdf_pro', kind: 'tool', title: isTrLang ? 'PDF Düzenleyici' : 'PDF Editor', subtitle: isTrLang ? 'Metin düzenleme · Kırpma · Üstveri · İmza · Kitapçık' : 'Text editing · Crop · Metadata · Sign · Booklet', keywords: 'pdf edit metin bates crop metadata booklet imza'},
      {id: 'nav:web', kind: 'tool', title: isTrLang ? 'Bağlantı İndirici' : 'Link Downloader', subtitle: isTrLang ? 'Kuyruk · Zamanlayıcı · Toplu bağlantı · Çerez' : 'Queue · Schedule · Batch URL · Cookies', keywords: 'indir download link baglanti youtube instagram tiktok queue kuyruk'},
      {id: 'studio:design', kind: 'tool', title: isTrLang ? 'Tasarım Stüdyosu' : 'Design Studio', subtitle: isTrLang ? 'Katmanlı düzenleme · Şablonlar · Marka kiti' : 'Layered canvas · Templates · Brand kit', keywords: 'tasarim design poster story slide sablon marka'},
      {id: 'studio:spreadsheet', kind: 'tool', title: isTrLang ? 'Tablo Düzenleyici' : 'Spreadsheet Editor', subtitle: isTrLang ? 'XLSX ve CSV tabloları · Formüller' : 'XLSX & CSV sheets · Formulas', keywords: 'excel xlsx csv tablo sheet formul hesap'},
      {id: 'conv:subtitles', kind: 'tool', title: isTrLang ? 'Altyazı Araçları' : 'Subtitle Tools', subtitle: isTrLang ? 'SRT · VTT · ASS · Zaman kaydırma ve hız' : 'SRT · VTT · ASS · Time shift & speed', keywords: 'altyazi subtitle srt vtt ass sbv shift senkron'},
      {id: 'conv:data', kind: 'tool', title: isTrLang ? 'Veri Dönüştürücü' : 'Data Converter', subtitle: 'JSON · CSV · XML · YAML', keywords: 'json csv xml yaml veri data donustur convert'},
      {id: 'conv:audio', kind: 'tool', title: isTrLang ? 'Ses Dönüştürücü' : 'Audio Converter', subtitle: isTrLang ? 'FLAC · Opus · ALAC · Ses seviyesi eşitleme' : 'FLAC · Opus · ALAC · Loudness normalize', keywords: 'flac opus alac lufs ses audio normalize'},
      {id: 'conv:lossless', kind: 'tool', title: isTrLang ? 'Hızlı Kesme & Ses Eşleme' : 'Fast Trim & Audio Sync', subtitle: isTrLang ? 'Yeniden kodlamadan kesme ve ses değiştirme' : 'Lossless trim and audio track replace', keywords: 'kayipsiz lossless cut kes senkron av sync ses degistir'},
      {id: 'nav:library', kind: 'library', title: isTrLang ? 'Kitaplık' : 'Library', subtitle: `${library.length} ${isTrLang ? 'dosya' : 'files'}`, keywords: 'kitaplik kutuphane library arsiv dosyalar'},
      {id: 'nav:settings', kind: 'setting', title: isTrLang ? 'Ayarlar' : 'Settings', subtitle: isTrLang ? 'Tema · Otomatik temizlik · Yedek' : 'Theme · Auto clean · Backup', keywords: 'ayarlar settings tema temizlik yedek'},
    ];
    for (const item of library.slice(0, 60)) {
      baseEntries.push({
        id: `lib:${item.id}`,
        kind: 'library',
        title: item.name,
        subtitle: item.tool,
        badge: (item.name.split('.').pop() || '').toUpperCase(),
        keywords: `${item.name} ${item.tool} ${(item.tags ?? []).join(' ')}`,
      });
    }
    return baseEntries;
  }, [prefs.lang, library]);
  const [showMainWheelCustomize, setShowMainWheelCustomize] = useState(false);
  const [showManageTools, setShowManageTools] = useState(false);
  const [showFileActions, setShowFileActions] = useState(false);
  const [libraryOverlayCount, setLibraryOverlayCount] = useState(0);
  const [libraryCloseSignal, setLibraryCloseSignal] = useState(0);
  const [settingsOverlayCount, setSettingsOverlayCount] = useState(0);
  const [settingsCloseSignal, setSettingsCloseSignal] = useState(0);
  const [toolSubOpen, setToolSubOpen] = useState(false);
  const [toolCloseSignal, setToolCloseSignal] = useState(0);
  const [resultPreviewOpen, setResultPreviewOpen] = useState(false);
  const [resultPreviewCloseSignal, setResultPreviewCloseSignal] = useState(0);
  const [previewTarget, setPreviewTarget] = useState<PickedFile | null>(null);
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState<string | null>(null);
  const [sourcePreviewText, setSourcePreviewText] = useState<string | null>(null);
  const [sourceVideoError, setSourceVideoError] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [downloadReadyNotice, setDownloadReadyNotice] = useState<{
    id: string;
    result: ExportResult;
    folderName?: string | null;
    subtitle?: string;
    wasExpanded?: boolean;
  } | null>(null);
  const [webLinkFailedNotice, setWebLinkFailedNotice] = useState<{
    id: string;
    title: string;
    message: string;
    reportCode?: string;
    nextStep?: string;
    meta?: JobTelemetryMeta;
  } | null>(null);
  const [jobDisplayOverride, setJobDisplayOverride] = useState<'capsule' | 'bar' | null>(null);
  const [showWheelCloud, setShowWheelCloud] = useState<boolean>(false);
  const [showGearCloud, setShowGearCloud] = useState<boolean>(false);
  const [isLandscapeFixedWheel, setIsLandscapeFixedWheel] = useState<boolean>(() =>
    isLandscapeFixedWheelViewport()
  );

  const effectiveJobFloating =
    !toolMode ||
    activeVideoStudioJob ||
    (jobDisplayOverride === 'capsule'
      ? true
      : jobDisplayOverride === 'bar' && toolMode === 'web'
        ? false
        : prefs.expJobFloatingDefault === true);

  // Reset per-job display override once a job finishes, cancels, or fails
  useEffect(() => {
    if (job.status !== 'running' && jobDisplayOverride !== null) {
      setJobDisplayOverride(null);
    }
  }, [job.status, jobDisplayOverride]);

  // Auto-expand JobOverlay once when a VideoEditor (video_studio) export starts so progress + Cancel
  // are always visible above the z-[70] fullscreen VideoEditor even with expJobFloatingDefault: false.
  useEffect(() => {
    if (!activeVideoStudioJob || job.status !== 'running') {
      videoStudioAutoExpandRef.current = false;
      if (activeVideoStudioJob && job.status !== 'running') {
        setActiveVideoStudioJob(false);
      }
      return;
    }
    if (!videoStudioAutoExpandRef.current) {
      videoStudioAutoExpandRef.current = true;
      setExpandJobSignal((n) => n + 1);
    }
  }, [activeVideoStudioJob, job.status]);

  useEffect(() => {
    const syncWheelAnchor = () => {
      setIsLandscapeFixedWheel(isLandscapeFixedWheelViewport());
    };
    syncWheelAnchor();
    window.addEventListener('resize', syncWheelAnchor);
    window.addEventListener('orientationchange', syncWheelAnchor);
    window.visualViewport?.addEventListener('resize', syncWheelAnchor);
    return () => {
      window.removeEventListener('resize', syncWheelAnchor);
      window.removeEventListener('orientationchange', syncWheelAnchor);
      window.visualViewport?.removeEventListener('resize', syncWheelAnchor);
    };
  }, []);
  const [updateInfo, setUpdateInfo] = useState<GithubUpdateInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateDownload, setUpdateDownload] = useState<UpdateDownloadProgress | null>(null);
  const [apkReadyOnDevice, setApkReadyOnDevice] = useState<boolean>(false);
  const [linkDownloadError, setLinkDownloadError] = useState<LinkDownloadFailureState | null>(null);
  const updateDownloadBusyRef = useRef<boolean>(false);

  const abortRef = useRef<AbortController | null>(null);
  const queueAbortsRef = useRef<Set<AbortController>>(new Set());
  const activeServerJobIdRef = useRef<string | null>(null);
  const wheelDocInputRef = useRef<HTMLInputElement>(null);
  const wheelPhotoInputRef = useRef<HTMLInputElement>(null);
  const wheelVideoInputRef = useRef<HTMLInputElement>(null);
  const wheelRichDocInputRef = useRef<HTMLInputElement>(null);

  const lang = prefs.lang;
  const serverReady = prefs.serverUrl.trim().length > 0;

  useLayoutEffect(() => {
    const dark = applyThemeTokens(prefs.theme, prefs.preset, prefs);
    setIsDark(dark);
    savePrefs(prefs);
  }, [prefs]);

  useEffect(() => {
    const onExternalPrefsSync = (ev: Event) => {
      const detail = (ev as CustomEvent<Partial<Prefs>>).detail;
      if (!detail || typeof detail !== 'object') return;
      setPrefs((prev) => ({...prev, ...detail}));
    };
    window.addEventListener('morph:prefs-sync', onExternalPrefsSync);
    return () => window.removeEventListener('morph:prefs-sync', onExternalPrefsSync);
  }, []);

  useEffect(() => {
    applyScreenOrientationPref(prefs.screenOrientationLock ?? 'auto').catch(() => {});
  }, [prefs.screenOrientationLock]);

  useEffect(() => {
    setGlobalTabTransition(prefs.expTabTransition ?? 'instant');
  }, [prefs.expTabTransition]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      if (prefs.theme === 'system') {
        setIsDark(applyThemeTokens('system', prefs.preset, prefs));
      }
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [prefs]);

  // Recover Android WebView surface & system bars cleanly after returning from translucent system dialogs (e.g. APK PackageInstaller)
  useEffect(() => {
    if (!isNativeApp()) return;
    let rafId: number | null = null;
    let nestedRafId: number | null = null;
    const refreshCompositorSurface = () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (nestedRafId !== null) {
        window.cancelAnimationFrame(nestedRafId);
        nestedRafId = null;
      }
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        setIsDark(applyThemeTokens(prefs.theme, prefs.preset, prefs));
        const root = document.documentElement;
        root.style.opacity = '0.999';
        nestedRafId = window.requestAnimationFrame(() => {
          nestedRafId = null;
          root.style.opacity = '';
        });
      });
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshCompositorSurface();
      }
    };
    window.addEventListener('morphNativeResume', refreshCompositorSurface);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (nestedRafId !== null) window.cancelAnimationFrame(nestedRafId);
      document.documentElement.style.opacity = '';
      window.removeEventListener('morphNativeResume', refreshCompositorSurface);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [prefs]);

  useEffect(() => {
    if (!prefs.videoEditorAutoSizing) return;
    let timer: number | null = null;
    const syncAutoSizing = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        applyThemeTokens(prefs.theme, prefs.preset, prefs);
      }, 90);
    };
    window.addEventListener('resize', syncAutoSizing);
    window.addEventListener('orientationchange', syncAutoSizing);
    window.visualViewport?.addEventListener('resize', syncAutoSizing);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener('resize', syncAutoSizing);
      window.removeEventListener('orientationchange', syncAutoSizing);
      window.visualViewport?.removeEventListener('resize', syncAutoSizing);
    };
  }, [prefs]);

  const replaceLibrarySafely = useCallback((nextItems: ExportItem[]) => {
    setLibrary((prev) => {
      const prevById = new Map<string, ExportItem>(prev.map((i) => [i.id, i]));
      const merged = nextItems.map((item) => {
        const existing = prevById.get(item.id);
        // Preserve in-memory session blob for 100MB+ web items whose IDB record holds a 0-byte placeholder
        if (
          existing &&
          !item.nativeUri &&
          item.size > 0 &&
          (!item.blob || item.blob.size === 0) &&
          existing.blob &&
          existing.blob.size > 0
        ) {
          return {
            ...item,
            blob: existing.blob,
            previewUrl: item.previewUrl || existing.previewUrl,
          };
        }
        return item;
      });
      const activeUrls = new Set(merged.map((i) => i.previewUrl).filter(Boolean));
      prev.forEach((old) => {
        if (old.previewUrl && !activeUrls.has(old.previewUrl)) {
          URL.revokeObjectURL(old.previewUrl);
        }
      });
      return merged;
    });
  }, []);

  const prependLibraryItems = useCallback((added: ExportItem[]) => {
    setLibrary((prev) => {
      const addedIds = new Set(added.map((a) => a.id));
      const kept = prev.filter((p) => !addedIds.has(p.id));
      const next = [...added, ...kept].slice(0, 200);
      const activeUrls = new Set(next.map((i) => i.previewUrl).filter(Boolean));
      prev.forEach((old) => {
        if (old.previewUrl && !activeUrls.has(old.previewUrl)) {
          URL.revokeObjectURL(old.previewUrl);
        }
      });
      return next;
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadSessionDraft()
      .then((draft) => {
        if (cancelled) return;
        draftHydratedRef.current = true;
        if (draft && draft.files.length > 0 && filesRef.current.length === 0) {
          setFiles(draft.files);
          const curLang = loadPrefs().lang;
          const count = draft.files.length;
          window.setTimeout(() => {
            showToast(
              curLang === 'tr'
                ? `Kurtarılan taslak yüklendi (${count} dosya)`
                : `Recovered draft restored (${count} ${count === 1 ? 'file' : 'files'})`
            );
          }, 450);
        }
      })
      .catch(() => {
        draftHydratedRef.current = true;
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!draftHydratedRef.current) return;
    const timer = window.setTimeout(() => {
      saveSessionDraft(files).catch(() => {});
    }, 250);
    return () => window.clearTimeout(timer);
  }, [files]);

  useEffect(() => {
    const flushDraft = () => {
      if (!draftHydratedRef.current) return;
      saveSessionDraft(filesRef.current).catch(() => {});
    };
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') flushDraft();
    };
    document.addEventListener('visibilitychange', onVisChange);
    window.addEventListener('pagehide', flushDraft);
    return () => {
      document.removeEventListener('visibilitychange', onVisChange);
      window.removeEventListener('pagehide', flushDraft);
    };
  }, []);

  useEffect(() => {
    const refreshLibrary = () => {
      loadLibraryItems().then(replaceLibrarySafely).catch(() => {});
    };
    refreshLibrary();
    reconcileInterruptedDownloads(loadPrefs().lang);
    // [I-01 & UX-03] Run throttled auto-clean (never deletes starred items) & expired trash purge
    const curPrefsOnMount = loadPrefs();
    if ((curPrefsOnMount.libraryAutoCleanDays ?? 0) > 0) {
      void autoCleanLibrary(curPrefsOnMount.libraryAutoCleanDays ?? 0).catch(() => {});
    }
    void purgeExpiredTrash(curPrefsOnMount.trashRetentionDays ?? 14).catch(() => {});
    try {
      if (localStorage.getItem('morph_aura_migrated_pending_v1331')) {
        localStorage.removeItem('morph_aura_migrated_pending_v1331');
        localStorage.setItem('morph_aura_migrated_shown_v1331', '1');
        const curLang = loadPrefs().lang;
        window.setTimeout(() => {
          showToast(
            curLang === 'tr'
              ? 'Aura kaldırıldı, yeni tasarım: Prizma'
              : 'Aura was removed, new design: Prism'
          );
        }, 600);
      }
    } catch {
      // Ignore storage restrictions
    }
    if (isNativeApp()) {
      MorphEnginesNative.cleanupOrphanPartialDownloads().catch(() => {});
      reconcileLibraryWithDisk().then(replaceLibrarySafely).catch(() => {});
    }
    const unsub = subscribeLibraryChanges(refreshLibrary);
    checkGithubUpdates()
      .then((info) => {
        setUpdateInfo(info);
        if (info.hasUpdate) {
          syncDownloadedApkStatus(info)
            .then(setApkReadyOnDevice)
            .catch(() => {});
        } else {
          setApkReadyOnDevice(false);
        }
      })
      .catch(() => {});
    if (isNativeApp()) {
      ensureStoragePermission(true).catch(() => {});
    }
    return unsub;
  }, [replaceLibrarySafely]);

  // Re-verify cached APK on disk whenever returning to the app (e.g. after deferring Android's system installer)
  useEffect(() => {
    if (!updateInfo?.hasUpdate) {
      setApkReadyOnDevice(false);
      return;
    }
    let cancelled = false;
    const verify = () => {
      syncDownloadedApkStatus(updateInfo)
        .then((ready) => {
          if (!cancelled) setApkReadyOnDevice(ready);
        })
        .catch(() => {});
    };
    verify();
    const onVisible = () => {
      if (document.visibilityState === 'visible') verify();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', verify);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', verify);
    };
  }, [updateInfo]);

  useEffect(() => {
    if (tab !== 'library') return;
    const syncNow = () => {
      reconcileLibraryWithDisk().then(replaceLibrarySafely).catch(() => {});
    };
    syncNow();
    const onVisible = () => {
      if (document.visibilityState === 'visible') syncNow();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', syncNow);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', syncNow);
    };
  }, [tab, replaceLibrarySafely]);

  const resetNavigationFlow = useCallback(() => {
    setDirectTool(null);
    setDirectFormat(null);
    setDirectServerTool(null);
    setToolMode(null);
  }, []);

  const clearTerminalJobState = useCallback(() => {
    setWebLinkFailedNotice(null);
    setJob((cur) => (cur.status === 'running' ? cur : {status: 'idle'}));
  }, []);

  const [showTerminal, setShowTerminal] = useState(false);
  const [audioStudioModal, setAudioStudioModal] = useState<{
    open: boolean;
    tab: AudioStudioTab;
    file: File | null;
  }>({open: false, tab: 'waveform', file: null});
  const [imageProModal, setImageProModal] = useState<{
    open: boolean;
    tab: ImageProTab;
    file: File | null;
  }>({open: false, tab: 'compare', file: null});
  const [pdfArchiveModal, setPdfArchiveModal] = useState<{
    open: boolean;
    tab: PdfArchiveTab;
    initialZipFile?: File | null;
    initialPdfFile?: File | null;
  }>({open: false, tab: 'pdf_organize'});
  const [qrStudioOpen, setQrStudioOpen] = useState(false);
  const [docViewerModal, setDocViewerModal] = useState<{
    open: boolean;
    file: File | Blob | null;
    name: string;
    size: number;
    mime?: string;
  }>({open: false, file: null, name: '', size: 0});
  const [importedMorphProject, setImportedMorphProject] = useState<NleProjectState | null>(null);
  const [initialLinkUrl, setInitialLinkUrl] = useState('');
  const [clipboardUrlBanner, setClipboardUrlBanner] = useState<string | null>(null);
  const lastDismissedClipUrlRef = useRef<string>('');
  const [pinnedTools, setPinnedTools] = useState<QuickToolEntry[]>(() => loadPinnedTools());
  const [recentTools, setRecentTools] = useState<QuickToolEntry[]>(() => loadRecentTools());

  const recordRecentTool = useCallback((entry: QuickToolEntry) => {
    setRecentTools(pushRecentTool(entry));
  }, []);

  // Global Escape key closes top-most overlay/modal (U-9)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showTerminal) {
        e.preventDefault();
        setShowTerminal(false);
      } else if (audioStudioModal.open) {
        e.preventDefault();
        setAudioStudioModal((p) => ({...p, open: false}));
      } else if (imageProModal.open) {
        e.preventDefault();
        setImageProModal((p) => ({...p, open: false}));
      } else if (pdfArchiveModal.open) {
        e.preventDefault();
        setPdfArchiveModal((p) => ({...p, open: false}));
      } else if (qrStudioOpen) {
        e.preventDefault();
        setQrStudioOpen(false);
      } else if (docViewerModal.open) {
        e.preventDefault();
        setDocViewerModal((p) => ({...p, open: false}));
      } else if (previewTarget) {
        e.preventDefault();
        const shouldRevoke = !previewTarget.previewUrl;
        setPreviewTarget(null);
        setSourcePreviewText(null);
        setSourcePreviewUrl((prev) => {
          if (prev && shouldRevoke) URL.revokeObjectURL(prev);
          return null;
        });
      } else if (showMainWheelCustomize) {
        e.preventDefault();
        setShowMainWheelCustomize(false);
      } else if (customizeModal.open) {
        e.preventDefault();
        setCustomizeModal((m) => ({...m, open: false}));
      } else if (showManageTools) {
        e.preventDefault();
        setShowManageTools(false);
      } else if (showFileActions) {
        e.preventDefault();
        setShowFileActions(false);
      } else if (wheelKind) {
        e.preventDefault();
        setWheelKind(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showTerminal,
    audioStudioModal.open,
    imageProModal.open,
    pdfArchiveModal.open,
    qrStudioOpen,
    docViewerModal.open,
    previewTarget,
    showMainWheelCustomize,
    customizeModal.open,
    showManageTools,
    showFileActions,
    wheelKind,
  ]);

  const isSimpleMode = Boolean(prefs.simpleMode);
  const showClipboardBannerRef = useRef<boolean>(!isSimpleMode && Boolean(prefs.proShowClipboardBanner));
  showClipboardBannerRef.current = !isSimpleMode && Boolean(prefs.proShowClipboardBanner);

  useEffect(() => {
    if (isSimpleMode || !prefs.proShowClipboardBanner) {
      setClipboardUrlBanner(null);
    }
    if (isSimpleMode) {
      setWheelKind(null);
    }
  }, [isSimpleMode, prefs.proShowClipboardBanner]);

  // Item 8: Web Share Target (?url= / ?text=), PWA Shortcuts (?action=download|library) & Smart Clipboard URL Detection
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const params = new URLSearchParams(window.location.search);
      const actionParam = (params.get('action') || '').toLowerCase();
      const sharedRaw = params.get('url') || params.get('text') || '';
      const matched = sharedRaw.match(/https?:\/\/\S+/i)?.[0]?.replace(/[),.;!?\]]+$/, '');
      if (matched) {
        setInitialLinkUrl(matched);
        setToolMode('web');
        window.history.replaceState({}, '', window.location.pathname);
      } else if (actionParam === 'download') {
        setToolMode('web');
        window.history.replaceState({}, '', window.location.pathname);
      } else if (actionParam === 'library') {
        setTab('library');
        window.history.replaceState({}, '', window.location.pathname);
      }
    } catch {
      // ignore
    }

    const checkClipboard = async () => {
      if (!showClipboardBannerRef.current) return;
      try {
        if (!navigator.clipboard?.readText) return;
        const txt = (await navigator.clipboard.readText()).trim();
        if (txt && txt !== lastDismissedClipUrlRef.current && isSupportedMediaUrl(txt)) {
          setClipboardUrlBanner(txt);
        }
      } catch {
        // clipboard permission not granted yet
      }
    };

    const onFocus = () => {
      void checkClipboard();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  useEffect(() => {
    if (!prefs.expTerminal) {
      setShowTerminal(false);
      return;
    }
    const onTermKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (((e.ctrlKey || e.metaKey) && key === '`') || ((e.ctrlKey || e.metaKey) && e.shiftKey && key === 't')) {
        e.preventDefault();
        setShowTerminal((v) => !v);
      }
    };
    window.addEventListener('keydown', onTermKey);
    return () => window.removeEventListener('keydown', onTermKey);
  }, [prefs.expTerminal]);

  const hasDimmedOverlay =
    wheelKind !== null ||
    showTerminal ||
    audioStudioModal.open ||
    imageProModal.open ||
    pdfArchiveModal.open ||
    qrStudioOpen ||
    showFileActions ||
    showManageTools ||
    customizeModal.open ||
    showMainWheelCustomize ||
    docViewerModal.open ||
    Boolean(previewTarget) ||
    (job.status === 'running' && jobOverlayExpanded);

  useLayoutEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.classList.toggle('morph-overlay-active', hasDimmedOverlay);
    return () => {
      root.classList.remove('morph-overlay-active');
    };
  }, [hasDimmedOverlay]);

  // Always start top-level tabs cleanly at scrollY=0 so sticky header never clips screen titles
  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.scrollTo(0, 0);
  }, [tab]);

  // Android / browser hardware Back button steps back layer-by-layer instead of exiting early (U-10, A-9)
  const overlayDepth =
    (tab !== 'studio' ? 1 : 0) +
    (toolMode ? 1 : 0) +
    (toolMode && toolSubOpen ? 1 : 0) +
    (jobOverlayExpanded ? 1 : 0) +
    (job.status === 'done' || job.status === 'failed' ? 1 : 0) +
    (job.status === 'done' && resultPreviewOpen ? 1 : 0) +
    (wheelKind ? 1 : 0) +
    (showTerminal ? 1 : 0) +
    (audioStudioModal.open ? 1 : 0) +
    (imageProModal.open ? 1 : 0) +
    (pdfArchiveModal.open ? 1 : 0) +
    (qrStudioOpen ? 1 : 0) +
    (docViewerModal.open ? 1 : 0) +
    (showFileActions ? 1 : 0) +
    (showManageTools ? 1 : 0) +
    (customizeModal.open ? 1 : 0) +
    (showMainWheelCustomize ? 1 : 0) +
    (previewTarget ? 1 : 0) +
    (tab === 'library' ? libraryOverlayCount : 0) +
    (tab === 'settings' ? settingsOverlayCount : 0);
  const pushedHistoryDepthRef = useRef(0);

  useEffect(() => {
    if (!toolMode && toolSubOpen) {
      setToolSubOpen(false);
    }
    if (tab !== 'library' && libraryOverlayCount !== 0) {
      setLibraryOverlayCount(0);
    }
    if (tab !== 'settings' && settingsOverlayCount !== 0) {
      setSettingsOverlayCount(0);
    }
  }, [toolMode, toolSubOpen, tab, libraryOverlayCount, settingsOverlayCount]);

  useEffect(() => {
    if (job.status !== 'done' && resultPreviewOpen) {
      setResultPreviewOpen(false);
    }
  }, [job.status, resultPreviewOpen]);

  useEffect(() => {
    if (overlayDepth > pushedHistoryDepthRef.current) {
      const toPush = overlayDepth - pushedHistoryDepthRef.current;
      try {
        for (let i = 0; i < toPush; i++) {
          window.history.pushState({morphLayer: true, depth: pushedHistoryDepthRef.current + i + 1}, '');
        }
        pushedHistoryDepthRef.current = overlayDepth;
      } catch {
        // Ignore restricted history environments
      }
    } else if (overlayDepth < pushedHistoryDepthRef.current) {
      pushedHistoryDepthRef.current = Math.max(0, overlayDepth);
    }
  }, [overlayDepth]);

  useEffect(() => {
    const handleStepBack = (fromNative: boolean) => {
      if (!fromNative) {
        pushedHistoryDepthRef.current = Math.max(0, pushedHistoryDepthRef.current - 1);
      }
      if (showTerminal) {
        setShowTerminal(false);
        return;
      }
      if (audioStudioModal.open) {
        setAudioStudioModal((p) => ({...p, open: false}));
        return;
      }
      if (imageProModal.open) {
        setImageProModal((p) => ({...p, open: false}));
        return;
      }
      if (pdfArchiveModal.open) {
        setPdfArchiveModal((p) => ({...p, open: false}));
        return;
      }
      if (qrStudioOpen) {
        setQrStudioOpen(false);
        return;
      }
      if (docViewerModal.open) {
        setDocViewerModal((p) => ({...p, open: false}));
        return;
      }
      if (previewTarget) {
        const shouldRevoke = !previewTarget.previewUrl;
        setPreviewTarget(null);
        setSourcePreviewText(null);
        setSourcePreviewUrl((prev) => {
          if (prev && shouldRevoke) URL.revokeObjectURL(prev);
          return null;
        });
        return;
      }
      if (showMainWheelCustomize) {
        setShowMainWheelCustomize(false);
        return;
      }
      if (customizeModal.open) {
        setCustomizeModal((m) => ({...m, open: false}));
        return;
      }
      if (showManageTools) {
        setShowManageTools(false);
        return;
      }
      if (showFileActions) {
        setShowFileActions(false);
        return;
      }
      if (jobOverlayExpanded) {
        setCollapseJobSignal((n) => n + 1);
        return;
      }
      if (wheelKind) {
        setWheelKind(null);
        return;
      }
      if (job.status === 'done' && resultPreviewOpen) {
        setResultPreviewCloseSignal((n) => n + 1);
        return;
      }
      if (job.status === 'done') {
        // E·Y8: After export, Back returns cleanly to the main list instead of a stale tool screen
        setJob({status: 'idle'});
        resetNavigationFlow();
        window.scrollTo({top: 0});
        return;
      }
      if (job.status === 'failed') {
        // Preserve open project/editor state when dismissing an error dialog
        setJob({status: 'idle'});
        return;
      }
      if (toolMode && toolSubOpen) {
        setToolCloseSignal((n) => n + 1);
        return;
      }
      if (toolMode) {
        resetNavigationFlow();
        window.scrollTo({top: 0});
        return;
      }
      if (tab === 'library' && libraryOverlayCount > 0) {
        setLibraryCloseSignal((n) => n + 1);
        return;
      }
      if (tab === 'settings' && settingsOverlayCount > 0) {
        setSettingsCloseSignal((n) => n + 1);
        return;
      }
      if (tab !== 'studio') {
        // E·Y4: Single Back press from Library/Settings returns to Studio cleanly (never exits app from sub-screens)
        setTab('studio');
        window.scrollTo({top: 0});
        return;
      }
      if (fromNative && isNativeApp()) {
        MorphEnginesNative.minimizeApp().catch(() => {});
      }
    };
    const onPopState = () => handleStepBack(false);
    const onNativeBack = () => handleStepBack(true);
    window.addEventListener('popstate', onPopState);
    window.addEventListener('morphNativeBack', onNativeBack);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('morphNativeBack', onNativeBack);
    };
  }, [
    showTerminal,
    audioStudioModal.open,
    imageProModal.open,
    pdfArchiveModal.open,
    qrStudioOpen,
    docViewerModal.open,
    previewTarget,
    showMainWheelCustomize,
    customizeModal.open,
    showManageTools,
    showFileActions,
    jobOverlayExpanded,
    wheelKind,
    resultPreviewOpen,
    job.status,
    toolMode,
    toolSubOpen,
    libraryOverlayCount,
    settingsOverlayCount,
    tab,
    resetNavigationFlow,
  ]);

  // Keep screen awake during active encoding/downloading jobs and notify once when completed
  const jobStatus = job.status;
  const doneResultRef = useRef<ExportResult | null>(null);
  if (job.status === 'done') {
    doneResultRef.current = job.result;
  }
  const langRef = useRef(lang);
  langRef.current = lang;

  useEffect(() => {
    if (jobStatus !== 'running') return;
    if (!jobPausedRef.current) {
      jobStartedAtRef.current = Date.now();
      setJobElapsedSec(0);
    }
    const tickId = window.setInterval(() => {
      if (!jobPausedRef.current) {
        setJobElapsedSec(Math.max(0, Math.round((Date.now() - jobStartedAtRef.current) / 1000)));
      }
    }, 500);
    let active = true;
    let releaseFn: (() => void) | null = null;
    acquireJobWakeLock().then((fn) => {
      if (!active) {
        fn?.();
      } else {
        releaseFn = fn;
      }
    });
    return () => {
      window.clearInterval(tickId);
      active = false;
      releaseFn?.();
    };
  }, [jobStatus]);

  useEffect(() => {
    if (jobStatus === 'done' && doneResultRef.current) {
      notifyJobCompleted('Morph', `${doneResultRef.current.tool} · ${t('JobDoneTitle', langRef.current)}`);
    }
  }, [jobStatus]);

  // Safety 3-second auto-dismiss when clouds are revealed on touch/focus
  useEffect(() => {
    if (!showWheelCloud) return;
    const timer = setTimeout(() => setShowWheelCloud(false), 3000);
    return () => clearTimeout(timer);
  }, [showWheelCloud]);

  useEffect(() => {
    if (!showGearCloud) return;
    const timer = setTimeout(() => setShowGearCloud(false), 3000);
    return () => clearTimeout(timer);
  }, [showGearCloud]);

  const showToast = useCallback((msg: string) => {
    UserFeedback.emit(msg, (filteredMsg) => {
      setToast(filteredMsg);
      setTimeout(() => setToast((cur) => (cur === filteredMsg ? null : cur)), 2800);
    });
  }, []);

  useEffect(() => {
    if (job.status !== 'cancelled') return;
    const timer = window.setTimeout(() => {
      setJob((cur) => (cur.status === 'cancelled' ? {status: 'idle'} : cur));
    }, 3600);
    return () => window.clearTimeout(timer);
  }, [job.status]);

  useEffect(() => {
    if (!webLinkFailedNotice) return;
    const noticeId = webLinkFailedNotice.id;
    const timer = window.setTimeout(() => {
      setWebLinkFailedNotice((cur) => (cur?.id === noticeId ? null : cur));
    }, 8500);
    return () => window.clearTimeout(timer);
  }, [webLinkFailedNotice]);

  useEffect(() => {
    if (!downloadReadyNotice) return;
    const noticeId = downloadReadyNotice.id;
    const timer = window.setTimeout(() => {
      setDownloadReadyNotice((cur) => (cur?.id === noticeId ? null : cur));
    }, 8500);
    return () => window.clearTimeout(timer);
  }, [downloadReadyNotice]);

  const notifyLinkDownloadComplete = useCallback(
    (
      result: ExportResult,
      opts?: {folderName?: string | null; subtitle?: string}
    ) => {
      const wasExpanded = jobOverlayExpanded;
      activeLinkJobRequestRef.current = null;
      jobPausedRef.current = false;
      setJobPaused(false);
      setWebLinkFailedNotice(null);
      setJob((cur) => (cur.status === 'running' ? {status: 'idle'} : cur));
      const wasUsingBottomBar =
        Boolean(toolModeRef.current) &&
        (jobDisplayOverride === 'bar'
          ? toolModeRef.current === 'web'
          : jobDisplayOverride !== 'capsule' && !prefs.expJobFloatingDefault);
      if (wasUsingBottomBar) {
        setAltBarDoneResult(result);
      }
      setDownloadReadyNotice({
        id: `dl-ready-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        result,
        folderName: opts?.folderName ?? null,
        subtitle: opts?.subtitle,
        wasExpanded,
      });
    },
    [jobDisplayOverride, jobOverlayExpanded, prefs.expJobFloatingDefault]
  );

  const openDownloadNoticeResult = useCallback(() => {
    if (!downloadReadyNotice) return;
    const result = downloadReadyNotice.result;
    setDownloadReadyNotice(null);
    setShowTerminal(false);
    setAudioStudioModal((p) => ({...p, open: false}));
    setImageProModal((p) => ({...p, open: false}));
    setPdfArchiveModal((p) => ({...p, open: false}));
    setDocViewerModal((p) => ({...p, open: false}));
    if (previewTarget) {
      if (sourcePreviewUrl && !previewTarget.previewUrl) {
        URL.revokeObjectURL(sourcePreviewUrl);
      }
      setPreviewTarget(null);
      setSourcePreviewUrl(null);
      setSourcePreviewText(null);
    }
    setShowMainWheelCustomize(false);
    setCustomizeModal((m) => ({...m, open: false}));
    setShowManageTools(false);
    setShowFileActions(false);
    setWheelKind(null);
    setJob({status: 'done', result});
  }, [downloadReadyNotice, previewTarget, sourcePreviewUrl]);

  const triggerUpdateDownload = useCallback(
    async (info: GithubUpdateInfo | null) => {
      if (updateDownloadBusyRef.current || updateDownload?.active) return;
      updateDownloadBusyRef.current = true;
      try {
        const reloaded = await applyPwaUpdateIfWaiting();
        if (reloaded) return;
        const hasCachedApk =
          apkReadyOnDevice ||
          Boolean(info && isUpdateApkDownloaded(info)) ||
          (info?.hasUpdate
            ? await syncDownloadedApkStatus(info).catch(() => false)
            : false);
        if (!hasCachedApk && prefs.downloadWifiOnly) {
          const navConn = (
            navigator as Navigator & {
              connection?: {type?: string; saveData?: boolean};
            }
          ).connection;
          if (navConn?.type === 'cellular' || navConn?.saveData === true) {
            showToast(
              lang === 'tr'
                ? "Sadece Wi-Fi'da İndir açık. Mobil veri üzerinden APK indirmek için Wi-Fi'a bağlanın veya bu ayarı kapatın."
                : 'Wi-Fi Only Download is enabled. Connect to Wi-Fi or turn off this setting to download the APK over mobile data.'
            );
            return;
          }
        }
        const res = await downloadMorphApkInApp(info, (state) => {
          setUpdateDownload(state);
        });
        if (info?.hasUpdate) {
          const verified = await syncDownloadedApkStatus(info).catch(() =>
            Boolean(res.alreadyCached || isUpdateApkDownloaded(info))
          );
          setApkReadyOnDevice(verified);
        }
        if (res.message) {
          showToast(res.message);
        }
        setTimeout(() => {
          setUpdateDownload((cur) => (cur?.phase === 'done' ? null : cur));
        }, 4000);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : lang === 'tr'
              ? 'Güncelleme indirilemedi.'
              : 'Update download failed.';
        setUpdateDownload({
          active: false,
          percent: 0,
          downloadedBytes: 0,
          totalBytes: 0,
          fileName: 'Morph.apk',
          phase: 'error',
          message: msg,
        });
        showToast(msg);
      } finally {
        updateDownloadBusyRef.current = false;
      }
    },
    [apkReadyOnDevice, lang, prefs.downloadWifiOnly, showToast, updateDownload?.active]
  );

  const handleCheckUpdate = useCallback(async () => {
    setCheckingUpdate(true);
    try {
      const info = await checkGithubUpdates();
      setUpdateInfo(info);
      if (info.error) {
        showToast(info.error);
      } else if (info.hasUpdate) {
        const alreadyOnDevice = await syncDownloadedApkStatus(info).catch(() =>
          isUpdateApkDownloaded(info)
        );
        setApkReadyOnDevice(alreadyOnDevice);
        const tagSuffix = info.releaseTag ? ` (${info.releaseTag})` : '';
        showToast(
          alreadyOnDevice
            ? `${t('InstallUpdate', lang)}${tagSuffix}`
            : `${t('UpdateAvailable', lang)}${tagSuffix}`
        );
      } else {
        setApkReadyOnDevice(false);
        showToast(t('UpToDate', lang));
      }
    } finally {
      setCheckingUpdate(false);
    }
  }, [lang, showToast]);

  const handleApplyUpdate = useCallback(async () => {
    await triggerUpdateDownload(updateInfo);
  }, [triggerUpdateDownload, updateInfo]);

  const addFiles = useCallback((fileList: FileList | File[]) => {
    const arr = Array.from(fileList);
    if (arr.length === 0) return;
    setFiles((prev) => {
      const existingKeys = new Set(prev.map((p) => `${p.name}:${p.size}`));
      const next = [...prev];
      for (const f of arr) {
        const key = `${f.name}:${f.size}`;
        if (!existingKeys.has(key)) {
          existingKeys.add(key);
          next.push(buildPickedFile(f));
        }
      }
      return next;
    });
  }, []);

  // Android ACTION_SEND / ACTION_SEND_MULTIPLE share intent consumer
  useEffect(() => {
    if (!isNativeApp()) return;
    let active = true;
    const handleSharePayload = async (payload: {
      text?: string;
      urls?: string[];
      files?: Array<{name: string; mimeType: string; size: number; uri: string}>;
    } | null) => {
      if (!active || !payload) return;
      const rawShareInputs = [
        ...(Array.isArray(payload.urls) ? payload.urls : []),
        ...(typeof payload.text === 'string' ? [payload.text] : []),
      ];
      const sharedUrls = extractSharedUrls(rawShareInputs);
      if (sharedUrls.length > 0 && (!payload.files || payload.files.length === 0)) {
        if (sharedUrls.length > 1) {
          const {addQueueItems} = await import('./engine/downloadQueueStore');
          addQueueItems(
            sharedUrls.map((u, idx) => ({
              id: `share-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
              url: u,
              title: u,
              format: 'video',
              quality: 'best',
              selected: true,
              status: 'pending',
            }))
          );
          showToast(
            lang === 'tr'
              ? `${sharedUrls.length} paylaşılan bağlantı indirme kuyruğuna eklendi.`
              : `${sharedUrls.length} shared links added to download queue.`
          );
        }
        setInitialLinkUrl(sharedUrls[0]);
        setToolMode('web');
        return;
      }
      if (payload.files && payload.files.length > 0) {
        const imported: File[] = [];
        for (const sf of payload.files) {
          try {
            const resp = await fetch(Capacitor.convertFileSrc(sf.uri));
            if (!resp.ok) continue;
            const blob = await resp.blob();
            if (blob.size > 0) {
              imported.push(
                new File([blob], sf.name, {type: sf.mimeType || blob.type || 'application/octet-stream'})
              );
            }
          } catch {
            // Skip unreadable shared URI
          }
        }
        if (active && imported.length > 0) {
          addFiles(imported);
          resetNavigationFlow();
          setTab('studio');
          showToast(
            lang === 'tr'
              ? `${imported.length} paylaşılan dosya Stüdyo'ya eklendi.`
              : `${imported.length} shared file(s) added to Studio.`
          );
        }
      }
    };

    MorphEnginesNative.consumePendingShare()
      .then((pending) => handleSharePayload(pending))
      .catch(() => {});

    const subPromise = MorphEnginesNative.addListener('incomingShare', (ev) => {
      void handleSharePayload(ev);
    });

    return () => {
      active = false;
      subPromise.then((h) => h.remove()).catch(() => {});
    };
  }, [addFiles, lang, resetNavigationFlow, showToast]);

  const removeFile = useCallback((id: string) => {
    setFiles((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  }, []);

  const moveFile = useCallback((index: number, delta: -1 | 1) => {
    setFiles((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  }, []);

  const clearFiles = useCallback(() => {
    setFiles((prev) => {
      prev.forEach((p) => {
        if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
      });
      return [];
    });
  }, []);

  const handleSortQueue = useCallback(
    (mode: 'az' | 'sizeAsc' | 'sizeDesc' | 'reverse') => {
      setFiles((prev) => {
        if (prev.length <= 1) return prev;
        const copy = [...prev];
        if (mode === 'reverse') {
          copy.reverse();
        } else if (mode === 'az') {
          copy.sort((a, b) => a.name.localeCompare(b.name, undefined, {numeric: true}));
        } else if (mode === 'sizeAsc') {
          copy.sort((a, b) => a.size - b.size);
        } else if (mode === 'sizeDesc') {
          copy.sort((a, b) => b.size - a.size);
        }
        return copy;
      });
      showToast(t('QueueSortedToast', lang));
    },
    [lang, showToast]
  );

  const handleAutoNumberQueue = useCallback(() => {
    setFiles((prev) => {
      if (prev.length === 0) return prev;
      const renamed = computeBatchRenamedNames(prev, {
        baseName: '',
        prefix: '',
        suffix: '',
        findText: '',
        replaceText: '',
        numbering: true,
        startNumber: 1,
        letterCase: 'keep',
      });
      return prev.map((pf, idx) => {
        const newName = renamed[idx].newName;
        const dot = newName.lastIndexOf('.');
        const newBase = dot > 0 ? newName.slice(0, dot) : newName;
        const updatedFile = new File([pf.file], newName, {type: pf.mime});
        return {
          ...pf,
          name: newName,
          baseName: newBase,
          file: updatedFile,
        };
      });
    });
    showToast(t('QueueRenamedToast', lang));
  }, [lang, showToast]);

  const handleTestServer = useCallback(async () => {
    const url = prefs.serverUrl.trim();
    if (!url) {
      setServerStatus(t('NoServerUrl', lang));
      return;
    }
    setServerStatus(t('Checking', lang));
    try {
      const h = await checkServerHealth(url, prefs.serverToken);
      if (!h.ok) {
        setServerStatus(t('NotConnected', lang));
        return;
      }
      const caps = [
        h.ffmpeg ? 'FFmpeg' : null,
        h.libreoffice ? (lang === 'tr' ? 'Ofis Motoru' : 'Office Engine') : null,
        h.ytdlp ? 'yt-dlp' : null,
      ].filter(Boolean);
      setServerStatus(
        `${t('Connected', lang)}${caps.length > 0 ? ` · ${caps.join(', ')}` : ''}`
      );
    } catch {
      setServerStatus(t('NotConnected', lang));
    }
  }, [prefs.serverUrl, prefs.serverToken, lang]);

  const openToolMode = useCallback(
    (
      nextMode: ToolMode,
      opts?: {tool?: ToolId | null; format?: string | null; serverTool?: ServerToolDef | null}
    ) => {
      setAltBarDoneResult(null);
      setDirectTool(opts?.tool ?? null);
      setDirectFormat(opts?.format ?? null);
      setDirectServerTool(opts?.serverTool ?? null);
      setToolMode(nextMode);
    },
    []
  );

  const handleRunLocal = useCallback(
    async (toolId: ToolId, title: string, options: ToolOptions) => {
      abortRef.current?.abort();
      activeLinkJobRequestRef.current = null;
      jobPausedRef.current = false;
      setJobPaused(false);
      setActiveVideoStudioJob(false);
      setAltBarDoneResult(null);
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setJob({status: 'running', title, progress: 0.05, step: '', canCancel: true});

      try {
        const result = await runLocalTool(
          toolId,
          title,
          files,
          options,
          (progress, step) => {
            if (!ctrl.signal.aborted) {
              setJob({status: 'running', title, progress, step, canCancel: true});
            }
          },
          ctrl.signal
        );
        const totalBytes = result.items.reduce(
          (s, it) => s + (it.blob?.size || it.size || 0),
          0
        );
        const warnEphemeralTooLarge = (ephemeralIds: string[]) => {
          if (ephemeralIds.length === 0) return;
          showToast(
            lang === 'tr'
              ? '100 MB üzeri çıktı yalnızca bu oturumda tutulur; kaybetmemek için cihaza indirin.'
              : 'Outputs over 100 MB are kept for this session only; download to device to keep them.'
          );
        };
        const showSaveError = (saveErr: unknown) => {
          showToast(
            saveErr instanceof Error
              ? saveErr.message
              : lang === 'tr'
                ? 'Çıktı kitaplığa kaydedilemedi.'
                : 'Could not save output to library.'
          );
        };
        const markDone = (persistedToLibrary: boolean) => {
          if (persistedToLibrary) {
            prependLibraryItems(result.items);
          }
          if (!prefs.expJobFloatingDefault && toolModeRef.current) {
            setJob({status: 'idle'});
            setAltBarDoneResult(result);
          } else {
            setJob({status: 'done', result});
          }
        };

        if (totalBytes > 10 * 1024 * 1024) {
          let persisted = false;
          try {
            const saveRes = await saveExportItems(result.items);
            warnEphemeralTooLarge(saveRes.ephemeralTooLargeIds);
            persisted = true;
          } catch (saveErr) {
            showSaveError(saveErr);
          }
          markDone(persisted);
        } else {
          markDone(true);
          // Persist small outputs to IndexedDB in background so quick tools (like Photo Crop) finish instantaneously
          void saveExportItems(result.items)
            .then((saveRes) => {
              warnEphemeralTooLarge(saveRes.ephemeralTooLargeIds);
            })
            .catch((saveErr) => {
              showSaveError(saveErr);
            });
        }
      } catch (err) {
        if (ctrl.signal.aborted) {
          setJob({status: 'idle'});
          return;
        }
        const message = errorText(err, t('ProcessFailed', lang));
        const diag = extractErrorDiagnostics(err);
        if (!(err && typeof err === 'object' && (err as {recordedInAdminLog?: boolean}).recordedInAdminLog)) {
          recordAdminError({
            level: 'error',
            source: 'job',
            code: diag.code,
            engine: diag.engine ?? 'browser',
            stage: diag.stage || toolId,
            rc: diag.rc,
            message,
            command: diag.command,
            logTail: diag.logTail,
            stack: diag.stack,
            context: title,
          });
        }
        setJob({status: 'failed', title, message, reportCode: diag.code});
      }
    },
    [files, lang, prefs.expJobFloatingDefault]
  );

  const pollAndFinishServerJob = useCallback(
    async (
      serverUrl: string,
      token: string | undefined,
      jobId: string,
      title: string,
      sourceBytes: number,
      ctrl: AbortController,
      autoCategorize = false,
      stayOnScreen = false
    ) => {
      activeServerJobIdRef.current = jobId;
      while (!ctrl.signal.aborted) {
        const st = await fetchServerJobStatus(serverUrl, token, jobId, ctrl.signal);
        setJob({
          status: 'running',
          title,
          progress: 0.15 + Math.min(1, Math.max(0, st.progress)) * 0.7,
          step: st.message || t('Working', lang),
          canCancel: true,
        });
        if (st.state === 'done') {
          const items: ExportItem[] = [];
          for (let i = 0; i < st.outputs.length; i++) {
            setJob({
              status: 'running',
              title,
              progress: 0.85 + ((i + 1) / Math.max(1, st.outputs.length)) * 0.14,
              step: t('Saving', lang),
              canCancel: true,
            });
            items.push(
              await downloadServerOutput(
                serverUrl,
                token,
                jobId,
                i,
                st.outputs[i].name,
                title,
                ctrl.signal
              )
            );
          }
          if (items.length === 0) throw new Error('No output produced.');
          await saveExportItems(items);
          prependLibraryItems(items);
          const autoCat = autoCategorize
            ? applyAutoCategorization(items, true)
            : {folderName: undefined};
          activeServerJobIdRef.current = null;
          const completedResult: ExportResult = {items, tool: title, sourceBytes};
          if (stayOnScreen) {
            notifyLinkDownloadComplete(completedResult, {folderName: autoCat.folderName});
          } else {
            setJob({status: 'done', result: completedResult});
          }
          return;
        }
        if (st.state === 'error' || st.state === 'cancelled') {
          throw new Error(st.error || t('ProcessFailed', lang));
        }
        await new Promise((r) => setTimeout(r, 1200));
      }
    },
    [lang, notifyLinkDownloadComplete]
  );

  const handleRunServer = useCallback(
    async (tool: ServerToolDef, options: Record<string, string>, sourceFile?: File) => {
      const title = lang === 'tr' ? tool.titleTr : tool.titleEn;
      const isVideoStudio = tool.id === 'video_studio';
      abortRef.current?.abort();
      activeLinkJobRequestRef.current = null;
      jobPausedRef.current = false;
      setJobPaused(false);
      setAltBarDoneResult(null);
      setActiveVideoStudioJob(isVideoStudio);
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setJob({
        status: 'running',
        title,
        progress: isVideoStudio ? 0.02 : 0.05,
        step: isVideoStudio
          ? lang === 'tr'
            ? 'Hazırlanıyor…'
            : 'Preparing…'
          : t('Working', lang),
        canCancel: true,
      });

      let transientPicked: PickedFile | null = null;
      const useVideoBgNotif = isVideoStudio && isNativeApp() && options.action !== 'snapshot';
      let unsubBgCancelPromise: Promise<() => void> | null = null;
      if (useVideoBgNotif) {
        void startNativeBgJobNotification({
          title: lang === 'tr' ? 'Morph Video Düzenleyici' : 'Morph Video Editor',
          label: lang === 'tr' ? 'Dışa aktarma hazırlanıyor…' : 'Preparing export…',
        });
        unsubBgCancelPromise = onNativeBgJobCancelled(() => {
          ctrl.abort();
        });
      }
      try {
        const effectiveOptions = isVideoStudio
          ? {
              ...options,
              expExportPipAudio: prefs.expExportPipAudio === false ? '0' : '1',
              expExportOverlapNormalVideo: prefs.expExportOverlapNormalVideo === false ? '0' : '1',
            }
          : options;

        transientPicked = sourceFile ? buildPickedFile(sourceFile) : null;
        let latestProcessSpeed = '';
        const result = await runEmbeddedMediaTool(
          tool,
          title,
          transientPicked ? [transientPicked] : files,
          effectiveOptions,
          (progress, step, progMeta) => {
            if (!ctrl.signal.aborted) {
              if (progMeta?.processSpeedText) {
                latestProcessSpeed = progMeta.processSpeedText;
              }
              setJob({
                status: 'running',
                title,
                progress,
                step,
                canCancel: true,
                meta: {
                  isDownload: false,
                  activeEngine: isNativeApp() && hasNativeFfmpeg() ? 'native' : 'wasm',
                  platform: isNativeApp() ? 'android' : 'pwa',
                  ...(latestProcessSpeed ? {processSpeedText: latestProcessSpeed} : {}),
                },
              });
              if (useVideoBgNotif) {
                const pct = Math.max(1, Math.min(99, Math.round(progress * 100)));
                void updateNativeBgJobNotification({
                  title: lang === 'tr' ? 'Morph Video Düzenleyici' : 'Morph Video Editor',
                  label: (step && step.trim()) || (lang === 'tr' ? 'Video dışa aktarılıyor…' : 'Exporting video…'),
                  progress: pct,
                });
              }
            }
          },
          ctrl.signal
        );
        try {
          await saveExportItems(result.items);
        } catch (saveErr) {
          showToast(
            saveErr instanceof Error
              ? saveErr.message
              : lang === 'tr'
                ? 'Çıktı kitaplığa kaydedilemedi.'
                : 'Could not save output to library.'
          );
        }
        prependLibraryItems(result.items);
        if (useVideoBgNotif && result.items.length > 0) {
          void completeNativeBgJobNotification({
            completeTitle: lang === 'tr' ? 'Video hazır' : 'Video ready',
            label: result.items[0]?.name || title,
            mimeType: result.items[0]?.mime || 'video/mp4',
          });
        }
        if (isVideoStudio && options.action === 'snapshot') {
          showToast(
            lang === 'tr' ? 'Kare yakalandı · Kitaplıkta' : 'Frame captured · In library'
          );
        }
        if (isVideoStudio) {
          setAltBarDoneResult(null);
          setJob({status: 'done', result});
        } else if (!prefs.expJobFloatingDefault && toolModeRef.current) {
          setJob({status: 'idle'});
          setAltBarDoneResult(result);
        } else {
          setJob({status: 'done', result});
        }
      } catch (err) {
        if (ctrl.signal.aborted) {
          setJob({status: 'idle'});
          return;
        }
        const message = errorText(err, t('ProcessFailed', lang));
        const diag = extractErrorDiagnostics(err);
        if (!(err && typeof err === 'object' && (err as {recordedInAdminLog?: boolean}).recordedInAdminLog)) {
          recordAdminError({
            level: 'error',
            source: isVideoStudio ? 'video_studio' : 'job',
            code: diag.code,
            engine: diag.engine ?? (isNativeApp() ? 'native' : 'browser'),
            stage: diag.stage || tool.id,
            rc: diag.rc,
            message,
            command: diag.command,
            logTail: diag.logTail,
            stack: diag.stack,
            context: title,
          });
        }
        setJob({
          status: 'failed',
          title,
          message,
          reportCode: diag.code,
        });
      } finally {
        if (unsubBgCancelPromise) {
          void unsubBgCancelPromise.then((unsub) => unsub());
        }
        if (useVideoBgNotif) {
          void stopNativeBgJobNotification();
        }
        if (abortRef.current === ctrl) {
          setActiveVideoStudioJob(false);
        }
        if (transientPicked?.previewUrl) {
          URL.revokeObjectURL(transientPicked.previewUrl);
        }
      }
    },
    [
      files,
      lang,
      prefs.expExportOverlapNormalVideo,
      prefs.expExportPipAudio,
      prefs.expJobFloatingDefault,
      showToast,
    ]
  );

  const handleRunLink = useCallback(
    async (url: string, options: Record<string, string>) => {
      const cleanUrl = url.trim();
      const safeHost = formatSafeHostLabel(cleanUrl);
      const customTitle = options.title ? sanitizeTelemetryStep(options.title).trim().slice(0, 64) : '';
      const title =
        customTitle ||
        (safeHost ? `${t('DownloadLink', lang)} (${safeHost})` : t('DownloadLink', lang));
      const isQueueItem = options.queueMode === '1';
      if (cleanUrl && prefs.proDlSaveHistory !== false) {
        const recentExists = loadDownloadHistory().some(
          (entry) => entry.url.trim() === cleanUrl && Date.now() - entry.createdAt < 5000
        );
        if (!recentExists) {
          const fmt = (options.format as 'video' | 'audio' | 'thumbnail' | 'file') || 'video';
          const platformInfo = detectPlatformFromUrl(options.referer || cleanUrl);
          saveDownloadHistoryEntry({
            url: cleanUrl,
            title: customTitle || cleanUrl.replace(/^https?:\/\/(www\.)?/, '').slice(0, 64),
            platform: platformInfo.platform,
            format: fmt,
            quality: options.quality || '',
            status: 'downloading',
          });
        }
      }
      const ctrl = new AbortController();
      const runId = isQueueItem ? 0 : ++jobIdCounterRef.current;
      const selectedEngineId = (options.engine as Prefs['downloadEngine']) || prefs.downloadEngine || 'builtin';
      const initMeta: JobTelemetryMeta = {
        isDownload: true,
        phase: 'resolving',
        indeterminate: true,
        platform: isNativeApp() ? 'android' : 'pwa',
        selectedEngine: selectedEngineId,
        activeEngine: selectedEngineId,
        sourceDomain: safeHost || undefined,
        filename: options.filename?.trim() || undefined,
      };

      const queueItemId = isQueueItem ? options.queueItemId?.trim() || '' : '';
      let unregisterQueueAbort: (() => void) | null = null;
      let queueStoreMod: typeof import('./engine/downloadQueueStore') | null = null;
      if (isQueueItem) {
        queueAbortsRef.current.add(ctrl);
        if (queueItemId) {
          try {
            queueStoreMod = await import('./engine/downloadQueueStore');
            unregisterQueueAbort = queueStoreMod.registerQueueItemAbort(queueItemId, ctrl);
          } catch {
            // Queue store progress binding optional
          }
        }
      } else {
        jobPausedRef.current = false;
        setJobPaused(false);
        setActiveVideoStudioJob(false);
        setAltBarDoneResult(null);
        activeLinkJobRequestRef.current = {url, options};
        abortRef.current?.abort();
        abortRef.current = ctrl;
        lastLinkMetaRef.current = initMeta;
        setLinkDownloadError(null);
        setWebLinkFailedNotice(null);
        setDownloadReadyNotice(null);
        setJob({
          status: 'running',
          title,
          progress: 0.05,
          step: t('ResolvingLink', lang),
          canCancel: true,
          meta: initMeta,
        });
      }

      try {
        if (serverReady && !isQueueItem) {
          const jobId = await submitServerUrl(prefs.serverUrl, prefs.serverToken, url, options, ctrl.signal);
          await pollAndFinishServerJob(
            prefs.serverUrl,
            prefs.serverToken,
            jobId,
            title,
            0,
            ctrl,
            prefs.proDlAutoCategorize !== false,
            true
          );
          return;
        }

        const mappedQuality: Prefs['preferredVideoQuality'] =
          options.quality === '2160p' || options.quality === '2160p60' || options.quality === '1440p' || options.quality === '1440p60' || options.quality === 'best'
            ? 'best'
            : options.quality === '1080p60' || options.quality === '1080p'
              ? '1080p'
              : options.quality === '720p' || options.quality === '720p60'
                ? '720p'
                : options.quality === '480p'
                  ? '480p'
                  : options.quality === '360p'
                    ? '360p'
                    : prefs.preferredVideoQuality;

        const parsedConnections = options.connections ? Number(options.connections) : NaN;
        const rateLimitedOverride = options.rateLimited === '1';
        const clampedRangeConns: Prefs['proDlRangeConnections'] | undefined =
          Number.isFinite(parsedConnections) && parsedConnections >= 1
            ? parsedConnections <= 2
              ? 2
              : parsedConnections <= 4
                ? 4
                : parsedConnections <= 6
                  ? 6
                  : 8
            : undefined;
        const effectivePrefs: Prefs = {
          ...prefs,
          ...(options.engine ? {downloadEngine: options.engine as Prefs['downloadEngine']} : {}),
          ...(mappedQuality ? {preferredVideoQuality: mappedQuality} : {}),
          ...(Number.isFinite(parsedConnections) && parsedConnections >= 1
            ? {
                concurrentFragments: Math.min(8, Math.max(1, Math.round(parsedConnections))),
                ...(clampedRangeConns ? {proDlRangeConnections: clampedRangeConns} : {}),
              }
            : {}),
        };

        let parsedExtraHeaders: Record<string, string> | undefined;
        if (options.extraHeaders) {
          try {
            const rawHeaders = JSON.parse(options.extraHeaders) as unknown;
            if (rawHeaders && typeof rawHeaders === 'object' && !Array.isArray(rawHeaders)) {
              const clean: Record<string, string> = {};
              for (const [k, v] of Object.entries(rawHeaders as Record<string, unknown>)) {
                if (typeof v === 'string' && k.trim() && v.trim()) {
                  clean[k.trim()] = v.trim();
                }
              }
              if (Object.keys(clean).length > 0) parsedExtraHeaders = clean;
            }
          } catch {
            // Ignore malformed extraHeaders JSON
          }
        }
        const rawSponsorBlock = options.sponsorBlock?.trim();
        const sponsorBlockOpt =
          rawSponsorBlock && rawSponsorBlock !== '0' && rawSponsorBlock !== 'false'
            ? rawSponsorBlock
            : undefined;
        const rawSubtitles = options.subtitles?.trim();
        const subtitlesOpt =
          rawSubtitles && rawSubtitles !== 'off' && rawSubtitles !== '0' && rawSubtitles !== 'false'
            ? rawSubtitles
            : undefined;

        let fallbackNotice = '';
        const item = await downloadBuiltInLink(
          url,
          options.format || 'video',
          title,
          (progress, step, meta) => {
            if (ctrl.signal.aborted) return;
            const cleanStep = sanitizeTelemetryStep(step);
            if (isQueueItem) {
              if (queueItemId && queueStoreMod) {
                queueStoreMod.reportQueueItemEngineProgress(queueItemId, progress, cleanStep, meta);
              }
              return;
            }
            if (jobIdCounterRef.current === runId) {
              if (cleanStep.includes('yedek') || cleanStep.toLowerCase().includes('backup engine')) {
                fallbackNotice = cleanStep;
              }
              setJob((cur) => {
                const prevMeta = cur.status === 'running' ? (cur.meta ?? initMeta) : initMeta;
                const engineSwitched = Boolean(
                  meta?.activeEngine &&
                    prevMeta.activeEngine &&
                    meta.activeEngine !== prevMeta.activeEngine
                );
                const baseMeta: JobTelemetryMeta = engineSwitched
                  ? {
                      ...prevMeta,
                      ...(lastLinkMetaRef.current ?? {}),
                      bytesLoaded: undefined,
                      bytesTotal: undefined,
                      segmentsDone: undefined,
                      segmentsTotal: undefined,
                      speedBps: undefined,
                      httpStatus: undefined,
                      retryAfterSec: undefined,
                      rateLimitUntilMs: undefined,
                    }
                  : {
                      ...prevMeta,
                      ...(lastLinkMetaRef.current ?? {}),
                    };
                const nextMeta: JobTelemetryMeta = {
                  ...baseMeta,
                  ...(meta ?? {}),
                  indeterminate:
                    meta?.indeterminate !== undefined
                      ? meta.indeterminate
                      : progress >= 0
                        ? false
                        : prevMeta.indeterminate,
                };
                lastLinkMetaRef.current = nextMeta;
                const prevProgress = cur.status === 'running' ? cur.progress : 0.05;
                const clampedIncoming =
                  progress >= 0 && Number.isFinite(progress) ? Math.min(0.99, progress) : -1;
                const nextProgress =
                  clampedIncoming >= 0
                    ? engineSwitched
                      ? Math.max(0.06, clampedIncoming)
                      : Math.max(prevProgress, clampedIncoming)
                    : prevProgress;
                return {
                  status: 'running',
                  title: cur.status === 'running' ? cur.title : title,
                  progress: nextProgress,
                  step: cleanStep || (cur.status === 'running' ? cur.step : t('ResolvingLink', lang)),
                  canCancel: true,
                  meta: nextMeta,
                };
              });
            }
          },
          ctrl.signal,
          effectivePrefs,
          {
            referer: options.referer,
            origin: options.origin,
            cookie: options.cookie || options.cookies,
            userAgent: options.userAgent,
            extraHeaders: parsedExtraHeaders,
            audioUrl: options.audioUrl,
            pairedAudioUrl: options.pairedAudioUrl,
            hlsMux: options.hlsMux !== '0',
            forceHls: options.forceHls === '1',
            skipHtmlSniff: options.skipHtmlSniff === '1',
            rateLimited: rateLimitedOverride,
            requestedQuality: options.quality || undefined,
            trimStart: options.trimStart,
            trimEnd: options.trimEnd,
            sponsorBlock: sponsorBlockOpt,
            subtitles: subtitlesOpt,
            preferredFilename: options.filename?.trim() || customTitle || undefined,
            embedChapters: options.embedChapters === '1',
            embedMetadata: options.embedMetadata === '1',
          }
        );
        await saveExportItems([item]);
        prependLibraryItems([item]);
        if (cleanUrl && prefs.proDlSaveHistory !== false) {
          updateDownloadHistoryStatus(cleanUrl, 'completed', {title: item.name});
        }
        const autoCat = applyAutoCategorization([item], prefs.proDlAutoCategorize !== false);

        if (isQueueItem) {
          const queueMsg = item.qualityNotice
            ? `✓ ${item.name} · ${item.qualityNotice}`
            : autoCat.folderName
              ? `✓ ${item.name} → ${autoCat.folderName}`
              : `✓ ${item.name}`;
          showToast(queueMsg);
          return;
        }

        // Item 7: Post-download direct chain to Video Editor or Audio Studio
        if (options.postAction === 'audio_studio' && item.blob && item.blob.size > 0) {
          const downloadedFile = new File([item.blob], item.name, {type: item.mime || 'audio/mpeg'});
          setJob({status: 'idle'});
          setAudioStudioModal({open: true, tab: 'waveform', file: downloadedFile});
          showToast(lang === 'tr' ? 'İndirildi → Ses Stüdyosu’nda açıldı' : 'Downloaded → Opened in Audio Studio');
          return;
        }
        if (options.postAction === 'video_editor' && item.blob && item.blob.size > 0) {
          const downloadedFile = new File([item.blob], item.name, {type: item.mime || 'video/mp4'});
          clearFiles();
          addFiles([downloadedFile]);
          setJob({status: 'idle'});
          const videoStudioDef = SERVER_TOOLS.find((s) => s.id === 'video_studio') ?? null;
          if (videoStudioDef) openToolMode('tools', {serverTool: videoStudioDef});
          showToast(lang === 'tr' ? 'İndirildi → Video Düzenleyici’de açıldı' : 'Downloaded → Opened in Video Editor');
          return;
        }

        const combinedSubtitle = [item.qualityNotice, fallbackNotice].filter(Boolean).join(' · ') || undefined;
        notifyLinkDownloadComplete(
          {items: [item], tool: title, sourceBytes: item.size, note: item.qualityNotice},
          {
            folderName: autoCat.folderName,
            subtitle: combinedSubtitle,
          }
        );
      } catch (err) {
        if (isQueueItem) {
          if (ctrl.signal.aborted) {
            if (cleanUrl && prefs.proDlSaveHistory !== false) {
              updateDownloadHistoryStatus(cleanUrl, 'cancelled');
            }
            throw new Error('Cancelled');
          }
          if (cleanUrl && prefs.proDlSaveHistory !== false) {
            const qErr = err instanceof Error ? sanitizeEngineErrorMessage(err.message, lang) : '';
            updateDownloadHistoryStatus(cleanUrl, 'failed', {errorMsg: qErr});
          }
          throw err;
        }
        activeServerJobIdRef.current = null;
        if (ctrl.signal.aborted) {
          if (jobPausedRef.current) {
            setJob((cur) =>
              cur.status === 'running'
                ? {
                    ...cur,
                    step:
                      lang === 'tr'
                        ? 'Durduruldu — devam için oynat simgesine dokun'
                        : 'Paused — tap resume to continue',
                    meta: {
                      ...(cur.meta ?? initMeta),
                      phase: 'paused',
                    },
                  }
                : cur
            );
            return;
          }
          if (cleanUrl && prefs.proDlSaveHistory !== false) {
            updateDownloadHistoryStatus(cleanUrl, 'cancelled');
          }
          setJob({status: 'cancelled', title, isDownload: true});
          return;
        }
        const rawMessage = errorText(err, t('ProcessFailed', lang));
        const message = sanitizeEngineErrorMessage(rawMessage, lang);
        if (cleanUrl && prefs.proDlSaveHistory !== false) {
          updateDownloadHistoryStatus(cleanUrl, 'failed', {errorMsg: message});
        }
        const triedEngines =
          err instanceof LinkDownloadError
            ? err.meta.triedEngines
            : [((options.engine as Prefs['downloadEngine']) || prefs.downloadEngine || 'builtin')];
        const reportCode = err instanceof LinkDownloadError ? err.meta.reportId : undefined;
        const linkDiag = extractErrorDiagnostics(err);
        recordAdminError({
          level: 'error',
          source: 'downloader',
          code: reportCode || (linkDiag.code === 'ERR_PROCESS' ? 'LINK_DOWNLOAD_FAILED' : linkDiag.code),
          engine: serverReady ? 'server' : isNativeApp() ? 'native' : 'browser',
          stage: options.format || 'video',
          rc: linkDiag.rc,
          message: rawMessage,
          stack: linkDiag.stack,
          context: safeHost ? `${safeHost} (${triedEngines.join(',')})` : triedEngines.join(','),
        });
        const isInstagram = err instanceof LinkDownloadError ? err.meta.isInstagram : /instagram\.com|instagr\.am/i.test(url);
        const isSocial = err instanceof LinkDownloadError ? err.meta.isSocial : true;
        setLinkDownloadError({
          url,
          format: (options.format as 'video' | 'audio' | 'thumbnail' | 'file') || 'video',
          quality: options.quality || '720p',
          message,
          triedEngines,
          triedLabels: triedEngines.map((id) => getDownloadEngineLabel(id, lang)),
          isInstagram,
          isSocial,
          referer: options.referer,
          origin: options.origin,
          cookie: options.cookie || options.cookies,
          userAgent: options.userAgent,
          audioUrl: options.audioUrl,
          pairedAudioUrl: options.pairedAudioUrl,
          isHls: options.forceHls === '1' || options.hlsMux === '1',
          fromSniffer: options.skipHtmlSniff === '1',
        });
        const isRateLimitMsg = /429|Too Many Requests|hız sınırı/i.test(message);
        const nextStep = isRateLimitMsg
          ? lang === 'tr'
            ? 'Bir süre bekleyip 1× Yavaş Modda tekrar dene.'
            : 'Wait briefly and retry in 1× Slow Mode.'
          : options.skipHtmlSniff === '1'
            ? lang === 'tr'
              ? 'Akış bağlantısının süresi dolmuş olabilir; Akış Avcısı ile yeniden yakala.'
              : 'Stream link may have expired; re-capture via Stream Sniffer.'
            : lang === 'tr'
              ? 'Alternatif motor seç veya Tarayıcıda Yakala adımını dene.'
              : 'Try another engine or use Open in Browser & Capture.';
        const failToastMsg = isRateLimitMsg
          ? lang === 'tr'
            ? 'Sunucu hız sınırı (HTTP 429) — ayrıntılar ekranda'
            : 'Server rate limit (HTTP 429) — see details'
          : message.length > 90
            ? `${message.slice(0, 87)}…`
            : message;
        if (toolModeRef.current === 'web') {
          setJob({status: 'idle'});
          setWebLinkFailedNotice(null);
          window.setTimeout(() => {
            const el = document.getElementById('morph-link-error-card');
            if (el) el.scrollIntoView({behavior: 'smooth', block: 'nearest'});
          }, 80);
        } else {
          setJob({
            status: 'failed',
            title,
            message,
            isLinkFailure: true,
            reportCode,
            nextStep,
            meta: {
              ...(lastLinkMetaRef.current ?? initMeta),
              reportCode,
            },
          });
          showToast(failToastMsg);
        }
      } finally {
        if (isQueueItem) {
          queueAbortsRef.current.delete(ctrl);
          unregisterQueueAbort?.();
        }
      }
    },
    [addFiles, clearFiles, lang, notifyLinkDownloadComplete, openToolMode, prefs, pollAndFinishServerJob, serverReady, showToast]
  );

  // Unified export saver for Audio Pro Studio, Image Pro Studio, PDF/Archive Pro, Pipelines & CLI
  const handleProExportBlobs = useCallback(
    async (outputs: Array<{blob: Blob; name: string}>, toolLabel: string) => {
      if (outputs.length === 0) return;
      const now = Date.now();
      const exportItems: ExportItem[] = outputs.map((o, i) => {
        const mime = o.blob.type || 'application/octet-stream';
        const isPreviewable = mime.startsWith('image/');
        return {
          id: `pro_${now}_${i}_${Math.random().toString(36).slice(2, 6)}`,
          name: o.name,
          mime,
          size: o.blob.size,
          blob: o.blob,
          previewUrl: isPreviewable ? URL.createObjectURL(o.blob) : undefined,
          createdAt: now,
          tool: toolLabel,
        };
      });
      await saveExportItems(exportItems);
      prependLibraryItems(exportItems);
      const sourceBytes = files.reduce((s, f) => s + f.size, 0) || exportItems.reduce((s, x) => s + x.size, 0);
      setAudioStudioModal((p) => (p.open ? {...p, open: false} : p));
      setImageProModal((p) => (p.open ? {...p, open: false} : p));
      setPdfArchiveModal((p) => (p.open ? {...p, open: false} : p));
      setJob({status: 'done', result: {items: exportItems, tool: toolLabel, sourceBytes}});
      showToast(lang === 'tr' ? `${exportItems.length} çıktı kaydedildi` : `Saved ${exportItems.length} output(s)`);
    },
    [files, lang, showToast]
  );

  // Item 23: Chain finished ExportItems directly back into Studio or a Pro Studio
  const handleChainExportItems = useCallback(
    (items: ExportItem[], target: 'studio' | 'audio_studio' | 'image_pro' | 'pdf_pro' | 'video_editor' = 'studio') => {
      const chainable = items.filter(
        (i) => (i.blob && i.blob.size > 0) || (Boolean(i.nativeUri) && isNativeApp())
      );
      if (chainable.length === 0) return false;

      const applyConverted = (converted: File[]) => {
        if (converted.length === 0) {
          showToast(lang === 'tr' ? 'Dosya okunamadı.' : 'Could not read file.');
          return;
        }
        clearFiles();
        addFiles(converted);
        setJob({status: 'idle'});
        resetNavigationFlow();

        if (target === 'audio_studio') {
          const firstAudio = converted[0];
          setAudioStudioModal({open: true, tab: 'waveform', file: firstAudio});
        } else if (target === 'image_pro') {
          const firstImg = converted[0];
          setImageProModal({open: true, tab: 'compare', file: firstImg});
        } else if (target === 'pdf_pro') {
          const isZip = /\.zip$/i.test(converted[0].name);
          setPdfArchiveModal({open: true, tab: isZip ? 'archive' : 'pdf_organize'});
        } else if (target === 'video_editor') {
          const videoStudioDef = SERVER_TOOLS.find((s) => s.id === 'video_studio') ?? null;
          if (videoStudioDef) openToolMode('tools', {serverTool: videoStudioDef});
        } else {
          setTab('studio');
        }
        showToast(
          lang === 'tr'
            ? `${converted.length} çıktı yeni işlem için aktarıldı`
            : `Chained ${converted.length} output(s) to next tool`
        );
      };

      const needsNativeRead = chainable.some((i) => !i.blob || i.blob.size === 0);
      if (!needsNativeRead) {
        const converted = chainable.map((i) => new File([i.blob], i.name, {type: i.mime || i.blob.type}));
        applyConverted(converted);
        return true;
      }

      void (async () => {
        const converted: File[] = [];
        for (const i of chainable) {
          if (i.blob && i.blob.size > 0) {
            converted.push(new File([i.blob], i.name, {type: i.mime || i.blob.type}));
          } else if (i.nativeUri && isNativeApp()) {
            try {
              const resp = await fetch(Capacitor.convertFileSrc(i.nativeUri));
              if (!resp.ok) continue;
              const blob = await resp.blob();
              if (blob.size > 0) {
                converted.push(new File([blob], i.name, {type: i.mime || blob.type || 'application/octet-stream'}));
              }
            } catch {
              // Skip unreadable native item
            }
          }
        }
        applyConverted(converted);
      })();
      return true;
    },
    [addFiles, clearFiles, lang, openToolMode, resetNavigationFlow, showToast]
  );

  const handleOpenProSuite = useCallback(
    (suite: 'audio_studio' | 'image_pro' | 'pdf_organize' | 'pdf_sign' | 'archive' | 'pipeline' | 'qr_studio') => {
      if (suite === 'audio_studio') {
        const f = files.find((x) => x.kind === 'audio' || x.kind === 'video')?.file ?? null;
        setAudioStudioModal({open: true, tab: 'waveform', file: f});
        recordRecentTool({id: 'pro:audio_studio', labelTr: 'Ses Stüdyosu', labelEn: 'Audio Studio'});
      } else if (suite === 'image_pro') {
        const f = files.find((x) => x.kind === 'image')?.file ?? null;
        setImageProModal({open: true, tab: 'compare', file: f});
        recordRecentTool({id: 'pro:image_pro', labelTr: 'Görsel Stüdyosu', labelEn: 'Image Studio'});
      } else if (suite === 'qr_studio') {
        setQrStudioOpen(true);
        recordRecentTool({id: 'pro:qr_studio', labelTr: 'QR Stüdyosu', labelEn: 'QR Studio'});
      } else {
        setPdfArchiveModal({open: true, tab: suite});
        recordRecentTool({
          id: `pro:${suite}`,
          labelTr: suite === 'pipeline' ? 'Tarif Zinciri' : suite === 'archive' ? 'Arşiv Gezgini' : 'PDF Stüdyosu',
          labelEn: suite === 'pipeline' ? 'Pipelines' : suite === 'archive' ? 'ZIP Explorer' : 'PDF Studio',
        });
      }
    },
    [files, recordRecentTool]
  );

  const handleQuickLaunchTool = useCallback(
    (entryId: string) => {
      if (entryId === 'nav:download') {
        clearTerminalJobState();
        openToolMode('web');
      } else if (entryId === 'server:video_studio') {
        const def = SERVER_TOOLS.find((s) => s.id === 'video_studio');
        if (def) {
          clearTerminalJobState();
          openToolMode('tools', {serverTool: def});
        }
      } else if (entryId === 'pro:audio_studio') {
        handleOpenProSuite('audio_studio');
      } else if (entryId === 'pro:image_pro') {
        handleOpenProSuite('image_pro');
      } else if (entryId === 'pro:pipeline') {
        handleOpenProSuite('pipeline');
      } else if (entryId === 'pro:archive') {
        handleOpenProSuite('archive');
      } else if (entryId === 'pro:qr_studio') {
        handleOpenProSuite('qr_studio');
      } else if (entryId === 'pro:pdf_organize' || entryId === 'pro:pdf_sign') {
        handleOpenProSuite(entryId.replace('pro:', '') as 'pdf_organize' | 'pdf_sign');
      } else if (entryId.startsWith('local:')) {
        const id = entryId.replace('local:', '') as ToolId;
        openToolMode('tools', {tool: id});
      } else if (entryId.startsWith('server:')) {
        const id = entryId.replace('server:', '');
        const def = SERVER_TOOLS.find((s) => s.id === id);
        if (def) openToolMode('tools', {serverTool: def});
      }
    },
    [clearTerminalJobState, handleOpenProSuite, openToolMode]
  );

  const handleCancelQueueDownloads = useCallback(() => {
    queueAbortsRef.current.forEach((c) => c.abort());
    queueAbortsRef.current.clear();
  }, []);

  const handleCancelJob = useCallback(() => {
    jobPausedRef.current = false;
    setJobPaused(false);
    setActiveVideoStudioJob(false);
    activeLinkJobRequestRef.current = null;
    abortRef.current?.abort();
    handleCancelQueueDownloads();
    const serverJobId = activeServerJobIdRef.current;
    if (serverJobId && prefs.serverUrl) {
      cancelServerJob(prefs.serverUrl, prefs.serverToken, serverJobId);
      activeServerJobIdRef.current = null;
    }
    setJob((cur) =>
      cur.status === 'running'
        ? {status: 'cancelled', title: cur.title, isDownload: Boolean(cur.meta?.isDownload)}
        : {status: 'idle'}
    );
  }, [handleCancelQueueDownloads, prefs.serverToken, prefs.serverUrl]);

  const handleTogglePauseJob = useCallback(() => {
    const req = activeLinkJobRequestRef.current;
    if (!req) return;
    if (!jobPausedRef.current) {
      jobPausedRef.current = true;
      setJobPaused(true);
      abortRef.current?.abort();
    } else {
      jobPausedRef.current = false;
      setJobPaused(false);
      void handleRunLink(req.url, req.options);
    }
  }, [handleRunLink]);

  const handleSaveOrDownload = useCallback(
    async (item: ExportItem) => {
      try {
        const mode = await saveOrDownloadExportItem(item);
        showToast(
          mode === 'saved'
            ? `${item.name} · ${t('SavedToDocuments', lang)}`
            : `${item.name} — ${t('Download', lang)}`
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : t('ProcessFailed', lang));
      }
    },
    [lang, showToast]
  );

  const handleShareItem = useCallback(
    async (item: ExportItem) => {
      try {
        const result = await shareExportItem(item);
        if (result === 'downloaded') {
          showToast(`${item.name} — ${t('Download', lang)}`);
        }
      } catch {
        // User cancelled
      }
    },
    [lang, showToast]
  );

  const handleDownloadAll = useCallback(
    async (items: ExportItem[]) => {
      try {
        for (let i = 0; i < items.length; i++) {
          await saveOrDownloadExportItem(items[i], items.length === 1);
        }
        if (isNativeApp()) {
          showToast(`${items.length} ${t('FilesCount', lang)} · ${t('SavedToDocuments', lang)}`);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : t('ProcessFailed', lang));
      }
    },
    [lang, showToast]
  );

  const handleDeleteExport = useCallback(async (id: string) => {
    const isStarred = Boolean(library.find((i) => i.id === id)?.starred);
    if (isStarred) {
      showToast(
        lang === 'tr'
          ? 'Yıldızlı öğe korunur. Çöpe taşımak için önce yıldızı kaldırın.'
          : 'Starred item is protected. Unstar it before deleting.'
      );
      return;
    }
    const trashed = await softDeleteExportItem(id);
    if (!trashed) {
      // Do not permanently delete if softDelete refused (e.g. starred in storage)
      showToast(
        lang === 'tr'
          ? 'Öğe çöpe taşınamadı (yıldızlı veya korumalı olabilir).'
          : 'Could not move item to Trash (it may be starred or protected).'
      );
      return;
    }
    setLibrary((prev) => {
      const found = prev.find((i) => i.id === id);
      if (found?.previewUrl) URL.revokeObjectURL(found.previewUrl);
      return prev.filter((i) => i.id !== id);
    });
  }, [lang, library, showToast]);

  const handleClearLibrary = useCallback(async () => {
    await clearAllExports();
    setLibrary((prev) => {
      prev.forEach((i) => {
        if (i.previewUrl) URL.revokeObjectURL(i.previewUrl);
      });
      return [];
    });
  }, []);

  const handleDeleteExportBatch = useCallback(async (ids: string[]) => {
    if (ids.length === 0) return;
    const trashedIds = new Set<string>();
    let skippedStarred = 0;
    await Promise.all(
      ids.map(async (id) => {
        const trashed = await softDeleteExportItem(id);
        if (trashed) {
          trashedIds.add(id);
        } else {
          skippedStarred += 1;
        }
      })
    );
    if (skippedStarred > 0) {
      showToast(
        lang === 'tr'
          ? `${skippedStarred} yıldızlı/korumalı öğe silinmeden bırakıldı.`
          : `${skippedStarred} starred/protected item(s) were kept safe.`
      );
    }
    if (trashedIds.size === 0) return;
    setLibrary((prev) => {
      prev.forEach((i) => {
        if (trashedIds.has(i.id) && i.previewUrl) URL.revokeObjectURL(i.previewUrl);
      });
      return prev.filter((i) => !trashedIds.has(i.id));
    });
  }, [lang, showToast]);

  const handleRenameLibraryItem = useCallback(
    async (id: string, newName: string) => {
      const clean = newName.trim().replace(/[\\/:*?"<>|]+/g, '_');
      if (!clean) return;
      const ok = await renameExportItem(id, clean);
      if (ok) {
        setLibrary((prev) => prev.map((item) => (item.id === id ? {...item, name: clean} : item)));
        showToast(lang === 'tr' ? `Ad güncellendi: ${clean}` : `Renamed to: ${clean}`);
      } else {
        showToast(t('ProcessFailed', lang));
      }
    },
    [lang, showToast]
  );

  const handleSendLibraryItemsToStudio = useCallback(
    async (items: ExportItem[]) => {
      if (!items.length) return;
      const loadedFiles: File[] = [];
      for (const item of items) {
        let blob: Blob | null = item.blob && item.blob.size > 0 ? item.blob : null;
        if (!blob && item.nativeUri && isNativeApp()) {
          try {
            const resp = await fetch(Capacitor.convertFileSrc(item.nativeUri));
            if (resp.ok) blob = await resp.blob();
          } catch {
            blob = null;
          }
        }
        if (blob && blob.size > 0) {
          loadedFiles.push(
            blob instanceof File
              ? new File([blob], item.name, {type: item.mime || blob.type || 'application/octet-stream'})
              : new File([blob], item.name, {type: item.mime || blob.type || 'application/octet-stream'})
          );
        }
      }
      if (loadedFiles.length === 0) {
        showToast(lang === 'tr' ? 'Seçili dosyalar okunamadı' : 'Could not load selected files');
        return;
      }
      addFiles(loadedFiles);
      setTab('studio');
      window.scrollTo({top: 0});
      showToast(
        lang === 'tr'
          ? `${loadedFiles.length} dosya Stüdyoya aktarıldı`
          : `${loadedFiles.length} file(s) sent to Studio`
      );
    },
    [addFiles, lang, showToast]
  );

  const handleSaveSources = useCallback(async () => {
    if (files.length === 0) return;
    try {
      for (const f of files) {
        await saveOrDownloadBlob(f.file, f.name, files.length === 1);
      }
      showToast(
        isNativeApp()
          ? `${files.length} ${t('FilesCount', lang)} · ${t('SavedToDocuments', lang)}`
          : `${files.length} ${t('FilesCount', lang)} — ${t('Download', lang)}`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('ProcessFailed', lang));
    }
  }, [files, lang, showToast]);

  const handleShareSources = useCallback(async () => {
    if (files.length === 0) return;
    if (files.length === 1) {
      await shareNativeOrWebBlob(files[0].file, files[0].name, files[0].mime);
      return;
    }
    const rawFiles = files.map((f) => f.file);
    if (!isNativeApp() && navigator.canShare && navigator.canShare({files: rawFiles})) {
      try {
        await navigator.share({files: rawFiles, title: `${files.length} files`});
        return;
      } catch {
        // Fallback to download
      }
    }
    await handleSaveSources();
  }, [files, handleSaveSources]);

  const closeSourcePreview = useCallback(() => {
    if (previewTarget && sourcePreviewUrl && !previewTarget.previewUrl) {
      URL.revokeObjectURL(sourcePreviewUrl);
    }
    setPreviewTarget(null);
    setSourcePreviewUrl(null);
    setSourcePreviewText(null);
  }, [previewTarget, sourcePreviewUrl]);

  const handleOpenSourcePreview = useCallback(
    async (explicitFile?: PickedFile) => {
      const target = explicitFile ?? files[0];
      if (!target) return;

      const ext = fileExtLower(target.name);

      if (target.kind === 'archive' || ext === 'zip') {
        setPdfArchiveModal({
          open: true,
          tab: 'archive',
          initialZipFile: target.file,
        });
        return;
      }

      if (target.kind === 'document' || isRichDocumentExt(ext)) {
        setDocViewerModal({
          open: true,
          file: target.file,
          name: target.name,
          size: target.size,
          mime: target.mime,
        });
        return;
      }

      if (
        target.kind === 'image' ||
        target.kind === 'pdf' ||
        target.kind === 'video' ||
        target.kind === 'audio'
      ) {
        const url = target.previewUrl ?? URL.createObjectURL(target.file);
        setPreviewTarget(target);
        setSourcePreviewText(null);
        setSourceVideoError(false);
        setSourcePreviewUrl(url);
        return;
      }

      setShowFileActions(true);
    },
    [files]
  );

  const wheelConfig = prefs.wheelConfig ?? DEFAULT_WHEEL_CONFIG;

  const {wheelTitle, wheelSubtitle, wheelActions} = useMemo<{
    wheelTitle: string | undefined;
    wheelSubtitle?: string;
    wheelActions: WheelActionItem[];
  }>(() => {
    const activeWheelStyle = getWheelStyleForKind(prefs, wheelKind);
    const maxWheelSlices = getMaxWheelSlicesForStyle(activeWheelStyle);
    const isEightGen = activeWheelStyle === 'eightgen';
    const smartCap = isEightGen ? 8 : 6;

    if (wheelKind === 'convert') {
      const mode = getWheelModeForKind(wheelConfig, 'convert');
      const compatible = convertTargetsForSelection(files);
      const compatibleSet = new Set(compatible);
      const smartTargets = smartConvertTargetsForSelection(files);

      const toFormatSlice = (fmt: string, isCompatible: boolean): WheelActionItem => ({
        id: `fmt:${fmt}`,
        label: fmt.toUpperCase(),
        icon: fmt === 'pdf' ? FileText : ArrowLeftRight,
        disabled: !isCompatible,
      });

      if (mode === 'all') {
        const inapplicable = ALL_CONVERT_FORMATS_CATALOG.filter((fmt) => !compatibleSet.has(fmt));
        const rawSlices: WheelActionItem[] =
          compatible.length === 0
            ? [
                {id: 'local:ZIP_CREATE', label: t('WheelZip', lang), icon: FileArchive},
                {id: 'open:tools', label: t('AllToolsShort', lang), icon: SlidersHorizontal},
                ...inapplicable.map((fmt) => toFormatSlice(fmt, false)),
              ]
            : [
                ...smartTargets.map((fmt) => toFormatSlice(fmt, true)),
                ...inapplicable.map((fmt) => toFormatSlice(fmt, false)),
              ];
        const slices =
          rawSlices.length > maxWheelSlices
            ? [
                ...rawSlices.slice(0, maxWheelSlices - 1),
                {id: 'open:convert', label: t('AllFormatsShort', lang), icon: ArrowLeftRight},
              ]
            : rawSlices;
        return {
          wheelTitle: t('Convert', lang),
          wheelActions: slices,
        };
      }

      if (mode === 'pinned' && wheelConfig.pinnedConvert.length > 0) {
        const cappedPinned = wheelConfig.pinnedConvert.slice(0, maxWheelSlices);
        const pinnedSlices = cappedPinned.map((fmt) =>
          toFormatSlice(fmt, compatible.length === 0 || compatibleSet.has(fmt))
        );
        const hasMoreCompatible = compatible.some((fmt) => !cappedPinned.includes(fmt));
        const finalSlices = hasMoreCompatible
          ? [
              ...pinnedSlices.slice(0, maxWheelSlices - 1),
              {id: 'open:convert', label: t('AllFormatsShort', lang), icon: ArrowLeftRight},
            ]
          : pinnedSlices;
        if (finalSlices.length < MIN_WHEEL_SLICES) {
          for (const fmt of ALL_CONVERT_FORMATS_CATALOG) {
            if (finalSlices.length >= MIN_WHEEL_SLICES) break;
            if (!finalSlices.some((s) => s.id === `fmt:${fmt}`)) {
              finalSlices.push(toFormatSlice(fmt, compatibleSet.has(fmt)));
            }
          }
        }
        return {
          wheelTitle: t('Convert', lang),
          wheelActions: finalSlices,
        };
      }

      // Smart mode: rank formats by exact file extension and count
      if (compatible.length === 0) {
        const emptyFmts = isEightGen
          ? ['pdf', 'jpg', 'mp4', 'mp3', 'png', 'webp']
          : ['pdf', 'jpg', 'mp4', 'mp3'];
        return {
          wheelTitle: lang === 'tr' ? 'Dönüştür (karışık)' : 'Convert (mixed)',
          wheelSubtitle:
            lang === 'tr'
              ? 'Karışık türler tek seferde dönüştürülemez — ZIP Yap kullanın'
              : 'Mixed file types cannot convert together — use Make ZIP',
          wheelActions: [
            {id: 'local:ZIP_CREATE', label: t('WheelZip', lang), icon: FileArchive},
            {id: 'open:tools', label: t('AllToolsShort', lang), icon: SlidersHorizontal},
            ...emptyFmts.map((fmt) => toFormatSlice(fmt, false)),
          ],
        };
      }
      if (smartTargets.length > smartCap) {
        return {
          wheelTitle: t('Convert', lang),
          wheelActions: [
            ...smartTargets.slice(0, smartCap - 1).map((fmt) => toFormatSlice(fmt, true)),
            {id: 'open:convert', label: t('AllFormatsShort', lang), icon: ArrowLeftRight},
          ],
        };
      }
      const smartConvertSlices = smartTargets.map((fmt) => toFormatSlice(fmt, true));
      if (smartConvertSlices.length < MIN_WHEEL_SLICES) {
        for (const fmt of ALL_CONVERT_FORMATS_CATALOG) {
          if (smartConvertSlices.length >= MIN_WHEEL_SLICES) break;
          if (!smartConvertSlices.some((s) => s.id === `fmt:${fmt}`)) {
            smartConvertSlices.push(toFormatSlice(fmt, compatibleSet.has(fmt)));
          }
        }
      }
      return {
        wheelTitle: t('Convert', lang),
        wheelActions: smartConvertSlices,
      };
    }

    if (wheelKind === 'tools') {
      const mode = getWheelModeForKind(wheelConfig, 'tools');
      const compatibleLocals = new Set(toolsForSelection(files).map((d) => `local:${d.id}`));
      const compatibleServers = new Set(serverToolsForSelection(files).map((d) => `server:${d.id}`));
      const compatibleSet = new Set<string>([...compatibleLocals, ...compatibleServers]);
      compatibleSet.delete('local:CONVERT');

      const allCatalogMap = new Map<string, WheelActionItem>();
      for (const toolId of Object.keys(ALL_TOOLS) as ToolId[]) {
        if (toolId === 'CONVERT') continue;
        const def = ALL_TOOLS[toolId];
        const key = `local:${toolId}`;
        allCatalogMap.set(key, {
          id: key,
          label: shortWheelToolLabel(toolId, lang, t(def.titleKey, lang)),
          icon: wheelIconForLocalTool(toolId),
          disabled: !compatibleSet.has(key),
        });
      }
      for (const srv of SERVER_TOOLS) {
        const key = `server:${srv.id}`;
        allCatalogMap.set(key, {
          id: key,
          label: shortWheelToolLabel(srv.id, lang, lang === 'tr' ? srv.titleTr : srv.titleEn),
          icon: srv.id.startsWith('video')
            ? Film
            : srv.id.startsWith('audio')
              ? Music
              : FileText,
          disabled: !compatibleSet.has(key),
        });
      }

      const smartIds = smartToolIdsForSelection(files).filter(
        (id) => id !== 'local:CONVERT' && allCatalogMap.has(id)
      );

      if (mode === 'all') {
        const seen = new Set(smartIds);
        const inapplicableIds = Array.from(allCatalogMap.keys()).filter((id) => !seen.has(id));
        const rawSlices = [
          ...smartIds.map((id) => allCatalogMap.get(id)!),
          ...inapplicableIds.map((id) => allCatalogMap.get(id)!),
        ];
        const slices =
          rawSlices.length > maxWheelSlices
            ? [
                ...rawSlices.slice(0, maxWheelSlices - 1),
                {id: 'open:tools', label: t('AllToolsShort', lang), icon: SlidersHorizontal},
              ]
            : rawSlices;
        return {
          wheelTitle: t('Tools', lang),
          wheelActions: slices,
        };
      }

      if (mode === 'pinned' && wheelConfig.pinnedTools.length > 0) {
        const cappedPinned = wheelConfig.pinnedTools
          .filter((id) => allCatalogMap.has(id))
          .slice(0, maxWheelSlices);
        const pinnedSlices = cappedPinned.map((id) => ({
          ...allCatalogMap.get(id)!,
          disabled: !compatibleSet.has(id),
        }));
        const hasMoreCompatible = Array.from(compatibleSet).some(
          (id) => !cappedPinned.includes(id)
        );
        const finalSlices = hasMoreCompatible
          ? [
              ...pinnedSlices.slice(0, maxWheelSlices - 1),
              {id: 'open:tools', label: t('AllToolsShort', lang), icon: SlidersHorizontal},
            ]
          : pinnedSlices;
        if (finalSlices.length < MIN_WHEEL_SLICES) {
          for (const id of allCatalogMap.keys()) {
            if (finalSlices.length >= MIN_WHEEL_SLICES) break;
            if (!finalSlices.some((s) => s.id === id)) {
              finalSlices.push(allCatalogMap.get(id)!);
            }
          }
        }
        return {
          wheelTitle: t('Tools', lang),
          wheelActions: finalSlices,
        };
      }

      // Smart mode: prioritize context-aware tools by file kind, count, size, and name
      if (smartIds.length > smartCap) {
        return {
          wheelTitle: t('Tools', lang),
          wheelActions: [
            ...smartIds.slice(0, smartCap - 1).map((id) => allCatalogMap.get(id)!),
            {id: 'open:tools', label: t('AllToolsShort', lang), icon: SlidersHorizontal},
          ],
        };
      }
      const smartToolSlices = smartIds.map((id) => allCatalogMap.get(id)!);
      if (smartToolSlices.length < MIN_WHEEL_SLICES) {
        for (const id of allCatalogMap.keys()) {
          if (smartToolSlices.length >= MIN_WHEEL_SLICES) break;
          if (!smartToolSlices.some((s) => s.id === id)) {
            smartToolSlices.push(allCatalogMap.get(id)!);
          }
        }
      }
      return {
        wheelTitle: t('Tools', lang),
        wheelActions: smartToolSlices,
      };
    }

    if (wheelKind === 'actions') {
      const mode = getWheelModeForKind(wheelConfig, 'actions');
      const iconForAction = (actId: string) => {
        switch (actId) {
          case 'action:sheet':
            return SlidersHorizontal;
          case 'action:open':
            return ExternalLink;
          case 'action:share':
            return Share2;
          case 'action:save':
            return Download;
          case 'local:BATCH_RENAME':
            return PenLine;
          case 'action:reverse':
          case 'action:sortAz':
            return ArrowUpDown;
          case 'action:autoNum':
            return Hash;
          case 'local:FILE_HASH_INFO':
            return FileCheck2;
          case 'local:ZIP_CREATE':
            return FileArchive;
          case 'action:clear':
            return Trash2;
          default:
            return SlidersHorizontal;
        }
      };

      const labelForAction = (actId: string, labelKey: string) => {
        if (actId === 'local:FILE_HASH_INFO') {
          return shortWheelToolLabel('FILE_HASH_INFO', lang, t(ALL_TOOLS.FILE_HASH_INFO.titleKey, lang));
        }
        return t(labelKey, lang);
      };

      const fullActionMap = new Map<string, WheelActionItem>(
        ALL_WHEEL_ACTIONS_CATALOG.map((act) => {
          const isInapplicable = files.length === 0 || Boolean(act.multiOnly && files.length <= 1);
          return [
            act.id,
            {
              id: act.id,
              label: labelForAction(act.id, act.labelKey),
              icon: iconForAction(act.id),
              disabled: isInapplicable,
            },
          ];
        })
      );

      if (mode === 'all') {
        return {
          wheelTitle: t('TabActionsWheel', lang),
          wheelActions: Array.from(fullActionMap.values()).slice(0, maxWheelSlices),
        };
      }

      if (mode === 'pinned' && wheelConfig.pinnedActions.length > 0) {
        const chosen = wheelConfig.pinnedActions
          .filter((id) => fullActionMap.has(id))
          .slice(0, maxWheelSlices)
          .map((id) => fullActionMap.get(id)!);
        const hasSheet = chosen.some((c) => c.id === 'action:sheet');
        const compatibleCount = Array.from(fullActionMap.values()).filter((a) => !a.disabled).length;
        const activeChosenCount = chosen.filter((a) => !a.disabled).length;
        const finalActions =
          compatibleCount > activeChosenCount && !hasSheet && fullActionMap.has('action:sheet')
            ? [...chosen.slice(0, maxWheelSlices - 1), fullActionMap.get('action:sheet')!]
            : chosen;
        if (finalActions.length < MIN_WHEEL_SLICES) {
          for (const act of fullActionMap.values()) {
            if (finalActions.length >= MIN_WHEEL_SLICES) break;
            if (!finalActions.some((s) => s.id === act.id)) {
              finalActions.push(act);
            }
          }
        }
        return {
          wheelTitle: t('TabActionsWheel', lang),
          wheelActions: finalActions,
        };
      }

      // Smart mode: multi-file queue promotes sorting; 8gen auto-fills 8 real actions
      const baseSmartActionIds =
        files.length > 1
          ? [
              'action:sheet',
              'action:reverse',
              'action:sortAz',
              'local:BATCH_RENAME',
              'action:share',
              'local:ZIP_CREATE',
            ]
          : [
              'action:sheet',
              'action:open',
              'action:share',
              'local:FILE_HASH_INFO',
              'local:BATCH_RENAME',
              'action:reverse',
            ];
      const smartActionIds = [...baseSmartActionIds];
      if (isEightGen) {
        for (const extraId of Array.from(fullActionMap.keys())) {
          if (smartActionIds.length >= 8) break;
          if (!smartActionIds.includes(extraId)) smartActionIds.push(extraId);
        }
      }

      return {
        wheelTitle: t('TabActionsWheel', lang),
        wheelActions: smartActionIds
          .filter((id) => fullActionMap.has(id))
          .map((id) => fullActionMap.get(id)!),
      };
    }

    // Customizable main navigation wheel
    const iconForMainItem = (itemId: string) => {
      switch (itemId) {
        case 'nav:studio':
          return Sparkles;
        case 'nav:library':
          return FolderOpen;
        case 'nav:settings':
          return Settings;
        case 'nav:server':
          return Cloud;
        case 'pick:files':
          return Plus;
        case 'pick:photos':
          return ImageIcon;
        case 'open:web':
          return Download;
        case 'open:video_editor':
          return Film;
        case 'open:audio_studio':
          return Music;
        case 'open:image_pro':
          return Contrast;
        case 'open:pdf_archive':
          return FileArchive;
        case 'open:qr_studio':
          return QrCode;
        case 'open:doc_viewer':
          return FileText;
        case 'open:convert':
          return ArrowLeftRight;
        case 'open:tools':
          return SlidersHorizontal;
        case 'action:sheet':
          return SlidersHorizontal;
        case 'action:share':
          return Share2;
        case 'action:save':
          return Download;
        case 'action:clear':
          return Trash2;
        default:
          if (itemId.startsWith('local:')) {
            return wheelIconForLocalTool(itemId.slice(6) as ToolId);
          }
          return Sparkles;
      }
    };

    const mainCatalogMap = new Map(ALL_MAIN_WHEEL_CATALOG.map((item) => [item.id, item]));
    const configuredMainIds =
      Array.isArray(prefs.mainWheelItems) && prefs.mainWheelItems.length > 0
        ? prefs.mainWheelItems.filter((id) => mainCatalogMap.has(id)).slice(0, maxWheelSlices)
        : DEFAULT_MAIN_WHEEL_ITEMS.slice(0, maxWheelSlices);
    const finalMainIds =
      configuredMainIds.length > 0
        ? [...configuredMainIds]
        : DEFAULT_MAIN_WHEEL_ITEMS.slice(0, maxWheelSlices);
    if (finalMainIds.length < MIN_WHEEL_SLICES) {
      for (const fallbackId of DEFAULT_MAIN_WHEEL_ITEMS) {
        if (finalMainIds.length >= MIN_WHEEL_SLICES) break;
        if (!finalMainIds.includes(fallbackId) && mainCatalogMap.has(fallbackId)) {
          finalMainIds.push(fallbackId);
        }
      }
    }

    const compatibleLocalIds = new Set(toolsForSelection(files).map((d) => `local:${d.id}`));
    const mainActions: WheelActionItem[] = finalMainIds.map((itemId) => {
      const def = mainCatalogMap.get(itemId)!;
      const isLocalTool = itemId.startsWith('local:');
      const requiresFiles =
        itemId === 'open:convert' ||
        itemId === 'open:tools' ||
        itemId === 'action:sheet' ||
        itemId === 'action:share' ||
        itemId === 'action:save' ||
        itemId === 'action:clear' ||
        isLocalTool;
      const incompatibleLocal = isLocalTool && files.length > 0 && !compatibleLocalIds.has(itemId);
      return {
        id: itemId,
        label: isLocalTool
          ? shortWheelToolLabel(itemId.slice(6), lang, t(def.labelKey, lang))
          : t(def.labelKey, lang),
        icon: iconForMainItem(itemId),
        disabled: (requiresFiles && files.length === 0) || incompatibleLocal,
      };
    });

    return {
      wheelTitle: undefined,
      wheelActions: mainActions,
    };
  }, [wheelKind, files, lang, wheelConfig, prefs.mainWheelItems, prefs.wheelMenuStyle]);

  // Nested cascading categories for Experimental Tool Launcher (active ONLY when prefs.expAltLauncher is ON)
  const experimentalLauncherModel = useMemo<{
    title: string;
    subtitle: string;
    categories: LauncherCategoryNode[];
  }>(() => {
    const isTr = lang === 'tr';
    const tr = (a: string, b: string) => (isTr ? a : b);

    const compatibleLocals = new Set(toolsForSelection(files).map((d) => d.id));
    const compatibleServers = new Set(serverToolsForSelection(files).map((d) => d.id));
    const serverById = new Map(SERVER_TOOLS.map((s) => [s.id, s]));

    const mkLocalItem = (id: ToolId, accent?: string): LauncherToolItem => {
      const def = ALL_TOOLS[id];
      return {
        id: `local:${id}`,
        label: shortWheelToolLabel(id, lang, t(def.titleKey, lang)),
        desc: t(def.descKey, lang),
        icon: wheelIconForLocalTool(id),
        accent,
        disabled: !compatibleLocals.has(id),
      };
    };

    const iconForServerId = (id: string) => {
      switch (id) {
        case 'audio_trim':
        case 'video_trim':
          return Scissors;
        case 'video_split':
          return SquareSplitHorizontal;
        case 'audio_join':
        case 'video_join':
          return Link2;
        case 'audio_bleep':
        case 'video_mute':
          return VolumeX;
        case 'audio_speed':
        case 'video_speed':
          return Gauge;
        case 'audio_fade':
          return AudioLines;
        case 'audio_normalize':
          return SlidersHorizontal;
        case 'audio_reverse':
        case 'video_reverse':
          return Undo2;
        case 'audio_channels':
          return Headphones;
        case 'audio_convert':
        case 'video_convert':
          return ArrowLeftRight;
        case 'audio_to_video':
        case 'video_studio':
          return Clapperboard;
        case 'video_compress':
          return Minimize2;
        case 'video_rotate':
          return RotateCw;
        case 'video_crop':
          return Crop;
        case 'video_boomerang':
        case 'video_loop':
          return Repeat;
        case 'video_extract_audio':
          return Music;
        case 'video_snapshots':
          return Camera;
        case 'table_convert':
          return Table2;
        case 'doc_to_html':
        case 'pdf_to_html':
          return Globe;
        case 'office_to_pdf':
        case 'doc_to_docx':
        case 'pdf_to_docx':
          return FileOutput;
        default:
          return id.startsWith('video') ? Film : id.startsWith('audio') ? Music : FileText;
      }
    };

    const mkServerItem = (id: string, accent?: string): LauncherToolItem | null => {
      const srv = serverById.get(id);
      if (!srv) return null;
      return {
        id: `server:${srv.id}`,
        label: isTr ? srv.titleTr : srv.titleEn,
        desc: isTr ? srv.descTr : srv.descEn,
        icon: iconForServerId(srv.id),
        accent,
        disabled: !compatibleServers.has(srv.id),
      };
    };

    const filterNonNull = (arr: Array<LauncherToolItem | null>): LauncherToolItem[] =>
      arr.filter((x): x is LauncherToolItem => x !== null);

    if (wheelKind === 'tools') {
      const hasAudio = files.some((f) => f.kind === 'audio');
      const hasVideo = files.some((f) => f.kind === 'video');
      const hasImage = files.some((f) => f.kind === 'image');
      const hasPdf = files.some((f) => f.kind === 'pdf');
      const categories: LauncherCategoryNode[] = [];

      if (hasAudio) {
        categories.push(
          {
            id: 'audio-edit',
            label: tr('Ses Kes & Kurgu', 'Audio Trim & Edit'),
            subtitle: tr('Kırp, sustur ve birleştir', 'Trim, mute range & join'),
            icon: Scissors,
            accent: '#F43F5E',
            items: filterNonNull([
              mkServerItem('audio_trim', '#F43F5E'),
              mkServerItem('audio_bleep', '#F59E0B'),
              mkServerItem('audio_join', '#FB7185'),
            ]),
          },
          {
            id: 'audio-fx',
            label: tr('Ses Efektleri', 'Audio Effects'),
            subtitle: tr('Normalize, yumuşat ve ters çevir', 'Normalize, fade & reverse'),
            icon: Sparkles,
            accent: '#34D399',
            items: filterNonNull([
              mkServerItem('audio_normalize', '#34D399'),
              mkServerItem('audio_fade', '#10B981'),
              mkServerItem('audio_reverse', '#2DD4BF'),
            ]),
          },
          {
            id: 'audio-tempo',
            label: tr('Hız, Ton & Kanal', 'Speed, Pitch & Channels'),
            subtitle: tr('Slowed, Nightcore, Mono / Stereo', 'Slowed, Nightcore, Mono / Stereo'),
            icon: SlidersHorizontal,
            accent: '#A78BFA',
            items: filterNonNull([
              mkServerItem('audio_speed', '#A78BFA'),
              mkServerItem('audio_channels', '#818CF8'),
            ]),
          },
          {
            id: 'audio-output',
            label: tr('Video & Çıktı', 'Video & Output'),
            subtitle: tr('Dalga formu video, dönüştür & arşiv', 'Waveform video, convert & archive'),
            icon: Film,
            accent: '#FB923C',
            items: filterNonNull([
              mkServerItem('audio_to_video', '#FB923C'),
              mkServerItem('audio_convert', '#F97316'),
              mkLocalItem('BATCH_RENAME', '#94A3B8'),
              mkLocalItem('ZIP_CREATE', '#64748B'),
            ]),
          }
        );
      }

      if (hasVideo) {
        categories.push(
          {
            id: 'video-studio',
            label: tr('Video Düzenleyici & Kesim', 'Video Editor & Cut'),
            subtitle: tr('Zaman çizelgesi, kes, kırp, döndür', 'Timeline studio, trim, crop, rotate'),
            icon: Film,
            accent: '#F43F5E',
            items: filterNonNull([
              mkServerItem('video_studio', '#F43F5E'),
              mkServerItem('video_trim', '#FB7185'),
              mkServerItem('video_split', '#F97316'),
              mkServerItem('video_crop', '#2DD4BF'),
              mkServerItem('video_rotate', '#38BDF8'),
              mkServerItem('video_join', '#EC4899'),
            ]),
          },
          {
            id: 'video-motion',
            label: tr('Hız & Hareket', 'Speed & Motion'),
            subtitle: tr('Hız, ters, boomerang ve döngü', 'Speed, reverse, boomerang & loop'),
            icon: Sparkles,
            accent: '#A78BFA',
            items: filterNonNull([
              mkServerItem('video_speed', '#A78BFA'),
              mkServerItem('video_reverse', '#C084FC'),
              mkServerItem('video_boomerang', '#E879F9'),
              mkServerItem('video_loop', '#818CF8'),
            ]),
          },
          {
            id: 'video-audio-out',
            label: tr('Ses, Sıkıştır & GIF', 'Audio, Compress & GIF'),
            subtitle: tr('Ses ayır, sustur, GIF veya kare çıkar', 'Extract audio, mute, GIF or frames'),
            icon: Music,
            accent: '#34D399',
            items: filterNonNull([
              mkServerItem('video_extract_audio', '#34D399'),
              mkServerItem('video_mute', '#F59E0B'),
              mkServerItem('video_compress', '#38BDF8'),
              mkServerItem('video_convert', '#FB923C'),
              mkServerItem('video_snapshots', '#F472B6'),
            ]),
          }
        );
      }

      if (hasImage) {
        categories.push(
          {
            id: 'img-edit',
            label: tr('Düzenle & Görünüm', 'Edit & Visuals'),
            subtitle: tr('Kırp, çiz, filtre ve çerçeve', 'Crop, draw, filter & frame'),
            icon: Crop,
            accent: '#F43F5E',
            items: [
              mkLocalItem('CROP', '#F43F5E'),
              mkLocalItem('EDIT', '#FB7185'),
              mkLocalItem('FILTERS', '#A78BFA'),
              mkLocalItem('FRAME', '#38BDF8'),
            ],
          },
          {
            id: 'img-layout',
            label: tr('Boyut & Sosyal', 'Size & Social'),
            subtitle: tr('Sıkıştır, sosyal uyum, kolaj, ızgara', 'Compress, social fit, collage, grid'),
            icon: Maximize2,
            accent: '#34D399',
            items: [
              mkLocalItem('COMPRESS', '#34D399'),
              mkLocalItem('DPI_CONVERT', '#0EA5E9'),
              mkLocalItem('SOCIAL_FIT', '#2DD4BF'),
              mkLocalItem('COLLAGE', '#FB923C'),
              mkLocalItem('IMAGE_GRID_SPLIT', '#10B981'),
              mkLocalItem('PASSPORT_GRID', '#F59E0B'),
              mkLocalItem('GIF_MAKE', '#EC4899'),
              mkLocalItem('ICON_PACK', '#38BDF8'),
            ],
          },
          {
            id: 'img-doc-privacy',
            label: tr('Belge & Gizlilik', 'Docs & Privacy'),
            subtitle: tr('Tara, PDF yap, filigran, sansürle', 'Scan, PDF, watermark, redact'),
            icon: ScanLine,
            accent: '#818CF8',
            items: [
              mkLocalItem('SCAN_DOC', '#818CF8'),
              mkLocalItem('PDF_CREATE', '#6366F1'),
              mkLocalItem('WATERMARK', '#C084FC'),
              mkLocalItem('REDACT', '#F43F5E'),
              mkLocalItem('METADATA', '#64748B'),
            ],
          }
        );
      }

      if (hasPdf) {
        categories.push(
          {
            id: 'pdf-pages',
            label: tr('PDF Sayfa Yönetimi', 'PDF Pages'),
            subtitle: tr('Birleştir, böl, çıkar, sil, döndür', 'Merge, split, extract, delete, rotate'),
            icon: FileText,
            accent: '#F43F5E',
            items: [
              mkLocalItem('PDF_VIEWER', '#38BDF8'),
              mkLocalItem('PDF_MERGE', '#F43F5E'),
              mkLocalItem('PDF_SPLIT', '#FB7185'),
              mkLocalItem('PDF_EXTRACT_PAGES', '#F97316'),
              mkLocalItem('PDF_REMOVE_PAGES', '#EF4444'),
              mkLocalItem('PDF_ROTATE', '#F59E0B'),
              mkLocalItem('PDF_NUP', '#A78BFA'),
            ],
          },
          {
            id: 'pdf-convert',
            label: tr('PDF Çıktı & Güvenlik', 'PDF Output & Protect'),
            subtitle: tr('Görsele çevir, optimize et, damga', 'To images, optimize, stamp'),
            icon: FileOutput,
            accent: '#38BDF8',
            items: [
              mkLocalItem('PDF_TO_IMAGES', '#38BDF8'),
              mkLocalItem('PDF_OPTIMIZE', '#34D399'),
              mkLocalItem('PDF_WATERMARK', '#A78BFA'),
              mkLocalItem('PDF_STAMP', '#FB923C'),
              mkLocalItem('PDF_GRAYSCALE', '#64748B'),
            ],
          }
        );
      }

      // Catch-all for Office / Archive / Text / Other files
      if (categories.length === 0) {
        const compatLocalItems = toolsForSelection(files)
          .filter((d) => d.id !== 'CONVERT')
          .map((d) => mkLocalItem(d.id, '#F43F5E'));
        const compatServerItems = serverToolsForSelection(files)
          .map((s) => mkServerItem(s.id, '#38BDF8'))
          .filter((x): x is LauncherToolItem => x !== null);
        if (compatLocalItems.length > 0) {
          categories.push({
            id: 'general-local',
            label: tr('Dosya Araçları', 'File Tools'),
            subtitle: tr('Uyumlu yerel araçlar', 'Compatible local tools'),
            icon: SlidersHorizontal,
            accent: '#F43F5E',
            items: compatLocalItems,
          });
        }
        if (compatServerItems.length > 0) {
          categories.push({
            id: 'general-media',
            label: tr('Belge & Medya Araçları', 'Document & Media'),
            subtitle: tr('Dönüştür ve işle', 'Convert & process'),
            icon: FileText,
            accent: '#38BDF8',
            items: compatServerItems,
          });
        }
      }

      // Always append quick utility link to All Tools view
      categories.push({
        id: 'tools-all',
        label: tr('Dosya & Tüm Araçlar', 'Files & All Tools'),
        subtitle: tr('ZIP, yeniden adlandır, tam liste', 'ZIP, rename, full list'),
        icon: Layers,
        accent: '#64748B',
        items: [
          {
            id: 'open:tools',
            label: tr('Tüm Araçları Aç', 'Open All Tools'),
            desc: tr('Tam araç kataloğu', 'Full tool catalog'),
            icon: LayoutGrid,
            accent: '#F43F5E',
          },
          mkLocalItem('BATCH_RENAME', '#38BDF8'),
          mkLocalItem('ZIP_CREATE', '#34D399'),
          mkLocalItem('FILE_HASH_INFO', '#A78BFA'),
        ],
      });

      return {
        title: t('Tools', lang),
        subtitle:
          files.length > 0
            ? `${files.length} ${t('FilesCount', lang)} · ${tr('Araç seç', 'Pick a tool')}`
            : tr('Kategori seç', 'Pick a category'),
        categories,
      };
    }

    if (wheelKind === 'convert') {
      const compatible = convertTargetsForSelection(files);
      const imageFmts = compatible.filter((f) => ['jpg', 'png', 'webp', 'gif', 'bmp', 'ico', 'avif', 'svg'].includes(f));
      const avFmts = compatible.filter((f) => ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac', 'mp4', 'webm', 'mkv', 'mov', 'avi'].includes(f));
      const docFmts = compatible.filter((f) => !imageFmts.includes(f) && !avFmts.includes(f));
      const toFmtItem = (fmt: string, accent: string): LauncherToolItem => ({
        id: `fmt:${fmt}`,
        label: fmt.toUpperCase(),
        desc: `${tr('Hedef format', 'Target format')}: .${fmt}`,
        icon: ArrowLeftRight,
        accent,
      });
      const categories: LauncherCategoryNode[] = [];
      if (avFmts.length > 0) {
        categories.push({
          id: 'fmt-av',
          label: tr('Ses & Video', 'Audio & Video'),
          icon: Music,
          accent: '#F43F5E',
          items: avFmts.map((f) => toFmtItem(f, '#F43F5E')),
        });
      }
      if (imageFmts.length > 0) {
        categories.push({
          id: 'fmt-img',
          label: tr('Görsel Formatları', 'Image Formats'),
          icon: ImageIcon,
          accent: '#34D399',
          items: imageFmts.map((f) => toFmtItem(f, '#34D399')),
        });
      }
      if (docFmts.length > 0) {
        categories.push({
          id: 'fmt-doc',
          label: tr('Belge & Arşiv', 'Document & Archive'),
          icon: FileText,
          accent: '#38BDF8',
          items: docFmts.map((f) => toFmtItem(f, '#38BDF8')),
        });
      }
      categories.push({
        id: 'fmt-more',
        label: tr('Diğer', 'Other'),
        icon: SlidersHorizontal,
        accent: '#A78BFA',
        items: [
          {
            id: 'open:convert',
            label: tr('Gelişmiş Dönüştürücü', 'Advanced Converter'),
            desc: tr('Kalite ve tüm formatlar', 'Quality & all formats'),
            icon: ArrowLeftRight,
            accent: '#A78BFA',
          },
          mkLocalItem('ZIP_CREATE', '#64748B'),
        ],
      });
      return {
        title: t('Convert', lang),
        subtitle: tr('Hedef format grubunu seç', 'Choose a target format group'),
        categories,
      };
    }

    if (wheelKind === 'actions') {
      const noFiles = files.length === 0;
      const single = files.length <= 1;
      return {
        title: t('FileActions', lang),
        subtitle: tr('Seçili dosyalar için hızlı işlemler', 'Quick actions for selected files'),
        categories: [
          {
            id: 'act-share',
            label: tr('Aç, Paylaş & Kaydet', 'Open, Share & Save'),
            icon: Share2,
            accent: '#34D399',
            items: [
              {id: 'action:open', label: tr('Önizle / Aç', 'Preview / Open'), icon: ExternalLink, disabled: noFiles},
              {id: 'action:share', label: t('WheelShare', lang), icon: Share2, disabled: noFiles},
              {id: 'action:save', label: t('WheelSaveSource', lang), icon: Download, disabled: noFiles},
              {id: 'action:sheet', label: tr('Detaylı İşlem Paneli', 'Full Actions Sheet'), icon: SlidersHorizontal, disabled: noFiles},
            ],
          },
          {
            id: 'act-order',
            label: tr('Sırala & Adlandır', 'Sort & Rename'),
            icon: ArrowUpDown,
            accent: '#38BDF8',
            items: [
              {id: 'local:BATCH_RENAME', label: tr('Toplu Yeniden Adlandır', 'Batch Rename'), icon: PenLine, disabled: noFiles},
              {id: 'action:sortAz', label: tr('A → Z Sırala', 'Sort A → Z'), icon: ArrowUpDown, disabled: single},
              {id: 'action:reverse', label: tr('Sırayı Ters Çevir', 'Reverse Order'), icon: ArrowUpDown, disabled: single},
              {id: 'action:autoNum', label: tr('Otomatik Numaralandır', 'Auto Number'), icon: Hash, disabled: single},
            ],
          },
          {
            id: 'act-pack',
            label: tr('Paketle & Kontrol', 'Archive & Inspect'),
            icon: FileArchive,
            accent: '#F43F5E',
            items: [
              {id: 'local:ZIP_CREATE', label: tr('ZIP Oluştur', 'Create ZIP'), icon: FileArchive, disabled: noFiles},
              {id: 'local:FILE_HASH_INFO', label: tr('Hash & Dosya Bilgisi', 'Hash & File Info'), icon: FileCheck2, disabled: noFiles},
              {id: 'action:clear', label: tr('Listeyi Temizle', 'Clear Queue'), icon: Trash2, accent: '#EF4444', disabled: noFiles},
            ],
          },
        ],
      };
    }

    // Default: 'main' (corner floating launcher)
    const mainCategories: LauncherCategoryNode[] = [
      {
        id: 'main-media',
        label: tr('Dosya & Stüdyo', 'Files & Studio'),
        subtitle: tr('Ekle, indir veya video düzenleyiciyi aç', 'Pick, download or open Video Editor'),
        icon: Plus,
        accent: '#F43F5E',
        items: [
          {id: 'pick:files', label: t('WheelPick', lang), desc: tr('Herhangi bir dosya ekle', 'Pick any file'), icon: Plus},
          {id: 'pick:photos', label: t('WheelPhotos', lang), desc: tr('Galeri & fotoğraf seç', 'Pick from gallery'), icon: ImageIcon},
          {id: 'open:web', label: t('WheelLink', lang), desc: tr('URL / sosyal medya indir', 'Download from link'), icon: Download},
          {id: 'open:video_editor', label: t('MainWheelVideoEditor', lang), desc: tr('Çok katmanlı video kurgu', 'Multi-track video editor'), icon: Film},
        ],
      },
      {
        id: 'main-nav',
        label: tr('Uygulama Gezinme', 'Navigation'),
        subtitle: tr('Stüdyo, kütüphane, ayarlar', 'Studio, library, settings'),
        icon: LayoutGrid,
        accent: '#38BDF8',
        items: [
          {id: 'nav:studio', label: t('Studio', lang), icon: Sparkles},
          {id: 'nav:library', label: t('Library', lang), icon: FolderOpen},
          {id: 'nav:settings', label: t('Settings', lang), icon: Settings},
          {id: 'nav:server', label: t('WheelCloud', lang), icon: Cloud},
        ],
      },
    ];

    if (files.length > 0) {
      mainCategories.unshift({
        id: 'main-active',
        label: tr('Aktif Dosya Araçları', 'Active File Tools'),
        subtitle: `${files.length} ${t('FilesCount', lang)}`,
        icon: SlidersHorizontal,
        accent: '#34D399',
        items: [
          {id: 'open:tools', label: t('Tools', lang), desc: tr('Tüm uyumlu araçlar', 'All compatible tools'), icon: SlidersHorizontal},
          {id: 'open:convert', label: t('Convert', lang), desc: tr('Format dönüştür', 'Convert format'), icon: ArrowLeftRight},
          {id: 'action:sheet', label: t('FileActions', lang), desc: tr('Paylaş, kaydet, sırala', 'Share, save, sort'), icon: Share2},
          {id: 'action:clear', label: t('WheelClear', lang), desc: tr('Seçimi temizle', 'Clear selection'), icon: Trash2, accent: '#EF4444'},
        ],
      });
    }

    return {
      title: 'Morph',
      subtitle: tr('Kademeli Hızlı Başlatıcı', 'Cascading Quick Launcher'),
      categories: mainCategories,
    };
  }, [wheelKind, files, lang]);

  const handleWheelSelect = (id: string) => {
    setWheelKind(null);
    if (id === 'open:video_editor') {
      const videoStudioDef = SERVER_TOOLS.find((s) => s.id === 'video_studio') ?? null;
      const hasVideo = files.some((f) => f.kind === 'video');
      if (hasVideo && videoStudioDef) {
        openToolMode('tools', {serverTool: videoStudioDef});
      } else {
        setToolMode(null);
        setTab('studio');
        wheelVideoInputRef.current?.click();
      }
      return;
    }
    if (id === 'open:audio_studio') {
      clearTerminalJobState();
      handleOpenProSuite('audio_studio');
      return;
    }
    if (id === 'open:image_pro') {
      clearTerminalJobState();
      handleOpenProSuite('image_pro');
      return;
    }
    if (id === 'open:pdf_archive') {
      clearTerminalJobState();
      const hasZip = files.some((f) => f.kind === 'archive' || fileExtLower(f.name) === 'zip');
      handleOpenProSuite(hasZip ? 'archive' : 'pdf_organize');
      return;
    }
    if (id === 'open:qr_studio') {
      clearTerminalJobState();
      handleOpenProSuite('qr_studio');
      return;
    }
    if (id === 'open:doc_viewer') {
      const richDoc = files.find(
        (f) => f.kind === 'document' || isRichDocumentExt(fileExtLower(f.name))
      );
      if (richDoc) {
        void handleOpenSourcePreview(richDoc);
      } else {
        setToolMode(null);
        setTab('studio');
        wheelRichDocInputRef.current?.click();
      }
      return;
    }
    if (id.startsWith('fmt:')) {
      const fmt = id.slice(4);
      openToolMode('convert', {format: fmt});
      return;
    }
    if (id.startsWith('local:')) {
      const toolId = id.slice(6) as ToolId;
      openToolMode('tools', {tool: toolId});
      return;
    }
    if (id.startsWith('server:')) {
      const serverId = id.slice(7);
      const found =
        serverToolsForSelection(files).find((s) => s.id === serverId) ??
        SERVER_TOOLS.find((s) => s.id === serverId) ??
        null;
      openToolMode('tools', {serverTool: found});
      return;
    }
    switch (id) {
      case 'pick:files':
        setToolMode(null);
        setTab('studio');
        wheelDocInputRef.current?.click();
        break;
      case 'pick:photos':
        setToolMode(null);
        setTab('studio');
        wheelPhotoInputRef.current?.click();
        break;
      case 'open:convert':
        openToolMode('convert');
        break;
      case 'open:tools':
        openToolMode('tools');
        break;
      case 'open:web':
        openToolMode('web');
        break;
      case 'action:sheet':
        setShowFileActions(true);
        break;
      case 'action:reverse':
        handleSortQueue('reverse');
        break;
      case 'action:sortAz':
        handleSortQueue('az');
        break;
      case 'action:autoNum':
        handleAutoNumberQueue();
        break;
      case 'action:share':
        handleShareSources();
        break;
      case 'action:save':
        handleSaveSources();
        break;
      case 'action:open':
        handleOpenSourcePreview();
        break;
      case 'action:clear':
        clearFiles();
        break;
      case 'nav:studio':
        clearTerminalJobState();
        resetNavigationFlow();
        setShowTerminal(false);
        setAudioStudioModal((p) => ({...p, open: false}));
        setImageProModal((p) => ({...p, open: false}));
        setPdfArchiveModal((p) => ({...p, open: false}));
        setDocViewerModal((p) => ({...p, open: false}));
        setTab('studio');
        window.scrollTo({top: 0});
        break;
      case 'nav:library':
        clearTerminalJobState();
        resetNavigationFlow();
        setTab('library');
        break;
      case 'nav:server':
        clearTerminalJobState();
        resetNavigationFlow();
        setSettingsCategory('downloads');
        setTab('settings');
        break;
      case 'nav:settings':
        clearTerminalJobState();
        resetNavigationFlow();
        setSettingsCategory('appearance');
        setTab('settings');
        break;
    }
  };

  return (
    <div className="morph-bg min-h-[100dvh] text-[var(--ink)]">
      {/* Hidden inputs for WheelMenu */}
      <input
        ref={wheelDocInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) addFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={wheelPhotoInputRef}
        type="file"
        multiple
        accept="image/*,video/*,audio/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) addFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={wheelVideoInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            addFiles(e.target.files);
            const videoStudioDef = SERVER_TOOLS.find((s) => s.id === 'video_studio') ?? null;
            if (videoStudioDef) {
              openToolMode('tools', {serverTool: videoStudioDef});
            }
          }
          e.target.value = '';
        }}
      />
      <input
        ref={wheelRichDocInputRef}
        type="file"
        accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.tsv,.txt,.md,.json,.xml,.html,.htm,.srt,.vtt,.cube,.morph,.zip"
        className="hidden"
        onChange={(e) => {
          const raw = e.target.files?.[0];
          if (raw) {
            const picked = buildPickedFile(raw);
            if (picked.previewUrl) {
              URL.revokeObjectURL(picked.previewUrl);
              picked.previewUrl = undefined;
            }
            addFiles([raw]);
            void handleOpenSourcePreview(picked);
          }
          e.target.value = '';
        }}
      />

      <ExperimentalFxLayer
        auroraEnabled={Boolean(prefs.expAmbientAurora)}
        uiSoundsEnabled={Boolean(prefs.expUiSounds)}
        uiSoundProfile={prefs.expUiSoundProfile || 'mechanical'}
      />

      {prefs.devPerfHud && (
        <FloatingPerfHud onClose={() => setPrefs((p) => ({...p, devPerfHud: false}))} />
      )}

      <div className="relative z-[1]">
      {/* Compact 3-Zone Top Bar with Android/iOS Safe-Area Top & Horizontal Insets */}
      <header className="morph-app-header sticky top-0 z-30 border-b border-[var(--line)]/50 bg-[var(--paper)]/92 pt-safe px-safe backdrop-blur-md">
        <div className="mx-auto flex h-12 max-w-6xl items-center justify-between gap-4 px-2.5 sm:h-[52px] sm:gap-8 sm:px-4">
          {/* Zone 1: Single-line Brand Wordmark — optically centered with header & right controls */}
          <button
            type="button"
            aria-label={`Morph — ${t('Studio', lang)}`}
            onClick={() => {
              clearTerminalJobState();
              resetNavigationFlow();
              setTab('studio');
            }}
            className="flex min-h-[42px] items-center whitespace-nowrap shrink-0 text-left focus:outline-none"
          >
            <img
              src={isDark ? '/morph-wordmark.png' : '/morph-wordmark-light.png'}
              alt="Morph"
              className="h-[23px] w-auto translate-y-[2.5px] object-contain select-none sm:h-[25px]"
            />
          </button>

          {/* Zone 2: Desktop nav; in phone landscape, shown ONLY when Quick Wheel is OFF (or Simple Mode) instead of bottom bar */}
          <nav
            className={`${
              isLandscapeFixedWheel
                ? isSimpleMode || prefs.showQuickWheel === false
                  ? 'flex'
                  : 'hidden'
                : 'hidden md:flex'
            } items-center gap-5 sm:gap-6`}
          >
            {(
              [
                ['studio', t('Studio', lang)],
                ['library', t('Library', lang)],
              ] as const
            ).map(([id, label]) => {
              const active = tab === id && !toolMode && job.status !== 'done' && job.status !== 'failed';
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    clearTerminalJobState();
                    resetNavigationFlow();
                    setTab(id);
                  }}
                  className={`whitespace-nowrap shrink-0 border-b-2 py-1 text-sm font-semibold transition-colors ${
                    active
                      ? 'border-[var(--accent)] text-[var(--ink)]'
                      : 'border-transparent text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Optional Morph Terminal + Settings Gear (swaps to Link Downloader on mobile when Settings moves to bottom bar) */}
          {(() => {
            const swapHeaderGearOnMobile = Boolean(
              prefs.expBottomNavSettings &&
                (isSimpleMode || prefs.showQuickWheel === false) &&
                !isLandscapeFixedWheel
            );
            return (
              <div className="flex items-center gap-1 shrink-0">
                {prefs.expTerminal && !isSimpleMode && (
                  <button
                    type="button"
                    onClick={() => setShowTerminal(true)}
                    aria-label={lang === 'tr' ? 'Morph Terminali Aç' : 'Open Morph Terminal'}
                    title={lang === 'tr' ? 'Morph Terminal (Ctrl+`)' : 'Morph Terminal (Ctrl+`)'}
                    className="group flex h-[42px] w-[42px] items-center justify-center focus:outline-none"
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--inset)] text-[var(--ink)] transition-colors group-hover:border-[var(--accent)] group-hover:text-[var(--accent)]">
                      <Terminal className="h-4 w-4" />
                    </span>
                  </button>
                )}

                {/* Mobile quick Link Downloader shortcut when Settings is placed in the bottom bar */}
                {swapHeaderGearOnMobile && (
                  <button
                    type="button"
                    onClick={() => {
                      clearTerminalJobState();
                      if (toolMode === 'web') {
                        resetNavigationFlow();
                        setTab('studio');
                      } else {
                        resetNavigationFlow();
                        setToolMode('web');
                      }
                    }}
                    aria-label={t('LinkDownloadTitle', lang)}
                    title={t('LinkDownloadTitle', lang)}
                    className="group flex h-[42px] w-[42px] items-center justify-center focus:outline-none md:hidden"
                  >
                    <span
                      className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
                        toolMode === 'web'
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--line)] bg-[var(--inset)] text-[var(--ink)] group-hover:border-[var(--accent)] group-hover:text-[var(--accent)]'
                      }`}
                    >
                      <Download className="h-[18px] w-[18px]" />
                    </span>
                  </button>
                )}

                {prefs.expGlobalSearch && !isSimpleMode && (
                  <button
                    type="button"
                    onClick={() => setShowGlobalSearch(true)}
                    aria-label={lang === 'tr' ? 'Hızlı Arama (Ctrl+K)' : 'Quick Search (Ctrl+K)'}
                    title={lang === 'tr' ? 'Araçlar, Kitaplık ve Ayarlarda Ara (Ctrl+K)' : 'Search Tools, Library & Settings (Ctrl+K)'}
                    className="group flex h-[42px] w-[42px] shrink-0 items-center justify-center focus:outline-none"
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--inset)] text-[var(--ink)] transition-colors group-hover:border-[var(--accent)]">
                      <Search className="h-[17px] w-[17px]" />
                    </span>
                  </button>
                )}

                <div
                  className={`relative items-center shrink-0 ${
                    swapHeaderGearOnMobile ? 'hidden md:flex' : 'flex'
                  }`}
                  onMouseEnter={() => {
                    if (window.matchMedia?.('(hover: hover) and (pointer: fine)').matches) {
                      setShowGearCloud(true);
                    }
                  }}
                  onMouseLeave={() => setShowGearCloud(false)}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setShowGearCloud(false);
                      clearTerminalJobState();
                      resetNavigationFlow();
                      if (tab === 'settings' && !toolMode) {
                        setTab('studio');
                      } else {
                        setSettingsCategory('appearance');
                        setTab('settings');
                      }
                    }}
                    onFocus={() => {
                      if (window.matchMedia?.('(hover: hover) and (pointer: fine)').matches) {
                        setShowGearCloud(true);
                      }
                    }}
                    onBlur={() => setShowGearCloud(false)}
                    aria-label={t('Settings', lang)}
                    className="group flex h-[42px] w-[42px] items-center justify-center focus:outline-none"
                  >
                    <span
                      className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
                        tab === 'settings' && !toolMode
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--line)] bg-[var(--inset)] text-[var(--ink)] group-hover:border-[var(--accent)]'
                      }`}
                    >
                      <Settings
                        className={
                          prefs.expSpinningGear
                            ? 'morph-gear-spin h-[18px] w-[18px]'
                            : 'h-[18px] w-[18px] transition-transform duration-300 group-hover:rotate-45'
                        }
                      />
                    </span>
                  </button>

                  {!toolMode && job.status === 'idle' && showGearCloud && (
                    <div
                      role="tooltip"
                      className="pointer-events-none absolute right-0 top-[44px] z-40 rounded-2xl border border-[var(--accent)]/40 bg-[var(--surface)]/95 px-3 py-1.5 text-[11px] font-medium text-[var(--ink)] shadow-xl backdrop-blur-md whitespace-nowrap"
                    >
                      <span className="absolute -top-1.5 right-3.5 h-3 w-3 rotate-45 border-l border-t border-[var(--accent)]/40 bg-[var(--surface)]" />
                      {t('GearCloudTip', lang)}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      </header>

      {/* Main Content */}
      <main className="relative pb-safe px-safe">
        {job.status === 'done' ? (
          <ResultView
            key={`result-${lang}-${job.result.items[0]?.id ?? 'done'}`}
            result={job.result}
            lang={lang}
            onDownloadItem={handleSaveOrDownload}
            onShareItem={handleShareItem}
            onDownloadAll={() => handleDownloadAll(job.result.items)}
            onPreviewOpenChange={setResultPreviewOpen}
            closePreviewSignal={resultPreviewCloseSignal}
            onOpenLibrary={() => {
              setJob({status: 'idle'});
              resetNavigationFlow();
              setTab('library');
            }}
            onKeepFiles={() => {
              setJob({status: 'idle'});
              resetNavigationFlow();
              setTab('studio');
            }}
            onChainToStudio={
              !isSimpleMode && Boolean(prefs.proShowResultChainBar)
                ? (target) => {
                    handleChainExportItems(job.result.items, target ?? 'studio');
                  }
                : undefined
            }
            onHideChainBar={() => {
              setPrefs((prev) => ({...prev, proShowResultChainBar: false}));
              showToast(
                lang === 'tr'
                  ? 'Zincirleme paneli gizlendi (Ayarlar → Diğer bölümünden açabilirsin).'
                  : 'Output chaining panel hidden (re-enable in Settings → Other).'
              );
            }}
            onNewTask={() => {
              clearFiles();
              setJob({status: 'idle'});
              setAltBarDoneResult(null);
              resetNavigationFlow();
              setTab('studio');
              UserFeedback.silent(lang === 'tr' ? 'Dosyalar temizlendi' : 'Files cleared');
            }}
          />
        ) : job.status === 'failed' && !toolMode ? (
          <ErrorView
            message={job.message}
            title={job.title}
            reportCode={job.reportCode}
            nextStep={job.nextStep}
            lang={lang}
            onDismiss={() => setJob({status: 'idle'})}
            onShowToast={showToast}
          />
        ) : toolMode ? (
          <>
            <Suspense fallback={LazyScreenFallback}>
            <ToolFlow
            mode={toolMode}
            files={files}
            lang={lang}
            prefs={prefs}
            onChangePrefs={setPrefs}
            serverReady={serverReady}
            initialTool={directTool}
            initialConvertFormat={directFormat}
            initialServerTool={directServerTool}
            initialImportedProject={importedMorphProject}
            initialLinkUrl={initialLinkUrl}
            linkError={linkDownloadError}
            onClearLinkError={() => setLinkDownloadError(null)}
            directEntry={Boolean(directTool || directFormat || directServerTool)}
            subCloseSignal={toolCloseSignal}
            onSubOverlayChange={setToolSubOpen}
            bottomJobBar={
              !effectiveJobFloating
                ? job.status === 'running'
                  ? ({
                      status: 'running',
                      pct: Math.min(100, Math.max(0, Math.round(job.progress * 100))),
                      elapsedSec: jobElapsedSec,
                      indeterminate: Boolean(job.meta?.indeterminate) && job.progress <= 0.16,
                      stepLabel: job.step,
                      sourceDomain: job.meta?.sourceDomain,
                      accelMultiplier:
                        typeof job.meta?.concurrency === 'number' &&
                        job.meta.concurrency >= 2 &&
                        job.meta.concurrency <= 8
                          ? Math.round(job.meta.concurrency)
                          : null,
                      onExpand: () => setExpandJobSignal((n) => n + 1),
                      onCancel: handleCancelJob,
                      onSwitchToCapsule: () => setJobDisplayOverride('capsule'),
                    } satisfies ToolFlowBottomJobBar)
                  : altBarDoneResult
                    ? ({
                        status: 'done',
                        pct: 100,
                        elapsedSec: jobElapsedSec,
                        onExpand: () => {},
                        onCancel: () => setAltBarDoneResult(null),
                        onDownloadDone: () => {
                          const res = altBarDoneResult;
                          setAltBarDoneResult(null);
                          if (res) {
                            void handleDownloadAll(res.items);
                            setJob({status: 'done', result: res});
                          }
                        },
                      } satisfies ToolFlowBottomJobBar)
                    : null
                : null
            }
            onBack={() => {
              setDirectTool(null);
              setDirectFormat(null);
              setDirectServerTool(null);
              setImportedMorphProject(null);
              setInitialLinkUrl('');
              setLinkDownloadError(null);
              setAltBarDoneResult(null);
              setToolMode(null);
            }}
            onRunLocal={handleRunLocal}
            onRunServer={handleRunServer}
            onRunLink={handleRunLink}
            onCancelQueue={handleCancelQueueDownloads}
            onOpenDocumentPreview={(f) => {
              void handleOpenSourcePreview(f);
            }}
            onOpenPdfPro={(proTab, f) => {
              const sourceFile = f ?? files.find((x) => x.kind === 'pdf');
              const pdfObj =
                sourceFile?.file instanceof File
                  ? sourceFile.file
                  : null;
              setDirectTool(null);
              setDirectFormat(null);
              setDirectServerTool(null);
              setToolMode(null);
              setPdfArchiveModal({
                open: true,
                tab: proTab,
                initialPdfFile: pdfObj,
              });
            }}
            onOpenSettings={() => {
              setDirectTool(null);
              setDirectFormat(null);
              setDirectServerTool(null);
              setImportedMorphProject(null);
              setToolMode(null);
              setSettingsCategory('downloads');
              setTab('settings');
            }}
            onOpenDownloads={() => {
              setDirectTool(null);
              setDirectFormat(null);
              setDirectServerTool(null);
              setImportedMorphProject(null);
              setInitialLinkUrl('');
              setLinkDownloadError(null);
              setToolMode(null);
              setTab('library');
            }}
          />
            </Suspense>
          {job.status === 'failed' && (
            <div className="fixed inset-0 z-[76] overflow-y-auto bg-[var(--paper)]/96 pt-safe pb-safe px-safe backdrop-blur-sm">
              <ErrorView
                message={job.message}
                title={job.title}
                reportCode={job.reportCode}
                nextStep={job.nextStep}
                lang={lang}
                onDismiss={() => setJob({status: 'idle'})}
                onShowToast={showToast}
              />
            </div>
          )}
          </>
        ) : tab === 'library' ? (
          <Suspense fallback={LazyScreenFallback}>
          <LibraryScreen
            items={library}
            lang={lang}
            simpleMode={isSimpleMode}
            showStorageSummary={!isSimpleMode && prefs.proLibShowStorageSummary !== false}
            showFoldersBar={!isSimpleMode && prefs.proLibShowFoldersBar !== false}
            showFolderLabels={Boolean(prefs.expFolderLabels)}
            showDeepMetadata={Boolean(prefs.expDeepMetadataInspector)}
            trashRetentionDays={prefs.trashRetentionDays ?? 14}
            onDownload={handleSaveOrDownload}
            onShare={handleShareItem}
            onDelete={handleDeleteExport}
            onDeleteBatch={handleDeleteExportBatch}
            onRenameItem={handleRenameLibraryItem}
            onSendToStudio={handleSendLibraryItemsToStudio}
            onClearAll={handleClearLibrary}
            onGoStudio={() => setTab('studio')}
            onShowToast={showToast}
            onOpenArchivePreview={(item) => {
              void (async () => {
                let blob: Blob | null = item.blob && item.blob.size > 0 ? item.blob : null;
                if (!blob && item.nativeUri && isNativeApp()) {
                  try {
                    const resp = await fetch(Capacitor.convertFileSrc(item.nativeUri));
                    if (resp.ok) blob = await resp.blob();
                  } catch {
                    blob = null;
                  }
                }
                if (!blob || blob.size === 0) return;
                const zFile =
                  blob instanceof File
                    ? blob
                    : new File([blob], item.name, {type: item.mime || 'application/zip'});
                setPdfArchiveModal({open: true, tab: 'archive', initialZipFile: zFile});
              })();
            }}
            onOpenDocumentPreview={(item) => {
              void (async () => {
                let blob: Blob | null = item.blob && item.blob.size > 0 ? item.blob : null;
                if (!blob && item.nativeUri && isNativeApp()) {
                  try {
                    const resp = await fetch(Capacitor.convertFileSrc(item.nativeUri));
                    if (resp.ok) blob = await resp.blob();
                  } catch {
                    blob = null;
                  }
                }
                if (!blob || blob.size === 0) return;
                setDocViewerModal({
                  open: true,
                  file: blob,
                  name: item.name,
                  size: item.size || blob.size,
                  mime: item.mime,
                });
              })();
            }}
            onModalCountChange={setLibraryOverlayCount}
            closeSignal={libraryCloseSignal}
          />
          </Suspense>
        ) : tab === 'settings' ? (
          <Suspense fallback={LazyScreenFallback}>
          <SettingsScreen
            prefs={prefs}
            isDark={isDark}
            serverStatus={serverStatus}
            updateInfo={updateInfo}
            checkingUpdate={checkingUpdate}
            updateDownload={updateDownload}
            apkReadyOnDevice={apkReadyOnDevice}
            initialCategory={settingsCategory}
            libraryCount={library.length}
            libraryBytes={library.reduce((sum, item) => sum + item.size, 0)}
            libraryItems={library}
            onClearLibrary={handleClearLibrary}
            onDeleteLibraryItems={handleDeleteExportBatch}
            onChangePrefs={setPrefs}
            onTestServer={handleTestServer}
            onCheckUpdate={handleCheckUpdate}
            onApplyUpdate={handleApplyUpdate}
            onOpenWheelCustomize={() => setCustomizeModal({open: true, tab: 'tools'})}
            onOpenMainWheelCustomize={() => setShowMainWheelCustomize(true)}
            onPinnedChanged={() => setPinnedTools(loadPinnedTools())}
            onShowToast={showToast}
            onBack={() => setTab('studio')}
            onModalCountChange={setSettingsOverlayCount}
            closeSignal={settingsCloseSignal}
          />
          </Suspense>
        ) : (
          <>
            {/* Item 8: Smart Clipboard Media URL Banner */}
            {!isSimpleMode && Boolean(prefs.proShowClipboardBanner) && clipboardUrlBanner && (
              <div className="mx-auto mt-3 flex w-full max-w-4xl items-center gap-2.5 px-4 sm:px-6">
                <div className="flex w-full items-center gap-2.5 rounded-2xl border border-[var(--accent)]/45 bg-[var(--surface)] px-3.5 py-2.5 shadow-sm">
                  <Download className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-extrabold text-[var(--ink)]">
                      {lang === 'tr' ? 'Panoda medya bağlantısı algılandı' : 'Media link detected in clipboard'}
                    </p>
                    <p className="truncate font-mono text-[10px] text-[var(--muted)]">{clipboardUrlBanner}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const u = clipboardUrlBanner;
                      lastDismissedClipUrlRef.current = u;
                      setClipboardUrlBanner(null);
                      setInitialLinkUrl(u);
                      openToolMode('web');
                    }}
                    className="morph-accent-btn flex min-h-[36px] shrink-0 items-center justify-center rounded-xl px-3 py-1.5 text-xs font-bold"
                  >
                    {lang === 'tr' ? 'İndir' : 'Download'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      lastDismissedClipUrlRef.current = clipboardUrlBanner;
                      setClipboardUrlBanner(null);
                    }}
                    className="flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-xl text-[var(--muted)] transition-colors hover:bg-[var(--inset)] hover:text-[var(--ink)]"
                    aria-label="Dismiss"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
            <StudioScreen
              files={files}
              exportCount={library.length}
              lang={lang}
              simpleMode={isSimpleMode}
              onAddFiles={addFiles}
              onRemoveFile={removeFile}
              onMoveFile={moveFile}
              onClearFiles={clearFiles}
              onOpenConvert={() => (isSimpleMode ? openToolMode('convert') : setWheelKind('convert'))}
              onOpenTools={() => (isSimpleMode ? openToolMode('tools') : setWheelKind('tools'))}
              onOpenFileActions={() => (isSimpleMode ? setShowFileActions(true) : setWheelKind('actions'))}
              onOpenLinkDownload={() => openToolMode('web')}
              onOpenLibrary={() => setTab('library')}
              onPreviewFile={(f) => {
                void handleOpenSourcePreview(f);
              }}
              pinnedTools={pinnedTools}
              recentTools={recentTools}
              onQuickLaunchTool={handleQuickLaunchTool}
              onOpenProSuite={handleOpenProSuite}
              showSuitesBar={!isSimpleMode && Boolean(prefs.proShowStudioSuitesBar)}
              suitesOrder={prefs.proSuitesOrder}
              hiddenSuites={prefs.proHiddenSuites}
              showPinnedStrip={!isSimpleMode && Boolean(prefs.proShowPinnedRecentStrip)}
              showWorkspaceLabel={!prefs.devHideStudioWorkspaceLabel}
              showHeroTitle={!prefs.devHideStudioHeroTitle}
              showHeroSubtitle={!prefs.devHideStudioHeroSubtitle}
              onHideSuitesBar={() => {
                setPrefs((p) => ({...p, proShowStudioSuitesBar: false}));
                showToast(
                  lang === 'tr'
                    ? 'Stüdyo araç çubuğu gizlendi. Ayarlar → Görünüm’den tekrar açabilirsin.'
                    : 'Studio tools bar hidden. Re-enable anytime in Settings → Appearance.'
                );
              }}
              onHidePinnedStrip={() => {
                setPrefs((p) => ({...p, proShowPinnedRecentStrip: false}));
                showToast(
                  lang === 'tr'
                    ? 'Sabitlenen kısayol şeridi gizlendi. Ayarlar → Görünüm’den tekrar açabilirsin.'
                    : 'Pinned shortcuts strip hidden. Re-enable anytime in Settings → Appearance.'
                );
              }}
            />
          </>
        )}
      </main>
      </div>

      {/* Draggable Corner-Snapping Radial Wheel Menu FAB — hidden cleanly in Simple Mode or when any overlay/sheet is open */}
      {(() => {
        const hasBlockingOverlay =
          libraryOverlayCount > 0 ||
          showFileActions ||
          showManageTools ||
          showMainWheelCustomize ||
          customizeModal.open ||
          docViewerModal.open ||
          pdfArchiveModal.open ||
          qrStudioOpen ||
          audioStudioModal.open ||
          imageProModal.open ||
          showTerminal ||
          Boolean(previewTarget);

        const hideNavForModalJob =
          job.status === 'done' ||
          job.status === 'failed' ||
          (job.status === 'running' && jobOverlayExpanded);

        const showMobileDock =
          (isSimpleMode || prefs.showQuickWheel === false) &&
          wheelKind === null &&
          !isLandscapeFixedWheel &&
          !toolMode &&
          !hideNavForModalJob &&
          !hasBlockingOverlay &&
          (prefs.expBottomNavSettings
            ? tab === 'studio' || tab === 'library' || tab === 'settings'
            : tab === 'studio' || tab === 'library');

        const globalAltBarVisible =
          !effectiveJobFloating &&
          !jobOverlayExpanded &&
          toolMode === 'web' &&
          (job.status === 'running' || Boolean(altBarDoneResult));

        return (
          <>
            {!isSimpleMode &&
              prefs.showQuickWheel !== false &&
              !toolMode &&
              !hideNavForModalJob &&
              tab !== 'settings' &&
              !hasBlockingOverlay && (
                <WheelFab
                  hidden={wheelKind !== null}
                  side={prefs.wheelSide ?? 'right'}
                  iconStyle={prefs.wheelIconStyle ?? prefs.expWheelShape ?? 'wheel'}
                  innerStyle={prefs.wheelInnerStyle ?? 'auto'}
                  expWheelBurnEffect={Boolean(prefs.expWheelBurnEffect)}
                  burnStyle={prefs.expWheelBurnStyle ?? 'classic_fire'}
                  expWheelSpinEnabled={Boolean(prefs.expWheelSpinEnabled)}
                  expWheelSpinMode={prefs.expWheelSpinMode ?? 'outer_ccw_inner_cw'}
                  expWheelSpinTrigger={prefs.expWheelSpinTrigger ?? 'always'}
                  onChangeSide={(wheelSide) => setPrefs((p) => ({...p, wheelSide}))}
                  onHoverChange={(hover) => {
                    if (!hover || window.matchMedia?.('(hover: hover) and (pointer: fine)').matches) {
                      setShowWheelCloud(hover);
                    }
                  }}
                  onClick={() => {
                    setShowWheelCloud(false);
                    setWheelKind('main');
                  }}
                  onFocus={() => {
                    if (window.matchMedia?.('(hover: hover) and (pointer: fine)').matches) {
                      setShowWheelCloud(true);
                    }
                  }}
                  onBlur={() => setShowWheelCloud(false)}
                  label={t('Tools', lang)}
                  cloud={
                    !wheelKind && showWheelCloud ? (
                      <div
                        role="tooltip"
                        className={`pointer-events-none absolute w-max max-w-[230px] rounded-2xl border border-[var(--accent)]/45 bg-[var(--surface)]/95 px-3.5 py-2 text-xs font-medium leading-snug text-[var(--ink)] shadow-2xl backdrop-blur-md ${
                          isLandscapeFixedWheel
                            ? 'top-[68px] right-0'
                            : `bottom-[68px] ${
                                (prefs.wheelSide ?? 'right') === 'left'
                                  ? 'left-0'
                                  : (prefs.wheelSide ?? 'right') === 'center'
                                    ? 'left-1/2 -translate-x-1/2'
                                    : 'right-0'
                              }`
                        }`}
                      >
                        <span
                          className={`absolute h-3 w-3 rotate-45 border-[var(--accent)]/45 bg-[var(--surface)] ${
                            isLandscapeFixedWheel
                              ? '-top-1.5 right-5 border-l border-t'
                              : `-bottom-1.5 border-b border-r ${
                                  (prefs.wheelSide ?? 'right') === 'left'
                                    ? 'left-5'
                                    : (prefs.wheelSide ?? 'right') === 'center'
                                      ? 'left-1/2 -translate-x-1/2'
                                      : 'right-5'
                                }`
                          }`}
                        />
                        {t('WheelCloudTip', lang)}
                      </div>
                    ) : null
                  }
                />
              )}

            {/* Mobile Bottom Navigation Dock — shown when Quick Wheel is off or in Simple Mode */}
            {showMobileDock && (
              <nav
                aria-label={lang === 'tr' ? 'Alt gezinme' : 'Bottom navigation'}
                className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-4 px-safe pb-[calc(var(--morph-safe-bottom)+0.65rem)] pt-2 md:hidden [@media(max-height:500px)]:hidden"
              >
                <div className="pointer-events-auto inline-flex items-center gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)]/95 p-1.5 shadow-xl backdrop-blur-md">
                  <button
                    type="button"
                    aria-current={tab === 'studio' ? 'page' : undefined}
                    aria-label={t('Studio', lang)}
                    title={t('Studio', lang)}
                    onClick={() => {
                      clearTerminalJobState();
                      resetNavigationFlow();
                      setTab('studio');
                    }}
                    className={`flex min-h-[48px] min-w-[48px] items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold whitespace-nowrap transition-colors duration-150 focus:outline-none active:scale-[0.97] ${
                      tab === 'studio'
                        ? 'morph-accent-solid shadow-sm'
                        : 'text-[var(--muted)] hover:bg-[var(--inset)] hover:text-[var(--ink)]'
                    }`}
                  >
                    <Sparkles className="h-[18px] w-[18px] shrink-0" />
                    <span className="break-normal">{t('Studio', lang)}</span>
                  </button>

                  <button
                    type="button"
                    aria-current={tab === 'library' ? 'page' : undefined}
                    aria-label={t('Library', lang)}
                    title={t('Library', lang)}
                    onClick={() => {
                      clearTerminalJobState();
                      resetNavigationFlow();
                      setTab('library');
                    }}
                    className={`flex min-h-[48px] min-w-[48px] items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold whitespace-nowrap transition-colors duration-150 focus:outline-none active:scale-[0.97] ${
                      tab === 'library'
                        ? 'morph-accent-solid shadow-sm'
                        : 'text-[var(--muted)] hover:bg-[var(--inset)] hover:text-[var(--ink)]'
                    }`}
                  >
                    <FolderOpen className="h-[18px] w-[18px] shrink-0" />
                    <span className="break-normal">{t('Library', lang)}</span>
                  </button>

                  {prefs.expBottomNavSettings && (
                    <button
                      type="button"
                      aria-current={tab === 'settings' ? 'page' : undefined}
                      aria-label={t('Settings', lang)}
                      title={t('Settings', lang)}
                      onClick={() => {
                        clearTerminalJobState();
                        resetNavigationFlow();
                        setSettingsCategory('appearance');
                        setTab('settings');
                      }}
                      className={`flex min-h-[48px] min-w-[48px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold whitespace-nowrap transition-colors duration-150 focus:outline-none active:scale-[0.97] ${
                        tab === 'settings'
                          ? 'morph-accent-solid shadow-sm'
                          : 'text-[var(--muted)] hover:bg-[var(--inset)] hover:text-[var(--ink)]'
                      }`}
                    >
                      <Settings className="h-[18px] w-[18px] shrink-0" />
                      <span className="break-normal">{t('Settings', lang)}</span>
                    </button>
                  )}
                </div>
              </nav>
            )}

            {/* Ş9: Global Alt bar progress/done slot when floating capsule is disabled (Home, Library, LinkDownloaderPro) */}
            {globalAltBarVisible && (
              <div className="fixed bottom-0 left-0 right-0 z-[74] border-t border-[var(--line)] bg-[var(--paper)]/95 pl-[max(1rem,var(--morph-safe-left))] pr-[max(1rem,var(--morph-safe-right))] pt-3 pb-[max(0.75rem,var(--morph-safe-bottom))] backdrop-blur-md">
                <div className="mx-auto max-w-2xl">
                  {job.status === 'running' ? (
                    <BottomProgressBarCard
                      pct={Math.min(100, Math.max(0, Math.round(job.progress * 100)))}
                      elapsedSec={jobElapsedSec}
                      lang={lang}
                      indeterminate={Boolean(job.meta?.indeterminate) && job.progress <= 0.16}
                      stepLabel={job.step}
                      sourceDomain={job.meta?.sourceDomain}
                      accelMultiplier={
                        typeof job.meta?.concurrency === 'number' &&
                        job.meta.concurrency >= 2 &&
                        job.meta.concurrency <= 8
                          ? Math.round(job.meta.concurrency)
                          : null
                      }
                      onExpand={() => setExpandJobSignal((n) => n + 1)}
                      onCancel={handleCancelJob}
                      onSwitchToCapsule={() => setJobDisplayOverride('capsule')}
                    />
                  ) : altBarDoneResult ? (
                    <div className="flex min-h-[50px] w-full items-stretch gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const res = altBarDoneResult;
                          setAltBarDoneResult(null);
                          setDownloadReadyNotice(null);
                          setJob({status: 'done', result: res});
                        }}
                        className="flex min-h-[50px] min-w-0 flex-1 items-center justify-center gap-2 rounded-2xl border border-emerald-500/50 bg-emerald-500/15 px-5 text-sm font-bold text-emerald-700 shadow-lg transition-transform active:scale-[0.98] dark:text-emerald-300"
                      >
                        <Check className="h-4 w-4 shrink-0" />
                        <span className="truncate">{lang === 'tr' ? 'Tamamlandı · Aç' : 'Completed · Open'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setAltBarDoneResult(null)}
                        aria-label={lang === 'tr' ? 'Tamamlandı çubuğunu kapat' : 'Dismiss completed bar'}
                        title={lang === 'tr' ? 'Kapat' : 'Dismiss'}
                        className="flex h-[50px] w-[50px] shrink-0 items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] transition-colors hover:text-[var(--ink)] active:scale-95"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            )}
          </>
        );
      })()}

      {/* Classic Radial WheelMenu (untouched) & Experimental Cascading Launcher — completely disabled in Simple Mode */}
      {!isSimpleMode && (() => {
        const useExpForCurrent = Boolean(
          prefs.expAltLauncher &&
            (wheelKind === 'main'
              ? prefs.expAltLauncherForMain === true
              : wheelKind === 'convert' || wheelKind === 'tools' || wheelKind === 'actions'
                ? prefs.expAltLauncherForMenus !== false
                : false)
        );
        const labelPrefs = resolveLauncherLabelPrefs(prefs);
        const wheelCustomizeHandler =
          wheelKind === 'main'
            ? () => {
                setWheelKind(null);
                setShowMainWheelCustomize(true);
              }
            : wheelKind === 'convert' || wheelKind === 'tools' || wheelKind === 'actions'
              ? () => {
                  const initialTab: CustomizeWheelTab =
                    wheelKind === 'convert'
                      ? 'convert'
                      : wheelKind === 'actions'
                        ? 'actions'
                        : 'tools';
                  setWheelKind(null);
                  setCustomizeModal({open: true, tab: initialTab});
                }
              : undefined;
        return (
          <>
            <WheelMenu
              open={wheelKind !== null && !useExpForCurrent}
              title={wheelTitle}
              subtitle={wheelSubtitle}
              actions={wheelActions}
              lang={lang}
              menuStyle={getWheelStyleForKind(prefs, wheelKind)}
              expWheelCenterHoldCustomize={Boolean(prefs.expWheelCenterHoldCustomize)}
              onDismiss={() => setWheelKind(null)}
              onSelect={handleWheelSelect}
              onDisabledSelect={() => showToast(t('SliceDisabledToast', lang))}
              onOpenCustomize={wheelCustomizeHandler}
            />

            {prefs.expAltLauncher && (
              <ExperimentalToolLauncher
                open={wheelKind !== null && useExpForCurrent}
                title={experimentalLauncherModel.title}
                subtitle={experimentalLauncherModel.subtitle}
                categories={experimentalLauncherModel.categories}
                styleMode={prefs.expAltLauncherStyle ?? 'cascade_sheet'}
                labelsEnabled={labelPrefs.labelsEnabled}
                labelMode={labelPrefs.labelMode}
                showDesc={labelPrefs.showDesc}
                textSize={labelPrefs.textSize}
                lang={lang}
                onSelect={handleWheelSelect}
                onDisabledSelect={() => showToast(t('SliceDisabledToast', lang))}
                onOpenCustomize={wheelCustomizeHandler}
                holdToCustomize={Boolean(prefs.expWheelCenterHoldCustomize)}
                onDismiss={() => setWheelKind(null)}
              />
            )}
          </>
        );
      })()}

      {showMainWheelCustomize && (
      <Suspense fallback={null}>
      <MainWheelCustomizeModal
        open={showMainWheelCustomize}
        enabled={prefs.showQuickWheel !== false}
        items={prefs.mainWheelItems ?? DEFAULT_MAIN_WHEEL_ITEMS}
        menuStyle={getWheelStyleForKind(prefs, 'main')}
        cascadingActiveForMain={Boolean(prefs.expAltLauncher && prefs.expAltLauncherForMain === true)}
        lang={lang}
        onToggleEnabled={(nextEnabled) => {
          setPrefs((prev) => ({...prev, showQuickWheel: nextEnabled}));
          showToast(
            nextEnabled ? t('QuickWheelEnabledToast', lang) : t('QuickWheelDisabledToast', lang)
          );
        }}
        onChangeItems={(nextItems) => {
          setPrefs((prev) => ({...prev, mainWheelItems: nextItems}));
        }}
        onChangeMenuStyle={(nextStyle) => {
          setPrefs((prev) => ({
            ...prev,
            wheelConfig: {
              ...(prev.wheelConfig ?? DEFAULT_WHEEL_CONFIG),
              styleMain: nextStyle,
            },
          }));
        }}
        onResetDefaults={() => {
          setPrefs((prev) => ({
            ...prev,
            showQuickWheel: true,
            mainWheelItems: DEFAULT_MAIN_WHEEL_ITEMS,
            wheelConfig: {
              ...(prev.wheelConfig ?? DEFAULT_WHEEL_CONFIG),
              styleMain: undefined,
            },
          }));
          UserFeedback.silent(t('WheelSettingsSavedToast', lang));
        }}
        onClose={() => {
          setShowMainWheelCustomize(false);
          window.scrollTo({top: 0});
        }}
        onShowToast={showToast}
      />
      </Suspense>
      )}

      {customizeModal.open && (
      <Suspense fallback={null}>
      <WheelCustomizeModal
        open={customizeModal.open}
        initialTab={customizeModal.tab}
        config={wheelConfig}
        menuStyle={prefs.wheelMenuStyle ?? 'classic'}
        mainWheelItems={prefs.mainWheelItems ?? DEFAULT_MAIN_WHEEL_ITEMS}
        cascadingActiveForMenus={Boolean(prefs.expAltLauncher && prefs.expAltLauncherForMenus !== false)}
        lang={lang}
        onChangeConfig={(updater) =>
          setPrefs((prev) => ({
            ...prev,
            wheelConfig: updater(prev.wheelConfig ?? DEFAULT_WHEEL_CONFIG),
          }))
        }
        onChangeMenuStyle={(wheelMenuStyle) => {
          setPrefs((prev) => ({...prev, wheelMenuStyle}));
        }}
        onChangeMainWheelItems={(mainWheelItems) => {
          setPrefs((prev) => ({...prev, mainWheelItems}));
        }}
        onClose={() => {
          setCustomizeModal((s) => ({...s, open: false}));
          window.scrollTo({top: 0});
        }}
        onShowToast={showToast}
      />
      </Suspense>
      )}

      {showFileActions && (
      <Suspense fallback={null}>
      <FileActionsModal
        open={showFileActions}
        files={files}
        lang={lang}
        onClose={() => setShowFileActions(false)}
        onPreviewFile={(f) => handleOpenSourcePreview(f)}
        onShareSources={handleShareSources}
        onSaveSources={handleSaveSources}
        onOpenBatchRename={() => openToolMode('tools', {tool: 'BATCH_RENAME'})}
        onCreateZip={() => openToolMode('tools', {tool: 'ZIP_CREATE'})}
        onOpenHashReport={() => openToolMode('tools', {tool: 'FILE_HASH_INFO'})}
        onClearFiles={clearFiles}
        onSortQueue={handleSortQueue}
        onAutoNumberQueue={handleAutoNumberQueue}
        showSecurityShield={Boolean(prefs.expSecurityShieldBadges)}
        onShowToast={showToast}
      />
      </Suspense>
      )}

      <JobOverlay
        job={job}
        lang={lang}
        floatingDefault={effectiveJobFloating}
        canSwitchToCapsule={!effectiveJobFloating}
        onSwitchToCapsule={() => setJobDisplayOverride('capsule')}
        canSwitchToBottomBar={effectiveJobFloating && toolMode === 'web' && !activeVideoStudioJob}
        onSwitchToBottomBar={() => setJobDisplayOverride('bar')}
        detailedMetrics={Boolean(prefs.expJobDetailedMetrics)}
        detailLevel={prefs.expJobDetailLevel}
        technicalUnlocked={Boolean(prefs.devJobTechnicalMode)}
        collapseSignal={collapseJobSignal}
        expandSignal={expandJobSignal}
        paused={jobPaused}
        downloadReadyNotice={downloadReadyNotice}
        linkFailedNotice={webLinkFailedNotice}
        hideLinkFailNotice={toolMode === 'web' && Boolean(linkDownloadError)}
        bottomRaised={
          !toolMode &&
          !isLandscapeFixedWheel &&
          (isSimpleMode || prefs.showQuickWheel === false || tab !== 'settings')
        }
        onChangeDetailLevel={(lvl) =>
          setPrefs((p) => {
            const safeLvl =
              lvl === 'technical' && !p.devJobTechnicalMode ? 'detailed' : lvl;
            return {
              ...p,
              jobDetailLevel: safeLvl,
              expJobDetailLevel: safeLvl,
              jobDetailedMetrics: safeLvl !== 'standard',
              expJobDetailedMetrics: safeLvl !== 'standard',
            };
          })
        }
        onExpandedChange={setJobOverlayExpanded}
        onCancel={handleCancelJob}
        onTogglePause={
          activeLinkJobRequestRef.current || jobPaused ? handleTogglePauseJob : undefined
        }
        onOpenDownloadResult={openDownloadNoticeResult}
        onNavigateToErrorDetails={() => {
          setWebLinkFailedNotice(null);
          if (toolModeRef.current !== 'web') {
            openToolMode('web');
          }
          window.setTimeout(() => {
            const el = document.getElementById('morph-link-error-card');
            if (el) {
              el.scrollIntoView({behavior: 'smooth', block: 'center'});
            }
          }, 80);
        }}
        onDismissTerminal={() => {
          setDownloadReadyNotice(null);
          setWebLinkFailedNotice(null);
          setJob((cur) => (cur.status === 'cancelled' ? {status: 'idle'} : cur));
        }}
      />
      <OfflineBanner lang={lang} />

      {/* Manage Tools / Morph Engine Modal */}
      {showManageTools && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('ManageTools', lang)}
          className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 px-safe backdrop-blur-sm sm:items-center sm:pt-[max(1rem,var(--morph-safe-top))] sm:pb-[max(1rem,var(--morph-safe-bottom))] sm:pl-[max(1rem,var(--morph-safe-left))] sm:pr-[max(1rem,var(--morph-safe-right))]"
          onClick={() => setShowManageTools(false)}
        >
          <div
            className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-[var(--line)] bg-[var(--surface)] p-5 pt-3 pb-[calc(var(--morph-safe-bottom)+1.25rem)] shadow-2xl sm:rounded-3xl sm:pt-5 sm:pb-[max(1.25rem,var(--morph-safe-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--line)] sm:hidden" aria-hidden="true" />
            <div className="flex items-start justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--muted)]">
                  {t('MorphEngine', lang)}
                </p>
                <h3 className="mt-1 text-xl font-extrabold text-[var(--ink)]">{t('ManageTools', lang)}</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowManageTools(false)}
                aria-label={t('Close', lang)}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2.5 text-xs leading-relaxed text-[var(--muted)]">{t('EngineModalDesc', lang)}</p>

            <div className="mt-4 space-y-2.5">
              <div className="flex items-start gap-3 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3.5">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]" />
                <div>
                  <p className="text-xs font-bold text-[var(--ink)]">{t('EngineOnDevice', lang)}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[var(--muted)]">{t('EngineOnDeviceList', lang)}</p>
                </div>
              </div>

              <div className="flex items-start gap-3 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3.5">
                <Cloud className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]" />
                <div>
                  <p className="text-xs font-bold text-[var(--ink)]">{t('EngineServerTitle', lang)}</p>
                  <p className="mt-0.5 text-xs text-[var(--muted)]">
                    {serverReady ? t('EngineServerReady', lang) : t('EngineServerUnset', lang)}
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-5 flex items-stretch gap-2.5">
              {updateInfo?.hasUpdate ? (
                <button
                  type="button"
                  onClick={handleApplyUpdate}
                  className="flex min-h-[46px] min-w-0 flex-1 items-center justify-center gap-2 rounded-2xl border border-[var(--accent)]/40 bg-[var(--accent)]/15 px-3.5 py-2 text-center text-xs font-semibold leading-tight text-[var(--ink)] hover:border-[var(--accent)]"
                >
                  {apkReadyOnDevice || isUpdateApkDownloaded(updateInfo) ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                  ) : (
                    <Download className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                  )}
                  <span>
                    {apkReadyOnDevice || isUpdateApkDownloaded(updateInfo)
                      ? t('InstallUpdate', lang)
                      : t('DownloadUpdate', lang)}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleCheckUpdate}
                  disabled={checkingUpdate}
                  className="flex min-h-[46px] min-w-0 flex-1 items-center justify-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2 text-center text-xs font-semibold leading-tight text-[var(--ink)] hover:border-[var(--accent)] disabled:opacity-70"
                >
                  <RefreshCw className={`h-4 w-4 shrink-0 text-[var(--accent)] ${checkingUpdate ? 'animate-spin' : ''}`} />
                  <span>{checkingUpdate ? t('CheckingUpdates', lang) : t('CheckUpdates', lang)}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowManageTools(false)}
                className="morph-accent-btn min-h-[46px] shrink-0 rounded-2xl px-6 text-xs font-semibold"
              >
                {t('Done', lang)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Universal Source File Preview Modal (Image, PDF, Video, Audio, Document) */}
      {previewTarget && previewTarget.kind === 'pdf' && sourcePreviewUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={previewTarget.name}
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/85 px-safe pt-safe pb-safe backdrop-blur-sm sm:pt-[max(1rem,var(--morph-safe-top))] sm:pb-[max(1rem,var(--morph-safe-bottom))] sm:pl-[max(1rem,var(--morph-safe-left))] sm:pr-[max(1rem,var(--morph-safe-right))]"
          onClick={closeSourcePreview}
        >
          <div
            className="flex h-full w-full max-w-4xl flex-col overflow-hidden bg-[var(--surface)] shadow-2xl sm:h-[92dvh] sm:rounded-3xl sm:border sm:border-[var(--line)]"
            onClick={(e) => e.stopPropagation()}
          >
            <Suspense fallback={LazyScreenFallback}>
            <PdfCanvasViewer
              file={previewTarget.file}
              url={sourcePreviewUrl}
              fileName={previewTarget.name}
              lang={lang}
              fullScreen={true}
              onClose={closeSourcePreview}
              onOpenInStudio={() => {
                const f = previewTarget.file;
                closeSourcePreview();
                setPdfArchiveModal({open: true, tab: 'pdf_organize', initialPdfFile: f});
              }}
              onExportAnnotatedPdf={(blob, newName) => {
                void handleProExportBlobs(
                  [{blob, name: newName}],
                  lang === 'tr' ? 'PDF Not & İşaretleme' : 'Annotated PDF'
                );
              }}
            />
            </Suspense>
          </div>
        </div>
      )}

      {previewTarget && previewTarget.kind !== 'pdf' && (sourcePreviewUrl || sourcePreviewText !== null) && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={previewTarget.name}
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 pl-[calc(var(--morph-safe-left)+0.75rem)] pr-[calc(var(--morph-safe-right)+0.75rem)] pt-[calc(var(--morph-safe-top)+0.75rem)] pb-[calc(var(--morph-safe-bottom)+0.75rem)] backdrop-blur-sm sm:pt-[max(1rem,var(--morph-safe-top))] sm:pb-[max(1rem,var(--morph-safe-bottom))] sm:pl-[max(1rem,var(--morph-safe-left))] sm:pr-[max(1rem,var(--morph-safe-right))]"
          onClick={closeSourcePreview}
        >
          <div
            className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--line)] px-4 py-2.5 sm:py-3">
              <p className="truncate text-sm font-bold text-[var(--ink)]">{previewTarget.name}</p>
              <button
                type="button"
                onClick={closeSourcePreview}
                aria-label={t('Close', lang)}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-black/40 p-3 sm:p-4">
              {sourcePreviewText !== null ? (
                <pre className="max-h-full w-full overflow-auto rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3.5 text-xs leading-relaxed whitespace-pre-wrap text-[var(--ink)]">
                  {sourcePreviewText}
                </pre>
              ) : previewTarget.kind === 'video' && sourcePreviewUrl ? (
                <div className="relative flex max-h-full max-w-full items-center justify-center">
                  <video
                    src={sourcePreviewUrl}
                    controls
                    autoPlay
                    playsInline
                    preload="metadata"
                    onError={() => setSourceVideoError(true)}
                    className="max-h-full max-w-full rounded-xl bg-black"
                  />
                  {sourceVideoError && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-xl bg-black/85 p-5 text-center backdrop-blur-sm">
                      <p className="max-w-xs text-xs font-semibold leading-relaxed text-white/90">
                        {lang === 'tr'
                          ? 'Bu büyük/yüksek bit hızlı video önizlemede çözülemedi.'
                          : 'This large/high-bitrate video could not be decoded in preview.'}
                      </p>
                      <p className="max-w-xs text-[11px] text-white/65">
                        {lang === 'tr'
                          ? 'Video Düzenleyicide açıp Proxy oluşturabilir veya doğrudan dönüştürebilirsiniz.'
                          : 'Open it in Video Editor to create a Proxy or convert it directly.'}
                      </p>
                    </div>
                  )}
                </div>
              ) : previewTarget.kind === 'audio' && sourcePreviewUrl ? (
                <div className="w-full max-w-md rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6">
                  <p className="mb-4 truncate text-center text-sm font-semibold text-[var(--ink)]">
                    {previewTarget.name}
                  </p>
                  <audio src={sourcePreviewUrl} controls autoPlay className="w-full" />
                </div>
              ) : sourcePreviewUrl ? (
                <img
                  src={sourcePreviewUrl}
                  alt={previewTarget.name}
                  className="max-h-full max-w-full rounded-xl object-contain"
                />
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* Interactive Download Complete Notification (slim compact pill, tap to open ResultView) */}
      {downloadReadyNotice && !downloadReadyNotice.wasExpanded && (() => {
        const firstItem = downloadReadyNotice.result.items[0];
        const fileName = firstItem?.name || (lang === 'tr' ? 'İndirilen dosya' : 'Downloaded file');
        const sizeLabel = firstItem && firstItem.size > 0 ? formatBytes(firstItem.size) : '';
        const isOnLibrary = tab === 'library' && !toolMode;
        const detailText = downloadReadyNotice.subtitle
          ? `${fileName} · ${downloadReadyNotice.subtitle}`
          : downloadReadyNotice.folderName
            ? `${fileName} → ${downloadReadyNotice.folderName}`
            : isOnLibrary
              ? lang === 'tr'
                ? `${fileName} · Kitaplıkta`
                : `${fileName} · In Library`
              : fileName;
        return (
          <div
            role="status"
            aria-live="polite"
            className="fixed top-[calc(var(--morph-safe-top)+0.55rem)] left-1/2 z-[94] flex w-max max-w-[min(90vw,21rem)] -translate-x-1/2 items-center gap-1 rounded-full border border-emerald-500/45 bg-[var(--surface)]/95 py-1 pl-1.5 pr-1 text-[var(--ink)] shadow-[0_8px_22px_rgba(15,23,42,0.16)] backdrop-blur-xl dark:shadow-[0_10px_26px_rgba(0,0,0,0.48)]"
          >
            <button
              type="button"
              onClick={openDownloadNoticeResult}
              className="flex min-h-[34px] min-w-0 flex-1 items-center gap-2 rounded-full pl-0.5 pr-1 text-left transition-colors hover:bg-[var(--inset)]/70 active:scale-[0.98]"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-emerald-500/40 bg-emerald-500/14 text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0 flex-1 leading-tight">
                <div className="flex items-baseline gap-1">
                  <span className="whitespace-nowrap text-[11px] font-extrabold text-[var(--ink)]">
                    {lang === 'tr' ? 'İndirme bitti' : 'Download done'}
                  </span>
                  {sizeLabel && (
                    <span className="font-mono-num whitespace-nowrap text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                      · {sizeLabel}
                    </span>
                  )}
                </div>
                <p className="max-w-[10.5rem] truncate text-[10px] font-medium text-[var(--muted)] sm:max-w-[12.5rem]">
                  {detailText}
                </p>
              </div>
              <span className="inline-flex h-6 shrink-0 items-center gap-0.5 rounded-full border border-emerald-500/40 bg-emerald-500/14 px-2 text-[10.5px] font-extrabold whitespace-nowrap text-emerald-700 dark:text-emerald-300">
                <span>{lang === 'tr' ? 'Aç' : 'Open'}</span>
                <ArrowUpRight className="h-3 w-3 shrink-0" />
              </span>
            </button>
            <button
              type="button"
              onClick={() => setDownloadReadyNotice(null)}
              aria-label={t('Close', lang)}
              title={t('Close', lang)}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--muted)] transition-colors hover:bg-[var(--inset)] hover:text-[var(--ink)] active:scale-90"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })()}

      {/* Top-Center Semantic Toast (never collides with Quick Wheel, Bottom Nav, or Video Editor) */}
      {toast && (() => {
        const lower = toast.toLowerCase();
        const isError =
          lower.includes('hata') ||
          lower.includes('başarısız') ||
          lower.includes('error') ||
          lower.includes('failed') ||
          lower.includes('indirilemedi') ||
          lower.includes('uygun değil') ||
          lower.includes('not available') ||
          lower.includes('sınırı') ||
          lower.includes('limit');
        const isSuccess =
          !isError &&
          (lower.includes('kaydedildi') ||
            lower.includes('saved') ||
            lower.includes('kopyalandı') ||
            lower.includes('copied') ||
            lower.includes('temizlendi') ||
            lower.includes('cleared') ||
            lower.includes('güncel') ||
            lower.includes('up to date') ||
            lower.includes('güncellendi') ||
            lower.includes('updated') ||
            lower.includes('etkin') ||
            lower.includes('enabled') ||
            lower.includes('sıralandı') ||
            lower.includes('sorted') ||
            lower.includes('kapatıldı'));
        const hasTopDownloadBanner = Boolean(downloadReadyNotice && !downloadReadyNotice.wasExpanded);
        return (
          <div
            role="status"
            aria-live="polite"
            className={`pointer-events-none fixed ${
              hasTopDownloadBanner
                ? 'top-[calc(var(--morph-safe-top)+4.25rem)]'
                : 'top-[calc(var(--morph-safe-top)+3.75rem)]'
            } left-1/2 z-[90] flex w-max max-w-[min(92vw,28rem)] -translate-x-1/2 items-center gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-semibold leading-snug shadow-2xl backdrop-blur-md ${
              isError
                ? 'border-[var(--danger)]/50 bg-[var(--surface)]/95 text-[var(--ink)]'
                : isSuccess
                  ? 'border-emerald-500/45 bg-[var(--surface)]/95 text-[var(--ink)]'
                  : 'border-[var(--line)] bg-[var(--surface)]/95 text-[var(--ink)]'
            }`}
          >
            {isError ? (
              <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--danger)]" />
            ) : isSuccess ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
            ) : (
              <Info className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
            )}
            <span className="min-w-0 text-left">{toast}</span>
          </div>
        );
      })()}

      {/* Pro Studio Modals (Items 9-19) */}
      {audioStudioModal.open && (
      <Suspense fallback={null}>
      <AudioProStudio
        open={audioStudioModal.open}
        lang={lang}
        prefs={prefs}
        initialFile={audioStudioModal.file}
        initialTab={audioStudioModal.tab}
        onClose={() => setAudioStudioModal((p) => ({...p, open: false}))}
        onExportBlob={(blob, fileName, toolLabel) => {
          void handleProExportBlobs([{blob, name: fileName}], toolLabel);
        }}
      />
      </Suspense>
      )}

      {imageProModal.open && (
      <Suspense fallback={null}>
      <ImageProStudioModal
        open={imageProModal.open}
        lang={lang}
        prefs={prefs}
        initialFile={imageProModal.file}
        initialTab={imageProModal.tab}
        onClose={() => setImageProModal((p) => ({...p, open: false}))}
        onExportBlob={(blob, fileName, toolLabel) => {
          void handleProExportBlobs([{blob, name: fileName}], toolLabel);
        }}
        onExportBlobs={(outputs, toolLabel) => {
          void handleProExportBlobs(outputs, toolLabel);
        }}
        onShowToast={showToast}
      />
      </Suspense>
      )}

      {pdfArchiveModal.open && (
      <Suspense fallback={null}>
      <PdfAndArchiveProModal
        open={pdfArchiveModal.open}
        lang={lang}
        initialTab={pdfArchiveModal.tab}
        initialZipFile={pdfArchiveModal.initialZipFile ?? null}
        initialPdfFile={pdfArchiveModal.initialPdfFile ?? null}
        studioFiles={files}
        onClose={() => setPdfArchiveModal((p) => ({...p, open: false}))}
        onExportBlobs={(outputs, toolLabel) => {
          void handleProExportBlobs(outputs, toolLabel);
        }}
        onShowToast={showToast}
      />
      </Suspense>
      )}

      {qrStudioOpen && (
      <Suspense fallback={null}>
      <QrStudioModal
        open={qrStudioOpen}
        lang={lang}
        defaultEcc={prefs.qrDefaultEcc ?? 'M'}
        showSecurityShield={Boolean(prefs.expSecurityShieldBadges)}
        studioImages={files.filter((f) => f.kind === 'image')}
        onClose={() => setQrStudioOpen(false)}
        onExportBlob={async (blob, name, mime, tool) => {
          const item: ExportItem = {
            id: `qr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            name,
            mime,
            size: blob.size,
            createdAt: Date.now(),
            tool,
            blob,
          };
          try {
            await saveExportItems([item]);
            setLibrary((prev) => [item, ...prev]);
          } catch {
            // Best-effort library save
          }
          await saveOrDownloadBlob(blob, name, true);
        }}
        onAddFileToStudio={(file) => {
          addFiles([file]);
          setQrStudioOpen(false);
          setTab('studio');
          showToast(lang === 'tr' ? 'QR görseli Stüdyo kuyruğuna eklendi.' : 'QR image added to Studio queue.');
        }}
        onOpenInDownloader={(url) => {
          setQrStudioOpen(false);
          setInitialLinkUrl(url);
          clearTerminalJobState();
          openToolMode('web');
        }}
        onShowToast={showToast}
      />
      </Suspense>
      )}

      {docViewerModal.open && (
      <Suspense fallback={null}>
      <DocumentViewerModal
        open={docViewerModal.open}
        file={docViewerModal.file}
        fileName={docViewerModal.name}
        fileSize={docViewerModal.size}
        mime={docViewerModal.mime}
        lang={lang}
        onClose={() => setDocViewerModal((p) => ({...p, open: false}))}
        onSaveEditedBlob={(blob, newName) => {
          void handleProExportBlobs(
            [{blob, name: newName}],
            lang === 'tr' ? 'Belge Düzenleyici' : 'Document Editor'
          );
          setDocViewerModal((p) => ({...p, open: false}));
        }}
        onOpenMorphInVideoEditor={async (blob, name) => {
          try {
            const f =
              blob instanceof File
                ? blob
                : new File([blob], name, {type: 'application/octet-stream'});
            const imported = await importMorphPackage(f);
            const videoFile = imported.sourceVideoBlob
              ? new File(
                  [imported.sourceVideoBlob],
                  imported.project.mediaAssets?.[0]?.name || `${imported.project.projectName || 'project'}.mp4`,
                  {type: imported.sourceVideoBlob.type || 'video/mp4'}
                )
              : new File(
                  [new Blob([], {type: 'video/mp4'})],
                  `${imported.project.projectName || 'project'}.mp4`,
                  {type: 'video/mp4'}
                );
            clearFiles();
            addFiles([videoFile]);
            setImportedMorphProject(imported.project);
            setDocViewerModal((p) => ({...p, open: false}));
            setJob({status: 'idle'});
            const studioDef = SERVER_TOOLS.find((s) => s.id === 'video_studio') ?? null;
            if (studioDef) {
              openToolMode('tools', {serverTool: studioDef});
            }
            showToast(
              lang === 'tr'
                ? `"${imported.project.projectName}" Video Düzenleyici'de açıldı`
                : `Opened "${imported.project.projectName}" in Video Editor`
            );
          } catch (err) {
            showToast(err instanceof Error ? err.message : t('ProcessFailed', lang));
          }
        }}
        onShowToast={showToast}
      />
      </Suspense>
      )}

      {/* Experimental Termux-Style Morph Terminal */}
      {prefs.expTerminal && showTerminal && (
        <Suspense fallback={null}>
        <MorphTerminalModal
          open={showTerminal}
          onClose={() => setShowTerminal(false)}
          ctx={{
            lang,
            prefs,
            isDark,
            files,
            libraryCount: library.length,
            libraryItems: library,
            onChangePrefs: (updater) => setPrefs(updater),
            onNavigate: (dest) => {
              clearTerminalJobState();
              if (dest === 'studio') {
                resetNavigationFlow();
                setTab('studio');
              } else if (dest === 'library') {
                resetNavigationFlow();
                setTab('library');
              } else if (dest === 'settings') {
                resetNavigationFlow();
                setSettingsCategory('appearance');
                setTab('settings');
              } else if (dest === 'video') {
                const videoStudioDef = SERVER_TOOLS.find((s) => s.id === 'video_studio') ?? null;
                if (videoStudioDef) {
                  openToolMode('tools', {serverTool: videoStudioDef});
                }
              } else if (dest === 'download') {
                openToolMode('web');
              } else if (dest === 'convert') {
                openToolMode('convert');
              } else if (dest === 'wheel') {
                setWheelKind('main');
              }
            },
            onOpenLocalTool: (toolId) => {
              clearTerminalJobState();
              openToolMode('tools', {tool: toolId});
            },
            onOpenServerTool: (serverId) => {
              const srv = SERVER_TOOLS.find((s) => s.id === serverId);
              if (srv) {
                clearTerminalJobState();
                openToolMode('tools', {serverTool: srv});
              }
            },
            onRunLink: (url, format, extraOptions) => {
              void handleRunLink(url, {
                format,
                engine: prefs.downloadEngine ?? 'builtin',
                ...(extraOptions ?? {}),
              });
            },
            onOpenAudioStudio: (tab) => {
              const f = files.find((x) => x.kind === 'audio' || x.kind === 'video')?.file ?? null;
              setAudioStudioModal({open: true, tab: tab ?? 'waveform', file: f});
            },
            onOpenImagePro: (tab) => {
              const f = files.find((x) => x.kind === 'image')?.file ?? null;
              setImageProModal({open: true, tab: tab ?? 'compare', file: f});
            },
            onOpenPdfArchivePro: (tab) => {
              setPdfArchiveModal({open: true, tab: tab ?? 'pdf_organize'});
            },
            onExportBlobs: (outputs, toolLabel) => {
              void handleProExportBlobs(outputs, toolLabel);
            },
            onDeleteLibraryIds: (ids) => {
              void handleDeleteExportBatch(ids);
            },
            onChainLastResult: () => {
              if (job.status === 'done') {
                return handleChainExportItems(job.result.items, 'studio');
              }
              if (library.length > 0) {
                return handleChainExportItems([library[0]], 'studio');
              }
              return false;
            },
            onShowToast: showToast,
          }}
        />
        </Suspense>
      )}
      {/* [UX-01] Global Search Overlay (Experimental, default off) */}
      {prefs.expGlobalSearch && !isSimpleMode && showGlobalSearch && (
        <Suspense fallback={null}>
          <LazyGlobalSearchOverlay
            open={showGlobalSearch}
            lang={lang}
            entries={globalSearchEntries}
            onClose={() => setShowGlobalSearch(false)}
            onSelect={(hit) => {
              if (hit.id === 'studio:design') {
                setShowDesignStudio(true);
              } else if (hit.id === 'studio:spreadsheet') {
                setShowSpreadsheetStudio(true);
              } else if (hit.id === 'conv:subtitles') {
                setMediaConverterModal({open: true, tab: 'subtitles'});
              } else if (hit.id === 'conv:data') {
                setMediaConverterModal({open: true, tab: 'data'});
              } else if (hit.id === 'conv:audio') {
                setMediaConverterModal({open: true, tab: 'audio'});
              } else if (hit.id === 'conv:lossless') {
                setMediaConverterModal({open: true, tab: 'lossless'});
              } else if (hit.id === 'nav:library') {
                setTab('library');
              } else if (hit.id === 'nav:settings') {
                setTab('settings');
              } else if (hit.id === 'nav:web') {
                openToolMode('web');
              } else if (hit.id === 'nav:pdf_pro') {
                setPdfArchiveModal({open: true, tab: 'pdf_organize'});
              } else if (hit.kind === 'library') {
                setTab('library');
              } else if (hit.kind === 'setting') {
                setTab('settings');
              }
            }}
          />
        </Suspense>
      )}

      {/* [DS-01..07] Isolated Lazy Design Studio Modal */}
      {showDesignStudio && (
        <Suspense fallback={null}>
          <LazyDesignStudioModal
            open={showDesignStudio}
            lang={lang}
            onClose={() => setShowDesignStudio(false)}
            onExportFile={(blob, name, label) => {
              void handleProExportBlobs([{blob, name}], label);
              setShowDesignStudio(false);
            }}
          />
        </Suspense>
      )}

      {/* [OF-02] Isolated Lazy Spreadsheet Editor Modal */}
      {showSpreadsheetStudio && (
        <Suspense fallback={null}>
          <LazySpreadsheetEditorModal
            open={showSpreadsheetStudio}
            lang={lang}
            onClose={() => setShowSpreadsheetStudio(false)}
            onSaveExport={(blob, name) => {
              void handleProExportBlobs([{blob, name}], lang === 'tr' ? 'Tablo Düzenleyici' : 'Spreadsheet');
              setShowSpreadsheetStudio(false);
            }}
          />
        </Suspense>
      )}

      {/* [CV-01/02/04/08 & N-01/02] Isolated Lazy Media & Data Converters Drawer */}
      {mediaConverterModal.open && (
        <Suspense fallback={null}>
          <LazyMediaConvertersDrawer
            open={mediaConverterModal.open}
            lang={lang}
            initialTab={mediaConverterModal.tab}
            showDualSubtitleMerger={Boolean(prefs.expDualSubtitleMerger)}
            onExportBlob={(blob, name) => {
              void handleProExportBlobs([{blob, name}], lang === 'tr' ? 'Medya & Veri Dönüştürücü' : 'Media & Data Converter');
            }}
            onToast={showToast}
            onClose={() => setMediaConverterModal((prev) => ({...prev, open: false}))}
          />
        </Suspense>
      )}

      {/* [N-10] Lightweight Work-In-Progress Draft Recovery Banner (only visible when an unsaved draft exists) */}
      {pendingWorkDraft && !docViewerModal.open && (
        <div
          role="status"
          className="fixed bottom-[calc(4.75rem+var(--morph-safe-bottom))] left-1/2 z-[72] flex w-[min(94vw,26rem)] -translate-x-1/2 items-center justify-between gap-2 rounded-2xl border border-[var(--accent)]/45 bg-[var(--surface)]/95 px-3 py-2 text-xs shadow-xl backdrop-blur-md"
        >
          <div className="min-w-0 flex-1">
            <p className="truncate font-extrabold text-[var(--ink)]">
              {lang === 'tr' ? 'Kaldığın Yerden Devam Et' : 'Resume Unsaved Draft'}
            </p>
            <p className="truncate text-[10.5px] text-[var(--muted)]">{pendingWorkDraft.title}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              const draft = pendingWorkDraft;
              setPendingWorkDraft(null);
              if (draft.kind === 'document') {
                const name = draft.fileName || draft.title || 'taslak.txt';
                const restoredBlob = new Blob([draft.content], {type: 'text/plain;charset=utf-8'});
                setDocViewerModal({
                  open: true,
                  file: restoredBlob,
                  name,
                  size: restoredBlob.size,
                  mime: 'text/plain',
                });
              } else {
                setMediaConverterModal({open: true, tab: 'subtitles'});
              }
            }}
            className="morph-accent-btn shrink-0 rounded-xl px-2.5 py-1.5 text-[11px] font-bold"
          >
            {lang === 'tr' ? 'Aç' : 'Resume'}
          </button>
          <button
            type="button"
            onClick={() => {
              clearWorkDraft();
              setPendingWorkDraft(null);
            }}
            aria-label={lang === 'tr' ? 'Taslağı Sil' : 'Dismiss Draft'}
            className="shrink-0 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2 py-1.5 text-[11px] font-bold text-[var(--muted)] hover:text-[var(--ink)]"
          >
            {lang === 'tr' ? 'Sil' : 'Dismiss'}
          </button>
        </div>
      )}

      {/* [SUNSET] Global 5-fail 30-second lockout overlay */}
      <AdminSunsetLockoutOverlay lang={lang} />
    </div>
  );
}
