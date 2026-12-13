/**
 * CapCut-inspired Parametric Animation & Visual FX Catalog (Morph Pack06)
 *
 * Single source of truth shared by:
 *  - src/engine/videoTimelineEngine.ts (types & re-exports)
 *  - src/engine/previewEngine.ts (60fps live preview evaluation & CSS filters)
 *  - src/engine/ffmpegOps.ts (FFmpeg export filter graphs & passes)
 *
 * IMPORTANT: All v1.3.77 preset IDs are preserved verbatim for 100% backward compatibility.
 */

// ─────────────────────────────────────────────────────────────────────────────
// 1. CLIP ANIMATION TYPES (In / Out / Combo)
// ─────────────────────────────────────────────────────────────────────────────

export type ClipAnimInPreset =
  // Legacy v1.3.77 (22 active + 'none')
  | 'none'
  | 'fade_in'
  | 'zoom_in'
  | 'zoom_out'
  | 'slide_left'
  | 'slide_right'
  | 'slide_up'
  | 'slide_down'
  | 'spin_in'
  | 'shake_in'
  | 'flash_in'
  | 'blur_in'
  | 'glitch_in'
  | 'pop_in'
  | 'bounce_in'
  | 'roll_in'
  | 'swing_in'
  | 'elastic_in'
  | 'tada_in'
  | 'rubber_in'
  | 'drop_in'
  | 'rise_in'
  | 'twist_in'
  // Pack06 CapCut In Extensions (+34 presets => 56 active + 'none')
  | 'mini_zoom_in'
  | 'mega_zoom_in'
  | 'flip_in_x'
  | 'flip_in_y'
  | 'stretch_in_h'
  | 'stretch_in_v'
  | 'elastic_in_h'
  | 'elastic_in_v'
  | 'wipe_left_in'
  | 'wipe_right_in'
  | 'wipe_up_in'
  | 'wipe_down_in'
  | 'blind_h_in'
  | 'blind_v_in'
  | 'puzzle_in'
  | 'vortex_in'
  | 'wiper_in'
  | 'rock_left_in'
  | 'rock_right_in'
  | 'shake_down_in'
  | 'shake_up_in'
  | 'swing_left_in'
  | 'swing_right_in'
  | 'swing_top_in'
  | 'swing_bottom_in'
  | 'roll_left_in'
  | 'roll_right_in'
  | 'spin_cw_in'
  | 'spin_ccw_in'
  | 'rotate_in_3d'
  | 'skew_left_in'
  | 'skew_right_in'
  | 'center_open_h_in'
  | 'center_open_v_in';

export type ClipAnimOutPreset =
  // Legacy v1.3.77 (23 active + 'none')
  | 'none'
  | 'fade_out'
  | 'zoom_in_out'
  | 'zoom_out_out'
  | 'slide_left_out'
  | 'slide_right_out'
  | 'slide_up_out'
  | 'slide_down_out'
  | 'spin_out'
  | 'blur_out'
  | 'flash_out'
  | 'shake_out'
  | 'glitch_out'
  | 'pop_out'
  | 'bounce_out'
  | 'roll_out'
  | 'swing_out'
  | 'elastic_out'
  | 'tada_out'
  | 'rubber_out'
  | 'fall_out'
  | 'fly_out'
  | 'shrink_out'
  | 'drop_out'
  // Pack06 CapCut Out Extensions (+32 presets => 55 active + 'none')
  | 'mini_zoom_out'
  | 'mega_zoom_out'
  | 'flip_out_x'
  | 'flip_out_y'
  | 'stretch_out_h'
  | 'stretch_out_v'
  | 'elastic_out_h'
  | 'elastic_out_v'
  | 'wipe_left_out'
  | 'wipe_right_out'
  | 'wipe_up_out'
  | 'wipe_down_out'
  | 'blind_h_out'
  | 'blind_v_out'
  | 'puzzle_out'
  | 'vortex_out'
  | 'wiper_out'
  | 'rock_left_out'
  | 'rock_right_out'
  | 'shake_down_out'
  | 'shake_up_out'
  | 'swing_left_out'
  | 'swing_right_out'
  | 'roll_left_out'
  | 'roll_right_out'
  | 'spin_cw_out'
  | 'spin_ccw_out'
  | 'rotate_out_3d'
  | 'skew_left_out'
  | 'skew_right_out'
  | 'center_close_h_out'
  | 'center_close_v_out';

export type ClipAnimComboPreset =
  // Legacy v1.3.77 (15 active + 'none')
  | 'none'
  | 'pendulum'
  | 'bounce'
  | 'zoom_bounce'
  | 'pulse_beat'
  | 'wobble'
  | 'spin_pop'
  | 'cinematic_drift'
  | 'wave'
  | 'squash'
  | 'tada'
  | 'rubber_band'
  | 'jelly'
  | 'teeter'
  | 'float'
  | 'rotate_loop'
  // Pack06 CapCut Combo Extensions (+38 presets => 53 active + 'none')
  | 'pendulum_1'
  | 'pendulum_2'
  | 'split2_rotate'
  | 'split3_rotate'
  | 'split4_rotate'
  | 'domino'
  | 'checker_slide'
  | 'sliding_door'
  | 'top_spin'
  | 'up_down_split'
  | 'angle_tilt'
  | 'roller_coaster'
  | 'quarter_turn'
  | 'sandwich_split'
  | 'phone_flip'
  | 'round_orbit'
  | 'switch_snap'
  | 'card_3d'
  | 'cube_3d'
  | 'magic_cube'
  | 'train_slide'
  | 'center_split'
  | 'skew_left'
  | 'skew_right'
  | 'funhouse_mirror'
  | 'pirate_ship'
  | 'slip_and_slide'
  | 'kaleidoscope_zoom'
  | 'sway_zoom'
  | 'puzzle_combo'
  | 'blind_combo'
  | 'approach'
  | 'heartbeat'
  | 'zoom_roll'
  | 'fall_left'
  | 'fall_right'
  | 'pan_zoom_left'
  | 'pan_zoom_right';

// ─────────────────────────────────────────────────────────────────────────────
// 2. VISUAL FX TYPES & CATEGORIES
// ─────────────────────────────────────────────────────────────────────────────

export type VideoVisualFxPreset =
  // Legacy v1.3.77 (31 active + 'none')
  | 'none'
  | 'vhs'
  | 'glitch'
  | 'cinema_grain'
  | 'neon_glow'
  | 'dreamy'
  | 'shake'
  | 'zoom_pulse'
  | 'fisheye'
  | 'crt'
  | 'duotone'
  | 'mirror'
  | 'hdr_4k'
  | 'strobe_flash'
  | 'light_leak'
  | 'radial_blur'
  | 'gothic_dark'
  | 'vintage_film'
  | 'bw'
  | 'sepia'
  | 'invert'
  | 'warm_glow'
  | 'cool_mint'
  | 'sunset'
  | 'sparkle'
  | 'pixelate'
  | 'rain'
  | 'snow'
  | 'fire_glow'
  | 'bokeh'
  | 'vignette'
  | 'sharpen'
  // Pack06 Expanded Categories (+58 presets => 89 active + 'none')
  // Opening / Closing
  | 'open_fade_bars'
  | 'open_cinema_bars'
  | 'open_iris'
  | 'close_curtain'
  // Lens
  | 'lens_flare'
  | 'tilt_shift'
  | 'zoom_burst'
  | 'anamorphic'
  // Light
  | 'star_sparkle'
  | 'prism_light'
  | 'golden_hour'
  // Retro & Film
  | 'retro_8mm'
  | 'film_noir'
  | 'polaroid'
  | 'kodak_warm'
  // Party & Night
  | 'party_disco'
  | 'party_strobe_rgb'
  | 'night_vision'
  | 'night_cyber'
  // Vlog & Travel
  | 'vlog_fresh'
  | 'vlog_pastel'
  | 'travel_teal_orange'
  | 'travel_tropical'
  // Anime & Cartoon
  | 'anime_vivid'
  | 'comic_ink'
  // Clone / Multiple
  | 'clone_split_2'
  | 'clone_grid_4'
  | 'clone_mirror_v'
  // Blur
  | 'bg_soft_blur'
  | 'motion_blur_fx'
  | 'spin_blur'
  // Glitch / Distortion
  | 'mosaic'
  | 'chromatic_aberration'
  | 'kaleidoscope'
  | 'rgb_wave'
  // Color & Food
  | 'color_shift'
  | 'food_vivid'
  | 'food_warm_crispy'
  // Screens
  | 'screen_cctv'
  | 'screen_tv_static'
  | 'screen_phone_frame'
  // Fire & Smoke
  | 'fire_flame'
  | 'fire_smoke'
  | 'fire_fog'
  | 'fire_spark'
  // Weather & Particles
  | 'weather_lightning'
  | 'weather_leaves'
  | 'weather_petals'
  | 'weather_butterflies'
  | 'weather_hearts'
  // Dance / Love / Funny / Gaming / Seasonal
  | 'dance_speed_lines'
  | 'love_pink_glow'
  | 'funny_big_stretch'
  | 'gaming_hud_glow'
  | 'seasonal_christmas'
  | 'seasonal_halloween'
  // Body & Photo Effects (honestly marked requiresSegmentation where needed)
  | 'body_glow_outline'
  | 'body_motion_trail'
  | 'photo_oil_paint'
  | 'photo_sketch';

export type VisualFxCategory =
  | 'all'
  | 'trend'
  | 'opening_closing'
  | 'lens'
  | 'light'
  | 'retro'
  | 'film'
  | 'cinema'
  | 'party'
  | 'night'
  | 'vlog'
  | 'travel'
  | 'anime'
  | 'clone'
  | 'blur'
  | 'glitch'
  | 'color'
  | 'food'
  | 'screens'
  | 'fire'
  | 'weather'
  | 'dance'
  | 'love'
  | 'funny'
  | 'gaming'
  | 'seasonal'
  | 'body'
  | 'photo';

export interface VisualFxPresetMeta {
  id: VideoVisualFxPreset;
  labelTr: string;
  labelEn: string;
  tag: string;
  accent: string;
  category: Exclude<VisualFxCategory, 'all'>;
  previewFilter: string;
  /** Optional CSS overlay animation class (e.g. 'morph-fx-anim-disco') */
  overlayClass?: string;
  /** True for Body/Photo effects that require ML person segmentation or AI model */
  requiresSegmentation?: boolean;
  /** Honest note describing preview/export approximation when applicable */
  approximationNote?: string;
}

