import {Capacitor} from '@capacitor/core';
import {
  ProjectFps,
  TimelineTextClip,
  TimelineVideoClip,
  clipTimelineDuration,
  getClipTrackIndex,
  snapToFrame,
  sourceOffsetToTimelineOffset,
} from './videoTimelineEngine';
import {CAPTION_FONTS} from './textFonts';
import {getOwnApiHeaders} from './serverApi';
import {hasNativeFfmpeg, runNativeFfmpeg} from './nativeBridge';

export type CaptionStylePresetId = 'classic' | 'reels' | 'highlight' | 'cinema' | 'karaoke';
export type CaptionDensityMode = 'standard' | 'short';

export interface CaptionLanguageOption {
  code: string;
  labelTr: string;
  labelEn: string;
}

export const CAPTION_SOURCE_LANGUAGES: CaptionLanguageOption[] = [
  {code: 'auto', labelTr: 'Otomatik Algıla', labelEn: 'Auto Detect'},
  {code: 'tr', labelTr: 'Türkçe', labelEn: 'Turkish'},
  {code: 'en', labelTr: 'İngilizce', labelEn: 'English'},
  {code: 'de', labelTr: 'Almanca', labelEn: 'German'},
  {code: 'es', labelTr: 'İspanyolca', labelEn: 'Spanish'},
  {code: 'fr', labelTr: 'Fransızca', labelEn: 'French'},
  {code: 'ru', labelTr: 'Rusça', labelEn: 'Russian'},
  {code: 'ar', labelTr: 'Arapça', labelEn: 'Arabic'},
];

export const CAPTION_TRANSLATE_LANGUAGES: CaptionLanguageOption[] = [
  {code: 'en', labelTr: 'İngilizce', labelEn: 'English'},
  {code: 'tr', labelTr: 'Türkçe', labelEn: 'Turkish'},
  {code: 'de', labelTr: 'Almanca', labelEn: 'German'},
  {code: 'es', labelTr: 'İspanyolca', labelEn: 'Spanish'},
  {code: 'fr', labelTr: 'Fransızca', labelEn: 'French'},
  {code: 'ru', labelTr: 'Rusça', labelEn: 'Russian'},
  {code: 'ar', labelTr: 'Arapça', labelEn: 'Arabic'},
];

export interface CaptionSegment {
  startSec: number;
  endSec: number;
  text: string;
}

export interface SpeechWindow {
  startSec: number;
  endSec: number;
}

export interface ExtractedCaptionAudio {
  audioBase64: string;
  mimeType: string;
  durationSec: number;
  speechWindows: SpeechWindow[];
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(''));
}

function encodeMonoPcm16Wav(samples: Float32Array, sampleRate: number): Uint8Array {
  const numSamples = samples.length;
  const dataBytes = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i += 1) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i += 1) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

/**
 * Detects spoken-energy intervals in mono PCM audio (used as an acoustic timing anchor
 * when transcription returns raw text or sparse timestamps).
 */
