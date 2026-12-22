// Real Audio Blob Registry & Web Audio API RMS Waveform Extractor for Morph NLE

export interface RegisteredAudioEntry {
  blob: Blob;
  fileName: string;
  updatedAt: number;
}

const audioClipBlobRegistry = new Map<string, RegisteredAudioEntry>();

const MAX_MOOV_READ_BYTES = 28 * 1024 * 1024; // Safety cap for MP4 moov box slice

function getMaxWaveformDecodeBytes(): number {
  if (typeof navigator === 'undefined') return 260 * 1024 * 1024;
  const ua = navigator.userAgent || '';
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const devMem = (navigator as unknown as {deviceMemory?: number}).deviceMemory;
  if (isMobile) {
    if (typeof devMem === 'number' && devMem <= 3) return 160 * 1024 * 1024;
    return 260 * 1024 * 1024;
  }
  return 480 * 1024 * 1024;
}

const MAX_SILENCE_DECODE_BYTES = 220 * 1024 * 1024;

export function registerAudioClipBlob(clipId: string, blob: Blob, fileName?: string): void {
  if (!clipId || !blob) return;
  audioClipBlobRegistry.set(clipId, {
    blob,
    fileName: fileName || `${clipId}.webm`,
    updatedAt: Date.now(),
  });
}

export function getAudioClipBlob(clipId: string): RegisteredAudioEntry | undefined {
  return audioClipBlobRegistry.get(clipId);
}

export function getAllRegisteredAudioBlobs(): Map<string, RegisteredAudioEntry> {
  return new Map(audioClipBlobRegistry);
}

export function removeAudioClipBlob(clipId: string): void {
  audioClipBlobRegistry.delete(clipId);
}

export function clearAudioClipBlobs(): void {
  audioClipBlobRegistry.clear();
}

export function cloneAudioClipBlob(fromClipId: string, toClipId: string): void {
  const entry = audioClipBlobRegistry.get(fromClipId);
  if (!entry || !toClipId) return;
  audioClipBlobRegistry.set(toClipId, {
    blob: entry.blob,
    fileName: entry.fileName,
    updatedAt: Date.now(),
  });
}

function readFourCC(view: DataView, offset: number): string {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3)
  );
}

const MP4_TOP_LEVEL_BOXES = new Set([
  'ftyp',
  'moov',
  'mdat',
  'free',
  'skip',
  'wide',
  'pnot',
  'uuid',
  'meta',
]);

async function readMp4MoovSlice(blob: Blob): Promise<ArrayBuffer | null> {
  let offset = 0;
  for (let iter = 0; iter < 64 && offset + 8 <= blob.size; iter += 1) {
    const headerSlice = await blob
      .slice(offset, Math.min(blob.size, offset + 16))
      .arrayBuffer();
    if (headerSlice.byteLength < 8) return null;
    const view = new DataView(headerSlice);
    const size32 = view.getUint32(0, false);
    const type = readFourCC(view, 4);

    if (iter === 0 && !MP4_TOP_LEVEL_BOXES.has(type)) {
      return null;
    }

    let boxSize: number;
    if (size32 === 1) {
      if (headerSlice.byteLength < 16) return null;
      const hi = view.getUint32(8, false);
      const lo = view.getUint32(12, false);
      boxSize = hi * 4294967296 + lo;
    } else if (size32 === 0) {
      boxSize = blob.size - offset;
    } else {
      boxSize = size32;
    }

    if (!Number.isFinite(boxSize) || boxSize < 8) return null;

    if (type === 'moov') {
      if (boxSize > MAX_MOOV_READ_BYTES) return null;
      return blob.slice(offset, Math.min(blob.size, offset + boxSize)).arrayBuffer();
    }

    offset += boxSize;
  }
  return null;
}

