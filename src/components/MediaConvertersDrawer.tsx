import React, {useEffect, useState} from 'react';
import {MorphTabBar} from './MorphTabBar';
import {
  ArrowRightLeft,
  Download,
  FileCode2,
  Film,
  LayoutGrid,
  Loader2,
  Music,
  Scissors,
  ShieldCheck,
  Subtitles,
  Upload,
  X,
} from 'lucide-react';
import {Lang} from '../data/i18n';
import {PickedFile, mimeFromExt} from '../data/models';
import {
  AUDIO_CONVERT_PROFILES,
  ExtendedAudioCodecId,
  LOUDNESS_TARGETS,
  LoudnessTargetId,
  buildAudioConvertArgs,
  buildLoudnormPass1Args,
  buildLoudnormPass2Args,
  parseLoudnormStats,
} from '../engine/audioExtras';
import {StructuredDataFormat, convertStructuredData} from '../engine/dataConvert';
import {checkExportMemoryRisk} from '../engine/deviceGuard';
import {runLocalFfmpegTool} from '../engine/ffmpegOps';
import {hasNativeFfmpeg, isNativeApp, runNativeFfmpeg, saveOrDownloadBlob} from '../engine/nativeBridge';
import {
  SubtitleFormat,
  SubtitleTimingAudit,
  convertSubtitles,
  detectSubtitleFormat,
  mergeDualSubtitles,
} from '../engine/subtitleToolkit';
import {
  buildAvSyncShiftArgs,
  buildLosslessTrimArgs,
  buildReplaceAudioTrackArgs,
} from '../engine/videoMediaExtras';

export interface MediaConvertersDrawerProps {
  open: boolean;
  lang: Lang;
  initialTab?: ConverterTab;
  showDualSubtitleMerger?: boolean;
  onExportBlob?: (blob: Blob, name: string, mime: string) => void;
  onToast?: (msg: string) => void;
  onClose: () => void;
}

export type ConverterTab = 'subtitles' | 'data' | 'audio' | 'lossless';

