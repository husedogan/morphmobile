import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Disc3,
  Download,
  Image as ImageIcon,
  Layers,
  Loader2,
  Mic,
  Music,
  Pause,
  Play,
  Redo2,
  RotateCcw,
  Scissors,
  Sliders,
  Square,
  Undo2,
  Upload,
  VolumeX,
  X,
} from 'lucide-react';
import {Lang} from '../data/i18n';
import {Prefs, formatBytes} from '../data/models';
import {useModalFocusTrap} from '../utils/focusTrap';
import {
  AUDIO_EFFECT_MODELS,
  AudioEffectModelId,
  AudioEffectQueueItem,
  AudioExportBitrate,
  AudioExportFormat,
  AudioExportSampleRate,
  EQ_FREQUENCIES,
  EQ_PRESETS,
  Id3Tags,
  SilenceSegment,
  applyPitchAndTempo,
  connectAudioEffectQueue,
  createAudioEffectQueueItem,
  decodeAudioBlob,
  detectSilenceSegments,
  estimateIntegratedLufs,
  exportAudioProBlob,
  exportTaggedMp3,
  extractWaveformPeaks,
  getAudioEffectModel,
  isValidMp3Blob,
  mergeOrMixAudioBuffers,
  processAudioStudio,
  readId3Tags,
  stripSilenceFromBuffer,
  trimAudioBuffer,
} from '../engine/audioProOps';
import {computeSpectrumBands, detectAudioClipping} from '../engine/audioExtras';

export type AudioStudioTab = 'waveform' | 'eq' | 'silence' | 'mix' | 'id3';

interface AudioProStudioProps {
  open: boolean;
  lang: Lang;
  prefs?: Prefs;
  initialFile?: File | null;
  initialTab?: AudioStudioTab;
  onClose: () => void;
  onExportBlob: (blob: Blob, fileName: string, toolLabel: string) => void;
}

// [Roadmap Stage 3B] Buffer snapshot for Undo / Redo stack
interface BufferSnapshot {
  buffer: AudioBuffer;
  trimStart: number;
  trimEnd: number;
  muteStart: number;
  muteEnd: number;
  labelTr: string;
  labelEn: string;
}

// [Roadmap Stage 3B] Live WebAudio graph handles for click-free real-time DSP & A/B bypass
interface LivePlaybackNodes {
  ctx: AudioContext;
  srcWet: AudioBufferSourceNode;
  srcDry: AudioBufferSourceNode | null;
  dryBypassGain: GainNode;
  wetBypassGain: GainNode;
  denoiseHp: BiquadFilterNode;
  denoiseShelf: BiquadFilterNode;
  denoiseLp: BiquadFilterNode;
  denoiseGateGain: GainNode;
  denoiseAnalyser: AnalyserNode;
  eqFilters: BiquadFilterNode[];
  fxIn: GainNode;
  fxOut: GainNode;
  fxConnectedOut: AudioNode;
  compressor: DynamicsCompressorNode;
  lufsGain: GainNode;
  duckAnalyser: AnalyserNode;
  duckGain: GainNode;
  wetGain: GainNode;
  analyser: AnalyserNode;
  startedAtCtx: number;
  startOffsetSec: number;
  effPreviewRate: number;
  usedOlaPreview: boolean;
  hasFadesOrMute: boolean;
}

const MAX_UNDO_HISTORY = 12;
// [Roadmap Stage 2 #8] Android WebView GPU max texture size protection (< 4096px)
const MAX_WAVEFORM_CANVAS_PX = 3840;

function fmtTime(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = (s % 60).toFixed(1).padStart(4, '0');
  return `${m}:${r}`;
}

