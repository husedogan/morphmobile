// [VE-01, VE-02, VE-04, VE-06, VE-07, VE-13, VE-14, N-01, N-02]
// Modular Video & Audio Creation Helpers (zero external deps, preserves Rule #37 & FFmpeg safety contracts)

import {SubtitleCue, formatAssTime} from './subtitleToolkit';

// ============================================================================
// VE-01: Auto-Reframe (Motion Centroid + EMA Smoothing)
// ============================================================================

export interface FrameLumaSample {
  timeSec: number;
  width: number;
  height: number;
  luma: Uint8Array;
}

export interface ReframeKeyframe {
  timeSec: number;
  centerXNorm: number; // 0..1
  cropXNorm: number; // 0..1 left edge of crop box
  cropWidthNorm: number;
}

export function computeMotionCentroid(
  prevLuma: Uint8Array,
  currLuma: Uint8Array,
  width: number,
  height: number,
  threshold = 18
): {cx: number; cy: number; energy: number} {
  let sumX = 0;
  let sumY = 0;
  let weightSum = 0;
  const len = Math.min(prevLuma.length, currLuma.length, width * height);
  for (let i = 0; i < len; i++) {
    const diff = Math.abs(currLuma[i] - prevLuma[i]);
    if (diff < threshold) continue;
    const x = i % width;
    const y = Math.floor(i / width);
    sumX += x * diff;
    sumY += y * diff;
    weightSum += diff;
  }
  if (weightSum <= 0) {
    return {cx: 0.5, cy: 0.5, energy: 0};
  }
  return {
    cx: Math.max(0, Math.min(1, sumX / weightSum / Math.max(1, width - 1))),
    cy: Math.max(0, Math.min(1, sumY / weightSum / Math.max(1, height - 1))),
    energy: weightSum / Math.max(1, len),
  };
}

export function buildSmoothedReframeKeyframes(
  samples: FrameLumaSample[],
  sourceAspect = 16 / 9,
  targetAspect = 9 / 16,
  smoothingAlpha = 0.25
): ReframeKeyframe[] {
  if (samples.length === 0) return [];
  const cropWidthNorm = Math.min(1, Math.max(0.15, targetAspect / Math.max(0.1, sourceAspect)));
  const alpha = Math.max(0.05, Math.min(0.95, smoothingAlpha));

  let smoothCx = 0.5;
  const keyframes: ReframeKeyframe[] = [];

  for (let i = 0; i < samples.length; i++) {
    let rawCx = smoothCx;
    if (i > 0) {
      const motion = computeMotionCentroid(
        samples[i - 1].luma,
        samples[i].luma,
        samples[i].width,
        samples[i].height
      );
      if (motion.energy > 0.2) rawCx = motion.cx;
    }
    smoothCx = smoothCx * (1 - alpha) + rawCx * alpha;
    const half = cropWidthNorm / 2;
    const clampedCx = Math.max(half, Math.min(1 - half, smoothCx));
    keyframes.push({
      timeSec: samples[i].timeSec,
      centerXNorm: Number(clampedCx.toFixed(4)),
      cropXNorm: Number((clampedCx - half).toFixed(4)),
      cropWidthNorm: Number(cropWidthNorm.toFixed(4)),
    });
  }
  return keyframes;
}

// ============================================================================
// VE-02: 12 Kinetic Caption Style Presets + ASS Generator
// ============================================================================

export interface KineticCaptionPreset {
  id: string;
  nameTr: string;
  nameEn: string;
  fontName: string;
  fontSize: number;
  primaryHex: string;
  highlightHex: string;
  outlineHex: string;
  backAlphaHex: string;
  bold: boolean;
  italic?: boolean;
  borderStyle: 1 | 3;
  outline: number;
  shadow: number;
  alignment: number; // ASS numpad alignment (2=bottom-center, 5=center)
  assEffectTag: string;
}

