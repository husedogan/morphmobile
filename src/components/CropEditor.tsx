import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {ArrowLeft, Check, RotateCcw, X} from 'lucide-react';
import {Lang, t} from '../data/i18n';
import {PickedFile} from '../data/models';
import {computeStraightenScale, decodeImage} from '../engine/imaging';
import {isNativeApp} from '../engine/nativeBridge';
import type {ToolFlowBottomJobBar} from './ToolFlow';

interface CropRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  angleDeg?: number;
}

interface CropEditorProps {
  file: PickedFile;
  lang: Lang;
  showToolLabels?: boolean;
  bottomJobBar?: ToolFlowBottomJobBar | null;
  onBack: () => void;
  onApply: (rect: CropRect) => void;
}

const DEFAULT_RECT: CropRect = {left: 0.06, top: 0.06, right: 0.94, bottom: 0.94};

function rectForAspect(aspect: number | null, imgW: number, imgH: number): CropRect {
  if (!aspect || imgW <= 0 || imgH <= 0) return DEFAULT_RECT;
  const maxW = 0.9;
  const maxH = 0.9;
  const k = imgW / (aspect * imgH);
  let w = maxW;
  let h = w * k;
  if (h > maxH) {
    h = maxH;
    w = k > 0 ? h / k : maxW;
  }
  const left = 0.5 - w / 2;
  const top = 0.5 - h / 2;
  return {left, top, right: left + w, bottom: top + h};
}

