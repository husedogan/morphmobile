import JSZip from 'jszip';
import {ENCODABLE_IMAGE_FORMATS, mimeFromExt} from '../data/models';

export interface DecodedImage {
  bitmap: ImageBitmap;
  width: number;
  height: number;
  hasAlpha: boolean;
}

export function normalizeImageFormat(format: string): string {
  const lower = format.toLowerCase();
  if (lower === 'jpeg' || lower === 'jpg') return 'jpg';
  if (lower === 'png') return 'png';
  if (lower === 'webp') return 'webp';
  if (lower === 'bmp') return 'bmp';
  if (lower === 'ico') return 'ico';
  if (lower === 'gif') return 'gif';
  if (lower === 'svg') return 'svg';
  return 'jpg';
}

const SAFE_MAX_IMAGE_DIM = 4096;
const SAFE_MAX_IMAGE_PIXELS = 50_000_000;

async function decodeViaHtmlImage(file: Blob, maxDim?: number): Promise<ImageBitmap> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = url;
    });
    const rawW = Math.max(1, img.naturalWidth || img.width || 1024);
    const rawH = Math.max(1, img.naturalHeight || img.height || 1024);
    const effectiveMax = maxDim && maxDim > 0 ? Math.min(maxDim, SAFE_MAX_IMAGE_DIM) : SAFE_MAX_IMAGE_DIM;
    let scale = 1;
    const longest = Math.max(rawW, rawH);
    if (longest > effectiveMax) {
      scale = Math.min(scale, effectiveMax / longest);
    }
    if (rawW * rawH * scale * scale > SAFE_MAX_IMAGE_PIXELS) {
      scale = Math.min(scale, Math.sqrt(SAFE_MAX_IMAGE_PIXELS / (rawW * rawH)));
    }
    const w = Math.max(1, Math.round(rawW * scale));
    const h = Math.max(1, Math.round(rawH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    return await createImageBitmap(canvas);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function isHeicBlob(file: Blob): Promise<boolean> {
  const mime = (file.type || '').toLowerCase();
  if (mime.includes('heic') || mime.includes('heif')) return true;
  if ('name' in file && typeof (file as File).name === 'string' && /\.hei[cf]$/i.test((file as File).name)) {
    return true;
  }
  try {
    if (file.size >= 12) {
      const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
      const box = String.fromCharCode(head[4], head[5], head[6], head[7]);
      if (box === 'ftyp') {
        const brand = String.fromCharCode(head[8], head[9], head[10], head[11]).toLowerCase();
        if (['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1', 'heim', 'heis'].includes(brand)) {
          return true;
        }
      }
    }
  } catch {
    // Ignore header probe errors
  }
  return false;
}

async function convertHeicIfNeeded(file: Blob): Promise<Blob> {
  if (!(await isHeicBlob(file))) return file;
  const mod = await import('heic2any');
  const heic2anyFn = (mod.default ?? mod) as (opts: {
    blob: Blob;
    toType?: string;
    quality?: number;
  }) => Promise<Blob | Blob[]>;
  const result = await heic2anyFn({
    blob: file,
    toType: 'image/jpeg',
    quality: 0.94,
  });
  return Array.isArray(result) ? result[0] : result;
}

export async function decodeImage(file: Blob, maxDim?: number): Promise<DecodedImage> {
  const sourceBlob = await convertHeicIfNeeded(file);
  const isSvg =
    sourceBlob.type === 'image/svg+xml' ||
    ('name' in sourceBlob &&
      typeof (sourceBlob as File).name === 'string' &&
      /\.svg$/i.test((sourceBlob as File).name));

  let bitmap: ImageBitmap;
  if (isSvg) {
    bitmap = await decodeViaHtmlImage(sourceBlob, maxDim);
  } else {
    try {
      bitmap = await createImageBitmap(sourceBlob, {imageOrientation: 'from-image'});
    } catch {
      try {
        bitmap = await createImageBitmap(sourceBlob);
      } catch {
        bitmap = await decodeViaHtmlImage(sourceBlob, maxDim);
      }
    }
  }

  let target = bitmap;
  const rawW = Math.max(1, bitmap.width);
  const rawH = Math.max(1, bitmap.height);
  const longest = Math.max(rawW, rawH);
  const effectiveMax = maxDim && maxDim > 0 ? Math.min(maxDim, SAFE_MAX_IMAGE_DIM) : SAFE_MAX_IMAGE_DIM;
  let scale = 1;
  if (longest > effectiveMax) {
    scale = Math.min(scale, effectiveMax / longest);
  }
  if (rawW * rawH * scale * scale > SAFE_MAX_IMAGE_PIXELS) {
    scale = Math.min(scale, Math.sqrt(SAFE_MAX_IMAGE_PIXELS / (rawW * rawH)));
  }
  if (scale < 1) {
    const w = Math.max(1, Math.round(rawW * scale));
    const h = Math.max(1, Math.round(rawH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bitmap, 0, 0, w, h);
      target = await createImageBitmap(canvas);
      bitmap.close();
    }
  }

  const hasAlpha =
    isSvg ||
    file.type === 'image/png' ||
    file.type === 'image/webp' ||
    file.type === 'image/x-icon' ||
    file.type === 'image/gif';
  return {
    bitmap: target,
    width: target.width,
    height: target.height,
    hasAlpha,
  };
}

export async function canvasToBlob(canvas: HTMLCanvasElement, format: string, quality: number): Promise<Blob> {
  const fmt = normalizeImageFormat(format);
  if (fmt === 'bmp') {
    return encodeBmp24(canvas);
  }
  if (fmt === 'ico') {
    return encodeMultiSizeIcoFromCanvas(canvas);
  }
  if (fmt === 'gif') {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return encodeGif89a([imgData], 10, 0);
  }
  if (fmt === 'svg') {
    return encodeSvgFromCanvas(canvas);
  }
  const mime = mimeFromExt(fmt);
  const q = Math.min(1, Math.max(0.05, quality / 100));
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error('Encoding failed'));
        else resolve(blob);
      },
      mime,
      fmt === 'png' ? undefined : q
    );
  });
}

function createCanvas(width: number, height: number, fillWhite = false): {canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D} {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (fillWhite) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  return {canvas, ctx};
}

function needsWhiteBackdrop(format: string): boolean {
  const f = normalizeImageFormat(format);
  return f === 'jpg' || f === 'bmp' || f === 'gif';
}

export async function convertImageBlob(
  file: Blob,
  format: string,
  quality: number,
  maxDim?: number
): Promise<Blob> {
  const fmt = normalizeImageFormat(format);
  const effectiveMax = fmt === 'ico' ? 512 : fmt === 'gif' && !maxDim ? 1280 : maxDim;
  const decoded = await decodeImage(file, effectiveMax);
  try {
    const {canvas, ctx} = createCanvas(decoded.width, decoded.height, needsWhiteBackdrop(fmt));
    ctx.drawImage(decoded.bitmap, 0, 0);
    return await canvasToBlob(canvas, fmt, quality);
  } finally {
    decoded.bitmap.close();
  }
}

export async function compressImageBlob(
  file: Blob,
  ext: string,
  quality: number,
  maxDim?: number,
  targetReductionPercent?: number
): Promise<{blob: Blob; format: string}> {
  const rawFmt = ENCODABLE_IMAGE_FORMATS.includes(ext.toLowerCase()) ? normalizeImageFormat(ext) : 'jpg';
  const format = ['ico', 'gif', 'svg'].includes(rawFmt) ? 'webp' : rawFmt;
  const decoded = await decodeImage(file, maxDim);
  try {
    const targetBytes =
      targetReductionPercent && targetReductionPercent > 0 && file.size > 0
        ? Math.max(10_000, Math.round((file.size * Math.min(95, Math.max(5, 100 - targetReductionPercent))) / 100))
        : null;

    if (!targetBytes) {
      const {canvas, ctx} = createCanvas(decoded.width, decoded.height, needsWhiteBackdrop(format));
      ctx.drawImage(decoded.bitmap, 0, 0);
      if (format === 'png' && quality < 96) {
        // Quantize color channels proportionally to quality so PNG DEFLATE shrinks meaningfully while preserving alpha
        const imgData = ctx.getImageData(0, 0, decoded.width, decoded.height);
        const data = imgData.data;
        const levels = Math.max(8, Math.min(64, Math.round(8 + ((quality - 35) / 65) * 56)));
        const step = 255 / (levels - 1);
        for (let i = 0; i < data.length; i += 4) {
          data[i] = Math.round(Math.round(data[i] / step) * step);
          data[i + 1] = Math.round(Math.round(data[i + 1] / step) * step);
          data[i + 2] = Math.round(Math.round(data[i + 2] / step) * step);
          if (data[i + 3] < 250 && data[i + 3] > 5) {
            data[i + 3] = Math.round(Math.round(data[i + 3] / step) * step);
          }
        }
        ctx.putImageData(imgData, 0, 0);
      }
      let blob = await canvasToBlob(canvas, format, quality);
      if (!maxDim && file.size > 0 && blob.size > file.size && format === normalizeImageFormat(ext)) {
        blob = file;
      }
      return {blob, format};
    }

    let workingW = decoded.width;
    let workingH = decoded.height;
    let bestUnderBudget: Blob | null = null;
    let smallestFallback: Blob | null = null;
    const encodeFmt = format === 'png' ? 'webp' : format;

    for (let scaleStep = 0; scaleStep < 4; scaleStep++) {
      const {canvas, ctx} = createCanvas(workingW, workingH, needsWhiteBackdrop(encodeFmt));
      ctx.drawImage(decoded.bitmap, 0, 0, workingW, workingH);

      let low = 38;
      let high = 94;
      for (let iter = 0; iter < 5; iter++) {
        const mid = Math.round((low + high) / 2);
        const candidate = await canvasToBlob(canvas, encodeFmt, mid);
        if (!smallestFallback || candidate.size < smallestFallback.size) {
          smallestFallback = candidate;
        }
        if (candidate.size <= targetBytes) {
          if (!bestUnderBudget || candidate.size > bestUnderBudget.size) {
            bestUnderBudget = candidate;
          }
          low = mid + 1;
        } else {
          high = mid - 1;
        }
        if (candidate.size <= targetBytes && candidate.size >= targetBytes * 0.78) {
          return {blob: candidate, format: encodeFmt};
        }
      }
      if (bestUnderBudget) {
        return {blob: bestUnderBudget, format: encodeFmt};
      }
      workingW = Math.max(32, Math.round(workingW * 0.78));
      workingH = Math.max(32, Math.round(workingH * 0.78));
    }

    let bestBlob: Blob | null = bestUnderBudget ?? smallestFallback;
    if (!bestBlob) {
      const {canvas, ctx} = createCanvas(decoded.width, decoded.height, needsWhiteBackdrop(encodeFmt));
      ctx.drawImage(decoded.bitmap, 0, 0);
      bestBlob = await canvasToBlob(canvas, encodeFmt, quality);
    }
    if (!maxDim && file.size > 0 && bestBlob.size >= file.size && encodeFmt === normalizeImageFormat(ext)) {
      bestBlob = file;
    }
    return {blob: bestBlob, format: encodeFmt};
  } finally {
    decoded.bitmap.close();
  }
}

