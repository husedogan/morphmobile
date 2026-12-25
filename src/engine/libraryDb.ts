import {Directory, Filesystem} from '@capacitor/filesystem';
import {
  DEFAULT_MAIN_WHEEL_ITEMS,
  DEFAULT_WHEEL_CONFIG,
  ExportItem,
  Prefs,
  WheelConfigPrefs,
  normalizeExpTimelineWaveformStyle,
  normalizeWheelMenuStyle,
} from '../data/models';
import {
  MorphEnginesNative,
  type NativeMorphDiskFile,
  type NativeMorphDiskListResult,
} from './morphEnginesBridge';
import {isNativeApp} from './nativeBridge';
import {openVersionedDb} from './openVersionedDb';

const PREFS_KEY = 'morph_studio_prefs_v1';
const DB_NAME = 'morph_studio_db';
const DB_VERSION = 2;
const STORE_EXPORTS = 'exports';
const STORE_ITEM_META = 'item_meta';
const STORE_ALBUMS = 'albums';
const STORE_READER_STATE = 'reader_state';
const AUTO_CLEAN_LAST_RUN_KEY = 'morph_last_autoclean_at_v1';

type LibraryChangeListener = () => void;
const libraryListeners = new Set<LibraryChangeListener>();

export function subscribeLibraryChanges(listener: LibraryChangeListener): () => void {
  libraryListeners.add(listener);
  return () => {
    libraryListeners.delete(listener);
  };
}

function notifyLibraryChanged(): void {
  for (const listener of libraryListeners) {
    try {
      listener();
    } catch {
      // Ignore subscriber errors
    }
  }
}

export const DEFAULT_PREFS: Prefs = {
  theme: 'system',
  preset: 'crimson',
  lang: 'tr',
  screenOrientationLock: 'auto',
  serverUrl: '',
  serverToken: '',
  showQuickWheel: true,
  mainWheelItems: DEFAULT_MAIN_WHEEL_ITEMS,
  wheelSide: 'right',
  wheelIconStyle: 'wheel',
  wheelInnerStyle: 'auto',
  wheelMenuStyle: 'classic',
  devCloudEasterEggEnabled: true,
  devOledBlack: false,
  devCustomAccent: null,
  devCustomAccentEnd: null,
  devCustomPaper: null,
  devCustomSurface: null,
  devCustomInk: null,
  devCustomLine: null,
  devFontFamily: 'default',
  devGlobalFontScale: 100,
  devLetterSpacing: 0,
  devGlobalRadius: null,
  devGlassBlur: null,
  devAnimationSpeed: 1,
  devGlobalHueRotate: 0,
  devPerfHud: false,
  devLayoutWireframe: false,
  devTouchHitboxOverlay: false,
  devPixelGrid: false,
  devCrtScanlines: false,
  devRtlMirror: false,
  devColorVisionMode: 'none',
  devCustomCss: '',
  devJobTechnicalMode: false,
  devHideStudioWorkspaceLabel: false,
  devHideStudioHeroTitle: false,
  devHideStudioHeroSubtitle: false,
  downloadEngine: 'builtin',
  downloadWifiOnly: false,
  cellularLimitMb: 150,
  preferredVideoQuality: '720p',
  autoFallbackEngine: true,
  concurrentFragments: 4,
  cobaltUrl: '',
  cobaltApiKey: '',
  wheelConfig: DEFAULT_WHEEL_CONFIG,
  veSmartInspectorPreview: false,
  timelineAudioLayoutEnabled: false,
  timelineAudioLayoutMode: 'classic',
  timelineWaveformStyleEnabled: false,
  timelineWaveformStyle: 'bars',
  jobFloatingDefault: false,
  jobDetailedMetrics: false,
  jobDetailLevel: 'standard',
  dlRecommendedEngineGlow: true,
  dlRateLimitKbps: 0,
  ytDlpUpdateChannel: 'stable',
  dlAutoSubFolder: false,
  dlFilenameTemplate: '%(title).80B.%(ext)s',
  dlPoToken: '',
  dlProxyUrl: '',
  dlForceH264: false,
  dlSkipDuplicates: true,
  dlScheduleChargeWifiOnly: false,
  dlScheduleStart: '',
  dlScheduleEnd: '',
  dlSiteHeaders: '',
  defaultFilenameTemplate: '{name}_{tool}',
  autoStripExifOnExport: false,
  libraryAutoCleanDays: 0,
  trashRetentionDays: 14,
  defaultOcrLang: 'tur+eng',
  qrDefaultEcc: 'M',
  veDefaultBitrateMbps: 0,
  veEncoderPreset: 'ultrafast',
  veLoudnormEnabled: false,
  veHardwareEncodeEnabled: false,
  studioDiscoveryDismissed: false,
  proShowStudioSuitesBar: false,
  proShowPinnedRecentStrip: false,
  proShowResultChainBar: false,
  proShowClipboardBanner: false,
  expSystemGuideFaq: false,
  expLocalAiModels: false,
  expDlChecksumVerifier: false,
  expDlEmptyQualityStyle: 'change',
  expMotionTrackPriority: 'pip_first',
  expSnifferPrivacyDrawer: false,
  expDualSubtitleMerger: false,
  expDeepMetadataInspector: false,
  expSecurityShieldBadges: false,
  expGlobalSearch: false,
  veUtilityDockAlign: 'right',
  expDlSmartDetect: true,
  expDlQualitySheet: true,
  expDlErrorAdvisor: true,
  expJobFloatingDefault: false,
  expSettingsSearch: true,
  expJobDetailedMetrics: false,
  expJobDetailLevel: 'standard',
  expVeSmartInspectorPreview: false,
  expTimelineAudioLayoutEnabled: false,
  expTimelineAudioLayoutMode: 'classic',
  expTimelineWaveformStyleEnabled: false,
  expTimelineWaveformStyle: 'bars',
  expDlRecommendedEngineGlow: true,
  expProDownloader: false,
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
};

const ACCIDENTAL_8_SLICE_DEFAULT = [
  'nav:studio',
  'nav:library',
  'nav:server',
  'nav:settings',
  'open:web',
  'open:video_editor',
  'pick:files',
  'pick:photos',
];

