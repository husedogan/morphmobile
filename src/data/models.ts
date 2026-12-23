export type FileKind = 'image' | 'pdf' | 'archive' | 'video' | 'audio' | 'document' | 'other';

export interface PickedFile {
  id: string;
  file: File;
  name: string;
  baseName: string;
  ext: string;
  size: number;
  mime: string;
  kind: FileKind;
  previewUrl?: string;
}

export type ToolId =
  | 'CONVERT'
  | 'COMPRESS'
  | 'METADATA'
  | 'EDIT'
  | 'CROP'
  | 'FILTERS'
  | 'WATERMARK'
  | 'FRAME'
  | 'COLLAGE'
  | 'STITCH_IMAGES'
  | 'SCAN_DOC'
  | 'SOCIAL_FIT'
  | 'REDACT'
  | 'IMAGE_GRID_SPLIT'
  | 'GIF_MAKE'
  | 'PASSPORT_GRID'
  | 'DPI_CONVERT'
  | 'ICON_PACK'
  | 'PDF_VIEWER'
  | 'PDF_CREATE'
  | 'PDF_MERGE'
  | 'PDF_SPLIT'
  | 'PDF_REMOVE_PAGES'
  | 'PDF_EXTRACT_PAGES'
  | 'PDF_ROTATE'
  | 'PDF_WATERMARK'
  | 'PDF_GRAYSCALE'
  | 'PDF_NUP'
  | 'PDF_OPTIMIZE'
  | 'PDF_STAMP'
  | 'PDF_TO_IMAGES'
  | 'ZIP_CREATE'
  | 'ZIP_EXTRACT'
  | 'BATCH_RENAME'
  | 'FILE_HASH_INFO'
  | 'OCR_TEXT'
  | 'FILE_ENCRYPT'
  | 'FILE_DECRYPT';

export interface ToolDef {
  id: ToolId;
  titleKey: string;
  descKey: string;
  titleTr?: string;
  titleEn?: string;
  descTr?: string;
  descEn?: string;
}

export type ServerField =
  | 'format'
  | 'quality'
  | 'time'
  | 'speed'
  | 'channels'
  | 'aspect'
  | 'interval'
  | 'rotateMode'
  | 'loopCount'
  | 'fadeSec'
  | 'audioSpeedMode';

export interface ServerToolDef {
  id: string;
  titleTr: string;
  titleEn: string;
  descTr: string;
  descEn: string;
  kinds: FileKind[];
  formats: string[];
  fields: ServerField[];
  minFiles?: number;
}

export interface ExportItem {
  id: string;
  name: string;
  mime: string;
  size: number;
  createdAt: number;
  tool: string;
  blob: Blob;
  previewUrl?: string;
  nativeUri?: string;
  nativePath?: string;
  nativeDirectory?: string;
  qualityNotice?: string;
  starred?: boolean;
  deletedAt?: number;
  tags?: string[];
}

export interface ExportResult {
  items: ExportItem[];
  tool: string;
  sourceBytes: number;
  note?: string;
}

export type JobPhase =
  | 'resolving'
  | 'downloading'
  | 'paused'
  | 'analyzing'
  | 'merging'
  | 'finalizing'
  | 'rate_limited'
  | 'offline_wait'
  | 'processing';

export interface JobTelemetryMeta {
  isDownload?: boolean;
  filename?: string;
  phase?: JobPhase;
  stageLabel?: string;
  bytesLoaded?: number;
  bytesTotal?: number;
  speedBps?: number;
  segmentsDone?: number;
  segmentsTotal?: number;
  concurrency?: number;
  selectedEngine?: string;
  activeEngine?: string;
  platform?: 'android' | 'pwa';
  attempt?: number;
  maxAttempts?: number;
  httpStatus?: number;
  retryAfterSec?: number;
  rateLimitUntilMs?: number;
  indeterminate?: boolean;
  reportCode?: string;
  sourceDomain?: string;
  processSpeedText?: string;
}

export type JobState =
  | {status: 'idle'}
  | {
      status: 'running';
      title: string;
      progress: number;
      step: string;
      canCancel: boolean;
      meta?: JobTelemetryMeta;
    }
  | {status: 'done'; result: ExportResult; fromLinkDownload?: boolean}
  | {
      status: 'failed';
      message: string;
      title?: string;
      isLinkFailure?: boolean;
      reportCode?: string;
      nextStep?: string;
      meta?: JobTelemetryMeta;
    }
  | {status: 'cancelled'; title?: string; isDownload?: boolean};

export type DownloadEngineId = 'builtin' | 'newpipe' | 'ytdlp_native' | 'cobalt';
export type VideoQualityPref = 'best' | '1080p' | '720p' | '480p' | '360p';

export type WheelDisplayMode = 'smart' | 'pinned' | 'all';

export const MIN_WHEEL_SLICES = 3;
export const MAX_WHEEL_SLICES = 15;
export const MAX_EIGHTGEN_WHEEL_SLICES = 16;
export const MAX_HEX_WHEEL_SLICES = 14;

export function getMaxWheelSlicesForStyle(style?: WheelMenuStylePref | null): number {
  if (style === 'eightgen') return MAX_EIGHTGEN_WHEEL_SLICES;
  if (style === 'cyber_hex') return MAX_HEX_WHEEL_SLICES;
  return MAX_WHEEL_SLICES;
}

export interface WheelConfigPrefs {
  mode: WheelDisplayMode;
  modeConvert?: WheelDisplayMode;
  modeTools?: WheelDisplayMode;
  modeActions?: WheelDisplayMode;
  styleConvert?: WheelMenuStylePref;
  styleTools?: WheelMenuStylePref;
  styleActions?: WheelMenuStylePref;
  styleMain?: WheelMenuStylePref;
  pinnedConvert: string[];
  pinnedTools: string[];
  pinnedActions: string[];
}

export const DEFAULT_WHEEL_CONFIG: WheelConfigPrefs = {
  mode: 'smart',
  modeConvert: 'smart',
  modeTools: 'smart',
  modeActions: 'smart',
  pinnedConvert: ['pdf', 'jpg', 'png', 'webp', 'mp3', 'mp4', 'docx', 'gif'],
  pinnedTools: [
    'local:COMPRESS',
    'local:SCAN_DOC',
    'local:CROP',
    'local:PDF_VIEWER',
    'local:PDF_CREATE',
    'local:PDF_MERGE',
    'local:PDF_SPLIT',
    'local:PDF_REMOVE_PAGES',
    'server:video_compress',
    'server:video_extract_audio',
    'server:audio_trim',
    'server:office_to_pdf',
  ],
  pinnedActions: [
    'action:sheet',
    'action:open',
    'action:share',
    'local:BATCH_RENAME',
    'action:reverse',
    'local:ZIP_CREATE',
  ],
};

export function getWheelModeForKind(
  cfg: WheelConfigPrefs | undefined,
  kind: 'convert' | 'tools' | 'actions'
): WheelDisplayMode {
  const c = cfg ?? DEFAULT_WHEEL_CONFIG;
  if (kind === 'convert') return c.modeConvert ?? c.mode ?? 'smart';
  if (kind === 'tools') return c.modeTools ?? c.mode ?? 'smart';
  return c.modeActions ?? c.mode ?? 'smart';
}

export function normalizeWheelMenuStyle(raw: unknown): {
  style: WheelMenuStylePref;
  migratedFromAura: boolean;
} {
  if (raw === 'floating_petals' || raw === 'aura' || raw === 'AURA') {
    return {style: 'eightgen', migratedFromAura: true};
  }
  if (
    raw === 'classic' ||
    raw === 'eightgen' ||
    raw === 'crystal_ring' ||
    raw === 'neon_orbit' ||
    raw === 'cyber_hex' ||
    raw === 'cinema_dial'
  ) {
    return {style: raw, migratedFromAura: false};
  }
  return {style: 'classic', migratedFromAura: false};
}

export function getWheelStyleForKind(
  prefs: Prefs | undefined,
  kind: 'convert' | 'tools' | 'actions' | 'main' | null
): WheelMenuStylePref {
  const fallback = normalizeWheelMenuStyle(prefs?.wheelMenuStyle).style;
  const cfg = prefs?.wheelConfig;
  if (!cfg || !kind) return fallback;
  const raw =
    kind === 'convert'
      ? cfg.styleConvert
      : kind === 'tools'
        ? cfg.styleTools
        : kind === 'actions'
          ? cfg.styleActions
          : cfg.styleMain;
  return raw ? normalizeWheelMenuStyle(raw).style : fallback;
}

export type MainWheelCategory = 'all' | 'nav' | 'media' | 'tools';

export interface MainWheelItemDef {
  id: string;
  labelKey: string;
  descKey: string;
  category: Exclude<MainWheelCategory, 'all'>;
}

export const DEFAULT_MAIN_WHEEL_ITEMS: string[] = [
  'nav:studio',
  'nav:library',
  'nav:server',
  'open:web',
  'pick:files',
  'pick:photos',
];

export const ALL_MAIN_WHEEL_CATALOG: MainWheelItemDef[] = [
  {id: 'nav:studio', labelKey: 'Studio', descKey: 'MainWheelDescStudio', category: 'nav'},
  {id: 'nav:library', labelKey: 'Library', descKey: 'MainWheelDescLibrary', category: 'nav'},
  {id: 'nav:settings', labelKey: 'Settings', descKey: 'MainWheelDescSettings', category: 'nav'},
  {id: 'nav:server', labelKey: 'WheelCloud', descKey: 'MainWheelDescServer', category: 'nav'},
  {id: 'pick:files', labelKey: 'WheelPick', descKey: 'MainWheelDescPickFiles', category: 'media'},
  {id: 'pick:photos', labelKey: 'WheelPhotos', descKey: 'MainWheelDescPickPhotos', category: 'media'},
  {id: 'open:web', labelKey: 'WheelLink', descKey: 'MainWheelDescLink', category: 'media'},
  {id: 'open:video_editor', labelKey: 'MainWheelVideoEditor', descKey: 'MainWheelDescVideoEditor', category: 'media'},
  {id: 'open:audio_studio', labelKey: 'MainWheelAudioStudio', descKey: 'MainWheelDescAudioStudio', category: 'media'},
  {id: 'open:image_pro', labelKey: 'MainWheelImagePro', descKey: 'MainWheelDescImagePro', category: 'media'},
  {id: 'open:pdf_archive', labelKey: 'MainWheelPdfArchive', descKey: 'MainWheelDescPdfArchive', category: 'tools'},
  {id: 'open:qr_studio', labelKey: 'MainWheelQrStudio', descKey: 'MainWheelDescQrStudio', category: 'tools'},
  {id: 'open:doc_viewer', labelKey: 'MainWheelDocViewer', descKey: 'MainWheelDescDocViewer', category: 'tools'},
  {id: 'open:convert', labelKey: 'Convert', descKey: 'MainWheelDescConvert', category: 'tools'},
  {id: 'open:tools', labelKey: 'Tools', descKey: 'MainWheelDescTools', category: 'tools'},
  {id: 'action:sheet', labelKey: 'FileActions', descKey: 'MainWheelDescFileActions', category: 'tools'},
  {id: 'action:share', labelKey: 'WheelShare', descKey: 'MainWheelDescShare', category: 'tools'},
  {id: 'action:save', labelKey: 'WheelSaveSource', descKey: 'MainWheelDescSave', category: 'tools'},
  {id: 'action:clear', labelKey: 'WheelClear', descKey: 'MainWheelDescClear', category: 'tools'},
  {id: 'local:COMPRESS', labelKey: 'ToolCompress', descKey: 'ToolCompressDesc', category: 'tools'},
  {id: 'local:SCAN_DOC', labelKey: 'ToolScanDoc', descKey: 'ToolScanDocDesc', category: 'tools'},
  {id: 'local:PDF_CREATE', labelKey: 'ToolPdfCreate', descKey: 'ToolPdfCreateDesc', category: 'tools'},
  {id: 'local:PDF_MERGE', labelKey: 'ToolPdfMerge', descKey: 'ToolPdfMergeDesc', category: 'tools'},
  {id: 'local:ZIP_CREATE', labelKey: 'ToolZipCreate', descKey: 'ToolZipCreateDesc', category: 'tools'},
];

export type UiScalePref = 'compact' | 'default' | 'large';
export type AppAutoScaleModePref = 'compact_fit' | 'balanced' | 'comfort_read';
export type CornerStylePref = 'sharp' | 'balanced' | 'soft';
export type WheelSidePref = 'left' | 'center' | 'right';
export type WheelIconStylePref =
  | 'wheel'
  | 'morph'
  | 'gear'
  | 'compass'
  | 'hex'
  | 'squircle'
  | 'diamond'
  | 'pill_dock'
  | 'octa_shield'
  | 'blade_hex'
  | 'star_prism'
  | 'shield_crest'
  | 'clover_badge'
  | 'chamfer_box'
  | 'penta_crest'
  | 'seal_badge'
  | 'hex_tall'
  | 'octa_star'
  | 'star_five'
  | 'star_six'
  | 'plus_cross'
  | 'delta_tri'
  | 'clover_four'
  | 'pebble_soft'
  | 'arch_dome'
  | 'leaf_drop';

export type WheelInnerStylePref =
  | 'auto'
  | 'minimal_dot'
  | 'morph_m'
  | 'wheel_spokes'
  | 'turbine'
  | 'orbit'
  | 'gear_hub'
  | 'atom_core'
  | 'compass_core'
  | 'vortex_core'
  | 'halo_core'
  | 'pulse_core'
  | 'sparkles_core'
  | 'polar_star'
  | 'hex_core'
  | 'diamond_core'
  | 'infinity_loop'
  | 'bolt'
  | 'crosshair'
  | 'grid_quad'
  | 'aperture'
  | 'prism_tri';

export type WheelBurnStylePref =
  | 'classic_fire'
  | 'plasma_blue'
  | 'emerald_acid'
  | 'violet_void'
  | 'solar_gold'
  | 'frost_shatter'
  | 'cyber_glitch'
  | 'crimson_magma'
  | 'lightning_arc'
  | 'sakura_ember'
  | 'rainbow_prism'
  | 'obsidian_eclipse';

export interface WheelShapeMeta {
  id: WheelIconStylePref;
  titleTr: string;
  titleEn: string;
  descTr: string;
  descEn: string;
}

export type WheelMenuStylePref =
  | 'classic'
  | 'eightgen'
  | 'cyber_hex'
  | 'neon_orbit'
  | 'cinema_dial'
  | 'crystal_ring';

export interface WheelMenuStyleMeta {
  id: WheelMenuStylePref;
  titleTr: string;
  titleEn: string;
  descTr: string;
  descEn: string;
}

export type DownloadShieldKey =
  | 'dlFullHeaders'
  | 'dlDualCookies'
  | 'dlAdBlockShield'
  | 'dlDomGrabber'
  | 'dlSmartRanker'
  | 'dlHlsFmp4Aes'
  | 'dlManifestCache'
  | 'dlHlsResume'
  | 'dlNativeDash'
  | 'dlTokenRefresh'
  | 'dlAutoNetworkResume'
  | 'dlIntegrityGuard'
  | 'dlAutoFallbackChain';

export interface DownloadShieldModuleMeta {
  key: DownloadShieldKey;
  phase: 1 | 2 | 3 | 4;
  titleTr: string;
  titleEn: string;
  descTr: string;
  descEn: string;
}