function forEachMp4ChildBox(
  view: DataView,
  start: number,
  end: number,
  cb: (type: string, payloadStart: number, boxEnd: number) => void
): void {
  let offset = start;
  while (offset + 8 <= end) {
    const size32 = view.getUint32(offset, false);
    const type = readFourCC(view, offset + 4);
    let headerSize = 8;
    let boxSize: number;
    if (size32 === 1) {
      if (offset + 16 > end) break;
      const hi = view.getUint32(offset + 8, false);
      const lo = view.getUint32(offset + 12, false);
      boxSize = hi * 4294967296 + lo;
      headerSize = 16;
    } else if (size32 === 0) {
      boxSize = end - offset;
    } else {
      boxSize = size32;
    }
    if (!Number.isFinite(boxSize) || boxSize < headerSize) break;
    const boxEnd = Math.min(end, offset + boxSize);
    cb(type, offset + headerSize, boxEnd);
    offset = boxEnd;
  }
}

interface Mp4StszProbeResult {
  recognized: boolean;
  hasAudioTrack: boolean;
  bars: number[] | null;
}

/**
 * Ultra-fast (~15-30ms) MP4/MOV moov -> trak(soun) -> stsz audio energy extractor.
 * Jumps straight over giant `mdat` video payloads without reading video bytes, so even
 * 5+ minute / 300MB+ recordings render a real audio envelope immediately on open.
 */
async function extractMp4StszWaveform(
  blob: Blob,
  barCount: number
): Promise<Mp4StszProbeResult> {
  try {
    const moovBuf = await readMp4MoovSlice(blob);
    if (!moovBuf || moovBuf.byteLength < 16) {
      return {recognized: false, hasAudioTrack: false, bars: null};
    }

    const view = new DataView(moovBuf);
    const moovHeaderSize = view.getUint32(0, false) === 1 ? 16 : 8;
    let hasAudioTrack = false;
    let bestBars: number[] | null = null;
    const safeBars = Math.max(16, Math.min(240, barCount));

    forEachMp4ChildBox(view, moovHeaderSize, moovBuf.byteLength, (tType, tStart, tEnd) => {
      if (tType !== 'trak') return;
      let isAudioTrak = false;
      let stszPayloadStart = -1;
      let stszEnd = -1;

      forEachMp4ChildBox(view, tStart, tEnd, (mType, mStart, mEnd) => {
        if (mType !== 'mdia') return;
        forEachMp4ChildBox(view, mStart, mEnd, (cType, cStart, cEnd) => {
          if (cType === 'hdlr' && cStart + 12 <= cEnd) {
            if (readFourCC(view, cStart + 8) === 'soun') {
              isAudioTrak = true;
            }
          } else if (cType === 'minf') {
            forEachMp4ChildBox(view, cStart, cEnd, (nType, nStart, nEnd) => {
              if (nType !== 'stbl') return;
              forEachMp4ChildBox(view, nStart, nEnd, (sType, sStart, sEnd) => {
                if (sType === 'stsz') {
                  stszPayloadStart = sStart;
                  stszEnd = sEnd;
                }
              });
            });
          }
        });
      });

      if (!isAudioTrak) return;
      hasAudioTrack = true;
      if (bestBars || stszPayloadStart < 0 || stszPayloadStart + 12 > stszEnd) return;

      const defaultSampleSize = view.getUint32(stszPayloadStart + 4, false);
      const sampleCount = view.getUint32(stszPayloadStart + 8, false);
      if (defaultSampleSize !== 0 || sampleCount < 8) return;

      const entriesStart = stszPayloadStart + 12;
      const availableEntries = Math.min(
        sampleCount,
        Math.floor((stszEnd - entriesStart) / 4)
      );
      if (availableEntries < 8) return;

      const rawEnergy = new Array<number>(safeBars).fill(0);
      for (let b = 0; b < safeBars; b += 1) {
        const idxStart = Math.floor((b / safeBars) * availableEntries);
        const idxEnd = Math.max(
          idxStart + 1,
          Math.floor(((b + 1) / safeBars) * availableEntries)
        );
        const stride = Math.max(1, Math.floor((idxEnd - idxStart) / 96));
        let sum = 0;
        let peak = 0;
        let cnt = 0;
        for (let i = idxStart; i < idxEnd; i += stride) {
          const sz = view.getUint32(entriesStart + i * 4, false);
          sum += sz;
          if (sz > peak) peak = sz;
          cnt += 1;
        }
        const avg = cnt > 0 ? sum / cnt : 0;
        rawEnergy[b] = avg * 0.65 + peak * 0.35;
      }

      const sorted = [...rawEnergy].sort((a, b) => a - b);
      const lo = sorted[Math.floor(sorted.length * 0.05)] ?? 0;
      const hi = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.98))] ?? 0;
      if (hi <= lo * 1.04 || hi <= 4) return;

      const span = hi - lo;
      bestBars = rawEnergy.map((v) => {
        const norm = Math.max(0, Math.min(1, (v - lo * 0.85) / (span + lo * 0.15)));
        const curved = Math.pow(norm, 0.78);
        return Number(Math.min(0.96, Math.max(0.12, curved)).toFixed(3));
      });
    });

    return {recognized: true, hasAudioTrack, bars: bestBars};
  } catch {
    return {recognized: false, hasAudioTrack: false, bars: null};
  }
}