export function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<Prefs> & {
      enginesDefaultV2?: boolean;
      studioLayoutDefaultOffV1?: boolean;
      resultChainDefaultOffV1?: boolean;
      jobFloatingDefaultOffV1?: boolean;
      veHardwareEncodeDefaultOffV1?: boolean;
      dlRecommendedGlowDefaultOnV1?: boolean;
      themeDefaultCrimsonV1?: boolean;
    };
    const veHardwareEncodeEnabled = parsed.veHardwareEncodeDefaultOffV1
      ? Boolean(parsed.veHardwareEncodeEnabled)
      : false;
    // Tek seferlik varsayılan tema geçişi: eski varsayılan 'midnight' → 'crimson'.
    // Başka tema seçmiş kullanıcıların seçimi korunur.
    const presetMigrated = Boolean(parsed.themeDefaultCrimsonV1);
    const preset =
      !presetMigrated && (!parsed.preset || parsed.preset === 'midnight')
        ? 'crimson'
        : parsed.preset || 'crimson';
    const studioMigrated = Boolean(parsed.studioLayoutDefaultOffV1);
    const proShowStudioSuitesBar = studioMigrated ? Boolean(parsed.proShowStudioSuitesBar) : false;
    const proShowPinnedRecentStrip = studioMigrated
      ? Boolean(parsed.proShowPinnedRecentStrip)
      : false;
    const resultChainMigrated = Boolean(parsed.resultChainDefaultOffV1);
    const proShowResultChainBar = resultChainMigrated
      ? Boolean(parsed.proShowResultChainBar)
      : false;
    const veUtilityDockAlign: 'left' | 'center' | 'right' =
      parsed.veUtilityDockAlign === 'left' ||
      parsed.veUtilityDockAlign === 'center' ||
      parsed.veUtilityDockAlign === 'right'
        ? parsed.veUtilityDockAlign
        : 'right';
    const proShowClipboardBanner = studioMigrated ? Boolean(parsed.proShowClipboardBanner) : false;
    const jobFloatingDefault =
      typeof parsed.expJobFloatingDefault === 'boolean'
        ? parsed.expJobFloatingDefault
        : typeof parsed.jobFloatingDefault === 'boolean'
          ? parsed.jobFloatingDefault
          : false;
    const jobDetailedMetrics =
      typeof parsed.expJobDetailedMetrics === 'boolean'
        ? parsed.expJobDetailedMetrics
        : Boolean(parsed.jobDetailedMetrics);
    const jobDetailLevel = parsed.expJobDetailLevel ?? parsed.jobDetailLevel ?? 'standard';
    const veSmartInspectorPreview =
      typeof parsed.expVeSmartInspectorPreview === 'boolean'
        ? parsed.expVeSmartInspectorPreview
        : Boolean(parsed.veSmartInspectorPreview);
    const timelineAudioLayoutEnabled =
      typeof parsed.expTimelineAudioLayoutEnabled === 'boolean'
        ? parsed.expTimelineAudioLayoutEnabled
        : Boolean(parsed.timelineAudioLayoutEnabled);
    const timelineAudioLayoutMode =
      parsed.expTimelineAudioLayoutMode ?? parsed.timelineAudioLayoutMode ?? 'classic';
    const timelineWaveformStyleEnabled =
      typeof parsed.expTimelineWaveformStyleEnabled === 'boolean'
        ? parsed.expTimelineWaveformStyleEnabled
        : Boolean(parsed.timelineWaveformStyleEnabled);
    const timelineWaveformStyle = normalizeExpTimelineWaveformStyle(
      parsed.expTimelineWaveformStyle ?? parsed.timelineWaveformStyle ?? 'bars'
    );
    const dlRecommendedEngineGlow = parsed.dlRecommendedGlowDefaultOnV1
      ? typeof parsed.expDlRecommendedEngineGlow === 'boolean'
        ? parsed.expDlRecommendedEngineGlow
        : typeof parsed.dlRecommendedEngineGlow === 'boolean'
          ? parsed.dlRecommendedEngineGlow
          : true
      : true;
    const expJobFloatingDefault = jobFloatingDefault;
    const expSettingsSearch = parsed.expSettingsSearch !== false;
    const isAccidental8 =
      Array.isArray(parsed.mainWheelItems) &&
      parsed.mainWheelItems.length === ACCIDENTAL_8_SLICE_DEFAULT.length &&
      parsed.mainWheelItems.every((id, idx) => id === ACCIDENTAL_8_SLICE_DEFAULT[idx]);
    const mainWheelItems =
      Array.isArray(parsed.mainWheelItems) && parsed.mainWheelItems.length > 0 && !isAccidental8
        ? parsed.mainWheelItems
        : DEFAULT_MAIN_WHEEL_ITEMS;
    const rawWc: Partial<WheelConfigPrefs> = parsed.wheelConfig ?? {};
    const legacyMode = rawWc.mode ?? DEFAULT_WHEEL_CONFIG.mode;
    const normGlobalStyle = normalizeWheelMenuStyle(parsed.wheelMenuStyle);
    const normStyleConvert = rawWc.styleConvert ? normalizeWheelMenuStyle(rawWc.styleConvert) : null;
    const normStyleTools = rawWc.styleTools ? normalizeWheelMenuStyle(rawWc.styleTools) : null;
    const normStyleActions = rawWc.styleActions ? normalizeWheelMenuStyle(rawWc.styleActions) : null;
    const normStyleMain = rawWc.styleMain ? normalizeWheelMenuStyle(rawWc.styleMain) : null;
    const anyAuraMigrated =
      normGlobalStyle.migratedFromAura ||
      Boolean(normStyleConvert?.migratedFromAura) ||
      Boolean(normStyleTools?.migratedFromAura) ||
      Boolean(normStyleActions?.migratedFromAura) ||
      Boolean(normStyleMain?.migratedFromAura);
    if (anyAuraMigrated) {
      try {
        if (!localStorage.getItem('morph_aura_migrated_shown_v1331')) {
          localStorage.setItem('morph_aura_migrated_pending_v1331', '1');
        }
      } catch {
        // Ignore storage restrictions
      }
    }
    return {
      ...DEFAULT_PREFS,
      ...parsed,
      wheelMenuStyle: normGlobalStyle.style,
      showQuickWheel: parsed.showQuickWheel !== false,
      devCloudEasterEggEnabled: parsed.devCloudEasterEggEnabled !== false,
      mainWheelItems,
      proShowStudioSuitesBar,
      proShowPinnedRecentStrip,
      proShowResultChainBar,
      proShowClipboardBanner,
      veUtilityDockAlign,
      veHardwareEncodeEnabled,
      preset,
      jobFloatingDefault,
      jobDetailedMetrics,
      jobDetailLevel,
      veSmartInspectorPreview,
      timelineAudioLayoutEnabled,
      timelineAudioLayoutMode,
      timelineWaveformStyleEnabled,
      timelineWaveformStyle,
      dlRecommendedEngineGlow,
      expJobFloatingDefault,
      expJobDetailedMetrics: jobDetailedMetrics,
      expJobDetailLevel: jobDetailLevel,
      expVeSmartInspectorPreview: veSmartInspectorPreview,
      expTimelineAudioLayoutEnabled: timelineAudioLayoutEnabled,
      expTimelineAudioLayoutMode: timelineAudioLayoutMode,
      expTimelineWaveformStyleEnabled: timelineWaveformStyleEnabled,
      expTimelineWaveformStyle: timelineWaveformStyle,
      expDlRecommendedEngineGlow: dlRecommendedEngineGlow,
      expSettingsSearch,
      wheelConfig: {
        ...DEFAULT_WHEEL_CONFIG,
        ...rawWc,
        mode: legacyMode,
        modeConvert: rawWc.modeConvert ?? legacyMode,
        modeTools: rawWc.modeTools ?? legacyMode,
        modeActions: rawWc.modeActions ?? legacyMode,
        styleConvert: normStyleConvert?.style,
        styleTools: normStyleTools?.style,
        styleActions: normStyleActions?.style,
        styleMain: normStyleMain?.style,
      },
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePrefs(prefs: Prefs): void {
  try {
    // Keep paired legacy/exp preference aliases strictly synchronized so updates and restarts
    // never overwrite active user choices with stale defaults.
    const syncedJobFloatingDefault =
      typeof prefs.expJobFloatingDefault === 'boolean'
        ? prefs.expJobFloatingDefault
        : Boolean(prefs.jobFloatingDefault);
    const syncedJobDetailedMetrics =
      typeof prefs.expJobDetailedMetrics === 'boolean'
        ? prefs.expJobDetailedMetrics
        : Boolean(prefs.jobDetailedMetrics);
    const syncedJobDetailLevel = prefs.expJobDetailLevel ?? prefs.jobDetailLevel ?? 'standard';
    const syncedVeSmartInspectorPreview =
      typeof prefs.expVeSmartInspectorPreview === 'boolean'
        ? prefs.expVeSmartInspectorPreview
        : Boolean(prefs.veSmartInspectorPreview);
    const syncedTimelineAudioLayoutEnabled =
      typeof prefs.expTimelineAudioLayoutEnabled === 'boolean'
        ? prefs.expTimelineAudioLayoutEnabled
        : Boolean(prefs.timelineAudioLayoutEnabled);
    const syncedTimelineAudioLayoutMode =
      prefs.expTimelineAudioLayoutMode ?? prefs.timelineAudioLayoutMode ?? 'classic';
    const syncedTimelineWaveformStyleEnabled =
      typeof prefs.expTimelineWaveformStyleEnabled === 'boolean'
        ? prefs.expTimelineWaveformStyleEnabled
        : Boolean(prefs.timelineWaveformStyleEnabled);
    const syncedTimelineWaveformStyle = normalizeExpTimelineWaveformStyle(
      prefs.expTimelineWaveformStyle ?? prefs.timelineWaveformStyle ?? 'bars'
    );
    const syncedDlRecommendedEngineGlow =
      typeof prefs.expDlRecommendedEngineGlow === 'boolean'
        ? prefs.expDlRecommendedEngineGlow
        : typeof prefs.dlRecommendedEngineGlow === 'boolean'
          ? prefs.dlRecommendedEngineGlow
          : true;

    localStorage.setItem(
      PREFS_KEY,
      JSON.stringify({
        ...prefs,
        jobFloatingDefault: syncedJobFloatingDefault,
        expJobFloatingDefault: syncedJobFloatingDefault,
        jobDetailedMetrics: syncedJobDetailedMetrics,
        expJobDetailedMetrics: syncedJobDetailedMetrics,
        jobDetailLevel: syncedJobDetailLevel,
        expJobDetailLevel: syncedJobDetailLevel,
        veSmartInspectorPreview: syncedVeSmartInspectorPreview,
        expVeSmartInspectorPreview: syncedVeSmartInspectorPreview,
        timelineAudioLayoutEnabled: syncedTimelineAudioLayoutEnabled,
        expTimelineAudioLayoutEnabled: syncedTimelineAudioLayoutEnabled,
        timelineAudioLayoutMode: syncedTimelineAudioLayoutMode,
        expTimelineAudioLayoutMode: syncedTimelineAudioLayoutMode,
        timelineWaveformStyleEnabled: syncedTimelineWaveformStyleEnabled,
        expTimelineWaveformStyleEnabled: syncedTimelineWaveformStyleEnabled,
        timelineWaveformStyle: syncedTimelineWaveformStyle,
        expTimelineWaveformStyle: syncedTimelineWaveformStyle,
        dlRecommendedEngineGlow: syncedDlRecommendedEngineGlow,
        expDlRecommendedEngineGlow: syncedDlRecommendedEngineGlow,
        enginesDefaultV2: true,
        studioLayoutDefaultOffV1: true,
        resultChainDefaultOffV1: true,
        jobFloatingDefaultOffV1: true,
        veHardwareEncodeDefaultOffV1: true,
        dlRecommendedGlowDefaultOnV1: true,
        themeDefaultCrimsonV1: true,
      })
    );
  } catch {
    // Ignore quota errors
  }
}

function openDb(): Promise<IDBDatabase> {
  return openVersionedDb(DB_NAME, DB_VERSION, {
    0: (db) => {
      if (!db.objectStoreNames.contains(STORE_EXPORTS)) {
        db.createObjectStore(STORE_EXPORTS, {keyPath: 'id'});
      }
    },
    1: (db) => {
      if (!db.objectStoreNames.contains(STORE_ITEM_META)) {
        db.createObjectStore(STORE_ITEM_META, {keyPath: 'id'});
      }
      if (!db.objectStoreNames.contains(STORE_ALBUMS)) {
        db.createObjectStore(STORE_ALBUMS, {keyPath: 'id'});
      }
      if (!db.objectStoreNames.contains(STORE_READER_STATE)) {
        db.createObjectStore(STORE_READER_STATE, {keyPath: 'key'});
      }
    },
  });
}

async function withDb<T>(fn: (db: IDBDatabase) => Promise<T>): Promise<T> {
  const db = await openDb();
  try {
    return await fn(db);
  } finally {
    try {
      db.close();
    } catch {
      // Ignore close errors
    }
  }
}

const MAX_IDB_BLOB_BYTES = 100 * 1024 * 1024; // Avoid choking mobile WebView IndexedDB on multi-hour videos

interface StoredExportRecord {
  id: string;
  name: string;
  mime: string;
  size: number;
  createdAt: number;
  tool: string;
  blob: Blob;
  nativeUri?: string;
  nativePath?: string;
  nativeDirectory?: string;
  starred?: boolean;
  deletedAt?: number;
  tags?: string[];
}

const previewUrlCache = new Map<string, {signature: string; url: string}>();

function safeRevokeObjectUrl(url: string): void {
  try {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(url);
    }
  } catch {
    // Ignore revoke errors in non-browser/test environments
  }
}

