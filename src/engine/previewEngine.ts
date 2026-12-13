import {
  ClipAnimComboPreset,
  ClipAnimInPreset,
  ClipAnimOutPreset,
  ClipTransitionType,
  TimelineVideoClip,
  VideoVisualFxPreset,
  clipTimelineDuration,
} from './videoTimelineEngine';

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
  extraTranslateXPct: number;
  extraTranslateYPct: number;
  extraRotateDeg: number;
  extraBlurPx: number;
  extraBrightness: number; // multiplier, 1 = neutral
  glitchSplitPx: number; // >0 triggers RGB edge split overlay
  isActive: boolean;
}

export type VisualFxCategory = 'all' | 'trend' | 'light' | 'retro' | 'glitch' | 'cinema';

export interface VisualFxPresetMeta {
  id: VideoVisualFxPreset;
  labelTr: string;
  labelEn: string;
  tag: string;
  accent: string;
  category: Exclude<VisualFxCategory, 'all'>;
  previewFilter: string;
}

export const VISUAL_FX_CATEGORIES: {id: VisualFxCategory; labelTr: string; labelEn: string}[] = [
  {id: 'all', labelTr: 'Tümü', labelEn: 'All'},
  {id: 'trend', labelTr: 'Trend', labelEn: 'Trending'},
  {id: 'light', labelTr: 'Işık', labelEn: 'Light'},
  {id: 'retro', labelTr: 'Retro', labelEn: 'Retro'},
  {id: 'glitch', labelTr: 'Arıza', labelEn: 'Glitch'},
  {id: 'cinema', labelTr: 'Sinema', labelEn: 'Cinema'},
];

