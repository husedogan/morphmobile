import React, {useEffect, useMemo, useRef, useState} from 'react';
import {MorphTabBar} from './MorphTabBar';
import {Download, FileText, Layers, LayoutTemplate, Palette, Plus, Shapes, Sparkles, Trash2, Type, X} from 'lucide-react';
import {Lang} from '../data/i18n';
import {OFFLINE_DESIGN_TEMPLATES} from '../data/designTemplates';
import {useModalFocusTrap} from '../utils/focusTrap';
import {
  BrandKit,
  CANVAS_SIZE_PRESETS,
  DEFAULT_BRAND_KIT,
  DesignDocument,
  DesignLayer,
  applyBrandKitToDocument,
  computeSnapPosition,
  exportDesignDocToPdfBytes,
  isLightHexColor,
  magicResizeDocument,
  serializeDesignTemplateJson,
} from '../engine/designEngine';

export interface DesignStudioModalProps {
  open: boolean;
  lang: Lang;
  onClose: () => void;
  onExportFile?: (blob: Blob, name: string, label: string) => void;
}

const BRAND_PRESETS: BrandKit[] = [
  DEFAULT_BRAND_KIT,
  {
    id: 'midnight_gold',
    name: 'Gece Altın',
    primaryColor: '#09090B',
    secondaryColor: '#27272A',
    accentColor: '#F59E0B',
    surfaceColor: '#18181B',
    textColor: '#FAFAFA',
    headingFont: 'Georgia, serif',
    bodyFont: 'Inter, system-ui, sans-serif',
  },
  {
    id: 'emerald_studio',
    name: 'Zümrüt Stüdyo',
    primaryColor: '#064E3B',
    secondaryColor: '#047857',
    accentColor: '#10B981',
    surfaceColor: '#ECFDF5',
    textColor: '#064E3B',
    headingFont: 'Inter, system-ui, sans-serif',
    bodyFont: 'Inter, system-ui, sans-serif',
  },
];