export function revokeCachedPreviewUrl(id: string): void {
  const cached = previewUrlCache.get(id);
  if (cached) {
    safeRevokeObjectUrl(cached.url);
    previewUrlCache.delete(id);
  }
}

export function clearPreviewUrlCache(): void {
  for (const entry of previewUrlCache.values()) {
    safeRevokeObjectUrl(entry.url);
  }
  previewUrlCache.clear();
}

function getOrCreateCachedPreviewUrl(rec: StoredExportRecord): string | undefined {
  if (!rec.mime.startsWith('image/') || !rec.blob || rec.blob.size <= 0) {
    revokeCachedPreviewUrl(rec.id);
    return undefined;
  }
  const signature = `${rec.size}:${rec.createdAt}:${rec.mime}:${rec.blob.size}`;
  const existing = previewUrlCache.get(rec.id);
  if (existing && existing.signature === signature) {
    return existing.url;
  }
  if (existing) {
    safeRevokeObjectUrl(existing.url);
  }
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return undefined;
  }
  try {
    const url = URL.createObjectURL(rec.blob);
    previewUrlCache.set(rec.id, {signature, url});
    return url;
  } catch {
    return undefined;
  }
}

export async function loadLibraryItems(
  includeTrashed = false,
  options?: {skipPreviewUrl?: boolean}
): Promise<ExportItem[]> {
  try {
    return await withDb(async (db) => {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_EXPORTS, 'readonly');
        const store = tx.objectStore(STORE_EXPORTS);
        const req = store.getAll();
        req.onsuccess = () => {
          const allRows = (req.result as StoredExportRecord[]) || [];
          const activeRows = allRows
            .filter((r) => !r.deletedAt)
            .sort((a, b) => b.createdAt - a.createdAt)
            .slice(0, 200);
          // O-12: Never let the 200-item active display cap hide or truncate Trash Bin items.
          const trashedRows = includeTrashed
            ? allRows
                .filter((r) => typeof r.deletedAt === 'number' && r.deletedAt > 0)
                .sort((a, b) => b.createdAt - a.createdAt)
            : [];
          const rows = includeTrashed
            ? [...activeRows, ...trashedRows].sort((a, b) => b.createdAt - a.createdAt)
            : activeRows;

          // D-9: Prune cached blob URLs for records that no longer exist in IndexedDB.
          const allRowIds = new Set(allRows.map((r) => r.id));
          for (const cachedId of Array.from(previewUrlCache.keys())) {
            if (!allRowIds.has(cachedId)) {
              revokeCachedPreviewUrl(cachedId);
            }
          }

          resolve(
            rows.map((r) => ({
              ...r,
              previewUrl: !options?.skipPreviewUrl ? getOrCreateCachedPreviewUrl(r) : undefined,
            }))
          );
        };
        req.onerror = () => reject(req.error);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
      });
    });
  } catch {
    return [];
  }
}