export const DOWNLOAD_SHIELD_MODULES: readonly DownloadShieldModuleMeta[] = [
  {
    key: 'dlFullHeaders',
    phase: 1,
    titleTr: '1. Tam Başlık Klonlayıcı',
    titleEn: '1. Full Header Cloner',
    descTr: 'Tarayıcıdaki Authorization ve özel güvenlik başlıklarını indirme motoruna aktararak 403 hatalarını azaltır.',
    descEn: 'Forwards Authorization and custom player headers from WebView to prevent 403 Forbidden errors.',
  },
  {
    key: 'dlDualCookies',
    phase: 1,
    titleTr: '2. Çift Alan Adı Çerez Köprüsü',
    titleEn: '2. Dual-Domain Cookie Bridge',
    descTr: 'Hem açık sayfanın hem de video CDN sunucusunun çerezlerini birleştirip oturum isteyen siteleri sorunsuz indirir.',
    descEn: 'Merges cookies from both the webpage domain and media CDN domain for authenticated streams.',
  },
  {
    key: 'dlAdBlockShield',
    phase: 1,
    titleTr: '3. Reklam & Pop-up WebView Kalkanı',
    titleEn: '3. Ad-Block & Pop-up Shield',
    descTr: 'Tarayıcıda Aç içinde oynat tuşuna basınca açılan sahte reklam sekmelerini ve reklam ağlarını engeller.',
    descEn: 'Blocks ad/tracker hosts and unwanted pop-up redirects inside the capture browser.',
  },
  {
    key: 'dlDomGrabber',
    phase: 1,
    titleTr: '4. Oynatmadan Yakalama (DOM/Meta)',
    titleEn: '4. Instant DOM & Meta Grabber',
    descTr: 'Sayfa kodundaki <video>, <source>, og:video ve JSON-LD video adreslerini oynatmadan anında yakalar.',
    descEn: 'Detects <video>, <source>, og:video, and JSON-LD media URLs before pressing Play.',
  },
  {
    key: 'dlSmartRanker',
    phase: 1,
    titleTr: '5. Akıllı Reklam & Sessiz Akış Filtresi',
    titleEn: '5. Smart Ad & Audio Stream Ranker',
    descTr: 'Küçük reklam videolarını alta iter ve ayrı ses akışlarını (EXT-X-MEDIA) ana video ile otomatik eşleştirir.',
    descEn: 'Demotes tiny ad clips and automatically pairs separate EXT-X-MEDIA audio tracks with video.',
  },
  {
    key: 'dlHlsFmp4Aes',
    phase: 2,
    titleTr: '6. fMP4 (EXT-X-MAP) & AES-128 HLS Çözücü',
    titleEn: '6. fMP4 (EXT-X-MAP) & AES-128 HLS',
    descTr: 'Yeni nesil .m4s başlatma parçalarını ve AES-128 şifreli HLS akışlarını yerel olarak çözüp oynatılabilir MP4 yapar.',
    descEn: 'Prepends #EXT-X-MAP init segments and locally decrypts AES-128 HLS streams into playable MP4.',
  },
  {
    key: 'dlManifestCache',
    phase: 2,
    titleTr: '7. Tek Kullanımlık Manifest Önbelleği',
    titleEn: '7. Ephemeral Manifest Cache',
    descTr: 'Oynatıcının okuduğu tek kullanımlık .m3u8 ve .mpd gövdelerini bellekte saklayıp ikinci istekte 403/410 yemeyi önler.',
    descEn: 'Caches single-use .m3u8 and .mpd bodies (up to 256 KB) to avoid 403/410 errors on re-fetch.',
  },
  {
    key: 'dlHlsResume',
    phase: 2,
    titleTr: '8. HLS Kaldığı Yerden Devam Kasası',
    titleEn: '8. HLS Segment Checkpoint Resume',
    descTr: 'İnen HLS parçalarını geçici klasörde korur; kopma veya 429 sonrası 0 yerine kaldığı parçadan devam eder.',
    descEn: 'Retains finished HLS segments on disk so retries resume from the last completed chunk.',
  },
  {
    key: 'dlNativeDash',
    phase: 3,
    titleTr: '9. Yerel DASH (.mpd) Akış Motoru',
    titleEn: '9. Native DASH (.mpd) Engine',
    descTr: 'MPEG-DASH (.mpd) akışlarını yt-dlp olmadan da doğrudan yerel motorla ayrıştırıp video + ses indirir.',
    descEn: 'Parses and downloads MPEG-DASH (.mpd) video + audio streams natively without requiring yt-dlp.',
  },
  {
    key: 'dlTokenRefresh',
    phase: 3,
    titleTr: '10. Link Yenileyici & Çerezli yt-dlp Devri',
    titleEn: '10. Token Refresh & Cookie yt-dlp Handoff',
    descTr: 'Süresi dolan linklerde inen parçayı korur ve desteklenen sitelerde tarayıcı çerezleriyle yt-dlp motoruna devreder.',
    descEn: 'Preserves partial downloads on 403/410 expiry and hands off supported sites to yt-dlp with cookies.',
  },
  {
    key: 'dlAutoNetworkResume',
    phase: 4,
    titleTr: '11. Ağ Geçişinde Otomatik Devam',
    titleEn: '11. Auto-Resume on Network Switch',
    descTr: 'Wi-Fi / mobil veri geçişi veya kısa internet kopmalarında indirmeyi düşürmeden bekleyip otomatik devam ettirir.',
    descEn: 'Automatically retries and resumes active transfers after brief network drops or Wi-Fi switches.',
  },
  {
    key: 'dlIntegrityGuard',
    phase: 4,
    titleTr: '12. Bozuk / Sahte HTML Dosya Kontrolü',
    titleEn: '12. Output Integrity Guard',
    descTr: 'İnen dosyanın 0 byte veya video uzantılı sahte bir 403 HTML sayfası olmadığını kontrol edip sahte başarıyı engeller.',
    descEn: 'Verifies downloaded files are non-empty and not HTML error pages disguised with a video extension.',
  },
  {
    key: 'dlAutoFallbackChain',
    phase: 4,
    titleTr: '13. Akıllı Yedek Motor Zinciri',
    titleEn: '13. Smart Auto-Fallback Chain',
    descTr: 'Seçili motor 403/429 veya çözülemedi hatası verirse aynı çerez ve başlıklarla otomatik yedek motora geçer.',
    descEn: 'Automatically falls back to the next best engine with preserved cookies/headers on 403/429 failures.',
  },
];

export function isDownloadShieldOn(prefs: Prefs | undefined, key: DownloadShieldKey): boolean {
  return prefs?.[key] !== false;
}

export const WHEEL_MENU_STYLES: readonly WheelMenuStyleMeta[] = [
  {
    id: 'classic',
    titleTr: 'Klasik',
    titleEn: 'Classic',
    descTr: 'Yumuşak vurgulu tam halka dilimler',
    descEn: 'Clean radial slices with gradient focus',
  },
  {
    id: 'eightgen',
    titleTr: 'Prizma',
    titleEn: 'Prism',
    descTr: 'Sekizgen iç halka, düz kenar ve keskin açılı kılavuzlar',
    descEn: 'Octagonal inner ring with flat edges and crisp angled guides',
  },
  {
    id: 'crystal_ring',
    titleTr: 'Cam Halka',
    titleEn: 'Glass Ring',
    descTr: 'Kesintisiz cam halka ve dış ışık yayı',
    descEn: 'Seamless glass halo with luminous rim highlight',
  },
  {
    id: 'neon_orbit',
    titleTr: 'Minimal',
    titleEn: 'Minimal',
    descTr: 'Çizgisiz ferah zemin ve odak ışığı',
    descEn: 'Borderless open ring with soft active spotlight',
  },
  {
    id: 'cyber_hex',
    titleTr: 'Geometrik',
    titleEn: 'Geometric',
    descTr: 'Yumuşak köşeli yedigen halka ve paralel göbek',
    descEn: 'Soft-bevel heptagonal ring and matching hub',
  },
  {
    id: 'cinema_dial',
    titleTr: 'Stüdyo',
    titleEn: 'Studio',
    descTr: 'Sade nokta işaretli çift çerçeveli halka',
    descEn: 'Refined double-bezel ring with cardinal dots',
  },
];

export interface WheelInnerStyleMeta {
  id: WheelInnerStylePref;
  titleTr: string;
  titleEn: string;
}

export const WHEEL_INNER_STYLES: readonly WheelInnerStyleMeta[] = [
  {id: 'halo_core', titleTr: 'Halka', titleEn: 'Halo'},
  {id: 'morph_m', titleTr: 'Morph', titleEn: 'Morph'},
  {id: 'wheel_spokes', titleTr: 'Çark', titleEn: 'Spokes'},
  {id: 'turbine', titleTr: 'Türbin', titleEn: 'Turbine'},
  {id: 'orbit', titleTr: 'Yörünge', titleEn: 'Orbit'},
  {id: 'polar_star', titleTr: 'Yıldız', titleEn: 'Spark'},
  {id: 'pulse_core', titleTr: 'Dalga', titleEn: 'Pulse'},
  {id: 'diamond_core', titleTr: 'Elmas', titleEn: 'Gem'},
  {id: 'infinity_loop', titleTr: 'Sonsuz', titleEn: 'Loop'},
  {id: 'sparkles_core', titleTr: 'Kıvılcım', titleEn: 'Sparkles'},
] as const;

export const WHEEL_OUTER_SHAPES: readonly WheelShapeMeta[] = [
  {
    id: 'wheel',
    titleTr: 'Yuvarlak',
    titleEn: 'Circle',
    descTr: 'Klasik daire',
    descEn: 'Classic circle',
  },
  {
    id: 'squircle',
    titleTr: 'Karemsi',
    titleEn: 'Squircle',
    descTr: 'Yumuşak kare',
    descEn: 'Smooth squircle',
  },
  {
    id: 'diamond',
    titleTr: 'Elmas',
    titleEn: 'Diamond',
    descTr: '45° prizma',
    descEn: '45° prism',
  },
  {
    id: 'pill_dock',
    titleTr: 'Kapsül',
    titleEn: 'Pill',
    descTr: 'Yatay bar',
    descEn: 'Horizontal pill',
  },
  {
    id: 'octa_shield',
    titleTr: 'Sekizgen',
    titleEn: 'Octagon',
    descTr: '8 köşeli',
    descEn: '8-sided',
  },
  {
    id: 'blade_hex',
    titleTr: 'Altıgen',
    titleEn: 'Hexagon',
    descTr: '6 köşeli',
    descEn: '6-sided',
  },
  {
    id: 'star_prism',
    titleTr: 'Ninja Yıldız',
    titleEn: 'Shuriken',
    descTr: '4 kanatlı',
    descEn: '4-wing star',
  },
  {
    id: 'seal_badge',
    titleTr: 'Mühür',
    titleEn: 'Seal',
    descTr: 'Dalgalı rozet',
    descEn: 'Scalloped badge',
  },
  {
    id: 'clover_badge',
    titleTr: 'Yonca',
    titleEn: 'Clover',
    descTr: '4 yapraklı',
    descEn: '4-lobe clover',
  },
  {
    id: 'hex_tall',
    titleTr: 'Prizma',
    titleEn: 'Prism',
    descTr: 'Köşeli sekizgen',
    descEn: 'Faceted octagon',
  },
] as const;

export const WHEEL_SHAPES_CATALOG: readonly WheelShapeMeta[] = WHEEL_OUTER_SHAPES;
export const EXP_WHEEL_SHAPES: readonly WheelShapeMeta[] = WHEEL_OUTER_SHAPES.slice(1);

export type WheelSpinModePref =
  | 'both_cw'
  | 'outer_ccw_inner_cw'
  | 'outer_cw_inner_ccw'
  | 'both_ccw'
  | 'outer_fixed_inner_cw'
  | 'outer_fixed_inner_ccw'
  | 'pendulum_gyro'
  | 'turbo_counter';

export type WheelSpinTriggerPref = 'always' | 'press';
export type DevColorVisionMode =
  | 'none'
  | 'grayscale'
  | 'high_contrast'
  | 'protanopia'
  | 'deuteranopia'
  | 'invert';
export type DevFontFamily = 'default' | 'mono' | 'serif' | 'system';
export type ScreenOrientationPref = 'auto' | 'portrait' | 'landscape';

export interface WheelSpinModeMeta {
  id: WheelSpinModePref;
  titleTr: string;
  titleEn: string;
  descTr: string;
  descEn: string;
}

export const WHEEL_SPIN_MODES: readonly WheelSpinModeMeta[] = [
  {
    id: 'both_cw',
    titleTr: 'İkisi de Sağa',
    titleEn: 'Both Clockwise',
    descTr: 'Dış ve iç sağa',
    descEn: 'Outer & inner CW',
  },
  {
    id: 'outer_ccw_inner_cw',
    titleTr: 'Dışı Sola, İçi Sağa',
    titleEn: 'Outer CCW, Inner CW',
    descTr: 'Ters jiroskop',
    descEn: 'Counter gyro',
  },
  {
    id: 'outer_cw_inner_ccw',
    titleTr: 'Dışı Sağa, İçi Sola',
    titleEn: 'Outer CW, Inner CCW',
    descTr: 'Çapraz dönüş',
    descEn: 'Cross counter',
  },
  {
    id: 'both_ccw',
    titleTr: 'İkisi de Sola',
    titleEn: 'Both Counter-CW',
    descTr: 'Dış ve iç sola',
    descEn: 'Outer & inner CCW',
  },
  {
    id: 'outer_fixed_inner_cw',
    titleTr: 'Dış Sabit, İçi Sağa',
    titleEn: 'Fixed Shell, Inner CW',
    descTr: 'Yalnızca iç sağa',
    descEn: 'Only inner CW',
  },
  {
    id: 'outer_fixed_inner_ccw',
    titleTr: 'Dış Sabit, İçi Sola',
    titleEn: 'Fixed Shell, Inner CCW',
    descTr: 'Yalnızca iç sola',
    descEn: 'Only inner CCW',
  },
  {
    id: 'pendulum_gyro',
    titleTr: 'Sarkaç & Çark',
    titleEn: 'Pendulum & Core',
    descTr: 'Dış salınır, iç döner',
    descEn: 'Swinging shell',
  },
  {
    id: 'turbo_counter',
    titleTr: 'Çift Hız Ters',
    titleEn: 'Turbo Counter',
    descTr: 'İç 2× hızlı, dış ters',
    descEn: '2x core, reverse shell',
  },
] as const;

export interface WheelBurnStyleMeta {
  id: WheelBurnStylePref;
  titleTr: string;
  titleEn: string;
  accent: string;
  secondary: string;
}

export const WHEEL_BURN_STYLES: readonly WheelBurnStyleMeta[] = [
  {id: 'classic_fire', titleTr: 'Klasik Alev', titleEn: 'Classic Flame', accent: '#FF5722', secondary: '#DC2626'},
  {id: 'plasma_blue', titleTr: 'Mavi Plazma', titleEn: 'Blue Plasma', accent: '#38BDF8', secondary: '#2563EB'},
  {id: 'emerald_acid', titleTr: 'Zümrüt Asit', titleEn: 'Emerald Acid', accent: '#34D399', secondary: '#059669'},
  {id: 'violet_void', titleTr: 'Mor Kara Delik', titleEn: 'Violet Void', accent: '#A855F7', secondary: '#6D28D9'},
  {id: 'solar_gold', titleTr: 'Güneş Patlaması', titleEn: 'Solar Flare', accent: '#FBBF24', secondary: '#D97706'},
  {id: 'frost_shatter', titleTr: 'Buzul Kırılması', titleEn: 'Frost Shatter', accent: '#67E8F9', secondary: '#0284C7'},
  {id: 'cyber_glitch', titleTr: 'Siber Glitch', titleEn: 'Cyber Glitch', accent: '#F43F5E', secondary: '#06B6D4'},
  {id: 'crimson_magma', titleTr: 'Volkanik Magma', titleEn: 'Crimson Magma', accent: '#EA580C', secondary: '#7F1D1D'},
  {id: 'lightning_arc', titleTr: 'Şimşek Arkı', titleEn: 'Lightning Arc', accent: '#FDE047', secondary: '#38BDF8'},
  {id: 'sakura_ember', titleTr: 'Kızıl Kıvılcım', titleEn: 'Sakura Ember', accent: '#FB7185', secondary: '#EC4899'},
  {id: 'rainbow_prism', titleTr: 'Prizma Süpernova', titleEn: 'Prism Nova', accent: '#C084FC', secondary: '#2DD4BF'},
  {id: 'obsidian_eclipse', titleTr: 'Kara Tutulma', titleEn: 'Obsidian Eclipse', accent: '#F8FAFC', secondary: '#F59E0B'},
] as const;

export type ExpLauncherStyle =
  | 'cascade_sheet'
  | 'radial_fan'
  | 'orbit_tree'
  | 'pill_rail'
  | 'command_deck';

export type ExpLauncherLabelMode = 'wrap' | 'marquee' | 'cloud' | 'compact' | 'hidden';
export type ExpLauncherTextSize = 'sm' | 'md' | 'lg';
export type ExpJobDetailLevel = 'standard' | 'detailed' | 'technical';

