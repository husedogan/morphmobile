import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import type {ExpTabTransitionPref} from '../data/models';

const TAB_TRANSITION_EVENT = 'morph-tab-transition-change';
const VALID_MODES = new Set<ExpTabTransitionPref>([
  'instant',
  'classic',
  'glide',
  'spring',
  'liquid',
  'soft',
]);

function normalizeMode(raw?: string | null): ExpTabTransitionPref {
  if (raw && VALID_MODES.has(raw as ExpTabTransitionPref)) {
    return raw as ExpTabTransitionPref;
  }
  return 'instant';
}

let currentGlobalTabTransition: ExpTabTransitionPref = 'instant';

export function setGlobalTabTransition(mode: ExpTabTransitionPref): void {
  const safe = normalizeMode(mode);
  if (currentGlobalTabTransition === safe) return;
  currentGlobalTabTransition = safe;
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.morphTabTransition = safe;
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<ExpTabTransitionPref>(TAB_TRANSITION_EVENT, {detail: safe}));
  }
}

export function useGlobalTabTransition(override?: ExpTabTransitionPref): ExpTabTransitionPref {
  const [mode, setMode] = useState<ExpTabTransitionPref>(() => {
    if (override) return normalizeMode(override);
    if (typeof document !== 'undefined') {
      const fromDom = document.documentElement.dataset.morphTabTransition;
      if (fromDom) return normalizeMode(fromDom);
    }
    return currentGlobalTabTransition;
  });

  useEffect(() => {
    if (override) {
      setMode(normalizeMode(override));
      return;
    }
    setMode(currentGlobalTabTransition);
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<ExpTabTransitionPref>).detail;
      if (detail) setMode(normalizeMode(detail));
    };
    window.addEventListener(TAB_TRANSITION_EVENT, handler);
    return () => window.removeEventListener(TAB_TRANSITION_EVENT, handler);
  }, [override]);

  return override ? normalizeMode(override) : mode;
}

function useIsWideViewport(): boolean {
  const [wide, setWide] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(min-width: 640px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 640px)');
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  return wide;
}

export interface MorphTabItem<T extends string = string> {
  id: T;
  label: string;
  Icon: React.ComponentType<{className?: string}>;
  /** Optional count shown next to inactive icon or inside active label */
  count?: number;
}

export interface MorphTabBarCustomTheme {
  trackBg: string;
  trackBorder: string;
  accent: string;
  accentGlow?: string;
  muted: string;
}

interface MorphTabBarProps<T extends string> {
  items: ReadonlyArray<MorphTabItem<T>>;
  activeId: T | null;
  onChange: (id: T) => void;
  ariaLabel: string;
  transitionMode?: ExpTabTransitionPref;
  /** Visual surface of the outer track (defaults to 'surface') */
  tone?: 'surface' | 'inset';
  /** Extra classes on the outer track */
  className?: string;
  /** Compact mode for dense 7-icon bars (e.g. Admin Panel) */
  dense?: boolean;
  /** Navigation semantics (uses aria-current="page" instead of role="tab") */
  navMode?: boolean;
  /** Expand all tab labels on landscape/wide viewports >= 640px (default true) */
  expandAllOnWide?: boolean;
  /** Always keep all tab labels visible on every viewport including portrait mobile (default false) */
  alwaysShowLabels?: boolean;
  /** Keep every tab at an equal fixed width with zero grow/shrink on selection (default false) */
  equalWidth?: boolean;
  /** Independent theme override (used by Admin Panel) */
  customTheme?: MorphTabBarCustomTheme;
}