function stableDiskId(name: string): string {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) {
    h ^= name.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `disk-${(h >>> 0).toString(36)}-${name.length}`;
}

function isMorphDiskBackedRecord(r: StoredExportRecord): boolean {
  const uri = (r.nativeUri || '').toLowerCase();
  const np = (r.nativePath || '').toLowerCase();
  if (uri.includes('/download/morph/') || np.startsWith('download/morph/')) return true;
  // Legacy records written by MorphEnginesPlugin previously saved nativePath='Morph/...' with a file://.../Download/Morph/... URI
  if (r.blob.size === 0 && uri.includes('/morph/') && (np.startsWith('morph/') || r.nativeDirectory === Directory.Documents)) {
    return true;
  }
  return false;
}

/**
 * Reconciles IndexedDB export records with actual files on disk in /sdcard/Download/Morph (Android).
 * - Adds files found on disk that are missing from IndexedDB (fixes library showing fewer items than disk).
 * - Updates drifted size/URI/path on matching records.
 * - Removes stale disk-backed records whose files were deleted outside the app.
 */
export async function reconcileLibraryWithDisk(): Promise<ExportItem[]> {
  if (!isNativeApp()) return loadLibraryItems();

  let diskRes: NativeMorphDiskListResult;
  try {
    diskRes = await MorphEnginesNative.listPublicMorphFiles();
  } catch {
    return loadLibraryItems();
  }
  if (!diskRes || !Array.isArray(diskRes.files)) return loadLibraryItems();

  const diskByName = new Map<string, NativeMorphDiskFile>(
    diskRes.files.map((f) => [f.name, f] as const)
  );
  const diskByUri = new Map<string, NativeMorphDiskFile>(
    diskRes.files.map((f) => [f.uri, f] as const)
  );

  let changed = false;
  try {
    await withDb(async (db) => {
      const rawRows = await new Promise<StoredExportRecord[]>((resolve, reject) => {
        const tx = db.transaction(STORE_EXPORTS, 'readonly');
        const req = tx.objectStore(STORE_EXPORTS).getAll();
        req.onsuccess = () => resolve((req.result as StoredExportRecord[]) || []);
        req.onerror = () => reject(req.error);
        tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
      }).catch(() => [] as StoredExportRecord[]);

      const toPut: StoredExportRecord[] = [];
      const toDeleteIds: string[] = [];
      const matchedDiskNames = new Set<string>();

      for (const row of rawRows) {
        const diskMatch =
          (row.nativeUri ? diskByUri.get(row.nativeUri) : undefined) || diskByName.get(row.name);
        if (diskMatch) {
          matchedDiskNames.add(diskMatch.name);
          const expectedPath = `Download/Morph/${diskMatch.name}`;
          const needsUpdate =
            row.size !== diskMatch.size ||
            row.nativeUri !== diskMatch.uri ||
            row.nativePath !== expectedPath ||
            row.nativeDirectory !== Directory.ExternalStorage;
          if (needsUpdate) {
            toPut.push({
              ...row,
              size: diskMatch.size,
              mime: row.mime || diskMatch.mimeType,
              nativeUri: diskMatch.uri,
              nativePath: expectedPath,
              nativeDirectory: Directory.ExternalStorage,
            });
          }
        } else if (isMorphDiskBackedRecord(row) && row.blob.size === 0) {
          toDeleteIds.push(row.id);
        }
      }

      for (const f of diskRes.files) {
        if (matchedDiskNames.has(f.name)) continue;
        toPut.push({
          id: stableDiskId(f.name),
          name: f.name,
          mime: f.mimeType || 'application/octet-stream',
          size: f.size,
          createdAt: f.lastModified > 0 ? f.lastModified : Date.now(),
          tool: 'Download/Morph',
          blob: new Blob([], {type: f.mimeType || 'application/octet-stream'}),
          nativeUri: f.uri,
          nativePath: `Download/Morph/${f.name}`,
          nativeDirectory: Directory.ExternalStorage,
        });
      }

      if (toPut.length === 0 && toDeleteIds.length === 0) {
        return;
      }

      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_EXPORTS, 'readwrite');
        const store = tx.objectStore(STORE_EXPORTS);
        for (const id of toDeleteIds) store.delete(id);
        for (const rec of toPut) store.put(rec);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
      });
      changed = true;
    });
    if (changed) notifyLibraryChanged();
  } catch {
    // Ignore IDB write error
  }

  return loadLibraryItems();
}

