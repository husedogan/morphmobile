import React, {useEffect, useRef} from 'react';
import type {UiSoundProfilePref} from '../data/models';

interface ExperimentalFxLayerProps {
  auroraEnabled: boolean;
  uiSoundsEnabled: boolean;
  uiSoundProfile?: UiSoundProfilePref;
}

type SoundEventKind = 'click' | 'switch_on' | 'switch_off' | 'tab';

let sharedAudioCtx: AudioContext | null = null;

function getSharedAudioContext(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function playSynthTouchSound(profile: UiSoundProfilePref, kind: SoundEventKind): void {
  const ctx = getSharedAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;

    const playTone = (
      freqStart: number,
      freqEnd: number,
      durationSec: number,
      volume: number,
      type: OscillatorType = 'triangle',
      delaySec = 0
    ) => {
      const startAt = now + delaySec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(40, freqStart), startAt);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startAt + durationSec);
      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.linearRampToValueAtTime(volume, startAt + Math.min(0.005, durationSec * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startAt);
      osc.stop(startAt + durationSec + 0.01);
    };

    switch (profile) {
      case 'water_drop': {
        // Organic resonant upward bubble plop
        if (kind === 'switch_on') {
          playTone(340, 820, 0.065, 0.05, 'sine');
          playTone(620, 1180, 0.055, 0.035, 'sine', 0.032);
        } else if (kind === 'switch_off') {
          playTone(640, 290, 0.06, 0.045, 'sine');
        } else if (kind === 'tab') {
          playTone(420, 960, 0.055, 0.04, 'sine');
        } else {
          playTone(360, 780, 0.05, 0.042, 'sine');
        }
        break;
      }

      case 'glass_chime': {
        // Crystalline harmonic glass bell ping
        if (kind === 'switch_on') {
          playTone(1320, 1568, 0.09, 0.032, 'sine');
          playTone(2640, 3136, 0.075, 0.016, 'sine', 0.012);
        } else if (kind === 'switch_off') {
          playTone(1046, 784, 0.08, 0.03, 'sine');
          playTone(2093, 1568, 0.06, 0.012, 'sine', 0.01);
        } else if (kind === 'tab') {
          playTone(1174, 1396, 0.075, 0.028, 'sine');
          playTone(2349, 2793, 0.055, 0.012, 'sine');
        } else {
          playTone(1480, 1420, 0.068, 0.028, 'sine');
          playTone(2960, 2840, 0.048, 0.012, 'sine');
        }
        break;
      }

      case 'wood_marimba': {
        // Warm hollow bamboo/marimba percussive knock
        if (kind === 'switch_on') {
          playTone(392, 370, 0.052, 0.055, 'triangle');
          playTone(587, 560, 0.058, 0.045, 'sine', 0.034);
        } else if (kind === 'switch_off') {
          playTone(440, 310, 0.05, 0.05, 'triangle');
        } else if (kind === 'tab') {
          playTone(523, 495, 0.05, 0.048, 'triangle');
          playTone(1046, 980, 0.025, 0.018, 'sine');
        } else {
          playTone(330, 290, 0.045, 0.052, 'triangle');
          playTone(660, 580, 0.022, 0.018, 'sine');
        }
        break;
      }

      case 'cyber_pulse': {
        // Crisp futuristic micro-synth digital blip
        if (kind === 'switch_on') {
          playTone(520, 1040, 0.035, 0.028, 'square');
          playTone(1040, 1560, 0.038, 0.024, 'sawtooth', 0.026);
        } else if (kind === 'switch_off') {
          playTone(880, 360, 0.042, 0.026, 'square');
        } else if (kind === 'tab') {
          playTone(680, 1120, 0.032, 0.024, 'sawtooth');
        } else {
          playTone(760, 480, 0.028, 0.024, 'square');
          playTone(1520, 960, 0.018, 0.014, 'triangle');
        }
        break;
      }

      case 'soft_pop': {
        // Ultra-gentle velvety soft-touch air pop
        if (kind === 'switch_on') {
          playTone(220, 390, 0.048, 0.055, 'sine');
          playTone(390, 520, 0.04, 0.035, 'sine', 0.024);
        } else if (kind === 'switch_off') {
          playTone(340, 175, 0.045, 0.05, 'sine');
        } else if (kind === 'tab') {
          playTone(260, 410, 0.042, 0.048, 'sine');
        } else {
          playTone(240, 145, 0.038, 0.05, 'sine');
        }
        break;
      }

      case 'mechanical':
      default: {
        // Original tactile mechanical switch click
        if (kind === 'switch_on') {
          playTone(460, 740, 0.045, 0.04, 'sine');
        } else if (kind === 'switch_off') {
          playTone(520, 320, 0.045, 0.035, 'sine');
        } else if (kind === 'tab') {
          playTone(680, 510, 0.03, 0.028, 'triangle');
        } else {
          playTone(540, 290, 0.026, 0.032, 'triangle');
        }
        break;
      }
    }
  } catch {
    // Ignore audio context autoplay restrictions cleanly
  }
}