export interface Prefs {
  theme: 'system' | 'dark' | 'light';
  preset: string;
  lang: 'tr' | 'en';
  /** Reversible simplified interface mode — hides advanced/Pro strips without erasing user Pro settings */
  simpleMode?: boolean;
  /** Global screen orientation lock preference ('auto' follows device sensor) */
  screenOrientationLock?: ScreenOrientationPref;
  serverUrl: string;
  serverToken: string;
  showQuickWheel?: boolean;
  mainWheelItems?: string[];
  wheelSide?: WheelSidePref;
  wheelIconStyle?: WheelIconStylePref;
  wheelInnerStyle?: WheelInnerStylePref;
  wheelMenuStyle?: WheelMenuStylePref;
  uiScale?: UiScalePref;
  cornerStyle?: CornerStylePref;
  reducedMotion?: boolean;
  hapticsEnabled?: boolean;
  /** Defaults to false (icon-first compact tool UI); set true to show verbose tool descriptions & button labels */
  showToolLabels?: boolean;
  downloadEngine?: DownloadEngineId;
  downloadWifiOnly?: boolean;
  cellularLimitMb?: number;
  preferredVideoQuality?: VideoQualityPref;
  autoFallbackEngine?: boolean;
  concurrentFragments?: number;
  cobaltUrl?: string;
  cobaltApiKey?: string;
  wheelConfig?: WheelConfigPrefs;
  videoEditorSizing?: Partial<VideoEditorSizingPrefs>;
  /** Automatically optimize all 4 Video Editor control sizes per device & viewport (default false) */
  videoEditorAutoSizing?: boolean;
  /** Hide Android system bottom navigation bar while Video Editor is open (default false: stays visible) */
  videoEditorHideNavBar?: boolean;
  /** Horizontal corner alignment for the Video Editor slim bottom utility bar arrow ('left' | 'center' | 'right', default 'right') */
  veUtilityDockAlign?: 'left' | 'center' | 'right';
  /** Promoted stable Video Editor smart preview height setting (migrated from expVeSmartInspectorPreview) */
  veSmartInspectorPreview?: boolean;
  /** Promoted stable timeline audio layout toggle & mode */
  timelineAudioLayoutEnabled?: boolean;
  timelineAudioLayoutMode?: ExpTimelineAudioLayoutMode;
  /** Promoted stable timeline audio waveform style toggle & mode */
  timelineWaveformStyleEnabled?: boolean;
  timelineWaveformStyle?: ExpTimelineWaveformStyle;
  /** Promoted stable job progress floating capsule & detail level */
  jobFloatingDefault?: boolean;
  jobDetailedMetrics?: boolean;
  jobDetailLevel?: ExpJobDetailLevel;
  /** Promoted stable recommended download engine glow highlight */
  dlRecommendedEngineGlow?: boolean;
  /** Stage 2-3 Downloader & Utility settings */
  dlRateLimitKbps?: number;
  ytDlpUpdateChannel?: 'stable' | 'nightly';
  dlAutoSubFolder?: boolean;
  dlFilenameTemplate?: string;
  dlPoToken?: string;
  dlProxyUrl?: string;
  dlForceH264?: boolean;
  dlSkipDuplicates?: boolean;
  dlScheduleChargeWifiOnly?: boolean;
  dlScheduleStart?: string;
  dlScheduleEnd?: string;
  dlSiteHeaders?: string;
  defaultFilenameTemplate?: string;
  autoStripExifOnExport?: boolean;
  libraryAutoCleanDays?: number;
  trashRetentionDays?: number;
  defaultOcrLang?: 'tur' | 'eng' | 'tur+eng' | 'deu' | 'fra' | 'spa' | 'ara' | 'rus';
  qrDefaultEcc?: 'L' | 'M' | 'Q' | 'H';
  veDefaultBitrateMbps?: number;
  veEncoderPreset?: 'ultrafast' | 'veryfast' | 'fast';
  veLoudnormEnabled?: boolean;
  veHardwareEncodeEnabled?: boolean;
  studioDiscoveryDismissed?: boolean;
  /** Personal toggle (default true): enables 8s Developer card H♥S cloud easter egg */
  devCloudEasterEggEnabled?: boolean;
  // Developer-Only ("Sana Özel") Global UI & Runtime Overrides
  devOledBlack?: boolean;
  devCustomAccent?: string | null;
  devCustomAccentEnd?: string | null;
  devCustomPaper?: string | null;
  devCustomSurface?: string | null;
  devCustomInk?: string | null;
  devCustomLine?: string | null;
  devFontFamily?: DevFontFamily;
  devGlobalFontScale?: number;
  devLetterSpacing?: number;
  devGlobalRadius?: number | null;
  devGlassBlur?: number | null;
  devAnimationSpeed?: number;
  devGlobalHueRotate?: number;
  devPerfHud?: boolean;
  devLayoutWireframe?: boolean;
  devTouchHitboxOverlay?: boolean;
  devPixelGrid?: boolean;
  devCrtScanlines?: boolean;
  devRtlMirror?: boolean;
  devColorVisionMode?: DevColorVisionMode;
  devCustomCss?: string;
  /** Admin-Panel (070420) only: unlocks Tier 3 Technical job telemetry (hidden from normal user Settings) */
  devJobTechnicalMode?: boolean;
  /** Admin-Panel only: hide Workspace kicker / hero title / hero subtitle lines on home screen */
  devHideStudioWorkspaceLabel?: boolean;
  devHideStudioHeroTitle?: boolean;
  devHideStudioHeroSubtitle?: boolean;
  // Experimental / reversible UI flags
  expSpinningGear?: boolean;
  expWheelBurnEffect?: boolean;
  /** Active visual preset for the 30-second Quick Wheel burn/disintegration effect */
  expWheelBurnStyle?: WheelBurnStylePref;
  /** Optional experimental non-circular wheel shape override; falls back to normal wheelIconStyle when disabled */
  expWheelShape?: WheelIconStylePref | null;
  /** Separate experimental toggle: continuously rotate the Quick Wheel button shell & inner icon */
  expWheelSpinEnabled?: boolean;
  /** Active dual-layer rotation choreography for Quick Wheel */
  expWheelSpinMode?: WheelSpinModePref;
  /** When dual-layer spin runs: 'always' (continuous) or 'press' (only on press/hover) */
  expWheelSpinTrigger?: WheelSpinTriggerPref;
  /** Defaults to false (flat StudioDock); set true to enable Armadillo folding cinema reel in portrait */
  expArmadilloReel?: boolean;
  /** Defaults to true: auto-hide the rolled Cinema Wheel when preview is dragged to full height */
  expArmadilloHideOnFullPreview?: boolean;
  /** Defaults to true: auto-hide the rolled Cinema Wheel while video is playing, show again on pause */
  expArmadilloHideOnPlay?: boolean;
  /** Defaults to true: show 3x3 Grid & Split Before/After buttons directly in Video Editor top header on mobile */
  expVideoMobileGridInHeader?: boolean;
  /** Defaults to true: show compact Master Mute button directly in Video Editor transport bar on mobile */
  expVideoMobileMuteInTransport?: boolean;
  /** Experimental: Enable testable timeline track & attached-audio layout options */
  expTimelineAudioLayoutEnabled?: boolean;
  /** Experimental: Active timeline video/audio track pairing & attached-audio display strategy */
  expTimelineAudioLayoutMode?: ExpTimelineAudioLayoutMode;
  /** Experimental: Enable selectable timeline audio waveform styles (5 styles) */
  expTimelineWaveformStyleEnabled?: boolean;
  /** Studio: Active timeline audio waveform rendering style */
  expTimelineWaveformStyle?: ExpTimelineWaveformStyle;
  /** Studio: Compact timeline track density (slimmer tracks & ruler to fit more lanes) */
  studioCompactTimeline?: boolean;
  /** Experimental (Diğer 1): Sticky top intensity/duration slider in Video Editor Style & FX */
  expFxStickySlider?: boolean;
  /** Experimental (Diğer 2): Favorite star & recent picks strip in Video Editor FX & Animation */
  expFxFavRecent?: boolean;
  /** Experimental (Diğer 3): Press-and-hold on preview video to temporarily compare original vs styled */
  expFxHoldCompare?: boolean;
  /** Experimental (Diğer 4): 1-tap button to apply active clip animations to all clips */
  expFxApplyAllClips?: boolean;
  /** Experimental (Diğer 5): Curated 1-tap Style & FX combo recipes strip */
  expFxStyleRecipes?: boolean;
  /** Experimental (Diğer 6): Safe-zone guide lines + magnetic snap while dragging watermark */
  expFxWatermarkSafeZone?: boolean;
  /** Experimental (Diğer 7): Compact live video & FX mini timeline bar docked above Style & FX controls */
  expFxMiniTimelineBar?: boolean;
  /** Experimental (Diğer 8): Press-and-drag effect/animation cards directly onto the video timeline bar */
  expFxDragToTimeline?: boolean;
  /** Experimental (Diğer 9): Touch-and-drag across the mini timeline bar to paint an exact FX time range */
  expFxRangePainter?: boolean;
  /** Experimental (Diğer 10): Remove default upper ceiling on Video Editor timeline & bottom panels */
  expVeUnlimitedPanelTop?: boolean;
  /** Experimental (Diğer 13): Preserve smaller preview height when opening Video Editor bottom panels; shrink to default if larger */
  expVeSmartInspectorPreview?: boolean;
  /** Experimental (Diğer 14): Show History, Queue & Cookie live inspect buttons in Settings -> Downloads */
  expSettingsDlInspectButtons?: boolean;
  /** Experimental (Diğer 15): Orbiting theme border & gradient fill on recommended download engine in Link Downloader */
  expDlRecommendedEngineGlow?: boolean;
  /** Experimental (Diğer 11): Skip confirmation modal when press-and-holding active filter/FX bar to delete */
  expVeSkipLookDeleteConfirm?: boolean;
  /** Optional extra timecode badges in Video Editor experimental bars & wheel top strip (wheel center timecode always stays ON) */
  expVideoExtraTimecodes?: boolean;
  expWheelCenterHoldCustomize?: boolean;
  expTouchTooltips?: boolean;
  expLegacySliders?: boolean;
  /** Experimental cascading tool launcher master toggle */
  expAltLauncher?: boolean;
  expAltLauncherStyle?: ExpLauncherStyle;
  /** Apply experimental launcher to Home Screen Quick Wheel menu (default false; WheelFab button & 30s burn effect always stay active) */
  expAltLauncherForMain?: boolean;
  /** Apply experimental launcher to Convert / Tools / Actions menus (default true) */
  expAltLauncherForMenus?: boolean;
  /** Apply experimental launcher inside Video Editor (default true) */
  expAltLauncherForVideo?: boolean;
  /** Master ON/OFF toggle for labels inside Experimental Tool Launcher (defaults to true) */
  expAltLauncherLabelsEnabled?: boolean;
  /** How tool & category labels render inside Experimental Tool Launcher */
  expAltLauncherLabelMode?: ExpLauncherLabelMode;
  /** Show secondary tool descriptions inside Experimental Tool Launcher (defaults to true) */
  expAltLauncherShowDesc?: boolean;
  /** Label text size inside Experimental Tool Launcher */
  expAltLauncherTextSize?: ExpLauncherTextSize;
  /** Experimental: Living theme-tinted aurora background glow */
  expAmbientAurora?: boolean;
  /** Experimental: Termux-style interactive Morph Shell terminal (Header button + Ctrl+`) */
  expTerminal?: boolean;
  /** Experimental: Synthesized micro-sounds on UI clicks/switches */
  expUiSounds?: boolean;
  /** Experimental: Selected touch sound synthesis model (default: 'mechanical') */
  expUiSoundProfile?: UiSoundProfilePref;
  /** Experimental: Transition animation style for expanding icon tab bars (default: 'instant') */
  expTabTransition?: ExpTabTransitionPref;
  /** Experimental: Add Settings to mobile bottom bar and swap top header gear for Link Downloader shortcut */
  expBottomNavSettings?: boolean;
  /** Experimental (default true): Smart platform & content-type detection with brand icons and auto-format */
  expDlSmartDetect?: boolean;
  /** Experimental (default true): Modern bottom-sheet quality & estimated size picker in Link Downloader */
  expDlQualitySheet?: boolean;
  /** Experimental (default true): Automatic engine fallback timeline & smart recovery advisor on download errors */
  expDlErrorAdvisor?: boolean;
  /** Experimental (default false): Start downloads and background jobs in a compact floating capsule instead of bottom bar */
  expJobFloatingDefault?: boolean;
  /** Experimental (default false): Show a live Turkish-tolerant search bar at the top of Settings */
  expSettingsSearch?: boolean;
  /** Experimental (default false): Legacy boolean alias for detailed job metrics */
  expJobDetailedMetrics?: boolean;
  /** Experimental (default 'standard'): Stepped detail level in expanded job panel ('standard' | 'detailed' | 'technical') */
  expJobDetailLevel?: ExpJobDetailLevel;
  /** Experimental (default false): Master preset toggle for Pro Link Downloader modules (individual modules below can override independently) */
  expProDownloader?: boolean;
  /** Experimental modular override: Show Queue tab in Link Downloader (falls back to expProDownloader when undefined) */
  expDlShowQueueTab?: boolean;
  /** Experimental modular override: Show Stream Sniffer tab in Link Downloader (falls back to expProDownloader when undefined) */
  expDlShowSnifferTab?: boolean;
  /** Experimental modular override: Show quick handoff buttons (To Video Editor / To Audio Studio) */
  expDlShowStudioHandoff?: boolean;
  /** Experimental modular override: Show 4-column Download Engine selector bar inside Link Downloader */
  expDlShowEngineBar?: boolean;
  /** Experimental modular override: Show Accelerator (2x-8x) & Auto-Folder tiles inside Link Downloader */
  expDlShowSpeedAndFolder?: boolean;
  /** Experimental modular override: Show Trim Range tool inside Link Downloader tools strip */
  expDlShowTrimTool?: boolean;
  /** Experimental modular override: Show SponsorBlock tool inside Link Downloader tools strip */
  expDlShowSponsorBlock?: boolean;
  /** Experimental modular override: Show Subtitles, Chapters & Cookie Profile tool inside Link Downloader */
  expDlShowSubtitlesAndCookie?: boolean;
  /** Experimental (default true): Show supported platform icons row under empty link input */
  expDlShowSupportedIcons?: boolean;
  /** Experimental (default true): Show History shortcut button in Link Downloader header */
  expDlShowHistoryBtn?: boolean;
  /** Experimental (default true): Auto-follow <iframe> & embedded players up to 2 levels in Stream Sniffer */
  expSnifferIframeFollow?: boolean;
  /** Experimental (default true): Send/edit custom Referer & User-Agent headers in Stream Sniffer & Downloader */
  expSnifferCustomHeaders?: boolean;
  /** Experimental (default true): Use native CapacitorHttp for CORS-free page/iframe sniffing on Android */
  expSnifferNativeFetch?: boolean;
  /** Experimental (default true): Download & mux unencrypted HLS (.m3u8) streams into a single MP4 via FFmpeg */
  expSnifferHlsMux?: boolean;
  /** Experimental (default true): Probe detected stream size (MB), duration & resolution in Stream Sniffer */
  expSnifferSizeProbe?: boolean;
  /** Experimental (default false): Keep captured sniffer stream list across navigation/retries until cleared */
  expSnifferKeepResults?: boolean;
  /** Experimental (default false): Show PC/Mobile User-Agent toggle button in the in-app capture browser toolbar */
  expSnifferShowUaToggle?: boolean;
  /** Experimental (default false): Show cURL / M3U8 quick import button in the in-app capture browser toolbar */
  expSnifferShowCurlTool?: boolean;
  /** Experimental (default true): Show bottom live capture status bar inside the in-app capture browser */
  expSnifferShowStatusBar?: boolean;
  /** Experimental (default 'mobile'): Default User-Agent mode for the in-app capture browser */
  expSnifferBrowserMode?: 'mobile' | 'desktop';
  // 13 Individually Toggleable Browser Sniffer & Download Reliability Modules (all default true)
  /** #1 Clone Authorization & custom request headers from WebView sniffer into downloaders */
  dlFullHeaders?: boolean;
  /** #2 Merge cookies from both the active page domain and media CDN domain */
  dlDualCookies?: boolean;
  /** #3 Block ad/tracker domains and unwanted pop-up redirects inside the capture WebView */
  dlAdBlockShield?: boolean;
  /** #4 Scan DOM (<video>, <source>, og:video, JSON-LD) without waiting for Play click */
  dlDomGrabber?: boolean;
  /** #5 Demote small ad clips (<500 KB / <10s) and auto-pair EXT-X-MEDIA audio streams */
  dlSmartRanker?: boolean;
  /** #6 Support fMP4 (#EXT-X-MAP) init segments and AES-128 (#EXT-X-KEY) HLS decryption */
  dlHlsFmp4Aes?: boolean;
  /** #7 Cache single-use .m3u8/.mpd manifest bodies (up to 256 KB) to avoid 403/410 re-fetch */
  dlManifestCache?: boolean;
  /** #8 Keep downloaded HLS segments on disk so retries resume from last finished segment */
  dlHlsResume?: boolean;
  /** #9 Native DASH (.mpd) manifest parser & video+audio downloader without requiring yt-dlp */
  dlNativeDash?: boolean;
  /** #10 Keep .part file on 403/410 expired token and allow refreshing URL + cookie yt-dlp handoff */
  dlTokenRefresh?: boolean;
  /** #11 Auto-retry / resume downloads cleanly when Wi-Fi / mobile network reconnects */
  dlAutoNetworkResume?: boolean;
  /** #12 Verify finished files are non-empty and not an HTML 403 error page disguised as media */
  dlIntegrityGuard?: boolean;
  /** #13 Automatically fall back to next engine (Native -> Cookie yt-dlp -> NewPipe) on 403/429 */
  dlAutoFallbackChain?: boolean;
  /** Experimental (default true): Mix non-muted V2–V5 PiP clip audio into Video Editor exports using adelay + amix */
  expExportPipAudio?: boolean;
  /** Experimental (default true): Composite overlapping normal V2–V5 clips over V1 during overlap windows when allowVideoLayerOverlap is enabled */
  expExportOverlapNormalVideo?: boolean;
  /** Experimental (default true): Live Web Audio Fade, Mute Region, Noise Reduction & Compressor preview in Audio Pro Studio */
  expAudioLiveDspPreview?: boolean;
  /** Experimental (default true): Export Audio Pro Studio output as WAV, MP3, M4A, or OGG via FFmpeg */
  expAudioMultiFormatExport?: boolean;
  /** Experimental (default false): Promote Storage & Cache to its own top-level Settings tab with category-by-category Library breakdown */
  expDedicatedStorageTab?: boolean;
  /** Experimental (default false): Show text labels next to folder icons in Library folder bar */
  expFolderLabels?: boolean;
  /** Experimental (default false): Show App Guide & FAQ panel inside Settings -> System (toggled in Settings -> Other) */
  expSystemGuideFaq?: boolean;
  /** Experimental (default false): Enable Optional On-Demand Local AI Model Manager in Settings -> System (toggled in Settings -> Other) */
  expLocalAiModels?: boolean;
  /** Experimental (default false): Show Download Checksum Verifier (SHA-256 / MD5 / SHA-512) card in Link Downloader (toggled in Settings -> Experimental -> Other) */
  expDlChecksumVerifier?: boolean;
  /** Experimental (default 'change'): Quality row appearance in Link Downloader when no URL is entered yet ('change' | 'minimal' | 'default_badge' | 'hide_until_link') */
  expDlEmptyQualityStyle?: 'change' | 'minimal' | 'default_badge' | 'hide_until_link';
  /** Experimental (default 'pip_first'): Consistent target-layer priority order for Video Editor motion tracking ('pip_first' | 'shape_first') */
  expMotionTrackPriority?: 'pip_first' | 'shape_first';
  /** Experimental (default false): Show Ad/Tracker Allowlist, Blocked Counter & Ephemeral Cookie Drawer in Web IDM Sniffer */
  expSnifferPrivacyDrawer?: boolean;
  /** Experimental (default false): Show Dual-Language Subtitle Merger & CPS Audit in Media Converters Drawer */
  expDualSubtitleMerger?: boolean;
  /** Experimental (default false): Show Deep Metadata / C2PA / AI Prompt inspection tags in Library Privacy Audit */
  expDeepMetadataInspector?: boolean;
  /** Experimental (default false): Show Suspicious Link / QR / Double-Extension Security Shield badges in QR Studio & File Actions */
  expSecurityShieldBadges?: boolean;
  /** Experimental (default false): Show Global Search button & Ctrl/Cmd+K overlay */
  expGlobalSearch?: boolean;
  // Pro Modules & Features Settings (Visibility, Ordering, Defaults)
  proShowStudioSuitesBar?: boolean;
  proSuitesOrder?: Array<'audio_studio' | 'image_pro' | 'pdf_organize' | 'archive' | 'pipeline' | 'qr_studio'>;
  proHiddenSuites?: string[];
  proShowPinnedRecentStrip?: boolean;
  proShowResultChainBar?: boolean;
  proShowClipboardBanner?: boolean;
  proDlLivePreview?: boolean;
  proDlDefaultQuality?: string;
  proDlDefaultAudioQuality?: string;
  proDlSponsorBlockDefault?: boolean;
  proDlSponsorBlockCats?: string[];
  proDlDefaultSubtitles?: 'off' | 'tr' | 'en' | 'auto';
  proDlEmbedMetadata?: boolean;
  proDlSaveHistory?: boolean;
  proDlRangeAccel?: boolean;
  proDlRangeConnections?: 2 | 4 | 6 | 8;
  proDlRangeResumeCache?: boolean;
  proDlQueueConcurrency?: 1 | 2 | 3;
  proDlAutoCategorize?: boolean;
  proAudioDefaultEq?: string;
  proAudioEffectQueue?: AudioEffectModelId[];
  proAudioNormalizeDefault?: boolean;
  proAudioCompressorDefault?: boolean;
  proAudioSilenceThresholdDb?: number;
  proImageDefaultFormat?: 'webp' | 'jpeg' | 'avif' | 'png';
  proImageDefaultQuality?: number;
  proImageDefaultTargetKb?: number;
  proImageBgTolerance?: number;
  /** Experimental (default true): Enable extended direct cloud resolvers (Google Drive, Dropbox, Krakenfiles, 1fichier, Qiwi, Workupload, etc.) */
  expDlExtraCloudResolvers?: boolean;
  /** Experimental (default false): Enable user-supplied personal Debrid API resolver (Real-Debrid / AllDebrid) */
  expDlDebridBridge?: boolean;
  proDlDebridProvider?: 'none' | 'realdebrid' | 'alldebrid';
  proDlDebridApiKey?: string;
  proLibShowStorageSummary?: boolean;
  proLibShowFoldersBar?: boolean;
}