export function renderEditedToCanvas(
  bitmap: ImageBitmap,
  opts: {rotate: number; flipH: boolean; flipV: boolean; scalePercent: number}
): HTMLCanvasElement {
  const deg = ((opts.rotate % 360) + 360) % 360;
  const swap = deg === 90 || deg === 270;
  const scale = Math.min(4, Math.max(0.05, opts.scalePercent / 100));
  const srcW = Math.max(1, Math.round(bitmap.width * scale));
  const srcH = Math.max(1, Math.round(bitmap.height * scale));
  const outW = swap ? srcH : srcW;
  const outH = swap ? srcW : srcH;

  const {canvas, ctx} = createCanvas(outW, outH, false);
  ctx.save();
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate((deg * Math.PI) / 180);
  ctx.scale(opts.flipH ? -1 : 1, opts.flipV ? -1 : 1);
  ctx.drawImage(bitmap, -srcW / 2, -srcH / 2, srcW, srcH);
  ctx.restore();
  return canvas;
}

export async function editImageBlob(
  file: Blob,
  ext: string,
  opts: {rotate: number; flipH: boolean; flipV: boolean; scalePercent: number; quality: number}
): Promise<{blob: Blob; format: string}> {
  const rawFmt = ENCODABLE_IMAGE_FORMATS.includes(ext.toLowerCase()) ? normalizeImageFormat(ext) : 'jpg';
  const format = ['ico', 'svg'].includes(rawFmt) ? 'png' : rawFmt;
  const decoded = await decodeImage(file);
  try {
    const edited = renderEditedToCanvas(decoded.bitmap, opts);
    if (needsWhiteBackdrop(format)) {
      const {canvas, ctx} = createCanvas(edited.width, edited.height, true);
      ctx.drawImage(edited, 0, 0);
      return {blob: await canvasToBlob(canvas, format, opts.quality), format};
    }
    return {blob: await canvasToBlob(edited, format, opts.quality), format};
  } finally {
    decoded.bitmap.close();
  }
}

