import React, {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {Copy, Download, Film, FolderSync, Sparkles, Trash2, Upload, X} from 'lucide-react';
import {
  AspectRatioPreset,
  ProjectFps,
  SavedNleProjectSummary,
  formatSecondsShort,
} from '../../engine/videoTimelineEngine';
import {useModalFocusTrap} from '../../utils/focusTrap';

export interface SocialProjectTemplate {
  id: string;
  labelTr: string;
  labelEn: string;
  aspectRatio: AspectRatioPreset;
  fps: ProjectFps;
  resolution: '1080' | '2160' | 'orig';
  meta: string;
}

export const SOCIAL_PROJECT_TEMPLATES: SocialProjectTemplate[] = [
  {
    id: 'reels',
    labelTr: 'Reels / TikTok',
    labelEn: 'Reels / TikTok',
    aspectRatio: '9:16',
    fps: 30,
    resolution: '1080',
    meta: '9:16 · 1080p · 30 FPS',
  },
  {
    id: 'shorts60',
    labelTr: 'Shorts Akıcı',
    labelEn: 'Shorts Smooth',
    aspectRatio: '9:16',
    fps: 60,
    resolution: '1080',
    meta: '9:16 · 1080p · 60 FPS',
  },
  {
    id: 'youtube',
    labelTr: 'YouTube Sinema',
    labelEn: 'YouTube Wide',
    aspectRatio: '16:9',
    fps: 30,
    resolution: '1080',
    meta: '16:9 · 1080p · 30 FPS',
  },
  {
    id: 'square',
    labelTr: 'Instagram Kare',
    labelEn: 'Square Feed',
    aspectRatio: '1:1',
    fps: 30,
    resolution: '1080',
    meta: '1:1 · 1080p · 30 FPS',
  },
];

interface ProjectsModalProps {
  open: boolean;
  isTr: boolean;
  isBusyPackage: boolean;
  savedProjects: SavedNleProjectSummary[];
  onClose: () => void;
  onExportMorph: () => void;
  onTriggerImportMorph: () => void;
  onTriggerRelinkVideo: () => void;
  onApplyTemplate: (tpl: SocialProjectTemplate) => void;
  onLoadProject: (summary: SavedNleProjectSummary) => void;
  onDuplicateProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
}

export const ProjectsModal: React.FC<ProjectsModalProps> = ({
  open,
  isTr,
  isBusyPackage,
  savedProjects,
  onClose,
  onExportMorph,
  onTriggerImportMorph,
  onTriggerRelinkVideo,
  onApplyTemplate,
  onLoadProject,
  onDuplicateProject,
  onDeleteProject,
}) => {
  const [pendingDelete, setPendingDelete] = useState<SavedNleProjectSummary | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useModalFocusTrap(dialogRef, open);

  useEffect(() => {
    if (!open) {
      setPendingDelete(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (pendingDelete) {
        setPendingDelete(null);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, pendingDelete, onClose]);

  if (!open || typeof document === 'undefined') return null;
  const tr = (t: string, e: string) => (isTr ? t : e);

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={tr('Projeler ve Şablonlar', 'Projects and Templates')}
      tabIndex={-1}
      onClick={() => {
        if (pendingDelete) {
          setPendingDelete(null);
        } else {
          onClose();
        }
      }}
      className="morph-studio-dark fixed inset-0 z-[90] flex items-end justify-center bg-black/75 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-[var(--line)] bg-[var(--surface)] px-4 pt-2 shadow-2xl sm:rounded-2xl sm:p-4"
      >
        <div
          aria-hidden="true"
          className="mx-auto mb-2.5 h-1 w-10 shrink-0 rounded-full bg-white/15 sm:hidden"
        />
        <div className="mb-3 flex shrink-0 items-center justify-between gap-2 border-b border-[var(--line)] pb-2.5">
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold text-[var(--ink)]">
              {tr('Projeler, Şablonlar & .morph Paketleri', 'Projects, Templates & .morph Packages')}
            </h3>
            <p className="text-[11px] text-[var(--muted)]">
              {tr(
                'Cihaz içi kalıcı proje deposu · Kaynak yeniden bağlama destekli',
                'On-device persistent project store · Source relink ready'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            title={tr('Kapat', 'Close')}
            aria-label={tr('Kapat', 'Close')}
            className="flex h-[var(--ve-btn-size,36px)] w-[var(--ve-btn-size,36px)] shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="morph-nle-scroll min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain pr-0.5 pb-[calc(var(--morph-safe-bottom)+1rem)] sm:pb-1">
          {/* Portable .morph Package Export, Import & Relink Bar */}
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              disabled={isBusyPackage}
              onClick={onExportMorph}
              className="flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/12 px-2 py-2 text-[10.5px] font-bold text-[var(--accent)] transition-colors hover:bg-[var(--accent)]/20 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="truncate">{tr('.morph Aktar', 'Export .morph')}</span>
            </button>
            <button
              type="button"
              disabled={isBusyPackage}
              onClick={onTriggerImportMorph}
              className="flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2 py-2 text-[10.5px] font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)] disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5 text-[#45C5D7]" />
              <span className="truncate">{tr('.morph Aç', 'Import .morph')}</span>
            </button>
            <button
              type="button"
              onClick={onTriggerRelinkVideo}
              className="flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2 py-2 text-[10.5px] font-bold text-[var(--ink)] transition-colors hover:border-[#61C995]"
            >
              <FolderSync className="h-3.5 w-3.5 text-[#61C995]" />
              <span className="truncate">{tr('Medya Bağla', 'Relink Media')}</span>
            </button>
          </div>

          {/* 1-Tap Social Project Templates */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--muted)]">
              <Sparkles className="h-3 w-3 text-[#FF8A3D]" />
              <span>{tr('Hızlı Proje Şablonları', 'Quick Project Templates')}</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {SOCIAL_PROJECT_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => onApplyTemplate(tpl)}
                  className="flex min-h-[52px] flex-col items-start justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 py-2 text-left transition-colors hover:border-[var(--accent)]"
                >
                  <span className="flex items-center gap-1 text-[11px] font-extrabold text-[var(--ink)]">
                    <Film className="h-3 w-3 text-[var(--accent)]" />
                    {isTr ? tpl.labelTr : tpl.labelEn}
                  </span>
                  <span className="font-mono-num text-[10px] text-[var(--muted)]">{tpl.meta}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Saved Projects List */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-[var(--muted)]">
              {tr('Kayıtlı Projeler', 'Saved Projects')} ({savedProjects.length})
            </div>

            {pendingDelete && (
              <div
                role="alertdialog"
                aria-label={tr('Projeyi Silme Onayı', 'Confirm Project Deletion')}
                className="space-y-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3"
              >
                <p className="text-xs font-bold text-[var(--ink)]">
                  {tr(
                    `"${pendingDelete.projectName}" projesi kalıcı olarak silinsin mi?`,
                    `Permanently delete project "${pendingDelete.projectName}"?`
                  )}
                </p>
                <p className="text-[11px] text-[var(--muted)]">
                  {tr(
                    'Bu işlem geri alınamaz ve projeye bağlı kayıtlı medya kopyaları silinir.',
                    'This cannot be undone and removes stored media copies for this project.'
                  )}
                </p>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingDelete(null)}
                    className="min-h-[36px] rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-[11px] font-bold text-[var(--ink)]"
                  >
                    {tr('Vazgeç', 'Cancel')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const targetId = pendingDelete.projectId;
                      setPendingDelete(null);
                      onDeleteProject(targetId);
                    }}
                    className="min-h-[36px] rounded-xl border border-rose-500/50 bg-rose-500/20 px-3 py-1.5 text-[11px] font-bold text-rose-300 hover:bg-rose-500/30"
                  >
                    {tr('Kalıcı Sil', 'Delete Permanently')}
                  </button>
                </div>
              </div>
            )}

            {savedProjects.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--line)] py-5 text-center text-xs text-[var(--muted)]">
                {tr('Henüz kaydedilmiş proje yok.', 'No saved projects yet.')}
              </p>
            ) : (
              <div className="morph-nle-scroll max-h-[40dvh] space-y-2 overflow-y-auto overscroll-contain pr-0.5">
                {savedProjects.map((p) => {
                  const dateLabel =
                    typeof p.updatedAt === 'number' && p.updatedAt > 0
                      ? new Date(p.updatedAt).toLocaleString(isTr ? 'tr-TR' : 'en-US', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '';
                  return (
                    <div
                      key={p.projectId}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--inset)] p-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[var(--ink)]">
                          {p.projectName}
                        </p>
                        <p className="font-mono-num truncate text-[10px] text-[var(--muted)]">
                          {p.clipCount} {tr('Klip', 'Clips')} · {formatSecondsShort(p.durationSec)}
                          {dateLabel ? ` · ${dateLabel}` : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onLoadProject(p)}
                          className="morph-accent-btn min-h-[var(--ve-btn-size,36px)] rounded-xl border border-white/20 px-3 py-1.5 text-[11px] font-bold"
                        >
                          {tr('Aç', 'Load')}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateProject(p.projectId)}
                          title={tr('Projeyi Kopyala', 'Duplicate Project')}
                          aria-label={tr('Projeyi Kopyala', 'Duplicate Project')}
                          className="flex h-[var(--ve-btn-size,36px)] w-[var(--ve-btn-size,36px)] items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDelete(p)}
                          title={tr('Projeyi Sil', 'Delete Project')}
                          aria-label={tr('Projeyi Sil', 'Delete Project')}
                          className="flex h-[var(--ve-btn-size,36px)] w-[var(--ve-btn-size,36px)] items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/15 text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