/**
 * Exhaustive list of all boolean keys in `Prefs` (single source of truth for
 * prefs import/export validation in AdminPanel).
 */
export const PREF_BOOL_KEYS: ReadonlyArray<keyof Prefs> = [
  'simpleMode',
  'showQuickWheel',
  'reducedMotion',
  'hapticsEnabled',
  'showToolLabels',
  'downloadWifiOnly',
  'autoFallbackEngine',
  'videoEditorAutoSizing',
  'videoEditorHideNavBar',
  'veSmartInspectorPreview',
  'timelineAudioLayoutEnabled',
  'timelineWaveformStyleEnabled',
  'jobFloatingDefault',
  'jobDetailedMetrics',
  'dlRecommendedEngineGlow',
  'dlAutoSubFolder',
  'dlForceH264',
  'dlSkipDuplicates',
  'dlScheduleChargeWifiOnly',
  'autoStripExifOnExport',
  'veLoudnormEnabled',
  'veHardwareEncodeEnabled',
  'studioDiscoveryDismissed',
  'devCloudEasterEggEnabled',
  'devOledBlack',
  'devPerfHud',
  'devLayoutWireframe',
  'devTouchHitboxOverlay',
  'devPixelGrid',
  'devCrtScanlines',
  'devRtlMirror',
  'devJobTechnicalMode',
  'devHideStudioWorkspaceLabel',
  'devHideStudioHeroTitle',
  'devHideStudioHeroSubtitle',
  'expSpinningGear',
  'expWheelBurnEffect',
  'expWheelSpinEnabled',
  'expArmadilloReel',
  'expArmadilloHideOnFullPreview',
  'expArmadilloHideOnPlay',
  'expVideoMobileGridInHeader',
  'expVideoMobileMuteInTransport',
  'expTimelineAudioLayoutEnabled',
  'expTimelineWaveformStyleEnabled',
  'studioCompactTimeline',
  'expFxStickySlider',
  'expFxFavRecent',
  'expFxHoldCompare',
  'expFxApplyAllClips',
  'expFxStyleRecipes',
  'expFxWatermarkSafeZone',
  'expFxMiniTimelineBar',
  'expFxDragToTimeline',
  'expFxRangePainter',
  'expVeUnlimitedPanelTop',
  'expVeSmartInspectorPreview',
  'expSettingsDlInspectButtons',
  'expDlRecommendedEngineGlow',
  'expVeSkipLookDeleteConfirm',
  'expVideoExtraTimecodes',
  'expWheelCenterHoldCustomize',
  'expTouchTooltips',
  'expLegacySliders',
  'expAltLauncher',
  'expAltLauncherForMain',
  'expAltLauncherForMenus',
  'expAltLauncherForVideo',
  'expAltLauncherLabelsEnabled',
  'expAltLauncherShowDesc',
  'expAmbientAurora',
  'expTerminal',
  'expUiSounds',
  'expBottomNavSettings',
  'expDlSmartDetect',
  'expDlQualitySheet',
  'expDlErrorAdvisor',
  'expJobFloatingDefault',
  'expSettingsSearch',
  'expJobDetailedMetrics',
  'expProDownloader',
  'expDlShowQueueTab',
  'expDlShowSnifferTab',
  'expDlShowStudioHandoff',
  'expDlShowEngineBar',
  'expDlShowSpeedAndFolder',
  'expDlShowTrimTool',
  'expDlShowSponsorBlock',
  'expDlShowSubtitlesAndCookie',
  'expDlShowSupportedIcons',
  'expDlShowHistoryBtn',
  'expSnifferIframeFollow',
  'expSnifferCustomHeaders',
  'expSnifferNativeFetch',
  'expSnifferHlsMux',
  'expSnifferSizeProbe',
  'expSnifferKeepResults',
  'expSnifferShowUaToggle',
  'expSnifferShowCurlTool',
  'expSnifferShowStatusBar',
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
  'expExportPipAudio',
  'expExportOverlapNormalVideo',
  'expAudioLiveDspPreview',
  'expAudioMultiFormatExport',
  'expDedicatedStorageTab',
  'expFolderLabels',
  'expSystemGuideFaq',
  'expLocalAiModels',
  'expDlChecksumVerifier',
  'expSnifferPrivacyDrawer',
  'expDualSubtitleMerger',
  'expDeepMetadataInspector',
  'expSecurityShieldBadges',
  'expGlobalSearch',
  'proShowStudioSuitesBar',
  'proShowPinnedRecentStrip',
  'proShowResultChainBar',
  'proShowClipboardBanner',
  'proDlLivePreview',
  'proDlSponsorBlockDefault',
  'proDlEmbedMetadata',
  'proDlSaveHistory',
  'proDlRangeAccel',
  'proDlRangeResumeCache',
  'proDlAutoCategorize',
  'proAudioNormalizeDefault',
  'proAudioCompressorDefault',
  'expDlExtraCloudResolvers',
  'expDlDebridBridge',
  'proLibShowStorageSummary',
  'proLibShowFoldersBar',
];

export type AudioEffectModelId =
  | 'warm_tape'
  | 'lofi_chill'
  | 'subtle_echo'
  | 'noise_reduction_lite'
  | 'vocal_enhancer';

export type UiSoundProfilePref =
  | 'mechanical'
  | 'water_drop'
  | 'glass_chime'
  | 'wood_marimba'
  | 'cyber_pulse'
  | 'soft_pop';

export const UI_SOUND_PROFILES: ReadonlyArray<{
  id: UiSoundProfilePref;
  labelTr: string;
  labelEn: string;
  tagTr: string;
  tagEn: string;
}> = [
  {id: 'mechanical', labelTr: 'Mekanik', labelEn: 'Mechanical', tagTr: 'Net tık', tagEn: 'Crisp click'},
  {id: 'water_drop', labelTr: 'Su Damlası', labelEn: 'Water Drop', tagTr: 'Akışkan', tagEn: 'Liquid plop'},
  {id: 'glass_chime', labelTr: 'Kristal', labelEn: 'Crystal', tagTr: 'Cam tınısı', tagEn: 'Glass chime'},
  {id: 'wood_marimba', labelTr: 'Ahşap', labelEn: 'Wood', tagTr: 'Sıcak marimba', tagEn: 'Warm wood'},
  {id: 'cyber_pulse', labelTr: 'Dijital', labelEn: 'Cyber', tagTr: 'Mikro synth', tagEn: 'Micro synth'},
  {id: 'soft_pop', labelTr: 'Yumuşak Pop', labelEn: 'Soft Pop', tagTr: 'Hafif hava', tagEn: 'Velvet pop'},
];

export type ExpTabTransitionPref =
  | 'classic'
  | 'glide'
  | 'spring'
  | 'liquid'
  | 'soft'
  | 'instant';

export const EXP_TAB_TRANSITIONS: ReadonlyArray<{
  id: ExpTabTransitionPref;
  labelTr: string;
  labelEn: string;
  tagTr: string;
  tagEn: string;
}> = [
  {id: 'instant', labelTr: 'Anlık', labelEn: 'Instant', tagTr: 'Varsayılan · Gecikmesiz', tagEn: 'Default · Zero delay'},
  {id: 'classic', labelTr: 'Klasik Genişleme', labelEn: 'Classic Expand', tagTr: 'Normal sakin geçiş', tagEn: 'Smooth native expand'},
  {id: 'glide', labelTr: 'Kayan Kapsül', labelEn: 'Sliding Pill', tagTr: 'Yavaş akıcı kayma', tagEn: 'Lush smooth glide'},
  {id: 'spring', labelTr: 'Yaylı Genişleme', labelEn: 'Spring Expand', tagTr: 'Esnek yavaş açılış', tagEn: 'Elastic spring unfold'},
  {id: 'liquid', labelTr: 'Sıvı Akış', labelEn: 'Liquid Flow', tagTr: 'Elastik kapsül', tagEn: 'Fluid stretch glide'},
  {id: 'soft', labelTr: 'Yumuşak Açılış', labelEn: 'Soft Unfold', tagTr: 'Sakin genişleme', tagEn: 'Calm slow unfold'},
];

export type ExpTimelineAudioLayoutMode = 'classic' | 'paired' | 'embedded';

export function normalizeExpTimelineAudioLayoutMode(raw: unknown): ExpTimelineAudioLayoutMode {
  if (raw === 'classic' || raw === 'paired' || raw === 'embedded') {
    return raw;
  }
  if (raw === 'paired_ondemand') {
    return 'embedded';
  }
  return 'paired';
}

export const EXP_TIMELINE_AUDIO_LAYOUTS: ReadonlyArray<{
  id: ExpTimelineAudioLayoutMode;
  labelTr: string;
  labelEn: string;
  shortTr: string;
  shortEn: string;
  stackTag: string;
  descTr: string;
  descEn: string;
}> = [
  {
    id: 'classic',
    labelTr: 'Klasik',
    labelEn: 'Classic',
    shortTr: 'Klasik',
    shortEn: 'Classic',
    stackTag: 'V1·V2 / A1·A2',
    descTr: 'Videolar üstte, sesler altta toplanır.',
    descEn: 'Video lanes stay on top; audio sits below.',
  },
  {
    id: 'paired',
    labelTr: 'Eşleşik',
    labelEn: 'Paired',
    shortTr: 'Eşleşik',
    shortEn: 'Paired',
    stackTag: 'V1→A1 · V2→A2',
    descTr: 'Her videonun bağlı sesi altında ayrı satırda durur.',
    descEn: 'Each video track keeps its audio row right below.',
  },
  {
    id: 'embedded',
    labelTr: 'Bitişik',
    labelEn: 'Docked',
    shortTr: 'Bitişik',
    shortEn: 'Docked',
    stackTag: 'V1+A1 · V2+A2',
    descTr: 'Ses klibe bitişik durur; istenirse tek dokunuşla açılıp kapanır.',
    descEn: 'Audio docks flush beneath each clip and expands on demand.',
  },
];

export type ExpTimelineWaveformStyle =
  | 'bars'
  | 'mountain'
  | 'mirror'
  | 'pulse'
  | 'blocks'
  | 'silk'
  | 'mist'
  | 'halo'
  | 'ribbon';

