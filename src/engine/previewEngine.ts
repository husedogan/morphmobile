import {
  ClipAnimComboPreset,
  ClipAnimInPreset,
  ClipAnimOutPreset,
  ClipTransitionType,
  TimelineFxClip,
  TimelineVideoClip,
  VideoVisualFxPreset,
  clipTimelineDuration,
  getActiveFxClipsAtTime,
} from './videoTimelineEngine';
import {
  CAPCUT_ANIM_COMBO_CATALOG,
  CAPCUT_ANIM_IN_CATALOG,
  CAPCUT_ANIM_OUT_CATALOG,
  CAPCUT_VISUAL_FX_CATALOG,
  CAPCUT_VISUAL_FX_CATEGORIES,
  ClipAnimPresetMeta,
  ClipPathInsetPct,
  VisualFxCategory,
  VisualFxPresetMeta,
  buildVisualFxCssFilterFromCatalog,
  evaluateParametricAnimCombo,
  evaluateParametricAnimIn,
  evaluateParametricAnimOut,
  getVisualFxMeta,
} from './capcutCatalog';

export type {ClipAnimPresetMeta, ClipPathInsetPct, VisualFxCategory, VisualFxPresetMeta};

export interface EvaluatedTransitionStyle {
  opacityMultiplier: number;
  extraScale: number;
  extraTranslateXPct: number;
  extraBlurPx: number;
  clipPathOverride?: string;
  activeTransition: ClipTransitionType;
}

export interface EvaluatedClipAnimStyle {
  opacityMultiplier: number;
  extraScale: number;
  extraScaleX: number;
  extraScaleY: number;
  extraTranslateXPct: number;
  extraTranslateYPct: number;
  extraRotateDeg: number;
  extraSkewXDeg: number;
  extraRotateXDeg: number;
  extraRotateYDeg: number;
  extraBlurPx: number;
  extraBrightness: number; // multiplier, 1 = neutral
  glitchSplitPx: number; // >0 triggers RGB edge split overlay
  clipPathInset?: {top: number; right: number; bottom: number; left: number};
  blindSlats?: number; // 0..1
  splitMode?: string;
  isActive: boolean;
}

export interface ActiveFxOverlayEntry {
  id: string;
  effectId: VideoVisualFxPreset;
  intensity: number; // 10..100
  strength: number; // 0.1..1
  overlayClass?: string;
}

export interface EvaluatedActiveFxStack {
  cssFilter: string;
  activeOverlays: ActiveFxOverlayEntry[];
  activeEffectIds: VideoVisualFxPreset[];
  hasActiveFx: boolean;
}

export const VISUAL_FX_CATEGORIES: {id: VisualFxCategory; labelTr: string; labelEn: string}[] =
  CAPCUT_VISUAL_FX_CATEGORIES;

export const VISUAL_FX_PRESETS: VisualFxPresetMeta[] = CAPCUT_VISUAL_FX_CATALOG;

export const CLIP_ANIM_IN_PRESETS: ClipAnimPresetMeta<ClipAnimInPreset>[] = CAPCUT_ANIM_IN_CATALOG;

export const CLIP_ANIM_OUT_PRESETS: ClipAnimPresetMeta<ClipAnimOutPreset>[] =
  CAPCUT_ANIM_OUT_CATALOG;

export const CLIP_ANIM_COMBO_PRESETS: ClipAnimPresetMeta<ClipAnimComboPreset>[] =
  CAPCUT_ANIM_COMBO_CATALOG;

export function buildVisualFxCssFilter(
  fx: VideoVisualFxPreset | undefined,
  intensity = 75
): string {
  return buildVisualFxCssFilterFromCatalog(fx, intensity);
}

/**
 * Evaluates the stacked FX timeline clips active at `playheadSec` (or falls back
 * to legacy project-global `legacyFx` when `fxClips` is empty/absent).
 */