export function computeStraightenScale(width: number, height: number, angleDeg: number): number {
  const absDeg = Math.min(45, Math.abs(angleDeg || 0));
  if (absDeg < 0.05 || width <= 0 || height <= 0) return 1;
  const rad = (absDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const scaleX = cos + (height / width) * sin;
  const scaleY = cos + (width / height) * sin;
  return Math.max(1, scaleX, scaleY);
}

export async function cropImageBlob(
  file: Blob,
  ext: string,
  rect: {left: number; top: number; right: number; bottom: number; angleDeg?: number},
  quality = 92
): Promise<{blob: Blob; format: string}> {
  const rawFmt = ENCODABLE_IMAGE_FORMATS.includes(ext.toLowerCase()) ? normalizeImageFormat(ext) : 'jpg';
  const format = ['ico', 'svg'].includes(rawFmt) ? 'png' : rawFmt;
  const decoded = await decodeImage(file);
  let rotCanvas: HTMLCanvasElement | null = null;
  let outCanvas: HTMLCanvasElement | null = null;
  try {
    const angleDeg =
      typeof rect.angleDeg === 'number' && Number.isFinite(rect.angleDeg)
        ? Math.max(-45, Math.min(45, rect.angleDeg))
        : 0;

    let drawSource: ImageBitmap | HTMLCanvasElement = decoded.bitmap;
    if (Math.abs(angleDeg) >= 0.05) {
      const createdRot = createCanvas(
        decoded.width,
        decoded.height,
        needsWhiteBackdrop(format)
      );
      rotCanvas = createdRot.canvas;
      const rotCtx = createdRot.ctx;
      const scale = computeStraightenScale(decoded.width, decoded.height, angleDeg);
      rotCtx.save();
      rotCtx.translate(decoded.width / 2, decoded.height / 2);
      rotCtx.rotate((angleDeg * Math.PI) / 180);
      rotCtx.scale(scale, scale);
      rotCtx.drawImage(decoded.bitmap, -decoded.width / 2, -decoded.height / 2, decoded.width, decoded.height);
      rotCtx.restore();
      drawSource = rotCanvas;
    }

    const sx = Math.max(0, Math.min(decoded.width - 1, Math.round(rect.left * decoded.width)));
    const sy = Math.max(0, Math.min(decoded.height - 1, Math.round(rect.top * decoded.height)));
    const ex = Math.max(sx + 1, Math.min(decoded.width, Math.round(rect.right * decoded.width)));
    const ey = Math.max(sy + 1, Math.min(decoded.height, Math.round(rect.bottom * decoded.height)));
    const sw = ex - sx;
    const sh = ey - sy;

    const createdOut = createCanvas(sw, sh, needsWhiteBackdrop(format));
    outCanvas = createdOut.canvas;
    createdOut.ctx.drawImage(drawSource, sx, sy, sw, sh, 0, 0, sw, sh);
    return {blob: await canvasToBlob(outCanvas, format, quality), format};
  } finally {
    decoded.bitmap.close();
    if (rotCanvas) {
      rotCanvas.width = 0;
      rotCanvas.height = 0;
    }
    if (outCanvas) {
      outCanvas.width = 0;
      outCanvas.height = 0;
    }
  }
}

export function renderFrameToCanvas(
  bitmap: ImageBitmap,
  opts: {backgroundColor: string; padding: number; radius: number; shadow: boolean}
): HTMLCanvasElement {
  const pad = Math.max(0, opts.padding);
  const shadowPad = opts.shadow ? Math.max(12, Math.round(pad * 0.4)) : 0;
  const extra = pad + shadowPad;
  const outW = bitmap.width + extra * 2;
  const outH = bitmap.height + extra * 2;
  const {canvas, ctx} = createCanvas(outW, outH, false);

  ctx.fillStyle = opts.backgroundColor;
  ctx.fillRect(0, 0, outW, outH);

  const x = extra;
  const y = extra;
  const w = bitmap.width;
  const h = bitmap.height;
  const r = Math.min(opts.radius, Math.min(w, h) / 2);

  if (opts.shadow) {
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.36)';
    ctx.shadowBlur = Math.max(14, pad * 0.55);
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = Math.max(4, pad * 0.18);
    ctx.fillStyle = opts.backgroundColor;
    roundRectPath(ctx, x + 2, y + 2, Math.max(1, w - 4), Math.max(1, h - 4), Math.max(0, r - 1));
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  roundRectPath(ctx, x, y, w, h, r);
  ctx.clip();
  ctx.drawImage(bitmap, x, y, w, h);
  ctx.restore();
  return canvas;
}

export async function frameImageBlob(
  file: Blob,
  opts: {backgroundColor: string; padding: number; radius: number; shadow: boolean; format: string; quality: number}
): Promise<Blob> {
  const decoded = await decodeImage(file, 3200);
  try {
    const ratio = decoded.width / 700;
    const scaledPad = ratio > 1 ? Math.round(opts.padding * ratio) : opts.padding;
    const scaledRad = ratio > 1 ? Math.round(opts.radius * ratio) : opts.radius;
    const canvas = renderFrameToCanvas(decoded.bitmap, {
      ...opts,
      padding: scaledPad,
      radius: scaledRad,
    });
    return await canvasToBlob(canvas, opts.format, opts.quality);
  } finally {
    decoded.bitmap.close();
  }
}

export type FilterPreset = 'none' | 'vivid' | 'mono' | 'sepia' | 'cool' | 'warm';

export interface FilterOptions {
  preset: FilterPreset;
  brightness: number; // 50..150
  contrast: number; // 50..150
  saturation: number; // 0..200
  blur: number; // 0..10
}

export function renderFilteredToCanvas(
  bitmap: ImageBitmap,
  opts: FilterOptions,
  fillWhite = false
): HTMLCanvasElement {
  const {canvas, ctx} = createCanvas(bitmap.width, bitmap.height, fillWhite);
  const parts: string[] = [
    `brightness(${opts.brightness}%)`,
    `contrast(${opts.contrast}%)`,
    `saturate(${opts.saturation}%)`,
  ];
  if (opts.blur > 0) parts.push(`blur(${opts.blur}px)`);
  if (opts.preset === 'vivid') parts.push('contrast(112%) saturate(132%)');
  if (opts.preset === 'mono') parts.push('grayscale(100%) contrast(108%)');
  if (opts.preset === 'sepia') parts.push('sepia(78%) contrast(104%)');
  if (opts.preset === 'cool') parts.push('hue-rotate(12deg) saturate(108%)');
  if (opts.preset === 'warm') parts.push('sepia(22%) saturate(118%)');
  ctx.filter = parts.join(' ');
  ctx.drawImage(bitmap, 0, 0);
  ctx.filter = 'none';
  return canvas;
}

export async function filterImageBlob(
  file: Blob,
  opts: FilterOptions & {format: string; quality: number}
): Promise<Blob> {
  const decoded = await decodeImage(file, 3200);
  try {
    const canvas = renderFilteredToCanvas(decoded.bitmap, opts, needsWhiteBackdrop(opts.format));
    return await canvasToBlob(canvas, opts.format, opts.quality);
  } finally {
    decoded.bitmap.close();
  }
}

export type WatermarkPosition = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left' | 'center' | 'tile' | 'custom';

export interface WatermarkOptions {
  text: string;
  position: WatermarkPosition;
  opacity: number; // 15..100
  scale: number; // 1..3
  color: string;
  cx?: number; // 0..1 normalized center X when position === 'custom'
  cy?: number; // 0..1 normalized center Y when position === 'custom'
}

export function renderWatermarkToCanvas(
  bitmap: ImageBitmap,
  opts: WatermarkOptions,
  fillWhite = false
): HTMLCanvasElement {
  const {canvas, ctx} = createCanvas(bitmap.width, bitmap.height, fillWhite);
  ctx.drawImage(bitmap, 0, 0);

  const label = opts.text.trim();
  if (!label) return canvas;

  const base = Math.max(16, Math.round(Math.min(bitmap.width, bitmap.height) * 0.038 * opts.scale));
  const pad = Math.max(18, Math.round(base * 0.9));

  ctx.save();
  ctx.globalAlpha = Math.min(1, Math.max(0.1, opts.opacity / 100));
  ctx.font = `700 ${base}px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.fillStyle = opts.color;
  ctx.shadowColor = opts.color === '#000000' ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = Math.max(4, Math.round(base * 0.25));

  if (opts.position === 'tile') {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const textW = ctx.measureText(label).width;
    const stepX = Math.max(base * 4, textW + base * 2.2);
    const stepY = Math.max(base * 3.2, base * 4);
    ctx.translate(bitmap.width / 2, bitmap.height / 2);
    ctx.rotate(-Math.PI / 6);
    const span = Math.hypot(bitmap.width, bitmap.height);
    for (let y = -span; y <= span; y += stepY) {
      for (let x = -span; x <= span; x += stepX) {
        ctx.fillText(label, x, y);
      }
    }
  } else if (opts.position === 'custom') {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const nx = typeof opts.cx === 'number' && Number.isFinite(opts.cx) ? Math.min(0.95, Math.max(0.05, opts.cx)) : 0.5;
    const ny = typeof opts.cy === 'number' && Number.isFinite(opts.cy) ? Math.min(0.95, Math.max(0.05, opts.cy)) : 0.5;
    ctx.fillText(label, bitmap.width * nx, bitmap.height * ny);
  } else if (opts.position === 'center') {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, bitmap.width / 2, bitmap.height / 2);
  } else {
    const isRight = opts.position.endsWith('right');
    const isBottom = opts.position.startsWith('bottom');
    ctx.textAlign = isRight ? 'right' : 'left';
    ctx.textBaseline = isBottom ? 'bottom' : 'top';
    const x = isRight ? bitmap.width - pad : pad;
    const y = isBottom ? bitmap.height - pad : pad;
    ctx.fillText(label, x, y);
  }
  ctx.restore();
  return canvas;
}

export async function watermarkImageBlob(
  file: Blob,
  opts: WatermarkOptions & {format: string; quality: number}
): Promise<Blob> {
  const decoded = await decodeImage(file, 3200);
  try {
    const canvas = renderWatermarkToCanvas(decoded.bitmap, opts, needsWhiteBackdrop(opts.format));
    return await canvasToBlob(canvas, opts.format, opts.quality);
  } finally {
    decoded.bitmap.close();
  }
}

export interface CollageCellTransform {
  zoom: number; // 1.0 .. 3.0
  panX: number; // -1.0 .. 1.0 (fraction of available horizontal crop margin)
  panY: number; // -1.0 .. 1.0 (fraction of available vertical crop margin)
}

export interface CollageLayoutInfo {
  cols: number;
  rows: number;
  width: number;
  height: number;
  cellW: number;
  cellH: number;
  gap: number;
  radius: number;
}

export function computeCollageLayout(
  bitmaps: Pick<ImageBitmap, 'width' | 'height'>[],
  opts: {columns: number; gap: number; targetWidth?: number}
): CollageLayoutInfo {
  const cols = Math.min(6, Math.max(1, opts.columns));
  const rows = Math.max(1, Math.ceil(Math.max(1, bitmaps.length) / cols));
  const totalWidth = opts.targetWidth ?? 1440;
  const gap = Math.max(0, opts.gap);
  const cellW = Math.max(40, Math.round((totalWidth - gap * (cols + 1)) / cols));
  const avgAspect =
    bitmaps.length > 0
      ? Math.min(
          1.85,
          Math.max(
            0.55,
            bitmaps.reduce((sum, b) => sum + b.width / Math.max(1, b.height), 0) / bitmaps.length
          )
        )
      : 1;
  const cellH = Math.max(40, Math.round(cellW / avgAspect));
  const width = cellW * cols + gap * (cols + 1);
  const height = cellH * rows + gap * (rows + 1);
  const radius = Math.max(6, Math.round(gap * 0.9));
  return {cols, rows, width, height, cellW, cellH, gap, radius};
}

export function renderCollageToCanvas(
  bitmaps: ImageBitmap[],
  opts: {
    columns: number;
    gap: number;
    backgroundColor: string;
    targetWidth?: number;
    cellTransforms?: CollageCellTransform[];
    selectedCellIndex?: number | null;
    accentColor?: string;
  }
): HTMLCanvasElement {
  const {cols, width, height, cellW, cellH, gap, radius} = computeCollageLayout(bitmaps, opts);

  const {canvas, ctx} = createCanvas(width, height, false);
  ctx.fillStyle = opts.backgroundColor;
  ctx.fillRect(0, 0, width, height);

  bitmaps.forEach((bmp, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const x = gap + col * (cellW + gap);
    const y = gap + row * (cellH + gap);

    const tf = opts.cellTransforms?.[index];
    const zoom = Math.min(3, Math.max(1, tf?.zoom ?? 1));
    const panX = Math.min(1, Math.max(-1, tf?.panX ?? 0));
    const panY = Math.min(1, Math.max(-1, tf?.panY ?? 0));

    const baseScale = Math.max(cellW / bmp.width, cellH / bmp.height);
    const scale = baseScale * zoom;
    const dw = bmp.width * scale;
    const dh = bmp.height * scale;
    const overflowX = Math.max(0, (dw - cellW) / 2);
    const overflowY = Math.max(0, (dh - cellH) / 2);
    const dx = x + (cellW - dw) / 2 + panX * overflowX;
    const dy = y + (cellH - dh) / 2 + panY * overflowY;

    ctx.save();
    roundRectPath(ctx, x, y, cellW, cellH, radius);
    ctx.clip();
    ctx.drawImage(bmp, dx, dy, dw, dh);
    ctx.restore();

    if (opts.selectedCellIndex === index) {
      ctx.save();
      roundRectPath(ctx, x + 2, y + 2, cellW - 4, cellH - 4, Math.max(4, radius - 2));
      ctx.strokeStyle = opts.accentColor || '#f0788a';
      ctx.lineWidth = Math.max(3, Math.round(width * 0.005));
      ctx.stroke();
      ctx.restore();
    }
  });

  return canvas;
}

export async function collageImagesBlob(
  files: Blob[],
  opts: {
    columns: number;
    gap: number;
    backgroundColor: string;
    format: string;
    quality: number;
    cellTransforms?: CollageCellTransform[];
  },
  onProgress?: (ratio: number) => void
): Promise<Blob> {
  const decoded: DecodedImage[] = [];
  try {
    for (let i = 0; i < files.length; i++) {
      onProgress?.((i / files.length) * 0.7);
      decoded.push(await decodeImage(files[i], 1800));
    }
    onProgress?.(0.85);
    const canvas = renderCollageToCanvas(
      decoded.map((d) => d.bitmap),
      {
        columns: opts.columns,
        gap: opts.gap,
        backgroundColor: opts.backgroundColor,
        cellTransforms: opts.cellTransforms,
      }
    );
    return await canvasToBlob(canvas, opts.format, opts.quality);
  } finally {
    decoded.forEach((d) => d.bitmap.close());
  }
}

/* ---------- 1. Document Scanner (SCAN_DOC) with 4-Corner Perspective + Shadow Normalization ---------- */

export type ScanMode = 'bw' | 'gray' | 'color';

export interface PerspectivePoint {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
}

export type PerspectiveCorners = [
  PerspectivePoint, // top-left
  PerspectivePoint, // top-right
  PerspectivePoint, // bottom-right
  PerspectivePoint, // bottom-left
];

export const DEFAULT_SCAN_CORNERS: PerspectiveCorners = [
  {x: 0, y: 0},
  {x: 1, y: 0},
  {x: 1, y: 1},
  {x: 0, y: 1},
];

function isDefaultCorners(corners?: PerspectiveCorners): boolean {
  if (!corners) return true;
  return (
    Math.abs(corners[0].x) < 0.002 &&
    Math.abs(corners[0].y) < 0.002 &&
    Math.abs(corners[1].x - 1) < 0.002 &&
    Math.abs(corners[1].y) < 0.002 &&
    Math.abs(corners[2].x - 1) < 0.002 &&
    Math.abs(corners[2].y - 1) < 0.002 &&
    Math.abs(corners[3].x) < 0.002 &&
    Math.abs(corners[3].y - 1) < 0.002
  );
}

function solveLinear8(A: number[][], b: number[]): number[] | null {
  const n = 8;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(M[r][col]);
      if (val > maxVal) {
        maxVal = val;
        pivot = r;
      }
    }
    if (maxVal < 1e-10) return null;
    if (pivot !== col) {
      const tmp = M[col];
      M[col] = M[pivot];
      M[pivot] = tmp;
    }
    const diag = M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      if (factor === 0) continue;
      for (let j = col; j <= n; j++) {
        M[r][j] -= factor * M[col][j];
      }
    }
  }
  return M.map((row) => row[n]);
}

export function warpPerspectiveToCanvas(
  source: ImageBitmap | HTMLCanvasElement,
  corners: PerspectiveCorners
): HTMLCanvasElement {
  const sw = source.width;
  const sh = source.height;
  const {canvas: srcCanvas, ctx: srcCtx} = createCanvas(sw, sh, true);
  srcCtx.drawImage(source, 0, 0);

  if (isDefaultCorners(corners)) {
    return srcCanvas;
  }

  const pts = corners.map((p) => ({
    x: Math.max(0, Math.min(sw - 1, p.x * sw)),
    y: Math.max(0, Math.min(sh - 1, p.y * sh)),
  }));

  const topW = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  const botW = Math.hypot(pts[2].x - pts[3].x, pts[2].y - pts[3].y);
  const leftH = Math.hypot(pts[3].x - pts[0].x, pts[3].y - pts[0].y);
  const rightH = Math.hypot(pts[2].x - pts[1].x, pts[2].y - pts[1].y);

  const rawW = Math.max(120, Math.round(Math.max(topW, botW)));
  const rawH = Math.max(120, Math.round(Math.max(leftH, rightH)));
  const maxDim = Math.max(sw, sh, 2200);
  const scaleCap = Math.max(rawW, rawH) > maxDim ? maxDim / Math.max(rawW, rawH) : 1;
  const outW = Math.max(64, Math.round(rawW * scaleCap));
  const outH = Math.max(64, Math.round(rawH * scaleCap));

  const dstPts = [
    {x: 0, y: 0},
    {x: outW - 1, y: 0},
    {x: outW - 1, y: outH - 1},
    {x: 0, y: outH - 1},
  ];

  // Solve homography H: (dstX, dstY) -> (srcU, srcV)
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const X = dstPts[i].x;
    const Y = dstPts[i].y;
    const u = pts[i].x;
    const v = pts[i].y;
    A.push([X, Y, 1, 0, 0, 0, -u * X, -u * Y]);
    b.push(u);
    A.push([0, 0, 0, X, Y, 1, -v * X, -v * Y]);
    b.push(v);
  }

  const h = solveLinear8(A, b);
  if (!h) {
    return srcCanvas;
  }

  const [h0, h1, h2, h3, h4, h5, h6, h7] = h;
  const srcData = srcCtx.getImageData(0, 0, sw, sh).data;
  const {canvas: outCanvas, ctx: outCtx} = createCanvas(outW, outH, true);
  const outImg = outCtx.createImageData(outW, outH);
  const outPx = outImg.data;
  const maxSx = sw - 1;
  const maxSy = sh - 1;

  for (let y = 0; y < outH; y++) {
    const rowBaseX = h1 * y + h2;
    const rowBaseY = h4 * y + h5;
    const rowBaseW = h7 * y + 1;
    let outIdx = y * outW * 4;
    for (let x = 0; x < outW; x++) {
      const denom = h6 * x + rowBaseW;
      const sx = (h0 * x + rowBaseX) / denom;
      const sy = (h3 * x + rowBaseY) / denom;

      const cx = sx < 0 ? 0 : sx > maxSx ? maxSx : sx;
      const cy = sy < 0 ? 0 : sy > maxSy ? maxSy : sy;
      const x0 = Math.floor(cx);
      const y0 = Math.floor(cy);
      const x1 = x0 < maxSx ? x0 + 1 : maxSx;
      const y1 = y0 < maxSy ? y0 + 1 : maxSy;
      const fx = cx - x0;
      const fy = cy - y0;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const i00 = (y0 * sw + x0) * 4;
      const i10 = (y0 * sw + x1) * 4;
      const i01 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;

      outPx[outIdx] = srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11;
      outPx[outIdx + 1] =
        srcData[i00 + 1] * w00 + srcData[i10 + 1] * w10 + srcData[i01 + 1] * w01 + srcData[i11 + 1] * w11;
      outPx[outIdx + 2] =
        srcData[i00 + 2] * w00 + srcData[i10 + 2] * w10 + srcData[i01 + 2] * w01 + srcData[i11 + 2] * w11;
      outPx[outIdx + 3] = 255;
      outIdx += 4;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return outCanvas;
}

export function renderScanDocToCanvas(
  bitmap: ImageBitmap,
  opts: {mode: ScanMode; strength: number; corners?: PerspectiveCorners}
): HTMLCanvasElement {
  const prepared =
    opts.corners && !isDefaultCorners(opts.corners)
      ? warpPerspectiveToCanvas(bitmap, opts.corners)
      : bitmap;

  const w = prepared.width;
  const h = prepared.height;
  const {canvas, ctx} = createCanvas(w, h, true);
  ctx.drawImage(prepared, 0, 0);

  // Build low-frequency illumination background map (downscaled 24x + blur) to remove room/phone shadows
  const bgW = Math.max(8, Math.round(w / 24));
  const bgH = Math.max(8, Math.round(h / 24));
  const {canvas: bgSmall, ctx: bgSmallCtx} = createCanvas(bgW, bgH, true);
  bgSmallCtx.filter = 'blur(2px)';
  bgSmallCtx.drawImage(prepared, 0, 0, bgW, bgH);
  bgSmallCtx.filter = 'none';

  const {canvas: bgFull, ctx: bgFullCtx} = createCanvas(w, h, true);
  bgFullCtx.imageSmoothingEnabled = true;
  bgFullCtx.imageSmoothingQuality = 'high';
  bgFullCtx.drawImage(bgSmall, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const bgData = bgFullCtx.getImageData(0, 0, w, h).data;
  const px = imgData.data;
  const strength = Math.min(100, Math.max(10, opts.strength));

  if (opts.mode === 'bw') {
    const thresh = 238 - Math.round((strength / 100) * 58); // ~180..232
    for (let i = 0; i < px.length; i += 4) {
      const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      const bgLum = Math.max(48, 0.299 * bgData[i] + 0.587 * bgData[i + 1] + 0.114 * bgData[i + 2]);
      const normalized = Math.min(255, (lum / bgLum) * 250);
      // Smooth anti-aliased threshold around `thresh` so text edges stay razor-sharp without jagged stair-stepping
      const delta = (normalized - thresh) * (2.6 + (strength / 100) * 3.5);
      const val = Math.max(0, Math.min(255, Math.round(128 + delta)));
      px[i] = val;
      px[i + 1] = val;
      px[i + 2] = val;
      px[i + 3] = 255;
    }
  } else if (opts.mode === 'gray') {
    const gain = 1 + (strength / 100) * 0.9;
    for (let i = 0; i < px.length; i += 4) {
      const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      const bgLum = Math.max(56, 0.299 * bgData[i] + 0.587 * bgData[i + 1] + 0.114 * bgData[i + 2]);
      const norm = Math.min(255, (lum / bgLum) * 246);
      const val = Math.max(0, Math.min(255, Math.round((norm - 160) * gain + 178)));
      px[i] = val;
      px[i + 1] = val;
      px[i + 2] = val;
      px[i + 3] = 255;
    }
  } else {
    const gain = 1 + (strength / 100) * 0.75;
    for (let i = 0; i < px.length; i += 4) {
      for (let c = 0; c < 3; c++) {
        const bgCh = Math.max(56, bgData[i + c]);
        const norm = Math.min(255, (px[i + c] / bgCh) * 246);
        px[i + c] = Math.max(0, Math.min(255, Math.round((norm - 150) * gain + 168)));
      }
      px[i + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

export async function scanDocImageBlob(
  file: Blob,
  opts: {mode: ScanMode; strength: number; format: string; quality: number; corners?: PerspectiveCorners}
): Promise<Blob> {
  const decoded = await decodeImage(file, 2600);
  try {
    const canvas = renderScanDocToCanvas(decoded.bitmap, {
      mode: opts.mode,
      strength: opts.strength,
      corners: opts.corners,
    });
    return await canvasToBlob(canvas, opts.format, opts.quality);
  } finally {
    decoded.bitmap.close();
  }
}

/* ---------- 2. Social Media No-Crop Fit (SOCIAL_FIT) ---------- */

export type SocialAspect = '1:1' | '4:5' | '9:16' | '16:9';
export type SocialFillMode = 'blur' | 'color';

function getSocialCanvasDimensions(aspect: SocialAspect, baseLong = 1440): {width: number; height: number} {
  switch (aspect) {
    case '1:1':
      return {width: baseLong, height: baseLong};
    case '4:5':
      return {width: Math.round(baseLong * 0.8), height: baseLong};
    case '9:16':
      return {width: Math.round((baseLong * 9) / 16), height: baseLong};
    case '16:9':
      return {width: baseLong, height: Math.round((baseLong * 9) / 16)};
  }
}

export function renderSocialFitToCanvas(
  bitmap: ImageBitmap,
  opts: {aspect: SocialAspect; fillMode: SocialFillMode; color: string; targetLongEdge?: number}
): HTMLCanvasElement {
  const {width: outW, height: outH} = getSocialCanvasDimensions(opts.aspect, opts.targetLongEdge ?? 1440);
  const {canvas, ctx} = createCanvas(outW, outH, false);

  if (opts.fillMode === 'blur') {
    const coverScale = Math.max(outW / bitmap.width, outH / bitmap.height) * 1.12;
    const cw = bitmap.width * coverScale;
    const ch = bitmap.height * coverScale;
    ctx.save();
    ctx.filter = `blur(${Math.max(14, Math.round(outW * 0.026))}px) brightness(78%) saturate(118%)`;
    ctx.drawImage(bitmap, (outW - cw) / 2, (outH - ch) / 2, cw, ch);
    ctx.restore();
  } else {
    ctx.fillStyle = opts.color || '#101D31';
    ctx.fillRect(0, 0, outW, outH);
  }

  const fitScale = Math.min(outW / bitmap.width, outH / bitmap.height);
  const dw = Math.round(bitmap.width * fitScale);
  const dh = Math.round(bitmap.height * fitScale);
  const dx = Math.round((outW - dw) / 2);
  const dy = Math.round((outH - dh) / 2);

  if (opts.fillMode === 'blur' && (dw < outW - 4 || dh < outH - 4)) {
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
    ctx.shadowBlur = Math.max(18, Math.round(outW * 0.025));
    ctx.shadowOffsetY = Math.max(4, Math.round(outW * 0.006));
    ctx.drawImage(bitmap, dx, dy, dw, dh);
    ctx.restore();
  } else {
    ctx.drawImage(bitmap, dx, dy, dw, dh);
  }

  return canvas;
}

export async function socialFitImageBlob(
  file: Blob,
  opts: {aspect: SocialAspect; fillMode: SocialFillMode; color: string; format: string; quality: number}
): Promise<Blob> {
  const decoded = await decodeImage(file, 2400);
  try {
    const longest = Math.min(2160, Math.max(1080, Math.max(decoded.width, decoded.height)));
    const canvas = renderSocialFitToCanvas(decoded.bitmap, {
      aspect: opts.aspect,
      fillMode: opts.fillMode,
      color: opts.color,
      targetLongEdge: longest,
    });
    return await canvasToBlob(canvas, opts.format, opts.quality);
  } finally {
    decoded.bitmap.close();
  }
}

/* ---------- 3. Privacy Redact / Pixelate / Blur (REDACT) ---------- */

export type RedactStyle = 'pixelate' | 'blur' | 'black';

export interface RedactBox {
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0..1
  h: number; // 0..1
}

export function renderRedactToCanvas(
  bitmap: ImageBitmap,
  opts: {boxes: RedactBox[]; style: RedactStyle; strength: number},
  fillWhite = false
): HTMLCanvasElement {
  const W = bitmap.width;
  const H = bitmap.height;
  const {canvas, ctx} = createCanvas(W, H, fillWhite);
  ctx.drawImage(bitmap, 0, 0);

  const strength = Math.min(100, Math.max(10, opts.strength));

  for (const box of opts.boxes) {
    const rx = Math.max(0, Math.min(W - 1, Math.round(box.x * W)));
    const ry = Math.max(0, Math.min(H - 1, Math.round(box.y * H)));
    const rw = Math.max(2, Math.min(W - rx, Math.round(box.w * W)));
    const rh = Math.max(2, Math.min(H - ry, Math.round(box.h * H)));

    if (opts.style === 'black') {
      ctx.save();
      ctx.fillStyle = '#0B0F17';
      roundRectPath(ctx, rx, ry, rw, rh, Math.min(8, Math.min(rw, rh) * 0.15));
      ctx.fill();
      ctx.restore();
    } else if (opts.style === 'pixelate') {
      const blockPx = Math.max(6, Math.round((Math.min(W, H) * (0.008 + (strength / 100) * 0.032))));
      const tinyW = Math.max(1, Math.round(rw / blockPx));
      const tinyH = Math.max(1, Math.round(rh / blockPx));
      const {canvas: tiny, ctx: tCtx} = createCanvas(tinyW, tinyH, false);
      tCtx.drawImage(canvas, rx, ry, rw, rh, 0, 0, tinyW, tinyH);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(tiny, 0, 0, tinyW, tinyH, rx, ry, rw, rh);
      ctx.restore();
    } else {
      const blurRadius = Math.max(8, Math.round((Math.min(W, H) * (0.012 + (strength / 100) * 0.04))));
      ctx.save();
      ctx.beginPath();
      ctx.rect(rx, ry, rw, rh);
      ctx.clip();
      ctx.filter = `blur(${blurRadius}px)`;
      // Draw slightly expanded source to avoid edge bleed
      ctx.drawImage(canvas, rx, ry, rw, rh, rx - 4, ry - 4, rw + 8, rh + 8);
      ctx.restore();
    }
  }

  return canvas;
}

export async function redactImageBlob(
  file: Blob,
  opts: {boxes: RedactBox[]; style: RedactStyle; strength: number; format: string; quality: number}
): Promise<Blob> {
  const decoded = await decodeImage(file, 3200);
  try {
    const canvas = renderRedactToCanvas(decoded.bitmap, opts, needsWhiteBackdrop(opts.format));
    return await canvasToBlob(canvas, opts.format, opts.quality);
  } finally {
    decoded.bitmap.close();
  }
}

/* ---------- 4. Grid & Carousel Splitter (IMAGE_GRID_SPLIT) ---------- */

export async function splitImageGridBlobs(
  file: Blob,
  baseName: string,
  cols: number,
  rows: number,
  format: string,
  quality: number,
  onProgress?: (ratio: number, step: string) => void
): Promise<Array<{name: string; blob: Blob}>> {
  const fmt = normalizeImageFormat(format);
  const c = Math.min(6, Math.max(1, Math.round(cols)));
  const r = Math.min(6, Math.max(1, Math.round(rows)));
  const decoded = await decodeImage(file, 3600);
  const outputs: Array<{name: string; blob: Blob}> = [];

  try {
    const tileW = Math.max(1, Math.floor(decoded.width / c));
    const tileH = Math.max(1, Math.floor(decoded.height / r));
    const total = c * r;
    let index = 0;

    for (let row = 0; row < r; row++) {
      for (let col = 0; col < c; col++) {
        index++;
        onProgress?.((index - 1) / total, `${index} / ${total}`);
        const sx = col * tileW;
        const sy = row * tileH;
        const {canvas, ctx} = createCanvas(tileW, tileH, needsWhiteBackdrop(fmt));
        ctx.drawImage(decoded.bitmap, sx, sy, tileW, tileH, 0, 0, tileW, tileH);
        const blob = await canvasToBlob(canvas, fmt, quality);
        outputs.push({
          name: `${baseName}-grid-${String(index).padStart(2, '0')}.${fmt}`,
          blob,
        });
      }
    }
  } finally {
    decoded.bitmap.close();
  }
  return outputs;
}

/* ---------- 5. ID / Passport Photo Print Sheet (PASSPORT_GRID) ---------- */

export function renderPassportGridToCanvas(
  bitmap: ImageBitmap,
  opts: {paper: '10x15' | 'a4'; count: 4 | 8 | 9; targetScale?: number}
): HTMLCanvasElement {
  const s = opts.targetScale ?? 1;
  // 10x15 cm landscape at 300 DPI = 1772 x 1181; A4 portrait at ~250 DPI = 2067 x 2923
  const sheetW = Math.round((opts.paper === 'a4' ? 2067 : 1772) * s);
  const sheetH = Math.round((opts.paper === 'a4' ? 2923 : 1181) * s);
  const {canvas, ctx} = createCanvas(sheetW, sheetH, true);

  const cols = opts.count === 4 ? 2 : opts.count === 8 ? 4 : 3;
  const rows = opts.count === 4 ? 2 : opts.count === 8 ? 2 : 3;

  // Standard 35x45mm biometric aspect ratio
  const photoAspect = 35 / 45;
  const margin = Math.round(Math.min(sheetW, sheetH) * 0.055);
  const gap = Math.round(Math.min(sheetW, sheetH) * 0.025);
  const availW = sheetW - margin * 2 - gap * (cols - 1);
  const availH = sheetH - margin * 2 - gap * (rows - 1);

  let cellW = Math.floor(availW / cols);
  let cellH = Math.floor(cellW / photoAspect);
  if (cellH * rows > availH) {
    cellH = Math.floor(availH / rows);
    cellW = Math.floor(cellH * photoAspect);
  }

  const gridW = cellW * cols + gap * (cols - 1);
  const gridH = cellH * rows + gap * (rows - 1);
  const startX = Math.round((sheetW - gridW) / 2);
  const startY = Math.round((sheetH - gridH) / 2);

  // Center-crop source image to 35:45
  const srcAspect = bitmap.width / Math.max(1, bitmap.height);
  let sx = 0;
  let sy = 0;
  let sw = bitmap.width;
  let sh = bitmap.height;
  if (srcAspect > photoAspect) {
    sw = Math.round(bitmap.height * photoAspect);
    sx = Math.round((bitmap.width - sw) / 2);
  } else {
    sh = Math.round(bitmap.width / photoAspect);
    sy = Math.round((bitmap.height - sh) / 2);
  }

  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = Math.max(1, Math.round(1.5 * s));

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = startX + c * (cellW + gap);
      const y = startY + r * (cellH + gap);
      ctx.drawImage(bitmap, sx, sy, sw, sh, x, y, cellW, cellH);
      ctx.strokeRect(x, y, cellW, cellH);
    }
  }

  return canvas;
}

export async function passportGridImageBlob(
  file: Blob,
  opts: {paper: '10x15' | 'a4'; count: 4 | 8 | 9; format: string; quality: number}
): Promise<Blob> {
  const decoded = await decodeImage(file, 2400);
  try {
    const canvas = renderPassportGridToCanvas(decoded.bitmap, {paper: opts.paper, count: opts.count});
    return await canvasToBlob(canvas, opts.format, opts.quality);
  } finally {
    decoded.bitmap.close();
  }
}

/* ---------- 6. Animated GIF Maker (GIF_MAKE & Convert -> GIF) ---------- */

export async function createAnimatedGifBlob(
  files: Blob[],
  opts: {fps: number; maxDim: number},
  onProgress?: (ratio: number, step: string) => void
): Promise<Blob> {
  if (files.length === 0) throw new Error('No images provided.');
  const targetMax = Math.min(1080, Math.max(160, opts.maxDim || 600));
  const decoded: DecodedImage[] = [];

  try {
    for (let i = 0; i < files.length; i++) {
      onProgress?.((i / files.length) * 0.5, `Kare ${i + 1} / ${files.length}`);
      decoded.push(await decodeImage(files[i], targetMax));
    }

    const baseW = decoded[0].width;
    const baseH = decoded[0].height;
    const frames: ImageData[] = [];

    for (let i = 0; i < decoded.length; i++) {
      const {canvas, ctx} = createCanvas(baseW, baseH, true);
      const bmp = decoded[i].bitmap;
      const scale = Math.min(baseW / bmp.width, baseH / bmp.height);
      const dw = Math.round(bmp.width * scale);
      const dh = Math.round(bmp.height * scale);
      ctx.drawImage(bmp, Math.round((baseW - dw) / 2), Math.round((baseH - dh) / 2), dw, dh);
      frames.push(ctx.getImageData(0, 0, baseW, baseH));
    }

    onProgress?.(0.75, 'GIF kodlanıyor…');
    const delayCs = Math.max(4, Math.round(100 / Math.max(0.5, opts.fps || 4)));
    return encodeGif89a(frames, delayCs, 0);
  } finally {
    decoded.forEach((d) => d.bitmap.close());
  }
}

/* ---------- 7. App & Web Favicon Pack ZIP (ICON_PACK) ---------- */

export async function generateIconPackZipBlob(
  file: Blob,
  baseName: string,
  onProgress?: (ratio: number, step: string) => void
): Promise<Blob> {
  const decoded = await decodeImage(file, 1024);
  try {
    const renderSquare = (size: number): HTMLCanvasElement => {
      const {canvas, ctx} = createCanvas(size, size, false);
      const scale = Math.max(size / decoded.width, size / decoded.height);
      const dw = decoded.width * scale;
      const dh = decoded.height * scale;
      ctx.drawImage(decoded.bitmap, (size - dw) / 2, (size - dh) / 2, dw, dh);
      return canvas;
    };

    onProgress?.(0.2, 'favicon.ico');
    const zip = new JSZip();
    const base512 = renderSquare(512);
    const icoBlob = await encodeMultiSizeIcoFromCanvas(base512, [16, 32, 48, 256]);
    zip.file('favicon.ico', icoBlob);

    const pngSizes: Array<{size: number; name: string}> = [
      {size: 16, name: 'favicon-16x16.png'},
      {size: 32, name: 'favicon-32x32.png'},
      {size: 180, name: 'apple-touch-icon.png'},
      {size: 192, name: 'icon-192x192.png'},
      {size: 512, name: 'icon-512x512.png'},
    ];

    for (let i = 0; i < pngSizes.length; i++) {
      onProgress?.(0.3 + (i / pngSizes.length) * 0.5, pngSizes[i].name);
      const sq = pngSizes[i].size === 512 ? base512 : renderSquare(pngSizes[i].size);
      const png = await canvasToBlob(sq, 'png', 100);
      zip.file(pngSizes[i].name, png);
    }

    const manifest = {
      name: baseName || 'App',
      short_name: baseName || 'App',
      icons: [
        {src: '/icon-192x192.png', sizes: '192x192', type: 'image/png'},
        {src: '/icon-512x512.png', sizes: '512x512', type: 'image/png'},
      ],
      display: 'standalone',
    };
    zip.file('site.webmanifest', JSON.stringify(manifest, null, 2));

    const htmlSnippet = [
      '<link rel="icon" href="/favicon.ico" sizes="any">',
      '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">',
      '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
      '<link rel="manifest" href="/site.webmanifest">',
    ].join('\n');
    zip.file('head-tags.html', htmlSnippet);

    onProgress?.(0.9, 'ZIP');
    return await zip.generateAsync({type: 'blob', compression: 'DEFLATE'});
  } finally {
    decoded.bitmap.close();
  }
}

/* ---------- Binary Encoders: Multi-Size ICO, Standalone SVG, GIF89a LZW, BMP24 ---------- */

async function encodeMultiSizeIcoFromCanvas(
  sourceCanvas: HTMLCanvasElement,
  sizes: number[] = [16, 32, 48, 256]
): Promise<Blob> {
  const pngBuffers: Array<{size: number; bytes: Uint8Array}> = [];
  const srcW = Math.max(1, sourceCanvas.width);
  const srcH = Math.max(1, sourceCanvas.height);
  for (const sz of sizes) {
    const {canvas, ctx} = createCanvas(sz, sz, false);
    const scale = Math.min(sz / srcW, sz / srcH);
    const dw = Math.max(1, Math.round(srcW * scale));
    const dh = Math.max(1, Math.round(srcH * scale));
    ctx.drawImage(sourceCanvas, (sz - dw) / 2, (sz - dh) / 2, dw, dh);
    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encode failed'))), 'image/png');
    });
    pngBuffers.push({size: sz, bytes: new Uint8Array(await pngBlob.arrayBuffer())});
  }

  const count = pngBuffers.length;
  const headerSize = 6 + count * 16;
  const totalSize = headerSize + pngBuffers.reduce((s, p) => s + p.bytes.length, 0);
  const out = new ArrayBuffer(totalSize);
  const view = new DataView(out);
  const outBytes = new Uint8Array(out);

  // ICONDIR header
  view.setUint16(0, 0, true); // Reserved
  view.setUint16(2, 1, true); // Type 1 = ICO
  view.setUint16(4, count, true);

  let dataOffset = headerSize;
  pngBuffers.forEach((entry, idx) => {
    const dirPos = 6 + idx * 16;
    const dimByte = entry.size >= 256 ? 0 : entry.size;
    view.setUint8(dirPos, dimByte);
    view.setUint8(dirPos + 1, dimByte);
    view.setUint8(dirPos + 2, 0); // Palette count
    view.setUint8(dirPos + 3, 0); // Reserved
    view.setUint16(dirPos + 4, 1, true); // Color planes
    view.setUint16(dirPos + 6, 32, true); // Bits per pixel
    view.setUint32(dirPos + 8, entry.bytes.length, true);
    view.setUint32(dirPos + 12, dataOffset, true);
    outBytes.set(entry.bytes, dataOffset);
    dataOffset += entry.bytes.length;
  });

  return new Blob([out], {type: 'image/x-icon'});
}

async function encodeSvgFromCanvas(canvas: HTMLCanvasElement): Promise<Blob> {
  const pngBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encode failed'))), 'image/png');
  });
  const bytes = new Uint8Array(await pngBlob.arrayBuffer());
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  const b64 = btoa(bin);
  const w = canvas.width;
  const h = canvas.height;
  const svg = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`,
    `  <image width="${w}" height="${h}" href="data:image/png;base64,${b64}" />`,
    '</svg>',
  ].join('\n');
  return new Blob([svg], {type: 'image/svg+xml'});
}