export const VISUAL_FX_PRESETS: VisualFxPresetMeta[] = [
  {
    id: 'none',
    labelTr: 'Efektsiz',
    labelEn: 'None',
    tag: 'OFF',
    accent: '#9A9AA6',
    category: 'trend',
    previewFilter: 'none',
  },
  {
    id: 'hdr_4k',
    labelTr: '4K HDR',
    labelEn: '4K HDR',
    tag: 'HDR',
    accent: '#38BDF8',
    category: 'trend',
    previewFilter: 'contrast(1.26) saturate(1.36) brightness(1.06)',
  },
  {
    id: 'strobe_flash',
    labelTr: 'Flaş Strobe',
    labelEn: 'Strobe Flash',
    tag: 'FLASH',
    accent: '#FACC15',
    category: 'light',
    previewFilter: 'brightness(1.24) contrast(1.22)',
  },
  {
    id: 'light_leak',
    labelTr: 'Işık Sızıntısı',
    labelEn: 'Light Leak',
    tag: 'LEAK',
    accent: '#FB923C',
    category: 'light',
    previewFilter: 'brightness(1.08) contrast(1.08) saturate(1.24) sepia(0.14)',
  },
  {
    id: 'radial_blur',
    labelTr: 'Radyal Odak',
    labelEn: 'Radial Focus',
    tag: 'FOCUS',
    accent: '#60A5FA',
    category: 'trend',
    previewFilter: 'contrast(1.12) saturate(1.14)',
  },
  {
    id: 'gothic_dark',
    labelTr: 'Gotik Koyu',
    labelEn: 'Gothic Dark',
    tag: 'DARK',
    accent: '#94A3B8',
    category: 'cinema',
    previewFilter: 'brightness(0.84) contrast(1.36) saturate(0.55)',
  },
  {
    id: 'vintage_film',
    labelTr: 'Eski Görüntü',
    labelEn: 'Old Footage',
    tag: '1988',
    accent: '#F59E0B',
    category: 'retro',
    previewFilter: 'sepia(0.42) contrast(1.18) brightness(0.95) saturate(0.88)',
  },
  {
    id: 'vhs',
    labelTr: 'VHS Retro',
    labelEn: 'VHS Retro',
    tag: 'RETRO',
    accent: '#FB923C',
    category: 'retro',
    previewFilter: 'contrast(1.16) saturate(1.28) sepia(0.24) hue-rotate(-8deg)',
  },
  {
    id: 'glitch',
    labelTr: 'Glitch RGB',
    labelEn: 'RGB Glitch',
    tag: 'CYBER',
    accent: '#F43F5E',
    category: 'glitch',
    previewFilter: 'contrast(1.26) saturate(1.42)',
  },
  {
    id: 'cinema_grain',
    labelTr: 'Film Greni',
    labelEn: '35mm Film',
    tag: '2.39:1',
    accent: '#E2E8F0',
    category: 'cinema',
    previewFilter: 'contrast(1.12) saturate(0.9) sepia(0.1)',
  },
  {
    id: 'neon_glow',
    labelTr: 'Neon Parıltı',
    labelEn: 'Neon Glow',
    tag: 'BLOOM',
    accent: '#C084FC',
    category: 'light',
    previewFilter: 'brightness(1.1) contrast(1.22) saturate(1.65)',
  },
  {
    id: 'dreamy',
    labelTr: 'Rüya / Soft',
    labelEn: 'Dreamy Soft',
    tag: 'SOFT',
    accent: '#38BDF8',
    category: 'light',
    previewFilter: 'brightness(1.14) contrast(0.92) saturate(1.18) blur(0.8px)',
  },
  {
    id: 'shake',
    labelTr: 'Sarsıntı',
    labelEn: 'Cam Shake',
    tag: 'MOTION',
    accent: '#FB7185',
    category: 'trend',
    previewFilter: 'contrast(1.08)',
  },
  {
    id: 'zoom_pulse',
    labelTr: 'Ritim Zoom',
    labelEn: 'Beat Pulse',
    tag: 'PULSE',
    accent: '#34D399',
    category: 'trend',
    previewFilter: 'contrast(1.12) saturate(1.15)',
  },
  {
    id: 'fisheye',
    labelTr: 'Balıkgözü',
    labelEn: 'Wide Lens',
    tag: 'LENS',
    accent: '#60A5FA',
    category: 'cinema',
    previewFilter: 'contrast(1.14) saturate(1.1)',
  },
  {
    id: 'crt',
    labelTr: 'Eski TV',
    labelEn: 'Old TV CRT',
    tag: 'TV',
    accent: '#2DD4BF',
    category: 'retro',
    previewFilter: 'contrast(1.2) saturate(1.15) brightness(0.96)',
  },
  {
    id: 'duotone',
    labelTr: 'Duotone',
    labelEn: 'Duotone',
    tag: 'STYLE',
    accent: '#F43F5E',
    category: 'cinema',
    previewFilter: 'grayscale(0.75) contrast(1.32) brightness(1.04)',
  },
  {
    id: 'mirror',
    labelTr: 'Ayna / Split',
    labelEn: 'Mirror',
    tag: 'SYMM',
    accent: '#A78BFA',
    category: 'glitch',
    previewFilter: 'contrast(1.06) saturate(1.08)',
  },
  {
    id: 'bw',
    labelTr: 'Siyah Beyaz',
    labelEn: 'Black & White',
    tag: 'B&W',
    accent: '#E5E7EB',
    category: 'cinema',
    previewFilter: 'grayscale(1) contrast(1.12)',
  },
  {
    id: 'sepia',
    labelTr: 'Sepya',
    labelEn: 'Sepia',
    tag: 'SEPIA',
    accent: '#D97706',
    category: 'retro',
    previewFilter: 'sepia(0.85) contrast(1.06) brightness(0.96)',
  },
  {
    id: 'invert',
    labelTr: 'Negatif',
    labelEn: 'Invert',
    tag: 'NEG',
    accent: '#FACC15',
    category: 'glitch',
    previewFilter: 'invert(0.75)',
  },
  {
    id: 'warm_glow',
    labelTr: 'Sıcak Parıltı',
    labelEn: 'Warm Glow',
    tag: 'WARM',
    accent: '#FB923C',
    category: 'light',
    previewFilter: 'brightness(1.08) saturate(1.35) sepia(0.18) contrast(1.08)',
  },
  {
    id: 'cool_mint',
    labelTr: 'Soğuk Mint',
    labelEn: 'Cool Mint',
    tag: 'COOL',
    accent: '#2DD4BF',
    category: 'light',
    previewFilter: 'saturate(1.3) hue-rotate(-12deg) contrast(1.1)',
  },
  {
    id: 'sunset',
    labelTr: 'Gün Batımı',
    labelEn: 'Sunset',
    tag: 'SUNSET',
    accent: '#F97316',
    category: 'retro',
    previewFilter: 'sepia(0.35) hue-rotate(-18deg) saturate(1.4) contrast(1.12)',
  },
  {
    id: 'sparkle',
    labelTr: 'Işıltı',
    labelEn: 'Sparkle',
    tag: 'SPARK',
    accent: '#FDE68A',
    category: 'light',
    previewFilter: 'brightness(1.14) contrast(1.12) saturate(1.1)',
  },
  {
    id: 'pixelate',
    labelTr: 'Piksel',
    labelEn: 'Pixelate',
    tag: '8-BIT',
    accent: '#34D399',
    category: 'glitch',
    previewFilter: 'contrast(1.05)',
  },
  {
    id: 'rain',
    labelTr: 'Yağmur',
    labelEn: 'Rain',
    tag: 'RAIN',
    accent: '#60A5FA',
    category: 'trend',
    previewFilter: 'brightness(0.94) saturate(0.82) contrast(1.06)',
  },
  {
    id: 'snow',
    labelTr: 'Kar',
    labelEn: 'Snow',
    tag: 'SNOW',
    accent: '#E0F2FE',
    category: 'trend',
    previewFilter: 'brightness(1.12) saturate(0.9) contrast(1.04)',
  },
  {
    id: 'fire_glow',
    labelTr: 'Ateş Parıltısı',
    labelEn: 'Fire Glow',
    tag: 'FIRE',
    accent: '#F97316',
    category: 'light',
    previewFilter: 'saturate(1.5) sepia(0.3) hue-rotate(-10deg) brightness(1.05) contrast(1.12)',
  },
  {
    id: 'bokeh',
    labelTr: 'Bokeh Işıkları',
    labelEn: 'Bokeh',
    tag: 'BOKEH',
    accent: '#FACC15',
    category: 'light',
    previewFilter: 'brightness(1.1) contrast(1.1) saturate(1.15)',
  },
  {
    id: 'vignette',
    labelTr: 'Vinyet',
    labelEn: 'Vignette',
    tag: 'VIG',
    accent: '#94A3B8',
    category: 'cinema',
    previewFilter: 'contrast(1.06)',
  },
  {
    id: 'sharpen',
    labelTr: 'Keskinleştir',
    labelEn: 'Sharpen',
    tag: 'SHARP',
    accent: '#38BDF8',
    category: 'trend',
    previewFilter: 'contrast(1.08)',
  },
];

