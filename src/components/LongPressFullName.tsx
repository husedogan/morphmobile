import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Check, Copy, X} from 'lucide-react';
import {Lang, t} from '../data/i18n';

interface LongPressTruncatedTextProps {
  text: string;
  lang: Lang;
  className?: string;
  as?: 'p' | 'span' | 'div' | 'h3';
  onCopied?: (msg: string) => void;
  holdMs?: number;
  title?: string;
}

/**
 * Wraps single-line / clamped truncated text (`truncate` or `line-clamp-*`).
 * On touch/pointer long-press, checks whether the text actually overflows its box;
 * only if clipped/truncated, opens a selectable modal dialog with Copy button (Ş11).
 */
export const LongPressTruncatedText: React.FC<LongPressTruncatedTextProps> = ({
  text,
  lang,
  className = '',
  as = 'span',
  onCopied,
  holdMs = 430,
  title,
}) => {
  const elRef = useRef<HTMLElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const startPointRef = useRef<{x: number; y: number} | null>(null);
  const suppressNextClickRef = useRef(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const clearHold = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    startPointRef.current = null;
  }, []);

  useEffect(() => () => clearHold(), [clearHold]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        setModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalOpen]);

  const isActuallyTruncated = useCallback((): boolean => {
    const el = elRef.current;
    if (!el) return false;
    return el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
  }, []);

  const openIfTruncated = useCallback(() => {
    if (!text.trim()) return;
    if (!isActuallyTruncated()) return;
    suppressNextClickRef.current = true;
    window.setTimeout(() => {
      suppressNextClickRef.current = false;
    }, 360);
    setCopied(false);
    setModalOpen(true);
  }, [isActuallyTruncated, text]);

  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    clearHold();
    startPointRef.current = {x: e.clientX, y: e.clientY};
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      openIfTruncated();
    }, holdMs);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!startPointRef.current || timerRef.current === null) return;
    const dx = e.clientX - startPointRef.current.x;
    const dy = e.clientY - startPointRef.current.y;
    if (Math.hypot(dx, dy) > 8) {
      clearHold();
    }
  };

  const handleCopy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      onCopied?.(t('CopiedToast', lang));
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard permissions failures gracefully
    }
  };

  const Tag = as;

  return (
    <>
      <Tag
        ref={elRef as React.RefObject<never>}
        title={title ?? text}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={clearHold}
        onPointerCancel={clearHold}
        onContextMenu={(e) => {
          if (isActuallyTruncated()) {
            e.preventDefault();
            e.stopPropagation();
            openIfTruncated();
          }
        }}
        onClick={(e) => {
          if (suppressNextClickRef.current) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        className={`no-touch-callout ${className}`}
      >
        {text}
      </Tag>

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'tr' ? 'Tam Ad' : 'Full Name'}
          onClick={(e) => {
            e.stopPropagation();
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
          className="fixed inset-0 z-[125] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-[var(--ink)]">
                {lang === 'tr' ? 'Tam Ad' : 'Full Name'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label={t('Close', lang)}
                className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)]"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>

            <div className="mt-3 max-h-48 overflow-y-auto rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3.5">
              <p className="select-all select-text break-all font-mono text-xs leading-relaxed text-[var(--ink)]">
                {text}
              </p>
            </div>

            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex min-h-[48px] items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--inset)] px-4 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
              >
                {t('Close', lang)}
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="morph-accent-btn flex min-h-[48px] items-center justify-center gap-2 rounded-2xl px-5 text-xs font-bold shadow-sm transition-transform active:scale-[0.98]"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span>
                  {copied
                    ? lang === 'tr'
                      ? 'Kopyalandı'
                      : 'Copied'
                    : lang === 'tr'
                      ? 'Kopyala'
                      : 'Copy'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
