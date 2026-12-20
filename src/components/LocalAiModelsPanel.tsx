import React, {useRef, useState} from 'react';
import {Cpu, Download, FolderUp, Loader2, Trash2, X} from 'lucide-react';
import {Lang} from '../data/i18n';
import {
  LocalAiModelId,
  clearAllLocalAiModels,
  deleteLocalAiModel,
  downloadLocalAiModel,
  getInstalledLocalAiTotalBytes,
  importLocalOnnxModel,
  listLocalAiModels,
} from '../engine/localAiManager';

export interface LocalAiModelsPanelProps {
  lang: Lang;
  onShowToast?: (msg: string) => void;
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const LocalAiModelsPanel: React.FC<LocalAiModelsPanelProps> = ({lang, onShowToast}) => {
  const isTr = lang === 'tr';
  const [models, setModels] = useState(() => listLocalAiModels());
  const [totalBytes, setTotalBytes] = useState(() => getInstalledLocalAiTotalBytes());
  const [downloadingId, setDownloadingId] = useState<LocalAiModelId | null>(null);
  const [progressPct, setProgressPct] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  const refresh = () => {
    setModels(listLocalAiModels());
    setTotalBytes(getInstalledLocalAiTotalBytes());
  };

  const handleDownload = async (id: LocalAiModelId) => {
    if (downloadingId) return;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setDownloadingId(id);
    setProgressPct(0);
    try {
      await downloadLocalAiModel(
        id,
        (pct) => setProgressPct(pct),
        ctrl.signal
      );
      refresh();
      onShowToast?.(isTr ? 'Yerel AI modeli önbelleğe indirildi.' : 'Local AI model cached on device.');
    } catch (err) {
      if ((err as {name?: string})?.name === 'AbortError') {
        onShowToast?.(isTr ? 'Model indirme iptal edildi.' : 'Model download cancelled.');
      } else {
        onShowToast?.(
          err instanceof Error
            ? err.message
            : isTr
              ? 'Model indirilemedi (ağ veya CORS engeli). İstersen .onnx dosyasını cihazdan yükleyebilirsin.'
              : 'Model download failed. You can also import a local .onnx file offline.'
        );
      }
    } finally {
      abortRef.current = null;
      setDownloadingId(null);
      setProgressPct(0);
    }
  };

  const handleImport = async (id: LocalAiModelId, file: File) => {
    try {
      await importLocalOnnxModel(id, file);
      refresh();
      onShowToast?.(isTr ? `${file.name} yerel önbelleğe eklendi.` : `${file.name} imported to local cache.`);
    } catch (err) {
      onShowToast?.(err instanceof Error ? err.message : isTr ? 'Dosya eklenemedi.' : 'Import failed.');
    }
  };

  const handleDelete = async (id: LocalAiModelId) => {
    await deleteLocalAiModel(id);
    refresh();
    onShowToast?.(isTr ? 'Model önbellekten silindi.' : 'Model removed from cache.');
  };

  return (
    <section
      data-setting-id="studio-local-ai"
      className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-3.5 sm:p-5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--accent-text)]">
            <Cpu className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-[14px] sm:text-base font-bold leading-tight text-[var(--ink)]">
              {isTr ? 'İsteğe Bağlı Yerel AI Modelleri' : 'Optional Local AI Models'}
            </h2>
            <p className="mt-0.5 text-[11px] leading-snug text-[var(--muted)]">
              {isTr
                ? `Varsayılan 0 MB · Kullanılan önbellek: ${formatMb(totalBytes)} · %100 cihaz içi`
                : `Default 0 MB · Cached: ${formatMb(totalBytes)} · 100% on-device`}
            </p>
          </div>
        </div>
        {totalBytes > 0 && (
          <button
            type="button"
            onClick={async () => {
              await clearAllLocalAiModels();
              refresh();
              onShowToast?.(isTr ? 'Tüm yerel AI modelleri temizlendi.' : 'Cleared all local AI models.');
            }}
            className="flex h-8 shrink-0 items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-[11px] font-bold text-[var(--danger)]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>{isTr ? 'Temizle' : 'Clear'}</span>
          </button>
        )}
      </div>

      <p className="rounded-xl border border-[var(--warn-border)] bg-[var(--warn-bg)] px-3 py-2 text-[11px] leading-snug text-[var(--warn-text)]">
        {isTr
          ? 'Not: Bu bölüm şu an model dosyalarını cihaz önbelleğine indirip yönetir. Araçlara doğrudan ONNX çalıştırma bağlantısı sonraki sürümde eklenecektir.'
          : 'Note: This panel currently downloads and manages model files in local cache. Direct ONNX runtime inference wiring is planned for a future release.'}
      </p>

      <div className="divide-y divide-[var(--line)]">
        {models.map((m) => {
          const isBusy = downloadingId === m.id;
          return (
            <div
              key={m.id}
              className="py-3 first:pt-1 last:pb-0 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[var(--ink)]">{isTr ? m.nameTr : m.nameEn}</p>
                  <p className="mt-0.5 text-[11px] text-[var(--muted)]">{isTr ? m.taskTr : m.taskEn}</p>
                  <p className="mt-1 font-mono text-[10px] text-[var(--muted)]">
                    {m.installed && m.installedRecord
                      ? `${isTr ? 'Kurulu' : 'Installed'} · ${formatMb(m.installedRecord.sizeBytes)}`
                      : `~${m.approxMb} MB · ${isTr ? 'İndirilmedi' : 'Not installed'}`}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {isBusy ? (
                    <button
                      type="button"
                      onClick={() => abortRef.current?.abort()}
                      className="flex h-8 items-center gap-1 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-2.5 text-[11px] font-bold text-[var(--danger)]"
                    >
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>{progressPct}%</span>
                      <X className="h-3 w-3" />
                    </button>
                  ) : m.installed ? (
                    <button
                      type="button"
                      onClick={() => void handleDelete(m.id)}
                      className="flex h-8 items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-bold text-[var(--danger)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{isTr ? 'Sil' : 'Delete'}</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={Boolean(downloadingId)}
                        onClick={() => void handleDownload(m.id)}
                        className="morph-accent-btn flex h-8 items-center gap-1 rounded-xl px-2.5 text-[11px] font-bold disabled:opacity-40"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>{isTr ? 'İndir' : 'Get'}</span>
                      </button>
                      <label
                        title={isTr ? 'Cihazdan .onnx yükle' : 'Import local .onnx'}
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"
                      >
                        <FolderUp className="h-3.5 w-3.5" />
                        <input
                          type="file"
                          accept=".onnx,.ort,.bin"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleImport(m.id, f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};

export default LocalAiModelsPanel;
