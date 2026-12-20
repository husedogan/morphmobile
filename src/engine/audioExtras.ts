// [CV-02, CV-08, N-07] Advanced Audio Conversion (FLAC/Opus/ALAC), Two-Pass LUFS Normalization, and Clipping/Spectrum Analyzer

export type ExtendedAudioCodecId = 'flac' | 'opus' | 'alac' | 'mp3' | 'aac' | 'wav';

export interface AudioConvertProfile {
  id: ExtendedAudioCodecId;
  labelTr: string;
  labelEn: string;
  ext: string;
  mime: string;
  lossless: boolean;
  defaultBitrateKbps?: number;
}

export const AUDIO_CONVERT_PROFILES: Record<ExtendedAudioCodecId, AudioConvertProfile> = {
  flac: {id: 'flac', labelTr: 'FLAC (Kayıpsız)', labelEn: 'FLAC (Lossless)', ext: 'flac', mime: 'audio/flac', lossless: true},
  opus: {id: 'opus', labelTr: 'Opus (Yüksek Verimlilik)', labelEn: 'Opus (High Efficiency)', ext: 'ogg', mime: 'audio/ogg', lossless: false, defaultBitrateKbps: 128},
  alac: {id: 'alac', labelTr: 'ALAC (Apple Kayıpsız)', labelEn: 'ALAC (Apple Lossless)', ext: 'm4a', mime: 'audio/mp4', lossless: true},
  mp3: {id: 'mp3', labelTr: 'MP3 (Evrensel)', labelEn: 'MP3 (Universal)', ext: 'mp3', mime: 'audio/mpeg', lossless: false, defaultBitrateKbps: 192},
  aac: {id: 'aac', labelTr: 'AAC (M4A)', labelEn: 'AAC (M4A)', ext: 'm4a', mime: 'audio/mp4', lossless: false, defaultBitrateKbps: 192},
  wav: {id: 'wav', labelTr: 'WAV (Sıkıştırmasız PCM)', labelEn: 'WAV (Uncompressed PCM)', ext: 'wav', mime: 'audio/wav', lossless: true},
};

export function buildAudioConvertArgs(
  inputPath: string,
  outputPath: string,
  codec: ExtendedAudioCodecId,
  options?: {bitrateKbps?: number; sampleRateHz?: number}
): string[] {
  const args = ['-i', inputPath, '-vn'];
  if (options?.sampleRateHz) {
    args.push('-ar', String(options.sampleRateHz));
  }
  const br = `${options?.bitrateKbps ?? AUDIO_CONVERT_PROFILES[codec].defaultBitrateKbps ?? 192}k`;
  switch (codec) {
    case 'flac':
      args.push('-c:a', 'flac', '-compression_level', '5');
      break;
    case 'opus':
      args.push('-c:a', 'libopus', '-b:a', br, '-vbr', 'on');
      break;
    case 'alac':
      args.push('-c:a', 'alac');
      break;
    case 'mp3':
      args.push('-c:a', 'libmp3lame', '-b:a', br);
      break;
    case 'aac':
      args.push('-c:a', 'aac', '-b:a', br);
      break;
    case 'wav':
      args.push('-c:a', 'pcm_s16le');
      break;
  }
  args.push('-y', outputPath);
  return args;
}

// ============================================================================
// CV-08: Two-Pass EBU R128 LUFS Loudness Normalizer (-14 / -16 / -23 LUFS)
// ============================================================================

export type LoudnessTargetId = 'youtube_spotify' | 'podcast' | 'broadcast_ebu';

export const LOUDNESS_TARGETS: Record<
  LoudnessTargetId,
  {id: LoudnessTargetId; labelTr: string; labelEn: string; targetI: number; targetTP: number; targetLRA: number}
> = {
  youtube_spotify: {id: 'youtube_spotify', labelTr: 'YouTube / Spotify (-14 LUFS)', labelEn: 'YouTube / Spotify (-14 LUFS)', targetI: -14, targetTP: -1.0, targetLRA: 11},
  podcast: {id: 'podcast', labelTr: 'Podcast / Konuşma (-16 LUFS)', labelEn: 'Podcast / Speech (-16 LUFS)', targetI: -16, targetTP: -1.0, targetLRA: 11},
  broadcast_ebu: {id: 'broadcast_ebu', labelTr: 'Yayın Standardı EBU (-23 LUFS)', labelEn: 'Broadcast EBU R128 (-23 LUFS)', targetI: -23, targetTP: -1.0, targetLRA: 7},
};

export interface LoudnormMeasuredStats {
  input_i: string;
  input_tp: string;
  input_lra: string;
  input_thresh: string;
  target_offset: string;
}

export function buildLoudnormPass1Args(inputPath: string, target: LoudnessTargetId): string[] {
  const t = LOUDNESS_TARGETS[target];
  return [
    '-i',
    inputPath,
    '-af',
    `loudnorm=I=${t.targetI}:TP=${t.targetTP}:LRA=${t.targetLRA}:print_format=json`,
    '-f',
    'null',
    '-',
  ];
}

