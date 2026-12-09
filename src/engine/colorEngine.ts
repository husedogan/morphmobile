import {ColorGradingSettings} from './videoTimelineEngine';

export interface CustomColorPreset {
  id: string;
  name: string;
  source: 'custom' | 'cube';
  grading: ColorGradingSettings;
  createdAt: number;
}

const CUSTOM_PRESETS_KEY = 'morph_nle_custom_color_presets_v1';

export function loadCustomColorPresets(): CustomColorPreset[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomColorPreset(
  name: string,
  grading: ColorGradingSettings,
  source: 'custom' | 'cube' = 'custom'
): CustomColorPreset[] {
  const existing = loadCustomColorPresets();
  const next: CustomColorPreset = {
    id: `lut-${Date.now().toString(36)}`,
    name: name.trim().slice(0, 28) || 'Özel Filtre',
    source,
    grading: {...grading},
    createdAt: Date.now(),
  };
  const updated = [next, ...existing].slice(0, 20);
  try {
    localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }
  return updated;
}

export function deleteCustomColorPreset(id: string): CustomColorPreset[] {
  const updated = loadCustomColorPresets().filter((p) => p.id !== id);
  try {
    localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }
  return updated;
}

/**
 * Parses a standard `.cube` 1D or 3D LUT file and derives
 * calibrated Morph ColorGradingSettings (exposure, contrast, saturation, temperature, tint, shadows/highlights)
 * so loaded `.cube` LUTs work seamlessly in both live CSS preview and FFmpeg export.
 */
export function parseCubeLutToGrading(
  cubeText: string,
  fileName: string
): {title: string; grading: ColorGradingSettings; sampleCount: number} {
  const lines = cubeText.replace(/\r\n/g, '\n').split('\n');
  let title = fileName.replace(/\.cube$/i, '').trim() || 'Cube LUT';
  let lut3dSize = 0;
  const triplets: Array<[number, number, number]> = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.toUpperCase().startsWith('TITLE')) {
      const m = line.match(/TITLE\s+"?([^"]+)"?/i);
      if (m?.[1]) title = m[1].trim().slice(0, 28);
      continue;
    }
    const m3d = line.match(/^LUT_3D_SIZE\s+(\d+)/i);
    if (m3d) {
      lut3dSize = Math.max(0, Number(m3d[1]) || 0);
      continue;
    }
    if (/^(LUT_1D_SIZE|DOMAIN_MIN|DOMAIN_MAX)/i.test(line)) continue;
    const parts = line.split(/\s+/);
    if (parts.length >= 3) {
      const r = Number(parts[0]);
      const g = Number(parts[1]);
      const b = Number(parts[2]);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        triplets.push([r, g, b]);
      }
    }
  }

  if (triplets.length < 4) {
    throw new Error('Geçerli .cube LUT renk verisi bulunamadı.');
  }

  const is3dCube = lut3dSize > 1 && triplets.length >= lut3dSize * lut3dSize * lut3dSize;
  const diagSamples: Array<{t: number; rgb: [number, number, number]}> = [];

  if (is3dCube) {
    // Sample 3D LUT neutral gray diagonal (r = g = b), stride = N*N + N + 1
    const stride = lut3dSize * lut3dSize + lut3dSize + 1;
    const denom = lut3dSize - 1;
    for (let i = 0; i < lut3dSize; i++) {
      const idx = i * stride;
      if (idx < triplets.length) {
        diagSamples.push({t: i / denom, rgb: triplets[idx]});
      }
    }
  } else {
    const denom = Math.max(1, triplets.length - 1);
    for (let i = 0; i < triplets.length; i++) {
      diagSamples.push({t: i / denom, rgb: triplets[i]});
    }
  }

  const diagCount = Math.max(1, diagSamples.length);
  const lowEnd = Math.max(1, Math.floor(diagCount * 0.2));
  const highStart = Math.max(lowEnd, Math.floor(diagCount * 0.8));

  let sumLumaDelta = 0;
  let sumTempDelta = 0;
  let sumTintDelta = 0;
  let sumLowDelta = 0;
  let sumHighDelta = 0;

  for (let i = 0; i < diagSamples.length; i++) {
    const {t, rgb} = diagSamples[i];
    const [r, g, b] = rgb;
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    const lumaDelta = luma - t;
    sumLumaDelta += lumaDelta;
    sumTempDelta += r - b;
    sumTintDelta += g - (r + b) / 2;
    if (i < lowEnd) sumLowDelta += lumaDelta;
    if (i >= highStart) sumHighDelta += lumaDelta;
  }

  const avgLumaDelta = sumLumaDelta / diagCount;
  const avgLowDelta = sumLowDelta / lowEnd;
  const avgHighDelta = sumHighDelta / Math.max(1, diagCount - highStart);
  const avgTempDelta = sumTempDelta / diagCount;
  const avgTintDelta = sumTintDelta / diagCount;

  // Estimate chroma shift against identity inputs (0 for neutral identity 3D LUT)
  let avgChromaDelta = 0;
  if (is3dCube) {
    const step = Math.max(1, Math.floor(lut3dSize / 8));
    const denom = lut3dSize - 1;
    let chromaDeltaSum = 0;
    let chromaCount = 0;
    for (let bi = 0; bi < lut3dSize; bi += step) {
      for (let gi = 0; gi < lut3dSize; gi += step) {
        for (let ri = 0; ri < lut3dSize; ri += step) {
          const ir = ri / denom;
          const ig = gi / denom;
          const ib = bi / denom;
          const inChroma = Math.max(ir, ig, ib) - Math.min(ir, ig, ib);
          if (inChroma < 0.15) continue;
          const idx = bi * lut3dSize * lut3dSize + gi * lut3dSize + ri;
          const [r, g, b] = triplets[idx];
          const outChroma = Math.max(r, g, b) - Math.min(r, g, b);
          chromaDeltaSum += outChroma - inChroma;
          chromaCount++;
        }
      }
    }
    avgChromaDelta = chromaCount > 0 ? chromaDeltaSum / chromaCount : 0;
  }

  const clamp = (val: number, min: number, max: number) =>
    Math.round(Math.min(max, Math.max(min, val)));

  const brightness = clamp(avgLumaDelta * 75, -35, 35);
  const contrast = clamp((avgHighDelta - avgLowDelta) * 85, -30, 45);
  const saturation = clamp(avgChromaDelta * 140, -90, 65);
  const temperature = clamp(avgTempDelta * 160, -38, 38);
  const tint = clamp(avgTintDelta * -150, -35, 35);
  const shadows = clamp(avgLowDelta * 90, -30, 30);
  const highlights = clamp(avgHighDelta * 90, -30, 30);

  return {
    title,
    sampleCount: triplets.length,
    grading: {
      brightness,
      contrast,
      saturation,
      exposure: clamp(brightness * 0.45, -24, 24),
      temperature,
      tint,
      highlights,
      shadows,
      sharpness: 0,
      vignette: 0,
    },
  };
}
