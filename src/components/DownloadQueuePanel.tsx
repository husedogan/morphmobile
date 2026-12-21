import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  Film,
  Loader2,
  Music,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {Lang} from '../data/i18n';
import {formatBytes} from '../data/models';
import {
  DownloadQueueSnapshot,
  PersistentQueueItem,
  cancelQueueItem,
  clearCompletedQueueItems,
  clearQueue as clearPersistentQueue,
  computeQueueSummary,
  dismissQueueScheduleNotice,
  moveQueueItem,
  removeQueueItem,
  retryFailedQueueItems,
  retryQueueItem,
  setAllQueueItemsSelected,
  toggleQueueItemMode,
  toggleQueueItemSelected,
  toggleQueuePause,
  stopQueue as stopPersistentQueue,
} from '../engine/downloadQueueStore';
import {LongPressTruncatedText} from './LongPressFullName';

type QueueFilterId = 'all' | 'pending' | 'active' | 'done' | 'error';

function formatQueueSpeed(bps: number | undefined, isTr: boolean): string {
  if (!bps || bps <= 0 || !Number.isFinite(bps)) return '';
  return `${formatBytes(bps)}/${isTr ? 'sn' : 's'}`;
}

function formatQueuePhaseLabel(item: PersistentQueueItem, isTr: boolean): string {
  if (item.status === 'done') {
    if (item.skippedDuplicate) return isTr ? 'Yinelenen' : 'Duplicate';
    return isTr ? 'Tamamlandı' : 'Done';
  }
  if (item.status === 'error') {
    return isTr ? 'Hata' : 'Error';
  }
  if (item.status === 'pending') {
    return isTr ? 'Bekliyor' : 'Pending';
  }
  switch (item.phase) {
    case 'resolving':
      return isTr ? 'Hazırlık' : 'Prep';
    case 'analyzing':
      return isTr ? 'Analiz' : 'Analyze';
    case 'merging':
      return isTr ? 'Birleştirme' : 'Merging';
    case 'finalizing':
      return isTr ? 'Sonlandırma' : 'Finalizing';
    case 'retrying':
      return item.retryCount && item.maxRetries
        ? isTr
          ? `Tekrar ${item.retryCount}/${item.maxRetries}`
          : `Retry ${item.retryCount}/${item.maxRetries}`
        : isTr
          ? 'Tekrar'
          : 'Retrying';
    case 'rate_limited':
      return isTr ? '429 Bekleme' : '429 Wait';
    case 'offline_wait':
      return isTr ? 'Ağ Bekleniyor' : 'Waiting Net';
    default:
      return isTr ? 'Aktarım' : 'Downloading';
  }
}

export interface DownloadQueueBannerProps {
  queueSnap: DownloadQueueSnapshot;
  lang: Lang;
  isOnQueueTab: boolean;
  onOpenQueueTab: () => void;
  onCancelAll?: () => void;
}