export const KINETIC_CAPTION_PRESETS: KineticCaptionPreset[] = [
  {id: 'hormozi_pop', nameTr: 'Viral Sarı Pop', nameEn: 'Viral Yellow Pop', fontName: 'Impact', fontSize: 64, primaryHex: '#FFFFFF', highlightHex: '#FACC15', outlineHex: '#000000', backAlphaHex: '00', bold: true, borderStyle: 1, outline: 5, shadow: 2, alignment: 2, assEffectTag: '{\\fscx92\\fscy92\\t(0,90,\\fscx106\\fscy106)\\t(90,170,\\fscx100\\fscy100)}'},
  {id: 'neon_cyber', nameTr: 'Neon Parıltı', nameEn: 'Neon Cyber Glow', fontName: 'Arial', fontSize: 56, primaryHex: '#38BDF8', highlightHex: '#F472B6', outlineHex: '#0F172A', backAlphaHex: '00', bold: true, borderStyle: 1, outline: 4, shadow: 0, alignment: 2, assEffectTag: '{\\blur2\\fad(120,100)}'},
  {id: 'minimal_box', nameTr: 'Minimal Kutu', nameEn: 'Minimal Pill Box', fontName: 'Helvetica', fontSize: 48, primaryHex: '#FFFFFF', highlightHex: '#34D399', outlineHex: '#111827', backAlphaHex: '55', bold: true, borderStyle: 3, outline: 10, shadow: 0, alignment: 2, assEffectTag: '{\\fad(100,100)}'},
  {id: 'cinema_fade', nameTr: 'Sinema Alt Yazı', nameEn: 'Cinema Fade', fontName: 'Georgia', fontSize: 44, primaryHex: '#F8FAFC', highlightHex: '#FDE68A', outlineHex: '#020617', backAlphaHex: '00', bold: false, italic: true, borderStyle: 1, outline: 2, shadow: 2, alignment: 2, assEffectTag: '{\\fad(220,220)}'},
  {id: 'karaoke_fill', nameTr: 'Karaoke Dolgu', nameEn: 'Karaoke Sweep', fontName: 'Arial', fontSize: 56, primaryHex: '#FDE047', highlightHex: '#FFFFFF', outlineHex: '#000000', backAlphaHex: '00', bold: true, borderStyle: 1, outline: 4, shadow: 1, alignment: 2, assEffectTag: '{\\k25}'},
  {id: 'typewriter_clean', nameTr: 'Daktilo Akış', nameEn: 'Typewriter Flow', fontName: 'Courier New', fontSize: 46, primaryHex: '#E2E8F0', highlightHex: '#22C55E', outlineHex: '#09090B', backAlphaHex: '40', bold: true, borderStyle: 3, outline: 8, shadow: 0, alignment: 2, assEffectTag: '{\\fad(80,80)}'},
  {id: 'comic_bounce', nameTr: 'Çizgi Zıplama', nameEn: 'Comic Bounce', fontName: 'Arial Black', fontSize: 60, primaryHex: '#FEF08A', highlightHex: '#FB7185', outlineHex: '#1E1B4B', backAlphaHex: '00', bold: true, borderStyle: 1, outline: 6, shadow: 3, alignment: 2, assEffectTag: '{\\fscx85\\fscy115\\t(0,110,\\fscx108\\fscy95)\\t(110,200,\\fscx100\\fscy100)}'},
  {id: 'editorial_serif', nameTr: 'Editöryal Serif', nameEn: 'Editorial Serif', fontName: 'Times New Roman', fontSize: 50, primaryHex: '#FFFBEB', highlightHex: '#F59E0B', outlineHex: '#1C1917', backAlphaHex: '00', bold: false, borderStyle: 1, outline: 2, shadow: 1, alignment: 2, assEffectTag: '{\\fad(160,140)}'},
  {id: 'bold_center', nameTr: 'Merkez Vurgu', nameEn: 'Center Punch', fontName: 'Impact', fontSize: 70, primaryHex: '#FFFFFF', highlightHex: '#EF4444', outlineHex: '#000000', backAlphaHex: '00', bold: true, borderStyle: 1, outline: 6, shadow: 2, alignment: 5, assEffectTag: '{\\fscx120\\fscy120\\t(0,120,\\fscx100\\fscy100)}'},
  {id: 'retro_vhs', nameTr: 'Retro VHS', nameEn: 'Retro VHS', fontName: 'Courier New', fontSize: 48, primaryHex: '#FEF9C3', highlightHex: '#22D3EE', outlineHex: '#7C2D12', backAlphaHex: '00', bold: true, borderStyle: 1, outline: 3, shadow: 3, alignment: 2, assEffectTag: '{\\blur1\\fad(60,60)}'},
  {id: 'split_slide', nameTr: 'Yukarı Kaydır', nameEn: 'Slide Up Clean', fontName: 'Arial', fontSize: 52, primaryHex: '#FFFFFF', highlightHex: '#A78BFA', outlineHex: '#1E1B4B', backAlphaHex: '00', bold: true, borderStyle: 1, outline: 3, shadow: 2, alignment: 2, assEffectTag: '{\\fad(140,100)}'},
  {id: 'high_contrast', nameTr: 'Yüksek Kontrast', nameEn: 'High Contrast', fontName: 'Arial', fontSize: 54, primaryHex: '#000000', highlightHex: '#1D4ED8', outlineHex: '#FFFFFF', backAlphaHex: '00', bold: true, borderStyle: 3, outline: 12, shadow: 0, alignment: 2, assEffectTag: '{\\fad(90,90)}'},
];