export function MorphTabBar<T extends string>({
  items,
  activeId,
  onChange,
  ariaLabel,
  transitionMode,
  tone = 'surface',
  className = '',
  dense = false,
  navMode = false,
  expandAllOnWide = true,
  alwaysShowLabels,
  equalWidth,
  customTheme,
}: MorphTabBarProps<T>) {
  const mode = useGlobalTabTransition(transitionMode);
  const isWide = useIsWideViewport();
  // C6 & C7: Persistent tab labels and equal weight=1 widths by default for 2–4 tabs
  const effectiveAlwaysShowLabels = alwaysShowLabels ?? items.length <= 4;
  const effectiveEqualWidth = equalWidth ?? items.length <= 4;
  const showAllLabels = effectiveAlwaysShowLabels || (expandAllOnWide && isWide);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const pillRef = useRef<HTMLSpanElement | null>(null);
  const btnRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const rafRef = useRef<number | null>(null);
  const physRef = useRef({
    x: 0,
    w: 0,
    vx: 0,
    vw: 0,
    lastTs: 0,
    initialized: false,
  });

  const useSlidingPill = mode === 'glide' || mode === 'liquid';
  const compact = dense || items.length >= 6;

  // Stutter-free 60/120fps direct-DOM rAF sliding pill (deliberate, slower, silky motion)
  useLayoutEffect(() => {
    if (!useSlidingPill) {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      physRef.current.initialized = false;
      return;
    }

    const applyPill = (x: number, w: number, scaleY = 1) => {
      const pill = pillRef.current;
      if (!pill) return;
      pill.style.opacity = '1';
      pill.style.width = `${w.toFixed(2)}px`;
      pill.style.transform =
        Math.abs(scaleY - 1) > 0.002
          ? `translate3d(${x.toFixed(2)}px, 0, 0) scaleY(${scaleY.toFixed(3)})`
          : `translate3d(${x.toFixed(2)}px, 0, 0)`;
    };

    const getTarget = () => {
      const btn = activeId ? btnRefs.current.get(activeId) : undefined;
      if (!btn || btn.offsetWidth <= 0) return null;
      return {x: btn.offsetLeft, w: btn.offsetWidth};
    };

    const startLoop = () => {
      if (rafRef.current !== null) return;
      physRef.current.lastTs = performance.now();

      const step = (now: number) => {
        const target = getTarget();
        const pill = pillRef.current;
        if (!target || !pill) {
          if (pill) pill.style.opacity = '0';
          rafRef.current = null;
          return;
        }

        const p = physRef.current;
        if (!p.initialized) {
          p.x = target.x;
          p.w = target.w;
          p.vx = 0;
          p.vw = 0;
          p.initialized = true;
          applyPill(p.x, p.w, 1);
          rafRef.current = null;
          return;
        }

        const dt = Math.min(0.032, Math.max(0.004, (now - p.lastTs) / 1000));
        p.lastTs = now;

        if (mode === 'liquid') {
          // Deliberate lush spring for fluid capsule glide
          const k = 175;
          const c = 19;
          const ax = (target.x - p.x) * k - p.vx * c;
          const aw = (target.w - p.w) * k - p.vw * c;
          p.vx += ax * dt;
          p.vw += aw * dt;
          p.x += p.vx * dt;
          p.w = Math.max(24, p.w + p.vw * dt);
          const speedRatio = Math.min(1, Math.abs(p.vx) / 1300);
          const scaleY = 1 - speedRatio * 0.05;
          applyPill(p.x, p.w, scaleY);

          const settled =
            Math.abs(target.x - p.x) < 0.2 &&
            Math.abs(target.w - p.w) < 0.2 &&
            Math.abs(p.vx) < 1.2 &&
            Math.abs(p.vw) < 1.2;

          if (settled) {
            p.x = target.x;
            p.w = target.w;
            p.vx = 0;
            p.vw = 0;
            applyPill(p.x, p.w, 1);
            rafRef.current = null;
            return;
          }
        } else {
          // Deliberate silky glide (half previous speed for ultra-smooth perception)
          const alpha = 1 - Math.exp(-dt * 11);
          p.x += (target.x - p.x) * alpha;
          p.w += (target.w - p.w) * alpha;
          applyPill(p.x, p.w, 1);

          if (Math.abs(target.x - p.x) < 0.2 && Math.abs(target.w - p.w) < 0.2) {
            p.x = target.x;
            p.w = target.w;
            applyPill(p.x, p.w, 1);
            rafRef.current = null;
            return;
          }
        }

        rafRef.current = window.requestAnimationFrame(step);
      };

      rafRef.current = window.requestAnimationFrame(step);
    };

    const initialTarget = getTarget();
    if (!initialTarget) {
      if (pillRef.current) pillRef.current.style.opacity = '0';
      return;
    }

    if (!physRef.current.initialized) {
      physRef.current.x = initialTarget.x;
      physRef.current.w = initialTarget.w;
      physRef.current.initialized = true;
      applyPill(initialTarget.x, initialTarget.w, 1);
    } else {
      startLoop();
    }

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && trackRef.current) {
      ro = new ResizeObserver(() => {
        startLoop();
      });
      ro.observe(trackRef.current);
      btnRefs.current.forEach((el) => ro?.observe(el));
    }

    return () => {
      ro?.disconnect();
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [useSlidingPill, activeId, items.length, mode, showAllLabels]);

  // Deliberate, slower, silky intrinsic label transitions
  const labelTransition =
    mode === 'instant'
      ? 'none'
      : mode === 'spring'
        ? 'grid-template-columns 460ms cubic-bezier(0.34, 1.36, 0.64, 1), opacity 320ms ease-out, margin-left 420ms cubic-bezier(0.34, 1.36, 0.64, 1), transform 460ms cubic-bezier(0.34, 1.36, 0.64, 1)'
        : mode === 'liquid'
          ? 'grid-template-columns 420ms cubic-bezier(0.22, 1.16, 0.36, 1), opacity 300ms ease-out, margin-left 400ms ease-out'
          : mode === 'soft'
            ? 'grid-template-columns 480ms ease-out, opacity 420ms ease-out, margin-left 460ms ease-out'
            : mode === 'glide'
              ? 'grid-template-columns 380ms cubic-bezier(0.22, 1, 0.36, 1), opacity 300ms ease-out, margin-left 380ms cubic-bezier(0.22, 1, 0.36, 1)'
              : 'grid-template-columns 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 280ms ease-out, margin-left 340ms ease-out';

  const buttonTransition =
    mode === 'instant'
      ? 'none'
      : mode === 'spring'
        ? 'padding 420ms cubic-bezier(0.34, 1.34, 0.64, 1), background-color 300ms ease-out, color 260ms ease-out'
        : mode === 'soft'
          ? 'padding 460ms ease-out, background-color 400ms ease-out, color 340ms ease-out'
          : 'padding 340ms cubic-bezier(0.22, 1, 0.36, 1), background-color 280ms ease-out, color 240ms ease-out';

  const trackPad = compact && !showAllLabels ? 'p-1 gap-0.5' : 'p-1.5 gap-1';
  const pillInset = compact && !showAllLabels ? 'top-1 bottom-1' : 'top-1.5 bottom-1.5';

  const trackStyle: React.CSSProperties | undefined = customTheme
    ? {
        backgroundColor: customTheme.trackBg,
        border: `1px solid ${customTheme.trackBorder}`,
      }
    : undefined;

  const trackBaseClasses = customTheme
    ? `relative flex w-full items-center overflow-hidden rounded-2xl ${trackPad}`
    : `relative flex w-full items-center overflow-hidden rounded-2xl border border-[var(--line)] ${
        tone === 'inset' ? 'bg-[var(--inset)]' : 'bg-[var(--surface)]'
      } ${trackPad}`;

  return (
    <div
      ref={trackRef}
      role={navMode ? undefined : 'tablist'}
      aria-label={ariaLabel}
      style={trackStyle}
      className={`${trackBaseClasses} ${className}`}
    >
      {/* 120fps rAF Sliding Pill for 'glide' and 'liquid' modes */}
      {useSlidingPill && (
        <span
          ref={pillRef}
          aria-hidden="true"
          className={`pointer-events-none absolute ${pillInset} left-0 z-0 rounded-xl shadow-sm will-change-transform ${
            customTheme ? '' : 'morph-accent-solid'
          }`}
          style={{
            opacity: 0,
            ...(customTheme
              ? {
                  backgroundColor: customTheme.accent,
                  boxShadow: customTheme.accentGlow
                    ? `0 2px 12px ${customTheme.accentGlow}`
                    : undefined,
                }
              : {}),
          }}
        />
      )}

      {items.map((item) => {
        const active = activeId === item.id;
        const labelExpanded = active || showAllLabels;
        const Icon = item.Icon;
        const activePad = effectiveEqualWidth
          ? 'px-2 py-1.5 sm:px-3'
          : showAllLabels
            ? dense
              ? 'px-2.5'
              : 'px-3.5'
            : dense
              ? 'px-2.5 sm:px-3.5'
              : compact
                ? 'px-2.5 sm:px-3.5'
                : 'px-3.5 sm:px-4';
        const inactivePad = effectiveEqualWidth
          ? 'px-2 py-1.5 sm:px-3'
          : showAllLabels
            ? dense
              ? 'px-2'
              : 'px-3'
            : compact
              ? 'px-0.5'
              : 'px-1.5';
        const showSolidOnButton = active && !useSlidingPill;

        const btnStyle: React.CSSProperties = {
          flex: effectiveEqualWidth
            ? '1 1 0%'
            : showAllLabels
              ? dense
                ? '1 1 auto'
                : '0 1 auto'
              : active
                ? '0 0 auto'
                : '1 1 auto',
          transition: effectiveEqualWidth ? 'background-color 240ms ease-out, color 200ms ease-out' : buttonTransition,
          ...(customTheme
            ? {
                backgroundColor: showSolidOnButton ? customTheme.accent : 'transparent',
                color: active ? '#ffffff' : customTheme.muted,
                boxShadow:
                  showSolidOnButton && customTheme.accentGlow
                    ? `0 2px 12px ${customTheme.accentGlow}`
                    : undefined,
              }
            : {}),
        };

        return (
          <button
            key={item.id}
            ref={(el) => {
              if (el) btnRefs.current.set(item.id, el);
              else btnRefs.current.delete(item.id);
            }}
            type="button"
            role={navMode ? undefined : 'tab'}
            aria-selected={navMode ? undefined : active}
            aria-current={navMode && active ? 'page' : undefined}
            aria-label={item.label}
            title={item.label}
            onClick={() => onChange(item.id)}
            style={btnStyle}
            className={`relative z-10 flex ${
              alwaysShowLabels
                ? 'min-h-[46px] flex-col gap-1 sm:min-h-[44px] sm:flex-row sm:gap-1.5'
                : 'min-h-[42px] sm:min-h-[44px]'
            } min-w-0 items-center justify-center rounded-xl font-semibold whitespace-nowrap focus:outline-none active:scale-[0.97] ${
              alwaysShowLabels
                ? 'text-[11px] sm:text-xs'
                : dense
                  ? 'text-[11px] sm:text-[11.5px]'
                  : compact
                    ? 'text-[11.5px] sm:text-xs'
                    : 'text-xs'
            } ${
              active
                ? `${
                    customTheme
                      ? ''
                      : showSolidOnButton
                        ? 'morph-accent-solid shadow-sm'
                        : 'text-[var(--accent-single-ink)]'
                  } ${activePad}`
                : `${inactivePad} ${
                    customTheme
                      ? ''
                      : tone === 'inset'
                        ? 'text-[var(--muted)] hover:bg-[var(--surface)]/70 hover:text-[var(--ink)]'
                        : 'text-[var(--muted)] hover:bg-[var(--inset)] hover:text-[var(--ink)]'
                  }`
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />

            {alwaysShowLabels ? (
              <span className="max-w-full truncate leading-tight break-normal">
                {item.label}
                {item.count && item.count > 0 ? ` · ${item.count}` : ''}
              </span>
            ) : (
              <>
                {/* Smooth Intrinsic Expanding Label Wrapper (0fr -> 1fr on portrait mobile; always 1fr on landscape/wide) */}
                <span
                  className="grid overflow-hidden"
                  style={{
                    gridTemplateColumns: labelExpanded ? '1fr' : '0fr',
                    opacity: labelExpanded ? 1 : 0,
                    marginLeft: labelExpanded ? (compact ? '5px' : '6px') : '0px',
                    transform:
                      !showAllLabels && mode === 'spring'
                        ? active
                          ? 'translateX(0)'
                          : 'translateX(-4px)'
                        : 'none',
                    transition: showAllLabels ? 'none' : labelTransition,
                  }}
                >
                  <span className="min-w-0 overflow-hidden whitespace-nowrap break-normal">
                    {item.label}
                    {item.count && item.count > 0 ? ` · ${item.count}` : ''}
                  </span>
                </span>

                {!labelExpanded && item.count && item.count > 0 ? (
                  <span
                    className={`font-mono-num ml-1 text-[10.5px] font-bold ${
                      customTheme ? '' : 'text-[var(--accent-text)]'
                    }`}
                  >
                    {item.count}
                  </span>
                ) : null}
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