export const DownloadQueueBanner: React.FC<DownloadQueueBannerProps> = ({
  queueSnap,
  lang,
  isOnQueueTab,
  onOpenQueueTab,
  onCancelAll,
}) => {
  const isTr = lang === 'tr';
  const summary = useMemo(() => computeQueueSummary(queueSnap), [queueSnap]);

  if (!queueSnap.running && !queueSnap.paused) {
    return null;
  }

  const speedText = formatQueueSpeed(summary.totalSpeedBps, isTr);
  const completedOrTotal = `${summary.done}/${summary.selected || summary.total}`;

  return (
    <div
      role="status"
      aria-live="polite"
      className="mt-3 rounded-2xl border border-[var(--accent)]/40 bg-[var(--surface)] p-3 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span
            aria-hidden="true"
            className={`h-2.5 w-2.5 shrink-0 rounded-full ${
              queueSnap.paused ? 'bg-amber-500' : 'animate-pulse bg-[var(--accent)]'
            }`}
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="text-xs font-extrabold text-[var(--ink)]">
                {queueSnap.paused
                  ? isTr
                    ? 'Kuyruk duraklatıldı'
                    : 'Queue paused'
                  : isTr
                    ? 'Arka plan kuyruğu aktif'
                    : 'Background queue active'}
              </span>
              <span className="font-mono-num text-[11px] font-bold text-[var(--accent-text)]">
                {completedOrTotal} · %{summary.overallPct}
              </span>
              {speedText && !queueSnap.paused && (
                <span className="font-mono-num text-[11px] font-semibold text-[var(--muted)]">
                  · {speedText}
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-[11px] text-[var(--muted)]">
              {queueSnap.paused
                ? summary.active > 0
                  ? isTr
                    ? 'Aktif indirme bitince sıradakiler bekleyecek'
                    : 'Waiting after active download finishes'
                  : isTr
                    ? 'Devam etmek için oynat butonuna dokun'
                    : 'Tap resume to continue pending items'
                : summary.active > 0
                  ? isTr
                    ? `${summary.active} aktif indirme · ${summary.pending} bekliyor`
                    : `${summary.active} active · ${summary.pending} pending`
                  : isTr
                    ? 'Sıradaki bağlantı hazırlanıyor…'
                    : 'Preparing next link…'}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {!isOnQueueTab && (
            <button
              type="button"
              onClick={onOpenQueueTab}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-[11px] font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
            >
              <span>{isTr ? 'Kuyruk' : 'Queue'}</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          )}
          <button
            type="button"
            onClick={() => toggleQueuePause()}
            aria-label={queueSnap.paused ? (isTr ? 'Devam et' : 'Resume') : isTr ? 'Duraklat' : 'Pause'}
            title={
              queueSnap.paused
                ? isTr
                  ? 'Devam et'
                  : 'Resume'
                : isTr
                  ? 'Aktif bitince duraklat'
                  : 'Pause after active'
            }
            className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-xl border border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent-text)] transition-colors hover:opacity-90"
          >
            {queueSnap.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => stopPersistentQueue(() => onCancelAll?.())}
            aria-label={isTr ? 'Kuyruğu durdur' : 'Stop queue'}
            title={isTr ? 'Durdur' : 'Stop'}
            className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-xl border border-[var(--danger)]/45 bg-[var(--danger)]/12 text-[var(--danger)] transition-colors hover:bg-[var(--danger)]/20"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--inset)]">
        <div
          className={`h-full rounded-full transition-[width] duration-300 ${
            queueSnap.paused ? 'bg-amber-500' : 'bg-[var(--accent)]'
          }`}
          style={{width: `${Math.max(4, summary.overallPct)}%`}}
        />
      </div>
    </div>
  );
};

export interface DownloadQueuePanelProps {
  queueSnap: DownloadQueueSnapshot;
  queuePasteText: string;
  onChangeQueuePasteText: (value: string) => void;
  onAddQueueUrls: () => void;
  onStartQueue: () => void | Promise<void>;
  onCancelAll?: () => void;
  onChangeConcurrency: (n: 1 | 2 | 3) => void;
  defaultVideoQuality: string;
  defaultAudioQuality: string;
  lang: Lang;
  errorCard?: React.ReactNode;
}

