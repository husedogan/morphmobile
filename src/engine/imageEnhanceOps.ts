// [AI-04, AI-05, AI-06] Offline Local Image Processing (Zero AI model download):
// - AI-06: Auto Color / Exposure / Gray-World White Balance + Percentile Histogram Stretch
// - AI-04: Offline Clone Stamp & Weighted-Border Healing Diffusion
// - AI-05: 2x Multi-Step Upscale + Unsharp Mask with 4096px safety cap

export interface ImageBufferRGBA {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface AutoEnhanceOptions {
  strength?: number; // 0..1 (default 0.75)
  whiteBalance?: boolean; // default true
  contrastBoost?: number; // 0..1 (default 0.2)
}

export interface AutoEnhanceResult {
  buffer: ImageBufferRGBA;
  lowClip: number;
  highClip: number;
  wbGains: [number, number, number];
}

function clampByte(v: number): number {
  return v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
}

/**
 * [AI-06] Local AI-free 1-tap auto color & exposure optimization:
 * Computes 1st/99th percentile luminance stretch + damped Gray-World white balance + gentle S-curve.
 */
export function applyLocalAutoEnhance(
  input: ImageBufferRGBA,
  options?: AutoEnhanceOptions
): AutoEnhanceResult {
  const strength = Math.max(0, Math.min(1, options?.strength ?? 0.75));
  const doWb = options?.whiteBalance ?? true;
  const contrastBoost = Math.max(0, Math.min(1, options?.contrastBoost ?? 0.2));

  const {width, height, data} = input;
  const totalPixels = Math.max(1, width * height);
  const hist = new Uint32Array(256);

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    sumR += r;
    sumG += g;
    sumB += b;
    const luma = clampByte(0.299 * r + 0.587 * g + 0.114 * b);
    hist[luma] += 1;
  }

  const lowTarget = Math.floor(totalPixels * 0.01);
  const highTarget = Math.floor(totalPixels * 0.99);
  let acc = 0;
  let lowClip = 0;
  let highClip = 255;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= lowTarget) {
      lowClip = v;
      break;
    }
  }
  acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= highTarget) {
      highClip = v;
      break;
    }
  }
  if (highClip - lowClip < 16) {
    lowClip = 0;
    highClip = 255;
  }

  const avgR = sumR / totalPixels || 1;
  const avgG = sumG / totalPixels || 1;
  const avgB = sumB / totalPixels || 1;
  const avgGray = (avgR + avgG + avgB) / 3;

  const dampGain = (rawGain: number) => {
    const clamped = Math.max(0.72, Math.min(1.35, rawGain));
    return 1 + (clamped - 1) * 0.55 * strength;
  };
  const gainR = doWb ? dampGain(avgGray / avgR) : 1;
  const gainG = doWb ? dampGain(avgGray / avgG) : 1;
  const gainB = doWb ? dampGain(avgGray / avgB) : 1;

  const range = Math.max(1, highClip - lowClip);
  const out = new Uint8ClampedArray(data.length);

  for (let i = 0; i < data.length; i += 4) {
    const stretchChannel = (val: number, gain: number) => {
      const stretched = ((val - lowClip) / range) * 255;
      const blended = val * (1 - strength) + stretched * strength;
      let norm = Math.max(0, Math.min(1, (blended * gain) / 255));
      if (contrastBoost > 0) {
        const sCurve = norm * norm * (3 - 2 * norm);
        norm = norm * (1 - contrastBoost * strength) + sCurve * (contrastBoost * strength);
      }
      return clampByte(norm * 255);
    };

    out[i] = stretchChannel(data[i], gainR);
    out[i + 1] = stretchChannel(data[i + 1], gainG);
    out[i + 2] = stretchChannel(data[i + 2], gainB);
    out[i + 3] = data[i + 3];
  }

  return {
    buffer: {width, height, data: out},
    lowClip,
    highClip,
    wbGains: [Number(gainR.toFixed(3)), Number(gainG.toFixed(3)), Number(gainB.toFixed(3))],
  };
}

/**
 * [AI-04] Offline Clone Stamp: copies circular soft-feathered patch from (srcX,srcY) to (dstX,dstY).
 */