export function evaluateActiveFxStack(
  fxClips: TimelineFxClip[] | undefined,
  playheadSec: number,
  legacyFx?: VideoVisualFxPreset,
  legacyIntensity = 75
): EvaluatedActiveFxStack {
  const hasTimelineFxClips = Array.isArray(fxClips) && fxClips.length > 0;
  const activeClips = hasTimelineFxClips ? getActiveFxClipsAtTime(fxClips, playheadSec) : [];

  const filterParts: string[] = [];
  const activeOverlays: ActiveFxOverlayEntry[] = [];
  const activeEffectIds: VideoVisualFxPreset[] = [];

  if (hasTimelineFxClips) {
    for (const clip of activeClips) {
      const f = buildVisualFxCssFilterFromCatalog(clip.effectId, clip.intensity);
      if (f) filterParts.push(f);
      const meta = getVisualFxMeta(clip.effectId);
      activeEffectIds.push(clip.effectId);
      activeOverlays.push({
        id: clip.id,
        effectId: clip.effectId,
        intensity: clip.intensity,
        strength: Math.max(0.1, Math.min(1, clip.intensity / 100)),
        overlayClass: meta?.overlayClass,
      });
    }
  } else if (legacyFx && legacyFx !== 'none') {
    const f = buildVisualFxCssFilterFromCatalog(legacyFx, legacyIntensity);
    if (f) filterParts.push(f);
    const meta = getVisualFxMeta(legacyFx);
    activeEffectIds.push(legacyFx);
    activeOverlays.push({
      id: `legacy-${legacyFx}`,
      effectId: legacyFx,
      intensity: legacyIntensity,
      strength: Math.max(0.1, Math.min(1, legacyIntensity / 100)),
      overlayClass: meta?.overlayClass,
    });
  }

  return {
    cssFilter: filterParts.join(' '),
    activeOverlays,
    activeEffectIds,
    hasActiveFx: activeEffectIds.length > 0,
  };
}

const NEUTRAL_TRANSITION: EvaluatedTransitionStyle = {
  opacityMultiplier: 1,
  extraScale: 1,
  extraTranslateXPct: 0,
  extraBlurPx: 0,
  activeTransition: 'none',
};

/**
 * Evaluates live cinematic visual transition effects (fade, dissolve, slide, zoom, blur, wipe)
 * as the playhead crosses a clip's intro transition window with smooth physical easing curves.
 */
export function evaluateClipTransition(
  clip: TimelineVideoClip | null | undefined,
  playheadSec: number
): EvaluatedTransitionStyle {
  if (!clip || clip.transitionIn === 'none' || clip.transitionDurationSec <= 0.02) {
    return NEUTRAL_TRANSITION;
  }

  const localSec = playheadSec - clip.timelineStart;
  if (localSec < 0 || localSec >= clip.transitionDurationSec) {
    return NEUTRAL_TRANSITION;
  }

  const rawT = Math.max(0, Math.min(1, localSec / clip.transitionDurationSec));
  const easeOut = 1 - Math.pow(1 - rawT, 3);
  const smooth = rawT * rawT * (3 - 2 * rawT);

  switch (clip.transitionIn) {
    case 'fade':
      return {
        opacityMultiplier: Math.max(0.01, smooth),
        extraScale: 1,
        extraTranslateXPct: 0,
        extraBlurPx: 0,
        activeTransition: 'fade',
      };
    case 'dissolve':
      return {
        opacityMultiplier: Math.max(0.08, smooth),
        extraScale: 1.03 - 0.03 * smooth,
        extraTranslateXPct: 0,
        extraBlurPx: (1 - smooth) * 1.8,
        activeTransition: 'dissolve',
      };
    case 'slide':
      return {
        opacityMultiplier: 0.35 + 0.65 * easeOut,
        extraScale: 1,
        extraTranslateXPct: (1 - easeOut) * 95,
        extraBlurPx: (1 - easeOut) * 3.5,
        activeTransition: 'slide',
      };
    case 'zoom':
      return {
        opacityMultiplier: 0.2 + 0.8 * easeOut,
        extraScale: 1.48 - 0.48 * easeOut,
        extraTranslateXPct: 0,
        extraBlurPx: (1 - easeOut) * 4.2,
        activeTransition: 'zoom',
      };
    case 'blur':
      return {
        opacityMultiplier: 0.25 + 0.75 * smooth,
        extraScale: 1.08 - 0.08 * smooth,
        extraTranslateXPct: 0,
        extraBlurPx: (1 - smooth) * 16,
        activeTransition: 'blur',
      };
    case 'wipe': {
      const hiddenRightPct = Math.max(0, Number(((1 - easeOut) * 100).toFixed(1)));
      return {
        opacityMultiplier: 1,
        extraScale: 1,
        extraTranslateXPct: 0,
        extraBlurPx: 0,
        clipPathOverride: `inset(0 ${hiddenRightPct}% 0 0)`,
        activeTransition: 'wipe',
      };
    }
    default:
      return NEUTRAL_TRANSITION;
  }
}