export interface ClipAnimPresetMeta<T extends string> {
  id: T;
  labelTr: string;
  labelEn: string;
  tag: string;
  accent: string;
}

export const CLIP_ANIM_IN_PRESETS: ClipAnimPresetMeta<ClipAnimInPreset>[] = [
  {id: 'none', labelTr: 'Yok', labelEn: 'None', tag: 'OFF', accent: '#9A9AA6'},
  {id: 'fade_in', labelTr: 'Belirerek', labelEn: 'Fade In', tag: 'FADE', accent: '#E2E8F0'},
  {id: 'zoom_in', labelTr: 'Yakınlaş', labelEn: 'Zoom In', tag: 'ZOOM+', accent: '#38BDF8'},
  {id: 'zoom_out', labelTr: 'Uzaklaş', labelEn: 'Zoom Out', tag: 'ZOOM-', accent: '#60A5FA'},
  {id: 'slide_left', labelTr: 'Sola Kaydır', labelEn: 'Slide Left', tag: 'LEFT', accent: '#34D399'},
  {id: 'slide_right', labelTr: 'Sağa Kaydır', labelEn: 'Slide Right', tag: 'RIGHT', accent: '#2DD4BF'},
  {id: 'slide_up', labelTr: 'Yukarı Kay', labelEn: 'Slide Up', tag: 'UP', accent: '#A78BFA'},
  {id: 'slide_down', labelTr: 'Aşağı Kay', labelEn: 'Slide Down', tag: 'DOWN', accent: '#C084FC'},
  {id: 'spin_in', labelTr: 'Dönerek Gir', labelEn: 'Spin In', tag: 'SPIN', accent: '#FB7185'},
  {id: 'shake_in', labelTr: 'Sarsıntı Giriş', labelEn: 'Shake In', tag: 'SHAKE', accent: '#F43F5E'},
  {id: 'flash_in', labelTr: 'Flaş Giriş', labelEn: 'Flash In', tag: 'FLASH', accent: '#FACC15'},
  {id: 'blur_in', labelTr: 'Odak Açılma', labelEn: 'Blur In', tag: 'BLUR', accent: '#93C5FD'},
  {id: 'glitch_in', labelTr: 'Glitch Giriş', labelEn: 'Glitch In', tag: 'GLITCH', accent: '#FB923C'},
  {id: 'pop_in', labelTr: 'Pop Giriş', labelEn: 'Pop In', tag: 'POP', accent: '#F472B6'},
  {id: 'bounce_in', labelTr: 'Sekerek Giriş', labelEn: 'Bounce In', tag: 'BOUNCE', accent: '#34D399'},
  {id: 'roll_in', labelTr: 'Yuvarlanarak Gir', labelEn: 'Roll In', tag: 'ROLL', accent: '#38BDF8'},
  {id: 'swing_in', labelTr: 'Sallanarak Gir', labelEn: 'Swing In', tag: 'SWING', accent: '#A78BFA'},
  {id: 'elastic_in', labelTr: 'Esnek Giriş', labelEn: 'Elastic In', tag: 'ELASTIC', accent: '#F472B6'},
  {id: 'tada_in', labelTr: 'Tada Giriş', labelEn: 'Tada In', tag: 'TADA', accent: '#FACC15'},
  {id: 'rubber_in', labelTr: 'Lastik Giriş', labelEn: 'Rubber In', tag: 'RUBBER', accent: '#FB923C'},
  {id: 'drop_in', labelTr: 'Düşerek Gir', labelEn: 'Drop In', tag: 'DROP', accent: '#34D399'},
  {id: 'rise_in', labelTr: 'Yükselerek Gir', labelEn: 'Rise In', tag: 'RISE', accent: '#2DD4BF'},
  {id: 'twist_in', labelTr: 'Bükülerek Gir', labelEn: 'Twist In', tag: 'TWIST', accent: '#A78BFA'},
];