export function detectSpeechWindows(
  samples: Float32Array,
  sampleRate: number
): SpeechWindow[] {
  const totalSec = samples.length / sampleRate;
  if (totalSec <= 0.2) return [];

  const frameDur = 0.05; // 50ms windows
  const frameLen = Math.max(1, Math.floor(sampleRate * frameDur));
  const frameCount = Math.floor(samples.length / frameLen);
  if (frameCount === 0) return [];

  const energies = new Float32Array(frameCount);
  let maxRms = 0;
  for (let f = 0; f < frameCount; f += 1) {
    let sumSq = 0;
    const start = f * frameLen;
    for (let i = 0; i < frameLen; i += 1) {
      const v = samples[start + i];
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / frameLen);
    energies[f] = rms;
    if (rms > maxRms) maxRms = rms;
  }

  if (maxRms < 0.004) return [];
  const threshold = Math.max(0.012, maxRms * 0.11);

  const rawWindows: SpeechWindow[] = [];
  let inSpeech = false;
  let winStart = 0;
  let silenceFrames = 0;
  const maxHangFrames = 8; // 0.40s bridge across short breath pauses

  for (let f = 0; f < frameCount; f += 1) {
    if (energies[f] >= threshold) {
      if (!inSpeech) {
        inSpeech = true;
        winStart = Math.max(0, f * frameDur - 0.05);
      }
      silenceFrames = 0;
    } else if (inSpeech) {
      silenceFrames += 1;
      if (silenceFrames >= maxHangFrames) {
        const winEnd = Math.min(totalSec, (f - silenceFrames + 2) * frameDur);
        if (winEnd - winStart >= 0.22) {
          rawWindows.push({
            startSec: Number(winStart.toFixed(2)),
            endSec: Number(winEnd.toFixed(2)),
          });
        }
        inSpeech = false;
        silenceFrames = 0;
      }
    }
  }

  if (inSpeech) {
    const winEnd = Number(totalSec.toFixed(2));
    if (winEnd - winStart >= 0.2) {
      rawWindows.push({startSec: Number(winStart.toFixed(2)), endSec: winEnd});
    }
  }

  return rawWindows;
}

/**
 * Decodes a browser video/audio File and extracts a lightweight mono PCM WAV
 * suitable for fast server-side speech transcription.
 * [Roadmap Stage 3B] On Capacitor Android, uses native multi-core FFmpeg (`-vn -ac 1 -ar 16000`)
 * first so large videos never hit WebView AudioContext OOM limits.
 */
export async function extractMonoWavForTranscription(
  sourceFile: File | Blob,
  maxDurationSec = 360
): Promise<ExtractedCaptionAudio> {
  // [Roadmap Stage 3B] Native FFmpeg 16kHz mono extraction path for Android
  if (hasNativeFfmpeg()) {
    try {
      const extMatch =
        sourceFile instanceof File ? sourceFile.name.match(/\.([a-z0-9]{2,5})$/i)?.[1] : undefined;
      const inName = `cap_src.${(extMatch || 'mp4').toLowerCase()}`;
      const outName = 'cap_mono_16k.wav';
      const outputs = await runNativeFfmpeg({
        args: [
          '-i',
          inName,
          '-t',
          String(Math.max(1, Math.round(maxDurationSec))),
          '-vn',
          '-ac',
          '1',
          '-ar',
          '16000',
          '-c:a',
          'pcm_s16le',
          '-y',
          outName,
        ],
        inputFiles: [{name: inName, blob: sourceFile}],
        outputNames: [outName],
      });
      const wavBlob = outputs[0]?.blob;
      if (wavBlob && wavBlob.size > 44) {
        const rawBytes = new Uint8Array(await wavBlob.arrayBuffer());
        const sampleCount = Math.max(0, Math.floor((rawBytes.byteLength - 44) / 2));
        const view = new DataView(rawBytes.buffer, rawBytes.byteOffset, rawBytes.byteLength);
        const monoSamples = new Float32Array(sampleCount);
        let peak = 0;
        for (let i = 0; i < sampleCount; i += 1) {
          const s = view.getInt16(44 + i * 2, true) / 32768;
          monoSamples[i] = s;
          const abs = Math.abs(s);
          if (abs > peak) peak = abs;
        }
        if (peak >= 0.0025 && sampleCount > 1600) {
          const speechWindows = detectSpeechWindows(monoSamples, 16000);
          return {
            audioBase64: uint8ToBase64(rawBytes),
            mimeType: 'audio/wav',
            durationSec: Number((sampleCount / 16000).toFixed(3)),
            speechWindows,
          };
        }
      }
    } catch {
      // Fall through cleanly to Web AudioContext decoder
    }
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Tarayıcı ses çözümlemeyi (AudioContext) desteklemiyor.');
  }

  const isNative = isRunningInNativeLocalOrigin();
  const maxDecodeMb = isNative ? 120 : 220;
  const MAX_CAPTION_DECODE_BYTES = maxDecodeMb * 1024 * 1024;
  if (sourceFile.size > MAX_CAPTION_DECODE_BYTES) {
    throw new Error(
      `Video dosyası doğrudan ses çözümleme için çok büyük (${maxDecodeMb} MB sınırı). Önce sesi ayırıp veya Proxy oluşturup tekrar deneyin.`
    );
  }

  const arrayBuffer = await sourceFile.arrayBuffer();
  const decodeCtx = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    decoded = await decodeCtx.decodeAudioData(arrayBuffer);
  } catch {
    throw new Error('Bu videoda çözümlenebilir bir ses kanalı bulunamadı.');
  } finally {
    await decodeCtx.close().catch(() => {});
  }

  const clippedDur = Math.min(decoded.duration, maxDurationSec);
  if (clippedDur < 0.25) {
    throw new Error('Ses süresi otomatik altyazı için çok kısa.');
  }

  // Adaptive sample rate keeps WAV payload lean (< ~10 MB) even for 5-6 minute videos
  const targetRate = clippedDur <= 90 ? 16000 : clippedDur <= 210 ? 12000 : 8000;
  const targetLength = Math.max(1, Math.ceil(clippedDur * targetRate));

  const offlineCtx = new OfflineAudioContext(1, targetLength, targetRate);
  const srcNode = offlineCtx.createBufferSource();
  srcNode.buffer = decoded;
  srcNode.connect(offlineCtx.destination);
  srcNode.start(0, 0, clippedDur);

  const rendered = await offlineCtx.startRendering();
  const monoSamples = rendered.getChannelData(0);

  // Check if audio is essentially silent
  let peak = 0;
  for (let i = 0; i < monoSamples.length; i += 4) {
    const abs = Math.abs(monoSamples[i]);
    if (abs > peak) peak = abs;
  }
  if (peak < 0.0025) {
    throw new Error('Videonun sesi tamamen sessiz görünüyor; konuşma algılanamadı.');
  }

  const speechWindows = detectSpeechWindows(monoSamples, targetRate);
  const wavBytes = encodeMonoPcm16Wav(monoSamples, targetRate);
  const audioBase64 = uint8ToBase64(wavBytes);

  return {
    audioBase64,
    mimeType: 'audio/wav',
    durationSec: Number(clippedDur.toFixed(3)),
    speechWindows,
  };
}