export function normalizeExpTimelineWaveformStyle(raw: unknown): ExpTimelineWaveformStyle {
  if (
    raw === 'bars' ||
    raw === 'mountain' ||
    raw === 'mirror' ||
    raw === 'pulse' ||
    raw === 'blocks' ||
    raw === 'silk' ||
    raw === 'mist' ||
    raw === 'halo' ||
    raw === 'ribbon'
  ) {
    return raw;
  }
  return 'bars';
}

export interface TimelineWaveformStyleMeta {
  id: ExpTimelineWaveformStyle;
  labelTr: string;
  labelEn: string;
  shortTr: string;
  shortEn: string;
  descTr: string;
  descEn: string;
  /** Signature primary color used in previews and live timeline strips */
  accentHex: string;
  /** Secondary luminous highlight tint */
  glowHex: string;
  /** Static Tailwind classes for the dark preview backdrop & border */
  previewSurfaceCls: string;
  /** Static Tailwind classes for the selected compact quick-switcher button */
  selectedPillCls: string;
  /** Static Tailwind text color class for active style indicator */
  glowTextCls: string;
}

export const EXP_TIMELINE_WAVEFORM_STYLES: ReadonlyArray<TimelineWaveformStyleMeta> = [
  {
    id: 'bars',
    labelTr: 'Çubuk',
    labelEn: 'Bars',
    shortTr: 'Çubuk',
    shortEn: 'Bars',
    descTr: 'İnce dikey zümrüt stüdyo çubukları.',
    descEn: 'Crisp vertical emerald studio bars.',
    accentHex: '#34D399',
    glowHex: '#6EE7B7',
    previewSurfaceCls: 'bg-[#061813] border-emerald-400/30',
    selectedPillCls: 'border-emerald-400 bg-[#061813] text-white shadow-sm',
    glowTextCls: 'text-emerald-300',
  },
  {
    id: 'mountain',
    labelTr: 'Tepe',
    labelEn: 'Mountain',
    shortTr: 'Tepe',
    shortEn: 'Mountain',
    descTr: 'Tabana yaslı gökyüzü mavisi dolgulu dalga.',
    descEn: 'Bottom-anchored sky-blue filled wave.',
    accentHex: '#38BDF8',
    glowHex: '#7DD3FC',
    previewSurfaceCls: 'bg-[#071422] border-sky-400/30',
    selectedPillCls: 'border-sky-400 bg-[#071422] text-white shadow-sm',
    glowTextCls: 'text-sky-300',
  },
  {
    id: 'mirror',
    labelTr: 'Ayna',
    labelEn: 'Mirror',
    shortTr: 'Ayna',
    shortEn: 'Mirror',
    descTr: 'Orta eksenden açılan menekşe simetrik dalga.',
    descEn: 'Symmetrical center-axis violet wave.',
    accentHex: '#A78BFA',
    glowHex: '#C4B5FD',
    previewSurfaceCls: 'bg-[#120D24] border-violet-400/30',
    selectedPillCls: 'border-violet-400 bg-[#120D24] text-white shadow-sm',
    glowTextCls: 'text-violet-300',
  },
  {
    id: 'pulse',
    labelTr: 'Nabız',
    labelEn: 'Pulse',
    shortTr: 'Nabız',
    shortEn: 'Pulse',
    descTr: 'Şeftali-mercan çift yankılı synth darbe izi.',
    descEn: 'Peach-to-coral dual-echo synth pulse trace.',
    accentHex: '#FB7185',
    glowHex: '#FDBA74',
    previewSurfaceCls: 'bg-[#180D14] border-rose-300/30',
    selectedPillCls: 'border-rose-300 bg-[#180D14] text-white shadow-sm',
    glowTextCls: 'text-orange-200',
  },
  {
    id: 'blocks',
    labelTr: 'Kristal',
    labelEn: 'Crystal',
    shortTr: 'Kristal',
    shortEn: 'Crystal',
    descTr: 'Lavanta-buz mavisi yanardöner sıvı cam dalgası.',
    descEn: 'Iridescent frosted liquid-glass wave ribbon.',
    accentHex: '#93C5FD',
    glowHex: '#C4B5FD',
    previewSurfaceCls: 'bg-[#0E1024] border-indigo-300/30',
    selectedPillCls: 'border-indigo-300 bg-[#0E1024] text-white shadow-sm',
    glowTextCls: 'text-indigo-200',
  },
  {
    id: 'silk',
    labelTr: 'İpek',
    labelEn: 'Silk',
    shortTr: 'İpek',
    shortEn: 'Silk',
    descTr: 'Nane-çivit süzülen ikiz pastel neon şeritler.',
    descEn: 'Flowing twin mint-to-periwinkle neon ribbons.',
    accentHex: '#5EEAD4',
    glowHex: '#A5B4FC',
    previewSurfaceCls: 'bg-[#08161E] border-teal-300/30',
    selectedPillCls: 'border-teal-300 bg-[#08161E] text-white shadow-sm',
    glowTextCls: 'text-teal-200',
  },
  {
    id: 'mist',
    labelTr: 'Sis',
    labelEn: 'Mist',
    shortTr: 'Sis',
    shortEn: 'Mist',
    descTr: 'Gül-lila katmanlı yarı saydam bulut tepeleri.',
    descEn: 'Layered translucent rose-to-lilac cloud hills.',
    accentHex: '#F9A8D4',
    glowHex: '#D8B4FE',
    previewSurfaceCls: 'bg-[#140D1E] border-pink-300/30',
    selectedPillCls: 'border-pink-300 bg-[#140D1E] text-white shadow-sm',
    glowTextCls: 'text-pink-200',
  },
  {
    id: 'halo',
    labelTr: 'Hale',
    labelEn: 'Halo',
    shortTr: 'Hale',
    shortEn: 'Halo',
    descTr: 'Parlak ufuk çizgisinden yayılan buz mavisi aura.',
    descEn: 'Luminous ice-aqua aura around a bright horizon beam.',
    accentHex: '#38BDF8',
    glowHex: '#BAE6FD',
    previewSurfaceCls: 'bg-[#071220] border-cyan-300/30',
    selectedPillCls: 'border-cyan-300 bg-[#071220] text-white shadow-sm',
    glowTextCls: 'text-cyan-200',
  },
  {
    id: 'ribbon',
    labelTr: 'Aurora',
    labelEn: 'Aurora',
    shortTr: 'Aurora',
    shortEn: 'Aurora',
    descTr: 'Çok katmanlı parlayan ipek sinüs ses dalgaları.',
    descEn: 'Multi-strand luminous silk sine audio waves.',
    accentHex: '#F43F5E',
    glowHex: '#FB7185',
    previewSurfaceCls: 'bg-[#120D1A] border-rose-500/30',
    selectedPillCls: 'border-rose-500 bg-[#120D1A] text-white shadow-sm',
    glowTextCls: 'text-rose-300',
  },
];

export function getTimelineWaveformStyleMeta(style: ExpTimelineWaveformStyle): TimelineWaveformStyleMeta {
  return (
    EXP_TIMELINE_WAVEFORM_STYLES.find((s) => s.id === style) ?? EXP_TIMELINE_WAVEFORM_STYLES[0]
  );
}

export interface VideoEditorSizingPrefs {
  dockTabHeight: number;
  controlBtnSize: number;
  colorSwatchSize: number;
  watermarkGridHeight: number;
  utilityBarHeight: number;
  timelineSidePadding: number;
}

export const VE_SIZING_BOUNDS = {
  dockTabHeight: {min: 32, max: 56, step: 2, def: 44},
  controlBtnSize: {min: 24, max: 38, step: 2, def: 30},
  colorSwatchSize: {min: 24, max: 44, step: 2, def: 34},
  watermarkGridHeight: {min: 28, max: 48, step: 2, def: 40},
  utilityBarHeight: {min: 28, max: 44, step: 2, def: 34},
  timelineSidePadding: {min: 0, max: 24, step: 1, def: 6},
} as const;

export const DEFAULT_VE_SIZING: VideoEditorSizingPrefs = {
  dockTabHeight: VE_SIZING_BOUNDS.dockTabHeight.def,
  controlBtnSize: VE_SIZING_BOUNDS.controlBtnSize.def,
  colorSwatchSize: VE_SIZING_BOUNDS.colorSwatchSize.def,
  watermarkGridHeight: VE_SIZING_BOUNDS.watermarkGridHeight.def,
  utilityBarHeight: VE_SIZING_BOUNDS.utilityBarHeight.def,
  timelineSidePadding: VE_SIZING_BOUNDS.timelineSidePadding.def,
};

export const VE_SIZING_PRESETS: Record<'compact' | 'default' | 'large', VideoEditorSizingPrefs> = {
  compact: {
    dockTabHeight: 38,
    controlBtnSize: 26,
    colorSwatchSize: 26,
    watermarkGridHeight: 32,
    utilityBarHeight: 30,
    timelineSidePadding: 2,
  },
  default: DEFAULT_VE_SIZING,
  large: {
    dockTabHeight: 52,
    controlBtnSize: 36,
    colorSwatchSize: 38,
    watermarkGridHeight: 46,
    utilityBarHeight: 40,
    timelineSidePadding: 12,
  },
};

export type VeDeviceSizingTier =
  | 'compact_mobile'
  | 'standard_mobile'
  | 'large_mobile'
  | 'tablet'
  | 'desktop';

export interface DeviceOptimalVeSizingResult {
  tier: VeDeviceSizingTier;
  profileTr: string;
  profileEn: string;
  viewportWidthPx: number;
  sizing: VideoEditorSizingPrefs;
}

export function clampVideoEditorSizing(
  raw?: Partial<VideoEditorSizingPrefs> | null
): VideoEditorSizingPrefs {
  const clamp = (val: unknown, b: {min: number; max: number; def: number}) => {
    const n = typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : b.def;
    return Math.max(b.min, Math.min(b.max, n));
  };
  return {
    dockTabHeight: clamp(raw?.dockTabHeight, VE_SIZING_BOUNDS.dockTabHeight),
    controlBtnSize: clamp(raw?.controlBtnSize, VE_SIZING_BOUNDS.controlBtnSize),
    colorSwatchSize: clamp(raw?.colorSwatchSize, VE_SIZING_BOUNDS.colorSwatchSize),
    watermarkGridHeight: clamp(raw?.watermarkGridHeight, VE_SIZING_BOUNDS.watermarkGridHeight),
    utilityBarHeight: clamp(raw?.utilityBarHeight, VE_SIZING_BOUNDS.utilityBarHeight),
    timelineSidePadding: clamp(raw?.timelineSidePadding, VE_SIZING_BOUNDS.timelineSidePadding),
  };
}

export function computeDeviceOptimalVeSizing(
  viewportWidth?: number,
  viewportHeight?: number,
  hasCoarsePointer?: boolean
): DeviceOptimalVeSizingResult {
  const w =
    typeof viewportWidth === 'number' && Number.isFinite(viewportWidth) && viewportWidth > 0
      ? Math.round(viewportWidth)
      : typeof window !== 'undefined'
        ? Math.round(window.visualViewport?.width || window.innerWidth || 390)
        : 390;
  const h =
    typeof viewportHeight === 'number' && Number.isFinite(viewportHeight) && viewportHeight > 0
      ? Math.round(viewportHeight)
      : typeof window !== 'undefined'
        ? Math.round(window.visualViewport?.height || window.innerHeight || 844)
        : 844;
  const coarse =
    typeof hasCoarsePointer === 'boolean'
      ? hasCoarsePointer
      : typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(pointer: coarse)').matches
        : w < 1024;
  const shortestSide = Math.min(w, h);

  if (w < 360 || (coarse && shortestSide < 360)) {
    return {
      tier: 'compact_mobile',
      profileTr: 'Küçük Ekran',
      profileEn: 'Compact Screen',
      viewportWidthPx: w,
      sizing: {
        dockTabHeight: 40,
        controlBtnSize: 26,
        colorSwatchSize: 30,
        watermarkGridHeight: 34,
        utilityBarHeight: 30,
        timelineSidePadding: 4,
      },
    };
  }
  if (w < 410 || (coarse && shortestSide < 410)) {
    return {
      tier: 'standard_mobile',
      profileTr: 'Standart Telefon',
      profileEn: 'Phone',
      viewportWidthPx: w,
      sizing:
        w < 385
          ? {
              dockTabHeight: 42,
              controlBtnSize: 28,
              colorSwatchSize: 32,
              watermarkGridHeight: 36,
              utilityBarHeight: 32,
              timelineSidePadding: 6,
            }
          : {
              dockTabHeight: 44,
              controlBtnSize: 30,
              colorSwatchSize: 34,
              watermarkGridHeight: 40,
              utilityBarHeight: 34,
              timelineSidePadding: 6,
            },
    };
  }
  if (w < 768 || (coarse && shortestSide < 600)) {
    return {
      tier: 'large_mobile',
      profileTr: 'Büyük Telefon',
      profileEn: 'Large Phone',
      viewportWidthPx: w,
      sizing: {
        dockTabHeight: 46,
        controlBtnSize: 32,
        colorSwatchSize: 36,
        watermarkGridHeight: 42,
        utilityBarHeight: 36,
        timelineSidePadding: 6,
      },
    };
  }
  if (w < 1024 || coarse) {
    return {
      tier: 'tablet',
      profileTr: 'Tablet',
      profileEn: 'Tablet',
      viewportWidthPx: w,
      sizing: {
        dockTabHeight: 48,
        controlBtnSize: 34,
        colorSwatchSize: 36,
        watermarkGridHeight: 44,
        utilityBarHeight: 38,
        timelineSidePadding: 8,
      },
    };
  }
  return {
    tier: 'desktop',
    profileTr: 'Masaüstü',
    profileEn: 'Desktop',
    viewportWidthPx: w,
    sizing: {
      dockTabHeight: 42,
      controlBtnSize: 30,
      colorSwatchSize: 32,
      watermarkGridHeight: 38,
      utilityBarHeight: 34,
      timelineSidePadding: 10,
    },
  };
}

export function resolveEffectiveVideoEditorSizing(
  raw?: Partial<VideoEditorSizingPrefs> | null,
  autoSizingEnabled?: boolean,
  scaleBias?: AppAutoScaleModePref
): VideoEditorSizingPrefs {
  if (autoSizingEnabled) {
    const base = computeDeviceOptimalVeSizing().sizing;
    if (scaleBias === 'compact_fit') {
      return clampVideoEditorSizing({
        dockTabHeight: base.dockTabHeight - 2,
        controlBtnSize: base.controlBtnSize - 2,
        colorSwatchSize: base.colorSwatchSize - 2,
        watermarkGridHeight: base.watermarkGridHeight - 2,
        utilityBarHeight: base.utilityBarHeight - 2,
        timelineSidePadding: base.timelineSidePadding - 2,
      });
    }
    if (scaleBias === 'comfort_read') {
      return clampVideoEditorSizing({
        dockTabHeight: base.dockTabHeight + 2,
        controlBtnSize: base.controlBtnSize + 2,
        colorSwatchSize: base.colorSwatchSize + 2,
        watermarkGridHeight: base.watermarkGridHeight + 2,
        utilityBarHeight: base.utilityBarHeight + 2,
        timelineSidePadding: base.timelineSidePadding + 2,
      });
    }
    return base;
  }
  return clampVideoEditorSizing(raw);
}

export interface DeviceOptimalUiScaleResult {
  tier: VeDeviceSizingTier;
  profileTr: string;
  profileEn: string;
  viewportWidthPx: number;
  uiScale: UiScalePref;
  rootFontPx: number;
}

export function computeDeviceOptimalUiScale(
  viewportWidth?: number,
  viewportHeight?: number,
  hasCoarsePointer?: boolean,
  mode: AppAutoScaleModePref = 'balanced'
): DeviceOptimalUiScaleResult {
  const base = computeDeviceOptimalVeSizing(viewportWidth, viewportHeight, hasCoarsePointer);
  const w = base.viewportWidthPx;
  let uiScale: UiScalePref = 'default';

  if (mode === 'compact_fit') {
    if (w < 430 || base.tier === 'desktop') {
      uiScale = 'compact';
    } else {
      uiScale = 'default';
    }
  } else if (mode === 'comfort_read') {
    if (base.tier === 'compact_mobile') {
      uiScale = 'default';
    } else if (base.tier === 'standard_mobile') {
      uiScale = w >= 390 ? 'large' : 'default';
    } else {
      uiScale = 'large';
    }
  } else {
    if (base.tier === 'compact_mobile' || w < 375) {
      uiScale = 'compact';
    } else if (base.tier === 'tablet') {
      uiScale = 'large';
    } else {
      uiScale = 'default';
    }
  }

  const rootFontPx = uiScale === 'compact' ? 14.75 : uiScale === 'large' ? 17.25 : 16;

  return {
    tier: base.tier,
    profileTr: base.profileTr,
    profileEn: base.profileEn,
    viewportWidthPx: w,
    uiScale,
    rootFontPx,
  };
}

