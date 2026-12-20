import React, {useEffect, useRef, useState} from 'react';
import {Capacitor} from '@capacitor/core';
import {AlertTriangle, ArrowRight, Check, ChevronDown, Download, ExternalLink, Eye, EyeOff, FileArchive, Film, FolderDown, FolderOpen, Loader2, Music, Share2, Sparkles, X} from 'lucide-react';
import {Lang, t} from '../data/i18n';
import {ExportItem, ExportResult, createId, detectFileKind, formatBytes} from '../data/models';
import {createZipArchive} from '../engine/archiveOps';
import {MorphEnginesNative} from '../engine/morphEnginesBridge';
import {isNativeApp} from '../engine/nativeBridge';
import {FileThumb} from './FileThumb';
import {LongPressTruncatedText} from './LongPressFullName';
import {PdfCanvasViewer} from './PdfCanvasViewer';

interface ResultViewProps {
  result: ExportResult;
  lang: Lang;
  onDownloadItem: (item: ExportItem) => void;
  onShareItem: (item: ExportItem) => void;
  onDownloadAll: () => void;
  onOpenLibrary: () => void;
  onNewTask: () => void;
  onKeepFiles?: () => void;
  onChainToStudio?: (target?: 'studio' | 'audio_studio' | 'image_pro' | 'pdf_pro' | 'video_editor') => void;
  onHideChainBar?: () => void;
  onPreviewOpenChange?: (open: boolean) => void;
  closePreviewSignal?: number;
}

const WEB_PERSIST_LIMIT_BYTES = 100 * 1024 * 1024;

