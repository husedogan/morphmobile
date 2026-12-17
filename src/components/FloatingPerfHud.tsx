import React, {useEffect, useState} from 'react';
import {Activity, X} from 'lucide-react';

interface FloatingPerfHudProps {
  onClose: () => void;
}

export const FloatingPerfHud: React.FC<FloatingPerfHudProps> = ({onClose}) => {
  const [stats, setStats] = useState<{fps: number; heapMb: number | null}>({
    fps: 60,
    heapMb: null,
  });

  useEffect(() => {
    let rafId = 0;
    let frames = 0;
    let start = performance.now();

    const tick = (now: number) => {
      if (!document.hidden) {
        frames += 1;
        const elapsed = now - start;
        if (elapsed >= 600) {
          const fps = Math.max(1, Math.min(240, Math.round((frames * 1000) / elapsed)));
          frames = 0;
          start = now;
          const mem = (
            performance as Performance & {memory?: {usedJSHeapSize: number}}
          ).memory;
          const heapMb = mem ? Number((mem.usedJSHeapSize / (1024 * 1024)).toFixed(0)) : null;
          setStats({fps, heapMb});
        }
      } else {
        frames = 0;
        start = now;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  /* Roadmap Stage 3D: Respect active light/dark theme tokens instead of hardcoded dark hex */
  const closeLabel =
    typeof document !== 'undefined' && document.documentElement.lang === 'en' ? 'Close' : 'Kapat';

  return (
    <div
      role="status"
      aria-live="off"
      className="fixed left-3 top-14 z-[68] flex items-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)]/95 px-3 py-1.5 text-xs font-bold text-[var(--ink)] shadow-lg backdrop-blur-md"
    >
      <Activity className="h-3.5 w-3.5 text-[var(--accent-text)]" />
      <span className="font-mono-num">{stats.fps} FPS</span>
      {stats.heapMb !== null && (
        <span className="font-mono-num text-[var(--muted)]">· {stats.heapMb} MB</span>
      )}
      <button
        type="button"
        onClick={onClose}
        aria-label={closeLabel}
        className="ml-1 flex h-6 w-6 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)]"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