export const CLIP_ANIM_OUT_PRESETS: ClipAnimPresetMeta<ClipAnimOutPreset>[] = [
  {id: 'none', labelTr: 'Yok', labelEn: 'None', tag: 'OFF', accent: '#9A9AA6'},
  {id: 'fade_out', labelTr: 'Karararak', labelEn: 'Fade Out', tag: 'FADE', accent: '#E2E8F0'},
  {id: 'zoom_in_out', labelTr: 'Yaklaş Çık', labelEn: 'Zoom In', tag: 'ZOOM+', accent: '#38BDF8'},
  {id: 'zoom_out_out', labelTr: 'Küçül Çık', labelEn: 'Zoom Out', tag: 'ZOOM-', accent: '#60A5FA'},
  {id: 'slide_left_out', labelTr: 'Sola Çık', labelEn: 'Slide Left', tag: 'LEFT', accent: '#34D399'},
  {id: 'slide_right_out', labelTr: 'Sağa Çık', labelEn: 'Slide Right', tag: 'RIGHT', accent: '#2DD4BF'},
  {id: 'slide_up_out', labelTr: 'Yukarı Çık', labelEn: 'Slide Up', tag: 'UP', accent: '#A78BFA'},
  {id: 'slide_down_out', labelTr: 'Aşağı Çık', labelEn: 'Slide Down', tag: 'DOWN', accent: '#C084FC'},
  {id: 'spin_out', labelTr: 'Dönerek Çık', labelEn: 'Spin Out', tag: 'SPIN', accent: '#FB7185'},
  {id: 'blur_out', labelTr: 'Bulanık Çık', labelEn: 'Blur Out', tag: 'BLUR', accent: '#93C5FD'},
  {id: 'flash_out', labelTr: 'Flaş Çıkış', labelEn: 'Flash Out', tag: 'FLASH', accent: '#FACC15'},
  {id: 'shake_out', labelTr: 'Sarsıntı Çıkış', labelEn: 'Shake Out', tag: 'SHAKE', accent: '#F43F5E'},
  {id: 'glitch_out', labelTr: 'Glitch Çıkış', labelEn: 'Glitch Out', tag: 'GLITCH', accent: '#FB923C'},
  {id: 'pop_out', labelTr: 'Pop Çıkış', labelEn: 'Pop Out', tag: 'POP', accent: '#F472B6'},
  {id: 'bounce_out', labelTr: 'Sekerek Çıkış', labelEn: 'Bounce Out', tag: 'BOUNCE', accent: '#34D399'},
  {id: 'roll_out', labelTr: 'Yuvarlanarak Çık', labelEn: 'Roll Out', tag: 'ROLL', accent: '#38BDF8'},
  {id: 'swing_out', labelTr: 'Sallanarak Çık', labelEn: 'Swing Out', tag: 'SWING', accent: '#A78BFA'},
  {id: 'elastic_out', labelTr: 'Esnek Çıkış', labelEn: 'Elastic Out', tag: 'ELASTIC', accent: '#F472B6'},
  {id: 'tada_out', labelTr: 'Tada Çıkış', labelEn: 'Tada Out', tag: 'TADA', accent: '#FACC15'},
  {id: 'rubber_out', labelTr: 'Lastik Çıkış', labelEn: 'Rubber Out', tag: 'RUBBER', accent: '#FB923C'},
  {id: 'fall_out', labelTr: 'Düşerek Çık', labelEn: 'Fall Out', tag: 'FALL', accent: '#FB7185'},
  {id: 'fly_out', labelTr: 'Uçarak Çık', labelEn: 'Fly Out', tag: 'FLY', accent: '#38BDF8'},
  {id: 'shrink_out', labelTr: 'Küçülerek Çık', labelEn: 'Shrink Out', tag: 'SHRINK', accent: '#94A3B8'},
  {id: 'drop_out', labelTr: 'Aşağı Düş', labelEn: 'Drop Out', tag: 'DROP', accent: '#34D399'},
];

