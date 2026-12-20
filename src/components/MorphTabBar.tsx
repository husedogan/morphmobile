import React, {useEffect, useRef} from 'react';
import {ExpTabTransitionPref} from '../data/models';

export interface MorphTabItem<T extends string = string> {
  id: T;
  label: string;
  Icon: React.ComponentType<{className?: string}>;
  badge?: string | number | null;
  dotColor?: string;
}

export interface MorphTabCustomTheme {
  trackBg?: string;
  trackBorder?: string;
  accent?: string;
  accentGlow?: string;
  muted?: string;
}

interface MorphTabBarProps<T extends string = string> {
  items: ReadonlyArray<MorphTabItem<T>>;
  activeId: T;
  onChange: (id: T) => void;
  ariaLabel: string;
  transitionMode?: ExpTabTransitionPref;
  className?: string;
  expandAllOnWide?: boolean;
  alwaysShowLabels?: boolean;
  fullWidthOnDesktop?: boolean;
  dense?: boolean;
  customTheme?: MorphTabCustomTheme;
  idPrefix?: string;
}

let globalTabTransitionMode: ExpTabTransitionPref = 'instant';

export function setGlobalTabTransition(mode: ExpTabTransitionPref): void {
  globalTabTransitionMode = mode;
}

export function getGlobalTabTransition(): ExpTabTransitionPref {
  return globalTabTransitionMode;
}

function resolveTransitionTiming(mode: ExpTabTransitionPref): {
  buttonTransition: string;
  labelTransition: string;
} {
  switch (mode) {
    case 'instant':
      return {
        buttonTransition: 'none',
        labelTransition: 'none',
      };
    case 'glide':
      return {
        buttonTransition:
          'background-color 260ms ease, border-color 260ms ease, color 260ms ease, box-shadow 260ms ease, padding 380ms cubic-bezier(0.22, 1, 0.36, 1), transform 280ms ease',
        labelTransition:
          'grid-template-columns 380ms cubic-bezier(0.22, 1, 0.36, 1), margin-left 380ms cubic-bezier(0.22, 1, 0.36, 1), opacity 260ms ease',
      };
    case 'spring':
      return {
        buttonTransition:
          'background-color 220ms ease, border-color 220ms ease, color 220ms ease, box-shadow 220ms ease, padding 420ms cubic-bezier(0.34, 1.45, 0.64, 1), transform 360ms cubic-bezier(0.34, 1.45, 0.64, 1)',
        labelTransition:
          'grid-template-columns 420ms cubic-bezier(0.34, 1.45, 0.64, 1), margin-left 420ms cubic-bezier(0.34, 1.45, 0.64, 1), opacity 220ms ease',
      };
    case 'liquid':
      return {
        buttonTransition:
          'background-color 260ms ease, border-color 260ms ease, color 260ms ease, box-shadow 260ms ease, padding 440ms cubic-bezier(0.2, 0.9, 0.3, 1.08), transform 320ms cubic-bezier(0.2, 0.9, 0.3, 1.08)',
        labelTransition:
          'grid-template-columns 440ms cubic-bezier(0.2, 0.9, 0.3, 1.08), margin-left 440ms cubic-bezier(0.2, 0.9, 0.3, 1.08), opacity 260ms ease',
      };
    case 'soft':
      return {
        buttonTransition:
          'background-color 240ms ease, border-color 240ms ease, color 240ms ease, box-shadow 240ms ease, padding 320ms cubic-bezier(0.4, 0, 0.2, 1), transform 240ms ease',
        labelTransition:
          'grid-template-columns 320ms cubic-bezier(0.4, 0, 0.2, 1), margin-left 320ms cubic-bezier(0.4, 0, 0.2, 1), opacity 260ms ease',
      };
    case 'classic':
    default:
      return {
        buttonTransition:
          'background-color 200ms ease, border-color 200ms ease, color 200ms ease, box-shadow 200ms ease, padding 260ms cubic-bezier(0.25, 0.8, 0.25, 1)',
        labelTransition:
          'grid-template-columns 260ms cubic-bezier(0.25, 0.8, 0.25, 1), margin-left 260ms cubic-bezier(0.25, 0.8, 0.25, 1), opacity 200ms ease',
      };
  }
}

/**
 * Tap-to-Expand Accessible Tab Bar:
 * - On mobile (or whenever `expandAllOnWide={false}`), inactive tabs collapse cleanly to their icon,
 *   and tapping a tab smoothly expands it to reveal its FULL, UNTRUNCATED label (zero clipping / zero ellipsis).
 * - Uses `grid-template-columns: 0fr -> 1fr` so the expanded label takes its exact natural width
 *   regardless of word length ("İndirmeler", "Dönüştür", "Depolama & Veri Güvenliği", etc.).
 * - Keeps horizontal scroll (`no-scrollbar overflow-x-auto`) if many tabs exceed narrow screens.
 */