export interface ClipAnimPresetMeta<T extends string> {
  id: T;
  labelTr: string;
  labelEn: string;
  tag: string;
  accent: string;
  category?: string;
  approximationNote?: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. SHARED ANIMATION EVALUATION RESULT & PARAMETRIC SPECS
// ─────────────────────────────────────────────────────────────────────────────

export interface ClipPathInsetPct {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ParametricAnimEval {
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
  extraBrightness: number;
  glitchSplitPx: number;
  clipPathInset?: ClipPathInsetPct;
  blindSlats?: number; // 0..1
  splitMode?: string;
}

export interface AnimParamSpec {
  family:
    | 'fade'
    | 'zoom'
    | 'slide'
    | 'spin'
    | 'shake'
    | 'flash'
    | 'blur'
    | 'glitch'
    | 'pop'
    | 'bounce'
    | 'roll'
    | 'swing'
    | 'elastic'
    | 'flip'
    | 'stretch'
    | 'wipe'
    | 'blind'
    | 'puzzle'
    | 'vortex'
    | 'wiper'
    | 'rock'
    | 'skew'
    | 'center_reveal'
    | 'rotate_3d'
    | 'split_combo'
    | 'card_cube'
    | 'combo_motion';
  axis?: 'x' | 'y' | 'both';
  dir?: 1 | -1;
  amount?: number;
  freq?: number;
  splitCount?: number;
  splitMode?: string;
  approximationNote?: string;
}

export function createNeutralParametricEval(): ParametricAnimEval {
  return {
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
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. VISUAL FX CATEGORIES & CATALOG (90 entries = 'none' + 89 active)
// ─────────────────────────────────────────────────────────────────────────────

export const CAPCUT_VISUAL_FX_CATEGORIES: {
  id: VisualFxCategory;
  labelTr: string;
  labelEn: string;
}[] = [
  {id: 'all', labelTr: 'Tümü', labelEn: 'All'},
  {id: 'trend', labelTr: 'Trend', labelEn: 'Trending'},
  {id: 'opening_closing', labelTr: 'Açılış/Kapanış', labelEn: 'Opening'},
  {id: 'lens', labelTr: 'Lens', labelEn: 'Lens'},
  {id: 'light', labelTr: 'Işık', labelEn: 'Light'},
  {id: 'retro', labelTr: 'Retro', labelEn: 'Retro'},
  {id: 'film', labelTr: 'Film', labelEn: 'Film'},
  {id: 'cinema', labelTr: 'Sinema', labelEn: 'Cinema'},
  {id: 'party', labelTr: 'Parti', labelEn: 'Party'},
  {id: 'night', labelTr: 'Gece', labelEn: 'Night'},
  {id: 'vlog', labelTr: 'Vlog', labelEn: 'Vlog'},
  {id: 'travel', labelTr: 'Seyahat', labelEn: 'Travel'},
  {id: 'anime', labelTr: 'Anime', labelEn: 'Anime'},
  {id: 'clone', labelTr: 'Klon', labelEn: 'Clone'},
  {id: 'blur', labelTr: 'Bulanıklık', labelEn: 'Blur'},
  {id: 'glitch', labelTr: 'Arıza', labelEn: 'Glitch'},
  {id: 'color', labelTr: 'Renk', labelEn: 'Color'},
  {id: 'food', labelTr: 'Yemek', labelEn: 'Food'},
  {id: 'screens', labelTr: 'Ekranlar', labelEn: 'Screens'},
  {id: 'fire', labelTr: 'Ateş', labelEn: 'Fire'},
  {id: 'weather', labelTr: 'Hava', labelEn: 'Weather'},
  {id: 'dance', labelTr: 'Dans', labelEn: 'Dance'},
  {id: 'love', labelTr: 'Aşk', labelEn: 'Love'},
  {id: 'funny', labelTr: 'Komik', labelEn: 'Funny'},
  {id: 'gaming', labelTr: 'Oyun', labelEn: 'Gaming'},
  {id: 'seasonal', labelTr: 'Mevsimsel', labelEn: 'Seasonal'},
  {id: 'body', labelTr: 'Vücut', labelEn: 'Body'},
  {id: 'photo', labelTr: 'Fotoğraf', labelEn: 'Photo'},
];

export const CAPCUT_VISUAL_FX_CATALOG: VisualFxPresetMeta[] = [
  // ── Legacy v1.3.77 (31 active + none) ──────────────────────────────────────
  {id: 'none', labelTr: 'Efektsiz', labelEn: 'None', tag: 'OFF', accent: '#9A9AA6', category: 'trend', previewFilter: 'none'},
  {id: 'hdr_4k', labelTr: '4K HDR', labelEn: '4K HDR', tag: 'HDR', accent: '#38BDF8', category: 'trend', previewFilter: 'contrast(1.26) saturate(1.36) brightness(1.06)'},
  {id: 'strobe_flash', labelTr: 'Flaş Strobe', labelEn: 'Strobe Flash', tag: 'FLASH', accent: '#FACC15', category: 'light', previewFilter: 'brightness(1.24) contrast(1.22)'},
  {id: 'light_leak', labelTr: 'Işık Sızıntısı', labelEn: 'Light Leak', tag: 'LEAK', accent: '#FB923C', category: 'light', previewFilter: 'brightness(1.08) contrast(1.08) saturate(1.24) sepia(0.14)'},
  {id: 'radial_blur', labelTr: 'Radyal Odak', labelEn: 'Radial Focus', tag: 'FOCUS', accent: '#60A5FA', category: 'blur', previewFilter: 'contrast(1.12) saturate(1.14)'},
  {id: 'gothic_dark', labelTr: 'Gotik Koyu', labelEn: 'Gothic Dark', tag: 'DARK', accent: '#94A3B8', category: 'cinema', previewFilter: 'brightness(0.84) contrast(1.36) saturate(0.55)'},
  {id: 'vintage_film', labelTr: 'Eski Görüntü', labelEn: 'Old Footage', tag: '1988', accent: '#F59E0B', category: 'retro', previewFilter: 'sepia(0.42) contrast(1.18) brightness(0.95) saturate(0.88)'},
  {id: 'vhs', labelTr: 'VHS Retro', labelEn: 'VHS Retro', tag: 'RETRO', accent: '#FB923C', category: 'retro', previewFilter: 'contrast(1.16) saturate(1.28) sepia(0.24) hue-rotate(-8deg)'},
  {id: 'glitch', labelTr: 'Glitch RGB', labelEn: 'RGB Glitch', tag: 'CYBER', accent: '#F43F5E', category: 'glitch', previewFilter: 'contrast(1.26) saturate(1.42)'},
  {id: 'cinema_grain', labelTr: 'Film Greni', labelEn: '35mm Film', tag: '2.39:1', accent: '#E2E8F0', category: 'film', previewFilter: 'contrast(1.12) saturate(0.9) sepia(0.1)'},
  {id: 'neon_glow', labelTr: 'Neon Parıltı', labelEn: 'Neon Glow', tag: 'BLOOM', accent: '#C084FC', category: 'light', previewFilter: 'brightness(1.1) contrast(1.22) saturate(1.65)'},
  {id: 'dreamy', labelTr: 'Rüya / Soft', labelEn: 'Dreamy Soft', tag: 'SOFT', accent: '#38BDF8', category: 'light', previewFilter: 'brightness(1.14) contrast(0.92) saturate(1.18) blur(0.8px)'},
  {id: 'shake', labelTr: 'Sarsıntı', labelEn: 'Cam Shake', tag: 'MOTION', accent: '#FB7185', category: 'trend', previewFilter: 'contrast(1.08)'},
  {id: 'zoom_pulse', labelTr: 'Ritim Zoom', labelEn: 'Beat Pulse', tag: 'PULSE', accent: '#34D399', category: 'trend', previewFilter: 'contrast(1.12) saturate(1.15)'},
  {id: 'fisheye', labelTr: 'Balıkgözü', labelEn: 'Wide Lens', tag: 'LENS', accent: '#60A5FA', category: 'lens', previewFilter: 'contrast(1.14) saturate(1.1)'},
  {id: 'crt', labelTr: 'Eski TV', labelEn: 'Old TV CRT', tag: 'TV', accent: '#2DD4BF', category: 'screens', previewFilter: 'contrast(1.2) saturate(1.15) brightness(0.96)'},
  {id: 'duotone', labelTr: 'Duotone', labelEn: 'Duotone', tag: 'STYLE', accent: '#F43F5E', category: 'color', previewFilter: 'grayscale(0.75) contrast(1.32) brightness(1.04)'},
  {id: 'mirror', labelTr: 'Ayna / Split', labelEn: 'Mirror', tag: 'SYMM', accent: '#A78BFA', category: 'clone', previewFilter: 'contrast(1.06) saturate(1.08)'},
  {id: 'bw', labelTr: 'Siyah Beyaz', labelEn: 'Black & White', tag: 'B&W', accent: '#E5E7EB', category: 'cinema', previewFilter: 'grayscale(1) contrast(1.12)'},
  {id: 'sepia', labelTr: 'Sepya', labelEn: 'Sepia', tag: 'SEPIA', accent: '#D97706', category: 'retro', previewFilter: 'sepia(0.85) contrast(1.06) brightness(0.96)'},
  {id: 'invert', labelTr: 'Negatif', labelEn: 'Invert', tag: 'NEG', accent: '#FACC15', category: 'glitch', previewFilter: 'invert(0.75)'},
  {id: 'warm_glow', labelTr: 'Sıcak Parıltı', labelEn: 'Warm Glow', tag: 'WARM', accent: '#FB923C', category: 'light', previewFilter: 'brightness(1.08) saturate(1.35) sepia(0.18) contrast(1.08)'},
  {id: 'cool_mint', labelTr: 'Soğuk Mint', labelEn: 'Cool Mint', tag: 'COOL', accent: '#2DD4BF', category: 'color', previewFilter: 'saturate(1.3) hue-rotate(-12deg) contrast(1.1)'},
  {id: 'sunset', labelTr: 'Gün Batımı', labelEn: 'Sunset', tag: 'SUNSET', accent: '#F97316', category: 'retro', previewFilter: 'sepia(0.35) hue-rotate(-18deg) saturate(1.4) contrast(1.12)'},
  {id: 'sparkle', labelTr: 'Işıltı', labelEn: 'Sparkle', tag: 'SPARK', accent: '#FDE68A', category: 'light', previewFilter: 'brightness(1.14) contrast(1.12) saturate(1.1)'},
  {id: 'pixelate', labelTr: 'Piksel', labelEn: 'Pixelate', tag: '8-BIT', accent: '#34D399', category: 'glitch', previewFilter: 'contrast(1.05)'},
  {id: 'rain', labelTr: 'Yağmur', labelEn: 'Rain', tag: 'RAIN', accent: '#60A5FA', category: 'weather', previewFilter: 'brightness(0.94) saturate(0.82) contrast(1.06)'},
  {id: 'snow', labelTr: 'Kar', labelEn: 'Snow', tag: 'SNOW', accent: '#E0F2FE', category: 'weather', previewFilter: 'brightness(1.12) saturate(0.9) contrast(1.04)'},
  {id: 'fire_glow', labelTr: 'Ateş Parıltısı', labelEn: 'Fire Glow', tag: 'FIRE', accent: '#F97316', category: 'fire', previewFilter: 'saturate(1.5) sepia(0.3) hue-rotate(-10deg) brightness(1.05) contrast(1.12)'},
  {id: 'bokeh', labelTr: 'Bokeh Işıkları', labelEn: 'Bokeh', tag: 'BOKEH', accent: '#FACC15', category: 'lens', previewFilter: 'brightness(1.1) contrast(1.1) saturate(1.15)'},
  {id: 'vignette', labelTr: 'Vinyet', labelEn: 'Vignette', tag: 'VIG', accent: '#94A3B8', category: 'cinema', previewFilter: 'contrast(1.06)'},
  {id: 'sharpen', labelTr: 'Keskinleştir', labelEn: 'Sharpen', tag: 'SHARP', accent: '#38BDF8', category: 'trend', previewFilter: 'contrast(1.08)'},

  // ── Pack06 Opening & Closing ───────────────────────────────────────────────
  {id: 'open_fade_bars', labelTr: 'Açılış Şeritleri', labelEn: 'Opening Bars', tag: 'OPEN', accent: '#A855F7', category: 'opening_closing', previewFilter: 'contrast(1.08) brightness(0.96)'},
  {id: 'open_cinema_bars', labelTr: 'Sinema Barı', labelEn: 'Cinema Bars', tag: '2.35', accent: '#E2E8F0', category: 'opening_closing', previewFilter: 'contrast(1.12) saturate(0.96)'},
  {id: 'open_iris', labelTr: 'İris Açılış', labelEn: 'Iris Open', tag: 'IRIS', accent: '#C084FC', category: 'opening_closing', previewFilter: 'contrast(1.06)'},
  {id: 'close_curtain', labelTr: 'Perde Kapanış', labelEn: 'Curtain Close', tag: 'CLOSE', accent: '#FB7185', category: 'opening_closing', previewFilter: 'brightness(0.92) contrast(1.1)'},

  // ── Pack06 Lens ────────────────────────────────────────────────────────────
  {id: 'lens_flare', labelTr: 'Lens Parlaması', labelEn: 'Lens Flare', tag: 'FLARE', accent: '#FDE047', category: 'lens', previewFilter: 'brightness(1.12) contrast(1.06) saturate(1.22)'},
  {id: 'tilt_shift', labelTr: 'Tilt-Shift', labelEn: 'Tilt-Shift', tag: 'MINI', accent: '#38BDF8', category: 'lens', previewFilter: 'saturate(1.28) contrast(1.14)', approximationNote: 'Preview uses band gradient mask; export uses masked boxblur'},
  {id: 'zoom_burst', labelTr: 'Zoom Patlaması', labelEn: 'Zoom Burst', tag: 'BURST', accent: '#F43F5E', category: 'lens', previewFilter: 'contrast(1.18) saturate(1.18)'},
  {id: 'anamorphic', labelTr: 'Anamorfik', labelEn: 'Anamorphic', tag: 'SCOPE', accent: '#60A5FA', category: 'lens', previewFilter: 'contrast(1.16) saturate(1.12) hue-rotate(-6deg)'},

  // ── Pack06 Light ───────────────────────────────────────────────────────────
  {id: 'star_sparkle', labelTr: 'Yıldız Işıltısı', labelEn: 'Star Sparkle', tag: 'STAR', accent: '#FDE68A', category: 'light', previewFilter: 'brightness(1.14) contrast(1.1) saturate(1.18)'},
  {id: 'prism_light', labelTr: 'Prizma Işığı', labelEn: 'Prism Light', tag: 'PRISM', accent: '#A78BFA', category: 'light', previewFilter: 'saturate(1.38) contrast(1.12) hue-rotate(8deg)'},
  {id: 'golden_hour', labelTr: 'Altın Saat', labelEn: 'Golden Hour', tag: 'GOLD', accent: '#F59E0B', category: 'light', previewFilter: 'sepia(0.28) saturate(1.36) brightness(1.07) contrast(1.06)'},

  // ── Pack06 Retro & Film ────────────────────────────────────────────────────
  {id: 'retro_8mm', labelTr: '8mm Kamera', labelEn: '8mm Retro', tag: '8MM', accent: '#D97706', category: 'retro', previewFilter: 'sepia(0.48) contrast(1.22) brightness(0.94) saturate(0.84)'},
  {id: 'film_noir', labelTr: 'Film Noir', labelEn: 'Film Noir', tag: 'NOIR', accent: '#CBD5E1', category: 'film', previewFilter: 'grayscale(1) contrast(1.42) brightness(0.92)'},
  {id: 'polaroid', labelTr: 'Polaroid', labelEn: 'Polaroid', tag: 'INST', accent: '#FDE68A', category: 'film', previewFilter: 'sepia(0.22) contrast(1.08) brightness(1.06) saturate(1.12)'},
  {id: 'kodak_warm', labelTr: 'Kodak Sıcak', labelEn: 'Kodak Warm', tag: 'FILM', accent: '#FB923C', category: 'film', previewFilter: 'sepia(0.18) contrast(1.14) saturate(1.22) brightness(1.03)'},

  // ── Pack06 Party & Night ───────────────────────────────────────────────────
  {id: 'party_disco', labelTr: 'Disko Işıkları', labelEn: 'Disco Lights', tag: 'DISCO', accent: '#E879F9', category: 'party', previewFilter: 'saturate(1.48) contrast(1.18)', overlayClass: 'morph-fx-anim-disco'},
  {id: 'party_strobe_rgb', labelTr: 'RGB Parti Flaş', labelEn: 'RGB Strobe', tag: 'CLUB', accent: '#F43F5E', category: 'party', previewFilter: 'contrast(1.26) saturate(1.52)', overlayClass: 'morph-fx-anim-disco'},
  {id: 'night_vision', labelTr: 'Gece Görüşü', labelEn: 'Night Vision', tag: 'NVG', accent: '#22C55E', category: 'night', previewFilter: 'sepia(0.6) hue-rotate(70deg) saturate(2.1) contrast(1.24) brightness(0.96)'},
  {id: 'night_cyber', labelTr: 'Siber Gece', labelEn: 'Cyber Night', tag: 'CYBER', accent: '#A855F7', category: 'night', previewFilter: 'brightness(0.92) contrast(1.28) saturate(1.55) hue-rotate(-16deg)'},

  // ── Pack06 Vlog & Travel ───────────────────────────────────────────────────
  {id: 'vlog_fresh', labelTr: 'Vlog Ferah', labelEn: 'Fresh Vlog', tag: 'VLOG', accent: '#34D399', category: 'vlog', previewFilter: 'brightness(1.07) contrast(1.06) saturate(1.2)'},
  {id: 'vlog_pastel', labelTr: 'Pastel Günlük', labelEn: 'Pastel Vlog', tag: 'SOFT', accent: '#F9A8D4', category: 'vlog', previewFilter: 'brightness(1.1) contrast(0.94) saturate(1.16) sepia(0.08)'},
  {id: 'travel_teal_orange', labelTr: 'Turkuaz Turuncu', labelEn: 'Teal & Orange', tag: 'LUT', accent: '#06B6D4', category: 'travel', previewFilter: 'contrast(1.18) saturate(1.34) sepia(0.14) hue-rotate(-8deg)'},
  {id: 'travel_tropical', labelTr: 'Tropikal', labelEn: 'Tropical', tag: 'TRIP', accent: '#2DD4BF', category: 'travel', previewFilter: 'brightness(1.06) contrast(1.1) saturate(1.42) hue-rotate(-6deg)'},

  // ── Pack06 Anime & Cartoon ─────────────────────────────────────────────────
  {id: 'anime_vivid', labelTr: 'Anime Canlı', labelEn: 'Anime Vivid', tag: 'ANIME', accent: '#F472B6', category: 'anime', previewFilter: 'contrast(1.24) saturate(1.65) brightness(1.06)'},
  {id: 'comic_ink', labelTr: 'Çizgi Roman', labelEn: 'Comic Ink', tag: 'COMIC', accent: '#FACC15', category: 'anime', previewFilter: 'contrast(1.48) saturate(1.32) brightness(1.04)'},

  // ── Pack06 Clone / Multiple ────────────────────────────────────────────────
  {id: 'clone_split_2', labelTr: '2li Bölünmüş', labelEn: '2-Split Clone', tag: '2X', accent: '#A78BFA', category: 'clone', previewFilter: 'contrast(1.06) saturate(1.08)'},
  {id: 'clone_grid_4', labelTr: '4lü Izgara', labelEn: '4-Grid Clone', tag: '4X', accent: '#818CF8', category: 'clone', previewFilter: 'contrast(1.08) saturate(1.1)'},
  {id: 'clone_mirror_v', labelTr: 'Dikey Ayna', labelEn: 'Vertical Mirror', tag: 'MIR-V', accent: '#C084FC', category: 'clone', previewFilter: 'contrast(1.06) saturate(1.08)'},

  // ── Pack06 Blur ────────────────────────────────────────────────────────────
  {id: 'bg_soft_blur', labelTr: 'Yumuşak Bulanık', labelEn: 'Soft Blur', tag: 'BLUR', accent: '#93C5FD', category: 'blur', previewFilter: 'blur(3px) brightness(1.03)'},
  {id: 'motion_blur_fx', labelTr: 'Hareket Bulanık', labelEn: 'Motion Blur', tag: 'MBLUR', accent: '#60A5FA', category: 'blur', previewFilter: 'blur(1.8px) contrast(1.06)'},
  {id: 'spin_blur', labelTr: 'Dönüş Bulanık', labelEn: 'Spin Blur', tag: 'SPIN', accent: '#818CF8', category: 'blur', previewFilter: 'blur(2.2px) contrast(1.08)'},

  // ── Pack06 Glitch / Distortion ─────────────────────────────────────────────
  {id: 'mosaic', labelTr: 'Mozaik', labelEn: 'Mosaic', tag: 'MOSAIC', accent: '#34D399', category: 'glitch', previewFilter: 'contrast(1.08)'},
  {id: 'chromatic_aberration', labelTr: 'Kromatik Sapma', labelEn: 'Chromatic RGB', tag: 'RGB', accent: '#F43F5E', category: 'glitch', previewFilter: 'contrast(1.18) saturate(1.36)'},
  {id: 'kaleidoscope', labelTr: 'Kaleydoskop', labelEn: 'Kaleidoscope', tag: 'KALEID', accent: '#E879F9', category: 'glitch', previewFilter: 'saturate(1.35) contrast(1.14)', approximationNote: 'Export uses mirrored quad approximation if kaleidoscope filter unavailable'},
  {id: 'rgb_wave', labelTr: 'RGB Dalga', labelEn: 'RGB Wave', tag: 'WAVE', accent: '#FB7185', category: 'glitch', previewFilter: 'contrast(1.2) saturate(1.45) hue-rotate(14deg)'},

  // ── Pack06 Color & Food ────────────────────────────────────────────────────
  {id: 'color_shift', labelTr: 'Renk Kayması', labelEn: 'Color Shift', tag: 'HUE', accent: '#C084FC', category: 'color', previewFilter: 'hue-rotate(42deg) saturate(1.35) contrast(1.08)'},
  {id: 'food_vivid', labelTr: 'Yemek Canlı', labelEn: 'Food Vivid', tag: 'FOOD', accent: '#FB923C', category: 'food', previewFilter: 'saturate(1.46) contrast(1.14) brightness(1.06) sepia(0.1)'},
  {id: 'food_warm_crispy', labelTr: 'Sıcak Lezzet', labelEn: 'Warm Tasty', tag: 'TASTY', accent: '#F59E0B', category: 'food', previewFilter: 'sepia(0.18) saturate(1.4) contrast(1.16) brightness(1.05)'},

  // ── Pack06 Screens ─────────────────────────────────────────────────────────
  {id: 'screen_cctv', labelTr: 'CCTV Kamera', labelEn: 'CCTV Cam', tag: 'CCTV', accent: '#22C55E', category: 'screens', previewFilter: 'grayscale(0.65) contrast(1.28) brightness(0.95)', overlayClass: 'morph-fx-anim-cctv'},
  {id: 'screen_tv_static', labelTr: 'TV Karıncalanma', labelEn: 'TV Static', tag: 'STATIC', accent: '#94A3B8', category: 'screens', previewFilter: 'grayscale(0.45) contrast(1.3) brightness(0.96)', overlayClass: 'morph-fx-anim-tvstatic'},
  {id: 'screen_phone_frame', labelTr: 'Telefon Çerçeve', labelEn: 'Phone Frame', tag: 'REC', accent: '#38BDF8', category: 'screens', previewFilter: 'contrast(1.08) saturate(1.08)'},

  // ── Pack06 Fire & Smoke ────────────────────────────────────────────────────
  {id: 'fire_flame', labelTr: 'Alev', labelEn: 'Flame', tag: 'FLAME', accent: '#F97316', category: 'fire', previewFilter: 'saturate(1.55) sepia(0.28) hue-rotate(-12deg) contrast(1.16)'},
  {id: 'fire_smoke', labelTr: 'Duman', labelEn: 'Smoke', tag: 'SMOKE', accent: '#94A3B8', category: 'fire', previewFilter: 'brightness(0.96) contrast(0.94) saturate(0.84)', overlayClass: 'morph-fx-anim-smoke'},
  {id: 'fire_fog', labelTr: 'Sis', labelEn: 'Fog', tag: 'FOG', accent: '#CBD5E1', category: 'fire', previewFilter: 'brightness(1.08) contrast(0.88) saturate(0.82)', overlayClass: 'morph-fx-anim-smoke'},
  {id: 'fire_spark', labelTr: 'Kıvılcım', labelEn: 'Sparks', tag: 'SPARK', accent: '#FACC15', category: 'fire', previewFilter: 'contrast(1.16) saturate(1.32) brightness(1.06)'},

  // ── Pack06 Weather & Particles ─────────────────────────────────────────────
  {id: 'weather_lightning', labelTr: 'Şimşek', labelEn: 'Lightning', tag: 'BOLT', accent: '#38BDF8', category: 'weather', previewFilter: 'contrast(1.24) brightness(1.08) saturate(0.9)', overlayClass: 'morph-fx-anim-lightning'},
  {id: 'weather_leaves', labelTr: 'Sonbahar Yaprak', labelEn: 'Falling Leaves', tag: 'LEAF', accent: '#F59E0B', category: 'weather', previewFilter: 'sepia(0.22) saturate(1.22) contrast(1.06)', overlayClass: 'morph-fx-anim-leaves'},
  {id: 'weather_petals', labelTr: 'Çiçek Yaprakları', labelEn: 'Petals', tag: 'PETAL', accent: '#F9A8D4', category: 'weather', previewFilter: 'brightness(1.06) saturate(1.18)', overlayClass: 'morph-fx-anim-petals'},
  {id: 'weather_butterflies', labelTr: 'Kelebekler', labelEn: 'Butterflies', tag: 'FLY', accent: '#C084FC', category: 'weather', previewFilter: 'brightness(1.05) saturate(1.22)', overlayClass: 'morph-fx-anim-petals'},
  {id: 'weather_hearts', labelTr: 'Uçuşan Kalpler', labelEn: 'Floating Hearts', tag: 'HEART', accent: '#FB7185', category: 'weather', previewFilter: 'brightness(1.05) saturate(1.24)', overlayClass: 'morph-fx-anim-hearts'},

  // ── Pack06 Dance / Love / Funny / Gaming / Seasonal ────────────────────────
  {id: 'dance_speed_lines', labelTr: 'Hız Çizgileri', labelEn: 'Speed Lines', tag: 'SPEED', accent: '#F43F5E', category: 'dance', previewFilter: 'contrast(1.18) saturate(1.26)', overlayClass: 'morph-fx-anim-speedlines'},
  {id: 'love_pink_glow', labelTr: 'Pembe Aşk', labelEn: 'Love Glow', tag: 'LOVE', accent: '#F472B6', category: 'love', previewFilter: 'brightness(1.08) saturate(1.32) hue-rotate(-10deg) sepia(0.12)', overlayClass: 'morph-fx-anim-hearts'},
  {id: 'funny_big_stretch', labelTr: 'Komik Esneme', labelEn: 'Funny Stretch', tag: 'FUN', accent: '#FACC15', category: 'funny', previewFilter: 'contrast(1.1) saturate(1.22)'},
  {id: 'gaming_hud_glow', labelTr: 'Oyun HUD', labelEn: 'Gaming HUD', tag: 'GAME', accent: '#22D3EE', category: 'gaming', previewFilter: 'contrast(1.24) saturate(1.48) brightness(1.04)'},
  {id: 'seasonal_christmas', labelTr: 'Yılbaşı Işığı', labelEn: 'Christmas', tag: 'XMAS', accent: '#EF4444', category: 'seasonal', previewFilter: 'contrast(1.12) saturate(1.28) brightness(1.06)'},
  {id: 'seasonal_halloween', labelTr: 'Cadılar Bayramı', labelEn: 'Halloween', tag: 'SPOOK', accent: '#F97316', category: 'seasonal', previewFilter: 'brightness(0.88) contrast(1.34) sepia(0.28) hue-rotate(-14deg)'},

  // ── Pack06 Body & Photo Effects (honest segmentation disclosure) ───────────
  {
    id: 'body_glow_outline',
    labelTr: 'Vücut Neon Hat',
    labelEn: 'Body Neon Outline',
    tag: 'BODY',
    accent: '#A855F7',
    category: 'body',
    previewFilter: 'contrast(1.22) saturate(1.48) brightness(1.06)',
    requiresSegmentation: true,
    approximationNote: 'Requires person segmentation for true silhouette outline; applies edge-glow approximation when unavailable.',
  },
  {
    id: 'body_motion_trail',
    labelTr: 'Hareket İzi',
    labelEn: 'Motion Trail',
    tag: 'TRAIL',
    accent: '#C084FC',
    category: 'body',
    previewFilter: 'contrast(1.12) saturate(1.2)',
    requiresSegmentation: true,
    approximationNote: 'Requires person segmentation for subject-only ghost trail; falls back to full-frame trail approximation.',
  },
  {
    id: 'photo_oil_paint',
    labelTr: 'Yağlı Boya',
    labelEn: 'Oil Painting',
    tag: 'ART',
    accent: '#F59E0B',
    category: 'photo',
    previewFilter: 'contrast(1.28) saturate(1.52) blur(0.6px)',
    requiresSegmentation: false,
    approximationNote: 'Stylized color/contrast approximation (no on-device AI diffusion model).',
  },
  {
    id: 'photo_sketch',
    labelTr: 'Kara Kalem',
    labelEn: 'Pencil Sketch',
    tag: 'DRAW',
    accent: '#E2E8F0',
    category: 'photo',
    previewFilter: 'grayscale(1) contrast(1.75) brightness(1.12)',
    requiresSegmentation: false,
    approximationNote: 'High-contrast monochrome edge approximation.',
  },
];

const VISUAL_FX_META_MAP = new Map<VideoVisualFxPreset, VisualFxPresetMeta>(
  CAPCUT_VISUAL_FX_CATALOG.map((m) => [m.id, m])
);

export function getVisualFxMeta(fx: VideoVisualFxPreset | undefined): VisualFxPresetMeta | undefined {
  if (!fx) return undefined;
  return VISUAL_FX_META_MAP.get(fx);
}

/**
 * Computes intensity-scaled CSS filter string for any of the 90 Visual FX presets.
 * Preserves exact v1.3.77 formulas for the original 31 presets.
 */
export function buildVisualFxCssFilterFromCatalog(
  fx: VideoVisualFxPreset | undefined,
  intensity = 75
): string {
  if (!fx || fx === 'none') return '';
  const k = Math.max(0.1, Math.min(1, intensity / 100));
  switch (fx) {
    // Legacy v1.3.77 exact formulas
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

    // Pack06 new presets
    case 'open_fade_bars':
    case 'open_cinema_bars':
    case 'open_iris':
      return `contrast(${(1 + 0.1 * k).toFixed(2)})`;
    case 'close_curtain':
      return `brightness(${(1 - 0.08 * k).toFixed(2)}) contrast(${(1 + 0.1 * k).toFixed(2)})`;
    case 'lens_flare':
      return `brightness(${(1 + 0.14 * k).toFixed(2)}) contrast(${(1 + 0.08 * k).toFixed(2)}) saturate(${(1 + 0.24 * k).toFixed(2)})`;
    case 'tilt_shift':
      return `saturate(${(1 + 0.3 * k).toFixed(2)}) contrast(${(1 + 0.16 * k).toFixed(2)})`;
    case 'zoom_burst':
      return `contrast(${(1 + 0.2 * k).toFixed(2)}) saturate(${(1 + 0.2 * k).toFixed(2)})`;
    case 'anamorphic':
      return `contrast(${(1 + 0.18 * k).toFixed(2)}) saturate(${(1 + 0.14 * k).toFixed(2)}) hue-rotate(${(-6 * k).toFixed(1)}deg)`;
    case 'star_sparkle':
      return `brightness(${(1 + 0.15 * k).toFixed(2)}) contrast(${(1 + 0.12 * k).toFixed(2)}) saturate(${(1 + 0.2 * k).toFixed(2)})`;
    case 'prism_light':
      return `saturate(${(1 + 0.42 * k).toFixed(2)}) contrast(${(1 + 0.14 * k).toFixed(2)}) hue-rotate(${(10 * k).toFixed(1)}deg)`;
    case 'golden_hour':
      return `sepia(${(0.3 * k).toFixed(2)}) saturate(${(1 + 0.4 * k).toFixed(2)}) brightness(${(1 + 0.08 * k).toFixed(2)}) contrast(${(1 + 0.08 * k).toFixed(2)})`;
    case 'retro_8mm':
      return `sepia(${(0.5 * k).toFixed(2)}) contrast(${(1 + 0.24 * k).toFixed(2)}) brightness(${(1 - 0.07 * k).toFixed(2)}) saturate(${(1 - 0.18 * k).toFixed(2)})`;
    case 'film_noir':
      return `grayscale(${k.toFixed(2)}) contrast(${(1 + 0.48 * k).toFixed(2)}) brightness(${(1 - 0.08 * k).toFixed(2)})`;
    case 'polaroid':
      return `sepia(${(0.24 * k).toFixed(2)}) contrast(${(1 + 0.1 * k).toFixed(2)}) brightness(${(1 + 0.06 * k).toFixed(2)}) saturate(${(1 + 0.14 * k).toFixed(2)})`;
    case 'kodak_warm':
      return `sepia(${(0.2 * k).toFixed(2)}) contrast(${(1 + 0.16 * k).toFixed(2)}) saturate(${(1 + 0.24 * k).toFixed(2)}) brightness(${(1 + 0.04 * k).toFixed(2)})`;
    case 'party_disco':
    case 'party_strobe_rgb':
      return `saturate(${(1 + 0.55 * k).toFixed(2)}) contrast(${(1 + 0.22 * k).toFixed(2)})`;
    case 'night_vision':
      return `sepia(${(0.62 * k).toFixed(2)}) hue-rotate(${(70 * k).toFixed(1)}deg) saturate(${(1 + 1.15 * k).toFixed(2)}) contrast(${(1 + 0.26 * k).toFixed(2)}) brightness(${(1 - 0.05 * k).toFixed(2)})`;
    case 'night_cyber':
      return `brightness(${(1 - 0.09 * k).toFixed(2)}) contrast(${(1 + 0.3 * k).toFixed(2)}) saturate(${(1 + 0.6 * k).toFixed(2)}) hue-rotate(${(-18 * k).toFixed(1)}deg)`;
    case 'vlog_fresh':
      return `brightness(${(1 + 0.08 * k).toFixed(2)}) contrast(${(1 + 0.07 * k).toFixed(2)}) saturate(${(1 + 0.22 * k).toFixed(2)})`;
    case 'vlog_pastel':
      return `brightness(${(1 + 0.11 * k).toFixed(2)}) contrast(${(1 - 0.07 * k).toFixed(2)}) saturate(${(1 + 0.18 * k).toFixed(2)}) sepia(${(0.09 * k).toFixed(2)})`;
    case 'travel_teal_orange':
      return `contrast(${(1 + 0.2 * k).toFixed(2)}) saturate(${(1 + 0.38 * k).toFixed(2)}) sepia(${(0.15 * k).toFixed(2)}) hue-rotate(${(-9 * k).toFixed(1)}deg)`;
    case 'travel_tropical':
      return `brightness(${(1 + 0.07 * k).toFixed(2)}) contrast(${(1 + 0.12 * k).toFixed(2)}) saturate(${(1 + 0.46 * k).toFixed(2)}) hue-rotate(${(-6 * k).toFixed(1)}deg)`;
    case 'anime_vivid':
      return `contrast(${(1 + 0.26 * k).toFixed(2)}) saturate(${(1 + 0.7 * k).toFixed(2)}) brightness(${(1 + 0.06 * k).toFixed(2)})`;
    case 'comic_ink':
      return `contrast(${(1 + 0.52 * k).toFixed(2)}) saturate(${(1 + 0.36 * k).toFixed(2)}) brightness(${(1 + 0.04 * k).toFixed(2)})`;
    case 'clone_split_2':
    case 'clone_grid_4':
    case 'clone_mirror_v':
      return `contrast(${(1 + 0.08 * k).toFixed(2)}) saturate(${(1 + 0.1 * k).toFixed(2)})`;
    case 'bg_soft_blur':
      return `blur(${(4.5 * k).toFixed(2)}px) brightness(${(1 + 0.04 * k).toFixed(2)})`;
    case 'motion_blur_fx':
      return `blur(${(2.4 * k).toFixed(2)}px) contrast(${(1 + 0.08 * k).toFixed(2)})`;
    case 'spin_blur':
      return `blur(${(3.0 * k).toFixed(2)}px) contrast(${(1 + 0.1 * k).toFixed(2)})`;
    case 'mosaic':
      return `contrast(${(1 + 0.08 * k).toFixed(2)})`;
    case 'chromatic_aberration':
      return `contrast(${(1 + 0.2 * k).toFixed(2)}) saturate(${(1 + 0.4 * k).toFixed(2)})`;
    case 'kaleidoscope':
      return `saturate(${(1 + 0.38 * k).toFixed(2)}) contrast(${(1 + 0.16 * k).toFixed(2)})`;
    case 'rgb_wave':
      return `contrast(${(1 + 0.22 * k).toFixed(2)}) saturate(${(1 + 0.5 * k).toFixed(2)}) hue-rotate(${(16 * k).toFixed(1)}deg)`;
    case 'color_shift':
      return `hue-rotate(${(48 * k).toFixed(1)}deg) saturate(${(1 + 0.38 * k).toFixed(2)}) contrast(${(1 + 0.1 * k).toFixed(2)})`;
    case 'food_vivid':
      return `saturate(${(1 + 0.5 * k).toFixed(2)}) contrast(${(1 + 0.16 * k).toFixed(2)}) brightness(${(1 + 0.07 * k).toFixed(2)}) sepia(${(0.1 * k).toFixed(2)})`;
    case 'food_warm_crispy':
      return `sepia(${(0.2 * k).toFixed(2)}) saturate(${(1 + 0.44 * k).toFixed(2)}) contrast(${(1 + 0.18 * k).toFixed(2)}) brightness(${(1 + 0.06 * k).toFixed(2)})`;
    case 'screen_cctv':
      return `grayscale(${(0.7 * k).toFixed(2)}) contrast(${(1 + 0.3 * k).toFixed(2)}) brightness(${(1 - 0.06 * k).toFixed(2)})`;
    case 'screen_tv_static':
      return `grayscale(${(0.5 * k).toFixed(2)}) contrast(${(1 + 0.34 * k).toFixed(2)}) brightness(${(1 - 0.05 * k).toFixed(2)})`;
    case 'screen_phone_frame':
      return `contrast(${(1 + 0.08 * k).toFixed(2)}) saturate(${(1 + 0.08 * k).toFixed(2)})`;
    case 'fire_flame':
      return `saturate(${(1 + 0.6 * k).toFixed(2)}) sepia(${(0.32 * k).toFixed(2)}) hue-rotate(${(-14 * k).toFixed(1)}deg) contrast(${(1 + 0.18 * k).toFixed(2)})`;
    case 'fire_smoke':
      return `brightness(${(1 - 0.05 * k).toFixed(2)}) contrast(${(1 - 0.08 * k).toFixed(2)}) saturate(${(1 - 0.18 * k).toFixed(2)})`;
    case 'fire_fog':
      return `brightness(${(1 + 0.1 * k).toFixed(2)}) contrast(${(1 - 0.14 * k).toFixed(2)}) saturate(${(1 - 0.2 * k).toFixed(2)})`;
    case 'fire_spark':
      return `contrast(${(1 + 0.18 * k).toFixed(2)}) saturate(${(1 + 0.36 * k).toFixed(2)}) brightness(${(1 + 0.07 * k).toFixed(2)})`;
    case 'weather_lightning':
      return `contrast(${(1 + 0.26 * k).toFixed(2)}) brightness(${(1 + 0.1 * k).toFixed(2)}) saturate(${(1 - 0.12 * k).toFixed(2)})`;
    case 'weather_leaves':
      return `sepia(${(0.24 * k).toFixed(2)}) saturate(${(1 + 0.24 * k).toFixed(2)}) contrast(${(1 + 0.07 * k).toFixed(2)})`;
    case 'weather_petals':
    case 'weather_butterflies':
    case 'weather_hearts':
      return `brightness(${(1 + 0.06 * k).toFixed(2)}) saturate(${(1 + 0.22 * k).toFixed(2)})`;
    case 'dance_speed_lines':
      return `contrast(${(1 + 0.2 * k).toFixed(2)}) saturate(${(1 + 0.28 * k).toFixed(2)})`;
    case 'love_pink_glow':
      return `brightness(${(1 + 0.09 * k).toFixed(2)}) saturate(${(1 + 0.35 * k).toFixed(2)}) hue-rotate(${(-12 * k).toFixed(1)}deg) sepia(${(0.14 * k).toFixed(2)})`;
    case 'funny_big_stretch':
      return `contrast(${(1 + 0.12 * k).toFixed(2)}) saturate(${(1 + 0.24 * k).toFixed(2)})`;
    case 'gaming_hud_glow':
      return `contrast(${(1 + 0.26 * k).toFixed(2)}) saturate(${(1 + 0.52 * k).toFixed(2)}) brightness(${(1 + 0.05 * k).toFixed(2)})`;
    case 'seasonal_christmas':
      return `contrast(${(1 + 0.14 * k).toFixed(2)}) saturate(${(1 + 0.3 * k).toFixed(2)}) brightness(${(1 + 0.07 * k).toFixed(2)})`;
    case 'seasonal_halloween':
      return `brightness(${(1 - 0.14 * k).toFixed(2)}) contrast(${(1 + 0.38 * k).toFixed(2)}) sepia(${(0.32 * k).toFixed(2)}) hue-rotate(${(-16 * k).toFixed(1)}deg)`;
    case 'body_glow_outline':
      return `contrast(${(1 + 0.24 * k).toFixed(2)}) saturate(${(1 + 0.52 * k).toFixed(2)}) brightness(${(1 + 0.07 * k).toFixed(2)})`;
    case 'body_motion_trail':
      return `contrast(${(1 + 0.14 * k).toFixed(2)}) saturate(${(1 + 0.22 * k).toFixed(2)})`;
    case 'photo_oil_paint':
      return `contrast(${(1 + 0.32 * k).toFixed(2)}) saturate(${(1 + 0.58 * k).toFixed(2)}) blur(${(0.8 * k).toFixed(2)}px)`;
    case 'photo_sketch':
      return `grayscale(${k.toFixed(2)}) contrast(${(1 + 0.85 * k).toFixed(2)}) brightness(${(1 + 0.14 * k).toFixed(2)})`;
    default:
      return '';
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. CLIP ANIMATION METADATA CATALOGS (In: 56+, Out: 55+, Combo: 53+)
// ─────────────────────────────────────────────────────────────────────────────

export const CAPCUT_ANIM_IN_CATALOG: ClipAnimPresetMeta<ClipAnimInPreset>[] = [
  // Legacy v1.3.77 (22 active + none)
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
  // Pack06 Parametric CapCut In Extensions (+34)
  {id: 'mini_zoom_in', labelTr: 'Mini Zoom', labelEn: 'Mini Zoom', tag: 'MINI', accent: '#38BDF8'},
  {id: 'mega_zoom_in', labelTr: 'Mega Zoom', labelEn: 'Mega Zoom', tag: 'MEGA', accent: '#0EA5E9'},
  {id: 'flip_in_x', labelTr: 'Yatay Çevir', labelEn: 'Flip X In', tag: 'FLIP-X', accent: '#A855F7'},
  {id: 'flip_in_y', labelTr: 'Dikey Çevir', labelEn: 'Flip Y In', tag: 'FLIP-Y', accent: '#C084FC'},
  {id: 'stretch_in_h', labelTr: 'Yatay Esnet', labelEn: 'Stretch H In', tag: 'STR-H', accent: '#F472B6'},
  {id: 'stretch_in_v', labelTr: 'Dikey Esnet', labelEn: 'Stretch V In', tag: 'STR-V', accent: '#FB7185'},
  {id: 'elastic_in_h', labelTr: 'Yatay Elastik', labelEn: 'Elastic H In', tag: 'EL-H', accent: '#E879F9'},
  {id: 'elastic_in_v', labelTr: 'Dikey Elastik', labelEn: 'Elastic V In', tag: 'EL-V', accent: '#D946EF'},
  {id: 'wipe_left_in', labelTr: 'Sola Silme', labelEn: 'Wipe Left', tag: 'WIPE', accent: '#34D399'},
  {id: 'wipe_right_in', labelTr: 'Sağa Silme', labelEn: 'Wipe Right', tag: 'WIPE', accent: '#2DD4BF'},
  {id: 'wipe_up_in', labelTr: 'Yukarı Silme', labelEn: 'Wipe Up', tag: 'WIPE', accent: '#60A5FA'},
  {id: 'wipe_down_in', labelTr: 'Aşağı Silme', labelEn: 'Wipe Down', tag: 'WIPE', accent: '#818CF8'},
  {id: 'blind_h_in', labelTr: 'Yatay Panjur', labelEn: 'Blind H In', tag: 'BLIND', accent: '#F59E0B'},
  {id: 'blind_v_in', labelTr: 'Dikey Panjur', labelEn: 'Blind V In', tag: 'BLIND', accent: '#FBBF24'},
  {id: 'puzzle_in', labelTr: 'Yapboz Giriş', labelEn: 'Puzzle In', tag: 'PUZL', accent: '#A78BFA'},
  {id: 'vortex_in', labelTr: 'Girdap Giriş', labelEn: 'Vortex In', tag: 'VORTEX', accent: '#F43F5E'},
  {id: 'wiper_in', labelTr: 'Silecek Giriş', labelEn: 'Wiper In', tag: 'WIPER', accent: '#38BDF8'},
  {id: 'rock_left_in', labelTr: 'Sola Salla', labelEn: 'Rock Left In', tag: 'ROCK', accent: '#FB923C'},
  {id: 'rock_right_in', labelTr: 'Sağa Salla', labelEn: 'Rock Right In', tag: 'ROCK', accent: '#F97316'},
  {id: 'shake_down_in', labelTr: 'Aşağı Sarsıntı', labelEn: 'Shake Down', tag: 'SHAKE', accent: '#F43F5E'},
  {id: 'shake_up_in', labelTr: 'Yukarı Sarsıntı', labelEn: 'Shake Up', tag: 'SHAKE', accent: '#FB7185'},
  {id: 'swing_left_in', labelTr: 'Soldan Sallan', labelEn: 'Swing Left', tag: 'SWING', accent: '#A855F7'},
  {id: 'swing_right_in', labelTr: 'Sağdan Sallan', labelEn: 'Swing Right', tag: 'SWING', accent: '#C084FC'},
  {id: 'swing_top_in', labelTr: 'Üstten Sallan', labelEn: 'Swing Top', tag: 'SWING', accent: '#818CF8'},
  {id: 'swing_bottom_in', labelTr: 'Alttan Sallan', labelEn: 'Swing Bottom', tag: 'SWING', accent: '#6366F1'},
  {id: 'roll_left_in', labelTr: 'Sola Yuvarlan', labelEn: 'Roll Left', tag: 'ROLL', accent: '#38BDF8'},
  {id: 'roll_right_in', labelTr: 'Sağa Yuvarlan', labelEn: 'Roll Right', tag: 'ROLL', accent: '#06B6D4'},
  {id: 'spin_cw_in', labelTr: 'Saat Yönü Dön', labelEn: 'Spin CW In', tag: 'CW', accent: '#F472B6'},
  {id: 'spin_ccw_in', labelTr: 'Ters Yön Dön', labelEn: 'Spin CCW In', tag: 'CCW', accent: '#EC4899'},
  {id: 'rotate_in_3d', labelTr: '3D Dönüş Gir', labelEn: '3D Rotate In', tag: '3D', accent: '#A855F7'},
  {id: 'skew_left_in', labelTr: 'Sola Eğik Gir', labelEn: 'Skew Left In', tag: 'SKEW', accent: '#2DD4BF'},
  {id: 'skew_right_in', labelTr: 'Sağa Eğik Gir', labelEn: 'Skew Right In', tag: 'SKEW', accent: '#14B8A6'},
  {id: 'center_open_h_in', labelTr: 'Ortadan Yatay Aç', labelEn: 'Center Open H', tag: 'OPEN', accent: '#FACC15'},
  {id: 'center_open_v_in', labelTr: 'Ortadan Dikey Aç', labelEn: 'Center Open V', tag: 'OPEN', accent: '#EAB308'},
];

export const CAPCUT_ANIM_OUT_CATALOG: ClipAnimPresetMeta<ClipAnimOutPreset>[] = [
  // Legacy v1.3.77 (23 active + none)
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
  // Pack06 Parametric CapCut Out Extensions (+32)
  {id: 'mini_zoom_out', labelTr: 'Mini Zoom Çık', labelEn: 'Mini Zoom Out', tag: 'MINI', accent: '#38BDF8'},
  {id: 'mega_zoom_out', labelTr: 'Mega Zoom Çık', labelEn: 'Mega Zoom Out', tag: 'MEGA', accent: '#0EA5E9'},
  {id: 'flip_out_x', labelTr: 'Yatay Çevir Çık', labelEn: 'Flip X Out', tag: 'FLIP-X', accent: '#A855F7'},
  {id: 'flip_out_y', labelTr: 'Dikey Çevir Çık', labelEn: 'Flip Y Out', tag: 'FLIP-Y', accent: '#C084FC'},
  {id: 'stretch_out_h', labelTr: 'Yatay Esnet Çık', labelEn: 'Stretch H Out', tag: 'STR-H', accent: '#F472B6'},
  {id: 'stretch_out_v', labelTr: 'Dikey Esnet Çık', labelEn: 'Stretch V Out', tag: 'STR-V', accent: '#FB7185'},
  {id: 'elastic_out_h', labelTr: 'Yatay Elastik Çık', labelEn: 'Elastic H Out', tag: 'EL-H', accent: '#E879F9'},
  {id: 'elastic_out_v', labelTr: 'Dikey Elastik Çık', labelEn: 'Elastic V Out', tag: 'EL-V', accent: '#D946EF'},
  {id: 'wipe_left_out', labelTr: 'Sola Sil Çık', labelEn: 'Wipe Left Out', tag: 'WIPE', accent: '#34D399'},
  {id: 'wipe_right_out', labelTr: 'Sağa Sil Çık', labelEn: 'Wipe Right Out', tag: 'WIPE', accent: '#2DD4BF'},
  {id: 'wipe_up_out', labelTr: 'Yukarı Sil Çık', labelEn: 'Wipe Up Out', tag: 'WIPE', accent: '#60A5FA'},
  {id: 'wipe_down_out', labelTr: 'Aşağı Sil Çık', labelEn: 'Wipe Down Out', tag: 'WIPE', accent: '#818CF8'},
  {id: 'blind_h_out', labelTr: 'Yatay Panjur Çık', labelEn: 'Blind H Out', tag: 'BLIND', accent: '#F59E0B'},
  {id: 'blind_v_out', labelTr: 'Dikey Panjur Çık', labelEn: 'Blind V Out', tag: 'BLIND', accent: '#FBBF24'},
  {id: 'puzzle_out', labelTr: 'Yapboz Çıkış', labelEn: 'Puzzle Out', tag: 'PUZL', accent: '#A78BFA'},
  {id: 'vortex_out', labelTr: 'Girdap Çıkış', labelEn: 'Vortex Out', tag: 'VORTEX', accent: '#F43F5E'},
  {id: 'wiper_out', labelTr: 'Silecek Çıkış', labelEn: 'Wiper Out', tag: 'WIPER', accent: '#38BDF8'},
  {id: 'rock_left_out', labelTr: 'Sola Salla Çık', labelEn: 'Rock Left Out', tag: 'ROCK', accent: '#FB923C'},
  {id: 'rock_right_out', labelTr: 'Sağa Salla Çık', labelEn: 'Rock Right Out', tag: 'ROCK', accent: '#F97316'},
  {id: 'shake_down_out', labelTr: 'Aşağı Sars Çık', labelEn: 'Shake Down Out', tag: 'SHAKE', accent: '#F43F5E'},
  {id: 'shake_up_out', labelTr: 'Yukarı Sars Çık', labelEn: 'Shake Up Out', tag: 'SHAKE', accent: '#FB7185'},
  {id: 'swing_left_out', labelTr: 'Sola Sallan Çık', labelEn: 'Swing Left Out', tag: 'SWING', accent: '#A855F7'},
  {id: 'swing_right_out', labelTr: 'Sağa Sallan Çık', labelEn: 'Swing Right Out', tag: 'SWING', accent: '#C084FC'},
  {id: 'roll_left_out', labelTr: 'Sola Yuvarlan Çık', labelEn: 'Roll Left Out', tag: 'ROLL', accent: '#38BDF8'},
  {id: 'roll_right_out', labelTr: 'Sağa Yuvarlan Çık', labelEn: 'Roll Right Out', tag: 'ROLL', accent: '#06B6D4'},
  {id: 'spin_cw_out', labelTr: 'Saat Yönü Çık', labelEn: 'Spin CW Out', tag: 'CW', accent: '#F472B6'},
  {id: 'spin_ccw_out', labelTr: 'Ters Yön Çık', labelEn: 'Spin CCW Out', tag: 'CCW', accent: '#EC4899'},
  {id: 'rotate_out_3d', labelTr: '3D Dönüş Çık', labelEn: '3D Rotate Out', tag: '3D', accent: '#A855F7'},
  {id: 'skew_left_out', labelTr: 'Sola Eğik Çık', labelEn: 'Skew Left Out', tag: 'SKEW', accent: '#2DD4BF'},
  {id: 'skew_right_out', labelTr: 'Sağa Eğik Çık', labelEn: 'Skew Right Out', tag: 'SKEW', accent: '#14B8A6'},
  {id: 'center_close_h_out', labelTr: 'Ortaya Yatay Kapa', labelEn: 'Center Close H', tag: 'CLOSE', accent: '#FACC15'},
  {id: 'center_close_v_out', labelTr: 'Ortaya Dikey Kapa', labelEn: 'Center Close V', tag: 'CLOSE', accent: '#EAB308'},
];

export const CAPCUT_ANIM_COMBO_CATALOG: ClipAnimPresetMeta<ClipAnimComboPreset>[] = [
  // Legacy v1.3.77 (15 active + none)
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
  // Pack06 CapCut Combo Extensions (+38)
  {id: 'pendulum_1', labelTr: 'Sarkaç 1', labelEn: 'Pendulum 1', tag: 'PEND1', accent: '#38BDF8'},
  {id: 'pendulum_2', labelTr: 'Sarkaç 2', labelEn: 'Pendulum 2', tag: 'PEND2', accent: '#0EA5E9'},
  {id: 'split2_rotate', labelTr: '2li Bölünme Dönüş', labelEn: 'Split 2 Rotate', tag: 'SPL2', accent: '#A855F7', approximationNote: 'Preview uses clip-path/transform split approximation'},
  {id: 'split3_rotate', labelTr: '3lü Bölünme Dönüş', labelEn: 'Split 3 Rotate', tag: 'SPL3', accent: '#C084FC', approximationNote: 'Preview uses clip-path/transform split approximation'},
  {id: 'split4_rotate', labelTr: '4lü Bölünme Dönüş', labelEn: 'Split 4 Rotate', tag: 'SPL4', accent: '#E879F9', approximationNote: 'Preview uses clip-path/transform split approximation'},
  {id: 'domino', labelTr: 'Domino', labelEn: 'Domino', tag: 'DOMINO', accent: '#FB923C'},
  {id: 'checker_slide', labelTr: 'Dama Kaydırma', labelEn: 'Checker Slide', tag: 'CHECK', accent: '#34D399'},
  {id: 'sliding_door', labelTr: 'Sürgülü Kapı', labelEn: 'Sliding Door', tag: 'DOOR', accent: '#2DD4BF'},
  {id: 'top_spin', labelTr: 'Fırıldak', labelEn: 'Top Spin', tag: 'TOP', accent: '#F43F5E'},
  {id: 'up_down_split', labelTr: 'Alt-Üst Bölünme', labelEn: 'Up-Down Split', tag: 'U/D', accent: '#818CF8'},
  {id: 'angle_tilt', labelTr: 'Açı Eğimi', labelEn: 'Angle Tilt', tag: 'ANGLE', accent: '#60A5FA'},
  {id: 'roller_coaster', labelTr: 'Hız Treni', labelEn: 'Roller Coaster', tag: 'COAST', accent: '#F472B6'},
  {id: 'quarter_turn', labelTr: 'Çeyrek Dönüş', labelEn: 'Quarter Turn', tag: '90°', accent: '#A78BFA'},
  {id: 'sandwich_split', labelTr: 'Sandviç', labelEn: 'Sandwich', tag: 'SAND', accent: '#F59E0B'},
  {id: 'phone_flip', labelTr: 'Telefon Çevir', labelEn: 'Phone Flip', tag: 'PHONE', accent: '#38BDF8'},
  {id: 'round_orbit', labelTr: 'Yörünge', labelEn: 'Round Orbit', tag: 'ORBIT', accent: '#22D3EE'},
  {id: 'switch_snap', labelTr: 'Anlık Geçiş', labelEn: 'Switch Snap', tag: 'SNAP', accent: '#FACC15'},
  {id: 'card_3d', labelTr: '3D Kart', labelEn: '3D Card', tag: '3D', accent: '#A855F7'},
  {id: 'cube_3d', labelTr: '3D Küp', labelEn: '3D Cube', tag: 'CUBE', accent: '#C084FC'},
  {id: 'magic_cube', labelTr: 'Sihirli Küp', labelEn: 'Magic Cube', tag: 'MAGIC', accent: '#E879F9'},
  {id: 'train_slide', labelTr: 'Tren Kayışı', labelEn: 'Train Slide', tag: 'TRAIN', accent: '#34D399'},
  {id: 'center_split', labelTr: 'Merkez Bölünme', labelEn: 'Center Split', tag: 'SPLIT', accent: '#FB7185'},
  {id: 'skew_left', labelTr: 'Sola Eğim', labelEn: 'Skew Left', tag: 'SKEW-L', accent: '#2DD4BF'},
  {id: 'skew_right', labelTr: 'Sağa Eğim', labelEn: 'Skew Right', tag: 'SKEW-R', accent: '#14B8A6'},
  {id: 'funhouse_mirror', labelTr: 'Kahkaha Aynası', labelEn: 'Funhouse Mirror', tag: 'FUN', accent: '#FACC15'},
  {id: 'pirate_ship', labelTr: 'Korsan Gemisi', labelEn: 'Pirate Ship', tag: 'SHIP', accent: '#60A5FA'},
  {id: 'slip_and_slide', labelTr: 'Kay ve Sürüklen', labelEn: 'Slip & Slide', tag: 'SLIP', accent: '#38BDF8'},
  {id: 'kaleidoscope_zoom', labelTr: 'Kaleydoskop Zoom', labelEn: 'Kaleidoscope Zoom', tag: 'KALEID', accent: '#E879F9'},
  {id: 'sway_zoom', labelTr: 'Salınım Zoom', labelEn: 'Sway Zoom', tag: 'SWAY', accent: '#818CF8'},
  {id: 'puzzle_combo', labelTr: 'Yapboz Kombo', labelEn: 'Puzzle Combo', tag: 'PUZL', accent: '#A78BFA'},
  {id: 'blind_combo', labelTr: 'Panjur Kombo', labelEn: 'Blind Combo', tag: 'BLIND', accent: '#F59E0B'},
  {id: 'approach', labelTr: 'Yaklaşma', labelEn: 'Approach', tag: 'APPR', accent: '#38BDF8'},
  {id: 'heartbeat', labelTr: 'Kalp Atışı', labelEn: 'Heartbeat', tag: 'HEART', accent: '#F43F5E'},
  {id: 'zoom_roll', labelTr: 'Zoom Yuvarlanma', labelEn: 'Zoom Roll', tag: 'ZROLL', accent: '#FB923C'},
  {id: 'fall_left', labelTr: 'Sola Düşüş', labelEn: 'Fall Left', tag: 'FALL-L', accent: '#FB7185'},
  {id: 'fall_right', labelTr: 'Sağa Düşüş', labelEn: 'Fall Right', tag: 'FALL-R', accent: '#F43F5E'},
  {id: 'pan_zoom_left', labelTr: 'Sola Pan Zoom', labelEn: 'Pan Zoom Left', tag: 'PAN-L', accent: '#34D399'},
  {id: 'pan_zoom_right', labelTr: 'Sağa Pan Zoom', labelEn: 'Pan Zoom Right', tag: 'PAN-R', accent: '#2DD4BF'},
];

// ─────────────────────────────────────────────────────────────────────────────
// 6. PARAMETRIC SPECS FOR SHARED FFMPEG + PREVIEW LOOKUP
// ─────────────────────────────────────────────────────────────────────────────

export const ANIM_IN_PARAM_SPECS: Partial<Record<ClipAnimInPreset, AnimParamSpec>> = {
  mini_zoom_in: {family: 'zoom', amount: 0.16, dir: 1},
  mega_zoom_in: {family: 'zoom', amount: 0.72, dir: 1},
  flip_in_x: {family: 'flip', axis: 'x'},
  flip_in_y: {family: 'flip', axis: 'y'},
  stretch_in_h: {family: 'stretch', axis: 'x'},
  stretch_in_v: {family: 'stretch', axis: 'y'},
  elastic_in_h: {family: 'elastic', axis: 'x'},
  elastic_in_v: {family: 'elastic', axis: 'y'},
  wipe_left_in: {family: 'wipe', axis: 'x', dir: -1},
  wipe_right_in: {family: 'wipe', axis: 'x', dir: 1},
  wipe_up_in: {family: 'wipe', axis: 'y', dir: -1},
  wipe_down_in: {family: 'wipe', axis: 'y', dir: 1},
  blind_h_in: {family: 'blind', axis: 'x'},
  blind_v_in: {family: 'blind', axis: 'y'},
  puzzle_in: {family: 'puzzle', splitMode: 'puzzle'},
  vortex_in: {family: 'vortex', dir: 1},
  wiper_in: {family: 'wiper', dir: 1},
  rock_left_in: {family: 'rock', dir: -1},
  rock_right_in: {family: 'rock', dir: 1},
  shake_down_in: {family: 'shake', axis: 'y', dir: 1},
  shake_up_in: {family: 'shake', axis: 'y', dir: -1},
  swing_left_in: {family: 'swing', axis: 'x', dir: -1},
  swing_right_in: {family: 'swing', axis: 'x', dir: 1},
  swing_top_in: {family: 'swing', axis: 'y', dir: -1},
  swing_bottom_in: {family: 'swing', axis: 'y', dir: 1},
  roll_left_in: {family: 'roll', dir: -1},
  roll_right_in: {family: 'roll', dir: 1},
  spin_cw_in: {family: 'spin', dir: 1},
  spin_ccw_in: {family: 'spin', dir: -1},
  rotate_in_3d: {family: 'rotate_3d', axis: 'y'},
  skew_left_in: {family: 'skew', dir: -1},
  skew_right_in: {family: 'skew', dir: 1},
  center_open_h_in: {family: 'center_reveal', axis: 'x'},
  center_open_v_in: {family: 'center_reveal', axis: 'y'},
};

export const ANIM_OUT_PARAM_SPECS: Partial<Record<ClipAnimOutPreset, AnimParamSpec>> = {
  mini_zoom_out: {family: 'zoom', amount: 0.16, dir: -1},
  mega_zoom_out: {family: 'zoom', amount: 0.72, dir: 1},
  flip_out_x: {family: 'flip', axis: 'x'},
  flip_out_y: {family: 'flip', axis: 'y'},
  stretch_out_h: {family: 'stretch', axis: 'x'},
  stretch_out_v: {family: 'stretch', axis: 'y'},
  elastic_out_h: {family: 'elastic', axis: 'x'},
  elastic_out_v: {family: 'elastic', axis: 'y'},
  wipe_left_out: {family: 'wipe', axis: 'x', dir: -1},
  wipe_right_out: {family: 'wipe', axis: 'x', dir: 1},
  wipe_up_out: {family: 'wipe', axis: 'y', dir: -1},
  wipe_down_out: {family: 'wipe', axis: 'y', dir: 1},
  blind_h_out: {family: 'blind', axis: 'x'},
  blind_v_out: {family: 'blind', axis: 'y'},
  puzzle_out: {family: 'puzzle', splitMode: 'puzzle'},
  vortex_out: {family: 'vortex', dir: 1},
  wiper_out: {family: 'wiper', dir: 1},
  rock_left_out: {family: 'rock', dir: -1},
  rock_right_out: {family: 'rock', dir: 1},
  shake_down_out: {family: 'shake', axis: 'y', dir: 1},
  shake_up_out: {family: 'shake', axis: 'y', dir: -1},
  swing_left_out: {family: 'swing', axis: 'x', dir: -1},
  swing_right_out: {family: 'swing', axis: 'x', dir: 1},
  roll_left_out: {family: 'roll', dir: -1},
  roll_right_out: {family: 'roll', dir: 1},
  spin_cw_out: {family: 'spin', dir: 1},
  spin_ccw_out: {family: 'spin', dir: -1},
  rotate_out_3d: {family: 'rotate_3d', axis: 'y'},
  skew_left_out: {family: 'skew', dir: -1},
  skew_right_out: {family: 'skew', dir: 1},
  center_close_h_out: {family: 'center_reveal', axis: 'x'},
  center_close_v_out: {family: 'center_reveal', axis: 'y'},
};

export const ANIM_COMBO_PARAM_SPECS: Partial<Record<ClipAnimComboPreset, AnimParamSpec>> = {
  pendulum_1: {family: 'combo_motion', freq: 1.8, amount: 12},
  pendulum_2: {family: 'combo_motion', freq: 2.8, amount: 16},
  split2_rotate: {family: 'split_combo', splitCount: 2, splitMode: 'split2_rotate'},
  split3_rotate: {family: 'split_combo', splitCount: 3, splitMode: 'split3_rotate'},
  split4_rotate: {family: 'split_combo', splitCount: 4, splitMode: 'split4_rotate'},
  domino: {family: 'split_combo', splitMode: 'domino'},
  checker_slide: {family: 'split_combo', splitMode: 'checker_slide'},
  sliding_door: {family: 'split_combo', splitMode: 'sliding_door'},
  top_spin: {family: 'combo_motion', freq: 3.0},
  up_down_split: {family: 'split_combo', splitMode: 'up_down_split'},
  angle_tilt: {family: 'combo_motion', amount: 14},
  roller_coaster: {family: 'combo_motion', freq: 2.2},
  quarter_turn: {family: 'combo_motion', amount: 90},
  sandwich_split: {family: 'split_combo', splitMode: 'sandwich_split'},
  phone_flip: {family: 'card_cube', axis: 'y', splitMode: 'phone_flip'},
  round_orbit: {family: 'combo_motion', freq: 2.0},
  switch_snap: {family: 'combo_motion', freq: 4.0},
  card_3d: {family: 'card_cube', axis: 'y', splitMode: 'card_3d'},
  cube_3d: {family: 'card_cube', axis: 'y', splitMode: 'cube_3d'},
  magic_cube: {family: 'card_cube', axis: 'both', splitMode: 'magic_cube'},
  train_slide: {family: 'combo_motion', axis: 'x', dir: -1},
  center_split: {family: 'split_combo', splitMode: 'center_split'},
  skew_left: {family: 'skew', dir: -1},
  skew_right: {family: 'skew', dir: 1},
  funhouse_mirror: {family: 'stretch', axis: 'both'},
  pirate_ship: {family: 'combo_motion', freq: 1.5, amount: 18},
  slip_and_slide: {family: 'combo_motion', axis: 'x'},
  kaleidoscope_zoom: {family: 'split_combo', splitMode: 'kaleidoscope_zoom'},
  sway_zoom: {family: 'combo_motion', freq: 2.0},
  puzzle_combo: {family: 'puzzle', splitMode: 'puzzle_combo'},
  blind_combo: {family: 'blind', splitMode: 'blind_combo'},
  approach: {family: 'zoom', dir: 1},
  heartbeat: {family: 'combo_motion', freq: 2.4},
  zoom_roll: {family: 'roll', dir: 1},
  fall_left: {family: 'combo_motion', dir: -1},
  fall_right: {family: 'combo_motion', dir: 1},
  pan_zoom_left: {family: 'combo_motion', axis: 'x', dir: -1},
  pan_zoom_right: {family: 'combo_motion', axis: 'x', dir: 1},
};

export function getAnimInParamSpec(preset: ClipAnimInPreset): AnimParamSpec | undefined {
  return ANIM_IN_PARAM_SPECS[preset];
}

export function getAnimOutParamSpec(preset: ClipAnimOutPreset): AnimParamSpec | undefined {
  return ANIM_OUT_PARAM_SPECS[preset];
}

export function getAnimComboParamSpec(preset: ClipAnimComboPreset): AnimParamSpec | undefined {
  return ANIM_COMBO_PARAM_SPECS[preset];
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. PARAMETRIC EVALUATORS (Pack06 Extensions — called by previewEngine.ts)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Evaluates Pack06 parametric IN presets (returns null if preset is a legacy v1.3.77 preset
 * handled by previewEngine's existing switch, or 'none').
 */
export function evaluateParametricAnimIn(
  preset: ClipAnimInPreset,
  p: number
): ParametricAnimEval | null {
  const spec = ANIM_IN_PARAM_SPECS[preset];
  if (!spec) return null;

  const out = createNeutralParametricEval();
  const clamped = Math.max(0, Math.min(1, p));
  const easeOut = 1 - Math.pow(1 - clamped, 3);
  const backOut = 1 - Math.pow(1 - clamped, 3) * Math.cos(clamped * Math.PI * 0.85);
  const decay = 1 - clamped;
  const dir = spec.dir ?? 1;

  switch (spec.family) {
    case 'zoom': {
      const amt = spec.amount ?? 0.35;
      out.opacityMultiplier = 0.2 + 0.8 * easeOut;
      out.extraScale = Math.max(0.2, 1 - amt + amt * backOut);
      if (amt > 0.5) out.extraBlurPx = decay * 4.5;
      return out;
    }
    case 'flip': {
      // Flip = scaleX or scaleY -1 -> 1 with 3D perspective angle
      out.opacityMultiplier = Math.min(1, 0.25 + 0.75 * easeOut);
      if (spec.axis === 'x') {
        out.extraScaleX = -1 + 2 * easeOut;
        out.extraRotateYDeg = (1 - easeOut) * 180;
      } else {
        out.extraScaleY = -1 + 2 * easeOut;
        out.extraRotateXDeg = (1 - easeOut) * 180;
      }
      return out;
    }
    case 'stretch': {
      // Asymmetric overshoot stretch
      const over = Math.sin(clamped * Math.PI) * decay * 0.38;
      out.opacityMultiplier = 0.3 + 0.7 * easeOut;
      if (spec.axis === 'x') {
        out.extraScaleX = Math.max(0.15, 0.2 + 0.8 * easeOut + over);
        out.extraScaleY = Math.max(0.55, 1.35 - 0.35 * easeOut - over * 0.5);
      } else {
        out.extraScaleY = Math.max(0.15, 0.2 + 0.8 * easeOut + over);
        out.extraScaleX = Math.max(0.55, 1.35 - 0.35 * easeOut - over * 0.5);
      }
      return out;
    }
    case 'elastic': {
      const osc = Math.sin(clamped * Math.PI * 3.5) * decay * 0.28;
      out.opacityMultiplier = 0.3 + 0.7 * easeOut;
      if (spec.axis === 'x') {
        out.extraScaleX = Math.max(0.25, 0.55 + 0.45 * easeOut + osc);
        out.extraScaleY = Math.max(0.5, 1.2 - 0.2 * easeOut - osc * 0.6);
      } else {
        out.extraScaleY = Math.max(0.25, 0.55 + 0.45 * easeOut + osc);
        out.extraScaleX = Math.max(0.5, 1.2 - 0.2 * easeOut - osc * 0.6);
      }
      return out;
    }
    case 'wipe': {
      const remPct = Math.max(0, (1 - easeOut) * 100);
      out.clipPathInset =
        spec.axis === 'x'
          ? dir < 0
            ? {top: 0, right: 0, bottom: 0, left: remPct}
            : {top: 0, right: remPct, bottom: 0, left: 0}
          : dir < 0
            ? {top: remPct, right: 0, bottom: 0, left: 0}
            : {top: 0, right: 0, bottom: remPct, left: 0};
      return out;
    }
    case 'blind': {
      out.blindSlats = Math.max(0, Math.min(1, 1 - easeOut));
      out.opacityMultiplier = 0.35 + 0.65 * easeOut;
      if (spec.axis === 'x') {
        out.extraScaleY = 0.85 + 0.15 * easeOut;
      } else {
        out.extraScaleX = 0.85 + 0.15 * easeOut;
      }
      return out;
    }
    case 'puzzle': {
      const rem = (1 - easeOut) * 28;
      out.opacityMultiplier = 0.25 + 0.75 * easeOut;
      out.extraScale = 0.84 + 0.16 * backOut;
      out.clipPathInset = {top: rem * 0.6, right: rem, bottom: rem * 0.6, left: rem};
      out.splitMode = 'puzzle';
      return out;
    }
    case 'vortex': {
      out.opacityMultiplier = 0.15 + 0.85 * easeOut;
      out.extraScale = Math.max(0.15, 0.2 + 0.8 * easeOut);
      out.extraRotateDeg = (1 - easeOut) * 320 * dir;
      out.extraBlurPx = decay * 5;
      return out;
    }
    case 'wiper': {
      out.opacityMultiplier = 0.35 + 0.65 * easeOut;
      out.extraRotateDeg = (1 - easeOut) * -42 * dir;
      out.clipPathInset = {top: 0, right: (1 - easeOut) * 85, bottom: 0, left: 0};
      return out;
    }
    case 'rock': {
      out.opacityMultiplier = 0.3 + 0.7 * easeOut;
      out.extraRotateDeg = Math.sin(clamped * Math.PI * 3) * 14 * decay + dir * -18 * decay;
      out.extraScale = 0.9 + 0.1 * easeOut;
      return out;
    }
    case 'shake': {
      out.opacityMultiplier = 0.35 + 0.65 * easeOut;
      out.extraTranslateYPct = dir * (1 - easeOut) * 32 + Math.sin(clamped * Math.PI * 9) * 5.5 * decay;
      out.extraTranslateXPct = Math.cos(clamped * Math.PI * 7) * 2.5 * decay;
      out.extraScale = 1 + 0.08 * decay;
      return out;
    }
    case 'swing': {
      out.opacityMultiplier = 0.3 + 0.7 * easeOut;
      if (spec.axis === 'x') {
        out.extraTranslateXPct = dir * (1 - easeOut) * 45;
        out.extraRotateDeg = dir * Math.sin(clamped * Math.PI * 2.5) * 16 * decay;
      } else {
        out.extraTranslateYPct = dir * (1 - easeOut) * 45;
        out.extraRotateDeg = Math.sin(clamped * Math.PI * 2.5) * 12 * decay;
      }
      return out;
    }
    case 'roll': {
      out.opacityMultiplier = 0.25 + 0.75 * easeOut;
      out.extraTranslateXPct = dir * (1 - easeOut) * 65;
      out.extraRotateDeg = dir * (1 - easeOut) * 160;
      out.extraScale = 0.75 + 0.25 * easeOut;
      return out;
    }
    case 'spin': {
      out.opacityMultiplier = 0.2 + 0.8 * easeOut;
      out.extraScale = 0.45 + 0.55 * easeOut;
      out.extraRotateDeg = dir * (1 - easeOut) * 210;
      return out;
    }
    case 'rotate_3d': {
      out.opacityMultiplier = 0.2 + 0.8 * easeOut;
      out.extraRotateYDeg = (1 - easeOut) * 85;
      out.extraScale = 0.78 + 0.22 * easeOut;
      return out;
    }
    case 'skew': {
      out.opacityMultiplier = 0.3 + 0.7 * easeOut;
      out.extraSkewXDeg = dir * (1 - easeOut) * 28;
      out.extraTranslateXPct = dir * (1 - easeOut) * 48;
      return out;
    }
    case 'center_reveal': {
      const halfRem = Math.max(0, (1 - easeOut) * 50);
      out.clipPathInset =
        spec.axis === 'x'
          ? {top: 0, right: halfRem, bottom: 0, left: halfRem}
          : {top: halfRem, right: 0, bottom: halfRem, left: 0};
      return out;
    }
    default:
      return null;
  }
}

/**
 * Evaluates Pack06 parametric OUT presets (returns null for legacy v1.3.77 presets).
 */
export function evaluateParametricAnimOut(
  preset: ClipAnimOutPreset,
  p: number
): ParametricAnimEval | null {
  const spec = ANIM_OUT_PARAM_SPECS[preset];
  if (!spec) return null;

  const out = createNeutralParametricEval();
  const clamped = Math.max(0, Math.min(1, p));
  const easeIn = clamped * clamped * clamped;
  const dir = spec.dir ?? 1;

  switch (spec.family) {
    case 'zoom': {
      const amt = spec.amount ?? 0.35;
      out.opacityMultiplier = Math.max(0.03, 1 - easeIn);
      out.extraScale = dir > 0 ? 1 + amt * easeIn : Math.max(0.25, 1 - amt * easeIn);
      if (amt > 0.5) out.extraBlurPx = easeIn * 5;
      return out;
    }
    case 'flip': {
      out.opacityMultiplier = Math.max(0.04, 1 - easeIn);
      if (spec.axis === 'x') {
        out.extraScaleX = 1 - 2 * easeIn;
        out.extraRotateYDeg = easeIn * 180;
      } else {
        out.extraScaleY = 1 - 2 * easeIn;
        out.extraRotateXDeg = easeIn * 180;
      }
      return out;
    }
    case 'stretch': {
      out.opacityMultiplier = Math.max(0.04, 1 - easeIn);
      if (spec.axis === 'x') {
        out.extraScaleX = 1 + easeIn * 0.9;
        out.extraScaleY = Math.max(0.12, 1 - easeIn * 0.85);
      } else {
        out.extraScaleY = 1 + easeIn * 0.9;
        out.extraScaleX = Math.max(0.12, 1 - easeIn * 0.85);
      }
      return out;
    }
    case 'elastic': {
      const osc = Math.sin(clamped * Math.PI * 3.5) * clamped * 0.24;
      out.opacityMultiplier = Math.max(0.03, 1 - easeIn);
      if (spec.axis === 'x') {
        out.extraScaleX = Math.max(0.2, 1 - 0.55 * easeIn + osc);
        out.extraScaleY = Math.max(0.5, 1 + 0.2 * easeIn - osc * 0.5);
      } else {
        out.extraScaleY = Math.max(0.2, 1 - 0.55 * easeIn + osc);
        out.extraScaleX = Math.max(0.5, 1 + 0.2 * easeIn - osc * 0.5);
      }
      return out;
    }
    case 'wipe': {
      const pct = Math.min(100, easeIn * 100);
      out.clipPathInset =
        spec.axis === 'x'
          ? dir < 0
            ? {top: 0, right: pct, bottom: 0, left: 0}
            : {top: 0, right: 0, bottom: 0, left: pct}
          : dir < 0
            ? {top: 0, right: 0, bottom: pct, left: 0}
            : {top: pct, right: 0, bottom: 0, left: 0};
      return out;
    }
    case 'blind': {
      out.blindSlats = Math.max(0, Math.min(1, easeIn));
      out.opacityMultiplier = Math.max(0.04, 1 - easeIn * 0.95);
      if (spec.axis === 'x') {
        out.extraScaleY = Math.max(0.7, 1 - 0.2 * easeIn);
      } else {
        out.extraScaleX = Math.max(0.7, 1 - 0.2 * easeIn);
      }
      return out;
    }
    case 'puzzle': {
      const pct = easeIn * 36;
      out.opacityMultiplier = Math.max(0.04, 1 - easeIn);
      out.extraScale = Math.max(0.65, 1 - 0.25 * easeIn);
      out.clipPathInset = {top: pct * 0.7, right: pct, bottom: pct * 0.7, left: pct};
      out.splitMode = 'puzzle';
      return out;
    }
    case 'vortex': {
      out.opacityMultiplier = Math.max(0.03, 1 - easeIn);
      out.extraScale = Math.max(0.15, 1 - 0.85 * easeIn);
      out.extraRotateDeg = easeIn * 320 * dir;
      out.extraBlurPx = easeIn * 6;
      return out;
    }
    case 'wiper': {
      out.opacityMultiplier = Math.max(0.06, 1 - easeIn * 0.9);
      out.extraRotateDeg = easeIn * 42 * dir;
      out.clipPathInset = {top: 0, right: 0, bottom: 0, left: easeIn * 88};
      return out;
    }
    case 'rock': {
      out.opacityMultiplier = Math.max(0.05, 1 - easeIn * 0.92);
      out.extraRotateDeg = Math.sin(clamped * Math.PI * 3) * 14 * clamped + dir * 20 * easeIn;
      return out;
    }
    case 'shake': {
      out.opacityMultiplier = Math.max(0.05, 1 - easeIn * 0.9);
      out.extraTranslateYPct = dir * easeIn * 38 + Math.sin(clamped * Math.PI * 9) * 5.5 * clamped;
      out.extraTranslateXPct = Math.cos(clamped * Math.PI * 7) * 2.5 * clamped;
      return out;
    }
    case 'swing': {
      out.opacityMultiplier = Math.max(0.05, 1 - easeIn * 0.92);
      out.extraTranslateXPct = dir * easeIn * 55;
      out.extraRotateDeg = dir * easeIn * 24 + Math.sin(clamped * Math.PI * 2.5) * 10 * clamped;
      return out;
    }
    case 'roll': {
      out.opacityMultiplier = Math.max(0.04, 1 - easeIn);
      out.extraTranslateXPct = dir * easeIn * 70;
      out.extraRotateDeg = dir * easeIn * 170;
      out.extraScale = Math.max(0.5, 1 - 0.35 * easeIn);
      return out;
    }
    case 'spin': {
      out.opacityMultiplier = Math.max(0.03, 1 - easeIn);
      out.extraScale = Math.max(0.35, 1 - 0.6 * easeIn);
      out.extraRotateDeg = dir * easeIn * 220;
      return out;
    }
    case 'rotate_3d': {
      out.opacityMultiplier = Math.max(0.04, 1 - easeIn);
      out.extraRotateYDeg = easeIn * -88;
      out.extraScale = Math.max(0.65, 1 - 0.25 * easeIn);
      return out;
    }
    case 'skew': {
      out.opacityMultiplier = Math.max(0.05, 1 - easeIn * 0.92);
      out.extraSkewXDeg = dir * easeIn * 30;
      out.extraTranslateXPct = dir * easeIn * 55;
      return out;
    }
    case 'center_reveal': {
      const halfPct = Math.min(50, easeIn * 50);
      out.clipPathInset =
        spec.axis === 'x'
          ? {top: 0, right: halfPct, bottom: 0, left: halfPct}
          : {top: halfPct, right: 0, bottom: halfPct, left: 0};
      return out;
    }
    default:
      return null;
  }
}

/**
 * Evaluates Pack06 parametric COMBO presets (returns null for legacy v1.3.77 presets).
 */
export function evaluateParametricAnimCombo(
  preset: ClipAnimComboPreset,
  tLocal: number,
  clipDur: number,
  k: number
): ParametricAnimEval | null {
  const spec = ANIM_COMBO_PARAM_SPECS[preset];
  if (!spec) return null;

  const out = createNeutralParametricEval();
  const dur = Math.max(0.15, clipDur);
  const u = Math.max(0, Math.min(1, tLocal / dur));

  switch (preset) {
    case 'pendulum_1':
      out.extraRotateDeg = Math.sin(tLocal * Math.PI * 1.8) * 13 * k;
      out.extraScale = 1.08 + 0.04 * k;
      return out;
    case 'pendulum_2':
      out.extraRotateDeg = Math.sin(tLocal * Math.PI * 2.8) * 16 * k;
      out.extraTranslateXPct = Math.sin(tLocal * Math.PI * 2.8) * 4 * k;
      out.extraScale = 1.1 + 0.04 * k;
      return out;
    case 'split2_rotate':
    case 'split3_rotate':
    case 'split4_rotate': {
      const n = spec.splitCount ?? 2;
      const phase = Math.sin(u * Math.PI * 2);
      out.extraRotateDeg = phase * (10 + n * 3) * k;
      out.extraScale = 1.06 + Math.abs(phase) * 0.08 * k;
      out.splitMode = preset;
      return out;
    }
    case 'domino': {
      const step = Math.sin(u * Math.PI * 3);
      out.extraRotateYDeg = step * 32 * k;
      out.extraTranslateXPct = step * 8 * k;
      out.extraScale = 1.04;
      out.splitMode = 'domino';
      return out;
    }
    case 'checker_slide': {
      const sw = Math.sin(u * Math.PI * 2);
      out.extraTranslateXPct = sw * 10 * k;
      out.extraScaleX = 1 + Math.abs(sw) * 0.08 * k;
      out.splitMode = 'checker_slide';
      return out;
    }
    case 'sliding_door': {
      const open = Math.abs(Math.sin(u * Math.PI));
      const inset = (1 - open) * 24 * k;
      out.clipPathInset = {top: 0, right: inset, bottom: 0, left: inset};
      out.extraScale = 1.04 + (1 - open) * 0.06 * k;
      out.splitMode = 'sliding_door';
      return out;
    }
    case 'top_spin': {
      out.extraRotateDeg = u * 360 * k;
      out.extraScale = 1.08 + Math.sin(u * Math.PI) * 0.14 * k;
      return out;
    }
    case 'up_down_split': {
      const sw = Math.sin(u * Math.PI * 2);
      out.extraTranslateYPct = sw * 9 * k;
      out.extraScale = 1.08;
      out.splitMode = 'up_down_split';
      return out;
    }
    case 'angle_tilt': {
      out.extraRotateDeg = (u - 0.5) * 22 * k;
      out.extraSkewXDeg = Math.sin(u * Math.PI) * 10 * k;
      out.extraScale = 1.12;
      return out;
    }
    case 'roller_coaster': {
      const wave = Math.sin(tLocal * Math.PI * 2.2);
      const wave2 = Math.cos(tLocal * Math.PI * 1.6);
      out.extraTranslateYPct = wave * 8 * k;
      out.extraTranslateXPct = wave2 * 5 * k;
      out.extraRotateDeg = wave * 11 * k;
      out.extraScale = 1.12;
      return out;
    }
    case 'quarter_turn': {
      const ease = Math.sin(u * Math.PI);
      out.extraRotateDeg = ease * 90 * k;
      out.extraScale = 1.06 + ease * 0.18 * k;
      return out;
    }
    case 'sandwich_split': {
      const squeeze = Math.abs(Math.sin(u * Math.PI * 2));
      out.clipPathInset = {top: squeeze * 14 * k, right: 0, bottom: squeeze * 14 * k, left: 0};
      out.extraScaleY = 1 - squeeze * 0.08 * k;
      out.splitMode = 'sandwich_split';
      return out;
    }
    case 'phone_flip': {
      out.extraRotateYDeg = Math.sin(u * Math.PI * 2) * 55 * k;
      out.extraScale = 0.94 + Math.abs(Math.cos(u * Math.PI * 2)) * 0.08;
      out.splitMode = 'phone_flip';
      return out;
    }
    case 'round_orbit': {
      const a = tLocal * Math.PI * 2;
      out.extraTranslateXPct = Math.cos(a) * 6 * k;
      out.extraTranslateYPct = Math.sin(a) * 6 * k;
      out.extraScale = 1.1;
      return out;
    }
    case 'switch_snap': {
      const snap = Math.sin(tLocal * Math.PI * 4) > 0 ? 1 : -1;
      out.extraTranslateXPct = snap * 4.5 * k;
      out.extraScale = 1.08;
      return out;
    }
    case 'card_3d': {
      out.extraRotateYDeg = Math.sin(tLocal * Math.PI * 1.8) * 42 * k;
      out.extraRotateXDeg = Math.cos(tLocal * Math.PI * 1.4) * 14 * k;
      out.extraScale = 0.96;
      out.splitMode = 'card_3d';
      return out;
    }
    case 'cube_3d': {
      out.extraRotateYDeg = (u - 0.5) * 90 * k;
      out.extraScaleX = Math.max(0.65, 1 - Math.abs(u - 0.5) * 0.4 * k);
      out.splitMode = 'cube_3d';
      return out;
    }
    case 'magic_cube': {
      out.extraRotateYDeg = Math.sin(tLocal * Math.PI * 2) * 48 * k;
      out.extraRotateXDeg = Math.sin(tLocal * Math.PI * 1.5) * 32 * k;
      out.extraScale = 0.94 + 0.06 * k;
      out.splitMode = 'magic_cube';
      return out;
    }
    case 'train_slide': {
      const cycle = (u * 2) % 1;
      out.extraTranslateXPct = (0.5 - cycle) * 28 * k;
      out.extraScale = 1.14;
      return out;
    }
    case 'center_split': {
      const p = Math.sin(u * Math.PI);
      const inset = p * 20 * k;
      out.clipPathInset = {top: 0, right: inset, bottom: 0, left: inset};
      out.extraScale = 1.04 + p * 0.08 * k;
      out.splitMode = 'center_split';
      return out;
    }
    case 'skew_left':
      out.extraSkewXDeg = -Math.sin(tLocal * Math.PI * 2.2) * 16 * k;
      out.extraScale = 1.08;
      return out;
    case 'skew_right':
      out.extraSkewXDeg = Math.sin(tLocal * Math.PI * 2.2) * 16 * k;
      out.extraScale = 1.08;
      return out;
    case 'funhouse_mirror': {
      const w = Math.sin(tLocal * Math.PI * 2.6);
      out.extraScaleX = 1 + w * 0.2 * k;
      out.extraScaleY = 1 - w * 0.16 * k;
      return out;
    }
    case 'pirate_ship': {
      const swing = Math.sin(tLocal * Math.PI * 1.5);
      out.extraRotateDeg = swing * 18 * k;
      out.extraTranslateYPct = Math.abs(swing) * -5 * k;
      out.extraScale = 1.14;
      return out;
    }
    case 'slip_and_slide': {
      const s = Math.sin(tLocal * Math.PI * 2.2);
      out.extraTranslateXPct = s * 11 * k;
      out.extraSkewXDeg = -s * 12 * k;
      out.extraScale = 1.12;
      return out;
    }
    case 'kaleidoscope_zoom': {
      const pulse = Math.sin(u * Math.PI * 2);
      out.extraScale = 1.08 + Math.abs(pulse) * 0.18 * k;
      out.extraRotateDeg = pulse * 24 * k;
      out.splitMode = 'kaleidoscope_zoom';
      return out;
    }
    case 'sway_zoom': {
      out.extraScale = 1.06 + Math.sin(u * Math.PI) * 0.18 * k;
      out.extraTranslateXPct = Math.sin(tLocal * Math.PI * 2.0) * 6 * k;
      out.extraRotateDeg = Math.sin(tLocal * Math.PI * 2.0) * 5 * k;
      return out;
    }
    case 'puzzle_combo': {
      const pulse = Math.abs(Math.sin(u * Math.PI * 2));
      out.clipPathInset = {
        top: pulse * 8 * k,
        right: pulse * 10 * k,
        bottom: pulse * 8 * k,
        left: pulse * 10 * k,
      };
      out.extraScale = 1.04 + pulse * 0.08 * k;
      out.splitMode = 'puzzle_combo';
      return out;
    }
    case 'blind_combo': {
      out.blindSlats = Math.abs(Math.sin(u * Math.PI * 2)) * 0.55 * k;
      out.splitMode = 'blind_combo';
      return out;
    }
    case 'approach': {
      out.extraScale = 1 + u * 0.34 * k;
      return out;
    }
    case 'heartbeat': {
      const phase = (tLocal * 1.4) % 1;
      const beat1 = Math.exp(-Math.pow((phase - 0.15) / 0.07, 2));
      const beat2 = Math.exp(-Math.pow((phase - 0.35) / 0.08, 2)) * 0.72;
      const beat = beat1 + beat2;
      out.extraScale = 1 + beat * 0.16 * k;
      out.extraBrightness = 1 + beat * 0.12 * k;
      return out;
    }
    case 'zoom_roll': {
      out.extraScale = 1.06 + Math.sin(u * Math.PI) * 0.22 * k;
      out.extraRotateDeg = Math.sin(u * Math.PI * 2) * 28 * k;
      return out;
    }
    case 'fall_left': {
      out.extraRotateDeg = -u * 16 * k;
      out.extraTranslateXPct = -u * 8 * k;
      out.extraTranslateYPct = u * 6 * k;
      out.extraScale = 1.12;
      return out;
    }
    case 'fall_right': {
      out.extraRotateDeg = u * 16 * k;
      out.extraTranslateXPct = u * 8 * k;
      out.extraTranslateYPct = u * 6 * k;
      out.extraScale = 1.12;
      return out;
    }
    case 'pan_zoom_left': {
      out.extraScale = 1.06 + u * 0.22 * k;
      out.extraTranslateXPct = (0.5 - u) * 14 * k;
      return out;
    }
    case 'pan_zoom_right': {
      out.extraScale = 1.06 + u * 0.22 * k;
      out.extraTranslateXPct = (u - 0.5) * 14 * k;
      return out;
    }
    default:
      return null;
  }
}
