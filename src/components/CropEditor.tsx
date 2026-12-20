import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Circle,
  FlipHorizontal2,
  FlipVertical2,
  Move,
  RotateCcw,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {Lang, t} from '../data/i18n';
import {PickedFile} from '../data/models';
import {computeStraightenScale, decodeImage} from '../engine/imaging';
import {isNativeApp} from '../engine/nativeBridge';
import type {ToolFlowBottomJobBar} from './ToolFlow';
import {BottomProgressBarCard} from './JobOverlay';

// [Roadmap 3C] Exported CropRect with backward-compatible transform, circle mask, and batch fields
export interface CropRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  angleDeg?: number;
  rotate90Deg?: 0 | 90 | 180 | 270;
  flipH?: boolean;
  flipV?: boolean;
  circleMask?: boolean;
  applyToAll?: boolean;
  targetFileId?: string;
}

interface CropEditorProps {
  file: PickedFile;
  // [Roadmap 3C] Optional batch list for multi-image preview & batch crop apply
  files?: PickedFile[];
  lang: Lang;
  showToolLabels?: boolean;
  bottomJobBar?: ToolFlowBottomJobBar | null;
  onBack: () => void;
  onApply: (rect: CropRect) => void;
}

const DEFAULT_RECT: CropRect = {left: 0.06, top: 0.06, right: 0.94, bottom: 0.94};
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;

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
  files,
  lang,
  showToolLabels = false,
  bottomJobBar = null,
  onBack,
  onApply,
}) => {
  const isTr = lang === 'tr';
  const containerRef = useRef<HTMLDivElement>(null);

  // [Roadmap 3C] Batch file switcher & apply-to-all state
  const batchList = useMemo(() => (files && files.length > 0 ? files : [file]), [files, file]);
  const isBatch = batchList.length > 1;
  const [batchIdx, setBatchIdx] = useState<number>(() => {
    const idx = batchList.findIndex((f) => f.id === file.id);
    return idx >= 0 ? idx : 0;
  });
  const [applyToAll, setApplyToAll] = useState<boolean>(true);

  useEffect(() => {
    const idx = batchList.findIndex((f) => f.id === file.id);
    setBatchIdx(idx >= 0 ? idx : 0);
  }, [file.id, batchList]);

  const activeFile = batchList[Math.min(batchIdx, Math.max(0, batchList.length - 1))] ?? file;

  const [imgSize, setImgSize] = useState<{w: number; h: number} | null>(null);
  const [previewSrc, setPreviewSrc] = useState<string>('');
  const [decodeError, setDecodeError] = useState<boolean>(false);
  const [rect, setRect] = useState<CropRect>(DEFAULT_RECT);
  const [aspect, setAspect] = useState<number | null>(null);
  const [straightenDeg, setStraightenDeg] = useState<number>(0);

  // [Roadmap 3C] 90-degree rotation, flip H/V, circle/avatar mask, custom W:H aspect ratio
  const [rotate90Deg, setRotate90Deg] = useState<0 | 90 | 180 | 270>(0);
  const [flipH, setFlipH] = useState<boolean>(false);
  const [flipV, setFlipV] = useState<boolean>(false);
  const [circleMask, setCircleMask] = useState<boolean>(false);
  const [customRatioOpen, setCustomRatioOpen] = useState<boolean>(false);
  const [customAspectW, setCustomAspectW] = useState<string>('');
  const [customAspectH, setCustomAspectH] = useState<string>('');

  // [Roadmap 3C] Pinch-to-zoom & viewport pan state
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{x: number; y: number}>({x: 0, y: 0});
  const [panMode, setPanMode] = useState<boolean>(false);
  const zoomRef = useRef<number>(1);
  const panRef = useRef<{x: number; y: number}>({x: 0, y: 0});
  zoomRef.current = zoom;
  panRef.current = pan;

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

  // [Roadmap 3C] Separate refs for pan dragging and two-finger pinch zoom
  const panDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startPan: {x: number; y: number};
  } | null>(null);
  const activePointersRef = useRef<Map<number, {x: number; y: number}>>(new Map());
  const pinchRef = useRef<{
    startDist: number;
    startMidX: number;
    startMidY: number;
    startZoom: number;
    startPan: {x: number; y: number};
  } | null>(null);

  // [Roadmap 3C] Effective visual dimensions accounting for 90°/270° rotation
  const isQuarterTurn = rotate90Deg === 90 || rotate90Deg === 270;
  const effectiveImgSize = useMemo(
    () =>
      imgSize
        ? isQuarterTurn
          ? {w: imgSize.h, h: imgSize.w}
          : {w: imgSize.w, h: imgSize.h}
        : null,
    [imgSize, isQuarterTurn]
  );

  useEffect(() => {
    let active = true;
    let url = '';
    setDecodeError(false);
    setPreviewSrc('');
    setImgSize(null);

    const extLower = (activeFile.ext || '').toLowerCase();
    const mimeLower = (activeFile.file.type || '').toLowerCase();
    const isHeic =
      extLower === 'heic' ||
      extLower === 'heif' ||
      mimeLower.includes('heic') ||
      mimeLower.includes('heif');

    const fallbackCanvasDecode = () => {
      decodeImage(activeFile.file)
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
            canvas.width = 0;
            canvas.height = 0;
            if (!active) return;
            if (!blob) {
              setDecodeError(true);
              return;
            }
            if (url) URL.revokeObjectURL(url);
            url = URL.createObjectURL(blob);
            setPreviewSrc(url);
          }, 'image/jpeg', 0.92);
        })
        .catch(() => {
          if (active) setDecodeError(true);
        });
    };

    if (isHeic || activeFile.file.size > 12 * 1024 * 1024) {
      fallbackCanvasDecode();
    } else {
      // Fast path: bind ObjectURL directly without slow full-res canvas re-encoding
      url = URL.createObjectURL(activeFile.file);
      const probe = new Image();
      probe.onload = () => {
        if (!active) return;
        const w = Math.max(1, probe.naturalWidth || probe.width || 0);
        const h = Math.max(1, probe.naturalHeight || probe.height || 0);
        if (w > 1 && h > 1 && w * h <= 16_000_000) {
          setImgSize({w, h});
          setPreviewSrc(url);
        } else {
          fallbackCanvasDecode();
        }
      };
      probe.onerror = () => {
        if (!active) return;
        fallbackCanvasDecode();
      };
      probe.src = url;
    }

    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [activeFile]);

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
    if (!el || !effectiveImgSize) return;
    const cw = el.clientWidth;
    const ch = el.clientHeight;
    if (cw <= 0 || ch <= 0) return;
    const scale = Math.min(cw / effectiveImgSize.w, ch / effectiveImgSize.h);
    const w = effectiveImgSize.w * scale;
    const h = effectiveImgSize.h * scale;
    setBounds({
      left: (cw - w) / 2,
      top: (ch - h) / 2,
      width: w,
      height: h,
    });
  }, [effectiveImgSize]);

  useEffect(() => {
    recomputeBounds();
    window.addEventListener('resize', recomputeBounds);
    return () => window.removeEventListener('resize', recomputeBounds);
  }, [recomputeBounds]);

  // [Roadmap 3C] Clamp pan offsets cleanly for any zoom level
  const clampPan = useCallback((nx: number, ny: number, targetZoom: number) => {
    if (targetZoom <= 1.001) return {x: 0, y: 0};
    const el = containerRef.current;
    if (!el) return {x: 0, y: 0};
    const maxX = (el.clientWidth * (targetZoom - 1)) / 2 + 48;
    const maxY = (el.clientHeight * (targetZoom - 1)) / 2 + 48;
    return {
      x: Math.max(-maxX, Math.min(maxX, nx)),
      y: Math.max(-maxY, Math.min(maxY, ny)),
    };
  }, []);

  // [Roadmap 3C] Smooth zoom centered around an optional screen focal point
  const setZoomAround = useCallback(
    (rawNextZoom: number, focalClientX?: number, focalClientY?: number) => {
      const prevZoom = zoomRef.current;
      const prevPan = panRef.current;
      const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(rawNextZoom * 100) / 100));
      if (nextZoom <= 1.01) {
        zoomRef.current = 1;
        panRef.current = {x: 0, y: 0};
        setZoom(1);
        setPan({x: 0, y: 0});
        setPanMode(false);
        return;
      }
      const el = containerRef.current;
      let nextPan: {x: number; y: number};
      if (el && focalClientX !== undefined && focalClientY !== undefined) {
        const box = el.getBoundingClientRect();
        const fx = focalClientX - box.left - box.width / 2;
        const fy = focalClientY - box.top - box.height / 2;
        const ratio = nextZoom / Math.max(0.01, prevZoom);
        nextPan = clampPan(fx - (fx - prevPan.x) * ratio, fy - (fy - prevPan.y) * ratio, nextZoom);
      } else {
        const ratio = nextZoom / Math.max(0.01, prevZoom);
        nextPan = clampPan(prevPan.x * ratio, prevPan.y * ratio, nextZoom);
      }
      zoomRef.current = nextZoom;
      panRef.current = nextPan;
      setZoom(nextZoom);
      setPan(nextPan);
    },
    [clampPan]
  );

  // [Roadmap 3C] Non-passive wheel zoom listener on preview viewport
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      setZoomAround(zoomRef.current * factor, e.clientX, e.clientY);
    };
    el.addEventListener('wheel', onWheel, {passive: false});
    return () => el.removeEventListener('wheel', onWheel);
  }, [setZoomAround]);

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

  const isCustomAspectActive =
    aspect !== null &&
    !aspectOptions.some((opt) => opt.value !== null && Math.abs(opt.value - aspect) < 0.001);

  const outPixels = effectiveImgSize
    ? {
        w: Math.max(1, Math.round((rect.right - rect.left) * effectiveImgSize.w)),
        h: Math.max(1, Math.round((rect.bottom - rect.top) * effectiveImgSize.h)),
      }
    : null;

  const applyExactPixels = useCallback(
    (nextW: number, nextH: number) => {
      if (!effectiveImgSize || effectiveImgSize.w <= 0 || effectiveImgSize.h <= 0) return;
      const minW = Math.max(16, Math.round(effectiveImgSize.w * 0.08));
      const minH = Math.max(16, Math.round(effectiveImgSize.h * 0.08));
      let wPxClamped = Math.max(minW, Math.min(effectiveImgSize.w, Math.round(nextW)));
      let hPxClamped = Math.max(minH, Math.min(effectiveImgSize.h, Math.round(nextH)));
      if (aspect && aspect > 0) {
        if (Math.abs(nextW - (outPixels?.w ?? nextW)) >= Math.abs(nextH - (outPixels?.h ?? nextH))) {
          hPxClamped = Math.max(minH, Math.min(effectiveImgSize.h, Math.round(wPxClamped / aspect)));
          wPxClamped = Math.max(minW, Math.min(effectiveImgSize.w, Math.round(hPxClamped * aspect)));
        } else {
          wPxClamped = Math.max(minW, Math.min(effectiveImgSize.w, Math.round(hPxClamped * aspect)));
          hPxClamped = Math.max(minH, Math.min(effectiveImgSize.h, Math.round(wPxClamped / aspect)));
        }
      }
      const nw = wPxClamped / effectiveImgSize.w;
      const nh = hPxClamped / effectiveImgSize.h;
      const cx = (rect.left + rect.right) / 2;
      const cy = (rect.top + rect.bottom) / 2;
      const left = Math.max(0, Math.min(1 - nw, cx - nw / 2));
      const top = Math.max(0, Math.min(1 - nh, cy - nh / 2));
      setRect({left, top, right: left + nw, bottom: top + nh});
    },
    [effectiveImgSize, aspect, outPixels, rect]
  );

  // [Roadmap 3C] 90° rotation handler with aspect-lock preservation
  const handleRotate90 = useCallback(
    (delta: -90 | 90) => {
      setRotate90Deg((prev) => {
        const next = ((((prev + delta) % 360) + 360) % 360) as 0 | 90 | 180 | 270;
        if (imgSize && aspect !== null) {
          const nextQuarter = next === 90 || next === 270;
          const effW = nextQuarter ? imgSize.h : imgSize.w;
          const effH = nextQuarter ? imgSize.w : imgSize.h;
          setRect(rectForAspect(aspect, effW, effH));
        }
        return next;
      });
    },
    [imgSize, aspect]
  );

  // [Roadmap 3C] Circle / Avatar mask toggle (locks 1:1 ratio)
  const handleToggleCircleMask = useCallback(() => {
    setCircleMask((prev) => {
      const next = !prev;
      if (next) {
        setAspect(1);
        if (effectiveImgSize) {
          setRect(rectForAspect(1, effectiveImgSize.w, effectiveImgSize.h));
        }
      }
      return next;
    });
  }, [effectiveImgSize]);

  // [Roadmap 3C] Custom W:H aspect ratio apply
  const handleApplyCustomAspect = useCallback(() => {
    const wVal = Number(customAspectW);
    const hVal = Number(customAspectH);
    if (!Number.isFinite(wVal) || !Number.isFinite(hVal) || wVal <= 0 || hVal <= 0) return;
    const ratio = wVal / hVal;
    setAspect(ratio);
    if (Math.abs(ratio - 1) > 0.001) {
      setCircleMask(false);
    }
    if (effectiveImgSize) {
      setRect(rectForAspect(ratio, effectiveImgSize.w, effectiveImgSize.h));
    }
    setCustomRatioOpen(false);
  }, [customAspectW, customAspectH, effectiveImgSize]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = containerRef.current;
    if (!el || bounds.width <= 1) return;

    activePointersRef.current.set(e.pointerId, {x: e.clientX, y: e.clientY});

    // [Roadmap 3C] Two-finger pinch-to-zoom & pan gesture
    if (activePointersRef.current.size === 2) {
      dragRef.current = null;
      panDragRef.current = null;
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      pinchRef.current = {
        startDist: dist,
        startMidX: (pts[0].x + pts[1].x) / 2,
        startMidY: (pts[0].y + pts[1].y) / 2,
        startZoom: zoomRef.current,
        startPan: {...panRef.current},
      };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture error on multi-touch
      }
      return;
    }

    if (activePointersRef.current.size > 2) return;

    const box = el.getBoundingClientRect();
    const curZoom = zoomRef.current;
    const curPan = panRef.current;

    // [Roadmap 3C] Explicit pan mode when zoomed > 1x
    if (panMode && curZoom > 1) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture error
      }
      panDragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startPan: {...curPan},
      };
      return;
    }

    // [Roadmap 3C] Inverse-transform screen coordinates into stage-local pixel coordinates
    const px = (e.clientX - box.left - box.width / 2 - curPan.x) / curZoom + box.width / 2;
    const py = (e.clientY - box.top - box.height / 2 - curPan.y) / curZoom + box.height / 2;

    const lPx = bounds.left + rect.left * bounds.width;
    const tPx = bounds.top + rect.top * bounds.height;
    const rPx = bounds.left + rect.right * bounds.width;
    const bPx = bounds.top + rect.bottom * bounds.height;
    const hitR = 28 / curZoom; // Constant 28px screen corner touch radius
    const edgeHit = 20 / curZoom; // Constant 20px screen edge bar touch band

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

    // [Roadmap 3C] When zoomed > 1x and dragging outside crop box/handles, pan the viewport
    if (mode === 0) {
      if (curZoom > 1) {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore capture error
        }
        panDragRef.current = {
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          startPan: {...curPan},
        };
      }
      return;
    }

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture error
    }
    dragRef.current = {mode, startX: e.clientX, startY: e.clientY, startRect: {...rect}};
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, {x: e.clientX, y: e.clientY});
    }

    // [Roadmap 3C] Handle active two-finger pinch zoom + pan
    if (pinchRef.current && activePointersRef.current.size >= 2) {
      const el = containerRef.current;
      if (!el) return;
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const p = pinchRef.current;
      const nextZoom = Math.max(
        MIN_ZOOM,
        Math.min(MAX_ZOOM, Math.round(p.startZoom * (dist / p.startDist) * 100) / 100)
      );
      if (nextZoom <= 1.01) {
        zoomRef.current = 1;
        panRef.current = {x: 0, y: 0};
        setZoom(1);
        setPan({x: 0, y: 0});
        setPanMode(false);
        return;
      }
      const box = el.getBoundingClientRect();
      const startFx = p.startMidX - box.left - box.width / 2;
      const startFy = p.startMidY - box.top - box.height / 2;
      const ratio = nextZoom / Math.max(0.01, p.startZoom);
      const rawX = startFx - (startFx - p.startPan.x) * ratio + (midX - p.startMidX);
      const rawY = startFy - (startFy - p.startPan.y) * ratio + (midY - p.startMidY);
      const nextPan = clampPan(rawX, rawY, nextZoom);
      zoomRef.current = nextZoom;
      panRef.current = nextPan;
      setZoom(nextZoom);
      setPan(nextPan);
      return;
    }

    // [Roadmap 3C] Handle viewport pan drag when zoomed > 1x
    if (panDragRef.current && panDragRef.current.pointerId === e.pointerId) {
      const pd = panDragRef.current;
      const nextPan = clampPan(
        pd.startPan.x + (e.clientX - pd.startX),
        pd.startPan.y + (e.clientY - pd.startY),
        zoomRef.current
      );
      panRef.current = nextPan;
      setPan(nextPan);
      return;
    }

    const drag = dragRef.current;
    if (!drag || !effectiveImgSize || bounds.width <= 1 || bounds.height <= 1) return;

    const curZoom = zoomRef.current;
    const dx = (e.clientX - drag.startX) / (bounds.width * curZoom);
    const dy = (e.clientY - drag.startY) / (bounds.height * curZoom);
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
    const k = effectiveImgSize.w / (aspect * effectiveImgSize.h);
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

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchRef.current = null;
    }
    if (panDragRef.current?.pointerId === e.pointerId) {
      panDragRef.current = null;
    }
    if (activePointersRef.current.size === 0) {
      dragRef.current = null;
      panDragRef.current = null;
    }
  };

  const lPx = bounds.left + rect.left * bounds.width;
  const tPx = bounds.top + rect.top * bounds.height;
  const wPx = Math.max(4, (rect.right - rect.left) * bounds.width);
  const hPx = Math.max(4, (rect.bottom - rect.top) * bounds.height);

  const straightenScale =
    Math.abs(straightenDeg) >= 0.05 && effectiveImgSize
      ? computeStraightenScale(effectiveImgSize.w, effectiveImgSize.h, straightenDeg)
      : 1;

  return (
    <div className="morph-bg fixed inset-0 z-[60] flex flex-col overflow-hidden px-safe text-[var(--ink)]">
      {/* Compact Top Bar with Safe-Area Top Inset */}
      <header className="shrink-0 border-b border-[var(--line)] bg-[var(--paper)]/92 pt-safe backdrop-blur-md">
        <div className="flex h-14 items-center justify-between gap-2 px-3 [@media(max-height:560px)]:h-11">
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
                {outPixels ? `${outPixels.w} × ${outPixels.h} px · ${activeFile.name}` : activeFile.name}
              </p>
            </div>
          </div>
          {(rotate90Deg !== 0 || flipH || flipV || circleMask) && (
            <div className="flex shrink-0 items-center gap-1">
              {rotate90Deg !== 0 && (
                <span className="font-mono-num rounded-lg border border-[var(--line)] bg-[var(--inset)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-text)]">
                  {rotate90Deg}°
                </span>
              )}
              {(flipH || flipV) && (
                <span className="rounded-lg border border-[var(--line)] bg-[var(--inset)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-text)]">
                  {flipH && flipV ? 'H+V' : flipH ? 'H' : 'V'}
                </span>
              )}
              {circleMask && (
                <span className="rounded-lg border border-[var(--accent)]/50 bg-[var(--accent)]/15 px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-text)]">
                  {isTr ? 'Daire' : 'Circle'}
                </span>
              )}
            </div>
          )}
        </div>

        {/* [Roadmap 3C] Compact Batch Crop Bar when multiple images are provided */}
        {isBatch && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)]/70 bg-[var(--inset)]/70 px-3 py-1.5">
            <div className="flex min-w-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setBatchIdx((i) => (i - 1 + batchList.length) % batchList.length)}
                aria-label={isTr ? 'Önceki görsel' : 'Previous image'}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="font-mono-num shrink-0 text-[11px] font-bold text-[var(--ink)]">
                {batchIdx + 1} / {batchList.length}
              </span>
              <button
                type="button"
                onClick={() => setBatchIdx((i) => (i + 1) % batchList.length)}
                aria-label={isTr ? 'Sonraki görsel' : 'Next image'}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
              <span className="hidden truncate text-[11px] text-[var(--muted)] sm:inline max-w-[160px]">
                {activeFile.name}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setApplyToAll((v) => !v)}
              aria-pressed={applyToAll}
              className={`flex min-h-[30px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-bold transition-colors ${
                applyToAll
                  ? 'border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--accent-text)]'
                  : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              <Check className={`h-3.5 w-3.5 ${applyToAll ? 'opacity-100' : 'opacity-35'}`} />
              <span>
                {isTr ? `Tümüne Uygula (${batchList.length})` : `Apply to all (${batchList.length})`}
              </span>
            </button>
          </div>
        )}
      </header>

      {/* Interactive Crop Canvas */}
      <div
        ref={containerRef}
        className={`relative m-3 min-h-0 flex-1 overflow-hidden rounded-2xl border border-[var(--line)] bg-black/40 touch-none select-none [@media(max-height:560px)]:m-1.5 ${
          panMode && zoom > 1 ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {previewSrc ? (
          <>
            {/* [Roadmap 3C] Zoomable & Pannable Stage Layer */}
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                transform:
                  zoom > 1 || pan.x !== 0 || pan.y !== 0
                    ? `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`
                    : undefined,
                transformOrigin: '50% 50%',
              }}
            >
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
                  alt={activeFile.name}
                  draggable={false}
                  className="pointer-events-none absolute left-1/2 top-1/2 max-h-none max-w-none object-contain will-change-transform"
                  style={{
                    width: isQuarterTurn ? bounds.height : bounds.width,
                    height: isQuarterTurn ? bounds.width : bounds.height,
                    transform: `translate(-50%, -50%) scale(${straightenScale}) rotate(${straightenDeg}deg) scale(${
                      flipH ? -1 : 1
                    }, ${flipV ? -1 : 1}) rotate(${rotate90Deg}deg)`,
                  }}
                />
              </div>

              {/* Darkened outer overlay via box-shadow (Rectangular or Circle Avatar Mask) */}
              <div
                className={`pointer-events-none absolute ${
                  circleMask ? 'border border-dashed border-white/45' : 'border border-white/85'
                }`}
                style={{
                  left: lPx,
                  top: tPx,
                  width: wPx,
                  height: hPx,
                  boxShadow: circleMask ? undefined : '0 0 0 9999px rgba(0, 0, 0, 0.62)',
                }}
              >
                {/* [Roadmap 3C] Circular mask cutout scrim when Circle / Avatar mode is active */}
                {circleMask && (
                  <div
                    className="pointer-events-none absolute inset-0 rounded-full border-2 border-white/90"
                    style={{boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.66)'}}
                  />
                )}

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
            </div>

            {/* [Roadmap 3C] Compact Zoom +/-/Reset & Pan Indicator Overlay */}
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute bottom-2.5 right-2.5 z-10 flex items-center gap-1 rounded-xl border border-white/20 bg-black/70 p-1 text-white shadow-lg backdrop-blur-md"
            >
              <button
                type="button"
                disabled={zoom <= MIN_ZOOM}
                onClick={() => setZoomAround(zoom - 0.5)}
                aria-label={isTr ? 'Uzaklaştır' : 'Zoom out'}
                className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-white/15 disabled:opacity-35"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoomAround(1)}
                title={isTr ? 'Yakınlaştırmayı sıfırla (1×)' : 'Reset zoom (1×)'}
                className="font-mono-num min-w-[38px] rounded-lg px-1.5 py-1 text-center text-[11px] font-bold hover:bg-white/15"
              >
                {zoom.toFixed(zoom % 1 === 0 ? 0 : 1)}×
              </button>
              <button
                type="button"
                disabled={zoom >= MAX_ZOOM}
                onClick={() => setZoomAround(zoom + 0.5)}
                aria-label={isTr ? 'Yakınlaştır' : 'Zoom in'}
                className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-white/15 disabled:opacity-35"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              {zoom > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => setPanMode((v) => !v)}
                    aria-pressed={panMode}
                    aria-label={isTr ? 'Kaydırma modu' : 'Pan mode'}
                    title={isTr ? 'Görüntüyü kaydır' : 'Pan viewport'}
                    className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
                      panMode ? 'bg-white text-black' : 'hover:bg-white/15'
                    }`}
                  >
                    <Move className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoomAround(1)}
                    aria-label={isTr ? 'Sıfırla' : 'Reset zoom'}
                    className="rounded-lg bg-white/15 px-1.5 py-1 text-[10px] font-bold hover:bg-white/25"
                  >
                    {isTr ? 'Sıfırla' : 'Reset'}
                  </button>
                </>
              )}
            </div>
          </>
        ) : decodeError ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
            <p className="text-sm font-semibold text-[var(--ink)]">
              {isTr ? 'Görsel okunamadı' : 'Unable to decode image'}
            </p>
            <p className="max-w-xs text-xs text-[var(--muted)]">
              {isTr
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
      <div className="shrink-0 border-t border-[var(--line)] bg-[var(--paper)] px-4 pb-safe pt-2.5 [@media(max-height:560px)]:max-h-[46dvh] [@media(max-height:560px)]:overflow-y-auto [@media(max-height:560px)]:px-3 [@media(max-height:560px)]:pt-1.5 [@media(max-height:560px)]:pb-[max(0.5rem,var(--morph-safe-bottom))]">
        <div className="mx-auto max-w-xl">
          {effectiveImgSize && outPixels && (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--inset)]/70 px-3 py-1.5 [@media(max-height:560px)]:mb-1.5 [@media(max-height:560px)]:py-1">
              <span className="text-[11px] font-semibold text-[var(--muted)]">
                {isTr ? 'Piksel Boyutu' : 'Pixel Size'}
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  inputMode="numeric"
                  min={16}
                  max={effectiveImgSize.w}
                  aria-label={isTr ? 'Genişlik (px)' : 'Width (px)'}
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
                  max={effectiveImgSize.h}
                  aria-label={isTr ? 'Yükseklik (px)' : 'Height (px)'}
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

          {/* [Roadmap 3C] Rotate 90°, Flip H/V, Circle Mask & Custom W:H Toolbar */}
          <div className="mb-2 grid grid-cols-6 gap-1.5 [@media(max-height:560px)]:mb-1.5">
            <button
              type="button"
              onClick={() => handleRotate90(-90)}
              aria-label={isTr ? '90° Sola Döndür' : 'Rotate 90° Left'}
              title={isTr ? '90° Sola Döndür' : 'Rotate 90° Left'}
              className="flex min-h-[38px] items-center justify-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-1.5 text-[11px] font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">-90°</span>
            </button>
            <button
              type="button"
              onClick={() => handleRotate90(90)}
              aria-label={isTr ? '90° Sağa Döndür' : 'Rotate 90° Right'}
              title={isTr ? '90° Sağa Döndür' : 'Rotate 90° Right'}
              className="flex min-h-[38px] items-center justify-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-1.5 text-[11px] font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
            >
              <RotateCw className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">+90°</span>
            </button>
            <button
              type="button"
              onClick={() => setFlipH((v) => !v)}
              aria-pressed={flipH}
              aria-label={isTr ? 'Yatay Çevir' : 'Flip Horizontal'}
              title={isTr ? 'Yatay Çevir' : 'Flip Horizontal'}
              className={`flex min-h-[38px] items-center justify-center gap-1 rounded-xl border px-1.5 text-[11px] font-semibold transition-colors ${
                flipH
                  ? 'border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--accent-text)]'
                  : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              <FlipHorizontal2 className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">{isTr ? 'Yatay' : 'Flip H'}</span>
            </button>
            <button
              type="button"
              onClick={() => setFlipV((v) => !v)}
              aria-pressed={flipV}
              aria-label={isTr ? 'Dikey Çevir' : 'Flip Vertical'}
              title={isTr ? 'Dikey Çevir' : 'Flip Vertical'}
              className={`flex min-h-[38px] items-center justify-center gap-1 rounded-xl border px-1.5 text-[11px] font-semibold transition-colors ${
                flipV
                  ? 'border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--accent-text)]'
                  : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              <FlipVertical2 className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">{isTr ? 'Dikey' : 'Flip V'}</span>
            </button>
            <button
              type="button"
              onClick={handleToggleCircleMask}
              aria-pressed={circleMask}
              aria-label={isTr ? 'Daire / Avatar Maskesi' : 'Circle / Avatar Mask'}
              title={isTr ? 'Daire / Avatar Maskesi (1:1)' : 'Circle / Avatar Mask (1:1)'}
              className={`flex min-h-[38px] items-center justify-center gap-1 rounded-xl border px-1.5 text-[11px] font-semibold transition-colors ${
                circleMask
                  ? 'border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--accent-text)]'
                  : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              <Circle className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">{isTr ? 'Daire' : 'Circle'}</span>
            </button>
            <button
              type="button"
              onClick={() => setCustomRatioOpen((v) => !v)}
              aria-expanded={customRatioOpen}
              aria-label={isTr ? 'Özel En-Boy Oranı' : 'Custom Aspect Ratio'}
              title={isTr ? 'Özel Oran (W:H)' : 'Custom Ratio (W:H)'}
              className={`flex min-h-[38px] items-center justify-center rounded-xl border px-1.5 font-mono text-[11px] font-bold transition-colors ${
                customRatioOpen || isCustomAspectActive
                  ? 'border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--accent-text)]'
                  : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              W:H
            </button>
          </div>

          {/* [Roadmap 3C] Custom Aspect Ratio (W:H) compact inline input */}
          {customRatioOpen && (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-[var(--accent)]/40 bg-[var(--inset)]/85 px-3 py-1.5">
              <span className="text-[11px] font-semibold text-[var(--muted)]">
                {isTr ? 'Özel Oran' : 'Custom Ratio'}
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  inputMode="decimal"
                  min={0.1}
                  step="any"
                  placeholder="W"
                  aria-label={isTr ? 'Oran Genişliği' : 'Ratio Width'}
                  value={customAspectW}
                  onChange={(e) => setCustomAspectW(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleApplyCustomAspect();
                  }}
                  className="font-mono-num h-8 w-14 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-1.5 text-center text-xs font-bold text-[var(--ink)] outline-none focus:border-[var(--accent)] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                <span className="text-xs font-bold text-[var(--muted)]">:</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min={0.1}
                  step="any"
                  placeholder="H"
                  aria-label={isTr ? 'Oran Yüksekliği' : 'Ratio Height'}
                  value={customAspectH}
                  onChange={(e) => setCustomAspectH(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleApplyCustomAspect();
                  }}
                  className="font-mono-num h-8 w-14 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-1.5 text-center text-xs font-bold text-[var(--ink)] outline-none focus:border-[var(--accent)] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                <button
                  type="button"
                  onClick={handleApplyCustomAspect}
                  className="morph-accent-btn h-8 rounded-lg border border-[var(--accent)]/60 px-2.5 text-[11px] font-bold"
                >
                  {isTr ? 'Uygula' : 'Apply'}
                </button>
              </div>
            </div>
          )}

          {/* Preserved 6 Mobile Aspect Ratios in 3x2 Grid */}
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 [@media(max-height:560px)]:grid-cols-6 [@media(max-height:560px)]:gap-1.5">
            {aspectOptions.map((opt) => {
              const active = aspect === opt.value;
              return (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => {
                    setAspect(opt.value);
                    if (opt.value !== 1) setCircleMask(false);
                    if (effectiveImgSize) {
                      setRect(rectForAspect(opt.value, effectiveImgSize.w, effectiveImgSize.h));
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
          <div className="mt-2 flex items-center gap-2.5 rounded-xl border border-[var(--line)] bg-[var(--inset)]/70 px-3 py-1.5 [@media(max-height:560px)]:mt-1.5 [@media(max-height:560px)]:py-1">
            <span className="shrink-0 text-[11px] font-semibold text-[var(--muted)] break-normal">
              {isTr ? 'Ufuk Düzelt' : 'Straighten'}
            </span>
            <input
              type="range"
              min={-45}
              max={45}
              step={0.5}
              aria-label={isTr ? 'Ufuk Düzeltme Açısı' : 'Straighten Angle'}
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

          <div className="mt-2.5 flex gap-2.5 pb-2 [@media(max-height:560px)]:mt-1.5 [@media(max-height:560px)]:pb-1">
            {bottomJobBar?.status === 'running' ? (
              <BottomProgressBarCard
                pct={bottomJobBar.pct}
                elapsedSec={bottomJobBar.elapsedSec}
                lang={lang}
                indeterminate={bottomJobBar.indeterminate}
                stepLabel={bottomJobBar.stepLabel}
                sourceDomain={bottomJobBar.sourceDomain}
                accelMultiplier={bottomJobBar.accelMultiplier}
                onExpand={bottomJobBar.onExpand}
                onCancel={bottomJobBar.onCancel}
                onSwitchToCapsule={bottomJobBar.onSwitchToCapsule}
              />
            ) : bottomJobBar?.status === 'done' ? (
              <div className="flex min-h-[48px] w-full items-stretch gap-2">
                <button
                  type="button"
                  onClick={bottomJobBar.onDownloadDone}
                  className="flex min-h-[48px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-2xl border border-emerald-500/50 bg-emerald-500/15 px-3 text-xs font-bold text-emerald-700 shadow-lg transition-transform active:scale-[0.98] dark:text-emerald-300 sm:gap-2 sm:px-5 sm:text-sm"
                >
                  <Check className="h-4 w-4 shrink-0" />
                  <span className="whitespace-nowrap">
                    {isNativeApp()
                      ? isTr
                        ? 'Tamamlandı · Klasöre Kaydet'
                        : 'Completed · Save to Folder'
                      : isTr
                        ? 'Tamamlandı · İndir'
                        : 'Completed · Download'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={bottomJobBar.onCancel}
                  aria-label={isTr ? 'Tamamlandı çubuğunu kapat' : 'Dismiss completed bar'}
                  title={isTr ? 'Kapat — tekrar kırp' : 'Dismiss — crop again'}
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
                    setRotate90Deg(0);
                    setFlipH(false);
                    setFlipV(false);
                    setCircleMask(false);
                    setCustomRatioOpen(false);
                    setCustomAspectW('');
                    setCustomAspectH('');
                    setZoomAround(1);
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
                  disabled={!effectiveImgSize}
                  onClick={() =>
                    onApply({
                      ...rect,
                      angleDeg: Math.abs(straightenDeg) >= 0.05 ? straightenDeg : undefined,
                      rotate90Deg: rotate90Deg !== 0 ? rotate90Deg : undefined,
                      flipH: flipH ? true : undefined,
                      flipV: flipV ? true : undefined,
                      circleMask: circleMask ? true : undefined,
                      applyToAll: isBatch ? applyToAll : undefined,
                      targetFileId: activeFile.id,
                    })
                  }
                  className="morph-accent-btn flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl border border-[var(--accent)]/60 text-sm font-bold shadow-md transition-transform active:scale-[0.98] disabled:opacity-40"
                >
                  <Check className="h-4 w-4" />
                  <span>
                    {isBatch && applyToAll ? `${t('Apply', lang)} (${batchList.length})` : t('Apply', lang)}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