export interface SaveExportItemsResult {
  persistedIds: string[];
  ephemeralTooLargeIds: string[];
}

export async function saveExportItems(items: ExportItem[]): Promise<SaveExportItemsResult> {
  if (items.length === 0) {
    return {persistedIds: [], ephemeralTooLargeIds: []};
  }
  const persistedIds: string[] = [];
  const ephemeralTooLargeIds: string[] = [];
  const recordsToPut: StoredExportRecord[] = [];
  for (const item of items) {
    const isTooLargeForIdb = (item.blob?.size ?? 0) > MAX_IDB_BLOB_BYTES;
    if (isTooLargeForIdb && !item.nativeUri && !item.nativePath) {
      // K-5: Skip IndexedDB persistence for >100 MB web-only blobs instead of writing
      // a corrupt 0-byte stub with the original file size. Offer via memory/direct download only.
      ephemeralTooLargeIds.push(item.id);
      continue;
    }
    persistedIds.push(item.id);
    const safeBlob = isTooLargeForIdb
      ? new Blob([], {type: item.mime || 'application/octet-stream'})
      : item.blob;
    recordsToPut.push({
      id: item.id,
      name: item.name,
      mime: item.mime,
      size: item.size,
      createdAt: item.createdAt,
      tool: item.tool,
      blob: safeBlob,
      nativeUri: item.nativeUri,
      nativePath: item.nativePath,
      nativeDirectory: item.nativeDirectory,
    });
  }
  if (recordsToPut.length === 0) {
    return {persistedIds, ephemeralTooLargeIds};
  }
  try {
    await withDb(async (db) => {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_EXPORTS, 'readwrite');
        const store = tx.objectStore(STORE_EXPORTS);
        for (const rec of recordsToPut) {
          store.put(rec);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('IndexedDB write failed'));
        tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
      });
    });
    notifyLibraryChanged();
    return {persistedIds, ephemeralTooLargeIds};
  } catch (err) {
    const isQuota =
      (err instanceof DOMException && err.name === 'QuotaExceededError') ||
      (err instanceof Error &&
        (err.name === 'QuotaExceededError' || /quota/i.test(err.message)));
    if (isQuota) {
      throw new Error(
        'Depolama kotası doldu (QuotaExceededError). Kitaplıktan eski öğeleri silip tekrar deneyin.'
      );
    }
    throw err instanceof Error ? err : new Error(String(err || 'IndexedDB save failed'));
  }
}

async function deleteNativeDiskFileIfPresent(rec: Pick<StoredExportRecord, 'nativePath' | 'nativeDirectory'> | undefined): Promise<void> {
  if (!rec?.nativePath || !isNativeApp()) return;
  try {
    const dir = (rec.nativeDirectory as Directory | undefined) ?? Directory.ExternalStorage;
    await Filesystem.deleteFile({path: rec.nativePath, directory: dir});
  } catch {
    // Ignore missing or already-removed disk files
  }
}