function buildGifGlobalPalette(): Uint8Array {
  // 216 web-safe 6x6x6 RGB cube + 40 fine grayscale steps = 256 colors
  const pal = new Uint8Array(256 * 3);
  let idx = 0;
  const levels = [0, 51, 102, 153, 204, 255];
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 6; g++) {
      for (let b = 0; b < 6; b++) {
        pal[idx * 3] = levels[r];
        pal[idx * 3 + 1] = levels[g];
        pal[idx * 3 + 2] = levels[b];
        idx++;
      }
    }
  }
  for (let i = 0; i < 40; i++) {
    const v = Math.round((i / 39) * 255);
    pal[idx * 3] = v;
    pal[idx * 3 + 1] = v;
    pal[idx * 3 + 2] = v;
    idx++;
  }
  return pal;
}

function quantizeFrameToPalette(frame: ImageData): Uint8Array {
  const {data, width, height} = frame;
  const total = width * height;
  const indices = new Uint8Array(total);
  for (let p = 0; p < total; p++) {
    const r = data[p * 4];
    const g = data[p * 4 + 1];
    const b = data[p * 4 + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    if (maxC - minC <= 10) {
      // Near-neutral -> map to 40-step grayscale ramp (indices 216..255) for ultra-smooth grays
      const lum = Math.round((0.299 * r + 0.587 * g + 0.114 * b) * (39 / 255));
      indices[p] = 216 + Math.min(39, Math.max(0, lum));
    } else {
      const ri = Math.round((r * 5) / 255);
      const gi = Math.round((g * 5) / 255);
      const bi = Math.round((b * 5) / 255);
      indices[p] = ri * 36 + gi * 6 + bi;
    }
  }
  return indices;
}

function lzwEncodeIndices(indices: Uint8Array): Uint8Array {
  const minCodeSize = 8;
  const clearCode = 1 << minCodeSize; // 256
  const eoiCode = clearCode + 1; // 257

  const bytes: number[] = [minCodeSize];
  let subBlock: number[] = [];
  let bitBuffer = 0;
  let bitCount = 0;

  const flushSubBlock = () => {
    if (subBlock.length > 0) {
      bytes.push(subBlock.length, ...subBlock);
      subBlock = [];
    }
  };

  const writeCode = (code: number, size: number) => {
    bitBuffer |= code << bitCount;
    bitCount += size;
    while (bitCount >= 8) {
      subBlock.push(bitBuffer & 0xff);
      if (subBlock.length === 255) flushSubBlock();
      bitBuffer >>>= 8;
      bitCount -= 8;
    }
  };

  // Flat typed-array trie (4096 states * 256 children) -> O(1) lookup, zero string allocation
  const table = new Int16Array(4096 * 256);
  table.fill(-1);
  let nextCode = eoiCode + 1;
  let codeSize = minCodeSize + 1;

  writeCode(clearCode, codeSize);
  if (indices.length === 0) {
    writeCode(eoiCode, codeSize);
  } else {
    let prefix = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const k = indices[i];
      const key = (prefix << 8) | k;
      const hit = table[key];
      if (hit !== -1) {
        prefix = hit;
      } else {
        writeCode(prefix, codeSize);
        if (nextCode < 4096) {
          table[key] = nextCode;
          if (nextCode === 1 << codeSize && codeSize < 12) {
            codeSize++;
          }
          nextCode++;
        } else {
          writeCode(clearCode, codeSize);
          table.fill(-1);
          nextCode = eoiCode + 1;
          codeSize = minCodeSize + 1;
        }
        prefix = k;
      }
    }
    writeCode(prefix, codeSize);
    writeCode(eoiCode, codeSize);
  }

  if (bitCount > 0) {
    subBlock.push(bitBuffer & 0xff);
  }
  flushSubBlock();
  bytes.push(0x00); // Block terminator
  return new Uint8Array(bytes);
}

