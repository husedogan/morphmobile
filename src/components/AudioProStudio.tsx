import React, {useEffect, useMemo, useRef, useState} from 'react';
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
  RotateCcw,
  Scissors,
  Sliders,
  Square,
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
  EQ_FREQUENCIES,
  EQ_PRESETS,
  Id3Tags,
  SilenceSegment,
  connectAudioEffectQueue,
  createAudioEffectQueueItem,
  decodeAudioBlob,
  detectSilenceSegments,
  estimateIntegratedLufs,
  extractWaveformPeaks,
  getAudioEffectModel,
  mergeOrMixAudioBuffers,
  processAudioStudio,
  readId3Tags,
  writeId3Tags,
} from '../engine/audioProOps';
import {transcodeAudioBlob} from '../engine/ffmpegOps';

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
  const [exportFormat, setExportFormat] = useState<'wav' | 'mp3' | 'm4a' | 'ogg' | 'flac'>('wav');
  const [exportStep, setExportStep] = useState('');
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [fadeIn, setFadeIn] = useState(0);
  const [fadeOut, setFadeOut] = useState(0);
  const [muteEnabled, setMuteEnabled] = useState(false);
  const [muteStart, setMuteStart] = useState(0);
  const [muteEnd, setMuteEnd] = useState(0);

  const expAudioLiveDspPreview = prefs?.expAudioLiveDspPreview !== false;
  const expAudioMultiFormatExport = prefs?.expAudioMultiFormatExport !== false;

  // Playback
  const [playing, setPlaying] = useState(false);
  const [playhead, setPlayhead] = useState(0);
  const playCtxRef = useRef<AudioContext | null>(null);
  const playSrcRef = useRef<AudioBufferSourceNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const playRafRef = useRef<number>(0);

  // DSP: EQ, Effect Processing Queue, Denoise, Compressor, Normalize
  const [eqBands, setEqBands] = useState<number[]>(() => [...EQ_PRESETS.flat.bands]);
  const [effectQueue, setEffectQueue] = useState<AudioEffectQueueItem[]>(() =>
    (prefs?.proAudioEffectQueue ?? []).map((id) => createAudioEffectQueueItem(id))
  );
  const [denoiseStrength, setDenoiseStrength] = useState(0);
  const [compressorEnabled, setCompressorEnabled] = useState(false);
  const [normalizeEnabled, setNormalizeEnabled] = useState(true);
  const [targetLufs, setTargetLufs] = useState<number | null>(null);
  const [ditherEnabled, setDitherEnabled] = useState(true);
  const [autoDucking, setAutoDucking] = useState(false);
  const [gain, setGain] = useState(1);
  const [pitchSemitones, setPitchSemitones] = useState(0);
  const [tempoRate, setTempoRate] = useState(1);
  const measuredLufs = useMemo(() => (buffer ? estimateIntegratedLufs(buffer) : null), [buffer]);

  // Microphone Recording
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordTimerRef = useRef<number | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);

  // Audio Merge / Overlay Mix
  const [mixFile, setMixFile] = useState<File | null>(null);
  const [mixMode, setMixMode] = useState<'append' | 'mix'>('append');
  const [mixGain, setMixGain] = useState(0.85);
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

  const handleApplyMix = async () => {
    if (!buffer || !mixFile) return;
    setMixing(true);
    setErrorMsg('');
    setMixNotice('');
    try {
      stopPlayback();
      const secBuf = await decodeAudioBlob(mixFile);
      const merged = mergeOrMixAudioBuffers(buffer, secBuf, mixMode, mixGain);
      setBuffer(merged);
      setPeaks(extractWaveformPeaks(merged, 1040));
      setTrimStart(0);
      setTrimEnd(merged.duration);
      setMuteStart(merged.duration * 0.35);
      setMuteEnd(merged.duration * 0.5);
      setPlayhead(0);
      setMixNotice(
        isTr
          ? `${mixMode === 'append' ? 'Uç uca birleştirildi' : 'Üst üste mikslendi'} (${fmtTime(merged.duration)}). Şimdi önizleyebilir veya dışa aktarabilirsiniz.`
          : `${mixMode === 'append' ? 'Appended' : 'Mixed'} (${fmtTime(merged.duration)}). Ready to preview or export.`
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
        const [decoded, tags] = await Promise.all([
          decodeAudioBlob(file),
          readId3Tags(file, file.name),
        ]);
        if (cancelled) {
          if (tags.coverDataUrl && tags.coverDataUrl.startsWith('blob:')) {
            URL.revokeObjectURL(tags.coverDataUrl);
          }
          return;
        }
        setBuffer(decoded);
        setPeaks(extractWaveformPeaks(decoded, 1040));
        setWaveZoom(1);
        setTrimStart(0);
        setTrimEnd(decoded.duration);
        setMuteStart(decoded.duration * 0.35);
        setMuteEnd(decoded.duration * 0.5);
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

  // Draw Waveform Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !peaks || !buffer) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(240, Math.floor(rect.width));
    const h = Math.max(120, Math.floor(rect.height));
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    const cs = typeof window !== 'undefined' ? getComputedStyle(document.documentElement) : null;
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

    // Playhead
    const xPlay = (playhead / dur) * w;
    ctx.fillStyle = ink;
    ctx.fillRect(xPlay - 1, 0, 2, h);
  }, [peaks, buffer, trimStart, trimEnd, fadeIn, fadeOut, waveZoom, playhead, silenceSegments, tab, removeSilence, muteEnabled, muteStart, muteEnd]);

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
    const cs = typeof window !== 'undefined' ? getComputedStyle(document.documentElement) : null;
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
    try {
      playSrcRef.current?.stop();
    } catch {
      // ignore
    }
    playSrcRef.current = null;
    analyserRef.current = null;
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
      try {
        playSrcRef.current?.stop();
      } catch {
        // ignore
      }
      playSrcRef.current = null;
      analyserRef.current = null;
      if (playCtxRef.current) {
        void playCtxRef.current.close().catch(() => {});
        playCtxRef.current = null;
      }
    };
  }, []);

  const togglePlayback = () => {
    if (!buffer) return;
    if (playing || playCtxRef.current) {
      stopPlayback();
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
    const ctx = new AudioCtx();
    playCtxRef.current = ctx;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = Math.max(0.5, Math.min(2.0, tempoRate));
    if (src.detune) {
      src.detune.value = Math.max(-1200, Math.min(1200, pitchSemitones * 100));
    }
    const effPreviewRate =
      Math.max(0.5, Math.min(2.0, tempoRate)) * Math.pow(2, Math.max(-12, Math.min(12, pitchSemitones)) / 12);

    // Live EQ preview during playback
    let head: AudioNode = src;
    for (let i = 0; i < EQ_FREQUENCIES.length; i++) {
      if (Math.abs(eqBands[i]) < 0.05) continue;
      const bq = ctx.createBiquadFilter();
      bq.type = i === 0 ? 'lowshelf' : i === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
      bq.frequency.value = EQ_FREQUENCIES[i];
      bq.gain.value = eqBands[i];
      head.connect(bq);
      head = bq;
    }

    // Live Audio Effect Processing Queue preview
    if (effectQueue.some((fx) => fx.enabled && fx.intensity > 0)) {
      head = connectAudioEffectQueue(ctx, head, effectQueue);
    }

    // Experimental Live Web Audio DSP Preview: Denoise filters + Dynamics Compressor
    if (expAudioLiveDspPreview) {
      if (denoiseStrength > 0) {
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 75 + denoiseStrength * 0.65;
        hp.Q.value = 0.8;
        head.connect(hp);
        head = hp;

        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = Math.max(5500, 14500 - denoiseStrength * 75);
        lp.Q.value = 0.7;
        head.connect(lp);
        head = lp;
      }
      if (compressorEnabled || normalizeEnabled) {
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = compressorEnabled ? -22 : -10;
        comp.knee.value = 18;
        comp.ratio.value = compressorEnabled ? 4.5 : 2.2;
        comp.attack.value = 0.01;
        comp.release.value = 0.18;
        head.connect(comp);
        head = comp;
      }
    }

    const startOffset = playhead >= trimStart && playhead < trimEnd - 0.1 ? playhead : trimStart;
    const dur = Math.max(0.1, trimEnd - startOffset);
    const startedAt = ctx.currentTime;

    const gNode = ctx.createGain();
    if (expAudioLiveDspPreview) {
      const clipLen = Math.max(0.05, trimEnd - trimStart);
      const effFi = Math.min(fadeIn, clipLen * 0.5);
      const effFo = Math.min(fadeOut, clipLen * 0.5);
      const hasMuteWin = muteEnabled && muteEnd > muteStart + 0.02;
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

      const rawPts = [
        startOffset,
        trimStart + effFi,
        trimEnd - effFo,
        trimEnd,
      ];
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

      gNode.gain.setValueAtTime(gainAt(startOffset), startedAt);
      for (let i = 1; i < pts.length; i++) {
        const pt = pts[i];
        gNode.gain.linearRampToValueAtTime(
          gainAt(pt),
          startedAt + (pt - startOffset) / Math.max(0.25, effPreviewRate)
        );
      }
    } else {
      gNode.gain.value = gain;
    }

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.76;
    analyserRef.current = analyser;

    head.connect(gNode);
    gNode.connect(analyser);
    analyser.connect(ctx.destination);

    const freqData = new Uint8Array(analyser.frequencyBinCount);
    const timeData = new Uint8Array(analyser.fftSize);

    src.start(0, startOffset, dur);
    playSrcRef.current = src;
    setPlaying(true);

    const tick = () => {
      if (playCtxRef.current !== ctx) return;
      const elapsed = (ctx.currentTime - startedAt) * effPreviewRate;
      const pos = startOffset + elapsed;
      if (pos >= trimEnd) {
        setPlayhead(trimStart);
        stopPlayback();
        return;
      }
      setPlayhead(pos);

      // Render live VU & frequency spectrum bar
      const vu = vuCanvasRef.current;
      const an = analyserRef.current;
      if (vu && an) {
        const rect = vu.getBoundingClientRect();
        const w = Math.max(200, Math.floor(rect.width || 300));
        const h = Math.max(28, Math.floor(rect.height || 32));
        if (vu.width !== w || vu.height !== h) {
          vu.width = w;
          vu.height = h;
        }
        const vctx = vu.getContext('2d');
        if (vctx) {
          an.getByteFrequencyData(freqData);
          an.getByteTimeDomainData(timeData);
          let peak = 0;
          for (let i = 0; i < timeData.length; i++) {
            const dev = Math.abs(timeData[i] - 128) / 128;
            if (dev > peak) peak = dev;
          }
          const cs = typeof window !== 'undefined' ? getComputedStyle(document.documentElement) : null;
          const bgSurface = cs?.getPropertyValue('--surface').trim() || '#0b111c';
          const accent = cs?.getPropertyValue('--accent').trim() || '#f0788a';
          const accentEnd = cs?.getPropertyValue('--accent-end').trim() || '#f43f5e';
          const danger = cs?.getPropertyValue('--danger').trim() || '#ef4444';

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
    src.onended = () => stopPlayback();
  };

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
      if (tab === 'id3') {
        const tagged = await writeId3Tags(file, id3);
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
      });
      const targetFmt = expAudioMultiFormatExport ? exportFormat : 'wav';
      let finalBlob = wavBlob;
      if (targetFmt !== 'wav') {
        setExportStep(
          isTr
            ? `${targetFmt.toUpperCase()} kodlanıyor...`
            : `Encoding ${targetFmt.toUpperCase()}...`
        );
        finalBlob = await transcodeAudioBlob(wavBlob, targetFmt, (msg) => setExportStep(msg));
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

        {/* Sub-Tabs */}
        <div className="grid grid-cols-5 gap-1 border-b border-[var(--line)] bg-[var(--inset)] p-1.5">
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
                className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl border px-1 py-1.5 text-center text-[10px] leading-tight font-bold transition-all sm:flex-row sm:gap-1.5 sm:px-2 sm:text-xs ${
                  active
                    ? 'morph-accent-btn border-transparent shadow-sm'
                    : 'border-transparent text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="max-w-full truncate">{isTr ? item.tr : item.en}</span>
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
                  {/* Waveform Zoom Controls (1x / 2x / 4x / 8x) */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[var(--muted)]">
                      {isTr ? 'Dalga Yakınlaştırma' : 'Waveform Zoom'}
                      {waveZoom > 1 && (
                        <span className="ml-1.5 font-normal opacity-80">
                          ({isTr ? 'Yatay kaydır' : 'Scroll horizontally'})
                        </span>
                      )}
                    </span>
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

                  {/* Horizontally Scrollable Zoomed Waveform */}
                  <div className="w-full overflow-x-auto rounded-xl">
                    <div style={{width: `${waveZoom * 100}%`, minWidth: '100%'}}>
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
                    </div>
                  </div>
                  <canvas
                    ref={vuCanvasRef}
                    className="h-8 w-full rounded-lg border border-[var(--line)] bg-[var(--surface)]"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={togglePlayback}
                        className="morph-accent-btn flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-bold"
                      >
                        {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                        <span>{playing ? (isTr ? 'Durdur' : 'Pause') : isTr ? 'Önizle' : 'Play'}</span>
                      </button>
                      <span className="font-mono-num text-[11px] text-[var(--ink)]">
                        {fmtTime(playhead)} / {fmtTime(buffer.duration)}
                      </span>
                    </div>
                    <div className="font-mono-num flex items-center gap-2 text-[11px] text-[var(--muted)]">
                      <span>{isTr ? 'Aralık:' : 'Range:'} {fmtTime(trimStart)} – {fmtTime(trimEnd)}</span>
                      <span className="font-bold text-[var(--accent-text)]">({fmtTime(trimEnd - trimStart)})</span>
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
                  <div className="rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-[var(--ink)]">
                        {isTr ? 'Perde & Hız (Pitch & Tempo)' : 'Pitch & Tempo'}
                      </p>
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
                    <button
                      type="button"
                      onClick={() => setRemoveSilence((v) => !v)}
                      className={`rounded-xl px-3.5 py-2 text-xs font-bold ${
                        removeSilence ? 'morph-accent-btn' : 'border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
                      }`}
                    >
                      {removeSilence ? (isTr ? 'Aktif' : 'Active') : isTr ? 'Etkinleştir' : 'Enable'}
                    </button>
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
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] px-4 pt-3 pb-[calc(var(--morph-safe-bottom,0px)+0.75rem)]">
          <div className="flex flex-wrap items-center gap-2">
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
                setWaveZoom(1);
                if (buffer) {
                  setTrimStart(0);
                  setTrimEnd(buffer.duration);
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