export function getCaptionStylePatch(
  preset: CaptionStylePresetId
): Pick<
  TimelineTextClip,
  | 'fontFamily'
  | 'fontSize'
  | 'textColor'
  | 'bgEnabled'
  | 'bgColor'
  | 'strokeColor'
  | 'strokeWidth'
  | 'shadowEnabled'
  | 'align'
  | 'posY'
  | 'customPosX'
  | 'customPosY'
  | 'animation'
  | 'karaokeEnabled'
  | 'karaokeHighlightColor'
> {
  if (preset === 'karaoke') {
    return {
      fontFamily: CAPTION_FONTS[0].id,
      fontSize: 'lg',
      textColor: '#FFFFFF',
      bgEnabled: true,
      bgColor: 'rgba(10,12,18,0.72)',
      strokeColor: '#000000',
      strokeWidth: 2.5,
      shadowEnabled: true,
      align: 'center',
      posY: 'bottom',
      customPosX: 0.5,
      customPosY: 0.82,
      animation: 'pop',
      karaokeEnabled: true,
      karaokeHighlightColor: '#FACC15',
    };
  }
  if (preset === 'reels') {
    return {
      fontFamily: CAPTION_FONTS[0].id,
      fontSize: 'lg',
      textColor: '#FFFFFF',
      bgEnabled: false,
      bgColor: 'rgba(11,11,14,0.0)',
      strokeColor: '#000000',
      strokeWidth: 3,
      shadowEnabled: true,
      align: 'center',
      posY: 'bottom',
      customPosX: 0.5,
      customPosY: 0.8,
      animation: 'pop',
    };
  }
  if (preset === 'cinema') {
    return {
      fontFamily: CAPTION_FONTS[0].id,
      fontSize: 'md',
      textColor: '#F8FAFC',
      bgEnabled: false,
      bgColor: 'rgba(11,11,14,0.0)',
      strokeColor: '#000000',
      strokeWidth: 1.5,
      shadowEnabled: true,
      align: 'center',
      posY: 'bottom',
      customPosX: undefined,
      customPosY: undefined,
      animation: 'fade',
    };
  }
  if (preset === 'highlight') {
    return {
      fontFamily: CAPTION_FONTS[0].id,
      fontSize: 'lg',
      textColor: '#FACC15',
      bgEnabled: false,
      bgColor: 'rgba(0,0,0,0)',
      strokeColor: '#000000',
      strokeWidth: 2.5,
      shadowEnabled: true,
      align: 'center',
      posY: 'bottom',
      customPosX: undefined,
      customPosY: undefined,
      animation: 'pop',
    };
  }
  // classic broadcast / studio box
  return {
    fontFamily: CAPTION_FONTS[0].id,
    fontSize: 'md',
    textColor: '#FFFFFF',
    bgEnabled: true,
    bgColor: 'rgba(12,12,16,0.82)',
    strokeColor: '#000000',
    strokeWidth: 0,
    shadowEnabled: true,
    align: 'center',
    posY: 'bottom',
    customPosX: undefined,
    customPosY: undefined,
    animation: 'fade',
  };
}