export function encodeGif89a(frames: ImageData[], delayCs = 20, loop = 0): Blob {
  if (frames.length === 0) throw new Error('No GIF frames');
  const width = frames[0].width;
  const height = frames[0].height;
  const palette = buildGifGlobalPalette();
  const chunks: Uint8Array[] = [];

  // Header + Logical Screen Descriptor (Global Color Table flag = 1, 256 colors -> 0xF7)
  const header = new Uint8Array(13);
  header.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61], 0); // "GIF89a"
  header[6] = width & 0xff;
  header[7] = (width >> 8) & 0xff;
  header[8] = height & 0xff;
  header[9] = (height >> 8) & 0xff;
  header[10] = 0xf7;
  header[11] = 0;
  header[12] = 0;
  chunks.push(header, palette);

  if (frames.length > 1) {
    // NETSCAPE2.0 looping application extension
    chunks.push(
      new Uint8Array([
        0x21, 0xff, 0x0b,
        0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30,
        0x03, 0x01,
        loop & 0xff,
        (loop >> 8) & 0xff,
        0x00,
      ])
    );
  }

  for (const frame of frames) {
    // Graphic Control Extension + Image Descriptor
    const gceAndDesc = new Uint8Array([
      0x21, 0xf9, 0x04, 0x04,
      delayCs & 0xff,
      (delayCs >> 8) & 0xff,
      0x00, 0x00,
      0x2c,
      0x00, 0x00, 0x00, 0x00,
      width & 0xff, (width >> 8) & 0xff,
      height & 0xff, (height >> 8) & 0xff,
      0x00,
    ]);
    const indices = quantizeFrameToPalette(frame);
    const lzw = lzwEncodeIndices(indices);
    chunks.push(gceAndDesc, lzw);
  }

  chunks.push(new Uint8Array([0x3b])); // Trailer
  return new Blob(chunks as BlobPart[], {type: 'image/gif'});
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function encodeBmp24(canvas: HTMLCanvasElement): Blob {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  const {width, height} = canvas;
  const imgData = ctx.getImageData(0, 0, width, height).data;
  const rowSize = (width * 3 + 3) & ~3;
  const pixelDataSize = rowSize * height;
  const fileSize = 54 + pixelDataSize;
  const buffer = new ArrayBuffer(fileSize);
  const view = new DataView(buffer);

  // BITMAPFILEHEADER
  view.setUint8(0, 0x42);
  view.setUint8(1, 0x4d);
  view.setUint32(2, fileSize, true);
  view.setUint32(10, 54, true);

  // BITMAPINFOHEADER
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, 24, true);
  view.setUint32(34, pixelDataSize, true);
  view.setInt32(38, 2835, true);
  view.setInt32(42, 2835, true);

  const bytes = new Uint8Array(buffer);
  for (let y = 0; y < height; y++) {
    const srcRow = (height - 1 - y) * width * 4;
    const dstRow = 54 + y * rowSize;
    for (let x = 0; x < width; x++) {
      const si = srcRow + x * 4;
      const di = dstRow + x * 3;
      bytes[di] = imgData[si + 2];
      bytes[di + 1] = imgData[si + 1];
      bytes[di + 2] = imgData[si];
    }
  }
  return new Blob([buffer], {type: 'image/bmp'});
}

function pngCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let b = 0; b < 8; b++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function injectPngPhysChunk(pngBytes: Uint8Array, dpi: number): Uint8Array {
  const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (pngBytes.length < 33 || PNG_SIG.some((b, i) => pngBytes[i] !== b)) {
    return pngBytes;
  }
  const ppm = Math.max(1, Math.round(dpi / 0.0254));
  const chunk = new Uint8Array(4 + 4 + 9 + 4);
  const cv = new DataView(chunk.buffer);
  cv.setUint32(0, 9, false);
  chunk[4] = 0x70; // 'p'
  chunk[5] = 0x48; // 'H'
  chunk[6] = 0x59; // 'Y'
  chunk[7] = 0x73; // 's'
  cv.setUint32(8, ppm, false);
  cv.setUint32(12, ppm, false);
  chunk[16] = 1; // unit = meter
  const crc = pngCrc32(chunk.subarray(4, 17));
  cv.setUint32(17, crc, false);

  const chunks: Uint8Array[] = [pngBytes.subarray(0, 8)];
  let pos = 8;
  let inserted = false;
  while (pos + 12 <= pngBytes.length) {
    const dv = new DataView(pngBytes.buffer, pngBytes.byteOffset + pos, 8);
    const len = dv.getUint32(0, false);
    const totalLen = 12 + len;
    if (pos + totalLen > pngBytes.length) break;
    const type = String.fromCharCode(
      pngBytes[pos + 4],
      pngBytes[pos + 5],
      pngBytes[pos + 6],
      pngBytes[pos + 7]
    );
    if (type === 'pHYs') {
      if (!inserted) {
        chunks.push(chunk);
        inserted = true;
      }
    } else {
      chunks.push(pngBytes.subarray(pos, pos + totalLen));
      if (type === 'IHDR' && !inserted) {
        chunks.push(chunk);
        inserted = true;
      }
    }
    pos += totalLen;
  }
  if (pos < pngBytes.length) {
    chunks.push(pngBytes.subarray(pos));
  }
  const totalOut = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(totalOut);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

export function injectJpegJfifDpi(jpegBytes: Uint8Array, dpi: number): Uint8Array {
  if (jpegBytes.length < 4 || jpegBytes[0] !== 0xff || jpegBytes[1] !== 0xd8) {
    return jpegBytes;
  }
  const clampedDpi = Math.max(1, Math.min(65535, Math.round(dpi)));
  // Check if APP0 JFIF already exists right after SOI
  if (
    jpegBytes.length >= 20 &&
    jpegBytes[2] === 0xff &&
    jpegBytes[3] === 0xe0 &&
    jpegBytes[6] === 0x4a && // J
    jpegBytes[7] === 0x46 && // F
    jpegBytes[8] === 0x49 && // I
    jpegBytes[9] === 0x46 && // F
    jpegBytes[10] === 0x00
  ) {
    const out = jpegBytes.slice();
    out[13] = 1; // units = dots per inch
    out[14] = (clampedDpi >> 8) & 0xff;
    out[15] = clampedDpi & 0xff;
    out[16] = (clampedDpi >> 8) & 0xff;
    out[17] = clampedDpi & 0xff;
    return out;
  }

  // Insert 18-byte JFIF APP0 segment immediately after SOI (0xFF 0xD8)
  const app0 = new Uint8Array([
    0xff, 0xe0, 0x00, 0x10,
    0x4a, 0x46, 0x49, 0x46, 0x00,
    0x01, 0x01,
    0x01,
    (clampedDpi >> 8) & 0xff, clampedDpi & 0xff,
    (clampedDpi >> 8) & 0xff, clampedDpi & 0xff,
    0x00, 0x00,
  ]);
  const out = new Uint8Array(jpegBytes.length + app0.length);
  out.set(jpegBytes.subarray(0, 2), 0);
  out.set(app0, 2);
  out.set(jpegBytes.subarray(2), 2 + app0.length);
  return out;
}

export async function readImageDpiFromBlob(blob: Blob): Promise<number | null> {
  try {
    const head = new Uint8Array(await blob.slice(0, 65536).arrayBuffer());
    // PNG pHYs
    if (head.length >= 33 && head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) {
      let pos = 8;
      while (pos + 12 <= head.length) {
        const dv = new DataView(head.buffer, head.byteOffset + pos, 8);
        const len = dv.getUint32(0, false);
        const totalLen = 12 + len;
        if (pos + totalLen > head.length) break;
        if (head[pos + 4] === 0x70 && head[pos + 5] === 0x48 && head[pos + 6] === 0x59 && head[pos + 7] === 0x73 && len >= 9) {
          const pDv = new DataView(head.buffer, head.byteOffset + pos + 8, 9);
          const ppuX = pDv.getUint32(0, false);
          const unit = head[pos + 16];
          if (unit === 1 && ppuX > 0) return Math.round(ppuX * 0.0254);
        }
        pos += totalLen;
      }
      return null;
    }
    // JPEG JFIF APP0
    if (head.length >= 20 && head[0] === 0xff && head[1] === 0xd8) {
      let pos = 2;
      while (pos + 4 <= head.length && head[pos] === 0xff) {
        const marker = head[pos + 1];
        if (marker === 0xda || marker === 0xd9) break;
        const segLen = (head[pos + 2] << 8) | head[pos + 3];
        if (marker === 0xe0 && pos + 18 <= head.length && head[pos + 4] === 0x4a && head[pos + 5] === 0x46) {
          const unit = head[pos + 11];
          const xDens = (head[pos + 12] << 8) | head[pos + 13];
          if (unit === 1 && xDens > 0) return xDens;
          if (unit === 2 && xDens > 0) return Math.round(xDens * 2.54);
        }
        if (segLen < 2) break;
        pos += 2 + segLen;
      }
    }
  } catch {
    // ignore header parse errors
  }
  return null;
}

export async function convertImageDpiBlob(
  file: Blob,
  ext: string,
  opts: {
    targetDpi: number;
    mode: 'metadata' | 'resample';
    sourceDpi?: number;
    format: 'jpg' | 'png';
    quality?: number;
  }
): Promise<{blob: Blob; width: number; height: number; format: 'jpg' | 'png'; dpi: number}> {
  const targetDpi = Math.max(50, Math.min(1200, Math.round(opts.targetDpi || 300)));
  const normExt = normalizeImageFormat(ext);
  const outFmt: 'jpg' | 'png' = opts.format === 'png' ? 'png' : 'jpg';
  const quality = opts.quality ?? 94;

  // Fast lossless metadata-only path when input is already JPG or PNG matching outFmt
  if (opts.mode === 'metadata' && normExt === outFmt && (outFmt === 'jpg' || outFmt === 'png')) {
    const raw = new Uint8Array(await file.arrayBuffer());
    const patched = outFmt === 'png' ? injectPngPhysChunk(raw, targetDpi) : injectJpegJfifDpi(raw, targetDpi);
    const outBlob = new Blob([patched.slice()], {type: outFmt === 'png' ? 'image/png' : 'image/jpeg'});
    const dec = await decodeImage(file, 4096);
    const w = dec.width;
    const h = dec.height;
    dec.bitmap.close();
    return {blob: outBlob, width: w, height: h, format: outFmt, dpi: targetDpi};
  }

  const decoded = await decodeImage(file, 4096);
  let tempCanvas: HTMLCanvasElement | null = null;
  try {
    let outW = decoded.width;
    let outH = decoded.height;
    if (opts.mode === 'resample') {
      const srcDpi = Math.max(50, Math.min(1200, Math.round(opts.sourceDpi || 72)));
      const factor = targetDpi / srcDpi;
      const maxEdge = SAFE_MAX_IMAGE_DIM;
      const rawW = Math.max(1, Math.round(decoded.width * factor));
      const rawH = Math.max(1, Math.round(decoded.height * factor));
      const clampScale = Math.max(rawW, rawH) > maxEdge ? maxEdge / Math.max(rawW, rawH) : 1;
      outW = Math.max(1, Math.round(rawW * clampScale));
      outH = Math.max(1, Math.round(rawH * clampScale));
    }

    const {canvas, ctx} = createCanvas(outW, outH, needsWhiteBackdrop(outFmt));
    tempCanvas = canvas;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(decoded.bitmap, 0, 0, outW, outH);
    const encoded = await canvasToBlob(canvas, outFmt, quality);
    const raw = new Uint8Array(await encoded.arrayBuffer());
    const patched = outFmt === 'png' ? injectPngPhysChunk(raw, targetDpi) : injectJpegJfifDpi(raw, targetDpi);
    const outBlob = new Blob([patched.slice()], {type: outFmt === 'png' ? 'image/png' : 'image/jpeg'});
    return {blob: outBlob, width: outW, height: outH, format: outFmt, dpi: targetDpi};
  } finally {
    if (tempCanvas) {
      tempCanvas.width = 0;
      tempCanvas.height = 0;
    }
    decoded.bitmap.close();
  }
}

export type StitchDirection = 'vertical' | 'horizontal';

const MAX_STITCH_CANVAS_DIM = 8192;
const MAX_STITCH_CANVAS_PIXELS = 48_000_000;

export async function stitchImagesBlob(
  files: Blob[],
  direction: StitchDirection = 'vertical',
  gapPx = 0,
  bgHex = '#000000',
  format = 'png',
  quality = 92,
  onProgress?: (ratio: number) => void
): Promise<Blob> {
  if (!files || files.length === 0) {
    throw new Error('At least one image is required to stitch.');
  }
  const safeGap = Math.max(0, Math.min(128, Math.round(Number.isFinite(gapPx) ? gapPx : 0)));
  const safeBg = typeof bgHex === 'string' && bgHex.trim() ? bgHex.trim() : '#000000';
  const outFmt = normalizeImageFormat(format);

  const decoded: DecodedImage[] = [];
  let outCanvas: HTMLCanvasElement | null = null;
  try {
    for (let i = 0; i < files.length; i++) {
      onProgress?.((i / files.length) * 0.65);
      decoded.push(await decodeImage(files[i], 4096));
    }

    onProgress?.(0.75);
    const totalGap = safeGap * Math.max(0, decoded.length - 1);

    if (direction === 'horizontal') {
      let targetH = Math.min(MAX_STITCH_CANVAS_DIM, Math.max(...decoded.map((d) => d.height)));
      let widths = decoded.map((d) => Math.max(1, Math.round((d.width * targetH) / Math.max(1, d.height))));
      let totalW = widths.reduce((sum, w) => sum + w, 0) + totalGap;
      let effGap = safeGap;

      let scale = 1;
      if (totalW > MAX_STITCH_CANVAS_DIM) {
        scale = Math.min(scale, MAX_STITCH_CANVAS_DIM / totalW);
      }
      if (totalW * targetH * scale * scale > MAX_STITCH_CANVAS_PIXELS) {
        scale = Math.min(scale, Math.sqrt(MAX_STITCH_CANVAS_PIXELS / Math.max(1, totalW * targetH)));
      }
      if (scale < 1) {
        targetH = Math.max(1, Math.floor(targetH * scale));
        effGap = Math.max(0, Math.round(safeGap * scale));
        widths = decoded.map((d) => Math.max(1, Math.round((d.width * targetH) / Math.max(1, d.height))));
        totalW = Math.min(
          MAX_STITCH_CANVAS_DIM,
          widths.reduce((sum, w) => sum + w, 0) + effGap * Math.max(0, decoded.length - 1)
        );
      }

      const {canvas, ctx} = createCanvas(totalW, targetH, false);
      outCanvas = canvas;
      ctx.fillStyle = safeBg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      let cursorX = 0;
      for (let i = 0; i < decoded.length; i++) {
        const w = widths[i];
        ctx.drawImage(decoded[i].bitmap, cursorX, 0, w, targetH);
        cursorX += w + effGap;
      }
      onProgress?.(0.9);
      return await canvasToBlob(canvas, outFmt, quality);
    }

    // Vertical stitching (default)
    let targetW = Math.min(MAX_STITCH_CANVAS_DIM, Math.max(...decoded.map((d) => d.width)));
    let heights = decoded.map((d) => Math.max(1, Math.round((d.height * targetW) / Math.max(1, d.width))));
    let totalH = heights.reduce((sum, h) => sum + h, 0) + totalGap;
    let effGap = safeGap;

    let scale = 1;
    if (totalH > MAX_STITCH_CANVAS_DIM) {
      scale = Math.min(scale, MAX_STITCH_CANVAS_DIM / totalH);
    }
    if (targetW * totalH * scale * scale > MAX_STITCH_CANVAS_PIXELS) {
      scale = Math.min(scale, Math.sqrt(MAX_STITCH_CANVAS_PIXELS / Math.max(1, targetW * totalH)));
    }
    if (scale < 1) {
      targetW = Math.max(1, Math.floor(targetW * scale));
      effGap = Math.max(0, Math.round(safeGap * scale));
      heights = decoded.map((d) => Math.max(1, Math.round((d.height * targetW) / Math.max(1, d.width))));
      totalH = Math.min(
        MAX_STITCH_CANVAS_DIM,
        heights.reduce((sum, h) => sum + h, 0) + effGap * Math.max(0, decoded.length - 1)
      );
    }

    const {canvas, ctx} = createCanvas(targetW, totalH, false);
    outCanvas = canvas;
    ctx.fillStyle = safeBg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    let cursorY = 0;
    for (let i = 0; i < decoded.length; i++) {
      const h = heights[i];
      ctx.drawImage(decoded[i].bitmap, 0, cursorY, targetW, h);
      cursorY += h + effGap;
    }
    onProgress?.(0.9);
    return await canvasToBlob(canvas, outFmt, quality);
  } finally {
    if (outCanvas) {
      outCanvas.width = 0;
      outCanvas.height = 0;
    }
    decoded.forEach((d) => d.bitmap.close());
  }
}

/* ---------- [V-04] Device Mockup Frame (Phone / Browser) & EXIF Camera Strip Card ---------- */

export type MockupFrameStyle = 'classic' | 'phone' | 'browser' | 'exif_strip';
export type MockupBgPreset = 'midnight' | 'sunset' | 'emerald' | 'slate';

export interface MockupFrameOptions {
  style: 'phone' | 'browser' | 'exif_strip';
  bgPreset?: MockupBgPreset;
  exifSummary?: string;
  format?: string;
  quality?: number;
  darkStrip?: boolean;
}

const MOCKUP_BG_GRADIENTS: Record<MockupBgPreset, [string, string, string]> = {
  midnight: ['#0f172a', '#1e293b', '#312e81'],
  sunset: ['#7c2d12', '#be185d', '#f59e0b'],
  emerald: ['#064e3b', '#0f766e', '#10b981'],
  slate: ['#1e293b', '#475569', '#94a3b8'],
};

function drawMockupBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  preset: MockupBgPreset = 'midnight'
): void {
  const [c0, c1, c2] = MOCKUP_BG_GRADIENTS[preset] ?? MOCKUP_BG_GRADIENTS.midnight;
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, c0);
  grad.addColorStop(0.55, c1);
  grad.addColorStop(1, c2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
}

