import React, {useRef, useState} from 'react';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Columns2,
  Download,
  Eye,
  EyeOff,
  FileText,
  Film,
  FolderArchive,
  FolderOpen,
  Image as ImageIcon,
  MoreHorizontal,
  Music,
  Pin,
  Plus,
  QrCode,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Workflow,
  X,
} from 'lucide-react';
import {Lang, t} from '../data/i18n';
import {PickedFile, formatBytes} from '../data/models';
import {fileExtLower, isRichDocumentExt} from '../engine/previewParsers';
import {QuickToolEntry} from '../engine/workspaceProStore';
import {FileThumb} from './FileThumb';
import {LongPressTruncatedText} from './LongPressFullName';
import {DEFAULT_PRO_SUITES_ORDER, ProSuiteId} from './SettingsProTab';

interface StudioScreenProps {
  files: PickedFile[];
  exportCount: number;
  lang: Lang;
  simpleMode?: boolean;
  onAddFiles: (files: FileList | File[]) => void;
  onRemoveFile: (id: string) => void;
  onMoveFile: (index: number, delta: -1 | 1) => void;
  onClearFiles: () => void;
  onOpenConvert: () => void;
  onOpenTools: () => void;
  onOpenFileActions: () => void;
  onOpenLinkDownload: () => void;
  onOpenLibrary: () => void;
  onPreviewFile?: (file: PickedFile) => void;
  pinnedTools?: QuickToolEntry[];
  recentTools?: QuickToolEntry[];
  onQuickLaunchTool?: (toolEntryId: string) => void;
  onOpenProSuite?: (suite: 'audio_studio' | 'image_pro' | 'pdf_organize' | 'pdf_sign' | 'archive' | 'pipeline' | 'qr_studio') => void;
  showSuitesBar?: boolean;
  suitesOrder?: ProSuiteId[];
  hiddenSuites?: string[];
  showPinnedStrip?: boolean;
  showWorkspaceLabel?: boolean;
  showHeroTitle?: boolean;
  showHeroSubtitle?: boolean;
  onHideSuitesBar?: () => void;
  onHidePinnedStrip?: () => void;
  /* Roadmap Stage 2 #17: Optional backward-compatible Quick Discovery dismissal controls */
  studioDiscoveryDismissed?: boolean;
  onDismissDiscovery?: () => void;
}

const STUDIO_DISCOVERY_STORAGE_KEY = 'morph_studio_discovery_dismissed_v1';

function readPersistedDiscoveryDismissed(): boolean {
  try {
    if (window.localStorage.getItem(STUDIO_DISCOVERY_STORAGE_KEY) === '1') return true;
    const raw = window.localStorage.getItem('morph_studio_prefs_v1');
    if (raw) {
      const parsed = JSON.parse(raw) as {studioDiscoveryDismissed?: boolean};
      if (parsed?.studioDiscoveryDismissed) return true;
    }
  } catch {
    // Ignore storage failures
  }
  return false;
}