export const ResultView: React.FC<ResultViewProps> = ({
  result,
  lang,
  onDownloadItem,
  onShareItem,
  onDownloadAll,
  onOpenLibrary,
  onNewTask,
  onKeepFiles,
  onChainToStudio,
  onHideChainBar,
  onPreviewOpenChange,
  closePreviewSignal = 0,
}) => {
  const [visibleCount, setVisibleCount] = useState(24);
  const [previewItem, setPreviewItem] = useState<{item: ExportItem; url: string} | null>(null);
  const [previewVideoError, setPreviewVideoError] = useState(false);
  const [zippingAll, setZippingAll] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);
  const ownedPreviewUrlRef = useRef<string | null>(null);
  const prevCloseSignalRef = useRef<number>(closePreviewSignal);

  const canZipAll =
    result.items.length > 1 && result.items.some((it) => it.blob && it.blob.size > 0);

  const handleDownloadAllAsZip = async () => {
    if (zippingAll || !canZipAll) return;
    setZippingAll(true);
    setZipError(null);
    try {
      const packable = result.items
        .filter((it) => it.blob && it.blob.size > 0)
        .map((it) => {
          const mime = it.mime || 'application/octet-stream';
          const file = new File([it.blob], it.name, {type: mime});
          const dotIdx = it.name.lastIndexOf('.');
          const ext = dotIdx > 0 ? it.name.slice(dotIdx + 1).toLowerCase() : '';
          const baseName = dotIdx > 0 ? it.name.slice(0, dotIdx) : it.name;
          return {
            id: it.id,
            name: it.name,
            baseName,
            ext,
            size: file.size,
            mime,
            kind: detectFileKind(it.name, mime),
            file,
          };
        });
      if (packable.length === 0) return;
      const zipBlob = await createZipArchive(packable);
      const zipName = `morph-cikti-${packable.length}.zip`;
      onDownloadItem({
        id: createId(),
        name: zipName,
        mime: 'application/zip',
        size: zipBlob.size,
        createdAt: Date.now(),
        tool: result.tool,
        blob: zipBlob,
      });
    } catch (err) {
      setZipError(
        err instanceof Error
          ? err.message
          : lang === 'tr'
            ? 'ZIP arşivi oluşturulamadı.'
            : 'Failed to create ZIP archive.'
      );
    } finally {
      setZippingAll(false);
    }
  };

  const outputBytes = result.items.reduce((sum, i) => sum + i.size, 0);
  const sourceBytes = result.sourceBytes;
  const deltaBytes = outputBytes - sourceBytes;
  const isTinySource = sourceBytes > 0 && sourceBytes < 100 * 1024;
  const pct = sourceBytes > 0 && outputBytes > 0 ? Math.round((outputBytes / sourceBytes) * 100) : null;
  const hasLargeWebItem =
    !isNativeApp() && result.items.some((i) => !i.nativeUri && i.size > WEB_PERSIST_LIMIT_BYTES);
  const visibleItems = result.items.slice(0, visibleCount);
  const remainingCount = Math.max(0, result.items.length - visibleCount);

  const openPreview = (item: ExportItem) => {
    if (ownedPreviewUrlRef.current) {
      URL.revokeObjectURL(ownedPreviewUrlRef.current);
      ownedPreviewUrlRef.current = null;
    }
    const kind = detectFileKind(item.name, item.mime);
    const isFileNativeUri = Boolean(item.nativeUri && isNativeApp() && !item.nativeUri.startsWith('content://'));
    let url = '';
    if (kind === 'video' && isFileNativeUri) {
      url = Capacitor.convertFileSrc(item.nativeUri!);
    } else if (item.blob && item.blob.size > 0) {
      url = URL.createObjectURL(item.blob);
      ownedPreviewUrlRef.current = url;
    } else if (item.previewUrl) {
      url = item.previewUrl;
    } else if (item.nativeUri && isNativeApp()) {
      url = Capacitor.convertFileSrc(item.nativeUri);
    }
    if (!url) return;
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

  useEffect(() => {
    return () => {
      if (ownedPreviewUrlRef.current) {
        URL.revokeObjectURL(ownedPreviewUrlRef.current);
        ownedPreviewUrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    onPreviewOpenChange?.(Boolean(previewItem));
  }, [previewItem, onPreviewOpenChange]);

  useEffect(() => {
    if (closePreviewSignal === prevCloseSignalRef.current) return;
    prevCloseSignalRef.current = closePreviewSignal;
    if (previewItem) {
      closePreview();
    }
  }, [closePreviewSignal, previewItem]);

  useEffect(() => {
    if (!previewItem) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closePreview();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewItem]);

  const previewKind = previewItem
    ? detectFileKind(previewItem.item.name, previewItem.item.mime)
    : null;

  const nativeApp = isNativeApp();
  const singleSaveLabel = nativeApp
    ? lang === 'tr'
      ? 'Klasöre Kaydet'
      : 'Save to Folder'
    : t('Download', lang);

  const downloadAllLabel =
    result.items.length > 1
      ? nativeApp
        ? lang === 'tr'
          ? `Tümünü Klasöre Kaydet (${result.items.length})`
          : `Save All to Folder (${result.items.length})`
        : lang === 'tr'
          ? `Tümünü İndir (${result.items.length})`
          : `Download All (${result.items.length})`
      : singleSaveLabel;

  return (
    <div className="mx-auto w-full max-w-2xl overflow-x-hidden px-4 pb-28 pt-6 sm:px-6 lg:pb-12 [@media(max-height:500px)]:pb-[calc(5.5rem+var(--morph-safe-bottom,0px))] [@media(max-height:500px)]:pt-4">
      <div className="flex items-center gap-3.5 sm:gap-4">
        <div className="morph-accent-btn flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl shadow-lg sm:h-14 sm:w-14">
          <Check className="h-6 w-6 sm:h-7 sm:w-7" />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="break-normal text-xl font-extrabold tracking-tight text-[var(--ink)] sm:text-3xl">
            {t('JobDoneTitle', lang)}
          </h1>
          <p className="mt-0.5 truncate text-sm text-[var(--muted)]">
            {result.items.length} {t('FilesCount', lang)} · {result.tool}
          </p>
        </div>
      </div>

      {/* Minimal Single-Bar Size Summary (Kaynak → Çıktı → Tasarruf/Artış) */}
      {(() => {
        const isSaved = pct !== null && deltaBytes < 0;
        const isGrown = pct !== null && deltaBytes > 0;
        const savedPct = pct !== null ? Math.max(1, 100 - pct) : 0;
        const grownPct = pct !== null ? Math.max(1, pct - 100) : 0;

        const changeLabel = isSaved
          ? lang === 'tr'
            ? 'Tasarruf'
            : 'Saved'
          : isGrown
            ? lang === 'tr'
              ? 'Artış'
              : 'Increase'
            : lang === 'tr'
              ? 'Değişim'
              : 'Change';

        const changeValue =
          pct === null
            ? '—'
            : deltaBytes === 0
              ? lang === 'tr'
                ? 'Aynı'
                : 'Same'
              : isTinySource
                ? isSaved
                  ? formatBytes(Math.abs(deltaBytes))
                  : `+${formatBytes(deltaBytes)}`
                : isSaved
                  ? `%${savedPct}`
                  : `+%${grownPct}`;

        /* Roadmap Stage 3D: Upgrade Light Mode semantic green/amber contrast to 700 (WCAG AA) */
        const changeTone = isSaved
          ? 'text-emerald-700 dark:text-emerald-400'
          : isGrown
            ? 'text-amber-700 dark:text-amber-400'
            : 'text-[var(--muted)]';

        return (
          /* Roadmap Stage 2 #15: Remove truncate on 3-col summary numbers so 361px values never clip */
          <div className="mt-4 grid grid-cols-3 divide-x divide-[var(--line)]/70 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]/85 py-2.5">
            <div className="flex min-w-0 flex-col items-center justify-center px-1.5 text-center sm:px-2">
              <span className="break-normal text-[10px] font-medium text-[var(--muted)]">
                {lang === 'tr' ? 'Kaynak' : 'Source'}
              </span>
              <span className="font-mono-num mt-0.5 break-normal text-xs font-bold leading-tight text-[var(--ink)]/80 sm:text-sm">
                {formatBytes(sourceBytes)}
              </span>
            </div>
            <div className="flex min-w-0 flex-col items-center justify-center px-1.5 text-center sm:px-2">
              <span className="break-normal text-[10px] font-medium text-[var(--muted)]">
                {lang === 'tr' ? 'Çıktı' : 'Output'}
              </span>
              <span className="font-mono-num mt-0.5 break-normal text-xs font-extrabold leading-tight text-[var(--ink)] sm:text-sm">
                {formatBytes(outputBytes)}
              </span>
            </div>
            <div className="flex min-w-0 flex-col items-center justify-center px-1.5 text-center sm:px-2">
              <span className="break-normal text-[10px] font-medium text-[var(--muted)]">
                {changeLabel}
              </span>
              <span className={`font-mono-num mt-0.5 break-normal text-xs font-extrabold leading-tight sm:text-sm ${changeTone}`}>
                {changeValue}
              </span>
            </div>
          </div>
        );
      })()}

      {/* Immediate Hero Image Preview for Image Outputs */}
      {(() => {
        const heroImages = result.items.filter(
          (it) => detectFileKind(it.name, it.mime) === 'image' && Boolean(it.previewUrl)
        );
        if (heroImages.length === 0) return null;
        if (heroImages.length === 1) {
          const imgItem = heroImages[0];
          return (
            <button
              type="button"
              onClick={() => openPreview(imgItem)}
              aria-label={lang === 'tr' ? 'Görseli tam ekran önizle' : 'Preview image full screen'}
              className="group relative mt-4 flex w-full items-center justify-center overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-2.5 transition-colors hover:border-[var(--accent)]/60"
            >
              <img
                src={imgItem.previewUrl}
                alt={imgItem.name}
                className="mx-auto max-h-72 w-auto rounded-xl object-contain"
              />
              <span className="pointer-events-none absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-lg bg-black/65 px-2 py-1 text-[10.5px] font-bold text-white backdrop-blur-sm">
                <Eye className="h-3 w-3" />
                <span>{lang === 'tr' ? 'Büyüt' : 'Zoom'}</span>
              </span>
            </button>
          );
        }
        return (
          <div className="no-scrollbar mt-4 flex snap-x snap-mandatory items-center gap-2.5 overflow-x-auto pb-1">
            {heroImages.slice(0, 12).map((imgItem) => (
              <button
                key={`hero-${imgItem.id}`}
                type="button"
                onClick={() => openPreview(imgItem)}
                className="relative flex h-36 shrink-0 snap-start items-center justify-center overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-1.5 transition-colors hover:border-[var(--accent)]/60"
              >
                <img
                  src={imgItem.previewUrl}
                  alt={imgItem.name}
                  className="h-full w-auto max-w-[200px] rounded-xl object-contain"
                />
              </button>
            ))}
          </div>
        );
      })()}

      {/* Web-Only 100 MB+ Session Storage Warning (adaptive Light & Dark contrast) */}
      {hasLargeWebItem && (
        <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-[var(--warn-border)] bg-[var(--warn-bg)] px-3.5 py-3 text-xs font-medium text-[var(--warn-text)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="leading-relaxed">
            {lang === 'tr'
              ? '100 MB üzerindeki çıktılar web tarayıcısında sayfa yenilendiğinde saklanmaz. Kaybetmemek için şimdi indirin.'
              : 'Outputs over 100 MB are not persisted in web browser storage after reload. Download now to keep them.'}
          </p>
        </div>
      )}

      {/* Clean Responsive Output Cards (readable filename + full 42px bordered buttons, zero overflow) */}
      <div className="mt-4 space-y-2.5">
        {visibleItems.map((item) => {
          const kind = detectFileKind(item.name, item.mime);
          const canPreview =
            Boolean((item.blob && item.blob.size > 0) || item.previewUrl || (item.nativeUri && isNativeApp())) &&
            (kind === 'image' || kind === 'pdf' || kind === 'video' || kind === 'audio');
          const ext = (item.name.split('.').pop() || '').toUpperCase().slice(0, 6);
          return (
            <div
              key={item.id}
              className="flex flex-col gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3 transition-colors hover:border-[var(--accent)]/40 sm:flex-row sm:items-center"
            >
              <button
                type="button"
                disabled={!canPreview}
                onClick={() => canPreview && openPreview(item)}
                className={`flex min-w-0 flex-1 items-center gap-3 text-left ${
                  canPreview ? 'cursor-pointer group' : 'cursor-default'
                }`}
              >
                <FileThumb previewUrl={item.previewUrl} kind={kind} alt={item.name} />
                <div className="min-w-0 flex-1">
                  <LongPressTruncatedText
                    text={item.name}
                    lang={lang}
                    as="p"
                    className="line-clamp-2 break-words text-sm font-bold leading-snug text-[var(--ink)] transition-colors group-hover:text-[var(--accent-text)]"
                  />
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span className="font-mono-num whitespace-nowrap rounded-md bg-[var(--inset)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--ink)]">
                      {formatBytes(item.size)}
                    </span>
                    {ext && (
                      <span className="whitespace-nowrap rounded-md border border-[var(--line)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--muted)]">
                        {ext}
                      </span>
                    )}
                  </div>
                </div>
              </button>
              <div className="flex w-full items-center gap-1.5 sm:w-auto sm:shrink-0">
                {canPreview && (
                  <button
                    type="button"
                    onClick={() => openPreview(item)}
                    aria-label={t('Preview', lang)}
                    title={t('Preview', lang)}
                    className="flex h-[42px] min-w-[42px] flex-1 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--accent-text)] transition-colors hover:border-[var(--accent)] sm:flex-none"
                  >
                    <Eye className="h-4 w-4" />
                  </button>
                )}
                {isNativeApp() && item.nativeUri && (
                  <button
                    type="button"
                    onClick={() =>
                      void MorphEnginesNative.openDownloadedFile({
                        uriOrPath: item.nativeUri!,
                        mimeType: item.mime,
                      })
                    }
                    aria-label={lang === 'tr' ? 'Dosyayı Aç' : 'Open File'}
                    title={lang === 'tr' ? 'Dosyayı Aç' : 'Open File'}
                    className="flex h-[42px] min-w-[42px] flex-1 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--ink)] transition-colors hover:border-[var(--accent)] sm:flex-none"
                  >
                    <FolderOpen className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onShareItem(item)}
                  aria-label={t('Share', lang)}
                  title={t('Share', lang)}
                  className="flex h-[42px] min-w-[42px] flex-1 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--ink)] transition-colors hover:border-[var(--accent)] sm:flex-none"
                >
                  <Share2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onDownloadItem(item)}
                  aria-label={singleSaveLabel}
                  title={singleSaveLabel}
                  className="flex h-[42px] min-w-[42px] flex-1 items-center justify-center rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/12 text-[var(--accent-text)] transition-colors hover:border-[var(--accent)] sm:flex-none"
                >
                  {nativeApp ? <FolderDown className="h-4 w-4" /> : <Download className="h-4 w-4" />}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {remainingCount > 0 && (
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setVisibleCount((c) => c + 24)}
            className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)]"
          >
            <ChevronDown className="h-3.5 w-3.5 text-[var(--accent-text)]" />
            <span>
              {lang === 'tr'
                ? `Daha Fazla Göster (+${Math.min(24, remainingCount)})`
                : `Show More (+${Math.min(24, remainingCount)})`}
            </span>
          </button>
          {remainingCount > 24 && (
            <button
              type="button"
              onClick={() => setVisibleCount(result.items.length)}
              className="flex min-h-[44px] shrink-0 items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-4 text-xs font-semibold text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--ink)]"
            >
              {lang === 'tr' ? `Tümü (${result.items.length})` : `Show All (${result.items.length})`}
            </button>
          )}
        </div>
      )}

      {/* Output-to-Tool Chaining Strip (Single compact horizontal row) */}
      {onChainToStudio &&
        result.items.some((i) => (i.blob && i.blob.size > 0) || (Boolean(i.nativeUri) && isNativeApp())) && (() => {
          const hasImg = result.items.some((i) => detectFileKind(i.name, i.mime) === 'image');
          const hasAudioOrVideo = result.items.some((i) => {
            const k = detectFileKind(i.name, i.mime);
            return k === 'audio' || k === 'video';
          });
          const hasVideo = result.items.some((i) => detectFileKind(i.name, i.mime) === 'video');
          const hasPdfOrArch = result.items.some((i) => {
            const k = detectFileKind(i.name, i.mime);
            return k === 'pdf' || k === 'archive';
          });
          const targets: Array<{
            id: 'studio' | 'image_pro' | 'audio_studio' | 'video_editor' | 'pdf_pro';
            label: string;
            primary?: boolean;
          }> = [
            {id: 'studio', label: lang === 'tr' ? 'Stüdyo' : 'Studio', primary: true},
            ...(hasImg ? [{id: 'image_pro' as const, label: lang === 'tr' ? 'Görsel' : 'Image'}] : []),
            ...(hasAudioOrVideo ? [{id: 'audio_studio' as const, label: lang === 'tr' ? 'Ses Stüdyosu' : 'Audio'}] : []),
            ...(hasVideo ? [{id: 'video_editor' as const, label: lang === 'tr' ? 'Video Editör' : 'Video'}] : []),
            ...(hasPdfOrArch ? [{id: 'pdf_pro' as const, label: lang === 'tr' ? 'PDF & Arşiv' : 'PDF'}] : []),
          ];
          /* Roadmap Stage 2 #15: Replace grid-cols-3 + whitespace-nowrap + truncate with wrapping flex strip for 361px */
          return (
            <div className="mt-4 rounded-2xl border border-[var(--accent)]/35 bg-[var(--surface)] p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                  <span className="break-normal text-[11px] font-extrabold text-[var(--ink)]">
                    {lang === 'tr' ? 'Çıktıyı Başka Araca Gönder' : 'Send Output to Tool'}
                  </span>
                </div>
                {onHideChainBar && (
                  <button
                    type="button"
                    onClick={onHideChainBar}
                    title={lang === 'tr' ? 'Bu paneli gizle' : 'Hide this panel'}
                    aria-label={lang === 'tr' ? 'Bu paneli gizle' : 'Hide this panel'}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)] active:scale-95"
                  >
                    <EyeOff className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {targets.map((target) => (
                  <button
                    key={target.id}
                    type="button"
                    onClick={() => onChainToStudio(target.id)}
                    className="flex min-h-[42px] flex-1 basis-[calc(50%-0.375rem)] items-center justify-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1.5 text-center text-[11px] font-bold leading-tight break-normal text-[var(--ink)] transition-colors hover:border-[var(--accent)] active:scale-[0.98] sm:basis-auto"
                  >
                    <span className="break-normal">{target.label}</span>
                    {target.primary && <ArrowRight className="h-3 w-3 shrink-0 text-[var(--accent-text)]" />}
                  </button>
                ))}
              </div>
            </div>
          );
        })()}

      {/* Action Hierarchy: Primary rounded-2xl CTA, Secondary tonal, Tertiary bordered/ghost */}
      <div className="mt-6 space-y-2.5">
        <button
          type="button"
          onClick={onDownloadAll}
          className="morph-accent-btn flex min-h-[50px] w-full min-w-0 items-center justify-center gap-2 rounded-2xl px-4 py-2 text-center text-sm font-bold leading-tight break-normal shadow-md transition-transform active:scale-[0.98]"
        >
          {nativeApp ? <FolderDown className="h-4.5 w-4.5 shrink-0" /> : <Download className="h-4.5 w-4.5 shrink-0" />}
          <span>{downloadAllLabel}</span>
        </button>
        {canZipAll && (
          <button
            type="button"
            disabled={zippingAll}
            onClick={() => void handleDownloadAllAsZip()}
            className="flex min-h-[46px] w-full min-w-0 items-center justify-center gap-2 rounded-2xl border border-[var(--accent)]/45 bg-[var(--surface)] px-4 py-2 text-center text-sm font-bold leading-tight break-normal text-[var(--ink)] transition-colors hover:border-[var(--accent)] active:scale-[0.98] disabled:opacity-60"
          >
            {zippingAll ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[var(--accent-text)]" />
            ) : (
              <FileArchive className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
            )}
            <span>
              {zippingAll
                ? lang === 'tr'
                  ? 'ZIP hazırlanıyor…'
                  : 'Packing ZIP…'
                : lang === 'tr'
                  ? `Tümünü Tek ZIP Olarak İndir (${result.items.length})`
                  : `Download All as Single ZIP (${result.items.length})`}
            </span>
          </button>
        )}
        {zipError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="break-words leading-snug">{zipError}</span>
          </div>
        )}
        <div className={isNativeApp() ? 'grid grid-cols-1 gap-2.5 min-[340px]:grid-cols-2' : ''}>
          <button
            type="button"
            onClick={onOpenLibrary}
            className="flex min-h-[46px] w-full min-w-0 items-center justify-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-center text-sm font-semibold leading-tight break-normal text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
          >
            <FolderOpen className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
            <span>{t('OpenLibrary', lang)}</span>
          </button>
          {isNativeApp() && (
            <button
              type="button"
              onClick={() => void MorphEnginesNative.openDownloadsFolder()}
              className="flex min-h-[46px] w-full min-w-0 items-center justify-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-center text-sm font-semibold leading-tight break-normal text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
            >
              <FolderOpen className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
              <span>{lang === 'tr' ? 'Klasörü Aç' : 'Open Folder'}</span>
            </button>
          )}
        </div>
        <div className={onKeepFiles ? 'grid grid-cols-1 gap-2.5 pt-0.5 min-[340px]:grid-cols-2' : 'pt-0.5'}>
          {onKeepFiles && (
            <button
              type="button"
              onClick={onKeepFiles}
              className="flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2 text-center text-xs font-semibold leading-tight break-normal text-[var(--ink)] transition-all hover:border-[var(--accent)] active:scale-[0.98]"
            >
              {lang === 'tr' ? 'Dosyaları Koru' : 'Keep Files'}
            </button>
          )}
          <button
            type="button"
            onClick={onNewTask}
            className="flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/[0.08] px-3 py-2 text-center text-xs font-semibold leading-tight break-normal text-[var(--accent-text)] transition-all hover:border-[var(--accent)] hover:bg-[var(--accent)]/[0.14] active:scale-[0.98]"
          >
            {t('NewTask', lang)}
          </button>
        </div>
      </div>

      {/* Inline Full-Screen Quick Preview Modal */}
      {previewItem && previewKind === 'pdf' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={previewItem.item.name}
          /* Roadmap Stage 4 #4: Use standardized --scrim-lightbox token */
          className="fixed inset-0 z-[80] flex items-center justify-center bg-[var(--scrim-lightbox,rgba(0,0,0,0.88))] px-safe pt-safe pb-safe backdrop-blur-sm sm:pt-[max(1rem,var(--morph-safe-top))] sm:pb-[max(1rem,var(--morph-safe-bottom))] sm:pl-[max(1rem,var(--morph-safe-left))] sm:pr-[max(1rem,var(--morph-safe-right))]"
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
              ? 'items-center justify-center bg-[var(--scrim-modal,rgba(0,0,0,0.72))] backdrop-blur-sm'
              : 'bg-[var(--scrim-lightbox,rgba(0,0,0,0.90))] backdrop-blur-md'
          }`}
          onClick={closePreview}
        >
          {!isVideoFallbackPopup && (
            <div className="flex shrink-0 items-center justify-between gap-3 pb-3 text-white" onClick={(e) => e.stopPropagation()}>
              <div className="min-w-0">
                <LongPressTruncatedText
                  text={previewItem.item.name}
                  lang={lang}
                  as="p"
                  className="truncate text-sm font-semibold"
                />
                <p className="font-mono-num text-[11px] text-white/55">
                  {formatBytes(previewItem.item.size)}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => onDownloadItem(previewItem.item)}
                  className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white transition hover:bg-white/18 active:scale-95"
                  aria-label={singleSaveLabel}
                  title={singleSaveLabel}
                >
                  {nativeApp ? <FolderDown className="h-4.5 w-4.5" /> : <Download className="h-4.5 w-4.5" />}
                </button>
                <button
                  type="button"
                  onClick={closePreview}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white transition hover:bg-white/18 active:scale-95"
                  aria-label={t('Close', lang)}
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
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
                className="max-h-full max-w-full rounded-2xl object-contain"
              />
            ) : previewKind === 'video' ? (
              previewVideoError ? (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="relative w-full max-w-sm rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 text-[var(--ink)] shadow-2xl"
                >
                  <button
                    type="button"
                    onClick={closePreview}
                    aria-label={t('Close', lang)}
                    className="absolute top-4 right-4 flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/12 text-[var(--accent-text,var(--accent))] transition hover:bg-[var(--accent)]/20 active:scale-95"
                  >
                    <X className="h-5 w-5" />
                  </button>
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--inset)] text-[var(--ink)]">
                    <Film className="h-6 w-6" />
                  </div>
                  <div className="mt-4 text-center">
                    <LongPressTruncatedText
                      text={previewItem.item.name}
                      lang={lang}
                      as="p"
                      className="line-clamp-2 break-words text-sm font-semibold leading-snug text-[var(--ink)]"
                    />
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
                        className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-[color-mix(in_srgb,var(--accent-single-ink,#ffffff)_20%,transparent)] bg-[var(--accent-btn-start,var(--accent))] px-4 py-2.5 text-center text-xs font-bold leading-tight break-normal text-[var(--accent-single-ink)] transition active:scale-[0.98]"
                      >
                        <ExternalLink className="h-4 w-4 shrink-0" />
                        <span>{lang === 'tr' ? 'Sistem Oynatıcısında Aç' : 'Open in System Player'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onDownloadItem(previewItem.item)}
                        className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-[color-mix(in_srgb,var(--accent-single-ink,#ffffff)_20%,transparent)] bg-[var(--accent-btn-start,var(--accent))] px-4 py-2.5 text-center text-xs font-bold leading-tight break-normal text-[var(--accent-single-ink)] transition active:scale-[0.98]"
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
                  className="max-h-full max-w-full rounded-2xl bg-black"
                />
              )
            ) : (
              /* Roadmap Stage 1 #11: Theme-aware audio preview card fixes Light Mode 1.06:1 invisible icon */
              <div className="flex w-full max-w-md flex-col items-center gap-5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 text-[var(--ink)] shadow-2xl">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[var(--accent)]/25 bg-[var(--accent-soft)] text-[var(--accent-text)]">
                  <Music className="h-8 w-8" />
                </div>
                <div className="w-full text-center">
                  <LongPressTruncatedText
                    text={previewItem.item.name}
                    lang={lang}
                    as="p"
                    className="truncate text-sm font-bold text-[var(--ink)]"
                  />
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
    </div>
  );
};

export const ErrorView: React.FC<{
  message: string;
  lang: Lang;
  title?: string;
  reportCode?: string;
  nextStep?: string;
  onDismiss: () => void;
  onShowToast?: (msg: string) => void;
}> = ({message, lang, title, reportCode, nextStep, onDismiss, onShowToast}) => {
  const [copied, setCopied] = React.useState(false);
  const [showDetails, setShowDetails] = React.useState(false);
  const [latestText, setLatestText] = React.useState<string>('');

  React.useEffect(() => {
    import('../engine/downloadDiagnostics').then((mod) => {
      const latest = mod.loadDiagnosticReports()[0];
      if (latest && Date.now() - latest.createdAt < 5 * 60 * 1000) {
        setLatestText(mod.formatSingleReportText(latest));
      } else {
        setLatestText(
          `=== MORPH HATA RAPORU ===\nMesaj: ${message}\nTarih: ${new Date().toISOString()}\n=========================`
        );
      }
    });
  }, [message]);

  const handleCopyReport = async () => {
    const mod = await import('../engine/downloadDiagnostics');
    const text = latestText || mod.formatDiagnosticSummaryBundle(1);
    const ok = await mod.copyDiagnosticText(text);
    if (ok) {
      setCopied(true);
      onShowToast?.(t('DiagnosticCopiedToast', lang));
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleShareReport = async () => {
    const mod = await import('../engine/downloadDiagnostics');
    const text = latestText || mod.formatDiagnosticSummaryBundle(1);
    await mod.shareDiagnosticText(text);
  };

  return (
    <div className="mx-auto flex min-h-[70vh] w-full max-w-lg flex-col items-center justify-center overflow-x-hidden px-4 py-8 text-center sm:px-5">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[var(--danger)]/35 bg-[var(--danger)]/10 text-[var(--danger)]">
        <AlertTriangle className="h-7 w-7" />
      </div>
      <h2 className="mt-5 break-normal text-xl font-bold text-[var(--ink)]">
        {title || t('ProcessFailed', lang)}
      </h2>
      {reportCode && (
        <span className="font-mono-num mt-2 inline-flex items-center rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1 text-[11px] font-bold text-[var(--accent-text)]">
          {lang === 'tr' ? `Rapor Kodu: ${reportCode}` : `Report Code: ${reportCode}`}
        </span>
      )}
      <p className="mt-2.5 break-words text-sm leading-relaxed text-[var(--muted)]">{message}</p>
      {nextStep && (
        <div className="mt-3 w-full max-w-md rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5 text-left text-xs leading-relaxed text-[var(--ink)]">
          <span className="font-bold text-[var(--accent-text)]">
            {lang === 'tr' ? 'Önerilen sonraki adım: ' : 'Suggested next step: '}
          </span>
          <span>{nextStep}</span>
        </div>
      )}

      <div className="mt-5 flex w-full max-w-sm flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={handleCopyReport}
          className="flex min-h-[44px] min-w-[130px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--accent)]/45 bg-[var(--inset)] px-3 py-2 text-xs font-semibold leading-tight break-normal text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
        >
          <Check className={`h-3.5 w-3.5 shrink-0 text-[var(--accent-text)] ${copied ? 'opacity-100' : 'opacity-70'}`} />
          <span>{copied ? (lang === 'tr' ? 'Kopyalandı!' : 'Copied!') : t('CopyErrorReportBtn', lang)}</span>
        </button>
        <button
          type="button"
          onClick={handleShareReport}
          className="flex min-h-[44px] min-w-[130px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2 text-xs font-semibold leading-tight break-normal text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
        >
          <Share2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
          <span>{t('ShareDiagnosticBtn', lang)}</span>
        </button>
      </div>

      {latestText && (
        <div className="mt-3 w-full max-w-md">
          <button
            type="button"
            onClick={() => setShowDetails((s) => !s)}
            className="min-h-[36px] rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs font-semibold text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)]"
          >
            {showDetails ? t('HideDiagnosticLogs', lang) : t('ShowDiagnosticLogs', lang)}
          </button>
          {showDetails && (
            <pre className="mt-2.5 max-h-48 overflow-auto rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3 text-left font-mono text-[11px] leading-relaxed text-[var(--muted)] whitespace-pre-wrap break-words">
              {latestText}
            </pre>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={onDismiss}
        className="morph-accent-btn mt-6 min-h-[48px] w-full max-w-xs rounded-2xl px-8 text-sm font-bold"
      >
        {t('Done', lang)}
      </button>
    </div>
  );
};
