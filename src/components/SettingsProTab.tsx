import React, {useEffect, useState} from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Columns2,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  Film,
  FolderArchive,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Image as ImageIcon,
  KeyRound,
  Layers,
  ListVideo,
  Minus,
  Music,
  PanelBottomOpen,
  PanelLeftOpen,
  PanelRightOpen,
  Pin,
  Plus,
  QrCode,
  RotateCcw,
  Rows3,
  Shield,
  Sliders,
  Smartphone,
  Sparkles,
  Trash2,
  Volume2,
  Workflow,
  X,
  Zap,
} from 'lucide-react';
import {Lang} from '../data/i18n';
import {
  DEFAULT_VE_SIZING,
  EXP_TIMELINE_AUDIO_LAYOUTS,
  EXP_TIMELINE_WAVEFORM_STYLES,
  ExpTimelineAudioLayoutMode,
  ExpTimelineWaveformStyle,
  Prefs,
  VE_SIZING_BOUNDS,
  VE_SIZING_PRESETS,
  VideoEditorSizingPrefs,
  computeDeviceOptimalVeSizing,
  normalizeExpTimelineAudioLayoutMode,
  normalizeExpTimelineWaveformStyle,
  resolveEffectiveVideoEditorSizing,
} from '../data/models';
import {MorphTabBar} from './MorphTabBar';
import {TimelineAudioLayoutIcon} from './VideoEditor/TimelineAudioLayoutIcon';
import {TimelineWaveformPreviewIcon} from './VideoEditor/TimelineWaveformSvg';
import {
  AUDIO_EFFECT_MODELS,
  AudioEffectModelId,
  EQ_PRESETS,
  getAudioEffectModel,
} from '../engine/audioProOps';
import {
  DL_HISTORY_KEY,
  DownloadHistoryEntry,
  DownloadQueueItem,
  clearDownloadHistory,
  loadDownloadHistory,
  loadSavedCookieProfile,
} from '../engine/linkMetadata';
import {loadCookieVaultRaw, saveCookieVaultRaw} from '../engine/cookieVault';
import {
  clearQueue as clearPersistentQueue,
  getDownloadQueueSnapshot,
  removeQueueItem as removePersistentQueueItem,
  subscribeDownloadQueue,
} from '../engine/downloadQueueStore';
import {clearResumeCheckpoints, listResumeCheckpoints} from '../engine/rangeChunkDownloader';
import {
  DEFAULT_LIB_FOLDERS,
  DEFAULT_PIPELINES,
  DownloadAutoCategoryRule,
  LibraryFolder,
  MorphPipeline,
  QuickToolEntry,
  loadAutoCategoryRules,
  loadLibraryFolders,
  loadLibraryItemTags,
  loadPinnedTools,
  loadPipelines,
  resetAutoCategoryRules,
  saveAutoCategoryRules,
  saveLibraryFolders,
  savePipelines,
  setLibraryItemFolder,
  togglePinnedTool,
} from '../engine/workspaceProStore';

export type ProSuiteId = 'audio_studio' | 'image_pro' | 'pdf_organize' | 'archive' | 'pipeline' | 'qr_studio';

export const DEFAULT_PRO_SUITES_ORDER: ProSuiteId[] = [
  'audio_studio',
  'image_pro',
  'pdf_organize',
  'archive',
  'pipeline',
  'qr_studio',
];

const SUITE_META: Record<
  ProSuiteId,
  {tr: string; en: string; descTr: string; descEn: string; icon: React.FC<{className?: string}>}
> = {
  audio_studio: {
    tr: 'Ses Stüdyosu',
    en: 'Audio Studio',
    descTr: 'Dalga formu kırpma, 10-bant EQ, gürültü/sessizlik silme, ID3',
    descEn: 'Waveform trim, 10-band EQ, denoise, silence cut, ID3',
    icon: Music,
  },
  image_pro: {
    tr: 'Görsel Stüdyosu',
    en: 'Image Studio',
    descTr: 'Canlı kıyaslama, hedef KB, arka plan silme, renk paleti, ICO/AVIF',
    descEn: 'Live compare, target KB, BG remover, palette, ICO/AVIF',
    icon: Columns2,
  },
  pdf_organize: {
    tr: 'PDF Sayfa & İmza',
    en: 'PDF Pages & Sign',
    descTr: 'Küçük resimli sayfa sıralama, döndürme, imza, şifre ve sansürleme',
    descEn: 'Visual page organizer, rotate, signature, password & redaction',
    icon: FileText,
  },
  archive: {
    tr: 'Akıllı Arşiv Gezgini',
    en: 'Smart ZIP Explorer',
    descTr: 'ZIP içeriğini açmadan gezinme, önizleme ve seçili çıkarma',
    descEn: 'Browse, preview, edit & selectively extract ZIP archives',
    icon: FolderArchive,
  },
  pipeline: {
    tr: 'Otomasyon Tarif Zinciri',
    en: 'Automation Pipelines',
    descTr: 'Çok adımlı toplu işlem tarifleri oluşturma ve çalıştırma',
    descEn: 'Build & run reusable multi-step processing recipes',
    icon: Workflow,
  },
  qr_studio: {
    tr: 'QR Kod Stüdyosu',
    en: 'QR Code Studio',
    descTr: 'Link, Wi-Fi veya kartvizit QR üret (PNG/SVG) ve görsel/kameradan QR tara',
    descEn: 'Create Link, Wi-Fi, or vCard QR codes (PNG/SVG) & scan offline',
    icon: QrCode,
  },
};

const PINNABLE_CATALOG: QuickToolEntry[] = [
  {id: 'nav:download', labelTr: 'Bağlantı İndirici', labelEn: 'Link Downloader'},
  {id: 'server:video_studio', labelTr: 'Video Düzenleyici', labelEn: 'Video Editor'},
  {id: 'pro:audio_studio', labelTr: 'Ses Stüdyosu', labelEn: 'Audio Studio'},
  {id: 'pro:image_pro', labelTr: 'Görsel Kıyasla & KB', labelEn: 'Image Studio'},
  {id: 'pro:pdf_organize', labelTr: 'PDF Sayfa Yöneticisi', labelEn: 'PDF Organizer'},
  {id: 'pro:pdf_sign', labelTr: 'PDF İmza & Sansür', labelEn: 'PDF Sign & Redact'},
  {id: 'pro:archive', labelTr: 'Arşiv Gezgini', labelEn: 'ZIP Explorer'},
  {id: 'pro:pipeline', labelTr: 'Tarif Zinciri', labelEn: 'Pipelines'},
  {id: 'pro:qr_studio', labelTr: 'QR Stüdyosu', labelEn: 'QR Studio'},
];

const SB_CATS = [
  {id: 'sponsor', tr: 'Sponsor', en: 'Sponsor'},
  {id: 'intro', tr: 'Giriş', en: 'Intro'},
  {id: 'outro', tr: 'Çıkış', en: 'Outro'},
  {id: 'interaction', tr: 'Etkileşim', en: 'Interaction'},
  {id: 'selfpromo', tr: 'Öz Tanıtım', en: 'Self-Promo'},
];

/**
 * Shared collapsible accordion section used across all reorganized Settings tabs
 * for clean visual hierarchy and tight mobile scrolling.
 */
export const SettingsAccordionCard: React.FC<{
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  badge?: string;
  rightSlot?: React.ReactNode;
  rightSlotOnlyWhenOpen?: boolean;
  defaultOpen?: boolean;
  forceOpenSignal?: number;
  settingId?: string;
  accentBorder?: boolean;
  children: React.ReactNode;
}> = ({
  icon,
  title,
  subtitle,
  badge,
  rightSlot,
  rightSlotOnlyWhenOpen = false,
  defaultOpen = false,
  forceOpenSignal = 0,
  settingId,
  accentBorder = false,
  children,
}) => {
  const [open, setOpen] = useState(defaultOpen);

  useEffect(() => {
    if (forceOpenSignal > 0) {
      setOpen(true);
    }
  }, [forceOpenSignal]);

  return (
    <section
      data-setting-id={settingId}
      className={`overflow-hidden rounded-3xl border bg-[var(--surface)] transition-colors ${
        accentBorder ? 'border-[var(--accent)]/45' : 'border-[var(--line)]'
      }`}
    >
      <div className="flex items-center gap-2 px-4 py-3.5 sm:px-5">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="flex min-h-[44px] min-w-0 flex-1 items-center gap-3 rounded-2xl text-left transition-opacity hover:opacity-90"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-soft)]/70 text-[var(--accent-text)]">
            {icon}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="break-normal text-sm font-bold leading-snug text-[var(--ink)] sm:text-[15px]">
              {title}
            </h2>
            {badge ? (
              <p className="mt-0.5 break-normal text-[11px] font-semibold leading-snug text-[var(--accent-text)]">
                {badge}
              </p>
            ) : subtitle ? (
              <p className="mt-0.5 break-normal text-[11px] leading-snug text-[var(--muted)]">
                {subtitle}
              </p>
            ) : null}
          </div>
        </button>

        {rightSlot && (!rightSlotOnlyWhenOpen || open) && <div className="shrink-0">{rightSlot}</div>}

        <button
          type="button"
          aria-expanded={open}
          aria-label={title}
          onClick={() => setOpen((v) => !v)}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[var(--muted)] transition-colors hover:bg-[var(--inset)] hover:text-[var(--ink)]"
        >
          <ChevronDown
            className={`h-4 w-4 transition-transform duration-200 ${
              open ? 'rotate-180 text-[var(--accent-text)]' : ''
            }`}
          />
        </button>
      </div>

      {open && (
        <div className="border-t border-[var(--line)]/70 px-4 pb-4 pt-3.5 sm:px-5 sm:pb-5">
          {badge && subtitle && (
            <p className="mb-3 text-[11px] leading-snug text-[var(--muted)]">{subtitle}</p>
          )}
          {children}
        </div>
      )}
    </section>
  );
};

interface SettingsProTabProps {
  prefs: Prefs;
  lang: Lang;
  onChangePrefs: (updater: (prev: Prefs) => Prefs) => void;
  onShowToast?: (msg: string) => void;
  onPinnedChanged?: () => void;
  forceOpenSignals?: Record<string, number>;
}