export const StudioScreen: React.FC<StudioScreenProps> = ({
  files,
  exportCount,
  lang,
  simpleMode = false,
  onAddFiles,
  onRemoveFile,
  onMoveFile,
  onClearFiles,
  onOpenConvert,
  onOpenTools,
  onOpenFileActions,
  onOpenLinkDownload,
  onOpenLibrary,
  onPreviewFile,
  pinnedTools = [],
  recentTools = [],
  onQuickLaunchTool,
  onOpenProSuite,
  showSuitesBar = true,
  suitesOrder = DEFAULT_PRO_SUITES_ORDER,
  hiddenSuites = [],
  showPinnedStrip = true,
  showWorkspaceLabel = true,
  showHeroTitle = true,
  showHeroSubtitle = true,
  onHideSuitesBar,
  onHidePinnedStrip,
  studioDiscoveryDismissed,
  onDismissDiscovery,
}) => {
  const docInputRef = useRef<HTMLInputElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const dragDepthRef = useRef(0);
  /* Roadmap Stage 2 #17: Dismissible Quick Discovery state respecting prop + persisted prefs */
  const [localDiscoveryDismissed, setLocalDiscoveryDismissed] = useState<boolean>(() =>
    readPersistedDiscoveryDismissed()
  );
  const isDiscoveryDismissed = Boolean(studioDiscoveryDismissed) || localDiscoveryDismissed;

  const handleDismissDiscovery = () => {
    setLocalDiscoveryDismissed(true);
    try {
      window.localStorage.setItem(STUDIO_DISCOVERY_STORAGE_KEY, '1');
      const raw = window.localStorage.getItem('morph_studio_prefs_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        if (parsed && typeof parsed === 'object') {
          parsed.studioDiscoveryDismissed = true;
          window.localStorage.setItem('morph_studio_prefs_v1', JSON.stringify(parsed));
        }
      }
    } catch {
      // Ignore storage failures
    }
    onDismissDiscovery?.();
  };

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current += 1;
    setDragging(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!dragging) setDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setDragging(false);
    if (e.dataTransfer.files?.length) {
      onAddFiles(e.dataTransfer.files);
    }
  };

  if (simpleMode) {
    return (
      <div className="mx-auto w-full max-w-lg px-4 pb-36 pt-7 sm:px-6 lg:pb-12 lg:pt-12 [@media(max-height:500px)]:pb-[calc(5.5rem+var(--morph-safe-bottom,0px))]">
        <input
          ref={docInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) onAddFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={mediaInputRef}
          type="file"
          multiple
          accept="image/*,video/*,audio/*"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) onAddFiles(e.target.files);
            e.target.value = '';
          }}
        />

        <h1 className="text-2xl font-extrabold tracking-tight text-[var(--ink)] sm:text-3xl">
          {files.length === 0
            ? lang === 'tr'
              ? 'Ne yapmak istersin?'
              : 'What would you like to do?'
            : `${files.length} ${t('FilesReady', lang)}`}
        </h1>

        <div className="mt-5 space-y-3.5">
          {/* Roadmap Stage 4 #4: Standardized card radius (rounded-2xl) */}
          <section
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`w-full rounded-2xl border bg-[var(--surface)] p-5 transition-colors ${
              dragging ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/30' : 'border-[var(--line)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-base font-bold text-[var(--ink)]">
                {files.length === 0
                  ? lang === 'tr'
                    ? 'Dosya Dönüştür & Düzenle'
                    : 'Convert & Edit Files'
                  : lang === 'tr'
                    ? 'Seçili Dosyalar'
                    : 'Selected Files'}
              </p>
              {files.length > 0 && (
                <button
                  type="button"
                  onClick={onClearFiles}
                  className="inline-flex min-h-[36px] items-center rounded-xl border border-[var(--danger)]/35 bg-[var(--danger)]/[0.06] px-2.5 text-xs font-semibold text-[var(--danger)] transition-colors hover:border-[var(--danger)]/60 hover:bg-[var(--danger)]/12"
                >
                  {t('Clear', lang)}
                </button>
              )}
            </div>

            {files.length === 0 && (
              <p className="mt-1 text-xs text-[var(--muted)]">
                {lang === 'tr' ? 'Fotoğraf, PDF, video, ses veya belge seç.' : 'Choose photos, PDFs, videos, audio, or docs.'}
              </p>
            )}

            <div className="mt-4 flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => docInputRef.current?.click()}
                className="morph-accent-btn flex min-h-[54px] flex-1 items-center justify-center gap-2 rounded-2xl px-5 text-sm font-bold shadow-sm transition-transform active:scale-[0.98]"
              >
                <Plus className="h-5 w-5 shrink-0" />
                <span>{files.length === 0 ? t('ChooseFiles', lang) : t('AddFiles', lang)}</span>
              </button>
              <button
                type="button"
                onClick={() => mediaInputRef.current?.click()}
                title={lang === 'tr' ? 'Galeri' : t('Photos', lang)}
                aria-label={lang === 'tr' ? 'Galeri' : t('Photos', lang)}
                className="flex h-[54px] w-[54px] shrink-0 items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--inset)] text-[var(--accent-text)] transition-colors hover:border-[var(--accent)]"
              >
                <ImageIcon className="h-5 w-5" />
              </button>
            </div>

            {files.length > 0 && (
              <>
                <div className="mt-4 max-h-60 divide-y divide-[var(--line)] overflow-y-auto rounded-2xl border border-[var(--line)] bg-[var(--inset)]/60">
                  {files.map((file) => (
                    <div key={file.id} className="flex items-center gap-3 px-3 py-2.5">
                      <FileThumb previewUrl={file.previewUrl} kind={file.kind} alt={file.name} sizeClass="h-10 w-10" />
                      <div className="min-w-0 flex-1">
                        <LongPressTruncatedText
                          as="p"
                          lang={lang}
                          text={file.name}
                          className="truncate text-sm font-semibold text-[var(--ink)]"
                        />
                        <p className="font-mono-num text-xs text-[var(--muted)]">{formatBytes(file.size)}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveFile(file.id)}
                        aria-label={t('Remove', lang)}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] transition-colors hover:border-[var(--danger)]/50 hover:bg-[var(--danger)]/12 hover:text-[var(--danger)]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={onOpenConvert}
                    className="morph-accent-btn flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl px-4 text-sm font-bold shadow-sm transition-transform active:scale-[0.98]"
                  >
                    <ArrowLeftRight className="h-4.5 w-4.5" />
                    <span>{t('Convert', lang)}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenTools}
                    className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-4 text-sm font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)] active:scale-[0.98]"
                  >
                    <SlidersHorizontal className="h-4.5 w-4.5 text-[var(--accent-text)]" />
                    <span>{t('Tools', lang)}</span>
                  </button>
                </div>
              </>
            )}
          </section>

          {/* Secondary Simple Card: Download from Link */}
          <button
            type="button"
            onClick={onOpenLinkDownload}
            className="flex min-h-[70px] w-full items-center gap-3.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-5 py-4 text-left transition-colors hover:border-[var(--accent)]"
          >
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
              <Download className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-[var(--ink)]">{t('DownloadLink', lang)}</p>
              <p className="text-xs text-[var(--muted)]">
                {lang === 'tr' ? 'Bağlantı yapıştır, video veya ses indir' : 'Paste a link to save video or audio'}
              </p>
            </div>
          </button>

          {/* Library Shortcut (only when files exist) */}
          {exportCount > 0 && (
            <button
              type="button"
              onClick={onOpenLibrary}
              className="flex min-h-[56px] w-full items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-5 py-3.5 text-left transition-colors hover:border-[var(--accent)]"
            >
              <FolderOpen className="h-5 w-5 shrink-0 text-[var(--accent-text)]" />
              <span className="flex-1 text-sm font-bold text-[var(--ink)]">
                {t('Library', lang)} ({exportCount})
              </span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pb-36 pt-5 sm:px-6 lg:pb-12 lg:pt-8 [@media(max-height:500px)]:pb-[calc(5.5rem+var(--morph-safe-bottom,0px))] [@media(max-height:500px)]:pt-3">
      {/* Hidden file pickers */}
      <input
        ref={docInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) onAddFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={mediaInputRef}
        type="file"
        multiple
        accept="image/*,video/*,audio/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) onAddFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Editorial Hero */}
      {(showWorkspaceLabel || showHeroTitle || showHeroSubtitle) && (
        <div className="mb-4 [@media(orientation:landscape)_and_(max-height:639px)]:pr-20 [@media(orientation:landscape)_and_(max-width:1023px)]:pr-20">
          {showWorkspaceLabel && (
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--accent-text)]">
              {t('Workspace', lang)}
            </p>
          )}
          {showHeroTitle && (
            <h1 className={`${showWorkspaceLabel ? 'mt-0.5' : ''} text-balance text-xl font-extrabold tracking-tight text-[var(--ink)] sm:text-2xl`}>
              {files.length === 0 ? t('HeroTitleEmpty', lang) : t('HeroTitleReady', lang)}
            </h1>
          )}
          {showHeroSubtitle && (
            <p className={`${showWorkspaceLabel || showHeroTitle ? 'mt-1' : ''} text-xs leading-snug text-[var(--muted)] sm:text-[13px]`}>
              {(() => {
                const raw = t('HeroSubtitle', lang);
                const parts = raw.split(/;\s*|\s*—\s*/);
                if (parts.length === 2) {
                  return (
                    <>
                      <span className="block sm:inline">{parts[0]}; </span>
                      <span className="block sm:inline">{parts[1]}</span>
                    </>
                  );
                }
                return raw;
              })()}
            </p>
          )}
        </div>
      )}

      {/* Pinned & Recent Tools + Pro Suites Strip (Item 24) */}
      {(() => {
        const suiteCatalog: Record<
          ProSuiteId,
          {id: ProSuiteId; icon: React.FC<{className?: string}>; tr: string; en: string; color: string}
        > = {
          audio_studio: {id: 'audio_studio', icon: Music, tr: 'Ses Stüdyosu', en: 'Audio Studio', color: 'text-[var(--accent-text)]'},
          image_pro: {id: 'image_pro', icon: Columns2, tr: 'Görsel Kıyasla & KB', en: 'Image Studio', color: 'text-[var(--accent-text)]'},
          pdf_organize: {id: 'pdf_organize', icon: FileText, tr: 'PDF Sayfa & İmza', en: 'PDF Studio', color: 'text-[var(--accent-text)]'},
          archive: {id: 'archive', icon: FolderArchive, tr: 'Arşiv Gezgini', en: 'ZIP Explorer', color: 'text-[var(--accent-text)]'},
          pipeline: {id: 'pipeline', icon: Workflow, tr: 'Tarif Zinciri', en: 'Pipelines', color: 'text-[var(--accent-text)]'},
          qr_studio: {id: 'qr_studio', icon: QrCode, tr: 'QR Stüdyo', en: 'QR Studio', color: 'text-[var(--accent-text)]'},
        };
        const orderedIds: ProSuiteId[] = [
          ...suitesOrder.filter((id): id is ProSuiteId => id in suiteCatalog),
          ...DEFAULT_PRO_SUITES_ORDER.filter((id) => !suitesOrder.includes(id)),
        ];
        const visibleSuites = orderedIds
          .filter((id) => !hiddenSuites.includes(id))
          .map((id) => suiteCatalog[id]);

        const renderSuites = Boolean(onOpenProSuite && showSuitesBar && visibleSuites.length > 0);
        const renderPinned = Boolean(
          showPinnedStrip && onQuickLaunchTool && (pinnedTools.length > 0 || recentTools.length > 0)
        );
        if (!renderSuites && !renderPinned) return null;

        const mergedPinned = [
          ...pinnedTools,
          ...recentTools.filter((r) => !pinnedTools.some((p) => p.id === r.id)),
        ].slice(0, 6);

        return (
          <div className="mb-4 space-y-3">
            {renderSuites && onOpenProSuite && (
              <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-bold tracking-tight text-[var(--muted)]">
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                    <span className="truncate break-normal">
                      {lang === 'tr' ? 'Stüdyo Araçları' : 'Studio Tools'}
                    </span>
                  </span>
                  {onHideSuitesBar && (
                    <button
                      type="button"
                      onClick={onHideSuitesBar}
                      title={lang === 'tr' ? 'Stüdyo araç çubuğunu gizle' : 'Hide studio tools bar'}
                      aria-label={lang === 'tr' ? 'Stüdyo araç çubuğunu gizle' : 'Hide studio tools bar'}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)] active:scale-95"
                    >
                      <EyeOff className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                {/* Roadmap Stage 2 #15: Replace whitespace-nowrap clipping with break-normal leading-tight on 2-col 361px grid */}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {visibleSuites.map((suite) => {
                    const Icon = suite.icon;
                    return (
                      <button
                        key={suite.id}
                        type="button"
                        onClick={() => onOpenProSuite(suite.id)}
                        className="flex min-h-[42px] min-w-0 items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)]/75 px-2 py-2 text-center text-[10.5px] font-bold leading-tight tracking-tight text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--surface)] active:scale-[0.98] sm:px-2.5 sm:text-xs"
                      >
                        <Icon className={`h-3.5 w-3.5 shrink-0 ${suite.color}`} />
                        <span className="break-normal leading-tight">{lang === 'tr' ? suite.tr : suite.en}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {renderPinned && onQuickLaunchTool && (
              <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-bold tracking-tight text-[var(--muted)]">
                    <Pin className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                    <span className="truncate break-normal">
                      {lang === 'tr' ? 'Sabitlenenler & Hızlı Erişim' : 'Pinned & Quick Access'}
                    </span>
                  </span>
                  {onHidePinnedStrip && (
                    <button
                      type="button"
                      onClick={onHidePinnedStrip}
                      title={lang === 'tr' ? 'Kısayol şeridini gizle' : 'Hide shortcuts strip'}
                      aria-label={lang === 'tr' ? 'Kısayol şeridini gizle' : 'Hide shortcuts strip'}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)] active:scale-95"
                    >
                      <EyeOff className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {mergedPinned.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => onQuickLaunchTool(entry.id)}
                      className="flex min-h-[40px] min-w-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2 py-1.5 text-center text-[11px] font-semibold leading-tight tracking-tight text-[var(--ink)]/90 transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)] active:scale-[0.98] sm:px-2.5 sm:text-[11.5px]"
                    >
                      <span className="break-normal leading-tight">
                        {lang === 'tr' ? entry.labelTr : entry.labelEn}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Unified Equal-Width Outer Cards Stack */}
      <div className="space-y-4">
        {/* Card 1: KAYNAK DOSYALAR */}
        <section
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`w-full rounded-2xl border bg-[var(--surface)] p-4 transition-colors ${
            dragging
              ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/30'
              : 'border-[var(--line)]'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--muted)]">
                {t('SourceFiles', lang)}
              </p>
              <h2 className="mt-1 text-base font-extrabold text-[var(--ink)]">
                {files.length === 0
                  ? t('DropPrompt', lang)
                  : `${files.length} ${t('FilesReady', lang)}`}
              </h2>
            </div>
            {files.length > 0 && (
              <button
                type="button"
                onClick={onClearFiles}
                className="flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--danger)]/35 bg-[var(--danger)]/[0.06] px-3 text-xs font-semibold text-[var(--danger)] transition-colors hover:border-[var(--danger)]/60 hover:bg-[var(--danger)]/12"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t('Clear', lang)}</span>
              </button>
            )}
          </div>

          <p className="mt-1.5 text-xs leading-relaxed text-[var(--muted)]">
            {files.length === 0 ? t('DropSub', lang) : t('PrivacyFootnote', lang)}
          </p>

          {/* Pickers — Wide Primary CTA + Clean Icon-Only Gallery Button */}
          <div className="mt-4 flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => docInputRef.current?.click()}
              className="morph-accent-btn flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl px-5 text-sm font-bold shadow-md transition-transform active:scale-[0.98]"
            >
              <Plus className="h-4.5 w-4.5 shrink-0" />
              <span>{files.length === 0 ? t('ChooseFiles', lang) : t('AddFiles', lang)}</span>
            </button>
            <button
              type="button"
              onClick={() => mediaInputRef.current?.click()}
              title={lang === 'tr' ? 'Galeri' : t('Photos', lang)}
              aria-label={lang === 'tr' ? 'Galeri' : t('Photos', lang)}
              className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--inset)] text-[var(--accent-text)] transition-colors hover:border-[var(--accent)] active:scale-[0.97]"
            >
              <ImageIcon className="h-5 w-5" />
            </button>
          </div>

          {/* Flat Divider File Queue (zero card-within-card clutter) */}
          {files.length > 0 && (
            <div className="mt-5">
              <div className="max-h-72 divide-y divide-[var(--line)] overflow-y-auto rounded-2xl border border-[var(--line)] bg-[var(--inset)]/70">
                {files.map((file, idx) => {
                  const ext = fileExtLower(file.name);
                  const canPreviewRow =
                    Boolean(onPreviewFile) &&
                    (file.kind === 'image' ||
                      file.kind === 'pdf' ||
                      file.kind === 'video' ||
                      file.kind === 'audio' ||
                      file.kind === 'archive' ||
                      file.kind === 'document' ||
                      isRichDocumentExt(ext));
                  return (
                    <div
                      key={file.id}
                      className={`flex px-3 py-2.5 ${
                        files.length > 1
                          ? 'flex-col gap-1.5 min-[420px]:flex-row min-[420px]:items-center min-[420px]:gap-2.5'
                          : 'items-center gap-2.5'
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <FileThumb previewUrl={file.previewUrl} kind={file.kind} alt={file.name} sizeClass="h-10 w-10" />
                        <div className="min-w-0 flex-1">
                          <LongPressTruncatedText
                            as="p"
                            lang={lang}
                            text={file.name}
                            className="truncate text-sm font-semibold text-[var(--ink)]"
                          />
                          <p className="font-mono-num text-xs text-[var(--muted)]">
                            {formatBytes(file.size)} · {file.ext ? file.ext.toUpperCase() : file.kind}
                          </p>
                        </div>
                      </div>
                      <div
                        className={`flex shrink-0 items-center gap-1 ${
                          files.length > 1
                            ? 'justify-end border-t border-[var(--line)]/50 pt-1.5 min-[420px]:border-t-0 min-[420px]:pt-0'
                            : ''
                        }`}
                      >
                        {canPreviewRow && (
                          <button
                            type="button"
                            onClick={() => onPreviewFile?.(file)}
                            aria-label={t('Preview', lang)}
                            className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-text)]"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                        )}
                        {files.length > 1 && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => onMoveFile(idx, -1)}
                              aria-label={t('MoveUp', lang)}
                              className="flex h-[42px] w-[42px] items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] transition-colors hover:border-[var(--accent)]/60 hover:text-[var(--ink)] disabled:opacity-30"
                            >
                              <ArrowUp className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === files.length - 1}
                              onClick={() => onMoveFile(idx, 1)}
                              aria-label={t('MoveDown', lang)}
                              className="flex h-[42px] w-[42px] items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] transition-colors hover:border-[var(--accent)]/60 hover:text-[var(--ink)] disabled:opacity-30"
                            >
                              <ArrowDown className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => onRemoveFile(file.id)}
                          aria-label={t('Remove', lang)}
                          className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] transition-colors hover:border-[var(--danger)]/50 hover:bg-[var(--danger)]/12 hover:text-[var(--danger)]"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              {files.length > 1 && (
                <p className="mt-2 text-xs text-[var(--muted)]">{t('ReorderHint', lang)}</p>
              )}
            </div>
          )}

          {/* 3 Primary Action Tiles — Shown Live Once Files Are Selected */}
          {files.length > 0 && (
            <div className="mt-4 grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={onOpenConvert}
                className="flex min-h-[74px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-2 py-2.5 text-center text-[var(--ink)] transition-colors hover:border-[var(--accent)] active:scale-[0.98]"
              >
                <ArrowLeftRight className="h-5 w-5 shrink-0 text-[var(--accent-text)]" />
                <span className="max-w-full break-normal text-xs font-bold leading-tight">
                  {t('Convert', lang)}
                </span>
              </button>
              <button
                type="button"
                onClick={onOpenTools}
                className="flex min-h-[74px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-2 py-2.5 text-center text-[var(--ink)] transition-colors hover:border-[var(--accent)] active:scale-[0.98]"
              >
                <SlidersHorizontal className="h-5 w-5 shrink-0 text-[var(--accent-text)]" />
                <span className="max-w-full break-normal text-xs font-bold leading-tight">
                  {t('Tools', lang)}
                </span>
              </button>
              <button
                type="button"
                onClick={onOpenFileActions}
                className="flex min-h-[74px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-2 py-2.5 text-center text-[var(--ink)] transition-colors hover:border-[var(--accent)] active:scale-[0.98]"
              >
                <MoreHorizontal className="h-5 w-5 shrink-0 text-[var(--accent-text)]" />
                <span className="max-w-full break-normal text-xs font-bold leading-tight">
                  {t('FileActionsShort', lang)}
                </span>
              </button>
            </div>
          )}
        </section>

        {/* Roadmap Stage 2 #17: Compact dismissible Quick Discovery strip on empty Studio state */}
        {files.length === 0 &&
          !showSuitesBar &&
          !isDiscoveryDismissed &&
          (onOpenProSuite || onQuickLaunchTool) && (
            <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-bold tracking-tight text-[var(--muted)]">
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                  <span className="break-normal leading-tight">
                    {lang === 'tr' ? 'Hızlı Başlangıç · Stüdyo Araçları' : 'Quick Start · Studio Tools'}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={handleDismissDiscovery}
                  title={lang === 'tr' ? 'Hızlı başlangıç çubuğunu gizle' : 'Dismiss quick start strip'}
                  aria-label={lang === 'tr' ? 'Gizle' : 'Dismiss'}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)] active:scale-95"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  {
                    id: 'video_editor',
                    icon: Film,
                    tr: 'Video Editör',
                    en: 'Video Editor',
                    onClick: () =>
                      onQuickLaunchTool ? onQuickLaunchTool('server:video_studio') : onOpenTools(),
                  },
                  {
                    id: 'audio_studio',
                    icon: Music,
                    tr: 'Ses Stüdyosu',
                    en: 'Audio Studio',
                    onClick: () =>
                      onOpenProSuite
                        ? onOpenProSuite('audio_studio')
                        : onQuickLaunchTool?.('pro:audio_studio'),
                  },
                  {
                    id: 'image_pro',
                    icon: Columns2,
                    tr: 'Görsel Stüdyosu',
                    en: 'Image Studio',
                    onClick: () =>
                      onOpenProSuite
                        ? onOpenProSuite('image_pro')
                        : onQuickLaunchTool?.('pro:image_pro'),
                  },
                  {
                    id: 'pdf_archive',
                    icon: FileText,
                    tr: 'PDF & Arşiv',
                    en: 'PDF & Archive',
                    onClick: () =>
                      onOpenProSuite
                        ? onOpenProSuite('pdf_organize')
                        : onQuickLaunchTool?.('pro:pdf_organize'),
                  },
                  {
                    id: 'qr_studio',
                    icon: QrCode,
                    tr: 'QR Stüdyo',
                    en: 'QR Studio',
                    onClick: () =>
                      onOpenProSuite
                        ? onOpenProSuite('qr_studio')
                        : onQuickLaunchTool?.('pro:qr_studio'),
                  },
                ].map((item) => {
                  const ItemIcon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={item.onClick}
                      className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1.5 text-[11px] font-bold leading-tight break-normal text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--surface)] active:scale-[0.98]"
                    >
                      <ItemIcon className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                      <span className="break-normal">{lang === 'tr' ? item.tr : item.en}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

        {/* Card 2: WEB & MEDYA / Bağlantıdan indir */}
        <button
          type="button"
          onClick={onOpenLinkDownload}
          className="flex w-full items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 text-left transition-colors hover:border-[var(--accent)]"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--accent-text)]">
            <Download className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--muted)]">
              {t('ServerLabel', lang)}
            </p>
            <h3 className="mt-0.5 text-sm font-bold text-[var(--ink)]">{t('DownloadLink', lang)}</h3>
            <p className="text-[11.5px] leading-snug text-[var(--muted)]">
              {t('DownloadLinkDesc', lang)}
            </p>
          </div>
        </button>

        {/* Library & History Shortcut */}
        {exportCount > 0 && (
          <button
            type="button"
            onClick={onOpenLibrary}
            className="flex min-h-[48px] w-full items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-left transition-colors hover:border-[var(--accent)]"
          >
            <FolderOpen className="h-4.5 w-4.5 shrink-0 text-[var(--accent-text)]" />
            <span className="flex-1 text-xs font-semibold text-[var(--ink)]">
              {t('Library', lang)} · {exportCount} {t('HistoryRecords', lang)}
            </span>
          </button>
        )}
      </div>

      {/* Clean Studio Footer Note */}
      <footer className="mt-5 text-center">
        <p className="text-xs font-medium text-[var(--muted)]">
          {t('StudioFooterNote', lang)}
        </p>
      </footer>
    </div>
  );
};