export function renderMockupToCanvas(
  bitmap: ImageBitmap,
  options: MockupFrameOptions
): HTMLCanvasElement {
  const imgW = Math.max(1, bitmap.width);
  const imgH = Math.max(1, bitmap.height);
  const preset: MockupBgPreset = options.bgPreset ?? 'midnight';

  if (options.style === 'exif_strip') {
    const pad = Math.max(18, Math.round(Math.min(imgW, imgH) * 0.035));
    const stripH = Math.max(68, Math.round(imgH * 0.14));
    const outW = imgW + pad * 2;
    const outH = imgH + pad + stripH;
    const {canvas, ctx} = createCanvas(outW, outH, false);

    const isDark = Boolean(options.darkStrip);
    ctx.fillStyle = isDark ? '#0f172a' : '#ffffff';
    ctx.fillRect(0, 0, outW, outH);

    // Subtle photo frame border
    const imgX = pad;
    const imgY = pad;
    ctx.drawImage(bitmap, imgX, imgY, imgW, imgH);

    // Bottom EXIF / camera info strip
    const textCenterY = imgY + imgH + stripH / 2;
    const rawSummary = (options.exifSummary || '').trim();
    const fallbackMeta = `${imgW} × ${imgH} px`;
    const primaryLine = rawSummary || fallbackMeta;
    const fontSize = Math.max(16, Math.min(44, Math.round(stripH * 0.31)));

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isDark ? '#f8fafc' : '#0f172a';
    ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.fillText(primaryLine, outW / 2, rawSummary ? textCenterY - fontSize * 0.42 : textCenterY, outW - pad * 2);

    if (rawSummary) {
      const subSize = Math.max(12, Math.round(fontSize * 0.68));
      ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
      ctx.font = `600 ${subSize}px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif`;
      ctx.fillText(fallbackMeta, outW / 2, textCenterY + fontSize * 0.56, outW - pad * 2);
    }

    return canvas;
  }

  if (options.style === 'browser') {
    const pad = Math.max(28, Math.round(Math.min(imgW, imgH) * 0.08));
    const chromeH = Math.max(38, Math.round(imgW * 0.055));
    const winW = imgW;
    const winH = imgH + chromeH;
    const outW = winW + pad * 2;
    const outH = winH + pad * 2;
    const radius = Math.max(12, Math.round(Math.min(winW, winH) * 0.028));

    const {canvas, ctx} = createCanvas(outW, outH, false);
    drawMockupBackdrop(ctx, outW, outH, preset);

    // Drop shadow behind browser window
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
    ctx.shadowBlur = Math.max(22, Math.round(pad * 0.72));
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = Math.max(10, Math.round(pad * 0.28));
    ctx.fillStyle = '#0f172a';
    roundRectPath(ctx, pad, pad, winW, winH, radius);
    ctx.fill();
    ctx.restore();

    // Clip browser window
    ctx.save();
    roundRectPath(ctx, pad, pad, winW, winH, radius);
    ctx.clip();

    // Top browser bar
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(pad, pad, winW, chromeH);

    // Traffic light dots
    const dotR = Math.max(4.5, Math.round(chromeH * 0.14));
    const dotY = pad + chromeH / 2;
    const dotStart = pad + Math.round(chromeH * 0.55);
    const dotGap = Math.round(dotR * 3.1);
    const dots = ['#ef4444', '#f59e0b', '#22c55e'];
    dots.forEach((color, idx) => {
      ctx.beginPath();
      ctx.fillStyle = color;
      ctx.arc(dotStart + idx * dotGap, dotY, dotR, 0, Math.PI * 2);
      ctx.fill();
    });

    // Subtle URL pill
    const pillW = Math.max(80, Math.round(winW * 0.46));
    const pillH = Math.max(16, Math.round(chromeH * 0.5));
    const pillX = pad + (winW - pillW) / 2;
    const pillY = pad + (chromeH - pillH) / 2;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
    roundRectPath(ctx, pillX, pillY, pillW, pillH, pillH / 2);
    ctx.fill();

    // Main image inside browser content area
    ctx.drawImage(bitmap, pad, pad + chromeH, imgW, imgH);
    ctx.restore();

    // Subtle rim border
    ctx.save();
    roundRectPath(ctx, pad, pad, winW, winH, radius);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = Math.max(1.5, Math.round(winW * 0.002));
    ctx.stroke();
    ctx.restore();

    return canvas;
  }

  // Phone mockup style
  const bezel = Math.max(14, Math.round(Math.min(imgW, imgH) * 0.045));
  const pad = Math.max(28, Math.round(Math.min(imgW, imgH) * 0.095));
  const deviceW = imgW + bezel * 2;
  const deviceH = imgH + bezel * 2;
  const outW = deviceW + pad * 2;
  const outH = deviceH + pad * 2;
  const outerR = Math.max(24, Math.round(Math.min(deviceW, deviceH) * 0.095));
  const innerR = Math.max(14, outerR - Math.round(bezel * 0.65));

  const {canvas, ctx} = createCanvas(outW, outH, false);
  drawMockupBackdrop(ctx, outW, outH, preset);

  // Drop shadow behind phone chassis
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.48)';
  ctx.shadowBlur = Math.max(24, Math.round(pad * 0.78));
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = Math.max(12, Math.round(pad * 0.3));
  ctx.fillStyle = '#0b1120';
  roundRectPath(ctx, pad, pad, deviceW, deviceH, outerR);
  ctx.fill();
  ctx.restore();

  // Metallic rim highlight
  ctx.save();
  roundRectPath(ctx, pad, pad, deviceW, deviceH, outerR);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = Math.max(2, Math.round(bezel * 0.14));
  ctx.stroke();
  ctx.restore();

  // Inner screen clip + image
  const sx = pad + bezel;
  const sy = pad + bezel;
  ctx.save();
  roundRectPath(ctx, sx, sy, imgW, imgH, innerR);
  ctx.clip();
  ctx.drawImage(bitmap, sx, sy, imgW, imgH);

  // Subtle dynamic-island pill notch at top center
  const notchW = Math.max(44, Math.round(imgW * 0.24));
  const notchH = Math.max(12, Math.round(Math.min(imgW, imgH) * 0.042));
  const notchX = sx + (imgW - notchW) / 2;
  const notchY = sy + Math.max(6, Math.round(bezel * 0.45));
  ctx.fillStyle = '#020617';
  roundRectPath(ctx, notchX, notchY, notchW, notchH, notchH / 2);
  ctx.fill();
  ctx.restore();

  return canvas;
}

