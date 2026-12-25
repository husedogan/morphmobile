import {
  AudioEffectModelId,
  DEFAULT_WHEEL_CONFIG,
  DownloadShieldKey,
  EXP_TIMELINE_WAVEFORM_STYLES,
  PREF_BOOL_KEYS,
  Prefs,
  WheelConfigPrefs,
  WheelDisplayMode,
  clampVideoEditorSizing,
  normalizeWheelMenuStyle,
} from '../data/models';
import type {
  AutoCategoryBucket,
  DownloadAutoCategoryRule,
  LibraryFolder,
  MorphPipeline,
  PipelineStep,
  PipelineStepType,
  QuickToolEntry,
} from './workspaceProStore';

export const BACKUP_SECRET_PREF_KEYS: ReadonlySet<string> = new Set([
  'serverToken',
  'cobaltApiKey',
  'proDlDebridApiKey',
  'dlSiteHeaders',
  'dlProxyUrl',
  'dlPoToken',
]);

/**
 * Strips any username:password@ credentials from a proxy URL so backups never leak secrets.
 * Returns only protocol://host[:port] (or empty string if unparseable/empty).
 */
export function maskProxyUrlForBackup(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed) ? trimmed : `http://${trimmed}`;
    const u = new URL(withScheme);
    if (!u.hostname) return '';
    const portPart = u.port ? `:${u.port}` : '';
    return `${u.protocol}//${u.hostname}${portPart}`;
  } catch {
    return '';
  }
}

/**
 * Builds a safe user-facing preferences backup object.
 * - Excludes dev*, exp*, and secret keys (serverToken, cobaltApiKey, proDlDebridApiKey, dlSiteHeaders, dlPoToken).
 * - Masks dlProxyUrl to host-only (removes user:pass@ credentials) when non-empty.
 */
export function exportSafePrefsForBackup(prefs: Prefs): Record<string, unknown> {
  const safePrefs: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(prefs)) {
    if (k.startsWith('dev') || k.startsWith('exp')) continue;
    if (k === 'dlProxyUrl') {
      const masked = maskProxyUrlForBackup(v);
      if (masked) safePrefs.dlProxyUrl = masked;
      continue;
    }
    if (BACKUP_SECRET_PREF_KEYS.has(k)) continue;
    safePrefs[k] = v;
  }
  return safePrefs;
}

/**
 * K-4: Builds a masked AdminPanel JSON export covering ALL sensitive keys in BACKUP_SECRET_PREF_KEYS
 * (`serverToken`, `cobaltApiKey`, `proDlDebridApiKey`, `dlSiteHeaders`, `dlProxyUrl`, `dlPoToken`).
 */
export function maskAdminPrefsForExport(prefs: Prefs): Record<string, unknown> {
  const out: Record<string, unknown> = {...prefs};
  for (const key of BACKUP_SECRET_PREF_KEYS) {
    const raw = (prefs as unknown as Record<string, unknown>)[key];
    if (typeof raw === 'string' && raw.trim().length > 0) {
      out[key] = '***';
    } else if (raw !== undefined) {
      out[key] = '';
    }
  }
  return out;
}

export interface ValidatePrefsOptions {
  /** When false (normal user backup restore), strips dev*, exp*, and all BACKUP_SECRET_PREF_KEYS. Defaults to true for AdminPanel compatibility. */
  includeAdminOnly?: boolean;
  /** Optional fallback wheelConfig used when merging a partial wheelConfig object. */
  defaultWheelConfig?: WheelConfigPrefs;
}

export type SkippedPrefReason = 'secret' | 'dev' | 'exp' | 'invalid';

export interface PrefsImportSummary {
  patch: Partial<Prefs>;
  appliedCount: number;
  skippedCount: number;
  skippedByReason: Record<SkippedPrefReason, number>;
}

/**
 * Summarizes an imported Prefs JSON object without leaking skipped key names to user UI.
 */