export function computeDeviceOptimalCornerStyle(
  viewportWidth?: number,
  viewportHeight?: number,
  hasCoarsePointer?: boolean
): CornerStylePref {
  const base = computeDeviceOptimalVeSizing(viewportWidth, viewportHeight, hasCoarsePointer);
  if (base.tier === 'compact_mobile') return 'sharp';
  if (base.tier === 'tablet' || base.tier === 'large_mobile') return 'soft';
  return 'balanced';
}

export function resolveEffectiveUiScale(
  rawScale?: UiScalePref | null,
  autoScaleEnabled?: boolean,
  mode?: AppAutoScaleModePref
): UiScalePref {
  if (autoScaleEnabled) {
    return computeDeviceOptimalUiScale(undefined, undefined, undefined, mode ?? 'balanced').uiScale;
  }
  return rawScale === 'compact' || rawScale === 'large' ? rawScale : 'default';
}

export const ENCODABLE_IMAGE_FORMATS = ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'ico', 'gif', 'svg'];

export const ALL_TOOLS: Record<ToolId, ToolDef> = {
  CONVERT: {id: 'CONVERT', titleKey: 'ToolConvert', descKey: 'ToolConvertDesc'},
  COMPRESS: {id: 'COMPRESS', titleKey: 'ToolCompress', descKey: 'ToolCompressDesc'},
  METADATA: {id: 'METADATA', titleKey: 'ToolMetadata', descKey: 'ToolMetadataDesc'},
  EDIT: {id: 'EDIT', titleKey: 'ToolEdit', descKey: 'ToolEditDesc'},
  CROP: {id: 'CROP', titleKey: 'ToolCrop', descKey: 'ToolCropDesc'},
  FILTERS: {id: 'FILTERS', titleKey: 'ToolFilters', descKey: 'ToolFiltersDesc'},
  WATERMARK: {id: 'WATERMARK', titleKey: 'ToolWatermark', descKey: 'ToolWatermarkDesc'},
  FRAME: {id: 'FRAME', titleKey: 'ToolFrame', descKey: 'ToolFrameDesc'},
  COLLAGE: {id: 'COLLAGE', titleKey: 'ToolCollage', descKey: 'ToolCollageDesc'},
  STITCH_IMAGES: {
    id: 'STITCH_IMAGES',
    titleKey: 'Uzun Görsel Birleştir',
    descKey: 'Birden fazla ekran görüntüsünü kırpmadan dikey veya yatay birleştir.',
    titleTr: 'Uzun Görsel Birleştir',
    titleEn: 'Stitch Images',
    descTr: 'Birden fazla ekran görüntüsünü kırpmadan dikey veya yatay tek görselde birleştir.',
    descEn: 'Join multiple screenshots seamlessly vertically or horizontally without cropping.',
  },
  SCAN_DOC: {id: 'SCAN_DOC', titleKey: 'ToolScanDoc', descKey: 'ToolScanDocDesc'},
  SOCIAL_FIT: {id: 'SOCIAL_FIT', titleKey: 'ToolSocialFit', descKey: 'ToolSocialFitDesc'},
  REDACT: {id: 'REDACT', titleKey: 'ToolRedact', descKey: 'ToolRedactDesc'},
  IMAGE_GRID_SPLIT: {id: 'IMAGE_GRID_SPLIT', titleKey: 'ToolGridSplit', descKey: 'ToolGridSplitDesc'},
  GIF_MAKE: {id: 'GIF_MAKE', titleKey: 'ToolGifMake', descKey: 'ToolGifMakeDesc'},
  PASSPORT_GRID: {id: 'PASSPORT_GRID', titleKey: 'ToolPassportGrid', descKey: 'ToolPassportGridDesc'},
  DPI_CONVERT: {id: 'DPI_CONVERT', titleKey: 'ToolDpiConvert', descKey: 'ToolDpiConvertDesc'},
  ICON_PACK: {id: 'ICON_PACK', titleKey: 'ToolIconPack', descKey: 'ToolIconPackDesc'},
  PDF_VIEWER: {id: 'PDF_VIEWER', titleKey: 'ToolPdfViewer', descKey: 'ToolPdfViewerDesc'},
  PDF_CREATE: {id: 'PDF_CREATE', titleKey: 'ToolPdfCreate', descKey: 'ToolPdfCreateDesc'},
  PDF_MERGE: {id: 'PDF_MERGE', titleKey: 'ToolPdfMerge', descKey: 'ToolPdfMergeDesc'},
  PDF_SPLIT: {id: 'PDF_SPLIT', titleKey: 'ToolPdfSplit', descKey: 'ToolPdfSplitDesc'},
  PDF_REMOVE_PAGES: {id: 'PDF_REMOVE_PAGES', titleKey: 'ToolPdfRemovePages', descKey: 'ToolPdfRemovePagesDesc'},
  PDF_EXTRACT_PAGES: {id: 'PDF_EXTRACT_PAGES', titleKey: 'ToolPdfExtractPages', descKey: 'ToolPdfExtractPagesDesc'},
  PDF_ROTATE: {id: 'PDF_ROTATE', titleKey: 'ToolPdfRotate', descKey: 'ToolPdfRotateDesc'},
  PDF_WATERMARK: {id: 'PDF_WATERMARK', titleKey: 'ToolPdfWatermark', descKey: 'ToolPdfWatermarkDesc'},
  PDF_GRAYSCALE: {id: 'PDF_GRAYSCALE', titleKey: 'ToolPdfGrayscale', descKey: 'ToolPdfGrayscaleDesc'},
  PDF_NUP: {id: 'PDF_NUP', titleKey: 'ToolPdfNup', descKey: 'ToolPdfNupDesc'},
  PDF_OPTIMIZE: {id: 'PDF_OPTIMIZE', titleKey: 'ToolPdfOptimize', descKey: 'ToolPdfOptimizeDesc'},
  PDF_STAMP: {id: 'PDF_STAMP', titleKey: 'ToolPdfStamp', descKey: 'ToolPdfStampDesc'},
  PDF_TO_IMAGES: {id: 'PDF_TO_IMAGES', titleKey: 'ToolPdfToImages', descKey: 'ToolPdfToImagesDesc'},
  ZIP_CREATE: {id: 'ZIP_CREATE', titleKey: 'ToolZipCreate', descKey: 'ToolZipCreateDesc'},
  ZIP_EXTRACT: {id: 'ZIP_EXTRACT', titleKey: 'ToolZipExtract', descKey: 'ToolZipExtractDesc'},
  BATCH_RENAME: {id: 'BATCH_RENAME', titleKey: 'ToolBatchRename', descKey: 'ToolBatchRenameDesc'},
  FILE_HASH_INFO: {id: 'FILE_HASH_INFO', titleKey: 'ToolFileHashInfo', descKey: 'ToolFileHashInfoDesc'},
  OCR_TEXT: {id: 'OCR_TEXT', titleKey: 'ToolOcrText', descKey: 'ToolOcrTextDesc'},
  FILE_ENCRYPT: {id: 'FILE_ENCRYPT', titleKey: 'ToolFileEncrypt', descKey: 'ToolFileEncryptDesc'},
  FILE_DECRYPT: {id: 'FILE_DECRYPT', titleKey: 'ToolFileDecrypt', descKey: 'ToolFileDecryptDesc'},
};

export const SERVER_TOOLS: ServerToolDef[] = [
  {
    id: 'video_studio',
    titleTr: 'Video Düzenleyici',
    titleEn: 'Video Editor',
    descTr: 'Zaman çizelgesi, ses, renk, metin ve efektlerle kurgu.',
    descEn: 'Multi-track timeline with audio, color, text & effects.',
    kinds: ['video'],
    formats: ['mp4', 'mov', 'webm', 'mkv', 'gif'],
    fields: [],
  },
  {
    id: 'video_convert',
    titleTr: 'Video Dönüştür',
    titleEn: 'Convert Video',
    descTr: 'MP4, WEBM, MOV, MKV, AVI, GIF, Animasyonlu WebP veya ses formatına çevir.',
    descEn: 'Convert video to MP4, WEBM, MOV, MKV, AVI, GIF, Animated WebP, or audio.',
    kinds: ['video'],
    formats: ['mp4', 'webm', 'mov', 'mkv', 'avi', 'gif', 'webp', 'mp3', 'm4a', 'wav'],
    fields: ['format'],
  },
  {
    id: 'video_compress',
    titleTr: 'Video Sıkıştır',
    titleEn: 'Compress Video',
    descTr: 'Kalite ön ayarı veya hedef MB bütçesiyle video dosya boyutunu düşür.',
    descEn: 'Reduce video file size using FFmpeg quality presets or a target MB budget.',
    kinds: ['video'],
    formats: ['mp4'],
    fields: ['quality'],
  },
  {
    id: 'video_compat_fix',
    titleTr: 'WhatsApp / Mobil Uyumluluk Onar',
    titleEn: 'WhatsApp / Mobile Compat Fix',
    descTr: 'Oynatılamayan videoları tek dokunuşla H.264 High@4.0 + AAC 30fps MP4 formatına onar.',
    descEn: '1-tap re-encode to universally playable H.264 High@4.0 + AAC 30fps MP4.',
    kinds: ['video'],
    formats: ['mp4'],
    fields: [],
  },
  {
    id: 'video_storyboard',
    titleTr: '4×4 Önizleme Tablosu',
    titleEn: '4×4 Storyboard Sheet',
    descTr: 'Videodan 16 karelik 4×4 iletişim tablosu (JPG/PNG) üret.',
    descEn: 'Generate a 4×4 contact sheet of 16 frames (JPG/PNG) from a video.',
    kinds: ['video'],
    formats: ['jpg', 'png'],
    fields: ['format'],
  },
  {
    id: 'video_extract_audio',
    titleTr: 'Ses Ayıkla',
    titleEn: 'Extract Audio',
    descTr: 'Videonun ses kanalını MP3, M4A, WAV, FLAC veya OPUS olarak çıkar.',
    descEn: 'Extract the audio track from a video as MP3, M4A, WAV, FLAC, or OPUS.',
    kinds: ['video'],
    formats: ['mp3', 'm4a', 'wav', 'flac', 'opus'],
    fields: ['format'],
  },
  {
    id: 'video_trim',
    titleTr: 'Video Kırp',
    titleEn: 'Trim Video',
    descTr: 'Başlangıç ve bitiş zamanıyla videoyu kes.',
    descEn: 'Cut a video clip by start and end timestamps.',
    kinds: ['video'],
    formats: [],
    fields: ['time'],
  },
  {
    id: 'video_crop',
    titleTr: 'Oranla Kırp',
    titleEn: 'Crop Aspect Ratio',
    descTr: '1:1, 16:9, 9:16 veya 4:5 kadrajına uyarla.',
    descEn: 'Reframe video to 1:1, 16:9, 9:16, or 4:5.',
    kinds: ['video'],
    formats: [],
    fields: ['aspect'],
  },
  {
    id: 'video_rotate',
    titleTr: 'Döndür & Aynala',
    titleEn: 'Rotate & Flip Video',
    descTr: '90°, 180°, 270° döndür veya yatay/dikey aynala.',
    descEn: 'Rotate 90°, 180°, 270° or mirror horizontally/vertically.',
    kinds: ['video'],
    formats: [],
    fields: ['rotateMode'],
  },
  {
    id: 'video_speed',
    titleTr: 'Video Hızı',
    titleEn: 'Video Speed',
    descTr: 'Videoyu 0.5× ile 2× arasında hızlandır veya yavaşlat.',
    descEn: 'Speed up or slow down playback between 0.5× and 2×.',
    kinds: ['video'],
    formats: [],
    fields: ['speed'],
  },
  {
    id: 'video_reverse',
    titleTr: 'Ters Çevir',
    titleEn: 'Reverse Video',
    descTr: 'Kısa klipleri sondan başa doğru geriye sararak oynat.',
    descEn: 'Play video clips backward from end to start.',
    kinds: ['video'],
    formats: [],
    fields: [],
  },
  {
    id: 'video_boomerang',
    titleTr: 'Bumerang',
    titleEn: 'Boomerang Clip',
    descTr: 'Videoyu ileri ve geri akıcı şekilde birleştirerek döngü oluştur.',
    descEn: 'Create a forward-and-backward seamless boomerang clip.',
    kinds: ['video'],
    formats: [],
    fields: [],
  },
  {
    id: 'video_loop',
    titleTr: 'Video Döngü',
    titleEn: 'Loop Video',
    descTr: 'Kısa bir videoyu peş peşe 2, 3 veya 4 kez tekrarlat.',
    descEn: 'Repeat a short video clip 2×, 3×, or 4× in one MP4.',
    kinds: ['video'],
    formats: [],
    fields: ['loopCount'],
  },
  {
    id: 'video_mute',
    titleTr: 'Sesi Kaldır',
    titleEn: 'Remove Audio',
    descTr: 'Videodaki ses kanalını tamamen sil.',
    descEn: 'Strip the audio track from a video.',
    kinds: ['video'],
    formats: [],
    fields: [],
  },
  {
    id: 'video_snapshots',
    titleTr: 'Kareleri Çıkar',
    titleEn: 'Extract Frames',
    descTr: 'Belirli saniye aralıklarıyla videodan JPG/PNG kare al.',
    descEn: 'Capture JPG or PNG frames from a video at fixed intervals.',
    kinds: ['video'],
    formats: ['jpg', 'png'],
    fields: ['interval', 'format'],
  },
  {
    id: 'video_split',
    titleTr: 'Videoyu Böl',
    titleEn: 'Split Video',
    descTr: 'Belirlediğin saniyeden veya ortadan ikiye ayır.',
    descEn: 'Split a video into two clips at a timestamp or midpoint.',
    kinds: ['video'],
    formats: [],
    fields: ['time'],
  },
  {
    id: 'video_join',
    titleTr: 'Videoları Birleştir',
    titleEn: 'Join Videos',
    descTr: 'Seçili videoları sırayla tek MP4 dosyasında birleştir.',
    descEn: 'Merge selected videos in order into one MP4.',
    kinds: ['video'],
    formats: [],
    fields: [],
    minFiles: 2,
  },
  {
    id: 'audio_convert',
    titleTr: 'Ses Dönüştür',
    titleEn: 'Convert Audio',
    descTr: 'MP3, M4A, WAV, FLAC, OGG, OPUS veya dalga videolu MP4 üret.',
    descEn: 'Convert audio to MP3, M4A, WAV, FLAC, OGG, OPUS, or waveform MP4.',
    kinds: ['audio', 'video'],
    formats: ['mp3', 'm4a', 'wav', 'flac', 'ogg', 'opus', 'mp4'],
    fields: ['format'],
  },
  {
    id: 'audio_join',
    titleTr: 'Sesleri Birleştir',
    titleEn: 'Merge Audio',
    descTr: 'Seçili ses dosyalarını sırayla tek ses dosyasında birleştir.',
    descEn: 'Concatenate multiple audio tracks into one seamless file.',
    kinds: ['audio'],
    formats: ['mp3', 'm4a', 'wav'],
    fields: ['format'],
    minFiles: 2,
  },
  {
    id: 'audio_trim',
    titleTr: 'Ses Kırp',
    titleEn: 'Trim Audio',
    descTr: 'Başlangıç ve bitiş süresine göre sesi kes.',
    descEn: 'Trim an audio track by timestamps.',
    kinds: ['audio'],
    formats: [],
    fields: ['time'],
  },
  {
    id: 'audio_speed',
    titleTr: 'Ses Hızı & Ton',
    titleEn: 'Audio Speed & Pitch',
    descTr: 'Sesi hızlandır, yavaşlat veya Slowed / Nightcore tonuna çevir.',
    descEn: 'Adjust audio tempo or apply Slowed / Nightcore pitch presets.',
    kinds: ['audio'],
    formats: [],
    fields: ['audioSpeedMode'],
  },
  {
    id: 'audio_fade',
    titleTr: 'Giriş / Çıkış Fade',
    titleEn: 'Fade In & Out',
    descTr: 'Zil sesi ve podcastler için yumuşak ses giriş ve çıkışı ekle.',
    descEn: 'Add smooth fade-in and fade-out transitions to audio.',
    kinds: ['audio'],
    formats: [],
    fields: ['fadeSec'],
  },
  {
    id: 'audio_normalize',
    titleTr: 'Ses Normalize',
    titleEn: 'Normalize Audio',
    descTr: 'Ses seviyesini dengeli yüksekliğe getir.',
    descEn: 'Balance loudness levels cleanly.',
    kinds: ['audio'],
    formats: [],
    fields: [],
  },
  {
    id: 'audio_reverse',
    titleTr: 'Sesi Ters Çevir',
    titleEn: 'Reverse Audio',
    descTr: 'Ses kaydını sondan başa doğru tersine çevir.',
    descEn: 'Play an audio recording in reverse.',
    kinds: ['audio'],
    formats: [],
    fields: [],
  },
  {
    id: 'audio_channels',
    titleTr: 'Mono / Stereo',
    titleEn: 'Mono / Stereo',
    descTr: 'Ses kanallarını tek veya çift kanala dönüştür.',
    descEn: 'Switch audio between mono and stereo channels.',
    kinds: ['audio'],
    formats: [],
    fields: ['channels'],
  },
  {
    id: 'audio_to_video',
    titleTr: 'Sesten Video',
    titleEn: 'Audio to Video',
    descTr: 'Ses dosyasını dalga görselli 1280×720 MP4 videoya dönüştür.',
    descEn: 'Render an audio track into a 1280×720 waveform MP4 video.',
    kinds: ['audio'],
    formats: [],
    fields: [],
  },
  {
    id: 'audio_bleep',
    titleTr: 'Aralığı Sustur',
    titleEn: 'Mute Time Range',
    descTr: 'Belirtilen başlangıç ve bitiş aralığındaki sesi sustur.',
    descEn: 'Silence audio within a specific start and end range.',
    kinds: ['audio'],
    formats: [],
    fields: ['time'],
  },
  {
    id: 'office_to_pdf',
    titleTr: 'Belge → PDF',
    titleEn: 'Document to PDF',
    descTr: 'DOCX, ODT, XLSX, PPTX, MD, CSV, RTF ve TXT belgelerini PDF’ye çevir.',
    descEn: 'Convert DOCX, ODT, XLSX, PPTX, MD, CSV, RTF, and TXT documents to PDF.',
    kinds: ['document'],
    formats: [],
    fields: [],
  },
  {
    id: 'doc_to_docx',
    titleTr: 'Belge → Word (DOCX)',
    titleEn: 'Document to Word (DOCX)',
    descTr: 'TXT, Markdown, HTML, CSV, ODT veya RTF metinlerini DOCX’e çevir.',
    descEn: 'Convert TXT, Markdown, HTML, CSV, ODT, or RTF files into Word DOCX.',
    kinds: ['document'],
    formats: [],
    fields: [],
  },
  {
    id: 'doc_to_html',
    titleTr: 'Belge → Web Sayfası (HTML)',
    titleEn: 'Document to Web HTML',
    descTr: 'Markdown, DOCX, XLSX, CSV veya TXT dosyasını şık tek parça HTML yap.',
    descEn: 'Export Markdown, DOCX, XLSX, CSV, or TXT into a standalone HTML page.',
    kinds: ['document'],
    formats: [],
    fields: [],
  },
  {
    id: 'table_convert',
    titleTr: 'Tablo & Veri Dönüştür (CSV ↔ JSON)',
    titleEn: 'Spreadsheet & Data Convert',
    descTr: 'XLSX, CSV ve JSON tablolarını birbirine veya HTML tabloya dönüştür.',
    descEn: 'Convert XLSX, CSV, and JSON datasets to CSV, JSON, or HTML tables.',
    kinds: ['document'],
    formats: ['csv', 'json', 'html'],
    fields: ['format'],
  },
  {
    id: 'office_to_text',
    titleTr: 'Belge → Metin (TXT)',
    titleEn: 'Document to Text',
    descTr: 'DOCX, ODT, XLSX, PPTX ve HTML belgelerinden düz metin çıkar.',
    descEn: 'Extract plain text from DOCX, ODT, XLSX, PPTX, and HTML documents.',
    kinds: ['document'],
    formats: [],
    fields: [],
  },
  {
    id: 'pdf_to_docx',
    titleTr: 'PDF → Word (DOCX)',
    titleEn: 'PDF to Word (DOCX)',
    descTr: 'PDF belgesini cihaz içinde düzenlenebilir DOCX dosyasına çevir.',
    descEn: 'Convert a PDF document into an editable DOCX file on-device.',
    kinds: ['pdf'],
    formats: [],
    fields: [],
  },
  {
    id: 'pdf_to_txt',
    titleTr: 'PDF → Düz Metin (TXT)',
    titleEn: 'PDF to Plain Text (TXT)',
    descTr: 'PDF içindeki tüm metin katmanını sayfa sırasıyla TXT olarak çıkar.',
    descEn: 'Extract all selectable text from PDF pages into a UTF-8 TXT file.',
    kinds: ['pdf'],
    formats: [],
    fields: [],
  },
  {
    id: 'pdf_to_html',
    titleTr: 'PDF → Web Sayfası (HTML)',
    titleEn: 'PDF to HTML',
    descTr: 'PDF metnini okunabilir ve aranabilir bağımsız HTML belgesine çevir.',
    descEn: 'Convert PDF text content into a clean standalone HTML page.',
    kinds: ['pdf'],
    formats: [],
    fields: [],
  },
];