async function decodeLowRateAudioBuffer(arrayBuffer: ArrayBuffer): Promise<AudioBuffer | null> {
  if (typeof window === 'undefined') return null;

  // Prefer OfflineAudioContext at 8 kHz mono: ~12x less decoded PCM RAM and much faster
  // than a 48 kHz stereo hardware AudioContext (and works without user gesture).
  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as {webkitOfflineAudioContext?: typeof OfflineAudioContext})
      .webkitOfflineAudioContext;

  if (OfflineCtx) {
    let offline: OfflineAudioContext | null = null;
    try {
      offline = new OfflineCtx(1, 1, 8000);
    } catch {
      offline = null;
    }
    if (offline) {
      try {
        return await offline.decodeAudioData(arrayBuffer);
      } catch {
        return null;
      }
    }
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
  if (!AudioCtx) return null;

  let ctx: AudioContext | null = null;
  try {
    try {
      ctx = new AudioCtx({sampleRate: 8000});
    } catch {
      ctx = new AudioCtx();
    }
    return await ctx.decodeAudioData(arrayBuffer);
  } catch {
    return null;
  } finally {
    if (ctx) {
      await ctx.close().catch(() => {});
    }
  }
}

async function extractPcmRmsWaveform(
  blob: Blob,
  barCount: number
): Promise<number[] | null> {
  const maxBytes = getMaxWaveformDecodeBytes();
  if (!blob || blob.size < 128 || blob.size > maxBytes) {
    return null;
  }

  try {
    // Zero-copy pass: local ArrayBuffer is handed directly to decodeAudioData
    const arrayBuffer = await blob.arrayBuffer();
    const audioBuffer = await decodeLowRateAudioBuffer(arrayBuffer);
    if (!audioBuffer) return null;

    const channelCount = Math.min(2, audioBuffer.numberOfChannels);
    if (channelCount === 0 || audioBuffer.length === 0) {
      return null;
    }

    const totalSamples = audioBuffer.length;
    const safeBars = Math.max(16, Math.min(240, barCount));
    const samplesPerBar = Math.max(1, Math.floor(totalSamples / safeBars));
    // Subsample large buffers to keep extraction instant on mobile CPUs
    const stride = Math.max(1, Math.floor(samplesPerBar / 192));

    const channels: Float32Array[] = [];
    for (let ch = 0; ch < channelCount; ch++) {
      channels.push(audioBuffer.getChannelData(ch));
    }

    const rawRms: number[] = new Array(safeBars).fill(0);
    let maxRms = 0;

    for (let b = 0; b < safeBars; b++) {
      const start = b * samplesPerBar;
      const end = Math.min(totalSamples, start + samplesPerBar);
      let sumSq = 0;
      let count = 0;

      for (let i = start; i < end; i += stride) {
        let sample = 0;
        for (let ch = 0; ch < channelCount; ch++) {
          sample += channels[ch][i];
        }
        sample /= channelCount;
        sumSq += sample * sample;
        count++;
      }

      const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
      rawRms[b] = rms;
      if (rms > maxRms) maxRms = rms;
    }

    if (maxRms < 0.0003) {
      return null;
    }

    return rawRms.map((v) => {
      const norm = v / maxRms;
      const curved = Math.pow(Math.max(0, Math.min(1, norm)), 0.72);
      return Number(Math.min(0.98, Math.max(0.12, curved)).toFixed(3));
    });
  } catch {
    return null;
  }
}