export function summarizeImportedPrefsPatch(
  raw: unknown,
  options: ValidatePrefsOptions = {}
): PrefsImportSummary {
  const skippedByReason: Record<SkippedPrefReason, number> = {
    secret: 0,
    dev: 0,
    exp: 0,
    invalid: 0,
  };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {patch: {}, appliedCount: 0, skippedCount: 0, skippedByReason};
  }
  const includeAdminOnly = options.includeAdminOnly ?? true;
  const obj = raw as Record<string, unknown>;
  const patch = validateImportedPrefsPatch(raw, options) ?? {};
  const appliedKeys = new Set<string>(Object.keys(patch));

  for (const key of Object.keys(obj)) {
    if (appliedKeys.has(key)) continue;
    // Compatibility alias for SponsorBlock categories
    if (key === 'proDlSponsorBlockCategories' && appliedKeys.has('proDlSponsorBlockCats')) continue;
    if (key === 'downloadShield' && obj.downloadShield && typeof obj.downloadShield === 'object') continue;
    if (!includeAdminOnly && BACKUP_SECRET_PREF_KEYS.has(key)) {
      skippedByReason.secret += 1;
    } else if (!includeAdminOnly && key.startsWith('dev')) {
      skippedByReason.dev += 1;
    } else if (!includeAdminOnly && key.startsWith('exp')) {
      skippedByReason.exp += 1;
    } else {
      skippedByReason.invalid += 1;
    }
  }

  const appliedCount = appliedKeys.size;
  const skippedCount =
    skippedByReason.secret + skippedByReason.dev + skippedByReason.exp + skippedByReason.invalid;
  return {patch, appliedCount, skippedCount, skippedByReason};
}

/**
 * Single source of truth for validating imported Prefs JSON in both SettingsScreen and AdminPanel.
 */