export function applyCloneStamp(
  input: ImageBufferRGBA,
  srcX: number,
  srcY: number,
  dstX: number,
  dstY: number,
  radius: number,
  hardness = 0.65
): ImageBufferRGBA {
  const {width, height} = input;
  const out = new Uint8ClampedArray(input.data);
  const r = Math.max(2, Math.round(radius));
  const h = Math.max(0.1, Math.min(1, hardness));

  for (let dy = -r; dy <= r; dy++) {
    const ty = Math.round(dstY + dy);
    const sy = Math.round(srcY + dy);
    if (ty < 0 || ty >= height || sy < 0 || sy >= height) continue;
    for (let dx = -r; dx <= r; dx++) {
      const dist = Math.hypot(dx, dy);
      if (dist > r) continue;
      const tx = Math.round(dstX + dx);
      const sx = Math.round(srcX + dx);
      if (tx < 0 || tx >= width || sx < 0 || sx >= width) continue;

      const tNorm = dist / r;
      const alpha = tNorm <= h ? 1 : Math.max(0, 1 - (tNorm - h) / Math.max(0.01, 1 - h));
      const dstIdx = (ty * width + tx) * 4;
      const srcIdx = (sy * width + sx) * 4;
      out[dstIdx] = clampByte(out[dstIdx] * (1 - alpha) + input.data[srcIdx] * alpha);
      out[dstIdx + 1] = clampByte(out[dstIdx + 1] * (1 - alpha) + input.data[srcIdx + 1] * alpha);
      out[dstIdx + 2] = clampByte(out[dstIdx + 2] * (1 - alpha) + input.data[srcIdx + 2] * alpha);
    }
  }
  return {width, height, data: out};
}

/**
 * [AI-04] Offline Spot Heal Brush: iterative border-diffusion inpainting inside a circular mask.
 */
export function applySpotHealBrush(
  input: ImageBufferRGBA,
  centerX: number,
  centerY: number,
  radius: number,
  iterations = 18
): ImageBufferRGBA {
  const {width, height} = input;
  const out = new Uint8ClampedArray(input.data);
  const r = Math.max(2, Math.min(120, Math.round(radius)));
  const minX = Math.max(1, Math.floor(centerX - r));
  const maxX = Math.min(width - 2, Math.ceil(centerX + r));
  const minY = Math.max(1, Math.floor(centerY - r));
  const maxY = Math.min(height - 2, Math.ceil(centerY + r));

  // Pre-seed inside circle with average ring color for fast convergence
  let ringR = 0;
  let ringG = 0;
  let ringB = 0;
  let ringCount = 0;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const d = Math.hypot(x - centerX, y - centerY);
      if (d >= r - 1.5 && d <= r + 1.5) {
        const idx = (y * width + x) * 4;
        ringR += out[idx];
        ringG += out[idx + 1];
        ringB += out[idx + 2];
        ringCount += 1;
      }
    }
  }
  if (ringCount > 0) {
    const avgR = clampByte(ringR / ringCount);
    const avgG = clampByte(ringG / ringCount);
    const avgB = clampByte(ringB / ringCount);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (Math.hypot(x - centerX, y - centerY) <= r) {
          const idx = (y * width + x) * 4;
          out[idx] = avgR;
          out[idx + 1] = avgG;
          out[idx + 2] = avgB;
        }
      }
    }
  }

  // Harmonic diffusion iterations
  const work = new Uint8ClampedArray(out);
  const steps = Math.max(4, Math.min(40, iterations));
  for (let it = 0; it < steps; it++) {
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (Math.hypot(x - centerX, y - centerY) > r) continue;
        const idx = (y * width + x) * 4;
        const l = idx - 4;
        const ri = idx + 4;
        const u = idx - width * 4;
        const d = idx + width * 4;
        work[idx] = (out[l] + out[ri] + out[u] + out[d]) >> 2;
        work[idx + 1] = (out[l + 1] + out[ri + 1] + out[u + 1] + out[d + 1]) >> 2;
        work[idx + 2] = (out[l + 2] + out[ri + 2] + out[u + 2] + out[d + 2]) >> 2;
      }
    }
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (Math.hypot(x - centerX, y - centerY) > r) continue;
        const idx = (y * width + x) * 4;
        out[idx] = work[idx];
        out[idx + 1] = work[idx + 1];
        out[idx + 2] = work[idx + 2];
      }
    }
  }

  return {width, height, data: out};
}