/**
 * Maps source-file timestamps onto the edited V1 timeline when the primary video
 * has been trimmed/cut/repositioned; falls back cleanly to 1:1 when unedited.
 */
function mapSourceSegmentToTimeline(
  seg: CaptionSegment,
  primaryV1Clips: TimelineVideoClip[]
): CaptionSegment | null {
  if (primaryV1Clips.length === 0) return seg;

  // Fast path: single un-trimmed clip starting at 0 at 1x speed
  if (
    primaryV1Clips.length === 1 &&
    primaryV1Clips[0].sourceStart < 0.05 &&
    primaryV1Clips[0].timelineStart < 0.05 &&
    Math.abs((primaryV1Clips[0].speed || 1) - 1) < 0.01 &&
    (!primaryV1Clips[0].speedRamp || primaryV1Clips[0].speedRamp === 'none') &&
    !primaryV1Clips[0].reversed
  ) {
    return seg;
  }

  for (const clip of primaryV1Clips) {
    const overlapStart = Math.max(seg.startSec, clip.sourceStart);
    const overlapEnd = Math.min(seg.endSec, clip.sourceEnd);
    if (overlapEnd - overlapStart >= 0.15) {
      const totalTl = clipTimelineDuration(clip);
      const fwdStart = sourceOffsetToTimelineOffset(clip, overlapStart - clip.sourceStart);
      const fwdEnd = sourceOffsetToTimelineOffset(clip, overlapEnd - clip.sourceStart);
      const tlStart = clip.timelineStart + (clip.reversed ? totalTl - fwdEnd : fwdStart);
      const tlEnd = clip.timelineStart + (clip.reversed ? totalTl - fwdStart : fwdEnd);
      const maxEnd = clip.timelineStart + clipTimelineDuration(clip);
      return {
        startSec: Math.max(0, tlStart),
        endSec: Math.min(maxEnd, Math.max(tlStart + 0.35, tlEnd)),
        text: seg.text,
      };
    }
  }
  return null;
}