export function validateImportedPrefsPatch(
  raw: unknown,
  options: ValidatePrefsOptions = {}
): Partial<Prefs> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const includeAdminOnly = options.includeAdminOnly ?? true;
  const fallbackWheelConfig = options.defaultWheelConfig ?? DEFAULT_WHEEL_CONFIG;
  const obj = raw as Record<string, unknown>;
  const patch: Partial<Prefs> = {};
  const setField = <K extends keyof Prefs>(key: K, val: Prefs[K]) => {
    const keyStr = String(key);
    if (!includeAdminOnly && (keyStr.startsWith('dev') || keyStr.startsWith('exp') || BACKUP_SECRET_PREF_KEYS.has(keyStr))) {
      return;
    }
    // K-4: Never overwrite real secret credentials with exported '***' mask placeholders
    if (BACKUP_SECRET_PREF_KEYS.has(keyStr) && typeof val === 'string' && val.trim() === '***') {
      return;
    }
    (patch as Record<string, unknown>)[key] = val;
  };

  for (const k of PREF_BOOL_KEYS) {
    if (!includeAdminOnly && (k.startsWith('dev') || k.startsWith('exp') || BACKUP_SECRET_PREF_KEYS.has(k))) {
      continue;
    }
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
  if (obj.theme === 'system' || obj.theme === 'dark' || obj.theme === 'light') setField('theme', obj.theme);
  if (typeof obj.preset === 'string' && obj.preset.trim().length > 0 && obj.preset.length <= 64) {
    setField('preset', obj.preset.trim());
  }
  if (obj.lang === 'tr' || obj.lang === 'en') setField('lang', obj.lang);
  if (
    obj.screenOrientationLock === 'auto' ||
    obj.screenOrientationLock === 'portrait' ||
    obj.screenOrientationLock === 'landscape'
  ) {
    setField('screenOrientationLock', obj.screenOrientationLock);
  }
  if (obj.wheelSide === 'left' || obj.wheelSide === 'center' || obj.wheelSide === 'right') {
    setField('wheelSide', obj.wheelSide);
  }
  if (obj.veUtilityDockAlign === 'left' || obj.veUtilityDockAlign === 'center' || obj.veUtilityDockAlign === 'right') {
    setField('veUtilityDockAlign', obj.veUtilityDockAlign);
  }
  const rawAudioLayoutMode = includeAdminOnly
    ? (obj.expTimelineAudioLayoutMode ?? obj.timelineAudioLayoutMode)
    : obj.timelineAudioLayoutMode;
  if (
    rawAudioLayoutMode === 'classic' ||
    rawAudioLayoutMode === 'paired' ||
    rawAudioLayoutMode === 'embedded'
  ) {
    patch.timelineAudioLayoutMode = rawAudioLayoutMode;
    patch.expTimelineAudioLayoutMode = rawAudioLayoutMode;
  }
  const rawWaveformStyle = includeAdminOnly
    ? (obj.expTimelineWaveformStyle ?? obj.timelineWaveformStyle)
    : obj.timelineWaveformStyle;
  if (
    typeof rawWaveformStyle === 'string' &&
    EXP_TIMELINE_WAVEFORM_STYLES.some((s) => s.id === rawWaveformStyle)
  ) {
    patch.timelineWaveformStyle = rawWaveformStyle as Prefs['timelineWaveformStyle'];
    patch.expTimelineWaveformStyle = rawWaveformStyle as Prefs['expTimelineWaveformStyle'];
  }
  const rawJobDetail = includeAdminOnly
    ? (obj.expJobDetailLevel ?? obj.jobDetailLevel)
    : obj.jobDetailLevel;
  if (rawJobDetail === 'standard' || rawJobDetail === 'detailed' || rawJobDetail === 'technical') {
    patch.jobDetailLevel = rawJobDetail;
    patch.expJobDetailLevel = rawJobDetail;
  }
  // Keep paired canonical boolean preferences mirrored onto their exp* runtime aliases on restore
  const pairedBoolAliases: Array<[keyof Prefs, keyof Prefs]> = [
    ['timelineWaveformStyleEnabled', 'expTimelineWaveformStyleEnabled'],
    ['timelineAudioLayoutEnabled', 'expTimelineAudioLayoutEnabled'],
    ['veSmartInspectorPreview', 'expVeSmartInspectorPreview'],
    ['jobFloatingDefault', 'expJobFloatingDefault'],
    ['jobDetailedMetrics', 'expJobDetailedMetrics'],
    ['dlRecommendedEngineGlow', 'expDlRecommendedEngineGlow'],
  ];
  for (const [canonKey, expKey] of pairedBoolAliases) {
    const val = includeAdminOnly
      ? (typeof obj[expKey] === 'boolean' ? obj[expKey] : obj[canonKey])
      : obj[canonKey];
    if (typeof val === 'boolean') {
      (patch as Record<string, unknown>)[canonKey] = val;
      (patch as Record<string, unknown>)[expKey] = val;
    }
  }
  if (obj.uiScale === 'compact' || obj.uiScale === 'default' || obj.uiScale === 'large') {
    setField('uiScale', obj.uiScale);
  }
  if (obj.cornerStyle === 'sharp' || obj.cornerStyle === 'balanced' || obj.cornerStyle === 'soft') {
    setField('cornerStyle', obj.cornerStyle);
  }
  if (
    obj.downloadEngine === 'builtin' ||
    obj.downloadEngine === 'newpipe' ||
    obj.downloadEngine === 'ytdlp_native' ||
    obj.downloadEngine === 'cobalt'
  ) {
    setField('downloadEngine', obj.downloadEngine);
  }
  if (
    obj.preferredVideoQuality === 'best' ||
    obj.preferredVideoQuality === '1080p' ||
    obj.preferredVideoQuality === '720p' ||
    obj.preferredVideoQuality === '480p' ||
    obj.preferredVideoQuality === '360p'
  ) {
    setField('preferredVideoQuality', obj.preferredVideoQuality);
  }
  if (obj.ytDlpUpdateChannel === 'stable' || obj.ytDlpUpdateChannel === 'nightly') {
    setField('ytDlpUpdateChannel', obj.ytDlpUpdateChannel);
  }
  if (
    obj.defaultOcrLang === 'tur' ||
    obj.defaultOcrLang === 'eng' ||
    obj.defaultOcrLang === 'tur+eng' ||
    obj.defaultOcrLang === 'deu' ||
    obj.defaultOcrLang === 'fra' ||
    obj.defaultOcrLang === 'spa' ||
    obj.defaultOcrLang === 'ara' ||
    obj.defaultOcrLang === 'rus'
  ) {
    setField('defaultOcrLang', obj.defaultOcrLang);
  }
  if (obj.qrDefaultEcc === 'L' || obj.qrDefaultEcc === 'M' || obj.qrDefaultEcc === 'Q' || obj.qrDefaultEcc === 'H') {
    setField('qrDefaultEcc', obj.qrDefaultEcc);
  }
  if (obj.veEncoderPreset === 'ultrafast' || obj.veEncoderPreset === 'veryfast' || obj.veEncoderPreset === 'fast') {
    setField('veEncoderPreset', obj.veEncoderPreset);
  }

  if (includeAdminOnly) {
    if (
      obj.devFontFamily === 'default' ||
      obj.devFontFamily === 'mono' ||
      obj.devFontFamily === 'serif' ||
      obj.devFontFamily === 'system'
    ) {
      setField('devFontFamily', obj.devFontFamily);
    }
    if (
      obj.devColorVisionMode === 'none' ||
      obj.devColorVisionMode === 'grayscale' ||
      obj.devColorVisionMode === 'high_contrast' ||
      obj.devColorVisionMode === 'protanopia' ||
      obj.devColorVisionMode === 'deuteranopia' ||
      obj.devColorVisionMode === 'invert'
    ) {
      setField('devColorVisionMode', obj.devColorVisionMode);
    }
    if (obj.expWheelSpinTrigger === 'always' || obj.expWheelSpinTrigger === 'press') {
      setField('expWheelSpinTrigger', obj.expWheelSpinTrigger);
    }
    if (
      obj.expAltLauncherStyle === 'cascade_sheet' ||
      obj.expAltLauncherStyle === 'radial_fan' ||
      obj.expAltLauncherStyle === 'orbit_tree' ||
      obj.expAltLauncherStyle === 'pill_rail' ||
      obj.expAltLauncherStyle === 'command_deck'
    ) {
      setField('expAltLauncherStyle', obj.expAltLauncherStyle);
    }
    if (
      obj.expAltLauncherLabelMode === 'wrap' ||
      obj.expAltLauncherLabelMode === 'marquee' ||
      obj.expAltLauncherLabelMode === 'cloud' ||
      obj.expAltLauncherLabelMode === 'compact' ||
      obj.expAltLauncherLabelMode === 'hidden'
    ) {
      setField('expAltLauncherLabelMode', obj.expAltLauncherLabelMode);
    }
    if (
      obj.expAltLauncherTextSize === 'sm' ||
      obj.expAltLauncherTextSize === 'md' ||
      obj.expAltLauncherTextSize === 'lg'
    ) {
      setField('expAltLauncherTextSize', obj.expAltLauncherTextSize);
    }
    if (
      obj.expUiSoundProfile === 'mechanical' ||
      obj.expUiSoundProfile === 'water_drop' ||
      obj.expUiSoundProfile === 'glass_chime' ||
      obj.expUiSoundProfile === 'wood_marimba' ||
      obj.expUiSoundProfile === 'cyber_pulse' ||
      obj.expUiSoundProfile === 'soft_pop'
    ) {
      setField('expUiSoundProfile', obj.expUiSoundProfile);
    }
    if (
      obj.expTabTransition === 'classic' ||
      obj.expTabTransition === 'glide' ||
      obj.expTabTransition === 'spring' ||
      obj.expTabTransition === 'liquid' ||
      obj.expTabTransition === 'soft' ||
      obj.expTabTransition === 'instant'
    ) {
      setField('expTabTransition', obj.expTabTransition);
    }
    if (obj.expSnifferBrowserMode === 'mobile' || obj.expSnifferBrowserMode === 'desktop') {
      setField('expSnifferBrowserMode', obj.expSnifferBrowserMode);
    }
    if (
      obj.expDlEmptyQualityStyle === 'change' ||
      obj.expDlEmptyQualityStyle === 'minimal' ||
      obj.expDlEmptyQualityStyle === 'default_badge' ||
      obj.expDlEmptyQualityStyle === 'hide_until_link'
    ) {
      setField('expDlEmptyQualityStyle', obj.expDlEmptyQualityStyle);
    }
    if (obj.expMotionTrackPriority === 'pip_first' || obj.expMotionTrackPriority === 'shape_first') {
      setField('expMotionTrackPriority', obj.expMotionTrackPriority);
    }
  }

  if (
    obj.proDlDefaultSubtitles === 'off' ||
    obj.proDlDefaultSubtitles === 'tr' ||
    obj.proDlDefaultSubtitles === 'en' ||
    obj.proDlDefaultSubtitles === 'auto'
  ) {
    setField('proDlDefaultSubtitles', obj.proDlDefaultSubtitles);
  }
  if (
    obj.proImageDefaultFormat === 'webp' ||
    obj.proImageDefaultFormat === 'jpeg' ||
    obj.proImageDefaultFormat === 'avif' ||
    obj.proImageDefaultFormat === 'png'
  ) {
    setField('proImageDefaultFormat', obj.proImageDefaultFormat);
  }
  if (
    obj.proDlDebridProvider === 'none' ||
    obj.proDlDebridProvider === 'realdebrid' ||
    obj.proDlDebridProvider === 'alldebrid'
  ) {
    setField('proDlDebridProvider', obj.proDlDebridProvider);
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
        | 'dlSiteHeaders'
        | 'dlProxyUrl'
        | 'dlPoToken'
        | 'proDlDefaultQuality'
        | 'proDlDefaultAudioQuality'
        | 'proAudioDefaultEq'
        | 'dlFilenameTemplate'
        | 'defaultFilenameTemplate'
        | 'dlScheduleStart'
        | 'dlScheduleEnd'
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
    ['dlSiteHeaders', 4096],
    ['dlProxyUrl', 512],
    ['dlPoToken', 1024],
    ['proDlDefaultQuality', 32],
    ['proDlDefaultAudioQuality', 32],
    ['proAudioDefaultEq', 64],
    ['dlFilenameTemplate', 256],
    ['defaultFilenameTemplate', 256],
    ['dlScheduleStart', 16],
    ['dlScheduleEnd', 16],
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
    setField('wheelIconStyle', obj.wheelIconStyle as Prefs['wheelIconStyle']);
  }
  if (typeof obj.wheelInnerStyle === 'string' && obj.wheelInnerStyle.length <= 40) {
    setField('wheelInnerStyle', obj.wheelInnerStyle as Prefs['wheelInnerStyle']);
  }
  if (typeof obj.wheelMenuStyle === 'string') {
    setField('wheelMenuStyle', normalizeWheelMenuStyle(obj.wheelMenuStyle).style);
  }
  if (includeAdminOnly) {
    if (typeof obj.expWheelBurnStyle === 'string' && obj.expWheelBurnStyle.length <= 40) {
      setField('expWheelBurnStyle', obj.expWheelBurnStyle as Prefs['expWheelBurnStyle']);
    }
    if (obj.expWheelShape === null || (typeof obj.expWheelShape === 'string' && obj.expWheelShape.length <= 40)) {
      setField('expWheelShape', obj.expWheelShape as Prefs['expWheelShape']);
    }
    if (typeof obj.expWheelSpinMode === 'string' && obj.expWheelSpinMode.length <= 40) {
      setField('expWheelSpinMode', obj.expWheelSpinMode as Prefs['expWheelSpinMode']);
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
      if (v === null) {
        setField(hk, null);
      } else if (typeof v === 'string' && /^#[0-9A-Fa-f]{6}$/.test(v.trim())) {
        setField(hk, v.trim().toUpperCase());
      }
    }
  }

  // Clamped numeric settings
  const clampInt = (v: unknown, min: number, max: number): number | null =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : null;
  const clampFloat = (v: unknown, min: number, max: number): number | null =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : null;

  const cf = clampInt(obj.concurrentFragments, 1, 8);
  if (cf !== null) setField('concurrentFragments', cf);

  const cellLim = clampInt(obj.cellularLimitMb, 10, 10000);
  if (cellLim !== null) setField('cellularLimitMb', cellLim);

  const rateLimit = clampInt(obj.dlRateLimitKbps, 0, 1_000_000);
  if (rateLimit !== null) setField('dlRateLimitKbps', rateLimit);

  const autoCleanDays = clampInt(obj.libraryAutoCleanDays, 0, 365);
  if (autoCleanDays !== null) setField('libraryAutoCleanDays', autoCleanDays);

  const trashDays = clampInt(obj.trashRetentionDays, 1, 365);
  if (trashDays !== null) setField('trashRetentionDays', trashDays);

  const veBitrate = clampFloat(obj.veDefaultBitrateMbps, 0.5, 200);
  if (veBitrate !== null) setField('veDefaultBitrateMbps', veBitrate);

  if (
    obj.proDlRangeConnections === 2 ||
    obj.proDlRangeConnections === 4 ||
    obj.proDlRangeConnections === 6 ||
    obj.proDlRangeConnections === 8
  ) {
    setField('proDlRangeConnections', obj.proDlRangeConnections);
  }
  if (obj.proDlQueueConcurrency === 1 || obj.proDlQueueConcurrency === 2 || obj.proDlQueueConcurrency === 3) {
    setField('proDlQueueConcurrency', obj.proDlQueueConcurrency);
  }
  const silenceDb = clampInt(obj.proAudioSilenceThresholdDb, -80, -5);
  if (silenceDb !== null) setField('proAudioSilenceThresholdDb', silenceDb);

  const imgQ = clampInt(obj.proImageDefaultQuality, 1, 100);
  if (imgQ !== null) setField('proImageDefaultQuality', imgQ);

  const imgKb = clampInt(obj.proImageDefaultTargetKb, 10, 50000);
  if (imgKb !== null) setField('proImageDefaultTargetKb', imgKb);

  const bgTol = clampInt(obj.proImageBgTolerance, 0, 100);
  if (bgTol !== null) setField('proImageBgTolerance', bgTol);

  if (includeAdminOnly) {
    const fontScale = clampInt(obj.devGlobalFontScale, 75, 150);
    if (fontScale !== null) setField('devGlobalFontScale', fontScale);

    const letterSp = clampFloat(obj.devLetterSpacing, -2, 6);
    if (letterSp !== null) setField('devLetterSpacing', letterSp);

    if (obj.devGlobalRadius === null) {
      setField('devGlobalRadius', null);
    } else {
      const rad = clampInt(obj.devGlobalRadius, 0, 32);
      if (rad !== null) setField('devGlobalRadius', rad);
    }
    if (obj.devGlassBlur === null) {
      setField('devGlassBlur', null);
    } else {
      const blur = clampInt(obj.devGlassBlur, 0, 40);
      if (blur !== null) setField('devGlassBlur', blur);
    }
    const animSpd = clampFloat(obj.devAnimationSpeed, 0.25, 3);
    if (animSpd !== null) setField('devAnimationSpeed', animSpd);

    const hueRot = clampInt(obj.devGlobalHueRotate, -180, 180);
    if (hueRot !== null) setField('devGlobalHueRotate', hueRot);
  }

  // Arrays
  const isStringArray = (v: unknown): v is string[] =>
    Array.isArray(v) && v.every((item) => typeof item === 'string' && item.length <= 120);

  if (isStringArray(obj.mainWheelItems) && obj.mainWheelItems.length > 0 && obj.mainWheelItems.length <= 24) {
    setField('mainWheelItems', obj.mainWheelItems);
  }
  const validSuites = new Set(['audio_studio', 'image_pro', 'pdf_organize', 'archive', 'pipeline', 'qr_studio']);
  if (Array.isArray(obj.proSuitesOrder)) {
    const filtered = obj.proSuitesOrder.filter(
      (s): s is 'audio_studio' | 'image_pro' | 'pdf_organize' | 'archive' | 'pipeline' | 'qr_studio' =>
        typeof s === 'string' && validSuites.has(s)
    );
    if (filtered.length > 0) setField('proSuitesOrder', filtered);
  }
  if (isStringArray(obj.proHiddenSuites) && obj.proHiddenSuites.length <= 20) {
    setField('proHiddenSuites', obj.proHiddenSuites);
  }
  const rawSbCats = obj.proDlSponsorBlockCats ?? obj.proDlSponsorBlockCategories;
  if (isStringArray(rawSbCats) && rawSbCats.length <= 20) {
    setField('proDlSponsorBlockCats', rawSbCats);
  }
  const validAudioFx = new Set<AudioEffectModelId>([
    'warm_tape',
    'lofi_chill',
    'subtle_echo',
    'noise_reduction_lite',
    'vocal_enhancer',
  ]);
  if (Array.isArray(obj.proAudioEffectQueue)) {
    setField(
      'proAudioEffectQueue',
      obj.proAudioEffectQueue.filter(
        (x): x is AudioEffectModelId => typeof x === 'string' && validAudioFx.has(x as AudioEffectModelId)
      )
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
      setField('wheelConfig', {
        ...fallbackWheelConfig,
        ...nextWc,
      });
    }
  }

  if (obj.videoEditorSizing && typeof obj.videoEditorSizing === 'object' && !Array.isArray(obj.videoEditorSizing)) {
    const ves = obj.videoEditorSizing as Record<string, unknown>;
    const hasValidKey = ['dockTabHeight', 'controlBtnSize', 'colorSwatchSize', 'watermarkGridHeight'].some(
      (k) => typeof ves[k] === 'number' && Number.isFinite(ves[k] as number)
    );
    if (hasValidKey) {
      setField('videoEditorSizing', clampVideoEditorSizing(ves as Prefs['videoEditorSizing']));
    }
  }

  return Object.keys(patch).length > 0 ? patch : null;
}

