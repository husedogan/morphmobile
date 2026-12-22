import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Search, X} from 'lucide-react';
import {Lang} from '../data/i18n';
import {SearchHit, SearchItemKind, SearchableEntry, searchGlobalEntries} from '../engine/globalSearch';

export interface GlobalSearchOverlayProps {
  open: boolean;
  lang: Lang;
  entries: SearchableEntry[];
  onClose: () => void;
  onSelect: (hit: SearchHit) => void;
}

/**
 * Custom Morph-signature SVG glyphs per search entry / kind so every tool has a
 * distinct, clean geometric icon representing Morph's transformation identity.
 */
const MorphSearchGlyph: React.FC<{id: string; kind: SearchItemKind}> = ({id, kind}) => {
  const common = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.85,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className: 'h-4 w-4 text-[var(--accent-text)]',
    'aria-hidden': true,
  };

  if (id === 'nav:pdf_pro') {
    // Faceted document + fold-morph line
    return (
      <svg {...common}>
        <path d="M6.5 3.5h7.5l4.5 4.5v12.5a1.5 1.5 0 0 1-1.5 1.5H6.5A1.5 1.5 0 0 1 5 20.5V5A1.5 1.5 0 0 1 6.5 3.5Z" />
        <path d="M14 3.5V8h4.5" />
        <path d="M8.5 13h7" />
        <path d="M8.5 16.5h4.5" />
      </svg>
    );
  }
  if (id === 'nav:web') {
    // Morph orbit + downward stream arrow
    return (
      <svg {...common}>
        <path d="M12 4v10.5" />
        <path d="m8 11 4 4 4-4" />
        <path d="M4.5 15.5a7.5 7.5 0 0 0 15 0" />
      </svg>
    );
  }
  if (id === 'studio:design') {
    // Layered morph diamond over rounded frame
    return (
      <svg {...common}>
        <rect x="3.5" y="4.5" width="11" height="11" rx="2.5" />
        <path d="M14.5 9.5 20.5 15l-6 5.5-6-5.5 6-5.5Z" />
      </svg>
    );
  }
  if (id === 'studio:spreadsheet') {
    // Clean morph grid cells
    return (
      <svg {...common}>
        <rect x="3.5" y="4" width="17" height="16" rx="2.5" />
        <path d="M3.5 9.5h17" />
        <path d="M9.5 9.5V20" />
        <path d="M15 9.5V20" />
      </svg>
    );
  }
  if (id === 'conv:subtitles') {
    // Kinetic caption waves inside frame
    return (
      <svg {...common}>
        <rect x="3" y="5" width="18" height="14" rx="3" />
        <path d="M7 13.5h4.5" />
        <path d="M14 13.5h3" />
        <path d="M7 16h3" />
        <path d="M12.5 16h4.5" />
      </svg>
    );
  }
  if (id === 'conv:data') {
    // Geometric transform brackets { → }
    return (
      <svg {...common}>
        <path d="M8 5.5c-1.5 0-2 .8-2 2v2.7c0 1-.8 1.8-1.5 1.8.7 0 1.5.8 1.5 1.8v2.7c0 1.2.5 2 2 2" />
        <path d="M16 5.5c1.5 0 2 .8 2 2v2.7c0 1 .8 1.8 1.5 1.8-.7 0-1.5.8-1.5 1.8v2.7c0 1.2-.5 2-2 2" />
        <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (id === 'conv:audio') {
    // Morph harmonic equalizer bars
    return (
      <svg {...common}>
        <path d="M4.5 10.5v3" />
        <path d="M8.25 7v10" />
        <path d="M12 4.5v15" />
        <path d="M15.75 8v8" />
        <path d="M19.5 10.5v3" />
      </svg>
    );
  }
  if (id === 'conv:lossless') {
    // Clean split-frame timeline cut
    return (
      <svg {...common}>
        <path d="M4 7.5h6.5a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5H4" />
        <path d="M20 7.5h-4.5A1.5 1.5 0 0 0 14 9v6a1.5 1.5 0 0 0 1.5 1.5H20" />
        <path d="M12 3.5v17" strokeDasharray="2 2.5" />
      </svg>
    );
  }
  if (kind === 'library') {
    // Morph stacked vault cards
    return (
      <svg {...common}>
        <path d="M5 7.5 12 4l7 3.5-7 3.5-7-3.5Z" />
        <path d="M5 12.25 12 15.75l7-3.5" />
        <path d="M5 16.5 12 20l7-3.5" />
      </svg>
    );
  }
  if (kind === 'setting') {
    // Minimal precision sliders
    return (
      <svg {...common}>
        <path d="M4.5 7.5h15" />
        <circle cx="9" cy="7.5" r="2" fill="var(--inset)" />
        <path d="M4.5 12h15" />
        <circle cx="15.5" cy="12" r="2" fill="var(--inset)" />
        <path d="M4.5 16.5h15" />
        <circle cx="10.5" cy="16.5" r="2" fill="var(--inset)" />
      </svg>
    );
  }

  // Default Morph emblem: circle morphing into a faceted prism
  return (
    <svg {...common}>
      <circle cx="9" cy="12" r="4.5" />
      <path d="M14.5 6.5 20 12l-5.5 5.5L11.5 12l3-5.5Z" />
    </svg>
  );
};

export const GlobalSearchOverlay: React.FC<GlobalSearchOverlayProps> = ({
  open,
  lang,
  entries,
  onClose,
  onSelect,
}) => {
  const isTr = lang === 'tr';
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | SearchItemKind>('all');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setKindFilter('all');
    setActiveIdx(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => window.clearTimeout(id);
  }, [open]);

  const hits = useMemo(
    () =>
      searchGlobalEntries(entries, query, {
        limit: 24,
        kinds: kindFilter === 'all' ? undefined : [kindFilter],
      }),
    [entries, query, kindFilter]
  );

  useEffect(() => {
    setActiveIdx(0);
  }, [query, kindFilter]);

  useEffect(() => {
    if (!open) return;
    itemRefs.current[activeIdx]?.scrollIntoView({block: 'nearest'});
  }, [open, activeIdx]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIdx((i) => (hits.length > 0 ? (i + 1) % hits.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIdx((i) => (hits.length > 0 ? (i - 1 + hits.length) % hits.length : 0));
      } else if (e.key === 'Enter' && hits[activeIdx]) {
        e.preventDefault();
        onSelect(hits[activeIdx]);
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, hits, activeIdx, onClose, onSelect]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isTr ? 'Hızlı Arama' : 'Quick Search'}
      className="fixed inset-0 z-[95] flex items-start justify-center bg-black/65 px-3 pt-[10dvh] backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[75dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)] shadow-2xl"
      >
        <div className="border-b border-[var(--line)] p-3">
          <div className="flex min-h-[44px] items-center gap-2.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3 transition-colors focus-within:border-[var(--accent)]">
            <Search className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
            <input
              ref={inputRef}
              type="text"
              role="combobox"
              aria-expanded={open}
              aria-controls="qs-listbox"
              aria-activedescendant={hits[activeIdx] ? `qs-opt-${activeIdx}` : undefined}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isTr ? 'Araç, kitaplık dosyası veya ayar ara...' : 'Search tools, library files, or settings...'}
              className="h-10 min-w-0 flex-1 border-0 bg-transparent text-sm text-[var(--ink)] outline-none focus:outline-none focus-visible:outline-none placeholder:text-[var(--muted)]"
            />
            <button
              type="button"
              onClick={query ? () => setQuery('') : onClose}
              aria-label={query ? (isTr ? 'Temizle' : 'Clear') : isTr ? 'Kapat' : 'Close'}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--ink)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex gap-1 border-b border-[var(--line)] bg-[var(--inset)] px-3 py-1.5">
          {(
            [
              {id: 'all' as const, tr: 'Tümü', en: 'All'},
              {id: 'tool' as const, tr: 'Araçlar', en: 'Tools'},
              {id: 'library' as const, tr: 'Kitaplık', en: 'Library'},
              {id: 'setting' as const, tr: 'Ayarlar', en: 'Settings'},
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setKindFilter(f.id)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                kindFilter === f.id
                  ? 'morph-accent-btn'
                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              {isTr ? f.tr : f.en}
            </button>
          ))}
        </div>

        <div
          id="qs-listbox"
          role="listbox"
          aria-label={isTr ? 'Arama sonuçları' : 'Search results'}
          className="min-h-0 flex-1 overflow-y-auto p-2 space-y-1"
        >
          {hits.length === 0 ? (
            <p className="py-8 text-center text-xs text-[var(--muted)]">
              {isTr ? 'Eşleşen sonuç bulunamadı.' : 'No matching results found.'}
            </p>
          ) : (
            hits.map((hit, idx) => (
              <button
                key={`${hit.kind}-${hit.id}`}
                id={`qs-opt-${idx}`}
                role="option"
                aria-selected={idx === activeIdx}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                type="button"
                onClick={() => {
                  onSelect(hit);
                  onClose();
                }}
                className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors ${
                  idx === activeIdx
                    ? 'border-[var(--accent)] bg-[var(--accent)]/12'
                    : 'border-transparent hover:border-[var(--line)] hover:bg-[var(--inset)]'
                }`}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)]">
                  <MorphSearchGlyph id={hit.id} kind={hit.kind} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-[var(--ink)]">{hit.title}</p>
                  {hit.subtitle && (
                    <p className="truncate text-[10.5px] text-[var(--muted)]">{hit.subtitle}</p>
                  )}
                  {(hit.matchedVia === 'tag' || hit.matchedVia === 'folder') && (
                    <p className="mt-0.5 truncate text-[10px] font-semibold text-[var(--accent-text)]">
                      {hit.matchedVia === 'folder'
                        ? isTr
                          ? `Klasör: ${hit.folderName || ''}`
                          : `Folder: ${hit.folderName || ''}`
                        : isTr
                          ? `Etiket: ${(hit.tags || []).slice(0, 3).map((t) => `#${t}`).join(' ')}`
                          : `Tag: ${(hit.tags || []).slice(0, 3).map((t) => `#${t}`).join(' ')}`}
                    </p>
                  )}
                </div>
                {hit.badge && (
                  <span className="shrink-0 rounded-md border border-[var(--line)] bg-[var(--inset)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--muted)]">
                    {hit.badge}
                  </span>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
