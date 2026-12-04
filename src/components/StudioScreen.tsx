import React, {useRef, useState} from 'react';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Check,
  Cpu,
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
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Workflow,
  X,
} from 'lucide-react';
import {Lang, t} from '../data/i18n';
import {PickedFile, formatBytes} from '../data/models';
import {GithubUpdateInfo, isUpdateApkDownloaded} from '../engine/githubUpdater';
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
  serverReady: boolean;
  updateInfo?: GithubUpdateInfo | null;
  checkingUpdate?: boolean;
  apkReadyOnDevice?: boolean;
  showIntegratedEngines?: boolean;
  activeEngineAction?: 'update' | 'manage';
  activeEngineSegment?: 'ffmpeg' | 'office' | 'link' | null;
  onChangeEngineAction?: (action: 'update' | 'manage') => void;
  onChangeEngineSegment?: (seg: 'ffmpeg' | 'office' | 'link' | null) => void;
  onAddFiles: (files: FileList | File[]) => void;
  onRemoveFile: (id: string) => void;
  onMoveFile: (index: number, delta: -1 | 1) => void;
  onClearFiles: () => void;
  onOpenConvert: () => void;
  onOpenTools: () => void;
  onOpenFileActions: () => void;
  onOpenManageTools: () => void;
  onCheckUpdate?: () => void;
  onApplyUpdate?: () => void;
  onOpenLinkDownload: () => void;
  onOpenLibrary: () => void;
  onPreviewFile?: (file: PickedFile) => void;
  pinnedTools?: QuickToolEntry[];
  recentTools?: QuickToolEntry[];
  onQuickLaunchTool?: (toolEntryId: string) => void;
  onOpenProSuite?: (suite: 'audio_studio' | 'image_pro' | 'pdf_organize' | 'pdf_sign' | 'archive' | 'pipeline') => void;
  showSuitesBar?: boolean;
  suitesOrder?: ProSuiteId[];
  hiddenSuites?: string[];
  showPinnedStrip?: boolean;
  onHideSuitesBar?: () => void;
  onHidePinnedStrip?: () => void;
}