export function MorphTabBar<T extends string = string>({
  items,
  activeId,
  onChange,
  ariaLabel,
  transitionMode,
  className = '',
  expandAllOnWide = true,
  alwaysShowLabels = false,
  fullWidthOnDesktop = false,
  dense = false,
  customTheme,
  idPrefix,
}: MorphTabBarProps<T>) {
  const effectiveTransitionMode = transitionMode ?? globalTabTransitionMode;
  const trackRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const timing = resolveTransitionTiming(effectiveTransitionMode);

  useEffect(() => {
    const scrollHorizontally = () => {
      const track = trackRef.current;
      const activeBtn = btnRefs.current[activeId];
      if (!track || !activeBtn) return;
      const trackWidth = track.clientWidth;
      if (track.scrollWidth <= trackWidth + 1) {
        if (track.scrollLeft !== 0) track.scrollLeft = 0;
        return;
      }
      const btnLeft = activeBtn.offsetLeft;
      const btnRight = btnLeft + activeBtn.offsetWidth;
      const pad = 12;
      const viewLeft = track.scrollLeft;
      const viewRight = viewLeft + trackWidth;
      let nextLeft: number | null = null;
      if (btnLeft - pad < viewLeft) {
        nextLeft = Math.max(0, btnLeft - pad);
      } else if (btnRight + pad > viewRight) {
        nextLeft = Math.min(track.scrollWidth - trackWidth, btnRight + pad - trackWidth);
      }
      if (nextLeft !== null && Math.abs(nextLeft - viewLeft) > 1) {
        track.scrollTo({
          left: nextLeft,
          behavior: effectiveTransitionMode === 'instant' ? 'auto' : 'smooth',
        });
      }
    };

    const raf = window.requestAnimationFrame(scrollHorizontally);
    const settleTimer =
      effectiveTransitionMode !== 'instant'
        ? window.setTimeout(scrollHorizontally, 340)
        : undefined;
    return () => {
      window.cancelAnimationFrame(raf);
      if (settleTimer !== undefined) window.clearTimeout(settleTimer);
    };
  }, [activeId, items.length, effectiveTransitionMode]);

  const trackStyle: React.CSSProperties | undefined = customTheme
    ? {
        backgroundColor: customTheme.trackBg,
        borderColor: customTheme.trackBorder,
      }
    : undefined;

  const isCrowded = !alwaysShowLabels && items.length >= 6;
  const wideExpand = expandAllOnWide && !alwaysShowLabels;

  return (
    <div
      ref={trackRef}
      role="tablist"
      aria-label={ariaLabel}
      style={trackStyle}
      className={`morph-tabbar-track no-scrollbar relative flex max-w-full flex-nowrap items-center justify-between overflow-x-auto rounded-2xl border border-[var(--line)] bg-[var(--inset)] ${
        isCrowded ? 'gap-0.5 p-1 md:gap-1 md:p-1.5' : 'gap-1 p-1.5'
      } ${
        fullWidthOnDesktop || alwaysShowLabels
          ? 'w-full'
          : isCrowded
            ? 'w-full md:w-auto'
            : 'w-full sm:w-auto'
      } ${className}`}
    >
      {items.map((item, idx) => {
        const active = activeId === item.id;
        const Icon = item.Icon;
        const badgePresent =
          item.badge !== undefined && item.badge !== null && String(item.badge).length > 0;
        const showLabelNow = active || alwaysShowLabels;

        const buttonSizeClasses = alwaysShowLabels
          ? 'min-h-[46px] flex-1 shrink-0 px-2.5 sm:px-3.5'
          : active
            ? `${dense ? 'min-h-[44px]' : 'min-h-[48px]'} shrink-0 ${
                dense
                  ? isCrowded
                    ? 'px-2.5 md:px-3'
                    : 'px-3'
                  : isCrowded
                    ? 'px-2.5 md:px-3.5'
                    : 'px-3.5'
              } ${
                items.length === 1
                  ? 'flex-1'
                  : fullWidthOnDesktop
                    ? isCrowded
                      ? 'md:flex-1'
                      : 'sm:flex-1'
                    : ''
              }`
            : `${dense ? 'min-h-[44px]' : 'min-h-[48px]'} flex-1 basis-0 ${
                badgePresent ? 'min-w-[36px] px-1' : 'min-w-[28px] px-0.5'
              } ${
                wideExpand
                  ? isCrowded
                    ? `${fullWidthOnDesktop ? 'md:flex-1' : 'md:flex-none'} md:basis-auto md:shrink-0 md:min-w-0 ${dense ? 'md:px-3' : 'md:px-3.5'}`
                    : `${fullWidthOnDesktop ? 'sm:flex-1' : 'sm:flex-none'} sm:basis-auto sm:shrink-0 sm:min-w-0 ${dense ? 'sm:px-3' : 'sm:px-3.5'}`
                  : ''
              }`;

        return (
          <button
            key={item.id}
            ref={(el) => {
              btnRefs.current[item.id] = el;
            }}
            id={idPrefix ? `${idPrefix}-tab-${item.id}` : undefined}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={idPrefix ? `${idPrefix}-panel` : undefined}
            tabIndex={active ? 0 : -1}
            aria-label={item.label}
            title={item.label}
            data-active={active ? 'true' : 'false'}
            onClick={() => onChange(item.id)}
            onKeyDown={(e) => {
              let nextIdx = -1;
              if (e.key === 'ArrowRight') nextIdx = (idx + 1) % items.length;
              else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + items.length) % items.length;
              else if (e.key === 'Home') nextIdx = 0;
              else if (e.key === 'End') nextIdx = items.length - 1;
              if (nextIdx >= 0) {
                e.preventDefault();
                const nextItem = items[nextIdx];
                onChange(nextItem.id);
                btnRefs.current[nextItem.id]?.focus();
              }
            }}
            style={{
              transition: timing.buttonTransition,
              ...(customTheme
                ? active
                  ? {
                      color: customTheme.accent,
                      borderColor: customTheme.accent,
                      backgroundColor: 'rgba(255,255,255,0.04)',
                      boxShadow: customTheme.accentGlow ? `0 0 12px ${customTheme.accentGlow}` : undefined,
                    }
                  : {color: customTheme.muted}
                : {}),
            }}
            className={`relative flex items-center justify-center rounded-xl py-2 text-xs font-semibold whitespace-nowrap break-normal [word-break:normal] [overflow-wrap:normal] [hyphens:none] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] active:scale-[0.97] ${buttonSizeClasses} ${
              active
                ? customTheme
                  ? 'border shadow-sm'
                  : 'border border-[var(--accent)] bg-[var(--surface)] text-[var(--accent-text)] shadow-sm ring-1 ring-[var(--accent)]/25'
                : 'border border-transparent text-[var(--muted)] hover:bg-[var(--surface)]/55 hover:text-[var(--ink)]'
            }`}
          >
            <span className="relative inline-flex shrink-0 items-center justify-center">
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  active && !customTheme ? 'text-[var(--accent-text)]' : ''
                }`}
              />
              {item.dotColor && (
                <span
                  aria-hidden="true"
                  style={{backgroundColor: item.dotColor}}
                  className="absolute -right-1 -top-1 h-1.5 w-1.5 rounded-full ring-1 ring-black/60"
                />
              )}
            </span>

            <span
              className={`grid items-center [grid-template-columns:var(--tab-cols)] ml-[var(--tab-ml)] opacity-[var(--tab-op)] ${
                showLabelNow
                  ? '[--tab-cols:1fr] [--tab-ml:0.4rem] [--tab-op:1]'
                  : '[--tab-cols:0fr] [--tab-ml:0px] [--tab-op:0]'
              } ${
                wideExpand
                  ? isCrowded
                    ? 'md:[--tab-cols:1fr] md:[--tab-ml:0.45rem] md:[--tab-op:1]'
                    : 'sm:[--tab-cols:1fr] sm:[--tab-ml:0.45rem] sm:[--tab-op:1]'
                  : ''
              }`}
              style={{
                transition: alwaysShowLabels ? 'none' : timing.labelTransition,
              }}
            >
              <span className="min-w-0 overflow-hidden py-[1px] leading-snug whitespace-nowrap break-normal [word-break:normal] [overflow-wrap:normal] [hyphens:none]">
                {item.label}
              </span>
            </span>

            {badgePresent && (
              <span
                className={`font-mono-num shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                  showLabelNow
                    ? 'ml-1.5'
                    : wideExpand
                      ? isCrowded
                        ? 'ml-1 md:ml-1.5'
                        : 'ml-1 sm:ml-1.5'
                      : 'ml-1'
                } ${
                  active
                    ? 'bg-[var(--accent)]/15 text-[var(--accent-text)]'
                    : 'bg-[var(--surface)] text-[var(--muted)]'
                }`}
              >
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