export function buildSubtitleTextClips(
  segments: CaptionSegment[],
  stylePreset: CaptionStylePresetId,
  fps: ProjectFps,
  videoClips: TimelineVideoClip[],
  primaryMediaId: string
): TimelineTextClip[] {
  const stylePatch = getCaptionStylePatch(stylePreset);
  const primaryV1 = videoClips
    .filter(
      (c) =>
        getClipTrackIndex(c) === 0 &&
        (!c.mediaId || c.mediaId === primaryMediaId)
    )
    .sort((a, b) => a.timelineStart - b.timelineStart);

  const mapped: CaptionSegment[] = [];
  for (const seg of segments) {
    const cleanText = seg.text.trim();
    if (!cleanText) continue;
    const projected = mapSourceSegmentToTimeline(
      {...seg, text: cleanText},
      primaryV1
    );
    if (projected) mapped.push(projected);
  }

  // Fallback if all segments fell outside heavily trimmed clips
  const finalList = mapped.length > 0 ? mapped : segments.filter((s) => s.text.trim().length > 0);
  finalList.sort((a, b) => a.startSec - b.startSec);

  const stamp = Date.now().toString(36).slice(-4);
  const results: TimelineTextClip[] = [];

  for (let i = 0; i < finalList.length; i += 1) {
    const cur = finalList[i];
    const next = finalList[i + 1];
    const startSec = snapToFrame(Math.max(0, cur.startSec), fps);
    let endSec = snapToFrame(Math.max(startSec + 0.4, cur.endSec), fps);
    if (next && endSec > next.startSec - 0.04) {
      endSec = Math.max(startSec + 0.35, snapToFrame(next.startSec - 0.04, fps));
    }
    const durationSec = Math.max(0.35, Number((endSec - startSec).toFixed(3)));

    results.push({
      id: `cap-${i + 1}-${stamp}`,
      text: cur.text.trim(),
      trackRow: 0,
      timelineStart: startSec,
      durationSec,
      ...stylePatch,
      wordTimings: buildWordTimingsForClip(cur.text.trim(), durationSec),
    });
  }

  return results;
}

/**
 * [Roadmap Stage 3B] Distributes word-level karaoke timings across a caption clip's duration
 * weighted by character count so active-word highlight stays synced to speech pacing.
 */
export function buildWordTimingsForClip(
  text: string,
  durationSec: number
): Array<{word: string; startOffsetSec: number; endOffsetSec: number}> {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const safeDur = Math.max(0.25, durationSec);
  const weights = words.map((w) => Math.max(2, w.replace(/[^\p{L}\p{N}]/gu, '').length || w.length));
  const totalWeight = weights.reduce((a, b) => a + b, 0) || words.length;
  let cursor = 0;
  return words.map((word, idx) => {
    const share = (weights[idx] / totalWeight) * safeDur;
    const startOffsetSec = Number(cursor.toFixed(3));
    cursor += share;
    const endOffsetSec = Number(
      (idx === words.length - 1 ? safeDur : Math.min(safeDur, cursor)).toFixed(3)
    );
    return {word, startOffsetSec, endOffsetSec};
  });
}

function hexToAssColor(hex: string, alpha = 0): string {
  const clean = (hex || '#FFFFFF').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, 'F').slice(0, 6);
  const r = full.slice(0, 2);
  const g = full.slice(2, 4);
  const b = full.slice(4, 6);
  const a = Math.max(0, Math.min(255, Math.round(alpha))).toString(16).padStart(2, '0').toUpperCase();
  return `&H${a}${b}${g}${r}`.toUpperCase();
}