export async function deleteExportItem(
  id: string,
  options?: {deleteNativeFile?: boolean}
): Promise<void> {
  try {
    let removedRecord: StoredExportRecord | undefined;
    await withDb(async (db) => {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_EXPORTS, 'readwrite');
        const store = tx.objectStore(STORE_EXPORTS);
        const getReq = store.get(id);
        getReq.onsuccess = () => {
          removedRecord = getReq.result as StoredExportRecord | undefined;
          store.delete(id);
        };
        getReq.onerror = () => {
          store.delete(id);
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('IndexedDB delete failed'));
        tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
      });
    });
    revokeCachedPreviewUrl(id);
    if (options?.deleteNativeFile !== false) {
      await deleteNativeDiskFileIfPresent(removedRecord);
    }
    notifyLibraryChanged();
  } catch (err) {
    console.warn('[libraryDb] deleteExportItem failed:', err);
  }
}

export async function renameExportItem(id: string, newName: string): Promise<boolean> {
  const clean = newName.trim().replace(/[\\/:*?"<>|]+/g, '_');
  if (!clean) return false;
  try {
    const updated = await withDb(async (db) => {
      return await new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction(STORE_EXPORTS, 'readwrite');
        const store = tx.objectStore(STORE_EXPORTS);
        const getReq = store.get(id);
        getReq.onsuccess = () => {
          const rec = getReq.result as ExportItem | undefined;
          if (!rec) {
            resolve(false);
            return;
          }
          rec.name = clean;
          store.put(rec);
          tx.oncomplete = () => resolve(true);
        };
        getReq.onerror = () => reject(getReq.error);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
      });
    });
    if (updated) notifyLibraryChanged();
    return updated;
  } catch {
    return false;
  }
}

/** D-07: Safely replaces an export item's blob & size while preserving name, folder, tags, starred, and all other metadata. */
export async function updateExportItemBlob(
  id: string,
  nextBlob: Blob,
  options?: {
    mime?: string;
    clearNativeRef?: boolean;
    nativeUri?: string;
    nativePath?: string;
  }
): Promise<boolean> {
  if (!id || !nextBlob || nextBlob.size <= 0 || nextBlob.size > MAX_IDB_BLOB_BYTES) {
    return false;
  }
  try {
    const updated = await withDb(async (db) => {
      return await new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction(STORE_EXPORTS, 'readwrite');
        const store = tx.objectStore(STORE_EXPORTS);
        const getReq = store.get(id);
        getReq.onsuccess = () => {
          const rec = getReq.result as StoredExportRecord | undefined;
          if (!rec) {
            resolve(false);
            return;
          }
          const nextRec: StoredExportRecord = {
            ...rec,
            blob: nextBlob,
            size: nextBlob.size,
            mime: options?.mime || nextBlob.type || rec.mime,
          };
          if (options?.clearNativeRef) {
            delete nextRec.nativeUri;
            delete nextRec.nativePath;
            delete nextRec.nativeDirectory;
          } else {
            if (options?.nativeUri !== undefined) nextRec.nativeUri = options.nativeUri;
            if (options?.nativePath !== undefined) nextRec.nativePath = options.nativePath;
          }
          store.put(nextRec);
          tx.oncomplete = () => resolve(true);
        };
        getReq.onerror = () => reject(getReq.error);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
      });
    });
    if (updated) notifyLibraryChanged();
    return updated;
  } catch {
    return false;
  }
}

export async function clearAllExports(): Promise<void> {
  try {
    await withDb(async (db) => {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_EXPORTS, 'readwrite');
        tx.objectStore(STORE_EXPORTS).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
      });
    });
    notifyLibraryChanged();
  } catch (err) {
    console.warn('[libraryDb] clearAllExports failed:', err);
  }
}

/**
 * I-01: Pure filter for libraryAutoCleanDays.
 * - days <= 0 disables auto-clean (returns []).
 * - Starred items (both item.starred and persisted starredIds) are NEVER cleaned.
 * - Already trashed items are skipped.
 */
export function selectAutoCleanCandidates<T extends {id: string; createdAt: number; starred?: boolean; deletedAt?: number}>(
  items: T[],
  days: number,
  now = Date.now(),
  starredIds?: ReadonlySet<string>
): T[] {
  if (!Number.isFinite(days) || days <= 0) return [];
  const cutoff = now - Math.floor(days) * 86_400_000;
  return items.filter(
    (item) =>
      !item.deletedAt &&
      !item.starred &&
      !(starredIds && starredIds.has(item.id)) &&
      Number.isFinite(item.createdAt) &&
      item.createdAt < cutoff
  );
}

function readPersistedStarredIds(): Set<string> {
  try {
    const raw = globalThis.localStorage?.getItem('morph_library_starred_v1');
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as Record<string, boolean> | string[];
    if (Array.isArray(parsed)) return new Set(parsed.filter((x) => typeof x === 'string'));
    if (parsed && typeof parsed === 'object') {
      return new Set(Object.entries(parsed).filter(([, v]) => Boolean(v)).map(([k]) => k));
    }
  } catch {
    // Ignore storage issues
  }
  return new Set();
}

/**
 * I-01: Soft-deletes (moves to Trash) non-starred library items older than `days`.
 * Runs at most once per 24h unless `force` is true.
 */
export async function autoCleanLibrary(
  days: number,
  options?: {now?: number; force?: boolean}
): Promise<{cleanedIds: string[]; skippedReason?: string}> {
  if (!Number.isFinite(days) || days <= 0) {
    return {cleanedIds: [], skippedReason: 'disabled'};
  }
  const now = options?.now ?? Date.now();
  if (!options?.force) {
    try {
      const last = Number(globalThis.localStorage?.getItem(AUTO_CLEAN_LAST_RUN_KEY) || '0');
      if (Number.isFinite(last) && last > 0 && now - last < 86_400_000) {
        return {cleanedIds: [], skippedReason: 'throttled-24h'};
      }
    } catch {
      // Ignore storage issues
    }
  }

  try {
    const items = await loadLibraryItems(false, {skipPreviewUrl: true});
    const starredIds = readPersistedStarredIds();
    const candidates = selectAutoCleanCandidates(items, days, now, starredIds);
    if (candidates.length > 0) {
      await withDb(async (db) => {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_EXPORTS, 'readwrite');
          const store = tx.objectStore(STORE_EXPORTS);
          for (const c of candidates) {
            const getReq = store.get(c.id);
            getReq.onsuccess = () => {
              const rec = getReq.result as StoredExportRecord | undefined;
              if (rec && !rec.starred && !rec.deletedAt) {
                rec.deletedAt = now;
                store.put(rec);
              }
            };
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
        });
      });
      notifyLibraryChanged();
    }
    try {
      globalThis.localStorage?.setItem(AUTO_CLEAN_LAST_RUN_KEY, String(now));
    } catch {
      // Ignore storage issues
    }
    return {cleanedIds: candidates.map((c) => c.id)};
  } catch {
    return {cleanedIds: [], skippedReason: 'error'};
  }
}

