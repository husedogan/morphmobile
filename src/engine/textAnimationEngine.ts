/**
 * Text & Sticker Animation Engine (Morph Pack06 — P5)
 *
 * Shared pure evaluator used by both live PreviewMonitor (60fps CSS transforms)
 * and FFmpeg stepped PNG / drawtext export.
 *
 * Preserves all v1.3.77 `TextAnimationPreset` values ('none' | 'fade' | 'pop' | 'slide_up' | 'typewriter').
 */

export type TextAnimInPreset =
  // Legacy v1.3.77 (5 values)
  | 'none'
  | 'fade'
  | 'pop'
  | 'slide_up'
  | 'typewriter'
  // Pack06 CapCut Text In Extensions (+28 => 32 active + 'none')
  | 'blur'
  | 'wave'
  | 'dive'
  | 'spring'
  | 'blow'
  | 'grow'
  | 'open'
  | 'dissolve'
  | 'boing'
  | 'error'
  | 'flip_jump'
  | 'clock_wipe'
  | 'bounce_note'
  | 'spiral'
  | 'karaoke'
  | 'compress'
  | 'sunrise'
  | 'side_fade'
  | 'stack'
  | 'fold'
  | 'flip_up'
  | 'trail'
  | 'flicker'
  | 'ink_print'
  | 'flutter'
  | 'scream'
  | 'slide_left'
  | 'slide_right';

export type TextAnimOutPreset =
  | 'none'
  | 'fade_out'
  | 'fly_out'
  | 'blow_away'
  | 'close_side'
  | 'collapse'
  | 'fade_black'
  | 'unfold'
  | 'zoom_out'
  | 'drop_out'
  | 'blur_out'
  | 'slide_left_out'
  | 'slide_right_out'
  | 'slide_up_out'
  | 'slide_down_out'
  | 'shrink_out'
  | 'spin_out'
  | 'dissolve_out'
  | 'flicker_out'
  | 'flip_out'
  | 'wipe_out'
  | 'pop_out';

export type TextAnimLoopPreset =
  | 'none'
  | 'pulse'
  | 'blink'
  | 'heartbeat'
  | 'float'
  | 'shake'
  | 'wave'
  | 'wobble'
  | 'glow_pulse'
  | 'swing'
  | 'spin_slow'
  | 'glitch_loop'
  | 'bounce_loop'
  | 'karaoke_wave'
  | 'neon_flicker'
  | 'rubber_loop';

export interface TextAnimPresetMeta<T extends string> {
  id: T;
  labelTr: string;
  labelEn: string;
  tag: string;
  accent: string;
}