function hexToAssColor(hex: string, alphaHex = '00'): string {
  const clean = hex.replace('#', '').padEnd(6, '0');
  const r = clean.slice(0, 2).toUpperCase();
  const g = clean.slice(2, 4).toUpperCase();
  const b = clean.slice(4, 6).toUpperCase();
  return `&H${alphaHex.toUpperCase()}${b}${g}${r}`;
}

export function buildKineticAssScript(
  cues: SubtitleCue[],
  presetId: string,
  resolution: {width: number; height: number} = {width: 1080, height: 1920}
): string {
  const preset =
    KINETIC_CAPTION_PRESETS.find((p) => p.id === presetId) ?? KINETIC_CAPTION_PRESETS[0];
  const primary = hexToAssColor(preset.primaryHex, '00');
  const secondary = hexToAssColor(preset.highlightHex, '00');
  const outline = hexToAssColor(preset.outlineHex, '00');
  const back = hexToAssColor(preset.outlineHex, preset.backAlphaHex);

  const lines = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${resolution.width}`,
    `PlayResY: ${resolution.height}`,
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Kinetic,${preset.fontName},${preset.fontSize},${primary},${secondary},${outline},${back},${preset.bold ? -1 : 0},${preset.italic ? -1 : 0},0,0,100,100,0,0,${preset.borderStyle},${preset.outline},${preset.shadow},${preset.alignment},40,40,140,1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  for (const cue of cues) {
    const body = cue.text.replace(/\r?\n/g, '\\N');
    lines.push(
      `Dialogue: 0,${formatAssTime(cue.startMs)},${formatAssTime(cue.endMs)},Kinetic,,0,0,0,,${preset.assEffectTag}${body}`
    );
  }
  return lines.join('\n') + '\n';
}

// ============================================================================
// VE-04: Procedural Offline SFX Synthesizer (Zero audio asset downloads)
// ============================================================================

export type ProceduralSfxId =
  | 'whoosh'
  | 'pop'
  | 'click'
  | 'ding'
  | 'bass_drop'
  | 'riser'
  | 'camera_shutter'
  | 'typewriter_key'
  | 'swoosh_soft'
  | 'notification_chime'
  | 'glitch_zap'
  | 'success_chord'
  | 'error_buzz'
  | 'heartbeat'
  | 'bell_ping';

export interface ProceduralSfxPreset {
  id: ProceduralSfxId;
  nameTr: string;
  nameEn: string;
  durationSec: number;
  category: 'transition' | 'ui' | 'impact' | 'musical';
}

export const PROCEDURAL_SFX_LIBRARY: ProceduralSfxPreset[] = [
  {id: 'whoosh', nameTr: 'Hızlı Geçiş (Whoosh)', nameEn: 'Fast Whoosh', durationSec: 0.45, category: 'transition'},
  {id: 'swoosh_soft', nameTr: 'Yumuşak Geçiş', nameEn: 'Soft Swoosh', durationSec: 0.55, category: 'transition'},
  {id: 'riser', nameTr: 'Gerilim Yükselişi', nameEn: 'Cinematic Riser', durationSec: 1.2, category: 'transition'},
  {id: 'pop', nameTr: 'Baloncuk Pop', nameEn: 'Bubble Pop', durationSec: 0.14, category: 'ui'},
  {id: 'click', nameTr: 'Keskin Tık', nameEn: 'Crisp Click', durationSec: 0.06, category: 'ui'},
  {id: 'typewriter_key', nameTr: 'Daktilo Tuşu', nameEn: 'Typewriter Key', durationSec: 0.08, category: 'ui'},
  {id: 'camera_shutter', nameTr: 'Kamera Deklanşörü', nameEn: 'Camera Shutter', durationSec: 0.16, category: 'ui'},
  {id: 'ding', nameTr: 'Parlak Ding', nameEn: 'Bright Ding', durationSec: 0.55, category: 'musical'},
  {id: 'bell_ping', nameTr: 'Zil Çınlaması', nameEn: 'Bell Ping', durationSec: 0.7, category: 'musical'},
  {id: 'notification_chime', nameTr: 'Bildirim Melodisi', nameEn: 'Notification Chime', durationSec: 0.42, category: 'musical'},
  {id: 'success_chord', nameTr: 'Başarı Akoru', nameEn: 'Success Chord', durationSec: 0.65, category: 'musical'},
  {id: 'bass_drop', nameTr: 'Bas Vuruşu (Drop)', nameEn: 'Sub Bass Drop', durationSec: 0.85, category: 'impact'},
  {id: 'heartbeat', nameTr: 'Kalp Atışı', nameEn: 'Heartbeat Pulse', durationSec: 0.7, category: 'impact'},
  {id: 'glitch_zap', nameTr: 'Glitch Çarpma', nameEn: 'Glitch Zap', durationSec: 0.22, category: 'impact'},
  {id: 'error_buzz', nameTr: 'Uyarı Sesi', nameEn: 'Alert Buzz', durationSec: 0.28, category: 'ui'},
];

export function synthesizeSfxPcm(id: ProceduralSfxId, sampleRate = 44100): Float32Array {
  const preset = PROCEDURAL_SFX_LIBRARY.find((p) => p.id === id) ?? PROCEDURAL_SFX_LIBRARY[0];
  const length = Math.max(256, Math.round(preset.durationSec * sampleRate));
  const out = new Float32Array(length);
  // Deterministic PRNG for noise so tests are 100% reproducible
  let seed = 0x12345678;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const u = i / length; // 0..1
    let sample = 0;

    switch (id) {
      case 'whoosh':
      case 'swoosh_soft': {
        const env = Math.sin(Math.PI * u) ** 1.6;
        const tone = Math.sin(2 * Math.PI * (140 + 420 * u) * t) * 0.25;
        sample = (nextRand() * 0.65 + tone) * env * (id === 'swoosh_soft' ? 0.55 : 0.85);
        break;
      }
      case 'riser': {
        const freq = 90 + 980 * (u * u);
        sample = (Math.sin(2 * Math.PI * freq * t) * 0.55 + nextRand() * 0.25) * Math.min(1, u * 1.15);
        break;
      }
      case 'pop': {
        const freq = 260 + 620 * Math.exp(-u * 10);
        sample = Math.sin(2 * Math.PI * freq * t) * Math.exp(-u * 12) * 0.9;
        break;
      }
      case 'click':
      case 'typewriter_key': {
        sample = (nextRand() * 0.7 + Math.sin(2 * Math.PI * 1800 * t) * 0.3) * Math.exp(-u * 26);
        break;
      }
      case 'camera_shutter': {
        const burst1 = u < 0.35 ? Math.exp(-u * 20) : 0;
        const burst2 = u > 0.55 ? Math.exp(-(u - 0.55) * 24) : 0;
        sample = nextRand() * (burst1 + burst2 * 0.8) * 0.85;
        break;
      }
      case 'ding':
      case 'bell_ping': {
        const baseF = id === 'bell_ping' ? 1174.66 : 880;
        sample =
          (Math.sin(2 * Math.PI * baseF * t) * 0.65 +
            Math.sin(2 * Math.PI * baseF * 2.0 * t) * 0.25 +
            Math.sin(2 * Math.PI * baseF * 3.0 * t) * 0.1) *
          Math.exp(-u * 5.2);
        break;
      }
      case 'notification_chime': {
        const f = u < 0.45 ? 659.25 : 880;
        const env = u < 0.45 ? Math.exp(-u * 7) : Math.exp(-(u - 0.45) * 6);
        sample = Math.sin(2 * Math.PI * f * t) * env * 0.75;
        break;
      }
      case 'success_chord': {
        const env = Math.sin(Math.PI * Math.min(1, u * 8)) * Math.exp(-u * 3.8);
        sample =
          (Math.sin(2 * Math.PI * 523.25 * t) +
            Math.sin(2 * Math.PI * 659.25 * t) +
            Math.sin(2 * Math.PI * 783.99 * t)) *
          0.28 *
          env;
        break;
      }
      case 'bass_drop': {
        const f = 140 * Math.exp(-u * 2.4) + 36;
        sample = Math.sin(2 * Math.PI * f * t) * Math.exp(-u * 2.8) * 0.92;
        break;
      }
      case 'heartbeat': {
        const p1 = Math.exp(-(((u - 0.18) / 0.06) ** 2));
        const p2 = Math.exp(-(((u - 0.42) / 0.07) ** 2)) * 0.75;
        sample = Math.sin(2 * Math.PI * 62 * t) * (p1 + p2) * 0.9;
        break;
      }
      case 'glitch_zap': {
        const f = 180 + ((Math.floor(u * 24) * 317) % 1400);
        sample = (Math.sin(2 * Math.PI * f * t) >= 0 ? 0.5 : -0.5) * Math.exp(-u * 4.5);
        break;
      }
      case 'error_buzz': {
        sample = (Math.sin(2 * Math.PI * 165 * t) * 0.6 + Math.sin(2 * Math.PI * 173 * t) * 0.4) * Math.exp(-u * 3.5);
        break;
      }
    }
    out[i] = Math.max(-1, Math.min(1, sample));
  }
  return out;
}

export function encodeMonoPcmToWav(pcm: Float32Array, sampleRate = 44100): Uint8Array {
  const numSamples = pcm.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, pcm[i]));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Uint8Array(buffer);
}

// ============================================================================
// VE-06: Beat-Sync Cut Point Detection
// ============================================================================

export function buildBeatCutPoints(
  pcm: Float32Array,
  sampleRate: number,
  options?: {windowSec?: number; minIntervalSec?: number; sensitivity?: number}
): number[] {
  const winSize = Math.max(256, Math.round((options?.windowSec ?? 0.05) * sampleRate));
  const minGap = Math.max(0.15, options?.minIntervalSec ?? 0.35);
  const sensitivity = Math.max(1.05, Math.min(3.5, options?.sensitivity ?? 1.45));

  const energies: number[] = [];
  for (let i = 0; i < pcm.length; i += winSize) {
    let sum = 0;
    const end = Math.min(pcm.length, i + winSize);
    for (let j = i; j < end; j++) sum += pcm[j] * pcm[j];
    energies.push(Math.sqrt(sum / Math.max(1, end - i)));
  }

  const beats: number[] = [];
  let lastBeat = -minGap;
  const localSpan = 8;

  for (let i = 1; i < energies.length; i++) {
    const start = Math.max(0, i - localSpan);
    const end = Math.min(energies.length, i + localSpan + 1);
    let avg = 0;
    for (let k = start; k < end; k++) avg += energies[k];
    avg /= Math.max(1, end - start);

    const flux = energies[i] - energies[i - 1];
    const timeSec = (i * winSize) / sampleRate;
    if (energies[i] > avg * sensitivity && flux > 0.02 && timeSec - lastBeat >= minGap) {
      beats.push(Number(timeSec.toFixed(3)));
      lastBeat = timeSec;
    }
  }
  return beats;
}

// ============================================================================
// VE-07: Voice Audio Ducking (-12 dB envelope)
// ============================================================================

export interface DuckingSegment {
  startSec: number;
  endSec: number;
  gainDb: number;
}

export function computeDuckingEnvelope(
  voicePcm: Float32Array,
  sampleRate: number,
  options?: {thresholdRms?: number; duckDb?: number; frameSec?: number; releaseSec?: number}
): DuckingSegment[] {
  const threshold = options?.thresholdRms ?? 0.035;
  const duckDb = options?.duckDb ?? -12;
  const frameSec = options?.frameSec ?? 0.1;
  const releaseSec = options?.releaseSec ?? 0.25;
  const frameSamples = Math.max(128, Math.round(frameSec * sampleRate));

  const rawActive: Array<{start: number; end: number}> = [];
  for (let i = 0; i < voicePcm.length; i += frameSamples) {
    let sum = 0;
    const end = Math.min(voicePcm.length, i + frameSamples);
    for (let j = i; j < end; j++) sum += voicePcm[j] * voicePcm[j];
    const rms = Math.sqrt(sum / Math.max(1, end - i));
    if (rms >= threshold) {
      const startSec = i / sampleRate;
      const endSec = end / sampleRate + releaseSec;
      const prev = rawActive[rawActive.length - 1];
      if (prev && startSec <= prev.end + 0.05) {
        prev.end = Math.max(prev.end, endSec);
      } else {
        rawActive.push({start: startSec, end: endSec});
      }
    }
  }

  return rawActive.map((s) => ({
    startSec: Number(s.start.toFixed(2)),
    endSec: Number(s.end.toFixed(2)),
    gainDb: duckDb,
  }));
}

export function buildDuckingVolumeFilter(segments: DuckingSegment[]): string {
  if (segments.length === 0) return 'volume=1';
  const conds = segments.map((s) => `between(t,${s.startSec},${s.endSec})`).join('+');
  const linearGain = Math.pow(10, (segments[0].gainDb ?? -12) / 20).toFixed(3);
  return `volume='if(gt(${conds},0),${linearGain},1)':eval=frame`;
}

// ============================================================================
// VE-13: Photo -> Video Slideshow Timeline Spec
// ============================================================================

export interface SlideshowClipSpec {
  index: number;
  durationSec: number;
  transition: 'fade' | 'slideleft' | 'wipeleft' | 'zoomin';
  kenBurns: boolean;
  startSec: number;
  endSec: number;
}

export function buildSlideshowTimelineSpec(
  photoCount: number,
  options?: {perPhotoSec?: number; transitionSec?: number; transition?: SlideshowClipSpec['transition']; kenBurns?: boolean}
): {clips: SlideshowClipSpec[]; totalDurationSec: number} {
  const count = Math.max(0, photoCount);
  const perPhoto = Math.max(1, options?.perPhotoSec ?? 3);
  const overlap = Math.min(perPhoto * 0.4, Math.max(0, options?.transitionSec ?? 0.5));
  const transition = options?.transition ?? 'fade';
  const kenBurns = options?.kenBurns ?? true;

  const clips: SlideshowClipSpec[] = [];
  let cursor = 0;
  for (let i = 0; i < count; i++) {
    const startSec = Number(cursor.toFixed(2));
    const endSec = Number((cursor + perPhoto).toFixed(2));
    clips.push({index: i, durationSec: perPhoto, transition, kenBurns, startSec, endSec});
    cursor += Math.max(0.5, perPhoto - overlap);
  }
  const totalDurationSec = clips.length > 0 ? clips[clips.length - 1].endSec : 0;
  return {clips, totalDurationSec};
}

/**
 * O-2: Generates an FFmpeg filter_complex graph for Ken Burns slideshows whose transitions
 * (xfade) and total rendered duration match `buildSlideshowTimelineSpec` exactly.
 */
export function buildSlideshowFilterGraph(
  photoCount: number,
  options?: {
    perPhotoSec?: number;
    transitionSec?: number;
    transition?: SlideshowClipSpec['transition'];
    fps?: number;
    width?: number;
    height?: number;
  }
): {filterComplex: string; totalDurationSec: number; transitionSec: number} {
  const count = Math.max(0, photoCount);
  const perPhoto = Math.max(1, options?.perPhotoSec ?? 3);
  const overlap =
    count > 1 ? Math.min(perPhoto * 0.4, Math.max(0, options?.transitionSec ?? 0.5)) : 0;
  const transition = options?.transition ?? 'fade';
  const fps = Math.max(1, Math.round(options?.fps ?? 25));
  const outW = Math.max(16, Math.round((options?.width ?? 1280) / 2) * 2);
  const outH = Math.max(16, Math.round((options?.height ?? 720) / 2) * 2);
  const framesPerSlide = Math.max(fps, Math.round(perPhoto * fps));

  if (count === 0) {
    return {filterComplex: '', totalDurationSec: 0, transitionSec: 0};
  }

  const filterParts: string[] = [];
  for (let i = 0; i < count; i++) {
    const zoomExpr =
      i % 2 === 0
        ? `min(1.0+0.12*on/${framesPerSlide},1.12)`
        : `max(1.12-0.12*on/${framesPerSlide},1.0)`;
    filterParts.push(
      `[${i}:v]scale=${outW}:${outH}:force_original_aspect_ratio=decrease,pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,zoompan=z='${zoomExpr}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${framesPerSlide}:s=${outW}x${outH}:fps=${fps},settb=AVTB,fps=${fps},format=yuv420p[v${i}]`
    );
  }

  if (count === 1) {
    filterParts.push('[v0]null[vout]');
    return {filterComplex: filterParts.join(';'), totalDurationSec: Number(perPhoto.toFixed(2)), transitionSec: 0};
  }

  if (overlap <= 0) {
    const concatLabels = Array.from({length: count}, (_, i) => `[v${i}]`).join('');
    filterParts.push(`${concatLabels}concat=n=${count}:v=1:a=0[vout]`);
    return {
      filterComplex: filterParts.join(';'),
      totalDurationSec: Number((count * perPhoto).toFixed(2)),
      transitionSec: 0,
    };
  }

  const step = Math.max(0.5, perPhoto - overlap);
  let prevLabel = '[v0]';
  for (let i = 1; i < count; i++) {
    const offset = Number((i * step).toFixed(3));
    const outLabel = i === count - 1 ? '[vout]' : `[xf${i}]`;
    filterParts.push(
      `${prevLabel}[v${i}]xfade=transition=${transition}:duration=${Number(overlap.toFixed(3))}:offset=${offset}${outLabel}`
    );
    prevLabel = outLabel;
  }

  const totalDurationSec = Number(((count - 1) * step + perPhoto).toFixed(2));
  return {
    filterComplex: filterParts.join(';'),
    totalDurationSec,
    transitionSec: overlap,
  };
}