const ToggleRow: React.FC<{
  icon?: React.ReactNode;
  title: string;
  desc: string;
  checked: boolean;
  onToggle: () => void;
}> = ({icon, title, desc, checked, onToggle}) => (
  <button
    type="button"
    onClick={onToggle}
    role="switch"
    aria-checked={checked}
    data-active={checked ? 'true' : 'false'}
    className="morph-setting-row flex min-h-[54px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left"
  >
    <div className="flex min-w-0 flex-1 items-center gap-2.5">
      {icon && (
        <span
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
            checked
              ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'bg-[var(--surface)] text-[var(--muted)]'
          }`}
        >
          {icon}
        </span>
      )}
      <div className="min-w-0">
        <p className="break-normal text-xs font-bold leading-snug text-[var(--ink)]">{title}</p>
        <p className="mt-0.5 text-[11px] leading-snug text-[var(--muted)]">{desc}</p>
      </div>
    </div>
    <span className="morph-switch shrink-0" data-checked={checked ? 'true' : 'false'}>
      <span className="morph-switch-thumb" />
    </span>
  </button>
);

/**
 * Collapsible Parallel Range Accelerator, Auto-Categorization & Link Downloader Defaults
 * rendered inside Settings -> Downloads (İndirmeler).
 */
export const SettingsDownloadsExtra: React.FC<{
  prefs: Prefs;
  lang: Lang;
  onChangePrefs: (updater: (prev: Prefs) => Prefs) => void;
  onShowToast?: (msg: string) => void;
  forceOpenSignals?: Record<string, number>;
}> = ({prefs, lang, onChangePrefs, onShowToast, forceOpenSignals = {}}) => {
  const isTr = lang === 'tr';
  const [historyItems, setHistoryItems] = useState<DownloadHistoryEntry[]>(() => loadDownloadHistory());
  const [queueItems, setQueueItems] = useState<DownloadQueueItem[]>(
    () => getDownloadQueueSnapshot().items
  );
  const historyCount = historyItems.length;
  const queueCount = queueItems.length;
  const [inspectTab, setInspectTab] = useState<'history' | 'queue' | 'cookie' | null>(null);
  const [revealCookieValues, setRevealCookieValues] = useState(false);
  const [confirmClearTarget, setConfirmClearTarget] = useState<'history' | 'queue' | null>(null);
  const [cookieDraft, setCookieDraft] = useState(() => loadSavedCookieProfile());
  const [savedCookieProfile, setSavedCookieProfile] = useState(() => loadSavedCookieProfile());
  const [resumeCacheCount, setResumeCacheCount] = useState(0);
  const [folders] = useState<LibraryFolder[]>(() => loadLibraryFolders());
  const [autoCatRules, setAutoCatRules] = useState<DownloadAutoCategoryRule[]>(() => loadAutoCategoryRules());

  useEffect(() => {
    const unsub = subscribeDownloadQueue(() => {
      setQueueItems(getDownloadQueueSnapshot().items);
    });
    let alive = true;
    void loadCookieVaultRaw().then((val) => {
      if (alive) {
        setCookieDraft(val);
        setSavedCookieProfile(val);
      }
    });
    listResumeCheckpoints()
      .then((rows) => {
        if (alive) setResumeCacheCount(rows.length);
      })
      .catch(() => {});
    return () => {
      alive = false;
      unsub();
    };
  }, []);

  const sbCats = prefs.proDlSponsorBlockCats ?? ['sponsor', 'intro', 'outro'];
  const rangeOn = prefs.proDlRangeAccel !== false;
  const autoCatOn = prefs.proDlAutoCategorize !== false;
  const enabledRulesCount = autoCatRules.filter((r) => r.enabled).length;

  const accelBadge = [
    rangeOn ? (isTr ? 'Hızlandırıcı Açık' : 'Accel On') : isTr ? 'Kapalı' : 'Off',
    autoCatOn ? `${enabledRulesCount} ${isTr ? 'kural' : 'rules'}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const audioQualityLabel = (prefs.proDlDefaultAudioQuality || 'mp3_320').toUpperCase().replace('_', ' ');
  const defaultsBadge = [
    audioQualityLabel,
    prefs.proDlSponsorBlockDefault ? 'SponsorBlock' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="space-y-3.5">
      {/* Parallel Range Accelerator & Auto-Categorization */}
      <SettingsAccordionCard
        settingId="downloads-accelerator"
        forceOpenSignal={forceOpenSignals['downloads-accelerator'] || 0}
        icon={<Zap className="h-4.5 w-4.5" />}
        title={isTr ? 'Hızlandırıcı & Klasörleme' : 'Accelerator & Sorting'}
        subtitle={
          isTr
            ? 'HTTP Range parçalı indirme ve uzantıya göre klasörleme'
            : 'HTTP Range chunking & automatic folder sorting'
        }
        badge={accelBadge}
        defaultOpen={false}
      >
        <div className="space-y-3">
          <div className="divide-y divide-[var(--line)]/55 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
            <ToggleRow
              icon={<Zap className="h-3.5 w-3.5" />}
              title={isTr ? 'Paralel Parçalı Hızlandırıcı (HTTP Range)' : 'Parallel Chunked Accelerator (HTTP Range)'}
              desc={
                isTr
                  ? 'Doğrudan büyük dosyaları (.mp4, .zip, .apk) çoklu bağlantı ile hızlandır ve kopan parçayı otomatik tekrar dene'
                  : 'Accelerate direct files (.mp4, .zip, .apk) over parallel connections with shaky-network auto-retry'
              }
              checked={rangeOn}
              onToggle={() =>
                onChangePrefs((p) => ({...p, proDlRangeAccel: p.proDlRangeAccel === false}))
              }
            />
            <ToggleRow
              icon={<HardDrive className="h-3.5 w-3.5" />}
              title={isTr ? 'Kaldığı Yerden Devam Önbelleği' : 'Resume Checkpoint Cache'}
              desc={
                isTr
                  ? 'Yarıda kesilen büyük indirmelerin biten parçalarını 24 saat sakla, tekrar denemede baştan indirme'
                  : 'Keep completed chunks of interrupted downloads for 24h to resume without restarting'
              }
              checked={prefs.proDlRangeResumeCache !== false}
              onToggle={() =>
                onChangePrefs((p) => ({...p, proDlRangeResumeCache: p.proDlRangeResumeCache === false}))
              }
            />
            <ToggleRow
              icon={<FolderOpen className="h-3.5 w-3.5" />}
              title={isTr ? 'İndirilenleri Otomatik Kategorile' : 'Auto-Categorize Downloads'}
              desc={
                isTr
                  ? 'İndirilen dosyaları uzantısına göre (Video, Müzik, Görsel, Arşiv/APK, Belge) Kitaplık klasörlerine otomatik yerleştir'
                  : 'Automatically sort downloaded files into Library folders by extension/type'
              }
              checked={autoCatOn}
              onToggle={() =>
                onChangePrefs((p) => ({...p, proDlAutoCategorize: p.proDlAutoCategorize === false}))
              }
            />
          </div>

          {rangeOn && resumeCacheCount > 0 && (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2.5">
              <span className="font-mono-num text-[11px] font-medium text-[var(--muted)]">
                {isTr
                  ? `${resumeCacheCount} yarım kalmış indirme önbellekte`
                  : `${resumeCacheCount} paused download(s) in resume cache`}
              </span>
              <button
                type="button"
                onClick={async () => {
                  await clearResumeCheckpoints();
                  setResumeCacheCount(0);
                  onShowToast?.(isTr ? 'Yarım kalan önbellek temizlendi.' : 'Resume cache cleared.');
                }}
                className="min-h-[36px] rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-bold text-[var(--danger)] transition-colors hover:border-[var(--danger)]"
              >
                {isTr ? 'Temizle' : 'Clear'}
              </button>
            </div>
          )}

          {autoCatOn && (
            <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
              <div className="flex items-center justify-between gap-2 border-b border-[var(--line)]/70 px-3.5 py-2.5">
                <span className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--ink)]">
                  <FolderOpen className="h-3.5 w-3.5 text-[var(--accent)]" />
                  {isTr ? 'Otomatik Kategori Kuralları' : 'Auto-Categorization Rules'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const next = resetAutoCategoryRules();
                    setAutoCatRules(next);
                    onShowToast?.(isTr ? 'Kategori kuralları sıfırlandı.' : 'Category rules reset.');
                  }}
                  className="min-h-[36px] rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[10.5px] font-bold text-[var(--accent-text)] transition-colors hover:border-[var(--accent)]"
                >
                  {isTr ? 'Kuralları Sıfırla' : 'Reset Rules'}
                </button>
              </div>
              <div className="divide-y divide-[var(--line)]/55">
                {autoCatRules.map((rule) => (
                  <div
                    key={rule.bucket}
                    className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 transition-colors ${
                      rule.enabled ? '' : 'opacity-50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        const next = autoCatRules.map((r) =>
                          r.bucket === rule.bucket ? {...r, enabled: !r.enabled} : r
                        );
                        setAutoCatRules(next);
                        saveAutoCategoryRules(next);
                      }}
                      className="flex min-h-[36px] min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{backgroundColor: rule.folderColor}}
                      />
                      <div className="min-w-0">
                        <p className="break-normal text-[11.5px] font-bold leading-snug text-[var(--ink)]">
                          {isTr ? rule.labelTr : rule.labelEn}
                        </p>
                        <p className="break-words font-mono text-[9.5px] leading-snug text-[var(--muted)]">
                          .{rule.extensions.slice(0, 6).join(', .')}
                          {rule.extensions.length > 6 ? '…' : ''}
                        </p>
                      </div>
                    </button>
                    <div className="relative shrink-0">
                      <select
                        value={rule.folderId}
                        disabled={!rule.enabled}
                        aria-label={
                          isTr
                            ? `${rule.labelTr} hedef klasörü`
                            : `${rule.labelEn} target folder`
                        }
                        onChange={(e) => {
                          const chosenId = e.target.value;
                          const foundFolder = folders.find((f) => f.id === chosenId);
                          const next = autoCatRules.map((r) =>
                            r.bucket === rule.bucket
                              ? {
                                  ...r,
                                  folderId: chosenId,
                                  folderName: foundFolder?.name || r.folderName,
                                  folderColor: foundFolder?.color || r.folderColor,
                                }
                              : r
                          );
                          setAutoCatRules(next);
                          saveAutoCategoryRules(next);
                        }}
                        className="min-h-[36px] min-w-0 appearance-none rounded-lg border border-[var(--line)] bg-[var(--surface)] pl-2.5 pr-7 py-1 text-[11px] font-bold text-[var(--ink)] outline-none focus:border-[var(--accent)] disabled:opacity-40"
                      >
                        {!folders.some((f) => f.id === rule.folderId) && (
                          <option value={rule.folderId}>{rule.folderName}</option>
                        )}
                        {folders.map((f) => (
                          <option key={f.id} value={f.id}>
                            → {f.name}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </SettingsAccordionCard>

      {/* Link Downloader Defaults, SponsorBlock, Cookies & History */}
      <SettingsAccordionCard
        settingId="downloads-defaults"
        forceOpenSignal={forceOpenSignals['downloads-defaults'] || 0}
        icon={<Download className="h-4.5 w-4.5" />}
        title={isTr ? 'İndirici Ayarları' : 'Downloader Defaults'}
        subtitle={
          isTr
            ? 'Canlı önizleme, SponsorBlock, çerez ve geçmiş'
            : 'Live preview, SponsorBlock, cookies & history'
        }
        badge={defaultsBadge}
        defaultOpen={false}
      >
        <div className="space-y-3">
          <div className="divide-y divide-[var(--line)]/55 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
            <ToggleRow
              icon={<Eye className="h-3.5 w-3.5" />}
              title={isTr ? 'Otomatik Canlı Önizleme Kartı' : 'Auto Live Preview Card'}
              desc={isTr ? 'Link yapıştırıldığında kapak, başlık ve tahmini boyutu otomatik getir' : 'Fetch cover, title & size estimate automatically on URL paste'}
              checked={prefs.proDlLivePreview !== false}
              onToggle={() => onChangePrefs((p) => ({...p, proDlLivePreview: p.proDlLivePreview === false}))}
            />
            <ToggleRow
              icon={<Shield className="h-3.5 w-3.5" />}
              title={isTr ? 'SponsorBlock Varsayılan Açık' : 'SponsorBlock On by Default'}
              desc={isTr ? 'YouTube indirmelerinde sponsor/giriş/çıkış atlama varsayılan açık gelsin' : 'Enable SponsorBlock skipping automatically for YouTube links'}
              checked={Boolean(prefs.proDlSponsorBlockDefault)}
              onToggle={() =>
                onChangePrefs((p) => ({...p, proDlSponsorBlockDefault: !p.proDlSponsorBlockDefault}))
              }
            />
            <ToggleRow
              icon={<Sparkles className="h-3.5 w-3.5" />}
              title={isTr ? 'Kapak, Bölüm & ID3 Etiketi Gömme' : 'Embed Cover, Chapters & ID3'}
              desc={isTr ? 'İndirilen video ve seslere otomatik kapak ve meta etiket ekle' : 'Auto-embed thumbnails, chapters & music tags'}
              checked={prefs.proDlEmbedMetadata !== false}
              onToggle={() => onChangePrefs((p) => ({...p, proDlEmbedMetadata: p.proDlEmbedMetadata === false}))}
            />
            <ToggleRow
              icon={<ListVideo className="h-3.5 w-3.5" />}
              title={isTr ? 'İndirme Geçmişini Kaydet' : 'Save Download History'}
              desc={isTr ? 'Son indirilen bağlantıları tek tıkla tekrar yüklemek için sakla' : 'Keep recent links for one-tap reload'}
              checked={prefs.proDlSaveHistory !== false}
              onToggle={() => onChangePrefs((p) => ({...p, proDlSaveHistory: p.proDlSaveHistory === false}))}
            />
          </div>

          {/* Default Audio Quality & Subtitles Segmented Track Bars */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[var(--ink)]">
                  {isTr ? 'Varsayılan Ses Kalitesi' : 'Default Audio Quality'}
                </span>
                <span className="font-mono-num text-[10.5px] font-bold text-[var(--accent-text)]">
                  {audioQualityLabel}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--line)] bg-[var(--paper)]/75 p-1">
                {(
                  [
                    {id: 'mp3_320', label: 'MP3 320k'},
                    {id: 'm4a_256', label: 'M4A 256k'},
                    {id: 'opus_160', label: 'Opus 160k'},
                    {id: 'mp3_192', label: 'MP3 192k'},
                  ] as const
                ).map((qOpt) => {
                  const active = (prefs.proDlDefaultAudioQuality || 'mp3_320') === qOpt.id;
                  return (
                    <button
                      key={qOpt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChangePrefs((p) => ({...p, proDlDefaultAudioQuality: qOpt.id}))}
                      className={`flex min-h-[36px] items-center justify-center rounded-lg border px-1.5 font-mono-num text-[10.5px] font-bold whitespace-nowrap break-normal transition-all active:scale-[0.97] ${
                        active
                          ? 'border-[var(--accent)]/60 bg-[var(--surface)] text-[var(--accent-text)] shadow-sm'
                          : 'border-[var(--line)]/60 bg-[var(--surface)]/35 text-[var(--muted)] hover:border-[var(--accent)]/40 hover:text-[var(--ink)]'
                      }`}
                    >
                      {qOpt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[var(--ink)]">
                  {isTr ? 'Varsayılan Altyazı' : 'Default Subtitles'}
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
                  const active = (prefs.proDlDefaultSubtitles || 'off') === subOpt.id;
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
                      className={`flex min-h-[38px] items-center justify-center rounded-lg border px-1.5 text-[10.5px] font-bold whitespace-nowrap break-normal transition-all active:scale-[0.97] ${
                        active
                          ? 'border-[var(--accent)]/60 bg-[var(--surface)] text-[var(--accent-text)] shadow-sm'
                          : 'border-[var(--line)]/60 bg-[var(--surface)]/35 text-[var(--muted)] hover:border-[var(--accent)]/40 hover:text-[var(--ink)]'
                      }`}
                    >
                      {isTr ? subOpt.labelTr : subOpt.labelEn}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* SponsorBlock Default Categories */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--ink)]">
                <Shield className="h-3.5 w-3.5 text-[var(--accent)]" />
                {isTr ? 'Varsayılan SponsorBlock Kategorileri' : 'Default SponsorBlock Categories'}
              </span>
              <span className="font-mono-num text-[10.5px] font-bold text-[var(--accent-text)]">
                {sbCats.length}/{SB_CATS.length}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {SB_CATS.map((c) => {
                const on = sbCats.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      const next = on ? sbCats.filter((x) => x !== c.id) : [...sbCats, c.id];
                      onChangePrefs((p) => ({...p, proDlSponsorBlockCats: next}));
                    }}
                    className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold whitespace-nowrap break-normal transition-colors ${
                      on
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)]'
                        : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    <span
                      className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[4px] border transition-colors ${
                        on
                          ? 'border-[var(--accent-btn-start,var(--accent))] bg-[var(--accent-btn-start,var(--accent))] text-[var(--accent-single-ink)]'
                          : 'border-[var(--line)] bg-[var(--inset)]'
                      }`}
                    >
                      {on && <Check className="h-2.5 w-2.5 stroke-[2.75]" />}
                    </span>
                    <span>{isTr ? c.tr : c.en}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Saved Cookie Profile + Queue & History Cleanup */}
          <div className="space-y-2.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
            <label
              htmlFor="morph-pro-cookie-profile"
              className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--ink)]"
            >
              <KeyRound className="h-3.5 w-3.5 text-[var(--accent)]" />
              {isTr ? 'Kayıtlı Çerez (Cookie) Profili' : 'Saved Cookie Profile'}
            </label>
            <div className="flex gap-2">
              <input
                id="morph-pro-cookie-profile"
                type="password"
                value={cookieDraft}
                onChange={(e) => setCookieDraft(e.target.value)}
                placeholder="sessionid=...; token=..."
                aria-label={isTr ? 'Kayıtlı Çerez (Cookie) Profili' : 'Saved Cookie Profile'}
                className="min-h-[42px] min-w-0 flex-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 font-mono text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
              />
              <button
                type="button"
                onClick={() => {
                  void saveCookieVaultRaw(cookieDraft).then((ok) => {
                    if (ok) {
                      setSavedCookieProfile(cookieDraft);
                      onShowToast?.(isTr ? 'Çerez profili kaydedildi.' : 'Cookie profile saved.');
                    } else {
                      onShowToast?.(
                        isTr ? 'Çerez profili kasaya kaydedilemedi.' : 'Could not save cookie profile to vault.'
                      );
                    }
                  });
                }}
                className="morph-accent-btn min-h-[42px] shrink-0 rounded-xl border border-[var(--accent)]/60 px-4 text-xs font-bold"
              >
                {isTr ? 'Kaydet' : 'Save'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  if (historyCount === 0) {
                    onShowToast?.(isTr ? 'İndirme geçmişi zaten boş.' : 'Download history is already empty.');
                    return;
                  }
                  setConfirmClearTarget('history');
                }}
                className="flex min-h-[40px] min-w-0 items-center justify-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-1.5 text-[10.5px] font-semibold tracking-tight text-[var(--ink)] transition-colors hover:border-[var(--danger)] hover:text-[var(--danger)] active:scale-[0.98] sm:gap-1.5 sm:px-2.5 sm:text-[11.5px]"
              >
                <Trash2 className="h-3 w-3 shrink-0 text-[var(--muted)] sm:h-3.5 sm:w-3.5" />
                <span className="font-mono-num whitespace-nowrap">
                  {isTr ? `Geçmişi Sil (${historyCount})` : `Clear History (${historyCount})`}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (queueCount === 0) {
                    onShowToast?.(isTr ? 'İndirme kuyruğu zaten boş.' : 'Download queue is already empty.');
                    return;
                  }
                  setConfirmClearTarget('queue');
                }}
                className="flex min-h-[40px] min-w-0 items-center justify-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-1.5 text-[10.5px] font-semibold tracking-tight text-[var(--ink)] transition-colors hover:border-[var(--danger)] hover:text-[var(--danger)] active:scale-[0.98] sm:gap-1.5 sm:px-2.5 sm:text-[11.5px]"
              >
                <ListVideo className="h-3 w-3 shrink-0 text-[var(--muted)] sm:h-3.5 sm:w-3.5" />
                <span className="font-mono-num whitespace-nowrap">
                  {isTr ? `Kuyruğu Sil (${queueCount})` : `Clear Queue (${queueCount})`}
                </span>
              </button>
            </div>

            {prefs.expSettingsDlInspectButtons && (() => {
              const savedCookieStr = savedCookieProfile.trim();
              const parsedCookies = savedCookieStr
                ? savedCookieStr
                    .split(';')
                    .map((seg) => seg.trim())
                    .filter(Boolean)
                    .map((seg) => {
                      const eqIdx = seg.indexOf('=');
                      return eqIdx > 0
                        ? {key: seg.slice(0, eqIdx).trim(), value: seg.slice(eqIdx + 1).trim()}
                        : {key: seg, value: ''};
                    })
                : [];
              const copyText = (val: string, msgTr: string, msgEn: string) => {
                navigator.clipboard?.writeText(val).catch(() => {});
                onShowToast?.(isTr ? msgTr : msgEn);
              };
              const removeHistoryEntry = (id: string) => {
                const next = historyItems.filter((item) => item.id !== id);
                try {
                  localStorage.setItem(DL_HISTORY_KEY, JSON.stringify(next));
                } catch {
                  // ignore storage errors
                }
                setHistoryItems(next);
              };
              const removeQueueEntry = (id: string) => {
                removePersistentQueueItem(id);
                setQueueItems(getDownloadQueueSnapshot().items);
              };

              return (
                <div className="space-y-2 border-t border-[var(--line)]/60 pt-2">
                  <MorphTabBar
                    ariaLabel={isTr ? 'İndirme verileri' : 'Download data'}
                    dense
                    expandAllOnWide={false}
                    transitionMode={prefs.expTabTransition ?? 'instant'}
                    activeId={inspectTab ?? ''}
                    onChange={(id) => {
                      const nextTab = id as 'history' | 'queue' | 'cookie';
                      const isSame = inspectTab === nextTab;
                      if (!isSame) {
                        setHistoryItems(loadDownloadHistory());
                        setQueueItems(getDownloadQueueSnapshot().items);
                      }
                      setInspectTab(isSame ? null : nextTab);
                    }}
                    items={[
                      {
                        id: 'history',
                        Icon: Clock,
                        label: isTr ? 'Geçmiş' : 'History',
                        badge: historyCount,
                      },
                      {
                        id: 'queue',
                        Icon: ListVideo,
                        label: isTr ? 'Kuyruk' : 'Queue',
                        badge: queueCount,
                      },
                      {
                        id: 'cookie',
                        Icon: KeyRound,
                        label: isTr ? 'Oturum Çerezi' : 'Session Cookie',
                        badge: parsedCookies.length,
                      },
                    ]}
                    className="w-full"
                  />

                  {inspectTab === 'history' && (
                    <div className="max-h-52 space-y-1.5 overflow-y-auto rounded-xl border border-[var(--line)] bg-[var(--surface)]/85 p-2">
                      {historyItems.length === 0 ? (
                        <p className="py-3 text-center text-[11px] text-[var(--muted)]">
                          {isTr ? 'Kayıtlı indirme geçmişi yok.' : 'No saved download history.'}
                        </p>
                      ) : (
                        historyItems.slice(0, 30).map((entry) => (
                          <div
                            key={entry.id}
                            className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-[var(--line)]/65 bg-[var(--inset)] px-2.5 py-1.5"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[11px] font-semibold text-[var(--ink)]">
                                {entry.title || entry.url}
                              </p>
                              <p className="font-mono-num truncate text-[10px] text-[var(--muted)]">
                                {[entry.platform, entry.format?.toUpperCase(), entry.quality]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() => copyText(entry.url, 'Bağlantı kopyalandı.', 'URL copied.')}
                                aria-label={isTr ? 'Bağlantıyı kopyala' : 'Copy URL'}
                                className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--ink)]"
                              >
                                <Copy className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeHistoryEntry(entry.id)}
                                aria-label={isTr ? 'Kaydı sil' : 'Delete entry'}
                                className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--danger)] hover:text-[var(--danger)]"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {inspectTab === 'queue' && (
                    <div className="max-h-52 space-y-1.5 overflow-y-auto rounded-xl border border-[var(--line)] bg-[var(--surface)]/85 p-2">
                      {queueItems.length === 0 ? (
                        <p className="py-3 text-center text-[11px] text-[var(--muted)]">
                          {isTr ? 'Kuyrukta bekleyen öğe yok.' : 'No items in download queue.'}
                        </p>
                      ) : (
                        queueItems.map((item) => (
                          <div
                            key={item.id}
                            className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-[var(--line)]/65 bg-[var(--inset)] px-2.5 py-1.5"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[11px] font-semibold text-[var(--ink)]">
                                {item.title || item.url}
                              </p>
                              <p className="font-mono-num truncate text-[10px] text-[var(--muted)]">
                                {[item.format.toUpperCase(), item.quality, item.status].filter(Boolean).join(' · ')}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() => copyText(item.url, 'Bağlantı kopyalandı.', 'URL copied.')}
                                aria-label={isTr ? 'Bağlantıyı kopyala' : 'Copy URL'}
                                className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--ink)]"
                              >
                                <Copy className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeQueueEntry(item.id)}
                                aria-label={isTr ? 'Kuyruktan kaldır' : 'Remove from queue'}
                                className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--danger)] hover:text-[var(--danger)]"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {inspectTab === 'cookie' && (
                    <div className="space-y-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)]/85 p-2">
                      {parsedCookies.length === 0 ? (
                        <p className="py-3 text-center text-[11px] text-[var(--muted)]">
                          {isTr ? 'Kayıtlı çerez profili boş.' : 'No saved cookie entries.'}
                        </p>
                      ) : (
                        <>
                          <div className="flex items-center justify-between gap-2 px-1">
                            <span className="font-mono-num text-[10.5px] font-semibold text-[var(--muted)]">
                              {isTr
                                ? `${parsedCookies.length} çerez anahtarı`
                                : `${parsedCookies.length} cookie entries`}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setRevealCookieValues((v) => !v)}
                                className="flex h-7 items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2 text-[10px] font-semibold text-[var(--ink)] hover:border-[var(--accent)]"
                              >
                                {revealCookieValues ? (
                                  <EyeOff className="h-3 w-3 text-[var(--accent-text)]" />
                                ) : (
                                  <Eye className="h-3 w-3 text-[var(--accent-text)]" />
                                )}
                                <span>{revealCookieValues ? (isTr ? 'Gizle' : 'Mask') : (isTr ? 'Göster' : 'Show')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => copyText(savedCookieStr, 'Çerez profili kopyalandı.', 'Cookie profile copied.')}
                                aria-label={isTr ? 'Çerezi kopyala' : 'Copy cookies'}
                                className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--ink)]"
                              >
                                <Copy className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                          <div className="max-h-40 space-y-1 overflow-y-auto">
                            {parsedCookies.map((pair, idx) => (
                              <div
                                key={`${pair.key}-${idx}`}
                                className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-[var(--line)]/65 bg-[var(--inset)] px-2.5 py-1.5 font-mono text-[10.5px]"
                              >
                                <span className="shrink-0 font-bold text-[var(--accent-text)]">
                                  {pair.key}
                                </span>
                                <span className="min-w-0 truncate text-[var(--muted)]">
                                  {revealCookieValues
                                    ? pair.value || '—'
                                    : pair.value
                                      ? `${pair.value.slice(0, 3)}••••••`
                                      : '—'}
                                </span>
                              </div>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {confirmClearTarget && (
              <div
                role="alertdialog"
                aria-label={
                  confirmClearTarget === 'history'
                    ? isTr
                      ? 'İndirme geçmişini silme onayı'
                      : 'Confirm clearing download history'
                    : isTr
                      ? 'İndirme kuyruğunu silme onayı'
                      : 'Confirm clearing download queue'
                }
                className="space-y-2 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger)]/10 p-3"
              >
                <p className="text-xs font-bold text-[var(--ink)]">
                  {confirmClearTarget === 'history'
                    ? isTr
                      ? `${historyCount} indirme geçmişi kaydı silinsin mi?`
                      : `Clear ${historyCount} download history entries?`
                    : isTr
                      ? `${queueCount} kuyruk öğesi silinsin mi?`
                      : `Clear ${queueCount} queued download items?`}
                </p>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmClearTarget(null)}
                    className="min-h-[36px] rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-bold text-[var(--ink)]"
                  >
                    {isTr ? 'Vazgeç' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirmClearTarget === 'history') {
                        clearDownloadHistory();
                        setHistoryItems([]);
                        onShowToast?.(isTr ? 'İndirme geçmişi temizlendi.' : 'Download history cleared.');
                      } else {
                        clearPersistentQueue();
                        setQueueItems([]);
                        onShowToast?.(isTr ? 'İndirme kuyruğu temizlendi.' : 'Download queue cleared.');
                      }
                      setConfirmClearTarget(null);
                    }}
                    className="min-h-[36px] rounded-xl border border-[var(--danger)]/50 bg-[var(--danger)]/15 px-3 py-1.5 text-xs font-bold text-[var(--danger)] hover:bg-[var(--danger)]/25"
                  >
                    {isTr ? 'Evet, Sil' : 'Yes, Clear'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </SettingsAccordionCard>
    </div>
  );
};

/**
 * Consolidated Studio & Library Visibility, Strip Ordering & Project Folders card
 * rendered inside Settings -> Appearance (Görünüm).
 */
export const SettingsStudioLayoutCard: React.FC<{
  prefs: Prefs;
  lang: Lang;
  onChangePrefs: (updater: (prev: Prefs) => Prefs) => void;
  forceOpenSignal?: number;
}> = ({prefs, lang, onChangePrefs, forceOpenSignal = 0}) => {
  const isTr = lang === 'tr';
  const [folders, setFolders] = useState<LibraryFolder[]>(() => loadLibraryFolders());
  const [newFolderName, setNewFolderName] = useState('');

  const suitesOrder: ProSuiteId[] = prefs.proSuitesOrder?.length
    ? [
        ...prefs.proSuitesOrder.filter((id): id is ProSuiteId => id in SUITE_META),
        ...DEFAULT_PRO_SUITES_ORDER.filter((id) => !prefs.proSuitesOrder!.includes(id)),
      ]
    : DEFAULT_PRO_SUITES_ORDER;
  const hiddenSuites = prefs.proHiddenSuites ?? [];

  const activeStripCount =
    Number(Boolean(prefs.proShowStudioSuitesBar)) +
    Number(Boolean(prefs.proShowPinnedRecentStrip)) +
    Number(Boolean(prefs.proShowResultChainBar)) +
    Number(Boolean(prefs.proShowClipboardBanner)) +
    Number(prefs.proLibShowStorageSummary !== false) +
    Number(prefs.proLibShowFoldersBar !== false);

  const moveSuite = (idx: number, delta: -1 | 1) => {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= suitesOrder.length) return;
    const next = [...suitesOrder];
    [next[idx], next[nextIdx]] = [next[nextIdx], next[idx]];
    onChangePrefs((p) => ({...p, proSuitesOrder: next}));
  };

  const toggleSuiteHidden = (id: ProSuiteId) => {
    onChangePrefs((p) => {
      const cur = p.proHiddenSuites ?? [];
      const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
      return {...p, proHiddenSuites: next};
    });
  };

  return (
    <SettingsAccordionCard
      settingId="appearance-studio-layout"
      forceOpenSignal={forceOpenSignal}
      icon={<Sparkles className="h-4.5 w-4.5" />}
      title={isTr ? 'Stüdyo & Kitaplık' : 'Studio & Library'}
      subtitle={
        isTr
          ? 'Üst şeritler, sonuç zinciri, depolama çubuğu ve klasörler'
          : 'Top strips, output chaining, storage bar & folders'
      }
      badge={`${activeStripCount}/6 ${isTr ? 'aktif' : 'active'}`}
      defaultOpen={false}
    >
      <div className="space-y-3.5">
        {/* Studio Strips Hairline List */}
        <div>
          <p className="mb-1.5 px-0.5 text-[11px] font-bold text-[var(--ink)]">
            {isTr ? 'Stüdyo Şeritleri' : 'Studio Strips'}
          </p>
          <div className="divide-y divide-[var(--line)]/55 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
            <ToggleRow
              icon={<Sparkles className="h-3.5 w-3.5" />}
              title={isTr ? 'Stüdyo Üst Araç Şeridi' : 'Studio Top Tools Bar'}
              desc={
                isTr
                  ? 'Ses, Görsel, PDF, Arşiv ve Tarif kısayollarını Stüdyo üstünde göster'
                  : 'Show Audio, Image, PDF, Archive & Pipeline buttons on Studio'
              }
              checked={Boolean(prefs.proShowStudioSuitesBar)}
              onToggle={() =>
                onChangePrefs((p) => ({...p, proShowStudioSuitesBar: !p.proShowStudioSuitesBar}))
              }
            />
            <ToggleRow
              icon={<Pin className="h-3.5 w-3.5" />}
              title={isTr ? 'Sabitlenenler & Son Kullanılanlar Şeridi' : 'Pinned & Recent Tools Strip'}
              desc={
                isTr
                  ? 'En sık ve son kullandığın araçları tek dokunuşla üstte tut'
                  : 'Keep pinned and recently used tools in a quick strip'
              }
              checked={Boolean(prefs.proShowPinnedRecentStrip)}
              onToggle={() =>
                onChangePrefs((p) => ({...p, proShowPinnedRecentStrip: !p.proShowPinnedRecentStrip}))
              }
            />
            <ToggleRow
              icon={<Workflow className="h-3.5 w-3.5" />}
              title={isTr ? 'Sonuç Ekranı Zincirleme Paneli' : 'Result Screen Output Chaining'}
              desc={
                isTr
                  ? 'İşlem bitince çıktıyı tek dokunuşla başka araca gönderme butonları'
                  : 'One-tap send output to another tool on completion'
              }
              checked={Boolean(prefs.proShowResultChainBar)}
              onToggle={() =>
                onChangePrefs((p) => ({...p, proShowResultChainBar: !p.proShowResultChainBar}))
              }
            />
            <ToggleRow
              icon={<Download className="h-3.5 w-3.5" />}
              title={isTr ? 'Akıllı Pano Bağlantı Algılama Şeridi' : 'Smart Clipboard Link Banner'}
              desc={
                isTr
                  ? 'Panoda video/müzik linki varsa Stüdyo üstünde hızlı İndir çubuğu çıkar'
                  : 'Show quick Download bar when clipboard holds a media URL'
              }
              checked={Boolean(prefs.proShowClipboardBanner)}
              onToggle={() =>
                onChangePrefs((p) => ({...p, proShowClipboardBanner: !p.proShowClipboardBanner}))
              }
            />
          </div>
        </div>

        {/* Reorder & Show/Hide Individual Studio Suite Buttons — Single Hairline Card */}
        <div>
          <p className="mb-1.5 px-0.5 text-[11px] font-bold text-[var(--ink)]">
            {isTr ? 'Stüdyo Şerit Modüllerini Sırala veya Gizle' : 'Reorder or Hide Studio Bar Modules'}
          </p>
          <div className="divide-y divide-[var(--line)]/55 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
            {suitesOrder.map((id, idx) => {
              const meta = SUITE_META[id];
              const Icon = meta.icon;
              const isHidden = hiddenSuites.includes(id);
              return (
                <div
                  key={id}
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 transition-opacity ${
                    isHidden ? 'opacity-55' : ''
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                      isHidden
                        ? 'bg-[var(--surface)] text-[var(--muted)]'
                        : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="break-normal text-xs font-bold leading-snug text-[var(--ink)]">{isTr ? meta.tr : meta.en}</p>
                    <p className="mt-0.5 text-[10.5px] leading-snug text-[var(--muted)]">{isTr ? meta.descTr : meta.descEn}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveSuite(idx, -1)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] transition-colors hover:border-[var(--accent)]/50 disabled:opacity-30"
                      aria-label={isTr ? 'Yukarı Taşı' : 'Move Up'}
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === suitesOrder.length - 1}
                      onClick={() => moveSuite(idx, 1)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] transition-colors hover:border-[var(--accent)]/50 disabled:opacity-30"
                      aria-label={isTr ? 'Aşağı Taşı' : 'Move Down'}
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleSuiteHidden(id)}
                      className={`flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${
                        isHidden
                          ? 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
                          : 'border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      }`}
                      aria-label={
                        isHidden
                          ? isTr
                            ? `${meta.tr} modülünü göster`
                            : `Show ${meta.en}`
                          : isTr
                            ? `${meta.tr} modülünü gizle`
                            : `Hide ${meta.en}`
                      }
                      title={isHidden ? (isTr ? 'Göster' : 'Show') : isTr ? 'Gizle' : 'Hide'}
                    >
                      {isHidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Library View & Project Folders */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-1.5 px-0.5">
            <HardDrive className="h-3.5 w-3.5 text-[var(--accent)]" />
            <p className="text-[11px] font-bold text-[var(--ink)]">
              {isTr ? 'Kitaplık Görünümü & Proje Klasörleri' : 'Library View & Project Folders'}
            </p>
          </div>

          <div className="divide-y divide-[var(--line)]/55 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
            <ToggleRow
              icon={<HardDrive className="h-3.5 w-3.5" />}
              title={isTr ? 'Görsel Depolama Özet Çubuğu' : 'Visual Storage Breakdown Bar'}
              desc={isTr ? 'Kitaplık üstünde Video/Ses/Görsel/PDF boyut dağılımı ve 7+ gün temizlik butonu' : 'Show media storage breakdown & 7d+ cleanup button'}
              checked={prefs.proLibShowStorageSummary !== false}
              onToggle={() =>
                onChangePrefs((p) => ({...p, proLibShowStorageSummary: p.proLibShowStorageSummary === false}))
              }
            />
            <ToggleRow
              icon={<FolderOpen className="h-3.5 w-3.5" />}
              title={isTr ? 'Proje Klasörleri & Renkli Etiketler' : 'Project Folders & Color Tags'}
              desc={isTr ? 'Kitaplık dosyalarını klasör etiketlerine göre grupla ve filtrele' : 'Group and filter Library exports by custom folder tags'}
              checked={prefs.proLibShowFoldersBar !== false}
              onToggle={() =>
                onChangePrefs((p) => ({...p, proLibShowFoldersBar: p.proLibShowFoldersBar === false}))
              }
            />
          </div>

          <div className="space-y-2.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono-num min-w-0 whitespace-nowrap text-[11.5px] font-bold text-[var(--ink)]">
                {isTr ? `Proje Klasörleri (${folders.length})` : `Project Folders (${folders.length})`}
              </span>
              <button
                type="button"
                onClick={() => {
                  saveLibraryFolders(DEFAULT_LIB_FOLDERS);
                  setFolders(DEFAULT_LIB_FOLDERS);
                }}
                className="min-h-[34px] shrink-0 whitespace-nowrap rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-[10.5px] font-bold text-[var(--accent-text)] transition-colors hover:border-[var(--accent)] active:scale-[0.97] sm:px-2.5"
              >
                {isTr ? 'Varsayılanlar' : 'Defaults'}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {folders.map((f) => (
                <div
                  key={f.id}
                  className="flex min-h-[40px] min-w-0 items-center justify-between gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] pl-2.5 pr-1 text-xs font-semibold text-[var(--ink)]"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-1.5">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{backgroundColor: f.color}} />
                    <span className="truncate break-normal">{f.name}</span>
                  </div>
                  {folders.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = folders.filter((x) => x.id !== f.id);
                        saveLibraryFolders(next);
                        setFolders(next);
                        const fallbackId = next[0]?.id ?? '';
                        const nextRules = loadAutoCategoryRules().map((r) =>
                          r.folderId === f.id ? {...r, folderId: fallbackId, enabled: Boolean(fallbackId) && r.enabled} : r
                        );
                        saveAutoCategoryRules(nextRules);
                        const tags = loadLibraryItemTags();
                        for (const [itemId, folderId] of Object.entries(tags)) {
                          if (folderId === f.id) {
                            setLibraryItemFolder(itemId, null);
                          }
                        }
                      }}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] transition-colors hover:bg-[var(--danger)]/12 hover:text-[var(--danger)]"
                      aria-label={isTr ? 'Klasörü sil' : 'Delete folder'}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder={isTr ? 'Yeni klasör adı…' : 'New folder name…'}
                aria-label={isTr ? 'Yeni klasör adı' : 'New folder name'}
                className="min-h-[42px] min-w-0 flex-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newFolderName.trim()) return;
                  const colors = ['#06B6D4', '#8B5CF6', '#F97316', '#EC4899', '#22C55E', '#3B82F6'];
                  const next = [
                    ...folders,
                    {
                      id: `fld_${Date.now()}`,
                      name: newFolderName.trim(),
                      color: colors[folders.length % colors.length],
                    },
                  ];
                  saveLibraryFolders(next);
                  setFolders(next);
                  setNewFolderName('');
                }}
                className="morph-accent-btn flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--accent)]/60 px-3.5 text-xs font-bold"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                <span>{isTr ? 'Ekle' : 'Add'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </SettingsAccordionCard>
  );
};

/**
 * Reorganized Studio Tab (Stüdyo) — Video Editor (including graduated mobile controls & sizing),
 * Audio Studio defaults, Image Studio defaults, and Pinned Tools & Automation Pipelines.
 */
export const SettingsProTab: React.FC<SettingsProTabProps> = ({
  prefs,
  lang,
  onChangePrefs,
  onShowToast,
  onPinnedChanged,
  forceOpenSignals = {},
}) => {
  const isTr = lang === 'tr';

  const [pipelines, setPipelines] = useState<MorphPipeline[]>(() => loadPipelines());
  const [pinned, setPinned] = useState<QuickToolEntry[]>(() => loadPinnedTools());

  const handleResetAllStudioPrefs = () => {
    onChangePrefs((p) => ({
      ...p,
      proAudioDefaultEq: 'flat',
      proAudioEffectQueue: [],
      proAudioNormalizeDefault: true,
      proAudioCompressorDefault: false,
      proAudioSilenceThresholdDb: -36,
      proImageDefaultFormat: 'webp',
      proImageDefaultQuality: 78,
      proImageDefaultTargetKb: 500,
      proImageBgTolerance: 34,
      videoEditorSizing: DEFAULT_VE_SIZING,
      videoEditorAutoSizing: false,
      veSmartInspectorPreview: false,
      expVeSmartInspectorPreview: false,
      timelineAudioLayoutEnabled: false,
      expTimelineAudioLayoutEnabled: false,
      timelineAudioLayoutMode: 'classic',
      expTimelineAudioLayoutMode: 'classic',
      timelineWaveformStyleEnabled: false,
      expTimelineWaveformStyleEnabled: false,
      timelineWaveformStyle: 'mountain',
      expTimelineWaveformStyle: 'mountain',
      studioCompactTimeline: false,
    }));
    onShowToast?.(
      isTr ? 'Tüm stüdyo varsayılanları sıfırlandı.' : 'All studio defaults restored.'
    );
  };

  const [autoViewportTick, setAutoViewportTick] = useState(0);
  useEffect(() => {
    if (!prefs.videoEditorAutoSizing) return;
    let timer: number | null = null;
    const onResize = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        setAutoViewportTick((t) => t + 1);
      }, 100);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
    };
  }, [prefs.videoEditorAutoSizing]);
  void autoViewportTick;

  const silenceDb = prefs.proAudioSilenceThresholdDb ?? -36;
  const silencePct = ((silenceDb + 55) / 37) * 100;
  const imgQuality = prefs.proImageDefaultQuality ?? 78;
  const imgQualityPct = ((imgQuality - 25) / 75) * 100;
  const bgTol = prefs.proImageBgTolerance ?? 34;
  const bgTolPct = ((bgTol - 10) / 70) * 100;

  const detectedDeviceSizing = computeDeviceOptimalVeSizing();
  const veSizing = resolveEffectiveVideoEditorSizing(
    prefs.videoEditorSizing,
    Boolean(prefs.videoEditorAutoSizing)
  );
  const isDeviceOptimized =
    veSizing.dockTabHeight === detectedDeviceSizing.sizing.dockTabHeight &&
    veSizing.controlBtnSize === detectedDeviceSizing.sizing.controlBtnSize &&
    veSizing.colorSwatchSize === detectedDeviceSizing.sizing.colorSwatchSize &&
    veSizing.watermarkGridHeight === detectedDeviceSizing.sizing.watermarkGridHeight &&
    veSizing.utilityBarHeight === detectedDeviceSizing.sizing.utilityBarHeight &&
    veSizing.timelineSidePadding === detectedDeviceSizing.sizing.timelineSidePadding;
  const isCustomSizing =
    veSizing.dockTabHeight !== DEFAULT_VE_SIZING.dockTabHeight ||
    veSizing.controlBtnSize !== DEFAULT_VE_SIZING.controlBtnSize ||
    veSizing.colorSwatchSize !== DEFAULT_VE_SIZING.colorSwatchSize ||
    veSizing.watermarkGridHeight !== DEFAULT_VE_SIZING.watermarkGridHeight ||
    veSizing.utilityBarHeight !== DEFAULT_VE_SIZING.utilityBarHeight ||
    veSizing.timelineSidePadding !== DEFAULT_VE_SIZING.timelineSidePadding;
  const patchSizing = (patch: Partial<VideoEditorSizingPrefs>) =>
    onChangePrefs((p) => ({
      ...p,
      videoEditorAutoSizing: false,
      videoEditorSizing: {...(p.videoEditorSizing ?? DEFAULT_VE_SIZING), ...veSizing, ...patch},
    }));
  const handleOptimizeToDevice = () => {
    const res = computeDeviceOptimalVeSizing();
    onChangePrefs((p) => ({
      ...p,
      videoEditorAutoSizing: false,
      videoEditorSizing: res.sizing,
    }));
    onShowToast?.(
      isTr
        ? `Cihaza optimize edildi: ${res.profileTr} (${res.viewportWidthPx}px)`
        : `Optimized for device: ${res.profileEn} (${res.viewportWidthPx}px)`
    );
  };

  const activeEqPreset = EQ_PRESETS[prefs.proAudioDefaultEq || 'flat'] ?? EQ_PRESETS.flat;
  const defaultFxQueue: AudioEffectModelId[] = prefs.proAudioEffectQueue ?? [];
  const audioBadge = [
    isTr ? activeEqPreset.labelTr : activeEqPreset.labelEn,
    defaultFxQueue.length > 0
      ? `${defaultFxQueue.length} ${isTr ? 'Efekt' : 'FX'}`
      : null,
    prefs.proAudioNormalizeDefault !== false ? 'Normalize' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const imgFormat = (prefs.proImageDefaultFormat || 'webp').toUpperCase();
  const imgTargetKb = prefs.proImageDefaultTargetKb ?? 500;
  const imageBadge = `${imgFormat} · %${imgQuality} · ${imgTargetKb >= 1024 ? `${imgTargetKb / 1024}MB` : `${imgTargetKb}KB`}`;

  const videoBadge = isCustomSizing
    ? isTr ? 'Özel Boyut' : 'Custom Size'
    : isTr ? 'Standart Boyut' : 'Standard Size';

  const activeTimelineAudioLayout: ExpTimelineAudioLayoutMode =
    normalizeExpTimelineAudioLayoutMode(prefs.expTimelineAudioLayoutMode);
  const activeTimelineWaveformStyle: ExpTimelineWaveformStyle =
    normalizeExpTimelineWaveformStyle(prefs.expTimelineWaveformStyle);
  const timelineEnabledCount =
    (prefs.expTimelineAudioLayoutEnabled ? 1 : 0) +
    (prefs.expTimelineWaveformStyleEnabled ? 1 : 0) +
    (prefs.studioCompactTimeline ? 1 : 0);
  const timelineBadge =
    timelineEnabledCount > 0
      ? `${timelineEnabledCount}/3 ${isTr ? 'aktif' : 'on'}`
      : isTr
        ? 'Standart'
        : 'Standard';

  const workflowBadge = `${pinned.length} ${isTr ? 'sabit' : 'pinned'} · ${pipelines.length} ${isTr ? 'tarif' : 'recipes'}`;

  return (
    <div className="mt-4 space-y-3.5">
      {/* Compact Inline Reset Action */}
      <div className="flex items-center justify-end px-0.5">
        <button
          type="button"
          onClick={handleResetAllStudioPrefs}
          className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)] active:scale-95"
        >
          <RotateCcw className="h-3.5 w-3.5 text-[var(--accent-text)]" />
          <span>{isTr ? 'Varsayılanlara Dön' : 'Reset Defaults'}</span>
        </button>
      </div>

      {/* 1. VIDEO EDITOR (Control Sizes) — Default Open */}
      <SettingsAccordionCard
        settingId="studio-video"
        forceOpenSignal={forceOpenSignals['studio-video'] || 0}
        icon={<Film className="h-4.5 w-4.5" />}
        title={isTr ? 'Video Düzenleyici' : 'Video Editor'}
        subtitle={
          isTr
            ? 'Video düzenleyici kontrol ve dokunma boyutları'
            : 'Video editor control & touch target sizing'
        }
        badge={videoBadge}
        defaultOpen={true}
      >
        <div className="space-y-3.5">

          {/* Control Sizing — 1-Tap Device Optimizer + Presets + Hairline Grid */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <p className="text-[11px] font-bold text-[var(--ink)]">
                {isTr ? 'Kontrol Boyutları' : 'Control Sizes'}
              </p>
              {isCustomSizing && (
                <button
                  type="button"
                  onClick={() => patchSizing(DEFAULT_VE_SIZING)}
                  className="flex min-h-[34px] items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2.5 text-[11px] font-bold text-[var(--accent-text)] transition-colors hover:border-[var(--accent)]"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>{isTr ? 'Sıfırla' : 'Reset'}</span>
                </button>
              )}
            </div>

            {/* 1-Tap Device Optimization Button */}
            <button
              type="button"
              onClick={handleOptimizeToDevice}
              className={`flex min-h-[52px] w-full items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 text-left transition-colors active:scale-[0.99] ${
                isDeviceOptimized
                  ? 'border-[var(--accent)]/45 bg-[var(--accent-soft)]/35'
                  : 'border-[var(--line)] bg-[var(--inset)] hover:border-[var(--accent)]/50'
              }`}
            >
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors ${
                    isDeviceOptimized
                      ? 'bg-[var(--accent)]/20 text-[var(--accent-text)]'
                      : 'bg-[var(--surface)] text-[var(--accent-text)]'
                  }`}
                >
                  <Smartphone className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="break-normal text-xs font-bold leading-snug text-[var(--ink)]">
                    {isTr ? 'Cihaza Göre Optimize Et' : 'Optimize for This Device'}
                  </p>
                  <p className="mt-0.5 break-normal text-[11px] leading-snug text-[var(--muted)]">
                    {isTr ? detectedDeviceSizing.profileTr : detectedDeviceSizing.profileEn}
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono-num whitespace-nowrap">{detectedDeviceSizing.viewportWidthPx}px</span>
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1 text-[11px] font-bold text-[var(--accent-text)]">
                {isDeviceOptimized ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>{isTr ? 'Uygulandı' : 'Applied'}</span>
                  </>
                ) : (
                  <>
                    <span>{isTr ? 'Uygula' : 'Apply'}</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </>
                )}
              </div>
            </button>

            <div className="flex flex-wrap gap-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] p-1">
              {(
                [
                  {
                    id: 'compact',
                    label: isTr ? 'Kompakt' : 'Compact',
                    vals: VE_SIZING_PRESETS.compact,
                  },
                  {
                    id: 'default',
                    label: isTr ? 'Varsayılan' : 'Default',
                    vals: VE_SIZING_PRESETS.default,
                  },
                  {
                    id: 'large',
                    label: isTr ? 'Büyük' : 'Large',
                    vals: VE_SIZING_PRESETS.large,
                  },
                ] as const
              ).map((preset) => {
                const active =
                  veSizing.dockTabHeight === preset.vals.dockTabHeight &&
                  veSizing.controlBtnSize === preset.vals.controlBtnSize &&
                  veSizing.colorSwatchSize === preset.vals.colorSwatchSize &&
                  veSizing.watermarkGridHeight === preset.vals.watermarkGridHeight &&
                  veSizing.utilityBarHeight === preset.vals.utilityBarHeight &&
                  veSizing.timelineSidePadding === preset.vals.timelineSidePadding;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => patchSizing(preset.vals)}
                    className={`min-h-[38px] min-w-[88px] flex-1 rounded-lg border px-2 text-xs font-bold whitespace-nowrap break-normal transition-all active:scale-[0.97] ${
                      active
                        ? 'border-[var(--accent)]/60 bg-[var(--surface)] text-[var(--accent-text)] shadow-sm'
                        : 'border-transparent bg-transparent text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--line)]/55 sm:grid-cols-2">
              {(
                [
                  {key: 'dockTabHeight', labelTr: 'Alt Stüdyo Simgeleri', labelEn: 'Bottom Dock Icons'},
                  {key: 'controlBtnSize', labelTr: 'Editör & Pencere Butonları', labelEn: 'Editor & Popup Buttons'},
                  {key: 'colorSwatchSize', labelTr: 'Renk Seçim Noktaları', labelEn: 'Color Swatch Dots'},
                  {key: 'watermarkGridHeight', labelTr: 'Filigran Konum Izgarası', labelEn: 'Watermark Position Grid'},
                  {key: 'utilityBarHeight', labelTr: 'Alt Hızlı Araç Çubuğu', labelEn: 'Bottom Quick Utility Bar'},
                  {key: 'timelineSidePadding', labelTr: 'Zaman Çizelgesi Yan Boşluğu', labelEn: 'Timeline Side Margin'},
                ] as const
              ).map(({key, labelTr, labelEn}) => {
                const b = VE_SIZING_BOUNDS[key];
                const cur = veSizing[key];
                const pct = b.max > b.min ? ((cur - b.min) / (b.max - b.min)) * 100 : 50;
                return (
                  <div key={key} className="bg-[var(--inset)] p-3.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="break-normal font-semibold leading-snug text-[var(--ink)]">
                        {isTr ? labelTr : labelEn}
                      </span>
                      <span className="font-mono-num shrink-0 font-bold text-[var(--accent-text)]">
                        {cur}px
                      </span>
                    </div>
                    <div className="mt-2.5 flex items-center gap-2">
                      <button
                        type="button"
                        disabled={cur <= b.min}
                        aria-label={`${isTr ? labelTr : labelEn} -`}
                        onClick={() => patchSizing({[key]: Math.max(b.min, cur - b.step)})}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] transition-colors hover:border-[var(--accent)]/50 disabled:opacity-35"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <input
                        type="range"
                        min={b.min}
                        max={b.max}
                        step={b.step}
                        value={cur}
                        aria-label={isTr ? labelTr : labelEn}
                        onChange={(e) => patchSizing({[key]: Number(e.target.value)})}
                        style={{'--slider-pct': `${pct}%`} as React.CSSProperties}
                        className="morph-slider flex-1"
                      />
                      <button
                        type="button"
                        disabled={cur >= b.max}
                        aria-label={`${isTr ? labelTr : labelEn} +`}
                        onClick={() => patchSizing({[key]: Math.min(b.max, cur + b.step)})}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] transition-colors hover:border-[var(--accent)]/50 disabled:opacity-35"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Bottom Utility Bar Arrow Alignment (Left Side / Center / Right Side) */}
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="break-normal text-xs font-bold leading-snug text-[var(--ink)]">
                    {isTr ? 'Hızlı Araç Çubuğu Konumu' : 'Quick Utility Bar Position'}
                  </p>
                  <p className="mt-0.5 break-normal text-[11px] leading-snug text-[var(--muted)]">
                    {isTr
                      ? 'Sağ yan sola doğru, sol yan sağa doğru, orta ise alt barın üstüne yukarı doğru açılır.'
                      : 'Right side opens leftward, left side opens rightward, and center opens upward above the bottom bar.'}
                  </p>
                </div>
              </div>
              <div className="mt-2.5 grid grid-cols-3 gap-1.5">
                {(
                  [
                    {id: 'left', labelTr: 'Sol Yan (Sağa Açılır)', labelEn: 'Left Side (Opens Right)', Icon: PanelLeftOpen},
                    {id: 'center', labelTr: 'Alt Orta (Yukarı Açılır)', labelEn: 'Bottom Center (Opens Up)', Icon: PanelBottomOpen},
                    {id: 'right', labelTr: 'Sağ Yan (Sola Açılır)', labelEn: 'Right Side (Opens Left)', Icon: PanelRightOpen},
                  ] as const
                ).map(({id, labelTr, labelEn, Icon}) => {
                  const curAlign = prefs.veUtilityDockAlign ?? 'right';
                  const active = curAlign === id;
                  const titleText = isTr ? labelTr : labelEn;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={active}
                      aria-label={titleText}
                      title={titleText}
                      onClick={() =>
                        onChangePrefs((prev) => ({
                          ...prev,
                          veUtilityDockAlign: id,
                        }))
                      }
                      className={`flex min-h-[38px] items-center justify-center rounded-xl border px-2 transition-all active:scale-[0.97] ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)] shadow-sm'
                          : 'border-[var(--line)] bg-[var(--surface)]/65 text-[var(--muted)] hover:border-[var(--accent)]/45 hover:text-[var(--ink)]'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Video Editor Behavior Toggles */}
          <div className="divide-y divide-[var(--line)]/55 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(prefs.veHardwareEncodeEnabled)}
              data-active={prefs.veHardwareEncodeEnabled ? 'true' : 'false'}
              onClick={() =>
                onChangePrefs((prev) => ({
                  ...prev,
                  veHardwareEncodeEnabled: !prev.veHardwareEncodeEnabled,
                }))
              }
              className="morph-setting-row flex min-h-[58px] w-full items-center justify-between gap-3 px-3.5 py-3 text-left"
            >
              <div className="min-w-0 flex-1">
                <p className="break-normal text-xs font-bold leading-snug text-[var(--ink)]">
                  {isTr ? 'Donanım hızlandırma' : 'Hardware acceleration'}
                </p>
                <p className="mt-0.5 break-normal text-[11px] leading-snug text-[var(--muted)]">
                  {isTr
                    ? 'Kapalıyken dışa aktarma doğrudan kararlı libx264 yazılım kodlayıcı ile yapılır. Açıldığında önce donanım (MediaCodec) denenir, hata olursa otomatik libx264 yedeğine geçilir.'
                    : 'When off, exports use the reliable libx264 software encoder directly. When on, Android MediaCodec hardware encoding is tried first with automatic libx264 fallback.'}
                </p>
              </div>
              <span
                className="morph-switch shrink-0"
                data-checked={prefs.veHardwareEncodeEnabled ? 'true' : 'false'}
              >
                <span className="morph-switch-thumb" />
              </span>
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(prefs.expVeSmartInspectorPreview)}
              data-active={prefs.expVeSmartInspectorPreview ? 'true' : 'false'}
              onClick={() =>
                onChangePrefs((prev) => {
                  const next = !prev.expVeSmartInspectorPreview;
                  return {
                    ...prev,
                    veSmartInspectorPreview: next,
                    expVeSmartInspectorPreview: next,
                  };
                })
              }
              className="morph-setting-row flex min-h-[58px] w-full items-center justify-between gap-3 px-3.5 py-3 text-left"
            >
              <div className="min-w-0 flex-1">
                <p className="break-normal text-xs font-bold leading-snug text-[var(--ink)]">
                  {isTr ? 'Akıllı Panel Önizleme Yüksekliği' : 'Smart Panel Preview Height'}
                </p>
                <p className="mt-0.5 break-normal text-[11px] leading-snug text-[var(--muted)]">
                  {isTr
                    ? 'Alt araç paneli açıldığında video önizlemesi varsayılandan küçükse mevcut boyutu korur, büyükse varsayılan yüksekliğe çeker.'
                    : 'Keeps a smaller preview height when opening bottom Video Editor panels, and shrinks down to default if larger.'}
                </p>
              </div>
              <span
                className="morph-switch shrink-0"
                data-checked={prefs.expVeSmartInspectorPreview ? 'true' : 'false'}
              >
                <span className="morph-switch-thumb" />
              </span>
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={Boolean(prefs.videoEditorHideNavBar)}
              data-active={prefs.videoEditorHideNavBar ? 'true' : 'false'}
              onClick={() =>
                onChangePrefs((prev) => ({
                  ...prev,
                  videoEditorHideNavBar: !prev.videoEditorHideNavBar,
                }))
              }
              className="morph-setting-row flex min-h-[58px] w-full items-center justify-between gap-3 px-3.5 py-3 text-left"
            >
              <div className="min-w-0 flex-1">
                <p className="break-normal text-xs font-bold leading-snug text-[var(--ink)]">
                  {isTr ? 'Alt Sistem Çubuğunu Gizle' : 'Hide Bottom System Bar'}
                </p>
                <p className="mt-0.5 break-normal text-[11px] leading-snug text-[var(--muted)]">
                  {isTr
                    ? 'Video düzenleyici açıkken Android alt gezinme çizgisini gizler; kapalıyken varsayılan olarak görünür kalır.'
                    : 'Hides the Android bottom gesture bar while Video Editor is open; stays visible by default when off.'}
                </p>
              </div>
              <span
                className="morph-switch shrink-0"
                data-checked={prefs.videoEditorHideNavBar ? 'true' : 'false'}
              >
                <span className="morph-switch-thumb" />
              </span>
            </button>
          </div>
        </div>
      </SettingsAccordionCard>

      {/* 1.5. TIMELINE (Audio-Video Layout, Audio Waveform Style & Compact Density) */}
      <SettingsAccordionCard
        settingId="studio-timeline"
        forceOpenSignal={forceOpenSignals['studio-timeline'] || 0}
        icon={<Rows3 className="h-4.5 w-4.5" />}
        title={isTr ? 'Zaman Çizelgesi' : 'Timeline'}
        subtitle={
          isTr
            ? 'Ses-video düzeni, dalga formu görünümü ve kompakt şeritler'
            : 'Audio-video layout, waveform style & compact track density'
        }
        badge={timelineBadge}
        defaultOpen={false}
      >
        <div className="divide-y divide-[var(--line)]/55 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
          {/* 1) Timeline Video-Audio Layout */}
          <div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(prefs.expTimelineAudioLayoutEnabled)}
              data-active={prefs.expTimelineAudioLayoutEnabled ? 'true' : 'false'}
              onClick={() =>
                onChangePrefs((p) => {
                  const next = !p.expTimelineAudioLayoutEnabled;
                  return {
                    ...p,
                    timelineAudioLayoutEnabled: next,
                    expTimelineAudioLayoutEnabled: next,
                  };
                })
              }
              className="morph-setting-row flex min-h-[60px] w-full items-center justify-between gap-3 px-3.5 py-3 text-left"
            >
              <div className="flex min-w-0 flex-1 items-start gap-2.5">
                <span
                  className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                    prefs.expTimelineAudioLayoutEnabled
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'bg-[var(--surface)] text-[var(--muted)]'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0">
                  <p className="break-normal text-xs font-bold leading-snug text-[var(--ink)]">
                    {isTr ? 'Zaman Çizelgesi Ses-Video Düzeni' : 'Timeline Video-Audio Layout'}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug text-[var(--muted)]">
                    {isTr
                      ? 'Bağlı sesler için Klasik, Eşleşik veya Bitişik düzenlerini Gizli Öğeler (^) menüsüne ekler.'
                      : 'Adds Classic, Paired, and Docked attached-audio layouts into Hidden Tools (^).'}
                  </p>
                </div>
              </div>
              <span
                className="morph-switch shrink-0"
                data-checked={prefs.expTimelineAudioLayoutEnabled ? 'true' : 'false'}
              >
                <span className="morph-switch-thumb" />
              </span>
            </button>

            {prefs.expTimelineAudioLayoutEnabled && (
              <div className="border-t border-[var(--line)]/45 bg-[var(--paper)]/45 px-3.5 py-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
                  <span className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--ink)]">
                    <Layers className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                    <span className="break-normal">
                      {isTr ? 'Ses-Video Düzeni' : 'Video-Audio Layout'}
                    </span>
                  </span>
                  <span className="text-[10px] font-medium text-[var(--muted)]">
                    {isTr ? 'Gizli Öğeler (^) içinde' : 'Inside Hidden Tools (^)'}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-1.5 min-[420px]:grid-cols-3">
                  {EXP_TIMELINE_AUDIO_LAYOUTS.map((opt) => {
                    const isSel = activeTimelineAudioLayout === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={isSel}
                        onClick={() =>
                          onChangePrefs((p) => ({
                            ...p,
                            timelineAudioLayoutEnabled: true,
                            expTimelineAudioLayoutEnabled: true,
                            timelineAudioLayoutMode: opt.id,
                            expTimelineAudioLayoutMode: opt.id,
                          }))
                        }
                        className={`flex min-h-[78px] min-w-0 flex-col items-center justify-between rounded-xl border px-2 py-2 text-center transition active:scale-[0.99] ${
                          isSel
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)] shadow-sm'
                            : 'border-[var(--line)] bg-[var(--inset)] text-[var(--ink)] hover:border-[var(--accent)]/40'
                        }`}
                      >
                        <span
                          className={`flex h-7 w-9 shrink-0 items-center justify-center rounded-lg border ${
                            isSel
                              ? 'border-[var(--accent)]/45 bg-[var(--surface)]'
                              : 'border-[var(--line)] bg-[var(--paper)]/75'
                          }`}
                        >
                          <TimelineAudioLayoutIcon mode={opt.id} className="h-4.5 w-6" />
                        </span>
                        <div className="mt-1.5 w-full min-w-0">
                          <span className="block break-normal py-[1px] text-[11px] font-bold leading-snug">
                            {isTr ? opt.labelTr : opt.labelEn}
                          </span>
                          <span
                            className={`mt-0.5 block break-normal text-[9.5px] leading-snug ${
                              isSel ? 'text-[var(--ink)]/80' : 'text-[var(--muted)]'
                            }`}
                          >
                            {isTr ? opt.descTr : opt.descEn}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 2) Timeline Audio Waveform Style */}
          <div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(prefs.expTimelineWaveformStyleEnabled)}
              data-active={prefs.expTimelineWaveformStyleEnabled ? 'true' : 'false'}
              onClick={() =>
                onChangePrefs((p) => {
                  const next = !p.expTimelineWaveformStyleEnabled;
                  return {
                    ...p,
                    timelineWaveformStyleEnabled: next,
                    expTimelineWaveformStyleEnabled: next,
                  };
                })
              }
              className="morph-setting-row flex min-h-[60px] w-full items-center justify-between gap-3 px-3.5 py-3 text-left"
            >
              <div className="flex min-w-0 flex-1 items-start gap-2.5">
                <span
                  className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                    prefs.expTimelineWaveformStyleEnabled
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'bg-[var(--surface)] text-[var(--muted)]'
                  }`}
                >
                  <Activity className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0">
                  <p className="break-normal text-xs font-bold leading-snug text-[var(--ink)]">
                    {isTr ? 'Zaman Çizelgesi Ses Dalga Formu' : 'Timeline Audio Waveform Style'}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug text-[var(--muted)]">
                    {isTr
                      ? 'Ses şeritleri için yüksek çözünürlüklü dalga formu stilinden birini seçip canlı değiştir.'
                      : 'Choose a high-res audio waveform style for timeline strips and switch it live.'}
                  </p>
                </div>
              </div>
              <span
                className="morph-switch shrink-0"
                data-checked={prefs.expTimelineWaveformStyleEnabled ? 'true' : 'false'}
              >
                <span className="morph-switch-thumb" />
              </span>
            </button>

            {prefs.expTimelineWaveformStyleEnabled && (
              <div className="border-t border-[var(--line)]/45 bg-[var(--paper)]/45 px-3.5 py-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--ink)]">
                    <Activity className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                    {isTr ? 'Ses Dalga Formu' : 'Audio Waveform'}
                  </span>
                  <span className="text-[10px] font-medium text-[var(--muted)]">
                    {isTr ? 'Gizli Öğeler (^) içinde' : 'Inside Hidden Tools (^)'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {EXP_TIMELINE_WAVEFORM_STYLES.map((opt) => {
                    const isSel = activeTimelineWaveformStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={isSel}
                        onClick={() =>
                          onChangePrefs((p) => ({
                            ...p,
                            timelineWaveformStyleEnabled: true,
                            expTimelineWaveformStyleEnabled: true,
                            timelineWaveformStyle: opt.id,
                            expTimelineWaveformStyle: opt.id,
                          }))
                        }
                        className={`flex min-h-[76px] flex-col items-start justify-between rounded-xl border px-2.5 py-2 text-left transition active:scale-[0.99] ${
                          isSel
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)] shadow-sm'
                            : 'border-[var(--line)] bg-[var(--inset)] text-[var(--ink)] hover:border-[var(--accent)]/40'
                        }`}
                      >
                        <div
                          className={`flex w-full items-center justify-center rounded-lg border px-1.5 py-1.5 ${opt.previewSurfaceCls}`}
                        >
                          <TimelineWaveformPreviewIcon style={opt.id} className="h-6 w-full" />
                        </div>
                        <div className="mt-1.5 w-full min-w-0">
                          <span className="block truncate break-normal py-[1px] text-[11px] font-bold leading-snug">
                            {isTr ? opt.labelTr : opt.labelEn}
                          </span>
                          <span
                            className={`mt-0.5 block text-[9.5px] leading-snug ${
                              isSel ? 'text-[var(--ink)]/80' : 'text-[var(--muted)]'
                            }`}
                          >
                            {isTr ? opt.descTr : opt.descEn}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 3) Compact Timeline Density */}
          <div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(prefs.studioCompactTimeline)}
              data-active={prefs.studioCompactTimeline ? 'true' : 'false'}
              onClick={() =>
                onChangePrefs((p) => ({
                  ...p,
                  studioCompactTimeline: !p.studioCompactTimeline,
                }))
              }
              className="morph-setting-row flex min-h-[60px] w-full items-center justify-between gap-3 px-3.5 py-3 text-left"
            >
              <div className="flex min-w-0 flex-1 items-start gap-2.5">
                <span
                  className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                    prefs.studioCompactTimeline
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'bg-[var(--surface)] text-[var(--muted)]'
                  }`}
                >
                  <Rows3 className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0">
                  <p className="break-normal text-xs font-bold leading-snug text-[var(--ink)]">
                    {isTr ? 'Kompakt Zaman Çizelgesi' : 'Compact Timeline View'}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug text-[var(--muted)]">
                    {isTr
                      ? 'Video, ses, metin ve efekt şeritlerini daha ince göstererek tek ekranda daha fazla katman sığdırır.'
                      : 'Uses slimmer video, audio, text, and FX lanes so more tracks fit on screen at once.'}
                  </p>
                </div>
              </div>
              <span
                className="morph-switch shrink-0"
                data-checked={prefs.studioCompactTimeline ? 'true' : 'false'}
              >
                <span className="morph-switch-thumb" />
              </span>
            </button>
          </div>
        </div>
      </SettingsAccordionCard>

      {/* 2. AUDIO STUDIO DEFAULTS */}
      <SettingsAccordionCard
        settingId="studio-audio"
        forceOpenSignal={forceOpenSignals['studio-audio'] || 0}
        icon={<Sliders className="h-4.5 w-4.5" />}
        title={isTr ? 'Ses Stüdyosu' : 'Audio Studio'}
        subtitle={
          isTr
            ? '10-bant EQ, ses dengeleme, kompresör ve sessizlik eşiği'
            : '10-band EQ, normalize, compressor & silence threshold'
        }
        badge={audioBadge}
        defaultOpen={false}
      >
        <div className="space-y-3">
          {/* Default 10-Band EQ Preset Unified Track */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-[var(--ink)]">
                {isTr ? 'Varsayılan 10-Bant EQ Profili' : 'Default 10-Band EQ Preset'}
              </span>
              <span className="text-[10.5px] font-bold text-[var(--accent-text)]">
                {isTr ? activeEqPreset.labelTr : activeEqPreset.labelEn}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--line)] bg-[var(--paper)]/75 p-1 sm:grid-cols-3">
              {Object.entries(EQ_PRESETS).map(([k, preset]) => {
                const active = (prefs.proAudioDefaultEq || 'flat') === k;
                return (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangePrefs((p) => ({...p, proAudioDefaultEq: k}))}
                    className={`min-h-[36px] rounded-lg border px-2 text-[11px] font-bold whitespace-nowrap break-normal transition-all active:scale-[0.97] ${
                      active
                        ? 'border-[var(--accent)]/60 bg-[var(--surface)] text-[var(--accent-text)] shadow-sm'
                        : 'border-[var(--line)]/60 bg-[var(--surface)]/35 text-[var(--muted)] hover:border-[var(--accent)]/40 hover:text-[var(--ink)]'
                    }`}
                  >
                    {isTr ? preset.labelTr : preset.labelEn}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sana Özel Audio Studio Default Effect Processing Queue — Unified Hairline List */}
          <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--line)]/70 px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-[var(--ink)]">
                  {isTr ? 'Varsayılan Efekt İşleme Kuyruğu' : 'Default Effect Processing Queue'}
                </p>
                <p className="mt-0.5 text-[10.5px] text-[var(--muted)]">
                  {isTr
                    ? 'Ses Stüdyosu açıldığında otomatik yüklenen efekt zinciri'
                    : 'Effect chain pre-loaded automatically when Audio Studio opens'}
                </p>
              </div>
              {defaultFxQueue.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChangePrefs((p) => ({...p, proAudioEffectQueue: []}))}
                  className="min-h-[36px] shrink-0 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[10.5px] font-bold text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)]"
                >
                  {isTr ? 'Temizle' : 'Clear'}
                </button>
              )}
            </div>

            <div className="divide-y divide-[var(--line)]/55">
              {AUDIO_EFFECT_MODELS.map((model) => {
                const qIdx = defaultFxQueue.indexOf(model.id);
                const selected = qIdx !== -1;
                return (
                  <button
                    key={model.id}
                    type="button"
                    aria-pressed={selected}
                    data-active={selected ? 'true' : 'false'}
                    onClick={() =>
                      onChangePrefs((p) => {
                        const cur = p.proAudioEffectQueue ?? [];
                        const next = cur.includes(model.id)
                          ? cur.filter((x) => x !== model.id)
                          : [...cur, model.id];
                        return {...p, proAudioEffectQueue: next};
                      })
                    }
                    className="morph-setting-row flex min-h-[50px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                          selected
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'bg-[var(--surface)] text-[var(--muted)]'
                        }`}
                      >
                        <Music className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="break-normal text-[11.5px] font-bold leading-snug text-[var(--ink)]">
                          {isTr ? model.labelTr : model.labelEn}
                        </p>
                        <p className="mt-0.5 text-[10.5px] leading-snug text-[var(--muted)]">
                          {isTr ? model.shortDescTr : model.shortDescEn}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`font-mono-num flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] text-[10px] font-extrabold ${
                        selected
                          ? 'morph-accent-solid shadow-sm'
                          : 'border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
                      }`}
                    >
                      {selected ? qIdx + 1 : '+'}
                    </span>
                  </button>
                );
              })}
            </div>

            {defaultFxQueue.length > 1 && (
              <div className="divide-y divide-[var(--line)]/55 border-t border-[var(--line)]/70 bg-[var(--paper)]/55">
                {defaultFxQueue.map((id, idx) => {
                  const meta = getAudioEffectModel(id);
                  return (
                    <div key={id} className="flex items-center justify-between gap-2 px-3.5 py-2">
                      <div className="flex min-w-0 items-center gap-2 text-xs">
                        <span className="font-mono-num shrink-0 font-extrabold text-[var(--accent-text)]">
                          #{idx + 1}
                        </span>
                        <span className="break-normal font-semibold leading-snug text-[var(--ink)]">
                          {isTr ? meta.labelTr : meta.labelEn}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() =>
                            onChangePrefs((p) => {
                              const cur = [...(p.proAudioEffectQueue ?? [])];
                              if (idx <= 0) return p;
                              [cur[idx - 1], cur[idx]] = [cur[idx], cur[idx - 1]];
                              return {...p, proAudioEffectQueue: cur};
                            })
                          }
                          aria-label={isTr ? 'Yukarı taşı' : 'Move up'}
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === defaultFxQueue.length - 1}
                          onClick={() =>
                            onChangePrefs((p) => {
                              const cur = [...(p.proAudioEffectQueue ?? [])];
                              if (idx >= cur.length - 1) return p;
                              [cur[idx], cur[idx + 1]] = [cur[idx + 1], cur[idx]];
                              return {...p, proAudioEffectQueue: cur};
                            })
                          }
                          aria-label={isTr ? 'Aşağı taşı' : 'Move down'}
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="divide-y divide-[var(--line)]/55 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
            <ToggleRow
              icon={<Volume2 className="h-3.5 w-3.5" />}
              title={isTr ? 'Ses Dengeleme (-1 dB Normalize) Varsayılan Açık' : 'Peak Normalize (-1 dB) On by Default'}
              desc={isTr ? 'Dışa aktarılan sesleri otomatik olarak dengeli ses düzeyine çıkarır' : 'Automatically normalize rendered audio peak loudness'}
              checked={prefs.proAudioNormalizeDefault !== false}
              onToggle={() =>
                onChangePrefs((p) => ({...p, proAudioNormalizeDefault: p.proAudioNormalizeDefault === false}))
              }
            />
            <ToggleRow
              icon={<Sliders className="h-3.5 w-3.5" />}
              title={isTr ? 'Dinamik Kompresör Varsayılan Açık' : 'Dynamics Compressor On by Default'}
              desc={isTr ? 'Konuşma ve vokal kayıtlarında ani ses patlamalarını dengeler' : 'Even out loud/quiet dynamics automatically'}
              checked={Boolean(prefs.proAudioCompressorDefault)}
              onToggle={() =>
                onChangePrefs((p) => ({...p, proAudioCompressorDefault: !p.proAudioCompressorDefault}))
              }
            />
          </div>

          <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3.5">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--ink)]">
                {isTr ? 'Sessizlik Temizleyici Eşiği' : 'Auto-Silence Threshold'}
              </span>
              <span className="font-mono-num text-[11px] font-bold text-[var(--accent-text)]">
                {silenceDb} dB
              </span>
            </div>
            <input
              type="range"
              min={-55}
              max={-18}
              step={1}
              value={silenceDb}
              aria-label={isTr ? 'Sessizlik Temizleyici Eşiği' : 'Auto-Silence Threshold'}
              onChange={(e) =>
                onChangePrefs((p) => ({...p, proAudioSilenceThresholdDb: Number(e.target.value)}))
              }
              style={{'--slider-pct': `${silencePct}%`} as React.CSSProperties}
              className="morph-slider"
            />
            <div className="mt-2 flex items-center justify-between font-mono-num text-[10px] font-semibold text-[var(--muted)]">
              <span>-55 dB</span>
              <span>-36 dB</span>
              <span>-18 dB</span>
            </div>
          </div>
        </div>
      </SettingsAccordionCard>

      {/* 3. IMAGE STUDIO DEFAULTS */}
      <SettingsAccordionCard
        settingId="studio-image"
        forceOpenSignal={forceOpenSignals['studio-image'] || 0}
        icon={<ImageIcon className="h-4.5 w-4.5" />}
        title={isTr ? 'Görsel Stüdyosu' : 'Image Studio'}
        subtitle={
          isTr
            ? 'Format, hedef boyut (KB), kalite ve arka plan toleransı'
            : 'Format, target KB, quality & background tolerance'
        }
        badge={imageBadge}
        defaultOpen={false}
      >
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
              <p className="mb-2 text-[11px] font-bold text-[var(--ink)]">
                {isTr ? 'Canlı Kıyaslama Çıktı Formatı' : 'Default Compare Format'}
              </p>
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--line)] bg-[var(--paper)]/75 p-1 sm:grid-cols-4">
                {(['webp', 'jpeg', 'avif', 'png'] as const).map((fmt) => {
                  const active = (prefs.proImageDefaultFormat || 'webp') === fmt;
                  return (
                    <button
                      key={fmt}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChangePrefs((p) => ({...p, proImageDefaultFormat: fmt}))}
                      className={`min-h-[38px] min-w-0 rounded-lg border px-1.5 text-[11px] font-bold uppercase whitespace-nowrap break-normal transition-all active:scale-[0.97] ${
                        active
                          ? 'border-[var(--accent)]/60 bg-[var(--surface)] text-[var(--accent-text)] shadow-sm'
                          : 'border-[var(--line)]/60 bg-[var(--surface)]/35 text-[var(--muted)] hover:border-[var(--accent)]/40 hover:text-[var(--ink)]'
                      }`}
                    >
                      {fmt}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
              <p className="mb-2 text-[11px] font-bold text-[var(--ink)]">
                {isTr ? 'Varsayılan Hedef Sıkıştırma' : 'Default Target Size'}
              </p>
              <div className="flex flex-wrap gap-1 rounded-xl border border-[var(--line)] bg-[var(--paper)]/75 p-1">
                {[150, 300, 500, 1024, 2048].map((kb) => {
                  const active = (prefs.proImageDefaultTargetKb ?? 500) === kb;
                  return (
                    <button
                      key={kb}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChangePrefs((p) => ({...p, proImageDefaultTargetKb: kb}))}
                      className={`min-h-[40px] min-w-[58px] flex-1 rounded-lg border px-1.5 font-mono-num text-[10.5px] font-bold whitespace-nowrap break-normal transition-all active:scale-[0.97] ${
                        active
                          ? 'border-[var(--accent)]/60 bg-[var(--surface)] text-[var(--accent-text)] shadow-sm'
                          : 'border-[var(--line)]/60 bg-[var(--surface)]/35 text-[var(--muted)] hover:border-[var(--accent)]/40 hover:text-[var(--ink)]'
                      }`}
                    >
                      {kb >= 1024 ? `${kb / 1024}MB` : `${kb}KB`}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--line)]/55 sm:grid-cols-2">
            <div className="bg-[var(--inset)] p-3.5">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--ink)]">
                  {isTr ? 'Varsayılan Kalite' : 'Default Quality'}
                </span>
                <span className="font-mono-num text-[11px] font-bold text-[var(--accent-text)]">
                  %{imgQuality}
                </span>
              </div>
              <input
                type="range"
                min={25}
                max={100}
                value={imgQuality}
                aria-label={isTr ? 'Varsayılan Kalite' : 'Default Quality'}
                onChange={(e) =>
                  onChangePrefs((p) => ({...p, proImageDefaultQuality: Number(e.target.value)}))
                }
                style={{'--slider-pct': `${imgQualityPct}%`} as React.CSSProperties}
                className="morph-slider"
              />
              <div className="mt-2 flex items-center justify-between font-mono-num text-[10px] font-semibold text-[var(--muted)]">
                <span>%25</span>
                <span>%75</span>
                <span>%100</span>
              </div>
            </div>

            <div className="bg-[var(--inset)] p-3.5">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--ink)]">
                  {isTr ? 'Arka Plan Silme Toleransı' : 'BG Remover Tolerance'}
                </span>
                <span className="font-mono-num text-[11px] font-bold text-[var(--accent-text)]">
                  {bgTol}
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={80}
                value={bgTol}
                aria-label={isTr ? 'Arka Plan Silme Toleransı' : 'BG Remover Tolerance'}
                onChange={(e) =>
                  onChangePrefs((p) => ({...p, proImageBgTolerance: Number(e.target.value)}))
                }
                style={{'--slider-pct': `${bgTolPct}%`} as React.CSSProperties}
                className="morph-slider"
              />
              <div className="mt-2 flex items-center justify-between font-mono-num text-[10px] font-semibold text-[var(--muted)]">
                <span>10</span>
                <span>45</span>
                <span>80</span>
              </div>
            </div>
          </div>
        </div>
      </SettingsAccordionCard>

      {/* 4. PINNED TOOLS & SAVED PIPELINES MANAGER */}
      <SettingsAccordionCard
        settingId="studio-workflow"
        forceOpenSignal={forceOpenSignals['studio-workflow'] || 0}
        icon={<Pin className="h-4.5 w-4.5" />}
        title={isTr ? 'Kısayollar & Tarifler' : 'Shortcuts & Recipes'}
        subtitle={
          isTr
            ? 'Sabitlenen kısayollar ve kayıtlı otomasyon tarifleri'
            : 'Pinned shortcuts and saved automation recipes'
        }
        badge={workflowBadge}
        defaultOpen={false}
      >
        <div className="space-y-3">
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-[var(--ink)]">
                {isTr ? 'Stüdyo’da Sabitlenen Kısayollar' : 'Pinned Studio Shortcuts'}
              </span>
              <span className="font-mono-num text-[10.5px] font-bold text-[var(--accent-text)]">
                {pinned.length}/{PINNABLE_CATALOG.length}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {PINNABLE_CATALOG.map((item) => {
                const isPinned = pinned.some((p) => p.id === item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={isPinned}
                    onClick={() => {
                      const next = togglePinnedTool(item);
                      setPinned(next);
                      onPinnedChanged?.();
                    }}
                    className={`flex min-h-[38px] items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-bold transition-colors active:scale-[0.98] ${
                      isPinned
                        ? 'border-[var(--accent)]/60 bg-[var(--accent-soft)] text-[var(--ink)]'
                        : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    <span
                      className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[4px] border transition-colors ${
                        isPinned
                          ? 'border-[var(--accent-btn-start,var(--accent))] bg-[var(--accent-btn-start,var(--accent))] text-[var(--accent-single-ink)]'
                          : 'border-[var(--line)] bg-[var(--inset)]'
                      }`}
                    >
                      {isPinned && <Check className="h-2.5 w-2.5 stroke-[2.75]" />}
                    </span>
                    <span className="whitespace-nowrap break-normal">{isTr ? item.labelTr : item.labelEn}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--line)]/70 px-3.5 py-2.5">
              <span className="font-mono-num text-[11px] font-bold text-[var(--ink)]">
                {isTr ? `Kayıtlı Otomasyon Tarifleri (${pipelines.length})` : `Saved Automation Pipelines (${pipelines.length})`}
              </span>
              <button
                type="button"
                onClick={() => {
                  savePipelines(DEFAULT_PIPELINES);
                  setPipelines(DEFAULT_PIPELINES);
                  onShowToast?.(isTr ? 'Varsayılan tarifler geri yüklendi.' : 'Default pipelines restored.');
                }}
                className="min-h-[36px] rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[10.5px] font-bold text-[var(--accent-text)] transition-colors hover:border-[var(--accent)]"
              >
                {isTr ? 'Varsayılanları Yükle' : 'Restore Defaults'}
              </button>
            </div>
            <div className="divide-y divide-[var(--line)]/55">
              {pipelines.map((pipe) => (
                <div
                  key={pipe.id}
                  className="flex items-center justify-between gap-2.5 px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                      <Workflow className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="break-normal text-xs font-bold leading-snug text-[var(--ink)]">{pipe.name}</p>
                      <p className="mt-0.5 text-[10.5px] leading-snug text-[var(--muted)]">{pipe.description}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = pipelines.filter((x) => x.id !== pipe.id);
                      const safe = next.length > 0 ? next : DEFAULT_PIPELINES;
                      savePipelines(safe);
                      setPipelines(safe);
                    }}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] transition-colors hover:border-[var(--danger)] hover:text-[var(--danger)]"
                    aria-label={isTr ? `${pipe.name} tarifini sil` : `Delete ${pipe.name} pipeline`}
                    title={isTr ? 'Tarifi Sil' : 'Delete Pipeline'}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </SettingsAccordionCard>
    </div>
  );
};