export const DesignStudioModal: React.FC<DesignStudioModalProps> = ({
  open,
  lang,
  onClose,
  onExportFile,
}) => {
  const isTr = lang === 'tr';
  const [doc, setDoc] = useState<DesignDocument>(() =>
    JSON.parse(JSON.stringify(OFFLINE_DESIGN_TEMPLATES[0].doc)) as DesignDocument
  );
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(
    OFFLINE_DESIGN_TEMPLATES[0].doc.pages[0].layers[1]?.id ?? null
  );
  const [sideTab, setSideTab] = useState<'templates' | 'layers' | 'resize' | 'brand'>('templates');
  const [busy, setBusy] = useState(false);
  const [exportError, setExportError] = useState('');
  const [snapGuides, setSnapGuides] = useState<{x: number[]; y: number[]}>({x: [], y: []});
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    layerId: string;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
  } | null>(null);

  useModalFocusTrap(dialogRef, open);

  useEffect(() => {
    if (!open) {
      setExportError('');
      setSnapGuides({x: [], y: []});
      dragRef.current = null;
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const page = doc.pages[0];
  const selectedLayer = useMemo(
    () => page.layers.find((l) => l.id === selectedLayerId) ?? null,
    [page.layers, selectedLayerId]
  );

  if (!open) return null;

  const updateLayer = (id: string, patch: Partial<DesignLayer>) => {
    setDoc((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      pages: prev.pages.map((p, idx) =>
        idx === 0
          ? {...p, layers: p.layers.map((l) => (l.id === id ? {...l, ...patch} : l))}
          : p
      ),
    }));
  };

  const deleteLayer = (id: string) => {
    setDoc((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      pages: prev.pages.map((p, idx) =>
        idx === 0 ? {...p, layers: p.layers.filter((l) => l.id !== id)} : p
      ),
    }));
    setSelectedLayerId((cur) => (cur === id ? null : cur));
  };

  const addTextLayer = () => {
    const id = `txt_${Date.now()}`;
    const defaultTextColor = isLightHexColor(page.background) ? '#0F172A' : '#FFFFFF';
    const nextLayer: DesignLayer = {
      id,
      kind: 'text',
      name: isTr ? 'Yeni Metin' : 'New Text',
      x: Math.round(doc.width * 0.1),
      y: Math.round(doc.height * 0.4),
      width: Math.round(doc.width * 0.8),
      height: 120,
      text: isTr ? 'Başlık Metni' : 'Headline Text',
      fontSize: 56,
      fontWeight: 'bold',
      color: defaultTextColor,
    };
    setDoc((prev) => ({
      ...prev,
      pages: prev.pages.map((p, i) => (i === 0 ? {...p, layers: [...p.layers, nextLayer]} : p)),
    }));
    setSelectedLayerId(id);
  };

  const handleExportPdf = async () => {
    setBusy(true);
    setExportError('');
    try {
      const pdfBytes = await exportDesignDocToPdfBytes(doc);
      const blob = new Blob([new Uint8Array(pdfBytes)], {type: 'application/pdf'});
      const safeTitle = doc.title.replace(/[^a-zA-Z0-9_-]+/g, '_').toLowerCase() || 'morph_design';
      onExportFile?.(blob, `${safeTitle}.pdf`, isTr ? 'Tasarım Stüdyosu PDF' : 'Design Studio PDF');
    } catch (err) {
      setExportError(
        err instanceof Error && err.message
          ? err.message
          : isTr
            ? 'PDF dışa aktarılamadı. Lütfen tekrar deneyin.'
            : 'Failed to export PDF. Please try again.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleExportTemplateJson = () => {
    const json = serializeDesignTemplateJson(doc);
    const blob = new Blob([json], {type: 'application/json;charset=utf-8'});
    const safeTitle = doc.title.replace(/[^a-zA-Z0-9_-]+/g, '_').toLowerCase() || 'morph_template';
    onExportFile?.(blob, `${safeTitle}.morphtpl.json`, isTr ? 'Tasarım Şablonu JSON' : 'Design Template JSON');
  };

  const previewScale = Math.min(320 / doc.width, 320 / doc.height);

  const handleLayerPointerDown = (e: React.PointerEvent<HTMLDivElement>, layer: DesignLayer) => {
    e.stopPropagation();
    setSelectedLayerId(layer.id);
    if (layer.locked) return;
    dragRef.current = {
      layerId: layer.id,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: layer.x,
      startY: layer.y,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors
    }
  };

  const handleLayerPointerMove = (e: React.PointerEvent<HTMLDivElement>, layer: DesignLayer) => {
    const drag = dragRef.current;
    if (!drag || drag.layerId !== layer.id || drag.pointerId !== e.pointerId) return;
    const dx = (e.clientX - drag.startClientX) / Math.max(0.01, previewScale);
    const dy = (e.clientY - drag.startClientY) / Math.max(0.01, previewScale);
    const rawX = Math.round(drag.startX + dx);
    const rawY = Math.round(drag.startY + dy);
    const others = page.layers.filter((l) => l.id !== layer.id && !l.hidden);
    const snapped = computeSnapPosition(
      {x: rawX, y: rawY, width: layer.width, height: layer.height},
      others,
      doc.width,
      doc.height,
      12
    );
    updateLayer(layer.id, {x: snapped.x, y: snapped.y});
    setSnapGuides({x: snapped.guidesX, y: snapped.guidesY});
  };

  const handleLayerPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current && dragRef.current.pointerId === e.pointerId) {
      dragRef.current = null;
      setSnapGuides({x: [], y: []});
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release errors
      }
    }
  };

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={isTr ? 'Tasarım Stüdyosu' : 'Design Studio'}
      className="fixed inset-0 z-[88] flex items-center justify-center bg-black/82 backdrop-blur-xs sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-[100dvh] w-full max-w-4xl flex-col overflow-hidden bg-[var(--surface)] shadow-2xl sm:h-[92dvh] sm:rounded-3xl sm:border sm:border-[var(--line)]"
      >
        {/* Top bar */}
        <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-3.5 py-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
            <span className="truncate text-sm font-bold text-[var(--ink)]">
              {doc.title} ({doc.width}×{doc.height})
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleExportTemplateJson}
              className="flex h-8 items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-[11px] font-bold text-[var(--ink)]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>JSON</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleExportPdf()}
              className="morph-accent-btn flex h-8 items-center gap-1 rounded-xl px-2.5 text-[11px] font-bold"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={isTr ? 'Kapat' : 'Close'}
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--ink)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Export Error Banner */}
        {exportError && (
          <div className="flex items-center justify-between gap-2 border-b border-[var(--danger)]/40 bg-[var(--danger)]/10 px-3.5 py-2 text-xs font-semibold text-[var(--danger)]">
            <span className="min-w-0 flex-1">{exportError}</span>
            <button
              type="button"
              onClick={() => setExportError('')}
              aria-label={isTr ? 'Hata mesajını kapat' : 'Dismiss error'}
              className="shrink-0 rounded-lg px-1.5 py-0.5 text-[11px] font-bold hover:bg-[var(--danger)]/15"
            >
              ×
            </button>
          </div>
        )}

        {/* Live Canvas Preview */}
        <div className="flex items-center justify-center border-b border-[var(--line)] bg-[var(--inset)] p-4">
          <div
            className="relative select-none overflow-hidden rounded-xl border border-[var(--line)] shadow-lg"
            style={{
              width: Math.round(doc.width * previewScale),
              height: Math.round(doc.height * previewScale),
              backgroundColor: page.background,
            }}
          >
            {page.layers.map((layer) => {
              if (layer.hidden) return null;
              const active = layer.id === selectedLayerId;
              const style: React.CSSProperties = {
                position: 'absolute',
                left: layer.x * previewScale,
                top: layer.y * previewScale,
                width: layer.width * previewScale,
                height: layer.height * previewScale,
                opacity: layer.opacity ?? 1,
                outline: active ? '2px solid #38BDF8' : undefined,
                cursor: layer.locked ? 'default' : 'grab',
                touchAction: 'none',
              };
              const dragHandlers = {
                onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => handleLayerPointerDown(e, layer),
                onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => handleLayerPointerMove(e, layer),
                onPointerUp: handleLayerPointerEnd,
                onPointerCancel: handleLayerPointerEnd,
                onLostPointerCapture: () => {
                  dragRef.current = null;
                  setSnapGuides({x: [], y: []});
                },
              };
              if (layer.kind === 'shape') {
                return (
                  <div
                    key={layer.id}
                    {...dragHandlers}
                    style={{
                      ...style,
                      backgroundColor: layer.fill || '#3B82F6',
                      borderRadius:
                        layer.shape === 'circle' ? '9999px' : layer.shape === 'pill' ? '999px' : '4px',
                    }}
                  />
                );
              }
              if (layer.kind === 'image' && layer.imageDataUrl) {
                return (
                  <div key={layer.id} {...dragHandlers} style={style}>
                    <img
                      src={layer.imageDataUrl}
                      alt={layer.name}
                      draggable={false}
                      className="h-full w-full object-cover pointer-events-none"
                    />
                  </div>
                );
              }
              if (layer.kind === 'text') {
                return (
                  <div
                    key={layer.id}
                    {...dragHandlers}
                    style={{
                      ...style,
                      color: layer.color || '#FFFFFF',
                      fontSize: Math.max(7, (layer.fontSize ?? 36) * previewScale),
                      fontWeight: layer.fontWeight === 'bold' ? 700 : 400,
                      textAlign: layer.textAlign ?? 'left',
                      lineHeight: 1.15,
                      whiteSpace: 'pre-wrap',
                      overflow: 'hidden',
                    }}
                  >
                    {layer.text}
                  </div>
                );
              }
              return null;
            })}
            {snapGuides.x.map((gx, i) => (
              <div
                key={`gx-${i}`}
                className="pointer-events-none absolute top-0 bottom-0 w-px bg-sky-400"
                style={{left: gx * previewScale}}
              />
            ))}
            {snapGuides.y.map((gy, i) => (
              <div
                key={`gy-${i}`}
                className="pointer-events-none absolute right-0 left-0 h-px bg-sky-400"
                style={{top: gy * previewScale}}
              />
            ))}
          </div>
        </div>

        {/* Selected Layer Quick Editor */}
        {selectedLayer && (
          <div className="flex items-center gap-2 border-b border-[var(--line)] bg-[var(--surface)] px-3 py-2">
            {selectedLayer.kind === 'text' ? (
              <>
                <Type className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                <input
                  value={selectedLayer.text ?? ''}
                  onChange={(e) => updateLayer(selectedLayer.id, {text: e.target.value})}
                  className="h-8 min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-[var(--inset)] px-2.5 text-xs text-[var(--ink)]"
                />
                <input
                  type="color"
                  value={selectedLayer.color || '#FFFFFF'}
                  onChange={(e) => updateLayer(selectedLayer.id, {color: e.target.value})}
                  aria-label={isTr ? 'Metin rengi' : 'Text color'}
                  className="h-8 w-8 rounded-lg border border-[var(--line)] bg-transparent"
                />
              </>
            ) : selectedLayer.kind === 'shape' ? (
              <>
                <Shapes className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                <span className="min-w-0 flex-1 truncate text-xs font-semibold text-[var(--ink)]">
                  {selectedLayer.name}
                </span>
                <input
                  type="color"
                  value={selectedLayer.fill || '#3B82F6'}
                  onChange={(e) => updateLayer(selectedLayer.id, {fill: e.target.value})}
                  aria-label={isTr ? 'Şekil rengi' : 'Shape color'}
                  className="h-8 w-8 rounded-lg border border-[var(--line)] bg-transparent"
                />
              </>
            ) : (
              <span className="min-w-0 flex-1 truncate text-xs font-semibold text-[var(--ink)]">
                {selectedLayer.name}
              </span>
            )}
            <button
              type="button"
              onClick={() => deleteLayer(selectedLayer.id)}
              aria-label={isTr ? 'Katmanı sil' : 'Delete layer'}
              title={isTr ? 'Katmanı sil' : 'Delete layer'}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--inset)] text-[var(--danger)] hover:border-[var(--danger)]"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Tool Tabs */}
        <div className="border-b border-[var(--line)] px-3 py-2">
          <MorphTabBar
            ariaLabel={isTr ? 'Tasarım stüdyosu sekmeleri' : 'Design studio tabs'}
            activeId={sideTab}
            onChange={(id) => setSideTab(id)}
            dense
            items={[
              {id: 'templates' as const, Icon: LayoutTemplate, label: isTr ? 'Şablonlar' : 'Templates'},
              {id: 'layers' as const, Icon: Layers, label: isTr ? 'Katmanlar' : 'Layers'},
              {id: 'resize' as const, Icon: Sparkles, label: isTr ? 'Boyutlandır' : 'Resize'},
              {id: 'brand' as const, Icon: Palette, label: isTr ? 'Marka Kiti' : 'Brand Kit'},
            ]}
          />
        </div>

        {/* Panel Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {sideTab === 'templates' && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {OFFLINE_DESIGN_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    const cloned = JSON.parse(JSON.stringify(tpl.doc)) as DesignDocument;
                    setDoc(cloned);
                    setSelectedLayerId(cloned.pages[0].layers[0]?.id ?? null);
                  }}
                  className="flex flex-col items-start rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-2.5 text-left hover:border-[var(--accent)]"
                >
                  <span className="text-[11px] font-bold text-[var(--ink)]">
                    {isTr ? tpl.nameTr : tpl.nameEn}
                  </span>
                  <span className="mt-0.5 text-[10px] text-[var(--muted)]">
                    {tpl.doc.width}×{tpl.doc.height}
                  </span>
                </button>
              ))}
            </div>
          )}

          {sideTab === 'layers' && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={addTextLayer}
                className="morph-accent-btn flex h-9 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-bold"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{isTr ? 'Metin Katmanı Ekle' : 'Add Text Layer'}</span>
              </button>
              {page.layers.map((layer) => (
                <button
                  key={layer.id}
                  type="button"
                  onClick={() => setSelectedLayerId(layer.id)}
                  className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                    selectedLayerId === layer.id
                      ? 'border-[var(--accent)] bg-[var(--accent)]/12 font-bold text-[var(--ink)]'
                      : 'border-[var(--line)] bg-[var(--inset)] text-[var(--ink)]'
                  }`}
                >
                  <span className="truncate">{layer.name}</span>
                  <span className="text-[10px] uppercase text-[var(--muted)]">{layer.kind}</span>
                </button>
              ))}
            </div>
          )}

          {sideTab === 'resize' && (
            <div className="grid grid-cols-2 gap-2">
              {CANVAS_SIZE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setDoc((prev) => magicResizeDocument(prev, preset.width, preset.height, 'reflow'))}
                  className="flex flex-col items-start rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3 text-left hover:border-[var(--accent)]"
                >
                  <span className="text-xs font-bold text-[var(--ink)]">
                    {isTr ? preset.labelTr : preset.labelEn}
                  </span>
                  <span className="text-[10px] text-[var(--muted)]">
                    {preset.width} × {preset.height}
                  </span>
                </button>
              ))}
            </div>
          )}

          {sideTab === 'brand' && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {BRAND_PRESETS.map((kit) => (
                <button
                  key={kit.id}
                  type="button"
                  onClick={() => setDoc((prev) => applyBrandKitToDocument(prev, kit))}
                  className="flex items-center justify-between rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3 hover:border-[var(--accent)]"
                >
                  <span className="text-xs font-bold text-[var(--ink)]">{kit.name}</span>
                  <span className="flex gap-1">
                    <span className="h-4 w-4 rounded-full" style={{backgroundColor: kit.primaryColor}} />
                    <span className="h-4 w-4 rounded-full" style={{backgroundColor: kit.accentColor}} />
                    <span className="h-4 w-4 rounded-full border border-white/20" style={{backgroundColor: kit.surfaceColor}} />
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
