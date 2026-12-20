import React, {useMemo, useState} from 'react';
import {MorphTabBar} from './MorphTabBar';
import {Download, FileText, Layers, LayoutTemplate, Palette, Plus, Sparkles, Type, X} from 'lucide-react';
import {Lang} from '../data/i18n';
import {OFFLINE_DESIGN_TEMPLATES} from '../data/designTemplates';
import {
  BrandKit,
  CANVAS_SIZE_PRESETS,
  DEFAULT_BRAND_KIT,
  DesignDocument,
  DesignLayer,
  applyBrandKitToDocument,
  exportDesignDocToPdfBytes,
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

  const addTextLayer = () => {
    const id = `txt_${Date.now()}`;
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
      color: '#FFFFFF',
    };
    setDoc((prev) => ({
      ...prev,
      pages: prev.pages.map((p, i) => (i === 0 ? {...p, layers: [...p.layers, nextLayer]} : p)),
    }));
    setSelectedLayerId(id);
  };

  const handleExportPdf = async () => {
    setBusy(true);
    try {
      const pdfBytes = await exportDesignDocToPdfBytes(doc);
      const blob = new Blob([new Uint8Array(pdfBytes)], {type: 'application/pdf'});
      const safeTitle = doc.title.replace(/[^a-zA-Z0-9_-]+/g, '_').toLowerCase() || 'morph_design';
      onExportFile?.(blob, `${safeTitle}.pdf`, isTr ? 'Tasarım Stüdyosu PDF' : 'Design Studio PDF');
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

  return (
    <div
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

        {/* Live Canvas Preview */}
        <div className="flex items-center justify-center border-b border-[var(--line)] bg-[var(--inset)] p-4">
          <div
            className="relative overflow-hidden rounded-xl border border-[var(--line)] shadow-lg"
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
                cursor: 'pointer',
              };
              if (layer.kind === 'shape') {
                return (
                  <div
                    key={layer.id}
                    onClick={() => setSelectedLayerId(layer.id)}
                    style={{
                      ...style,
                      backgroundColor: layer.fill || '#3B82F6',
                      borderRadius:
                        layer.shape === 'circle' ? '9999px' : layer.shape === 'pill' ? '999px' : '4px',
                    }}
                  />
                );
              }
              if (layer.kind === 'text') {
                return (
                  <div
                    key={layer.id}
                    onClick={() => setSelectedLayerId(layer.id)}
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
          </div>
        </div>

        {/* Selected Layer Quick Editor */}
        {selectedLayer && selectedLayer.kind === 'text' && (
          <div className="flex items-center gap-2 border-b border-[var(--line)] bg-[var(--surface)] px-3 py-2">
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
