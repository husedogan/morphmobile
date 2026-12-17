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
  // [Roadmap Stage 2 #8] Makeup gain node matching FFmpeg acompressor makeup=2 (+6 dB)
  compMakeup: GainNode;
  limiter: DynamicsCompressorNode;
  panner: StereoPannerNode | null;
}

let mediaChainMap = new WeakMap<HTMLMediaElement, MediaDspChain>();
let sharedAudioCtx: AudioContext | null = null;
let boundElementCount = 0;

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

// [Roadmap Stage 2 #8] Lazy-attach guard: DEFAULT_AUDIO_DSP sets limiter: true with neutral EQ/comp/denoise.
// Only attach Web Audio MediaElementSource when actual non-neutral DSP processing is requested.
export function isNonNeutralAudioDsp(
  dsp: AudioMasterDspSettings | undefined | null,
  pan = 0
): boolean {
  if (Math.abs(Number(pan) || 0) >= 0.02) return true;
  if (!dsp) return false;
  return (
    Math.abs(dsp.eqBass || 0) >= 0.5 ||
    Math.abs(dsp.eqMid || 0) >= 0.5 ||
    Math.abs(dsp.eqTreble || 0) >= 0.5 ||
    Boolean(dsp.compressor) ||
    Boolean(dsp.denoise)
  );
}

/**
 * Connects an HTMLMediaElement (<video> or <audio>) to a real-time Web Audio API
 * Denoise (85Hz–11.5kHz) + 3-band EQ (100Hz / 1kHz / 8kHz) + Compressor (+6 dB makeup) + Limiter + StereoPan chain
 * that mirrors the FFmpeg export master DSP filter graph.
 *
 * Lazily attaches ONLY when the user enables non-neutral DSP so untouched playback
 * incurs zero Web Audio overhead and never interferes with mobile autoplay rules.
 */
export function applyLiveAudioDsp(
  el: HTMLMediaElement | null | undefined,
  dsp: AudioMasterDspSettings | undefined | null,
  pan = 0
): void {
  if (!el || !dsp) return;

  let chain = mediaChainMap.get(el);
  if (chain && chain.ctx.state === 'closed') {
    mediaChainMap.delete(el);
    chain = undefined;
  }

  if (!chain) {
    if (!isNonNeutralAudioDsp(dsp, pan)) return;
    const ctx = getSharedAudioContext();
    if (!ctx) return;
    try {
      const source = ctx.createMediaElementSource(el);
      const denoiseHp = ctx.createBiquadFilter();
      denoiseHp.type = 'highpass';
      denoiseHp.frequency.value = 10;
      denoiseHp.Q.value = 0.707;

      const denoiseLp = ctx.createBiquadFilter();
      denoiseLp.type = 'lowpass';
      denoiseLp.frequency.value = Math.min(20000, ctx.sampleRate * 0.45);
      denoiseLp.Q.value = 0.707;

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
      const compMakeup = ctx.createGain();
      compMakeup.gain.value = 1.0;
      const limiter = ctx.createDynamicsCompressor();
      const panner =
        typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;

      source.connect(denoiseHp);
      denoiseHp.connect(denoiseLp);
      denoiseLp.connect(bass);
      bass.connect(mid);
      mid.connect(treble);
      treble.connect(compressor);
      compressor.connect(compMakeup);
      compMakeup.connect(limiter);
      if (panner) {
        limiter.connect(panner);
        panner.connect(ctx.destination);
      } else {
        limiter.connect(ctx.destination);
      }

      chain = {
        ctx,
        source,
        denoiseHp,
        denoiseLp,
        bass,
        mid,
        treble,
        compressor,
        compMakeup,
        limiter,
        panner,
      };
      mediaChainMap.set(el, chain);
      boundElementCount += 1;
    } catch {
      // Element already bound or CORS-tainted; fail gracefully without interrupting playback
      return;
    }
  }

  // [Roadmap Stage 2 #8] Safely resume context if element is actively playing
  if (!el.paused && chain.ctx.state === 'suspended') {
    void chain.ctx.resume().catch(() => {});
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
    // [Roadmap Stage 2 #8] Align live preview gain with FFmpeg acompressor makeup=2 (2.0 linear / +6.02 dB)
    chain.compMakeup.gain.setTargetAtTime(2.0, now, 0.025);
  } else {
    chain.compressor.threshold.setTargetAtTime(0, now, 0.025);
    chain.compressor.knee.setTargetAtTime(0, now, 0.025);
    chain.compressor.ratio.setTargetAtTime(1, now, 0.025);
    chain.compMakeup.gain.setTargetAtTime(1.0, now, 0.025);
  }

  if (dsp.limiter) {
    // [Roadmap Stage 2 #8] Match FFmpeg alimiter=limit=0.95 (~ -0.45 dBFS)
    chain.limiter.threshold.setTargetAtTime(-0.5, now, 0.025);
    chain.limiter.knee.setTargetAtTime(0, now, 0.025);
    chain.limiter.ratio.setTargetAtTime(20, now, 0.025);
    chain.limiter.attack.setTargetAtTime(0.002, now, 0.025);
    chain.limiter.release.setTargetAtTime(0.06, now, 0.025);
  } else {
    chain.limiter.threshold.setTargetAtTime(0, now, 0.025);
    chain.limiter.ratio.setTargetAtTime(1, now, 0.025);
  }

  if (chain.panner) {
    const clampedPan = Math.max(-1, Math.min(1, Number(pan) || 0));
    chain.panner.pan.setTargetAtTime(clampedPan, now, 0.025);
  }
}

export function resumeLiveAudioDspContext(): void {
  if (sharedAudioCtx && sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
}

// [Roadmap Stage 2 #8] Safely suspend or release AudioContext resources when idle / unmounting
export function suspendLiveAudioDspContext(): void {
  if (sharedAudioCtx && sharedAudioCtx.state === 'running') {
    void sharedAudioCtx.suspend().catch(() => {});
  }
}

export async function releaseLiveAudioDspContext(forceClose = false): Promise<void> {
  if (!sharedAudioCtx) return;
  const ctx = sharedAudioCtx;
  if (ctx.state === 'closed') {
    sharedAudioCtx = null;
    boundElementCount = 0;
    mediaChainMap = new WeakMap<HTMLMediaElement, MediaDspChain>();
    return;
  }
  if (forceClose || ctx.state === 'suspended' || boundElementCount === 0) {
    sharedAudioCtx = null;
    boundElementCount = 0;
    mediaChainMap = new WeakMap<HTMLMediaElement, MediaDspChain>();
    await ctx.close().catch(() => {});
  } else {
    await ctx.suspend().catch(() => {});
  }
}