/** UX-03: Soft-delete item into Trash Bin (protects starred items unless allowStarred=true). */
export async function softDeleteExportItem(
  id: string,
  now = Date.now(),
  options?: {allowStarred?: boolean}
): Promise<boolean> {
  const starredIds = readPersistedStarredIds();
  try {
    const ok = await withDb(async (db) => {
      return await new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction(STORE_EXPORTS, 'readwrite');
        const store = tx.objectStore(STORE_EXPORTS);
        const req = store.get(id);
        req.onsuccess = () => {
          const rec = req.result as StoredExportRecord | undefined;
          if (!rec) return resolve(false);
          if (!options?.allowStarred && (rec.starred || starredIds.has(id))) {
            return resolve(false);
          }
          rec.deletedAt = now;
          store.put(rec);
          tx.oncomplete = () => resolve(true);
        };
        req.onerror = () => reject(req.error);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
      });
    });
    if (ok) notifyLibraryChanged();
    return ok;
  } catch {
    return false;
  }
}

/** UX-03: Restore a soft-deleted item from Trash Bin. */
export async function restoreExportItem(id: string): Promise<boolean> {
  try {
    const ok = await withDb(async (db) => {
      return await new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction(STORE_EXPORTS, 'readwrite');
        const store = tx.objectStore(STORE_EXPORTS);
        const req = store.get(id);
        req.onsuccess = () => {
          const rec = req.result as StoredExportRecord | undefined;
          if (!rec) return resolve(false);
          delete rec.deletedAt;
          store.put(rec);
          tx.oncomplete = () => resolve(true);
        };
        req.onerror = () => reject(req.error);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
      });
    });
    if (ok) notifyLibraryChanged();
    return ok;
  } catch {
    return false;
  }
}

/** Feature #4: Restore all soft-deleted items from Trash Bin in one transaction. */
export async function restoreAllTrashedItems(): Promise<number> {
  try {
    const restoredCount = await withDb(async (db) => {
      return await new Promise<number>((resolve, reject) => {
        const tx = db.transaction(STORE_EXPORTS, 'readwrite');
        const store = tx.objectStore(STORE_EXPORTS);
        const req = store.getAll();
        let count = 0;
        req.onsuccess = () => {
          const rows = (req.result as StoredExportRecord[]) || [];
          for (const rec of rows) {
            if (typeof rec.deletedAt === 'number' && rec.deletedAt > 0) {
              delete rec.deletedAt;
              store.put(rec);
              count += 1;
            }
          }
        };
        req.onerror = () => reject(req.error);
        tx.oncomplete = () => resolve(count);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
      });
    });
    if (restoredCount > 0) notifyLibraryChanged();
    return restoredCount;
  } catch {
    return 0;
  }
}

/** UX-03 & O-12: List ALL items currently in Trash Bin directly from IndexedDB (never clipped by 200-item active cap). */
export async function listTrashedItems(): Promise<ExportItem[]> {
  try {
    return await withDb(async (db) => {
      return await new Promise<ExportItem[]>((resolve, reject) => {
        const tx = db.transaction(STORE_EXPORTS, 'readonly');
        const store = tx.objectStore(STORE_EXPORTS);
        const req = store.getAll();
        req.onsuccess = () => {
          const allRows = (req.result as StoredExportRecord[]) || [];
          const trashed = allRows
            .filter((r) => typeof r.deletedAt === 'number' && r.deletedAt > 0)
            .sort((a, b) => (b.deletedAt ?? b.createdAt) - (a.deletedAt ?? a.createdAt))
            .map((r) => ({...r, previewUrl: undefined}));
          resolve(trashed);
        };
        req.onerror = () => reject(req.error);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
      });
    });
  } catch {
    return [];
  }
}

/** UX-03 & D-6: Pure selector + purge for expired Trash Bin items (supports retentionDays = 0 for immediate empty). Never purges starred items. */
export function selectExpiredTrashIds<T extends {id: string; deletedAt?: number; starred?: boolean}>(
  items: T[],
  retentionDays = 30,
  now = Date.now(),
  starredIds?: ReadonlySet<string>
): string[] {
  const safeDays = Number.isFinite(retentionDays) ? Math.max(0, Math.floor(retentionDays)) : 30;
  const cutoff = now - safeDays * 86_400_000;
  return items
    .filter(
      (it) =>
        typeof it.deletedAt === 'number' &&
        it.deletedAt > 0 &&
        (safeDays === 0 ? it.deletedAt <= now : it.deletedAt < cutoff) &&
        !it.starred &&
        !(starredIds && starredIds.has(it.id))
    )
    .map((it) => it.id);
}

export async function purgeExpiredTrash(retentionDays = 30, now = Date.now()): Promise<number> {
  try {
    const trashed = await listTrashedItems();
    const starredIds = readPersistedStarredIds();
    const expiredIds = selectExpiredTrashIds(trashed, retentionDays, now, starredIds);
    if (expiredIds.length === 0) return 0;
    const expiredById = new Map(trashed.map((it) => [it.id, it] as const));
    await withDb(async (db) => {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_EXPORTS, 'readwrite');
        const store = tx.objectStore(STORE_EXPORTS);
        for (const id of expiredIds) store.delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
      });
    });
    for (const id of expiredIds) {
      revokeCachedPreviewUrl(id);
      await deleteNativeDiskFileIfPresent(expiredById.get(id));
    }
    notifyLibraryChanged();
    return expiredIds.length;
  } catch {
    return 0;
  }
}