export async function renderMockupFrameToBlob(
  file: Blob,
  options: MockupFrameOptions
): Promise<Blob> {
  const decoded = await decodeImage(file, 3200);
  let canvas: HTMLCanvasElement | null = null;
  try {
    canvas = renderMockupToCanvas(decoded.bitmap, options);
    const fmt = options.format ? normalizeImageFormat(options.format) : 'png';
    return await canvasToBlob(canvas, fmt, options.quality ?? 92);
  } finally {
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
    decoded.bitmap.close();
  }
}

/* ---------- [V-06] OCR Pre-Processing (Adaptive Otsu Threshold) ---------- */

export function applyAdaptiveOcrPreprocess(
  canvas: HTMLCanvasElement,
  options?: {contrastBoost?: boolean; grayscale?: boolean}
): {canvas: HTMLCanvasElement; threshold: number} {
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  if (!ctx) return {canvas, threshold: 128};

  const w = canvas.width;
  const h = canvas.height;
  const total = w * h;
  if (total === 0) return {canvas, threshold: 128};

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const gray = new Uint8Array(total);
  const hist = new Uint32Array(256);

  let minLum = 255;
  let maxLum = 0;
  for (let i = 0; i < total; i++) {
    const o = i * 4;
    const lum = Math.round(d[o] * 0.299 + d[o + 1] * 0.587 + d[o + 2] * 0.114);
    gray[i] = lum;
    if (lum < minLum) minLum = lum;
    if (lum > maxLum) maxLum = lum;
  }

  const contrastBoost = options?.contrastBoost !== false;
  const span = maxLum - minLum;
  if (contrastBoost && span > 8 && span < 245) {
    const scale = 255 / span;
    for (let i = 0; i < total; i++) {
      const stretched = Math.max(0, Math.min(255, Math.round((gray[i] - minLum) * scale)));
      gray[i] = stretched;
      hist[stretched] += 1;
    }
  } else {
    for (let i = 0; i < total; i++) {
      hist[gray[i]] += 1;
    }
  }

  // Otsu's method for optimal binarization threshold
  let sumAll = 0;
  for (let t = 0; t < 256; t++) {
    sumAll += t * hist[t];
  }

  let sumB = 0;
  let weightB = 0;
  let maxVariance = -1;
  let threshold = 128;

  for (let t = 0; t < 256; t++) {
    weightB += hist[t];
    if (weightB === 0) continue;
    const weightF = total - weightB;
    if (weightF === 0) break;

    sumB += t * hist[t];
    const meanB = sumB / weightB;
    const meanF = (sumAll - sumB) / weightF;
    const diff = meanB - meanF;
    const variance = weightB * weightF * diff * diff;
    if (variance > maxVariance) {
      maxVariance = variance;
      threshold = t;
    }
  }

  const binarize = !options?.grayscale;
  for (let i = 0; i < total; i++) {
    const v = binarize ? (gray[i] >= threshold ? 255 : 0) : gray[i];
    const o = i * 4;
    d[o] = v;
    d[o + 1] = v;
    d[o + 2] = v;
    d[o + 3] = 255;
  }

  ctx.putImageData(imgData, 0, 0);
  return {canvas, threshold};
}

export async function preprocessImageForOcr(file: Blob): Promise<HTMLCanvasElement> {
  const decoded = await decodeImage(file, 2600);
  try {
    const {canvas, ctx} = createCanvas(decoded.width, decoded.height, true);
    ctx.drawImage(decoded.bitmap, 0, 0);
    applyAdaptiveOcrPreprocess(canvas, {contrastBoost: true, grayscale: false});
    return canvas;
  } finally {
    decoded.bitmap.close();
  }
}
