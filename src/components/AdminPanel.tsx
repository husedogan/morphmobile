import React, {useCallback, useEffect, useState} from 'react';
import {MorphTabBar} from './MorphTabBar';
import {
  Activity,
  AlertTriangle,
  BatteryCharging,
  Bell,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clipboard,
  Clock,
  Contrast,
  Copy,
  Cpu,
  Database,
  Download,
  Eraser,
  Eye,
  Film,
  Flame,
  Gauge,
  Globe,
  HardDrive,
  Heart,
  KeyRound,
  Layers,
  LayoutGrid,
  Lock,
  Mic,
  MousePointerClick,
  Palette,
  Play,
  RefreshCw,
  RotateCcw,
  Scan,
  Server,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Square,
  Stethoscope,
  Terminal,
  Trash2,
  Type,
  Upload,
  Volume2,
  Wifi,
  WifiOff,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import {applyThemeTokens, getPreset, resolveIsDark} from '../data/themes';
import {Lang} from '../data/i18n';
import {
  AudioEffectModelId,
  DevColorVisionMode,
  DownloadShieldKey,
  PREF_BOOL_KEYS,
  Prefs,
  WheelConfigPrefs,
  WheelDisplayMode,
  clampVideoEditorSizing,
  normalizeWheelMenuStyle,
} from '../data/models';
import {
  AdminErrorLogEntry,
  clearAdminErrorLogs,
  downloadAdminErrorLogsFile,
  formatAdminErrorEntryText,
  formatAdminErrorLogsReport,
  getAdminErrorLogs,
  installGlobalAdminErrorListeners,
  shareAdminErrorLogsFile,
  subscribeAdminErrorLogs,
} from '../engine/adminErrorLog';
import {clearFilmstripCache, getFilmstripCacheStats} from '../engine/filmstripEngine';
import {DEFAULT_PREFS} from '../engine/libraryDb';
import {isNativeApp, probeNativeFfmpegAvailable, saveOrDownloadBlob} from '../engine/nativeBridge';
import {deleteNleProjectIdb, listNleProjectsIdb} from '../engine/projectStorage';
import {ServerHealth, checkServerHealth} from '../engine/serverApi';

type ProjectItem = Awaited<ReturnType<typeof listNleProjectsIdb>>[number];

interface AdminPanelProps {
  prefs: Prefs;
  lang: Lang;
  appVersion: string;
  onChangePrefs: (updater: (prev: Prefs) => Prefs) => void;
  onShowToast?: (msg: string) => void;
}

type AdminTabId = 'overview' | 'design' | 'diagnostics' | 'media' | 'network' | 'storage' | 'system';
type AdminThemeId = 'obsidian' | 'cyber' | 'minimal' | 'holographic' | 'terminal' | 'crimson';

interface AdminThemeDef {
  id: AdminThemeId;
  name: string;
  bg: string;
  card: string;
  inset: string;
  border: string;
  accent: string;
  accentEnd: string;
  accentSoft: string;
  accentGlow: string;
  accentText: string;
  btnGrad: string;
  btnInk: string;
  ink: string;
  muted: string;
  mono?: boolean;
}

const ADMIN_THEMES: ReadonlyArray<AdminThemeDef> = [
  {
    id: 'obsidian',
    name: 'Obsidian Violet',
    bg: '#08080E',
    card: '#12121E',
    inset: '#0C0C15',
    border: 'rgba(139, 92, 246, 0.30)',
    accent: '#8B5CF6',
    accentEnd: '#38BDF8',
    accentSoft: 'rgba(139, 92, 246, 0.16)',
    accentGlow: 'rgba(139, 92, 246, 0.28)',
    accentText: '#C4B5FD',
    btnGrad: 'linear-gradient(90deg, #6D28D9, #0369A1)',
    btnInk: '#FFFFFF',
    ink: '#F4F4F8',
    muted: '#9D9DB8',
  },
  {
    id: 'cyber',
    name: 'Cyber Command',
    bg: '#050912',
    card: '#0C1424',
    inset: '#080D1A',
    border: 'rgba(6, 182, 212, 0.32)',
    accent: '#06B6D4',
    accentEnd: '#A855F7',
    accentSoft: 'rgba(6, 182, 212, 0.16)',
    accentGlow: 'rgba(6, 182, 212, 0.28)',
    accentText: '#67E8F9',
    btnGrad: 'linear-gradient(90deg, #22D3EE, #C084FC)',
    btnInk: '#09090B',
    ink: '#ECFEFF',
    muted: '#94A3B8',
  },
  {
    id: 'minimal',
    name: 'Minimal Ops',
    bg: '#09090B',
    card: '#131316',
    inset: '#0D0D10',
    border: 'rgba(228, 228, 231, 0.22)',
    accent: '#E4E4E7',
    accentEnd: '#71717A',
    accentSoft: 'rgba(228, 228, 231, 0.13)',
    accentGlow: 'rgba(228, 228, 231, 0.18)',
    accentText: '#FAFAFA',
    btnGrad: 'linear-gradient(90deg, #FAFAFA, #D4D4D8)',
    btnInk: '#09090B',
    ink: '#FAFAFA',
    muted: '#A1A1AA',
  },
  {
    id: 'holographic',
    name: 'Holographic',
    bg: '#070614',
    card: '#13112A',
    inset: '#0B091B',
    border: 'rgba(99, 102, 241, 0.36)',
    accent: '#22D3EE',
    accentEnd: '#818CF8',
    accentSoft: 'rgba(34, 211, 238, 0.15)',
    accentGlow: 'rgba(99, 102, 241, 0.30)',
    accentText: '#67E8F9',
    btnGrad: 'linear-gradient(90deg, #22D3EE, #818CF8)',
    btnInk: '#09090B',
    ink: '#EEF2FF',
    muted: '#A5B4FC',
  },
  {
    id: 'terminal',
    name: 'Terminal',
    bg: '#040705',
    card: '#0A110C',
    inset: '#060B07',
    border: 'rgba(34, 197, 94, 0.34)',
    accent: '#22C55E',
    accentEnd: '#10B981',
    accentSoft: 'rgba(34, 197, 94, 0.15)',
    accentGlow: 'rgba(34, 197, 94, 0.25)',
    accentText: '#86EFAC',
    btnGrad: 'linear-gradient(90deg, #22C55E, #10B981)',
    btnInk: '#09090B',
    ink: '#DCFCE7',
    muted: '#86EFAC',
    mono: true,
  },
  {
    id: 'crimson',
    name: 'Crimson Forge',
    bg: '#0C0508',
    card: '#180B10',
    inset: '#11070B',
    border: 'rgba(244, 63, 94, 0.34)',
    accent: '#F43F5E',
    accentEnd: '#FB923C',
    accentSoft: 'rgba(244, 63, 94, 0.16)',
    accentGlow: 'rgba(244, 63, 94, 0.28)',
    accentText: '#FDA4AF',
    btnGrad: 'linear-gradient(90deg, #BE123C, #C2410C)',
    btnInk: '#FFFFFF',
    ink: '#FFF1F2',
    muted: '#FCA5A5',
  },
];

const DESIGN_KEY = 'morph_admin_design_v1';
const LEGACY_DESIGN_KEY = ['morph', 'god' + 'mode', 'design', 'v1'].join('_');
const SNAPSHOTS_KEY = 'morph_admin_snapshots_v1';
/** Explicit allowlist of temporary LocalStorage keys. All unknown keys are protected by default. */
const TEMP_LS_PREFIXES = ['__morph_diag_probe__', 'morph_tmp_', 'morph_cache_'];

function isTempStorageKey(key: string): boolean {
  return TEMP_LS_PREFIXES.some((p) => key.startsWith(p));
}

function redactSensitiveText(raw: string): string {
  return raw
    .replace(/(token|key|secret|password|auth)["']?\s*[:=]\s*["']?[^"'\s,}]+/gi, '$1: "***"')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer ***');
}

interface RuntimeTelemetry {
  fps: number;
  fpsHistory: number[];
  frameJitterMs: number;
  domNodes: number;
  heapUsedMb: number | null;
  heapLimitMb: number | null;
  viewport: string;
  dpr: number;
  online: boolean;
  netType: string;
  netDownlink: number | null;
  netRtt: number | null;
  storageUsedMb: number | null;
  storageQuotaMb: number | null;
  filmstripCached: number;
  filmstripPending: number;
  filmstripRunners: number;
}

interface StorageKeyInfo {
  key: string;
  bytes: number;
  protected: boolean;
}

interface DiagCheckResult {
  id: string;
  name: string;
  ok: boolean;
  ms: number;
  detail: string;
}

type DiagSubsystemStatus = 'passed' | 'warn' | 'fail' | 'unsupported' | 'untested';

interface DeviceReadinessReport {
  cpuCores: number | null;
  deviceMemoryGb: number | null;
  webgl2: boolean;
  gpuRenderer: string;
  wasm: boolean;
  crossOriginIsolated: boolean;
  freeStorageMb: number | null;
  overallVerdict: 'optimal' | 'balanced' | 'limited';
  overallSummary: string;
  subsystems: Array<{
    id: string;
    title: string;
    status: DiagSubsystemStatus;
    summary: string;
    advice: string;
  }>;
}

interface PrefsSnapshot {
  id: string;
  label: string;
  savedAt: number;
  prefs: Prefs;
}

function formatMb(bytes: number | undefined | null): number | null {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return null;
  return Number((bytes / (1024 * 1024)).toFixed(1));
}

function validateImportedPrefsPatch(raw: unknown): Partial<Prefs> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const patch: Partial<Prefs> = {};
  const setField = <K extends keyof Prefs>(key: K, val: Prefs[K]) => {
    (patch as Record<string, unknown>)[key] = val;
  };

  for (const k of PREF_BOOL_KEYS) {
    if (typeof obj[k] === 'boolean') {
      (patch as Record<string, unknown>)[k] = obj[k];
    }
  }

  // Optional nested downloadShield object compatibility
  if (obj.downloadShield && typeof obj.downloadShield === 'object' && !Array.isArray(obj.downloadShield)) {
    const ds = obj.downloadShield as Record<string, unknown>;
    const shieldKeys: DownloadShieldKey[] = [
      'dlFullHeaders',
      'dlDualCookies',
      'dlAdBlockShield',
      'dlDomGrabber',
      'dlSmartRanker',
      'dlHlsFmp4Aes',
      'dlManifestCache',
      'dlHlsResume',
      'dlNativeDash',
      'dlTokenRefresh',
      'dlAutoNetworkResume',
      'dlIntegrityGuard',
      'dlAutoFallbackChain',
    ];
    for (const sk of shieldKeys) {
      if (typeof ds[sk] === 'boolean' && patch[sk] === undefined) {
        patch[sk] = ds[sk];
      }
    }
  }

  // Known enums & strings
  if (obj.theme === 'system' || obj.theme === 'dark' || obj.theme === 'light') patch.theme = obj.theme;
  if (typeof obj.preset === 'string' && obj.preset.trim().length > 0 && obj.preset.length <= 64) {
    patch.preset = obj.preset.trim();
  }
  if (obj.lang === 'tr' || obj.lang === 'en') patch.lang = obj.lang;
  if (
    obj.screenOrientationLock === 'auto' ||
    obj.screenOrientationLock === 'portrait' ||
    obj.screenOrientationLock === 'landscape'
  ) {
    patch.screenOrientationLock = obj.screenOrientationLock;
  }
  if (obj.wheelSide === 'left' || obj.wheelSide === 'center' || obj.wheelSide === 'right') {
    patch.wheelSide = obj.wheelSide;
  }
  if (obj.uiScale === 'compact' || obj.uiScale === 'default' || obj.uiScale === 'large') {
    patch.uiScale = obj.uiScale;
  }
  if (obj.cornerStyle === 'sharp' || obj.cornerStyle === 'balanced' || obj.cornerStyle === 'soft') {
    patch.cornerStyle = obj.cornerStyle;
  }
  if (
    obj.downloadEngine === 'builtin' ||
    obj.downloadEngine === 'newpipe' ||
    obj.downloadEngine === 'ytdlp_native' ||
    obj.downloadEngine === 'cobalt'
  ) {
    patch.downloadEngine = obj.downloadEngine;
  }
  if (
    obj.preferredVideoQuality === 'best' ||
    obj.preferredVideoQuality === '1080p' ||
    obj.preferredVideoQuality === '720p' ||
    obj.preferredVideoQuality === '480p' ||
    obj.preferredVideoQuality === '360p'
  ) {
    patch.preferredVideoQuality = obj.preferredVideoQuality;
  }
  if (
    obj.devFontFamily === 'default' ||
    obj.devFontFamily === 'mono' ||
    obj.devFontFamily === 'serif' ||
    obj.devFontFamily === 'system'
  ) {
    patch.devFontFamily = obj.devFontFamily;
  }
  if (
    obj.devColorVisionMode === 'none' ||
    obj.devColorVisionMode === 'grayscale' ||
    obj.devColorVisionMode === 'high_contrast' ||
    obj.devColorVisionMode === 'protanopia' ||
    obj.devColorVisionMode === 'deuteranopia' ||
    obj.devColorVisionMode === 'invert'
  ) {
    patch.devColorVisionMode = obj.devColorVisionMode;
  }
  if (obj.expWheelSpinTrigger === 'always' || obj.expWheelSpinTrigger === 'press') {
    patch.expWheelSpinTrigger = obj.expWheelSpinTrigger;
  }
  if (
    obj.expAltLauncherStyle === 'cascade_sheet' ||
    obj.expAltLauncherStyle === 'radial_fan' ||
    obj.expAltLauncherStyle === 'orbit_tree' ||
    obj.expAltLauncherStyle === 'pill_rail' ||
    obj.expAltLauncherStyle === 'command_deck'
  ) {
    patch.expAltLauncherStyle = obj.expAltLauncherStyle;
  }
  if (
    obj.expAltLauncherLabelMode === 'wrap' ||
    obj.expAltLauncherLabelMode === 'marquee' ||
    obj.expAltLauncherLabelMode === 'cloud' ||
    obj.expAltLauncherLabelMode === 'compact' ||
    obj.expAltLauncherLabelMode === 'hidden'
  ) {
    patch.expAltLauncherLabelMode = obj.expAltLauncherLabelMode;
  }
  if (
    obj.expAltLauncherTextSize === 'sm' ||
    obj.expAltLauncherTextSize === 'md' ||
    obj.expAltLauncherTextSize === 'lg'
  ) {
    patch.expAltLauncherTextSize = obj.expAltLauncherTextSize;
  }
  if (
    obj.expUiSoundProfile === 'mechanical' ||
    obj.expUiSoundProfile === 'water_drop' ||
    obj.expUiSoundProfile === 'glass_chime' ||
    obj.expUiSoundProfile === 'wood_marimba' ||
    obj.expUiSoundProfile === 'cyber_pulse' ||
    obj.expUiSoundProfile === 'soft_pop'
  ) {
    patch.expUiSoundProfile = obj.expUiSoundProfile;
  }
  if (
    obj.expTabTransition === 'classic' ||
    obj.expTabTransition === 'glide' ||
    obj.expTabTransition === 'spring' ||
    obj.expTabTransition === 'liquid' ||
    obj.expTabTransition === 'soft' ||
    obj.expTabTransition === 'instant'
  ) {
    patch.expTabTransition = obj.expTabTransition;
  }
  if (
    obj.expJobDetailLevel === 'standard' ||
    obj.expJobDetailLevel === 'detailed' ||
    obj.expJobDetailLevel === 'technical'
  ) {
    patch.expJobDetailLevel = obj.expJobDetailLevel;
  }
  if (obj.expSnifferBrowserMode === 'mobile' || obj.expSnifferBrowserMode === 'desktop') {
    patch.expSnifferBrowserMode = obj.expSnifferBrowserMode;
  }
  if (
    obj.proDlDefaultSubtitles === 'off' ||
    obj.proDlDefaultSubtitles === 'tr' ||
    obj.proDlDefaultSubtitles === 'en' ||
    obj.proDlDefaultSubtitles === 'auto'
  ) {
    patch.proDlDefaultSubtitles = obj.proDlDefaultSubtitles;
  }
  if (
    obj.proImageDefaultFormat === 'webp' ||
    obj.proImageDefaultFormat === 'jpeg' ||
    obj.proImageDefaultFormat === 'avif' ||
    obj.proImageDefaultFormat === 'png'
  ) {
    patch.proImageDefaultFormat = obj.proImageDefaultFormat;
  }
  if (
    obj.proDlDebridProvider === 'none' ||
    obj.proDlDebridProvider === 'realdebrid' ||
    obj.proDlDebridProvider === 'alldebrid'
  ) {
    patch.proDlDebridProvider = obj.proDlDebridProvider;
  }

  // String fields with safe bounds
  const plainStrings: Array<
    [
      keyof Pick<
        Prefs,
        | 'serverUrl'
        | 'serverToken'
        | 'cobaltUrl'
        | 'cobaltApiKey'
        | 'proDlDebridApiKey'
        | 'proDlDefaultQuality'
        | 'proDlDefaultAudioQuality'
        | 'proAudioDefaultEq'
        | 'devCustomCss'
      >,
      number,
    ]
  > = [
    ['serverUrl', 512],
    ['serverToken', 512],
    ['cobaltUrl', 512],
    ['cobaltApiKey', 512],
    ['proDlDebridApiKey', 512],
    ['proDlDefaultQuality', 32],
    ['proDlDefaultAudioQuality', 32],
    ['proAudioDefaultEq', 64],
    ['devCustomCss', 16384],
  ];
  for (const [key, maxLen] of plainStrings) {
    const v = obj[key];
    if (typeof v === 'string' && v.length <= maxLen) {
      setField(key, v);
    }
  }

  // Wheel style identifiers
  if (typeof obj.wheelIconStyle === 'string' && obj.wheelIconStyle.length <= 40) {
    patch.wheelIconStyle = obj.wheelIconStyle as Prefs['wheelIconStyle'];
  }
  if (typeof obj.wheelInnerStyle === 'string' && obj.wheelInnerStyle.length <= 40) {
    patch.wheelInnerStyle = obj.wheelInnerStyle as Prefs['wheelInnerStyle'];
  }
  if (typeof obj.wheelMenuStyle === 'string') {
    patch.wheelMenuStyle = normalizeWheelMenuStyle(obj.wheelMenuStyle).style;
  }
  if (typeof obj.expWheelBurnStyle === 'string' && obj.expWheelBurnStyle.length <= 40) {
    patch.expWheelBurnStyle = obj.expWheelBurnStyle as Prefs['expWheelBurnStyle'];
  }
  if (obj.expWheelShape === null || (typeof obj.expWheelShape === 'string' && obj.expWheelShape.length <= 40)) {
    patch.expWheelShape = obj.expWheelShape as Prefs['expWheelShape'];
  }
  if (typeof obj.expWheelSpinMode === 'string' && obj.expWheelSpinMode.length <= 40) {
    patch.expWheelSpinMode = obj.expWheelSpinMode as Prefs['expWheelSpinMode'];
  }

  // Hex color overrides (or null)
  const hexKeys: Array<
    keyof Pick<
      Prefs,
      | 'devCustomAccent'
      | 'devCustomAccentEnd'
      | 'devCustomPaper'
      | 'devCustomSurface'
      | 'devCustomInk'
      | 'devCustomLine'
    >
  > = [
    'devCustomAccent',
    'devCustomAccentEnd',
    'devCustomPaper',
    'devCustomSurface',
    'devCustomInk',
    'devCustomLine',
  ];
  for (const hk of hexKeys) {
    const v = obj[hk];
    if (v === null || (typeof v === 'string' && /^#[0-9A-Fa-f]{6}$/.test(v.trim()))) {
      setField(hk, v === null ? null : v.trim().toUpperCase());
    }
  }

  // Clamped numeric settings
  const clampInt = (v: unknown, min: number, max: number): number | null =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : null;
  const clampFloat = (v: unknown, min: number, max: number): number | null =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : null;

  const cf = clampInt(obj.concurrentFragments, 1, 8);
  if (cf !== null) patch.concurrentFragments = cf;

  const cellLim = clampInt(obj.cellularLimitMb, 10, 10000);
  if (cellLim !== null) patch.cellularLimitMb = cellLim;

  if (
    obj.proDlRangeConnections === 2 ||
    obj.proDlRangeConnections === 4 ||
    obj.proDlRangeConnections === 6 ||
    obj.proDlRangeConnections === 8
  ) {
    patch.proDlRangeConnections = obj.proDlRangeConnections;
  }
  if (obj.proDlQueueConcurrency === 1 || obj.proDlQueueConcurrency === 2 || obj.proDlQueueConcurrency === 3) {
    patch.proDlQueueConcurrency = obj.proDlQueueConcurrency;
  }
  const silenceDb = clampInt(obj.proAudioSilenceThresholdDb, -80, -5);
  if (silenceDb !== null) patch.proAudioSilenceThresholdDb = silenceDb;

  const imgQ = clampInt(obj.proImageDefaultQuality, 1, 100);
  if (imgQ !== null) patch.proImageDefaultQuality = imgQ;

  const imgKb = clampInt(obj.proImageDefaultTargetKb, 10, 50000);
  if (imgKb !== null) patch.proImageDefaultTargetKb = imgKb;

  const bgTol = clampInt(obj.proImageBgTolerance, 0, 100);
  if (bgTol !== null) patch.proImageBgTolerance = bgTol;

  const fontScale = clampInt(obj.devGlobalFontScale, 75, 150);
  if (fontScale !== null) patch.devGlobalFontScale = fontScale;

  const letterSp = clampFloat(obj.devLetterSpacing, -2, 6);
  if (letterSp !== null) patch.devLetterSpacing = letterSp;

  if (obj.devGlobalRadius === null) {
    patch.devGlobalRadius = null;
  } else {
    const rad = clampInt(obj.devGlobalRadius, 0, 32);
    if (rad !== null) patch.devGlobalRadius = rad;
  }
  if (obj.devGlassBlur === null) {
    patch.devGlassBlur = null;
  } else {
    const blur = clampInt(obj.devGlassBlur, 0, 40);
    if (blur !== null) patch.devGlassBlur = blur;
  }
  const animSpd = clampFloat(obj.devAnimationSpeed, 0.25, 3);
  if (animSpd !== null) patch.devAnimationSpeed = animSpd;

  const hueRot = clampInt(obj.devGlobalHueRotate, -180, 180);
  if (hueRot !== null) patch.devGlobalHueRotate = hueRot;

  // Arrays
  const isStringArray = (v: unknown): v is string[] =>
    Array.isArray(v) && v.every((item) => typeof item === 'string' && item.length <= 120);

  if (isStringArray(obj.mainWheelItems) && obj.mainWheelItems.length > 0 && obj.mainWheelItems.length <= 24) {
    patch.mainWheelItems = obj.mainWheelItems;
  }
  const validSuites = new Set(['audio_studio', 'image_pro', 'pdf_organize', 'archive', 'pipeline', 'qr_studio']);
  if (Array.isArray(obj.proSuitesOrder)) {
    const filtered = obj.proSuitesOrder.filter(
      (s): s is 'audio_studio' | 'image_pro' | 'pdf_organize' | 'archive' | 'pipeline' | 'qr_studio' =>
        typeof s === 'string' && validSuites.has(s)
    );
    if (filtered.length > 0) patch.proSuitesOrder = filtered;
  }
  if (isStringArray(obj.proHiddenSuites) && obj.proHiddenSuites.length <= 20) {
    patch.proHiddenSuites = obj.proHiddenSuites;
  }
  const rawSbCats = obj.proDlSponsorBlockCats ?? obj.proDlSponsorBlockCategories;
  if (isStringArray(rawSbCats) && rawSbCats.length <= 20) {
    patch.proDlSponsorBlockCats = rawSbCats;
  }
  const validAudioFx = new Set<AudioEffectModelId>([
    'warm_tape',
    'lofi_chill',
    'subtle_echo',
    'noise_reduction_lite',
    'vocal_enhancer',
  ]);
  if (Array.isArray(obj.proAudioEffectQueue)) {
    patch.proAudioEffectQueue = obj.proAudioEffectQueue.filter(
      (x): x is AudioEffectModelId => typeof x === 'string' && validAudioFx.has(x as AudioEffectModelId)
    );
  }

  // Nested objects: wheelConfig & videoEditorSizing
  if (obj.wheelConfig && typeof obj.wheelConfig === 'object' && !Array.isArray(obj.wheelConfig)) {
    const wc = obj.wheelConfig as Record<string, unknown>;
    const isWheelMode = (v: unknown): v is WheelDisplayMode => v === 'smart' || v === 'pinned' || v === 'all';
    const nextWc: Partial<WheelConfigPrefs> = {};
    if (isWheelMode(wc.mode)) nextWc.mode = wc.mode;
    if (isWheelMode(wc.modeConvert)) nextWc.modeConvert = wc.modeConvert;
    if (isWheelMode(wc.modeTools)) nextWc.modeTools = wc.modeTools;
    if (isWheelMode(wc.modeActions)) nextWc.modeActions = wc.modeActions;
    if (typeof wc.styleConvert === 'string') nextWc.styleConvert = normalizeWheelMenuStyle(wc.styleConvert).style;
    if (typeof wc.styleTools === 'string') nextWc.styleTools = normalizeWheelMenuStyle(wc.styleTools).style;
    if (typeof wc.styleActions === 'string') nextWc.styleActions = normalizeWheelMenuStyle(wc.styleActions).style;
    if (typeof wc.styleMain === 'string') nextWc.styleMain = normalizeWheelMenuStyle(wc.styleMain).style;
    if (isStringArray(wc.pinnedConvert) && wc.pinnedConvert.length <= 32) nextWc.pinnedConvert = wc.pinnedConvert;
    if (isStringArray(wc.pinnedTools) && wc.pinnedTools.length <= 32) nextWc.pinnedTools = wc.pinnedTools;
    if (isStringArray(wc.pinnedActions) && wc.pinnedActions.length <= 32) nextWc.pinnedActions = wc.pinnedActions;
    if (Object.keys(nextWc).length > 0) {
      patch.wheelConfig = {
        ...DEFAULT_PREFS.wheelConfig!,
        ...nextWc,
      };
    }
  }

  if (obj.videoEditorSizing && typeof obj.videoEditorSizing === 'object' && !Array.isArray(obj.videoEditorSizing)) {
    const ves = obj.videoEditorSizing as Record<string, unknown>;
    const hasValidKey = ['dockTabHeight', 'controlBtnSize', 'colorSwatchSize', 'watermarkGridHeight'].some(
      (k) => typeof ves[k] === 'number' && Number.isFinite(ves[k] as number)
    );
    if (hasValidKey) {
      patch.videoEditorSizing = clampVideoEditorSizing(ves as Prefs['videoEditorSizing']);
    }
  }

  return Object.keys(patch).length > 0 ? patch : null;
}