export function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    try {
      return crypto.randomUUID();
    } catch {
      // Fallback below
    }
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function extFromMime(mime: string): string {
  const m = mime.split(';')[0].trim().toLowerCase();
  switch (m) {
    case 'image/jpeg':
    case 'image/jpg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'image/gif':
      return 'gif';
    case 'image/bmp':
      return 'bmp';
    case 'image/x-icon':
    case 'image/vnd.microsoft.icon':
      return 'ico';
    case 'image/svg+xml':
      return 'svg';
    case 'image/avif':
      return 'avif';
    case 'image/heic':
    case 'image/heif':
      return 'heic';
    case 'application/pdf':
      return 'pdf';
    case 'application/zip':
    case 'application/x-zip-compressed':
      return 'zip';
    case 'video/mp4':
      return 'mp4';
    case 'video/webm':
      return 'webm';
    case 'video/quicktime':
      return 'mov';
    case 'video/x-matroska':
      return 'mkv';
    case 'video/x-msvideo':
      return 'avi';
    case 'video/mp2t':
      return 'ts';
    case 'audio/mpeg':
    case 'audio/mp3':
      return 'mp3';
    case 'audio/mp4':
    case 'audio/x-m4a':
    case 'audio/aac':
      return 'm4a';
    case 'audio/wav':
    case 'audio/x-wav':
      return 'wav';
    case 'audio/flac':
      return 'flac';
    case 'audio/ogg':
      return 'ogg';
    case 'audio/opus':
      return 'opus';
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
      return 'docx';
    case 'application/msword':
      return 'doc';
    case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
      return 'xlsx';
    case 'application/vnd.ms-excel':
      return 'xls';
    case 'application/vnd.openxmlformats-officedocument.presentationml.presentation':
      return 'pptx';
    case 'application/vnd.ms-powerpoint':
      return 'ppt';
    case 'application/vnd.oasis.opendocument.text':
      return 'odt';
    case 'application/rtf':
    case 'text/rtf':
      return 'rtf';
    case 'text/html':
      return 'html';
    case 'text/csv':
      return 'csv';
    case 'application/json':
      return 'json';
    case 'text/markdown':
      return 'md';
    case 'text/plain':
      return 'txt';
    case 'application/vnd.android.package-archive':
      return 'apk';
    default:
      return '';
  }
}

export function detectFileKind(name: string, mime: string): FileKind {
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';
  const m = mime.split(';')[0].trim().toLowerCase();
  if (
    m.startsWith('image/') ||
    ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif', 'svg', 'ico', 'avif', 'heic', 'heif'].includes(ext)
  ) {
    return 'image';
  }
  if (m === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (m === 'application/zip' || m === 'application/x-zip-compressed' || ext === 'zip') return 'archive';
  if (m.startsWith('video/') || ['mp4', 'mkv', 'mov', 'webm', 'avi', 'm4v', '3gp', 'ts'].includes(ext)) return 'video';
  if (m.startsWith('audio/') || ['mp3', 'wav', 'aac', 'flac', 'ogg', 'm4a', 'opus', 'aiff'].includes(ext)) return 'audio';
  if (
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
    ].includes(ext) ||
    m.includes('wordprocessingml') ||
    m.includes('spreadsheetml') ||
    m.includes('presentationml') ||
    m.includes('opendocument') ||
    m === 'application/msword' ||
    m === 'application/vnd.ms-excel' ||
    m === 'application/vnd.ms-powerpoint' ||
    m === 'application/rtf' ||
    m === 'application/json' ||
    m === 'application/xml' ||
    m.startsWith('text/')
  ) {
    return 'document';
  }
  return 'other';
}

export function buildPickedFile(file: File): PickedFile {
  const rawName = (file.name || 'file').trim();
  const dot = rawName.lastIndexOf('.');
  const baseName = dot > 0 ? rawName.slice(0, dot) : rawName;
  let ext = dot > 0 ? rawName.slice(dot + 1).toLowerCase() : '';
  if (!ext && file.type) {
    ext = extFromMime(file.type);
  }
  const name = dot > 0 || !ext ? rawName : `${baseName}.${ext}`;
  const mime = file.type || mimeFromExt(ext);
  const kind = detectFileKind(name, mime);
  const previewUrl = kind === 'image' ? URL.createObjectURL(file) : undefined;
  return {
    id: createId(),
    file,
    name,
    baseName,
    ext,
    size: file.size,
    mime,
    kind,
    previewUrl,
  };
}

export function mimeFromExt(ext: string): string {
  switch (ext.toLowerCase()) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'avif':
      return 'image/avif';
    case 'heic':
    case 'heif':
      return 'image/heic';
    case 'gif':
      return 'image/gif';
    case 'bmp':
      return 'image/bmp';
    case 'ico':
      return 'image/x-icon';
    case 'svg':
      return 'image/svg+xml';
    case 'pdf':
      return 'application/pdf';
    case 'zip':
      return 'application/zip';
    case 'rar':
      return 'application/vnd.rar';
    case '7z':
      return 'application/x-7z-compressed';
    case 'tar':
      return 'application/x-tar';
    case 'gz':
      return 'application/gzip';
    case 'epub':
      return 'application/epub+zip';
    case 'mp4':
      return 'video/mp4';
    case 'm4v':
      return 'video/x-m4v';
    case 'webm':
      return 'video/webm';
    case 'mov':
      return 'video/quicktime';
    case 'mkv':
      return 'video/x-matroska';
    case 'avi':
      return 'video/x-msvideo';
    case 'ts':
      return 'video/mp2t';
    case 'm3u8':
      return 'application/vnd.apple.mpegurl';
    case 'mpd':
      return 'application/dash+xml';
    case 'mp3':
      return 'audio/mpeg';
    case 'm4a':
      return 'audio/mp4';
    case 'aac':
      return 'audio/aac';
    case 'wav':
      return 'audio/wav';
    case 'flac':
      return 'audio/flac';
    case 'ogg':
      return 'audio/ogg';
    case 'opus':
      return 'audio/opus';
    case 'doc':
      return 'application/msword';
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'xls':
      return 'application/vnd.ms-excel';
    case 'xlsx':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case 'ppt':
      return 'application/vnd.ms-powerpoint';
    case 'pptx':
      return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    case 'html':
    case 'htm':
      return 'text/html;charset=utf-8';
    case 'csv':
      return 'text/csv;charset=utf-8';
    case 'tsv':
      return 'text/tab-separated-values;charset=utf-8';
    case 'json':
      return 'application/json;charset=utf-8';
    case 'md':
      return 'text/markdown;charset=utf-8';
    case 'txt':
      return 'text/plain;charset=utf-8';
    case 'apk':
      return 'application/vnd.android.package-archive';
    default:
      return 'application/octet-stream';
  }
}

export function convertTargetsForSelection(files: PickedFile[]): string[] {
  if (files.length === 0) return [];
  const kinds = Array.from(new Set(files.map((f) => f.kind)));
  if (kinds.length !== 1) return [];
  if (kinds[0] === 'image') {
    const allGif = files.every(
      (f) => f.ext.toLowerCase() === 'gif' || (f.mime || '').toLowerCase() === 'image/gif'
    );
    if (allGif) {
      return ['mp4', 'webm', 'jpg', 'png', 'webp', 'avif', 'gif', 'ico', 'bmp', 'svg', 'pdf'];
    }
    return ['jpg', 'png', 'webp', 'avif', 'gif', 'ico', 'bmp', 'svg', 'pdf'];
  }
  if (kinds[0] === 'pdf') return ['jpg', 'png', 'webp', 'docx', 'txt', 'html'];
  if (kinds[0] === 'video') return ['mp4', 'webm', 'mov', 'mkv', 'avi', 'gif', 'mp3', 'm4a', 'wav'];
  if (kinds[0] === 'audio') return ['mp3', 'm4a', 'wav', 'flac', 'ogg', 'opus', 'mp4'];
  if (kinds[0] === 'document') {
    const exts = new Set(files.map((f) => f.ext.toLowerCase()));
    const hasTable = exts.has('csv') || exts.has('tsv') || exts.has('xlsx') || exts.has('xls') || exts.has('json');
    if (hasTable) {
      return ['pdf', 'docx', 'html', 'csv', 'json', 'txt'];
    }
    return ['pdf', 'docx', 'html', 'txt'];
  }
  return [];
}

export function toolsForSelection(files: PickedFile[]): ToolDef[] {
  if (files.length === 0) return [];
  const kinds = Array.from(new Set(files.map((f) => f.kind)));
  const result: ToolId[] = [];

  if (kinds.length === 1) {
    const k = kinds[0];
    if (k === 'image') {
      result.push('CONVERT', 'COMPRESS', 'CROP', 'OCR_TEXT', 'DPI_CONVERT', 'SCAN_DOC', 'SOCIAL_FIT', 'FILTERS', 'WATERMARK', 'METADATA');
      if (files.length === 1) {
        result.push('EDIT', 'REDACT', 'FRAME', 'IMAGE_GRID_SPLIT', 'PASSPORT_GRID', 'ICON_PACK');
      } else {
        result.push('STITCH_IMAGES', 'COLLAGE', 'GIF_MAKE');
      }
      result.push('PDF_CREATE');
    } else if (k === 'pdf') {
      if (files.length > 1) result.push('PDF_MERGE');
      if (files.length === 1) {
        result.push(
          'PDF_VIEWER',
          'PDF_SPLIT',
          'PDF_REMOVE_PAGES',
          'PDF_EXTRACT_PAGES',
          'PDF_ROTATE',
          'PDF_WATERMARK',
          'PDF_STAMP',
          'PDF_GRAYSCALE',
          'PDF_NUP',
          'PDF_OPTIMIZE',
          'OCR_TEXT',
          'METADATA'
        );
      }
      result.push('PDF_TO_IMAGES');
    } else if (k === 'archive' && files.length === 1) {
      result.push('ZIP_EXTRACT');
    }
  } else if (kinds.length > 1) {
    // Allow heterogeneous (mixed-type) batch conversion when every selected file has convertible targets
    const allConvertible = files.every((f) => convertTargetsForSelection([f]).length > 0);
    if (allConvertible) {
      result.push('CONVERT');
    }
  }

  if (files.some((f) => f.ext.toLowerCase() === 'morphlock' || f.name.toLowerCase().endsWith('.morphlock'))) {
    result.push('FILE_DECRYPT');
  }
  result.push('FILE_ENCRYPT', 'BATCH_RENAME', 'FILE_HASH_INFO', 'ZIP_CREATE');
  return result.map((id) => ALL_TOOLS[id]);
}