export const CLIP_ANIM_COMBO_PRESETS: ClipAnimPresetMeta<ClipAnimComboPreset>[] = [
  {id: 'none', labelTr: 'Yok', labelEn: 'None', tag: 'OFF', accent: '#9A9AA6'},
  {id: 'pendulum', labelTr: 'Sarkaç', labelEn: 'Pendulum', tag: 'SWING', accent: '#38BDF8'},
  {id: 'bounce', labelTr: 'Zıplama', labelEn: 'Bounce', tag: 'BOUNCE', accent: '#34D399'},
  {id: 'zoom_bounce', labelTr: 'Zoom Darbe', labelEn: 'Zoom Bounce', tag: 'PUNCH', accent: '#FB7185'},
  {id: 'pulse_beat', labelTr: 'Ritim Nabız', labelEn: 'Beat Pulse', tag: 'BEAT', accent: '#F43F5E'},
  {id: 'wobble', labelTr: 'Dalga Salınım', labelEn: 'Wobble', tag: 'WAVE', accent: '#C084FC'},
  {id: 'spin_pop', labelTr: 'Dönüş Pop', labelEn: 'Spin Pop', tag: 'POP', accent: '#FACC15'},
  {id: 'cinematic_drift', labelTr: 'Sinematik Akış', labelEn: 'Cinema Drift', tag: 'DRIFT', accent: '#93C5FD'},
  {id: 'wave', labelTr: 'Dalga', labelEn: 'Wave', tag: 'WAVE', accent: '#2DD4BF'},
  {id: 'squash', labelTr: 'Ezilme', labelEn: 'Squash', tag: 'SQUASH', accent: '#EAB308'},
  {id: 'tada', labelTr: 'Tada', labelEn: 'Tada', tag: 'TADA', accent: '#FACC15'},
  {id: 'rubber_band', labelTr: 'Lastik Bant', labelEn: 'Rubber Band', tag: 'RUBBER', accent: '#FB923C'},
  {id: 'jelly', labelTr: 'Jöle', labelEn: 'Jelly', tag: 'JELLY', accent: '#F472B6'},
  {id: 'teeter', labelTr: 'Tahterevalli', labelEn: 'Teeter', tag: 'TEETER', accent: '#2DD4BF'},
  {id: 'float', labelTr: 'Süzülme', labelEn: 'Float', tag: 'FLOAT', accent: '#93C5FD'},
  {id: 'rotate_loop', labelTr: 'Dönüş Döngüsü', labelEn: 'Rotate Loop', tag: 'SPIN', accent: '#A78BFA'},
];

