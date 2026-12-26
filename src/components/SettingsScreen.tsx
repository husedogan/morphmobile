import React, {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  ArrowLeft,
  ArrowUp,
  BarChart3,
  Bell,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Clock,
  Cloud,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Film,
  FlaskConical,
  FolderCheck,
  FolderOpen,
  Gauge,
  GitBranch,
  HardDrive,
  Heart,
  Image as ImageIcon,
  Info,
  KeyRound,
  Layers,
  ListChecks,
  Lock,
  Monitor,
  MonitorSmartphone,
  Moon,
  Music,
  Palette,
  PanelBottom,
  Play,
  Radar,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Sun,
  Terminal,
  Trash2,
  Upload,
  Volume2,
  Wand2,
  Wifi,
  Wrench,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import {Lang, t} from '../data/i18n';
import {
  CornerStylePref,
  DOWNLOAD_SHIELD_MODULES,
  DownloadEngineId,
  isDownloadShieldOn,
  EXP_TAB_TRANSITIONS,
  ExpJobDetailLevel,
  ExpLauncherLabelMode,
  ExpLauncherStyle,
  ExpLauncherTextSize,
  ExpTabTransitionPref,
  ExportItem,
  Prefs,
  ScreenOrientationPref,
  UiScalePref,
  UI_SOUND_PROFILES,
  UiSoundProfilePref,
  VideoQualityPref,
  WHEEL_BURN_STYLES,
  WHEEL_INNER_STYLES,
  WHEEL_MENU_STYLES,
  WHEEL_OUTER_SHAPES,
  WHEEL_SPIN_MODES,
  WheelBurnStylePref,
  WheelIconStylePref,
  WheelInnerStylePref,
  WheelMenuStylePref,
  WheelSidePref,
  WheelSpinModePref,
  WheelSpinTriggerPref,
  detectFileKind,
  PREF_BOOL_KEYS,
  computeDeviceOptimalUiScale,
  formatBytes,
  getWheelModeForKind,
} from '../data/models';
import {DEFAULT_PREFS} from '../engine/libraryDb';
import {
  exportSafePrefsForBackup,
  summarizeImportedPrefsPatch,
  validateImportedAutoCategoryRules,
  validateImportedLibraryFolders,
  validateImportedPinnedTools,
  validateImportedPipelines,
} from '../engine/prefsBackup';
import {previewUiTouchSound} from './ExperimentalFxLayer';
import {MorphTabBar} from './MorphTabBar';
import {
  EXP_LAUNCHER_LABEL_MODES,
  EXP_LAUNCHER_STYLES,
  LauncherDesc,
  LauncherLabel,
  resolveLauncherLabelPrefs,
} from './ExperimentalToolLauncher';
import {THEME_PRESETS, getAccentButtonAppearance, getPreset} from '../data/themes';
import {
  DIAGNOSTICS_UPDATED_EVENT,
  DownloadDiagnosticReport,
  clearDiagnosticReports,
  copyDiagnosticText,
  formatDiagnosticSummaryBundle,
  loadDiagnosticReports,
  shareDiagnosticText,
} from '../engine/downloadDiagnostics';
import {
  APP_VERSION,
  GITHUB_REPO_URL,
  GithubUpdateInfo,
  UpdateDownloadProgress,
  getVersionChannel,
  isUpdateApkDownloaded,
  normalizeMorphRepoUrl,
} from '../engine/githubUpdater';
import {
  MorphPdfCoreOfflineStatus,
  deleteMorphPdfCoreOffline,
  downloadMorphPdfCoreOffline,
  getMorphPdfCoreOfflineStatus,
} from '../engine/morphPdfCoreBridge';
import {
  EngineCardInfo,
  MorphNetworkStatus,
  applyScreenOrientationPref,
  getAllEnginesStatus,
  getCachedEnginesStatusSync,
  getLiveNetworkStatus,
  installOrUpdateEngineModule,
  runEngineSelfTest,
} from '../engine/morphEnginesBridge';
import {testDebridConnection} from '../engine/linkDownloader';
import type {DebridAccountStatus, DebridProviderId} from '../engine/mediaUrlResolver';
import {
  AppPermissionState,
  AppPermissionsSummary,
  checkAppPermissions,
  ensureStoragePermission,
  isNativeApp,
  requestAllAppPermissions,
  saveOrDownloadBlob,
} from '../engine/nativeBridge';
import {
  loadAutoCategoryRules,
  loadLibraryFolders,
  loadPinnedTools,
  loadPipelines,
  saveAutoCategoryRules,
  saveLibraryFolders,
  savePinnedTools,
  savePipelines,
} from '../engine/workspaceProStore';
import {deleteNleProjectIdb, listNleProjectsIdb} from '../engine/projectStorage';
import {AdminSunsetVaultModal} from './AdminSunsetVault'; // [SUNSET]
import {
  bumpSunsetGeneration,
  readSunsetLockoutState,
  recordSunsetFailedAttempt,
  resetSunsetFailedAttempts,
  verifySunsetDynamic16Code,
} from '../engine/adminSunsetGate'; // [SUNSET]
import {PWAInstallButton} from './PWAInstallButton';
import {WheelActionItem, WheelMenu, renderWheelMenuStylePreviewSvg} from './WheelMenu';
import {
  WheelPolygonBorder,
  getWheelOuterShapeGeometry,
  normalizeWheelOuterShape,
  renderWheelInnerCoreSvg,
  renderWheelOuterOutlineSvg,
  resolveAutoWheelInnerCore,
} from './wheelShapeGeometry';
const AdminPanel = React.lazy(() =>
  import('./AdminPanel').then((mod) => ({default: mod.AdminPanel}))
);
const SystemGuideFaqPanel = React.lazy(() =>
  import('./SystemGuideFaqPanel').then((mod) => ({default: mod.SystemGuideFaqPanel}))
);
const LocalAiModelsPanel = React.lazy(() =>
  import('./LocalAiModelsPanel').then((mod) => ({default: mod.LocalAiModelsPanel}))
);
import {
  SettingsAccordionCard,
  SettingsDownloadsExtra,
  SettingsProTab,
  SettingsStudioLayoutCard,
} from './SettingsProTab';

interface SettingsSearchItem {
  id: string;
  tab: SettingsCategory;
  tabLabelTr: string;
  tabLabelEn: string;
  titleTr: string;
  titleEn: string;
  keywordsTr: string;
  keywordsEn: string;
  accordionKey?: string;
}

function normalizeSearchTr(raw: string): string {
  return raw
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLowerCase()
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .trim();
}

export type SettingsCategory =
  | 'appearance'
  | 'studio'
  | 'downloads'
  | 'permissions'
  | 'storage'
  | 'experimental'
  | 'admin'
  | 'system';

interface SettingsScreenProps {
  prefs: Prefs;
  isDark: boolean;
  serverStatus: string;
  updateInfo: GithubUpdateInfo | null;
  checkingUpdate: boolean;
  updateDownload?: UpdateDownloadProgress | null;
  apkReadyOnDevice?: boolean;
  initialCategory?: SettingsCategory;
  onChangePrefs: (updater: (prev: Prefs) => Prefs) => void;
  onTestServer: () => void;
  onCheckUpdate: () => void;
  onApplyUpdate: () => void;
  libraryCount?: number;
  libraryBytes?: number;
  libraryItems?: ExportItem[];
  onClearLibrary?: () => void | Promise<void>;
  onDeleteLibraryItems?: (ids: string[]) => void | Promise<void>;
  onOpenWheelCustomize?: () => void;
  onOpenMainWheelCustomize?: () => void;
  onPinnedChanged?: () => void;
  onShowToast?: (msg: string) => void;
  onBack?: () => void;
  onModalCountChange?: (count: number) => void;
  closeSignal?: number;
}

const OrientationLockIcon: React.FC<{mode: ScreenOrientationPref; className?: string}> = ({
  mode,
  className = 'h-5 w-5',
}) => {
  if (mode === 'auto') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        {/* Tilted mobile phone */}
        <g transform="rotate(-28 12 12)">
          <rect
            x="8.25"
            y="5.25"
            width="7.5"
            height="13.5"
            rx="1.6"
            stroke="currentColor"
            strokeWidth="1.75"
          />
          <line x1="11" y1="16.6" x2="13" y2="16.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </g>
        {/* Top-right curved auto-rotate arrow */}
        <path
          d="M15.8 3.6 A8.6 8.6 0 0 1 20.6 10.4"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        <path
          d="M18.6 9.3 L20.6 10.6 L21.7 8.4"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Bottom-left curved auto-rotate arrow */}
        <path
          d="M8.2 20.4 A8.6 8.6 0 0 1 3.4 13.6"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        <path
          d="M5.4 14.7 L3.4 13.4 L2.3 15.6"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (mode === 'portrait') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <rect
          x="6.75"
          y="2.75"
          width="10.5"
          height="18.5"
          rx="2.2"
          stroke="currentColor"
          strokeWidth="1.8"
        />
        <line x1="10.5" y1="18.6" x2="13.5" y2="18.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        {/* Centered compact lock */}
        <rect x="9.5" y="10.6" width="5" height="4" rx="1" fill="currentColor" />
        <path
          d="M10.6 10.6 V9.3 a1.4 1.4 0 0 1 2.8 0 V10.6"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect
        x="2.75"
        y="6.75"
        width="18.5"
        height="10.5"
        rx="2.2"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <line x1="18.6" y1="10.5" x2="18.6" y2="13.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      {/* Centered compact lock */}
      <rect x="9.3" y="11" width="5" height="3.8" rx="1" fill="currentColor" />
      <path
        d="M10.4 11 V9.7 a1.4 1.4 0 0 1 2.8 0 V11"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
};

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  prefs,
  isDark,
  serverStatus,
  updateInfo,
  checkingUpdate,
  updateDownload = null,
  apkReadyOnDevice = false,
  initialCategory = 'appearance',
  onChangePrefs,
  onTestServer,
  onCheckUpdate,
  onApplyUpdate,
  libraryCount = 0,
  libraryBytes = 0,
  libraryItems = [],
  onClearLibrary,
  onDeleteLibraryItems,
  onOpenWheelCustomize,
  onOpenMainWheelCustomize,
  onPinnedChanged,
  onShowToast,
  onBack,
  onModalCountChange,
  closeSignal = 0,
}) => {
  const lang: Lang = prefs.lang;
  const [category, setCategory] = useState<SettingsCategory>(() => {
    if (initialCategory !== 'experimental') return initialCategory;
    try {
      const visible =
        typeof window !== 'undefined' &&
        (window.localStorage.getItem('morph_exp_tab_visible_v1') === '1' ||
          window.localStorage.getItem('morph_exp_unlocked_v1') === '1');
      return visible ? 'experimental' : 'appearance';
    } catch {
      return 'appearance';
    }
  });
  const [showAllThemes, setShowAllThemes] = useState<boolean>(false);
  const [savedProjectCount, setSavedProjectCount] = useState<number>(0);
  const [clearingProjects, setClearingProjects] = useState(false);
  const [confirmingClearLibrary, setConfirmingClearLibrary] = useState(false);
  const [clearingLibrary, setClearingLibrary] = useState(false);
  const [confirmingBucketId, setConfirmingBucketId] = useState<string | null>(null);
  const [clearingBucketId, setClearingBucketId] = useState<string | null>(null);
  const [expandedBackupAction, setExpandedBackupAction] = useState<'export' | 'import' | 'reset' | null>(null);
  const [storageEstimate, setStorageEstimate] = useState<{usage: number; quota: number} | null>(null);

  useEffect(() => {
    if (category !== 'storage') return;
    let alive = true;
    listNleProjectsIdb()
      .then((list) => {
        if (alive) setSavedProjectCount(list.length);
      })
      .catch(() => {});
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      navigator.storage
        .estimate()
        .then((est) => {
          if (alive && typeof est.usage === 'number' && typeof est.quota === 'number') {
            setStorageEstimate({usage: est.usage, quota: est.quota});
          }
        })
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
  }, [category]);

  const handleClearSavedProjects = async () => {
    setClearingProjects(true);
    try {
      const list = await listNleProjectsIdb();
      for (const proj of list) {
        await deleteNleProjectIdb(proj.projectId);
      }
      setSavedProjectCount(0);
      onShowToast?.(
        lang === 'tr' ? 'Kayıtlı video projeleri temizlendi.' : 'Saved video projects cleared.'
      );
    } catch {
      onShowToast?.(t('ProcessFailed', lang));
    } finally {
      setClearingProjects(false);
    }
  };

  const backupFileInputRef = useRef<HTMLInputElement | null>(null);

  const handleExportSettingsBackup = async () => {
    try {
      const safePrefs = exportSafePrefsForBackup(prefs);
      const payload = {
        app: 'Morph',
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        prefs: safePrefs,
        pipelines: loadPipelines(),
        libraryFolders: loadLibraryFolders(),
        autoCategoryRules: loadAutoCategoryRules(),
        pinnedTools: loadPinnedTools(),
      };
      const jsonBlob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      await saveOrDownloadBlob(jsonBlob, `morph-ayarlar-yedek-${stamp}.json`, true);
      onShowToast?.(
        lang === 'tr' ? 'Ayarlar ve tarifler JSON olarak yedeklendi.' : 'Settings & recipes exported as JSON.'
      );
    } catch {
      onShowToast?.(t('ProcessFailed', lang));
    }
  };

  const handleImportSettingsBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object' || parsed.app !== 'Morph') {
        onShowToast?.(
          lang === 'tr' ? 'Geçerli bir Morph ayar yedeği değil.' : 'Not a valid Morph settings backup.'
        );
        return;
      }
      let appliedCount = 0;
      let skippedCount = 0;
      let restoredOther = false;
      if (parsed.prefs && typeof parsed.prefs === 'object' && !Array.isArray(parsed.prefs)) {
        const summary = summarizeImportedPrefsPatch(parsed.prefs, {
          includeAdminOnly: false,
          defaultWheelConfig: prefs.wheelConfig ?? DEFAULT_PREFS.wheelConfig,
        });
        appliedCount = summary.appliedCount;
        skippedCount = summary.skippedCount;
        if (summary.appliedCount > 0) {
          onChangePrefs((prev) => ({...prev, ...summary.patch}));
        }
      }
      if (parsed.pipelines !== undefined) {
        const validPipelines = validateImportedPipelines(parsed.pipelines);
        if (validPipelines) {
          savePipelines(validPipelines);
          restoredOther = true;
          if (Array.isArray(parsed.pipelines) && validPipelines.length < parsed.pipelines.length) {
            skippedCount += parsed.pipelines.length - validPipelines.length;
          }
        } else if (!Array.isArray(parsed.pipelines) || parsed.pipelines.length > 0) {
          skippedCount += 1;
        }
      }
      if (parsed.libraryFolders !== undefined) {
        const validFolders = validateImportedLibraryFolders(parsed.libraryFolders);
        if (validFolders) {
          saveLibraryFolders(validFolders);
          restoredOther = true;
          if (Array.isArray(parsed.libraryFolders) && validFolders.length < parsed.libraryFolders.length) {
            skippedCount += parsed.libraryFolders.length - validFolders.length;
          }
        } else if (!Array.isArray(parsed.libraryFolders) || parsed.libraryFolders.length > 0) {
          skippedCount += 1;
        }
      }
      if (parsed.autoCategoryRules !== undefined) {
        const validRules = validateImportedAutoCategoryRules(parsed.autoCategoryRules);
        if (validRules) {
          saveAutoCategoryRules(validRules);
          restoredOther = true;
          if (Array.isArray(parsed.autoCategoryRules) && validRules.length < parsed.autoCategoryRules.length) {
            skippedCount += parsed.autoCategoryRules.length - validRules.length;
          }
        } else if (!Array.isArray(parsed.autoCategoryRules) || parsed.autoCategoryRules.length > 0) {
          skippedCount += 1;
        }
      }
      if (parsed.pinnedTools !== undefined) {
        const validPinned = validateImportedPinnedTools(parsed.pinnedTools);
        if (validPinned !== null) {
          savePinnedTools(validPinned);
          onPinnedChanged?.();
          restoredOther = true;
          if (Array.isArray(parsed.pinnedTools) && validPinned.length < parsed.pinnedTools.length) {
            skippedCount += parsed.pinnedTools.length - validPinned.length;
          }
        } else {
          skippedCount += 1;
        }
      }
      if (appliedCount === 0 && !restoredOther) {
        onShowToast?.(
          lang === 'tr'
            ? skippedCount > 0
              ? `Yedekte uygulanabilir ayar bulunamadı (${skippedCount} gizli/deneysel/geçersiz alan atlandı).`
              : 'Yedekte uygulanabilir alan bulunamadı.'
            : skippedCount > 0
              ? `No applicable settings found (${skippedCount} secret/experimental/invalid skipped).`
              : 'No applicable fields found in backup.'
        );
      } else if (skippedCount > 0) {
        onShowToast?.(
          lang === 'tr'
            ? `Yedek geri yüklendi: ${appliedCount} ayar uygulandı, ${skippedCount} alan atlandı.`
            : `Backup restored: ${appliedCount} applied, ${skippedCount} skipped.`
        );
      } else {
        onShowToast?.(
          lang === 'tr'
            ? appliedCount > 0
              ? `Yedek geri yüklendi (${appliedCount} ayar).`
              : 'Yedek başarıyla geri yüklendi.'
            : appliedCount > 0
              ? `Backup restored (${appliedCount} settings).`
              : 'Backup restored successfully.'
        );
      }
    } catch {
      onShowToast?.(
        lang === 'tr' ? 'Yedek dosyası okunamadı veya bozuk.' : 'Backup file could not be read or is invalid.'
      );
    }
  };

  const [perms, setPerms] = useState<AppPermissionsSummary>({
    storage: 'ready',
    media: 'ready',
    notifications: 'prompt',
    clipboard: 'prompt',
  });
  const [requestingPerms, setRequestingPerms] = useState(false);

  // Smart Download & Engine States
  const [netStatus, setNetStatus] = useState<MorphNetworkStatus>({
    connected: true,
    connectionType: 'unknown',
    metered: false,
  });
  const [engineCards, setEngineCards] = useState<Record<DownloadEngineId, EngineCardInfo> | null>(() =>
    getCachedEnginesStatusSync(prefs)
  );
  const [enginesCheckedOnce, setEnginesCheckedOnce] = useState(false);
  const [installingEngineId, setInstallingEngineId] = useState<DownloadEngineId | null>(null);
  const [testingEngine, setTestingEngine] = useState(false);
  const [testBanner, setTestBanner] = useState<{
    ok: boolean;
    tone: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  // Diagnostics & Collapsible Panels
  const [reports, setReports] = useState<DownloadDiagnosticReport[]>(() => loadDiagnosticReports());
  const [showLogDetails, setShowLogDetails] = useState(false);
  const [copiedDiag, setCopiedDiag] = useState(false);
  const [diagExpanded, setDiagExpanded] = useState(false);
  const [serverExpanded, setServerExpanded] = useState(false);
  const [wheelExpanded, setWheelExpanded] = useState(false);
  const [debridChecking, setDebridChecking] = useState(false);
  const [debridCheckResult, setDebridCheckResult] = useState<DebridAccountStatus | null>(null);
  const [pdfCoreStatus, setPdfCoreStatus] = useState<MorphPdfCoreOfflineStatus>({
    supported: true,
    bundled: isNativeApp(),
    cached: isNativeApp(),
    bytes: isNativeApp() ? 7_550_000 : 0,
  });
  const [pdfCoreBusy, setPdfCoreBusy] = useState<'download' | 'delete' | null>(null);
  const [pdfCoreNotice, setPdfCoreNotice] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void getMorphPdfCoreOfflineStatus(isNativeApp()).then((st) => {
      if (alive) setPdfCoreStatus(st);
    });
    return () => {
      alive = false;
    };
  }, []);

  const handleDownloadPdfCoreOffline = async () => {
    if (pdfCoreBusy) return;
    setPdfCoreBusy('download');
    setPdfCoreNotice(null);
    try {
      const res = await downloadMorphPdfCoreOffline();
      const next = await getMorphPdfCoreOfflineStatus(isNativeApp());
      setPdfCoreStatus(next);
      setPdfCoreNotice(
        res.ok
          ? lang === 'tr'
            ? `Çevrimdışı PDF çekirdeği indirildi (${formatBytes(res.bytes || next.bytes)}).`
            : `Offline PDF core downloaded (${formatBytes(res.bytes || next.bytes)}).`
          : lang === 'tr'
            ? 'PDF çekirdeği indirilemedi. İnternet bağlantınızı kontrol edin.'
            : 'Could not download PDF core. Check your internet connection.'
      );
    } finally {
      setPdfCoreBusy(null);
    }
  };

  const handleDeletePdfCoreOffline = async () => {
    if (pdfCoreBusy) return;
    setPdfCoreBusy('delete');
    setPdfCoreNotice(null);
    try {
      await deleteMorphPdfCoreOffline();
      const next = await getMorphPdfCoreOfflineStatus(isNativeApp());
      setPdfCoreStatus(next);
      setPdfCoreNotice(
        lang === 'tr'
          ? 'Çevrimdışı PDF çekirdeği önbellekten silindi.'
          : 'Offline PDF core removed from cache.'
      );
    } finally {
      setPdfCoreBusy(null);
    }
  };

  // Experimental tab visibility (persisted until user taps Lock/Hide) + password gate
  const EXP_UNLOCK_KEY = 'morph_exp_unlocked_v1';
  const EXP_TAB_VISIBLE_KEY = 'morph_exp_tab_visible_v1';
  const EXP_OTHER_UNLOCK_KEY = 'morph_exp_other_unlocked_v1';
  const [expUnlocked, setExpUnlocked] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage.getItem(EXP_UNLOCK_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [expOtherUnlocked, setExpOtherUnlocked] = useState<boolean>(() => {
    try {
      return (
        typeof window !== 'undefined' && window.localStorage.getItem(EXP_OTHER_UNLOCK_KEY) === '1'
      );
    } catch {
      return false;
    }
  });
  const [showDlPoToken, setShowDlPoToken] = useState(false);
  const [showDlProxyUrl, setShowDlProxyUrl] = useState(false);
  const [expOtherPinInput, setExpOtherPinInput] = useState('');
  const [expOtherPinError, setExpOtherPinError] = useState(false);
  const [expTabVisible, setExpTabVisible] = useState<boolean>(() => {
    try {
      return (
        typeof window !== 'undefined' &&
        (window.localStorage.getItem(EXP_TAB_VISIBLE_KEY) === '1' ||
          window.localStorage.getItem(EXP_UNLOCK_KEY) === '1')
      );
    } catch {
      return false;
    }
  });
  const expTabVisibleRef = useRef(expTabVisible && expUnlocked);
  expTabVisibleRef.current = expTabVisible && expUnlocked;

  const [adminPanelOpen, setAdminPanelOpen] = useState(false);

  const handleConfirmClearLibrary = useCallback(async () => {
    if (!onClearLibrary || clearingLibrary) return;
    setClearingLibrary(true);
    try {
      await onClearLibrary();
      setConfirmingClearLibrary(false);
      onShowToast?.(lang === 'tr' ? 'Kitaplık temizlendi.' : 'Library cleared.');
    } catch {
      onShowToast?.(t('ProcessFailed', lang));
    } finally {
      setClearingLibrary(false);
    }
  }, [onClearLibrary, clearingLibrary, onShowToast, lang]);

  const selectCategory = useCallback((nextCat: SettingsCategory) => {
    if (nextCat !== 'admin') {
      setAdminPanelOpen(false);
    }
    setAccordionSignals({});
    setConfirmingClearLibrary(false);
    setCategory(nextCat);
  }, []);

  useEffect(() => {
    if (initialCategory === 'experimental' && !expTabVisibleRef.current) {
      selectCategory('appearance');
    } else if (initialCategory === 'studio' && prefs.simpleMode) {
      selectCategory('appearance');
    } else {
      selectCategory(initialCategory);
    }
  }, [initialCategory, prefs.simpleMode, selectCategory]);

  useEffect(() => {
    if (prefs.simpleMode && category === 'studio') {
      selectCategory('appearance');
    } else if (!prefs.expDedicatedStorageTab && category === 'storage') {
      selectCategory('system');
    }
  }, [prefs.simpleMode, prefs.expDedicatedStorageTab, category, selectCategory]);

  const permShieldTapCountRef = useRef(0);
  const permShieldLastTapRef = useRef(0);
  const shieldToastTimerRef = useRef<number | null>(null);
  const versionHoldTimerRef = useRef<number | null>(null);
  const [shieldCountdownToast, setShieldCountdownToast] = useState<string | null>(null);
  const expGateInputRef = useRef<HTMLInputElement | null>(null);
  const [expGateOpen, setExpGateOpen] = useState(false);
  const [expPassInput, setExpPassInput] = useState('');
  const [expPassVisible, setExpPassVisible] = useState(false);
  const [expPassError, setExpPassError] = useState(false);
  const [expPassFailCount, setExpPassFailCount] = useState<number>(() => readSunsetLockoutState().failedAttempts); // [SUNSET]
  const [sunsetVaultOpen, setSunsetVaultOpen] = useState(false); // [SUNSET]
  const [liveWheelPreviewStyle, setLiveWheelPreviewStyle] = useState<WheelMenuStylePref | null>(null);
  const prevCloseSignalRef = useRef<number>(closeSignal);
  const wheelStyleHoldTimerRef = useRef<number | null>(null);
  const wheelStyleSuppressClickRef = useRef(false);
  const [expSpinDetailsOpen, setExpSpinDetailsOpen] = useState(false);
  const [expLauncherFocusedScope, setExpLauncherFocusedScope] = useState<
    'expAltLauncherForMenus' | 'expAltLauncherForMain' | 'expAltLauncherForVideo'
  >('expAltLauncherForMenus');
  const [expDlBranch, setExpDlBranch] = useState<'layout' | 'engine' | 'sniffer' | 'tools'>('layout');
  const [expTabPreviewId, setExpTabPreviewId] = useState<'appearance' | 'studio' | 'downloads' | 'system'>('appearance');
  const [settingsSearchQuery, setSettingsSearchQuery] = useState('');
  const [accordionSignals, setAccordionSignals] = useState<Record<string, number>>({});
  const [highlightedSettingId, setHighlightedSettingId] = useState<string | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  const showShieldToast = useCallback((msg: string) => {
    if (shieldToastTimerRef.current !== null) {
      window.clearTimeout(shieldToastTimerRef.current);
    }
    setShieldCountdownToast(msg);
    shieldToastTimerRef.current = window.setTimeout(() => {
      setShieldCountdownToast(null);
      shieldToastTimerRef.current = null;
    }, 2200);
  }, []);

  useEffect(() => {
    if (category !== 'permissions' && shieldCountdownToast) {
      if (shieldToastTimerRef.current !== null) {
        window.clearTimeout(shieldToastTimerRef.current);
        shieldToastTimerRef.current = null;
      }
      setShieldCountdownToast(null);
    }
  }, [category, shieldCountdownToast]);

  useEffect(() => {
    onModalCountChange?.(
      (expGateOpen ? 1 : 0) +
        (sunsetVaultOpen ? 1 : 0) +
        (liveWheelPreviewStyle ? 1 : 0) +
        (confirmingClearLibrary ? 1 : 0) +
        (adminPanelOpen && category === 'admin' ? 1 : 0)
    );
  }, [
    expGateOpen,
    sunsetVaultOpen,
    liveWheelPreviewStyle,
    confirmingClearLibrary,
    adminPanelOpen,
    category,
    onModalCountChange,
  ]);

  useEffect(() => {
    if (closeSignal === prevCloseSignalRef.current) return;
    prevCloseSignalRef.current = closeSignal;
    if (sunsetVaultOpen) {
      setSunsetVaultOpen(false);
    } else if (expGateOpen) {
      setExpGateOpen(false);
      setExpPassInput('');
      setExpPassError(false);
    } else if (liveWheelPreviewStyle) {
      setLiveWheelPreviewStyle(null);
    } else if (confirmingClearLibrary) {
      setConfirmingClearLibrary(false);
    } else if (adminPanelOpen && category === 'admin') {
      setAdminPanelOpen(false);
      setCategory('system');
    }
  }, [
    closeSignal,
    sunsetVaultOpen,
    expGateOpen,
    liveWheelPreviewStyle,
    confirmingClearLibrary,
    adminPanelOpen,
    category,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (sunsetVaultOpen) {
        e.preventDefault();
        setSunsetVaultOpen(false);
      } else if (expGateOpen) {
        e.preventDefault();
        setExpGateOpen(false);
        setExpPassInput('');
        setExpPassError(false);
      } else if (liveWheelPreviewStyle) {
        e.preventDefault();
        setLiveWheelPreviewStyle(null);
      } else if (confirmingClearLibrary) {
        e.preventDefault();
        setConfirmingClearLibrary(false);
      } else if (adminPanelOpen && category === 'admin') {
        e.preventDefault();
        setAdminPanelOpen(false);
        setCategory('system');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sunsetVaultOpen, expGateOpen, liveWheelPreviewStyle, confirmingClearLibrary, adminPanelOpen, category]);

  useEffect(() => {
    return () => {
      if (shieldToastTimerRef.current !== null) {
        window.clearTimeout(shieldToastTimerRef.current);
      }
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      if (versionHoldTimerRef.current !== null) {
        window.clearTimeout(versionHoldTimerRef.current);
      }
      if (wheelStyleHoldTimerRef.current !== null) {
        window.clearTimeout(wheelStyleHoldTimerRef.current);
      }
    };
  }, []);

  useLayoutEffect(() => {
    if (!expGateOpen) return;
    try {
      expGateInputRef.current?.focus({preventScroll: true});
    } catch {
      expGateInputRef.current?.focus();
    }
  }, [expGateOpen]);

  useEffect(() => {
    if (!expGateOpen) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setExpGateOpen(false);
        setExpPassInput('');
        setExpPassError(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [expGateOpen]);

  const handlePermShieldTap = () => {
    const now = Date.now();
    if (now - permShieldLastTapRef.current > 2500) {
      permShieldTapCountRef.current = 0;
    }
    permShieldLastTapRef.current = now;

    if (expUnlocked && expTabVisible) {
      showShieldToast(
        lang === 'tr'
          ? 'Gerek yok, deneysel mod zaten açık.'
          : 'No need, Experimental mode is already enabled.'
      );
      return;
    }

    permShieldTapCountRef.current += 1;
    const remaining = 7 - permShieldTapCountRef.current;

    if (remaining > 0 && remaining <= 3) {
      showShieldToast(
        lang === 'tr'
          ? `Deneysel mod için ${remaining} adım kaldı.`
          : remaining === 1
            ? '1 step away from Experimental mode.'
            : `${remaining} steps away from Experimental mode.`
      );
      return;
    }

    if (remaining <= 0) {
      permShieldTapCountRef.current = 0;
      if (shieldToastTimerRef.current !== null) {
        window.clearTimeout(shieldToastTimerRef.current);
        shieldToastTimerRef.current = null;
      }
      setShieldCountdownToast(null);
      if (expUnlocked) {
        if (!expTabVisible) {
          setExpTabVisible(true);
          try {
            window.localStorage.setItem(EXP_TAB_VISIBLE_KEY, '1');
          } catch {
            // Ignore storage restrictions
          }
        }
        setCategory('experimental');
      } else {
        const lockout = readSunsetLockoutState();
        if (lockout.lockedUntil > Date.now()) {
          const remainingSec = Math.max(1, Math.ceil((lockout.lockedUntil - Date.now()) / 1000));
          const lockMsg =
            lang === 'tr'
              ? `Çok fazla hatalı deneme. ${remainingSec} sn sonra tekrar dene.`
              : `Too many failed attempts. Try again in ${remainingSec}s.`;
          showShieldToast(lockMsg);
          onShowToast?.(lockMsg);
          return;
        }
        setExpPassInput('');
        setExpPassError(false);
        setExpPassVisible(false);
        setExpGateOpen(true);
      }
    }
  };

  const verifyExpPassphrase = (raw: string): boolean => {
    const s = raw.trim().replace(/İ/g, 'i').toLowerCase().replace(/ı/g, 'i');
    let h1 = 2166136261 >>> 0;
    let h2 = 0x9e3779b9 >>> 0;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
      h2 = Math.imul(h2 ^ (c + i * 31), 2246822519) >>> 0;
    }
    return `${h1.toString(16)}-${h2.toString(16)}` === 'd76a0e7e-3f3532d8';
  };

  const openAdminPanelFromGate = useCallback(() => {
    setExpGateOpen(false);
    setExpPassInput('');
    setExpPassError(false);
    setExpPassVisible(false);
    setAdminPanelOpen(true);
    setCategory('admin');
  }, []);

  const handleExpUnlockSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // [SUNSET] Respect active 30s lockout
    if (readSunsetLockoutState().lockedUntil > Date.now()) {
      setExpGateOpen(false);
      return;
    }
    const rawTrimmed = expPassInput.trim();
    // [SUNSET] 070420 opens Stage 2 AdminPanel-styled verification screen instead of direct unlock
    if (rawTrimmed === '070420') {
      setExpGateOpen(false);
      setExpPassInput('');
      setExpPassError(false);
      setExpPassVisible(false);
      setSunsetVaultOpen(true);
      return;
    }
    // [SUNSET] Rotating 16-char code from Stage 2 unlocks AdminPanel cleanly and rotates generation
    if (verifySunsetDynamic16Code(rawTrimmed)) {
      resetSunsetFailedAttempts();
      bumpSunsetGeneration();
      setExpPassFailCount(0);
      openAdminPanelFromGate();
      return;
    }
    if (verifyExpPassphrase(expPassInput)) {
      resetSunsetFailedAttempts();
      setExpPassFailCount(0);
      setAdminPanelOpen(false);
      setExpUnlocked(true);
      setExpTabVisible(true);
      setExpGateOpen(false);
      setExpPassInput('');
      setExpPassError(false);
      setCategory('experimental');
      try {
        window.localStorage.setItem(EXP_UNLOCK_KEY, '1');
        window.localStorage.setItem(EXP_TAB_VISIBLE_KEY, '1');
      } catch {
        // Ignore storage restrictions
      }
      onShowToast?.(
        lang === 'tr' ? 'Deneysel sekmesi açıldı.' : 'Experimental tab unlocked.'
      );
    } else {
      const {state, triggeredLockout} = recordSunsetFailedAttempt(); // [SUNSET]
      setExpPassFailCount(state.failedAttempts);
      setExpPassError(true);
      if (triggeredLockout) {
        setExpGateOpen(false);
        setExpPassInput('');
        setExpPassError(false);
        return;
      }
      try {
        expGateInputRef.current?.focus({preventScroll: true});
      } catch {
        expGateInputRef.current?.focus();
      }
    }
  };

  const handleExpLock = () => {
    setExpUnlocked(false);
    setExpTabVisible(false);
    setExpOtherUnlocked(false);
    setExpOtherPinInput('');
    setExpOtherPinError(false);
    setExpGateOpen(false);
    setExpPassInput('');
    setExpPassError(false);
    setCategory('permissions');
    try {
      window.localStorage.removeItem(EXP_UNLOCK_KEY);
      window.localStorage.removeItem(EXP_TAB_VISIBLE_KEY);
      window.localStorage.removeItem(EXP_OTHER_UNLOCK_KEY);
    } catch {
      // Ignore storage restrictions
    }
    onShowToast?.(
      lang === 'tr' ? 'Deneysel sekmesi kilitlendi ve gizlendi.' : 'Experimental tab locked and hidden.'
    );
  };

  const handleExpOtherPinChange = (nextVal: string) => {
    setExpOtherPinInput(nextVal);
    const trimmed = nextVal.trim();
    if (trimmed === '12345') {
      setExpOtherUnlocked(true);
      setExpOtherPinInput('');
      setExpOtherPinError(false);
      try {
        window.localStorage.setItem(EXP_OTHER_UNLOCK_KEY, '1');
      } catch {
        // Ignore storage restrictions
      }
      onShowToast?.(
        lang === 'tr' ? 'Diğer bölümü açıldı.' : 'Other section unlocked.'
      );
      return;
    }
    setExpOtherPinError(trimmed.length >= 5);
  };

  const handleExpOtherLock = () => {
    setExpOtherUnlocked(false);
    setExpOtherPinInput('');
    setExpOtherPinError(false);
    setShowDlPoToken(false);
    setShowDlProxyUrl(false);
    try {
      window.localStorage.removeItem(EXP_OTHER_UNLOCK_KEY);
    } catch {
      // Ignore storage restrictions
    }
    onShowToast?.(
      lang === 'tr' ? 'Diğer bölümü kilitlendi.' : 'Other section locked.'
    );
  };

  // 15-second Developer Cloud Easter Egg
  const [isHoldingDev, setIsHoldingDev] = useState(false);
  const [showDevClouds, setShowDevClouds] = useState(false);
  const [cloudBurstKey, setCloudBurstKey] = useState(0);
  const devHoldTimerRef = useRef<number | null>(null);
  const devRingTimerRef = useRef<number | null>(null);
  const devHoldStartRef = useRef<number>(0);
  const suppressDevLinkRef = useRef(false);
  const devCloudHideTimerRef = useRef<number | null>(null);

  const clearDevHoldTimer = useCallback(() => {
    if (devHoldTimerRef.current !== null) {
      window.clearTimeout(devHoldTimerRef.current);
      devHoldTimerRef.current = null;
    }
    if (devRingTimerRef.current !== null) {
      window.clearTimeout(devRingTimerRef.current);
      devRingTimerRef.current = null;
    }
    setIsHoldingDev(false);
  }, []);

  useEffect(() => {
    return () => {
      clearDevHoldTimer();
      if (devCloudHideTimerRef.current !== null) {
        window.clearTimeout(devCloudHideTimerRef.current);
      }
    };
  }, [clearDevHoldTimer]);

  const refreshPermissions = useCallback(async () => {
    const next = await checkAppPermissions();
    setPerms(next);
  }, []);

  const refreshNetworkAndEngines = useCallback(async () => {
    const [net, eng] = await Promise.all([getLiveNetworkStatus(), getAllEnginesStatus(prefs)]);
    setNetStatus(net);
    setEngineCards(eng);
    setEnginesCheckedOnce(true);
  }, [prefs]);

  useEffect(() => {
    refreshPermissions();
    refreshNetworkAndEngines();
    const onFocus = () => {
      refreshPermissions();
      refreshNetworkAndEngines();
    };
    const onDiagUpdate = () => {
      setReports(loadDiagnosticReports());
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onFocus);
    window.addEventListener('offline', onFocus);
    window.addEventListener(DIAGNOSTICS_UPDATED_EVENT, onDiagUpdate);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onFocus);
      window.removeEventListener('offline', onFocus);
      window.removeEventListener(DIAGNOSTICS_UPDATED_EVENT, onDiagUpdate);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [refreshPermissions, refreshNetworkAndEngines]);

  const handleGrantAllPermissions = async () => {
    setRequestingPerms(true);
    try {
      const updated = await requestAllAppPermissions();
      setPerms(updated);
    } finally {
      setRequestingPerms(false);
    }
  };

  const handleSinglePermission = async (kind: keyof AppPermissionsSummary) => {
    setRequestingPerms(true);
    try {
      if (kind === 'storage' || kind === 'media') {
        await ensureStoragePermission(true);
      } else if (kind === 'notifications' && typeof Notification !== 'undefined') {
        await Notification.requestPermission();
      } else if (kind === 'clipboard' && navigator.clipboard?.readText) {
        await navigator.clipboard.readText().catch(() => {});
      }
      const updated = await checkAppPermissions();
      setPerms(updated);
    } finally {
      setRequestingPerms(false);
    }
  };

  const handleInstallOrUpdateEngine = async (engineId: DownloadEngineId) => {
    setInstallingEngineId(engineId);
    try {
      const res = await installOrUpdateEngineModule(engineId, prefs, lang);
      await refreshNetworkAndEngines();
      onShowToast?.(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      onShowToast?.(msg);
    } finally {
      setInstallingEngineId(null);
      setReports(loadDiagnosticReports());
    }
  };

  const handleTestSelectedEngine = async () => {
    const selected: DownloadEngineId = prefs.downloadEngine || 'builtin';
    setTestingEngine(true);
    setTestBanner(null);
    try {
      const res = await runEngineSelfTest(selected, prefs, lang);
      setTestBanner({ok: res.ok, tone: res.tone, text: res.summary});
      onShowToast?.(res.summary);
      await refreshNetworkAndEngines();
    } finally {
      setTestingEngine(false);
      setReports(loadDiagnosticReports());
    }
  };

  const handleCopyDiagnostics = async () => {
    const text = formatDiagnosticSummaryBundle(4);
    const ok = await copyDiagnosticText(text);
    if (ok) {
      setCopiedDiag(true);
      onShowToast?.(t('DiagnosticCopiedToast', lang));
      setTimeout(() => setCopiedDiag(false), 2400);
    }
  };

  const handleShareDiagnostics = async () => {
    const text = formatDiagnosticSummaryBundle(4);
    await shareDiagnosticText(text);
  };

  const permBadgeLabel = (state: AppPermissionState) => {
    switch (state) {
      case 'granted':
        return t('PermGranted', lang);
      case 'denied':
        return t('PermDenied', lang);
      case 'prompt':
        return t('PermPrompt', lang);
      case 'ready':
        return t('PermReady', lang);
    }
  };

  const selectedEngine: DownloadEngineId = prefs.downloadEngine || 'builtin';
  const wifiOnly = Boolean(prefs.downloadWifiOnly);
  const cellularLimitMb = typeof prefs.cellularLimitMb === 'number' ? prefs.cellularLimitMb : 150;
  const preferredQuality: VideoQualityPref = prefs.preferredVideoQuality || '720p';
  const autoFallback = prefs.autoFallbackEngine !== false;
  const concurrentFragments = prefs.concurrentFragments ?? 4;

  const detectedAppScale = computeDeviceOptimalUiScale();
  const uiScale: UiScalePref = prefs.uiScale ?? 'default';
  const cornerStyle: CornerStylePref = prefs.cornerStyle ?? 'balanced';
  const wheelSide: WheelSidePref = prefs.wheelSide ?? 'right';
  const wheelIconStyle: WheelIconStylePref = prefs.wheelIconStyle ?? prefs.expWheelShape ?? 'wheel';
  const wheelInnerStyle: WheelInnerStylePref = prefs.wheelInnerStyle ?? 'auto';
  const showToolLabels = Boolean(prefs.showToolLabels);
  const reducedMotion = Boolean(prefs.reducedMotion);
  const hapticsEnabled = prefs.hapticsEnabled !== false;

  const liveNetLabel = !netStatus.connected
    ? t('LiveNetOffline', lang)
    : netStatus.connectionType === 'wifi'
      ? t('LiveNetWifi', lang)
      : netStatus.connectionType === 'cellular'
        ? t('LiveNetCellular', lang)
        : t('LiveNetActive', lang);

  const engineMetaList: Array<{
    id: DownloadEngineId;
    title: string;
    desc: string;
  }> = [
    {
      id: 'builtin',
      title: t('EngineBuiltinTitle', lang),
      desc: t('EngineBuiltinDesc', lang),
    },
    {
      id: 'newpipe',
      title: t('EngineNewpipeTitle', lang),
      desc: t('EngineNewpipeDesc', lang),
    },
    {
      id: 'ytdlp_native',
      title: t('EngineYtdlpTitle', lang),
      desc: t('EngineYtdlpDesc', lang),
    },
    {
      id: 'cobalt',
      title: t('EngineCobaltTitle', lang),
      desc: t('EngineCobaltDesc', lang),
    },
  ];

  const simpleMode = Boolean(prefs.simpleMode);
  const dedicatedStorageTab = Boolean(prefs.expDedicatedStorageTab);
  const screenOrientationLock: ScreenOrientationPref = prefs.screenOrientationLock ?? 'auto';
  const devCloudEasterEggEnabled = prefs.devCloudEasterEggEnabled !== false;

  useEffect(() => {
    if (!devCloudEasterEggEnabled) {
      clearDevHoldTimer();
      setShowDevClouds(false);
    }
  }, [devCloudEasterEggEnabled, clearDevHoldTimer]);

  const handleSetScreenOrientation = (nextOri: ScreenOrientationPref) => {
    onChangePrefs((p) => ({...p, screenOrientationLock: nextOri}));
    applyScreenOrientationPref(nextOri).catch(() => {});
    onShowToast?.(
      nextOri === 'portrait'
        ? lang === 'tr'
          ? 'Ekran dikey moda kilitlendi.'
          : 'Screen locked to portrait.'
        : nextOri === 'landscape'
          ? lang === 'tr'
            ? 'Ekran yatay moda kilitlendi.'
            : 'Screen locked to landscape.'
          : lang === 'tr'
            ? 'Ekran döndürme otomatik moda alındı.'
            : 'Screen orientation set to auto.'
    );
  };

  const handleCycleScreenOrientation = () => {
    const order: readonly ScreenOrientationPref[] = ['auto', 'portrait', 'landscape'];
    const nextOri = order[(order.indexOf(screenOrientationLock) + 1) % order.length];
    handleSetScreenOrientation(nextOri);
  };

  const orientationModeLabel =
    screenOrientationLock === 'portrait'
      ? lang === 'tr'
        ? 'Dikey Kilit'
        : 'Portrait Lock'
      : screenOrientationLock === 'landscape'
        ? lang === 'tr'
          ? 'Yatay Kilit'
          : 'Landscape Lock'
        : lang === 'tr'
          ? 'Otomatik Döndür'
          : 'Auto Rotate';

  const storageBreakdown = useMemo(() => {
    type BucketId = 'image' | 'video' | 'audio' | 'document' | 'archive' | 'other';
    const buckets: Record<
      BucketId,
      {
        id: BucketId;
        labelTr: string;
        labelEn: string;
        color: string;
        Icon: React.FC<{className?: string}>;
        count: number;
        bytes: number;
        ids: string[];
      }
    > = {
      image: {
        id: 'image',
        labelTr: 'Galeri & Görseller',
        labelEn: 'Gallery & Images',
        color: '#EC4899',
        Icon: ImageIcon,
        count: 0,
        bytes: 0,
        ids: [],
      },
      video: {
        id: 'video',
        labelTr: 'Videolar',
        labelEn: 'Videos',
        color: '#8B5CF6',
        Icon: Film,
        count: 0,
        bytes: 0,
        ids: [],
      },
      audio: {
        id: 'audio',
        labelTr: 'Sesler',
        labelEn: 'Audio',
        color: '#10B981',
        Icon: Music,
        count: 0,
        bytes: 0,
        ids: [],
      },
      document: {
        id: 'document',
        labelTr: 'Belgeler & PDF',
        labelEn: 'Documents & PDF',
        color: '#F59E0B',
        Icon: FileText,
        count: 0,
        bytes: 0,
        ids: [],
      },
      archive: {
        id: 'archive',
        labelTr: 'Arşivler',
        labelEn: 'Archives',
        color: '#0EA5E9',
        Icon: Archive,
        count: 0,
        bytes: 0,
        ids: [],
      },
      other: {
        id: 'other',
        labelTr: 'Diğer Dosyalar',
        labelEn: 'Other Files',
        color: '#64748B',
        Icon: FolderOpen,
        count: 0,
        bytes: 0,
        ids: [],
      },
    };

    let totalBytes = 0;
    for (const item of libraryItems) {
      const kind = detectFileKind(item.name, item.mime);
      const bucketKey: BucketId =
        kind === 'image'
          ? 'image'
          : kind === 'video'
            ? 'video'
            : kind === 'audio'
              ? 'audio'
              : kind === 'pdf' || kind === 'document'
                ? 'document'
                : kind === 'archive'
                  ? 'archive'
                  : 'other';
      const size = Math.max(0, Number(item.size) || 0);
      buckets[bucketKey].count += 1;
      buckets[bucketKey].bytes += size;
      buckets[bucketKey].ids.push(item.id);
      totalBytes += size;
    }

    return {
      totalBytes,
      totalCount: libraryItems.length,
      buckets: [
        buckets.image,
        buckets.video,
        buckets.audio,
        buckets.document,
        buckets.archive,
        buckets.other,
      ],
    };
  }, [libraryItems]);

  const categories: Array<{
    id: SettingsCategory;
    label: string;
    Icon: React.FC<{className?: string}>;
  }> = [
    {id: 'appearance', label: t('SetCatAppearance', lang), Icon: Palette},
    ...(!simpleMode
      ? [{id: 'studio' as const, label: lang === 'tr' ? 'Stüdyo' : 'Studio', Icon: Sparkles}]
      : []),
    {id: 'downloads', label: t('SetCatDownloads', lang), Icon: Download},
    {id: 'permissions', label: t('SetCatPermissions', lang), Icon: ShieldCheck},
    ...(dedicatedStorageTab
      ? [{id: 'storage' as const, label: lang === 'tr' ? 'Depolama' : 'Storage', Icon: HardDrive}]
      : []),
    ...(expUnlocked && expTabVisible
      ? [{id: 'experimental' as const, label: lang === 'tr' ? 'Deneysel' : 'Experimental', Icon: FlaskConical}]
      : []),
    ...(adminPanelOpen
      ? [{id: 'admin' as const, label: lang === 'tr' ? 'Yönetici Paneli' : 'Admin Panel', Icon: Cpu}]
      : []),
    {id: 'system', label: lang === 'tr' ? 'Sistem' : 'System', Icon: Smartphone},
  ];

  const channelLabel =
    getVersionChannel(APP_VERSION) === 'stable'
      ? t('ReleaseStable', lang)
      : t('ReleasePreview', lang);

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine !== false
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const toggleDayNightTheme = () => {
    onChangePrefs((p) => {
      const sysDark =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;
      const effectiveDark = p.theme === 'dark' || (p.theme === 'system' && sysDark);
      return {...p, theme: effectiveDark ? 'light' : 'dark'};
    });
  };

  const dayNightSelected = prefs.theme === 'light' || prefs.theme === 'dark';
  const dayNightActionLabel = isDark
    ? lang === 'tr'
      ? 'Açık temaya geç'
      : 'Switch to light theme'
    : lang === 'tr'
      ? 'Koyu temaya geç'
      : 'Switch to dark theme';

  if (simpleMode) {
    return (
      <div className="mx-auto w-full max-w-lg px-4 pb-36 pt-5 sm:px-6 lg:pb-12 lg:pt-8">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label={t('Back', lang)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] transition-colors hover:border-[var(--accent)] active:scale-95"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
            )}
            <h1 className="truncate text-2xl font-extrabold tracking-tight text-[var(--ink)] sm:text-3xl">
              {t('Settings', lang)}
            </h1>
          </div>
          <button
            type="button"
            onClick={handleCycleScreenOrientation}
            aria-label={`${lang === 'tr' ? 'Ekran Döndürme' : 'Screen Rotation'}: ${orientationModeLabel}`}
            title={orientationModeLabel}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border transition-colors active:scale-95 ${
              screenOrientationLock !== 'auto'
                ? 'border-[var(--accent)] bg-[var(--accent)]/16 text-[var(--accent-text)]'
                : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]/60'
            }`}
          >
            <OrientationLockIcon mode={screenOrientationLock} className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-3.5">
          {/* 1. Basit Mod Toggle */}
          <section className="overflow-hidden rounded-3xl border border-[var(--accent)]/50 bg-[var(--accent-soft)]/50 p-4">
            <button
              type="button"
              onClick={() => {
                onChangePrefs((p) => ({...p, simpleMode: false}));
              }}
              role="switch"
              aria-checked={Boolean(prefs.simpleMode)}
              className="flex min-h-[48px] w-full items-center justify-between gap-3 text-left"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                  <Sparkles className="h-4.5 w-4.5" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-[var(--ink)]">
                    {lang === 'tr' ? 'Basit Mod' : 'Simple Mode'}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--muted)]">
                    {lang === 'tr'
                      ? 'Açık · Kapattığında tüm gelişmiş araçlar ve ayarların geri gelir.'
                      : 'On · Turn off anytime to restore all advanced tools & settings.'}
                  </p>
                </div>
              </div>
              <span className="morph-switch shrink-0" data-checked="true">
                <span className="morph-switch-thumb" />
              </span>
            </button>
          </section>

          {/* 2. Theme & Language — Unified Hairline Card with Segmented Tracks */}
          <section className="divide-y divide-[var(--line)]/60 overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)]">
            <div className="p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[var(--ink)]">
                  {lang === 'tr' ? 'Tema' : 'Theme'}
                </p>
                <span className="rounded-full border border-[var(--accent)]/45 bg-[var(--inset)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--ink)]">
                  {(() => {
                    const p = getPreset(prefs.preset);
                    return lang === 'tr' ? p.nameTr : p.nameEn;
                  })()}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] p-1">
                {(
                  [
                    {id: 'system' as const, tr: 'Sistem', en: 'System'},
                    {id: 'light' as const, tr: 'Açık', en: 'Light'},
                    {id: 'dark' as const, tr: 'Koyu', en: 'Dark'},
                  ] as const
                ).map((opt) => {
                  const active = prefs.theme === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChangePrefs((p) => ({...p, theme: opt.id}))}
                      className={`min-h-[48px] rounded-lg border px-2 text-xs font-bold whitespace-nowrap break-normal transition-all active:scale-[0.97] ${
                        active
                          ? 'border-[var(--accent)]/60 bg-[var(--surface)] text-[var(--accent-text)] shadow-sm'
                          : 'border-[var(--line)]/60 bg-[var(--surface)]/35 text-[var(--muted)] hover:border-[var(--accent)]/40 hover:text-[var(--ink)]'
                      }`}
                    >
                      {lang === 'tr' ? opt.tr : opt.en}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-4">
              <p className="mb-2 text-xs font-bold text-[var(--ink)]">{t('Language', lang)}</p>
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] p-1">
                {(
                  [
                    ['tr', 'TR'],
                    ['en', 'EN'],
                  ] as const
                ).map(([code, label]) => {
                  const active = prefs.lang === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChangePrefs((p) => ({...p, lang: code}))}
                      className={`min-h-[48px] rounded-lg border px-2 text-xs font-bold whitespace-nowrap break-normal transition-all active:scale-[0.97] ${
                        active
                          ? 'border-[var(--accent)]/60 bg-[var(--surface)] text-[var(--accent-text)] shadow-sm'
                          : 'border-[var(--line)]/60 bg-[var(--surface)]/35 text-[var(--muted)] hover:border-[var(--accent)]/40 hover:text-[var(--ink)]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 3. Storage & Update */}
          <section className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-[var(--ink)]">Morph</p>
                <p className="font-mono-num text-xs text-[var(--muted)]">
                  v{APP_VERSION} · {libraryCount} {lang === 'tr' ? 'dosya' : 'files'}
                  {libraryBytes > 0 ? ` (${formatBytes(libraryBytes)})` : ''}
                </p>
              </div>
              {updateInfo?.hasUpdate ? (
                (() => {
                  const apkDownloaded =
                    apkReadyOnDevice ||
                    updateDownload?.phase === 'done' ||
                    isUpdateApkDownloaded(updateInfo);
                  return (
                    <button
                      type="button"
                      disabled={(!isOnline && !apkDownloaded) || Boolean(updateDownload?.active)}
                      onClick={onApplyUpdate}
                      className="morph-accent-btn min-h-[42px] shrink-0 whitespace-nowrap rounded-xl border border-[var(--accent)]/60 px-3.5 text-xs font-bold disabled:opacity-60"
                    >
                      {updateDownload?.active ? (
                        updateDownload.phase === 'installing' ? (
                          lang === 'tr' ? 'Açılıyor…' : 'Opening…'
                        ) : (
                          <span className="font-mono-num whitespace-nowrap">%{updateDownload.percent}</span>
                        )
                      ) : apkDownloaded ? (
                        t('InstallUpdate', lang)
                      ) : (
                        t('DownloadUpdate', lang)
                      )}
                    </button>
                  );
                })()
              ) : (
                <button
                  type="button"
                  disabled={!isOnline || checkingUpdate || Boolean(updateDownload?.active)}
                  onClick={onCheckUpdate}
                  className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3.5 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)] disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
                  <span>{lang === 'tr' ? 'Güncelleme' : 'Updates'}</span>
                </button>
              )}
            </div>

            {libraryCount > 0 && onClearLibrary && (
              confirmingClearLibrary ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--danger)]/45 bg-[var(--danger)]/10 px-3 py-2">
                  <span className="text-xs font-semibold text-[var(--ink)]">
                    {lang === 'tr' ? 'Kitaplık silinsin mi?' : 'Clear entire library?'}
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={clearingLibrary}
                      onClick={() => setConfirmingClearLibrary(false)}
                      className="min-h-[36px] rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-xs font-semibold text-[var(--ink)] disabled:opacity-50"
                    >
                      {t('Cancel', lang)}
                    </button>
                    <button
                      type="button"
                      disabled={clearingLibrary}
                      onClick={() => void handleConfirmClearLibrary()}
                      className="min-h-[36px] rounded-lg border border-[var(--danger-btn,var(--danger))] bg-[var(--danger-btn,var(--danger))] px-3 text-xs font-bold text-[var(--danger-ink,#ffffff)] disabled:opacity-50"
                    >
                      {clearingLibrary
                        ? lang === 'tr'
                          ? 'Siliniyor…'
                          : 'Clearing…'
                        : lang === 'tr'
                          ? 'Evet, Sil'
                          : 'Confirm'}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmingClearLibrary(true)}
                  className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] text-xs font-bold text-[var(--danger)] transition-colors hover:border-[var(--danger)]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{t('ClearLibrary', lang)}</span>
                </button>
              )
            )}
          </section>
        </div>
      </div>
    );
  }

  const renderStorageSections = () => (
    <>
      {/* Storage Overview & Segmented Category Bar */}
      <section
        data-setting-id="system-storage"
        className={`rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5 space-y-4 ${
          highlightedSettingId === 'system-storage' ? 'morph-search-highlight' : ''
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--inset)] text-[var(--accent)]">
              <HardDrive className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold leading-snug text-[var(--ink)]">
                {lang === 'tr' ? 'Depolama Özeti' : 'Storage Overview'}
              </h2>
              <p className="font-mono-num mt-0.5 text-[11px] text-[var(--muted)]">
                {storageBreakdown.totalCount} {t('FilesCount', lang)} ·{' '}
                {formatBytes(storageBreakdown.totalBytes)}
              </p>
            </div>
          </div>

          {onClearLibrary && storageBreakdown.totalCount > 0 && !confirmingClearLibrary && (
            <button
              type="button"
              onClick={() => setConfirmingClearLibrary(true)}
              className="flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3.5 text-xs font-semibold text-[var(--danger)] transition-colors hover:border-[var(--danger)] active:scale-95"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{lang === 'tr' ? 'Tümünü Sil' : 'Clear All'}</span>
            </button>
          )}
        </div>

        {onClearLibrary && storageBreakdown.totalCount > 0 && confirmingClearLibrary && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--danger)]/45 bg-[var(--danger)]/10 px-3.5 py-2.5">
            <span className="text-xs font-semibold text-[var(--ink)]">
              {lang === 'tr'
                ? 'Tüm kitaplık dosyaları silinsin mi?'
                : 'Delete all files from library?'}
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                disabled={clearingLibrary}
                onClick={() => setConfirmingClearLibrary(false)}
                className="min-h-[36px] rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--ink)] disabled:opacity-50"
              >
                {t('Cancel', lang)}
              </button>
              <button
                type="button"
                disabled={clearingLibrary}
                onClick={() => void handleConfirmClearLibrary()}
                className="min-h-[36px] rounded-lg border border-[var(--danger-btn,var(--danger))] bg-[var(--danger-btn,var(--danger))] px-3 text-xs font-bold text-[var(--danger-ink,#ffffff)] disabled:opacity-50"
              >
                {clearingLibrary
                  ? lang === 'tr'
                    ? 'Siliniyor…'
                    : 'Clearing…'
                  : lang === 'tr'
                    ? 'Evet, Sil'
                    : 'Confirm'}
              </button>
            </div>
          </div>
        )}

        {/* Segmented visual usage bar */}
        <div className="space-y-2">
          <div className="flex h-3 w-full overflow-hidden rounded-full bg-[var(--inset)] border border-[var(--line)]/70">
            {storageBreakdown.totalBytes > 0 ? (
              storageBreakdown.buckets
                .filter((b) => b.bytes > 0)
                .map((b) => (
                  <div
                    key={b.id}
                    style={{
                      width: `${Math.max(3, (b.bytes / storageBreakdown.totalBytes) * 100)}%`,
                      backgroundColor: b.color,
                    }}
                    className="h-full transition-all duration-300 first:rounded-l-full last:rounded-r-full"
                    title={`${lang === 'tr' ? b.labelTr : b.labelEn}: ${formatBytes(b.bytes)}`}
                  />
                ))
            ) : (
              <div className="h-full w-full bg-[var(--inset)]" />
            )}
          </div>

          {storageBreakdown.totalBytes > 0 ? (
            <div className="flex flex-wrap gap-x-3 gap-y-1.5 pt-0.5">
              {storageBreakdown.buckets
                .filter((b) => b.count > 0)
                .map((b) => (
                  <span
                    key={b.id}
                    className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--muted)]"
                  >
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{backgroundColor: b.color}}
                    />
                    <span>{lang === 'tr' ? b.labelTr : b.labelEn}</span>
                    <span className="font-mono-num text-[var(--ink)] font-semibold">
                      {formatBytes(b.bytes)}
                    </span>
                  </span>
                ))}
            </div>
          ) : (
            <p className="text-xs text-[var(--muted)]">
              {lang === 'tr'
                ? 'Kitaplıkta henüz dosya yok. Çıktı aldığında türlere göre burada görünür.'
                : 'No files in your library yet. Exports will appear broken down by type here.'}
            </p>
          )}
        </div>

        {/* Opt-in Offline PDF Core Pack (APK bundled; Web/PWA downloadable & deletable) */}
        {pdfCoreStatus.supported && (
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-[var(--ink)]">
                  {lang === 'tr' ? 'PDF Düzenleme Çekirdeği (Çevrimdışı)' : 'PDF Editing Core (Offline)'}
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                  {pdfCoreStatus.bundled
                    ? lang === 'tr'
                      ? 'APK içine gömülü · %100 çevrimdışı hazır'
                      : 'Bundled in APK · 100% ready offline'
                    : pdfCoreStatus.cached
                      ? lang === 'tr'
                        ? `Önbellekte yüklü · ${formatBytes(pdfCoreStatus.bytes || 7_550_000)}`
                        : `Cached offline · ${formatBytes(pdfCoreStatus.bytes || 7_550_000)}`
                      : lang === 'tr'
                        ? 'İsteğe bağlı çevrimdışı paket (~7.5 MB)'
                        : 'Optional offline package (~7.5 MB)'}
                </p>
              </div>
              {pdfCoreStatus.bundled ? (
                <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-300">
                  <Check className="h-3 w-3" />
                  <span>{lang === 'tr' ? 'Yerleşik' : 'Built-in'}</span>
                </span>
              ) : pdfCoreStatus.cached ? (
                <button
                  type="button"
                  disabled={pdfCoreBusy !== null}
                  onClick={() => void handleDeletePdfCoreOffline()}
                  className="flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--danger)] transition-colors hover:border-[var(--danger)] disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>
                    {pdfCoreBusy === 'delete'
                      ? lang === 'tr'
                        ? 'Siliniyor…'
                        : 'Removing…'
                      : lang === 'tr'
                        ? 'Sil'
                        : 'Delete'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={pdfCoreBusy !== null || !isOnline}
                  onClick={() => void handleDownloadPdfCoreOffline()}
                  className="flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)] disabled:opacity-50"
                >
                  {pdfCoreBusy === 'download' ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin text-[var(--accent-text)]" />
                  ) : (
                    <Download className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                  )}
                  <span>
                    {pdfCoreBusy === 'download'
                      ? lang === 'tr'
                        ? 'İndiriliyor…'
                        : 'Downloading…'
                      : lang === 'tr'
                        ? 'İndir (~7.5 MB)'
                        : 'Download (~7.5 MB)'}
                  </span>
                </button>
              )}
            </div>
            {pdfCoreNotice && (
              <p className="text-[11px] font-medium text-[var(--muted)]">{pdfCoreNotice}</p>
            )}
          </div>
        )}
      </section>

      {/* Category-by-Category Library Breakdown */}
      <section className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5 space-y-3">
        <div>
          <h2 className="text-sm font-extrabold leading-snug text-[var(--ink)]">
            {lang === 'tr' ? 'Kitaplık İçeriği' : 'Library Breakdown'}
          </h2>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            {lang === 'tr'
              ? 'Her dosya türünü ayrı ayrı görüntüle ve temizle.'
              : 'Inspect and clean each media category separately.'}
          </p>
        </div>

        <div className="divide-y divide-[var(--line)]/55 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
          {storageBreakdown.buckets.map((bucket) => {
            const Icon = bucket.Icon;
            const pct =
              storageBreakdown.totalBytes > 0
                ? Math.round((bucket.bytes / storageBreakdown.totalBytes) * 100)
                : 0;
            return (
              <div key={bucket.id} className="p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                      style={{
                        backgroundColor: `${bucket.color}1F`,
                        color: bucket.color,
                      }}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="break-normal text-xs font-bold leading-snug text-[var(--ink)]">
                        {lang === 'tr' ? bucket.labelTr : bucket.labelEn}
                      </p>
                      <p className="font-mono-num mt-0.5 text-[11px] text-[var(--muted)]">
                        {bucket.count} {t('FilesCount', lang)} · {formatBytes(bucket.bytes)}
                        {bucket.bytes > 0 ? ` · %${pct}` : ''}
                      </p>
                    </div>
                  </div>

                  {bucket.count > 0 && onDeleteLibraryItems && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmingBucketId((prev) => (prev === bucket.id ? null : bucket.id))
                      }
                      aria-expanded={confirmingBucketId === bucket.id}
                      className="flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-[11px] font-semibold text-[var(--danger)] transition-colors hover:border-[var(--danger)] active:scale-95"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>{t('Clear', lang)}</span>
                    </button>
                  )}
                </div>

                {bucket.count > 0 && onDeleteLibraryItems && confirmingBucketId === bucket.id && (
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--danger)]/45 bg-[var(--danger)]/10 px-3 py-2">
                    <span className="text-[11px] font-semibold leading-snug text-[var(--ink)]">
                      {lang === 'tr'
                        ? `${bucket.labelTr} kategorisindeki ${bucket.count} dosya (${formatBytes(bucket.bytes)}) silinsin mi?`
                        : `Delete ${bucket.count} files (${formatBytes(bucket.bytes)}) in ${bucket.labelEn}?`}
                    </span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={clearingBucketId === bucket.id}
                        onClick={() => setConfirmingBucketId(null)}
                        className="min-h-[34px] rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-semibold text-[var(--ink)] disabled:opacity-50"
                      >
                        {t('Cancel', lang)}
                      </button>
                      <button
                        type="button"
                        disabled={clearingBucketId === bucket.id}
                        onClick={async () => {
                          setClearingBucketId(bucket.id);
                          try {
                            await onDeleteLibraryItems(bucket.ids);
                            setConfirmingBucketId(null);
                            onShowToast?.(
                              lang === 'tr'
                                ? `${bucket.labelTr} temizlendi (${bucket.count} dosya).`
                                : `${bucket.labelEn} cleared (${bucket.count} files).`
                            );
                          } catch {
                            onShowToast?.(t('ProcessFailed', lang));
                          } finally {
                            setClearingBucketId(null);
                          }
                        }}
                        className="min-h-[34px] rounded-lg border border-[var(--danger-btn,var(--danger))] bg-[var(--danger-btn,var(--danger))] px-2.5 text-[11px] font-bold text-[var(--danger-ink,#ffffff)] disabled:opacity-50"
                      >
                        {clearingBucketId === bucket.id
                          ? lang === 'tr'
                            ? 'Siliniyor…'
                            : 'Clearing…'
                          : lang === 'tr'
                            ? 'Evet, Sil'
                            : 'Confirm'}
                      </button>
                    </div>
                  </div>
                )}

                {bucket.bytes > 0 && (
                  <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface)]">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.max(4, pct)}%`,
                        backgroundColor: bucket.color,
                      }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Projects & App Quota — Single Hairline Card */}
      <section className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5 space-y-3">
        <h2 className="text-sm font-extrabold leading-snug text-[var(--ink)]">
          {lang === 'tr' ? 'Projeler & Alan' : 'Projects & Quota'}
        </h2>

        <div className="divide-y divide-[var(--line)]/55 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
          <div className="flex items-center justify-between gap-2 px-3.5 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                <Film className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[var(--ink)]">
                  {lang === 'tr' ? 'Video Projeleri' : 'Video Projects'}
                </p>
                <p className="font-mono-num mt-0.5 text-[11px] text-[var(--muted)]">
                  {savedProjectCount} {lang === 'tr' ? 'kayıtlı proje' : 'saved projects'}
                </p>
              </div>
            </div>
            {savedProjectCount > 0 && (
              <button
                type="button"
                disabled={clearingProjects}
                onClick={() => void handleClearSavedProjects()}
                className="flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-[11px] font-semibold text-[var(--danger)] transition-colors hover:border-[var(--danger)] disabled:opacity-50"
              >
                <Trash2 className="h-3 w-3" />
                <span>{t('Clear', lang)}</span>
              </button>
            )}
          </div>

          {storageEstimate && storageEstimate.quota > 0 && (
            <div className="space-y-2 px-3.5 py-3">
              <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
                <span>{lang === 'tr' ? 'Uygulama Alan Kullanımı' : 'App Storage Usage'}</span>
                <span className="font-mono-num font-semibold text-[var(--ink)]">
                  {formatBytes(storageEstimate.usage)} / {formatBytes(storageEstimate.quota)}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface)]">
                <div
                  className="morph-accent-solid h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.max(
                      2,
                      Math.min(100, (storageEstimate.usage / storageEstimate.quota) * 100)
                    )}%`,
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </section>
    </>
  );

  return (
    <div
      className="mx-auto w-full max-w-4xl px-3 pb-36 pt-5 sm:px-6 lg:pb-12 lg:pt-8 [@media(max-height:500px)]:pb-[calc(2.5rem+var(--morph-safe-bottom,0px))] [@media(max-height:500px)]:pt-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label={t('Back', lang)}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] transition-colors hover:border-[var(--accent)] active:scale-95"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
          <h1 className="truncate text-2xl font-bold tracking-tight text-[var(--ink)] sm:text-3xl">
            {t('Settings', lang)}
          </h1>
        </div>
        <button
          type="button"
          onClick={handleCycleScreenOrientation}
          aria-label={`${lang === 'tr' ? 'Ekran Döndürme' : 'Screen Rotation'}: ${orientationModeLabel}`}
          title={orientationModeLabel}
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border transition-colors active:scale-95 ${
            screenOrientationLock !== 'auto'
              ? 'border-[var(--accent)] bg-[var(--accent)]/16 text-[var(--accent-text)]'
              : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]/60'
          }`}
        >
          <OrientationLockIcon mode={screenOrientationLock} className="h-5 w-5" />
        </button>
      </div>

      {/* Settings Search Bar (enabled by default; toggleable in Appearance -> Interface) */}
      {prefs.expSettingsSearch !== false && (() => {
        const searchRegistry: SettingsSearchItem[] = [
          {
            id: 'appearance-lang-mode',
            tab: 'appearance',
            tabLabelTr: 'Görünüm',
            tabLabelEn: 'Appearance',
            titleTr: 'Dil & Basit Mod',
            titleEn: 'Language & Simple Mode',
            keywordsTr: 'görünüm dil türkçe ingilizce basit mod sade arayüz',
            keywordsEn: 'appearance language simple mode minimal ui',
          },
          {
            id: 'appearance-themes',
            tab: 'appearance',
            tabLabelTr: 'Görünüm',
            tabLabelEn: 'Appearance',
            titleTr: 'Temalar & Açık / Koyu Mod',
            titleEn: 'Themes & Light / Dark Mode',
            keywordsTr: 'tema renk açık koyu sistem gece gündüz görünüm',
            keywordsEn: 'theme dark light system colors appearance',
          },
          {
            id: 'appearance-wheel',
            tab: 'appearance',
            tabLabelTr: 'Görünüm',
            tabLabelEn: 'Appearance',
            titleTr: 'Hızlı Çark Tasarımı, Dış Şekil & Prizma',
            titleEn: 'Quick Wheel Design, Outer Shape & Prism',
            keywordsTr: 'çark dış şekil iç tasarım açılır çark prizma konum görünüm',
            keywordsEn: 'wheel outer shape inner prism design position appearance',
            accordionKey: 'appearance-wheel',
          },
          {
            id: 'appearance-interface',
            tab: 'appearance',
            tabLabelTr: 'Görünüm',
            tabLabelEn: 'Appearance',
            titleTr: 'Arayüz Ölçeği & Arama',
            titleEn: 'UI Scale & Search',
            keywordsTr: 'ölçek yazı boyutu otomatik cihaz uyumu köşe yumuşaklığı hareket azaltma titreşim arama görünüm',
            keywordsEn: 'scale font size auto device adaptive corner softness reduced motion haptics search appearance',
            accordionKey: 'appearance-interface',
          },
          {
            id: 'appearance-progress-placement',
            tab: 'appearance',
            tabLabelTr: 'Görünüm',
            tabLabelEn: 'Appearance',
            titleTr: 'İlerleme yerleşimi & İşlem Penceresi Detayı',
            titleEn: 'Progress placement & Card Detail',
            keywordsTr: 'ilerleme yerleşimi alt bar kapsül işlem penceresi detayı standart ayrıntılı teknik indirme dönüştürme çubuğu görünüm',
            keywordsEn: 'progress placement bottom bar capsule detail level standard detailed technical floating',
            accordionKey: 'appearance-interface',
          },
          {
            id: 'appearance-studio-layout',
            tab: 'appearance',
            tabLabelTr: 'Görünüm',
            tabLabelEn: 'Appearance',
            titleTr: 'Stüdyo & Kitaplık Şeritleri',
            titleEn: 'Studio & Library Strips',
            keywordsTr: 'stüdyo şeritleri kitaplık klasörler pano sonuç zinciri',
            keywordsEn: 'studio strips library folders clipboard result chain',
            accordionKey: 'appearance-studio-layout',
          },
          {
            id: 'studio-video',
            tab: 'studio',
            tabLabelTr: 'Stüdyo',
            tabLabelEn: 'Studio',
            titleTr: 'Video Düzenleyici & Akıllı Önizleme',
            titleEn: 'Video Editor & Smart Preview',
            keywordsTr: 'stüdyo video düzenleyici sinema çarkı armadillo oynatma boyut akıllı panel önizleme yüksekliği donanım hızlandırma mediacodec libx264 kodlayıcı',
            keywordsEn: 'studio video editor cinema wheel armadillo controls smart panel preview height hardware acceleration mediacodec libx264 encoder',
            accordionKey: 'studio-video',
          },
          {
            id: 'studio-timeline',
            tab: 'studio',
            tabLabelTr: 'Stüdyo',
            tabLabelEn: 'Studio',
            titleTr: 'Zaman Çizelgesi (Ses-Video, Dalga Formu & Kompakt)',
            titleEn: 'Timeline (Audio-Video, Waveform & Compact)',
            keywordsTr: 'stüdyo zaman çizelgesi timeline ses dalga formu waveform düzen kompakt video',
            keywordsEn: 'studio timeline audio waveform layout compact video',
            accordionKey: 'studio-timeline',
          },
          {
            id: 'studio-audio',
            tab: 'studio',
            tabLabelTr: 'Stüdyo',
            tabLabelEn: 'Studio',
            titleTr: 'Ses Stüdyosu Varsayılanları (EQ & Efektler)',
            titleEn: 'Audio Studio Defaults (EQ & Effects)',
            keywordsTr: 'stüdyo ses ekolayzer eq efekt dengeleme kompresör sessizlik',
            keywordsEn: 'studio audio equalizer eq effects normalize compressor silence',
            accordionKey: 'studio-audio',
          },
          {
            id: 'studio-image',
            tab: 'studio',
            tabLabelTr: 'Stüdyo',
            tabLabelEn: 'Studio',
            titleTr: 'Görsel Stüdyosu (Format, KB & Arka Plan)',
            titleEn: 'Image Studio (Format, KB & Background)',
            keywordsTr: 'stüdyo görsel fotoğraf webp avif hedef boyut sıkıştırma',
            keywordsEn: 'studio image photo webp avif target kb compression',
            accordionKey: 'studio-image',
          },
          {
            id: 'studio-workflow',
            tab: 'studio',
            tabLabelTr: 'Stüdyo',
            tabLabelEn: 'Studio',
            titleTr: 'Kısayollar & Otomasyon Tarifleri',
            titleEn: 'Shortcuts & Automation Pipelines',
            keywordsTr: 'stüdyo sabitlenen kısayollar tarif zinciri otomasyon',
            keywordsEn: 'studio pinned shortcuts pipelines recipes',
            accordionKey: 'studio-workflow',
          },
          {
            id: 'downloads-engines',
            tab: 'downloads',
            tabLabelTr: 'İndirmeler',
            tabLabelEn: 'Downloads',
            titleTr: 'İndirme Motorları (Yerleşik, yt-dlp, NewPipe, Cobalt)',
            titleEn: 'Download Engines (Built-in, yt-dlp, NewPipe, Cobalt)',
            keywordsTr: 'indirmeler motor ytdlp newpipe cobalt yerel test önerilen motor gradyan vurgusu',
            keywordsEn: 'downloads engine ytdlp newpipe cobalt test recommended engine gradient glow',
          },
          {
            id: 'downloads-prefs',
            tab: 'downloads',
            tabLabelTr: 'İndirmeler',
            tabLabelEn: 'Downloads',
            titleTr: 'Wi-Fi, Mobil Veri Sınırı, Kalite & Hata Danışmanı',
            titleEn: 'Wi-Fi Only, Cellular Limit, Quality & Error Advisor',
            keywordsTr: 'indirmeler wifi mobil veri kalite 1080p 720p hız yedek motor hata danışmanı',
            keywordsEn: 'downloads wifi cellular quality fallback error advisor fragments speed',
            accordionKey: 'downloads-prefs',
          },
          {
            id: 'downloads-accelerator',
            tab: 'downloads',
            tabLabelTr: 'İndirmeler',
            tabLabelEn: 'Downloads',
            titleTr: 'Hızlandırıcı & Otomatik Klasörleme',
            titleEn: 'Accelerator & Auto-Sorting',
            keywordsTr: 'indirmeler hızlandırıcı range devam önbellek kategori kural',
            keywordsEn: 'downloads accelerator range resume cache categorize rules',
            accordionKey: 'downloads-accelerator',
          },
          {
            id: 'downloads-defaults',
            tab: 'downloads',
            tabLabelTr: 'İndirmeler',
            tabLabelEn: 'Downloads',
            titleTr: 'İndirici Varsayılanları, Platform Tanıma & SponsorBlock',
            titleEn: 'Downloader Defaults, Platform Detect & SponsorBlock',
            keywordsTr: 'indirmeler platform tanıma sponsorblock altyazı çerez cookie geçmiş kuyruk',
            keywordsEn: 'downloads platform detect sponsorblock subtitles cookie history queue',
            accordionKey: 'downloads-defaults',
          },
          {
            id: 'downloads-shield',
            tab: 'downloads',
            tabLabelTr: 'İndirmeler',
            tabLabelEn: 'Downloads',
            titleTr: 'Akış Avcısı & İndirme Kalkanı (13 Modül)',
            titleEn: 'Browser Sniffer & Download Shield (13 Modules)',
            keywordsTr: 'indirmeler akış avcısı kalkan reklam 403 hls dash modül',
            keywordsEn: 'downloads sniffer shield adblock hls dash 403 modules',
            accordionKey: 'downloads-shield',
          },
          {
            id: 'downloads-server',
            tab: 'downloads',
            tabLabelTr: 'İndirmeler',
            tabLabelEn: 'Downloads',
            titleTr: 'İsteğe Bağlı Sunucu (Python Morph Server)',
            titleEn: 'Optional Server (Python Morph Server)',
            keywordsTr: 'indirmeler sunucu server url token bağlantı test ffmpeg libreoffice',
            keywordsEn: 'downloads server url token connection test ffmpeg libreoffice',
          },
          {
            id: 'downloads-diagnostics',
            tab: 'downloads',
            tabLabelTr: 'İndirmeler',
            tabLabelEn: 'Downloads',
            titleTr: 'Tanılama & İndirme Kayıtları (Loglar)',
            titleEn: 'Diagnostics & Download Logs',
            keywordsTr: 'tanılama log kayıt hata rapor kopyala paylaş diagnostics',
            keywordsEn: 'diagnostics logs error reports copy share debug',
          },
          {
            id: 'permissions-card',
            tab: 'permissions',
            tabLabelTr: 'İzinler',
            tabLabelEn: 'Permissions',
            titleTr: 'Uygulama İzinleri (Depolama, Medya, Bildirim, Pano)',
            titleEn: 'App Permissions (Storage, Media, Notifications, Clipboard)',
            keywordsTr: 'izinler depolama medya galeri bildirim pano hızlı yapıştır',
            keywordsEn: 'permissions storage media notifications clipboard paste',
          },
          ...(expUnlocked && expTabVisible
            ? [
                {
                  id: 'experimental-beta-engines',
                  tab: 'experimental' as const,
                  tabLabelTr: 'Deneysel',
                  tabLabelEn: 'Experimental',
                  titleTr: 'Beta Motorlar (FFmpeg & Ses Dışa Aktarım)',
                  titleEn: 'Beta Engines (FFmpeg & Audio Export)',
                  keywordsTr: 'deneysel beta motor ffmpeg pip ses dsp canlı önizleme',
                  keywordsEn: 'experimental beta engines ffmpeg pip audio dsp live preview',
                  accordionKey: 'experimental-beta-engines',
                },
                {
                  id: 'experimental-launcher',
                  tab: 'experimental' as const,
                  tabLabelTr: 'Deneysel',
                  tabLabelEn: 'Experimental',
                  titleTr: 'Kademeli Başlatıcı (Cascading Launcher)',
                  titleEn: 'Cascading Launcher',
                  keywordsTr: 'deneysel kademeli başlatıcı cascading launcher menü çark',
                  keywordsEn: 'experimental cascading launcher alt launcher menu wheel',
                  accordionKey: 'experimental-launcher',
                },
                {
                  id: 'experimental-wheel-fx',
                  tab: 'experimental' as const,
                  tabLabelTr: 'Deneysel',
                  tabLabelEn: 'Experimental',
                  titleTr: 'Çark Efektleri (Yanma & Çift Dönüş)',
                  titleEn: 'Wheel Effects (Burn & Dual-Layer Spin)',
                  keywordsTr: 'deneysel çark efektleri yanma burn dönüş spin fx',
                  keywordsEn: 'experimental wheel fx effects burn spin animation',
                  accordionKey: 'experimental-wheel-fx',
                },
                {
                  id: 'experimental-ui',
                  tab: 'experimental' as const,
                  tabLabelTr: 'Deneysel',
                  tabLabelEn: 'Experimental',
                  titleTr: 'Arayüz Deneyleri, Aurora & Arama',
                  titleEn: 'UI Experiments, Aurora & Search',
                  keywordsTr: 'deneysel arama dokunma sesleri aurora ortam ışığı terminal sekme geçiş depolama',
                  keywordsEn: 'experimental search sounds aurora ambient glow terminal tab transition storage',
                  accordionKey: 'experimental-ui',
                },
                {
                  id: 'experimental-folder-labels',
                  tab: 'experimental' as const,
                  tabLabelTr: 'Deneysel',
                  tabLabelEn: 'Experimental',
                  titleTr: 'Klasör Etiketlerini Göster',
                  titleEn: 'Show Folder Labels',
                  keywordsTr: 'deneysel klasör etiketleri kitaplık çubuk simge ad',
                  keywordsEn: 'experimental folder labels library bar icon names',
                  accordionKey: 'experimental-ui',
                },
                {
                  id: 'experimental-downloader',
                  tab: 'experimental' as const,
                  tabLabelTr: 'Deneysel',
                  tabLabelEn: 'Experimental',
                  titleTr: 'Deneysel Bağlantı İndirici & Kapsül',
                  titleEn: 'Experimental Link Downloader & Capsule',
                  keywordsTr: 'deneysel bağlanti indirici kapsül akış avcısı hızlandırıcı',
                  keywordsEn: 'experimental link downloader capsule sniffer metrics',
                  accordionKey: 'experimental-downloader',
                },
                {
                  id: 'experimental-debrid',
                  tab: 'experimental' as const,
                  tabLabelTr: 'Deneysel',
                  tabLabelEn: 'Experimental',
                  titleTr: 'Debrid & Bulut Çözücüler (Real-Debrid / AllDebrid)',
                  titleEn: 'Debrid & Cloud Resolvers (Real-Debrid / AllDebrid)',
                  keywordsTr: 'deneysel debrid real-debrid alldebrid bulut çözücü cloud resolver api',
                  keywordsEn: 'experimental debrid real-debrid alldebrid cloud resolvers api',
                  accordionKey: 'experimental-downloader',
                },
              ]
            : []),
          {
            id: 'system-storage',
            tab: (dedicatedStorageTab ? 'storage' : 'system') as 'storage' | 'system',
            tabLabelTr: dedicatedStorageTab ? 'Depolama' : 'Sistem',
            tabLabelEn: dedicatedStorageTab ? 'Storage' : 'System',
            titleTr: 'Depolama Özeti, Kitaplık & Video Projeleri',
            titleEn: 'Storage Overview, Library & Video Projects',
            keywordsTr: 'depolama kitaplık temizle tümünü sil video projeleri alan kota önbellek',
            keywordsEn: 'storage library clear all video projects quota cache breakdown',
          },
          {
            id: 'system-updates',
            tab: 'system',
            tabLabelTr: 'Sistem',
            tabLabelEn: 'System',
            titleTr: 'Sürüm, Güncelleme & Uygulama İndirme',
            titleEn: 'Version, Updates & App Download',
            keywordsTr: 'sistem sürüm güncelleme uygulama indir kur apk github depo hakkında',
            keywordsEn: 'system version update download install app apk github repository about',
          },
          {
            id: 'system-backup',
            tab: 'system',
            tabLabelTr: 'Sistem',
            tabLabelEn: 'System',
            titleTr: 'Ayarlar & Tarifler Yedeği (JSON)',
            titleEn: 'Settings & Recipes Backup (JSON)',
            keywordsTr: 'yedek dışa aktar içe aktar geri yükle json ayarlar tarifler klasörler',
            keywordsEn: 'backup export import restore json settings recipes pipelines folders',
          },
          {
            id: 'system-developer',
            tab: 'system',
            tabLabelTr: 'Sistem',
            tabLabelEn: 'System',
            titleTr: 'Geliştirici & İletişim (@ucanbizon)',
            titleEn: 'Developer & Contact (@ucanbizon)',
            keywordsTr: 'sistem geliştirici ucanbizon telegram',
            keywordsEn: 'system developer ucanbizon telegram',
          },
        ];

        const normQuery = normalizeSearchTr(settingsSearchQuery);
        const isSearching = normQuery.length >= 2;
        const matchedItems = isSearching
          ? searchRegistry.filter((entry) => {
              const hay = normalizeSearchTr(
                `${entry.tabLabelTr} ${entry.tabLabelEn} ${entry.titleTr} ${entry.titleEn} ${entry.keywordsTr} ${entry.keywordsEn}`
              );
              return normQuery.split(/\s+/).every((part) => hay.includes(part));
            })
          : [];

        const handleJumpToSearchHit = (entry: SettingsSearchItem) => {
          selectCategory(entry.tab);
          if (entry.accordionKey === 'appearance-wheel') {
            setWheelExpanded(true);
          }
          if (entry.id === 'downloads-server') {
            setServerExpanded(true);
          }
          if (entry.id === 'downloads-diagnostics') {
            setDiagExpanded(true);
          }
          if (entry.id === 'experimental-debrid') {
            setExpDlBranch('engine');
          }
          if (entry.accordionKey) {
            const key = entry.accordionKey;
            setAccordionSignals({[key]: Date.now()});
            window.setTimeout(() => {
              setAccordionSignals((prev) => {
                if (!(key in prev)) return prev;
                const next = {...prev};
                delete next[key];
                return next;
              });
            }, 350);
          }
          window.requestAnimationFrame(() => {
            window.setTimeout(() => {
              const targetEl = document.querySelector<HTMLElement>(
                `[data-setting-id="${entry.id}"]`
              );
              if (targetEl) {
                targetEl.scrollIntoView({behavior: 'smooth', block: 'center'});
                setHighlightedSettingId(entry.id);
                if (highlightTimerRef.current !== null) {
                  window.clearTimeout(highlightTimerRef.current);
                }
                highlightTimerRef.current = window.setTimeout(() => {
                  setHighlightedSettingId(null);
                  highlightTimerRef.current = null;
                }, 1600);
              }
            }, 90);
          });
        };

        return (
          <div className="mt-3.5 space-y-2">
            <div className="flex min-h-[48px] items-center gap-2.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3.5 transition-colors focus-within:border-[var(--accent)]">
              <Search className="h-4 w-4 shrink-0 text-[var(--muted)]" />
              <input
                type="search"
                value={settingsSearchQuery}
                onChange={(e) => setSettingsSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && matchedItems.length > 0) {
                    e.preventDefault();
                    handleJumpToSearchHit(matchedItems[0]);
                  }
                }}
                placeholder={lang === 'tr' ? 'Ayarlarda ara…' : 'Search settings…'}
                aria-label={lang === 'tr' ? 'Ayarlarda ara…' : 'Search settings…'}
                className="morph-search-clean min-h-[44px] min-w-0 flex-1 bg-transparent text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none"
              />
              {settingsSearchQuery.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSettingsSearchQuery('')}
                  aria-label={t('Clear', lang)}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--muted)] hover:bg-[var(--inset)] hover:text-[var(--ink)]"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {isSearching && (
              <div className="divide-y divide-[var(--line)]/60 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)] shadow-md">
                {matchedItems.length === 0 ? (
                  <p className="px-4 py-3 text-xs font-medium text-[var(--muted)]">
                    {lang === 'tr'
                      ? 'Sonuç yok — başka bir kelime dene'
                      : 'No results — try another keyword'}
                  </p>
                ) : (
                  <>
                    <div className="flex items-center justify-between bg-[var(--inset)]/70 px-4 py-2 text-[11px] font-semibold text-[var(--muted)]">
                      <span>
                        {lang === 'tr'
                          ? `${matchedItems.length} eşleşen ayar`
                          : `${matchedItems.length} matching settings`}
                      </span>
                      <span>{lang === 'tr' ? 'Gitmek için dokun' : 'Tap to jump'}</span>
                    </div>
                    {matchedItems.map((entry) => (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => handleJumpToSearchHit(entry)}
                        className="flex min-h-[48px] w-full items-center justify-between gap-2 px-4 py-2.5 text-left transition-colors hover:bg-[var(--inset)]"
                      >
                        <span className="min-w-0 flex-1 break-normal text-xs font-semibold text-[var(--ink)]">
                          <span className="font-bold text-[var(--accent-text)]">
                            {lang === 'tr' ? entry.tabLabelTr : entry.tabLabelEn}
                          </span>
                          <span aria-hidden="true" className="mx-1.5 text-[var(--muted)]">
                            ›
                          </span>
                          <span>{lang === 'tr' ? entry.titleTr : entry.titleEn}</span>
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-lg bg-[var(--accent-soft)] px-2 py-1 text-[11px] font-bold text-[var(--accent-text)]">
                          {lang === 'tr' ? 'Git' : 'Go'}
                          <ChevronRight className="h-3.5 w-3.5" />
                        </span>
                      </button>
                    ))}
                  </>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* Expanding Icon Tab Bar — active tab smoothly expands to fit its full label on mobile */}
      <MorphTabBar
        ariaLabel={t('Settings', lang)}
        items={categories}
        activeId={category}
        onChange={selectCategory}
        transitionMode={prefs.expTabTransition ?? 'instant'}
        className="mt-4 md:inline-flex md:w-auto md:gap-1.5"
      />

      <div key={category} className="relative isolate">
      {/* CATEGORY STUDIO: VIDEO, AUDIO, IMAGE DEFAULTS & WORKFLOW */}
      {category === 'studio' && (
        <div className="space-y-4">
          <SettingsProTab
            prefs={prefs}
            lang={lang}
            onChangePrefs={onChangePrefs}
            onShowToast={onShowToast}
            onPinnedChanged={onPinnedChanged}
            forceOpenSignals={accordionSignals}
          />

          {/* Optional On-Demand Local AI Model Manager (enabled via Settings -> Experimental -> Other #15) */}
          {Boolean(prefs.expLocalAiModels) && (
            <React.Suspense
              fallback={
                <div className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 text-xs text-[var(--muted)]">
                  {lang === 'tr' ? 'Yerel AI Yöneticisi yükleniyor…' : 'Loading Local AI Manager…'}
                </div>
              }
            >
              <LocalAiModelsPanel lang={lang} onShowToast={onShowToast} />
            </React.Suspense>
          )}
        </div>
      )}

      {/* CATEGORY 1: APPEARANCE — CLEAN HIERARCHY, LIVE WHEEL PREVIEW & MINIMAL CONTROLS */}
      {category === 'appearance' && (
        <div className="mt-4 space-y-4">
          {/* Compact Top Bar: Language + Simple Mode */}
          <section className="grid grid-cols-1 divide-y divide-[var(--line)]/65 overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)] sm:grid-cols-2 sm:divide-x sm:divide-y-0">
            {/* Language Switcher */}
            <div className="flex min-h-[60px] items-center justify-between gap-3 px-4 py-3">
              <span className="text-sm font-bold text-[var(--ink)]">{t('Language', lang)}</span>
              <div className="inline-flex gap-1 rounded-xl bg-[var(--inset)] p-1 ring-1 ring-[var(--line)]/70">
                {(
                  [
                    ['tr', 'TR'],
                    ['en', 'EN'],
                  ] as const
                ).map(([code, label]) => {
                  const active = prefs.lang === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChangePrefs((p) => ({...p, lang: code}))}
                      className={`min-h-[36px] rounded-lg border px-3 text-xs font-bold transition-all whitespace-nowrap break-normal ${
                        active
                          ? 'border-[var(--accent)]/60 bg-[var(--surface)] text-[var(--accent-text)] shadow-sm'
                          : 'border-[var(--line)]/60 bg-[var(--surface)]/35 text-[var(--muted)] hover:border-[var(--accent)]/40 hover:text-[var(--ink)]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Simple Mode Compact Switch */}
            <button
              type="button"
              data-setting-id="appearance-lang-mode"
              onClick={() => {
                const next = !simpleMode;
                onChangePrefs((p) => ({...p, simpleMode: next}));
              }}
              role="switch"
              aria-checked={Boolean(prefs.simpleMode)}
              data-active={simpleMode ? 'true' : 'false'}
              className="morph-setting-row flex min-h-[60px] w-full items-center justify-between gap-3 px-4 py-3 text-left"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                    simpleMode
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'bg-[var(--inset)] text-[var(--muted)]'
                  }`}
                >
                  <Sparkles className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold leading-snug text-[var(--ink)]">
                    {lang === 'tr' ? 'Basit Mod' : 'Simple Mode'}
                  </p>
                  <p className="break-normal text-[11px] leading-snug text-[var(--muted)]">
                    {lang === 'tr' ? 'Sade arayüzü açar' : 'Minimal clean UI'}
                  </p>
                </div>
              </div>
              <span className="morph-switch shrink-0" data-checked={simpleMode ? 'true' : 'false'}>
                <span className="morph-switch-thumb" />
              </span>
            </button>
          </section>

          {/* Instant Recovery Banner when Home Quick Wheel is hidden */}
          {prefs.showQuickWheel === false && (
            <section className="flex flex-col gap-3 rounded-2xl border border-[var(--accent)]/45 bg-[var(--accent)]/10 p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-2.5">
                <EyeOff className="h-4.5 w-4.5 shrink-0 text-[var(--accent)]" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[var(--ink)]">
                    {t('QuickWheelHiddenBannerTitle', lang)}
                  </p>
                  <p className="text-[11px] leading-snug text-[var(--muted)]">
                    {t('QuickWheelHiddenBannerDesc', lang)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onChangePrefs((p) => ({...p, showQuickWheel: true}));
                  onShowToast?.(t('QuickWheelEnabledToast', lang));
                }}
                className="morph-accent-btn flex min-h-[36px] w-full shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[var(--accent)]/60 px-3.5 text-xs font-bold whitespace-nowrap sm:w-auto"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>{t('QuickWheelEnableNow', lang)}</span>
              </button>
            </section>
          )}

          {/* 1. Theme Mode & Presets */}
          <section
            data-setting-id="appearance-themes"
            className={`rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 ${
              highlightedSettingId === 'appearance-themes' ? 'morph-search-highlight' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Palette className="h-4.5 w-4.5 text-[var(--accent-text)]" />
                <h2 className="text-sm font-bold text-[var(--ink)] sm:text-base">{t('Themes', lang)}</h2>
              </div>

              <div className="flex items-center gap-2">
                <div className="inline-flex gap-1 rounded-xl bg-[var(--inset)] p-1 ring-1 ring-[var(--line)]/70">
                  <button
                    type="button"
                    onClick={() => onChangePrefs((p) => ({...p, theme: 'system'}))}
                    aria-pressed={prefs.theme === 'system'}
                    title={t('ThemeModeSystem', lang)}
                    aria-label={t('ThemeModeSystem', lang)}
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-all active:scale-95 ${
                      prefs.theme === 'system'
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)] shadow-sm'
                        : 'border-transparent bg-transparent text-[var(--muted)] hover:border-[var(--line)] hover:bg-[var(--surface)]/60 hover:text-[var(--ink)]'
                    }`}
                  >
                    <Monitor className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={toggleDayNightTheme}
                    aria-pressed={dayNightSelected}
                    title={dayNightActionLabel}
                    aria-label={dayNightActionLabel}
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-all active:scale-95 ${
                      dayNightSelected
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)] shadow-sm'
                        : 'border-transparent bg-transparent text-[var(--muted)] hover:border-[var(--line)] hover:bg-[var(--surface)]/60 hover:text-[var(--ink)]'
                    }`}
                  >
                    {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setShowAllThemes((v) => !v)}
                  className="min-h-[40px] rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-[11px] font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)]/60 whitespace-nowrap"
                >
                  {showAllThemes
                    ? lang === 'tr' ? 'Daralt' : 'Collapse'
                    : lang === 'tr' ? 'Genişlet' : 'Expand'}
                </button>
              </div>
            </div>

            {(() => {
              const activeId = getPreset(prefs.preset).id;
              const activeIdx = Math.max(0, THEME_PRESETS.findIndex((p) => p.id === activeId));
              const collapsedStart = Math.max(
                0,
                Math.min(Math.max(0, THEME_PRESETS.length - 3), Math.floor(activeIdx / 3) * 3)
              );
              const visibleThemes = showAllThemes
                ? THEME_PRESETS
                : THEME_PRESETS.slice(collapsedStart, collapsedStart + 3);
              return (
            <div
              role="radiogroup"
              aria-label={t('Themes', lang)}
              className={
                showAllThemes
                  ? 'mt-3.5 grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-6'
                  : 'mt-3.5 grid grid-cols-3 gap-2.5'
              }
            >
              {visibleThemes.map((preset) => {
                const pal = isDark ? preset.dark : preset.light;
                const selected = activeId === preset.id;
                const checkBadge = getAccentButtonAppearance(pal.accent);
                const presetLabel = lang === 'tr' ? preset.nameTr : preset.nameEn;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    title={presetLabel}
                    onClick={() => onChangePrefs((p) => ({...p, preset: preset.id}))}
                    className="group flex min-w-0 flex-col items-stretch text-left"
                  >
                    <div
                      className={`relative flex aspect-[4/3] w-full flex-col overflow-hidden rounded-xl border-2 transition-transform duration-150 group-active:scale-[0.97] ${
                        selected
                          ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/35 shadow-md'
                          : 'border-[var(--line)] hover:border-[var(--accent)]/50'
                      }`}
                      style={{
                        background: `linear-gradient(180deg, ${pal.paper} 0%, ${pal.sidebar} 100%)`,
                      }}
                    >
                      <div
                        className="flex h-3.5 shrink-0 items-center justify-between border-b px-1.5"
                        style={{borderColor: pal.line, backgroundColor: pal.paper}}
                      >
                        <div className="flex items-center gap-1">
                          <span
                            className="h-1.5 w-1.5 rounded-sm"
                            style={{background: `linear-gradient(135deg, ${pal.accent}, ${pal.accentEnd})`}}
                          />
                          <span className="h-1 w-4 rounded-full" style={{backgroundColor: pal.ink, opacity: 0.75}} />
                        </div>
                        <span className="h-1 w-2 rounded-full" style={{backgroundColor: pal.muted, opacity: 0.5}} />
                      </div>

                      <div className="flex flex-1 flex-col justify-between p-1.5">
                        <div className="space-y-1">
                          <div className="h-1.5 w-4/5 rounded-full" style={{backgroundColor: pal.ink, opacity: 0.85}} />
                          <div className="h-1 w-3/5 rounded-full" style={{backgroundColor: pal.muted, opacity: 0.55}} />
                        </div>
                        <div
                          className="h-2.5 w-full rounded-full"
                          style={{background: `linear-gradient(135deg, ${pal.accent}, ${pal.accentEnd})`}}
                        />
                      </div>

                      {selected && (
                        <span
                          className="absolute right-1 top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full shadow"
                          style={{
                            backgroundColor: checkBadge.bg,
                            color: checkBadge.ink,
                          }}
                        >
                          <Check className="h-2 w-2" />
                        </span>
                      )}
                    </div>
                    <p
                      className={`mt-1 break-normal text-center text-[10.5px] leading-tight ${
                        selected ? 'font-extrabold text-[var(--accent-text)]' : 'font-semibold text-[var(--muted)]'
                      }`}
                    >
                      {presetLabel}
                    </p>
                  </button>
                );
              })}
            </div>
              );
            })()}
          </section>

          {/* 2. Quick Wheel Appearance — Live Preview, Segmented Position, 16 Outer Shapes (4x4) & 16 Inner Icons (4x4) */}
          {!simpleMode && (() => {
            const legacyRoundInnerMap: Partial<Record<WheelIconStylePref, WheelInnerStylePref>> = {
              morph: 'morph_m',
              gear: 'gear_hub',
              compass: 'polar_star',
              hex: 'hex_core',
            };
            const activeOuterId: WheelIconStylePref = normalizeWheelOuterShape(wheelIconStyle);
            const effectiveInner: WheelInnerStylePref =
              wheelInnerStyle !== 'auto'
                ? wheelInnerStyle
                : legacyRoundInnerMap[wheelIconStyle] ?? 'auto';
            const activeOuterMeta = WHEEL_OUTER_SHAPES.find((s) => s.id === activeOuterId);
            const activeInnerMeta = WHEEL_INNER_STYLES.find((m) => m.id === effectiveInner);
            const activeMenuStyle: WheelMenuStylePref = prefs.wheelMenuStyle ?? 'classic';
            const activeMenuStyleMeta =
              WHEEL_MENU_STYLES.find((m) => m.id === activeMenuStyle) ?? WHEEL_MENU_STYLES[0];
            const wheelEnabled = prefs.showQuickWheel !== false;

            const renderInnerSvg = (coreId: WheelInnerStylePref) => renderWheelInnerCoreSvg(coreId);

            const previewShapeGeom = getWheelOuterShapeGeometry(activeOuterId);
            const previewBadgeStyle: React.CSSProperties =
              activeOuterId === 'diamond'
                ? {transform: 'rotate(45deg) scale(0.84)', borderRadius: '10px'}
                : activeOuterId === 'squircle'
                  ? {borderRadius: '12px'}
                  : activeOuterId === 'pill_dock'
                    ? {width: '50px', height: '32px', borderRadius: '999px'}
                    : previewShapeGeom.clipPath
                      ? {clipPath: previewShapeGeom.clipPath, borderRadius: 0}
                      : {borderRadius: '999px'};

            const effectivePreviewCore: Exclude<WheelInnerStylePref, 'auto'> =
              effectiveInner !== 'auto' ? effectiveInner : resolveAutoWheelInnerCore(wheelIconStyle);

            const previewSvgTransform =
              activeOuterId === 'pill_dock'
                ? undefined
                : [
                    previewShapeGeom.innerOffsetY !== 0
                      ? `translateY(${((previewShapeGeom.innerOffsetY / 100) * 40).toFixed(2)}px)`
                      : '',
                    previewShapeGeom.baseRotationDeg !== 0
                      ? `rotate(${-previewShapeGeom.baseRotationDeg}deg)`
                      : '',
                    previewShapeGeom.innerScale !== 1
                      ? `scale(${previewShapeGeom.innerScale.toFixed(3)})`
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' ') || undefined;

            return (
              <section
                data-setting-id="appearance-wheel"
                className={`overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)] ${
                  highlightedSettingId === 'appearance-wheel' ? 'morph-search-highlight' : ''
                }`}
              >
                {/* Collapsible Header with Live Combined Preview + Clean Inline Visibility Switch */}
                <div className="flex items-center gap-2 px-4 py-3.5 sm:px-5">
                  <button
                    type="button"
                    aria-expanded={wheelExpanded}
                    onClick={() => setWheelExpanded((v) => !v)}
                    className="flex min-h-[44px] min-w-0 flex-1 items-center gap-3 text-left transition-opacity hover:opacity-90"
                  >
                    <div
                      className={`flex h-11 shrink-0 items-center justify-center ${
                        activeOuterId === 'pill_dock' ? 'w-[52px]' : 'w-11'
                      }`}
                    >
                      <span
                        style={previewBadgeStyle}
                        className={`morph-accent-btn relative flex h-10 w-10 items-center justify-center overflow-hidden border-0 transition-all ${
                          previewShapeGeom.clipPath
                            ? 'shadow-sm'
                            : 'shadow-[inset_0_0_0_1px_rgba(255,255,255,0.22),0_1px_2px_rgba(0,0,0,0.2)]'
                        } ${
                          wheelEnabled ? 'opacity-100' : 'opacity-40 grayscale'
                        }`}
                      >
                        {previewShapeGeom.clipPath && (
                          <WheelPolygonBorder shape={activeOuterId} color="rgba(255,255,255,0.24)" width={1} />
                        )}
                        <svg
                          viewBox={activeOuterId === 'pill_dock' ? '0 0 48 24' : '0 0 28 28'}
                          preserveAspectRatio="xMidYMid meet"
                          fill="none"
                          className={`relative z-[4] ${
                            activeOuterId === 'pill_dock' ? 'h-5 w-10' : 'h-5 w-5'
                          }`}
                          style={previewSvgTransform ? {transform: previewSvgTransform} : undefined}
                        >
                          {activeOuterId === 'pill_dock' ? (
                            <>
                              <g transform="translate(14 12) scale(0.72) translate(-14 -14)">
                                {renderInnerSvg(effectivePreviewCore)}
                              </g>
                              <rect x="26" y="7.5" width="14" height="2.4" rx="1.2" fill="currentColor" fillOpacity="0.92" />
                              <rect x="26" y="12.2" width="10" height="2.4" rx="1.2" fill="currentColor" fillOpacity="0.65" />
                              <circle cx="39" cy="13.4" r="1.5" fill="currentColor" />
                            </>
                          ) : (
                            renderInnerSvg(effectivePreviewCore)
                          )}
                        </svg>
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2 className="break-normal text-sm font-bold leading-snug text-[var(--ink)] sm:text-[15px]">
                        {t('WheelFabSectionTitle', lang)}
                      </h2>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[10.5px] font-medium leading-snug text-[var(--muted)]">
                        {Array.from(
                          new Set(
                            [
                              activeOuterMeta ? (lang === 'tr' ? activeOuterMeta.titleTr : activeOuterMeta.titleEn) : '',
                              activeInnerMeta ? (lang === 'tr' ? activeInnerMeta.titleTr : activeInnerMeta.titleEn) : '',
                              lang === 'tr' ? activeMenuStyleMeta.titleTr : activeMenuStyleMeta.titleEn,
                            ].filter(Boolean)
                          )
                        ).map((part, idx) => (
                            <span key={`${part}-${idx}`} className="inline-flex items-center gap-1 whitespace-nowrap">
                              {idx > 0 && <span aria-hidden="true" className="opacity-55">·</span>}
                              <span>{part}</span>
                            </span>
                          ))}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={wheelEnabled}
                    aria-label={t('ShowQuickWheelLabel', lang)}
                    onClick={() => {
                      const nextEnabled = !wheelEnabled;
                      onChangePrefs((p) => ({...p, showQuickWheel: nextEnabled}));
                      onShowToast?.(
                        nextEnabled ? t('QuickWheelEnabledToast', lang) : t('QuickWheelDisabledToast', lang)
                      );
                    }}
                    className="flex min-h-[44px] shrink-0 items-center justify-center rounded-xl px-1 transition-opacity active:opacity-80"
                  >
                    <span className="morph-switch" data-checked={wheelEnabled ? 'true' : 'false'}>
                      <span className="morph-switch-thumb" />
                    </span>
                  </button>

                  <button
                    type="button"
                    aria-expanded={wheelExpanded}
                    aria-label={t('WheelFabSectionTitle', lang)}
                    onClick={() => setWheelExpanded((v) => !v)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[var(--muted)] transition-colors hover:bg-[var(--inset)] hover:text-[var(--ink)]"
                  >
                    <ChevronDown
                      className={`h-4 w-4 transition-transform duration-200 ${
                        wheelExpanded ? 'rotate-180 text-[var(--accent-text)]' : ''
                      }`}
                    />
                  </button>
                </div>

                {wheelExpanded && (
                <div className="border-t border-[var(--line)]/75 px-4 pb-4 pt-3.5 sm:px-5 sm:pb-5">

                {prefs.expAltLauncher && prefs.expAltLauncherForMain === true && (
                  <div className="mt-3.5 flex flex-col gap-2.5 rounded-2xl border border-[var(--accent)]/40 bg-[var(--accent)]/10 p-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="min-w-0 flex-1 text-[11px] font-medium leading-snug text-[var(--ink)]">
                      {lang === 'tr'
                        ? 'Çark düğmesi aktif; dokunulduğunda deneysel başlatıcı açılır.'
                        : 'Wheel button stays active and opens your experimental launcher.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => onChangePrefs((p) => ({...p, expAltLauncherForMain: false}))}
                      className="min-h-[36px] w-full shrink-0 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--ink)] hover:border-[var(--accent)] whitespace-nowrap sm:w-auto"
                    >
                      {lang === 'tr' ? 'Klasik Çarka Dön' : 'Use Classic Wheel'}
                    </button>
                  </div>
                )}

                {/* Position Segmented Bar */}
                {(() => {
                  const sideSteps: readonly WheelSidePref[] = ['left', 'center', 'right'];
                  const sideLabels = [
                    t('WheelSideLeft', lang),
                    t('WheelSideCenter', lang),
                    t('WheelSideRight', lang),
                  ];
                  const idx = Math.max(0, sideSteps.indexOf(wheelSide));
                  return (
                    <div className="mt-4 flex items-center justify-between gap-3">
                      <span className="shrink-0 text-xs font-semibold text-[var(--muted)]">
                        {t('WheelSideLabel', lang)}
                      </span>
                      <div
                        className="grid flex-1 max-w-[320px] grid-cols-3 gap-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] p-1"
                        role="radiogroup"
                        aria-label={t('WheelSideLabel', lang)}
                      >
                        {sideLabels.map((lbl, i) => {
                          const s = sideSteps[i] ?? 'right';
                          const cx = s === 'left' ? 7 : s === 'center' ? 14 : 21;
                          return (
                            <button
                              key={lbl}
                              type="button"
                              role="radio"
                              aria-checked={i === idx}
                              title={lbl}
                              aria-label={lbl}
                              onClick={() =>
                                onChangePrefs((p) => ({
                                  ...p,
                                  wheelSide: s,
                                }))
                              }
                              className={`flex min-h-[36px] items-center justify-center rounded-lg border px-2 transition-colors ${
                                i === idx
                                  ? 'border-[var(--accent)]/60 bg-[var(--surface)] text-[var(--accent-text)] shadow-sm'
                                  : 'border-[var(--line)]/60 bg-[var(--surface)]/35 text-[var(--muted)] hover:border-[var(--accent)]/40 hover:text-[var(--ink)]'
                              }`}
                            >
                              <svg viewBox="0 0 28 18" fill="none" className="h-4 w-7">
                                <rect x="1.5" y="1.5" width="25" height="15" rx="3.5" stroke="currentColor" strokeOpacity="0.4" strokeWidth="1.5" />
                                <circle cx={cx} cy="12" r="2.8" fill="currentColor" />
                              </svg>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                {/* Outer Shape (10 — 5x2 grid across all viewports) */}
                <div className="mt-4 border-t border-[var(--line)]/70 pt-3.5">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--ink)]">
                      {t('WheelIconStyleLabel', lang)}
                    </span>
                    <span className="text-[11px] font-bold text-[var(--accent-text)]">
                      {activeOuterMeta ? (lang === 'tr' ? activeOuterMeta.titleTr : activeOuterMeta.titleEn) : ''}
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {WHEEL_OUTER_SHAPES.map((shape) => {
                      const selected = activeOuterId === shape.id;
                      const shapeTitle = lang === 'tr' ? shape.titleTr : shape.titleEn;
                      return (
                        <button
                          key={shape.id}
                          type="button"
                          title={shapeTitle}
                          aria-label={shapeTitle}
                          onClick={() =>
                            onChangePrefs((p) => {
                              const migratedInner =
                                p.wheelInnerStyle && p.wheelInnerStyle !== 'auto'
                                  ? p.wheelInnerStyle
                                  : (p.wheelIconStyle ? legacyRoundInnerMap[p.wheelIconStyle] : undefined) ?? 'auto';
                              return {
                                ...p,
                                wheelIconStyle: shape.id,
                                wheelInnerStyle: migratedInner,
                                expWheelShape: null,
                              };
                            })
                          }
                          className={`flex min-h-[44px] items-center justify-center rounded-xl border p-2 transition-colors active:scale-[0.95] ${
                            selected
                              ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
                              : 'border-[var(--line)] bg-[var(--inset)]/70 text-[var(--muted)] hover:border-[var(--accent)]/45 hover:text-[var(--ink)]'
                          }`}
                        >
                          <svg
                            viewBox="0 0 28 28"
                            fill="none"
                            className="h-5.5 w-5.5"
                          >
                            {renderWheelOuterOutlineSvg(shape.id)}
                          </svg>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Inner Design (10 — 5x2 grid across all viewports; Auto toggle outside in header) */}
                {(() => {
                  const isAutoInner = effectiveInner === 'auto';
                  const autoCoreMeta = WHEEL_INNER_STYLES.find((m) => m.id === effectivePreviewCore);
                  const activeDisplayLabel = isAutoInner
                    ? autoCoreMeta
                      ? lang === 'tr'
                        ? autoCoreMeta.titleTr
                        : autoCoreMeta.titleEn
                      : ''
                    : activeInnerMeta
                      ? lang === 'tr'
                        ? activeInnerMeta.titleTr
                        : activeInnerMeta.titleEn
                      : '';
                  return (
                    <div className="mt-3.5 border-t border-[var(--line)]/70 pt-3.5">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="text-xs font-semibold text-[var(--ink)]">
                            {lang === 'tr' ? 'İç Tasarım' : 'Inner Icon'}
                          </span>
                          <button
                            type="button"
                            aria-pressed={isAutoInner}
                            onClick={() =>
                              onChangePrefs((p) => ({
                                ...p,
                                wheelIconStyle: activeOuterId,
                                wheelInnerStyle: 'auto',
                                expWheelShape: null,
                              }))
                            }
                            className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[10.5px] font-bold transition-colors active:scale-[0.96] ${
                                isAutoInner
                                ? 'morph-orbit-border border-transparent bg-[var(--inset)] text-[var(--ink)]'
                                : 'border-[var(--line)] bg-[var(--inset)]/70 text-[var(--muted)] hover:border-[var(--accent)]/45 hover:text-[var(--ink)]'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                isAutoInner ? 'bg-[var(--accent)]' : 'bg-current opacity-45'
                              }`}
                            />
                            <span>{lang === 'tr' ? 'Otomatik' : 'Auto'}</span>
                          </button>
                        </div>
                        {activeDisplayLabel && (
                          <span className="break-normal text-[11px] font-bold text-[var(--accent-text)]">
                            {activeDisplayLabel}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-5 gap-1.5">
                        {WHEEL_INNER_STYLES.map((core) => {
                          const isManualSelected = !isAutoInner && effectiveInner === core.id;
                          const isAutoMatched = isAutoInner && effectivePreviewCore === core.id;
                          const coreTitle = lang === 'tr' ? core.titleTr : core.titleEn;
                          return (
                            <button
                              key={core.id}
                              type="button"
                              title={
                                isAutoMatched
                                  ? `${coreTitle} (${lang === 'tr' ? 'Otomatik' : 'Auto'})`
                                  : coreTitle
                              }
                              aria-label={coreTitle}
                              onClick={() =>
                                onChangePrefs((p) => ({
                                  ...p,
                                  wheelIconStyle: activeOuterId,
                                  wheelInnerStyle: core.id,
                                  expWheelShape: null,
                                }))
                              }
                              className={`flex min-h-[44px] items-center justify-center rounded-xl border p-2 transition-colors active:scale-[0.95] ${
                                isManualSelected
                                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)] shadow-xs'
                                  : isAutoMatched
                                    ? 'morph-orbit-border border-transparent bg-[var(--inset)] text-[var(--ink)]'
                                    : 'border-[var(--line)] bg-[var(--inset)]/70 text-[var(--muted)] hover:border-[var(--accent)]/45 hover:text-[var(--ink)]'
                              }`}
                            >
                              <svg
                                viewBox="0 0 28 28"
                                fill="none"
                                className="h-5.5 w-5.5"
                              >
                                {renderInnerSvg(core.id)}
                              </svg>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                {/* Opened Pop-up Radial Wheel Design (6 — 3x2 grid across all viewports; hold to live preview) */}
                {(() => {
                  const altActive = Boolean(prefs.expAltLauncher);
                  const forMenus = prefs.expAltLauncherForMenus !== false;
                  const forMain = prefs.expAltLauncherForMain === true;
                  const hasAnyCascading = altActive && (forMenus || forMain);
                  const classicAreas: string[] = [];
                  if (!forMain) classicAreas.push(lang === 'tr' ? 'Ana Çark' : 'Main Wheel');
                  if (!forMenus) classicAreas.push(lang === 'tr' ? 'Dönüştür · Araçlar' : 'Convert · Tools');
                  const allReplaced = hasAnyCascading && classicAreas.length === 0;
                  return (
                    <div className="mt-3.5 border-t border-[var(--line)]/70 pt-3.5">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--ink)]">
                          {lang === 'tr' ? 'Açılır Çark Tasarımı' : 'Opened Wheel Design'}
                        </span>
                        <span className="text-[11px] font-bold text-[var(--accent-text)]">
                          {lang === 'tr' ? activeMenuStyleMeta.titleTr : activeMenuStyleMeta.titleEn}
                        </span>
                      </div>
                      {!allReplaced && (
                        <p className="mb-2 text-[10.5px] text-[var(--muted)]">
                          {lang === 'tr'
                            ? 'Seçmek için dokun, canlı önizlemek için basılı tut.'
                            : 'Tap to select, press and hold to preview live.'}
                        </p>
                      )}
                      {hasAnyCascading && !allReplaced && (
                        <div className="mb-2.5 flex items-start gap-2 rounded-xl border border-[var(--accent)]/30 bg-[var(--accent)]/8 px-2.5 py-2 text-[10.5px] font-medium leading-snug break-normal text-[var(--muted)]">
                          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                          <span>
                            {lang === 'tr'
                              ? `Yalnızca klasik çarkın açık olduğu menülerde geçerlidir (${classicAreas.join(', ')}).`
                              : `Only applies where the classic wheel is active (${classicAreas.join(', ')}).`}
                          </span>
                        </div>
                      )}
                      <div className={`relative ${allReplaced ? 'mt-2 overflow-hidden rounded-2xl' : ''}`}>
                        <div
                          aria-hidden={allReplaced || undefined}
                          className={`grid grid-cols-3 gap-1.5 transition-all sm:gap-2 ${
                            allReplaced ? 'pointer-events-none select-none opacity-45 blur-[3px]' : ''
                          }`}
                        >
                          {WHEEL_MENU_STYLES.map((styleItem) => {
                            const selected = activeMenuStyle === styleItem.id;
                            const styleTitle = lang === 'tr' ? styleItem.titleTr : styleItem.titleEn;
                            const clearHold = () => {
                              if (wheelStyleHoldTimerRef.current !== null) {
                                window.clearTimeout(wheelStyleHoldTimerRef.current);
                                wheelStyleHoldTimerRef.current = null;
                              }
                            };
                            return (
                              <button
                                key={styleItem.id}
                                type="button"
                                tabIndex={allReplaced ? -1 : undefined}
                                title={lang === 'tr' ? styleItem.descTr : styleItem.descEn}
                                aria-label={styleTitle}
                                aria-pressed={selected}
                                onPointerDown={(e) => {
                                  if (allReplaced) return;
                                  if (e.button !== 0 && e.pointerType === 'mouse') return;
                                  clearHold();
                                  wheelStyleSuppressClickRef.current = false;
                                  wheelStyleHoldTimerRef.current = window.setTimeout(() => {
                                    wheelStyleHoldTimerRef.current = null;
                                    wheelStyleSuppressClickRef.current = true;
                                    setLiveWheelPreviewStyle(styleItem.id);
                                  }, 420);
                                }}
                                onPointerUp={clearHold}
                                onPointerLeave={clearHold}
                                onPointerCancel={clearHold}
                                onContextMenu={(e) => {
                                  if (allReplaced) return;
                                  e.preventDefault();
                                  clearHold();
                                  setLiveWheelPreviewStyle(styleItem.id);
                                }}
                                onClick={() => {
                                  if (allReplaced) return;
                                  if (wheelStyleSuppressClickRef.current) {
                                    wheelStyleSuppressClickRef.current = false;
                                    return;
                                  }
                                  onChangePrefs((p) => ({
                                    ...p,
                                    wheelMenuStyle: styleItem.id,
                                    wheelConfig: p.wheelConfig
                                      ? {
                                          ...p.wheelConfig,
                                          styleConvert: undefined,
                                          styleTools: undefined,
                                          styleActions: undefined,
                                          styleMain: undefined,
                                        }
                                      : undefined,
                                  }));
                                }}
                                className={`no-touch-callout touch-none flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl border px-1.5 py-1.5 text-center select-none transition-all active:scale-[0.96] ${
                                  selected
                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)] shadow-sm'
                                    : 'border-[var(--line)] bg-[var(--inset)]/75 text-[var(--muted)] hover:border-[var(--accent)]/45 hover:text-[var(--ink)]'
                                }`}
                              >
                                <svg
                                  viewBox="0 0 28 28"
                                  fill="none"
                                  className={`h-5 w-5 shrink-0 ${selected ? 'text-[var(--accent)]' : ''}`}
                                >
                                  {renderWheelMenuStylePreviewSvg(styleItem.id)}
                                </svg>
                                <span className="whitespace-nowrap break-normal py-[1px] text-[10.5px] font-semibold leading-tight [hyphens:none]">
                                  {styleTitle}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                        {allReplaced && (
                          <div className="absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-[var(--surface)]/45 p-3 backdrop-blur-[2px]">
                            <div className="flex max-w-[290px] flex-col items-center gap-1.5 rounded-2xl border border-amber-500/35 bg-[var(--surface)]/92 px-3.5 py-2.5 text-center shadow-lg">
                              <Info className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
                              <p className="text-[11px] font-semibold leading-snug break-normal text-[var(--ink)]">
                                {lang === 'tr'
                                  ? 'Kademeli Başlatıcı tüm menülerde aktif; bu tasarım yalnızca klasik çarkta görünür.'
                                  : 'Cascading Launcher is active in all menus; this design only applies to the classic wheel.'}
                              </p>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Compact Wheel Actions Footer */}
                {(onOpenMainWheelCustomize || onOpenWheelCustomize) && (
                  <div className="mt-4 border-t border-[var(--line)]/70 pt-3.5">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {onOpenMainWheelCustomize && (
                        <button
                          type="button"
                          onClick={onOpenMainWheelCustomize}
                          className="morph-tonal-btn flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold whitespace-nowrap transition-transform active:scale-[0.98]"
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                          <span>{t('MainWheelCustomizeBtn', lang)}</span>
                        </button>
                      )}
                      {onOpenWheelCustomize && (
                        <button
                          type="button"
                          onClick={onOpenWheelCustomize}
                          className="morph-tonal-btn flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold whitespace-nowrap transition-transform active:scale-[0.98]"
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                          <span>{t('WheelCustomizeOpenBtn', lang)}</span>
                          <span aria-hidden="true" className="text-[var(--muted)]">·</span>
                          <span className="text-[11px] font-bold text-[var(--accent-text)]">
                            {(() => {
                              const mConvert = getWheelModeForKind(prefs.wheelConfig, 'convert');
                              const mTools = getWheelModeForKind(prefs.wheelConfig, 'tools');
                              const mActions = getWheelModeForKind(prefs.wheelConfig, 'actions');
                              if (mConvert === mTools && mTools === mActions) {
                                return mTools === 'all'
                                  ? t('WheelModeAll', lang)
                                  : mTools === 'pinned'
                                    ? t('WheelModePinned', lang)
                                    : t('WheelModeSmart', lang);
                              }
                              return lang === 'tr' ? 'Karma' : 'Mixed';
                            })()}
                          </span>
                        </button>
                      )}
                    </div>
                    {onOpenWheelCustomize && (
                      <p className="mt-2 text-center text-[10.5px] leading-snug text-[var(--muted)]">
                        {t('WheelHoldHint', lang)}
                      </p>
                    )}
                  </div>
                )}
                </div>
                )}
              </section>
            );
          })()}

          {/* 3. Interface Scale, Corner Radius & Grouped Interaction Toggles */}
          {!simpleMode && (
          <SettingsAccordionCard
            settingId="appearance-interface"
            forceOpenSignal={accordionSignals['appearance-interface'] || 0}
            icon={<SlidersHorizontal className="h-4.5 w-4.5" />}
            title={t('UiInterfaceSection', lang)}
            subtitle={
              lang === 'tr'
                ? 'Ölçek, köşe yumuşaklığı, ilerleme yerleşimi, titreşim ve etiketler'
                : 'UI scale, corner softness, progress bar placement, haptics & labels'
            }
            badge={`${
              uiScale === 'compact'
                ? t('ScaleCompact', lang)
                : uiScale === 'large'
                  ? t('ScaleLarge', lang)
                  : t('ScaleDefault', lang)
            } · ${
              cornerStyle === 'sharp'
                ? t('CornerSharp', lang)
                : cornerStyle === 'soft'
                  ? t('CornerSoft', lang)
                  : t('CornerBalanced', lang)
            }`}
            defaultOpen={false}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {/* Text & UI Scale Control (with 1-Tap Device Optimization) */}
              {(() => {
                const scaleSteps: readonly UiScalePref[] = ['compact', 'default', 'large'];
                const scaleLabels = [
                  t('ScaleCompact', lang),
                  t('ScaleDefault', lang),
                  t('ScaleLarge', lang),
                ];
                const idx = Math.max(0, scaleSteps.indexOf(uiScale));
                const pct = (idx / (scaleSteps.length - 1)) * 100;
                const isScaleDeviceOptimized = uiScale === detectedAppScale.uiScale;
                return (
                  <div className="space-y-2 sm:col-span-2">
                    <div className="flex items-center justify-between gap-2 px-0.5">
                      <span className="text-xs font-semibold text-[var(--muted)]">
                        {t('UiScaleLabel', lang)}
                      </span>
                      <span className="font-mono-num text-[11px] font-bold text-[var(--accent-text)]">
                        {scaleLabels[idx]}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const opt = computeDeviceOptimalUiScale();
                        onChangePrefs((p) => ({
                          ...p,
                          uiScale: opt.uiScale,
                        }));
                        onShowToast?.(
                          lang === 'tr'
                            ? `Cihaza optimize edildi: ${opt.profileTr}`
                            : `Optimized for device: ${opt.profileEn}`
                        );
                      }}
                      className={`flex min-h-[48px] w-full items-center justify-between gap-2 rounded-2xl border px-2.5 py-2 text-left transition-colors active:scale-[0.99] sm:px-3 ${
                        isScaleDeviceOptimized
                          ? 'border-[var(--accent)]/45 bg-[var(--accent-soft)]/35'
                          : 'border-[var(--line)] bg-[var(--inset)] hover:border-[var(--accent)]/50'
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                            isScaleDeviceOptimized
                              ? 'bg-[var(--accent)]/20 text-[var(--accent-text)]'
                              : 'bg-[var(--surface)] text-[var(--accent-text)]'
                          }`}
                        >
                          <Smartphone className="h-3.5 w-3.5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="whitespace-nowrap text-[11.5px] font-bold leading-snug tracking-tight text-[var(--ink)] sm:text-xs">
                            {lang === 'tr' ? 'Cihaza Göre Optimize Et' : 'Optimize for This Device'}
                          </p>
                          <p className="truncate text-[10.5px] leading-snug text-[var(--muted)]">
                            {lang === 'tr' ? detectedAppScale.profileTr : detectedAppScale.profileEn}
                            <span aria-hidden="true"> · </span>
                            <span className="font-mono-num">{detectedAppScale.viewportWidthPx}px</span>
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1 text-[10.5px] font-bold text-[var(--accent-text)] sm:text-[11px]">
                        {isScaleDeviceOptimized ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            <span>{lang === 'tr' ? 'Uygulandı' : 'Applied'}</span>
                          </>
                        ) : (
                          <>
                            <span>{lang === 'tr' ? 'Uygula' : 'Apply'}</span>
                            <ChevronRight className="h-3.5 w-3.5" />
                          </>
                        )}
                      </div>
                    </button>

                    {prefs.expLegacySliders && (
                      <input
                        type="range"
                        min={0}
                        max={scaleSteps.length - 1}
                        step={1}
                        value={idx}
                        aria-label={t('UiScaleLabel', lang)}
                        onChange={(e) =>
                          onChangePrefs((p) => ({
                            ...p,
                            uiScale: scaleSteps[Number(e.target.value)] ?? 'default',
                          }))
                        }
                        style={{'--slider-pct': `${pct}%`} as React.CSSProperties}
                        className="morph-slider mb-2"
                      />
                    )}
                    <div
                      className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] p-1"
                      role="radiogroup"
                      aria-label={t('UiScaleLabel', lang)}
                    >
                      {scaleLabels.map((lbl, i) => {
                        const sz = i === 0 ? 11 : i === 1 ? 14 : 17;
                        return (
                          <button
                            key={lbl}
                            type="button"
                            role="radio"
                            aria-checked={i === idx}
                            title={lbl}
                            aria-label={lbl}
                            onClick={() =>
                              onChangePrefs((p) => ({
                                ...p,
                                uiScale: scaleSteps[i] ?? 'default',
                              }))
                            }
                            className={`flex min-h-[38px] items-center justify-center rounded-lg border px-1.5 font-extrabold transition-colors ${
                              i === idx
                                ? 'border-[var(--accent)]/60 bg-[var(--surface)] text-[var(--accent-text)] shadow-sm'
                                : 'border-transparent bg-transparent text-[var(--muted)] hover:text-[var(--ink)]'
                            }`}
                          >
                            <span style={{fontSize: `${sz}px`, lineHeight: 1}}>Aa</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* Corner Softness Control */}
              {(() => {
                const cornerSteps: readonly CornerStylePref[] = ['sharp', 'balanced', 'soft'];
                const cornerLabels = [
                  t('CornerSharp', lang),
                  t('CornerBalanced', lang),
                  t('CornerSoft', lang),
                ];
                const idx = Math.max(0, cornerSteps.indexOf(cornerStyle));
                const pct = (idx / (cornerSteps.length - 1)) * 100;
                return (
                  <div className="sm:col-span-2">
                    <div className="mb-1.5 flex items-center justify-between gap-2 px-0.5">
                      <span className="text-xs font-semibold text-[var(--muted)]">
                        {t('CornerStyleLabel', lang)}
                      </span>
                      <span className="font-mono-num text-[11px] font-bold text-[var(--accent-text)]">
                        {cornerLabels[idx]}
                      </span>
                    </div>
                    {prefs.expLegacySliders && (
                      <input
                        type="range"
                        min={0}
                        max={cornerSteps.length - 1}
                        step={1}
                        value={idx}
                        aria-label={t('CornerStyleLabel', lang)}
                        onChange={(e) =>
                          onChangePrefs((p) => ({
                            ...p,
                            cornerStyle: cornerSteps[Number(e.target.value)] ?? 'balanced',
                          }))
                        }
                        style={{'--slider-pct': `${pct}%`} as React.CSSProperties}
                        className="morph-slider mb-2"
                      />
                    )}
                    <div
                      className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] p-1"
                      role="radiogroup"
                      aria-label={t('CornerStyleLabel', lang)}
                    >
                      {cornerLabels.map((lbl, i) => {
                        const rx = i === 0 ? 1.5 : i === 1 ? 5 : 9;
                        return (
                          <button
                            key={lbl}
                            type="button"
                            role="radio"
                            aria-checked={i === idx}
                            title={lbl}
                            aria-label={lbl}
                            onClick={() =>
                              onChangePrefs((p) => ({
                                ...p,
                                cornerStyle: cornerSteps[i] ?? 'balanced',
                              }))
                            }
                            className={`flex min-h-[38px] items-center justify-center rounded-lg border px-1.5 transition-colors ${
                              i === idx
                                ? 'border-[var(--accent)]/60 bg-[var(--surface)] text-[var(--accent-text)] shadow-sm'
                                : 'border-[var(--line)]/60 bg-[var(--surface)]/35 text-[var(--muted)] hover:border-[var(--accent)]/40 hover:text-[var(--ink)]'
                            }`}
                          >
                            <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5">
                              <rect x="3" y="3" width="18" height="18" rx={rx} stroke="currentColor" strokeWidth="2" />
                            </svg>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Progress Placement Segmented Bar (Ş9: Default Alt bar / Capsule) */}
            <div
              data-setting-id="appearance-progress-placement"
              className={`mt-4 flex items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2.5 ${
                highlightedSettingId === 'appearance-progress-placement' ? 'morph-search-highlight' : ''
              }`}
            >
              <div className="min-w-0 flex-1">
                <p className="break-normal text-xs font-bold text-[var(--ink)]">
                  {lang === 'tr' ? 'İlerleme yerleşimi' : 'Progress placement'}
                </p>
                <p className="mt-0.5 break-normal text-[11px] leading-snug text-[var(--muted)]">
                  {lang === 'tr'
                    ? 'Araçlarda alt bar (ana ekranda kapsül) veya her yerde kapsül'
                    : 'Bottom bar in tools (capsule on Home) or capsule everywhere'}
                </p>
              </div>
              <div
                className="grid shrink-0 grid-cols-1 gap-1 rounded-xl border border-[var(--line)] bg-[var(--paper)]/75 p-1"
                role="radiogroup"
                aria-label={lang === 'tr' ? 'İlerleme yerleşimi' : 'Progress placement'}
              >
                {(
                  [
                    {id: 'bar' as const, labelTr: 'Alt bar', labelEn: 'Bottom bar', isFloating: false},
                    {id: 'capsule' as const, labelTr: 'Kapsül', labelEn: 'Capsule', isFloating: true},
                  ] as const
                ).map((opt) => {
                  const active = Boolean(prefs.expJobFloatingDefault) === opt.isFloating;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() =>
                        onChangePrefs((p) => ({
                          ...p,
                          jobFloatingDefault: opt.isFloating,
                          expJobFloatingDefault: opt.isFloating,
                        }))
                      }
                      className={`min-h-[38px] min-w-[82px] rounded-lg border px-3 text-xs font-bold whitespace-nowrap break-normal transition-all active:scale-[0.97] ${
                        active
                          ? 'border-[var(--accent)]/60 bg-[var(--surface)] text-[var(--accent-text)] shadow-sm'
                          : 'border-[var(--line)]/60 bg-[var(--surface)]/35 text-[var(--muted)] hover:border-[var(--accent)]/40 hover:text-[var(--ink)]'
                      }`}
                    >
                      {lang === 'tr' ? opt.labelTr : opt.labelEn}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Stepped Expanded Job Detail Selector (Standart / Ayrıntılı; Teknik unlocked via 070420 Admin Panel) */}
            {(() => {
              const technicalUnlocked = Boolean(prefs.devJobTechnicalMode);
              const rawJobDetailLevel = prefs.expJobDetailLevel as string | undefined;
              const activeJobDetailLevel: ExpJobDetailLevel =
                technicalUnlocked && rawJobDetailLevel === 'technical'
                  ? 'technical'
                  : rawJobDetailLevel === 'detailed' ||
                      rawJobDetailLevel === 'technical' ||
                      (!rawJobDetailLevel && prefs.expJobDetailedMetrics)
                    ? 'detailed'
                    : 'standard';
              return (
                <div className="mt-3 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Activity className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                      <span className="text-[11px] font-bold text-[var(--ink)]">
                        {lang === 'tr' ? 'İşlem Penceresi Detayı' : 'Progress Card Detail'}
                      </span>
                    </div>
                    <span className="text-[10px] font-medium text-[var(--muted)]">
                      {lang === 'tr' ? 'Kademeli görünüm' : 'Stepped display'}
                    </span>
                  </div>
                  <div
                    className={`grid gap-1.5 ${
                      technicalUnlocked ? 'grid-cols-3' : 'grid-cols-2'
                    }`}
                  >
                    {(
                      [
                        {
                          id: 'standard' as const,
                          labelTr: 'Standart',
                          labelEn: 'Standard',
                          descTr: 'Sade yüzde',
                          descEn: 'Clean %',
                          Icon: Gauge,
                        },
                        {
                          id: 'detailed' as const,
                          labelTr: 'Ayrıntılı',
                          labelEn: 'Detailed',
                          descTr: 'Aşama, hız & süre',
                          descEn: 'Stages, speed & ETA',
                          Icon: BarChart3,
                        },
                        ...(technicalUnlocked
                          ? [
                              {
                                id: 'technical' as const,
                                labelTr: 'Teknik',
                                labelEn: 'Technical',
                                descTr: 'Kod & Motor',
                                descEn: 'Code & Trace',
                                Icon: Terminal,
                              },
                            ]
                          : []),
                      ] as const
                    ).map((lvl) => {
                      const active = activeJobDetailLevel === lvl.id;
                      const LevelIcon = lvl.Icon;
                      return (
                        <button
                          key={lvl.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            onChangePrefs((p) => ({
                              ...p,
                              jobDetailLevel: lvl.id,
                              expJobDetailLevel: lvl.id,
                              jobDetailedMetrics: lvl.id !== 'standard',
                              expJobDetailedMetrics: lvl.id !== 'standard',
                            }))
                          }
                          className={`flex min-h-[54px] flex-col items-center justify-center gap-0.5 rounded-xl border px-2 py-1.5 text-center transition-all active:scale-[0.98] ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)] shadow-sm'
                              : 'border-[var(--line)] bg-[var(--surface)]/70 text-[var(--ink)] hover:border-[var(--accent)]/40'
                          }`}
                        >
                          <LevelIcon
                            className={`h-3.5 w-3.5 shrink-0 ${
                              active ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
                            }`}
                          />
                          <span className="break-normal text-[11px] font-bold leading-tight">
                            {lang === 'tr' ? lvl.labelTr : lvl.labelEn}
                          </span>
                          <span
                            className={`text-[10px] leading-tight ${
                              active ? 'text-[var(--ink)]/75' : 'text-[var(--muted)]'
                            }`}
                          >
                            {lang === 'tr' ? lvl.descTr : lvl.descEn}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* Clean Hairline-Divided Toggles List with Tinted Icon Badges */}
            <div className="mt-4 divide-y divide-[var(--line)]/55 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
              <button
                type="button"
                role="switch"
                aria-checked={reducedMotion}
                data-active={reducedMotion ? 'true' : 'false'}
                onClick={() => onChangePrefs((p) => ({...p, reducedMotion: !p.reducedMotion}))}
                className="morph-setting-row flex min-h-[54px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                      reducedMotion
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'bg-[var(--surface)] text-[var(--muted)]'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="break-normal text-xs font-bold text-[var(--ink)]">{t('ReducedMotionLabel', lang)}</p>
                    <p className="mt-0.5 text-[11px] leading-snug text-[var(--muted)]">{t('ReducedMotionDesc', lang)}</p>
                  </div>
                </div>
                <span className="morph-switch shrink-0" data-checked={reducedMotion ? 'true' : 'false'}>
                  <span className="morph-switch-thumb" />
                </span>
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={hapticsEnabled}
                data-active={hapticsEnabled ? 'true' : 'false'}
                onClick={() =>
                  onChangePrefs((p) => ({...p, hapticsEnabled: p.hapticsEnabled === false}))
                }
                className="morph-setting-row flex min-h-[54px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                      hapticsEnabled
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'bg-[var(--surface)] text-[var(--muted)]'
                    }`}
                  >
                    <Zap className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="break-normal text-xs font-bold text-[var(--ink)]">{t('HapticsLabel', lang)}</p>
                    <p className="mt-0.5 text-[11px] leading-snug text-[var(--muted)]">{t('HapticsDesc', lang)}</p>
                  </div>
                </div>
                <span className="morph-switch shrink-0" data-checked={hapticsEnabled ? 'true' : 'false'}>
                  <span className="morph-switch-thumb" />
                </span>
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={showToolLabels}
                data-active={showToolLabels ? 'true' : 'false'}
                onClick={() =>
                  onChangePrefs((p) => ({...p, showToolLabels: !p.showToolLabels}))
                }
                className="morph-setting-row flex min-h-[54px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                      showToolLabels
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'bg-[var(--surface)] text-[var(--muted)]'
                    }`}
                  >
                    <FileText className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="break-normal text-xs font-bold text-[var(--ink)]">
                      {lang === 'tr' ? 'Araçlarda Yazı & Açıklamalar' : 'Tool Labels & Descriptions'}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-snug text-[var(--muted)]">
                      {lang === 'tr'
                        ? 'Simge odaklı sade mod yerine uzun etiketleri gösterir.'
                        : 'Show full tool descriptions and button text.'}
                    </p>
                  </div>
                </div>
                <span className="morph-switch shrink-0" data-checked={showToolLabels ? 'true' : 'false'}>
                  <span className="morph-switch-thumb" />
                </span>
              </button>
            </div>
          </SettingsAccordionCard>
          )}

          {/* 4. Studio & Library Layout, Visibility Strips & Project Folders */}
          {!simpleMode && (
            <SettingsStudioLayoutCard
              prefs={prefs}
              lang={lang}
              onChangePrefs={onChangePrefs}
              forceOpenSignal={accordionSignals['appearance-studio-layout'] || 0}
            />
          )}
        </div>
      )}

      {/* CATEGORY 2: DOWNLOAD ENGINES, QUALITY/SPEED, PARALLEL ACCEL, DEFAULTS, SERVER & DIAGNOSTICS */}
      {category === 'downloads' && (
        <div className="mt-5 space-y-5">
          {/* 1. Selectable & Installable Download Engines */}
          <section
            data-setting-id="downloads-engines"
            className={`rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-3.5 sm:p-5 ${
              highlightedSettingId === 'downloads-engines' ? 'morph-search-highlight' : ''
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--accent)]">
                  <Cpu className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold leading-tight text-[var(--ink)]">
                    {t('DownloadEnginesSection', lang)}
                  </h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-[var(--muted)]">
                    {t('DownloadEnginesDesc', lang)}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={testingEngine}
                onClick={handleTestSelectedEngine}
                className="morph-tonal-btn flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-xs font-semibold whitespace-nowrap transition-transform active:scale-[0.98] disabled:opacity-70"
              >
                <Play className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                <span>{testingEngine ? t('TestingEngine', lang) : t('TestSelectedEngine', lang)}</span>
              </button>
            </div>

            {testBanner && (
              <div
                title={testBanner.text}
                className={`mt-3 flex items-center gap-1.5 overflow-hidden rounded-xl border px-2.5 py-2 text-[11px] font-semibold tracking-tight sm:gap-2 sm:px-3 sm:text-xs ${
                  testBanner.tone === 'success'
                    ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-700 dark:text-emerald-200'
                    : testBanner.tone === 'warning'
                      ? 'border-amber-500/50 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                      : 'border-rose-500/50 bg-rose-500/15 text-rose-700 dark:text-rose-200'
                }`}
              >
                {testBanner.tone === 'success' ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500 dark:text-emerald-300" />
                ) : testBanner.tone === 'warning' ? (
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-300" />
                ) : (
                  <XCircle className="h-3.5 w-3.5 shrink-0 text-[var(--danger)]" />
                )}
                <span className="font-mono-num min-w-0 flex-1 truncate whitespace-nowrap">
                  {testBanner.text}
                </span>
              </div>
            )}

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {engineMetaList.map(({id, title, desc}) => {
                const info = engineCards?.[id];
                const isSelected = selectedEngine === id;
                const isInstalling = installingEngineId === id;
                const nativeApp = isNativeApp();
                const needsUpdate = Boolean(info?.needsUpdate);

                let statusText = t('EngineBadgeReady', lang);
                if (id === 'builtin') {
                  statusText = t('EngineBadgeBuiltin', lang);
                } else if (id === 'cobalt') {
                  statusText = (prefs.cobaltUrl || '').trim()
                    ? t('EngineBadgeReady', lang)
                    : t('EngineBadgeNeedUrl', lang);
                } else if (info?.installed) {
                  statusText = `${t('EngineBadgeReady', lang)}${info.version ? ` · ${info.version}` : ''}`;
                } else if (!nativeApp) {
                  statusText = t('EngineBadgeApkOnly', lang);
                } else if (!enginesCheckedOnce) {
                  statusText = t('EngineChecking', lang);
                } else {
                  statusText = t('EngineBadgeNeedInstall', lang);
                }

                const showInstallBtn = id === 'ytdlp_native' || id === 'newpipe';
                let installLabel = t('EngineEnableBtn', lang);
                if (id === 'ytdlp_native') {
                  if (!info?.installed) {
                    installLabel = isInstalling ? t('EngineInstalling', lang) : t('EngineInstallBtn', lang);
                  } else if (needsUpdate) {
                    installLabel = isInstalling ? t('EngineUpdating', lang) : t('EngineUpdateBtn', lang);
                  } else {
                    installLabel = isInstalling ? t('EngineChecking', lang) : t('EngineCheckBtn', lang);
                  }
                } else if (id === 'newpipe') {
                  if (info?.installed) {
                    installLabel = isInstalling ? t('EngineVerifying', lang) : t('EngineVerifyBtn', lang);
                  } else {
                    installLabel = isInstalling ? t('EngineVerifying', lang) : t('EngineEnableBtn', lang);
                  }
                }

                return (
                  <div
                    key={id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSelected}
                    onClick={() => onChangePrefs((p) => ({...p, downloadEngine: id}))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onChangePrefs((p) => ({...p, downloadEngine: id}));
                      }
                    }}
                    className={`flex cursor-pointer flex-col justify-between rounded-2xl border p-4 transition-colors ${
                      isSelected
                        ? 'border-[var(--accent)] bg-[var(--accent)]/10'
                        : 'border-[var(--line)] bg-[var(--inset)] hover:border-[var(--accent)]/45'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          {isSelected && (
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md morph-accent-solid">
                              <Check className="h-3 w-3" />
                            </span>
                          )}
                          <p className="text-sm font-bold text-[var(--ink)]">{title}</p>
                        </div>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold whitespace-nowrap ${
                            isSelected ? 'text-[var(--accent-text)]' : 'text-[var(--muted)]'
                          }`}
                        >
                          {needsUpdate && (
                            <ArrowUp
                              aria-label={t('EngineUpdateBtn', lang)}
                              className="h-3 w-3 shrink-0 text-[var(--accent)]"
                            />
                          )}
                          <span>{statusText}</span>
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-[var(--muted)]">{desc}</p>

                      {id === 'cobalt' && !(prefs.cobaltUrl || '').trim() && (
                        <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-[var(--accent)]/35 bg-[var(--accent)]/10 px-3 py-2 text-[11px] font-medium leading-snug text-[var(--ink)]">
                          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                          <span>{t('CobaltNeedServerInfo', lang)}</span>
                        </div>
                      )}

                      {id === 'cobalt' && (isSelected || Boolean((prefs.cobaltUrl || '').trim())) && (
                        <div
                          className="mt-3 space-y-2.5 border-t border-[var(--line)]/80 pt-3"
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.stopPropagation()}
                        >
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-[var(--muted)]">
                              {t('CobaltUrlLabel', lang)}
                            </label>
                            <input
                              type="url"
                              aria-label={t('CobaltUrlLabel', lang)}
                              value={prefs.cobaltUrl || ''}
                              onChange={(e) => onChangePrefs((p) => ({...p, cobaltUrl: e.target.value}))}
                              placeholder="https://cobalt.example.com"
                              className="min-h-[42px] w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-[var(--muted)]">
                              {t('CobaltKeyLabel', lang)}
                            </label>
                            <input
                              type="password"
                              aria-label={t('CobaltKeyLabel', lang)}
                              value={prefs.cobaltApiKey || ''}
                              onChange={(e) => onChangePrefs((p) => ({...p, cobaltApiKey: e.target.value}))}
                              placeholder={t('Optional', lang)}
                              className="min-h-[42px] w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {showInstallBtn && (
                      <div className="mt-3.5 flex justify-end pt-1">
                        <button
                          type="button"
                          disabled={isInstalling}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleInstallOrUpdateEngine(id);
                          }}
                          onKeyDown={(e) => e.stopPropagation()}
                          className="flex min-h-[42px] min-w-[104px] items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)] disabled:opacity-65 whitespace-nowrap shrink-0"
                        >
                          {isInstalling ? (
                            <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--accent)]" />
                          ) : !info?.installed ? (
                            <Download className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                          ) : needsUpdate ? (
                            <ArrowUp className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                          ) : id === 'newpipe' ? (
                            <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                          ) : (
                            <RefreshCw className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                          )}
                          <span>{installLabel}</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {(() => {
              const recommendedGlowOn =
                typeof prefs.dlRecommendedEngineGlow === 'boolean'
                  ? prefs.dlRecommendedEngineGlow
                  : typeof prefs.expDlRecommendedEngineGlow === 'boolean'
                    ? prefs.expDlRecommendedEngineGlow
                    : true;
              return (
                <div className="mt-3.5 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={recommendedGlowOn}
                    data-active={recommendedGlowOn ? 'true' : 'false'}
                    onClick={() =>
                      onChangePrefs((p) => {
                        const cur =
                          typeof p.dlRecommendedEngineGlow === 'boolean'
                            ? p.dlRecommendedEngineGlow
                            : typeof p.expDlRecommendedEngineGlow === 'boolean'
                              ? p.expDlRecommendedEngineGlow
                              : true;
                        const next = !cur;
                        return {
                          ...p,
                          dlRecommendedEngineGlow: next,
                          expDlRecommendedEngineGlow: next,
                        };
                      })
                    }
                    className="morph-setting-row flex min-h-[58px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                          recommendedGlowOn
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'bg-[var(--surface)] text-[var(--muted)]'
                        }`}
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0">
                        <p className="break-normal text-xs font-bold leading-snug text-[var(--ink)]">
                          {lang === 'tr'
                            ? 'Önerilen Motor Gradyan Vurgusu'
                            : 'Recommended Engine Gradient Glow'}
                        </p>
                        <p className="mt-0.5 break-normal text-[11px] leading-snug text-[var(--muted)]">
                          {lang === 'tr'
                            ? 'Bağlantı İndiricide linke uygun indirme motorunun çevresinde dönen tema çizgisi ve seçiliyken yumuşak iç gradyan gösterir.'
                            : 'Highlights the link-matched download engine with an orbiting theme border and soft inner gradient when selected.'}
                        </p>
                      </div>
                    </div>
                    <span
                      className="morph-switch shrink-0"
                      data-checked={recommendedGlowOn ? 'true' : 'false'}
                    >
                      <span className="morph-switch-thumb" />
                    </span>
                  </button>
                </div>
              );
            })()}
          </section>

          {/* 2. Smart Download Preferences (Quality, Speed & Data Controls) */}
          <SettingsAccordionCard
            settingId="downloads-prefs"
            forceOpenSignal={accordionSignals['downloads-prefs'] || 0}
            icon={<Wifi className="h-4.5 w-4.5" />}
            title={t('DownloadPrefsSection', lang)}
            subtitle={t('DownloadPrefsDesc', lang)}
            badge={`${preferredQuality === 'best' ? t('QualityBest', lang) : preferredQuality} · ${liveNetLabel}`}
            defaultOpen={true}
          >
            <div className="divide-y divide-[var(--line)]/55 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
              <button
                type="button"
                role="switch"
                aria-checked={wifiOnly}
                data-active={wifiOnly ? 'true' : 'false'}
                onClick={() => onChangePrefs((p) => ({...p, downloadWifiOnly: !p.downloadWifiOnly}))}
                className="morph-setting-row flex min-h-[56px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                      wifiOnly
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'bg-[var(--surface)] text-[var(--muted)]'
                    }`}
                  >
                    <Wifi className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="break-normal text-xs font-bold text-[var(--ink)]">{t('DownloadWifiOnly', lang)}</p>
                    <p className="mt-0.5 text-[11px] leading-snug text-[var(--muted)]">
                      {t('DownloadWifiOnlyDesc', lang)}
                    </p>
                  </div>
                </div>
                <span className="morph-switch shrink-0" data-checked={wifiOnly ? 'true' : 'false'}>
                  <span className="morph-switch-thumb" />
                </span>
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={autoFallback}
                data-active={autoFallback ? 'true' : 'false'}
                onClick={() =>
                  onChangePrefs((p) => ({...p, autoFallbackEngine: p.autoFallbackEngine === false}))
                }
                className="morph-setting-row flex min-h-[56px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                      autoFallback
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'bg-[var(--surface)] text-[var(--muted)]'
                    }`}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="break-normal text-xs font-bold text-[var(--ink)]">{t('AutoFallbackLabel', lang)}</p>
                    <p className="mt-0.5 text-[11px] leading-snug text-[var(--muted)]">
                      {t('AutoFallbackDesc', lang)}
                    </p>
                  </div>
                </div>
                <span className="morph-switch shrink-0" data-checked={autoFallback ? 'true' : 'false'}>
                  <span className="morph-switch-thumb" />
                </span>
              </button>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--line)]/55 sm:grid-cols-3">
              {/* Mobile Data Size Limit Slider */}
              {(() => {
                const limitSteps = [50, 100, 150, 250, 500, 0] as const;
                const foundIdx = limitSteps.indexOf(cellularLimitMb as (typeof limitSteps)[number]);
                const idx = foundIdx >= 0 ? foundIdx : 2;
                const pct = (idx / (limitSteps.length - 1)) * 100;
                const valueLabel =
                  cellularLimitMb === 0 ? t('Unlimited', lang) : `${cellularLimitMb} MB`;
                return (
                  <div className="bg-[var(--inset)] p-3.5">
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--ink)]">
                        {t('CellularLimitLabel', lang)}
                      </span>
                      <span className="font-mono-num text-[11px] font-bold text-[var(--accent-text)]">
                        {valueLabel}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={limitSteps.length - 1}
                      step={1}
                      value={idx}
                      aria-label={t('CellularLimitLabel', lang)}
                      onChange={(e) =>
                        onChangePrefs((p) => ({
                          ...p,
                          cellularLimitMb: limitSteps[Number(e.target.value)] ?? 150,
                        }))
                      }
                      style={{'--slider-pct': `${pct}%`} as React.CSSProperties}
                      className="morph-slider"
                    />
                    <div className="mt-2 flex items-center justify-between font-mono-num text-[10px] font-semibold text-[var(--muted)]">
                      <span>50 MB</span>
                      <span>150 MB</span>
                      <span>500 MB</span>
                      <span>{t('Unlimited', lang)}</span>
                    </div>
                  </div>
                );
              })()}

              {/* Preferred Video Quality Slider */}
              {(() => {
                const qualitySteps: readonly VideoQualityPref[] = [
                  '360p',
                  '480p',
                  '720p',
                  '1080p',
                  'best',
                ];
                const idx = Math.max(0, qualitySteps.indexOf(preferredQuality));
                const pct = (idx / (qualitySteps.length - 1)) * 100;
                const qLabel =
                  preferredQuality === 'best' ? t('QualityBest', lang) : preferredQuality;
                return (
                  <div className="bg-[var(--inset)] p-3.5">
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--ink)]">
                        {t('PreferredQualityLabel', lang)}
                      </span>
                      <span className="font-mono-num text-[11px] font-bold text-[var(--accent-text)]">
                        {qLabel}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={qualitySteps.length - 1}
                      step={1}
                      value={idx}
                      aria-label={t('PreferredQualityLabel', lang)}
                      onChange={(e) => {
                        const q = qualitySteps[Number(e.target.value)] ?? '720p';
                        const dlQ = q === 'best' ? '2160p' : q;
                        onChangePrefs((p) => ({
                          ...p,
                          preferredVideoQuality: q,
                          proDlDefaultQuality: dlQ,
                        }));
                      }}
                      style={{'--slider-pct': `${pct}%`} as React.CSSProperties}
                      className="morph-slider"
                    />
                    <div className="mt-2 flex items-center justify-between font-mono-num text-[10px] font-semibold text-[var(--muted)]">
                      <span>360p</span>
                      <span>480p</span>
                      <span>720p</span>
                      <span>1080p</span>
                      <span>{t('QualityBest', lang)}</span>
                    </div>
                  </div>
                );
              })()}

              {/* [Roadmap SET-10] Rate Limit, Channel, Auto-Subfolder & Duplicate Guard */}
              <div className="space-y-3 bg-[var(--inset)] p-3.5">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="break-normal text-xs font-semibold text-[var(--ink)]">
                      {lang === 'tr' ? 'İndirme Hız Limiti' : 'Download Speed Limit'}
                    </span>
                    <span className="font-mono-num text-[11px] font-bold text-[var(--accent-text)]">
                      {(prefs.dlRateLimitKbps ?? 0) === 0
                        ? t('Unlimited', lang)
                        : (prefs.dlRateLimitKbps ?? 0) >= 1024
                          ? `${(prefs.dlRateLimitKbps ?? 0) / 1024} MB/s`
                          : `${prefs.dlRateLimitKbps} KB/s`}
                    </span>
                  </div>
                  <div
                    role="radiogroup"
                    aria-label={lang === 'tr' ? 'İndirme Hız Limiti' : 'Download Speed Limit'}
                    className="flex w-full items-center gap-0.5 overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface)] p-0.5"
                  >
                    {([0, 512, 1024, 2048, 5120] as const).map((kbps) => {
                      const active = (prefs.dlRateLimitKbps ?? 0) === kbps;
                      const label =
                        kbps === 0
                          ? t('Unlimited', lang)
                          : kbps >= 1024
                            ? `${kbps / 1024} MB/s`
                            : `${kbps} KB/s`;
                      return (
                        <button
                          key={kbps}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => onChangePrefs((p) => ({...p, dlRateLimitKbps: kbps}))}
                          className={`min-h-[32px] flex-auto whitespace-nowrap rounded-lg border px-1.5 font-mono-num text-[10px] font-bold tracking-tight transition-colors sm:px-2 sm:text-[11px] sm:tracking-normal ${
                            active
                              ? 'border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent-text)] shadow-xs'
                              : 'border-transparent text-[var(--muted)] hover:text-[var(--ink)]'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="break-normal text-xs font-semibold text-[var(--ink)]">
                    {lang === 'tr' ? 'yt-dlp Güncelleme Kanalı' : 'yt-dlp Update Channel'}
                  </span>
                  <div className="inline-flex overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--surface)] p-0.5">
                    {(['stable', 'nightly'] as const).map((ch) => {
                      const active = (prefs.ytDlpUpdateChannel ?? 'stable') === ch;
                      return (
                        <button
                          key={ch}
                          type="button"
                          onClick={() => onChangePrefs((p) => ({...p, ytDlpUpdateChannel: ch}))}
                          className={`min-h-[30px] rounded-md px-2.5 text-[11px] font-bold transition-colors ${
                            active
                              ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                              : 'text-[var(--muted)] hover:text-[var(--ink)]'
                          }`}
                        >
                          {ch === 'stable' ? (lang === 'tr' ? 'Kararlı' : 'Stable') : 'Nightly'}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(prefs.dlAutoSubFolder)}
                    onClick={() => onChangePrefs((p) => ({...p, dlAutoSubFolder: !p.dlAutoSubFolder}))}
                    className="flex min-h-[42px] items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-left"
                  >
                    <span className="break-normal text-[11px] font-semibold text-[var(--ink)]">
                      {lang === 'tr' ? 'Disk Alt Klasörü (Video/Müzik)' : 'Disk Subfolders (Video/Music)'}
                    </span>
                    <span className="morph-switch shrink-0" data-checked={prefs.dlAutoSubFolder ? 'true' : 'false'}>
                      <span className="morph-switch-thumb" />
                    </span>
                  </button>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={prefs.dlSkipDuplicates !== false}
                    onClick={() => onChangePrefs((p) => ({...p, dlSkipDuplicates: p.dlSkipDuplicates === false}))}
                    className="flex min-h-[42px] items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-left"
                  >
                    <span className="break-normal text-[11px] font-semibold text-[var(--ink)]">
                      {lang === 'tr' ? 'Tekrar İndirmeyi Atla' : 'Skip Duplicates'}
                    </span>
                    <span className="morph-switch shrink-0" data-checked={prefs.dlSkipDuplicates !== false ? 'true' : 'false'}>
                      <span className="morph-switch-thumb" />
                    </span>
                  </button>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-[var(--muted)]">
                    {lang === 'tr' ? 'Dosya Adı Şablonu' : 'Filename Template'}
                  </label>
                  <input
                    type="text"
                    value={prefs.dlFilenameTemplate ?? '%(title).80B.%(ext)s'}
                    onChange={(e) => onChangePrefs((p) => ({...p, dlFilenameTemplate: e.target.value}))}
                    placeholder="%(title).80B.%(ext)s"
                    className="mt-1 min-h-[38px] w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 font-mono text-[11px] text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>

              {/* Multi-Fragment Acceleration Slider */}
              {(() => {
                const clamped = Math.min(8, Math.max(1, concurrentFragments));
                const pct = ((clamped - 1) / 7) * 100;
                return (
                  <div className="bg-[var(--inset)] p-3.5">
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--ink)]">
                        {t('ConcurrentFragmentsLabel', lang)}
                      </span>
                      <span className="font-mono-num text-[11px] font-bold text-[var(--accent-text)]">
                        {clamped}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={8}
                      step={1}
                      value={clamped}
                      aria-label={t('ConcurrentFragmentsLabel', lang)}
                      onChange={(e) => {
                        const n = Number(e.target.value) || 4;
                        const conn: 2 | 4 | 6 | 8 = n <= 2 ? 2 : n <= 4 ? 4 : n <= 6 ? 6 : 8;
                        onChangePrefs((p) => ({
                          ...p,
                          concurrentFragments: n,
                          proDlRangeConnections: conn,
                        }));
                      }}
                      style={{'--slider-pct': `${pct}%`} as React.CSSProperties}
                      className="morph-slider"
                    />
                    <div className="mt-2 flex items-center justify-between font-mono-num text-[10px] font-semibold text-[var(--muted)]">
                      <span>1×</span>
                      <span>4×</span>
                      <span>8×</span>
                    </div>
                  </div>
                );
              })()}
            </div>
          </SettingsAccordionCard>

          {/* 3 & 4. Parallel HTTP Range Accelerator, Auto-Categorization & Link Downloader Defaults */}
          <SettingsDownloadsExtra
            prefs={prefs}
            lang={lang}
            onChangePrefs={onChangePrefs}
            onShowToast={onShowToast}
            forceOpenSignals={accordionSignals}
          />

          {/* 4b. Browser Sniffer & Download Reliability Shield (13 Individually Toggleable Modules) */}
          {(() => {
            const enabledShieldCount = DOWNLOAD_SHIELD_MODULES.filter((m) =>
              isDownloadShieldOn(prefs, m.key)
            ).length;
            const allShieldOn = enabledShieldCount === DOWNLOAD_SHIELD_MODULES.length;
            const toggleLabel = allShieldOn
              ? lang === 'tr'
                ? 'Tümünü Kapat'
                : 'Deselect All'
              : lang === 'tr'
                ? 'Tümünü Seç'
                : 'Select All';
            return (
              <SettingsAccordionCard
                settingId="downloads-shield"
                forceOpenSignal={accordionSignals['downloads-shield'] || 0}
                icon={<ShieldCheck className="h-4.5 w-4.5" />}
                title={
                  lang === 'tr'
                    ? 'Akış Avcısı & İndirme Kalkanı (13 Modül)'
                    : 'Browser Sniffer & Download Shield (13 Modules)'
                }
                subtitle={
                  lang === 'tr'
                    ? '403/429 koruması, reklam kalkanı, fMP4/AES-128, DASH (.mpd) ve otomatik devam modüllerini tek tek açıp kapat.'
                    : 'Individually toggle 403/429 protection, ad-block shield, fMP4/AES-128, DASH (.mpd), and auto-resume modules.'
                }
                badge={`${enabledShieldCount}/${DOWNLOAD_SHIELD_MODULES.length}`}
                rightSlotOnlyWhenOpen
                rightSlot={
                  <button
                    type="button"
                    role="switch"
                    aria-checked={allShieldOn}
                    aria-label={toggleLabel}
                    title={toggleLabel}
                    onClick={(e) => {
                      e.stopPropagation();
                      onChangePrefs((p) => {
                        const patch: Partial<Prefs> = {};
                        for (const m of DOWNLOAD_SHIELD_MODULES) patch[m.key] = !allShieldOn;
                        return {...p, ...patch};
                      });
                    }}
                    className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-all active:scale-95 ${
                      allShieldOn
                        ? 'border-[var(--accent)]/55 bg-[var(--accent)]/15 text-[var(--accent-text)]'
                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--ink)]'
                    }`}
                  >
                    <ListChecks className="h-4 w-4" />
                  </button>
                }
                defaultOpen={false}
              >
                <div className="space-y-3">

              {(
                [
                  {
                    phase: 1 as const,
                    titleTr: 'Koruma & Erişim',
                    titleEn: 'Protection & Access',
                  },
                  {
                    phase: 2 as const,
                    titleTr: 'Yakalama & Birleştirme',
                    titleEn: 'Capture & Muxing',
                  },
                  {
                    phase: 3 as const,
                    titleTr: 'Kararlılık & Kurtarma',
                    titleEn: 'Reliability & Recovery',
                  },
                  {
                    phase: 4 as const,
                    titleTr: 'Ağ, Bütünlük & Yedek Zincir',
                    titleEn: 'Network, Integrity & Fallback',
                  },
                ] as const
              ).map((group) => {
                const items = DOWNLOAD_SHIELD_MODULES.filter((m) => m.phase === group.phase);
                if (items.length === 0) return null;
                const onCount = items.filter((m) => isDownloadShieldOn(prefs, m.key)).length;
                return (
                  <div key={group.phase} className="space-y-1.5">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-[11px] font-bold text-[var(--muted)]">
                        {lang === 'tr' ? group.titleTr : group.titleEn}
                      </span>
                      <span className="font-mono-num text-[10px] font-semibold text-[var(--muted)]">
                        {onCount}/{items.length}
                      </span>
                    </div>
                    <div className="divide-y divide-[var(--line)]/60 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
                      {items.map((mod) => {
                        const enabled = isDownloadShieldOn(prefs, mod.key);
                        return (
                          <button
                            key={mod.key}
                            type="button"
                            role="switch"
                            aria-checked={enabled}
                            onClick={() =>
                              onChangePrefs((p) => ({
                                ...p,
                                [mod.key]: !isDownloadShieldOn(p, mod.key),
                              }))
                            }
                            className="flex min-h-[54px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--surface)]/50"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold leading-snug text-[var(--ink)]">
                                {lang === 'tr' ? mod.titleTr : mod.titleEn}
                              </p>
                              <p className="mt-0.5 text-[11px] leading-snug text-[var(--muted)]">
                                {lang === 'tr' ? mod.descTr : mod.descEn}
                              </p>
                            </div>
                            <span className="morph-switch shrink-0" data-checked={enabled ? 'true' : 'false'}>
                              <span className="morph-switch-thumb" />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
                </div>
              </SettingsAccordionCard>
            );
          })()}

          {/* 5. Collapsible Optional Python Morph Server */}
          <section
            data-setting-id="downloads-server"
            className={`overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)] ${
              highlightedSettingId === 'downloads-server' ? 'morph-search-highlight' : ''
            }`}
          >
            <button
              type="button"
              aria-expanded={serverExpanded}
              onClick={() => setServerExpanded((s) => !s)}
              className="flex w-full items-center justify-between gap-3 p-3.5 text-left transition-colors hover:bg-[var(--inset)]/40 sm:p-5"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--accent)]">
                  <Cloud className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold leading-tight text-[var(--ink)]">
                    {t('ServerSection', lang)}
                  </h2>
                  <p className="mt-0.5 break-words text-xs leading-snug text-[var(--muted)]">
                    {prefs.serverUrl.trim()
                      ? serverStatus || prefs.serverUrl.trim()
                      : t('NoServerUrl', lang)}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="hidden text-[11px] font-semibold text-[var(--accent-text)] sm:inline-block">
                  {(() => {
                    const hasUrl = Boolean(prefs.serverUrl.trim());
                    if (!hasUrl) return t('Optional', lang);
                    const isConnected =
                      serverStatus.startsWith(t('Connected', 'tr')) ||
                      serverStatus.startsWith(t('Connected', 'en'));
                    return isConnected
                      ? t('Connected', lang)
                      : lang === 'tr'
                        ? 'Ayarlandı'
                        : 'Configured';
                  })()}
                </span>
                <ChevronDown
                  className={`h-4 w-4 text-[var(--muted)] transition-transform duration-200 ${
                    serverExpanded ? 'rotate-180' : ''
                  }`}
                />
              </div>
            </button>

            {serverExpanded && (
              <div className="border-t border-[var(--line)]/75 px-3.5 pb-4 pt-3.5 sm:px-5 sm:pb-5 sm:pt-4">
                <p className="text-xs leading-relaxed text-[var(--muted)]">{t('ServerDesc', lang)}</p>

                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--muted)]">
                      {t('ServerUrl', lang)}
                    </label>
                    <input
                      type="url"
                      aria-label={t('ServerUrl', lang)}
                      value={prefs.serverUrl}
                      onChange={(e) => onChangePrefs((p) => ({...p, serverUrl: e.target.value}))}
                      placeholder="http://192.168.1.20:8000"
                      className="min-h-[46px] w-full rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-4 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--muted)]">
                      {t('ServerToken', lang)}
                    </label>
                    <input
                      type="password"
                      aria-label={t('ServerToken', lang)}
                      value={prefs.serverToken}
                      onChange={(e) => onChangePrefs((p) => ({...p, serverToken: e.target.value}))}
                      placeholder={t('Optional', lang)}
                      className="min-h-[46px] w-full rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-4 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                </div>

                <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={onTestServer}
                    className="flex min-h-[42px] items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-4 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)] whitespace-nowrap shrink-0"
                  >
                    <Cloud className="h-4 w-4 text-[var(--accent)]" />
                    <span>{t('TestConnection', lang)}</span>
                  </button>
                  {serverStatus && (
                    <span className="text-xs font-medium text-[var(--accent-text)]">{serverStatus}</span>
                  )}
                </div>

                <div className="mt-3.5 flex items-start gap-2 text-xs text-[var(--muted)]">
                  <Info className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{t('NoServerUrl', lang)}</span>
                </div>
              </div>
            )}
          </section>

          {/* 6. Compact Single-Line Collapsible Diagnostic & Feedback Panel at Bottom */}
          <section
            data-setting-id="downloads-diagnostics"
            className={`overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)] ${
              highlightedSettingId === 'downloads-diagnostics' ? 'morph-search-highlight' : ''
            }`}
          >
            <button
              type="button"
              aria-expanded={diagExpanded}
              onClick={() => setDiagExpanded((s) => !s)}
              className="flex w-full items-center justify-between gap-2.5 px-4 py-3 text-left transition-colors hover:bg-[var(--inset)]/40"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <Activity className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                <span className="text-xs font-bold leading-snug text-[var(--ink)]">
                  {t('DiagnosticsTitle', lang)}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {reports.length > 0 && (
                  <span className="font-mono-num text-[11px] font-bold text-[var(--accent-text)]">
                    {reports.length}
                  </span>
                )}
                <ChevronDown
                  className={`h-4 w-4 text-[var(--muted)] transition-transform duration-200 ${
                    diagExpanded ? 'rotate-180' : ''
                  }`}
                />
              </div>
            </button>

            {diagExpanded && (
              <div className="border-t border-[var(--line)]/75 px-4 pb-4 pt-3.5">
                <p className="text-[11px] leading-relaxed text-[var(--muted)]">
                  {t('DiagnosticsDesc', lang)}
                </p>

                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={handleCopyDiagnostics}
                    className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[var(--accent)]/45 bg-[var(--inset)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
                  >
                    <Copy className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                    <span className="text-center leading-tight">
                      {copiedDiag
                        ? lang === 'tr'
                          ? 'Kopyalandı!'
                          : 'Copied!'
                        : t('CopyDiagnosticBtn', lang)}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleShareDiagnostics}
                    className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
                  >
                    <Share2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                    <span className="text-center leading-tight">{t('ShareDiagnosticBtn', lang)}</span>
                  </button>
                </div>

                {reports.length > 0 && (
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setShowLogDetails((s) => !s)}
                      className="flex min-h-[42px] items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs font-semibold text-[var(--muted)] hover:text-[var(--ink)] whitespace-nowrap"
                    >
                      {showLogDetails
                        ? t('HideDiagnosticLogs', lang)
                        : `${t('ShowDiagnosticLogs', lang)} (${reports.length})`}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        clearDiagnosticReports();
                        setReports([]);
                        setShowLogDetails(false);
                      }}
                      className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs font-semibold text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--ink)] whitespace-nowrap"
                    >
                      <Trash2 className="h-3.5 w-3.5 shrink-0" />
                      <span>{t('Clear', lang)}</span>
                    </button>
                  </div>
                )}

                {showLogDetails && reports.length > 0 && (
                  <pre className="mt-3 max-h-56 overflow-auto rounded-xl border border-[var(--line)] bg-[var(--inset)] p-3 font-mono text-[11px] leading-relaxed text-[var(--muted)] whitespace-pre-wrap break-words">
                    {formatDiagnosticSummaryBundle(5)}
                  </pre>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {/* CATEGORY 3: PERMISSIONS */}
      {category === 'permissions' && (
        <div className="mt-4 space-y-4">
          <section
            data-setting-id="permissions-card"
            className={`space-y-4 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-3.5 sm:p-5 ${
              highlightedSettingId === 'permissions-card' ? 'morph-search-highlight' : ''
            }`}
          >
            {/* Header matching Appearance / Updates / Downloads */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-2.5 sm:gap-3">
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={handlePermShieldTap}
                  aria-label={t('PermissionsSection', lang)}
                  className="flex h-9 w-9 shrink-0 cursor-default items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--accent)] focus:outline-none"
                >
                  <ShieldCheck className="h-4.5 w-4.5" />
                </button>
                <div className="min-w-0">
                  <h2 className="text-base font-bold leading-snug text-[var(--ink)]">
                    {t('PermissionsSection', lang)}
                  </h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-[var(--muted)]">
                    {t('PermissionsDesc', lang)}
                  </p>
                </div>
              </div>
              <span className="font-mono-num shrink-0 pt-0.5 text-xs font-bold text-[var(--accent-text)]">
                {(['storage', 'media', 'notifications', 'clipboard'] as const).filter(
                  (k) => perms[k] === 'granted' || perms[k] === 'ready'
                ).length}
                /4
              </span>
            </div>

            {/* Unified Inset List matching Settings rows */}
            <div className="divide-y divide-[var(--line)]/55 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
              {(
                [
                  {
                    key: 'storage' as const,
                    title: t('PermStorage', lang),
                    desc: t('PermStorageDesc', lang),
                    Icon: FolderCheck,
                  },
                  {
                    key: 'media' as const,
                    title: t('PermMedia', lang),
                    desc: t('PermMediaDesc', lang),
                    Icon: ImageIcon,
                  },
                  {
                    key: 'notifications' as const,
                    title: t('PermNotifications', lang),
                    desc: t('PermNotificationsDesc', lang),
                    Icon: Bell,
                  },
                  {
                    key: 'clipboard' as const,
                    title: t('PermClipboard', lang),
                    desc: t('PermClipboardDesc', lang),
                    Icon: ClipboardPaste,
                  },
                ] as const
              ).map(({key, title, desc, Icon}) => {
                const state = perms[key];
                const isActionable = state === 'prompt';
                const isGranted = state === 'granted' || state === 'ready';
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={requestingPerms}
                    onClick={() => handleSinglePermission(key)}
                    data-active={isGranted ? 'true' : 'false'}
                    className="morph-setting-row flex min-h-[64px] w-full items-start gap-2.5 px-3 py-3 text-left disabled:opacity-70 sm:px-4"
                  >
                    <span
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                        isGranted
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'bg-[var(--surface)] text-[var(--muted)]'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="min-w-0 break-normal text-xs font-bold leading-snug text-[var(--ink)]">
                          {title}
                        </p>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-right text-[11.5px] font-semibold leading-tight break-normal ${
                            isGranted
                              ? 'text-[var(--accent-text)]'
                              : isActionable
                                ? 'text-[var(--ink)]'
                                : 'text-[var(--muted)]'
                          }`}
                        >
                          {isGranted && <Check className="h-3.5 w-3.5 shrink-0" />}
                          <span>{permBadgeLabel(state)}</span>
                          {!isGranted && <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" />}
                        </span>
                      </div>
                      <p className="mt-1 break-normal text-[11px] leading-snug text-[var(--muted)]">
                        {desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={requestingPerms}
              onClick={handleGrantAllPermissions}
              className="morph-tonal-btn flex h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 text-xs font-semibold whitespace-nowrap transition-transform active:scale-[0.98] disabled:opacity-70"
            >
              <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
              <span>{t('RequestPermissionsBtn', lang)}</span>
            </button>
          </section>
        </div>
      )}

      {/* CATEGORY 4: EXPERIMENTAL & CLASSIC REVERSIBLE FEATURES (HIDDEN UNTIL 7-TAP + PASSWORD-LOCKED) */}
      {category === 'experimental' && expTabVisible && !expUnlocked && (
        <div className="mt-5">
          <section className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-6">
            <div className="mx-auto flex max-w-sm flex-col items-center text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--accent)]/35 bg-[var(--inset)] text-[var(--accent)]">
                <Lock className="h-5 w-5" />
              </div>
              <h2 className="mt-3.5 text-base font-bold text-[var(--ink)]">
                {lang === 'tr' ? 'Deneysel Sekmesi Kilitli' : 'Experimental Tab Locked'}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
                {lang === 'tr'
                  ? 'Bu alandaki deneysel ayarlara erişmek için şifreyi gir.'
                  : 'Enter the password to access experimental controls.'}
              </p>

              <form onSubmit={handleExpUnlockSubmit} className="mt-4 w-full space-y-3">
                <div className="relative">
                  <input
                    type={expPassVisible ? 'text' : 'password'}
                    value={expPassInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setExpPassInput(val);
                      if (expPassError) setExpPassError(false);
                    }}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder={lang === 'tr' ? 'Şifre' : 'Password'}
                    aria-label={lang === 'tr' ? 'Deneysel sekme şifresi' : 'Experimental tab password'}
                    className={`h-11 w-full rounded-2xl border bg-[var(--inset)] pl-4 pr-11 text-sm font-semibold text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none ${
                      expPassError
                        ? 'border-red-500/80 focus:border-red-500'
                        : 'border-[var(--line)] focus:border-[var(--accent)]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setExpPassVisible((v) => !v)}
                    aria-label={
                      expPassVisible
                        ? lang === 'tr'
                          ? 'Şifreyi gizle'
                          : 'Hide password'
                        : lang === 'tr'
                          ? 'Şifreyi göster'
                          : 'Show password'
                    }
                    className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xl text-[var(--muted)] transition-colors hover:text-[var(--ink)]"
                  >
                    {expPassVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>

                {expPassError && (
                  <p className="text-left text-xs font-semibold text-[var(--danger)]">
                    {lang === 'tr'
                      ? 'Şifre hatalı. Lütfen tekrar dene.'
                      : 'Incorrect password. Please try again.'}
                  </p>
                )}

                <button
                  type="submit"
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl border border-[var(--accent-btn-start,var(--accent))]/60 bg-[var(--accent-btn-start,var(--accent))] px-4 text-xs font-bold text-[var(--accent-single-ink)] shadow-sm transition-transform active:scale-[0.98]"
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>{lang === 'tr' ? 'Kilidi Aç' : 'Unlock'}</span>
                </button>
              </form>
            </div>
          </section>
        </div>
      )}

      {/* CATEGORY 3.5: DEDICATED STORAGE TAB (Experimental opt-in; default OFF) */}
      {category === 'storage' && dedicatedStorageTab && (
        <div className="mt-4 space-y-3.5">{renderStorageSections()}</div>
      )}

      {category === 'experimental' && expTabVisible && expUnlocked && (
        <div className="mt-4 space-y-3.5">
          {/* Compact Inline Actions Row (no duplicate tab header card) */}
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="text-[11px] font-semibold text-[var(--muted)]">
              {lang === 'tr' ? 'Geliştirici & Beta Deneyleri' : 'Developer & Beta Labs'}
            </span>

            <div className="flex items-center gap-2">
              {(prefs.expAltLauncher ||
                prefs.expAltLauncherForMain === true ||
                prefs.expAltLauncherForMenus === false ||
                prefs.expAltLauncherForVideo === false ||
                prefs.expAltLauncherLabelsEnabled === false ||
                (prefs.expAltLauncherLabelMode && prefs.expAltLauncherLabelMode !== 'wrap') ||
                prefs.expAltLauncherShowDesc === false ||
                (prefs.expAltLauncherTextSize && prefs.expAltLauncherTextSize !== 'md') ||
                prefs.expSpinningGear ||
                prefs.expWheelBurnEffect ||
                (prefs.expWheelBurnStyle && prefs.expWheelBurnStyle !== 'classic_fire') ||
                prefs.expWheelSpinEnabled ||
                (prefs.expWheelSpinMode && prefs.expWheelSpinMode !== 'outer_ccw_inner_cw') ||
                (prefs.expWheelSpinTrigger && prefs.expWheelSpinTrigger !== 'always') ||
                prefs.expVideoExtraTimecodes ||
                prefs.expWheelCenterHoldCustomize ||
                prefs.expTouchTooltips ||
                prefs.expLegacySliders ||
                prefs.expFolderLabels ||
                prefs.expTerminal ||
                prefs.expAmbientAurora ||
                prefs.expUiSounds ||
                (prefs.expUiSoundProfile && prefs.expUiSoundProfile !== 'mechanical') ||
                (prefs.expTabTransition && prefs.expTabTransition !== 'instant') ||
                prefs.expBottomNavSettings ||
                prefs.expProDownloader ||
                prefs.expDlQualitySheet === false ||
                prefs.expDlExtraCloudResolvers === false ||
                prefs.expDlDebridBridge ||
                prefs.expDlShowQueueTab !== undefined ||
                prefs.expDlShowSnifferTab !== undefined ||
                prefs.expDlShowStudioHandoff !== undefined ||
                prefs.expDlShowEngineBar !== undefined ||
                prefs.expDlShowSpeedAndFolder !== undefined ||
                prefs.expDlShowTrimTool !== undefined ||
                prefs.expDlShowSponsorBlock !== undefined ||
                prefs.expDlShowSubtitlesAndCookie !== undefined ||
                prefs.expDlShowSupportedIcons === false ||
                prefs.expDlShowHistoryBtn === false ||
                prefs.expSnifferIframeFollow ||
                prefs.expSnifferCustomHeaders ||
                prefs.expSnifferNativeFetch ||
                prefs.expSnifferHlsMux ||
                prefs.expSnifferSizeProbe ||
                prefs.expSnifferKeepResults ||
                prefs.expSnifferShowUaToggle ||
                prefs.expSnifferShowCurlTool ||
                prefs.expSnifferShowStatusBar === false ||
                (prefs.expSnifferBrowserMode && prefs.expSnifferBrowserMode !== 'mobile') ||
                prefs.expDedicatedStorageTab ||
                prefs.expExportPipAudio === false ||
                prefs.expExportOverlapNormalVideo === false ||
                prefs.expAudioLiveDspPreview === false ||
                prefs.expAudioMultiFormatExport === false ||
                prefs.expSettingsSearch === false ||
                prefs.expGlobalSearch ||
                prefs.expSystemGuideFaq ||
                prefs.expLocalAiModels ||
                prefs.expDlChecksumVerifier ||
                (prefs.expDlEmptyQualityStyle && prefs.expDlEmptyQualityStyle !== 'change') ||
                (prefs.expMotionTrackPriority && prefs.expMotionTrackPriority !== 'pip_first') ||
                prefs.expSnifferPrivacyDrawer ||
                prefs.expDualSubtitleMerger ||
                prefs.expDeepMetadataInspector ||
                prefs.expSecurityShieldBadges ||
                prefs.expDlSmartDetect === false ||
                prefs.expDlErrorAdvisor === false ||
                prefs.expArmadilloReel ||
                prefs.expArmadilloHideOnFullPreview === false ||
                prefs.expArmadilloHideOnPlay === false ||
                prefs.expVideoMobileGridInHeader === false ||
                prefs.expVideoMobileMuteInTransport === false ||
                prefs.expFxStickySlider ||
                prefs.expFxFavRecent ||
                prefs.expFxHoldCompare ||
                prefs.expFxApplyAllClips ||
                prefs.expFxStyleRecipes ||
                prefs.expFxWatermarkSafeZone ||
                prefs.expFxMiniTimelineBar ||
                prefs.expFxDragToTimeline ||
                prefs.expFxRangePainter ||
                prefs.expVeUnlimitedPanelTop ||
                prefs.expSettingsDlInspectButtons ||
                prefs.expVeSkipLookDeleteConfirm) && (
                <button
                  type="button"
                  onClick={() => {
                    onChangePrefs((p) => ({
                      ...p,
                      expAltLauncher: false,
                      expAltLauncherStyle: 'cascade_sheet',
                      expAltLauncherForMain: false,
                      expAltLauncherForMenus: true,
                      expAltLauncherForVideo: true,
                      expAltLauncherLabelsEnabled: true,
                      expAltLauncherLabelMode: 'wrap',
                      expAltLauncherShowDesc: true,
                      expAltLauncherTextSize: 'md',
                      expSpinningGear: false,
                      expWheelBurnEffect: false,
                      expWheelBurnStyle: 'classic_fire',
                      expWheelSpinEnabled: false,
                      expWheelSpinMode: 'outer_ccw_inner_cw',
                      expWheelSpinTrigger: 'always',
                      expVideoExtraTimecodes: false,
                      expWheelCenterHoldCustomize: false,
                      expTouchTooltips: false,
                      expLegacySliders: false,
                      expFolderLabels: false,
                      expTerminal: false,
                      expAmbientAurora: false,
                      expUiSounds: false,
                      expUiSoundProfile: 'mechanical',
                      expTabTransition: 'instant',
                      expBottomNavSettings: false,
                      expDlQualitySheet: true,
                      expDlSmartDetect: true,
                      expDlErrorAdvisor: true,
                      expDlExtraCloudResolvers: true,
                      expDlDebridBridge: false,
                      expProDownloader: false,
                      expDlShowQueueTab: undefined,
                      expDlShowSnifferTab: undefined,
                      expDlShowStudioHandoff: undefined,
                      expDlShowEngineBar: undefined,
                      expDlShowSpeedAndFolder: undefined,
                      expDlShowTrimTool: undefined,
                      expDlShowSponsorBlock: undefined,
                      expDlShowSubtitlesAndCookie: undefined,
                      expDlShowSupportedIcons: true,
                      expDlShowHistoryBtn: true,
                      expSnifferIframeFollow: false,
                      expSnifferCustomHeaders: false,
                      expSnifferNativeFetch: false,
                      expSnifferHlsMux: false,
                      expSnifferSizeProbe: false,
                      expSnifferKeepResults: false,
                      expSnifferShowUaToggle: false,
                      expSnifferShowCurlTool: false,
                      expSnifferShowStatusBar: true,
                      expSnifferBrowserMode: 'mobile',
                      expDedicatedStorageTab: false,
                      expExportPipAudio: true,
                      expExportOverlapNormalVideo: true,
                      expAudioLiveDspPreview: true,
                      expAudioMultiFormatExport: true,
                      expSettingsSearch: true,
                      expGlobalSearch: false,
                      expSystemGuideFaq: false,
                      expLocalAiModels: false,
                      expDlChecksumVerifier: false,
                      expDlEmptyQualityStyle: 'change',
                      expMotionTrackPriority: 'pip_first',
                      expSnifferPrivacyDrawer: false,
                      expDualSubtitleMerger: false,
                      expDeepMetadataInspector: false,
                      expSecurityShieldBadges: false,
                      expArmadilloReel: false,
                      expArmadilloHideOnFullPreview: true,
                      expArmadilloHideOnPlay: true,
                      expVideoMobileGridInHeader: true,
                      expVideoMobileMuteInTransport: true,
                      expFxStickySlider: false,
                      expFxFavRecent: false,
                      expFxHoldCompare: false,
                      expFxApplyAllClips: false,
                      expFxStyleRecipes: false,
                      expFxWatermarkSafeZone: false,
                      expFxMiniTimelineBar: false,
                      expFxDragToTimeline: false,
                      expFxRangePainter: false,
                      expVeUnlimitedPanelTop: false,
                      expSettingsDlInspectButtons: false,
                      expVeSkipLookDeleteConfirm: false,
                    }));
                    onShowToast?.(
                      lang === 'tr'
                        ? 'Deneysel ayarlar varsayılana döndürüldü.'
                        : 'Experimental settings restored to defaults.'
                    );
                  }}
                  className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)] active:scale-95"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                  <span>{lang === 'tr' ? 'Sıfırla' : 'Reset'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleExpLock}
                className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)] active:scale-95"
              >
                <Lock className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>{lang === 'tr' ? 'Kilitle' : 'Lock'}</span>
              </button>
            </div>
          </div>

          {/* 1. NEW BETA ENGINE FEATURES */}
          {(() => {
            const engineBetaItems = [
              {
                key: 'expExportPipAudio' as const,
                Icon: Film,
                defaultOn: true,
                titleTr: 'PiP Ses Miksajı (V2–V5)',
                titleEn: 'PiP Audio Mix (V2–V5)',
                descTr:
                  'Susturulmamış V2–V5 PiP kliplerinin seslerini zaman çizelgesi konumuna göre ana sese miksler.',
                descEn:
                  'Mixes audio from unmuted V2–V5 PiP clips into the final export at their exact timeline offsets.',
              },
              {
                key: 'expExportOverlapNormalVideo' as const,
                Icon: Layers,
                defaultOn: true,
                titleTr: 'Çakışan Katman Birleştirme',
                titleEn: 'Overlapping Layer Composite',
                descTr:
                  'Katman çakışması açıkken V1 ile çakışan normal V2–V5 kliplerini çakıştığı aralıkta tam ekran bindirir.',
                descEn:
                  'Composites overlapping normal V2–V5 clips full-frame over V1 during their overlap window.',
              },
              {
                key: 'expAudioLiveDspPreview' as const,
                Icon: Volume2,
                defaultOn: true,
                titleTr: 'Canlı DSP Önizleme',
                titleEn: 'Live DSP Preview',
                descTr:
                  'Ses Stüdyosu oynatırken Fade, Sessiz Bölge, Gürültü Azaltma ve Kompresörü canlı duyurur.',
                descEn:
                  'Audibly previews Fade, Mute Region, Denoise, and Compressor live during playback.',
              },
              {
                key: 'expAudioMultiFormatExport' as const,
                Icon: Music,
                defaultOn: true,
                titleTr: 'Çoklu Ses Dışa Aktarımı',
                titleEn: 'Multi-Format Audio Export',
                descTr:
                  'Ses Stüdyosu çıktısını WAV yanında MP3, M4A veya OGG olarak kaydetme seçeneği sunar.',
                descEn:
                  'Adds WAV, MP3, M4A, and OGG export format selection in Audio Studio.',
              },
            ] as const;
            const activeBetaCount = engineBetaItems.filter((it) => prefs[it.key] !== false).length;
            return (
              <SettingsAccordionCard
                settingId="experimental-beta-engines"
                forceOpenSignal={accordionSignals['experimental-beta-engines'] || 0}
                icon={<Cpu className="h-4.5 w-4.5" />}
                title={lang === 'tr' ? 'Beta Motorlar' : 'Beta Engines'}
                subtitle={
                  lang === 'tr'
                    ? 'FFmpeg dışa aktarım ve ses işleme deneyleri'
                    : 'FFmpeg export and audio engine features'
                }
                badge={`${activeBetaCount}/${engineBetaItems.length} ${lang === 'tr' ? 'aktif' : 'on'}`}
                defaultOpen={false}
                accentBorder={true}
              >
                <div className="divide-y divide-[var(--line)]/55 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
                  {engineBetaItems.map((item) => {
                    const checked = prefs[item.key] !== false;
                    const ItemIcon = item.Icon;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        role="switch"
                        aria-checked={checked}
                        data-active={checked ? 'true' : 'false'}
                        onClick={() =>
                          onChangePrefs((p) => ({
                            ...p,
                            [item.key]: p[item.key] === false,
                          }))
                        }
                        className="morph-setting-row flex min-h-[60px] w-full items-center justify-between gap-3 px-3.5 py-3 text-left"
                      >
                        <div className="flex min-w-0 flex-1 items-start gap-2.5">
                          <span
                            className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                              checked
                                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                : 'bg-[var(--surface)] text-[var(--muted)]'
                            }`}
                          >
                            <ItemIcon className="h-3.5 w-3.5" />
                          </span>
                          <div className="min-w-0">
                            <p className="break-normal text-xs font-bold leading-snug text-[var(--ink)]">
                              {lang === 'tr' ? item.titleTr : item.titleEn}
                            </p>
                            <p className="mt-0.5 text-[11px] leading-snug text-[var(--muted)]">
                              {lang === 'tr' ? item.descTr : item.descEn}
                            </p>
                          </div>
                        </div>
                        <span className="morph-switch shrink-0" data-checked={checked ? 'true' : 'false'}>
                          <span className="morph-switch-thumb" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </SettingsAccordionCard>
            );
          })()}

          {/* 2. CASCADING TOOL LAUNCHER (Collapsible) */}
          {(() => {
            const altEnabled = Boolean(prefs.expAltLauncher);
            const altStyle: ExpLauncherStyle = prefs.expAltLauncherStyle ?? 'cascade_sheet';
            const forMenus = prefs.expAltLauncherForMenus !== false;
            const forMain = prefs.expAltLauncherForMain === true;
            const forVideo = prefs.expAltLauncherForVideo !== false;
            const {labelsEnabled, labelMode, showDesc, textSize} =
              resolveLauncherLabelPrefs(prefs);
            const previewTitleSize =
              textSize === 'sm' ? 'text-[10.5px]' : textSize === 'lg' ? 'text-[12.5px]' : 'text-[11.5px]';
            const previewDescSize =
              textSize === 'sm' ? 'text-[9.5px]' : textSize === 'lg' ? 'text-[10.5px]' : 'text-[10px]';

            return (
              <SettingsAccordionCard
                settingId="experimental-launcher"
                forceOpenSignal={accordionSignals['experimental-launcher'] || 0}
                icon={<Layers className="h-4.5 w-4.5" />}
                title={
                  lang === 'tr'
                    ? 'Kademeli Başlatıcı'
                    : 'Cascading Launcher'
                }
                subtitle={
                  lang === 'tr'
                    ? 'Seçili menülerde klasik çark yerine 5 kademeli başlatıcı'
                    : 'Replace classic wheel with a 5-style cascading launcher'
                }
                badge={altEnabled ? (lang === 'tr' ? 'Açık' : 'On') : lang === 'tr' ? 'Kapalı' : 'Off'}
                accentBorder={altEnabled}
                defaultOpen={false}
              >
                <div className="space-y-3">
                  {/* Block A: Master Toggle + Menu Scope Rail */}
                  <div className="divide-y divide-[var(--line)]/55 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={altEnabled}
                      data-active={altEnabled ? 'true' : 'false'}
                      onClick={() => {
                        const next = !altEnabled;
                        onChangePrefs((p) => ({
                          ...p,
                          expAltLauncher: next,
                          expAltLauncherStyle: p.expAltLauncherStyle ?? 'cascade_sheet',
                        }));
                        onShowToast?.(
                          next
                            ? lang === 'tr'
                              ? 'Kademeli Araç Başlatıcı aktif — hangi menülerde çalışacağını aşağıdan seçebilirsin.'
                              : 'Cascading Tool Launcher enabled — pick target menus below.'
                            : lang === 'tr'
                              ? 'Tüm menülerde klasik çark sistemi tekrar aktif.'
                              : 'Classic wheel system restored everywhere.'
                        );
                      }}
                      className="morph-setting-row flex min-h-[60px] w-full items-center justify-between gap-3 px-3.5 py-3 text-left"
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-2.5">
                        <span
                          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                            altEnabled
                              ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                              : 'bg-[var(--surface)] text-[var(--muted)]'
                          }`}
                        >
                          <Layers className="h-3.5 w-3.5" />
                        </span>
                        <div className="min-w-0">
                          <p className="break-normal text-xs font-bold leading-snug text-[var(--ink)]">
                            {lang === 'tr'
                              ? 'Kademeli Başlatıcı'
                              : 'Cascading Launcher'}
                          </p>
                          <p className="mt-0.5 text-[11px] leading-snug text-[var(--muted)]">
                            {lang === 'tr'
                              ? 'Çark düğmesi ve 30 sn yanma efekti korunur; seçtiğin menülerde klasik çark yerine kademeli başlatıcı açılır.'
                              : 'Your floating Wheel button & 30s burn effect stay intact; selected menus open the cascading launcher.'}
                          </p>
                        </div>
                      </div>
                      <span
                        className="morph-switch shrink-0"
                        data-checked={altEnabled ? 'true' : 'false'}
                      >
                        <span className="morph-switch-thumb" />
                      </span>
                    </button>

                    {/* Independent Scope Toggles: Convert/Tools/Actions vs Main Wheel vs Video Editor */}
                    <div className="px-3.5 py-3">
                      <p className="text-[11px] font-bold text-[var(--ink)]">
                        {lang === 'tr' ? 'Hangi Menülerde Kullanılsın?' : 'Where Should It Apply?'}
                      </p>
                      <p className="mt-0.5 text-[10.5px] leading-snug text-[var(--muted)]">
                        {lang === 'tr'
                          ? 'Kapalı bıraktığın menüler klasik çark olarak çalışmaya devam eder.'
                          : 'Any area left off keeps using the classic radial wheel.'}
                      </p>
                      <div className="mt-2.5 flex w-full items-stretch gap-1.5">
                        {(
                          [
                            {
                              key: 'expAltLauncherForMenus' as const,
                              checked: forMenus,
                              Icon: Layers,
                              titleTr: 'Dönüştür · Araçlar',
                              titleEn: 'Convert · Tools',
                            },
                            {
                              key: 'expAltLauncherForMain' as const,
                              checked: forMain,
                              Icon: SlidersHorizontal,
                              titleTr: 'Çark',
                              titleEn: 'Wheel',
                            },
                            {
                              key: 'expAltLauncherForVideo' as const,
                              checked: forVideo,
                              Icon: Play,
                              titleTr: 'Video Düzenleyici',
                              titleEn: 'Video Editor',
                            },
                          ] as const
                        ).map((scope) => {
                          const isExpanded = expLauncherFocusedScope === scope.key;
                          const ScopeIcon = scope.Icon;
                          return (
                            <button
                              key={scope.key}
                              type="button"
                              aria-expanded={isExpanded}
                              aria-label={`${lang === 'tr' ? scope.titleTr : scope.titleEn}: ${
                                scope.checked
                                  ? lang === 'tr'
                                    ? 'Açık'
                                    : 'On'
                                  : lang === 'tr'
                                    ? 'Kapalı'
                                    : 'Off'
                              }`}
                              title={lang === 'tr' ? scope.titleTr : scope.titleEn}
                              onClick={() => {
                                if (!isExpanded) {
                                  setExpLauncherFocusedScope(scope.key);
                                } else {
                                  onChangePrefs((p) => ({
                                    ...p,
                                    [scope.key]: !scope.checked,
                                  }));
                                }
                              }}
                              className={`flex min-h-[44px] items-center overflow-hidden rounded-xl border transition-all duration-200 focus:outline-none ${
                                isExpanded
                                  ? 'flex-1 justify-between gap-1.5 px-2.5 py-1.5 text-left'
                                  : 'w-[44px] shrink-0 justify-center p-1.5'
                              } ${
                                scope.checked
                                  ? isExpanded
                                    ? 'border-[var(--accent)]/70 bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                                    : 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] shadow-sm'
                                  : isExpanded
                                    ? 'border-[var(--line)] bg-[var(--surface)]/80 text-[var(--ink)]'
                                    : 'border-[var(--line)] bg-[var(--surface)]/65 text-[var(--muted)] hover:border-[var(--accent)]/40 hover:text-[var(--ink)]'
                              }`}
                            >
                              {isExpanded ? (
                                <>
                                  <div className="flex min-w-0 flex-1 items-center gap-2">
                                    <ScopeIcon
                                      className={`h-4 w-4 shrink-0 ${
                                        scope.checked ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
                                      }`}
                                    />
                                    <span className="break-normal text-[11.5px] font-bold leading-[1.15] text-[var(--ink)]">
                                      {lang === 'tr' ? scope.titleTr : scope.titleEn}
                                    </span>
                                  </div>
                                  <span className="inline-flex w-[36px] shrink-0 items-center justify-end">
                                    <span
                                      className="morph-switch origin-right scale-[0.78]"
                                      data-checked={scope.checked ? 'true' : 'false'}
                                    >
                                      <span className="morph-switch-thumb" />
                                    </span>
                                  </span>
                                </>
                              ) : (
                                <ScopeIcon className="h-4 w-4 shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Block B: 5 Selectable Styles (Clean Morph Cards) */}
                  {(() => {
                    const activeAltStyleMeta =
                      EXP_LAUNCHER_STYLES.find((st) => st.id === altStyle) ?? EXP_LAUNCHER_STYLES[0];
                    return (
                      <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
                        <div className="flex items-center justify-between gap-2 border-b border-[var(--line)]/65 px-3.5 py-2.5">
                          <span className="text-[11px] font-bold text-[var(--ink)]">
                            {lang === 'tr' ? 'Başlatıcı Stili' : 'Launcher Style'}
                          </span>
                          <span className="text-[11px] font-semibold text-[var(--accent-text)]">
                            {lang === 'tr' ? activeAltStyleMeta.titleTr : activeAltStyleMeta.titleEn}
                          </span>
                        </div>
                        <div
                          role="radiogroup"
                          aria-label={lang === 'tr' ? 'Başlatıcı stili seç' : 'Choose launcher style'}
                          className="grid grid-cols-1 gap-2 p-2.5 sm:grid-cols-2"
                        >
                          {EXP_LAUNCHER_STYLES.map((st, idx) => {
                            const StyleIcon = st.icon;
                            const selected = altStyle === st.id;
                            return (
                              <button
                                key={st.id}
                                type="button"
                                role="radio"
                                aria-checked={selected}
                                onClick={() =>
                                  onChangePrefs((p) => ({
                                    ...p,
                                    expAltLauncherStyle: st.id,
                                  }))
                                }
                                className={`flex min-h-[56px] items-start gap-2.5 rounded-xl border p-3 text-left transition-all active:scale-[0.98] ${
                                  idx === 4 ? 'sm:col-span-2' : ''
                                } ${
                                  selected
                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] shadow-sm'
                                    : 'border-[var(--line)] bg-[var(--surface)]/65 hover:border-[var(--accent)]/45'
                                }`}
                              >
                                <span
                                  className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                                    selected
                                      ? 'bg-[var(--accent-btn-start,var(--accent))] text-[var(--accent-single-ink)]'
                                      : 'bg-[var(--inset)] text-[var(--muted)]'
                                  }`}
                                >
                                  <StyleIcon className="h-3.5 w-3.5" />
                                </span>
                                <div className="min-w-0 flex-1">
                                  <p className="break-normal text-xs font-bold leading-snug text-[var(--ink)]">
                                    {lang === 'tr' ? st.titleTr : st.titleEn}
                                  </p>
                                  <p
                                    className={`mt-0.5 text-[11px] leading-snug ${
                                      selected ? 'text-[var(--ink)]/80' : 'text-[var(--muted)]'
                                    }`}
                                  >
                                    {lang === 'tr' ? st.descTr : st.descEn}
                                  </p>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Block C: Label & Text Appearance Settings — Unified Hairline Card */}
                  <div className="divide-y divide-[var(--line)]/55 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={labelsEnabled}
                      data-active={labelsEnabled ? 'true' : 'false'}
                      aria-label={
                        lang === 'tr' ? 'Stil yazılarını aç veya kapat' : 'Toggle launcher labels'
                      }
                      onClick={() =>
                        onChangePrefs((p) => ({
                          ...p,
                          expAltLauncherLabelsEnabled: !labelsEnabled,
                          expAltLauncherLabelMode:
                            p.expAltLauncherLabelMode === 'hidden'
                              ? 'wrap'
                              : (p.expAltLauncherLabelMode ?? 'wrap'),
                        }))
                      }
                      className="morph-setting-row flex min-h-[58px] w-full items-center justify-between gap-3 px-3.5 py-3 text-left"
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-2.5">
                        <span
                          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                            labelsEnabled
                              ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                              : 'bg-[var(--surface)] text-[var(--muted)]'
                          }`}
                        >
                          <FileText className="h-3.5 w-3.5" />
                        </span>
                        <div className="min-w-0">
                          <p className="break-normal text-xs font-bold leading-snug text-[var(--ink)]">
                            {lang === 'tr'
                              ? 'Stil Yazıları ve Etiket Görünümü'
                              : 'Launcher Labels & Text Display'}
                          </p>
                          <p className="mt-0.5 text-[11px] leading-snug text-[var(--muted)]">
                            {lang === 'tr'
                              ? 'Kapattığında sadece ikon görünür; açıkken yazının nasıl yerleşeceğini aşağıdan seç.'
                              : 'Turn off for an icon-only look; when on, choose how labels display below.'}
                          </p>
                        </div>
                      </div>
                      <span
                        className="morph-switch shrink-0"
                        data-checked={labelsEnabled ? 'true' : 'false'}
                      >
                        <span className="morph-switch-thumb" />
                      </span>
                    </button>

                    {/* Symmetric 2x2 Grid of 4 Label Display Modes */}
                    <div
                      role="radiogroup"
                      aria-label={
                        lang === 'tr' ? 'Yazı gösterim biçimi' : 'Label display mode'
                      }
                      className={`grid grid-cols-2 gap-2 p-2.5 transition-opacity ${
                        labelsEnabled ? 'opacity-100' : 'pointer-events-none opacity-45'
                      }`}
                    >
                      {EXP_LAUNCHER_LABEL_MODES.map((m) => {
                        const ModeIcon = m.icon;
                        const selected = labelMode === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() =>
                              onChangePrefs((p) => ({
                                ...p,
                                expAltLauncherLabelsEnabled: true,
                                expAltLauncherLabelMode: m.id,
                              }))
                            }
                            className={`flex min-h-[54px] items-start gap-2 rounded-xl border p-2.5 text-left transition-all active:scale-[0.98] ${
                              selected
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)] shadow-sm'
                                : 'border-[var(--line)] bg-[var(--surface)]/65 hover:border-[var(--accent)]/45'
                            }`}
                          >
                            <span
                              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition-colors ${
                                selected
                                  ? 'bg-[var(--accent-btn-start,var(--accent))] text-[var(--accent-single-ink)]'
                                  : 'bg-[var(--inset)] text-[var(--muted)]'
                              }`}
                            >
                              <ModeIcon className="h-3.5 w-3.5" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="break-normal text-[11px] font-bold leading-snug text-[var(--ink)]">
                                {lang === 'tr' ? m.titleTr : m.titleEn}
                              </p>
                              <p
                                className={`mt-0.5 text-[10.5px] leading-snug ${
                                  selected ? 'text-[var(--ink)]/80' : 'text-[var(--muted)]'
                                }`}
                              >
                                {lang === 'tr' ? m.descTr : m.descEn}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Text Size + Secondary Descriptions Row */}
                    <div
                      className={`grid grid-cols-1 gap-px bg-[var(--line)]/55 sm:grid-cols-2 ${
                        labelsEnabled ? '' : 'pointer-events-none opacity-45'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 bg-[var(--inset)] px-3.5 py-2.5">
                        <span className="text-[11px] font-bold text-[var(--ink)]">
                          {lang === 'tr' ? 'Yazı Boyutu' : 'Text Size'}
                        </span>
                        <div className="flex items-center gap-0.5 rounded-xl border border-[var(--line)] bg-[var(--paper)]/75 p-0.5">
                          {(
                            [
                              {id: 'sm' as ExpLauncherTextSize, tr: 'Küçük', en: 'Small'},
                              {id: 'md' as ExpLauncherTextSize, tr: 'Normal', en: 'Medium'},
                              {id: 'lg' as ExpLauncherTextSize, tr: 'Büyük', en: 'Large'},
                            ] as const
                          ).map((sz) => {
                            const active = textSize === sz.id;
                            return (
                              <button
                                key={sz.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() =>
                                  onChangePrefs((p) => ({
                                    ...p,
                                    expAltLauncherTextSize: sz.id,
                                  }))
                                }
                                className={`min-h-[42px] rounded-lg border px-2.5 text-[11px] font-bold transition-all whitespace-nowrap ${
                                  active
                                    ? 'border-[var(--accent)]/60 bg-[var(--surface)] text-[var(--accent-text)] shadow-sm'
                                    : 'border-[var(--line)]/60 bg-[var(--surface)]/35 text-[var(--muted)] hover:border-[var(--accent)]/40 hover:text-[var(--ink)]'
                                }`}
                              >
                                {lang === 'tr' ? sz.tr : sz.en}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={showDesc}
                        onClick={() =>
                          onChangePrefs((p) => ({
                            ...p,
                            expAltLauncherShowDesc: !showDesc,
                          }))
                        }
                        className="flex min-h-[48px] items-center justify-between gap-2 bg-[var(--inset)] px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--surface)]/45"
                      >
                        <span className="text-[11px] font-bold text-[var(--ink)]">
                          {lang === 'tr' ? 'Alt Açıklamalar' : 'Sub-Descriptions'}
                        </span>
                        <span
                          className="morph-switch"
                          data-checked={showDesc ? 'true' : 'false'}
                        >
                          <span className="morph-switch-thumb" />
                        </span>
                      </button>
                    </div>

                    {/* Live Mini-Preview of Long Tool Labels */}
                    <div className="bg-[var(--paper)]/45 px-3.5 py-3">
                      <p className="mb-2 text-[10px] font-semibold text-[var(--muted)]">
                        {lang === 'tr' ? 'Canlı Önizleme' : 'Live Preview'}
                      </p>
                      <div
                        className={`grid gap-2 ${
                          labelsEnabled ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2 max-w-[144px]'
                        }`}
                      >
                        {[
                          {
                            id: 'p1',
                            label: lang === 'tr' ? 'Ses Normalleştir (LUFS)' : 'Audio Loudness Normalize',
                            desc: lang === 'tr' ? 'Yayın seviyesine dengeler' : 'Broadcast loudness match',
                            accent: '#E94F78',
                            Icon: Volume2,
                          },
                          {
                            id: 'p2',
                            label: lang === 'tr' ? 'Arka Plan Gürültü Azalt' : 'Background Noise Reduce',
                            desc: lang === 'tr' ? 'Dip sesleri temizler' : 'Cleans ambient hiss',
                            accent: '#42C9D9',
                            Icon: Sparkles,
                          },
                        ].map((sample) => (
                          <div
                            key={sample.id}
                            className={`flex overflow-hidden rounded-xl border ${
                              labelsEnabled && labelMode === 'cloud'
                                ? 'border-transparent bg-transparent'
                                : 'border-[var(--line)] bg-[var(--inset)]'
                            } ${
                              labelsEnabled
                                ? 'min-h-[52px] items-center gap-2.5 px-2.5 py-2'
                                : 'min-h-[46px] items-center justify-center p-2'
                            }`}
                          >
                            <span
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                              style={{
                                backgroundColor: `${sample.accent}22`,
                                color: sample.accent,
                              }}
                            >
                              <sample.Icon className="h-3.5 w-3.5" />
                            </span>
                            {labelsEnabled && (
                              <div className="min-w-0 flex-1 overflow-hidden">
                                <LauncherLabel
                                  text={sample.label}
                                  mode={labelMode}
                                  enabled={labelsEnabled}
                                  accent={sample.accent}
                                  className={`font-bold text-[var(--ink)] ${previewTitleSize}`}
                                />
                                {showDesc && (
                                  <LauncherDesc
                                    text={sample.desc}
                                    mode={labelMode}
                                    className={`mt-0.5 text-[var(--muted)] ${previewDescSize}`}
                                  />
                                )}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </SettingsAccordionCard>
            );
          })()}

          {/* 3. QUICK WHEEL EFFECTS (30s Burn + Dual-Layer Spin) */}
          <SettingsAccordionCard
            settingId="experimental-wheel-fx"
            forceOpenSignal={accordionSignals['experimental-wheel-fx'] || 0}
            icon={<Sparkles className="h-4.5 w-4.5" />}
            title={lang === 'tr' ? 'Çark Efektleri' : 'Wheel Effects'}
            subtitle={
              lang === 'tr'
                ? '30 sn yanma (12 tasarım) ve çift katmanlı dönüş'
                : '30s burn effects (12 styles) & dual-layer spin'
            }
            badge={
              [
                prefs.expWheelBurnEffect ? (lang === 'tr' ? 'Yanma' : 'Burn') : null,
                prefs.expWheelSpinEnabled ? (lang === 'tr' ? 'Dönüş' : 'Spin') : null,
              ]
                .filter(Boolean)
                .join(' · ') || (lang === 'tr' ? 'Kapalı' : 'Off')
            }
            accentBorder={Boolean(prefs.expWheelBurnEffect || prefs.expWheelSpinEnabled)}
            defaultOpen={false}
          >
            <div className="space-y-3">
              {/* Quick Wheel 30s Burn Effect (12 Designs) */}
              {(() => {
                const burnEnabled = Boolean(prefs.expWheelBurnEffect);
                const activeBurnStyle: WheelBurnStylePref = prefs.expWheelBurnStyle ?? 'classic_fire';

                return (
                  <div className="divide-y divide-[var(--line)]/55 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={burnEnabled}
                      data-active={burnEnabled ? 'true' : 'false'}
                      onClick={() =>
                        onChangePrefs((p) => ({
                          ...p,
                          expWheelBurnEffect: !p.expWheelBurnEffect,
                        }))
                      }
                      className="morph-setting-row flex min-h-[60px] w-full items-center justify-between gap-3 px-3.5 py-3 text-left"
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-2.5">
                        <span
                          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                            burnEnabled
                              ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                              : 'bg-[var(--surface)] text-[var(--muted)]'
                          }`}
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                        </span>
                        <div className="min-w-0">
                          <p className="break-normal text-xs font-bold leading-snug text-[var(--ink)]">
                            {lang === 'tr'
                              ? '30 sn Yanma Efekti'
                              : '30s Burn Effect'}
                          </p>
                          <p className="mt-0.5 text-[11px] leading-snug text-[var(--muted)]">
                            {lang === 'tr'
                              ? 'Açıkken seçtiğin çark şeklinin etrafında 30 saniyede bir yanma efekti oynatır. Çark şekillerini Görünüm sekmesinden seçebilirsin.'
                              : 'Plays a periodic 30s burn effect around your chosen wheel shape. Wheel shapes are configured under Appearance.'}
                          </p>
                        </div>
                      </div>
                      <span className="morph-switch shrink-0" data-checked={burnEnabled ? 'true' : 'false'}>
                        <span className="morph-switch-thumb" />
                      </span>
                    </button>

                    {/* 12 Distinct 30-Second Burn Effects — Balanced 2x6 / 3x4 Grid */}
                    {(() => {
                      const activeBurnMeta =
                        WHEEL_BURN_STYLES.find((s) => s.id === activeBurnStyle) ??
                        WHEEL_BURN_STYLES[0];
                      return (
                        <div className="px-3.5 py-3">
                          <div className="mb-2 flex items-center justify-between gap-2">
                            <p className="text-[11px] font-bold text-[var(--ink)]">
                              {lang === 'tr' ? 'Yanma Efekti Stili' : 'Burn Effect Style'}
                            </p>
                            <span className="text-[10.5px] font-semibold text-[var(--accent-text)]">
                              {burnEnabled
                                ? lang === 'tr'
                                  ? activeBurnMeta.titleTr
                                  : activeBurnMeta.titleEn
                                : lang === 'tr'
                                  ? 'Seçince açılır'
                                  : 'Tap to enable'}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                            {WHEEL_BURN_STYLES.map((styleItem) => {
                              const selected = activeBurnStyle === styleItem.id;
                              return (
                                <button
                                  key={styleItem.id}
                                  type="button"
                                  aria-pressed={selected && burnEnabled}
                                  onClick={() =>
                                    onChangePrefs((p) => ({
                                      ...p,
                                      expWheelBurnEffect: true,
                                      expWheelBurnStyle: styleItem.id,
                                    }))
                                  }
                                  className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-all active:scale-[0.98] ${
                                    selected && burnEnabled
                                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] shadow-sm'
                                      : selected
                                        ? 'border-[var(--accent)]/45 bg-[var(--surface)]/75'
                                        : 'border-[var(--line)] bg-[var(--paper)]/55 hover:border-[var(--accent)]/45'
                                  }`}
                                >
                                  <span
                                    className={`h-4 w-4 shrink-0 rounded-full border-0 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.25),0_1px_2px_rgba(0,0,0,0.2)] ${
                                      selected && burnEnabled ? 'ring-2 ring-[var(--accent)]/55' : ''
                                    }`}
                                    style={{
                                      backgroundImage: `linear-gradient(135deg, ${styleItem.accent}, ${styleItem.secondary})`,
                                      backgroundOrigin: 'border-box',
                                      backgroundClip: 'border-box',
                                      backgroundRepeat: 'no-repeat',
                                    }}
                                  />
                                  <span className="min-w-0 flex-1 break-normal text-[11px] font-semibold leading-snug text-[var(--ink)]">
                                    {lang === 'tr' ? styleItem.titleTr : styleItem.titleEn}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                );
              })()}

              {/* Separate Experimental Feature: Full-Body & Dual-Layer Quick Wheel Spin (Collapsible Details + Always/Press Trigger) */}
              {(() => {
                const spinEnabled = Boolean(prefs.expWheelSpinEnabled);
                const activeSpinMode: WheelSpinModePref = prefs.expWheelSpinMode ?? 'outer_ccw_inner_cw';
                const activeSpinTrigger: WheelSpinTriggerPref = prefs.expWheelSpinTrigger ?? 'always';
                const activeSpinMeta =
                  WHEEL_SPIN_MODES.find((m) => m.id === activeSpinMode) ?? WHEEL_SPIN_MODES[1];

                const renderSpinGlyph = (modeId: WheelSpinModePref) => {
                  switch (modeId) {
                    case 'both_cw':
                      return (
                        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M18.5 17.5a8.5 8.5 0 1 1-6.5-14" />
                          <path d="M9.5 1.7L12 3.5L9.5 5.6" />
                          <path d="M15 14.8a4 4 0 1 1-3-6.8" strokeOpacity="0.7" />
                        </svg>
                      );
                    case 'both_ccw':
                      return (
                        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M5.5 17.5a8.5 8.5 0 1 0 6.5-14" />
                          <path d="M14.5 1.7L12 3.5L14.5 5.6" />
                          <path d="M9 14.8a4 4 0 1 0 3-6.8" strokeOpacity="0.7" />
                        </svg>
                      );
                    case 'outer_cw_inner_ccw':
                      return (
                        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M5 9a8 8 0 0 1 14 0" />
                          <path d="M18 6l1 3-3 .5" />
                          <path d="M8 15a5 5 0 0 0 8 0" strokeOpacity="0.75" />
                          <path d="M15 17.5l1-2.5-2.5-.5" strokeOpacity="0.75" />
                        </svg>
                      );
                    case 'outer_fixed_inner_cw':
                      return (
                        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <rect x="3.5" y="3.5" width="17" height="17" rx="5" strokeOpacity="0.42" />
                          <path d="M15.2 14.8a4.2 4.2 0 1 1-1.7-6.4" />
                          <path d="M13.5 6.4L15.4 8.4L12.9 9.6" />
                        </svg>
                      );
                    case 'outer_fixed_inner_ccw':
                      return (
                        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <rect x="3.5" y="3.5" width="17" height="17" rx="5" strokeOpacity="0.42" />
                          <path d="M8.8 14.8a4.2 4.2 0 1 0 1.7-6.4" />
                          <path d="M10.5 6.4L8.6 8.4L11.1 9.6" />
                        </svg>
                      );
                    case 'pendulum_gyro':
                      return (
                        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M5 17a9 9 0 0 1 14 0" />
                          <path d="M5 17l.5-3M19 17l-.5-3" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      );
                    case 'turbo_counter':
                      return (
                        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="12" cy="12" r="8.5" strokeDasharray="5 3.5" />
                          <path d="M12 7v10M7 12h10" />
                          <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
                        </svg>
                      );
                    case 'outer_ccw_inner_cw':
                    default:
                      return (
                        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M19 9a8 8 0 0 0-14 0" />
                          <path d="M6 6l-1 3 3 .5" />
                          <path d="M16 15a5 5 0 0 1-8 0" strokeOpacity="0.75" />
                          <path d="M9 17.5l-1-2.5 2.5-.5" strokeOpacity="0.75" />
                        </svg>
                      );
                  }
                };

                return (
                  <div className="divide-y divide-[var(--line)]/55 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={spinEnabled}
                      data-active={spinEnabled ? 'true' : 'false'}
                      onClick={() => {
                        const nextOn = !spinEnabled;
                        onChangePrefs((p) => ({
                          ...p,
                          expWheelSpinEnabled: nextOn,
                        }));
                        if (nextOn) setExpSpinDetailsOpen(true);
                      }}
                      className="morph-setting-row flex min-h-[60px] w-full items-center justify-between gap-3 px-3.5 py-3 text-left"
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-2.5">
                        <span
                          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                            spinEnabled
                              ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                              : 'bg-[var(--surface)] text-[var(--muted)]'
                          }`}
                        >
                          <RotateCw className="h-3.5 w-3.5" />
                        </span>
                        <div className="min-w-0">
                          <p className="break-normal text-xs font-bold leading-snug text-[var(--ink)]">
                            {lang === 'tr'
                              ? 'Çift Katmanlı Dönüş'
                              : 'Dual-Layer Spin'}
                          </p>
                          <p className="mt-0.5 text-[11px] leading-snug text-[var(--muted)]">
                            {lang === 'tr'
                              ? 'Seçili çarkın dış gövdesini ve iç simgesini ayrı yönlerde her zaman ya da sadece basılı tutunca döndürür.'
                              : 'Rotates the Wheel outer shell and inner icon independently, always or strictly while pressed.'}
                          </p>
                        </div>
                      </div>
                      <span className="morph-switch shrink-0" data-checked={spinEnabled ? 'true' : 'false'}>
                        <span className="morph-switch-thumb" />
                      </span>
                    </button>

                    {/* Collapsible Details Toggle Row */}
                    <button
                      type="button"
                      onClick={() => setExpSpinDetailsOpen((v) => !v)}
                      aria-expanded={expSpinDetailsOpen}
                      className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--surface)]/45"
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-[11px] font-bold text-[var(--ink)]">
                          {lang === 'tr' ? 'Dönüş Detayları' : 'Rotation Details'}
                        </span>
                        <span className="text-[10.5px] font-semibold leading-snug text-[var(--accent-text)]">
                          {lang === 'tr' ? activeSpinMeta.titleTr : activeSpinMeta.titleEn} ·{' '}
                          {activeSpinTrigger === 'press'
                            ? lang === 'tr'
                              ? 'Basınca'
                              : 'On Press'
                            : lang === 'tr'
                              ? 'Her Zaman'
                              : 'Always'}
                        </span>
                      </div>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-[var(--muted)] transition-transform duration-200 ${
                          expSpinDetailsOpen ? 'rotate-180 text-[var(--accent-text)]' : ''
                        }`}
                      />
                    </button>

                    {expSpinDetailsOpen && (
                      <div className="space-y-2.5 bg-[var(--paper)]/45 px-3.5 py-3">
                        {/* Always vs Press/Hover Trigger Segmented Track */}
                        <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--line)] bg-[var(--paper)]/75 p-1">
                          {(
                            [
                              {
                                id: 'always' as const,
                                labelTr: 'Her Zaman Dönsün',
                                labelEn: 'Always Spin',
                              },
                              {
                                id: 'press' as const,
                                labelTr: 'Üzerine Basınca',
                                labelEn: 'On Press',
                              },
                            ] as const
                          ).map((trig) => {
                            const active = activeSpinTrigger === trig.id;
                            return (
                              <button
                                key={trig.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() =>
                                  onChangePrefs((p) => ({
                                    ...p,
                                    expWheelSpinEnabled: true,
                                    expWheelSpinTrigger: trig.id,
                                  }))
                                }
                                className={`min-h-[42px] rounded-lg border px-2 text-[11px] font-bold transition-all ${
                                  active
                                    ? 'border-[var(--accent)]/60 bg-[var(--surface)] text-[var(--accent-text)] shadow-sm'
                                    : 'border-[var(--line)]/60 bg-[var(--surface)]/35 text-[var(--muted)] hover:border-[var(--accent)]/40 hover:text-[var(--ink)]'
                                }`}
                              >
                                {lang === 'tr' ? trig.labelTr : trig.labelEn}
                              </button>
                            );
                          })}
                        </div>

                        {/* 8 Dual-Layer Spin Choreographies */}
                        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                          {WHEEL_SPIN_MODES.map((modeItem) => {
                            const selected = activeSpinMode === modeItem.id;
                            return (
                              <button
                                key={modeItem.id}
                                type="button"
                                aria-pressed={selected && spinEnabled}
                                onClick={() =>
                                  onChangePrefs((p) => ({
                                    ...p,
                                    expWheelSpinEnabled: true,
                                    expWheelSpinMode: modeItem.id,
                                  }))
                                }
                                className={`flex min-h-[48px] items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-all active:scale-[0.98] ${
                                  selected && spinEnabled
                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] shadow-sm'
                                    : selected
                                      ? 'border-[var(--accent)]/45 bg-[var(--surface)]/75'
                                      : 'border-[var(--line)] bg-[var(--inset)] hover:border-[var(--accent)]/45'
                                }`}
                              >
                                <span
                                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                                    selected && spinEnabled
                                      ? 'bg-[var(--accent-btn-start,var(--accent))] text-[var(--accent-single-ink)]'
                                      : 'bg-[var(--surface)] text-[var(--accent-text)]'
                                  }`}
                                >
                                  {renderSpinGlyph(modeItem.id)}
                                </span>
                                <div className="min-w-0 flex-1">
                                  <p className="break-normal text-[10.5px] font-bold leading-tight text-[var(--ink)]">
                                    {lang === 'tr' ? modeItem.titleTr : modeItem.titleEn}
                                  </p>
                                  <p
                                    className={`mt-0.5 text-[10px] leading-tight ${
                                      selected && spinEnabled
                                        ? 'text-[var(--ink)]/80'
                                        : 'text-[var(--muted)]'
                                    }`}
                                  >
                                    {lang === 'tr' ? modeItem.descTr : modeItem.descEn}
                                  </p>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          </SettingsAccordionCard>

          {/* 4. VISUAL & TAB UI EXPERIMENTS */}
          {(() => {
            const uiExpItems = [
              {
                key: 'expDedicatedStorageTab' as const,
                Icon: HardDrive,
                titleTr: 'Depolama Yönetimi',
                titleEn: 'Storage Management',
                descTr:
                  'Ayarlar’da ayrı Depolama sekmesi açar; Kitaplık dosyalarını galeri, video, ses ve belge olarak yönetmeni sağlar.',
                descEn:
                  'Adds a dedicated Storage tab in Settings to inspect and clean gallery, video, audio, and document files separately.',
              },
              {
                key: 'expFolderLabels' as const,
                Icon: FolderOpen,
                titleTr: 'Klasör Etiketlerini Göster',
                titleEn: 'Show Folder Labels',
                descTr:
                  'Kitaplıktaki klasör çubuğunda yalnızca simge yerine simge + klasör adı gösterir.',
                descEn:
                  'Shows folder names next to folder icons in the Library folder bar instead of icon-only.',
              },
              {
                key: 'expTerminal' as const,
                Icon: Terminal,
                titleTr: 'Morph Terminali',
                titleEn: 'Morph Terminal',
                descTr:
                  'Üst çubuğa etkileşimli komut satırı (ve Ctrl+` kısayolu) ekler. Komutlarla uygulamayı doğrudan kontrol edebilirsin.',
                descEn:
                  'Adds an interactive command shell to the top bar (and Ctrl+` shortcut) to control tools, themes, and downloads via CLI.',
              },
              {
                key: 'expAmbientAurora' as const,
                Icon: Sparkles,
                titleTr: 'Ortam Işığı (Aurora)',
                titleEn: 'Ambient Aurora Glow',
                descTr:
                  'Arka planda seçili Morph temanın renkleriyle süzülen yumuşak ortam ışığı ekler.',
                descEn:
                  'Adds a gentle ambient glow in the background tinted to your active Morph theme.',
              },
              {
                key: 'expUiSounds' as const,
                Icon: Volume2,
                titleTr: 'Dokunma Sesleri',
                titleEn: 'Tactile Touch Sounds',
                descTr:
                  'Düğmelere, sekmelere ve anahtarlara dokunduğunda çevrimdışı ses verir. 6 farklı ses modeli seçebilirsin.',
                descEn:
                  'Synthesizes offline touch feedback sounds on taps and switches with 6 selectable sound models.',
              },
              {
                key: 'expVideoExtraTimecodes' as const,
                Icon: Activity,
                titleTr: 'Ek Zaman Kodları',
                titleEn: 'Extra Timecode Badges',
                descTr:
                  'Çarkın üst şeridi, deneysel alt çubuk ve deneysel araç penceresi başlığında anlık zaman kodu gösterir.',
                descEn:
                  'Shows extra timecodes in the wheel top badge, experimental bottom bar, and experimental tool launcher header.',
              },
              {
                key: 'expTouchTooltips' as const,
                Icon: Info,
                titleTr: 'Dokunmatik İpuçları',
                titleEn: 'Touch Editor Tooltips',
                descTr:
                  'Video Düzenleyici butonlarının açıklama baloncuklarını telefon ve dokunmatik ekranlarda da gösterir.',
                descEn:
                  'Shows floating tooltip bubbles on Video Editor buttons on touch screens in addition to desktop hover.',
              },
              {
                key: 'expSpinningGear' as const,
                Icon: RotateCw,
                titleTr: 'Dönen Ayarlar Dişlisi',
                titleEn: 'Spinning Settings Gear',
                descTr: 'Üst çubuktaki Ayarlar ikonunu sürekli döndürür.',
                descEn: 'Keeps the top-bar Settings gear continuously rotating.',
              },
              {
                key: 'expWheelCenterHoldCustomize' as const,
                Icon: SlidersHorizontal,
                titleTr: 'Basılı Tutarak Özelleştir',
                titleEn: '3s Hold to Customize',
                descTr:
                  'Özelleştir butonunu gizler; çarkın ortasına veya başlatıcıda m amblemine 3 saniye basılı tutarak özelleştirirsin.',
                descEn:
                  'Hides the Customize button; hold the center Morph hub for 3 seconds to customize.',
              },
              {
                key: 'expBottomNavSettings' as const,
                Icon: Settings,
                titleTr: 'Alt Çubukta Ayarlar',
                titleEn: 'Settings in Bottom Bar',
                descTr:
                  'Alt çubuğa Ayarlar sekmesini ekler; üstteki ayarlar simgesi yerine Bağlantı İndirici kısayolu yerleşir.',
                descEn:
                  'Adds Settings to the bottom bar and replaces the top gear with a quick Link Downloader shortcut.',
              },
              {
                key: 'expLegacySliders' as const,
                Icon: SlidersHorizontal,
                titleTr: 'Ek Kaydırıcılar',
                titleEn: 'Extra Range Sliders',
                descTr:
                  'Arayüz boyutu ve köşe stili seçeneklerinin üstünde ek kaydırma çubuklarını gösterir.',
                descEn:
                  'Restores duplicate range sliders above the segmented buttons for UI Scale and Corner Radius.',
              },
              {
                key: 'expSettingsSearch' as const,
                Icon: Search,
                defaultOn: true,
                titleTr: 'Ayarlarda Arama',
                titleEn: 'Search in Settings',
                descTr:
                  'Ayarlar üstünde arama kutusu gösterir; tüm sekmelerdeki ayarları isimle bulur.',
                descEn:
                  'Shows a search box at the top of Settings to find any control across all tabs.',
              },
              {
                key: 'expGlobalSearch' as const,
                Icon: Search,
                titleTr: 'Uygulama İçi Hızlı Arama',
                titleEn: 'Quick App Search',
                descTr:
                  'Üst çubuğa arama düğmesi ve Ctrl/Cmd+K kısayolu ekler; araçlar, kitaplık ve ayarlar içinde hızlı arama yapar (varsayılan kapalı).',
                descEn:
                  'Adds a header search button and Ctrl/Cmd+K overlay across tools, library, and settings (off by default).',
              },
              {
                key: 'expArmadilloReel' as const,
                Icon: Film,
                titleTr: 'Sinema Çarkı',
                titleEn: 'Cinema Wheel',
                descTr:
                  'Dikey mobil video düzenleyicide 3B katlanan sinema çarkı kullanır; varsayılan olarak kapalıdır ve sabit alt çubuk gösterilir.',
                descEn:
                  'Uses the 3D folding cinema reel in portrait video editor; off by default in favor of the flat bottom dock.',
              },
              {
                key: 'expArmadilloHideOnFullPreview' as const,
                Icon: EyeOff,
                defaultOn: true,
                titleTr: 'Tam Ekranda Çarkı Gizle',
                titleEn: 'Hide Wheel in Full View',
                descTr:
                  'Önizlemeyi en alta çekip tam görünüm açtığında köşedeki çark otomatik gizlenir.',
                descEn:
                  'Automatically hides the corner wheel when expanding preview all the way down.',
              },
              {
                key: 'expArmadilloHideOnPlay' as const,
                Icon: Eye,
                defaultOn: true,
                titleTr: 'Oynatırken Çarkı Gizle',
                titleEn: 'Hide Wheel on Play',
                descTr:
                  'Oynatma sırasında çark gizlenir, duraklattığında anında geri görünür.',
                descEn:
                  'Hides the corner wheel during playback and restores it on pause.',
              },
              {
                key: 'expVideoMobileGridInHeader' as const,
                Icon: Layers,
                defaultOn: true,
                titleTr: 'Izgara & Kıyaslama',
                titleEn: 'Grid & Compare',
                descTr:
                  'Mobil video düzenleyici üst çubuğunda kadraj ızgarası ve önce/sonra kısayollarını gösterir.',
                descEn:
                  'Shows 3×3 grid and split before/after shortcuts in the mobile video editor header.',
              },
              {
                key: 'expVideoMobileMuteInTransport' as const,
                Icon: Volume2,
                defaultOn: true,
                titleTr: 'Hızlı Sessize Al',
                titleEn: 'Quick Mute',
                descTr:
                  'Mobil oynatma çubuğunda kompakt tek dokunuş ana ses kapatma düğmesi gösterir.',
                descEn:
                  'Shows a compact Master Mute toggle directly in the mobile transport bar.',
              },
            ] as const;
            const activeUiCount = uiExpItems.filter((it) =>
              'defaultOn' in it && it.defaultOn ? prefs[it.key] !== false : Boolean(prefs[it.key])
            ).length;
            const activeSoundProfile: UiSoundProfilePref = prefs.expUiSoundProfile || 'mechanical';
            return (
              <SettingsAccordionCard
                settingId="experimental-ui"
                forceOpenSignal={accordionSignals['experimental-ui'] || 0}
                icon={<SlidersHorizontal className="h-4.5 w-4.5" />}
                title={lang === 'tr' ? 'Arayüz Deneyleri' : 'UI Experiments'}
                subtitle={
                  lang === 'tr'
                    ? 'Depolama yönetimi, aurora, sinema çarkı ve sesler'
                    : 'Storage management, aurora, cinema wheel & sounds'
                }
                badge={
                  activeUiCount > 0
                    ? `${activeUiCount} ${lang === 'tr' ? 'aktif' : 'on'}`
                    : lang === 'tr'
                      ? 'Tümü kapalı'
                      : 'All off'
                }
                defaultOpen={true}
              >
                <div className="divide-y divide-[var(--line)]/55 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
                  {uiExpItems.map((item) => {
                    const isDefaultOn = 'defaultOn' in item && item.defaultOn;
                    const checked = isDefaultOn ? prefs[item.key] !== false : Boolean(prefs[item.key]);
                    const ItemIcon = item.Icon;
                    return (
                      <div
                        key={item.key}
                        data-setting-id={
                          item.key === 'expFolderLabels' ? 'experimental-folder-labels' : undefined
                        }
                        className={
                          item.key === 'expFolderLabels' &&
                          highlightedSettingId === 'experimental-folder-labels'
                            ? 'morph-search-highlight'
                            : undefined
                        }
                      >
                        <button
                          type="button"
                          role="switch"
                          aria-checked={checked}
                          data-active={checked ? 'true' : 'false'}
                          onClick={() => {
                            const nextVal = !checked;
                            onChangePrefs((p) => ({
                              ...p,
                              [item.key]: nextVal,
                            }));
                            if (item.key === 'expUiSounds' && nextVal) {
                              previewUiTouchSound(activeSoundProfile);
                            }
                            if (item.key === 'expDedicatedStorageTab') {
                              onShowToast?.(
                                nextVal
                                  ? lang === 'tr'
                                    ? 'Depolama sekmesi Ayarlar çubuğuna eklendi.'
                                    : 'Storage tab added to Settings.'
                                  : lang === 'tr'
                                    ? 'Depolama sekmesi gizlendi.'
                                    : 'Storage tab hidden.'
                              );
                            }
                          }}
                          className="morph-setting-row flex min-h-[60px] w-full items-center justify-between gap-3 px-3.5 py-3 text-left"
                        >
                          <div className="flex min-w-0 flex-1 items-start gap-2.5">
                            <span
                              className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                                checked
                                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                  : 'bg-[var(--surface)] text-[var(--muted)]'
                              }`}
                            >
                              <ItemIcon className="h-3.5 w-3.5" />
                            </span>
                            <div className="min-w-0">
                              <p className="break-normal text-xs font-bold leading-snug text-[var(--ink)]">
                                {lang === 'tr' ? item.titleTr : item.titleEn}
                              </p>
                              <p className="mt-0.5 text-[11px] leading-snug text-[var(--muted)]">
                                {lang === 'tr' ? item.descTr : item.descEn}
                              </p>
                            </div>
                          </div>
                          <span className="morph-switch shrink-0" data-checked={checked ? 'true' : 'false'}>
                            <span className="morph-switch-thumb" />
                          </span>
                        </button>

                        {item.key === 'expUiSounds' && checked && (
                          <div className="border-t border-[var(--line)]/45 bg-[var(--paper)]/45 px-3.5 py-3">
                            <div className="mb-2 flex items-center justify-between gap-2">
                              <span className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--ink)]">
                                <Volume2 className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                                {lang === 'tr' ? 'Ses Modeli' : 'Sound Model'}
                              </span>
                              <span className="text-[10px] font-medium text-[var(--muted)]">
                                {lang === 'tr' ? 'Dokunarak dinle' : 'Tap to preview'}
                              </span>
                            </div>
                            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                              {UI_SOUND_PROFILES.map((model) => {
                                const isSel = activeSoundProfile === model.id;
                                return (
                                  <button
                                    key={model.id}
                                    type="button"
                                    data-sound-preview="true"
                                    aria-pressed={isSel}
                                    onClick={() => {
                                      onChangePrefs((p) => ({
                                        ...p,
                                        expUiSoundProfile: model.id,
                                      }));
                                      previewUiTouchSound(model.id);
                                    }}
                                    className={`flex min-h-[48px] flex-col items-start justify-center rounded-xl border px-2.5 py-1.5 text-left transition active:scale-[0.98] ${
                                      isSel
                                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)] shadow-sm'
                                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--ink)] hover:border-[var(--accent)]/40'
                                    }`}
                                  >
                                    <span className="break-normal text-[11px] font-bold leading-tight">
                                      {lang === 'tr' ? model.labelTr : model.labelEn}
                                    </span>
                                    <span
                                      className={`mt-0.5 text-[10px] leading-tight ${
                                        isSel ? 'text-[var(--ink)]/75' : 'text-[var(--muted)]'
                                      }`}
                                    >
                                      {lang === 'tr' ? model.tagTr : model.tagEn}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Tab Bar Expanding Transition Design Picker + Live Interactive Preview */}
                {(() => {
                  const activeTabTr: ExpTabTransitionPref = prefs.expTabTransition ?? 'instant';
                  const activeTabTrMeta =
                    EXP_TAB_TRANSITIONS.find((it) => it.id === activeTabTr) ?? EXP_TAB_TRANSITIONS[0];
                  const previewOrder = ['appearance', 'studio', 'downloads', 'system'] as const;
                  return (
                    <div className="mt-3 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--ink)]">
                          <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
                          {lang === 'tr' ? 'Sekme Geçiş Tasarımı' : 'Tab Transition Design'}
                        </span>
                        <span className="text-[11px] font-semibold text-[var(--accent-text)]">
                          {lang === 'tr' ? activeTabTrMeta.labelTr : activeTabTrMeta.labelEn}
                        </span>
                      </div>
                      <p className="mb-2.5 text-[10.5px] leading-snug text-[var(--muted)]">
                        {lang === 'tr'
                          ? 'Ayarlar, Kitaplık ve panel sekme çubuklarındaki genişleme animasyonunu seç.'
                          : 'Choose the expanding animation for Settings, Library, and panel tab bars.'}
                      </p>
                      <div className="mb-2.5 rounded-xl border border-[var(--line)]/70 bg-[var(--paper)]/55 p-2">
                        <MorphTabBar<'appearance' | 'studio' | 'downloads' | 'system'>
                          expandAllOnWide={false}
                          ariaLabel={lang === 'tr' ? 'Sekme geçiş önizlemesi' : 'Tab transition preview'}
                          transitionMode={activeTabTr}
                          activeId={expTabPreviewId}
                          onChange={setExpTabPreviewId}
                          items={[
                            {id: 'appearance', label: lang === 'tr' ? 'Görünüm' : 'Look', Icon: Palette},
                            {id: 'studio', label: lang === 'tr' ? 'Stüdyo' : 'Studio', Icon: Sparkles},
                            {id: 'downloads', label: lang === 'tr' ? 'İndirme' : 'Downloads', Icon: Download},
                            {id: 'system', label: lang === 'tr' ? 'Sistem' : 'System', Icon: Smartphone},
                          ]}
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                        {EXP_TAB_TRANSITIONS.map((trOpt) => {
                          const isSel = activeTabTr === trOpt.id;
                          return (
                            <button
                              key={trOpt.id}
                              type="button"
                              aria-pressed={isSel}
                              onClick={() => {
                                onChangePrefs((p) => ({
                                  ...p,
                                  expTabTransition: trOpt.id,
                                }));
                                const idx = previewOrder.indexOf(expTabPreviewId);
                                setExpTabPreviewId(previewOrder[(idx + 1) % previewOrder.length]);
                              }}
                              className={`flex min-h-[48px] flex-col items-start justify-center rounded-xl border px-2.5 py-1.5 text-left transition active:scale-[0.98] ${
                                isSel
                                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)] shadow-sm'
                                  : 'border-[var(--line)] bg-[var(--surface)]/65 text-[var(--ink)] hover:border-[var(--accent)]/40'
                              }`}
                            >
                              <span className="break-normal text-[11px] font-bold leading-tight">
                                {lang === 'tr' ? trOpt.labelTr : trOpt.labelEn}
                              </span>
                              <span
                                className={`mt-0.5 text-[10px] leading-tight ${
                                  isSel ? 'text-[var(--ink)]/75' : 'text-[var(--muted)]'
                                }`}
                              >
                                {lang === 'tr' ? trOpt.tagTr : trOpt.tagEn}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </SettingsAccordionCard>
            );
          })()}

          {/* Experimental Link Downloader Controls — Orderly, Icon-First & Logically Grouped */}
          {(() => {
            const basePro = Boolean(prefs.expProDownloader);
            const modQueue = prefs.expDlShowQueueTab ?? basePro;
            const modSniffer = prefs.expDlShowSnifferTab ?? basePro;
            const modHandoff = prefs.expDlShowStudioHandoff ?? basePro;
            const modEngineBar = prefs.expDlShowEngineBar ?? basePro;
            const modSpeedFolder = prefs.expDlShowSpeedAndFolder ?? basePro;
            const modTrim = prefs.expDlShowTrimTool ?? basePro;
            const modSponsorBlock = prefs.expDlShowSponsorBlock ?? basePro;
            const modSubCookie = prefs.expDlShowSubtitlesAndCookie ?? basePro;

            const isLitePreset =
              !modQueue &&
              !modSniffer &&
              !modHandoff &&
              !modEngineBar &&
              !modSpeedFolder &&
              !modTrim &&
              !modSponsorBlock &&
              !modSubCookie;
            const isHunterPreset =
              !modQueue &&
              modSniffer &&
              !modHandoff &&
              modEngineBar &&
              modSpeedFolder &&
              !modTrim &&
              !modSponsorBlock &&
              !modSubCookie;
            const isFullProPreset =
              modQueue &&
              modSniffer &&
              modHandoff &&
              modEngineBar &&
              modSpeedFolder &&
              modTrim &&
              modSponsorBlock &&
              modSubCookie;

            const totalUiModules = [
              modQueue,
              modSniffer,
              modHandoff,
              modEngineBar,
              modSpeedFolder,
              modTrim,
              modSponsorBlock,
              modSubCookie,
            ].filter(Boolean).length;

            const allUiModules = [
              {
                key: 'expDlShowSnifferTab' as const,
                Icon: Radar,
                checked: modSniffer,
                labelTr: 'Akış Avcısı',
                labelEn: 'Sniffer',
              },
              {
                key: 'expDlShowQueueTab' as const,
                Icon: Layers,
                checked: modQueue,
                labelTr: 'Kuyruk',
                labelEn: 'Queue',
              },
              {
                key: 'expDlShowEngineBar' as const,
                Icon: Cpu,
                checked: modEngineBar,
                labelTr: 'Motor Seç',
                labelEn: 'Engines',
              },
              {
                key: 'expDlShowSpeedAndFolder' as const,
                Icon: Zap,
                checked: modSpeedFolder,
                labelTr: 'Hız & Klasör',
                labelEn: 'Speed/Folder',
              },
              {
                key: 'expDlShowStudioHandoff' as const,
                Icon: Wand2,
                checked: modHandoff,
                labelTr: 'Stüdyo Geçiş',
                labelEn: 'Studio Send',
              },
              {
                key: 'expDlShowTrimTool' as const,
                Icon: Film,
                checked: modTrim,
                labelTr: 'Kesit Seç',
                labelEn: 'Trim',
              },
              {
                key: 'expDlShowSponsorBlock' as const,
                Icon: ShieldCheck,
                checked: modSponsorBlock,
                labelTr: 'Sponsor Atla',
                labelEn: 'SponsorBlock',
              },
              {
                key: 'expDlShowSubtitlesAndCookie' as const,
                Icon: FileText,
                checked: modSubCookie,
                labelTr: 'Altyazı/Çerez',
                labelEn: 'Sub/Cookie',
              },
            ] as const;

            const headerBarItems = [
              {
                key: 'expDlShowSupportedIcons' as const,
                Icon: MonitorSmartphone,
                checked: prefs.expDlShowSupportedIcons !== false,
                labelTr: 'Platform İkonları',
                labelEn: 'Platform Icons',
              },
              {
                key: 'expDlShowHistoryBtn' as const,
                Icon: Archive,
                checked: prefs.expDlShowHistoryBtn !== false,
                labelTr: 'Geçmiş Butonu',
                labelEn: 'History Button',
              },
            ] as const;

            const snifferCoreSwitches = [
              {
                key: 'expSnifferHlsMux' as const,
                Icon: Film,
                titleTr: 'HLS (.m3u8) → Tek MP4',
                titleEn: 'HLS (.m3u8) → Single MP4',
                descTr: 'Parçaları tek MP4 yap',
                descEn: 'Mux segments into MP4',
              },
              {
                key: 'expSnifferNativeFetch' as const,
                Icon: Smartphone,
                titleTr: 'Android Yerel Tarama',
                titleEn: 'Native Android Fetch',
                descTr: 'CORS olmadan doğrudan çek',
                descEn: 'Bypass CORS inside APK',
              },
              {
                key: 'expSnifferIframeFollow' as const,
                Icon: Layers,
                titleTr: 'Otomatik <iframe> Takibi',
                titleEn: 'Auto <iframe> Follow',
                descTr: 'Gömülü oynatıcıları tara',
                descEn: 'Scan embedded player frames',
              },
              {
                key: 'expSnifferCustomHeaders' as const,
                Icon: SlidersHorizontal,
                titleTr: 'Özel Referer & UA',
                titleEn: 'Custom Referer & UA',
                descTr: '403 engeline uyumlu başlık',
                descEn: 'Send matched request headers',
              },
              {
                key: 'expSnifferSizeProbe' as const,
                Icon: Activity,
                titleTr: 'Boyut & Kalite Ölçer',
                titleEn: 'Size & Quality Probe',
                descTr: 'Boyut, süre ve çözünürlük',
                descEn: 'Read size, duration & quality',
              },
            ] as const;

            const snifferBrowserSwitches = [
              {
                key: 'expSnifferKeepResults' as const,
                Icon: Archive,
                titleTr: 'Yakalanan Akışları Koru',
                titleEn: 'Keep Captured Streams',
                descTr: 'Geri dönünce listeyi tut',
                descEn: 'Keep list across screens',
              },
            ] as const;

            const accelConnections =
              prefs.proDlRangeAccel === false ? 0 : prefs.proDlRangeConnections ?? 4;
            const currentEngine: DownloadEngineId = prefs.downloadEngine ?? 'builtin';
            const currentSubs: 'off' | 'tr' | 'en' | 'auto' = prefs.proDlDefaultSubtitles ?? 'off';

            const branches = [
              {
                id: 'layout' as const,
                Icon: PanelBottom,
                labelTr: 'Görünüm',
                labelEn: 'Layout',
              },
              {
                id: 'engine' as const,
                Icon: Cpu,
                labelTr: 'Motor',
                labelEn: 'Engine',
              },
              {
                id: 'sniffer' as const,
                Icon: Radar,
                labelTr: 'Avcı',
                labelEn: 'Sniffer',
              },
              {
                id: 'tools' as const,
                Icon: Wrench,
                labelTr: 'Araçlar',
                labelEn: 'Tools',
              },
            ] as const;

            return (
              <SettingsAccordionCard
                settingId="experimental-downloader"
                forceOpenSignal={accordionSignals['experimental-downloader'] || 0}
                icon={<Download className="h-4.5 w-4.5" />}
                title={lang === 'tr' ? 'Bağlantı İndirici' : 'Link Downloader'}
                subtitle={
                  lang === 'tr'
                    ? 'Görünüm, motor, avcı ve araçlar'
                    : 'Layout, engine, sniffer & tools'
                }
                badge={`${totalUiModules}/8 ${lang === 'tr' ? 'modül' : 'modules'}`}
                defaultOpen={true}
              >
                <div className="space-y-3">
                  {/* 1. Quick Preset Bar — Compact Icon-First 3-Way Segmented Strip */}
                  <div className="grid grid-cols-3 gap-1 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-1">
                    {(
                      [
                        {
                          id: 'lite',
                          active: isLitePreset,
                          Icon: X,
                          labelTr: 'Temel',
                          labelEn: 'Basic',
                          apply: () =>
                            onChangePrefs((p) => ({
                              ...p,
                              expProDownloader: false,
                              expDlShowQueueTab: false,
                              expDlShowSnifferTab: false,
                              expDlShowStudioHandoff: false,
                              expDlShowEngineBar: false,
                              expDlShowSpeedAndFolder: false,
                              expDlShowTrimTool: false,
                              expDlShowSponsorBlock: false,
                              expDlShowSubtitlesAndCookie: false,
                            })),
                        },
                        {
                          id: 'hunter',
                          active: isHunterPreset,
                          Icon: Radar,
                          labelTr: 'Avcı',
                          labelEn: 'Hunter',
                          apply: () =>
                            onChangePrefs((p) => ({
                              ...p,
                              expProDownloader: false,
                              expDlShowQueueTab: false,
                              expDlShowSnifferTab: true,
                              expDlShowStudioHandoff: false,
                              expDlShowEngineBar: true,
                              expDlShowSpeedAndFolder: true,
                              expDlShowTrimTool: false,
                              expDlShowSponsorBlock: false,
                              expDlShowSubtitlesAndCookie: false,
                            })),
                        },
                        {
                          id: 'pro',
                          active: isFullProPreset,
                          Icon: Sparkles,
                          labelTr: 'Tümü',
                          labelEn: 'All',
                          apply: () =>
                            onChangePrefs((p) => ({
                              ...p,
                              expProDownloader: true,
                              expDlShowQueueTab: true,
                              expDlShowSnifferTab: true,
                              expDlShowStudioHandoff: true,
                              expDlShowEngineBar: true,
                              expDlShowSpeedAndFolder: true,
                              expDlShowTrimTool: true,
                              expDlShowSponsorBlock: true,
                              expDlShowSubtitlesAndCookie: true,
                            })),
                        },
                      ] as const
                    ).map((preset) => {
                      const PIcon = preset.Icon;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          aria-pressed={preset.active}
                          onClick={preset.apply}
                          className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-bold transition-all active:scale-[0.98] ${
                            preset.active
                              ? 'border-[var(--accent)]/65 bg-[var(--surface)] text-[var(--accent-text)] shadow-sm'
                              : 'border-[var(--line)]/60 bg-[var(--surface)]/35 text-[var(--muted)] hover:border-[var(--accent)]/40 hover:text-[var(--ink)]'
                          }`}
                        >
                          <PIcon className="h-3.5 w-3.5 shrink-0" />
                          <span className="whitespace-nowrap break-normal">
                            {lang === 'tr' ? preset.labelTr : preset.labelEn}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* 2. Expanding Solid-Accent Section Switcher — matches Settings & Library */}
                  <MorphTabBar<'layout' | 'engine' | 'sniffer' | 'tools'>
                    ariaLabel={lang === 'tr' ? 'İndirici bölümleri' : 'Downloader sections'}
                    activeId={expDlBranch}
                    onChange={setExpDlBranch}
                    expandAllOnWide={false}
                    transitionMode={prefs.expTabTransition ?? 'instant'}
                    items={branches.map((br) => ({
                      id: br.id,
                      label: lang === 'tr' ? br.labelTr : br.labelEn,
                      Icon: br.Icon,
                    }))}
                  />

                  {/* SECTION 1: GÖRÜNÜM & MODÜLLER (8-Module Icon Grid) */}
                  {expDlBranch === 'layout' && (
                    <div className="space-y-3">
                      {/* 8-Tile Icon-First Modules Grid */}
                      <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
                        <div className="mb-2.5 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <Layers className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                            <span className="text-[11px] font-bold text-[var(--ink)]">
                              {lang === 'tr' ? 'Arayüz Modülleri' : 'Interface Modules'}
                            </span>
                            <span className="font-mono-num text-[10.5px] font-bold text-[var(--accent-text)]">
                              ({totalUiModules}/8)
                            </span>
                          </div>
                          {(() => {
                            const allUiOn = totalUiModules === 8;
                            const toggleLabel = allUiOn
                              ? lang === 'tr'
                                ? 'Tümünü Kapat'
                                : 'Deselect All'
                              : lang === 'tr'
                                ? 'Tümünü Seç'
                                : 'Select All';
                            return (
                              <button
                                type="button"
                                role="switch"
                                aria-checked={allUiOn}
                                aria-label={toggleLabel}
                                title={toggleLabel}
                                onClick={() => {
                                  const nextAll = !allUiOn;
                                  onChangePrefs((p) => ({
                                    ...p,
                                    expProDownloader: nextAll,
                                    expDlShowQueueTab: nextAll,
                                    expDlShowSnifferTab: nextAll,
                                    expDlShowStudioHandoff: nextAll,
                                    expDlShowEngineBar: nextAll,
                                    expDlShowSpeedAndFolder: nextAll,
                                    expDlShowTrimTool: nextAll,
                                    expDlShowSponsorBlock: nextAll,
                                    expDlShowSubtitlesAndCookie: nextAll,
                                  }));
                                }}
                                className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-all active:scale-95 ${
                                  allUiOn
                                    ? 'border-[var(--accent)]/55 bg-[var(--accent)]/15 text-[var(--accent-text)]'
                                    : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--ink)]'
                                }`}
                              >
                                <ListChecks className="h-4 w-4" />
                              </button>
                            );
                          })()}
                        </div>

                        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                          {allUiModules.map((mod) => {
                            const ModIcon = mod.Icon;
                            return (
                              <button
                                key={mod.key}
                                type="button"
                                role="switch"
                                aria-checked={mod.checked}
                                onClick={() =>
                                  onChangePrefs((p) => ({
                                    ...p,
                                    [mod.key]: !mod.checked,
                                  }))
                                }
                                className={`flex min-h-[48px] items-center gap-2 rounded-xl border px-2 py-2 text-left transition-all active:scale-[0.97] ${
                                  mod.checked
                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)] shadow-sm'
                                    : 'border-[var(--line)]/70 bg-[var(--paper)]/45 text-[var(--muted)] hover:border-[var(--accent)]/35 hover:text-[var(--ink)]'
                                }`}
                              >
                                <span
                                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                                    mod.checked
                                      ? 'bg-[var(--accent-btn-start,var(--accent))] text-[var(--accent-single-ink)]'
                                      : 'bg-[var(--surface)] text-[var(--muted)]'
                                  }`}
                                >
                                  <ModIcon className="h-3.5 w-3.5" />
                                </span>
                                <span className="min-w-0 flex-1 break-normal text-[11px] font-bold leading-tight">
                                  {lang === 'tr' ? mod.labelTr : mod.labelEn}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Header & Address Bar Shortcut Icons */}
                      <div className="divide-y divide-[var(--line)]/55 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
                        {headerBarItems.map((cb) => {
                          const DisplayIcon = cb.Icon;
                          return (
                            <button
                              key={cb.key}
                              type="button"
                              role="switch"
                              aria-checked={cb.checked}
                              data-active={cb.checked ? 'true' : 'false'}
                              onClick={() =>
                                onChangePrefs((p) => ({
                                  ...p,
                                  [cb.key]: !cb.checked,
                                }))
                              }
                              className="morph-setting-row flex min-h-[52px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left"
                            >
                              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                <span
                                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors ${
                                    cb.checked
                                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                      : 'bg-[var(--surface)] text-[var(--muted)]'
                                  }`}
                                >
                                  <DisplayIcon className="h-4 w-4" />
                                </span>
                                <span className="break-normal text-xs font-bold leading-snug text-[var(--ink)]">
                                  {lang === 'tr' ? cb.labelTr : cb.labelEn}
                                </span>
                              </div>
                              <span
                                className="morph-switch shrink-0"
                                data-checked={cb.checked ? 'true' : 'false'}
                              >
                                <span className="morph-switch-thumb" />
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* SECTION 2: MOTOR, HIZ & ÇÖZÜCÜLER */}
                  {expDlBranch === 'engine' && (
                    <div className="space-y-3">
                      {/* Default Engine — Icon-First 4-Way Segmented Strip */}
                      <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--ink)]">
                            <Cpu className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                            {lang === 'tr' ? 'Varsayılan Motor' : 'Default Engine'}
                          </span>
                          <span className="text-[10.5px] font-bold text-[var(--accent-text)]">
                            {currentEngine === 'builtin'
                              ? 'Morph'
                              : currentEngine === 'newpipe'
                                ? 'NewPipe'
                                : currentEngine === 'ytdlp_native'
                                  ? 'yt-dlp'
                                  : 'Cobalt'}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--line)] bg-[var(--paper)]/75 p-1 sm:grid-cols-4">
                          {(
                            [
                              {id: 'builtin' as const, Icon: Download, label: 'Morph'},
                              {id: 'newpipe' as const, Icon: Play, label: 'NewPipe'},
                              {id: 'ytdlp_native' as const, Icon: Terminal, label: 'yt-dlp'},
                              {id: 'cobalt' as const, Icon: Cloud, label: 'Cobalt'},
                            ] as const
                          ).map((eng) => {
                            const active = currentEngine === eng.id;
                            const EngIcon = eng.Icon;
                            return (
                              <button
                                key={eng.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() =>
                                  onChangePrefs((p) => ({
                                    ...p,
                                    downloadEngine: eng.id,
                                  }))
                                }
                                className={`flex min-h-[46px] min-w-0 flex-col items-center justify-center gap-1 rounded-lg border px-1.5 py-1.5 text-[10.5px] font-bold transition-all active:scale-[0.97] ${
                                  active
                                    ? 'border-[var(--accent)]/60 bg-[var(--surface)] text-[var(--accent-text)] shadow-sm'
                                    : 'border-[var(--line)]/60 bg-[var(--surface)]/35 text-[var(--muted)] hover:border-[var(--accent)]/40 hover:text-[var(--ink)]'
                                }`}
                              >
                                <EngIcon className="h-3.5 w-3.5 shrink-0" />
                                <span className="whitespace-nowrap">{eng.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Parallel Range Accelerator */}
                      <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--ink)]">
                            <Zap className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                            {lang === 'tr' ? 'Paralel Parça Hızı' : 'Parallel Speed'}
                          </span>
                          <span className="font-mono-num text-[10.5px] font-bold text-[var(--accent-text)]">
                            {accelConnections === 0
                              ? lang === 'tr'
                                ? 'Kapalı'
                                : 'Off'
                              : `${accelConnections}×`}
                          </span>
                        </div>
                        <div className="grid grid-cols-5 gap-1 rounded-xl border border-[var(--line)] bg-[var(--paper)]/75 p-1">
                          {([0, 2, 4, 6, 8] as const).map((level) => {
                            const active = accelConnections === level;
                            return (
                              <button
                                key={level}
                                type="button"
                                aria-pressed={active}
                                onClick={() =>
                                  onChangePrefs((p) =>
                                    level === 0
                                      ? {...p, proDlRangeAccel: false}
                                      : {
                                          ...p,
                                          proDlRangeAccel: true,
                                          proDlRangeConnections: level,
                                          concurrentFragments: level,
                                        }
                                  )
                                }
                                className={`flex min-h-[42px] min-w-0 items-center justify-center rounded-lg border px-1 font-mono-num text-[11px] font-bold whitespace-nowrap transition-all active:scale-[0.97] ${
                                  active
                                    ? 'border-[var(--accent)]/60 bg-[var(--surface)] text-[var(--accent-text)] shadow-sm'
                                    : 'border-[var(--line)]/60 bg-[var(--surface)]/35 text-[var(--muted)] hover:border-[var(--accent)]/40 hover:text-[var(--ink)]'
                                }`}
                              >
                                {level === 0 ? (lang === 'tr' ? 'Yok' : 'Off') : `${level}×`}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Cloud & Debrid Resolvers Card */}
                      {(() => {
                        const extraCloudOn = prefs.expDlExtraCloudResolvers !== false;
                        const debridBridgeOn = Boolean(prefs.expDlDebridBridge);
                        const activeDebridProvider: DebridProviderId =
                          prefs.proDlDebridProvider === 'alldebrid' ? 'alldebrid' : 'realdebrid';
                        const debridKey = prefs.proDlDebridApiKey || '';

                        return (
                          <div
                            data-setting-id="experimental-debrid"
                            className={`overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)] ${
                              highlightedSettingId === 'experimental-debrid'
                                ? 'morph-search-highlight'
                                : ''
                            }`}
                          >
                            <div className="divide-y divide-[var(--line)]/55">
                              <button
                                type="button"
                                role="switch"
                                aria-checked={extraCloudOn}
                                data-active={extraCloudOn ? 'true' : 'false'}
                                onClick={() =>
                                  onChangePrefs((p) => ({
                                    ...p,
                                    expDlExtraCloudResolvers: !extraCloudOn,
                                  }))
                                }
                                className="morph-setting-row flex min-h-[54px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left"
                              >
                                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                  <span
                                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors ${
                                      extraCloudOn
                                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                        : 'bg-[var(--surface)] text-[var(--muted)]'
                                    }`}
                                  >
                                    <Cloud className="h-4 w-4" />
                                  </span>
                                  <div className="min-w-0">
                                    <p className="break-normal text-xs font-bold leading-snug text-[var(--ink)]">
                                      {lang === 'tr' ? 'Ek Bulut Çözücüler' : 'Cloud Resolvers'}
                                    </p>
                                    <p className="mt-0.5 break-normal text-[10.5px] leading-snug text-[var(--muted)]">
                                      Drive, Dropbox, 1fichier, Qiwi
                                    </p>
                                  </div>
                                </div>
                                <span
                                  className="morph-switch shrink-0"
                                  data-checked={extraCloudOn ? 'true' : 'false'}
                                >
                                  <span className="morph-switch-thumb" />
                                </span>
                              </button>

                              <button
                                type="button"
                                role="switch"
                                aria-checked={debridBridgeOn}
                                data-active={debridBridgeOn ? 'true' : 'false'}
                                onClick={() => {
                                  const nextOn = !debridBridgeOn;
                                  setDebridCheckResult(null);
                                  onChangePrefs((p) => ({
                                    ...p,
                                    expDlDebridBridge: nextOn,
                                    proDlDebridProvider:
                                      nextOn &&
                                      (!p.proDlDebridProvider || p.proDlDebridProvider === 'none')
                                        ? 'realdebrid'
                                        : p.proDlDebridProvider,
                                  }));
                                }}
                                className="morph-setting-row flex min-h-[54px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left"
                              >
                                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                  <span
                                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors ${
                                      debridBridgeOn
                                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                        : 'bg-[var(--surface)] text-[var(--muted)]'
                                    }`}
                                  >
                                    <KeyRound className="h-4 w-4" />
                                  </span>
                                  <div className="min-w-0">
                                    <p className="break-normal text-xs font-bold leading-snug text-[var(--ink)]">
                                      {lang === 'tr' ? 'Debrid API Köprüsü' : 'Debrid API Bridge'}
                                    </p>
                                    <p className="mt-0.5 break-normal text-[10.5px] leading-snug text-[var(--muted)]">
                                      Real-Debrid / AllDebrid
                                    </p>
                                  </div>
                                </div>
                                <span
                                  className="morph-switch shrink-0"
                                  data-checked={debridBridgeOn ? 'true' : 'false'}
                                >
                                  <span className="morph-switch-thumb" />
                                </span>
                              </button>
                            </div>

                            {debridBridgeOn && (
                              <div className="space-y-2.5 border-t border-[var(--line)]/65 bg-[var(--surface)]/45 p-3.5">
                                <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--paper)]/75 p-1">
                                  {(
                                    [
                                      {id: 'realdebrid' as const, label: 'Real-Debrid'},
                                      {id: 'alldebrid' as const, label: 'AllDebrid'},
                                    ] as const
                                  ).map((prov) => {
                                    const active = activeDebridProvider === prov.id;
                                    return (
                                      <button
                                        key={prov.id}
                                        type="button"
                                        aria-pressed={active}
                                        onClick={() => {
                                          setDebridCheckResult(null);
                                          onChangePrefs((p) => ({
                                            ...p,
                                            proDlDebridProvider: prov.id,
                                          }));
                                        }}
                                        className={`flex min-h-[42px] items-center justify-center rounded-lg border px-2 text-[11.5px] font-bold transition-all active:scale-[0.98] ${
                                          active
                                            ? 'border-[var(--accent)]/60 bg-[var(--surface)] text-[var(--accent-text)] shadow-sm'
                                            : 'border-[var(--line)]/60 bg-[var(--surface)]/35 text-[var(--muted)] hover:border-[var(--accent)]/40 hover:text-[var(--ink)]'
                                        }`}
                                      >
                                        {prov.label}
                                      </button>
                                    );
                                  })}
                                </div>

                                <input
                                  type="password"
                                  autoComplete="off"
                                  spellCheck={false}
                                  value={debridKey}
                                  onChange={(e) => {
                                    const nextVal = e.target.value;
                                    setDebridCheckResult(null);
                                    onChangePrefs((p) => ({
                                      ...p,
                                      proDlDebridProvider: activeDebridProvider,
                                      proDlDebridApiKey: nextVal,
                                    }));
                                  }}
                                  placeholder={
                                    activeDebridProvider === 'realdebrid'
                                      ? lang === 'tr'
                                        ? 'Real-Debrid API anahtarı'
                                        : 'Real-Debrid API token'
                                      : lang === 'tr'
                                        ? 'AllDebrid API anahtarı'
                                        : 'AllDebrid API key'
                                  }
                                  className="min-h-[42px] w-full rounded-xl border border-[var(--line)] bg-[var(--paper)] px-3 py-2 font-mono text-xs text-[var(--ink)] placeholder:font-sans placeholder:text-[var(--muted)]/70 focus:border-[var(--accent)] focus:outline-none"
                                />

                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={debridChecking || !debridKey.trim()}
                                    onClick={async () => {
                                      setDebridChecking(true);
                                      setDebridCheckResult(null);
                                      try {
                                        const res = await testDebridConnection(
                                          activeDebridProvider,
                                          debridKey
                                        );
                                        setDebridCheckResult(res);
                                      } finally {
                                        setDebridChecking(false);
                                      }
                                    }}
                                    className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-2 text-[11.5px] font-bold text-[var(--ink)] transition-all active:scale-[0.98] disabled:opacity-50"
                                  >
                                    {debridChecking ? (
                                      <RefreshCw className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
                                    ) : (
                                      <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent)]" />
                                    )}
                                    <span>
                                      {debridChecking
                                        ? lang === 'tr'
                                          ? 'Doğrulanıyor…'
                                          : 'Verifying…'
                                        : lang === 'tr'
                                          ? 'Doğrula'
                                          : 'Verify'}
                                    </span>
                                  </button>

                                  {debridKey.trim().length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setDebridCheckResult(null);
                                        onChangePrefs((p) => ({
                                          ...p,
                                          proDlDebridApiKey: '',
                                        }));
                                      }}
                                      aria-label={lang === 'tr' ? 'Temizle' : 'Clear'}
                                      className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--paper)] text-[var(--muted)] hover:border-rose-400/50 hover:text-rose-400"
                                    >
                                      <X className="h-4 w-4" />
                                    </button>
                                  )}
                                </div>

                                {debridCheckResult && (
                                  <div
                                    className={`rounded-xl border px-3 py-2 text-[11px] leading-snug ${
                                      debridCheckResult.ok
                                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                        : 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                                    }`}
                                  >
                                    {debridCheckResult.ok
                                      ? `${debridCheckResult.username || 'OK'} · ${
                                          debridCheckResult.isPremium
                                            ? 'Premium'
                                            : lang === 'tr'
                                              ? 'Ücretsiz'
                                              : 'Free'
                                        }${debridCheckResult.expiresAt ? ` (${debridCheckResult.expiresAt})` : ''}`
                                      : debridCheckResult.error ||
                                        (lang === 'tr' ? 'Doğrulama başarısız.' : 'Verification failed.')}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* SECTION 3: AKIŞ AVCISI & CANLI TARAYICI */}
                  {expDlBranch === 'sniffer' && (
                    <div className="space-y-3">
                      <div className="divide-y divide-[var(--line)]/55 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
                        {snifferCoreSwitches.map((item) => {
                          const checked = Boolean(prefs[item.key]);
                          const SniffIcon = item.Icon;
                          return (
                            <button
                              key={item.key}
                              type="button"
                              role="switch"
                              aria-checked={checked}
                              data-active={checked ? 'true' : 'false'}
                              onClick={() =>
                                onChangePrefs((p) => ({
                                  ...p,
                                  [item.key]: !checked,
                                }))
                              }
                              className="morph-setting-row flex min-h-[54px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left"
                            >
                              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                <span
                                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors ${
                                    checked
                                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                      : 'bg-[var(--surface)] text-[var(--muted)]'
                                  }`}
                                >
                                  <SniffIcon className="h-4 w-4" />
                                </span>
                                <div className="min-w-0">
                                  <p className="break-normal text-xs font-bold leading-snug text-[var(--ink)]">
                                    {lang === 'tr' ? item.titleTr : item.titleEn}
                                  </p>
                                  <p className="mt-0.5 break-normal text-[10.5px] leading-snug text-[var(--muted)]">
                                    {lang === 'tr' ? item.descTr : item.descEn}
                                  </p>
                                </div>
                              </div>
                              <span
                                className="morph-switch shrink-0"
                                data-checked={checked ? 'true' : 'false'}
                              >
                                <span className="morph-switch-thumb" />
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="divide-y divide-[var(--line)]/55 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
                        {snifferBrowserSwitches.map((item) => {
                          const checked = Boolean(prefs[item.key]);
                          const UiIcon = item.Icon;
                          return (
                            <button
                              key={item.key}
                              type="button"
                              role="switch"
                              aria-checked={checked}
                              data-active={checked ? 'true' : 'false'}
                              onClick={() =>
                                onChangePrefs((p) => ({
                                  ...p,
                                  [item.key]: !checked,
                                }))
                              }
                              className="morph-setting-row flex min-h-[54px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left"
                            >
                              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                <span
                                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors ${
                                    checked
                                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                      : 'bg-[var(--surface)] text-[var(--muted)]'
                                  }`}
                                >
                                  <UiIcon className="h-4 w-4" />
                                </span>
                                <div className="min-w-0">
                                  <p className="break-normal text-xs font-bold leading-snug text-[var(--ink)]">
                                    {lang === 'tr' ? item.titleTr : item.titleEn}
                                  </p>
                                  <p className="mt-0.5 break-normal text-[10.5px] leading-snug text-[var(--muted)]">
                                    {lang === 'tr' ? item.descTr : item.descEn}
                                  </p>
                                </div>
                              </div>
                              <span
                                className="morph-switch shrink-0"
                                data-checked={checked ? 'true' : 'false'}
                              >
                                <span className="morph-switch-thumb" />
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Direct 1-Tap Browser Toolbar & View Mode Controls */}
                      <div className="space-y-2.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--ink)]">
                            <MonitorSmartphone className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                            {lang === 'tr' ? 'Tarayıcı Çubuğu & Mod' : 'Browser Bar & Mode'}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5 min-[380px]:grid-cols-4">
                          {(
                            [
                              {
                                key: 'expSnifferShowUaToggle' as const,
                                defaultOn: false,
                                Icon: MonitorSmartphone,
                                labelTr: 'Mobil/PC',
                                labelEn: 'UA Mode',
                              },
                              {
                                key: 'expSnifferShowCurlTool' as const,
                                defaultOn: false,
                                Icon: Terminal,
                                labelTr: 'cURL',
                                labelEn: 'cURL',
                              },
                              {
                                key: 'expSnifferPrivacyDrawer' as const,
                                defaultOn: false,
                                Icon: ShieldCheck,
                                labelTr: 'Gizlilik',
                                labelEn: 'Privacy',
                              },
                              {
                                key: 'expSnifferShowStatusBar' as const,
                                defaultOn: true,
                                Icon: PanelBottom,
                                labelTr: 'Alt Çubuk',
                                labelEn: 'Status',
                              },
                            ] as const
                          ).map((btn) => {
                            const isOn = btn.defaultOn
                              ? prefs[btn.key] !== false
                              : Boolean(prefs[btn.key]);
                            const BtnIcon = btn.Icon;
                            return (
                              <button
                                key={btn.key}
                                type="button"
                                role="checkbox"
                                aria-checked={isOn}
                                onClick={() =>
                                  onChangePrefs((p) => ({
                                    ...p,
                                    [btn.key]: !isOn,
                                  }))
                                }
                                className={`flex min-h-[46px] min-w-0 items-center justify-center gap-1 rounded-xl border px-1.5 text-[11px] font-bold transition-all active:scale-[0.97] ${
                                  isOn
                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)] shadow-sm'
                                    : 'border-[var(--line)]/70 bg-[var(--paper)]/50 text-[var(--muted)]'
                                }`}
                              >
                                <BtnIcon
                                  className={`h-3.5 w-3.5 shrink-0 ${isOn ? 'text-[var(--accent)]' : ''}`}
                                />
                                <span className="truncate whitespace-nowrap">
                                  {lang === 'tr' ? btn.labelTr : btn.labelEn}
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--line)] bg-[var(--paper)]/75 p-1">
                          {(
                            [
                              {
                                id: 'mobile' as const,
                                Icon: Smartphone,
                                labelTr: 'Mobil Görünüm',
                                labelEn: 'Mobile View',
                              },
                              {
                                id: 'desktop' as const,
                                Icon: Monitor,
                                labelTr: 'Masaüstü (PC)',
                                labelEn: 'Desktop (PC)',
                              },
                            ] as const
                          ).map((modeOpt) => {
                            const activeMode = (prefs.expSnifferBrowserMode || 'mobile') === modeOpt.id;
                            const ModeIcon = modeOpt.Icon;
                            return (
                              <button
                                key={modeOpt.id}
                                type="button"
                                aria-pressed={activeMode}
                                onClick={() =>
                                  onChangePrefs((p) => ({
                                    ...p,
                                    expSnifferBrowserMode: modeOpt.id,
                                  }))
                                }
                                className={`flex min-h-[42px] min-w-0 items-center justify-center gap-1.5 rounded-lg border px-1.5 text-[11px] font-bold transition-all active:scale-[0.98] ${
                                  activeMode
                                    ? 'border-[var(--accent)]/60 bg-[var(--surface)] text-[var(--accent-text)] shadow-sm'
                                    : 'border-[var(--line)]/60 bg-[var(--surface)]/35 text-[var(--muted)] hover:border-[var(--accent)]/40 hover:text-[var(--ink)]'
                                }`}
                              >
                                <ModeIcon className="h-3.5 w-3.5 shrink-0" />
                                <span className="truncate whitespace-nowrap">
                                  {lang === 'tr' ? modeOpt.labelTr : modeOpt.labelEn}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* SECTION 4: ARAÇLAR & VARSAYILANLAR */}
                  {expDlBranch === 'tools' && (
                    <div className="space-y-3">
                      <div className="divide-y divide-[var(--line)]/55 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
                        {(
                          [
                            {
                              key: 'expDlQualitySheet' as const,
                              Icon: SlidersHorizontal,
                              defaultOn: true,
                              titleTr: 'Alt Kalite Seçici',
                              titleEn: 'Bottom Quality Picker',
                              descTr: 'Çözünürlüğü alt sayfada seç',
                              descEn: 'Pick resolution in bottom sheet',
                            },
                            {
                              key: 'expDlSmartDetect' as const,
                              Icon: Sparkles,
                              defaultOn: true,
                              titleTr: 'Platform Tanıma',
                              titleEn: 'Platform Detect',
                              descTr: 'Bağlantının platformunu ve türünü simgeyle otomatik göster',
                              descEn: 'Automatically detect platform and media type with icon',
                            },
                            {
                              key: 'expDlErrorAdvisor' as const,
                              Icon: ShieldCheck,
                              defaultOn: true,
                              titleTr: 'Hata & Yedek Motor Danışmanı',
                              titleEn: 'Engine Error Advisor',
                              descTr: 'İndirme motoru hata verdiğinde nedeni açıklayıp yedek motor öner',
                              descEn: 'Explains errors and suggests fallback engines on failure',
                            },
                            {
                              key: 'proDlSponsorBlockDefault' as const,
                              Icon: ShieldCheck,
                              defaultOn: false,
                              titleTr: 'SponsorBlock Varsayılan',
                              titleEn: 'SponsorBlock Default',
                              descTr: 'Sponsor ve girişi otomatik atla',
                              descEn: 'Auto-skip sponsor & intro',
                            },
                            {
                              key: 'proDlEmbedMetadata' as const,
                              Icon: FileText,
                              defaultOn: true,
                              titleTr: 'Bölüm & ID3 Etiketi',
                              titleEn: 'Embed Chapters & ID3',
                              descTr: 'Kapak ve bölüm bilgisi yaz',
                              descEn: 'Write cover art, ID3 & chapters',
                            },
                            {
                              key: 'proDlSaveHistory' as const,
                              Icon: Archive,
                              defaultOn: true,
                              titleTr: 'İndirme Geçmişi',
                              titleEn: 'Save Download History',
                              descTr: 'Son bağlantıları listede tut',
                              descEn: 'Store recent links for retry',
                            },
                          ] as const
                        ).map((sw) => {
                          const checked = sw.defaultOn
                            ? prefs[sw.key] !== false
                            : Boolean(prefs[sw.key]);
                          const SwIcon = sw.Icon;
                          return (
                            <button
                              key={sw.key}
                              type="button"
                              role="switch"
                              aria-checked={checked}
                              data-active={checked ? 'true' : 'false'}
                              onClick={() =>
                                onChangePrefs((p) => ({
                                  ...p,
                                  [sw.key]: !checked,
                                }))
                              }
                              className="morph-setting-row flex min-h-[54px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left"
                            >
                              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                <span
                                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors ${
                                    checked
                                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                      : 'bg-[var(--surface)] text-[var(--muted)]'
                                  }`}
                                >
                                  <SwIcon className="h-4 w-4" />
                                </span>
                                <div className="min-w-0">
                                  <p className="break-normal text-xs font-bold leading-snug text-[var(--ink)]">
                                    {lang === 'tr' ? sw.titleTr : sw.titleEn}
                                  </p>
                                  <p className="mt-0.5 break-normal text-[10.5px] leading-snug text-[var(--muted)]">
                                    {lang === 'tr' ? sw.descTr : sw.descEn}
                                  </p>
                                </div>
                              </div>
                              <span
                                className="morph-switch shrink-0"
                                data-checked={checked ? 'true' : 'false'}
                              >
                                <span className="morph-switch-thumb" />
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Default Subtitle Embed */}
                      <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
                        <div className="mb-2 flex items-center gap-1.5">
                          <FileText className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                          <span className="text-[11px] font-bold text-[var(--ink)]">
                            {lang === 'tr' ? 'Varsayılan Altyazı Gömme' : 'Default Subtitle Embed'}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 min-[390px]:grid-cols-4 gap-1 rounded-xl border border-[var(--line)] bg-[var(--paper)]/75 p-1">
                          {(
                            [
                              {id: 'off' as const, labelTr: 'Kapalı', labelEn: 'Off'},
                              {id: 'tr' as const, labelTr: 'Türkçe', labelEn: 'TR'},
                              {id: 'en' as const, labelTr: 'İngilizce', labelEn: 'EN'},
                              {id: 'auto' as const, labelTr: 'Oto', labelEn: 'Auto'},
                            ] as const
                          ).map((subOpt) => {
                            const active = currentSubs === subOpt.id;
                            return (
                              <button
                                key={subOpt.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() =>
                                  onChangePrefs((p) => ({
                                    ...p,
                                    proDlDefaultSubtitles: subOpt.id,
                                  }))
                                }
                                className={`flex min-h-[42px] items-center justify-center rounded-lg border px-1 text-[11px] font-bold transition-all active:scale-[0.97] ${
                                  active
                                    ? 'border-[var(--accent)]/60 bg-[var(--surface)] text-[var(--accent-text)] shadow-sm'
                                    : 'border-[var(--line)]/60 bg-[var(--surface)]/35 text-[var(--muted)] hover:border-[var(--accent)]/40 hover:text-[var(--ink)]'
                                }`}
                              >
                                {lang === 'tr' ? subOpt.labelTr : subOpt.labelEn}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </SettingsAccordionCard>
            );
          })()}

          {/* Compact Collapsible Privacy, OCR, QR & Auto-Clean Defaults (in Experimental) */}
          <SettingsAccordionCard
            settingId="experimental-quick-defaults"
            forceOpenSignal={accordionSignals['experimental-quick-defaults'] || 0}
            icon={<SlidersHorizontal className="h-4 w-4" />}
            title={lang === 'tr' ? 'Hızlı Araç & Gizlilik Varsayılanları' : 'Quick Tool & Privacy Defaults'}
            subtitle={
              lang === 'tr'
                ? 'EXIF/GPS temizliği, otomatik kitaplık temizliği, OCR dili ve QR düzeyi'
                : 'EXIF/GPS stripping, auto-clean retention, OCR language, and QR ECC'
            }
            badge={`${(prefs.defaultOcrLang ?? 'tur+eng').toUpperCase().replace('TUR+ENG', 'TR+EN')} · QR ${prefs.qrDefaultEcc ?? 'M'}`}
            defaultOpen={false}
          >
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(prefs.autoStripExifOnExport)}
                onClick={() => onChangePrefs((p) => ({...p, autoStripExifOnExport: !p.autoStripExifOnExport}))}
                className="flex min-h-[38px] items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1.5 text-left"
              >
                <span className="break-normal text-[11px] font-semibold text-[var(--ink)]">
                  {lang === 'tr' ? 'Çıktıda EXIF/GPS Temizle' : 'Auto-Strip EXIF/GPS'}
                </span>
                <span className="morph-switch shrink-0" data-checked={prefs.autoStripExifOnExport ? 'true' : 'false'}>
                  <span className="morph-switch-thumb" />
                </span>
              </button>
              <div className="flex min-h-[38px] items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1.5">
                <span className="break-normal text-[11px] font-semibold text-[var(--ink)]">
                  {lang === 'tr' ? 'Kitaplık Oto Temizle' : 'Library Auto-Clean'}
                </span>
                <select
                  value={prefs.libraryAutoCleanDays ?? 0}
                  onChange={(e) => onChangePrefs((p) => ({...p, libraryAutoCleanDays: Number(e.target.value)}))}
                  className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-bold text-[var(--ink)]"
                >
                  <option value={0}>{lang === 'tr' ? 'Kapalı' : 'Off'}</option>
                  <option value={7}>{lang === 'tr' ? '7 gün' : '7 days'}</option>
                  <option value={14}>{lang === 'tr' ? '14 gün' : '14 days'}</option>
                  <option value={30}>{lang === 'tr' ? '30 gün' : '30 days'}</option>
                </select>
              </div>
              <div className="flex min-h-[38px] items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1.5">
                <span className="break-normal text-[11px] font-semibold text-[var(--ink)]">
                  {lang === 'tr' ? 'Varsayılan OCR Dili' : 'Default OCR Lang'}
                </span>
                <select
                  value={prefs.defaultOcrLang ?? 'tur+eng'}
                  onChange={(e) => onChangePrefs((p) => ({...p, defaultOcrLang: e.target.value as Prefs['defaultOcrLang']}))}
                  className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-bold text-[var(--ink)]"
                >
                  <option value="tur+eng">TR + EN</option>
                  <option value="tur">TR</option>
                  <option value="eng">EN</option>
                  <option value="deu">DE</option>
                  <option value="fra">FR</option>
                  <option value="spa">ES</option>
                  <option value="ara">AR</option>
                  <option value="rus">RU</option>
                </select>
              </div>
              <div className="flex min-h-[38px] items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1.5">
                <span className="break-normal text-[11px] font-semibold text-[var(--ink)]">
                  {lang === 'tr' ? 'QR Hata Düzeltme' : 'QR Error Correction'}
                </span>
                <div className="inline-flex gap-0.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] p-0.5">
                  {(['L', 'M', 'Q', 'H'] as const).map((ecc) => (
                    <button
                      key={ecc}
                      type="button"
                      onClick={() => onChangePrefs((p) => ({...p, qrDefaultEcc: ecc}))}
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                        (prefs.qrDefaultEcc ?? 'M') === ecc
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'text-[var(--muted)]'
                      }`}
                    >
                      {ecc}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </SettingsAccordionCard>

          {/* OTHER (PIN-LOCKED LAB — 6 STYLE & FX FEATURES) */}
          {(() => {
            const otherFeatures = [
              {
                slot: 1,
                key: 'expFxStickySlider' as const,
                Icon: SlidersHorizontal,
                titleTr: '1 · Sabit Yoğunluk / Süre Çubuğu',
                titleEn: '1 · Sticky Intensity / Duration Bar',
                descTr:
                  'Efekt veya animasyon seçiliyken yoğunluk ve süre kaydırıcısını panelin üstünde sabit tutar.',
                descEn:
                  'Pins the active intensity and duration slider to the top of the Style & FX panel while scrolling.',
              },
              {
                slot: 2,
                key: 'expFxFavRecent' as const,
                Icon: Sparkles,
                titleTr: '2 · Favori & Son Kullanılan Efektler',
                titleEn: '2 · Favorite & Recent Effects',
                descTr:
                  'Efekt ve animasyon kartlarına favori yıldızı ile üstte hızlı erişim şeridi ekler.',
                descEn:
                  'Adds favorite stars to FX & animation cards plus a quick-pick favorites/recents strip.',
              },
              {
                slot: 3,
                key: 'expFxHoldCompare' as const,
                Icon: Eye,
                titleTr: '3 · Basılı Tut Önce/Sonra Kıyaslama',
                titleEn: '3 · Hold-to-Compare Before/After',
                descTr:
                  'Önizleme videosuna basılı tutunca efekt, renk ve filigranı geçici gizleyip orijinali gösterir.',
                descEn:
                  'Press and hold the preview video to temporarily hide FX, color and watermark and view original.',
              },
              {
                slot: 4,
                key: 'expFxApplyAllClips' as const,
                Icon: Layers,
                titleTr: '4 · Tüm Kliplere Animasyon Uygula',
                titleEn: '4 · Apply Animation to All Clips',
                descTr:
                  'Seçili klibin giriş/çıkış/karma animasyonunu tek dokunuşla tüm video kliplerine kopyalar.',
                descEn:
                  'Copies the selected clip’s In/Out/Combo animation to every video clip in one undoable tap.',
              },
              {
                slot: 5,
                key: 'expFxStyleRecipes' as const,
                Icon: Wand2,
                titleTr: '5 · Tek Tık Stil Tarifleri',
                titleEn: '5 · One-Tap Style Recipes',
                descTr:
                  'Renk, efekt ve animasyon kombinasyonlarını (Sinematik Gece, Dinamik Reels, Retro VHS vb.) tek tıkla uygular.',
                descEn:
                  'Applies curated Color + FX + Animation presets (Cinematic Night, Dynamic Reels, Retro VHS) in one tap.',
              },
              {
                slot: 6,
                key: 'expFxWatermarkSafeZone' as const,
                Icon: ShieldCheck,
                titleTr: '6 · Filigran Güvenli Alan Rehberi',
                titleEn: '6 · Watermark Safe-Zone Guide',
                descTr:
                  'Filigranı sürüklerken Reels/TikTok/Shorts arayüz sınırlarını gösterir ve kenara yumuşak hizalar.',
                descEn:
                  'Shows Reels/TikTok/Shorts UI safe-margin guides with gentle magnetic snap while dragging watermark.',
              },
              {
                slot: 7,
                key: 'expFxMiniTimelineBar' as const,
                Icon: Film,
                titleTr: '7 · Stil & FX Üst Mini Zaman Çubuğu',
                titleEn: '7 · Style & FX Top Mini Timeline Bar',
                descTr:
                  'Stil & FX açıkken üstte canlı video, animasyon ve FX çubuğunu gösterir; FX barlarını üstünden tutup sürükleyip kenarından kısaltabilirsin.',
                descEn:
                  'Keeps a live compact video, animation & FX timeline pinned above Style & FX so you can scrub, move, trim and delete FX bars right away.',
              },
              {
                slot: 8,
                key: 'expFxDragToTimeline' as const,
                Icon: ArrowUp,
                titleTr: '8 · Tut-Sürükle Bara Bırak',
                titleEn: '8 · Press & Drag Cards to Timeline Bar',
                descTr:
                  'Efekt veya animasyon kartına basılı tutup yukarıdaki video barına sürükleyerek istediğin saniyeye veya klibe bırakmanı sağlar.',
                descEn:
                  'Press and hold any effect or animation card, then drag upward onto the video bar to drop it at an exact second or clip.',
              },
              {
                slot: 9,
                key: 'expFxRangePainter' as const,
                Icon: Zap,
                titleTr: '9 · Barda Sürükle-Aralık Çiz',
                titleEn: '9 · Paint FX Range on Timeline Bar',
                descTr:
                  'Mini zaman çubuğunda "Aralık Çiz" kipini açarak seçili efekti parmağınla başlangıçtan bitişe doğrudan video barı üzerine çizer.',
                descEn:
                  'Adds a Paint Range mode on the mini timeline bar: drag across the video strip from start to end to place the active effect.',
              },
              {
                slot: 10,
                key: 'expVeUnlimitedPanelTop' as const,
                Icon: PanelBottom,
                titleTr: '10 · Alt Panel Sınırsız Üst Çekim',
                titleEn: '10 · Unlimited Bottom Panel Top Drag',
                descTr:
                  'Video düzenleyicide zaman çizelgesi ve alt panellerin varsayılan üst sınırını kaldırarak ekranın en üstüne kadar çekilebilmesini sağlar.',
                descEn:
                  'Removes the default upper ceiling on timeline and bottom panels in Video Editor so they can be pulled higher toward the top.',
              },
              {
                slot: 11,
                key: 'expVeSkipLookDeleteConfirm' as const,
                Icon: Trash2,
                titleTr: '11 · Filtre Silmede Onay Sorma',
                titleEn: '11 · Skip Filter Delete Confirmation',
                descTr:
                  'Zaman çizelgesindeki aktif renk/efekt çubuğuna basılı tutup silerken çıkan onay uyarısını kapatarak doğrudan siler.',
                descEn:
                  'Skips the confirmation warning when press-and-holding the active color/FX bar in the timeline, deleting it immediately.',
              },
              {
                slot: 12,
                key: 'expSettingsDlInspectButtons' as const,
                Icon: ListChecks,
                titleTr: '12 · Geçmiş, Kuyruk & Çerez İnceleyici',
                titleEn: '12 · History, Queue & Cookie Inspector',
                descTr:
                  'Ayarlar → İndirmeler çerez kartına kayıtlı geçmiş, kuyruk ve çerez içeriklerini görüntüleme butonları ekler.',
                descEn:
                  'Adds live History, Queue, and Cookie inspection buttons inside the Settings → Downloads cookie card.',
              },
              {
                slot: 13,
                key: 'proShowResultChainBar' as const,
                Icon: Sparkles,
                titleTr: '13 · Çıktıyı Başka Araca Gönder Paneli',
                titleEn: '13 · Send Output to Tool Panel',
                descTr:
                  'Sonuç ekranında çıktıyı Stüdyo, Ses Stüdyosu veya Video Editöre gönderme kartını gösterir (varsayılan kapalı).',
                descEn:
                  'Shows the quick-send chaining card (Studio, Audio Studio, Video Editor) on the Result screen (off by default).',
              },
              {
                slot: 14,
                key: 'expSystemGuideFaq' as const,
                Icon: BookOpen,
                titleTr: '14 · Uygulama Rehberi & SSS (Sistem)',
                titleEn: '14 · App Guide & FAQ (System)',
                descTr:
                  'Ayarlar → Sistem sekmesine uygulamanın neler yaptığını, sınırlarını ve Sık Sorulan Soruları gösteren rehber kartı ekler.',
                descEn:
                  'Adds a detailed Capabilities, Limits & searchable FAQ card inside Settings → System.',
              },
              {
                slot: 15,
                key: 'expLocalAiModels' as const,
                Icon: Cpu,
                titleTr: '15 · İsteğe Bağlı Yerel AI Modelleri',
                titleEn: '15 · Optional Local AI Models',
                descTr:
                  'Ayarlar → Stüdyo sekmesine isteğe bağlı cihaz içi AI model yöneticisi ekler (varsayılan 0 MB / kapalı).',
                descEn:
                  'Adds the optional on-device AI model manager card inside Settings → Studio (default 0 MB / off).',
              },
              {
                slot: 16,
                key: 'expDlChecksumVerifier' as const,
                Icon: ShieldCheck,
                titleTr: '16 · Doğrulama Hash (SHA-256 / MD5)',
                titleEn: '16 · Checksum Verifier (SHA-256 / MD5)',
                descTr:
                  'Bağlantı İndirici altına indirilen dosyalar için SHA-256, MD5 ve SHA-512 bütünlük doğrulama kartı ekler (varsayılan kapalı).',
                descEn:
                  'Shows the SHA-256, MD5, and SHA-512 integrity verifier card in Link Downloader (off by default).',
              },
              {
                slot: 17,
                key: 'expDualSubtitleMerger' as const,
                Icon: Layers,
                titleTr: '17 · Çift Dilli Altyazı Birleştirici & CPS',
                titleEn: '17 · Dual-Language Subtitle Merger & CPS',
                descTr:
                  'Medya Dönüştürücüleri altyazı sekmesine iki altyazıyı birleştirme (SRT/ASS), çakışma onarımı ve >20 CPS denetimi ekler.',
                descEn:
                  'Adds dual-language SRT/ASS merging, overlap repair, and >20 CPS timing audit to the Media Converters subtitle tab.',
              },
              {
                slot: 18,
                key: 'expDeepMetadataInspector' as const,
                Icon: Eye,
                titleTr: '18 · Derin Metadata / C2PA / AI İnceleyici',
                titleEn: '18 · Deep Metadata / C2PA / AI Inspector',
                descTr:
                  'Kitaplık Gizlilik denetiminde EXIF/GPS yanında C2PA, AI Prompt, XMP ve IPTC teknik etiketlerini gösterir.',
                descEn:
                  'Displays C2PA, AI Prompt, XMP, and IPTC technical badges alongside EXIF/GPS in Library Privacy Audit.',
              },
              {
                slot: 19,
                key: 'expSecurityShieldBadges' as const,
                Icon: ShieldCheck,
                titleTr: '19 · QR & Dosya Güvenlik Kalkanı Rozetleri',
                titleEn: '19 · QR & File Security Shield Badges',
                descTr:
                  'QR tarama ve Dosya İşlemleri ekranında şüpheli bağlantı, Punycode veya çift uzantı uyarı rozetlerini etkinleştirir.',
                descEn:
                  'Enables suspicious link, Punycode, and double-extension warning badges in QR Studio and File Actions.',
              },
            ] as const;

            const activeOtherCount = otherFeatures.filter((item) => Boolean(prefs[item.key])).length;

            return (
              <SettingsAccordionCard
                settingId="experimental-other"
                forceOpenSignal={accordionSignals['experimental-other'] || 0}
                icon={<KeyRound className="h-4.5 w-4.5" />}
                title={lang === 'tr' ? 'Diğer' : 'Other'}
                subtitle={
                  expOtherUnlocked
                    ? lang === 'tr'
                      ? `Video Düzenleyici, Sonuç, Sistem & İndirici deneme özellikleri (1–${otherFeatures.length + 3})`
                      : `Video Editor, Result, System & Downloader staged features (1–${otherFeatures.length + 3})`
                    : lang === 'tr'
                      ? 'Şifre korumalı deneme bölümü'
                      : 'PIN-protected test section'
                }
                badge={
                  expOtherUnlocked
                    ? `${activeOtherCount}/${otherFeatures.length} ${lang === 'tr' ? 'açık' : 'on'}`
                    : lang === 'tr'
                      ? 'Kilitli'
                      : 'Locked'
                }
                defaultOpen={false}
              >
                {!expOtherUnlocked ? (
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={5}
                    autoComplete="off"
                    value={expOtherPinInput}
                    onChange={(e) => handleExpOtherPinChange(e.target.value)}
                    placeholder={lang === 'tr' ? 'Şifre girin' : 'Enter PIN'}
                    aria-label={lang === 'tr' ? 'Diğer bölümü şifresi' : 'Other section PIN'}
                    className={`min-h-[46px] w-full rounded-xl border bg-[var(--inset)] px-4 text-center text-sm font-bold tracking-[0.35em] text-[var(--ink)] outline-none transition-colors placeholder:tracking-normal placeholder:text-[var(--muted)] ${
                      expOtherPinError
                        ? 'border-rose-500/85'
                        : 'border-[var(--line)] focus:border-[var(--accent)]'
                    }`}
                  />
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2">
                      <p className="break-normal text-[11px] text-[var(--muted)]">
                        {lang === 'tr'
                          ? 'Beğendiğin özelliği (ör. 1) daha sonra kalıcı yerine taşıyabilirsin.'
                          : 'Test each slot (e.g. 1) and promote favorites to their permanent spot later.'}
                      </p>
                      <button
                        type="button"
                        onClick={handleExpOtherLock}
                        className="flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)] active:scale-95"
                      >
                        <Lock className="h-3.5 w-3.5 text-[var(--accent)]" />
                        <span>{lang === 'tr' ? 'Kilitle' : 'Lock'}</span>
                      </button>
                    </div>

                    <div className="divide-y divide-[var(--line)]/55 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
                      {otherFeatures.map((item) => {
                        const checked = Boolean(prefs[item.key]);
                        const ItemIcon = item.Icon;
                        return (
                          <button
                            key={item.key}
                            type="button"
                            role="switch"
                            aria-checked={checked}
                            data-active={checked ? 'true' : 'false'}
                            onClick={() =>
                              onChangePrefs((p) => ({
                                ...p,
                                [item.key]: !Boolean(p[item.key]),
                              }))
                            }
                            className="morph-setting-row flex min-h-[58px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left"
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-2.5">
                              <span
                                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors ${
                                  checked
                                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                    : 'bg-[var(--surface)] text-[var(--muted)]'
                                }`}
                              >
                                <ItemIcon className="h-4 w-4" />
                              </span>
                              <div className="min-w-0">
                                <p className="break-normal text-xs font-bold leading-snug text-[var(--ink)]">
                                  {lang === 'tr' ? item.titleTr : item.titleEn}
                                </p>
                                <p className="mt-0.5 break-normal text-[10.5px] leading-snug text-[var(--muted)]">
                                  {lang === 'tr' ? item.descTr : item.descEn}
                                </p>
                              </div>
                            </div>
                            <span
                              className="morph-switch shrink-0"
                              data-checked={checked ? 'true' : 'false'}
                            >
                              <span className="morph-switch-thumb" />
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {(() => {
                      const emptyQualityStyle = prefs.expDlEmptyQualityStyle ?? 'change';
                      const emptyQualityOptions = [
                        {
                          id: 'change' as const,
                          shortTr: '1 · Değiştir',
                          shortEn: '1 · Change',
                          descTr:
                            'Sol: "Varsayılan kalite · 720p · MP4" · Sağ: "Değiştir >" (bağlantı gelince boyuta döner).',
                          descEn:
                            'Left: "Default quality · 720p · MP4" · Right: "Change >" (switches to size once link is pasted).',
                        },
                        {
                          id: 'minimal' as const,
                          shortTr: '2 · Sadece >',
                          shortEn: '2 · Icon only',
                          descTr:
                            'Sol: "Varsayılan kalite · 720p · MP4" · Sağ: metinsiz sadece ">" ikonu (en sade görünüm).',
                          descEn:
                            'Left: "Default quality · 720p · MP4" · Right: clean ">" chevron only with zero extra text.',
                        },
                        {
                          id: 'default_badge' as const,
                          shortTr: '3 · Varsayılan',
                          shortEn: '3 · Default',
                          descTr:
                            'Sol: "Kalite seçimi · 720p · MP4" · Sağ: "Varsayılan >" (kayıtlı tercihi vurgular).',
                          descEn:
                            'Left: "Quality selection · 720p · MP4" · Right: "Default >" (highlights saved preference).',
                        },
                        {
                          id: 'hide_until_link' as const,
                          shortTr: '4 · Gizle',
                          shortEn: '4 · Hide',
                          descTr:
                            'Bağlantı yapıştırılana kadar kalite satırını tamamen gizler; geçerli link girilince açılır.',
                          descEn:
                            'Hides the quality row completely until a valid link is entered.',
                        },
                      ] as const;
                      const activeOpt =
                        emptyQualityOptions.find((o) => o.id === emptyQualityStyle) ?? emptyQualityOptions[0];
                      return (
                        <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
                          <div className="mb-2 flex items-center justify-between gap-2">
                            <p className="text-xs font-bold leading-snug text-[var(--ink)]">
                              {lang === 'tr'
                                ? '20 · Bağlantı Yokken Kalite Satırı'
                                : '20 · Empty-Link Quality Row Style'}
                            </p>
                            <span className="font-mono-num shrink-0 text-[10.5px] font-bold text-[var(--accent-text)]">
                              {lang === 'tr' ? activeOpt.shortTr : activeOpt.shortEn}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-1 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-1 sm:grid-cols-4">
                            {emptyQualityOptions.map((opt) => {
                              const isSelected = emptyQualityStyle === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  aria-pressed={isSelected}
                                  onClick={() =>
                                    onChangePrefs((p) => ({
                                      ...p,
                                      expDlEmptyQualityStyle: opt.id,
                                    }))
                                  }
                                  className={`min-h-[38px] rounded-xl border px-2 text-center text-[11px] font-bold whitespace-nowrap transition-all active:scale-[0.98] ${
                                    isSelected
                                      ? 'border-[var(--accent)]/80 bg-[var(--accent-soft)] text-[var(--ink)] shadow-sm'
                                      : 'border-transparent bg-transparent text-[var(--muted)] hover:bg-[var(--inset)]/70 hover:text-[var(--ink)]'
                                  }`}
                                >
                                  {lang === 'tr' ? opt.shortTr : opt.shortEn}
                                </button>
                              );
                            })}
                          </div>
                          <p className="mt-2 text-[10.5px] leading-snug text-[var(--muted)]">
                            {lang === 'tr' ? activeOpt.descTr : activeOpt.descEn}
                          </p>
                        </div>
                      );
                    })()}

                    {/* 21 · O-3: Downloader Advanced (PO Token, Proxy URL, Force H.264) */}
                    <div className="space-y-2.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold leading-snug text-[var(--ink)]">
                          {lang === 'tr'
                            ? '21 · İndirici Gelişmiş (PO Token · Proxy · H.264)'
                            : '21 · Downloader Advanced (PO Token · Proxy · H.264)'}
                        </p>
                        <span className="font-mono-num shrink-0 text-[10px] font-bold text-[var(--accent-text)]">
                          yt-dlp
                        </span>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-[10.5px] font-semibold text-[var(--muted)]">
                            {lang === 'tr' ? 'YouTube PO Token (dlPoToken)' : 'YouTube PO Token (dlPoToken)'}
                          </label>
                          {prefs.dlPoToken && (
                            <button
                              type="button"
                              onClick={() => onChangePrefs((p) => ({...p, dlPoToken: ''}))}
                              className="text-[10px] font-semibold text-rose-400 hover:underline"
                            >
                              {lang === 'tr' ? 'Temizle' : 'Clear'}
                            </button>
                          )}
                        </div>
                        <div className="relative">
                          <input
                            type={showDlPoToken ? 'text' : 'password'}
                            autoComplete="off"
                            value={prefs.dlPoToken ?? ''}
                            onChange={(e) => onChangePrefs((p) => ({...p, dlPoToken: e.target.value}))}
                            placeholder={lang === 'tr' ? 'İsteğe bağlı web+... PO token' : 'Optional web+... PO token'}
                            aria-label="YouTube PO Token"
                            className="min-h-[40px] w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] pl-3 pr-10 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                          />
                          <button
                            type="button"
                            aria-pressed={showDlPoToken}
                            aria-label={
                              showDlPoToken
                                ? lang === 'tr'
                                  ? 'PO Token gizle'
                                  : 'Hide PO Token'
                                : lang === 'tr'
                                  ? 'PO Token göster'
                                  : 'Show PO Token'
                            }
                            onClick={() => setShowDlPoToken((prev) => !prev)}
                            className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--muted)] transition-colors hover:bg-[var(--inset)] hover:text-[var(--ink)]"
                          >
                            {showDlPoToken ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-[10.5px] font-semibold text-[var(--muted)]">
                            {lang === 'tr' ? 'Proxy Adresi (dlProxyUrl)' : 'Proxy URL (dlProxyUrl)'}
                          </label>
                          {prefs.dlProxyUrl && (
                            <button
                              type="button"
                              onClick={() => onChangePrefs((p) => ({...p, dlProxyUrl: ''}))}
                              className="text-[10px] font-semibold text-rose-400 hover:underline"
                            >
                              {lang === 'tr' ? 'Temizle' : 'Clear'}
                            </button>
                          )}
                        </div>
                        <div className="relative">
                          <input
                            type={showDlProxyUrl ? 'url' : 'password'}
                            autoComplete="off"
                            value={prefs.dlProxyUrl ?? ''}
                            onChange={(e) => onChangePrefs((p) => ({...p, dlProxyUrl: e.target.value}))}
                            placeholder="http://127.0.0.1:8080 veya socks5://..."
                            aria-label="Downloader Proxy URL"
                            className="min-h-[40px] w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] pl-3 pr-10 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                          />
                          <button
                            type="button"
                            aria-pressed={showDlProxyUrl}
                            aria-label={
                              showDlProxyUrl
                                ? lang === 'tr'
                                  ? 'Proxy adresini gizle'
                                  : 'Hide Proxy URL'
                                : lang === 'tr'
                                  ? 'Proxy adresini göster'
                                  : 'Show Proxy URL'
                            }
                            onClick={() => setShowDlProxyUrl((prev) => !prev)}
                            className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--muted)] transition-colors hover:bg-[var(--inset)] hover:text-[var(--ink)]"
                          >
                            {showDlProxyUrl ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          </button>
                        </div>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={Boolean(prefs.dlForceH264)}
                        data-active={prefs.dlForceH264 ? 'true' : 'false'}
                        onClick={() => onChangePrefs((p) => ({...p, dlForceH264: !Boolean(p.dlForceH264)}))}
                        className="morph-setting-row flex min-h-[46px] w-full items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-left"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold leading-snug text-[var(--ink)]">
                            {lang === 'tr' ? 'H.264 (AVC) Kodek Zorla' : 'Force H.264 (AVC) Codec'}
                          </p>
                          <p className="mt-0.5 text-[10px] leading-snug text-[var(--muted)]">
                            {lang === 'tr'
                              ? 'VP9/AV1 yerine tüm cihazlarda uyumlu H.264 MP4 akışlarını tercih eder.'
                              : 'Prefers universally compatible H.264 MP4 streams over VP9/AV1.'}
                          </p>
                        </div>
                        <span
                          className="morph-switch shrink-0"
                          data-checked={prefs.dlForceH264 ? 'true' : 'false'}
                        >
                          <span className="morph-switch-thumb" />
                        </span>
                      </button>
                    </div>

                    {/* 22 · O-16: Motion Tracking Target Priority */}
                    {(() => {
                      const mtPriority = prefs.expMotionTrackPriority ?? 'pip_first';
                      const mtOptions = [
                        {
                          id: 'pip_first' as const,
                          shortTr: '1 · PiP Öncelikli',
                          shortEn: '1 · PiP First',
                          descTr:
                            'Video Düzenleyici hareket takibinde etiket ve uygulama sırası tutarlı: Metin → PiP → Şekil.',
                          descEn:
                            'Consistent label & apply order in Video Editor motion tracking: Text → PiP → Shape.',
                        },
                        {
                          id: 'shape_first' as const,
                          shortTr: '2 · Şekil Öncelikli',
                          shortEn: '2 · Shape First',
                          descTr:
                            'Hem PiP hem şekil seçiliyse hareket takibi etiketi ve uygulaması önce şekil katmanını hedefler: Metin → Şekil → PiP.',
                          descEn:
                            'When both PiP and shape are selected, label & apply target the shape layer first: Text → Shape → PiP.',
                        },
                      ] as const;
                      const activeMt = mtOptions.find((o) => o.id === mtPriority) ?? mtOptions[0];
                      return (
                        <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
                          <div className="mb-2 flex items-center justify-between gap-2">
                            <p className="text-xs font-bold leading-snug text-[var(--ink)]">
                              {lang === 'tr'
                                ? '22 · Hareket Takibi Hedef Önceliği'
                                : '22 · Motion Tracking Target Priority'}
                            </p>
                            <span className="font-mono-num shrink-0 text-[10.5px] font-bold text-[var(--accent-text)]">
                              {lang === 'tr' ? activeMt.shortTr : activeMt.shortEn}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-1 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-1">
                            {mtOptions.map((opt) => {
                              const isSelected = mtPriority === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  aria-pressed={isSelected}
                                  onClick={() =>
                                    onChangePrefs((p) => ({
                                      ...p,
                                      expMotionTrackPriority: opt.id,
                                    }))
                                  }
                                  className={`min-h-[38px] rounded-xl border px-2 text-center text-[11px] font-bold whitespace-nowrap transition-all active:scale-[0.98] ${
                                    isSelected
                                      ? 'border-[var(--accent)]/80 bg-[var(--accent-soft)] text-[var(--ink)] shadow-sm'
                                      : 'border-transparent bg-transparent text-[var(--muted)] hover:bg-[var(--inset)]/70 hover:text-[var(--ink)]'
                                  }`}
                                >
                                  {lang === 'tr' ? opt.shortTr : opt.shortEn}
                                </button>
                              );
                            })}
                          </div>
                          <p className="mt-2 text-[10.5px] leading-snug text-[var(--muted)]">
                            {lang === 'tr' ? activeMt.descTr : activeMt.descEn}
                          </p>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </SettingsAccordionCard>
            );
          })()}
        </div>
      )}

      {category === 'admin' && adminPanelOpen && (
        <React.Suspense
          fallback={
            <div className="mt-4 flex min-h-[180px] items-center justify-center rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-6 text-xs text-[var(--muted)]">
              {lang === 'tr' ? 'Yönetici Paneli yükleniyor…' : 'Loading Admin Panel…'}
            </div>
          }
        >
          <AdminPanel
            prefs={prefs}
            lang={lang}
            appVersion={APP_VERSION}
            onChangePrefs={onChangePrefs}
            onShowToast={onShowToast}
          />
        </React.Suspense>
      )}

      {/* CATEGORY 5: SYSTEM (Updates, Storage & Cache, Permissions with 7-tap Experimental unlock, Developer) */}
      {category === 'system' && (
        <div className="mt-4 space-y-4">
          <section
            data-setting-id="system-updates"
            className={`rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-3.5 sm:p-5 ${
              highlightedSettingId === 'system-updates' ? 'morph-search-highlight' : ''
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--accent)]">
                <Smartphone className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-bold leading-tight text-[var(--ink)]">
                  {t('AboutSection', lang)}
                </h2>
                <p className="mt-0.5 text-xs leading-snug text-[var(--muted)]">{t('AboutDesc', lang)}</p>
              </div>
            </div>

            {/* Uniform 48px (h-12) rows with matching rounded-2xl geometry */}
            <div className="mt-4 space-y-2.5">
              <div className="space-y-1">
                {updateInfo?.checkedAt && (
                  <div className="flex items-center justify-end px-1 text-[11px] text-[var(--muted)]">
                    <span>{lang === 'tr' ? 'Son denetim:' : 'Last checked:'}&nbsp;</span>
                    <span className="font-mono-num tabular-nums">
                      {new Date(updateInfo.checkedAt).toLocaleDateString(
                        lang === 'tr' ? 'tr-TR' : 'en-US',
                        {day: '2-digit', month: 'short'}
                      )}{' '}
                      ·{' '}
                      {new Date(updateInfo.checkedAt).toLocaleTimeString(
                        lang === 'tr' ? 'tr-TR' : 'en-US',
                        {hour: '2-digit', minute: '2-digit'}
                      )}
                    </span>
                  </div>
                )}
                {updateInfo?.hasUpdate ? (
                (() => {
                  const apkDownloaded =
                    apkReadyOnDevice ||
                    updateDownload?.phase === 'done' ||
                    isUpdateApkDownloaded(updateInfo);
                  return (
                    <button
                      type="button"
                      onClick={onApplyUpdate}
                      disabled={(!isOnline && !apkDownloaded) || Boolean(updateDownload?.active)}
                      className="morph-accent-btn flex min-h-[48px] w-full min-w-0 items-center justify-center gap-2 rounded-2xl border border-[var(--accent)]/60 px-4 py-2.5 text-center text-xs font-semibold leading-snug shadow transition-transform active:scale-[0.98] disabled:opacity-75"
                    >
                      {updateDownload?.active ? (
                        <RefreshCw className="h-4 w-4 shrink-0 animate-spin" />
                      ) : apkDownloaded ? (
                        <Check className="h-4 w-4 shrink-0" />
                      ) : (
                        <Download className="h-4 w-4 shrink-0" />
                      )}
                      <span className="min-w-0 break-normal">
                        {updateDownload?.active ? (
                          updateDownload.phase === 'installing' ? (
                            lang === 'tr' ? 'Kurulum açılıyor…' : 'Opening installer…'
                          ) : (
                            <>
                              {t('DownloadingUpdate', lang)}{' '}
                              <span className="font-mono-num whitespace-nowrap">(%{updateDownload.percent})</span>
                            </>
                          )
                        ) : apkDownloaded ? (
                          <>
                            {t('InstallUpdate', lang)}
                            {updateInfo.releaseTag && (
                              <>
                                {' '}
                                <span className="font-mono-num whitespace-nowrap">({updateInfo.releaseTag})</span>
                              </>
                            )}
                          </>
                        ) : (
                          <>
                            {t('DownloadUpdate', lang)}
                            {updateInfo.releaseTag && (
                              <>
                                {' '}
                                <span className="font-mono-num whitespace-nowrap">({updateInfo.releaseTag})</span>
                              </>
                            )}
                          </>
                        )}
                      </span>
                    </button>
                  );
                })()
              ) : (
                <button
                  type="button"
                  onClick={onCheckUpdate}
                  disabled={!isOnline || checkingUpdate || Boolean(updateDownload?.active)}
                  className="morph-tonal-btn flex min-h-[48px] w-full min-w-0 items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-center text-xs font-semibold leading-snug transition-all active:scale-[0.98] disabled:opacity-60"
                >
                  <RefreshCw className={`h-4 w-4 shrink-0 text-[var(--accent-text)] ${checkingUpdate ? 'animate-spin' : ''}`} />
                  <span>
                    {!isOnline
                      ? lang === 'tr'
                        ? 'Çevrimdışı — Güncelleme kontrolü kapalı'
                        : 'Offline — Update check unavailable'
                      : checkingUpdate
                        ? t('CheckingUpdates', lang)
                        : t('CheckUpdates', lang)}
                  </span>
                </button>
              )}
              </div>

              {/* In-App APK Download Progress Card */}
              {updateDownload && (updateDownload.active || updateDownload.phase === 'done') && (
                <div className="rounded-2xl border border-[var(--accent)]/45 bg-[var(--inset)] p-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span
                      title={updateDownload.fileName}
                      className="min-w-0 flex-1 truncate font-semibold text-[var(--ink)]"
                    >
                      {updateDownload.fileName}
                    </span>
                    <span className="font-mono-num shrink-0 whitespace-nowrap font-bold text-[var(--accent-text)]">
                      {updateDownload.totalBytes > 0
                        ? `${formatBytes(updateDownload.downloadedBytes)} / ${formatBytes(updateDownload.totalBytes)} · %${updateDownload.percent}`
                        : `%${updateDownload.percent}`}
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--surface)]">
                    <div
                      className="morph-accent-solid h-full rounded-full transition-all duration-150"
                      style={{width: `${Math.max(4, Math.min(100, updateDownload.percent))}%`}}
                    />
                  </div>
                </div>
              )}

              {/* Single clean version & status row (2s long-press opens Admin verification gate) */}
              <div
                onPointerDown={() => {
                  if (versionHoldTimerRef.current !== null) {
                    window.clearTimeout(versionHoldTimerRef.current);
                  }
                  versionHoldTimerRef.current = window.setTimeout(() => {
                    versionHoldTimerRef.current = null;
                    if (readSunsetLockoutState().lockedUntil > Date.now()) return;
                    if (prefs.hapticsEnabled !== false) {
                      try {
                        navigator.vibrate?.(18);
                      } catch {
                        // Ignore unsupported vibration
                      }
                    }
                    setExpPassInput('');
                    setExpPassError(false);
                    setExpPassVisible(false);
                    setExpGateOpen(true);
                  }, 2000);
                }}
                onPointerUp={() => {
                  if (versionHoldTimerRef.current !== null) {
                    window.clearTimeout(versionHoldTimerRef.current);
                    versionHoldTimerRef.current = null;
                  }
                }}
                onPointerLeave={() => {
                  if (versionHoldTimerRef.current !== null) {
                    window.clearTimeout(versionHoldTimerRef.current);
                    versionHoldTimerRef.current = null;
                  }
                }}
                onPointerCancel={() => {
                  if (versionHoldTimerRef.current !== null) {
                    window.clearTimeout(versionHoldTimerRef.current);
                    versionHoldTimerRef.current = null;
                  }
                }}
                className="flex min-h-[48px] w-full select-none flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-4 py-2 text-xs"
              >
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                  <GitBranch className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                  <span className="font-mono-num tabular-nums font-bold text-[var(--ink)]">
                    Morph {APP_VERSION}
                  </span>
                  <span aria-hidden="true" className="text-[var(--muted)]">
                    ·
                  </span>
                  <span className="text-[var(--muted)]">{channelLabel}</span>
                </div>

                <span
                  className={`shrink-0 text-xs font-semibold ${
                    updateInfo?.errorType
                      ? 'text-[var(--danger)]'
                      : 'text-[var(--accent-text)]'
                  }`}
                >
                  {!isOnline
                    ? lang === 'tr'
                      ? 'Çevrimdışı'
                      : 'Offline'
                    : updateInfo?.errorType === 'rate_limit'
                      ? lang === 'tr'
                        ? 'GitHub sınırı aşıldı (403)'
                        : 'GitHub rate limit (403)'
                      : updateInfo?.error
                        ? lang === 'tr'
                          ? 'Kontrol edilemedi'
                          : 'Check failed'
                        : updateInfo?.hasUpdate ? (
                          <>
                            {t('UpdateAvailable', lang)}
                            {updateInfo.releaseTag && (
                              <span className="font-mono-num whitespace-nowrap"> · {updateInfo.releaseTag}</span>
                            )}
                          </>
                        ) : (
                          t('UpToDateShort', lang)
                        )}
                </span>
              </div>

              {updateInfo?.error && (
                <p className="rounded-xl border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3 py-2 text-xs leading-relaxed text-[var(--ink)]">
                  {updateInfo.errorType === 'rate_limit'
                    ? lang === 'tr'
                      ? `GitHub API günlük istek sınırı aşıldı${updateInfo.retryAfterSec ? ` (~${Math.ceil(updateInfo.retryAfterSec / 60)} dk sonra yenilenir)` : ''}. Güncel uygulama paketini doğrudan GitHub Sürümler sayfasından indirebilirsin.`
                      : `GitHub API rate limit exceeded${updateInfo.retryAfterSec ? ` (resets in ~${Math.ceil(updateInfo.retryAfterSec / 60)} min)` : ''}. Download the latest release directly from GitHub Releases.`
                    : updateInfo.error}
                </p>
              )}

              {!isNativeApp() && <PWAInstallButton lang={lang} variant="card" />}

              <div className="grid grid-cols-2 gap-2">
                {(() => {
                  const apkDownloaded =
                    apkReadyOnDevice ||
                    updateDownload?.phase === 'done' ||
                    isUpdateApkDownloaded(updateInfo);
                  const isRateLimitedOrNoApk =
                    updateInfo?.errorType === 'rate_limit' || (!updateInfo?.apkDownloadUrl && Boolean(updateInfo?.error));
                  if (isRateLimitedOrNoApk && !apkDownloaded) {
                    return (
                      <a
                        href={`${GITHUB_REPO_URL}/releases/latest`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 py-2 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
                      >
                        <Download className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                        <span className="break-normal text-center leading-tight">
                          {lang === 'tr' ? 'Sürümlerden İndir' : 'Latest Releases'}
                        </span>
                      </a>
                    );
                  }
                  return (
                    <button
                      type="button"
                      onClick={onApplyUpdate}
                      disabled={(!isOnline && !apkDownloaded) || Boolean(updateDownload?.active)}
                      className="flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 py-2 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)] disabled:opacity-60"
                    >
                      {updateDownload?.active ? (
                        <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--accent-text)]" />
                      ) : apkDownloaded ? (
                        <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                      ) : (
                        <Download className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                      )}
                      <span className="min-w-0 break-normal text-center leading-tight">
                        {updateDownload?.active ? (
                          updateDownload.phase === 'installing' ? (
                            lang === 'tr' ? 'Açılıyor…' : 'Opening…'
                          ) : (
                            <span className="font-mono-num whitespace-nowrap">%{updateDownload.percent}</span>
                          )
                        ) : apkDownloaded ? (
                          t('InstallDownloadedApk', lang)
                        ) : (
                          t('DownloadApk', lang)
                        )}
                      </span>
                    </button>
                  );
                })()}
                <a
                  href={normalizeMorphRepoUrl(updateInfo?.repoUrl ?? GITHUB_REPO_URL)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 py-2 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                  <span className="break-normal text-center leading-tight">{t('OpenGithubRepo', lang)}</span>
                </a>
              </div>
            </div>
          </section>

          {/* Settings & Recipes JSON Backup / Restore Card */}
          <section
            data-setting-id="system-backup"
            className={`rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-3.5 sm:p-5 ${
              highlightedSettingId === 'system-backup' ? 'morph-search-highlight' : ''
            }`}
          >
            <input
              ref={backupFileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleImportSettingsBackup(e)}
              className="hidden"
            />

            <div className="flex items-start gap-2.5 sm:gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--accent)]">
                <Archive className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-[14px] sm:text-base font-bold leading-tight text-[var(--ink)] break-normal">
                  {lang === 'tr' ? 'Ayarlar & Tarifler Yedeği' : 'Settings & Recipes Backup'}
                </h2>
                <p className="mt-0.5 text-xs leading-snug text-[var(--muted)] break-normal">
                  {lang === 'tr'
                    ? 'Tema, düzen, otomasyon tarifleri ve klasör kurallarını tek JSON dosyasıyla yedekle veya yükle.'
                    : 'Export or restore theme, layout, automation recipes, and folder rules in a single JSON file.'}
                </p>
              </div>
            </div>

            <div
              role="group"
              aria-label={lang === 'tr' ? 'Yedeği indir, yükle veya sıfırla' : 'Export, restore or reset settings'}
              className="mt-3 grid w-full grid-cols-3 overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--inset)] divide-x divide-[var(--line)]"
            >
              <button
                type="button"
                onClick={() => {
                  setExpandedBackupAction(null);
                  void handleExportSettingsBackup();
                }}
                title={lang === 'tr' ? 'Yedeği İndir' : 'Export JSON'}
                aria-label={lang === 'tr' ? 'Yedeği İndir' : 'Export JSON'}
                className="flex min-h-[40px] items-center justify-center gap-1.5 px-2 text-[var(--ink)] transition-colors hover:bg-[var(--surface)]/70 active:scale-[0.99]"
              >
                <Download className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                <span className="whitespace-nowrap text-[11px] font-bold">
                  {lang === 'tr' ? 'İndir' : 'Export'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setExpandedBackupAction(null);
                  backupFileInputRef.current?.click();
                }}
                title={lang === 'tr' ? 'Yedekten Yükle' : 'Restore JSON'}
                aria-label={lang === 'tr' ? 'Yedekten Yükle' : 'Restore JSON'}
                className="flex min-h-[40px] items-center justify-center gap-1.5 px-2 text-[var(--ink)] transition-colors hover:bg-[var(--surface)]/70 active:scale-[0.99]"
              >
                <Upload className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                <span className="whitespace-nowrap text-[11px] font-bold">
                  {lang === 'tr' ? 'Yükle' : 'Import'}
                </span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setExpandedBackupAction((prev) => (prev === 'reset' ? null : 'reset'))
                }
                aria-expanded={expandedBackupAction === 'reset'}
                title={lang === 'tr' ? 'Ayarları Varsayılana Sıfırla' : 'Reset Settings to Defaults'}
                aria-label={lang === 'tr' ? 'Ayarları Varsayılana Sıfırla' : 'Reset Settings to Defaults'}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 px-2 text-[var(--danger)] transition-colors hover:bg-[var(--danger)]/18 active:scale-[0.99] ${
                  expandedBackupAction === 'reset' ? 'bg-[var(--danger)]/22' : 'bg-[var(--danger)]/10'
                }`}
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                <span className="whitespace-nowrap text-[11px] font-bold">
                  {lang === 'tr' ? 'Sıfırla' : 'Reset'}
                </span>
              </button>
            </div>

            {expandedBackupAction === 'reset' && (
              <div className="mt-2.5 flex items-center justify-between gap-2.5 rounded-2xl border border-[var(--danger)]/45 bg-[var(--danger)]/10 px-3.5 py-2.5">
                <span className="min-w-0 flex-1 text-xs font-semibold leading-snug text-[var(--ink)]">
                  {lang === 'tr'
                    ? 'Tüm uygulama ayarları varsayılan değerlere sıfırlansın mı? (Kitaplık ve projeler silinmez.)'
                    : 'Reset all app settings to defaults? (Library files and projects are kept.)'}
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setExpandedBackupAction(null)}
                    title={t('Cancel', lang)}
                    aria-label={t('Cancel', lang)}
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] transition-colors hover:bg-[var(--inset)] active:scale-95"
                  >
                    <X className="h-4 w-4 shrink-0" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onChangePrefs((prev) => ({
                        ...DEFAULT_PREFS,
                        lang: prev.lang,
                        devCloudEasterEggEnabled: prev.devCloudEasterEggEnabled,
                      }));
                      setExpandedBackupAction(null);
                      onShowToast?.(
                        lang === 'tr'
                          ? 'Ayarlar varsayılanlara sıfırlandı.'
                          : 'Settings reset to defaults.'
                      );
                    }}
                    title={lang === 'tr' ? 'Evet, Sıfırla' : 'Confirm Reset'}
                    aria-label={lang === 'tr' ? 'Evet, Sıfırla' : 'Confirm Reset'}
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--danger-btn,var(--danger))] bg-[var(--danger-btn,var(--danger))] text-[var(--danger-ink,#ffffff)] transition-opacity hover:opacity-90 active:scale-95"
                  >
                    <Check className="h-4 w-4 shrink-0" />
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Optional App Guide & FAQ (enabled via Settings -> Experimental -> Other #14) */}
          {Boolean(prefs.expSystemGuideFaq) && (
            <React.Suspense
              fallback={
                <div className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 text-xs text-[var(--muted)]">
                  {lang === 'tr' ? 'Uygulama Rehberi yükleniyor…' : 'Loading App Guide…'}
                </div>
              }
            >
              <SystemGuideFaqPanel lang={lang} />
            </React.Suspense>
          )}

          {/* Equal-Width Developer Card with permanent 8s Cloud Easter Egg */}
          <div
            data-setting-id="system-developer"
            onPointerDown={() => {
              if (!devCloudEasterEggEnabled) return;
              clearDevHoldTimer();
              suppressDevLinkRef.current = false;
              devHoldStartRef.current = Date.now();
              devRingTimerRef.current = window.setTimeout(() => {
                setIsHoldingDev(true);
              }, 300);
              devHoldTimerRef.current = window.setTimeout(() => {
                suppressDevLinkRef.current = true;
                setIsHoldingDev(false);
                setCloudBurstKey((k) => k + 1);
                setShowDevClouds(true);
                if (hapticsEnabled && typeof navigator !== 'undefined' && navigator.vibrate) {
                  try {
                    navigator.vibrate(30);
                  } catch {
                    // Ignore vibration block
                  }
                }
                if (devCloudHideTimerRef.current !== null) {
                  window.clearTimeout(devCloudHideTimerRef.current);
                }
                devCloudHideTimerRef.current = window.setTimeout(() => {
                  setShowDevClouds(false);
                }, 6800);
              }, 8_000);
            }}
            onPointerUp={() => {
              clearDevHoldTimer();
              if (Date.now() - devHoldStartRef.current >= 350) {
                suppressDevLinkRef.current = true;
                window.setTimeout(() => {
                  suppressDevLinkRef.current = false;
                }, 140);
              }
            }}
            onPointerCancel={() => {
              clearDevHoldTimer();
            }}
            onPointerLeave={() => {
              clearDevHoldTimer();
            }}
            className={`relative w-full rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-3.5 select-none sm:p-5 ${
              highlightedSettingId === 'system-developer' ? 'morph-search-highlight' : ''
            }`}
          >
            {isHoldingDev && (
              <div
                aria-hidden="true"
                className="morph-dev-hold-border pointer-events-none absolute -inset-[1px] rounded-3xl"
              />
            )}

            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-b from-[#2AABEE] to-[#229ED9] text-white shadow-sm"
                  aria-hidden="true"
                >
                  <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current">
                    <path d="M20.665 3.717l-17.73 6.837c-1.21.486-1.203 1.161-.222 1.462l4.552 1.42 10.532-6.645c.498-.303.953-.14.579.192l-8.533 7.701h-.002l.002.001-.314 4.692c.46 0 .663-.211.921-.46l2.211-2.15 4.599 3.397c.848.467 1.457.227 1.668-.785l3.019-14.228c.309-1.239-.473-1.8-1.282-1.434z" />
                  </svg>
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold leading-snug text-[var(--ink)]">
                    {t('DeveloperLabel', lang)}
                  </p>
                  <p className="mt-0.5 text-xs leading-snug text-[var(--muted)]">
                    {t('DeveloperTelegramSub', lang)}
                  </p>
                </div>
              </div>

              <a
                href="https://t.me/ucanbizon"
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  if (suppressDevLinkRef.current) e.preventDefault();
                }}
                className="flex min-h-[36px] shrink-0 items-center px-1 text-xs font-bold text-sky-700 dark:text-[#2AABEE] hover:underline whitespace-nowrap"
              >
                <span>@ucanbizon</span>
              </a>
            </div>
          </div>
        </div>
      )}
      </div>

      {/* Compact Aesthetic Experimental Access Popup (triggered by 7 taps on Permissions shield) */}
      {expGateOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="morph-exp-gate-title"
          onClick={() => {
            setExpGateOpen(false);
            setExpPassInput('');
            setExpPassError(false);
          }}
          className="fixed inset-0 z-[80] flex items-center justify-center overflow-hidden overscroll-contain bg-black/60 p-4 px-safe backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[90%] w-full max-w-[310px] overflow-y-auto overscroll-contain rounded-[26px] border border-[var(--line)] bg-[var(--surface)] p-5 shadow-[0_24px_64px_rgba(0,0,0,0.55)]"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-14 left-1/2 h-28 w-44 -translate-x-1/2 rounded-full bg-[var(--accent)]/20 blur-2xl"
            />

            <button
              type="button"
              onClick={() => {
                setExpGateOpen(false);
                setExpPassInput('');
                setExpPassError(false);
              }}
              aria-label={lang === 'tr' ? 'Kapat' : 'Close'}
              className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-xl text-[var(--muted)] transition-colors hover:bg-[var(--inset)] hover:text-[var(--ink)]"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="relative flex flex-col items-center text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--accent)]/35 bg-[var(--accent)]/12 text-[var(--accent)] shadow-sm">
                <FlaskConical className="h-5 w-5" />
              </div>

              <h3
                id="morph-exp-gate-title"
                className="mt-3 text-[15px] font-bold tracking-tight text-[var(--ink)]"
              >
                {lang === 'tr' ? 'Deneysel Erişim' : 'Experimental Access'}
              </h3>
              <p className="mt-1 text-xs text-[var(--muted)]">
                {lang === 'tr'
                  ? 'Sekmeyi açmak için gizli anahtarı gir.'
                  : 'Enter the secret key to reveal the tab.'}
              </p>

              <form onSubmit={handleExpUnlockSubmit} className="mt-4 w-full space-y-2.5">
                <div className="relative">
                  <Lock
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]"
                  />
                  <input
                    ref={expGateInputRef}
                    type={expPassVisible ? 'text' : 'password'}
                    value={expPassInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setExpPassInput(val);
                      if (expPassError) setExpPassError(false);
                    }}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder={lang === 'tr' ? 'Anahtar kelime' : 'Passphrase'}
                    aria-label={lang === 'tr' ? 'Deneysel sekme şifresi' : 'Experimental tab password'}
                    className={`h-11 w-full rounded-2xl border bg-[var(--inset)] pl-9 pr-10 text-base font-semibold text-[var(--ink)] placeholder:text-sm placeholder:text-[var(--muted)] focus:outline-none transition-colors ${
                      expPassError
                        ? 'border-red-500/80 focus:border-red-500'
                        : 'border-[var(--line)] focus:border-[var(--accent)]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setExpPassVisible((v) => !v)}
                    aria-label={
                      expPassVisible
                        ? lang === 'tr'
                          ? 'Şifreyi gizle'
                          : 'Hide password'
                        : lang === 'tr'
                          ? 'Şifreyi göster'
                          : 'Show password'
                    }
                    className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xl text-[var(--muted)] transition-colors hover:text-[var(--ink)]"
                  >
                    {expPassVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>

                {expPassError && (
                  <p className="text-left text-[11px] font-semibold text-[var(--danger)]">
                    {lang === 'tr'
                      ? `Anahtar hatalı${expPassFailCount > 0 ? ` (${expPassFailCount}/5)` : ''}, tekrar dene.`
                      : `Incorrect key${expPassFailCount > 0 ? ` (${expPassFailCount}/5)` : ''}, try again.`}
                  </p>
                )}

                <button
                  type="submit"
                  className="morph-accent-solid flex h-10 w-full items-center justify-center gap-1.5 rounded-2xl border border-[var(--accent)]/60 text-xs font-bold shadow-sm transition-transform active:scale-[0.98]"
                >
                  <span>{lang === 'tr' ? 'Aç' : 'Unlock'}</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Stage 2 Admin Verification Modal (070420 -> secondary key -> direct AdminPanel unlock) */}
      <AdminSunsetVaultModal
        open={sunsetVaultOpen}
        lang={lang}
        onClose={() => setSunsetVaultOpen(false)}
        onReturnToFirstGate={() => {
          setSunsetVaultOpen(false);
          setExpPassInput('');
          setExpPassError(false);
          setExpPassVisible(false);
          setExpGateOpen(true);
        }}
        onUnlocked={() => {
          setSunsetVaultOpen(false);
          setExpPassFailCount(0);
          openAdminPanelFromGate();
        }}
        onShowToast={onShowToast}
      />

      {/* Live Radial Wheel Preview (triggered by holding any Açılır Çark Tasarımı tile) */}
      {liveWheelPreviewStyle && (() => {
        const meta =
          WHEEL_MENU_STYLES.find((m) => m.id === liveWheelPreviewStyle) ?? WHEEL_MENU_STYLES[0];
        const previewStyleTitle = lang === 'tr' ? meta.titleTr : meta.titleEn;
        const sampleActions: WheelActionItem[] = [
          {id: 'studio', label: t('Studio', lang), icon: Sparkles},
          {id: 'library', label: t('Library', lang), icon: FolderOpen},
          {id: 'server', label: t('WheelCloud', lang), icon: Cloud},
          {id: 'image', label: t('MainWheelImagePro', lang), icon: ImageIcon},
          {id: 'doc', label: t('MainWheelDocViewer', lang), icon: FileText},
          {id: 'video', label: t('MainWheelVideoEditor', lang), icon: Film},
          ...(liveWheelPreviewStyle === 'eightgen'
            ? [
                {id: 'audio', label: t('MainWheelAudioStudio', lang), icon: Music},
                {id: 'zip', label: t('MainWheelPdfArchive', lang), icon: Archive},
              ]
            : liveWheelPreviewStyle === 'cyber_hex'
              ? [{id: 'audio', label: t('MainWheelAudioStudio', lang), icon: Music}]
              : []),
        ];
        const applyPreviewStyle = () => {
          const picked = liveWheelPreviewStyle;
          onChangePrefs((p) => ({
            ...p,
            wheelMenuStyle: picked,
            wheelConfig: p.wheelConfig
              ? {
                  ...p.wheelConfig,
                  styleConvert: undefined,
                  styleTools: undefined,
                  styleActions: undefined,
                  styleMain: undefined,
                }
              : undefined,
          }));
          setLiveWheelPreviewStyle(null);
          onShowToast?.(
            lang === 'tr'
              ? `${previewStyleTitle} tasarımı uygulandı`
              : `${previewStyleTitle} design applied`
          );
        };
        return (
          <WheelMenu
            open={true}
            title={`${previewStyleTitle} · ${lang === 'tr' ? 'Canlı Önizleme' : 'Live Preview'}`}
            actions={sampleActions}
            lang={lang}
            menuStyle={liveWheelPreviewStyle}
            onDismiss={() => setLiveWheelPreviewStyle(null)}
            onSelect={applyPreviewStyle}
          />
        );
      })()}

      {/* Top countdown toast for last 3 taps on Permissions shield (Ş5: never overlaps bottom bars) */}
      {shieldCountdownToast && (
        <div
          role="status"
          aria-live="polite"
          className="morph-android-toast pointer-events-none fixed top-[calc(var(--morph-safe-top)+3.75rem)] left-1/2 z-[95] w-max max-w-[min(90vw,22rem)] rounded-full border border-[var(--line)] bg-[var(--surface)]/95 px-4 py-2.5 text-center text-xs font-medium tracking-[0.01em] text-[var(--ink)] shadow-xl backdrop-blur-md"
        >
          {shieldCountdownToast}
        </div>
      )}

      {/* Full-viewport drifting wispy cloud H ♥ S easter egg */}
      {devCloudEasterEggEnabled && showDevClouds && (
        <div
          key={cloudBurstKey}
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--morph-safe-bottom)+5.5rem)] z-[120] flex items-center justify-center gap-6 overflow-visible"
        >
          {/* Wispy Cloud-Formed H */}
          <div
            className="morph-cloud-drift-h relative h-24 w-24"
            style={{animationDelay: '0ms'}}
          >
            <svg viewBox="0 0 100 100" className="h-full w-full overflow-visible">
              <defs>
                <filter id="morph-wisp-h" x="-30%" y="-30%" width="160%" height="160%">
                  <feTurbulence type="fractalNoise" baseFrequency="0.075" numOctaves="3" seed="7" result="noise" />
                  <feDisplacementMap in="SourceGraphic" in2="noise" scale="7" xChannelSelector="R" yChannelSelector="G" result="wisped" />
                  <feGaussianBlur in="wisped" stdDeviation="2.1" />
                </filter>
              </defs>
              <g filter="url(#morph-wisp-h)" fill={isDark ? 'rgba(255,255,255,0.72)' : 'rgba(148,163,184,0.72)'}>
                <circle cx="29" cy="22" r="8.5" />
                <circle cx="27" cy="35" r="9.5" />
                <circle cx="30" cy="49" r="9.5" />
                <circle cx="27" cy="63" r="9.5" />
                <circle cx="29" cy="77" r="8.5" />
                <circle cx="40" cy="50" r="8.2" />
                <circle cx="50" cy="49" r="8.8" />
                <circle cx="60" cy="50" r="8.2" />
                <circle cx="71" cy="22" r="8.5" />
                <circle cx="73" cy="35" r="9.5" />
                <circle cx="70" cy="49" r="9.5" />
                <circle cx="73" cy="63" r="9.5" />
                <circle cx="71" cy="77" r="8.5" />
              </g>
            </svg>
          </div>

          {/* Wispy Cloud-Formed Heart */}
          <div
            className="morph-cloud-drift-heart relative h-24 w-24"
            style={{animationDelay: '220ms'}}
          >
            <svg viewBox="0 0 100 100" className="h-full w-full overflow-visible">
              <defs>
                <filter id="morph-wisp-heart" x="-25%" y="-25%" width="150%" height="150%">
                  <feTurbulence type="fractalNoise" baseFrequency="0.085" numOctaves="3" seed="11" result="noise" />
                  <feDisplacementMap in="SourceGraphic" in2="noise" scale="3.8" xChannelSelector="R" yChannelSelector="G" result="wisped" />
                  <feGaussianBlur in="wisped" stdDeviation="1.35" />
                </filter>
              </defs>
              <g filter="url(#morph-wisp-heart)" fill={isDark ? 'rgba(255,255,255,0.72)' : 'rgba(148,163,184,0.72)'}>
                <path d="M 50 84 C 31 70, 14 55, 14 37 C 14 23, 25 14, 37 14 C 44.5 14, 48.2 18.5, 50 24 C 51.8 18.5, 55.5 14, 63 14 C 75 14, 86 23, 86 37 C 86 55, 69 70, 50 84 Z" />
                <circle cx="28" cy="21" r="7.5" />
                <circle cx="38" cy="18" r="6.5" />
                <circle cx="19" cy="31" r="7.5" />
                <circle cx="18" cy="43" r="6.5" />
                <circle cx="72" cy="21" r="7.5" />
                <circle cx="62" cy="18" r="6.5" />
                <circle cx="81" cy="31" r="7.5" />
                <circle cx="82" cy="43" r="6.5" />
                <circle cx="29" cy="60" r="6.2" />
                <circle cx="71" cy="60" r="6.2" />
              </g>
            </svg>
          </div>

          {/* Wispy Cloud-Formed S */}
          <div
            className="morph-cloud-drift-s relative h-24 w-24"
            style={{animationDelay: '420ms'}}
          >
            <svg viewBox="0 0 100 100" className="h-full w-full overflow-visible">
              <defs>
                <filter id="morph-wisp-s" x="-30%" y="-30%" width="160%" height="160%">
                  <feTurbulence type="fractalNoise" baseFrequency="0.075" numOctaves="3" seed="14" result="noise" />
                  <feDisplacementMap in="SourceGraphic" in2="noise" scale="7" xChannelSelector="R" yChannelSelector="G" result="wisped" />
                  <feGaussianBlur in="wisped" stdDeviation="2.1" />
                </filter>
              </defs>
              <g filter="url(#morph-wisp-s)" fill={isDark ? 'rgba(255,255,255,0.72)' : 'rgba(148,163,184,0.72)'}>
                <circle cx="65" cy="25" r="8.2" />
                <circle cx="52" cy="21" r="9" />
                <circle cx="38" cy="24" r="8.5" />
                <circle cx="32" cy="35" r="8.8" />
                <circle cx="40" cy="46" r="8.5" />
                <circle cx="52" cy="50" r="9" />
                <circle cx="64" cy="55" r="8.5" />
                <circle cx="68" cy="67" r="8.8" />
                <circle cx="60" cy="77" r="8.8" />
                <circle cx="46" cy="79" r="9" />
                <circle cx="34" cy="74" r="8" />
              </g>
            </svg>
          </div>
        </div>
      )}
    </div>
  );
};