export const TEXT_ANIM_IN_PRESETS: TextAnimPresetMeta<TextAnimInPreset>[] = [
  {id: 'none', labelTr: 'Yok', labelEn: 'None', tag: 'OFF', accent: '#9A9AA6'},
  {id: 'fade', labelTr: 'Belir', labelEn: 'Fade In', tag: 'FADE', accent: '#E2E8F0'},
  {id: 'pop', labelTr: 'Pop', labelEn: 'Pop', tag: 'POP', accent: '#F472B6'},
  {id: 'slide_up', labelTr: 'Yukarı Kay', labelEn: 'Slide Up', tag: 'UP', accent: '#A78BFA'},
  {id: 'typewriter', labelTr: 'Daktilo', labelEn: 'Typewriter', tag: 'TYPE', accent: '#38BDF8'},
  {id: 'blur', labelTr: 'Bulanık Gir', labelEn: 'Blur In', tag: 'BLUR', accent: '#93C5FD'},
  {id: 'wave', labelTr: 'Dalga', labelEn: 'Wave', tag: 'WAVE', accent: '#2DD4BF'},
  {id: 'dive', labelTr: 'Dalış', labelEn: 'Dive', tag: 'DIVE', accent: '#60A5FA'},
  {id: 'spring', labelTr: 'Yay', labelEn: 'Spring', tag: 'SPR', accent: '#34D399'},
  {id: 'blow', labelTr: 'Üfleme', labelEn: 'Blow', tag: 'BLOW', accent: '#FACC15'},
  {id: 'grow', labelTr: 'Büyüme', labelEn: 'Grow', tag: 'GROW', accent: '#4ADE80'},
  {id: 'open', labelTr: 'Açılma', labelEn: 'Open', tag: 'OPEN', accent: '#C084FC'},
  {id: 'dissolve', labelTr: 'Erime', labelEn: 'Dissolve', tag: 'DISS', accent: '#CBD5E1'},
  {id: 'boing', labelTr: 'Zıp Zıp', labelEn: 'Boing', tag: 'BOING', accent: '#FB923C'},
  {id: 'error', labelTr: 'Hata Glitch', labelEn: 'Error', tag: 'ERR', accent: '#F43F5E'},
  {id: 'flip_jump', labelTr: 'Takla Zıpla', labelEn: 'Flip Jump', tag: 'FLIP', accent: '#A855F7'},
  {id: 'clock_wipe', labelTr: 'Saat Silme', labelEn: 'Clock Wipe', tag: 'WIPE', accent: '#38BDF8'},
  {id: 'bounce_note', labelTr: 'Zıplayan Nota', labelEn: 'Bounce Note', tag: 'NOTE', accent: '#FB7185'},
  {id: 'spiral', labelTr: 'Spiral', labelEn: 'Spiral', tag: 'SPIN', accent: '#E879F9'},
  {id: 'karaoke', labelTr: 'Karaoke', labelEn: 'Karaoke', tag: 'KAR', accent: '#FDE047'},
  {id: 'compress', labelTr: 'Sıkıştır', labelEn: 'Compress', tag: 'COMP', accent: '#2DD4BF'},
  {id: 'sunrise', labelTr: 'Gün Doğumu', labelEn: 'Sunrise', tag: 'SUN', accent: '#F59E0B'},
  {id: 'side_fade', labelTr: 'Yandan Belir', labelEn: 'Side Fade', tag: 'SIDE', accent: '#818CF8'},
  {id: 'stack', labelTr: 'Yığın', labelEn: 'Stack', tag: 'STACK', accent: '#A78BFA'},
  {id: 'fold', labelTr: 'Katlan', labelEn: 'Fold', tag: 'FOLD', accent: '#C084FC'},
  {id: 'flip_up', labelTr: 'Yukarı Çevir', labelEn: 'Flip Up', tag: 'FLIP', accent: '#F472B6'},
  {id: 'trail', labelTr: 'İz Bırak', labelEn: 'Trail', tag: 'TRAIL', accent: '#38BDF8'},
  {id: 'flicker', labelTr: 'Titreme', labelEn: 'Flicker', tag: 'FLICK', accent: '#FACC15'},
  {id: 'ink_print', labelTr: 'Mürekkep', labelEn: 'Ink Print', tag: 'INK', accent: '#94A3B8'},
  {id: 'flutter', labelTr: 'Çırpınma', labelEn: 'Flutter', tag: 'FLUT', accent: '#F9A8D4'},
  {id: 'scream', labelTr: 'Çığlık', labelEn: 'Scream', tag: 'LOUD', accent: '#EF4444'},
  {id: 'slide_left', labelTr: 'Sola Kay', labelEn: 'Slide Left', tag: 'LEFT', accent: '#34D399'},
  {id: 'slide_right', labelTr: 'Sağa Kay', labelEn: 'Slide Right', tag: 'RIGHT', accent: '#2DD4BF'},
];