function formatAssTimestamp(sec: number): string {
  const safe = Math.max(0, sec);
  const totalCs = Math.round(safe * 100);
  const h = Math.floor(totalCs / 360000);
  const m = Math.floor((totalCs % 360000) / 6000);
  const s = Math.floor((totalCs % 6000) / 100);
  const cs = totalCs % 100;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

/**
 * [Roadmap Stage 3B] Exports timeline captions as styled Advanced SubStation Alpha (.ass)
 * preserving colors, outline, alignment, and optional `{\k}` word-level karaoke timing tags.
 */
export function exportTextClipsToAss(
  textClips: TimelineTextClip[],
  playResX = 1080,
  playResY = 1920
): string {
  const sorted = [...textClips]
    .filter((c) => c.text.trim().length > 0)
    .sort((a, b) => a.timelineStart - b.timelineStart);
  if (sorted.length === 0) return '';

  const ref = sorted[0];
  const fontSizePx =
    ref.fontSize === 'xl' ? 76 : ref.fontSize === 'lg' ? 62 : ref.fontSize === 'sm' ? 38 : 50;
  const primaryCol = hexToAssColor(ref.textColor || '#FFFFFF', 0);
  const secondaryCol = hexToAssColor(ref.karaokeHighlightColor || '#FACC15', 0);
  const outlineCol = hexToAssColor(ref.strokeColor || '#000000', 0);
  const backCol = ref.bgEnabled ? '&H640A0C12' : '&H80000000';
  const alignment = ref.posY === 'top' ? 8 : ref.posY === 'center' ? 5 : 2;
  const outlineWidth = Math.max(1, Math.round(ref.strokeWidth || 2));

  const header = [
    '[Script Info]',
    'Title: MorphMobile Captions',
    'ScriptType: v4.00+',
    `PlayResX: ${Math.max(320, Math.round(playResX))}`,
    `PlayResY: ${Math.max(320, Math.round(playResY))}`,
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: MorphDefault,Arial,${fontSizePx},${primaryCol},${secondaryCol},${outlineCol},${backCol},-1,0,0,0,100,100,0,0,${ref.bgEnabled ? 3 : 1},${outlineWidth},${ref.shadowEnabled ? 2 : 0},${alignment},48,48,96,1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  const events = sorted.map((clip) => {
    const start = formatAssTimestamp(clip.timelineStart);
    const dur = Math.max(0.3, clip.durationSec);
    const end = formatAssTimestamp(clip.timelineStart + dur);
    let body = clip.text.trim().replace(/\r?\n/g, '\\N');
    if (clip.karaokeEnabled) {
      const timings =
        clip.wordTimings && clip.wordTimings.length > 0
          ? clip.wordTimings
          : buildWordTimingsForClip(clip.text, dur);
      body = timings
        .map((w) => {
          const cs = Math.max(5, Math.round((w.endOffsetSec - w.startOffsetSec) * 100));
          return `{\\kf${cs}}${w.word}`;
        })
        .join(' ');
    }
    return `Dialogue: 0,${start},${end},MorphDefault,,0,0,0,,${body}`;
  });

  return [...header, ...events].join('\n');
}

export async function downloadAssFile(
  textClips: TimelineTextClip[],
  baseFileName: string,
  playResX = 1080,
  playResY = 1920
): Promise<boolean> {
  const content = exportTextClipsToAss(textClips, playResX, playResY);
  if (!content.trim()) return false;
  const cleanBase = baseFileName.replace(/\.[^/.]+$/, '') || 'morph-subtitles';
  const blob = new Blob([content], {type: 'text/plain;charset=utf-8'});
  const {saveOrDownloadBlob} = await import('./nativeBridge');
  await saveOrDownloadBlob(blob, `${cleanBase}.ass`);
  return true;
}

/**
 * [Roadmap Stage 3B] Parses `.ass` / `.ssa` subtitle files into TimelineTextClip entries,
 * preserving word-level karaoke timings when `{\k}` / `{\kf}` tags are present.
 */
export function parseAssSubtitles(
  assContent: string,
  fps: ProjectFps = 30
): TimelineTextClip[] {
  const parseTs = (raw: string): number => {
    const m = raw.trim().match(/^(\d+):(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$/);
    if (!m) return 0;
    const h = Number(m[1]) || 0;
    const min = Number(m[2]) || 0;
    const sec = Number(m[3]) || 0;
    const fracRaw = m[4] || '0';
    const frac = fracRaw.length === 2 ? Number(fracRaw) / 100 : Number(fracRaw) / Math.pow(10, fracRaw.length);
    return h * 3600 + min * 60 + sec + frac;
  };

  const lines = assContent.replace(/\r\n/g, '\n').split('\n');
  const stylePatch = getCaptionStylePatch('classic');
  const stamp = Date.now().toString(36).slice(-4);
  const clips: TimelineTextClip[] = [];

  for (const rawLine of lines) {
    if (!rawLine.startsWith('Dialogue:')) continue;
    const rest = rawLine.slice('Dialogue:'.length).trim();
    const parts = rest.split(',');
    if (parts.length < 10) continue;
    const startSec = snapToFrame(parseTs(parts[1]), fps);
    const endSec = snapToFrame(parseTs(parts[2]), fps);
    const durationSec = Math.max(0.35, Number((endSec - startSec).toFixed(3)));
    const rawText = parts.slice(9).join(',').replace(/\\N/g, '\n').trim();
    const hasKaraokeTags = /\{\\k[fo]?\d+\}/i.test(rawText);
    const cleanText = rawText.replace(/\{[^}]*\}/g, '').trim();
    if (!cleanText) continue;

    let wordTimings: Array<{word: string; startOffsetSec: number; endOffsetSec: number}> | undefined;
    if (hasKaraokeTags) {
      wordTimings = [];
      let offset = 0;
      const re = /\{\\k[fo]?(\d+)\}([^{]*)/gi;
      let match: RegExpExecArray | null;
      while ((match = re.exec(rawText)) !== null) {
        const durWord = (Number(match[1]) || 10) / 100;
        const wText = match[2].trim();
        if (wText) {
          wordTimings.push({
            word: wText,
            startOffsetSec: Number(offset.toFixed(3)),
            endOffsetSec: Number((offset + durWord).toFixed(3)),
          });
        }
        offset += durWord;
      }
      if (wordTimings.length === 0) wordTimings = buildWordTimingsForClip(cleanText, durationSec);
    }

    clips.push({
      id: `ass-${clips.length + 1}-${stamp}`,
      text: cleanText,
      trackRow: 0,
      timelineStart: startSec,
      durationSec,
      ...stylePatch,
      karaokeEnabled: hasKaraokeTags,
      karaokeHighlightColor: '#FACC15',
      wordTimings: wordTimings ?? buildWordTimingsForClip(cleanText, durationSec),
    });
  }

  return clips.sort((a, b) => a.timelineStart - b.timelineStart);
}

function formatSrtTimestamp(sec: number): string {
  const safe = Math.max(0, sec);
  const totalMs = Math.round(safe * 1000);
  const hours = Math.floor(totalMs / 3_600_000);
  const mins = Math.floor((totalMs % 3_600_000) / 60_000);
  const secs = Math.floor((totalMs % 60_000) / 1000);
  const ms = totalMs % 1000;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function exportTextClipsToSrt(textClips: TimelineTextClip[]): string {
  const sorted = [...textClips]
    .filter((c) => c.text.trim().length > 0)
    .sort((a, b) => a.timelineStart - b.timelineStart);

  return sorted
    .map((clip, idx) => {
      const start = formatSrtTimestamp(clip.timelineStart);
      const end = formatSrtTimestamp(clip.timelineStart + Math.max(0.3, clip.durationSec));
      return `${idx + 1}\n${start} --> ${end}\n${clip.text.trim()}`;
    })
    .join('\n\n');
}

export async function downloadSrtFile(textClips: TimelineTextClip[], baseFileName: string): Promise<boolean> {
  const content = exportTextClipsToSrt(textClips);
  if (!content.trim()) return false;
  const cleanBase = baseFileName.replace(/\.[^/.]+$/, '') || 'morph-subtitles';
  const blob = new Blob([content], {type: 'text/plain;charset=utf-8'});
  const {saveOrDownloadBlob} = await import('./nativeBridge');
  await saveOrDownloadBlob(blob, `${cleanBase}.srt`);
  return true;
}

export async function downloadVttFile(textClips: TimelineTextClip[], baseFileName: string): Promise<boolean> {
  const srt = exportTextClipsToSrt(textClips);
  if (!srt.trim()) return false;
  const vttBody = srt.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
  const content = `WEBVTT\n\n${vttBody}`;
  const cleanBase = baseFileName.replace(/\.[^/.]+$/, '') || 'morph-subtitles';
  const blob = new Blob([content], {type: 'text/vtt;charset=utf-8'});
  const {saveOrDownloadBlob} = await import('./nativeBridge');
  await saveOrDownloadBlob(blob, `${cleanBase}.vtt`);
  return true;
}

function resolveCaptionApiUrl(path: string): string {
  const envBase =
    typeof import.meta !== 'undefined'
      ? String((import.meta as unknown as {env?: Record<string, string>}).env?.VITE_API_BASE_URL || '').trim()
      : '';
  let customBase = '';
  try {
    customBase = (localStorage.getItem('morph_api_base_url') || '').trim();
  } catch {
    customBase = '';
  }
  const base = (customBase || envBase).replace(/\/+$/, '');
  if (base) return `${base}${path}`;
  return path;
}

function isRunningInNativeLocalOrigin(): boolean {
  try {
    if (Capacitor.isNativePlatform()) return true;
  } catch {
    // Ignore if Capacitor bridge is unavailable
  }
  if (typeof window === 'undefined') return false;
  const proto = window.location?.protocol || '';
  return proto === 'capacitor:' || proto === 'file:';
}

export async function requestAutoCaptions(params: {
  audioBase64: string;
  mimeType: string;
  durationSec: number;
  language: string;
  density: CaptionDensityMode;
  speechWindows: SpeechWindow[];
}): Promise<{segments: CaptionSegment[]; rawText: string}> {
  const url = resolveCaptionApiUrl('/api/captions/transcribe');
  if (url.startsWith('/') && isRunningInNativeLocalOrigin()) {
    throw new Error(
      'Otomatik Altyazı sunucu bağlantısı gerektirir. Android uygulamasında bu özellik için geçerli bir sunucu adresi tanımlı olmalıdır; çevrimdışı modda SRT/VTT içe aktarabilirsiniz.'
    );
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('İnternet bağlantısı yok. Çevrimdışı modda SRT/VTT altyazı içe aktarabilirsiniz.');
  }
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: getOwnApiHeaders({'Content-Type': 'application/json'}),
      body: JSON.stringify(params),
    });
  } catch {
    throw new Error(
      'Altyazı sunucusuna ulaşılamadı. İnternet bağlantınızı veya sunucu durumunu kontrol edin.'
    );
  }
  const data = (await res.json().catch(() => ({}))) as {
    segments?: CaptionSegment[];
    rawText?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail || `Altyazı oluşturulamadı (HTTP ${res.status}).`);
  }
  return {
    segments: Array.isArray(data.segments) ? data.segments : [],
    rawText: typeof data.rawText === 'string' ? data.rawText : '',
  };
}

export async function requestTranslateCaptions(params: {
  segments: Array<{id: string; text: string}>;
  targetLanguage: string;
}): Promise<Array<{id: string; text: string}>> {
  const url = resolveCaptionApiUrl('/api/captions/translate');
  if (url.startsWith('/') && isRunningInNativeLocalOrigin()) {
    throw new Error(
      'Altyazı çevirisi sunucu bağlantısı gerektirir. Android uygulamasında geçerli bir sunucu adresi tanımlı olmalıdır.'
    );
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('İnternet bağlantısı yok; altyazı çevirisi yapılamadı.');
  }
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: getOwnApiHeaders({'Content-Type': 'application/json'}),
      body: JSON.stringify(params),
    });
  } catch {
    throw new Error('Çeviri sunucusuna ulaşılamadı. Bağlantınızı kontrol edin.');
  }
  const data = (await res.json().catch(() => ({}))) as {
    translations?: Array<{id: string; text: string}>;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail || `Altyazı çevirisi başarısız oldu (HTTP ${res.status}).`);
  }
  return Array.isArray(data.translations) ? data.translations : [];
}