export const AudioProStudio: React.FC<AudioProStudioProps> = ({
  open,
  lang,
  prefs,
  initialFile = null,
  initialTab = 'waveform',
  onClose,
  onExportBlob,
}) => {
  const isTr = lang === 'tr';
  const [tab, setTab] = useState<AudioStudioTab>(initialTab);
  const [file, setFile] = useState<File | null>(initialFile);
  const [buffer, setBuffer] = useState<AudioBuffer | null>(null);
  const [peaks, setPeaks] = useState<Float32Array | null>(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Waveform trim, zoom & fade
  const [waveZoom, setWaveZoom] = useState<1 | 2 | 4 | 8>(1);
  const [exportFormat, setExportFormat] = useState<AudioExportFormat>('wav');
  // [Roadmap Stage 4] Multi-format bitrate & sample rate selectors
  const [exportBitrate, setExportBitrate] = useState<AudioExportBitrate>(192);
  const [exportSampleRate, setExportSampleRate] = useState<AudioExportSampleRate>(44100);
  const [exportStep, setExportStep] = useState('');
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [fadeIn, setFadeIn] = useState(0);
  const [fadeOut, setFadeOut] = useState(0);
  const [muteEnabled, setMuteEnabled] = useState(false);
  const [muteStart, setMuteStart] = useState(0);
  const [muteEnd, setMuteEnd] = useState(0);

  // [Roadmap Stage 3B] Undo / Redo history for destructive buffer operations
  const [undoStack, setUndoStack] = useState<BufferSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<BufferSnapshot[]>([]);

  // [Roadmap Stage 1 #4] Track whether loaded file is genuinely MP3 for ID3 export
  const [isSourceValidMp3, setIsSourceValidMp3] = useState(true);

  const expAudioLiveDspPreview = prefs?.expAudioLiveDspPreview !== false;
  const expAudioMultiFormatExport = prefs?.expAudioMultiFormatExport !== false;

  // Playback & 1-tap Live A/B Bypass
  const [playing, setPlaying] = useState(false);
  const [playhead, setPlayhead] = useState(0);
  const [abBypass, setAbBypass] = useState(false);
  const playheadRef = useRef(0);
  const playheadLineRef = useRef<HTMLDivElement>(null);
  const waveContainerRef = useRef<HTMLDivElement>(null);
  const [waveResizeTick, setWaveResizeTick] = useState(0);
  const playCtxRef = useRef<AudioContext | null>(null);
  const liveNodesRef = useRef<LivePlaybackNodes | null>(null);
  const playRafRef = useRef<number>(0);
  const pitchTempoCacheRef = useRef<{
    key: string;
    buffer: AudioBuffer;
  } | null>(null);

  // DSP: EQ, Effect Processing Queue, Denoise, Compressor, Normalize
  const [eqBands, setEqBands] = useState<number[]>(() => [...EQ_PRESETS.flat.bands]);
  const [effectQueue, setEffectQueue] = useState<AudioEffectQueueItem[]>(() =>
    (prefs?.proAudioEffectQueue ?? []).map((id) => createAudioEffectQueueItem(id))
  );
  const [denoiseStrength, setDenoiseStrength] = useState(0);
  const denoiseStrengthRef = useRef(0);
  denoiseStrengthRef.current = denoiseStrength;
  const abBypassRef = useRef(false);
  abBypassRef.current = abBypass;
  const expAudioLiveDspPreviewRef = useRef(expAudioLiveDspPreview);
  expAudioLiveDspPreviewRef.current = expAudioLiveDspPreview;
  const [compressorEnabled, setCompressorEnabled] = useState(false);
  const [normalizeEnabled, setNormalizeEnabled] = useState(true);
  const [targetLufs, setTargetLufs] = useState<number | null>(null);
  const [ditherEnabled, setDitherEnabled] = useState(true);
  const [autoDucking, setAutoDucking] = useState(false);
  const autoDuckingRef = useRef(false);
  autoDuckingRef.current = autoDucking;
  const [gain, setGain] = useState(1);
  const [pitchSemitones, setPitchSemitones] = useState(0);
  const [tempoRate, setTempoRate] = useState(1);
  const measuredLufs = useMemo(() => (buffer ? estimateIntegratedLufs(buffer) : null), [buffer]);
  const measuredPeak = useMemo(() => {
    if (!buffer || buffer.numberOfChannels === 0) return 0;
    let peak = 0;
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const ch = buffer.getChannelData(c);
      const step = Math.max(1, Math.floor(ch.length / 24000));
      for (let i = 0; i < ch.length; i += step) {
        const a = Math.abs(ch[i]);
        if (a > peak) peak = a;
      }
    }
    return peak;
  }, [buffer]);
  const computeLiveLufsGain = useCallback((): number => {
    if (!expAudioLiveDspPreview || !normalizeEnabled) return 1;
    if (typeof targetLufs !== 'number' || !Number.isFinite(targetLufs)) return 1;
    if (measuredLufs === null || measuredLufs <= -55 || measuredPeak <= 0.001) return 1;
    const deltaDb = Math.max(-18, Math.min(18, targetLufs - measuredLufs));
    const lufsLinear = Math.pow(10, deltaDb / 20);
    return Math.max(0.05, Math.min(lufsLinear, 0.891 / measuredPeak));
  }, [expAudioLiveDspPreview, normalizeEnabled, targetLufs, measuredLufs, measuredPeak]);
  // [N-07] Clipping health report & 24-band Hann-windowed spectrum preview
  const audioHealth = useMemo(() => {
    if (!buffer || buffer.numberOfChannels === 0) return null;
    try {
      return detectAudioClipping(buffer.getChannelData(0), buffer.sampleRate);
    } catch {
      return null;
    }
  }, [buffer]);
  const spectrumBands = useMemo(() => {
    if (!buffer || buffer.numberOfChannels === 0) return [] as number[];
    try {
      const ch = buffer.getChannelData(0);
      const center = Math.min(Math.max(0, Math.floor(ch.length / 2) - 128), Math.max(0, ch.length - 256));
      return computeSpectrumBands(ch.subarray(center, center + 256), 24);
    } catch {
      return [] as number[];
    }
  }, [buffer]);

  // Microphone Recording
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordTimerRef = useRef<number | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);

  // Audio Merge / Overlay Mix + Sidechain Ducking & Track-2 Offset
  const [mixFile, setMixFile] = useState<File | null>(null);
  const [mixMode, setMixMode] = useState<'append' | 'mix'>('append');
  const [mixGain, setMixGain] = useState(0.85);
  // [Roadmap Stage 3B] Track 2 start offset & real sidechain ducking controls
  const [mixOffsetSec, setMixOffsetSec] = useState(0);
  const [mixSidechainDuck, setMixSidechainDuck] = useState(false);
  const [mixDuckDepthDb, setMixDuckDepthDb] = useState(12);
  const [mixing, setMixing] = useState(false);
  const [mixNotice, setMixNotice] = useState('');

  // Silence Remover
  const [removeSilence, setRemoveSilence] = useState(false);
  const [silenceDb, setSilenceDb] = useState(-36);
  const [silenceMinSec, setSilenceMinSec] = useState(0.5);

  // ID3 Tags
  const [id3, setId3] = useState<Id3Tags>({title: '', artist: '', album: '', year: '', genre: ''});

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const vuCanvasRef = useRef<HTMLCanvasElement>(null);
  const dragHandleRef = useRef<'start' | 'end' | 'scrub' | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const mixFileInputRef = useRef<HTMLInputElement>(null);

  const stopRecording = () => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    const mr = mediaRecorderRef.current;
    if (mr && mr.state !== 'inactive') {
      try {
        mr.stop();
      } catch {
        // Ignore stop errors
      }
    }
    mediaRecorderRef.current = null;
    const stream = mediaStreamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    setRecording(false);
  };

  const toggleRecording = async () => {
    if (recording) {
      stopRecording();
      return;
    }
    setErrorMsg('');
    stopPlayback();
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setErrorMsg(
        isTr
          ? 'Bu cihaz veya tarayıcı mikrofon kaydını desteklemiyor.'
          : 'Microphone recording is not supported on this device or browser.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      mediaStreamRef.current = stream;
      const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const chosenMime =
        typeof MediaRecorder !== 'undefined'
          ? mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? ''
          : '';
      const recorder = chosenMime
        ? new MediaRecorder(stream, {mimeType: chosenMime})
        : new MediaRecorder(stream);
      recordChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const chunks = recordChunksRef.current;
        recordChunksRef.current = [];
        stream.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
        if (chunks.length > 0) {
          const mime = recorder.mimeType || chosenMime || 'audio/webm';
          const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
          const blob = new Blob(chunks, {type: mime});
          const stamp = new Date().toTimeString().slice(0, 8).replace(/:/g, '');
          const recordedFile = new File([blob], `mikrofon-kayit-${stamp}.${ext}`, {type: mime});
          setFile(recordedFile);
          setTab('waveform');
        }
      };
      mediaRecorderRef.current = recorder;
      setRecordSec(0);
      setRecording(true);
      const started = Date.now();
      recordTimerRef.current = window.setInterval(() => {
        setRecordSec((Date.now() - started) / 1000);
      }, 250);
      recorder.start(250);
    } catch {
      stopRecording();
      setErrorMsg(
        isTr
          ? 'Mikrofon erişimi reddedildi veya başlatılamadı.'
          : 'Microphone permission was denied or could not start.'
      );
    }
  };

  useEffect(() => {
    return () => {
      stopRecording();
    };
  }, []);

  // [Roadmap Stage 3B] Undo / Redo snapshot helpers for destructive buffer operations
  const pushUndoSnapshot = useCallback(
    (labelTr: string, labelEn: string) => {
      if (!buffer) return;
      setUndoStack((prev) => [
        ...prev.slice(-(MAX_UNDO_HISTORY - 1)),
        {buffer, trimStart, trimEnd, muteStart, muteEnd, labelTr, labelEn},
      ]);
      setRedoStack([]);
    },
    [buffer, trimStart, trimEnd, muteStart, muteEnd]
  );

  const applyBufferSnapshot = useCallback((snap: BufferSnapshot) => {
    pitchTempoCacheRef.current = null;
    setBuffer(snap.buffer);
    setPeaks(extractWaveformPeaks(snap.buffer, 1040));
    setTrimStart(Math.max(0, Math.min(snap.trimStart, snap.buffer.duration)));
    setTrimEnd(Math.max(0.1, Math.min(snap.trimEnd, snap.buffer.duration)));
    setMuteStart(Math.max(0, Math.min(snap.muteStart, snap.buffer.duration)));
    setMuteEnd(Math.max(0, Math.min(snap.muteEnd, snap.buffer.duration)));
    playheadRef.current = 0;
    setPlayhead(0);
  }, []);

  const handleUndo = () => {
    if (undoStack.length === 0 || !buffer) return;
    stopPlayback();
    const target = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [
      ...prev.slice(-(MAX_UNDO_HISTORY - 1)),
      {
        buffer,
        trimStart,
        trimEnd,
        muteStart,
        muteEnd,
        labelTr: target.labelTr,
        labelEn: target.labelEn,
      },
    ]);
    applyBufferSnapshot(target);
  };

  const handleRedo = () => {
    if (redoStack.length === 0 || !buffer) return;
    stopPlayback();
    const target = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [
      ...prev.slice(-(MAX_UNDO_HISTORY - 1)),
      {
        buffer,
        trimStart,
        trimEnd,
        muteStart,
        muteEnd,
        labelTr: target.labelTr,
        labelEn: target.labelEn,
      },
    ]);
    applyBufferSnapshot(target);
  };

  const handleApplyTrimToBuffer = () => {
    if (!buffer) return;
    if (trimStart <= 0.05 && trimEnd >= buffer.duration - 0.05) return;
    stopPlayback();
    pushUndoSnapshot('Kesim', 'Trim');
    const trimmed = trimAudioBuffer(buffer, trimStart, trimEnd);
    pitchTempoCacheRef.current = null;
    setBuffer(trimmed);
    setPeaks(extractWaveformPeaks(trimmed, 1040));
    setTrimStart(0);
    setTrimEnd(trimmed.duration);
    setMuteStart(trimmed.duration * 0.35);
    setMuteEnd(trimmed.duration * 0.5);
    playheadRef.current = 0;
    setPlayhead(0);
  };

  const handleApplySilenceCutToBuffer = () => {
    if (!buffer || silenceSegments.length === 0) return;
    stopPlayback();
    pushUndoSnapshot('Sessizlik Kesimi', 'Silence Cut');
    const stripped = stripSilenceFromBuffer(buffer, silenceSegments);
    pitchTempoCacheRef.current = null;
    setBuffer(stripped);
    setPeaks(extractWaveformPeaks(stripped, 1040));
    setTrimStart(0);
    setTrimEnd(stripped.duration);
    setMuteStart(stripped.duration * 0.35);
    setMuteEnd(stripped.duration * 0.5);
    setRemoveSilence(false);
    playheadRef.current = 0;
    setPlayhead(0);
  };

  const handleApplyMix = async () => {
    if (!buffer || !mixFile) return;
    setMixing(true);
    setErrorMsg('');
    setMixNotice('');
    try {
      stopPlayback();
      const secBuf = await decodeAudioBlob(mixFile);
      pushUndoSnapshot(
        mixMode === 'append' ? 'Birleştirme' : mixSidechainDuck ? 'Sidechain Miks' : 'Miks',
        mixMode === 'append' ? 'Append' : mixSidechainDuck ? 'Sidechain Mix' : 'Mix'
      );
      const merged = mergeOrMixAudioBuffers(buffer, secBuf, mixMode, mixGain, {
        secondaryOffsetSec: mixMode === 'mix' ? mixOffsetSec : 0,
        sidechainDucking: mixMode === 'mix' ? mixSidechainDuck : false,
        duckDepthDb: mixDuckDepthDb,
      });
      pitchTempoCacheRef.current = null;
      setBuffer(merged);
      setPeaks(extractWaveformPeaks(merged, 1040));
      setTrimStart(0);
      setTrimEnd(merged.duration);
      setMuteStart(merged.duration * 0.35);
      setMuteEnd(merged.duration * 0.5);
      playheadRef.current = 0;
      setPlayhead(0);
      setMixNotice(
        isTr
          ? `${mixMode === 'append' ? 'Uç uca birleştirildi' : mixSidechainDuck ? 'Sidechain ducking ile mikslendi' : 'Üst üste mikslendi'} (${fmtTime(merged.duration)}). Şimdi önizleyebilir veya geri alabilirsiniz.`
          : `${mixMode === 'append' ? 'Appended' : mixSidechainDuck ? 'Mixed with sidechain ducking' : 'Mixed'} (${fmtTime(merged.duration)}). Ready to preview or undo.`
      );
    } catch {
      setErrorMsg(
        isTr
          ? 'İkinci ses dosyası çözümlenemedi. Geçerli bir ses dosyası seçin.'
          : 'Could not decode secondary audio file. Please pick a valid audio file.'
      );
    } finally {
      setMixing(false);
    }
  };

  const toggleEffectInQueue = (id: AudioEffectModelId) => {
    setEffectQueue((prev) => {
      const exists = prev.some((item) => item.id === id);
      if (exists) return prev.filter((item) => item.id !== id);
      return [...prev, createAudioEffectQueueItem(id)];
    });
  };

  const moveQueuedEffect = (index: number, delta: -1 | 1) => {
    setEffectQueue((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      if (initialFile) setFile(initialFile);
      if (prefs) {
        const presetKey = prefs.proAudioDefaultEq ?? 'flat';
        const preset = EQ_PRESETS[presetKey] ?? EQ_PRESETS.flat;
        setEqBands([...preset.bands]);
        setEffectQueue((prefs.proAudioEffectQueue ?? []).map((id) => createAudioEffectQueueItem(id)));
        setNormalizeEnabled(prefs.proAudioNormalizeDefault !== false);
        setCompressorEnabled(Boolean(prefs.proAudioCompressorDefault));
        if (typeof prefs.proAudioSilenceThresholdDb === 'number') {
          setSilenceDb(prefs.proAudioSilenceThresholdDb);
        }
      }
    } else {
      stopPlayback();
      stopRecording();
    }
  }, [
    open,
    initialFile,
    initialTab,
    prefs?.proAudioDefaultEq,
    prefs?.proAudioEffectQueue,
    prefs?.proAudioNormalizeDefault,
    prefs?.proAudioCompressorDefault,
    prefs?.proAudioSilenceThresholdDb,
  ]);

  // Decode audio & read ID3 tags when file changes
  useEffect(() => {
    if (!open || !file) return;
    let cancelled = false;
    setLoading(true);
    setErrorMsg('');
    stopPlayback();

    (async () => {
      try {
        const [decoded, tags, validMp3] = await Promise.all([
          decodeAudioBlob(file),
          readId3Tags(file, file.name),
          isValidMp3Blob(file, file.name),
        ]);
        if (cancelled) {
          if (tags.coverDataUrl && tags.coverDataUrl.startsWith('blob:')) {
            URL.revokeObjectURL(tags.coverDataUrl);
          }
          return;
        }
        pitchTempoCacheRef.current = null;
        setUndoStack([]);
        setRedoStack([]);
        setIsSourceValidMp3(validMp3);
        setExportSampleRate(decoded.sampleRate === 48000 ? 48000 : 44100);
        setBuffer(decoded);
        setPeaks(extractWaveformPeaks(decoded, 1040));
        setWaveZoom(1);
        setTrimStart(0);
        setTrimEnd(decoded.duration);
        setMuteStart(decoded.duration * 0.35);
        setMuteEnd(decoded.duration * 0.5);
        playheadRef.current = 0;
        setPlayhead(0);
        setId3((prev) => {
          if (prev.coverDataUrl && prev.coverDataUrl !== tags.coverDataUrl && prev.coverDataUrl.startsWith('blob:')) {
            URL.revokeObjectURL(prev.coverDataUrl);
          }
          return tags;
        });
      } catch (e) {
        if (!cancelled) {
          setErrorMsg(
            isTr
              ? 'Ses dosyası çözümlenemedi. Geçerli bir MP3/WAV/M4A/OGG dosyası seçin.'
              : 'Could not decode audio file. Please pick a valid MP3/WAV/M4A/OGG file.'
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [file, open]);

  const silenceSegments: SilenceSegment[] = useMemo(() => {
    if (!buffer) return [];
    return detectSilenceSegments(buffer, silenceDb, silenceMinSec);
  }, [buffer, silenceDb, silenceMinSec]);

  const totalSilenceSec = useMemo(
    () => silenceSegments.reduce((s, seg) => s + (seg.endSec - seg.startSec), 0),
    [silenceSegments]
  );

  // [Roadmap Stage 2 #8] ResizeObserver for crisp waveform canvas redraw on layout/zoom changes
  useEffect(() => {
    const el = waveContainerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      setWaveResizeTick((t) => t + 1);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, tab, buffer]);

  // [Roadmap Stage 1 #10 & Stage 2 #8] Draw Waveform Canvas (reads getComputedStyle(canvas), capped <= 3840px, decoupled from 60fps playhead)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !peaks || !buffer) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(240, Math.floor(rect.width));
    const h = Math.max(120, Math.floor(rect.height));
    const rawDpr = Math.min(2, window.devicePixelRatio || 1);
    // Cap backing pixel width to <= 3840px so Android WebView never exceeds 4096px GPU max texture size
    const scaleX = Math.min(rawDpr, MAX_WAVEFORM_CANVAS_PX / Math.max(1, w));
    const backingW = Math.max(1, Math.min(MAX_WAVEFORM_CANVAS_PX, Math.floor(w * scaleX)));
    const backingH = Math.max(1, Math.min(MAX_WAVEFORM_CANVAS_PX, Math.floor(h * rawDpr)));
    if (canvas.width !== backingW || canvas.height !== backingH) {
      canvas.width = backingW;
      canvas.height = backingH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(backingW / w, 0, 0, backingH / h, 0, 0);

    // [Roadmap Stage 1 #10] Read from canvas itself so .morph-studio-dark tokens apply even in Light Mode
    const cs = typeof window !== 'undefined' ? getComputedStyle(canvas) : null;
    const bgInset = cs?.getPropertyValue('--inset').trim() || '#0c111a';
    const accent = cs?.getPropertyValue('--accent').trim() || '#f0788a';
    const accentInk = cs?.getPropertyValue('--accent-ink').trim() || '#0c111a';
    const ink = cs?.getPropertyValue('--ink').trim() || '#f8fafc';
    const danger = cs?.getPropertyValue('--danger').trim() || '#f43f5e';

    ctx.fillStyle = bgInset;
    ctx.fillRect(0, 0, w, h);

    const dur = Math.max(0.01, buffer.duration);
    const xStart = (trimStart / dur) * w;
    const xEnd = (trimEnd / dur) * w;

    // Highlight silence segments
    if (tab === 'silence' || removeSilence) {
      ctx.save();
      ctx.globalAlpha = 0.24;
      ctx.fillStyle = danger;
      for (const seg of silenceSegments) {
        const sx = (seg.startSec / dur) * w;
        const ex = (seg.endSec / dur) * w;
        ctx.fillRect(sx, 0, Math.max(2, ex - sx), h);
      }
      ctx.restore();
    }

    // Mute region highlight
    if (muteEnabled && muteEnd > muteStart) {
      ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
      ctx.fillRect((muteStart / dur) * w, 0, ((muteEnd - muteStart) / dur) * w, h);
    }

    // Waveform bars
    const barW = w / peaks.length;
    const midY = h / 2;
    for (let i = 0; i < peaks.length; i++) {
      const x = i * barW;
      const inRange = x >= xStart && x <= xEnd;
      const barH = Math.max(3, peaks[i] * (h * 0.86));
      ctx.fillStyle = inRange ? accent : 'rgba(148, 163, 184, 0.28)';
      ctx.fillRect(x, midY - barH / 2, Math.max(1.5, barW - 0.8), barH);
    }

    // Dim outside trim
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(0, 0, xStart, h);
    ctx.fillRect(xEnd, 0, w - xEnd, h);

    // Visual Fade In & Fade Out Curves over waveform
    const trimSpanPx = Math.max(0, xEnd - xStart);
    if (fadeIn > 0.05 && trimSpanPx > 4) {
      const fiW = Math.min(trimSpanPx * 0.5, (fadeIn / dur) * w);
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.beginPath();
      ctx.moveTo(xStart, 0);
      ctx.lineTo(xStart + fiW, 0);
      ctx.lineTo(xStart, h);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(xStart, h - 2);
      ctx.lineTo(xStart + fiW, 4);
      ctx.stroke();

      if (fiW >= 24) {
        ctx.fillStyle = ink;
        ctx.font = 'bold 9px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText(`IN ${fadeIn.toFixed(1)}s`, xStart + 6, 15);
      }
      ctx.restore();
    }
    if (fadeOut > 0.05 && trimSpanPx > 4) {
      const foW = Math.min(trimSpanPx * 0.5, (fadeOut / dur) * w);
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.beginPath();
      ctx.moveTo(xEnd, 0);
      ctx.lineTo(xEnd - foW, 0);
      ctx.lineTo(xEnd, h);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(xEnd - foW, 4);
      ctx.lineTo(xEnd, h - 2);
      ctx.stroke();

      if (foW >= 28) {
        ctx.fillStyle = ink;
        ctx.font = 'bold 9px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`OUT ${fadeOut.toFixed(1)}s`, xEnd - 6, 15);
      }
      ctx.restore();
    }

    // Prominent finger-friendly Left & Right Trim Handles
    const drawTrimHandle = (xPos: number, isLeft: boolean) => {
      const clampedX = Math.max(8, Math.min(w - 8, xPos));
      ctx.save();
      ctx.fillStyle = accent;
      ctx.fillRect(clampedX - 1.5, 0, 3, h);

      // Large rounded top/bottom grab tabs for touch
      const tabW = 18;
      const tabH = 22;
      const tabX = isLeft ? Math.max(0, clampedX - 3) : Math.min(w - tabW, clampedX - tabW + 3);
      ctx.beginPath();
      ctx.roundRect(tabX, 4, tabW, tabH, 6);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(tabX, h - tabH - 4, tabW, tabH, 6);
      ctx.fill();

      // Inner grip lines
      ctx.fillStyle = accentInk;
      ctx.fillRect(tabX + tabW / 2 - 2.5, 10, 1.5, 10);
      ctx.fillRect(tabX + tabW / 2 + 1, 10, 1.5, 10);
      ctx.fillRect(tabX + tabW / 2 - 2.5, h - 20, 1.5, 10);
      ctx.fillRect(tabX + tabW / 2 + 1, h - 20, 1.5, 10);
      ctx.restore();
    };
    drawTrimHandle(xStart, true);
    drawTrimHandle(xEnd, false);
  }, [peaks, buffer, trimStart, trimEnd, fadeIn, fadeOut, waveZoom, waveResizeTick, silenceSegments, tab, removeSilence, muteEnabled, muteStart, muteEnd]);

  // [Roadmap Stage 2 #8] Lightweight CSS transform playhead overlay sync (zero waveform redraw during playback)
  const syncPlayheadOverlay = useCallback(
    (posSec: number) => {
      const line = playheadLineRef.current;
      const canvas = canvasRef.current;
      if (!line || !canvas || !buffer) return;
      const dur = Math.max(0.01, buffer.duration);
      const frac = Math.max(0, Math.min(1, posSec / dur));
      const xPx = frac * canvas.clientWidth;
      line.style.transform = `translateX(${xPx.toFixed(1)}px)`;
    },
    [buffer]
  );

  useEffect(() => {
    syncPlayheadOverlay(playhead);
  }, [playhead, waveZoom, waveResizeTick, tab, syncPlayheadOverlay]);

  const drawVuIdle = () => {
    const vu = vuCanvasRef.current;
    if (!vu) return;
    const rect = vu.getBoundingClientRect();
    const w = Math.max(200, Math.floor(rect.width || 300));
    const h = Math.max(28, Math.floor(rect.height || 32));
    if (vu.width !== w || vu.height !== h) {
      vu.width = w;
      vu.height = h;
    }
    const ctx = vu.getContext('2d');
    if (!ctx) return;
    // [Roadmap Stage 1 #10] Read CSS tokens from VU canvas element so .morph-studio-dark applies in Light Mode
    const cs = typeof window !== 'undefined' ? getComputedStyle(vu) : null;
    const bgSurface = cs?.getPropertyValue('--surface').trim() || '#0b111c';
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = bgSurface;
    ctx.fillRect(0, 0, w, h);
    const bars = 28;
    const bw = (w - 8) / bars;
    for (let i = 0; i < bars; i++) {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.2)';
      ctx.fillRect(4 + i * bw + 1, h - 6, Math.max(2, bw - 2), 3);
    }
  };

  useEffect(() => {
    if (open && buffer && tab !== 'id3' && !playing) {
      drawVuIdle();
    }
  }, [open, buffer, tab, playing]);

  const stopPlayback = () => {
    if (playRafRef.current) {
      cancelAnimationFrame(playRafRef.current);
      playRafRef.current = 0;
    }
    const nodes = liveNodesRef.current;
    liveNodesRef.current = null;
    if (nodes) {
      try {
        nodes.srcWet.onended = null;
        nodes.srcWet.stop();
      } catch {
        // ignore
      }
      try {
        nodes.srcDry?.stop();
      } catch {
        // ignore
      }
    }
    if (playCtxRef.current) {
      void playCtxRef.current.close().catch(() => {});
      playCtxRef.current = null;
    }
    setPlaying(false);
    drawVuIdle();
  };

  // Ensure AudioContext & rAF loop are always released on unmount
  useEffect(() => {
    return () => {
      if (playRafRef.current) {
        cancelAnimationFrame(playRafRef.current);
        playRafRef.current = 0;
      }
      const nodes = liveNodesRef.current;
      liveNodesRef.current = null;
      if (nodes) {
        try {
          nodes.srcWet.onended = null;
          nodes.srcWet.stop();
        } catch {
          // ignore
        }
        try {
          nodes.srcDry?.stop();
        } catch {
          // ignore
        }
      }
      if (playCtxRef.current) {
        void playCtxRef.current.close().catch(() => {});
        playCtxRef.current = null;
      }
    };
  }, []);

  // [Roadmap Stage 3B] Start live playback at an explicit position with A/B Bypass, Real-Time DSP nodes & OLA Pitch/Tempo alignment
  const startPlaybackFrom = (overrideStartSec?: number) => {
    if (!buffer) return;
    const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
    const ctx = new AudioCtx();
    playCtxRef.current = ctx;

    const reqStart = typeof overrideStartSec === 'number' ? overrideStartSec : playheadRef.current;
    const startOffset = reqStart >= trimStart && reqStart < trimEnd - 0.1 ? reqStart : trimStart;
    const dur = Math.max(0.1, trimEnd - startOffset);

    const needsPitchOrTempo = Math.abs(pitchSemitones) >= 0.05 || Math.abs(tempoRate - 1) >= 0.01;
    const clipSpanSec = Math.max(0.1, trimEnd - trimStart);
    const canUseOlaPreview = needsPitchOrTempo && clipSpanSec <= 180;

    let wetBuffer: AudioBuffer = buffer;
    let wetStartSec = startOffset;
    let wetPlayDur = dur;
    let effPreviewRate = 1;
    let usedOlaPreview = false;

    if (canUseOlaPreview) {
      const cacheKey = `${buffer.length}_${buffer.sampleRate}_${trimStart.toFixed(2)}_${trimEnd.toFixed(2)}_${pitchSemitones}_${tempoRate.toFixed(2)}`;
      let olaBuf = pitchTempoCacheRef.current?.key === cacheKey ? pitchTempoCacheRef.current.buffer : null;
      if (!olaBuf) {
        const sliced = trimAudioBuffer(buffer, trimStart, trimEnd);
        olaBuf = applyPitchAndTempo(sliced, pitchSemitones, tempoRate);
        pitchTempoCacheRef.current = {key: cacheKey, buffer: olaBuf};
      }
      wetBuffer = olaBuf;
      const safeTempo = Math.max(0.5, Math.min(2.0, tempoRate));
      wetStartSec = Math.max(0, Math.min(olaBuf.duration - 0.05, (startOffset - trimStart) / safeTempo));
      wetPlayDur = Math.max(0.05, olaBuf.duration - wetStartSec);
      effPreviewRate = safeTempo;
      usedOlaPreview = true;
    }

    const srcWet = ctx.createBufferSource();
    srcWet.buffer = wetBuffer;
    if (!usedOlaPreview) {
      const safeTempo = Math.max(0.5, Math.min(2.0, tempoRate));
      srcWet.playbackRate.value = safeTempo;
      if (srcWet.detune && Math.abs(pitchSemitones) >= 0.05) {
        srcWet.detune.value = Math.max(-1200, Math.min(1200, pitchSemitones * 100));
        effPreviewRate = safeTempo * Math.pow(2, Math.max(-12, Math.min(12, pitchSemitones)) / 12);
      } else {
        effPreviewRate = safeTempo;
      }
    }

    // Parallel Dry source for click-free 1-Tap Live A/B Bypass (Original vs Processed)
    const srcDry = ctx.createBufferSource();
    srcDry.buffer = buffer;
    srcDry.playbackRate.value = usedOlaPreview
      ? Math.max(0.5, Math.min(2.0, tempoRate))
      : effPreviewRate;

    const dryBypassGain = ctx.createGain();
    dryBypassGain.gain.value = abBypassRef.current ? 1 : 0;

    const wetBypassGain = ctx.createGain();
    wetBypassGain.gain.value = abBypassRef.current ? 0 : 1;

    // [Roadmap Stage 1 #5] Denoise chain aligned with offline DSP (HPF + gentle high-shelf + air ceiling + live RMS gate)
    const denoiseHp = ctx.createBiquadFilter();
    denoiseHp.type = 'highpass';
    denoiseHp.Q.value = 0.707;
    const denoiseShelf = ctx.createBiquadFilter();
    denoiseShelf.type = 'highshelf';
    denoiseShelf.frequency.value = 8500;
    const denoiseLp = ctx.createBiquadFilter();
    denoiseLp.type = 'lowpass';
    denoiseLp.Q.value = 0.707;

    const dnActive = expAudioLiveDspPreview && denoiseStrength > 0;
    const dk = Math.max(0, Math.min(1, denoiseStrength / 100));
    denoiseHp.frequency.value = dnActive ? 60 + denoiseStrength * 1.4 : 10;
    denoiseShelf.gain.value = dnActive ? -(dk * 7.5) : 0;
    denoiseLp.frequency.value = dnActive
      ? Math.max(10500, Math.min(ctx.sampleRate * 0.45, 18500 - dk * 8000))
      : Math.min(20000, ctx.sampleRate * 0.45);

    const denoiseAnalyser = ctx.createAnalyser();
    denoiseAnalyser.fftSize = 256;
    denoiseAnalyser.smoothingTimeConstant = 0.45;
    const denoiseGateGain = ctx.createGain();
    denoiseGateGain.gain.value = 1;

    // Always instantiate all 10 EQ filters so any slider updates LIVE in real time without stopping playback
    const eqFilters: BiquadFilterNode[] = EQ_FREQUENCIES.map((freq, i) => {
      const bq = ctx.createBiquadFilter();
      bq.type = i === 0 ? 'lowshelf' : i === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
      bq.frequency.value = freq;
      bq.Q.value = 1.4;
      bq.gain.value = eqBands[i] ?? 0;
      return bq;
    });

    // Dynamic Effect Queue container (fxIn -> [queue] -> fxOut) for live rewiring during playback
    const fxIn = ctx.createGain();
    const fxOut = ctx.createGain();
    const activeFx = effectQueue.filter((fx) => fx.enabled && fx.intensity > 0);
    const fxConnectedOut = activeFx.length > 0 ? connectAudioEffectQueue(ctx, fxIn, activeFx) : fxIn;
    fxConnectedOut.connect(fxOut);

    // Dynamics Compressor node (always in graph, neutral ratio=1 when disabled for live toggling)
    const compressor = ctx.createDynamicsCompressor();
    if (expAudioLiveDspPreview && (compressorEnabled || normalizeEnabled)) {
      compressor.threshold.value = compressorEnabled ? -20 : -10;
      compressor.knee.value = compressorEnabled ? 24 : 18;
      compressor.ratio.value = compressorEnabled ? 4.5 : 2.2;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.18;
    } else {
      compressor.threshold.value = 0;
      compressor.knee.value = 0;
      compressor.ratio.value = 1;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.18;
    }

    // Connect Wet DSP Chain
    srcWet.connect(denoiseHp);
    denoiseHp.connect(denoiseShelf);
    denoiseShelf.connect(denoiseLp);
    denoiseLp.connect(denoiseAnalyser);
    denoiseAnalyser.connect(denoiseGateGain);
    let head: AudioNode = denoiseGateGain;
    for (const eq of eqFilters) {
      head.connect(eq);
      head = eq;
    }
    head.connect(fxIn);
    fxOut.connect(compressor);

    const startedAt = ctx.currentTime;
    const wetGain = ctx.createGain();
    const hasMuteWin = muteEnabled && muteEnd > muteStart + 0.02;
    const hasFadesOrMute = expAudioLiveDspPreview && (fadeIn > 0.02 || fadeOut > 0.02 || hasMuteWin);

    if (hasFadesOrMute) {
      const clipLen = Math.max(0.05, trimEnd - trimStart);
      const effFi = Math.min(fadeIn, clipLen * 0.5);
      const effFo = Math.min(fadeOut, clipLen * 0.5);
      const gainAt = (tSec: number): number => {
        let g = gain;
        if (effFi > 0.02 && tSec < trimStart + effFi) {
          g *= Math.max(0, Math.min(1, (tSec - trimStart) / effFi));
        }
        if (effFo > 0.02 && tSec > trimEnd - effFo) {
          g *= Math.max(0, Math.min(1, (trimEnd - tSec) / effFo));
        }
        if (hasMuteWin && tSec >= muteStart && tSec <= muteEnd) {
          g = 0.0001;
        }
        return Math.max(0.0001, g);
      };

      const rawPts = [startOffset, trimStart + effFi, trimEnd - effFo, trimEnd];
      if (hasMuteWin) {
        rawPts.push(muteStart - 0.015, muteStart, muteEnd, muteEnd + 0.015);
      }
      const pts = Array.from(
        new Set(
          rawPts
            .filter((p) => p >= startOffset && p <= trimEnd)
            .map((p) => Number(p.toFixed(4)))
        )
      ).sort((a, b) => a - b);

      wetGain.gain.setValueAtTime(gainAt(startOffset), startedAt);
      for (let i = 1; i < pts.length; i++) {
        const pt = pts[i];
        wetGain.gain.linearRampToValueAtTime(
          gainAt(pt),
          startedAt + (pt - startOffset) / Math.max(0.25, effPreviewRate)
        );
      }
    } else {
      wetGain.gain.value = gain;
    }

    const lufsGain = ctx.createGain();
    lufsGain.gain.value = computeLiveLufsGain();

    const duckAnalyser = ctx.createAnalyser();
    duckAnalyser.fftSize = 256;
    duckAnalyser.smoothingTimeConstant = 0.55;
    const duckGain = ctx.createGain();
    duckGain.gain.value = 1;

    const postMix = ctx.createGain();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.76;

    compressor.connect(lufsGain);
    lufsGain.connect(duckAnalyser);
    duckAnalyser.connect(duckGain);
    duckGain.connect(wetGain);
    wetGain.connect(wetBypassGain);
    wetBypassGain.connect(postMix);

    srcDry.connect(dryBypassGain);
    dryBypassGain.connect(postMix);

    postMix.connect(analyser);
    analyser.connect(ctx.destination);

    liveNodesRef.current = {
      ctx,
      srcWet,
      srcDry,
      dryBypassGain,
      wetBypassGain,
      denoiseHp,
      denoiseShelf,
      denoiseLp,
      denoiseGateGain,
      denoiseAnalyser,
      eqFilters,
      fxIn,
      fxOut,
      fxConnectedOut,
      compressor,
      lufsGain,
      duckAnalyser,
      duckGain,
      wetGain,
      analyser,
      startedAtCtx: startedAt,
      startOffsetSec: startOffset,
      effPreviewRate,
      usedOlaPreview,
      hasFadesOrMute,
    };

    const freqData = new Uint8Array(analyser.frequencyBinCount);
    const timeData = new Uint8Array(analyser.fftSize);
    const dnTimeData = new Float32Array(denoiseAnalyser.fftSize);
    const duckTimeData = new Float32Array(duckAnalyser.fftSize);

    // [Roadmap Stage 1 #10] Cache VU style tokens from vu element once per playback session (respects .morph-studio-dark in Light Mode)
    const readVuPalette = (vuEl: HTMLCanvasElement) => {
      const cs = typeof window !== 'undefined' ? getComputedStyle(vuEl) : null;
      return {
        bgSurface: cs?.getPropertyValue('--surface').trim() || '#0b111c',
        accent: cs?.getPropertyValue('--accent').trim() || '#f0788a',
        accentEnd: cs?.getPropertyValue('--accent-end').trim() || '#f43f5e',
        danger: cs?.getPropertyValue('--danger').trim() || '#ef4444',
      };
    };
    let cachedVuPalette = vuCanvasRef.current ? readVuPalette(vuCanvasRef.current) : null;
    let lastReactUiSyncMs = 0;

    srcWet.start(0, wetStartSec, wetPlayDur);
    srcDry.start(0, startOffset, dur);
    setPlaying(true);

    const tick = (nowMs: number) => {
      if (playCtxRef.current !== ctx) return;
      const curNodes = liveNodesRef.current;
      if (!curNodes || curNodes.ctx !== ctx) return;

      const elapsed = (ctx.currentTime - curNodes.startedAtCtx) * curNodes.effPreviewRate;
      const pos = curNodes.startOffsetSec + elapsed;
      if (pos >= trimEnd) {
        playheadRef.current = trimStart;
        syncPlayheadOverlay(trimStart);
        setPlayhead(trimStart);
        stopPlayback();
        return;
      }

      playheadRef.current = pos;
      // Smooth 60fps CSS transform playhead without redrawing waveform canvas
      syncPlayheadOverlay(pos);
      // Throttle React numeric time readout to ~20Hz to keep UI buttery smooth
      if (nowMs - lastReactUiSyncMs >= 50) {
        lastReactUiSyncMs = nowMs;
        setPlayhead(pos);
      }

      // [Roadmap Stage 1 #5] Live smooth RMS envelope noise gate aligned with offline applySmoothDenoiseGate
      const liveDnStrength = expAudioLiveDspPreviewRef.current ? denoiseStrengthRef.current : 0;
      if (liveDnStrength > 0) {
        curNodes.denoiseAnalyser.getFloatTimeDomainData(dnTimeData);
        let sumSq = 0;
        for (let i = 0; i < dnTimeData.length; i++) {
          sumSq += dnTimeData[i] * dnTimeData[i];
        }
        const rms = Math.sqrt(sumSq / Math.max(1, dnTimeData.length));
        const k = Math.max(0, Math.min(1, liveDnStrength / 100));
        const thresh = Math.pow(10, (-52 + k * 22) / 20);
        const kneeLow = thresh * 0.5;
        const kneeHigh = thresh * 1.45;
        const floorGain = Math.pow(10, -(k * 18) / 20);
        let targetG = 1;
        if (rms <= kneeLow) {
          targetG = floorGain;
        } else if (rms < kneeHigh) {
          const t = (rms - kneeLow) / Math.max(1e-6, kneeHigh - kneeLow);
          targetG = floorGain + (1 - floorGain) * (t * t * (3 - 2 * t));
        }
        const tc = targetG > curNodes.denoiseGateGain.gain.value ? 0.008 : 0.075;
        curNodes.denoiseGateGain.gain.setTargetAtTime(targetG, ctx.currentTime, tc);
      } else {
        curNodes.denoiseGateGain.gain.setTargetAtTime(1, ctx.currentTime, 0.02);
      }

      // Live Auto-Ducking envelope follower aligned with offline processAudioStudio (threshold=0.22, duckDepth=0.52)
      if (expAudioLiveDspPreviewRef.current && autoDuckingRef.current) {
        curNodes.duckAnalyser.getFloatTimeDomainData(duckTimeData);
        let dSumSq = 0;
        for (let i = 0; i < duckTimeData.length; i++) {
          dSumSq += duckTimeData[i] * duckTimeData[i];
        }
        const duckRms = Math.sqrt(dSumSq / Math.max(1, duckTimeData.length));
        const duckThreshold = 0.22;
        const duckDepth = 0.52;
        let targetDuckG = 1;
        if (duckRms > duckThreshold) {
          const excess = Math.min(1, (duckRms - duckThreshold) / (1 - duckThreshold));
          targetDuckG = 1 - excess * (1 - duckDepth);
        }
        const duckTc = targetDuckG < curNodes.duckGain.gain.value ? 0.03 : 0.25;
        curNodes.duckGain.gain.setTargetAtTime(targetDuckG, ctx.currentTime, duckTc);
      } else {
        curNodes.duckGain.gain.setTargetAtTime(1, ctx.currentTime, 0.03);
      }

      // Render live VU & frequency spectrum bar
      const vu = vuCanvasRef.current;
      if (vu) {
        if (!cachedVuPalette) cachedVuPalette = readVuPalette(vu);
        const rect = vu.getBoundingClientRect();
        const w = Math.max(200, Math.floor(rect.width || 300));
        const h = Math.max(28, Math.floor(rect.height || 32));
        if (vu.width !== w || vu.height !== h) {
          vu.width = w;
          vu.height = h;
        }
        const vctx = vu.getContext('2d');
        if (vctx) {
          curNodes.analyser.getByteFrequencyData(freqData);
          curNodes.analyser.getByteTimeDomainData(timeData);
          let peak = 0;
          for (let i = 0; i < timeData.length; i++) {
            const dev = Math.abs(timeData[i] - 128) / 128;
            if (dev > peak) peak = dev;
          }
          const {bgSurface, accent, accentEnd, danger} = cachedVuPalette;

          vctx.fillStyle = bgSurface;
          vctx.fillRect(0, 0, w, h);

          // Top slim VU level bar (4px height)
          const vuW = Math.min(1, peak * 1.45) * (w - 8);
          const grad = vctx.createLinearGradient(4, 0, w - 4, 0);
          grad.addColorStop(0, accent);
          grad.addColorStop(0.75, accentEnd);
          grad.addColorStop(1, danger);
          vctx.fillStyle = 'rgba(148, 163, 184, 0.18)';
          vctx.fillRect(4, 3, w - 8, 4);
          vctx.fillStyle = grad;
          vctx.fillRect(4, 3, vuW, 4);

          // 28 live frequency spectrum bars
          const bars = 28;
          const bw = (w - 8) / bars;
          const step = Math.max(1, Math.floor(freqData.length / bars));
          for (let i = 0; i < bars; i++) {
            const val = freqData[Math.min(freqData.length - 1, i * step)] / 255;
            const bh = Math.max(2, val * (h - 12));
            vctx.fillStyle = val > 0.82 ? danger : accent;
            vctx.globalAlpha = val > 0.82 ? 0.95 : 0.45 + val * 0.55;
            vctx.fillRect(4 + i * bw + 1, h - 2 - bh, Math.max(2, bw - 2.5), bh);
          }
          vctx.globalAlpha = 1;
        }
      }

      playRafRef.current = requestAnimationFrame(tick);
    };
    playRafRef.current = requestAnimationFrame(tick);
    srcWet.onended = () => {
      if (playCtxRef.current === ctx) {
        stopPlayback();
      }
    };
  };

  const togglePlayback = () => {
    if (!buffer) return;
    if (playing || playCtxRef.current) {
      stopPlayback();
      return;
    }
    startPlaybackFrom();
  };

  // [Roadmap Stage 3B] Real-time live WebAudio updates without stopping/restarting playback!
  // 1) Live 10-band EQ updates
  useEffect(() => {
    const nodes = liveNodesRef.current;
    if (!nodes || nodes.ctx.state === 'closed') return;
    const now = nodes.ctx.currentTime;
    for (let i = 0; i < nodes.eqFilters.length; i++) {
      nodes.eqFilters[i].gain.setTargetAtTime(eqBands[i] ?? 0, now, 0.02);
    }
  }, [eqBands]);

  // 2) Live Gain updates
  useEffect(() => {
    const nodes = liveNodesRef.current;
    if (!nodes || nodes.ctx.state === 'closed') return;
    const now = nodes.ctx.currentTime;
    if (!nodes.hasFadesOrMute) {
      nodes.wetGain.gain.cancelScheduledValues(now);
      nodes.wetGain.gain.setTargetAtTime(Math.max(0.0001, gain), now, 0.02);
    }
  }, [gain]);

  // 3) Live Denoise spectral shaping updates
  useEffect(() => {
    const nodes = liveNodesRef.current;
    if (!nodes || nodes.ctx.state === 'closed') return;
    const now = nodes.ctx.currentTime;
    const dnActive = expAudioLiveDspPreview && denoiseStrength > 0;
    const dk = Math.max(0, Math.min(1, denoiseStrength / 100));
    nodes.denoiseHp.frequency.setTargetAtTime(dnActive ? 60 + denoiseStrength * 1.4 : 10, now, 0.025);
    nodes.denoiseShelf.gain.setTargetAtTime(dnActive ? -(dk * 7.5) : 0, now, 0.025);
    nodes.denoiseLp.frequency.setTargetAtTime(
      dnActive
        ? Math.max(10500, Math.min(nodes.ctx.sampleRate * 0.45, 18500 - dk * 8000))
        : Math.min(20000, nodes.ctx.sampleRate * 0.45),
      now,
      0.025
    );
  }, [denoiseStrength, expAudioLiveDspPreview]);

  // 4) Live Compressor / Normalize dynamics updates
  useEffect(() => {
    const nodes = liveNodesRef.current;
    if (!nodes || nodes.ctx.state === 'closed') return;
    const now = nodes.ctx.currentTime;
    if (expAudioLiveDspPreview && (compressorEnabled || normalizeEnabled)) {
      nodes.compressor.threshold.setTargetAtTime(compressorEnabled ? -20 : -10, now, 0.025);
      nodes.compressor.knee.setTargetAtTime(compressorEnabled ? 24 : 18, now, 0.025);
      nodes.compressor.ratio.setTargetAtTime(compressorEnabled ? 4.5 : 2.2, now, 0.025);
    } else {
      nodes.compressor.threshold.setTargetAtTime(0, now, 0.025);
      nodes.compressor.knee.setTargetAtTime(0, now, 0.025);
      nodes.compressor.ratio.setTargetAtTime(1, now, 0.025);
    }
  }, [compressorEnabled, normalizeEnabled, expAudioLiveDspPreview]);

  // 4b) Live Target LUFS makeup gain updates
  useEffect(() => {
    const nodes = liveNodesRef.current;
    if (!nodes || nodes.ctx.state === 'closed') return;
    nodes.lufsGain.gain.setTargetAtTime(computeLiveLufsGain(), nodes.ctx.currentTime, 0.025);
  }, [computeLiveLufsGain]);

  // 5) Live 1-Tap A/B Bypass crossfade (click-free 15ms transition)
  useEffect(() => {
    const nodes = liveNodesRef.current;
    if (!nodes || nodes.ctx.state === 'closed') return;
    const now = nodes.ctx.currentTime;
    nodes.dryBypassGain.gain.setTargetAtTime(abBypass ? 1 : 0, now, 0.015);
    nodes.wetBypassGain.gain.setTargetAtTime(abBypass ? 0 : 1, now, 0.015);
  }, [abBypass]);

  // 6) Live Effect Queue dynamic rewiring during playback
  useEffect(() => {
    const nodes = liveNodesRef.current;
    if (!nodes || nodes.ctx.state === 'closed') return;
    try {
      nodes.fxIn.disconnect();
      if (nodes.fxConnectedOut !== nodes.fxIn) {
        nodes.fxConnectedOut.disconnect();
      }
      const activeFx = effectQueue.filter((fx) => fx.enabled && fx.intensity > 0);
      const nextOut = activeFx.length > 0 ? connectAudioEffectQueue(nodes.ctx, nodes.fxIn, activeFx) : nodes.fxIn;
      nextOut.connect(nodes.fxOut);
      nodes.fxConnectedOut = nextOut;
    } catch {
      // Ignore transient disconnect errors if context closed concurrently
    }
  }, [effectQueue]);

  // 7) Live Pitch/Tempo preview realignment when user adjusts sliders mid-playback
  useEffect(() => {
    if (!playing || !liveNodesRef.current) return;
    const timer = window.setTimeout(() => {
      if (!playCtxRef.current || !liveNodesRef.current) return;
      const resumePos = playheadRef.current;
      stopPlayback();
      startPlaybackFrom(resumePos);
    }, 220);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pitchSemitones, tempoRate]);

  const handleCanvasPointer = (e: React.PointerEvent<HTMLCanvasElement>, isDown: boolean) => {
    if (!buffer || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const sec = frac * buffer.duration;

    if (isDown) {
      const pointerPx = frac * rect.width;
      const startPx = (trimStart / Math.max(0.01, buffer.duration)) * rect.width;
      const endPx = (trimEnd / Math.max(0.01, buffer.duration)) * rect.width;
      const tolPx = 28; // generous finger hitbox regardless of track duration
      const distStartPx = Math.abs(pointerPx - startPx);
      const distEndPx = Math.abs(pointerPx - endPx);
      if (distStartPx <= tolPx && distStartPx <= distEndPx) dragHandleRef.current = 'start';
      else if (distEndPx <= tolPx) dragHandleRef.current = 'end';
      else dragHandleRef.current = 'scrub';
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    }

    if (!dragHandleRef.current) return;
    if (dragHandleRef.current === 'start') {
      setTrimStart(Math.min(sec, Math.max(0, trimEnd - 0.2)));
    } else if (dragHandleRef.current === 'end') {
      setTrimEnd(Math.max(sec, Math.min(buffer.duration, trimStart + 0.2)));
    } else {
      playheadRef.current = sec;
      syncPlayheadOverlay(sec);
      setPlayhead(sec);
    }
  };

  const handleExportAudio = async () => {
    if (!buffer || !file) return;
    setExporting(true);
    setExportStep('');
    try {
      stopPlayback();
      const stem = file.name.replace(/\.[^.]+$/, '');
      // [Roadmap Stage 1 #4] Safe ID3 export: encodes non-MP3 inputs to valid MP3 before injecting ID3v2.3 tags
      if (tab === 'id3') {
        if (!isSourceValidMp3) {
          setExportStep(
            isTr
              ? `MP3 (${exportBitrate}k) kodlanıyor & ID3 ekleniyor...`
              : `Encoding MP3 (${exportBitrate}k) & writing ID3...`
          );
        } else {
          setExportStep(isTr ? 'ID3 etiketleri yazılıyor...' : 'Writing ID3 tags...');
        }
        const {blob: tagged} = await exportTaggedMp3(file, buffer, id3, {
          fileName: file.name,
          bitrateKbps: exportBitrate,
          sampleRateHz: exportSampleRate,
          ditherEnabled,
          onStatus: (msg) => setExportStep(msg),
        });
        onExportBlob(tagged, `${stem}_tagged.mp3`, isTr ? 'ID3 Etiket Düzenleyici' : 'ID3 Tag Editor');
        onClose();
        return;
      }
      setExportStep(isTr ? 'DSP işleniyor...' : 'Rendering DSP...');
      const wavBlob = await processAudioStudio(buffer, {
        trimStartSec: trimStart,
        trimEndSec: trimEnd,
        fadeInSec: fadeIn,
        fadeOutSec: fadeOut,
        muteStartSec: muteEnabled ? muteStart : undefined,
        muteEndSec: muteEnabled ? muteEnd : undefined,
        eqBands,
        effectQueue,
        denoiseStrength,
        compressorEnabled,
        normalizeEnabled,
        targetLufs,
        ditherEnabled,
        autoDucking,
        removeSilenceEnabled: removeSilence,
        silenceThresholdDb: silenceDb,
        silenceMinDurationSec: silenceMinSec,
        pitchSemitones,
        tempoRate,
        gain,
        targetSampleRate: exportSampleRate,
      });
      const targetFmt = expAudioMultiFormatExport ? exportFormat : 'wav';
      let finalBlob = wavBlob;
      if (targetFmt !== 'wav') {
        setExportStep(
          isTr
            ? `${targetFmt.toUpperCase()} (${targetFmt === 'flac' ? `${exportSampleRate / 1000}kHz` : `${exportBitrate}k`}) kodlanıyor...`
            : `Encoding ${targetFmt.toUpperCase()} (${targetFmt === 'flac' ? `${exportSampleRate / 1000}kHz` : `${exportBitrate}k`})...`
        );
        // [Roadmap Stage 4] Multi-format bitrate + sample rate export & ID3 preservation on MP3
        finalBlob = await exportAudioProBlob(wavBlob, {
          format: targetFmt,
          bitrateKbps: exportBitrate,
          sampleRateHz: exportSampleRate,
          id3Tags: targetFmt === 'mp3' ? id3 : null,
          onStatus: (msg) => setExportStep(msg),
        });
      }
      onExportBlob(
        finalBlob,
        `${stem}_studio.${targetFmt}`,
        isTr ? 'Ses Stüdyosu' : 'Audio Studio'
      );
      onClose();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Export error');
    } finally {
      setExporting(false);
      setExportStep('');
    }
  };

  useEffect(() => {
    const currentUrl = id3.coverDataUrl;
    return () => {
      if (currentUrl && currentUrl.startsWith('blob:')) {
        URL.revokeObjectURL(currentUrl);
      }
    };
  }, [id3.coverDataUrl]);

  const handlePickCover = async (f: File) => {
    const bytes = new Uint8Array(await f.arrayBuffer());
    const url = URL.createObjectURL(f);
    setId3((prev) => {
      if (prev.coverDataUrl && prev.coverDataUrl !== url && prev.coverDataUrl.startsWith('blob:')) {
        URL.revokeObjectURL(prev.coverDataUrl);
      }
      return {...prev, coverBytes: bytes, coverMime: f.type || 'image/jpeg', coverDataUrl: url};
    });
  };

  const dialogRef = useRef<HTMLDivElement | null>(null);
  useModalFocusTrap(dialogRef, open);

  if (!open) return null;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={isTr ? 'Ses Stüdyosu' : 'Audio Studio'}
      tabIndex={-1}
      className="morph-studio-dark fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-3 px-safe sm:p-5 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*,video/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) setFile(f);
            e.target.value = '';
          }}
        />
        <input
          ref={coverInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handlePickCover(f);
            e.target.value = '';
          }}
        />

        <input
          ref={mixFileInputRef}
          type="file"
          accept="audio/*,video/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) {
              setMixFile(f);
              setMixNotice('');
            }
            e.target.value = '';
          }}
        />

        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)]/15 text-[var(--accent-text)]">
              <Music className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-base font-extrabold text-[var(--ink)]">
                {isTr ? 'Ses Stüdyosu' : 'Audio Studio'}
              </h2>
              <p className="truncate text-[11px] text-[var(--muted)]">
                {recording
                  ? isTr
                    ? `Mikrofon kaydı aktif · ${fmtTime(recordSec)}`
                    : `Recording mic · ${fmtTime(recordSec)}`
                  : file
                    ? `${file.name} · ${formatBytes(file.size)}`
                    : isTr
                      ? 'Bir ses dosyası seçin veya kaydedin'
                      : 'Pick or record an audio file'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void toggleRecording()}
              className={`flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors ${
                recording
                  ? 'border-[var(--danger)] bg-[var(--danger)]/15 text-[var(--danger)]'
                  : 'border-[var(--line)] bg-[var(--inset)] text-[var(--ink)] hover:border-[var(--accent)]'
              }`}
            >
              {recording ? <Square className="h-3.5 w-3.5 fill-current" /> : <Mic className="h-3.5 w-3.5" />}
              <span className="font-mono-num">
                {recording ? fmtTime(recordSec) : isTr ? 'Kayıt' : 'Rec'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs font-bold text-[var(--ink)] hover:border-[var(--accent)]"
            >
              <Upload className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{isTr ? 'Dosya Değiştir' : 'Change File'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={isTr ? 'Kapat' : 'Close'}
              className="flex h-10 w-10 min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>

        {/* [Roadmap Stage 2 #8] Sub-Tabs — 361px safe without truncating 'Birleştir' */}
        <div className="grid grid-cols-5 gap-0.5 border-b border-[var(--line)] bg-[var(--inset)] p-1 sm:gap-1 sm:p-1.5">
          {(
            [
              {id: 'waveform' as const, icon: Scissors, tr: 'Dalga', en: 'Wave'},
              {id: 'eq' as const, icon: Sliders, tr: 'EQ & FX', en: 'EQ & FX'},
              {id: 'silence' as const, icon: VolumeX, tr: 'Sessiz', en: 'Silence'},
              {id: 'mix' as const, icon: Layers, tr: 'Birleştir', en: 'Mix'},
              {id: 'id3' as const, icon: Disc3, tr: 'ID3', en: 'ID3'},
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl border px-0.5 py-1.5 text-center text-[9.5px] leading-tight font-bold tracking-tight transition-all sm:flex-row sm:gap-1.5 sm:px-2 sm:text-xs sm:tracking-normal ${
                  active
                    ? 'morph-accent-btn border-transparent shadow-sm'
                    : 'border-transparent text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="break-normal">{isTr ? item.tr : item.en}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 pb-[calc(var(--morph-safe-bottom)+1rem)]">
          {!file && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-[var(--line)] bg-[var(--inset)] px-4 py-12 text-center hover:border-[var(--accent)]"
              >
                <Upload className="h-8 w-8 text-[var(--accent-text)]" />
                <div>
                  <p className="text-sm font-bold text-[var(--ink)]">
                    {isTr ? 'Ses Dosyası Seç' : 'Pick Audio File'}
                  </p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    {isTr ? 'MP3, WAV, M4A, OGG — tamamen cihazda' : 'MP3, WAV, M4A, OGG — 100% local'}
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => void toggleRecording()}
                className={`flex w-full flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed px-4 py-12 text-center transition-colors ${
                  recording
                    ? 'border-[var(--danger)] bg-[var(--danger)]/10 text-[var(--danger)]'
                    : 'border-[var(--line)] bg-[var(--inset)] hover:border-[var(--accent)]'
                }`}
              >
                {recording ? (
                  <Square className="h-8 w-8 fill-current text-[var(--danger)]" />
                ) : (
                  <Mic className="h-8 w-8 text-[var(--accent-text)]" />
                )}
                <div>
                  <p className="text-sm font-bold text-[var(--ink)]">
                    {recording
                      ? isTr
                        ? `Kaydı Bitir (${fmtTime(recordSec)})`
                        : `Stop Recording (${fmtTime(recordSec)})`
                      : isTr
                        ? 'Mikrofondan Kaydet'
                        : 'Record Microphone'}
                  </p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    {isTr
                      ? 'Ses kaydını doğrudan dalga formunda düzenleyin'
                      : 'Edit voice recording directly in the waveform studio'}
                  </p>
                </div>
              </button>
            </div>
          )}

          {loading && (
            <div className="flex items-center justify-center gap-2 py-12 text-sm font-semibold text-[var(--muted)]">
              <Loader2 className="h-5 w-5 animate-spin text-[var(--accent-text)]" />
              <span>{isTr ? 'Ses dalga formu çözümleniyor...' : 'Decoding audio waveform...'}</span>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-2xl border border-[var(--danger)]/40 bg-[var(--danger)]/10 p-3 text-xs font-semibold text-[var(--danger)]">
              {errorMsg}
            </div>
          )}

          {buffer && !loading && (
            <>
              {/* Interactive Waveform Canvas + Zoom Bar + Live VU/Spectrum Level Bar */}
              {tab !== 'id3' && (
                <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3 space-y-2">
                  {/* Waveform Zoom Controls (1x / 2x / 4x / 8x) + Undo / Redo */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-bold text-[var(--muted)]">
                        {isTr ? 'Dalga Yakınlaştırma' : 'Waveform Zoom'}
                        {waveZoom > 1 && (
                          <span className="ml-1.5 font-normal opacity-80">
                            ({isTr ? 'Yatay kaydır' : 'Scroll horizontally'})
                          </span>
                        )}
                      </span>
                      {/* [Roadmap Stage 3B] Undo / Redo buttons for destructive buffer edits */}
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={undoStack.length === 0}
                          onClick={handleUndo}
                          aria-label={isTr ? 'Geri Al' : 'Undo'}
                          title={
                            undoStack.length > 0
                              ? `${isTr ? 'Geri Al' : 'Undo'}: ${isTr ? undoStack[undoStack.length - 1].labelTr : undoStack[undoStack.length - 1].labelEn}`
                              : isTr ? 'Geri Al' : 'Undo'
                          }
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] transition-colors hover:border-[var(--accent)] disabled:opacity-35"
                        >
                          <Undo2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={redoStack.length === 0}
                          onClick={handleRedo}
                          aria-label={isTr ? 'Yinele' : 'Redo'}
                          title={
                            redoStack.length > 0
                              ? `${isTr ? 'Yinele' : 'Redo'}: ${isTr ? redoStack[redoStack.length - 1].labelTr : redoStack[redoStack.length - 1].labelEn}`
                              : isTr ? 'Yinele' : 'Redo'
                          }
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] transition-colors hover:border-[var(--accent)] disabled:opacity-35"
                        >
                          <Redo2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-0.5">
                      {([1, 2, 4, 8] as const).map((z) => (
                        <button
                          key={z}
                          type="button"
                          onClick={() => setWaveZoom(z)}
                          className={`font-mono-num min-h-[38px] min-w-[40px] rounded-lg px-2 text-[11px] font-extrabold transition-colors ${
                            waveZoom === z
                              ? 'morph-accent-solid shadow-sm'
                              : 'text-[var(--muted)] hover:text-[var(--ink)]'
                          }`}
                        >
                          {z}×
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* [Roadmap Stage 2 #8] Horizontally Scrollable Zoomed Waveform with GPU-composited Playhead Overlay */}
                  <div ref={waveContainerRef} className="w-full overflow-x-auto rounded-xl">
                    <div className="relative" style={{width: `${waveZoom * 100}%`, minWidth: '100%'}}>
                      <canvas
                        ref={canvasRef}
                        onPointerDown={(e) => handleCanvasPointer(e, true)}
                        onPointerMove={(e) => {
                          if (dragHandleRef.current) handleCanvasPointer(e, false);
                        }}
                        onPointerUp={() => {
                          dragHandleRef.current = null;
                        }}
                        onPointerCancel={() => {
                          dragHandleRef.current = null;
                        }}
                        className="block h-36 w-full cursor-ew-resize touch-none rounded-xl"
                      />
                      <div
                        ref={playheadLineRef}
                        aria-hidden="true"
                        className="pointer-events-none absolute top-0 bottom-0 left-0 w-[2px] bg-[var(--ink)] will-change-transform"
                        style={{transform: 'translateX(0px)'}}
                      />
                    </div>
                  </div>
                  <canvas
                    ref={vuCanvasRef}
                    className="h-8 w-full rounded-lg border border-[var(--line)] bg-[var(--surface)]"
                  />
                  {/* [N-07] Audio Clipping Health & 24-Band Spectrum Strip */}
                  {audioHealth && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-[10.5px]">
                      <div className="font-mono-num flex flex-wrap items-center gap-2 text-[var(--muted)]">
                        <span>
                          Peak: <strong className={audioHealth.hasClipping ? 'text-rose-400' : 'text-[var(--ink)]'}>{audioHealth.peakDbfs} dBFS</strong>
                        </span>
                        <span>
                          RMS: <strong className="text-[var(--ink)]">{audioHealth.rmsDbfs} dBFS</strong>
                        </span>
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                            audioHealth.hasClipping
                              ? 'bg-rose-500/18 text-rose-300'
                              : 'bg-emerald-500/15 text-emerald-300'
                          }`}
                        >
                          {audioHealth.hasClipping
                            ? isTr
                              ? `Kırpılma (${audioHealth.clippingEvents.length})`
                              : `Clipping (${audioHealth.clippingEvents.length})`
                            : isTr
                              ? 'Temiz Tepe'
                              : 'Clean Peak'}
                        </span>
                      </div>
                      {spectrumBands.length > 0 && (
                        <div
                          aria-label={isTr ? 'Spektrum Bandı' : 'Spectrum Bands'}
                          className="flex h-5 items-end gap-[2px]"
                        >
                          {spectrumBands.map((mag, idx) => (
                            <span
                              key={idx}
                              style={{height: `${Math.max(15, Math.round(mag * 100))}%`}}
                              className="w-1 rounded-t-xs bg-[var(--accent)]/80"
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={togglePlayback}
                        className="morph-accent-btn flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-bold"
                      >
                        {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                        <span>{playing ? (isTr ? 'Durdur' : 'Pause') : isTr ? 'Önizle' : 'Play'}</span>
                      </button>
                      {/* [Roadmap Stage 3B] 1-Tap Live A/B Bypass (Original / Processed) */}
                      <button
                        type="button"
                        aria-pressed={abBypass}
                        onClick={() => setAbBypass((v) => !v)}
                        title={
                          isTr
                            ? 'Orijinal (A) ile İşlenmiş (B) sesi canlı karşılaştır'
                            : 'Toggle live Original (A) vs Processed (B) bypass'
                        }
                        className={`flex h-10 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-bold transition-colors break-normal ${
                          abBypass
                            ? 'border-amber-500/70 bg-amber-500/15 text-amber-300'
                            : 'border-[var(--accent)]/50 bg-[var(--accent)]/12 text-[var(--accent-text)]'
                        }`}
                      >
                        <span>
                          {abBypass
                            ? isTr ? 'A · Orijinal' : 'A · Dry'
                            : isTr ? 'B · İşlenmiş' : 'B · Wet'}
                        </span>
                      </button>
                      <span className="font-mono-num text-[11px] text-[var(--ink)]">
                        {fmtTime(playhead)} / {fmtTime(buffer.duration)}
                      </span>
                    </div>
                    <div className="font-mono-num flex flex-wrap items-center gap-2 text-[11px] text-[var(--muted)]">
                      <span>{isTr ? 'Aralık:' : 'Range:'} {fmtTime(trimStart)} – {fmtTime(trimEnd)}</span>
                      <span className="font-bold text-[var(--accent-text)]">({fmtTime(trimEnd - trimStart)})</span>
                      {(trimStart > 0.05 || trimEnd < buffer.duration - 0.05) && (
                        <button
                          type="button"
                          onClick={handleApplyTrimToBuffer}
                          className="rounded-lg border border-[var(--accent)]/50 bg-[var(--accent)]/12 px-2 py-1 text-[10px] font-bold text-[var(--accent-text)] hover:bg-[var(--accent)]/20 break-normal"
                        >
                          {isTr ? 'Kesimi Uygula' : 'Apply Trim'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 1: WAVEFORM TRIM, FADES & MUTE */}
              {tab === 'waveform' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3.5 space-y-2.5">
                    <p className="text-xs font-bold text-[var(--ink)]">{isTr ? 'Fade-In / Fade-Out' : 'Fade Curves'}</p>
                    <label className="block text-[11px] text-[var(--muted)]">
                      <span className="flex items-center justify-between">
                        <span>Fade In</span>
                        <span className="font-mono-num font-bold text-[var(--accent-text)]">{fadeIn.toFixed(1)}s</span>
                      </span>
                      <input
                        type="range"
                        aria-label="Fade In"
                        min={0}
                        max={8}
                        step={0.2}
                        value={fadeIn}
                        onChange={(e) => setFadeIn(Number(e.target.value))}
                        style={{'--slider-pct': `${(fadeIn / 8) * 100}%`} as React.CSSProperties}
                        className="morph-slider mt-2"
                      />
                    </label>
                    <label className="block text-[11px] text-[var(--muted)]">
                      <span className="flex items-center justify-between">
                        <span>Fade Out</span>
                        <span className="font-mono-num font-bold text-[var(--accent-text)]">{fadeOut.toFixed(1)}s</span>
                      </span>
                      <input
                        type="range"
                        aria-label="Fade Out"
                        min={0}
                        max={8}
                        step={0.2}
                        value={fadeOut}
                        onChange={(e) => setFadeOut(Number(e.target.value))}
                        style={{'--slider-pct': `${(fadeOut / 8) * 100}%`} as React.CSSProperties}
                        className="morph-slider mt-2"
                      />
                    </label>
                  </div>

                  <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-bold text-[var(--ink)]">{isTr ? 'Bölge Sessizleştir & Kazanç' : 'Mute Region & Gain'}</p>
                      <button
                        type="button"
                        onClick={() => setMuteEnabled((v) => !v)}
                        className={`min-h-[36px] rounded-xl border px-2.5 text-[11px] font-bold ${
                          muteEnabled
                            ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
                            : 'border-[var(--line)] text-[var(--muted)]'
                        }`}
                      >
                        {muteEnabled ? (isTr ? 'Sessiz Bölge Açık' : 'Mute ON') : isTr ? 'Sessiz Bölge' : 'Mute Region'}
                      </button>
                    </div>
                    {muteEnabled && (
                      <div className="grid grid-cols-2 gap-2.5">
                        <label className="text-[10px] text-[var(--muted)]">
                          {isTr ? 'Başlangıç:' : 'Start:'} {fmtTime(muteStart)}
                          <input
                            type="range"
                            aria-label={isTr ? 'Sessiz bölge başlangıcı' : 'Mute region start'}
                            min={0}
                            max={buffer.duration}
                            step={0.1}
                            value={muteStart}
                            onChange={(e) => setMuteStart(Math.min(Number(e.target.value), muteEnd))}
                            style={{
                              '--slider-pct': `${buffer.duration > 0 ? (muteStart / buffer.duration) * 100 : 0}%`,
                            } as React.CSSProperties}
                            className="morph-slider mt-1.5"
                          />
                        </label>
                        <label className="text-[10px] text-[var(--muted)]">
                          {isTr ? 'Bitiş:' : 'End:'} {fmtTime(muteEnd)}
                          <input
                            type="range"
                            aria-label={isTr ? 'Sessiz bölge bitişi' : 'Mute region end'}
                            min={0}
                            max={buffer.duration}
                            step={0.1}
                            value={muteEnd}
                            onChange={(e) => setMuteEnd(Math.max(Number(e.target.value), muteStart))}
                            style={{
                              '--slider-pct': `${buffer.duration > 0 ? (muteEnd / buffer.duration) * 100 : 0}%`,
                            } as React.CSSProperties}
                            className="morph-slider mt-1.5"
                          />
                        </label>
                      </div>
                    )}
                    <label className="block text-[11px] text-[var(--muted)]">
                      <span className="flex items-center justify-between">
                        <span>{isTr ? 'Ses Düzeyi' : 'Gain'}</span>
                        <span className="font-mono-num font-bold text-[var(--accent-text)]">{Math.round(gain * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        aria-label={isTr ? 'Ses Düzeyi' : 'Gain'}
                        min={0.2}
                        max={2.4}
                        step={0.05}
                        value={gain}
                        onChange={(e) => setGain(Number(e.target.value))}
                        style={{'--slider-pct': `${((gain - 0.2) / 2.2) * 100}%`} as React.CSSProperties}
                        className="morph-slider mt-2"
                      />
                    </label>
                  </div>

                  {/* Pitch & Tempo Card */}
                  <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3.5 space-y-3 sm:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-bold text-[var(--ink)]">
                          {isTr ? 'Perde & Hız (Pitch & Tempo)' : 'Pitch & Tempo'}
                        </p>
                        {(pitchSemitones !== 0 || tempoRate !== 1) && (
                          <span className="font-mono-num rounded-md border border-[var(--line)] bg-[var(--surface)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-text)]">
                            {trimEnd - trimStart <= 180
                              ? isTr
                                ? `Bağımsız Hız · ${tempoRate.toFixed(2)}×`
                                : `Time-Locked · ${tempoRate.toFixed(2)}×`
                              : isTr
                                ? 'Uzun Parça · Varispeed Önizleme'
                                : 'Long Track · Varispeed Preview'}
                          </span>
                        )}
                      </div>
                      {(pitchSemitones !== 0 || tempoRate !== 1) && (
                        <button
                          type="button"
                          onClick={() => {
                            setPitchSemitones(0);
                            setTempoRate(1);
                          }}
                          className="min-h-[34px] rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-bold text-[var(--muted)] hover:text-[var(--ink)]"
                        >
                          {isTr ? 'Sıfırla' : 'Reset'}
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="block text-[11px] text-[var(--muted)]">
                        <span className="flex items-center justify-between">
                          <span>{isTr ? 'Perde (Yarım Ton)' : 'Pitch (Semitones)'}</span>
                          <span className="font-mono-num font-bold text-[var(--accent-text)]">
                            {pitchSemitones > 0 ? `+${pitchSemitones}` : pitchSemitones} st
                          </span>
                        </span>
                        <input
                          type="range"
                          aria-label={isTr ? 'Perde (Yarım Ton)' : 'Pitch (Semitones)'}
                          min={-12}
                          max={12}
                          step={1}
                          value={pitchSemitones}
                          onChange={(e) => setPitchSemitones(Number(e.target.value))}
                          style={{'--slider-pct': `${((pitchSemitones + 12) / 24) * 100}%`} as React.CSSProperties}
                          className="morph-slider mt-2"
                        />
                      </label>
                      <label className="block text-[11px] text-[var(--muted)]">
                        <span className="flex items-center justify-between">
                          <span>{isTr ? 'Tempo (Hız)' : 'Tempo (Speed)'}</span>
                          <span className="font-mono-num font-bold text-[var(--accent-text)]">
                            {tempoRate.toFixed(2)}×
                          </span>
                        </span>
                        <input
                          type="range"
                          aria-label={isTr ? 'Tempo (Hız)' : 'Tempo (Speed)'}
                          min={0.5}
                          max={2.0}
                          step={0.05}
                          value={tempoRate}
                          onChange={(e) => setTempoRate(Number(e.target.value))}
                          style={{'--slider-pct': `${((tempoRate - 0.5) / 1.5) * 100}%`} as React.CSSProperties}
                          className="morph-slider mt-2"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: 10-BAND EQ, EFFECT QUEUE, DENOISE & COMPRESSOR */}
              {tab === 'eq' && (
                <div className="space-y-3.5">
                  {/* Effect / Filter Models & Processing Queue */}
                  <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-[var(--ink)]">
                          {isTr ? 'Efekt İşleme Kuyruğu' : 'Effect Processing Queue'}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                          {effectQueue.length > 0
                            ? isTr
                              ? `${effectQueue.filter((fx) => fx.enabled).length} aktif efekt sırayla uygulanır`
                              : `${effectQueue.filter((fx) => fx.enabled).length} active effects chained in order`
                            : isTr
                              ? 'Kuyruğa eklemek istediğin filtre modellerine dokun'
                              : 'Tap filter models below to add to your DSP chain'}
                        </p>
                      </div>
                      {effectQueue.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setEffectQueue([])}
                          className="shrink-0 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--muted)] hover:text-[var(--ink)]"
                        >
                          {isTr ? 'Temizle' : 'Clear'}
                        </button>
                      )}
                    </div>

                    {/* 5 Selectable Audio Effect Models */}
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {AUDIO_EFFECT_MODELS.map((model) => {
                        const queueIdx = effectQueue.findIndex((fx) => fx.id === model.id);
                        const inQueue = queueIdx !== -1;
                        return (
                          <button
                            key={model.id}
                            type="button"
                            onClick={() => toggleEffectInQueue(model.id)}
                            aria-pressed={inQueue}
                            className={`flex min-h-[54px] items-start justify-between gap-2.5 rounded-2xl border px-3 py-2.5 text-left transition-colors ${
                              inQueue
                                ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--ink)]'
                                : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]/45'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold leading-snug text-[var(--ink)]">
                                {isTr ? model.labelTr : model.labelEn}
                              </p>
                              <p className="mt-0.5 text-[11px] leading-snug text-[var(--muted)]">
                                {isTr ? model.shortDescTr : model.shortDescEn}
                              </p>
                            </div>
                            <span
                              className={`font-mono-num mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-extrabold ${
                                inQueue
                                  ? 'morph-accent-solid'
                                  : 'border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                              }`}
                            >
                              {inQueue ? queueIdx + 1 : '+'}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Ordered Active Processing Queue Controls */}
                    {effectQueue.length > 0 && (
                      <div className="divide-y divide-[var(--line)]/70 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
                        {effectQueue.map((fx, idx) => {
                          const meta = getAudioEffectModel(fx.id);
                          return (
                            <div key={fx.id} className="space-y-2 p-3">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-2">
                                  <span className="font-mono-num text-[11px] font-extrabold text-[var(--accent-text)]">
                                    #{idx + 1}
                                  </span>
                                  <span
                                    className={`text-balance break-normal text-xs font-bold leading-snug ${
                                      fx.enabled ? 'text-[var(--ink)]' : 'text-[var(--muted)] line-through'
                                    }`}
                                  >
                                    {isTr ? meta.labelTr : meta.labelEn}
                                  </span>
                                </div>
                                <div className="flex shrink-0 items-center gap-1">
                                  {effectQueue.length > 1 && (
                                    <>
                                      <button
                                        type="button"
                                        disabled={idx === 0}
                                        onClick={() => moveQueuedEffect(idx, -1)}
                                        aria-label={isTr ? 'Yukarı taşı' : 'Move up'}
                                        className="flex h-9.5 w-9.5 min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--inset)] text-[var(--ink)] disabled:opacity-30"
                                      >
                                        <ArrowUp className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={idx === effectQueue.length - 1}
                                        onClick={() => moveQueuedEffect(idx, 1)}
                                        aria-label={isTr ? 'Aşağı taşı' : 'Move down'}
                                        className="flex h-9.5 w-9.5 min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--inset)] text-[var(--ink)] disabled:opacity-30"
                                      >
                                        <ArrowDown className="h-3.5 w-3.5" />
                                      </button>
                                    </>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEffectQueue((prev) =>
                                        prev.map((item) =>
                                          item.id === fx.id ? {...item, enabled: !item.enabled} : item
                                        )
                                      )
                                    }
                                    aria-label={fx.enabled ? (isTr ? 'Devre dışı bırak' : 'Bypass') : isTr ? 'Etkinleştir' : 'Enable'}
                                    className={`flex h-9.5 w-9.5 min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border transition-colors ${
                                      fx.enabled
                                        ? 'border-[var(--accent)]/60 bg-[var(--accent)]/15 text-[var(--accent-text)]'
                                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                                    }`}
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => toggleEffectInQueue(fx.id)}
                                    aria-label={isTr ? 'Kaldır' : 'Remove'}
                                    className="flex h-9.5 w-9.5 min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--danger)]"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>

                              <div className="flex items-center gap-3">
                                <span className="shrink-0 text-[11px] font-medium text-[var(--muted)]">
                                  {isTr ? 'Yoğunluk' : 'Intensity'}
                                </span>
                                <input
                                  type="range"
                                  aria-label={isTr ? 'Efekt yoğunluğu' : 'Effect intensity'}
                                  min={10}
                                  max={100}
                                  step={5}
                                  disabled={!fx.enabled}
                                  value={fx.intensity}
                                  onChange={(e) => {
                                    const val = Number(e.target.value);
                                    setEffectQueue((prev) =>
                                      prev.map((item) =>
                                        item.id === fx.id ? {...item, intensity: val} : item
                                      )
                                    );
                                  }}
                                  style={{'--slider-pct': `${((fx.intensity - 10) / 90) * 100}%`} as React.CSSProperties}
                                  className="morph-slider flex-1 disabled:opacity-40"
                                />
                                <span className="font-mono-num w-9 shrink-0 text-right text-[11px] font-bold text-[var(--accent-text)]">
                                  %{fx.intensity}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* EQ Presets */}
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(EQ_PRESETS).map(([key, preset]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setEqBands([...preset.bands])}
                        className="min-h-[38px] rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-1.5 text-[11px] font-bold text-[var(--ink)] hover:border-[var(--accent)]"
                      >
                        {isTr ? preset.labelTr : preset.labelEn}
                      </button>
                    ))}
                  </div>

                  {/* 10 Sliders */}
                  <div className="grid grid-cols-5 gap-2 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3 sm:grid-cols-10">
                    {EQ_FREQUENCIES.map((freq, idx) => (
                      <div key={freq} className="flex flex-col items-center gap-1">
                        <span className="font-mono-num text-[10px] font-bold text-[var(--accent-text)]">
                          {eqBands[idx] > 0 ? `+${eqBands[idx]}` : eqBands[idx]}
                        </span>
                        <input
                          type="range"
                          aria-label={`EQ ${freq >= 1000 ? `${freq / 1000} kHz` : `${freq} Hz`}`}
                          min={-12}
                          max={12}
                          step={0.5}
                          value={eqBands[idx]}
                          onChange={(e) => {
                            const next = [...eqBands];
                            next[idx] = Number(e.target.value);
                            setEqBands(next);
                          }}
                          className="morph-slider-v touch-none"
                          style={
                            {
                              writingMode: 'vertical-lr',
                              direction: 'rtl',
                              touchAction: 'none',
                              '--slider-pct': `${((eqBands[idx] + 12) / 24) * 100}%`,
                            } as React.CSSProperties
                          }
                        />
                        <span className="font-mono-num text-[9px] text-[var(--muted)]">
                          {freq >= 1000 ? `${freq / 1000}k` : freq}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Denoise + Compressor + Normalize */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3.5">
                      <label className="flex items-center justify-between text-xs font-bold text-[var(--ink)]">
                        <span>{isTr ? 'Gürültü Azaltma (Denoise)' : 'Noise Reduction (Denoise)'}</span>
                        <span className="font-mono-num text-[var(--accent-text)]">%{denoiseStrength}</span>
                      </label>
                      <input
                        type="range"
                        aria-label={isTr ? 'Gürültü Azaltma (Denoise)' : 'Noise Reduction (Denoise)'}
                        min={0}
                        max={100}
                        step={5}
                        value={denoiseStrength}
                        onChange={(e) => setDenoiseStrength(Number(e.target.value))}
                        style={{'--slider-pct': `${denoiseStrength}%`} as React.CSSProperties}
                        className="morph-slider mt-2.5"
                      />
                      <p className="mt-1.5 text-[10px] text-[var(--muted)]">
                        {isTr ? 'Dip gürültüsü, rüzgar uğultusu ve tıslama filtresi' : 'High-pass rumble + hiss shelf + soft noise gate'}
                      </p>
                    </div>
                    <div className="flex flex-col justify-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3.5">
                      <button
                        type="button"
                        onClick={() => setCompressorEnabled((v) => !v)}
                        className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-bold ${
                          compressorEnabled
                            ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--ink)]'
                            : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
                        }`}
                      >
                        <span>{isTr ? 'Dinamik Ses Kompresörü' : 'Dynamics Compressor'}</span>
                        <span className="morph-switch" data-checked={compressorEnabled ? 'true' : 'false'}>
                          <span className="morph-switch-thumb" />
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setNormalizeEnabled((v) => !v)}
                        className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-bold ${
                          normalizeEnabled
                            ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--ink)]'
                            : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span>{isTr ? 'Ses Yüksekliğini Dengele' : 'Loudness Normalize'}</span>
                          {measuredLufs !== null && (
                            <span className="font-mono-num rounded-md bg-[var(--inset)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-text)]">
                              {measuredLufs.toFixed(1)} LUFS
                            </span>
                          )}
                        </span>
                        <span className="morph-switch" data-checked={normalizeEnabled ? 'true' : 'false'}>
                          <span className="morph-switch-thumb" />
                        </span>
                      </button>
                      {normalizeEnabled && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {(
                            [
                              {val: null, label: isTr ? 'Tepe -1 dB' : 'Peak -1 dB'},
                              {val: -14, label: 'YouTube -14 LUFS'},
                              {val: -16, label: 'Podcast -16 LUFS'},
                              {val: -12, label: isTr ? 'Yayın -12 LUFS' : 'Broadcast -12 LUFS'},
                            ] as const
                          ).map((preset) => (
                            <button
                              key={String(preset.val)}
                              type="button"
                              onClick={() => setTargetLufs(preset.val)}
                              className={`font-mono-num min-h-[34px] rounded-lg border px-2.5 text-[10.5px] font-bold transition-colors ${
                                targetLufs === preset.val
                                  ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-text)]'
                                  : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]'
                              }`}
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => setAutoDucking((v) => !v)}
                        className="flex min-h-[42px] items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-left text-xs font-bold text-[var(--ink)]"
                      >
                        <span>{isTr ? 'Otomatik Denge (Auto-Ducking)' : 'Auto-Ducking Envelope'}</span>
                        <span className="morph-switch shrink-0" data-checked={autoDucking ? 'true' : 'false'}>
                          <span className="morph-switch-thumb" />
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDitherEnabled((v) => !v)}
                        className="flex min-h-[42px] items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-left text-xs font-bold text-[var(--ink)]"
                      >
                        <span>{isTr ? '16-bit TPDF Dither' : '16-bit TPDF Dither'}</span>
                        <span className="morph-switch shrink-0" data-checked={ditherEnabled ? 'true' : 'false'}>
                          <span className="morph-switch-thumb" />
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: AUTO SILENCE REMOVER */}
              {tab === 'silence' && (
                <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-[var(--ink)]">
                        {isTr ? 'Otomatik Sessizlik Temizleyici' : 'Auto Silence Remover'}
                      </p>
                      <p className="text-[11px] text-[var(--muted)]">
                        {isTr
                          ? `${silenceSegments.length} boşluk tespit edildi · Toplam ${totalSilenceSec.toFixed(1)} sn kısaltılacak`
                          : `${silenceSegments.length} silent gaps found · ${totalSilenceSec.toFixed(1)}s will be trimmed`}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {silenceSegments.length > 0 && (
                        <button
                          type="button"
                          onClick={handleApplySilenceCutToBuffer}
                          className="rounded-xl border border-[var(--accent)]/50 bg-[var(--accent)]/12 px-3 py-2 text-xs font-bold text-[var(--accent-text)] hover:bg-[var(--accent)]/20 break-normal"
                        >
                          {isTr ? 'Şimdi Kes' : 'Cut Now'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setRemoveSilence((v) => !v)}
                        className={`rounded-xl px-3.5 py-2 text-xs font-bold break-normal ${
                          removeSilence ? 'morph-accent-btn' : 'border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
                        }`}
                      >
                        {removeSilence ? (isTr ? 'Aktif' : 'Active') : isTr ? 'Etkinleştir' : 'Enable'}
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <label className="block text-xs text-[var(--muted)]">
                      <span className="flex items-center justify-between">
                        <span>{isTr ? 'Sessizlik Eşiği' : 'Silence Threshold'}</span>
                        <span className="font-mono-num font-bold text-[var(--accent-text)]">{silenceDb} dB</span>
                      </span>
                      <input
                        type="range"
                        aria-label={isTr ? 'Sessizlik Eşiği' : 'Silence Threshold'}
                        min={-55}
                        max={-18}
                        step={1}
                        value={silenceDb}
                        onChange={(e) => {
                          setSilenceDb(Number(e.target.value));
                          setRemoveSilence(true);
                        }}
                        style={{'--slider-pct': `${((silenceDb + 55) / 37) * 100}%`} as React.CSSProperties}
                        className="morph-slider mt-2"
                      />
                    </label>
                    <label className="block text-xs text-[var(--muted)]">
                      <span className="flex items-center justify-between">
                        <span>{isTr ? 'Min. Boşluk Süresi' : 'Min Gap Duration'}</span>
                        <span className="font-mono-num font-bold text-[var(--accent-text)]">{silenceMinSec.toFixed(2)}s</span>
                      </span>
                      <input
                        type="range"
                        aria-label={isTr ? 'Min. Boşluk Süresi' : 'Min Gap Duration'}
                        min={0.2}
                        max={2.0}
                        step={0.05}
                        value={silenceMinSec}
                        onChange={(e) => {
                          setSilenceMinSec(Number(e.target.value));
                          setRemoveSilence(true);
                        }}
                        style={{'--slider-pct': `${((silenceMinSec - 0.2) / 1.8) * 100}%`} as React.CSSProperties}
                        className="morph-slider mt-2"
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* TAB 4: AUDIO MERGE & OVERLAY MIX */}
              {tab === 'mix' && (
                <div className="space-y-3.5">
                  <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-4 space-y-3.5">
                    <div>
                      <p className="text-sm font-extrabold text-[var(--ink)]">
                        {isTr ? 'İkinci Ses Parçasını Birleştir veya Miksle' : 'Merge or Mix Secondary Track'}
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--muted)]">
                        {isTr
                          ? 'Mevcut sesin ucuna ikinci bir parça ekleyin ya da fon müziği olarak üst üste miksleyin.'
                          : 'Append a second track end-to-end or overlay it as background music.'}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => mixFileInputRef.current?.click()}
                      className="flex min-h-[48px] w-full items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5 text-left hover:border-[var(--accent)]"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Upload className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                        <span
                          className={`${mixFile ? 'truncate' : 'whitespace-nowrap'} text-xs font-bold text-[var(--ink)]`}
                        >
                          {mixFile
                            ? `${mixFile.name} · ${formatBytes(mixFile.size)}`
                            : isTr
                              ? 'İkinci Ses Dosyası Seç'
                              : 'Pick Secondary Audio'}
                        </span>
                      </div>
                      <span className="shrink-0 text-[11px] font-bold text-[var(--accent-text)]">
                        {mixFile ? (isTr ? 'Değiştir' : 'Change') : isTr ? 'Seç' : 'Pick'}
                      </span>
                    </button>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setMixMode('append')}
                        className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                          mixMode === 'append'
                            ? 'morph-accent-btn border-transparent'
                            : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
                        }`}
                      >
                        {isTr ? 'Uç Uca Ekle (Birleştir)' : 'Append End-to-End'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setMixMode('mix')}
                        className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                          mixMode === 'mix'
                            ? 'morph-accent-btn border-transparent'
                            : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
                        }`}
                      >
                        {isTr ? 'Üst Üste Miksle' : 'Overlay Mix'}
                      </button>
                    </div>

                    <label className="block text-xs text-[var(--muted)]">
                      <span className="flex items-center justify-between">
                        <span>{isTr ? '2. Parça Ses Düzeyi' : '2nd Track Volume'}</span>
                        <span className="font-mono-num font-bold text-[var(--accent-text)]">
                          {Math.round(mixGain * 100)}%
                        </span>
                      </span>
                      <input
                        type="range"
                        aria-label={isTr ? '2. Parça Ses Düzeyi' : '2nd Track Volume'}
                        min={0.1}
                        max={1.5}
                        step={0.05}
                        value={mixGain}
                        onChange={(e) => setMixGain(Number(e.target.value))}
                        style={{'--slider-pct': `${((mixGain - 0.1) / 1.4) * 100}%`} as React.CSSProperties}
                        className="morph-slider mt-2"
                      />
                    </label>

                    {/* [Roadmap Stage 3B] Track-2 Start Offset & Real Sidechain Ducking in Mix Mode */}
                    {mixMode === 'mix' && (
                      <div className="space-y-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
                        <label className="block text-xs text-[var(--muted)]">
                          <span className="flex items-center justify-between">
                            <span>{isTr ? '2. Parça Başlangıç Zamanı (Offset)' : '2nd Track Start Offset'}</span>
                            <span className="font-mono-num font-bold text-[var(--accent-text)]">
                              +{mixOffsetSec.toFixed(1)}s
                            </span>
                          </span>
                          <input
                            type="range"
                            aria-label={isTr ? '2. Parça Başlangıç Zamanı' : '2nd Track Start Offset'}
                            min={0}
                            max={Math.max(10, Math.ceil(buffer.duration))}
                            step={0.5}
                            value={mixOffsetSec}
                            onChange={(e) => setMixOffsetSec(Number(e.target.value))}
                            style={{
                              '--slider-pct': `${(mixOffsetSec / Math.max(10, Math.ceil(buffer.duration))) * 100}%`,
                            } as React.CSSProperties}
                            className="morph-slider mt-2"
                          />
                        </label>

                        <button
                          type="button"
                          onClick={() => setMixSidechainDuck((v) => !v)}
                          className={`flex min-h-[42px] w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-bold transition-colors ${
                            mixSidechainDuck
                              ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--ink)]'
                              : 'border-[var(--line)] bg-[var(--inset)] text-[var(--muted)]'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="break-normal text-xs font-bold text-[var(--ink)]">
                              {isTr ? 'Sidechain Ducking (Konuşmada Müziği Kıs)' : 'Sidechain Ducking (Duck Music on Speech)'}
                            </p>
                            <p className="mt-0.5 break-normal text-[10.5px] font-normal text-[var(--muted)]">
                              {isTr
                                ? '1. parça konuştuğunda 2. parça sesini yumuşak zarfla otomatik kısar'
                                : 'Automatically attenuates Track 2 smoothly whenever Track 1 speaks'}
                            </p>
                          </div>
                          <span className="morph-switch shrink-0" data-checked={mixSidechainDuck ? 'true' : 'false'}>
                            <span className="morph-switch-thumb" />
                          </span>
                        </button>

                        {mixSidechainDuck && (
                          <label className="block text-xs text-[var(--muted)]">
                            <span className="flex items-center justify-between">
                              <span>{isTr ? 'Kısma Derinliği (Duck Depth)' : 'Ducking Depth'}</span>
                              <span className="font-mono-num font-bold text-[var(--accent-text)]">
                                -{mixDuckDepthDb} dB
                              </span>
                            </span>
                            <input
                              type="range"
                              aria-label={isTr ? 'Kısma Derinliği' : 'Ducking Depth'}
                              min={3}
                              max={20}
                              step={1}
                              value={mixDuckDepthDb}
                              onChange={(e) => setMixDuckDepthDb(Number(e.target.value))}
                              style={{'--slider-pct': `${((mixDuckDepthDb - 3) / 17) * 100}%`} as React.CSSProperties}
                              className="morph-slider mt-2"
                            />
                          </label>
                        )}
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={!mixFile || mixing}
                      onClick={() => void handleApplyMix()}
                      className="morph-accent-btn flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-transparent px-4 text-xs font-extrabold disabled:opacity-40"
                    >
                      {mixing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Layers className="h-4 w-4" />}
                      <span>
                        {mixing
                          ? isTr
                            ? 'Birleştiriliyor...'
                            : 'Processing...'
                          : isTr
                            ? 'Birleştir ve Stüdyoya Yükle'
                            : 'Apply & Load into Studio'}
                      </span>
                    </button>

                    {mixNotice && (
                      <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-3 py-2 text-xs font-semibold text-[var(--ink)]">
                        {mixNotice}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 5: ID3 TAG & ALBUM COVER EDITOR */}
              {tab === 'id3' && (
                <div className="space-y-3">
                  {/* [Roadmap Stage 1 #4] Inform user when non-MP3 input will be safely transcoded to valid MP3 */}
                  {!isSourceValidMp3 && (
                    <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-3 py-2 text-[11px] font-semibold text-[var(--ink)] break-normal">
                      {isTr
                        ? `Bu dosya ham MP3 değil (${file?.name.split('.').pop()?.toUpperCase() || 'SES'}). ID3 etiketleri kaydedilirken önce geçerli MP3 (${exportBitrate} kbps · ${exportSampleRate / 1000} kHz) formatına kodlanacak.`
                        : `Input is not a native MP3 (${file?.name.split('.').pop()?.toUpperCase() || 'AUDIO'}). It will be encoded to a valid MP3 (${exportBitrate} kbps · ${exportSampleRate / 1000} kHz) before embedding ID3 tags.`}
                    </div>
                  )}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-[160px_1fr]">
                  <div className="flex flex-col items-center gap-2">
                    <button
                      type="button"
                      onClick={() => coverInputRef.current?.click()}
                      className="group relative flex h-40 w-40 items-center justify-center overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--inset)]"
                    >
                      {id3.coverDataUrl ? (
                        <img src={id3.coverDataUrl} alt="Cover" className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex flex-col items-center gap-1.5 text-[var(--muted)]">
                          <ImageIcon className="h-7 w-7" />
                          <span className="text-[11px] font-semibold">
                            {isTr ? 'Kapak Seç' : 'Pick Cover'}
                          </span>
                        </div>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => coverInputRef.current?.click()}
                      className="min-h-[36px] rounded-xl px-2.5 text-[11px] font-bold text-[var(--accent-text)] hover:underline"
                    >
                      {isTr ? 'Albüm Kapağı Değiştir' : 'Change Cover Art'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {(
                      [
                        {k: 'title' as const, tr: 'Şarkı Adı', en: 'Title', span: true},
                        {k: 'artist' as const, tr: 'Sanatçı', en: 'Artist', span: false},
                        {k: 'album' as const, tr: 'Albüm', en: 'Album', span: false},
                        {k: 'year' as const, tr: 'Yıl', en: 'Year', span: false},
                        {k: 'genre' as const, tr: 'Tür', en: 'Genre', span: false},
                      ] as const
                    ).map((f) => (
                      <div key={f.k} className={f.span ? 'sm:col-span-2' : ''}>
                        <label className="text-[11px] font-bold text-[var(--muted)]">
                          {isTr ? f.tr : f.en}
                        </label>
                        <input
                          type="text"
                          value={id3[f.k]}
                          onChange={(e) => setId3((prev) => ({...prev, [f.k]: e.target.value}))}
                          className="mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2 text-xs text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                        />
                      </div>
                    ))}
                  </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] px-4 pt-3 pb-[calc(var(--morph-safe-bottom,0px)+0.75rem)]">
          <div className="flex flex-wrap items-center gap-1.5">
            {/* [Roadmap Stage 4] Full Reset of ALL DSP, Silence & Studio flags */}
            <button
              type="button"
              onClick={() => {
                setEqBands([...EQ_PRESETS.flat.bands]);
                setEffectQueue([]);
                setDenoiseStrength(0);
                setFadeIn(0);
                setFadeOut(0);
                setGain(1);
                setPitchSemitones(0);
                setTempoRate(1);
                setRemoveSilence(false);
                setSilenceDb(-36);
                setSilenceMinSec(0.5);
                setMuteEnabled(false);
                setCompressorEnabled(false);
                setNormalizeEnabled(false);
                setTargetLufs(null);
                setAutoDucking(false);
                setDitherEnabled(false);
                setAbBypass(false);
                setWaveZoom(1);
                setMixOffsetSec(0);
                setMixSidechainDuck(false);
                setMixDuckDepthDb(12);
                if (buffer) {
                  setTrimStart(0);
                  setTrimEnd(buffer.duration);
                  setMuteStart(buffer.duration * 0.35);
                  setMuteEnd(buffer.duration * 0.5);
                  playheadRef.current = 0;
                  setPlayhead(0);
                }
              }}
              className="flex h-10 items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 text-xs font-bold text-[var(--muted)] hover:text-[var(--ink)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{isTr ? 'Sıfırla' : 'Reset'}</span>
            </button>

            {tab !== 'id3' && expAudioMultiFormatExport && (
              <div
                role="radiogroup"
                aria-label={isTr ? 'Çıktı formatı' : 'Output format'}
                className="flex items-center gap-0.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] p-0.5"
              >
                {(['wav', 'mp3', 'm4a', 'ogg', 'flac'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    disabled={exporting}
                    onClick={() => setExportFormat(fmt)}
                    className={`font-mono-num min-h-[38px] rounded-lg px-2 text-[11px] font-extrabold uppercase transition-colors ${
                      exportFormat === fmt
                        ? 'morph-accent-solid shadow-sm'
                        : 'text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
            )}

            {/* [Roadmap Stage 4] Export Bitrate (128/192/320k) for lossy formats & non-MP3 ID3 */}
            {((tab !== 'id3' && expAudioMultiFormatExport && (exportFormat === 'mp3' || exportFormat === 'm4a' || exportFormat === 'ogg')) ||
              (tab === 'id3' && !isSourceValidMp3)) && (
              <div
                role="radiogroup"
                aria-label={isTr ? 'Bit hızı' : 'Bitrate'}
                className="flex items-center gap-0.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] p-0.5"
              >
                {([128, 192, 320] as const).map((br) => (
                  <button
                    key={br}
                    type="button"
                    disabled={exporting}
                    onClick={() => setExportBitrate(br)}
                    className={`font-mono-num min-h-[38px] rounded-lg px-1.5 text-[10.5px] font-extrabold transition-colors ${
                      exportBitrate === br
                        ? 'morph-accent-solid shadow-sm'
                        : 'text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {br}k
                  </button>
                ))}
              </div>
            )}

            {/* [Roadmap Stage 4] Export Sample Rate (44.1 / 48 kHz) */}
            {(tab !== 'id3' || !isSourceValidMp3) && (
              <div
                role="radiogroup"
                aria-label={isTr ? 'Örnekleme hızı' : 'Sample rate'}
                className="flex items-center gap-0.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] p-0.5"
              >
                {([44100, 48000] as const).map((sr) => (
                  <button
                    key={sr}
                    type="button"
                    disabled={exporting}
                    onClick={() => setExportSampleRate(sr)}
                    className={`font-mono-num min-h-[38px] rounded-lg px-1.5 text-[10.5px] font-extrabold transition-colors ${
                      exportSampleRate === sr
                        ? 'morph-accent-solid shadow-sm'
                        : 'text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {sr === 44100 ? '44.1k' : '48k'}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={!buffer || exporting}
            onClick={handleExportAudio}
            className="morph-accent-btn flex min-h-[44px] items-center gap-2 rounded-2xl px-5 text-xs font-extrabold shadow-md disabled:opacity-40"
          >
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            <span>
              {exporting
                ? exportStep || (isTr ? 'İşleniyor...' : 'Processing...')
                : tab === 'id3'
                  ? isTr ? 'ID3 Etiketlerini Kaydet (MP3)' : 'Save ID3 Tags (MP3)'
                  : isTr
                    ? `İşle ve Kaydet (${(expAudioMultiFormatExport ? exportFormat : 'wav').toUpperCase()})`
                    : `Render & Save (${(expAudioMultiFormatExport ? exportFormat : 'wav').toUpperCase()})`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