export const CropEditor: React.FC<CropEditorProps> = ({
  file,
  lang,
  showToolLabels = false,
  bottomJobBar = null,
  onBack,
  onApply,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [imgSize, setImgSize] = useState<{w: number; h: number} | null>(null);
  const [previewSrc, setPreviewSrc] = useState<string>('');
  const [decodeError, setDecodeError] = useState<boolean>(false);
  const [rect, setRect] = useState<CropRect>(DEFAULT_RECT);
  const [aspect, setAspect] = useState<number | null>(null);
  const [straightenDeg, setStraightenDeg] = useState<number>(0);
  const [wDraft, setWDraft] = useState<string>('');
  const [hDraft, setHDraft] = useState<string>('');
  const [editingDim, setEditingDim] = useState<'w' | 'h' | null>(null);
  const [bounds, setBounds] = useState<{left: number; top: number; width: number; height: number}>({
    left: 0,
    top: 0,
    width: 1,
    height: 1,
  });

  const dragRef = useRef<{
    mode: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
    startX: number;
    startY: number;
    startRect: CropRect;
  } | null>(null);

  useEffect(() => {
    let active = true;
    let url = '';
    setDecodeError(false);
    setPreviewSrc('');
    setImgSize(null);
    decodeImage(file.file)
      .then((decoded) => {
        if (!active) {
          decoded.bitmap.close();
          return;
        }
        setImgSize({w: decoded.width, h: decoded.height});
        const previewMax = 2048;
        const longest = Math.max(decoded.width, decoded.height);
        const scale = longest > previewMax ? previewMax / longest : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(decoded.width * scale));
        canvas.height = Math.max(1, Math.round(decoded.height * scale));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(decoded.bitmap, 0, 0, canvas.width, canvas.height);
        }
        decoded.bitmap.close();
        canvas.toBlob((blob) => {
          if (!active) return;
          if (!blob) {
            setDecodeError(true);
            return;
          }
          url = URL.createObjectURL(blob);
          setPreviewSrc(url);
        }, 'image/jpeg', 0.92);
      })
      .catch(() => {
        if (active) setDecodeError(true);
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onBack();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onBack]);

  const recomputeBounds = useCallback(() => {
    const el = containerRef.current;
    if (!el || !imgSize) return;
    const cw = el.clientWidth;
    const ch = el.clientHeight;
    if (cw <= 0 || ch <= 0) return;
    const scale = Math.min(cw / imgSize.w, ch / imgSize.h);
    const w = imgSize.w * scale;
    const h = imgSize.h * scale;
    setBounds({
      left: (cw - w) / 2,
      top: (ch - h) / 2,
      width: w,
      height: h,
    });
  }, [imgSize]);

  useEffect(() => {
    recomputeBounds();
    window.addEventListener('resize', recomputeBounds);
    return () => window.removeEventListener('resize', recomputeBounds);
  }, [recomputeBounds]);

  const aspectOptions = useMemo(
    () => [
      {value: null, label: t('Free', lang)},
      {value: 1, label: '1:1'},
      {value: 4 / 5, label: '4:5'},
      {value: 16 / 9, label: '16:9'},
      {value: 3 / 2, label: '3:2'},
      {value: 9 / 16, label: '9:16'},
    ],
    [lang]
  );

  const outPixels = imgSize
    ? {
        w: Math.max(1, Math.round((rect.right - rect.left) * imgSize.w)),
        h: Math.max(1, Math.round((rect.bottom - rect.top) * imgSize.h)),
      }
    : null;

  const applyExactPixels = useCallback(
    (nextW: number, nextH: number) => {
      if (!imgSize || imgSize.w <= 0 || imgSize.h <= 0) return;
      const minW = Math.max(16, Math.round(imgSize.w * 0.08));
      const minH = Math.max(16, Math.round(imgSize.h * 0.08));
      let wPxClamped = Math.max(minW, Math.min(imgSize.w, Math.round(nextW)));
      let hPxClamped = Math.max(minH, Math.min(imgSize.h, Math.round(nextH)));
      if (aspect && aspect > 0) {
        if (Math.abs(nextW - (outPixels?.w ?? nextW)) >= Math.abs(nextH - (outPixels?.h ?? nextH))) {
          hPxClamped = Math.max(minH, Math.min(imgSize.h, Math.round(wPxClamped / aspect)));
          wPxClamped = Math.max(minW, Math.min(imgSize.w, Math.round(hPxClamped * aspect)));
        } else {
          wPxClamped = Math.max(minW, Math.min(imgSize.w, Math.round(hPxClamped * aspect)));
          hPxClamped = Math.max(minH, Math.min(imgSize.h, Math.round(wPxClamped / aspect)));
        }
      }
      const nw = wPxClamped / imgSize.w;
      const nh = hPxClamped / imgSize.h;
      const cx = (rect.left + rect.right) / 2;
      const cy = (rect.top + rect.bottom) / 2;
      const left = Math.max(0, Math.min(1 - nw, cx - nw / 2));
      const top = Math.max(0, Math.min(1 - nh, cy - nh / 2));
      setRect({left, top, right: left + nw, bottom: top + nh});
    },
    [imgSize, aspect, outPixels, rect]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = containerRef.current;
    if (!el || bounds.width <= 1) return;
    const box = el.getBoundingClientRect();
    const px = e.clientX - box.left;
    const py = e.clientY - box.top;

    const lPx = bounds.left + rect.left * bounds.width;
    const tPx = bounds.top + rect.top * bounds.height;
    const rPx = bounds.left + rect.right * bounds.width;
    const bPx = bounds.top + rect.bottom * bounds.height;
    const hitR = 28; // Generous 28px corner touch radius
    const edgeHit = 20; // Generous 20px edge bar touch band

    const near = (cx: number, cy: number) => Math.hypot(px - cx, py - cy) <= hitR;
    let mode: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 = 0;
    if (near(lPx, tPx)) mode = 2;
    else if (near(rPx, tPx)) mode = 3;
    else if (near(rPx, bPx)) mode = 4;
    else if (near(lPx, bPx)) mode = 5;
    else if (Math.abs(py - tPx) <= edgeHit && px >= lPx - edgeHit && px <= rPx + edgeHit) mode = 6; // top edge
    else if (Math.abs(px - rPx) <= edgeHit && py >= tPx - edgeHit && py <= bPx + edgeHit) mode = 7; // right edge
    else if (Math.abs(py - bPx) <= edgeHit && px >= lPx - edgeHit && px <= rPx + edgeHit) mode = 8; // bottom edge
    else if (Math.abs(px - lPx) <= edgeHit && py >= tPx - edgeHit && py <= bPx + edgeHit) mode = 9; // left edge
    else if (px >= lPx && px <= rPx && py >= tPx && py <= bPx) mode = 1;

    if (mode === 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {mode, startX: e.clientX, startY: e.clientY, startRect: {...rect}};
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || !imgSize || bounds.width <= 1 || bounds.height <= 1) return;

    const dx = (e.clientX - drag.startX) / bounds.width;
    const dy = (e.clientY - drag.startY) / bounds.height;
    const sr = drag.startRect;
    const minSize = 0.08;

    if (drag.mode === 1) {
      const moveX = Math.max(-sr.left, Math.min(1 - sr.right, dx));
      const moveY = Math.max(-sr.top, Math.min(1 - sr.bottom, dy));
      setRect({
        left: sr.left + moveX,
        top: sr.top + moveY,
        right: sr.right + moveX,
        bottom: sr.bottom + moveY,
      });
      return;
    }

    const r = {...sr};
    if (aspect === null) {
      if (drag.mode === 2) {
        r.left = Math.max(0, Math.min(sr.right - minSize, sr.left + dx));
        r.top = Math.max(0, Math.min(sr.bottom - minSize, sr.top + dy));
      } else if (drag.mode === 3) {
        r.right = Math.min(1, Math.max(sr.left + minSize, sr.right + dx));
        r.top = Math.max(0, Math.min(sr.bottom - minSize, sr.top + dy));
      } else if (drag.mode === 4) {
        r.right = Math.min(1, Math.max(sr.left + minSize, sr.right + dx));
        r.bottom = Math.min(1, Math.max(sr.top + minSize, sr.bottom + dy));
      } else if (drag.mode === 5) {
        r.left = Math.max(0, Math.min(sr.right - minSize, sr.left + dx));
        r.bottom = Math.min(1, Math.max(sr.top + minSize, sr.bottom + dy));
      } else if (drag.mode === 6) {
        r.top = Math.max(0, Math.min(sr.bottom - minSize, sr.top + dy));
      } else if (drag.mode === 7) {
        r.right = Math.min(1, Math.max(sr.left + minSize, sr.right + dx));
      } else if (drag.mode === 8) {
        r.bottom = Math.min(1, Math.max(sr.top + minSize, sr.bottom + dy));
      } else if (drag.mode === 9) {
        r.left = Math.max(0, Math.min(sr.right - minSize, sr.left + dx));
      }
      setRect(r);
      return;
    }

    // Exact mathematical aspect-ratio clamping so corners & edges never distort
    const k = imgSize.w / (aspect * imgSize.h);
    if (drag.mode >= 6) {
      const cx = (sr.left + sr.right) / 2;
      const cy = (sr.top + sr.bottom) / 2;
      if (drag.mode === 6 || drag.mode === 8) {
        const anchorY = drag.mode === 6 ? sr.bottom : sr.top;
        const maxHByEdge = drag.mode === 6 ? anchorY : 1 - anchorY;
        const maxWByCenter = Math.min(cx, 1 - cx) * 2;
        const maxHAllowed = Math.min(maxHByEdge, maxWByCenter * k);
        const minHAllowed = Math.min(maxHAllowed, Math.max(minSize, minSize * k));
        const desiredH = drag.mode === 6 ? anchorY - (sr.top + dy) : sr.bottom + dy - anchorY;
        const nh = Math.max(minHAllowed, Math.min(maxHAllowed, desiredH));
        const nw = k > 0 ? nh / k : sr.right - sr.left;
        r.left = Math.max(0, Math.min(1 - nw, cx - nw / 2));
        r.right = r.left + nw;
        if (drag.mode === 6) r.top = anchorY - nh;
        else r.bottom = anchorY + nh;
      } else {
        const anchorX = drag.mode === 9 ? sr.right : sr.left;
        const maxWByEdge = drag.mode === 9 ? anchorX : 1 - anchorX;
        const maxHByCenter = Math.min(cy, 1 - cy) * 2;
        const maxWAllowed = Math.min(maxWByEdge, k > 0 ? maxHByCenter / k : maxWByEdge);
        const minWAllowed = Math.min(maxWAllowed, Math.max(minSize, k > 0 ? minSize / k : minSize));
        const desiredW = drag.mode === 9 ? anchorX - (sr.left + dx) : sr.right + dx - anchorX;
        const nw = Math.max(minWAllowed, Math.min(maxWAllowed, desiredW));
        const nh = nw * k;
        r.top = Math.max(0, Math.min(1 - nh, cy - nh / 2));
        r.bottom = r.top + nh;
        if (drag.mode === 9) r.left = anchorX - nw;
        else r.right = anchorX + nw;
      }
      setRect(r);
      return;
    }

    const anchorX = drag.mode === 2 || drag.mode === 5 ? sr.right : sr.left;
    const anchorY = drag.mode === 2 || drag.mode === 3 ? sr.bottom : sr.top;
    const maxW = drag.mode === 2 || drag.mode === 5 ? anchorX : 1 - anchorX;
    const maxH = drag.mode === 2 || drag.mode === 3 ? anchorY : 1 - anchorY;
    const maxWAllowed = Math.min(maxW, k > 0 ? maxH / k : maxW);
    const minWAllowed = Math.min(maxWAllowed, Math.max(minSize, k > 0 ? minSize / k : minSize));

    const desiredW =
      drag.mode === 2 || drag.mode === 5 ? anchorX - (sr.left + dx) : sr.right + dx - anchorX;
    const nw = Math.max(minWAllowed, Math.min(maxWAllowed, desiredW));
    const nh = nw * k;

    if (drag.mode === 2 || drag.mode === 5) r.left = anchorX - nw;
    else r.right = anchorX + nw;

    if (drag.mode === 2 || drag.mode === 3) r.top = anchorY - nh;
    else r.bottom = anchorY + nh;

    setRect(r);
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const lPx = bounds.left + rect.left * bounds.width;
  const tPx = bounds.top + rect.top * bounds.height;
  const wPx = Math.max(4, (rect.right - rect.left) * bounds.width);
  const hPx = Math.max(4, (rect.bottom - rect.top) * bounds.height);

  return (
    <div className="morph-bg fixed inset-0 z-[60] flex flex-col overflow-hidden px-safe text-[var(--ink)]">
      {/* Compact Top Bar with Safe-Area Top Inset */}
      <header className="shrink-0 border-b border-[var(--line)] bg-[var(--paper)]/92 pt-safe backdrop-blur-md">
        <div className="flex h-14 items-center justify-between px-3 [@media(max-height:560px)]:h-11">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[var(--line)] bg-[var(--surface)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--inset)]"
              aria-label={t('Back', lang)}
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold">{t('ToolCrop', lang)}</h2>
              <p className="font-mono-num truncate text-xs text-[var(--muted)]">
                {outPixels ? `${outPixels.w} × ${outPixels.h} px · ${file.name}` : file.name}
              </p>
            </div>
          </div>
        </div>
      </header>

      {/* Interactive Crop Canvas */}
      <div
        ref={containerRef}
        className="relative m-3 min-h-0 flex-1 overflow-hidden rounded-2xl border border-[var(--line)] bg-black/40 touch-none select-none [@media(max-height:560px)]:m-1.5"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {previewSrc ? (
          <>
            <div
              className="pointer-events-none absolute overflow-hidden"
              style={{
                left: bounds.left,
                top: bounds.top,
                width: bounds.width,
                height: bounds.height,
              }}
            >
              <img
                src={previewSrc}
                alt={file.name}
                draggable={false}
                className="h-full w-full object-contain will-change-transform"
                style={{
                  transform:
                    Math.abs(straightenDeg) >= 0.05 && imgSize
                      ? `rotate(${straightenDeg}deg) scale(${computeStraightenScale(imgSize.w, imgSize.h, straightenDeg)})`
                      : undefined,
                }}
              />
            </div>
            {/* Darkened outer overlay via box-shadow */}
            <div
              className="pointer-events-none absolute border border-white/85"
              style={{
                left: lPx,
                top: tPx,
                width: wPx,
                height: hPx,
                boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.62)',
              }}
            >
              {/* Rule of thirds */}
              <div className="absolute inset-y-0 left-1/3 w-px bg-white/30" />
              <div className="absolute inset-y-0 left-2/3 w-px bg-white/30" />
              <div className="absolute inset-x-0 top-1/3 h-px bg-white/30" />
              <div className="absolute inset-x-0 top-2/3 h-px bg-white/30" />

              {/* Live floating output dimensions pill */}
              {outPixels && (
                <div className="font-mono-num absolute left-1/2 top-2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-black/75 px-2 py-0.5 text-[11px] font-bold text-white shadow backdrop-blur-sm">
                  {outPixels.w} × {outPixels.h} px
                </div>
              )}

              {/* Professional thick L-shaped Corner Brackets */}
              <span className="absolute -left-[3px] -top-[3px] h-6 w-6 rounded-tl-sm border-l-[4px] border-t-[4px] border-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.75)]" />
              <span className="absolute -right-[3px] -top-[3px] h-6 w-6 rounded-tr-sm border-r-[4px] border-t-[4px] border-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.75)]" />
              <span className="absolute -bottom-[3px] -right-[3px] h-6 w-6 rounded-br-sm border-b-[4px] border-r-[4px] border-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.75)]" />
              <span className="absolute -bottom-[3px] -left-[3px] h-6 w-6 rounded-bl-sm border-b-[4px] border-l-[4px] border-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.75)]" />

              {/* Edge mid-bar visual cues */}
              <span className="absolute -top-[2px] left-1/2 h-[3px] w-7 -translate-x-1/2 rounded-full bg-white/90 shadow" />
              <span className="absolute -bottom-[2px] left-1/2 h-[3px] w-7 -translate-x-1/2 rounded-full bg-white/90 shadow" />
              <span className="absolute -left-[2px] top-1/2 h-7 w-[3px] -translate-y-1/2 rounded-full bg-white/90 shadow" />
              <span className="absolute -right-[2px] top-1/2 h-7 w-[3px] -translate-y-1/2 rounded-full bg-white/90 shadow" />
            </div>
          </>
        ) : decodeError ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
            <p className="text-sm font-semibold text-[var(--ink)]">
              {lang === 'tr' ? 'Görsel okunamadı' : 'Unable to decode image'}
            </p>
            <p className="max-w-xs text-xs text-[var(--muted)]">
              {lang === 'tr'
                ? 'Dosya bozuk veya desteklenmeyen bir görsel biçiminde olabilir.'
                : 'The file may be corrupted or in an unsupported image format.'}
            </p>
            <button
              type="button"
              onClick={onBack}
              className="min-h-[42px] rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 text-xs font-bold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
            >
              {t('Back', lang)}
            </button>
          </div>
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-[var(--muted)]">
            {t('Working', lang)}
          </div>
        )}
      </div>

      {/* Bottom Controls */}
      <div className="shrink-0 border-t border-[var(--line)] bg-[var(--paper)] px-4 pb-safe pt-3 [@media(max-height:560px)]:max-h-[46dvh] [@media(max-height:560px)]:overflow-y-auto [@media(max-height:560px)]:px-3 [@media(max-height:560px)]:pt-1.5 [@media(max-height:560px)]:pb-[max(0.5rem,var(--morph-safe-bottom))]">
        <div className="mx-auto max-w-xl">
          {imgSize && outPixels && (
            <div className="mb-2.5 flex items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--inset)]/70 px-3 py-1.5 [@media(max-height:560px)]:mb-1.5 [@media(max-height:560px)]:py-1">
              <span className="text-[11px] font-semibold text-[var(--muted)]">
                {lang === 'tr' ? 'Piksel Boyutu' : 'Pixel Size'}
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  inputMode="numeric"
                  min={16}
                  max={imgSize.w}
                  aria-label={lang === 'tr' ? 'Genişlik (px)' : 'Width (px)'}
                  value={editingDim === 'w' ? wDraft : outPixels.w}
                  onFocus={() => {
                    setEditingDim('w');
                    setWDraft(String(outPixels.w));
                  }}
                  onChange={(e) => {
                    setWDraft(e.target.value);
                  }}
                  onBlur={() => {
                    const parsed = Number(wDraft);
                    setEditingDim(null);
                    if (wDraft.trim() !== '' && Number.isFinite(parsed) && parsed > 0) {
                      applyExactPixels(parsed, outPixels.h);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      (e.target as HTMLInputElement).blur();
                    }
                  }}
                  className="font-mono-num h-9 w-14 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-1.5 text-center text-xs font-bold text-[var(--ink)] outline-none focus:border-[var(--accent)] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                <span className="text-xs font-bold text-[var(--muted)]">×</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={16}
                  max={imgSize.h}
                  aria-label={lang === 'tr' ? 'Yükseklik (px)' : 'Height (px)'}
                  value={editingDim === 'h' ? hDraft : outPixels.h}
                  onFocus={() => {
                    setEditingDim('h');
                    setHDraft(String(outPixels.h));
                  }}
                  onChange={(e) => {
                    setHDraft(e.target.value);
                  }}
                  onBlur={() => {
                    const parsed = Number(hDraft);
                    setEditingDim(null);
                    if (hDraft.trim() !== '' && Number.isFinite(parsed) && parsed > 0) {
                      applyExactPixels(outPixels.w, parsed);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      (e.target as HTMLInputElement).blur();
                    }
                  }}
                  className="font-mono-num h-9 w-14 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-1.5 text-center text-xs font-bold text-[var(--ink)] outline-none focus:border-[var(--accent)] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                <span className="font-mono-num text-[10.5px] font-semibold text-[var(--muted)]">px</span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 [@media(max-height:560px)]:grid-cols-6 [@media(max-height:560px)]:gap-1.5">
            {aspectOptions.map((opt) => {
              const active = aspect === opt.value;
              return (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => {
                    setAspect(opt.value);
                    if (imgSize) {
                      setRect(rectForAspect(opt.value, imgSize.w, imgSize.h));
                    }
                  }}
                  className={`min-h-[42px] w-full rounded-xl border px-2 text-xs font-semibold whitespace-nowrap transition-colors [@media(max-height:560px)]:min-h-[38px] [@media(max-height:560px)]:px-1.5 ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--ink)]'
                      : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* ±45° Free Horizon Straighten Slider */}
          <div className="mt-2.5 flex items-center gap-2.5 rounded-xl border border-[var(--line)] bg-[var(--inset)]/70 px-3 py-1.5 [@media(max-height:560px)]:mt-1.5 [@media(max-height:560px)]:py-1">
            <span className="shrink-0 text-[11px] font-semibold text-[var(--muted)] break-normal">
              {lang === 'tr' ? 'Ufuk Düzelt' : 'Straighten'}
            </span>
            <input
              type="range"
              min={-45}
              max={45}
              step={0.5}
              aria-label={lang === 'tr' ? 'Ufuk Düzeltme Açısı' : 'Straighten Angle'}
              value={straightenDeg}
              onChange={(e) => setStraightenDeg(Number(e.target.value))}
              style={{
                '--slider-pct': `${Math.max(0, Math.min(100, ((straightenDeg + 45) / 90) * 100))}%`,
              } as React.CSSProperties}
              className="morph-slider min-w-0 flex-1"
            />
            <span className="font-mono-num w-12 shrink-0 text-right text-[11px] font-bold text-[var(--ink)]">
              {straightenDeg > 0 ? `+${straightenDeg.toFixed(1)}°` : `${straightenDeg.toFixed(1)}°`}
            </span>
            {Math.abs(straightenDeg) >= 0.05 && (
              <button
                type="button"
                onClick={() => setStraightenDeg(0)}
                className="min-h-[30px] shrink-0 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-[11px] font-bold text-[var(--ink)] hover:border-[var(--accent)]"
              >
                0°
              </button>
            )}
          </div>

          <div className="mt-3 flex gap-2.5 pb-2 [@media(max-height:560px)]:mt-1.5 [@media(max-height:560px)]:pb-1">
            {bottomJobBar?.status === 'running' ? (
              <div className="flex min-h-[48px] w-full items-center gap-2 rounded-2xl border border-[var(--accent)]/45 bg-[var(--surface)] px-3 py-1.5 shadow-lg">
                <button
                  type="button"
                  onClick={bottomJobBar.onExpand}
                  aria-label={lang === 'tr' ? 'İlerleme ayrıntılarını aç' : 'Open progress details'}
                  className="flex min-h-[38px] min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  <span className="font-mono-num shrink-0 whitespace-nowrap text-xs font-extrabold text-[var(--ink)]">
                    {bottomJobBar.indeterminate ? '—' : `%${bottomJobBar.pct}`} · {bottomJobBar.elapsedSec}{' '}
                    {lang === 'tr' ? 'sn' : 's'}
                  </span>
                  <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--inset)]">
                    {bottomJobBar.indeterminate ? (
                      <div className="morph-indeterminate-bar h-full rounded-full bg-[var(--accent)]" />
                    ) : (
                      <div
                        className="morph-progress-fill h-full rounded-full transition-[width] duration-200"
                        style={{width: `${bottomJobBar.pct}%`}}
                      />
                    )}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={bottomJobBar.onCancel}
                  aria-label={lang === 'tr' ? 'İptal' : 'Cancel'}
                  title={lang === 'tr' ? 'İptal' : 'Cancel'}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--danger)]/45 bg-[var(--danger)]/12 text-[var(--danger)] transition-colors hover:bg-[var(--danger)]/20 active:scale-95"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : bottomJobBar?.status === 'done' ? (
              <div className="flex min-h-[48px] w-full items-stretch gap-2">
                <button
                  type="button"
                  onClick={bottomJobBar.onDownloadDone}
                  className="flex min-h-[48px] min-w-0 flex-1 items-center justify-center gap-2 rounded-2xl border border-emerald-500/50 bg-emerald-500/15 px-5 text-sm font-bold text-emerald-700 shadow-lg transition-transform active:scale-[0.98] dark:text-emerald-300"
                >
                  <Check className="h-4 w-4 shrink-0" />
                  <span className="truncate">
                    {isNativeApp()
                      ? lang === 'tr'
                        ? 'Tamamlandı · Klasöre Kaydet'
                        : 'Completed · Save to Folder'
                      : lang === 'tr'
                        ? 'Tamamlandı · İndir'
                        : 'Completed · Download'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={bottomJobBar.onCancel}
                  aria-label={lang === 'tr' ? 'Tamamlandı çubuğunu kapat' : 'Dismiss completed bar'}
                  title={lang === 'tr' ? 'Kapat — tekrar kırp' : 'Dismiss — crop again'}
                  className="flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] transition-colors hover:text-[var(--ink)] active:scale-95"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setAspect(null);
                    setStraightenDeg(0);
                    setRect(DEFAULT_RECT);
                  }}
                  aria-label={t('Reset', lang)}
                  title={t('Reset', lang)}
                  className={`flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--inset)] text-sm font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)] ${
                    showToolLabels ? 'flex-1' : 'w-12 shrink-0'
                  }`}
                >
                  <RotateCcw className="h-4.5 w-4.5" />
                  {showToolLabels && <span>{t('Reset', lang)}</span>}
                </button>
                <button
                  type="button"
                  disabled={!imgSize}
                  onClick={() =>
                    onApply({
                      ...rect,
                      angleDeg: Math.abs(straightenDeg) >= 0.05 ? straightenDeg : undefined,
                    })
                  }
                  className="morph-accent-btn flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl border border-[var(--accent)]/60 text-sm font-bold shadow-md transition-transform active:scale-[0.98] disabled:opacity-40"
                >
                  <Check className="h-4 w-4" />
                  <span>{t('Apply', lang)}</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