// ============================================================================
// O-10: Strict schema validators for non-prefs arrays in Settings backup JSON
// ============================================================================

const VALID_PIPELINE_STEP_TYPES: ReadonlySet<PipelineStepType> = new Set([
  'resize',
  'convert_webp',
  'convert_jpeg',
  'convert_png',
  'compress_target_kb',
  'watermark_text',
  'remove_bg',
  'grayscale',
  'zip_bundle',
]);

const VALID_AUTO_CAT_BUCKETS: ReadonlySet<AutoCategoryBucket> = new Set([
  'video',
  'audio',
  'image',
  'archive',
  'document',
]);

const SAFE_HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function validateImportedPipelines(raw: unknown): MorphPipeline[] | null {
  if (!Array.isArray(raw)) return null;
  const out: MorphPipeline[] = [];
  const seenIds = new Set<string>();
  for (const item of raw) {
    if (out.length >= 50) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim() : '';
    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    const description = typeof obj.description === 'string' ? obj.description.trim().slice(0, 240) : '';
    if (!id || id.length > 80 || seenIds.has(id) || !name || name.length > 100) continue;
    if (!Array.isArray(obj.steps) || obj.steps.length === 0) continue;

    const steps: PipelineStep[] = [];
    for (const s of obj.steps) {
      if (steps.length >= 20) break;
      if (!s || typeof s !== 'object' || Array.isArray(s)) continue;
      const so = s as Record<string, unknown>;
      const stepId = typeof so.id === 'string' && so.id.trim().length > 0 ? so.id.trim().slice(0, 64) : `step_${steps.length + 1}`;
      if (typeof so.type !== 'string' || !VALID_PIPELINE_STEP_TYPES.has(so.type as PipelineStepType)) {
        continue;
      }
      const param =
        typeof so.param === 'string' ? so.param.slice(0, 200) : undefined;
      steps.push({
        id: stepId,
        type: so.type as PipelineStepType,
        ...(param !== undefined ? {param} : {}),
      });
    }
    if (steps.length === 0) continue;
    seenIds.add(id);
    const createdAt =
      typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt) && obj.createdAt >= 0
        ? Math.floor(obj.createdAt)
        : Date.now();
    out.push({id, name, description, steps, createdAt});
  }
  return out.length > 0 ? out : null;
}

