import React, {useEffect, useMemo, useState} from 'react';
import {
  ArrowUp,
  Eye,
  EyeOff,
  Info,
  RotateCcw,
  Search,
  Settings,
  X,
} from 'lucide-react';
import {Lang, t} from '../data/i18n';
import {
  ALL_MAIN_WHEEL_CATALOG,
  DEFAULT_MAIN_WHEEL_ITEMS,
  MIN_WHEEL_SLICES,
  MainWheelCategory,
  WHEEL_MENU_STYLES,
  WheelMenuStylePref,
  getMaxWheelSlicesForStyle,
} from '../data/models';
import {renderWheelMenuStylePreviewSvg} from './WheelMenu';

interface MainWheelCustomizeModalProps {
  open: boolean;
  enabled: boolean;
  items: string[];
  menuStyle?: WheelMenuStylePref;
  cascadingActiveForMain?: boolean;
  lang: Lang;
  onToggleEnabled: (nextEnabled: boolean) => void;
  onChangeItems: (nextItems: string[]) => void;
  onChangeMenuStyle?: (nextStyle: WheelMenuStylePref) => void;
  onResetDefaults: () => void;
  onClose: () => void;
  onShowToast?: (msg: string) => void;
}

/**
 * Dedicated Customization Modal for the Home Screen Floating Quick Wheel.
 * Opened via the exact same 3-second center `m` hub hold inside the Home Wheel
 * (or from Settings -> Appearance -> Quick Wheel).
 * Allows adding, removing, reordering shortcuts, and toggling the wheel on/off.
 */