export const StudioScreen: React.FC<StudioScreenProps> = ({
  files,
  exportCount,
  lang,
  simpleMode = false,
  serverReady,
  updateInfo = null,
  checkingUpdate = false,
  apkReadyOnDevice = false,
  showIntegratedEngines = false,
  activeEngineAction = 'update',
  activeEngineSegment = null,
  onChangeEngineAction,
  onChangeEngineSegment,
  onAddFiles,
  onRemoveFile,
  onMoveFile,
  onClearFiles,
  onOpenConvert,
  onOpenTools,
  onOpenFileActions,
  onOpenManageTools,
  onCheckUpdate,
  onApplyUpdate,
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
  onHideSuitesBar,
  onHidePinnedStrip,
}) => {
  const docInputRef = useRef<HTMLInputElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const dragDepthRef = useRef(0);
  const [localAction, setLocalAction] = useState<'update' | 'manage'>(activeEngineAction);
  const [localSegment, setLocalSegment] = useState<'ffmpeg' | 'office' | 'link' | null>(activeEngineSegment);

  const activeAction = onChangeEngineAction ? activeEngineAction : localAction;
  const activeEngine = onChangeEngineSegment ? activeEngineSegment : localSegment;
  const setLatchedAction = (next: 'update' | 'manage') => {
    setLocalAction(next);
    onChangeEngineAction?.(next);
  };

  const setLatchedSegment = (next: 'ffmpeg' | 'office' | 'link' | null) => {
    setLocalSegment(next);
    onChangeEngineSegment?.(next);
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
      <div className="mx-auto w-full max-w-lg px-4 pb-36 pt-7 sm:px-6 lg:pb-12 lg:pt-12">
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
          {/* Primary Simple Card: Pick / Process Files */}
          <section
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`w-full rounded-3xl border bg-[var(--surface)] p-5 transition-colors ${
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
                  className="text-xs font-semibold text-[var(--danger)] hover:underline"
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
                        className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--muted)] hover:bg-[var(--danger)]/12 hover:text-[var(--danger)]"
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
            className="flex min-h-[70px] w-full items-center gap-3.5 rounded-3xl border border-[var(--line)] bg-[var(--surface)] px-5 py-4 text-left transition-colors hover:border-[var(--accent)]"
          >
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent)]/12 text-[var(--accent-text)]">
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
              className="flex min-h-[56px] w-full items-center gap-3 rounded-3xl border border-[var(--line)] bg-[var(--surface)] px-5 py-3.5 text-left transition-colors hover:border-[var(--accent)]"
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
    <div className="mx-auto w-full max-w-4xl px-4 pb-36 pt-5 sm:px-6 lg:pb-12 lg:pt-8 [@media(max-height:500px)]:pb-10 [@media(max-height:500px)]:pt-3">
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
      <div className="mb-4 [@media(orientation:landscape)_and_(max-height:639px)]:pr-20 [@media(orientation:landscape)_and_(max-width:1023px)]:pr-20">
        <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--accent-text)]">
          {t('Workspace', lang)}
        </p>
        <h1 className="mt-0.5 text-balance text-xl font-extrabold tracking-tight text-[var(--ink)] sm:text-2xl">
          {files.length === 0 ? t('HeroTitleEmpty', lang) : t('HeroTitleReady', lang)}
        </h1>
        <p className="mt-1 text-xs leading-snug text-[var(--muted)] sm:text-[13px]">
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
      </div>

      {/* Pinned & Recent Tools + Pro Suites Strip (Item 24) */}
      {(() => {
        const suiteCatalog: Record<
          ProSuiteId,
          {id: ProSuiteId; icon: React.FC<{className?: string}>; tr: string; en: string; color: string}
        > = {
          audio_studio: {id: 'audio_studio', icon: Music, tr: 'Ses Stüdyosu', en: 'Audio Studio', color: 'text-[var(--accent-text)]'},
          image_pro: {id: 'image_pro', icon: Sparkles, tr: 'Görsel Kıyasla & KB', en: 'Image Studio', color: 'text-[var(--accent-text)]'},
          pdf_organize: {id: 'pdf_organize', icon: FileText, tr: 'PDF Sayfa & İmza', en: 'PDF Studio', color: 'text-[var(--accent-text)]'},
          archive: {id: 'archive', icon: FolderArchive, tr: 'Arşiv Gezgini', en: 'ZIP Explorer', color: 'text-[var(--accent-text)]'},
          pipeline: {id: 'pipeline', icon: Workflow, tr: 'Tarif Zinciri', en: 'Pipelines', color: 'text-[var(--accent-text)]'},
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

        return (
          <div className="mb-4 space-y-2">
            {renderSuites && onOpenProSuite && (
              <div className="flex items-center gap-1.5">
                <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-2 overflow-x-auto pb-0.5">
                  {visibleSuites.map((suite) => {
                    const Icon = suite.icon;
                    return (
                      <button
                        key={suite.id}
                        type="button"
                        onClick={() => onOpenProSuite(suite.id)}
                        className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
                      >
                        <Icon className={`h-3.5 w-3.5 ${suite.color}`} />
                        <span>{lang === 'tr' ? suite.tr : suite.en}</span>
                      </button>
                    );
                  })}
                </div>
                {onHideSuitesBar && (
                  <button
                    type="button"
                    onClick={onHideSuitesBar}
                    title={lang === 'tr' ? 'Stüdyo araç çubuğunu gizle' : 'Hide studio tools bar'}
                    aria-label={lang === 'tr' ? 'Stüdyo araç çubuğunu gizle' : 'Hide studio tools bar'}
                    className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)]"
                  >
                    <EyeOff className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}

            {renderPinned && onQuickLaunchTool && (
              <div className="flex items-center gap-1.5">
                <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
                  <Pin className="h-3 w-3 shrink-0 text-[var(--muted)]" />
                  {[...pinnedTools, ...recentTools.filter((r) => !pinnedTools.some((p) => p.id === r.id))]
                    .slice(0, 7)
                    .map((entry) => (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => onQuickLaunchTool(entry.id)}
                        className="shrink-0 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1 text-[11px] font-semibold text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)]"
                      >
                        {lang === 'tr' ? entry.labelTr : entry.labelEn}
                      </button>
                    ))}
                </div>
                {onHidePinnedStrip && (
                  <button
                    type="button"
                    onClick={onHidePinnedStrip}
                    title={lang === 'tr' ? 'Kısayol şeridini gizle' : 'Hide shortcuts strip'}
                    aria-label={lang === 'tr' ? 'Kısayol şeridini gizle' : 'Hide shortcuts strip'}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)]"
                  >
                    <EyeOff className="h-3.5 w-3.5" />
                  </button>
                )}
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
                className="flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-[var(--danger)] transition-colors hover:bg-[var(--danger)]/10"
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
                      className="flex items-center gap-2.5 px-3 py-2.5"
                    >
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
                      {canPreviewRow && (
                        <button
                          type="button"
                          onClick={() => onPreviewFile?.(file)}
                          aria-label={t('Preview', lang)}
                          className="flex h-10 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--accent-text)]"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                      )}
                      {files.length > 1 && (
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => onMoveFile(idx, -1)}
                            aria-label={t('MoveUp', lang)}
                            className="flex h-10 w-9 items-center justify-center rounded-xl text-[var(--muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--ink)] disabled:opacity-25"
                          >
                            <ArrowUp className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === files.length - 1}
                            onClick={() => onMoveFile(idx, 1)}
                            aria-label={t('MoveDown', lang)}
                            className="flex h-10 w-9 items-center justify-center rounded-xl text-[var(--muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--ink)] disabled:opacity-25"
                          >
                            <ArrowDown className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => onRemoveFile(file.id)}
                        aria-label={t('Remove', lang)}
                        className="flex h-10 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--muted)] transition-colors hover:bg-[var(--danger)]/12 hover:text-[var(--danger)]"
                      >
                        <X className="h-4 w-4" />
                      </button>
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
            <div className="mt-4 grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={onOpenConvert}
                className="flex min-h-[74px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-2 py-2.5 text-center text-[var(--ink)] transition-colors hover:border-[var(--accent)] active:scale-[0.98]"
              >
                <ArrowLeftRight className="h-5 w-5 shrink-0 text-[var(--accent-text)]" />
                <span className="max-w-full text-xs font-bold leading-tight">
                  {t('Convert', lang)}
                </span>
              </button>
              <button
                type="button"
                onClick={onOpenTools}
                className="flex min-h-[74px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-2 py-2.5 text-center text-[var(--ink)] transition-colors hover:border-[var(--accent)] active:scale-[0.98]"
              >
                <SlidersHorizontal className="h-5 w-5 shrink-0 text-[var(--accent-text)]" />
                <span className="max-w-full text-xs font-bold leading-tight">
                  {t('Tools', lang)}
                </span>
              </button>
              <button
                type="button"
                onClick={onOpenFileActions}
                className="flex min-h-[74px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-2 py-2.5 text-center text-[var(--ink)] transition-colors hover:border-[var(--accent)] active:scale-[0.98]"
              >
                <MoreHorizontal className="h-5 w-5 shrink-0 text-[var(--accent-text)]" />
                <span className="max-w-full text-xs font-bold leading-tight">
                  {t('FileActionsShort', lang)}
                </span>
              </button>
            </div>
          )}
        </section>

        {/* Card 2: WEB & MEDYA / Bağlantıdan indir */}
        <button
          type="button"
          onClick={onOpenLinkDownload}
          className="flex w-full items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 text-left transition-colors hover:border-[var(--accent)]"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--accent)]">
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
            <FolderOpen className="h-4.5 w-4.5 shrink-0 text-[var(--accent)]" />
            <span className="flex-1 text-xs font-semibold text-[var(--ink)]">
              {t('Library', lang)} · {exportCount} {t('HistoryRecords', lang)}
            </span>
          </button>
        )}

        {/* Card 3: Built-in Engines & Smart Update Control */}
        {showIntegratedEngines && (
        <section className="morph-engine-card w-full rounded-2xl border border-[var(--line)] p-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--accent)]">
              <Cpu className="h-4 w-4" />
            </div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--muted)]">
              {t('MorphEngine', lang)}
            </p>
            <span className="inline-flex items-center rounded-lg border border-[var(--accent)]/35 bg-[var(--accent)]/12 px-2 py-0.5 text-[10px] font-bold text-[var(--accent-text)]">
              {updateInfo?.hasUpdate
                ? t('UpdateAvailable', lang)
                : serverReady
                  ? t('ServerConnectedBadge', lang)
                  : t('EmbeddedActiveBadge', lang)}
            </span>
          </div>
          <h3 className="mt-2.5 text-sm font-bold text-[var(--ink)]">{t('ReadyForFiles', lang)}</h3>
          <p className="mt-0.5 text-xs leading-relaxed text-[var(--muted)]">{t('EngineNote', lang)}</p>
        </div>

        {/* Coupled Fluid Latching Update & Manage Bar */}
        <div className="mt-4 flex w-full items-stretch gap-2">
          {(updateInfo?.hasUpdate || onCheckUpdate) && (() => {
            const isExpanded = activeAction === 'update';
            const hasUpdate = Boolean(updateInfo?.hasUpdate);
            const apkDownloaded = hasUpdate && (apkReadyOnDevice || isUpdateApkDownloaded(updateInfo));
            const label = hasUpdate
              ? apkDownloaded
                ? t('InstallUpdate', lang)
                : t('DownloadUpdate', lang)
              : checkingUpdate
                ? t('CheckingUpdates', lang)
                : t('CheckUpdates', lang);
            return (
              <button
                type="button"
                aria-label={label}
                aria-expanded={isExpanded}
                disabled={!hasUpdate && checkingUpdate}
                onClick={() => {
                  if (!isExpanded) {
                    setLatchedAction('update');
                    return;
                  }
                  if (hasUpdate) {
                    onApplyUpdate?.();
                  } else {
                    onCheckUpdate?.();
                  }
                }}
                className={`flex min-h-[46px] min-w-[48px] basis-0 items-center justify-center overflow-hidden rounded-full border px-3 transition-[flex-grow,background-color,border-color,color,opacity,transform] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-[flex-grow] active:scale-[0.98] disabled:opacity-70 ${
                  hasUpdate
                    ? isExpanded
                      ? 'morph-accent-btn grow-[4.2] border-transparent shadow-sm'
                      : 'morph-accent-btn grow-[0.9] border-transparent opacity-90 hover:opacity-100'
                    : isExpanded
                      ? 'morph-tonal-btn grow-[4.2] shadow-sm'
                      : 'grow-[0.9] border-[var(--line)]/70 bg-[var(--inset)]/80 text-[var(--muted)] opacity-90 hover:border-[var(--accent)]/45 hover:text-[var(--ink)] hover:opacity-100'
                }`}
              >
                {hasUpdate ? (
                  apkDownloaded ? (
                    <Check className="h-4 w-4 shrink-0" />
                  ) : (
                    <Download className="h-4 w-4 shrink-0" />
                  )
                ) : (
                  <RefreshCw
                    className={`h-4 w-4 shrink-0 transition-colors duration-200 ${
                      isExpanded ? 'text-[var(--accent)]' : 'text-[var(--accent)]/85'
                    } ${checkingUpdate ? 'animate-spin' : ''}`}
                  />
                )}
                <span
                  className={`grid overflow-hidden transition-[grid-template-columns,opacity] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                    isExpanded ? 'grid-cols-[1fr] opacity-100' : 'grid-cols-[0fr] opacity-0'
                  }`}
                >
                  <span className="min-w-0 overflow-hidden whitespace-nowrap pl-2 text-xs font-semibold leading-normal">
                    {label}
                  </span>
                </span>
              </button>
            );
          })()}

          {(() => {
            const isExpanded = activeAction === 'manage';
            const label = t('ManageShort', lang);
            return (
              <button
                type="button"
                aria-label={t('ManageTools', lang)}
                aria-expanded={isExpanded}
                onClick={() => {
                  if (!isExpanded) {
                    setLatchedAction('manage');
                    return;
                  }
                  onOpenManageTools();
                }}
                className={`flex min-h-[46px] min-w-[48px] basis-0 items-center justify-center overflow-hidden rounded-full border px-3 transition-[flex-grow,background-color,border-color,color,opacity,transform] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-[flex-grow] active:scale-[0.98] ${
                  isExpanded
                    ? 'grow-[4.2] border-[var(--accent-end)]/55 bg-[var(--accent-end)]/16 text-[var(--ink)] shadow-sm'
                    : 'grow-[0.9] border-[var(--line)]/70 bg-[var(--inset)]/80 text-[var(--muted)] opacity-90 hover:border-[var(--accent-end)]/45 hover:text-[var(--ink)] hover:opacity-100'
                }`}
              >
                <SlidersHorizontal className="h-4 w-4 shrink-0 text-[var(--accent-end)] transition-colors duration-200" />
                <span
                  className={`grid overflow-hidden transition-[grid-template-columns,opacity] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                    isExpanded ? 'grid-cols-[1fr] opacity-100' : 'grid-cols-[0fr] opacity-0'
                  }`}
                >
                  <span className="min-w-0 overflow-hidden whitespace-nowrap pl-2 text-xs font-semibold leading-normal">
                    {label}
                  </span>
                </span>
              </button>
            );
          })()}
        </div>

        {/* 3 Integrated Latching Squeezable Icon Segments */}
        <div className="mt-3.5 flex w-full items-stretch gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)]/50 p-1.5">
          {(
            [
              {id: 'ffmpeg', label: t('PluginFfmpeg', lang), Icon: Film},
              {id: 'office', label: t('PluginOffice', lang), Icon: FileText},
              {id: 'link', label: t('PluginYtdlp', lang), Icon: Download},
            ] as const
          ).map(({id, label, Icon}) => {
            const isExpanded = activeEngine === id;
            const someoneElseExpanded = activeEngine !== null && !isExpanded;
            return (
              <button
                key={id}
                type="button"
                aria-label={label}
                aria-expanded={isExpanded}
                onClick={() => setLatchedSegment(activeEngine === id ? null : id)}
                className={`flex min-h-[44px] min-w-[44px] basis-0 items-center justify-center overflow-hidden rounded-xl border px-2.5 transition-[flex-grow,background-color,border-color,color] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-[flex-grow] ${
                  isExpanded
                    ? 'grow-[3.1] border-[var(--accent)]/50 bg-[var(--accent)]/15 text-[var(--ink)] shadow-sm'
                    : someoneElseExpanded
                      ? 'grow-[0.75] border-transparent bg-[var(--surface)]/70 text-[var(--muted)] hover:text-[var(--ink)]'
                      : 'grow border-[var(--line)]/60 bg-[var(--surface)]/80 text-[var(--accent)] hover:border-[var(--accent)]/40'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 transition-colors duration-200 ${
                    isExpanded ? 'text-[var(--accent)]' : ''
                  }`}
                />
                <span
                  className={`grid overflow-hidden transition-[grid-template-columns,opacity] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                    isExpanded ? 'grid-cols-[1fr] opacity-100' : 'grid-cols-[0fr] opacity-0'
                  }`}
                >
                  <span className="min-w-0 overflow-hidden whitespace-nowrap pl-2 py-0.5 text-[11px] font-semibold leading-normal">
                    {label}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        {activeEngine && (
          <div className="mt-2.5 flex items-center justify-between gap-2 px-1 text-[11px] text-[var(--muted)]">
            <span className="min-w-0 leading-snug">
              {activeEngine === 'ffmpeg'
                ? lang === 'tr'
                  ? 'MP4, MKV, MOV, MP3 ve AAC dosyaları cihazında işlenir.'
                  : 'MP4, MKV, MOV, MP3 & AAC run locally on your device.'
                : activeEngine === 'office'
                  ? lang === 'tr'
                    ? 'PDF birleştir, böl, döndür, optimize et ve belge dönüştürme hazır.'
                    : 'PDF merge, split, rotate, optimize & document tools are ready.'
                  : lang === 'tr'
                    ? 'Bağlantıdan video, ses ve dosya indirme köprüsü hazır.'
                    : 'Link video, audio & file downloader is ready.'}
            </span>
            {activeEngine === 'link' && (
              <button
                type="button"
                onClick={onOpenLinkDownload}
                className="shrink-0 font-semibold text-[var(--accent)] hover:underline whitespace-nowrap"
              >
                {t('DownloadLink', lang)} →
              </button>
            )}
          </div>
        )}
      </section>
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