export const TEXT_ANIM_OUT_PRESETS: TextAnimPresetMeta<TextAnimOutPreset>[] = [
  {id: 'none', labelTr: 'Yok', labelEn: 'None', tag: 'OFF', accent: '#9A9AA6'},
  {id: 'fade_out', labelTr: 'Karararak Çık', labelEn: 'Fade Out', tag: 'FADE', accent: '#E2E8F0'},
  {id: 'fly_out', labelTr: 'Uçarak Çık', labelEn: 'Fly Out', tag: 'FLY', accent: '#38BDF8'},
  {id: 'blow_away', labelTr: 'Savrul', labelEn: 'Blow Away', tag: 'BLOW', accent: '#FACC15'},
  {id: 'close_side', labelTr: 'Yandan Kapa', labelEn: 'Close Side', tag: 'CLOSE', accent: '#A78BFA'},
  {id: 'collapse', labelTr: 'Çökme', labelEn: 'Collapse', tag: 'COLL', accent: '#FB7185'},
  {id: 'fade_black', labelTr: 'Siyaha Sol', labelEn: 'Fade Black', tag: 'DARK', accent: '#94A3B8'},
  {id: 'unfold', labelTr: 'Açılıp Çık', labelEn: 'Unfold', tag: 'FOLD', accent: '#C084FC'},
  {id: 'zoom_out', labelTr: 'Küçül Çık', labelEn: 'Zoom Out', tag: 'ZOOM-', accent: '#60A5FA'},
  {id: 'drop_out', labelTr: 'Düşerek Çık', labelEn: 'Drop Out', tag: 'DROP', accent: '#34D399'},
  {id: 'blur_out', labelTr: 'Bulanık Çık', labelEn: 'Blur Out', tag: 'BLUR', accent: '#93C5FD'},
  {id: 'slide_left_out', labelTr: 'Sola Çık', labelEn: 'Slide Left', tag: 'LEFT', accent: '#34D399'},
  {id: 'slide_right_out', labelTr: 'Sağa Çık', labelEn: 'Slide Right', tag: 'RIGHT', accent: '#2DD4BF'},
  {id: 'slide_up_out', labelTr: 'Yukarı Çık', labelEn: 'Slide Up', tag: 'UP', accent: '#A78BFA'},
  {id: 'slide_down_out', labelTr: 'Aşağı Çık', labelEn: 'Slide Down', tag: 'DOWN', accent: '#C084FC'},
  {id: 'shrink_out', labelTr: 'Büzül Çık', labelEn: 'Shrink Out', tag: 'SHRINK', accent: '#F472B6'},
  {id: 'spin_out', labelTr: 'Dönerek Çık', labelEn: 'Spin Out', tag: 'SPIN', accent: '#FB923C'},
  {id: 'dissolve_out', labelTr: 'Eriyerek Çık', labelEn: 'Dissolve Out', tag: 'DISS', accent: '#CBD5E1'},
  {id: 'flicker_out', labelTr: 'Titreyip Çık', labelEn: 'Flicker Out', tag: 'FLICK', accent: '#FACC15'},
  {id: 'flip_out', labelTr: 'Çevril Çık', labelEn: 'Flip Out', tag: 'FLIP', accent: '#A855F7'},
  {id: 'wipe_out', labelTr: 'Silinerek Çık', labelEn: 'Wipe Out', tag: 'WIPE', accent: '#38BDF8'},
  {id: 'pop_out', labelTr: 'Pop Çıkış', labelEn: 'Pop Out', tag: 'POP', accent: '#F43F5E'},
];

export const TEXT_ANIM_LOOP_PRESETS: TextAnimPresetMeta<TextAnimLoopPreset>[] = [
  {id: 'none', labelTr: 'Yok', labelEn: 'None', tag: 'OFF', accent: '#9A9AA6'},
  {id: 'pulse', labelTr: 'Nabız', labelEn: 'Pulse', tag: 'PULSE', accent: '#F43F5E'},
  {id: 'blink', labelTr: 'Göz Kırp', labelEn: 'Blink', tag: 'BLINK', accent: '#FACC15'},
  {id: 'heartbeat', labelTr: 'Kalp Atışı', labelEn: 'Heartbeat', tag: 'HEART', accent: '#FB7185'},
  {id: 'float', labelTr: 'Süzülme', labelEn: 'Float', tag: 'FLOAT', accent: '#93C5FD'},
  {id: 'shake', labelTr: 'Titreşim', labelEn: 'Shake', tag: 'SHAKE', accent: '#F97316'},
  {id: 'wave', labelTr: 'Dalga', labelEn: 'Wave', tag: 'WAVE', accent: '#2DD4BF'},
  {id: 'wobble', labelTr: 'Yalpalama', labelEn: 'Wobble', tag: 'WOB', accent: '#C084FC'},
  {id: 'glow_pulse', labelTr: 'Parıltı Nabız', labelEn: 'Glow Pulse', tag: 'GLOW', accent: '#A855F7'},
  {id: 'swing', labelTr: 'Sallanma', labelEn: 'Swing', tag: 'SWING', accent: '#38BDF8'},
  {id: 'spin_slow', labelTr: 'Yavaş Dönüş', labelEn: 'Slow Spin', tag: 'SPIN', accent: '#818CF8'},
  {id: 'glitch_loop', labelTr: 'Glitch Döngü', labelEn: 'Glitch Loop', tag: 'GLITCH', accent: '#F43F5E'},
  {id: 'bounce_loop', labelTr: 'Zıplama Döngü', labelEn: 'Bounce Loop', tag: 'BOUNCE', accent: '#34D399'},
  {id: 'karaoke_wave', labelTr: 'Karaoke Dalga', labelEn: 'Karaoke Wave', tag: 'KAR', accent: '#FDE047'},
  {id: 'neon_flicker', labelTr: 'Neon Titreşim', labelEn: 'Neon Flicker', tag: 'NEON', accent: '#E879F9'},
  {id: 'rubber_loop', labelTr: 'Lastik Döngü', labelEn: 'Rubber Loop', tag: 'RUB', accent: '#FB923C'},
];