const RadialGauge: React.FC<{
  pct: number;
  label: string;
  value: string;
  accent: string;
  accentEnd: string;
  muted: string;
}> = ({pct, label, value, accent, accentEnd, muted}) => {
  const r = 24;
  const circ = 2 * Math.PI * r;
  const clamped = Math.min(100, Math.max(0, pct));
  const offset = circ - (clamped / 100) * circ;
  const gradId = React.useId();

  return (
    <div className="flex items-center gap-2.5">
      <svg width="60" height="60" viewBox="0 0 60 60" className="shrink-0">
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={accent} />
            <stop offset="100%" stopColor={accentEnd} />
          </linearGradient>
        </defs>
        <circle cx="30" cy="30" r={r} fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth="5.5" />
        <circle
          cx="30"
          cy="30"
          r={r}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth="5.5"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          transform="rotate(-90 30 30)"
          style={{transition: 'stroke-dashoffset 280ms ease'}}
        />
        <text x="30" y="33" textAnchor="middle" fill="currentColor" fontSize="12" fontWeight="700">
          {value}
        </text>
      </svg>
      <div className="min-w-0">
        <div className="text-[11px] font-semibold leading-tight" style={{color: muted}}>
          {label}
        </div>
        <div className="text-xs font-bold">{clamped}%</div>
      </div>
    </div>
  );
};