/**
 * Progressive 2-stage waveform extractor:
 * 1) Instant (~15-30ms) MP4/MOV moov/stsz audio energy profile so even 5+ min / 300MB+
 *    videos paint immediately on open without waiting for full PCM decoding.
 * 2) Low-RAM 8 kHz mono OfflineAudioContext PCM RMS refinement in the background.
 *    If PCM decode is skipped (huge file) or fails, the real Stage-1 envelope is preserved.
 */
export async function extractRealAudioWaveformProgressive(
  blob: Blob,
  barCount = 88,
  onQuickBars?: (bars: number[]) => void
): Promise<number[] | null> {
  if (!blob || blob.size < 128) return null;

  const mp4Probe = await extractMp4StszWaveform(blob, barCount);
  if (mp4Probe.recognized && !mp4Probe.hasAudioTrack) {
    // Verified MP4 container with zero audio tracks — truthful instant silent state
    return null;
  }
  if (mp4Probe.bars && mp4Probe.bars.length > 0) {
    onQuickBars?.(mp4Probe.bars);
  }

  const pcmBars = await extractPcmRmsWaveform(blob, barCount);
  if (pcmBars && pcmBars.length > 0) {
    return pcmBars;
  }

  // Keep real MP4 stsz energy profile when PCM decode exceeds RAM limit or fails
  return mp4Probe.bars;
}

/**
 * Decodes real PCM samples from a video/audio Blob via low-RAM 8 kHz Web Audio API
 * (with MP4 stsz fallback for huge videos) and computes normalized RMS waveform bars.
 * Returns null safely if the file lacks an audio stream.
 */
export async function extractRealAudioWaveform(
  blob: Blob,
  barCount = 88
): Promise<number[] | null> {
  return extractRealAudioWaveformProgressive(blob, barCount);
}

/**
 * Analyzes real audio PCM energy in 100ms windows to detect silent pauses
 * suitable for one-tap Auto Silence Cut on mobile.
 */
export async function detectAudioSilences(
  blob: Blob,
  thresholdRms = 0.018,
  minSilenceSec = 0.65
): Promise<Array<{startSec: number; endSec: number}>> {
  if (!blob || blob.size < 128 || blob.size > MAX_SILENCE_DECODE_BYTES) {
    return [];
  }

  try {
    const arrayBuffer = await blob.arrayBuffer();
    const audioBuffer = await decodeLowRateAudioBuffer(arrayBuffer);
    if (!audioBuffer || audioBuffer.numberOfChannels === 0 || audioBuffer.length === 0) return [];

    const data = audioBuffer.getChannelData(0);
    const sr = audioBuffer.sampleRate;
    const winSec = 0.1;
    const winSamples = Math.max(128, Math.floor(sr * winSec));
    const stride = Math.max(1, Math.floor(winSamples / 128));

    const silences: Array<{startSec: number; endSec: number}> = [];
    let silenceStart: number | null = null;

    for (let offset = 0; offset < data.length; offset += winSamples) {
      const end = Math.min(data.length, offset + winSamples);
      let sumSq = 0;
      let n = 0;
      for (let i = offset; i < end; i += stride) {
        const s = data[i];
        sumSq += s * s;
        n++;
      }
      const rms = n > 0 ? Math.sqrt(sumSq / n) : 0;
      const tSec = offset / sr;

      if (rms < thresholdRms) {
        if (silenceStart === null) silenceStart = tSec;
      } else if (silenceStart !== null) {
        if (tSec - silenceStart >= minSilenceSec) {
          silences.push({
            startSec: Number(silenceStart.toFixed(2)),
            endSec: Number(tSec.toFixed(2)),
          });
        }
        silenceStart = null;
      }
    }

    if (silenceStart !== null) {
      const dur = data.length / sr;
      if (dur - silenceStart >= minSilenceSec) {
        silences.push({
          startSec: Number(silenceStart.toFixed(2)),
          endSec: Number(dur.toFixed(2)),
        });
      }
    }

    return silences;
  } catch {
    return [];
  }
}