export function parseLoudnormStats(ffmpegStderr: string): LoudnormMeasuredStats | null {
  const start = ffmpegStderr.lastIndexOf('{');
  const end = ffmpegStderr.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(ffmpegStderr.slice(start, end + 1)) as Record<string, unknown>;
    if (
      typeof parsed.input_i === 'string' &&
      typeof parsed.input_tp === 'string' &&
      typeof parsed.input_lra === 'string' &&
      typeof parsed.input_thresh === 'string' &&
      typeof parsed.target_offset === 'string'
    ) {
      return {
        input_i: parsed.input_i,
        input_tp: parsed.input_tp,
        input_lra: parsed.input_lra,
        input_thresh: parsed.input_thresh,
        target_offset: parsed.target_offset,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function buildLoudnormPass2Args(
  inputPath: string,
  outputPath: string,
  target: LoudnessTargetId,
  measured: LoudnormMeasuredStats,
  options?: {codec?: ExtendedAudioCodecId; bitrateKbps?: number; sampleRateHz?: number}
): string[] {
  const t = LOUDNESS_TARGETS[target];
  const filter =
    `loudnorm=I=${t.targetI}:TP=${t.targetTP}:LRA=${t.targetLRA}:` +
    `measured_I=${measured.input_i}:measured_TP=${measured.input_tp}:` +
    `measured_LRA=${measured.input_lra}:measured_thresh=${measured.input_thresh}:` +
    `offset=${measured.target_offset}:linear=true:print_format=summary`;
  const sr = options?.sampleRateHz ?? 48000;
  const args = ['-i', inputPath, '-vn', '-af', filter, '-ar', String(sr)];
  const codec = options?.codec;
  if (codec) {
    const br = `${options?.bitrateKbps ?? AUDIO_CONVERT_PROFILES[codec].defaultBitrateKbps ?? 192}k`;
    switch (codec) {
      case 'flac':
        args.push('-c:a', 'flac', '-compression_level', '5');
        break;
      case 'opus':
        args.push('-c:a', 'libopus', '-b:a', br, '-vbr', 'on');
        break;
      case 'alac':
        args.push('-c:a', 'alac');
        break;
      case 'mp3':
        args.push('-c:a', 'libmp3lame', '-b:a', br);
        break;
      case 'aac':
        args.push('-c:a', 'aac', '-b:a', br);
        break;
      case 'wav':
        args.push('-c:a', 'pcm_s16le');
        break;
    }
  }
  args.push('-y', outputPath);
  return args;
}

// ============================================================================
// N-07: Audio Clipping Detector & Spectrum Band Magnitude Analyzer
// ============================================================================

export interface ClippingEvent {
  startSec: number;
  endSec: number;
  peakLinear: number;
  sampleCount: number;
}

export interface AudioHealthReport {
  peakLinear: number;
  peakDbfs: number;
  rmsDbfs: number;
  clippedSampleCount: number;
  clippingEvents: ClippingEvent[];
  hasClipping: boolean;
}

export function detectAudioClipping(
  pcm: Float32Array,
  sampleRate: number,
  threshold = 0.99
): AudioHealthReport {
  let peakLinear = 0;
  let sumSq = 0;
  let clippedSampleCount = 0;
  const events: ClippingEvent[] = [];

  let inClip = false;
  let clipStartIdx = 0;
  let clipPeak = 0;

  for (let i = 0; i < pcm.length; i++) {
    const abs = Math.abs(pcm[i]);
    if (abs > peakLinear) peakLinear = abs;
    sumSq += pcm[i] * pcm[i];

    if (abs >= threshold) {
      clippedSampleCount += 1;
      if (!inClip) {
        inClip = true;
        clipStartIdx = i;
        clipPeak = abs;
      } else if (abs > clipPeak) {
        clipPeak = abs;
      }
    } else if (inClip) {
      inClip = false;
      const count = i - clipStartIdx;
      const startSec = Number((clipStartIdx / sampleRate).toFixed(3));
      const endSec = Number((i / sampleRate).toFixed(3));
      const prev = events[events.length - 1];
      if (prev && startSec - prev.endSec < 0.05) {
        prev.endSec = endSec;
        prev.peakLinear = Math.max(prev.peakLinear, clipPeak);
        prev.sampleCount += count;
      } else {
        events.push({startSec, endSec, peakLinear: Number(clipPeak.toFixed(4)), sampleCount: count});
      }
    }
  }
  if (inClip) {
    events.push({
      startSec: Number((clipStartIdx / sampleRate).toFixed(3)),
      endSec: Number((pcm.length / sampleRate).toFixed(3)),
      peakLinear: Number(clipPeak.toFixed(4)),
      sampleCount: pcm.length - clipStartIdx,
    });
  }

  const rms = Math.sqrt(sumSq / Math.max(1, pcm.length));
  const toDbfs = (v: number) => (v <= 1e-7 ? -120 : Number((20 * Math.log10(v)).toFixed(2)));

  return {
    peakLinear: Number(peakLinear.toFixed(4)),
    peakDbfs: toDbfs(peakLinear),
    rmsDbfs: toDbfs(rms),
    clippedSampleCount,
    clippingEvents: events,
    hasClipping: events.length > 0,
  };
}

/**
 * Pure-JS spectrum band analyzer (Goertzel / Hann-windowed DFT bins) for spectrogram rendering.
 * Returns normalized 0..1 magnitudes across `bandCount` frequency bins.
 */
export function computeSpectrumBands(
  pcmSlice: Float32Array,
  bandCount = 24
): number[] {
  const n = Math.min(256, pcmSlice.length);
  if (n < 8) return new Array(bandCount).fill(0);
  const bands: number[] = [];
  const half = Math.floor(n / 2);

  for (let b = 0; b < bandCount; b++) {
    const k = Math.max(1, Math.min(half - 1, Math.round(((b + 1) / bandCount) * (half - 1))));
    let re = 0;
    let im = 0;
    const step = (2 * Math.PI * k) / n;
    for (let i = 0; i < n; i++) {
      const hann = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
      const x = pcmSlice[i] * hann;
      re += x * Math.cos(step * i);
      im -= x * Math.sin(step * i);
    }
    const mag = Math.sqrt(re * re + im * im) / (n / 2);
    bands.push(Number(Math.min(1, mag).toFixed(4)));
  }
  return bands;
}