const NEUTRAL_CLIP_ANIM: EvaluatedClipAnimStyle = {
  opacityMultiplier: 1,
  extraScale: 1,
  extraScaleX: 1,
  extraScaleY: 1,
  extraTranslateXPct: 0,
  extraTranslateYPct: 0,
  extraRotateDeg: 0,
  extraSkewXDeg: 0,
  extraRotateXDeg: 0,
  extraRotateYDeg: 0,
  extraBlurPx: 0,
  extraBrightness: 1,
  glitchSplitPx: 0,
  isActive: false,
};

/**
 * Evaluates CapCut-style per-clip animations (In / Out / Combo) at 60fps for WYSIWYG live preview.
 */
export function evaluateClipAnimation(
  clip: TimelineVideoClip | null | undefined,
  playheadSec: number
): EvaluatedClipAnimStyle {
  if (!clip) return NEUTRAL_CLIP_ANIM;
  const animIn = clip.animIn ?? 'none';
  const animOut = clip.animOut ?? 'none';
  const animCombo = clip.animCombo ?? 'none';
  if (animIn === 'none' && animOut === 'none' && animCombo === 'none') {
    return NEUTRAL_CLIP_ANIM;
  }

  const clipDur = Math.max(0.15, clipTimelineDuration(clip));
  const localSec = playheadSec - clip.timelineStart;
  if (localSec < -0.02 || localSec > clipDur + 0.02) {
    return NEUTRAL_CLIP_ANIM;
  }
  const tLocal = Math.max(0, Math.min(clipDur, localSec));

  let opacityMultiplier = 1;
  let extraScale = 1;
  let extraScaleX = 1;
  let extraScaleY = 1;
  let extraTranslateXPct = 0;
  let extraTranslateYPct = 0;
  let extraRotateDeg = 0;
  let extraSkewXDeg = 0;
  let extraRotateXDeg = 0;
  let extraRotateYDeg = 0;
  let extraBlurPx = 0;
  let extraBrightness = 1;
  let glitchSplitPx = 0;
  let clipPathInset: ClipPathInsetPct | undefined;
  let blindSlats: number | undefined;
  let splitMode: string | undefined;
  let isActive = false;

  const mergeInset = (next?: ClipPathInsetPct) => {
    if (!next) return;
    if (!clipPathInset) {
      clipPathInset = {...next};
    } else {
      clipPathInset = {
        top: Math.max(clipPathInset.top, next.top),
        right: Math.max(clipPathInset.right, next.right),
        bottom: Math.max(clipPathInset.bottom, next.bottom),
        left: Math.max(clipPathInset.left, next.left),
      };
    }
  };

  // 1. IN Animation
  if (animIn !== 'none') {
    const inDur = Math.max(0.15, Math.min(clipDur * 0.9, clip.animInDurationSec ?? 0.6));
    if (tLocal < inDur) {
      isActive = true;
      const p = Math.max(0, Math.min(1, tLocal / inDur));
      const easeOut = 1 - Math.pow(1 - p, 3);
      const backOut = 1 - Math.pow(1 - p, 3) * Math.cos(p * Math.PI * 0.85);

      switch (animIn) {
        case 'fade_in':
          opacityMultiplier *= Math.max(0.01, easeOut);
          break;
        case 'zoom_in':
          opacityMultiplier *= 0.25 + 0.75 * easeOut;
          extraScale *= 0.58 + 0.42 * backOut;
          break;
        case 'zoom_out':
          opacityMultiplier *= 0.25 + 0.75 * easeOut;
          extraScale *= 1.55 - 0.55 * easeOut;
          extraBlurPx += (1 - easeOut) * 3;
          break;
        case 'slide_left':
          opacityMultiplier *= 0.35 + 0.65 * easeOut;
          extraTranslateXPct += (1 - easeOut) * 100;
          extraBlurPx += (1 - easeOut) * 2.5;
          break;
        case 'slide_right':
          opacityMultiplier *= 0.35 + 0.65 * easeOut;
          extraTranslateXPct -= (1 - easeOut) * 100;
          extraBlurPx += (1 - easeOut) * 2.5;
          break;
        case 'slide_up':
          opacityMultiplier *= 0.35 + 0.65 * easeOut;
          extraTranslateYPct += (1 - easeOut) * 100;
          break;
        case 'slide_down':
          opacityMultiplier *= 0.35 + 0.65 * easeOut;
          extraTranslateYPct -= (1 - easeOut) * 100;
          break;
        case 'spin_in':
          opacityMultiplier *= 0.2 + 0.8 * easeOut;
          extraScale *= 0.5 + 0.5 * easeOut;
          extraRotateDeg += (1 - easeOut) * -140;
          break;
        case 'shake_in': {
          const decay = 1 - p;
          extraTranslateXPct += Math.sin(p * Math.PI * 10) * 6.5 * decay;
          extraTranslateYPct += Math.cos(p * Math.PI * 8) * 4.5 * decay;
          extraScale *= 1 + 0.1 * decay;
          break;
        }
        case 'flash_in':
          extraBrightness *= 1 + Math.pow(1 - p, 2) * 1.45;
          opacityMultiplier *= 0.45 + 0.55 * easeOut;
          break;
        case 'blur_in':
          extraBlurPx += (1 - easeOut) * 18;
          opacityMultiplier *= 0.3 + 0.7 * easeOut;
          extraScale *= 1.08 - 0.08 * easeOut;
          break;
        case 'glitch_in': {
          const decay = 1 - p;
          extraTranslateXPct += (Math.sin(p * 42) > 0 ? 1 : -1) * 5.5 * decay;
          extraScale *= 1 + 0.06 * decay;
          glitchSplitPx = Math.max(glitchSplitPx, 9 * decay);
          opacityMultiplier *= 0.5 + 0.5 * easeOut;
          break;
        }
        case 'pop_in': {
          // Small start, overshoot pop past 1.0 mid-way, settle exactly at 1.0.
          const popScale = 0.55 + 0.45 * backOut + 0.12 * Math.sin(p * Math.PI);
          opacityMultiplier *= 0.35 + 0.65 * easeOut;
          extraScale *= Math.max(0.3, popScale);
          break;
        }
        case 'bounce_in': {
          // Falls in from above with decaying hops (mirrors combo bounce direction).
          const hop = Math.abs(Math.sin(p * Math.PI * 3)) * (1 - p);
          opacityMultiplier *= 0.45 + 0.55 * easeOut;
          extraScale *= 0.82 + 0.18 * easeOut + hop * 0.05;
          extraTranslateYPct -= hop * 10;
          break;
        }
        case 'roll_in': {
          opacityMultiplier *= 0.3 + 0.7 * easeOut;
          extraScale *= 0.78 + 0.22 * easeOut;
          extraRotateDeg += (1 - easeOut) * -120;
          extraTranslateXPct += (1 - easeOut) * 35;
          extraTranslateYPct += (1 - easeOut) * 18;
          break;
        }
        case 'swing_in': {
          const decay = 1 - p;
          opacityMultiplier *= 0.35 + 0.65 * easeOut;
          extraScale *= 1.05 - 0.05 * easeOut;
          extraRotateDeg += Math.sin(p * Math.PI * 4) * 12 * decay - decay * 8;
          break;
        }
        case 'elastic_in': {
          const decay = 1 - p;
          opacityMultiplier *= 0.3 + 0.7 * easeOut;
          extraScale *= Math.max(0.25, 0.5 + 0.5 * easeOut + Math.sin(p * Math.PI * 3) * decay * 0.22);
          extraBlurPx += decay * 3;
          break;
        }
        case 'tada_in': {
          const decay = 1 - p;
          opacityMultiplier *= 0.4 + 0.6 * easeOut;
          extraScale *= 0.72 + 0.28 * easeOut;
          extraRotateDeg += Math.sin(p * Math.PI * 4) * decay * 9;
          break;
        }
        case 'rubber_in': {
          const decay = 1 - p;
          const press = Math.sin(p * Math.PI * 3);
          opacityMultiplier *= 0.4 + 0.6 * easeOut;
          extraScale *= Math.max(0.35, 0.65 + 0.35 * easeOut + press * decay * 0.15);
          extraTranslateYPct -= press * decay * 4;
          break;
        }
        case 'drop_in': {
          const decay = 1 - p;
          opacityMultiplier *= 0.3 + 0.7 * easeOut;
          extraScale *= 0.85 + 0.15 * easeOut;
          extraTranslateYPct -= Math.pow(decay, 1.5) * 42 + Math.abs(Math.sin(p * Math.PI * 3)) * decay * 5;
          break;
        }
        case 'rise_in': {
          const decay = 1 - p;
          opacityMultiplier *= 0.35 + 0.65 * easeOut;
          extraScale *= 0.9 + 0.1 * easeOut;
          extraTranslateYPct += decay * decay * 38;
          extraBlurPx += decay * 6;
          break;
        }
        case 'twist_in': {
          opacityMultiplier *= 0.3 + 0.7 * easeOut;
          extraScale *= Math.max(0.3, 0.55 + 0.45 * backOut);
          extraRotateDeg += (1 - easeOut) * 160;
          break;
        }
        default: {
          const param = evaluateParametricAnimIn(animIn, p);
          if (param) {
            opacityMultiplier *= param.opacityMultiplier;
            extraScale *= param.extraScale;
            extraScaleX *= param.extraScaleX;
            extraScaleY *= param.extraScaleY;
            extraTranslateXPct += param.extraTranslateXPct;
            extraTranslateYPct += param.extraTranslateYPct;
            extraRotateDeg += param.extraRotateDeg;
            extraSkewXDeg += param.extraSkewXDeg;
            extraRotateXDeg += param.extraRotateXDeg;
            extraRotateYDeg += param.extraRotateYDeg;
            extraBlurPx += param.extraBlurPx;
            extraBrightness *= param.extraBrightness;
            glitchSplitPx = Math.max(glitchSplitPx, param.glitchSplitPx);
            mergeInset(param.clipPathInset);
            if (param.blindSlats !== undefined) {
              blindSlats = Math.max(blindSlats ?? 0, param.blindSlats);
            }
            if (param.splitMode) splitMode = param.splitMode;
          }
          break;
        }
      }
    }
  }

  // 2. OUT Animation
  if (animOut !== 'none') {
    const outDur = Math.max(0.15, Math.min(clipDur * 0.9, clip.animOutDurationSec ?? 0.6));
    const rem = clipDur - tLocal;
    if (rem < outDur) {
      isActive = true;
      const p = Math.max(0, Math.min(1, 1 - rem / outDur)); // 0 -> 1 as clip ends
      const easeIn = p * p * p;

      switch (animOut) {
        case 'fade_out':
          opacityMultiplier *= Math.max(0.01, 1 - easeIn);
          break;
        case 'zoom_in_out':
          opacityMultiplier *= Math.max(0.04, 1 - easeIn);
          extraScale *= 1 + 0.55 * easeIn;
          extraBlurPx += easeIn * 4;
          break;
        case 'zoom_out_out':
          opacityMultiplier *= Math.max(0.04, 1 - easeIn);
          extraScale *= Math.max(0.35, 1 - 0.65 * easeIn);
          break;
        case 'slide_left_out':
          opacityMultiplier *= Math.max(0.1, 1 - easeIn * 0.85);
          extraTranslateXPct -= easeIn * 100;
          break;
        case 'slide_right_out':
          opacityMultiplier *= Math.max(0.1, 1 - easeIn * 0.85);
          extraTranslateXPct += easeIn * 100;
          break;
        case 'slide_up_out':
          opacityMultiplier *= Math.max(0.1, 1 - easeIn * 0.85);
          extraTranslateYPct -= easeIn * 100;
          break;
        case 'slide_down_out':
          opacityMultiplier *= Math.max(0.1, 1 - easeIn * 0.85);
          extraTranslateYPct += easeIn * 100;
          break;
        case 'spin_out':
          opacityMultiplier *= Math.max(0.04, 1 - easeIn);
          extraScale *= Math.max(0.45, 1 - 0.55 * easeIn);
          extraRotateDeg += easeIn * 140;
          break;
        case 'blur_out':
          extraBlurPx += easeIn * 18;
          opacityMultiplier *= Math.max(0.05, 1 - easeIn * 0.9);
          extraScale *= 1 + 0.08 * easeIn;
          break;
        case 'flash_out':
          extraBrightness *= 1 + easeIn * 1.65;
          opacityMultiplier *= Math.max(0.08, 1 - easeIn * 0.85);
          break;
        case 'shake_out': {
          // Mirror of shake_in, growing stronger as the clip ends.
          extraTranslateXPct += Math.sin(p * Math.PI * 10) * 6.5 * p;
          extraTranslateYPct += Math.cos(p * Math.PI * 8) * 4.5 * p;
          extraScale *= 1 + 0.1 * p;
          opacityMultiplier *= Math.max(0.05, 1 - easeIn * 0.9);
          break;
        }
        case 'glitch_out': {
          extraTranslateXPct += (Math.sin(p * 42) > 0 ? 1 : -1) * 5.5 * p;
          extraScale *= 1 + 0.06 * p;
          glitchSplitPx = Math.max(glitchSplitPx, 9 * p);
          opacityMultiplier *= Math.max(0.05, 1 - easeIn * 0.9);
          break;
        }
        case 'pop_out': {
          // Quick swell then shrink away (inverse of pop_in settle point).
          const popScale = 1 + 0.14 * Math.sin(p * Math.PI) - 0.45 * easeIn;
          extraScale *= Math.max(0.45, popScale);
          extraBlurPx += easeIn * 5;
          opacityMultiplier *= Math.max(0.04, 1 - easeIn);
          break;
        }
        case 'bounce_out': {
          const hop = Math.abs(Math.sin(p * Math.PI * 3)) * (1 - p);
          extraTranslateYPct += easeIn * 55 + hop * 10;
          extraScale *= Math.max(0.6, 1 - 0.35 * easeIn);
          opacityMultiplier *= Math.max(0.05, 1 - easeIn * 0.95);
          break;
        }
        case 'roll_out': {
          extraRotateDeg += easeIn * 120;
          extraTranslateXPct += easeIn * 40;
          extraTranslateYPct += easeIn * 22;
          extraScale *= Math.max(0.55, 1 - 0.4 * easeIn);
          opacityMultiplier *= Math.max(0.04, 1 - easeIn);
          break;
        }
        case 'swing_out': {
          extraRotateDeg += Math.sin(p * Math.PI * 4) * 12 * p - easeIn * 10;
          extraScale *= 1 + 0.04 * p;
          opacityMultiplier *= Math.max(0.08, 1 - easeIn * 0.85);
          break;
        }
        case 'elastic_out': {
          extraScale *= Math.max(0.5, 1 - 0.5 * easeIn + Math.sin(p * Math.PI * 3) * p * 0.15);
          extraBlurPx += easeIn * 4;
          opacityMultiplier *= Math.max(0.04, 1 - easeIn * 0.96);
          break;
        }
        case 'tada_out': {
          extraRotateDeg += Math.sin(p * Math.PI * 4) * p * 9;
          extraScale *= Math.max(0.6, 1 - 0.25 * easeIn);
          opacityMultiplier *= Math.max(0.05, 1 - easeIn * 0.9);
          break;
        }
        case 'rubber_out': {
          const press = Math.sin(p * Math.PI * 3);
          extraScale *= Math.max(0.5, 1 + press * p * 0.12 - 0.4 * easeIn);
          extraTranslateYPct -= press * p * 3;
          opacityMultiplier *= Math.max(0.04, 1 - easeIn * 0.96);
          break;
        }
        case 'fall_out': {
          extraTranslateYPct += easeIn * 65;
          extraTranslateXPct += easeIn * 28;
          extraRotateDeg += easeIn * 24;
          extraScale *= Math.max(0.55, 1 - 0.4 * easeIn);
          opacityMultiplier *= Math.max(0.04, 1 - easeIn);
          break;
        }
        case 'fly_out': {
          extraTranslateXPct += easeIn * 130;
          extraBlurPx += easeIn * 10;
          extraScale *= 1 + 0.05 * p;
          opacityMultiplier *= Math.max(0.05, 1 - easeIn * 0.9);
          break;
        }
        case 'shrink_out': {
          extraScale *= Math.max(0.25, 1 - 0.72 * easeIn);
          extraBlurPx += easeIn * 6;
          opacityMultiplier *= Math.max(0.03, 1 - easeIn);
          break;
        }
        case 'drop_out': {
          extraTranslateYPct += easeIn * 85;
          extraScale *= Math.max(0.7, 1 - 0.25 * easeIn);
          opacityMultiplier *= Math.max(0.04, 1 - easeIn);
          break;
        }
        default: {
          const param = evaluateParametricAnimOut(animOut, p);
          if (param) {
            opacityMultiplier *= param.opacityMultiplier;
            extraScale *= param.extraScale;
            extraScaleX *= param.extraScaleX;
            extraScaleY *= param.extraScaleY;
            extraTranslateXPct += param.extraTranslateXPct;
            extraTranslateYPct += param.extraTranslateYPct;
            extraRotateDeg += param.extraRotateDeg;
            extraSkewXDeg += param.extraSkewXDeg;
            extraRotateXDeg += param.extraRotateXDeg;
            extraRotateYDeg += param.extraRotateYDeg;
            extraBlurPx += param.extraBlurPx;
            extraBrightness *= param.extraBrightness;
            glitchSplitPx = Math.max(glitchSplitPx, param.glitchSplitPx);
            mergeInset(param.clipPathInset);
            if (param.blindSlats !== undefined) {
              blindSlats = Math.max(blindSlats ?? 0, param.blindSlats);
            }
            if (param.splitMode) splitMode = param.splitMode;
          }
          break;
        }
      }
    }
  }

  // 3. COMBO Animation (runs dynamically across clip duration)
  if (animCombo !== 'none') {
    isActive = true;
    const k = Math.max(0.2, Math.min(1, (clip.animComboIntensity ?? 75) / 100));
    const u = Math.max(0, Math.min(1, tLocal / clipDur));

    switch (animCombo) {
      case 'pendulum': {
        const swing = Math.sin(tLocal * Math.PI * 2.1);
        extraRotateDeg += swing * 9 * k;
        extraScale *= 1.07 + 0.03 * k;
        break;
      }
      case 'bounce': {
        const hop = Math.abs(Math.sin(tLocal * Math.PI * 2.6));
        extraTranslateYPct -= hop * 7.5 * k;
        extraScale *= 1.04 + hop * 0.05 * k;
        break;
      }
      case 'zoom_bounce': {
        const beat = Math.pow(Math.abs(Math.sin(tLocal * Math.PI * 2.2)), 3);
        extraScale *= 1 + beat * 0.18 * k;
        break;
      }
      case 'pulse_beat': {
        const pulse = Math.pow(Math.max(0, Math.sin(tLocal * Math.PI * 3.0)), 4);
        extraScale *= 1 + pulse * 0.14 * k;
        extraBrightness *= 1 + pulse * 0.22 * k;
        break;
      }
      case 'wobble': {
        extraTranslateXPct += Math.sin(tLocal * Math.PI * 2.4) * 3.8 * k;
        extraTranslateYPct += Math.cos(tLocal * Math.PI * 1.9) * 2.8 * k;
        extraRotateDeg += Math.sin(tLocal * Math.PI * 1.7) * 3.5 * k;
        extraScale *= 1.08 + 0.04 * k;
        break;
      }
      case 'spin_pop': {
        const pop = Math.sin(u * Math.PI);
        extraScale *= 0.88 + pop * 0.24 * k;
        extraRotateDeg += Math.sin(u * Math.PI * 2) * 12 * k;
        break;
      }
      case 'cinematic_drift': {
        extraScale *= 1.02 + u * 0.16 * k;
        extraTranslateXPct += (u - 0.5) * 4.5 * k;
        break;
      }
      case 'wave': {
        // Continuous floating wave across the whole clip (CapCut combo Wave).
        extraTranslateYPct += Math.sin(tLocal * Math.PI * 2.6) * 4.5 * k;
        extraTranslateXPct += Math.sin(tLocal * Math.PI * 2.6 - Math.PI / 2) * 2.5 * k;
        extraScale *= 1.05 + 0.03 * k;
        break;
      }
      case 'squash': {
        // Squash-and-stretch illusion with the uniform-scale model:
        // scale pulses while Y counter-moves, like a jelly press.
        const press = Math.sin(tLocal * Math.PI * 3.2);
        extraScale *= 1 + press * 0.09 * k;
        extraTranslateYPct -= press * 2.2 * k;
        break;
      }
      case 'tada': {
        extraRotateDeg += Math.sin(tLocal * Math.PI * 2.8) * 6 * k;
        extraScale *= 1.04 + Math.abs(Math.sin(tLocal * Math.PI * 2.8)) * 0.06 * k;
        break;
      }
      case 'rubber_band': {
        const press = Math.sin(tLocal * Math.PI * 3.0);
        extraScale *= 1 + press * 0.1 * k;
        extraTranslateYPct -= press * 2 * k;
        break;
      }
      case 'jelly': {
        extraScale *= 1 + Math.sin(tLocal * Math.PI * 3.4) * 0.07 * k;
        extraTranslateXPct += Math.sin(tLocal * Math.PI * 2.2) * 2 * k;
        extraTranslateYPct += Math.cos(tLocal * Math.PI * 2.2) * 1.5 * k;
        break;
      }
      case 'teeter': {
        extraRotateDeg += Math.sin(tLocal * Math.PI * 2.4) * 8 * k;
        extraScale *= 1.04 + 0.02 * k;
        break;
      }
      case 'float': {
        extraTranslateYPct += Math.sin(tLocal * Math.PI * 1.4) * 5 * k;
        extraTranslateXPct += Math.cos(tLocal * Math.PI * 1.1) * 2 * k;
        extraScale *= 1.03 + 0.01 * k;
        break;
      }
      case 'rotate_loop': {
        extraRotateDeg += tLocal * 60 * k;
        extraScale *= 1.15;
        break;
      }
      default: {
        const param = evaluateParametricAnimCombo(animCombo, tLocal, clipDur, k);
        if (param) {
          opacityMultiplier *= param.opacityMultiplier;
          extraScale *= param.extraScale;
          extraScaleX *= param.extraScaleX;
          extraScaleY *= param.extraScaleY;
          extraTranslateXPct += param.extraTranslateXPct;
          extraTranslateYPct += param.extraTranslateYPct;
          extraRotateDeg += param.extraRotateDeg;
          extraSkewXDeg += param.extraSkewXDeg;
          extraRotateXDeg += param.extraRotateXDeg;
          extraRotateYDeg += param.extraRotateYDeg;
          extraBlurPx += param.extraBlurPx;
          extraBrightness *= param.extraBrightness;
          glitchSplitPx = Math.max(glitchSplitPx, param.glitchSplitPx);
          mergeInset(param.clipPathInset);
          if (param.blindSlats !== undefined) {
            blindSlats = Math.max(blindSlats ?? 0, param.blindSlats);
          }
          if (param.splitMode) splitMode = param.splitMode;
        }
        break;
      }
    }
  }

  return {
    opacityMultiplier,
    extraScale,
    extraScaleX,
    extraScaleY,
    extraTranslateXPct,
    extraTranslateYPct,
    extraRotateDeg,
    extraSkewXDeg,
    extraRotateXDeg,
    extraRotateYDeg,
    extraBlurPx,
    extraBrightness,
    glitchSplitPx,
    ...(clipPathInset ? {clipPathInset} : {}),
    ...(blindSlats !== undefined ? {blindSlats} : {}),
    ...(splitMode ? {splitMode} : {}),
    isActive,
  };
}