/**
 * [AI-05] Offline 2x Bilinear Upscale + Unsharp Mask with strict 4096px safety cap.
 */
export function computeUpscaledDimensions(
  width: number,
  height: number,
  scale = 2,
  maxEdge = 4096,
  maxPixels = 16_777_216
): {width: number; height: number; clamped: boolean} {
  const s = Math.max(1, Math.min(4, scale));
  let nextW = Math.max(1, Math.round(width * s));
  let nextH = Math.max(1, Math.round(height * s));
  let clamped = false;
  if (nextW > maxEdge || nextH > maxEdge) {
    const ratio = maxEdge / Math.max(nextW, nextH);
    nextW = Math.max(1, Math.round(nextW * ratio));
    nextH = Math.max(1, Math.round(nextH * ratio));
    clamped = true;
  }
  if (maxPixels > 0 && nextW * nextH > maxPixels) {
    const ratio = Math.sqrt(maxPixels / (nextW * nextH));
    nextW = Math.max(1, Math.floor(nextW * ratio));
    nextH = Math.max(1, Math.floor(nextH * ratio));
    clamped = true;
  }
  return {width: nextW, height: nextH, clamped};
}

function resampleBilinearRow(
  input: ImageBufferRGBA,
  scaled: Uint8ClampedArray,
  y: number,
  dstW: number,
  xRatio: number,
  yRatio: number
): void {
  const sy = Math.min(input.height - 1, y * yRatio);
  const y0 = Math.floor(sy);
  const y1 = Math.min(input.height - 1, y0 + 1);
  const fy = sy - y0;
  const oneMinusFy = 1 - fy;
  const rowDst = y * dstW * 4;
  const srcRow0 = y0 * input.width * 4;
  const srcRow1 = y1 * input.width * 4;
  const srcData = input.data;

  for (let x = 0; x < dstW; x++) {
    const sx = Math.min(input.width - 1, x * xRatio);
    const x0 = Math.floor(sx);
    const x1 = Math.min(input.width - 1, x0 + 1);
    const fx = sx - x0;
    const oneMinusFx = 1 - fx;

    const i00 = srcRow0 + x0 * 4;
    const i10 = srcRow0 + x1 * 4;
    const i01 = srcRow1 + x0 * 4;
    const i11 = srcRow1 + x1 * 4;
    const dstIdx = rowDst + x * 4;

    for (let c = 0; c < 4; c++) {
      const top = srcData[i00 + c] * oneMinusFx + srcData[i10 + c] * fx;
      const bot = srcData[i01 + c] * oneMinusFx + srcData[i11 + c] * fx;
      scaled[dstIdx + c] = clampByte(top * oneMinusFy + bot * fy);
    }
  }
}

/**
 * O-3: Applies 3x3 unsharp mask IN-PLACE using a 3-row sliding buffer (~48 KB at 4096px)
 * instead of cloning the full 67 MB frame buffer.
 */
function sharpenRowInPlace(
  scaled: Uint8ClampedArray,
  prevRow: Uint8ClampedArray,
  currRow: Uint8ClampedArray,
  nextRow: Uint8ClampedArray,
  y: number,
  dstW: number,
  amount: number
): void {
  const rowOffset = y * dstW * 4;
  for (let x = 1; x < dstW - 1; x++) {
    const col = x * 4;
    const dstIdx = rowOffset + col;
    for (let c = 0; c < 3; c++) {
      const blur =
        (prevRow[col - 4 + c] +
          prevRow[col + c] * 2 +
          prevRow[col + 4 + c] +
          currRow[col - 4 + c] * 2 +
          currRow[col + c] * 4 +
          currRow[col + 4 + c] * 2 +
          nextRow[col - 4 + c] +
          nextRow[col + c] * 2 +
          nextRow[col + 4 + c]) /
        16;
      const orig = currRow[col + c];
      scaled[dstIdx + c] = clampByte(orig + (orig - blur) * amount);
    }
  }
}

