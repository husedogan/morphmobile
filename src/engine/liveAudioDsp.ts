import {AudioMasterDspSettings} from './videoTimelineEngine';

interface MediaDspChain {
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
  denoiseHp: BiquadFilterNode;
  denoiseLp: BiquadFilterNode;
  bass: BiquadFilterNode;
  mid: BiquadFilterNode;
  treble: BiquadFilterNode;
  compressor: DynamicsCompressorNode;
  limiter: DynamicsCompressorNode;
}

const mediaChainMap = new WeakMap<HTMLMediaElement, MediaDspChain>();
let sharedAudioCtx: AudioContext | null = null;

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedAudioCtx && sharedAudioCtx.state !== 'closed') return sharedAudioCtx;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    sharedAudioCtx = new AudioCtx();
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function isNonNeutralAudioDsp(dsp: AudioMasterDspSettings | undefined | null): boolean {
  if (!dsp) return false;
  return (
    Math.abs(dsp.eqBass || 0) >= 0.5 ||
    Math.abs(dsp.eqMid || 0) >= 0.5 ||
    Math.abs(dsp.eqTreble || 0) >= 0.5 ||
    Boolean(dsp.compressor) ||
    Boolean(dsp.denoise) ||
    Boolean(dsp.limiter)
  );
}

/**
 * Connects an HTMLMediaElement (<video> or <audio>) to a real-time Web Audio API
 * Denoise (85Hz–11.5kHz) + 3-band EQ (100Hz / 1kHz / 8kHz) + Compressor + Limiter chain
 * that mirrors the FFmpeg export master DSP filter graph.
 *
 * Lazily attaches ONLY when the user enables non-neutral DSP so untouched playback
 * incurs zero Web Audio overhead and never interferes with mobile autoplay rules.
 */
export function applyLiveAudioDsp(
  el: HTMLMediaElement | null | undefined,
  dsp: AudioMasterDspSettings | undefined | null
): void {
  if (!el || !dsp) return;

  let chain = mediaChainMap.get(el);
  if (!chain) {
    if (!isNonNeutralAudioDsp(dsp)) return;
    const ctx = getSharedAudioContext();
    if (!ctx) return;
    try {
      const source = ctx.createMediaElementSource(el);
      const denoiseHp = ctx.createBiquadFilter();
      denoiseHp.type = 'highpass';
      denoiseHp.frequency.value = 10;

      const denoiseLp = ctx.createBiquadFilter();
      denoiseLp.type = 'lowpass';
      denoiseLp.frequency.value = Math.min(20000, ctx.sampleRate * 0.45);

      const bass = ctx.createBiquadFilter();
      bass.type = 'peaking';
      bass.frequency.value = 100;
      bass.Q.value = 1.1;

      const mid = ctx.createBiquadFilter();
      mid.type = 'peaking';
      mid.frequency.value = 1000;
      mid.Q.value = 1.2;

      const treble = ctx.createBiquadFilter();
      treble.type = 'peaking';
      treble.frequency.value = 8000;
      treble.Q.value = 1.0;

      const compressor = ctx.createDynamicsCompressor();
      const limiter = ctx.createDynamicsCompressor();

      source.connect(denoiseHp);
      denoiseHp.connect(denoiseLp);
      denoiseLp.connect(bass);
      bass.connect(mid);
      mid.connect(treble);
      treble.connect(compressor);
      compressor.connect(limiter);
      limiter.connect(ctx.destination);

      chain = {ctx, source, denoiseHp, denoiseLp, bass, mid, treble, compressor, limiter};
      mediaChainMap.set(el, chain);
    } catch {
      // Element already bound or CORS-tainted; fail gracefully without interrupting playback
      return;
    }
  }

  const now = chain.ctx.currentTime;
  const clampDb = (v: number) => Math.max(-12, Math.min(12, Number(v) || 0));

  chain.denoiseHp.frequency.setTargetAtTime(dsp.denoise ? 85 : 10, now, 0.025);
  chain.denoiseLp.frequency.setTargetAtTime(
    dsp.denoise ? 11500 : Math.min(20000, chain.ctx.sampleRate * 0.45),
    now,
    0.025
  );

  chain.bass.gain.setTargetAtTime(clampDb(dsp.eqBass), now, 0.025);
  chain.mid.gain.setTargetAtTime(clampDb(dsp.eqMid), now, 0.025);
  chain.treble.gain.setTargetAtTime(clampDb(dsp.eqTreble), now, 0.025);

  if (dsp.compressor) {
    chain.compressor.threshold.setTargetAtTime(-18, now, 0.025);
    chain.compressor.knee.setTargetAtTime(12, now, 0.025);
    chain.compressor.ratio.setTargetAtTime(3.5, now, 0.025);
    chain.compressor.attack.setTargetAtTime(0.015, now, 0.025);
    chain.compressor.release.setTargetAtTime(0.18, now, 0.025);
  } else {
    chain.compressor.threshold.setTargetAtTime(0, now, 0.025);
    chain.compressor.knee.setTargetAtTime(0, now, 0.025);
    chain.compressor.ratio.setTargetAtTime(1, now, 0.025);
  }

  if (dsp.limiter) {
    chain.limiter.threshold.setTargetAtTime(-1.0, now, 0.025);
    chain.limiter.knee.setTargetAtTime(0, now, 0.025);
    chain.limiter.ratio.setTargetAtTime(20, now, 0.025);
    chain.limiter.attack.setTargetAtTime(0.002, now, 0.025);
    chain.limiter.release.setTargetAtTime(0.06, now, 0.025);
  } else {
    chain.limiter.threshold.setTargetAtTime(0, now, 0.025);
    chain.limiter.ratio.setTargetAtTime(1, now, 0.025);
  }
}

export function resumeLiveAudioDspContext(): void {
  if (sharedAudioCtx && sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
}