// ============================================================================
// VE-14: Blur / Solid Color Background Fill Filter (16:9 <-> 9:16 <-> 1:1)
// ============================================================================

export function buildBgFillFilter(
  targetWidth: number,
  targetHeight: number,
  mode: 'blur' | 'solid' = 'blur',
  solidColor = '#09090B'
): string {
  const w = Math.max(16, Math.round(targetWidth / 2) * 2);
  const h = Math.max(16, Math.round(targetHeight / 2) * 2);
  if (mode === 'solid') {
    const safeColor = /^#[0-9a-fA-F]{6}$/.test(solidColor) ? solidColor : '#09090B';
    return `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:color=${safeColor},setsar=1`;
  }
  return `split=2[bg][fg];[bg]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},boxblur=20:5[bgb];[fg]scale=${w}:${h}:force_original_aspect_ratio=decrease[fgs];[bgb][fgs]overlay=(W-w)/2:(H-h)/2,setsar=1`;
}

// ============================================================================
// N-01: Zero-Reencode Lossless Trim/Split (-c copy)
// ============================================================================

export function buildLosslessTrimArgs(
  inputPath: string,
  outputPath: string,
  startSec: number,
  endSec?: number
): string[] {
  const safeStart = Math.max(0, startSec);
  const args = ['-ss', safeStart.toFixed(3), '-i', inputPath];
  if (endSec !== undefined && endSec > safeStart) {
    args.push('-t', (endSec - safeStart).toFixed(3));
  }
  args.push('-c', 'copy', '-avoid_negative_ts', 'make_zero', '-movflags', '+faststart', '-y', outputPath);
  return args;
}

// ============================================================================
// N-02: A/V Sync Offset (-itsoffset) & Replace Audio Track
// ============================================================================

export function buildAvSyncShiftArgs(
  inputPath: string,
  outputPath: string,
  audioDelayMs: number
): string[] {
  const offsetSec = (audioDelayMs / 1000).toFixed(3);
  return [
    '-i',
    inputPath,
    '-itsoffset',
    offsetSec,
    '-i',
    inputPath,
    '-map',
    '0:v:0',
    '-map',
    '1:a:0?',
    '-c',
    'copy',
    '-y',
    outputPath,
  ];
}

export function buildReplaceAudioTrackArgs(
  videoPath: string,
  audioPath: string,
  outputPath: string,
  shortest = true
): string[] {
  const args = [
    '-i',
    videoPath,
    '-i',
    audioPath,
    '-map',
    '0:v:0',
    '-map',
    '1:a:0',
    '-c:v',
    'copy',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
  ];
  if (shortest) args.push('-shortest');
  args.push('-y', outputPath);
  return args;
}