const FpsSparkline: React.FC<{values: number[]; accent: string; accentSoft: string}> = ({
  values,
  accent,
  accentSoft,
}) => {
  const w = 140;
  const h = 34;
  const pts = values.length >= 2 ? values : [60, 60];
  const step = w / Math.max(1, pts.length - 1);
  const coords = pts.map((v, i) => {
    const x = i * step;
    const y = h - 4 - (Math.min(65, Math.max(0, v)) / 65) * (h - 8);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const line = `M ${coords.join(' L ')}`;
  const area = `${line} L ${w},${h} L 0,${h} Z`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-8 w-full overflow-visible">
      <path d={area} fill={accentSoft} />
      <path d={line} fill="none" stroke={accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};

export const AdminPanel: React.FC<AdminPanelProps> = ({
  prefs,
  lang,
  appVersion,
  onChangePrefs,
  onShowToast,
}) => {
  const tr = useCallback((tTr: string, tEn: string) => (lang === 'tr' ? tTr : tEn), [lang]);
  const [activeTab, setActiveTab] = useState<AdminTabId>('overview');

  const [themeId, setThemeId] = useState<AdminThemeId>(() => {
    try {
      const raw = window.localStorage.getItem(DESIGN_KEY) || window.localStorage.getItem(LEGACY_DESIGN_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {activeTheme?: AdminThemeId};
        if (parsed.activeTheme && ADMIN_THEMES.some((t) => t.id === parsed.activeTheme)) {
          return parsed.activeTheme;
        }
      }
    } catch {
      // Ignore parse errors
    }
    return 'obsidian';
  });

  const [adminOled, setAdminOled] = useState<boolean>(() => {
    try {
      const raw = window.localStorage.getItem(DESIGN_KEY) || window.localStorage.getItem(LEGACY_DESIGN_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {adminOled?: boolean};
        return Boolean(parsed.adminOled);
      }
    } catch {
      // Ignore parse errors
    }
    return false;
  });

  const baseTheme = ADMIN_THEMES.find((t) => t.id === themeId) ?? ADMIN_THEMES[0];
  const activeTheme: AdminThemeDef = adminOled
    ? {
        ...baseTheme,
        bg: '#000000',
        card: '#08080D',
        inset: '#000000',
      }
    : baseTheme;

  const [telemetry, setTelemetry] = useState<RuntimeTelemetry>(() => {
    const fs = getFilmstripCacheStats();
    const conn = (navigator as Navigator & {connection?: {effectiveType?: string; downlink?: number; rtt?: number}}).connection;
    return {
      fps: 60,
      fpsHistory: [60, 60, 60],
      frameJitterMs: 0,
      domNodes: typeof document !== 'undefined' ? document.querySelectorAll('*').length : 0,
      heapUsedMb: null,
      heapLimitMb: null,
      viewport: typeof window !== 'undefined' ? `${window.innerWidth}×${window.innerHeight}` : '—',
      dpr: typeof window !== 'undefined' ? Number((window.devicePixelRatio || 1).toFixed(2)) : 1,
      online: typeof navigator !== 'undefined' ? navigator.onLine : true,
      netType: conn?.effectiveType ? conn.effectiveType.toUpperCase() : '—',
      netDownlink: typeof conn?.downlink === 'number' ? conn.downlink : null,
      netRtt: typeof conn?.rtt === 'number' ? conn.rtt : null,
      storageUsedMb: null,
      storageQuotaMb: null,
      filmstripCached: fs.cachedFrames,
      filmstripPending: fs.pendingJobs,
      filmstripRunners: fs.activeRunners,
    };
  });

  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [lsKeys, setLsKeys] = useState<StorageKeyInfo[]>([]);
  const [cacheNames, setCacheNames] = useState<string[]>([]);
  const [swCount, setSwCount] = useState<number>(0);
  const [errorLogs, setErrorLogs] = useState<AdminErrorLogEntry[]>(() => getAdminErrorLogs());
  const [expandedErrorIds, setExpandedErrorIds] = useState<Record<string, boolean>>({});
  const [confirmClearErrors, setConfirmClearErrors] = useState(false);
  const [exportingErrorLogs, setExportingErrorLogs] = useState<'txt' | 'json' | 'share' | null>(null);

  const [wireframe, setWireframe] = useState<boolean>(
    () => Boolean(prefs.devLayoutWireframe) || (typeof document !== 'undefined' && document.documentElement.dataset.devWireframe === 'on')
  );
  const [hitboxes, setHitboxes] = useState<boolean>(
    () => Boolean(prefs.devTouchHitboxOverlay) || (typeof document !== 'undefined' && document.documentElement.dataset.devHitboxes === 'on')
  );
  const [gridOverlay, setGridOverlay] = useState<boolean>(
    () => Boolean(prefs.devPixelGrid) || (typeof document !== 'undefined' && document.documentElement.dataset.devGrid === 'on')
  );
  const [inspectedKey, setInspectedKey] = useState<{key: string; value: string} | null>(null);
  const [probeHistory, setProbeHistory] = useState<Array<{url: string; status: string; ms: number}>>([]);
  const [batteryInfo, setBatteryInfo] = useState<{pct: number; charging: boolean} | null>(null);
  const [customCssOpen, setCustomCssOpen] = useState(false);
  const [customCssDraft, setCustomCssDraft] = useState<string>(() => prefs.devCustomCss ?? '');

  const instantAnim = prefs.devAnimationSpeed === 0;
  const animDurationMs =
    prefs.devAnimationSpeed === 0
      ? 40
      : typeof prefs.devAnimationSpeed === 'number' && prefs.devAnimationSpeed > 0
        ? Math.max(40, Math.min(700, Math.round(220 / prefs.devAnimationSpeed)))
        : 220;
  const monoFont = prefs.devFontFamily === 'mono';
  const visionMode: DevColorVisionMode = prefs.devColorVisionMode ?? 'none';
  const radiusPx = typeof prefs.devGlobalRadius === 'number' ? prefs.devGlobalRadius : 24;
  const blurPx = typeof prefs.devGlassBlur === 'number' ? prefs.devGlassBlur : 12;

  const latestPrefsRef = React.useRef(prefs);
  latestPrefsRef.current = prefs;

  useEffect(() => {
    setCustomCssDraft(prefs.devCustomCss ?? '');
  }, [prefs.devCustomCss]);

  const [overflowList, setOverflowList] = useState<string[] | null>(null);
  const [diagRunning, setDiagRunning] = useState(false);
  const [diagResults, setDiagResults] = useState<DiagCheckResult[]>([]);
  const [readiness, setReadiness] = useState<DeviceReadinessReport | null>(null);
  const [mediaBench, setMediaBench] = useState<{
    running: boolean;
    canvasMs: number | null;
    webpKb: number | null;
    audioRate: number | null;
  }>({running: false, canvasMs: null, webpKb: null, audioRate: null});

  const [probeUrl, setProbeUrl] = useState<string>(prefs.serverUrl || 'https://api.github.com');
  const [urlProbeRes, setUrlProbeRes] = useState<{loading: boolean; status: string | null; ms: number | null}>({
    loading: false,
    status: null,
    ms: null,
  });
  const [serverProbe, setServerProbe] = useState<{
    loading: boolean;
    latencyMs: number | null;
    health: ServerHealth | null;
    error: string | null;
  }>({loading: false, latencyMs: null, health: null, error: null});

  const [snapshots, setSnapshots] = useState<PrefsSnapshot[]>(() => {
    try {
      const raw = window.localStorage.getItem(SNAPSHOTS_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return arr.slice(0, 8);
      }
    } catch {
      // Ignore parse errors
    }
    return [];
  });
  const [importJsonText, setImportJsonText] = useState('');
  const [showImportBox, setShowImportBox] = useState(false);
  const [copiedPrefs, setCopiedPrefs] = useState(false);
  const [confirmPrompt, setConfirmPrompt] = useState<{
    title: string;
    detail: string;
    onConfirm: () => void;
  } | null>(null);
  const netAbortRef = React.useRef<AbortController | null>(null);

  const persistAdminDesign = (nextThemeId: AdminThemeId, nextAdminOled: boolean) => {
    try {
      window.localStorage.setItem(
        DESIGN_KEY,
        JSON.stringify({
          activeTheme: nextThemeId,
          previousTheme: themeId,
          adminOled: nextAdminOled,
          savedAt: new Date().toISOString(),
        })
      );
    } catch {
      // Ignore storage errors
    }
  };

  const selectTheme = (nextId: AdminThemeId) => {
    setThemeId(nextId);
    persistAdminDesign(nextId, adminOled);
  };

  const toggleAdminOled = () => {
    const nextOled = !adminOled;
    setAdminOled(nextOled);
    persistAdminDesign(themeId, nextOled);
  };

  const scanLocalStorage = useCallback(() => {
    const list: StorageKeyInfo[] = [];
    try {
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const key = window.localStorage.key(i);
        if (!key) continue;
        const val = window.localStorage.getItem(key) || '';
        list.push({
          key,
          bytes: (key.length + val.length) * 2,
          protected: !isTempStorageKey(key),
        });
      }
      list.sort((a, b) => b.bytes - a.bytes);
    } catch {
      // Ignore storage errors
    }
    setLsKeys(list);
  }, []);

  const refreshAsyncStats = useCallback(async () => {
    let storageUsedMb: number | null = null;
    let storageQuotaMb: number | null = null;
    try {
      if (navigator.storage?.estimate) {
        const est = await navigator.storage.estimate();
        storageUsedMb = formatMb(est.usage);
        storageQuotaMb = formatMb(est.quota);
      }
    } catch {
      // Ignore storage estimate unavailability
    }
    try {
      setProjects(await listNleProjectsIdb());
    } catch {
      setProjects([]);
    }
    try {
      if ('caches' in window) setCacheNames(await caches.keys());
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        setSwCount(regs.length);
      }
    } catch {
      // Ignore SW/Cache errors
    }
    scanLocalStorage();
    try {
      const navBat = navigator as Navigator & {
        getBattery?: () => Promise<{level: number; charging: boolean}>;
      };
      if (navBat.getBattery) {
        const b = await navBat.getBattery();
        setBatteryInfo({pct: Math.round(b.level * 100), charging: b.charging});
      }
    } catch {
      // Ignore Battery API errors
    }
    const fs = getFilmstripCacheStats();
    setTelemetry((prev) => ({
      ...prev,
      storageUsedMb,
      storageQuotaMb,
      filmstripCached: fs.cachedFrames,
      filmstripPending: fs.pendingJobs,
      filmstripRunners: fs.activeRunners,
    }));
  }, [scanLocalStorage]);

  useEffect(() => {
    void refreshAsyncStats();
  }, [refreshAsyncStats]);

  useEffect(() => {
    installGlobalAdminErrorListeners();
    setErrorLogs(getAdminErrorLogs());
    const unsubLogs = subscribeAdminErrorLogs(() => {
      setErrorLogs(getAdminErrorLogs());
    });
    return () => {
      unsubLogs();
      netAbortRef.current?.abort();
      const root = document.documentElement;
      delete root.dataset.devGrid;
      const latest = latestPrefsRef.current;
      applyThemeTokens(latest.theme, latest.preset, latest);
    };
  }, []);

  useEffect(() => {
    const navPerf = navigator as Navigator & {deviceMemory?: number};
    const sampleIntervalMs =
      (navigator.hardwareConcurrency || 4) < 4 || (navPerf.deviceMemory ?? 4) < 4 ? 1500 : 750;
    let rafId = 0;
    let frames = 0;
    let windowStart = performance.now();
    let lastFrame = windowStart;
    let maxJitter = 0;

    const tick = (now: number) => {
      if (!document.hidden) {
        frames += 1;
        const frameDelta = now - lastFrame;
        if (frameDelta < 250) {
          maxJitter = Math.max(maxJitter, Math.abs(frameDelta - 16.67));
        }
        lastFrame = now;
        const elapsed = now - windowStart;
        if (elapsed >= sampleIntervalMs) {
          const fps = Math.max(1, Math.min(240, Math.round((frames * 1000) / elapsed)));
          const jitter = Number(maxJitter.toFixed(1));
          frames = 0;
          maxJitter = 0;
          windowStart = now;

          const perfMem = (
            performance as Performance & {
              memory?: {usedJSHeapSize: number; jsHeapSizeLimit: number};
            }
          ).memory;
          const fs = getFilmstripCacheStats();
          const conn = (navigator as Navigator & {connection?: {effectiveType?: string; downlink?: number; rtt?: number}}).connection;

          setTelemetry((prev) => ({
            ...prev,
            fps,
            fpsHistory: [...prev.fpsHistory.slice(-17), fps],
            frameJitterMs: jitter,
            domNodes: document.querySelectorAll('*').length,
            heapUsedMb: perfMem ? formatMb(perfMem.usedJSHeapSize) : null,
            heapLimitMb: perfMem ? formatMb(perfMem.jsHeapSizeLimit) : null,
            viewport: `${window.innerWidth}×${window.innerHeight}`,
            dpr: Number((window.devicePixelRatio || 1).toFixed(2)),
            online: navigator.onLine,
            netType: conn?.effectiveType ? conn.effectiveType.toUpperCase() : '—',
            netDownlink: typeof conn?.downlink === 'number' ? conn.downlink : null,
            netRtt: typeof conn?.rtt === 'number' ? conn.rtt : null,
            filmstripCached: fs.cachedFrames,
            filmstripPending: fs.pendingJobs,
            filmstripRunners: fs.activeRunners,
          }));
        }
      } else {
        frames = 0;
        maxJitter = 0;
        windowStart = now;
        lastFrame = now;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const toggleWireframe = () => {
    const next = !wireframe;
    setWireframe(next);
    onChangePrefs((p) => ({...p, devLayoutWireframe: next}));
  };

  const toggleHitboxes = () => {
    const next = !hitboxes;
    setHitboxes(next);
    onChangePrefs((p) => ({...p, devTouchHitboxOverlay: next}));
  };

  const toggleGridOverlay = () => {
    const next = !gridOverlay;
    setGridOverlay(next);
    if (next) document.documentElement.dataset.devGrid = 'on';
    else delete document.documentElement.dataset.devGrid;
  };

  const toggleInstantAnim = () => {
    onChangePrefs((p) => ({...p, devAnimationSpeed: p.devAnimationSpeed === 0 ? 1 : 0}));
  };

  const handleAnimDuration = (ms: number) => {
    const nextSpeed = ms === 220 ? 1 : Number(Math.max(0.25, Math.min(2.5, 220 / ms)).toFixed(2));
    onChangePrefs((p) => ({...p, devAnimationSpeed: nextSpeed}));
  };

  const toggleMonoFont = () => {
    onChangePrefs((p) => ({...p, devFontFamily: p.devFontFamily === 'mono' ? 'default' : 'mono'}));
  };

  const selectVisionMode = (mode: DevColorVisionMode) => {
    onChangePrefs((p) => ({...p, devColorVisionMode: mode}));
  };

  const handleRadiusChange = (val: number) => {
    onChangePrefs((p) => ({...p, devGlobalRadius: val}));
  };

  const handleBlurChange = (val: number) => {
    onChangePrefs((p) => ({...p, devGlassBlur: val}));
  };

  const resetVisualFlags = () => {
    setWireframe(false);
    setHitboxes(false);
    setGridOverlay(false);
    setOverflowList(null);
    setCustomCssDraft('');
    delete document.documentElement.dataset.devGrid;
    onChangePrefs((p) => ({
      ...p,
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
      devLayoutWireframe: false,
      devTouchHitboxOverlay: false,
      devPixelGrid: false,
      devCrtScanlines: false,
      devColorVisionMode: 'none',
      devCustomCss: '',
    }));
    onShowToast?.(tr('Görsel ayarlar sıfırlandı.', 'Visual overrides reset.'));
  };

  const scanHorizontalOverflow = () => {
    const vw = window.innerWidth;
    const hits: string[] = [];
    const els = document.querySelectorAll('body *');
    for (let i = 0; i < els.length; i += 1) {
      const el = els[i] as HTMLElement;
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0 && rect.right > vw + 1.5) {
        const tag = el.tagName.toLowerCase();
        const cls = typeof el.className === 'string' ? el.className.split(/\s+/).slice(0, 2).join('.') : '';
        hits.push(`${tag}${cls ? `.${cls}` : ''} (+${Math.round(rect.right - vw)}px)`);
        if (hits.length >= 12) break;
      }
    }
    setOverflowList(hits);
  };

  const runEightDiagnostics = async () => {
    setDiagRunning(true);
    const withStepTimeout = <T,>(promise: Promise<T>, ms: number, timeoutMessage: string): Promise<T> =>
      new Promise<T>((resolve, reject) => {
        const timer = window.setTimeout(() => reject(new Error(timeoutMessage)), ms);
        promise.then(
          (val) => {
            window.clearTimeout(timer);
            resolve(val);
          },
          (err) => {
            window.clearTimeout(timer);
            reject(err);
          }
        );
      });

    try {
      const results: DiagCheckResult[] = [];
      const runStep = async (id: string, name: string, fn: () => Promise<string>, timeoutMs = 4000) => {
        const t0 = performance.now();
        try {
          const detail = await withStepTimeout(fn(), timeoutMs, tr('Zaman aşımı', 'Timed out'));
          results.push({id, name, ok: true, ms: Math.max(1, Math.round(performance.now() - t0)), detail});
        } catch (e) {
          results.push({
            id,
            name,
            ok: false,
            ms: Math.max(1, Math.round(performance.now() - t0)),
            detail: e instanceof Error ? e.message : 'Fail',
          });
        }
      };

      await runStep('idb', 'IndexedDB', async () => {
        const list = await listNleProjectsIdb();
        return `${list.length} ${tr('proje', 'projects')}`;
      });
      await runStep('ls', 'LocalStorage', async () => {
        const probeK = '__morph_diag_probe__';
        window.localStorage.setItem(probeK, '1');
        window.localStorage.removeItem(probeK);
        return `${window.localStorage.length} ${tr('anahtar', 'keys')}`;
      });
      await runStep('canvas', 'Canvas 2D', async () => {
        const c = document.createElement('canvas');
        c.width = 64;
        c.height = 64;
        const ctx = c.getContext('2d');
        if (!ctx) throw new Error('No 2D ctx');
        ctx.fillRect(0, 0, 64, 64);
        c.width = 0;
        c.height = 0;
        return '64×64 OK';
      });
      await runStep('audio', 'WebAudio', async () => {
        const Ctx = window.AudioContext || (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
        if (!Ctx) throw new Error('Unsupported');
        const ac = new Ctx();
        const rate = ac.sampleRate;
        await withStepTimeout(ac.close().catch(() => {}), 1200, 'close timeout').catch(() => {});
        return `${rate} Hz`;
      });
      await runStep('crypto', 'WebCrypto', async () => {
        if (!window.crypto?.subtle) {
          throw new Error(tr('HTTPS gerekli', 'HTTPS required'));
        }
        const buf = new Uint8Array([1, 2, 3, 4]);
        const dig = await window.crypto.subtle.digest('SHA-256', buf);
        return `SHA-256 (${dig.byteLength}B)`;
      });
      await runStep('sw', 'Service Worker', async () => {
        if (!('serviceWorker' in navigator)) return tr('Devre dışı', 'Disabled');
        const regs = await navigator.serviceWorker.getRegistrations();
        return `${regs.length} ${tr('kayıt', 'reg')}`;
      });
      await runStep('storage', 'Storage API', async () => {
        if (!navigator.storage?.estimate) throw new Error('Unavailable');
        const est = await navigator.storage.estimate();
        return `${formatMb(est.usage) ?? 0} MB`;
      });
      await runStep(
        'net',
        tr('Sunucu', 'Server'),
        async () => {
          if (!prefs.serverUrl?.trim()) return tr('Yerel mod', 'Local mode');
          const h = await checkServerHealth(prefs.serverUrl, prefs.serverToken, 4500);
          if (!h.ok) throw new Error('Degraded');
          return 'HTTP OK';
        },
        5000
      );

      setDiagResults(results);

      // Build comprehensive Device Readiness & Subsystem Health Analyzer
      const nav = navigator as Navigator & {deviceMemory?: number};
      const cpuCores = typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null;
      const deviceMemoryGb = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null;
      const wasm = typeof WebAssembly === 'object';
      const crossOriginIsolated = Boolean(window.crossOriginIsolated);
      const nativeFfmpegProbe = await withStepTimeout(
        probeNativeFfmpegAvailable(),
        4000,
        'Native FFmpeg probe timeout'
      ).catch(() => ({available: false, binaryPath: ''}));
      const nativeFfmpegActive = nativeFfmpegProbe.available;

      let webgl2 = false;
      let gpuRenderer = tr('Bilinmiyor', 'Unknown');
      try {
        const glCanvas = document.createElement('canvas');
        const gl = glCanvas.getContext('webgl2') || glCanvas.getContext('webgl');
        if (gl) {
          webgl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
          const dbg = gl.getExtension('WEBGL_debug_renderer_info');
          if (dbg) {
            const raw = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
            if (typeof raw === 'string' && raw.trim()) gpuRenderer = raw.trim().slice(0, 64);
          } else {
            gpuRenderer = webgl2 ? 'WebGL 2.0' : 'WebGL 1.0';
          }
        }
      } catch {
        // Ignore WebGL probe errors
      }

      let freeStorageMb: number | null = null;
      try {
        if (navigator.storage?.estimate) {
          const est = await withStepTimeout(navigator.storage.estimate(), 2500, 'storage timeout');
          if (typeof est.quota === 'number' && typeof est.usage === 'number') {
            freeStorageMb = formatMb(Math.max(0, est.quota - est.usage));
          }
        }
      } catch {
        // Ignore storage errors
      }

      const lowCpu = cpuCores !== null && cpuCores < 4;
      const lowRam = deviceMemoryGb !== null && deviceMemoryGb < 3;
      const lowDisk = freeStorageMb !== null && freeStorageMb < 300;
      const overallVerdict: 'optimal' | 'balanced' | 'limited' =
        !wasm || lowRam || lowDisk ? 'limited' : lowCpu || !webgl2 ? 'balanced' : 'optimal';

      const overallSummary =
        overallVerdict === 'optimal'
          ? tr(
              'Donanım ve motorlar tüm video, görsel, PDF ve ses araçları için hazır.',
              'Hardware and engines are ready for all video, image, PDF, and audio tools.'
            )
          : overallVerdict === 'balanced'
            ? tr(
                'Cihaz Morph için yeterli; çok katmanlı ağır video kurgularında 720p/1080p ve proxy önerilir.',
                'Device is sufficient for Morph; 720p/1080p and proxy mode are recommended for heavy multi-track edits.'
              )
            : tr(
                'Donanım veya depolama alanı sınırlı. Büyük dosyalarda parça sayısını düşük tutmanız ve geçici önbelleği temizlemeniz önerilir.',
                'Hardware or free storage is limited. Keep clip sizes modest and clear temporary caches regularly.'
              );

      const idbOk = results.find((r) => r.id === 'idb')?.ok ?? false;
      const canvasOk = results.find((r) => r.id === 'canvas')?.ok ?? false;
      const audioOk = results.find((r) => r.id === 'audio')?.ok ?? false;
      const netRes = results.find((r) => r.id === 'net');
      const wasmValidated =
        wasm &&
        (() => {
          try {
            return WebAssembly.validate(new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]));
          } catch {
            return false;
          }
        })();

      const subsystems: DeviceReadinessReport['subsystems'] = [
        {
          id: 'video',
          title: tr('Video Düzenleyici & FFmpeg', 'Video Editor & FFmpeg'),
          status: !wasm && !nativeFfmpegActive ? 'unsupported' : nativeFfmpegActive || wasmValidated ? 'passed' : 'fail',
          summary: nativeFfmpegActive
            ? tr('Native FFmpeg motoru hazır (çok çekirdekli).', 'Native FFmpeg engine ready (multi-core).')
            : wasmValidated
              ? crossOriginIsolated
                ? tr('WASM çekirdek doğrulaması başarılı (çoklu iş parçacığı).', 'WASM binary validation passed (multi-thread).')
                : tr('WASM çekirdek doğrulaması başarılı (tek iş parçacığı).', 'WASM binary validation passed (single-thread).')
              : tr('WebAssembly desteği doğrulanamadı.', 'WebAssembly validation failed.'),
          advice: !wasm && !nativeFfmpegActive
            ? tr('Cihaz/WebView WebAssembly desteklemiyor.', 'Device/WebView lacks WebAssembly.')
            : `${tr('native hızlandırma', 'native acceleration')}: ${nativeFfmpegActive ? tr('aktif', 'active') : tr('pasif', 'inactive')} · COI=${crossOriginIsolated ? 'true' : 'false'} · SAB=${typeof SharedArrayBuffer !== 'undefined' ? 'true' : 'false'}`,
        },
        {
          id: 'image_pdf',
          title: tr('Görsel, Canvas & PDF Motoru', 'Image, Canvas & PDF Engine'),
          status: canvasOk && webgl2 ? 'passed' : canvasOk ? 'warn' : 'fail',
          summary: `${canvasOk ? 'Canvas 2D OK' : 'Canvas Fail'} · ${gpuRenderer}`,
          advice: webgl2
            ? tr('Canvas 2D çizimi doğrulandı ve WebGL2 mevcut.', 'Canvas 2D verified and WebGL2 available.')
            : tr('WebGL2 kapalı; büyük görsellerde bellek sınırı devrede.', 'WebGL2 unavailable; memory guard active.'),
        },
        {
          id: 'audio',
          title: tr('Ses Stüdyosu & WebAudio', 'Audio Studio & WebAudio'),
          status: audioOk ? 'passed' : 'unsupported',
          summary: audioOk
            ? `${results.find((r) => r.id === 'audio')?.detail ?? 'OK'} · ${tr('AudioContext açıldı', 'AudioContext verified')}`
            : tr('AudioContext başlatılamadı.', 'AudioContext failed to initialize.'),
          advice: audioOk
            ? tr('Kırpma, birleştirme, solma ve seslendirme aktif.', 'Trim, join, fade, and voiceover ready.')
            : tr('Tarayıcı ses izinlerini kontrol edin.', 'Check browser audio permissions.'),
        },
        {
          id: 'storage',
          title: tr('Depolama & IndexedDB', 'Storage & IndexedDB'),
          status: idbOk && !lowDisk ? 'passed' : idbOk ? 'warn' : 'fail',
          summary: `${idbOk ? 'IDB OK' : 'IDB Fail'} · ${
            freeStorageMb !== null ? `${freeStorageMb} MB ${tr('boş', 'free')}` : tr('Kota bilinmiyor', 'Unknown quota')
          }`,
          advice: lowDisk
            ? tr('Boş alan az; Disk sekmesinden geçici önbelleği temizleyin.', 'Low free space; clear temp cache in Disk tab.')
            : tr('.morph projeleri ve kitaplık kaydı sağlıklı.', '.morph projects and library storage healthy.'),
        },
        {
          id: 'network',
          title: tr('Ağ, İndirme & Platform', 'Network, Downloads & Platform'),
          status: !telemetry.online ? 'warn' : !prefs.serverUrl?.trim() ? 'passed' : netRes?.ok ? 'passed' : 'fail',
          summary: `${isNativeApp() ? 'Capacitor Android' : 'PWA / Web'} · ${
            telemetry.online ? telemetry.netType : tr('Çevrimdışı', 'Offline')
          }`,
          advice: !prefs.serverUrl?.trim()
            ? isNativeApp()
              ? tr('Yerel Android indirme ve dönüştürme motorları aktif.', 'Local Android download & conversion engines active.')
              : tr('Cihaz içi yerel mod aktif.', 'On-device local mode active.')
            : netRes?.ok
              ? tr('Sunucu sağlık kontrolü başarılı.', 'Server health check passed.')
              : tr('Sunucuya ulaşılamadı; Ağ sekmesinden kontrol edin.', 'Server unreachable; inspect in Network tab.'),
        },
      ];

      setReadiness({
        cpuCores,
        deviceMemoryGb,
        webgl2,
        gpuRenderer,
        wasm,
        crossOriginIsolated,
        freeStorageMb,
        overallVerdict,
        overallSummary,
        subsystems,
      });
    } catch (err) {
      onShowToast?.(
        tr(
          `Tanılama tamamlanamadı: ${err instanceof Error ? err.message : 'Bilinmeyen hata'}`,
          `Diagnostics failed: ${err instanceof Error ? err.message : 'Unknown error'}`
        )
      );
    } finally {
      setDiagRunning(false);
    }
  };

  const runMediaBenchmark = async () => {
    setMediaBench({running: true, canvasMs: null, webpKb: null, audioRate: null});
    const t0 = performance.now();
    let webpKb: number | null = null;
    try {
      const c = document.createElement('canvas');
      c.width = 720;
      c.height = 720;
      const ctx = c.getContext('2d');
      if (ctx) {
        const grad = ctx.createLinearGradient(0, 0, 720, 720);
        grad.addColorStop(0, activeTheme.accent);
        grad.addColorStop(1, activeTheme.accentEnd);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 720, 720);
        const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/webp', 0.82));
        if (blob) webpKb = Number((blob.size / 1024).toFixed(1));
      }
      c.width = 0;
      c.height = 0;
    } catch {
      // Ignore canvas error
    }
    const canvasMs = Math.max(1, Math.round(performance.now() - t0));

    let audioRate: number | null = null;
    try {
      const Ctx = window.AudioContext || (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
      if (Ctx) {
        const ac = new Ctx();
        audioRate = ac.sampleRate;
        await ac.close().catch(() => {});
      }
    } catch {
      // Ignore audio error
    }
    setMediaBench({running: false, canvasMs, webpKb, audioRate});
  };

  const runServerProbe = async () => {
    setServerProbe({loading: true, latencyMs: null, health: null, error: null});
    const t0 = performance.now();
    try {
      const health = await checkServerHealth(prefs.serverUrl, prefs.serverToken);
      const latencyMs = Math.max(1, Math.round(performance.now() - t0));
      setServerProbe({loading: false, latencyMs, health, error: null});
    } catch (err) {
      setServerProbe({
        loading: false,
        latencyMs: Math.max(1, Math.round(performance.now() - t0)),
        health: null,
        error: err instanceof Error ? err.message : tr('Ulaşılamadı', 'Unreachable'),
      });
    }
  };

  const runCustomUrlProbe = async (overrideUrl?: string) => {
    const target = (overrideUrl ?? probeUrl).trim();
    if (overrideUrl) setProbeUrl(overrideUrl);
    if (!/^https?:\/\//i.test(target)) {
      onShowToast?.(tr('http:// veya https:// ile başlayan URL girin.', 'Enter an http(s) URL.'));
      return;
    }
    netAbortRef.current?.abort();
    const ctrl = new AbortController();
    netAbortRef.current = ctrl;
    const timer = window.setTimeout(() => ctrl.abort(), 6000);
    setUrlProbeRes({loading: true, status: null, ms: null});
    const t0 = performance.now();
    try {
      const res = await fetch(target, {method: 'HEAD', signal: ctrl.signal});
      const ms = Math.max(1, Math.round(performance.now() - t0));
      const status = `HTTP ${res.status}`;
      setUrlProbeRes({loading: false, status, ms});
      setProbeHistory((prev) => [{url: target, status, ms}, ...prev.slice(0, 2)]);
    } catch (err) {
      const isAbort = err instanceof DOMException && err.name === 'AbortError';
      if (!isAbort) {
        try {
          await fetch(target, {method: 'HEAD', mode: 'no-cors', signal: ctrl.signal});
          const ms = Math.max(1, Math.round(performance.now() - t0));
          const status = tr('Erişilebilir (CORS)', 'Reachable (CORS)');
          setUrlProbeRes({loading: false, status, ms});
          setProbeHistory((prev) => [{url: target, status, ms}, ...prev.slice(0, 2)]);
          return;
        } catch {
          // Fall through to report actual network error / timeout
        }
      }
      const ms = Math.max(1, Math.round(performance.now() - t0));
      const status = isAbort
        ? tr('Zaman Aşımı (6s)', 'Timeout (6s)')
        : tr('Ağ Hatası / Erişilemedi', 'Network Error / Unreachable');
      setUrlProbeRes({loading: false, status, ms});
      setProbeHistory((prev) => [{url: target, status, ms}, ...prev.slice(0, 2)]);
    } finally {
      window.clearTimeout(timer);
    }
  };

  const handleSaveSnapshot = () => {
    const snap: PrefsSnapshot = {
      id: `snap_${Date.now()}`,
      label: `v${appVersion} · ${new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})}`,
      savedAt: Date.now(),
      prefs: {...prefs},
    };
    const next = [snap, ...snapshots].slice(0, 6);
    try {
      window.localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(next));
      setSnapshots(next);
      onShowToast?.(tr('Anlık görüntü kaydedildi.', 'Snapshot saved.'));
    } catch {
      onShowToast?.(tr('Anlık görüntü kaydedilemedi (depolama dolu).', 'Could not save snapshot (storage full).'));
    }
  };

  const handleRestoreSnapshot = (snap: PrefsSnapshot) => {
    const changedKeys = (Object.keys(snap.prefs) as Array<keyof Prefs>).filter(
      (k) => snap.prefs[k] !== prefs[k]
    );
    setConfirmPrompt({
      title: tr('Ayar Anlık Görüntüsünü Geri Yükle', 'Restore Settings Snapshot'),
      detail:
        changedKeys.length > 0
          ? `${tr('Değişecek ayarlar', 'Changed keys')}: ${changedKeys.slice(0, 8).join(', ')}${changedKeys.length > 8 ? ` (+${changedKeys.length - 8})` : ''}`
          : tr('Tüm ayarlar mevcut değerlerle aynı.', 'All settings match current values.'),
      onConfirm: () => {
        onChangePrefs((prev) => ({...prev, ...snap.prefs}));
        onShowToast?.(tr('Anlık görüntü geri yüklendi.', 'Snapshot restored.'));
      },
    });
  };

  const handleDeleteSnapshot = (id: string) => {
    const next = snapshots.filter((s) => s.id !== id);
    try {
      window.localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(next));
      setSnapshots(next);
    } catch {
      onShowToast?.(tr('Anlık görüntü silinemedi (depolama hatası).', 'Could not delete snapshot (storage error).'));
    }
  };

  const handleClearFilmstrip = () => {
    clearFilmstripCache();
    void refreshAsyncStats();
    onShowToast?.(tr('Filmstrip önbelleği temizlendi.', 'Filmstrip cache cleared.'));
  };

  const handleClearTempStorage = () => {
    const tempItems = lsKeys.filter((k) => !k.protected);
    if (tempItems.length === 0) {
      onShowToast?.(tr('Silinecek geçici anahtar yok (tüm kullanıcı verileri korunuyor).', 'No temporary keys to clear.'));
      return;
    }
    setConfirmPrompt({
      title: tr('Geçici Anahtarları Temizle', 'Clear Temporary Keys'),
      detail: `${tr('Silinecek geçici kayıtlar', 'Temp keys to remove')}: ${tempItems.map((t) => t.key).join(', ')}`,
      onConfirm: () => {
        let removed = 0;
        try {
          for (const item of tempItems) {
            window.localStorage.removeItem(item.key);
            removed += 1;
          }
        } catch {
          // Ignore storage errors
        }
        void refreshAsyncStats();
        onShowToast?.(tr(`${removed} geçici anahtar silindi.`, `Cleared ${removed} temp keys.`));
      },
    });
  };

  const handleClearAppCaches = () => {
    setConfirmPrompt({
      title: tr('Uygulama Önbelleğini (Cache) Temizle', 'Clear App Cache Storage'),
      detail: tr(
        'Çevrimdışı önbelleğe alınmış varlıklar silinir; bir sonraki açılışta yeniden indirilir. Kullanıcı verileri ve projeler etkilenmez.',
        'Clears cached offline assets; they will re-download on next load. User data and projects stay safe.'
      ),
      onConfirm: () => {
        void (async () => {
          try {
            if ('caches' in window) {
              const keys = await caches.keys();
              await Promise.all(keys.map((k) => caches.delete(k)));
            }
            await refreshAsyncStats();
            onShowToast?.(tr('Uygulama Cache Storage temizlendi.', 'App Cache Storage cleared.'));
          } catch {
            onShowToast?.(tr('Önbellek temizlenemedi.', 'Failed to clear caches.'));
          }
        })();
      },
    });
  };

  const handleUnregisterSw = () => {
    setConfirmPrompt({
      title: tr('Service Worker Kayıtlarını Kaldır', 'Unregister Service Workers'),
      detail: tr(
        'Çevrimdışı PWA desteği ve arka plan güncelleme kontrolü bir sonraki sayfa yenilemesine kadar devre dışı kalır.',
        'Offline PWA support and update checks will pause until next reload.'
      ),
      onConfirm: () => {
        void (async () => {
          try {
            if ('serviceWorker' in navigator) {
              const regs = await navigator.serviceWorker.getRegistrations();
              await Promise.all(regs.map((r) => r.unregister()));
            }
            await refreshAsyncStats();
            onShowToast?.(tr('Service Worker kayıtları kaldırıldı.', 'Service Workers unregistered.'));
          } catch {
            onShowToast?.(tr('SW kaldırılamadı.', 'Failed to unregister SW.'));
          }
        })();
      },
    });
  };

  const handleDeleteProject = (proj: ProjectItem) => {
    setConfirmPrompt({
      title: tr('Projeyi Kalıcı Olarak Sil', 'Permanently Delete Project'),
      detail: tr(
        `"${proj.projectName}" projesi silinecek. Bu işlem geri alınamaz.`,
        `Project "${proj.projectName}" will be permanently deleted. This cannot be undone.`
      ),
      onConfirm: () => {
        void (async () => {
          try {
            await deleteNleProjectIdb(proj.projectId);
            await refreshAsyncStats();
            onShowToast?.(tr('Proje silindi.', 'Project deleted.'));
          } catch {
            onShowToast?.(tr('Silinemedi.', 'Delete failed.'));
          }
        })();
      },
    });
  };

  const copyTextSafely = useCallback(
    async (txt: string): Promise<boolean> => {
      let copiedOk = false;
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(txt);
          copiedOk = true;
        }
      } catch {
        copiedOk = false;
      }
      if (!copiedOk) {
        try {
          const ta = document.createElement('textarea');
          ta.value = txt;
          ta.setAttribute('readonly', '');
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          copiedOk = document.execCommand('copy');
          document.body.removeChild(ta);
        } catch {
          copiedOk = false;
        }
      }
      return copiedOk;
    },
    []
  );

  const handleCopyPrefs = async () => {
    try {
      const safePrefs = {
        ...prefs,
        serverToken: prefs.serverToken ? '***' : '',
        cobaltApiKey: prefs.cobaltApiKey ? '***' : '',
        proDlDebridApiKey: prefs.proDlDebridApiKey ? '***' : '',
      };
      await navigator.clipboard.writeText(JSON.stringify(safePrefs, null, 2));
      setCopiedPrefs(true);
      window.setTimeout(() => setCopiedPrefs(false), 1800);
      onShowToast?.(tr('JSON kopyalandı.', 'JSON copied.'));
    } catch {
      onShowToast?.(tr('Kopyalanamadı.', 'Copy failed.'));
    }
  };

  const handleDownloadPrefsJson = async () => {
    const safePrefs = {
      ...prefs,
      serverToken: prefs.serverToken ? '***' : '',
      cobaltApiKey: prefs.cobaltApiKey ? '***' : '',
      proDlDebridApiKey: prefs.proDlDebridApiKey ? '***' : '',
    };
    const blob = new Blob([JSON.stringify(safePrefs, null, 2)], {type: 'application/json'});
    try {
      const res = await saveOrDownloadBlob(blob, `morph-prefs-v${appVersion}.json`);
      onShowToast?.(
        res === 'saved'
          ? tr('Ayarlar JSON olarak kaydedildi.', 'Preferences saved as JSON.')
          : tr('Ayarlar JSON olarak indirildi.', 'Preferences downloaded as JSON.')
      );
    } catch {
      onShowToast?.(tr('Ayarlar dışa aktarılamadı.', 'Could not export preferences.'));
    }
  };

  const handleImportPrefs = () => {
    try {
      const parsed = JSON.parse(importJsonText);
      const safePatch = validateImportedPrefsPatch(parsed);
      if (!safePatch) {
        onShowToast?.(tr('Geçerli ayar alanı bulunamadı.', 'No valid preference fields found.'));
        return;
      }
      const changed = Object.keys(safePatch) as Array<keyof Prefs>;
      setConfirmPrompt({
        title: tr('Doğrulanmış JSON Ayarlarını Uygula', 'Apply Validated JSON Settings'),
        detail: `${tr('Güncellenecek alanlar', 'Fields to update')}: ${changed.join(', ')}`,
        onConfirm: () => {
          onChangePrefs((prev) => ({...prev, ...safePatch}));
          setImportJsonText('');
          setShowImportBox(false);
          onShowToast?.(tr('Doğrulanmış ayarlar uygulandı.', 'Validated settings applied.'));
        },
      });
    } catch {
      onShowToast?.(tr('Geçersiz JSON biçimi.', 'Invalid JSON syntax.'));
    }
  };

  const handleResetAllSettings = () => {
    setConfirmPrompt({
      title: tr('Tüm Ayarları Varsayılana Çevir', 'Reset All Settings to Defaults'),
      detail: tr(
        'Tüm uygulama, deneysel ve arayüz ayarları fabrika varsayılanlarına döndürülecek.',
        'All application, experimental, and UI preferences will be restored to factory defaults.'
      ),
      onConfirm: () => {
        onChangePrefs(() => ({...DEFAULT_PREFS}));
        onShowToast?.(tr('Tüm ayarlar varsayılana çevrildi.', 'All settings reset to defaults.'));
      },
    });
  };

  const fpsPct = Math.min(100, Math.max(8, Math.round((telemetry.fps / 60) * 100)));
  const heapPct =
    telemetry.heapUsedMb !== null && telemetry.heapLimitMb
      ? Math.min(100, Math.max(4, Math.round((telemetry.heapUsedMb / telemetry.heapLimitMb) * 100)))
      : 18;
  const storagePct =
    telemetry.storageUsedMb !== null && telemetry.storageQuotaMb
      ? Math.min(100, Math.max(2, Math.round((telemetry.storageUsedMb / telemetry.storageQuotaMb) * 100)))
      : 0;

  const tabs: Array<{id: AdminTabId; label: string; Icon: React.FC<{className?: string}>}> = [
    {id: 'overview', label: tr('Genel', 'Core'), Icon: Gauge},
    {id: 'design', label: tr('Tema', 'Theme'), Icon: Palette},
    {id: 'diagnostics', label: tr('Tanı', 'Diag'), Icon: Stethoscope},
    {id: 'media', label: tr('Medya', 'Media'), Icon: Film},
    {id: 'network', label: tr('Ağ', 'Net'), Icon: Globe},
    {id: 'storage', label: tr('Disk', 'Disk'), Icon: HardDrive},
    {id: 'system', label: tr('Sistem', 'Sys'), Icon: Terminal},
  ];

  const cardStyle: React.CSSProperties = {
    backgroundColor: activeTheme.card,
    border: `1px solid ${activeTheme.border}`,
    boxShadow: `0 0 0 1px ${activeTheme.accentSoft}, 0 10px 28px rgba(4, 4, 12, 0.45)`,
  };
  const insetStyle: React.CSSProperties = {
    backgroundColor: activeTheme.inset,
    border: `1px solid ${activeTheme.border}`,
  };
  const gradBar = `linear-gradient(90deg, ${activeTheme.accent}, ${activeTheme.accentEnd})`;

  const visionSwatches: ReadonlyArray<{
    id: DevColorVisionMode;
    label: string;
    c1: string;
    c2: string;
  }> = [
    {id: 'none', label: tr('Normal', 'Normal'), c1: activeTheme.accent, c2: activeTheme.accentEnd},
    {id: 'grayscale', label: tr('Gri', 'Gray'), c1: '#A1A1AA', c2: '#3F3F46'},
    {id: 'high_contrast', label: tr('Kontrast', 'High'), c1: '#FFFFFF', c2: '#18181B'},
    {id: 'protanopia', label: 'Protan', c1: '#D97706', c2: '#2563EB'},
    {id: 'deuteranopia', label: 'Deuter', c1: '#EAB308', c2: '#4F46E5'},
    {id: 'invert', label: tr('Ters', 'Invert'), c1: '#22D3EE', c2: '#F43F5E'},
  ];

  return (
    <div
      className={`mt-4 space-y-3 rounded-3xl p-2.5 sm:p-4 ${activeTheme.mono ? 'font-mono' : ''}`}
      style={{
        backgroundColor: activeTheme.bg,
        backgroundImage: adminOled
          ? 'none'
          : `radial-gradient(120% 70% at 12% 0%, ${activeTheme.accentSoft}, transparent 55%), radial-gradient(90% 55% at 92% 8%, ${activeTheme.accentGlow}, transparent 48%)`,
        border: `1px solid ${activeTheme.border}`,
        boxShadow: adminOled
          ? `0 0 0 1px ${activeTheme.accentSoft}`
          : `0 0 0 1px ${activeTheme.accentSoft}, 0 18px 48px -18px ${activeTheme.accentGlow}`,
        color: activeTheme.ink,
      }}
    >
      {/* Top Bar + 7-Icon Single-Row Switcher */}
      <section className="rounded-2xl p-3 sm:p-4" style={cardStyle}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
              style={{
                background: `linear-gradient(135deg, ${activeTheme.accentSoft}, transparent)`,
                border: `1px solid ${activeTheme.accent}`,
                color: activeTheme.accent,
              }}
            >
              <Cpu className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold tracking-wide leading-tight">
                {tr('YÖNETİCİ PANELİ', 'ADMIN PANEL')}
              </h2>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]" style={{color: activeTheme.muted}}>
                <span>v{appVersion}</span>
                <span>·</span>
                <span className="flex items-center gap-1">
                  {telemetry.online ? (
                    <Wifi className="h-3 w-3" style={{color: activeTheme.accent}} />
                  ) : (
                    <WifiOff className="h-3 w-3 text-rose-400" />
                  )}
                  {isNativeApp() ? 'Android' : 'PWA'}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void refreshAsyncStats()}
            aria-label={tr('Yenile', 'Refresh')}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition"
            style={insetStyle}
          >
            <RefreshCw className="h-4 w-4" style={{color: activeTheme.accent}} />
          </button>
        </div>

        {/* 7-Icon Single-Row Expanding Switcher */}
        <MorphTabBar
          dense
          ariaLabel={tr('Yönetici Paneli sekmeleri', 'Admin Panel tabs')}
          items={tabs}
          activeId={activeTab}
          onChange={setActiveTab}
          className="mt-3"
          customTheme={{
            trackBg: activeTheme.inset,
            trackBorder: activeTheme.border,
            accent: activeTheme.accent,
            accentGlow: activeTheme.accentGlow,
            muted: activeTheme.muted,
          }}
        />
      </section>

      {confirmPrompt && (
        <section
          role="alertdialog"
          aria-modal="false"
          aria-label={confirmPrompt.title}
          className="rounded-2xl p-3.5"
          style={{
            backgroundColor: activeTheme.card,
            border: `1.5px solid ${activeTheme.accent}`,
            boxShadow: `0 0 18px ${activeTheme.accentGlow}`,
          }}
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-extrabold">{confirmPrompt.title}</div>
              <p className="mt-1 text-[11px] leading-relaxed break-words" style={{color: activeTheme.muted}}>
                {confirmPrompt.detail}
              </p>
              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const fn = confirmPrompt.onConfirm;
                    setConfirmPrompt(null);
                    fn();
                  }}
                  className="flex min-h-[42px] items-center justify-center rounded-xl border border-white/15 px-3.5 py-2 text-xs font-bold whitespace-nowrap transition active:scale-95"
                  style={{background: activeTheme.btnGrad, color: activeTheme.btnInk}}
                >
                  {tr('Onayla', 'Confirm')}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmPrompt(null)}
                  className="rounded-xl px-3 py-1.5 text-xs font-semibold"
                  style={insetStyle}
                >
                  {tr('İptal', 'Cancel')}
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-3">
          {errorLogs.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab('system')}
              className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 text-left transition active:scale-[0.99]"
              style={{
                backgroundColor: 'rgba(244, 63, 94, 0.13)',
                border: '1px solid rgba(244, 63, 94, 0.34)',
                color: activeTheme.ink,
              }}
            >
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
                <span className="min-w-0 flex-1">
                  <span className="font-mono-num block truncate text-[11px] font-bold text-rose-300">
                    {errorLogs[0].code}
                    {typeof errorLogs[0].rc === 'number' ? ` · rc=${errorLogs[0].rc}` : ''}
                  </span>
                  <span className="block truncate text-[10.5px]" style={{color: activeTheme.muted}}>
                    {errorLogs[0].message}
                  </span>
                </span>
              </span>
              <span
                className="font-mono-num shrink-0 rounded-lg px-2 py-1 text-[10px] font-bold whitespace-nowrap"
                style={{backgroundColor: 'rgba(244, 63, 94, 0.24)', color: '#FFF1F2'}}
              >
                {errorLogs.length} · {tr('Logları Aç', 'Open Logs')}
              </span>
            </button>
          )}
          <section className="rounded-2xl p-3.5 sm:p-4" style={cardStyle}>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="min-w-0 rounded-xl p-2.5 sm:p-3" style={insetStyle}>
                <RadialGauge
                  pct={fpsPct}
                  label="FPS"
                  value={String(telemetry.fps)}
                  accent={activeTheme.accent}
                  accentEnd={activeTheme.accentEnd}
                  muted={activeTheme.muted}
                />
                <div className="mt-2">
                  <FpsSparkline
                    values={telemetry.fpsHistory}
                    accent={activeTheme.accent}
                    accentSoft={activeTheme.accentSoft}
                  />
                </div>
              </div>

              <div className="flex min-w-0 flex-col justify-between rounded-xl p-2.5 sm:p-3" style={insetStyle}>
                <RadialGauge
                  pct={heapPct}
                  label="JS Heap"
                  value={telemetry.heapUsedMb !== null ? `${Math.round(telemetry.heapUsedMb)}` : '—'}
                  accent={activeTheme.accentEnd}
                  accentEnd={activeTheme.accent}
                  muted={activeTheme.muted}
                />
                <div
                  className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 text-[10px] font-medium tabular-nums"
                  style={{color: activeTheme.muted}}
                >
                  <span className="inline-flex items-center gap-1 whitespace-nowrap">
                    <Layers className="h-3 w-3 shrink-0" style={{color: activeTheme.accent}} />
                    <span>{telemetry.domNodes} DOM</span>
                  </span>
                  <span className="font-mono whitespace-nowrap" style={{color: activeTheme.accentText}}>
                    {telemetry.heapUsedMb !== null ? `${Math.round(telemetry.heapUsedMb)} MB` : '—'}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="flex items-center gap-2 rounded-xl p-2.5" style={insetStyle}>
                <Film className="h-4 w-4 shrink-0" style={{color: activeTheme.accent}} />
                <div>
                  <div className="text-xs font-bold">{telemetry.filmstripCached}</div>
                  <div className="text-[10px]" style={{color: activeTheme.muted}}>
                    {tr('Kare', 'Frames')}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 rounded-xl p-2.5" style={insetStyle}>
                <Database className="h-4 w-4 shrink-0" style={{color: activeTheme.accent}} />
                <div>
                  <div className="text-xs font-bold">{projects.length}</div>
                  <div className="text-[10px]" style={{color: activeTheme.muted}}>
                    {tr('Proje', 'Proj')}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 rounded-xl p-2.5" style={insetStyle}>
                <Activity className="h-4 w-4 shrink-0" style={{color: activeTheme.accent}} />
                <div>
                  <div className="text-xs font-bold">{telemetry.frameJitterMs}ms</div>
                  <div className="text-[10px]" style={{color: activeTheme.muted}}>
                    Jitter
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 rounded-xl p-2.5" style={insetStyle}>
                <BatteryCharging className="h-4 w-4 shrink-0" style={{color: activeTheme.accent}} />
                <div>
                  <div className="text-xs font-bold">
                    {batteryInfo ? `${batteryInfo.pct}%${batteryInfo.charging ? '⚡' : ''}` : `${telemetry.dpr}x`}
                  </div>
                  <div className="text-[10px]" style={{color: activeTheme.muted}}>
                    {batteryInfo ? tr('Pil', 'Batt') : 'DPR'}
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-2xl p-3.5" style={cardStyle}>
            {(() => {
              const quickVisualTools = [
                {active: Boolean(prefs.devPerfHud), onClick: () => onChangePrefs((p) => ({...p, devPerfHud: !p.devPerfHud})), Icon: Gauge, label: 'HUD'},
                {active: wireframe, onClick: toggleWireframe, Icon: Eye, label: tr('Çizgi', 'Wire')},
                {active: hitboxes, onClick: toggleHitboxes, Icon: MousePointerClick, label: tr('Dokun', 'Hit')},
                {active: gridOverlay, onClick: toggleGridOverlay, Icon: LayoutGrid, label: tr('Izgara', 'Grid')},
                {active: monoFont, onClick: toggleMonoFont, Icon: Type, label: 'Mono'},
                {active: instantAnim, onClick: toggleInstantAnim, Icon: Zap, label: tr('Hız', 'Fast')},
              ];
              const activeCount = quickVisualTools.filter((item) => item.active).length;
              return (
                <>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-0.5">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 shrink-0" style={{color: activeTheme.accent}} />
                      <span className="break-normal text-[11px] font-semibold" style={{color: activeTheme.muted}}>
                        {tr('Görsel Testler', 'Visual Tools')}
                      </span>
                    </div>
                    {activeCount > 0 ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (prefs.devPerfHud) onChangePrefs((p) => ({...p, devPerfHud: false}));
                          if (wireframe) toggleWireframe();
                          if (hitboxes) toggleHitboxes();
                          if (gridOverlay) toggleGridOverlay();
                          if (monoFont) toggleMonoFont();
                          if (instantAnim) toggleInstantAnim();
                        }}
                        className="inline-flex min-h-[36px] shrink-0 items-center rounded-lg px-2 text-[10.5px] font-bold whitespace-nowrap transition hover:opacity-80"
                        style={{color: activeTheme.accentText}}
                      >
                        {tr(`Temizle (${activeCount})`, `Clear (${activeCount})`)}
                      </button>
                    ) : (
                      <span className="shrink-0 text-[10px] font-medium whitespace-nowrap" style={{color: activeTheme.muted}}>
                        {tr('Tümü kapalı', 'All off')}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl p-1.5 min-[380px]:grid-cols-3 sm:grid-cols-6" style={insetStyle}>
                    {quickVisualTools.map((btn) => (
                      <button
                        key={btn.label}
                        type="button"
                        aria-pressed={btn.active}
                        onClick={btn.onClick}
                        className="relative flex min-h-[46px] min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1.5 py-2 text-[10px] font-semibold transition active:scale-[0.97]"
                        style={{
                          backgroundColor: btn.active ? activeTheme.accentSoft : 'transparent',
                          border: `1px solid ${btn.active ? activeTheme.accent : 'transparent'}`,
                          color: btn.active ? activeTheme.accentText : activeTheme.muted,
                          boxShadow: btn.active ? `0 0 12px ${activeTheme.accentGlow}` : 'none',
                        }}
                      >
                        {btn.active && (
                          <span
                            aria-hidden="true"
                            className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full"
                            style={{backgroundColor: activeTheme.accent}}
                          />
                        )}
                        <btn.Icon className="h-3.5 w-3.5 shrink-0" />
                        <span className="break-normal text-center leading-tight">{btn.label}</span>
                      </button>
                    ))}
                  </div>
                </>
              );
            })()}
          </section>
        </div>
      )}

      {/* TAB 2: DESIGN, THEMES, ANIMATION LAB & VISUAL VISION SWATCHES */}
      {activeTab === 'design' && (
        <div className="space-y-3">
          <section className="space-y-3 rounded-2xl p-3.5 sm:p-4" style={cardStyle}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <Palette className="h-4 w-4 shrink-0" style={{color: activeTheme.accent}} />
                <span className="break-normal text-xs font-bold leading-snug">
                  {tr('Yönetici Paneli Temaları', 'Admin Panel Themes')}
                </span>
              </div>
              <button
                type="button"
                aria-pressed={adminOled}
                onClick={toggleAdminOled}
                className="flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold whitespace-nowrap transition active:scale-95"
                style={{
                  backgroundColor: adminOled ? activeTheme.accentSoft : activeTheme.inset,
                  border: `1px solid ${adminOled ? activeTheme.accent : activeTheme.border}`,
                  color: adminOled ? activeTheme.accentText : activeTheme.muted,
                }}
              >
                <Contrast className="h-3.5 w-3.5 shrink-0" style={{color: activeTheme.accent}} />
                <span>{tr('OLED Siyah', 'OLED Black')}</span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {ADMIN_THEMES.map((item) => {
                const selected = item.id === themeId;
                const previewBg = adminOled ? '#000000' : item.bg;
                const previewCard = adminOled ? '#08080D' : item.card;
                const previewInset = adminOled ? '#000000' : item.inset;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectTheme(item.id)}
                    className="rounded-xl p-2.5 text-left transition"
                    style={{
                      backgroundColor: previewBg,
                      border: `1.5px solid ${selected ? item.accent : item.border}`,
                      boxShadow: selected ? `0 0 18px ${item.accentGlow}` : 'none',
                    }}
                  >
                    <div
                      className="rounded-lg p-2"
                      style={{backgroundColor: previewCard, border: `1px solid ${item.border}`}}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className="h-2 w-8 rounded-full"
                          style={{background: `linear-gradient(90deg, ${item.accent}, ${item.accentEnd})`}}
                        />
                        <div className="flex gap-1">
                          <span className="h-2 w-2 rounded-full" style={{backgroundColor: item.accent}} />
                          <span className="h-2 w-2 rounded-full" style={{backgroundColor: item.accentEnd}} />
                        </div>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-1">
                        <span className="h-3 rounded" style={{backgroundColor: previewInset}} />
                        <span className="h-3 rounded" style={{backgroundColor: item.accentSoft}} />
                      </div>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-1">
                      <span className="text-[11px] font-bold leading-tight" style={{color: item.ink}}>
                        {item.name}
                      </span>
                      {selected && <Check className="h-3.5 w-3.5 shrink-0" style={{color: item.accent}} />}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* HOME SCREEN HERO TEXT VISIBILITY (ADMIN-ONLY) */}
          {(() => {
            const showLabel = !prefs.devHideStudioWorkspaceLabel;
            const showTitle = !prefs.devHideStudioHeroTitle;
            const showSub = !prefs.devHideStudioHeroSubtitle;
            const allHidden = !showLabel && !showTitle && !showSub;
            const rows: Array<{
              key: 'devHideStudioWorkspaceLabel' | 'devHideStudioHeroTitle' | 'devHideStudioHeroSubtitle';
              title: string;
              desc: string;
              visible: boolean;
            }> = [
              {
                key: 'devHideStudioWorkspaceLabel',
                title: tr('Çalışma Alanı etiketi', 'Workspace label'),
                desc: tr('Üstteki küçük "ÇALIŞMA ALANI" satırı', 'Small "WORKSPACE" kicker line at top'),
                visible: showLabel,
              },
              {
                key: 'devHideStudioHeroTitle',
                title: tr('Ana başlık satırı', 'Main hero headline'),
                desc: tr('Çalışma Alanı altındaki ana başlık yazısı', 'Main headline directly below Workspace'),
                visible: showTitle,
              },
              {
                key: 'devHideStudioHeroSubtitle',
                title: tr('Alt açıklama satırları', 'Subtitle description lines'),
                desc: tr('Başlığın altındaki 1–2 satırlık açıklama metni', 'The 1–2 line editorial subtitle below the headline'),
                visible: showSub,
              },
            ];
            return (
              <section className="rounded-2xl p-3.5 sm:p-4" style={cardStyle}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <Type className="h-4 w-4 shrink-0" style={{color: activeTheme.accent}} />
                    <span className="break-normal text-xs font-bold leading-snug">
                      {tr('Giriş Ekranı Yazıları', 'Home Screen Text')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onChangePrefs((prev) => ({
                        ...prev,
                        devHideStudioWorkspaceLabel: !allHidden,
                        devHideStudioHeroTitle: !allHidden,
                        devHideStudioHeroSubtitle: !allHidden,
                      }))
                    }
                    className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold whitespace-nowrap transition active:scale-95"
                    style={{
                      backgroundColor: activeTheme.accentSoft,
                      border: `1px solid ${activeTheme.border}`,
                      color: activeTheme.accentText,
                    }}
                  >
                    <Eye className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {allHidden ? tr('Tümünü Göster', 'Show All') : tr('Tümünü Gizle', 'Hide All')}
                    </span>
                  </button>
                </div>

                <div className="mt-3 space-y-2">
                  {rows.map((row) => (
                    <button
                      key={row.key}
                      type="button"
                      role="switch"
                      aria-checked={row.visible}
                      onClick={() =>
                        onChangePrefs((prev) => ({
                          ...prev,
                          [row.key]: row.visible,
                        }))
                      }
                      className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition active:scale-[0.99]"
                      style={{
                        backgroundColor: row.visible ? activeTheme.accentSoft : activeTheme.inset,
                        border: `1px solid ${row.visible ? activeTheme.accent : activeTheme.border}`,
                      }}
                    >
                      <div className="min-w-0">
                        <p className="break-normal text-xs font-bold leading-snug" style={{color: activeTheme.ink}}>
                          {row.title}
                        </p>
                        <p className="mt-0.5 break-normal text-[11px] leading-snug" style={{color: activeTheme.muted}}>
                          {row.desc}
                        </p>
                      </div>
                      <span
                        className="flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors"
                        style={{
                          backgroundColor: row.visible ? activeTheme.accent : activeTheme.border,
                        }}
                      >
                        <span
                          className={`h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                            row.visible ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            );
          })()}

          <section className="rounded-2xl p-3.5 sm:p-4" style={cardStyle}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 shrink-0" style={{color: activeTheme.accent}} />
                <span className="break-normal text-xs font-bold leading-snug">{tr('Ölçü & Filtre', 'Geometry & Filter')}</span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={scanHorizontalOverflow}
                  aria-label={tr('Taşma Tara', 'Scan Overflow')}
                  className="flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold whitespace-nowrap transition active:scale-95"
                  style={{backgroundColor: activeTheme.accentSoft, color: activeTheme.accentText}}
                >
                  <Scan className="h-3.5 w-3.5 shrink-0" />
                  <span>{tr('Taşma', 'Overflow')}</span>
                </button>
                <button
                  type="button"
                  onClick={resetVisualFlags}
                  aria-label={tr('Sıfırla', 'Reset')}
                  className="flex h-9 w-9 items-center justify-center rounded-lg transition active:scale-95"
                  style={insetStyle}
                >
                  <RotateCcw className="h-3.5 w-3.5" style={{color: activeTheme.accent}} />
                </button>
              </div>
            </div>

            {/* Unified Precision Sliders (accurate --slider-pct + theme-matched track) */}
            <div className="mt-3 overflow-hidden rounded-xl" style={insetStyle}>
              <div className="grid sm:grid-cols-3">
                {[
                  {
                    label: tr('Köşe', 'Radius'),
                    display: `${radiusPx}px`,
                    min: 4,
                    max: 32,
                    step: 1,
                    value: radiusPx,
                    onChange: handleRadiusChange,
                  },
                  {
                    label: tr('Bulanıklık', 'Blur'),
                    display: `${blurPx}px`,
                    min: 0,
                    max: 28,
                    step: 1,
                    value: blurPx,
                    onChange: handleBlurChange,
                  },
                  {
                    label: tr('Animasyon', 'Motion'),
                    display: `${animDurationMs}ms`,
                    min: 40,
                    max: 700,
                    step: 20,
                    value: animDurationMs,
                    onChange: handleAnimDuration,
                  },
                ].map((sl, idx) => {
                  const pct = Math.max(
                    0,
                    Math.min(100, Math.round(((sl.value - sl.min) / (sl.max - sl.min)) * 100))
                  );
                  return (
                    <label
                      key={sl.label}
                      className={`block px-3 py-2.5 ${idx > 0 ? 'border-t sm:border-t-0 sm:border-l' : ''}`}
                      style={idx > 0 ? {borderColor: activeTheme.border} : undefined}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                        <span className="whitespace-nowrap">{sl.label}</span>
                        <span
                          className="font-mono font-bold tabular-nums whitespace-nowrap"
                          style={{color: activeTheme.accentText}}
                        >
                          {sl.display}
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label={sl.label}
                        min={sl.min}
                        max={sl.max}
                        step={sl.step}
                        value={sl.value}
                        onChange={(e) => sl.onChange(Number(e.target.value))}
                        className="mt-2 w-full"
                        style={
                          {
                            '--slider-pct': `${pct}%`,
                            '--accent': activeTheme.accent,
                            '--accent-end': activeTheme.accentEnd,
                            '--line': activeTheme.border,
                            '--surface': activeTheme.card,
                            '--ink': activeTheme.ink,
                            '--slider-thumb-border': activeTheme.id === 'minimal' ? '#09090B' : '#FFFFFF',
                          } as React.CSSProperties
                        }
                      />
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Color-Vision Segmented Selector Tray (clean dual-tone bars, zero icon clutter) */}
            <div className="mt-3.5">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 px-0.5">
                <div className="flex min-w-0 items-center gap-1.5">
                  <Contrast className="h-3.5 w-3.5 shrink-0" style={{color: activeTheme.accent}} />
                  <span className="break-normal text-[11px] font-semibold" style={{color: activeTheme.muted}}>
                    {tr('Renk Görüşü', 'Color Vision')}
                  </span>
                </div>
                <span className="shrink-0 text-[11px] font-bold whitespace-nowrap" style={{color: activeTheme.accentText}}>
                  {visionSwatches.find((v) => v.id === visionMode)?.label ?? tr('Normal', 'Normal')}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 rounded-xl p-1.5 sm:grid-cols-3 md:grid-cols-6" style={insetStyle}>
                {visionSwatches.map((v) => {
                  const active = visionMode === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => selectVisionMode(v.id)}
                      className="flex min-h-[44px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[10.5px] font-semibold transition active:scale-[0.97]"
                      style={{
                        backgroundColor: active ? activeTheme.accentSoft : 'transparent',
                        border: `1px solid ${active ? activeTheme.accent : 'transparent'}`,
                        color: active ? activeTheme.accentText : activeTheme.muted,
                        boxShadow: active ? `0 0 12px ${activeTheme.accentGlow}` : 'none',
                      }}
                    >
                      <span
                        className="flex h-2 w-8 overflow-hidden rounded-full ring-1 ring-white/20"
                        aria-hidden="true"
                      >
                        <span className="h-full flex-1" style={{backgroundColor: v.c1}} />
                        <span className="h-full flex-1" style={{backgroundColor: v.c2}} />
                      </span>
                      <span className="break-normal text-center leading-tight">{v.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Elevated 3-Column Viewport Telemetry Bento */}
            {(() => {
              const width = typeof window === 'undefined' ? 0 : window.innerWidth;
              const bp =
                width === 0
                  ? '—'
                  : width >= 1280
                    ? 'XL'
                    : width >= 1024
                      ? 'LG'
                      : width >= 768
                        ? 'MD'
                        : width >= 640
                          ? 'SM'
                          : 'XS';
              const tierLabel =
                width === 0
                  ? '—'
                  : width >= 1024
                    ? tr('Masaüstü', 'Desktop')
                    : width >= 640
                      ? tr('Tablet', 'Tablet')
                      : tr('Mobil', 'Mobile');
              const isPortrait =
                typeof window === 'undefined' ? true : window.innerHeight >= window.innerWidth;
              const dprNum = Number(telemetry.dpr) || 1;
              const densityLabel =
                dprNum >= 3
                  ? tr('Ultra HD', 'Ultra HD')
                  : dprNum >= 2
                    ? tr('Retina', 'Retina')
                    : dprNum > 1
                      ? tr('Yüksek', 'High')
                      : tr('Standart', 'Standard');

              return (
                <div className="mt-3.5 grid grid-cols-3 gap-1.5 sm:gap-2">
                  {/* Screen Dimensions */}
                  <div
                    className="flex min-w-0 flex-col items-center justify-center overflow-hidden rounded-xl px-1.5 py-2.5 text-center sm:px-2"
                    style={{
                      background: `linear-gradient(180deg, ${activeTheme.card} 0%, ${activeTheme.inset} 100%)`,
                      border: `1px solid ${activeTheme.border}`,
                    }}
                  >
                    <div
                      className="flex items-center gap-1 text-[10px] font-semibold"
                      style={{color: activeTheme.muted}}
                    >
                      <Smartphone className="h-3 w-3 shrink-0" style={{color: activeTheme.accent}} />
                      <span>{tr('Ekran', 'Screen')}</span>
                    </div>
                    <span className="mt-1 font-mono text-[11.5px] font-extrabold leading-none tabular-nums whitespace-nowrap sm:text-[13px]">
                      {telemetry.viewport}
                    </span>
                    <span
                      className="mt-1 text-[9.5px] font-medium leading-none opacity-75"
                      style={{color: activeTheme.muted}}
                    >
                      {isPortrait ? tr('Dikey', 'Portrait') : tr('Yatay', 'Landscape')}
                    </span>
                  </div>

                  {/* Responsive Scale / Breakpoint (calm read-only stat tile) */}
                  <div
                    className="flex min-w-0 flex-col items-center justify-center overflow-hidden rounded-xl px-1.5 py-2.5 text-center sm:px-2"
                    style={{
                      background: `linear-gradient(180deg, ${activeTheme.card} 0%, ${activeTheme.inset} 100%)`,
                      border: `1px solid ${activeTheme.border}`,
                    }}
                  >
                    <div
                      className="flex items-center gap-1 text-[10px] font-semibold"
                      style={{color: activeTheme.muted}}
                    >
                      <LayoutGrid className="h-3 w-3 shrink-0" style={{color: activeTheme.accent}} />
                      <span>{tr('Ölçek', 'Scale')}</span>
                    </div>
                    <span
                      className="mt-1 font-mono text-[12px] font-extrabold leading-none tracking-wide whitespace-nowrap sm:text-[13px]"
                      style={{color: activeTheme.accentText}}
                    >
                      {bp}
                    </span>
                    <span
                      className="mt-1 text-[9.5px] font-medium leading-none opacity-75"
                      style={{color: activeTheme.muted}}
                    >
                      {tierLabel}
                    </span>
                  </div>

                  {/* Pixel Density (DPR) */}
                  <div
                    className="flex min-w-0 flex-col items-center justify-center overflow-hidden rounded-xl px-1.5 py-2.5 text-center sm:px-2"
                    style={{
                      background: `linear-gradient(180deg, ${activeTheme.card} 0%, ${activeTheme.inset} 100%)`,
                      border: `1px solid ${activeTheme.border}`,
                    }}
                  >
                    <div
                      className="flex items-center gap-1 text-[10px] font-semibold"
                      style={{color: activeTheme.muted}}
                    >
                      <Layers className="h-3 w-3 shrink-0" style={{color: activeTheme.accent}} />
                      <span>DPR</span>
                    </div>
                    <span className="mt-1 font-mono text-[12px] font-extrabold leading-none tabular-nums whitespace-nowrap sm:text-[13px]">
                      {telemetry.dpr}×
                    </span>
                    <span
                      className="mt-1 break-normal text-[9.5px] font-medium leading-tight opacity-75"
                      style={{color: activeTheme.muted}}
                    >
                      {densityLabel}
                    </span>
                  </div>
                </div>
              );
            })()}

            {overflowList !== null && (
              <div className="mt-2.5 rounded-xl p-2.5 text-xs" style={insetStyle}>
                {overflowList.length === 0 ? (
                  <p className="font-semibold" style={{color: activeTheme.accentText}}>
                    {tr('✓ Taşma yok', '✓ No overflow')}
                  </p>
                ) : (
                  <ul className="space-y-1 font-mono text-[11px] break-all" style={{color: activeTheme.accentText}}>
                    {overflowList.map((item, idx) => (
                      <li key={idx}>• {item}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>

          {/* LIVE APP THEME & CUSTOM TOKENS */}
          {(() => {
            const appIsDark = resolveIsDark(prefs.theme);
            const basePal = getPreset(prefs.preset)[appIsDark ? 'dark' : 'light'];
            const tokenRows: Array<{
              key: 'devCustomAccent' | 'devCustomAccentEnd' | 'devCustomPaper' | 'devCustomSurface' | 'devCustomInk' | 'devCustomLine';
              label: string;
              fallback: string;
            }> = [
              {key: 'devCustomAccent', label: tr('Vurgu', 'Accent'), fallback: basePal.accent},
              {key: 'devCustomAccentEnd', label: tr('Vurgu 2', 'Accent 2'), fallback: basePal.accentEnd},
              {key: 'devCustomPaper', label: tr('Arka Plan', 'Paper'), fallback: basePal.paper},
              {key: 'devCustomSurface', label: tr('Yüzey', 'Surface'), fallback: basePal.surface},
              {key: 'devCustomInk', label: tr('Metin', 'Ink'), fallback: basePal.ink},
              {key: 'devCustomLine', label: tr('Çizgi', 'Border'), fallback: basePal.line},
            ];
            const fontScale = typeof prefs.devGlobalFontScale === 'number' ? prefs.devGlobalFontScale : 100;
            const letterTracking = typeof prefs.devLetterSpacing === 'number' ? prefs.devLetterSpacing : 0;
            const hueDeg = typeof prefs.devGlobalHueRotate === 'number' ? prefs.devGlobalHueRotate : 0;
            const fontScalePct = Math.round(((fontScale - 85) / 35) * 100);
            const trackingPct = Math.round(((letterTracking + 0.02) / 0.1) * 100);
            const huePct = Math.round((hueDeg / 360) * 100);

            return (
              <section className="rounded-2xl p-3.5 sm:p-4 space-y-3" style={cardStyle}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <Palette className="h-4 w-4 shrink-0" style={{color: activeTheme.accent}} />
                    <span className="break-normal text-xs font-bold leading-snug">
                      {tr('Canlı Tema & Tokenlar', 'Live Theme & Tokens')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onChangePrefs((p) => ({
                        ...p,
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
                        devGlobalHueRotate: 0,
                        devPixelGrid: false,
                        devCrtScanlines: false,
                        devCustomCss: '',
                      }))
                    }
                    className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold whitespace-nowrap transition active:scale-95"
                    style={insetStyle}
                  >
                    <RotateCcw className="h-3 w-3" style={{color: activeTheme.accent}} />
                    <span>{tr('Token Sıfırla', 'Reset Tokens')}</span>
                  </button>
                </div>

                {/* Screen Effect Flags */}
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    {
                      active: Boolean(prefs.devPixelGrid),
                      label: tr('Piksel Izgara', 'Pixel Grid'),
                      onClick: () => onChangePrefs((p) => ({...p, devPixelGrid: !p.devPixelGrid})),
                    },
                    {
                      active: Boolean(prefs.devCrtScanlines),
                      label: 'CRT',
                      onClick: () => onChangePrefs((p) => ({...p, devCrtScanlines: !p.devCrtScanlines})),
                    },
                  ].map((flag) => (
                    <button
                      key={flag.label}
                      type="button"
                      aria-pressed={flag.active}
                      onClick={flag.onClick}
                      className="flex min-h-[42px] items-center justify-center rounded-xl px-2.5 py-2 text-[11px] font-semibold whitespace-nowrap transition active:scale-[0.98]"
                      style={{
                        backgroundColor: flag.active ? activeTheme.accentSoft : activeTheme.inset,
                        border: `1px solid ${flag.active ? activeTheme.accent : activeTheme.border}`,
                        color: flag.active ? activeTheme.accentText : activeTheme.muted,
                      }}
                    >
                      {flag.label}
                    </button>
                  ))}
                </div>

                {/* Global Font Family */}
                <div>
                  <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold" style={{color: activeTheme.muted}}>
                    <Type className="h-3.5 w-3.5" style={{color: activeTheme.accent}} />
                    <span>{tr('Uygulama Yazı Tipi', 'App Font Family')}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl p-1 sm:grid-cols-4" style={insetStyle}>
                    {(
                      [
                        {id: 'default', label: tr('Varsayılan', 'Default')},
                        {id: 'mono', label: 'Mono'},
                        {id: 'serif', label: 'Serif'},
                        {id: 'system', label: tr('Sistem', 'System')},
                      ] as const
                    ).map((f) => {
                      const active = (prefs.devFontFamily ?? 'default') === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => onChangePrefs((p) => ({...p, devFontFamily: f.id}))}
                          className="flex min-h-[38px] items-center justify-center rounded-lg px-2 text-[11px] font-semibold whitespace-nowrap transition"
                          style={{
                            backgroundColor: active ? activeTheme.accentSoft : 'transparent',
                            border: `1px solid ${active ? activeTheme.accent : 'transparent'}`,
                            color: active ? activeTheme.accentText : activeTheme.muted,
                          }}
                        >
                          {f.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Font Scale, Letter Spacing & Global Hue Rotate */}
                <div className="overflow-hidden rounded-xl" style={insetStyle}>
                  <div className="grid sm:grid-cols-3">
                    <label className="block px-3 py-2.5">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                        <span>{tr('Metin Ölçeği', 'Font Scale')}</span>
                        <span className="font-mono font-bold tabular-nums" style={{color: activeTheme.accentText}}>
                          {fontScale}%
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label={tr('Metin Ölçeği', 'Font Scale')}
                        min={85}
                        max={120}
                        step={1}
                        value={fontScale}
                        onChange={(e) => onChangePrefs((p) => ({...p, devGlobalFontScale: Number(e.target.value)}))}
                        className="mt-2 w-full"
                        style={
                          {
                            '--slider-pct': `${fontScalePct}%`,
                            '--accent': activeTheme.accent,
                            '--accent-end': activeTheme.accentEnd,
                            '--line': activeTheme.border,
                            '--surface': activeTheme.card,
                            '--ink': activeTheme.ink,
                            '--slider-thumb-border': activeTheme.id === 'minimal' ? '#09090B' : '#FFFFFF',
                          } as React.CSSProperties
                        }
                      />
                    </label>
                    <label className="block border-t px-3 py-2.5 sm:border-l sm:border-t-0" style={{borderColor: activeTheme.border}}>
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                        <span>{tr('Harf Aralığı', 'Tracking')}</span>
                        <span className="font-mono font-bold tabular-nums" style={{color: activeTheme.accentText}}>
                          {letterTracking.toFixed(2)}em
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label={tr('Harf Aralığı', 'Tracking')}
                        min={-0.02}
                        max={0.08}
                        step={0.01}
                        value={letterTracking}
                        onChange={(e) => onChangePrefs((p) => ({...p, devLetterSpacing: Number(e.target.value)}))}
                        className="mt-2 w-full"
                        style={
                          {
                            '--slider-pct': `${Math.max(0, Math.min(100, trackingPct))}%`,
                            '--accent': activeTheme.accent,
                            '--accent-end': activeTheme.accentEnd,
                            '--line': activeTheme.border,
                            '--surface': activeTheme.card,
                            '--ink': activeTheme.ink,
                            '--slider-thumb-border': activeTheme.id === 'minimal' ? '#09090B' : '#FFFFFF',
                          } as React.CSSProperties
                        }
                      />
                    </label>
                    <label className="block border-t px-3 py-2.5 sm:border-l sm:border-t-0" style={{borderColor: activeTheme.border}}>
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                        <span>{tr('Ton Kaydırma', 'Hue Shift')}</span>
                        <span className="font-mono font-bold tabular-nums" style={{color: activeTheme.accentText}}>
                          {hueDeg}°
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label={tr('Ton Kaydırma', 'Hue Shift')}
                        min={0}
                        max={360}
                        step={5}
                        value={hueDeg}
                        onChange={(e) => onChangePrefs((p) => ({...p, devGlobalHueRotate: Number(e.target.value)}))}
                        className="mt-2 w-full"
                        style={
                          {
                            '--slider-pct': `${huePct}%`,
                            '--accent': activeTheme.accent,
                            '--accent-end': activeTheme.accentEnd,
                            '--line': activeTheme.border,
                            '--surface': activeTheme.card,
                            '--ink': activeTheme.ink,
                            '--slider-thumb-border': activeTheme.id === 'minimal' ? '#09090B' : '#FFFFFF',
                          } as React.CSSProperties
                        }
                      />
                    </label>
                  </div>
                </div>

                {/* Custom Hex Token Overrides */}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {tokenRows.map((tok) => {
                    const customVal = prefs[tok.key];
                    const effectiveVal =
                      typeof customVal === 'string' && /^#[0-9A-Fa-f]{6}$/.test(customVal)
                        ? customVal.toUpperCase()
                        : tok.fallback.toUpperCase();
                    const isCustom = Boolean(customVal);
                    return (
                      <div
                        key={tok.key}
                        className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-2"
                        style={{
                          ...insetStyle,
                          borderColor: isCustom ? activeTheme.accent : activeTheme.border,
                        }}
                      >
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                          <input
                            type="color"
                            value={effectiveVal}
                            onChange={(e) =>
                              onChangePrefs((p) => ({...p, [tok.key]: e.target.value.toUpperCase()}))
                            }
                            className="h-7 w-7 shrink-0 cursor-pointer rounded-md border-0 bg-transparent p-0"
                            aria-label={tok.label}
                          />
                          <div className="min-w-0 leading-tight">
                            <div className="truncate text-[11px] font-bold">{tok.label}</div>
                            <div className="font-mono text-[10px] tabular-nums" style={{color: isCustom ? activeTheme.accentText : activeTheme.muted}}>
                              {effectiveVal}
                            </div>
                          </div>
                        </label>
                        {isCustom && (
                          <button
                            type="button"
                            onClick={() => onChangePrefs((p) => ({...p, [tok.key]: null}))}
                            aria-label={tr('Temizle', 'Clear')}
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                            style={{backgroundColor: activeTheme.accentSoft, color: activeTheme.accentText}}
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Live Custom CSS Injector */}
                <div className="rounded-xl p-2.5" style={insetStyle}>
                  <button
                    type="button"
                    onClick={() => setCustomCssOpen((v) => !v)}
                    className="flex min-h-[36px] w-full items-center justify-between gap-2 text-left text-[11px] font-bold"
                  >
                    <span className="flex items-center gap-2">
                      <Terminal className="h-3.5 w-3.5" style={{color: activeTheme.accent}} />
                      <span>{tr('Canlı Özel CSS', 'Live Custom CSS')}</span>
                    </span>
                    <span style={{color: prefs.devCustomCss?.trim() ? activeTheme.accentText : activeTheme.muted}}>
                      {prefs.devCustomCss?.trim() ? tr('Aktif', 'Active') : customCssOpen ? tr('Gizle', 'Hide') : tr('Düzenle', 'Edit')}
                    </span>
                  </button>
                  {customCssOpen && (
                    <div className="mt-2 space-y-2">
                      <textarea
                        rows={3}
                        value={customCssDraft}
                        onChange={(e) => setCustomCssDraft(e.target.value)}
                        placeholder=":root { --accent: #38bdf8; }"
                        className="w-full rounded-lg bg-transparent p-2 font-mono text-[11px] focus:outline-none"
                        style={{border: `1px solid ${activeTheme.border}`}}
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onChangePrefs((p) => ({...p, devCustomCss: customCssDraft}));
                            onShowToast?.(tr('Özel CSS uygulandı.', 'Custom CSS applied.'));
                          }}
                          className="min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-bold border border-white/15"
                          style={{background: activeTheme.btnGrad, color: activeTheme.btnInk}}
                        >
                          {tr('CSS Uygula', 'Apply CSS')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCustomCssDraft('');
                            onChangePrefs((p) => ({...p, devCustomCss: ''}));
                          }}
                          className="min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-semibold"
                          style={cardStyle}
                        >
                          {tr('Temizle', 'Clear')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </section>
            );
          })()}
        </div>
      )}

      {/* TAB 3: 8-STEP DIAGNOSTICS & DEVICE READINESS ANALYZER */}
      {activeTab === 'diagnostics' && (
        <div className="space-y-3">
          <section className="rounded-2xl p-3.5 sm:p-4" style={cardStyle}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <Stethoscope className="h-4 w-4 shrink-0" style={{color: activeTheme.accent}} />
                <span className="break-normal text-xs font-bold leading-snug">
                  {tr('Cihaz Yeterliliği & Tanılama', 'Device Readiness & Diagnostics')}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {readiness && (
                  <button
                    type="button"
                    onClick={() => {
                      const lines = [
                        `Morph v${appVersion} — ${readiness.overallVerdict.toUpperCase()}`,
                        readiness.overallSummary,
                        `CPU: ${readiness.cpuCores ?? '?'} | RAM: ${readiness.deviceMemoryGb ?? '?'} GB | WebGL2: ${readiness.webgl2} | WASM: ${readiness.wasm} | Free: ${readiness.freeStorageMb ?? '?'} MB`,
                        ...readiness.subsystems.map((s) => `- [${s.status}] ${s.title}: ${s.summary} (${s.advice})`),
                      ].join('\n');
                      void navigator.clipboard?.writeText(lines);
                      onShowToast?.(tr('Tam rapor panoya kopyalandı.', 'Full report copied.'));
                    }}
                    aria-label="Copy report"
                    className="flex h-9 w-9 items-center justify-center rounded-xl"
                    style={insetStyle}
                  >
                    <Copy className="h-3.5 w-3.5" style={{color: activeTheme.accent}} />
                  </button>
                )}
                <button
                  type="button"
                  disabled={diagRunning}
                  onClick={() => void runEightDiagnostics()}
                  className="flex min-h-[42px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-white/15 px-3.5 py-2 text-xs font-bold disabled:opacity-50"
                  style={{background: activeTheme.btnGrad, color: activeTheme.btnInk}}
                >
                  <Play className="h-3.5 w-3.5" />
                  {diagRunning ? '…' : tr('Analiz Et', 'Analyze')}
                </button>
              </div>
            </div>

            {!readiness && !diagRunning && (
              <p className="mt-3 text-xs leading-relaxed" style={{color: activeTheme.muted}}>
                {tr(
                  'Cihazın CPU, RAM, GPU, WASM, depolama ve tüm Morph modüllerinin yeterlilik raporunu çıkarmak için Analiz Et butonuna dokun.',
                  'Tap Analyze to inspect CPU, RAM, GPU, WASM, storage, and health of all Morph subsystems.'
                )}
              </p>
            )}

            {readiness && (
              <div className="mt-3 space-y-2.5">
                {/* Overall Verdict Banner */}
                <div className="rounded-xl p-3" style={insetStyle}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold" style={{color: activeTheme.accentText}}>
                      {readiness.overallVerdict === 'optimal'
                        ? tr('✓ Morph İçin Tam Yeterli', '✓ Optimal for Morph')
                        : readiness.overallVerdict === 'balanced'
                          ? tr('◐ Dengeli / Orta Seviye', '◐ Balanced / Moderate')
                          : tr('⚠ Sınırlı Donanım / Alan', '⚠ Limited Hardware / Space')}
                    </span>
                    <span className="text-[10px] font-semibold" style={{color: activeTheme.muted}}>
                      CPU: {readiness.cpuCores ?? '—'} · RAM: {readiness.deviceMemoryGb ?? '—'} GB ·{' '}
                      {readiness.webgl2 ? 'WebGL2' : 'WebGL1'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed" style={{color: activeTheme.ink}}>
                    {readiness.overallSummary}
                  </p>
                </div>

                {/* Subsystem Health Cards with Advice */}
                <div className="space-y-2">
                  {readiness.subsystems.map((sub) => (
                    <div key={sub.id} className="rounded-xl p-3" style={insetStyle}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {sub.status === 'passed' ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0" style={{color: activeTheme.accent}} />
                          ) : sub.status === 'warn' || sub.status === 'untested' ? (
                            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                          ) : (
                            <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
                          )}
                          <span className="text-xs font-bold">{sub.title}</span>
                        </div>
                        <span
                          className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold"
                          style={{backgroundColor: activeTheme.accentSoft, color: activeTheme.accentText}}
                        >
                          {sub.status === 'passed'
                            ? tr('Başarılı', 'Passed')
                            : sub.status === 'warn'
                              ? tr('Uyarı', 'Warn')
                              : sub.status === 'unsupported'
                                ? tr('Desteklenmiyor', 'Unsupported')
                                : sub.status === 'untested'
                                  ? tr('Test Edilemedi', 'Untested')
                                  : tr('Başarısız', 'Failed')}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] font-medium" style={{color: activeTheme.ink}}>
                        {sub.summary}
                      </p>
                      <p className="mt-0.5 text-[10px]" style={{color: activeTheme.muted}}>
                        {sub.advice}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {diagResults.length > 0 && (
              <div className="mt-3 grid grid-cols-2 gap-2">
                {diagResults.map((r) => {
                  const diagIconMap: Record<string, React.FC<{className?: string; style?: React.CSSProperties}>> = {
                    idb: Database,
                    ls: Layers,
                    canvas: Camera,
                    audio: Volume2,
                    crypto: KeyRound,
                    sw: RefreshCw,
                    storage: HardDrive,
                    net: Server,
                  };
                  const DiagIcon = diagIconMap[r.id] ?? Square;
                  return (
                    <div key={r.id} className="flex min-w-0 flex-col justify-between gap-2 overflow-hidden rounded-xl p-2 text-xs sm:p-2.5" style={insetStyle}>
                      <div className="flex min-w-0 items-center justify-between gap-1 sm:gap-1.5">
                        <div className="flex min-w-0 flex-1 items-center gap-1 sm:gap-1.5">
                          <DiagIcon className="h-3.5 w-3.5 shrink-0" style={{color: activeTheme.accent}} />
                          <span className="whitespace-nowrap text-[10.5px] font-bold leading-tight tracking-tight sm:text-[11.5px]">{r.name}</span>
                        </div>
                        {r.ok ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" style={{color: activeTheme.accent}} />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                        )}
                      </div>
                      <div className="flex min-w-0 flex-wrap items-center justify-between gap-1">
                        <span className="min-w-0 break-normal text-[10px] leading-tight" style={{color: activeTheme.muted}}>
                          {r.detail}
                        </span>
                        <span
                          className="font-mono-num shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
                          style={{backgroundColor: activeTheme.accentSoft, color: activeTheme.accentText}}
                        >
                          {r.ms}ms
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: MEDIA LAB */}
      {activeTab === 'media' && (
        <section className="rounded-2xl p-3.5 sm:p-4" style={cardStyle}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <Film className="h-4 w-4 shrink-0" style={{color: activeTheme.accent}} />
              <span className="break-normal text-xs font-bold leading-snug">
                {tr('Medya Motorları', 'Media Engines')}
              </span>
            </div>
            <button
              type="button"
              disabled={mediaBench.running}
              onClick={() => void runMediaBenchmark()}
              className="flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-white/15 px-3.5 py-2 text-xs font-bold whitespace-nowrap transition active:scale-95 disabled:opacity-50"
              style={{background: activeTheme.btnGrad, color: activeTheme.btnInk}}
            >
              <Zap className="h-3.5 w-3.5 shrink-0" />
              <span>{mediaBench.running ? '…' : tr('Test Et', 'Benchmark')}</span>
            </button>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            <div className="flex min-w-0 flex-col items-center justify-center rounded-xl px-2 py-3 text-center" style={insetStyle}>
              <Film className="mx-auto h-4 w-4 shrink-0" style={{color: activeTheme.accent}} />
              <div className="font-mono-num mt-1 max-w-full text-xs font-bold">
                {telemetry.filmstripCached} / {telemetry.filmstripRunners}
              </div>
              <div className="mt-0.5 max-w-full text-[10px]" style={{color: activeTheme.muted}}>
                Filmstrip
              </div>
            </div>
            <div className="flex min-w-0 flex-col items-center justify-center rounded-xl px-2 py-3 text-center" style={insetStyle}>
              <Layers className="mx-auto h-4 w-4 shrink-0" style={{color: activeTheme.accent}} />
              <div className="font-mono-num mt-1 max-w-full text-xs font-bold">
                {mediaBench.canvasMs !== null ? `${mediaBench.canvasMs}ms` : '—'}
              </div>
              <div className="font-mono-num mt-0.5 max-w-full text-[10px]" style={{color: activeTheme.muted}}>
                WebP {mediaBench.webpKb ? `${mediaBench.webpKb}KB` : ''}
              </div>
            </div>
            <div className="col-span-2 flex min-w-0 flex-col items-center justify-center rounded-xl px-2 py-3 text-center sm:col-span-1" style={insetStyle}>
              <Volume2 className="mx-auto h-4 w-4 shrink-0" style={{color: activeTheme.accent}} />
              <div className="font-mono-num mt-1 max-w-full text-xs font-bold">
                {mediaBench.audioRate ? `${mediaBench.audioRate}` : '—'}
              </div>
              <div className="mt-0.5 max-w-full text-[10px]" style={{color: activeTheme.muted}}>
                Audio Hz
              </div>
            </div>
          </div>

          {/* Playback Hint (canPlayType) vs Hardware API Availability */}
          <div className="mt-3 break-normal text-[10px] font-semibold leading-snug" style={{color: activeTheme.muted}}>
            {tr(
              'Oynatma ipucu (canPlayType) & API varlığı — tam dönüştürme garantisi değildir',
              'Playback hints (canPlayType) & API presence — not a transcode guarantee'
            )}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {(() => {
              const v = typeof document !== 'undefined' ? document.createElement('video') : null;
              const caps = [
                {
                  name: 'H.264 / MP4',
                  ok: Boolean(v?.canPlayType('video/mp4; codecs="avc1.42E01E"')),
                },
                {
                  name: 'VP9 / WebM',
                  ok: Boolean(v?.canPlayType('video/webm; codecs="vp9"')),
                },
                {
                  name: 'AV1 Codec',
                  ok: Boolean(v?.canPlayType('video/mp4; codecs="av01.0.04M.08"')),
                },
                {
                  name: 'Opus Audio',
                  ok: Boolean(v?.canPlayType('audio/webm; codecs="opus"')),
                },
                {
                  name: 'WebCodecs',
                  ok: typeof (window as unknown as {VideoEncoder?: unknown}).VideoEncoder === 'function',
                },
                {
                  name: 'OffscreenCanvas',
                  ok: typeof OffscreenCanvas === 'function',
                },
              ];
              return caps.map((c) => (
                <div
                  key={c.name}
                  className="flex min-w-0 items-center justify-between gap-1.5 overflow-hidden rounded-xl px-2 py-2 text-[10.5px] sm:gap-2 sm:px-3 sm:text-xs"
                  style={insetStyle}
                >
                  <span title={c.name} className="min-w-0 flex-1 whitespace-nowrap font-semibold tracking-tight">
                    {c.name}
                  </span>
                  {c.ok ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" style={{color: activeTheme.accent}} />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 shrink-0" style={{color: activeTheme.muted}} />
                  )}
                </div>
              ));
            })()}
          </div>
        </section>
      )}

      {/* TAB 5: NETWORK & URL PROBE */}
      {activeTab === 'network' && (
        <section className="rounded-2xl p-3.5 sm:p-4" style={cardStyle}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <Server className="h-4 w-4 shrink-0" style={{color: activeTheme.accent}} />
              <span className="break-normal text-xs font-bold leading-snug">{tr('Ağ & URL Testi', 'Network & Probe')}</span>
            </div>
            <button
              type="button"
              disabled={serverProbe.loading}
              onClick={() => void runServerProbe()}
              className="flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl border border-white/15 px-3.5 py-2 text-xs font-bold disabled:opacity-50"
              style={{background: activeTheme.btnGrad, color: activeTheme.btnInk}}
            >
              <Activity className="h-3.5 w-3.5" />
              {serverProbe.loading ? '…' : 'Ping'}
            </button>
          </div>

          <div className="mt-3 flex gap-2">
            <input
              type="url"
              value={probeUrl}
              onChange={(e) => setProbeUrl(e.target.value)}
              placeholder="https://..."
              className="min-w-0 flex-1 rounded-xl px-3 py-2 text-xs focus:outline-none"
              style={insetStyle}
            />
            <button
              type="button"
              disabled={urlProbeRes.loading}
              onClick={() => void runCustomUrlProbe()}
              aria-label="Probe URL"
              className="flex h-9 w-10 shrink-0 items-center justify-center rounded-xl"
              style={{backgroundColor: activeTheme.accentSoft, color: activeTheme.accentText}}
            >
              <Play className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-2 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => void runCustomUrlProbe('https://api.github.com/repos/husedogan/morph/releases/latest')}
              className="min-h-[36px] rounded-lg px-3 py-1.5 text-[10.5px] font-semibold"
              style={insetStyle}
            >
              GitHub API
            </button>
            <button
              type="button"
              onClick={() => void runCustomUrlProbe('https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg')}
              className="min-h-[36px] rounded-lg px-3 py-1.5 text-[10.5px] font-semibold"
              style={insetStyle}
            >
              YouTube CDN
            </button>
          </div>

          {urlProbeRes.status && (
            <div className="mt-2 rounded-xl px-3 py-2 text-xs font-semibold" style={insetStyle}>
              {urlProbeRes.status} · {urlProbeRes.ms} ms
            </div>
          )}

          {probeHistory.length > 0 && (
            <div className="mt-2 space-y-1">
              {probeHistory.map((h, idx) => {
                let shortHost = h.url;
                try {
                  const u = new URL(h.url);
                  shortHost = `${u.hostname}${u.pathname.length > 18 ? '/…' : u.pathname}`;
                } catch {
                  // Keep raw url
                }
                return (
                  <div key={idx} className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[10px]" style={insetStyle}>
                    <span className="min-w-0 flex-1 truncate font-mono" style={{color: activeTheme.muted}}>
                      {shortHost}
                    </span>
                    <span className="shrink-0 font-bold whitespace-nowrap" style={{color: activeTheme.accentText}}>
                      {h.status} · {h.ms}ms
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              {
                k: tr('Ağ', 'Net'),
                v: `${telemetry.online ? 'ON' : 'OFF'} · ${telemetry.netType}${telemetry.netRtt !== null && telemetry.netRtt > 0 ? ` (${telemetry.netRtt}ms)` : ''}`,
              },
              {k: tr('Motor', 'Engine'), v: prefs.downloadEngine || 'builtin'},
              {k: tr('Kalite', 'Quality'), v: prefs.preferredVideoQuality || 'best'},
              {
                k: tr('Hız / Parça', 'Speed'),
                v: `${telemetry.netDownlink !== null ? `${telemetry.netDownlink}Mbps · ` : ''}${prefs.concurrentFragments ?? 4}x`,
              },
            ].map((item) => (
              <div key={item.k} className="rounded-xl p-2.5" style={insetStyle}>
                <div className="text-[10px]" style={{color: activeTheme.muted}}>
                  {item.k}
                </div>
                <div className="mt-0.5 whitespace-nowrap text-[11px] font-bold tracking-tight sm:text-xs">{item.v}</div>
              </div>
            ))}
          </div>

          {(serverProbe.health || serverProbe.error) && (
            <div className="mt-3 rounded-xl p-3 text-xs" style={insetStyle}>
              {serverProbe.error ? (
                <p className="font-semibold text-rose-400">
                  {serverProbe.error} ({serverProbe.latencyMs} ms)
                </p>
              ) : (
                <div className="flex flex-wrap items-center gap-2 font-semibold" style={{color: activeTheme.accentText}}>
                  <span>{serverProbe.latencyMs} ms</span>
                  <span>· FFmpeg {serverProbe.health?.ffmpeg ? '✓' : '—'}</span>
                  <span>· Ofis {serverProbe.health?.libreoffice ? '✓' : '—'}</span>
                  <span>· yt-dlp {serverProbe.health?.ytdlp ? '✓' : '—'}</span>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* TAB 6: STORAGE & TIME MACHINE (Visual Quota + Icon Actions) */}
      {activeTab === 'storage' && (
        <div className="space-y-3">
          <section className="rounded-2xl p-3.5 sm:p-4" style={cardStyle}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                  style={{backgroundColor: activeTheme.accentSoft, color: activeTheme.accent}}
                >
                  <HardDrive className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-bold">
                    {telemetry.storageUsedMb !== null
                      ? `${telemetry.storageUsedMb} / ${telemetry.storageQuotaMb ?? '—'} MB`
                      : tr('Depolama', 'Storage')}
                  </div>
                  <div className="text-[10px]" style={{color: activeTheme.muted}}>
                    {projects.length} {tr('proje', 'proj')} · {lsKeys.length} {tr('kayıt', 'keys')}
                  </div>
                </div>
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={handleClearFilmstrip}
                  aria-label="Clear Filmstrip"
                  title="Filmstrip"
                  className="flex h-9 w-9 items-center justify-center rounded-xl"
                  style={insetStyle}
                >
                  <Eraser className="h-4 w-4" style={{color: activeTheme.accent}} />
                </button>
                <button
                  type="button"
                  onClick={handleClearTempStorage}
                  aria-label="Clear Temp"
                  title={tr('Geçici Temizle', 'Clear Temp')}
                  className="flex h-9 w-9 items-center justify-center rounded-xl"
                  style={insetStyle}
                >
                  <Trash2 className="h-4 w-4" style={{color: activeTheme.accent}} />
                </button>
              </div>
            </div>

            {telemetry.storageUsedMb !== null && (
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full transition-all" style={{width: `${Math.max(4, storagePct)}%`, background: gradBar}} />
              </div>
            )}

            {projects.length > 0 && (
              <div className="mt-3 space-y-1.5">
                {projects.map((p) => (
                  <div
                    key={p.projectId}
                    className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs"
                    style={insetStyle}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <Film className="h-3.5 w-3.5 shrink-0" style={{color: activeTheme.accent}} />
                      <span className="truncate font-semibold">{p.projectName}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteProject(p)}
                      aria-label="Delete project"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                      style={{backgroundColor: activeTheme.accentSoft, color: activeTheme.accentText}}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-3 grid max-h-40 grid-cols-1 gap-1.5 overflow-y-auto pr-1">
              {lsKeys.map((k) => (
                <div
                  key={k.key}
                  className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-[11px]"
                  style={insetStyle}
                >
                  <button
                    type="button"
                    onClick={() => {
                      const val = window.localStorage.getItem(k.key) || '';
                      setInspectedKey((prev) =>
                        prev?.key === k.key ? null : {key: k.key, value: redactSensitiveText(val).slice(0, 420)}
                      );
                    }}
                    className="flex min-w-0 flex-1 items-center gap-1.5 text-left font-mono break-all"
                  >
                    {k.protected ? (
                      <Lock className="h-3.5 w-3.5 shrink-0" style={{color: activeTheme.accent}} />
                    ) : (
                      <Database className="h-3.5 w-3.5 shrink-0" style={{color: activeTheme.muted}} />
                    )}
                    <span>{k.key}</span>
                  </button>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className="rounded-md px-1.5 py-0.5 text-[10px] font-bold" style={{backgroundColor: activeTheme.accentSoft, color: activeTheme.accentText}}>
                      {(k.bytes / 1024).toFixed(1)}KB
                    </span>
                    {!k.protected && (
                      <button
                        type="button"
                        aria-label={`Delete ${k.key}`}
                        onClick={() => {
                          window.localStorage.removeItem(k.key);
                          if (inspectedKey?.key === k.key) setInspectedKey(null);
                          scanLocalStorage();
                          onShowToast?.(tr('Anahtar silindi.', 'Key deleted.'));
                        }}
                        className="flex h-9 w-9 items-center justify-center rounded-lg"
                        style={{backgroundColor: activeTheme.accentSoft, color: activeTheme.accentText}}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {inspectedKey && (
              <div className="mt-2.5 rounded-xl p-2.5 text-[11px]" style={insetStyle}>
                <div className="flex items-center justify-between gap-2 font-mono font-bold" style={{color: activeTheme.accentText}}>
                  <span className="break-all">{inspectedKey.key}</span>
                  <button type="button" onClick={() => setInspectedKey(null)} className="text-[10px] underline">
                    {tr('Kapat', 'Close')}
                  </button>
                </div>
                <pre className="mt-1.5 max-h-28 overflow-auto whitespace-pre-wrap break-all font-mono text-[10px]" style={{color: activeTheme.muted}}>
                  {inspectedKey.value || '—'}
                </pre>
              </div>
            )}
          </section>

          <section className="rounded-2xl p-3.5 sm:p-4" style={cardStyle}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4" style={{color: activeTheme.accent}} />
                <div>
                  <span className="text-xs font-bold">{tr('Zaman Makinesi', 'Time Machine')}</span>
                  <div className="text-[10px]" style={{color: activeTheme.muted}}>
                    {tr('Ayar Anlık Görüntüsü (Tam yedek değildir)', 'Settings Snapshot (Not a full backup)')}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleSaveSnapshot}
                aria-label="Save snapshot"
                className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/15 px-3.5 text-xs font-bold"
                style={{background: activeTheme.btnGrad, color: activeTheme.btnInk}}
              >
                <Camera className="h-3.5 w-3.5" />
                <span>{tr('Anlık Kayıt', 'Snap')}</span>
              </button>
            </div>
            {snapshots.length > 0 && (
              <div className="mt-2.5 space-y-1.5">
                {snapshots.map((s) => (
                  <div key={s.id} className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs" style={insetStyle}>
                    <span className="font-semibold">{s.label}</span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleRestoreSnapshot(s)}
                        aria-label="Restore snapshot"
                        className="flex h-9 min-w-[36px] items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-semibold"
                        style={{backgroundColor: activeTheme.accentSoft, color: activeTheme.accentText}}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSnapshot(s.id)}
                        aria-label="Delete snapshot"
                        className="flex h-9 w-9 items-center justify-center rounded-lg"
                        style={insetStyle}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 7: SYSTEM (No clipping + Bento Icon Flags + Deep Purge Actions) */}
      {activeTab === 'system' && (
        <div className="space-y-3">
          <section className="rounded-2xl p-3.5 sm:p-4" style={cardStyle}>
            {/* Clean 2-Tile Status with Integrated Maintenance Actions */}
            <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
              <div className="flex min-w-0 items-center justify-between gap-2 rounded-xl px-3 py-2.5" style={insetStyle}>
                <div className="flex min-w-0 items-center gap-2">
                  <RefreshCw className="h-3.5 w-3.5 shrink-0" style={{color: activeTheme.accent}} />
                  <div className="min-w-0 leading-tight">
                    <div className="font-mono-num text-xs font-extrabold">{swCount}</div>
                    <div className="text-[10px]" style={{color: activeTheme.muted}}>
                      SW
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleUnregisterSw}
                  title={tr('Service Worker Kaldır', 'Unregister SW')}
                  className="min-h-[40px] min-w-[44px] shrink-0 rounded-lg px-2.5 py-1.5 text-[10.5px] font-semibold whitespace-nowrap transition active:scale-95"
                  style={{
                    backgroundColor: 'rgba(244, 63, 94, 0.14)',
                    border: '1px solid rgba(244, 63, 94, 0.34)',
                    color: '#FECDD3',
                  }}
                >
                  {tr('Kaldır', 'Clear')}
                </button>
              </div>
              <div className="flex min-w-0 items-center justify-between gap-2 rounded-xl px-3 py-2.5" style={insetStyle}>
                <div className="flex min-w-0 items-center gap-2">
                  <Database className="h-3.5 w-3.5 shrink-0" style={{color: activeTheme.accent}} />
                  <div className="min-w-0 leading-tight">
                    <div className="font-mono-num text-xs font-extrabold">{cacheNames.length}</div>
                    <div className="text-[10px]" style={{color: activeTheme.muted}}>
                      Cache
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleClearAppCaches}
                  title={tr('Önbelleği Temizle', 'Clear Cache')}
                  className="min-h-[40px] min-w-[44px] shrink-0 rounded-lg px-2.5 py-1.5 text-[10.5px] font-semibold whitespace-nowrap transition active:scale-95"
                  style={{
                    backgroundColor: activeTheme.accentSoft,
                    border: `1px solid ${activeTheme.border}`,
                    color: activeTheme.accentText,
                  }}
                >
                  {tr('Temizle', 'Purge')}
                </button>
              </div>
            </div>

            {/* Settings JSON Backup Row (wraps comfortably under Mono / Large scale) */}
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setShowImportBox((v) => !v)}
                className="flex min-h-[42px] min-w-[92px] flex-1 items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-[11px] font-semibold whitespace-nowrap transition active:scale-[0.98]"
                style={
                  showImportBox
                    ? {backgroundColor: activeTheme.accentSoft, border: `1px solid ${activeTheme.accent}`, color: activeTheme.accentText}
                    : insetStyle
                }
              >
                <Upload className="h-3.5 w-3.5 shrink-0" style={{color: activeTheme.accent}} />
                <span>{tr('Yükle', 'Import')}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyPrefs()}
                className="flex min-h-[42px] min-w-[92px] flex-1 items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-[11px] font-semibold whitespace-nowrap transition active:scale-[0.98]"
                style={insetStyle}
              >
                {copiedPrefs ? (
                  <Check className="h-3.5 w-3.5 shrink-0" style={{color: activeTheme.accent}} />
                ) : (
                  <Copy className="h-3.5 w-3.5 shrink-0" style={{color: activeTheme.accent}} />
                )}
                <span>JSON</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadPrefsJson}
                className="flex min-h-[42px] min-w-[92px] flex-1 items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-[11px] font-semibold whitespace-nowrap transition active:scale-[0.98]"
                style={insetStyle}
              >
                <Download className="h-3.5 w-3.5 shrink-0" style={{color: activeTheme.accent}} />
                <span>{tr('İndir', 'Export')}</span>
              </button>
            </div>

            {showImportBox && (
              <div className="mt-2.5 space-y-2 rounded-xl p-2.5" style={insetStyle}>
                <textarea
                  rows={3}
                  value={importJsonText}
                  onChange={(e) => setImportJsonText(e.target.value)}
                  placeholder='{"devPerfHud": true}'
                  className="w-full rounded-lg bg-transparent p-2 font-mono text-[11px] focus:outline-none"
                  style={{border: `1px solid ${activeTheme.border}`}}
                />
                <button
                  type="button"
                  onClick={handleImportPrefs}
                  className="rounded-lg px-3 py-1.5 text-xs font-semibold"
                  style={{backgroundColor: activeTheme.accentSoft, color: activeTheme.accentText}}
                >
                  {tr('Uygula', 'Apply')}
                </button>
              </div>
            )}

            {/* Reset All Settings to Defaults */}
            <button
              type="button"
              onClick={handleResetAllSettings}
              className="mt-2.5 flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-[11px] font-semibold transition active:scale-[0.98]"
              style={{
                backgroundColor: 'rgba(244, 63, 94, 0.14)',
                border: '1px solid rgba(244, 63, 94, 0.34)',
                color: '#FECDD3',
              }}
            >
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                <span className="break-normal leading-snug">{tr('Tüm Ayarları Varsayılana Çevir', 'Reset All Settings to Defaults')}</span>
              </span>
              <span
                className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase whitespace-nowrap"
                style={{backgroundColor: 'rgba(244, 63, 94, 0.24)', color: '#FFF1F2'}}
              >
                {tr('Sıfırla', 'Reset')}
              </span>
            </button>

            {/* Admin-Only Technical Job Telemetry Unlock (wraps safely in Mono + Large scale) */}
            {(() => {
              const active = Boolean(prefs.devJobTechnicalMode);
              return (
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onChangePrefs((p) => {
                      const next = !Boolean(p.devJobTechnicalMode);
                      return {
                        ...p,
                        devJobTechnicalMode: next,
                        expJobDetailLevel: next
                          ? 'technical'
                          : p.expJobDetailLevel === 'technical'
                            ? 'detailed'
                            : p.expJobDetailLevel,
                        expJobDetailedMetrics: next ? true : p.expJobDetailedMetrics,
                      };
                    })
                  }
                  className="mt-2.5 flex min-h-[44px] w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left text-[11px] font-semibold transition active:scale-[0.98]"
                  style={{
                    backgroundColor: active ? activeTheme.accentSoft : activeTheme.inset,
                    border: `1px solid ${active ? activeTheme.accent : activeTheme.border}`,
                    color: active ? activeTheme.accentText : activeTheme.muted,
                  }}
                >
                  <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="inline-flex items-center gap-1.5">
                      <Terminal className="h-3.5 w-3.5 shrink-0" />
                      <span>{tr('Teknik Telemetri', 'Technical Trace')}</span>
                    </span>
                    <span className="break-normal text-[10px] font-normal opacity-75">
                      {tr('İşlem kod görünümü', 'Job code view')}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 rounded-full transition-colors"
                    style={{
                      backgroundColor: active ? activeTheme.accent : activeTheme.border,
                      boxShadow: active ? `0 0 8px ${activeTheme.accent}` : 'none',
                    }}
                  />
                </button>
              );
            })()}

            {/* Single Easter-Egg Toggle (HUD lives exclusively in Overview > Visual Tests) */}
            {(() => {
              const active = prefs.devCloudEasterEggEnabled ?? true;
              return (
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onChangePrefs((p) => ({
                      ...p,
                      devCloudEasterEggEnabled: !(p.devCloudEasterEggEnabled ?? true),
                    }))
                  }
                  className="mt-2.5 flex min-h-[44px] w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left text-[11px] font-semibold transition active:scale-[0.98]"
                  style={{
                    backgroundColor: active ? activeTheme.accentSoft : activeTheme.inset,
                    border: `1px solid ${active ? activeTheme.accent : activeTheme.border}`,
                    color: active ? activeTheme.accentText : activeTheme.muted,
                  }}
                >
                  <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="inline-flex items-center gap-1.5">
                      <Heart className="h-3.5 w-3.5 shrink-0" />
                      <span>H ♥ S</span>
                    </span>
                    <span className="break-normal text-[10px] font-normal opacity-75">
                      {tr('Bulut Sürprizi', 'Cloud Easter Egg')}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 rounded-full transition-colors"
                    style={{
                      backgroundColor: active ? activeTheme.accent : activeTheme.border,
                      boxShadow: active ? `0 0 8px ${activeTheme.accent}` : 'none',
                    }}
                  />
                </button>
              );
            })()}

            {/* Single-Line Runtime Summary (no redundant screen dimensions) */}
            <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-[10px]" style={insetStyle}>
              <div className="flex min-w-0 items-center gap-1.5 overflow-hidden font-mono whitespace-nowrap" style={{color: activeTheme.muted}}>
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" style={{color: activeTheme.accent}} />
                <span className="font-semibold" style={{color: activeTheme.ink}}>v{appVersion}</span>
                <span>·</span>
                <span>{isNativeApp() ? 'Android' : window.matchMedia?.('(display-mode: standalone)').matches ? 'PWA' : 'Web'}</span>
                <span>·</span>
                <span>{lang.toUpperCase()}</span>
                <span>·</span>
                <span style={{color: telemetry.online ? activeTheme.accentText : activeTheme.muted}}>
                  {telemetry.online ? tr('Çevrimiçi', 'Online') : tr('Çevrimdışı', 'Offline')}
                </span>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const bundle = `Morph v${appVersion}\nPlatform: ${isNativeApp() ? 'Android' : 'Web/PWA'}\nViewport: ${telemetry.viewport} (${telemetry.dpr}x)\nFPS: ${telemetry.fps} (Jitter: ${telemetry.frameJitterMs}ms)\nDOM: ${telemetry.domNodes}\nUA: ${navigator.userAgent}`;
                  let copiedOk = false;
                  try {
                    if (navigator.clipboard?.writeText) {
                      await navigator.clipboard.writeText(bundle);
                      copiedOk = true;
                    }
                  } catch {
                    copiedOk = false;
                  }
                  if (!copiedOk) {
                    try {
                      const ta = document.createElement('textarea');
                      ta.value = bundle;
                      ta.setAttribute('readonly', '');
                      ta.style.position = 'fixed';
                      ta.style.opacity = '0';
                      document.body.appendChild(ta);
                      ta.select();
                      copiedOk = document.execCommand('copy');
                      document.body.removeChild(ta);
                    } catch {
                      copiedOk = false;
                    }
                  }
                  if (copiedOk) {
                    onShowToast?.(tr('Sistem özeti kopyalandı.', 'Runtime bundle copied.'));
                  } else {
                    onShowToast?.(tr('Kopyalama başarısız.', 'Copy failed.'));
                  }
                }}
                aria-label="Copy runtime bundle"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition active:scale-95"
                style={{backgroundColor: activeTheme.accentSoft, color: activeTheme.accentText}}
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-3 rounded-xl p-2.5 sm:p-3" style={insetStyle}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <AlertTriangle
                    className="h-3.5 w-3.5 shrink-0"
                    style={{color: errorLogs.length > 0 ? '#FB7185' : activeTheme.accent}}
                  />
                  <span className="break-normal text-xs font-bold">
                    {tr('Hata Kayıtları', 'Error Logs')}
                  </span>
                  <span
                    className="font-mono-num rounded-md px-1.5 py-0.5 text-[10px] font-bold"
                    style={{
                      backgroundColor: errorLogs.length > 0 ? 'rgba(244, 63, 94, 0.22)' : activeTheme.accentSoft,
                      color: errorLogs.length > 0 ? '#FECDD3' : activeTheme.accentText,
                    }}
                  >
                    {errorLogs.length}
                  </span>
                </div>
                {errorLogs.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        void (async () => {
                          const ok = await copyTextSafely(formatAdminErrorLogsReport(errorLogs));
                          onShowToast?.(
                            ok
                              ? tr('Hata raporu kopyalandı.', 'Error report copied.')
                              : tr('Kopyalama başarısız.', 'Copy failed.')
                          );
                        })();
                      }}
                      aria-label={tr('Tüm hataları kopyala', 'Copy all errors')}
                      className="flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition active:scale-95"
                      style={{backgroundColor: activeTheme.accentSoft, color: activeTheme.accentText}}
                    >
                      <Copy className="h-3.5 w-3.5 shrink-0" />
                      <span>{tr('Kopyala', 'Copy')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={exportingErrorLogs !== null}
                      onClick={() => {
                        void (async () => {
                          setExportingErrorLogs('txt');
                          try {
                            const res = await downloadAdminErrorLogsFile('txt', errorLogs);
                            onShowToast?.(
                              res.ok
                                ? tr(`TXT kaydedildi: ${res.filename}`, `Saved TXT: ${res.filename}`)
                                : tr('TXT dışa aktarma başarısız.', 'TXT export failed.')
                            );
                          } finally {
                            setExportingErrorLogs(null);
                          }
                        })();
                      }}
                      aria-label={tr('Hata kayıtlarını TXT olarak indir', 'Download error logs as TXT')}
                      className="flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition active:scale-95 disabled:opacity-60"
                      style={{backgroundColor: activeTheme.accentSoft, color: activeTheme.accentText}}
                    >
                      <Download className="h-3.5 w-3.5 shrink-0" />
                      <span>TXT</span>
                    </button>
                    <button
                      type="button"
                      disabled={exportingErrorLogs !== null}
                      onClick={() => {
                        void (async () => {
                          setExportingErrorLogs('json');
                          try {
                            const res = await downloadAdminErrorLogsFile('json', errorLogs);
                            onShowToast?.(
                              res.ok
                                ? tr(`JSON kaydedildi: ${res.filename}`, `Saved JSON: ${res.filename}`)
                                : tr('JSON dışa aktarma başarısız.', 'JSON export failed.')
                            );
                          } finally {
                            setExportingErrorLogs(null);
                          }
                        })();
                      }}
                      aria-label={tr('Hata kayıtlarını JSON olarak indir', 'Download error logs as JSON')}
                      className="flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition active:scale-95 disabled:opacity-60"
                      style={{backgroundColor: activeTheme.accentSoft, color: activeTheme.accentText}}
                    >
                      <Download className="h-3.5 w-3.5 shrink-0" />
                      <span>JSON</span>
                    </button>
                    <button
                      type="button"
                      disabled={exportingErrorLogs !== null}
                      onClick={() => {
                        void (async () => {
                          setExportingErrorLogs('share');
                          try {
                            const res = await shareAdminErrorLogsFile('txt', errorLogs);
                            if (res.method === 'cancelled') return;
                            onShowToast?.(
                              res.ok
                                ? res.method === 'download'
                                  ? tr(`Kaydedildi: ${res.filename}`, `Saved: ${res.filename}`)
                                  : tr('Hata kayıtları paylaşıldı.', 'Error logs shared.')
                                : tr('Paylaşım başarısız.', 'Share failed.')
                            );
                          } finally {
                            setExportingErrorLogs(null);
                          }
                        })();
                      }}
                      aria-label={tr('Hata kayıtlarını paylaş', 'Share error logs')}
                      className="flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition active:scale-95 disabled:opacity-60"
                      style={{backgroundColor: activeTheme.accentSoft, color: activeTheme.accentText}}
                    >
                      <Share2 className="h-3.5 w-3.5 shrink-0" />
                      <span>{tr('Paylaş', 'Share')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearErrors((prev) => !prev)}
                      aria-label={tr('Hata kayıtlarını temizle', 'Clear error logs')}
                      aria-expanded={confirmClearErrors}
                      className="flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition active:scale-95"
                      style={{
                        backgroundColor: 'rgba(244, 63, 94, 0.14)',
                        border: '1px solid rgba(244, 63, 94, 0.3)',
                        color: '#FECDD3',
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5 shrink-0" />
                      <span>{tr('Temizle', 'Clear')}</span>
                    </button>
                  </div>
                )}
              </div>

              {confirmClearErrors && errorLogs.length > 0 && (
                <div
                  role="alertdialog"
                  aria-label={tr('Hata kayıtlarını temizleme onayı', 'Confirm clearing error logs')}
                  className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2.5"
                  style={{
                    backgroundColor: 'rgba(244, 63, 94, 0.12)',
                    border: '1px solid rgba(244, 63, 94, 0.35)',
                  }}
                >
                  <span className="text-[11px] font-semibold" style={{color: '#FECDD3'}}>
                    {tr(
                      `${errorLogs.length} hata kaydı kalıcı olarak silinsin mi?`,
                      `Permanently delete ${errorLogs.length} error log(s)?`
                    )}
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        clearAdminErrorLogs();
                        setErrorLogs([]);
                        setExpandedErrorIds({});
                        setConfirmClearErrors(false);
                        onShowToast?.(tr('Hata kayıtları temizlendi.', 'Error logs cleared.'));
                      }}
                      className="min-h-[34px] rounded-lg px-2.5 text-[11px] font-bold transition active:scale-95"
                      style={{
                        backgroundColor: '#E11D48',
                        color: '#FFFFFF',
                      }}
                    >
                      {tr('Evet, Sil', 'Yes, Delete')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearErrors(false)}
                      className="min-h-[34px] rounded-lg px-2.5 text-[11px] font-semibold transition active:scale-95"
                      style={{backgroundColor: activeTheme.card, color: activeTheme.muted}}
                    >
                      {tr('Vazgeç', 'Cancel')}
                    </button>
                  </div>
                </div>
              )}

              {errorLogs.length === 0 ? (
                <p className="mt-1.5 break-normal text-[11px]" style={{color: activeTheme.muted}}>
                  {tr('Kayıtlı hata yok.', 'No recorded errors.')}
                </p>
              ) : (
                <div className="mt-2.5 max-h-96 space-y-2 overflow-y-auto pr-0.5">
                  {errorLogs.map((entry, idx) => {
                    const isExpanded = expandedErrorIds[entry.id] ?? idx === 0;
                    const hasDetail = Boolean(
                      entry.command || (entry.logTail && entry.logTail.length > 0) || entry.stack || entry.context
                    );
                    const timeLabel = (() => {
                      try {
                        const d = new Date(entry.ts);
                        return Number.isNaN(d.getTime())
                          ? entry.ts
                          : d.toLocaleString([], {
                              month: '2-digit',
                              day: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            });
                      } catch {
                        return entry.ts;
                      }
                    })();
                    const isWarn = entry.level === 'warn';
                    return (
                      <div
                        key={entry.id}
                        className="rounded-xl p-2.5"
                        style={{
                          backgroundColor: activeTheme.card,
                          border: `1px solid ${isWarn ? 'rgba(251, 191, 36, 0.32)' : 'rgba(244, 63, 94, 0.32)'}`,
                        }}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                            <span
                              className="font-mono-num rounded-md px-1.5 py-0.5 text-[10px] font-extrabold"
                              style={{
                                backgroundColor: isWarn ? 'rgba(251, 191, 36, 0.18)' : 'rgba(244, 63, 94, 0.22)',
                                color: isWarn ? '#FDE68A' : '#FECDD3',
                              }}
                            >
                              {entry.code}
                            </span>
                            {typeof entry.rc === 'number' && (
                              <span
                                className="font-mono-num rounded-md px-1.5 py-0.5 text-[10px] font-bold"
                                style={{backgroundColor: activeTheme.accentSoft, color: activeTheme.accentText}}
                              >
                                rc={entry.rc}
                              </span>
                            )}
                            {entry.engine && (
                              <span
                                className="font-mono rounded-md px-1.5 py-0.5 text-[10px]"
                                style={{backgroundColor: activeTheme.inset, color: activeTheme.muted}}
                              >
                                {entry.engine}
                              </span>
                            )}
                          </div>
                          <span className="font-mono-num text-[10px]" style={{color: activeTheme.muted}}>
                            {timeLabel}
                          </span>
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]" style={{color: activeTheme.muted}}>
                          <span className="font-semibold uppercase">{entry.source}</span>
                          {entry.stage && (
                            <>
                              <span>·</span>
                              <span className="font-mono">{entry.stage}</span>
                            </>
                          )}
                          {entry.context && (
                            <>
                              <span>·</span>
                              <span className="break-words">{entry.context}</span>
                            </>
                          )}
                        </div>

                        <p className="mt-1.5 break-normal text-[11px] leading-relaxed" style={{color: activeTheme.ink}}>
                          {entry.message}
                        </p>

                        <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5">
                          {hasDetail ? (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedErrorIds((prev) => ({
                                  ...prev,
                                  [entry.id]: !isExpanded,
                                }))
                              }
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2 text-[10px] font-semibold"
                              style={{backgroundColor: activeTheme.inset, color: activeTheme.accentText}}
                            >
                              {isExpanded ? (
                                <ChevronUp className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" />
                              )}
                              <span>{isExpanded ? tr('Detayı Gizle', 'Hide Detail') : tr('Komut & Log', 'Cmd & Tail')}</span>
                            </button>
                          ) : (
                            <span />
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              void (async () => {
                                const ok = await copyTextSafely(formatAdminErrorEntryText(entry));
                                onShowToast?.(
                                  ok
                                    ? tr(`${entry.code} kopyalandı.`, `Copied ${entry.code}.`)
                                    : tr('Kopyalama başarısız.', 'Copy failed.')
                                );
                              })();
                            }}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2 text-[10px] font-semibold"
                            style={{backgroundColor: activeTheme.accentSoft, color: activeTheme.accentText}}
                          >
                            <Copy className="h-3 w-3" />
                            <span>{tr('Kodu Kopyala', 'Copy Entry')}</span>
                          </button>
                        </div>

                        {hasDetail && isExpanded && (
                          <div className="mt-2 space-y-1.5 rounded-lg p-2 font-mono text-[10px] leading-relaxed" style={insetStyle}>
                            {entry.command && (
                              <div className="break-all" style={{color: activeTheme.accentText}}>
                                <span className="font-bold opacity-80">CMD: </span>
                                {entry.command}
                              </div>
                            )}
                            {entry.logTail && entry.logTail.length > 0 && (
                              <pre
                                className="max-h-36 overflow-y-auto whitespace-pre-wrap break-words font-mono text-[10px]"
                                style={{color: activeTheme.muted}}
                              >
                                {entry.logTail.join('\n')}
                              </pre>
                            )}
                            {entry.stack && (
                              <pre
                                className="max-h-28 overflow-y-auto whitespace-pre-wrap break-words font-mono text-[9.5px]"
                                style={{color: activeTheme.muted}}
                              >
                                {entry.stack}
                              </pre>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
