import React, {useEffect, useState} from 'react';
import {MorphTabBar} from './MorphTabBar';
import {
  Activity,
  Copy,
  Crosshair,
  Download,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Play,
  Sparkles,
  Subtitles,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import {Lang} from '../data/i18n';
import {checkExportMemoryRisk} from '../engine/deviceGuard';
import {hasNativeFfmpeg, isNativeApp, runNativeFfmpeg, saveOrDownloadBlob} from '../engine/nativeBridge';
import {parseSubtitles} from '../engine/subtitleToolkit';
import {
  KINETIC_CAPTION_PRESETS,
  PROCEDURAL_SFX_LIBRARY,
  ProceduralSfxId,
  buildBgFillFilter,
  buildBeatCutPoints,
  buildDuckingVolumeFilter,
  buildKineticAssScript,
  buildSlideshowTimelineSpec,
  computeDuckingEnvelope,
  encodeMonoPcmToWav,
  synthesizeSfxPcm,
} from '../engine/videoMediaExtras';
import {
  MotionTrackKeyframe,
  MulticamSyncItem,
  buildTrackedOverlayFilter,
  rgbaToLuma,
  syncMulticamTracks,
  trackTemplateInFrames,
} from '../engine/videoTrackSync';

export interface VideoExtrasDrawerProps {
  open: boolean;
  lang: Lang;
  videoWidth?: number;
  videoHeight?: number;
  durationSec?: number;
  onExportBlob?: (blob: Blob, name: string, mime: string) => void;
  onApplyMotionTrackToLayer?: (keyframes: MotionTrackKeyframe[]) => void;
  targetLayerLabel?: string | null;
  onToast?: (msg: string) => void;
  onClose: () => void;
}

type VideoExtraTab = 'captions' | 'sfx' | 'beats' | 'reframe' | 'slideshow' | 'multicam' | 'track';

export const VideoExtrasDrawer: React.FC<VideoExtrasDrawerProps> = ({
  open,
  lang,
  videoWidth = 1920,
  videoHeight = 1080,
  durationSec = 30,
  onExportBlob,
  onApplyMotionTrackToLayer,
  targetLayerLabel = null,
  onToast,
  onClose,
}) => {
  const isTr = lang === 'tr';
  const [tab, setTab] = useState<VideoExtraTab>('captions');

  // VE-02: 12 Kinetic Captions
  const [selectedPresetId, setSelectedPresetId] = useState(KINETIC_CAPTION_PRESETS[0]?.id || 'capcut_pop');
  const [captionSrt, setCaptionSrt] = useState(
    '1\n00:00:00,200 --> 00:00:02,500\nMorphMobile Video Stüdyo\n\n2\n00:00:02,600 --> 00:00:05,000\n12 Kinetik Altyazı Stili'
  );

  // VE-06 & VE-07: Beat-Sync & Ducking
  const [beatResults, setBeatResults] = useState<number[]>([]);
  const [duckFilterText, setDuckFilterText] = useState('');

  // VE-01 & VE-14: Auto-Reframe & Background Fill
  const [targetRatio, setTargetRatio] = useState<'9:16' | '1:1' | '4:5' | '16:9'>('9:16');
  const [bgMode, setBgMode] = useState<'blur' | 'solid'>('blur');
  const [bgColor, setBgColor] = useState('#09090B');
  const [reframeFile, setReframeFile] = useState<File | null>(null);
  const [reframeBusy, setReframeBusy] = useState(false);

  // VE-13: Photo -> Ken Burns Slideshow
  const [slideCount, setSlideCount] = useState(5);
  const [slideDuration, setSlideDuration] = useState(3);
  const [slidePhotos, setSlidePhotos] = useState<File[]>([]);
  const [slideBusy, setSlideBusy] = useState(false);

  // VE-11: Multicam Audio Sync (2–3 camera clips)
  const [camFiles, setCamFiles] = useState<File[]>([]);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncResults, setSyncResults] = useState<MulticamSyncItem[]>([]);

  // VE-12: Motion Tracking (AI-free ZNCC block tracker)
  const [trackVideoFile, setTrackVideoFile] = useState<File | null>(null);
  const [trackRoiX, setTrackRoiX] = useState(35);
  const [trackRoiY, setTrackRoiY] = useState(35);
  const [trackRoiSize, setTrackRoiSize] = useState(24);
  const [trackBusy, setTrackBusy] = useState(false);
  const [trackKeyframes, setTrackKeyframes] = useState<MotionTrackKeyframe[]>([]);
  const [trackAnalyzedSec, setTrackAnalyzedSec] = useState<number>(0);
  const [trackClipDurSec, setTrackClipDurSec] = useState<number>(0);
  const [drawerNotice, setDrawerNotice] = useState<string | null>(null);

  useEffect(() => {
    setDrawerNotice(null);
  }, [targetLayerLabel]);

  if (!open) return null;

  const memRisk = checkExportMemoryRisk({
    width: videoWidth,
    height: videoHeight,
    durationSec,
    isWasm: !(isNativeApp() && hasNativeFfmpeg()),
  });

  const emitFile = async (blob: Blob, name: string, mime: string) => {
    if (onExportBlob) {
      onExportBlob(blob, name, mime);
    } else {
      await saveOrDownloadBlob(blob, name);
    }
    onToast?.(isTr ? `${name} hazırlandı.` : `${name} exported.`);
  };

  const copyTextToClipboard = async (text: string, labelTr: string, labelEn: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onToast?.(isTr ? `${labelTr} kopyalandı.` : `${labelEn} copied.`);
    } catch {
      onToast?.(isTr ? 'Panoya kopyalanamadı.' : 'Could not copy to clipboard.');
    }
  };

  const runExtraFfmpeg = async (
    inputs: Array<{name: string; blob: Blob}>,
    args: string[],
    outName: string
  ): Promise<Blob> => {
    if (isNativeApp() && hasNativeFfmpeg()) {
      try {
        const outs = await runNativeFfmpeg({
          args,
          inputFiles: inputs,
          outputNames: [outName],
        });
        const match = outs.find((o) => o.name === outName) ?? outs[0];
        if (match && match.blob.size > 0) {
          return new Blob([match.blob], {type: 'video/mp4'});
        }
      } catch {
        // Fall back to WASM FFmpeg
      }
    }
    const [{FFmpeg}, {acquireCoreUrls, loadInto, revokeCoreUrls}] = await Promise.all([
      import('@ffmpeg/ffmpeg'),
      import('../engine/ffmpegOps'),
    ]);
    const ff = new FFmpeg();
    const core = await acquireCoreUrls(false);
    try {
      await loadInto(ff, core);
      for (const inp of inputs) {
        await ff.writeFile(inp.name, new Uint8Array(await inp.blob.arrayBuffer()));
      }
      const rc = await ff.exec(args);
      if (rc !== 0) {
        throw new Error(isTr ? `FFmpeg işlemi başarısız oldu (kod ${rc}).` : `FFmpeg failed (code ${rc}).`);
      }
      const data = await ff.readFile(outName);
      const u8 = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
      const ab = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer;
      return new Blob([ab], {type: 'video/mp4'});
    } finally {
      try {
        ff.terminate();
      } catch {
        // ignore
      }
      revokeCoreUrls(core);
    }
  };

  const handleRenderReframe = async () => {
    if (!reframeFile || reframeBusy) return;
    setReframeBusy(true);
    try {
      const ext = (reframeFile.name.split('.').pop() || 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp4';
      const inName = `reframe_in.${ext}`;
      const outName = 'reframe_out.mp4';
      const filterBody = buildBgFillFilter(tw, th, bgMode, bgColor);
      const filterGraph = `[0:v]${filterBody}[vout]`;
      const args = [
        '-i',
        inName,
        '-filter_complex',
        filterGraph,
        '-map',
        '[vout]',
        '-map',
        '0:a?',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-movflags',
        '+faststart',
        '-y',
        outName,
      ];
      const blob = await runExtraFfmpeg([{name: inName, blob: reframeFile}], args, outName);
      const base = reframeFile.name.replace(/\.[^.]+$/, '') || 'video';
      await emitFile(blob, `${base}-${targetRatio.replace(':', 'x')}-${bgMode}.mp4`, 'video/mp4');
    } catch (err) {
      onToast?.(
        err instanceof Error
          ? err.message
          : isTr
            ? 'Reframe videosu oluşturulamadı.'
            : 'Failed to render reframed video.'
      );
    } finally {
      setReframeBusy(false);
    }
  };

  const handleRenderSlideshow = async () => {
    if (slidePhotos.length === 0 || slideBusy) return;
    setSlideBusy(true);
    try {
      const selected = slidePhotos.slice(0, 20);
      const fps = 25;
      const framesPerSlide = Math.max(fps, Math.round(slideDuration * fps));
      const inputs: Array<{name: string; blob: Blob}> = [];
      const args: string[] = [];
      const filterParts: string[] = [];
      const concatLabels: string[] = [];
      const outW = 1280;
      const outH = 720;

      for (let i = 0; i < selected.length; i++) {
        const f = selected[i];
        const ext = (f.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
        const inName = `slide_${i}.${ext}`;
        inputs.push({name: inName, blob: f});
        // Single-frame image input: zoompan expands 1 frame into exactly framesPerSlide frames (never combine with -loop 1 -t)
        args.push('-i', inName);
        const zoomExpr =
          i % 2 === 0
            ? `min(1.0+0.12*on/${framesPerSlide},1.12)`
            : `max(1.12-0.12*on/${framesPerSlide},1.0)`;
        filterParts.push(
          `[${i}:v]scale=${outW}:${outH}:force_original_aspect_ratio=decrease,pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,zoompan=z='${zoomExpr}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${framesPerSlide}:s=${outW}x${outH}:fps=${fps},format=yuv420p[v${i}]`
        );
        concatLabels.push(`[v${i}]`);
      }

      const outName = 'morph_slideshow.mp4';
      filterParts.push(`${concatLabels.join('')}concat=n=${selected.length}:v=1:a=0[vout]`);
      args.push(
        '-filter_complex',
        filterParts.join(';'),
        '-map',
        '[vout]',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        '-y',
        outName
      );
      const blob = await runExtraFfmpeg(inputs, args, outName);
      await emitFile(blob, `morph-slideshow-${selected.length}x${slideDuration}s.mp4`, 'video/mp4');
    } catch (err) {
      onToast?.(
        err instanceof Error
          ? err.message
          : isTr
            ? 'Slayt videosu oluşturulamadı.'
            : 'Failed to render slideshow video.'
      );
    } finally {
      setSlideBusy(false);
    }
  };

  const playSfx = (id: ProceduralSfxId) => {
    try {
      const pcm = synthesizeSfxPcm(id, 44100);
      const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
      const ctx = new AudioCtx();
      try {
        const buf = ctx.createBuffer(1, pcm.length, 44100);
        buf.getChannelData(0).set(pcm);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        src.onended = () => {
          void ctx.close().catch(() => {});
        };
        src.start();
      } catch (err) {
        void ctx.close().catch(() => {});
        throw err;
      }
    } catch {
      onToast?.(isTr ? 'Ses önizleme başlatılamadı.' : 'Could not preview audio.');
    }
  };

  const downloadSfx = async (id: ProceduralSfxId) => {
    const pcm = synthesizeSfxPcm(id, 44100);
    const wav = encodeMonoPcmToWav(pcm, 44100);
    const ab = wav.buffer.slice(wav.byteOffset, wav.byteOffset + wav.byteLength) as ArrayBuffer;
    await emitFile(new Blob([ab], {type: 'audio/wav'}), `morph-sfx-${id}.wav`, 'audio/wav');
  };

  const analyzeAudioForBeats = async (file: File) => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
      const ctx = new AudioCtx();
      try {
        const decoded = await ctx.decodeAudioData(await file.arrayBuffer());
        const ch = decoded.getChannelData(0);
        const cuts = buildBeatCutPoints(ch, decoded.sampleRate, {minIntervalSec: 0.45, sensitivity: 1.4});
        setBeatResults(cuts);
        const duckSegs = computeDuckingEnvelope(ch, decoded.sampleRate, {thresholdRms: 0.04, duckDb: -12});
        setDuckFilterText(buildDuckingVolumeFilter(duckSegs));
        onToast?.(
          isTr
            ? `${cuts.length} vuruş kesim noktası ve ${duckSegs.length} ducking aralığı bulundu.`
            : `Found ${cuts.length} beat cut(s) and ${duckSegs.length} ducking segment(s).`
        );
      } finally {
        void ctx.close().catch(() => {});
      }
    } catch {
      onToast?.(isTr ? 'Ses dosyası çözümlenemedi.' : 'Could not decode audio file.');
    }
  };

  const ratioDims: Record<typeof targetRatio, [number, number]> = {
    '9:16': [1080, 1920],
    '1:1': [1080, 1080],
    '4:5': [1080, 1350],
    '16:9': [1920, 1080],
  };
  const [tw, th] = ratioDims[targetRatio];
  const bgFilterPreview = buildBgFillFilter(tw, th, bgMode, bgColor);
  const slideshowSpec = buildSlideshowTimelineSpec(slideCount, {
    perPhotoSec: slideDuration,
    transitionSec: 0.5,
  });

  const runMulticamSync = async () => {
    if (camFiles.length < 2) return;
    setSyncBusy(true);
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
      const ctx = new AudioCtx();
      try {
        const decodedTracks: Array<{id: string; label: string; pcm: Float32Array; sampleRate: number}> = [];
        for (let i = 0; i < Math.min(3, camFiles.length); i++) {
          const f = camFiles[i];
          const buf = await ctx.decodeAudioData(await f.arrayBuffer());
          decodedTracks.push({
            id: `cam-${i + 1}`,
            label: f.name,
            pcm: buf.getChannelData(0),
            sampleRate: buf.sampleRate,
          });
        }
        const results = syncMulticamTracks(decodedTracks, 12);
        setSyncResults(results);
        onToast?.(
          isTr
            ? `${results.length} kamera ses imzasıyla senkronize edildi.`
            : `Synced ${results.length} camera tracks by audio signature.`
        );
      } finally {
        void ctx.close().catch(() => {});
      }
    } catch {
      onToast?.(
        isTr
          ? 'Kliplerin ses kanalı okunamadı. MP4/WAV/MP3 seçin.'
          : 'Could not decode clip audio tracks. Pick MP4/WAV/MP3 files.'
      );
    } finally {
      setSyncBusy(false);
    }
  };

  const runMotionTrack = async () => {
    if (!trackVideoFile) return;
    setTrackBusy(true);
    try {
      const url = URL.createObjectURL(trackVideoFile);
      try {
        const video = document.createElement('video');
        video.muted = true;
        video.playsInline = true;
        video.src = url;
        await new Promise<void>((resolve, reject) => {
          video.onloadedmetadata = () => resolve();
          video.onerror = () => reject(new Error('Video load failed'));
        });

        const totalDur = Math.max(0.5, Math.min(video.duration || 5, 20));
        const sampleCount = Math.max(6, Math.min(24, Math.round(totalDur * 3)));
        const analysisW = 160;
        const analysisH = Math.max(64, Math.round((analysisW * (video.videoHeight || 9)) / (video.videoWidth || 16)));
        const canvas = document.createElement('canvas');
        canvas.width = analysisW;
        canvas.height = analysisH;
        const ctx = canvas.getContext('2d', {willReadFrequently: true});
        if (!ctx) throw new Error('Canvas unavailable');

        const frames: Array<{timeSec: number; width: number; height: number; luma: Uint8Array}> = [];
        for (let i = 0; i < sampleCount; i++) {
          const t = (i / Math.max(1, sampleCount - 1)) * Math.max(0.1, totalDur - 0.05);
          if (Math.abs(video.currentTime - t) >= 0.01) {
            await new Promise<void>((resolve) => {
              let settled = false;
              const finish = () => {
                if (settled) return;
                settled = true;
                window.clearTimeout(timer);
                video.removeEventListener('seeked', finish);
                video.removeEventListener('error', finish);
                resolve();
              };
              const timer = window.setTimeout(finish, 1500);
              video.addEventListener('seeked', finish, {once: true});
              video.addEventListener('error', finish, {once: true});
              video.currentTime = t;
            });
          }
          ctx.drawImage(video, 0, 0, analysisW, analysisH);
          const imgData = ctx.getImageData(0, 0, analysisW, analysisH);
          frames.push({
            timeSec: t,
            width: analysisW,
            height: analysisH,
            luma: rgbaToLuma(imgData.data, analysisW, analysisH),
          });
        }

        const kfs = trackTemplateInFrames(
          frames,
          {
            x: trackRoiX / 100,
            y: trackRoiY / 100,
            w: trackRoiSize / 100,
            h: trackRoiSize / 100,
          },
          {searchRadiusPx: 22}
        );
        setTrackKeyframes(kfs);
        setTrackAnalyzedSec(totalDur);
        setTrackClipDurSec(video.duration || totalDur);
        const capHint =
          (video.duration || 0) > totalDur + 0.5
            ? isTr
              ? ` (ilk ${Math.round(totalDur)} sn / ${Math.round(video.duration)} sn)`
              : ` (first ${Math.round(totalDur)}s / ${Math.round(video.duration)}s)`
            : '';
        onToast?.(
          isTr
            ? `${kfs.length} karede hareket takibi tamamlandı${capHint}.`
            : `Motion tracking completed across ${kfs.length} frames${capHint}.`
        );
      } finally {
        URL.revokeObjectURL(url);
      }
    } catch {
      onToast?.(
        isTr
          ? 'Video kareleri çözümlenemedi. MP4/WebM seçin.'
          : 'Could not sample video frames. Pick an MP4/WebM clip.'
      );
    } finally {
      setTrackBusy(false);
    }
  };

  const tabs: Array<{id: VideoExtraTab; icon: React.ComponentType<{className?: string}>; tr: string; en: string}> = [
    {id: 'captions', icon: Subtitles, tr: 'Kinetik', en: 'Kinetic'},
    {id: 'sfx', icon: Volume2, tr: 'SFX', en: 'SFX'},
    {id: 'beats', icon: Activity, tr: 'Vuruş', en: 'Beat'},
    {id: 'reframe', icon: Layers, tr: 'Oran', en: 'Ratio'},
    {id: 'slideshow', icon: ImageIcon, tr: 'Slayt', en: 'Slides'},
    {id: 'multicam', icon: Video, tr: 'Multicam', en: 'Multicam'},
    {id: 'track', icon: Crosshair, tr: 'Takip', en: 'Track'},
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-2 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isTr ? 'Video Stüdyo Ek Araçları' : 'Video Studio Extra Tools'}
    >
      <div className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--accent-text)]" />
            <div>
              <h2 className="text-sm font-extrabold text-[var(--ink)]">
                {isTr ? 'Video Ek Araçları (Yerel)' : 'Video Extra Tools (Local)'}
              </h2>
              <p className="text-[11px] text-[var(--muted)]">
                {isTr ? 'Kinetik altyazı, telifsiz SFX, vuruş analizi, ducking ve arka plan' : 'Kinetic captions, SFX, beats, ducking & bg fill'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isTr ? 'Kapat' : 'Close'}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--inset)] text-[var(--ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {memRisk.risk !== 'none' && (
          <div className="border-b border-amber-500/35 bg-amber-500/12 px-4 py-2 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
            {isTr ? memRisk.messageTr : memRisk.messageEn}
          </div>
        )}

        <div className="border-b border-[var(--line)] px-3 py-2">
          <MorphTabBar
            ariaLabel={isTr ? 'Video ek araç sekmeleri' : 'Video extra tool tabs'}
            activeId={tab}
            onChange={(id) => setTab(id)}
            dense
            items={tabs.map((t) => ({
              id: t.id,
              label: isTr ? t.tr : t.en,
              Icon: t.icon,
            }))}
          />
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {tab === 'captions' && (
            <>
              <div className="grid grid-cols-2 gap-1.5">
                {KINETIC_CAPTION_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPresetId(p.id)}
                    className={`rounded-xl border px-2.5 py-2 text-left text-[11px] font-bold ${
                      selectedPresetId === p.id
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--ink)]'
                    }`}
                  >
                    {isTr ? p.nameTr : p.nameEn}
                  </button>
                ))}
              </div>
              <textarea
                rows={4}
                value={captionSrt}
                onChange={(e) => setCaptionSrt(e.target.value)}
                className="w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] p-2.5 font-mono text-[11px] text-[var(--ink)]"
              />
              <button
                type="button"
                onClick={() => {
                  const cues = parseSubtitles(captionSrt, 'srt');
                  const preset =
                    KINETIC_CAPTION_PRESETS.find((p) => p.id === selectedPresetId) || KINETIC_CAPTION_PRESETS[0];
                  const ass = buildKineticAssScript(cues, preset.id, {width: videoWidth, height: videoHeight});
                  void emitFile(
                    new Blob([ass], {type: 'text/plain;charset=utf-8'}),
                    `kinetic-${preset.id}.ass`,
                    'text/plain'
                  );
                }}
                className="morph-accent-btn flex h-10 w-full items-center justify-center gap-2 rounded-xl text-xs font-bold"
              >
                <Download className="h-4 w-4" />
                <span>{isTr ? 'Kinetik .ASS Altyazı İndir' : 'Export Kinetic .ASS Subtitles'}</span>
              </button>
            </>
          )}

          {tab === 'sfx' && (
            <div className="space-y-1.5">
              {PROCEDURAL_SFX_LIBRARY.map((sfx) => (
                <div
                  key={sfx.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-[var(--ink)]">
                      {isTr ? sfx.nameTr : sfx.nameEn}
                    </p>
                    <p className="text-[10px] text-[var(--muted)]">{sfx.category} · {sfx.durationSec}s</p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      onClick={() => playSfx(sfx.id)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"
                      aria-label={isTr ? 'Dinle' : 'Preview'}
                    >
                      <Play className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void downloadSfx(sfx.id)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--accent-text)]"
                      aria-label={isTr ? 'WAV İndir' : 'Download WAV'}
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'beats' && (
            <>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--line)] bg-[var(--inset)] py-3 text-xs font-bold text-[var(--ink)]">
                <Activity className="h-4 w-4 text-[var(--accent-text)]" />
                <span>{isTr ? 'Vuruş & Ducking için Ses Seç (MP3/WAV)' : 'Pick Audio for Beat-Cut & Ducking'}</span>
                <input
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void analyzeAudioForBeats(f);
                  }}
                />
              </label>
              {beatResults.length > 0 && (
                <div className="rounded-xl border border-[var(--line)] bg-[var(--inset)] p-3 space-y-2">
                  <p className="text-xs font-bold text-[var(--ink)]">
                    {isTr ? `Vuruş Kesim Noktaları (${beatResults.length})` : `Beat Cut Points (${beatResults.length})`}
                  </p>
                  <p className="font-mono text-[11px] text-[var(--muted)] break-all">
                    {beatResults.slice(0, 32).map((t) => `${t.toFixed(2)}s`).join(', ')}
                  </p>
                  <div className="grid grid-cols-2 gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        void copyTextToClipboard(
                          beatResults.map((t) => t.toFixed(3)).join(', '),
                          'Vuruş noktaları',
                          'Beat points'
                        )
                      }
                      className="flex h-8 items-center justify-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-[11px] font-bold text-[var(--ink)]"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>{isTr ? 'Noktaları Kopyala' : 'Copy Points'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const payload = JSON.stringify(
                          {
                            beatCount: beatResults.length,
                            beatsSec: beatResults.map((t) => Number(t.toFixed(3))),
                            duckingFilter: duckFilterText || null,
                          },
                          null,
                          2
                        );
                        void emitFile(
                          new Blob([payload], {type: 'application/json'}),
                          'morph-beat-markers.json',
                          'application/json'
                        );
                      }}
                      className="morph-accent-btn flex h-8 items-center justify-center gap-1.5 rounded-lg px-2 text-[11px] font-bold"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>{isTr ? 'JSON İndir' : 'Download JSON'}</span>
                    </button>
                  </div>
                </div>
              )}
              {duckFilterText && (
                <div className="rounded-xl border border-[var(--line)] bg-[var(--inset)] p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-[var(--ink)]">
                      {isTr ? 'Otomatik Ses Ducking FFmpeg Filtresi' : 'Auto Audio Ducking FFmpeg Filter'}
                    </p>
                    <button
                      type="button"
                      onClick={() => void copyTextToClipboard(duckFilterText, 'Ducking filtresi', 'Ducking filter')}
                      className="flex h-7 items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-[10.5px] font-bold text-[var(--ink)]"
                    >
                      <Copy className="h-3 w-3" />
                      <span>{isTr ? 'Kopyala' : 'Copy'}</span>
                    </button>
                  </div>
                  <code className="block break-all font-mono text-[10px] text-[var(--muted)]">{duckFilterText}</code>
                </div>
              )}
            </>
          )}

          {tab === 'reframe' && (
            <>
              <div className="grid grid-cols-4 gap-1.5">
                {(['9:16', '1:1', '4:5', '16:9'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setTargetRatio(r)}
                    className={`h-9 rounded-xl border text-xs font-bold ${
                      targetRatio === r
                        ? 'morph-accent-btn border-transparent'
                        : 'border-[var(--line)] bg-[var(--inset)] text-[var(--ink)]'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setBgMode('blur')}
                  className={`h-9 rounded-xl border text-xs font-bold ${
                    bgMode === 'blur' ? 'morph-accent-btn border-transparent' : 'border-[var(--line)] bg-[var(--inset)] text-[var(--ink)]'
                  }`}
                >
                  {isTr ? 'Bulanık Dolgu' : 'Blur Fill'}
                </button>
                <button
                  type="button"
                  onClick={() => setBgMode('solid')}
                  className={`h-9 rounded-xl border text-xs font-bold ${
                    bgMode === 'solid' ? 'morph-accent-btn border-transparent' : 'border-[var(--line)] bg-[var(--inset)] text-[var(--ink)]'
                  }`}
                >
                  {isTr ? 'Düz Renk Dolgu' : 'Solid Color'}
                </button>
              </div>
              {bgMode === 'solid' && (
                <input
                  type="color"
                  value={bgColor}
                  onChange={(e) => setBgColor(e.target.value)}
                  className="h-9 w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] p-1"
                />
              )}
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--line)] bg-[var(--inset)] py-2.5 text-xs font-bold text-[var(--ink)]">
                <Video className="h-4 w-4 text-[var(--accent-text)]" />
                <span className="truncate px-2">
                  {reframeFile
                    ? reframeFile.name
                    : isTr
                      ? 'Uygulanacak Videoyu Seç (MP4/MOV)'
                      : 'Pick Video to Reframe (MP4/MOV)'}
                </span>
                <input
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setReframeFile(f);
                  }}
                />
              </label>
              <div className="rounded-xl border border-[var(--line)] bg-[var(--inset)] p-3 text-[11px] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-[var(--ink)]">
                    {isTr ? `Hedef: ${tw}×${th}` : `Target: ${tw}×${th}`}
                  </p>
                  <button
                    type="button"
                    onClick={() => void copyTextToClipboard(bgFilterPreview, 'Reframe filtresi', 'Reframe filter')}
                    className="flex h-7 items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-[10.5px] font-bold text-[var(--ink)]"
                  >
                    <Copy className="h-3 w-3" />
                    <span>{isTr ? 'Filtreyi Kopyala' : 'Copy Filter'}</span>
                  </button>
                </div>
                <code className="block break-all font-mono text-[10px] text-[var(--muted)]">
                  {bgFilterPreview}
                </code>
              </div>
              <button
                type="button"
                disabled={!reframeFile || reframeBusy}
                onClick={() => void handleRenderReframe()}
                className="morph-accent-btn flex h-10 w-full items-center justify-center gap-2 rounded-xl text-xs font-bold disabled:opacity-50"
              >
                {reframeBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                <span>
                  {reframeBusy
                    ? isTr
                      ? 'Reframe Uygulanıyor…'
                      : 'Rendering Reframe…'
                    : isTr
                      ? `Reframe Uygula & Dışa Aktar (${targetRatio})`
                      : `Apply Reframe & Export (${targetRatio})`}
                </span>
              </button>
            </>
          )}

          {tab === 'slideshow' && (
            <>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--line)] bg-[var(--inset)] py-2.5 text-xs font-bold text-[var(--ink)]">
                <ImageIcon className="h-4 w-4 text-[var(--accent-text)]" />
                <span>
                  {slidePhotos.length > 0
                    ? isTr
                      ? `${slidePhotos.length} Fotoğraf Seçildi (Değiştir)`
                      : `${slidePhotos.length} Photo(s) Selected (Change)`
                    : isTr
                      ? 'Slayt İçin Fotoğrafları Seç (2–20)'
                      : 'Select Photos for Slideshow (2–20)'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const list = Array.from(e.target.files || []).slice(0, 20);
                    setSlidePhotos(list);
                    if (list.length >= 2) setSlideCount(list.length);
                  }}
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--muted)]">
                    {isTr ? 'Fotoğraf Sayısı' : 'Photo Count'}
                  </span>
                  <input
                    type="number"
                    min={2}
                    max={50}
                    value={slideCount}
                    onChange={(e) => setSlideCount(Math.max(2, Number(e.target.value) || 2))}
                    className="h-9 w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-xs text-[var(--ink)]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--muted)]">
                    {isTr ? 'Kare Süresi (sn)' : 'Per-Photo (sec)'}
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={15}
                    value={slideDuration}
                    onChange={(e) => setSlideDuration(Math.max(1, Number(e.target.value) || 3))}
                    className="h-9 w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-xs text-[var(--ink)]"
                  />
                </label>
              </div>
              <div className="rounded-xl border border-[var(--line)] bg-[var(--inset)] p-3 text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-[var(--ink)]">
                  <Film className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                  <span>
                    {isTr
                      ? `Ken Burns Planı: ${slideshowSpec.clips.length} sahne · ${slideshowSpec.totalDurationSec.toFixed(1)} sn`
                      : `Ken Burns Plan: ${slideshowSpec.clips.length} clips · ${slideshowSpec.totalDurationSec.toFixed(1)}s`}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--muted)]">
                  {slideshowSpec.clips
                    .slice(0, 4)
                    .map((c) => `#${c.index + 1} (${c.startSec}s–${c.endSec}s · ${c.transition})`)
                    .join(' · ')}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={slidePhotos.length === 0}
                  onClick={() => {
                    if (slidePhotos.length === 0) return;
                    const json = JSON.stringify(slideshowSpec, null, 2);
                    void emitFile(
                      new Blob([json], {type: 'application/json'}),
                      'morph-slideshow-plan.json',
                      'application/json'
                    );
                  }}
                  className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2 text-xs font-bold text-[var(--ink)] disabled:opacity-45"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{isTr ? 'Planı İndir' : 'Export Plan'}</span>
                </button>
                <button
                  type="button"
                  disabled={slidePhotos.length === 0 || slideBusy}
                  onClick={() => void handleRenderSlideshow()}
                  className="morph-accent-btn flex h-10 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-bold disabled:opacity-50"
                >
                  {slideBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Film className="h-4 w-4" />}
                  <span>
                    {slideBusy
                      ? isTr
                        ? 'Oluşturuluyor…'
                        : 'Rendering…'
                      : isTr
                        ? 'Video Oluştur (MP4)'
                        : 'Build Video (MP4)'}
                  </span>
                </button>
              </div>
            </>
          )}

          {tab === 'multicam' && (
            <>
              <p className="text-[11px] leading-relaxed text-[var(--muted)]">
                {isTr
                  ? '2–3 kamera klibini ses dalgası çapraz korelasyonu ile yapay zekasız, tamamen cihazında milisaniye hassasiyetinde eşler.'
                  : 'Aligns 2–3 camera clips locally via audio cross-correlation down to millisecond precision — zero AI required.'}
              </p>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--line)] bg-[var(--inset)] py-3 text-xs font-bold text-[var(--ink)]">
                <Video className="h-4 w-4 text-[var(--accent-text)]" />
                <span>
                  {camFiles.length > 0
                    ? `${camFiles.length} ${isTr ? 'klip seçildi (2–3)' : 'clips selected (2–3)'}`
                    : isTr
                      ? '2–3 Kamera Klibi veya Ses Dosyası Seç'
                      : 'Select 2–3 Camera Clips or Audio Tracks'}
                </span>
                <input
                  type="file"
                  multiple
                  accept="video/*,audio/*"
                  className="hidden"
                  onChange={(e) => {
                    setCamFiles(Array.from(e.target.files ?? []).slice(0, 3));
                    setSyncResults([]);
                  }}
                />
              </label>
              <button
                type="button"
                disabled={syncBusy || camFiles.length < 2}
                onClick={() => void runMulticamSync()}
                className="morph-accent-btn flex h-10 w-full items-center justify-center gap-2 rounded-xl text-xs font-bold disabled:opacity-40"
              >
                {syncBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Activity className="h-4 w-4" />}
                <span>{isTr ? 'Sesle Multicam Eşitle' : 'Sync Multicam by Audio'}</span>
              </button>
              {syncResults.length > 0 && (
                <div className="space-y-2">
                  {syncResults.map((item, idx) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-[var(--line)] bg-[var(--inset)] p-2.5 text-[11px]"
                    >
                      <div className="flex items-center justify-between gap-2 font-bold text-[var(--ink)]">
                        <span className="truncate">
                          {isTr ? `Kamera ${idx + 1}` : `Cam ${idx + 1}`}: {item.label}
                        </span>
                        <span className="shrink-0 font-mono text-[var(--accent-text)]">
                          {item.isReference
                            ? isTr
                              ? 'Referans'
                              : 'Ref'
                            : `${item.offsetSec >= 0 ? '+' : ''}${item.offsetSec.toFixed(3)}s`}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[10px] text-[var(--muted)]">
                        <span>
                          {isTr ? 'Güven' : 'Confidence'}: {Math.round(item.confidence * 100)}%
                        </span>
                        <code className="font-mono">{item.ffmpegOffsetHint}</code>
                      </div>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      void emitFile(
                        new Blob([JSON.stringify(syncResults, null, 2)], {type: 'application/json'}),
                        'multicam-sync-plan.json',
                        'application/json'
                      )
                    }
                    className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] text-xs font-bold text-[var(--ink)]"
                  >
                    <Download className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                    <span>{isTr ? 'Senkronizasyon Planını İndir (JSON)' : 'Export Sync Plan (JSON)'}</span>
                  </button>
                </div>
              )}
            </>
          )}

          {tab === 'track' && (
            <>
              <p className="text-[11px] leading-relaxed text-[var(--muted)]">
                {isTr
                  ? 'Seçili nesne bölgesini (ROI) kareler boyunca yerel blok-eşleme ile takip eder ve etiket/bulanıklaştırma için anahtar kare üretir.'
                  : 'Tracks a target region (ROI) across frames using local block-matching and exports tracking keyframes + FFmpeg overlay filter.'}
              </p>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--line)] bg-[var(--inset)] py-3 text-xs font-bold text-[var(--ink)]">
                <Crosshair className="h-4 w-4 text-[var(--accent-text)]" />
                <span className="truncate px-2">
                  {trackVideoFile ? trackVideoFile.name : isTr ? 'Takip Edilecek Video Seç' : 'Select Video to Track'}
                </span>
                <input
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => {
                    setTrackVideoFile(e.target.files?.[0] ?? null);
                    setTrackKeyframes([]);
                  }}
                />
              </label>
              <div className="grid grid-cols-3 gap-2 text-[11px]">
                <label className="space-y-1">
                  <span className="font-semibold text-[var(--muted)]">X ({trackRoiX}%)</span>
                  <input
                    type="range"
                    min={5}
                    max={75}
                    value={trackRoiX}
                    onChange={(e) => setTrackRoiX(Number(e.target.value))}
                    className="w-full"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[var(--muted)]">Y ({trackRoiY}%)</span>
                  <input
                    type="range"
                    min={5}
                    max={75}
                    value={trackRoiY}
                    onChange={(e) => setTrackRoiY(Number(e.target.value))}
                    className="w-full"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[var(--muted)]">{isTr ? 'Kutu' : 'Box'} ({trackRoiSize}%)</span>
                  <input
                    type="range"
                    min={12}
                    max={45}
                    value={trackRoiSize}
                    onChange={(e) => setTrackRoiSize(Number(e.target.value))}
                    className="w-full"
                  />
                </label>
              </div>
              <button
                type="button"
                disabled={trackBusy || !trackVideoFile}
                onClick={() => void runMotionTrack()}
                className="morph-accent-btn flex h-10 w-full items-center justify-center gap-2 rounded-xl text-xs font-bold disabled:opacity-40"
              >
                {trackBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Crosshair className="h-4 w-4" />}
                <span>{isTr ? 'Nesne Hareketini Takip Et' : 'Run Local Motion Tracking'}</span>
              </button>
              {trackKeyframes.length > 0 && (
                <div className="space-y-2 rounded-xl border border-[var(--line)] bg-[var(--inset)] p-3 text-[11px]">
                  <p className="font-bold text-[var(--ink)]">
                    {isTr
                      ? `${trackKeyframes.length} anahtar kare oluşturuldu`
                      : `${trackKeyframes.length} tracking keyframes generated`}
                  </p>
                  {trackClipDurSec > trackAnalyzedSec + 0.5 && (
                    <p className="text-[10.5px] text-[var(--warn-text)]">
                      {isTr
                        ? `İlk ${Math.round(trackAnalyzedSec)} sn analiz edildi (toplam klip: ${Math.round(trackClipDurSec)} sn).`
                        : `Analyzed first ${Math.round(trackAnalyzedSec)}s (clip length: ${Math.round(trackClipDurSec)}s).`}
                    </p>
                  )}
                  {onApplyMotionTrackToLayer && (
                    <div className="space-y-1">
                      <button
                        type="button"
                        disabled={!targetLayerLabel}
                        onClick={() => {
                          if (!targetLayerLabel) {
                            setDrawerNotice(
                              isTr
                                ? 'Lütfen önce bir PiP video/görsel, metin veya şekil katmanı seçin.'
                                : 'Please select a PiP video/image, text, or shape layer first.'
                            );
                            return;
                          }
                          onApplyMotionTrackToLayer(trackKeyframes);
                          setDrawerNotice(
                            isTr
                              ? `Uygulandı → ${targetLayerLabel} (${trackKeyframes.length} kare).`
                              : `Applied → ${targetLayerLabel} (${trackKeyframes.length} frames).`
                          );
                        }}
                        className="morph-accent-btn flex h-9 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-bold disabled:opacity-45"
                      >
                        <Crosshair className="h-3.5 w-3.5" />
                        <span>
                          {targetLayerLabel
                            ? isTr
                              ? `Uygula: ${targetLayerLabel}`
                              : `Apply: ${targetLayerLabel}`
                            : isTr
                              ? 'Seçili Katmana Uygula'
                              : 'Apply to Selected Layer'}
                        </span>
                      </button>
                      {(drawerNotice || !targetLayerLabel) && (
                        <p
                          role="status"
                          aria-live="polite"
                          className={`text-[10.5px] ${
                            targetLayerLabel ? 'text-[var(--accent-text)]' : 'text-[var(--warn-text)]'
                          }`}
                        >
                          {!targetLayerLabel
                            ? isTr
                              ? 'Hedef yok: önce zaman çizelgesinden PiP, metin veya şekil katmanı seçin.'
                              : 'No target: select a PiP, text, or shape layer on the timeline first.'
                            : drawerNotice}
                        </p>
                      )}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      void emitFile(
                        new Blob(
                          [
                            JSON.stringify(
                              {
                                keyframes: trackKeyframes,
                                ffmpegOverlayFilter: buildTrackedOverlayFilter(trackKeyframes, videoWidth, videoHeight),
                              },
                              null,
                              2
                            ),
                          ],
                          {type: 'application/json'}
                        ),
                        'motion-track-keyframes.json',
                        'application/json'
                      )
                    }
                    className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] text-xs font-bold text-[var(--ink)]"
                  >
                    <Download className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                    <span>{isTr ? 'Takip Verisini İndir (JSON)' : 'Export Tracking Keyframes (JSON)'}</span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