export const MediaConvertersDrawer: React.FC<MediaConvertersDrawerProps> = ({
  open,
  lang,
  initialTab = 'subtitles',
  showDualSubtitleMerger = false,
  onExportBlob,
  onToast,
  onClose,
}) => {
  const isTr = lang === 'tr';
  const [tab, setTab] = useState<ConverterTab>(initialTab);
  const [busy, setBusy] = useState(false);

  // CV-01: Subtitle Toolkit
  const [subInput, setSubInput] = useState(
    '1\n00:00:01,000 --> 00:00:03,500\nMerhaba MorphMobile!\n'
  );
  const [subTarget, setSubTarget] = useState<SubtitleFormat>('vtt');
  const [subShiftMs, setSubShiftMs] = useState(0);
  const [subSpeed, setSubSpeed] = useState(1);
  const [subOutput, setSubOutput] = useState('');

  // V-03: Dual-Subtitle Merger + Overlap Repair & CPS Audit
  const [dualPrimaryName, setDualPrimaryName] = useState('');
  const [dualPrimaryText, setDualPrimaryText] = useState('');
  const [dualSecondaryName, setDualSecondaryName] = useState('');
  const [dualSecondaryText, setDualSecondaryText] = useState('');
  const [dualFormat, setDualFormat] = useState<'srt' | 'ass'>('srt');
  const [dualOutput, setDualOutput] = useState('');
  const [dualAudit, setDualAudit] = useState<(SubtitleTimingAudit & {cueCount: number; matchedCount: number}) | null>(
    null
  );

  // CV-04: Data Converter
  const [dataFrom, setDataFrom] = useState<StructuredDataFormat>('json');
  const [dataTo, setDataTo] = useState<StructuredDataFormat>('csv');
  const [dataInput, setDataInput] = useState('[{"name":"Morph","version":"1.4.9"}]');
  const [dataOutput, setDataOutput] = useState('');

  // CV-02 & CV-08: Extended Audio + 2-Pass LUFS
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioCodec, setAudioCodec] = useState<ExtendedAudioCodecId>('flac');
  const [audioSampleRate, setAudioSampleRate] = useState(48000);
  const [lufsTarget, setLufsTarget] = useState<LoudnessTargetId | ''>('');

  // N-01 & N-02: Lossless Fast Cut (-c copy) & A/V Sync ±ms / Replace Audio
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [replaceAudioFile, setReplaceAudioFile] = useState<File | null>(null);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(10);
  const [avOffsetMs, setAvOffsetMs] = useState(0);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
    }
  }, [open, initialTab]);

  if (!open) return null;

  const emitBlob = async (blob: Blob, name: string, mime: string) => {
    if (onExportBlob) {
      onExportBlob(blob, name, mime);
    } else {
      await saveOrDownloadBlob(blob, name);
    }
    onToast?.(isTr ? `${name} kaydedildi.` : `${name} saved.`);
  };

  const runCustomFfmpeg = async (
    inputs: Array<{name: string; file: File}>,
    args: string[],
    outputName: string,
    outputMime: string,
    collectLogs = false
  ): Promise<{blob: Blob; logs: string}> => {
    if (isNativeApp() && hasNativeFfmpeg()) {
      const nativeLogs: string[] = [];
      try {
        const outs = await runNativeFfmpeg({
          args,
          inputFiles: inputs.map((inp) => ({name: inp.name, blob: inp.file})),
          outputNames: outputName ? [outputName] : [],
          onLine: collectLogs ? (line) => nativeLogs.push(line) : undefined,
        });
        const matched = outs.find((o) => o.name === outputName) ?? outs[0];
        if (!outputName || matched) {
          const blob = matched
            ? new Blob([matched.blob], {type: outputMime})
            : new Blob([], {type: outputMime});
          return {blob, logs: nativeLogs.join('\n')};
        }
      } catch (nativeErr) {
        console.warn('[Morph] Native FFmpeg fallback to WASM (custom):', nativeErr);
      }
    }

    const {runQueuedWasmFfmpeg, execFfmpegWithWatchdog} = await import('../engine/ffmpegOps');
    return await runQueuedWasmFfmpeg(async (ff) => {
      const logLines: string[] = [];
      const onLog = ({message}: {message: string}) => {
        if (collectLogs) logLines.push(message);
      };
      if (collectLogs) ff.on('log', onLog);
      const cleanupPaths = new Set<string>([outputName]);
      try {
        for (const inp of inputs) {
          cleanupPaths.add(inp.name);
          await ff.writeFile(inp.name, new Uint8Array(await inp.file.arrayBuffer()));
        }
        const rc = await execFfmpegWithWatchdog(ff, args, {
          stallTimeoutMs: 120_000,
          stage: 'media_converters',
        });
        if (rc !== 0) {
          throw new Error(
            isTr ? `FFmpeg işlemi başarısız oldu (kod ${rc}).` : `FFmpeg failed (exit code ${rc}).`
          );
        }
        const data = await ff.readFile(outputName);
        const u8 = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
        const ab = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer;
        return {blob: new Blob([ab], {type: outputMime}), logs: logLines.join('\n')};
      } finally {
        if (collectLogs) ff.off('log', onLog);
        for (const p of cleanupPaths) {
          await ff.deleteFile(p).catch(() => {});
        }
      }
    });
  };

  const runSubtitleConvert = () => {
    try {
      const detected = detectSubtitleFormat(subInput);
      const res = convertSubtitles(subInput, subTarget, {
        sourceFormat: detected,
        shiftMs: subShiftMs,
        speedFactor: subSpeed,
      });
      setSubOutput(res.output);
      onToast?.(
        isTr
          ? `${res.detectedSource.toUpperCase()} → ${subTarget.toUpperCase()} (${res.cueCount} satır)`
          : `${res.detectedSource.toUpperCase()} → ${subTarget.toUpperCase()} (${res.cueCount} cues)`
      );
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : String(err));
    }
  };

  const runDualSubtitleMerge = () => {
    if (!dualPrimaryText.trim()) {
      onToast?.(isTr ? 'Önce birincil altyazı dosyasını seçin.' : 'Please select a primary subtitle file first.');
      return;
    }
    try {
      const res = mergeDualSubtitles(dualPrimaryText, dualSecondaryText, dualFormat);
      setDualOutput(res.output);
      setDualAudit({
        ...res.audit,
        cueCount: res.cueCount,
        matchedCount: res.matchedCount,
      });
      onToast?.(
        isTr
          ? `${res.cueCount} satır birleştirildi (${res.matchedCount} eşleşti, ${res.audit.overlapCount} çakışma onarıldı)`
          : `Merged ${res.cueCount} cues (${res.matchedCount} matched, ${res.audit.overlapCount} overlaps repaired)`
      );
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : String(err));
    }
  };

  const runDataConvert = () => {
    try {
      const out = convertStructuredData(dataInput, dataFrom, dataTo);
      setDataOutput(out);
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : String(err));
    }
  };

  const runExtendedAudio = async () => {
    if (!audioFile) return;
    setBusy(true);
    try {
      const ext = (audioFile.name.split('.').pop() || 'mp3').toLowerCase();
      const inName = `in.${ext}`;
      const prof = AUDIO_CONVERT_PROFILES[audioCodec];
      const outName = `out.${prof.ext}`;
      const base = audioFile.name.replace(/\.[^.]+$/, '') || 'audio';

      if (lufsTarget) {
        let handledNative = false;
        if (isNativeApp() && hasNativeFfmpeg()) {
          try {
            const pass1Logs: string[] = [];
            await runNativeFfmpeg({
              args: buildLoudnormPass1Args(inName, lufsTarget),
              inputFiles: [{name: inName, blob: audioFile}],
              outputNames: [],
              onLine: (line) => pass1Logs.push(line),
            });
            const stats = parseLoudnormStats(pass1Logs.join('\n'));
            const pass2 = stats
              ? buildLoudnormPass2Args(inName, outName, lufsTarget, stats, {
                  codec: audioCodec,
                  sampleRateHz: audioSampleRate,
                })
              : buildAudioConvertArgs(inName, outName, audioCodec, {sampleRateHz: audioSampleRate});
            const outs = await runNativeFfmpeg({
              args: pass2,
              inputFiles: [{name: inName, blob: audioFile}],
              outputNames: [outName],
            });
            const out = outs.find((o) => o.name === outName) ?? outs[0];
            if (out && out.blob.size > 0) {
              await emitBlob(
                new Blob([out.blob], {type: prof.mime}),
                `${base}-${lufsTarget}.${prof.ext}`,
                prof.mime
              );
              handledNative = true;
            }
          } catch (nativeErr) {
            console.warn('[Morph] Native FFmpeg fallback to WASM (2-pass LUFS):', nativeErr);
            handledNative = false;
          }
        }
        if (!handledNative) {
          const {runQueuedWasmFfmpeg, execFfmpegWithWatchdog} = await import('../engine/ffmpegOps');
          const outBlob = await runQueuedWasmFfmpeg(async (ff) => {
            const logs: string[] = [];
            const onLog = ({message}: {message: string}) => logs.push(message);
            ff.on('log', onLog);
            try {
              await ff.writeFile(inName, new Uint8Array(await audioFile.arrayBuffer()));
              const rc1 = await execFfmpegWithWatchdog(ff, buildLoudnormPass1Args(inName, lufsTarget), {
                stallTimeoutMs: 120_000,
                stage: 'media_converters_lufs_p1',
              });
              if (rc1 !== 0) {
                throw new Error(
                  isTr ? `LUFS analiz aşaması başarısız oldu (kod ${rc1}).` : `LUFS analysis pass failed (code ${rc1}).`
                );
              }
              const stats = parseLoudnormStats(logs.join('\n'));
              const pass2 = stats
                ? buildLoudnormPass2Args(inName, outName, lufsTarget, stats, {
                    codec: audioCodec,
                    sampleRateHz: audioSampleRate,
                  })
                : buildAudioConvertArgs(inName, outName, audioCodec, {sampleRateHz: audioSampleRate});
              const rc2 = await execFfmpegWithWatchdog(ff, pass2, {
                stallTimeoutMs: 120_000,
                stage: 'media_converters_lufs_p2',
              });
              if (rc2 !== 0) {
                throw new Error(
                  isTr ? `LUFS kodlama aşaması başarısız oldu (kod ${rc2}).` : `LUFS encode pass failed (code ${rc2}).`
                );
              }
              const data = await ff.readFile(outName);
              const u8 = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
              const ab = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer;
              return new Blob([ab], {type: prof.mime});
            } finally {
              ff.off('log', onLog);
              await ff.deleteFile(inName).catch(() => {});
              await ff.deleteFile(outName).catch(() => {});
            }
          });
          await emitBlob(outBlob, `${base}-${lufsTarget}.${prof.ext}`, prof.mime);
        }
      } else {
        const args = buildAudioConvertArgs(inName, outName, audioCodec, {
          sampleRateHz: audioSampleRate,
        });
        const {blob} = await runCustomFfmpeg([{name: inName, file: audioFile}], args, outName, prof.mime);
        await emitBlob(blob, `${base}.${prof.ext}`, prof.mime);
      }
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const runLosslessVideoOp = async (mode: 'trim' | 'sync' | 'replace') => {
    if (!videoFile) return;
    const risk = checkExportMemoryRisk({
      width: 1920,
      height: 1080,
      isWasm: !(isNativeApp() && hasNativeFfmpeg()),
    });
    if (risk.risk === 'high') {
      onToast?.(isTr ? risk.messageTr || '' : risk.messageEn || '');
    }
    setBusy(true);
    try {
      const ext = (videoFile.name.split('.').pop() || 'mp4').toLowerCase();
      const inName = `vid.${ext}`;
      const outName = `out.${ext}`;
      const base = videoFile.name.replace(/\.[^.]+$/, '') || 'video';
      if (mode === 'trim') {
        const args = buildLosslessTrimArgs(inName, outName, trimStart, trimEnd > trimStart ? trimEnd : undefined);
        const {blob} = await runCustomFfmpeg([{name: inName, file: videoFile}], args, outName, videoFile.type || 'video/mp4');
        await emitBlob(blob, `${base}-lossless-cut.${ext}`, videoFile.type || 'video/mp4');
      } else if (mode === 'sync') {
        const args = buildAvSyncShiftArgs(inName, outName, avOffsetMs);
        const {blob} = await runCustomFfmpeg([{name: inName, file: videoFile}], args, outName, videoFile.type || 'video/mp4');
        await emitBlob(blob, `${base}-sync-${avOffsetMs}ms.${ext}`, videoFile.type || 'video/mp4');
      } else if (mode === 'replace' && replaceAudioFile) {
        const aExt = (replaceAudioFile.name.split('.').pop() || 'mp3').toLowerCase();
        const aName = `aud.${aExt}`;
        const args = buildReplaceAudioTrackArgs(inName, aName, 'out.mp4', true);
        const {blob} = await runCustomFfmpeg(
          [
            {name: inName, file: videoFile},
            {name: aName, file: replaceAudioFile},
          ],
          args,
          'out.mp4',
          'video/mp4'
        );
        await emitBlob(blob, `${base}-new-audio.mp4`, 'video/mp4');
      }
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const runVideoQuickWin = async (
    toolId: 'video_convert' | 'video_storyboard' | 'video_compat_fix',
    options: Record<string, string>
  ) => {
    if (!videoFile) return;
    setBusy(true);
    try {
      const ext = (videoFile.name.split('.').pop() || 'mp4').toLowerCase();
      const baseName = videoFile.name.replace(/\.[^.]+$/, '') || 'video';
      const picked: PickedFile = {
        id: `drawer-${Date.now()}`,
        file: videoFile,
        name: videoFile.name,
        baseName,
        ext,
        size: videoFile.size,
        mime: videoFile.type || mimeFromExt(ext),
        kind: 'video',
      };
      const results = await runLocalFfmpegTool(toolId, [picked], options, () => {});
      const first = results[0];
      if (!first) {
        throw new Error(isTr ? 'Çıktı üretilemedi.' : 'No output produced.');
      }
      const outExt = (first.name.split('.').pop() || 'mp4').toLowerCase();
      await emitBlob(first.blob, first.name, first.blob.type || mimeFromExt(outExt));
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{id: ConverterTab; icon: React.ComponentType<{className?: string}>; tr: string; en: string}> = [
    {id: 'subtitles', icon: Subtitles, tr: 'Altyazı', en: 'Subtitles'},
    {id: 'data', icon: FileCode2, tr: 'Veri', en: 'Data'},
    {id: 'audio', icon: Music, tr: 'FLAC/LUFS', en: 'FLAC/LUFS'},
    {id: 'lossless', icon: Scissors, tr: 'Hızlı Kes', en: 'Lossless'},
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-2 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isTr ? 'Gelişmiş Dönüştürücüler' : 'Advanced Converters'}
    >
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
          <div>
            <h2 className="text-sm font-extrabold text-[var(--ink)]">
              {isTr ? 'Altyazı, Veri, FLAC/LUFS & Kayıpsız Video' : 'Subtitles, Data, FLAC/LUFS & Lossless Video'}
            </h2>
            <p className="text-[11px] text-[var(--muted)]">
              {isTr ? 'Tamamen cihaz içi · sıfır bulut yüklemesi' : '100% on-device · zero cloud upload'}
            </p>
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

        <div className="border-b border-[var(--line)] px-3 py-2">
          <MorphTabBar
            ariaLabel={isTr ? 'Dönüştürücü sekmeleri' : 'Converter tabs'}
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
          {tab === 'subtitles' && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--ink)]">
                  <Upload className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                  <span>{isTr ? 'Dosya Yükle' : 'Load File'}</span>
                  <input
                    type="file"
                    accept=".srt,.vtt,.ass,.sbv,.txt"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) setSubInput(await f.text());
                    }}
                  />
                </label>
                <select
                  value={subTarget}
                  onChange={(e) => setSubTarget(e.target.value as SubtitleFormat)}
                  className="h-8 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2 text-xs font-bold text-[var(--ink)]"
                >
                  <option value="srt">→ SRT</option>
                  <option value="vtt">→ VTT</option>
                  <option value="ass">→ ASS</option>
                  <option value="sbv">→ SBV</option>
                </select>
                <input
                  type="number"
                  value={subShiftMs}
                  onChange={(e) => setSubShiftMs(Number(e.target.value) || 0)}
                  placeholder="±ms"
                  className="h-8 w-20 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2 text-xs text-[var(--ink)]"
                  title={isTr ? 'Zaman kaydırma (ms)' : 'Shift (ms)'}
                />
                <input
                  type="number"
                  step={0.05}
                  min={0.5}
                  max={2}
                  value={subSpeed}
                  onChange={(e) => setSubSpeed(Number(e.target.value) || 1)}
                  className="h-8 w-16 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2 text-xs text-[var(--ink)]"
                  title={isTr ? 'Hız çarpanı' : 'Speed scale'}
                />
              </div>
              <textarea
                rows={4}
                value={subInput}
                onChange={(e) => setSubInput(e.target.value)}
                className="w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] p-2.5 font-mono text-[11px] text-[var(--ink)]"
              />
              <button
                type="button"
                onClick={runSubtitleConvert}
                className="morph-accent-btn flex h-9 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-bold"
              >
                <ArrowRightLeft className="h-3.5 w-3.5" />
                <span>{isTr ? 'Altyazıyı Dönüştür' : 'Convert Subtitles'}</span>
              </button>
              {subOutput && (
                <div className="space-y-1.5">
                  <textarea
                    rows={4}
                    readOnly
                    value={subOutput}
                    className="w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] p-2.5 font-mono text-[11px] text-[var(--ink)]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void emitBlob(
                        new Blob([subOutput], {type: 'text/plain;charset=utf-8'}),
                        `subtitles.${subTarget}`,
                        'text/plain'
                      )
                    }
                    className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] text-xs font-bold text-[var(--ink)]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{isTr ? `subtitles.${subTarget} İndir` : `Download subtitles.${subTarget}`}</span>
                  </button>
                </div>
              )}

              {showDualSubtitleMerger && (
              <div className="space-y-2 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-[var(--ink)]">
                    {isTr ? 'Çift Dilli Altyazı (Dual-Sub)' : 'Dual-Language Subtitles (Dual-Sub)'}
                  </p>
                  <div className="flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] p-0.5">
                    {(['srt', 'ass'] as const).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => setDualFormat(fmt)}
                        className={`rounded-md px-2 py-0.5 text-[11px] font-bold uppercase transition-colors ${
                          dualFormat === fmt
                            ? 'bg-[var(--accent)] text-white'
                            : 'text-[var(--muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="text-[11px] text-[var(--muted)]">
                  {isTr
                    ? 'İki altyazıyı zaman penceresine göre hizalar, çakışmaları onarır ve 20 CPS üstünü denetler.'
                    : 'Aligns two subtitle files by time window, repairs overlaps, and audits cues over 20 CPS.'}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex h-8 cursor-pointer items-center gap-1.5 truncate rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-[11px] font-medium text-[var(--ink)]">
                    <Upload className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                    <span className="truncate">
                      {dualPrimaryName || (isTr ? '1. Altyazı (Alt)' : '1st Sub (Bottom)')}
                    </span>
                    <input
                      type="file"
                      accept=".srt,.vtt,.ass,.sbv,.txt"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          setDualPrimaryName(f.name);
                          setDualPrimaryText(await f.text());
                        }
                      }}
                    />
                  </label>
                  <label className="flex h-8 cursor-pointer items-center gap-1.5 truncate rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-[11px] font-medium text-[var(--ink)]">
                    <Upload className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                    <span className="truncate">
                      {dualSecondaryName || (isTr ? '2. Altyazı (Üst)' : '2nd Sub (Top)')}
                    </span>
                    <input
                      type="file"
                      accept=".srt,.vtt,.ass,.sbv,.txt"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          setDualSecondaryName(f.name);
                          setDualSecondaryText(await f.text());
                        }
                      }}
                    />
                  </label>
                </div>
                <button
                  type="button"
                  disabled={!dualPrimaryText.trim()}
                  onClick={runDualSubtitleMerge}
                  className="morph-accent-btn flex h-9 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-bold disabled:opacity-40"
                >
                  <Subtitles className="h-3.5 w-3.5" />
                  <span>{isTr ? 'Birleştir & Zaman Denetle' : 'Merge & Audit Timing'}</span>
                </button>
                {dualAudit && (
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    <span className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 py-0.5 font-semibold text-[var(--ink)]">
                      {isTr
                        ? `${dualAudit.matchedCount}/${dualAudit.cueCount} eşleşti`
                        : `${dualAudit.matchedCount}/${dualAudit.cueCount} matched`}
                    </span>
                    <span
                      className={`rounded-lg border px-2 py-0.5 font-semibold ${
                        dualAudit.overlapCount > 0
                          ? 'border-amber-500/40 bg-amber-500/12 text-amber-700 dark:text-amber-300'
                          : 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {isTr
                        ? `${dualAudit.overlapCount} çakışma onarıldı`
                        : `${dualAudit.overlapCount} overlaps repaired`}
                    </span>
                    <span
                      className={`rounded-lg border px-2 py-0.5 font-semibold ${
                        dualAudit.highCpsCount > 0
                          ? 'border-amber-500/40 bg-amber-500/12 text-amber-700 dark:text-amber-300'
                          : 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {isTr
                        ? `Maks ${dualAudit.maxCps} CPS · ${dualAudit.highCpsCount} hızlı (>20)`
                        : `Max ${dualAudit.maxCps} CPS · ${dualAudit.highCpsCount} fast (>20)`}
                    </span>
                  </div>
                )}
                {dualOutput && (
                  <button
                    type="button"
                    onClick={() =>
                      void emitBlob(
                        new Blob([dualOutput], {type: 'text/plain;charset=utf-8'}),
                        `dual-subtitles.${dualFormat}`,
                        'text/plain'
                      )
                    }
                    className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] text-xs font-bold text-[var(--ink)]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>
                      {isTr
                        ? `dual-subtitles.${dualFormat} İndir`
                        : `Download dual-subtitles.${dualFormat}`}
                    </span>
                  </button>
                )}
              </div>
              )}
            </>
          )}

          {tab === 'data' && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={dataFrom}
                  onChange={(e) => setDataFrom(e.target.value as StructuredDataFormat)}
                  className="h-9 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-xs font-bold text-[var(--ink)]"
                >
                  <option value="json">{isTr ? 'Kaynak: JSON' : 'Source: JSON'}</option>
                  <option value="csv">{isTr ? 'Kaynak: CSV' : 'Source: CSV'}</option>
                  <option value="xml">{isTr ? 'Kaynak: XML' : 'Source: XML'}</option>
                  <option value="yaml">{isTr ? 'Kaynak: YAML' : 'Source: YAML'}</option>
                </select>
                <select
                  value={dataTo}
                  onChange={(e) => setDataTo(e.target.value as StructuredDataFormat)}
                  className="h-9 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-xs font-bold text-[var(--ink)]"
                >
                  <option value="json">{isTr ? 'Hedef: JSON' : 'Target: JSON'}</option>
                  <option value="csv">{isTr ? 'Hedef: CSV' : 'Target: CSV'}</option>
                  <option value="xml">{isTr ? 'Hedef: XML' : 'Target: XML'}</option>
                  <option value="yaml">{isTr ? 'Hedef: YAML' : 'Target: YAML'}</option>
                </select>
              </div>
              <textarea
                rows={4}
                value={dataInput}
                onChange={(e) => setDataInput(e.target.value)}
                className="w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] p-2.5 font-mono text-[11px] text-[var(--ink)]"
              />
              <button
                type="button"
                onClick={runDataConvert}
                className="morph-accent-btn flex h-9 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-bold"
              >
                <ArrowRightLeft className="h-3.5 w-3.5" />
                <span>{isTr ? 'Dönüştür' : 'Convert'}</span>
              </button>
              {dataOutput && (
                <div className="space-y-1.5">
                  <textarea
                    rows={4}
                    readOnly
                    value={dataOutput}
                    className="w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] p-2.5 font-mono text-[11px] text-[var(--ink)]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void emitBlob(
                        new Blob([dataOutput], {type: 'text/plain;charset=utf-8'}),
                        `converted.${dataTo}`,
                        'text/plain'
                      )
                    }
                    className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--inset)] text-xs font-bold text-[var(--ink)]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{isTr ? `converted.${dataTo} İndir` : `Download converted.${dataTo}`}</span>
                  </button>
                </div>
              )}
            </>
          )}

          {tab === 'audio' && (
            <>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--line)] bg-[var(--inset)] py-3 text-xs font-bold text-[var(--ink)]">
                <Upload className="h-4 w-4 text-[var(--accent-text)]" />
                <span className="truncate px-2">
                  {audioFile ? audioFile.name : isTr ? 'Ses Dosyası Seç (FLAC/Opus/ALAC/LUFS)' : 'Pick Audio File'}
                </span>
                <input
                  type="file"
                  accept="audio/*,video/*"
                  className="hidden"
                  onChange={(e) => setAudioFile(e.target.files?.[0] || null)}
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={audioCodec}
                  onChange={(e) => setAudioCodec(e.target.value as ExtendedAudioCodecId)}
                  className="h-9 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-xs font-bold text-[var(--ink)]"
                >
                  {(Object.keys(AUDIO_CONVERT_PROFILES) as ExtendedAudioCodecId[]).map((c) => (
                    <option key={c} value={c}>
                      {isTr ? AUDIO_CONVERT_PROFILES[c].labelTr : AUDIO_CONVERT_PROFILES[c].labelEn} (.{AUDIO_CONVERT_PROFILES[c].ext})
                    </option>
                  ))}
                </select>
                <select
                  value={audioSampleRate}
                  onChange={(e) => setAudioSampleRate(Number(e.target.value))}
                  className="h-9 rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-xs font-bold text-[var(--ink)]"
                >
                  <option value={44100}>44.1 kHz</option>
                  <option value={48000}>48 kHz</option>
                  <option value={96000}>96 kHz</option>
                </select>
              </div>
              <select
                value={lufsTarget}
                onChange={(e) => setLufsTarget(e.target.value as LoudnessTargetId | '')}
                className="h-9 w-full rounded-xl border border-[var(--line)] bg-[var(--inset)] px-2.5 text-xs font-bold text-[var(--ink)]"
              >
                <option value="">{isTr ? 'LUFS Normalizasyon: Kapalı' : 'LUFS Normalization: Off'}</option>
                {(Object.keys(LOUDNESS_TARGETS) as LoudnessTargetId[]).map((id) => (
                  <option key={id} value={id}>
                    {isTr ? LOUDNESS_TARGETS[id].labelTr : LOUDNESS_TARGETS[id].labelEn} (2-Pass)
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy || !audioFile}
                onClick={() => void runExtendedAudio()}
                className="morph-accent-btn flex h-10 w-full items-center justify-center gap-2 rounded-xl text-xs font-bold disabled:opacity-40"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Music className="h-4 w-4" />}
                <span>{isTr ? 'Sesi Dönüştür ve Kaydet' : 'Convert & Save Audio'}</span>
              </button>
            </>
          )}

          {tab === 'lossless' && (
            <>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--line)] bg-[var(--inset)] py-3 text-xs font-bold text-[var(--ink)]">
                <Upload className="h-4 w-4 text-[var(--accent-text)]" />
                <span className="truncate px-2">
                  {videoFile
                    ? videoFile.name
                    : isTr
                      ? 'Video Seç (Kayıpsız Kes / WebP / Storyboard / Onar)'
                      : 'Pick Video (Lossless Cut / WebP / Storyboard / Fix)'}
                </span>
                <input
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => setVideoFile(e.target.files?.[0] || null)}
                />
              </label>

              <div className="space-y-2 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
                <p className="text-xs font-bold text-[var(--ink)]">
                  {isTr ? 'N-01 · Kayıpsız Hızlı Kesme (-c copy)' : 'N-01 · Lossless Fast Cut (-c copy)'}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={trimStart}
                    onChange={(e) => setTrimStart(Number(e.target.value) || 0)}
                    placeholder={isTr ? 'Başlangıç (sn)' : 'Start (s)'}
                    className="h-8 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-xs text-[var(--ink)]"
                  />
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={trimEnd}
                    onChange={(e) => setTrimEnd(Number(e.target.value) || 0)}
                    placeholder={isTr ? 'Bitiş (sn)' : 'End (s)'}
                    className="h-8 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-xs text-[var(--ink)]"
                  />
                </div>
                <button
                  type="button"
                  disabled={busy || !videoFile}
                  onClick={() => void runLosslessVideoOp('trim')}
                  className="morph-accent-btn flex h-9 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-bold disabled:opacity-40"
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Scissors className="h-3.5 w-3.5" />}
                  <span>{isTr ? 'Kayıpsız Hızlı Kes' : 'Lossless Cut Now'}</span>
                </button>
              </div>

              <div className="space-y-2 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
                <p className="text-xs font-bold text-[var(--ink)]">
                  {isTr ? 'N-02 · Ses Kayması Düzeltme (±ms) & Ses Değiştir' : 'N-02 · A/V Sync Offset (±ms) & Replace Audio'}
                </p>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    step={50}
                    value={avOffsetMs}
                    onChange={(e) => setAvOffsetMs(Number(e.target.value) || 0)}
                    placeholder={isTr ? '±ms (örn. -250)' : '±ms (e.g. -250)'}
                    className="h-8 flex-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-xs text-[var(--ink)]"
                  />
                  <button
                    type="button"
                    disabled={busy || !videoFile}
                    onClick={() => void runLosslessVideoOp('sync')}
                    className="h-8 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--ink)] disabled:opacity-40"
                  >
                    {isTr ? 'Kaydır' : 'Shift'}
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <label className="flex h-8 flex-1 cursor-pointer items-center truncate rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-[11px] text-[var(--muted)]">
                    <span className="truncate">
                      {replaceAudioFile ? replaceAudioFile.name : isTr ? 'Yeni ses dosyası seç...' : 'Pick replacement audio...'}
                    </span>
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => setReplaceAudioFile(e.target.files?.[0] || null)}
                    />
                  </label>
                  <button
                    type="button"
                    disabled={busy || !videoFile || !replaceAudioFile}
                    onClick={() => void runLosslessVideoOp('replace')}
                    className="h-8 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--ink)] disabled:opacity-40"
                  >
                    {isTr ? 'Değiştir' : 'Replace'}
                  </button>
                </div>
              </div>

              <div className="space-y-2 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
                <p className="text-xs font-bold text-[var(--ink)]">
                  {isTr ? 'Animasyonlu WebP & 4×4 Storyboard' : 'Animated WebP & 4×4 Storyboard'}
                </p>
                <p className="text-[11px] text-[var(--muted)]">
                  {isTr
                    ? 'İlk 8 sn 12 FPS animasyonlu WebP veya 16 karelik 4×4 önizleme tablosu üret.'
                    : 'Create an 8s 12 FPS animated WebP or a 16-frame 4×4 contact sheet.'}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busy || !videoFile}
                    onClick={() => void runVideoQuickWin('video_convert', {format: 'webp'})}
                    className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 text-xs font-bold text-[var(--ink)] disabled:opacity-40"
                  >
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Film className="h-3.5 w-3.5 text-[var(--accent-text)]" />}
                    <span>{isTr ? 'Animasyonlu WebP' : 'Animated WebP'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy || !videoFile}
                    onClick={() => void runVideoQuickWin('video_storyboard', {format: 'jpg'})}
                    className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 text-xs font-bold text-[var(--ink)] disabled:opacity-40"
                  >
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LayoutGrid className="h-3.5 w-3.5 text-[var(--accent-text)]" />}
                    <span>{isTr ? '4×4 Storyboard' : '4×4 Storyboard'}</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2 rounded-2xl border border-[var(--line)] bg-[var(--inset)] p-3">
                <p className="text-xs font-bold text-[var(--ink)]">
                  {isTr ? 'WhatsApp / Mobil Uyumluluk Onar' : 'WhatsApp / Mobile Compat Fix'}
                </p>
                <p className="text-[11px] text-[var(--muted)]">
                  {isTr
                    ? 'H.264 High@4.0 · YUV420p · 30fps CFR · AAC 128k stereo · faststart.'
                    : 'H.264 High@4.0 · YUV420p · 30fps CFR · AAC 128k stereo · faststart.'}
                </p>
                <button
                  type="button"
                  disabled={busy || !videoFile}
                  onClick={() => void runVideoQuickWin('video_compat_fix', {})}
                  className="morph-accent-btn flex h-9 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-bold disabled:opacity-40"
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                  <span>{isTr ? 'WhatsApp / Mobil Uyumluluk Onar' : 'WhatsApp / Mobile Compat Fix'}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