export const DownloadQueuePanel: React.FC<DownloadQueuePanelProps> = ({
  queueSnap,
  queuePasteText,
  onChangeQueuePasteText,
  onAddQueueUrls,
  onStartQueue,
  onCancelAll,
  onChangeConcurrency,
  defaultVideoQuality,
  defaultAudioQuality,
  lang,
  errorCard,
}) => {
  const isTr = lang === 'tr';
  const [filter, setFilter] = useState<QueueFilterId>('all');
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const queue = queueSnap.items;
  const queueRunning = queueSnap.running;
  const queuePaused = queueSnap.paused;
  const queueConcurrency = queueSnap.concurrency;

  const summary = useMemo(() => computeQueueSummary(queueSnap), [queueSnap]);
  const allSelected = queue.length > 0 && queue.every((q) => q.selected);

  const filteredQueue = useMemo(() => {
    switch (filter) {
      case 'pending':
        return queue.filter((q) => q.status === 'pending');
      case 'active':
        return queue.filter((q) => q.status === 'downloading');
      case 'done':
        return queue.filter((q) => q.status === 'done');
      case 'error':
        return queue.filter((q) => q.status === 'error');
      default:
        return queue;
    }
  }, [queue, filter]);

  const filterChips: Array<{id: QueueFilterId; label: string; count: number}> = [
    {id: 'all', label: isTr ? 'Tümü' : 'All', count: summary.total},
    {id: 'pending', label: isTr ? 'Bekleyen' : 'Pending', count: summary.pending},
    {id: 'active', label: isTr ? 'Aktif' : 'Active', count: summary.active},
    {id: 'done', label: isTr ? 'Tamam' : 'Done', count: summary.done},
    {id: 'error', label: isTr ? 'Hatalı' : 'Failed', count: summary.failed},
  ];

  const handleRetryFailedAndRun = () => {
    retryFailedQueueItems();
    if (!queueRunning) {
      void onStartQueue();
    }
  };

  const handleRetrySingleItem = (id: string) => {
    retryQueueItem(id);
    if (!queueRunning) {
      void onStartQueue();
    }
  };

  const speedText = formatQueueSpeed(summary.totalSpeedBps, isTr);

  return (
    <div className="mt-4 space-y-4">
      {errorCard}

      {/* Schedule / Charging / Wi-Fi Guard Notice */}
      {queueSnap.scheduleNotice && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-amber-500/45 bg-amber-500/12 px-3.5 py-3 text-xs text-amber-800 dark:text-amber-300"
        >
          <Clock className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="min-w-0 flex-1 leading-snug font-semibold">{queueSnap.scheduleNotice}</p>
          <button
            type="button"
            onClick={() => dismissQueueScheduleNotice()}
            aria-label={isTr ? 'Uyarıyı kapat' : 'Dismiss notice'}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-500/35 bg-amber-500/10 text-amber-800 hover:bg-amber-500/20 dark:text-amber-300"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Add Multiple Links Card */}
      <div className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-bold text-[var(--ink)]">
            {isTr ? 'Çoklu Bağlantı / Oynatma Listesi Ekle' : 'Add Multiple Links / Playlist'}
          </p>
          <span className="rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--muted)]">
            [001-020]
          </span>
        </div>
        <textarea
          rows={3}
          value={queuePasteText}
          onChange={(e) => onChangeQueuePasteText(e.target.value)}
          placeholder={
            isTr
              ? 'Her satıra bir bağlantı yapıştır:\nhttps://youtu.be/...\nhttps://instagram.com/reel/...'
              : 'Paste one URL per line:\nhttps://youtu.be/...\nhttps://instagram.com/reel/...'
          }
          className="mt-2 w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] p-3 font-mono text-xs text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
        />
        <div className="mt-2.5 flex items-center gap-2">
          <button
            type="button"
            onClick={onAddQueueUrls}
            className="morph-accent-btn flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl text-xs font-bold"
          >
            <Plus className="h-4 w-4" />
            <span>{isTr ? 'Kuyruğa Ekle' : 'Add to Queue'}</span>
          </button>
          {queue.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmClearOpen((prev) => !prev)}
              aria-expanded={confirmClearOpen}
              className="flex h-[42px] items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs font-bold text-[var(--danger)] transition-colors hover:border-[var(--danger)]/50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{isTr ? 'Temizle' : 'Clear'}</span>
            </button>
          )}
        </div>

        {/* Inline Clear Confirmation */}
        {confirmClearOpen && queue.length > 0 && (
          <div className="mt-2.5 flex items-center justify-between gap-2.5 rounded-2xl border border-[var(--danger)]/45 bg-[var(--danger)]/10 px-3 py-2.5">
            <div className="min-w-0 flex-1 text-xs leading-snug text-[var(--ink)]">
              <p className="font-bold">
                {isTr
                  ? `Kuyruktaki ${queue.length} öğe silinsin mi?`
                  : `Clear all ${queue.length} items from queue?`}
              </p>
              <p className="text-[11px] text-[var(--muted)]">
                {queueRunning
                  ? isTr
                    ? 'Aktif indirmeler durdurulur ve liste boşaltılır.'
                    : 'Active downloads will be stopped and list cleared.'
                  : isTr
                    ? 'İndirilmiş dosyalar kitaplıkta korunur.'
                    : 'Downloaded files remain safe in Library.'}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                aria-label={isTr ? 'İptal' : 'Cancel'}
                title={isTr ? 'İptal' : 'Cancel'}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] transition-colors hover:text-[var(--ink)]"
              >
                <X className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  clearPersistentQueue(() => onCancelAll?.());
                  setConfirmClearOpen(false);
                }}
                aria-label={isTr ? 'Evet, kuyruğu temizle' : 'Confirm clear queue'}
                title={isTr ? 'Evet, Temizle' : 'Yes, Clear'}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--danger)]/60 bg-[var(--danger)] text-white transition-opacity hover:opacity-90"
              >
                <Check className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Queue List & Controls Card */}
      {queue.length > 0 && (
        <div className="space-y-3 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4">
          {/* Top Header: Live Summary + Concurrency */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono-num text-xs font-extrabold text-[var(--ink)]">
                  {isTr
                    ? `Kuyruk (${summary.selected}/${summary.total} seçili)`
                    : `Queue (${summary.selected}/${summary.total} selected)`}
                </span>
                {speedText && queueRunning && !queuePaused && (
                  <span className="font-mono-num rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-text)]">
                    {speedText}
                  </span>
                )}
              </div>
              <p className="mt-0.5 font-mono-num text-[11px] text-[var(--muted)]">
                {isTr
                  ? `${summary.done} tamam · ${summary.active} aktif · ${summary.pending} bekliyor${summary.failed > 0 ? ` · ${summary.failed} hata` : ''}`
                  : `${summary.done} done · ${summary.active} active · ${summary.pending} pending${summary.failed > 0 ? ` · ${summary.failed} failed` : ''}`}
              </p>
            </div>

            {/* 1x / 2x / 3x Concurrency Toggle */}
            <div className="flex items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] p-1">
              <span className="px-1.5 text-[10px] font-bold text-[var(--muted)]">
                {isTr ? 'Eşzamanlı' : 'Parallel'}
              </span>
              {([1, 2, 3] as const).map((n) => {
                const active = queueConcurrency === n;
                return (
                  <button
                    key={n}
                    type="button"
                    disabled={queueRunning}
                    onClick={() => onChangeConcurrency(n)}
                    className={`font-mono-num min-h-[32px] min-w-[34px] rounded-lg border px-2 text-[11px] font-bold transition-colors disabled:opacity-50 ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)]'
                        : 'border-transparent text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {n}×
                  </button>
                );
              })}
            </div>
          </div>

          {/* Aggregate Progress Bar */}
          {(queueRunning || summary.done > 0) && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-[var(--muted)]">
                  {queuePaused
                    ? isTr
                      ? 'Duraklatıldı · aktif indirme bitince bekler'
                      : 'Paused · waits after active finishes'
                    : queueRunning
                      ? isTr
                        ? 'Genel ilerleme'
                        : 'Overall progress'
                      : isTr
                        ? 'Kuyruk ilerlemesi'
                        : 'Queue progress'}
                </span>
                <span className="font-mono-num font-extrabold text-[var(--ink)]">
                  %{summary.overallPct}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--inset)]">
                <div
                  className={`h-full rounded-full transition-[width] duration-300 ${
                    queuePaused ? 'bg-amber-500' : 'bg-[var(--accent)]'
                  }`}
                  style={{width: `${summary.overallPct}%`}}
                />
              </div>
            </div>
          )}

          {/* Filter Strip */}
          <div className="flex flex-wrap items-center gap-1.5">
            {filterChips.map((chip) => {
              if (chip.id !== 'all' && chip.count === 0 && filter !== chip.id) return null;
              const active = filter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setFilter(chip.id)}
                  className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold transition-colors ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)]'
                      : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  <span>{chip.label}</span>
                  <span className="font-mono-num text-[10px] opacity-80">{chip.count}</span>
                </button>
              );
            })}
          </div>

          {/* Action Bar: Select All + Clear Completed + Retry Failed + Start / Pause / Stop */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={queueRunning}
              onClick={() => setAllQueueItemsSelected(!allSelected)}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)] disabled:opacity-45"
            >
              {allSelected ? (
                <Square className="h-3.5 w-3.5 text-[var(--muted)]" />
              ) : (
                <CheckSquare className="h-3.5 w-3.5 text-[var(--accent-text)]" />
              )}
              <span className="break-normal">
                {allSelected
                  ? isTr
                    ? 'Seçimi Kaldır'
                    : 'Clear Selection'
                  : isTr
                    ? 'Tümünü Seç'
                    : 'Select All'}
              </span>
            </button>

            {summary.done > 0 && (
              <button
                type="button"
                onClick={() => clearCompletedQueueItems()}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 text-xs font-bold text-emerald-700 transition-colors hover:bg-emerald-500/18 dark:text-emerald-400"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span className="break-normal">
                  {isTr ? `Tamamlananları Sil (${summary.done})` : `Clear Done (${summary.done})`}
                </span>
              </button>
            )}

            {summary.failed > 0 && (
              <button
                type="button"
                onClick={handleRetryFailedAndRun}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-500/45 bg-amber-500/12 px-3 text-xs font-bold text-amber-700 transition-colors hover:bg-amber-500/20 dark:text-amber-400"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span className="break-normal">
                  {isTr ? `Hatalıları Tekrar Dene (${summary.failed})` : `Retry Failed (${summary.failed})`}
                </span>
              </button>
            )}

            {queueRunning ? (
              <div className="ml-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleQueuePause()}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--accent)] bg-[var(--accent)]/15 px-3 text-xs font-bold text-[var(--accent-text)]"
                >
                  {queuePaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                  <span className="break-normal">
                    {queuePaused ? (isTr ? 'Devam Et' : 'Resume') : isTr ? 'Duraklat' : 'Pause'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => stopPersistentQueue(() => onCancelAll?.())}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--danger)]/50 bg-[var(--danger)]/12 px-3 text-xs font-bold text-[var(--danger)]"
                >
                  <X className="h-3.5 w-3.5" />
                  <span className="break-normal">{isTr ? 'Durdur' : 'Stop'}</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={!queue.some((q) => q.selected && q.status === 'pending')}
                onClick={() => void onStartQueue()}
                className="morph-accent-btn ml-auto flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 text-xs font-bold disabled:opacity-45"
              >
                <Play className="h-3.5 w-3.5" />
                <span className="break-normal">
                  {isTr ? 'Kuyruğu Başlat' : 'Start Queue'}
                </span>
              </button>
            )}
          </div>

          {/* Per-Item Cards */}
          <div className="max-h-[420px] space-y-2 overflow-y-auto pr-0.5">
            {filteredQueue.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--line)] bg-[var(--inset)] px-3 py-5 text-center text-xs text-[var(--muted)]">
                {isTr ? 'Bu filtrede öğe yok.' : 'No items in this filter.'}
              </div>
            ) : (
              filteredQueue.map((item) => {
                const origIdx = queue.findIndex((q) => q.id === item.id);
                const isDownloading = item.status === 'downloading';
                const isDone = item.status === 'done';
                const isError = item.status === 'error';
                const phaseLabel = formatQueuePhaseLabel(item, isTr);
                const itemPct = Math.max(0, Math.min(100, Math.round(item.percent ?? (isDone ? 100 : 0))));
                const itemSpeed = formatQueueSpeed(item.speedBps, isTr);
                const itemBytes =
                  item.bytesLoaded && item.bytesTotal && item.bytesTotal > 0
                    ? `${formatBytes(item.bytesLoaded)} / ${formatBytes(item.bytesTotal)}`
                    : item.bytesLoaded && item.bytesLoaded > 0
                      ? formatBytes(item.bytesLoaded)
                      : '';

                return (
                  <div
                    key={item.id}
                    className={`rounded-2xl border p-2.5 transition-colors ${
                      isDownloading
                        ? 'border-[var(--accent)]/55 bg-[var(--inset)]'
                        : isError
                          ? 'border-[var(--danger)]/40 bg-[var(--inset)]'
                          : 'border-[var(--line)] bg-[var(--inset)]'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      {/* Checkbox */}
                      <button
                        type="button"
                        disabled={isDownloading}
                        onClick={() => toggleQueueItemSelected(item.id)}
                        aria-label={isTr ? 'Öğeyi seç' : 'Select item'}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)]/80 text-[var(--accent-text)] transition-colors hover:border-[var(--accent)]/50 disabled:opacity-50"
                      >
                        {item.selected ? (
                          <CheckSquare className="h-4 w-4" />
                        ) : (
                          <Square className="h-4 w-4 text-[var(--muted)]" />
                        )}
                      </button>

                      {/* Main Metadata */}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <LongPressTruncatedText
                            as="p"
                            lang={lang}
                            text={item.title || item.url}
                            className="min-w-0 flex-1 truncate text-xs font-bold text-[var(--ink)]"
                          />
                        </div>

                        <p className="mt-0.5 truncate font-mono text-[10px] text-[var(--muted)]">
                          {item.url}
                        </p>

                        {/* Format toggle + Status badge */}
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isDownloading}
                            onClick={() =>
                              toggleQueueItemMode(item.id, defaultVideoQuality, defaultAudioQuality)
                            }
                            title={isTr ? 'Video / Ses değiştir' : 'Toggle Video / Audio'}
                            className="inline-flex items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--surface)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)] disabled:opacity-60"
                          >
                            {item.format === 'audio' ? (
                              <Music className="h-2.5 w-2.5 text-[var(--accent-text)]" />
                            ) : (
                              <Film className="h-2.5 w-2.5 text-[var(--accent-text)]" />
                            )}
                            <span>{item.format === 'audio' ? 'MP3' : 'MP4'}</span>
                            {item.quality && (
                              <span className="font-mono-num text-[var(--muted)]">
                                · {item.quality}
                              </span>
                            )}
                          </button>

                          <span
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                              isDone
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                                : isDownloading
                                  ? item.phase === 'retrying'
                                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                    : 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                                  : isError
                                    ? 'bg-red-500/15 text-red-700 dark:text-red-400'
                                    : 'bg-[var(--surface)] text-[var(--muted)]'
                            }`}
                          >
                            {isDownloading && <Loader2 className="h-2.5 w-2.5 animate-spin" />}
                            {isDone && <CheckCircle2 className="h-2.5 w-2.5" />}
                            {isError && <AlertTriangle className="h-2.5 w-2.5" />}
                            <span>{phaseLabel}</span>
                          </span>
                        </div>
                      </div>

                      {/* Right Controls */}
                      <div className="flex shrink-0 items-center gap-1">
                        {!queueRunning && filter === 'all' && queue.length > 1 && (
                          <div className="flex flex-col gap-0.5">
                            <button
                              type="button"
                              disabled={origIdx <= 0}
                              onClick={() => moveQueueItem(item.id, 'up')}
                              aria-label={isTr ? 'Yukarı taşı' : 'Move up'}
                              className="flex h-5 w-5 items-center justify-center rounded border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)] disabled:opacity-30"
                            >
                              <ChevronUp className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              disabled={origIdx < 0 || origIdx >= queue.length - 1}
                              onClick={() => moveQueueItem(item.id, 'down')}
                              aria-label={isTr ? 'Aşağı taşı' : 'Move down'}
                              className="flex h-5 w-5 items-center justify-center rounded border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)] disabled:opacity-30"
                            >
                              <ChevronDown className="h-3 w-3" />
                            </button>
                          </div>
                        )}

                        {isDownloading && (
                          <button
                            type="button"
                            onClick={() => cancelQueueItem(item.id)}
                            aria-label={isTr ? 'Bu indirmeyi iptal et' : 'Cancel this download'}
                            title={isTr ? 'İptal et' : 'Cancel item'}
                            className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-500/45 bg-amber-500/12 text-amber-700 transition-colors hover:bg-amber-500/20 dark:text-amber-300"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}

                        {isError && (
                          <button
                            type="button"
                            onClick={() => handleRetrySingleItem(item.id)}
                            aria-label={isTr ? 'Tekrar dene' : 'Retry item'}
                            title={isTr ? 'Tekrar dene' : 'Retry'}
                            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent-text)] transition-colors hover:opacity-90"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => removeQueueItem(item.id)}
                          aria-label={isTr ? 'Kaldır' : 'Remove'}
                          title={isTr ? 'Kaldır' : 'Remove'}
                          className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)]/80 text-[var(--muted)] transition-colors hover:border-[var(--danger)]/50 hover:text-[var(--danger)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Live Per-Item Progress Bar & Telemetry */}
                    {isDownloading && (
                      <div className="mt-2 space-y-1 pl-11">
                        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[10px]">
                          <span className="min-w-0 flex-1 truncate font-medium text-[var(--muted)]">
                            {item.stepText || phaseLabel}
                          </span>
                          <span className="font-mono-num shrink-0 font-bold text-[var(--ink)]">
                            {itemBytes ? `${itemBytes} · ` : ''}
                            {itemSpeed ? `${itemSpeed} · ` : ''}%{itemPct}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface)]">
                          <div
                            className={`h-full rounded-full transition-[width] duration-200 ${
                              item.phase === 'retrying' ? 'bg-amber-500' : 'bg-[var(--accent)]'
                            }`}
                            style={{width: `${Math.max(3, itemPct)}%`}}
                          />
                        </div>
                      </div>
                    )}

                    {/* Error Detail */}
                    {isError && item.error && (
                      <p className="mt-1.5 break-normal pl-11 text-[11px] leading-snug text-[var(--danger)]">
                        {item.error}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