export function validateImportedLibraryFolders(raw: unknown): LibraryFolder[] | null {
  if (!Array.isArray(raw)) return null;
  const out: LibraryFolder[] = [];
  const seenIds = new Set<string>();
  for (const item of raw) {
    if (out.length >= 60) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim() : '';
    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    const color = typeof obj.color === 'string' ? obj.color.trim() : '';
    if (!id || id.length > 80 || seenIds.has(id) || !name || name.length > 80) continue;
    if (!SAFE_HEX_COLOR_RE.test(color)) continue;
    const icon = typeof obj.icon === 'string' && obj.icon.trim().length <= 40 ? obj.icon.trim() : undefined;
    seenIds.add(id);
    out.push({id, name, color: color.toUpperCase(), ...(icon ? {icon} : {})});
  }
  return out.length > 0 ? out : null;
}

export function validateImportedAutoCategoryRules(raw: unknown): DownloadAutoCategoryRule[] | null {
  if (!Array.isArray(raw)) return null;
  const out: DownloadAutoCategoryRule[] = [];
  const seenBuckets = new Set<AutoCategoryBucket>();
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.bucket !== 'string' || !VALID_AUTO_CAT_BUCKETS.has(obj.bucket as AutoCategoryBucket)) {
      continue;
    }
    const bucket = obj.bucket as AutoCategoryBucket;
    if (seenBuckets.has(bucket)) continue;
    if (typeof obj.enabled !== 'boolean') continue;
    const labelTr = typeof obj.labelTr === 'string' ? obj.labelTr.trim().slice(0, 80) : '';
    const labelEn = typeof obj.labelEn === 'string' ? obj.labelEn.trim().slice(0, 80) : '';
    const folderId = typeof obj.folderId === 'string' ? obj.folderId.trim().slice(0, 80) : '';
    const folderName = typeof obj.folderName === 'string' ? obj.folderName.trim().slice(0, 80) : '';
    const folderColor = typeof obj.folderColor === 'string' ? obj.folderColor.trim() : '';
    if (!labelTr || !labelEn || !folderId || !folderName || !SAFE_HEX_COLOR_RE.test(folderColor)) {
      continue;
    }
    if (!Array.isArray(obj.extensions)) continue;
    const extensions = obj.extensions
      .filter((e): e is string => typeof e === 'string')
      .map((e) => e.trim().toLowerCase().replace(/^\./, ''))
      .filter((e) => /^[a-z0-9]{1,12}$/.test(e))
      .slice(0, 40);
    if (extensions.length === 0) continue;
    seenBuckets.add(bucket);
    out.push({
      bucket,
      enabled: obj.enabled,
      labelTr,
      labelEn,
      extensions,
      folderId,
      folderName,
      folderColor: folderColor.toUpperCase(),
    });
  }
  return out.length > 0 ? out : null;
}

export function validateImportedPinnedTools(raw: unknown): QuickToolEntry[] | null {
  if (!Array.isArray(raw)) return null;
  if (raw.length === 0) return [];
  const out: QuickToolEntry[] = [];
  const seenIds = new Set<string>();
  for (const item of raw) {
    if (out.length >= 10) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim() : '';
    const labelTr = typeof obj.labelTr === 'string' ? obj.labelTr.trim() : '';
    const labelEn = typeof obj.labelEn === 'string' ? obj.labelEn.trim() : '';
    if (!id || id.length > 80 || seenIds.has(id) || !labelTr || labelTr.length > 80 || !labelEn || labelEn.length > 80) {
      continue;
    }
    seenIds.add(id);
    out.push({id, labelTr, labelEn});
  }
  return out.length > 0 ? out : null;
}