export const MainWheelCustomizeModal: React.FC<MainWheelCustomizeModalProps> = ({
  open,
  enabled,
  items,
  menuStyle = 'classic',
  cascadingActiveForMain = false,
  lang,
  onToggleEnabled,
  onChangeItems,
  onChangeMenuStyle,
  onResetDefaults,
  onClose,
  onShowToast,
}) => {
  const [category, setCategory] = useState<MainWheelCategory>('all');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setCategory('all');
      setSearch('');
      setNotice(null);
    }
  }, [open]);

  const catalogById = useMemo(() => {
    const map = new Map<string, (typeof ALL_MAIN_WHEEL_CATALOG)[number]>();
    for (const def of ALL_MAIN_WHEEL_CATALOG) {
      map.set(def.id, def);
    }
    return map;
  }, []);

  const maxWheelSlices = getMaxWheelSlicesForStyle(menuStyle);

  const activeItems = useMemo(
    () => items.filter((id) => catalogById.has(id)).slice(0, maxWheelSlices),
    [items, catalogById, maxWheelSlices]
  );

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ALL_MAIN_WHEEL_CATALOG.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      const title = t(item.labelKey, lang).toLowerCase();
      const desc = t(item.descKey, lang).toLowerCase();
      return title.includes(q) || desc.includes(q);
    });
  }, [category, search, lang]);

  if (!open) return null;

  const toggleItem = (itemId: string) => {
    const exists = activeItems.includes(itemId);
    if (exists) {
      if (activeItems.length <= MIN_WHEEL_SLICES) {
        const msg = t('MainWheelMinLimitToast', lang);
        setNotice(msg);
        onShowToast?.(msg);
        return;
      }
      setNotice(null);
      onChangeItems(activeItems.filter((id) => id !== itemId));
      return;
    }

    if (activeItems.length >= maxWheelSlices) {
      const msg =
        lang === 'tr'
          ? `Çarka en fazla ${maxWheelSlices} seçenek eklenebilir.`
          : `Maximum ${maxWheelSlices} items per wheel.`;
      setNotice(msg);
      onShowToast?.(msg);
      return;
    }

    setNotice(null);
    onChangeItems([...activeItems, itemId]);
  };

  const moveEarlier = (itemId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const idx = activeItems.indexOf(itemId);
    if (idx <= 0) return;
    const copy = [...activeItems];
    const [picked] = copy.splice(idx, 1);
    copy.splice(idx - 1, 0, picked);
    onChangeItems(copy);
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/65 px-safe backdrop-blur-sm sm:items-center sm:pt-[max(1.25rem,var(--morph-safe-top))] sm:pb-[max(1.25rem,var(--morph-safe-bottom))] sm:pl-[max(1.25rem,var(--morph-safe-left))] sm:pr-[max(1.25rem,var(--morph-safe-right))]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t('MainWheelCustomizeTitle', lang)}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border-t border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] shadow-2xl sm:max-h-[88dvh] sm:rounded-3xl sm:border"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-2.5 h-1.5 w-11 shrink-0 rounded-full bg-[var(--line)] sm:hidden" />
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--line)] px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[var(--accent)]/45 bg-[var(--accent)]/14 text-[var(--accent)]">
              <Settings className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-base font-extrabold tracking-tight text-[var(--ink)] sm:text-lg">
                {t('MainWheelCustomizeTitle', lang)}
              </h2>
              <p className="mt-0.5 text-xs leading-snug text-[var(--muted)]">
                {t('MainWheelCustomizeSubtitle', lang)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t('Close', lang)}
            className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] transition-colors hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4">
          {/* Master On / Off Toggle for Home Quick Wheel */}
          <button
            type="button"
            onClick={() => onToggleEnabled(!enabled)}
            className={`flex min-h-[68px] w-full items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition-colors ${
              enabled
                ? 'border-[var(--accent)]/50 bg-[var(--accent)]/10'
                : 'border-[var(--line)] bg-[var(--inset)]'
            }`}
          >
            <div className="flex min-w-0 items-center gap-3">
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                  enabled
                    ? 'border-[var(--accent)]/40 bg-[var(--accent)]/15 text-[var(--accent)]'
                    : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
                }`}
              >
                {enabled ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[var(--ink)]">
                  {t('ShowQuickWheelLabel', lang)}
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-[var(--muted)]">
                  {t('ShowQuickWheelDesc', lang)}
                </p>
              </div>
            </div>
            <span className="morph-switch shrink-0" data-checked={enabled ? 'true' : 'false'}>
              <span className="morph-switch-thumb" />
            </span>
          </button>

          {/* Opened Radial Wheel Design Selector (6 styles in a 3x2 grid) */}
          {onChangeMenuStyle && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--muted)]">
                  {lang === 'tr' ? 'Açılır Çark Tasarımı' : 'Opened Wheel Design'}
                </p>
                <span className="text-xs font-bold text-[var(--accent-text)]">
                  {(() => {
                    const meta =
                      WHEEL_MENU_STYLES.find((m) => m.id === menuStyle) ?? WHEEL_MENU_STYLES[0];
                    return lang === 'tr' ? meta.titleTr : meta.titleEn;
                  })()}
                </span>
              </div>
              <div className={`relative ${cascadingActiveForMain ? 'overflow-hidden rounded-2xl' : ''}`}>
                <div
                  aria-hidden={cascadingActiveForMain || undefined}
                  className={`grid grid-cols-3 gap-1.5 transition-all sm:gap-2 ${
                    cascadingActiveForMain ? 'pointer-events-none select-none opacity-45 blur-[3px]' : ''
                  }`}
                >
                  {WHEEL_MENU_STYLES.map((styleItem) => {
                    const selected = menuStyle === styleItem.id;
                    const styleTitle = lang === 'tr' ? styleItem.titleTr : styleItem.titleEn;
                    return (
                      <button
                        key={styleItem.id}
                        type="button"
                        tabIndex={cascadingActiveForMain ? -1 : undefined}
                        aria-pressed={selected}
                        onClick={() => {
                          if (!cascadingActiveForMain) onChangeMenuStyle(styleItem.id);
                        }}
                        className={`flex min-h-[52px] min-w-0 flex-col items-center justify-center gap-1 rounded-xl border px-1.5 py-1.5 text-center transition-all active:scale-[0.97] ${
                          selected
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)] shadow-sm'
                            : 'border-[var(--line)] bg-[var(--inset)]/75 text-[var(--muted)] hover:border-[var(--accent)]/45 hover:text-[var(--ink)]'
                        }`}
                      >
                        <svg
                          viewBox="0 0 28 28"
                          fill="none"
                          className={`h-5 w-5 shrink-0 ${selected ? 'text-[var(--accent)]' : ''}`}
                        >
                          {renderWheelMenuStylePreviewSvg(styleItem.id)}
                        </svg>
                        <span className="max-w-full truncate break-normal py-[1px] text-[10.5px] font-semibold leading-tight [hyphens:none]">
                          {styleTitle}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {cascadingActiveForMain && (
                  <div className="absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-[var(--surface)]/45 p-3 backdrop-blur-[2px]">
                    <div className="flex max-w-[290px] flex-col items-center gap-1.5 rounded-2xl border border-amber-500/35 bg-[var(--surface)]/92 px-3.5 py-2.5 text-center shadow-lg">
                      <Info className="h-4 w-4 shrink-0 text-amber-500 dark:text-amber-400" />
                      <p className="text-[11px] font-semibold leading-snug break-normal text-[var(--ink)]">
                        {lang === 'tr'
                          ? 'Ana Çarkta Kademeli Başlatıcı aktif; bu tasarım yalnızca klasik çarkta görünür.'
                          : 'Cascading Launcher is active for the Main Wheel; this design only applies to the classic wheel.'}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Active Selected Slices Summary & Quick Remove */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[var(--muted)]">
                {lang === 'tr' ? 'Çarkta Aktif Kısayollar' : 'Active Wheel Shortcuts'}
              </p>
              <span className="font-mono-num tabular-nums text-xs font-semibold text-[var(--ink)]">
                {activeItems.length} / {maxWheelSlices} {t('PinnedCountSuffix', lang)}
              </span>
            </div>

            {notice && (
              <p className="text-xs font-medium text-[var(--accent)]">{notice}</p>
            )}

            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {activeItems.map((id, idx) => {
                const def = catalogById.get(id);
                if (!def) return null;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => toggleItem(id)}
                    className="flex min-h-[40px] min-w-0 items-center justify-between gap-1.5 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/12 px-2.5 py-1.5 text-left text-xs font-bold text-[var(--ink)] transition-colors hover:border-rose-500/60 hover:bg-rose-500/12 active:scale-[0.98]"
                    title={lang === 'tr' ? 'Çarktan çıkar' : 'Remove from wheel'}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="font-mono-num shrink-0 text-[10.5px] font-extrabold text-[var(--accent)]">
                        #{idx + 1}
                      </span>
                      <span className="truncate break-normal">{t(def.labelKey, lang)}</span>
                    </span>
                    <X className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Category Filter + Search */}
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {(
                [
                  ['all', t('CatAll', lang)],
                  ['nav', t('MainWheelCatNav', lang)],
                  ['media', t('MainWheelCatMedia', lang)],
                  ['tools', t('MainWheelCatTools', lang)],
                ] as const
              ).map(([cid, label]) => {
                const active = category === cid;
                return (
                  <button
                    key={cid}
                    type="button"
                    onClick={() => setCategory(cid)}
                    className={`flex min-h-[42px] min-w-0 items-center justify-center rounded-xl border px-2 text-xs font-semibold transition-colors break-normal sm:px-2.5 ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--ink)]'
                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('SearchToolsPlaceholder', lang)}
                className="morph-search-clean h-11 w-full rounded-2xl border border-[var(--line)] bg-[var(--inset)] pl-10 pr-4 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
              />
            </div>

            {/* Selectable Shortcut Cards with Add/Remove & Reorder */}
            <div className="grid max-h-64 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
              {filteredCatalog.map((item) => {
                const orderIdx = activeItems.indexOf(item.id);
                const selected = orderIdx >= 0;
                return (
                  <div
                    key={item.id}
                    onClick={() => toggleItem(item.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleItem(item.id);
                      }
                    }}
                    className={`flex min-h-[60px] min-w-0 cursor-pointer items-center justify-between gap-2 overflow-hidden rounded-2xl border px-3.5 py-1.5 text-left transition-colors ${
                      selected
                        ? 'border-[var(--accent)] bg-[var(--accent)]/14 text-[var(--ink)]'
                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--ink)] hover:border-[var(--accent)]/45'
                    }`}
                  >
                    <div className="min-w-0 py-0.5">
                      <p className="text-balance text-xs font-bold leading-snug text-[var(--ink)]">
                        {t(item.labelKey, lang)}
                      </p>
                      <p className="mt-0.5 text-pretty text-[11px] leading-snug text-[var(--muted)]">
                        {t(item.descKey, lang)}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {selected && orderIdx > 0 ? (
                        <button
                          type="button"
                          onClick={(e) => moveEarlier(item.id, e)}
                          title={t('MoveLeftShort', lang)}
                          aria-label={t('MoveLeftShort', lang)}
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--accent-text,var(--accent))] transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-btn-start,var(--accent))] hover:text-[var(--accent-single-ink)]"
                        >
                          <ArrowUp className="h-4 w-4" />
                        </button>
                      ) : (
                        <span className="h-10 w-10 shrink-0" aria-hidden="true" />
                      )}

                      <div className="flex w-7 shrink-0 items-center justify-end">
                        {selected ? (
                          <span className="font-mono-num tabular-nums text-right text-xs font-extrabold text-[var(--accent)]">
                            #{orderIdx + 1}
                          </span>
                        ) : (
                          <span className="h-4 w-4 rounded-full border border-[var(--line)]" />
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <p className="text-[11px] leading-relaxed text-[var(--muted)]">
            {t('MainWheelHoldHint', lang)}
          </p>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--line)] px-4 pt-3.5 pb-[calc(var(--morph-safe-bottom)+0.95rem)] sm:px-5 sm:pb-[max(0.95rem,var(--morph-safe-bottom))]">
          <button
            type="button"
            onClick={() => {
              setNotice(null);
              onResetDefaults();
            }}
            className="flex min-h-[44px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-3.5 py-2 text-center text-xs font-semibold leading-tight text-[var(--muted)] transition-colors hover:text-[var(--ink)] sm:flex-initial sm:px-4"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" />
            <span>{t('ResetWheelDefaults', lang)}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="morph-accent-btn flex min-h-[44px] min-w-[96px] flex-1 items-center justify-center rounded-2xl px-5 py-2 text-xs font-bold whitespace-nowrap sm:flex-initial sm:min-w-[120px] sm:px-6"
          >
            {t('Done', lang)}
          </button>
        </div>
      </div>
    </div>
  );
};

export {DEFAULT_MAIN_WHEEL_ITEMS};