export function buildVisualFxCssFilter(
  fx: VideoVisualFxPreset | undefined,
  intensity = 75
): string {
  if (!fx || fx === 'none') return '';
  const k = Math.max(0.1, Math.min(1, intensity / 100));
  switch (fx) {
    case 'hdr_4k':
      return `contrast(${(1 + 0.3 * k).toFixed(2)}) saturate(${(1 + 0.4 * k).toFixed(2)}) brightness(${(1 + 0.08 * k).toFixed(2)})`;
    case 'strobe_flash':
      return `contrast(${(1 + 0.2 * k).toFixed(2)}) saturate(${(1 + 0.1 * k).toFixed(2)})`;
    case 'light_leak':
      return `brightness(${(1 + 0.09 * k).toFixed(2)}) contrast(${(1 + 0.1 * k).toFixed(2)}) saturate(${(1 + 0.26 * k).toFixed(2)}) sepia(${(0.16 * k).toFixed(2)})`;
    case 'radial_blur':
      return `contrast(${(1 + 0.14 * k).toFixed(2)}) saturate(${(1 + 0.16 * k).toFixed(2)})`;
    case 'gothic_dark':
      return `brightness(${(1 - 0.18 * k).toFixed(2)}) contrast(${(1 + 0.4 * k).toFixed(2)}) saturate(${(1 - 0.5 * k).toFixed(2)})`;
    case 'vintage_film':
      return `sepia(${(0.46 * k).toFixed(2)}) contrast(${(1 + 0.2 * k).toFixed(2)}) brightness(${(1 - 0.06 * k).toFixed(2)}) saturate(${(1 - 0.16 * k).toFixed(2)})`;
    case 'vhs':
      return `contrast(${(1 + 0.18 * k).toFixed(2)}) saturate(${(1 + 0.32 * k).toFixed(2)}) sepia(${(0.28 * k).toFixed(2)}) hue-rotate(${(-10 * k).toFixed(1)}deg)`;
    case 'glitch':
      return `contrast(${(1 + 0.28 * k).toFixed(2)}) saturate(${(1 + 0.45 * k).toFixed(2)})`;
    case 'cinema_grain':
      return `contrast(${(1 + 0.14 * k).toFixed(2)}) saturate(${(1 - 0.14 * k).toFixed(2)}) sepia(${(0.12 * k).toFixed(2)})`;
    case 'neon_glow':
      return `brightness(${(1 + 0.12 * k).toFixed(2)}) contrast(${(1 + 0.24 * k).toFixed(2)}) saturate(${(1 + 0.72 * k).toFixed(2)})`;
    case 'dreamy':
      return `brightness(${(1 + 0.16 * k).toFixed(2)}) contrast(${(1 - 0.1 * k).toFixed(2)}) saturate(${(1 + 0.22 * k).toFixed(2)}) blur(${(1.2 * k).toFixed(2)}px)`;
    case 'shake':
      return `contrast(${(1 + 0.08 * k).toFixed(2)})`;
    case 'zoom_pulse':
      return `contrast(${(1 + 0.12 * k).toFixed(2)}) saturate(${(1 + 0.18 * k).toFixed(2)})`;
    case 'fisheye':
      return `contrast(${(1 + 0.15 * k).toFixed(2)}) saturate(${(1 + 0.12 * k).toFixed(2)})`;
    case 'crt':
      return `contrast(${(1 + 0.22 * k).toFixed(2)}) saturate(${(1 + 0.18 * k).toFixed(2)}) brightness(${(1 - 0.06 * k).toFixed(2)})`;
    case 'duotone':
      return `grayscale(${(0.85 * k).toFixed(2)}) contrast(${(1 + 0.34 * k).toFixed(2)}) brightness(${(1 + 0.05 * k).toFixed(2)})`;
    case 'mirror':
      return `contrast(${(1 + 0.06 * k).toFixed(2)}) saturate(${(1 + 0.08 * k).toFixed(2)})`;
    case 'bw':
      return `grayscale(${k.toFixed(2)}) contrast(${(1 + 0.12 * k).toFixed(2)}) brightness(${(1 + 0.02 * k).toFixed(2)})`;
    case 'sepia':
      return `sepia(${(0.85 * k).toFixed(2)}) contrast(${(1 + 0.08 * k).toFixed(2)}) brightness(${(1 - 0.04 * k).toFixed(2)}) saturate(${(1 - 0.15 * k).toFixed(2)})`;
    case 'invert':
      return `invert(${k.toFixed(2)})`;
    case 'warm_glow':
      return `brightness(${(1 + 0.08 * k).toFixed(2)}) saturate(${(1 + 0.35 * k).toFixed(2)}) sepia(${(0.18 * k).toFixed(2)}) contrast(${(1 + 0.08 * k).toFixed(2)})`;
    case 'cool_mint':
      return `saturate(${(1 + 0.3 * k).toFixed(2)}) hue-rotate(${(-12 * k).toFixed(1)}deg) brightness(${(1 + 0.03 * k).toFixed(2)}) contrast(${(1 + 0.1 * k).toFixed(2)})`;
    case 'sunset':
      return `sepia(${(0.35 * k).toFixed(2)}) hue-rotate(${(-18 * k).toFixed(1)}deg) saturate(${(1 + 0.4 * k).toFixed(2)}) contrast(${(1 + 0.12 * k).toFixed(2)}) brightness(${(1 + 0.05 * k).toFixed(2)})`;
    case 'sparkle':
      return `brightness(${(1 + 0.14 * k).toFixed(2)}) contrast(${(1 + 0.12 * k).toFixed(2)}) saturate(${(1 + 0.1 * k).toFixed(2)})`;
    case 'pixelate':
      // CSS cannot downscale-sample the live <video>; export does real
      // neighbor pixelation. Preview keeps a slight contrast lift only.
      return `contrast(${(1 + 0.05 * k).toFixed(2)})`;
    case 'rain':
      return `brightness(${(1 - 0.06 * k).toFixed(2)}) saturate(${(1 - 0.18 * k).toFixed(2)}) contrast(${(1 + 0.06 * k).toFixed(2)})`;
    case 'snow':
      return `brightness(${(1 + 0.12 * k).toFixed(2)}) saturate(${(1 - 0.1 * k).toFixed(2)}) contrast(${(1 + 0.04 * k).toFixed(2)})`;
    case 'fire_glow':
      return `saturate(${(1 + 0.5 * k).toFixed(2)}) sepia(${(0.3 * k).toFixed(2)}) hue-rotate(${(-10 * k).toFixed(1)}deg) brightness(${(1 + 0.05 * k).toFixed(2)}) contrast(${(1 + 0.12 * k).toFixed(2)})`;
    case 'bokeh':
      return `brightness(${(1 + 0.1 * k).toFixed(2)}) contrast(${(1 + 0.1 * k).toFixed(2)}) saturate(${(1 + 0.15 * k).toFixed(2)})`;
    case 'vignette':
      return `contrast(${(1 + 0.06 * k).toFixed(2)})`;
    case 'sharpen':
      return `contrast(${(1 + 0.08 * k).toFixed(2)})`;
    default:
      return '';
  }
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
  extraTranslateXPct: 0,
  extraTranslateYPct: 0,
  extraRotateDeg: 0,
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
  let extraTranslateXPct = 0;
  let extraTranslateYPct = 0;
  let extraRotateDeg = 0;
  let extraBlurPx = 0;
  let extraBrightness = 1;
  let glitchSplitPx = 0;
  let isActive = false;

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
    }
  }

  return {
    opacityMultiplier,
    extraScale,
    extraTranslateXPct,
    extraTranslateYPct,
    extraRotateDeg,
    extraBlurPx,
    extraBrightness,
    glitchSplitPx,
    isActive,
  };
}