export function serverToolsForSelection(files: PickedFile[]): ServerToolDef[] {
  if (files.length === 0) return [];
  const kinds = new Set(files.map((f) => f.kind));
  return SERVER_TOOLS.filter(
    (tool) =>
      tool.kinds.some((k) => kinds.has(k)) && (!tool.minFiles || files.length >= tool.minFiles)
  );
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function formatDate(ms: number, lang: 'tr' | 'en'): string {
  return new Intl.DateTimeFormat(lang === 'tr' ? 'tr-TR' : 'en-US', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}

const WHEEL_TOOL_LABELS: Record<string, {tr: string; en: string}> = {
  CONVERT: {tr: 'Dönüştür', en: 'Convert'},
  COMPRESS: {tr: 'Sıkıştır', en: 'Compress'},
  METADATA: {tr: 'Meta Veri', en: 'Metadata'},
  EDIT: {tr: 'Düzenle', en: 'Edit'},
  CROP: {tr: 'Kırp', en: 'Crop'},
  FILTERS: {tr: 'Filtre', en: 'Filters'},
  WATERMARK: {tr: 'Filigran', en: 'Watermark'},
  FRAME: {tr: 'Çerçeve', en: 'Frame'},
  COLLAGE: {tr: 'Kolaj', en: 'Collage'},
  STITCH_IMAGES: {tr: 'Birleştir', en: 'Stitch'},
  SCAN_DOC: {tr: 'Belge Tara', en: 'Scan Doc'},
  SOCIAL_FIT: {tr: 'Sığdır', en: 'Social Fit'},
  REDACT: {tr: 'Sansürle', en: 'Redact'},
  IMAGE_GRID_SPLIT: {tr: 'Izgara', en: 'Grid'},
  GIF_MAKE: {tr: 'GIF Yap', en: 'Make GIF'},
  PASSPORT_GRID: {tr: 'Vesikalık', en: 'ID Print'},
  DPI_CONVERT: {tr: 'DPI Çevir', en: 'DPI Convert'},
  ICON_PACK: {tr: 'İkon Yap', en: 'Icons'},
  PDF_VIEWER: {tr: 'PDF Oku', en: 'PDF Reader'},
  PDF_CREATE: {tr: 'PDF Yap', en: 'Make PDF'},
  PDF_MERGE: {tr: 'Birleştir', en: 'Merge'},
  PDF_SPLIT: {tr: 'PDF Böl', en: 'Split'},
  PDF_REMOVE_PAGES: {tr: 'Sayfa Sil', en: 'Del Pages'},
  PDF_EXTRACT_PAGES: {tr: 'Ayıkla', en: 'Extract'},
  PDF_ROTATE: {tr: 'Döndür', en: 'Rotate'},
  PDF_WATERMARK: {tr: 'Filigran', en: 'Watermark'},
  PDF_GRAYSCALE: {tr: 'Gri Ton', en: 'Grayscale'},
  PDF_NUP: {tr: 'Çoklu A4', en: 'N-Up'},
  PDF_OPTIMIZE: {tr: 'Optimize', en: 'Optimize'},
  PDF_STAMP: {tr: 'Damga', en: 'Stamp'},
  PDF_TO_IMAGES: {tr: 'Görsel Al', en: 'To Images'},
  ZIP_CREATE: {tr: 'ZIP Yap', en: 'Make ZIP'},
  ZIP_EXTRACT: {tr: 'ZIP Aç', en: 'Extract'},
  BATCH_RENAME: {tr: 'Adlandır', en: 'Rename'},
  FILE_HASH_INFO: {tr: 'SHA-256', en: 'Checksum'},
  OCR_TEXT: {tr: 'Metin Oku', en: 'OCR Text'},
  FILE_ENCRYPT: {tr: 'Şifrele', en: 'Encrypt'},
  FILE_DECRYPT: {tr: 'Şifre Çöz', en: 'Decrypt'},
  video_studio: {tr: 'Video Düzenleyici', en: 'Video Editor'},
  video_convert: {tr: 'Video Çevir', en: 'Convert'},
  video_compress: {tr: 'V. Sıkıştır', en: 'Compress'},
  video_compat_fix: {tr: 'Uyum Onar', en: 'Compat Fix'},
  video_storyboard: {tr: '4×4 Tablo', en: 'Storyboard'},
  video_extract_audio: {tr: 'Ses Al', en: 'To Audio'},
  video_mute: {tr: 'Sessiz', en: 'Mute'},
  video_trim: {tr: 'Video Kes', en: 'Trim'},
  video_crop: {tr: 'Kadraj', en: 'Aspect'},
  video_rotate: {tr: 'Döndür', en: 'Rotate'},
  video_speed: {tr: 'Hız', en: 'Speed'},
  video_reverse: {tr: 'Geri Sar', en: 'Reverse'},
  video_boomerang: {tr: 'Bumerang', en: 'Boomerang'},
  video_loop: {tr: 'Döngü', en: 'Loop'},
  video_snapshots: {tr: 'Kare Al', en: 'Frames'},
  video_split: {tr: 'İkiye Böl', en: 'Split'},
  video_join: {tr: 'Birleştir', en: 'Join'},
  audio_convert: {tr: 'Ses Çevir', en: 'Convert'},
  audio_join: {tr: 'Ses Ekle', en: 'Merge'},
  audio_normalize: {tr: 'Dengele', en: 'Normalize'},
  audio_trim: {tr: 'Ses Kes', en: 'Trim'},
  audio_speed: {tr: 'Hız / Ton', en: 'Speed'},
  audio_fade: {tr: 'Fade', en: 'Fade'},
  audio_reverse: {tr: 'Ters Ses', en: 'Reverse'},
  audio_channels: {tr: 'Kanal', en: 'Channels'},
  audio_to_video: {tr: 'Video Yap', en: 'To Video'},
  audio_bleep: {tr: 'Sustur', en: 'Bleep'},
  office_to_pdf: {tr: 'Belge→PDF', en: 'Doc→PDF'},
  doc_to_docx: {tr: 'Word Yap', en: 'To DOCX'},
  doc_to_html: {tr: 'HTML Yap', en: 'To HTML'},
  table_convert: {tr: 'Tablo', en: 'Table'},
  office_to_text: {tr: 'Metin Al', en: 'To Text'},
  pdf_to_docx: {tr: 'PDF→Word', en: 'To Word'},
  pdf_to_txt: {tr: 'PDF→TXT', en: 'To TXT'},
  pdf_to_html: {tr: 'PDF→HTML', en: 'To HTML'},
};

export function shortWheelToolLabel(id: string, lang: 'tr' | 'en', fallback: string): string {
  return WHEEL_TOOL_LABELS[id]?.[lang] ?? fallback;
}

export type WheelToolCategory = 'all' | 'edit' | 'pdf_doc' | 'media' | 'batch';

export function getWheelToolCategory(prefixedId: string): Exclude<WheelToolCategory, 'all'> {
  if (prefixedId.startsWith('server:')) {
    const sid = prefixedId.slice(7);
    if (sid.startsWith('video_') || sid.startsWith('audio_')) return 'media';
    return 'pdf_doc';
  }
  const lid = prefixedId.startsWith('local:') ? prefixedId.slice(6) : prefixedId;
  if (lid.startsWith('PDF_')) return 'pdf_doc';
  if (
    lid === 'ZIP_CREATE' ||
    lid === 'ZIP_EXTRACT' ||
    lid === 'BATCH_RENAME' ||
    lid === 'FILE_HASH_INFO' ||
    lid === 'FILE_ENCRYPT' ||
    lid === 'FILE_DECRYPT'
  ) {
    return 'batch';
  }
  return 'edit';
}

export const ALL_CONVERT_FORMATS_CATALOG = [
  'pdf',
  'jpg',
  'png',
  'webp',
  'gif',
  'ico',
  'svg',
  'bmp',
  'docx',
  'txt',
  'html',
  'csv',
  'json',
  'mp4',
  'webm',
  'mov',
  'mkv',
  'avi',
  'mp3',
  'm4a',
  'wav',
  'flac',
  'ogg',
  'opus',
];

export interface WheelFileActionDef {
  id: string;
  labelKey: string;
  multiOnly?: boolean;
}

export const ALL_WHEEL_ACTIONS_CATALOG: WheelFileActionDef[] = [
  {id: 'action:sheet', labelKey: 'AllActionsShort'},
  {id: 'action:open', labelKey: 'WheelOpen'},
  {id: 'action:share', labelKey: 'Share'},
  {id: 'action:save', labelKey: 'WheelSaveSource'},
  {id: 'local:BATCH_RENAME', labelKey: 'WheelRename'},
  {id: 'action:reverse', labelKey: 'WheelReverse', multiOnly: true},
  {id: 'action:sortAz', labelKey: 'WheelSortAz', multiOnly: true},
  {id: 'action:autoNum', labelKey: 'WheelAutoNum'},
  {id: 'local:FILE_HASH_INFO', labelKey: 'ToolFileHashInfo'},
  {id: 'local:ZIP_CREATE', labelKey: 'WheelZip'},
  {id: 'action:clear', labelKey: 'Clear'},
];

/**
 * Ranks compatible conversion formats based on exact source file extensions, MIME types, and count.
 */
export function smartConvertTargetsForSelection(files: PickedFile[]): string[] {
  const compatible = convertTargetsForSelection(files);
  if (compatible.length <= 1) return compatible;

  const exts = new Set(files.map((f) => f.ext.toLowerCase()));
  const onlyExt = exts.size === 1 ? Array.from(exts)[0] : '';
  const kind = files[0].kind;
  let preferred: string[] = [];

  if (kind === 'image') {
    if (files.length > 1 && onlyExt !== 'gif') {
      preferred = ['pdf', 'gif', 'webp', 'jpg', 'png', 'ico', 'svg', 'bmp'];
    } else if (onlyExt === 'png' || onlyExt === 'svg') {
      preferred = ['webp', 'jpg', 'pdf', 'ico', 'gif', 'svg', 'png', 'bmp'];
    } else if (onlyExt === 'jpg' || onlyExt === 'jpeg') {
      preferred = ['webp', 'png', 'pdf', 'ico', 'gif', 'svg', 'jpg', 'bmp'];
    } else if (onlyExt === 'webp') {
      preferred = ['png', 'jpg', 'pdf', 'gif', 'ico', 'svg', 'webp', 'bmp'];
    } else if (onlyExt === 'gif') {
      preferred = ['mp4', 'webm', 'webp', 'png', 'jpg', 'pdf'];
    } else {
      preferred = ['jpg', 'png', 'webp', 'pdf', 'gif', 'ico', 'svg', 'bmp'];
    }
  } else if (kind === 'pdf') {
    preferred = ['docx', 'jpg', 'png', 'txt', 'html', 'webp'];
  } else if (kind === 'video') {
    preferred = [
      'mp3',
      'gif',
      onlyExt === 'mp4' ? 'webm' : 'mp4',
      'm4a',
      'mov',
      'wav',
      'mp4',
      'webm',
      'mkv',
      'avi',
    ];
  } else if (kind === 'audio') {
    preferred = [
      onlyExt === 'mp3' ? 'm4a' : 'mp3',
      onlyExt === 'wav' ? 'mp3' : 'wav',
      'mp4',
      'flac',
      'opus',
      'ogg',
      'm4a',
    ];
  } else if (kind === 'document') {
    if (exts.has('csv') || exts.has('tsv') || exts.has('xlsx') || exts.has('xls')) {
      preferred = ['json', 'pdf', 'html', 'csv', 'docx', 'txt'];
    } else if (exts.has('json')) {
      preferred = ['csv', 'html', 'pdf', 'docx', 'txt', 'json'];
    } else if (exts.has('md') || exts.has('txt')) {
      preferred = ['pdf', 'docx', 'html', 'txt'];
    } else {
      preferred = ['pdf', 'txt', 'html', 'docx'];
    }
  }

  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const fmt of [...preferred, ...compatible]) {
    if (compatible.includes(fmt) && !seen.has(fmt)) {
      seen.add(fmt);
      ordered.push(fmt);
    }
  }
  return ordered;
}

/**
 * Ranks compatible tool IDs (`local:TOOL` and `server:tool`) smartly based on file kind, count, size, and name hints.
 */
export function smartToolIdsForSelection(files: PickedFile[]): string[] {
  if (files.length === 0) return [];
  const locals = toolsForSelection(files).map((d) => `local:${d.id}`);
  const servers = serverToolsForSelection(files).map((d) => `server:${d.id}`);
  const available = [...locals, ...servers];
  const availSet = new Set(available);

  const kinds = Array.from(new Set(files.map((f) => f.kind)));
  const namesJoined = files.map((f) => f.name.toLowerCase()).join(' ');
  const totalBytes = files.reduce((s, f) => s + f.size, 0);
  let priority: string[] = [];

  if (kinds.length > 1) {
    priority = ['local:ZIP_CREATE', 'local:BATCH_RENAME', 'local:FILE_HASH_INFO'];
  } else {
    const k = kinds[0];
    if (k === 'image') {
      const looksLikeDoc = /(belge|scan|tara|fis|fiş|fatura|not|kimlik|evrak|makbuz|receipt|doc)/i.test(
        namesJoined
      );
      const looksLikeAvatar = /(icon|logo|favicon|avatar)/i.test(namesJoined);
      if (files.length > 1) {
        priority = [
          looksLikeDoc ? 'local:SCAN_DOC' : 'local:PDF_CREATE',
          'local:PDF_CREATE',
          'local:COLLAGE',
          'local:GIF_MAKE',
          'local:COMPRESS',
          'local:SCAN_DOC',
          'local:BATCH_RENAME',
        ];
      } else {
        priority = [
          looksLikeDoc
            ? 'local:SCAN_DOC'
            : looksLikeAvatar
              ? 'local:ICON_PACK'
              : totalBytes > 1_200_000
                ? 'local:COMPRESS'
                : 'local:CROP',
          'local:COMPRESS',
          'local:CROP',
          'local:SCAN_DOC',
          'local:SOCIAL_FIT',
          'local:REDACT',
          'local:EDIT',
          'local:FILTERS',
        ];
      }
    } else if (k === 'pdf') {
      if (files.length > 1) {
        priority = [
          'local:PDF_MERGE',
          'local:PDF_TO_IMAGES',
          'server:pdf_to_docx',
          'local:BATCH_RENAME',
          'local:ZIP_CREATE',
        ];
      } else {
        priority = [
          'local:PDF_VIEWER',
          'local:PDF_SPLIT',
          'local:PDF_REMOVE_PAGES',
          'server:pdf_to_docx',
          'local:PDF_WATERMARK',
          'local:PDF_EXTRACT_PAGES',
          'local:PDF_OPTIMIZE',
          'local:PDF_TO_IMAGES',
        ];
      }
    } else if (k === 'video') {
      if (files.length > 1) {
        priority = [
          'server:video_join',
          'server:video_compress',
          'server:video_extract_audio',
          'local:BATCH_RENAME',
          'local:ZIP_CREATE',
        ];
      } else {
        priority = [
          'server:video_studio',
          'server:video_compress',
          'server:video_extract_audio',
          'server:video_trim',
          'server:video_boomerang',
          'server:video_speed',
        ];
      }
    } else if (k === 'audio') {
      if (files.length > 1) {
        priority = [
          'server:audio_join',
          'server:audio_convert',
          'server:audio_normalize',
          'server:audio_speed',
          'local:ZIP_CREATE',
        ];
      } else {
        priority = [
          'server:audio_trim',
          'server:audio_speed',
          'server:audio_fade',
          'server:audio_normalize',
          'server:audio_to_video',
        ];
      }
    } else if (k === 'document') {
      const exts = new Set(files.map((f) => f.ext.toLowerCase()));
      const isTable =
        exts.has('csv') || exts.has('tsv') || exts.has('xlsx') || exts.has('xls') || exts.has('json');
      priority = isTable
        ? [
            'server:table_convert',
            'server:office_to_pdf',
            'server:doc_to_html',
            'server:office_to_text',
            'local:FILE_HASH_INFO',
          ]
        : [
            'server:office_to_pdf',
            'server:doc_to_docx',
            'server:doc_to_html',
            'server:office_to_text',
            'local:ZIP_CREATE',
          ];
    } else if (k === 'archive') {
      priority = ['local:ZIP_EXTRACT', 'local:FILE_HASH_INFO', 'local:BATCH_RENAME'];
    }
  }

  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const id of [...priority, ...available]) {
    if (availSet.has(id) && !seen.has(id)) {
      seen.add(id);
      ordered.push(id);
    }
  }
  return ordered;
}