export function upscaleAndSharpenBuffer(
  input: ImageBufferRGBA,
  options?: {scale?: number; sharpenAmount?: number; maxEdge?: number; maxPixels?: number}
): {buffer: ImageBufferRGBA; clamped: boolean} {
  const {width: dstW, height: dstH, clamped} = computeUpscaledDimensions(
    input.width,
    input.height,
    options?.scale ?? 2,
    options?.maxEdge ?? 4096,
    options?.maxPixels ?? 16_777_216
  );
  const amount = Math.max(0, Math.min(1.5, options?.sharpenAmount ?? 0.55));
  const scaled = new Uint8ClampedArray(dstW * dstH * 4);
  const xRatio = input.width / dstW;
  const yRatio = input.height / dstH;

  for (let y = 0; y < dstH; y++) {
    resampleBilinearRow(input, scaled, y, dstW, xRatio, yRatio);
  }

  if (amount <= 0 || dstW < 3 || dstH < 3) {
    return {buffer: {width: dstW, height: dstH, data: scaled}, clamped};
  }

  const rowBytes = dstW * 4;
  let prevRow = new Uint8ClampedArray(rowBytes);
  let currRow = new Uint8ClampedArray(rowBytes);
  let nextRow = new Uint8ClampedArray(rowBytes);
  prevRow.set(scaled.subarray(0, rowBytes));
  currRow.set(scaled.subarray(rowBytes, rowBytes * 2));

  for (let y = 1; y < dstH - 1; y++) {
    nextRow.set(scaled.subarray((y + 1) * rowBytes, (y + 2) * rowBytes));
    sharpenRowInPlace(scaled, prevRow, currRow, nextRow, y, dstW, amount);
    const rotated = prevRow;
    prevRow = currRow;
    currRow = nextRow;
    nextRow = rotated;
  }

  return {buffer: {width: dstW, height: dstH, data: scaled}, clamped};
}

/**
 * O-3: Chunked non-blocking async variant of upscaleAndSharpenBuffer that yields periodically
 * so low-RAM mobile WebViews remain responsive without main-thread freezes or memory spikes.
 */
export async function upscaleAndSharpenBufferAsync(
  input: ImageBufferRGBA,
  options?: {scale?: number; sharpenAmount?: number; maxEdge?: number; maxPixels?: number; yieldEveryRows?: number}
): Promise<{buffer: ImageBufferRGBA; clamped: boolean}> {
  const {width: dstW, height: dstH, clamped} = computeUpscaledDimensions(
    input.width,
    input.height,
    options?.scale ?? 2,
    options?.maxEdge ?? 4096,
    options?.maxPixels ?? 16_777_216
  );
  const amount = Math.max(0, Math.min(1.5, options?.sharpenAmount ?? 0.55));
  const yieldStep = Math.max(16, Math.round(options?.yieldEveryRows ?? 96));
  const scaled = new Uint8ClampedArray(dstW * dstH * 4);
  const xRatio = input.width / dstW;
  const yRatio = input.height / dstH;

  const yieldTick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  for (let y = 0; y < dstH; y++) {
    resampleBilinearRow(input, scaled, y, dstW, xRatio, yRatio);
    if (y > 0 && y % yieldStep === 0) {
      await yieldTick();
    }
  }

  if (amount <= 0 || dstW < 3 || dstH < 3) {
    return {buffer: {width: dstW, height: dstH, data: scaled}, clamped};
  }

  const rowBytes = dstW * 4;
  let prevRow = new Uint8ClampedArray(rowBytes);
  let currRow = new Uint8ClampedArray(rowBytes);
  let nextRow = new Uint8ClampedArray(rowBytes);
  prevRow.set(scaled.subarray(0, rowBytes));
  currRow.set(scaled.subarray(rowBytes, rowBytes * 2));

  for (let y = 1; y < dstH - 1; y++) {
    nextRow.set(scaled.subarray((y + 1) * rowBytes, (y + 2) * rowBytes));
    sharpenRowInPlace(scaled, prevRow, currRow, nextRow, y, dstW, amount);
    const rotated = prevRow;
    prevRow = currRow;
    currRow = nextRow;
    nextRow = rotated;
    if (y % yieldStep === 0) {
      await yieldTick();
    }
  }

  return {buffer: {width: dstW, height: dstH, data: scaled}, clamped};
}