/** Play an instant preview of any touch sound profile (used in Settings selector). */
export function previewUiTouchSound(profile: UiSoundProfilePref): void {
  playSynthTouchSound(profile, 'switch_on');
}

/**
 * Renders lightweight experimental visual & tactile FX:
 * 1. Ambient Aurora: Theme-tinted living radial glow behind content (pointer-events: none)
 * 2. Tactile UI Sounds: Pure Web Audio API synthesized clicks/switches across 6 selectable sound models (zero external audio files)
 */
export const ExperimentalFxLayer: React.FC<ExperimentalFxLayerProps> = ({
  auroraEnabled,
  uiSoundsEnabled,
  uiSoundProfile = 'mechanical',
}) => {
  const lastSoundAtRef = useRef(0);

  useEffect(() => {
    if (!uiSoundsEnabled) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const interactive = target.closest(
        'button, a, [role="button"], [role="switch"], [role="tab"], input[type="checkbox"], input[type="radio"], summary'
      ) as HTMLElement | null;
      if (!interactive) return;
      if ((interactive as HTMLButtonElement).disabled) return;
      // Avoid double-firing when clicking a sound profile preview chip that triggers its own preview
      if (interactive.dataset.soundPreview === 'true') return;

      const nowMs = performance.now();
      if (nowMs - lastSoundAtRef.current < 48) return;
      lastSoundAtRef.current = nowMs;

      const role = interactive.getAttribute('role');
      const isSwitch = role === 'switch' || (interactive as HTMLInputElement).type === 'checkbox';
      const isTab = role === 'tab';

      if (isSwitch) {
        const checked =
          interactive.getAttribute('aria-checked') === 'true' ||
          (interactive as HTMLInputElement).checked === true;
        playSynthTouchSound(uiSoundProfile, checked ? 'switch_off' : 'switch_on');
      } else if (isTab) {
        playSynthTouchSound(uiSoundProfile, 'tab');
      } else {
        playSynthTouchSound(uiSoundProfile, 'click');
      }
    };

    window.addEventListener('pointerdown', handlePointerDown, {passive: true, capture: true});
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
    };
  }, [uiSoundsEnabled, uiSoundProfile]);

  return (
    <>
      <div aria-hidden="true" className="morph-dev-filter-overlay" />
      {auroraEnabled && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
        >
          <div
            className="morph-aurora-blob morph-aurora-blob-a"
            style={{
              background:
                'radial-gradient(circle at center, color-mix(in srgb, var(--accent) 26%, transparent), transparent 68%)',
            }}
          />
          <div
            className="morph-aurora-blob morph-aurora-blob-b"
            style={{
              background:
                'radial-gradient(circle at center, color-mix(in srgb, var(--accent-end, var(--accent)) 22%, transparent), transparent 68%)',
            }}
          />
          <div
            className="morph-aurora-blob morph-aurora-blob-c"
            style={{
              background:
                'radial-gradient(circle at center, color-mix(in srgb, var(--accent-text, var(--accent)) 14%, transparent), transparent 72%)',
            }}
          />
        </div>
      )}
    </>
  );
};
