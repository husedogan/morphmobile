import React, {useEffect, useMemo, useState} from 'react';
import {
  ArrowLeftRight,
  ArrowUp,
  Check,
  Info,
  Layers,
  MoreHorizontal,
  RotateCcw,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import {MorphTabBar} from './MorphTabBar';
import {UserFeedback} from '../engine/toastPolicy';
import {Lang, t} from '../data/i18n';
import {
  ALL_CONVERT_FORMATS_CATALOG,
  ALL_MAIN_WHEEL_CATALOG,
  ALL_TOOLS,
  ALL_WHEEL_ACTIONS_CATALOG,
  DEFAULT_WHEEL_CONFIG,
  MIN_WHEEL_SLICES,
  SERVER_TOOLS,
  ToolId,
  WHEEL_MENU_STYLES,
  WheelConfigPrefs,
  WheelDisplayMode,
  WheelMenuStylePref,
  WheelToolCategory,
  getMaxWheelSlicesForStyle,
  getWheelModeForKind,
  getWheelToolCategory,
  shortWheelToolLabel,
} from '../data/models';
import {renderWheelMenuStylePreviewSvg} from './WheelMenu';

export type CustomizeWheelTab = 'convert' | 'tools' | 'actions';

interface WheelCustomizeModalProps {
  open: boolean;
  initialTab?: CustomizeWheelTab;
  config: WheelConfigPrefs;
  menuStyle?: WheelMenuStylePref;
  mainWheelItems?: string[];
  cascadingActiveForMenus?: boolean;
  lang: Lang;
  onChangeConfig: (updater: (prev: WheelConfigPrefs) => WheelConfigPrefs) => void;
  onChangeMenuStyle?: (nextStyle: WheelMenuStylePref) => void;
  onChangeMainWheelItems?: (nextItems: string[]) => void;
  onClose: () => void;
  onShowToast?: (msg: string) => void;
}

export const WheelCustomizeModal: React.FC<WheelCustomizeModalProps> = ({
  open,
  initialTab = 'tools',
  config,
  menuStyle = 'classic',
  mainWheelItems,
  cascadingActiveForMenus = false,
  lang,
  onChangeConfig,
  onChangeMenuStyle,
  onChangeMainWheelItems,
  onClose,
  onShowToast,
}) => {
  const [activeTab, setActiveTab] = useState<CustomizeWheelTab>(initialTab);
  const [toolSearch, setToolSearch] = useState('');
  const [toolCat, setToolCat] = useState<WheelToolCategory>('all');
  const [limitAlert, setLimitAlert] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setToolSearch('');
      setToolCat('all');
      setLimitAlert(null);
    }
  }, [open, initialTab]);

  const allToolCatalog = useMemo(() => {
    const localIds = (Object.keys(ALL_TOOLS) as ToolId[]).filter((id) => id !== 'CONVERT');
    const localEntries = localIds.map((id) => {
      const def = ALL_TOOLS[id];
      const fullTitle = t(def.titleKey, lang);
      const shortLabel = shortWheelToolLabel(id, lang, fullTitle);
      const prefixed = `local:${id}`;
      return {
        id: prefixed,
        category: getWheelToolCategory(prefixed),
        shortLabel,
        fullTitle,
        desc: t(def.descKey, lang),
      };
    });

    const serverEntries = SERVER_TOOLS.map((srv) => {
      const fullTitle = lang === 'tr' ? srv.titleTr : srv.titleEn;
      const shortLabel = shortWheelToolLabel(srv.id, lang, fullTitle);
      const prefixed = `server:${srv.id}`;
      return {
        id: prefixed,
        category: getWheelToolCategory(prefixed),
        shortLabel,
        fullTitle,
        desc: lang === 'tr' ? srv.descTr : srv.descEn,
      };
    });

    return [...localEntries, ...serverEntries];
  }, [lang]);

  const filteredToolCatalog = useMemo(() => {
    const q = toolSearch.trim().toLowerCase();
    return allToolCatalog.filter((item) => {
      if (toolCat !== 'all' && item.category !== toolCat) return false;
      if (!q) return true;
      return (
        item.fullTitle.toLowerCase().includes(q) ||
        item.shortLabel.toLowerCase().includes(q) ||
        item.desc.toLowerCase().includes(q)
      );
    });
  }, [allToolCatalog, toolCat, toolSearch]);

  if (!open) return null;

  // B1 · C2: Isolated per-wheel viewMode
  const activeTabMode: WheelDisplayMode = getWheelModeForKind(config, activeTab);
  const modeKeyForTab = (tab: CustomizeWheelTab): 'modeConvert' | 'modeTools' | 'modeActions' =>
    tab === 'convert' ? 'modeConvert' : tab === 'tools' ? 'modeTools' : 'modeActions';
  const styleKeyForTab = (tab: CustomizeWheelTab): 'styleConvert' | 'styleTools' | 'styleActions' =>
    tab === 'convert' ? 'styleConvert' : tab === 'tools' ? 'styleTools' : 'styleActions';

  // B2 · C3: Isolated per-wheel style with fallback to global menuStyle
  const activeTabStyle: WheelMenuStylePref =
    (activeTab === 'convert'
      ? config.styleConvert
      : activeTab === 'tools'
        ? config.styleTools
        : config.styleActions) ?? menuStyle;
  const maxWheelSlices = getMaxWheelSlicesForStyle(activeTabStyle);
  const maxMainWheelSlices = getMaxWheelSlicesForStyle(config.styleMain ?? menuStyle);

  const setMode = (mode: WheelDisplayMode) => {
    const mk = modeKeyForTab(activeTab);
    onChangeConfig((prev) => ({...prev, [mk]: mode}));
  };

  const setStyleForActiveTab = (nextStyle: WheelMenuStylePref) => {
    const sk = styleKeyForTab(activeTab);
    onChangeConfig((prev) => ({...prev, [sk]: nextStyle}));
  };

  const applyStyleToAllWheels = (nextStyle: WheelMenuStylePref) => {
    onChangeMenuStyle?.(nextStyle);
    onChangeConfig((prev) => ({
      ...prev,
      styleConvert: nextStyle,
      styleTools: nextStyle,
      styleActions: nextStyle,
      styleMain: nextStyle,
    }));
    UserFeedback.silent(
      lang === 'tr' ? 'Çark tasarımı tüm çarklara uygulandı.' : 'Wheel design applied to all wheels.'
    );
  };

  const togglePinnedItem = (
    listKey: 'pinnedConvert' | 'pinnedTools' | 'pinnedActions',
    itemId: string
  ) => {
    const currentList = (config[listKey] ?? []).slice(0, maxWheelSlices);
    const alreadyExists = currentList.includes(itemId);
    if (alreadyExists && currentList.length <= MIN_WHEEL_SLICES) {
      const msg = t('WheelMinLimitToast', lang);
      setLimitAlert(msg);
      onShowToast?.(msg);
      return;
    }
    if (!alreadyExists && currentList.length >= maxWheelSlices) {
      const msg =
        lang === 'tr'
          ? `Çarka en fazla ${maxWheelSlices} seçenek eklenebilir.`
          : `Maximum ${maxWheelSlices} items per wheel.`;
      setLimitAlert(msg);
      onShowToast?.(msg);
      return;
    }

    setLimitAlert(null);
    const mk =
      listKey === 'pinnedConvert'
        ? 'modeConvert'
        : listKey === 'pinnedTools'
          ? 'modeTools'
          : 'modeActions';
    onChangeConfig((prev) => {
      const current = (prev[listKey] ?? []).slice(0, maxWheelSlices);
      const exists = current.includes(itemId);
      const nextList = exists
        ? current.filter((x) => x !== itemId)
        : [...current, itemId].slice(0, maxWheelSlices);
      return {
        ...prev,
        [mk]: 'pinned',
        [listKey]: nextList,
      };
    });
  };

  const moveItemEarlier = (
    listKey: 'pinnedConvert' | 'pinnedTools' | 'pinnedActions',
    itemId: string,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    const mk =
      listKey === 'pinnedConvert'
        ? 'modeConvert'
        : listKey === 'pinnedTools'
          ? 'modeTools'
          : 'modeActions';
    onChangeConfig((prev) => {
      const current = [...(prev[listKey] ?? []).slice(0, maxWheelSlices)];
      const idx = current.indexOf(itemId);
      if (idx <= 0) return prev;
      const [picked] = current.splice(idx, 1);
      current.splice(idx - 1, 0, picked);
      return {
        ...prev,
        [mk]: 'pinned',
        [listKey]: current,
      };
    });
  };

  const modeCards: Array<{
    id: WheelDisplayMode;
    title: string;
    desc: string;
    Icon: React.FC<{className?: string}>;
  }> = [
    {
      id: 'smart',
      title: t('WheelModeSmart', lang),
      desc: t('WheelModeSmartDesc', lang),
      Icon: Sparkles,
    },
    {
      id: 'pinned',
      title: t('WheelModePinned', lang),
      desc: t('WheelModePinnedDesc', lang),
      Icon: Star,
    },
    {
      id: 'all',
      title: t('WheelModeAll', lang),
      desc: t('WheelModeAllDesc', lang),
      Icon: Layers,
    },
  ];

  const activePinnedList = (
    activeTab === 'convert'
      ? config.pinnedConvert
      : activeTab === 'tools'
        ? config.pinnedTools
        : config.pinnedActions
  ).slice(0, maxWheelSlices);

  const activePinnedCount = activePinnedList.length;

  /**
   * Fixed-geometry right-hand control cluster so single-digit (#3) and two-digit (#12)
   * badges NEVER shift the horizontal column alignment of the [ ↑ ] move-up arrow!
   */
  const renderOrderControls = (
    listKey: 'pinnedConvert' | 'pinnedTools' | 'pinnedActions',
    itemId: string,
    orderIdx: number
  ) => {
    const pinned = orderIdx >= 0;
    return (
      <div className="flex shrink-0 items-center gap-1.5">
        {pinned && orderIdx > 0 ? (
          <button
            type="button"
            onClick={(e) => moveItemEarlier(listKey, itemId, e)}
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
          {pinned ? (
            <span className="font-mono-num tabular-nums text-right text-xs font-extrabold text-[var(--accent)]">
              #{orderIdx + 1}
            </span>
          ) : (
            <span className="h-4 w-4 rounded-full border border-[var(--line)]" />
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/65 px-safe backdrop-blur-sm sm:items-center sm:pt-[max(1.25rem,var(--morph-safe-top))] sm:pb-[max(1.25rem,var(--morph-safe-bottom))] sm:pl-[max(1.25rem,var(--morph-safe-left))] sm:pr-[max(1.25rem,var(--morph-safe-right))]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t('WheelCustomizeTitle', lang)}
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
                {t('WheelCustomizeTitle', lang)}
              </h2>
              <p className="mt-0.5 text-xs leading-snug text-[var(--muted)]">
                {t('WheelCustomizeSubtitle', lang)}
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
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 pt-4 pb-5">
          {/* Top 3 Wheel Selector Tabs so Style & View Mode clearly apply per-wheel (B1·C2 & B2·C3) */}
          <MorphTabBar
            ariaLabel={t('CustomizeWheel', lang)}
            activeId={activeTab}
            alwaysShowLabels
            fullWidthOnDesktop
            onChange={(next) => {
              setActiveTab(next);
              setLimitAlert(null);
            }}
            items={[
              {id: 'convert', label: t('TabConvertWheel', lang), Icon: ArrowLeftRight},
              {id: 'tools', label: t('TabToolsWheel', lang), Icon: SlidersHorizontal},
              {id: 'actions', label: t('TabActionsWheel', lang), Icon: MoreHorizontal},
            ]}
          />

          {/* Opened Radial Wheel Design Selector — isolated per wheel + "Tümüne Uygula" shortcut (B2·C3) */}
          {onChangeMenuStyle && (
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--muted)]">
                  {lang === 'tr' ? 'Açılır Çark Tasarımı' : 'Opened Wheel Design'}
                </p>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[var(--accent-text)]">
                    {(() => {
                      const meta =
                        WHEEL_MENU_STYLES.find((m) => m.id === activeTabStyle) ?? WHEEL_MENU_STYLES[0];
                      return lang === 'tr' ? meta.titleTr : meta.titleEn;
                    })()}
                  </span>
                  {!cascadingActiveForMenus && (
                    <button
                      type="button"
                      onClick={() => applyStyleToAllWheels(activeTabStyle)}
                      className="min-h-[36px] rounded-full border border-[var(--line)] bg-[var(--inset)] px-3 text-[11px] font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
                    >
                      {lang === 'tr' ? 'Tümüne Uygula' : 'Apply to All'}
                    </button>
                  )}
                </div>
              </div>
              <div className={`relative ${cascadingActiveForMenus ? 'overflow-hidden rounded-2xl' : ''}`}>
                <div
                  aria-hidden={cascadingActiveForMenus || undefined}
                  className={`grid grid-cols-3 gap-1.5 transition-all sm:gap-2 ${
                    cascadingActiveForMenus ? 'pointer-events-none select-none opacity-45 blur-[3px]' : ''
                  }`}
                >
                  {WHEEL_MENU_STYLES.map((styleItem) => {
                    const selected = activeTabStyle === styleItem.id;
                    const styleTitle = lang === 'tr' ? styleItem.titleTr : styleItem.titleEn;
                    return (
                      <button
                        key={styleItem.id}
                        type="button"
                        tabIndex={cascadingActiveForMenus ? -1 : undefined}
                        aria-pressed={selected}
                        onClick={() => {
                          if (!cascadingActiveForMenus) setStyleForActiveTab(styleItem.id);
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
                {cascadingActiveForMenus && (
                  <div className="absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-[var(--surface)]/45 p-3 backdrop-blur-[2px]">
                    <div className="flex max-w-[290px] flex-col items-center gap-1.5 rounded-2xl border border-amber-500/35 bg-[var(--surface)]/92 px-3.5 py-2.5 text-center shadow-lg">
                      <Info className="h-4 w-4 shrink-0 text-amber-500 dark:text-amber-400" />
                      <p className="text-[11px] font-semibold leading-snug break-normal text-[var(--ink)]">
                        {lang === 'tr'
                          ? 'Bu menüde Kademeli Başlatıcı aktif; bu tasarım yalnızca klasik çarkta görünür.'
                          : 'Cascading Launcher is active for this menu; this design only applies to the classic wheel.'}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 3 Display Modes — isolated per wheel (B1·C2) */}
          <div>
            <p className="mb-2 text-xs font-semibold text-[var(--muted)]">
              {t('WheelModeLabel', lang)}
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {modeCards.map(({id, title, desc, Icon}) => {
                const active = activeTabMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setMode(id)}
                    className={`flex min-h-[84px] flex-col justify-between rounded-2xl border p-3.5 text-left transition-colors ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent)]/14 text-[var(--ink)]'
                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--ink)] hover:border-[var(--accent)]/45'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold whitespace-nowrap">
                        <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                        <span>{title}</span>
                      </span>
                      {active && <Check className="h-4 w-4 shrink-0 text-[var(--accent)]" />}
                    </div>
                    <p className="mt-1.5 text-[11px] leading-snug text-[var(--muted)]">{desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* E·C5: Hide pinned selection list & count when mode is 'all' */}
          {activeTabMode !== 'all' && (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[var(--muted)]">
                {t('PinnedItemsHeader', lang)}
              </p>
              <span className="font-mono-num tabular-nums text-xs font-semibold text-[var(--ink)]">
                {activePinnedCount} / {maxWheelSlices} {t('PinnedCountSuffix', lang)}
              </span>
            </div>

            {limitAlert && (
              <p className="mt-1.5 text-xs font-medium text-[var(--accent)]">{limitAlert}</p>
            )}

            {/* B3 · C1: Quick-access Araçlar çarkı öğeleri (Stüdyo, Fotoğraf, Kitaplık, Dosya Seç, Sunucu, Link İndir) */}
            {activeTab === 'tools' && mainWheelItems && onChangeMainWheelItems && (
              <div className="mt-3 rounded-2xl border border-[var(--line)] bg-[var(--inset)]/60 p-3">
                <p className="mb-2 text-[11px] font-bold text-[var(--muted)]">
                  {lang === 'tr' ? 'Hızlı Araçlar Çarkı Öğeleri' : 'Quick Tools Wheel Items'}
                </p>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {ALL_MAIN_WHEEL_CATALOG.slice(0, 7).map((item) => {
                    const active = mainWheelItems.includes(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          const exists = mainWheelItems.includes(item.id);
                          if (exists && mainWheelItems.length <= MIN_WHEEL_SLICES) {
                            const msg = t('MainWheelMinLimitToast', lang);
                            setLimitAlert(msg);
                            onShowToast?.(msg);
                            return;
                          }
                          if (!exists && mainWheelItems.length >= maxMainWheelSlices) {
                            const msg =
                              lang === 'tr'
                                ? `Çarka en fazla ${maxMainWheelSlices} seçenek eklenebilir.`
                                : `Maximum ${maxMainWheelSlices} items per wheel.`;
                            setLimitAlert(msg);
                            onShowToast?.(msg);
                            return;
                          }
                          setLimitAlert(null);
                          const next = exists
                            ? mainWheelItems.filter((x) => x !== item.id)
                            : [...mainWheelItems, item.id].slice(0, maxMainWheelSlices);
                          if (next.length >= MIN_WHEEL_SLICES) onChangeMainWheelItems(next);
                        }}
                        className={`flex min-h-[40px] items-center justify-between gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--accent)]/14 text-[var(--ink)]'
                            : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
                        }`}
                      >
                        <span className="truncate">{t(item.labelKey, lang)}</span>
                        {active && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Tab Body: Convert Formats — uniform h-12 cards & pixel-aligned arrows */}
            {activeTab === 'convert' && (
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {ALL_CONVERT_FORMATS_CATALOG.map((fmt) => {
                  const orderIdx = config.pinnedConvert.slice(0, maxWheelSlices).indexOf(fmt);
                  const pinned = orderIdx >= 0;
                  return (
                    <div
                      key={fmt}
                      onClick={() => togglePinnedItem('pinnedConvert', fmt)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          togglePinnedItem('pinnedConvert', fmt);
                        }
                      }}
                      className={`flex min-h-[48px] min-w-0 cursor-pointer items-center justify-between gap-2 overflow-hidden rounded-2xl border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                        pinned
                          ? 'border-[var(--accent)] bg-[var(--accent)]/14 text-[var(--ink)]'
                          : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {/* ASCII .toUpperCase() prevents Turkish locale CSS uppercase turning gif/ico/avi into GİF/İCO/AVİ */}
                      <span className="truncate font-mono-num">{fmt.toUpperCase()}</span>
                      {renderOrderControls('pinnedConvert', fmt, orderIdx)}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Tab Body: Tools with Category Filters — uniform h-[60px] cards & aligned arrows */}
            {activeTab === 'tools' && (
              <div className="mt-3 space-y-2.5">
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                  {(
                    [
                      ['all', t('CatAll', lang)],
                      ['edit', t('CatEdit', lang)],
                      ['pdf_doc', t('CatPdfDoc', lang)],
                      ['media', t('CatMedia', lang)],
                      ['batch', t('CatBatch', lang)],
                    ] as const
                  ).map(([cid, clabel]) => {
                    const active = toolCat === cid;
                    return (
                      <button
                        key={cid}
                        type="button"
                        onClick={() => setToolCat(cid)}
                        className={`flex min-h-[38px] min-w-0 items-center justify-center rounded-xl border px-2 text-center text-[11px] font-semibold transition-colors break-normal ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--ink)]'
                            : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        <span className="truncate break-normal">{clabel}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="relative">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
                  <input
                    type="search"
                    value={toolSearch}
                    onChange={(e) => setToolSearch(e.target.value)}
                    placeholder={t('SearchToolsPlaceholder', lang)}
                    className="morph-search-clean h-11 w-full rounded-2xl border border-[var(--line)] bg-[var(--inset)] pl-10 pr-4 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div className="grid max-h-60 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                  {filteredToolCatalog.map((tool) => {
                    const orderIdx = config.pinnedTools.slice(0, maxWheelSlices).indexOf(tool.id);
                    const pinned = orderIdx >= 0;
                    return (
                      <div
                        key={tool.id}
                        onClick={() => togglePinnedItem('pinnedTools', tool.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            togglePinnedItem('pinnedTools', tool.id);
                          }
                        }}
                        className={`flex min-h-[60px] min-w-0 cursor-pointer items-center justify-between gap-2 overflow-hidden rounded-2xl border px-3.5 py-1.5 text-left transition-colors ${
                          pinned
                            ? 'border-[var(--accent)] bg-[var(--accent)]/14 text-[var(--ink)]'
                            : 'border-[var(--line)] bg-[var(--inset)] text-[var(--ink)] hover:border-[var(--accent)]/45'
                        }`}
                      >
                        <div className="min-w-0 py-0.5">
                          <p className="text-balance text-xs font-bold leading-snug text-[var(--ink)]">
                            {tool.fullTitle}
                          </p>
                          <p className="mt-0.5 text-[11px] leading-snug text-[var(--muted)]">
                            {tool.shortLabel}
                          </p>
                        </div>

                        {renderOrderControls('pinnedTools', tool.id, orderIdx)}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Tab Body: File Actions — uniform h-12 cards & aligned arrows */}
            {activeTab === 'actions' && (
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {ALL_WHEEL_ACTIONS_CATALOG.map((act) => {
                  const orderIdx = config.pinnedActions.slice(0, maxWheelSlices).indexOf(act.id);
                  const pinned = orderIdx >= 0;
                  return (
                    <div
                      key={act.id}
                      onClick={() => togglePinnedItem('pinnedActions', act.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          togglePinnedItem('pinnedActions', act.id);
                        }
                      }}
                      className={`flex min-h-[48px] min-w-0 cursor-pointer items-center justify-between gap-2 overflow-hidden rounded-2xl border px-3.5 py-1.5 transition-colors ${
                        pinned
                          ? 'border-[var(--accent)] bg-[var(--accent)]/14 text-[var(--ink)]'
                          : 'border-[var(--line)] bg-[var(--inset)] text-[var(--ink)] hover:border-[var(--accent)]/45'
                      }`}
                    >
                      <span className="truncate text-xs font-bold">{t(act.labelKey, lang)}</span>
                      {renderOrderControls('pinnedActions', act.id, orderIdx)}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          )}

          <p className="text-[11px] leading-relaxed text-[var(--muted)]">{t('WheelHoldHint', lang)}</p>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--line)] px-4 pt-3.5 pb-[calc(var(--morph-safe-bottom)+0.95rem)] sm:px-5 sm:pb-[max(0.95rem,var(--morph-safe-bottom))]">
          <button
            type="button"
            onClick={() => {
              setLimitAlert(null);
              onChangeConfig(() => DEFAULT_WHEEL_CONFIG);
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