/* ---------------- UX-02: Tags & Smart Albums (DB v2) ---------------- */

export interface LibraryItemMeta {
  id: string;
  tags: string[];
  albumIds: string[];
  updatedAt: number;
}

export interface SmartAlbumRule {
  mimePrefixes?: string[];
  tag?: string;
  toolIncludes?: string;
  minBytes?: number;
  maxBytes?: number;
  createdAfter?: number;
}

export interface SmartAlbum {
  id: string;
  name: string;
  rule?: SmartAlbumRule;
  createdAt: number;
}

export function normalizeTagList(tags: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const clean = raw.trim().replace(/\s+/g, ' ').slice(0, 32);
    const key = clean.toLocaleLowerCase('tr-TR');
    if (clean && !seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out.slice(0, 20);
}

export function filterItemsBySmartAlbum<T extends {mime: string; tool: string; size: number; createdAt: number; tags?: string[]}>(
  items: T[],
  rule?: SmartAlbumRule
): T[] {
  if (!rule) return items;
  return items.filter((item) => {
    if (rule.mimePrefixes && rule.mimePrefixes.length > 0) {
      if (!rule.mimePrefixes.some((p) => item.mime.startsWith(p))) return false;
    }
    if (rule.tag) {
      const needle = rule.tag.toLocaleLowerCase('tr-TR');
      const hasTag = (item.tags || []).some((t) => t.toLocaleLowerCase('tr-TR') === needle);
      if (!hasTag) return false;
    }
    if (rule.toolIncludes) {
      if (!item.tool.toLocaleLowerCase('tr-TR').includes(rule.toolIncludes.toLocaleLowerCase('tr-TR'))) {
        return false;
      }
    }
    if (typeof rule.minBytes === 'number' && item.size < rule.minBytes) return false;
    if (typeof rule.maxBytes === 'number' && item.size > rule.maxBytes) return false;
    if (typeof rule.createdAfter === 'number' && item.createdAt < rule.createdAfter) return false;
    return true;
  });
}

export async function setItemTags(id: string, tags: string[]): Promise<string[]> {
  const normalized = normalizeTagList(tags);
  try {
    await withDb(async (db) => {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([STORE_ITEM_META, STORE_EXPORTS], 'readwrite');
        const metaStore = tx.objectStore(STORE_ITEM_META);
        const getMeta = metaStore.get(id);
        getMeta.onsuccess = () => {
          const existing = (getMeta.result as LibraryItemMeta | undefined) || {
            id,
            tags: [],
            albumIds: [],
            updatedAt: Date.now(),
          };
          metaStore.put({...existing, tags: normalized, updatedAt: Date.now()});
        };
        const expStore = tx.objectStore(STORE_EXPORTS);
        const getExp = expStore.get(id);
        getExp.onsuccess = () => {
          const rec = getExp.result as StoredExportRecord | undefined;
          if (rec) {
            rec.tags = normalized;
            expStore.put(rec);
          }
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
      });
    });
    notifyLibraryChanged();
  } catch {
    // Ignore IDB errors
  }
  return normalized;
}

export async function listSmartAlbums(): Promise<SmartAlbum[]> {
  try {
    return await withDb(async (db) => {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_ALBUMS, 'readonly');
        const req = tx.objectStore(STORE_ALBUMS).getAll();
        req.onsuccess = () => resolve((req.result as SmartAlbum[]).sort((a, b) => b.createdAt - a.createdAt));
        req.onerror = () => reject(req.error);
        tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
      });
    });
  } catch {
    return [];
  }
}

export async function saveSmartAlbum(album: SmartAlbum): Promise<void> {
  try {
    await withDb(async (db) => {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_ALBUMS, 'readwrite');
        tx.objectStore(STORE_ALBUMS).put(album);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
      });
    });
  } catch (err) {
    console.warn('[libraryDb] saveSmartAlbum failed:', err);
  }
}

export async function deleteSmartAlbum(id: string): Promise<void> {
  try {
    await withDb(async (db) => {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_ALBUMS, 'readwrite');
        tx.objectStore(STORE_ALBUMS).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
      });
    });
  } catch (err) {
    console.warn('[libraryDb] deleteSmartAlbum failed:', err);
  }
}

/* ---------------- PDF-08: Last Reading Position & Bookmarks (DB v2) ---------------- */

export interface PdfBookmark {
  id: string;
  page: number;
  label: string;
  createdAt: number;
}

export interface PdfReaderState {
  key: string;
  page: number;
  zoom: number;
  updatedAt: number;
  bookmarks: PdfBookmark[];
}

export function buildReaderDocKey(name: string, size: number, lastModified = 0): string {
  return `pdf:${name.trim().toLowerCase()}:${size}:${lastModified}`;
}

export async function getPdfReaderState(key: string): Promise<PdfReaderState | null> {
  try {
    return await withDb(async (db) => {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_READER_STATE, 'readonly');
        const req = tx.objectStore(STORE_READER_STATE).get(key);
        req.onsuccess = () => resolve((req.result as PdfReaderState | undefined) ?? null);
        req.onerror = () => reject(req.error);
        tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
      });
    });
  } catch {
    return null;
  }
}

export async function savePdfReaderState(
  key: string,
  patch: Partial<Pick<PdfReaderState, 'page' | 'zoom' | 'bookmarks'>>
): Promise<PdfReaderState> {
  const existing = (await getPdfReaderState(key)) || {
    key,
    page: 1,
    zoom: 1,
    updatedAt: Date.now(),
    bookmarks: [],
  };
  const next: PdfReaderState = {
    ...existing,
    ...patch,
    key,
    updatedAt: Date.now(),
  };
  try {
    await withDb(async (db) => {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_READER_STATE, 'readwrite');
        tx.objectStore(STORE_READER_STATE).put(next);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
      });
    });
  } catch {
    // Ignore IDB errors
  }
  return next;
}