export interface TextAnimationInput {
  text: string;
  animation?: TextAnimInPreset | string;
  animOut?: TextAnimOutPreset | string;
  loopAnimation?: TextAnimLoopPreset | string;
  loopAnimationSpeed?: number; // 0.5..2.5 (default 1)
  animInDurationSec?: number; // default 0.5
  animOutDurationSec?: number; // default 0.45
}

export interface EvaluatedTextAnimStyle {
  opacity: number;
  translateX: number; // %
  translateY: number; // %
  scaleX: number;
  scaleY: number;
  rotateDeg: number;
  blurPx: number;
  clipPath?: string;
  visibleText: string;
  glowStrength: number; // 0..1
  isActive: boolean;
}

/**
 * Evaluates combined In + Loop + Out animations for a text/sticker clip at `localTimeSec`.
 */
export function evaluateTextAnimation(
  clip: TextAnimationInput,
  localTimeSec: number,
  clipDurationSec: number
): EvaluatedTextAnimStyle {
  const fullText = clip.text ?? '';
  const dur = Math.max(0.15, clipDurationSec);
  const t = Math.max(0, Math.min(dur, localTimeSec));

  const animIn = (clip.animation ?? 'none') as TextAnimInPreset;
  const animOut = (clip.animOut ?? 'none') as TextAnimOutPreset;
  const animLoop = (clip.loopAnimation ?? 'none') as TextAnimLoopPreset;

  let opacity = 1;
  let translateX = 0;
  let translateY = 0;
  let scaleX = 1;
  let scaleY = 1;
  let rotateDeg = 0;
  let blurPx = 0;
  let clipPath: string | undefined;
  let visibleText = fullText;
  let glowStrength = 0;
  let isActive = false;

  // 1. IN ANIMATION
  if (animIn !== 'none') {
    const defaultInDur = animIn === 'typewriter' || animIn === 'karaoke' ? Math.min(dur * 0.85, 1.4) : 0.5;
    const inDur = Math.max(0.12, Math.min(dur * 0.9, clip.animInDurationSec ?? defaultInDur));
    if (t < inDur) {
      isActive = true;
      const p = Math.max(0, Math.min(1, t / inDur));
      const easeOut = 1 - Math.pow(1 - p, 3);
      const backOut = 1 - Math.pow(1 - p, 3) * Math.cos(p * Math.PI * 0.85);
      const decay = 1 - p;

      switch (animIn) {
        case 'fade':
          opacity *= easeOut;
          break;
        case 'pop': {
          const s = 0.5 + 0.5 * backOut + 0.14 * Math.sin(p * Math.PI);
          opacity *= 0.25 + 0.75 * easeOut;
          scaleX *= s;
          scaleY *= s;
          break;
        }
        case 'slide_up':
          opacity *= 0.25 + 0.75 * easeOut;
          translateY += (1 - easeOut) * 65;
          break;
        case 'slide_left':
          opacity *= 0.25 + 0.75 * easeOut;
          translateX += (1 - easeOut) * 75;
          break;
        case 'slide_right':
          opacity *= 0.25 + 0.75 * easeOut;
          translateX -= (1 - easeOut) * 75;
          break;
        case 'typewriter': {
          const count = Math.max(1, Math.ceil(fullText.length * p));
          visibleText = fullText.slice(0, count);
          break;
        }
        case 'blur':
          opacity *= easeOut;
          blurPx += decay * 14;
          scaleX *= 1.12 - 0.12 * easeOut;
          scaleY *= 1.12 - 0.12 * easeOut;
          break;
        case 'wave':
          opacity *= 0.3 + 0.7 * easeOut;
          translateY += Math.sin(p * Math.PI * 3) * 18 * decay;
          rotateDeg += Math.sin(p * Math.PI * 2) * 8 * decay;
          break;
        case 'dive':
          opacity *= easeOut;
          translateY -= (1 - easeOut) * 90;
          scaleX *= 0.7 + 0.3 * easeOut;
          scaleY *= 1.3 - 0.3 * easeOut;
          break;
        case 'spring': {
          const s = 0.4 + 0.6 * easeOut + Math.sin(p * Math.PI * 3.5) * 0.22 * decay;
          opacity *= 0.3 + 0.7 * easeOut;
          scaleX *= Math.max(0.2, s);
          scaleY *= Math.max(0.2, s);
          break;
        }
        case 'blow':
          opacity *= easeOut;
          scaleX *= 1.8 - 0.8 * easeOut;
          scaleY *= 1.8 - 0.8 * easeOut;
          blurPx += decay * 10;
          break;
        case 'grow':
          opacity *= 0.2 + 0.8 * easeOut;
          scaleX *= 0.25 + 0.75 * easeOut;
          scaleY *= 0.25 + 0.75 * easeOut;
          break;
        case 'open': {
          const rem = Math.max(0, (1 - easeOut) * 50);
          clipPath = `inset(0 ${rem.toFixed(1)}% 0 ${rem.toFixed(1)}%)`;
          break;
        }
        case 'dissolve':
          opacity *= easeOut;
          blurPx += decay * 6;
          break;
        case 'boing': {
          const hop = Math.abs(Math.sin(p * Math.PI * 3)) * decay;
          opacity *= 0.35 + 0.65 * easeOut;
          translateY -= hop * 36;
          scaleX *= 1 + hop * 0.18;
          scaleY *= 1 - hop * 0.12;
          break;
        }
        case 'error':
          opacity *= p < 0.2 ? 0.4 : 1;
          translateX += (Math.sin(p * 55) > 0 ? 1 : -1) * 10 * decay;
          scaleX *= 1 + 0.1 * decay;
          break;
        case 'flip_jump':
          opacity *= 0.25 + 0.75 * easeOut;
          rotateDeg += (1 - easeOut) * 360;
          translateY -= Math.sin(p * Math.PI) * 32;
          break;
        case 'clock_wipe': {
          const rem = Math.max(0, (1 - easeOut) * 100);
          clipPath = `inset(0 ${rem.toFixed(1)}% 0 0)`;
          break;
        }
        case 'bounce_note': {
          const hop = Math.abs(Math.sin(p * Math.PI * 2.5)) * decay;
          opacity *= 0.35 + 0.65 * easeOut;
          translateY -= hop * 28;
          rotateDeg += Math.sin(p * Math.PI * 3) * 10 * decay;
          break;
        }
        case 'spiral':
          opacity *= easeOut;
          rotateDeg += (1 - easeOut) * -280;
          scaleX *= 0.2 + 0.8 * easeOut;
          scaleY *= 0.2 + 0.8 * easeOut;
          break;
        case 'karaoke': {
          const rem = Math.max(0, (1 - p) * 100);
          clipPath = `inset(0 ${rem.toFixed(1)}% 0 0)`;
          glowStrength = Math.max(glowStrength, 0.55 * (1 - Math.abs(p - 0.5)));
          break;
        }
        case 'compress':
          opacity *= easeOut;
          scaleX *= 1.65 - 0.65 * easeOut;
          scaleY *= 0.5 + 0.5 * easeOut;
          break;
        case 'sunrise':
          opacity *= easeOut;
          translateY += (1 - easeOut) * 45;
          glowStrength = Math.max(glowStrength, decay * 0.8);
          break;
        case 'side_fade':
          opacity *= easeOut;
          translateX -= (1 - easeOut) * 36;
          break;
        case 'stack':
          opacity *= easeOut;
          translateY -= (1 - easeOut) * 55;
          scaleY *= 0.4 + 0.6 * easeOut;
          break;
        case 'fold':
          opacity *= 0.2 + 0.8 * easeOut;
          scaleY *= Math.max(0.05, easeOut);
          break;
        case 'flip_up':
          opacity *= 0.25 + 0.75 * easeOut;
          scaleY *= -1 + 2 * easeOut;
          translateY += (1 - easeOut) * 28;
          break;
        case 'trail':
          opacity *= easeOut;
          translateX -= (1 - easeOut) * 55;
          blurPx += decay * 8;
          break;
        case 'flicker':
          opacity *= Math.sin(p * Math.PI * 10) > -0.2 ? 0.3 + 0.7 * p : 0.15;
          glowStrength = Math.max(glowStrength, 0.5 * decay);
          break;
        case 'ink_print':
          opacity *= easeOut;
          scaleX *= 1.25 - 0.25 * easeOut;
          scaleY *= 1.25 - 0.25 * easeOut;
          blurPx += decay * 5;
          break;
        case 'flutter':
          opacity *= easeOut;
          rotateDeg += Math.sin(p * Math.PI * 5) * 14 * decay;
          translateY += Math.cos(p * Math.PI * 4) * 12 * decay;
          break;
        case 'scream': {
          const s = 0.6 + 0.4 * easeOut + 0.22 * Math.sin(p * Math.PI);
          scaleX *= s;
          scaleY *= s;
          translateX += Math.sin(p * Math.PI * 14) * 6 * decay;
          translateY += Math.cos(p * Math.PI * 12) * 5 * decay;
          break;
        }
      }
    }
  }

  // 2. LOOP ANIMATION
  if (animLoop !== 'none') {
    isActive = true;
    const spd = Math.max(0.4, Math.min(3, clip.loopAnimationSpeed ?? 1));
    const tl = t * spd;

    switch (animLoop) {
      case 'pulse': {
        const s = 1 + Math.sin(tl * Math.PI * 2.5) * 0.08;
        scaleX *= s;
        scaleY *= s;
        break;
      }
      case 'blink': {
        const b = Math.sin(tl * Math.PI * 3.2);
        opacity *= b > -0.35 ? 1 : 0.2;
        break;
      }
      case 'heartbeat': {
        const phase = (tl * 1.25) % 1;
        const b1 = Math.exp(-Math.pow((phase - 0.15) / 0.07, 2));
        const b2 = Math.exp(-Math.pow((phase - 0.35) / 0.08, 2)) * 0.72;
        const s = 1 + (b1 + b2) * 0.16;
        scaleX *= s;
        scaleY *= s;
        glowStrength = Math.max(glowStrength, (b1 + b2) * 0.45);
        break;
      }
      case 'float':
        translateY += Math.sin(tl * Math.PI * 1.6) * 8;
        translateX += Math.cos(tl * Math.PI * 1.1) * 3;
        break;
      case 'shake':
        translateX += Math.sin(tl * Math.PI * 14) * 4;
        translateY += Math.cos(tl * Math.PI * 11) * 3;
        break;
      case 'wave':
        translateY += Math.sin(tl * Math.PI * 2.6) * 7;
        rotateDeg += Math.cos(tl * Math.PI * 2.6) * 4;
        break;
      case 'wobble':
        rotateDeg += Math.sin(tl * Math.PI * 2.8) * 7;
        translateX += Math.sin(tl * Math.PI * 2.8) * 4;
        break;
      case 'glow_pulse':
        glowStrength = Math.max(glowStrength, 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(tl * Math.PI * 2.4)));
        break;
      case 'swing':
        rotateDeg += Math.sin(tl * Math.PI * 2.0) * 11;
        break;
      case 'spin_slow':
        rotateDeg += (tl * 45) % 360;
        break;
      case 'glitch_loop': {
        const kick = Math.sin(tl * 29) > 0.72 ? 1 : 0;
        translateX += kick * (Math.sin(tl * 83) > 0 ? 6 : -6);
        opacity *= kick ? 0.75 : 1;
        break;
      }
      case 'bounce_loop': {
        const hop = Math.abs(Math.sin(tl * Math.PI * 2.4));
        translateY -= hop * 12;
        scaleX *= 1 + (1 - hop) * 0.06;
        scaleY *= 1 - (1 - hop) * 0.05;
        break;
      }
      case 'karaoke_wave':
        translateY += Math.sin(tl * Math.PI * 3.0) * 5;
        glowStrength = Math.max(glowStrength, 0.45 + 0.4 * Math.sin(tl * Math.PI * 3.0));
        break;
      case 'neon_flicker': {
        const f = Math.sin(tl * 23) * Math.sin(tl * 7.3);
        opacity *= f > -0.55 ? 1 : 0.45;
        glowStrength = Math.max(glowStrength, f > -0.55 ? 0.85 : 0.2);
        break;
      }
      case 'rubber_loop': {
        const w = Math.sin(tl * Math.PI * 2.8);
        scaleX *= 1 + w * 0.12;
        scaleY *= 1 - w * 0.1;
        break;
      }
    }
  }

  // 3. OUT ANIMATION
  if (animOut !== 'none') {
    const outDur = Math.max(0.12, Math.min(dur * 0.9, clip.animOutDurationSec ?? 0.45));
    const rem = dur - t;
    if (rem < outDur) {
      isActive = true;
      const p = Math.max(0, Math.min(1, 1 - rem / outDur)); // 0 -> 1 as clip ends
      const easeIn = p * p * p;

      switch (animOut) {
        case 'fade_out':
        case 'fade_black':
          opacity *= Math.max(0.01, 1 - easeIn);
          break;
        case 'fly_out':
          opacity *= Math.max(0.02, 1 - easeIn);
          translateX += easeIn * 110;
          blurPx += easeIn * 8;
          break;
        case 'blow_away':
          opacity *= Math.max(0.02, 1 - easeIn);
          scaleX *= 1 + easeIn * 0.75;
          scaleY *= 1 + easeIn * 0.75;
          blurPx += easeIn * 12;
          break;
        case 'close_side': {
          const pct = Math.min(50, easeIn * 50);
          clipPath = `inset(0 ${pct.toFixed(1)}% 0 ${pct.toFixed(1)}%)`;
          break;
        }
        case 'collapse':
          opacity *= Math.max(0.02, 1 - easeIn);
          scaleY *= Math.max(0.05, 1 - easeIn * 0.95);
          break;
        case 'unfold':
          opacity *= Math.max(0.02, 1 - easeIn);
          scaleX *= Math.max(0.05, 1 - easeIn * 0.95);
          break;
        case 'zoom_out':
        case 'shrink_out':
          opacity *= Math.max(0.02, 1 - easeIn);
          scaleX *= Math.max(0.2, 1 - easeIn * 0.8);
          scaleY *= Math.max(0.2, 1 - easeIn * 0.8);
          break;
        case 'drop_out':
          opacity *= Math.max(0.02, 1 - easeIn);
          translateY += easeIn * 85;
          break;
        case 'blur_out':
        case 'dissolve_out':
          opacity *= Math.max(0.02, 1 - easeIn);
          blurPx += easeIn * 14;
          break;
        case 'slide_left_out':
          opacity *= Math.max(0.04, 1 - easeIn);
          translateX -= easeIn * 90;
          break;
        case 'slide_right_out':
          opacity *= Math.max(0.04, 1 - easeIn);
          translateX += easeIn * 90;
          break;
        case 'slide_up_out':
          opacity *= Math.max(0.04, 1 - easeIn);
          translateY -= easeIn * 80;
          break;
        case 'slide_down_out':
          opacity *= Math.max(0.04, 1 - easeIn);
          translateY += easeIn * 80;
          break;
        case 'spin_out':
          opacity *= Math.max(0.02, 1 - easeIn);
          rotateDeg += easeIn * 220;
          scaleX *= Math.max(0.25, 1 - easeIn * 0.7);
          scaleY *= Math.max(0.25, 1 - easeIn * 0.7);
          break;
        case 'flicker_out':
          opacity *= (1 - easeIn) * (Math.sin(p * Math.PI * 10) > 0 ? 1 : 0.25);
          break;
        case 'flip_out':
          opacity *= Math.max(0.02, 1 - easeIn);
          scaleY *= 1 - 2 * easeIn;
          break;
        case 'wipe_out': {
          const pct = Math.min(100, easeIn * 100);
          clipPath = `inset(0 0 0 ${pct.toFixed(1)}%)`;
          break;
        }
        case 'pop_out': {
          const s = Math.max(0.2, 1 + 0.16 * Math.sin(p * Math.PI) - 0.8 * easeIn);
          opacity *= Math.max(0.02, 1 - easeIn);
          scaleX *= s;
          scaleY *= s;
          break;
        }
      }
    }
  }

  return {
    opacity: Math.max(0, Math.min(1, opacity)),
    translateX,
    translateY,
    scaleX,
    scaleY,
    rotateDeg,
    blurPx: Math.max(0, blurPx),
    clipPath,
    visibleText,
    glowStrength: Math.max(0, Math.min(1, glowStrength)),
    isActive,
  };
}
